import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { blameless, excused, unnamed } from "./oxlint-files.mjs";

const FILES = ["app/[id]/page.tsx", "lib/a.ts", "lib/a.test.ts"];
const RULE = "typescript/no-non-null-assertion";

test("the patterns that name no file", () => {
  assert.deepEqual(unnamed(["app/\\[id\\]/page.tsx", "**/*.test.ts", "app/\\[id\\]/**", "lib/a.ts"], FILES), []);
  assert.deepEqual(unnamed(["lib/b.ts", "**/fake-*", "app/\\[slug\\]/**"], FILES), [
    "lib/b.ts",
    "**/fake-*",
    "app/\\[slug\\]/**",
  ]);
});

test("the files a rule is off for by their names", () => {
  const off = [
    { files: ["**/*.test.ts", "lib/a.ts"], rules: { [RULE]: "off" } },
    { files: ["app/\\[id\\]/page.tsx"], rules: { [RULE]: "off", "no-shadow": "warn" } },
  ];
  assert.deepEqual([...excused(off, FILES)], [[RULE, ["lib/a.ts", "app/[id]/page.tsx"]]]);
});

test("the files that have nothing against a rule", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "oxlint-files-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  fs.writeFileSync(path.join(folder, "clean.ts"), "export const one = (a?: number) => a ?? 1;\n");
  fs.writeFileSync(path.join(folder, "not.ts"), "export const one = (a?: number) => a!;\n");
  assert.deepEqual(blameless(RULE, "error", ["typescript"], ["clean.ts", "not.ts"], folder), ["clean.ts"]);
});
