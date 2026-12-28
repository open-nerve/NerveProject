/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
// lib
import type { Onward } from "@/lib/focus";
// local imports
import { RetryRead } from "./retry-read";

type Props = {
  /** nerve's refusal of a read, or why nerve could not be reached. */
  error: unknown;
  /** Reads again what failed; left out where that would change nothing, or cannot be pressed. */
  onRetry?: () => Promise<unknown>;
  /** Where the focus goes from the retry of a list's next page (RetryRead). */
  onward?: Onward;
};

/**
 * Why nerve did not give what a page or a preview shows, in its place and in the page's language, and a retry: a read
 * that failed never leaves the page waiting. A page draws it by ReadGate, or FirstRead, which know when.
 */
export function ReadFailure({ error, onRetry, onward }: Props) {
  const refusalMessage = useRefusalMessage();
  return (
    <div role="alert" className="flex size-full flex-col items-center justify-center gap-3 text-13 text-secondary">
      <span>{refusalMessage(error)}</span>
      {onRetry && <RetryRead onRetry={onRetry} onward={onward} />}
    </div>
  );
}
