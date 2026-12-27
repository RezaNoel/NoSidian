// Icons for commands put on a bar. Commands without one of their own share a plain icon.
import {
  AudioLines, BookOpen, Bookmark, Brain, CalendarClock, CalendarDays, Clapperboard, Clock, Command, FileSearch, FolderKanban, FolderPlus, Globe, History,
  LayoutDashboard, LayoutTemplate, Lightbulb, ListChecks, Mic, Network, PanelLeft, PanelRight, PenLine, Pencil, Redo2, Replace, Save, Search, Settings,
  Shuffle, SmilePlus, Square, SquarePen, SquareTerminal, Star, SunMoon, Table2, Timer, Trash2, Undo2, Users, ZoomIn, ZoomOut, ArrowLeft, ArrowRight,
} from "lucide-solid";

const ICONS: Record<string, typeof Command> = {
  "quick-note": Lightbulb, "voice-note": Mic, "record-start": AudioLines, "record-stop": Square, "quick-switcher": FileSearch, "command-palette": Command,
  "new-note": SquarePen, "new-from-template": LayoutTemplate, "insert-template": LayoutTemplate, "insert-date": CalendarClock, "insert-time": Clock,
  "new-folder": FolderPlus, "daily-note": CalendarDays, search: Search, settings: Settings, "toggle-left": PanelLeft, "toggle-right": PanelRight,
  "toggle-reader": BookOpen, "mode-reader": BookOpen, "mode-editor": Pencil, "toggle-live": PenLine, "delete-note": Trash2, find: Search, "find-replace": Replace,
  "text-bigger": ZoomIn, "text-smaller": ZoomOut, "random-note": Shuffle, star: Star, "next-theme": SunMoon, "open-dashboard": LayoutDashboard,
  "open-graph": Network, "open-flashcards": Brain, "open-projects": FolderKanban, "open-media": Clapperboard, "open-people": Users, "open-mood": SmilePlus,
  "open-habits": ListChecks, "open-bookmarks": Bookmark, "open-zen": Timer, "web-open": Globe, "base-new": Table2, "workspaces-save": Save,
  "nav-back": ArrowLeft, "nav-forward": ArrowRight, undo: Undo2, redo: Redo2, "deleted-files": History,
};
export const commandIcon = (id: string): typeof Command => ICONS[id] ?? SquareTerminal;
