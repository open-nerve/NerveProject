/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { WorkspaceRole } from "@nerve/api-client";
import { ROLE } from "@nerve/constants";

/** A role in a workspace or in a project, which nerve numbers alike: an admin's, a member's, a guest's. */
export type Role = WorkspaceRole;

const { ADMIN, MEMBER, GUEST } = ROLE;

const inWorkspace = (...roles: Role[]) => ({ level: "workspace", roles }) as const;
const inProject = (...roles: Role[]) => ({ level: "project", roles }) as const;
/** A rule that allows who created what is acted on too, while he is a member of the project or above. */
const orItsCreator = <Rule extends object>(rule: Rule) => ({ ...rule, creator: true }) as const;

/**
 * nerve's rules that the pages ask of, each by its action's name there
 * (server/internal/modules/access/domain/rules.go): the roles it allows, those of the workspace or those of the
 * project. store/user/access-rules.test.ts holds every row to what nerve decides. A page says what it offers by the
 * action it sends, never by a role, so that a rule nerve changes is changed here alone. What a rule leaves to its
 * module (an archived project, a feature turned off, a guest who sees only his own) is not here, nor that a caller who
 * is the workspace's admin has an admin's role in its projects (UserPermissionStore).
 */
export const RULES = {
  "workspace.update": inWorkspace(ADMIN),
  "workspace.delete": inWorkspace(ADMIN),
  "workspace_member.update": inWorkspace(ADMIN),
  "workspace_member.remove": inWorkspace(ADMIN),
  "workspace_invitation.list": inWorkspace(ADMIN),
  "workspace_invitation.create": inWorkspace(ADMIN),
  "project.create": inWorkspace(ADMIN, MEMBER),
  "project.update": inProject(ADMIN),
  "project.unarchive": inProject(ADMIN),
  "project.delete": inProject(ADMIN),
  "project_member.add": inProject(ADMIN),
  "state.update": inProject(ADMIN),
  "label.create": inProject(ADMIN),
  "label.update": inProject(ADMIN),
  "issue.create": inProject(ADMIN, MEMBER),
  "issue.update": inProject(ADMIN, MEMBER),
  "issue.archive": inProject(ADMIN, MEMBER),
  "issue.delete": orItsCreator(inProject(ADMIN)),
  "issue_description_version.read": inProject(ADMIN, MEMBER),
  "issue_draft.write": inWorkspace(ADMIN, MEMBER),
  "member_issue.list": inWorkspace(ADMIN, MEMBER),
  "intake.read": inProject(ADMIN, MEMBER, GUEST),
  "intake.triage": inProject(ADMIN),
  "cycle.write": inProject(ADMIN, MEMBER),
  "cycle.delete": orItsCreator(inProject(ADMIN)),
  "module.write": inProject(ADMIN, MEMBER),
  "module.delete": orItsCreator(inProject(ADMIN)),
  "view.read": inProject(ADMIN, MEMBER, GUEST),
  "view.create": inProject(ADMIN, MEMBER),
  "view.update": inProject(ADMIN, MEMBER),
  "workspace_view.read": inWorkspace(ADMIN, MEMBER),
  "workspace_view.create": inWorkspace(ADMIN, MEMBER),
  "favorite.read": inWorkspace(ADMIN, MEMBER),
  "webhook.read": inWorkspace(ADMIN),
} as const;

export type Action = keyof typeof RULES;
type Of<Level> = { [A in Action]: (typeof RULES)[A]["level"] extends Level ? A : never }[Action];
export type WorkspaceAction = Of<"workspace">;
export type ProjectAction = Of<"project">;

/** Where nerve decides the action: by the role in the workspace, or by the role in the project. */
export const levelOf = (action: Action): "workspace" | "project" => RULES[action].level;

/**
 * Whether nerve's rule of action allows one of that role, who created what he acts on or not; nobody without a role,
 * his own not known yet among them.
 */
export function allows(action: Action, role: Role | undefined, created = false): boolean {
  if (role === undefined) return false;
  const rule: { roles: readonly Role[]; creator?: true } = RULES[action];
  return rule.roles.includes(role) || (created && rule.creator === true && role !== GUEST);
}

/** Whether one of that role finds the page of item among those he is offered, a setting's or the sidebar's. */
export const isOpenTo = (item: { access: readonly Role[] }, role: Role | undefined): boolean =>
  role !== undefined && item.access.includes(role);

// What nerve decides beside its rules, relative to a caller's role alone.

export const isAdmin = (role: Role | null | undefined): boolean => role === ADMIN;
export const isGuest = (role: Role | null | undefined): boolean => role === GUEST;
export const isMemberOrAdmin = (role: Role | null | undefined): boolean => role === MEMBER || role === ADMIN;
