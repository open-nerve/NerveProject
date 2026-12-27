/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueDetail } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { isDenied, isUnanswered, NotMadeError } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { isMade } from "./issue-write-fields";
import type { WritesRoot } from "./issue-write-confirm";

/**
 * The answer to a change of the work item held, sent by request. For one that brings none the work item is read again,
 * once, in the change's turn: with the change in it, that is the answer; without, the change is not made (NotMadeError),
 * and what was read is taken as any read is. Told by nerve that the work item is gone, or not the user's to see any more,
 * it fails by that. With no answer to that read either it fails as it did, and nobody knows.
 */
export async function answerOrRead(
  root: WritesRoot,
  held: Issue,
  change: IssueChange,
  request: () => Promise<IssueDetail>
): Promise<IssueDetail> {
  try {
    return await request();
  } catch (error) {
    if (!isUnanswered(error)) throw error;
    const token = root.captureRead();
    const read = await root.api.get(held.id).catch((again: unknown) => {
      throw again instanceof SessionChangedError || isDenied(again) ? again : error;
    });
    if (isMade(change, held, read)) return read;
    root.issues.acceptRead(read, token);
    throw new NotMadeError(error);
  }
}
