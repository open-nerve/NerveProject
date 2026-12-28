/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
import type { INotificationStore } from "@/store/notification/notification.store";

/** The caller's notifications of the session's stores (RootStore.notification). */
export const useNotifications = (): INotificationStore => useContext(StoreContext).notification;
