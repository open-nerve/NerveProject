import { createWorkspace, invitationTo, invite, slugFor, type Api, type WorkspaceInvitation } from "../../fixtures/api";
import { expectInvitations, expectMembership, lastWorkspaceOf } from "../../fixtures/assert/workspace";
import {
  anotherTabSignsIn,
  bearer,
  emailFor,
  password,
  register,
  registeredPAT,
  removeRecord,
} from "../../fixtures/auth";
import { expectArrival, submitSignIn } from "../../fixtures/auth-pages";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { recordApi } from "../../fixtures/cycle-pages";
import { retryButton } from "../../fixtures/locators/controls";
import { answerTo, holdAnswer, registerOnboarded, sentTo } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { invitationLinkOf } from "../../fixtures/workspace-pages";
import { readsSettled } from "../../fixtures/workspace-view-pages";

// W5, accept or decline an invitation by its link (M3 design 2, 3.8; decision 1).

/** Accepts or declines invitation with token, as the account of bearerToken. */
async function answer(
  api: Api,
  bearerToken: string,
  which: "accept" | "decline",
  invitation: WorkspaceInvitation,
  token = invitation.token
) {
  return api.POST(`/api/v0/workspace-invitations/{invitation_id}/${which}`, {
    params: { path: { invitation_id: invitation.id } },
    body: { token },
    headers: bearer(bearerToken),
  });
}

test("W5 (API): the link shows the workspace and the role without the address; the invitee accepts or declines; another address, a wrong token and an answered invitation change nothing", async ({
  api,
  db,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = (await registeredPAT(api, adminEmail)).token;
  const other = slugFor(testInfo, "other");
  const { slug, carolEmail, carol, daveEmail, dave, erinEmail, erin, toCarol, toDave, toErin } =
    await test.step("The admin has another workspace, with an invitation of its own", async () => {
      // Each link and each acceptance must name its own workspace, whichever row the database reads first.
      await createWorkspace(api, admin, { name: "Other", slug: other });
      const slug = slugFor(testInfo);
      await createWorkspace(api, admin, { name: "Acme", slug });
      const carolEmail = emailFor(testInfo, "carol");
      const carol = (await registeredPAT(api, carolEmail)).token;
      const daveEmail = emailFor(testInfo, "dave");
      const dave = (await registeredPAT(api, daveEmail)).token;
      const erinEmail = emailFor(testInfo, "erin");
      const erin = (await register(api, erinEmail)).access_token;
      const [toCarol, toDave] = await invite(api, admin, slug, [
        { email: carolEmail, role: 5 },
        { email: daveEmail, role: 15 },
      ]);
      const [toErin] = await invite(api, admin, other, [{ email: erinEmail, role: 15 }]);
      if (!toCarol || !toDave || !toErin) {
        throw new Error("the invitations were not created");
      }
      return { slug, carolEmail, carol, daveEmail, dave, erinEmail, erin, toCarol, toDave, toErin };
    });

  const view = (id: string, token?: string, headers: Record<string, string> = {}) =>
    api.GET("/api/v0/workspace-invitations/{invitation_id}", {
      params: { path: { invitation_id: id }, query: { token } as { token: string } },
      headers,
    });
  const { changed, wrong } =
    await test.step("The public view: with the token, the workspace and the role, never the address; the same with a bearer token", async () => {
      // Without the token 400; with a changed token or of no invitation, the same 404.
      const shown = await view(toCarol.id, toCarol.token);
      expect(shown.response.status).toBe(200);
      expect(shown.data).toEqual({
        id: toCarol.id,
        role: 5,
        declined: false,
        workspace_name: "Acme",
        workspace_slug: slug,
        workspace_logo_url: null,
        workspace_logo_url_expires_at: null,
      });
      expect(JSON.stringify(shown.data)).not.toContain(carolEmail);
      expect((await view(toErin.id, toErin.token)).data).toEqual({
        id: toErin.id,
        role: 15,
        declined: false,
        workspace_name: "Other",
        workspace_slug: other,
        workspace_logo_url: null,
        workspace_logo_url_expires_at: null,
      });
      expect((await view(toCarol.id, toCarol.token, bearer(dave))).data).toEqual(shown.data);
      expect((await view(toCarol.id)).response.status).toBe(400);
      const changed = toCarol.token.slice(0, 10) + (toCarol.token[10] === "A" ? "B" : "A") + toCarol.token.slice(11);
      const wrong = await view(toCarol.id, changed);
      const missing = await view(crypto.randomUUID(), toCarol.token);
      expect([wrong.response.status, wrong.error]).toEqual([404, missing.error]);
      expect(wrong.error?.code).toBe("workspace.invitation_not_found");
      return { changed, wrong };
    });

  await test.step("Another account's answer: 403 without the address, and nothing changes", async () => {
    const refused = await Promise.all([answer(api, dave, "accept", toCarol), answer(api, dave, "decline", toCarol)]);
    expect(refused.map((r) => [r.response.status, r.error?.code])).toEqual([
      [403, "workspace.invitation_email_mismatch"],
      [403, "workspace.invitation_email_mismatch"],
    ]);
    expect(JSON.stringify(refused.map((r) => r.error))).not.toContain(carolEmail);
  });
  await test.step("The invited address without the link's token: 400, nothing read", async () => {
    // A wrong token: the 404 of an invitation that does not exist.
    const noToken = await api.POST("/api/v0/workspace-invitations/{invitation_id}/accept", {
      params: { path: { invitation_id: toCarol.id } },
      body: {} as never,
      headers: bearer(carol),
    });
    expect(noToken.response.status).toBe(400);
    const badToken = await answer(api, carol, "accept", toCarol, changed);
    expect([badToken.response.status, badToken.error]).toEqual([404, wrong.error]);
    await expectMembership(db, slug, carolEmail, null);
  });

  await test.step("carol accepts: a member with the invitation's role; the invitation is used up", async () => {
    const accepted = await answer(api, carol, "accept", toCarol);
    expect(accepted.response.status).toBe(200);
    expect(accepted.data).toMatchObject({ slug, role: 5, total_members: 2 });
    await expectMembership(db, slug, carolEmail, { role: 5, is_active: true });
    // erin accepts hers: the answer is Other.
    const erinAccepted = await answer(api, erin, "accept", toErin);
    expect([erinAccepted.response.status, erinAccepted.data]).toEqual([
      200,
      expect.objectContaining({ slug: other, role: 15, total_members: 2 }),
    ]);
    await expectMembership(db, other, erinEmail, { role: 15, is_active: true });
    // dave declines: no membership; the link shows it declined.
    expect((await answer(api, dave, "decline", toDave)).response.status).toBe(204);
    await expectMembership(db, slug, daveEmail, null);
    expect((await view(toDave.id, toDave.token)).data?.declined).toBe(true);
    await expectInvitations(
      db,
      slug,
      adminEmail,
      [
        { email: carolEmail, role: 5, accepted: true, responded: true, deleted: true },
        { email: daveEmail, role: 15, accepted: false, responded: true, deleted: false },
      ],
      [toCarol.token, toDave.token, toErin.token]
    );
  });

  await test.step("Answered already: carol's is gone, 404; dave's is declined, 409 for either answer", async () => {
    expect((await answer(api, carol, "accept", toCarol)).error?.code).toBe("workspace.invitation_not_found");
    expect((await view(toCarol.id, toCarol.token)).response.status).toBe(404);
    const again = await Promise.all([answer(api, dave, "accept", toDave), answer(api, dave, "decline", toDave)]);
    expect(again.map((r) => [r.response.status, r.error?.code])).toEqual([
      [409, "workspace.invitation_responded"],
      [409, "workspace.invitation_responded"],
    ]);
    await expectMembership(db, slug, daveEmail, null);
  });
});

// Signed out, the link shows the workspace and the role and sends the invitee to sign in and back; she accepts, with a
// double click sending one acceptance, and lands in the workspace, written as the one she opened last; another
// invitation she ignores says she declined it; a link whose first read does not reach nerve offers to read it again;
// one deleted while its link is open is refused with the reason, and is no longer valid.
test("W5 (page): the invitee signs in from the link and accepts", async ({ api, baseURL, browser, db }, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = await registerOnboarded(api, adminEmail);
  const slug = slugFor(testInfo);
  const other = slugFor(testInfo, "other");
  const acme = await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  await createWorkspace(api, admin.access_token, { name: "Other", slug: other });
  const carolEmail = emailFor(testInfo, "carol");
  await registerOnboarded(api, carolEmail);
  await invite(api, admin.access_token, slug, [{ email: carolEmail, role: 5 }]);
  await invite(api, admin.access_token, other, [{ email: carolEmail, role: 15 }]);
  const toAcme = await invitationTo(api, admin.access_token, slug, carolEmail);
  const toOther = await invitationTo(api, admin.access_token, other, carolEmail);
  const third = slugFor(testInfo, "third");
  await createWorkspace(api, admin.access_token, { name: "Third", slug: third });
  await invite(api, admin.access_token, third, [{ email: carolEmail, role: 15 }]);
  const toThird = await invitationTo(api, admin.access_token, third, carolEmail);

  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await page.goto(invitationLinkOf(toAcme));
  await expect(page.getByText("You have been invited to Acme as Guest.")).toBeVisible();
  await expect(page.getByText(carolEmail)).toHaveCount(0);
  await page.getByRole("link", { name: "Sign in to accept" }).click();
  // the heading: "Join", the workspace's logo (its initial while it has no image), its name; read again there
  await expect(page.getByText(/^Join\s+A\s+Acme$/)).toBeVisible();
  await readsSettled(recorded);
  expect(await submitSignIn(page, carolEmail, password)).toBe(200);
  await expectArrival(page, invitationLinkOf(toAcme));

  // She accepts, with a double click, the link read again, which its acceptance ends: the page sends the link's token
  // once, and opens Acme, which it writes as the one she opened last.
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  await readsSettled(recorded);
  const acceptAcme = `/api/v0/workspace-invitations/${toAcme.id}/accept`;
  const accepted = await sentTo(page, "POST", acceptAcme, () =>
    page.getByRole("button", { name: "Accept" }).dblclick()
  );
  expect([accepted.answer.status(), accepted.body]).toEqual([200, { token: toAcme.token }]);
  await expectArrival(page, `/${slug}`);
  await expectMembership(db, slug, carolEmail, { role: 5, is_active: true });
  await expect.poll(() => lastWorkspaceOf(db, carolEmail)).toBe(acme.id);
  expect(watch.apiRequests.filter((request) => request === `POST ${acceptAcme}`)).toEqual([`POST ${acceptAcme}`]);
  // counted at once, as a retrying check would pass once a toast had gone
  expect(await page.getByText("Error!").count()).toBe(0);

  // She ignores Other's: the page reads the invitation again, which says she declined it.
  await page.goto(invitationLinkOf(toOther));
  const declined = await sentTo(page, "POST", `/api/v0/workspace-invitations/${toOther.id}/decline`, () =>
    page.getByRole("button", { name: "Ignore" }).click()
  );
  expect([declined.answer.status(), declined.body]).toEqual([204, { token: toOther.token }]);
  await expect(page.getByText("This invitation was declined.")).toBeVisible();
  await expectMembership(db, other, carolEmail, null);
  await expectInvitations(db, other, adminEmail, [
    { email: carolEmail, role: 15, accepted: false, responded: true, deleted: false },
  ]);

  // Third's: the link's first read does not reach nerve, and the page offers to read it again, which shows it.
  const thirdPreview = `/api/v0/workspace-invitations/${toThird.id}`;
  let cut = false;
  await page.route(
    (url) => url.pathname === thirdPreview,
    async (route) => {
      if (cut || route.request().method() !== "GET") {
        await route.fallback();
        return;
      }
      cut = true;
      await route.abort();
    }
  );
  await page.goto(invitationLinkOf(toThird));
  await expect(page.getByText("Cannot reach the server for now. Please try again.")).toBeVisible();
  await retryButton(page).click();
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();

  // Third's, deleted while its link is open: nerve refuses the acceptance and says why; the page reads the link again.
  const deleted = await api.DELETE("/api/v0/workspace-invitations/{invitation_id}", {
    params: { path: { invitation_id: toThird.id } },
    headers: bearer(admin.access_token),
  });
  expect(deleted.response.status).toBe(204);
  const accept = `/api/v0/workspace-invitations/${toThird.id}/accept`;
  const gone = await answerTo(page, "POST", accept, () => page.getByRole("button", { name: "Accept" }).click());
  expect(gone.status()).toBe(404);
  await expect(page.getByText("The invitation does not exist, or its link is not valid.")).toBeVisible();
  await expect(page.getByText("This invitation link is not valid.")).toBeVisible();
  await expectMembership(db, third, carolEmail, null);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
    [`net::ERR_FAILED GET ${thirdPreview}`, `404 POST ${accept}`, `404 GET ${thirdPreview}`],
    [],
    [],
  ]);
  // Acme's home logs the hint once; the browser reports the read cut and the two refusals.
  await expectQuietConsole(page, watch, {
    errors: [
      "Failed to load resource: net::ERR_FAILED",
      "Failed to load resource: the server responded with a status of 404 (Not Found)",
      "Failed to load resource: the server responded with a status of 404 (Not Found)",
    ],
  });
  await context.close();
});

// Another address's invitation, once nerve refuses the answer, says it was sent to another address, offers no answer
// but signing out, and changes nothing; once another tab signs the invitee in, it offers her the answers, and once it
// signs her out while her acceptance is on its way, the ways to sign in; a link with a changed token, or none, is not
// valid.
test("W5 (page): what the link shows another account, once used and once deleted", async ({
  api,
  context,
  db,
  signedInPage,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = await registerOnboarded(api, adminEmail);
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  const carolEmail = emailFor(testInfo, "carol");
  await registerOnboarded(api, carolEmail);
  await invite(api, admin.access_token, slug, [{ email: carolEmail, role: 15 }]);
  const toCarol = await invitationTo(api, admin.access_token, slug, carolEmail);
  const daveEmail = emailFor(testInfo, "dave");
  const page = await signedInPage(await registerOnboarded(api, daveEmail));
  const watch = await watchPage(page);

  await page.goto(invitationLinkOf(toCarol));
  const accept = `/api/v0/workspace-invitations/${toCarol.id}/accept`;
  const refused = await answerTo(page, "POST", accept, () => page.getByRole("button", { name: "Accept" }).click());
  expect(refused.status()).toBe(403);
  await expect(page.getByText("This invitation was sent to another email address.")).toBeVisible();
  await expect(page.getByText(carolEmail)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Accept|Ignore)$/ })).toHaveCount(0);
  await expectMembership(db, slug, daveEmail, null);
  await expectInvitations(db, slug, adminEmail, [
    { email: carolEmail, role: 15, accepted: false, responded: false, deleted: false },
  ]);
  // Signed out, the link offers to sign in as the invitee.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in to accept" })).toBeVisible();
  // Another tab signs Carol in, and this one follows: nerve's word on Dave's answer was Dave's session's, and the
  // page offers Carol her own invitation's answers.
  const tabB = await anotherTabSignsIn(context, api, carolEmail);
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  await expect(page.getByText("This invitation was sent to another email address.")).toHaveCount(0);
  // She accepts, and the other tab signs her out while nerve's answer is on its way (holdAnswer): the page, signed out,
  // shows the ways to sign in rather than wait for an answer it no longer follows.
  const release = await holdAnswer(page, "POST", accept);
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await removeRecord(tabB);
  await expect(page.getByRole("link", { name: "Sign in to accept" })).toBeVisible();
  expect((await answerTo(page, "POST", accept, release)).status()).toBe(200);
  await expect(page.getByRole("link", { name: "Sign in to accept" })).toBeVisible();

  // A token changed in one character: nerve finds no invitation. No token: the page does not ask.
  const changed = toCarol.token.slice(0, 10) + (toCarol.token[10] === "A" ? "B" : "A") + toCarol.token.slice(11);
  await page.goto(invitationLinkOf({ id: toCarol.id, token: changed }));
  await expect(page.getByText("This invitation link is not valid.")).toBeVisible();
  await page.goto(`/workspace-invitations?invitation_id=${toCarol.id}`);
  await expect(page.getByText("This invitation link is not valid.")).toBeVisible();
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
    [`403 POST ${accept}`, `404 GET /api/v0/workspace-invitations/${toCarol.id}`],
    [],
    [],
  ]);
  await expectQuietConsole(page, watch, {
    errors: [
      "Failed to load resource: the server responded with a status of 403 (Forbidden)",
      "Failed to load resource: the server responded with a status of 404 (Not Found)",
    ],
  });
});
