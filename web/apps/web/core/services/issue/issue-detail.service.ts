/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type {
  ApiClient,
  IssueList,
  IssueLink,
  IssueLinkList,
  IssueLinkCreate,
  IssueLinkUpdate,
  IssueRelationList,
  IssueRelationsCreate,
  AddSubIssuesRequest,
} from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

/** Native detail resources; state, ordering and confirmation belong to the stores. */
export class IssueDetailService {
  constructor(private readonly api: ApiClient) {}

  async listSubIssues(issueId: string): Promise<IssueList> {
    return unwrap(
      await this.api.GET("/api/v0/issues/{issue_id}/sub-issues", { params: { path: { issue_id: issueId } } })
    );
  }

  async addSubIssues(issueId: string, body: AddSubIssuesRequest): Promise<IssueList> {
    return unwrap(
      await this.api.POST("/api/v0/issues/{issue_id}/sub-issues", { params: { path: { issue_id: issueId } }, body })
    );
  }

  async listRelations(issueId: string): Promise<IssueRelationList> {
    return unwrap(
      await this.api.GET("/api/v0/issues/{issue_id}/relations", { params: { path: { issue_id: issueId } } })
    );
  }

  async createRelations(issueId: string, body: IssueRelationsCreate): Promise<IssueRelationList> {
    return unwrap(
      await this.api.POST("/api/v0/issues/{issue_id}/relations", { params: { path: { issue_id: issueId } }, body })
    );
  }

  async deleteRelation(relationId: string): Promise<void> {
    return unwrap(
      await this.api.DELETE("/api/v0/issue-relations/{relation_id}", { params: { path: { relation_id: relationId } } })
    );
  }

  async listLinks(issueId: string): Promise<IssueLinkList> {
    return unwrap(await this.api.GET("/api/v0/issues/{issue_id}/links", { params: { path: { issue_id: issueId } } }));
  }

  async createLink(issueId: string, body: IssueLinkCreate): Promise<IssueLink> {
    return unwrap(
      await this.api.POST("/api/v0/issues/{issue_id}/links", { params: { path: { issue_id: issueId } }, body })
    );
  }

  async updateLink(linkId: string, body: IssueLinkUpdate): Promise<IssueLink> {
    return unwrap(
      await this.api.PATCH("/api/v0/issue-links/{link_id}", { params: { path: { link_id: linkId } }, body })
    );
  }

  async deleteLink(linkId: string): Promise<void> {
    return unwrap(await this.api.DELETE("/api/v0/issue-links/{link_id}", { params: { path: { link_id: linkId } } }));
  }

  async subscribe(issueId: string): Promise<void> {
    return unwrap(
      await this.api.POST("/api/v0/issues/{issue_id}/subscribe", { params: { path: { issue_id: issueId } } })
    );
  }

  async unsubscribe(issueId: string): Promise<void> {
    return unwrap(
      await this.api.POST("/api/v0/issues/{issue_id}/unsubscribe", { params: { path: { issue_id: issueId } } })
    );
  }
}
