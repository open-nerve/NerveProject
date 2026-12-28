/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** A row of the list of webhooks, while it loads. */
export function WebhookSettingsLoader() {
  return (
    <span className="flex items-center justify-between gap-4 border-b border-subtle px-3.5 py-[18px]">
      <span className="h-5 w-36 rounded-sm bg-layer-1" />
      <span className="h-6 w-12 rounded-sm bg-layer-1" />
    </span>
  );
}
