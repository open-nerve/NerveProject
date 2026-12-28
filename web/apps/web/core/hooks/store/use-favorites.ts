/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
import type { IFavoriteStore } from "@/store/favorites/favorite.store";

/** The caller's favorites of the session's stores (RootStore.favorites, M7/P7 spec 2.1). */
export const useFavorites = (): IFavoriteStore => useContext(StoreContext).favorites;
