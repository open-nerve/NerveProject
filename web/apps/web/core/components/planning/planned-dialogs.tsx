/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useNavigate, useParams, useSearchParams } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { AlertModalCore, EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// components
import { Translated } from "@/components/common/translated";
// hooks
import { useFollowedChange } from "@/hooks/use-followed-change";
// local imports
import type { Planned, PlannedDomain } from "./planned";

type Props<T extends Planned> = {
  domain: PlannedDomain<T>;
  isOpen: boolean;
  handleClose: () => void;
  /** The cycle or the module, as it was when the dialog was asked for. */
  planned: T | undefined;
  workspaceSlug: string;
  projectId: string;
};

/**
 * The dialog that archives an ended cycle, or a completed or cancelled module (P5a spec 2.5; P6a spec 2.6, R11), named
 * by its title, in the natural Tab order. It closes only once nerve has archived it, says so and goes to its domain's
 * list; refused, it stays and says nerve's reason. While the archive is out nothing closes it (Escape, the backdrop,
 * Cancel). Its follow-ups are those of the session it was sent in and of its page (useFollowedChange): once the page
 * has gone (a Back, another project), nerve's late answer reaches the store alone.
 */
export function ArchivePlannedDialog<T extends Planned>(props: Props<T>) {
  const { domain, isOpen, handleClose, planned, workspaceSlug, projectId } = props;
  // router
  const navigate = useNavigate();
  // nerve hooks
  const { t } = useTranslation();
  // hooks
  const { archive } = domain.useChanges();
  const { busy, send } = useFollowedChange();
  const { title, body, made } = domain.says.archive;

  const submit = async () => {
    if (!planned) return;
    await send(() => archive(planned.id), {
      done: () => {
        setToast({ type: TOAST_TYPE.SUCCESS, title: t(made.title), message: t(made.message) });
        handleClose();
        return navigate(`/${workspaceSlug}/projects/${projectId}/${domain.path}`);
      },
    });
  };

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={busy ? undefined : handleClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.LG}
    >
      <div className="px-5 py-4">
        <ModalTitle className="text-18 font-medium 2xl:text-20">{t(title, { name: planned?.name })}</ModalTitle>
        <p className="mt-3 text-13 text-secondary">{t(body)}</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="secondary" size="lg" onClick={handleClose} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button variant="primary" size="lg" onClick={() => void submit()} loading={busy}>
            {busy ? t("common.archiving") : t("archive")}
          </Button>
        </div>
      </div>
    </ModalCore>
  );
}

/**
 * The dialog that deletes a cycle or a module (P5a spec 2.5; P6a spec 2.6, R11). It closes only once nerve has deleted
 * it, says so and, when the page shows it (its own page, its preview), goes back to its domain's list; refused, it
 * stays and says nerve's reason. While the deletion is out nothing closes it; its follow-ups are the archive's
 * (ArchivePlannedDialog).
 */
export function DeletePlannedDialog<T extends Planned>(props: Props<T>) {
  const { domain, isOpen, handleClose, planned, workspaceSlug, projectId } = props;
  // router
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams] = useSearchParams();
  // nerve hooks
  const { t } = useTranslation();
  // hooks
  const { remove } = domain.useChanges();
  const { busy, send } = useFollowedChange();
  const { title, body, made } = domain.says.delete;

  const submit = async () => {
    if (!planned) return;
    const { param, peek } = domain.shown;
    const shownByPage = params[param] === planned.id || searchParams.get(peek) === planned.id;
    await send(() => remove(planned.id), {
      done: () => {
        setToast({ type: TOAST_TYPE.SUCCESS, title: t(made.title), message: t(made.message) });
        handleClose();
        if (shownByPage) return navigate(`/${workspaceSlug}/projects/${projectId}/${domain.path}`);
      },
    });
  };

  return (
    <AlertModalCore
      handleClose={handleClose}
      handleSubmit={() => void submit()}
      isSubmitting={busy}
      isOpen={isOpen}
      title={t(title)}
      primaryButtonText={{ default: t("delete"), loading: t("deleting") }}
      secondaryButtonText={t("cancel")}
      content={
        <Translated
          i18nKey={body}
          values={{ name: <span className="font-medium break-words text-primary">{planned?.name}</span> }}
        />
      }
    />
  );
}
