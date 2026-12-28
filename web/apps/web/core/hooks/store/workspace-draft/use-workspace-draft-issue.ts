/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
// types
import type { IWorkspaceDraftIssues } from "@/store/issue/workspace-draft";

export const useWorkspaceDraftIssues = (): IWorkspaceDraftIssues => useContext(StoreContext).issue.workspaceDraftIssues;
