/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState, type Ref } from "react";
import { observer } from "mobx-react";
import { useLocation, useSearchParams } from "react-router";
import { LeftSidePaneOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EmptyStateCompact } from "@nerve/propel/empty-state";
import { cn } from "@nerve/utils";
// components
import { IntakeLayoutLoader } from "@/components/ui/loader/layouts/project-intake/intake-layout-loader";
// hooks
import { useIntake } from "@/hooks/store/use-intake";
import useSize from "@/hooks/use-window-size";
// lib
import { settledAt, useRouterChange, useRouterNow } from "@/lib/router-now";
// local imports
import { IntakeContentRoot } from "./content";
import { IntakeNavigation, useIntakeArrowKeys } from "./content/header/navigation";
import type { IntakeSelectionPort } from "./content/selection-port";
import { useIntakeLanding } from "./landing";
import { useIntakePageState } from "./page-state";
import { IntakeSidebar } from "./sidebar/root";
import { useIntakeList } from "./use-intake-list";
import { useLeavingRow } from "./use-leaving-row";

/** The window's width from which the list stands beside the detail: Tailwind's lg (64rem), the layout's classes'. */
const BESIDE = 1024;

type TIntakeIssueRoot = {
  workspaceSlug: string;
  projectId: string;
};

/**
 * The intake page's body (P5a spec 2.6, 2.7, R5, R14): the list of the tab the address names beside the detail of the
 * work item it selects (?inboxIssueId), the address's alone, so that Back and Forward go through the selections. A
 * row's press is the user's (a push); with nothing selected and the list read with rows, the page selects its first
 * row by a replace, its own doing, as after an action cleared the selection, and only while the router is at rest on
 * the address the page drew (settledAt, M8 P5 spec §2.11, R8; M8 P4 spec R9): while the user's link is pending (a
 * route's loader or module not in yet) the replace would cancel it, and once the router has his Back or link, which it
 * draws in a transition the list's answer can come before, it would overwrite the entry he went to. The page looks
 * again as the router changes (useRouterChange): back on the address drawn, even by the same entry and action, it
 * selects then. The whole layout waits for the page's first read (IntakeLayoutLoader); a later one, of another tab or
 * other filters, waits in the list alone, the tabs kept.
 * ↑ and ↓ step through the list (useIntakeArrowKeys). On a narrow screen, the list lies over the detail until a row is
 * pressed; a named button shows or hides it (IntakeListToggle): the page's bar's with nothing selected, else the
 * detail's narrow header's, which the page gives it through the selection's navigation. The landing of the focus as
 * an action moves the selection (useIntakeLanding) is told whether the list is on the screen, and the list's first
 * row, so that the focus never lands on what the screen does not show (P5a R35); a row that has the focus and leaves
 * the list gives it to the next row, else the previous, else the list (useLeavingRow). The detail region is given the
 * selection through its port (P5b R18): the landing's leave and region, the row after the work item in the list the
 * page shows (else the row before), and the page's navigation, the steps and, on a narrow screen, the toggle.
 */
export const IntakeIssueRoot = observer(function IntakeIssueRoot(props: TIntakeIssueRoot) {
  const { workspaceSlug, projectId } = props;
  // states
  const [isMobileSidebar, setIsMobileSidebar] = useState(true);
  // whether the page's first read has answered, after which the list waits for its reads alone
  const [opened, setOpened] = useState(false);
  // nerve hooks
  const { t } = useTranslation();
  // router
  const [params, setParams] = useSearchParams();
  // the location drawn, and the router as it is now, the page drawn again as it changes in what matters
  const location = useLocation();
  const now = useRouterNow();
  const change = useRouterChange();
  const selectedId = params.get("inboxIssueId") ?? undefined;
  // hooks
  const { filters } = useIntakePageState();
  const { getList } = useIntake();
  const list = useIntakeList(projectId, filters);
  useIntakeArrowKeys(projectId, selectedId);
  const [width] = useSize();
  // derived values
  const answered = list.page !== undefined || list.read.error !== undefined;
  const first = list.page?.data[0]?.id;
  const landing = useIntakeLanding({ list: isMobileSidebar || width >= BESIDE, first });
  const leaving = useLeavingRow(list.page?.data.map((row) => row.id) ?? [], landing.land);

  useEffect(() => {
    if (answered) setOpened(true);
  }, [answered]);

  useEffect(() => {
    // the router at rest on the address drawn: else the user's navigation is pending, or done and drawn next
    if (!settledAt(now(), location)) return;
    if (selectedId !== undefined || first === undefined) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("currentTab", filters.tab);
        next.set("inboxIssueId", first);
        return next;
      },
      { replace: true }
    );
    // again at each change of the router's (change): after the guard blocked, the router may come back to the address
    // drawn, by the same entry and action too (a POP after a POP), the location drawn the same object then (M8 P5 spec
    // §2.11, the limited re-review's F1)
  }, [change, location, now, selectedId, first, filters.tab, setParams]);

  /** The selection of the work item selected, as the detail region is given it (R18). */
  const selectionOf = (selected: string): IntakeSelectionPort => ({
    kind: "page",
    leave: landing.leave,
    neighbour: (id) => {
      const ids = getList(projectId, filters)?.data.map((row) => row.id) ?? [];
      const at = ids.indexOf(id);
      return at === -1 ? undefined : (ids[at + 1] ?? ids[at - 1]);
    },
    region: landing.detail,
    navigation: (screen) => (
      <>
        {screen === "narrow" && (
          <IntakeListToggle shown={isMobileSidebar} onToggle={setIsMobileSidebar} className="my-auto flex-shrink-0" />
        )}
        <IntakeNavigation projectId={projectId} issueId={selected} />
      </>
    ),
  });

  if (!opened && !answered)
    return (
      <div className="relative flex h-full w-full flex-col">
        <IntakeLayoutLoader />
      </div>
    );

  return (
    <>
      {!selectedId && (
        <div className="flex h-12 w-full items-center border-b border-subtle px-4 lg:hidden">
          <IntakeListToggle ref={landing.toggle} shown={isMobileSidebar} onToggle={setIsMobileSidebar} />
        </div>
      )}
      <div className="flex h-full w-full overflow-hidden bg-surface-1">
        <div
          onFocus={leaving.onFocus}
          onBlur={leaving.onBlur}
          className={cn(
            "absolute top-[50px] bottom-0 z-10 w-full flex-shrink-0 bg-surface-1 transition-all lg:!relative lg:!top-0 lg:w-2/6",
            // translated only while hidden on a narrow screen: an element translated at all, even by 0, is the
            // containing block of its fixed descendants, and the popovers of the list's filters and order, fixed and
            // placed by the viewport, would open away from their buttons
            isMobileSidebar ? "translate-none" : "-translate-x-full lg:!translate-none"
          )}
        >
          <IntakeSidebar
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            list={list}
            listRef={landing.list}
            selectedId={selectedId}
            onOpen={() => setIsMobileSidebar(false)}
          />
        </div>

        {selectedId ? (
          <IntakeContentRoot
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            intakeIssueId={selectedId}
            selection={selectionOf(selectedId)}
          />
        ) : (
          <EmptyStateCompact
            assetKey="intake"
            title={t("project_empty_state.intake_main.title")}
            assetClassName="size-20"
          />
        )}
      </div>
    </>
  );
});

/**
 * The narrow screen's button that shows or hides the intake page's list over the detail, saying which (aria-expanded):
 * the page's own while nothing is selected, else the narrow header's, through the selection's navigation.
 */
function IntakeListToggle(props: {
  shown: boolean;
  onToggle: (shown: boolean) => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { shown, onToggle, className, ref } = props;
  const { t } = useTranslation();
  return (
    <button
      ref={ref}
      type="button"
      aria-label={t("intake_issue.a11y.list_toggle")}
      aria-expanded={shown}
      onClick={() => onToggle(!shown)}
      className={className}
    >
      <LeftSidePaneOutline className={cn("h-4 w-4", shown ? "text-accent-primary" : "text-secondary")} />
    </button>
  );
}
