/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { expect, test } from "@playwright/test";

const e2e = path.resolve(import.meta.dirname, "..");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const inspector = path.resolve(e2e, "../tools/mcp-artifacts.mjs");

// This run has no global setup of its own. It inherits this selftest's disposable PostgreSQL server,
// creates fresh databases, opens only a data-free page and never creates accounts, tokens or grants.
const probe = `
import { test, expect } from "../../../fixtures/test";
import { writeFileSync } from "node:fs";

test("L1 (page) private failure", async ({ page, db, nerve }, info) => {
  const values = process.env.SYNTHETIC_VALUES.split(",");
  const body = values.join(" ");
  await db.query("CREATE TABLE artifact_probe (marker text)");
  await db.query("INSERT INTO artifact_probe VALUES ($1)", [body]);
  await page.setContent("<p>" + body + "</p>");
  await page.evaluate((value) => console.log(value), body);
  console.log(body);
  process.stderr.write(body);
  await fetch(nerve.baseURL + "/missing?code=" + values[0]);
  writeFileSync("started", JSON.stringify([db.name, info.workerIndex]));
  if (process.env.INTERRUPT_RUN) await new Promise(() => {});
  expect(body, body).toBe("intentionally different");
});
`;

// Exercise the real, isolated browser review too. A failure or worker interruption can
// happen while private content is on screen and before the owner takes a decision.
// Exercise both real handoff pages with synthetic users only. The upload
// request is intercepted after local reservation and before storage.
function handoffProbe(inbox: boolean) {
  return `
import {test,expect} from "../../../fixtures/test";
import {withConnection} from "../../../fixtures/connections";
import {decisionSample} from "../../../fixtures/mcp-approval";
import {seedInbox,inboxClient,planInbox} from "../../../fixtures/mcp-notifications";
import {writeFileSync} from "node:fs";

test("${inbox ? "L19" : "L21"} (page) private handoff failure",async({db,signedInPage},info)=>{
 await withConnection(db,async world=>{
 const values=process.env.SYNTHETIC_VALUES.split(",");
 const body=values.join(" ");
 const signature="?X-Amz-Signature="+values[2];
 const file={name:"private.txt",mimeType:"text/plain",buffer:Buffer.from(body)};
 let page;
 if(${inbox}){
 const sample=await seedInbox(world,info,values[3]);
 const client=await inboxClient(world,sample);
 const response=await client.call("get_notifications",{kind:"mentions"});
 expect(response.status).toBe("ok");
 const pending=await planInbox(client,"mentions");
 page=await signedInPage(sample.bob.tokens,world.baseURL);
 await page.goto(pending.link);
 }else{
 const {client,admin}=await decisionSample(world,info);
 const request=await client.call("attach_file",{parent:"WEB-1",purpose:"attachment",name:file.name,size:file.buffer.length,media_type:file.mimeType,request_key:"private-upload"});
 expect(request.status).toBe("approval_required");
 page=await signedInPage(admin.tokens,world.baseURL);
 await page.goto(String(request.data.approval_url));
 }
 await page.locator("button[value=approve]").click();
 const handoff=page.locator("button[value=handoff-${inbox ? "notifications" : "upload"}]");
 await expect(handoff).toBeVisible();
 if(!${inbox}){
 await page.locator("input[name=handoff-file]").setInputFiles(file);
 await page.route("**/handoff",async route=>{
 const response=await route.fetch();
 const receipt=await response.json();
 receipt.upload.url=world.baseURL+"/private-upload"+signature;
 await route.fulfill({response,json:receipt});
 });
 let resolve;
 const intercepted=new Promise(done=>{resolve=done});
 await page.route("**/private-upload?*",async route=>{
 resolve(route.request().postDataBuffer()?.equals(file.buffer)===true);
 await route.fulfill({status:403});
 });
 await handoff.click();
 expect(await intercepted).toBe(true);
 await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status","unknown");
 }
 await page.evaluate(v=>{document.querySelector("ol").append(v);console.log(v)},body+signature);
 console.log(body);
 process.stderr.write(body);
 writeFileSync("started",JSON.stringify([db.name,info.workerIndex]));
 if(process.env.INTERRUPT_RUN) await new Promise(()=>{});
 expect(body,body).toBe("intentionally different");
 },{real:true});
});
`;
}

function privateProbe(invitation: boolean) {
  return `
import {test,expect} from "../../../fixtures/test";
import {withConnection} from "../../../fixtures/connections";
import {password} from "../../../fixtures/auth";
import {hookCreationSample} from "../../../fixtures/assert/mcp-admin-hook";
import {invitationSample} from "../../../fixtures/assert/mcp-admin-member";
import {writeFileSync} from "node:fs";

test("${invitation ? "L25" : "L26"} (page) private handoff failure",async({db,signedInPage,webhookReceiver},info)=>{
 await withConnection(db,async world=>{
 const values=process.env.SYNTHETIC_VALUES.split(",");
 const body=values.join(" ");
 const {admin,answer}=${invitation ? 'await invitationSample(world,info,[values[1].toLowerCase()+"@team.test"])' : 'await hookCreationSample(world,info,webhookReceiver.url("/"+values[3]))'};
 const page=await signedInPage(admin.tokens,world.baseURL);
 await page.goto(String(answer.data.approval_url));
 await expect(page.locator("button[value=approve]")).toBeVisible();
 if(await page.locator("input[name=approval-password]").isVisible())await page.locator("input[name=approval-password]").fill(password);
 await page.locator("button[value=approve]").click();
 await page.locator("button[value=handoff-${invitation ? "invitations" : "webhook"}]").click();
 const material=page.getByTestId("handoff-${invitation ? "invite" : "secret"}");
 await expect(material).toBeVisible();
 expect((await material.inputValue()).length>40).toBe(true);
 await material.evaluate((field,markers)=>{field.value+=" "+markers;console.log(markers)},body);
 console.log(body);
 process.stderr.write(body);
 writeFileSync("started",JSON.stringify([db.name,info.workerIndex]));
 if(process.env.INTERRUPT_RUN) await new Promise(()=>{});
 expect(body,body).toBe("intentionally different");
 },{real:true});
});
`;
}

const approvalProbe = `
import { test, expect } from "../../../fixtures/test";
import { withConnection } from "../../../fixtures/connections";
import { decisionSample } from "../../../fixtures/mcp-approval";
import { writeFileSync } from "node:fs";

test("L9 (page) private approval failure", async ({ db, signedInPage }, info) => {
  await withConnection(db, async (world) => {
    const values = process.env.SYNTHETIC_VALUES.split(",");
    const body = values.join(" ");
    const sample = await decisionSample(world, info, values[3]);
    const pending = await sample.plan("approval-failure");
    const page = await signedInPage(sample.admin.tokens, world.baseURL);
    await page.goto(pending.link);
    await expect(page.locator('button[value="approve"]')).toBeVisible();
    await expect(page.locator("ol")).toContainText("WEB-1");
    await page.evaluate(value => {
      document.querySelector("ol").append(value);
      console.log(value);
    }, body);
    console.log(body);
    process.stderr.write(body);
    writeFileSync("started", JSON.stringify([db.name, info.workerIndex]));
    if (process.env.INTERRUPT_RUN) await new Promise(() => {});
    expect(body, body).toBe("intentionally different");
  }, {real:true});
});
`;

const ordinary = `
import { test, expect } from "../../fixtures/test";
import { writeFileSync } from "node:fs";
test("ordinary failure", async ({ db }, info) => {
  writeFileSync("adjacent", JSON.stringify([db.name, info.workerIndex]));
  expect(await db.query("SELECT to_regclass('artifact_probe') AS t")).toEqual([{t:null}]);
  throw new Error("ordinary failure reached");
});
`;

const config = `
import defaults from "../playwright.config";
const projects = defaults.projects.filter(project => ["chromium","mcp"].includes(project.name)).reverse();
export default {
  ...defaults, globalSetup: undefined, outputDir:process.cwd()+"/test-results", workers: 1,
  projects: projects.map(project => ({ ...project, dependencies: [] })),
};
`;

async function files(root: string) {
  return (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

async function scanned(file: string) {
  const scanner = spawn(process.execPath, [inspector, file, "--inspect"], { stdio: "ignore" });
  const [code] = await once(scanner, "close");
  return code === 0;
}

type Scenario =
  | "original"
  | "isolated"
  | "cancelled"
  | "approval"
  | "approval-cancelled"
  | "inbox"
  | "inbox-cancelled"
  | "file"
  | "file-cancelled"
  | "invite"
  | "invite-cancelled"
  | "webhook"
  | "webhook-cancelled";

// Never pass raw output through expect or an exception. Even a broken privacy guard must not
// turn this self-test into a way to put a deliberately unsafe report in the outer run's results.
async function scenario(kind: Scenario) {
  const onApproval = kind.startsWith("approval");
  const inbox = kind.startsWith("inbox"),
    onFile = kind.startsWith("file");
  const invite = kind.startsWith("invite"),
    webhook = kind.startsWith("webhook");
  const id = invite ? "L25" : webhook ? "L26" : onApproval ? "L9" : inbox ? "L19" : onFile ? "L21" : "L1";
  const interrupt = kind.endsWith("cancelled");
  const publishable = !interrupt && kind !== "original";
  const root = await mkdtemp(path.join(e2e, ".mcp-private-"));
  const markers = ["callback", "invitation", "secret", "content"].map(
    (field) => `M9_${"SENTINEL"}_${field}_${randomBytes(12).toString("hex")}`
  );
  try {
    await mkdir(path.join(root, "stories/mcp"), { recursive: true });
    await writeFile(
      path.join(root, "stories/mcp/probe-page.spec.ts"),
      invite || webhook
        ? privateProbe(invite)
        : onApproval
          ? approvalProbe
          : inbox || onFile
            ? handoffProbe(inbox)
            : probe
    );
    if (kind === "isolated") await writeFile(path.join(root, "stories/plain.spec.ts"), ordinary);
    await writeFile(
      path.join(root, "playwright.config.ts"),
      kind === "original"
        ? `
      import defaults from "../playwright.config";
      export default {...defaults, globalSetup:undefined, outputDir:process.cwd()+"/test-results", workers:1, testIgnore:[],
        reporter:[["list"],["html",{open:"never"}]], projects:[{name:"chromium"}]};
    `
        : config
    );
    const child = spawn(process.execPath, [cli, "test"], {
      cwd: root,
      env: {
        ...process.env,
        PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(root, "playwright-report"),
        SYNTHETIC_VALUES: markers.join(","),
        NERVE_E2E_ARTIFACT_RUN: "1-1-1",
        INTERRUPT_RUN: interrupt ? "yes" : "",
      },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
      killSignal: "SIGKILL",
    });
    const closed = once(child, "close");
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    if (interrupt) {
      while (child.exitCode === null && child.signalCode === null && !existsSync(path.join(root, "started")))
        await sleep(50);
      child.kill("SIGINT");
    }
    const [code] = await closed;
    expect(code).not.toBe(0);
    expect(existsSync(path.join(root, "started")), kind + " probe ran").toBe(true);
    const artifacts = await files(root);
    const names = artifacts.map((file) => path.basename(file));
    expect(names.includes("index.html"), kind + " actual HTML report").toBe(true);
    if (kind === "original") {
      expect(
        markers.every((marker) => output.includes(marker)),
        "unprotected terminal echoes all four values"
      ).toBe(true);
      expect(
        names.includes("trace.zip") && names.includes("database.sql") && names.some((name) => name.endsWith(".png"))
      ).toBe(true);
      for (const name of ["trace.zip", "database.sql", "index.html"]) {
        const original = artifacts.find((pathname) => path.basename(pathname) === name)!;
        expect(await scanned(original), "unprotected " + name).toBe(false);
      }
    } else {
      expect(
        markers.some((marker) => output.includes(marker)),
        "terminal"
      ).toBe(false);
      const [db, worker] = JSON.parse(await readFile(path.join(root, "started"), "utf8"));
      expect(db.startsWith("e2e_mcp_")).toBe(true);
      if (onApproval || inbox || onFile || invite || webhook) {
        expect(names.some((name) => /(?:database\.sql|trace\.zip|\.webm|\.png)$/.test(name))).toBe(false);
      }
      if (kind === "isolated") {
        const [other, otherWorker] = JSON.parse(await readFile(path.join(root, "adjacent"), "utf8"));
        expect(db).not.toBe(other);
        expect(otherWorker).toBeGreaterThan(worker);
        expect(output.includes("ordinary failure reached")).toBe(true);
        expect(names.includes("database.sql") && names.includes("trace.zip")).toBe(true);
      }
      for (const file of artifacts) {
        const data = await readFile(file);
        expect(
          markers.some((marker) => data.includes(marker)),
          "raw report or artifact"
        ).toBe(false);
      }
      expect(await scanned(root), "inspect inline HTML, trace and nested reports even after cancellation").toBe(true);
      expect(artifacts.some((file) => file.includes("test-results-mcp") && !file.endsWith(".last-run.json"))).toBe(
        false
      );
    }
    const checked = spawn(process.execPath, [inspector, root], {
      stdio: "ignore",
      env: { ...process.env, NERVE_E2E_ARTIFACT_RUN: "1-1-1" },
    });
    const [checkedCode] = await once(checked, "close");
    expect(checkedCode === 0, "upload only a completed, sanitized run").toBe(publishable);
    const published = (await files(root)).filter((file) => file.includes("/verified-"));
    expect(published.length).toBe(publishable ? 1 : 0);
    if (publishable) {
      const report = JSON.parse(await readFile(published[0]!, "utf8"));
      expect(
        report.tests.some(
          (row: { id: string; status: string; assertions: number }) =>
            row.id === id && row.status === "failed" && row.assertions > 0
        )
      ).toBe(true);
      expect(await scanned(published[0]!)).toBe(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("MCP artifacts: failure, a neighbouring ordinary failure and cancellation", async () => {
  test.setTimeout(220_000);
  for (const kind of ["original", "isolated", "cancelled"] as const) await scenario(kind);
});

test("MCP artifacts: an open approval on failure and cancellation", async () => {
  test.setTimeout(180_000);
  for (const kind of ["approval", "approval-cancelled"] as const) await scenario(kind);
});

for (const kind of ["inbox", "file", "invite", "webhook"] as const) {
  test("MCP artifacts: " + kind + " handoff failure and cancellation", async () => {
    test.setTimeout(180000);
    await scenario(kind);
    await scenario(`${kind}-cancelled`);
  });
}

test("MCP projects: the default collects both versions, all three browsers collect only the page", async () => {
  const root = await mkdtemp(path.join(e2e, ".mcp-private-"));
  try {
    const dir = path.join(root, "stories/mcp");
    await mkdir(dir, { recursive: true });
    for (const kind of ["page", "API"]) {
      await writeFile(
        path.join(dir, `l1-${kind}.spec.ts`),
        `import {test} from "../../../fixtures/test";test("L1 (${kind}) synthetic",async()=>{});`
      );
    }
    for (const name of ["playwright.config", "playwright.browsers.config"]) {
      await writeFile(
        path.join(root, "playwright.config.ts"),
        `import base from "../${name}";export default {...base,globalSetup:undefined,projects:base.projects.filter(p=>!["selftests","s3-fixture"].includes(p.name)).map(p=>({...p,dependencies:[]}))};`
      );
      const result = await promisify(execFile)(
        process.execPath,
        [cli, "test", "--list", "--reporter=../fixtures/browser-list.ts"],
        { cwd: root }
      );
      const rows: { private: boolean; project: string; story: string; browser: string }[] = JSON.parse(result.stdout);
      expect(rows.every((row) => row.private)).toBe(true);
      if (name === "playwright.config") expect(rows.map((row) => row.project)).toEqual(["mcp", "mcp"]);
      else {
        expect(rows.every((row) => row.story.includes("(page)"))).toBe(true);
        expect(rows.map((row) => row.browser).toSorted()).toEqual(["chromium", "firefox", "webkit"]);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
