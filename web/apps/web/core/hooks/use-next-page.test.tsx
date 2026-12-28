// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Where the focus is as a list's next page is read by its button: on the button until the page is in, then on the first
// row that came, for a screen reader to say and the keyboard to go on from, be the button gone or not; on the button
// still where the page did not come; and wherever its user has gone meanwhile, be it nowhere, or was from the start.
import { act, useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlainButton } from "@nerve/propel/button";
import { all, button, click, draw, get, press, takeDown } from "@/lib/fake-dom";
import { toFirstNew } from "@/lib/focus";
import { useNextPage } from "./use-next-page";

/** Ends the read that is out with the rows as they are then, and whether there are more; load is each press's read. */
let end: (rows: string[], more: boolean, drawn?: boolean) => void;
const load = vi.fn();

/** A list whose rows are links once they are drawn, as those far out of sight are not yet. */
function List() {
  const [{ rows, more, drawn }, setPage] = useState({ rows: ["one", "two"], more: true, drawn: true });
  const [reading, setReading] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  end = (next, isMore, isDrawn = true) => {
    setPage({ rows: next, more: isMore, drawn: isDrawn });
    setReading(false);
  };
  const nextPage = useNextPage({
    reading,
    load: () => {
      load();
      setReading(true);
    },
    onward: toFirstNew(() => list.current?.children, "a"),
  });
  return (
    <>
      <input aria-label="search" />
      <ul ref={list}>
        {rows.map((row, at) => (
          <li key={row}>{(drawn || at < 2) && <a href={`/${row}`}>{row}</a>}</li>
        ))}
      </ul>
      {more && <PlainButton {...nextPage}>more</PlainButton>}
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  load.mockReset();
});
afterEach(takeDown);
const focused = () => document.activeElement?.textContent;

it.each([
  ["more to come", true],
  ["the last page, its button gone", false],
])("goes from the button, kept in use while the page is read, to the first row that came: %s", async (_, more) => {
  await draw(<List />);
  await press("more");
  await press("more");
  expect(load).toHaveBeenCalledOnce();
  expect([focused(), button("more").disabled, button("more").ariaDisabled]).toEqual(["more", false, "true"]);
  await act(async () => end(["one", "two", "three", "four"], more));
  expect(focused()).toBe("three");
});

it("waits for a row that is drawn only as it comes into sight", async () => {
  await draw(<List />);
  await press("more");
  await act(async () => end(["one", "two", "three"], false, false));
  expect(document.activeElement).toBe(document.body);
  await act(async () => end(["one", "two", "three"], false));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(focused()).toBe("three");
});

it("stays on the button where the page did not come, and goes on once another press brings it", async () => {
  await draw(<List />);
  await press("more");
  await act(async () => end(["one", "two"], true));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(focused()).toBe("more");
  await press("more");
  await act(async () => end(["one", "two", "three"], true));
  expect(focused()).toBe("three");
});

it.each([
  ["its button there still", true],
  ["its button gone", false],
])("goes nowhere from where nothing has the focus, the user having left the button: %s", async (_, more) => {
  await draw(<List />);
  await press("more");
  // as a press on what takes no focus does
  await act(async () => button("more").blur());
  await act(async () => end(["one", "two", "three"], more));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(document.activeElement).toBe(document.body);
});

it("goes nowhere from a button that the press gave no focus, as Safari's gives none to the pointer's", async () => {
  await draw(<List />);
  button("more").addEventListener("focus", ({ currentTarget }) => (currentTarget as HTMLButtonElement).blur());
  await click("more");
  expect([load.mock.calls.length, document.activeElement]).toEqual([1, document.body]);
  await act(async () => end(["one", "two", "three"], false));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(document.activeElement).toBe(document.body);
});

it("stays where the user has gone meanwhile", async () => {
  await draw(<List />);
  await press("more");
  await act(async () => get("textbox", "search").focus());
  await act(async () => end(["one", "two", "three"], false));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(document.activeElement).toBe(get("textbox", "search"));
  expect(all("link")).toHaveLength(3);
});
