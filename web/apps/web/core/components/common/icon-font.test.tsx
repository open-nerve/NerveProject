// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A logo that is an icon is a word which the icons' font draws. A page that has the font draws it at once; one that has
// yet to be given it shows an empty block in its place, and the icon as soon as the font is there.
import { act, Profiler } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Logo } from "@nerve/propel/emoji-icon-picker";

/** The browser's fonts: whether it has the icons', and what tells who asked for it that it has come. */
const fonts = { there: false, come: () => {}, check: vi.fn(() => fonts.there), load: vi.fn() };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  fonts.there = false;
  drawn.mockReset();
  fonts.load.mockReset().mockReturnValue(
    new Promise<object[]>((resolve) => {
      fonts.come = () => {
        fonts.there = true;
        resolve([{}]);
      };
    })
  );
  Object.assign(document.fonts, { check: fonts.check, load: fonts.load });
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => act(async () => root.unmount()));

/** How often React has drawn the logos. */
const drawn = vi.fn();
const draw = (...names: string[]) =>
  act(async () =>
    root.render(
      <Profiler id="logos" onRender={drawn}>
        {names.map((name) => (
          <Logo key={name} logo={{ in_use: "icon", icon: { name, color: "#123456" } }} />
        ))}
      </Profiler>
    )
  );

it("draws an icon at once, and asks for nothing, when the page has the font", async () => {
  fonts.there = true;
  await draw("rocket", "star");
  expect(host.textContent).toBe("rocketstar");
  expect(drawn).toHaveBeenCalledTimes(1);
  expect(fonts.load).not.toHaveBeenCalled();
});

it("shows an empty block until the font has come, and never the icon's word in another font", async () => {
  await draw("rocket", "star");
  expect(host.textContent).toBe("");
  expect(host.children).toHaveLength(2);
  await act(async () => fonts.come());
  expect(host.textContent).toBe("rocketstar");
});

it("keeps the empty block when the font cannot be fetched", async () => {
  fonts.load.mockRejectedValue(new DOMException("offline", "NetworkError"));
  await draw("rocket");
  expect([host.textContent, host.children.length]).toEqual(["", 1]);
});
