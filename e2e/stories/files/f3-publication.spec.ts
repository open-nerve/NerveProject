import { createHash } from "node:crypto";

import { assetRows } from "../../fixtures/assert/storage";
import { storedRows } from "../../fixtures/assert/stored";
import { bearer } from "../../fixtures/auth";
import { fileWorld } from "../../fixtures/file-world";
import {
  completeFile,
  duplicateFile,
  filePixel,
  prepareFile,
  readFile,
  sendFile,
  uploadFile,
} from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

test("F3 (API): confirmation is idempotent, old PUT cannot replace a final, copies own independent bytes and fake image declarations fail", async ({
  api,
  db,
}, info) => {
  const w = await fileWorld(api, info);
  const bytes = Buffer.from("same-name, independent bytes");
  const prepared = await prepareFile(api, w.owner.token, {
    purpose: "ISSUE_ATTACHMENT",
    scope: { kind: "issue", id: w.issue.id },
    name: "same.txt",
    size: bytes.length,
    content_type: "text/plain",
  });
  const pending = await api.GET("/api/v0/assets/{asset_id}/content", {
    params: { path: { asset_id: prepared.asset.id } },
    headers: bearer(w.owner.token),
  });
  expect(pending.response.status).toBe(409);
  expect(pending.error?.code).toBe("asset.not_uploaded");
  await uploadFile(prepared.upload, bytes);
  const completed = await completeFile(api, w.owner.token, prepared.asset.id);
  const rows = () => assetRows(db, [completed.id]);
  const before = await rows();
  expect(await completeFile(api, w.owner.token, completed.id)).toEqual(completed);
  expect(await rows()).toEqual(before);
  const rejected = await sendFile(prepared.upload, Buffer.alloc(bytes.length, 120));
  expect(rejected.status).toBe(409);
  await rejected.arrayBuffer();
  expect(await readFile(api, w.owner.token, completed.id)).toEqual(bytes);
  const first = await duplicateFile(api, w.owner.token, completed.id, {
    purpose: "COMMENT_ATTACHMENT",
    scope: { kind: "comment", id: w.comment.id },
  });
  const second = await duplicateFile(api, w.owner.token, completed.id, {
    purpose: "DRAFT_ISSUE_ATTACHMENT",
    scope: { kind: "draft", id: w.draft.id },
    name: "same.txt",
  });
  expect(new Set([completed.id, first.id, second.id]).size).toBe(3);
  expect(await readFile(api, w.owner.token, first.id)).toEqual(bytes);
  expect(await readFile(api, w.owner.token, second.id)).toEqual(bytes);
  const objects = await storedRows(db, "file_assets", { id: [completed.id, first.id, second.id] }, "key", "hash");
  expect(new Set(objects.map(({ key }) => key)).size).toBe(3);
  expect(objects.map(({ hash }) => hash)).toEqual(Array(3).fill(createHash("sha256").update(bytes).digest("hex")));
  expect(await rows()).toEqual(before);
  const invalid = await prepareFile(api, w.owner.token, {
    purpose: "USER_AVATAR",
    scope: { kind: "user" },
    name: "fake.png",
    content_type: "image/png",
    size: filePixel.length,
  });
  await uploadFile(invalid.upload, Buffer.alloc(filePixel.length, 120));
  const failure = await api.POST("/api/v0/assets/{asset_id}/complete", {
    params: { path: { asset_id: invalid.asset.id } },
    body: {},
    headers: bearer(w.owner.token),
  });
  expect(failure.response.status).toBe(422);
  expect(failure.error?.code).toBe("asset.content_invalid");
  expect(await storedRows(db, "file_assets", { id: invalid.asset.id }, "uploaded", "published", "candidates")).toEqual([
    { uploaded: false, published: false, candidates: 1 },
  ]);
});
