// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A page's body with a panel at its right: beside it on a wide window; on a narrow one over it, the body then out of
// reach and the focus the panel's until it closes, by Escape or a press beside it.
import { act, Fragment, StrictMode } from "react";
import { runInAction } from "mobx";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, click, draw, escape, host, takeDown } from "@/lib/fake-dom";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { RootStore } from "@/store/root.store";
import { PageWithPanel } from "./page-with-panel";

let app: RootStore;
const close = vi.fn(() => show(false));
/** Which of the page's the panel is of. */
let of: string;
let isStrict: boolean;
beforeEach(() => {
  vi.useFakeTimers();
  close.mockClear();
  of = "Sprint";
  isStrict = false;
  app = new RootStore(new FakeNerve().client());
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});
const narrow = (isNarrow: boolean) => runInAction(() => app.theme.setWindowNarrow(isNarrow));
function show(isOpen: boolean) {
  const Mode = isStrict ? StrictMode : Fragment;
  return draw(
    <Mode>
      <button type="button">opener</button>
      <button type="button">opener of another</button>
      <PageWithPanel
        label={of}
        of={of}
        className="panel"
        close={() => void close()}
        panel={
          isOpen && (
            <>
              <button type="button">in the panel</button>
              <div role="dialog">
                <button type="button">in its dialog</button>
              </div>
            </>
          )
        }
      >
        <button type="button">in the body</button>
      </PageWithPanel>
    </Mode>,
    app
  );
}
const panel = () => host.querySelector<HTMLElement>('[role="region"]');
const scrim = () => host.querySelector<HTMLElement>('[aria-label="aria_labels.close_details"]');
/** The body's control, in reach or not. */
const inTheBody = () => [...host.querySelectorAll("button")].find(({ textContent }) => textContent === "in the body")!;
const isBodyInert = () => inTheBody().closest("[inert]") !== null;
/** Presses the opener, which opens the panel. */
async function open() {
  await show(false);
  await act(async () => button("opener").focus());
  await show(true);
}

it("stands beside the body on a wide window: both are in reach, the focus stays, and Escape is the page's", async () => {
  await open();
  expect([isBodyInert(), scrim(), document.activeElement]).toEqual([false, null, button("opener")]);
  await escape();
  expect(close).not.toHaveBeenCalled();
});

it.each([
  { shown: "Sprint", opener: "opener" },
  { shown: "Another", opener: "opener of another" },
])("gives the focus back on a wide window too, as it closes with it: of $shown, to its $opener", async (last) => {
  await open();
  await act(async () => button(last.opener).focus());
  of = last.shown;
  await show(true);
  await act(async () => button("in the panel").focus());
  await show(false);
  expect(document.activeElement).toBe(button(last.opener));
});

it.each([
  { drawn: "", strict: false },
  { drawn: ", drawn twice in StrictMode", strict: true },
])(
  "gives the focus back to nothing that had it as the page came with the panel open$drawn, and to its opener after that",
  async ({ strict }) => {
    const link = document.body.appendChild(document.createElement("button"));
    try {
      link.focus();
      isStrict = strict;
      await show(true);
      expect(document.activeElement).toBe(link);
      await act(async () => button("in the panel").focus());
      await show(false);
      expect(document.activeElement).toBe(document.body);
      await open();
      await act(async () => button("in the panel").focus());
      await show(false);
      expect(document.activeElement).toBe(button("opener"));
    } finally {
      link.remove();
    }
  }
);

it("leaves the focus where it is, closed from outside it", async () => {
  await open();
  await act(async () => inTheBody().focus());
  await show(false);
  expect(document.activeElement).toBe(inTheBody());
});

it.each([
  { by: "Escape", closes: () => escape() },
  { by: "a press beside it", closes: () => click(scrim()) },
])(
  "lies over the body on a narrow window, with the focus, and gives that back as $by closes it",
  async ({ closes }) => {
    narrow(true);
    await show(false);
    expect([panel(), isBodyInert()]).toEqual([null, false]);
    await open();
    expect(panel()!.getAttribute("aria-label")).toBe("Sprint");
    expect([isBodyInert(), document.activeElement]).toEqual([true, panel()]);
    await closes();
    expect(close).toHaveBeenCalledOnce();
    expect([panel(), isBodyInert(), document.activeElement]).toEqual([null, false, button("opener")]);
  }
);

it("takes the focus as the window gets narrow under it, and leaves it as the window gets wide", async () => {
  await show(true);
  await act(async () => inTheBody().focus());
  await act(async () => narrow(true));
  expect([isBodyInert(), document.activeElement]).toEqual([true, panel()]);
  await act(async () => button("in the panel").focus());
  await act(async () => narrow(false));
  expect([isBodyInert(), document.activeElement]).toEqual([false, button("in the panel")]);
});

it("leaves an Escape to what is open in it, and one that ends a composition to the input method", async () => {
  narrow(true);
  await open();
  await act(async () => button("in its dialog").focus());
  await escape();
  await act(async () => button("in the panel").focus());
  await escape({ isComposing: true });
  expect(close).not.toHaveBeenCalled();
});
