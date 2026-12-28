/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, computed, observable, makeObservable } from "mobx";
// nerve imports
import { siteStorage } from "@nerve/hooks";

const SIDEBAR_COLLAPSED_KEY = "app_sidebar_collapsed";

export interface IThemeStore {
  // observables
  /** Whether the window is too narrow for the app's sidebar to stand beside the page: there it lies over the page. */
  isWindowNarrow: boolean;
  /** Whether the app's sidebar is closed: on a wide window as the user chose, on a narrow one by a state of its own. */
  readonly sidebarCollapsed: boolean;
  /** Whether the app's sidebar lies over the page now: open, on a narrow window. */
  readonly isSidebarOverPage: boolean;
  /** Whether a page's panel (a cycle's or a module's progress) is open over it, on a narrow window. */
  isNarrowPanelOpen: boolean;
  isExtendedProjectSidebarOpened: boolean | undefined;
  profileSidebarCollapsed: boolean | undefined;
  // actions
  restoreSidebar: () => void;
  setWindowNarrow: (isNarrow: boolean) => void;
  toggleSidebar: () => void;
  closeNarrowSidebar: () => void;
  toggleNarrowPanel: (isOpen?: boolean) => void;
  toggleExtendedProjectSidebar: (collapsed?: boolean) => void;
  toggleProfileSidebar: (collapsed?: boolean) => void;
}

export class ThemeStore implements IThemeStore {
  // observables
  isWindowNarrow: boolean = false;
  // whether the app's sidebar is closed on a wide window, which the storage keeps, and on a narrow one, which it does not
  private wideSidebarCollapsed: boolean = false;
  private narrowSidebarCollapsed: boolean = true;
  isNarrowPanelOpen: boolean = false;
  isExtendedProjectSidebarOpened: boolean | undefined = undefined;
  profileSidebarCollapsed: boolean | undefined = undefined;

  constructor() {
    makeObservable<ThemeStore, "wideSidebarCollapsed" | "narrowSidebarCollapsed">(this, {
      // observable
      isWindowNarrow: observable.ref,
      wideSidebarCollapsed: observable.ref,
      narrowSidebarCollapsed: observable.ref,
      isNarrowPanelOpen: observable.ref,
      isExtendedProjectSidebarOpened: observable.ref,
      profileSidebarCollapsed: observable.ref,
      // computed
      sidebarCollapsed: computed,
      isSidebarOverPage: computed,
      // action
      restoreSidebar: action,
      setWindowNarrow: action,
      toggleSidebar: action,
      closeNarrowSidebar: action,
      toggleNarrowPanel: action,
      toggleExtendedProjectSidebar: action,
      toggleProfileSidebar: action,
    });
  }

  get sidebarCollapsed(): boolean {
    return this.isWindowNarrow ? this.narrowSidebarCollapsed : this.wideSidebarCollapsed;
  }

  get isSidebarOverPage(): boolean {
    return this.isWindowNarrow && !this.narrowSidebarCollapsed;
  }

  /**
   * Take the user's choice for a wide window back from the storage, whatever the window's width is now
   */
  restoreSidebar = () => {
    this.wideSidebarCollapsed = siteStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  };

  /**
   * Tell the store whether the window is narrow
   * @param isNarrow
   */
  setWindowNarrow = (isNarrow: boolean) => {
    this.isWindowNarrow = isNarrow;
    // the next narrow window starts with nothing over the page, however this one left it
    if (isNarrow) return;
    this.narrowSidebarCollapsed = true;
    this.isNarrowPanelOpen = false;
  };

  /**
   * Toggle the sidebar collapsed state: on a wide window the user's choice, which the storage keeps, else a narrow one's
   */
  toggleSidebar = () => {
    if (this.isWindowNarrow) {
      this.narrowSidebarCollapsed = !this.narrowSidebarCollapsed;
    } else {
      this.wideSidebarCollapsed = !this.wideSidebarCollapsed;
      siteStorage.setItem(SIDEBAR_COLLAPSED_KEY, this.wideSidebarCollapsed.toString());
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
   * Open or close the page's panel on a narrow window
   * @param isOpen
   */
  toggleNarrowPanel = (isOpen = !this.isNarrowPanelOpen) => {
    this.isNarrowPanelOpen = isOpen;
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
  };
}
