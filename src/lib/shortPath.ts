// Long folder paths in little room: the folder itself stays readable, and what
// is left out comes from the middle, never from the end.

/** Cut from the middle: long names that differ only at the end stay apart. */
export function midCut(text: string, max: number): string {
  const all = [...text];
  if (all.length <= max) return text;
  const end = Math.floor((max - 1) / 2);
  return `${all.slice(0, max - 1 - end).join("").trimEnd()}…${all.slice(all.length - end).join("").trimStart()}`;
}

/** A path on one line: its first folder, a gap, and the last folders. */
export function shortPath(path: string, max = 60): string {
  const parts = path.split("/").filter(Boolean);
  const full = parts.join(" / ");
  if ([...full].length <= max) return full;
  const last = midCut(parts[parts.length - 1], Math.max(12, Math.floor(max * 0.55)));
  if (parts.length === 1) return last;
  let room = max - [...last].length - 3;
  const parent = midCut(parts[parts.length - 2], Math.max(8, Math.min(room - (parts.length > 2 ? 10 : 0), 24)));
  if (parts.length === 2) return `${parent} / ${last}`;
  room -= [...parent].length + 3;
  const first = midCut(parts[0], Math.max(6, room - (parts.length > 3 ? 4 : 0)));
  return [first, ...(parts.length > 3 ? ["…"] : []), parent, last].join(" / ");
}

/** A name in two parts: the first may be cut short, the second (its last word or letters) always shows. */
export function nameEnds(name: string): [string, string] {
  const all = [...name];
  if (all.length < 18) return [name, ""];
  const near = all.slice(-12).join(""), space = near.indexOf(" ");
  if (space >= 0 && space < near.length - 1) return [name.slice(0, name.length - near.length + space), near.slice(space)];
  // Letters of these scripts are joined: a cut inside a word would change them.
  if (/[\u0590-\u08ff\u0900-\u097f]/.test(near)) return [name, ""];
  return [all.slice(0, -7).join(""), all.slice(-7).join("")];
}
/** The writing direction of the first letter in a text. */
export const dirOf = (text: string): "rtl" | "ltr" => (/^[^\p{L}]*[\u0590-\u08ff]/u.test(text) ? "rtl" : "ltr");

/** The folders of a path, each short enough to stand beside the others. */
export function pathParts(path: string, each = 26, most = 7): string[] {
  const parts = path.split("/").filter(Boolean).map((x) => midCut(x, each));
  return parts.length <= most ? parts : [...parts.slice(0, 2), "…", ...parts.slice(parts.length - (most - 3))];
}
