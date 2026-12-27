/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// oxlint-disable-next-line no-restricted-imports -- the one the others go through
import useSWR from "swr";
import type { SWRConfiguration, SWRResponse } from "swr";
import { useSession } from "@/lib/auth/use-session";
import { sessionKey } from "@/lib/session-key";
import type { SessionKey } from "@/lib/session-key";

/**
 * Every fetch of a session, by name. SWR takes two fetches of one name and the same arguments for one and gives both the
 * one answer, so that a name stands for one thing to fetch, whoever asks for it.
 */
export type SessionFetchName =
  | "API_CALLS"
  | "API_TOKENS"
  | "ARCHIVED_ISSUE_DETAIL"
  | "ARCHIVED_ISSUE_FILTERS"
  | "ARCHIVED_PROJECTS"
  | "CURRENT_USER"
  | "CYCLE"
  | "CYCLE_ISSUE_FILTERS"
  | "CYCLE_PRIORITY_ISSUES"
  | "CYCLE_PROGRESS"
  | "DESCRIPTION_VERSION_HTML"
  | "FAVORITES"
  | "INTAKE_COUNTS"
  | "INTAKE_ISSUES"
  | "ISSUE_DESCRIPTION_VERSIONS"
  | "ISSUE_LIST"
  | "ISSUE_PARENT_CHILD_ISSUES"
  | "MODULE"
  | "MODULE_ISSUE_FILTERS"
  | "MODULE_LINKS"
  | "MODULE_PROGRESS"
  | "NOTIFICATIONS"
  | "NOTIFICATION_UNREAD_COUNT"
  | "PROFILE_ISSUE_FILTERS"
  | "PROJECT"
  | "PROJECTS"
  | "PROJECT_ARCHIVED_CYCLES"
  | "PROJECT_ARCHIVED_MODULES"
  | "PROJECT_CYCLES"
  | "PROJECT_ISSUE_FILTERS"
  | "PROJECT_LABELS"
  | "PROJECT_MEMBERS"
  | "PROJECT_MODULES"
  | "PROJECT_PREFERENCES"
  | "PROJECT_STATES"
  | "PROJECT_VIEWS"
  | "PROJECT_VIEW_PAGE"
  | "RECENT_VISITS"
  | "WEBHOOK"
  | "WEBHOOKS"
  | "WEBHOOK_DELIVERIES"
  | "WORKSPACES"
  | "WORKSPACE_DRAFTS"
  | "WORKSPACE_INVITATIONS"
  | "WORKSPACE_LABELS"
  | "WORKSPACE_MEMBERS"
  | "WORKSPACE_PREFERENCES"
  | "WORKSPACE_STATES"
  | "WORKSPACE_VIEWS"
  | "WORKSPACE_VIEW_PAGE"
  | "intake-duplicate"
  | "intake-issue"
  | "issue-by-identifier"
  | "issue-id-entry"
  | "peek-issue";

/** A fetch of the tab's session: its name and its arguments, of which an unknown one fetches nothing yet. */
export type SessionFetch = readonly [name: SessionFetchName, ...args: (string | undefined)[]];

/**
 * The one SWR configuration of every session fetch, over the app's (WEB_SWR_CONFIG): a fetch is made as a page mounts
 * (the app's revalidateOnMount: true) and as its key changes (the app's revalidateIfStale: true, for a key SWR has an
 * answer of), not when the tab regains focus, and a refusal is not retried: the page shows it, with its own retry
 * where it has one. A caller may pass the narrow options alone (v0 design §7.7). A list may shorten the deduping
 * interval: a restored permission needs a new read even immediately after an invalidated one, while requests still in
 * flight remain deduplicated. Capability owners may disable SWR's reconnect read: their image lifetime refreshes on
 * expiry, preserving the explicit retry budget; the images read by that lifetime alone, so they turn off SWR's mount
 * read and its read of a changed key too, and read with mutate. A read each of whose mounts makes its own (the browse
 * detail's route, the intake's selection: each owns the detail host and the input it keeps, M5 design §9) disables it
 * too, and SWR's mount read as well, and makes that read with mutate, so that an answer SWR keeps from an earlier mount
 * is never taken for its own. The two counts of FOCUS_READS alone may ask to be fetched again as the tab regains focus.
 */
const SESSION_FETCH: SWRConfiguration = { revalidateOnFocus: false, shouldRetryOnError: false };

/**
 * The reads fetched again as the tab regains focus, SWR's focus read (revalidateOnFocus: true), past its 5 seconds
 * since the read: the unread counts and the intake's pending counts, so that another's change is shown as the caller
 * comes back to the tab (the owner's decision of 2026-12-03, M8 design §15 D1; v0 design §7.7; M8 P5 spec §2.10). The
 * list is closed: the types refuse the option to another fetch's name given as an object literal, and the runtime
 * drops it from any other name, which a variable or a cast gets past the types with.
 */
const FOCUS_READS = ["NOTIFICATION_UNREAD_COUNT", "INTAKE_COUNTS"] as const;
type FocusRead = (typeof FOCUS_READS)[number];
/** FOCUS_READS as the runtime checks a fetch's name, any string, against it. */
const FOCUS = new Set<string>(FOCUS_READS);

/** The narrow options of every session fetch: none of them turns the session rules of SESSION_FETCH off. */
type NarrowOptions = Pick<SWRConfiguration, "dedupingInterval"> & {
  revalidateOnMount?: false;
  revalidateIfStale?: false;
  revalidateOnReconnect?: false;
};

/** What a caller that decides itself when to read, with mutate, may turn off of a shared fetch. */
export type OwnReads = Pick<NarrowOptions, "revalidateOnMount" | "revalidateIfStale">;

/** Every option a session fetch may pass: the narrow ones, and the focus read, which only FOCUS_READS keep. */
export type SessionFetchOptions = NarrowOptions & { revalidateOnFocus?: true };

/**
 * SWR for a fetch the tab's session makes into its stores (M3 design 7.1), the one way a component makes one: the
 * key is sessionKey's, so it carries the session's loginId; null fetches nothing, which is how a page leaves out
 * what its role may not read. The fetcher is given the fetch's arguments, every one known by then, so that what it
 * fetches is what the key names; it gives the store's Promise, so that a failure is the error SWR returns, never an
 * unhandled rejection. Every session fetch has the one configuration, SESSION_FETCH, with the narrow options it
 * passes; a count of FOCUS_READS may pass the focus read, as the literal { revalidateOnFocus: true }.
 */
export function useSessionSWR<T>(
  fetch: readonly [name: FocusRead, ...args: (string | undefined)[]] | null,
  fetcher: (...args: string[]) => Promise<T>,
  config: NarrowOptions & { revalidateOnFocus: true }
): SWRResponse<T>;
export function useSessionSWR<T>(
  fetch: SessionFetch | null,
  fetcher: (...args: string[]) => Promise<T>,
  config?: NarrowOptions
): SWRResponse<T>;
export function useSessionSWR<T>(
  fetch: SessionFetch | null,
  fetcher: (...args: string[]) => Promise<T>,
  config?: SessionFetchOptions
): SWRResponse<T> {
  const session = useSession();
  return useSWR(fetch && sessionKey(session, ...fetch), ([, , ...args]: SessionKey) => fetcher(...args), {
    ...SESSION_FETCH,
    ...(config?.dedupingInterval === undefined ? {} : { dedupingInterval: config.dedupingInterval }),
    ...(config?.revalidateOnMount === false ? { revalidateOnMount: false } : {}),
    ...(config?.revalidateIfStale === false ? { revalidateIfStale: false } : {}),
    ...(config?.revalidateOnReconnect === false ? { revalidateOnReconnect: false } : {}),
    ...(config?.revalidateOnFocus === true && fetch !== null && FOCUS.has(fetch[0]) ? { revalidateOnFocus: true } : {}),
  });
}
