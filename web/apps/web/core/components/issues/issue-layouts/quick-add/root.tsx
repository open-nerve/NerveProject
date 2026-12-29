/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueCreate } from "@nerve/api-client";

import type { FC, FormEventHandler } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { runInAction } from "mobx";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import type { UseFormRegister } from "react-hook-form";
import { useForm } from "react-hook-form";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { AddOutline } from "@makeplane/propel/icons";
import { setToast, TOAST_TYPE } from "@nerve/propel/toast";
import { useUnsentForm } from "@/components/common/leave-guard";
import { followInSession, sessionGuard } from "@/lib/in-session";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useSending } from "@/hooks/use-sending";
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { useRefusedByTitle } from "@/hooks/use-late-refusal";
import { allows } from "@/lib/permissions";
import { useRefusedFocus } from "@/lib/refused-focus";
import type { Project } from "@nerve/api-client";
import type { EIssueLayoutTypes, IGroupByColumn } from "@nerve/types";
import { cn } from "@nerve/utils";
// local imports
import { QuickAddIssueFormRoot } from "./form/root";
import { useKeptTitles } from "./kept-titles";
import { CreateIssueToastActionItems } from "../../create-issue-toast-action-items";

type QuickAddValues = Pick<Issue, "name">;
type QuickAddPrefill = Partial<
  Pick<
    Issue,
    | "state_id"
    | "priority"
    | "assignee_ids"
    | "label_ids"
    | "start_date"
    | "target_date"
    | "parent_id"
    | "cycle_id"
    | "module_ids"
  >
>;

/**
 * A group's quick add's values (P7b spec 2.5, R12): the route's project's default state, then what the group's column
 * gives a new work item and, in a cell of a board's lane, what the lane gives: its state, priority, label, assignee,
 * cycle or module, None's nothing.
 */
export function useGroupQuickAddPrefill(column: IGroupByColumn, lane?: IGroupByColumn): QuickAddPrefill {
  const { projectId } = useParams();
  const defaultState = useProjectState()
    .getProjectStates(projectId)
    ?.find((state) => state.default);
  return { state_id: defaultState?.id, ...column.payload, ...lane?.payload };
}

export type TQuickAddIssueForm = {
  ref: React.RefObject<HTMLFormElement | null>;
  isOpen: boolean;
  projectDetail: Project;
  error: string | undefined;
  /** Whether nerve is making the work item: its name is read only then, and keeps the focus. */
  pending: boolean;
  register: UseFormRegister<QuickAddValues>;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export type TQuickAddIssueButton = {
  onClick: () => void;
};

type TQuickAddIssueRoot = {
  /** Business host identity, including equal-payload groups such as labels:none and assignees:none. */
  scopeKey?: string;
  isQuickAddOpen?: boolean;
  layout: EIssueLayoutTypes;
  prePopulatedData?: QuickAddPrefill;
  QuickAddButton?: FC<TQuickAddIssueButton>;
  customQuickAddButton?: React.ReactNode;
  containerClassName?: string;
  setIsQuickAddOpen?: (isOpen: boolean) => void;
  quickAddCallback?: (projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>;
};

const defaultValues: QuickAddValues = {
  name: "",
};

export const QuickAddIssueRoot = observer(function QuickAddIssueRoot(props: TQuickAddIssueRoot) {
  const { workspaceSlug, projectId } = useParams();
  const { rootIssueStore: root } = useIssueDetail();
  const role =
    workspaceSlug && projectId
      ? root.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId)
      : undefined;
  const identity = usePermissionIdentity(workspaceSlug, projectId);
  if (!workspaceSlug || !projectId || !root.active || !allows("issue.create", role)) return null;
  return (
    <QuickAddIssueScope
      key={JSON.stringify([
        workspaceSlug,
        projectId,
        identity,
        props.prePopulatedData,
        props.isQuickAddOpen,
        props.layout,
        props.scopeKey,
      ])}
      {...props}
      workspaceSlug={workspaceSlug}
      projectId={projectId}
    />
  );
});

const QuickAddIssueScope = observer(function QuickAddIssueScope(
  props: TQuickAddIssueRoot & { workspaceSlug: string; projectId: string }
) {
  const {
    isQuickAddOpen,
    layout,
    prePopulatedData,
    QuickAddButton,
    customQuickAddButton,
    containerClassName = "",
    setIsQuickAddOpen,
    quickAddCallback,
    scopeKey,
    workspaceSlug,
    projectId,
  } = props;
  // i18n
  const { t } = useTranslation();
  // states
  const [isOpen, setIsOpen] = useState(isQuickAddOpen ?? false);
  const keptTitles = useKeptTitles();
  // what a day gives tells it from another
  const group = JSON.stringify(scopeKey ?? prePopulatedData ?? null);
  const kept = keptTitles?.get(group);
  /** Whether it is open for the title kept, not by the user: the focus stays where he has it. */
  const [isRestored, setIsRestored] = useState(kept !== undefined);
  const { sending: pending, isOut, send } = useSending();
  const capture = usePermissionScope(workspaceSlug, projectId, JSON.stringify([isOpen, prePopulatedData]));
  const underName = useFormRefusal(["name"]);
  const refusedCreation = useRefusedByTitle("issue");
  // form info
  const {
    reset,
    getValues,
    setValue,
    handleSubmit,
    register,
    setError,
    formState: { errors, submitCount, isDirty },
  } = useForm<QuickAddValues>({ defaultValues, shouldFocusError: false });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);

  useEffect(() => {
    if (isQuickAddOpen !== undefined) {
      setIsOpen(isQuickAddOpen);
    }
  }, [isQuickAddOpen]);

  useEffect(() => {
    if (!isOpen && !isOut()) reset({ ...defaultValues });
  }, [isOpen, isOut, reset]);

  /** Whether the row, gone now, would take a title with it. */
  const isWritten = useRef(false);
  const handleIsOpen = (nextOpen: boolean) => {
    if (!nextOpen && isOut()) return;
    if (!nextOpen) isWritten.current = false;
    setIsRestored(nextOpen && kept !== undefined);
    if (isQuickAddOpen !== undefined && setIsQuickAddOpen) {
      setIsQuickAddOpen(nextOpen);
    } else {
      setIsOpen(nextOpen);
    }
  };

  const holdsTitle = isOpen && isDirty && !pending;
  useUnsentForm(holdsTitle, { close: () => handleIsOpen(false) });

  useLayoutEffect(() => {
    isWritten.current = holdsTitle;
  });
  useLayoutEffect(
    () => () => {
      if (isWritten.current) runInAction(() => keptTitles?.set(group, getValues("name")));
    },
    [keptTitles, group, getValues]
  );
  useLayoutEffect(() => {
    if (kept === undefined || isDirty) return;
    // whoever has it open draws it anew, open: that one has the title
    if (!isOpen) return handleIsOpen(true);
    setValue("name", kept, { shouldDirty: true });
  });
  // the list keeps it until the row holds it, which it does from the effects before this one
  useEffect(() => {
    if (holdsTitle) runInAction(() => keptTitles?.delete(group));
  }, [holdsTitle, keptTitles, group]);

  const onSubmitHandler = async (formData: QuickAddValues) => {
    const sameScope = capture();
    const sameSession = sessionGuard();
    const current = () => sameScope() && sameSession();
    if (!quickAddCallback || !current()) return;
    const refused = refusedCreation(formData.name, { workspaceSlug, projectID: projectId }, sameScope, (error) =>
      underName(error, (field, message) => setError(field, { type: "server", message }, { shouldFocus: false }))
    );
    // Only caller-owned editable values enter the existing create input contract.
    const { state_id, priority, assignee_ids, label_ids, start_date, target_date, parent_id, cycle_id, module_ids } =
      prePopulatedData ?? {};
    await send(() =>
      followInSession(
        () =>
          quickAddCallback(projectId, {
            ...formData,
            ...(state_id !== undefined && { state_id }),
            ...(priority !== undefined && { priority }),
            ...(assignee_ids !== undefined && { assignee_ids }),
            ...(label_ids !== undefined && { label_ids }),
            ...(start_date != null && { start_date }),
            ...(target_date != null && { target_date }),
            ...(parent_id != null && { parent_id }),
            ...(cycle_id != null && { cycle_id }),
            // a new work item is in no module unless given one: an empty set is as none given (P7b spec 2.5)
            ...(!!module_ids?.length && { module_ids }),
          }).then((issue) => {
            if (!issue) throw new Error(t("common.error.message"));
            return issue;
          }),
        {
          done: (issue) => {
            if (!current()) return;
            setToast({
              type: TOAST_TYPE.SUCCESS,
              title: t("common.success"),
              message: t("issue.create.success"),
              actionItems: <CreateIssueToastActionItems workspaceSlug={workspaceSlug} issueId={issue.id} />,
            });
            reset(defaultValues);
          },
          failed: refused,
        }
      )
    );
  };

  return (
    <div className={cn(containerClassName, errors.name?.message ? `border-danger-strong bg-danger-subtle` : ``)}>
      {isOpen ? (
        <>
          <QuickAddIssueFormRoot
            isOpen={isOpen}
            layout={layout}
            projectId={projectId}
            ref={formRef}
            error={errors.name?.message}
            pending={pending}
            isWritten={isDirty}
            takesFocus={!isRestored}
            register={register}
            onSubmit={handleSubmit(onSubmitHandler)}
            onClose={() => handleIsOpen(false)}
          />
          {pending && <div role="status">{t("issue.adding")}</div>}
        </>
      ) : (
        <>
          {QuickAddButton && <QuickAddButton onClick={() => handleIsOpen(true)} />}
          {customQuickAddButton && <>{customQuickAddButton}</>}
          {!QuickAddButton && !customQuickAddButton && (
            <button
              className="flex w-full cursor-pointer items-center gap-2 bg-layer-transparent px-2 py-3 hover:bg-layer-transparent-hover"
              onClick={() => handleIsOpen(true)}
            >
              <AddOutline className="h-3.5 w-3.5" />
              <span className="text-13 font-medium">{t("issue.new")}</span>
            </button>
          )}
        </>
      )}
    </div>
  );
});
