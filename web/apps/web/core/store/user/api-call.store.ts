/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { action, makeObservable } from "mobx";
// nerve imports
import type { ApiCallPage, ApiClient } from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import { ReconciledByKey } from "@/lib/reconciled";
// services
import type { ApiCallQuery } from "@/services/api-call.service";
import { ApiCallService } from "@/services/api-call.service";

/**
 * The filter of the log of every credential of the caller's, sessions and tokens alike; any other filter is the id of
 * a token of his (ApiToken.id), whose calls alone it shows (M8 P4 spec 2.8, R6).
 */
export const ALL_CALLS = "all";

/** What nerve is asked for a filter's log: a token's by its id, every credential's by none; the page after cursor. */
function queryOf(filter: string, cursor?: string): ApiCallQuery {
  return { ...(filter === ALL_CALLS ? {} : { api_token_id: filter }), ...(cursor === undefined ? {} : { cursor }) };
}

/**
 * The held page of a log followed by the rows of the next page it does not hold yet, with the next page's cursor as
 * nerve answered it.
 */
function followed(held: ApiCallPage, next: ApiCallPage): ApiCallPage {
  const heldIds = new Set(held.data.map((call) => call.id));
  return { data: [...held.data, ...next.data.filter((call) => !heldIds.has(call.id))], next_cursor: next.next_cursor };
}

export interface IApiCallStore {
  /** A filter's log (ALL_CALLS, or a token's id) as the caller reads it: the pages read, the next one's cursor. */
  callsOf: (filter: string) => ApiCallPage | undefined;
  fetchCalls: (filter: string) => Promise<ApiCallPage | undefined>;
  fetchMoreCalls: (filter: string) => Promise<ApiCallPage | undefined>;
}

/**
 * The account's log of its API calls, as the stores of a session read it (M8 P4 spec 2.8, R7, v0 design 7.7): its
 * service sends with the session's client, which the RootStore of the session hands down, so a new session has a store
 * of its own and nothing of this one's. Each filter's log is kept apart, by the filter, its older pages read after its
 * first. It only reads: nerve writes the log.
 */
export class ApiCallStore implements IApiCallStore {
  /** Each filter's log: its first page, refreshed by each fetch, and the older pages read after it. */
  private readonly logs = new ReconciledByKey<ApiCallPage>();
  private readonly service: ApiCallService;
  /**
   * The reads of the older pages of the logs, one at a time, so that each reads, as it goes out, the cursor of the page
   * the one before it brought (M8 P4 spec R7, v0 design 7.7): a read asked for while another is out is never of the
   * same page.
   */
  private readonly olderPages = oneAtATime();

  constructor(api: ApiClient) {
    makeObservable(this, {
      fetchCalls: action,
      fetchMoreCalls: action,
    });
    this.service = new ApiCallService(api);
  }

  callsOf = (filter: string): ApiCallPage | undefined => this.logs.get(filter);

  /**
   * @description fetches the first page of a filter's log, in place of every page held of it (a refresh): an older
   * page's read out then adds nothing. Gives the page, or undefined for a fetch a newer one overtook or a change of
   * session cut (Reconciled.fetch)
   * @returns {Promise<ApiCallPage | undefined>}
   */
  fetchCalls = (filter: string): Promise<ApiCallPage | undefined> =>
    this.logs.fetch(filter, () => this.service.list(queryOf(filter)));

  /**
   * @description reads the page of a filter's log after the held one, in its turn (olderPages), by the cursor nerve
   * answered last, read as the read goes out; adds it if the held log still ends there as nerve answers (a refresh
   * answered meanwhile ends elsewhere). Asks nerve nothing past the last page or of a log not fetched; gives the log,
   * or undefined as fetchCalls
   * @returns {Promise<ApiCallPage | undefined>}
   */
  fetchMoreCalls = (filter: string): Promise<ApiCallPage | undefined> =>
    this.olderPages(() => {
      const cursor = this.logs.get(filter)?.next_cursor;
      if (!cursor) return Promise.resolve(undefined);
      const read = () => this.service.list(queryOf(filter, cursor));
      const merge = (held: ApiCallPage, next: ApiCallPage) =>
        held.next_cursor === cursor ? followed(held, next) : held;
      return this.logs.fetchPart(filter, cursor, read, merge);
    });
}
