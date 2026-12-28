/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
// types
import type { IApiCallStore } from "@/store/user/api-call.store";

/** The log of API calls of the account of the tab's session now (M8 P4 spec 2.8). */
export const useApiCalls = (): IApiCallStore => useContext(StoreContext).user.apiCalls;
