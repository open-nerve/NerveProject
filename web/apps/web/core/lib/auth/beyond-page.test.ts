// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which requests a page sends with keepalive, so that they reach nerve though the page is gone: the writes of a page
// that nobody sees or that is going away, as far as the browser takes them, 64 KiB together. The requests are made as
// the app's client makes them.
import { createClient } from "@nerve/api-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MeasuredRequest, sendBeyondPage } from "./beyond-page";

let sent: { keepalive: boolean; answer: (status?: number) => void; fail: () => void }[];
beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    (_request: Request, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        sent.push({
          keepalive: !!init?.keepalive,
          answer: (status = 200) => resolve(new Response("{}", { status })),
          fail: () => reject(new TypeError("Failed to fetch")),
        });
      })
  );
});
afterEach(async () => {
  for (const { answer } of sent) answer();
  await turn();
  window.dispatchEvent(new Event("pageshow"));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const turn = () => new Promise((resolve) => setTimeout(resolve));

const client = createClient({ baseUrl: "http://nerve.test", Request: MeasuredRequest, fetch: sendBeyondPage });
/** Saves a description of so many bytes, with what the request carries beside it. */
const AROUND = JSON.stringify({ description_html: "" }).length;
async function save(bytes: number, text = "a") {
  const description_html = text.repeat((bytes - AROUND) / new Blob([text]).size);
  const saving = client.PATCH("/api/v0/issues/{issue_id}", {
    params: { path: { issue_id: "x" } },
    body: { description_html },
  });
  await turn();
  return saving.catch((error: unknown) => error);
}
const kept = () => sent.map(({ keepalive }) => keepalive);
const hide = () => vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
const MOST = 64 * 1024;

it("not those of a page that is shown", async () => {
  void save(100);
  await turn();
  expect(kept()).toEqual([false]);
});

it("the writes of a page put in the background, and not its reads", async () => {
  hide();
  void save(100);
  void client.GET("/api/v0/issues/{issue_id}", { params: { path: { issue_id: "x" } } });
  await turn();
  expect(kept()).toEqual([true, false]);
});

it("the writes of a page that is going away, until it is back", async () => {
  window.dispatchEvent(new Event("pagehide"));
  void save(100);
  await turn();
  window.dispatchEvent(new Event("pageshow"));
  void save(100);
  await turn();
  expect(kept()).toEqual([true, false]);
});

it.each([
  ["as many bytes as the browser takes", MOST, "a", true],
  ["one more", MOST + 1, "a", false],
  ["fewer letters than that, of three bytes each", AROUND + 3 * 22_000, "字", false],
])("one of %s", async (_what, bytes, text, keepalive) => {
  hide();
  void save(bytes, text);
  await turn();
  expect(kept()).toEqual([keepalive]);
});

it("not one that goes beyond with those still out, answered or failed", async () => {
  hide();
  void save(MOST - 1000);
  await turn();
  void save(2000);
  await turn();
  sent[0]!.fail();
  await turn();
  void save(2000);
  await turn();
  expect(kept()).toEqual([true, false, true]);
});

it("the copy of a request sent again, by its own size", async () => {
  hide();
  const [small, large] = [100, MOST + 1].map(
    (size) => new MeasuredRequest("http://nerve.test/", { method: "PATCH", body: "a".repeat(size) })
  );
  void sendBeyondPage(small!.clone());
  void sendBeyondPage(large!.clone());
  await turn();
  expect(kept()).toEqual([true, false]);
});
