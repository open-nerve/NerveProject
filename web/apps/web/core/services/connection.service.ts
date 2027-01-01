/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type {
  ApiClient,
  DecideConsentRequest,
  VerifyConsentRequest,
  DisconnectConnectionRequest,
} from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

// The session-bound client enforces the current login even on the second half of a verification.
// Short-lived proof and decision material never enter a shared store.
const privateRequest = { cache: "no-store", referrerPolicy: "no-referrer", redirect: "error" } as const;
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
