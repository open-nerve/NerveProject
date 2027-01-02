import { expectTargetEpoch } from "../../fixtures/assert/connections";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { shownNameOf } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { anotherBrowser } from "../../fixtures/people";
import { endProjectMembership, removalOf } from "../../fixtures/project-pages";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { memberRow } from "../../fixtures/workspace-pages";

test("L4 (page): the original consent survives only on projects whose membership has not ended", async ({
  db,
  browser,
  signedInPage,
}, info) => {
  await withConnection(db, async ({ baseURL, api, approve, access }) => {
    const world = await membershipWorld(api, info);
    const { admin, member, workspace, web, ops } = world;
    const consent = await signedInPage(member.tokens, baseURL);
    const grant = await approve(consent, workspace.id, [web.id, ops.id]);
    await expectTargetEpoch(db, world, await access(grant), "issued");

    const owner = await anotherBrowser(browser, baseURL, admin.tokens);
    try {
      const { page } = owner;
      const row = memberRow(page, member.email);
      const change = async (project: typeof web, from: string, to: string) => {
        await page.goto(`/${workspace.slug}/settings/projects/${project.id}/members`);
        await row.getByRole("button", { name: from, exact: true }).click();
        const changed = await answerTo(page, "PATCH", `/api/v0/project-members/${project.membership}`, () =>
          page.getByRole("option", { name: to, exact: true }).click()
        );
        expect(changed.status()).toBe(200);
        await expect(row.getByRole("button", { name: to, exact: true })).toBeVisible();
      };
      await change(ops, "Guest", "Member");
      await expectTargetEpoch(db, world, await access(grant), "promoted");
      await change(web, "Member", "Guest");
      await expectTargetEpoch(db, world, await access(grant), "demoted");
      expect((await endProjectMembership(page, member.email, "Remove", removalOf(web.membership))).status()).toBe(204);
      await expect(row).toHaveCount(0);
      await expectTargetEpoch(db, world, await access(grant), "removed");

      await page.getByRole("button", { name: "Add member" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Select co-worker" }).click();
      await page.getByRole("option", { name: shownNameOf(member.email) }).click();
      const added = await answerTo(page, "POST", `/api/v0/projects/${web.id}/members`, () =>
        dialog.getByRole("button", { name: "Add member", exact: true }).click()
      );
      expect(added.status()).toBe(201);
      await expect(row.getByRole("button", { name: "Member", exact: true })).toBeVisible();
      await expectTargetEpoch(db, world, await access(grant), "rejoined");
    } finally {
      await owner.close();
    }
  });
});
