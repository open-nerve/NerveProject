/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { computed, makeObservable, observable, runInAction, when } from "mobx";
import { observer } from "mobx-react";
import {
  NavigationType,
  useBlocker,
  useLocation,
  useNavigate,
  useNavigation,
  type BlockerFunction,
  type Location,
} from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { AlertModalCore, useOwnDialog } from "@nerve/ui";
// local imports
import { useFormOfHost } from "./dialogs-of-place";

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
/** A navigation that keeps the path, to another query or anchor, stays on the page and what is open over it. */
export const endsWithPage = (leaving: Leaving) =>
  leaving.kind === "page" && leaving.from.pathname !== leaving.to.pathname;

type View = {
  input: KeptInput;
  endsWith: (leaving: Leaving) => boolean;
  /** Whether it asks about its input itself, as it does before the user closes it (useUnsentForm). */
  asksItself?: boolean;
  /** Closes a view that may outlast what is left: its input is discarded with the leaving. */
  close?: () => void;
};

type Asked = {
  leave: () => void;
  stay?: () => void;
  /** What is left; none, and it is the session: the question then stays until its answer, though the input be saved. */
  leaving?: Leaving;
  /** What had the focus. */
  from: Element | null;
};

/**
 * The answers to a question that a view asks itself: leave, as it closes with its input saved or discarded, and not
 * after, for the navigation is held by what is held; or stay.
 */
export type LeaveAnswers = { leave: () => void; stay: () => void };

/** How long a sign-out waits for a save: longer than nerve's own 4 s + 2 s (M2 design 3.5), as the logout does. */
const SAVE_TIMEOUT_MS = 8_000;

class LeaveGuard {
  private readonly views = observable.set<View>([], { deep: false });
  question: Asked | undefined = undefined;
  /** What follows the user's answer. */
  answered: { follow: () => void } | undefined = undefined;
  /** The sign-out that waits or is asked about, until it is known whether the user goes on with it. */
  private leavingSession: AbortController | undefined = undefined;
  constructor() {
    makeObservable(this, {
      question: observable.ref,
      answered: observable.ref,
      asking: computed,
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
  /** The views whose held input a leaving loses: the session's, without one, every one's. */
  private losing(leaving?: Leaving): View[] {
    return [...this.views].filter(({ input, endsWith }) => (!leaving || endsWith(leaving)) && input.held);
  }
  loses(leaving: Leaving): boolean {
    return this.losing(leaving).length > 0;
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
    if (asked.leaving) this.end();
    runInAction(() => {
      this.question = { ...asked, from };
    });
  }
  /**
   * The view that asks the question; none, and it is the guard's to ask. One that asks itself comes first, being open
   * over the others, for as long as it holds something: once it does not, or is gone, the question is about the others.
   */
  get asking(): View | undefined {
    return this.question && this.losing(this.question.leaving).find(({ asksItself }) => asksItself);
  }
  /** The answers of the view, while the question is its own to ask. */
  answersOf(view: View): LeaveAnswers | undefined {
    if (this.asking !== view) return undefined;
    return { leave: () => this.settled(view), stay: this.stay };
  }
  /**
   * The input of a view is settled, as the view closes: what else would be lost is asked about next, and with nothing
   * else he leaves.
   */
  private settled(view: View): void {
    const { question } = this;
    if (!question) return;
    if (this.losing(question.leaving).some((other) => other !== view)) return;
    this.answer();
    question.leave();
  }
  /** The user lets go of what is asked about, and leaves. */
  letGo = (): void => {
    const { question } = this;
    if (!question) return;
    const { leave, leaving } = question;
    const closing = leaving ? this.losing(leaving) : [];
    this.answer(() => {
      leave();
      for (const { close } of closing) close?.();
    });
  };
  /** The user stays, where he was. */
  stay = (): void => {
    const { question } = this;
    this.answer(() => {
      question?.stay?.();
      // Headless UI gives the focus back to what was pressed last, which outside the peek may take none.
      if (question?.from instanceof HTMLElement) question.from.focus();
    });
  };
  /**
   * What a question was about is no longer held: that leaving is given up, and asked about anew the next time. Says
   * whether it was the page's.
   */
  withdraw(): boolean {
    const leaving = this.question?.leaving;
    if (leaving) this.answer();
    return leaving?.kind === "page";
  }
  answer(follow?: () => void): void {
    runInAction(() => {
      this.question = undefined;
      this.answered = follow && { follow };
    });
  }
  /**
   * Whether the user goes on to sign out, which ends every view and what is still on its way: waits for the saves, and
   * asks about what is not saved once they have ended, or take too long; onAsk hears that it does. While a question is
   * open there is no other. Not once they have gone elsewhere meanwhile (end). One at a time: a sign-out that waits is
   * under way already (UserStore's signingOut).
   */
  async leaveSession(onAsk: () => void): Promise<boolean> {
    if (this.question) return false;
    const { signal } = (this.leavingSession = new AbortController());
    await when(() => !this.saving, { timeout: SAVE_TIMEOUT_MS, signal }).catch(() => undefined);
    let leaves = !signal.aborted;
    if (leaves && (this.saving || this.holding)) {
      onAsk();
      leaves = await this.lettingGo(signal);
    }
    this.leavingSession = undefined;
    return leaves;
  }
  private async lettingGo(signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve(false));
      this.ask({ leave: () => resolve(true), stay: () => resolve(false) });
    });
  }
  /** The user goes to another page, or leaves the workspace: a sign-out that waits or is asked about is given up. */
  end = (): void => {
    this.leavingSession?.abort();
    if (this.question && !this.question.leaving) this.answer();
  };
}

/** None outside the app's layout, where nothing keeps input: whatever is left there is left at once. */
const LeaveGuardContext = createContext<LeaveGuard | undefined>(undefined);

/**
 * Asks "Discard unsaved changes?" before the user leaves a view below that keeps input only they can save
 * (useLeaveConfirmation), however they leave it: by a navigation, by what a page closes or replaces itself (useLeave),
 * or by signing out (useLeaveSession). One guard for the page: the router takes one blocker at a time, while a work
 * item's page and the peek above it each keep input. The app's layout holds it, above every page of a user signed in
 * and all that signs out: what a view sends as it ends goes on wherever the user goes next, out of its workspace too.
 * Any navigation, from its first step on, has a sign-out that waits given up.
 * The layout outlives the session, so each session has a guard of its own: what is left of one is nothing the next is
 * to wait for, or to be asked about.
 */
export function LeaveGuardProvider({ session, children }: { session: unknown; children: ReactNode }) {
  const { guard } = useMemo(() => ({ session, guard: new LeaveGuard() }), [session]);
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
  const { asking, holding, question, answered } = guard;
  // A microtask after the commit that takes the dialog away, as Headless UI has given the focus back by then: what
  // the answer leads to finds the page as if nothing had been asked, and its own focus holds.
  useEffect(() => {
    if (answered) queueMicrotask(answered.follow);
  }, [answered]);
  return (
    <>
      {holding && <PageBlocker guard={guard} />}
      {question && !asking && <LeaveQuestion guard={guard} />}
    </>
  );
});

/** The index of the entry of the browser's history that the address is at, as the router keeps it with each it made. */
const entryNow = () => (window.history.state as { idx?: number } | null)?.idx;

/**
 * The blocker is there only while input is held: with one registered, the router warns of every Back or Forward to an
 * entry it did not make itself (an in-page anchor's). It is registered by the effects of the commit that follows the
 * input's becoming held, two commits with useBlocker's own: a navigation begun before them is not asked about.
 *
 * The router undoes a Back that it holds by going forward, and takes the next move of the history for that. A second
 * Back that comes first has the browser drop the router's own, and is taken for it: the address is then further than
 * the entry asked about, the page as it was. One that would leave the document, and is called off as the browser asks
 * about that, is no move: the address is still at the entry asked about, and the router waits for its own. So either
 * answer, which comes long after the router's move would have, sees to the address where the router would not.
 *
 * The page of a navigation begun earlier may arrive while the question is open. The router then holds the one asked
 * about no more, and the answer sees to it.
 */
function PageBlocker({ guard }: { guard: LeaveGuard }) {
  const navigate = useNavigate();
  /** The entry that the Back or Forward asked about goes to; none of a new address, which the router asks about first. */
  const asked = useRef<number>(undefined);
  const isLeaving = useRef(false);
  const blocks = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation, historyAction }) => {
      if (isLeaving.current || !guard.loses({ kind: "page", from: currentLocation, to: nextLocation })) return false;
      asked.current = historyAction === NavigationType.Pop ? entryNow() : undefined;
      return true;
    },
    [guard]
  );
  const blocker = useBlocker(blocks);
  const from = useLocation();
  // the page left is the one it is asked on
  const here = useRef({ from, entry: entryNow() });
  useLayoutEffect(() => {
    here.current = { from, entry: entryNow() };
  }, [from]);
  /** Has the address be the page's own again, if it is not: the router's undoing, where that was dropped. */
  const stayHere = useCallback(() => {
    const [now, own] = [entryNow(), here.current.entry];
    if (now !== undefined && own !== undefined && now !== own) window.history.go(own - now);
  }, []);
  /** Goes on without asking, by go, until what it gives has settled. */
  const goOn = useCallback((go: () => void | Promise<void>) => {
    isLeaving.current = true;
    void Promise.resolve(go()).finally(() => {
      isLeaving.current = false;
    });
  }, []);
  /** Shows the page of the address where that is further than the entry asked about, and says whether it was. */
  const leaveToAddress = useCallback(() => {
    const [now, own, to] = [entryNow(), here.current.entry, asked.current];
    if (now === undefined || own === undefined || to === undefined || (now - to) * (to - own) <= 0) return false;
    const { pathname, search, hash } = window.location;
    const { usr } = window.history.state as { usr?: unknown };
    goOn(() => navigate({ pathname, search, hash }, { replace: true, state: usr }));
    return true;
  }, [navigate, goOn]);
  /** Goes where it was asked about from the page that has arrived since: the router holds that navigation no more. */
  const leaveArrived = useCallback(
    (to: Location) => {
      const [now, entry] = [entryNow(), asked.current];
      if (now === undefined || entry === undefined) goOn(() => navigate(to, { state: to.state }));
      else goOn(() => navigate(entry - now));
    },
    [navigate, goOn]
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const { from: left } = here.current;
    const to = blocker.location;
    const stay = () => {
      blocker.reset();
      stayHere();
    };
    const leave = () => {
      if (here.current.from !== left) return leaveArrived(to);
      if (leaveToAddress()) return;
      if (entryNow() === asked.current) stayHere();
      blocker.proceed();
    };
    guard.ask({ leaving: { kind: "page", from: left, to }, leave, stay });
  }, [blocker, guard, stayHere, leaveToAddress, leaveArrived]);
  useEffect(
    () => () => {
      // it may come at once: at the entry asked about still, the router's undoing is on its way
      if (guard.withdraw() && entryNow() !== asked.current) stayHere();
    },
    [guard, stayHere]
  );
  return null;
}

function LeaveQuestion({ guard }: { guard: LeaveGuard }) {
  const { t } = useTranslation();
  return (
    <AlertModalCore
      isOpen
      variant="danger"
      title={t("content_files.input.leave.title")}
      content={t("content_files.input.leave.content")}
      primaryButtonText={{ loading: t("discard"), default: t("discard") }}
      secondaryButtonText={t("common.cancel")}
      isSubmitting={false}
      handleSubmit={guard.letGo}
      handleClose={guard.stay}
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
      guard.ask({ leaving, leave: go });
    },
    [guard]
  );
}

/** Tells whether the user goes on to sign out (LeaveGuard's leaveSession): at once where nothing keeps input. */
export function useLeaveSession(): (onAsk: () => void) => Promise<boolean> {
  const guard = useContext(LeaveGuardContext);
  return useCallback(async (onAsk) => !guard || guard.leaveSession(onAsk), [guard]);
}

/** The endsWith of input that no leaving inside the app is asked about. */
export const leavesNothing = () => false;

/**
 * Has the user confirm that he leaves the view that keeps input, while leaving would lose it: endsWith tells which
 * leavings end the view. The browser asks before a reload or a closed tab, as long as nerve does not hold the input;
 * inside the app a save on its way goes on, and only held input is asked about (LeaveGuardProvider).
 */
export function useLeaveConfirmation(input: KeptInput, endsWith: (leaving: Leaving) => boolean): void {
  const guard = useContext(LeaveGuardContext);
  useEffect(() => guard?.register({ input, endsWith }), [guard, input, endsWith]);
  useReloadConfirmation(input);
}

/**
 * As useLeaveConfirmation, for a form, which knows as it is drawn whether something is written in it that nerve does not
 * have, by the user's typing or picking: a page's form, or that of the dialog it is in, while that is open; so too for a
 * secret that shows this once and is not copied yet. While it isSending that, no leaving loses it. A dialog may outlast
 * the page it was opened on (DialogsOfPlace), so close closes it with what is discarded. A form that asksItself, as it
 * does before it is closed, is given the answers of its question while that is to be asked; it is an observer.
 */
export function useUnsentForm(
  written: boolean,
  { isSending = false, close, asksItself }: Pick<View, "close" | "asksItself"> & { isSending?: boolean } = {}
): LeaveAnswers | undefined {
  const guard = useContext(LeaveGuardContext);
  const isOpen = useOwnDialog()?.isOpen ?? true;
  const [input] = useState(() => observable({ saving: false, held: false, written: false }));
  useLayoutEffect(
    () =>
      runInAction(() => {
        input.written = written && isOpen;
        input.held = input.written && !isSending;
      }),
    [input, written, isOpen, isSending]
  );
  useFormOfHost(input);
  const closing = useRef(close);
  useLayoutEffect(() => {
    closing.current = close;
  }, [close]);
  const view = useMemo<View>(
    () => ({ input, endsWith: endsWithPage, asksItself, close: () => closing.current?.() }),
    [input, asksItself]
  );
  useEffect(() => guard?.register(view), [guard, view]);
  useReloadConfirmation(input);
  return asksItself ? guard?.answersOf(view) : undefined;
}

function useReloadConfirmation(input: KeptInput): void {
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
