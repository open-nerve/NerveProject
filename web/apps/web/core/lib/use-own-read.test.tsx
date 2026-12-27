// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WEB_SWR_CONFIG } from "@nerve/constants";
import { heldChange, type HeldChange } from "@/lib/auth/fake-tab";
import { OWN_READ, useOwnRead } from "./use-own-read";
import { useSessionSWR } from "./use-session-swr";

// A read that is each mount's own (useOwnRead), over real SWR, which holds the last answer from one mount to the next.

vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "x" }) }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let reads: HeldChange<string>[];
let shown: { data: string | undefined; answered: boolean; settled: boolean };
let again: () => Promise<unknown>;
function Page({ on }: { on: boolean }) {
  const read = useSessionSWR(
    on ? ["issue-by-identifier"] : null,
    () => {
      const change = heldChange<string>();
      reads.push(change);
      return change.sent;
    },
    OWN_READ
  );
  again = read.mutate;
  shown = { data: read.data, ...useOwnRead(read, on) };
  return null;
}
const cache = new Map();
const show = (page: "on" | "off" | "none") =>
  act(async () =>
    root.render(
      <SWRConfig value={{ ...WEB_SWR_CONFIG, provider: () => cache }}>
        {page !== "none" && <Page on={page === "on"} />}
      </SWRConfig>
    )
  );
beforeEach(() => {
  cache.clear();
  reads = [];
  root = createRoot(document.createElement("div"));
});
afterEach(() => act(async () => root.unmount()));

it("is settled by this mount's own answer, never by one an earlier mount left", async () => {
  await show("on");
  await act(async () => reads[0]!.answer("first"));
  expect(shown).toEqual({ data: "first", answered: true, settled: true });
  await show("none");
  await show("on");
  expect([reads.length, shown]).toEqual([2, { data: "first", answered: false, settled: false }]);
  await act(async () => reads[1]!.answer("second"));
  expect(shown).toEqual({ data: "second", answered: true, settled: true });
});

it("is settled by a refusal too, and not while a retry is out", async () => {
  await show("on");
  await act(async () => reads[0]!.refuse(new Error("refused")));
  expect(shown).toEqual({ data: undefined, answered: true, settled: true });
  await act(async () => void again());
  expect(shown).toEqual({ data: undefined, answered: true, settled: false });
  await act(async () => reads[1]!.answer("read"));
  expect(shown).toEqual({ data: "read", answered: true, settled: true });
});

it("reads nothing until it is to, and has no answer of its own till then", async () => {
  await show("on");
  await act(async () => reads[0]!.answer("earlier"));
  await show("none");
  await show("off");
  expect([reads.length, shown.answered]).toEqual([1, false]);
  await show("on");
  expect([reads.length, shown]).toEqual([2, { data: "earlier", answered: false, settled: false }]);
  await act(async () => reads[1]!.answer("own"));
  expect(shown).toEqual({ data: "own", answered: true, settled: true });
});
