import { randomUUID } from "node:crypto";

import {
  addProjectMembers,
  createProject,
  inviteAndAccept,
  projectMemberWrites,
  projectMembershipOf,
} from "../../fixtures/api";
import { assetCountOf } from "../../fixtures/assert/storage";
import { bearer } from "../../fixtures/auth";
import { fileWorld } from "../../fixtures/file-world";
import { createIssue } from "../../fixtures/issues";
import { fileContent, filePixel, readFile, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

test("F13 (API): preparation ownership and current host rights govern every operation; source denial precedes target denial, and issued capabilities keep their stated expiry", async ({
  api,
  db,
}, info) => {
  const w = await fileWorld(api, info);
  // Every file row this story's accounts make; another story's, written meanwhile by a parallel worker, is none of them.
  const accounts = [w.owner.id, w.other.id];
  await inviteAndAccept(api, w.owner.token, w.workspace.slug, w.other, 15);
  await addProjectMembers(api, w.owner.token, w.project.id, [{ member_id: w.other.id, role: 15 }]);
  const ownIssue = await createIssue(api, w.other.token, w.project.id, { name: "Member's file" });
  const shared = await storedFile(api, w.other.token, "ISSUE_ATTACHMENT", { kind: "issue", id: ownIssue.id });
  expect(shared.is_bound).toBe(true);
  expect(await readFile(api, w.owner.token, shared.id)).toEqual(Buffer.from("real attachment bytes"));
  // An uploaded but never referenced image remains a private preparation.
  const asset = await storedFile(
    api,
    w.other.token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id: ownIssue.id },
    filePixel,
    "image/png",
    "unreferenced.png"
  );
  expect(asset.is_bound).toBe(false);
  const headers = bearer(w.owner.token);
  const get = (id: string) => api.GET("/api/v0/assets/{asset_id}", { params: { path: { asset_id: id } }, headers });
  const hidden = await get(asset.id);
  const absent = await get(randomUUID());
  expect(hidden.response.status).toBe(404);
  expect(hidden.error).toEqual(absent.error);
  // Even the workspace/project admin cannot claim another applicant's preparation.
  const before = await assetCountOf(db, accounts);
  const deniedCopy = await api.POST("/api/v0/assets/{asset_id}/duplicate", {
    params: { path: { asset_id: asset.id } },
    headers,
    body: { purpose: "USER_AVATAR", scope: { kind: "user" } },
  });
  expect(deniedCopy.response.status).toBe(404);
  expect(deniedCopy.error?.code).toBe("asset.not_found");
  expect(
    (await api.DELETE("/api/v0/assets/{asset_id}", { params: { path: { asset_id: asset.id } }, headers })).response
      .status
  ).toBe(404);
  expect(
    (
      await api.POST("/api/v0/assets/{asset_id}/complete", {
        params: { path: { asset_id: asset.id } },
        body: {},
        headers,
      })
    ).response.status
  ).toBe(404);
  expect(
    (await api.GET("/api/v0/assets/{asset_id}/content", { params: { path: { asset_id: asset.id } }, headers })).response
      .status
  ).toBe(404);
  expect(await assetCountOf(db, accounts)).toEqual(before);
  const issued = await fileContent(api, w.other.token, asset.id);
  const membership = await projectMembershipOf(api, w.owner.token, w.project.id, w.other.id);
  expect(await projectMemberWrites(api, w.project.id).change(w.owner.token, membership, 5)).toEqual({ status: 200 });
  const memberHeaders = bearer(w.other.token);
  // A guest may not write the work item: a new attachment on it is refused and stores no row, as in the page version.
  // Soft: a guest let through still reaches the confirmation below (M8 P6 spec §2.7).
  const guestBefore = await assetCountOf(db, accounts);
  const guestFile = await api.POST("/api/v0/assets", {
    headers: memberHeaders,
    body: {
      purpose: "ISSUE_ATTACHMENT",
      scope: { kind: "issue", id: ownIssue.id },
      name: "guest.txt",
      size: 1,
      content_type: "text/plain",
    },
  });
  expect
    .soft([guestFile.response.status, guestFile.error?.code], "the guest's new attachment")
    .toEqual([403, "forbidden"]);
  expect.soft(await assetCountOf(db, accounts), "the file rows after the guest's refused attachment").toBe(guestBefore);
  expect(
    (await api.GET("/api/v0/assets/{asset_id}", { params: { path: { asset_id: asset.id } }, headers: memberHeaders }))
      .response.status
  ).toBe(200);
  expect(
    (
      await api.POST("/api/v0/assets/{asset_id}/complete", {
        params: { path: { asset_id: asset.id } },
        body: {},
        headers: memberHeaders,
      })
    ).response.status
  ).toBe(403);
  expect(await projectMemberWrites(api, w.project.id).leave(w.other.token)).toEqual({ status: 204 });
  expect(
    (
      await api.GET("/api/v0/assets/{asset_id}/content", {
        params: { path: { asset_id: asset.id } },
        headers: memberHeaders,
      })
    ).response.status
  ).toBe(404);
  const target = await createProject(api, w.owner.token, w.workspace.slug, {
    name: "Forbidden target",
    identifier: "TARGET",
  });
  await addProjectMembers(api, w.owner.token, target.id, [{ member_id: w.other.id, role: 15 }]);
  const targetAlone = await api.POST("/api/v0/assets", {
    headers: memberHeaders,
    body: {
      purpose: "PROJECT_COVER",
      scope: { kind: "project", id: target.id },
      name: "cover.png",
      size: 1,
      content_type: "image/png",
    },
  });
  expect(targetAlone.response.status).toBe(403);
  const bothDenied = await api.POST("/api/v0/assets/{asset_id}/duplicate", {
    params: { path: { asset_id: asset.id } },
    headers: memberHeaders,
    body: { purpose: "PROJECT_COVER", scope: { kind: "project", id: target.id } },
  });
  expect(bothDenied.response.status).toBe(404);
  expect(bothDenied.error?.code).toBe("asset.not_found");
  const retained = await fetch(issued.url, { credentials: "omit" });
  expect(retained.status).toBe(200);
  expect(Buffer.from(await retained.arrayBuffer())).toEqual(filePixel);
  expect(Date.parse(issued.expires_at)).toBeGreaterThan(Date.now());
});
