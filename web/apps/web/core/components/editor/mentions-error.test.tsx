// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { click, draw, host } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { EditorMentionsError } from "./mentions-error";

const retry = vi.fn();
it.each([
  ["could not be read, with a retry", refusal(503, "server_busy"), "errors.server_busy common.retry"],
  ["nerve refused, without a retry", refusal(403, "forbidden"), "errors.forbidden "],
  ["were read for a session that has ended: nothing", new SessionChangedError(), undefined],
])("says of who can be mentioned that they %s", async (_, error, said) => {
  await draw(<EditorMentionsError error={error} retry={retry} />);
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(said);
});

it("asks again by its retry", async () => {
  await draw(<EditorMentionsError error={refusal(503, "server_busy")} retry={retry} />);
  await click("common.retry");
  expect(retry).toHaveBeenCalledOnce();
});
