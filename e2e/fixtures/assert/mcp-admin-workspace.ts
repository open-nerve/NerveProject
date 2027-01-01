import { observe } from "../mcp-proof";
import type { TestInfo } from "@playwright/test";
import { slugFor } from "../api";
import type { Database } from "../db";
import { expectWorkspaceCreated } from "./workspace";

export function workspaceIntent(info: TestInfo) {
  return { name: "New studio", slug: slugFor(info, "studio"), organization_size: "11-50" } as const;
}

// Compare the exact native defaults, account, workspace row and single admin
// membership. A second creation or a guessed organization size fails this check.
export function expectWorkspaceLifecycle(db: Database, email: string, info: TestInfo) {
  observe(24);
  return expectWorkspaceCreated(db, email, { ...workspaceIntent(info), timezone: "UTC" });
}
