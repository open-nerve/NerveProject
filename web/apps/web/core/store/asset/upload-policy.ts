/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { EUserPermissions } from "@nerve/constants";
import type { RootStore } from "@/store/root.store";
import { ScopeLifetime, type AssetReadScope } from "./scope-lifetime";
import type { ContentUse, ContentView } from "./content-view";
import { contentTarget } from "./content-target";
import type { UploadPolicy } from "./upload-session";

export type ProfileUploadTarget =
  | { purpose: "USER_AVATAR" | "USER_COVER"; scope: { kind: "user" } }
  | { purpose: "WORKSPACE_LOGO"; scope: { kind: "workspace"; id: string } }
  | { purpose: "PROJECT_COVER"; scope: { kind: "project" | "new_project"; id: string } };

const raster = (file: File) => ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type);

/** By whose permission an image is written there, and who may write it. */
function profileRule(
  root: RootStore,
  scope: ProfileUploadTarget["scope"]
): { scope: AssetReadScope; allowed: () => boolean } {
  const workspaceOf = (id: string | undefined) => root.workspaceRoot.workspaces?.find((row) => row.id === id);
  switch (scope.kind) {
    case "user":
      return { scope: {}, allowed: () => true };
    case "workspace":
      return {
        scope: { workspaceID: scope.id, member: true },
        allowed: () => workspaceOf(scope.id)?.role === EUserPermissions.ADMIN,
      };
    case "new_project":
      return {
        scope: { workspaceID: scope.id, member: true },
        allowed: () => {
          const role = workspaceOf(scope.id)?.role;
          return role === EUserPermissions.MEMBER || role === EUserPermissions.ADMIN;
        },
      };
    case "project": {
      const { getProjectById } = root.projectRoot.project;
      const workspaceID = getProjectById(scope.id)?.workspace_id;
      return {
        scope: { workspaceID, projectID: scope.id, member: true },
        allowed: () => {
          const workspace = workspaceOf(workspaceID);
          const project = getProjectById(scope.id);
          return (
            !!workspace &&
            project?.workspace_id === workspace.id &&
            !project.archived_at &&
            root.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspace.slug, scope.id) ===
              EUserPermissions.ADMIN
          );
        },
      };
    }
    default:
      return scope satisfies never;
  }
}

/** The profile adapter retains its existing scope lifetime and exact write rules. */
export function profileUploadPolicy(root: RootStore, input: ProfileUploadTarget): UploadPolicy {
  const target = { ...input };
  target.scope = Object.freeze({ ...target.scope });
  Object.freeze(target);
  const { scope, allowed } = profileRule(root, target.scope);
  let lifetime: ScopeLifetime | undefined;
  return {
    target,
    preview: true,
    maxBytes: () => root.instance.config?.file_size_limit,
    accepts: raster,
    contentType: (file) => file.type,
    current: () => lifetime?.current ?? false,
    subscribeEnd: (end) => {
      lifetime = new ScopeLifetime(root, scope, allowed, end);
      return () => lifetime?.dispose();
    },
  };
}

export function contentUploadPolicy(root: RootStore, view: ContentView, use: ContentUse): UploadPolicy {
  return {
    target: contentTarget(view.host, use),
    preview: use === "description",
    maxBytes: () => root.instance.config?.file_size_limit,
    current: () => view.canWrite(use),
    accepts: (file) =>
      use === "description"
        ? raster(file)
        : !file.type || /^[a-z0-9!#$%&'+.^_`|~-]+\/[a-z0-9!#$%&'+.^_`|~-]+$/.test(file.type),
    contentType: (file) => file.type || "application/octet-stream",
    subscribeEnd: (end) => {
      view.signal.addEventListener("abort", end, { once: true });
      return () => view.signal.removeEventListener("abort", end);
    },
  };
}
