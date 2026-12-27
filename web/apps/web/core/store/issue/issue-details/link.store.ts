/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueLink, IssueLinkCreate, IssueLinkUpdate } from "@nerve/api-client";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { dropped, upserted } from "@/lib/reconciled";
import { readIssuesAgain, type Turn } from "./change";
import type { IIssueDetail } from "./root.store";
import { IssueResources } from "./resources";

export type IIssueLinkStore = IssueLinkStore;
export type IIssueLinkStoreActions = Pick<IssueLinkStore, "fetchLinks" | "createLink" | "updateLink" | "removeLink">;
export class IssueLinkStore {
  private readonly resources: IssueResources<IssueLink[]>;
  constructor(readonly rootIssueDetailStore: IIssueDetail) {
    this.resources = new IssueResources(this.root);
  }
  private get root() {
    return this.rootIssueDetailStore.rootIssueStore;
  }
  getLinksByIssueId = (id: string) => this.resources.get(id)?.value?.map((link) => link.id);
  getLinkById = (issueId: string, linkId: string) =>
    this.resources.get(issueId)?.value?.find((link) => link.id === linkId);
  getError = (id: string) => this.resources.get(id)?.error;
  retry = async (ws: string, project: string, id: string) => {
    const resource = this.resources.entry(ws, project, id);
    if (!(await resource.retryConfirmationRead())) await this.fetchLinks(ws, project, id);
  };
  private validate(answer: IssueLink[], issueId: string, linkId?: string) {
    if (answer.some((link) => link.issue_id !== issueId || (linkId !== undefined && link.id !== linkId)))
      throw new SessionChangedError();
  }
  fetchLinks = async (ws: string, project: string, id: string): Promise<IssueLink[]> => {
    const resource = this.resources.entry(ws, project, id);
    const value = await resource.fetch(async (read) => {
      const answer = await this.root.detailApi.listLinks(id);
      if (!read.isCurrent()) throw new SessionChangedError();
      this.validate(answer.data, id);
      return answer.data;
    });
    if (!value) throw new SessionChangedError();
    return value;
  };
  private change<A>(
    ws: string,
    project: string,
    id: string,
    send: () => Promise<A>,
    land: (answer: A, turn: Turn<IssueLink[]>) => void
  ): Promise<A> {
    return this.resources.change(ws, project, id, {
      send,
      land,
      reread: async (_, turn) => {
        await readIssuesAgain(this.root, [id], turn);
        await this.rootIssueDetailStore.refreshAfterChange(ws, project, id);
      },
    });
  }
  private requireLink(id: string, linkId: string) {
    if (!this.getLinkById(id, linkId)) throw new Error("Link has not been read");
  }
  createLink = (ws: string, project: string, id: string, body: IssueLinkCreate): Promise<IssueLink> =>
    this.change(
      ws,
      project,
      id,
      () =>
        this.root.detailApi.createLink(id, {
          url: body.url,
          ...(body.title !== undefined ? { title: body.title } : {}),
        }),
      (answer, { resource, token }) => {
        this.validate([answer], id);
        resource.receive([answer], token, (held) => upserted(answer)(held ?? []));
      }
    );
  updateLink = (ws: string, project: string, id: string, linkId: string, body: IssueLinkUpdate): Promise<IssueLink> =>
    this.change(
      ws,
      project,
      id,
      () => {
        this.requireLink(id, linkId);
        return this.root.detailApi.updateLink(linkId, {
          ...(body.url !== undefined ? { url: body.url } : {}),
          ...(body.title !== undefined ? { title: body.title } : {}),
        });
      },
      (answer, { resource, token }) => {
        this.validate([answer], id, linkId);
        resource.receive([answer], token, (held) => upserted(answer)(held ?? []));
      }
    );
  removeLink = (ws: string, project: string, id: string, linkId: string): Promise<void> =>
    this.change(
      ws,
      project,
      id,
      () => {
        this.requireLink(id, linkId);
        return this.root.detailApi.deleteLink(linkId);
      },
      (_, { resource, token }) => resource.confirm(dropped(linkId), token)
    );
}
