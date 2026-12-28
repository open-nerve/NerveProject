/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueModalUse } from "./mode";
import type { IssueDescriptionLoadState, IssueFormCommand } from "./types";
// i18n
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// hooks
import { Switch } from "@makeplane/propel/components/switch";

type IssueFormFooterProps = {
  use: Pick<IssueModalUse, "isDraft" | "isStored" | "offersPublish" | "button">;
  canSaveDraft: boolean;
  descriptionLoadState: IssueDescriptionLoadState;
  /**
   * Whether lists are out by which the form checks what it holds of its project: of the project it opened with, for the
   * cycle and the modules a caller gave (P7a spec 2.6; re-73 M1); of one a draft was not opened in, for its assignees
   * and labels (useOwnOfProject). Until they answer, that is not yet what it may send, and it neither saves nor
   * publishes.
   */
  listsLoading: boolean;
  isCreateMoreToggleEnabled: boolean;
  onCreateMoreToggleChange: (value: boolean) => void;
  /** The command of the form that is out, which its button shows; all of them wait for it. */
  pending: IssueFormCommand | undefined;
  onClose: () => void;
  onSaveDraft: () => Promise<void>;
  onMoveToProjects: () => Promise<void>;
};

/** The form's buttons: create more, discard, save, save to drafts and publish. */
export function IssueFormFooter(props: IssueFormFooterProps) {
  const { t } = useTranslation();
  const {
    use: { isDraft, isStored, offersPublish, button },
    canSaveDraft,
    descriptionLoadState,
    listsLoading,
    isCreateMoreToggleEnabled,
    onCreateMoreToggleChange,
    pending,
    onClose,
    onSaveDraft,
    onMoveToProjects,
  } = props;

  return (
    <div className="flex items-center justify-end gap-4 border-t-[0.5px] border-subtle pt-6 pb-3">
      {!isStored && (
        <div className="inline-flex items-center gap-1.5">
          <Switch
            size="sm"
            checked={isCreateMoreToggleEnabled}
            onCheckedChange={onCreateMoreToggleChange}
            disabled={!!pending}
            aria-label={t("create_more")}
          />
          <span className="text-caption-sm-regular">{t("create_more")}</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <div>
          <Button variant="secondary" size="lg" disabled={!!pending} onClick={onClose}>
            {t("discard")}
          </Button>
        </div>
        <div>
          <Button
            variant={offersPublish ? "secondary" : "primary"}
            size="lg"
            type="submit"
            loading={pending === "save"}
            disabled={!!pending || descriptionLoadState !== "ready" || listsLoading}
          >
            {pending === "save" ? button.loading : button.default}
          </Button>
        </div>

        {!isStored && !isDraft && canSaveDraft && (
          <Button
            variant="secondary"
            type="button"
            size="lg"
            loading={pending === "save draft"}
            disabled={!!pending || descriptionLoadState !== "ready"}
            onClick={onSaveDraft}
          >
            {t("save_to_drafts")}
          </Button>
        )}

        {offersPublish && (
          <Button
            variant="primary"
            type="button"
            loading={pending === "publish"}
            onClick={onMoveToProjects}
            disabled={!!pending || descriptionLoadState !== "ready" || listsLoading}
            size="lg"
          >
            {t("add_to_project")}
          </Button>
        )}
      </div>
    </div>
  );
}
