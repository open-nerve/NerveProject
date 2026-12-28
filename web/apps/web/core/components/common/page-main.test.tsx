// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { SessionUnavailable } from "@/components/account/session-unavailable";
import { draw, get, host } from "@/lib/fake-dom";
import { PageMain } from "./page-main";

const mains = () => host.querySelectorAll("main, [role='main']").length;
const unavailable = <SessionUnavailable autoRetry={false} onRetry={() => {}} />;

it("a screen that is the whole page is its main landmark", async () => {
  await draw(unavailable);
  expect(mains()).toBe(1);
  expect(get("heading", "auth.session_unavailable.title").closest("main")).not.toBeNull();
});

it("the same screen in a page's own content adds no other", async () => {
  await draw(<PageMain>{unavailable}</PageMain>);
  expect(mains()).toBe(1);
});
