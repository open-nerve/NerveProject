/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback } from "react";
import { TwitterPicker } from "react-color";
import type { TwitterPickerProps } from "react-color";
import { useTranslation } from "@nerve/i18n";

// react-color draws its hex field with an inline outline: none, which hides where the keyboard is. "revert" gives the
// field the browser's own outline back, which shows as the keyboard reaches it.
const STYLES = { default: { input: { outline: "revert" } } };

/**
 * react-color's TwitterPicker, whose hex field shows the keyboard's focus and has a name, which react-color has no prop
 * for.
 */
export function ColorPicker(props: TwitterPickerProps) {
  const { t } = useTranslation();
  const name = t("common.hex_color");
  const nameField = useCallback(
    (picker: HTMLDivElement | null) => picker?.querySelector("input")?.setAttribute("aria-label", name),
    [name]
  );
  return (
    <div ref={nameField} className="contents">
      <TwitterPicker {...props} styles={STYLES} />
    </div>
  );
}
