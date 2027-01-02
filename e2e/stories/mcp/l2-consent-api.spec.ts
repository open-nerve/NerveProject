import type { ConsentChoice, ConsentView } from "@nerve/api-client";
import { expectConsentOutcome } from "../../fixtures/assert/connections";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { accountId, createPAT, emailFor, password, register, type AuthTokens } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L2 (API): consent belongs to one browser login and one reduced set of actions", async ({ db }, info) => {
  await withConnection(db, async (client) => {
    const { api, baseURL, management, signIn, present, open, exchange, access } = client;
    const { admin, member, workspace, web } = await membershipWorld(api, info);
    const decide = "consents/decision",
      token = member.token;
    const selection = (view: ConsentView): ConsentChoice => ({
      workspace_id: workspace.id,
      projects: [web.id],
      name: "Preview",
      rights: ["C.context", "R.issue"],
      all_projects: false,
      future_read: false,
      persistent: false,
      snapshot: view.snapshot,
      keep_existing: false,
    });
    const prepare = async () => {
      const handle = await open(),
        view = await present(token, handle);
      return { handle, decision_token: view.decision_token, allow: true, choice: selection(view) };
    };
    const refused = async (response: Promise<Response>) => {
      const r = await response;
      expect([401, 403]).toContain(r.status);
      expect(r.headers.has("location")).toBe(false);
    };

    // A visitor starts the request before registering. No workspace, no grant.
    const other = connectionClient(baseURL);
    const zero = await other.open();
    const visitor = await register(api, emailFor(info, "visitor"));
    const zeroView = await other.present(visitor.access_token, zero);
    expect(zeroView.targets.length).toBe(0);
    const denied = { handle: zero, decision_token: zeroView.decision_token, allow: false };
    const rejection = await other.management(visitor.access_token, decide, denied);
    expect(rejection.status).toBe(200);
    other.validate((await rejection.json()).redirect, true);
    await refused(other.management(visitor.access_token, decide, denied));
    await expectConsentOutcome(db, await accountId(api, visitor.access_token));

    const invalid = await prepare();
    await refused(management(token, decide, { ...invalid, decision_token: "invalid" }));
    const pat = await createPAT(api, token);
    await refused(management(pat.token, decide, invalid));
    await refused(management(pat.token, "consents", { handle: invalid.handle }));
    await refused(management(token, decide, { ...invalid, choice: { ...invalid.choice, rights: ["W.update"] } }));
    await present(token, invalid.handle);
    await refused(management(token, decide, invalid));
    const expired = await prepare();
    await db.query(
      "UPDATE oauth_interactions SET expires_at=now()-interval '1 second' WHERE user_id=$1 AND decided_at IS NULL",
      [member.id]
    );
    await refused(management(token, decide, expired));
    await expectConsentOutcome(db, member.id);

    // Keep the user's other browser open throughout both login attempts.
    const separate = connectionClient(baseURL);
    const handle = await separate.open(),
      view = await separate.present(token, handle);
    const previous = await prepare();
    const proof = await management(token, "consents/verify", {
      handle: previous.handle,
      decision_token: previous.decision_token,
      choice: previous.choice,
      password,
    });
    expect(proof.status).toBe(200);
    const verified = { ...previous, proof: (await proof.json()).proof };
    await refused(signIn(admin.email, password + "x"));
    const rebound = await signIn(admin.email, password);
    expect(rebound.status).toBe(200);
    const next = (await rebound.json()) as AuthTokens;
    await refused(management(next.access_token, "consents", { handle: previous.handle }));
    await refused(management(token, decide, verified));
    await refused(management(next.access_token, decide, verified));
    await expectConsentOutcome(db, member.id);
    await expectConsentOutcome(db, admin.id);

    // The same user in a different browser is independent. A failed login does not
    // supersede its earlier interaction, and two racing answers get one code.
    await refused(separate.signIn(admin.email, password + "x"));
    const answer = { handle, choice: selection(view), decision_token: view.decision_token, allow: true };
    const responses = await Promise.all([
      separate.management(token, decide, answer),
      separate.management(token, decide, answer),
    ]);
    expect(responses.map((r) => r.status).toSorted()).toEqual([200, 403]);
    const result = await responses.find((r) => r.ok)!.json();
    const exchangeBody = {
      grant_type: "authorization_code",
      redirect_uri: "https://agent.example/callback",
      ...separate.validate(result.redirect),
    };
    const response = await exchange(exchangeBody);
    expect(response.status).toBe(200);
    const issued = await response.json();
    expect(!!issued.refresh_token).toBe(false);
    const probe = await access(issued.access_token);
    expect(probe).toEqual({ status: 200, projects: [web.id], writable: [], ownOnly: [] });
    await expectConsentOutcome(db, member.id, { workspace: workspace.id, project: web.id });
    expect((await exchange(exchangeBody)).status).toBe(400);
  });
});
