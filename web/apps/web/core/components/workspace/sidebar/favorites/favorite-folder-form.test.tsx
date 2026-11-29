// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { signedIn } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { acme, at, favoriteFolder, favoritesTab, listOf, loadFavorites } from "@/store/favorites/fake-favorites";
import { FavoriteFolderForm } from "./favorite-folder-form";

// A folder's name, made or changed in the sidebar's line (M7/P7 spec 2.3, R6; D41): the name trimmed; a blank one is
// refused under the field, and one of more than 255 characters, counted as nerve counts them (code points, not UTF-16
// units), neither sent; no check of the names taken (nerve's). Once sent, the field is out of use and stays, the focus
// on it (aria-disabled and read-only, never the native disabled, which takes the focus away): Enter sends nothing more;
// nerve's refusal of a name taken shows under it, the field kept and focused, another refusal in a toast; nerve's
// answer closes it and says so. Escape and a click outside cancel it while nothing is out; an Escape an input method
// takes (isComposing, or keyCode 229) is the method's, and cancels nothing. A rename to the same name
// sends nothing. As it closes, it tells its caller whether the focus goes back to what opened it: after Escape and
// nerve's answer, yes; after a click outside, which put the focus where it clicked, no (the callers' half is
// favorites-menu.test.tsx's). The store is a real favorites store over a fake nerve; the session is fake-tab.ts's; the
// text is its key.

const tab = vi.hoisted(() => ({ current: undefined as unknown as ReturnType<typeof favoritesTab> }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => tab.current.store }));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const later = favoriteFolder("Later", { id: "f-later" });
const onClose = vi.fn();
let host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  signedIn();
  toasts.length = 0;
  onClose.mockReset();
  tab.current = favoritesTab();
  await loadFavorites(tab.current.nerve, tab.current.store, [later]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const shownFor = (folder?: typeof later) =>
  act(async () => root.render(<FavoriteFolderForm workspace={acme} folder={folder} onClose={onClose} />));
const field = () =>
  host.querySelector<HTMLInputElement>('input[aria-label="aria_labels.projects_sidebar.enter_folder_name"]')!;
async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = () =>
  act(async () => {
    field().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
/** Whether the field is refused, and the message that describes it. */
const refused = () => ({
  invalid: field().getAttribute("aria-invalid") === "true",
  message: (field().getAttribute("aria-describedby")?.split(/\s+/) ?? [])
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" "),
});
/** Presses Escape; ime, as an input method gives it (isComposing, or Safari's keyCode 229 ending the composition). */
const escape = (ime: KeyboardEventInit = {}) =>
  act(async () => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...ime })
    );
  });
/** How the field is in use: out of use (aria-disabled), read-only, natively disabled, and whether it has the focus. */
const inUse = () => ({
  outOfUse: field().getAttribute("aria-disabled") === "true",
  readOnly: field().readOnly,
  disabled: field().disabled,
  focused: document.activeElement === field(),
});
const clickOutside = () => act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
/** The requests sent since the list was read. */
const sent = () => tab.current.nerve.calls.slice(1);
const settle = () => act(async () => vi.advanceTimersByTimeAsync(10));

it("refuses a blank name, spaces alone, under the field, which takes the focus; nothing is sent", async () => {
  await shownFor();
  await type("   ");
  await submit();
  await settle();
  expect(refused()).toEqual({ invalid: true, message: "folder_name_cannot_be_empty" });
  expect(document.activeElement).toBe(field());
  expect(sent()).toEqual([]);
  expect(onClose).not.toHaveBeenCalled();
});

it("refuses a name of more than 255 characters under the field, nothing sent; 255 characters beyond UTF-16 are sent", async () => {
  await shownFor();
  await type("x".repeat(256));
  await submit();
  await settle();
  expect(refused()).toEqual({ invalid: true, message: "favorite_folder.name_too_long" });
  expect(sent()).toEqual([]);
  await type(`  ${"😀".repeat(255)}  `);
  await submit();
  await until(() => sent().length === 1, "the creation");
  expect(sent()[0]).toMatchObject({
    method: "POST",
    path: listOf(acme),
    body: { entity_type: "folder", name: "😀".repeat(255) },
  });
});

it("keeps the field, out of use, while nerve has not answered: Escape and a click outside cancel nothing; the answer closes it and says so", async () => {
  await shownFor();
  await type(" Soon ");
  await submit();
  await until(() => sent().length === 1, "the creation");
  expect(sent()[0]).toMatchObject({
    method: "POST",
    path: listOf(acme),
    body: { entity_type: "folder", name: "Soon" },
  });
  expect(inUse()).toEqual({ outOfUse: true, readOnly: true, disabled: false, focused: true });
  await escape();
  await clickOutside();
  expect(onClose).not.toHaveBeenCalled();
  expect(field()).not.toBeNull();
  const soon = favoriteFolder("Soon", { id: "f-soon", sequence: 75535 });
  await act(async () => sent()[0]!.answer(json(201, soon)));
  await settle();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(toasts).toEqual([{ type: "success", title: "success", message: "favorite_created_successfully" }]);
  expect(tab.current.store.lists.get(acme.id)).toEqual([later, soon]);
});

it("shows nerve's refusal of a name taken under the field, the field kept, in use and focused, no toast", async () => {
  await shownFor();
  await type("later");
  await submit();
  await until(() => sent().length === 1, "the creation");
  await act(async () => sent()[0]!.answer(problem(409, "navigation.favorite_folder_name_taken")));
  await settle();
  expect(refused()).toEqual({ invalid: true, message: "errors.navigation_favorite_folder_name_taken" });
  expect(inUse()).toEqual({ outOfUse: false, readOnly: false, disabled: false, focused: true });
  expect(document.activeElement).toBe(field());
  expect(onClose).not.toHaveBeenCalled();
  expect(toasts).toEqual([]);
});

it("says another refusal in a toast, the field kept and in use", async () => {
  await shownFor();
  await type("Soon");
  await submit();
  await until(() => sent().length === 1, "the creation");
  await act(async () => sent()[0]!.answer(problem(403, "forbidden")));
  await settle();
  expect(toasts.map(({ type: kind }) => kind)).toEqual(["error"]);
  expect(inUse()).toEqual({ outOfUse: false, readOnly: false, disabled: false, focused: true });
  expect(refused().invalid).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
});

it("is cancelled by Escape, and by a click outside, while nothing is out", async () => {
  await shownFor();
  await escape();
  expect(onClose).toHaveBeenCalledTimes(1);
  await clickOutside();
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(sent()).toEqual([]);
});

it("is not cancelled by an Escape an input method takes, while composing or Safari's ending it, the name kept; a plain one then cancels", async () => {
  await shownFor();
  await type("季度");
  await escape({ isComposing: true });
  await escape({ keyCode: 229 });
  expect([onClose.mock.calls, field().value]).toEqual([[], "季度"]);
  await escape();
  expect(onClose.mock.calls).toEqual([[true]]);
});

it("renames a folder to its name trimmed, the name alone sent; nerve's answer closes it and says so", async () => {
  await shownFor(later);
  expect(field().value).toBe("Later");
  await type("  Someday ");
  await submit();
  await until(() => sent().length === 1, "the rename");
  expect(sent()[0]).toMatchObject({ method: "PATCH", path: at(later), body: { name: "Someday" } });
  await act(async () => sent()[0]!.answer(json(200, { ...later, name: "Someday" })));
  await settle();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(toasts).toEqual([{ type: "success", title: "success", message: "favorite_updated_successfully" }]);
});

it("sends nothing and says nothing for a rename to the same name, and closes", async () => {
  await shownFor(later);
  await type(" Later ");
  await submit();
  await settle();
  expect(sent()).toEqual([]);
  expect(toasts).toEqual([]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("shows nerve's refusal of a rename to a name taken under the field", async () => {
  await shownFor(later);
  await type("Soon");
  await submit();
  await until(() => sent().length === 1, "the rename");
  await act(async () => sent()[0]!.answer(problem(409, "navigation.favorite_folder_name_taken")));
  await settle();
  expect(refused()).toEqual({ invalid: true, message: "errors.navigation_favorite_folder_name_taken" });
  expect(onClose).not.toHaveBeenCalled();
});

it("keeps the focus on the field while nerve has not answered, read-only; Enter then sends nothing more, then or after", async () => {
  await shownFor();
  await type("Soon");
  await submit();
  await until(() => sent().length === 1, "the creation");
  await submit();
  await settle();
  expect(sent()).toHaveLength(1);
  expect(inUse()).toEqual({ outOfUse: true, readOnly: true, disabled: false, focused: true });
  await act(async () => sent()[0]!.answer(json(201, favoriteFolder("Soon", { id: "f-soon" }))));
  await settle();
  expect(sent()).toHaveLength(1);
  expect(onClose.mock.calls).toEqual([[true]]);
});

it("tells its caller, as it closes, that the focus goes back to what opened it after Escape, not after a click outside", async () => {
  await shownFor();
  await escape();
  expect(onClose.mock.calls).toEqual([[true]]);
  await clickOutside();
  expect(onClose.mock.calls).toEqual([[true], [false]]);
});

it("tells its caller that the focus goes back once nerve made the folder, renamed one, or a rename changed nothing", async () => {
  await shownFor();
  await type("Soon");
  await submit();
  await until(() => sent().length === 1, "the creation");
  await act(async () => sent()[0]!.answer(json(201, favoriteFolder("Soon", { id: "f-soon" }))));
  await settle();
  expect(onClose.mock.calls).toEqual([[true]]);
  await act(async () => root.render(<></>));
  await shownFor(later);
  await type("Someday");
  await submit();
  await until(() => sent().length === 2, "the rename");
  await act(async () => sent()[1]!.answer(json(200, { ...later, name: "Someday" })));
  await settle();
  expect(onClose.mock.calls).toEqual([[true], [true]]);
  await act(async () => root.render(<></>));
  await shownFor(later);
  await type("Later");
  await submit();
  expect(onClose.mock.calls).toEqual([[true], [true], [true]]);
  expect(sent()).toHaveLength(2);
});
