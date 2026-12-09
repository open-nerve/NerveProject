/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { maxBy } from "lodash-es";
import { action, makeObservable } from "mobx";
// nerve imports
import type { ApiClient, Webhook, WebhookCreate, Workspace } from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import { ReconciledByKey, prepended } from "@/lib/reconciled";
// services
import { WebhooksService } from "@/services/webhooks.service";

/**
 * A webhook nerve created, and its secret, which nerve answers this once (M8 P4 spec R3): the store keeps the webhook
 * alone, and gives the secret to the one who created it, for the one time it is shown.
 */
export type CreatedWebhook = { webhook: Webhook; secret: string };

export interface IWebhooksStore {
  /** The webhooks of the caller's workspace slug names, the newest first, once fetched; never a secret. */
  webhooksOf: (workspaceSlug: string) => Webhook[] | undefined;
  /** A webhook, as nerve last answered it, of its workspace's list or its own read; once fetched. */
  webhookById: (webhookId: string) => Webhook | undefined;
  fetchWebhooks: (workspace: Pick<Workspace, "id" | "slug">) => Promise<Webhook[] | undefined>;
  fetchWebhook: (webhookId: string) => Promise<Webhook | undefined>;
  createWebhook: (workspaceSlug: string, data: WebhookCreate) => Promise<CreatedWebhook>;
}

/** The caller's workspaces as nerve lists them, and the one a slug names (WorkspaceRootStore). */
type CallersWorkspaces = {
  readonly workspaces: Workspace[] | undefined;
  getWorkspaceBySlug: (workspaceSlug: string) => Workspace | null;
};

/**
 * The webhooks of the workspaces of a session (M8 P4 spec 2.4, v0 design 7.7): its service sends with the session's
 * client, which the RootStore of the session hands down, so a new session has a store of its own and nothing of this
 * one's. A workspace's list is kept by its id and read by the slug of a workspace on the caller's list, so nothing of a
 * workspace he left or deleted shows, nor of one deleted whose slug names another now; a webhook's own read by its id.
 * Changes go one at a time; fetches do not queue. A webhook's secret is never kept (R3).
 */
export class WebhooksStore implements IWebhooksStore {
  /** Each workspace's webhooks, reconciled between their fetches and the creates nerve confirmed (reconciled.ts). */
  private readonly lists = new ReconciledByKey<Webhook[]>();
  /** Each webhook's own read. */
  private readonly reads = new ReconciledByKey<Webhook>();
  private readonly service: WebhooksService;
  /** The changes of the webhooks, sent one at a time. */
  private readonly changes = oneAtATime();

  /** callers: the caller's workspaces (WorkspaceRootStore), by which a slug finds the id a list is kept by. */
  constructor(
    private readonly callers: CallersWorkspaces,
    api: ApiClient
  ) {
    makeObservable(this, {
      fetchWebhooks: action,
      fetchWebhook: action,
      createWebhook: action,
    });
    this.service = new WebhooksService(api);
  }

  webhooksOf = (workspaceSlug: string): Webhook[] | undefined =>
    this.lists.get(this.callers.getWorkspaceBySlug(workspaceSlug)?.id);

  /** Of the copies the store has of the webhook, its own read and its workspace's list, the one answered last. */
  webhookById = (webhookId: string): Webhook | undefined => {
    const copies: { webhook: Webhook; answeredAt: number }[] = [];
    const read = this.reads.get(webhookId);
    if (read) copies.push({ webhook: read, answeredAt: this.reads.answeredAt(webhookId) });
    for (const { id } of this.callers.workspaces ?? []) {
      const listed = this.lists.get(id)?.find((webhook) => webhook.id === webhookId);
      if (listed) copies.push({ webhook: listed, answeredAt: this.lists.answeredAt(id) });
    }
    return maxBy(copies, "answeredAt")?.webhook;
  };

  /**
   * @description fetches a workspace's webhooks and shows them with the creates nerve confirmed meanwhile; gives what
   * it shows, or undefined for a fetch a newer one overtook or a change of session cut (Reconciled.fetch)
   * @returns {Promise<Webhook[] | undefined>}
   */
  fetchWebhooks = (workspace: Pick<Workspace, "id" | "slug">): Promise<Webhook[] | undefined> =>
    this.lists.fetch(workspace.id, () => this.service.list(workspace.slug));

  /**
   * @description fetches a webhook; gives it, or undefined for a fetch a newer one overtook or a change of session cut
   * @returns {Promise<Webhook | undefined>}
   */
  fetchWebhook = (webhookId: string): Promise<Webhook | undefined> =>
    this.reads.fetch(webhookId, () => this.service.get(webhookId));

  /**
   * @description creates a webhook in the workspace slug names, the caller its owner, and gives it with its secret;
   * its workspace's list has it first, without the secret. Fails when nerve refuses.
   * @returns {Promise<CreatedWebhook>}
   */
  createWebhook = (workspaceSlug: string, data: WebhookCreate): Promise<CreatedWebhook> =>
    this.changes(async () => {
      const answer = await this.service.create(workspaceSlug, data);
      // the secret goes to the one who created it alone, never into what the store shows (M8 P4 spec R3)
      const { secret, ...webhook } = answer;
      this.lists.confirm(webhook.workspace_id, prepended([webhook]));
      return { webhook, secret };
    });
}
