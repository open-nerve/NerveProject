import { addProjectMembers, inviteAndAccept, createProject, projectMemberWrites } from "../../fixtures/api";
import { expectTargetEpoch } from "../../fixtures/assert/connections";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { bearer, createPAT } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

test("L4 (API): a role change narrows access and the old grant cannot follow a rejoined member", async ({
  db,
}, info) => {
  await withConnection(db, async ({ api, approve, access, open, present, management, redeem }) => {
    const world = await membershipWorld(api, info);
    const { admin, member, workspace, web, ops } = world;
    const prior = await createProject(api, admin.token, workspace.slug, { name: "Prior", identifier: "PRIOR" });
    const grant = await approve(member.tokens, workspace.id, [web.id, ops.id]);
    await expectTargetEpoch(db, world, await access(grant), "issued");
    const pat = await createPAT(api, member.token);
    expect((await access(pat.token)).status).toBe(401);

    // A second connection explicitly permits future projects, read-only.
    // A pre-existing project joined later still needs its own decision.
    const handle = await open();
    const view = await present(member.tokens.access_token, handle);
    const decision = await management(member.tokens.access_token, "consents/decision", {
      handle,
      allow: true,
      decision_token: view.decision_token,
      choice: {
        workspace_id: workspace.id,
        name: "All projects",
        projects: [],
        rights: ["C.context", "R.issue", "W.update"],
        all_projects: true,
        future_read: true,
        persistent: true,
        snapshot: view.snapshot,
        keep_existing: true,
      },
    });
    expect(decision.status).toBe(200);
    const broad = await redeem(((await decision.json()) as { redirect: string }).redirect);
    await addProjectMembers(api, admin.token, prior.id, [{ member_id: member.id, role: 15 }]);

    // Leaving rolls back after the workspace write if it would orphan another project.
    const solo = await createProject(api, member.token, workspace.slug, { name: "Solo", identifier: "SOLO" });
    const future = await access(broad);
    expect(future.status).toBe(200);
    expect(future.projects.toSorted()).toEqual([web.id, ops.id, solo.id].toSorted());
    expect(future.writable).toEqual([web.id]);
    expect(future.ownOnly).toEqual([ops.id]);
    const reader = await newAccount(api, info, "reader");
    await inviteAndAccept(api, admin.token, workspace.slug, reader, 15);
    await addProjectMembers(api, member.token, solo.id, [{ member_id: reader.id, role: 15 }]);
    const refused = await api.POST("/api/v0/workspaces/{slug}/leave", {
      params: { path: { slug: workspace.slug } },
      headers: bearer(member.token),
    });
    expect([refused.response.status, refused.error?.code]).toEqual([409, "project.sole_admin"]);
    await expectTargetEpoch(db, world, await access(grant), "issued");

    const webWrites = projectMemberWrites(api, web.id);
    expect((await projectMemberWrites(api, ops.id).change(admin.token, ops.membership, 15)).status).toBe(200);
    await expectTargetEpoch(db, world, await access(grant), "promoted");
    expect((await webWrites.change(admin.token, web.membership, 5)).status).toBe(200);
    await expectTargetEpoch(db, world, await access(grant), "demoted");
    expect((await webWrites.remove(admin.token, web.membership)).status).toBe(204);
    await expectTargetEpoch(db, world, await access(grant), "removed");
    expect((await webWrites.add(admin.token, [{ member_id: member.id, role: 15 }])).status).toBe(201);
    await expectTargetEpoch(db, world, await access(grant), "rejoined");

    const narrowed = await access(broad);
    expect(narrowed.projects.toSorted()).toEqual([ops.id, solo.id].toSorted());
    expect(narrowed.writable).toEqual([]);
    expect(narrowed.ownOnly).toEqual([ops.id]);
    const fresh = await approve(member.tokens, workspace.id, [web.id], { keep: true, name: "Rejoined" });
    expect((await access(fresh)).writable).toEqual([web.id]);
    await expectTargetEpoch(db, world, await access(grant), "rejoined");

    const join = await api.POST("/api/v0/projects/{project_id}/join", {
      params: { path: { project_id: solo.id } },
      headers: bearer(admin.token),
    });
    expect(join.response.status).toBe(200);
    const left = await api.POST("/api/v0/workspaces/{slug}/leave", {
      params: { path: { slug: workspace.slug } },
      headers: bearer(member.token),
    });
    expect(left.response.status).toBe(204);
    expect((await access(grant)).status).toBe(401);
    await inviteAndAccept(api, admin.token, workspace.slug, member, 15);
    await addProjectMembers(api, admin.token, web.id, [{ member_id: member.id, role: 15 }]);
    for (const previous of [grant, broad, fresh]) expect((await access(previous)).status).toBe(401);
  });
});
