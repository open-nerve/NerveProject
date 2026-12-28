/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { createContext, useContext } from "react";
import { useParams } from "react-router";
import { EIssuesStoreType } from "@nerve/types";
import { useIssues } from "./store/use-issues";
import { LIST_PAGE_TYPES, LIST_PAGES, listPageOf, type PageAddress } from "./list-pages";

export const IssuesStoreContext = createContext<EIssuesStoreType | undefined>(undefined);

/** The kind of list page: the one its root says it is, else the one that the route names (LIST_PAGES). */
export const useIssueStoreType = (): EIssuesStoreType => {
  const storeType = useContext(IssuesStoreContext);
  const address: PageAddress = useParams();
  return storeType ?? LIST_PAGE_TYPES.find((type) => address[LIST_PAGES[type].param]) ?? EIssuesStoreType.DEFAULT;
};

/** The stores of the list page in the route. */
export const useIssuesStore = () => useIssues(listPageOf(useIssueStoreType()));
