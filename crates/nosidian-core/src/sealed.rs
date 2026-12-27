//! End-to-end encryption for sync: a [`Remote`] around another one that sends
//! only sealed files, so the cloud service sees neither names nor contents.
//!
//! Layout in the cloud folder, all below `.sealed/` (older versions of the app
//! skip dot folders):
//!
//! * `key.json`: the vault key, itself encrypted with a key made from the
//!   password (PBKDF2-HMAC-SHA256). Changing the password rewrites only this.
//! * one file per vault file. Its name is the encrypted path in URL-safe
//!   base64 (split into folders when it is long), its content `NSD1`, a
//!   12-byte nonce and the AES-256-GCM ciphertext. The path is authenticated
//!   with the content, so files cannot be swapped.
//!
//! The browser version reads the same format (`src/web/sealed.ts`).

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::sync::{is_synced_path, md5_hex, merge_json, Remote, RemoteError, RemoteFile};

pub const SEALED_DIR: &str = ".sealed";
pub const KEY_FILE: &str = ".sealed/key.json";
const MAGIC: &[u8] = b"NSD1";
const KEY_AAD: &[u8] = b"nosidian-key-v1";
const ITERATIONS: u32 = 600_000;
/// File names stay well below the 255 bytes that servers and disks allow.
const NAME_PART: usize = 200;

/// What `key.json` holds.
#[derive(Serialize, Deserialize)]
struct KeyFile {
    v: u32,
    iterations: u32,
    salt: String,
    key: String,
}

/// The vault key and the keys made from it.
#[derive(Clone)]
pub struct VaultKey {
    master: [u8; 32],
    data: Aes256Gcm,
    name: Aes256Gcm,
    name_iv: [u8; 32],
}

fn random<const N: usize>() -> Result<[u8; N], RemoteError> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|e| RemoteError::new("failed", e))?;
    Ok(b)
}

fn hmac(key: &[u8], text: &[u8]) -> [u8; 32] {
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(key).expect("HMAC takes any key length");
    m.update(text);
    m.finalize().into_bytes().into()
}

fn cipher(key: &[u8; 32]) -> Aes256Gcm {
    Aes256Gcm::new(key.into())
}

fn wrong_password() -> RemoteError {
    RemoteError::new("bad-password", "the password does not open this vault")
}

impl VaultKey {
    fn from_master(master: [u8; 32]) -> Self {
        VaultKey { master, data: cipher(&hmac(&master, b"data")), name: cipher(&hmac(&master, b"name")), name_iv: hmac(&master, b"name-iv") }
    }

    pub fn generate() -> Result<Self, RemoteError> {
        Ok(Self::from_master(random()?))
    }

    /// For keeping it on this device.
    pub fn to_text(&self) -> String {
        STANDARD.encode(self.master)
    }

    pub fn from_text(s: &str) -> Option<Self> {
        Some(Self::from_master(STANDARD.decode(s).ok()?.try_into().ok()?))
    }

    /// The content of `key.json` for a password.
    pub fn wrap(&self, password: &str) -> Result<Vec<u8>, RemoteError> {
        self.wrap_with(password, ITERATIONS)
    }

    fn wrap_with(&self, password: &str, iterations: u32) -> Result<Vec<u8>, RemoteError> {
        let salt: [u8; 16] = random()?;
        let nonce: [u8; 12] = random()?;
        let kek: [u8; 32] = pbkdf2::pbkdf2_hmac_array::<Sha256, 32>(password.as_bytes(), &salt, iterations);
        let sealed = cipher(&kek).encrypt(Nonce::from_slice(&nonce), Payload { msg: &self.master, aad: KEY_AAD }).map_err(|e| RemoteError::new("failed", e))?;
        let key = [&nonce[..], &sealed[..]].concat();
        let file = KeyFile { v: 1, iterations, salt: STANDARD.encode(salt), key: STANDARD.encode(key) };
        serde_json::to_vec_pretty(&file).map_err(|e| RemoteError::new("failed", e))
    }

    pub fn unwrap(key_file: &[u8], password: &str) -> Result<Self, RemoteError> {
        let bad = |d: &str| RemoteError::new("failed", format!("the key file is damaged ({d})"));
        let f: KeyFile = serde_json::from_slice(key_file).map_err(|_| bad("json"))?;
        // A hostile server must not be able to ask for a trivial or endless derivation.
        if f.v != 1 || !(1_000..=10_000_000).contains(&f.iterations) {
            return Err(bad("version"));
        }
        let salt = STANDARD.decode(&f.salt).map_err(|_| bad("salt"))?;
        let key = STANDARD.decode(&f.key).map_err(|_| bad("key"))?;
        if key.len() < 12 {
            return Err(bad("key"));
        }
        let kek: [u8; 32] = pbkdf2::pbkdf2_hmac_array::<Sha256, 32>(password.as_bytes(), &salt, f.iterations);
        let master = cipher(&kek).decrypt(Nonce::from_slice(&key[..12]), Payload { msg: &key[12..], aad: KEY_AAD }).map_err(|_| wrong_password())?;
        Ok(Self::from_master(master.try_into().map_err(|_| bad("length"))?))
    }

    /// Where a vault file is kept in the cloud. The same path always gives the
    /// same name, so a changed file replaces its older version.
    pub fn seal_path(&self, path: &str) -> String {
        let iv = &hmac(&self.name_iv, path.as_bytes())[..12];
        let ct = self.name.encrypt(Nonce::from_slice(iv), path.as_bytes()).expect("a path is short");
        let text = URL_SAFE_NO_PAD.encode([iv, &ct[..]].concat());
        let mut out = String::from(SEALED_DIR);
        for part in text.as_bytes().chunks(NAME_PART) {
            out.push('/');
            out.push_str(std::str::from_utf8(part).unwrap_or(""));
        }
        out
    }

    pub fn open_path(&self, sealed: &str) -> Option<String> {
        let text = sealed.strip_prefix(SEALED_DIR)?.strip_prefix('/')?.replace('/', "");
        let raw = URL_SAFE_NO_PAD.decode(text).ok()?;
        if raw.len() < 12 {
            return None;
        }
        String::from_utf8(self.name.decrypt(Nonce::from_slice(&raw[..12]), &raw[12..]).ok()?).ok()
    }

    pub fn seal(&self, path: &str, bytes: &[u8]) -> Result<Vec<u8>, RemoteError> {
        let nonce: [u8; 12] = random()?;
        let ct = self.data.encrypt(Nonce::from_slice(&nonce), Payload { msg: bytes, aad: path.as_bytes() }).map_err(|e| RemoteError::new("failed", e))?;
        Ok([MAGIC, &nonce, &ct].concat())
    }

    pub fn open(&self, path: &str, sealed: &[u8]) -> Result<Vec<u8>, RemoteError> {
        let body = sealed.strip_prefix(MAGIC).filter(|b| b.len() >= 12).ok_or_else(|| RemoteError::new("failed", "not an encrypted file"))?;
        self.data
            .decrypt(Nonce::from_slice(&body[..12]), Payload { msg: &body[12..], aad: path.as_bytes() })
            .map_err(|_| RemoteError::new("failed", "the encrypted file is damaged or was changed"))
    }
}

/// Bytes that sealing adds to a file.
const OVERHEAD: u64 = 4 + 12 + 16;

/// Called for every readable file that is being sealed: done, total, path.
pub type OnSeal<'a> = Box<dyn FnMut(usize, usize, &str) + 'a>;

/// `inner` seen through the vault key.
pub struct Sealed<'a> {
    inner: &'a mut dyn Remote,
    key: VaultKey,
    /// Stamp for files that a device without encryption sent meanwhile.
    label: String,
    cancel: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
    on_seal: OnSeal<'a>,
}

impl<'a> Sealed<'a> {
    pub fn new(inner: &'a mut dyn Remote, key: VaultKey, label: &str, cancel: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>, on_seal: OnSeal<'a>) -> Self {
        Sealed { inner, key, label: label.to_string(), cancel, on_seal }
    }

    fn outer(&self, f: &RemoteFile) -> RemoteFile {
        RemoteFile { path: self.key.seal_path(&f.path), size: f.size + OVERHEAD, md5: None, ..f.clone() }
    }

    fn plain_view(&self, path: &str, up: RemoteFile) -> RemoteFile {
        RemoteFile { path: path.to_string(), size: up.size.saturating_sub(OVERHEAD), md5: None, ..up }
    }

    /// Send a readable file sealed and move the readable copy to the service's bin.
    /// When a sealed version exists already nothing is lost: app documents are
    /// merged, other files that differ are kept under a name of their own.
    fn take_in(&mut self, plain: &RemoteFile, sealed: Option<&RemoteFile>, taken: &dyn Fn(&str) -> bool) -> Result<Option<RemoteFile>, RemoteError> {
        let mut bytes = self.inner.download(plain)?;
        let mut path = plain.path.clone();
        let mut existing = None;
        if let Some(s) = sealed {
            let ours = self.download(s)?;
            if ours == bytes {
                self.inner.remove(plain)?;
                return Ok(None);
            }
            let docs = (serde_json::from_slice::<serde_json::Value>(&ours), serde_json::from_slice::<serde_json::Value>(&bytes));
            match docs {
                (Ok(a), Ok(b)) if path.starts_with(".nosidian/") => {
                    bytes = serde_json::to_vec_pretty(&merge_json(&a, &b)).map_err(|e| RemoteError::new("failed", e))?;
                    existing = Some(s.clone());
                }
                _ => path = crate::sync::conflict_name(&path, &self.label, taken),
            }
        }
        let mut up = self.upload(&path, &bytes, existing.as_ref())?;
        // Known content: a device that has the same file need not fetch it.
        up.md5 = Some(md5_hex(&bytes));
        self.inner.remove(plain)?;
        Ok(Some(up))
    }
}

impl Remote for Sealed<'_> {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
        let mut files = std::collections::BTreeMap::new();
        let mut readable = Vec::new();
        for f in self.inner.list()? {
            if f.path == KEY_FILE {
                continue;
            }
            if f.path.starts_with(".sealed/") {
                if let Some(path) = self.key.open_path(&f.path) {
                    files.insert(path.clone(), self.plain_view(&path, f));
                }
            } else if is_synced_path(&f.path) {
                readable.push(f);
            }
        }
        let total = readable.len();
        for (i, plain) in readable.into_iter().enumerate() {
            if self.cancel.as_ref().is_some_and(|c| c.load(std::sync::atomic::Ordering::SeqCst)) {
                return Err(RemoteError::new("failed", "cancelled"));
            }
            (self.on_seal)(i, total, &plain.path);
            let sealed = files.get(&plain.path).cloned();
            if let Some(up) = self.take_in(&plain, sealed.as_ref(), &|p| files.contains_key(p))? {
                files.insert(up.path.clone(), up);
            }
        }
        Ok(files.into_values().collect())
    }

    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
        let outer = self.outer(file);
        let sealed = self.inner.download(&outer)?;
        self.key.open(&file.path, &sealed)
    }

    fn upload(&mut self, path: &str, bytes: &[u8], existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
        let sealed = self.key.seal(path, bytes)?;
        let outer = existing.map(|e| self.outer(e));
        let up = self.inner.upload(&self.key.seal_path(path), &sealed, outer.as_ref())?;
        Ok(self.plain_view(path, up))
    }

    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError> {
        let outer = self.outer(file);
        self.inner.remove(&outer)
    }

    fn finish(&mut self) -> Result<(), RemoteError> {
        self.inner.finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::{sync, SyncOptions, SyncState};
    use std::collections::BTreeMap;

    #[derive(Default)]
    struct Mem {
        files: BTreeMap<String, (Vec<u8>, u64)>,
        n: u64,
    }
    impl Remote for Mem {
        fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
            Ok(self.files.iter().map(|(p, (b, r))| RemoteFile { path: p.clone(), rev: r.to_string(), md5: Some(md5_hex(b)), size: b.len() as u64, modified_ms: *r, id: p.clone() }).collect())
        }
        fn download(&mut self, f: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
            self.files.get(&f.path).map(|x| x.0.clone()).ok_or_else(|| RemoteError::new("missing", &f.path))
        }
        fn upload(&mut self, path: &str, bytes: &[u8], _: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
            self.n += 1;
            self.files.insert(path.into(), (bytes.to_vec(), self.n));
            Ok(RemoteFile { path: path.into(), rev: self.n.to_string(), md5: Some(md5_hex(bytes)), size: bytes.len() as u64, modified_ms: self.n, id: path.into() })
        }
        fn remove(&mut self, f: &RemoteFile) -> Result<(), RemoteError> {
            self.files.remove(&f.path);
            Ok(())
        }
    }

    fn opts() -> SyncOptions {
        SyncOptions { conflict_label: "2026-12-27 1200 Test".into(), max_bytes: 1 << 20, allow_mass_delete: false, now_ms: 5, cancel: None, remote_id: "m:sealed".into(), sync_deletes: false }
    }
    fn run(dir: &std::path::Path, m: &mut Mem, key: &VaultKey, st: &mut SyncState) -> crate::sync::SyncReport {
        let mut s = Sealed::new(m, key.clone(), "old device", None, Box::new(|_, _, _| {}));
        sync(dir, &mut s, st, &opts()).unwrap()
    }

    #[test]
    fn password_opens_the_key() {
        let k = VaultKey::generate().unwrap();
        let file = k.wrap_with("گنجینه 1", 1_000).unwrap();
        assert_eq!(VaultKey::unwrap(&file, "گنجینه 1").unwrap().to_text(), k.to_text());
        assert_eq!(VaultKey::unwrap(&file, "other").err().unwrap().code, "bad-password");
        assert!(VaultKey::from_text(&k.to_text()).is_some());
    }

    /// The same values are checked in src/web/sealed.test.ts.
    #[test]
    fn format_is_fixed() {
        let k = VaultKey::from_master([7; 32]);
        assert_eq!(k.seal_path("Notes/سلام.md"), include_str!("../tests/sealed-path.txt").trim());
        let sealed = STANDARD.decode(include_str!("../tests/sealed-file.txt").trim()).unwrap();
        assert_eq!(k.open("Notes/سلام.md", &sealed).unwrap(), "# سلام\n".as_bytes());
        assert!(k.open("Notes/other.md", &sealed).is_err());
    }

    #[test]
    #[ignore = "writes the fixtures"]
    fn write_fixtures() {
        let k = VaultKey::from_master([7; 32]);
        std::fs::write("tests/sealed-path.txt", k.seal_path("Notes/سلام.md")).unwrap();
        std::fs::write("tests/sealed-file.txt", STANDARD.encode(k.seal("Notes/سلام.md", "# سلام\n".as_bytes()).unwrap())).unwrap();
        std::fs::write("tests/sealed-key.json", k.wrap_with("گنجینه 1", 1_000).unwrap()).unwrap();
    }

    #[test]
    fn long_names_are_split() {
        let k = VaultKey::generate().unwrap();
        let path = format!("{}/یادداشت.md", "پوشهٔ بسیار طولانی/".repeat(20));
        let s = k.seal_path(&path);
        assert!(s.split('/').all(|p| p.len() <= NAME_PART));
        assert_eq!(k.open_path(&s).as_deref(), Some(path.as_str()));
        assert_eq!(VaultKey::generate().unwrap().open_path(&s), None);
    }

    #[test]
    fn seals_what_was_readable_and_syncs() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let mut m = Mem::default();
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        std::fs::write(a.path().join("Secret plan.md"), "buy a boat").unwrap();
        sync(a.path(), &mut m, &mut sa, &SyncOptions { remote_id: "m".into(), ..opts() }).unwrap();
        assert!(m.files.contains_key("Secret plan.md"));

        let k = VaultKey::generate().unwrap();
        let r = run(a.path(), &mut m, &k, &mut sa);
        assert!(r.conflicts.is_empty() && r.errors.is_empty());
        assert_eq!(m.files.len(), 1);
        assert!(m.files.iter().all(|(p, (b, _))| p.starts_with(".sealed/") && !p.contains("Secret") && !String::from_utf8_lossy(b).contains("boat")));
        // Nothing left to do, and the second device gets the note.
        let again = run(a.path(), &mut m, &k, &mut sa);
        assert_eq!((again.uploaded, again.downloaded), (0, 0));
        run(b.path(), &mut m, &k, &mut sb);
        assert_eq!(std::fs::read_to_string(b.path().join("Secret plan.md")).unwrap(), "buy a boat");
        // An edit replaces the sealed file.
        std::fs::write(b.path().join("Secret plan.md"), "buy a bigger boat").unwrap();
        run(b.path(), &mut m, &k, &mut sb);
        run(a.path(), &mut m, &k, &mut sa);
        assert_eq!(std::fs::read_to_string(a.path().join("Secret plan.md")).unwrap(), "buy a bigger boat");
        assert_eq!(m.files.len(), 1);
        // A device without encryption sends its own version: kept beside ours.
        m.upload("Secret plan.md", b"sell the boat", None).unwrap();
        run(a.path(), &mut m, &k, &mut sa);
        assert_eq!(std::fs::read_to_string(a.path().join("Secret plan.md")).unwrap(), "buy a bigger boat");
        assert_eq!(std::fs::read_dir(a.path()).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains("conflict")).count(), 1);
        assert!(m.files.keys().all(|p| p.starts_with(".sealed/")));
    }
}
