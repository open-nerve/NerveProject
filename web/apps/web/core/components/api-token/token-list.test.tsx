// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the list of the account's tokens says of its read: why it failed, with a retry, or was refused, without one;
// over the tokens it has, that they could not be read again. The store, SWR and HTTP are real.
import { SWRConfig } from "swr";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiToken } from "@nerve/api-client";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { all, backOnline, draw, host, press, settle, takeDown } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { ApiTokenList } from "./token-list";

vi.mock("./token-list-item", () => ({ ApiTokenListItem: ({ token }: { token: ApiToken }) => <p>{token.label}</p> }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const token: ApiToken = {
  id: "t",
  label: "deploys",
  description: "",
  expires_at: null,
  last_used_at: null,
  created_at: "2026-10-30T00:00:00Z",
};
const reads = () => tab.nerve.to("/api/v0/me/api-tokens");
const answer = async (with_: Parameters<Call["answer"]>[0]) => {
  await act(async () => reads().at(-1)!.answer(with_));
  await settle();
};
const said = () => all("alert").map(({ textContent }) => textContent);
const shown = () => [...host.querySelectorAll("p")].map(({ textContent }) => textContent);
beforeEach(async () => {
  await draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ApiTokenList empty={<p>none</p>} />
    </SWRConfig>,
    tab.app
  );
});

it("says why the tokens could not be read, and shows them, or that there are none, once they are", async () => {
  await answer(problem(503, "server_busy"));
  expect([said(), shown()]).toEqual([["errors.server_busycommon.retry"], []]);
  await press("common.retry");
  await answer(json(200, { data: [], next_cursor: null }));
  expect([said(), shown()]).toEqual([[], ["none"]]);
});

it("says why nerve refused them, without a retry", async () => {
  await answer(problem(403, "forbidden"));
  expect([said(), shown()]).toEqual([["errors.forbidden"], []]);
});

it("keeps the tokens it has under why they could not be read again", async () => {
  await answer(json(200, { data: [token], next_cursor: null }));
  await backOnline();
  await settle();
  expect(reads()).toHaveLength(2);
  await answer(problem(503, "server_busy"));
  expect([said(), shown()]).toEqual([["common.reread_failederrors.server_busycommon.retry"], ["deploys"]]);
});
