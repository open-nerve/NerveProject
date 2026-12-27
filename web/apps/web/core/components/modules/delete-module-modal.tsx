/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useNavigate, useParams, useSearchParams } from "react-router";
// nerve imports
import type { Module } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { AlertModalCore } from "@nerve/ui";
// components
import { Translated } from "@/components/common/translated";
// hooks
import { useModules } from "@/hooks/store/use-modules";
import { useFollowedChange } from "@/hooks/use-followed-change";

type Props = {
  isOpen: boolean;
  handleClose: () => void;
  /** The module to delete, as it was when the dialog was asked for. */
  module: Module | undefined;
  workspaceSlug: string;
  projectId: string;
};

/**
 * The dialog that deletes a module (P6a spec 2.6, R11). It closes only once nerve has deleted the module, says so and,
 * when the page shows the module (its own page, its preview: the address's peekModule), goes back to the modules' list;
 * refused, it stays and says nerve's reason. While the deletion is out nothing closes it (Escape, the backdrop,
 * Cancel). Its follow-ups are those of the session it was sent in (useFollowedChange) and of its page: once the page has
 * gone (a Back, another project), nerve's late answer reaches the store alone.
 */
export function DeleteModuleModal(props: Props) {
  const { isOpen, handleClose, module, workspaceSlug, projectId } = props;
  // router
  const navigate = useNavigate();
  const { moduleId: pageModuleId } = useParams();
  const [searchParams] = useSearchParams();
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { remove } = useModules();
  const { busy, send } = useFollowedChange();

  const submit = async () => {
    if (!module) return;
    const shownByPage = pageModuleId === module.id || searchParams.get("peekModule") === module.id;
    await send(() => remove(module.id), {
      done: () => {
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("project_module.action.delete.success.title"),
          message: t("project_module.action.delete.success.description"),
        });
        handleClose();
        if (shownByPage) return navigate(`/${workspaceSlug}/projects/${projectId}/modules`);
      },
    });
  };

  return (
    <AlertModalCore
      handleClose={handleClose}
      handleSubmit={() => void submit()}
      isSubmitting={busy}
      isOpen={isOpen}
      title={t("project_module.delete.title")}
      primaryButtonText={{ default: t("delete"), loading: t("deleting") }}
      secondaryButtonText={t("cancel")}
      content={
        <Translated
          i18nKey="project_module.delete.body"
          values={{ name: <span className="font-medium break-words text-primary">{module?.name}</span> }}
        />
      }
    />
  );
}
