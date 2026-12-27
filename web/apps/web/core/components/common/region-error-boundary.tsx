/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { ErrorBoundary } from "@nerve/ui";

/** The boundary of a region that outlives the page it shows (a sidebar, the body): a move to a page tries it again. */
export function RegionErrorBoundary({ children }: { children: ReactNode }) {
  // each move has its own key, one to the page shown too
  const { key } = useLocation();
  return <ErrorBoundary resetKey={key}>{children}</ErrorBoundary>;
}
