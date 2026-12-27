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
    const current = this.source;
    this.group = imageOwnerKey(
      current.kind === "project"
        ? { kind: "project", id: current.projectID }
        : current.kind === "member"
          ? { kind: "member", id: current.workspaceID }
          : current
    );
    this.entry = JSON.stringify([this.group, current.kind === "self" ? null : current.workspaceID]);
    this.projection = current.kind === "self" ? current.image : current.kind === "member" ? current.memberID : "image";
    this.scope =
      current.kind === "self"
        ? {}
        : {
            workspaceID: current.workspaceID,
            ...(current.kind === "project" ? { projectID: current.projectID } : {}),
            member: current.kind === "member",
          };
  }
  get workspace() {
    const source = this.source;
    return source.kind === "self"
      ? undefined
      : this.root.workspaceRoot.workspaces?.find((w) => w.id === source.workspaceID);
  }
  get allowed(): boolean {
    if (!this.root.issue.active) return false;
    const source = this.source;
    if (source.kind === "self") return !!this.root.user.data;
    const workspace = this.workspace;
    if (!workspace) return false;
    if (source.kind === "member") return isMemberOrAdmin(workspace.role);
    if (source.kind === "project")
      return this.root.projectRoot.project.getProjectById(source.projectID)?.workspace_id === workspace.id;
    return true;
  }
  get fact(): ImageFact | undefined {
    if (!this.allowed) return undefined;
    const source = this.source;
    if (source.kind === "self") {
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
    if (source.kind === "workspace") {
      const workspace = this.workspace;
      return (
        workspace && {
          url: workspace.logo_url,
          expiresAt: workspace.logo_url_expires_at,
          asset: workspace.logo_asset_id,
        }
      );
    }
    if (source.kind === "project") {
      const project = this.root.projectRoot.project.getProjectById(source.projectID);
      return project && !project.cover_builtin_id
        ? {
            url: project.cover_image_url,
            expiresAt: project.cover_image_url_expires_at,
            asset: project.cover_image_asset_id,
          }
        : undefined;
    }
    const workspace = this.workspace;
    const member =
      workspace && this.root.memberRoot.workspace.getMemberships(workspace.slug)?.[source.memberID]?.member;
    return member && { url: member.avatar_url, expiresAt: member.avatar_url_expires_at, asset: member.avatar_asset_id };
  }
  currentAt(serial: number): boolean {
    if (!this.allowed) return false;
    const source = this.source;
    if (source.kind === "self") return true;
    const permissions = this.root.issue.permissionReads;
    if (source.kind === "workspace") return permissions.currentWorkspaceIdentity(serial, source.workspaceID);
    if (source.kind === "member") return permissions.currentWorkspace(serial, source.workspaceID);
    return permissions.current(serial, source.workspaceID, [source.projectID]);
  }
}
