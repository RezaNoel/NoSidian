// Coloured highlights written the Obsidian way: `==🔴text==`.
export const EMOJI_COLORS: Record<string, string> = { "🔴": "red", "🟠": "orange", "🟡": "yellow", "🟢": "green", "🔵": "blue", "🟣": "purple" };

/** The colour name and the length of its emoji at the start of a highlight's text. */
export function emojiColor(text: string): { color: string; length: number } | null {
  const first = String.fromCodePoint(text.codePointAt(0) ?? 32);
  const color = EMOJI_COLORS[first];
  return color && text.length > first.length ? { color, length: first.length } : null;
}
