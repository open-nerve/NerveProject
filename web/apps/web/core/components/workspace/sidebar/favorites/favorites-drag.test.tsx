// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import type {
  ElementDragPayload,
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { Input } from "@atlaskit/pragmatic-drag-and-drop/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Favorite } from "@nerve/api-client";
import { AppSidebar } from "@/app/(all)/[workspaceSlug]/(projects)/sidebar";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { signedIn } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { at, favoriteFolder, favoriteOfTarget } from "@/store/favorites/fake-favorites";
import {
  answerRead,
  buttonNamed,
  mount,
  newTab,
  press,
  settle,
  shownNames,
  sidebar,
  toggle,
  unmount,
} from "./fake-favorites-sidebar";

// Dragging the sidebar's favorites (M7/P7 spec 2.4, R4, R5): by a grip the pointer alone takes, a favorite's row lands
// above or below a row by its half, a folder's by its quarters, into a folder by its middle, and out of its folder on
// the section's header; a folder never into a folder, nor among a folder's favorites, and nothing on itself, those
// showing no drop point. A drop sends one PATCH of what changes, reckoned in its turn from the list nerve answered
// last, or nothing (the same place, into the folder it is in, out while at the top); nothing shows moved before nerve
// answers; a refusal is said. A row whose change is queued or out is not dragged again; a drag that is no favorite's
// lands on none. The sidebar's other parts and the targets' stores are fake-favorites-sidebar.tsx's; the favorites
// store, SWR and HTTP are real; pragmatic-dnd's registrations are caught and played as it plays them, the browser's
// drag transport and the rows' boxes (each 40 high, at 0) alone replaced.

type Drag = Parameters<typeof draggable>[0];
type Drop = Parameters<typeof dropTargetForElements>[0];
const registered = vi.hoisted(() => ({ drags: new Map<Element, unknown>(), drops: new Map<Element, unknown>() }));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (original) => ({
  ...(await original<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  draggable: (args: Drag) => {
    registered.drags.set(args.element, args);
    return () => registered.drags.delete(args.element);
  },
  dropTargetForElements: (args: Drop) => {
    registered.drops.set(args.element, args);
    return () => registered.drops.delete(args.element);
  },
}));
vi.mock("@/hooks/store/use-favorites", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-workspace", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/user", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-project", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-cycles", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-modules", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-views", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-app-theme", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/use-platform-os", () => import("./fake-favorites-sidebar"));
vi.mock("@/lib/auth/use-session", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/sidebar/sidebar-wrapper", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/sidebar-menu-items", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/projects-list", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/quick-actions", () => import("./fake-favorites-sidebar"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 40));
  signedIn();
  toasts.length = 0;
  newTab(15);
});
afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// acme's favorites as the sidebar shows them: A, B and C, projects; Later, a folder, holding the cycles X and Y; Done,
// a folder holding nothing.
const a = favoriteOfTarget("project", "p-a", "p-a", { name: "A", sequence: 30000 });
const b = favoriteOfTarget("project", "p-b", "p-b", { name: "B", sequence: 29000 });
const c = favoriteOfTarget("project", "p-c", "p-c", { name: "C", sequence: 20000 });
const later = favoriteFolder("Later", { sequence: 10000 });
const x = favoriteOfTarget("cycle", "c-x", "p-a", { name: "X", parent_id: later.id, sequence: 8000 });
const y = favoriteOfTarget("cycle", "c-y", "p-a", { name: "Y", parent_id: later.id, sequence: 6000 });
const done = favoriteFolder("Done", { sequence: 5000 });
const listed = [a, b, c, later, x, y, done];
const shownAtFirst = ["A", "B", "C", "Later", "X", "Y", "Done"];
const byName: Record<string, Favorite> = { A: a, B: b, C: c, Later: later, X: x, Y: y, Done: done };

/** Where the pointer is over a row 40 high: a favorite's halves, a folder's quarters and middle. */
const TOP = 5;
const UPPER = 10;
const MIDDLE = 20;
const LOWER = 30;
const BOTTOM = 35;
/** The section's header, which takes a favorite out of its folder. */
const HEADER = "the header";

/** Mounts the sidebar on acme's favorites, with the section and Later open. */
async function opened() {
  await mount(AppSidebar);
  await answerRead(0, listed);
  await press(toggle());
  await press(buttonNamed("Later"));
  expect(shownNames()).toEqual(shownAtFirst);
}
/** The requests sent since the list was read. */
const sent = () => sidebar.tab.nerve.calls.slice(1);

/** The element a favorite's drag and drop is on: its row, or a folder's line, by the name it shows; or the header. */
function elementOf(name: string): HTMLElement {
  const element = [...registered.drops.keys()].find((one) =>
    name === HEADER
      ? one.contains(toggle() ?? null)
      : one.querySelector("a[href], button[aria-expanded]:not([aria-haspopup])")?.textContent?.trim() === name
  );
  expect(element, `${name} takes a drop`).toBeDefined();
  return element as HTMLElement;
}
const input = (clientY: number) => ({ clientX: 50, clientY, pageX: 50, pageY: clientY }) as Input;

/** Takes the favorite of name by its grip, as pragmatic-dnd does at a drag's start; nothing when it may not start. */
async function grab(name: string): Promise<ElementDragPayload | undefined> {
  const element = elementOf(name);
  const drag = registered.drags.get(element) as Drag | undefined;
  expect(drag, `${name} is dragged`).toBeDefined();
  const dragHandle = drag!.dragHandle ?? null;
  expect(dragHandle !== null && element.contains(dragHandle), `${name} is dragged by a grip in it`).toBe(true);
  const feedback = { element, dragHandle, input: input(MIDDLE) };
  if (drag!.canDrag && !drag!.canDrag(feedback)) return undefined;
  const source = { element, dragHandle, data: drag!.getInitialData?.(feedback) ?? {} };
  const location = {
    initial: { input: input(MIDDLE), dropTargets: [] },
    current: { input: input(MIDDLE), dropTargets: [] },
  };
  await act(async () => drag!.onDragStart?.({ source, location: { ...location, previous: { dropTargets: [] } } }));
  return source;
}

/** The drop point a target shows: a line above or below its row, a ring round it (into, or over the header); none. */
function pointOf(element: HTMLElement): string {
  const line = element.querySelector(".bg-accent-primary");
  const named = element.querySelector("a[href], button[aria-expanded]");
  if (line && named) return line.compareDocumentPosition(named) & Node.DOCUMENT_POSITION_FOLLOWING ? "above" : "below";
  return element.className.includes("ring-2") ? (element.contains(toggle() ?? null) ? "over" : "into") : "none";
}

/**
 * Drops source on the row of name (or the header) at clientY, as pragmatic-dnd does: a target that would not take it
 * gets no drag over it nor the drop ("refused"); else what drop point it showed while the drag was over it.
 */
async function drop(source: ElementDragPayload, name: string, clientY: number): Promise<string> {
  const element = elementOf(name);
  const target = registered.drops.get(element) as Drop;
  const feedback = { input: input(clientY), source, element };
  const end = async () => {
    const location = { input: input(clientY), dropTargets: [] };
    const drag = registered.drags.get(source.element) as Drag | undefined;
    await act(async () =>
      drag?.onDrop?.({ source, location: { initial: location, current: location, previous: location } })
    );
  };
  if (target.canDrop && !target.canDrop(feedback)) {
    await end();
    return "refused";
  }
  const self = {
    element,
    data: target.getData?.(feedback) ?? {},
    dropEffect: "move" as const,
    isActiveDueToStickiness: false,
  };
  const over = { input: input(clientY), dropTargets: [self] };
  const location = { initial: over, current: over, previous: { dropTargets: [] } };
  await act(async () => {
    target.onDragEnter?.({ source, self, location });
    target.onDrag?.({ source, self, location });
  });
  const shown = pointOf(element);
  await act(async () => target.onDrop?.({ source, self, location }));
  await end();
  await settle();
  expect(pointOf(element), "no drop point once dropped").toBe("none");
  return shown;
}

/** Drags the favorite of name onto the row of onto (or the header) at clientY: the drop point it showed. */
async function dragOnto(name: string, onto: string, clientY: number): Promise<string> {
  const source = await grab(name);
  expect(source, `${name}'s drag starts`).toBeDefined();
  return drop(source!, onto, clientY);
}

it.each<[string, string, string, number, string, Record<string, unknown>]>([
  // rule 1: on a row's half, among its siblings; D40: C below A goes between A and B (the old A − 10000 put it after B)
  ["C on A's bottom half: between A and B", "C", "A", LOWER, "below", { sequence: 29500 }],
  ["C on A's top half: 10000 past the first", "C", "A", UPPER, "above", { sequence: 40000 }],
  [
    "X, in Later, on A's bottom half: out of Later, between A and B",
    "X",
    "A",
    LOWER,
    "below",
    { parent_id: null, sequence: 29500 },
  ],
  ["B on Y's top half: into Later, between X and Y", "B", "Y", UPPER, "above", { parent_id: later.id, sequence: 7000 }],
  ["Y on X's top half: 10000 past Later's first", "Y", "X", UPPER, "above", { sequence: 18000 }],
  // a folder's quarters: above or below it, among the rows at the top
  ["B on Later's top quarter: between C and Later", "B", "Later", TOP, "above", { sequence: 15000 }],
  ["A on Done's bottom quarter: 10000 short of the last", "A", "Done", BOTTOM, "below", { sequence: -5000 }],
  // rule 2: a folder's middle takes a favorite in, its sequence kept
  ["B on Later's middle: into Later, its sequence kept", "B", "Later", MIDDLE, "into", { parent_id: later.id }],
  ["X on Done's middle: into Done, its sequence kept", "X", "Done", MIDDLE, "into", { parent_id: done.id }],
  // rule 3: the header takes a favorite out of its folder, its sequence kept
  ["X on the header: out of Later, its sequence kept", "X", HEADER, MIDDLE, "over", { parent_id: null }],
  // rule 4: a folder among the rows at the top
  ["Done on A's top half: 10000 past the first", "Done", "A", UPPER, "above", { sequence: 40000 }],
  ["Done on Later's top quarter: between C and Later", "Done", "Later", TOP, "above", { sequence: 15000 }],
])("sends one PATCH of what changes: %s", async (_, name, onto, clientY, point, body) => {
  await opened();
  expect(await dragOnto(name, onto, clientY)).toBe(point);
  await until(() => sent().length === 1, "the move");
  expect(sent()).toMatchObject([{ method: "PATCH", path: at(byName[name]!) }]);
  expect(sent()[0]!.body).toEqual(body);
});

it.each<[string, string, string, number, string]>([
  // rules 2, 4: a folder holds no folder; no drop point, nothing taken
  ["Done on Later's middle", "Done", "Later", MIDDLE, "refused"],
  ["Done on X's top half, in Later", "Done", "X", UPPER, "refused"],
  ["Done on Y's bottom half, in Later", "Done", "Y", LOWER, "refused"],
  // nothing on itself
  ["C on itself", "C", "C", UPPER, "refused"],
  ["Later on itself", "Later", "Later", MIDDLE, "refused"],
  // rule 5: the same place, by position
  ["C on B's bottom half: right below it already", "C", "B", LOWER, "below"],
  ["B on C's top half: right above it already", "B", "C", UPPER, "above"],
  ["X on Y's top half: right above it already", "X", "Y", UPPER, "above"],
  ["Later on Done's top quarter: right above it already", "Later", "Done", TOP, "above"],
  // rule 2: into the folder it is in; rule 3: out while at the top
  ["X on Later's middle: in Later already", "X", "Later", MIDDLE, "into"],
  ["A on the header: at the top already", "A", HEADER, MIDDLE, "over"],
  ["Done on the header: at the top already", "Done", HEADER, MIDDLE, "over"],
])("sends nothing: %s", async (_, name, onto, clientY, point) => {
  await opened();
  expect(await dragOnto(name, onto, clientY)).toBe(point);
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(sent()).toEqual([]);
  expect(shownNames()).toEqual(shownAtFirst);
});

it("shows nothing moved before nerve answers; then the list nerve answered, C between A and B (D40)", async () => {
  await opened();
  await dragOnto("C", "A", LOWER);
  await until(() => sent().length === 1, "the move");
  expect(shownNames()).toEqual(shownAtFirst);
  await act(async () => sent()[0]!.answer(json(200, { ...c, sequence: 29500 })));
  await settle();
  expect(shownNames()).toEqual(["A", "C", "B", "Later", "X", "Y", "Done"]);
  expect(toasts).toEqual([]);
});

it("says why nerve refused a move, and shows the list as nerve answered it", async () => {
  await opened();
  await dragOnto("B", "Later", MIDDLE);
  await until(() => sent().length === 1, "the move");
  await act(async () => sent()[0]!.answer(problem(422, "validation_failed")));
  await settle();
  expect(toasts.map(({ type }) => type)).toEqual(["error"]);
  expect(shownNames()).toEqual(shownAtFirst);
});

it("drags no row again while its change is out, and drags it once nerve has answered", async () => {
  await opened();
  await dragOnto("C", "A", LOWER);
  await until(() => sent().length === 1, "the move");
  expect(await grab("C")).toBeUndefined();
  expect(await grab("B")).toBeDefined();
  await act(async () => sent()[0]!.answer(json(200, { ...c, sequence: 29500 })));
  await settle();
  expect(await grab("C")).toBeDefined();
});

it("takes no drag that is no favorite's: a project's from the sidebar's list lands on no row, nor on the header", async () => {
  await opened();
  const project = {
    element: document.createElement("div"),
    dragHandle: null,
    data: { id: "p-a", dragInstanceId: "PROJECTS" },
  };
  expect(await drop(project, "B", LOWER)).toBe("refused");
  expect(await drop(project, "Later", MIDDLE)).toBe("refused");
  expect(await drop(project, HEADER, MIDDLE)).toBe("refused");
  expect(sent()).toEqual([]);
});

it.each(["A", "X", "Later"])(
  "gives %s a grip for the pointer alone: no Tab stop, hidden from assistive technology, no tooltip",
  async (name) => {
    await opened();
    const element = elementOf(name);
    const grip = (registered.drags.get(element) as Drag).dragHandle!;
    expect(grip.closest('[aria-hidden="true"]') ?? grip.querySelector('[aria-hidden="true"]'), name).not.toBeNull();
    // the pointer resting on it, as a browser gives it, entering the grip and what is in it (Base UI's tooltips open
    // once it rests on their trigger): no tooltip
    await act(async () => {
      for (const entered of [grip, ...grip.querySelectorAll("*")])
        for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"])
          entered.dispatchEvent(new MouseEvent(type, { bubbles: !type.endsWith("enter") }));
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(document.querySelector('[role="tooltip"]'), name).toBeNull();
    // the row's Tab stops: its link, or a folder's toggle, and its menu, each named by the row; the grip none
    const stops = [...element.querySelectorAll<HTMLElement>("a[href], button, input, [tabindex]")].filter(
      (one) => one.tabIndex >= 0
    );
    expect(
      stops.map((one) => one.getAttribute("aria-label") ?? one.textContent?.trim()),
      name
    ).toEqual([name, `common.item_options ${name}`]);
  }
);
