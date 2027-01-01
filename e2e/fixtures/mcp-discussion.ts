import type { TestInfo } from "@playwright/test";
import { membershipWorld } from "./assert/mcp-membership";
import { createIssueReaction } from "./comments";
import { createIssue } from "./issues";
import { startLinkPage } from "./link-page";
import type { ReadWorld } from "./mcp-reads";

export async function discussionSample(world: ReadWorld, info: TestInfo) {
  const { admin, member, workspace, web } = await membershipWorld(world.api, info);
  const issue = await createIssue(world.api, admin.token, web.id, { name: "Review the handover" });
  await createIssueReaction(world.api, admin.token, issue.id);
  const page = await startLinkPage();
  page.release();
  return { issue, member, admin, workspace, web, slug: workspace.slug, page };
}
