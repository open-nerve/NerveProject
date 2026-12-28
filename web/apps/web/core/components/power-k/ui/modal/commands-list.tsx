/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import type { TPowerKCommandConfig, TPowerKContext, TPowerKPage } from "@/lib/power-k/types";
import { PowerKModalDefaultPage } from "../pages/default";
import { PowerKModalSearchMenu } from "./search-menu";
import { KeepSelectionAtStart, type SelectionStart } from "./selection-start";

export type TPowerKCommandsListProps = {
  context: TPowerKContext;
  handleCommandSelect: (command: TPowerKCommandConfig) => void;
  /** Runs what a pick on the active command's page does. */
  handlePick: Parameters<TPowerKPage>[1];
  isWorkspaceLevel: boolean;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  start: RefObject<SelectionStart>;
  isOpen: boolean;
};

/** The active command's page; with none, the commands, or in a workspace what the search finds in it. */
export function ProjectsAppPowerKCommandsList(props: TPowerKCommandsListProps) {
  const { context, handleCommandSelect, handlePick, isWorkspaceLevel, searchTerm, setSearchTerm, start, isOpen } =
    props;
  const { activeCommand } = context;

  const searching = !!context.params.workspaceSlug && searchTerm.trim().length > 0;

  return (
    <>
      <KeepSelectionAtStart start={start} shows={JSON.stringify([activeCommand?.id, searchTerm])} />
      <PowerKModalSearchMenu
        context={context}
        isWorkspaceLevel={!context.params.projectId || isWorkspaceLevel}
        searchTerm={searchTerm}
        updateSearchTerm={setSearchTerm}
        isOpen={isOpen}
      />
      {activeCommand?.page(context, handlePick)}
      {!activeCommand && !searching && (
        <PowerKModalDefaultPage context={context} onCommandSelect={handleCommandSelect} />
      )}
    </>
  );
}
