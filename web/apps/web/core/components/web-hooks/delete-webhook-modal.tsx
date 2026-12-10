/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { matchPath, useNavigate } from "react-router";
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
import { idle, useRouterNow } from "@/lib/router-now";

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
 * answer is followed (K12 (page) caught it). Its success is followed while the router is, as the answer comes, at rest
 * on the webhook's page as it matches it (any case, a trailing slash too, never a page under it; M8 P5 spec §2.11, R8):
 * once its user has left it (Back, another webhook, its deliveries), nerve's late answer reaches the store alone, and
 * nothing pulls him back; while a link of his is pending (a route's loader or module not in yet), the router still on
 * the webhook's page, the replace would cancel his navigation, and nothing is said or moved either. The router, not
 * the window: it has his navigation before the window does, and a router in memory has an address of its own. Its
 * refusal is said wherever he is, as a toast moves no one.
 */
export function DeleteWebhookModal(props: Props) {
  const { isOpen, onClose, webhook, workspaceSlug } = props;
  const navigate = useNavigate();
  const now = useRouterNow();
  const { t } = useTranslation();
  const { deleteWebhook } = useWebhooks();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  const list = `/${workspaceSlug}/settings/webhooks`;
  // whether the router is now at rest on the webhook's page, whatever the page has drawn since (idle, M8 P5 spec
  // §2.11): by the router's own rule (matchPath, as its routes match), in any case and with any trailing slashes, never
  // a page under it (end). The pattern is the workspace's slug the route named (a-z, 0-9, "_", "-") and the webhook's
  // UUID, neither with a character matchPath reads (":", "*", "?"); M8 P5 spec §2.2
  const onItsPage = () => {
    const state = now();
    return (
      idle(state) &&
      matchPath({ path: `${list}/${webhook.id}`, caseSensitive: false, end: true }, state.location.pathname) !== null
    );
  };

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
