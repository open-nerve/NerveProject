/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import type { FC, FormEventHandler, RefObject } from "react";
import { useEffect } from "react";
import { observer } from "mobx-react";
import type { UseFormRegister } from "react-hook-form";
// nerve helpers
import { useOutsideClickDetector } from "@nerve/hooks";
// types

import { EIssueLayoutTypes } from "@nerve/types";
// hooks
import { useProject } from "@/hooks/store/use-project";
import useKeypress from "@/hooks/use-keypress";
// local imports
import type { TQuickAddIssueForm } from "../root";
import { CalendarQuickAddIssueForm } from "./calendar";
import { KanbanQuickAddIssueForm } from "./kanban";
import { ListQuickAddIssueForm } from "./list";
import { SpreadsheetQuickAddIssueForm } from "./spreadsheet";

export type TQuickAddIssueFormRoot = {
  isOpen: boolean;
  layout: EIssueLayoutTypes;
  projectId: string;
  ref: RefObject<HTMLFormElement | null>;
  error: string | undefined;
  pending: boolean;
  /** Whether something is written in it: only Escape closes it then, not a press beside it. */
  isWritten: boolean;
  /** Whether its name has the focus as it shows. */
  takesFocus: boolean;
  register: UseFormRegister<Pick<Issue, "name">>;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
};

export const QuickAddIssueFormRoot = observer(function QuickAddIssueFormRoot(props: TQuickAddIssueFormRoot) {
  const { isOpen, layout, projectId, ref, error, pending, isWritten, takesFocus, register, onSubmit, onClose } = props;
  // store hooks
  const { getProjectById } = useProject();
  // derived values
  const projectDetail = getProjectById(projectId);
  // one pressed elsewhere closes what is there: the peek, another group's row
  useKeypress("Escape", ({ target }) => {
    if (target instanceof Node && ref.current?.contains(target)) onClose();
  });
  useOutsideClickDetector(ref, onClose, false, !isWritten);
  // set focus on name input
  useEffect(() => {
    if (takesFocus) ref.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
  }, [ref, takesFocus]);

  if (!projectDetail) return <></>;

  const QUICK_ADD_ISSUE_FORMS: Record<EIssueLayoutTypes, FC<TQuickAddIssueForm>> = {
    [EIssueLayoutTypes.LIST]: ListQuickAddIssueForm,
    [EIssueLayoutTypes.KANBAN]: KanbanQuickAddIssueForm,
    [EIssueLayoutTypes.CALENDAR]: CalendarQuickAddIssueForm,
    [EIssueLayoutTypes.SPREADSHEET]: SpreadsheetQuickAddIssueForm,
  };

  const CurrentLayoutQuickAddIssueForm = QUICK_ADD_ISSUE_FORMS[layout] ?? null;

  if (!CurrentLayoutQuickAddIssueForm) return <></>;

  return (
    <CurrentLayoutQuickAddIssueForm
      ref={ref}
      isOpen={isOpen}
      projectDetail={projectDetail}
      error={error}
      pending={pending}
      register={register}
      onSubmit={onSubmit}
    />
  );
});
