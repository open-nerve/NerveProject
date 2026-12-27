/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// ui
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { Label } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";

type IssueLabelsListProps = {
  labels: (Label | undefined)[];
};

export function IssueLabelsList(props: IssueLabelsListProps) {
  const { labels } = props;
  const { t } = useTranslation();
  const { isMobile } = usePlatformOS();
  return (
    <Tooltip
      label={`${t("common.labels")}: ${labels.map((label) => label?.name).join(", ")}`}
      layout="stacked"
      disabled={isMobile}
    >
      <div className="flex h-full items-center gap-1 rounded-sm border-[0.5px] border-strong px-2 py-1 text-11 text-secondary">
        <span className="h-2 w-2 flex-shrink-0 rounded-full bg-accent-primary" />
        <span>{t("common.label_count", { count: labels.length })}</span>
      </div>
    </Tooltip>
  );
}
