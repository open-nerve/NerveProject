// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { all, click, draw, host } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { ReadGate } from "./read-gate";

// The one rule of a read that fails (v0 design 7.7): nothing held, why and a retry in its place, never a loader that does
// not end; something held, that stays, under a line that says so.

const done = () => ({ error: undefined, mutate: vi.fn(async () => {}) });
const refused = (code = "server_busy") => ({ error: refusal(503, code), mutate: vi.fn(async () => {}) });
const show = (held: string[] | undefined, ...reads: Parameters<typeof ReadGate>[0]["reads"]) =>
  draw(
    <ReadGate reads={reads} held={held} loader={<p>loading</p>}>
      {(rows) => rows.map((row) => <li key={row}>{row}</li>)}
    </ReadGate>
  );
const rows = () => [...host.querySelectorAll("li")].map((row) => row.textContent);

it("waits while nothing is held and no read has failed, the ones there are", async () => {
  await show(undefined, done(), undefined);
  expect(host.textContent).toBe("loading");
});

it("says why in place of the loader once a read failed, and its retry reads again what failed alone", async () => {
  const [read, first, second] = [done(), refused(), refused("forbidden")];
  await show(undefined, read, first, second);
  expect(host.textContent).toBe("errors.server_busycommon.retry");
  await click("common.retry");
  expect([read, first, second].map(({ mutate }) => mutate.mock.calls.length)).toEqual([0, 1, 1]);
});

it("keeps what is held, under a line that says why a read failed, with its retry, and no line while none did", async () => {
  await show(["one"], done());
  expect([rows(), all("alert")]).toEqual([["one"], []]);
  const read = refused();
  await show(["one"], done(), read);
  expect(rows()).toEqual(["one"]);
  expect(all("alert").map((line) => line.textContent)).toEqual(["common.reread_failederrors.server_busycommon.retry"]);
  expect(all("alert")[0]!.compareDocumentPosition(host.querySelector("li")!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await click("common.retry");
  expect(read.mutate).toHaveBeenCalledOnce();
  // an empty list is held too: it is no list not read
  await show([], read);
  expect(host.textContent).toContain("common.reread_failed");
});
