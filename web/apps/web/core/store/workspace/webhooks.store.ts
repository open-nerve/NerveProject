/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { maxBy } from "lodash-es";
import { action, makeObservable } from "mobx";
// nerve imports
import type {
  ApiClient,
  Webhook,
  WebhookCreate,
  WebhookDeliveryPage,
  WebhookPingAccepted,
  WebhookUpdate,
  Workspace,
} from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import { ReconciledByKey, dropped, prepended, replaced } from "@/lib/reconciled";
// services
import { WebhooksService } from "@/services/webhooks.service";

/**
 * A webhook nerve created or gave a new secret, and that secret, which nerve answers this once (M8 P4 spec R3): the
 * store keeps the webhook alone, and gives the secret to the one who asked for it, for the one time it is shown.
 */
export type CreatedWebhook = { webhook: Webhook; secret: string };

/**
 * The held page of a delivery log followed by the rows of the next page it does not hold yet, with the next page's
 * cursor as nerve answered it.
 */
function followed(held: WebhookDeliveryPage, next: WebhookDeliveryPage): WebhookDeliveryPage {
  const heldIds = new Set(held.data.map((row) => row.id));
  return { data: [...held.data, ...next.data.filter((row) => !heldIds.has(row.id))], next_cursor: next.next_cursor };
}

export interface IWebhooksStore {
  /** The webhooks of the caller's workspace slug names, the newest first, once fetched; never a secret. */
  webhooksOf: (workspaceSlug: string) => Webhook[] | undefined;
  /** A webhook, as nerve last answered it, of its workspace's list or its own read; once fetched. */
  webhookById: (webhookId: string) => Webhook | undefined;
  /** Whether nerve deleted the webhook as this store asked it to (its own read is null then). */
  deletedHere: (webhookId: string) => boolean;
  fetchWebhooks: (workspace: Pick<Workspace, "id" | "slug">) => Promise<Webhook[] | undefined>;
  fetchWebhook: (webhookId: string) => Promise<Webhook | null | undefined>;
  createWebhook: (workspaceSlug: string, data: WebhookCreate) => Promise<CreatedWebhook>;
  updateWebhook: (webhookId: string, change: WebhookUpdate) => Promise<Webhook>;
  regenerateSecret: (webhookId: string) => Promise<CreatedWebhook>;
  deleteWebhook: (webhook: Pick<Webhook, "id" | "workspace_id">) => Promise<void>;
  /** A webhook's delivery log as the caller reads it, its rows alone: the pages read, the next one's cursor. */
  deliveriesOf: (webhookId: string) => WebhookDeliveryPage | undefined;
  fetchDeliveries: (webhookId: string) => Promise<WebhookDeliveryPage | undefined>;
  fetchMoreDeliveries: (webhookId: string) => Promise<WebhookDeliveryPage | undefined>;
  pingWebhook: (webhookId: string) => Promise<WebhookPingAccepted>;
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
 * Changes go one at a time, and write nerve's answer into each copy that holds the webhook; fetches do not queue. A
 * webhook's secret is never kept (R3). A webhook's delivery log, the caller's rows of it, is kept by its id, its older
 * pages read after its first (2.6, R7).
 */
export class WebhooksStore implements IWebhooksStore {
  /** Each workspace's webhooks, reconciled between their fetches and the creates nerve confirmed (reconciled.ts). */
  private readonly lists = new ReconciledByKey<Webhook[]>();
  /** Each webhook's own read; null once deleted here (a read out meanwhile answers null too). */
  private readonly reads = new ReconciledByKey<Webhook | null>();
  private readonly service: WebhooksService;
  /** The changes of the webhooks, sent one at a time. */
  private readonly changes = oneAtATime();
  /** Each webhook's delivery log: its first page, refreshed by each fetch, and the older pages read after it. */
  private readonly deliveries = new ReconciledByKey<WebhookDeliveryPage>();
  /**
   * The reads of the older pages of the logs, one at a time, so that each reads, as it goes out, the cursor of the page
   * the one before it brought (M8 P4 spec R7, v0 design 7.7): a read asked for while another is out is never of the
   * same page. They queue behind no change, nor a change behind them.
   */
  private readonly olderPages = oneAtATime();

  /** callers: the caller's workspaces (WorkspaceRootStore), by which a slug finds the id a list is kept by. */
  constructor(
    private readonly callers: CallersWorkspaces,
    api: ApiClient
  ) {
    makeObservable(this, {
      fetchWebhooks: action,
      fetchWebhook: action,
      createWebhook: action,
      updateWebhook: action,
      regenerateSecret: action,
      deleteWebhook: action,
      fetchDeliveries: action,
      fetchMoreDeliveries: action,
      pingWebhook: action,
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

  deletedHere = (webhookId: string): boolean => this.reads.get(webhookId) === null;

  /**
   * @description fetches a workspace's webhooks and shows them with the creates nerve confirmed meanwhile; gives what
   * it shows, or undefined for a fetch a newer one overtook or a change of session cut (Reconciled.fetch)
   * @returns {Promise<Webhook[] | undefined>}
   */
  fetchWebhooks = (workspace: Pick<Workspace, "id" | "slug">): Promise<Webhook[] | undefined> =>
    this.lists.fetch(workspace.id, () => this.service.list(workspace.slug));

  /**
   * @description fetches a webhook; gives it, null for one deleted here meanwhile, or undefined for a fetch a newer one
   * overtook or a change of session cut
   * @returns {Promise<Webhook | null | undefined>}
   */
  fetchWebhook = (webhookId: string): Promise<Webhook | null | undefined> =>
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

  /**
   * @description changes the fields of a webhook change gives, those alone, and gives it as nerve answered: the caller
   * its owner, unless nothing changed. Fails when nerve refuses.
   * @returns {Promise<Webhook>}
   */
  updateWebhook = (webhookId: string, change: WebhookUpdate): Promise<Webhook> =>
    this.changes(async () => {
      const webhook = await this.service.update(webhookId, change);
      this.confirmed(webhook);
      return webhook;
    });

  /**
   * @description gives a webhook a new secret, the caller its owner, and gives it with the secret; what the store shows
   * of it has no secret. Fails when nerve refuses.
   * @returns {Promise<CreatedWebhook>}
   */
  regenerateSecret = (webhookId: string): Promise<CreatedWebhook> =>
    this.changes(async () => {
      const answer = await this.service.regenerateSecret(webhookId);
      // the secret goes to the one who asked for it alone (M8 P4 spec R3)
      const { secret, ...webhook } = answer;
      this.confirmed(webhook);
      return { webhook, secret };
    });

  /**
   * @description deletes a webhook, which then shows neither in its workspace's list nor as itself; fails when nerve
   * refuses
   * @returns {Promise<void>}
   */
  deleteWebhook = (webhook: Pick<Webhook, "id" | "workspace_id">): Promise<void> =>
    this.changes(async () => {
      await this.service.remove(webhook.id);
      this.lists.confirm(webhook.workspace_id, dropped(webhook.id));
      this.reads.confirm(webhook.id, () => null);
    });

  deliveriesOf = (webhookId: string): WebhookDeliveryPage | undefined => this.deliveries.get(webhookId);

  /**
   * @description fetches the first page of a webhook's delivery log, in place of every page held of it (a refresh): an
   * older page's read out then adds nothing. Gives the page, or undefined for a fetch a newer one overtook or a change
   * of session cut (Reconciled.fetch)
   * @returns {Promise<WebhookDeliveryPage | undefined>}
   */
  fetchDeliveries = (webhookId: string): Promise<WebhookDeliveryPage | undefined> =>
    this.deliveries.fetch(webhookId, () => this.service.listDeliveries(webhookId));

  /**
   * @description reads the page of a webhook's delivery log after the held one, in its turn (olderPages), by the cursor
   * nerve answered last, read as the read goes out; adds it if the held log still ends there as nerve answers (a
   * refresh answered meanwhile ends elsewhere). Asks nerve nothing past the last page or of a log not fetched; gives
   * the log, or undefined as fetchDeliveries
   * @returns {Promise<WebhookDeliveryPage | undefined>}
   */
  fetchMoreDeliveries = (webhookId: string): Promise<WebhookDeliveryPage | undefined> =>
    this.olderPages(() => {
      const cursor = this.deliveries.get(webhookId)?.next_cursor;
      if (!cursor) return Promise.resolve(undefined);
      const read = () => this.service.listDeliveries(webhookId, cursor);
      const merge = (held: WebhookDeliveryPage, next: WebhookDeliveryPage) =>
        held.next_cursor === cursor ? followed(held, next) : held;
      return this.deliveries.fetchPart(webhookId, cursor, read, merge);
    });

  /**
   * @description sends a webhook a test delivery, a change in its turn, which takes nothing over and changes nothing
   * the store holds; gives nerve's answer, the delivery's id. Fails when nerve refuses
   * @returns {Promise<WebhookPingAccepted>}
   */
  pingWebhook = (webhookId: string): Promise<WebhookPingAccepted> => this.changes(() => this.service.ping(webhookId));

  /** nerve's answer to a change of a webhook, into each copy the store holds of it: its workspace's list, its read. */
  private confirmed(webhook: Webhook): void {
    this.lists.confirm(webhook.workspace_id, replaced(webhook));
    this.reads.confirm(webhook.id, (read) => read && webhook);
  }
}
