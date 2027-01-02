/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:https";
import path from "node:path";
import tls from "node:tls";
import { promisify } from "node:util";

// The repository runs Node 24, with Node 22 declarations in e2e.
const trust = tls as typeof tls & {
  getCACertificates(): string[];
  setDefaultCACertificates(certs: string[]): void;
};

// WebKit accepts Secure cookies only over TLS. A private test gets its own
// loopback certificate, ephemeral port and temporary trust in that worker only.
// HTTP headers (including Host, Origin and each Set-Cookie) pass through intact.
export async function withSecureLoopback(root: string, port: number, run: (origin: string) => Promise<void>) {
  const certPath = path.join(root, "local.crt");
  const keyPath = path.join(root, "local.key");
  await promisify(execFile)("openssl", [
    "req",
    "-x509",
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=127.0.0.1",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
    "-addext",
    "basicConstraints=critical,CA:FALSE",
    "-addext",
    "extendedKeyUsage=serverAuth",
    "-keyout",
    keyPath,
    "-out",
    certPath,
  ]);
  const cert = await readFile(certPath, "utf8");
  const proxy = createServer({ cert, key: await readFile(keyPath) }, (req, res) => {
    const headers = Object.fromEntries(
      Object.entries(req.headersDistinct).map(([name, values]) => [name, values?.length === 1 ? values[0] : values])
    );
    const upstream = request({ hostname: "127.0.0.1", port, path: req.url, method: req.method, headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.on("error", () => res.destroy()).pipe(res);
    });
    upstream.on("error", () => res.destroy());
    req.on("error", () => upstream.destroy()).pipe(upstream);
    res.on("close", () => upstream.destroy());
  });
  await new Promise<void>((resolve, reject) => proxy.once("error", reject).listen(0, "127.0.0.1", resolve));
  const original = trust.getCACertificates();
  try {
    const address = proxy.address();
    if (!address || typeof address === "string") throw new Error("Missing TLS loopback listener");
    trust.setDefaultCACertificates([...original, cert]);
    await run("https://127.0.0.1:" + address.port);
  } finally {
    trust.setDefaultCACertificates(original);
    const closed = new Promise<void>((resolve) => proxy.close(() => resolve()));
    proxy.closeAllConnections();
    await closed;
  }
}
