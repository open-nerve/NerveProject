import { expectSourceOfTheRunningCommit } from "../../fixtures/assert/instance";
import { expect, test } from "../../fixtures/test";

// K13, the version and the source (M8 design §2 K13; M8 P7a spec §2.3; M8 P7c spec §2.7): the API version. make build
// injects VERSION and COMMIT into bin/nerve (buildinfo's two -X flags) and make e2e hands the same two values to the
// stories as NERVE_VERSION and NERVE_COMMIT; GET /api/v0/instance, signed out, reports both, and source_url, the address
// of that commit's source (fixtures/assert/instance.ts). S3 checks only that the commit is 40 hex digits. The help
// menu's page version is P7c's T8 (tools/parity.json's K13 entry).

test("K13 (API): GET /api/v0/instance, signed out, reports the version and the commit make build was given, and the address of that commit's source", async ({
  api,
}) => {
  const version = process.env.NERVE_VERSION;
  const commit = process.env.NERVE_COMMIT;
  expect(version, "NERVE_VERSION, the VERSION make build injected into bin/nerve (make e2e sets it)").toBeTruthy();
  expect(commit, "NERVE_COMMIT, the COMMIT make build injected into bin/nerve (make e2e sets it)").toBeTruthy();

  const { data, error, response } = await api.GET("/api/v0/instance");

  expect(response.status).toBe(200);
  expect(error).toBeUndefined();
  expect(data?.version, "the version make build was given").toBe(version);
  expect(data?.commit, "the commit make build was given").toBe(commit);
  expectSourceOfTheRunningCommit(data?.source_url);
});
