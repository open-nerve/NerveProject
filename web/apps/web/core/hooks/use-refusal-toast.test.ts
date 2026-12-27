/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnansweredError } from "@/lib/api-error";
import { drawnOnce } from "@/lib/fake-component";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { useRefusalMessage, useRefusalToast } from "./use-refusal-toast";

// How a page says why a change failed (M2 design 7.3): the hook runs in a component drawn once; its toasts are
// fake-toast.ts's, its texts their keys, then the values given (fake-i18n-values.ts).

vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

beforeEach(() => {
  toasts.length = 0;
});

describe("useRefusalMessage", () => {
  it("is nerve's reason for a refusal, by its problem's code", () => {
    expect(drawnOnce(useRefusalMessage)(refusal(409, "workspace.slug_taken"))).toBe("errors.workspace_slug_taken");
  });
});

describe("useRefusalToast", () => {
  it.each([
    {
      failure: "nerve's refusal, by its problem's code",
      error: refusal(409, "workspace.slug_taken"),
      message: "errors.workspace_slug_taken",
    },
    {
      failure: "a failure without an answer",
      error: new UnansweredError(new TypeError("offline")),
      message: "errors.unreachable",
    },
  ])("says $failure in a toast under the usual title", ({ error, message }) => {
    drawnOnce(useRefusalToast)(error);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message }]);
  });

  it("puts into its title the values it is given", () => {
    drawnOnce(() => useRefusalToast("content_files.input.not_saved.title"))(refusal(403, "forbidden"), { name: "T-1" });
    expect(toasts).toEqual([
      { type: "error", title: "content_files.input.not_saved.title T-1", message: "errors.forbidden" },
    ]);
  });

  it("says it under the title it is given", () => {
    drawnOnce(() => useRefusalToast("workspace_settings.settings.general.delete_modal.error_title"))(
      refusal(403, "forbidden")
    );
    expect(toasts).toEqual([
      {
        type: "error",
        title: "workspace_settings.settings.general.delete_modal.error_title",
        message: "errors.forbidden",
      },
    ]);
  });
});
