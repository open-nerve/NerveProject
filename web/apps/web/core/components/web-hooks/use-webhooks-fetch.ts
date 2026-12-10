/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SWRResponse } from "swr";
import type { Webhook } from "@nerve/api-client";
import { EUserWorkspaceRoles } from "@nerve/types";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * The fetch of the webhooks of the workspace the route names (M8 P4 spec 2.4): for its admin alone, whom nerve shows
 * them (v0 design 7.7: a page fetches what its caller may read), by the role his workspaces list gives; keyed by the
 * workspace's id and by the session (useSessionSWR), so another account, or the same slug naming another workspace,
 * fetches them anew.
 */
export function useWebhooksFetch(): SWRResponse<Webhook[] | undefined> {
  const workspace = useRouteWorkspace();
  const { fetchWebhooks } = useWebhooks();
  return useSessionSWR(
    workspace?.role === EUserWorkspaceRoles.ADMIN ? ["WEBHOOKS", workspace.id, workspace.slug] : null,
    (id, slug) => fetchWebhooks({ id, slug })
  );
}
