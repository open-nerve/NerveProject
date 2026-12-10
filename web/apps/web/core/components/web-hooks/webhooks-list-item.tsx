/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Link } from "react-router";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// local imports
import { WebhookActiveSwitch } from "./detail/active-switch";
import { useWebhookOwnerLine } from "./detail/webhook-owner";

type Props = {
  /** The slug of the workspace the route names, whose webhook this is. */
  workspaceSlug: string;
  webhook: Webhook;
};

/**
 * A webhook's row (M8 P4 spec 2.4, 2.5): its URL, which opens its page; whether it is on, or off and why, in short (its
 * page says it whole), and the switch that turns it on or off, which asks a caller who does not own it first (R1); and
 * its owner, the admin whose reads decide what it delivers: you, the caller, or a member of the workspace by name, or
 * an account no longer in it.
 */
export const WebhooksListItem = observer(function WebhooksListItem(props: Props) {
  const { workspaceSlug, webhook } = props;
  const { t } = useTranslation();
  const ownerLine = useWebhookOwnerLine(webhook, workspaceSlug);
  const status = webhook.is_active ? "on" : (webhook.disabled_reason ?? "off");

  return (
    <li className="space-y-1 rounded-lg border border-subtle bg-layer-2 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <Link to={`/${workspaceSlug}/settings/webhooks/${webhook.id}`} className="truncate text-body-sm-medium">
          {webhook.url}
        </Link>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-11 text-secondary">{t(`workspace_settings.settings.webhooks.status.${status}`)}</span>
          <WebhookActiveSwitch webhook={webhook} askFirst />
        </div>
      </div>
      {ownerLine && <p className="text-11 text-tertiary">{ownerLine}</p>}
    </li>
  );
});
