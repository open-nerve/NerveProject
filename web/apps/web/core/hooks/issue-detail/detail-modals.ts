/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeAutoObservable, runInAction } from "mobx";
import type { IssueLink } from "@nerve/api-client";
import type { TIssueRelationTypes, TWorkItemWidgets } from "@nerve/types";
/** Relates existing work items to one, by a kind of relation. */
type TIssueRelationModal = { issueId: string; relationType: TIssueRelationTypes };

/** Gives the parent sub-work items: a new one, or existing ones. */
type TSubIssueDialog = { kind: "create" | "existing"; parentIssueId: string };

/** Presentation state belongs to one mounted detail/peek, never to the entity cache. */
export class IssueDetailModals {
  active = false;
  private readonly contentDialogs = new Set<symbol>();
  issueLinkData: IssueLink | null = null;
  subIssueDialog: TSubIssueDialog | null = null;
  isEditIssueModalOpen = false;
  isIssueLinkModalOpen = false;
  isParentIssueModalOpen: string | null = null;
  isDeleteIssueModalOpen: string | null = null;
  isRelationModalOpen: TIssueRelationModal | null = null;
  constructor(private readonly open: (widget: TWorkItemWidgets) => void) {
    makeAutoObservable(this);
  }
  activate = () => {
    this.active = true;
  };
  retire = () => {
    this.active = false;
    this.contentDialogs.clear();
    this.issueLinkData = null;
    this.subIssueDialog = null;
    this.isEditIssueModalOpen = false;
    this.isIssueLinkModalOpen = false;
    this.isParentIssueModalOpen = null;
    this.isDeleteIssueModalOpen = null;
    this.isRelationModalOpen = null;
  };
  get isAnyModalOpen() {
    return (
      this.contentDialogs.size > 0 ||
      !!this.subIssueDialog ||
      this.isEditIssueModalOpen ||
      this.isIssueLinkModalOpen ||
      !!this.isParentIssueModalOpen ||
      !!this.isDeleteIssueModalOpen ||
      !!this.isRelationModalOpen
    );
  }
  retainContentDialog = () => {
    // Observable collections enhance object values; a primitive lease retains exact identity.
    const token = Symbol("content-dialog");
    if (this.active) this.contentDialogs.add(token);
    return () => {
      runInAction(() => this.contentDialogs.delete(token));
    };
  };
  setIssueLinkData = (value: IssueLink | null) => {
    if (this.active) this.issueLinkData = value;
  };
  openSubIssueDialog = (kind: TSubIssueDialog["kind"], parentIssueId: string) => {
    if (this.active) this.subIssueDialog = { kind, parentIssueId };
  };
  closeSubIssueDialog = () => {
    this.subIssueDialog = null;
  };
  toggleEditIssueModal = (value: boolean) => {
    if (this.active) this.isEditIssueModalOpen = value;
  };
  toggleIssueLinkModal = (value: boolean) => {
    if (this.active) this.isIssueLinkModalOpen = value;
  };
  toggleParentIssueModal = (value: string | null) => {
    if (this.active) this.isParentIssueModalOpen = value;
  };
  toggleDeleteIssueModal = (value: string | null) => {
    if (this.active) this.isDeleteIssueModalOpen = value;
  };
  toggleRelationModal = (issueId: string | null, relationType: TIssueRelationTypes | null) => {
    if (this.active) this.isRelationModalOpen = issueId && relationType ? { issueId, relationType } : null;
  };
  /** Opens the section that one of these dialogs has added to. */
  openWidget = (widget: TWorkItemWidgets) => {
    if (this.active) this.open(widget);
  };
}
