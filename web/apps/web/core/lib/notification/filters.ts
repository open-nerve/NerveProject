/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type {
  MarkAllNotificationsReadRequest,
  Notification,
  NotificationTab,
  NotificationType,
  operations,
} from "@nerve/api-client";
// lib
import { byTheClock } from "@/lib/today";

/**
 * The query of a page of the caller's notifications, as nerve takes it: the tab, the type's senders, the three
 * booleans, the page size, and the cursor as nerve answered it (listQuery).
 */
export type NotificationListQuery = NonNullable<operations["listNotifications"]["parameters"]["query"]>;

/**
 * The filters of the caller's notifications, as the notifications page holds them (P4 spec 2.2, 2.5): a tab; in the
 * all tab, the senders to list (none, every one); the unread alone; the archived alone; the snoozed alone.
 */
export type NotificationFilters = {
  tab: NotificationTab;
  types: readonly NotificationType[];
  unread: boolean;
  archived: boolean;
  snoozed: boolean;
};

/** The filters the notifications page opens with (P4 spec 2.2, 2.5): the all tab, every sender, none of the toggles. */
export const DEFAULT_FILTERS: NotificationFilters = {
  tab: "all",
  types: [],
  unread: false,
  archived: false,
  snoozed: false,
};

/** The toggles of the filters, in the order a key names those that are on. */
const TOGGLES = ["unread", "archived", "snoozed"] as const;

/** A page of the caller's notifications holds at most 100: nerve takes 1–100 (R21, the contract's T3). */
const PAGE_SIZE = 100;

/**
 * The senders the filters select, as nerve is asked for them: each once, in order (assigned, created, subscribed);
 * none in the mentions tab, where nerve takes no type (the contract's T2, R10).
 */
const typesOf = (filters: NotificationFilters): NotificationType[] =>
  filters.tab === "all" ? [...new Set(filters.types)].toSorted() : [];

/**
 * @description the filters as one string, the same for any filters that list the same notifications: the tab, the
 * types it selects (typesOf), and the toggles that are on, each part after a ";"; filtersOf gives back the filters it
 * names, so that what a list's key names is what it fetches (re-93 m5)
 */
export const filterKey = (filters: NotificationFilters): string =>
  [filters.tab, typesOf(filters).join(","), TOGGLES.filter((toggle) => filters[toggle]).join(",")].join(";");

/** @description the filters a key of filterKey names: the types in order, each once, none in the mentions tab */
export function filtersOf(key: string): NotificationFilters {
  const [tab, types, toggles] = key.split(";");
  const on = new Set(toggles.split(","));
  return {
    tab: tab as NotificationTab,
    types: types === "" ? [] : (types.split(",") as NotificationType[]),
    unread: on.has("unread"),
    archived: on.has("archived"),
    snoozed: on.has("snoozed"),
  };
}

/**
 * @description the query of a page of the notifications the filters select (P4 spec 2.2): always the tab, archived
 * and snoozed, false unless on (T7), and pages of 100 (T3); the types only in the all tab and only when there are some
 * (T2, T8: nerve refuses a type in the mentions tab and an empty one); read=false for the unread alone, no read
 * otherwise (T5: read=true lists the read alone); the cursor only as nerve answered it (T4)
 */
export function listQuery(filters: NotificationFilters, cursor?: string): NotificationListQuery {
  const types = typesOf(filters);
  return {
    tab: filters.tab,
    ...(types.length > 0 ? { type: types } : {}),
    ...(filters.unread ? { read: false } : {}),
    archived: filters.archived,
    snoozed: filters.snoozed,
    limit: PAGE_SIZE,
    ...(cursor === undefined ? {} : { cursor }),
  };
}

/**
 * @description whether the notification is snoozed at now: its snoozed_till is after now; one whose snooze is over is
 * an ordinary notification again, listed and counted as any other (the contract's T6)
 */
export const snoozedNow = (notification: Pick<Notification, "snoozed_till">, now: Date): boolean =>
  notification.snoozed_till !== null && new Date(notification.snoozed_till).getTime() > now.getTime();

/** @description snoozedNow for what is drawn, which is drawn again as the snooze ends (today.ts) */
export const isSnoozed = byTheClock((now, notification: Pick<Notification, "snoozed_till">) =>
  snoozedNow(notification, now)
);

/**
 * @description whether a list of the filters lists the notification at now, as nerve would: its tab (the mentions are
 * those sent as mentioned), the senders its types select, archived, and, of those not archived, snoozed now
 * (snoozedNow): the archived are listed snoozed or not, so that a snoozed one read in the archived view stays there
 * (M8 P5 spec §2.7); never its read state, so that one read where the unread are listed stays in place (R8)
 */
export function matches(notification: Notification, filters: NotificationFilters, now: Date): boolean {
  const types = typesOf(filters);
  return (
    (filters.tab === "mentions") === (notification.sender === "mentioned") &&
    (types.length === 0 || types.some((type) => type === notification.sender)) &&
    (notification.archived_at !== null) === filters.archived &&
    (filters.archived || snoozedNow(notification, now) === filters.snoozed)
  );
}

/**
 * @description the body of mark all read for the filters (P4 spec 2.2, R9): the tab, archived and snoozed as the list
 * selects them; the all tab's types as an array only when there are some (T2; T8: type is one or more senders); no
 * read, as it marks the unread ones whether the list shows them alone or not
 */
export function markAllBody(filters: NotificationFilters): MarkAllNotificationsReadRequest {
  const types = typesOf(filters);
  return {
    tab: filters.tab,
    ...(types.length > 0 ? { type: types } : {}),
    archived: filters.archived,
    snoozed: filters.snoozed,
  };
}

/**
 * @description the changes a card offers in a list of the filters (R25): archive (or unarchive) unless the snoozed are
 * listed, snooze (its menu) unless the archived are, so that the page never makes a notification both archived and
 * snoozed. nerve lists one made so elsewhere in the archived view, its snoozed applying to those not archived alone;
 * there it can be unarchived, back into the snoozed view (M8 P5 spec §2.7)
 */
export const viewOffers = (filters: NotificationFilters): { archive: boolean; snooze: boolean } => ({
  archive: !filters.snoozed,
  snooze: !filters.archived,
});
