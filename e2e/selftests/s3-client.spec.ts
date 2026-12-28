/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

import { s3Client } from "../fixtures/s3";

// A bucket is asked for again until the service gives it or the time is up: the failure then says why the service did
// not, of what it answered last. The service is an HTTP server here, which answers as the test says.

/** How a client fails to make a bucket within the time given on a service that answers so. */
async function failureOf(answer: RequestListener, within: number) {
  const server = createServer(answer).listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const client = s3Client(`http://127.0.0.1:${port}`, { access_key_id: "access", secret_access_key: "key" });
  try {
    return await client.createBucket(client.newBucket(), Date.now() + within).then(
      () => undefined,
      (error: unknown) => error
    );
  } finally {
    await client.close();
    server.closeAllConnections();
    server.close();
  }
}

test("a service that never gives a bucket: the failure says what it answered", async () => {
  const failure = await failureOf((_request, response) => {
    response.writeHead(503).end("<Error><Code>SlowDown</Code></Error>");
  }, 1_000);
  expect(failure).toMatchObject({
    message: "S3 data plane did not become ready",
    cause: { message: "S3 fixture command create-bucket failed: S3 fixture operation failed: status 503, SlowDown" },
  });
});

test("a service that refuses, then answers nothing: the failure still says why it refused", async () => {
  let asked = 0;
  const failure = await failureOf((_request, response) => {
    if (++asked === 1) response.writeHead(503).end("<Error><Code>SlowDown</Code></Error>");
  }, 1_500);
  expect(asked).toBeGreaterThan(1);
  expect(failure).toMatchObject({ cause: { message: expect.stringContaining("status 503, SlowDown") } });
});

test("a service that answers nothing: the failure says the command was ended at its limit", async () => {
  const failure = await failureOf(() => undefined, 500);
  expect(failure).toMatchObject({
    cause: { message: expect.stringMatching(/create-bucket failed: ended by SIGKILL, its limit \d+ ms$/) },
  });
});
