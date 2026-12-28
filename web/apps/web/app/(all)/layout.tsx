/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
import { Outlet } from "react-router";
import { LeaveGuardProvider } from "@/components/common/leave-guard";
import { UnansweredChangesGuard } from "@/components/issues/unanswered-changes-guard";
import { StoreContext } from "@/hooks/store/store-context";
import type { Route } from "./+types/layout";

export const meta: Route.MetaFunction = () => [
  { name: "robots", content: "noindex, nofollow" },
  { name: "viewport", content: "width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover" },
];

/** The pages of a user signed in, and all that they can sign out by, under one guard of what nerve does not have yet. */
export default function AppLayout() {
  // Each session has its own stores (store-provider.tsx).
  const session = useContext(StoreContext);
  return (
    <LeaveGuardProvider session={session}>
      <UnansweredChangesGuard />
      <Outlet />
    </LeaveGuardProvider>
  );
}
