/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Only the two counts may ask SWR to fetch them again as the tab regains focus (M8 P5 spec §2.10; v0 design §7.7), and
// the types say so of an object literal: another read's fetch, or a fetch whose name is any string, does not compile
// with it, nor does a count with it turned off. A variable that shares an option with the narrow ones, or a cast, gets
// through the types, and the runtime drops it (use-session-swr.test.ts): the two layers together keep the rule.
// make lint-web's type check holds each @ts-expect-error, which sits right above its call: two overloads that fail at
// different arguments are reported at the call.
import { expect, it, vi } from "vitest";
import type { SessionFetch } from "./use-session-swr";
import { useSessionSWR } from "./use-session-swr";

vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "starting" }) }));

/** Never called: the reads that hand useSessionSWR the option, the two counts' and others'. */
function useReads(fetcher: () => Promise<number>, fetch: SessionFetch) {
  return [
    useSessionSWR(["NOTIFICATION_UNREAD_COUNT", "id-acme", "acme"], fetcher, { revalidateOnFocus: true }),
    useSessionSWR(["INTAKE_COUNTS", "id-acme", "acme", "p-web"], fetcher, { revalidateOnFocus: true }),
    useSessionSWR(null, fetcher, { revalidateOnFocus: true }),
    useSessionSWR(["CURRENT_USER"], fetcher, { revalidateOnReconnect: false }),
    // @ts-expect-error another read cannot ask for it
    useSessionSWR(["CURRENT_USER"], fetcher, { revalidateOnFocus: true }),
    // @ts-expect-error nor beside the narrow options
    useSessionSWR(["ISSUE_LIST", "ws", "A"], fetcher, { dedupingInterval: 0, revalidateOnFocus: true }),
    // @ts-expect-error nor a fetch whose name is any string
    useSessionSWR(fetch, fetcher, { revalidateOnFocus: true }),
    // @ts-expect-error nor a count with it turned off: the option is true, or not given
    useSessionSWR(["INTAKE_COUNTS", "id-acme", "acme", "p-web"], fetcher, { revalidateOnFocus: false }),
  ];
}

it("lets the two counts alone ask to be fetched again as the tab regains focus", () => {
  expect(useReads).toBeTypeOf("function");
});
