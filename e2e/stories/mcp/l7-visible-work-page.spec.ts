import { expectVisibleIssueSet } from "../../fixtures/assert/mcp-reads";
import { withConnection } from "../../fixtures/connections";
import { workWorld } from "../../fixtures/mcp-work";
import { shownItems } from "../../fixtures/planning-list-pages";
import { expect, test } from "../../fixtures/test";
import { workspaceViewPath } from "../../fixtures/workspace-view-pages";

test("L7 (page): the Assigned view supplies the visible items across time zones", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async ({ api, baseURL }) => {
      const w = await workWorld(api, info);
      const page = await signedInPage(w.viewer.tokens, baseURL);
      await page.setViewportSize({ width: 1600, height: 1800 });
      await page.goto(baseURL + workspaceViewPath(w.slug, "assigned"));
      // The native Assigned view includes the completed item. The open
      // roll-up removes exactly that item, leaving the visible working set.
      await expect.poll(() => shownItems(page)).toEqual([...w.open, w.done].map((i) => i.name).toSorted());
      const seen = (await shownItems(page)).filter((name) => name !== w.done.name);
      await expectVisibleIssueSet(db, w, seen, false);
    },
    { real: true }
  );
});
