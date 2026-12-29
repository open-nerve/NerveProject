/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
// nerve imports
import type { Module } from "@nerve/api-client";
// local imports
import { ModuleStatusDropdown } from "../module-status-dropdown";

type Props = {
  module: Module;
  /** Whether the caller changes the module here (the sidebar's root decides it). */
  editable: boolean;
};

/**
 * The head of a module's progress sidebar (P6a spec 2.6): the module's status, which the caller changes there
 * while editable (ModuleStatusDropdown); its name and its description, plain text.
 */
export const ModuleSidebarHeader = observer(function ModuleSidebarHeader(props: Props) {
  const { module, editable } = props;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-5 pt-2">
        <ModuleStatusDropdown moduleId={module.id} editable={editable} />
      </div>
      <h4 className="w-full text-18 font-semibold wrap-break-word text-primary">{module.name}</h4>
      {module.description && (
        <p className="text-14 break-words whitespace-pre-wrap text-secondary">{module.description}</p>
      )}
    </div>
  );
});
