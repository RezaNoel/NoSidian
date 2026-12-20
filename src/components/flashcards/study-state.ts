// Which deck the flashcards view should open on (set from other panels).
import { createSignal } from "solid-js";

export interface PendingStudy { deck: string | null; mode: "review" | "cram" }
const [pending, setPending] = createSignal<PendingStudy | undefined>(undefined);
export const pendingStudy = pending;
export const clearPendingStudy = () => setPending(undefined);
/**
 * Open the flashcards view straight into a session for a deck (null = all,
 * a note path = the cards of that note). Cram studies every card without
 * changing schedules.
 */
export const startStudy = (deck: string | null, mode: "review" | "cram" = "review") => setPending({ deck, mode });

const [tab, setTab] = createSignal<string | undefined>(undefined);
/** A flashcards page tab to open (set from other panels). */
export const pendingTab = tab;
export const clearPendingTab = () => setTab(undefined);
export const openFlashcardsTab = (name: string) => setTab(name);
