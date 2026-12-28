/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type Locator, type Page } from "@playwright/test";

import { addressIs } from "../../fixtures/addresses";
import { createProject, createWorkspace } from "../../fixtures/api";
import { expectStoredFiles } from "../../fixtures/assert/storage";
import { bearer, login, password } from "../../fixtures/auth";
import { submitSignIn } from "../../fixtures/auth-pages";
import { watchPage } from "../../fixtures/browser";
import {
  chooseAttachment,
  downloadedExactly,
  pasteInto,
  pngFile,
  textFile,
  type ContentFile,
} from "../../fixtures/content-files-page";
import { deploymentTest as test, loggedConfiguration } from "../../fixtures/deployment";
import { modalDialog } from "../../fixtures/dialogs";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { createIssue } from "../../fixtures/issues";
import { editorImages } from "../../fixtures/locators/editor";
import {
  commentOf,
  descriptionEditor,
  descriptionOf,
  issueTitle,
  newCommentEditor,
} from "../../fixtures/locators/issue-detail";
import { workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { expectDecoded, redPixel } from "../../fixtures/profile-images-page";
import { answerTo, bodiesSentTo } from "../../fixtures/requests";
import { filePixel, readFile } from "../../fixtures/storage";
import { toast } from "../../fixtures/toasts";

const imageIDs = (html: string) => [...html.matchAll(/src="([0-9a-f-]{36})"/g)].map((match) => match[1]!);

/** The image dialog's chooser takes the file and the dialog shows it decoded before anything is sent. */
async function selectImage(page: Page, file: ContentFile) {
  await page
    .getByLabel("Choose or replace image", { exact: true })
    .setInputFiles({ name: file.name, mimeType: file.type, buffer: file.bytes });
  await expectDecoded(page.getByAltText("Selected image preview", { exact: true }));
}

test("F18 (page): a default production deployment keeps every kind of file through a restart", async ({
  deployment,
  page,
}, info) => {
  info.setTimeout(240_000);
  const { db, email } = deployment;
  let { api, nerve } = deployment.current;
  const baseURL = nerve.baseURL;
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

  const { token, workspace, project, issue, watch } =
    await test.step("Hosts come from the owner endpoints as the first account; the browser makes every file", async () => {
      const tokens = await login(api, email);
      const token = tokens.access_token;
      expect(
        (await api.PATCH("/api/v0/me/profile", { headers: bearer(token), body: { is_onboarded: true } })).response
          .status
      ).toBe(200);
      const workspace = await createWorkspace(api, token, { name: "Deployed", slug: "deployed" });
      const project = await createProject(api, token, workspace.slug, {
        name: "Deployed",
        identifier: "DEPL",
        network: 0,
      });
      const issue = await createIssue(api, token, project.id, { name: "Deployed files" });
      const watch = await watchPage(page);
      await page.goto(baseURL);
      expect(await submitSignIn(page, email, password)).toBe(200);
      await expect(page).not.toHaveURL(addressIs(`${baseURL}/`));
      return { token, workspace, project, issue, watch };
    });
  // The person moves on once a page has finished loading: a navigation never cuts off the last page's reads.
  const visit = async (address: string) => {
    await page.waitForLoadState("networkidle");
    await page.goto(address);
  };

  const avatar = pngFile("avatar.png", filePixel);
  const avatarControl = () => page.getByRole("button", { name: "Change avatar", exact: true }).locator("img");
  await test.step("Avatar", async () => {
    await visit(`${baseURL}/settings/profile/general`);
    await page.getByRole("button", { name: "Change avatar", exact: true }).click();
    await expect(modalDialog(page)).toHaveAccessibleName("Change avatar");
    await selectImage(page, avatar);
    const me = await answerTo(page, "PATCH", "/api/v0/me", () =>
      page.getByRole("button", { name: "Upload and save", exact: true }).click()
    );
    expect(me.status()).toBe(200);
    await expect(modalDialog(page)).toHaveCount(0);
    await expectDecoded(avatarControl());
  });

  const logo = pngFile("logo.png", redPixel);
  const switcherIcon = () => workspaceMenuButton(page).locator("img");
  await test.step("Workspace icon", async () => {
    await visit(`${baseURL}/${workspace.slug}/settings`);
    await page.getByRole("button", { name: "Upload workspace icon", exact: true }).first().click();
    await selectImage(page, logo);
    const iconSaved = await answerTo(page, "PATCH", `/api/v0/workspaces/${workspace.slug}`, () =>
      page.getByRole("button", { name: "Upload and save", exact: true }).click()
    );
    expect(iconSaved.status()).toBe(200);
    await expect(modalDialog(page)).toHaveCount(0);
    await expectDecoded(switcherIcon());
  });

  const cover = await test.step("Project cover: a preset first, then an upload", async () => {
    const projectPath = `/api/v0/projects/${project.id}`;
    await visit(`${baseURL}/${workspace.slug}/settings/projects/${project.id}`);
    await page.getByRole("button", { name: "Change cover", exact: true }).click();
    await page.getByRole("button", { name: "Cover 29", exact: true }).click();
    const preset = await answerTo(page, "PATCH", projectPath, () =>
      page.getByRole("button", { name: "Update project", exact: true }).click()
    );
    expect(await preset.json()).toMatchObject({ cover_builtin_id: "cover-29", cover_image_asset_id: null });
    const cover = pngFile("cover.png", filePixel);
    await page.getByRole("button", { name: "Change cover", exact: true }).click();
    await page.getByRole("button", { name: "Upload image", exact: true }).click();
    await selectImage(page, cover);
    await page.getByRole("button", { name: "Upload and save", exact: true }).click();
    await expect(modalDialog(page)).toHaveCount(0);
    const uploadedCover = await answerTo(page, "PATCH", projectPath, () =>
      page.getByRole("button", { name: "Update project", exact: true }).click()
    );
    expect(uploadedCover.status()).toBe(200);
    expect(await uploadedCover.json()).toMatchObject({
      cover_builtin_id: null,
      cover_image_asset_id: expect.any(String),
    });
    return cover;
  });

  const issuePage = `${baseURL}/${workspace.slug}/browse/DEPL-${issue.sequence_id}`;
  const report = textFile("report.txt", "bytes of a file attached on a default deployment");
  const attachments = (count: number) => page.getByRole("button", { name: `Attachments ${count}`, exact: true });
  const widget = page.getByRole("button", { name: /^Attachments \d+$/ }).locator("xpath=../following-sibling::*[1]");
  await test.step("Attachment, downloaded by the browser", async () => {
    await visit(issuePage);
    await expect(issueTitle(page)).toHaveValue(issue.name);
  });
  const description = descriptionOf(page, issue.id);
  const download = (where: Locator, file: ContentFile) =>
    downloadedExactly(page, where.getByRole("button", { name: `Download ${file.name}`, exact: true }), file);
  await test.step("The attachments and the comments' files are below the description", async () => {
    // Whose editor mounts late and moves them (M6-M8-13): each is expanded once it shows, and confirmed expanded.
    await expandBelowDescription(description, attachments(0));
    await chooseAttachment(page, widget, report);
    await expect(toast(page, "File uploaded.")).toBeVisible();
    await expect(attachments(1)).toBeVisible();
    await download(widget, report);
  });

  const picture = pngFile("pasted.png", redPixel);
  const editor = descriptionEditor(page, issue.id);
  await test.step("A pasted image in the description", async () => {
    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    const saves = (await bodiesSentTo(page, "PATCH", `/api/v0/issues/${issue.id}`)) as { description_html?: string }[];
    expect(await pasteInto(editor, {}, [picture])).toBe(true);
    await expectDecoded(editorImages(editor));
    await expect
      .poll(() => saves.map((body) => imageIDs(body.description_html ?? "").length), { timeout: 20_000 })
      .toContain(1);
  });

  const note = textFile("comment-note.txt", "bytes of a comment's file on a default deployment");
  const commentFiles = await test.step("A comment with a file", async () => {
    const commentEditor = newCommentEditor(page, issue.id);
    const composer = page.getByRole("region", { name: "Files for this comment", exact: true });
    await commentEditor.click();
    await page.keyboard.insertText("A comment with a file");
    await chooseAttachment(page, composer, note);
    await expect(composer.getByText(note.name, { exact: true })).toBeVisible();
    const commented = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/api/v0/issues/${issue.id}/comments`
    );
    await page.getByRole("button", { name: "Comment", exact: true }).click();
    expect((await commented).status()).toBe(201);
    const comment = (await (await commented).json()) as { id: string };
    const commentFiles = commentOf(page, comment.id);
    await expandBelowDescription(description, commentFiles.getByRole("button", { name: "Attachments", exact: true }));
    await download(commentFiles, note);
    return commentFiles;
  });

  const { files, stored, before } = await test.step("What the server holds for each", async () => {
    // The bound row, the object under the exclusive root, an authorized read.
    const [user] = await db.query<{ avatar: string }>("SELECT avatar_asset_id AS avatar FROM users WHERE email=$1", [
      email,
    ]);
    const [space] = await db.query<{ logo: string }>("SELECT logo_asset_id AS logo FROM workspaces WHERE id=$1", [
      workspace.id,
    ]);
    const [projected] = await db.query<{ cover: string }>(
      "SELECT cover_image_asset_id AS cover FROM projects WHERE id=$1",
      [project.id]
    );
    const [described_] = await db.query<{ html: string }>("SELECT description_html AS html FROM issues WHERE id=$1", [
      issue.id,
    ]);
    const files = new Map<string, ContentFile>([
      [user!.avatar, avatar],
      [space!.logo, logo],
      [projected!.cover, cover],
      [imageIDs(described_!.html)[0]!, picture],
    ]);
    for (const row of await db.query<{ id: string; name: string }>(
      "SELECT id, attributes->>'name' AS name FROM file_assets WHERE issue_id=$1 AND entity_type IN ('ISSUE_ATTACHMENT','COMMENT_ATTACHMENT')",
      [issue.id]
    ))
      files.set(row.id, row.name === report.name ? report : note);
    expect(files.size).toBe(6);
    const root = deployment.variables.NERVE_FILES__LOCAL__ROOT!;
    const bytes = new Map([...files].map(([id, file]) => [id, file.bytes] as const));
    const stored = async () => {
      const rows = await expectStoredFiles(db, root, bytes);
      await Promise.all(rows.map(async (row) => expect(await readFile(api, token, row.id)).toEqual(bytes.get(row.id))));
      return rows;
    };
    const before = await stored();
    return { files, stored, before };
  });

  await test.step("The process restarts on the same address, database, key and storage root, while no page of it is open", async () => {
    // The browser's session continues.
    await visit("about:blank");
    ({ api, nerve } = await deployment.restart());
    expect(nerve.baseURL).toBe(baseURL);
    expect(await stored()).toEqual(before);
    await visit(`${baseURL}/settings/profile/general`);
    await expectDecoded(avatarControl());
    await visit(`${baseURL}/${workspace.slug}/projects`);
    await expectDecoded(switcherIcon());
    await visit(`${baseURL}/${workspace.slug}/settings/projects/${project.id}`);
    await expectDecoded(page.locator(`img[src*="/static/local/"]`).first());
    await visit(issuePage);
    await expectDecoded(editorImages(editor));
    await expandBelowDescription(description, attachments(1));
    await download(widget, report);
    await expandBelowDescription(description, commentFiles.getByRole("button", { name: "Attachments", exact: true }));
    await download(commentFiles, note);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.cspViolations).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.apiFailures).toEqual([]);
    await info.attach("deployment", {
      body: JSON.stringify({
        variables: Object.keys(deployment.variables),
        fixture: ["NERVE_DATABASE__URL", "NERVE_SERVER__ADDR", "NERVE_SERVER__ADDR_FILE"],
        files: before.map(({ id, key, sha }) => ({ id, key, sha, name: files.get(id)!.name })),
        apiRequests: watch.apiRequests.length,
      }),
      contentType: "application/json",
    });
  });
});
