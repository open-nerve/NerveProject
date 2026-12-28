/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useRef, type ReactNode } from "react";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";

/** What a section below a work item's description is of. */
type Entries = "sub-issues" | "relations" | "links";

/** The button above the sections that adds one of entries. */
export function AddsEntries({ entries, children }: { entries: Entries; children: ReactNode }) {
  return (
    <div className="contents" data-adds={entries}>
      {children}
    </div>
  );
}

/**
 * The place of a section that is there while it has entries: its last one takes it away, and the focus with it, which
 * then goes to what adds one. A dialog opened from the section is part of it.
 */
export function WidgetSection({ entries, children }: { entries: Entries; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  const land = useCallback(
    () =>
      place.current
        ?.closest("[data-issue-widgets]")
        ?.querySelector<HTMLElement>(`[data-adds="${entries}"] button`)
        ?.focus(),
    [entries]
  );
  const { hold, lost } = useLeavingFocus(children ? [entries] : [], land);
  return (
    <div ref={place} onFocus={() => hold(entries)} onBlur={({ relatedTarget }) => lost(relatedTarget)}>
      {children}
    </div>
  );
}
