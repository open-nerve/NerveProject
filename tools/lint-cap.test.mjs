import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ROOT } from "./repo.mjs";

/** What lint-cap.mjs says of a package of these files, under the repository's rules, with a cap of none. */
function lint(files) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lint-cap-"));
  try {
    fs.copyFileSync(path.join(ROOT, ".oxlintrc.json"), path.join(folder, ".oxlintrc.json"));
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, file), text);
    const PATH = `${path.join(ROOT, "node_modules/.bin")}${path.delimiter}${process.env.PATH}`;
    return spawnSync(process.execPath, [path.join(ROOT, "tools/lint-cap.mjs"), "0"], {
      cwd: folder,
      encoding: "utf8",
      env: { ...process.env, PATH },
    });
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
}

// import/no-cycle sees one only as lint-cap.mjs runs oxlint
test("a cycle of imports through an alias is an error", () => {
  const { status, stderr } = lint({
    "package.json": '{ "name": "cycle" }',
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }',
    "one.ts": 'import { two } from "@/two";\nexport const one = () => two;\n',
    "two.ts": 'import { one } from "./one";\nexport const two = () => one;\n',
  });
  assert.equal(status, 1);
  assert.equal(stderr.match(/^(?:one|two)\.ts:.*no-cycle/gm)?.length, 2, stderr);
});
