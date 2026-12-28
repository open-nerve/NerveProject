/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve types
import type { Module, ModuleStatus } from "@nerve/api-client";
// components
import { PowerKMembersMenu } from "@/components/power-k/menus/members";
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useModules } from "@/hooks/store/use-modules";
// local imports
import { PowerKModuleStatusMenu } from "./status-menu";

type MenuProps<Choice> = { module: Module; handleSelect: (choice: Choice) => void };

/** The page of a module's command (commands.tsx): Menu, of the address's module; nothing while the store has it not. */
function modulePage<Choice>(Menu: ComponentType<MenuProps<Choice>>) {
  return observer(function PowerKModulePage({ handleSelect }: TPowerKMenuProps<Choice>) {
    // navigation
    const { moduleId } = useParams();
    // store hooks
    const module = useModules().getModuleById(moduleId);

    return module ? <Menu module={module} handleSelect={handleSelect} /> : null;
  });
}

/**
 * Its members: of its project's those who are not its guests (as nerve takes a member) and whoever of it is no longer
 * one of those, each shown chosen while in it.
 */
export const PowerKModuleMembersPage = modulePage<string>(
  observer(function PowerKModuleMembersMenu({ module, handleSelect }) {
    const {
      project: { getProjectMemberIds },
    } = useMember();
    return (
      <PowerKMembersMenu
        projectId={module.project_id}
        handleSelect={handleSelect}
        userIds={getProjectMemberIds(module.project_id, false)}
        value={module.member_ids}
      />
    );
  })
);

/** Its status, the module's shown chosen. */
export const PowerKModuleStatusPage = modulePage<ModuleStatus>(({ module, handleSelect }) => (
  <PowerKModuleStatusMenu handleSelect={handleSelect} value={module.status} />
));
