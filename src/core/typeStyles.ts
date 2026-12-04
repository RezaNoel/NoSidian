// Type styles: matched pairs of heading and text faces with heading, list and
// quote styling designed to go together. Picked in Settings › Appearance; the
// reader and the editor's live preview both draw from these variables.

export interface TypeStyle {
  id: string;
  /** Heading face (CSS stack). */
  heading: string;
  /** Text face for notes (CSS stack); "" keeps the interface font. */
  body: string;
  /** CSS variables set on <html> while the style is on. */
  vars: Record<string, string>;
}

const SANS = "system-ui, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";
// Persian and Arabic text falls back to Vazirmatn in every style.
const fa = (stack: string) => `${stack}, 'Vazirmatn', ${SANS}`;

export const TYPE_STYLES: TypeStyle[] = [
  {
    id: "default",
    heading: "", body: "",
    vars: {},
  },
  {
    id: "editorial",
    heading: fa(`'Playfair Display', ${SERIF}`), body: fa("'Source Sans 3'"),
    vars: {
      "--h1-size": "2.3em", "--h2-size": "1.6em", "--h3-size": "1.25em", "--h-weight": "700", "--h-tracking": "-0.01em",
      "--h1-align": "start", "--h2-rule": "none", "--h1-rule": "2px solid var(--text-primary)", "--h1-pad": "0.25em",
      "--quote-style": "italic", "--quote-border": "0", "--quote-bg": "transparent", "--quote-size": "1.15em", "--quote-font": `'Playfair Display', ${SERIF}`,
      "--bullet": "'—'", "--note-leading": "1.8",
    },
  },
  {
    id: "book",
    heading: fa(`'Newsreader', ${SERIF}`), body: fa(`'Newsreader', ${SERIF}`),
    vars: {
      "--h1-size": "2.1em", "--h2-size": "1.5em", "--h3-size": "1.2em", "--h-weight": "600", "--h-tracking": "0",
      "--h1-align": "center", "--h2-rule": "none", "--h2-align": "center", "--h3-style": "italic",
      "--quote-style": "italic", "--quote-border": "0", "--quote-bg": "transparent", "--quote-pad": "0 2em",
      "--bullet": "'·'", "--note-leading": "1.85", "--note-scale": "1.08",
    },
  },
  {
    id: "modern",
    heading: fa("'Space Grotesk'"), body: fa("'Inter'"),
    vars: {
      "--h1-size": "2.2em", "--h2-size": "1.5em", "--h3-size": "1.2em", "--h-weight": "700", "--h-tracking": "-0.03em",
      "--h2-rule": "none", "--h1-rule": "4px solid var(--accent)", "--h1-pad": "0.2em", "--h1-rule-width": "2.2em",
      "--bullet": "'▪'", "--bullet-color": "var(--accent)", "--note-leading": "1.7",
    },
  },
  {
    id: "academic",
    heading: fa(`'Merriweather', ${SERIF}`), body: fa(`'Crimson Pro', ${SERIF}`),
    vars: {
      "--h1-size": "1.9em", "--h2-size": "1.3em", "--h3-size": "1.1em", "--h-weight": "700", "--h-tracking": "0.01em",
      "--h2-transform": "uppercase", "--h2-tracking": "0.08em", "--h2-rule": "1px solid var(--border-strong)",
      "--quote-border": "2px solid var(--text-muted)", "--quote-bg": "transparent",
      "--bullet": "'◦'", "--note-leading": "1.75", "--note-scale": "1.1",
    },
  },
  {
    id: "friendly",
    heading: fa("'Poppins'"), body: fa("'Nunito'"),
    vars: {
      "--h1-size": "2em", "--h2-size": "1.45em", "--h3-size": "1.2em", "--h-weight": "600",
      "--h1-color": "var(--accent)", "--h2-rule": "none", "--h2-color": "color-mix(in srgb, var(--accent) 65%, var(--text-primary))",
      "--quote-border": "0", "--quote-radius": "14px",
      "--bullet": "'●'", "--bullet-color": "var(--accent)", "--bullet-size": "0.7em", "--note-leading": "1.8",
    },
  },
  {
    id: "technical",
    heading: "'JetBrains Mono', ui-monospace, 'Vazirmatn', monospace", body: fa("'IBM Plex Mono', 'Inter'"),
    vars: {
      "--h1-size": "1.6em", "--h2-size": "1.3em", "--h3-size": "1.1em", "--h-weight": "700", "--h-tracking": "-0.01em",
      "--h1-color": "var(--accent)", "--h2-rule": "1px dashed var(--border-strong)", "--h-prefix-color": "var(--accent)",
      "--quote-bg": "transparent", "--quote-border": "3px solid var(--text-muted)",
      "--bullet": "'›'", "--bullet-color": "var(--accent)", "--note-leading": "1.7", "--note-scale": "0.95",
    },
  },
  {
    id: "persian",
    heading: `'Vazirmatn', ${SANS}`, body: `'Vazirmatn', ${SANS}`,
    vars: {
      "--h1-size": "2em", "--h2-size": "1.5em", "--h3-size": "1.22em", "--h-weight": "800",
      "--h2-rule": "none", "--h1-rule": "3px solid var(--accent)", "--h1-pad": "0.2em", "--h1-rule-width": "3em",
      "--bullet": "'◆'", "--bullet-color": "var(--accent)", "--bullet-size": "0.6em", "--note-leading": "2",
    },
  },
];

export const typeStyle = (id: string): TypeStyle => TYPE_STYLES.find((x) => x.id === id) ?? TYPE_STYLES[0];

/** Every variable any style sets, so switching style clears the old ones. */
const ALL_VARS = [...new Set(TYPE_STYLES.flatMap((x) => Object.keys(x.vars)))];

export function applyTypeStyle(id: string, root: HTMLElement): void {
  const s = typeStyle(id);
  root.dataset.typeStyle = s.id;
  for (const k of ALL_VARS) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(s.vars)) root.style.setProperty(k, v);
  if (s.heading) root.style.setProperty("--font-heading", s.heading); else root.style.removeProperty("--font-heading");
  if (s.body) root.style.setProperty("--font-note", s.body); else root.style.removeProperty("--font-note");
}
