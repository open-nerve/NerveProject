/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
/**
 * The draft service's refusal of a read of a view that made no draft (P6a spec 2.6): its page left before nerve
 * answered, or the read gave no view. The page's read takes it as no failure (use-view-page-read.ts).
 */
export class NoViewDraftError extends Error {
  constructor(viewId: string, why: string) {
    super(`No draft of view ${viewId}: ${why}`);
    this.name = "NoViewDraftError";
  }
}
