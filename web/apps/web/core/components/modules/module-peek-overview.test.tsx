// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, useLocation, type Location } from "react-router";
import { SWRConfig } from "swr";
import { beforeEach, expect, it, vi } from "vitest";
import type { ModuleListItem } from "@nerve/api-client";
import { EmptyStores } from "@/hooks/store/fake-stores";
import { backOnline, button, draw, host, settle } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { listedModules } from "./fake-module-lists";
import { ModulePeekOverview } from "./module-peek-overview";

// The preview of a module on its project's list and archive (P6a spec 2.6, R3, R12): ?peekModule names it; the preview
// reads the module, its progress and its links by the session's store, for a caller who reads the project's modules
// (usePlanningReads' readable: an archived module's alike, nerve reads it, and whether the modules are turned on or
// not), and shows its progress sidebar, or why nerve could not read one of them, with a retry. Closing it takes it out
// of the address. The modules are a stand-in store's; the gate a stand-in; the sidebar a stand-in that says whose it
// is and closes it.

const held = vi.hoisted(() => ({
  modules: undefined as unknown as ReturnType<typeof import("./fake-module-lists").listedModules>,
  readable: true,
  gated: [] as string[],
}));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.modules }));
vi.mock("@/hooks/use-planning-reads", () => ({
  usePlanningReads: (workspaceSlug: string, projectId: string, domain: string) => {
    held.gated.push(`${domain} of ${workspaceSlug}/${projectId}`);
    return { readable: held.readable, listed: held.readable };
  },
}));
vi.mock("./progress-sidebar/root", () => ({
  ModuleDetailsSidebar: (props: { moduleId: string; projectId: string }) => (
    <aside aria-label={`${props.moduleId} of ${props.projectId}`} />
  ),
}));

let location: Location | undefined;
function Where() {
  location = useLocation();
  return null;
}
beforeEach(() => {
  Object.assign(held, { modules: listedModules(), readable: true, gated: [] });
});

async function previewing(search: string) {
  await draw(
    <EmptyStores>
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter initialEntries={[`/acme/projects/p-web/modules${search}`]}>
          <ModulePeekOverview workspaceSlug="acme" projectId="p-web">
            The list
          </ModulePeekOverview>
          <Where />
        </MemoryRouter>
      </SWRConfig>
    </EmptyStores>
  );
}
const sidebar = () => host.querySelector("aside")?.getAttribute("aria-label");

it("reads the module it previews, its progress and its links by the session's store, and shows its sidebar", async () => {
  await previewing("?peekModule=m-auth");
  expect(held.gated).toContain("modules of acme/p-web");
  expect(held.modules.asked()).toEqual(["module of m-auth", "progress of m-auth", "links of m-auth"]);
  expect(sidebar()).toBe("m-auth of p-web");
});

it("reads and shows nothing for a caller who does not read the project's modules", async () => {
  held.readable = false;
  await previewing("?peekModule=m-auth");
  expect(held.modules.asked()).toEqual([]);
  expect(host.textContent).toBe("The list");
});

it("reads and shows nothing without a module to preview", async () => {
  await previewing("");
  expect(held.modules.asked()).toEqual([]);
  expect(host.textContent).toBe("The list");
});

it("closes by its Close, the address keeping the rest of its query", async () => {
  await previewing("?layout=list&peekModule=m-auth");
  await act(async () => button("close").click());
  expect(location?.search).toBe("?layout=list");
  expect(sidebar()).toBeUndefined();
});

it("has one Close all along, first in it: as it reads, with its sidebar, with why there is none, and read again", async () => {
  await previewing("?peekModule=m-auth");
  const close = button("close");
  const isStill = () => {
    expect(button("close")).toBe(close);
    expect(host.querySelector('[role="region"]')?.querySelector("button, aside, [role=alert]")).toBe(close);
  };
  held.modules.show("modules", "p-web", [{ id: "m-auth", project_id: "p-web" } as ModuleListItem]);
  await held.modules.answer("module", { project_id: "p-web" });
  await held.modules.answer("links", []);
  isStill();
  await held.modules.refuse("progress", refusal(503, "server_busy"));
  expect([sidebar(), host.querySelector('[role="alert"]') === null]).toEqual([undefined, false]);
  isStill();
  await act(async () => button("common.retry").click());
  await held.modules.answer("progress", {});
  expect(sidebar()).toBe("m-auth of p-web");
  isStill();
  await act(async () => close.click());
  expect([location?.search, sidebar()]).toEqual(["", undefined]);
});

it.each(["module", "progress", "links"])(
  "says why nerve could not read the module's %s, waiting no more, and reads it again on retry",
  async (what) => {
    await previewing("?peekModule=m-gone");
    await held.modules.refuse(what, refusal(503, "server_busy"));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
    expect(sidebar()).toBeUndefined();
    await act(async () => button("common.retry").click());
    expect(held.modules.asked()).toEqual([
      "module of m-gone",
      "progress of m-gone",
      "links of m-gone",
      `${what} of m-gone`,
    ]);
    await held.modules.answer(what, what === "links" ? [] : { project_id: "p-web" });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(sidebar()).toBe("m-gone of p-web");
  }
);

it.each([
  {
    gone: "deleted meanwhile",
    error: refusal(404, "planning.module_not_found"),
    says: "project_module.not_found.title",
  },
  { gone: "the caller's no more", error: refusal(403, "forbidden"), says: "errors.forbidden" },
])("takes the sidebar away once nerve says that the module is $gone, with no retry", async (row) => {
  vi.useFakeTimers();
  held.modules.show("modules", "p-web", [{ id: "m-auth", project_id: "p-web" } as ModuleListItem]);
  await previewing("?peekModule=m-auth");
  await held.modules.answer("module", { project_id: "p-web" });
  await held.modules.answer("progress", {});
  await held.modules.answer("links", []);
  await backOnline();
  await settle();
  expect([held.modules.asked().length, sidebar()]).toEqual([6, "m-auth of p-web"]);
  await held.modules.refuse("module", row.error);
  expect([sidebar(), host.querySelector('[role="alert"]')?.textContent]).toEqual([undefined, row.says]);
});

it("closes while it says nerve does not find the module", async () => {
  await previewing("?peekModule=m-gone");
  await held.modules.refuse("module", refusal(404, "planning.module_not_found"));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("project_module.not_found.title");
  await act(async () => button("close").click());
  expect(location?.search).toBe("");
  expect(host.textContent).toBe("The list");
});

it("says there is no such module of the project's, for one of another project, and closes", async () => {
  held.modules.show("modules", "p-ops", [{ id: "m-auth", project_id: "p-ops" } as ModuleListItem]);
  await previewing("?peekModule=m-auth");
  expect(sidebar()).toBeUndefined();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("project_module.not_found.title");
  await act(async () => button("close").click());
  expect(location?.search).toBe("");
});
