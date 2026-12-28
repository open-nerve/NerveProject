/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType } from "react";
import type { TPowerKContext, TPowerKPage } from "@/lib/power-k/types";

/** What the menu of a command's page is given: where it is opened, and what takes its pick. */
export type TPowerKMenuProps<Choice> = {
  context: TPowerKContext;
  handleSelect: (choice: Choice) => void;
};

/**
 * A command's page: Menu, and what the command does with a pick of it. This is where the two meet, of one Choice, so
 * that a command is only handed what its menu hands over.
 */
export function pageOf<Choice>(
  Menu: ComponentType<TPowerKMenuProps<Choice>>,
  onSelect: (choice: Choice, ctx: TPowerKContext) => void | Promise<void>
): TPowerKPage {
  return (ctx, pick) => <Menu context={ctx} handleSelect={(choice) => pick(() => onSelect(choice, ctx))} />;
}
