/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
import { FirstRead, ReadGate } from "@/components/common/read-gate";
import { SettingsHeading } from "@/components/settings/heading";
// hooks
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import { DeleteWebhookModal } from "../delete-webhook-modal";
import { RegenerateSecretModal } from "../regenerate-secret-modal";
import { useRouteWebhook } from "../use-route-webhook";
import type { RouteWebhook } from "../use-route-webhook";
import { WebhookPingButton } from "./ping-button";
import { WebhookEditForm } from "./webhook-edit-form";
import { WebhookOwner } from "./webhook-owner";
import { WebhookStatus } from "./webhook-status";

/**
 * What a page of the route's webhook (its page, its delivery log's) shows until it has the webhook to show (M8 P4 spec
 * 2.5, R10): a wait while nerve has not answered; "not found", with the way back to the list, which says nothing of
 * where it is; why nerve could not read it, with a retry. None has an action.
 */
export function RouteWebhookFallback(props: { route: RouteWebhook; workspaceSlug: string | undefined }) {
  const { route, workspaceSlug } = props;
  const { t } = useTranslation();
  if (route.status === "failed") return <FirstRead reads={[route.read]} />;
  if (route.status === "not-found" && workspaceSlug !== undefined)
    return (
      <div className="flex flex-col items-start gap-2 py-8">
        <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.detail.not_found")}</p>
        <Link to={`/${workspaceSlug}/settings/webhooks`} className="text-13 text-accent-primary">
          {t("workspace_settings.settings.webhooks.detail.back")}
        </Link>
      </div>
    );
  return (
    <div className="grid h-full w-full place-items-center p-4">
      <LogoSpinner />
    </div>
  );
}

type Props = {
  /** The webhook the route names. */
  webhookId: string;
};

/**
 * A webhook's page (M8 P4 spec 2.5, 2.6, R1, R10), of the route's workspace's webhook alone (useRouteWebhook): its
 * owner, and for a caller who is not, what a change of his does to it, before anything he may change; whether it is
 * on, and the switch; its form; its test delivery and the way to its delivery log; a new secret; its deletion. Its
 * dialogs are its own state, so that another webhook's page (the route's key) opens with none. Until it has the
 * webhook, RouteWebhookFallback's, with no action; read again in vain, it stays, with what its form holds (ReadGate).
 */
export const WebhookDetail = observer(function WebhookDetail(props: Props) {
  const { webhookId } = props;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const route = useRouteWebhook(webhookId);
  const [dialog, setDialog] = useState<"regenerate" | "delete" | null>(null);

  if (!workspace || route.status !== "found")
    return <RouteWebhookFallback route={route} workspaceSlug={workspace?.slug} />;

  return (
    <div className="w-full space-y-8">
      <ReadGate reads={[route.read]} held={route.webhook}>
        {(webhook) => (
          <>
            <SettingsHeading
              title={t("workspace_settings.settings.webhooks.detail.title")}
              description={<span className="break-all">{webhook.url}</span>}
            />
            <WebhookOwner webhook={webhook} workspaceSlug={workspace.slug} />
            <WebhookStatus webhook={webhook} onRegenerate={() => setDialog("regenerate")} />
            <WebhookEditForm webhook={webhook} />
            <section className="flex flex-col items-start gap-2">
              <h4 className="text-h6-medium text-primary">
                {t("workspace_settings.settings.webhooks.deliveries.title")}
              </h4>
              <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.ping.description")}</p>
              <div className="flex items-center gap-4">
                <WebhookPingButton webhook={webhook} />
                <Link
                  to={`/${workspace.slug}/settings/webhooks/${webhook.id}/deliveries`}
                  className="text-13 text-accent-primary"
                >
                  {t("workspace_settings.settings.webhooks.deliveries.open")}
                </Link>
              </div>
            </section>
            <section className="flex flex-col items-start gap-2">
              <h4 className="text-h6-medium text-primary">
                {t("workspace_settings.settings.webhooks.detail.secret_title")}
              </h4>
              <p className="text-13 text-secondary">
                {t("workspace_settings.settings.webhooks.detail.secret_description")}
              </p>
              <Button variant="secondary" onClick={() => setDialog("regenerate")}>
                {t("workspace_settings.settings.webhooks.regenerate.action")}
              </Button>
            </section>
            <section className="flex flex-col items-start gap-2">
              <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.delete.description")}</p>
              <Button variant="error-outline" onClick={() => setDialog("delete")}>
                {t("workspace_settings.settings.webhooks.delete.action")}
              </Button>
            </section>
            <RegenerateSecretModal isOpen={dialog === "regenerate"} onClose={() => setDialog(null)} webhook={webhook} />
            <DeleteWebhookModal
              isOpen={dialog === "delete"}
              onClose={() => setDialog(null)}
              webhook={webhook}
              workspaceSlug={workspace.slug}
            />
          </>
        )}
      </ReadGate>
    </div>
  );
});
