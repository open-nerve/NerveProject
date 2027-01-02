// The samples of tools/deploy-docs.mjs (M8 P7b spec §2.4, §2.10, §2.12). WORLD is a small README, config.yaml, compose,
// Dockerfile, the two fixtures that run README's blocks, a Makefile and two release notes (v0.1.0 and the next). A
// sample's edits are [file, a part of it that is there once, what takes its place], and what it must give is the start
// of one of the tool's lines after its "<file>:<line>: ". D2's "in order" is each command's first occurrence.
import { judge } from "./deploy-docs.mjs";
import { swapped, testSamples } from "./samples.mjs";

const R = "README.md";
const C = "server/configs/config.yaml";
const K = "deploy/compose.yaml";
const D = "deploy/Dockerfile";
const EC = "e2e/fixtures/compose.ts";
const ED = "e2e/fixtures/drill.ts";
const EI = "e2e/stories/release/k14-compose-install-api.spec.ts";
const M = "Makefile";
const N = "docs/release-notes/v0.1.0.md";
const N2 = "docs/release-notes/v0.2.0.md";

const lines = (...rows) => rows.join("\n") + "\n";
const after = (file, anchor, added) => [file, anchor, anchor + added];
const swap = (file, a, b) => [file, `${a}\n${b}`, `${b}\n${a}`];
const fail = (name, want, ...edits) => [
  name,
  (files) => {
    for (const [file, part, by] of edits) files[file] = swapped(files[file], part, by);
  },
  want,
];
const pass = (name, ...edits) => fail(name, [], ...edits);

// step 4's code block with the line after it, and lines the samples move or drop
const UP = "   docker compose up -d --wait\n   ```\n5. 第一个账户：";
const ENV = "   printf 'NERVE_DB_PASSWORD=%s\\n' \"$(openssl rand -hex 24)\" > .env";
const TERMINAL = "   docker compose run --rm nerve users create --email you@example.com\n";
const PSQL = '   docker compose exec db psql -U nerve -d nerve -Atc "SELECT datcollate, datctype FROM pg_database"\n';
const KEY = ["   chmod 600 nerve-jwt.pem", "   sudo chown 65532:65532 nerve-jwt.pem"];
const BEGIN = "<!-- config-reference:begin -->";
const READY = "   curl -fsS http://127.0.0.1:8080/readyz\n";
const DB_IMAGE = '"$(docker compose config --images db)"';
const FROM = '-i --volumes-from "$(docker compose ps -aq nerve)"';
const PACK = `${DB_IMAGE} tar -C /var/lib/nerve/files -cpf - .`;
const DB_UP = "docker compose up -d --wait db\n";
const OFF =
  "printf 'services:\\n  nerve:\\n    environment:\\n      NERVE_WEBHOOK__DELIVERY_ENABLED: \"false\"\\n'" +
  " > compose.override.yaml";
const UNRUN = "<!-- unrun: systemd-unit -->\n";
const MARKER = "`<!-- single-backup:${side} -->`";
const TAG = "https://github.com/open-nerve/NerveProject/blob/v0.2.0/README.md";
const image = (version) => `\${NERVE_IMAGE:-ghcr.io/open-nerve/nerve:${version}}`; // compose's default at version
const SKIPPED = "- `systemd-unit`：systemd 单元的样例\n";

const WORLD = {
  [R]: lines(
    "# Sample",
    "## 维护",
    "## 部署",
    "### 安装（示例 compose）",
    "<!-- install:begin -->",
    "1. 要求：Linux 上的 Docker Engine 与 Compose v2。",
    "2. 签名密钥：先 600、后 chown；Docker Desktop 上只在本机试跑，改 0644（只写在正文里）。",
    "   ```bash",
    "   openssl genpkey -algorithm ed25519 -out nerve-jwt.pem",
    ...KEY,
    "   ```",
    "3. 口令（只用字母与数字）：",
    "   ```bash",
    ENV,
    "   chmod 600 .env",
    "   ```",
    "4. 起：",
    "   ```bash",
    UP,
    "   ```bash",
    TERMINAL.trimEnd(),
    "   printf '%s\\n' \"$PASSWORD\" | docker compose run --rm -T nerve users create --email you@example.com",
    "   ```",
    "6. 核对：",
    "   ```bash",
    "   # 两次 C.UTF-8",
    PSQL.trimEnd(),
    READY.trimEnd(),
    "   docker compose logs nerve",
    "   ```",
    "8. 停与起：",
    "   ```bash",
    "   docker compose stop",
    "   docker compose up -d --wait",
    "   ```",
    "<!-- install:end -->",
    `### 安装（单个程序）\n${UNRUN}\`\`\`ini\nExecStart=/usr/local/bin/nerve serve\n\`\`\`\n### 升级\n### 备份与恢复`,
    "<!-- single-backup:begin -->\n```bash\npg_dump -Fc -f backup/nerve.dump nerve\n```\n<!-- single-backup:end -->",
    "<!-- compose-backup:begin -->\n```bash",
    "docker compose exec -T db pg_dump -U nerve -Fc nerve > backup/nerve.dump",
    `docker run --rm ${FROM.slice(3)} ${PACK} > backup/nerve-files.tar`,
    DB_UP + "docker compose exec -T db pg_restore -U nerve -d nerve --exit-on-error < nerve.dump",
    "docker compose create nerve",
    `docker run --rm ${FROM} ${DB_IMAGE} tar -C /var/lib/nerve/files -xpf - < nerve-files.tar`,
    OFF,
    "docker compose up -d --wait\nrm compose.override.yaml && docker compose up -d --wait",
    "```\n<!-- compose-backup:end -->\n### 配置参考",
    BEGIN,
    "| 节 | 键 | 管什么 | 运维里讲它的一条 |",
    "|---|---|---|---|",
    "| `server` | `addr`、`addr_file` | 监听 | “停机” |",
    "| `auth` | `jwt.private_key_file` | 密钥 | — |",
    "| `mcp` | `enabled`、`cimd`、`allow_loopback`、`dcr_redirect_uris`、`trusted_origins`、`recovery_interval` | 委托 | — |",
    "| `ratelimit` | `ipv6_prefix_len`、`anonymous` | 限流 | — |",
    "",
    "恰是 `per_minute`、`burst` 两个键的组只写组名。",
    "<!-- config-reference:end -->",
    "<!-- compose-proxy:begin -->\n```bash\ndocker compose logs nerve\n```\n<!-- compose-proxy:end -->",
    "- **停机**：最坏约 41 秒。",
    "- **停机时 River 的日志**：几条 ERROR。"
  ),
  [C]: lines(
    "server:",
    '  addr: ":8080"',
    '  addr_file: ""',
    "auth:",
    "  jwt:",
    '    private_key_file: ""',
    "mcp:",
    "  enabled: false",
    "  cimd: false",
    "  allow_loopback: false",
    "  dcr_redirect_uris: []",
    "  trusted_origins: []",
    "  recovery_interval: 1m",
    "ratelimit:",
    "  ipv6_prefix_len: 64",
    "  anonymous: {per_minute: 600, burst: 100}"
  ),
  [K]: lines(
    "# 怎样更新见 README“维护”。",
    "x-nerve: &nerve",
    `  image: ${image("0.1.0")}`,
    "  environment:",
    "    NERVE_DATABASE__URL: postgres://nerve:${NERVE_DB_PASSWORD:?set it}@db:5432/nerve",
    "services:",
    "  db:",
    "    image: postgres:18.7@sha256:abc",
    "    environment:",
    "      POSTGRES_PASSWORD: ${NERVE_DB_PASSWORD:?set it}",
    "  nerve:",
    "    <<: *nerve",
    "    ports:",
    '      - "${NERVE_BIND:-127.0.0.1}:${NERVE_PORT:-8080}:8080"',
    "    # 停机最坏约 41 秒（README“停机”）",
    "    stop_grace_period: 45s",
    "secrets:",
    "  nerve-signing-key:",
    "    file: ./nerve-jwt.pem"
  ),
  [D]: lines("# 更新照 README“维护”：", "FROM scratch", "USER 65532:65532"),
  [EC]: lines(
    "// README's <!-- compose-backup:begin --> block",
    'const backup = readmeSteps("compose-backup", steps);',
    'readmeSteps("install", installSteps);'
  ),
  [ED]: lines("// README's <!-- single-backup:begin --> block", `const marker = (side) => ${MARKER};`),
  [EI]: lines('const proxy = readmeSteps("compose-proxy", proxySteps);'),
  [M]: lines("GOLANGCI_LINT_VERSION := 2.13.2", "VERSION ?= 0.1.0-dev"),
  [N]: lines(
    "# Nerve v0.1.0\n## 这是什么",
    "仓库 https://github.com/open-nerve/NerveProject，[差异清单](https://example.com/v0.1.0/plane-diff.md)。",
    "## 支持的部署\n## 安装与升级\n### 升级\n## 备份与恢复\n见[已知限制](#已知限制)。\n## 已知限制",
    "```md\n## 代码块里的一行\n[x](../in-code.md)\n```",
    `## 本版没有运行过的\n${SKIPPED}## 许可证与第三方`,
    "`[不是链接](LICENSE)`"
  ),
  [N2]: lines(
    `# Nerve v0.2.0\n## 这是什么\n[README](${TAG})\n## 支持的部署\n## 安装与升级\n## 备份与恢复\n## 已知限制`,
    `## 本版没有运行过的\n${SKIPPED}## 许可证与第三方`
  ),
};

const D4_IMAGE = (version, wanted) => `D4 services.nerve.image is ${image(version)}, not ${image(wanted)}`;
const D4_UNNAMED = (name) => `D4 ## 本版没有运行过的 does not name ${name}, README's unrun block`;
const D3_NONE = (name) => `D3 README“${name}” is neither a bold item (- **${name}**) nor a heading of README.md`;
const GROUP_OF = (key, held) => `D1 ${key} holds ${held}: a group's name stands for exactly per_minute and burst`;
const STARTS_ON =
  "D5 docker compose up -d --wait starts nerve, yet no line before it writes NERVE_WEBHOOK__DELIVERY_ENABLED";

const SAMPLES = [
  // reading (exit 2 in the tool)
  fail("no install markers", "<!-- install:begin --> occurs 0 times, not once", [R, "<!-- install:begin -->\n", ""]),
  fail(
    "an install marker twice",
    "<!-- install:end --> occurs 2 times, not once",
    after(R, "<!-- install:end -->\n", "<!-- install:end -->\n")
  ),
  fail(
    "the config reference ends before it begins",
    "<!-- config-reference:end --> comes before <!-- config-reference:begin -->",
    [R, BEGIN, "<!-- x -->"],
    [R, "<!-- config-reference:end -->", BEGIN],
    [R, "<!-- x -->", "<!-- config-reference:end -->"]
  ),
  fail("a code block left open", "a code block is not closed before <!-- install:end -->", [
    R,
    "   docker compose stop\n   docker compose up -d --wait\n   ```\n",
    "   docker compose stop\n   docker compose up -d --wait\n",
  ]),
  fail("compose without the key's secret", "no secrets.nerve-signing-key.file", [K, "  nerve-signing-key:", "  key:"]),
  fail("a Dockerfile without USER", "no USER line", [D, "USER 65532:65532\n", ""]),
  fail("compose without db's image", "no services.db.image", [K, "    image: postgres:18.7@sha256:abc\n", ""]),
  fail("compose's db by another name", "no services.db.image", [K, "  db:\n", "  database:\n"]),
  fail("no compose-backup markers", "<!-- compose-backup:begin --> occurs 0 times, not once", [
    R,
    "<!-- compose-backup:begin -->\n",
    "",
  ]),
  fail("no compose-proxy markers", "<!-- compose-proxy:end --> occurs 0 times, not once", [
    R,
    "\n<!-- compose-proxy:end -->",
    "",
  ]),
  fail("a Makefile without VERSION ?=", "VERSION ?= occurs 0 times, not once", [M, "VERSION ?=", "VERSION :="]),
  fail("a default VERSION that is no version", "VERSION ?= dev is no X.Y.Z", [M, "0.1.0-dev", "dev"]),
  // D1 the configuration reference
  fail("D1 recovery interval", "D1 mcp.recovery_interval must default to 1m", [
    C,
    "recovery_interval: 1m",
    "recovery_interval: 0s",
  ]),
  fail("D1 delegation opt in", "D1 mcp.enabled must default to false", [C, "enabled: false", "enabled: true"]),
  fail("D1 avoid implicit registration", "D1 mcp.dcr_redirect_uris must default to []", [
    C,
    "dcr_redirect_uris: []",
    'dcr_redirect_uris: ["https://app.example/cb"]',
  ]),
  pass("D1 keys in another order", [R, "`addr`、`addr_file`", "`addr_file`、`addr`"]),
  pass("D1 a group's two keys written out", [R, "`anonymous` |", "`anonymous.per_minute`、`anonymous.burst` |"]),
  fail("D1 a key left out", "D1 server.addr_file is in config.yaml, not in the table", [R, "、`addr_file`", ""]),
  fail("D1 a key config.yaml lacks", "D1 server.addr_files is in the table, not in config.yaml", [
    R,
    "`addr_file` |",
    "`addr_file`、`addr_files` |",
  ]),
  fail("D1 a key twice", "D1 server.addr is listed 2 times", [R, "`addr_file` |", "`addr_file`、`addr` |"]),
  fail(
    "D1 a group with a third key (t4-mut-d1-bucket)",
    GROUP_OF("ratelimit.anonymous", "burst, per_hour, per_minute"),
    [C, "burst: 100}", "burst: 100, per_hour: 9000}"]
  ),
  fail("D1 a nested key written by its group's name", GROUP_OF("auth.jwt", "private_key_file"), [
    R,
    "`jwt.private_key_file`",
    "`jwt`",
  ]),
  fail("D1 a section without a row", "D1 section auth of config.yaml has no row", [
    R,
    "| `auth` | `jwt.private_key_file` | 密钥 | — |\n",
    "",
  ]),
  fail(
    "D1 a row for no section",
    "D1 section nope is not in config.yaml",
    after(R, "|---|---|---|---|\n", "| `nope` | `x` | 无 | — |\n")
  ),
  fail("D1 two tables", "D1 the config reference holds 2 tables, not one", [R, "\n恰是", "\n| 节 |\n|---|\n\n恰是"]),
  // D2 the install steps
  pass("D2 .env also sets a :- name", [R, "=%s\\n'", "=%s\\nNERVE_IMAGE=nerve:0.1.0-arm64\\n'"]),
  fail(
    "D2 the order wrong",
    "D2 chmod 600 .env comes before the line that writes .env",
    swap(R, ENV, "   chmod 600 .env")
  ),
  fail(
    "D2 chown before chmod 600 (t4-mut-d2-keyorder)",
    "D2 chown 65532:65532 nerve-jwt.pem comes before chmod 600 nerve-jwt.pem",
    swap(R, ...KEY)
  ),
  fail(
    "D2 users create before up and again after (t4-mut-d2-order)",
    "D2 docker compose run --rm … nerve users create --email comes before docker compose up -d --wait",
    [R, UP, TERMINAL + UP]
  ),
  fail("D2 --wait only in step 8 (t4-mut-d2-wait)", "D2 docker compose up without -d --wait", [
    R,
    UP,
    UP.replace(" --wait", ""),
  ]),
  fail(
    "D2 .env names a name that is neither :? nor :-",
    "D2 the line that writes .env sets NERVE_FOO, which compose neither requires (:?) nor defaults (:-)",
    [R, "=%s\\n'", "=%s\\nNERVE_FOO=1\\n'"]
  ),
  fail(
    "D2 chmod 644 in a code block",
    "D2 chmod 644 nerve-jwt.pem: the key's mode is 600 only",
    after(R, `${KEY[1]}\n`, "   chmod 644 nerve-jwt.pem\n")
  ),
  fail(
    "D2 the key's owner is not the image's user (t4-mut-d2-uid)",
    "D2 the install block's code has no chown 65532:65532 nerve-jwt.pem (deploy/Dockerfile's USER 65532:65532)",
    [R, "chown 65532:65532", "chown 1000:1000"]
  ),
  fail(
    "D2 compose requires another name (t4-mut-d2-env)",
    "D2 the line that writes .env lacks NERVE_X, which compose requires (${NERVE_X:?…})",
    after(K, "    stop_grace_period: 45s\n", "    environment:\n      X: ${NERVE_X:?x}\n")
  ),
  fail(
    "D2 a check left out (t4-mut-d2-check)",
    "D2 the install block's code has no psql reading pg_database's datctype",
    [R, PSQL, ""]
  ),
  fail(
    "D2 a command only in the prose",
    "D2 the install block's code has no curl …/readyz",
    [R, READY, ""],
    after(R, "8. 停与起：", `（${READY.trim()}）`)
  ),
  fail(
    "D2 the key's file renamed in compose",
    "D2 the install block's code has no openssl genpkey -algorithm ed25519 -out jwt.pem",
    [K, "file: ./nerve-jwt.pem", "file: ./jwt.pem"]
  ),
  // D3 the README names in compose's and the Dockerfile's comments
  pass("D3 an item's whole name", [K, "README“停机”", "README“停机时 River 的日志”"]),
  fail("D3 a name no item has (t4-mut-d3-ref)", D3_NONE("停止"), [K, "README“停机”", "README“停止”"]),
  fail("D3 a name only an item's start has", D3_NONE("停机"), [R, "- **停机**：最坏约 41 秒。\n", ""]),
  fail("D3 the Dockerfile (t4-mut-d3-dockerfile)", D3_NONE("维修"), [D, "README“维护”", "README“维修”"]),
  // D5 the compose backup block
  pass("D5 --volumes-from=<container>", [R, FROM, "-i --volumes-from=nerve-nerve-1"]),
  fail("D5 a volume named (t10-mut-d5-volume)", "D5 docker run -v nerve_files:", [R, FROM, "-i -v nerve_files:/f"]),
  fail("D5 an image written out (t10-mut-d5-image)", "D5 docker run's image is postgres:18.7@sha256:abc, not", [
    R,
    PACK,
    "postgres:18.7@sha256:abc tar",
  ]),
  fail(
    "D5 nerve's image, which has no tar",
    'D5 docker run\'s image is "$(docker compose config --images nerve)", not',
    [R, PACK, PACK.replace("--images db", "--images nerve")]
  ),
  fail("D5 up without --wait", "D5 docker compose up without -d --wait", [R, DB_UP, "docker compose up -d db\n"]),
  fail("D5 all up before pg_restore", "D5 docker compose up -d --wait comes before pg_restore", [
    R,
    DB_UP,
    "docker compose up -d --wait\n",
  ]),
  fail("D5 no line turning deliveries off (fxb-mut-d5-off)", STARTS_ON, [R, `${OFF}\n`, ""]),
  fail("D5 deliveries off after nerve starts", STARTS_ON, swap(R, OFF, "docker compose up -d --wait")),
  fail("D5 deliveries off in a file Compose does not read", STARTS_ON, [R, "> compose.override.yaml", "> off.yaml"]),
  // D6 who runs which code block
  pass("D6 a code block outside the step sections", after(R, "## 维护\n", "```bash\nmake dist\n```\n")),
  fail("D6 an unrun line dropped (t10-mut-d6-unrun)", "D6 a code block of 安装（单个程序） is in no", [R, UNRUN, ""]),
  fail("D6 an unrun line not right before", "D6 <!-- unrun: systemd-unit --> is not right", [R, UNRUN, `${UNRUN}\n`]),
  fail(
    "D6 an unrun name twice",
    "D6 <!-- unrun: systemd-unit --> twice",
    after(R, "### 升级\n", `${UNRUN}\`\`\`\nx\n\`\`\`\n`)
  ),
  fail("D6 a step section renamed", "D6 README has 0 headings ### 升级, not one", [R, "### 升级", "### 更新"]),
  fail("D6 a runner names its marker only in a comment (t10-mut-d6-runner)", "D6 runs README's single-backup", [
    ED,
    MARKER,
    "`<!-- single-backups:${side} -->`",
  ]),
  // D4 a version's compose image and release notes
  pass("D4 the default a release", [M, "0.1.0-dev", "0.1.0"]),
  pass(
    "D4 the default moved on, its notes and compose's image in",
    [M, "0.1.0-dev", "0.2.0-dev"],
    [K, image("0.1.0"), image("0.2.0")]
  ),
  fail("D4 the default moved on, compose's image not", D4_IMAGE("0.1.0", "0.2.0"), [M, "0.1.0-dev", "0.2.0-dev"]),
  fail("D4 compose's image with the pre-release", D4_IMAGE("0.1.0-dev", "0.1.0"), [
    K,
    image("0.1.0"),
    image("0.1.0-dev"),
  ]),
  fail("D4 the default's notes missing (t12-mut-version)", "D4 docs/release-notes/v0.3.0.md is missing", [
    M,
    "0.1.0-dev",
    "0.3.0-dev",
  ]),
  fail("D4 a heading left out (t12-mut-heading)", "D4 has no ## 已知限制", [N, "## 已知限制\n", ""]),
  fail("D4 a heading twice", "D4 ## 已知限制 twice", after(N, "## 许可证与第三方\n", "## 已知限制\n")),
  fail("D4 a heading not of the seven", "D4 ## 亮点 is not one of the seven", after(N, "## 这是什么\n", "## 亮点\n")),
  fail(
    "D4 two headings swapped",
    "D4 ## 支持的部署 comes after ## 安装与升级",
    swap(N, "## 支持的部署", "## 安装与升级")
  ),
  fail(
    "D4 the next version's notes without a heading",
    "D4 has no ## 已知限制",
    [M, "0.1.0-dev", "0.2.0-dev"],
    [K, image("0.1.0"), image("0.2.0")],
    [N2, "## 已知限制\n", ""]
  ),
  fail(
    "D4 the next version's notes without an unrun name",
    D4_UNNAMED("systemd-unit"),
    [M, "0.1.0-dev", "0.2.0-dev"],
    [K, image("0.1.0"), image("0.2.0")],
    [N2, SKIPPED, ""]
  ),
  pass(
    "D4 a version that is out keeps the notes it had",
    [M, "0.1.0-dev", "0.2.0-dev"],
    [K, image("0.1.0"), image("0.2.0")],
    [N, SKIPPED, ""],
    [N, "## 已知限制\n", ""]
  ),
  fail(
    "D4 a relative link (t12-mut-relative)",
    "D4 a relative link ../../README.md",
    after(N, "### 升级\n", "见 [README](../../README.md)。\n")
  ),
  fail("D4 a relative image", "D4 a relative link logo.png", after(N, "## 这是什么\n", "![标志](logo.png)\n")),
  fail("D4 a relative reference", "D4 a relative link ./x.md", after(N, "## 已知限制\n", "[x]: ./x.md\n")),
  fail("D4 a relative link in the next notes", "D4 a relative link README.md", [N2, TAG, "README.md"]),
  fail("D4 an unrun name left out (t12-mut-unrun)", D4_UNNAMED("systemd-unit"), [N, SKIPPED, ""]),
  fail("D4 an unrun name in a longer one", D4_UNNAMED("systemd-unit"), [N, "`systemd-unit`", "`systemd-units`"]),
  fail(
    "D4 an unrun name in another section",
    D4_UNNAMED("systemd-unit"),
    [N, SKIPPED, ""],
    after(N, "## 已知限制\n", SKIPPED)
  ),
  fail(
    "D4 README's new unrun block",
    D4_UNNAMED("upgrade-x"),
    after(R, "### 升级\n", "<!-- unrun: upgrade-x -->\n```\nx\n```\n")
  ),
];

testSamples({
  world: WORLD,
  judge: (files) => {
    const { fatal, problems } = judge(new Map(Object.entries(files)));
    return [...fatal, ...problems].map((problem) => problem.replace(/^[^:\s]+(?::\d+)?: /, ""));
  },
  samples: SAMPLES,
});
