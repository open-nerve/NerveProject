/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ApiError, NotMadeError, UnansweredError } from "@/lib/api-error";
import { SessionChangedError, SessionUnavailableError } from "@/lib/auth/token-manager";
import {
  FIELD_ERROR_MESSAGES,
  PROBLEM_MESSAGES,
  changeMessageKey,
  errorMessageKey,
  fieldErrorKeys,
  needsErrorBanner,
} from "./error-messages";

// The message tables against the API's contract (M2 design 3.11, 7.3, 9.4): api/dist/openapi.yaml is the
// bundled description the server is checked against, so a code added there fails here until it has a message.

const spec = readFileSync(new URL("../../../../../api/dist/openapi.yaml", import.meta.url), "utf8").split("\n");
const en = JSON.parse(
  readFileSync(new URL("../../../../packages/i18n/src/locales/en/errors.json", import.meta.url), "utf8")
) as Record<string, unknown>;

const zh = JSON.parse(
  readFileSync(new URL("../../../../packages/i18n/src/locales/zh-CN/errors.json", import.meta.url), "utf8")
) as Record<string, unknown>;

/**
 * The items of every list under a line that matches `key` (block lists: "- item", deeper than the key). tools/i18n-keys.mjs
 * reads the x-problem-codes lists the same way (its problemCodes): a script of the repository's, outside the web
 * workspace, which runs its check as it loads, so this test cannot import it; a change to one reading is made in both.
 */
function listsUnder(key: RegExp): string[] {
  const items: string[] = [];
  spec.forEach((line, i) => {
    const head = key.exec(line);
    if (!head) return;
    const indent = line.length - line.trimStart().length;
    for (const next of spec.slice(i + 1)) {
      const item = /^(\s*)- (\S+)$/.exec(next);
      if (!item || item[1].length < indent) break;
      items.push(item[2]);
    }
  });
  return items;
}

const problemCodes = new Set(listsUnder(/^\s*x-problem-codes:\s*$/));
const storageContract = JSON.parse(
  readFileSync(new URL("../../../../../api/storage-local.json", import.meta.url), "utf8")
) as { "x-problem-codes": string[] };
// FieldError.code's enum: the only "enum:" list under the FieldError schema.
const fieldErrorStart = spec.findIndex((line) => /^ {4}FieldError:$/.test(line));
const fieldCodes = (() => {
  const enumLine = spec.findIndex((line, i) => i > fieldErrorStart && /^\s+enum:$/.test(line));
  const codes: string[] = [];
  for (const line of spec.slice(enumLine + 1)) {
    const item = /^\s+- (\S+)$/.exec(line);
    if (!item) break;
    codes.push(item[1]);
  }
  return new Set(codes);
})();

/** The value at a dotted i18n key, or undefined. */
function translated(locale: Record<string, unknown>, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], locale);
}

describe("the message tables", () => {
  it("read the contract: both lists are found in openapi.yaml", () => {
    expect(problemCodes).toContain("identity.email_taken");
    expect(problemCodes).toContain("bad_request");
    expect(fieldCodes).toContain("common_password");
    expect(storageContract["x-problem-codes"]).toContain("asset.invalid_signature");
  });

  it("have exactly the problem codes of the JSON API and raw storage contracts", () => {
    expect(new Set(Object.keys(PROBLEM_MESSAGES))).toEqual(
      new Set([...problemCodes, ...storageContract["x-problem-codes"]])
    );
  });

  it("have a message for every FieldError.code of the contract, and no other", () => {
    expect(new Set(Object.keys(FIELD_ERROR_MESSAGES))).toEqual(fieldCodes);
  });

  it("point at messages in both supported locales", () => {
    const keys = [...Object.values(PROBLEM_MESSAGES), ...Object.values(FIELD_ERROR_MESSAGES)];
    for (const key of [...keys, "errors.unknown", "errors.unreachable", "errors.not_made"]) {
      for (const locale of [en, zh]) expect(typeof translated(locale, key), key).toBe("string");
    }
  });
});

const problem = (code: string) => ({ status: 400, code, title: "" });

describe("errorMessageKey", () => {
  it("gives the message of the problem's code", () => {
    expect(errorMessageKey(new ApiError(409, problem("identity.email_taken")))).toBe("errors.email_taken");
    expect(errorMessageKey(new ApiError(429, problem("rate_limited")))).toBe("errors.rate_limited");
  });

  it("gives the general message for a code it does not know, or an answer without a problem", () => {
    expect(errorMessageKey(new ApiError(418, problem("teapot")))).toBe("errors.unknown");
    expect(errorMessageKey(new ApiError(500, undefined))).toBe("errors.unknown");
    expect(errorMessageKey(new TypeError("x is not a function"))).toBe("errors.unknown");
    expect(errorMessageKey(new SessionChangedError())).toBe("errors.unknown");
  });

  it("says the server cannot be reached when the session is unavailable", () => {
    expect(errorMessageKey(new SessionUnavailableError(0))).toBe("errors.unreachable");
  });

  it("says so of a request without an answer, and of a proxy's answer in nerve's place", () => {
    expect(errorMessageKey(new UnansweredError(new TypeError("Failed to fetch")))).toBe("errors.unreachable");
    for (const status of [502, 503, 504])
      expect(errorMessageKey(new ApiError(status, undefined)), String(status)).toBe("errors.unreachable");
  });

  it("says of a change with no answer that nobody knows, and of one read again and not there that it is not made", () => {
    const unknown = new ApiError(503, problem("outcome_unknown"));
    for (const error of [unknown, new UnansweredError(undefined), new ApiError(504, undefined)])
      expect(changeMessageKey(error)).toBe("errors.outcome_unknown");
    expect(errorMessageKey(unknown)).toBe("errors.outcome_unknown");
    expect(changeMessageKey(new NotMadeError(unknown))).toBe("errors.not_made");
    expect(changeMessageKey(new ApiError(409, problem("issue.archived")))).toBe("errors.issue_archived");
    expect(changeMessageKey(new SessionUnavailableError(0)), "it was never sent").toBe("errors.unreachable");
  });

  it("keeps nerve's own words for its own 503 and 504", () => {
    expect(errorMessageKey(new ApiError(503, problem("server_busy")))).toBe("errors.server_busy");
    expect(errorMessageKey(new ApiError(503, problem("asset.storage_unavailable")))).toBe(
      "errors.asset_storage_unavailable"
    );
  });
});

describe("fieldErrorKeys", () => {
  it("gives each named field the message of its code", () => {
    const error = new ApiError(422, {
      status: 422,
      code: "validation_failed",
      title: "",
      errors: [
        { field: "password", code: "common_password", message: "is too common" },
        { field: "email", code: "required", message: "is required" },
      ],
    });
    expect(fieldErrorKeys(error)).toEqual({
      password: "errors.field.common_password",
      email: "errors.field.required",
    });
  });

  it("gives nothing for a problem without fields, or for another error", () => {
    expect(fieldErrorKeys(new ApiError(409, { status: 409, code: "identity.email_taken", title: "" }))).toEqual({});
    expect(fieldErrorKeys(new TypeError("Failed to fetch"))).toEqual({});
  });
});

describe("needsErrorBanner", () => {
  /** A problem that names these fields. */
  const naming = (...fields: string[]) =>
    new ApiError(422, {
      status: 422,
      code: "validation_failed",
      title: "",
      errors: fields.map((field) => ({ field, code: "required" as const, message: "is required" })),
    });
  const form = ["email", "password"];

  it("leaves the messages under the fields when the form has every field the error names", () => {
    expect(needsErrorBanner(naming("email"), form)).toBe(false);
    expect(needsErrorBanner(naming("email", "password"), form)).toBe(false);
  });

  it("shows the error above the form when it names a field the form does not have", () => {
    expect(needsErrorBanner(naming("first_name"), form)).toBe(true);
    expect(needsErrorBanner(naming("email", "first_name"), form)).toBe(true);
  });

  it("shows an error without fields above the form", () => {
    expect(needsErrorBanner(new ApiError(409, { status: 409, code: "identity.email_taken", title: "" }), form)).toBe(
      true
    );
    expect(needsErrorBanner(new TypeError("Failed to fetch"), form)).toBe(true);
  });
});
