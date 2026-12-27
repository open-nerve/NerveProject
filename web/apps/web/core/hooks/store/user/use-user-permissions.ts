/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
// store
import type { IUserPermissionStore } from "@/store/user/permissions.store";

export const useUserPermissions = (): IUserPermissionStore => useContext(StoreContext).user.permission;
