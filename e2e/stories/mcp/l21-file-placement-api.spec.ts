import { expectDraftFilePlacement, expectFilePlacement, handoffFile } from "../../fixtures/assert/mcp-personal";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { withConnection } from "../../fixtures/connections";
import { createPAT } from "../../fixtures/auth";
import { createDraft, createIssue } from "../../fixtures/issues";
import { duplicateFile, fileDeleted, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

for (const s3 of [false, true]) {
  test(`L21 (API): upload exact bytes, verify attachment and delete [${s3 ? "s3" : "local"}]`, async ({ db }, info) => {
    await withConnection(
      db,
      async (world) => {
        const { admin, web, workspace } = await membershipWorld(world.api, info);
        const issue = await createIssue(world.api, admin.token, web.id, { name: "Review upload" });
        const destination = await createIssue(world.api, admin.token, web.id, { name: "Copied upload" });
        const { token } = await createPAT(world.api, admin.token);
        await expectFilePlacement(db, world, token, issue.id, "empty");
        const file = await storedFile(
          world.api,
          token,
          "ISSUE_ATTACHMENT",
          { kind: "issue", id: issue.id },
          handoffFile.buffer,
          handoffFile.mimeType,
          handoffFile.name,
          s3 ? 200 : 204
        );
        await expectFilePlacement(db, world, token, issue.id, "bound");
        await expectFilePlacement(db, world, token, destination.id, "empty");
        const copy = await duplicateFile(world.api, token, file.id, {
          purpose: "ISSUE_ATTACHMENT",
          scope: { kind: "issue", id: destination.id },
        });
        expect(copy.id === file.id).toBe(false);
        const draft = await createDraft(world.api, token, workspace.slug, {
          project_id: web.id,
          payload: { name: "Private review" },
        });
        await expectDraftFilePlacement(db, world, token, draft.id, admin.id, "empty");
        const another = await duplicateFile(world.api, token, file.id, {
          purpose: "DRAFT_ISSUE_ATTACHMENT",
          scope: { kind: "draft", id: draft.id },
        });
        expect(new Set([copy.id, another.id, file.id]).size).toBe(3);
        await expectDraftFilePlacement(db, world, token, draft.id, admin.id, "bound");
        await expectFilePlacement(db, world, token, issue.id, "bound");
        await expectFilePlacement(db, world, token, destination.id, "bound");
        expect((await fileDeleted(world.api, token, file.id)).status).toBe(204);
        await expectFilePlacement(db, world, token, issue.id, "deleted");
        await expectDraftFilePlacement(db, world, token, draft.id, admin.id, "bound");
        await expectFilePlacement(db, world, token, destination.id, "bound");
      },
      { real: true, s3 }
    );
  });
}
