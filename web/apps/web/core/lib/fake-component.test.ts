/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { expect, it } from "vitest";
import { drawnOnce } from "./fake-component";

it("gives what a hook gives as it is first drawn", () => {
  const given = drawnOnce(() => {
    const [count] = useState(3);
    return useCallback(() => count, [count]);
  });
  expect(given()).toBe(3);
});

it.each([
  ["useEffect", () => useEffect(() => undefined)],
  ["useLayoutEffect", () => useLayoutEffect(() => undefined)],
])("refuses a hook that has an effect, which it would not run: %s", (name, hook) => {
  expect(() => drawnOnce(hook)).toThrow(`drawnOnce runs no ${name}`);
});
