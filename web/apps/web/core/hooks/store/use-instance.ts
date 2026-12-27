/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
// store
import { StoreContext } from "@/hooks/store/store-context";
import type { IInstanceStore } from "@/store/instance.store";

export const useInstance = (): IInstanceStore => useContext(StoreContext).instance;
