import { type Browser, expect, type Page, type TestInfo } from "@playwright/test";

import type { Api } from "./api";
import {
  accountId,
  type AuthTokens,
  bearer,
  emailFor,
  login,
  named,
  password,
  register,
  registeredPAT,
  signInContext,
} from "./auth";
import { submitSignIn } from "./auth-pages";
import { expectQuietConsole, type PageWatch, watchPage } from "./browser";

// The people of a story: their accounts, and the browsers they sign in with.

/** Signs email up through the API, onboarded so that the settings open, and returns the session's tokens. */
export async function registerOnboarded(api: Api, email: string): Promise<AuthTokens> {
  const tokens = await register(api, email);
  const { response } = await api.PATCH("/api/v0/me/profile", {
    body: { is_onboarded: true },
    headers: bearer(tokens.access_token),
  });
  expect(response.status, "onboarded").toBe(200);
  return tokens;
}

/** Signs up the account of label in this run of the test, and returns its address, a personal access token of it and its id. */
export async function newAccount(
  api: Api,
  testInfo: TestInfo,
  label: string
): Promise<{ email: string; token: string; id: string }> {
  const email = emailFor(testInfo, label);
  const token = (await registeredPAT(api, email)).token;
  return { email, token, id: await accountId(api, token) };
}

/**
 * One of the world's people: his address, his id, the tokens of the sign-in his first browser takes, and the access
 * token of another sign-in of his, for the API calls of the story, which the browser's refreshes leave alone.
 */
export interface Person {
  email: string;
  id: string;
  tokens: AuthTokens;
  token: string;
}

/** Signs label up for this run of the test, onboarded, and gives the person, who shows as his address says. */
export async function person(api: Api, testInfo: TestInfo, label: string): Promise<Person> {
  const email = emailFor(testInfo, label);
  const tokens = await registerOnboarded(api, email);
  const token = (await login(api, email)).access_token;
  return { email, id: await accountId(api, token), tokens, token };
}

/** Signs label up (person) and names him so, capital first: alice shows as Alice. */
export async function namedPerson(api: Api, testInfo: TestInfo, label: string): Promise<Person> {
  const one = await person(api, testInfo, label);
  await named(api, one.token, { display_name: label.charAt(0).toUpperCase() + label.slice(1) });
  return one;
}

/**
 * A page of a browser of its own, signed in with tokens at the nerve of baseURL: another person's, beside the test's
 * page, on the clock of timezoneId when given (the machine's otherwise). Its context closes when the test's function
 * returned by it is called.
 */
export async function anotherBrowser(
  browser: Browser,
  baseURL: string,
  tokens: AuthTokens,
  timezoneId?: string
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL, timezoneId });
  await signInContext(context, baseURL, tokens);
  return { page: await context.newPage(), close: () => context.close() };
}

/**
 * Signs the account of email in through the sign-in form, in a browser of its own at the nerve of baseURL, watched
 * from its first page: resolves once nerve has let it in. Its context closes when the function returned is called.
 */
export async function signInAnew(
  browser: Browser,
  baseURL: string,
  email: string
): Promise<{ page: Page; watch: PageWatch; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const watch = await watchPage(page);
  await page.goto("/");
  expect(await submitSignIn(page, email, password), `the sign-in of ${email}`).toBe(200);
  return { page, watch, close: () => context.close() };
}

/**
 * Opens path in a browser of its own, signed in anew as the account of email (a session of its own: nerve rotates a
 * session's refresh token), runs check on its page, given what the page was seen doing from its load (watchPage), and
 * checks that nothing failed there and its console stayed quiet.
 */
export async function seenBy(
  browser: Browser,
  baseURL: string,
  api: Api,
  email: string,
  path: string,
  check: (page: Page, watch: PageWatch) => Promise<void>
): Promise<void> {
  const other = await anotherBrowser(browser, baseURL, await login(api, email));
  try {
    const watch = await watchPage(other.page);
    await other.page.goto(path);
    await check(other.page, watch);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors], `what failed for ${email}`).toEqual([
      [],
      [],
      [],
    ]);
    await expectQuietConsole(other.page, watch);
  } finally {
    await other.close();
  }
}
