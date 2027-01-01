import type { ApprovalView } from "@nerve/api-client";
import { expect, type TestInfo } from "@playwright/test";
import { membershipWorld } from "./assert/mcp-membership";
import { password } from "./auth";
import { createIssue } from "./issues";
import { writeAccess, writeClient } from "./mcp-operations";
import type { AuthTokens } from "./auth";
import type { ReadWorld } from "./mcp-reads";

export function approvalId(world: ReadWorld, approvalURL: unknown) {
  const url = new URL(String(approvalURL), world.baseURL);
  expect(url.origin).toBe(world.baseURL);
  expect(url.pathname).toBe("/settings/connections");
  expect(url.search).toBe("");
  expect(url.hash).toMatch(/^#approval=[0-9a-f-]{36}$/);
  return url.hash.slice("#approval=".length);
}

export async function approvalView(world: ReadWorld, user: AuthTokens, id: string) {
  const response = await world.management(user.access_token, "approvals", { approval_id: id });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const view = (await response.json()) as ApprovalView;
  expect(view.approval.id).toBe(id);
  expect(view.approval.status).toBe("approval_required");
  expect(view.approval.changes.length).toBeGreaterThan(0);
  expect(!!view.decision_token).toBe(true);
  return view;
}

export async function approveOperation(
  world: ReadWorld,
  user: AuthTokens,
  approvalURL: unknown,
  currentPassword: string
) {
  const id = approvalId(world, approvalURL);
  const view = await approvalView(world, user, id);
  const decision_token = view.decision_token;
  let proof: string | undefined;
  if (view.approval.high_risk) {
    const response = await world.management(user.access_token, `approvals/${id}/verify`, {
      decision_token,
      password: currentPassword,
    });
    expect(response.status).toBe(200);
    proof = ((await response.json()) as { proof: string }).proof;
  }
  const decision = await world.management(user.access_token, `approvals/${id}/decision`, {
    decision_token,
    allow: true,
    proof,
  });
  expect(decision.status).toBe(204);
  return id;
}

export async function decisionSample(world: ReadWorld, info: TestInfo, title = "Check invoice") {
  const { admin, member, workspace, web } = await membershipWorld(world.api, info);
  const first = await createIssue(world.api, admin.token, web.id, { name: title, priority: "low" });
  const second = await createIssue(world.api, admin.token, web.id, { name: "Review note", priority: "low" });
  const delegated = await writeAccess(world, admin.tokens, workspace.id, [web.id], password);
  const client = await writeClient(world, delegated);
  const args = { issues: ["WEB-1", "WEB-2"], changes: { priority: "high" } };
  async function plan(request_key: string) {
    const answer = await client.call("batch_update_issues", { ...args, request_key });
    expect(answer.status).toBe("approval_required");
    expect(answer.written).toBe(false);
    const id = approvalId(world, answer.data.approval_url);
    return { id, link: String(answer.data.approval_url), ref: { operation_ref: answer.data.operation_ref } };
  }
  return { admin, member, workspace, web, issueIDs: [first.id, second.id], client, plan, args, delegated };
}
