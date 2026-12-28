/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { setTimeout as sleep } from "node:timers/promises";

import { expect, type Locator, type Page } from "@playwright/test";

import { accept, type Api, createApi, createProject, createWorkspace, invite } from "../../fixtures/api";
import { imageHTML } from "../../fixtures/assert/storage";
import { type AuthTokens, bearer, emailFor, password, signInContext } from "../../fixtures/auth";
import { watchPage } from "../../fixtures/browser";
import { composeTest as test, createAccount } from "../../fixtures/compose";
import { createIssue } from "../../fixtures/issues";
import { editorImages } from "../../fixtures/locators/editor";
import { descriptionEditor } from "../../fixtures/locators/issue-detail";
import { type Asset, completeFile, filePixel, prepareFile, sendFile } from "../../fixtures/storage";
import { onboard } from "../../fixtures/whole-app-world";

// Pages full of images under the limits nerve ships with, on README's example compose: the default stories' nerve lets
// more transfers through (fixtures/server.ts), so a page that its own images push over a limit shows only here. What the
// server admits is held by server/internal/bootstrap's asset_transfer_limits_test.go; this holds what a person sees.
// Through playwright.release-compose.config.ts, as the other compose tests.

/** The workspace's members, each with an avatar, and the images of one description. */
const count = 25;

/** Sends what nerve's limits turn away again, once the wait it answers with is over, as a client is to. */
async function withinLimits<T extends { response: Response }>(send: () => Promise<T>): Promise<T> {
  const answer = await send();
  if (answer.response.status !== 429) return answer;
  await sleep(1_000 * Number(answer.response.headers.get("retry-after")));
  return withinLimits(send);
}

async function signIn(api: Api, email: string): Promise<AuthTokens> {
  const { data, error } = await withinLimits(() => api.POST("/api/v0/auth/login", { body: { email, password } }));
  if (!data) throw new Error(`the sign-in of ${email}: ${JSON.stringify(error)}`);
  return data;
}

/** An image that the account of token uploaded for purpose, in scope. */
async function uploadImage(api: Api, token: string, purpose: Asset["purpose"], scope: Asset["scope"], name: string) {
  const file = { purpose, scope, name, size: filePixel.length, content_type: "image/png" };
  const { asset, upload } = await prepareFile(api, token, file);
  const sent = await withinLimits(async () => ({ response: await sendFile(upload, filePixel) }));
  expect(sent.response.status, `the upload of ${name}`).toBe(204);
  return completeFile(api, token, asset.id);
}

/** Opens path and waits until images are count images, each of its own file and decoded, with nothing turned away. */
async function expectImagesShown(page: Page, path: string, images: Locator) {
  const turnedAway: string[] = [];
  page.on("response", (response) => {
    if ([429, 503].includes(response.status()))
      turnedAway.push(`${response.status()} ${new URL(response.url()).pathname}`);
  });
  await page.goto(path);
  const seen = async () => ({
    decoded: await images.evaluateAll((all) => {
      const shown = all.filter(
        (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
      );
      return new Set(shown.map((image) => (image as HTMLImageElement).currentSrc)).size;
    }),
    turnedAway,
  });
  await expect
    .poll(seen, { message: `the images of ${path}`, timeout: 20_000 })
    .toEqual({ decoded: count, turnedAway: [] });
  await expect(images).toHaveCount(count);
}

test("compose with pages full of images (release): under the limits nerve ships with, every member's avatar and every image of a description shows", async ({
  installed,
  page,
}, info) => {
  // It takes 32 s on a development machine: under 20 s of work, most of it docker compose's, and waits for the limits.
  // One ten times slower works for 200 s, by when the limits have nothing left to wait for, and may take 20 s to show
  // each page (expectImagesShown): 240 s, and a quarter more.
  info.setTimeout(300_000);
  const { baseURL } = installed;
  const api = createApi(baseURL);
  const slug = "pictures";

  const { tokens, issue, project } =
    await test.step("A workspace of 25 members, each with an avatar, and a work item whose description has 25 images", async () => {
      const tokens = await signIn(api, installed.email);
      const owner = tokens.access_token;
      await onboard(api, owner);
      await createWorkspace(api, owner, { name: "Pictures", slug });
      const project = await createProject(api, owner, slug, { name: "Web", identifier: "WEB" });
      const issue = await createIssue(api, owner, project.id, { name: "Pictures" });
      const withAvatar = async (token: string, name: string) => {
        const avatar = await uploadImage(api, token, "USER_AVATAR", { kind: "user" }, name);
        const { response } = await api.PATCH("/api/v0/me", {
          headers: bearer(token),
          body: { avatar_asset_id: avatar.id },
        });
        expect(response.status, name).toBe(200);
      };
      const images: string[] = [];
      const addImage = async () => {
        const scope = { kind: "issue", id: issue.id } as const;
        const name = `image-${images.length + 1}.png`;
        images.push((await uploadImage(api, owner, "ISSUE_DESCRIPTION", scope, name)).id);
      };
      await withAvatar(owner, "owner.png");
      await addImage();
      // Ten sign-ins may come at once and one more every two seconds, twenty uploads and one more every second: a
      // member at a time, with all that is his and one image, both limits refill meanwhile, and least is waited for.
      for (let n = 1; n < count; n++) {
        const email = emailFor(info, `member-${n}`);
        await createAccount(installed.project, email);
        const { access_token } = await signIn(api, email);
        const [invitation] = await invite(api, owner, slug, [{ email, role: 15 }]);
        await accept(api, access_token, invitation!);
        await withAvatar(access_token, `${email}.png`);
        await addImage();
      }
      const { response } = await api.PATCH("/api/v0/issues/{issue_id}", {
        params: { path: { issue_id: issue.id } },
        headers: bearer(owner),
        body: { description_html: imageHTML(...images) },
      });
      expect(response.status, "the description of 25 images").toBe(200);
      return { tokens, issue, project };
    });

  await signInContext(page.context(), baseURL, tokens);
  const watch = await watchPage(page);

  await test.step("The members' page shows 25 avatars", async () => {
    // each in the link to its member's profile
    const avatars = page.locator(`main a[href*="/${slug}/profile/"] img`);
    await expectImagesShown(page, `${baseURL}/${slug}/settings/members`, avatars);
  });

  await test.step("The work item shows the 25 images of its description", async () => {
    const path = `${baseURL}/${slug}/browse/${project.identifier}-${issue.sequence_id}`;
    await expectImagesShown(page, path, editorImages(descriptionEditor(page, issue.id)));
  });

  expect(watch.apiFailures).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
});
