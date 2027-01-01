import { observe } from "./mcp-proof";
import { randomBytes, createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import type { components } from "@nerve/api-client";
import { expect, test, type Page } from "@playwright/test";
import { withSecureLoopback } from "./mcp-https";

import { createApi } from "./api";
import type { AuthTokens } from "./auth";
import type { Database } from "./db";
import { sharedS3 } from "./s3";
import { startNerve } from "./server";

const receiver = "https://agent.example/callback";
const defaultClientID = "browser-test";
const random = () => randomBytes(32).toString("base64url");
type Choice = components["schemas"]["ConsentChoice"];
type View = components["schemas"]["ConsentView"];
type Probe = { projects: string[]; writable: string[]; ownOnly: string[] };
type Options = {
  name?: string;
  replace?: { id: string; version: number };
  keep?: boolean;
  readOnly?: boolean;
  daily?: boolean;
};

async function reserveAddress() {
  const socket = createServer();
  await new Promise<void>((resolve, reject) => socket.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  if (!address || typeof address === "string") throw new Error("no loopback listener");
  return "127.0.0.1:" + address.port;
}

// Each authorization request owns its own verifier, state and callback. The
// simulated external client never follows a redirect to the public network.
export function connectionClient(baseURL: string, clientID = defaultClientID) {
  const api = createApi(baseURL);
  api.use({
    onResponse({ request, response }) {
      if (response.ok && request.headers.get("authorization")?.startsWith("Bearer nrv_pat_")) observe("pat");
    },
  });
  const resource = baseURL + "/api/mcp";
  const exchanges = new Map<string, string>();
  const refresh = new Map<string, string>();
  let cookie = "";
  async function start(scope = "nerve.read nerve.collaborate") {
    const state = random(),
      verifier = random();
    exchanges.set(state, verifier);
    const query = new URLSearchParams({
      state,
      response_type: "code",
      client_id: clientID,
      redirect_uri: receiver,
      resource,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      scope,
    });
    return baseURL + "/api/oauth/authorize?" + query;
  }
  async function open(scope?: string) {
    const r = await fetch(await start(scope), { redirect: "manual", headers: { cookie } });
    expect(r.status).toBe(303);
    cookie = r.headers.get("set-cookie")!.split(";")[0]!;
    const location = new URL(r.headers.get("location")!);
    expect(location.origin + location.pathname).toBe(baseURL + "/settings/connections/authorize");
    return new URLSearchParams(location.hash.slice(1)).get("request")!;
  }
  function signIn(email: string, password: string) {
    return fetch(baseURL + "/api/v0/auth/login", {
      method: "POST",
      headers: { Origin: baseURL, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      redirect: "manual",
    });
  }
  async function management(token: string, endpoint: string, body?: unknown) {
    const response = await fetch(baseURL + "/api/v0/me/" + endpoint, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: baseURL,
        Cookie: cookie,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    if (response.ok && !token.startsWith("nrv_pat_")) observe("session");
    return response;
  }
  async function present(token: string, handle: string) {
    const r = await management(token, "consents", { handle });
    expect(r.status).toBe(200);
    return (await r.json()) as View;
  }
  function validate(raw: string, denied = false) {
    const callback = new URL(raw);
    expect(callback.origin + callback.pathname).toBe(receiver);
    const query = callback.searchParams;
    expect(query.getAll("iss")).toEqual([baseURL]);
    const verifier = exchanges.get(query.get("state")!);
    expect(!!verifier && query.getAll("state").length === 1).toBe(true);
    expect(query.getAll("code").length).toBe(denied ? 0 : 1);
    expect(query.get("error")).toBe(denied ? "access_denied" : null);
    return { code: query.get("code")!, code_verifier: verifier! };
  }
  async function exchange(body: Record<string, string>) {
    const response = await fetch(baseURL + "/api/oauth/token", {
      method: "POST",
      body: new URLSearchParams({ resource, client_id: clientID, ...body }),
    });
    if (response.ok) observe("protocol");
    return response;
  }
  async function redeem(raw: string, persistent = true) {
    const r = await exchange({ grant_type: "authorization_code", redirect_uri: receiver, ...validate(raw) });
    expect(r.status).toBe(200);
    const tokens = (await r.json()) as { access_token: string; refresh_token?: string };
    expect(Boolean(tokens.access_token)).toBe(true);
    expect(Boolean(tokens.refresh_token)).toBe(persistent);
    if (tokens.refresh_token) refresh.set(tokens.access_token, tokens.refresh_token);
    return tokens.access_token;
  }
  async function receive(page: Page) {
    await page.route(receiver + "?*", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<title>Returned</title>" })
    );
  }
  async function approve(user: Page | AuthTokens, workspaceID: string, projects: string[], options: Options = {}) {
    const name = options.name ?? "Studio";
    if ("access_token" in user) {
      const token = user.access_token,
        handle = await open(),
        view = await present(token, handle);
      const choice: Choice = {
        workspace_id: workspaceID,
        projects,
        name,
        rights: ["C.context", "R.issue", ...(options.readOnly ? [] : ["W.update"])],
        all_projects: false,
        future_read: false,
        persistent: true,
        snapshot: view.snapshot,
        keep_existing: !!options.keep,
        replace_id: options.replace?.id,
        replace_version: options.replace?.version,
      };
      const r = await management(token, "consents/decision", {
        handle,
        choice,
        allow: true,
        decision_token: view.decision_token,
      });
      expect(r.status).toBe(200);
      return redeem(((await r.json()) as { redirect: string }).redirect);
    }
    await receive(user);
    await user.goto(await start());
    await user.locator("[name=workspace_id]").selectOption(workspaceID);
    for (const id of projects) await user.locator('[name=project][value="' + id + '"]').check();
    if (options.daily) await user.locator("button[value=daily]").click();
    if (!options.readOnly) await user.locator('[name="W.update"]').check();
    if (options.replace) await user.locator('[name=replace_id][value="' + options.replace.id + '"]').check();
    if (options.keep) await user.locator("[name=keep_existing]").check();
    await user.locator("[name=name]").fill(name);
    await user.locator("[name=persistent]").check();
    await user.locator("button[value=allow]").click();
    await user.waitForURL(receiver + "?*");
    return redeem(user.url());
  }
  async function access(token: string) {
    const r = await fetch(resource, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: "{}",
    });
    if (r.ok) observe("protocol");
    const result: Probe = r.ok ? ((await r.json()) as Probe) : { projects: [], writable: [], ownOnly: [] };
    return { status: r.status, ...result };
  }
  return {
    baseURL,
    api,
    resource,
    start,
    open,
    present,
    management,
    signIn,
    access,
    approve,
    exchange,
    refresh,
    receive,
    validate,
    redeem,
  };
}

export async function withConnection(
  db: Database,
  play: (world: ReturnType<typeof connectionClient>) => Promise<void>,
  features: { dcr?: boolean; cimd?: boolean; real?: boolean; s3?: boolean } = {}
) {
  const root = await mkdtemp(path.join(tmpdir(), "nerve-private-"));
  const storage = features.s3 ? sharedS3() : undefined;
  try {
    const bucket = await storage?.createBucket();
    const driver: Record<string, string> = {};
    if (bucket) {
      const { connection: c } = bucket;
      const access = path.join(root, "access"),
        secret = path.join(root, "secret");
      await writeFile(access, c.access_key_id, { mode: 0o600 });
      await writeFile(secret, c.secret_access_key, { mode: 0o600 });
      Object.assign(driver, {
        NERVE_FILES__DRIVER: "s3",
        NERVE_FILES__S3__ENDPOINT: c.endpoint,
        NERVE_FILES__S3__REGION: c.region,
        NERVE_FILES__S3__BUCKET: c.bucket,
        NERVE_FILES__S3__PREFIX: c.prefix,
        NERVE_FILES__S3__PATH_STYLE: "true",
        NERVE_FILES__S3__ACCESS_KEY_ID_FILE: access,
        NERVE_FILES__S3__SECRET_ACCESS_KEY_FILE: secret,
      });
    }
    const addr = await reserveAddress();
    const clients = path.join(root, "clients.json");
    await writeFile(
      clients,
      JSON.stringify(
        [defaultClientID, "other-test"].map((client_id) => ({
          client_id,
          client_name: "Studio",
          multiple: true,
          redirect_uris: [receiver],
          token_endpoint_auth_method: "none",
          scopes: ["nerve.read", "nerve.collaborate", ...(features.real ? ["nerve.delegate"] : [])],
        }))
      ),
      { mode: 0o600 }
    );
    async function run(origin: string) {
      const nerve = await startNerve(
        db.url,
        path.join(root, "private.log"),
        {
          ...driver,
          NERVE_SERVER__ADDR: addr,
          NERVE_MCP__ENABLED: "true",
          NERVE_MCP__PUBLIC_URL: origin,
          NERVE_MCP__ALLOW_LOOPBACK: "true",
          NERVE_MCP__CLIENTS_FILE: clients,
          ...(features.cimd ? { NERVE_MCP__CIMD: "true" } : {}),
          ...(features.dcr ? { NERVE_MCP__DCR_REDIRECT_URIS: receiver } : {}),
        },
        {
          silent: true,
          ...(features.real ? {} : { program: path.resolve(import.meta.dirname, "../../bin/mcpfixture") }),
        }
      );
      try {
        await bucket?.cors(origin);
        await play(connectionClient(origin));
      } finally {
        await nerve.stop();
      }
    }
    if (test.info().project.name === "mcp-webkit") {
      await withSecureLoopback(root, Number(new URL("http://" + addr).port), async (origin) => {
        if (!bucket) return run(origin);
        // WebKit blocks an HTTP PUT from this secure page. Preserve the signed
        // Host and trust only the extra loopback certificate in this Go child.
        const dir = await mkdtemp(path.join(root, "storage-"));
        await withSecureLoopback(dir, Number(new URL(bucket.connection.endpoint).port), async (endpoint) => {
          driver.NERVE_FILES__S3__ENDPOINT = endpoint;
          driver.SSL_CERT_FILE = path.join(dir, "local.crt");
          await run(origin);
        });
      });
    } else {
      await run("http://" + addr);
    }
  } finally {
    await Promise.all([storage?.close(), rm(root, { recursive: true, force: true })]);
  }
}
