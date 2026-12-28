// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useEffect, useState, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { loadProjects, stateOf } from "@/store/project/fake-projects";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { settle, until } from "@/lib/auth/fake-time";
import { FiltersDropdown } from "@/components/common/filter-menu";
import Layout from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout";
import Page from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page";
import IdEntry from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(detail)/[issueId]/page";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
// Every mount of the route's body, so that one committed with an earlier visit's answer shows even when it is replaced
// before a later check.
const bodies = vi.hoisted(() => ({ mounted: [] as string[] }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "detail-route" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "detail-route" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/core/page-title", () => ({ PageHead: () => null }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: ({ header }: { header: ReactNode }) => <HeaderBoundary>{header}</HeaderBoundary>,
}));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("@/hooks/use-navigation-preferences", () => ({
  useProjectNavigationPreferences: () => ({ preferences: { navigationMode: "SIDEBAR" } }),
}));
// Keep the real header actions and delete dialog. Only the independent body leaf uses
// a stateful popover; real body owners are covered by detail-host.test.tsx.
vi.mock("@/components/issues/issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));
vi.mock("@/components/issues/issue-detail", () => ({
  IssueDetailRoot: function MockBody({ issueId }: { issueId: string }) {
    useEffect(() => {
      bodies.mounted.push(issueId);
    }, [issueId]);
    return (
      <main data-issue={issueId}>
        <FiltersDropdown title="Body actions">
          <span>Body {issueId}</span>
        </FiltersDropdown>
      </main>
    );
  },
}));
vi.mock("@/layouts/auth-layout/project-wrapper", () => ({
  ProjectAuthWrapper: ({ children }: { children: ReactNode }) => children,
}));

// A route-ownership probe above the issue-specific actions: the entire header subtree
// must retire, including local state that does not disappear during a body reload.
function HeaderBoundary({ children }: { children: ReactNode }) {
  const [note, setNote] = useState("");
  return (
    <header>
      <input aria-label="Header local state" value={note} onInput={(event) => setNote(event.currentTarget.value)} />
      {children}
    </header>
  );
}

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let router: ReturnType<typeof createMemoryRouter>;
let holdIdentifier = false;
let holdCore = false;
let refusal: number | undefined;
const source = (id: string) => ({ ...issueDetailOf(id), sequence_id: id === "one" ? 1 : 2 });
const params = (values: Readonly<Record<string, string | undefined>>) => ({
  workspaceSlug: values.workspaceSlug ?? "",
  workItem: values.workItem ?? "",
  projectId: values.projectId ?? "",
  issueId: values.issueId ?? "",
});
function RouteLayout() {
  const values = useParams();
  useEffect(() => tab.app.router.setQuery(values), [values]);
  return <Layout params={params(values)} />;
}
function RoutePage() {
  return <Page params={params(useParams())} />;
}
function RouteIdEntry() {
  return <IdEntry params={params(useParams())} />;
}
const trigger = (name: "Header" | "Body") =>
  document.querySelector<HTMLButtonElement>(
    name === "Header" ? 'header button[aria-label^="common.options:"]' : 'button[aria-label="Body actions"]'
  );
const headerInput = () => document.querySelector<HTMLInputElement>('input[aria-label="Header local state"]')!;
const lookupReads = () => tab.nerve.calls.filter((call) => call.path.startsWith("/api/v0/workspaces/ws/issues/"));
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 20 }]);
  holdIdentifier = false;
  holdCore = false;
  refusal = undefined;
  bodies.mounted.length = 0;
  tab.nerve.calls.length = 0;
  tab.nerve.respond = (call) => {
    if (call.method !== "GET") return;
    if (call.path === "/api/v0/workspaces/ws/projects") return;
    if (call.path.startsWith("/api/v0/workspaces/ws/issues/")) {
      if (!holdIdentifier)
        call.answer(
          refusal ? problem(refusal, "issue.not_found") : json(200, source(call.path.endsWith("-1") ? "one" : "two"))
        );
    } else if (/^\/api\/v0\/issues\/[^/]+$/.test(call.path)) {
      if (!holdCore)
        call.answer(refusal ? problem(refusal, "issue.not_found") : json(200, source(call.path.split("/").at(-1)!)));
    } else if (call.path.endsWith("/states")) {
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
    } else call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await tab.close();
  router?.dispose();
});
async function mount(path = "/ws/browse/A-1") {
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug/browse/:workItem",
        Component: RouteLayout,
        children: [{ index: true, Component: RoutePage }],
      },
      { path: "/:workspaceSlug/projects/:projectId/issues/:issueId", Component: RouteIdEntry },
      { path: "*", element: <div>outside detail</div> },
    ],
    { initialEntries: [path] }
  );
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <RouterProvider router={router} />
    </SWRConfig>
  );
}
async function ready(id = "one") {
  await act(async () =>
    until(() => document.querySelector("main")?.getAttribute("data-issue") === id, "current route body")
  );
  expect(trigger("Header")).not.toBeNull();
}

it("keepsNativeIdRedirect with a replaced history entry and the proven project identifier", async () => {
  await mount("/ws/projects/A/issues/one");
  await ready();
  expect(router.state.location.pathname).toBe("/ws/browse/A-1");
  expect(router.state.historyAction).toBe("REPLACE");
  expect(tab.nerve.calls[0]?.path).toBe("/api/v0/issues/one");
  expect(lookupReads().map((call) => call.path)).toEqual(["/api/v0/workspaces/ws/issues/A-1"]);
});

it("browse entry exposes a native refusal and a read-only retry through its real layout", async () => {
  holdIdentifier = true;
  await mount();
  await act(async () => until(() => lookupReads().length === 1, "numbered entry native GET"));
  const path = lookupReads()[0]!.path;
  await act(async () => lookupReads()[0]!.answer(problem(403, "forbidden")));
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("errors.forbidden");
  await act(async () => {
    [...document.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!.click();
    await until(() => lookupReads().length === 2, "numbered entry retry");
  });
  expect(tab.nerve.calls.map((call) => [call.method, call.path])).toEqual([
    ["GET", path],
    ["GET", path],
  ]);
});
it.each([401, 403, 404])("does not redirect a refused native id (%s)", async (status) => {
  refusal = status;
  await mount("/ws/projects/A/issues/one");
  await act(async () => until(() => document.querySelector('[role="alert"]') !== null, "visible refusal"));
  expect(router.state.location.pathname).toBe("/ws/projects/A/issues/one");
  expect(lookupReads()).toHaveLength(0);
});

it.each([200, 403, 404])("a warm native ID waits for its current read before handling %s", async (status) => {
  const path = "/ws/projects/A/issues/one";
  const cores = () => tab.nerve.to("/api/v0/issues/one");
  await mount(path);
  await ready();
  await act(async () => {
    await router.navigate("/outside");
    await vi.advanceTimersByTimeAsync(1);
  });
  holdCore = true;
  const previousCoreReads = cores().length;
  const previousLookups = lookupReads().length;
  await act(async () => router.navigate(path));
  await act(async () => until(() => cores().length > previousCoreReads, "warm ID revalidation"));
  expect(router.state.location.pathname).toBe(path);
  expect(lookupReads()).toHaveLength(previousLookups);
  // Only the entry's own read is held: the browse route it leads to makes its lookup, and that lookup's reads, anew.
  holdCore = false;
  await act(async () =>
    cores()
      .at(-1)!
      .answer(status === 200 ? json(200, source("one")) : problem(status, "issue.not_found"))
  );
  if (status === 200) {
    await ready();
    expect(router.state.location.pathname).toBe("/ws/browse/A-1");
  } else {
    expect(router.state.location.pathname).toBe(path);
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(lookupReads()).toHaveLength(previousLookups);
  }
});

it("a completed native ID read cannot redirect after its entry has unmounted", async () => {
  holdCore = true;
  await mount("/ws/projects/A/issues/one");
  await act(async () => until(() => tab.nerve.to("/api/v0/issues/one").length === 1, "held native ID read"));
  await act(async () => router.navigate("/outside"));
  await act(async () => tab.nerve.to("/api/v0/issues/one")[0]!.answer(json(200, source("one"))));
  expect(router.state.location.pathname).toBe("/outside");
  expect(lookupReads()).toHaveLength(0);
});
it.each(["Header", "Body"] as const)(
  "retiresHeaderAndBodyTogether: %s state does not survive A to B to A",
  async (name) => {
    await act(async () => {
      expect(
        (await settle(tab.app.issue.issueDetail.issue.fetchIssueWithIdentifier("ws", "A-2"), "warm target")).error
      ).toBeUndefined();
    });
    await mount();
    await ready();
    await act(async () => {
      trigger(name)!.click();
      await vi.advanceTimersByTimeAsync(30);
    });
    expect(trigger(name)!.getAttribute("aria-expanded")).toBe("true");
    const panel = trigger(name)!.getAttribute("aria-controls")!;
    await act(async () => router.navigate("/ws/browse/A-2"));
    await ready("two");
    expect(document.getElementById(panel)).toBeNull();
    expect(trigger(name)!.getAttribute("aria-expanded")).toBe("false");
    await act(async () => router.navigate("/ws/browse/A-1"));
    await ready();
    expect(trigger(name)!.getAttribute("aria-expanded")).toBe("false");
  }
);
it("withholds cached header commands during the current read and after its refusal", async () => {
  await act(async () => {
    const result = await settle(tab.app.issue.issueDetail.issue.fetchIssueWithIdentifier("ws", "A-1"), "cached item");
    expect(result.error).toBeUndefined();
  });
  tab.nerve.calls.length = 0;
  holdIdentifier = true;
  await mount();
  await act(async () => until(() => lookupReads().length === 1, "held lookup"));
  expect(trigger("Header")).toBeNull();
  expect(trigger("Body")).toBeNull();
  await act(async () => {
    lookupReads()[0]!.answer(problem(404, "issue.not_found"));
    await vi.advanceTimersByTimeAsync(30);
  });
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(trigger("Header")).toBeNull();
  expect(trigger("Body")).toBeNull();
});
it("withholds a warm route's body and header until its new lookup has finished", async () => {
  await mount();
  await ready();
  await act(async () => {
    await router.navigate("/outside");
    await vi.advanceTimersByTimeAsync(1);
  });
  holdIdentifier = true;
  bodies.mounted.length = 0;
  await act(async () => router.navigate("/ws/browse/A-1"));
  await act(async () => until(() => lookupReads().length === 2, "return lookup"));
  // The same SWR key still has data, but its previous answer is not the new route's read: no body mounted with it,
  // not even before the lookup went out.
  expect(bodies.mounted).toEqual([]);
  expect(trigger("Header")).toBeNull();
  expect(trigger("Body")).toBeNull();
  await act(async () => lookupReads()[1]!.answer(json(200, source("one"))));
  await ready();
  expect(bodies.mounted).toEqual(["one"]);
});
it("mounts a visit's body only once that visit's own lookup has answered, Back and Forward included", async () => {
  await mount();
  await ready();
  await act(async () => {
    await router.navigate("/ws/browse/A-2");
    await vi.advanceTimersByTimeAsync(1);
  });
  await ready("two");
  holdIdentifier = true;
  const sent = lookupReads().length;
  bodies.mounted.length = 0;
  // Back: SWR still holds the first visit's answer for this route, which is not the return's read.
  await act(async () => {
    await router.navigate(-1);
    await vi.advanceTimersByTimeAsync(1);
  });
  await act(async () => until(() => lookupReads().length === sent + 1, "lookup of the return"));
  expect(bodies.mounted).toEqual([]);
  expect(trigger("Header")).toBeNull();
  expect(trigger("Body")).toBeNull();
  await act(async () =>
    lookupReads()
      .at(-1)!
      .answer(json(200, source("one")))
  );
  await ready();
  expect(bodies.mounted).toEqual(["one"]);
  // Forward again: the same for the second route.
  bodies.mounted.length = 0;
  await act(async () => {
    await router.navigate(1);
    await vi.advanceTimersByTimeAsync(1);
  });
  await act(async () => until(() => lookupReads().length === sent + 2, "lookup of the forward visit"));
  expect(bodies.mounted).toEqual([]);
  await act(async () =>
    lookupReads()
      .at(-1)!
      .answer(json(200, source("two")))
  );
  await ready("two");
  expect(bodies.mounted).toEqual(["two"]);
});
it("does not read the proven route again on reconnect, so its detail host and the input it keeps stay mounted", async () => {
  await mount();
  await ready();
  const body = document.querySelector("main");
  const lookups = lookupReads().length;
  await act(async () => {
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(30);
  });
  expect(lookupReads()).toHaveLength(lookups);
  expect(document.querySelector("main")).toBe(body);
  expect(bodies.mounted).toEqual(["one"]);
});
it("keeps the proven route's detail host mounted while its canonical item is read again, and once that read fails", async () => {
  await mount();
  await ready();
  await act(async () => {
    trigger("Body")!.click();
    await vi.advanceTimersByTimeAsync(30);
  });
  const body = document.querySelector("main");
  const panel = trigger("Body")!.getAttribute("aria-controls")!;
  const lookups = lookupReads().length;
  holdCore = true;
  const cores = tab.nerve.to("/api/v0/issues/one").length;
  const shown = () => [document.querySelector("main") === body, document.getElementById(panel) !== null];
  const readAgain = async (n: number, answer: Response) => {
    let reread!: Promise<unknown>;
    await act(async () => {
      reread = tab.app.issue.issues.refreshAuthoritative("one", { afterWrite: true }).catch(() => undefined);
      await until(() => tab.nerve.to("/api/v0/issues/one").length === cores + n, "canonical re-read");
    });
    expect(shown(), "while it is read again").toEqual([true, true]);
    await act(async () => {
      tab.nerve.to("/api/v0/issues/one").at(-1)!.answer(answer);
      await reread;
    });
  };
  await readAgain(1, problem(503, "server_busy"));
  // The host inside owns the withdrawn presentation and the input it preserves; the route must not replace it.
  expect(tab.app.issue.issues.getIssueById("one")).toBeUndefined();
  expect(shown()).toEqual([true, true]);
  await readAgain(2, json(200, source("one")));
  expect(shown()).toEqual([true, true]);
  expect(trigger("Body")!.getAttribute("aria-expanded")).toBe("true");
  expect(lookupReads()).toHaveLength(lookups);
});
it("ends header state on permission ABA without restoring the old menu", async () => {
  await mount();
  await ready();
  await act(async () => {
    trigger("Header")!.click();
    await vi.advanceTimersByTimeAsync(30);
  });
  const panel = trigger("Header")!.getAttribute("aria-controls")!;
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 5 }]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  });
  await ready();
  expect(document.getElementById(panel)).toBeNull();
  expect(trigger("Header")!.getAttribute("aria-expanded")).toBe("false");
});

it("ends the real header delete dialog when a warm target replaces the route", async () => {
  await act(async () => {
    expect(
      (await settle(tab.app.issue.issueDetail.issue.fetchIssueWithIdentifier("ws", "A-2"), "warm target")).error
    ).toBeUndefined();
  });
  await mount();
  await ready();
  await act(async () => {
    trigger("Header")!.click();
    await vi.advanceTimersByTimeAsync(30);
  });
  const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes("common.actions.delete")
  );
  expect(remove).toBeDefined();
  await act(async () => {
    remove!.click();
    await vi.advanceTimersByTimeAsync(30);
  });
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  await act(async () => router.navigate("/ws/browse/A-2"));
  await ready("two");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("retires all header-local state at the common route boundary", async () => {
  await mount();
  await ready();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(headerInput(), "previous item");
    headerInput().dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(headerInput().value).toBe("previous item");
  await act(async () => router.navigate("/ws/browse/A-2"));
  await ready("two");
  expect(headerInput().value).toBe("");
  await act(async () => router.navigate("/ws/browse/A-1"));
  await ready();
  expect(headerInput().value).toBe("");
});

async function submitDelete() {
  await act(async () => {
    trigger("Header")!.click();
    await vi.advanceTimersByTimeAsync(30);
  });
  await act(async () => {
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.includes("common.actions.delete"))!
      .click();
    await vi.advanceTimersByTimeAsync(30);
  });
  await act(async () => {
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent === "delete")!
      .click();
    await until(() => tab.nerve.calls.some((call) => call.method === "DELETE"), "deletion sent");
  });
  return tab.nerve.calls.find((call) => call.method === "DELETE")!;
}
it("follows a confirmed numbered-route deletion after the canonical entity disappears", async () => {
  await mount();
  await ready();
  const pending = await submitDelete();
  expect(router.state.location.pathname).toBe("/ws/browse/A-1");
  await act(async () => pending.answer(noContent()));
  expect(tab.app.issue.issues.getIssueById("one")).toBeUndefined();
  expect(router.state.location.pathname).toBe("/ws/projects/A/issues");
});
it("does not follow the old deletion after another numbered route owns the header", async () => {
  await mount();
  await ready();
  const pending = await submitDelete();
  await act(async () => router.navigate("/ws/browse/A-2"));
  await ready("two");
  await act(async () => pending.answer(noContent()));
  expect(router.state.location.pathname).toBe("/ws/browse/A-2");
  expect(trigger("Header")).not.toBeNull();
});
