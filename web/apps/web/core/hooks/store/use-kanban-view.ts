/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
// types
import type { IIssueKanBanViewStore } from "@/store/issue/issue_kanban_view.store";

export const useKanbanView = (): IIssueKanBanViewStore => useContext(StoreContext).issue.issueKanBanView;
