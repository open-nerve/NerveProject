/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type {
  ApiClient,
  DecideApprovalRequest,
  VerifyApprovalRequest,
  HandoffApprovalRequest,
  DecideConsentRequest,
  VerifyConsentRequest,
  DisconnectConnectionRequest,
  PrepareDestinationRequest,
} from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

// The session-bound client enforces the current login even on the second half of a verification.
// Short-lived proof and decision material never enter a shared store.
const privateRequest = { cache: "no-store", referrerPolicy: "no-referrer", redirect: "error" } as const;
export type HistoryQuery = {
  connection_id?: string;
  request_id?: string;
  since?: string;
  until?: string;
  cursor?: string;
};
export class ConnectionService {
  constructor(private readonly api: ApiClient) {}
  async present(handle: string) {
    return unwrap(await this.api.POST("/api/v0/me/consents", { ...privateRequest, body: { handle } }));
  }
  async verify(body: VerifyConsentRequest) {
    return unwrap(await this.api.POST("/api/v0/me/consents/verify", { ...privateRequest, body }));
  }
  async decide(body: DecideConsentRequest) {
    return unwrap(await this.api.POST("/api/v0/me/consents/decision", { ...privateRequest, body }));
  }
  async approvals() {
    return unwrap(await this.api.GET("/api/v0/me/approvals", privateRequest));
  }
  async presentApproval(approval_id: string) {
    return unwrap(await this.api.POST("/api/v0/me/approvals", { ...privateRequest, body: { approval_id } }));
  }
  async verifyApproval(approval_id: string, body: VerifyApprovalRequest) {
    return unwrap(
      await this.api.POST("/api/v0/me/approvals/{approval_id}/verify", {
        ...privateRequest,
        params: { path: { approval_id } },
        body,
      })
    );
  }
  async decideApproval(approval_id: string, body: DecideApprovalRequest) {
    unwrap(
      await this.api.POST("/api/v0/me/approvals/{approval_id}/decision", {
        ...privateRequest,
        params: { path: { approval_id } },
        body,
      })
    );
  }
  async handoffApproval(approval_id: string, body: HandoffApprovalRequest) {
    return unwrap(
      await this.api.POST("/api/v0/me/approvals/{approval_id}/handoff", {
        ...privateRequest,
        params: { path: { approval_id } },
        body,
      })
    );
  }
  async history(query: HistoryQuery, signal?: AbortSignal) {
    return unwrap(
      await this.api.GET("/api/v0/me/connection-history", { ...privateRequest, signal, params: { query } })
    );
  }
  async list() {
    return unwrap(await this.api.GET("/api/v0/me/connections", privateRequest));
  }
  async review(id: string) {
    return unwrap(
      await this.api.GET("/api/v0/me/connections/{connection_id}", {
        ...privateRequest,
        params: { path: { connection_id: id } },
      })
    );
  }
  async prepareDestination(id: string, body: PrepareDestinationRequest) {
    return unwrap(
      await this.api.POST("/api/v0/me/connections/{connection_id}/destination", {
        ...privateRequest,
        params: { path: { connection_id: id } },
        body,
      })
    );
  }
  async disconnect(id: string, body: DisconnectConnectionRequest) {
    unwrap(
      await this.api.POST("/api/v0/me/connections/{connection_id}/disconnect", {
        ...privateRequest,
        params: { path: { connection_id: id } },
        body,
      })
    );
  }
}
