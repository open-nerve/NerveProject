/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { WorkspaceRole } from "@nerve/api-client";

/** The roles, by name: a workspace and a project have the same three. */
export const ROLE = { ADMIN: 20, MEMBER: 15, GUEST: 5 } as const satisfies Record<string, WorkspaceRole>;
