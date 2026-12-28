import type { components } from "@nerve/api-client";
import { expect, type TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  changeProject,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
  type Project,
  type Workspace,
} from "./api";

type ProjectCreate = components["schemas"]["ProjectCreate"];
type ProjectUpdate = components["schemas"]["ProjectUpdate"];
type Role = components["schemas"]["ProjectMemberNew"]["role"];

/** What a story needs of one of the world's people to act as him through the API. */
interface Account {
  email: string;
  id: string;
  token: string;
}

/**
 * The world most stories begin with: Acme, the workspace of owner, and its project Web, WEB; others, each a member of
 * Acme at the first of his roles and, given a second, of Web at that one; each signed up under his label as signUp does
 * (people.ts: a person who signs in to a page, named or not, or an account that calls the API). web says what Web is
 * made with besides its name, and settings what its admin then changes: a new project's features are off. A world with
 * more in it is built on this one.
 */
export async function acmeWorld<One extends Account, Owner extends string, Other extends string>(
  api: Api,
  testInfo: TestInfo,
  signUp: (api: Api, testInfo: TestInfo, label: string) => Promise<One>,
  owner: Owner,
  others: Record<Other, readonly [inAcme: Role, inWeb?: Role]>,
  { web: made, settings }: { web?: Partial<ProjectCreate>; settings?: ProjectUpdate } = {}
): Promise<Record<Owner | Other, One> & { slug: string; acme: Workspace; web: Project }> {
  const roles = Object.entries<readonly [Role, Role?]>(others);
  const people = Object.fromEntries(
    await Promise.all(
      [owner, ...Object.keys(others)].map(async (label) => [label, await signUp(api, testInfo, label)] as const)
    )
  ) as Record<Owner | Other, One>;
  const { token } = people[owner];
  const slug = slugFor(testInfo);
  const acme = await createWorkspace(api, token, { name: "Acme", slug });
  // one after another: each invitation is the workspace admin's write
  for (const [label, [inAcme]] of roles) await inviteAndAccept(api, token, slug, people[label as Other], inAcme);
  const web = await createProject(api, token, slug, { name: "Web", identifier: "WEB", ...made });
  const members = roles.flatMap(([label, [, role]]) =>
    role === undefined ? [] : [{ member_id: people[label as Other].id, role }]
  );
  if (members.length > 0) await addProjectMembers(api, token, web.id, members);
  if (settings) {
    const changed = await changeProject(api, token, web.id, settings);
    expect(changed.status, `Web's settings changed: ${JSON.stringify(changed)}`).toBe(200);
  }
  return { ...people, slug, acme, web };
}
