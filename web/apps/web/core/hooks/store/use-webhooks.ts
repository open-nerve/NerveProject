/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
// types
import type { IWebhooksStore } from "@/store/workspace/webhooks.store";

/** The webhooks' store of the tab's session (M8 P4 spec 2.4). */
export const useWebhooks = (): IWebhooksStore => useContext(StoreContext).workspaceRoot.webhooks;
