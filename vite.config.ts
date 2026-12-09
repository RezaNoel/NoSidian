/// <reference types="vitest" />
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { readFileSync } from "node:fs";

const appVersion: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

const host = process.env.TAURI_DEV_HOST;

// `--mode web` builds the browser version (PWA) served at rezanoel.ir/nosidian/app/.
export default defineConfig(({ mode }) => ({
  plugins: [solid()],
  // The version number for the browser version, which has no Tauri getVersion.
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  base: mode === "web" ? "/nosidian/app/" : "/",
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**", "**/target/**"] },
    fs: { allow: ["."] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: ["es2021", "chrome105", "safari15"],
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    // Desktop/mobile app loaded from disk: one ~900 kB bundle (CodeMirror, marked) is fine.
    chunkSizeWarningLimit: 1200,
    outDir: mode === "web" ? "dist-web" : "dist",
  },
  test: {
    environment: "jsdom",
    globals: false,
    server: { deps: { inline: [/solid-js/] } },
  },
  resolve: { conditions: ["development", "browser"] },
}));
