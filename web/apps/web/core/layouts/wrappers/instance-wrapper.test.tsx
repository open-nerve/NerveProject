/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { InstanceInfo } from "@nerve/api-client";
import InstanceWrapper from "./instance-wrapper";

// What the app shows for each answer of the instance's read, over what it holds of the instance already: SWR reads it
// again as the network comes back, before nerve may be back itself.

const instance = vi.hoisted(() => {
  const held: { config?: InstanceInfo; error?: unknown } = {};
  return held;
});
vi.mock("swr", () => ({ default: () => ({ isLoading: false, error: instance.error }) }));
vi.mock("@/hooks/store/use-instance", () => ({
  useInstance: () => ({ isLoading: false, config: instance.config, fetchInstanceInfo: vi.fn() }),
}));
vi.mock("@/components/instance", () => ({ MaintenanceView: () => <p>maintenance</p> }));

const render = () =>
  renderToStaticMarkup(
    <InstanceWrapper>
      <p>the app</p>
    </InstanceWrapper>
  );

it("shows the maintenance page only while the instance was never read", () => {
  instance.error = new TypeError("Failed to fetch");
  expect(render()).toBe("<p>maintenance</p>");
  instance.config = { product: "Nerve" } as InstanceInfo;
  expect(render()).toBe("<p>the app</p>");
});
