/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// hooks
import { useProject } from "@/hooks/store/use-project";
// local imports
import { HomeLoader, NoProjectsEmptyState } from "./widgets";
import { RecentsWidget } from "./widgets/recents";

/**
 * The home body (M1 design 3.14): the skeleton until the workspace's projects are loaded, then the no-projects empty
 * state; and the Recents after them (M7/P7 spec 2.9, R13), whatever the projects' loader says. The loader follows the
 * router store's workspace, which follows the route one commit late: a widget drawn only once the projects are loaded
 * would mount, unmount and mount again as the app moves to a workspace whose projects were never read, reading its
 * visits twice (re-98 m5). The widget takes the route's workspace itself.
 */
export const HomeBody = observer(function HomeBody() {
  // store hooks
  const { loader } = useProject();

  return (
    <div className="flex flex-col gap-6">
      {loader !== "loaded" ? <HomeLoader /> : <NoProjectsEmptyState />}
      <RecentsWidget />
    </div>
  );
});
