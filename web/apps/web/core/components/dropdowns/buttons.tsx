/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { getButtonStyling } from "@nerve/propel/button";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { cn } from "@nerve/utils";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { BACKGROUND_BUTTON_VARIANTS, BORDER_BUTTON_VARIANTS } from "./constants";
import type { TButtonVariants } from "./types";

/** The mark of a dropdown at the end of its button, where its caller asks for one. */
export type TDropdownArrowProps = { dropdownArrow?: boolean; dropdownArrowClassName?: string };

export function DropdownArrow({ dropdownArrow, dropdownArrowClassName }: TDropdownArrowProps) {
  if (!dropdownArrow) return null;
  return <ChevronDownOutline className={cn("h-2.5 w-2.5 flex-shrink-0", dropdownArrowClassName)} aria-hidden="true" />;
}

type Props = TDropdownArrowProps & {
  children: ReactNode;
  className?: string;
  /** Whether what it opens is open, for the dropdowns whose native button does not say so itself (data-open). */
  isActive?: boolean;
  tooltipContent?: string;
  tooltipHeading: string;
  showTooltip: boolean;
  variant: TButtonVariants;
};

/** What a dropdown's native button shows: a button's looks, with its tooltip, and no button of its own. */
export function DropdownButton(props: Props) {
  const {
    children,
    className,
    dropdownArrow,
    dropdownArrowClassName,
    isActive = false,
    tooltipContent,
    tooltipHeading,
    showTooltip,
    variant,
  } = props;
  const { isMobile } = usePlatformOS();
  const border = BORDER_BUTTON_VARIANTS.includes(variant);
  const background = BACKGROUND_BUTTON_VARIANTS.includes(variant);

  return (
    <Tooltip
      label={tooltipContent ? `${tooltipHeading}: ${tooltipContent}` : tooltipHeading}
      layout="stacked"
      disabled={!showTooltip || isMobile}
    >
      <span
        className={cn(
          getButtonStyling("ghost", "sm"),
          "flex h-full w-full items-center gap-1.5",
          border ? "justify-start border-[0.5px] border-strong" : "justify-between",
          background ? "bg-layer-3 hover:bg-layer-1-hover" : isActive && "bg-layer-transparent-active",
          className
        )}
      >
        {children}
        <DropdownArrow dropdownArrow={dropdownArrow} dropdownArrowClassName={dropdownArrowClassName} />
      </span>
    </Tooltip>
  );
}
