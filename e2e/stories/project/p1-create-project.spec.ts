import {
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
  type ProjectCreate,
} from "../../fixtures/api";
import { countProjects, expectProjectCreated } from "../../fixtures/assert/project";
import { accountId, bearer, emailFor, register, registeredPAT } from "../../fixtures/auth";
import { expect, test } from "../../fixtures/test";

// P1, create a project (M3 design 2, 3.17, 3.18). The page version is p1-create-project-page.spec.ts.

/** The answer of GET /api/v0/workspaces/{slug}/project-identifiers/{identifier}. */
async function availability(api: Api, token: string, slug: string, identifier: string): Promise<unknown> {
  const { data, error, response } = await api.GET("/api/v0/workspaces/{slug}/project-identifiers/{identifier}", {
    params: { path: { slug, identifier } },
    headers: bearer(token),
  });
  expect(response.status, `check ${identifier}: ${JSON.stringify(error)}`).toBe(200);
  return data;
}

/** The answer of GET /api/v0/projects/{project_id}: its status, and the project or the problem's code. */
async function read(
  api: Api,
  token: string,
  id: string
): Promise<{ status: number; project?: unknown; code?: string }> {
  const { data, error, response } = await api.GET("/api/v0/projects/{project_id}", {
    params: { path: { project_id: id } },
    headers: bearer(token),
  });
  return data ? { status: response.status, project: data } : { status: response.status, code: error?.code };
}

/** The answer to a createProject whose field the rules do not allow. */
function notAllowed(field: string) {
  return { status: 422, code: "validation_failed", errors: [{ field, code: "not_allowed" }] };
}

// A member creates a project with the admin its lead, both its admins, first in their sidebars, with its six states; a
// taken identifier or name, a name with a forbidden character, a guest, or a lead who is a guest or no member adds
// nothing.
test("P1 (API): a member creates a project with the admin its lead", async ({ api, db }, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = (await registeredPAT(api, adminEmail)).token;
  const memberEmail = emailFor(testInfo, "member");
  const member = (await registeredPAT(api, memberEmail)).token;
  const guestEmail = emailFor(testInfo, "guest");
  const guest = (await registeredPAT(api, guestEmail)).token;
  const stranger = (await register(api, emailFor(testInfo, "stranger"))).access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin, { name: "Acme", slug, timezone: "Asia/Shanghai" });
  const { adminId, memberId, guestId, strangerId, created, web, members, before } =
    await test.step("The stranger admins a workspace of his own", async () => {
      // His role there makes him no lead of Acme's, and each workspace answers for its own identifiers.
      const strangers = slugFor(testInfo, "stranger");
      await createWorkspace(api, stranger, { name: "Stranger", slug: strangers });
      await inviteAndAccept(api, admin, slug, { email: memberEmail, token: member }, 15);
      await inviteAndAccept(api, admin, slug, { email: guestEmail, token: guest }, 5);
      const [adminId, memberId, guestId, strangerId] = await Promise.all(
        [admin, member, guest, stranger].map((token) => accountId(api, token))
      );
      expect(await availability(api, member, slug, "web")).toEqual({ available: true });
      expect(await availability(api, member, slug, "WE-B")).toEqual({ available: false });
      const logo = { in_use: "emoji", emoji: { value: "128640" } } as const;
      const created = await createProject(api, member, slug, {
        name: "Web",
        identifier: "web",
        description: "The site",
        network: 2,
        project_lead_id: adminId,
        logo_props: logo,
      });
      const web = {
        name: "Web",
        identifier: "WEB",
        description: "The site",
        network: 2,
        timezone: "Asia/Shanghai",
        logo_props: logo,
      };
      expect(created).toMatchObject({
        ...web,
        project_lead_id: adminId,
        archived_at: null,
        member_role: 20,
        sort_order: 65535,
        member_ids: [memberId, adminId],
      });
      const members = [
        { email: memberEmail, sort_order: 65535 },
        { email: adminEmail, sort_order: 65535 },
      ];
      expect(await expectProjectCreated(db, slug, web, memberEmail, adminEmail, members)).toBe(created.id);
      expect(await availability(api, admin, slug, "Web")).toEqual({ available: false });
      expect(await availability(api, member, slug, "ops")).toEqual({ available: true });
      expect(await availability(api, stranger, strangers, "web")).toEqual({ available: true });
      const before = await countProjects(db);
      return { adminId, memberId, guestId, strangerId, created, web, members, before };
    });
  await test.step("Each refused, all at once: none writes", async () => {
    const refusals: { token: string; body: ProjectCreate; want: { status: number; code: string } }[] = [
      {
        token: member,
        body: { name: "Web 2", identifier: "Web" },
        want: { status: 409, code: "project.identifier_taken" },
      },
      { token: member, body: { name: "Web", identifier: "WEB2" }, want: { status: 409, code: "project.name_taken" } },
      { token: member, body: { name: "Web-2", identifier: "WEB2" }, want: notAllowed("name") },
      { token: member, body: { name: "Web.2", identifier: "WEB2" }, want: notAllowed("name") },
      { token: guest, body: { name: "Mine", identifier: "MINE" }, want: { status: 403, code: "forbidden" } },
      {
        token: member,
        body: { name: "Ops", identifier: "OPS", project_lead_id: guestId },
        want: notAllowed("project_lead_id"),
      },
      {
        token: member,
        body: { name: "Ops", identifier: "OPS", project_lead_id: strangerId },
        want: notAllowed("project_lead_id"),
      },
    ];
    const answers = await Promise.all(
      refusals.map(async ({ token, body }) => {
        const { error, response } = await api.POST("/api/v0/workspaces/{slug}/projects", {
          params: { path: { slug } },
          body,
          headers: bearer(token),
        });
        return {
          status: response.status,
          code: error?.code,
          errors: error?.errors?.map((e) => ({ field: e.field, code: e.code })),
        };
      })
    );
    expect(answers, "the refusals").toEqual(refusals.map((r) => r.want));
    expect(await countProjects(db)).toEqual(before);
  });
  await test.step("No refusal changed the project created first", async () => {
    expect(await expectProjectCreated(db, slug, web, memberEmail, adminEmail, members)).toBe(created.id);
  });

  const { ops, opsRow } =
    await test.step("A new project goes first in the sidebar of each of its admins (M3 design 3.18)", async () => {
      // Each sidebar by its account's own places. Ops, which the admin creates, goes before Web in the admin's
      // sidebar. Docs, which the member creates with the admin its lead, goes before Web in the member's sidebar and
      // before Ops in the admin's sidebar.
      const ops = await createProject(api, admin, slug, { name: "Ops", identifier: "ops", network: 0 });
      const opsRow = {
        name: "Ops",
        identifier: "OPS",
        description: "",
        network: 0,
        timezone: "Asia/Shanghai",
        logo_props: {},
      };
      expect(ops).toMatchObject({ ...opsRow, member_role: 20, sort_order: 55535, member_ids: [adminId] });
      return { ops, opsRow };
    });
  const docs = await test.step("Ops, given no lead, is led by no one", async () => {
    expect(
      await expectProjectCreated(db, slug, opsRow, adminEmail, null, [{ email: adminEmail, sort_order: 55535 }])
    ).toBe(ops.id);
    const docs = await createProject(api, member, slug, { name: "Docs", identifier: "docs", project_lead_id: adminId });
    const docsRow = { ...opsRow, name: "Docs", identifier: "DOCS", network: 2 };
    expect(docs).toMatchObject({ ...docsRow, member_role: 20, sort_order: 55535, member_ids: [memberId, adminId] });
    expect(
      await expectProjectCreated(db, slug, docsRow, memberEmail, adminEmail, [
        { email: memberEmail, sort_order: 55535 },
        { email: adminEmail, sort_order: 45535 },
      ])
    ).toBe(docs.id);
    return docs;
  });

  await test.step("An older project reads as its reader sees it (M3 design 3.19)", async () => {
    // The admin's private Ops, between his Web and his Docs in his sidebar; Docs, which the member created with
    // the admin its lead; the member does not see Ops.
    expect(await read(api, admin, ops.id)).toMatchObject({
      status: 200,
      project: { identifier: "OPS", network: 0, member_role: 20, sort_order: 55535, member_ids: [adminId] },
    });
    expect(await read(api, admin, docs.id)).toMatchObject({
      status: 200,
      project: { identifier: "DOCS", member_role: 20, sort_order: 45535, member_ids: [memberId, adminId] },
    });
    expect(await read(api, member, ops.id)).toEqual({ status: 404, code: "project.not_found" });
  });
});
