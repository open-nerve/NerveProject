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
import { assetTab } from "@/store/asset/fake-assets";
import { profileUploadPolicy, type ProfileUploadTarget } from "@/store/asset/upload-policy";
import { detailOf } from "@/store/issue/intake/fake-intake";
import { intakeEditableBy } from "@/store/issue/intake/status";
import { accountOf } from "@/store/member/fake-users";
import { loadProjects } from "@/store/project/fake-projects";
import { callerInWeb } from "@/store/user/fake-permissions";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/lib/store-context", () => ({ rootStore: {} }));

// What the page offers by the caller's role is decided here in functions of the web's own, each repeating a rule of
// nerve's. api/testdata/access-rules.json is nerve's rule table as it decides, written from it: a rule changed there
// fails here, by the function that no longer says the same. What nerve decides besides the role (a switch turned off,
// an archived project, whose a view is) is each function's own test's; here everything is turned on.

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

describe("by the role in the workspace", () => {
  const GATES: [name: string, actions: string[], offers: (web: InWeb, role: WorkspaceRole) => boolean][] = [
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

  it.each(GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom([...ROLES], async (role) => offers(await caller(role, null), role));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.workspace, action));
  });
});

describe("by the role in the project", () => {
  const me = accountOf("alice").id;
  const other = accountOf("bob").id;

  const GATES: [name: string, actions: string[], offers: (web: InWeb) => boolean][] = [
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
    [
      "canWriteModules",
      ["module.write"],
      ({ permissions, acme, web }) => permissions.canWriteModules(acme.slug, web.id),
    ],
    ["canCreateView", ["view.create"], ({ permissions, acme, web }) => permissions.canCreateView(acme.slug, web.id)],
    [
      "canWriteIssue",
      ["issue.update", "issue.create", "issue.archive"],
      ({ permissions, acme, web }) => permissions.canWriteIssue(acme.slug, { project_id: web.id }),
    ],
  ];

  it.each(GATES)("%s says as nerve's %j", async (_, actions, offers) => {
    const offered = await whom(PAIRS, async (pair) => offers(await caller(...pair)));
    for (const action of actions) expect(offered, action).toEqual(allowedIn(rules.project, action));
  });

  it.each(GATES)("%s offers nothing to who is not the project's member", async (_, _actions, offers) => {
    const offered = await whom([...ROLES], async (role) => offers(await caller(role, null)));
    expect(offered).toEqual([]);
  });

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

  it.each(DELETIONS)("%s says as nerve's %j, of what others made and of one's own", async (_, actions, offers) => {
    const others = await whom(PAIRS, async (pair) => offers(await caller(...pair), other));
    const own = await whom(PAIRS, async (pair) => offers(await caller(...pair), me));
    for (const action of actions) {
      expect(others, action).toEqual(allowedIn(rules.project, action));
      expect(own, `${action}, of one's own`).toEqual(allowedIn(rules.project_creator, action));
    }
  });

  // The ways into the cycles and the modules are for fewer than may read them: a guest has the address alone.
  it.each([
    ["cycles", "cycle.read"],
    ["modules", "module.read"],
  ] as const)("planningEntryOn, of the %s, offers no way in to whom nerve refuses the list", async (domain, action) => {
    const offered = await whom(PAIRS, async (pair) => {
      const its = await caller(...pair);
      return planningEntryOn(its.web, roleOf(its), domain);
    });
    expect(offered.length).toBeGreaterThan(0);
    expect(allowedIn(rules.project, action)).toEqual(expect.arrayContaining(offered));
  });
});

// Whether an image of the workspace or of a project may be chosen: whether nerve takes the change that names it.
describe("by whom an upload is offered to", () => {
  const offered = async (pair: Pair, target: (ids: { workspace: string; project: string }) => ProfileUploadTarget) => {
    const tab = await assetTab();
    try {
      await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: pair[0] }]);
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
        { ...tab.project, member_role: pair[1] },
      ]);
      const policy = profileUploadPolicy(tab.app, target({ workspace: tab.workspace.id, project: tab.project.id }));
      const end = policy.subscribeEnd(() => {});
      const current = policy.current();
      end();
      return current;
    } finally {
      tab.app.dispose();
    }
  };

  it.each([
    ["the workspace's logo", "workspace.update", { purpose: "WORKSPACE_LOGO", kind: "workspace" }],
    ["a new project's cover", "project.create", { purpose: "PROJECT_COVER", kind: "new_project" }],
  ] as const)("%s says as nerve's %s", async (_, action, { purpose, kind }) => {
    const target = ({ workspace }: { workspace: string }) =>
      ({ purpose, scope: { kind, id: workspace } }) as ProfileUploadTarget;
    const roles = await whom([...ROLES], (role) => offered([role, 5], target));
    expect(roles).toEqual(allowedIn(rules.workspace, action));
  });

  it("a project's cover says as nerve's project.update", async () => {
    const pairs = await whom(PAIRS, (pair) =>
      offered(pair, ({ project }) => ({ purpose: "PROJECT_COVER", scope: { kind: "project", id: project } }))
    );
    expect(pairs).toEqual(allowedIn(rules.project, "project.update"));
  });
});
