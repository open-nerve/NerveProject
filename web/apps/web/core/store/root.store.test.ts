/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCall, ApiClient, Webhook, Workspace } from "@nerve/api-client";
import { authMiddleware } from "@/lib/auth/auth-middleware";
import { RecordingLock, SharedStorage } from "@/lib/auth/fake-browser";
import { FakeNerve, answered, json, noContent } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { AUTH_KEY, SessionChangedError, TokenManager } from "@/lib/auth/token-manager";
import { inTurn } from "@/store/fake-queue";
import { invitationOf, membershipOf } from "@/store/member/workspace/fake-members";
import { labelOf, loadProjects, projectOf, stateOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { ALL_CALLS } from "@/lib/all-calls";

// A RootStore holds the stores of one session (M2 design 7.1: a tab never writes as the wrong account): it hands
// the client it is built with, bound to that session, to the stores that send requests with the session's
// token, and builds its stores anew for each session but for what is the page's. The real stores, token
// manager and middleware, against a fake nerve. How store-provider.tsx starts a RootStore for each session of
// the tab is store-provider.test.ts.

const REFRESH = "/api/v0/auth/refresh";
const ME = "/api/v0/me";
const PROFILE = "/api/v0/me/profile";
const WORKSPACES = "/api/v0/workspaces";
const MEMBERS = "/api/v0/workspaces/acme/members";
const PREFERENCES = "/api/v0/me/workspaces/acme/preferences";
const INVITATIONS = "/api/v0/workspaces/acme/invitations";
const acme = workspaceOf("acme", { role: 20 });
const web = projectOf("WEB", acme.id);
const backlog = stateOf(web, "Backlog", "backlog", 15000, { default: true });
const bug = labelOf(web, "bug", 65535);
const X = "0123456789abcdef0123456789abcdef";
/** The session of another account, Y, which another tab signs in to. */
const Y = "fedcba9876543210fedcba9876543210";
const recordY = JSON.stringify({ refresh_token: "rt-y", login_id: Y });
/** The stores that are the page's, not the account's. */
const PAGE_STORES = ["instance", "router", "theme"];

/** A tab in the session X; apiFor builds a client for the stores of a session, as api-client.ts does. */
async function setUp() {
  const storage = new SharedStorage();
  storage.data.set(AUTH_KEY, JSON.stringify({ refresh_token: "rt-0", login_id: X }));
  const nerve = new FakeNerve();
  const view = storage.tab("A");
  const tm = new TokenManager({
    storage: view,
    lock: new RecordingLock(),
    client: nerve.client(),
    now: () => Date.now(),
    randomHex: () => X,
  });
  view.onStorage((key) => {
    if (key === AUTH_KEY) tm.handleStorageChange();
  });
  const started = track(tm.start());
  await until(() => nerve.calls.length === 1, "the first refresh");
  nerve.calls[0]?.answer(json(200, nerve.tokens()));
  await until(() => started.settled, "the start");
  nerve.calls.length = 0;
  const apiFor = (loginId: string | undefined): ApiClient => {
    const api = nerve.client();
    api.use(authMiddleware(tm, loginId));
    return api;
  };
  /** Another tab signs in as Y, and this tab follows it. */
  const followY = async () => {
    storage.write(AUTH_KEY, recordY);
    await until(() => tm.state.loginId === Y, "the switch to Y");
  };
  return { nerve, apiFor, followY };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  // the page's localStorage, which stores read as they are built
  const page = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => page.get(key) ?? null,
    setItem: (key: string, value: string) => void page.set(key, value),
    removeItem: (key: string) => void page.delete(key),
  });
});

describe("RootStore", () => {
  it("built for the next session, goes on with the page's stores and builds the account's anew", () => {
    const nerve = new FakeNerve();
    const x = new RootStore(nerve.client());
    const y = new RootStore(nerve.client(), x);
    const stores = Object.keys(x) as (keyof typeof x)[];
    expect(stores).toHaveLength(22);
    for (const name of stores) {
      if (PAGE_STORES.includes(name)) expect(y[name], name).toBe(x[name]);
      else expect(y[name], name).not.toBe(x[name]);
    }
    // The page's stores hold nothing of the RootStore before; the new stores reach their siblings through y.
    for (const name of PAGE_STORES) expect(Object.values(x[name as keyof typeof x])).not.toContain(x);
    expect(y.issue.rootStore).toBe(y);
  });

  it("keeps connection listing, consent and disconnection bound to one account", async () => {
    const { nerve, apiFor, followY } = await setUp();
    const x = new RootStore(apiFor(X));
    const path = "/api/v0/me/connections";
    await answeredAs(nerve, () => x.connections.list(), [path, "at-1"], { items: [] });
    await followY();
    const y = new RootStore(apiFor(Y), x);
    expect(y.connections).not.toBe(x.connections);
    await expect(x.connections.list()).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.handoffApproval("id", { decision_token: "test" })).rejects.toBeInstanceOf(
      SessionChangedError
    );
    await expect(
      x.connections.prepareDestination("item", {
        decision_token: "unused",
        version: 1,
        action: "create",
        url: "https://test.invalid/",
      })
    ).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.history({})).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.approvals()).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.presentApproval("id")).rejects.toBeInstanceOf(SessionChangedError);
    await expect(
      x.connections.verifyApproval("id", { decision_token: "test", password: "test-only" })
    ).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.decideApproval("id", { decision_token: "test", allow: false })).rejects.toBeInstanceOf(
      SessionChangedError
    );
    await expect(
      x.connections.decide({ handle: "test", decision_token: "unused", allow: false })
    ).rejects.toBeInstanceOf(SessionChangedError);
    await expect(x.connections.disconnect("item", { decision_token: "unused", version: 1 })).rejects.toBeInstanceOf(
      SessionChangedError
    );
    expect(nerve.calls).toHaveLength(1);
    const read = track(y.connections.list());
    await until(() => nerve.calls.length === 2, "Y's refresh");
    expect(nerve.calls[1]).toMatchObject({ path: REFRESH, body: { refresh_token: "rt-y" } });
    nerve.calls[1]?.answer(json(200, nerve.tokens()));
    await until(() => nerve.calls.length === 3, "Y's connection list");
    expect(nerve.calls[2]).toMatchObject({ method: "GET", path, authorization: "Bearer at-2" });
    nerve.calls[2]?.answer(json(200, { items: [] }));
    await until(() => read.settled, "Y's answer");
    expect(read.value).toEqual({ items: [] });
  });

  it("sends as the session it is built for: X's as X, and the one built for Y as Y", async () => {
    const { nerve, apiFor, followY } = await setUp();
    const x = new RootStore(apiFor(X));
    const themed = track(x.user.userProfile.updateUserTheme("dark"));
    await until(() => nerve.calls.length === 1, "X's request");
    expect(nerve.calls[0]).toMatchObject({ method: "PATCH", path: PROFILE, authorization: "Bearer at-1" });
    nerve.calls[0]?.answer(json(200, { theme: "dark" }));
    await until(() => themed.settled, "X's answer");
    expect(themed.error).toBeUndefined();
    const listed = track(x.workspaceRoot.fetchWorkspaces());
    await until(() => nerve.calls.length === 2, "X's list");
    expect(nerve.calls[1]).toMatchObject({ method: "GET", path: WORKSPACES, authorization: "Bearer at-1" });
    nerve.calls[1]?.answer(json(200, { data: [acme] }));
    await until(() => listed.settled, "X's list");
    expect(listed.value).toEqual([acme]);
    // the stores under the workspaces' and the members' roots too: acme's members, and X's settings there
    const ann = membershipOf("ann");
    const members = track(x.memberRoot.workspace.fetchWorkspaceMembers(acme));
    await until(() => nerve.calls.length === 3, "X's members");
    expect(nerve.calls[2]).toMatchObject({ method: "GET", path: MEMBERS, authorization: "Bearer at-1" });
    nerve.calls[2]?.answer(json(200, { data: [ann] }));
    await until(() => members.settled, "X's members");
    expect(members.value).toEqual({ "u-ann": ann });
    const tabbed = { navigation_control_preference: "TABBED", navigation_project_limit: 3 };
    const settings = track(x.workspaceRoot.preferences.fetchPreferences(acme));
    await until(() => nerve.calls.length === 4, "X's settings");
    expect(nerve.calls[3]).toMatchObject({ method: "GET", path: PREFERENCES, authorization: "Bearer at-1" });
    nerve.calls[3]?.answer(json(200, tabbed));
    await until(() => settings.settled, "X's settings");
    expect(x.workspaceRoot.preferences.getPreferences("acme")).toEqual(tabbed);

    await followY();
    const y = new RootStore(apiFor(Y), x);
    const named = track(y.user.updateCurrentUser({ first_name: "Yvonne" }));
    await until(() => nerve.calls.length === 5, "Y's refresh");
    expect(nerve.calls[4]).toMatchObject({ path: REFRESH, body: { refresh_token: "rt-y" } });
    nerve.calls[4]?.answer(json(200, nerve.tokens()));
    await until(() => nerve.calls.length === 6, "Y's request");
    expect(nerve.calls[5]).toMatchObject({ method: "PATCH", path: ME, authorization: "Bearer at-2" });
    nerve.calls[5]?.answer(json(200, { first_name: "Yvonne" }));
    await until(() => named.settled, "Y's answer");
    expect(named.error).toBeUndefined();
    const yListed = track(y.workspaceRoot.fetchWorkspaces());
    await until(() => nerve.calls.length === 7, "Y's list");
    expect(nerve.calls[6]).toMatchObject({ method: "GET", path: WORKSPACES, authorization: "Bearer at-2" });
    nerve.calls[6]?.answer(json(200, { data: [acme] }));
    await until(() => yListed.settled, "Y's list");
    // the stores built for Y hold nothing X's fetched, of a workspace on Y's list too
    expect(y.memberRoot.workspace.getWorkspaceMemberIds("acme")).toEqual([]);
    expect(y.workspaceRoot.preferences.getPreferences("acme")).toBeUndefined();
    const yMembers = track(y.memberRoot.workspace.fetchWorkspaceMembers(acme));
    await until(() => nerve.calls.length === 8, "Y's members");
    expect(nerve.calls[7]).toMatchObject({ method: "GET", path: MEMBERS, authorization: "Bearer at-2" });
    nerve.calls[7]?.answer(json(200, { data: [ann] }));
    await until(() => yMembers.settled, "Y's members");
    expect(yMembers.value).toEqual({ "u-ann": ann });
    // nerve's defaults: Y has changed none of his settings in acme
    const defaults = { navigation_control_preference: "ACCORDION", navigation_project_limit: 10 };
    const ySettings = track(y.workspaceRoot.preferences.fetchPreferences(acme));
    await until(() => nerve.calls.length === 9, "Y's settings");
    expect(nerve.calls[8]).toMatchObject({ method: "GET", path: PREFERENCES, authorization: "Bearer at-2" });
    nerve.calls[8]?.answer(json(200, defaults));
    await until(() => ySettings.settled, "Y's settings");
    expect(y.workspaceRoot.preferences.getPreferences("acme")).toEqual(defaults);
    expect(x.workspaceRoot.preferences.getPreferences("acme")).toEqual(tabbed);

    // X's stores send nothing now: their client is bound to X.
    const stepped = track(x.user.userProfile.updateUserProfile({ onboarding_step: { profile_complete: true } }));
    await until(() => stepped.settled || nerve.calls.length > 9, "X's answer, or a request");
    expect(stepped.error).toBeInstanceOf(SessionChangedError);
    const created = track(x.workspaceRoot.createWorkspace({ name: "Gamma", slug: "gamma" }));
    await until(() => created.settled || nerve.calls.length > 9, "X's answer, or a request");
    expect(created.error).toBeInstanceOf(SessionChangedError);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(nerve.calls).toHaveLength(9);
  });

  it("keeps a workspace's members, invitations and settings by its id: of one deleted or left, none shows", async () => {
    const nerve = new FakeNerve();
    const root = new RootStore(nerve.client());
    root.router.setQuery({ workspaceSlug: "acme" });
    const { workspaceRoot } = root;
    const members = root.memberRoot.workspace;
    const tabbed = { navigation_control_preference: "TABBED", navigation_project_limit: 3 };
    /** What the stores show of the workspace the slug acme names. */
    const shown = () => ({
      members: members.getWorkspaceMemberIds("acme"),
      invitations: members.getSearchedWorkspaceInvitationIds("acme", ""),
      preferences: workspaceRoot.preferences.getPreferences("acme"),
    });
    const nothing = { members: [], invitations: undefined, preferences: undefined };
    /** The stores fetch what they keep of workspace; nerve gives name's membership and invitation, and tabbed. */
    const fetchAll = async (workspace: Workspace, name: string) => {
      await answered(
        nerve,
        () => members.fetchWorkspaceMembers(workspace),
        ["GET", MEMBERS],
        { data: [membershipOf(name)] },
        "the members"
      );
      await answered(
        nerve,
        () => members.fetchWorkspaceMemberInvitations(workspace),
        ["GET", INVITATIONS],
        { data: [invitationOf(name)] },
        "the invitations"
      );
      await answered(
        nerve,
        () => workspaceRoot.preferences.fetchPreferences(workspace),
        ["GET", PREFERENCES],
        tabbed,
        "the settings"
      );
    };
    /** A change nerve confirms, the k-th request. */
    const confirmed = async (change: Promise<unknown>, k: number, answer: Response) => {
      const sent = track(change);
      await until(() => nerve.calls.length === k + 1, "the change");
      nerve.calls[k]?.answer(answer);
      await until(() => sent.settled, "the answer");
      expect(sent.error).toBeUndefined();
    };
    await loadWorkspaces(nerve, workspaceRoot, [acme]);
    await fetchAll(acme, "ann");
    expect(shown()).toEqual({ members: ["u-ann"], invitations: ["i-ann"], preferences: tabbed });

    // the caller deletes acme and makes acme again: the slug names another workspace, of which nothing is fetched yet
    await confirmed(workspaceRoot.deleteWorkspace(acme), 4, noContent());
    const remade = workspaceOf("acme", { id: "id-acme-2", role: 20 });
    await confirmed(workspaceRoot.createWorkspace({ name: "acme", slug: "acme" }), 5, json(201, remade));
    expect(shown()).toEqual(nothing);
    await fetchAll(remade, "bob");
    expect(shown()).toEqual({ members: ["u-bob"], invitations: ["i-bob"], preferences: tabbed });

    // he leaves it: nothing of it shows
    await confirmed(workspaceRoot.leaveWorkspace(remade), 9, noContent());
    expect(shown()).toEqual(nothing);
  });

  it("gives the work items' stores what the state and label stores give: nothing of a project the caller left", async () => {
    const nerve = new FakeNerve();
    const root = new RootStore(nerve.client());
    root.router.setQuery({ workspaceSlug: "acme", projectId: web.id });
    await loadWorkspaces(nerve, root.workspaceRoot, [acme]);
    await loadProjects(nerve, root.projectRoot.project, acme, [web]);
    const STATES = `/api/v0/projects/${web.id}/states`;
    await answered(
      nerve,
      () => root.state.fetchProjectStates(web.id),
      ["GET", STATES],
      { data: [backlog] },
      "the states"
    );
    expect(root.issue.stateMap).toEqual({ [backlog.id]: backlog });
    const LABELS = `/api/v0/projects/${web.id}/labels`;
    await answered(nerve, () => root.label.fetchProjectLabels(web.id), ["GET", LABELS], { data: [bug] }, "the labels");
    expect(root.issue.labelMap).toEqual({ [bug.id]: bug });

    const left = track(root.projectRoot.project.leaveProject(web));
    await inTurn(nerve, 4, ["POST", `/api/v0/projects/${web.id}/leave`], noContent());
    await until(() => left.settled, "the leave");
    expect(root.issue.stateMap).toEqual({});
    expect(root.issue.labelMap).toEqual({});
  });

  it("builds a session's webhooks and API calls anew: Y's start without what X read and read as Y; X's send nothing", async () => {
    // M8 P4 spec 2.4, 2.8: the property e2e cannot see (an admin of the workspace reads the same list as any other)
    const { nerve, apiFor, followY } = await setUp();
    const WEBHOOKS = "/api/v0/workspaces/acme/webhooks";
    const LOG = "/api/v0/me/api-calls";
    /** The n-th write of an account's, as its log lists it. */
    const callOf = (n: number): ApiCall => ({
      id: `00000000-0000-4000-9000-00000000000${n}`,
      method: "POST",
      route: "/api/v0/workspaces/{slug}/webhooks",
      path: WEBHOOKS,
      status: 201,
      duration_ms: 12,
      credential_kind: "session",
      api_token_id: null,
      ip: "127.0.0.1",
      user_agent: "Mozilla/5.0",
      request_id: `req-${n}`,
      created_at: "2026-11-30T09:00:00Z",
    });
    const hookOf = (n: number, owner: string): Webhook => ({
      id: `00000000-0000-4000-8000-00000000000${n}`,
      workspace_id: acme.id,
      url: `http://127.0.0.1:9/hook-${n}`,
      owner_id: owner,
      project: false,
      issue: true,
      cycle: false,
      module: false,
      issue_comment: false,
      is_active: true,
      disabled_reason: null,
      consecutive_failures: 0,
      failing_since: null,
      secret_available: true,
      created_at: "2026-11-30T09:00:00Z",
      updated_at: "2026-11-30T09:00:00Z",
    });
    const x = new RootStore(apiFor(X));
    await answeredAs(nerve, () => x.workspaceRoot.fetchWorkspaces(), [WORKSPACES, "at-1"], { data: [acme] });
    const ofX = hookOf(1, "u-x");
    await answeredAs(nerve, () => x.workspaceRoot.webhooks.fetchWebhooks(acme), [WEBHOOKS, "at-1"], { data: [ofX] });
    expect(x.workspaceRoot.webhooks.webhooksOf("acme")).toEqual([ofX]);
    const xLog = { data: [callOf(1)], next_cursor: null };
    await answeredAs(nerve, () => x.user.apiCalls.fetchCalls(ALL_CALLS), [LOG, "at-1"], xLog);
    expect(x.user.apiCalls.callsOf(ALL_CALLS)).toEqual(xLog);

    await followY();
    const y = new RootStore(apiFor(Y), x);
    // compared as a boolean: a failure printing the stores would read the page's stores this file mocks
    expect(y.workspaceRoot.webhooks === x.workspaceRoot.webhooks, "Y's webhooks' store is X's").toBe(false);
    expect(y.user.apiCalls === x.user.apiCalls, "Y's API calls' store is X's").toBe(false);
    const yListed = track(y.workspaceRoot.fetchWorkspaces());
    await until(() => nerve.calls.length === 4, "Y's refresh");
    expect(nerve.calls[3]).toMatchObject({ path: REFRESH, body: { refresh_token: "rt-y" } });
    nerve.calls[3]?.answer(json(200, nerve.tokens()));
    await until(() => nerve.calls.length === 5, "Y's list");
    expect(nerve.calls[4]).toMatchObject({ method: "GET", path: WORKSPACES, authorization: "Bearer at-2" });
    nerve.calls[4]?.answer(json(200, { data: [acme] }));
    await until(() => yListed.settled, "Y's list");
    // nothing X read shows to Y, of a workspace on Y's list too; Y reads with his own token
    expect(y.workspaceRoot.webhooks.webhooksOf("acme")).toBeUndefined();
    expect(y.workspaceRoot.webhooks.webhookById(ofX.id)).toBeUndefined();
    const ofY = hookOf(2, "u-y");
    await answeredAs(nerve, () => y.workspaceRoot.webhooks.fetchWebhooks(acme), [WEBHOOKS, "at-2"], { data: [ofY] });
    expect(y.workspaceRoot.webhooks.webhooksOf("acme")).toEqual([ofY]);
    // nor of X's log of API calls; Y reads his own with his own token
    expect(y.user.apiCalls.callsOf(ALL_CALLS)).toBeUndefined();
    const yLog = { data: [callOf(2)], next_cursor: null };
    await answeredAs(nerve, () => y.user.apiCalls.fetchCalls(ALL_CALLS), [LOG, "at-2"], yLog);
    expect(y.user.apiCalls.callsOf(ALL_CALLS)).toEqual(yLog);

    // X's sends nothing now: its read gives nothing (Reconciled.fetch), its create fails as the session changed
    const xRead = track(x.workspaceRoot.webhooks.fetchWebhooks(acme));
    await until(() => xRead.settled || nerve.calls.length > 7, "X's read, or a request");
    expect(xRead).toEqual({ settled: true, value: undefined });
    const xCreated = track(x.workspaceRoot.webhooks.createWebhook("acme", { url: "http://127.0.0.1:9/x" }));
    await until(() => xCreated.settled || nerve.calls.length > 7, "X's create, or a request");
    expect(xCreated.error).toBeInstanceOf(SessionChangedError);
    const xLogRead = track(x.user.apiCalls.fetchCalls(ALL_CALLS));
    await until(() => xLogRead.settled || nerve.calls.length > 7, "X's log, or a request");
    expect(xLogRead).toEqual({ settled: true, value: undefined });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(nerve.calls).toHaveLength(7);
  });
});

/** A read nerve answers with body (200), once it is checked to be a GET of path with token: what the read gave. */
async function answeredAs(
  nerve: FakeNerve,
  read: () => Promise<unknown>,
  [path, token]: [path: string, token: string],
  body: unknown
) {
  const at = nerve.calls.length;
  const reading = track(read());
  await until(() => nerve.calls.length === at + 1, path);
  expect(nerve.calls[at]).toMatchObject({ method: "GET", path, authorization: `Bearer ${token}` });
  nerve.calls[at]?.answer(json(200, body));
  await until(() => reading.settled, path);
  expect(reading.error).toBeUndefined();
}
