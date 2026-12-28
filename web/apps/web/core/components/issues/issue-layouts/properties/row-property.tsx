/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import type { Issue } from "@nerve/api-client";
import type { IIssueDisplayProperties, IssueChange } from "@nerve/types";
import { cn } from "@nerve/utils";

/** What a property of a list's row or a board's card is drawn from. */
export type RowPropertyProps = {
  issue: Issue;
  /** The properties the display has on, this one among them. */
  shown: IIssueDisplayProperties;
  disabled: boolean;
  /** Sends a change through the page's list actions, which say its refusal; the promise is for a control that waits. */
  send: (change: IssueChange) => Promise<void>;
  change: (change: IssueChange) => void;
};

/** A property's control, over the row's link (RowLink): a click on it, disabled too, does not open the work item. */
export function RowControl({ className = "h-5", children }: { className?: string; children: ReactNode }) {
  return <div className={cn("relative", className)}>{children}</div>;
}
