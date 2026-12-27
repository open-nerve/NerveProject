// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { heldChange, lateSettlingsAnswering, pageSettled, signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { useFollowedChange, useFollowedChanges, useMounted } from "./use-followed-change";

// How a component follows the changes it sends (useFollowedChange, useFollowedChanges): one of a key at a time, shown
// out until nerve answers, and followed while the tab is in the session it was sent in and the component, or its page,
// is there. Row is a component of Page, which outlives it.

vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

let root: Root;
let one: ReturnType<typeof useFollowedChange>;
let many: ReturnType<typeof useFollowedChanges>;
let ofPage: ReturnType<typeof useFollowedChange>;

function Row({ page }: { page: ReturnType<typeof useMounted> }) {
  one = useFollowedChange();
  many = useFollowedChanges();
  ofPage = useFollowedChange(page);
  return null;
}
function Page({ row }: { row: boolean }) {
  const page = useMounted();
  return row ? <Row page={page} /> : null;
}
const show = (row: boolean) => act(async () => root.render(<Page row={row} />));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  signedIn();
  toasts.length = 0;
  root = createRoot(document.createElement("div"));
  await show(true);
});
afterEach(() => act(async () => root.unmount()));

/** The changes sent, each held until the test settles it. */
function held() {
  const change = heldChange<string>();
  return { ...change, sends: vi.fn(() => change.sent) };
}
const settled = (settle: () => void) =>
  act(async () => {
    settle();
    await pageSettled();
  });

it("is busy until nerve has answered, then follows the answer", async () => {
  const { sends, answer } = held();
  const done = vi.fn();
  let there: Promise<boolean> | undefined;
  await act(async () => void (there = one.send(sends, { done })));
  expect([one.busy, done.mock.calls]).toEqual([true, []]);
  await settled(() => answer("Sprint"));
  expect([one.busy, done.mock.calls, await there]).toEqual([false, [["Sprint"]], true]);
});

it("stays busy while what follows the answer is under way", async () => {
  const { sends, answer } = held();
  const page = heldChange<void>();
  await act(async () => void one.send(sends, { done: () => page.sent }));
  await settled(() => answer("Sprint"));
  expect(one.busy).toBe(true);
  await settled(() => page.answer());
  expect(one.busy).toBe(false);
});

it("says nerve's reason for a refusal in a toast, unless the caller shows it", async () => {
  const [first, second] = [held(), held()];
  const failed = vi.fn();
  await act(async () => void one.send(first.sends));
  await settled(() => first.refuse(refusal(403, "forbidden")));
  expect([one.busy, toasts]).toEqual([false, [{ type: "error", title: "toast.error", message: "errors.forbidden" }]]);
  const error = refusal(422, "validation_failed");
  await act(async () => void one.send(second.sends, { failed }));
  await settled(() => second.refuse(error));
  expect([failed.mock.calls, toasts.length]).toEqual([[[error]], 1]);
});

it("sends one at a time, though asked again in the same turn; settled, it sends the next", async () => {
  const [first, second, third] = [held(), held(), held()];
  const again: Promise<boolean>[] = [];
  await act(async () => {
    void one.send(first.sends);
    again.push(one.send(second.sends));
  });
  expect([second.sends.mock.calls.length, await again[0], one.busy]).toEqual([0, false, true]);
  await settled(() => first.refuse(refusal(403, "forbidden")));
  await act(async () => void one.send(third.sends));
  expect(third.sends).toHaveBeenCalledOnce();
});

it("sends the changes of two keys at once, each shown out until its own is answered", async () => {
  const [first, second, again] = [held(), held(), held()];
  await act(async () => {
    void many.send("docs", first.sends);
    void many.send("site", second.sends);
    void many.send("docs", again.sends);
  });
  expect([[...many.out], again.sends.mock.calls.length]).toEqual([["docs", "site"], 0]);
  await settled(() => first.answer(""));
  expect([...many.out]).toEqual(["site"]);
});

const late = lateSettlingsAnswering("Sprint");

it.each(late)("follows nothing of a change that $settles once its component has gone", async ({ settle }) => {
  const change = held();
  const [done, failed] = [vi.fn(), vi.fn()];
  let there: Promise<boolean> | undefined;
  await act(async () => void (there = one.send(change.sends, { done, failed })));
  await show(false);
  await settled(() => settle(change));
  expect([done.mock.calls, failed.mock.calls, await there]).toEqual([[], [], false]);
});

it("follows a change given its page while the page is there, though its component has gone", async () => {
  const [kept, left] = [held(), held()];
  const done = vi.fn();
  await act(async () => void ofPage.send(kept.sends, { done }));
  await show(false);
  await settled(() => kept.answer("Sprint"));
  expect(done.mock.calls).toEqual([["Sprint"]]);
  await show(true);
  await act(async () => void ofPage.send(left.sends, { done }));
  await act(async () => root.render(null));
  await settled(() => left.answer("Retro"));
  expect(done.mock.calls).toEqual([["Sprint"]]);
});

it.each(late)("follows nothing of a change that $settles in another account's session", async ({ settle }) => {
  const change = held();
  const [done, failed] = [vi.fn(), vi.fn()];
  await act(async () => void one.send(change.sends, { done, failed }));
  switchAccount();
  await settled(() => settle(change));
  expect([done.mock.calls, failed.mock.calls, one.busy]).toEqual([[], [], false]);
});
