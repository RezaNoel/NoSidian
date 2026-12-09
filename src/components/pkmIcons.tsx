// Icons for the roles folders play in note systems (PARA, GTD, ACE, Zettelkasten).
import { Archive, BookOpen, CalendarDays, Clock, Compass, Folder, Hourglass, Inbox, Lightbulb, Library, ListTodo, NotebookPen, Rocket, Target, Zap } from "lucide-solid";

const ICONS: Record<string, typeof Folder> = {
  projects: Rocket, areas: Target, resources: Library, archive: Archive,
  inbox: Inbox, next: ListTodo, waiting: Hourglass, someday: Clock, reference: BookOpen,
  atlas: Compass, calendar: CalendarDays, efforts: Zap,
  fleeting: Lightbulb, literature: BookOpen, permanent: NotebookPen,
};
export const roleIcon = (role: string) => ICONS[role] ?? Folder;
