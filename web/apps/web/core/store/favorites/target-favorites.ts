/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * The caller's favorites as the changes of a target follow them (M7/P7 spec 2.7, R12, R7): once nerve confirms the
 * target archived or deleted, its favorite goes (forget); once it confirms the target changed, its favorite shows the
 * name nerve answered (rename), as a rename here advances no answer's time and the sidebar would not tell it newer than
 * the favorites' list (re-98 I1). Neither asks nerve anything: nerve made the same change to the favorites in the
 * target's own transaction. A target's store gives its changes one whose methods read the session's favorites store
 * when called, never as it is built: the RootStore builds the favorites store after the targets' stores.
 */
export type TargetFavorites<E> = {
  forget(entity: E): void;
  rename(entity: E): void;
};
