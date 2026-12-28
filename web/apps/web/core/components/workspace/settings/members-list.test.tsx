// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve, answered, json, problem } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { invitationOf, loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { WorkspaceMembersList } from "./members-list";

// The members page's list is the workspace's that the route names, from its first render: the router store still names
// the one before then (acme), whose members and invitations are none of this list's. The list, the router and the
// stores are real, over a fake nerve.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
const held = vi.hoisted(() => ({ session: { status: "signed-in", loginId: "" } }));
vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    get state() {
      return held.session;
    },
  },
  publicClient: {},
}));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => held.session }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/ui/loader/settings/members", () => ({ MembersSettingsLoader: () => <p>loading</p> }));

const [acme, beta] = [workspaceOf("acme", { role: 20 }), workspaceOf("beta", { role: 20 })];

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let logins = 0;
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
  // SWR keeps a login's answers: a login of its own for each test
  held.session = { status: "signed-in", loginId: `login-${++logins}` };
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

/** Shows the list of beta, or of another, as a link from acme's does: the router store is not told yet. */
async function show(searchQuery = "", slug = beta.slug) {
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter key={slug} initialEntries={[`/${slug}/settings/members`]}>
          <Routes>
            <Route
              path="/:workspaceSlug/settings/members"
              element={<WorkspaceMembersList searchQuery={searchQuery} isAdmin />}
            />
          </Routes>
        </MemoryRouter>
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

const click = (button: HTMLElement | undefined) => act(async () => button?.click());
/** The button or the menu's item that says text. */
const saying = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find((one) => one.textContent === text);

it("says why the members could not be read, and reads them again", async () => {
  await show();
  const reads = () => nerve.to("/api/v0/workspaces/beta/members");
  expect(reads()).toHaveLength(1);
  await act(async () => reads()[0]?.answer(problem(503, "server_busy")));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
  expect(host.textContent).not.toContain("loading");
  await click(saying("common.retry"));
  expect(reads()).toHaveLength(2);
  await act(async () => reads()[1]?.answer(json(200, { data: [membershipOf("bob", {}, "beta")] })));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(named()).toEqual(["bob"]);
});

it("asks before it removes an invitation, by words of its own, and removes it once confirmed", async () => {
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
  await invited(beta.slug, "eve");
  await show();
  // the invitations' rows come after the members'
  await click([...host.querySelectorAll<HTMLElement>('[aria-label="common.item_options"]')].at(-1));
  await click(saying("common.remove"));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  const asked = document.querySelector('[role="dialog"]')?.textContent;
  expect(asked).toContain("workspace_settings.settings.members.invitation_remove_title");
  expect(asked).toContain("workspace_settings.settings.members.invitation_remove_body");
  expect(asked).not.toContain("workspace_settings.settings.members.remove_confirmation");
  const sent = () => nerve.calls.filter((call) => call.method === "DELETE");
  expect(sent()).toEqual([]);
  await click(saying("remove"));
  expect(sent().map((call) => call.path)).toEqual(["/api/v0/workspace-invitations/i-eve"]);
  await act(async () => sent()[0]?.answer(new Response(null, { status: 204 })));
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

it("orders the members of a workspace as he asked there, and those of another as nerve gives them", async () => {
  for (const { slug } of [acme, beta])
    // oxlint-disable-next-line no-await-in-loop -- Each is asked for once nerve has given the one before.
    await loadWorkspaceMembers(
      nerve,
      app.memberRoot,
      workspaceOf(slug),
      ["ann", "bob"].map((name) => membershipOf(name, {}, slug))
    );
  await invited(beta.slug, "eve");
  const order = () => {
    const at = (name: string) => `${host.textContent}`.indexOf(`${name}@example.com`);
    return ["ann", "bob"].toSorted((one, other) => at(one) - at(other));
  };
  await show("", acme.slug);
  await click(saying("project_members.display_name"));
  await click(saying("common.sort.ends.zcommon.sort.ends.a"));
  expect(order(), "acme's").toEqual(["bob", "ann"]);
  await show();
  expect(order(), "beta's").toEqual(["ann", "bob"]);
  await show("", acme.slug);
  expect(order(), "acme's again").toEqual(["bob", "ann"]);
});
