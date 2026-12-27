/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors } from "../../editor-test-fixture";
import { LinkEditView } from "./link-edit-view";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const closed = vi.fn();

afterEach(async () => {
  await act(async () => root.unmount());
  destroyEditors();
  document.body.replaceChildren();
  closed.mockReset();
});

// The hover card's edit form over the only link of "see Link now".
const mount = async (): Promise<Editor> => {
  const editor = await createEditor({ content: '<p>see <a href="https://example.com">Link</a> now</p>' });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <LinkEditView
        viewProps={{ editor, from: 5, to: 9, url: "https://example.com", text: "Link", closeLinkView: closed }}
        switchView={() => {}}
      />
    )
  );
  return editor;
};

const field = (label: string) => {
  const id = [...document.querySelectorAll("label")].find((element) => element.textContent === label)!.htmlFor;
  return document.getElementById(id) as HTMLInputElement;
};
const fill = (label: string, value: string) =>
  act(async () => {
    const input = field(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () =>
    field("URL").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
  );

it("replaces the link's text with what was typed, not with what it would mean as markup", async () => {
  const editor = await mount();
  await fill("Text", "a & b <b>x</b> *c* `d`");
  await submit();
  expect(editor.getText()).toBe("see a & b <b>x</b> *c* `d` now");
  const linked = editor.state.doc.firstChild!.child(1);
  expect(linked.text).toBe("a & b <b>x</b> *c* `d`");
  expect(linked.marks.map((mark) => [mark.type.name, mark.attrs.href])).toEqual([["link", "https://example.com/"]]);
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each(["", "  "])("lets the text be emptied, and then saves the link's address as its text: %j", async (typed) => {
  const editor = await mount();
  await fill("Text", typed);
  expect(field("Text").value).toBe(typed);
  await fill("URL", " example.org/docs ");
  await submit();
  expect(editor.getText()).toBe("see example.org/docs now");
  expect(editor.view.dom.querySelector("a")?.outerHTML).toContain('href="https://example.org/docs"');
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each([
  ["localhost:3000", "https://localhost:3000/"],
  ["example.com:8080/x", "https://example.com:8080/x"],
  ["mailto:ada@example.com", "mailto:ada@example.com"],
])("stores %s as %s", async (typed, href) => {
  const editor = await mount();
  await fill("URL", typed);
  await submit();
  expect(editor.view.dom.querySelector("a")?.getAttribute("href")).toBe(href);
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each(["ftp://files.example.com/x", "https://example.com/%zz", "javascript:alert(1)", ""])(
  "says that it cannot link to %j, and keeps the link and the form",
  async (typed) => {
    const editor = await mount();
    await fill("URL", typed);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await submit();
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe("Please enter a valid URL");
    expect(field("URL").getAttribute("aria-invalid")).toBe("true");
    expect(field("URL").getAttribute("aria-describedby")).toBe(alert?.id);
    expect(editor.view.dom.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
    expect(closed).not.toHaveBeenCalled();

    await fill("URL", "https://example.org");
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(field("URL").hasAttribute("aria-invalid")).toBe(false);
    await submit();
    expect(editor.view.dom.querySelector("a")?.getAttribute("href")).toBe("https://example.org/");
    expect(closed).toHaveBeenCalledTimes(1);
  }
);
