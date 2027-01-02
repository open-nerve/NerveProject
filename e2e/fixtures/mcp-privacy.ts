/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { TestInfo } from "@playwright/test";

export function privateProject(name: string) {
  return name === "mcp" || name.startsWith("mcp-");
}

const discard: typeof process.stdout.write = (
  _chunk: unknown,
  encoding?: unknown,
  callback?: (err?: Error) => void
) => {
  if (typeof encoding === "function") encoding();
  else callback?.();
  return true;
};

// Playwright owns the worker process. Its runner and adjacent ordinary workers retain their own streams.
// Ignore output at its origin, before a reporter can keep it as a failure attachment.
export async function privateWorker(use: () => Promise<void>) {
  const stdout = process.stdout.write,
    stderr = process.stderr.write;
  const prior = process.env.PLAYWRIGHT_NO_COPY_PROMPT;
  process.stdout.write = discard;
  process.stderr.write = discard;
  process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
  try {
    await use();
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    if (prior === undefined) delete process.env.PLAYWRIGHT_NO_COPY_PROMPT;
    else process.env.PLAYWRIGHT_NO_COPY_PROMPT = prior;
  }
}

export async function privateTest(info: TestInfo, use: () => Promise<void>) {
  if (!privateProject(info.project.name)) return use();
  const policy = info.project.use;
  if (policy.trace !== "off" || policy.screenshot !== "off" || policy.video !== "off")
    throw new Error("Private evidence policy required");
  info.attach = async () => {
    throw new Error("Private attachments are disabled");
  };
  try {
    await use();
  } finally {
    // Before the built-in artifact recorder writes error-context.md, remove matcher details,
    // thrown values, causes, snippets and API arguments. Preserve failure status and count.
    for (const error of info.errors) {
      for (const key of Object.keys(error)) Reflect.deleteProperty(error, key);
      error.value = "private assertion";
    }
  }
}
