/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueLinkCreate, IssueLinkUpdate } from "@nerve/api-client";

export type TLinkOperations = {
  create: (data: IssueLinkCreate) => Promise<void>;
  update: (linkId: string, data: IssueLinkUpdate) => Promise<void>;
  remove: (linkId: string) => Promise<void>;
};
