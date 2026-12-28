/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Webhook } from "@nerve/api-client";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { problemCode } from "@/lib/api-error";
import { pageRead, type PageRead } from "@/lib/page-read";
import { allows } from "@/lib/permissions";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * The route's webhook as a page has it (M8 P4 spec 2.5, R10): a wait while nerve has not answered; the webhook, of the
 * route's workspace, with its read, which may have failed since, for the page to say (ReadGate); not found; or the read
 * that failed before it gave one (FirstRead).
 */
export type RouteWebhook =
  | { status: "loading" }
  | { status: "found"; webhook: Webhook; read: PageRead }
  | { status: "not-found" }
  | { status: "failed"; read: PageRead };

const LOADING: RouteWebhook = { status: "loading" };
const NOT_FOUND: RouteWebhook = { status: "not-found" };

/**
 * The webhook the route names, of the workspace the route names alone (M8 P4 spec 2.5, R10; v0 design 7.7: the
 * workspace is the route's). A webhook's own paths carry no workspace, and nerve answers an admin of two workspaces the
 * webhook of one under the other's address; so the page hands it out only when its workspace_id is the route's
 * workspace's id. One of another workspace, one nerve does not find (deleted, or one the caller may not see) and one
 * of a workspace where the caller is only a member or a guest (nerve's forbidden: there is no workspace_id to compare)
 * are all the same: not found, which says nothing of where it is; so is one this page's store deleted (its null),
 * whose page then shows it no more and never waits for it, though SWR still holds what nerve answered before. It is
 * read (useSessionSWR) for the route's workspace's admin alone, as the list is; the store's copy, its list's or its
 * own read, is shown as nerve last answered it, and while nerve has not answered and the store holds none, the page
 * waits.
 */
export function useRouteWebhook(webhookId: string): RouteWebhook {
  const workspace = useRouteWorkspace();
  const { webhookById, deletedHere, fetchWebhook } = useWebhooks();
  const read = useSessionSWR(allows("webhook.read", workspace?.role) ? ["WEBHOOK", webhookId] : null, (id) =>
    fetchWebhook(id)
  );
  const code = problemCode(read.error);
  if (code === "webhook.not_found" || code === "forbidden" || deletedHere(webhookId)) return NOT_FOUND;
  const held = webhookById(webhookId);
  // one of another workspace than the route's is not this page's to show (R10)
  if (held && held.workspace_id !== workspace?.id) return NOT_FOUND;
  const said = pageRead(read);
  if (held) return { status: "found", webhook: held, read: said };
  return said.error === undefined ? LOADING : { status: "failed", read: said };
}
