/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { enableStaticRendering } from "mobx-react";
import { ConnectionService } from "@/services/connection.service";
// nerve imports
import type { ApiClient } from "@nerve/api-client";
import { WorkItemFilterStore } from "@nerve/shared-state";
// store
import type { IPowerKStore } from "@/store/power-k.store";
import { PowerKStore } from "@/store/power-k.store";
import type { IStateStore } from "@/store/state.store";
import { StateStore } from "@/store/state.store";
import type { ICommandPaletteStore } from "@/store/command-palette.store";
import { CommandPaletteStore } from "@/store/command-palette.store";
import { WorkspaceRootStore } from "@/store/workspace";
import { RootAssetStore } from "@/store/asset/root.store";
// stores
import type { ObserveProfileRead } from "./asset/image-owner-read";
import type { IFavoriteStore } from "./favorites/favorite.store";
import { FavoriteStore } from "./favorites/favorite.store";
import type { IInstanceStore } from "./instance.store";
import { InstanceStore } from "./instance.store";
import type { IIssueRootStore } from "./issue/root.store";
import { IssueRootStore } from "./issue/root.store";
import type { ILabelStore } from "./label.store";
import { LabelStore } from "./label.store";
import type { IMemberRootStore } from "./member";
import { MemberRootStore } from "./member";
import type { INotificationStore } from "./notification/notification.store";
import { NotificationStore } from "./notification/notification.store";
import type { IPlanningStore } from "./planning";
import { PlanningStore } from "./planning";
import type { IProjectRootStore } from "./project";
import { ProjectRootStore } from "./project";
import type { IRecentVisitStore } from "./recent-visits/recent-visit.store";
import { RecentVisitStore } from "./recent-visits/recent-visit.store";
import type { IRouterStore } from "./router.store";
import { RouterStore } from "./router.store";
import { SessionStore } from "./session.store";
import type { IThemeStore } from "./theme.store";
import { ThemeStore } from "./theme.store";
import type { IUserStore } from "./user";
import { UserStore } from "./user";
import type { IViewStore } from "./views/view.store";
import { ViewStore } from "./views/view.store";
import type { IWorkspaceRootStore } from "./workspace";

enableStaticRendering(typeof window === "undefined");

export class RootStore {
  readonly connections: ConnectionService;
  /** Whether this session is still the tab's, and what its caller's permissions were when: asked here alone. */
  session: SessionStore;
  workspaceRoot: IWorkspaceRootStore;
  projectRoot: IProjectRootStore;
  memberRoot: IMemberRootStore;
  planning: IPlanningStore;
  views: IViewStore;
  issue: IIssueRootStore;
  asset: RootAssetStore;
  state: IStateStore;
  label: ILabelStore;
  router: IRouterStore;
  commandPalette: ICommandPaletteStore;
  theme: IThemeStore;
  instance: IInstanceStore;
  user: IUserStore;
  notification: INotificationStore;
  favorites: IFavoriteStore;
  recentVisits: IRecentVisitStore;
  workItemFilters: WorkItemFilterStore;
  powerK: IPowerKStore;

  observeProfileRead: ObserveProfileRead = (owner, read) => this.asset.images.observe(owner, read);

  /**
   * The stores of one session, the one api is bound to: store-provider.tsx builds a RootStore for each session
   * of the tab. The services the stores build on nerve's API send through api, and a store reaches the others
   * through its own RootStore, so the stores act for that session only, even after the tab has moved on to
   * another (M2 design 7.1). The instance's information, the address's parameters and the sidebars are the
   * page's, not the account's: a RootStore built for the next session goes on with those of `before`. Nothing
   * would fetch the instance's information again until the next page load.
   */
  constructor(api: ApiClient, before?: Pick<RootStore, "instance" | "router" | "theme">) {
    this.connections = new ConnectionService(api);
    // The order counts: as it is made, a store reads some of those made before it. The session reads the user, the
    // workspaces and the projects; the members the user and the workspaces; the planning, the views, the states and the
    // labels the projects; the work items the session, the views and the planning. One made too early would keep an
    // undefined.
    this.router = before?.router ?? new RouterStore();
    this.commandPalette = new CommandPaletteStore();
    this.instance = before?.instance ?? new InstanceStore();
    this.user = new UserStore(this, api);
    this.theme = before?.theme ?? new ThemeStore();
    this.workspaceRoot = new WorkspaceRootStore(this, api, (workspaceID) =>
      this.session.captureWorkspaceWrite(workspaceID)
    );
    this.projectRoot = new ProjectRootStore(this, api);
    this.session = new SessionStore(this);
    this.memberRoot = new MemberRootStore(this, api);
    this.planning = new PlanningStore(this, api);
    this.views = new ViewStore(this, api);
    this.issue = new IssueRootStore(this, api);
    this.asset = new RootAssetStore(this, api);
    this.state = new StateStore(this, api);
    this.label = new LabelStore(this, api);
    this.notification = new NotificationStore(this, api);
    this.favorites = new FavoriteStore(api);
    this.recentVisits = new RecentVisitStore(api);
    this.workItemFilters = new WorkItemFilterStore();
    this.powerK = new PowerKStore();
  }

  /**
   * Releases the project filters' reaction to the address's workspace: it is registered on the page's RouterStore,
   * which goes on with the next session (v0 design 7.7, M3 design 7.1). store-provider.tsx calls it as the next
   * session's RootStore takes over, so that a retired session's project filters no longer follow the address. It also
   * ends the session for every store, first, with the observation of its permissions. The cycle and module filters of
   * planning keep each project's by its id and follow no address: there is nothing of theirs to release (P5a spec R4,
   * P6a spec R4).
   */
  dispose(): void {
    this.session.retire();
    this.issue.dispose();
    this.asset.dispose();
    this.projectRoot.projectFilter.dispose();
  }
}
