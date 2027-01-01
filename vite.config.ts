/// <reference types="vitest" />
import { defineConfig, transformWithEsbuild, type Plugin } from "vite";
import solid from "vite-plugin-solid";
import { readFileSync } from "node:fs";

const appVersion: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

const TARGET = ["es2021", "chrome105", "safari15"];

const host = process.env.TAURI_DEV_HOST;

/** The browser keeps a script's text in memory, with two bytes for every letter
 * as soon as one letter is outside Latin-1. Writing those few as \u escapes
 * halves it. The language files are all such letters and stay as they are. */
const latinScripts: Plugin = {
  name: "latin-scripts",
  apply: "build",
  enforce: "post",
  generateBundle: {
    // After Vite has filled in the names of the files that each import needs.
    order: "post",
    async handler(options, bundle) {
      if (options.sourcemap) return;
      await Promise.all(Object.values(bundle).map(async (c) => {
        if (c.type !== "chunk" || Object.keys(c.modules).some((id) => /locales[\\/][\w-]+\.ftl/.test(id))) return;
        const wide = c.code.match(/[^\x00-\xff]/g)?.length ?? 0;
        // An escape takes six letters, so it only pays when few are needed.
        if (!wide || wide * 5 > c.code.length) return;
        c.code = (await transformWithEsbuild(c.code, c.fileName, { charset: "ascii", minify: true, target: TARGET, sourcemap: false })).code;
      }));
    },
  },
};

// `--mode web` builds the browser version (PWA) served at rezanoel.ir/nosidian/app/.
export default defineConfig(({ mode, command }) => ({
  plugins: [solid(), latinScripts],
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
    target: TARGET,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    // Desktop/mobile app loaded from disk: one ~900 kB bundle (CodeMirror, marked) is fine.
    chunkSizeWarningLimit: 1200,
    outDir: mode === "web" ? "dist-web" : "dist",
  },
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./src/test-setup.ts"],
    server: { deps: { inline: [/solid-js/] } },
  },
  // Solid's development build is for the dev server and the tests only.
  resolve: { conditions: command === "build" ? ["browser"] : ["development", "browser"] },
}));
