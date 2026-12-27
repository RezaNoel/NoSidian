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

/** The folders of a path, each short enough to stand beside the others. */
export function pathParts(path: string, each = 26, most = 7): string[] {
  const parts = path.split("/").filter(Boolean).map((x) => midCut(x, each));
  return parts.length <= most ? parts : [...parts.slice(0, 2), "…", ...parts.slice(parts.length - (most - 3))];
}
