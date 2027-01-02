import { expect, type TestInfo } from "@playwright/test";
import { changeProject, type Api } from "./api";
import { membershipWorld } from "./assert/mcp-membership";
import { submitIntakeIssue } from "./intake";
import { createDraft } from "./issues";
import { storedFile } from "./storage";

export async function submissionWorld(api: Api, info: TestInfo) {
  const f = await membershipWorld(api, info);
  expect(
    (await changeProject(api, f.admin.token, f.ops.id, { intake_view: true, default_assignee_id: f.admin.id })).status
  ).toBe(200);
  await submitIntakeIssue(api, f.admin.token, f.ops.id, { name: "Admin only" });
  return f;
}

export async function triageWorld(api: Api, info: TestInfo) {
  const f = await membershipWorld(api, info);
  expect((await changeProject(api, f.admin.token, f.web.id, { intake_view: true })).status).toBe(200);
  const issue = await submitIntakeIssue(api, f.member.token, f.web.id, { name: "Delayed updates" });
  return { ...f, issue };
}

export async function draftWorld(api: Api, info: TestInfo) {
  const f = await membershipWorld(api, info);
  const draft = await createDraft(api, f.member.token, f.workspace.slug, {
    project_id: f.web.id,
    payload: { name: "First proposal", priority: "high" },
  });
  const file = await storedFile(api, f.member.token, "DRAFT_ISSUE_ATTACHMENT", { kind: "draft", id: draft.id });
  return { ...f, draft, file };
}
