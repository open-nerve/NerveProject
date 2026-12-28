/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef } from "react";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
import type { Onward } from "@/lib/focus";
import { failureOf } from "@/lib/page-read";
import { RetryRead } from "./retry-read";

type Props = {
  error: unknown;
  /** Reads it again: not offered where nerve refused it (failureOf). */
  retry: () => unknown;
  /** Where the focus goes from the retry; to the search of the list it stands in, if left out. */
  onward?: Onward;
};

/**
 * Why a list could not be read, in one line where it stands: a dropdown's directory, a dialog's work items to pick
 * from, a section of a work item; and the button that reads it again: read, the focus goes back to the list's search,
 * which the keyboard picks from.
 */
export function DirectoryReadError({ error, retry, onward }: Props) {
  const message = useRefusalMessage();
  const alert = useRef<HTMLDivElement>(null);
  const again = failureOf([{ error, mutate: async () => retry() }])?.retry;
  const toSearch = () => {
    const search = alert.current?.closest('[role="listbox"]')?.querySelector("input");
    return () => search;
  };
  return (
    <div
      ref={alert}
      role="alert"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-13 text-secondary"
    >
      <span>{message(error)}</span> {again && <RetryRead onRetry={again} onward={onward ?? toSearch} />}
    </div>
  );
}
