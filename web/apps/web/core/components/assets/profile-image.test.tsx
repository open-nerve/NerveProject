// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { button, draw, host } from "@/lib/fake-dom";
import type { ProfileImageView } from "@/hooks/use-profile-image";
import { ProfileAvatar, ProfileImage, ProfileImageRetry } from "./profile-image";
const state = vi.hoisted(() => ({ view: undefined as ProfileImageView | undefined }));
vi.mock("@/hooks/use-profile-image", () => ({ useProfileImage: () => state.view! }));
const source = { kind: "self", image: "avatar" } as const;
beforeEach(() => {
  state.view = {
    url: "/static/first",
    loading: false,
    error: undefined,
    onError: vi.fn(),
    onLoad: vi.fn(),
    retry: vi.fn(async () => {}),
  };
});
it.each(["image", "avatar"])(
  "%s removes the whole image when permission or expiry removes its URL and forwards image events",
  async (kind) => {
    const render = () =>
      draw(
        kind === "image" ? (
          <ProfileImage source={{ ...source }} alt="Ann" fallback="A" className="portrait" />
        ) : (
          <ProfileAvatar source={{ ...source }} alt="Ann" fallback="A" size="xs" className="portrait" />
        )
      );
    await render();
    const image = host.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/static/first");
    await act(async () => image!.dispatchEvent(new Event("load")));
    expect(state.view!.onLoad).toHaveBeenCalledOnce();
    await act(async () => image!.dispatchEvent(new Event("error")));
    expect(state.view!.onError).toHaveBeenCalledOnce();
    state.view = { ...state.view!, url: undefined };
    await render();
    expect(host.querySelector("img")).toBeNull();
    expect(image?.isConnected).toBe(false);
    expect(host.textContent).toContain("A");
    expect(host.querySelector("[aria-label='Ann']")).not.toBeNull();
    state.view = { ...state.view!, url: "/static/next" };
    await render();
    expect(host.querySelector("img")?.getAttribute("src")).toBe("/static/next");
    expect(host.querySelector("img")).not.toBe(image);
  }
);

it("retries a picture that failed once at a time, the button pressed keeping the focus", async () => {
  state.view = { ...state.view!, url: undefined, error: new Error("gone") };
  await draw(<ProfileImageRetry source={{ ...source }} />);
  const retry = button("image_upload.retry_image");
  await act(async () => retry.click());
  state.view = { ...state.view, loading: true };
  await draw(<ProfileImageRetry source={{ ...source }} />);
  await act(async () => retry.click());
  expect(state.view.retry).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(retry);
});
