/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { convertHTMLToMarkdown } from "@nerve/utils";
import { getEditorRefHelpers } from "@/helpers/editor-ref";
import { useEditor } from "@/hooks/use-editor";
import { ADA, bare, createEditor, destroyEditors, getEditorMetaData, pasteText } from "./editor-test-fixture";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

it.each([
  {
    name: "literal Markdown punctuation",
    html: "<p>*literal* [label](https://example.com) &lt;not html&gt;</p>",
  },
  {
    name: "nested inline marks",
    html: "<p><em>Italic <code>keep()</code></em> <u><strong>underlined bold</strong></u></p>",
  },
])("copies $name without losing or reinterpreting text", async ({ html }) => {
  const original = await createEditor({ content: html });
  const markdown = getEditorRefHelpers({ editor: original, getEditorMetaData }).getMarkDown();
  const pasted = await createEditor();
  pasteText(pasted, markdown);
  // Markdown ends in a block newline; the inline paste parser preserves it as trailing whitespace.
  expect(pasted.getText().trimEnd()).toBe(original.getText());
  if (html.includes("<code>")) {
    expect(pasted.view.dom.querySelector("em code")?.textContent).toBe("keep()");
    expect(pasted.view.dom.querySelector("strong")?.textContent).toBe("underlined bold");
  } else {
    expect(pasted.view.dom.querySelector("em")).toBeNull();
  }
});

it("copies code in a link, and in other marks, as Markdown that pastes back as it was", async () => {
  const html =
    '<p>see <a href="https://x.test/a"><code>foo()</code></a>, <a href="https://x.test/b">the <code>bar()</code> page</a>, ' +
    "<s><code>old_api()</code></s>, <strong><code>make</code> it</strong></p>";
  const original = await createEditor({ content: html });
  const markdown = getEditorRefHelpers({ editor: original, getEditorMetaData }).getMarkDown();
  const pasted = await createEditor();
  pasteText(pasted, markdown.trimEnd());
  expect(bare(pasted.getHTML())).toBe(html);
});

it("preserves nested code and bold text when exporting DOM marks", () => {
  const markdown = convertHTMLToMarkdown({
    description_html: "<p><em>Italic <code>keep()</code></em> <u><strong>underlined bold</strong></u></p>",
    metaData: getEditorMetaData(),
  });
  expect(markdown).toContain("`keep()`");
  expect(markdown).toContain("**underlined bold**");
});

it("exports custom references as Markdown nodes without interpreting their labels", async () => {
  const markdown = convertHTMLToMarkdown({
    description_html:
      '<p><mention-component entity_name="user_mention" entity_identifier="user-ada"></mention-component></p>',
    metaData: {
      file_assets: [],
      user_mentions: [{ id: "user-ada", display_name: "*Ada* [team]", url: "https://example.com/ada" }],
    },
  });
  const pasted = await createEditor();
  pasteText(pasted, markdown);
  expect(pasted.view.dom.querySelector("a")?.textContent).toBe("@*Ada* [team]");
  expect(pasted.view.dom.querySelector("em")).toBeNull();
});

const PROFILE = "https://nerve.test/acme/profile/user-ada";
const mentioned = (text: string, as: string) => text.replaceAll("@", as);
const ELSEWHERE = '<a href="https://x.test/a">link</a>';
it.each([
  "<p>@</p>",
  "<p>hi @</p>",
  "<p>@ hi</p>",
  "<p>hi @ all</p>",
  "<p>hi @, all (@)</p>",
  "<p>你好@，在吗</p>",
  "<p>@@ and @ @</p>",
  "<p>hi @<br>@ there</p>",
  "<h2>hi @</h2>",
  "<blockquote><p>hi @</p></blockquote>",
  "<p>hi <strong>all</strong> @</p>",
  "<p><strong>all</strong>@<strong>all</strong></p>",
  "<p><strong>hi @</strong> all</p>",
  "<p><strong>hi @</strong>all</p>",
  "<p>all<em>@ hi</em></p>",
  "<p><s>hi @</s> all</p>",
  `<p>${ELSEWHERE} @</p>`,
  `<p>${ELSEWHERE}@${ELSEWHERE} @ ${ELSEWHERE}</p>`,
  "<p>run <code>it</code> @</p>",
  "<ul><li><p>hi @</p><ul><li><p>@ hi</p></li></ul></li><li><p>@</p></li></ul>",
  "<ol><li><p>hi @</p></li><li><p>@ hi</p></li></ol>",
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>hi @</p></li><li data-type="taskItem" data-checked="true"><p>@ hi</p></li></ul>',
  "<table><tbody><tr><th><p>hi @</p></th><th><p>@ hi</p></th></tr><tr><td><p>hi @</p></td><td><p>@</p></td></tr></tbody></table>",
])("copies a mention as a link to the person, with the space around it as it was: %s", async (html) => {
  const mention = `<mention-component entity_name="user_mention" entity_identifier="${ADA.id}"></mention-component>`;
  const markdown = convertHTMLToMarkdown({
    description_html: (await createEditor({ content: mentioned(html, mention) })).getHTML(),
    metaData: { file_assets: [], user_mentions: [{ ...ADA, url: PROFILE }] },
  });
  const pasted = await createEditor();
  pasteText(pasted, markdown);
  const expected = await createEditor({ content: mentioned(html, `<a href="${PROFILE}">@Ada</a>`) });
  expect(bare(pasted.getHTML())).toBe(bare(expected.getHTML()));
});

it("copies an image with its link", async () => {
  const editor = await createEditor({
    content: '<a href="https://x.test/a"><image-component src="asset-1"></image-component></a>',
  });
  expect(getEditorRefHelpers({ editor, getEditorMetaData }).getMarkDown()).toBe(
    "[![diagram.png](https://files.example/asset-1)](https://x.test/a)\n"
  );
});

it.each([
  { image: '<image-component src="unread"></image-component>', text: "<https://x.test/a>" },
  { image: "<image-component></image-component>", text: "<https://x.test/a>" },
  { image: '<image-component src="unread" alt="The plan"></image-component>', text: "[The plan](https://x.test/a)" },
])("copies the link of an image that nothing is known of with a text of its own: $image", ({ image, text }) => {
  const description_html = `<p>a</p><a href="https://x.test/a">${image}</a>`;
  expect(convertHTMLToMarkdown({ description_html, metaData: getEditorMetaData() })).toBe(`a\n\n${text}\n`);
});

it("copies a mention within a link as the name alone", () => {
  const markdown = convertHTMLToMarkdown({
    description_html: `<p>see <a href="https://x.test/a">what <mention-component entity_name="user_mention" entity_identifier="${ADA.id}"></mention-component> says</a></p>`,
    metaData: getEditorMetaData(),
  });
  expect(markdown).toBe("see [what @Ada says](https://x.test/a)\n");
});

it.each([false, true])("copies a task with checked=%s without adding an empty paragraph", async (checked) => {
  const original = await createEditor({
    content: `<ul data-type="taskList"><li data-type="taskItem" data-checked="${checked}"><p>Keep task</p></li></ul>`,
  });
  expect(original.view.dom.querySelectorAll("li p")).toHaveLength(1);
  const markdown = getEditorRefHelpers({ editor: original, getEditorMetaData }).getMarkDown();
  const pasted = await createEditor();
  pasteText(pasted, markdown);
  expect(Array.from(pasted.view.dom.querySelectorAll("li p"), (node) => node.textContent)).toEqual(["Keep task"]);
  expect(pasted.view.dom.querySelector("li")?.getAttribute("data-checked")).toBe(String(checked));
});

it("the consumer hook parses pasted Markdown once and still accepts intentional formatting", async () => {
  const current: { editor: Editor | null } = { editor: null };
  const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
  function Host() {
    const editor = useEditor({
      editable: true,
      disabledExtensions: ["image"],
      enableHistory: true,
      initialValue: "",
      label: "Text",
      getEditorMetaData,
      mentionHandler,
    });
    current.editor = editor;
    return createElement(EditorContent, { editor });
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(Host)));
    await vi.waitFor(() => expect(current.editor).not.toBeNull());
    const editor = current.editor!;
    const paste = (text: string) => pasteText(editor, text);
    await act(async () => paste("\\*literal\\* \\*\\*bold\\*\\* \\~\\~strike\\~\\~ \\`code\\`"));
    expect(editor.getText()).toBe("*literal* **bold** ~~strike~~ `code`");
    expect(editor.view.dom.querySelector("em,strong,s,code")).toBeNull();
    await act(async () => editor.commands.clearContent());
    await act(async () => paste("**Bold** and _italic_ and ~~strike~~ and `code`"));
    expect(editor.view.dom.querySelector("strong")?.textContent).toBe("Bold");
    expect(editor.view.dom.querySelector("em")?.textContent).toBe("italic");
    expect(editor.view.dom.querySelector("s")?.textContent).toBe("strike");
    expect(editor.view.dom.querySelector("code")?.textContent).toBe("code");
    await act(async () => editor.commands.clearContent());
    await act(async () => paste("Visit https://example.com and :smile:"));
    expect(editor.view.dom.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
    expect(editor.view.dom.querySelector('[data-type="emoji"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  "List<Foo> xs = new ArrayList<>(); use <T> here",
  "render <Button onClick={go}>Save</Button> in the page",
  'curl https://host/<project-id> "<token>"',
  "<div>first</div> <!-- note -->",
])("pastes the angle brackets of plain text as text: %s", async (text) => {
  const editor = await createEditor();
  pasteText(editor, text);
  expect(editor.getText()).toBe(text);
});

it("still pastes Markdown as formatting around text in angle brackets", async () => {
  const editor = await createEditor();
  pasteText(
    editor,
    "## Use <T>\n\n- **first** <a>\n- second\n\n```ts\nconst x: Map<K, V>;\n\nx.y();\n```\n\nSee https://example.com :smile:"
  );
  const dom = editor.view.dom;
  expect(dom.querySelector("h2")?.textContent).toBe("Use <T>");
  expect(Array.from(dom.querySelectorAll("li"), (item) => item.textContent)).toEqual(["first <a>", "second"]);
  expect(dom.querySelector("li strong")?.textContent).toBe("first");
  const code = editor.state.doc.children.find((node) => node.type.name === "codeBlock");
  expect([code?.attrs.language, code?.textContent]).toEqual(["ts", "const x: Map<K, V>;\n\nx.y();"]);
  expect(dom.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
  expect(dom.querySelector('[data-type="emoji"]')).not.toBeNull();
});

const EMOJI = '<span data-name="rocket" data-type="emoji">🚀</span>';
const LINK = '<a href="https://x.test/a">';
it.each([
  { from: "Markdown", text: "run `echo 🚀 a:b:c` now", html: "<p>run <code>echo 🚀 a:b:c</code> now</p>" },
  {
    from: "Markdown",
    text: "a 🚀\n\n```\nx = '🚀'\n:b:\n```",
    html: "<p>a 🚀</p><pre><code>x = '🚀'\n:b:</code></pre>",
  },
  { from: "Markdown", text: "[🚀](https://x.test/a) **⚠️ 🐕**", html: `<p>${LINK}🚀</a> <strong>⚠️ 🐕</strong></p>` },
  { from: "Markdown", text: "[:rocket: a](https://x.test/a) :rocket:", html: `<p>${LINK}${EMOJI} a</a> ${EMOJI}</p>` },
  ...[
    "<p>run <code>echo 🚀 a:b:c</code> now</p><pre><code>x = '🚀'\n:b:</code></pre>",
    `<p>${LINK}🚀</a> <strong>⚠️ 🐕</strong></p>`,
  ].map((html) => ({ from: "HTML", text: html, html })),
])("pastes emojis where they are in code, links and bold text, from $from: $text", async ({ from, text, html }) => {
  const editor = await createEditor();
  pasteText(editor, text, from === "HTML" ? "text/html" : "text/plain");
  expect(bare(editor.getHTML())).toBe(html);
});

it.each([
  { into: "a code block", content: "<pre><code>ab</code></pre>", html: "<pre><code>a🚀 :rocket:b</code></pre>" },
  { into: "inline code", content: "<p><code>ab</code></p>", html: "<p><code>a🚀 :rocket:b</code></p>" },
])("leaves what is pasted into $into as it is, emojis too", async ({ content, html }) => {
  const editor = await createEditor({ content });
  editor.commands.setTextSelection(2);
  pasteText(editor, "🚀 :rocket:");
  expect(bare(editor.getHTML())).toBe(html);
});

it.each([
  { text: "- a\n- [x] b\n- c", lists: ["UL a", "UL taskList b", "UL c"] },
  { text: "1. [x] a\n2. [ ] b", lists: ["UL taskList a b"] },
])("pastes the tasks and the plain items of $text as lists of their own, none empty", async ({ text, lists }) => {
  const editor = await createEditor();
  pasteText(editor, text);
  expect(
    Array.from(editor.view.dom.querySelectorAll<HTMLElement>("ul,ol"), ({ tagName, dataset, children }) =>
      [tagName, dataset.type, ...Array.from(children, (item) => item.textContent)].filter(Boolean).join(" ")
    )
  ).toEqual(lists);
});

it("keeps separate paragraphs and nested tasks while exporting a task list", async () => {
  const original = await createEditor({
    content:
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Parent</p><p>Second paragraph</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Child</p></li></ul></li></ul>',
  });
  const markdown = getEditorRefHelpers({ editor: original, getEditorMetaData }).getMarkDown();
  const pasted = await createEditor();
  pasteText(pasted, markdown);
  expect(Array.from(pasted.view.dom.querySelectorAll("p"), (node) => node.textContent)).toEqual([
    "Parent",
    "Second paragraph",
    "Child",
  ]);
  expect(Array.from(pasted.view.dom.querySelectorAll("li"), (node) => node.getAttribute("data-checked"))).toEqual([
    "true",
    "false",
  ]);
  expect(pasted.view.dom.querySelectorAll("li li")).toHaveLength(1);
});
