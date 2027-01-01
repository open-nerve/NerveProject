import { expectMembershipAndInvites } from "../../fixtures/assert/mcp-admin";
import { invitationSample, membershipIDs } from "../../fixtures/assert/mcp-admin-member";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { emailFor, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { approveOperation } from "../../fixtures/mcp-approval";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { invitationRow, pickRole, sendInvitations } from "../../fixtures/workspace-pages";

test("L25 (page): edit and withdraw one pending invitation, then limit a workspace member and their projects", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await membershipWorld(world.api, info);
      const { admin, member, workspace } = sample;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/settings/members");
      const first = emailFor(info, "zulu");
      const addresses = [first, emailFor(info, "alpha")];
      const sent = await sendInvitations(
        page,
        workspace.slug,
        addresses.map((email) => ({ email, role: "Member" }))
      );
      expect(sent.answer.status()).toBe(201);
      const ids = await membershipIDs(db, sample, first);
      const row = invitationRow(page, first);
      await row.getByRole("button", { name: "Member", exact: true }).click();
      const path = "/api/v0/workspace-invitations/" + ids.invitation;
      const changed = await answerTo(page, "PATCH", path, () =>
        page.getByRole("option", { name: "Guest", exact: true }).click()
      );
      expect(changed.status()).toBe(200);
      await row.locator('button[aria-haspopup="menu"]').click();
      await page.getByText("Remove", { exact: true }).click();
      const removed = await answerTo(page, "DELETE", path, () =>
        page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click()
      );
      expect(removed.status()).toBe(204);
      const result = await pickRole(page, member.email, ids.member, { from: "Member", to: "Guest" });
      expect(result.answer.status()).toBe(200);
      await expectMembershipAndInvites(db, sample, addresses);
    },
    { real: true }
  );
});

test("L25 (page, MCP): approve and collect invitations once, reconcile the ordered receipt and cascade guest access", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const addresses = [emailFor(info, "zulu"), emailFor(info, "alpha")];
      const sample = await invitationSample(world, info, addresses);
      const { admin, client, answer } = sample;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(String(answer.data.approval_url));
      await page.locator("input[name=approval-password]").fill(password);
      expect(addresses.every((v) => !JSON.stringify(answer).includes(v))).toBe(true);
      await page.locator("button[value=approve]").click();
      await page.locator("button[value=handoff-invitations]").click();
      await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status", "invites_created");
      const links = page.getByTestId("handoff-invite");
      await expect(links).toHaveCount(2);
      expect(
        await links.evaluateAll((rows) =>
          rows.every(
            (row) =>
              row instanceof HTMLInputElement && row.readOnly && new URL(row.value).origin === window.location.origin
          )
        )
      ).toBe(true);
      await page.locator("button[value=finish-handoff]").click();
      await expect(links).toHaveCount(0);
      const receipt = await client.call("get_operation", { operation_ref: answer.data.operation_ref });
      expect(receipt.status).toBe("ok");
      expect(receipt.data.affected).toBe(2);
      expect(/@|nrv_inv_|\/workspace-invitations/.test(JSON.stringify(receipt))).toBe(false);
      const [row] = receipt.data.items as { invitation_ref: string }[];
      if (!row?.invitation_ref) throw new Error("Missing controlled invitation reference");
      const run = async (tool: string, args: Record<string, unknown>) => {
        const pending = await client.call(tool, args);
        expect(pending.status).toBe("approval_required");
        await approveOperation(world, admin.tokens, pending.data.approval_url, password);
        const result = await client.call("continue_operation", { operation_ref: pending.data.operation_ref });
        expect(result.status).toBe("ok");
        expect(result.written).toBe(true);
      };
      const invitation_ref = row.invitation_ref;
      await run("manage_invitations", {
        action: "set_role",
        role: "guest",
        invitation_ref,
        request_key: "invitation-guest",
      });
      await run("manage_invitations", { action: "revoke", invitation_ref, request_key: "invitation-withdraw" });
      const people = await client.call("find_people", {
        project: "workspace",
        purpose: "existing_member",
        query: "author",
      });
      expect(people.status).toBe("ok");
      const [candidate] = people.data.candidates as { ref: string }[];
      if (!candidate?.ref) throw new Error("Missing workspace member");
      await run("manage_members", {
        action: "set_role",
        person: candidate.ref,
        target: "workspace",
        role: "guest",
        request_key: "member-guest",
      });
      await expectMembershipAndInvites(db, sample, addresses);
    },
    { real: true }
  );
});
