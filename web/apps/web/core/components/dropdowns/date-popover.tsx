/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "@nerve/i18n";
import { CloseOutline } from "@makeplane/propel/icons";
import { Popover } from "@nerve/propel/popover";
import { cn, isComposing } from "@nerve/utils";
// local imports
import type { TDropdownProps } from "./types";

type Props = Pick<TDropdownProps, "buttonContainerClassName" | "className" | "disabled" | "placement" | "tabIndex"> & {
  /** What the days are, which names the button, the calendar and the button that clears them. */
  label: string;
  /** The days picked, in the page's language, which the button's name says after the label; none while none are. */
  days?: string;
  /** What the button shows (DropdownButton). */
  button: ReactNode;
  /** The calendar. */
  children: ReactNode;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  /** Called once the calendar has closed and gone. */
  onClosed?: () => void;
  /** Takes the days off: its button shows beside the other while there are any to take off. */
  onClear?: () => void;
  clearIconClassName?: string;
  /**
   * The days picked are on their way: no others are taken until they are there. The buttons say so by aria-disabled
   * and by their pointer, never the native disabled, which would take the focus from them.
   */
  busy?: boolean;
  /** As one of a form's fields: whether its value is refused, and the id of the message that says why. */
  invalid?: boolean;
  describedBy?: string;
  panelClassName?: string;
  /** Whether the calendar is in the page where the button is, rather than at its end. */
  inPlace?: boolean;
};

/** A property's days, picked in a calendar its button opens, and cleared by a button of their own. */
export function DatePopover(props: Props) {
  const {
    busy,
    button,
    buttonContainerClassName,
    children,
    className,
    clearIconClassName,
    days,
    describedBy,
    disabled = false,
    inPlace = false,
    invalid,
    isOpen,
    label,
    onClear,
    onClosed,
    panelClassName,
    placement,
    setIsOpen,
    tabIndex,
  } = props;
  const { t } = useTranslation();
  const returnFocus = useRef(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  return (
    <div ref={setContainer} className={cn("flex h-full items-center", className)}>
      <Popover
        open={isOpen}
        modal={false}
        onOpenChange={(open, details) => {
          if ((open && (disabled || busy)) || (details.reason === "escape-key" && isComposing(details.event))) {
            details.cancel();
            return;
          }
          // Leaving for another control must not let the closing calendar take its focus back (Safari too).
          returnFocus.current = open || (details.reason !== "outside-press" && details.reason !== "focus-out");
          setIsOpen(open);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) onClosed?.();
        }}
      >
        <Popover.Button
          ref={trigger}
          type="button"
          className={cn(
            // the keyboard's ring inside its edge, as the selects' beside it in a row (@nerve/ui's CustomSearchSelect)
            "clickable block h-full max-w-full rounded-sm focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong",
            disabled ? "cursor-not-allowed text-secondary" : busy ? "cursor-progress" : "cursor-pointer",
            buttonContainerClassName
          )}
          aria-label={days ? `${label}: ${days}` : label}
          aria-busy={busy}
          aria-disabled={busy || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          tabIndex={tabIndex}
          disabled={disabled}
        >
          {button}
        </Popover.Button>
        {(container || !inPlace) && (
          <Popover.Panel
            aria-label={label}
            data-prevent-outside-click
            placement={placement ?? "bottom-start"}
            sideOffset={4}
            initialFocus={false}
            finalFocus={() => returnFocus.current}
            positionerClassName="z-30"
            containerRef={inPlace ? { current: container } : undefined}
            className={cn("overflow-hidden rounded-md border-[0.5px] bg-surface-1 shadow-raised-200", panelClassName)}
          >
            {children}
          </Popover.Panel>
        )}
      </Popover>
      {onClear && !disabled && (
        <button
          type="button"
          aria-label={`${t("common.clear_date")}: ${label}`}
          aria-disabled={busy || undefined}
          className={cn(
            "rounded-sm p-0.5 text-placeholder hover:text-primary",
            busy && "cursor-progress",
            clearIconClassName
          )}
          onClick={(event) => {
            // in a row's link, a press here is the days' alone: it neither opens the row nor follows the link
            event.preventDefault();
            event.stopPropagation();
            if (busy) return;
            onClear();
            // this button goes once the days do, and would take the keyboard's focus with it
            trigger.current?.focus();
          }}
        >
          <CloseOutline className="h-2.5 w-2.5" />
        </button>
      )}
    </div>
  );
}
