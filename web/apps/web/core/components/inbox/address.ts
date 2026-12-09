/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Location } from "react-router";
// nerve imports
import type { IssueIntake } from "@nerve/api-client";
// store
import type { IntakeTab } from "@/store/issue/intake/filters";

/**
 * Whether the window's address is, as it is now, the one the page drew (drawn, its useLocation()'s): the intake page's
 * test before it replaces the address on its own (M8 P4 spec §2.2, R9; H20 (page)), as it selects its first row or an
 * action's end leaves the selection. The router makes a change of the address (Back, a link, a row's press) in the
 * window first and draws it later, in a transition, which an answer can come before; a replace then would overwrite
 * the entry the user went to. The window is what to compare with: a data router writes it as it updates its own state,
 * never after (Back: the browser has changed it already), so it never lags the router, only leads the drawing. The
 * whole address, its path and its query, not its hash: the data router's navigate gives the window the address
 * encoded as the browser does (encodeLocation), and the browser router reads its location from the window, so the two
 * never differ by encoding alone.
 */
export function drawnIsTheWindows(drawn: Pick<Location, "pathname" | "search">): boolean {
  return window.location.pathname === drawn.pathname && window.location.search === drawn.search;
}

/**
 * @description the address of a project's intake page with one of its work items selected (P5b spec 2.4, R14, R25),
 * in the tab that lists the work item's status as stored: the closed tab for one triaged (accepted, declined, a
 * duplicate, as defaultFilters lists them), else the open tab, the page's default (pending, snoozed, a snooze whose
 * time has come too, or no intake row). The one address every opening of a work item of an intake reads
 */
export function intakeAddress(
  workspaceSlug: string,
  projectId: string,
  issueId: string,
  intake: IssueIntake | null
): string {
  const tab: IntakeTab = intake && intake.status !== "pending" && intake.status !== "snoozed" ? "closed" : "open";
  return `/${workspaceSlug}/projects/${projectId}/intake?currentTab=${tab}&inboxIssueId=${issueId}`;
}
