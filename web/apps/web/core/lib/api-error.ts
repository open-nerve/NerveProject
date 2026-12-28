/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Problem } from "@nerve/api-client";

/** An answer of nerve that is not a success; `problem` is its problem+json body, when it has one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | undefined
  ) {
    super(problem?.detail ?? problem?.title ?? `HTTP ${status}`);
    this.name = "ApiError";
  }
}

/**
 * A request that brought no answer: no network, nerve not there, or an answer too long in coming. A TypeError, as what
 * the browser's fetch fails with is, but told from the TypeError of a fault of the page's own.
 */
export class UnansweredError extends TypeError {
  constructor(cause: unknown) {
    super("The request brought no answer", { cause });
    this.name = "UnansweredError";
  }
}

/** The answer of a client's fetch, its failure an UnansweredError; a request its caller gave up fails as it was. */
export const answerOf = (response: Promise<Response>): Promise<Response> =>
  response.catch((cause: unknown) => {
    throw cause instanceof DOMException && cause.name === "AbortError" ? cause : new UnansweredError(cause);
  });

/** nerve's problem code of a change it cannot tell of: its database gave it no answer. */
const OUTCOME_UNKNOWN = "outcome_unknown";

/**
 * Whether nobody can say what came of a request: it brought no answer, a proxy answered in nerve's place that nerve is
 * not there, or nerve had none from its database. A change so sent may have been made all the same.
 */
export function isUnanswered(error: unknown): boolean {
  if (!(error instanceof ApiError)) return error instanceof UnansweredError;
  return error.problem ? error.problem.code === OUTCOME_UNKNOWN : [502, 503, 504].includes(error.status);
}

/**
 * A change whose request brought no answer, and which is not in what has been read again since. A change still on its way
 * through nerve then may yet be made: sent again it changes nothing.
 */
export class NotMadeError extends Error {
  constructor(cause: unknown) {
    super("The change brought no answer, and is not there", { cause });
    this.name = "NotMadeError";
  }
}

/**
 * A refusal the web foresees and so does not send: nerve's problem code of the refusal it would answer (M6/P7b spec
 * R4), which problemCode gives, so that it is said, and followed, as nerve's refusal by that code.
 */
export class ForeseenRefusal extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ForeseenRefusal";
  }
}

/**
 * nerve's problem code of an error of a call to nerve ("workspace.slug_taken"), or of a refusal the web foresees
 * (ForeseenRefusal), or undefined: no answer, no problem.
 */
export function problemCode(error: unknown): string | undefined {
  if (error instanceof ForeseenRefusal) return error.code;
  return error instanceof ApiError ? error.problem?.code : undefined;
}

/** Whether nerve refuses a change (problemCode): after any other failure it may have made the change all the same. */
export function isRefusal(error: unknown): boolean {
  return problemCode(error) !== undefined && !isUnanswered(error);
}

/** Whether a read's answer, by its status, was that the caller may not read something, or that it is not there. */
export function isUnavailable(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

/**
 * Whether nerve said that the caller may not read something, or that it is not there for him. Any other failure of a
 * read (no network, a timeout, 429, 5xx, a proxy's page) says nothing of what the page holds already.
 */
export function isDenied(error: unknown): boolean {
  return problemCode(error) !== undefined && isUnavailable(error);
}

/** The data of an answer of the generated client, or the answer as an ApiError when it is not a success. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.ok) return result.data as T;
  throw new ApiError(result.response.status, isProblem(result.error) ? result.error : undefined);
}

function isProblem(body: unknown): body is Problem {
  return typeof body === "object" && body !== null && typeof (body as Partial<Problem>).code === "string";
}
