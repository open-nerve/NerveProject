/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Webhook } from "@nerve/api-client";

/**
 * Whether the account userId names owns the webhook: the admin whose reads decide what it delivers (M8 design 3.6).
 * The one rule of every page that asks; a caller not read yet (no userId) owns none.
 */
export function ownedBy(webhook: Pick<Webhook, "owner_id">, userId: string | undefined): boolean {
  return webhook.owner_id === userId;
}
