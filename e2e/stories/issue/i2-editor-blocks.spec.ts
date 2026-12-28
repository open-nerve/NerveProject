import type { Locator, Page } from "@playwright/test";

import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { tableSize } from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import { bearer } from "../../fixtures/auth";
import { focusOutline } from "../../fixtures/browser";
import { composingKey, modalDialog, pageBehindHidden } from "../../fixtures/dialogs";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { createDraft, createIssue, issueArchived } from "../../fixtures/issues";
import { deleteButton } from "../../fixtures/locators/controls";
import { editable } from "../../fixtures/locators/editor";
import { descriptionBox, descriptionEditor, issueTitle } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { VISIT } from "../../fixtures/mounts";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// The description's editor, block by block: its tables and their menus, moving and deleting a block, a callout's icon, a
// code block's copy, writing on past the last one; by the pointer and by the keyboard, and in Chinese.

/** Check the actual focus indicator against the viewport and each clipping ancestor (focusOutline). */
async function visibleFocus(control: Locator) {
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS("opacity", "1");
  const focus = await focusOutline(control);
  expect(focus.width).toBeGreaterThanOrEqual(2);
  expect(focus.style).not.toBe("none");
  expect(focus.clippedBy).toEqual([]);
}

test("C12 (cleanup): continue writing is in the native Tab order, keeps a visible focus outline and appends after the final table", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Continue after table",
    description_html: "<table><tbody><tr><td><p>Last cell</p></td></tr></tbody></table>",
  });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const container = descriptionBox(page, issue.id);
  const editor = editable(container);
  await expect(editor).toContainText("Last cell");
  const button = container.getByRole("button", { name: "Continue writing", exact: true });
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await button.focus();
  // Leave toward the preceding control: Shift-Tab inside a table intentionally navigates its cells.
  await page.keyboard.press(`Shift+${tab}`);
  await page.keyboard.press(tab);
  await visibleFocus(button);
  await page.keyboard.press(tab);
  await expect(editor).toBeFocused();
  await button.focus();
  expect(
    (
      await answerTo(page, "PATCH", path, async () => {
        await page.keyboard.press("Enter");
        await expect(editor).toBeFocused();
        await page.keyboard.insertText("After table");
      })
    ).status()
  ).toBe(200);
  await expect(editor.locator(":scope > p").last()).toHaveText("After table");
  expect(await storedRows(db, "issues", { id: issue.id }, "description_stripped")).toEqual([
    { description_stripped: "Last cell After table" },
  ]);
  expect(watch.apiRequests.filter((request) => request === `PATCH ${path}`)).toHaveLength(1);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): the arrow keys go past a table that is all of a description without writing, and what is typed there is saved", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "A table alone",
    description_html: "<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>",
  });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.getByText("Cell", { exact: true }).click();
  const gap = editor.locator(".ProseMirror-gapcursor");
  await page.keyboard.press("ArrowUp");
  await expect(gap).toHaveCount(1);
  // the text's caret is hidden meanwhile: this line, in the color of the text, is all that says where the user is
  expect(
    await gap.evaluate((caret) => {
      const line = getComputedStyle(caret, "::after");
      return [line.borderTopWidth, line.borderTopColor === getComputedStyle(caret).color];
    })
  ).toEqual(["2px", true]);
  await page.keyboard.press("ArrowDown");
  await expect(gap).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(gap).toHaveCount(1);
  await expect(editor.locator(":scope > p")).toHaveCount(0);
  await issueTitle(page).click();
  expect(watch.apiRequests.filter((request) => request === `PATCH ${path}`)).toEqual([]);

  await editor.getByText("Cell", { exact: true }).click();
  await page.keyboard.press("ArrowDown");
  const saved = await answerTo(page, "PATCH", path, () => page.keyboard.type("Below"));
  expect(saved.status()).toBe(200);
  await expect(editor.locator(":scope > p")).toHaveText(["Below"]);
  expect(await storedRows(db, "issues", { id: issue.id }, "description_stripped")).toEqual([
    { description_stripped: "Cell Below" },
  ]);
  await expectListPageQuiet(page, watch);
});

for (const kind of ["row", "column"] as const) {
  test(`C12 (cleanup): a table ${kind} menu closes before its draft dialog or peek and leaves no stale keyboard guard`, async ({
    api,
    page,
    browserName,
  }, info) => {
    const seed = await issueListProject(api, info);
    const description = "<table><tbody><tr><td><p>Nested cell</p></td></tr></tbody></table>";
    const draft = await createDraft(api, seed.member.token, seed.slug, {
      payload: { name: "Nested table", description_html: description },
    });
    const issue = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Peek table",
      description_html: description,
    });
    const { watch } = await openIssueList(page, seed);
    const drafted = issueRow(page, draft.id);
    await moveWithinApp(page, `/${seed.slug}/drafts`, drafted);
    await drafted.locator('button[aria-haspopup="menu"]:visible').last().click();
    await page.getByRole("menuitem", { name: "Make a copy", exact: true }).click();
    const form = page.getByRole("dialog", { name: "Create a draft", exact: true });
    const name = kind === "row" ? "Table row options" : "Table column options";
    const panel = page.getByRole("dialog", { name, exact: true });
    const first = panel.getByRole("button", { name: kind === "row" ? "Header row" : "Header column", exact: true });
    await editable(form).getByText("Nested cell", { exact: true }).click();
    const formTrigger = form.getByRole("button", { name, exact: true }).first();
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    // Return via the neighbouring control; crossing the editable table uses its own cell-navigation keys.
    const away = kind === "row" ? `Shift+${tab}` : tab;
    const back = kind === "row" ? tab : `Shift+${tab}`;
    await formTrigger.focus();
    await page.keyboard.press(away);
    await page.keyboard.press(back);
    await visibleFocus(formTrigger);
    await page.keyboard.press("Enter");
    await expect(first).toBeFocused();
    await expect(first).toHaveCSS("outline-style", /^(auto|solid)$/);
    expect(await pageBehindHidden(page)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(form.getByRole("heading", { name: "Create a draft", exact: true })).toBeVisible();
    await expect(formTrigger).toBeFocused();
    expect(await pageBehindHidden(page)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(modalDialog(page)).toHaveCount(0);
    expect(await pageBehindHidden(page)).toBe(false);
    expect(watch.apiRequests.filter((request) => /^(POST|PATCH|DELETE) .*drafts/.test(request))).toEqual([]);
    const row = issueRow(page, issue.id);
    await moveWithinApp(page, seed.path, row);
    await row.click();
    const peek = peekView(page);
    await editable(peek).getByText("Nested cell", { exact: true }).click();
    const peekTrigger = peek.getByRole("button", { name, exact: true }).first();
    await peekTrigger.focus();
    await page.keyboard.press(away);
    await page.keyboard.press(back);
    await visibleFocus(peekTrigger);
    await page.keyboard.press("Enter");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(peekTrigger).toBeFocused();
    await expect(closePeekButton(peek)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(closePeekButton(peek)).toHaveCount(0);
    await expect(row).toBeFocused();
    await expect(panel).toHaveCount(0);
    await expectListPageQuiet(page, watch);
  });

  test(`C12 (cleanup): table ${kind} menus keep keyboard focus, edit the selected ${kind} and retire on Back`, async ({
    api,
    page,
    db,
    browserName,
  }, info) => {
    const seed = await issueListProject(api, info);
    const issue = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Keyboard table",
      description_html:
        "<table><tbody><tr><td><p>First</p></td><td><p>Second</p></td></tr><tr><td><p>Third</p></td><td><p>Fourth</p></td></tr></tbody></table>",
    });
    const path = `/api/v0/issues/${issue.id}`;
    const watch = await openIssueDetail(page, seed, issue);
    const editor = descriptionEditor(page, issue.id);
    await expect(editor.getByText("First", { exact: true })).toBeVisible();
    // Enter keyboard modality from the title; the initial selection is already in the first table.
    await issueTitle(page).focus();
    await page.keyboard.press("Shift+Tab");
    const trigger = editor
      .getByRole("button", { name: kind === "row" ? "Table row options" : "Table column options", exact: true })
      .first();
    await page.mouse.move(0, 0);
    await trigger.focus();
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await page.keyboard.press(tab);
    await page.keyboard.press(`Shift+${tab}`);
    await visibleFocus(trigger);
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", {
      name: kind === "row" ? "Table row options" : "Table column options",
      exact: true,
    });
    const first = panel.getByRole("button", { name: kind === "row" ? "Header row" : "Header column", exact: true });
    await expect(first).toBeFocused();
    await composingKey(first, "Escape");
    await expect(panel).toBeVisible();
    await page.keyboard.press(tab);
    await expect(first).not.toBeFocused();
    await expect.poll(() => panel.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    const second = editor
      .getByRole("button", { name: kind === "row" ? "Table row options" : "Table column options", exact: true })
      .nth(1);
    expect(
      (
        await answerTo(page, "PATCH", path, async () => {
          await second.focus();
          await page.keyboard.press("Enter");
          await expect(first).toBeFocused();
          await panel
            .getByRole("button", { name: kind === "row" ? "Insert above" : "Insert left", exact: true })
            .focus();
          await page.keyboard.press("Enter");
        })
      ).status()
    ).toBe(200);
    await expect(editor).toBeFocused();
    await expect(editor.locator("tr")).toHaveCount(kind === "row" ? 3 : 2);
    await expect(editor.locator("td")).toHaveCount(6);
    await expect(editor.locator("tr").first().locator("td").first()).toHaveText("First");
    expect(await tableSize(db, issue.id)).toEqual([{ rows: kind === "row" ? 3 : 2, cells: 6 }]);
    expect(watch.apiRequests.filter((request) => request === `PATCH ${path}`)).toHaveLength(1);
    const detailPath = new URL(page.url()).pathname;
    await moveWithinApp(page, seed.path, issueRow(page, issue.id));
    await moveWithinApp(page, detailPath, editor);
    // Handles belong to the currently selected table; select a cell in this newly mounted editor.
    await editor.getByText("Fourth", { exact: true }).click();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeVisible();
    const beforeBack = watch.apiRequests.length;
    await page.goBack();
    await expectArrival(page, seed.path);
    await expect(panel).toHaveCount(0);
    // the visit's record aside: its moment is not these steps', and H17 (page) counts it (M7/P7 spec 2.13)
    expect(
      watch.apiRequests
        .slice(beforeBack)
        .filter((request) => /^(POST|PATCH|DELETE) /.test(request) && !VISIT.includes(request))
    ).toEqual([]);
    await expectListPageQuiet(page, watch);
  });
}

test("C12 (cleanup): Chinese editor names identify the native table menus and continue-writing focus target", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "中文表格",
    description_html: "<table><tbody><tr><td><p>末尾单元格</p></td></tr></tbody></table>",
  });
  expect(
    (
      await api.PATCH("/api/v0/me/profile", {
        headers: bearer(seed.member.token),
        body: { language: "zh-CN" },
      })
    ).response.status
  ).toBe(200);
  const { watch } = await openIssueList(page, seed);
  const editor = descriptionEditor(page, issue.id);
  await moveWithinApp(page, `/${seed.slug}/browse/WEB-${issue.sequence_id}`, editor);
  await expect(editor).toContainText("末尾单元格");
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await editor.getByText("末尾单元格", { exact: true }).click();
  const checkMenu = async (kind: "row" | "column") => {
    const name = kind === "row" ? "表格行选项" : "表格列选项";
    const trigger = editor.getByRole("button", { name, exact: true }).first();
    await trigger.focus();
    await page.keyboard.press(kind === "row" ? `Shift+${tab}` : tab);
    await page.keyboard.press(kind === "row" ? tab : `Shift+${tab}`);
    await visibleFocus(trigger);
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name, exact: true });
    await expect(panel).toBeVisible();
    await page.keyboard.press(tab);
    await expect.poll(() => panel.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await visibleFocus(trigger);
  };
  await checkMenu("row");
  await checkMenu("column");
  const continueWriting = descriptionBox(page, issue.id).getByRole("button", { name: "继续输入", exact: true });
  await continueWriting.focus();
  await page.keyboard.press(`Shift+${tab}`);
  await page.keyboard.press(tab);
  await visibleFocus(continueWriting);
  await expectListPageQuiet(page, watch);
});

async function tabBackTo(page: Page, control: Locator, browserName: string) {
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await control.focus();
  await page.keyboard.press(tab);
  await page.keyboard.press(`Shift+${tab}`);
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS("opacity", "1");
  await expect(control).toHaveCSS("outline-style", /^(auto|solid)$/);
}

test("C12 (review): keyboard and pointer block actions target their own block, retain focus and disappear in read-only detail", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Block ownership",
    state_id: seed.states.Done,
    description_html: "<p>First block</p><p>Second block</p>",
  });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const container = descriptionBox(page, issue.id);
  const editor = editable(container);
  const handle = container.getByRole("button", { name: "Block actions", exact: true });
  const menu = page.getByRole("group", { name: "Block actions", exact: true });
  await editor.getByText("Second block", { exact: true }).click();
  await page.mouse.move(0, 0);
  await tabBackTo(page, handle, browserName);
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(1);
  const remove = deleteButton(menu);
  await expect(remove).toBeFocused();
  await composingKey(remove, "Escape");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(handle).toBeFocused();
  expect(
    (
      await answerTo(page, "PATCH", path, async () => {
        await page.keyboard.press("Enter");
        await menu.getByRole("button", { name: "Duplicate", exact: true }).click();
      })
    ).status()
  ).toBe(200);
  await expect(editor.locator(":scope > p")).toHaveText(["First block", "Second block", "Second block"]);
  // Pointer focus must not jump from the hovered first block back to the keyboard's prior block.
  await editor.getByText("First block", { exact: true }).hover();
  const firstBox = await editor.getByText("First block", { exact: true }).boundingBox();
  const handleBox = await handle.boundingBox();
  if (!firstBox || !handleBox) throw new Error("missing first block or its handle");
  expect(Math.abs(firstBox.y - handleBox.y)).toBeLessThan(40);
  expect(
    (
      await answerTo(page, "PATCH", path, async () => {
        await handle.click();
        await menu.getByRole("button", { name: "Duplicate", exact: true }).click();
      })
    ).status()
  ).toBe(200);
  await expect(editor.locator(":scope > p")).toHaveText(["First block", "First block", "Second block", "Second block"]);
  expect(await storedRows(db, "issues", { id: issue.id }, "description_stripped")).toEqual([
    { description_stripped: "First block First block Second block Second block" },
  ]);
  expect(watch.apiRequests.filter((request) => request === `PATCH ${path}`)).toHaveLength(2);
  expect((await issueArchived(api, seed.member.token, issue.id)).status).toBe(200);
  await page.reload();
  // Absence alone also passes while the detail's lazy editor has not mounted.
  const archivedEditor = container.locator(".tiptap");
  await expect(archivedEditor).toBeVisible();
  await expect(archivedEditor).toHaveAttribute("contenteditable", "false");
  await expect(archivedEditor.locator(":scope > p")).toHaveText([
    "First block",
    "First block",
    "Second block",
    "Second block",
  ]);
  await expect(editable(container)).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await expect(container.getByRole("button", { name: "Block actions", exact: true })).not.toBeVisible();
  await expectListPageQuiet(page, watch);
});

test("C12 (review): the icon of a callout between two blocks is chosen in its panel, and saved", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Callout icon",
    description_html:
      '<p>Before</p><div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>Tip</p></div><p>After</p>',
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  // The panel marks the blocks around the callout as it opens. ProseMirror took the marks for changes of the text and
  // drew the callout again, which closed the panel.
  await editor.getByRole("button", { name: "Callout icon", exact: true }).click();
  await page.getByRole("tab", { name: "Icon", exact: true }).click();
  const saved = await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () =>
    page.getByRole("button", { name: "Bell", exact: true }).click()
  );
  expect(saved.status()).toBe(200);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page.reload();
  await expect(editor.locator(".editor-callout-component svg.lucide-bell")).toBeVisible();
  await expect(editor.locator("p")).toHaveText(["Before", "Tip", "After"]);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): code copy is reachable by native Tab with a named tooltip and copies that code", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Accessible code copy",
    description_html: "<pre><code>const answer = 42;</code></pre>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  // Only the clipboard boundary is substituted; real DOM focus, tooltip and click handler are exercised.
  const calls = await page.evaluateHandle(() => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    return copied;
  });
  const copy = descriptionBox(page, issue.id).getByRole("button", { name: "Copy code", exact: true });
  await page.mouse.move(0, 0);
  await tabBackTo(page, copy, browserName);
  const tooltip = page.getByRole("tooltip", { name: "Copy code", exact: true });
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveAttribute("id", /.+/);
  expect(await copy.getAttribute("aria-describedby")).toBe(await tooltip.getAttribute("id"));
  await page.keyboard.press("Enter");
  await expect.poll(() => calls.jsonValue()).toEqual(["const answer = 42;"]);
  await expect(descriptionBox(page, issue.id).locator("code")).toHaveText("const answer = 42;");
  await expectListPageQuiet(page, watch);
});
