import type { ConsentChoice } from "@nerve/api-client";
import { expect } from "@playwright/test";
import type { AuthTokens } from "./auth";
import { readClient, type ReadWorld } from "./mcp-reads";

// Use the production resource and a separate, explicit decision per user.
// The controlled client requests only registered rights in this deployment.
export async function writeAccess(
  world: ReadWorld,
  user: AuthTokens,
  workspace: string,
  projects: string[],
  password: string,
  options: { omit?: string[]; name?: string; keep?: boolean; all?: boolean; daily?: boolean } = {}
) {
  const token = user.access_token;
  const handle = await world.open("nerve.delegate");
  const view = await world.present(token, handle);
  const w = view.targets.find((t) => t.id === workspace)!;
  const allowed = new Set([
    ...w.projects.filter((p) => options.all || projects.includes(p.id)).flatMap((p) => p.rights),
    ...(options.all ? w.rights : []),
  ]);
  const rights = view.rights.filter(
    (r) => allowed.has(r.key) && !options.omit?.includes(r.key) && (!options.daily || r.daily)
  );
  const choice: ConsentChoice = {
    name: options.name ?? "Operations",
    workspace_id: workspace,
    projects: options.all ? [] : projects,
    all_projects: !!options.all,
    rights: rights.map((r) => r.key),
    keep_existing: !!options.keep,
    snapshot: view.snapshot,
    future_read: false,
    persistent: false,
  };
  const interaction = { handle, decision_token: view.decision_token, choice };
  let proof: string | undefined;
  if (rights.some((r) => r.elevated)) {
    const verified = await world.management(token, "consents/verify", { ...interaction, password });
    expect(verified.status).toBe(200);
    proof = ((await verified.json()) as { proof: string }).proof;
  }
  const decision = await world.management(token, "consents/decision", { ...interaction, allow: true, proof });
  expect(decision.status).toBe(200);
  return world.redeem(((await decision.json()) as { redirect: string }).redirect, false);
}
export function writeClient(world: ReadWorld, token: string, legacy = false) {
  return readClient(world, token, legacy, true);
}
