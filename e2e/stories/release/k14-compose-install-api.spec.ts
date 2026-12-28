import { readFileSync } from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

import { createApi, createWorkspace } from "../../fixtures/api";
import { expectInstalled } from "../../fixtures/assert/deployment";
import { bearer, login } from "../../fixtures/auth";
import { composeTest as test } from "../../fixtures/compose";
import { hostConfigs } from "../../fixtures/compose-project";
import { readmeSteps } from "../../fixtures/readme";

// K14's API version (M8 design §2 K14; M8 P7b spec §2.6): README's install steps on the example compose take an empty
// database to a signed-in account and its first workspace. It runs through playwright.release-compose.config.ts only,
// on an image make image built (NERVE_RELEASE_IMAGE, by default nerve:<NERVE_VERSION>-<arch>): the default stories and
// ci.yml leave it out; it runs locally at checkpoints and on a Linux runner in release-build.yml's runtime (check runs,
// with the image that job builds) and runtime-release (the upload path, with the release's image) (M8 P7b spec R13,
// M8 P7c spec §2.12).

/** README's 反向代理: how to tell what nerve sees of a proxy on the host in front of the example compose. */
const proxySteps = [
  ["warning", "docker compose logs nerve | grep …", /\bdocker compose logs nerve \| grep\b/],
  ["gateway", "docker inspect -f … .Gateway …", /\bdocker inspect -f\b.*\.Gateway\b/],
] as const;

test("K14 (API): following README, the example compose takes an empty database to a signed-in account and its first workspace", async ({
  installed,
}) => {
  const api = createApi(installed.baseURL);
  const token = (await login(api, installed.email)).access_token;
  const workspace = await createWorkspace(api, token, { name: "Installed", slug: "installed" });
  const read = await api.GET("/api/v0/workspaces/{slug}", {
    params: { path: { slug: "installed" } },
    headers: bearer(token),
  });
  expect(read.response.status, JSON.stringify(read.error)).toBe(200);
  expect(read.data).toMatchObject({ id: workspace.id, slug: "installed", name: "Installed", role: 20 });

  await test.step("The version and the commit the image's labels give", async () => {
    // Which make image and make dist took from the same build.
    const instance = await api.GET("/api/v0/instance");
    expect(instance.response.status).toBe(200);
    expect({ version: instance.data?.version, commit: instance.data?.commit }).toEqual(installed.image);
  });

  await test.step("Production as the image sets it: sign-up closed, migrations by the migrate service only", async () => {
    expect(installed.configuration).toMatchObject({
      env: "prod",
      database: { auto_migrate: false },
      auth: { signup_enabled: false },
    });
  });

  await test.step("README's 日志: at most five files of 10 MB for each container", async () => {
    // So an installation left running does not fill its disk. Docker adds the log options of the host's
    // daemon.json to them, if it has any. nerve's own two containers write to the files' volume only, and have no
    // capability nor a way to one: whoever takes nerve over has no more than it.
    const kept = {
      LogConfig: { Type: "json-file", Config: expect.objectContaining({ "max-size": "10m", "max-file": "5" }) },
    };
    const limited = { ReadonlyRootfs: true, CapDrop: ["ALL"], SecurityOpt: ["no-new-privileges:true"] };
    expect(await hostConfigs(installed.project), "each container's log and rights").toMatchObject({
      db: kept,
      migrate: { ...kept, ...limited },
      nerve: { ...kept, ...limited },
    });
  });

  await test.step("The password nerve has opens the role nerve only", async () => {
    // Whoever takes nerve over cannot sign in as the superuser with it.
    const secret = readFileSync(path.join(installed.project.dir, ".env"), "utf8").match(
      /^NERVE_DB_PASSWORD=(\w+)$/m
    )?.[1];
    const signIn = (role: string) =>
      installed.project.compose([
        "exec",
        "-T",
        "db",
        "psql",
        `postgres://${role}:${secret}@db/nerve`,
        "-Atc",
        "SELECT user",
      ]);
    expect((await signIn("nerve")).trim(), "signed in over the network with nerve's password").toBe("nerve");
    await expect(signIn("postgres"), "the superuser, with nerve's password").rejects.toThrow(
      'password authentication failed for user "postgres"'
    );
  });

  const proxy = readmeSteps("compose-proxy", proxySteps);
  const gateway =
    await test.step("To nerve a proxy on this host, which connects to the published port, is the gateway of compose's network", async () => {
      // README's two lines run as it writes them, the one that finds nerve's warning and the one that prints the
      // address to trust.
      const forwarded = await fetch(`${installed.baseURL}/api/v0/instance`, {
        headers: { "X-Forwarded-For": "203.0.113.7" },
      });
      expect(forwarded.status, "a request with X-Forwarded-For, as a proxy sends it").toBe(200);
      const gateway = (await installed.project.shell(proxy.gateway)).trim();
      expect(gateway, `README's ${proxy.gateway}`).toMatch(/^\d+(?:\.\d+){3}$/);
      return gateway;
    });
  await test.step("Docker takes in what a container writes a moment later", async () => {
    // And until then README's grep finds nothing and exits 1
    await expect
      .poll(() => installed.project.shell(proxy.warning).catch(String), { message: `README's ${proxy.warning}` })
      .toContain(`"peer":"${gateway}"`);
    await expectInstalled(installed.db, {
      email: installed.email,
      slug: "installed",
      name: "Installed",
      locale: installed.locale,
    });
  });
});
