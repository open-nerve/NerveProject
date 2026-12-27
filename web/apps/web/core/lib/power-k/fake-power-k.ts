/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactElement, ReactNode } from "react";
import type { TPowerKCommandConfig, TPowerKContext, TPowerKPage, TPowerKPageCommand } from "./types";

/** What a host gives its commands on a page of no workspace, no command's page open, but as given says. */
export const contextOf = (given: Partial<TPowerKContext> = {}): TPowerKContext => ({
  params: {},
  activeCommand: null,
  activeContext: null,
  shouldShowContextBasedActions: true,
  setShouldShowContextBasedActions: () => {},
  navigate: () => {},
  closePalette: () => {},
  setActiveCommand: () => {},
  ...given,
});

/** A command of that id, offered everywhere, that opens page. */
export const pageCommandOf = (id: string, page: TPowerKPage = () => null): TPowerKPageCommand => ({
  id,
  i18n_title: id,
  group: "general",
  type: "change-page",
  i18n_placeholder: id,
  page,
  closeOnSelect: true,
  isVisible: () => true,
  isEnabled: () => true,
});

/** What the command does with a pick of value in its page's menu, run as an open host runs it. */
export function pickOn(command: TPowerKCommandConfig, value: unknown, ctx: TPowerKContext): void | Promise<void> {
  if (command.type !== "change-page") throw new Error(`${command.id} has no page`);
  let done: void | Promise<void> = undefined;
  const page = command.page(ctx, (act) => {
    done = act();
  }) as ReactElement<{ handleSelect: (choice: unknown) => void }>;
  page.props.handleSelect(value);
  return done;
}

/** The command's page as an open host draws it, its picks run. */
export function pageOfCommand(command: TPowerKCommandConfig, ctx: TPowerKContext): ReactNode {
  if (command.type !== "change-page") throw new Error(`${command.id} has no page`);
  return command.page(ctx, (act) => void act());
}
