/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { observable, runInAction, when } from "mobx";
import { oneAtATime } from "@/lib/one-at-a-time";

/**
 * The reads of a list of files that its user asks for by its buttons, which stay within reach meanwhile: each goes out
 * once nothing is being read, as it would take the place of a read that is out. A failure is the list's to say.
 */
export function useAskedReads(list: { readonly loading: boolean }) {
  const [asked] = useState(() => observable.set<"again" | "more">());
  const [inTurn] = useState(oneAtATime);
  const ask = (what: "again" | "more", read: () => Promise<void>) => {
    if (asked.has(what)) return;
    runInAction(() => asked.add(what));
    void inTurn(async () => {
      await when(() => !list.loading);
      await read();
    })
      .catch(() => undefined)
      .finally(() => runInAction(() => asked.delete(what)));
  };
  return { asking: asked.size > 0, askingMore: asked.has("more"), ask };
}
