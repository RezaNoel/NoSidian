// Files the person deleted on purpose in the app (a title's note removed with
// it from the shelf, ...). Sync reads this list (`.nosidian/deleted.json`) and
// carries just these deletions to the other devices, even while it otherwise
// only adds and updates. A file edited after its deletion is kept.
import { vaultDoc } from "./persist";

export interface DeletedFile { id: string; at: number }

const MAX = 500;
export const deletedFiles = vaultDoc<{ items: DeletedFile[] }>("deleted", () => ({ items: [] }));

/** Remember that `path` was deleted on purpose now. */
export function markDeletedOnPurpose(paths: string[], now = Date.now()): void {
  if (!paths.length) return;
  deletedFiles.update((d) => {
    const set = new Set(paths);
    d.items = [...(d.items ?? []).filter((x) => !set.has(x.id)), ...paths.map((id) => ({ id, at: now }))].slice(-MAX);
  });
}

/** New files were made at these paths: they are no longer deleted ones. */
export function forgetDeletions(paths: string[]): void {
  const set = new Set(paths);
  if (!(deletedFiles.state.items ?? []).some((x) => set.has(x.id))) return;
  deletedFiles.update((d) => { d.items = d.items.filter((x) => !set.has(x.id)); });
}
export const forgetDeletion = (path: string) => forgetDeletions([path]);
