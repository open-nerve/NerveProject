/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import path from "node:path";

// README's marked blocks, as the fixtures that run or check their commands read them (M8 P7b spec §2.6, §2.9, §2.10):
// fixtures/compose.ts its install and compose-backup blocks, fixtures/drill.ts its single-backup block. The commands a
// fixture runs must be in the block, in order, each by its first occurrence (as tools/deploy-docs.mjs reads the install
// block).

const readmeFile = path.resolve(import.meta.dirname, "../../README.md");

/** One of README's commands a fixture runs or checks: its name, how a message shows it, the pattern that finds it. */
type Step<K extends string> = readonly [K, string, RegExp];

/**
 * README's block of name (its fenced code between <!-- name:begin --> and <!-- name:end -->, trimmed): the first code
 * line that holds each step, and the block's comment lines. Throws naming each step missing or out of README's order.
 */
export function readmeSteps<K extends string>(
  name: string,
  steps: readonly Step<K>[]
): { lines: Record<K, string>; comments: string[] } {
  const lines = readFileSync(readmeFile, "utf8").split("\n");
  const [begin, end] = ["begin", "end"].map((side) => lines.findIndex((l) => l.trim() === `<!-- ${name}:${side} -->`));
  if (begin === undefined || end === undefined || begin < 0 || end < begin) {
    throw new Error(`README.md has no ${name} block (<!-- ${name}:begin --> … <!-- ${name}:end -->)`);
  }
  const code: { n: number; text: string }[] = [];
  const comments: string[] = [];
  let fenced = false;
  for (let n = begin + 1; n < end; n++) {
    const text = lines[n]?.trim() ?? "";
    if (text.startsWith("```")) fenced = !fenced;
    else if (fenced && text.startsWith("#")) comments.push(text);
    else if (fenced) code.push({ n: n + 1, text });
  }
  const found = new Map<K, { n: number; column: number; text: string }>();
  const problems: string[] = [];
  let before: { shown: string; n: number; column: number } | undefined;
  for (const [step, shown, re] of steps) {
    const line = code.find(({ text }) => re.test(text));
    if (!line) {
      problems.push(`no ${shown}`);
      continue;
    }
    const at = { n: line.n, column: line.text.search(re) };
    if (before && (at.n < before.n || (at.n === before.n && at.column < before.column))) {
      problems.push(`${shown} (README.md:${at.n}) comes before ${before.shown} (README.md:${before.n})`);
    }
    found.set(step, { ...at, text: line.text });
    before = { shown, ...at };
  }
  if (problems.length > 0) {
    throw new Error(`README.md's ${name} block, whose commands this fixture runs in order: ${problems.join("; ")}`);
  }
  const texts = Object.fromEntries([...found].map(([step, { text }]) => [step, text])) as Record<K, string>;
  return { lines: texts, comments };
}
