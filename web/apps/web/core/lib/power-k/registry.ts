/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, observable, makeObservable } from "mobx";
import type { TPowerKCommandConfig, TPowerKContext } from "./types";

/** The ways a command is run by keys: one key, keys in a row, or a key with Ctrl or Cmd, Alt or Shift held. */
const KEYS = ["shortcut", "keySequence", "modifierShortcut"] as const;
type Keys = (typeof KEYS)[number];

export interface IPowerKCommandRegistry {
  register(commands: TPowerKCommandConfig[]): void;
  // Retrieval
  getAllCommandsWithShortcuts(): TPowerKCommandConfig[];
  getVisibleCommands(ctx: TPowerKContext): TPowerKCommandConfig[];
  getSharedKeys(ctx: TPowerKContext): string[];
  // Shortcut lookup
  findByShortcut(ctx: TPowerKContext, key: string): TPowerKCommandConfig | undefined;
  findByKeySequence(ctx: TPowerKContext, sequence: string): TPowerKCommandConfig | undefined;
  beginsKeySequence(ctx: TPowerKContext, keys: string): boolean;
  findByModifierShortcut(ctx: TPowerKContext, shortcut: string): TPowerKCommandConfig | undefined;
}

/**
 * Stores the page's commands and provides lookup by shortcuts, search, etc.
 */
export class PowerKCommandRegistry implements IPowerKCommandRegistry {
  // observables
  private commands: TPowerKCommandConfig[] = [];

  constructor() {
    makeObservable<PowerKCommandRegistry, "commands">(this, {
      // observed as a whole: deeper, MobX would put a copy in place of each command, its icon another component every time
      commands: observable.ref,
      register: action,
    });
  }

  /** The commands of the page, in place of those registered before. */
  register(commands: TPowerKCommandConfig[]): void {
    this.commands = commands;
  }

  // ============================================================================
  // Retrieval
  // ============================================================================

  getAllCommandsWithShortcuts(): TPowerKCommandConfig[] {
    return this.commands.filter((command) => KEYS.some((kind) => command[kind]));
  }

  getVisibleCommands(ctx: TPowerKContext): TPowerKCommandConfig[] {
    return this.commands.filter((command) => this.isCommandVisible(command, ctx));
  }

  /** The keys that several of the visible commands have, each with those commands. They run the first of them alone. */
  getSharedKeys(ctx: TPowerKContext): string[] {
    const visible = this.getVisibleCommands(ctx);
    return KEYS.flatMap((kind) => {
      const ids = new Map<string, string[]>();
      for (const command of visible) {
        const keys = command[kind]?.toLowerCase();
        if (keys) ids.set(keys, [...(ids.get(keys) ?? []), command.id]);
      }
      return [...ids]
        .filter(([, sharing]) => sharing.length > 1)
        .map(([keys, sharing]) => `${keys}: ${sharing.join(", ")}`);
    });
  }

  // ============================================================================
  // Shortcut Lookup
  // ============================================================================

  findByShortcut(ctx: TPowerKContext, key: string): TPowerKCommandConfig | undefined {
    return this.find(ctx, "shortcut", key);
  }

  findByKeySequence(ctx: TPowerKContext, sequence: string): TPowerKCommandConfig | undefined {
    return this.find(ctx, "keySequence", sequence);
  }

  /** Whether the keys, pressed in a row, are a visible command's sequence or the beginning of one. */
  beginsKeySequence(ctx: TPowerKContext, keys: string): boolean {
    return this.commands.some(
      (command) =>
        command.keySequence?.toLowerCase().startsWith(keys.toLowerCase()) && this.isCommandVisible(command, ctx)
    );
  }

  findByModifierShortcut(ctx: TPowerKContext, shortcut: string): TPowerKCommandConfig | undefined {
    return this.find(ctx, "modifierShortcut", shortcut);
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private find(ctx: TPowerKContext, kind: Keys, keys: string): TPowerKCommandConfig | undefined {
    return this.commands.find(
      (command) => command[kind]?.toLowerCase() === keys.toLowerCase() && this.isCommandVisible(command, ctx)
    );
  }

  private isCommandVisible(command: TPowerKCommandConfig, ctx: TPowerKContext): boolean {
    // Check custom visibility function
    if (command.isVisible && !command.isVisible(ctx)) {
      return false;
    }

    // Check context type filtering
    if ("contextType" in command) {
      // Command requires specific context
      if (!ctx.activeContext || ctx.activeContext !== command.contextType) {
        return false;
      }

      if (!ctx.shouldShowContextBasedActions) {
        return false;
      }
    }

    return true;
  }
}
