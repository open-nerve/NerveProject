import { expectEligibleCandidates } from "../../fixtures/assert/mcp-reads";
import { bearer, createPAT } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { directoryWorld } from "../../fixtures/mcp-directory";
import { readAccess, readClient, type Arguments } from "../../fixtures/mcp-reads";
import { listStates } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";

test("L6 (API): the original token sees the two completion states and active roles", async ({ db }, info) => {
  await withConnection(
    db,
    async ({ api }) => {
      const w = await directoryWorld(api, info);
      const { admin, member, web, guest } = w;
      const { token } = await createPAT(api, admin.token);
      const params = { path: { project_id: web.id } };
      const headers = bearer(token);
      const { data } = await api.GET("/api/v0/projects/{project_id}/members", { params, headers });
      expect(
        data?.data
          .filter((m) => m.role === 20 || m.role === 15)
          .map((m) => m.member_id)
          .toSorted()
      ).toEqual([admin.id, member.id].toSorted());
      expect(data?.data.filter((m) => m.role === 5).map((m) => m.member_id)).toEqual([guest.id]);
      expect(
        (await listStates(api, token, web.id))
          .filter((s) => s.group === "completed")
          .map((s) => s.name)
          .toSorted()
      ).toEqual(["Done", "Shipped"]);
      const labels = await api.GET("/api/v0/projects/{project_id}/labels", { params, headers });
      expect(labels.data?.data.map((l) => l.name)).toEqual(["Review"]);
      await expectEligibleCandidates(db, w);
    },
    { real: true }
  );
});

test("L6 (API, MCP): scoped dictionaries and purpose-bound names across both editions", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const w = await directoryWorld(world.api, info);
      const { admin, workspace, web, guest } = w;
      const adminAccess = await readAccess(world, admin.tokens, workspace.id, [web.id]);
      // Distinct users must never share a browser-bound consent session.
      const visitor = connectionClient(world.baseURL);
      const guestAccess = await readAccess(visitor, guest.tokens, workspace.id, [web.id]);
      for (const legacy of [false, true]) {
        const { call, rejected } = await readClient(world, adminAccess, legacy);
        const project = "WEB";
        const states = await call("get_project", { project, include: "states" });
        expect(
          (states.data.states as Arguments[])
            .filter((s) => s.group === "completed")
            .map((s) => s.name)
            .toSorted()
        ).toEqual(["Done", "Shipped"]);
        expect(states.summary).not.toContain("Elsewhere");
        const labels = await call("get_project", { project, include: "labels" });
        expect((labels.data.labels as Arguments[]).map((l) => l.name)).toEqual(["Review"]);
        const result = await call("find_people", { project, purpose: "assign", query: "小林" });
        expect(result.code).toBe("ambiguous_person");
        expect(result.next).toBeUndefined();
        expect(result.summary).toContain("林晓");
        expect(result.summary).toContain("林雨");
        expect(JSON.stringify(result)).not.toMatch(/@|avatar|访客|离开/);
        const choices = result.data.candidates as {
          name: string;
          role: string;
          ref: string;
          next: { tool: string; arguments: Arguments };
        }[];
        expect(choices.map((c) => c.role).toSorted()).toEqual(["admin", "member"]);
        const choice = choices[0]!;
        const one = await call(choice.next.tool, choice.next.arguments);
        expect(one.data.total).toBe(1);
        expect(one.summary).toContain(choice.name);
        expect((await call("find_people", { project, purpose: "mention", query: choice.ref })).code).toBe("not_found");
        expect((await call("find_people", { project, purpose: "existing_member", query: "小林" })).data.total).toBe(3);
        await rejected("find_people", { project, purpose: "add_to_project", query: "小林" });
        const self = await readClient(visitor, guestAccess, legacy);
        expect((await self.call("find_people", { project, purpose: "assign", query: "me" })).code).toBe("not_found");
        expect((await self.call("find_people", { project, purpose: "mention", query: "me" })).data.total).toBe(1);
      }
      await expectEligibleCandidates(db, w);
    },
    { real: true }
  );
});
