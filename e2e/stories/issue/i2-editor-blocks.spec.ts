import type { Locator, Page } from "@playwright/test";

import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { tableSize } from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import { bearer } from "../../fixtures/auth";
import { focusOutline } from "../../fixtures/browser";
import { pasteInto } from "../../fixtures/content-files-page";
import { composingKey, modalDialog, pageBehindHidden } from "../../fixtures/dialogs";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { createDraft, createIssue, issueArchived, updateIssue } from "../../fixtures/issues";
import { deleteButton } from "../../fixtures/locators/controls";
import { tabKey } from "../../fixtures/keys";
import { editable, editorImages } from "../../fixtures/locators/editor";
import { descriptionBox, descriptionEditor, issueTitle, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { issueLink, issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { VISIT } from "../../fixtures/mounts";
import { answerTo } from "../../fixtures/requests";
import { filePixel, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

// The description's editor, block by block: its tables and their menus, moving and deleting a block, a callout's icon, a
// code block's copy, writing on past the last one; by the pointer and by the keyboard, and in Chinese.

/** Check the actual focus indicator against the viewport and each clipping ancestor (focusOutline). */
async function visibleFocus(control: Locator) {
  await expect(control).toBeFocused();
  // Its own, and that of all that it is in: some controls are there for the pointer that is over their block.
  await expect
    .poll(() =>
      control.evaluate((element) => {
        let opacity = 1;
        for (let one: Element | null = element; one; one = one.parentElement)
          opacity *= Number(getComputedStyle(one).opacity);
        return opacity;
      })
    )
    .toBe(1);
  const focus = await focusOutline(control);
  // Chromium says 1px of one that it draws in its own way
  expect(focus.width).toBeGreaterThanOrEqual(focus.style === "auto" ? 1 : 2);
  expect(focus.style).not.toBe("none");
  expect(focus.clippedBy).toEqual([]);
}

/** Goes by the keyboard alone from the caret to a control of the block that it is in. */
async function goToControl(page: Page, control: Locator) {
  await page.keyboard.press("Alt+F10");
  for (let others = 0; others < 8 && !(await control.evaluate((one) => one === document.activeElement)); others++)
    await page.keyboard.press("ArrowRight");
  await visibleFocus(control);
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
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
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
    await goToControl(page, formTrigger);
    await page.keyboard.press("Enter");
    await expect(first).toBeFocused();
    await expect(first).toHaveCSS("outline-style", /^(auto|solid)$/);
    expect(await pageBehindHidden(page)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(form.getByRole("heading", { name: "Create a draft", exact: true })).toBeVisible();
    await expect(formTrigger).toBeFocused();
    expect(await pageBehindHidden(page)).toBe(true);
    // An Escape goes back to the text, which keeps each to itself. Outside of it, one closes the dialog.
    await page.keyboard.press("Escape");
    await expect(editable(form)).toBeFocused();
    await page.keyboard.press(`Shift+${tab}`);
    await expect(editable(form)).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(modalDialog(page)).toHaveCount(0);
    expect(await pageBehindHidden(page)).toBe(false);
    expect(watch.apiRequests.filter((request) => /^(POST|PATCH|DELETE) .*drafts/.test(request))).toEqual([]);
    const row = issueLink(page, issue.id);
    await moveWithinApp(page, seed.path, row);
    await row.click();
    const peek = peekView(page);
    await editable(peek).getByText("Nested cell", { exact: true }).click();
    const peekTrigger = peek.getByRole("button", { name, exact: true }).first();
    await goToControl(page, peekTrigger);
    await page.keyboard.press("Enter");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(peekTrigger).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editable(peek).first()).toBeFocused();
    await expect(closePeekButton(peek)).toBeVisible();
    await page.keyboard.press(`Shift+${tab}`);
    await expect(editable(peek).first()).not.toBeFocused();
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
    const trigger = editor
      .getByRole("button", { name: kind === "row" ? "Table row options" : "Table column options", exact: true })
      .first();
    await editor.getByText("First", { exact: true }).click();
    await page.mouse.move(0, 0);
    await goToControl(page, trigger);
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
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
    await goToControl(page, trigger);
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name, exact: true });
    await expect(panel).toBeVisible();
    await page.keyboard.press(tab);
    await expect.poll(() => panel.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await visibleFocus(trigger);
    await page.keyboard.press("Escape");
    await expect(editor).toBeFocused();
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

test("C12 (review): keyboard and pointer block actions target their own block, retain focus and disappear in read-only detail", async ({
  api,
  db,
  page,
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
  await goToControl(page, handle);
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

test("C12 (review): code copy is reachable by the keyboard with a named tooltip and copies that code", async ({
  api,
  page,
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
  await descriptionEditor(page, issue.id).getByText("const answer = 42;", { exact: true }).click();
  await page.mouse.move(0, 0);
  await goToControl(page, copy);
  const tooltip = page.getByRole("tooltip", { name: "Copy code", exact: true });
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveAttribute("id", /.+/);
  expect(await copy.getAttribute("aria-describedby")).toBe(await tooltip.getAttribute("id"));
  await page.keyboard.press("Enter");
  await expect.poll(() => calls.jsonValue()).toEqual(["const answer = 42;"]);
  await expect(descriptionBox(page, issue.id).locator("code")).toHaveText("const answer = 42;");
  await expectListPageQuiet(page, watch);
});

test("C12 (review): one Tab leaves a long description from its end, whatever buttons its blocks have, and one Shift+Tab goes back", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Many buttons",
    state_id: seed.states.Done,
    description_html:
      "<pre><code>code</code></pre>" +
      "<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>" +
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Task</p></li></ul>' +
      '<div data-block-type="callout-component"><p>Tip</p></div>' +
      `<p>${"Long text ".repeat(1200)}</p><p>The end</p>` +
      `<p>By <mention-component entity_name="user_mention" entity_identifier="${seed.member.id}"></mention-component></p>`,
  });
  const watch = await openIssueDetail(page, seed, issue);
  const container = descriptionBox(page, issue.id);
  const editor = editable(container);
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  /** Whether the code block, at the top of the text, is in sight. */
  const isAtTop = () => editor.locator("pre").evaluate((code) => code.getBoundingClientRect().bottom > 0);
  await editor.getByText("The end", { exact: true }).click();
  // the table gets its handles as the caret is in it
  await editor.getByText("Cell", { exact: true }).click();
  await editor.getByText("The end", { exact: true }).click();
  expect(await isAtTop()).toBe(false);
  await page.keyboard.press(tab);
  const behind = page.locator(":focus");
  await expect(behind).toHaveCount(1);
  expect(await container.evaluate((box) => box.contains(document.activeElement))).toBe(false);
  expect(await isAtTop()).toBe(false);
  await page.keyboard.press(`Shift+${tab}`);
  await expect(editor).toBeFocused();
  expect(await isAtTop()).toBe(false);
  // The person that the last line names is one of the controls there.
  await editor
    .getByText("By", { exact: false })
    .last()
    .click({ position: { x: 5, y: 5 } });
  await goToControl(page, editor.getByRole("link"));
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowUp");
  // The actions of a block that begins above what is in sight are in sight.
  await page.keyboard.press("ArrowUp");
  await goToControl(page, container.getByRole("button", { name: "Block actions", exact: true }));
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  expect(await isAtTop()).toBe(false);

  // For a reader there is no text to be in, and each button that he can use is a stop.
  expect((await issueArchived(api, seed.member.token, issue.id)).status).toBe(200);
  await page.reload();
  const copy = container.getByRole("button", { name: "Copy code", exact: true });
  await expect(editable(container)).toHaveCount(0);
  await expect(copy).toBeAttached();
  await copy.focus();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(copy).not.toBeFocused();
  await page.keyboard.press(tab);
  await visibleFocus(copy);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): Alt+F10 goes to the buttons of the block with the caret, the innermost first, and Escape back to it", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "By the keyboard",
    description_html:
      "<p>Before</p>" +
      '<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161">' +
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Task</p></li></ul></div>' +
      "<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>",
  });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const container = descriptionBox(page, issue.id);
  const editor = editable(container);
  const button = (name: string) => container.getByRole("button", { name, exact: true });
  const checkbox = editor.getByRole("checkbox", { name: "Task item checkbox for Task", exact: true });
  const saves = async (change: () => Promise<void>) =>
    expect((await answerTo(page, "PATCH", path, change)).status()).toBe(200);

  await editor.getByText("Task", { exact: true }).click();
  await page.mouse.move(0, 0);
  const caret = () =>
    page.evaluate(() => [getSelection()?.focusNode?.textContent, getSelection()?.focusOffset] as const);
  const before = await caret();
  expect(before[0]).toBe("Task");
  // Each has its focus shown, and back in the text the caret is where it was.
  await goToControl(page, checkbox);
  for (const name of ["Callout icon", "Color", "Block actions"]) {
    await page.keyboard.press("ArrowRight");
    await visibleFocus(button(name));
  }
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  expect(await caret()).toEqual(before);

  await page.keyboard.press("Alt+F10");
  await saves(() => page.keyboard.press("Space"));
  await expect(editor).toBeFocused();
  await expect(editor.getByRole("checkbox")).toBeChecked();

  await goToControl(page, button("Callout icon"));
  await page.keyboard.press("Enter");
  const panel = page.getByRole("tab", { name: "Emoji", exact: true });
  await expect(panel).toBeVisible();
  await expect(page.getByRole("gridcell").first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await saves(() => page.keyboard.press("Enter"));
  await expect(panel).toHaveCount(0);
  await expect(button("Callout icon")).toBeFocused();
  await expect(editor.locator(".editor-callout-component")).not.toContainText("\u{1F4A1}");

  await page.keyboard.press("ArrowRight");
  await visibleFocus(button("Color"));
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await visibleFocus(button("Background color: Gray"));
  await saves(() => page.keyboard.press("Enter"));
  await expect(editor).toBeFocused();
  await expect(button("Background color: Gray")).toHaveCount(0);

  await editor.getByText("d", { exact: true }).click();
  await page.mouse.move(0, 0);
  const table = editor.locator("table");
  await goToControl(page, table.getByRole("button", { name: "Insert columns", exact: true }));
  await saves(() => page.keyboard.press("Enter"));
  await expect(table.locator("td")).toHaveCount(6);
  await visibleFocus(table.getByRole("button", { name: "Insert columns", exact: true }));
  await page.keyboard.press("ArrowRight");
  await visibleFocus(table.getByRole("button", { name: "Insert rows", exact: true }));
  await page.keyboard.press("Escape");
  await goToControl(page, table.getByRole("button", { name: "Table row options", exact: true }).nth(1));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Header row", exact: true })).toBeFocused();
  await saves(() => page.keyboard.press("Enter"));
  await expect(table.locator("th")).toHaveCount(3);
  await expect(editor).toBeFocused();

  const [stored] = await storedRows(db, "issues", { id: issue.id }, "description_html");
  expect(stored).toMatchObject({
    description_html: expect.stringMatching(/data-background="gray".*data-checked="true"/),
  });
  // beside the three of the header
  expect(await tableSize(db, issue.id)).toEqual([{ rows: 2, cells: 3 }]);
  await expectListPageQuiet(page, watch);
});

// A paste goes on in the line with the caret, and takes the first block out of what it is in.
const CALLOUT_AND_TABLE =
  '<p>Before</p><div data-block-type="callout-component"><p>Tip</p></div>' +
  "<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>";

/** Chooses by Alt+F10 in a text of a callout and a table, and writes on each time: a sign, where the caret was. */
async function choosesAndWritesOn(page: Page, editor: Locator, tab: string) {
  const button = (name: string) => editor.getByRole("button", { name, exact: true });
  const callout = editor.locator(".editor-callout-component p");
  await callout.click();
  await page.mouse.move(0, 0);
  await goToControl(page, button("Color"));
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await visibleFocus(button("Background color: Gray"));
  await page.keyboard.press("Enter");
  await expect(button("Background color: Gray")).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.type("+");
  await expect(callout).toHaveText(/^(?=.*[+])[Tip+]{4}$/);

  const cells = editor.locator("td");
  const menu = page.getByRole("dialog", { name: "Table row options", exact: true });
  /** The caret is in the last cell, and stays there. */
  const chooseForRow = async (name: string) => {
    await goToControl(page, button("Table row options").last());
    await page.keyboard.press("Enter");
    await expect(menu.getByRole("button", { name: "Header row", exact: true })).toBeFocused();
    const item = menu.getByRole("button", { name, exact: true });
    for (let others = 0; others < 20 && !(await item.evaluate((one) => one === document.activeElement)); others++)
      await page.keyboard.press(tab);
    await expect(item).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(editor).toBeFocused();
  };
  await cells.last().click();
  await page.mouse.move(0, 0);
  await chooseForRow("Gray");
  await page.keyboard.type("+");
  await expect(cells).toHaveText(["a", "b", "c", /^([+]d|d[+])$/]);
  await chooseForRow("Duplicate");
  await page.keyboard.type("-");
  await expect(cells).toHaveText(["a", "b", "c", /^(?=.*-)[d+-]{3}$/, "c", /^[d+]{2}$/]);
}

test("C12 (review): in a new work item, a draft and the peek, what is chosen by Alt+F10 leaves the caret where it was, and the dialog open", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const draft = await createDraft(api, seed.member.token, seed.slug, {
    payload: { name: "A draft", description_html: CALLOUT_AND_TABLE },
  });
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "In the peek",
    description_html: "<p>Above</p>".repeat(60) + CALLOUT_AND_TABLE,
  });
  const { watch } = await openIssueList(page, seed);

  await page.getByRole("button", { name: "New work item", exact: true }).first().click();
  const created = newIssueDialog(page);
  const text = editable(created);
  await text.click();
  await pasteInto(text, { "text/html": CALLOUT_AND_TABLE });
  await choosesAndWritesOn(page, text, tab);
  // the text keeps an Escape to itself, and the dialog hears none
  await page.keyboard.press("Escape");
  await expect(text).toBeFocused();
  // where a description is not saved as it is written, no block has actions of its own
  await expect(created.locator(".editor-drag-handle")).toHaveCount(0);
  await created.getByRole("button", { name: "Discard", exact: true }).click();
  const asking = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  await asking.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(0);

  const drafted = issueRow(page, draft.id);
  await moveWithinApp(page, `/${seed.slug}/drafts`, drafted);
  await drafted.locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const form = modalDialog(page);
  await choosesAndWritesOn(page, editable(form), tab);
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(1);
  await expect(form.locator(".editor-drag-handle")).toHaveCount(0);

  const row = issueLink(page, issue.id);
  await page.goto(seed.path);
  await row.click();
  const peek = peekView(page);
  const description = descriptionEditor(peek, issue.id);
  await choosesAndWritesOn(page, description, tab);
  // there, each has: their menu opens by the keyboard, and closes alone
  const actions = descriptionBox(peek, issue.id).getByRole("button", { name: "Block actions", exact: true });
  // beside its block, which is scrolled to
  const above = description.getByText("Above", { exact: true });
  await above.last().click();
  await page.mouse.move(0, 0);
  await above.first().scrollIntoViewIfNeeded();
  await expect(above.last()).not.toBeInViewport();
  await goToControl(page, actions);
  await expect(actions).toBeInViewport();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("group", { name: "Block actions", exact: true });
  await expect(deleteButton(menu)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(actions).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(description).toBeFocused();
  await expect(closePeekButton(peek)).toBeVisible();
  await expectListPageQuiet(page, watch);
});

test("C12 (review): what the mouse chooses for a row leaves the caret in its own cell, in the table, and the page where it is", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "A long table",
    description_html: `<table><tbody>${Array.from({ length: 40 }, (_, row) => `<tr><td><p>a${row}</p></td><td><p>b${row}</p></td></tr>`).join("")}</tbody></table>`,
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  const cells = editor.locator("td");
  const handle = editor.getByRole("button", { name: "Table row options", exact: true });
  const menu = page.getByRole("dialog", { name: "Table row options", exact: true });

  await cells.nth(1).getByText("b0", { exact: true }).click();
  await expect(handle).toHaveCount(40);
  await cells.nth(60).scrollIntoViewIfNeeded();
  await cells.nth(60).hover();
  await expect(cells.nth(1)).not.toBeInViewport();
  const place = await cells.nth(60).boundingBox();
  await handle.nth(30).click();
  await menu.getByRole("button", { name: "Gray", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(editor).toBeFocused();
  expect(await cells.nth(60).boundingBox()).toEqual(place);
  await page.keyboard.type("+");
  await expect(cells.nth(1)).toHaveText(/^(?=.*[+])[b0+]{3}$/);
  await expect(cells.nth(60)).toHaveText("a30");
  await expect(cells.nth(61)).toHaveText("b30");

  await cells.nth(79).getByText("b39", { exact: true }).click();
  await handle.last().click();
  await menu.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(cells).toHaveCount(78);
  await expect(editor).toBeFocused();
  await page.keyboard.type("+");
  await expect(cells.last()).toHaveText("+b38");
  // Only the handle has been pressed: the row is selected, to be emptied.
  await handle.last().click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(editor.locator("td.selectedCell")).toHaveCount(2);
  await expectListPageQuiet(page, watch);
});

/**
 * Does something while the page is busy: it gets all of that at once, as soon as it has time, with no frame between. What is
 * done is sent before the first of it is waited for.
 */
async function whileBusy(page: Page, act: () => Promise<unknown>[]) {
  await page.evaluate(
    () =>
      void setTimeout(() => {
        const start = performance.now();
        while (performance.now() - start < 400);
      }, 10)
  );
  // The page cannot say that it is busy.
  await new Promise((resolve) => setTimeout(resolve, 50));
  await Promise.all(act());
}

test("C12 (review): what is done behind a click or an arrow key, on a page that is busy, is for where the caret is by then", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "A busy page",
    description_html:
      "<p>First</p><table><tbody><tr><td><p>One</p></td><td><p>Two</p></td></tr></tbody></table><p>Same</p><p>Same</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  const container = descriptionBox(page, issue.id);
  const editor = descriptionEditor(page, issue.id);
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const lines = editor.locator(":scope > p");
  const cells = editor.locator("td");
  /** Puts the pointer behind the last letter of a line. */
  const pointAt = async (line: Locator) => {
    const box = await line.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { right, top, height } = range.getBoundingClientRect();
      return { right, middle: top + height / 2 };
    });
    await page.mouse.move(box.right + 2, box.middle);
  };
  const click = () => [page.mouse.down(), page.mouse.up()];

  // of the table, whose last cell a Tab adds a row behind
  await cells.last().click();
  await pointAt(lines.last());
  await whileBusy(page, () => [...click(), page.keyboard.press(tab)]);
  await expect(editor).not.toBeFocused();
  expect(await container.evaluate((box) => box.contains(document.activeElement))).toBe(false);
  await expect(cells).toHaveText(["One", "Two"]);

  // of what was selected
  await lines.first().dblclick({ position: { x: 12, y: 12 } });
  expect(await page.evaluate(() => String(getSelection()))).toBe("First");
  await pointAt(lines.last());
  await whileBusy(page, () => [...click(), page.keyboard.press("Backspace")]);
  await expect(lines).toHaveText(["First", "Same", "Sam"]);

  // of the line that the caret was in
  await whileBusy(page, () => [page.keyboard.press("ArrowUp"), page.keyboard.press("Enter")]);
  await page.keyboard.type("+");
  await expect(lines).toHaveText(["First", "Sam", "+e", "Sam"]);

  // The toolbar of a comment has only the mouse, which takes the focus from the text.
  const comment = newCommentEditor(page, issue.id);
  await comment.click();
  await page.keyboard.type("Before");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Behind");
  const bold = page.getByRole("button", { name: "Bold", exact: true }).last();
  await bold.scrollIntoViewIfNeeded();
  const [text, button] = [(await comment.boundingBox())!, (await bold.boundingBox())!];
  const strong = comment.locator("strong");
  for (const [what, act] of [
    ["a click", click],
    ["an arrow key", () => [page.keyboard.press("ArrowRight")]],
  ] as const) {
    await comment.dblclick({ position: { x: 10, y: 10 } });
    expect(await page.evaluate(() => String(getSelection()))).toBe("Before");
    await page.mouse.move(text.x + 20, text.y + text.height - 10);
    await whileBusy(page, () => [...act(), page.mouse.move(button.x + 8, button.y + 8), ...click()]);
    // the button gives the focus back
    await expect(comment).toBeFocused();
    await page.keyboard.type("+");
    await expect(comment, what).toContainText("Before");
    await expect(strong, what).toHaveText("+");
    await page.keyboard.press("Backspace");
    await expect(strong).toHaveCount(0);
  }
  await expectListPageQuiet(page, watch);
});

test("C12 (review): the toolbar changes what a drag has selected that is let go outside of the text, on a page that is busy", async ({
  api,
  page,
  browserName,
}, info) => {
  test.skip(browserName !== "chromium", "Playwright waits for the page at each move of a drag");
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "A busy page" });
  const watch = await openIssueDetail(page, seed, issue);
  const comment = newCommentEditor(page, issue.id);
  await comment.click();
  await page.keyboard.type("Before");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Behind");
  const bold = page.getByRole("button", { name: "Bold", exact: true }).last();
  await bold.scrollIntoViewIfNeeded();
  const [text, button] = [(await comment.boundingBox())!, (await bold.boundingBox())!];
  await comment.dblclick({ position: { x: 10, y: 10 } });
  expect(await page.evaluate(() => String(getSelection()))).toBe("Before");

  const browser = await page.context().newCDPSession(page);
  const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
    browser.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  const line = text.y + text.height - 10;
  const outside = text.x + text.width + 40;
  await whileBusy(page, () => [
    mouse("mousePressed", text.x + 1, line),
    mouse("mouseMoved", outside, line),
    mouse("mouseReleased", outside, line),
    mouse("mousePressed", button.x + 8, button.y + 8),
    mouse("mouseReleased", button.x + 8, button.y + 8),
  ]);
  await expect(comment.locator("strong")).toHaveText("Behind");
  await expectListPageQuiet(page, watch);
});

test("C12 (review): Enter on a control in the text presses that, and sends neither the form around it nor the comment", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "With comments" });
  const TASK = '<p>Buy</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Milk</p></li></ul>';
  const TABLE = "<p>Buy</p><table><tbody><tr><td><p>Milk</p></td></tr></tbody></table>";
  const { watch } = await openIssueList(page, seed);
  const sent = () => watch.apiRequests.filter((request) => request.startsWith("POST ") && /issues/.test(request));
  /** Holds Enter down for long enough that the page gets it again and again. */
  const holdEnter = async () => {
    for (let times = 0; times < 5; times++) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
  };

  await page.getByRole("button", { name: "New work item", exact: true }).first().click();
  const created = newIssueDialog(page);
  await titleField(created).fill("Shopping");
  const text = editable(created);
  await text.click();
  await pasteInto(text, { "text/html": TASK });
  const done = text.getByRole("checkbox", { name: "Task item checkbox for Milk", exact: true });
  await goToControl(page, done);
  await holdEnter();
  await expect(done).toBeChecked();
  await expect(text).toBeFocused();
  await expect(created).toHaveCount(1);
  expect(sent()).toEqual([]);
  await created.getByRole("button", { name: "Discard", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Save this draft?", exact: true })
    .getByRole("button", { name: "Discard", exact: true })
    .click();
  await expect(modalDialog(page)).toHaveCount(0);

  await moveWithinApp(page, `/${seed.slug}/browse/WEB-${issue.sequence_id}`, issueTitle(page));
  const comment = newCommentEditor(page, issue.id);
  await comment.click();
  await pasteInto(comment, { "text/html": TASK });
  const ticked = comment.getByRole("checkbox", { name: "Task item checkbox for Milk", exact: true });
  await goToControl(page, ticked);
  await page.keyboard.press("Enter");
  await expect(ticked).toBeChecked();
  await expect(comment).toBeFocused();
  expect(sent()).toEqual([]);

  // Held down, it opens the menu, presses the first item there, and then goes on in the text.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await pasteInto(comment, { "text/html": TABLE });
  await goToControl(page, comment.getByRole("button", { name: "Table row options", exact: true }));
  await holdEnter();
  await expect(comment.locator("th")).toHaveText(["Milk"]);
  await expect(comment).toBeFocused();
  expect(sent()).toEqual([]);

  // in the text, an Enter sends the comment
  await answerTo(page, "POST", `/api/v0/issues/${issue.id}/comments`, () => page.keyboard.press("Enter"));
  expect(sent()).toHaveLength(1);
  await expectListPageQuiet(page, watch);
});

/** Whether the pointer reaches it in its middle and at each of its corners: nothing is over it. */
const isOnTop = (element: Locator) =>
  element.evaluate((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return [
      [(left + right) / 2, (top + bottom) / 2],
      [left + 4, top + 4],
      [right - 4, top + 4],
      [left + 4, bottom - 4],
      [right - 4, bottom - 4],
    ].every(([x, y]) => one.contains(document.elementFromPoint(x!, y!)));
  });

test("C12 (review): the card of a person is seen over the peek and the dialog whose text names them, and the command palette over what the text has open", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const TEXT = `<p>By <mention-component entity_name="user_mention" entity_identifier="${seed.member.id}"></mention-component></p><table><tbody><tr><td><p>Cell</p></td></tr></tbody></table><p>End</p>`;
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Named", description_html: TEXT });
  const { watch } = await openIssueList(page, seed);
  const card = page.locator('[data-slot="popover-content"]');
  const seesCard = async (text: Locator) => {
    await text.getByRole("link", { name: /^@/ }).hover();
    await expect(card).toBeVisible();
    await expect.poll(() => isOnTop(card)).toBe(true);
    await page.mouse.move(0, 0);
    await expect(card).toHaveCount(0);
  };
  const menu = page.getByRole("dialog", { name: "Table row options", exact: true });
  const seesMenu = async (text: Locator) => {
    await text.getByText("Cell", { exact: true }).click();
    await goToControl(page, text.getByRole("button", { name: "Table row options", exact: true }).first());
    await page.keyboard.press("Enter");
    await expect.poll(() => isOnTop(menu)).toBe(true);
  };
  const search = page.getByRole("combobox");
  /** Opens the palette from what has the focus. */
  const seesPalette = async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(search).toBeFocused();
    await expect.poll(() => isOnTop(search)).toBe(true);
    await expect.poll(() => isOnTop(page.getByRole("option").first())).toBe(true);
  };

  await issueLink(page, issue.id).click();
  const peeked = editable(peekView(page)).first();
  await seesCard(peeked);
  await seesMenu(peeked);
  await seesPalette();
  // each Escape closes one
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await closePeekButton(peekView(page)).click();

  await page.getByRole("button", { name: "New work item", exact: true }).first().click();
  const text = editable(newIssueDialog(page));
  await text.click();
  await pasteInto(text, { "text/html": TEXT });
  await seesCard(text);
  await seesMenu(text);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await text.getByText("End", { exact: true }).click();
  const list = page.locator("#slash-command");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect.poll(() => isOnTop(list)).toBe(true);
  await seesPalette();
  await expect(list).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(text).toBeFocused();
  await expect(list).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});

/** Has the page hear of nothing for a while from the next focus of the text on: it is busy with what has closed. */
const isBusyAtFocus = (text: Locator) =>
  text.evaluate((element) =>
    element.addEventListener(
      "focus",
      () => {
        const start = performance.now();
        while (performance.now() - start < 300);
      },
      { once: true }
    )
  );

test("C12 (review): a text that gets the focus back has the caret where it was left, on a page that is busy with it and behind an image too", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Behind an image" });
  const { id } = await storedFile(
    api,
    seed.member.token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id: issue.id },
    filePixel,
    "image/png",
    "first.png"
  );
  await updateIssue(api, seed.member.token, issue.id, {
    description_html: `<image-component src="${id}"></image-component><p>Last</p>`,
  });
  const { watch } = await openIssueList(page, seed);
  /** Goes to the command palette and back. */
  const leave = async (text: Locator) => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(text).toBeFocused();
  };

  await issueLink(page, issue.id).click();
  const peeked = editable(peekView(page)).first();
  const line = peeked.locator(":scope > p");
  await expect(line).toHaveText("Last");
  // The first visit selects no image, which the letter would replace.
  await peeked.focus();
  await page.keyboard.type("a");
  await expect(line).toHaveText("aLast");
  await page.keyboard.press("ArrowRight");
  await leave(peeked);
  await page.keyboard.type("b");
  await expect(line).toHaveText("aLbast");
  await expect(editorImages(peeked)).toHaveCount(1);
  await closePeekButton(peekView(page)).click();

  await page.getByRole("button", { name: "New work item", exact: true }).first().click();
  const text = editable(newIssueDialog(page));
  await text.click();
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Last");
  await isBusyAtFocus(text);
  await leave(text);
  await page.keyboard.type("+");
  await expect(text.locator("p")).toHaveText(["First", "Last+"]);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): a press of the mouse in a long text puts the caret where it is, and moves no page under it, though the caret was left behind the image that the text begins with", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Long, behind an image" });
  const { id } = await storedFile(
    api,
    seed.member.token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id: issue.id },
    filePixel,
    "image/png",
    "first.png"
  );
  const lines = Array.from({ length: 60 }, (_, line) => `<p>Line ${line + 1} of it</p>`).join("");
  await updateIssue(api, seed.member.token, issue.id, {
    description_html: `<image-component src="${id}"></image-component>${lines}`,
  });
  const { watch } = await openIssueList(page, seed);
  await issueLink(page, issue.id).click();
  const text = editable(peekView(page)).first();
  const line = text.locator("p").nth(49);
  await expect(line).toHaveText("Line 50 of it");
  // The caret is behind the image, and stays there as the focus goes on to a button.
  await text.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press(tabKey(browserName));
  await expect(text).not.toBeFocused();

  await line.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const place = async () => (await line.boundingBox())!;
  const { x, y, height } = await place();
  await page.mouse.move(x + 20, y + height / 2);
  await page.mouse.down();
  // as a hand does
  await page.mouse.move(x + 21, y + height / 2);
  await page.mouse.up();
  await expect(text).toBeFocused();
  expect((await place()).y).toBe(y);
  await page.keyboard.type("+");
  await expect(line).toContainText("+");
  await expectListPageQuiet(page, watch);
});
