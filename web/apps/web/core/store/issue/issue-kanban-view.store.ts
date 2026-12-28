/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable } from "mobx";
import { computedFn } from "mobx-utils";
import { DRAG_ALLOWED_GROUPS } from "@nerve/constants";
// types
import type { TIssueGroupByOptions } from "@nerve/types";

export interface IIssueKanBanViewStore {
  /** The work item whose card is being dragged. */
  readonly draggedIssueId: string | undefined;
  // computed
  getCanUserDragDrop: (
    group_by: TIssueGroupByOptions | undefined,
    sub_group_by: TIssueGroupByOptions | undefined
  ) => boolean;
  // actions
  beginDrag: (issueId: string) => () => void;
}

export class IssueKanBanViewStore implements IIssueKanBanViewStore {
  private drag: { issueId: string } | undefined = undefined;
  constructor() {
    makeObservable<this, "drag">(this, {
      drag: observable.ref,
      // actions
      beginDrag: action.bound,
    });
  }

  get draggedIssueId() {
    return this.drag?.issueId;
  }

  beginDrag = (issueId: string) => {
    const drag = { issueId };
    this.drag = drag;
    return action(() => {
      if (this.drag === drag) this.drag = undefined;
    });
  };

  getCanUserDragDrop = computedFn(
    (group_by: TIssueGroupByOptions | undefined, sub_group_by: TIssueGroupByOptions | undefined) => {
      if (group_by && DRAG_ALLOWED_GROUPS.includes(group_by)) {
        if (!sub_group_by) return true;
        if (sub_group_by && DRAG_ALLOWED_GROUPS.includes(sub_group_by)) return true;
      }
      return false;
    }
  );
}
