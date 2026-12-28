/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";

/** What marks a member whose access to the workspace is suspended, where the page names or lists him. */
export function SuspendedTag({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full bg-surface-2 px-2 py-0.5 text-11 font-medium whitespace-nowrap text-secondary",
        className
      )}
    >
      {t("workspace_settings.settings.members.suspended")}
    </span>
  );
}
