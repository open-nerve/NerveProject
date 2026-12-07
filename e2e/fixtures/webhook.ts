import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { promisify } from "node:util";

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

/**
 * The signature's test vector, the contract's (X-Nerve-Signature) and the Go domain's (M8 P2c spec §2.5): the secret,
 * the bytes 0–31 in base64url after nrv_whs_; t; the body, 269 bytes; and the X-Nerve-Signature they sign as.
 */
export const webhookTestVector = {
  secret: "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8",
  t: 1767225600,
  body: '{"id":"0193e4c2-7a00-7000-8000-000000000001","type":"webhook.ping","occurred_at":"2026-01-01T00:00:00Z","workspace_id":"0193e4c2-7a00-7000-8000-000000000002","actor_id":"0193e4c2-7a00-7000-8000-000000000003","data":{"webhook_id":"0193e4c2-7a00-7000-8000-000000000004"}}',
  signature: "t=1767225600,v1=4cd58b56a5ccfcaba0c30b715649c881283e6f4f09fb62571889df81b6b5ed09",
} as const;

/** How far its t may be from now, either way, for a signature to verify: five minutes, in milliseconds. */
const signatureTolerance = 300_000;

/**
 * Verifies header, an X-Nerve-Signature, over body, the request's bytes as they came, with secret, the webhook's, as a
 * receiver does (M8 design 3.4, M8 P2c spec §2.14). The header is key=value pairs separated by commas: exactly one t,
 * the unix seconds it was signed at, and one v1 or more, any of which may match; a scheme it does not know is ignored.
 * v1 is the lower-case hex of the HMAC-SHA256 keyed with the ASCII bytes of the whole secret, nrv_whs_ included, over
 * "<t>.<body>". It fails without t or a v1, and when t is more than five minutes from now. A v1 of the expected length
 * is compared in constant time (crypto.timingSafeEqual, which takes two of one length), which no test can tell: the
 * branch's final review checks it (re-106 m16).
 */
export function verifyWebhookSignature(secret: string, header: string, body: Uint8Array | string, now: Date): boolean {
  const pairs = header.split(",").map((pair) => {
    const at = pair.indexOf("=");
    return at < 0 ? { key: pair, value: "" } : { key: pair.slice(0, at), value: pair.slice(at + 1) };
  });
  const [stamp, ...otherStamps] = pairs.filter((pair) => pair.key === "t").map((pair) => pair.value);
  const candidates = pairs.filter((pair) => pair.key === "v1").map((pair) => Buffer.from(pair.value));
  if (stamp === undefined || otherStamps.length > 0 || candidates.length === 0 || !/^\d+$/.test(stamp)) return false;
  if (Math.abs(now.getTime() - Number(stamp) * 1000) > signatureTolerance) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${stamp}.`).update(body).digest("hex"));
  return candidates.some((v1) => v1.length === expected.length && timingSafeEqual(v1, expected));
}

/** A request a receiver was sent: its headers, by Node's lower-case names, and its body as it came, byte for byte. */
export interface WebhookRequest {
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** A local webhook receiver (startWebhookReceiver). */
export interface WebhookReceiver {
  /** Its URL with path, at its 127.0.0.1 literal and the port the system gave it. */
  url(path: string): string;
  /** Answers its next requests with statuses, one each, in turn; any after them with 200. */
  answerNext(...statuses: number[]): void;
  /**
   * The requests it was sent, in order, once they are count or more; rejects when they are not within timeout
   * milliseconds. It waits for the requests, never for a fixed time.
   */
  received(count: number, timeout?: number): Promise<WebhookRequest[]>;
  /** Stops it, closing the connections nerve keeps open to it. */
  close(): Promise<void>;
}

/**
 * Starts a webhook receiver on 127.0.0.1 and a port the system picks (M8 P2c spec §2.14, R18): the e2e server's test
 * profile admits that address alone (webhook.allow_cidrs), and no name is resolved. It records each request it is
 * sent, its headers and its body as it came, which is what was signed, then answers it: 200, or the status answerNext
 * gave, with no body.
 */
export async function startWebhookReceiver(): Promise<WebhookReceiver> {
  const requests: WebhookRequest[] = [];
  const statuses: number[] = [];
  const waiting = new Set<() => void>();
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      requests.push({ headers: request.headers, body });
      for (const wake of waiting) wake();
      response.writeHead(statuses.shift() ?? 200).end();
    });
  });
  let closing: Promise<void> | undefined;
  const close = () => {
    closing ??= (async () => {
      if (!server.listening) return;
      const stopped = promisify(server.close.bind(server))();
      server.closeAllConnections();
      await stopped;
    })();
    return closing;
  };
  const received = (count: number, timeout = 15_000) =>
    new Promise<WebhookRequest[]>((resolve, reject) => {
      const wake = () => {
        if (requests.length < count) return;
        clearTimeout(timer);
        waiting.delete(wake);
        resolve([...requests]);
      };
      const timer = setTimeout(() => {
        waiting.delete(wake);
        const events = requests.map((request) => request.headers["x-nerve-event"]);
        reject(
          new Error(`the receiver was sent ${JSON.stringify(events)} within ${timeout} ms; want ${count} requests`)
        );
      }, timeout);
      waiting.add(wake);
      wake();
    });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("the webhook receiver has no TCP address");
    return {
      url: (path) => `http://127.0.0.1:${address.port}${path}`,
      answerNext: (...next) => {
        statuses.push(...next);
      },
      received,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
