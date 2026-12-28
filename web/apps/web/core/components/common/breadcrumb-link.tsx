/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { Breadcrumbs } from "@nerve/ui";
import { usePlatformOS } from "@/hooks/use-platform-os";

type Props = {
  label?: string;
  href?: string;
  icon?: ReactNode;
  disableTooltip?: boolean;
  isLast?: boolean;
};

export const BreadcrumbLink = observer(function BreadcrumbLink(props: Props) {
  const { href, label, icon, disableTooltip = false, isLast = false } = props;
  const { isMobile } = usePlatformOS();

  const item = (
    <Breadcrumbs.ItemWrapper
      label={label}
      disableTooltip={isMobile || disableTooltip}
      type={href ? "link" : "text"}
      isLast={isLast}
    >
      {icon && (
        <div className="flex size-4 flex-shrink-0 items-center justify-center overflow-hidden !text-16">{icon}</div>
      )}
      {label && (
        <div className="relative line-clamp-1 block max-w-[150px] truncate overflow-hidden text-primary">{label}</div>
      )}
    </Breadcrumbs.ItemWrapper>
  );
  if (!href) return item;

  // The link is as high as its crumb (h-full of the item's h-6), not its wrapper's padded content, so the breadcrumbs'
  // box, which hides what overflows it, holds the link whole; the keyboard's ring is inside its edge.
  return (
    <Link
      to={href}
      className="h-full rounded-sm focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong"
    >
      {item}
    </Link>
  );
});
