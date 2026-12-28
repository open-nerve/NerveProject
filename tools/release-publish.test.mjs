// deploy/release-publish.sh, the two steps of release.yml's publish job that may stop a release, against a gh and a
// docker that are not there: each answers as the test says and writes down what it was asked.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { ROOT } from "./repo.mjs";

const IMAGE = "ghcr.io/x/nerve";
const id = (digit) => `sha256:${String(digit).repeat(64)}`;
/** What a registry says of a tag: the manifest of an image with this Id. */
const manifest = (config) => JSON.stringify({ schemaVersion: 2, config: { digest: config } });

// what docker does in an ordinary release: amd64's Id is id(1), arm64's id(2), the registry has no tag yet
const DOCKER = {
  "load -i dist/nerve_1.2.3_linux_amd64.image.tar": {},
  "load -i dist/nerve_1.2.3_linux_arm64.image.tar": {},
  [`tag nerve:1.2.3-amd64 ${IMAGE}:1.2.3-amd64`]: {},
  [`tag nerve:1.2.3-arm64 ${IMAGE}:1.2.3-arm64`]: {},
  [`image inspect -f {{.Id}} ${IMAGE}:1.2.3-amd64`]: { out: id(1) },
  [`image inspect -f {{.Id}} ${IMAGE}:1.2.3-arm64`]: { out: id(2) },
  [`buildx imagetools inspect --raw ${IMAGE}:1.2.3-amd64`]: { err: "not found", code: 1 },
  [`buildx imagetools inspect --raw ${IMAGE}:1.2.3-arm64`]: { err: "not found", code: 1 },
  [`push ${IMAGE}:1.2.3-amd64`]: {},
  [`push ${IMAGE}:1.2.3-arm64`]: {},
  [`buildx imagetools create -t ${IMAGE}:1.2.3 ${IMAGE}:1.2.3-amd64 ${IMAGE}:1.2.3-arm64`]: {},
  [`buildx imagetools inspect ${IMAGE}:1.2.3 --format {{.Manifest.Digest}}`]: { out: id(9) },
};
const PUSH_AMD64 = `push ${IMAGE}:1.2.3-amd64`;
const PUSH_ARM64 = `push ${IMAGE}:1.2.3-arm64`;
const CREATE = Object.keys(DOCKER).find((call) => call.includes(" create "));
const remote = (arch, out) => ({ [`buildx imagetools inspect --raw ${IMAGE}:1.2.3-${arch}`]: { out } });

// gh and docker, one script: what each call is answered comes with the environment. Made once: macOS looks into a new
// program the first time it runs, which takes longer than the rest.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "release-publish-"));
after(() => fs.rmSync(folder, { recursive: true }));
const CALLS = path.join(folder, "calls");
const OUTPUT = path.join(folder, "output");
for (const command of ["gh", "docker"])
  fs.writeFileSync(
    path.join(folder, command),
    `#!${process.execPath}
const call = process.argv.slice(2).join(" ");
require("node:fs").appendFileSync(process.env.CALLS, call + "\\n");
const answers = JSON.parse(process.env.ANSWERS);
const { out = "", err = "", code = 0 } = answers[call] ?? { err: "no answer to: " + call, code: 99 };
process.stdout.write(out);
process.stderr.write(err);
process.exitCode = code;
`,
    { mode: 0o755 }
  );

/** Runs a step, with the answer to each call it may make of gh or docker; any other call fails. unset is left out of the environment. */
function run(step, answers, unset) {
  for (const file of [CALLS, OUTPUT]) fs.writeFileSync(file, "");
  const { status, stderr } = spawnSync("sh", [path.join(ROOT, "deploy/release-publish.sh"), step], {
    encoding: "utf8",
    env: {
      PATH: `${folder}${path.delimiter}${process.env.PATH}`,
      VERSION: "1.2.3",
      GITHUB_REPOSITORY: "x/nerve",
      GITHUB_OUTPUT: OUTPUT,
      IMAGE,
      CALLS,
      ANSWERS: JSON.stringify(answers),
      ...(unset && { [unset]: undefined }),
    },
  });
  const done = fs.readFileSync(CALLS, "utf8").split("\n").slice(0, -1);
  return { status, stderr, done, output: fs.readFileSync(OUTPUT, "utf8") };
}
const askGh = (answer) => run("not-released", { "release view v1.2.3 --repo x/nerve": answer });
const push = (changed = {}) => run("push-images", { ...DOCKER, ...changed });

test("goes on when gh finds no release", () => {
  assert.equal(askGh({ err: "release not found", code: 1 }).status, 0);
});
test("stops when the version is released", () => {
  const { status, stderr } = askGh({ out: "title: v1.2.3" });
  assert.equal(status, 1);
  assert.match(stderr, /v1\.2\.3 is already released/);
});
test("stops when gh cannot tell", () => {
  for (const err of ["HTTP 502: Bad Gateway", "HTTP 404: repository not found"]) {
    const { status, stderr } = askGh({ err, code: 1 });
    assert.equal(status, 1);
    assert.match(stderr, new RegExp(`cannot tell whether v1\\.2\\.3 is released: ${err}`));
  }
});

test("pushes both images, joins them and gives the digest", () => {
  const { status, stderr, done, output } = push();
  assert.equal(status, 0, stderr);
  assert.deepEqual(
    done.filter((call) => [PUSH_AMD64, PUSH_ARM64, CREATE].includes(call)),
    [PUSH_AMD64, PUSH_ARM64, CREATE]
  );
  assert.equal(output, `digest=${id(9)}\n`);
});
test("does not push again what this build has pushed", () => {
  const { status, stderr, done, output } = push(remote("amd64", manifest(id(1))));
  assert.equal(status, 0, stderr);
  assert.ok(!done.includes(PUSH_AMD64));
  assert.ok(done.includes(PUSH_ARM64));
  assert.equal(output, `digest=${id(9)}\n`);
});

/** Stops, saying what, with none of these done and no digest given. */
function stops(changed, said, ...undone) {
  const { status, stderr, done, output } = push(changed);
  assert.notEqual(status, 0);
  assert.match(stderr, said);
  assert.deepEqual(
    done.filter((call) => [...undone, CREATE].includes(call)),
    []
  );
  assert.equal(output, "");
}
test("stops at a tag another build has pushed", () =>
  stops(
    remote("amd64", manifest(id(3))),
    /1\.2\.3-amd64 is already pushed from another build/,
    PUSH_AMD64,
    PUSH_ARM64
  ));
test("stops at the second architecture's tag as at the first's", () =>
  stops(remote("arm64", manifest(id(1))), /1\.2\.3-arm64 is already pushed from another build/, PUSH_ARM64));
test("stops at a tag that is no single image", () =>
  stops(remote("amd64", '{"manifests":[]}'), /already pushed from another build/, PUSH_AMD64, PUSH_ARM64));
test("stops at a tag whose manifest it cannot read", () =>
  stops(remote("amd64", "<html>"), /JSONDecodeError/, PUSH_AMD64, PUSH_ARM64));
test("stops when an image does not load", () =>
  stops(
    { "load -i dist/nerve_1.2.3_linux_amd64.image.tar": { err: "no such file", code: 1 } },
    /no such file/,
    PUSH_AMD64
  ));
test("stops when a push fails", () => stops({ [PUSH_AMD64]: { err: "denied", code: 1 } }, /denied/, PUSH_ARM64));

test("gives no digest that is not one", () => {
  for (const out of ["", "sha256:12", `${id(9)}\nother=1`]) {
    const { status, stderr, output } = push({
      [`buildx imagetools inspect ${IMAGE}:1.2.3 --format {{.Manifest.Digest}}`]: { out },
    });
    assert.equal(status, 1);
    assert.match(stderr, /cannot read the digest/);
    assert.equal(output, "");
  }
});
test("stops before it asks anything when a variable it reads is not set", () => {
  for (const [name, unset] of [
    ["not-released", "VERSION"],
    ["not-released", "GITHUB_REPOSITORY"],
    ["push-images", "VERSION"],
    ["push-images", "IMAGE"],
  ]) {
    const { status, stderr, done } = run(name, DOCKER, unset);
    assert.notEqual(status, 0, `${name} without ${unset}`);
    assert.match(stderr, new RegExp(unset));
    assert.deepEqual(done, []);
  }
});
test("knows its two steps alone", () => assert.equal(run("publish", {}).status, 2));
