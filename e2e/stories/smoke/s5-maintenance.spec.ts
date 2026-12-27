import { emailFor } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { toast } from "../../fixtures/cycle-pages";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

/** The page's first request, for the instance's settings, which it needs before anything else (InstanceWrapper). */
const instance = "**/api/v0/instance";

test("S5: while nerve does not answer the instance's settings, the page says so; it carries on by itself once nerve answers", async ({
  page,
}) => {
  const watch = await watchPage(page);
  // SWR tries a failed request again 5 or 10 s after it failed (its first backoff): the story moves the page's
  // clock on instead of waiting.
  await page.clock.install();
  await page.route(instance, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: "Service Unavailable", status: 503, code: "server_busy" }),
    })
  );

  await page.goto("/");
  const title = page.getByRole("heading", { name: "Nerve cannot be reached right now" });
  await expect(title).toBeVisible();
  await expect(
    page.getByText(
      "The page could not load this server's settings. It tries again by itself and carries on once the server answers."
    )
  ).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { beforeRetry?: true }).beforeRetry = true;
  });

  // nerve answers again: the page's own retry reaches it, and the sign-in page shows, without a reload.
  await page.unroute(instance);
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v0/instance", {
    timeout: 10_000,
  });
  await page.clock.fastForward(10_000);
  expect((await answered).status()).toBe(200);
  await expect(page.getByRole("button", { name: "Go to workspace" })).toBeVisible();
  await expect(title).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { beforeRetry?: true }).beforeRetry)).toBe(true);

  expect(watch.apiRequests).toEqual(["GET /api/v0/instance", "GET /api/v0/instance"]);
  expect(watch.apiFailures).toEqual(["503 GET /api/v0/instance"]);
  expect(watch.cspViolations).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(page, watch, {
    errors: ["Failed to load resource: the server responded with a status of 503 (Service Unavailable)"],
  });
});

test("S5: a change without an answer, or with a proxy's in nerve's place, says that the server cannot be reached; nerve's own busy keeps its words", async ({
  api,
  signedInPage,
}, info) => {
  const page = await signedInPage(await registerOnboarded(api, emailFor(info)));
  await page.goto("/settings/profile/preferences");
  const theme = page.getByRole("button", { name: "System Preference", exact: true });
  // the page has read what the change is of
  await expect(theme).toBeVisible();
  const changed = async (answer: "none" | { status: number; contentType: string; body: string }) => {
    await page.route(
      "**/api/v0/me/profile",
      (route) => (answer === "none" ? route.abort("connectionrefused") : route.fulfill(answer)),
      { times: 1 }
    );
    await theme.click();
    await page.getByRole("option", { name: "Dark", exact: true }).click();
  };
  const unreachable = toast(page, "Cannot reach the server for now. Please try again.");

  await changed("none");
  await expect(unreachable).toHaveCount(1);
  await changed({ status: 502, contentType: "text/html", body: "<h1>502 Bad Gateway</h1>" });
  await expect(unreachable).toHaveCount(2);
  await changed({
    status: 503,
    contentType: "application/problem+json",
    body: JSON.stringify({ type: "about:blank", title: "Service Unavailable", status: 503, code: "server_busy" }),
  });
  await expect(toast(page, "The server is busy. Please try again later.")).toBeVisible();
  await expect(theme).toBeVisible();
});
