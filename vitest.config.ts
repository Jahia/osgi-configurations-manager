import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { alias } from "./vite.config.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      ...alias,
      // SUPPORT-646: jsdom-safe stubs for the Monaco editor (S42/G25). The real editor cannot
      // run in jsdom; deep editor behaviour is covered by Cypress (S50).
      { find: /^monaco-editor$/, replacement: fromRoot("./test-mocks/monaco-editor.js") },
      {
        find: /^monaco-editor\/editor\/browser\/config\/tabFocus\.js$/,
        replacement: fromRoot("./test-mocks/monaco-tabFocus.js"),
      },
      { find: /^monaco-yaml$/, replacement: fromRoot("./test-mocks/monaco-yaml.js") },
    ],
  },
  // The tests compile JSX as the bundle does: React.createElement, never react/jsx-runtime.
  oxc: { jsx: { runtime: "classic" } },
  test: {
    environment: "jsdom",
    globals: true,
    // The Moonstone dialogs render slowly in jsdom when every file runs at once.
    testTimeout: 15000,
    setupFiles: ["./vitest.setup.ts"],
    // Moonstone imports its stylesheet: Vite must load it, Node cannot.
    server: { deps: { inline: [/@jahia\/moonstone/] } },
    include: ["src/javascript/**/*.test.{js,jsx,ts,tsx}", "*.test.{js,ts}"],
  },
});
