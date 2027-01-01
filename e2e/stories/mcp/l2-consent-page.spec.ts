import type { Page } from "@playwright/test";
import { expectConsentOutcome } from "../../fixtures/assert/connections";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { accountId, emailFor, login, password, removeRecord } from "../../fixtures/auth";
import { signInPath, submitSignIn, submitSignUp } from "../../fixtures/auth-pages";
import { withConnection } from "../../fixtures/connections";
import { newBrowser } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

const path = "/settings/connections/authorize";
const callback = "https://agent.example/callback?*";
const allow = (page: Page) => page.locator("button[value=allow]");
const deny = (page: Page) => page.locator("button[value=deny]");
async function narrow(page: Page) {
  const fits = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      Array.from(document.querySelectorAll("main,main > div")).every((node) => node.scrollWidth <= node.clientWidth)
  );
  expect(fits).toBe(true);
}

test("L2 (page): review, sign in or register, decline or grant only the selected project", async ({
  page,
  browser,
  db,
}, info) => {
  await withConnection(db, async ({ baseURL, api, start, validate, receive, exchange, access }) => {
    const { member, workspace, web, admin } = await membershipWorld(api, info);
    const { id } = member;
    const local = baseURL + path;
    const entrance = baseURL + signInPath(path);
    const visitor = emailFor(info, "visitor");
    await page.setViewportSize({ width: 320, height: 720 });
    await receive(page);
    await page.goto(await start());
    await expect(page).toHaveURL(entrance);
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
    // Both forms have an Email field. Wait for the new page before filling it.
    await expect(page).toHaveURL(baseURL + "/sign-up?next_path=" + encodeURIComponent(path));
    await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
    expect(await submitSignUp(page, visitor, password)).toBe(201);
    await expect(page).toHaveURL(local);
    await expect(allow(page)).toBeDisabled();
    await expect(deny(page)).toBeEnabled();
    await narrow(page);
    await deny(page).press("Enter");
    await page.waitForURL(callback);
    validate(page.url(), true);
    const visitorId = await accountId(api, (await login(api, visitor)).access_token);
    await expectConsentOutcome(db, visitorId);
    await page.goto(baseURL + "/settings/connections");
    await expect(page.getByText("No apps are connected to this account.")).toBeVisible();
    await narrow(page);

    const account = await newBrowser(browser, baseURL);
    const tab = account.page;
    try {
      await tab.setViewportSize({ width: 320, height: 720 });
      await receive(tab);
      await tab.goto(await start());
      await expect(tab).toHaveURL(entrance);
      expect(await submitSignIn(tab, member.email, password)).toBe(200);
      await expect(tab).toHaveURL(local);
      await expect(allow(tab)).toBeDisabled();
      await expect(tab.getByText("https://agent.example", { exact: true })).toBeVisible();
      await narrow(tab);
      await tab.reload();
      await expect(tab).toHaveURL(local);
      await expect(deny(tab)).toBeEnabled();
      await deny(tab).press("Enter");
      await tab.waitForURL(callback);
      validate(tab.url(), true);
      await expectConsentOutcome(db, id);

      // Loading and closing the review does not authorize the client.
      const closed = await account.context.newPage();
      await closed.goto(await start());
      await expect(deny(closed)).toBeEnabled();
      await closed.close();
      await expectConsentOutcome(db, id);

      // The next request is already signed in. No password step or implicit write.
      await tab.goto(await start());
      await expect(tab).toHaveURL(local);
      await tab.locator("[name=workspace_id]").selectOption(workspace.id);
      await tab.locator('[name=project][value="' + web.id + '"]').press("Space");
      await expect(tab.locator('[name="R.issue"]')).toBeChecked();
      await expect(tab.locator('[name="W.update"]')).not.toBeChecked();
      await expect(tab.locator("[name=persistent]")).not.toBeChecked();
      await expect(allow(tab)).toBeEnabled();
      await narrow(tab);
      await allow(tab).press("Enter");
      await tab.waitForURL(callback);
      const issued = await exchange({
        grant_type: "authorization_code",
        redirect_uri: "https://agent.example/callback",
        ...validate(tab.url()),
      });
      expect(issued.status).toBe(200);
      const token = await issued.json();
      expect(!!token.refresh_token).toBe(false);
      expect(await access(token.access_token)).toEqual({ status: 200, projects: [web.id], writable: [], ownOnly: [] });
      const expected = { workspace: workspace.id, project: web.id };
      await expectConsentOutcome(db, id, expected);

      await tab.goto(baseURL + "/settings/connections");
      await tab.locator("button[value=review]").press("Enter");
      await expect(tab.locator("button[value=cancel]")).toBeFocused();
      await narrow(tab);
      await tab.reload();
      await expect(tab.locator("button[value=review]")).toBeEnabled();
      await expect(tab.locator("button[value=disconnect]")).toHaveCount(0);

      // An earlier tab must not bind the old review to another account, even when
      // that account belongs to the same workspace.
      await tab.goto(await start());
      await expect(deny(tab)).toBeEnabled();
      const changing = await account.context.newPage();
      await changing.goto(baseURL + "/site.webmanifest.json");
      await removeRecord(changing);
      await expect(tab).toHaveURL(entrance);
      await changing.goto(baseURL);
      expect(await submitSignIn(changing, admin.email, password)).toBe(200);
      await expect(tab).toHaveURL(local);
      await expect(tab.getByRole("alert")).toBeVisible();
      await expect(allow(tab)).toHaveCount(0);
      await expectConsentOutcome(db, admin.id);
      await expectConsentOutcome(db, id, expected);
    } finally {
      await account.close();
    }
  });
});
