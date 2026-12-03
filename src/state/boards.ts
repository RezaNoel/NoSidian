// "New mind map", "New canvas" and "New drawing": shared by the file
// explorer menus and the command palette. Each respects its module switch.
import { t } from "../i18n";
import { enabledModules } from "./modules";
import { settings } from "./settings";
import { askText } from "./ui";

const on = (id: "mindmap" | "canvas") => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);
export const mindmapOn = () => on("mindmap");
export const canvasOn = () => on("canvas");

export async function newMindmapFile(folder?: string): Promise<void> {
  const { newMindmap } = await import("../components/MindmapView");
  await newMindmap(folder);
}

export async function newCanvasFile(folder = "", drawing = false): Promise<void> {
  const name = await askText(drawing ? t("canvas-new-drawing") : t("canvas-new"), drawing ? t("canvas-drawing-name") : t("canvas-new-name"), t("action-create"));
  if (!name?.trim()) return;
  const { createCanvasFile } = await import("../components/canvas/CanvasView");
  // A new drawing opens with the pen ready.
  if (drawing) pendingTool = "pen";
  await createCanvasFile(name.trim(), folder, "", true);

}

let pendingTool: string | null = null;
/** Tool a just-created board should start with (read once). */
export function takeBoardTool(): string | null { const t2 = pendingTool; pendingTool = null; return t2; }
