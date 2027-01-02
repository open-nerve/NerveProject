import { expectClientBinding } from "../../fixtures/assert/connections";
import { createPAT } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { person } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

test("L1 (API): discover client options and bind consent to one verified callback", async ({ db }, info) => {
  await withConnection(db, async (client) => {
    await expectClientBinding(client, false);
  });
  await withConnection(
    db,
    async (client) => {
      const options = await expectClientBinding(client, true);
      const user = await person(client.api, info, "applicant");
      const pat = await createPAT(client.api, user.token);
      for (const { id, name, verified } of options) {
        const c = connectionClient(client.baseURL, id);
        const handle = await c.open();
        expect((await c.management(pat.token, "consents", { handle })).status).toBe(403);
        const view = await c.present(user.token, handle);
        expect(view.application).toBe(name);
        expect(view.client_id === id).toBe(true);
        expect(view.verified).toBe(verified);
        expect(view.origin).toBe("https://agent.example");
        expect(view.resource).toBe(client.resource);
        const decision = await c.management(user.token, "consents/decision", {
          handle,
          allow: false,
          decision_token: view.decision_token,
        });
        expect(decision.status).toBe(200);
        c.validate(((await decision.json()) as { redirect: string }).redirect, true);
      }
      const list = await client.management(user.token, "connections");
      expect(list.status).toBe(200);
      expect(((await list.json()) as { items: unknown[] }).items.length).toBe(0);
    },
    { dcr: true, cimd: true }
  );
});
