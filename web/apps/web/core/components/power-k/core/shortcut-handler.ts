/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isComposing } from "@nerve/utils";
import type { IPowerKCommandRegistry } from "./registry";
import type { TPowerKCommandConfig, TPowerKContext } from "./types";

/** The punctuation keys by their code, each by the character it types without Shift on a US keyboard. */
const PUNCTUATION: Record<string, string> = {
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};

/** A punctuation mark, a digit or a symbol: neither a letter nor a space, nor a key that types nothing ("Backspace"). */
const MARK = /^[^\p{L}\s]$/u;

/**
 * The modifier shortcuts a key press may be, e.g. "cmd+b", "cmd+shift+,", "cmd+backspace": it is the first of them that
 * a command has. A key is named by what it types on the user's keyboard, not by where a US one has it: the key of a US
 * "/" types "-" on a German keyboard, whose Ctrl+- is the browser's zoom. Shift, though, makes another character of a
 * punctuation key or a digit: with it, such a key is named by its code first ("<" is "shift+,"), then by the character
 * it typed, with Shift, or without it, held only to type that character ("/" is Shift+7 on a German keyboard).
 */
function modifierShortcutsOf(e: KeyboardEvent): string[] {
  const held: string[] = [];
  if (e.ctrlKey || e.metaKey) held.push("cmd");
  if (e.altKey) held.push("alt");
  const withHeld = (...keys: string[]) => [...held, ...keys].join("+");

  const key = e.key === " " ? "space" : e.key.toLowerCase();
  if (!e.shiftKey) return [withHeld(key)];
  if (!MARK.test(e.key)) return [withHeld("shift", key)];
  const unshifted = PUNCTUATION[e.code] ?? /^Digit(\d)$/.exec(e.code)?.[1];
  return [...(unshifted ? [withHeld("shift", unshifted)] : []), withHeld("shift", key), withHeld(key)];
}

/**
 * Checks if the event target is a typing-focused element
 */
function isTypingInInput(target: EventTarget | null): boolean {
  if (!target) return false;

  if (target instanceof HTMLInputElement) return true;
  if (target instanceof HTMLTextAreaElement) return true;

  const element = target as Element;
  if (element.classList?.contains("ProseMirror")) return true;

  // "", "true" and "plaintext-only" all edit; an element that says nothing is as the one around it
  const editing = element.closest?.("[contenteditable]")?.getAttribute("contenteditable");
  return editing != null && editing.toLowerCase() !== "false";
}

/**
 * Whether the event's target is in an open dialog, menu or list. Escape, which closes that one, and the keys that type a
 * character are its own (a menu goes to the item so named): the page behind it takes none of them.
 */
export function isInOverlay(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[role="dialog"], [role="menu"], [role="listbox"]') !== null;
}

/**
 * Global shortcut handler
 * Handles all keyboard shortcuts: single keys, sequences, and modifiers
 */
export class ShortcutHandler {
  private sequence = "";
  private sequenceTimeout: number | null = null;
  private registry: IPowerKCommandRegistry;
  private getContext: () => TPowerKContext;
  private openPalette: () => void;
  private isEnabled = true;

  constructor(registry: IPowerKCommandRegistry, getContext: () => TPowerKContext, openPalette: () => void) {
    this.registry = registry;
    this.getContext = getContext;
    this.openPalette = openPalette;
  }

  /**
   * Main keyboard event handler
   */
  handleKeyDown = (e: KeyboardEvent): void => {
    // React hydrates at document; another listener on that node can receive a host-consumed key.
    if (!this.isEnabled || e.defaultPrevented || isComposing(e)) return;
    // The browser's autofill sends a keydown that names no key
    if (!e.key) return;

    const key = e.key.toLowerCase();
    const isHeld = e.metaKey || e.ctrlKey || e.altKey;

    // Special: Cmd+K always opens command palette
    if ((e.metaKey || e.ctrlKey) && key === "k") {
      e.preventDefault();
      this.openPalette();
      return;
    }

    // Don't handle shortcuts when typing in inputs (except Cmd+K)
    if (isTypingInInput(e.target)) {
      return;
    }

    // Single keys, sequences and letters with Shift are typed, so an open dialog, menu or list keeps them
    if (!isHeld && isInOverlay(e.target)) {
      return;
    }

    // Handle modifier shortcuts (Cmd+Delete, Cmd+Shift+,, etc.). Shift alone is one with a letter; with a mark it is only
    // how the keyboard types it ("/" is Shift+7 on a German one)
    if (isHeld || (e.shiftKey && !MARK.test(e.key))) {
      this.handleModifierShortcut(e);
      return;
    }

    // Handle single key shortcuts and sequences (c, p, gm, op, etc.)
    this.handleKeyOrSequence(e, key);
  };

  /**
   * Handle modifier shortcuts (Cmd+X, Cmd+Shift+X, etc.)
   */
  private handleModifierShortcut(e: KeyboardEvent): void {
    const ctx = this.getContext();
    const command = modifierShortcutsOf(e)
      .map((shortcut) => this.registry.findByModifierShortcut(ctx, shortcut))
      .find((found) => found !== undefined);

    if (command && this.canExecuteCommand(command)) {
      e.preventDefault();
      this.executeCommand(command);
    }
  }

  /**
   * Handle single key shortcuts or build sequences (c, gm, op, etc.)
   */
  private handleKeyOrSequence(e: KeyboardEvent, key: string): void {
    // A key named by a word types no character (Escape, Tab, an arrow): it is in no sequence, and ends the one begun
    if (key.length > 1) {
      this.resetSequence();
      return;
    }

    // Add key to sequence. A key that no sequence goes on with begins anew, so that a wrong key spoils none after it
    const ctx = this.getContext();
    const sequence = this.sequence + key;
    this.sequence = this.registry.beginsKeySequence(ctx, sequence) ? sequence : key;

    // Check if sequence matches a command (e.g., "gm", "op")
    const sequenceCommand = this.registry.findByKeySequence(ctx, this.sequence);
    if (sequenceCommand && this.canExecuteCommand(sequenceCommand)) {
      e.preventDefault();
      this.executeCommand(sequenceCommand);
      this.resetSequence();
      return;
    }

    // If sequence is one character, check for single-key shortcut
    if (this.sequence.length === 1) {
      const singleKeyCommand = this.registry.findByShortcut(ctx, key);
      if (singleKeyCommand && this.canExecuteCommand(singleKeyCommand)) {
        e.preventDefault();
        this.executeCommand(singleKeyCommand);
        this.resetSequence();
        return;
      }
    }

    // Reset sequence after 1 second of no typing
    this.scheduleSequenceReset();
  }

  /**
   * Schedule sequence reset
   */
  private scheduleSequenceReset(): void {
    if (this.sequenceTimeout) {
      window.clearTimeout(this.sequenceTimeout);
    }

    this.sequenceTimeout = window.setTimeout(() => {
      this.resetSequence();
    }, 1000);
  }

  /**
   * Reset key sequence
   */
  private resetSequence(): void {
    this.sequence = "";
    if (this.sequenceTimeout) {
      window.clearTimeout(this.sequenceTimeout);
      this.sequenceTimeout = null;
    }
  }

  /**
   * Check if command can be executed
   */
  private canExecuteCommand(command: TPowerKCommandConfig): boolean {
    const ctx = this.getContext();

    // Check visibility
    if (command.isVisible && !command.isVisible(ctx)) {
      return false;
    }

    // Check enablement
    if (command.isEnabled && !command.isEnabled(ctx)) {
      return false;
    }

    // Check context type requirement
    if ("contextType" in command) {
      if (!ctx.activeContext || ctx.activeContext !== command.contextType) {
        return false;
      }
    }

    return true;
  }

  /**
   * Execute a command
   */
  private executeCommand(command: TPowerKCommandConfig): void {
    const ctx = this.getContext();

    if (command.type === "action") {
      // Direct action
      command.action(ctx);
    } else if (command.type === "change-page") {
      // Opens a selection page - open palette and set active page
      this.openPalette();
      ctx.setActiveCommand(command);
      ctx.setActivePage(command.page);
    }
  }

  /**
   * Cleanup
   */
  destroy(): void {
    this.resetSequence();
    this.isEnabled = false;
  }
}
