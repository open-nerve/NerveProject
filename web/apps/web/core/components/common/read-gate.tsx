/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// lib
import { failureOf, type PageRead } from "@/lib/page-read";
// local imports
import { ReadFailure } from "./read-failure";
import { RereadFailure } from "./reread-failure";

type FirstReadProps = {
  /** The reads that give what a page shows; one it has none of, as a shell's where there is none, says nothing. */
  reads: readonly (PageRead | undefined)[];
  /** What stands in its place while the first read is out. */
  loader?: ReactNode;
};

/**
 * What a page shows where it holds nothing yet: a loader while its reads are out, and once one failed why, with a retry,
 * never a loader that does not end.
 */
export function FirstRead({ reads, loader = null }: FirstReadProps) {
  const failure = failureOf(reads);
  return failure ? <ReadFailure error={failure.error} onRetry={failure.retry} /> : loader;
}

type Props<T> = FirstReadProps & {
  /** What it shows, as the stores hold it; undefined, or null, until a read has given it. */
  held: T | null | undefined;
  children: (held: T) => ReactNode;
};

/**
 * What a page shows of what it reads, by the one rule of a read that fails (v0 design 7.7): with nothing held, why it
 * failed and a retry in its place (FirstRead); with something held, that stays, under a line that says so
 * (RereadFailure).
 */
export const ReadGate = observer(function ReadGate<T>({ reads, held, loader, children }: Props<T>) {
  if (held === undefined || held === null) return <FirstRead reads={reads} loader={loader} />;
  const failure = failureOf(reads);
  return (
    <>
      {failure && <RereadFailure error={failure.error} onRetry={failure.retry} />}
      {children(held)}
    </>
  );
});
