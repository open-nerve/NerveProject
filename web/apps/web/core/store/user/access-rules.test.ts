/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole, WorkspaceRole } from "@nerve/api-client";
import { favoritesOn } from "@/lib/favorites-gate";
import { intakeEntryOn } from "@/lib/intake-entry";
import { planningEntryOn, planningListRefusal } from "@/lib/planning-switch";
import { viewEntryOn, workspaceViewsCreatableBy, workspaceViewsOn } from "@/lib/views-entry";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { profileUploadPolicy, type ProfileUploadTarget } from "@/store/asset/upload-policy";
import { allowsRole, scopeRole, type IssueListScope } from "@/store/issue/helpers/issue-list-read";
import { detailOf } from "@/store/issue/intake/fake-intake";
import { intakeEditableBy } from "@/store/issue/intake/status";
import { accountOf } from "@/store/member/fake-users";
import { loadProjects } from "@/store/project/fake-projects";
import { callerInWeb } from "@/store/user/fake-permissions";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/lib/store-context", () => ({ rootStore: {} }));

// What the page offers by the caller's role is decided in the web by checks of its own, each repeating a rule of
// nerve's. api/testdata/access-rules.json is nerve's rule table as it decides, written from it: a rule changed there
// fails here, by the check that no longer says the same. What nerve decides besides the role (a switch turned off, an
// archived project, whose a view is) is each check's own test's; here everything is turned on.
//
// Held to the rules are the checks named in the tables below, functions of the stores and of lib, and no others: not a
// component or a hook that names the roles itself (allowPermissions), nor a check written since that is in no table. For
// those a changed rule is looked for by hand, whichever its action. The actions that no table is of are written out at
// the end, and one that is new to nerve fails there until it has its place.

type Pair = [WorkspaceRole, ProjectRole];
const rules: {
  workspace: Record<string, WorkspaceRole[]>;
  project: Record<string, Pair[]>;
  project_creator: Record<string, Pair[]>;
} = JSON.parse(readFileSync(new URL("../../../../../../api/testdata/access-rules.json", import.meta.url), "utf8"));

const ROLES = [20, 15, 5] as const;
const PAIRS = ROLES.flatMap((workspace) => ROLES.map((project): Pair => [workspace, project]));

const allowedIn = <Caller>(section: Record<string, Caller[]>, action: string): Caller[] => {
  const callers = section[action];
  if (!callers) throw new Error(`nerve has no rule ${action}`);
  return callers;
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A caller of these roles in acme and in its project web, everything of which is turned on. */
const caller = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null) =>
  callerInWeb(workspaceRole, projectRole, true, {
    cycle_view: true,
    module_view: true,
    issue_views_view: true,
    intake_view: true,
  });
type InWeb = Awaited<ReturnType<typeof caller>>;
const roleOf = ({ permissions, acme, web }: InWeb) =>
  permissions.getProjectRoleByWorkspaceSlugAndProjectId(acme.slug, web.id);

/** Those of callers whom offered answers true for, in their order. */
async function whom<Caller>(callers: Caller[], offered: (caller: Caller) => Promise<boolean>): Promise<Caller[]> {
  // one at a time: they share the fake timers
  return callers.reduce<Promise<Caller[]>>(
    async (before, one) => [...(await before), ...((await offered(one)) ? [one] : [])],
    Promise.resolve([])
  );
}

type Page = Awaited<ReturnType<typeof contentAssetTab>>;
/** What offers answers in an open page, its stores the app's own, of a caller of these roles in its workspace and project. */
async function inPage([workspaceRole, projectRole]: Pair, offers: (page: Page) => boolean): Promise<boolean> {
  const page = await contentAssetTab();
  try {
    await loadWorkspaces(page.nerve, page.app.workspaceRoot, [{ ...page.workspace, role: workspaceRole }]);
    await loadProjects(page.nerve, page.app.projectRoot.project, page.workspace, [
      { ...page.project, member_role: projectRole },
    ]);
    // what he had read of the work item went with the role he had
    await page.readIssue();
    return offers(page);
  } finally {
    page.app.dispose();
  }
}

const WORKSPACE_GATES: [name: string, actions: string[], offers: (web: InWeb, role: WorkspaceRole) => boolean][] = [
  ["favoritesOn", ["favorite.read", "favorite.write"], (_, role) => favoritesOn(role)],
  ["workspaceViewsOn", ["workspace_view.read"], (_, role) => workspaceViewsOn(role)],
  [
    "workspaceViewsCreatableBy",
    ["workspace_view.create", "workspace_view.update", "workspace_view.delete"],
    (_, role) => workspaceViewsCreatableBy(role),
  ],
  [
    "canCreateProject",
    ["project.create", "project_identifier.check"],
    ({ permissions, acme }) => permissions.canCreateProject(acme.slug),
  ],
];

describe("by the role in the workspace", () => {
  it.each(WORKSPACE_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom([...ROLES], async (role) => offers(await caller(role, null), role));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.workspace, action));
  });
});

const me = accountOf("alice").id;
const other = accountOf("bob").id;

const PROJECT_GATES: [name: string, actions: string[], offers: (web: InWeb) => boolean][] = [
  ["viewEntryOn", ["view.read"], (its) => viewEntryOn(its.web, roleOf(its))],
  ["intakeEntryOn", ["intake.read", "intake.submit"], (its) => intakeEntryOn(its.web, roleOf(its))],
  [
    "intakeEditableBy, of one's own submission,",
    ["intake.update"],
    (its) => {
      const intake = { status: "pending", snoozed_till: null, duplicate_to_id: null } as const;
      return intakeEditableBy(detailOf("x", { intake, created_by_id: me }), its.web, roleOf(its), me);
    },
  ],
  [
    "planningListRefusal, of the cycles,",
    ["cycle.read"],
    (its) => !planningListRefusal(its.web, roleOf(its), "cycles"),
  ],
  [
    "planningListRefusal, of the modules,",
    ["module.read"],
    (its) => !planningListRefusal(its.web, roleOf(its), "modules"),
  ],
  ["canWriteCycles", ["cycle.write"], ({ permissions, acme, web }) => permissions.canWriteCycles(acme.slug, web.id)],
  ["canWriteModules", ["module.write"], ({ permissions, acme, web }) => permissions.canWriteModules(acme.slug, web.id)],
  ["canCreateView", ["view.create"], ({ permissions, acme, web }) => permissions.canCreateView(acme.slug, web.id)],
  [
    "canWriteIssue",
    ["issue.update", "issue.create", "issue.archive"],
    ({ permissions, acme, web }) => permissions.canWriteIssue(acme.slug, { project_id: web.id }),
  ],
];

const DELETIONS: [name: string, actions: string[], offers: (web: InWeb, creator: string) => boolean][] = [
  [
    "canDeleteCycle",
    ["cycle.delete"],
    ({ permissions, acme, web }, creator) => permissions.canDeleteCycle(acme.slug, web.id, creator === me),
  ],
  [
    "canDeleteModule",
    ["module.delete"],
    ({ permissions, acme, web }, creator) => permissions.canDeleteModule(acme.slug, web.id, creator === me),
  ],
  [
    "canDeleteIssue",
    ["issue.delete", "intake.delete"],
    ({ permissions, acme, web }, creator) =>
      permissions.canDeleteIssue(acme.slug, { project_id: web.id, created_by_id: creator }),
  ],
];

// The ways into the cycles and the modules are for fewer than may read them: a guest has the address alone.
const WAYS_IN = [
  ["cycles", "cycle.read"],
  ["modules", "module.read"],
] as const;

describe("by the role in the project", () => {
  it.each(PROJECT_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom(PAIRS, async (pair) => offers(await caller(...pair)));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.project, action));
  });

  it.each(PROJECT_GATES)("%s offers nothing to who is not the project's member", async (_, _actions, offers) => {
    const offered = await whom([...ROLES], async (role) => offers(await caller(role, null)));
    expect(offered).toEqual([]);
  });

  it.each(DELETIONS)("%s says as nerve's %j, of what others made and of one's own", async (_, actions, offers) => {
    const others = await whom(PAIRS, async (pair) => offers(await caller(...pair), other));
    const own = await whom(PAIRS, async (pair) => offers(await caller(...pair), me));
    for (const action of actions) {
      expect(others, action).toEqual(allowedIn(rules.project, action));
      expect(own, `${action}, of one's own`).toEqual(allowedIn(rules.project_creator, action));
    }
  });

  it.each(WAYS_IN)(
    "planningEntryOn, of the %s, offers no way in to whom nerve refuses the list",
    async (domain, action) => {
      const offered = await whom(PAIRS, async (pair) => {
        const its = await caller(...pair);
        return planningEntryOn(its.web, roleOf(its), domain);
      });
      expect(offered.length).toBeGreaterThan(0);
      expect(allowedIn(rules.project, action)).toEqual(expect.arrayContaining(offered));
    }
  );
});

/** Whether the caller of page's list of this scope reads it. */
const reads = ({ app }: Page, scope: IssueListScope) => allowsRole(scope, scopeRole(app.issue, scope));
const inWorkspace = ({ workspace }: Page) => ({ workspaceSlug: workspace.slug, workspaceID: workspace.id });
const projectList = (page: Page, archived: boolean): IssueListScope => ({
  scope: "project",
  ...inWorkspace(page),
  projectID: page.project.id,
  query: { archived },
});

/** Whether an image may be chosen for target: whether nerve takes the change that names it. */
const takesImage = ({ app }: Page, target: ProfileUploadTarget) => {
  const policy = profileUploadPolicy(app, target);
  const end = policy.subscribeEnd(() => {});
  const current = policy.current();
  end();
  return current;
};

const PAGE_WORKSPACE_GATES: [name: string, actions: string[], offers: (page: Page) => boolean][] = [
  [
    "canRead, of the caller's drafts,",
    ["issue_draft.write"],
    ({ app, workspace }) => app.issue.workspaceDraftIssues.canRead(workspace.slug),
  ],
  [
    "allowsRole, of a member's list,",
    ["member_issue.list"],
    (page) => reads(page, { scope: "member", ...inWorkspace(page), userID: "u", query: { relation: "assigned" } }),
  ],
  [
    "allowsRole, of the workspace's list,",
    ["workspace_issue.list"],
    (page) => reads(page, { scope: "workspace", ...inWorkspace(page), query: {} }),
  ],
  [
    "profileUploadPolicy, of the workspace's logo,",
    ["workspace.update"],
    (page) => takesImage(page, { purpose: "WORKSPACE_LOGO", scope: { kind: "workspace", id: page.workspace.id } }),
  ],
  [
    "profileUploadPolicy, of a new project's cover,",
    ["project.create"],
    (page) => takesImage(page, { purpose: "PROJECT_COVER", scope: { kind: "new_project", id: page.workspace.id } }),
  ],
];

const PAGE_PROJECT_GATES: [name: string, actions: string[], offers: (page: Page) => boolean][] = [
  ["allowsRole, of a project's list,", ["issue.read"], (page) => reads(page, projectList(page, false))],
  ["allowsRole, of a project's archived list,", ["issue.archive"], (page) => reads(page, projectList(page, true))],
  [
    "canWrite, of a work item's files,",
    ["issue.update"],
    ({ app, hosts }) => app.asset.openContent(hosts.issue).canWrite("attachment"),
  ],
  [
    "canWrite, of a new comment's files,",
    ["issue_comment.create"],
    ({ app, hosts }) => app.asset.openContent(hosts.new_comment).canWrite("attachment"),
  ],
  [
    "profileUploadPolicy, of a project's cover,",
    ["project.update"],
    (page) => takesImage(page, { purpose: "PROJECT_COVER", scope: { kind: "project", id: page.project.id } }),
  ],
];

const VERSIONS = "issue_description_version.read";

describe("by the caller's roles, in an open page", () => {
  it.each(PAGE_WORKSPACE_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom([...ROLES], (role) => inPage([role, 5], offers));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.workspace, action));
  });

  it.each(PAGE_PROJECT_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom(PAIRS, (pair) => inPage(pair, offers));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.project, action));
  });

  // The web asks one thing more than nerve does: that he is no guest of the workspace. nerve gives such a guest no role
  // in a project but the guest's, so nobody is kept from what nerve would show him.
  it(`canRead, of a description's versions, says as nerve's ${VERSIONS}, but to no guest of the workspace`, async () => {
    const offered = await whom(PAIRS, (pair) =>
      inPage(pair, ({ app, workspace, project }) => app.issue.issueDetail.versions.canRead(workspace.slug, project.id))
    );
    expect(offered).toEqual(allowedIn(rules.project, VERSIONS).filter(([workspaceRole]) => workspaceRole !== 5));
  });
});

// What is left of nerve's rules of a role. (project_visible is none: who sees the project may.)

/** Allowed to every role, so that no check has a role to refuse: one of them narrowed fails here. */
const EVERYONES = [
  "cycle.preferences",
  "intake.count",
  "issue.search",
  "issue_comment.write",
  "issue_reaction.write",
  "label.list",
  "module.preferences",
  "notification.read",
  "notification.write",
  "project.leave",
  "project.list",
  "project_member.list",
  "project_preferences.read",
  "project_preferences.update",
  "recent_visit.read",
  "recent_visit.write",
  "state.list",
  "workspace.leave",
  "workspace.read",
  "workspace_label.list",
  "workspace_member.list",
  "workspace_preferences.read",
  "workspace_preferences.update",
  "workspace_state.list",
];

/**
 * Refused to some role, and decided in the web by components and hooks alone. One of these changed fails nowhere: what
 * the page offers of it is to be looked for by hand.
 */
const NOT_COMPARED = [
  "intake.triage",
  "label.create",
  "label.delete",
  "label.update",
  "project.archive",
  "project.delete",
  "project.unarchive",
  "project_member.add",
  "project_member.remove",
  "project_member.update",
  "state.create",
  "state.delete",
  "state.mark_default",
  "state.update",
  "view.delete",
  "view.update",
  "webhook.read",
  "webhook.write",
  "workspace.delete",
  "workspace_invitation.create",
  "workspace_invitation.delete",
  "workspace_invitation.list",
  "workspace_invitation.update",
  "workspace_member.remove",
  "workspace_member.update",
];

describe("the rules no check above is held to", () => {
  it("are those written here: a new action is compared above, or takes its place among them", () => {
    const compared = new Set([
      ...[WORKSPACE_GATES, PROJECT_GATES, DELETIONS, PAGE_WORKSPACE_GATES, PAGE_PROJECT_GATES].flatMap((gates) =>
        gates.flatMap(([, actions]) => actions)
      ),
      ...WAYS_IN.map(([, action]) => action),
      VERSIONS,
    ]);
    const left = [...Object.keys(rules.workspace), ...Object.keys(rules.project)].filter((one) => !compared.has(one));
    expect(left.toSorted()).toEqual([...EVERYONES, ...NOT_COMPARED].toSorted());
  });

  it.each(EVERYONES)("%s is allowed to every role", (action) => {
    expect(rules.workspace[action] ?? rules.project[action]).toEqual(action in rules.workspace ? [...ROLES] : PAIRS);
  });
});
