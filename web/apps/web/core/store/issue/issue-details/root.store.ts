/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable } from "mobx";
// types
import type { TWorkItemWidgets } from "@nerve/types";
// local imports
import { DescriptionVersionsStore } from "./description-versions.store";
import { IssueActivityStore } from "./activity.store";
import type { IIssueRootStore } from "../root.store";
import { IssueCommentStore } from "./comment.store";
import { IssueCommentReactionStore } from "./comment_reaction.store";
import { IssueStore } from "./issue.store";
import type { IIssueStore } from "./issue.store";
import { IssueLinkStore } from "./link.store";
import { IssueReactionStore } from "./reaction.store";
import { IssueRelationStore } from "./relation.store";
import { IssueSubscriptionStore } from "./subscription.store";
import { IssueSubIssuesStore } from "./sub_issues.store";

export type TPeekIssue = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  nestingLevel?: number;
  isArchived?: boolean;
};

export interface IIssueDetail {
  refreshAfterChange: (ws: string, project: string, id: string) => Promise<void>;
  // observables
  peekIssue: TPeekIssue | undefined;
  openWidgets: TWorkItemWidgets[];
  // computed
  // helper actions
  getIsIssuePeeked: (issueId: string) => boolean;
  // actions
  setPeekIssue: (peekIssue: TPeekIssue | undefined) => void;
  openWidget: (widget: TWorkItemWidgets) => void;
  toggleOpenWidget: (state: TWorkItemWidgets) => void;
  // store
  rootIssueStore: IIssueRootStore;
  issue: IIssueStore;
  reaction: IssueReactionStore;
  subscription: IssueSubscriptionStore;
  activity: IssueActivityStore;
  versions: DescriptionVersionsStore;
  comment: IssueCommentStore;
  commentReaction: IssueCommentReactionStore;
  subIssues: IssueSubIssuesStore;
  link: IssueLinkStore;
  relation: IssueRelationStore;
}

export class IssueDetail implements IIssueDetail {
  // observables
  peekIssue: TPeekIssue | undefined = undefined;
  openWidgets: TWorkItemWidgets[] = ["sub-work-items", "links"];
  // store
  rootIssueStore: IIssueRootStore;
  issue: IIssueStore;
  reaction: IssueReactionStore;
  subscription: IssueSubscriptionStore;
  subIssues: IssueSubIssuesStore;
  link: IssueLinkStore;
  relation: IssueRelationStore;
  activity: IssueActivityStore;
  versions: DescriptionVersionsStore;
  comment: IssueCommentStore;
  commentReaction: IssueCommentReactionStore;

  constructor(rootStore: IIssueRootStore) {
    makeObservable(this, {
      // observables
      peekIssue: observable.ref,
      openWidgets: observable.ref,
      // computed
      // action
      setPeekIssue: action,
      openWidget: action,
      toggleOpenWidget: action,
    });

    // store
    this.rootIssueStore = rootStore;
    this.issue = new IssueStore(this);
    this.reaction = new IssueReactionStore(this);
    this.subscription = new IssueSubscriptionStore(this);
    this.versions = new DescriptionVersionsStore(this);
    this.activity = new IssueActivityStore(this);
    this.comment = new IssueCommentStore(this);
    this.commentReaction = new IssueCommentReactionStore(this);
    this.subIssues = new IssueSubIssuesStore(this);
    this.link = new IssueLinkStore(this);
    this.relation = new IssueRelationStore(this);
  }

  // helper actions
  getIsIssuePeeked = (issueId: string) => this.peekIssue?.issueId === issueId;

  // actions
  setPeekIssue = (peekIssue: TPeekIssue | undefined) => (this.peekIssue = peekIssue);
  /** Opens the section that something was added to: the others stay as the user has them. */
  openWidget = (widget: TWorkItemWidgets) => {
    if (!this.openWidgets.includes(widget)) this.toggleOpenWidget(widget);
  };
  toggleOpenWidget = (state: TWorkItemWidgets) => {
    if (this.openWidgets && this.openWidgets.includes(state))
      this.openWidgets = this.openWidgets.filter((s) => s !== state);
    else this.openWidgets = [state, ...this.openWidgets];
  };

  /** Reads again what a change of the work item adds to: its history and its comments. */
  refreshAfterChange = async (ws: string, project: string, id: string): Promise<void> => {
    await Promise.all([
      this.activity.refreshAfterChange(ws, project, id),
      this.comment.refreshAfterChange(ws, project, id),
    ]);
  };
}
