// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ColorPicker } from "./color-picker";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

it("names the field of the color's hex, which react-color leaves without a name", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<ColorPicker color="#ff6900" />));
  expect(host.querySelector("input")?.getAttribute("aria-label")).toBe("common.hex_color");
  await act(async () => root.unmount());
});
