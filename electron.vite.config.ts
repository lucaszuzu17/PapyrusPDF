import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

// Two builds of the same source (ADR-004):
// - the published build, in out/: `electron-vite build`;
// - the test build, in out-test/: `electron-vite build --mode e2e`. Only this one has the click-through
//   test hook (src/main/test-hook.ts), and its own folder keeps it out of the installer.
export default defineConfig(({ mode }) => {
  const isTestBuild = mode === "e2e";
  const outDir = (target: string) => resolve(isTestBuild ? "out-test" : "out", target);
  return {
    main: {
      define: { __E2E_BUILD__: JSON.stringify(isTestBuild) },
      build: {
        outDir: outDir("main"),
        // mupdf and tesseract.js load WASM/data files from node_modules at run time
        externalizeDeps: true,
      },
    },
    preload: {
      build: {
        outDir: outDir("preload"),
        externalizeDeps: true,
        // a sandboxed window loads only a single CommonJS preload (ADR-005)
        rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
      },
    },
    renderer: {
      root: resolve("src/renderer"),
      build: {
        outDir: outDir("renderer"),
        rollupOptions: { input: resolve("src/renderer/index.html") },
      },
      plugins: [react()],
    },
  };
});
