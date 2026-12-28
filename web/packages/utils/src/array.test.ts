/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from "vitest";
import { sortByCurrentUserThenSelected, sortBySelectedFirst } from "./array";

// The order of a dropdown's options: "none" is the one without a value.
const options = [{ value: null }, { value: "ann" }, { value: "bob" }, { value: "me" }, { value: "dan" }];
const names = (sorted: { value: string | null }[] | undefined) => sorted?.map(({ value }) => value ?? "none").join(" ");

describe("sortBySelectedFirst", () => {
  it.each([
    { selected: ["dan", "bob"], order: "bob dan none ann me", why: "the selected ones first, each part in its order" },
    { selected: "me", order: "me none ann bob dan", why: "one selected as a text" },
    { selected: [], order: "none ann bob me dan", why: "none selected" },
    { selected: null, order: "none ann bob me dan", why: "nothing to select" },
    { selected: ["gone"], order: "none ann bob me dan", why: "one that is no option" },
  ])("gives $order for $selected: $why", ({ selected, order }) => {
    expect(names(sortBySelectedFirst(options, selected))).toBe(order);
    expect(names(options), "the options given").toBe("none ann bob me dan");
  });
});

describe("sortByCurrentUserThenSelected", () => {
  it.each([
    { selected: ["dan"], order: "me dan none ann bob", why: "the caller, then the selected ones" },
    { selected: ["me", "bob"], order: "me bob none ann dan", why: "the caller first, selected or not" },
    { selected: undefined, order: "me none ann bob dan", why: "the caller, with none selected" },
  ])("gives $order for $selected: $why", ({ selected, order }) => {
    expect(names(sortByCurrentUserThenSelected(options, selected, "me"))).toBe(order);
  });

  it("puts the selected ones first where the caller is unknown", () => {
    expect(names(sortByCurrentUserThenSelected(options, ["dan"], undefined))).toBe("dan none ann bob me");
  });
});

it.each([undefined, []])("gives back %j, options that are not there yet", (none) => {
  expect(sortBySelectedFirst(none, ["ann"])).toBe(none);
  expect(sortByCurrentUserThenSelected(none, ["ann"], "me")).toBe(none);
});
