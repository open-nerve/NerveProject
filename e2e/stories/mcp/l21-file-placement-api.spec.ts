import { expectFilePlacement, handoffFile } from "../../fixtures/assert/mcp-personal";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { withConnection } from "../../fixtures/connections";
import { createPAT } from "../../fixtures/auth";
import { createIssue } from "../../fixtures/issues";
import { fileDeleted, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

for (const s3 of [false, true]) {
  test(`L21 (API): upload exact bytes, verify attachment and delete [${s3 ? "s3" : "local"}]`, async ({ db }, info) => {
    await withConnection(
      db,
      async (world) => {
        const { admin, web } = await membershipWorld(world.api, info);
        const issue = await createIssue(world.api, admin.token, web.id, { name: "Review upload" });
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
        expect((await fileDeleted(world.api, token, file.id)).status).toBe(204);
        await expectFilePlacement(db, world, token, issue.id, "deleted");
      },
      { real: true, s3 }
    );
  });
}
