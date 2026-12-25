/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { computed, makeObservable, observable, runInAction, when } from "mobx";
import { observer } from "mobx-react";
import { useBlocker, useLocation, useNavigation, type BlockerFunction, type Location } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { dismissToast, setToast, TOAST_TYPE } from "@nerve/propel/toast";
import { AlertModalCore } from "@nerve/ui";

/** What the user leaves: the page, by a navigation; the peek open; the notification previewed. */
export type Leaving = { kind: "page"; from: Location; to: Location } | { kind: "peek" } | { kind: "preview" };

/** The input a view keeps that nerve does not hold yet, as it is when asked. */
export type KeptInput = {
  /**
   * Whether some of it is on its way to nerve, or will go by itself. It goes on when the view ends, but not when the
   * page does (a reload, a closed tab) or the session.
   */
  readonly saving: boolean;
  /** Whether some of it is saved by nothing but the user: any leaving loses it. */
  readonly held: boolean;
};
type View = { input: KeptInput; endsWith: (leaving: Leaving) => boolean };

type Asked = {
  leave: () => void;
  stay?: () => void;
  /** Whether it is the session that is left: the question then stays until its answer, though the input be saved. */
  session?: boolean;
  /** What had the focus. */
  from: Element | null;
};

/** How long a sign-out waits for a save: longer than nerve's own 4 s + 2 s (M2 design 3.5), as the logout does. */
const SAVE_TIMEOUT_MS = 8_000;
/** How long it waits before it says so: most saves take less. */
const SILENT_MS = 500;

class LeaveGuard {
  private readonly views = observable.set<View>([], { deep: false });
  question: Asked | undefined = undefined;
  /** What follows the user's answer. */
  answered: { follow: () => void } | undefined = undefined;
  /** Whether a sign-out waits for a save. */
  waiting = false;
  /** The sign-out that waits or is asked about, until it is known whether the user goes on with it. */
  private leavingSession: AbortController | undefined = undefined;
  constructor() {
    makeObservable(this, {
      question: observable.ref,
      answered: observable.ref,
      waiting: observable,
      holding: computed,
      saving: computed,
    });
  }
  get holding(): boolean {
    return [...this.views].some(({ input }) => input.held);
  }
  get saving(): boolean {
    return [...this.views].some(({ input }) => input.saving);
  }
  loses(leaving: Leaving): boolean {
    return [...this.views].some(({ input, endsWith }) => endsWith(leaving) && input.held);
  }
  register = (view: View): (() => void) => {
    runInAction(() => this.views.add(view));
    // What the view sends as it ends is on its way for a while more, and lost with the session until then.
    return () =>
      void when(
        () => !view.input.saving,
        () => this.views.delete(view)
      );
  };
  /** A leaving takes the place of what is asked already, and of a sign-out that waits: that one is given up. */
  ask(asked: Omit<Asked, "from">): void {
    const from = this.question ? this.question.from : document.activeElement;
    if (!asked.session) this.end();
    runInAction(() => {
      this.question = { ...asked, from };
    });
  }
  /** What a question was about is no longer held: that leaving is given up, and asked about anew the next time. */
  withdraw(): void {
    if (this.question && !this.question.session) this.answer();
  }
  answer(follow?: () => void): void {
    runInAction(() => {
      this.question = undefined;
      this.answered = follow && { follow };
    });
  }
  /**
   * Whether the user goes on to sign out, which ends every view and what is still on its way: waits for the saves, and
   * asks about what is not saved once they have ended, or take too long. While a question is open, or a sign-out waits
   * already, there is no other. Not once they have gone elsewhere meanwhile (end).
   */
  async leaveSession(): Promise<boolean> {
    if (this.leavingSession || this.question) return false;
    const { signal } = (this.leavingSession = new AbortController());
    runInAction(() => (this.waiting = true));
    await when(() => !this.saving, { timeout: SAVE_TIMEOUT_MS, signal }).catch(() => undefined);
    runInAction(() => (this.waiting = false));
    const loses = this.saving || this.holding;
    const leaves = !signal.aborted && (!loses || (await this.lettingGo(signal)));
    this.leavingSession = undefined;
    return leaves;
  }
  private async lettingGo(signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve(false));
      this.ask({ session: true, leave: () => resolve(true), stay: () => resolve(false) });
    });
  }
  /** The user goes to another page, or leaves the workspace: a sign-out that waits or is asked about is given up. */
  end = (): void => {
    this.leavingSession?.abort();
    if (this.question?.session) this.answer();
  };
}

/** None outside the workspace's layout, where nothing keeps input: whatever is left there is left at once. */
const LeaveGuardContext = createContext<LeaveGuard | undefined>(undefined);

/**
 * Asks "Discard unsaved changes?" before the user leaves a view below that keeps input only they can save
 * (useLeaveConfirmation), however they leave it: by a navigation, by what a page closes or replaces itself (useLeave),
 * or by signing out (useLeaveSession). One guard for the page: the router takes one blocker at a time, while a work
 * item's page and the peek above it each keep input. The workspace's layout holds it, around the menus that sign out
 * too, so that it ends with the session and the workspace, and a sign-out still waiting with it: as with any navigation
 * inside the workspace, from its first step on.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const [guard] = useState(() => new LeaveGuard());
  const location = useLocation();
  // That of the page the user is on his way to, while its code is read; it stays the same as he arrives.
  const { key } = useNavigation().location ?? location;
  useLayoutEffect(() => guard.end, [guard, key]);
  return (
    <LeaveGuardContext.Provider value={guard}>
      {children}
      <Asking guard={guard} />
    </LeaveGuardContext.Provider>
  );
}

const Asking = observer(function Asking({ guard }: { guard: LeaveGuard }) {
  const { holding, question, answered, waiting } = guard;
  // A microtask after the commit that takes the dialog away, as Headless UI has given the focus back by then: what
  // the answer leads to finds the page as if nothing had been asked, and its own focus holds.
  useEffect(() => {
    if (answered) queueMicrotask(answered.follow);
  }, [answered]);
  return (
    <>
      {holding && <PageBlocker guard={guard} />}
      {question && <LeaveQuestion guard={guard} question={question} />}
      {waiting && <SavingToast />}
    </>
  );
});

/** Says that a sign-out waits for a save, once that takes a while: nothing else on the page tells it. */
function SavingToast() {
  const { t } = useTranslation();
  useEffect(() => {
    let toast: string | undefined;
    const timer = setTimeout(() => {
      toast = setToast({ type: TOAST_TYPE.LOADING, title: t("auth.sign_out.toast.saving") });
    }, SILENT_MS);
    return () => {
      clearTimeout(timer);
      if (toast) dismissToast(toast);
    };
  }, [t]);
  return null;
}

/**
 * The blocker is there only while input is held: with one registered, the router warns of every Back or Forward to an
 * entry it did not make itself (an in-page anchor's). It is registered by the effects of the commit that follows the
 * input's becoming held, two commits with useBlocker's own: a navigation begun before them is not asked about.
 */
function PageBlocker({ guard }: { guard: LeaveGuard }) {
  const blocks = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => guard.loses({ kind: "page", from: currentLocation, to: nextLocation }),
    [guard]
  );
  const blocker = useBlocker(blocks);
  useEffect(() => {
    if (blocker.state === "blocked") guard.ask({ leave: blocker.proceed, stay: blocker.reset });
  }, [blocker, guard]);
  useEffect(() => () => guard.withdraw(), [guard]);
  return null;
}

function LeaveQuestion({ guard, question }: { guard: LeaveGuard; question: Asked }) {
  const { t } = useTranslation();
  const { leave, stay, from } = question;
  return (
    <AlertModalCore
      isOpen
      variant="danger"
      title={t("content_files.input.leave.title")}
      content={t("content_files.input.leave.content")}
      primaryButtonText={{ loading: t("discard"), default: t("discard") }}
      secondaryButtonText={t("common.cancel")}
      isSubmitting={false}
      handleSubmit={() => guard.answer(leave)}
      handleClose={() =>
        guard.answer(() => {
          stay?.();
          // Headless UI gives the focus back to what was pressed last, which outside the peek may take none.
          if (from instanceof HTMLElement) from.focus();
        })
      }
    />
  );
}

/**
 * Leaves something, by go, once the user has let go of the input that would be lost: at once when there is none. key
 * is the Escape that asks to leave, heard on the document: the question's dialog, there before the same Escape reaches
 * the window, would close on it. While a question is open the page behind it is inert, and what is still heard on the
 * document is the dialog's: it leaves nothing.
 */
export function useLeave(): (leaving: Leaving, go: () => void, key?: KeyboardEvent) => void {
  const guard = useContext(LeaveGuardContext);
  return useCallback(
    (leaving, go, key) => {
      if (guard?.question) return;
      if (!guard?.loses(leaving)) return go();
      key?.preventDefault();
      guard.ask({ leave: go });
    },
    [guard]
  );
}

/** Tells whether the user goes on to sign out (LeaveGuard's leaveSession): at once where nothing keeps input. */
export function useLeaveSession(): () => Promise<boolean> {
  const guard = useContext(LeaveGuardContext);
  return useCallback(async () => !guard || guard.leaveSession(), [guard]);
}

/**
 * Has the user confirm that he leaves the view that keeps input, while leaving would lose it: endsWith tells which
 * leavings end the view. The browser asks before a reload or a closed tab, as long as nerve does not hold the input;
 * inside the app a save on its way goes on, and only held input is asked about (LeaveGuardProvider).
 */
export function useLeaveConfirmation(input: KeptInput, endsWith: (leaving: Leaving) => boolean): void {
  const guard = useContext(LeaveGuardContext);
  useEffect(() => guard?.register({ input, endsWith }), [guard, input, endsWith]);
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!input.saving && !input.held) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload, true);
    return () => window.removeEventListener("beforeunload", onBeforeUnload, true);
  }, [input]);
}
