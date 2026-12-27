/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueReadToken, IssueRootStore, IssueWriteScope } from "../root.store";
import type { DetailResource } from "./resource";

/** A change in its turn: the resource its answer goes to, and the scope and the permissions it is sent under. */
export type Turn<V, S = IssueWriteScope> = Readonly<{ resource: DetailResource<V>; scope: S; token: IssueReadToken }>;

/**
 * A change of something nerve keeps beside the work items' own fields: a comment, a link, a relation, a draft. What a
 * new kind of change has to say for itself is these steps; their order, and what is checked between them, is
 * sendInTurn's.
 */
export type Change<V, A, S = IssueWriteScope> = {
  /** Asks nerve for it, by what is held in its turn; throws, and asks nothing, if what it changes is not held. */
  send: (turn: Turn<V, S>) => Promise<A>;
  /** The projects beside the scope's own that the answer tells of, which are to be the user's still. */
  projects?: (answer: A) => string[];
  /** Writes the answer into what is held. */
  land?: (answer: A, turn: Turn<V, S>) => void;
  /** Reads again what it changed. A failure is the resource's error, with a retry of its own: the change is made. */
  reread?: (answer: A, turn: Turn<V, S>) => Promise<unknown>;
  /** Reads again what else shows it, each a read that keeps a failure of its own; however reread went. */
  follow?: (answer: A, turn: Turn<V, S>) => Promise<unknown>;
};

/**
 * Sends a change whose turn it is, and follows nerve's answer: nothing of it is taken once the session is over or the
 * user's permission is no longer the one it was sent under. It fails if nerve refuses it, and leaves all as it was; it
 * does not for a read after it. answered is told as nerve has answered (UnansweredChanges).
 */
export async function sendInTurn<V, A, S extends Pick<IssueWriteScope, "workspaceSlug" | "workspaceID">>(
  root: IssueRootStore,
  turn: Turn<V, S>,
  { send, projects, land, reread, follow }: Change<V, A, S>,
  answered: () => void
): Promise<A> {
  const answer = await send(turn).finally(answered);
  root.assertPermitted(turn.token, turn.scope, projects?.(answer));
  land?.(answer, turn);
  if (reread) await turn.resource.refreshAfterConfirmation(() => reread(answer, turn), turn.token);
  await follow?.(answer, turn);
  return answer;
}

/**
 * Reads the work items that a change concerns again from after it. All of the reads are started, so that every list the
 * change touches is marked stale even if one of them fails.
 */
export async function readIssuesAgain(
  root: IssueRootStore,
  ids: readonly string[],
  { scope, token }: Pick<Turn<unknown>, "scope" | "token">,
  projects: string[] = []
): Promise<void> {
  root.assertPermitted(token, scope, projects);
  const results = await Promise.allSettled(
    [...new Set(ids)].map((id) => root.issues.refreshAuthoritative(id, { afterWrite: true }))
  );
  root.assertPermitted(token, scope, projects);
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}
