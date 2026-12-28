/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F18's API version; f18-default-deployment.spec.ts is its page version. Both read every kind of file of a default
// production deployment, before and after a restart, with expectStoredFiles (M8 P6 spec §2.8, R7). Like the page
// version it runs through playwright.m5-demo.config.ts only, locally: the default stories and CI leave it out.
import { expect } from "@playwright/test";

import { createProject, createWorkspace } from "../../fixtures/api";
import { expectStoredFiles, imageHTML } from "../../fixtures/assert/storage";
import { bearer, createPAT, login } from "../../fixtures/auth";
import { createIssueComment } from "../../fixtures/comments";
import { deploymentTest as test, loggedConfiguration } from "../../fixtures/deployment";
import { createIssue, updateIssue } from "../../fixtures/issues";
import { redPixel } from "../../fixtures/profile-images-page";
import { type Asset, filePixel, readFile, storedFile } from "../../fixtures/storage";

test("F18 (API): a default production deployment keeps every kind of file a personal access token makes through a restart", async ({
  deployment,
}, info) => {
  // A restart waits for nerve to stop and to be ready again.
  info.setTimeout(120_000);
  const { db, email } = deployment;
  let { api } = deployment.current;
  const baseURL = deployment.current.nerve.baseURL;
  await test.step("Production, the base configuration's files and limits: only the deployment's own variables differ", async () => {
    expect(loggedConfiguration(deployment.current.log)).toMatchObject({
      env: "prod",
      auth: { signup_enabled: false },
      database: { auto_migrate: false },
      clock: { offset: 0 },
      files: {
        driver: "local",
        upload_rate: { per_minute: 60, burst: 20 },
        read_rate: { per_minute: 1200, burst: 200 },
        size_limit: 5242880,
      },
    });
  });

  const { pat, workspace, project, issue } =
    await test.step("The first account signs in once and makes a personal access token", async () => {
      // The token makes every host and every file.
      const pat = (await createPAT(api, (await login(api, email)).access_token)).token;
      const workspace = await createWorkspace(api, pat, { name: "Deployed", slug: "deployed" });
      const project = await createProject(api, pat, workspace.slug, {
        name: "Deployed",
        identifier: "DEPL",
        network: 0,
      });
      const issue = await createIssue(api, pat, project.id, { name: "Deployed files" });
      return { pat, workspace, project, issue };
    });
  // Each file is prepared, sent and confirmed, then read back, as storedFile does it.
  const files = new Map<string, Uint8Array>();
  const upload = async (
    purpose: Asset["purpose"],
    scope: Asset["scope"],
    name: string,
    type: string,
    bytes: Buffer
  ) => {
    const asset = await storedFile(api, pat, purpose, scope, bytes, type, name);
    files.set(asset.id, bytes);
    return asset.id;
  };

  await test.step("Avatar", async () => {
    const avatar = await upload("USER_AVATAR", { kind: "user" }, "avatar.png", "image/png", filePixel);
    const me = await api.PATCH("/api/v0/me", { headers: bearer(pat), body: { avatar_asset_id: avatar } });
    expect(me.response.status, JSON.stringify(me.error)).toBe(200);
  });

  await test.step("Workspace icon", async () => {
    const logo = await upload(
      "WORKSPACE_LOGO",
      { kind: "workspace", id: workspace.id },
      "logo.png",
      "image/png",
      redPixel
    );
    const iconSaved = await api.PATCH("/api/v0/workspaces/{slug}", {
      params: { path: { slug: workspace.slug } },
      headers: bearer(pat),
      body: { logo_asset_id: logo },
    });
    expect(iconSaved.response.status, JSON.stringify(iconSaved.error)).toBe(200);
  });

  await test.step("Project cover", async () => {
    const cover = await upload(
      "PROJECT_COVER",
      { kind: "project", id: project.id },
      "cover.png",
      "image/png",
      filePixel
    );
    const coverSaved = await api.PATCH("/api/v0/projects/{project_id}", {
      params: { path: { project_id: project.id } },
      headers: bearer(pat),
      body: { cover_image_asset_id: cover },
    });
    expect(coverSaved.response.status, JSON.stringify(coverSaved.error)).toBe(200);
  });

  await test.step("An image in the description", async () => {
    const picture = await upload(
      "ISSUE_DESCRIPTION",
      { kind: "issue", id: issue.id },
      "pasted.png",
      "image/png",
      redPixel
    );
    await updateIssue(api, pat, issue.id, { description_html: imageHTML(picture) });
  });

  await test.step("Attachment, bound by its confirmation", async () => {
    const report = Buffer.from("bytes of a file attached on a default deployment");
    await upload("ISSUE_ATTACHMENT", { kind: "issue", id: issue.id }, "report.txt", "text/plain", report);
  });

  await test.step("A comment with a file, prepared before the comment and bound by it", async () => {
    const note = Buffer.from("bytes of a comment's file on a default deployment");
    const noted = await upload(
      "COMMENT_ATTACHMENT",
      { kind: "new_comment", id: issue.id },
      "comment-note.txt",
      "text/plain",
      note
    );
    await createIssueComment(api, pat, issue.id, "<p>A comment with a file</p>", [noted]);
    expect(files.size).toBe(6);
  });

  const root = deployment.variables.NERVE_FILES__LOCAL__ROOT!;
  const stored = async () => {
    const rows = await expectStoredFiles(db, root, files);
    await Promise.all(rows.map(async (row) => expect(await readFile(api, pat, row.id)).toEqual(files.get(row.id))));
    return rows;
  };
  const before = await test.step("What the server holds for each", async () => {
    // The bound row, the object under the exclusive root, an authorized read.

    return stored();
  });

  await test.step("The process restarts on the same address, database, key and storage root; the token goes on working", async () => {
    ({ api } = await deployment.restart());
    expect(deployment.current.nerve.baseURL).toBe(baseURL);
    expect(await stored()).toEqual(before);
  });
});
