// MD5, only because Evernote names a note's files by it. Browsers have none built in.
const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

export function md5(data: Uint8Array): string {
  const size = ((data.length + 8) >> 6 << 6) + 64, buf = new Uint8Array(size), view = new DataView(buf.buffer);
  buf.set(data);
  buf[data.length] = 0x80;
  view.setUint32(size - 8, (data.length * 8) >>> 0, true);
  view.setUint32(size - 4, Math.floor(data.length / 2 ** 29), true);
  let a = 0x67452301, b = 0xefcdab89 | 0, c = 0x98badcfe | 0, d = 0x10325476;
  for (let at = 0; at < size; at += 64) {
    const a0 = a, b0 = b, c0 = c, d0 = d;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = r === 0 ? (b & c) | (~b & d) : r === 1 ? (d & b) | (~d & c) : r === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) & 15 : r === 2 ? (3 * i + 5) & 15 : (7 * i) & 15;
      const x = (a + f + K[i] + view.getInt32(at + g * 4, true)) | 0, s = S[r * 4 + (i & 3)];
      a = d; d = c; c = b; b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    a = (a + a0) | 0; b = (b + b0) | 0; c = (c + c0) | 0; d = (d + d0) | 0;
  }
  const out = new DataView(new ArrayBuffer(16));
  [a, b, c, d].forEach((x, i) => out.setInt32(i * 4, x, true));
  return [...new Uint8Array(out.buffer)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
