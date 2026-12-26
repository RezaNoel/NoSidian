// Obsidian's class names and colours on the page, for its plugins and themes.
import { createEffect, createRoot, on } from "solid-js";
import { settings } from "../state/settings";
import { isMobile } from "../state/ui";
import "../styles/plugins.css";

const mark = (): void => {
  const light = document.documentElement.dataset.scheme === "light";
  document.body.classList.toggle("theme-dark", !light);
  document.body.classList.toggle("theme-light", light);
};
mark();
document.body.classList.add(isMobile() ? "is-mobile" : "is-desktop", "obsidian-app");
createRoot(() => createEffect(on(() => settings.appearance.theme, () => queueMicrotask(mark), { defer: true })));
