// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, useLocation, type Location } from "react-router";
import { SWRConfig } from "swr";
import { beforeEach, expect, it, vi } from "vitest";
import type { CycleListItem } from "@nerve/api-client";
import { EmptyStores } from "@/hooks/store/fake-stores";
import { backOnline, button, draw, host, settle } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { listedCycles } from "./fake-cycle-lists";
import { CyclePeekOverview } from "./cycle-peek-overview";

// The preview of a cycle on its project's list and archive (P5a spec 2.5, R11): ?peekCycle names it; the preview reads
// the cycle and its progress by the session's store (the reads of a cycle's page, an archived one's alike: nerve
// reads archived cycles) and shows its progress sidebar, or why nerve could not read it, with a retry. The cycles are
// a stand-in store's; the sidebar a stand-in that says whose it is and closes it.

const held = vi.hoisted(() => ({ cycles: undefined as unknown as ReturnType<typeof listedCycles> }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.cycles }));
vi.mock("./progress-sidebar/root", () => ({
  CycleDetailsSidebar: (props: { cycleId: string; projectId: string }) => (
    <aside aria-label={`${props.cycleId} of ${props.projectId}`} />
  ),
}));

let location: Location | undefined;
function Where() {
  location = useLocation();
  return null;
}
beforeEach(() => {
  held.cycles = listedCycles();
});

async function previewing(search: string) {
  await draw(
    <EmptyStores>
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter initialEntries={[`/acme/projects/p-web/cycles${search}`]}>
          <CyclePeekOverview workspaceSlug="acme" projectId="p-web">
            The list
          </CyclePeekOverview>
          <Where />
        </MemoryRouter>
      </SWRConfig>
    </EmptyStores>
  );
}
const sidebar = () => host.querySelector("aside")?.getAttribute("aria-label");

it("reads the cycle it previews and its progress by the session's store, and shows the cycle's sidebar", async () => {
  await previewing("?peekCycle=cold");
  expect(held.cycles.asked()).toEqual(["cycle of cold", "progress of cold"]);
  expect(sidebar()).toBe("cold of p-web");
});

it("reads and shows nothing without a cycle to preview", async () => {
  await previewing("");
  expect(held.cycles.asked()).toEqual([]);
  expect(host.textContent).toBe("The list");
});

it("closes by its Close, the address keeping the rest of its query", async () => {
  await previewing("?layout=list&peekCycle=cold");
  await act(async () => button("close").click());
  expect(location?.search).toBe("?layout=list");
  expect(sidebar()).toBeUndefined();
});

it("has one Close all along, first in it: as it reads, with its sidebar, with why there is none, and read again", async () => {
  await previewing("?peekCycle=cold");
  const close = button("close");
  const isStill = () => {
    expect(button("close")).toBe(close);
    expect(host.querySelector('[role="region"]')?.querySelector("button, aside, [role=alert]")).toBe(close);
  };
  held.cycles.show("cycles", "p-web", [{ id: "cold", project_id: "p-web" } as CycleListItem]);
  await held.cycles.answer("cycle", {});
  isStill();
  await held.cycles.refuse("progress", refusal(503, "server_busy"));
  expect([sidebar(), host.querySelector('[role="alert"]') === null]).toEqual([undefined, false]);
  isStill();
  await act(async () => button("common.retry").click());
  await held.cycles.answer("progress", {});
  expect(sidebar()).toBe("cold of p-web");
  isStill();
  await act(async () => close.click());
  expect([location?.search, sidebar()]).toEqual(["", undefined]);
});

it.each(["cycle", "progress"])(
  "says why nerve could not read the cycle's %s, and reads it again on retry",
  async (what) => {
    await previewing("?peekCycle=gone");
    await held.cycles.refuse(what, refusal(503, "server_busy"));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
    expect(sidebar()).toBeUndefined();
    await act(async () => button("common.retry").click());
    expect(held.cycles.asked()).toEqual(["cycle of gone", "progress of gone", `${what} of gone`]);
    await held.cycles.answer(what, {});
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(sidebar()).toBe("gone of p-web");
  }
);

/** The preview of a cycle the store has, read, then asked for again as the browser is back online. */
async function askedAgain() {
  vi.useFakeTimers();
  held.cycles.show("cycles", "p-web", [{ id: "cold", project_id: "p-web" } as CycleListItem]);
  await previewing("?peekCycle=cold");
  await held.cycles.answer("cycle", {});
  await held.cycles.answer("progress", {});
  await backOnline();
  await settle();
  expect(held.cycles.asked()).toHaveLength(4);
}

it("keeps the sidebar as nerve fails to give the cycle again, and says so above it", async () => {
  await askedAgain();
  await held.cycles.refuse("cycle", refusal(503, "server_busy"));
  expect(sidebar()).toBe("cold of p-web");
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("common.reread_failed");
});

it.each([
  {
    gone: "deleted meanwhile",
    error: refusal(404, "planning.cycle_not_found"),
    says: "project_cycles.not_found.title",
  },
  { gone: "the caller's no more", error: refusal(403, "forbidden"), says: "errors.forbidden" },
])("takes the sidebar away once nerve says that the cycle is $gone, with no retry, and closes", async (row) => {
  await askedAgain();
  await held.cycles.refuse("cycle", row.error);
  expect([sidebar(), host.querySelector('[role="alert"]')?.textContent]).toEqual([undefined, row.says]);
  await act(async () => button("close").click());
  expect([location?.search, host.querySelector('[role="alert"]')]).toEqual(["", null]);
});

it("closes while it says nerve does not find the cycle", async () => {
  await previewing("?peekCycle=gone");
  await held.cycles.refuse("cycle", refusal(404, "planning.cycle_not_found"));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("project_cycles.not_found.title");
  await act(async () => button("close").click());
  expect(location?.search).toBe("");
  expect(host.textContent).toBe("The list");
});

it("says there is no such cycle of the project's, for one of another project, and closes", async () => {
  held.cycles.show("cycles", "p-ops", [{ id: "cold", project_id: "p-ops" } as CycleListItem]);
  await previewing("?peekCycle=cold");
  expect(sidebar()).toBeUndefined();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("project_cycles.not_found.title");
  await act(async () => button("close").click());
  expect(location?.search).toBe("");
});
