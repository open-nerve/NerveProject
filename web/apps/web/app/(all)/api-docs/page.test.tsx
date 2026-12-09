// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import ApiDocsPage from "./page";

// The API documentation page (M8 P3b spec §2.9, R8): it fetches the API document from the contract's own address,
// /api/v0/openapi.json, with fetch alone (not the generated client, which carries the session's token), sending no
// credentials, once, and hands what nerve answered to RapiDoc (M8 P3b T3's ruling), made in an effect and given the
// document by loadSpec: read mode, the navigation listing paths, and try it, authentication and every option that
// would load, keep or send anything switched off. RapiDoc's element goes when the page does; a document nerve does not
// give reaches the route's error boundary. rapidoc itself is not loaded: a <rapi-doc> of the test's records its spec.

const { specs } = vi.hoisted(() => ({ specs: [] as unknown[] }));
vi.mock("rapidoc", () => {
  class RapiDoc extends HTMLElement {
    loadSpec(spec: unknown) {
      specs.push(spec);
    }
  }
  customElements.define("rapi-doc", RapiDoc);
  return { default: { RapiDoc } };
});
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const apiDocument = { openapi: "3.1.0", info: { title: "Nerve API", version: "0.1.0" }, paths: {} };
const caught: unknown[] = [];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeAll(async () => {
  // the page's lazy renderer, loaded before the page asks for it
  await import("./renderer");
});
beforeEach(() => {
  specs.length = 0;
  caught.length = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host, { onCaughtError: (error) => caught.push(error) });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Nerve's answer to the document's request, the request recorded. */
function answering(status: number, body: unknown) {
  const fetched = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    Response.json(body, { status, headers: { "content-type": "application/json" } })
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

/** The page at /api-docs, its route's error boundary saying so. */
const render = () =>
  act(async () =>
    root.render(
      <RouterProvider
        router={createMemoryRouter(
          [{ path: "/api-docs", element: <ApiDocsPage />, errorElement: <p>the route's error boundary</p> }],
          { initialEntries: ["/api-docs"] }
        )}
      />
    )
  );

/** Lets the page's promises and effects run, 5 ms at a time, until done() holds; fails after two seconds. */
async function until(done: () => boolean, what: string, deadline = Date.now() + 2000): Promise<void> {
  if (done()) return;
  if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
  return until(done, what, deadline);
}

const rapiDoc = () => host.querySelector("rapi-doc");

it("fetches the contract's document by fetch alone, without credentials or a token, and hands it to RapiDoc", async () => {
  const fetched = answering(200, apiDocument);
  await render();
  await until(() => specs.length > 0, "RapiDoc's spec");
  expect(fetched).toHaveBeenCalledTimes(1);
  const [address, init] = fetched.mock.calls[0]!;
  expect(address).toBe("/api/v0/openapi.json");
  expect(init?.credentials).toBe("omit");
  expect(new Headers(init?.headers).has("authorization")).toBe(false);
  expect(specs).toEqual([apiDocument]);
});

it("shows RapiDoc in read mode listing paths, with try it, authentication and whatever loads, keeps or sends off", async () => {
  answering(200, apiDocument);
  await render();
  await until(() => specs.length > 0, "RapiDoc's spec");
  const attributes = Object.fromEntries(
    [...rapiDoc()!.attributes].filter(({ name }) => name !== "style").map(({ name, value }) => [name, value])
  );
  expect(attributes).toEqual({
    "render-style": "read",
    "use-path-in-nav-bar": "true",
    "allow-try": "false",
    "allow-authentication": "false",
    "persist-auth": "false",
    "allow-server-selection": "false",
    "allow-spec-url-load": "false",
    "allow-spec-file-load": "false",
    "allow-spec-file-download": "false",
    "show-header": "false",
    mcp: "false",
    "mock-server": "false",
    "update-route": "false",
  });
});

it("removes RapiDoc's element when the page goes", async () => {
  answering(200, apiDocument);
  await render();
  await until(() => specs.length > 0, "RapiDoc's spec");
  expect(document.querySelectorAll("rapi-doc")).toHaveLength(1);
  await act(async () => root.unmount());
  expect(document.querySelectorAll("rapi-doc")).toHaveLength(0);
  root = createRoot(host);
});

it("gives a document nerve does not answer with 200 to the route's error boundary, showing no RapiDoc", async () => {
  answering(500, { type: "about:blank", title: "Internal Server Error", status: 500 });
  // React Router reports on the console the error its route boundary caught
  vi.spyOn(console, "error").mockImplementation(() => {});
  await render();
  await until(() => host.textContent?.includes("the route's error boundary") === true, "the error boundary");
  expect(caught).toHaveLength(1);
  expect(rapiDoc()).toBeNull();
  expect(specs).toEqual([]);
});
