import type { components } from "@nerve/api-client";
import { expect } from "@playwright/test";

import type { Api } from "./api";
import { bearer } from "./auth";

type WebhookWithSecret = components["schemas"]["WebhookWithSecret"];
type WebhookCreate = components["schemas"]["WebhookCreate"];

/**
 * Creates a webhook of the workspace of slug through the webhook API, as the caller of token, an admin of it (M8 P2b
 * spec §2.10): the new webhook, his, with its secret, which only this answer shows.
 */
export async function createWebhook(
  api: Api,
  token: string,
  slug: string,
  body: WebhookCreate
): Promise<WebhookWithSecret> {
  const { data, error, response } = await api.POST("/api/v0/workspaces/{slug}/webhooks", {
    params: { path: { slug } },
    body,
    headers: bearer(token),
  });
  expect(response.status, `create the webhook ${body.url} of ${slug}: ${JSON.stringify(error)}`).toBe(201);
  if (!data) {
    throw new Error(`createWebhook ${body.url} answered 201 without the webhook`);
  }
  return data;
}
