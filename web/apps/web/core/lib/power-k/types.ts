/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType, ReactNode } from "react";
import type { NavigateFunction, Params } from "react-router";

export type TPowerKContextType = "work-item" | "cycle" | "module";

export type TPowerKContext = {
  // Route information
  params: Params;
  // The command whose page is open
  activeCommand: TPowerKPageCommand | null;
  // Active context
  activeContext: TPowerKContextType | null;
  shouldShowContextBasedActions: boolean;
  setShouldShowContextBasedActions: (shouldShowContextBasedActions: boolean) => void;
  // Navigation
  navigate: NavigateFunction;
  // UI control
  closePalette: () => void;
  setActiveCommand: (command: TPowerKPageCommand | null) => void;
};

/**
 * Draws a command's page to pick from. What a pick does goes through pick, by which the host runs it while it is open
 * and then closes as the command says. pageOf makes one of a menu and of what the command does with the menu's pick.
 */
export type TPowerKPage = (ctx: TPowerKContext, pick: (act: () => void | Promise<void>) => void) => ReactNode;

export type TPowerKCommandGroup =
  | "contextual"
  | "navigation"
  | "create"
  | "general"
  | "settings"
  | "help"
  | "account"
  | "miscellaneous"
  | "preferences";

export type TPowerKCommandConfig = {
  // Identity
  id: string;
  i18n_title: string;
  icon?: ComponentType<{ className?: string }>;
  iconNode?: ReactNode;

  // Shortcuts (ONE of these)
  shortcut?: string; // Single key: "c", "p", "s"
  keySequence?: string; // Sequence: "gm", "op", "oc"
  modifierShortcut?: string; // With modifiers: "cmd+k", "cmd+delete", "cmd+shift+,"
  isShortcutOnly?: boolean; // Run by its shortcut alone: no list to pick from has it

  // Visibility & Context
  closeOnSelect: boolean; // Whether to close the palette after selection

  // Conditions
  isVisible: (ctx: TPowerKContext) => boolean; // Dynamic visibility
  isEnabled: (ctx: TPowerKContext) => boolean; // Dynamic enablement
} & (
  | {
      group: Extract<TPowerKCommandGroup, "contextual">; // For UI grouping
      contextType: TPowerKContextType; // Only show when this context is active
    }
  | {
      group: Exclude<TPowerKCommandGroup, "contextual">;
    }
) &
  (
    | {
        type: "change-page";
        i18n_placeholder: string; // Of the search over the page
        page: TPowerKPage; // Opens selection page
      }
    | {
        type: "action";
        action: (ctx: TPowerKContext) => void | Promise<void>; // Direct action
      }
  );

/** A command that opens a page to pick from. */
export type TPowerKPageCommand = Extract<TPowerKCommandConfig, { type: "change-page" }>;
