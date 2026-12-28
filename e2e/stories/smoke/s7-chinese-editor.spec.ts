import type { Locator, Page, TestInfo } from "@playwright/test";

import { createProject, type Api } from "../../fixtures/api";
import { imageHTML } from "../../fixtures/assert/storage";
import type { AuthTokens } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { chineseAdmin, expectChinese, wordsOf } from "../../fixtures/chinese";
import { dropFiles, pngFile } from "../../fixtures/content-files-page";
import { modalDialog, spellIn } from "../../fixtures/dialogs";
import { createIssue, updateIssue } from "../../fixtures/issues";
import { editable, editorImages } from "../../fixtures/locators/editor";
import { descriptionBox } from "../../fixtures/locators/issue-detail";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { filePixel, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

// S7, the pages in Chinese, its editor half (2026-12-27): what the editor of a work item's description says, its menus
// opened one by one, as an admin whose language is zh-CN sees it, and as the language changes under an open one. The
// document is not in the page's language: what is stored is the same.

/** A work item of a Chinese admin's whose description holds html, and its page, not yet opened. */
async function described(
  { api, signedInPage }: { api: Api; signedInPage: (tokens: AuthTokens) => Promise<Page> },
  info: TestInfo,
  html = "<p></p>"
) {
  const { admin, slug } = await chineseAdmin(api, info);
  const project = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  const issue = await createIssue(api, admin.access_token, project.id, { name: "Editor", description_html: html });
  const page = await signedInPage(admin);
  const container = descriptionBox(page, issue.id);
  const editor = editable(container);
  const open = async () => {
    await page.goto(`/${slug}/browse/WEB-${issue.sequence_id}`);
    await expect(editor).toBeVisible();
  };
  return { admin, issue, page, container, editor, open };
}

/** Selects the whole text of the block that shows text. */
const selectBlock = (editor: Locator, text: string) => editor.getByText(text, { exact: true }).click({ clickCount: 3 });

const HEADINGS = ["一级标题", "二级标题", "三级标题", "四级标题", "五级标题", "六级标题"];
const COLORS = ["灰色", "桃色", "粉色", "橙色", "绿色", "浅蓝色", "深蓝色", "紫色"];

test("S7 (page): one whose language is Chinese reads the slash menu in it, finds its commands by Chinese words, spelled with an input method, and by the English ones, and reads the menus of the tables", async ({
  api,
  signedInPage,
}, info) => {
  const { page, container, editor, open } = await described({ api, signedInPage }, info);
  const watch = await watchPage(page);
  await open();
  await expect(container.getByRole("button", { name: "继续输入", exact: true })).toHaveCount(1);
  await expect(editor.locator("[data-placeholder]")).toHaveAttribute("data-placeholder", "点击添加描述");
  await editor.click();
  await expect(editor.locator("[data-placeholder]")).toHaveAttribute("data-placeholder", "按'/'使用命令");

  const slash = page.locator("#slash-command");
  const commands = slash.getByRole("button");
  await page.keyboard.type("/");
  await expect(commands).toHaveText([
    "正文",
    ...HEADINGS,
    "有序列表",
    "无序列表",
    "待办列表",
    "表格",
    "引用",
    "代码",
    "图片",
    "标注",
    "分割线",
    "表情",
    "默认",
    ...COLORS,
    "默认背景",
    ...COLORS,
  ]);
  await expect(slash.getByRole("heading")).toHaveText(["文字颜色", "背景颜色"]);
  await expectChinese(slash);
  // the spelling finds nothing; the word picked for it finds the headings
  const pick = await spellIn(editor, "biaoti");
  await expect(slash).toHaveCount(0);
  await pick("标题");
  await expect(commands).toHaveText(HEADINGS);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(editor.locator("h2")).toHaveAttribute("data-placeholder", "二级标题");
  await page.keyboard.type("/颜色");
  await expect(commands).toHaveCount(18);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("/table");
  await expect(commands).toHaveText(["表格"]);
  await page.keyboard.press("Enter");

  // The table the caret is in: its handles, their menus, and its buttons for more.
  const table = editor.locator("table");
  await expect(table.getByRole("button", { name: /^插入/ })).toHaveCount(2);
  await expect(table.getByRole("button", { name: "插入行", exact: true })).toHaveAttribute("title", "插入行");
  await expect(table.getByRole("button", { name: "插入列", exact: true })).toHaveAttribute("title", "插入列");
  const readMenu = async (kind: string, first: string, inserts: string[]) => {
    await editor.getByRole("button", { name: kind, exact: true }).first().click();
    const menu = page.getByRole("dialog", { name: kind, exact: true });
    await expect(menu).toBeVisible();
    expect(await wordsOf(menu)).toEqual([
      kind,
      first,
      "颜色",
      "背景颜色",
      ...COLORS,
      "不设置背景颜色",
      ...inserts,
      "复制一份",
      "清空内容",
      "删除",
    ]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  };
  await readMenu("表格行选项", "表头行", ["在上方插入", "在下方插入"]);
  await readMenu("表格列选项", "表头列", ["在左侧插入", "在右侧插入"]);
  expect([watch.apiFailures, watch.pageErrors]).toEqual([[], []]);
  await expectQuietConsole(page, watch, { errors: [] });
});

test("S7 (page): one whose language is Chinese reads in it the menu of a selection, a link's forms, a block's menu, a code block, a task and a callout with its pickers", async ({
  api,
  signedInPage,
}, info) => {
  const { page, container, editor, open } = await described(
    { api, signedInPage },
    info,
    '<p>一段文字</p><p>看<a href="https://example.com/">链接在这</a></p><pre><code>代码块</code></pre>' +
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>买菜</p></li></ul>' +
      '<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>提醒</p></div>'
  );
  const watch = await watchPage(page);
  await open();

  const bubble = page.locator("[data-tippy-root]");
  await test.step("The menu of a selection: what the block is, its link, its colours, its marks and its alignment", async () => {
    await selectBlock(editor, "一段文字");
    await expect(bubble).toBeVisible();
    expect(await wordsOf(bubble)).toEqual([
      "正文",
      "链接",
      "颜色",
      "加粗",
      "斜体",
      "下划线",
      "删除线",
      "左对齐",
      "居中对齐",
      "右对齐",
    ]);
    const floating = page.locator("[data-floating-ui-portal]");
    await bubble.getByRole("button", { name: "正文", exact: true }).click();
    await expect(floating.getByRole("button")).toHaveText([
      "正文",
      ...HEADINGS,
      "无序列表",
      "有序列表",
      "待办列表",
      "引用",
      "代码",
    ]);
    await expectChinese(floating);
    await bubble.getByRole("button", { name: "正文", exact: true }).click({ force: true });
    await expect(floating.getByRole("button")).toHaveCount(0);
    await bubble.getByRole("button", { name: "颜色", exact: true }).click();
    expect(await wordsOf(floating)).toEqual([
      "文字颜色",
      ...COLORS.map((color) => `文字颜色：${color}`),
      "清除文字颜色",
      "背景颜色",
      ...COLORS.map((color) => `背景颜色：${color}`),
      "清除背景颜色",
    ]);
    await bubble.getByRole("button", { name: "颜色", exact: true }).click({ force: true });
    await expect(floating.getByRole("button")).toHaveCount(0);
    await bubble.getByRole("button", { name: "链接", exact: true }).click();
    const address = floating.getByRole("textbox", { name: "链接地址", exact: true });
    await expect(address).toHaveAttribute("placeholder", "输入或粘贴链接");
    await address.fill("ftp://x");
    await floating.getByRole("button", { name: "添加链接", exact: true }).click();
    await expect(floating.getByText("请输入有效的链接地址", { exact: true })).toBeVisible();
    await expectChinese(floating);
  });
  await test.step("The bubble goes with its selection", async () => {
    await page.keyboard.press("Escape");
    await editor.getByText("提醒", { exact: true }).click();
    await expect(bubble).toHaveCount(0);
  });

  await test.step("A link under the pointer: its address, then its form", async () => {
    await editor.getByRole("link", { name: "链接在这", exact: true }).hover();
    const preview = container.getByText("https://example.com/", { exact: true });
    await expect(preview).toBeVisible();
    await preview.locator("..").getByRole("button").nth(1).click();
    const form = container.locator("fieldset");
    await expect(form.getByPlaceholder("输入或粘贴链接地址", { exact: true })).toHaveValue("https://example.com/");
    await expect(form.getByPlaceholder("输入要显示的文字", { exact: true })).toHaveValue("链接在这");
    await form.getByPlaceholder("输入或粘贴链接地址", { exact: true }).fill("ftp://x");
    await page.keyboard.press("Enter");
    await expect(form.getByText("请输入有效的链接地址", { exact: true })).toBeVisible();
    expect(await wordsOf(form)).toEqual([
      "链接地址",
      "输入或粘贴链接地址",
      "请输入有效的链接地址",
      "显示文字",
      "输入要显示的文字",
      "移除链接",
    ]);
    await page.mouse.move(0, 0);
    await editor.getByText("提醒", { exact: true }).click();
    await expect(form).toHaveCount(0);
  });

  await test.step("A block's menu, from its handle", async () => {
    await editor.getByText("一段文字", { exact: true }).hover();
    await container.getByRole("button", { name: "内容块操作", exact: true }).click();
    const block = page.getByRole("group", { name: "内容块操作", exact: true });
    await expect(block.getByRole("button")).toHaveText(["删除", "复制一份"]);
    await page.keyboard.press("Escape");
    await expect(block).toHaveCount(0);
  });

  await test.step("A code block, a task and a callout with the pickers of its colour and its icon", async () => {
    await editor.getByText("代码块", { exact: true }).hover();
    await editor.getByRole("button", { name: "复制代码", exact: true }).hover();
    await expect(page.getByRole("tooltip")).toHaveText("复制代码");
    await expect(editor.getByRole("checkbox", { name: "待办：买菜", exact: true })).toBeVisible();
    const callout = editor.locator(".editor-callout-component");
    await callout.hover();
    await callout.getByRole("button", { name: "颜色", exact: true }).click();
    await expect(callout.locator("section").getByRole("button")).toHaveCount(COLORS.length + 1);
    await callout.getByRole("button", { name: "颜色", exact: true }).click();
    await callout.getByRole("button", { name: "标注图标", exact: true }).click();
    await expect(page.getByRole("tab")).toHaveText(["表情", "图标"]);
    await expect(page.getByText("笑脸与情绪", { exact: true }).first()).toBeVisible();
    const tone = page.getByRole("button", { name: /^更换肤色/ });
    await expect(tone).toHaveAccessibleName("更换肤色（浅肤色）");
    await tone.click();
    await expect(tone).toHaveAccessibleName("更换肤色（中浅肤色）");
  });
  await test.step("An emoji is named in Chinese, and found by that name and by its English one", async () => {
    const search = page.getByRole("searchbox", { name: "搜索", exact: true });
    const rocket = page.getByRole("gridcell", { name: "火箭", exact: true });
    await search.fill("火箭");
    await expect(rocket).toHaveText("🚀");
    await search.fill("rocket");
    await expect(rocket).toHaveText("🚀");
    await search.fill("");
    await page.getByRole("tab", { name: "图标", exact: true }).click();
    await expect(page.getByText("颜色会自动微调，保证看得清。", { exact: true })).toBeVisible();
    expect([watch.apiFailures, watch.pageErrors]).toEqual([[], []]);
  });
});

test("S7 (page): one whose language is Chinese reads in it what is suggested of the members and the emojis, and that nothing is", async ({
  api,
  signedInPage,
}, info) => {
  const { page, editor, open } = await described({ api, signedInPage }, info);
  const watch = await watchPage(page);
  await open();
  await editor.click();
  await page.keyboard.type("@");
  const member = page.locator('[id^="mention-item-"]');
  await expect(member.first()).toBeVisible();
  const members = member.first().locator("xpath=ancestor::*[@role='presentation'][1]");
  await expect(members.getByRole("heading", { level: 6 })).toHaveText(["成员"]);
  await page.keyboard.type("没有这个人");
  await expect(page.getByText("未找到匹配项", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(":smi");
  await expect(page.locator("#emoji-item-0")).toBeVisible();
  await page.keyboard.type("zzzz");
  await expect(page.getByText("未找到表情", { exact: true })).toBeVisible();
  expect([watch.apiFailures, watch.pageErrors]).toEqual([[], []]);
});

test("S7 (page): one whose language is Chinese reads in it an image's tools, its alignments and its viewer, and why a file is refused", async ({
  api,
  signedInPage,
}, info) => {
  const { admin, issue, page, container, editor, open } = await described({ api, signedInPage }, info);
  const image = await storedFile(
    api,
    admin.access_token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id: issue.id },
    filePixel,
    "image/png",
    "pixel.png"
  );
  await updateIssue(api, admin.access_token, issue.id, { description_html: imageHTML(image.id) });
  const watch = await watchPage(page);
  await open();
  await editorImages(editor).hover();
  await expect(editor.getByRole("button", { name: "下载图片", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "图片对齐", exact: true }).click();
  await expect(editor.getByRole("button", { name: /对齐$/ })).toHaveCount(4);
  await Promise.all(
    ["左对齐", "居中对齐", "右对齐"].map((name) =>
      expect(editor.getByRole("button", { name, exact: true })).toBeVisible()
    )
  );
  await editor.getByRole("button", { name: "全屏查看图片", exact: true }).click();
  const viewer = page.getByRole("dialog", { name: "全屏查看图片", exact: true });
  await Promise.all(
    ["关闭图片查看器", "放大", "缩小"].map((name) =>
      expect(viewer.getByRole("button", { name, exact: true })).toBeVisible()
    )
  );
  await expectChinese(viewer);
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  // a file of no bytes is refused
  await dropFiles(editor, [pngFile("empty.png", Buffer.alloc(0))]);
  await expect(container.getByRole("alert")).toHaveText("图片为空或超过当前文件大小限制。");
  expect([watch.apiFailures, watch.pageErrors]).toEqual([[], []]);
});

test("S7 (page): the language changed under an open editor changes what it says, there and back, and keeps the caret, the text not sent and what can be undone", async ({
  api,
  signedInPage,
}, info) => {
  const { page, container, editor, open } = await described(
    { api, signedInPage },
    info,
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Milk</p></li></ul><h2></h2>'
  );
  const watch = await watchPage(page);
  await open();
  // The heading says what it is while the caret is in it.
  await editor.locator("h2").click();
  await expect(editor.locator("h2")).toHaveAttribute("data-placeholder", "二级标题");
  const comment = page.getByRole("textbox", { name: "新评论", exact: true });
  await comment.click();
  await page.keyboard.type("AC");
  await page.keyboard.press("ArrowLeft");
  // The browser tells the editor that the caret has moved a moment later: only then may the focus leave.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const field = await comment.elementHandle();

  await openCommands(page);
  await selectCommand(page, /语言/);
  await selectCommand(page, /English/);
  await expect(page.getByRole("textbox", { name: "New comment", exact: true })).toBeVisible();
  await expect(editor.locator("h2")).toHaveAttribute("data-placeholder", "Heading 2");
  await expect(editor.getByRole("checkbox", { name: "Task item checkbox for Milk", exact: true })).toBeVisible();
  await expect(container.getByRole("button", { name: "Block actions", exact: true })).toHaveCount(1);
  // the same field, the caret between the letters typed
  await expect(modalDialog(page)).toHaveCount(0);
  const english = page.getByRole("textbox", { name: "New comment", exact: true });
  expect(await english.evaluate((element, before) => element === before, field)).toBe(true);
  await expect(english).toHaveText("AC");
  await english.focus();
  await page.keyboard.type("B");
  await expect(english).toHaveText("ABC");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(english).toHaveText("AC");

  await openCommands(page);
  await selectCommand(page, /language/i);
  await selectCommand(page, /简体中文/);
  await expect(editor.locator("h2")).toHaveAttribute("data-placeholder", "二级标题");
  await expect(editor.getByRole("checkbox", { name: "待办：Milk", exact: true })).toBeVisible();
  await expect(comment).toHaveText("AC");
  expect([watch.apiFailures, watch.pageErrors]).toEqual([[], []]);
});
