/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a user changes goes on wherever they go in the app, without keeping them. A sign-out would end what has not gone
// yet, and so would closing the tab: the one waits for it, and the browser asks before the other. And what nerve refuses
// once the user has left the row it was changed in is told of by the work item's number.
import type { Page } from "@playwright/test";
import { createLabel, readProjectPreferences } from "../../fixtures/api";
import { signInPath } from "../../fixtures/auth-pages";
import { failedLoads, recordApi, recordToasts, toast } from "../../fixtures/cycle-pages";
import { deferred } from "../../fixtures/deferred";
import { descriptionEditorMounted, openIssueDetail } from "../../fixtures/issue-detail-page";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { createIssue, issueArchived } from "../../fixtures/issues";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { answerTo, sentHeld } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { settled } from "../../fixtures/workspace-view-pages";

/** Where the user is as they sign out: what takes them there from the work item's details, and what signs out there. */
const PLACES = [
  {
    where: "there",
    leave: undefined,
    signOut: async (page: Page) => {
      await page.getByRole("button", { name: "Open workspace switcher", exact: true }).click();
      await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
    },
  },
  {
    where: "on the account's settings, outside the workspace",
    leave: async (page: Page) => {
      await openCommands(page);
      await selectCommand(page, /^Go to account settings/);
      await expect(page).toHaveURL("/settings/profile/general");
    },
    signOut: async (page: Page) => {
      await openCommands(page);
      await selectCommand(page, /^Sign out/);
    },
  },
];
for (const { where, leave, signOut } of PLACES)
  test(`C12 (leaving): two labels picked in a row on a work item, nerve's answer to the first held, have the browser ask before the tab is closed, and a sign-out say that it is saving and stay, ${where}; once the answer comes, the second goes, and the sign-out after it`, async ({
    api,
    db,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const { token } = seed.member;
    const issue = await createIssue(api, token, seed.project.id, { name: "Labelled on the way out" });
    const bug = await createLabel(api, token, seed.project.id, { name: "Bug" });
    const ui = await createLabel(api, token, seed.project.id, { name: "UI" });
    const watch = await openIssueDetail(page, seed, issue);
    // The code of what the story shows is loaded before any route is (WebKit's preloads): the editor's, and that of the
    // page they leave for, there and back.
    await descriptionEditorMounted(page, issue);
    if (leave) {
      await leave(page);
      await page.goBack();
      await descriptionEditorMounted(page, issue);
    }
    const path = `/api/v0/issues/${issue.id}`;
    const sent: string[] = [];
    page.on("request", (request) => {
      const called = `${request.method()} ${new URL(request.url()).pathname}`;
      if (called === `PATCH ${path}` || called === "POST /api/v0/auth/logout") sent.push(called);
    });

    await page.getByRole("button", { name: `Labels: ${issue.name}`, exact: true }).click();
    const first = await sentHeld(page, "PATCH", path, () =>
      page.getByRole("option", { name: "Bug", exact: true }).click()
    );
    await page.getByRole("option", { name: "UI", exact: true }).click();
    await page.keyboard.press("Escape");
    await leave?.(page);
    const { pathname } = new URL(page.url());

    const [question] = await Promise.all([page.waitForEvent("dialog"), page.close({ runBeforeUnload: true })]);
    expect(question.type()).toBe("beforeunload");
    await question.dismiss();

    await signOut(page);
    await expect(toast(page, "Saving…")).toBeVisible();
    await expect(page).toHaveURL(pathname);
    expect(sent, "the second label waits for the first, and the sign-out for both").toEqual([`PATCH ${path}`]);

    expect((await first.release()).status()).toBe(200);
    await expect(page).toHaveURL(signInPath(pathname));
    expect(sent).toEqual([`PATCH ${path}`, `PATCH ${path}`, "POST /api/v0/auth/logout"]);
    expect(
      await db.query(
        "SELECT label_id::text AS id FROM issue_labels WHERE issue_id=$1 AND deleted_at IS NULL ORDER BY label_id",
        [issue.id]
      )
    ).toEqual([bug.id, ui.id].toSorted().map((id) => ({ id })));
    await expectListPageQuiet(page, watch);
  });

test("C12 (leaving): a state picked in a row of the list, which nerve refuses once the user is on another page, is told of there once: the work item's number, and why", async ({
  api,
  browserName,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { token } = seed.member;
  await createIssue(api, token, seed.project.id, { name: "Left as it is" });
  const issue = await createIssue(api, token, seed.project.id, {
    name: "Changed on the way out",
    state_id: seed.states.Done,
  });
  const { display_filters, display_properties } = await readProjectPreferences(api, token, seed.project.id);
  await saveListPreferences(api, seed, {
    display_filters: { ...display_filters, layout: "list" },
    display_properties: { ...display_properties, state: true },
  });
  const recorded = recordApi(page);
  const { watch } = await openIssueList(page, seed);
  const row = page.locator(`[id^="issue_${issue.id}_"]`);
  const state = row.getByRole("button", { name: "State: Done", exact: true });
  /** Goes to another page, which has read all it needs once nothing is out but what the story holds. */
  const leave = async (held = 0) => {
    await page
      .getByRole("complementary", { name: "Main sidebar", exact: true })
      .getByRole("link", { name: "Your work", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/${seed.slug}/profile/${seed.member.id}`));
    await expect(row).toHaveCount(0);
    await settled(page, recorded, held);
  };
  // There and back first: that page's code is loaded before any route is (WebKit's preloads).
  await expect(state).toBeVisible();
  await leave();
  await page.goBack();
  const path = `/api/v0/issues/${issue.id}`;
  // Kept from nerve until the user has left, and until the work item is archived, which has nerve refuse the change.
  const [asked, goesOn] = [deferred(), deferred()];
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === "PATCH") {
        asked.resolve();
        await goesOn.promise;
      }
      await route.fallback();
    }
  );
  await state.click();
  await page.getByRole("option", { name: "Todo", exact: true }).click();
  await asked.promise;

  const said = await recordToasts(page);
  await leave(1);
  expect((await issueArchived(api, token, issue.id)).status).toBe(200);
  expect((await answerTo(page, "PATCH", path, async () => goesOn.resolve())).status()).toBe(409);

  const told = [
    `The change to WEB-${issue.sequence_id} was not saved`,
    "The work item is archived. Restore it to change it.",
  ];
  await expect(toast(page, told[0]!)).toBeVisible();
  await settled(page, recorded);
  expect(await said()).toEqual(told);
  await expectListPageQuiet(page, watch, {
    failures: [`409 PATCH ${path}`],
    errors: failedLoads(browserName, 409),
  });
});
