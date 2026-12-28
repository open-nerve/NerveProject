// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Workspace } from "@nerve/api-client";
import { FakeNerve, json, problem, type Call } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { draw, press, settle, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { accountOf } from "@/store/member/fake-users";
import { RootStore } from "@/store/root.store";
import { profileOf, seedAccount } from "@/store/user/fake-account";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { OnboardingRoot } from "./root";

// What the onboarding writes as its steps end (M3 design 7.4, 7.1), and the step it goes on to: its steps, their forms
// and the stores are real, over a fake nerve. What a step says of its own form is told with the step.

const ada = { ...accountOf("ada"), first_name: "" };
const alpha = workspaceOf("alpha");
const zeta = workspaceOf("zeta", { role: 20 });
let nerve: FakeNerve;
beforeEach(async () => {
  vi.useFakeTimers();
  nerve = new FakeNerve();
  const app = new RootStore(nerve.client());
  await seedAccount(nerve, app.user, ada);
  nerve.calls.length = 0;
  await draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <OnboardingRoot />
      </MemoryRouter>
    </SWRConfig>,
    app
  );
  await settle();
});

const answered = new WeakSet<Call>();
/** The requests out, those nerve has not answered yet. */
const out = () => nerve.calls.filter((call) => !answered.has(call)).map(({ method, path }) => `${method} ${path}`);
/** nerve answers the request that is out; gives its body. */
async function answer(method: string, path: string, response: Response) {
  const call = nerve.calls.find((one) => !answered.has(one) && one.method === method && one.path === path);
  if (!call) throw new Error(`No ${method} ${path} among: ${out().join(" | ") || "none"}`);
  answered.add(call);
  await act(async () => call.answer(response));
  await settle();
  return call.body;
}
const listed = (workspaces: Workspace[]) => answer("GET", "/api/v0/workspaces", json(200, { data: workspaces }));
const PROFILE = ["PATCH", "/api/v0/me/profile"] as const;
/** What the end of the onboarding writes: every step done, as of the end. */
const ended = {
  is_onboarded: true,
  onboarding_step: { profile_complete: true, workspace_create: true, workspace_invite: true, workspace_join: true },
};
const UNAVAILABLE = "auth.session_unavailable.title";
const createdStep = { onboarding_step: { workspace_create: true }, last_workspace_id: zeta.id };

/** Names the caller, one of these workspaces: the step's own change is made. */
async function named(workspaces: Workspace[]) {
  await listed(workspaces);
  await type(document.querySelector<HTMLInputElement>('input[name="first_name"]'), "Ada");
  await settle();
  await press("continue");
  await answer("PATCH", "/api/v0/me", json(200, { ...ada, first_name: "Ada" }));
}
/** Goes on to the creation, and creates zeta, for its creator alone or for others too. */
async function created(size: string) {
  await named([]);
  await answer(...PROFILE, json(200, profileOf()));
  await type(document.querySelector<HTMLInputElement>("#name"), "Zeta");
  await press(`workspace_creation.form.organization_size.sizes.${size}`);
  await press("workspace_creation.button.default");
  await answer("GET", "/api/v0/workspace-slugs/zeta", json(200, { available: true }));
  await answer("POST", "/api/v0/workspaces", json(201, zeta));
  expect(toasts.splice(0)).toEqual([expect.objectContaining({ type: "success" })]);
}
const CREATION = "workspace_creation.heading";
const INVITATIONS = "onboarding.invite.title";
/** The step shown, by its title; the profile step has none of these. */
const step = () => [CREATION, INVITATIONS].find((title) => document.body.textContent?.includes(title));

describe("OnboardingRoot", () => {
  it("lists the caller's workspaces, and shows no step before nerve has", async () => {
    expect(out()).toEqual(["GET /api/v0/workspaces"]);
    expect(document.querySelector("form")).toBeNull();
    await listed([]);
    expect(document.querySelector("form")).not.toBeNull();
  });

  it("says when nerve cannot list the caller's workspaces, shows no step, and asks again on a retry", async () => {
    await answer("GET", "/api/v0/workspaces", problem(503, "server_busy"));
    expect([document.body.textContent?.includes(UNAVAILABLE), document.querySelector("form")]).toEqual([true, null]);
    await press("auth.session_unavailable.retry");
    await listed([]);
    expect(document.querySelector("form")).not.toBeNull();
  });

  it("ends the onboarding of one who has a workspace with the profile step, which waits for nerve's answer", async () => {
    await named([alpha]);
    await press("continue");
    expect(out()).toEqual([PROFILE.join(" ")]);
    expect(await answer(...PROFILE, json(200, { ...profileOf(), ...ended }))).toEqual(ended);
    expect([out(), toasts]).toEqual([[], []]);
  });

  it("writes the profile step done for one who has none, whom the creation step follows", async () => {
    await named([]);
    expect(step()).toBe(CREATION);
    expect(await answer(...PROFILE, json(200, profileOf()))).toEqual({ onboarding_step: { profile_complete: true } });
    expect(out()).toEqual([]);
  });

  it("writes a workspace created for others too as the one opened last, whom the invitation step invites to", async () => {
    await created("2_10");
    expect(step()).toBe(INVITATIONS);
    expect(await answer(...PROFILE, json(200, profileOf()))).toEqual(createdStep);
    expect(out()).toEqual([]);
  });

  it("ends the onboarding with a workspace created for its creator alone, once it is written; refused, invites", async () => {
    await created("just_myself");
    expect(await answer(...PROFILE, json(200, profileOf()))).toEqual(createdStep);
    expect(step()).toBe(CREATION);
    expect(await answer(...PROFILE, problem(503, "server_busy"))).toEqual(ended);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.server_busy" }]);
    expect(step()).toBe(INVITATIONS);
  });

  it("says why nerve refused a step's change", async () => {
    await named([]);
    await answer(...PROFILE, problem(422, "validation_failed"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.validation_failed" }]);
  });

  describe.each([
    { change: "a step's change", make: () => named([]) },
    { change: "the end of the onboarding", make: () => named([alpha]) },
    {
      change: "the end of the onboarding of a workspace created for its creator alone",
      make: async () => {
        await created("just_myself");
        await answer(...PROFILE, json(200, profileOf()));
      },
    },
  ])("$change", ({ make }) => {
    it.each([
      { settles: "is made", response: () => json(200, profileOf()) },
      { settles: "is refused", response: () => problem(503, "server_busy") },
    ])("says nothing when it $settles after another tab moved this one to another account", async ({ response }) => {
      await make();
      await act(async () => switchAccount());
      await answer(...PROFILE, response());
      expect(toasts).toEqual([]);
    });
  });
});
