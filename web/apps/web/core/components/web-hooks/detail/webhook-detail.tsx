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
import { ReadFailure } from "@/components/common/read-failure";
import { SettingsHeading } from "@/components/settings/heading";
// hooks
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import { DeleteWebhookModal } from "../delete-webhook-modal";
import { RegenerateSecretModal } from "../regenerate-secret-modal";
import { useRouteWebhook } from "../use-route-webhook";
import { WebhookEditForm } from "./webhook-edit-form";
import { WebhookOwner } from "./webhook-owner";
import { WebhookStatus } from "./webhook-status";

type Props = {
  /** The webhook the route names. */
  webhookId: string;
};

/**
 * A webhook's page (M8 P4 spec 2.5, R1, R10), of the route's workspace's webhook alone (useRouteWebhook): its owner,
 * and for a caller who is not, what a change of his does to it, before anything he may change; whether it is on, and
 * the switch; its form; a new secret; its deletion. Its dialogs are its own state, so that another webhook's page
 * (the route's key) opens with none. A webhook it cannot show is "not found", with the way back to the list and no
 * action; a wait while nerve has not answered, and why it could not with a retry, have no action either.
 */
export const WebhookDetail = observer(function WebhookDetail(props: Props) {
  const { webhookId } = props;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const route = useRouteWebhook(webhookId);
  const [dialog, setDialog] = useState<"regenerate" | "delete" | null>(null);

  if (!workspace || route.status === "loading")
    return (
      <div className="grid h-full w-full place-items-center p-4">
        <LogoSpinner />
      </div>
    );
  if (route.status === "not-found")
    return (
      <div className="flex flex-col items-start gap-2 py-8">
        <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.detail.not_found")}</p>
        <Link to={`/${workspace.slug}/settings/webhooks`} className="text-13 text-accent-primary">
          {t("workspace_settings.settings.webhooks.detail.back")}
        </Link>
      </div>
    );
  if (route.status === "failed") return <ReadFailure error={route.error} onRetry={route.retry} />;

  const { webhook } = route;
  return (
    <div className="w-full space-y-8">
      <SettingsHeading
        title={t("workspace_settings.settings.webhooks.detail.title")}
        description={<span className="break-all">{webhook.url}</span>}
      />
      <WebhookOwner webhook={webhook} workspaceSlug={workspace.slug} />
      <WebhookStatus webhook={webhook} onRegenerate={() => setDialog("regenerate")} />
      <WebhookEditForm webhook={webhook} />
      <section className="flex flex-col items-start gap-2">
        <h4 className="text-h6-medium text-primary">{t("workspace_settings.settings.webhooks.detail.secret_title")}</h4>
        <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.detail.secret_description")}</p>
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
    </div>
  );
});
