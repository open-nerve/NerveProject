import type { TestInfo } from "@playwright/test";
import { addProjectMembers, createProject, createWorkspace, inviteAndAccept, slugFor, type Api } from "./api";
import { createIssue, createIssueRelations, type Issue } from "./issues";
import { person } from "./people";
import { stateIds } from "./states";

export function localDay(time: string, zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(time));
}

export async function workWorld(api: Api, info: TestInfo) {
  const owner = await person(api, info, "owner");
  const viewer = await person(api, info, "worker");
  const slug = slugFor(info);
  const workspace = await createWorkspace(api, owner.token, { name: "Planning", slug });
  await inviteAndAccept(api, owner.token, slug, viewer, 15);
  const project = async (identifier: string, timezone: string) => {
    const created = await createProject(api, owner.token, slug, { name: identifier, identifier, timezone });
    await addProjectMembers(api, owner.token, created.id, [{ member_id: viewer.id, role: 15 }]);
    return created;
  };
  const web = await project("WEB", "Pacific/Kiritimati"),
    ops = await project("OPS", "Pacific/Pago_Pago");
  const hidden = await createProject(api, owner.token, slug, { name: "Internal", identifier: "INT", network: 0 });
  const open: Issue[] = [];
  const now = Date.now();
  for (let i = 0; i < 13; i++) {
    const p = i % 2 === 0 ? web : ops;
    const period = Math.floor(i / 2) % 4;
    const target =
      period === 3 ? undefined : localDay(new Date(now + (period - 1) * 86400000).toISOString(), p.timezone);
    open.push(
      await createIssue(api, owner.token, p.id, {
        name: "Review task " + i,
        assignee_ids: [viewer.id],
        target_date: target,
      })
    );
    if (i === 4) await createIssue(api, owner.token, hidden.id, { name: "Review task hidden" });
  }
  const done = await createIssue(api, owner.token, web.id, {
    name: "Already complete",
    assignee_ids: [viewer.id],
    state_id: (await stateIds(api, owner.token, web.id)).Done,
  });
  await createIssue(api, owner.token, ops.id, { name: "Waiting for owner" });
  await createIssue(api, owner.token, ops.id, { name: "For someone else", assignee_ids: [owner.id] });
  await createIssueRelations(api, owner.token, open[0]!.id, { relation_type: "blocking", issue_ids: [open[2]!.id] });
  return { owner, viewer, workspace, slug, web, ops, hidden, open, done };
}
