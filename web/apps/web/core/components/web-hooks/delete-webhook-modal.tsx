/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { useNavigate } from "react-router";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { AlertModalCore } from "@nerve/ui";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  webhook: Webhook;
  /** The slug of the workspace the route names, whose list the page goes back to. */
  workspaceSlug: string;
};

/**
 * The dialog that deletes a webhook (M8 P4 spec 2.5): it takes nothing over, and says nothing of it. Once nerve has
 * deleted it, the page says so and goes back to the webhooks' list in its place (replace), so that Back does not open
 * the deleted one; refused, it stays and says nerve's reason. While the deletion is out nothing closes it. Its
 * follow-ups are those of the session it was sent in (followInSession) and of the webhook's page, not of this dialog:
 * the deletion takes the webhook out of the store, and its page, this dialog with it, shows it no more before nerve's
 * answer is followed (K12 (page) caught it). Its success is followed while the window's address is still the webhook's
 * page, a trailing slash too: once its user has left it (Back, another webhook), nerve's late answer reaches the store
 * alone, and nothing pulls him back. Not while a link of his is still pending (a route's loader or lazy module): the
 * window is still the webhook's page then, and the replace cancels his navigation (P5's, as drawnIsTheWindows says,
 * inbox/address.ts). Its refusal is said wherever he is, as a toast moves no one.
 */
export function DeleteWebhookModal(props: Props) {
  const { isOpen, onClose, webhook, workspaceSlug } = props;
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { deleteWebhook } = useWebhooks();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  const list = `/${workspaceSlug}/settings/webhooks`;
  // whether the window still shows the webhook's page, whatever the page has drawn since; the router matches its
  // address with trailing slashes too
  const onItsPage = () => window.location.pathname.replace(/\/+$/, "") === `${list}/${webhook.id}`;

  const submit = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    await followInSession(() => deleteWebhook(webhook), {
      done: () => {
        if (!onItsPage()) return;
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("toast.success"),
          message: t("workspace_settings.settings.webhooks.delete.done"),
        });
        return navigate(list, { replace: true });
      },
      failed: toastRefusal,
    });
    out.current = false;
    setBusy(false);
  };

  return (
    <AlertModalCore
      handleClose={onClose}
      handleSubmit={() => void submit()}
      isSubmitting={busy}
      isOpen={isOpen}
      title={t("workspace_settings.settings.webhooks.delete.title")}
      content={t("workspace_settings.settings.webhooks.delete.body")}
      primaryButtonText={{ default: t("delete"), loading: t("deleting") }}
      secondaryButtonText={t("cancel")}
    />
  );
}
