/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { PageMain } from "@/components/common/page-main";

export default function WorkspaceInvitationsLayout() {
  return (
    <PageMain className="size-full">
      <Outlet />
    </PageMain>
  );
}
