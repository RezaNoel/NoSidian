// Phones often pause the app while the browser is in front, so Google's
// redirect back to NoSidian never arrives. After approving, the person can
// copy the browser's address and paste it here to finish signing in.
import { createSignal } from "solid-js";
import { t } from "../../i18n";
import { toast } from "../../state/ui";

export function PasteRedirect() {
  const [value, setValue] = createSignal("");
  const submit = async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("google_paste_redirect", { url: value() });
      setValue("");
    } catch (e) {
      const code = (e as { code?: string })?.code;
      toast(t(code === "google-bad-paste" ? "err-google-bad-paste" : "err-google-failed"), true);
    }
  };
  return (
    <form class="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p class="hint">{t("google-paste-help")}</p>
      <div class="row">
        <input class="input" dir="ltr" inputmode="url" placeholder="http://127.0.0.1:…/?state=…&code=…" aria-label={t("google-paste-label")} value={value()} onInput={(e) => setValue(e.currentTarget.value)} />
        <button class="btn sm" type="submit" disabled={!value().includes("code=") && !value().includes("error=")}>{t("google-paste-label")}</button>
      </div>
    </form>
  );
}
