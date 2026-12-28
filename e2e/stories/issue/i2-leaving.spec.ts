/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a user changes goes on wherever they go in the app, without keeping them. A sign-out would end what has not gone
// yet, and so would closing the tab: the one waits for it, and the browser asks before the other. And what nerve refuses
// once the user has left the row it was changed in, or is signing out, is told of by the work item's number.
import type { Page, Request } from "@playwright/test";
import { expectArrival } from "../../fixtures/addresses";
import { createLabel, readProjectPreferences } from "../../fixtures/api";
import { storedRows } from "../../fixtures/assert/stored";
import { signInPath } from "../../fixtures/auth-pages";
import { failedLoads } from "../../fixtures/browser";
import { attachmentsRead, chooseAttachment, textFile } from "../../fixtures/content-files-page";
import { deferred } from "../../fixtures/deferred";
import { descriptionEditorMounted, expandBelowDescription, openIssueDetail } from "../../fixtures/issue-detail-page";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { createIssue, issueArchived } from "../../fixtures/issues";
import { descriptionEditor } from "../../fixtures/locators/issue-detail";
import { issueBlock } from "../../fixtures/locators/issue-list";
import { mainSidebar, workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { answerTo, readsSettled, recordApi, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { recordToasts, toast } from "../../fixtures/toasts";

/** Signs out by the menu of the workspace the user is in. */
async function signOutByMenu(page: Page) {
  await workspaceMenuButton(page).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
}
/**
 * Keeps from nerve the change of path that act makes page send. Resolves once it has left page, with what lets it
 * through, which resolves with nerve's answer once page has it.
 */
async function keptFromNerve(page: Page, path: string, act: () => Promise<void>) {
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
  await act();
  await asked.promise;
  return () => answerTo(page, "PATCH", path, async () => goesOn.resolve());
}
/** What tells of a change nerve refused as its work item had been archived: which work item, and why. */
const refusedAsArchived = (issue: { sequence_id: number }) => [
  `The change to WEB-${issue.sequence_id} was not saved`,
  "The work item is archived. Restore it to change it.",
];

/** Where the user is as they sign out: what takes them there from the work item's details, and what signs out there. */
const PLACES = [
  { where: "there", leave: undefined, signOut: signOutByMenu },
  {
    where: "on the account's settings, outside the workspace",
    leave: async (page: Page) => {
      await openCommands(page);
      await selectCommand(page, /^Go to account settings/);
      await expectArrival(page, "/settings/profile/general");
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
    browserName,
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
    const reads = new Set<Request>();
    page.on("request", (request) => {
      const called = `${request.method()} ${new URL(request.url()).pathname}`;
      if (called === `PATCH ${path}` || called === "POST /api/v0/auth/logout") sent.push(called);
      if (called.startsWith(`GET ${path}/`)) reads.add(request);
    });
    page.on("response", (response) => reads.delete(response.request()));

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
    await expectArrival(page, pathname);
    expect(sent, "the second label waits for the first, and the sign-out for both").toEqual([`PATCH ${path}`]);

    expect((await first.release()).status()).toBe(200);
    await expectArrival(page, signInPath(pathname));
    expect(sent).toEqual([`PATCH ${path}`, `PATCH ${path}`, "POST /api/v0/auth/logout"]);
    expect(await storedRows(db, "issue_labels", { issue_id: issue.id, deleted: false }, "id")).toEqual(
      [bug.id, ui.id].toSorted().map((id) => ({ id }))
    );
    // What is read again of the work item after its last change goes out beside the sign-out, which does not wait for it:
    // nerve may have ended the session by the time it comes.
    await expect.poll(() => reads.size, "the reads out answered").toBe(0);
    const late = watch.apiFailures.filter((failure) => failure.startsWith(`401 GET ${path}/`));
    await expectListPageQuiet(page, watch, {
      failures: late,
      errors: failedLoads(browserName, ...late.map(() => 401)),
    });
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
  const row = issueBlock(page, issue.id);
  const state = row.getByRole("button", { name: "State: Done", exact: true });
  /** Goes to another page, which has read all it needs once nothing is out but what the story holds. */
  const leave = async (held = 0) => {
    await mainSidebar(page).getByRole("link", { name: "Your work", exact: true }).click();
    await expectArrival(page, new RegExp(`/${seed.slug}/profile/${seed.member.id}`));
    await expect(row).toHaveCount(0);
    await readsSettled(recorded, held);
  };
  // There and back first: that page's code is loaded before any route is (WebKit's preloads).
  await expect(state).toBeVisible();
  await leave();
  await page.goBack();
  const path = `/api/v0/issues/${issue.id}`;
  const letThrough = await keptFromNerve(page, path, async () => {
    await state.click();
    await page.getByRole("option", { name: "Todo", exact: true }).click();
  });

  const said = await recordToasts(page);
  await leave(1);
  expect((await issueArchived(api, token, issue.id)).status).toBe(200);
  expect((await letThrough()).status()).toBe(409);

  const told = refusedAsArchived(issue);
  await expect(toast(page, told[0]!)).toBeVisible();
  await readsSettled(recorded);
  expect(await said()).toEqual(told);
  await expectListPageQuiet(page, watch, {
    failures: [`409 PATCH ${path}`],
    errors: failedLoads(browserName, 409),
  });
});

test("C12 (leaving): a label picked on a work item, which nerve refuses as the user is signing out: they are signed out all the same, and the sign-in page tells which work item it was, and why", async ({
  api,
  browserName,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { token } = seed.member;
  await createIssue(api, token, seed.project.id, { name: "Left as it is" });
  const issue = await createIssue(api, token, seed.project.id, {
    name: "Labelled on the way out",
    state_id: seed.states.Done,
  });
  await createLabel(api, token, seed.project.id, { name: "Bug" });
  const watch = await openIssueDetail(page, seed, issue);
  // the editor's code is loaded before any route is (WebKit's preloads)
  await descriptionEditorMounted(page, issue);
  const { pathname } = new URL(page.url());
  const path = `/api/v0/issues/${issue.id}`;
  await page.getByRole("button", { name: `Labels: ${issue.name}`, exact: true }).click();
  const letThrough = await keptFromNerve(page, path, () =>
    page.getByRole("option", { name: "Bug", exact: true }).click()
  );
  await page.keyboard.press("Escape");

  await signOutByMenu(page);
  await expect(toast(page, "Saving…")).toBeVisible();
  await expectArrival(page, pathname);
  expect((await issueArchived(api, token, issue.id)).status).toBe(200);
  const [logout] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v0/auth/logout"),
    letThrough().then((answer) => expect(answer.status()).toBe(409)),
  ]);
  expect(logout.status()).toBe(204);

  await expectArrival(page, signInPath(pathname));
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  const [which, why] = refusedAsArchived(issue);
  await expect(toast(page, which!)).toBeVisible();
  await expect(toast(page, why!)).toBeVisible();
  expect(await storedRows(db, "issue_labels", { issue_id: issue.id, deleted: false }, "id")).toEqual([]);
  await expectListPageQuiet(page, watch, {
    failures: [`409 PATCH ${path}`],
    errors: failedLoads(browserName, 409),
  });
});

test("C12 (leaving): a file on its way to a work item, which storage does not take as the user is signing out: they are signed out all the same, and the sign-in page tells which file, and why", async ({
  api,
  browserName,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Filed on the way out" });
  const watch = await openIssueDetail(page, seed, issue);
  await descriptionEditorMounted(page, issue);
  const { pathname } = new URL(page.url());
  const trigger = page.getByRole("button", { name: "Attachments 0", exact: true });
  await trigger.press("Enter");
  await expandBelowDescription(descriptionEditor(page, issue.id), trigger);
  const widget = trigger.locator("xpath=../following-sibling::*[1]");
  await attachmentsRead(widget);
  const [sent, answered] = [deferred(), deferred()];
  await page.route(
    (url) => !url.pathname.startsWith("/api/"),
    async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      sent.resolve();
      await answered.promise;
      await route.fulfill({ status: 500 });
    }
  );
  await chooseAttachment(page, widget, textFile("plan.txt", "The plan"));
  await sent.promise;

  await signOutByMenu(page);
  await expect(toast(page, "Saving…")).toBeVisible();
  await expectArrival(page, pathname);
  answered.resolve();
  await expectArrival(page, signInPath(pathname));
  await expect(toast(page, "plan.txt did not finish uploading")).toBeVisible();
  await expect(toast(page, "Storage refused the upload. Check its status before uploading again.")).toBeVisible();
  await expectListPageQuiet(page, watch, { errors: failedLoads(browserName, 500) });
});

test("C12 (leaving): a description typed as the tab is closed, which the user confirms, is saved: it goes before the pause in typing that would send it", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Closed", description_html: "" });
  await openIssueDetail(page, seed, issue);
  await descriptionEditorMounted(page, issue);
  await descriptionEditor(page, issue.id).click();
  await page.keyboard.type("Typed last");
  const [question] = await Promise.all([page.waitForEvent("dialog"), page.close({ runBeforeUnload: true })]);
  expect(question.type()).toBe("beforeunload");
  await Promise.all([page.waitForEvent("close"), question.accept()]);
  await expect
    .poll(() => storedRows(db, "issues", { id: issue.id }, "description_html"))
    .toEqual([{ description_html: expect.stringContaining("Typed last") }]);
});
