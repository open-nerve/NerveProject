import { addProjectMembers, createProject, createWorkspace, inviteAndAccept, slugFor } from "../../fixtures/api";
import { expectIssuePage } from "../../fixtures/assert/issue";
import { subscriptionRows } from "../../fixtures/assert/notification";
import { login } from "../../fixtures/auth";
import {
  createIssue,
  issueRead,
  issueSubscribed,
  issueUnsubscribed,
  listIssues,
  listMemberIssues,
} from "../../fixtures/issues";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

// H1, subscribing to a work item and unsubscribing from it (M7 design 2, 3.1; P1a spec 2.3, 2.4): the API version.
// Who may read a work item subscribes to it and unsubscribes from it, each 204 without a body, a second time too; the
// work item in full says whether its caller subscribes (is_subscribed), and the lists of work items by subscriber
// (subscriber_id, and a member's relation=subscribed) follow. A subscription is a row of the work item's subscribers,
// made by its subscriber; an unsubscription deletes it, by her, at its moment. The refusals, the locks and the
// interleavings are the bootstrap tests' and the permission matrix's.

// A member subscribes to a work item and unsubscribes from it, each twice, alike with a personal access token and her
// browser session; is_subscribed, the subscriber_id list and her subscribed list follow, and each subscription is a
// row of hers, which her unsubscription deletes.
test("H1 (API): a member subscribes to a work item and unsubscribes from it", async ({ api, db }, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const ann = await newAccount(api, testInfo, "ann");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.token, slug, ann, 15);
  const web = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.token, web.id, [{ member_id: ann.id, role: 15 }]);
  // The admin's Fix the login, which subscribes him, its creator, and not ann.
  const fix = await createIssue(api, admin.token, web.id, { name: "Fix the login" });
  const pat = { what: "her personal access token", token: ann.token };
  const session = { what: "her browser session", token: (await login(api, ann.email)).access_token };

  // Whether ann subscribes to Fix, as each of her credentials reads it, and as the lists by subscriber show it.
  const follows = async (subscribed: boolean) => {
    const [byPAT, bySession] = await Promise.all([pat, session].map(({ token }) => issueRead(api, token, fix.id)));
    const read = { status: 200, issue: { id: fix.id, is_subscribed: subscribed } };
    expect(byPAT, `Fix read with ${pat.what}`).toMatchObject(read);
    expect(bySession, `Fix read with ${session.what}`).toMatchObject(read);
    const listed = subscribed ? [fix.id] : [];
    expectIssuePage(await listIssues(api, admin.token, web.id, { subscriber_id: [ann.id] }), listed);
    expectIssuePage(await listMemberIssues(api, ann.token, slug, ann.id, { relation: "subscribed" }), listed);
  };
  const live = { live: true, hers: true, stamped: true };
  const deleted = { live: false, hers: true, stamped: true };

  // With the credential given, ann subscribes, and again, then unsubscribes, and again: one row of hers, live, then
  // deleted, after her rows from before.
  const round = async ({ what, token }: typeof pat, before: (typeof deleted)[]) => {
    const step = async (write: typeof issueSubscribed, name: string, last: typeof live) => {
      expect(await write(api, token, fix.id), `${name} with ${what}`).toEqual({ status: 204 });
      expect(await subscriptionRows(db, fix.id, ann.id), `rows once ${name} with ${what}`).toEqual([...before, last]);
    };
    await step(issueSubscribed, "subscribed", live);
    await step(issueSubscribed, "subscribed again", live);
    await follows(true);
    await step(issueUnsubscribed, "unsubscribed", deleted);
    await step(issueUnsubscribed, "unsubscribed again", deleted);
    await follows(false);
  };

  await follows(false);
  expect(await subscriptionRows(db, fix.id, ann.id)).toEqual([]);
  await round(pat, []);
  await round(session, [deleted]);
});
