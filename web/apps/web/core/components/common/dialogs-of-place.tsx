/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, Fragment, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { observable, runInAction, type ObservableSet } from "mobx";
import { observer } from "mobx-react";

/** A form in a dialog, as its host asks about it. */
export type FormOfHost = {
  /** Whether it holds something the user put in. */
  readonly written: boolean;
  /** Whether that is not on its way to nerve either: leaving is asked about. */
  readonly held: boolean;
};

const FormsContext = createContext<ObservableSet<FormOfHost> | undefined>(undefined);

/** Has the host of the dialog that form is in, if one asks (DialogsOfPlace), know of it. */
export function useFormOfHost(form: FormOfHost): void {
  const forms = useContext(FormsContext);
  useLayoutEffect(() => {
    if (!forms) return;
    runInAction(() => forms.add(form));
    return () => void runInAction(() => forms.delete(form));
  }, [forms, form]);
}

/** Where the user is among the pages that the dialogs outlive. */
export type Whereabouts = {
  /** Whether his page is one of the settings, which are a layout of their own. */
  isSettings: boolean;
  /** Whether he is on his way to another page, which has not come yet. */
  isOnTheWay: boolean;
};
export const WhereaboutsContext = createContext<Whereabouts>({ isSettings: false, isOnTheWay: false });

type Props<Place> = {
  /** What the dialogs are of on the page the user is on: its project, its work item. */
  place: Place;
  /** Whether one of the dialogs is open. */
  isOpen: boolean;
  /** Draws the dialogs of a place, by a host that closes them as it goes: each place has its own. */
  children: (place: Place) => ReactNode;
};

/**
 * Draws dialogs whose host outlives its pages, as those of the place the user is at, in either layout. One open as he
 * arrives at another closes, but for one that he has written in and was not asked about: he did on his way, once the
 * page he left could ask about nothing more (LeaveGuardProvider). That one stays what it was opened as, a dialog of the
 * place he left, until it is closed, or he arrives at yet another place with nothing in it any more. What was on its way
 * to nerve as he set out is not asked about either, and he left it at that: its dialog closes.
 */
export const DialogsOfPlace = observer(function DialogsOfPlace<Place>({ place, isOpen, children }: Props<Place>) {
  const [forms] = useState(() => observable.set<FormOfHost>([], { deep: false }));
  const { isSettings, isOnTheWay } = useContext(WhereaboutsContext);
  const at = JSON.stringify([place, isSettings]);
  // turn is another for each place whose dialogs are drawn, though it be one that the user was at before
  const [drawn, setDrawn] = useState({ place, at, isKept: false, turn: 0 });
  const [opened, setOpened] = useState({ isOpen, isOnTheWay });
  if (opened.isOpen !== isOpen) setOpened({ isOpen, isOnTheWay });
  const isUnasked = ({ written, held }: FormOfHost) => held || (written && opened.isOnTheWay);
  if (drawn.at !== at) {
    if (isOpen && [...forms].some(isUnasked)) setDrawn({ ...drawn, at, isKept: true });
    else setDrawn({ place, at, isKept: false, turn: drawn.turn + 1 });
    setOpened({ isOpen, isOnTheWay: false });
  } else if (drawn.isKept && !isOpen) setDrawn({ place, at, isKept: false, turn: drawn.turn + 1 });
  return (
    <FormsContext.Provider value={forms}>
      <Fragment key={drawn.turn}>{children(drawn.place)}</Fragment>
    </FormsContext.Provider>
  );
});
