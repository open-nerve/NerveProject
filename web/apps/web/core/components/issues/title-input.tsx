/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
import { AutosaveError, PreservedInput, useConfirmedAutosave } from "@/components/editor/use-confirmed-autosave";
import { observer } from "mobx-react";
import { Field, FieldError } from "@makeplane/propel/components/field";
import { TextArea } from "@makeplane/propel/components/text-area";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
// types
import { cn } from "@nerve/utils";
import type { TIssueOperations } from "./issue-detail/use-issue-operations";
import { fieldErrorKeys } from "@/lib/error-messages";
import { useRefusedFocus } from "@/lib/refused-focus";
import { useIssueDetailText } from "@/hooks/issue-detail/use-issue-detail-input";
import { useHandsFocus } from "@/hooks/use-hands-focus";
import { SessionChangedError } from "@/lib/auth/token-manager";

type IssueTitleInputProps = {
  disabled?: boolean;
  value: string | undefined | null;
  workspaceSlug: string;
  setIsSubmitting: (value: TNameDescriptionLoader) => void;
  issueOperations: Pick<TIssueOperations<{ name: string }>, "update" | "prepareUpdate">;
  projectId: string;
  issueId: string;
  containerClassName?: string;
};

export function IssueTitleInput(props: IssueTitleInputProps) {
  return (
    <IssueTitleInputContent key={JSON.stringify([props.workspaceSlug, props.projectId, props.issueId])} {...props} />
  );
}
const sameTitle = (left: string, right: string) => left === right;
const titleError = (name: string) => {
  const length = Array.from(name.trim()).length;
  return length === 0 ? "form.title.required" : length > 255 ? "errors.field.too_long" : undefined;
};
const IssueTitleInputContent = observer(function IssueTitleInputContent(props: IssueTitleInputProps) {
  const { disabled, value, workspaceSlug, setIsSubmitting, issueId, issueOperations, projectId, containerClassName } =
    props;
  const { t } = useTranslation();
  const [isLengthVisible, setIsLengthVisible] = useState(false);
  const inputId = useId();
  const retention = useIssueDetailText("title");
  const {
    value: title,
    unsaved,
    change,
    composition,
    failure,
    retry,
    paused,
    resume,
    discard,
  } = useConfirmedAutosave({
    initial: value ?? "",
    same: sameTitle,
    save: (name) => issueOperations.update(workspaceSlug, projectId, issueId, { name }).then((stored) => stored.name),
    prepareSave: () => {
      const update = issueOperations.prepareUpdate();
      return (name) => update(workspaceSlug, projectId, issueId, { name }).then((stored) => stored.name);
    },
    unsendable: (name) => {
      const message = titleError(name);
      return message ? { error: new Error(message) } : undefined;
    },
    status: setIsSubmitting,
    disabled,
    retention,
  });
  const currentFailure = failure?.error instanceof SessionChangedError ? undefined : failure;
  const fieldError = titleError(title) ?? fieldErrorKeys(currentFailure?.error).name;
  const fieldRef = useRefusedFocus<HTMLDivElement>(currentFailure);
  const field = () => fieldRef.current?.querySelector("textarea");
  const retryButton = useHandsFocus(field);
  const length = Array.from(title).length;

  if (disabled)
    return (
      <>
        <div className="text-20 font-medium whitespace-pre-line">{value}</div>
        {unsaved && <p role="status">{t("content_files.input.read_only")}</p>}
      </>
    );

  return (
    <div className="flex flex-col gap-1.5" ref={fieldRef}>
      <div className={cn("relative", containerClassName)}>
        <Field name="title" invalid={!!fieldError}>
          <div className="flex w-full">
            <TextArea
              size="2xl"
              surface="inline"
              autoResize
              rows={1}
              id={inputId}
              aria-label={t("issue.title.label")}
              disabled={disabled}
              value={title}
              onChange={(event) => change(event.target.value)}
              {...composition}
              placeholder={t("issue.title.label")}
              onFocus={() => setIsLengthVisible(true)}
              onBlur={() => {
                setIsLengthVisible(false);
                const trimmed = title.trim();
                if (trimmed && trimmed !== title) change(trimmed);
              }}
            />
          </div>
          {fieldError && (
            <FieldError size="2xl" match>
              {t(fieldError)}
            </FieldError>
          )}
        </Field>
        <div
          className={cn(
            "pointer-events-none absolute right-1 bottom-1 z-2 rounded-sm bg-surface-1 p-0.5 text-11 text-secondary opacity-0 transition-opacity",
            {
              "opacity-100": isLengthVisible,
            }
          )}
        >
          <span className={`${fieldError ? "text-danger-primary" : ""}`}>{length}</span>
          /255
        </div>
      </div>
      {paused && <PreservedInput reason={paused} resume={resume} discard={discard} field={field} />}
      {fieldError ? (
        currentFailure &&
        !paused && (
          <button type="button" ref={retryButton} onClick={retry}>
            {t("common.retry")}
          </button>
        )
      ) : (
        <AutosaveError failure={failure} retry={paused ? undefined : retry} field={field} />
      )}
    </div>
  );
});
