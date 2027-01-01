import { generateKeyPairSync } from "node:crypto";
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { test as base, expect, type TestInfo } from "@playwright/test";

import { emailFor, password } from "./auth";
import {
  composeFile,
  composeProject,
  type ComposeProject,
  deviate,
  expectListedStopped,
  expectNothingLeft,
  initdbLocale,
  keyFile,
  linuxSudo,
  loggedConfiguration,
  projectDb,
  projectPrefix,
  releaseImage,
  removeProject,
  run,
  sudoN,
  writeKey,
} from "./compose-project";
import type { Database } from "./db";
import { pickHostPort } from "./host-port";
import { privateProject, privateTest, privateWorker } from "./mcp-privacy";
import { readmeSteps } from "./readme";
import { storyContext } from "./story-context";

// nerve installed as README's 安装（示例 compose） says, on a copy of deploy/compose.yaml in a project directory of its own
// (M8 P7b spec §2.6, R4, R13), and backed up and restored as its 备份与恢复 says for the example compose (§2.10, R14). The
// image is NERVE_RELEASE_IMAGE, else (not on CI) this machine's nerve:<NERVE_VERSION>-<arch> that make dist and make
// image built: on CI deploy/release-inputs.sh gives it, in release-build.yml's runtime the image that job builds and in
// its runtime-release the release's (M8 P7c spec §2.12). Before it runs anything, the fixture checks that the commands
// it runs are in README's install block, and those of a backup and a restore in its compose-backup block, in order
// (fixtures/readme.ts); the key is made by Node's crypto (openssl genpkey's format, which D2 holds README to),
// and README's .env line, key lines, three checks after the install and the whole compose-backup block (its umask 077
// before each backup line, its compose.override.yaml that starts a restore with deliveries off) run as README writes
// them. compose runs as it is, with no published database port: the database is read through docker compose exec's
// psql.

/** The install block's commands the fixture runs or checks, in README's order. */
const installSteps = [
  ["keyMode", `chmod 600 ${keyFile}`, /\bchmod 600 nerve-jwt\.pem(?=\s|$)/],
  ["keyOwner", `chown 65532:65532 ${keyFile}`, /\bchown 65532:65532 nerve-jwt\.pem(?=\s|$)/],
  ["env", "the line that writes .env", /(?:^|\s)>>?\s*\.env(?=\s|$)/],
  ["envMode", "chmod 600 .env", /\bchmod 600 \.env(?=\s|$)/],
  ["up", "docker compose up -d --wait", /\bdocker compose up -d --wait(?=\s|$)/],
  [
    "account",
    "docker compose run --rm -T nerve users create --email",
    /\bdocker compose run --rm -T nerve users create --email\b/,
  ],
  ["locale", "psql reading pg_database's datctype", /\bpsql\b.*\bdatctype\b.*\bpg_database\b/],
  ["ready", "curl …/readyz", /\bcurl\b.*\/readyz\b/],
  ["logs", "docker compose logs nerve", /\bdocker compose logs nerve(?=\s|$)/],
  ["stop", "docker compose stop", /\bdocker compose stop(?=\s|$)/],
] as const;
const install = () => readmeSteps("install", installSteps);

/** The compose-backup block's commands, all of which the fixture runs as README writes them, in README's order. */
const backupSteps = [
  ["umask", "umask 077", /^umask 077$/],
  ["mkdir", "mkdir -p backup", /\bmkdir -p backup(?=\s|$)/],
  ["dump", "docker compose exec -T db pg_dump … > backup/nerve.dump", /\bpg_dump\b.*>\s*backup\/nerve\.dump$/],
  ["files", "docker run … tar … > backup/nerve-files.tar", /\bdocker run\b.*\btar\b.*>\s*backup\/nerve-files\.tar$/],
  ["keep", "sudo cp -p nerve-jwt.pem .env backup/", /\bsudo cp -p nerve-jwt\.pem \.env backup\/$/],
  ["db", "docker compose up -d --wait db", /\bdocker compose up -d --wait db$/],
  ["restore", "docker compose exec -T db pg_restore … < nerve.dump", /\bpg_restore\b.*<\s*nerve\.dump$/],
  ["create", "docker compose create nerve", /\bdocker compose create nerve$/],
  ["unpack", "docker run -i … tar … < nerve-files.tar", /\bdocker run\b.*\btar\b.*<\s*nerve-files\.tar$/],
  [
    "off",
    "printf … NERVE_WEBHOOK__DELIVERY_ENABLED … > compose.override.yaml",
    /\bNERVE_WEBHOOK__DELIVERY_ENABLED\b.*>\s*compose\.override\.yaml$/,
  ],
  ["up", "docker compose up -d --wait", /\bdocker compose up -d --wait$/],
  [
    "on",
    "rm compose.override.yaml && docker compose up -d --wait",
    /^rm compose\.override\.yaml && docker compose up -d --wait$/,
  ],
] as const;
const backupLines = () => readmeSteps("compose-backup", backupSteps);

/** README's compose-backup block's backup lines run on an installation: its backup/ and what the restore needs. */
interface Backup {
  /** The backup/ directory: nerve.dump, nerve-files.tar, .env and the key. */
  readonly dir: string;
  /** The members of backup/nerve-files.tar, as tar -t lists them. */
  readonly members: string[];
  /** The project backed up, which must be gone before a restore (one compose project at a time). */
  readonly project: string;
  /** The signing key's bytes, kept by the fixture where README's sudo cp -p does not run (not Linux, or no sudo -n). */
  readonly key: string;
  /** The host port of the project's .env (NERVE_PORT), which the restore's copy of .env keeps. */
  readonly port: number;
}

/** A compose installation that README's steps made: what the tests read it with. */
interface Installed {
  readonly baseURL: string;
  /** The first account's address; its password is fixtures/auth.ts's. */
  readonly email: string;
  /** The installation's database, through docker compose exec's psql: rows as JSON, $1… bound as psql variables. */
  readonly db: Pick<Database, "query">;
  /** The locale compose initialized the database with. */
  readonly locale: string;
  /** The labels of the image installed. */
  readonly image: { readonly version: string; readonly commit: string };
  /** The configuration nerve logged first. */
  readonly configuration: Record<string, unknown>;
  /**
   * The project's compose, shell and directory: for README's compose.override.yaml and an up of nerve (M8 P7c spec
   * §2.11), and for README's lines that look at an installation.
   */
  readonly project: Pick<ComposeProject, "compose" | "shell" | "dir">;
  /** Runs the compose-backup block's backup lines in the project's directory, as README writes them. */
  backUp(): Promise<Backup>;
  /** README's docker compose stop, then down -v: the project and its volumes are gone. */
  remove(): Promise<void>;
}

/** A backup restored into a new project by the compose-backup block's restore lines, with deliveries off. */
interface Restored {
  readonly baseURL: string;
  readonly db: Pick<Database, "query">;
  /** The configuration nerve logged first on starting from the restored data. */
  readonly configuration: Record<string, unknown>;
  /** README's rm compose.override.yaml && docker compose up -d --wait: the configuration nerve logged. */
  deliveriesOn(): Promise<Record<string, unknown>>;
  /** README's install step 8: docker compose stop, then docker compose up -d --wait. */
  restart(): Promise<void>;
}

// A project's directory holds what compose bind-mounts (the key), so it is a new one under os.tmpdir(), never under the
// test's output: Playwright deletes and makes e2e/test-results again as each run starts, and Docker Desktop's file
// sharing then does not see new names under it ("bind source path does not exist", found at M8 P7b's mid checkpoint).
// The attachments stay in the test's output.
const projectDir = () => mkdtempSync(path.join(tmpdir(), projectPrefix));

async function backUp(project: ComposeProject, key: string, port: number, info: TestInfo): Promise<Backup> {
  const lines = backupLines();
  const dir = path.join(project.dir, "backup");
  // each backup line in one sh after README's umask 077, as in the shell of a person who runs the block
  const shell = (line: string, timeout?: number) => project.shell(`${lines.umask}\n${line}`, timeout);
  await shell(lines.mkdir);
  await shell(lines.dump);
  await shell(lines.files, 120_000);
  if (await linuxSudo()) await shell(sudoN(lines.keep));
  else {
    copyFileSync(path.join(project.dir, ".env"), path.join(dir, ".env"));
    writeFileSync(path.join(dir, keyFile), key);
    deviate(
      info,
      "backup: .env copied and the key written from its kept bytes, not by README's sudo cp -p (Linux, sudo -n)"
    );
  }
  const members = (await run("tar", ["-tf", path.join(dir, "nerve-files.tar")])).split("\n").filter(Boolean);
  return { dir, members, project: project.name, key, port };
}

/** Makes the account of email on an installation, by README's users create. */
export async function createAccount(project: Pick<ComposeProject, "compose">, email: string): Promise<void> {
  await project.compose(["run", "--rm", "-T", "nerve", "users", "create", "--email", email], `${password}\n`);
}

/** Makes n accounts on an installation (createAccount), and gives their addresses. */
export async function createAccounts(
  project: Pick<ComposeProject, "compose">,
  info: TestInfo,
  label: string,
  n: number
): Promise<string[]> {
  const emails = Array.from({ length: n }, (_, k) => emailFor(info, `${label}-${k + 1}`));
  // compose runs one users create at a time, as a person would
  for (const email of emails) await createAccount(project, email);
  return emails;
}

export const composeTest = base.extend<{
  installed: Installed;
  restore: (backup: Backup) => Promise<Restored>;
  privacy: void;
}>({
  context: storyContext,
  privacy: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright fixture signature
    async ({}, use, info) => {
      if (!privateProject(info.project.name)) return use();
      await privateWorker(() => privateTest(info, use));
    },
    { auto: true },
  ],
  installed: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    async ({}, use, info) => {
      const lines = install();
      expect(lines.ready, "README's /readyz check, whose port 8080 the fixture swaps for its own").toContain(":8080/");
      const image = await releaseImage();
      const composeText = readFileSync(composeFile, "utf8");
      const locale = initdbLocale(composeText);
      const project = composeProject(projectDir());
      const errors: unknown[] = [];
      let up = false;
      try {
        await expectNothingLeft(project.name);
        // README step 2: compose.yaml (deploy/compose.yaml, byte for byte) and the signing key in one directory
        copyFileSync(composeFile, path.join(project.dir, "compose.yaml"));
        const key = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();
        await writeKey(project, key, lines, info);
        // README step 3: the password in .env, then the image (step 1) and a port of the test's
        await project.shell(lines.env);
        const port = await pickHostPort();
        appendFileSync(path.join(project.dir, ".env"), `NERVE_IMAGE=${image.name}\nNERVE_PORT=${port}\n`);
        await project.shell(lines.envMode);
        // README steps 4 and 5
        up = true;
        await project.compose(["up", "-d", "--wait", "--wait-timeout", "180"], undefined, 200_000);
        const email = emailFor(info, "owner");
        await createAccount(project, email);
        // README step 6: the three checks after the install, as README writes them, on the test's port
        expect((await project.shell(lines.locale)).trim(), `README's check: ${lines.locale}`).toBe(
          `${locale}|${locale}`
        );
        const ready = lines.ready.replace(":8080/", `:${port}/`);
        expect(JSON.parse(await project.shell(ready)), `README's check: ${ready}`).toEqual({ status: "ok" });
        const configuration = loggedConfiguration(await project.shell(lines.logs));
        expect(configuration, `README's check: ${lines.logs}`).toMatchObject({
          env: "prod",
          database: { auto_migrate: false },
        });
        await use({
          baseURL: `http://127.0.0.1:${port}`,
          email,
          db: projectDb(project),
          locale,
          image: { version: image.version, commit: image.revision },
          configuration,
          project: { compose: project.compose, shell: project.shell, dir: project.dir },
          backUp: () => backUp(project, key, port, info),
          remove: async () => {
            await project.shell(lines.stop, 120_000);
            await project.down();
            up = false;
          },
        });
      } catch (error) {
        errors.push(error);
      } finally {
        const failed = errors.length > 0 || info.status !== info.expectedStatus;
        errors.push(...(await removeProject(project, info, { up, failed, prefix: "compose" })));
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, "compose fixture and its cleanup failed");
    },
    // up --wait waits at most 180 s for nerve's health; down waits up to compose's 45 s stop_grace_period
    { timeout: 360_000 },
  ],
  restore: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    async ({}, use, info) => {
      const made: { project: ComposeProject; up: boolean }[] = [];
      const errors: unknown[] = [];
      try {
        await use(async (backup) => {
          if (made.length > 0) throw new Error("one restore per test: one compose project at a time");
          const lines = backupLines();
          const installLines = install();
          // one compose project at a time: what the new one reads can only come from the backup
          await expectNothingLeft(backup.project);
          const project = composeProject(projectDir());
          const entry = { project, up: false };
          made.push(entry);
          await expectNothingLeft(project.name);
          // a new directory with compose.yaml and the backup's four files: the key by sudo cp -p as README's comment
          // says on Linux (65532's, mode 600, kept; review M5), elsewhere written again from its bytes as the install
          // block says
          copyFileSync(composeFile, path.join(project.dir, "compose.yaml"));
          if (await linuxSudo()) await run("sudo", ["-n", "cp", "-p", path.join(backup.dir, keyFile), project.dir]);
          else {
            await writeKey(project, backup.key, installLines, info);
            deviate(
              info,
              "restore: the key written from its kept bytes, not by sudo cp -p from backup/ (Linux, sudo -n)"
            );
          }
          for (const file of [".env", "nerve.dump", "nerve-files.tar"]) {
            copyFileSync(path.join(backup.dir, file), path.join(project.dir, file));
          }
          entry.up = true;
          await project.shell(lines.db, 200_000);
          await project.shell(lines.restore, 120_000);
          await project.shell(lines.create);
          await project.shell(lines.unpack, 120_000);
          await project.shell(lines.off);
          await project.shell(lines.up, 200_000);
          return {
            baseURL: `http://127.0.0.1:${backup.port}`,
            db: projectDb(project),
            configuration: loggedConfiguration(await project.shell(installLines.logs)),
            deliveriesOn: async () => {
              await project.shell(lines.on, 200_000);
              return loggedConfiguration(await project.shell(installLines.logs));
            },
            restart: async () => {
              await project.shell(installLines.stop, 120_000);
              await expectListedStopped(project);
              await project.shell(installLines.up, 200_000);
            },
          };
        });
      } catch (error) {
        errors.push(error);
      } finally {
        const failed = errors.length > 0 || info.status !== info.expectedStatus;
        const [entry] = made;
        if (entry)
          errors.push(...(await removeProject(entry.project, info, { up: entry.up, failed, prefix: "restored" })));
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, "compose restore fixture and its cleanup failed");
    },
    { timeout: 360_000 },
  ],
});
