/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useParams } from "react-router";
import type { IIssueFilters, TListPageType } from "@nerve/types";
import { preferencesIDOf, type PageAddress } from "@/hooks/list-pages";
import { useIssues } from "./use-issues";

/** The filters of the list page in the route, by its type: its own preferences (preferencesIDOf), once they are read. */
export function usePageIssueFilters(type: TListPageType): IIssueFilters | undefined {
  const { issuesFilter } = useIssues(type);
  const address: PageAddress = useParams();
  const id = preferencesIDOf(type, address);
  return id ? issuesFilter.getIssueFilters(id, address.workspaceSlug) : undefined;
}
