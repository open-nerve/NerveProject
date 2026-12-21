import { createWorkspace, slugFor } from "../../fixtures/api";
import { expectSourceOfTheRunningCommit } from "../../fixtures/assert/instance";
import { emailFor, shownNameOf } from "../../fixtures/auth";
import { requestsElsewhere, watchPage } from "../../fixtures/browser";
import { tourTaken } from "../../fixtures/home-pages";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// K13, the version and the source (M8 design §2 K13, §7; M8 P7c spec §2.8, R3): the page version. The help menu's last
// line names the version and the commit make build injected into bin/nerve (make e2e hands the same two to the stories
// as NERVE_VERSION and NERVE_COMMIT), and its "Source code" opens, in a new tab without a handle on this one, the address
// of that commit's source: the address K13 (API) reads in GET /instance's source_url, both checked by
// expectSourceOfTheRunningCommit (fixtures/assert/instance.ts; P6's rule 6). That address is elsewhere, on github.com by
// default: this context answers its host with a small page of its own, so that the tab still goes there and nothing
// leaves the machine (not a 204, which would leave the tab on about:blank; window.open is not stubbed, which would test
// neither the tab nor its handle).

/** What this context answers for the source's host: a page of one title. */
const standIn = "The source, answered here";

test("K13 (page): the help menu names the version and the commit make build was given, and its Source code opens the address of that commit's source in a new tab without a handle on this one; the page sends nothing elsewhere and the CSP blocks nothing", async ({
  api,
  signedInPage,
}, testInfo) => {
  const version = process.env.NERVE_VERSION;
  const commit = process.env.NERVE_COMMIT;
  expect(version, "NERVE_VERSION, the VERSION make build injected into bin/nerve (make e2e sets it)").toBeTruthy();
  expect(commit, "NERVE_COMMIT, the COMMIT make build injected into bin/nerve (make e2e sets it)").toBeTruthy();

  // An admin, his workspace's creator, on its home; the home's tour taken, so that its dialog covers nothing.
  const email = emailFor(testInfo);
  const tokens = await registerOnboarded(api, email);
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await tourTaken(api, tokens.access_token);
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}`);

  // The help menu's button, which has no name of its own yet (M8's handoff, section 4): the menu button before the
  // account's. Its last line is the version and the commit's first seven characters.
  await page
    .getByRole("button", { name: shownNameOf(email) })
    .first()
    .locator('xpath=preceding::button[@aria-haspopup="menu"][1]')
    .click();
  const menu = page.getByRole("menu");
  const named = `Nerve v${version} (${commit?.slice(0, 7)})`;
  await expect(menu.getByText(named, { exact: true })).toBeVisible();
  expect((await menu.innerText()).trim().split("\n").at(-1)?.trim(), "the help menu's last line").toBe(named);

  // The source's host, answered in this context before the click (M8 P7c spec R3); then the item, and its tab.
  await page
    .context()
    .route("https://github.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: `<title>${standIn}</title>` })
    );
  const source = menu.getByRole("menuitem", { name: "Source code", exact: true });
  await expect(source).toBeVisible();
  const [tab] = await Promise.all([page.context().waitForEvent("page"), source.click()]);
  await expect(tab, "the new tab, at the source's address").toHaveTitle(standIn);
  expectSourceOfTheRunningCommit(tab.url());
  expect(await tab.evaluate(() => window.opener === null), "the new tab has no handle on this one").toBe(true);
  await tab.close();

  // This page sent nothing to another origin, and its CSP blocked nothing.
  expect(requestsElsewhere(page, watch), "the page's requests to another origin").toEqual([]);
  expect(watch.cspViolations, "the CSP violations").toEqual([]);
});
