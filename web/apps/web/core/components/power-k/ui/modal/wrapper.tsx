/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { Command } from "cmdk";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// components
import { usePaletteHost } from "@/components/power-k/use-palette-host";
// lib
import type { TPowerKContext } from "@/lib/power-k/types";
// local imports
import type { TPowerKCommandsListProps } from "./commands-list";
import { powerKFilter } from "./filter";
import { PowerKModalFooter } from "./footer";
import { PowerKModalHeader } from "./header";

type Props = {
  commandsListComponent: ComponentType<TPowerKCommandsListProps>;
  context: TPowerKContext;
  isOpen: boolean;
  onClose: () => void;
};

/** The command palette: the commands' host (usePaletteHost) in a dialog, its search in the dialog's header. */
export const ProjectsAppPowerKModalWrapper = observer(function ProjectsAppPowerKModalWrapper(props: Props) {
  const { commandsListComponent: CommandsListComponent, context, isOpen, onClose } = props;
  const { t } = useTranslation();
  const { list, setIsWorkspaceLevel, handleKeyDown, shouldFilter } = usePaletteHost({ context, isOpen, onClose });

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={onClose}
      position={EModalPosition.TOP}
      width={EModalWidth.XXL}
      toastsFromTop={false}
      className="divide-opacity-10 flex flex-col items-center justify-center divide-y divide-subtle-1"
    >
      <ModalTitle className="sr-only">{t("power_k.title")}</ModalTitle>
      <Command
        // An exiting list must release Ctrl+K to the document opener, not consume it as Vim navigation.
        vimBindings={isOpen}
        filter={powerKFilter}
        shouldFilter={shouldFilter}
        // The exit animation can retain the search after close; only the open host owns its keys.
        onKeyDown={(event) => {
          if (isOpen) handleKeyDown(event);
        }}
        className="w-full"
      >
        <PowerKModalHeader
          context={context}
          isOpen={isOpen}
          onSearchChange={list.setSearchTerm}
          searchTerm={list.searchTerm}
        />
        <Command.List className="vertical-scrollbar scrollbar-sm max-h-96 overflow-scroll outline-none">
          <CommandsListComponent {...list} />
        </Command.List>
        {/* Footer hints */}
        <PowerKModalFooter
          isWorkspaceLevel={list.isWorkspaceLevel}
          projectId={context.params.projectId}
          onWorkspaceLevelChange={setIsWorkspaceLevel}
        />
      </Command>
    </ModalCore>
  );
});
