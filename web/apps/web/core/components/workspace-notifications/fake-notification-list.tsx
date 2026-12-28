/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The notifications page's list in the tests of the list and of its cards (P4 spec 2.5, 2.6): at acme's address, under
// the page's state (read as it renders), its fetches made into the stores of a tab of notificationTab against a fake
// nerve, which the test answers. A test that imports this file starts at noon of 20 November 2026 with such a tab and an
// empty SWR cache.

import { act } from "react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, vi } from "vitest";
import type { Notification, NotificationPage } from "@nerve/api-client";
import type { Call, FakeNerve } from "@/lib/auth/fake-nerve";
import { GuardedPage } from "@/components/common/fake-held-input";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { draw, takeDown } from "@/lib/fake-dom";
import { acme, notificationOf, notificationRequests, notificationTab } from "@/store/notification/fake-notifications";
import { NotificationPageStateProvider, useNotificationPageState } from "./page-state";
import { NotificationList } from "./sidebar/list";

/** The page's state as the page last rendered it. */
export const pageState = { current: undefined as unknown as ReturnType<typeof useNotificationPageState> };

function Read() {
  pageState.current = useNotificationPageState();
  return null;
}

/** The notifications page's list, under the page's state; head, a part of the page's head, before it. */
const listPage = (head?: ReactNode) => (
  <NotificationPageStateProvider>
    <Read />
    {head}
    <NotificationList />
  </NotificationPageStateProvider>
);

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

/** The tab the list is in, and its SWR cache, which holds what was read as the list is drawn again. */
export let tab: Awaited<ReturnType<typeof notificationTab>>;
let cache: Map<string, unknown>;
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-20T12:00:00Z") });
  tab = await notificationTab();
  cache = new Map();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

const drawList = (page: ReactNode) =>
  draw(<SWRConfig value={{ provider: () => cache as never }}>{page}</SWRConfig>, tab.app);

/** Draws listPage at acme's address, under the guard that asks before input is lost. */
export const renderGuardedList = (head: ReactNode) =>
  drawList(
    <GuardedPage at={`/${acme.slug}/notifications`} path="/:workspaceSlug/notifications">
      {listPage(head)}
    </GuardedPage>
  );

/** Draws listPage at acme's address. */
export const renderList = (head?: ReactNode) =>
  drawList(
    <MemoryRouter initialEntries={[`/${acme.slug}/notifications`]}>
      <Routes>
        <Route path="/:workspaceSlug/notifications" element={listPage(head)} />
      </Routes>
    </MemoryRouter>
  );

/** The user closes the page, and opens another: its stores and its cache are new. */
export async function openAnother() {
  await draw(null);
  tab.app.dispose();
  tab = await notificationTab();
  cache = new Map();
}

/** The page changes its state as does says, and renders what follows. */
export const changeState = (does: (state: ReturnType<typeof useNotificationPageState>) => void) =>
  act(async () => does(pageState.current));

/** The read of acme's list nerve receives after the `before` reads it received so far. */
export async function listRead(nerve: FakeNerve, before: number): Promise<Call> {
  const path = notificationRequests.list(acme);
  await act(async () => until(() => nerve.to(path).length > before, "the list's read"));
  return nerve.to(path)[before]!;
}

/** Time passes for the answers given to settle into the stores and the page. */
export const settled = () => act(async () => vi.advanceTimersByTimeAsync(50));

/** nerve answers a request with body (200), and the page shows what follows. */
export async function answer(call: Call, body: NotificationPage | object) {
  call.answer(json(200, body));
  await settled();
}

/** The cards the list shows, each by its work item ("WEB-2 Two"). */
export const cards = (host: HTMLElement) =>
  [...host.querySelectorAll("li")].map((card) => card.textContent?.match(/WEB-\d+ [A-Z][a-z]+/)?.[0]);

/** The card of the work item ("WEB-2 Two"). */
export const cardOf = (host: HTMLElement, issue: string) =>
  [...host.querySelectorAll("li")].find((card) => card.textContent?.includes(issue));

/**
 * One of the caller's notifications in acme (notificationOf), of WEB-sequence, a work item named by name, its id
 * n-<name in lower case>, unless fields say otherwise.
 */
export function noteOf(name: string, sequence: number, fields: Partial<Notification> = {}): Notification {
  const base = notificationOf(name.toLowerCase());
  return {
    ...base,
    issue_id: `i-web-${sequence}`,
    data: { ...base.data, issue: { ...base.data.issue, id: `i-web-${sequence}`, name, sequence_id: sequence } },
    ...fields,
  };
}
