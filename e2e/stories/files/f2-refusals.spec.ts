/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F2's API version; f2-refusals-page.spec.ts is its page version. Both read what the refusals left on the work item
// with expectIssueAssets (M8 P6 spec §2.7, R7). Local storage only: the signature and the length are its protocol.
// The forged type is F3 (API)'s; an expired signature and an upload slower than 15 seconds are Go's and the drills'.
import { expectIssueAssets } from "../../fixtures/assert/storage";
import { fileWorld } from "../../fixtures/file-world";
import { fileCompleted, filePrepared, prepareFile, sendFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";

/** The status of the storage's answer and its problem's code. */
const refusal = async (response: Response) => [
  response.status,
  ((await response.json().catch(() => ({}))) as { code?: string }).code,
];

// An attachment over the server's size limit is refused at its preparation; a PUT of another length is refused by the
// storage, and so is a PUT whose signature's tag was changed; neither stores anything, so confirming either finds no
// object.
test("F2 (API): an attachment over the server's size limit is refused at its preparation", async ({
  api,
  db,
}, info) => {
  const w = await fileWorld(api, info);
  const scope = { kind: "issue", id: w.issue.id } as const;
  const bytes = Buffer.from("bytes of an attachment within the limit");
  const attachment = (name: string, size = bytes.length) =>
    ({ purpose: "ISSUE_ATTACHMENT", scope, name, size, content_type: "text/plain" }) as const;
  // This server's own limit, as the instance reports it to every client.
  const { data: instance } = await api.GET("/api/v0/instance");
  const limit = instance!.file_size_limit;

  expect
    .soft(await filePrepared(api, w.owner.token, attachment("over.txt", limit + 1)), "one byte over the limit")
    .toEqual({ status: 413, code: "asset.too_large" });
  await expectIssueAssets(db, w.issue.id, []);

  // A PUT one byte short of the signed length.
  const short = await prepareFile(api, w.owner.token, attachment("short.txt"));
  expect.soft(await refusal(await sendFile(short.upload, bytes.subarray(1)))).toEqual([400, "asset.invalid_upload"]);
  expect
    .soft(await fileCompleted(api, w.owner.token, short.asset.id), "confirming after the short PUT")
    .toEqual({ status: 409, code: "asset.object_missing" });
  await expectIssueAssets(db, w.issue.id, [{ name: "short.txt", size: bytes.length, uploaded: false }]);

  // The signed address's query is payload=…&tag=…; one character in the middle of the tag changes, the payload not.
  const signed = await prepareFile(api, w.owner.token, attachment("tampered.txt"));
  const url = new URL(signed.upload.url);
  const tag = url.searchParams.get("tag") ?? "";
  const at = tag.length >> 1;
  url.searchParams.set("tag", `${tag.slice(0, at)}${tag[at] === "A" ? "B" : "A"}${tag.slice(at + 1)}`);
  expect
    .soft(await refusal(await sendFile({ ...signed.upload, url: url.href }, bytes)))
    .toEqual([403, "asset.invalid_signature"]);
  expect
    .soft(await fileCompleted(api, w.owner.token, signed.asset.id), "confirming after the tampered PUT")
    .toEqual({ status: 409, code: "asset.object_missing" });
  await expectIssueAssets(db, w.issue.id, [
    { name: "short.txt", size: bytes.length, uploaded: false },
    { name: "tampered.txt", size: bytes.length, uploaded: false },
  ]);
});
