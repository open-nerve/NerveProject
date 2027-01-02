import { observedCall } from "./mcp-proof";
import { isDeepStrictEqual } from "node:util";
import { expect } from "@playwright/test";
import type { AuthTokens } from "./auth";
import type { connectionClient } from "./connections";

export type ReadWorld = ReturnType<typeof connectionClient>;
export type Arguments = Record<string, unknown>;
export interface Answer {
  status: string;
  summary: string;
  code?: string;
  data: Arguments;
  truncated: boolean;
  written: boolean;
  next?: { tool: string; arguments: Arguments };
}
interface Card {
  name: string;
  description: string;
  inputSchema: Arguments;
  annotations: { readOnlyHint: boolean };
}
type Grant = { name?: string; daily?: boolean; keep?: boolean; rights?: string[] };

// A separate Authorization Code + PKCE exchange for each comparison.
// Derive eligible fields from the real approval screen, never a fixture token.
export async function readAccess(
  world: ReadWorld,
  user: AuthTokens,
  workspace: string,
  projects: string[],
  options: Grant = {}
) {
  const token = user.access_token;
  const handle = await world.open();
  const view = await world.present(token, handle);
  const allowed = new Set(
    view.targets
      .find((w) => w.id === workspace)
      ?.projects.filter((p) => projects.includes(p.id))
      .flatMap((p) => p.rights)
  );
  const rights =
    options.rights ??
    view.rights
      .filter(
        (r) => allowed.has(r.key) && !r.write && !r.elevated && (!options.daily || r.daily) && /^[CR]\./.test(r.key)
      )
      .map((r) => r.key);
  const response = await world.management(token, "consents/decision", {
    handle,
    allow: true,
    decision_token: view.decision_token,
    choice: {
      name: options.name ?? "Review",
      workspace_id: workspace,
      projects,
      rights,
      snapshot: view.snapshot,
      keep_existing: !!options.keep,
      all_projects: false,
      future_read: false,
      persistent: false,
    },
  });
  expect(response.status, "approval").toBe(200);
  return world.redeem(((await response.json()) as { redirect: string }).redirect, false);
}

// Independent wire client. Neither an SDK nor the production transport
// constructs our frames. No reporter or attachment receives a response body.
export async function readClient(world: ReadWorld, token: string, legacy = false, writing = false) {
  const version = legacy ? "2025-11-25" : "2026-07-28";
  let seq = 0;
  async function rpc(method: string, params: Arguments = {}, failure = false): Promise<Arguments> {
    const notify = method === "notifications/initialized";
    const id = notify ? undefined : ++seq;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: "Bearer " + token,
    };
    if (method !== "initialize") headers["MCP-Protocol-Version"] = version;
    if (!legacy) {
      headers["Mcp-Method"] = method;
      if (method === "tools/call") headers["Mcp-Name"] = String(params.name);
      params = {
        ...params,
        _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {} },
      };
    }
    const r = await fetch(world.resource, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", method, id, params }),
      redirect: "error",
    });
    expect(r.status, method).toBe(notify ? 202 : failure ? 400 : 200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    if (notify) {
      expect((await r.text()).length).toBe(0);
      return {};
    }
    const message = (await r.json()) as { jsonrpc: string; id: number; result?: Arguments; error?: { code: number } };
    expect(message.jsonrpc).toBe("2.0");
    expect(message.id).toBe(id);
    if (failure) {
      expect(message.error?.code).toBe(-32602);
      expect(message.result).toBeUndefined();
      return {};
    }
    const result = message.result!;
    expect(result.resultType).toBe(legacy ? undefined : "complete");
    if (method === "tools/list" || method === "server/discover") {
      expect(result.cacheScope).toBe(legacy ? undefined : "private");
      expect(result.ttlMs).toBe(legacy ? undefined : 0);
    }
    return result;
  }
  if (legacy) {
    const init = await rpc("initialize", {
      protocolVersion: version,
      capabilities: {},
      clientInfo: { name: "comparison", version: "1" },
    });
    expect(init.protocolVersion).toBe(version);
    expect(init.capabilities).toEqual({ tools: {} });
    await rpc("notifications/initialized");
  } else {
    const discovery = await rpc("server/discover");
    expect(discovery.supportedVersions).toEqual([version, "2025-11-25"]);
    expect(discovery.capabilities).toEqual({ tools: {} });
  }
  async function tools() {
    const cards: Card[] = [];
    let cursor: unknown;
    do {
      const page = await rpc("tools/list", cursor ? { cursor } : {});
      const next = page.tools as Card[];
      expect(next.every((c) => (writing || c.annotations.readOnlyHint) && c.description && c.inputSchema)).toBe(true);
      cards.push(...next);
      cursor = page.nextCursor;
      if (cursor && (!next.length || cards.length > 100)) throw new Error("Unbounded directory");
    } while (cursor);
    expect(new Set(cards.map((c) => c.name)).size).toBe(cards.length);
    return cards;
  }
  async function call(name: string, args: Arguments = {}): Promise<Answer> {
    const r = await rpc("tools/call", { name, arguments: args });
    const content = r.content as { type: string; text: string }[];
    expect(content.length).toBe(1);
    expect(content[0]?.type).toBe("text");
    const text = content[0]!.text;
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(16384);
    expect(text.includes(token) || /https?:\/\/.*[?&](?:signature|X-Amz-Signature)=/i.test(text)).toBe(false);
    const answer = JSON.parse(text) as Answer;
    expect(isDeepStrictEqual(answer, r.structuredContent)).toBe(true);
    if (!writing) expect(answer.written).toBe(false);
    expect(!!r.isError).toBe(["failed", "needs_input", "partial", "unknown"].includes(answer.status));
    observedCall(name);
    return answer;
  }
  async function rejected(name: string, args: Arguments = {}) {
    await rpc("tools/call", { name, arguments: args }, true);
  }
  return { tools, call, rejected };
}
