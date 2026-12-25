/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, observable, makeObservable } from "mobx";

export interface IThemeStore {
  // observables
  sidebarCollapsed: boolean | undefined;
  isExtendedProjectSidebarOpened: boolean | undefined;
  profileSidebarCollapsed: boolean | undefined;
  issueDetailSidebarCollapsed: boolean | undefined;
  /** Whether the settings' navigation is closed, on a narrow screen: closed until opened. */
  settingsSidebarCollapsed: boolean;
  // actions
  toggleSidebar: (collapsed?: boolean) => void;
  toggleExtendedProjectSidebar: (collapsed?: boolean) => void;
  toggleProfileSidebar: (collapsed?: boolean) => void;
  toggleIssueDetailSidebar: (collapsed?: boolean) => void;
  toggleSettingsSidebar: (collapsed?: boolean) => void;
}

export class ThemeStore implements IThemeStore {
  // observables
  sidebarCollapsed: boolean | undefined = undefined;
  isExtendedProjectSidebarOpened: boolean | undefined = undefined;
  profileSidebarCollapsed: boolean | undefined = undefined;
  issueDetailSidebarCollapsed: boolean | undefined = undefined;
  settingsSidebarCollapsed: boolean = true;

  constructor() {
    makeObservable(this, {
      // observable
      sidebarCollapsed: observable.ref,
      isExtendedProjectSidebarOpened: observable.ref,
      profileSidebarCollapsed: observable.ref,
      issueDetailSidebarCollapsed: observable.ref,
      settingsSidebarCollapsed: observable.ref,
      // action
      toggleSidebar: action,
      toggleExtendedProjectSidebar: action,
      toggleProfileSidebar: action,
      toggleIssueDetailSidebar: action,
      toggleSettingsSidebar: action,
    });
  }

  /**
   * Toggle the sidebar collapsed state
   * @param collapsed
   */
  toggleSidebar = (collapsed?: boolean) => {
    if (collapsed === undefined) {
      this.sidebarCollapsed = !this.sidebarCollapsed;
    } else {
      this.sidebarCollapsed = collapsed;
    }
    localStorage.setItem("app_sidebar_collapsed", this.sidebarCollapsed.toString());
  };

  /**
   * Toggle the extended project sidebar collapsed state
   * @param collapsed
   */
  toggleExtendedProjectSidebar = (collapsed?: boolean) => {
    if (collapsed === undefined) {
      this.isExtendedProjectSidebarOpened = !this.isExtendedProjectSidebarOpened;
    } else {
      this.isExtendedProjectSidebarOpened = collapsed;
    }
    localStorage.setItem("extended_project_sidebar_collapsed", this.isExtendedProjectSidebarOpened.toString());
  };

  /**
   * Toggle the profile sidebar collapsed state
   * @param collapsed
   */
  toggleProfileSidebar = (collapsed?: boolean) => {
    if (collapsed === undefined) {
      this.profileSidebarCollapsed = !this.profileSidebarCollapsed;
    } else {
      this.profileSidebarCollapsed = collapsed;
    }
    localStorage.setItem("profile_sidebar_collapsed", this.profileSidebarCollapsed.toString());
  };

  toggleIssueDetailSidebar = (collapsed?: boolean) => {
    if (collapsed === undefined) {
      this.issueDetailSidebarCollapsed = !this.issueDetailSidebarCollapsed;
    } else {
      this.issueDetailSidebarCollapsed = collapsed;
    }
    localStorage.setItem("issue_detail_sidebar_collapsed", this.issueDetailSidebarCollapsed.toString());
  };

  /**
   * Open or close the settings' navigation on a narrow screen
   * @param collapsed
   */
  toggleSettingsSidebar = (collapsed?: boolean) => {
    this.settingsSidebarCollapsed = collapsed ?? !this.settingsSidebarCollapsed;
  };
}
