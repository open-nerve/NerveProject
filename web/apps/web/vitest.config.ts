/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineConfig } from "vitest/config";

// The tests read the route table and the source, in Node. Without this file vitest would load vite.config.ts,
// the app's build configuration, and run its React Router plugin, which the tests do not use. Imports that
// start with "@/" resolve through tsconfig.json's paths, as in the build.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // prosemirror-codemark ships no exports map, only "main" (CommonJS) and "module" (ESM). Its CommonJS build
    // require()s a second ProseMirror instance beside the ESM one @tiptap/pm imports, and a real editor throws
    // "Adding different instances of a keyed plugin". Production resolves "module"; only this package is sent
    // there, because a global mainFields moves every exports-less dependency onto an ESM build that vitest must
    // then transform, and the whole suite slows down.
    alias: [{ find: /^prosemirror-codemark$/, replacement: "prosemirror-codemark/dist/esm/index.js" }],
  },
  test: {
    environment: "node",
    // The one style sheet a test reads (styles/globals.test.ts); any other is empty in the tests.
    css: { include: [/\/styles\/globals\.css/] },
    setupFiles: ["./fake-environment.ts"],
    // The first test of a file, or its hook, often loads the app's whole module graph (`await import`): on a busy machine
    // that alone takes longer than vitest's 5 and 10 seconds, and fails the next test too. The limits end a test that
    // hangs; they do not measure one.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // A fake clock installed without `now` starts at this fixed moment, not at the machine's date (M7-M8-07.7), so a
    // test's literal dates mean the same thing on every day the suite runs. A test's own `now` overrides it, and
    // installing again without one goes back to it (fake-timers.test.ts). A number: the config reaches the workers.
    fakeTimers: { now: Date.UTC(2026, 11, 1, 4) },
    // Tiptap's ESM default-imports CommonJS tippy.js, and only vite's module runner unwraps that default.
    // i18next-icu's ES build default-imports intl-messageformat, which has no exports map and a CommonJS "main":
    // Node hands it the whole module.exports, "IntlMessageFormat is not a constructor", and a text's {placeholders}
    // stay unfilled. The browser is unaffected: Vite takes intl-messageformat's "module" (M8 P7a spec §2.4).
    server: { deps: { inline: [/@tiptap\//, "i18next-icu"] } },
  },
});
