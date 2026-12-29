/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { EmptyStateCompact } from "@nerve/propel/empty-state";
// components
import { ReadGate } from "@/components/common/read-gate";
import { PageHead } from "@/components/core/page-title";
import { SettingsBreadcrumbHeader } from "@/components/settings/breadcrumb-header";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { WebhookSettingsLoader } from "@/components/ui/loader/settings/web-hook";
import { CreateWebhookModal } from "@/components/web-hooks/create-webhook-modal";
import { useWebhooksFetch } from "@/components/web-hooks/use-webhooks-fetch";
import { WebhooksList } from "@/components/web-hooks/webhooks-list";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";

/**
 * A workspace's webhooks (M8 P4 spec 2.4): the workspace is the route's (useRouteWorkspace), whose admin alone the
 * settings' layout lets in (WORKSPACE_SETTINGS.webhooks) and the page fetches them for (useWebhooksFetch): that there
 * are none with the way to create one, or the list (ReadGate). The dialog that creates one is no part of what waits for
 * them: read again or not, it stays, with what it holds or the secret it shows once.
 */
function WebhooksListPage() {
  const [creating, setCreating] = useState(false);
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const { webhooksOf } = useWebhooks();
  const read = useWebhooksFetch();
  const webhooks = workspace ? webhooksOf(workspace.slug) : undefined;

  const pageTitle = workspace ? `${workspace.name} - ${t("workspace_settings.settings.webhooks.title")}` : undefined;
  return (
    <SettingsContentWrapper header={<SettingsBreadcrumbHeader scope="workspace" tab="webhooks" />}>
      <PageHead title={pageTitle} />
      <div className="w-full">
        <CreateWebhookModal isOpen={creating} onClose={() => setCreating(false)} />
        <SettingsHeading
          title={t("workspace_settings.settings.webhooks.title")}
          description={t("workspace_settings.settings.webhooks.description")}
          control={
            <Button variant="primary" size="lg" onClick={() => setCreating(true)}>
              {t("workspace_settings.settings.webhooks.add_webhook")}
            </Button>
          }
        />
        <div className="mt-4 space-y-4">
          <ReadGate reads={[read]} held={webhooks} loader={<WebhookSettingsLoader />}>
            {(held) =>
              held.length === 0 ? (
                <EmptyStateCompact
                  assetKey="webhook"
                  title={t("settings_empty_state.webhooks.title")}
                  description={t("settings_empty_state.webhooks.description")}
                  actions={[
                    { label: t("settings_empty_state.webhooks.cta_primary"), onClick: () => setCreating(true) },
                  ]}
                  align="start"
                  rootClassName="py-20"
                />
              ) : (
                workspace && <WebhooksList workspaceSlug={workspace.slug} webhooks={held} />
              )
            }
          </ReadGate>
        </div>
      </div>
    </SettingsContentWrapper>
  );
}

export default observer(WebhooksListPage);
