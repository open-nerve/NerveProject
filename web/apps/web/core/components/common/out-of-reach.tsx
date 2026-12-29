/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";

/**
 * What it holds, out of everyone's reach (inert) while `when`, laid out as if it stood here by itself.
 * Two layers, as two write `inert`: a menu, a list or a dialog of Headless UI's sets it on what is beside its button, and
 * as it closes writes back what it found there as it opened. That falls on the outer layer, or on what holds this; ours
 * is the inner one, which nothing is beside. On one element the page would stay out of reach for good, if what covered
 * it went while a menu was open.
 */
export function OutOfReach({ when, children }: { when: boolean; children: ReactNode }) {
  return (
    <div className="contents">
      <div className="contents" inert={when}>
        {children}
      </div>
    </div>
  );
}
