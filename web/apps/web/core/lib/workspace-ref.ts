/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Workspace } from "@nerve/api-client";

/** A workspace as a store reads or changes what is in it: named to nerve by its slug, kept under its id. */
export type WorkspaceRef = Pick<Workspace, "id" | "slug">;
