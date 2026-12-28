/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo } from "react";
import type { TListPageType } from "@nerve/types";
import type { IssueListScope } from "@/store/issue/helpers/issue-list-read";
import type { ListPageIssues } from "@/store/issue/helpers/list-page-issues.store";
import { useIssues } from "./store/use-issues";
import { LIST_PAGES } from "./list-pages";
import { usePageAddress } from "./use-page-address";

/** The lists of a type of page, whose pages are `unknown` to what goes by any type's: the one LIST_PAGES gives it. */
type AnyLists = ListPageIssues<unknown, unknown, IssueListScope["query"]>;

/** The list page of the type in the route: its lists, and itself as they take it, none until the route names it. */
export function useListPage(type: TListPageType) {
  const address = usePageAddress();
  const { issues } = useIssues(type);
  const page = useMemo(() => LIST_PAGES[type].page(address), [type, address]);
  return { address, page, issues: issues as AnyLists };
}
