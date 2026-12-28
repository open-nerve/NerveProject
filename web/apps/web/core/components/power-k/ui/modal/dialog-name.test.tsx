// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The palette as a screen reader hears it: a dialog by its name, in the app's own dialog (ModalCore), its commands and
// its header and footer aside.
import { expect, it, vi } from "vitest";
import { draw, get, settle } from "@/lib/fake-dom";
import { contextOf } from "@/lib/power-k/fake-power-k";
import { ProjectsAppPowerKModalWrapper } from "./wrapper";

vi.mock("./footer", () => ({ PowerKModalFooter: () => null }));
vi.mock("./header", () => ({ PowerKModalHeader: () => <input aria-label="search" /> }));

it("the palette is a dialog named so", async () => {
  vi.useFakeTimers();
  await draw(
    <ProjectsAppPowerKModalWrapper
      commandsListComponent={() => null}
      context={contextOf({})}
      isOpen
      onClose={() => {}}
    />
  );
  await settle(400);
  expect(get("dialog", "power_k.title")).toBeDefined();
});
