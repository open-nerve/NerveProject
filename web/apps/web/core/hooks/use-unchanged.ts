/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { comparer } from "mobx";

/**
 * The list as first given, for as long as each later one says the same. What is put together at each render from the
 * stores, which an observer has to read each time to be told of their changes, is then new to a memo or an effect only
 * once something in it is. It tells a change by a new object: one changed in place is the same object to it, and goes
 * unseen. The stores replace theirs.
 */
export function useUnchanged<T extends readonly unknown[] | undefined>(list: T): T {
  const [held, setHeld] = useState(list);
  if (comparer.structural(held, list)) return held;
  setHeld(list);
  return list;
}
