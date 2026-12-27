/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueDetail, IssueUpdate } from "@nerve/api-client";
import { isUnanswered, NotMadeError } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { isMade } from "./issue-write-fields";
import type { WritesRoot } from "./issue-write-confirm";

/**
 * The answer to a change of the work item held, sent by request. For one that brings none the work item is read again,
 * once, in the change's turn: with the change in it, that is the answer; without, the change is not made (NotMadeError),
 * and what was read is taken as any read is. With no answer to that either it fails as it did, and nobody knows.
 */
export async function answerOrRead(
  root: WritesRoot,
  held: Issue,
  body: IssueUpdate,
  request: () => Promise<IssueDetail>
): Promise<IssueDetail> {
  try {
    return await request();
  } catch (error) {
    if (!isUnanswered(error)) throw error;
    const token = root.captureRead();
    const read = await root.api.get(held.id).catch((again: unknown) => {
      throw again instanceof SessionChangedError ? again : error;
    });
    if (isMade(body, held, read)) return read;
    root.issues.acceptRead(read, token);
    throw new NotMadeError(error);
  }
}
