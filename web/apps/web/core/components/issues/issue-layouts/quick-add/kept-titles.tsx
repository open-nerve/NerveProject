/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { observable, type ObservableMap } from "mobx";
import { observer } from "mobx-react";
import { useLocation, useParams } from "react-router";
import { endsWithPage, useLeaveConfirmation } from "@/components/common/leave-guard";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";

const KeptTitlesContext = createContext<ObservableMap<string, string> | undefined>(undefined);

/** The titles that the page's list keeps, by the group of the row each was written in. */
export const useKeptTitles = () => useContext(KeptTitlesContext);

/**
 * Keeps the titles half written in the rows of a page's list while the rows are not there: a list read again for
 * another order or filter is drawn anew, one in another layout is another, and a closed group has no row. The row of
 * the same group is open with its title again once it is drawn. The titles are of the page and of the caller's
 * permission in it: with another of either none is kept.
 */
export const KeptTitles = observer(function KeptTitles({ children }: { children: ReactNode }) {
  const { workspaceSlug, projectId } = useParams();
  const { pathname } = useLocation();
  const page = JSON.stringify([pathname, usePermissionIdentity(workspaceSlug, projectId)]);
  const titles = useMemo(() => observable.map<string, string>([], { name: page }), [page]);
  // by the titles themselves: one is held here before the row that goes lets go of it, so a question open stays
  const input = useMemo(
    () => ({
      saving: false,
      get held() {
        return titles.size > 0;
      },
    }),
    [titles]
  );
  useLeaveConfirmation(input, endsWithPage);
  return <KeptTitlesContext.Provider value={titles}>{children}</KeptTitlesContext.Provider>;
});
