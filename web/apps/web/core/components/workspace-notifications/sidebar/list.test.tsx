// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { pageOf } from "@/store/notification/fake-notifications";
import { answer, cards, changeState, listRead, noteOf, renderList, tab } from "../fake-notification-list";
import { signedIn } from "@/lib/auth/fake-tab";
import { button, find, host, press, settle } from "@/lib/fake-dom";

// The notifications page's list (P4 spec 2.4, 2.6, R7, R21): the first page of the route's workspace's notifications
// its filters select, by the session's SWR keyed by them (useNotificationList), so that a change of filters reads the
// list they name; a wait while nerve has not answered, why nerve could not read it with a retry (never a wait that does
// not end), the tab's own empty state; "Load more", a button, while nerve gives a cursor, out of use while it reads,
// over a page of no rows too (re-93 m6). The store and HTTP are real; SWR is, with the test's cache. @nerve/i18n's
// text is its key, then the values it was given; the empty state says its title.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/empty-state", () => ({
  EmptyStateCompact: (props: { title?: string }) => <p data-empty-state>{props.title}</p>,
}));

const nerve = () => tab.nerve;
const one = noteOf("One", 1);
const two = noteOf("Two", 2);
const placeholder = () => host.querySelector('[role="status"]');
const failure = () => host.querySelector('[role="alert"]');
const emptyState = () => host.querySelector("[data-empty-state]")?.textContent;
const loadMore = () => find("button", "common.load_more") ?? find("button", "common.loading");

describe("NotificationList", () => {
  it("reads the first page of the list its filters select, and the list they name as they change", async () => {
    await renderList();
    const first = await listRead(nerve(), 0);
    expect(first.query).toEqual({ tab: "all", archived: "false", snoozed: "false", limit: "100" });
    await answer(first, pageOf([one]));
    expect(cards(host)).toEqual(["WEB-1 One"]);

    await changeState((state) => state.toggleUnread());
    const unread = await listRead(nerve(), 1);
    expect(unread.query).toEqual({ tab: "all", read: "false", archived: "false", snoozed: "false", limit: "100" });
    await answer(unread, pageOf([two]));
    expect(cards(host)).toEqual(["WEB-2 Two"]);

    await changeState((state) => state.setTab("mentions"));
    const mentions = await listRead(nerve(), 2);
    expect(mentions.query).toEqual({
      tab: "mentions",
      read: "false",
      archived: "false",
      snoozed: "false",
      limit: "100",
    });
  });

  it("reads a list it held again as soon as its filters name it once more, so that what a change moved into it shows", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([one]));
    await changeState((state) => state.toggleSnoozed());
    await answer(await listRead(nerve(), 1), pageOf([]));
    // back to the default view, then the snoozed again at once, well within SWR's default deduping interval
    await changeState((state) => state.toggleSnoozed());
    await answer(await listRead(nerve(), 2), pageOf([one]));
    await changeState((state) => state.toggleSnoozed());
    const again = await listRead(nerve(), 3);
    expect(again.query).toMatchObject({ archived: "false", snoozed: "true" });
    await answer(again, pageOf([two]));
    expect(cards(host)).toEqual(["WEB-2 Two"]);
  });

  it("waits for nerve's first page, saying it is loading", async () => {
    await renderList();
    const first = await listRead(nerve(), 0);
    expect(placeholder()?.textContent).toContain("common.loading");
    expect(failure()).toBeNull();
    await answer(first, pageOf([one]));
    expect(placeholder()).toBeNull();
  });

  it("says why nerve could not read the list, waiting no more, and reads it again on retry", async () => {
    await renderList();
    const first = await listRead(nerve(), 0);
    first.answer(problem(503, "server_busy"));
    await settle();
    expect(failure()?.textContent).toContain("errors.server_busy");
    expect(placeholder()).toBeNull();
    await act(async () => button("common.retry").click());
    const again = await listRead(nerve(), 1);
    await answer(again, pageOf([one]));
    expect(failure()).toBeNull();
    expect(cards(host)).toEqual(["WEB-1 One"]);
  });

  it("keeps the cards as nerve fails to give them again, and says so above them", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([one]));
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    await act(async () => void window.dispatchEvent(new Event("online")));
    (await listRead(nerve(), 1)).answer(problem(503, "server_busy"));
    await settle();
    expect(cards(host)).toEqual(["WEB-1 One"]);
    expect(failure()?.textContent).toContain("common.reread_failed");
  });

  it("says each tab's own empty state", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([]));
    expect(emptyState()).toBe("workspace_empty_state.inbox_sidebar_all.title");
    await changeState((state) => state.setTab("mentions"));
    await answer(await listRead(nerve(), 1), pageOf([]));
    expect(emptyState()).toBe("workspace_empty_state.inbox_sidebar_mentions.title");
    expect(loadMore()).toBeUndefined();
  });

  it("offers load more, not the empty state, over a page of no rows that has a cursor (re-93 m6)", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([], "c-1"));
    expect(emptyState()).toBeUndefined();
    expect(loadMore()?.textContent).toBe("common.load_more");
  });

  it("offers load more, a button, only while nerve gives a cursor; out of use while it reads the next page by it", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([one], "c-1"));
    expect(loadMore()?.tagName).toBe("BUTTON");
    expect(loadMore()?.getAttribute("type")).toBe("button");
    await press(loadMore());
    const next = await listRead(nerve(), 1);
    expect(next.query).toMatchObject({ tab: "all", cursor: "c-1", limit: "100" });
    expect(loadMore()?.textContent).toBe("common.loading");
    expect([loadMore()?.ariaDisabled, document.activeElement]).toEqual(["true", loadMore()]);
    await answer(next, pageOf([two]));
    expect(cards(host)).toEqual(["WEB-1 One", "WEB-2 Two"]);
    expect(loadMore()).toBeUndefined();
    expect(document.activeElement, "the first card that came").toBe(
      host.querySelectorAll("li")[1]?.querySelector("button")
    );
  });

  it("says why nerve could not read the next page, and offers load more again", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([one], "c-1"));
    await act(async () => loadMore()?.click());
    (await listRead(nerve(), 1)).answer(problem(503, "server_busy"));
    await settle();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.server_busy" }]);
    expect(loadMore()?.textContent).toBe("common.load_more");
    expect(loadMore()?.ariaDisabled).toBe("false");
    expect(cards(host)).toEqual(["WEB-1 One"]);
  });

  it("says nothing of nerve's refusal of the next page once the tab has moved to another account meanwhile", async () => {
    await renderList();
    await answer(await listRead(nerve(), 0), pageOf([one], "c-1"));
    await act(async () => loadMore()?.click());
    const next = await listRead(nerve(), 1);
    signedIn("two");
    next.answer(problem(503, "server_busy"));
    await settle();
    expect(toasts).toEqual([]);
  });
});
