import type { Locator } from "@playwright/test";

import { storedRows } from "../../fixtures/assert/stored";
import { transitionsEnded } from "../../fixtures/browser";
import { pasteInto } from "../../fixtures/content-files-page";
import { composingKey, modalDialog, pageBehindHidden } from "../../fixtures/dialogs";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { createIssue } from "../../fixtures/issues";
import { editable } from "../../fixtures/locators/editor";
import { descriptionBox, descriptionEditor, issueTitle } from "../../fixtures/locators/issue-detail";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// The description's editor as text is written in it: suggestions and an input method, the slash menu, a selection's
// formatting, alignment and links, a paste, an editor in a creation form beside the detail's, and Tab in and out of one.

test("C12 (review): editor suggestions keep composition keys and leave another field's Enter alone", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Suggestion ownership" });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.fill("/head");
  const slash = page.locator("#slash-command");
  await expect(slash).toBeVisible();
  await composingKey(editor, "Enter");
  await composingKey(editor, "Escape");
  await expect(slash).toBeVisible();
  await expect(editor).toHaveText("/head");
  const title = issueTitle(page);
  await title.focus();
  await expect(slash).toHaveCount(0);
  await title.press("Enter");
  await expect(editor).toHaveText("/head");
  await expect(editor.locator("h1,h2,h3")).toHaveCount(0);
  await editor.fill("");
  await editor.fill("/head");
  await expect(slash).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(slash).toHaveCount(0);
  await expect(editor.locator("h1,h2,h3")).toHaveCount(1);
  await editor.fill(":smi");
  const emoji = page.locator("#emoji-item-0");
  await expect(emoji).toBeVisible();
  await composingKey(editor, "Enter");
  await composingKey(editor, "Escape");
  await expect(emoji).toBeVisible();
  await expect(editor).toHaveText(":smi");
  await page.keyboard.press("ArrowDown");
  expect(
    (await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => page.keyboard.press("Enter"))).status()
  ).toBe(200);
  await expect(emoji).toHaveCount(0);
  await expect(editor.locator('[data-type="emoji"]')).toHaveCount(1);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): a slash default-background command keeps the next text's color through save and reload", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Default background",
    description_html: '<p><span data-text-color="gray" data-background-color="peach">Before</span></p>',
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(" /Default");
  const menu = page.locator("#slash-command");
  await expect(menu.getByText("Default background", { exact: true })).toBeVisible();
  await menu.getByText("Default background", { exact: true }).click();
  await expect(menu).toHaveCount(0);
  expect(
    (await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => page.keyboard.insertText("After"))).status()
  ).toBe(200);
  const after = editor.locator("span").filter({ hasText: /^After$/ });
  await expect(after).toHaveAttribute("data-text-color", "gray");
  await expect(after).not.toHaveAttribute("data-background-color");
  await expect
    .poll(async () => (await storedRows(db, "issues", { id: issue.id }, "description_html"))[0]?.description_html)
    .toContain('data-text-color="gray">After</span>');
  await page.reload();
  await expect(after).toHaveAttribute("data-text-color", "gray");
  await expect(after).not.toHaveAttribute("data-background-color");
  await expectListPageQuiet(page, watch);
});

test("C12 (review): creation keeps its drag-disabled editor isolated from the mounted detail editor and preserves IME dismissal", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Background editor",
    description_html: "<p>Background stays unchanged</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  const background = descriptionBox(page, issue.id);
  await expect(editable(background)).toBeVisible();
  await page.getByRole("button", { name: "Copy link", exact: true }).focus();
  await page.keyboard.press("c");
  const outer = newIssueDialog(page);
  const editor = editable(outer);
  await expect(editor).toBeVisible();
  await editor.fill("Modal block");
  expect(await editable(page).count()).toBeGreaterThanOrEqual(2);
  // The actual creation host does not enable dragDrop. It must not borrow the detail's handle or menu.
  await expect(outer.locator(".editor-drag-handle")).toHaveCount(0);
  expect(await background.evaluate((element) => !!element.closest('[inert], [aria-hidden="true"]'))).toBe(true);
  await composingKey(editor, "Escape");
  await expect(outer).toHaveCount(1);
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Save this draft?", exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Block actions", exact: true })).toHaveCount(0);
  // ProseMirror owns Escape in its contenteditable; the outer form's field supplies the dismissal gesture.
  await titleField(outer).focus();
  await page.keyboard.press("Escape");
  const confirmation = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  await expect(confirmation.getByRole("heading", { name: "Save this draft?", exact: true })).toBeVisible();
  await confirmation.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(0);
  expect(await pageBehindHidden(page)).toBe(false);
  expect(await storedRows(db, "issues", { id: issue.id }, "description_stripped")).toEqual([
    { description_stripped: "Background stays unchanged" },
  ]);
  await expectListPageQuiet(page, watch);
});

test("C12 (review): Tab and Shift+Tab leave the description of a new work item, but put an item of its list in and out", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Behind the form" });
  const watch = await openIssueDetail(page, seed, issue);
  await page.getByRole("button", { name: "Copy link", exact: true }).focus();
  await page.keyboard.press("c");
  const form = newIssueDialog(page);
  const editor = editable(form);
  await editor.click();
  await page.keyboard.type("Text");
  // Safari on a Mac goes through all controls with Option held
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const leaves = async (key: string) => {
    await page.keyboard.press(key);
    await expect(editor).not.toBeFocused();
    expect(await form.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  };
  await leaves(tab);
  await page.keyboard.press(`Shift+${tab}`);
  await expect(editor).toBeFocused();
  await leaves(`Shift+${tab}`);
  await page.keyboard.press(tab);
  await expect(editor).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await page.keyboard.press("Tab");
  await expect(editor.locator("li li")).toHaveText("two");
  // one press too many
  await page.keyboard.press("Tab");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(editor.locator("li")).toHaveText(["one", "two"]);
  await expect(editor).toBeFocused();
  await expectListPageQuiet(page, watch);
});

test("C12 (review): named bubble formatting preserves text color while clearing its background", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Bubble colors",
    description_html: "<p>Selected words</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  const bold = page.locator(".tippy-box").getByRole("button", { name: "Bold", exact: true });
  await expect(bold).toBeVisible();
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await page.getByRole("button", { name: "Text color: Pink", exact: true }).click();
  await page.getByRole("button", { name: "Background color: Green", exact: true }).click();
  await expect(editor.locator("[data-text-color='pink']")).toBeVisible();
  await expect(editor.locator("[data-background-color='green']")).toBeVisible();
  const colorTrigger = page.getByRole("button", { name: "Color", exact: true });
  const colors = page.getByRole("dialog").filter({ hasText: "Text colors" });
  // A swatch must keep its anchor visible throughout the command, not hide it and
  // reopen later at the editor's debounced update (which sends the panel to 0,0).
  expect(await colorTrigger.isVisible()).toBe(true);
  await expect
    .poll(async () => {
      const trigger = await colorTrigger.boundingBox();
      const panel = await colors.boundingBox();
      return !!trigger && !!panel && Math.abs(panel.x - trigger.x) < 16 && panel.y >= trigger.y;
    })
    .toBe(true);
  expect(
    (
      await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () =>
        page.getByRole("button", { name: "Clear background color", exact: true }).click()
      )
    ).status()
  ).toBe(200);
  await expect(editor.locator("[data-text-color='pink']")).toBeVisible();
  await expect(editor.locator("[data-background-color='green']")).toHaveCount(0);
  await expect(editor.locator("strong")).toHaveText("Selected words");
  const saved = await storedRows(db, "issues", { id: issue.id }, "description_html");
  expect(saved[0]?.description_html).toContain('data-text-color="pink"');
  expect(saved[0]?.description_html).not.toContain('data-background-color="green"');
  await page.keyboard.press("Escape");
  await transitionsEnded(page.locator("body"));
  await expectListPageQuiet(page, watch);
});

test("C12 (review): named alignment and link controls preserve selection, keyboard focus and saved content", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Named link controls",
    description_html: "<p>Link words</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  const path = `/api/v0/issues/${issue.id}`;
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  const center = page.locator(".tippy-box").getByRole("button", { name: "Center align", exact: true });
  await expect(center).toBeVisible();
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await center.focus();
  await page.keyboard.press(tab);
  await page.keyboard.press(`Shift+${tab}`);
  await expect(center).toBeFocused();
  await expect(center).toHaveCSS("outline-style", /^(auto|solid)$/);
  expect((await answerTo(page, "PATCH", path, () => page.keyboard.press("Enter"))).status()).toBe(200);
  await expect(editor.locator("p")).toHaveCSS("text-align", "center");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const url = page.getByRole("textbox", { name: "Link URL", exact: true });
  await expect(url).toBeFocused();
  await url.fill("https://example.com/selected");
  expect((await answerTo(page, "PATCH", path, () => page.keyboard.press("Enter"))).status()).toBe(200);
  await expect(editor.locator('a[href="https://example.com/selected"]')).toHaveText("Link words");
  await page.reload();
  await expect(editor.locator("p")).toHaveCSS("text-align", "center");
  await expect(editor.locator('a[href="https://example.com/selected"]')).toHaveText("Link words");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await expect(url).toHaveValue("https://example.com/selected");
  expect(
    (
      await answerTo(page, "PATCH", path, () => page.getByRole("button", { name: "Remove link", exact: true }).click())
    ).status()
  ).toBe(200);
  await expect(editor.locator("a")).toHaveCount(0);
  await expect(editor).toHaveText("Link words");
  await expectListPageQuiet(page, watch);
});

test("C12 (review): actual plain-text paste still converts bare URLs and emoji shortcodes", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Paste additions" });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.click();
  expect(
    (
      await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () =>
        editor.evaluate((element) => {
          const clipboardData = new DataTransfer();
          clipboardData.setData("text/plain", "Visit https://example.com and :smile:");
          const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
          // Firefox discards ClipboardEvent constructor data; substitute the data boundary explicitly.
          Object.defineProperty(paste, "clipboardData", { value: clipboardData });
          element.dispatchEvent(paste);
        })
      )
    ).status()
  ).toBe(200);
  await expect(editor.locator('a[href="https://example.com"]')).toBeVisible();
  await expect(editor.locator('[data-type="emoji"]')).toHaveText("😄");
  await page.reload();
  await expect(editor.locator('a[href="https://example.com"]')).toBeVisible();
  await expect(editor.locator('[data-type="emoji"]')).toHaveText("😄");
  await expectListPageQuiet(page, watch);
});

test("C12 (review): in a dialog, the mouse chooses from the lists of the text, where a button gets no focus too, and each Escape closes one of what is open", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { watch } = await openIssueList(page, seed);
  await page.getByRole("button", { name: "New work item", exact: true }).first().click();
  const dialog = newIssueDialog(page);
  const text = editable(dialog);
  const slash = page.locator("#slash-command");
  const emojis = page.locator("#emoji-item-1").locator("xpath=..");
  /** Presses a list where it has no row, which chooses nothing and leaves it open. */
  const pressBeside = async (list: Locator) => {
    await expect(list).toBeVisible();
    const { x, y } = (await list.boundingBox())!;
    await page.mouse.click(x + 3, y + 3);
    await expect(list).toBeVisible();
  };
  const choose = async () => {
    await text.fill("/head");
    await pressBeside(slash);
    await slash.getByText("Heading 1", { exact: true }).click();
    await expect(text).toBeFocused();
    await page.keyboard.type("Smile :smi");
    await pressBeside(emojis);
    await emojis.getByRole("button").nth(1).click();
    await expect(text.locator("h1")).toContainText("Smile");
    await expect(text.locator('[data-type="emoji"]')).toHaveCount(1);
    await text.fill("");
  };
  await choose();
  // In Safari a button that is pressed gets no focus, and what had it loses it.
  await page.evaluate(() =>
    window.addEventListener("mousedown", (event) => {
      if (event.defaultPrevented || !(event.target as Element).closest("button")) return;
      event.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
    })
  );
  await choose();

  await pasteInto(text, { "text/html": "<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>" });
  await text.getByText("Cell", { exact: true }).click();
  const handle = text.getByRole("button", { name: "Table row options", exact: true }).first();
  await page.keyboard.press("Alt+F10");
  for (let others = 0; others < 8 && !(await handle.evaluate((one) => one === document.activeElement)); others++)
    await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "Table row options", exact: true });
  await expect(menu.getByRole("button", { name: "Header row", exact: true })).toBeFocused();
  // The menu, open under it, hides it from a look by its role.
  const search = page.getByRole("combobox", { includeHidden: true });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(text).toBeFocused();
  await expect(text).toContainText("Cell");
  await expectListPageQuiet(page, watch);
});
