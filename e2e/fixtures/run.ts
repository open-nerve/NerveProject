/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { randomBytes } from "node:crypto";

const runVariable = "NERVE_E2E_RUN";

/**
 * The label of every container the fixtures start by testcontainers: the run that started it, of the runs one machine
 * may have at a time. The first to ask names the run; global setup starts the run's containers before any worker, and
 * the workers inherit the name.
 */
export function runLabel(): { "nerve.test-run": string } {
  return { "nerve.test-run": (process.env[runVariable] ??= randomBytes(16).toString("hex")) };
}
