/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ButtonHTMLAttributes, MouseEvent } from "react";

type Props = Pick<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "onClick"> & { loading: boolean };

/** A press that does nothing: neither what the button is for, nor what the browser does by it, sending its form. */
const nothing = (event: MouseEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * Whether a button of the app takes a press, and what the press does. While what it was pressed for is out (loading) it
 * takes none, and keeps the focus: it says aria-disabled and is drawn as a disabled one (data-loading, by the variant
 * off), and is never natively disabled, even if told to be, as a browser then takes the focus from it to the page's body
 * and does not give it back. Each press is a click, the keyboard's too, and Enter in a field of its form, by which a
 * browser clicks the form's submit button.
 */
export function pressProps({ loading, disabled, onClick }: Props) {
  return loading ? { "aria-disabled": true, "data-loading": "", onClick: nothing } : { disabled, onClick };
}
