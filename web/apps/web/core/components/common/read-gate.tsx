/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// lib
import type { Onward } from "@/lib/focus";
import { failureOf, type PageRead } from "@/lib/page-read";
// local imports
import { ReadFailure } from "./read-failure";
import { RereadFailure } from "./reread-failure";

type FirstReadProps = {
  /** The reads that give what a page shows; one it has none of, as a shell's where there is none, says nothing. */
  reads: readonly (PageRead | undefined)[];
  /** What stands in its place while the first read is out. */
  loader?: ReactNode;
  /** Whether a retry is offered; not in a menu, whose keyboard reaches its entries alone. */
  retry?: boolean;
  /** Where the focus goes from the retry of a list's next page (RetryRead). */
  onward?: Onward;
};

/**
 * What a page shows where it holds nothing yet: a loader while its reads are out, and once one failed why, never a
 * loader that does not end; with a retry, but where nerve refused it, which another try does not change.
 */
export function FirstRead({ reads, loader = null, retry = true, onward }: FirstReadProps) {
  const failure = failureOf(reads);
  if (!failure) return loader;
  const onRetry = retry && !failure.denied ? failure.retry : undefined;
  return <ReadFailure error={failure.error} onRetry={onRetry} onward={onward} />;
}

type Props<T> = Omit<FirstReadProps, "onward"> & {
  /** What it shows, as the stores hold it; undefined, or null, until a read has given it. */
  held: T | null | undefined;
  /** Whether it is made of all its reads: without what one of them has never given, it is not shown. */
  whole?: boolean;
  /** What the place has over why nothing is there, which what it shows has itself: its close. */
  above?: ReactNode;
  children: (held: T) => ReactNode;
};

/**
 * What a page shows of what it reads, by the one rule of a read that fails (v0 design 7.7): with nothing held, why it
 * failed and a retry in its place (FirstRead); with something held, that stays, under a line that says so
 * (RereadFailure). A refusal is no failure to read: nerve says that the caller may not see it any more, or that it is
 * not there, and what is held goes, one refusal of several reads being enough.
 */
export const ReadGate = observer(function ReadGate<T>(props: Props<T>) {
  const { reads, loader, retry = true, held, whole = false, above, children } = props;
  const failure = failureOf(reads);
  const missing = whole && reads.some((read) => read?.error !== undefined && read.data === undefined);
  if (held === undefined || held === null || failure?.denied || missing)
    return (
      <>
        {failure && above}
        <FirstRead reads={reads} loader={loader} retry={retry} />
      </>
    );
  return (
    <>
      {failure && <RereadFailure error={failure.error} onRetry={retry ? failure.retry : undefined} />}
      {children(held)}
    </>
  );
});
