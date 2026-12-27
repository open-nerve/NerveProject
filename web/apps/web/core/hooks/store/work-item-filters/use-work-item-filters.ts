/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
// nerve imports
import type { IWorkItemFilterStore } from "@nerve/shared-state";
// context
import { StoreContext } from "@/hooks/store/store-context";

export const useWorkItemFilters = (): IWorkItemFilterStore => useContext(StoreContext).workItemFilters;
