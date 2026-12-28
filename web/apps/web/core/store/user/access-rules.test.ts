/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole, WorkspaceRole } from "@nerve/api-client";
import { favoritesOn } from "@/lib/favorites/favorites-gate";
import { intakeEntryOn } from "@/lib/intake/intake-entry";
import { allows, levelOf, RULES, type Action } from "@/lib/permissions";
import { planningEntryOn, planningListRefusal } from "@/lib/planning-switch";
import { viewEntryOn, workspaceViewsCreatableBy, workspaceViewsOn } from "@/lib/views/views-entry";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { ImageSource, type ProfileImageSource } from "@/store/asset/image-source";
import { profileUploadPolicy, type ProfileUploadTarget } from "@/store/asset/upload-policy";
import { allowsRole, scopeRole, type IssueListScope } from "@/store/issue/helpers/issue-list-read";
import { detailOf } from "@/store/issue/intake/fake-intake";
import { intakeEditableBy } from "@/lib/intake/status";
import { accountOf } from "@/store/member/fake-users";
import { loadProjects } from "@/store/project/fake-projects";
import { callerInWeb } from "@/store/user/fake-permissions";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";

// What the page offers by the caller's role it asks of nerve's rules by the action's name: the web has a table of its
// own of those it asks of (lib/permissions.ts), and components and hooks name no roles themselves (the keyword rule
// role-by-name). api/testdata/access-rules.json is nerve's rule table as it decides, written from it: a rule changed
// there fails here, by the row of the web's table that no longer says the same.
//
// Every row of that table is held to nerve's, and so are the functions of the stores and of lib named in the tables
// after it, which ask by a row and go by more besides. What nerve decides besides the role (a switch turned off, an
// archived project, whose a view is) is each function's own test's; here everything is turned on. Not held here is by
// which action a page asks: one that offers something by another's rule goes on by that when its own changes. The
// actions the web asks by no name are written out at the end, and one that is new to nerve fails there until it has its
// place.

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

const ACTIONS = Object.keys(RULES) as Action[];
/** Whether the web's rule of action allows who created the target too, as nerve's file says of those that do. */
const countsCreator = (action: Action) => "creator" in RULES[action];

describe("by the web's own table", () => {
  it.each(ACTIONS.filter((action) => levelOf(action) === "workspace"))(
    "%s is a rule of the workspace's roles, as nerve's, and of no creator's",
    (action) => {
      expect(ROLES.filter((role) => allows(action, role))).toEqual(allowedIn(rules.workspace, action));
      expect(countsCreator(action)).toBe(false);
    }
  );

  it.each(ACTIONS.filter((action) => levelOf(action) === "project"))(
    "%s is a rule of the project's roles, as nerve's, of what others made and of one's own",
    async (action) => {
      const allowed = allowedIn(rules.project, action);
      const by = (own: boolean) => whom(PAIRS, async (pair) => allows(action, roleOf(await caller(...pair)), own));
      expect(await by(false)).toEqual(allowed);
      expect(await by(true), "of one's own").toEqual(rules.project_creator[action] ?? allowed);
      expect(countsCreator(action), "whether its creator counts").toBe(action in rules.project_creator);
    }
  );
});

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
    "canRead, of a description's versions,",
    ["issue_description_version.read"],
    ({ app, workspace, project }) => app.issue.issueDetail.versions.canRead(workspace.slug, project.id),
  ],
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

describe("by the caller's roles, in an open page", () => {
  it.each(PAGE_WORKSPACE_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom([...ROLES], (role) => inPage([role, 5], offers));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.workspace, action));
  });

  it.each(PAGE_PROJECT_GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom(PAIRS, (pair) => inPage(pair, offers));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.project, action));
  });
});

/** By which of nerve's rules a page reads each profile image, and whom it is read for. */
const IMAGES: [ProfileImageSource["kind"], string, WorkspaceRole[], (page: Page) => ProfileImageSource][] = [
  ["workspace", "workspace.read", [20, 15, 5], ({ workspace }) => ({ kind: "workspace", workspaceID: workspace.id })],
  [
    "project",
    "project.list",
    [20, 15, 5],
    ({ workspace, project }) => ({ kind: "project", workspaceID: workspace.id, projectID: project.id }),
  ],
  // For fewer than nerve gives the members to: the web asks for no other's picture for a guest (M5 P6 spec).
  [
    "member",
    "workspace_member.list",
    [20, 15],
    ({ workspace }) => ({ kind: "member", workspaceID: workspace.id, memberID: other }),
  ],
];

describe("the profile images", () => {
  it.each(IMAGES)(
    "the %s's is read by nerve's %s, for no one whom that refuses",
    async (_, action, readers, sourceOf) => {
      const offered = await whom([...ROLES], (role) =>
        inPage([role, 5], (page) => new ImageSource(page.app, sourceOf(page)).allowed)
      );
      expect(offered).toEqual(readers);
      expect(allowedIn(rules.workspace, action)).toEqual(expect.arrayContaining(offered));
    }
  );
});

// The rest of nerve's rules of a role, those the web's table has no row of. (project_visible is none: who sees the
// project may.)

/** Offered by the functions above by another action's rule, and held to nerve's there. */
const BY_ANOTHERS_RULE = [
  "cycle.read",
  "favorite.write",
  "intake.delete",
  "intake.submit",
  "intake.update",
  "issue.read",
  "issue_comment.create",
  "module.read",
  "project_identifier.check",
  "workspace_issue.list",
  "workspace_view.delete",
  "workspace_view.update",
];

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
 * Refused to some role, and asked of in the web by no name of theirs: a page offers each by the rule of another action
 * (a label's deletion by its change) or by the role beside the rules (a project membership's change and removal,
 * project-roles.ts; a view's deletion). One of these changed fails nowhere: what the page offers of it is to be looked
 * for by hand.
 */
const NOT_COMPARED = [
  "label.delete",
  "project.archive",
  "project_member.remove",
  "project_member.update",
  "state.create",
  "state.delete",
  "state.mark_default",
  "view.delete",
  "webhook.write",
  "workspace_invitation.delete",
  "workspace_invitation.update",
];

describe("the rules the web's table has no row of", () => {
  it("are those written here: a new action, or one whose row is gone, fails until it has a row or its place", () => {
    const left = [...Object.keys(rules.workspace), ...Object.keys(rules.project)].filter((one) => !(one in RULES));
    expect(left.toSorted()).toEqual([...BY_ANOTHERS_RULE, ...EVERYONES, ...NOT_COMPARED].toSorted());
  });

  it("are held to nerve's by a function above where it is written so", () => {
    const held = [
      ...[WORKSPACE_GATES, PROJECT_GATES, DELETIONS, PAGE_WORKSPACE_GATES, PAGE_PROJECT_GATES].flatMap((gates) =>
        gates.flatMap(([, actions]) => actions)
      ),
      ...WAYS_IN.map(([, action]) => action),
    ];
    const byAnothers = new Set(held.filter((one) => !(one in RULES)));
    expect([...byAnothers].toSorted()).toEqual(BY_ANOTHERS_RULE);
  });

  it.each(EVERYONES)("%s is allowed to every role", (action) => {
    expect(rules.workspace[action] ?? rules.project[action]).toEqual(action in rules.workspace ? [...ROLES] : PAIRS);
  });
});
