/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode, SyntheticEvent } from "react";
import type { Issue } from "@nerve/api-client";
import type { IIssueDisplayProperties, IssueChange } from "@nerve/types";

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

function keepIn(event: SyntheticEvent<HTMLDivElement>) {
  event.stopPropagation();
  event.preventDefault();
}

/** A property's control: a pick in it never reaches the row, which would open the work item. */
export function RowControl({ className = "h-5", children }: { className?: string; children: ReactNode }) {
  return (
    // oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions
    <div className={className} onFocus={keepIn} onClick={keepIn}>
      {children}
    </div>
  );
}
