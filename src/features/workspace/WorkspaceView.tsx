import { Show, createEffect, createSignal } from "solid-js";
import { t } from "../../i18n";
import { announce } from "../../a11y/announcer";
import {
  activeNoteId,
  deleteWorkspaceNote,
  saveWorkspaceNote,
  workspaceNotes,
} from "../../state/workspace";

export function WorkspaceView() {
  const currentNote = () => workspaceNotes().find((n) => n.id === activeNoteId()) ?? workspaceNotes()[0] ?? null;

  const [title, setTitle] = createSignal("");
  const [path, setPath] = createSignal("");
  const [content, setContent] = createSignal("");
  const [notice, setNotice] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(() => {
    const n = currentNote();
    if (n) {
      setTitle(n.title);
      setPath(n.path);
      setContent(n.content);
      setNotice(null);
      setError(null);
    }
  });

  const handleSave = (e: Event) => {
    e.preventDefault();
    const n = currentNote();
    if (!n) return;
    const saved = saveWorkspaceNote(n.id, title(), path(), content());
    if (!saved) {
      setError(t("error-path-outside-boundary"));
      setNotice(null);
      return;
    }
    setError(null);
    setNotice(t("notes-saved-notice"));
    announce(t("notes-saved-notice"));
  };

  return (
    <div class="view-stack">
      <header class="view-header">
        <h1>{t("notes-title")}</h1>
        <p>{t("notes-subtitle")}</p>
      </header>

      <Show
        when={currentNote()}
        fallback={
          <section class="glass view-section">
            <p class="item-row-desc">{t("notes-empty")}</p>
          </section>
        }
      >
        {(note) => (
          <form class="glass view-section" onSubmit={handleSave}>
            <div class="fields">
              <div class="field">
                <label for="note-title-input">{t("notes-title-label")}</label>
                <input
                  id="note-title-input"
                  type="text"
                  dir="auto"
                  value={title()}
                  onInput={(e) => setTitle(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="note-path-input">{t("notes-path-label")}</label>
                <input
                  id="note-path-input"
                  type="text"
                  class="mono-ltr"
                  value={path()}
                  onInput={(e) => setPath(e.currentTarget.value)}
                />
              </div>
            </div>

            <div class="field">
              <label for="note-content-input">{t("notes-content-label")}</label>
              <textarea
                id="note-content-input"
                dir="auto"
                rows={12}
                value={content()}
                onInput={(e) => setContent(e.currentTarget.value)}
              />
            </div>

            <Show when={error()}>
              {(msg) => <div class="notice notice-danger" role="alert">{msg()}</div>}
            </Show>
            <Show when={notice()}>
              {(msg) => <div class="notice notice-ok" role="status">{msg()}</div>}
            </Show>

            <div class="btn-row">
              <button type="submit" class="btn btn-primary">{t("notes-save")}</button>
              <button
                type="button"
                class="btn btn-danger"
                onClick={() => deleteWorkspaceNote(note().id)}
              >
                {t("notes-delete")}
              </button>
            </div>
          </form>
        )}
      </Show>
    </div>
  );
}
