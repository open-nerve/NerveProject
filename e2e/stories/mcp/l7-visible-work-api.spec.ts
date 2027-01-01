import { expectVisibleIssueSet } from "../../fixtures/assert/mcp-reads";
import { createPAT } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { createIssue, listWorkspaceIssues } from "../../fixtures/issues";
import { readAccess, readClient, type Arguments } from "../../fixtures/mcp-reads";
import { localDay, workWorld } from "../../fixtures/mcp-work";
import { expect, test } from "../../fixtures/test";

test("L7 (API): paginate the open work assigned to the token owner", async ({ db }, info) => {
  await withConnection(
    db,
    async ({ api }) => {
      const w = await workWorld(api, info);
      const { token } = await createPAT(api, w.viewer.token);
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await listWorkspaceIssues(api, token, w.slug, {
          assignee_id: ["me"],
          state_group: ["backlog", "unstarted", "started"],
          limit: 5,
          cursor,
        });
        expect(page.total).toBe(w.open.length);
        seen.push(...page.data!.map((i) => i.name));
        cursor = page.next_cursor ?? undefined;
        expect(seen.length).toBeLessThanOrEqual(w.open.length);
      } while (cursor);
      await expectVisibleIssueSet(db, w, seen);
    },
    { real: true }
  );
});

test("L7 (API, MCP): read scoped pages, verify the local calendars and an explicit blocker", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const w = await workWorld(world.api, info);
      const token = await readAccess(world, w.viewer.tokens, w.workspace.id, [w.web.id, w.ops.id]);
      const limited = await readAccess(world, w.viewer.tokens, w.workspace.id, [w.web.id], {
        name: "Partial",
        keep: true,
      });
      const other = await readClient(world, limited);
      const filters = { assignee: "me", open: true };
      for (const legacy of [false, true]) {
        const { call, rejected } = await readClient(world, token, legacy);
        const seen: string[] = [];
        let args: Arguments = { filters, limit: 5 };
        let page = 0;
        for (;;) {
          const answer = await call("find_issues", args);
          expect(answer.status).toBe("ok");
          expect(answer.data.total).toBe(w.open.length);
          expect(answer.data.order_by).toBe("-created_at");
          expect(answer.data.as_of).toBeTruthy();
          const items = answer.data.items as { key: string; name: string; ref: string }[];
          expect(items.length).toBeGreaterThan(0);
          seen.push(...items.map((i) => i.name));
          expect(seen.length).toBeLessThanOrEqual(w.open.length);
          page++;
          if (!answer.data.cursor) break;
          expect(answer.next).toEqual({ tool: "find_issues", arguments: { cursor: answer.data.cursor } });
          args = answer.next!.arguments;
          if (page === 1) {
            await createIssue(world.api, w.owner.token, w.hidden.id, { name: "Review task unseen" });
            await other.rejected("find_issues", args);
            await rejected("find_issues", { ...args, filters });
          }
        }
        expect(page).toBeGreaterThanOrEqual(3);
        await expectVisibleIssueSet(db, w, seen);
        const search = await call("find_issues", { query: "Review task", limit: 3 });
        expect(search.data.total).toBeUndefined();
        expect(search.data.cursor).toBeUndefined();
        expect(search.truncated).toBe(true);
        expect(search.next).toBeUndefined();
        expect(JSON.stringify(search)).not.toMatch(/INT-|hidden|unseen/);
        const scoped = await call("find_issues", { project: "WEB", filters });
        expect(scoped.data.total).toBe(7);
        const invalid = await call("find_issues", { filters: { cycle: "none" } });
        expect(invalid.code).toBe("unsupported_filter");
        const brief = await call("get_brief", { focus: "mine" });
        expect(brief.data.total).toBe(w.open.length);
        const projects = brief.data.projects as Arguments[];
        expect(projects.length).toBe(2);
        let overdue = 0;
        for (const p of [w.web, w.ops]) {
          const row = projects.find((d) => d.project === p.identifier)!;
          const today = localDay(String(brief.data.as_of), p.timezone);
          const items = w.open.filter((i) => i.project_id === p.id);
          const keys = new Set(items.map((i) => p.identifier + "-" + i.sequence_id));
          const late = items.filter((i) => i.target_date && i.target_date < today).length;
          overdue += late;
          expect(row).toMatchObject({
            timezone: p.timezone,
            today,
            total: items.length,
            overdue: late,
            due_today: items.filter((i) => i.target_date === today).length,
            later: items.filter((i) => i.target_date && i.target_date > today).length,
            no_due: items.filter((i) => !i.target_date).length,
          });
          const evidence = row.keys as string[];
          expect(evidence.length).toBeGreaterThan(0);
          expect(evidence.every((k) => keys.has(k))).toBe(true);
        }
        expect((await call("get_brief", { focus: "overdue" })).data.total).toBe(overdue);
        expect((await call("get_brief", { focus: "blocked" })).data.total).toBe(1);
      }
      await expectVisibleIssueSet(db, w, w.open.map((i) => i.name).toReversed());
    },
    { real: true }
  );
});
