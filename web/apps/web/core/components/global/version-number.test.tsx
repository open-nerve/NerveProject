// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { InstanceInfo } from "@nerve/api-client";
import { initPromise, setLanguage } from "@nerve/i18n";
import { VersionNumber } from "./version-number";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// The help menu's last line (M8 P7a spec §2.4): what the running nerve says it is, GET /instance's version and commit
// as the instance store holds them (InstanceWrapper loads them before any page renders), not a package.json's version.
// The text is the locale's own (the real @nerve/i18n), in both languages: the version and the commit's first seven
// characters; the version alone when the commit is "unknown"; "version unknown" when the version is, whatever the
// commit. While the store has nothing, the line is empty.

const held = vi.hoisted(() => ({ config: undefined as InstanceInfo | undefined }));
vi.mock("@/hooks/store/use-instance", () => ({ useInstance: () => ({ config: held.config }) }));

const COMMIT = "abc12345e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1";
/** GET /instance's answer from a build given version and commit. */
const instance = (version: string, commit: string): InstanceInfo => ({
  product: "Nerve",
  version,
  commit,
  source_url: `https://github.com/open-nerve/NerveProject/tree/${commit}`,
  api_version: "v0",
  signup_enabled: true,
  workspace_creation_enabled: true,
  file_size_limit: 5_242_880,
});

let host: HTMLDivElement, root: Root;
beforeAll(async () => {
  await initPromise;
});
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  held.config = undefined;
});

const render = () => act(async () => root.render(<VersionNumber />));

it.each([
  ["en", "the version and the commit", "Nerve v0.1.0 (abc1234)", instance("0.1.0", COMMIT)],
  ["zh-CN", "the version and the commit", "Nerve v0.1.0（abc1234）", instance("0.1.0", COMMIT)],
  ["en", "the version, the commit unknown", "Nerve v0.1.0", instance("0.1.0", "unknown")],
  ["zh-CN", "the version, the commit unknown", "Nerve v0.1.0", instance("0.1.0", "unknown")],
  ["en", "the commit, the version unknown", "Nerve (version unknown)", instance("unknown", COMMIT)],
  ["zh-CN", "the commit, the version unknown", "Nerve（版本未知）", instance("unknown", COMMIT)],
] as const)("in %s, given %s, reads %s", async (language, _, text, config) => {
  await setLanguage(language);
  held.config = config;
  await render();
  expect(host.textContent).toBe(text);
});

it("is empty while the store has no instance information", async () => {
  await render();
  expect(host.innerHTML).toBe("");
});
