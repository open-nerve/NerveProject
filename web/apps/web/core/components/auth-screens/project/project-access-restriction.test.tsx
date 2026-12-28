// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import { button, draw, press } from "@/lib/fake-dom";
import { ProjectAccessRestriction } from "./project-access-restriction";

// One who joins a project by the keyboard: its button says what it is at, and he does not lose it.

vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "acme" }), useNavigate: () => vi.fn() }));

const JOIN = "project_empty_state.no_access.cta_primary";
const JOINING = "project_empty_state.no_access.cta_loading";

beforeEach(() => {
  vi.useFakeTimers();
});

it("keeps the focus on the join button while the join is out, taking no press, and once it is refused", async () => {
  const join = vi.fn();
  const show = (joining: boolean) =>
    draw(<ProjectAccessRestriction kind="not-member" handleJoinProject={join} isJoinButtonDisabled={joining} />);
  await show(false);
  const pressed = button(JOIN);
  await press(pressed);
  expect(join).toHaveBeenCalledOnce();

  await show(true);
  expect(button(JOINING)).toBe(pressed);
  expect(document.activeElement).toBe(pressed);
  // the native disabled takes the focus to the page's body in a browser; jsdom leaves it
  expect([pressed.disabled, pressed.getAttribute("aria-disabled")]).toEqual([false, "true"]);
  await press(pressed);
  expect(join).toHaveBeenCalledOnce();

  // refused: it is offered again
  await show(false);
  expect(button(JOIN)).toBe(pressed);
  expect(document.activeElement).toBe(pressed);
  await press(pressed);
  expect(join).toHaveBeenCalledTimes(2);
});
