import { expectWorkspaceLifecycle } from "../../fixtures/assert/mcp-admin";
import { workspaceIntent } from "../../fixtures/assert/mcp-admin-workspace";
import { emailFor, password } from "../../fixtures/auth";
import { signInPath, submitSignUp } from "../../fixtures/auth-pages";
import { withConnection } from "../../fixtures/connections";
import { writeClient } from "../../fixtures/mcp-operations";
import { registerOnboarded } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

test("L24 (page): choose the organization size in the native creation form", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const email = emailFor(info);
      const tokens = await registerOnboarded(world.api, email);
      const page = await signedInPage(tokens, world.baseURL);
      await page.goto(world.baseURL + "/create-workspace");
      const { name, slug, organization_size } = workspaceIntent(info);
      await page.locator("#workspaceName").fill(name);
      await page.getByRole("button", { name: "Select a range" }).click();
      await page.getByRole("option", { name: organization_size, exact: true }).click();
      await page.locator("#workspaceUrl").fill(slug);
      await page.getByRole("button", { name: "Create workspace" }).click();
      await expect(page).toHaveURL(world.baseURL + "/" + slug);
      await expectWorkspaceLifecycle(db, email, info);
    },
    { real: true }
  );
});

test("L24 (page, MCP): a new account can reach consent, approval and the setup receipt before onboarding", async ({
  db,
  page,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const email = emailFor(info);
      const consent = "/settings/connections/authorize";
      await world.receive(page);
      await page.goto(await world.start("nerve.delegate"));
      await expect(page).toHaveURL(world.baseURL + signInPath(consent));
      await page.getByRole("link", { name: "Sign up", exact: true }).click();
      await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
      expect(await submitSignUp(page, email, password)).toBe(201);
      await expect(page).toHaveURL(world.baseURL + consent);
      const choice = page.locator('input[name="bootstrap"]');
      await expect(choice).toBeVisible();
      await expect(choice).not.toBeChecked();
      await expect(page.locator('input[name="persistent"],input[name="all_projects"]')).toHaveCount(0);
      await choice.check();
      await page.locator('input[name="password"]').fill(password);
      await page.locator("button[value=allow]").click();
      await page.waitForURL("https://agent.example/callback?*");
      const client = await writeClient(world, await world.redeem(page.url(), false));
      const tools = async () => (await client.tools()).map((t) => t.name).sort();
      expect(await tools()).toEqual(["continue_operation", "get_operation", "manage_workspace"]);
      const request_key = "bootstrap";
      const missing = await client.call("manage_workspace", { action: "create", request_key });
      expect(missing.status).toBe("needs_input");
      expect(missing.code).toBe("missing_fields");
      expect(missing.data.missing).toEqual(expect.arrayContaining(["name", "slug", "organization_size"]));
      const body = workspaceIntent(info);
      expect(missing.data.organization_sizes).toContain(body.organization_size);
      const request = await client.call("manage_workspace", { action: "create", request_key, ...body });
      expect(request.status).toBe("approval_required");
      expect(request.written).toBe(false);
      await page.goto(String(request.data.approval_url));
      await expect(page).toHaveURL(world.baseURL + "/settings/connections");
      await expect(page.getByText(new RegExp(body.organization_size)).first()).toBeVisible();
      await page.locator("input[name=approval-password]").fill(password);
      await page.locator("button[value=approve]").click();
      await expect(page.getByText(/^Approved\. Ask the app/)).toBeVisible();
      const ref = { operation_ref: request.data.operation_ref };
      const result = await client.call("continue_operation", ref);
      expect(result.status).toBe("ok");
      expect(result.data.reauthorize).toBe(true);
      expect(await tools()).toEqual(["get_operation"]);
      const checked = await client.call("get_operation", ref);
      expect(checked.status).toBe("ok");
      expect(checked.written).toBe(false);
      await client.rejected("manage_workspace", { action: "create", request_key, ...body });
      await page.reload();
      await expect(page).toHaveURL(world.baseURL + "/settings/connections");
      await expect(page.getByText(/Complete\s*\(1\/1\)/).first()).toBeVisible();
      await expectWorkspaceLifecycle(db, email, info);
    },
    { real: true }
  );
});
