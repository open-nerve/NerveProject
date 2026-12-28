/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { useTranslation } from "@nerve/i18n";

/**
 * The key caps of a shortcut, one for each of its keys: "cmd+shift+," is ⌘, ⇧ and the comma on a Mac, and Ctrl, Shift
 * and the comma elsewhere, where the keys have names, each on one cap.
 */
const keyCapsOf = (shortcut: string): string[] => {
  const isMac = typeof window !== "undefined" && navigator.platform.toUpperCase().indexOf("MAC") >= 0;

  return shortcut.split("+").map((part) => {
    const lower = part.toLowerCase().trim();

    // Map to proper symbols
    switch (lower) {
      case "cmd":
      case "meta":
        return isMac ? "⌘" : "Ctrl";
      case "ctrl":
        return isMac ? "⌃" : "Ctrl";
      case "alt":
      case "option":
        return isMac ? "⌥" : "Alt";
      case "shift":
        return isMac ? "⇧" : "Shift";
      case "delete":
      case "backspace":
        return "⌫";
      case "enter":
      case "return":
        return "↵";
      case "space":
        return "Space";
      case "escape":
      case "esc":
        return "Esc";
      case "tab":
        return "Tab";
      case "arrowup":
      case "up":
        return "↑";
      case "arrowdown":
      case "down":
        return "↓";
      case "arrowleft":
      case "left":
        return "←";
      case "arrowright":
      case "right":
        return "→";
      case ",":
        return ",";
      case ".":
        return ".";
      default:
        return part.toUpperCase();
    }
  });
};

export function ShortcutBadge({ shortcut }: { shortcut: string | undefined }) {
  if (!shortcut) return null;

  return (
    <div className="pointer-events-none inline-flex shrink-0 items-center gap-1 font-medium select-none">
      {keyCapsOf(shortcut).map((cap) => (
        <kbd
          key={cap}
          className="inline-flex h-5 items-center justify-center rounded-sm border border-strong bg-surface-1 px-1.5 font-code text-10 font-medium text-tertiary"
        >
          {cap}
        </kbd>
      ))}
    </div>
  );
}

export function KeySequenceBadge({ sequence }: { sequence: string | undefined }) {
  const { t } = useTranslation();
  if (!sequence) return null;

  // the keys pressed so far, one more each time: the same key may come twice
  const pressed = Array.from(sequence, (_, index) => sequence.slice(0, index + 1));

  return (
    <div className="pointer-events-none inline-flex shrink-0 items-center gap-1 font-medium select-none">
      {pressed.map((keys) => (
        <React.Fragment key={keys}>
          <kbd className="inline-flex h-5 items-center justify-center rounded-sm border border-strong bg-surface-1 px-1.5 font-code text-10 font-medium text-tertiary">
            {keys.slice(-1).toUpperCase()}
          </kbd>
          {keys !== sequence && <span className="text-10 text-placeholder">{t("power_k.then")}</span>}
        </React.Fragment>
      ))}
    </div>
  );
}
