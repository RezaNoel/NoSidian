// Which conflicted file the conflicts page shows first (from the file list's merge badge).
import { createSignal } from "solid-js";
import { openView } from "./views";

const [target, setTarget] = createSignal<string | null>(null);
export const conflictTarget = target;
export const clearConflictTarget = () => setTarget(null);

export function openConflict(original: string): void {
  setTarget(original);
  void openView("conflicts");
}
