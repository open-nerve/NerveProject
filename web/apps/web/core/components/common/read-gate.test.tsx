// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { expect, it, vi } from "vitest";
import { heldChange } from "@/lib/auth/fake-tab";
import { all, button, click, draw, host, press } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { ReadGate } from "./read-gate";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

// The one rule of a read that fails (v0 design 7.7): nothing held, why and a retry in its place, never a loader that
// does not end; something held, that stays, under a line that says so; refused what is held, why alone, in its place.
// Either retry says that it is out, and how many came to nothing.

const done = () => ({ error: undefined, mutate: vi.fn(async () => {}) });
const refused = (code = "server_busy", status = 503) => ({
  error: refusal(status, code),
  mutate: vi.fn(async () => {}),
});
type Gate = Parameters<typeof ReadGate>[0];
const show = (held: string[] | undefined, ...reads: Gate["reads"]) => gate({ held, reads });
const gate = ({ held, reads, ...rest }: Pick<Gate, "reads" | "whole" | "retry" | "above"> & { held?: string[] }) =>
  draw(
    <ReadGate reads={reads} held={held} loader={<p>loading</p>} {...rest}>
      {(rows) => rows.map((row) => <li key={row}>{row}</li>)}
    </ReadGate>
  );
const rows = () => [...host.querySelectorAll("li")].map((row) => row.textContent);

it("waits while nothing is held and no read has failed, the ones there are", async () => {
  await show(undefined, done(), undefined);
  expect(host.textContent).toBe("loading");
});

it("says why in place of the loader once a read failed, and its retry reads again what failed alone", async () => {
  const [read, first, second] = [done(), refused(), refused("internal")];
  await show(undefined, read, first, second);
  expect(host.textContent).toBe("errors.server_busycommon.retry");
  await click("common.retry");
  expect([read, first, second].map(({ mutate }) => mutate.mock.calls.length)).toEqual([0, 1, 1]);
});

it("keeps what is held, under a line that says why a read failed, with its retry, and no line while none did", async () => {
  await show(["one"], done());
  expect([rows(), all("alert")]).toEqual([["one"], []]);
  const row = host.querySelector("li");
  const read = refused();
  await show(["one"], done(), read);
  expect(rows()).toEqual(["one"]);
  // the same one, not another drawn in its place: a form in it would lose what is typed there
  expect(host.querySelector("li")).toBe(row);
  expect(all("alert").map((line) => line.textContent)).toEqual(["common.reread_failederrors.server_busycommon.retry"]);
  expect(all("alert")[0]!.compareDocumentPosition(host.querySelector("li")!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await click("common.retry");
  expect(read.mutate).toHaveBeenCalledOnce();
  // an empty list is held too: it is no list not read
  await show([], read);
  expect(host.textContent).toContain("common.reread_failed");
});

it.each([
  ["may not read", 403, "forbidden"],
  ["that is not there for him", 404, "planning.cycle_not_found"],
])("takes what is held away once nerve says it is one the caller %s, saying why, no retry", async (_, status, code) => {
  await show(["one"], refused(code, status));
  expect([rows(), all("button")]).toEqual([[], []]);
  expect(all("alert").map((line) => line.textContent)).toEqual([`errors.${code.replace(".", "_")}`]);
});

it("takes it all away as one of its reads is refused, and says that, whatever else failed", async () => {
  await show(["one"], refused(), refused("forbidden", 403), done());
  expect([rows(), host.textContent]).toEqual([[], "errors.forbidden"]);
});

it("keeps the whole of what it shows from standing without a part no read has given, only where it says so", async () => {
  const [part, again] = [
    { ...refused(), data: undefined },
    { ...refused(), data: {} },
  ];
  await gate({ held: ["one"], reads: [part] });
  expect(rows()).toEqual(["one"]);
  await gate({ held: ["one"], reads: [part], whole: true });
  expect([rows(), host.textContent]).toEqual([[], "errors.server_busycommon.retry"]);
  await gate({ held: ["one"], reads: [again], whole: true });
  expect(rows()).toEqual(["one"]);
});

it("offers no retry where none can be pressed, and stands what its place has above why nothing is there", async () => {
  await gate({ held: ["one"], reads: [refused()], retry: false });
  expect([rows(), all("button")]).toEqual([["one"], []]);
  await gate({ reads: [refused()], retry: false, above: <a href="/">close</a> });
  expect([all("button"), host.textContent]).toEqual([[], "closeerrors.server_busy"]);
  await gate({ held: ["one"], reads: [refused()], above: <a href="/">close</a> });
  expect(host.textContent).not.toContain("close");
});

it.each([
  ["in the place of what was not read", undefined],
  ["over what is held", ["one"]],
])(
  "says %s that the retry is out, once, its button keeping the focus, and how many came to nothing",
  async (_, held) => {
    vi.useFakeTimers();
    const sent = [heldChange<void>(), heldChange<void>()];
    const read = refused();
    read.mutate.mockImplementationOnce(() => sent[0]!.sent).mockImplementationOnce(() => sent[1]!.sent);
    await show(held, read);
    const retried = async (times: number) => {
      await press("common.retry");
      await click("common.retry");
      expect(read.mutate).toHaveBeenCalledTimes(times);
      expect(all("alert")[0]!.textContent).toContain("common.reading_again");
      // a browser takes the focus from a button disabled, which this document does not
      expect([button("common.retry").disabled, button("common.retry").ariaDisabled]).toEqual([false, "true"]);
      await act(async () => sent[times - 1]!.answer());
      expect(all("alert")[0]!.textContent).not.toContain("common.reading_again");
      // two that fail alike are told apart
      expect(all("alert")[0]!.textContent).toContain(`common.tried_again ${times}`);
      expect(document.activeElement).toBe(button("common.retry"));
    };
    await retried(1);
    await retried(2);
  }
);

/** The page of a list under its heading, by the reads as they now are: refused then read, as the retry has it. */
const page = (held: string[] | undefined, read: Gate["reads"][number]) =>
  draw(
    <main>
      <h1>the rows</h1>
      <ReadGate reads={[read]} held={held}>
        {(listed) => (
          <ul>
            {listed.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        )}
      </ReadGate>
    </main>
  );
/** Tabs to the retry, which has the focus as it is pressed. */
const onRetry = () => act(async () => button("common.retry").focus());

it("hands the focus from the retry to what was read, which the rest of the page follows from", async () => {
  await page(undefined, refused());
  await onRetry();
  // the stores hold it before the read says that it no longer fails
  await page(["one"], refused());
  expect(document.activeElement).toBe(button("common.retry"));
  await page(["one"], done());
  const list = host.querySelector("ul");
  expect(document.activeElement).toBe(list);
  // a place to go on from, not one more to stop at
  expect(list?.tabIndex).toBe(-1);
  await act(async () => list?.blur());
  expect(list?.hasAttribute("tabindex")).toBe(false);
});

it("hands the focus to the reason once nerve refuses what the retry asked for", async () => {
  await page(undefined, refused());
  await onRetry();
  await page(undefined, refused("forbidden", 403));
  expect(document.activeElement).toBe(all("alert")[0]);
});

it("leaves the focus where it is while the retry has not got it, as the page goes, and where what was read takes it", async () => {
  await page(["one"], refused());
  await page(["one"], done());
  expect(document.activeElement).toBe(document.body);
  await page(["one"], refused());
  await onRetry();
  await draw(<p>elsewhere</p>);
  expect(document.activeElement).toBe(document.body);
  // what was read may take it itself
  const search = (held: string | undefined, read: Gate["reads"][number]) =>
    draw(
      <ReadGate reads={[read]} held={held}>
        {(text) => (
          <form>
            {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- What is read with a field of its own to begin at. */}
            <input autoFocus defaultValue={text} />
          </form>
        )}
      </ReadGate>
    );
  await search(undefined, refused());
  await onRetry();
  await search("one", done());
  expect(document.activeElement).toBe(host.querySelector("input"));
});
