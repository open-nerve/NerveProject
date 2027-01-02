// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Approval, ApprovalView, ConnectionSummary, ConsentView } from "@nerve/api-client";
import { draw, host, click, type } from "@/lib/fake-dom";
import { signedIn } from "@/lib/auth/fake-tab";
import { heldChange } from "@/lib/auth/fake-tab";
import { captureRequest, bindRequest } from "@/lib/connection-request";
import { ConsentPage } from "./consent";
import { ConnectionsPage } from "./connections";

const api = vi.hoisted(() => ({
  present: vi.fn(),
  decide: vi.fn(),
  verify: vi.fn(),
  review: vi.fn(),
  prepareDestination: vi.fn(),
  presentApproval: vi.fn(),
  decideApproval: vi.fn(),
  handoffApproval: vi.fn(),
  putAsset: vi.fn(),
  verifyApproval: vi.fn(),
  reload: vi.fn(),
  recent: [] as Approval[],
  disconnect: vi.fn(),
  mutate: vi.fn(),
  items: [] as ConnectionSummary[],
}));
vi.mock("@/lib/asset-upload", () => ({ putAsset: api.putAsset }));
vi.mock("@/hooks/use-connections", () => ({
  useConnectionService: () => api,
  useApprovals: () => ({ data: { items: api.recent }, mutate: api.reload }),
  useConnections: () => ({ data: { items: api.items }, mutate: api.mutate }),
}));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { email: "me@example.org" } }) }));
const handle = "A".repeat(43);
const old: ConnectionSummary = {
  id: "one",
  version: 4,
  name: "My old agent",
  application: "Client",
  client_id: "public",
  workspace_id: "space",
  all_projects: true,
  future_read: true,
  persistent: false,
  projects: [],
  tools: [],
  rights: ["C.context", "R.read", "W.write"],
  created_at: "2026-01-01",
  expires_at: "2031-01-01",
};
const rights = ["C.context", "R.read", "W.write"];
function view(): ConsentView {
  return {
    existing: [],
    application: "Client",
    client_id: "public",
    origin: "https://agent.example.org",
    resource: "https://app.example.org/api/mcp",
    verified: false,
    multiple: true,
    scope: "nerve.delegate",
    snapshot: "bound",
    decision_token: "single",
    expires_at: new Date(Date.now() + 240_000).toISOString(),
    targets: [
      {
        id: "space",
        name: "Team",
        slug: "team",
        rights,
        projects: [{ id: "project", identifier: "PROJ", name: "Project", own_only: true, rights }],
      },
    ],
    rights: rights.map((key) => ({
      key,
      daily: true,
      tool: "example",
      label: key,
      description: "Native permission",
      write: key.startsWith("W."),
      elevated: key.startsWith("W."),
    })),
  };
}

function field(name: string) {
  return host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
}
const action = (name: string) => host.querySelector<HTMLButtonElement>(`button[value="${name}"]`)!;
const navigate = vi.fn();
async function consent(overrides: Partial<ConsentView> = {}) {
  api.present.mockResolvedValue({ ...view(), ...overrides });
  await draw(
    <StrictMode>
      <ConsentPage redirect={navigate} />
    </StrictMode>
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  api.items = [];
  api.recent = [];
  api.decide.mockResolvedValue({ redirect: "https://agent.example.org/done?state=fake" });
  api.verify.mockResolvedValue({ proof: "verified" });
  window.history.replaceState(null, "", "/settings/connections/authorize#request=" + handle);
  captureRequest();
  vi.stubGlobal("innerWidth", 320);
});

it("presents once without submitting, selects only read rights and requires an explicit target", async () => {
  await consent();
  expect(api.present).toHaveBeenCalledTimes(1);
  expect(api.decide).not.toHaveBeenCalled();
  expect(host.textContent).toContain("https://agent.example.org");
  expect(host.textContent).toContain("me@example.org");
  expect(host.textContent).not.toContain("single");
  expect(action("allow").disabled).toBe(true);
  await click(field("project"));
  expect(field("C.context").checked).toBe(true);
  expect(field("R.read").checked).toBe(true);
  expect(field("W.write").checked).toBe(false);
  expect(field("persistent").checked).toBe(false);
  await click(action("allow"));
  expect(api.verify).not.toHaveBeenCalled();
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      allow: true,
      choice: expect.objectContaining({
        projects: ["project"],
        all_projects: false,
        persistent: false,
        rights: rights.slice(0, 2),
        snapshot: "bound",
        keep_existing: false,
      }),
    })
  );
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(bindRequest("x")).toBeUndefined();
});

it("keeps renewal opt-in when replacing a renewable connection and distinguishes the request deadline", async () => {
  const request = view();
  await consent({ ...request, existing: [{ ...old, persistent: true }] });
  const deadline = host.querySelector("time");
  expect(deadline?.dateTime).toBe(request.expires_at);
  expect(deadline?.parentElement?.textContent).toContain("account_settings.connections.request_deadline");
  const renewal = field("persistent");
  const duration = () => document.getElementById(renewal.getAttribute("aria-describedby") ?? "")?.textContent;
  expect(renewal.checked).toBe(false);
  expect(duration()).toBe("account_settings.connections.short");
  expect(host.textContent).toContain("account_settings.connections.reauthorize");
  await click(field("project"));
  await click(renewal);
  expect(duration()).toBe("account_settings.connections.persistent");
  await click(renewal);
  expect(duration()).toBe("account_settings.connections.short");
  await click(renewal);
  await click(action("allow"));
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      choice: expect.objectContaining({
        persistent: true,
        replace_id: old.id,
        all_projects: false,
        future_read: false,
        rights: rights.slice(0, 2),
      }),
    })
  );
});

it("applies the daily preset from this grant only and never carries elevated rights across scopes", async () => {
  const current = view();
  current.rights.push({ ...current.rights[1]!, key: "R.project", daily: false });
  current.targets[0]!.projects[0]!.rights = [...rights, "R.project"];
  await consent(current);
  await click(field("project"));
  expect(field("R.project").checked).toBe(true);
  await click(field("W.write"));
  await click(action("daily"));
  expect(field("R.project").checked).toBe(false);
  expect(field("W.write").checked).toBe(false);
  expect(field("R.read").checked).toBe(true);
  expect(field("C.context").checked).toBe(true);
  await click(field("all_projects"));
  expect(field("R.project").checked).toBe(false);
  await click(action("read-only"));
  expect(field("R.project").checked).toBe(true);
  expect(field("W.write").checked).toBe(false);
});

function writingView() {
  const current = view();
  const more = [
    "C.receipt",
    "C.resume",
    "R.issue",
    "R.assign",
    "R.mention",
    "W.create",
    "W.update",
    "W.title",
    "W.parent",
    "W.default",
    "W.assign",
    "D.add",
    "D.mention",
    "W.batch",
    "R.project",
  ];
  current.rights.push(
    ...more.map((key) => ({
      ...current.rights[1]!,
      key,
      daily: key !== "W.batch" && key !== "R.project",
      write: key === "C.resume" || key.startsWith("W.") || key.startsWith("D."),
    }))
  );
  current.targets[0]!.projects[0]!.rights = [...rights, ...more];
  return current;
}

it("offers everyday collaboration explicitly within one selected scope, without elevated or person-changing effects", async () => {
  await consent(writingView());
  expect(action("collaborate")).toBeNull();
  await click(field("project"));
  expect(host.textContent).toContain("account_settings.connections.write_dependencies");
  expect(host.textContent).toContain("account_settings.connections.collaboration_scope");
  expect(host.textContent).not.toContain("account_settings.connections.relation_scope");
  expect(host.textContent).not.toContain("account_settings.connections.schedule_scope");
  expect(field("C.resume").checked).toBe(false);
  expect(field("W.create").checked).toBe(false);
  await click(field("W.write"));
  await click(action("collaborate"));
  for (const key of ["C.context", "C.resume", "C.receipt", "R.issue", "W.create", "W.update", "W.title", "D.add"]) {
    expect(field(key).checked, key).toBe(true);
  }
  for (const key of ["R.project", "W.write", "W.batch", "W.parent", "W.assign", "W.default", "D.mention"]) {
    expect(field(key).checked, key).toBe(false);
  }
  await click(field("W.default"));
  expect(field("W.default").checked).toBe(true);
  await click(field("all_projects"));
  expect(field("W.default").checked).toBe(false);
  expect(field("W.update").checked).toBe(false);
  expect(field("C.resume").checked).toBe(false);
  expect(field("R.issue").checked).toBe(true);
});

it("explains the eligible scheduling and multi-target relationship groups before selecting daily collaboration", async () => {
  const current = writingView();
  for (const key of ["W.schedule", "W.relate"]) {
    current.rights.push({ ...current.rights[1]!, key, write: true });
    current.targets[0]!.projects[0]!.rights.push(key);
  }
  await consent(current);
  await click(field("project"));
  expect(host.textContent).toContain("account_settings.connections.schedule_scope");
  expect(host.textContent).toContain("account_settings.connections.relation_scope");
  expect(field("W.schedule").checked).toBe(false);
  expect(field("W.relate").checked).toBe(false);
  await click(action("collaborate"));
  expect(field("W.schedule").checked).toBe(true);
  expect(field("W.relate").checked).toBe(true);
  expect(field("W.write").checked).toBe(false);
  expect(field("persistent").checked).toBe(false);
  expect(api.decide).not.toHaveBeenCalled();
});

it("submits only the daily collaboration selection and the default assignment chosen by the user", async () => {
  await consent(writingView());
  await click(field("project"));
  await click(action("collaborate"));
  await click(field("W.default"));
  await click(field("W.title"));
  await click(action("allow"));
  expect(api.verify).not.toHaveBeenCalled();
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      allow: true,
      choice: expect.objectContaining({
        rights: [
          "C.context",
          "R.read",
          "C.receipt",
          "C.resume",
          "R.issue",
          "R.assign",
          "R.mention",
          "W.create",
          "W.update",
          "D.add",
          "W.default",
        ],
      }),
    })
  );
});

it("never joins disjoint projects to offer collaboration", async () => {
  const current = writingView();
  const left = current.targets[0]!.projects[0]!;
  const right = { ...left, id: "other", identifier: "ALT", rights: ["C.context", "R.issue", "C.receipt", "C.resume"] };
  left.rights = left.rights.filter((k) => k !== "C.resume");
  current.targets[0]!.projects.push(right);
  await consent(current);
  await click(field("all_projects"));
  expect(field("W.create")).not.toBeNull();
  expect(field("C.resume")).not.toBeNull();
  expect(action("collaborate")).toBeNull();
});

it("withholds the preset if the only continuation would require elevated consent", async () => {
  const current = writingView();
  current.rights.find((r) => r.key === "C.resume")!.elevated = true;
  await consent(current);
  await click(field("project"));
  expect(action("collaborate")).toBeNull();
});

it("makes the existing grant and the rights that will be removed visible before replacement", async () => {
  await consent({ existing: [old] });
  await click(field("all_projects"));
  expect(host.textContent).toContain(old.name);
  expect(host.textContent).toContain("account_settings.connections.removed");
  await click(action("allow"));
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      choice: expect.objectContaining({
        projects: [],
        all_projects: true,
        replace_id: "one",
        replace_version: 4,
        keep_existing: false,
      }),
    })
  );
});

function comparison() {
  return host.querySelector("section[aria-labelledby]");
}

function compared(key: string) {
  const label = Array.from(comparison()!.querySelectorAll("dt")).find(
    (el) => el.textContent === "account_settings.connections." + key
  );
  return label?.nextElementSibling?.textContent;
}

it("compares the selected connection and workspace even when names and actions are unchanged", async () => {
  const current = view();
  const target = current.targets[0]!;
  const other = {
    ...target,
    id: "other",
    slug: "other-team",
    projects: [{ ...target.projects[0]!, id: "another", identifier: "ALT" }],
  };
  await consent({
    targets: [target, other],
    existing: [
      { ...old, id: "two", name: "Travel" },
      { ...old, workspace_id: "other", projects: ["another"], persistent: true, rights: rights.slice(0, 2) },
    ],
  });
  expect(comparison()).toBeNull();
  await click(host.querySelector<HTMLInputElement>('input[name=replace_id][value="one"]')!);
  expect(comparison()).toBeNull();
  await click(field("project"));
  expect(compared("ceiling")).toContain("Team (other-team)");
  expect(compared("ceiling")).toContain("account_settings.connections.original_all");
  expect(compared("ceiling")).toContain("account_settings.connections.future");
  expect(compared("ceiling")).toContain("account_settings.connections.renewable");
  expect(compared("proposed")).toContain("Team (team)");
  expect(compared("proposed")).toContain("account_settings.connections.selected_projects");
  expect(compared("proposed")).toContain("account_settings.connections.no_future");
  expect(compared("proposed")).toContain("account_settings.connections.temporary");
  expect(compared("added_projects")).toContain("Project (PROJ)");
  expect(compared("removed_projects")).toContain("Project (ALT)");
  expect(compared("added")).toBe("account_settings.connections.none");
  expect(compared("removed")).toBe("account_settings.connections.none");
  await click(field("all_projects"));
  await click(field("future_read"));
  await click(field("persistent"));
  expect(compared("proposed")).toContain("account_settings.connections.all");
  expect(compared("proposed")).toContain("account_settings.connections.future");
  expect(compared("proposed")).toContain("account_settings.connections.renewable");
  await click(field("keep_existing"));
  expect(comparison()).toBeNull();
  expect(api.decide).not.toHaveBeenCalled();
});

it("flags newly included projects and changed project limits even on a full-workspace replacement", async () => {
  const current = view();
  const target = current.targets[0]!;
  const project = target.projects[0]!;
  const effective = { ...target, projects: [{ ...project, own_only: true, rights: ["R.read"] }] };
  target.projects = [
    { ...project, own_only: false },
    { ...project, id: "new", identifier: "NEW" },
  ];
  await consent({
    ...current,
    existing: [{ ...old, projects: ["project", "hidden-project-id"], effective, rights: rights.slice(0, 2) }],
  });
  await click(field("all_projects"));
  expect(compared("added_projects")).toContain("Project (NEW)");
  expect(compared("added_projects")).not.toContain("Project (PROJ)");
  expect(compared("removed_projects")).toContain("account_settings.connections.unavailable_target");
  expect(compared("changed_limits")).toContain("Project (PROJ)");
  expect(compared("changed_limits")).toContain("account_settings.connections.own_only");
  expect(compared("changed_limits")).toContain("account_settings.connections.project_visibility");
  expect(host.textContent).not.toContain("hidden-project-id");
});

it("does not disclose stale target IDs or describe one-time creation as workspace access", async () => {
  await consent({
    ...initialView(),
    existing: [{ ...old, workspace_id: "hidden-workspace-id", all_projects: false, projects: ["hidden-project-id"] }],
  });
  await click(field("bootstrap"));
  expect(compared("ceiling")).toContain("account_settings.connections.unavailable_target");
  expect(compared("proposed")).toContain("account_settings.bootstrap.title");
  expect(compared("proposed")).not.toContain("account_settings.connections.all");
  expect(comparison()?.textContent).not.toContain("account_settings.connections.scope_recheck");
  expect(host.textContent).not.toContain("hidden-workspace-id");
  expect(host.textContent).not.toContain("hidden-project-id");
});

it("allows a replacement to keep its name but blocks the name of another connection", async () => {
  await consent({
    existing: [
      { ...old, name: "Office" },
      { ...old, id: "two", name: "Travel" },
    ],
  });
  await click(field("all_projects"));
  await click(field("replace_id"));
  expect(field("name").value).toBe("Office");
  expect(action("allow").disabled).toBe(false);
  await type(field("name"), "  travel ");
  expect(action("allow").disabled).toBe(true);
  expect(host.textContent).toContain("account_settings.connections.distinct");
  expect(api.decide).not.toHaveBeenCalled();
  await type(field("name"), " Office ");
  expect(action("allow").disabled).toBe(false);
  expect(host.textContent).not.toContain("account_settings.connections.distinct");
  await click(action("allow"));
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      choice: expect.objectContaining({ name: "Office", replace_id: "one", replace_version: 4 }),
    })
  );
});

it("requires a choice among multiple grants and a distinct name when keeping them", async () => {
  await consent({ existing: [old, { ...old, id: "two", name: "Work" }] });
  await click(field("all_projects"));
  expect(action("allow").disabled).toBe(true);
  await click(field("keep_existing"));
  await type(field("name"), "  work ");
  expect(action("allow").disabled).toBe(true);
  await type(field("name"), "Home");
  await click(field("future_read"));
  await click(field("W.write"));
  await type(field("password"), "test-only");
  await click(action("allow"));
  expect(api.verify).toHaveBeenCalledTimes(1);
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      proof: "verified",
      choice: expect.objectContaining({ name: "Home", future_read: true, keep_existing: true }),
    })
  );
  expect(api.decide.mock.calls[0][0].choice).not.toHaveProperty("replace_id");
});

it("cannot follow a late verification or reuse a request in another session", async () => {
  const gate = heldChange<{ proof: string }>();
  api.verify.mockReturnValue(gate.sent);
  await consent();
  await click(field("project"));
  await click(field("W.write"));
  await type(field("password"), "test-only");
  await click(action("allow"));
  await act(async () => {
    signedIn("another");
    gate.answer({ proof: "late" });
  });
  expect(api.decide).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("Project");
});

it.each([{ targets: [] }, { rights: [] }])("offers rejection without any workspace or tool", async (data) => {
  await consent(data);
  expect(action("allow").disabled).toBe(true);
  await click(action("deny"));
  expect(api.decide).toHaveBeenCalledWith({ handle, decision_token: "single", allow: false });
});

it("never follows an unexpected redirect, and announces failure with focus", async () => {
  api.decide.mockResolvedValue({ redirect: "https://unrelated.example.org/done" });
  await consent();
  await click(action("deny"));
  expect(navigate).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(host.querySelector('[role="alert"]'));
});

it("keeps disconnect an explicit reviewed action and revalidates the list", async () => {
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.connections.empty");
  api.items = [old];
  api.review.mockResolvedValue({ connection: old, decision_token: "single" });
  await draw(<ConnectionsPage />);
  await click(action("review"));
  expect(api.disconnect).not.toHaveBeenCalled();
  await click(action("disconnect"));
  expect(api.disconnect).toHaveBeenCalledWith("one", { decision_token: "single", version: 4 });
  expect(api.mutate).toHaveBeenCalledOnce();
});

it("drops earlier write access and password when switching project scope, and starts fresh on refresh", async () => {
  await consent();
  await click(field("project"));
  await click(field("W.write"));
  await type(field("password"), "test-only");
  await click(field("all_projects"));
  expect(field("W.write").checked).toBe(false);
  expect(field("password")).toBeNull();
  await draw(null);
  await consent();
  expect(api.present).toHaveBeenCalledTimes(2);
  expect(action("allow").disabled).toBe(true);
  expect(api.decide).not.toHaveBeenCalled();
});

it("closes an expired request and keeps a late presentation out of another login", async () => {
  await consent({ expires_at: "2000-01-01" });
  expect(action("allow")).toBeNull();
  expect(bindRequest("x")).toBeUndefined();
  await draw(null);
  window.history.replaceState(null, "", "/settings/connections/authorize#request=" + handle);
  captureRequest();
  const gate = heldChange<ConsentView>();
  api.present.mockReturnValue(gate.sent);
  await draw(<ConsentPage />);
  await act(async () => {
    signedIn("another");
    gate.answer(view());
  });
  expect(host.textContent).not.toContain("Client");
  expect(action("allow")).toBeNull();
});

it("lets the user decline after a failed verification, with focus on the error and no retained password", async () => {
  api.verify.mockRejectedValue(new Error("sensitive"));
  await consent();
  await click(field("project"));
  await click(field("W.write"));
  await type(field("password"), "test-only");
  await click(action("allow"));
  expect(field("password").value).toBe("");
  expect(host.textContent).not.toContain("sensitive");
  expect(document.activeElement).toBe(host.querySelector('[role="alert"]'));
  expect(api.decide).not.toHaveBeenCalled();
  await click(action("deny"));
  expect(api.decide).toHaveBeenCalledWith({ handle, decision_token: "single", allow: false });
});

it("starts at Cancel on review and never replays a previous review after a refresh or account change", async () => {
  api.items = [old];
  api.review.mockResolvedValue({ connection: old, decision_token: "single" });
  await draw(<ConnectionsPage />);
  await click(action("review"));
  expect(document.activeElement).toBe(action("cancel"));
  await click(action("cancel"));
  expect(action("disconnect")).toBeNull();
  await click(action("review"));
  await draw(null);
  await draw(<ConnectionsPage />);
  expect(action("disconnect")).toBeNull();
  const gate = heldChange<{ connection: ConnectionSummary; decision_token: string }>();
  api.review.mockReturnValue(gate.sent);
  await click(action("review"));
  api.items = [];
  await act(async () => {
    signedIn("another");
    gate.answer({ connection: old, decision_token: "single" });
  });
  expect(host.textContent).not.toContain(old.name);
  expect(action("disconnect")).toBeNull();
  expect(api.disconnect).not.toHaveBeenCalled();
});

it("does not refresh the next login after a late disconnection", async () => {
  api.items = [old];
  api.review.mockResolvedValue({ connection: old, decision_token: "single" });
  const gate = heldChange<void>();
  api.disconnect.mockReturnValue(gate.sent);
  await draw(<ConnectionsPage />);
  await click(action("review"));
  await click(action("disconnect"));
  api.items = [];
  await act(async () => {
    signedIn("another");
    gate.answer();
  });
  expect(api.mutate).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("account_settings.connections.disconnected");
});

it("shows currently allowed actions and own-item limits separately from the original grant", async () => {
  const effective = view().targets[0]!;
  effective.projects[0]!.rights = ["C.context", "R.read"];
  api.items = [{ ...old, effective, tools: [{ name: "get_context", description: "Current access", actions: [] }] }];
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.connections.ceiling");
  expect(host.textContent).toContain("Team");
  expect(host.textContent).toContain("Project");
  expect(host.textContent).toContain("account_settings.connections.own_only");
  expect(host.textContent).not.toContain("account_settings.connections.inactive");
  api.items = [old];
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.connections.inactive");
  expect(action("review")).not.toBeNull();
});

it("renders only the live tool descriptions and actions, even after a disconnect review", async () => {
  const effective = view().targets[0]!;
  const item = {
    ...old,
    effective,
    tools: [
      { name: "get_context", description: "Show the current account", actions: [] },
      { name: "find_people", description: "Check eligible members", actions: ["assign", "mention"] },
    ],
  };
  api.items = [item];
  api.review.mockResolvedValue({ connection: item, decision_token: "single" });
  await draw(<ConnectionsPage />);
  expect(Array.from(host.querySelectorAll("article code"), (el) => el.textContent)).toEqual([
    "get_context",
    "find_people",
  ]);
  expect(host.textContent).toContain("Show the current account");
  expect(host.textContent).toContain("assign, mention");
  expect(host.textContent).not.toContain("existing_member");
  await click(action("review"));
  api.items = [{ ...old, unavailable_reason: "insufficient_access" }];
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.connections.insufficient_access");
  expect(host.textContent).not.toContain("Check eligible members");
  expect(host.querySelector('button[value="disconnect"]')).toBeNull();
  expect(action("review").hidden).toBe(false);
});

it("distinguishes a disabled service from lost membership and still allows disconnect", async () => {
  api.items = [{ ...old, unavailable_reason: "service_disabled" }];
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.connections.service_disabled");
  expect(host.textContent).not.toContain("account_settings.connections.inactive");
  expect(action("review").hidden).toBe(false);
});

it("does not serialize a password or let a frozen page restore a permission decision", async () => {
  await consent();
  await click(field("project"));
  await click(field("W.write"));
  await type(field("password"), "test-only");
  expect(host.innerHTML).not.toContain("test-only");
  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  });
  expect(host.textContent).toBe("");
  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  expect(api.present).toHaveBeenCalledTimes(2);
  expect(field("password")).toBeNull();
  expect(action("allow").disabled).toBe(true);
});

it("discards disconnect details when the browser freezes and restores the page", async () => {
  api.items = [old];
  api.review.mockResolvedValue({ connection: old, decision_token: "single" });
  await draw(<ConnectionsPage />);
  await click(action("review"));
  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  });
  expect(host.textContent).toBe("");
  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  expect(action("disconnect")).toBeNull();
});

const approvalID = "0199a2b4-0000-7000-8000-000000000005";
function change(highRisk = false): ApprovalView {
  return {
    decision_token: "private-challenge",
    approval: {
      id: approvalID,
      application: "Studio",
      connection: "Ops",
      workspace: "Platform",
      connection_id: old.id,
      tool: "batch_update_issues",
      steps: 2,
      completed: 0,
      changes: ["WEB-1 high", "WEB-2 <img src=x> high"],
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 120_000).toISOString(),
      status: "approval_required",
      high_risk: highRisk,
    },
  };
}
function directApproval() {
  window.history.replaceState(null, "", "/settings/connections#approval=" + approvalID);
  captureRequest();
}
async function approvals(reviewed: ApprovalView) {
  api.items = [old];
  api.recent = [{ ...reviewed.approval, changes: [] }];
  api.presentApproval.mockResolvedValue(reviewed);
  directApproval();
  await draw(
    <StrictMode>
      <ConnectionsPage />
    </StrictMode>
  );
}
it("reviews only frozen changes and approves without an execute command", async () => {
  await approvals(change());
  expect(window.location.hash).toBe("");
  expect(api.presentApproval).toHaveBeenCalledExactlyOnceWith(approvalID);
  expect(host.textContent).toContain("WEB-1 high");
  expect(host.textContent).toContain("WEB-2 <img src=x> high");
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).not.toContain("private-challenge");
  expect(document.activeElement).toBe(action("back-to-list"));
  expect(api.decideApproval).not.toHaveBeenCalled();
  await click(action("approve"));
  expect(api.verifyApproval).not.toHaveBeenCalled();
  expect(api.decideApproval).toHaveBeenCalledExactlyOnceWith(approvalID, {
    decision_token: "private-challenge",
    allow: true,
  });
  expect(action("approve")).toBeNull();
  expect(api.reload).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("account_settings.approvals.approved");
});
it("requires current password for elevated approval, clears it after failure and always allows refusal", async () => {
  await approvals(change(true));
  expect(action("approve").disabled).toBe(true);
  api.verifyApproval.mockRejectedValue(new Error());
  await type(field("approval-password"), "test-only");
  await click(action("approve"));
  expect(api.verifyApproval).toHaveBeenCalledWith(approvalID, {
    decision_token: "private-challenge",
    password: "test-only",
  });
  expect(api.decideApproval).not.toHaveBeenCalled();
  expect(field("approval-password").value).toBe("");
  await click(action("refuse"));
  expect(api.decideApproval).toHaveBeenCalledExactlyOnceWith(approvalID, {
    decision_token: "private-challenge",
    allow: false,
  });
  expect(host.textContent).toContain("account_settings.approvals.refused");
});
it("reloads a selected approval without persisting a password or proof, then records a verified decision", async () => {
  await approvals(change(true));
  await type(field("approval-password"), "test-only");
  await draw(null);
  await draw(<ConnectionsPage />);
  expect(api.presentApproval).toHaveBeenCalledTimes(2);
  expect(field("approval-password").value).toBe("");
  await click(action("back-to-list"));
  expect(action("approve")).toBeNull();
  await click(action("open-approval"));
  await type(field("approval-password"), "test-only");
  api.verifyApproval.mockResolvedValue({ proof: "short" });
  await click(action("approve"));
  expect(api.decideApproval).toHaveBeenCalledWith(approvalID, {
    decision_token: "private-challenge",
    allow: true,
    proof: "short",
  });
});
it("hides expired approval details", async () => {
  const reviewed = change();
  reviewed.approval.expires_at = "2000-01-01";
  await approvals(reviewed);
  expect(action("approve")).toBeNull();
  expect(host.textContent).not.toContain("WEB-1 high");
  expect(host.textContent).toContain("account_settings.approvals.unavailable");
});
it("never approves when the password answer arrives in another login", async () => {
  const gate = heldChange<{ proof: string }>();
  api.verifyApproval.mockReturnValue(gate.sent);
  await approvals(change(true));
  await type(field("approval-password"), "test-only");
  await click(action("approve"));
  api.items = [];
  api.recent = [];
  await act(async () => {
    signedIn("another");
    gate.answer({ proof: "short" });
  });
  expect(host.textContent).not.toContain("WEB-1 high");
  expect(api.decideApproval).not.toHaveBeenCalled();
});
it("discards a late review and requires fresh inspection after a lost result", async () => {
  const gate = heldChange<ApprovalView>();
  api.presentApproval.mockReturnValue(gate.sent);
  api.items = [old];
  directApproval();
  await draw(<ConnectionsPage />);
  await act(async () => {
    signedIn("another");
    gate.answer(change());
  });
  expect(host.textContent).not.toContain("WEB-1 high");
  await draw(null);
  await approvals(change());
  api.decideApproval.mockRejectedValue(new Error());
  await click(action("approve"));
  expect(action("approve")).toBeNull();
  expect(host.textContent).toContain("account_settings.approvals.unknown");
});

function personalReview(kind: string, ready = false) {
  const v = change();
  Object.assign(v.approval, {
    handoff: kind,
    status: ready ? "prepared" : "approval_required",
    steps: 1,
    changes: ["Frozen"],
  });
  return v;
}
it("requires an explicit personal submission after approval and shows only committed notification facts", async () => {
  await approvals(personalReview("notifications"));
  await click(action("approve"));
  expect(api.handoffApproval).not.toHaveBeenCalled();
  expect(action("approve")).toBeNull();
  api.handoffApproval.mockResolvedValue({
    status: "partial",
    notifications: [{ kind: "all", marked: 1000, batches: 1, finished: false, remaining: 0 }],
  });
  await click(action("handoff-notifications"));
  expect(api.handoffApproval).toHaveBeenCalledExactlyOnceWith(approvalID, { decision_token: "private-challenge" });
  expect(host.textContent).toContain("1000");
  expect(action("handoff-notifications")).toBeNull();
  await click(action("finish-handoff"));
  expect(api.reload).toHaveBeenCalled();
});
it("opens a reviewed transfer only in this login and discards signed links on closing", async () => {
  await approvals(personalReview("open", true));
  expect(action("approve")).toBeNull();
  const url = "https://storage.example.org/preview?download=short";
  api.handoffApproval.mockResolvedValue({
    status: "opened",
    url,
    expires_at: new Date(Date.now() + 60000).toISOString(),
  });
  await click(action("handoff-open"));
  const pop = vi.spyOn(window, "open").mockReturnValue(null);
  try {
    expect(host.querySelector("a[data-testid='handoff-link']")).toBeNull();
    expect(host.innerHTML.includes(url)).toBe(false);
    await click(host.querySelector<HTMLButtonElement>("button[data-testid='handoff-link']")!);
    expect(pop).toHaveBeenCalledExactlyOnceWith(url, "_blank", "noopener,noreferrer");
  } finally {
    pop.mockRestore();
  }
  await click(action("finish-handoff"));
  expect(host.querySelector("a[data-testid='handoff-link']")).toBeNull();
});
it("rejects invalid download destinations and never repeats an unknown result", async () => {
  await approvals(personalReview("open", true));
  api.handoffApproval.mockResolvedValue({
    status: "opened",
    url: "javascript:alert(0)",
    expires_at: new Date(Date.now() + 60000).toISOString(),
  });
  await click(action("handoff-open"));
  expect(host.querySelector("a[data-testid='handoff-link']")).toBeNull();
  expect(action("handoff-open")).toBeNull();
  expect(host.textContent).toContain("account_settings.approvals.unknown");
});
async function chooseUpload() {
  await approvals(personalReview("upload", true));
  expect(action("handoff-upload").disabled).toBe(true);
  const file = new File(["abc"], "a.txt", { type: "text/plain" });
  const input = field("handoff-file");
  Object.defineProperty(input, "files", { value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const upload = {
    method: "PUT",
    headers: [{ name: "Content-Type", value: file.type }],
    url: "/upload?transfer=private",
    expires_at: new Date(Date.now() + 60000).toISOString(),
  };
  api.handoffApproval
    .mockResolvedValueOnce({ status: "waiting_upload", upload })
    .mockResolvedValueOnce({ status: "bound" });
  return { file, upload };
}
it("uploads the exact selected file outside the API and completes with no client-provided ID", async () => {
  const { file, upload } = await chooseUpload();
  await click(action("handoff-upload"));
  expect(api.putAsset).toHaveBeenCalledExactlyOnceWith(file, upload, expect.any(AbortSignal));
  expect(api.handoffApproval.mock.calls).toEqual([
    [approvalID, { decision_token: "private-challenge", file: { name: "a.txt", content_type: "text/plain", size: 3 } }],
    [approvalID, { decision_token: "private-challenge", complete: true }],
  ]);
  expect(host.textContent).toContain("account_settings.handoff.bound");
  expect(host.textContent).not.toContain(upload.url);
});
it("aborts the transfer and never completes a previous login's file", async () => {
  await chooseUpload();
  const gate = heldChange<void>();
  api.putAsset.mockReturnValue(gate.sent);
  await click(action("handoff-upload"));
  expect(api.putAsset).toHaveBeenCalledTimes(1);
  await act(async () => {
    signedIn("another");
    gate.answer();
  });
  expect(api.putAsset.mock.calls[0]?.[2].aborted).toBe(true);
  expect(api.handoffApproval).toHaveBeenCalledTimes(1);
});

it("warns that a failed file transfer was not confirmed and sends no completion", async () => {
  await chooseUpload();
  api.putAsset.mockRejectedValue(new Error("private server diagnostic"));
  await click(action("handoff-upload"));
  expect(api.handoffApproval).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain("account_settings.handoff.transfer_failed");
  expect(host.textContent).not.toContain("private server diagnostic");
  expect(field("handoff-file")).toBeNull();
});
it("does not tell the user to upload again when the final response was lost", async () => {
  await chooseUpload();
  api.handoffApproval.mockReset();
  api.handoffApproval
    .mockResolvedValueOnce({ status: "waiting_upload", upload: {} })
    .mockRejectedValueOnce(new Error("private"));
  await click(action("handoff-upload"));
  expect(api.handoffApproval).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("account_settings.handoff.confirm_unknown");
  expect(action("handoff-upload")).toBeNull();
});

it("offers whole-tab actions only for full coverage and avoids visit trimming in an own-only project", async () => {
  const sample = view();
  const personalRights = ["N.record", "N.folder", "N.rename", "N.mark_all", "N.remove", "N.move"];
  const project = sample.targets[0]!.projects[0]!;
  project.rights = [...project.rights, ...personalRights];
  sample.rights.push(
    ...personalRights.map((key) => ({
      key,
      daily: false,
      write: true,
      elevated: false,
      tool: "personal",
      label: key,
      description: key,
    }))
  );
  await consent(sample);
  await click(field("project"));
  for (const k of ["N.record", "N.folder", "N.rename", "N.mark_all"]) expect(field(k)).toBeNull();
  expect(field("N.remove")).not.toBeNull();
  await click(field("all_projects"));
  expect(field("N.mark_all")).not.toBeNull();
  expect(field("N.folder")).not.toBeNull();
  expect(field("N.record")).toBeNull();
});

const hookConnection = {
  ...old,
  tools: [{ name: "manage_webhook", actions: ["create", "update"], description: "Manage webhooks" }],
};
it("requests a fresh connection review before sending an address and clears it after use", async () => {
  api.items = [old];
  await draw(<ConnectionsPage />);
  expect(action("destination")).toBeNull();
  api.items = [hookConnection];
  api.review.mockResolvedValue({ connection: hookConnection, decision_token: "reviewed" });
  api.prepareDestination.mockResolvedValue({
    destination_ref: "dest_only",
    domain: "…",
    expires_at: new Date(Date.now() + 60000).toISOString(),
  });
  await draw(<ConnectionsPage />);
  await click(action("destination"));
  await type(field("destination-url"), "https://webhook.invalid/secret");
  await click(action("prepare-destination"));
  expect(api.prepareDestination).toHaveBeenCalledExactlyOnceWith(old.id, {
    action: "create",
    url: "https://webhook.invalid/secret",
    decision_token: "reviewed",
    version: 4,
  });
  expect(api.disconnect).not.toHaveBeenCalled();
  expect(field("destination-ref").value).toBe("dest_only");
  expect(field("destination-url")).toBeNull();
  expect(host.innerHTML).not.toContain("/secret");
  await click(action("close-destination"));
  expect(field("destination-ref")).toBeNull();
});
it("requires a target for updates and discards a destination answer in another login", async () => {
  const item = { ...hookConnection, tools: [{ ...hookConnection.tools[0]!, actions: ["update"] }] };
  api.items = [item];
  api.review.mockResolvedValue({ connection: item, decision_token: "reviewed" });
  const gate = heldChange<{ destination_ref: string }>();
  api.prepareDestination.mockReturnValue(gate.sent);
  await draw(<ConnectionsPage />);
  await click(action("destination"));
  await type(field("destination-url"), "https://webhook.invalid");
  expect(action("prepare-destination").disabled).toBe(true);
  await type(field("destination-hook"), "ref_one");
  await click(action("prepare-destination"));
  expect(api.prepareDestination).toHaveBeenCalledWith(
    old.id,
    expect.objectContaining({ action: "update", hook: "ref_one" })
  );
  api.items = [];
  await act(async () => {
    signedIn("another");
    gate.answer({ destination_ref: "foreign" });
  });
  expect(host.innerHTML).not.toContain("foreign");
});
it("shows one-time webhook material only in this session after personal submission", async () => {
  await approvals(personalReview("webhook", true));
  api.handoffApproval.mockResolvedValue({ status: "secret_rotated", secret: "private-value" });
  await click(action("handoff-webhook"));
  expect(api.handoffApproval).toHaveBeenCalledExactlyOnceWith(approvalID, { decision_token: "private-challenge" });
  expect(field("handoff-secret").value).toBe("private-value");
  expect(action("handoff-webhook")).toBeNull();
  await click(action("finish-handoff"));
  expect(host.innerHTML).not.toContain("private-value");
});
it("builds private invitation links without navigating or sending on the user's behalf", async () => {
  await approvals(personalReview("invitations", true));
  api.handoffApproval.mockResolvedValue({
    status: "invites_created",
    invitations: [{ id: "id1", email: "someone@example.org", token: "local only" }],
  });
  await click(action("handoff-invitations"));
  expect(field("handoff-invite").value).toBe(
    window.location.origin + "/workspace-invitations?invitation_id=id1&token=local+only"
  );
  expect(host.querySelector('a[href*="token="]')).toBeNull();
  expect(action("handoff-invitations")).toBeNull();
  await click(action("finish-handoff"));
  expect(field("handoff-invite")).toBeNull();
});
it("does not retry a lost private response or expose a mismatched secret", async () => {
  await approvals(personalReview("webhook", true));
  api.handoffApproval.mockRejectedValue(new Error("ambiguous"));
  await click(action("handoff-webhook"));
  expect(action("handoff-webhook")).toBeNull();
  expect(host.textContent).toContain("account_settings.handoff.unknown_secret");
  await draw(null);
  await approvals(personalReview("invitations", true));
  api.handoffApproval.mockResolvedValue({ status: "secret_created", secret: "wrong-kind" });
  await click(action("handoff-invitations"));
  expect(host.innerHTML).not.toContain("wrong-kind");
});

const bootstrapRights = ["C.receipt", "C.key", "C.resume", "A.create_workspace"];
function initialView() {
  const target = { id: "bootstrap", name: "Create a workspace", slug: "", rights: bootstrapRights, projects: [] };
  const viewRights = bootstrapRights.map((key) => ({
    key,
    tool: "manage_workspace",
    daily: false,
    label: key,
    description: key,
    write: !key.startsWith("C."),
    elevated: key.startsWith("A."),
  }));
  return { targets: [target], existing: [], rights: viewRights };
}
it("requires an explicit, non-persistent bootstrap request for a user without a workspace", async () => {
  await consent(initialView());
  expect(action("allow").disabled).toBe(true);
  expect(field("all_projects")).toBeNull();
  expect(field("future_read")).toBeNull();
  expect(field("persistent")).toBeNull();
  expect(host.textContent).toContain("account_settings.connections.short");
  expect(host.textContent).not.toContain("account_settings.connections.allow_renewal");
  expect(host.textContent).not.toContain("account_settings.connections.reauthorize");
  expect(field("bootstrap").checked).toBe(false);
  await click(field("bootstrap"));
  expect(action("allow").disabled).toBe(true);
  await type(field("password"), "test-only");
  await click(action("allow"));
  expect(api.verify).toHaveBeenCalledTimes(1);
  expect(api.decide).toHaveBeenCalledWith(
    expect.objectContaining({
      choice: expect.objectContaining({
        workspace_id: "bootstrap",
        all_projects: true,
        rights: bootstrapRights,
        projects: [],
        future_read: false,
        persistent: false,
      }),
    })
  );
});
it("clears ordinary selection, future access and persistence before offering one-time creation", async () => {
  const initial = initialView();
  const ordinary = view();
  await consent({
    targets: [...ordinary.targets, ...initial.targets],
    rights: [...ordinary.rights, ...initial.rights],
  });
  await click(field("all_projects"));
  await click(field("future_read"));
  await click(field("persistent"));
  const select = host.querySelector<HTMLSelectElement>("select[name=workspace_id]")!;
  await act(async () => {
    select.value = "bootstrap";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(action("allow").disabled).toBe(true);
  expect(field("bootstrap").checked).toBe(false);
  await click(field("bootstrap"));
  await type(field("password"), "test-only");
  await act(async () => {
    select.value = "space";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(field("persistent").checked).toBe(false);
  expect(field("all_projects").checked).toBe(false);
  expect(field("password")).toBeNull();
  expect(action("allow").disabled).toBe(true);
});
it("does not describe a one-time bootstrap as access to every project", async () => {
  api.items = [{ ...old, workspace_id: "bootstrap", rights: bootstrapRights, future_read: false }];
  await draw(<ConnectionsPage />);
  expect(host.textContent).toContain("account_settings.bootstrap.title");
  expect(host.textContent).not.toContain("account_settings.connections.all");
});

it("distinguishes workspace-only admin choices from project membership changes", async () => {
  const v = view();
  const whole = ["M.directory", "M.add", "J.delete", "X.project", "W.delete", "W.delete_intake", "X.issue"];
  const local = ["M.set_role", "M.remove", "J.update", "R.issue", "D.delete"];
  const project = v.targets[0]!.projects[0]!;
  project.own_only = false;
  project.rights = [...project.rights, ...whole, ...local];
  for (const key of [...whole, ...local]) v.rights.push({ ...v.rights[2]!, key, label: key });
  await consent(v);
  await click(field("project"));
  for (const key of whole) expect(field(key) !== null, key).toBe(false);
  for (const key of local) expect(field(key) !== null, key).toBe(true);
  await click(field("all_projects"));
  for (const key of [...whole, ...local]) expect(field(key) !== null, key).toBe(true);
  await click(field("M.add"));
  await click(field("all_projects"));
  await click(field("project"));
  expect(field("M.add")).toBeNull();
  await click(field("all_projects"));
  expect(field("M.add").checked).toBe(false);
});
it("does not offer an issue cascade through an own-only or unreadable project", async () => {
  const v = view();
  const project = v.targets[0]!.projects[0]!;
  const denied = [
    "W.delete",
    "W.delete_intake",
    "X.issue",
    "D.delete",
    "J.delete",
    "X.project",
    "A.delete",
    "X.workspace",
  ];
  project.rights = [...project.rights, ...denied, "R.issue"];
  for (const key of [...denied, "R.issue"]) v.rights.push({ ...v.rights[2]!, key, label: key });
  await consent(v);
  await click(field("all_projects"));
  for (const key of denied) expect(field(key) !== null, key).toBe(false);
});

it("keeps workspace removal available to the owner of an empty workspace", async () => {
  const v = view();
  const keys = ["A.delete", "X.workspace"];
  v.targets[0]!.projects = [];
  v.targets[0]!.rights = [...rights, ...keys];
  for (const key of keys) v.rights.push({ ...v.rights[2]!, key, label: key });
  await consent(v);
  await click(field("all_projects"));
  for (const key of keys) expect(field(key) !== null, key).toBe(true);
});

it("selects eligible rights in bulk only on request, with a separate sensitive choice and scope reset", async () => {
  const current = writingView();
  current.rights.push({ ...current.rights[2]!, key: "A.delete" });
  await consent(current);
  expect(field("select_all_rights")).toBeNull();
  await click(field("project"));
  const all = field("select_all_rights");
  expect(all).not.toBeNull();
  expect(all.indeterminate).toBe(true);
  await click(all);
  expect(field("W.batch").checked).toBe(true);
  expect(field("W.write").checked).toBe(false);
  expect(field("A.delete")).toBeNull();
  expect(field("persistent").checked).toBe(false);
  expect(field("all_projects").checked).toBe(false);
  await click(action("include-elevated"));
  expect(field("W.write").checked).toBe(true);
  expect(all.checked).toBe(true);
  await click(field("W.title"));
  expect(all.indeterminate).toBe(true);
  await click(action("clear-rights"));
  expect(field("C.context").checked).toBe(false);
  expect(field("W.write").checked).toBe(false);
  expect(action("allow").disabled).toBe(true);
  await click(all);
  await click(field("all_projects"));
  expect(action("include-elevated")).toBeNull();
  expect(field("W.batch").checked).toBe(false);
  expect(api.decide).not.toHaveBeenCalled();
});

it("selects and clears all non-elevated actions with a single checkbox", async () => {
  const current = writingView();
  current.rights = current.rights.filter((r) => !r.elevated);
  await consent(current);
  await click(field("project"));
  const all = field("select_all_rights");
  expect(all).not.toBeNull();
  await click(all);
  expect(all.checked).toBe(true);
  expect(action("include-elevated")).toBeNull();
  await click(all);
  expect(field("C.context").checked).toBe(false);
  expect(field("R.issue").checked).toBe(false);
  expect(api.decide).not.toHaveBeenCalled();
});
