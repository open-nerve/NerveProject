/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { observer } from "mobx-react";
// nerve imports
import { Row } from "@nerve/ui";
// components
import { cn } from "@nerve/utils";
import { HeaderWithSidebarToggle } from "@/components/common/header-with-sidebar-toggle";

export interface AppHeaderProps {
  header: ReactNode;
  mobileHeader?: ReactNode;
  className?: string;
  rowClassName?: string;
  /** Whether the page has the app's sidebar, which the header has a button to open while it is closed. */
  hasSidebar?: boolean;
}

export const AppHeader = observer(function AppHeader(props: AppHeaderProps) {
  const { header, mobileHeader, className, rowClassName, hasSidebar = true } = props;

  return (
    <div className={cn("z-[18]", className)}>
      <Row className={cn("flex h-11 w-full items-center gap-2 border-b border-subtle bg-surface-1", rowClassName)}>
        {hasSidebar ? <HeaderWithSidebarToggle header={header} /> : <div className="w-full">{header}</div>}
      </Row>
      {/* eslint-disable-next-line oxc/const-comparisons */}
      {mobileHeader && mobileHeader}
    </div>
  );
});
