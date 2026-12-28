// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { RootStore } from "@/store/root.store";
import { MemberDropdownBase } from "./base";

// The button of the member dropdown as a form's field: the one control Tab reaches, and the one its message is about.
// Whom its list offers is dropdown.test.tsx, where the focus goes as it opens ../phone.test.tsx.

let app: RootStore;
beforeEach(() => {
  app = new RootStore(new FakeNerve().client());
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

/** Draws the lead's dropdown, no one picked; gives its button. */
async function lead(props: Pick<ComponentProps<typeof MemberDropdownBase>, "tabIndex" | "invalid" | "describedBy">) {
  await draw(
    <StoreContext.Provider value={app}>
      <MemoryRouter>
        <MemberDropdownBase
          getUserDetails={() => undefined}
          memberIds={["u-me"]}
          multiple={false}
          value={null}
          onChange={() => {}}
          buttonVariant="border-with-text"
          placeholder="Lead"
          {...props}
        />
      </MemoryRouter>
    </StoreContext.Provider>
  );
  return host.querySelector("button")!;
}

it("is one native button that says whom it picks, and takes the caller's place in the Tab order", async () => {
  const button = await lead({ tabIndex: 3 });
  expect([button.textContent, button.tabIndex]).toEqual(["Lead", 3]);
  expect(host.querySelectorAll("button, input, [tabindex]")).toHaveLength(1);
});

/** Whether a button says that it is refused, and by which message. */
const says = (button: Element) => [button.getAttribute("aria-invalid"), button.getAttribute("aria-describedby")];

// a form's field (a module's lead and members, P6a spec 2.7): its message describes the select, which nerve refused
it("says of its form's refusal that it is refused, and by which message", async () => {
  expect(says(await lead({}))).toEqual([null, null]);
  expect(says(await lead({ invalid: true, describedBy: "members-message" }))).toEqual(["true", "members-message"]);
});
