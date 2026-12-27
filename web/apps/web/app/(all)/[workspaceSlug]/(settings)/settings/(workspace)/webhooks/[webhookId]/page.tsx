/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { PageHead } from "@/components/core/page-title";
import { SettingsBreadcrumbHeader } from "@/components/settings/breadcrumb-header";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { WebhookDetail } from "@/components/web-hooks/detail/webhook-detail";
// hooks
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import type { Route } from "./+types/page";

/**
 * A webhook's page (M8 P4 spec 2.5): the workspace's admin alone, whom the settings' layout lets in
 * (WORKSPACE_SETTINGS.webhooks), reads it. Its content is keyed by the route's webhook (M3 closeout §2), so that
 * another webhook's page, Back and Forward too, opens with none of this one's dialogs or what its form holds.
 */
function WebhookDetailsPage({ params }: Route.ComponentProps) {
  const { webhookId } = params;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const pageTitle = workspace
    ? `${workspace.name} - ${t("workspace_settings.settings.webhooks.detail.title")}`
    : undefined;

  return (
    <SettingsContentWrapper header={<SettingsBreadcrumbHeader scope="workspace" tab="webhooks" />}>
      <PageHead title={pageTitle} />
      <WebhookDetail key={webhookId} webhookId={webhookId} />
    </SettingsContentWrapper>
  );
}

export default observer(WebhookDetailsPage);
