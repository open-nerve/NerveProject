/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
import type { IProjectPreferencesStore } from "@/store/project/preferences.store";

export const useProjectPreferences = (): IProjectPreferencesStore => useContext(StoreContext).projectRoot.preferences;
