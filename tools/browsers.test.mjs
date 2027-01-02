import assert from "node:assert/strict";
import { test } from "node:test";
import { privateCoverage } from "./browsers.mjs";

const row = {
  file: "mcp/l1-page.spec.ts",
  story: "mcp/l1-page.spec.ts L1 (page) connection",
  line: 1,
  project: "mcp",
  browser: "chromium",
  private: true,
};
const three = ["chromium", "firefox", "webkit"].map((browser) =>
  Object.assign({}, row, { browser, project: `mcp-${browser}` })
);

test("M9's page must be exclusive to the private project and run in all three actual browsers", () => {
  assert.deepEqual(privateCoverage([row], three, [row.file]), []);
  assert.ok(privateCoverage([row], three.slice(0, 2), [row.file]).length > 0);
  assert.ok(
    privateCoverage([row], [...three.slice(0, 2), { ...three[2], browser: "chromium" }], [row.file]).length > 0
  );
  assert.ok(privateCoverage([{ ...row, private: false }], three, [row.file]).length > 0);
  assert.ok(privateCoverage([row, { ...row, project: "chromium" }], three, [row.file]).length > 0);
  assert.ok(privateCoverage([], three, [row.file]).length > 0);
});
