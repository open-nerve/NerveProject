/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve imports
import { ISSUE_LAYOUTS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { EIssueLayoutTypes, TIssueLayout } from "@nerve/types";
import { cn } from "@nerve/utils";
// components
import { IssueLayoutIcon } from "@/components/issues/issue-layouts/layout-icon";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";

type Props = {
  layouts: EIssueLayoutTypes[];
  onChange: (layout: EIssueLayoutTypes) => void;
  selectedLayout: TIssueLayout | undefined;
  /** Stops the layouts (a view's page's draft being saved, P6a spec 2.7, R29); off unless given. */
  disabled?: boolean;
};

export function LayoutSelection(props: Props) {
  const { layouts, onChange, selectedLayout, disabled = false } = props;
  const { isMobile } = usePlatformOS();
  const { t } = useTranslation();
  const handleOnChange = (layoutKey: EIssueLayoutTypes) => {
    if (selectedLayout !== layoutKey) {
      onChange(layoutKey);
    }
  };

  return (
    <div className="flex items-center gap-1 rounded-md bg-layer-3 p-1">
      {ISSUE_LAYOUTS.map((layout) => {
        if (!layouts.includes(layout.key)) return null;
        return (
          <Tooltip key={layout.key} label={t(layout.i18n_title)} disabled={isMobile}>
            <button
              type="button"
              aria-label={t(layout.i18n_title)}
              aria-pressed={selectedLayout === layout.key}
              disabled={disabled}
              className={cn(
                "group grid h-5.5 w-7 place-items-center overflow-hidden rounded-sm transition-all hover:bg-layer-transparent-hover",
                {
                  "bg-layer-transparent-active hover:bg-layer-transparent-active": selectedLayout === layout.key,
                }
              )}
              onClick={() => handleOnChange(layout.key)}
            >
              <IssueLayoutIcon
                layout={layout.key}
                size={14}
                strokeWidth={2}
                className={`size-3.5 ${selectedLayout == layout.key ? "text-primary" : "text-secondary"}`}
              />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
