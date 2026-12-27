// PDF tabs: which page each open PDF should show, and helpers to open a PDF
// at a page (from `[[file.pdf#page=5]]` links and citations).
import { createRoot, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type { PdfSpan } from "../lib/pdfText";
import { openNote } from "./vault";

const s = createRoot(() => {
  const [pages, setPages] = createStore<Record<string, number>>({});
  const [passage, setPassage] = createSignal<{ path: string; page: number; span: PdfSpan } | null>(null, { equals: false });
  return { pages, setPages, passage, setPassage };
});

export const pdfPages = s.pages;
export const setPdfPage = (path: string, page: number) => s.setPages(path, page);

/** The passage a followed link points to, marked until the next click in the PDF. */
export const pdfPassage = s.passage;
export const setPdfPassage = s.setPassage;

export function openPdfAt(path: string, page = 1, span: PdfSpan | null = null): void {
  const n = Math.max(1, Math.floor(page) || 1);
  s.setPassage(span && { path, page: n, span });
  s.setPages(path, n);
  openNote(path);
}
