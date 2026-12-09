// "New mind map" and "New canvas": shared by the file explorer menus, the
// home page and the command palette. Each respects its module switch. A
// canvas is also the drawing board (pen, shapes, text), so there is one
// kind of board, made in one click with a free name.
import { tPlain } from "../i18n";
import { enabledModules } from "./modules";
import { settings } from "./settings";

const on = (id: "mindmap" | "canvas") => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);
export const mindmapOn = () => on("mindmap");
export const canvasOn = () => on("canvas");

export async function newMindmapFile(folder?: string): Promise<void> {
  const { newMindmap } = await import("../components/MindmapView");
  await newMindmap(folder);
}

/** Create "Canvas", "Canvas 2"... in `folder` and open it. No name to think of: rename it any time. */
export async function newCanvasFile(folder = ""): Promise<string | null> {
  const { createCanvasFile } = await import("../components/canvas/CanvasView");
  return createCanvasFile(tPlain("canvas-new-name"), folder, "", true);
}
