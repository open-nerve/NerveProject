/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "@/hooks/use-editor";
import type { EditorRefApi } from "@/types";
import { bare, createEditor, destroyEditors, getEditorMetaData } from "./editor-test-fixture";

// What the server stores is HTML, written by this editor or by an API client. Opening it must show that HTML and
// nothing else: it is never read as Markdown.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
const noExtensionsDisabled: never[] = [];
const onChange = vi.fn<(json: object, html: string, options?: { isMigrationUpdate?: boolean }) => void>();

let root: Root | undefined;
let editor: Editor | null = null;
const ref: { current: EditorRefApi | null } = { current: null };

type Props = { editable: boolean; initialValue: string };

function Host({ editable, initialValue }: Props) {
  editor = useEditor({
    disabledExtensions: noExtensionsDisabled,
    editable,
    enableHistory: true,
    forwardedRef: ref,
    getEditorMetaData,
    initialValue,
    mentionHandler,
    onChange,
  });
  return <EditorContent editor={editor} />;
}

const render = async (props: Props) => {
  root ??= createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<Host {...props} />));
  // the editor finishes setting up (its block ids) in its "create" event, one task later
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
};

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  editor = null;
  onChange.mockReset();
  destroyEditors();
  document.body.replaceChildren();
});

// Every way the web app hands stored HTML to the editor.
const entries: Record<string, (editable: boolean, html: string) => Promise<void>> = {
  "the initial content": (editable, html) => render({ editable, initialValue: html }),
  setEditorValue: async (editable, html) => {
    await render({ editable, initialValue: "<p></p>" });
    await act(async () => ref.current!.setEditorValue(html));
  },
};

const BLANK_LINE_IN_CODE =
  "<p>before</p><pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y* and __z__</p>";

// Everything in these has to survive as it was stored.
const STORED = [
  { name: "a blank line in a code block between paragraphs", html: BLANK_LINE_IN_CODE },
  {
    name: "a document that starts with such a code block",
    html: "<pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y*</p>",
  },
  {
    name: "two code blocks of several lines",
    html: "<pre><code>a\nb</code></pre><p>mid</p><pre><code>c\nd *x*\ne</code></pre><p>tail *y*</p>",
  },
  {
    name: "indented code after a blank line",
    html: "<h2>Steps</h2><pre><code>if (x) {\n\n    run();\n}</code></pre>",
  },
  {
    name: "a code block without a blank line",
    html: "<p>before</p><pre><code>a\nb *x*</code></pre><p>after *y*</p>",
  },
  {
    name: "code that reads as Markdown, ending in a new line",
    html: "<p>config</p><pre><code># title\n\n- item\n\n```\n&lt;T&gt;\n</code></pre>",
  },
  {
    name: "the consecutive spaces of a text",
    html: "<p>  a   b  </p><p><strong>x </strong> y</p><ul><li><p> c  d</p></li></ul>",
  },
  { name: "code in a link", html: '<p>see <a href="https://x.test/a"><code>foo()</code></a> now</p>' },
  ...["strong", "em", "s", "u"].map((mark) => ({
    name: `code in <${mark}>`,
    html: `<p>use <${mark}><code>old_api()</code></${mark}> now</p>`,
  })),
  { name: "a link that is code in part", html: '<p><a href="https://x.test/a">the <code>foo()</code> page</a></p>' },
  { name: "bold text that is code in part", html: "<p><strong>run <code>make</code> first</strong></p>" },
  {
    name: "code in a link and in marks within it",
    html: '<p><a href="https://x.test/a"><strong><s><code>foo()</code></s></strong></a> <em><u><code>x</code></u></em></p>',
  },
];

const HIGHLIGHTED_CODE = {
  html: '<p>before</p><pre><code><span class="hljs-a">a</span>\n<span>b</span>\n  <span>c</span></code></pre>',
  opened: "<p>before</p><pre><code>a\nb\n  c</code></pre>",
};

const MENTION = '<mention-component entity_identifier="user-ada" entity_name="user_mention"></mention-component>';

// The line breaks of an API client's HTML, and the spaces around them, mean what they mean to a browser: nothing at the
// edge of a line, one space inside it, and themselves in <pre>.
const LAID_OUT = [
  { name: "the lines of highlighted code", ...HIGHLIGHTED_CODE },
  {
    name: "a line break between two marks",
    html: "<p><strong>Status:</strong>\n<em>done</em></p>",
    opened: "<p><strong>Status:</strong> <em>done</em></p>",
  },
  {
    name: "a line break next to a space of its own",
    html: "<p><strong>Status: </strong>\n<em>done</em></p>",
    opened: "<p><strong>Status: </strong><em>done</em></p>",
  },
  { name: "a line break after <br>", html: "<p>a<br>\nb<br />\n  c</p>", opened: "<p>a<br>b<br>c</p>" },
  { name: "an indented paragraph", html: "<p>\n  one\n  two\n</p>", opened: "<p>one two</p>" },
  {
    name: "line breaks around a mention",
    html: `<p>\n  ${MENTION}\n  and\n  ${MENTION}\n</p>`,
    opened: `<p>${MENTION} and ${MENTION}</p>`,
  },
  {
    name: "an indented list and the texts of its items",
    html: "<p>a</p>\n\n<ul>\n    <li>\n        one\n        <ul>\n            <li>two</li>\n        </ul>\n    </li>\n\n    <li>three</li>\n</ul>\n",
    opened: "<p>a</p><ul><li><p>one</p><ul><li><p>two</p></li></ul></li><li><p>three</p></li></ul>",
  },
  { name: "text beside a block", html: "<div>a\n<div>b</div>\nc</div>", opened: "<p>a</p><p>b</p><p>c</p>" },
  {
    name: "inline code over two lines",
    html: "<p>run <code>make\n  lint</code>\nfirst</p>",
    opened: "<p>run <code>make lint</code> first</p>",
  },
  {
    name: "the spaces that a text without a block starts with",
    html: "  a <strong>b</strong>",
    opened: "<p>  a <strong>b</strong></p>",
  },
  {
    name: "a whole page",
    html: "<html>\n<head><title>t</title></head>\n<body class='page'>\n<p>a</p>\n<p>b</p>\n</body>\n</html>",
    opened: "<p>a</p><p>b</p>",
  },
  {
    name: "Windows line breaks",
    html: "<p>a</p>\r\n\r\n<p>b\r\nc</p>\r\n<pre><code>x\r\n\r\n  y</code></pre>\r\n",
    opened: "<p>a</p><p>b c</p><pre><code>x\n\n  y</code></pre>",
  },
];

// The server ends a word at each of these, as a browser does, and the editor has no node for them.
const BLOCKS_WITHOUT_A_NODE = [
  { html: "<details><summary>s</summary>body</details>", opened: "<p>s</p><p>body</p>" },
  {
    html: "<p>x</p><details>\n<summary>Log</summary>\nfailed\n</details>y",
    opened: "<p>x</p><p>Log</p><p>failed</p><p>y</p>",
  },
  { html: "<details><summary><h3>t</h3></summary><p>body</p></details>", opened: "<h3>t</h3><p>body</p>" },
  { html: "<dl><dt>a</dt><dt>b</dt><dd>c</dd></dl>", opened: "<p>a</p><p>b</p><p>c</p>" },
  { html: "a<center>b <em>c</em></center>d", opened: "<p>a</p><p>b <em>c</em></p><p>d</p>" },
  { html: "<nav><strong>a</strong></nav>b", opened: "<p><strong>a</strong></p><p>b</p>" },
  {
    html: "<table><caption>Cap</caption><tbody><tr><td><p>x</p></td></tr></tbody></table>",
    opened: "<table><tbody><tr><td><p>Cap</p></td></tr><tr><td><p>x</p></td></tr></tbody></table>",
  },
];

// A checkbox outside a task has no node here. Where it starts a line, the space after it only sets it off.
const CHECKBOXES = [
  { html: '<p>a<input type="checkbox"> b</p>', opened: "<p>a b</p>" },
  { html: `<p>${MENTION}<input type="checkbox"> b</p>`, opened: `<p>${MENTION} b</p>` },
  { html: '<p><input type="checkbox"> b <input type="checkbox"> c</p>', opened: "<p>b  c</p>" },
  { html: '<p>\n  <input type="checkbox">\n  b</p>', opened: "<p>b</p>" },
  { html: '<p>a<br><input type="checkbox"> b</p>', opened: "<p>a<br>b</p>" },
  { html: '<p><input type="checkbox">\u00a0b</p>', opened: "<p>&nbsp;b</p>" },
];

const cellStyle = / (?:colspan|rowspan|colwidth|background|style)="[^"]*"/g;

describe.each(Object.keys(entries))("stored HTML opened through %s", (entry) => {
  describe.each([true, false])("editable: %s", (editable) => {
    it.each(STORED)("keeps $name", async ({ html }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(html);
    });

    it.each(LAID_OUT)("reads $name as a browser would", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });

    it.each(BLOCKS_WITHOUT_A_NODE)("keeps the texts of $html apart", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML()).replace(cellStyle, "")).toBe(opened);
    });

    it.each(CHECKBOXES)("keeps the words around the checkbox of $html as they are", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });

    it("keeps an attribute that reads as a number or a boolean to the letter", async () => {
      await entries[entry](
        editable,
        '<p><a href="007">part</a> <mention-component entity_identifier="010" entity_name="user_mention"></mention-component></p>' +
          '<img src="007" alt="1.50" title="+5"><image-component src="0010" alt="true" title="00"></image-component>'
      );
      const { body } = new DOMParser().parseFromString(editor!.getHTML(), "text/html");
      const read = (selector: string, ...names: string[]) =>
        names.map((name) => body.querySelector(selector)!.getAttribute(name));
      expect(read("a", "href")).toEqual(["007"]);
      expect(read("mention-component", "entity_identifier")).toEqual(["010"]);
      expect(read("img", "src", "alt", "title")).toEqual(["007", "1.50", "+5"]);
      expect(read("image-component", "src", "alt", "title")).toEqual(["0010", "true", "00"]);
    });

    it("gives back exactly what the editor wrote, classes and block ids included", async () => {
      const html =
        '<h2 class="editor-heading-block" data-id="h">Build *once*</h2>' +
        '<pre class="" data-id="c"><code class="language-go">x := 1\n\n\tfmt.Println(x)\n\n// __init__</code></pre>' +
        '<p class="editor-paragraph-block" data-id="p">1. not a list</p>';
      await entries[entry](editable, html);
      expect(editor!.getHTML()).toBe(html);
    });

    it("reads the line breaks between an API client's blocks as layout, not as text or paragraphs", async () => {
      await entries[entry](
        editable,
        "<p>a</p>\n\n<p>*literal* and __literal__</p>\n<ul>\n    <li>\n        <p>one</p>\n    </li>\n\n    <li>two</li>\n</ul>\n"
      );
      expect(bare(editor!.getHTML())).toBe(
        "<p>a</p><p>*literal* and __literal__</p><ul><li><p>one</p></li><li><p>two</p></li></ul>"
      );
    });

    it("opens an API client's image paragraph as the image, with no empty paragraph above it", async () => {
      await entries[entry](
        editable,
        '<p>a</p>\n<p><img src="https://example.com/x.png"></p>\n<p>\n  <image-component src="asset-1"></image-component> b</p>'
      );
      expect(editor!.state.doc.content.content.map((node) => [node.type.name, node.textContent])).toEqual([
        ["paragraph", "a"],
        ["image", ""],
        ["imageComponent", ""],
        ["paragraph", " b"],
      ]);
    });

    it("keeps the state of an API client's GitHub-style task list", async () => {
      await entries[entry](
        editable,
        '<ul class="contains-task-list">\n' +
          '<li class="task-list-item"><input type="checkbox" checked=""> done</li>\n' +
          '<li class="task-list-item"><input type="checkbox"> open</li>\n</ul>'
      );
      const items = [...new DOMParser().parseFromString(editor!.getHTML(), "text/html").querySelectorAll("li")];
      expect(items.map((item) => [item.textContent, item.dataset.checked])).toEqual([
        ["done", "true"],
        ["open", "false"],
      ]);
    });
  });
});

it.each([
  { name: "a blank line in its code", html: BLANK_LINE_IN_CODE, opened: BLANK_LINE_IN_CODE },
  { name: "highlighted code", ...HIGHLIGHTED_CODE },
  ...["code in a link", "code in <s>"].map((name) => {
    const { html } = STORED.find((stored) => stored.name === name)!;
    return { name, html, opened: html };
  }),
])("changes nothing but the block ids when a description with $name is only opened", async ({ html, opened }) => {
  await render({ editable: true, initialValue: html });
  expect(onChange).toHaveBeenCalled();
  for (const [, saved, options] of onChange.mock.calls) {
    expect(options).toEqual({ isMigrationUpdate: true });
    expect(saved).toContain("data-id=");
    expect(bare(saved)).toBe(opened);
  }
});

it("reports no change when every block of an opened description already has its id", async () => {
  await render({
    editable: true,
    initialValue: '<p data-id="p">before</p><pre data-id="c"><code>a\n\nb</code></pre><p data-id="q">*after*</p>',
  });
  expect(editor!.getText()).toContain("*after*");
  expect(onChange).not.toHaveBeenCalled();
});

const typeText = (text: string) =>
  act(async () => {
    const { from, to } = editor!.state.selection;
    editor!.view.dispatch(editor!.state.tr.insertText(text, from, to));
  });

it("ends undo at a replaced document, and undoes what is typed after it", async () => {
  await render({ editable: true, initialValue: "<p>mine</p>" });
  expect(editor!.can().undo(), "block ids are no step of the user's").toBe(false);
  await act(async () => editor!.commands.setTextSelection(5));
  await typeText(" text");
  expect(editor!.can().undo()).toBe(true);
  // without ids, so the editor adds them to it
  await act(async () => ref.current!.setEditorValue("<p>theirs</p><p>more</p>"));
  expect(editor!.getHTML()).toMatch(/data-id=.*data-id=/);
  expect([editor!.can().undo(), editor!.can().redo()]).toEqual([false, false]);
  await act(async () => editor!.commands.undo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs</p><p>more</p>");

  await act(async () => editor!.commands.setTextSelection(7));
  await typeText("!");
  await act(async () => editor!.commands.undo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs</p><p>more</p>");
  expect([editor!.can().undo(), editor!.can().redo()]).toEqual([false, true]);
  await act(async () => editor!.commands.redo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs!</p><p>more</p>");
});

it.each([
  { name: "where it was", caret: 4, html: "<p>theirs</p><p>more</p>", expected: 4 },
  { name: "at the end of a shorter document", caret: 9, html: "<p>new</p>", expected: 4 },
  { name: "in the next text when a block starts there", caret: 7, html: "<p>four5</p><p>more</p>", expected: 8 },
])(
  "puts the caret $name when the document is replaced, and leaves the focus alone",
  async ({ caret, html, expected }) => {
    await render({ editable: true, initialValue: "<p>my own text</p>" });
    const outside = document.body.appendChild(document.createElement("input"));
    outside.focus();
    await act(async () => editor!.commands.setTextSelection(caret));
    await act(async () => {
      ref.current!.setEditorValue(html);
      // TipTap's focus command runs in a frame
      await new Promise(requestAnimationFrame);
    });
    expect([editor!.state.selection.from, editor!.state.selection.to]).toEqual([expected, expected]);
    expect(document.activeElement).toBe(outside);

    await act(async () => editor!.view.focus());
    await act(async () => ref.current!.setEditorValue(html));
    expect(editor!.view.hasFocus()).toBe(true);
  }
);

it("keeps the other plugins working through a replaced document", async () => {
  await render({ editable: true, initialValue: '<p data-id="a">mine</p>' });
  const { plugins } = editor!.state;
  await act(async () => ref.current!.setEditorValue('<p data-id="b">theirs</p><p data-id="c"></p>'));
  // the same plugins, not rebuilt: their views, such as a running image transfer, live on
  expect(editor!.state.plugins).toBe(plugins);
  await act(async () => editor!.commands.setTextSelection(9));
  expect(editor!.view.dom.querySelector("[data-placeholder]")).not.toBeNull();
  await act(async () => editor!.commands.splitBlock());
  const ids = editor!.state.doc.children.map((node) => node.attrs.id as string);
  expect(ids.slice(0, 2)).toEqual(["b", "c"]);
  expect(new Set(ids).size).toBe(3);
});

it("tells the host about replaced content only when asked to, and clears to an empty paragraph", async () => {
  await render({ editable: true, initialValue: '<p data-id="p">before</p>' });
  await act(async () => ref.current!.setEditorValue("<p>quiet</p>"));
  expect(editor!.getText()).toBe("quiet");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => ref.current!.setEditorValue("<p>told</p>", true));
  expect(onChange.mock.calls.map(([, html]) => bare(html))).toEqual(["<p>told</p>"]);
  await act(async () => ref.current!.clearEditor());
  expect(bare(editor!.getHTML())).toBe("<p></p>");
  expect(onChange).toHaveBeenCalledTimes(1);
});

it.each([
  { images: "on", disabledExtensions: [], paragraphs: ["a", "b"] },
  { images: "off", disabledExtensions: ["image" as const], paragraphs: ["a b"] },
])("keeps the words around an image apart with images $images", async ({ disabledExtensions, paragraphs }) => {
  const content = '<p>a\n<img src="https://example.com/x.png">\nb</p>';
  const opened = await createEditor({ content, disabledExtensions });
  expect([...opened.view.dom.querySelectorAll("p")].map((paragraph) => paragraph.textContent)).toEqual(paragraphs);
});
