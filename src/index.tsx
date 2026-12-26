import { render } from "solid-js/web";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/features.css";
import "./styles/wellbeing.css";
import "./styles/site.css";
import "./styles/bases.css";
import "./styles/tools.css";
import "./styles/editor.css";
import "./styles/mobile.css";
import "./styles/academia.css";
import "katex/dist/katex.min.css";
import { App } from "./App";
import { initSettings } from "./state/settings";
import { initVoice } from "./a11y/voice";
import { installSafeArea } from "./lib/safeArea";
import { watchStaleBuild } from "./web/chunks";
import { isWeb } from "./web/env";

const root = document.getElementById("root");
if (root) {
  installSafeArea();
  void initSettings().finally(() => {
    initVoice();
    render(() => <App />, root);
  });
}

// Browser version: installable app that opens offline (notes come from Drive).
if (isWeb()) {
  watchStaleBuild();
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => { void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js?v=${__APP_VERSION__}`, { updateViaCache: "none" }).catch(() => undefined); });
  }
}
