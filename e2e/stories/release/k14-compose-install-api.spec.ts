import { readFileSync } from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

import { createApi, createWorkspace } from "../../fixtures/api";
import { expectInstalled } from "../../fixtures/assert/deployment";
import { bearer, login } from "../../fixtures/auth";
import { composeTest as test } from "../../fixtures/compose";
import { logConfigs } from "../../fixtures/compose-project";

// K14's API version (M8 design §2 K14; M8 P7b spec §2.6): README's install steps on the example compose take an empty
// database to a signed-in account and its first workspace. It runs through playwright.release-compose.config.ts only,
// on an image make image built (NERVE_RELEASE_IMAGE, by default nerve:<NERVE_VERSION>-<arch>): the default stories and
// ci.yml leave it out; it runs locally at checkpoints and on a Linux runner in release-build.yml's runtime (check runs,
// with the image that job builds) and runtime-release (the upload path, with the release's image) (M8 P7b spec R13,
// M8 P7c spec §2.12).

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

  // The version and the commit the image's labels give, which make image and make dist took from the same build.
  const instance = await api.GET("/api/v0/instance");
  expect(instance.response.status).toBe(200);
  expect({ version: instance.data?.version, commit: instance.data?.commit }).toEqual(installed.image);

  // Production as the image sets it: sign-up closed, migrations by the migrate service only.
  expect(installed.configuration).toMatchObject({
    env: "prod",
    database: { auto_migrate: false },
    auth: { signup_enabled: false },
  });

  // README's 日志: at most five files of 10 MB for each container, so an installation left running does not fill its disk.
  const kept = { Type: "json-file", Config: { "max-size": "10m", "max-file": "5" } };
  expect(await logConfigs(installed.project), "how much of each container's log Docker keeps").toEqual({
    db: kept,
    migrate: kept,
    nerve: kept,
  });

  // The password nerve has opens the role nerve only: whoever takes nerve over cannot sign in as the superuser with it.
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

  await expectInstalled(installed.db, {
    email: installed.email,
    slug: "installed",
    name: "Installed",
    locale: installed.locale,
  });
});
