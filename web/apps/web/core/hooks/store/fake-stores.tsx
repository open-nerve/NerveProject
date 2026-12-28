/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState, type ReactNode } from "react";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { RootStore } from "@/store/root.store";
import { StoreContext } from "./store-context";

/**
 * A session's stores that hold nothing, over a nerve that answers nothing: for a page whose test says itself what the
 * hooks of the stores it is about give, and which reads of the others only that they have nothing yet.
 */
export function EmptyStores({ children }: { children: ReactNode }) {
  const [stores] = useState(() => new RootStore(new FakeNerve().client()));
  return <StoreContext.Provider value={stores}>{children}</StoreContext.Provider>;
}
