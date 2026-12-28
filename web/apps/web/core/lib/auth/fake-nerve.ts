/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A test double of nerve's API behind fetch, for the auth tests and the stores' tests: every request waits until
// the test answers it or fails it, so the tests set the order of events themselves.

import { expect } from "vitest";
import { createClient } from "@nerve/api-client";
import type { ApiClient, AuthTokens } from "@nerve/api-client";
import { settle, until } from "./fake-time";
import { answerOf } from "@/lib/api-error";
import { SessionChangedError } from "./token-manager";

/** A request the fake received and has not answered yet. */
export type Call = {
  method: string;
  path: string;
  /** The parameters of the query string. */
  query: Record<string, string>;
  /** Original entries, preserving repeated conditions (for example date filters joined with AND). */
  queryEntries: [string, string][];
  authorization: string | null;
  body: unknown;
  /** When the request arrived, on the fake clock. */
  at: number;
  /** Whether the client gave the request up (its signal aborted). */
  aborted: () => boolean;
  answer: (response: Response) => void;
  /** Rejects the request as a browser's fetch does when the network fails, which the client gives as UnansweredError. */
  fail: () => void;
};

const BASE_URL = "http://nerve.test";

export class FakeNerve {
  readonly calls: Call[] = [];
  /** Optional synchronous response script; unhandled requests remain parked for explicit ordering assertions. */
  respond?: (call: Call) => void;
  private issued = 0;

  /** The fetch of the client under test: reads the body as fetch does, parks the request until answered or failed. */
  fetch = async (request: Request): Promise<Response> => {
    const text = await request.text();
    const url = new URL(request.url);
    return new Promise<Response>((resolve, reject) => {
      const onAbort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (request.signal.aborted) return onAbort();
      request.signal.addEventListener("abort", onAbort);
      this.calls.push({
        method: request.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        queryEntries: [...url.searchParams],
        authorization: request.headers.get("Authorization"),
        body: text === "" ? undefined : (JSON.parse(text) as unknown),
        at: Date.now(),
        aborted: () => request.signal.aborted,
        answer: resolve,
        fail: () => reject(new TypeError("Failed to fetch")),
      });
      this.respond?.(this.calls[this.calls.length - 1]!);
    });
  };

  /**
   * A client of this fake, as the app makes one. Its fetch takes no receiver but the window, as a browser's does
   * ("Illegal invocation"): openapi-fetch hands middleware the fetch as a property of its options.
   */
  client() {
    const fetch = this.fetch;
    return createClient({
      baseUrl: BASE_URL,
      fetch: function browserFetch(this: unknown, request: Request) {
        if (this !== undefined && this !== globalThis) return Promise.reject(new TypeError("Illegal invocation"));
        return answerOf(fetch(request));
      },
    });
  }

  /**
   * From now on, the client api is of a session another has replaced as the tab's: each request fails before it is
   * sent, with SessionChangedError, as the session's middleware fails it then (auth-middleware.ts).
   */
  static replaceSession(api: ApiClient): void {
    api.use({
      onRequest: () => {
        throw new SessionChangedError();
      },
    });
  }

  /** The requests to path so far. */
  to(path: string): Call[] {
    return this.calls.filter((c) => c.path === path);
  }

  /** The next pair of tokens, numbered: rt-1 with at-1, rt-2 with at-2 … */
  tokens(expiresIn = 900): AuthTokens {
    this.issued++;
    return {
      token_type: "Bearer",
      access_token: `at-${this.issued}`,
      access_token_expires_in: expiresIn,
      refresh_token: `rt-${this.issued}`,
      refresh_token_expires_at: "2026-10-27T00:00:00Z",
    };
  }
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json", ...headers },
  });
}

export function problem(status: number, code: string, headers: Record<string, string> = {}): Response {
  return json(status, { status, code, title: "", detail: code }, headers);
}

/** nerve's refusal of a field of what was sent, by its code (validation_failed). */
export const refusedField = (field: string, code: string) =>
  json(422, { status: 422, code: "validation_failed", title: "", errors: [{ field, code, message: "" }] });

export const noContent = () => new Response(null, { status: 204 });

/** A request as the tests name it: its method and its path. */
export type Endpoint = [method: string, path: string];

/**
 * A store's fetch, which nerve answers: the fetch is made, its request is checked against [method, path] and given
 * body (200), and what the fetch gave is returned once it settles. The one loader of the stores' tests.
 */
export async function answered<T>(
  nerve: FakeNerve,
  fetch: () => Promise<T>,
  [method, path]: Endpoint,
  body: unknown,
  what: string
) {
  const at = nerve.calls.length;
  const fetched = fetch();
  await until(() => nerve.calls.length === at + 1, what);
  expect(nerve.calls[at]).toMatchObject({ method, path });
  nerve.calls[at]?.answer(json(200, body));
  return settle(fetched, what);
}
