// What the graph shows and how it looks.
import { DEFAULT_LINK_FIELDS, type ManualLink } from "../core/graphEntities";
import { DEFAULT_GRAPH_SETTINGS } from "../core/graphPrefs";
import type { GraphSettings } from "../core/types";
import { vaultDoc } from "./persist";

export type GraphExtra = {
  showTags: boolean; centerForce: number; layout: "network" | "islands" | "ring";
  /** Link notes through their properties (director, author, people...). */
  fieldLinks: boolean;
  /** Which properties to read, comma separated. */
  linkFields: string;
  /** A shared value needs this many notes before it shows. */
  sharedMin: number;
  /** Links drawn by hand in the graph. */
  manualLinks: ManualLink[];
  /** Free space kept between nodes, so they push each other apart. */
  spacing: number;
  /** Nodes dropped by hand stay where they were put: id → [x, y]. */
  pins: Record<string, [number, number]>;
  /** Kinds of nodes left out (notes, films, books, people, tags, values). */
  hideKinds: string[];
  /** Folders whose notes are left out ("" is the vault root). */
  hideFolders: string[];
  hideFiles?: string[];
  /** Colours by search: the first query a node matches gives its colour. */
  colorGroups?: { query: string; color: string }[];
  /** Files that notes link to or show. */
  showFiles?: boolean;
  /** Links to notes that do not exist yet. */
  showMissing?: boolean;
  /** Arrows from the note that has the link to the one it names. */
  arrows?: boolean;
  /** Local graph: how many links away, which way they go, and links among the neighbours. */
  depth?: number;
  localIn?: boolean;
  localOut?: boolean;
  localAll?: boolean;
};
/** The graph's settings, kept with the vault. */
export const graphPrefs = vaultDoc<GraphSettings & GraphExtra>("graph", () => ({
  ...DEFAULT_GRAPH_SETTINGS, customPalette: [...DEFAULT_GRAPH_SETTINGS.customPalette], showTags: false, centerForce: 2, layout: "network",
  fieldLinks: true, linkFields: DEFAULT_LINK_FIELDS.join(", "), sharedMin: 2, manualLinks: [], spacing: 18, pins: {}, hideKinds: [], hideFolders: [],
}));
