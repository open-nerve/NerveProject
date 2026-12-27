/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePowerK } from "@/hooks/store/use-power-k";
// lib
import type { TPowerKCommandConfig, TPowerKContext } from "@/lib/power-k/types";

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
  const [activeCommand, setActiveCommand] = useState<TPowerKCommandConfig | null>(null);
  const [shouldShowContextBasedActions, setShouldShowContextBasedActions] = useState(true);
  // store hooks
  const { activeContext, setActivePage } = usePowerK();
  const {
    issue: { getIssueById, getIssueIdByIdentifier },
  } = useIssueDetail();
  // derived values
  const workItemId = params.workItem ? getIssueIdByIdentifier(params.workItem) : undefined;
  const workItem = workItemId ? getIssueById(workItemId) : undefined;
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
      setActivePage,
    }),
    [
      activeCommand,
      activeContext,
      shouldShowContextBasedActions,
      params,
      projectId,
      navigate,
      closePalette,
      setActivePage,
    ]
  );
}
