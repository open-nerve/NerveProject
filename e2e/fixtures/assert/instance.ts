import { readFileSync } from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

// K13, the source half (M8 design §2 K13; M8 P7c spec §2.7, §2.8, R3): the address of the running build's source, for
// AGPL-3.0 section 13. The API version (GET /api/v0/instance's source_url) and the page version (the tab the help
// menu's "Source code" opens) call the same function (P6's rule 6). The address expected is config.yaml's default
// instance.source_url, which the stories' nerve runs with, with the commit make build injected in place of {commit}:
// the default is read from the file, not written a second time here.

/** server/configs/config.yaml, where every key has its default. */
const configYAML = path.resolve(import.meta.dirname, "../../../server/configs/config.yaml");

/** config.yaml's instance.source_url, from its one source_url line. */
function sourceTemplate(): string {
  const templates = readFileSync(configYAML, "utf8")
    .split("\n")
    .flatMap((line) => /^\s+source_url:\s*"([^"]*)"\s*$/.exec(line)?.slice(1) ?? []);
  expect(templates, `${configYAML}: one source_url line, instance.source_url's default`).toHaveLength(1);
  const [template = ""] = templates;
  expect(template, "instance.source_url's default holds {commit}").toContain("{commit}");
  return template;
}

/**
 * K13: address is the source of the running commit: config.yaml's instance.source_url with NERVE_COMMIT, the 40 hex
 * digits make build injected into bin/nerve, in place of {commit}.
 */
export function expectSourceOfTheRunningCommit(address: string | undefined): void {
  const commit = process.env.NERVE_COMMIT;
  expect(
    commit,
    "NERVE_COMMIT, the 40 hex digits of the commit make build injected into bin/nerve (make e2e sets it)"
  ).toMatch(/^[0-9a-f]{40}$/);
  expect(address, "the address of the running commit's source").toBe(
    sourceTemplate().replace("{commit}", commit ?? "")
  );
}
