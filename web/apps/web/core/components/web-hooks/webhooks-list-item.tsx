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
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";

type Props = {
  /** The slug of the workspace the route names, whose webhook this is. */
  workspaceSlug: string;
  webhook: Webhook;
};

/**
 * A webhook's row (M8 P4 spec 2.4): its URL, which opens its page; whether it is on, or off and why, in short (its page
 * says it whole); and its owner, the admin whose reads decide what it delivers: you, the caller, or a member of the
 * workspace by name, or an account no longer in it.
 */
export const WebhooksListItem = observer(function WebhooksListItem(props: Props) {
  const { workspaceSlug, webhook } = props;
  const { t } = useTranslation();
  const { data: user } = useUser();
  const {
    workspace: { getMemberships },
  } = useMember();

  const memberships = getMemberships(workspaceSlug);
  const owner = memberships?.[webhook.owner_id];
  let ownerText: string | null = null;
  if (webhook.owner_id === user?.id) ownerText = t("workspace_settings.settings.webhooks.owner.you");
  else if (owner?.is_active)
    ownerText = t("workspace_settings.settings.webhooks.owner.named", { name: owner.member.display_name });
  else if (memberships) ownerText = t("workspace_settings.settings.webhooks.owner.left");
  const status = webhook.is_active ? "on" : (webhook.disabled_reason ?? "off");

  return (
    <li className="space-y-1 rounded-lg border border-subtle bg-layer-2 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <Link to={`/${workspaceSlug}/settings/webhooks/${webhook.id}`} className="truncate text-body-sm-medium">
          {webhook.url}
        </Link>
        <span className="shrink-0 text-11 text-secondary">
          {t(`workspace_settings.settings.webhooks.status.${status}`)}
        </span>
      </div>
      {ownerText && <p className="text-11 text-tertiary">{ownerText}</p>}
    </li>
  );
});
