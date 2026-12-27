// Obsidian's class names and colours on the page, for its plugins and themes.
import { createEffect, createRoot, on } from "solid-js";
import { obsidianLook, settings } from "../state/settings";
import { pref } from "../state/prefs";
import { isMobile } from "../state/ui";
import "../styles/plugins.css";

const mark = (): void => {
  const light = document.documentElement.dataset.scheme === "light";
  document.body.classList.toggle("theme-dark", !light);
  document.body.classList.toggle("theme-light", light);
};
mark();
const os = /Android/i.test(navigator.userAgent) ? "mod-android" : /Mac/i.test(navigator.userAgent) ? "mod-macos" : /Win/i.test(navigator.userAgent) ? "mod-windows" : "mod-linux";
document.body.classList.add(...(isMobile() ? ["is-mobile", innerWidth < 600 ? "is-phone" : "is-tablet"] : ["is-desktop"]), os, "obsidian-app", "show-view-header", "show-ribbon", "is-focused");
createRoot(() => createEffect(on(() => [settings.appearance.theme, obsidianLook(), pref("obsidianMode")], () => queueMicrotask(mark), { defer: true })));
