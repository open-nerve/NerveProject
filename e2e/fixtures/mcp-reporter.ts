/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
  TestStep,
} from "@playwright/test/reporter";
import BrowserList from "./browser-list";
import { privateProject } from "./mcp-privacy";

function proof(test: TestCase, result: TestResult) {
  const count = (name: string) => result.annotations.filter((a) => a.type === "m9-" + name).length;
  const lane = /\((?:API|page), MCP\)/.test(test.title) ? "mcp" : test.title.includes("(API)") ? "api" : "page";
  return {
    lane,
    common: count("common"),
    calls: count("calls"),
    pat: count("pat"),
    session: count("session"),
    protocol: count("protocol"),
  };
}

function assertions(steps: TestStep[]): number {
  return steps.reduce((total, step) => total + Number(step.category === "expect") + assertions(step.steps), 0);
}

// First in the reporter chain, before the terminal and the HTML reporter. No values,
// messages, parameters, screenshots, stack frames or attachments from a private worker.
export default class Evidence implements Reporter {
  private listing = process.argv.includes("--list") && process.env.NERVE_E2E_LIST_BROWSERS === "1";
  onBegin(config: FullConfig, suite: Suite) {
    if (this.listing) new BrowserList().onBegin(config, suite);
  }
  private tests: {
    id: string;
    browser: string;
    status: string;
    assertions: number;
    proof?: ReturnType<typeof proof>;
  }[] = [];
  printsToStdio() {
    return this.listing;
  }
  onTestEnd(test: TestCase, result: TestResult) {
    const project = test.parent.project();
    if (!project) return;
    const sensitive = privateProject(project.name);
    const id = sensitive ? (test.title.match(/\bL(?:[1-9]|1[0-9]|2[0-7])\b/)?.[0] ?? "unclassified") : "ordinary";
    this.tests.push({
      id,
      browser: project.use.browserName ?? project.use.defaultBrowserType ?? "chromium",
      status: result.status,
      assertions: assertions(result.steps),
      ...(sensitive ? { proof: proof(test, result) } : {}),
    });
    if (!sensitive) return;
    const failure = { message: `${id} private assertion failed` };
    result.error = result.errors.length ? failure : undefined;
    result.errors = result.errors.length ? [failure] : [];
    result.steps = [];
    result.attachments = [];
    result.stdout = [];
    result.stderr = [];
    result.annotations = [];
    test.annotations = [];
  }
  onEnd(result: FullResult) {
    const run = process.env.NERVE_E2E_ARTIFACT_RUN;
    if (!run || !this.tests.length || !["failed", "passed"].includes(result.status)) return;
    const dir = path.resolve("test-results");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "run.json"), JSON.stringify({ run, status: result.status, tests: this.tests }), {
      mode: 0o600,
    });
  }
}
