/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { RootStore } from "@/store/root.store";
import type { AssetReadScope } from "./scope-lifetime";
import { imageOwnerKey } from "./image-owner-read";
import { isMemberOrAdmin } from "@/lib/permissions";

export type ProfileImageSource =
  | { kind: "self"; image: "avatar" | "cover" }
  | { kind: "workspace"; workspaceID: string }
  | { kind: "project"; workspaceID: string; projectID: string }
  | { kind: "member"; workspaceID: string; memberID: string };

/** What an owner says of its image; asset is the file's id, null with no image. */
export type ImageFact = { url: string | null; expiresAt: string | null; asset: string | null };

/** How the source is kept: with what owner's read it comes, where in that owner's answer, and by whose permission. */
function kept(source: ProfileImageSource): { group: string; projection: string; scope: AssetReadScope } {
  switch (source.kind) {
    case "self":
      return { group: imageOwnerKey({ kind: "self" }), projection: source.image, scope: {} };
    case "workspace":
      return {
        group: imageOwnerKey({ kind: "workspace" }),
        projection: "image",
        scope: { workspaceID: source.workspaceID, member: false },
      };
    case "project":
      return {
        group: imageOwnerKey({ kind: "project", id: source.projectID }),
        projection: "image",
        scope: { workspaceID: source.workspaceID, projectID: source.projectID, member: false },
      };
    case "member":
      return {
        group: imageOwnerKey({ kind: "member", id: source.workspaceID }),
        projection: source.memberID,
        scope: { workspaceID: source.workspaceID, member: true },
      };
    default:
      return source satisfies never;
  }
}

/** A projection of canonical owners, never a second entity cache or a permission observer. */
export class ImageSource {
  readonly source: ProfileImageSource;
  readonly group: string;
  readonly entry: string;
  readonly projection: string;
  readonly scope: AssetReadScope;
  constructor(
    private readonly root: RootStore,
    source: ProfileImageSource
  ) {
    this.source = Object.freeze(
      source.kind === "member" && source.memberID === root.user.data?.id
        ? { kind: "self", image: "avatar" }
        : { ...source }
    );
    const { group, projection, scope } = kept(this.source);
    this.group = group;
    this.projection = projection;
    this.scope = scope;
    this.entry = JSON.stringify([group, scope.workspaceID ?? null]);
  }
  get workspace() {
    const source = this.source;
    return source.kind === "self"
      ? undefined
      : this.root.workspaceRoot.workspaces?.find((w) => w.id === source.workspaceID);
  }
  get allowed(): boolean {
    if (!this.root.session.active) return false;
    const { source, workspace } = this;
    switch (source.kind) {
      case "self":
        return !!this.root.user.data;
      case "workspace":
        return !!workspace;
      case "project":
        return (
          !!workspace && this.root.projectRoot.project.getProjectById(source.projectID)?.workspace_id === workspace.id
        );
      case "member":
        // fewer than nerve's workspace_member.list allows, never another: store/user/access-rules.test.ts holds it
        return isMemberOrAdmin(workspace?.role);
      default:
        return source satisfies never;
    }
  }
  get fact(): ImageFact | undefined {
    if (!this.allowed) return undefined;
    const { source, workspace } = this;
    switch (source.kind) {
      case "self": {
        const user = this.root.user.data;
        return (
          user &&
          (source.image === "avatar"
            ? { url: user.avatar_url, expiresAt: user.avatar_url_expires_at, asset: user.avatar_asset_id }
            : {
                url: user.cover_image_url,
                expiresAt: user.cover_image_url_expires_at,
                asset: user.cover_image_asset_id,
              })
        );
      }
      case "workspace":
        return (
          workspace && {
            url: workspace.logo_url,
            expiresAt: workspace.logo_url_expires_at,
            asset: workspace.logo_asset_id,
          }
        );
      case "project": {
        const project = this.root.projectRoot.project.getProjectById(source.projectID);
        return project && !project.cover_builtin_id
          ? {
              url: project.cover_image_url,
              expiresAt: project.cover_image_url_expires_at,
              asset: project.cover_image_asset_id,
            }
          : undefined;
      }
      case "member": {
        const member =
          workspace && this.root.memberRoot.workspace.getMemberships(workspace.slug)?.[source.memberID]?.member;
        return (
          member && { url: member.avatar_url, expiresAt: member.avatar_url_expires_at, asset: member.avatar_asset_id }
        );
      }
      default:
        return source satisfies never;
    }
  }
  currentAt(serial: number): boolean {
    if (!this.allowed) return false;
    const source = this.source;
    const permissions = this.root.session.permissionReads;
    switch (source.kind) {
      case "self":
        return true;
      case "workspace":
        return permissions.currentWorkspaceIdentity(serial, source.workspaceID);
      case "project":
        return permissions.current(serial, source.workspaceID, [source.projectID]);
      case "member":
        return permissions.currentWorkspace(serial, source.workspaceID);
      default:
        return source satisfies never;
    }
  }
}
