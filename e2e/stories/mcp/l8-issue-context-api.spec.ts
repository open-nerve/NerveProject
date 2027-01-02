import { seedIssueContext } from "../../fixtures/assert/mcp-issue-context";
import { expectIssueContext } from "../../fixtures/assert/mcp-reads";
import { bearer, createPAT } from "../../fixtures/auth";
import { commentPage } from "../../fixtures/comments";
import { withConnection } from "../../fixtures/connections";
import { readAccess, readClient, type Arguments } from "../../fixtures/mcp-reads";
import { expect, test } from "../../fixtures/test";

test("L8 (API): the original PAT detail keeps its oldest-first comment pages", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const fixture = await seedIssueContext(world.api, db, info);
      const { member, workspace, key, issue } = fixture;
      const pat = await createPAT(world.api, member.token);
      const detail = await world.api.GET("/api/v0/workspaces/{slug}/issues/{identifier}", {
        params: { path: { slug: workspace.slug, identifier: key } },
        headers: bearer(pat.token),
      });
      expect(detail.data?.id).toBe(issue.id);
      const ids: string[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < 3; i++) {
        const page = await commentPage(world.api, pat.token, issue.id, cursor, 2);
        expect(page.data).toHaveLength(2);
        ids.push(...page.data.map((row) => row.id));
        cursor = page.next_cursor ?? undefined;
        expect(!!cursor).toBe(i < 2);
      }
      await expectIssueContext(db, fixture, ids.toReversed(), "api");
    },
    { real: true }
  );
});

test("L8 (API, MCP): delegated details start with the newest pair and advance without gaps", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const fixture = await seedIssueContext(world.api, db, info);
      const { member, workspace, key, web, comments } = fixture;
      const token = await readAccess(world, member.tokens, workspace.id, [web.id]);
      for (const legacy of [false, true]) {
        const client = await readClient(world, token, legacy);
        const ids: string[] = [];
        let args: Arguments = { issue: key };
        for (let i = 0; i < 3; i++) {
          const a = await client.call("get_issue", args);
          expect(a.status).toBe("ok");
          expect(a.data.key).toBe(key);
          expect(typeof a.data.revision).toBe("string");
          const page = a.data.comments as Arguments[];
          expect(page).toHaveLength(2);
          if (i === 0) expect(page[0]!.at === page[1]!.at).toBe(true);
          for (const row of page) {
            const match = comments.find((c) => c.text === row.text);
            if (!match) throw new Error("Unrecognized comment");
            ids.push(match.id);
            expect(row.author === "Aster" && typeof row.at === "string" && typeof row.ref === "string").toBe(true);
          }
          expect(a.next?.tool).toBe(i < 2 ? "get_issue" : undefined);
          if (a.next) args = a.next.arguments;
        }
        await expectIssueContext(db, fixture, ids, "mcp");
      }
    },
    { real: true }
  );
});
