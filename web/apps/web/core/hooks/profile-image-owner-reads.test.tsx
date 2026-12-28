// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observer } from "mobx-react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreContext } from "@/hooks/store/store-context";
import { answered, json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { assetTab } from "@/store/asset/fake-assets";
import type { ProfileImageSource } from "@/store/asset/profile-images";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { loadProjects } from "@/store/project/fake-projects";
import { accountOf, userOf } from "@/store/member/fake-users";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { profileOf, seedAccount } from "@/store/user/fake-account";
import type { RootStore } from "@/store/root.store";
import { useProfileImage, type ProfileImageView } from "./use-profile-image";
import { useWorkspacesFetch } from "./use-workspaces-fetch";
import { useWorkspaceMembersFetch } from "./use-workspace-members-fetch";
import { useCurrentUserFetch } from "./use-current-user-fetch";
import { useProjectRead } from "./use-project-read";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "owner-read-session" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
let tab: Awaited<ReturnType<typeof assetTab>>;
let renderer: Root;
let container: HTMLDivElement;
let view: ProfileImageView;
let cache: Map<string, never>;
const Image = observer(function Image({ source }: { source: ProfileImageSource }) {
  view = useProfileImage(source);
  return view.url ? <img src={view.url} alt="profile" /> : <span>placeholder</span>;
});
// The page's canonical hooks and actual host calls; none of these fetchers is an image test double.
function PageRead({ source }: { source: ProfileImageSource }) {
  useWorkspacesFetch(source.kind === "workspace");
  useWorkspaceMembersFetch(source.kind === "member" ? tab.workspace : null);
  useCurrentUserFetch(source.kind === "self");
  useProjectRead(source.kind === "project" ? source.projectID : undefined);
  return null;
}
async function render(source: ProfileImageSource, page: boolean, images: boolean | number = true) {
  await act(async () =>
    renderer.render(
      <SWRConfig value={{ provider: () => cache, revalidateOnMount: true }}>
        <StoreContext.Provider value={tab.app}>
          {page && <PageRead source={source} />}
          {Array.from({ length: Number(images) }, (_, index) => (
            <Image key={index} source={source} />
          ))}
        </StoreContext.Provider>
      </SWRConfig>
    )
  );
  await act(async () => vi.advanceTimersByTimeAsync(0));
}
const expiry = () => new Date(Date.now() + 60_000).toISOString();
const user = () => ({ ...accountOf("caller"), avatar_url: "/static/image", avatar_url_expires_at: expiry() });
const member = () =>
  membershipOf(
    "bob",
    {
      workspace_id: tab.workspace.id,
      member: { ...userOf("bob"), avatar_url: "/static/image", avatar_url_expires_at: expiry() },
    },
    tab.workspace.slug
  );
const project = () => ({ ...tab.project, cover_image_url: "/static/image", cover_image_url_expires_at: expiry() });
const sourceOf = (kind: ProfileImageSource["kind"]): ProfileImageSource =>
  kind === "self"
    ? { kind, image: "avatar" }
    : kind === "workspace"
      ? { kind, workspaceID: tab.workspace.id }
      : kind === "project"
        ? { kind, workspaceID: tab.workspace.id, projectID: tab.project.id }
        : { kind, workspaceID: tab.workspace.id, memberID: "u-bob" };
function path(source: ProfileImageSource) {
  return source.kind === "self"
    ? "/api/v0/me"
    : source.kind === "workspace"
      ? "/api/v0/workspaces"
      : source.kind === "project"
        ? `/api/v0/projects/${source.projectID}`
        : `/api/v0/workspaces/${tab.workspace.slug}/members`;
}
function body(source: ProfileImageSource) {
  return source.kind === "self"
    ? user()
    : source.kind === "workspace"
      ? { data: [tab.workspace] }
      : source.kind === "project"
        ? project()
        : { data: [member()] };
}
function fetchOwner(source: ProfileImageSource): Promise<unknown> {
  return source.kind === "self"
    ? tab.app.user.fetchCurrentUser()
    : source.kind === "workspace"
      ? tab.app.workspaceRoot.fetchWorkspaces()
      : source.kind === "project"
        ? tab.app.projectRoot.project.fetchProject(source.projectID)
        : tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace);
}
const queries = (source: ProfileImageSource) => tab.nerve.calls.filter((call) => call.path === path(source));
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: Date.parse("2026-11-04T10:00:00Z") });
  tab = await assetTab();
  tab.workspace = { ...tab.workspace, logo_url: "/static/image", logo_url_expires_at: expiry() };
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [project()]);
  await seedAccount(tab.nerve, tab.app.user, user());
  await answered(
    tab.nerve,
    () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace),
    ["GET", `/api/v0/workspaces/${tab.workspace.slug}/members`],
    { data: [member()] },
    "fixture member"
  );
  tab.nerve.calls.length = 0;
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/me/profile") call.answer(json(200, profileOf()));
  };
  cache = new Map<string, never>();
  container = document.createElement("div");
  document.body.append(container);
  renderer = createRoot(container);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  tab.app.dispose();
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 %s page and image share one owner request",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, true);
    await act(async () => until(() => queries(source).length > 0 && view.loading, "both views reading"));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    const count = queries(source).length;
    await act(async () => {
      for (const call of queries(source)) call.answer(json(200, body(source)));
    });
    expect(count).toBe(1);
    await act(async () => until(() => !!container.querySelector("img"), "shared current image"));
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 a %s page joining an in-flight image read does not fetch again",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => until(() => queries(source).length === 1, "image request"));
    await render(source, true);
    const count = queries(source).length;
    await act(async () => {
      for (const call of queries(source)) call.answer(json(200, body(source)));
    });
    expect(count).toBe(1);
    await act(async () => until(() => !!container.querySelector("img"), "successful shared answer"));
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 a newer successful %s owner read replaces old image proof without stranding it",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => until(() => queries(source).length === 1, "old image request"));
    const next = track(fetchOwner(source));
    await act(async () => until(() => queries(source).length === 2, "new host request"));
    await act(async () => queries(source)[1]!.answer(json(200, body(source))));
    await act(async () => until(() => next.settled, "new host answer"));
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    await act(async () => until(() => !view.loading, "old image settled"));
    expect(view.error).toBeUndefined();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 a late failed %s owner read cannot erase newer successful proof",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    const next = track(fetchOwner(source));
    await act(async () => until(() => queries(source).length === 2, "new host request"));
    await act(async () => queries(source)[1]!.answer(json(200, body(source))));
    await act(async () => until(() => next.settled, "new host answer"));
    await act(async () => queries(source)[0]!.answer(problem(403, "forbidden")));
    expect(view.error).toBeUndefined();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 a failed newer %s owner read cannot be authorized by an old success; explicit retry recovers",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    const next = track(fetchOwner(source));
    await act(async () => until(() => queries(source).length === 2, "new host request"));
    await act(async () => queries(source)[1]!.answer(problem(403, "forbidden")));
    await act(async () => until(() => next.settled, "new refusal"));
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    expect(view.error).toBeDefined();
    expect(container.querySelector("img")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(queries(source)).toHaveLength(2);
    const retry = track(view.retry());
    await act(async () => until(() => queries(source).length === 3, "manual retry"));
    await act(async () => queries(source)[2]!.answer(json(200, body(source))));
    await act(async () => until(() => retry.settled, "retry success"));
    expect(view.error).toBeUndefined();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 completed %s SWR cache cannot authorize a newly mounted image",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, true, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    await render(source, true);
    expect(container.querySelector("img")).toBeNull();
    await act(async () => until(() => queries(source).length === 2, "the image's own read"));
    await act(async () => queries(source)[1]!.answer(json(200, body(source))));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "a remounted %s image shows by the proof in hand, and reads again once its address has run out",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    await render(source, false, false);
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    await render(source, false);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
    await render(source, false, false);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(queries(source)).toHaveLength(1);
    await render(source, false);
    expect(container.querySelector("img")).toBeNull();
    expect(queries(source)).toHaveLength(2);
    tab.workspace = { ...tab.workspace, logo_url_expires_at: expiry() };
    await act(async () => queries(source)[1]!.answer(json(200, body(source))));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "a %s image mounted beside a proven one reads nothing, past the time SWR joins reads in",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    await render(source, false, 2);
    // SWR defers a cached mount's read to the next animation frame.
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(queries(source)).toHaveLength(1);
    expect(container.querySelectorAll("img")).toHaveLength(2);
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "a proven %s image stays while another reads its owner, and changes with the answer",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    let next = track(Promise.resolve<unknown>(undefined));
    await act(async () => {
      next = track(fetchOwner(source));
      await until(() => queries(source).length === 2, "another's read");
    });
    expect(view.loading).toBe(true);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
    const fresh = JSON.parse(JSON.stringify(body(source)).replaceAll("/static/image", "/static/fresh"));
    await act(async () => queries(source)[1]!.answer(json(200, fresh)));
    await act(async () => until(() => next.settled, "another's answer"));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/fresh");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "a proven %s image outlasts a failed read of its owner until its own address runs out, then asks once",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    const next = track(fetchOwner(source));
    await act(async () => until(() => queries(source).length === 2, "another's read"));
    await act(async () => queries(source)[1]!.answer(problem(503, "server_busy")));
    await act(async () => until(() => next.settled, "another's failure"));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
    // An image that shows has nothing to retry.
    expect(view.error).toBeUndefined();
    await act(async () => vi.advanceTimersByTimeAsync(61_000));
    expect(container.querySelector("img")).toBeNull();
    expect(queries(source)).toHaveLength(3);
    await act(async () => queries(source)[2]!.answer(problem(503, "server_busy")));
    await act(async () => vi.advanceTimersByTimeAsync(180_000));
    expect(queries(source)).toHaveLength(3);
    expect(view.error).toBeDefined();
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "a proven %s image goes once nerve denies the read of its owner",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    const next = track(fetchOwner(source));
    await act(async () => until(() => queries(source).length === 2, "another's read"));
    await act(async () => queries(source)[1]!.answer(problem(403, "forbidden")));
    await act(async () => until(() => next.settled, "nerve's refusal"));
    expect(container.querySelector("img")).toBeNull();
    expect(view.error).toBeDefined();
  }
);
/** A workspace's members' avatars, mounted in the order of ids. */
const Members = ({ ids }: { ids: string[] }) => ids.map((id) => <Member key={id} id={id} />);
const Member = observer(function Member({ id }: { id: string }) {
  const image = useProfileImage({ kind: "member", workspaceID: tab.workspace.id, memberID: id });
  return image.url ? <img id={id} src={image.url} alt="" /> : <span>placeholder</span>;
});
async function renderMembers(...ids: string[]) {
  await act(async () =>
    renderer.render(
      <SWRConfig value={{ provider: () => cache, revalidateOnMount: true }}>
        <StoreContext.Provider value={tab.app}>
          <Members ids={ids} />
        </StoreContext.Provider>
      </SWRConfig>
    )
  );
  // SWR defers a cached mount's read to the next animation frame.
  await act(async () => vi.advanceTimersByTimeAsync(100));
}
const shown = (id: string) => container.querySelector(`#${id}`)?.getAttribute("src");
/** The members' list: bob's avatar until his day, and carol's until hers, without one if she has none. */
const memberList = (bobUntil: string, carolUntil: string | null) => {
  const memberOf = (name: string, expires: string | null) =>
    membershipOf(
      name,
      {
        workspace_id: tab.workspace.id,
        member: { ...userOf(name), avatar_url: expires && `/static/${name}`, avatar_url_expires_at: expires },
      },
      tab.workspace.slug
    );
  return { data: [memberOf("bob", bobUntil), memberOf("carol", carolUntil)] };
};
it("a member without a picture mounted first asks for nothing while the proof is in hand", async () => {
  const members = sourceOf("member");
  await renderMembers("u-bob");
  await act(async () => queries(members)[0]!.answer(json(200, memberList(expiry(), null))));
  expect(shown("u-bob")).toBe("/static/bob");
  await renderMembers();
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  await renderMembers("u-carol", "u-bob");
  expect(queries(members)).toHaveLength(1);
  expect(shown("u-bob")).toBe("/static/bob");
});
it("an address that ran out is read again beside one still good, and once that read fails, no more by itself", async () => {
  const members = sourceOf("member");
  const later = new Date(Date.now() + 600_000).toISOString();
  await renderMembers("u-bob");
  await act(async () => queries(members)[0]!.answer(json(200, memberList(expiry(), later))));
  await renderMembers();
  await act(async () => vi.advanceTimersByTimeAsync(61_000));
  await renderMembers("u-carol", "u-bob");
  expect(shown("u-carol")).toBe("/static/carol");
  expect(shown("u-bob")).toBeUndefined();
  expect(queries(members)).toHaveLength(2);
  await act(async () => queries(members)[1]!.answer(problem(503, "server_busy")));
  await renderMembers("u-carol");
  await renderMembers("u-carol", "u-bob");
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  expect(queries(members)).toHaveLength(2);
  expect(shown("u-carol")).toBe("/static/carol");
});
it("once the scope's first read fails, images mounted later ask for nothing by themselves", async () => {
  const members = sourceOf("member");
  await renderMembers("u-bob");
  await act(async () => queries(members)[0]!.answer(problem(503, "server_busy")));
  await renderMembers("u-bob", "u-carol");
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  expect(shown("u-bob")).toBeUndefined();
  expect(queries(members)).toHaveLength(1);
});
it("a read sent before the permission was lost and restored does not prove the restored scope", async () => {
  const members = sourceOf("member");
  await renderMembers("u-bob");
  await act(async () => queries(members)[0]!.answer(json(200, memberList(expiry(), null))));
  await renderMembers();
  const old = track(fetchOwner(members));
  await act(async () => until(() => queries(members).length === 2, "another's read"));
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]));
  // Carol has no picture to read for: the read sent before is still the newest as it answers.
  await renderMembers("u-carol");
  await act(async () => queries(members)[1]!.answer(json(200, memberList(expiry(), null))));
  await act(async () => until(() => old.settled, "another's answer"));
  await renderMembers("u-carol", "u-bob");
  expect(shown("u-bob")).toBeUndefined();
  expect(queries(members)).toHaveLength(3);
  await act(async () => queries(members)[2]!.answer(json(200, memberList(expiry(), null))));
  expect(shown("u-bob")).toBe("/static/bob");
});

/** The owner's answer that gives the image as the file of asset, at url until a day. A member's names no file. */
function signed(kind: "self" | "workspace" | "project", asset: string, url: string, expires: string) {
  if (kind === "self") return { ...user(), avatar_asset_id: asset, avatar_url: url, avatar_url_expires_at: expires };
  if (kind === "workspace")
    return { data: [{ ...tab.workspace, logo_asset_id: asset, logo_url: url, logo_url_expires_at: expires }] };
  return { ...project(), cover_image_asset_id: asset, cover_image_url: url, cover_image_url_expires_at: expires };
}
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1_000).toISOString();
/** Another reader reads source's owner, and nerve answers body. */
async function readBy(source: ProfileImageSource, answer: unknown) {
  const sent = queries(source).length;
  const read = track(fetchOwner(source));
  await act(async () => until(() => queries(source).length === sent + 1, "another's read"));
  await act(async () => queries(source)[sent]!.answer(json(200, answer)));
  await act(async () => until(() => read.settled, "another's answer"));
}
const picture = () => container.querySelector("img");
it.each(["self", "workspace", "project"] as const)(
  "a %s image keeps its address while that is good and the file the same, then takes the one signed later without a read",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, signed(kind, "one", "/static/first", inSeconds(60)))));
    const element = picture();
    expect(element?.getAttribute("src")).toBe("/static/first");
    await readBy(source, signed(kind, "one", "/static/second", inSeconds(300)));
    expect(picture()).toBe(element);
    expect(element?.getAttribute("src")).toBe("/static/first");
    await act(async () => vi.advanceTimersByTimeAsync(61_000));
    expect(picture()?.getAttribute("src")).toBe("/static/second");
    expect(queries(source)).toHaveLength(2);
    // another file is another picture, whatever the address in hand is good for
    await readBy(source, signed(kind, "two", "/static/third", inSeconds(300)));
    expect(picture()?.getAttribute("src")).toBe("/static/third");
  }
);
it.each(["self", "workspace", "project"] as const)(
  "a %s image whose addresses all run out together reads once then, and shows by the answer",
  async (kind) => {
    const source = sourceOf(kind);
    const until60 = inSeconds(60);
    await render(source, false);
    await act(async () => queries(source)[0]!.answer(json(200, signed(kind, "one", "/static/first", until60))));
    await readBy(source, signed(kind, "one", "/static/second", until60));
    expect(picture()?.getAttribute("src")).toBe("/static/first");
    await act(async () => vi.advanceTimersByTimeAsync(61_000));
    expect(picture()).toBeNull();
    expect(queries(source)).toHaveLength(3);
    await act(async () => queries(source)[2]!.answer(json(200, signed(kind, "one", "/static/third", inSeconds(300)))));
    expect(picture()?.getAttribute("src")).toBe("/static/third");
  }
);
it("an address kept that does not load gives way to the one signed later", async () => {
  const source = sourceOf("self");
  await render(source, false);
  await act(async () => queries(source)[0]!.answer(json(200, signed("self", "one", "/static/first", inSeconds(60)))));
  await readBy(source, signed("self", "one", "/static/second", inSeconds(60)));
  expect(picture()?.getAttribute("src")).toBe("/static/first");
  await act(async () => view.onError());
  expect(picture()?.getAttribute("src")).toBe("/static/second");
});
it("an image that turns from the caller's own to another's and back reads the account once", async () => {
  await render(sourceOf("self"), false);
  await act(async () => queries(sourceOf("self"))[0]!.answer(json(200, body(sourceOf("self")))));
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  await render(sourceOf("member"), false);
  await act(async () => queries(sourceOf("member"))[0]!.answer(json(200, body(sourceOf("member")))));
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  await render(sourceOf("self"), false);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  expect(queries(sourceOf("self"))).toHaveLength(1);
});
it("PC3 a restored member scope starts a new read despite an old same-key SWR request", async () => {
  const source = sourceOf("member");
  await render(source, false);
  const old = queries(source)[0]!;
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  expect(container.querySelector("img")).toBeNull();
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(queries(source)).toHaveLength(2);
  await act(async () => old.answer(json(200, body(source))));
  expect(container.querySelector("img")).toBeNull();
  await act(async () => queries(source)[1]!.answer(json(200, body(source))));
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
});
it("the proof in hand ends with its scope's permission while no image shows, and does not come back with it", async () => {
  const source = sourceOf("member");
  await render(source, false);
  await act(async () => queries(source)[0]!.answer(json(200, body(source))));
  await render(source, false, false);
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]));
  await render(source, false);
  expect(container.querySelector("img")).toBeNull();
  expect(queries(source)).toHaveLength(2);
  await act(async () => queries(source)[1]!.answer(json(200, body(source))));
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
});
it("PC3 workspace logo authorization survives unrelated project and membership role changes", async () => {
  const source = sourceOf("workspace");
  await render(source, false);
  await act(async () => loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []));
  await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]));
  await act(async () => queries(source)[0]!.answer(json(200, body(source))));
  expect(view.error).toBeUndefined();
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
});
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 reconnect cannot retry an invalid %s capability behind the explicit retry control",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, true);
    const invalid =
      source.kind === "self"
        ? { ...user(), avatar_url_expires_at: "invalid" }
        : source.kind === "workspace"
          ? { data: [{ ...tab.workspace, logo_url_expires_at: "invalid" }] }
          : source.kind === "project"
            ? { ...project(), cover_image_url_expires_at: "invalid" }
            : { data: [{ ...member(), member: { ...member().member, avatar_url_expires_at: "invalid" } }] };
    await act(async () => queries(source)[0]!.answer(json(200, invalid)));
    expect(view.error).toBeDefined();
    expect(container.querySelector("img")).toBeNull();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(queries(source)).toHaveLength(1);
    expect(view.error).toBeDefined();
    const retry = track(view.retry());
    await act(async () => until(() => queries(source).length === 2, "explicit capability retry"));
    await act(async () => queries(source)[1]!.answer(json(200, body(source))));
    await act(async () => until(() => retry.settled, "explicit retry success"));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/static/image");
  }
);
it.each(["self", "workspace", "project", "member"] as const)(
  "PC3 consecutive %s page mounts retain the existing completed-request deduplication",
  async (kind) => {
    const source = sourceOf(kind);
    await render(source, true, false);
    await act(async () => queries(source)[0]!.answer(json(200, body(source))));
    await act(async () => vi.advanceTimersByTimeAsync(1));
    await render(source, false, false);
    await render(source, true, false);
    // SWR defers a cached mount's revalidation to the next animation frame.
    await act(async () => vi.advanceTimersByTimeAsync(20));
    expect(queries(source)).toHaveLength(1);
  }
);
