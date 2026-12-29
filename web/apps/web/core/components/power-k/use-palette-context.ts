/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
import { useNumberedWorkItem } from "@/hooks/use-numbered-work-item";
// lib
import type { TPowerKContext, TPowerKPageCommand } from "@/lib/power-k/types";

/**
 * What a host of the commands, the palette or the top navigation's box, gives each command: the page's address (its
 * project the route's, or that of the work item it names), the command whose page is open in this host, whether the
 * commands of what the page shows are offered, and how the host closes (closePalette, the same for its lifetime).
 */
export function usePaletteContext(closePalette: () => void): TPowerKContext {
  // router
  const navigate = useNavigate();
  const params = useParams();
  // states
  const [activeCommand, setActiveCommand] = useState<TPowerKPageCommand | null>(null);
  const [shouldShowContextBasedActions, setShouldShowContextBasedActions] = useState(true);
  // store hooks
  const { activeContext } = usePowerK();
  // derived values
  const workItem = useNumberedWorkItem(params.workItem);
  const projectId = params.projectId ?? workItem?.project_id ?? undefined;

  return useMemo(
    () => ({
      activeCommand,
      activeContext,
      shouldShowContextBasedActions,
      setShouldShowContextBasedActions,
      params: { ...params, projectId },
      navigate,
      closePalette,
      setActiveCommand,
    }),
    [activeCommand, activeContext, shouldShowContextBasedActions, params, projectId, navigate, closePalette]
  );
}
