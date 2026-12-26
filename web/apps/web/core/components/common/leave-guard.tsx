/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { computed, makeObservable, observable, runInAction } from "mobx";
import { observer } from "mobx-react";
import { useBlocker, type BlockerFunction, type Location } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { AlertModalCore } from "@nerve/ui";

/** What the user leaves: the page, by a navigation; the peek open; the notification previewed. */
export type Leaving = { kind: "page"; from: Location; to: Location } | { kind: "peek" } | { kind: "preview" };

/** The input a view keeps, as it is when asked. */
export type KeptInput = {
  /** Whether nerve does not hold it yet: the browser's own leaving (a reload, a closed tab) may cut its save off. */
  readonly unsaved: boolean;
  /** Whether nothing will save it but the user himself: any leaving loses it. */
  readonly held: boolean;
};
type View = { input: KeptInput; endsWith: (leaving: Leaving) => boolean };

type Asked = {
  leave: () => void;
  stay?: () => void;
  /** What had the focus. */
  from: Element | null;
};

class LeaveGuard {
  private readonly views = observable.set<View>([], { deep: false });
  question: Asked | undefined = undefined;
  /** What follows the user's answer. */
  answered: { follow: () => void } | undefined = undefined;
  constructor() {
    makeObservable(this, { question: observable.ref, answered: observable.ref, holding: computed });
  }
  get holding(): boolean {
    return [...this.views].some(({ input }) => input.held);
  }
  loses(leaving: Leaving): boolean {
    return [...this.views].some(({ input, endsWith }) => endsWith(leaving) && input.held);
  }
  register = (view: View): (() => void) => {
    runInAction(() => this.views.add(view));
    return () => runInAction(() => void this.views.delete(view));
  };
  ask(leave: () => void, stay?: () => void): void {
    const from = this.question ? this.question.from : document.activeElement;
    runInAction(() => {
      this.question = { leave, stay, from };
    });
  }
  answer(follow?: () => void): void {
    runInAction(() => {
      this.question = undefined;
      this.answered = follow && { follow };
    });
  }
}

/** None outside the workspace's layout, where nothing keeps input: whatever is left there is left at once. */
const LeaveGuardContext = createContext<LeaveGuard | undefined>(undefined);

/**
 * Asks "Discard unsaved changes?" before the user leaves a view below that keeps input nothing but he will save
 * (useLeaveConfirmation), however he leaves it: by a navigation, or by what a page closes or replaces itself
 * (useLeave). One guard for the page: the router takes one blocker at a time, while a work item's page and the peek
 * above it each keep input. The workspace's layout holds it, so that it ends with the session and the workspace.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const [guard] = useState(() => new LeaveGuard());
  return (
    <LeaveGuardContext.Provider value={guard}>
      {children}
      <Asking guard={guard} />
    </LeaveGuardContext.Provider>
  );
}

/**
 * The blocker is there only while input is held: with one registered, the router warns of every Back or Forward to an
 * entry it did not make itself (an in-page anchor's). It is registered by the effects of the commit that follows the
 * input's becoming held, two commits with useBlocker's own: a navigation begun before them is not asked about.
 */
const Asking = observer(function Asking({ guard }: { guard: LeaveGuard }) {
  return guard.holding ? <LeaveQuestion guard={guard} /> : null;
});

const LeaveQuestion = observer(function LeaveQuestion({ guard }: { guard: LeaveGuard }) {
  const { t } = useTranslation();
  const { question, answered } = guard;
  const blocks = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => guard.loses({ kind: "page", from: currentLocation, to: nextLocation }),
    [guard]
  );
  const blocker = useBlocker(blocks);
  useEffect(() => {
    if (blocker.state === "blocked") guard.ask(blocker.proceed, blocker.reset);
  }, [blocker, guard]);
  // A microtask after the commit that takes the dialog away, as Headless UI has given the focus back by then: what
  // the answer leads to finds the page as if nothing had been asked, and its own focus holds.
  useEffect(() => {
    if (answered) queueMicrotask(answered.follow);
  }, [answered]);
  useEffect(() => () => guard.answer(), [guard]);

  if (!question) return null;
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
});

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
      guard.ask(go);
    },
    [guard]
  );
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
      if (!input.unsaved) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload, true);
    return () => window.removeEventListener("beforeunload", onBeforeUnload, true);
  }, [input]);
}
