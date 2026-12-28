/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as React from "react";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** What it was pressed for is out. */
  loading?: boolean;
};

/** A press that does nothing: neither what the button is for, nor what the browser does by it, sending its form. */
const nothing = (event: React.MouseEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * A native button that has no look of its own (Button and IconButton give it theirs) and never drops the keyboard's
 * focus: a browser takes the focus from a button natively disabled to the page's body, and does not give it back.
 *
 * loading, it takes no press and keeps the focus: it says aria-disabled and is drawn as a disabled one (data-loading,
 * by the variant off), and is not natively disabled, even if told to be. Each press is a click, the keyboard's too, and
 * Enter in a field of its form, by which a browser clicks the form's submit button.
 *
 * What it was pressed for done, and nothing more to press it for (disabled: a form saved, and not changed since), it
 * hands the focus back to what had it before, the field changed last; that gone, to the first control of its form that
 * takes it, or its dialog; unless the page gives it to something itself. Not on a touch screen, where a field that takes
 * the focus opens the keyboard over the page. Natively disabled without having been loading, it does lose the focus:
 * whoever waits by disabled is to see so.
 */
export const PlainButton = React.forwardRef(function PlainButton(
  props: Props,
  ref: React.ForwardedRef<HTMLButtonElement>
) {
  const { type = "button", loading = false, disabled = false, onClick, onFocus, onBlur, ...rest } = props;
  /** The button while it has the focus: what had it before, and whether it has been loading. */
  const focused = React.useRef<{ button: HTMLButtonElement; before: EventTarget | null; asked: boolean }>(undefined);

  React.useLayoutEffect(() => {
    const held = focused.current;
    if (!held) return;
    if (loading) held.asked = true;
    const { button, before, asked } = held;
    const lost = () => button === document.activeElement && button.matches(":disabled");
    if (!asked || !lost() || window.matchMedia("(hover: none)").matches) return;
    // a microtask on: what the page itself gives the focus to, in this commit's effects, keeps it
    queueMicrotask(() => {
      for (const next of [before, ...(button.form?.elements ?? []), button.closest('[role="dialog"]')]) {
        if (lost() && next instanceof HTMLElement) next.focus({ preventScroll: true });
      }
    });
  });

  return (
    <button
      ref={ref}
      type={type}
      {...rest}
      onFocus={(event) => {
        // come back to, the window gives it the focus from nothing: what had it before the window was left still counts
        const before = event.relatedTarget ?? focused.current?.before ?? null;
        focused.current = { button: event.currentTarget, before, asked: loading };
        onFocus?.(event);
      }}
      onBlur={(event) => {
        // a window that is left takes the focus from it too, but it stays the document's active element
        if (event.currentTarget !== document.activeElement) focused.current = undefined;
        onBlur?.(event);
      }}
      {...(loading ? { "aria-disabled": true, "data-loading": "", onClick: nothing } : { disabled, onClick })}
    />
  );
});

PlainButton.displayName = "nerve-ui-plain-button";
