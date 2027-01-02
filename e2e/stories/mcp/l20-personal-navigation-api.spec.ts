import { changeProjectPreferences, changeWorkspacePreferences } from "../../fixtures/api";
import { expectPersonalNavigation } from "../../fixtures/assert/mcp-personal";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { changeCyclePreferences } from "../../fixtures/cycles";
import { createFavorite } from "../../fixtures/favorites";
import { listIssues } from "../../fixtures/issues";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { namedRef, seedPersonalNavigation } from "../../fixtures/mcp-planning";
import { changeModulePreferences } from "../../fixtures/modules";
import { recordVisit } from "../../fixtures/recent-visits";
import { expect, test } from "../../fixtures/test";
import { displayDefaults, savedQuery } from "../../fixtures/views";

test("L20 (API): use the persisted filter and keep four layouts separate", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { api } = world;
      const f = await seedPersonalNavigation(api, info);
      const { admin, workspace, web, hot, sprint, shipping } = f;
      const { token } = await createPAT(api, admin.token);
      const result = await listIssues(api, token, web.id, savedQuery(hot));
      const project = { entity_type: "project" as const, entity_id: web.id };
      await createFavorite(api, token, workspace.slug, project);
      await recordVisit(api, token, project);
      await changeWorkspacePreferences(api, token, workspace.slug, { navigation_control_preference: "TABBED" });
      const settings = { display_filters: { ...displayDefaults.display_filters, layout: "spreadsheet" as const } };
      await changeProjectPreferences(api, token, web.id, settings);
      await changeCyclePreferences(api, token, sprint.id, settings);
      await changeModulePreferences(api, token, shipping.id, settings);
      await expectPersonalNavigation(
        db,
        f,
        (result.data ?? []).map((row) => row.name)
      );
    },
    { real: true }
  );
});

test("L20 (API, MCP): list without logging a visit, then explicitly record one and patch my layouts", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedPersonalNavigation(world.api, info);
      const { admin, workspace } = f;
      const token = await writeAccess(world, admin.tokens, workspace.id, [], password, { all: true });
      const client = await writeClient(world, token);
      const run = async (tool: string, args: Record<string, unknown>) => {
        const result = await client.call(tool, args);
        expect(result.status).toBe("ok");
        return result.data;
      };
      const views = await run("use_view", { action: "list", project: "WEB" });
      const result = await run("use_view", { action: "run", view: namedRef(views.items, "Hot") });
      const project = await run("get_project", { project: "WEB", include: "settings" });
      const cycles = await run("plan_overview", { project: "WEB", kind: "cycle" });
      const modules = await run("plan_overview", { project: "WEB", kind: "module" });
      expect((await run("organize_shortcuts", { action: "recent" })).total).toBe(0);
      for (const action of ["add", "record"]) {
        await run("organize_shortcuts", { action, target: project.ref, request_key: "mine-" + action });
      }
      for (const [kind, target] of [
        ["workspace", "workspace"],
        ["project", "WEB"],
        ["cycle", namedRef(cycles.items, "Sprint")],
        ["module", namedRef(modules.items, "Shipping")],
      ] as const) {
        const { revision } = await run("display_preferences", { action: "get", target });
        const changes =
          kind === "workspace"
            ? { navigation_control_preference: "TABBED" }
            : { display_filters: { layout: "spreadsheet" } };
        await run("display_preferences", { action: "update", target, revision, changes, request_key: "mine-" + kind });
      }
      await expectPersonalNavigation(
        db,
        f,
        (result.items as { name: string }[]).map((row) => row.name)
      );
    },
    { real: true }
  );
});
