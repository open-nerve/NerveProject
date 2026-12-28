/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef } from "react";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
import { isDenied } from "@/lib/api-error";
import { RetryRead } from "./retry-read";

type Props = {
  error: unknown;
  /** Reads it again: not offered where nerve refused it (isDenied), which that does not change. */
  retry: () => Promise<unknown>;
};

/**
 * Why a dropdown could not read the directory it lists, and the button that reads it again: read, the focus
 * goes back to the list's search, which the keyboard picks from.
 */
export function DirectoryReadError({ error, retry }: Props) {
  const message = useRefusalMessage();
  const alert = useRef<HTMLDivElement>(null);
  const toSearch = () => {
    const search = alert.current?.closest('[role="listbox"]')?.querySelector("input");
    return () => search;
  };
  return (
    <div ref={alert} role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-secondary">
      <span>{message(error)}</span> {!isDenied(error) && <RetryRead onRetry={retry} onward={toSearch} />}
    </div>
  );
}
