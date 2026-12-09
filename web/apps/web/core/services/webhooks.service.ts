/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type {
  ApiClient,
  Webhook,
  WebhookCreate,
  WebhookDeliveryPage,
  WebhookPingAccepted,
  WebhookUpdate,
  WebhookWithSecret,
} from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

/** A workspace's webhooks, for its admins alone (M8 design 3.6, 3.7, M8 P4 spec 2.4–2.6). */
export class WebhooksService {
  /** api: the client bound to the session of the stores that build this service (RootStore). */
  constructor(private readonly api: ApiClient) {}

  /** The workspace's webhooks, the newest first, each without its secret. */
  async list(slug: string): Promise<Webhook[]> {
    return unwrap(await this.api.GET("/api/v0/workspaces/{slug}/webhooks", { params: { path: { slug } } })).data;
  }

  /** Creates a webhook in the workspace, the caller its owner; the answer carries its secret, this once. */
  async create(slug: string, data: WebhookCreate): Promise<WebhookWithSecret> {
    return unwrap(
      await this.api.POST("/api/v0/workspaces/{slug}/webhooks", { params: { path: { slug } }, body: data })
    );
  }

  /** A webhook, without its secret. */
  async get(webhookId: string): Promise<Webhook> {
    return unwrap(await this.api.GET("/api/v0/webhooks/{webhook_id}", { params: { path: { webhook_id: webhookId } } }));
  }

  /** Changes the fields of a webhook data gives; the caller owns it from then on, unless nothing changes. */
  async update(webhookId: string, data: WebhookUpdate): Promise<Webhook> {
    return unwrap(
      await this.api.PATCH("/api/v0/webhooks/{webhook_id}", { params: { path: { webhook_id: webhookId } }, body: data })
    );
  }

  /** Deletes a webhook; its owner stays. */
  async remove(webhookId: string): Promise<void> {
    unwrap(await this.api.DELETE("/api/v0/webhooks/{webhook_id}", { params: { path: { webhook_id: webhookId } } }));
  }

  /** Gives a webhook a new secret, the caller its owner; the answer carries the new secret, this once. */
  async regenerateSecret(webhookId: string): Promise<WebhookWithSecret> {
    return unwrap(
      await this.api.POST("/api/v0/webhooks/{webhook_id}/regenerate-secret", {
        params: { path: { webhook_id: webhookId } },
      })
    );
  }

  /**
   * Sends a webhook a test delivery, on or off, its owner or not; nothing is taken over. The answer is the delivery's
   * id, the same while one is not sent yet.
   */
  async ping(webhookId: string): Promise<WebhookPingAccepted> {
    return unwrap(
      await this.api.POST("/api/v0/webhooks/{webhook_id}/ping", { params: { path: { webhook_id: webhookId } } })
    );
  }

  /**
   * A page of a webhook's delivery log, the caller's rows alone, the newest first: the first, or the one after cursor
   * (the next_cursor of the page before). No limit: nerve's default page (M8 P4 spec R7).
   */
  async listDeliveries(webhookId: string, cursor?: string): Promise<WebhookDeliveryPage> {
    return unwrap(
      await this.api.GET("/api/v0/webhooks/{webhook_id}/deliveries", {
        params: { path: { webhook_id: webhookId }, query: cursor === undefined ? {} : { cursor } },
      })
    );
  }
}
