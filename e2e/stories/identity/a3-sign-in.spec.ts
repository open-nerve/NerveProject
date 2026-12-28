import type { Browser, Page } from "@playwright/test";

import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { createWorkspace, slugFor } from "../../fixtures/api";
import { countIdentity, expectNothingAdded } from "../../fixtures/assert/identity";
import { expectSignedIn } from "../../fixtures/assert/session";
import { formAlert, signInPath, submitSignIn } from "../../fixtures/auth-pages";
import { bearer, emailFor, login, password, recordOf, register } from "../../fixtures/auth";
import { watchPage } from "../../fixtures/browser";
import { onboard } from "../../fixtures/cycle-progress-pages";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

// A3, signing in (M2 design 2), with next_path (3.18).

/** A page in a browser context of its own: signed out, whatever the other pages did. */
async function freshPage(browser: Browser, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  return context.newPage();
}

test("A3 (page): signing in comes back to the page asked for, and only to a page of this site", async ({
  browser,
  api,
  db,
  nerve,
}, testInfo) => {
  const email = emailFor(testInfo, "Alice");
  const tokens = await register(api, email);
  // Onboarded, so that the settings open once signed in.
  const onboarded = await api.PATCH("/api/v0/me/profile", {
    body: { is_onboarded: true },
    headers: bearer(tokens.access_token),
  });
  expect(onboarded.response.status).toBe(200);

  // Signed out, a page behind the sign-in goes to the sign-in page; the page comes back after it, with
  // its query and fragment.
  const asked = "/settings/profile/general?tab=x#y";
  const page = await freshPage(browser, nerve.baseURL);
  await page.goto(asked);
  await expectArrival(page, signInPath(asked));
  expect(signInPath(asked)).toBe("/?next_path=%2Fsettings%2Fprofile%2Fgeneral%3Ftab%3Dx%23y");
  expect(await submitSignIn(page, email, password)).toBe(200);
  await expectArrival(page, asked);
  const userAgent = await page.evaluate(() => navigator.userAgent);
  await expectSignedIn(db, {
    email,
    refreshToken: (await recordOf(page))?.refresh_token ?? "",
    userAgent,
    ip: "127.0.0.1",
  });
  await page.context().close();

  // A next_path that could lead elsewhere is dropped: the landing instead, which for an account with no
  // workspace is /create-workspace (M3 design 3.14). Neither the landing nor that page asks an older API as
  // it mounts (M2 design 3.1): the landing asks nerve for the account's workspaces.
  await Promise.all(
    ["//evil.example", "/\\evil.example", "javascript:alert(1)", "/\t/evil.example"].map(async (nextPath) => {
      const other = await freshPage(browser, nerve.baseURL);
      const watch = await watchPage(other);
      await other.goto(`/?next_path=${encodeURIComponent(nextPath)}`);
      expect(await submitSignIn(other, email, password), nextPath).toBe(200);
      await expectArrival(other, "/create-workspace", nextPath);
      await expect(other.locator("#workspaceName"), nextPath).toBeVisible();
      expect(watch.oldApiRequests, nextPath).toEqual([]);
      expect(watch.apiFailures, nextPath).toEqual([]);
      expect(watch.pageErrors, nextPath).toEqual([]);
      await other.context().close();
    })
  );
});

test("A3 (page): a wrong password and an unknown address get the same message, and no session", async ({
  page,
  api,
  db,
}, testInfo) => {
  const email = emailFor(testInfo, "Alice");
  await register(api, email);
  const before = await countIdentity(db);

  await page.goto("/");
  const expectRefused = async (address: string, pw: string) => {
    expect(await submitSignIn(page, address, pw), address).toBe(401);
    await expect(formAlert(page)).toHaveText("The email or the password is wrong.");
    await expectArrival(page, "/");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(address);
  };
  await expectRefused(email, "Wr0ng-password");
  await expectRefused(emailFor(testInfo, "nobody"), password);
  await expectNothingAdded(db, before);
});

test("A3 (API): a caller signs in; a wrong password and an unknown address answer alike", async ({
  api,
  db,
}, testInfo) => {
  const email = emailFor(testInfo, "Alice");
  await register(api, email);
  const userAgent = "nerve-e2e/A3";

  // The address in another case and with blanks around it still signs in.
  const tokens = await login(api, ` ${email.toUpperCase()} `, { "User-Agent": userAgent });

  expect(tokens.token_type).toBe("Bearer");
  await expectSignedIn(db, { email, refreshToken: tokens.refresh_token, userAgent, ip: "127.0.0.1" });
  const me = await api.GET("/api/v0/me", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  expect(me.response.status).toBe(200);

  const before = await countIdentity(db);
  const refusals = await Promise.all([
    api.POST("/api/v0/auth/login", { body: { email, password: "Wr0ng-password" } }),
    api.POST("/api/v0/auth/login", { body: { email: emailFor(testInfo, "nobody"), password } }),
  ]);
  for (const { response, error } of refusals) {
    expect(response.status).toBe(401);
    expect(error?.code).toBe("identity.invalid_credentials");
    expect(error?.detail).toBe("The e-mail address or the password is incorrect.");
  }

  // A body without a password breaks the contract: the platform's 400.
  const missing = await api.POST("/api/v0/auth/login", {
    // @ts-expect-error -- the request leaves out a required field on purpose
    body: { email },
  });
  expect(missing.response.status).toBe(400);
  expect(missing.error?.code).toBe("bad_request");
  expect(missing.error?.errors?.map((e) => ({ field: e.field, code: e.code }))).toEqual([
    { field: "password", code: "required" },
  ]);
  await expectNothingAdded(db, before);
});

test("A3 (page): a browser that lets the site store nothing signs in all the same, for as long as the page lives", async ({
  api,
  page,
}, info) => {
  const owner = await newAccount(api, info, "stores-nothing");
  await onboard(api, owner.token);
  const workspace = await createWorkspace(api, owner.token, { name: "Kept in memory", slug: slugFor(info, "memory") });
  // What Chromium does where the person blocked the site's data: the storages throw as they are read, and so do the locks.
  await page.addInitScript(() => {
    const denied = new DOMException("Access is denied for this document.", "SecurityError");
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get() {
          throw denied;
        },
      });
    navigator.locks.request = () => Promise.reject(denied);
  });
  const watch = await watchPage(page);
  const notice = page.getByRole("status").filter({ hasText: "This browser does not let the site store data" });

  await page.goto("/");
  await expect(notice).toBeVisible();
  expect(await submitSignIn(page, owner.email, password)).toBe(200);
  await expectArrival(page, `/${workspace.slug}`);
  await moveWithinApp(
    page,
    `/${workspace.slug}/projects`,
    page.getByRole("button", { name: "Add Project", exact: true })
  );
  expect(watch.pageErrors).toEqual([]);

  await page.reload();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();
});
