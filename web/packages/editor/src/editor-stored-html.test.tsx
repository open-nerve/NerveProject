/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "@/hooks/use-editor";
import type { EditorRefApi } from "@/types";
import { getEditorMetaData } from "./editor-test-fixture";

// What the server stores is HTML, written by this editor or by an API client. Opening it must show that HTML and
// nothing else: it is never read as Markdown.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
const noExtensionsDisabled: never[] = [];
const onChange = vi.fn<(json: object, html: string, options?: { isMigrationUpdate?: boolean }) => void>();

let root: Root | undefined;
let editor: Editor | null = null;
const ref: { current: EditorRefApi | null } = { current: null };

function Host({ editable, initialValue, value }: { editable: boolean; initialValue: string; value: string | null }) {
  editor = useEditor({
    disabledExtensions: noExtensionsDisabled,
    editable,
    enableHistory: true,
    forwardedRef: ref,
    getEditorMetaData,
    id: "stored-html",
    initialValue,
    mentionHandler,
    onChange,
    value,
  });
  return <EditorContent editor={editor} />;
}

const render = async (props: { editable: boolean; initialValue: string; value: string | null }) => {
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
  document.body.replaceChildren();
});

// Every way the web app hands stored HTML to the editor.
const entries: Record<string, (editable: boolean, html: string) => Promise<void>> = {
  "the initial content": (editable, html) => render({ editable, initialValue: html, value: null }),
  "the synced value": async (editable, html) => {
    await render({ editable, initialValue: "<p></p>", value: null });
    await render({ editable, initialValue: "<p></p>", value: html });
  },
  setEditorValue: async (editable, html) => {
    await render({ editable, initialValue: "<p></p>", value: null });
    await act(async () => ref.current!.setEditorValue(html));
  },
};

// The classes and block ids the editor adds to bare HTML; everything else has to survive as it was stored.
const bare = (html: string) => html.replace(/ (?:class|data-id)="[^"]*"/g, "");

const BLANK_LINE_IN_CODE =
  "<p>before</p><pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y* and __z__</p>";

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
];

describe.each(Object.keys(entries))("stored HTML opened through %s", (entry) => {
  describe.each([true, false])("editable: %s", (editable) => {
    it.each(STORED)("keeps $name", async ({ html }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(html);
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
      expect(editor!.state.doc.content.content.map((node) => [node.type.name, node.textContent.trim()])).toEqual([
        ["paragraph", "a"],
        ["image", ""],
        ["imageComponent", ""],
        ["paragraph", "b"],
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
      expect(items.map((item) => [item.textContent?.trim(), item.dataset.checked])).toEqual([
        ["done", "true"],
        ["open", "false"],
      ]);
    });
  });
});

it("changes nothing but the block ids when a description with a blank line in its code is only opened", async () => {
  await render({ editable: true, initialValue: BLANK_LINE_IN_CODE, value: null });
  expect(onChange).toHaveBeenCalled();
  for (const [, html, options] of onChange.mock.calls) {
    expect(options).toEqual({ isMigrationUpdate: true });
    expect(html).toContain("data-id=");
    expect(bare(html)).toBe(BLANK_LINE_IN_CODE);
  }
});

it("reports no change when every block of an opened description already has its id", async () => {
  await render({
    editable: true,
    initialValue: '<p data-id="p">before</p><pre data-id="c"><code>a\n\nb</code></pre><p data-id="q">*after*</p>',
    value: null,
  });
  expect(editor!.getText()).toContain("*after*");
  expect(onChange).not.toHaveBeenCalled();
});
