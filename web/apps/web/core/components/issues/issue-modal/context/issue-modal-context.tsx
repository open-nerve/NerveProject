/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { createContext } from "react";

export type TIssueModalContext = {
  allowedProjectIds: string[];
};

export const IssueModalContext = createContext<TIssueModalContext | undefined>(undefined);
