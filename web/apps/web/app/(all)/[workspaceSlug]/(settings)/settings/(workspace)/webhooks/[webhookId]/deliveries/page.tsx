/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { PageHead } from "@/components/core/page-title";
import { SettingsBreadcrumbHeader } from "@/components/settings/breadcrumb-header";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { WebhookDeliveries } from "@/components/web-hooks/deliveries/deliveries-list";
// hooks
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import type { Route } from "./+types/page";

/**
 * A webhook's delivery log (M8 P4 spec 2.6): the workspace's admin alone, whom the settings' layout lets in
 * (WORKSPACE_SETTINGS.webhooks: the gate reads /settings/webhooks of its path), reads it. Its content is keyed by the
 * route's webhook (M3 closeout §2), so that another webhook's log, Back and Forward too, opens with nothing of this one's.
 */
function WebhookDeliveriesPage({ params }: Route.ComponentProps) {
  const { webhookId } = params;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const pageTitle = workspace
    ? `${workspace.name} - ${t("workspace_settings.settings.webhooks.deliveries.title")}`
    : undefined;

  return (
    <SettingsContentWrapper header={<SettingsBreadcrumbHeader scope="workspace" tab="webhooks" />}>
      <PageHead title={pageTitle} />
      <WebhookDeliveries key={webhookId} webhookId={webhookId} />
    </SettingsContentWrapper>
  );
}

export default observer(WebhookDeliveriesPage);
