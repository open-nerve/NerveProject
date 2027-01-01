import { expectDiscussionState } from "../../fixtures/assert/mcp-operations";
import { createPAT, password } from "../../fixtures/auth";
import { commentPage, createIssueComment, createIssueReaction } from "../../fixtures/comments";
import { withConnection } from "../../fixtures/connections";
import { issueSubscribed } from "../../fixtures/issues";
import { createIssueLink, issueLinkCreated, listIssueLinks } from "../../fixtures/links";
import { discussionSample } from "../../fixtures/mcp-discussion";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L12 (API): a member's personal token records one comment, watch, reaction and preview", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { api } = world;
      const sample = await discussionSample(world, info);
      try {
        const { member, issue, page } = sample;
        const { token } = await createPAT(api, member.token);
        expect(await issueSubscribed(api, token, issue.id)).toEqual({ status: 204 });
        const note = await createIssueComment(api, token, issue.id, "<p>Reviewed</p>");
        expect((await commentPage(api, token, issue.id)).data.map((c) => c.id)).toEqual([note.id]);
        await createIssueReaction(api, token, issue.id);
        expect((await issueLinkCreated(api, token, issue.id, { url: "  " })).status).toBe(422);
        const link = await createIssueLink(api, token, issue.id, { url: page.url });
        expect((await listIssueLinks(api, token, issue.id)).map((l) => l.id)).toEqual([link.id]);
        await expectDiscussionState(db, sample);
      } finally {
        await sample.page.close();
      }
    },
    { real: true }
  );
});

test("L12 (API, MCP): both protocols preserve one native effect per request key", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await discussionSample(world, info);
      try {
        const { member, admin, workspace, web, page } = sample;
        const token = await writeAccess(world, member.tokens, workspace.id, [web.id], password);
        const client = await writeClient(world, token);
        const retry = await writeClient(world, token, true);
        const issue = "WEB-1";
        await client.rejected("discuss_issue", {
          action: "add",
          issue,
          text: "Reviewed",
          author_id: admin.id,
          request_key: "note",
        });
        for (const [tool, args] of [
          ["watch_or_react", { action: "subscribe", issue, request_key: "watch" }],
          ["discuss_issue", { action: "add", issue, text: "Reviewed", request_key: "note" }],
          ["watch_or_react", { action: "react", issue, reaction: "128077", request_key: "react" }],
          ["manage_web_links", { action: "add", parent: issue, url: page.url, request_key: "link" }],
        ] as const) {
          const created = await client.call(tool, args);
          expect(created.status).toBe("ok");
          expect(created.written).toBe(true);
          expect(created.data.committed_steps).toBe(1);
          if (tool !== "watch_or_react") {
            const effect = (created.data.effects as { resource_ref?: string }[])[0]!;
            expect(typeof effect.resource_ref).toBe("string");
          }
          const replay = await retry.call(tool, args);
          expect(replay.status).toBe("ok");
          expect(replay.written).toBe(false);
          expect(replay.data.replayed).toBe(true);
        }
        await expectDiscussionState(db, sample);
      } finally {
        await sample.page.close();
      }
    },
    { real: true }
  );
});
