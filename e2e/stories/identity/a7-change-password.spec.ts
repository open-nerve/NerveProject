import { expectArrival } from "../../fixtures/addresses";
import { accountOf, expectPasswordChanged, tokensOf } from "../../fixtures/assert/identity";
import { bearer, createPAT, emailFor, login, password, recordOf, registeredPAT } from "../../fixtures/auth";
import { expectQuietConsole, recordFocuses, watchPage } from "../../fixtures/browser";
import { registerOnboarded } from "../../fixtures/people";
import { answerTo, bodiesSentTo, sentHeld } from "../../fixtures/requests";
import { fieldBlock, submitPasswordChange } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// A7, changing the password (M2 design 2). The page keeps its own session,
// which a token has not: the two versions differ in that alone, which the
// shared assertion takes as survivingSession (Codex M-6).

const newPassword = "N3w-Passw0rd!";

/** What the browser logs of an answer of 422, which the page shows under a field. */
const refusedResourceError =
  "Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)";

test("A7 (page): the security page changes the password, keeps its own session, and lists the tokens it leaves alone", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const tokens = await registerOnboarded(api, email);
  // Another session of the account, which the change ends, and a token, which it leaves (M2 design 3.5).
  await login(api, email);
  const pat = await createPAT(api, tokens.access_token, { label: "deploy" });
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto("/settings/profile/security");

  // The page lists the account's tokens, and says the change leaves them.
  await expect(page.getByText("deploy", { exact: true })).toBeVisible();
  await expect(page.getByText("Changing your password does not revoke these tokens", { exact: false })).toBeVisible();
  const before = await accountOf(db, email);
  const tokensBefore = await tokensOf(db, before.id);

  // The rules under the new password show while it is neither empty nor valid, and go once it is valid, though the
  // field keeps its focus: the page decides by the password alone.
  const newField = page.locator("#new_password");
  const specialRule = fieldBlock(page, "new_password").getByText("Min 1 special character", { exact: true });
  await expect(newField).toHaveValue("");
  await expect(specialRule).toHaveCount(0);
  await newField.fill("N3wPassw0rd");
  await expect(newField).toBeFocused();
  await expect(specialRule).toBeVisible();
  await page.keyboard.type("!");
  await expect(newField).toHaveValue("N3wPassw0rd!");
  await expect(newField).toBeFocused();
  await expect(specialRule).toHaveCount(0);

  // A wrong current password shows under its field; a new password too common, under the new one. Nothing
  // changes.
  // Each field refused takes the focus, already read invalid, its message its description (as recorded when it takes
  // it, which is when a screen reader reads it).
  let focuses = await recordFocuses(page);
  expect(await submitPasswordChange(page, "Wr0ng-password", newPassword)).toBe(422);
  const wrong = "The current password is wrong.";
  await expect(fieldBlock(page, "old_password").getByText(wrong)).toBeVisible();
  const oldField = page.locator("#old_password");
  await expect(oldField).toBeFocused();
  expect((await focuses()).at(-1)).toEqual({ id: "old_password", invalid: "true", description: wrong });
  await expect(oldField).toHaveAccessibleDescription(wrong);
  focuses = await recordFocuses(page);
  expect(await submitPasswordChange(page, password, "Password1!")).toBe(422);
  await expect(fieldBlock(page, "new_password").getByText("This password is too common")).toBeVisible();
  await expect(newField).toBeFocused();
  expect((await focuses()).at(-1)).toMatchObject({
    id: "new_password",
    invalid: "true",
    description: expect.stringMatching(/^This password is too common/),
  });
  await expect(newField).toHaveAccessibleDescription(/^This password is too common/);
  await expect(page.getByText("The current password is wrong.")).toHaveCount(0);
  expect(await accountOf(db, email)).toEqual(before);

  expect(await submitPasswordChange(page, password, newPassword)).toBe(204);
  await expect(page.getByText("Password changed successfully.")).toBeVisible();
  // The page's session goes on; every other ends; the token is as it was.
  const held = (await recordOf(page))?.refresh_token;
  expect(held, "the page's refresh token").toBeDefined();
  await expectPasswordChanged(db, before, tokensBefore, held);
  await page.reload();
  await expectArrival(page, "/settings/profile/security");
  await expect(page.getByText("deploy", { exact: true })).toBeVisible();
  expect((await api.GET("/api/v0/me", { headers: bearer(pat.token) })).response.status).toBe(200);
  const old = await api.POST("/api/v0/auth/login", { body: { email, password } });
  expect(old.response.status).toBe(401);

  expect(watch.apiFailures).toEqual(["422 POST /api/v0/me/change-password", "422 POST /api/v0/me/change-password"]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(page, watch, { errors: [refusedResourceError, refusedResourceError] });
});

test("A7 (page): sent from the keyboard, the change leaves the focus on its button while it is out and when nerve cannot make it, and on a field when nerve refuses it or has made it", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const page = await signedInPage(await registerOnboarded(api, email));
  const watch = await watchPage(page);
  await page.goto("/settings/profile/security");
  const before = await accountOf(db, email);
  const path = "/api/v0/me/change-password";
  const change = page.getByRole("button", { name: "Change password" });
  const changing = page.getByRole("button", { name: "Changing password" });
  const oldField = page.locator("#old_password");
  const confirmField = page.locator("#confirm_password");

  // Out of use until its fields are filled: how it looks then is how it is to look while its change is out.
  await expect(change).toBeDisabled();
  const grey = await change.evaluate((button) => getComputedStyle(button).backgroundColor);
  await oldField.fill("Wr0ng-password");
  await page.locator("#new_password").fill(newPassword);
  await confirmField.fill(newPassword);
  await expect(change).not.toHaveCSS("background-color", grey);

  const { release } = await sentHeld(page, "POST", path, () => change.press("Enter"));
  const more = await bodiesSentTo(page, "POST", path);
  await expect(changing).toBeFocused();
  await expect(changing).toBeDisabled();
  await expect(changing).toHaveCSS("background-color", grey);
  // Nothing more is sent: by the button, by the pointer, or by Enter in a field, which presses the form's button.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await changing.click({ force: true });
  await expect(changing).toBeFocused();
  await confirmField.press("Enter");
  await changing.focus();
  await page.waitForTimeout(500);
  expect(more).toEqual([]);
  expect((await release()).status()).toBe(422);
  await expect(oldField).toBeFocused();
  await expect(oldField).toHaveAttribute("aria-invalid", "true");

  // nerve cannot make it now: said in a toast, the button is there to be pressed again.
  await page.route(
    (url) => url.pathname === path,
    (route) => route.fulfill({ status: 503, contentType: "application/problem+json", body: "{}" }),
    { times: 1 }
  );
  await oldField.fill(password);
  await change.press("Enter");
  await expect(page.getByText("Error!", { exact: true })).toBeVisible();
  await expect(change).toBeFocused();
  await expect(change).toBeEnabled();
  expect(await accountOf(db, email)).toEqual(before);
  const answer = await answerTo(page, "POST", path, () => page.keyboard.press("Enter"));
  expect(answer.status()).toBe(204);
  await expect(page.getByText("Password changed successfully.")).toBeVisible();
  // Its fields empty again, the button is out of use: the focus is back on the field it came from.
  await expect(change).toBeDisabled();
  await expect(oldField).toBeFocused();

  expect(watch.apiFailures).toEqual([`422 POST ${path}`, `503 POST ${path}`]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(page, watch, {
    errors: [
      refusedResourceError,
      "Failed to load resource: the server responded with a status of 503 (Service Unavailable)",
    ],
  });
});

test("A7 (API): a personal access token changes the password; every session ends, the token goes on", async ({
  api,
  db,
}, testInfo) => {
  const email = emailFor(testInfo);
  const pat = await registeredPAT(api, email);
  const change = (current: string) =>
    api.POST("/api/v0/me/change-password", {
      body: { current_password: current, new_password: newPassword },
      headers: bearer(pat.token),
    });
  const before = await accountOf(db, email);
  const tokensBefore = await tokensOf(db, before.id);

  // A wrong current password: its problem, and nothing changes.
  const wrong = await change("Wr0ng-password");
  expect(wrong.response.status).toBe(422);
  expect(wrong.error?.code).toBe("identity.current_password_incorrect");
  expect(await accountOf(db, email)).toEqual(before);

  const changed = await change(password);
  expect(changed.response.status).toBe(204);
  // A token has no session of its own: every session ends (M2 design 3.5).
  await expectPasswordChanged(db, before, tokensBefore);

  // The token goes on; the old password no longer signs in, the new one does.
  expect((await api.GET("/api/v0/me", { headers: bearer(pat.token) })).response.status).toBe(200);
  const old = await api.POST("/api/v0/auth/login", { body: { email, password } });
  expect(old.response.status).toBe(401);
  const renewed = await api.POST("/api/v0/auth/login", { body: { email, password: newPassword } });
  expect(renewed.response.status).toBe(200);
});
