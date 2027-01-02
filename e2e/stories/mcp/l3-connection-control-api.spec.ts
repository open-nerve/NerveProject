import type { ConnectionView, DecideConsentRequest } from "@nerve/api-client";

import { expectConnectionVersion } from "../../fixtures/assert/connections";
import { otherCannotRevoke, rotate, versionWorld } from "../../fixtures/assert/mcp-clients";
import { createPAT } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L3 (API): serialize competing approvals, replace one version and revoke its successor", async ({ db }, info) => {
  await withConnection(db, async (c) => {
    const { owner, workspace, web } = await versionWorld(c, info);
    const token = owner.tokens.access_token;
    const first = await c.approve(owner.tokens, workspace.id, [web.id], { name: "Office" });
    const [office] = await expectConnectionVersion(c, token, [{ name: "Office", version: 1 }]);
    const second = await c.approve(owner.tokens, workspace.id, [web.id], { name: "Travel", keep: true });
    const [, travel] = await expectConnectionVersion(c, token, [office!, { name: "Travel", version: 1 }]);
    expect((await c.access(first)).status).toBe(200);
    await otherCannotRevoke(c, second);

    const path = "connections/" + office!.id;
    const inspect = async () => {
      const r = await c.management(token, path);
      expect(r.status).toBe(200);
      return (await r.json()) as ConnectionView;
    };
    const disconnect = (bearer: string, v: ConnectionView) =>
      c.management(bearer, path + "/disconnect", { decision_token: v.decision_token, version: v.connection.version });
    const stale = await inspect();
    const prepare = async (name: string): Promise<DecideConsentRequest> => {
      const handle = await c.open(),
        view = await c.present(token, handle);
      expect(view.existing.length).toBe(2);
      return {
        handle,
        allow: true,
        decision_token: view.decision_token,
        choice: {
          name,
          all_projects: false,
          future_read: false,
          persistent: true,
          workspace_id: workspace.id,
          projects: [web.id],
          rights: ["C.context", "R.issue"],
          keep_existing: false,
          replace_id: office!.id,
          replace_version: office!.version,
          snapshot: view.snapshot,
        },
      };
    };
    const duplicate = await prepare(" travel ");
    expect((await c.management(token, "consents/decision", duplicate)).status).toBe(403);
    await expectConnectionVersion(c, token, [office!, travel!]);
    expect((await c.access(first)).status).toBe(200);
    expect((await c.access(second)).status).toBe(200);
    const left = await prepare("Desktop"),
      right = await prepare("Laptop");
    const decisions = await Promise.all([left, right].map((body) => c.management(token, "consents/decision", body)));
    expect(decisions.map((r) => r.status).toSorted()).toEqual([200, 403]);
    const approved = decisions.find((r) => r.status === 200)!;
    const name = approved === decisions[0] ? "Desktop" : "Laptop";
    const superseded = approved === decisions[0] ? right : left;
    expect((await c.management(token, "consents", { handle: superseded.handle })).status).toBe(403);
    const replacement = await c.redeem(((await approved.json()) as { redirect: string }).redirect);
    expect((await c.access(first)).status).toBe(401);
    await rotate(c, first, false);
    expect((await c.access(replacement)).status).toBe(200);
    const [updated, independent] = await expectConnectionVersion(c, token, [
      { id: office!.id, name, version: 2 },
      travel!,
    ]);
    expect(updated?.effective?.id === workspace.id).toBe(true);
    expect(updated?.effective?.projects.map((item) => item.id === web.id)).toEqual([true]);
    expect(updated?.effective?.projects[0]?.rights.toSorted()).toEqual(["C.context", "R.issue"]);
    expect(independent?.effective?.projects[0]?.rights).toContain("W.update");
    expect((await disconnect(token, stale)).status).toBe(403);
    const current = await inspect();
    expect(current.connection.effective?.projects[0]?.rights.toSorted()).toEqual(["C.context", "R.issue"]);
    const pat = await createPAT(c.api, owner.token);
    expect((await disconnect(pat.token, current)).status).toBe(403);
    expect((await c.access(replacement)).status).toBe(200);
    expect((await disconnect(token, current)).status).toBe(204);
    expect((await c.access(replacement)).status).toBe(401);
    await rotate(c, replacement, false);
    await expectConnectionVersion(c, token, [travel!]);

    const rotated = await rotate(c, second, true);
    expect((await c.access(rotated)).status).toBe(200);
    await rotate(c, second, false);
    expect((await c.access(rotated)).status).toBe(401);
    await rotate(c, rotated, false);
    await expectConnectionVersion(c, token, []);
  });
});
