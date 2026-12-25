/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, computed, observable, makeObservable } from "mobx";
// lib
import { storage } from "@/lib/local-storage";

const SIDEBAR_COLLAPSED_KEY = "app_sidebar_collapsed";

export interface IThemeStore {
  // observables
  /** Whether the window is too narrow for the app's sidebar to stand beside the page: there it lies over the page. */
  isWindowNarrow: boolean;
  /** Whether the app's sidebar is closed: on a wide window as the user chose, on a narrow one by a state of its own. */
  readonly sidebarCollapsed: boolean;
  isExtendedProjectSidebarOpened: boolean | undefined;
  profileSidebarCollapsed: boolean | undefined;
  issueDetailSidebarCollapsed: boolean | undefined;
  /** Whether the settings' navigation is closed, on a narrow screen: closed until opened. */
  settingsSidebarCollapsed: boolean;
  // actions
  restoreSidebar: () => void;
  setWindowNarrow: (isNarrow: boolean) => void;
  toggleSidebar: () => void;
  closeNarrowSidebar: () => void;
  toggleExtendedProjectSidebar: (collapsed?: boolean) => void;
  toggleProfileSidebar: (collapsed?: boolean) => void;
  toggleIssueDetailSidebar: (collapsed?: boolean) => void;
  toggleSettingsSidebar: (collapsed?: boolean) => void;
}

export class ThemeStore implements IThemeStore {
  // observables
  isWindowNarrow: boolean = false;
  // whether the app's sidebar is closed on a wide window, which the storage keeps, and on a narrow one, which it does not
  private wideSidebarCollapsed: boolean = false;
  private narrowSidebarCollapsed: boolean = true;
  isExtendedProjectSidebarOpened: boolean | undefined = undefined;
  profileSidebarCollapsed: boolean | undefined = undefined;
  issueDetailSidebarCollapsed: boolean | undefined = undefined;
  settingsSidebarCollapsed: boolean = true;

  constructor() {
    makeObservable<ThemeStore, "wideSidebarCollapsed" | "narrowSidebarCollapsed">(this, {
      // observable
      isWindowNarrow: observable.ref,
      wideSidebarCollapsed: observable.ref,
      narrowSidebarCollapsed: observable.ref,
      isExtendedProjectSidebarOpened: observable.ref,
      profileSidebarCollapsed: observable.ref,
      issueDetailSidebarCollapsed: observable.ref,
      settingsSidebarCollapsed: observable.ref,
      // computed
      sidebarCollapsed: computed,
      // action
      restoreSidebar: action,
      setWindowNarrow: action,
      toggleSidebar: action,
      closeNarrowSidebar: action,
      toggleExtendedProjectSidebar: action,
      toggleProfileSidebar: action,
      toggleIssueDetailSidebar: action,
      toggleSettingsSidebar: action,
    });
  }

  get sidebarCollapsed(): boolean {
    return this.isWindowNarrow ? this.narrowSidebarCollapsed : this.wideSidebarCollapsed;
  }

  /**
   * Take the user's choice for a wide window back from the storage, whatever the window's width is now
   */
  restoreSidebar = () => {
    this.wideSidebarCollapsed = storage.get(SIDEBAR_COLLAPSED_KEY) === "true";
  };

  /**
   * Tell the store whether the window is narrow
   * @param isNarrow
   */
  setWindowNarrow = (isNarrow: boolean) => {
    this.isWindowNarrow = isNarrow;
    // the next narrow window starts with the sidebar closed, however this one left it
    if (!isNarrow) this.narrowSidebarCollapsed = true;
  };

  /**
   * Toggle the sidebar collapsed state: on a wide window the user's choice, which the storage keeps, else a narrow one's
   */
  toggleSidebar = () => {
    if (this.isWindowNarrow) {
      this.narrowSidebarCollapsed = !this.narrowSidebarCollapsed;
    } else {
      this.wideSidebarCollapsed = !this.wideSidebarCollapsed;
      storage.set(SIDEBAR_COLLAPSED_KEY, this.wideSidebarCollapsed.toString());
    }
  };

  /**
   * Close the sidebar on a narrow window: at a press on the scrim behind it or Escape, or as another page is gone to. On a
   * wide window it stays as the user has it
   */
  closeNarrowSidebar = () => {
    this.narrowSidebarCollapsed = true;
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
