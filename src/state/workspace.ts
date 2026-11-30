// Local workspace notes store (plain Markdown). Persists locally and provides
// safe confined access for both the editor and user-approved Local Agent actions.
import { createRoot, createSignal } from "solid-js";

export interface WorkspaceNote {
  id: string;
  path: string;
  title: string;
  content: string;
  updatedAt: number;
}

const LS_NOTES_KEY = "nosidian.workspace.notes";

const SEED_NOTES: WorkspaceNote[] = [
  {
    id: "note-architecture",
    path: "notes/architecture-overview.md",
    title: "Architecture & Privacy Overview",
    content: `# NoSidian Local-First Architecture

- Core logic lives in \`crates/nosidian-core\` (pure Rust, zero telemetry).
- UI runs in SolidJS + TypeScript with Fluent localization strictly for English and Farsi (RTL).
- Settings, vaults, fonts, models, and chats stay on the user's device.
- macOS packaging targets Apple Silicon & Intel universal bundles with Hardened Runtime.`,
    updatedAt: 1732800000000,
  },
  {
    id: "note-persian",
    path: "notes/persian-typography.md",
    title: "یادداشت تایپوگرافی فارسی",
    content: `# راهنمای نگارش فارسی در NoSidian

- جهت متن در حالت فارسی به‌صورت خودکار راست‌به‌چپ (RTL) می‌شود.
- اعداد و مسیرهای فایل در بلوک‌های جداگانه خوانا می‌مانند.
- می‌توانید فونت‌های فارسی مانند Vazirmatn یا Sahel را از بخش مدیریت فونت به‌صورت محلی نصب کنید.`,
    updatedAt: 1732803600000,
  },
  {
    id: "note-macos",
    path: "notes/macos-release-notes.md",
    title: "macOS Release & Signing Notes",
    content: `# macOS Packaging Checklist

1. Build and test natively on \`macos-14\` via GitHub Actions.
2. Bundle \`.dmg\` and \`.app\` with Hardened Runtime entitlements.
3. Optional Apple Developer signing reads secrets from GitHub Actions environment without logging credentials.`,
    updatedAt: 1732807200000,
  },
];

export function sanitizeNotePath(rawPath: string): string | null {
  const cleaned = rawPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.startsWith(".")) return null;
  const segments = cleaned.split("/").filter(Boolean);
  if (segments.some((s) => s === "." || s === ".." || s.startsWith("."))) return null;
  const joined = segments.join("/");
  if (!joined.endsWith(".md") && !joined.endsWith(".txt")) return `${joined}.md`;
  return joined;
}

function loadInitialNotes(): WorkspaceNote[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(LS_NOTES_KEY) : null;
    if (!raw) return SEED_NOTES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* ignore storage errors */
  }
  return SEED_NOTES;
}

function persistNotes(notes: WorkspaceNote[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notes));
    }
  } catch {
    /* storage unavailable */
  }
}

const workspaceStore = createRoot(() => {
  const [notes, setNotes] = createSignal<WorkspaceNote[]>(loadInitialNotes());
  const [activeNoteId, setActiveNoteId] = createSignal<string>(notes()[0]?.id ?? "");

  const saveNote = (id: string, title: string, path: string, content: string): WorkspaceNote | null => {
    const safePath = sanitizeNotePath(path);
    if (!safePath) return null;
    const now = Date.now();
    let updated: WorkspaceNote | null = null;
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, title: title.trim() || "Untitled", path: safePath, content, updatedAt: now };
        return updated;
      });
      persistNotes(next);
      return next;
    });
    return updated;
  };

  const createNote = (title: string, path: string, content: string): WorkspaceNote | null => {
    const safePath = sanitizeNotePath(path);
    if (!safePath) return null;
    const existing = notes().find((n) => n.path.toLowerCase() === safePath.toLowerCase());
    if (existing) {
      return saveNote(existing.id, title, safePath, content);
    }
    const created: WorkspaceNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      path: safePath,
      title: title.trim() || "Untitled",
      content,
      updatedAt: Date.now(),
    };
    setNotes((prev) => {
      const next = [created, ...prev];
      persistNotes(next);
      return next;
    });
    setActiveNoteId(created.id);
    return created;
  };

  const deleteNote = (id: string): void => {
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      persistNotes(next);
      if (activeNoteId() === id) setActiveNoteId(next[0]?.id ?? "");
      return next;
    });
  };

  return { notes, activeNoteId, setActiveNoteId, saveNote, createNote, deleteNote };
});

export const workspaceNotes = workspaceStore.notes;
export const activeNoteId = workspaceStore.activeNoteId;
export const setActiveNoteId = workspaceStore.setActiveNoteId;
export const saveWorkspaceNote = workspaceStore.saveNote;
export const createWorkspaceNote = workspaceStore.createNote;
export const deleteWorkspaceNote = workspaceStore.deleteNote;
