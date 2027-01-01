import { expectIssueEditAndNote } from "../../fixtures/assert/mcp-operations";
import { editSample } from "../../fixtures/assert/mcp-workflow";
import { createPAT, password } from "../../fixtures/auth";
import { createIssueComment } from "../../fixtures/comments";
import { withConnection } from "../../fixtures/connections";
import { issueUpdated, updateIssue } from "../../fixtures/issues";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L11 (API): one multi-field patch and one note create only the intended changes", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { api } = world;
      const s = await editSample(api, info);
      const { token } = await createPAT(api, s.member.token);
      expect((await issueUpdated(api, token, s.issue.id, { name: " ", priority: "high" })).status).toBe(422);
      await expectIssueEditAndNote(db, s, "refused");
      const result = await updateIssue(api, token, s.issue.id, { name: "Release", priority: "high" });
      expect(result).toMatchObject({ name: "Release", priority: "high" });
      await createIssueComment(api, token, s.issue.id, "<p>Ready</p>");
      await expectIssueEditAndNote(db, s, "edited");
    },
    { real: true }
  );
});

test("L11 (API, MCP): require comment permission before patching and post an explicit note on an unchanged issue", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const s = await editSample(world.api, info);
      const { member, workspace, web } = s;
      const scoped = await writeAccess(world, member.tokens, workspace.id, [web.id], password, {
        omit: ["D.add"],
        name: "Patch only",
      });
      const limited = await writeClient(world, scoped);
      const args = {
        issue: "WEB-1",
        changes: { title: "Release", priority: "high" },
        comment: "Ready",
        request_key: "edit",
      };
      await limited.rejected("update_issue", args);
      await expectIssueEditAndNote(db, s, "refused");
      const access = await writeAccess(world, member.tokens, workspace.id, [web.id], password, { keep: true });
      const client = await writeClient(world, access);
      const result = await client.call("update_issue", args);
      expect(result.status).toBe("ok");
      expect(result.written).toBe(true);
      expect(result.data.committed_steps).toBe(2);
      expect(result.data.effects).toMatchObject([
        { step: 1, action: "W.update" },
        { step: 2, action: "D.add" },
      ]);
      const retry = await writeClient(world, access, true);
      expect((await retry.call("update_issue", args)).written).toBe(false);
      await expectIssueEditAndNote(db, s, "edited");
      const note = await retry.call("update_issue", { ...args, request_key: "followup", comment: "Confirmed" });
      expect(note.status).toBe("ok");
      expect(note.data.effects).toMatchObject([
        { step: 1, status: "unchanged" },
        { step: 2, status: "ok" },
      ]);
      await expectIssueEditAndNote(db, s, "followup");
    },
    { real: true }
  );
});
