/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
    // prosemirror-codemark ships no exports map, only "main" (CommonJS) and "module" (ESM), and vitest
    // resolves "main" by default. That build's require("prosemirror-state") loads dist/index.cjs beside
    // the ESM dist/index.js that @tiptap/pm/state imports: two module instances, and the first Editor
    // throws "RangeError: Adding different instances of a keyed plugin". The production build already
    // prefers "module"; this makes the tests resolve the same way.
    mainFields: ["module", "main"],
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // i18next-icu's ES build default-imports intl-messageformat, which has no exports map and a CommonJS "main": Node
    // hands it the whole module.exports, and a text's {placeholders} stay unfilled. Vite unwraps that default, and
    // likewise that of tippy.js, which Tiptap's menus import.
    server: { deps: { inline: [/@tiptap\//, "i18next-icu"] } },
  },
});
