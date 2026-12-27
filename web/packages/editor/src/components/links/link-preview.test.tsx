/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors } from "../../editor-test-fixture";
import { LinkPreview } from "./link-preview";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const write = vi.fn(async () => {});
const switched = vi.fn();
const closed = vi.fn();
const submitted = vi.fn((event: Event) => event.preventDefault());

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  destroyEditors();
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.clearAllMocks();
});

/** The card over the link of "see Link now", in a form of the page, as the work item's own is. */
async function mount(editable: boolean) {
  const editor = await createEditor({ content: '<p>see <a href="https://example.com">Link</a> now</p>', editable });
  const form = document.body.appendChild(document.createElement("form"));
  form.addEventListener("submit", submitted);
  root = createRoot(form);
  const viewProps = { editor, from: 5, to: 9, url: "https://example.com", text: "Link", closeLinkView: closed };
  await act(async () => root.render(<LinkPreview viewProps={viewProps} switchView={switched} />));
  return editor;
}
const names = () => [...document.querySelectorAll("form button")].map((button) => button.getAttribute("aria-label"));
const press = (name: string) =>
  act(async () => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click());

it("names what each of its buttons does to the link, which submits no form around it", async () => {
  const editor = await mount(true);
  expect(names()).toEqual(["Copy link", "Edit link", "Remove link"]);
  await press("Copy link");
  expect(write).toHaveBeenCalledExactlyOnceWith("https://example.com");
  expect(closed).toHaveBeenCalledOnce();
  await press("Edit link");
  expect(switched).toHaveBeenCalledExactlyOnceWith("LinkEditView");
  await press("Remove link");
  expect(editor.view.dom.querySelector("a")).toBeNull();
  expect(submitted).not.toHaveBeenCalled();
});

it("stays and says so when the browser lets the page copy nothing, until a copy goes through", async () => {
  await mount(true);
  write.mockRejectedValueOnce(new DOMException("Write permission denied.", "NotAllowedError"));
  await press("Copy link");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("The link could not be copied. Try again.");
  expect(closed).not.toHaveBeenCalled();
  await press("Copy link");
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(closed).toHaveBeenCalledOnce();
});

it("offers the copy alone of a link that may not be changed", async () => {
  await mount(false);
  expect(names()).toEqual(["Copy link"]);
});

it("says what a button does as the keyboard reaches it", async () => {
  await mount(true);
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Edit link"]')!.focus());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Edit link"));
});
