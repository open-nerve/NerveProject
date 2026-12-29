import type { Locator } from "@playwright/test";
import { moveWithinApp } from "../../fixtures/addresses";
import {
  addProjectMembers,
  createProject,
  createWorkspace,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import { accountId, emailFor, named } from "../../fixtures/auth";
import { transitionsEnded } from "../../fixtures/browser";
import {
  createIssue,
  descriptionPage,
  descriptionVersion,
  issueArchived,
  issueUpdated,
  updateIssue,
  type IssueUpdate,
} from "../../fixtures/issues";
import { retryButton } from "../../fixtures/locators/controls";
import { descriptionEditor } from "../../fixtures/locators/issue-detail";
import { addIssueButton } from "../../fixtures/locators/issue-list";
import { newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, readsSettled, recordApi, sentHeld } from "../../fixtures/requests";
import { stateIds } from "../../fixtures/states";
import { instantKey } from "../../fixtures/instant";
import { expect, test } from "../../fixtures/test";
import { descriptionMounted, openIssueDetail, pastAutosave } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { pageBehindHidden, focusInDialog } from "../../fixtures/dialogs";
import { LONG_NAME } from "../../fixtures/page-header";

// I13 creates independent history by changing author, without manipulating time.
test("I13 (API): versions paginate newest first and details restore through ordinary PATCH; same-author saves merge and archived issues refuse restoration", async ({
  api,
}, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const ann = await newAccount(api, testInfo, "ann");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.token, slug, ann, 15);
  const project = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.token, project.id, [{ member_id: ann.id, role: 15 }]);
  const issue = await createIssue(api, admin.token, project.id, {
    name: "History",
    description_html: "<p>Initial</p>",
  });
  const initial = (await descriptionPage(api, admin.token, issue.id)).data[0];
  expect(initial).toMatchObject({ issue_id: issue.id, owned_by_id: admin.id });
  if (!initial) throw new Error("missing initial version");
  await updateIssue(api, ann.token, issue.id, { description_html: "<p>Ann draft</p>" });
  const draft = (await descriptionPage(api, admin.token, issue.id)).data[0];
  await updateIssue(api, ann.token, issue.id, { description_html: "<p>Ann final</p>" });
  const merged = await descriptionPage(api, admin.token, issue.id);
  expect(merged.data.map((row) => row.id)).toEqual([draft?.id, initial.id]);
  expect(instantKey(merged.data[0]?.last_saved_at ?? "") > instantKey(draft?.last_saved_at ?? "")).toBe(true);
  await updateIssue(api, admin.token, issue.id, { description_html: "<p>Admin final</p>" });
  const first = await descriptionPage(api, ann.token, issue.id, undefined, 1);
  expect(first.next_cursor).not.toBeNull();
  const second = await descriptionPage(api, ann.token, issue.id, first.next_cursor ?? undefined, 1);
  const third = await descriptionPage(api, ann.token, issue.id, second.next_cursor ?? undefined, 1);
  expect(third.next_cursor).toBeNull();
  expect([first.data[0]?.owned_by_id, second.data[0]?.owned_by_id, third.data[0]?.owned_by_id]).toEqual([
    admin.id,
    ann.id,
    admin.id,
  ]);
  expect([first.data[0]?.id, second.data[0]?.id, third.data[0]?.id]).toEqual([
    expect.any(String),
    draft?.id,
    initial.id,
  ]);
  const historical = await descriptionVersion(api, ann.token, initial.id);
  expect(historical).toMatchObject({ ...initial, description_html: "<p>Initial</p>" });
  const beforeRestore = await descriptionPage(api, admin.token, issue.id, undefined, 100);
  expect(
    (await updateIssue(api, admin.token, issue.id, { description_html: historical.description_html })).description_html
  ).toBe(historical.description_html);
  const afterRestore = await descriptionPage(api, admin.token, issue.id, undefined, 100);
  expect(afterRestore.data.map((row) => row.id)).toEqual(beforeRestore.data.map((row) => row.id));
  const restoredVersion = afterRestore.data[0];
  if (!restoredVersion) throw new Error("no restored version");
  expect((await descriptionVersion(api, ann.token, restoredVersion.id)).description_html).toBe(
    historical.description_html
  );
  const { Done: done } = await stateIds(api, admin.token, project.id);
  if (!done) throw new Error("no Done state");
  await updateIssue(api, admin.token, issue.id, { state_id: done });
  expect((await issueArchived(api, admin.token, issue.id)).status).toBe(200);
  expect(await issueUpdated(api, ann.token, issue.id, { description_html: "<p>Ann final</p>" })).toEqual({
    status: 409,
    code: "issue.archived",
  });
  expect(await descriptionPage(api, admin.token, issue.id, undefined, 100)).toEqual(afterRestore);
  expect(await descriptionVersion(api, ann.token, initial.id)).toEqual(historical);
});

test("I13 (page): history loads a second page, copies actual Markdown after settlement, and restores only after a confirmed ordinary PATCH", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const other = await newAccount(api, info, "history-other");
  await inviteAndAccept(api, seed.member.token, seed.slug, other, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: other.id, role: 15 }]);
  const original = "<h1>Original</h1><p>Keep <strong>bold</strong>.</p>";
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "History controls",
    description_html: original,
  });
  // Different authors create real independent versions without waiting or changing database time.
  for (const index of Array.from({ length: 2 }, (_, index) => index)) {
    await updateIssue(api, index % 2 === 0 ? other.token : seed.member.token, issue.id, {
      description_html: `<p>Revision ${index + 1}</p>`,
    });
  }
  const versions = await descriptionPage(api, seed.member.token, issue.id, undefined, 100);
  expect(versions.data).toHaveLength(3);
  // Warm the actual detail/editor before interception: WebKit refetches module preloads
  // when routing disables its HTTP cache.
  const { watch } = await openIssueList(page, seed);
  const reads = recordApi(page);
  const path = `/api/v0/issues/${issue.id}`;
  const detailPath = `/${seed.slug}/browse/WEB-${issue.sequence_id}`;
  const editor = descriptionEditor(page, issue.id);
  await moveWithinApp(page, detailPath, editor);
  await expect(editor).toHaveText("Revision 2");
  await readsSettled(reads);
  await moveWithinApp(
    page,
    seed.path,
    page.getByRole("link").filter({ has: page.getByText(issue.name, { exact: true }) })
  );
  const writes: IssueUpdate[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && new URL(request.url()).pathname === path) writes.push(request.postDataJSON());
  });
  // The worker keeps only 20 versions. Request small real pages instead of racing retention with 51 versions.
  await page.route(
    (url) => url.pathname === `/api/v0/issues/${issue.id}/description-versions`,
    async (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("limit", "2");
      await route.continue({ url: url.toString() });
    }
  );
  expect(
    (
      await answerTo(page, "GET", `${path}/description-versions`, () => moveWithinApp(page, detailPath, editor))
    ).status()
  ).toBe(200);
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);
  const trigger = page.getByRole("button", { name: /^Last edited by/ });
  // the versions are in the menu, whose button has the focus then
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(page.getByRole("menuitem")).toHaveCount(3);
  await page.getByRole("menuitem").last().press("Enter");
  const modal = page.getByRole("dialog", { name: "Description history", exact: true });
  await expect(modal.getByRole("heading", { name: "Original", exact: true })).toBeVisible();
  expect(await pageBehindHidden(page)).toBe(true);
  expect(
    await modal
      .locator("[tabindex]")
      .evaluateAll((nodes) => nodes.filter((node) => node instanceof HTMLElement && node.tabIndex > 0).length)
  ).toBe(0);
  const clipboard = await page.evaluateHandle(() => {
    const calls: string[] = [];
    let finish!: () => void;
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          calls.push(text);
          return held;
        },
      },
    });
    return { calls, finish: () => finish() };
  });
  const copy = modal.getByRole("button", { name: "Copy markdown", exact: true });
  await copy.dblclick();
  expect(await clipboard.evaluate((state) => state.calls)).toEqual(["# Original\n\nKeep **bold**.\n"]);
  await expect(copy).toBeDisabled();
  await expect(page.getByText("Markdown copied to clipboard.", { exact: true })).toHaveCount(0);
  await clipboard.evaluate((state) => state.finish());
  await expect(page.getByText("Markdown copied to clipboard.", { exact: true })).toHaveCount(1);
  await expect(copy).toBeEnabled();
  let refused = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "PATCH" || refused) return route.fallback();
      refused = true;
      await route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 403, code: "forbidden", title: "Forbidden" }),
      });
    }
  );
  const restore = modal.getByRole("button", { name: "Restore", exact: true });
  expect((await answerTo(page, "PATCH", path, () => restore.click())).status()).toBe(403);
  await expect(modal.getByRole("alert")).toBeVisible();
  await expect(modal.getByRole("heading", { name: "Original", exact: true })).toBeVisible();
  const held = await sentHeld(page, "PATCH", path, () => restore.dblclick());
  expect(held.body).toMatchObject({ description_html: original });
  await expect(restore).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(1);
  await expect(modal.getByRole("heading", { name: "Original", exact: true })).toBeVisible();
  expect(await focusInDialog(page)).toBe(true);
  expect((await held.release()).status()).toBe(200);
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(editor.getByRole("heading", { name: "Original", exact: true })).toBeVisible();
  expect((await descriptionPage(api, seed.member.token, issue.id, undefined, 100)).data.map((row) => row.id)).toEqual(
    versions.data.map((row) => row.id)
  );
  // The two explicit restorations alone: the editor saves nothing of what they put in it.
  await pastAutosave(page);
  expect(writes).toEqual([{ description_html: original }, { description_html: original }]);
  await expectListPageQuiet(page, watch, {
    failures: [`403 PATCH ${path}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? ["Failed to load resource: the server responded with a status of 403 (Forbidden)"]
        : [],
  });
});

test("I13 (page): an author's very long name is cut short with an ellipsis, on the history's button and in its menu, and when he saved shows whole after it", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const name = `${LONG_NAME}, as the one who keeps it says`;
  await named(api, seed.member.token, { display_name: name });
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Long history",
    description_html: "<p>Mine</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  /** Expects around to show the name cut short with an ellipsis, and after it the whole of when he saved. */
  const cutShort = (around: Locator) =>
    expect
      .poll(() =>
        around.evaluate((element, long) => {
          /** The element that lays out the line text is in, and where text is. */
          const placed = (text: string) => {
            const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            while (texts.nextNode()) {
              const node = texts.currentNode as Text;
              if (!node.data.includes(text)) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              let line = node.parentElement!;
              while (getComputedStyle(line).display === "inline") line = line.parentElement!;
              return { line, box: range.getBoundingClientRect() };
            }
            throw new Error(`no "${text}" in it`);
          };
          const { line } = placed(long);
          const { box } = placed(" ago");
          const seen = (x: number) => element.contains(document.elementFromPoint(x, box.y + box.height / 2));
          return {
            // text-overflow writes one in a block alone: a flex container cuts its items off without
            ellipsis:
              getComputedStyle(line).display === "block" &&
              getComputedStyle(line).textOverflow === "ellipsis" &&
              line.clientWidth > 0 &&
              line.scrollWidth > line.clientWidth,
            time: [seen(box.left + 1), seen(box.right - 1)],
          };
        }, name)
      )
      .toEqual({ ellipsis: true, time: [true, true] });
  const trigger = page.getByRole("button", { name: /^Last edited by/ });
  // a wide screen, a tablet beside whose two side panels little is left, and a phone
  for (const width of [1280, 820, 390]) {
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height: 844 });
      await cutShort(trigger);
      await trigger.press("Enter");
      await cutShort(page.getByRole("menuitem"));
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    });
  }
  await expectListPageQuiet(page, watch);
});

test("I13 (page): archived history keeps list and detail refusal retries separate and has no restore action", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Archived history",
    state_id: seed.states.Done,
    description_html: "<p>Archived text</p>",
  });
  expect((await issueArchived(api, seed.member.token, issue.id)).status).toBe(200);
  const version = (await descriptionPage(api, seed.member.token, issue.id)).data[0]!;
  const paths = [`/api/v0/issues/${issue.id}/description-versions`, `/api/v0/issue-description-versions/${version.id}`];
  const { watch } = await openIssueList(page, seed);
  await expect(addIssueButton(page)).toBeVisible();
  const refused = new Set<string>();
  await page.route(
    (url) => paths.includes(url.pathname),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (refused.has(path)) return route.fallback();
      refused.add(path);
      await route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 500, code: "internal_error", title: "Unavailable" }),
      });
    }
  );
  await moveWithinApp(
    page,
    `/${seed.slug}/browse/WEB-${issue.sequence_id}`,
    page.getByText(issue.name, { exact: true })
  );
  await descriptionMounted(page, issue);
  await expect(page.getByRole("alert")).toBeVisible();
  await retryButton(page).click();
  const trigger = page.getByRole("button", { name: /^Last edited by/ });
  await expect(trigger).toBeEnabled();
  await trigger.press("Space");
  await page.getByRole("menuitem").press("Enter");
  const modal = page.getByRole("dialog", { name: "Description history", exact: true });
  await expect(modal.getByRole("alert")).toBeVisible();
  await expect(modal.getByRole("button", { name: "Copy markdown", exact: true })).toBeDisabled();
  await retryButton(modal).click();
  await expect(modal.getByText("Archived text", { exact: true })).toBeVisible();
  await expect(modal.getByRole("button", { name: "Restore", exact: true })).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Copy markdown", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(watch.apiRequests.filter((request) => /^(POST|PATCH|DELETE) .*\/issues\//.test(request))).toEqual([]);
  await expectListPageQuiet(page, watch, {
    failures: paths.map((path) => `500 GET ${path}`),
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? paths.map(() => "Failed to load resource: the server responded with a status of 500 (Internal Server Error)")
        : [],
  });
});

test("I13 (page): a project guest reads his own visible item without any history request or control", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const email = emailFor(info, "history-guest");
  const tokens = await registerOnboarded(api, email);
  const guest = { email, token: tokens.access_token, id: await accountId(api, tokens.access_token) };
  await inviteAndAccept(api, seed.member.token, seed.slug, guest, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: guest.id, role: 15 }]);
  const issue = await createIssue(api, guest.token, seed.project.id, {
    name: "Guest's item",
    description_html: "<p>Guest text</p>",
  });
  expect(
    await projectMemberWrites(api, seed.project.id).change(
      seed.member.token,
      await projectMembershipOf(api, seed.member.token, seed.project.id, guest.id),
      5
    )
  ).toEqual({ status: 200 });
  const watch = await openIssueDetail(page, { ...seed, member: guest }, issue, issue.name);
  await expect(page.getByText("Guest text", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Last edited by/ })).toHaveCount(0);
  expect(watch.apiRequests.filter((request) => request.includes("description-versions"))).toEqual([]);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): history Markdown copies literal punctuation and nested tasks, then a real paste saves their meaning", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const other = await newAccount(api, info, "markdown-author");
  await named(api, other.token, { first_name: "Ada", last_name: "Team", display_name: "*Ada* [team]" });
  await inviteAndAccept(api, seed.member.token, seed.slug, other, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: other.id, role: 15 }]);
  const original =
    "<p>*literal* **bold** ~~strike~~ `code` [label](https://example.com) &lt;not html&gt;</p>" +
    "<p><em>Italic <code>keep()</code></em> <u><strong>underlined bold</strong></u></p>" +
    `<p><mention-component entity_name="user_mention" entity_identifier="${other.id}"></mention-component></p>` +
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Parent</p><p>Second paragraph</p>' +
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Child</p></li></ul></li></ul>';
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Markdown meaning",
    description_html: original,
  });
  await updateIssue(api, other.token, issue.id, { description_html: "<p>Current revision</p>" });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const calls = await page.evaluateHandle(() => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    return copied;
  });
  await page.getByRole("button", { name: /^Last edited by/ }).click();
  await page.getByRole("menuitem").last().click();
  const history = page.getByRole("dialog", { name: "Description history", exact: true });
  await expect(history.getByText("Second paragraph", { exact: true })).toBeVisible();
  // As a dialog comes in, what is far from its middle moves by more than half of so small a button.
  await transitionsEnded(history);
  await history.getByRole("button", { name: "Copy markdown", exact: true }).click();
  await expect.poll(() => calls.jsonValue()).toHaveLength(1);
  const [markdown] = await calls.jsonValue();
  expect(markdown).toContain("\\*literal\\*");
  expect(markdown).toContain("[x]");
  expect(markdown).toContain("[ ]");
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  const editor = descriptionEditor(page, issue.id);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  // Substitute clipboard data on a synthetic paste event; the mounted parser and save path stay real.
  expect(
    (
      await answerTo(page, "PATCH", path, () =>
        editor.evaluate((element, text) => {
          const clipboardData = new DataTransfer();
          clipboardData.setData("text/plain", text);
          const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
          // Firefox discards ClipboardEvent constructor data; substitute the data boundary explicitly.
          Object.defineProperty(paste, "clipboardData", { value: clipboardData });
          element.dispatchEvent(paste);
        }, markdown!)
      )
    ).status()
  ).toBe(200);
  const verify = async () => {
    const literal = editor.locator(":scope > p").first();
    await expect(literal).toHaveText("*literal* **bold** ~~strike~~ `code` [label](https://example.com) <not html>");
    await expect(literal.locator("em,strong,s,code")).toHaveCount(0);
    const mention = editor.getByRole("link", { name: "@*Ada* [team]", exact: true });
    await expect(mention).toBeVisible();
    await expect(mention.locator("em,strong")).toHaveCount(0);
    await expect(editor.locator("code")).toHaveText("keep()");
    await expect(editor.locator("strong")).toHaveText("underlined bold");
    await expect(editor.getByRole("checkbox")).toHaveCount(2);
    await expect(editor.getByRole("checkbox").first()).toBeChecked();
    await expect(editor.getByRole("checkbox").last()).not.toBeChecked();
    await expect(editor.getByRole("listitem").first().getByRole("listitem")).toHaveCount(1);
    await expect(editor.getByText("Second paragraph", { exact: true })).toBeVisible();
  };
  await verify();
  await page.reload();
  await verify();
  await expectListPageQuiet(page, watch);
});
