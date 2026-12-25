/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
// nerve imports
import { ISSUE_ORDER_BY_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { TIssueOrderByOptions } from "@nerve/types";
// helpers
import { cn } from "@nerve/utils";
// components
import { Translated } from "@/components/common/translated";

type Props = {
  dragColumnOrientation: "justify-start" | "justify-center" | "justify-end";
  canOverlayBeVisible: boolean;
  orderBy: TIssueOrderByOptions | undefined;
  isDraggingOverColumn: boolean;
};

export function GroupDragOverlay(props: Props) {
  const { dragColumnOrientation, canOverlayBeVisible, orderBy, isDraggingOverColumn } = props;
  // hooks
  const { t } = useTranslation();
  // refs
  const messageContainerRef = useRef<HTMLDivElement>(null);

  const shouldOverlayBeVisible = isDraggingOverColumn && canOverlayBeVisible;
  const orderKey = ISSUE_ORDER_BY_OPTIONS.find((option) => option.key === orderBy)?.titleTranslationKey;

  return (
    <div
      ref={messageContainerRef}
      className={cn(
        `absolute top-0 left-0 h-full w-full items-center rounded-sm bg-layer-1/85 text-13 font-medium text-tertiary ${dragColumnOrientation}`,
        {
          "z-2 flex flex-col border-[1px] border-strong": shouldOverlayBeVisible,
        },
        { hidden: !shouldOverlayBeVisible }
      )}
    >
      <div
        className={cn("my-8 flex flex-col items-center rounded-sm p-3", {
          "text-secondary": shouldOverlayBeVisible,
        })}
      >
        {orderKey && (
          <span>
            <Translated
              i18nKey="issue.drag.ordered_by"
              values={{ order: <span className="font-semibold">{t(orderKey)}</span> }}
            />
          </span>
        )}
        <span>{t("issue.drag.drop_to_move")}</span>
      </div>
    </div>
  );
}
