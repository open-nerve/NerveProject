// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { assetTab, avatarTarget } from "@/store/asset/fake-assets";
import { useProfileUpload } from "./use-profile-upload";

let tab: Awaited<ReturnType<typeof assetTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await assetTab();
});
afterEach(() => tab.app.dispose());

function Upload({ enabled }: { enabled: boolean }) {
  return useProfileUpload(avatarTarget, enabled) ? "an upload" : "none";
}
const render = (enabled: boolean) => draw(<Upload enabled={enabled} />, tab.app);

it("has an upload while it is enabled, and none once the session is over", async () => {
  await render(false);
  expect(host.textContent).toBe("none");
  await render(true);
  expect(host.textContent).toBe("an upload");
  await render(false);
  await act(async () => tab.app.dispose());
  await render(true);
  expect(host.textContent).toBe("none");
});
