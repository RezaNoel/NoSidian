// Other names of notes (`aliases` in their properties), kept in step with the
// vault so links, suggestions and the quick switcher know them.
import { createEffect, createResource, createRoot } from "solid-js";
import { backend } from "../backend";
import { aliasMap, setLinkAliases } from "../lib/markdown";
import type { NoteAliases } from "./types";
import { indexRev, vault } from "./vault";

const none: NoteAliases[] = [];

/** Notes that have other names. */
export const noteAliases = createRoot(() => {
  const [list] = createResource(
    () => ({ root: vault()?.root, rev: indexRev() }),
    ({ root }) => (root ? backend.aliases().catch(() => none) : none),
    { initialValue: none },
  );
  createEffect(() => setLinkAliases(aliasMap(list.latest ?? none)));
  return () => list.latest ?? none;
});
