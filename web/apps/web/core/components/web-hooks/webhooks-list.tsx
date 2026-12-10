/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Webhook } from "@nerve/api-client";
// components
import { WebhooksListItem } from "./webhooks-list-item";

type Props = {
  /** The slug of the workspace the route names, whose webhooks these are. */
  workspaceSlug: string;
  /** Its webhooks, the newest first, as the store shows them. */
  webhooks: Webhook[];
};

/** A workspace's webhooks, a row each (M8 P4 spec 2.4). */
export function WebhooksList(props: Props) {
  const { workspaceSlug, webhooks } = props;
  return (
    <ul className="flex size-full flex-col gap-y-2 overflow-y-auto rounded-lg border border-subtle bg-layer-1 p-3">
      {webhooks.map((webhook) => (
        <WebhooksListItem key={webhook.id} workspaceSlug={workspaceSlug} webhook={webhook} />
      ))}
    </ul>
  );
}
