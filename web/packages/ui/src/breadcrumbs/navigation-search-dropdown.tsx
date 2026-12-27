/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { useState } from "react";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { CustomSearchSelect } from "../dropdowns";
import { cn } from "@nerve/utils";
import { Breadcrumbs } from "./breadcrumbs";

type TBreadcrumbNavigationSearchDropdownProps = {
  icon?: React.ReactNode;
  title?: string;
  selectedItem: string;
  navigationItems: ICustomSearchSelectOption[];
  onChange?: (value: string) => void;
  navigationDisabled?: boolean;
  isLast?: boolean;
  handleOnClick?: () => void;
  /** Called each time the list opens: a caller that reads its items only once asked for them reads them then. */
  onOpen?: () => void;
  disableRootHover?: boolean;
  shouldTruncate?: boolean;
};

export function BreadcrumbNavigationSearchDropdown(props: TBreadcrumbNavigationSearchDropdownProps) {
  const {
    icon,
    title,
    selectedItem,
    navigationItems,
    onChange,
    navigationDisabled = false,
    isLast = false,
    handleOnClick,
    onOpen,
    shouldTruncate = false,
  } = props;
  // state
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const titleClassName = cn(
    "group flex h-full cursor-pointer items-center gap-2 rounded-sm rounded-r-none px-1.5 py-1 text-13 font-medium text-tertiary",
    {
      "hover:bg-layer-1 hover:text-primary": !isLast,
    }
  );
  const label = (
    <>
      {shouldTruncate && <div className="flex text-tertiary @4xl:hidden">...</div>}
      <div
        className={cn("flex gap-2", {
          "hidden items-center gap-2 @4xl:flex": shouldTruncate,
        })}
      >
        {icon && <Breadcrumbs.Icon>{icon}</Breadcrumbs.Icon>}
        <Breadcrumbs.Label>{title}</Breadcrumbs.Label>
      </div>
    </>
  );

  return (
    <CustomSearchSelect
      onOpen={() => {
        setIsDropdownOpen(true);
        onOpen?.();
      }}
      onClose={() => {
        setIsDropdownOpen(false);
      }}
      options={navigationItems}
      value={selectedItem}
      onChange={(value: string) => {
        if (value !== selectedItem) {
          onChange?.(value);
        }
      }}
      customButton={
        <>
          <Tooltip tooltipContent={title} position="bottom">
            {/* The crumb is one Tab stop, the select's button, which opens the list; the last crumb's title opens it
                too. An earlier crumb's title goes to its page by a click: a button in the select's button, out of the
                Tab order (the keyboard reaches that page from the sidebar). */}
            {isLast ? (
              <span className={titleClassName}>{label}</span>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleOnClick?.();
                }}
                className={titleClassName}
              >
                {label}
              </button>
            )}
          </Tooltip>
          <Breadcrumbs.Separator
            className={cn("rounded-r-sm", {
              "bg-layer-1": isDropdownOpen && !isLast,
              "hover:bg-layer-1": !isLast,
            })}
            containerClassName="p-0"
            iconClassName={cn("group-hover:rotate-90 hover:text-primary", {
              "text-primary": isDropdownOpen,
              "rotate-90": isDropdownOpen || isLast,
            })}
            showDivider={!isLast}
          />
        </>
      }
      disabled={navigationDisabled}
      className="h-full rounded-sm"
      customButtonClassName={cn(
        "group flex h-full cursor-pointer items-center gap-0.5 rounded-sm outline-none hover:bg-surface-2",
        {
          "bg-surface-2": isDropdownOpen,
        }
      )}
    />
  );
}
