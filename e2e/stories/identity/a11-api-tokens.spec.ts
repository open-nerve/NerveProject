import { readFile } from "node:fs/promises";

import type { components } from "@nerve/api-client";
import type { Download } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { expectTokenStored } from "../../fixtures/assert/identity";
import { anotherTabSignsIn, bearer, createPAT, emailFor, login, registeredPAT } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import {
  closedByBackdropClick,
  closedByEscape,
  downloadedWithin,
  enabledWithin,
  modalDialog,
  pageBehindHidden,
} from "../../fixtures/dialogs";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { expectPopupBesideButton } from "../../fixtures/menus";
import { registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer, sentHeld } from "../../fixtures/requests";
import { expectTokenGone, parseCsv, recordTokensShown } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// A11, personal access tokens (M2 design 2).

const weekMs = 7 * 24 * 60 * 60 * 1000;

test("A11 (page): a token created on the page shows once, with the focus on it, a click on it copies it and says so, and nowhere after; the list shows it without it, and revokes it", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const page = await signedInPage(await registerOnboarded(api, emailFor(testInfo)));
  const watch = await watchPage(page);
  const log: string[] = [];
  page.on("console", (message) => log.push(message.text()));
  await page.goto("/settings/profile/api-tokens");
  await expect(page.getByText("No Personal token yet")).toBeVisible();

  await test.step("Created with a name, a description and a week", async () => {
    // A day of one's own is picked in a calendar that opens beside its button, and that Escape closes; the week
    // replaces it.
    await page.getByRole("button", { name: "Add access token" }).first().click();
    await expect(modalDialog(page)).toHaveAccessibleName("Create token");
    await page.getByLabel("Title").fill("deploy");
    await page.getByLabel("Description").fill("ci, #1");
  });
  await test.step("Sent with no expiry, the form says it needs one", async () => {
    // The expiry's select takes the focus, its message its description.
    const expiry = page.getByRole("button", { name: "Set expiration date" });
    await page.getByRole("button", { name: "Generate token" }).click();
    await expect(expiry).toBeFocused();
    await expect(expiry).toHaveAccessibleDescription("Choose when the token expires, or that it never does.");
    await expiry.click();
    // the expiry's list, and the calendar below, open in the dialog: the page behind it stays hidden, as the dialog has it
    await expect(page.getByRole("option", { name: "Custom date" })).toBeVisible();
    expect(await pageBehindHidden(page)).toBe(true);
    await page.getByRole("option", { name: "Custom date" }).click();
  });
  const { downloaded, created } = await test.step("A single native trigger opens the calendar dialog", async () => {
    const day = page.getByRole("button", { name: "Set date" }).first();
    await day.click();
    const calendar = page.getByRole("dialog", { name: "Set date", exact: true });
    await expectPopupBesideButton(calendar, day);
    expect(await pageBehindHidden(page)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(calendar).toHaveCount(0);
    await day.click();
    await expectPopupBesideButton(calendar, day);
    await page.getByRole("grid").getByRole("button", { disabled: false }).last().click();
    await expect(calendar).toHaveCount(0);
    await expect(page.getByText(/^Expires .+ at /)).toBeVisible();
    await page.getByRole("button", { name: "Custom date" }).click();
    await page.getByRole("option", { name: "1 week" }).click();
    const downloaded = page.waitForEvent("download", { timeout: 10_000 });
    const answer = await answerTo(page, "POST", "/api/v0/me/api-tokens", () =>
      page.getByRole("button", { name: "Generate token" }).click()
    );
    expect(answer.status()).toBe(201);
    const created = (await answer.json()) as components["schemas"]["ApiTokenCreated"];
    expect(created).toMatchObject({ label: "deploy", description: "ci, #1", last_used_at: null });
    const createdAt = Date.now();
    expect(Math.abs(new Date(created.expires_at ?? "").getTime() - (createdAt + weekMs))).toBeLessThan(60_000);
    await expectTokenStored(db, created.id, created.token, created.expires_at ?? "");
    return { downloaded, created };
  });

  await test.step("The token shows this once, and the CSV downloaded has it", async () => {
    // The header, and one record of four whole fields, each comma of the description and of the date in its own.
    await expect(page.getByText(created.token)).toBeVisible();
  });
  const token = page.getByRole("button", { name: created.token });
  await test.step("The focus is on the token's button, the control the page asks for next (the form's button that had it is gone)", async () => {
    // Reached by the keyboard, it shows where it is, as the dialog's other buttons do.
    await expect(token).toBeFocused();
    await expect(modalDialog(page)).toHaveAccessibleName("Key created");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(token).toBeFocused();
    await expect(token).not.toHaveCSS("outline-style", "none");
    await expect(token).toHaveCSS("outline-offset", "2px");
  });
  await test.step("A click on it copies it as it is, and the page says so", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await token.click();
    await expect(page.getByText("Token copied to clipboard.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(created.token);
    const csv = parseCsv(await readFile(await (await downloaded).path(), "utf8"));
    expect(csv).toEqual([
      ["Title", "Description", "Expiry", "Secret key"],
      ["deploy", "ci, #1", expect.stringMatching(/^[A-Z][a-z]{2} \d{2}, \d{4}$/), created.token],
    ]);
  });

  await test.step("Closed, the list has the new token, without the token itself", async () => {
    // Nowhere on the page, in its address, its storage or its console; nor after going to another tab and back,
    // nor after a reload.
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText(created.token)).toHaveCount(0);
    await expect(page.getByText("deploy", { exact: true })).toBeVisible();
  });
  await test.step("Opened again, the modal asks for a new token", async () => {
    await page.getByRole("button", { name: "Add access token" }).first().click();
    await expect(page.getByLabel("Title")).toHaveValue("");
    await expect(page.getByText(created.token)).toHaveCount(0);
    await cancelButton(page).click();
    await expect(page.getByLabel("Title")).toHaveCount(0);
    await expect(page.getByText("Never used")).toBeVisible();
    await expectTokenGone(page, created.token, log);
    await page.getByRole("button", { name: "Security" }).click();
    await expectArrival(page, "/settings/profile/security");
    await page.getByRole("button", { name: "Personal Access Tokens" }).click();
    await expect(page.getByText("deploy", { exact: true })).toBeVisible();
    await expectTokenGone(page, created.token, log);
    await page.reload();
    await expect(page.getByText("deploy", { exact: true })).toBeVisible();
    await expectTokenGone(page, created.token, log);
  });

  await test.step("The token works until it is revoked on the page, which then lists it no more", async () => {
    // The revoke button shows without a hover. While nerve's answer is out, the dialog is busy and stays: its
    // buttons can't be pressed, and neither Escape nor its backdrop closes it.
    expect((await api.GET("/api/v0/me", { headers: bearer(created.token) })).response.status).toBe(200);
    await page.getByRole("button", { name: "Revoke token" }).click();
    await expect(modalDialog(page)).toHaveAccessibleName("Delete access token");
    const revocation = await sentHeld(page, "DELETE", `/api/v0/api-tokens/${created.id}`, () =>
      deleteButton(page).click()
    );
    expect(await enabledWithin(page.getByRole("button", { name: "Deleting" }))).toBe(false);
    await expect(cancelButton(page)).toBeDisabled();
    expect(await closedByEscape(page)).toBe(false);
    expect(await closedByBackdropClick(page)).toBe(false);
    const revoked = await revocation.release();
    expect(revoked.status()).toBe(204);
    await expect(page.getByText("No Personal token yet")).toBeVisible();
    const [row] = await db.query<{ deleted_at: Date | null }>("SELECT deleted_at FROM api_tokens WHERE id = $1", [
      created.id,
    ]);
    expect(row?.deleted_at).not.toBeNull();
    expect((await api.GET("/api/v0/me", { headers: bearer(created.token) })).response.status).toBe(401);
  });
  await test.step("The security page, which lists the tokens too, says there is none", async () => {
    await page.getByRole("button", { name: "Security" }).click();
    await expectArrival(page, "/settings/profile/security");
    await expect(page.getByText("You have no personal access tokens.")).toBeVisible();
    expect(watch.apiFailures).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });
  await test.step("Two loads of the page: the first, and the reload; the sidebar's buttons navigate within the app", async () => {
    await expectQuietConsole(page, watch);
  });
});

test("A11 (page): what a modal's opening left unfinished stays there: a token answered after its page was left shows nowhere; its cleanup spares the next opening", async ({
  api,
  signedInPage,
}, testInfo) => {
  const page = await signedInPage(await registerOnboarded(api, emailFor(testInfo)));
  const watch = await watchPage(page);
  const log: string[] = [];
  page.on("console", (message) => log.push(message.text()));
  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await test.step("The page's timers run on Playwright's clock, which keeps time as time goes until the story stops it", async () => {
    // (below).
    await page.clock.install();
  });
  const tokensPage = page.getByRole("button", { name: "Personal Access Tokens" });
  await test.step("The tokens' page is reached within the app, so that the browser's back leaves it within the app too", async () => {
    await page.goto("/settings/profile/security");
    await tokensPage.click();
    await expect(page.getByText("No Personal token yet")).toBeVisible();
  });
  /**
   * Generates label in the modal opened now, which is busy and cannot be closed while nerve's answer is held from the
   * page (neither its buttons nor Escape nor its backdrop), and leaves the page (the browser's back) meanwhile.
   */
  const generateThenLeave = async (label: string): Promise<() => Promise<void>> => {
    const release = await holdAnswer(page, "POST", "/api/v0/me/api-tokens");
    await page.getByRole("button", { name: "Add access token" }).first().click();
    await page.getByLabel("Title").fill(label);
    await page.getByRole("button", { name: "Set expiration date" }).click();
    await page.getByRole("option", { name: "1 week" }).click();
    await Promise.all([
      page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/v0/me/api-tokens",
        { timeout: 10_000 }
      ),
      page.getByRole("button", { name: "Generate token" }).click(),
    ]);
    expect(await enabledWithin(page.getByRole("button", { name: "Generating" }))).toBe(false);
    await expect(cancelButton(page)).toBeDisabled();
    expect(await closedByEscape(page)).toBe(false);
    expect(await closedByBackdropClick(page)).toBe(false);
    await page.goBack();
    await expectArrival(page, "/settings/profile/security");
    await expect(page.getByLabel("Title")).toHaveCount(0);
    return release;
  };
  const shown = await test.step("Every token the document holds from now on, even for a moment", async () => {
    // A look at the page afterwards misses one that showed and went.

    return recordTokensShown(page);
  });

  const abandoned = await test.step("Answered after its page was left, the create does nothing", async () => {
    // Nothing downloads in the second after its answer reaches the page, by when the create's continuation has run
    // (where the modal would have taken the token and downloaded its CSV), and the token never shows, nor is it
    // anywhere on the page. The list has the token, which nerve made before its answer was held (the security page
    // the back opened may have fetched it already).
    const releaseAbandoned = await generateThenLeave("abandoned");
    const abandonedCreate = await downloadedWithin(page, () =>
      answerTo(page, "POST", "/api/v0/me/api-tokens", releaseAbandoned)
    );
    expect(abandonedCreate.downloaded, "a download after the answer").toBe(false);
    expect(abandonedCreate.result.status()).toBe(201);
    const abandoned = (await abandonedCreate.result.json()) as components["schemas"]["ApiTokenCreated"];
    expect(await shown()).toEqual([]);
    await tokensPage.click();
    await expect(page.getByText("abandoned", { exact: true })).toBeVisible();
    await expectTokenGone(page, abandoned.token, log);
    return abandoned;
  });

  const late = await test.step("So too when the page and the modal open again before the answer comes", async () => {
    // The modal opened again still asks for a new token.
    const release = await generateThenLeave("late");
    await tokensPage.click();
    await page.getByRole("button", { name: "Add access token" }).first().click();
    await expect(page.getByLabel("Title")).toHaveValue("");
    const lateCreate = await downloadedWithin(page, () => answerTo(page, "POST", "/api/v0/me/api-tokens", release));
    expect(lateCreate.downloaded, "a download after the answer").toBe(false);
    expect(lateCreate.result.status()).toBe(201);
    const late = (await lateCreate.result.json()) as components["schemas"]["ApiTokenCreated"];
    expect(late).toMatchObject({ label: "late" });
    await expect(page.getByLabel("Title")).toHaveValue("");
    expect(await shown()).toEqual([]);
    await expect(page.getByText("late", { exact: true })).toBeVisible();
    await expectTokenGone(page, late.token, log);
    return late;
  });

  const own =
    await test.step("The modal's own create shows its token, which the record has, and its CSV is the page's only download", async () => {
      // Chromium reports downloads in the order they begin, so one that a late answer had begun would have come
      // first.
      await page.getByLabel("Title").fill("own");
      await page.getByRole("button", { name: "Set expiration date" }).click();
      await page.getByRole("option", { name: "1 week" }).click();
      const downloaded = page.waitForEvent("download", { timeout: 10_000 });
      const ownAnswer = await answerTo(page, "POST", "/api/v0/me/api-tokens", () =>
        page.getByRole("button", { name: "Generate token" }).click()
      );
      expect(ownAnswer.status()).toBe(201);
      const own = (await ownAnswer.json()) as components["schemas"]["ApiTokenCreated"];
      await expect(page.getByText(own.token)).toBeVisible();
      const csv = parseCsv(await readFile(await (await downloaded).path(), "utf8"));
      expect(downloads).toHaveLength(1);
      expect(csv[1]?.[3]).toBe(own.token);
      expect(await shown()).toEqual([own.token]);
      await expectTokenGone(page, abandoned.token, log);
      await expectTokenGone(page, late.token, log);
      return own;
    });

  const next =
    await test.step("A close cleans the modal up 350 ms later, which must not touch an opening that came meanwhile", async () => {
      // Closed and opened again at once, the modal keeps showing the token it creates, past that cleanup. The page's
      // clock stops at the close. It moves a frame at a time while the modal leaves (its transition waits for
      // frames, and for CSS that runs in real time), far from 350 ms, and not at all while the next token is
      // created.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
      await page.getByRole("button", { name: "Close" }).click();
      let moved = 0;
      await expect
        .poll(
          async () => {
            await page.clock.runFor(16);
            moved += 16;
            return page.getByText(own.token).count();
          },
          { intervals: [40], timeout: 5_000 }
        )
        .toBe(0);
      expect(moved, "the modal left before the close's cleanup came due").toBeLessThan(350);
      await page.getByRole("button", { name: "Add access token" }).first().click();
      await page.getByLabel("Title").fill("next");
      await page.getByRole("switch", { name: "Never expires" }).click();
      const nextAnswer = await answerTo(page, "POST", "/api/v0/me/api-tokens", () =>
        page.getByRole("button", { name: "Generate token" }).click()
      );
      expect(nextAnswer.status()).toBe(201);
      const next = (await nextAnswer.json()) as components["schemas"]["ApiTokenCreated"];
      await expect(page.getByText(next.token)).toBeVisible();
      return next;
    });
  await test.step("The clock runs past the cleanup", async () => {
    // React renders what a timer changed in a task it posts as the timer runs: a message posted after the clock
    // has run arrives after that render.
    await page.clock.runFor(1_000);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.addEventListener("message", () => resolve());
          channel.port1.start();
          channel.port2.postMessage(undefined);
        })
    );
    await expect(page.getByText(next.token)).toBeVisible();
    await expect(page.getByLabel("Title")).toHaveCount(0);
    await page.clock.resume();
    await expect(page.getByText(next.token)).toBeVisible();
    expect(await shown()).toEqual([own.token, next.token]);
    expect(downloads).toHaveLength(2);
    expect(watch.apiFailures).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    await expectQuietConsole(page, watch);
  });
});

test("A11 (page): the list is the account's own: when another tab signs another account in, it shows that account's", async ({
  api,
  context,
  signedInPage,
}, testInfo) => {
  const x = emailFor(testInfo, "x");
  const y = emailFor(testInfo, "y");
  const tabA = await signedInPage(await registerOnboarded(api, x));
  const watch = await watchPage(tabA);
  await createPAT(api, (await login(api, x)).access_token, { label: "token of x" });
  await createPAT(api, (await registerOnboarded(api, y)).access_token, { label: "token of y" });
  await tabA.goto("/settings/profile/api-tokens");
  await expect(tabA.getByText("token of x")).toBeVisible();

  // Tab B keeps a sign-in of Y as the token manager does; tab A follows, and its list is Y's.
  const listed = answerTo(tabA, "GET", "/api/v0/me/api-tokens", async () => {
    await anotherTabSignsIn(context, api, y);
  });
  expect((await listed).status()).toBe(200);
  await expect(tabA.getByText("token of y")).toBeVisible();
  await expect(tabA.getByText("token of x")).toHaveCount(0);
  await expectArrival(tabA, "/settings/profile/api-tokens");

  expect(watch.apiFailures).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(tabA, watch);
});

test("A11 (API): a token creates, lists page by page and revokes another; a revoked or expired token fails", async ({
  api,
  db,
}, testInfo) => {
  const admin = await registeredPAT(api, emailFor(testInfo), { label: "admin" });
  const expiresAt = new Date(Date.now() + weekMs).toISOString();

  const created = await createPAT(api, admin.token, { label: "deploy", description: "ci", expires_at: expiresAt });

  expect(created).toMatchObject({ label: "deploy", description: "ci", last_used_at: null });
  expect(created.token).toMatch(/^nrv_pat_[A-Za-z0-9_-]{43}$/);
  await expectTokenStored(db, created.id, created.token, expiresAt);

  // The list, a token a page, newest first, never shows a token itself.
  const list = async (cursor?: string): Promise<components["schemas"]["ApiToken"][]> => {
    const { data, response } = await api.GET("/api/v0/me/api-tokens", {
      params: { query: { limit: 1, cursor } },
      headers: bearer(admin.token),
    });
    expect(response.status).toBe(200);
    const page = data?.data ?? [];
    return data?.next_cursor ? [...page, ...(await list(data.next_cursor))] : page;
  };
  const listed = await list();
  expect(listed.map((t) => t.id)).toEqual([created.id, admin.id]);
  expect(JSON.stringify(listed)).not.toContain(created.token);

  // The token authenticates, and its use is recorded.
  expect((await api.GET("/api/v0/me", { headers: bearer(created.token) })).response.status).toBe(200);
  const [used] = await db.query<{ last_used_at: Date | null }>("SELECT last_used_at FROM api_tokens WHERE id = $1", [
    created.id,
  ]);
  expect(used?.last_used_at).not.toBeNull();

  // Revoked, it stops at once and leaves the list.
  const revoked = await api.DELETE("/api/v0/api-tokens/{token_id}", {
    params: { path: { token_id: created.id } },
    headers: bearer(admin.token),
  });
  expect(revoked.response.status).toBe(204);
  const [row] = await db.query<{ deleted_at: Date | null }>("SELECT deleted_at FROM api_tokens WHERE id = $1", [
    created.id,
  ]);
  expect(row?.deleted_at).not.toBeNull();
  expect((await api.GET("/api/v0/me", { headers: bearer(created.token) })).response.status).toBe(401);
  expect((await list()).map((t) => t.id)).toEqual([admin.id]);

  // Another account's token is not found, and it keeps working.
  const other = await registeredPAT(api, emailFor(testInfo, "other"));
  const foreign = await api.DELETE("/api/v0/api-tokens/{token_id}", {
    params: { path: { token_id: other.id } },
    headers: bearer(admin.token),
  });
  expect(foreign.response.status).toBe(404);
  expect(foreign.error?.code).toBe("identity.api_token_not_found");
  expect((await api.GET("/api/v0/me", { headers: bearer(other.token) })).response.status).toBe(200);

  // A token past its expiry fails too.
  const old = await createPAT(api, admin.token, { label: "old" });
  await db.query("UPDATE api_tokens SET expires_at = now() - interval '1 minute' WHERE id = $1", [old.id]);
  expect((await api.GET("/api/v0/me", { headers: bearer(old.token) })).response.status).toBe(401);
});
