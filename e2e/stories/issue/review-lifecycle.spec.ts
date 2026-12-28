import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { addProjectMembers, changeProject, inviteAndAccept } from "../../fixtures/api";
import { bearer } from "../../fixtures/auth";
import { c12Evidence } from "../../fixtures/c12-evidence";
import { deferred } from "../../fixtures/deferred";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { createIssue, issueArchived, issueRead } from "../../fixtures/issues";
import { retryButton } from "../../fixtures/locators/controls";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { peekView } from "../../fixtures/locators/issue-peek";
import { newAccount } from "../../fixtures/people";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

for (const status of [403, 404]) {
  test(`C12 (review): a hot ID remains at its address when the current read answers ${status}`, async ({
    api,
    page,
    browserName,
  }, info) => {
    const seed = await issueListProject(api, info);
    const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Hot ID refusal" });
    const { watch } = await openIssueList(page, seed);
    const idPath = `${seed.path}/${issue.id}`;
    const title = issueTitle(page);
    const listed = issueRow(page, issue.id);
    await moveWithinApp(page, idPath, title);
    await expectArrival(page, `/${seed.slug}/browse/WEB-${issue.sequence_id}`);
    await expect(title).toHaveValue(issue.name);
    await moveWithinApp(page, seed.path, listed);
    const path = `/api/v0/issues/${issue.id}`;
    const received = deferred();
    const released = deferred();
    await page.route(`**${path}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      received.resolve();
      await released.promise;
      await route.fulfill({
        status,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "about:blank",
          title: status === 403 ? "Forbidden" : "Not Found",
          status,
          code: status === 403 ? "forbidden" : "not_found",
        }),
      });
    });
    try {
      await moveWithinApp(page, idPath, () => expect(listed).toHaveCount(0));
      await received.promise;
      await expectArrival(page, idPath);
      expect((await answerTo(page, "GET", path, async () => released.resolve())).status()).toBe(status);
      await expect(retryButton(page)).toBeVisible();
      await expectArrival(page, idPath);
      await expect(title).toHaveCount(0);
      await c12Evidence(page, "B10", `review-hot-id-${status}`);
      await expectListPageQuiet(page, watch, {
        failures: [`${status} GET ${path}`],
        errors:
          browserName === "firefox"
            ? []
            : [
                `Failed to load resource: the server responded with a status of ${status} (${status === 403 ? "Forbidden" : "Not Found"})`,
              ],
      });
    } finally {
      released.resolve();
    }
  });
}

for (const reason of ["archive", "guest"] as const) {
  test(`C12 (review): ${reason} preserves parent navigation and read-only widgets in all three peek layouts`, async ({
    api,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const parent = await createIssue(api, seed.member.token, seed.project.id, { name: "Read-only parent" });
    const issue = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Read-only child",
      parent_id: parent.id,
      state_id: seed.states.Done,
    });
    const child = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Readable descendant",
      parent_id: issue.id,
    });
    let member = seed.member;
    let path = seed.path;
    if (reason === "archive") {
      expect((await issueArchived(api, seed.member.token, issue.id)).status).toBe(200);
      path = `/${seed.slug}/projects/${seed.project.id}/archives/issues`;
    } else {
      member = await newAccount(api, info, "readonly-guest");
      expect(
        (await api.PATCH("/api/v0/me/profile", { headers: bearer(member.token), body: { is_onboarded: true } }))
          .response.status
      ).toBe(200);
      await inviteAndAccept(api, seed.member.token, seed.slug, member, 5);
      await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: member.id, role: 5 }]);
      expect(
        (await changeProject(api, seed.member.token, seed.project.id, { guest_view_all_features: true })).status
      ).toBe(200);
    }
    const { watch } = await openIssueList(page, { ...seed, member, path });
    await issueRow(page, issue.id).click();
    const peek = peekView(page);
    await ["Side Peek", "Modal", "Full Screen"].reduce(async (prior, layout) => {
      await prior;
      await peek.getByRole("button", { name: "Toggle peek view layout", exact: true }).click();
      await page.getByRole("option", { name: layout, exact: true }).click();
      await expect(peek.getByText(issue.name, { exact: true })).toBeVisible();
      await expect(peek.getByText(child.name, { exact: true })).toBeVisible();
      await expect(peek.getByRole("button", { name: "State: Done", exact: true })).toBeDisabled();
      await expect(peek.getByRole("button", { name: "State: Backlog", exact: true })).toBeDisabled();
      await expect(peek.getByRole("button", { name: "Add relation", exact: true })).toHaveCount(0);
      await expect(peek.getByRole("button", { name: "Add link", exact: true })).toHaveCount(0);
      await expect(peek.getByRole("button", { name: "Add sub-work item", exact: true })).toHaveCount(0);
      await peek.getByRole("button", { name: "Sibling work items", exact: true }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Remove parent work item", exact: true })).toHaveCount(0);
      await c12Evidence(page, "B12", `review-${reason}-${layout}`);
      await page.keyboard.press("Escape");
    }, Promise.resolve());
    expect(await issueRead(api, seed.member.token, issue.id)).toMatchObject({ issue: { parent_id: parent.id } });
    expect(watch.apiRequests.filter((request) => /^(PATCH|POST|DELETE) \/api\/v0\/issues\//.test(request))).toEqual([]);
    await expectListPageQuiet(page, watch);
  });
}
