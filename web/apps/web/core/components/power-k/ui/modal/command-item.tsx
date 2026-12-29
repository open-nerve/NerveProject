/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { Command } from "cmdk";

import { TickOutline } from "@makeplane/propel/icons";
// nerve imports
import { cn } from "@nerve/utils";
// local imports
import { KeySequenceBadge, ShortcutBadge } from "./command-item-shortcut-badge";

type Props = {
  /** The command the item runs, by which the selection comes back to it from its page (KeepSelectionAtStart). */
  command?: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconNode?: React.ReactNode;
  isDisabled?: boolean;
  isSelected?: boolean;
  keySequence?: string;
  /**
   * The texts the search finds the item by, in place of its value (powerKFilter). cmdk takes an item's keywords anew
   * only when its value changes, so the item is keyed by them: new keywords (a cycle renamed while its list is open,
   * its id the same) make it anew, found by them, no longer by the old ones (re-77's re-review, m1).
   */
  keywords?: string[];
  label: string | React.ReactNode;
  onSelect: () => void;
  shortcut?: string;
  /** The item's value to cmdk, which keeps the list's selection by it: to its keys, two items of one value are one. */
  value?: string;
};

export function PowerKModalCommandItem(props: Props) {
  const {
    command,
    icon: Icon,
    iconNode,
    isDisabled,
    isSelected,
    keySequence,
    keywords,
    label,
    onSelect,
    shortcut,
    value,
  } = props;

  return (
    <Command.Item
      key={keywords?.join("\n")}
      data-command={command}
      value={value}
      keywords={keywords}
      onSelect={onSelect}
      // the focus stays in the search, for what is typed next: a press leaves it there, and a right press, which on
      // macOS selects the word under it, finds none to select
      onMouseDown={(event) => event.preventDefault()}
      className="select-none focus:outline-none"
      disabled={isDisabled}
    >
      <div
        className={cn("flex items-center gap-2 text-secondary", {
          "opacity-70": isDisabled,
        })}
      >
        {Icon && <Icon className="size-3.5 shrink-0" />}
        {iconNode}
        {label}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {isSelected && <TickOutline className="size-3 shrink-0 text-secondary" />}
        {keySequence && <KeySequenceBadge sequence={keySequence} />}
        {shortcut && <ShortcutBadge shortcut={shortcut} />}
      </div>
    </Command.Item>
  );
}
