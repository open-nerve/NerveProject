// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backOnline, click, dialog, draw, host, settle, takeDown } from "@/lib/fake-dom";
import { FakeNerve, answered, json, noContent, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { accountOf } from "@/store/member/fake-users";
import { invitationOf, loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { WorkspaceMembersList } from "./members-list";
import { sessionIs } from "@/lib/auth/fake-tab";

// The members page's list is the workspace's that the route names, from its first render: the router store still names
// the one before then (acme), whose members and invitations are none of this list's. Its rows offer the caller, me, what
// his role lets him do to each. The list, the router and the stores are real, over a fake nerve.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/components/ui/loader/settings/members", () => ({ MembersSettingsLoader: () => <p>loading</p> }));

const [acme, beta] = [workspaceOf("acme", { role: 20 }), workspaceOf("beta", { role: 20 })];

let nerve: FakeNerve, app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  sessionIs({ status: "signed-in", loginId: "login-1" });
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadWorkspaceMembers(nerve, app.memberRoot, acme, [membershipOf("ann")]);
  await invited(acme.slug, "dan");
  app.router.setQuery({ workspaceSlug: acme.slug });
  await seedAccount(nerve, app.user, accountOf("me"));
});
afterEach(async () => {
  await takeDown();
  app.dispose();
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

/** The page the list's are left for: its address. */
const Elsewhere = () => <p>at {useLocation().pathname}</p>;

/** Shows the list of beta, or of another, as a link from acme's does: the router store is not told yet. */
async function show(searchQuery = "", slug = beta.slug, isAdmin = true) {
  await draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter key={slug} initialEntries={[`/${slug}/settings/members`]}>
        <Routes>
          <Route
            path="/:workspaceSlug/settings/members"
            element={<WorkspaceMembersList searchQuery={searchQuery} isAdmin={isAdmin} />}
          />
          <Route path="*" element={<Elsewhere />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
    app
  );
}
/** Whom of the four the list names. */
const named = () => ["ann", "bob", "dan", "eve"].filter((name) => host.textContent?.includes(`${name}@example.com`));

it("waits for the members of the route's workspace, showing none of another's", async () => {
  await show();
  expect(host.textContent).toBe("loading");
});

/** The button that opens the menu of the member or of the invitation named name, if its row has one. */
const menuOf = (name: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label="common.item_options ${name}"]`) ?? undefined;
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

const INVITES = "workspace_settings.settings.members.pending_invites";
it("says after the members why the invitations could not be read, and reads them again", async () => {
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
  await show();
  const reads = () => nerve.to("/api/v0/workspaces/beta/invitations");
  await act(async () => reads()[0]?.answer(problem(503, "server_busy")));
  expect([named(), host.querySelector('[role="alert"]')?.textContent]).toEqual([
    ["bob"],
    "errors.server_busycommon.retry",
  ]);
  expect(host.textContent, "by their title").toContain(`${INVITES}errors.server_busy`);
  await click(saying("common.retry"));
  await act(async () => reads()[1]?.answer(json(200, { data: [invitationOf("eve", {}, "beta")] })));
  expect([named(), host.querySelector('[role="alert"]')]).toEqual([["bob", "eve"], null]);
});

it.each([{ held: false }, { held: true }])(
  "takes the invitations alone away once nerve refuses them to one made a member elsewhere, listed before: $held",
  async ({ held }) => {
    await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
    if (held) await invited(beta.slug, "eve");
    await show();
    expect(named()).toEqual(held ? ["bob", "eve"] : ["bob"]);
    await act(async () => nerve.to("/api/v0/workspaces/beta/invitations").at(-1)?.answer(problem(403, "forbidden")));
    expect([named(), host.querySelector('[role="alert"]')?.textContent]).toEqual([["bob"], "errors.forbidden"]);
    expect(host.textContent, "by their title").toContain(`${INVITES}errors.forbidden`);
  }
);

it.each([{ held: [] }, { held: ["eve"] }])(
  "says by their title, once, that the invitations could not be read again, with $held listed",
  async ({ held }) => {
    await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
    await show();
    const reads = () => nerve.to("/api/v0/workspaces/beta/invitations");
    const answer = (sent: ReturnType<typeof json>) => act(async () => reads().at(-1)?.answer(sent));
    await answer(json(200, { data: held.map((name) => invitationOf(name, {}, "beta")) }));
    expect(host.textContent?.split(INVITES)).toHaveLength(held.length + 1);
    await backOnline();
    await settle();
    expect(reads()).toHaveLength(2);
    await answer(problem(503, "server_busy"));
    expect([named(), host.querySelector('[role="alert"]')?.textContent]).toEqual([
      ["bob", ...held],
      expect.stringContaining("common.reread_failed"),
    ]);
    expect(host.textContent?.split(INVITES)).toHaveLength(2);
  }
);

it("asks before it removes an invitation, by words of its own, and removes it once confirmed", async () => {
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [membershipOf("bob", {}, "beta")]);
  await invited(beta.slug, "eve");
  await show();
  await click(menuOf("eve@example.com"));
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

/** The row, of a member or of an invitation, that says text. */
const rowOf = (text: string) => {
  const row = [...host.querySelectorAll<HTMLElement>("tbody tr, .group")].find((one) =>
    one.textContent?.includes(text)
  );
  if (!row) throw new Error(`No row says ${text}`);
  return row;
};
/** The button of a row's role, where the caller may change it. */
const roleOf = (text: string) => rowOf(text).querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
/** Picks the role in the row's list of them. */
async function pickRole(text: string, role: "guest" | "member" | "admin") {
  await click(roleOf(text));
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (one) => one.textContent === `role_details.${role}.title`
  );
  await click(option);
}
/** What the menu of the member or the invitation offers. */
async function offers(name: string) {
  await click(menuOf(name));
  await settle(1_000);
  return [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent);
}
/** The changes sent, each with what it says. */
const changes = () =>
  nerve.calls.filter(({ method }) => method !== "GET").map(({ method, path, body }) => [method, path, body]);
const lastChange = () => nerve.calls.findLast(({ method }) => method !== "GET")!;

/** The page of beta, where me is among bob and one whose membership ended, listed first by nerve. */
async function members(role: 15 | 20 = 20) {
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, { ...beta, role }]);
  await loadWorkspaceMembers(nerve, app.memberRoot, beta, [
    membershipOf("gone", { is_active: false }, "beta"),
    membershipOf("me", { role }, "beta"),
    membershipOf("bob", {}, "beta"),
  ]);
  nerve.calls.length = 0;
  await show("", beta.slug, role === 20);
}

describe("the rows of the members", () => {
  it("offer an admin another's role and removal, himself to leave, and nothing of one whose membership ended", async () => {
    await members();
    expect(rowOf("bob@example.com").textContent).toContain("role_details.member.title");
    expect([roleOf("bob@example.com")?.disabled, roleOf("me@example.com"), roleOf("gone@example.com")]).toEqual([
      false,
      null,
      null,
    ]);
    expect(await offers("bob")).toEqual(["remove"]);
    expect(await offers("me")).toEqual(["leave"]);
    expect(menuOf("gone")).toBeUndefined();
    expect(rowOf("gone@example.com").textContent).toContain("workspace_settings.settings.members.suspended");
    // his row comes last, wherever nerve lists him
    expect([...host.querySelectorAll("tbody tr")].at(-1)).toBe(rowOf("gone@example.com"));
  });

  it("offer one who is no admin his own leaving alone, and show him no invitation", async () => {
    await invited(beta.slug, "eve");
    await members(15);
    expect([roleOf("bob@example.com"), menuOf("bob")]).toEqual([null, undefined]);
    expect(await offers("me")).toEqual(["leave"]);
    expect(host.textContent).not.toContain("eve@example.com");
  });

  it("change a member's role by its number; refused, say why and show the one he has", async () => {
    await members();
    await pickRole("bob@example.com", "guest");
    expect(changes()).toEqual([["PATCH", "/api/v0/workspace-members/m-beta-bob", { role: 5 }]]);
    await act(async () => lastChange().answer(problem(404, "workspace.member_not_found")));
    await settle(1_000);
    expect(toasts.map((toast) => toast.type)).toEqual(["error"]);
    expect(rowOf("bob@example.com").textContent).toContain("role_details.member.title");
    await pickRole("bob@example.com", "admin");
    await act(async () => lastChange().answer(json(200, membershipOf("bob", { role: 20 }, "beta"))));
    await settle(1_000);
    expect(rowOf("bob@example.com").textContent).toContain("role_details.admin.title");
  });

  it("remove a member once it is confirmed, the dialog staying while it is refused", async () => {
    await members();
    await offers("bob");
    await click(saying("remove"));
    await settle(1_000);
    const confirm = () => click([...dialog()!.querySelectorAll("button")].at(-1));
    expect(dialog()?.textContent).toContain("workspace_settings.settings.members.remove_title bob");
    expect(changes()).toEqual([]);
    await confirm();
    expect(changes()).toEqual([["DELETE", "/api/v0/workspace-members/m-beta-bob", undefined]]);
    await act(async () => lastChange().answer(problem(409, "project.sole_admin")));
    await settle(1_000);
    expect([toasts.length, dialog() === null]).toEqual([1, false]);
    await confirm();
    await act(async () => lastChange().answer(noContent()));
    await settle(1_000);
    expect(dialog()).toBeNull();
    expect([menuOf("bob"), roleOf("bob@example.com")]).toEqual([undefined, null]);
  });

  it("let the caller leave: the page goes to the root once nerve has let him, not before", async () => {
    await members();
    await offers("me");
    await click(saying("leave"));
    await settle(1_000);
    expect(dialog()?.textContent).toContain("workspace_settings.settings.members.leave_title");
    await click([...dialog()!.querySelectorAll("button")].at(-1));
    expect(changes().map(([method, path]) => [method, path])).toEqual([["POST", "/api/v0/workspaces/beta/leave"]]);
    expect(host.textContent).not.toContain("at /");
    await act(async () => lastChange().answer(noContent()));
    await settle(1_000);
    expect(host.textContent).toBe("at /");
  });
});

describe("the rows of the invitations", () => {
  const listed = (fields: Partial<Parameters<typeof invitationOf>[1]> = {}) =>
    answered(
      nerve,
      () => app.memberRoot.workspace.fetchWorkspaceMemberInvitations(beta),
      ["GET", "/api/v0/workspaces/beta/invitations"],
      { data: [invitationOf("eve", fields, "beta")] },
      "the invitations"
    );

  it("of one pending, change its role and copy its link", async () => {
    const copied: string[] = [];
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async (text: string) => copied.push(text) } });
    await listed();
    await members();
    const row = () => rowOf("eve@example.com").textContent;
    expect(row()).toContain("common.pending");
    await pickRole("eve@example.com", "admin");
    expect(changes()).toEqual([["PATCH", "/api/v0/workspace-invitations/i-eve", { role: 20 }]]);
    await act(async () => lastChange().answer(json(200, invitationOf("eve", { role: 20 }, "beta"))));
    await settle(1_000);
    expect(row()).toContain("role_details.admin.title");
    expect(await offers("eve@example.com")).toEqual(["common.actions.copy_link", "common.remove"]);
    await click(saying("common.actions.copy_link"));
    expect(copied).toEqual([`${window.location.origin}/workspace-invitations?invitation_id=i-eve&token=nrv_inv_eve`]);
    expect(toasts.map((toast) => toast.type)).toEqual(["success"]);
  });

  it("of one declined, say so and offer its removal alone", async () => {
    await listed({ responded_at: "2026-10-03T09:00:00Z" });
    await members();
    expect(rowOf("eve@example.com").textContent).toContain("workspace_settings.settings.members.declined");
    expect(roleOf("eve@example.com")).toBeNull();
    expect(await offers("eve@example.com")).toEqual(["common.remove"]);
  });
});
