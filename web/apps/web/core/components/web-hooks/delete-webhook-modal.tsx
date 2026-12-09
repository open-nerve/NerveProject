/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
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
 * follow-ups are those of the session it was sent in (followInSession) and of its page: once the page has gone (Back,
 * another webhook), nerve's late answer reaches the store alone.
 */
export function DeleteWebhookModal(props: Props) {
  const { isOpen, onClose, webhook, workspaceSlug } = props;
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { deleteWebhook } = useWebhooks();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const submit = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    await followInSession(() => deleteWebhook(webhook), {
      done: () => {
        if (!mounted.current) return;
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("toast.success"),
          message: t("workspace_settings.settings.webhooks.delete.done"),
        });
        return navigate(`/${workspaceSlug}/settings/webhooks`, { replace: true });
      },
      failed: (error) => {
        if (mounted.current) toastRefusal(error);
      },
    });
    out.current = false;
    if (mounted.current) setBusy(false);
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
