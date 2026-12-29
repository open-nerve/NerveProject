/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A page under the guard that asks before input is lost (leave-guard.tsx), for the tests of what ends a view that
// keeps some: on a data router, which the guard's blocker needs, beside a view whose input a test holds or lets go.

import { act, useMemo, type ReactNode } from "react";
import { observable, runInAction } from "mobx";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { LeaveGuardProvider, useLeaveConfirmation, type KeptInput, type Leaving } from "./leave-guard";

/** What a view keeps, as the test sets it: by default nothing nerve has not. */
export const keptInput = (now: Partial<KeptInput> = {}) => observable({ held: false, saving: false, ...now });
export const heldInput = () => keptInput({ held: true });
export const letGo = (input: ReturnType<typeof keptInput>) =>
  act(async () => runInAction(() => Object.assign(input, { held: false, saving: false })));
/** Whether something is held that a reload would lose: the browser asks before it. */
export const isHeld = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

export function View({ input, endsWith }: { input: KeptInput; endsWith: (leaving: Leaving) => boolean }) {
  useLeaveConfirmation(input, endsWith);
  return null;
}

export function GuardedPage({ at, path = "*", children }: { at: string; path?: string; children: ReactNode }) {
  const router = useMemo(
    () =>
      createMemoryRouter([{ path, element: <LeaveGuardProvider session="mine">{children}</LeaveGuardProvider> }], {
        initialEntries: [at],
      }),
    [at, path, children]
  );
  return <RouterProvider router={router} />;
}

/** The question the guard asks, if it does. */
export const leaveQuestion = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes("content_files.input.leave.title")
  );
/** The user's answer, by the text of its button (fake-i18n gives the key). */
export const answerLeave = async (button: "discard" | "common.cancel") => {
  await act(async () =>
    [...leaveQuestion()!.querySelectorAll("button")].find((one) => one.textContent === button)!.click()
  );
  await act(async () => void (await vi.advanceTimersByTimeAsync(400)));
};
