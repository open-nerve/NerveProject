/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  archiveProject,
  changeProject,
  createLabel,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
} from "./api";
import { accountId, bearer, createPAT, emailFor, register, type AuthTokens } from "./auth";
import { createCycle } from "./cycles";
import { tourTaken } from "./home-pages";
import { submitIntakeIssue } from "./intake";
import { createDraft, createIssue, issueArchived, updateIssue } from "./issues";
import { createModule } from "./modules";
import { notificationsSent } from "./notifications";
import { registerOnboarded } from "./settings-pages";
import { stateIds } from "./states";
import { createProjectView, createWorkspaceView } from "./views";
import { createWebhook } from "./webhook";
import { NAMES, type TourWorld } from "./whole-app-pages";

// What the tour of every page (whole-app-pages.ts) finds on them: the worlds of its signed-in tours, made through the API.

/** The callout of the work item's description, whose icon opens the emoji picker (the editor's callout block). */
const callout = `<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>${NAMES.callout}</p></div>`;

/**
 * The world of ②: ada, not onboarded yet, the admin of her workspace; its project Web with its cycles, modules, intake
 * and views on, a cycle, a module and a view, the work item Fix the login (its description a callout) in both, another
 * done and archived, one submitted to the intake; her draft; her archived project Old; her view of the workspace; and
 * bob, a member of Web, who assigns her a work item, which sends her a notification.
 */
export async function workspaceWorld(api: Api, testInfo: TestInfo): Promise<{ ada: AuthTokens; w: TourWorld }> {
  const ada = await register(api, emailFor(testInfo, "ada"));
  const token = ada.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const userId = await accountId(api, token);
  const web = await createProject(api, token, slug, { name: NAMES.project, identifier: "WEB" });
  const turned = await changeProject(api, token, web.id, {
    cycle_view: true,
    module_view: true,
    intake_view: true,
    issue_views_view: true,
  });
  expect(turned.status, "Web's cycles, modules, intake and views turned on").toBe(200);
  const cycle = await createCycle(api, token, web.id, { name: NAMES.cycle });
  const module = await createModule(api, token, web.id, { name: NAMES.module });
  const view = await createProjectView(api, token, web.id, { name: NAMES.view, filters: { priority: ["urgent"] } });
  const everywhere = await createWorkspaceView(api, token, slug, {
    name: NAMES.workspaceView,
    filters: { priority: ["urgent"] },
  });
  const fix = await createIssue(api, token, web.id, { name: NAMES.issue, description_html: callout });
  await updateIssue(api, token, fix.id, { cycle_id: cycle.id, module_ids: [module.id] });
  const { Done: done } = await stateIds(api, token, web.id);
  const old = await createIssue(api, token, web.id, { name: NAMES.archivedIssue, state_id: done });
  expect((await issueArchived(api, token, old.id)).status, `${NAMES.archivedIssue} archived`).toBe(200);
  await submitIntakeIssue(api, token, web.id, { name: NAMES.intake });
  await createDraft(api, token, slug, { payload: { name: NAMES.draft } });
  await archiveProject(
    api,
    token,
    (await createProject(api, token, slug, { name: NAMES.archivedProject, identifier: "OLD" })).id
  );
  const bobEmail = emailFor(testInfo, "bob");
  const bob = await register(api, bobEmail);
  await inviteAndAccept(api, token, slug, { email: bobEmail, token: bob.access_token }, 15);
  await addProjectMembers(api, token, web.id, [{ member_id: await accountId(api, bob.access_token), role: 15 }]);
  await createIssue(api, bob.access_token, web.id, { name: NAMES.assigned, assignee_ids: [userId] });
  await notificationsSent(api, token, slug, 1);
  return {
    ada,
    w: {
      workspaceSlug: slug,
      userId,
      projectId: web.id,
      issueId: fix.id,
      workItem: `WEB-${fix.sequence_id}`,
      archivedIssueId: old.id,
      cycleId: cycle.id,
      moduleId: module.id,
      viewId: view.id,
      globalViewId: everywhere.id,
    },
  };
}

/** The world of ③: ada, the admin of her workspace; its project Web with a label; a webhook; and a token of hers. */
export async function settingsWorld(api: Api, testInfo: TestInfo): Promise<{ ada: AuthTokens; w: TourWorld }> {
  const ada = await registerOnboarded(api, emailFor(testInfo));
  const token = ada.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const web = await createProject(api, token, slug, { name: NAMES.project, identifier: "WEB" });
  await createLabel(api, token, web.id, { name: NAMES.label });
  const hook = await createWebhook(api, token, slug, { url: `http://127.0.0.1:9/${slug}` });
  await createPAT(api, token, { label: NAMES.token });
  return { ada, w: { workspaceSlug: slug, projectId: web.id, webhookId: hook.id } };
}

/** Marks the account of token onboarded, its home's tour taken, as its onboarding and its home would. */
export async function onboard(api: Api, token: string): Promise<void> {
  const { response } = await api.PATCH("/api/v0/me/profile", { body: { is_onboarded: true }, headers: bearer(token) });
  expect(response.status, "onboarded").toBe(200);
  await tourTaken(api, token);
}
