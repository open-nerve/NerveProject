import { expectConnectionVersion } from "../../fixtures/assert/mcp-clients";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { dailyRead, fullRead, expectConnectionScope } from "../../fixtures/assert/mcp-reads";
import { named } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { readAccess, readClient } from "../../fixtures/mcp-reads";
import { expect, test } from "../../fixtures/test";

test("L5 (API): compare effective tools in the signed-in account", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, workspace, web, ops } = await membershipWorld(world.api, info);
      await readAccess(world, admin.tokens, workspace.id, [web.id], { name: "Web readings" });
      await readAccess(world, admin.tokens, workspace.id, [ops.id], { name: "Ops daily", keep: true, daily: true });
      const rows = await expectConnectionVersion(world, admin.token, [
        { name: "Web readings", version: 1 },
        { name: "Ops daily", version: 1 },
      ]);
      for (const [i, project, expected] of [
        [0, web.id, fullRead],
        [1, ops.id, dailyRead],
      ] as const) {
        const row = rows[i]!;
        expect(row.effective?.projects.map((p) => p.id)).toEqual([project]);
        expect(row.tools.map((t) => t.name).toSorted()).toEqual(expected);
        expect(row.tools.every((t) => t.description.length > 0)).toBe(true);
        expect(row.tools.find((t) => t.name === "find_people")?.actions.includes("existing_member")).toBe(i === 0);
      }
      await expectConnectionScope(db, admin.id, workspace.id, web.id, ops.id);
    },
    { real: true }
  );
});

test("L5 (API, MCP): both protocol editions agree and cannot reuse another connection's catalogue", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, workspace, web, ops } = await membershipWorld(world.api, info);
      await named(world.api, admin.token, { display_name: "Casey" });
      const first = await readAccess(world, admin.tokens, workspace.id, [web.id], { name: "Web readings" });
      const second = await readAccess(world, admin.tokens, workspace.id, [ops.id], {
        name: "Ops daily",
        keep: true,
        daily: true,
      });
      const rows = await expectConnectionVersion(world, admin.token, [
        { name: "Web readings", version: 1 },
        { name: "Ops daily", version: 1 },
      ]);
      for (const legacy of [false, true]) {
        let previous: unknown;
        for (const [i, token, key, names] of [
          [0, first, "WEB", fullRead],
          [1, second, "OPS", dailyRead],
        ] as const) {
          const client = await readClient(world, token, legacy);
          const cards = await client.tools();
          expect(cards.map((c) => c.name).toSorted()).toEqual(names);
          expect(cards.map(({ name, description }) => ({ name, description }))).toEqual(
            rows[i]!.tools.map(({ name, description }) => ({ name, description }))
          );
          const { data, status } = await client.call("get_context", {});
          expect(status).toBe("ok");
          expect(data.alias).toBe("Casey");
          expect(data.timezone).toBeTruthy();
          expect(data.tools).toEqual(cards.map((c) => c.name));
          expect(data.workspace).toBe(workspace.name);
          expect(data.slug).toBe(workspace.slug);
          expect(data.today).toMatch(/^\d{4}-\d\d-\d\d$/);
          expect(data.project_count).toBe(1);
          const [target] = data.projects as { project: string; timezone: string; ref: string }[];
          expect(target?.project).toBe(key);
          expect(target?.timezone).toBeTruthy();
          const byRef = await client.call("get_context", { project: target?.ref });
          expect(byRef.data.timezone).toBe(target?.timezone);
          if (i === 0) previous = target?.ref;
          else {
            expect(JSON.stringify(cards)).not.toMatch(/existing_member|add_to_project|project_lead|get_project/);
            await client.rejected("get_project", { project: "WEB" });
            const denied = await client.call("get_context", { project: previous });
            expect(denied.code).toBe("not_found");
            expect(denied.next).toBeUndefined();
          }
        }
      }
      await expectConnectionScope(db, admin.id, workspace.id, web.id, ops.id);
    },
    { real: true }
  );
});
