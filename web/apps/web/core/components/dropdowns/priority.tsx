/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { SignalHigh } from "lucide-react";
import { ISSUE_PRIORITIES } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { PriorityIcon } from "@nerve/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TIssuePriorities } from "@nerve/types";
import { cn } from "@nerve/utils";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { DropdownArrow, type TDropdownArrowProps } from "./buttons";
import { BACKGROUND_BUTTON_VARIANTS, BORDER_BUTTON_VARIANTS, BUTTON_VARIANTS_WITHOUT_TEXT } from "./constants";
import { PropertySelect, type TPropertySelectProps } from "./property-select";
import type { TButtonVariants, TDropdownProps } from "./types";

type ButtonProps = TDropdownArrowProps & {
  className?: string;
  hideIcon: boolean;
  highlightUrgent: boolean;
  placeholder: string;
  priority: TIssuePriorities | undefined;
  showTooltip: boolean;
  variant: TButtonVariants;
};

const BORDERS: Record<TIssuePriorities, string> = {
  urgent: "border-priority-urgent px-1",
  high: "border-priority-high",
  medium: "border-priority-medium",
  low: "border-priority-low",
  none: "border-strong",
};

/** The look of the button of a variant: a border of the priority's color, a ground, or neither. */
function lookOf(variant: TButtonVariants, priority: TIssuePriorities = "none") {
  if (BORDER_BUTTON_VARIANTS.includes(variant)) return cn("border-[0.5px] bg-layer-2 px-2 py-0.5", BORDERS[priority]);
  if (BACKGROUND_BUTTON_VARIANTS.includes(variant)) return "bg-layer-2 px-2 py-0.5";
  return "w-full px-2 hover:bg-layer-transparent-hover";
}

/** What a priority's native button shows. */
function PriorityButton(props: ButtonProps) {
  const {
    className,
    dropdownArrow,
    dropdownArrowClassName,
    hideIcon,
    highlightUrgent,
    placeholder,
    priority,
    showTooltip,
    variant,
  } = props;
  const { isMobile } = usePlatformOS();
  const { t } = useTranslation();
  const hideText = BUTTON_VARIANTS_WITHOUT_TEXT.includes(variant);

  return (
    <Tooltip label={`${t("priority")}: ${t(priority ?? "none")}`} disabled={!showTooltip || isMobile}>
      <div
        className={cn(
          "flex h-full items-center gap-1.5 rounded-sm",
          lookOf(variant, priority),
          // compact the icons if text is hidden
          hideText && "px-0.5",
          className
        )}
      >
        {!hideIcon &&
          (priority ? (
            <div
              className={cn({
                // highlight just the icon if text is visible and priority is urgent
                "rounded-sm border border-priority-urgent p-0.5": priority === "urgent" && !hideText && highlightUrgent,
              })}
            >
              <PriorityIcon
                priority={priority}
                size={12}
                className={cn("flex-shrink-0", {
                  // increase the icon size if text is hidden
                  "h-3.5 w-3.5": hideText,
                  // centre align the icons if text is hidden
                  "translate-x-[0.0625rem]": hideText && priority === "high",
                  "translate-x-0.5": hideText && priority === "medium",
                  "translate-x-1": hideText && priority === "low",
                })}
              />
            </div>
          ) : (
            <SignalHigh className="size-3" />
          ))}
        {!hideText && (
          <span
            className={cn(
              "flex-grow truncate text-body-xs-medium",
              priority && priority !== "none" ? "text-secondary" : "text-placeholder"
            )}
          >
            {priority ? t(priority) : placeholder}
          </span>
        )}
        <DropdownArrow dropdownArrow={dropdownArrow} dropdownArrowClassName={dropdownArrowClassName} />
      </div>
    </Tooltip>
  );
}

type Props = TDropdownProps &
  TDropdownArrowProps &
  TPropertySelectProps & {
    button?: ReactNode;
    highlightUrgent?: boolean;
    onChange: (val: TIssuePriorities) => void;
    value: TIssuePriorities | undefined | null;
  };

export function PriorityDropdown(props: Props) {
  const { t } = useTranslation();
  const {
    button,
    buttonClassName,
    buttonVariant,
    disabled = false,
    dropdownArrow = false,
    dropdownArrowClassName,
    hideIcon = false,
    highlightUrgent = true,
    onChange,
    placeholder = t("common.priority"),
    showTooltip = false,
    value = "none",
    ...select
  } = props;

  return (
    <PropertySelect
      {...select}
      disabled={disabled}
      label={placeholder}
      content={
        button ?? (
          <PriorityButton
            priority={value ?? undefined}
            variant={buttonVariant}
            className={buttonClassName}
            highlightUrgent={highlightUrgent}
            dropdownArrow={dropdownArrow && !disabled}
            dropdownArrowClassName={dropdownArrowClassName}
            hideIcon={hideIcon}
            placeholder={placeholder}
            showTooltip={showTooltip}
          />
        )
      }
      spokenValue={BUTTON_VARIANTS_WITHOUT_TEXT.includes(buttonVariant) && value && t(value)}
      value={value}
      onChange={(priority) => onChange(priority as TIssuePriorities)}
      options={ISSUE_PRIORITIES.map(({ key }) => ({
        value: key,
        query: t(key),
        content: (
          <div className="flex items-center gap-2">
            <PriorityIcon priority={key} size={14} withContainer />
            <span className="flex-grow truncate">{t(key)}</span>
          </div>
        ),
      }))}
    />
  );
}
