/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createElement, type ReactNode } from "react";

// A stand-in for render-if-visible-HOC.tsx in every test (fake-environment.ts), for jsdom has no view for a row to come
// into: what the real one draws once it is in view (render-if-visible-HOC.test.tsx draws both).

type Props = { as?: string; children: ReactNode | ((isInSight: boolean) => ReactNode); classNames?: string };

export default function RenderIfVisible({ as = "div", children, classNames = "" }: Props) {
  return createElement(as, { className: classNames }, typeof children === "function" ? children(true) : children);
}
