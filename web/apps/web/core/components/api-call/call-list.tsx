/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
import { ReadFailure } from "@/components/common/read-failure";
// hooks
import { useApiCalls, useApiTokens } from "@/hooks/store/user";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
import { useSessionSWR } from "@/lib/use-session-swr";
// store
import { ALL_CALLS } from "@/store/user/api-call.store";
// local imports
import { ApiCallRow } from "./call-row";
import { ApiCallTokenFilter } from "./token-filter";

/** The log's columns, by their names' keys, in the order a row's cells are (call-row.tsx). */
const COLUMNS = [
  "account_settings.api_calls.columns.time",
  "account_settings.api_calls.columns.request",
  "account_settings.api_calls.columns.status",
  "account_settings.api_calls.columns.duration",
  "account_settings.api_calls.columns.credential",
  "account_settings.api_calls.columns.ip",
  "account_settings.api_calls.columns.client",
  "account_settings.api_calls.columns.request_id",
];

/**
 * The account's log of API calls (M8 P4 spec 2.8, R6, R7): all of them, or a token's (the filter), each read for the
 * session into its own stores, the newest first. The caller's tokens are read here too, under the key their own page
 * reads them by: opened directly, no other page has, and the filter and a token's calls name each token by them. Why
 * nerve could not read the log, with a retry; a wait for it; none yet, of all of them or of the token; else the calls,
 * each under its column's name, and "Older records" while nerve gives a cursor, each older page asked by the cursor the
 * store holds as its read goes out (fetchMoreCalls), not pressable while one is out.
 */
export const ApiCallList = observer(function ApiCallList() {
  const { t } = useTranslation();
  const { tokens, fetchTokens } = useApiTokens();
  const { callsOf, fetchCalls, fetchMoreCalls } = useApiCalls();
  const refusalToast = useRefusalToast();
  const [filter, setFilter] = useState<string>(ALL_CALLS);
  useSessionSWR(["API_TOKENS"], () => fetchTokens());
  const read = useSessionSWR(["API_CALLS", filter], (shown) => fetchCalls(shown));
  // the reads of older pages out: a press while one is out queues behind it (fetchMoreCalls)
  const [olderOut, setOlderOut] = useState(0);
  const page = callsOf(filter);

  const older = async () => {
    setOlderOut((n) => n + 1);
    await followInSession(() => fetchMoreCalls(filter), { failed: refusalToast });
    setOlderOut((n) => n - 1);
  };

  return (
    <div className="w-full space-y-4">
      <ApiCallTokenFilter value={filter} tokens={tokens} onChange={setFilter} />
      {read.error !== undefined && <ReadFailure error={read.error} onRetry={() => void read.mutate()} />}
      {read.error === undefined && page === undefined && (
        <div className="grid place-items-center p-4">
          <LogoSpinner />
        </div>
      )}
      {read.error === undefined && page !== undefined && (
        <>
          {page.data.length === 0 && page.next_cursor === null && (
            <p className="text-13 text-secondary">
              {filter === ALL_CALLS
                ? t("account_settings.api_calls.empty.all")
                : t("account_settings.api_calls.empty.token")}
            </p>
          )}
          {page.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b-[0.5px] border-subtle text-11 text-tertiary">
                    {COLUMNS.map((column) => (
                      <th key={column} scope="col" className="py-2 pr-4 font-medium">
                        {t(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.data.map((call) => (
                    <ApiCallRow key={call.id} call={call} tokens={tokens} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {page.next_cursor !== null && (
            <Button variant="secondary" disabled={olderOut > 0} onClick={() => void older()}>
              {t("account_settings.api_calls.older")}
            </Button>
          )}
        </>
      )}
    </div>
  );
});
