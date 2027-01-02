import { observe } from "../mcp-proof";
import type { ConnectionSummary, Connections } from "@nerve/api-client";
import { expect, type TestInfo } from "@playwright/test";

import { createProject, createWorkspace, slugFor } from "../api";
import { connectionClient } from "../connections";
import { person } from "../people";

const receiver = "https://agent.example/callback";
const remote = "https://agent.example/client.json";
type Client = ReturnType<typeof connectionClient>;

// Discover from the actual 401. Never fetch a URL from a response before
// checking that it belongs to this worker's private loopback service.
export async function expectClientBinding(client: Client, dynamic: boolean) {
  observe(1);
  const { baseURL, resource } = client;
  const challenge = await fetch(resource, { method: "POST", redirect: "manual" });
  expect(challenge.status).toBe(401);
  observe("protocol");
  const bearer = challenge.headers.get("www-authenticate") ?? "";
  const metadata = /^Bearer resource_metadata="([^"]+)", scope="nerve\.delegate"$/.exec(bearer)?.[1];
  expect(metadata).toBe(baseURL + "/.well-known/oauth-protected-resource/api/mcp");
  const prm = await fetch(metadata!, { redirect: "manual" });
  expect(prm.status).toBe(200);
  const resourceMetadata = (await prm.json()) as { resource: string; authorization_servers: string[] };
  expect(resourceMetadata.resource).toBe(resource);
  expect(resourceMetadata.authorization_servers).toEqual([baseURL]);
  const as = await fetch(resourceMetadata.authorization_servers[0] + "/.well-known/oauth-authorization-server", {
    redirect: "manual",
  });
  expect(as.status).toBe(200);
  const server = (await as.json()) as Record<string, unknown>;
  expect(server.issuer).toBe(baseURL);
  expect(server.authorization_endpoint).toBe(baseURL + "/api/oauth/authorize");
  expect(server.token_endpoint).toBe(baseURL + "/api/oauth/token");
  expect(server.token_endpoint_auth_methods_supported).toEqual(["none", "client_secret_basic"]);
  expect(server.code_challenge_methods_supported).toEqual(["S256"]);
  expect(server.authorization_response_iss_parameter_supported).toBe(true);
  expect(server.client_id_metadata_document_supported).toBe(dynamic ? true : undefined);
  const register = baseURL + "/api/oauth/register";
  expect(server.registration_endpoint).toBe(dynamic ? register : undefined);
  const submit = (uri: string) =>
    fetch(register, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Registered agent",
        redirect_uris: [uri],
        token_endpoint_auth_method: "none",
        scope: "nerve.read nerve.collaborate",
      }),
    });
  const clients = [{ id: "browser-test", name: "Studio", verified: true }];
  if (dynamic) {
    expect((await submit(receiver + "-denied")).status).toBe(400);
    const created = await submit(receiver);
    expect(created.status).toBe(201);
    const { client_id } = (await created.json()) as { client_id: string };
    expect(client_id.startsWith("dcr-")).toBe(true);
    clients.push(
      { id: remote, name: "Remote agent", verified: false },
      { id: client_id, name: "Registered agent", verified: false }
    );
  } else {
    expect((await submit(receiver)).status).toBe(404);
  }
  // The callback must not receive a redirect even if every other field
  // is valid and a refused client uses a registered callback.
  for (const { id } of [...clients, { id: dynamic ? "https://agent.example/not-permitted.json" : remote }]) {
    const probe = new URL(await connectionClient(baseURL, id).start());
    if (clients.some((c) => c.id === id)) probe.searchParams.set("redirect_uri", receiver + "/different");
    const bad = await fetch(probe, { redirect: "manual" });
    expect(bad.status).toBe(400);
    expect(bad.headers.has("location")).toBe(false);
    expect(await bad.json()).toEqual({ error: "invalid_request" });
  }
  return clients;
}

export async function versionWorld(client: Client, info: TestInfo) {
  const owner = await person(client.api, info, "owner"),
    slug = slugFor(info);
  const workspace = await createWorkspace(client.api, owner.token, { slug, name: "Studio space" });
  const web = await createProject(client.api, owner.token, slug, { name: "Web", identifier: "WEB" });
  return { owner, workspace, web };
}

export async function expectConnectionVersion(
  client: Client,
  token: string,
  expected: { name: string; version: number; id?: string }[]
) {
  observe(3);
  const r = await client.management(token, "connections");
  expect(r.status).toBe(200);
  const { items } = (await r.json()) as Connections;
  expect(items.length).toBe(expected.length);
  expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  return expected.map(({ name, version, id }): ConnectionSummary => {
    const entry = items.find((i) => i.name === name);
    if (!entry) throw new Error("Missing connection");
    expect(entry.version).toBe(version);
    expect(entry.client_id).toBe("browser-test");
    if (id) expect(entry.id === id).toBe(true);
    return entry;
  });
}

export async function rotate(client: Client, token: string, allowed: boolean) {
  const original = client.refresh.get(token);
  if (!original) throw new Error("Missing refresh token");
  const r = await client.exchange({ grant_type: "refresh_token", refresh_token: original });
  expect(r.status).toBe(allowed ? 200 : 400);
  if (!allowed) {
    expect(await r.json()).toEqual({ error: "invalid_grant" });
    return "";
  }
  const pair = (await r.json()) as { scope: string; access_token: string; refresh_token: string };
  expect(pair.scope.split(" ").toSorted()).toEqual(["nerve.collaborate", "nerve.read"]);
  expect(Boolean(pair.access_token && pair.refresh_token && pair.refresh_token !== original)).toBe(true);
  client.refresh.set(pair.access_token, pair.refresh_token);
  return pair.access_token;
}

export async function otherCannotRevoke(client: Client, token: string) {
  const r = await fetch(client.baseURL + "/api/oauth/revoke", {
    method: "POST",
    redirect: "manual",
    body: new URLSearchParams({ client_id: "other-test", token }),
  });
  expect(r.status).toBe(200);
  expect((await r.text()).length).toBe(0);
  expect((await client.access(token)).status).toBe(200);
}
