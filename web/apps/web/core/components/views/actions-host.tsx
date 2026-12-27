/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
// nerve imports
import type { View } from "@nerve/api-client";
// store
import type { ViewContainer } from "@/store/views/view-container";
// local imports
import { DeleteViewModal } from "./delete-view-modal";
import { CreateUpdateViewModal } from "./modal";
import { ViewsPageContext, type ViewDialog, type ViewsPage } from "./views-page";

type Props = {
  workspaceSlug: string;
  /** The container whose views the page shows: a project, or the workspace (its own views, of no project). */
  container: ViewContainer;
  children: ReactNode;
};

/**
 * The host, on a page of a container's views (a project's, or a workspace's own), of the dialogs it opens and follows
 * (P6a spec 2.3, 2.4, R17, as ModuleActionsHost for modules; M7/P6b spec 2.11, R15): the dialog of a new view of the
 * container, which its header's "Add view" and its empty list's New open; those of a view's quick actions, which
 * change it or delete it; and the page's lifetime. They are the page's, not the row's: a deletion takes the view's row
 * away as nerve confirms it (a change too, a rename the page's search no longer finds), before the page follows nerve's
 * answer; the host stays, so its dialog closes and says so. Each follows the answer only in the session it was sent in
 * (followInSession), and while the page is the one shown: mounted by the page, the host goes with it (a Back, another
 * project or workspace), and nerve's late answer then reaches the store alone.
 */
export function ViewActionsHost(props: Props) {
  const { workspaceSlug, container, children } = props;
  // states
  const [shown, setShown] = useState<{ dialog: "create" | ViewDialog; view?: View; open: boolean }>();
  const mounted = useRef(false);
  const leaving = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // the page as its header, its list and its rows have it, the same for its lifetime
  const page = useMemo<ViewsPage>(
    () => ({
      openCreate: () => setShown({ dialog: "create", open: true }),
      openDialog: (dialog, view) => setShown({ dialog, view, open: true }),
      pageMounted: mounted,
      pageLeaving: leaving,
    }),
    []
  );
  // a dialog closed keeps its view while it fades out
  const close = () => setShown((current) => current && { ...current, open: false });
  const isOpen = (dialog: "create" | ViewDialog) => shown?.open === true && shown.dialog === dialog;

  return (
    <ViewsPageContext.Provider value={page}>
      {children}
      <CreateUpdateViewModal
        isOpen={isOpen("create") || isOpen("edit")}
        handleClose={close}
        workspaceSlug={workspaceSlug}
        container={container}
        viewId={shown?.dialog === "edit" ? shown.view?.id : undefined}
      />
      <DeleteViewModal
        isOpen={isOpen("delete")}
        handleClose={close}
        view={shown?.view}
        workspaceSlug={workspaceSlug}
        container={container}
      />
    </ViewsPageContext.Provider>
  );
}
