// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve, answered } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/lib/store-context";
import { invitationOf, loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { WorkspaceMembersList } from "./members-list";

// The members page's list is the workspace's that the route names, from its first render: the router store still names
// the one before then (acme), whose members and invitations are none of this list's. The list, the router and the
// stores are real, over a fake nerve.

vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/ui/loader/settings/members", () => ({ MembersSettingsLoader: () => <p>loading</p> }));

const [acme, beta] = [workspaceOf("acme", { role: 20 }), workspaceOf("beta", { role: 20 })];

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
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
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadWorkspaceMembers(nerve, app.memberRoot, acme, [membershipOf("ann")]);
  await invited(acme.slug, "dan");
  app.router.setQuery({ workspaceSlug: acme.slug });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** nerve lists the invitation of name as the only one of the workspace slug names. */
const invited = (slug: string, name: string) =>
  answered(
    nerve,
    () => app.memberRoot.workspace.fetchWorkspaceMemberInvitations(workspaceOf(slug)),
    ["GET", `/api/v0/workspaces/${slug}/invitations`],
    { data: [invitationOf(name, {}, slug)] },
    "the invitations"
  );

/** Shows beta's list, as a link from acme's does: the router store is not told yet. */
async function show(searchQuery = "") {
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <MemoryRouter initialEntries={["/beta/settings/members"]}>
            <Routes>
              <Route
                path="/:workspaceSlug/settings/members"
                element={<WorkspaceMembersList searchQuery={searchQuery} isAdmin />}
              />
            </Routes>
          </MemoryRouter>
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
}
/** Whom of the four the list names. */
const named = () => ["ann", "bob", "dan", "eve"].filter((name) => host.textContent?.includes(`${name}@example.com`));

it("waits for the members of the route's workspace, showing none of another's", async () => {
  await show();
  expect(host.textContent).toBe("loading");
});

it("asks before it removes an invitation, by words of its own, and removes it once confirmed", async () => {
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
  await invited(beta.slug, "eve");
  await show();
  const click = (button: HTMLElement | undefined) => act(async () => button!.click());
  const saying = (text: string) =>
    [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find((one) => one.textContent === text);
  // the invitations' rows come after the members'
  await click([...host.querySelectorAll<HTMLElement>('[aria-label="common.item_options"]')].at(-1));
  await click(saying("common.remove"));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("workspace_settings.settings.members.invitation_remove_title");
  expect(dialog.textContent).toContain("workspace_settings.settings.members.invitation_remove_body");
  expect(dialog.textContent).not.toContain("workspace_settings.settings.members.remove_confirmation");
  const sent = () => nerve.calls.filter((call) => call.method === "DELETE");
  expect(sent()).toEqual([]);
  await click(saying("remove"));
  expect(sent().map((call) => call.path)).toEqual(["/api/v0/workspace-invitations/i-eve"]);
  await act(async () => sent()[0]!.answer(new Response(null, { status: 204 })));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(named()).toEqual(["bob"]);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it.each([
  { searchQuery: "", shown: ["bob", "eve"] },
  { searchQuery: "bob", shown: ["bob"] },
  { searchQuery: "EVE@", shown: ["eve"] },
  { searchQuery: "ann", shown: [] },
])("lists the members and the invitations of the route's workspace, searched for '$searchQuery'", async (row) => {
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
  await invited(beta.slug, "eve");
  await show(row.searchQuery);
  expect(named()).toEqual(row.shown);
});
