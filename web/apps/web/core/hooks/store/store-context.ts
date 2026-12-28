/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext } from "react";
import type { RootStore } from "@/store/root.store";

/** What reads the stores outside a provider of them fails, saying so, and not on what it meant to read of them. */
const NO_STORES = new Proxy({} as RootStore, {
  get(_, name) {
    throw new Error(`The stores' ${String(name)} was read outside a StoreContext provider`);
  },
});

/**
 * The RootStore a component reads the stores of: the one of the tab's session now, which StoreProvider gives the whole
 * app (store-provider.tsx). This file makes none, so that a test gives its own.
 */
export const StoreContext = createContext<RootStore>(NO_STORES);
