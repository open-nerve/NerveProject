/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ApiCallPage, ApiClient, operations } from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

/** What a page of the log is asked for by: one token's calls (else every credential's), the page after a cursor. */
export type ApiCallQuery = Pick<
  NonNullable<operations["listApiCalls"]["parameters"]["query"]>,
  "api_token_id" | "cursor"
>;

/** The account's own log of its API calls, its authenticated writes (M8 design 3.8, M8 P4 spec 2.8). */
export class ApiCallService {
  /** api: the client bound to the session of the stores that build this service (RootStore). */
  constructor(private readonly api: ApiClient) {}

  /**
   * A page of the caller's calls, the newest first: of the token api_token_id names, or every credential's; the first,
   * or the one after cursor (the next_cursor of the page before). No limit: nerve's default page (M8 P4 spec R7).
   */
  async list(query: ApiCallQuery): Promise<ApiCallPage> {
    return unwrap(await this.api.GET("/api/v0/me/api-calls", { params: { query } }));
  }
}
