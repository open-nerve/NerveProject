import type { Page, TestInfo } from "@playwright/test";

import { addProjectMembers, inviteAndAccept, type Api } from "../../fixtures/api";
import { bearer, login, password } from "../../fixtures/auth";
import { signInPath, submitSignIn } from "../../fixtures/auth-pages";
import { onboard } from "../../fixtures/cycle-progress-pages";
import { fileWorld } from "../../fixtures/file-world";
import { createIssue } from "../../fixtures/issues";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { expectDecoded } from "../../fixtures/profile-images-page";
import { answerTo, holdAnswer, readsSettled, recordApi } from "../../fixtures/requests";
import { s3Test } from "../../fixtures/s3-world";
import { filePixel, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

// A page's images are authorized by its owners' reads: the account, the workspaces, a project, a workspace's members.
// Such a read made again for an image, or by something else, neither takes down an image that shows nor, when it
// fails, the page around it.

const busy = {
  status: 503,
  contentType: "application/problem+json",
  body: JSON.stringify({ type: "about:blank", title: "Service Unavailable", status: 503, code: "server_busy" }),
};

const storedImage = 'img[src^="/static/local/"]';

async function giveAvatar(api: Api, token: string, uploadStatus: 200 | 204 = 204): Promise<void> {
  const scope = { kind: "user" } as const;
  const avatar = await storedFile(api, token, "USER_AVATAR", scope, filePixel, "image/png", "avatar.png", uploadStatus);
  const saved = await api.PATCH("/api/v0/me", { headers: bearer(token), body: { avatar_asset_id: avatar.id } });
  expect(saved.response.status).toBe(200);
}

/** Answers page's reads of path from now on that nerve is busy; gives how many there were. */
async function refuseReads(page: Page, path: string): Promise<() => number> {
  let refused = 0;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      refused++;
      await route.fulfill(busy);
    }
  );
  return () => refused;
}

/** A project's list with one work item, assigned to its two members, both with an avatar; the first one's page. */
async function avatarList(
  { api, signedInPage }: { api: Api; signedInPage: (tokens: Awaited<ReturnType<typeof login>>) => Promise<Page> },
  info: TestInfo
) {
  const world = await fileWorld(api, info);
  const { owner, other, workspace, project } = world;
  await onboard(api, owner.token, other.token);
  await inviteAndAccept(api, owner.token, workspace.slug, other, 15);
  await addProjectMembers(api, owner.token, project.id, [{ member_id: other.id, role: 15 }]);
  await giveAvatar(api, owner.token);
  await giveAvatar(api, other.token);
  const issue = await createIssue(api, owner.token, project.id, {
    name: "Work with avatars",
    assignee_ids: [owner.id, other.id],
  });
  const page = await signedInPage(await login(api, owner.email));
  await page.goto(`/${workspace.slug}/projects/${project.id}/issues`);
  const row = issueRow(page, issue.id);
  await expect(row.locator(storedImage)).toHaveCount(2);
  // SWR joins a mount's read to one of the last two seconds: past them, a mount that reads is seen to.
  await page.waitForTimeout(2_500);
  return { ...world, page, row };
}

test("F5 (page): opening a work item with avatars reads the account no more, and nerve being busy leaves the page", async ({
  api,
  signedInPage,
}, info) => {
  const { page, row } = await avatarList({ api, signedInPage }, info);
  const accountReads = await refuseReads(page, "/api/v0/me");
  const recorded = recordApi(page);

  await row.click();
  const title = issueTitle(page);
  await expect(title).toHaveValue("Work with avatars");
  await readsSettled(recorded);

  expect(accountReads()).toBe(0);
  await expect(title).toBeVisible();
  await expect(row.locator(storedImage)).toHaveCount(2);
});

test("F5 (page): avatars stay while a mention reads the members again, and after nerve fails that read", async ({
  api,
  signedInPage,
}, info) => {
  const { page, row, workspace } = await avatarList({ api, signedInPage }, info);
  await row.click();
  const comment = page.getByRole("form", { name: "Add comment", exact: true }).locator(".ProseMirror");
  await expect(comment).toBeVisible();
  await page.waitForTimeout(2_500);
  const members = `/api/v0/workspaces/${workspace.slug}/members`;
  let reading = false;
  const release = await holdAnswer(page, "GET", members, 1, () => {
    reading = true;
  });

  await comment.click();
  await page.keyboard.type("@");
  await expect.poll(() => reading, { message: "the mention reads the members" }).toBe(true);
  await expect(row.locator(storedImage)).toHaveCount(2);
  await release();
  await expect(page.locator('[id^="mention-item-"]').first()).toBeVisible();
  await expect(row.locator(storedImage)).toHaveCount(2);

  // what is typed on is looked for among those read; the next mention reads them again
  const refused = await refuseReads(page, members);
  const recorded = recordApi(page);
  await page.keyboard.type("f");
  await expect(comment).toHaveText("@f");
  await readsSettled(recorded);
  expect(refused(), "reads of the members for what is typed on").toBe(0);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(page.locator('[id^="mention-item-"]')).toHaveCount(0);
  await page.keyboard.type("@");
  await expect.poll(refused, { message: "nerve fails the next read of the members" }).toBeGreaterThan(0);
  await readsSettled(recorded);
  await expect(row.locator(storedImage)).toHaveCount(2);
});

test("F5 (page): images whose addresses run out while nerve is busy leave the page and its unsaved input", async ({
  api,
  signedInPage,
}, info) => {
  info.setTimeout(90_000);
  const { owner, workspace, project } = await fileWorld(api, info);
  await onboard(api, owner.token);
  await giveAvatar(api, owner.token);
  const stored = (purpose: "WORKSPACE_LOGO" | "PROJECT_COVER", scope: { kind: "workspace" | "project"; id: string }) =>
    storedFile(api, owner.token, purpose, scope, filePixel, "image/png", "image.png");
  const logo = await stored("WORKSPACE_LOGO", { kind: "workspace", id: workspace.id });
  const cover = await stored("PROJECT_COVER", { kind: "project", id: project.id });
  const branded = await api.PATCH("/api/v0/workspaces/{slug}", {
    params: { path: { slug: workspace.slug } },
    headers: bearer(owner.token),
    body: { logo_asset_id: logo.id },
  });
  expect(branded.response.status).toBe(200);
  const covered = await api.PATCH("/api/v0/projects/{project_id}", {
    params: { path: { project_id: project.id } },
    headers: bearer(owner.token),
    body: { cover_image_asset_id: cover.id },
  });
  expect(covered.response.status).toBe(200);

  const page = await signedInPage(await login(api, owner.email));
  const owners = ["/api/v0/me", "/api/v0/workspaces", `/api/v0/projects/${project.id}`];
  const refused = new Set<string>();
  // Until the addresses run out nerve answers, but for when they do; from then on it is busy.
  const runOut = Date.now() + 20_000;
  await page.route(
    (url) => owners.includes(url.pathname),
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (Date.now() >= runOut) {
        refused.add(new URL(route.request().url()).pathname);
        return route.fulfill(busy);
      }
      const response = await route.fetch();
      const body = (await response.text()).replaceAll(
        /("[a-z_]+_url_expires_at":)"[^"]+"/g,
        `$1"${new Date(runOut).toISOString()}"`
      );
      await route.fulfill({ response, body });
    }
  );
  await page.goto(`/${workspace.slug}/settings/projects/${project.id}`);
  const name = page.locator("#project-name");
  await expect(name).toHaveValue(project.name);
  // the reader's avatar, the workspace's logo and the project's cover
  await expect(page.locator(storedImage)).toHaveCount(3);
  await name.fill("Not saved yet");

  await expect.poll(() => [...refused].toSorted(), { timeout: 40_000 }).toEqual(owners.toSorted());
  await expect(page.locator(storedImage)).toHaveCount(0);
  await expect(name).toHaveValue("Not saved yet");
});

s3Test(
  "F5 (page): on S3 storage, which signs a new address for the same avatar in each answer, the avatar shown is not loaded again",
  async ({ page, s3World: { api, nerve } }, info) => {
    const { owner } = await fileWorld(api, info);
    await onboard(api, owner.token);
    await giveAvatar(api, owner.token, 200);
    await page.goto(`${nerve.baseURL}${signInPath("/settings/profile/general")}`);
    expect(await submitSignIn(page, owner.email, password)).toBe(200);
    const avatar = page.getByRole("button", { name: "Change avatar", exact: true }).locator("img");
    await expectDecoded(avatar);
    const address = await avatar.getAttribute("src");
    const loads: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "image") loads.push(request.url());
    });
    // an address signed in the same second is the same
    await page.waitForTimeout(1_500);

    const recorded = recordApi(page);
    await page.locator("#first_name").fill("Ada");
    const saved = await answerTo(page, "PATCH", "/api/v0/me", () =>
      page.getByRole("button", { name: "Save changes", exact: true }).click()
    );
    expect(((await saved.json()) as { avatar_url: string }).avatar_url).not.toBe(address);
    await expect(page.getByText("Ada", { exact: true }).first()).toBeVisible();
    await readsSettled(recorded);
    expect(await avatar.getAttribute("src")).toBe(address);
    expect(loads).toEqual([]);
  }
);
