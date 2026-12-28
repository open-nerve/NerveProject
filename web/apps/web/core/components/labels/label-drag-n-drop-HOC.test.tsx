// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Label } from "@nerve/api-client";
import { dragBy } from "@/lib/fake-drag";
import { labelOf, projectOf } from "@/store/project/fake-projects";
import { LabelDndHOC } from "./label-drag-n-drop-HOC";

const web = projectOf("WEB", "w-acme");
const kind = labelOf(web, "Kind", 1000);
const bug = labelOf(web, "Bug", 2000, { parent_id: kind.id });
const task = labelOf(web, "Task", 3000, { parent_id: kind.id });
const area = labelOf(web, "Area", 4000);
const docs = labelOf(web, "Docs", 5000);

const onDrop = vi.fn<(id: string, parent: string | null, dropped: string | undefined, atEnd: boolean) => void>();
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  onDrop.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

type RowProps = { label: Label; group?: boolean; child?: boolean; last?: boolean; grip?: string; children?: ReactNode };
/** A label's row, by the grip of its render (none: it renders none), and the labels in it. */
function Row({ label, group = false, child = false, last = false, grip = "grip", children }: RowProps) {
  return (
    <LabelDndHOC label={label} isGroup={group} isChild={child} isLastChild={last} onDrop={onDrop}>
      {(dragging, droppingIn, gripRef) => (
        <div data-row={label.name} data-dragging={dragging} data-dropping-in={droppingIn}>
          {grip && (
            <button key={grip} ref={gripRef} type="button">
              {grip}
            </button>
          )}
          <span>{label.name}</span>
          {children}
        </div>
      )}
    </LabelDndHOC>
  );
}
const row = (label: Label) => host.querySelector<HTMLElement>(`[data-row="${label.name}"]`)!;
const grip = (label: Label) => row(label).querySelector("button")!;
const show = (page: ReactNode) => act(async () => root.render(page));
/** A project's labels: the group Kind with its labels Bug and Task, then Area (a group of none), and Docs, the last. */
const labels = () =>
  show(
    <>
      <Row label={kind} group>
        <Row label={bug} child />
        <Row label={task} child last />
      </Row>
      <Row label={area} group />
      <Row label={docs} last />
    </>
  );

describe("a label's grip", () => {
  it("drags the label, by itself alone, and the one its row renders now", async () => {
    await show(<Row label={docs} />);
    expect(await dragBy(host.querySelector("span")!)).toBeUndefined();
    const first = grip(docs);
    const drag = await dragBy(first);
    expect(row(docs).dataset.dragging).toBe("true");
    await drag!.cancel();
    expect(row(docs).dataset.dragging).toBe("false");
    // a row rendered anew, once its edit closes, has a new grip
    await show(<Row label={docs} grip="another" />);
    expect(first.isConnected).toBe(false);
    expect(await dragBy(host.querySelector("span")!)).toBeUndefined();
    const again = await dragBy(grip(docs));
    expect(row(docs).dataset.dragging).toBe("true");
    await again!.cancel();
  });

  it("is none where the row renders none: nothing is dragged", async () => {
    await show(<Row label={docs} grip="" />);
    expect(await dragBy(host.querySelector("span")!)).toBeUndefined();
  });
});

/** Where a label goes: into a group or none (its parent), before the label it is dropped on, or at the end after it. */
type Goes = { into: Label | null; before?: Label; after?: Label };
const [TOP, MIDDLE, BOTTOM] = [0.1, 0.5, 0.9];

describe("a label dropped on another", () => {
  it.each<{ what: string; moved: Label; on: Label; at: number; goes: Goes }>([
    { what: "above a group goes before it", moved: docs, on: kind, at: TOP, goes: { into: null, before: kind } },
    { what: "on a group goes into it", moved: docs, on: kind, at: MIDDLE, goes: { into: kind } },
    { what: "low on a group goes into it too", moved: docs, on: kind, at: BOTTOM, goes: { into: kind } },
    {
      what: "above a label of a group goes before it, in the group",
      moved: docs,
      on: bug,
      at: TOP,
      goes: { into: kind, before: bug },
    },
    {
      what: "on a label of a group goes before it",
      moved: docs,
      on: bug,
      at: MIDDLE,
      goes: { into: kind, before: bug },
    },
    {
      what: "low on a label of a group goes before it",
      moved: docs,
      on: bug,
      at: BOTTOM,
      goes: { into: kind, before: bug },
    },
    {
      what: "on its group's last goes before it",
      moved: bug,
      on: task,
      at: MIDDLE,
      goes: { into: kind, before: task },
    },
    {
      what: "low on its group's last goes to the end",
      moved: bug,
      on: task,
      at: BOTTOM,
      goes: { into: kind, after: task },
    },
    { what: "out of its group, above one of none", moved: bug, on: docs, at: TOP, goes: { into: null, before: docs } },
    { what: "out of its group, on one of none, into it", moved: bug, on: docs, at: MIDDLE, goes: { into: docs } },
    {
      what: "out of its group, low on the last of all, to the end",
      moved: bug,
      on: docs,
      at: BOTTOM,
      goes: { into: null, after: docs },
    },
    {
      what: "a group, on another, goes before it, never into it",
      moved: kind,
      on: area,
      at: MIDDLE,
      goes: { into: null, before: area },
    },
    {
      what: "a group, on a label of none, goes before it",
      moved: kind,
      on: docs,
      at: MIDDLE,
      goes: { into: null, before: docs },
    },
    {
      what: "a group, low on the last of all, goes to the end",
      moved: kind,
      on: docs,
      at: BOTTOM,
      goes: { into: null, after: docs },
    },
  ])("$what", async ({ moved, on, at, goes }) => {
    await labels();
    const drag = await dragBy(grip(moved));
    expect(await drag!.over(row(on), at)).toBe(true);
    // the label it would go into shows that it takes it
    const lit = [...host.querySelectorAll<HTMLElement>('[data-dropping-in="true"]')].map((el) => el.dataset.row);
    expect(lit).toEqual(goes.into ? [goes.into.name] : []);
    await drag!.drop();
    const { into, before, after } = goes;
    expect(onDrop.mock.calls).toEqual([[moved.id, into?.id ?? null, (before ?? after)?.id, after !== undefined]]);
  });

  it.each([
    { what: "a label on itself", moved: docs, on: docs },
    { what: "a group on a label of its own", moved: kind, on: bug },
  ])("may not be: $what", async ({ moved, on }) => {
    await labels();
    const drag = await dragBy(grip(moved));
    expect(await drag!.over(row(on))).toBe(false);
    await drag!.drop();
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("goes before the group, being one, though let go on a label of it", async () => {
    await labels();
    const drag = await dragBy(grip(area));
    expect(await drag!.over(row(bug))).toBe(true);
    await drag!.drop();
    expect(onDrop.mock.calls).toEqual([[area.id, null, kind.id, false]]);
  });

  it("goes nowhere when the drag is given up", async () => {
    await labels();
    const drag = await dragBy(grip(docs));
    await drag!.over(row(kind));
    await drag!.cancel();
    expect(onDrop).not.toHaveBeenCalled();
    expect(host.querySelector('[data-dropping-in="true"]')).toBeNull();
  });
});
