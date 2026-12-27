/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { operations } from "@nerve/api-client";

export type ProjectIssueQuery = NonNullable<operations["listIssues"]["parameters"]["query"]>;
export type MemberIssueQuery = operations["listMemberIssues"]["parameters"]["query"];
/**
 * The workspace list's query (M7/P6b spec 2.3): nerve's, which has no grouping, its list being flat. The two grouping
 * fields are typed `never` so that the list engine's readers of a query's grouping read none on it, unchanged.
 */
export type WorkspaceIssueQuery = NonNullable<operations["listWorkspaceIssues"]["parameters"]["query"]> & {
  group_by?: never;
  sub_group_by?: never;
};
