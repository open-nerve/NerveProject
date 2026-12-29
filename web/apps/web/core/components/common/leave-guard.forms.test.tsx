// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the guard does of a form's input (useUnsentForm): that of a dialog, only while it is open, closed with what is
// discarded; and that of one with a question of its own, which is asked in the place of the guard's. The router and
// the dialogs are real.
import { act, useState } from "react";
import { observer } from "mobx-react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalCore, ModalTitle } from "@nerve/ui";
import { button, draw, press, settle, takeDown } from "@/lib/fake-dom";
import { track } from "@/lib/auth/fake-time";
import { answerLeave, keptInput, leaveQuestion, letGo, View } from "./fake-held-input";
import { LeaveGuardProvider, useLeaveSession, useUnsentForm, type LeaveAnswers } from "./leave-guard";

let router: ReturnType<typeof createMemoryRouter>;
let leaveSession: () => Promise<boolean>;
let behind: ReturnType<typeof keptInput>;
let own: LeaveAnswers | undefined;
/** Closes the dialog of the form, as its Cancel or its sent request does. */
let closeForm: () => void;
const closed = vi.fn<() => void>();
let asksItself: boolean;
/** Has the form let go of what it holds, by itself, or leave the page with it. */
let end: (how: "let go" | "taken down") => void;

const Form = observer(function Form({ close, held }: { close: () => void; held: boolean }) {
  own = useUnsentForm(held, { close, asksItself });
  return (
    <>
      <input aria-label="name" data-autofocus />
      {own && (
        <ModalCore isOpen handleClose={own.stay}>
          <ModalTitle>own question</ModalTitle>
          <button type="button">own answer</button>
        </ModalCore>
      )}
    </>
  );
});
/** A dialog above every page, as those the command palette opens. */
function Page() {
  const [isOpen, setOpen] = useState(true);
  const [ended, setEnded] = useState<Parameters<typeof end>[0]>();
  end = setEnded;
  const leaves = useLeaveSession();
  leaveSession = () => leaves(() => {});
  const close = () => {
    closed();
    setOpen(false);
  };
  closeForm = close;
  return (
    <>
      <View input={behind} endsWith={(leaving) => leaving.kind === "page"} />
      <ModalCore isOpen={isOpen} handleClose={close}>
        <ModalTitle>the form</ModalTitle>
        {ended !== "taken down" && <Form close={close} held={ended === undefined} />}
        <button type="button" onClick={close}>
          close
        </button>
      </ModalCore>
    </>
  );
}
const at = () => router.state.location.pathname;
const go = async (to = "/next") => {
  await act(async () => void router.navigate(to));
  await settle(400);
};
/** The user's answer to the form's own question, which closes the form's dialog with it. */
const leaveByForm = async (answers = own!) => {
  await act(async () => {
    answers.leave();
    closeForm();
  });
  await settle(400);
};

beforeEach(async () => {
  vi.useFakeTimers();
  closed.mockReset();
  behind = keptInput();
  asksItself = false;
  router = createMemoryRouter(
    [
      {
        path: "*",
        element: (
          <LeaveGuardProvider session="mine">
            <Page />
          </LeaveGuardProvider>
        ),
      },
    ],
    { initialEntries: ["/here"] }
  );
});
afterEach(async () => {
  await takeDown();
  router.dispose();
});
const open = async () => {
  await draw(<RouterProvider router={router} />);
  await settle(400);
};

it("a dialog's form is asked about before the page is left, and closed with what is discarded, the page outlasted or not", async () => {
  await open();
  await go();
  expect([at(), leaveQuestion() === undefined]).toEqual(["/here", false]);
  await answerLeave("common.cancel");
  expect([at(), closed.mock.calls.length, leaveQuestion()]).toEqual(["/here", 0, undefined]);
  await go();
  await answerLeave("discard");
  expect([at(), closed.mock.calls.length]).toEqual(["/next", 1]);
});
it("another query on the same page is not asked about: the dialog stays with it", async () => {
  await open();
  await go("/here?peek=1");
  expect([router.state.location.search, leaveQuestion()]).toEqual(["?peek=1", undefined]);
});
it("a dialog that is closed holds nothing, though it still shows its form as it goes", async () => {
  await open();
  await act(async () => button("close").click());
  expect(button("close"), "the form is still there").toBeTruthy();
  await act(async () => void router.navigate("/next"));
  expect([at(), leaveQuestion()]).toEqual(["/next", undefined]);
});
it("a form with a question of its own asks it instead: stay keeps the page and the focus, leave goes on once", async () => {
  asksItself = true;
  await open();
  const name = document.querySelector<HTMLElement>('[aria-label="name"]')!;
  await act(async () => name.focus());
  await go();
  expect([at(), leaveQuestion(), own === undefined]).toEqual(["/here", undefined, false]);
  const first = own!;
  await act(async () => first.stay());
  await settle(400);
  expect([at(), own, document.activeElement === name]).toEqual(["/here", undefined, true]);
  await act(async () => first.leave());
  expect(at(), "a question that is answered answers nothing more").toBe("/here");
  await go();
  await leaveByForm();
  expect([at(), own]).toEqual(["/next", undefined]);
});
it("what else would be lost is asked about after the form's own question, and held by it still", async () => {
  asksItself = true;
  behind = keptInput({ held: true });
  await open();
  await go();
  expect([own === undefined, leaveQuestion()]).toEqual([false, undefined]);
  await leaveByForm();
  expect([at(), leaveQuestion() === undefined]).toEqual(["/here", false]);
  await answerLeave("discard");
  expect(at()).toBe("/next");
});
it.each(["let go", "taken down"] as const)(
  "a form whose own question is open, %s: what else would be lost is asked about in its place, and no leaving is stuck",
  async (how) => {
    asksItself = true;
    behind = keptInput({ held: true });
    await open();
    await go();
    expect([own === undefined, leaveQuestion()]).toEqual([false, undefined]);
    await act(async () => end(how));
    await settle(400);
    expect([at(), leaveQuestion() === undefined]).toEqual(["/here", false]);
    await answerLeave("common.cancel");
    const signedOut = track(leaveSession());
    await settle(400);
    expect(leaveQuestion(), "another leaving is asked about again").toBeDefined();
    await answerLeave("discard");
    expect(signedOut.value).toBe(true);
  }
);
it("a sign-out asks the form's own question too", async () => {
  asksItself = true;
  await open();
  const signedOut = track(leaveSession());
  await settle(400);
  expect([own === undefined, leaveQuestion(), signedOut.settled]).toEqual([false, undefined, false]);
  await leaveByForm();
  expect(signedOut.value).toBe(true);
});
it("what is let go meanwhile is not asked about", async () => {
  behind = keptInput({ held: true });
  await open();
  await press("close");
  await go();
  expect(leaveQuestion()).toBeDefined();
  await letGo(behind);
  await settle(400);
  expect([leaveQuestion(), at()]).toEqual([undefined, "/here"]);
});
