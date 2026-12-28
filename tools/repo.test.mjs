import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

// a Node that does not know import.meta.main: this one, with the words taken out of every tool it loads
const OLDER = `data:text/javascript,${encodeURIComponent(`
import { registerHooks } from "node:module";
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.startsWith(${JSON.stringify(new URL(".", import.meta.url).href)})) return loaded;
    return { ...loaded, source: String(loaded.source).replaceAll("import.meta.main", "undefined") };
  },
});`)}`;

const tools = fs
  .globSync("*.mjs", { cwd: import.meta.dirname, exclude: ["*.test.mjs"] })
  .filter((tool) => /^if \(import\.meta\.main\)/m.test(fs.readFileSync(path.join(import.meta.dirname, tool), "utf8")));

test("a Node that does not know import.meta.main runs no tool, and says so", () => {
  assert.ok(tools.includes("release-gate.mjs"));
  for (const tool of tools) {
    const { status, stderr } = spawnSync(process.execPath, ["--import", OLDER, path.join(import.meta.dirname, tool)], {
      encoding: "utf8",
    });
    assert.equal(status, 1, `${tool} left with ${status}`);
    assert.match(stderr, /take the version \.node-version names/);
  }
});
