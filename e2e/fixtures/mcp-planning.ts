import type { TestInfo } from "@playwright/test";
import { changeProject, type Api } from "./api";
import { membershipWorld } from "./assert/mcp-membership";
import { createCycle } from "./cycles";
import { createIssue, updateIssue } from "./issues";
import { createModule, createModuleLink } from "./modules";
import { endCycle } from "./planning-progress";
import { createProjectView } from "./views";

async function personalWorkspace(api: Api, info: TestInfo) {
  const w = await membershipWorld(api, info);
  const { admin, web } = w;
  await changeProject(api, admin.token, web.id, { cycle_view: true, module_view: true, issue_views_view: true });
  const sprint = await createCycle(api, admin.token, web.id, { name: "Sprint" });
  const shipping = await createModule(api, admin.token, web.id, {
    name: "Shipping",
    lead_id: admin.id,
    member_ids: [admin.id],
  });
  return { ...w, sprint, shipping };
}
export async function seedPlanning(api: Api, info: TestInfo) {
  const w = await personalWorkspace(api, info);
  const { admin, web, sprint, shipping } = w;
  const next = await createCycle(api, admin.token, web.id, { name: "Next" });
  const issue = await createIssue(api, admin.token, web.id, { name: "Build" });
  await updateIssue(api, admin.token, issue.id, { cycle_id: sprint.id });
  await endCycle(api, admin.token, sprint.id, "2020-01-05", "2020-01-11");
  await createModuleLink(api, admin.token, shipping.id, { url: "https://example.invalid/reference" });
  return { ...w, next, issue };
}
export async function seedPersonalNavigation(api: Api, info: TestInfo) {
  const w = await personalWorkspace(api, info);
  const { admin, web } = w;
  const hot = await createProjectView(api, admin.token, web.id, { name: "Hot", filters: { priority: ["urgent"] } });
  await createIssue(api, admin.token, web.id, { name: "Crash", priority: "urgent" });
  await createIssue(api, admin.token, web.id, { name: "Typo", priority: "low" });
  return { ...w, hot };
}

export function namedRef(rows: unknown, name: string): string {
  const row = (rows as { name: string; ref: string }[]).find((item) => item.name === name);
  if (!row?.ref) throw new Error("No visible match");
  return row.ref;
}
