import { expect, type TestInfo } from "@playwright/test";
import { addProjectMembers, changeRole, createLabel, inviteAndAccept, projectMemberWrites, type Api } from "./api";
import { membershipWorld } from "./assert/mcp-membership";
import { named } from "./auth";
import { person } from "./people";
import { createState } from "./states";

export async function directoryWorld(api: Api, info: TestInfo) {
  const world = await membershipWorld(api, info);
  const { admin, member, workspace, web, ops } = world;
  const guest = await person(api, info, "guest");
  const former = await person(api, info, "former");
  for (const newcomer of [guest, former]) await inviteAndAccept(api, admin.token, workspace.slug, newcomer, 15);
  const [, gone] = await addProjectMembers(api, admin.token, web.id, [
    { member_id: guest.id, role: 5 },
    { member_id: former.id, role: 15 },
  ]);
  await addProjectMembers(api, admin.token, ops.id, [{ member_id: former.id, role: 15 }]);
  expect((await projectMemberWrites(api, web.id).remove(admin.token, gone!.id)).status).toBe(204);
  // Workspace administrators cannot be added directly as a guest. Promote
  // the existing project guest only after establishing the project role.
  await changeRole(api, admin.token, workspace.slug, guest.id, 20);
  for (const [user, first] of [
    [admin, "林晓"],
    [member, "林雨"],
    [guest, "访客"],
    [former, "离开"],
  ] as const) {
    await named(api, user.token, { display_name: "小林", first_name: first, last_name: "" });
  }
  await createState(api, admin.token, web.id, { name: "Shipped", color: "#46A758", group: "completed" });
  await createState(api, admin.token, ops.id, { name: "Elsewhere", color: "#46A758", group: "completed" });
  await createLabel(api, admin.token, web.id, { name: "Review", color: "#46A758" });
  return { ...world, guest, former };
}
