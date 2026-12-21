import { expect } from "@playwright/test";

import { createApi, createProject, createWorkspace } from "../../fixtures/api";
import { expectInstalled } from "../../fixtures/assert/deployment";
import { login } from "../../fixtures/auth";
import { composeTest as test } from "../../fixtures/compose";
import { createIssue, issueRead } from "../../fixtures/issues";
import { fileContent, issueAttachmentIds, storedFile } from "../../fixtures/storage";

// README's backup and restore of the example compose, run as written (M8 P7b spec §2.10, R14; re-121 I5, re-122 重要 1):
// an installation (fixtures/compose.ts, as K14's) gets a work item and an attachment; README's compose-backup block
// backs the database and the files up into backup/, the files through --volumes-from with no volume named; the project
// goes with its volumes, so that whatever is read later comes from the backup; a new project gets the backup by the
// block's restore lines, db alone first, and starts with webhook deliveries off; the data reads back; turned on and
// then stopped and started as README's install step 8 says, it reads back again. No story number: K14 and K15 are
// elsewhere. It runs through playwright.release-compose.config.ts only: locally at checkpoints and on a Linux runner
// in release-build.yml's runtime (check runs, with the image that job builds) and runtime-release (the upload path,
// with the release's image) (M8 P7c spec §2.12).

const slug = "backed-up";
const name = "Backed up";
const notes = Buffer.from("notes attached before the backup");

/** The work item of issueId and its attachments' bytes, as the installation's account reads them at baseURL. */
async function readBack(baseURL: string, email: string, issueId: string) {
  const api = createApi(baseURL);
  const token = (await login(api, email)).access_token;
  const read = await issueRead(api, token, issueId);
  const ids = await issueAttachmentIds(api, token, issueId);
  const attachments = await Promise.all(
    ids.map(async (id) => {
      const content = await fileContent(api, token, id);
      const response = await fetch(content.url, { credentials: "omit", signal: AbortSignal.timeout(15_000) });
      return { id, status: response.status, bytes: Buffer.from(await response.arrayBuffer()).toString() };
    })
  );
  return { status: read.status, name: "issue" in read ? read.issue.name : undefined, attachments };
}

const readyz = async (baseURL: string) => (await fetch(`${baseURL}/readyz`)).status;

test("compose backup and restore (release): following README, the example compose's database and files are backed up, the project removed, and restored into a new project that starts with deliveries off", async ({
  installed,
  restore,
}) => {
  // 1: a workspace, a project, a work item and its attachment, read back as they are
  const api = createApi(installed.baseURL);
  const token = (await login(api, installed.email)).access_token;
  await createWorkspace(api, token, { name, slug });
  const project = await createProject(api, token, slug, { name, identifier: "BACK" });
  const issue = await createIssue(api, token, project.id, { name: "Backup checklist" });
  const scope = { kind: "issue", id: issue.id } as const;
  const attachment = await storedFile(api, token, "ISSUE_ATTACHMENT", scope, notes, "text/plain", "notes.txt");
  const [object] = await installed.db.query<{ key: string }>(
    "SELECT storage_metadata->'final'->>'key' AS key FROM file_assets WHERE id = $1",
    [attachment.id]
  );
  const before = await readBack(installed.baseURL, installed.email, issue.id);
  expect(before, "the work item and its attachment on the installation").toEqual({
    status: 200,
    name: "Backup checklist",
    attachments: [{ id: attachment.id, status: 200, bytes: notes.toString() }],
  });

  // 2: README's backup lines; the files' archive holds the attachment's object, so it is no empty volume's
  const backup = await installed.backUp();
  expect(backup.members, "backup/nerve-files.tar's members: the attachment's object").toContain(
    `./objects/${object?.key}/data`
  );

  // 3: the project and its volumes gone
  await installed.remove();

  // 4: README's restore lines in a new project, db alone first, and nerve with deliveries off
  const restored = await restore(backup);
  expect(await readyz(restored.baseURL), "the restored nerve's /readyz").toBe(200);
  expect(restored.configuration, "the restored nerve's configuration, as it logged it").toMatchObject({
    webhook: { delivery_enabled: false },
  });

  // 5: the work item and the attachment's bytes read back with the account's password, from the backup alone
  expect(await readBack(restored.baseURL, installed.email, issue.id), "read back from the restored project").toEqual(
    before
  );
  await expectInstalled(restored.db, { email: installed.email, slug, name, locale: installed.locale });

  // 6: README's line taken out again, deliveries on; then stopped and started as README's install step 8 says
  expect(await restored.deliveriesOn(), "the configuration nerve logged without README's line").toMatchObject({
    webhook: { delivery_enabled: true },
  });
  expect(await readyz(restored.baseURL), "/readyz with deliveries on").toBe(200);
  await restored.restart();
  expect(await readBack(restored.baseURL, installed.email, issue.id), "read back after stop and up").toEqual(before);
});
