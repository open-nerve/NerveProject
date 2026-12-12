# M8 / P7a plan：版本、构建与发布工作流

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P6 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-12），待预检。

**Goal：** 把发布要的东西做成并验证，但**不发布任何东西**（负责人 2026-12-12）：版本只有一个来源（`Makefile` 的默认、标签定发布的版本）、校验与引号、提交注入、静态 `-trimpath` 构建（P6-1、P6-2）；帮助菜单读 `/instance` 的版本与提交、12 个 `package.json` 的版本 `0.0.0`（B5-2）；`nerve healthcheck`；`THIRD_PARTY_NOTICES` 与 `NOTICE`；两种架构的 `tar.gz` 与 `SHA256SUMS`；distroless 镜像；冒烟脚本；示例 compose；`release-build.yml`（构建与两种架构各在原生的 runner 上冒烟）与 `release.yml`（闸与 Environment `release` 的批准之后发布，本段不运行）；Actions 按 SHA 固定（M0 K1）。另做 P6 交来的 T1。

**Architecture：** 构建：`Makefile` 的 `check-version`、`GO_BUILD`、`dist`、`image`；`server/internal/platform/buildinfo`；`bootstrap.Healthcheck` 与 `cmd/nerve` 的 `healthcheck`。工具（Node 内置模块）：`tools/notices.mjs`、`notices-read.mjs`、`notices-samples.mjs` 与登记 `tools/notices.json`、`tools/notices-texts/`；`tools/release-gate.mjs`。部署：`deploy/Dockerfile`、`deploy/smoke.sh`、`deploy/compose.yaml`；根目录 `NOTICE`。工作流：`.github/workflows/release-build.yml`（可复用，不含 Environment）、`release.yml`（标签与预演 → `release-build` → 闸 → `environment: release` 的发布）；`ci.yml` 只换 `uses:` 的写法。网页：`version-number.tsx`、两份语言文件、12 个 `package.json` 的一行。e2e：K13 (API) 一条。契约：`instance.yaml` 两句说明。没有迁移、没有新依赖。

**Tech Stack：** Go 1.27（`runtime/debug`、`net/http`、`httptest`、cobra）；Node 24（`node:fs`、`node:path`、`node:child_process`、`node:crypto`）；pnpm 11 自带的 `licenses list`；Docker 29（本机 arm64）与 GitHub 的 `ubuntu-24.04`、`ubuntu-24.04-arm`；distroless static nonroot；PostgreSQL 18；Playwright 1.63；vitest。

**Spec：** [P7a spec](../specs/P7a-release.md)（§2 是合同，§3 的 R1–R13 是裁定，§7 是负责人的问题与告知）；设计 [M8 设计](../M8-design.md) §2 的 K13、K14，§8.1、§8.2、§8.6、§8.7，§9，§12 的 P7a 一行，§13，§14，§15 B。缩写同 spec（`D`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`SR`、`SR6`、`A`、`TP`、`TN`、`RB`、`RL`）。台账 `L` = `.superpowers/sdd/M8-P7a-release/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P7`（P7a–P7c 共用，T1 改）。
- 对外发布（`:5`）：“对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。”负责人 2026-12-12（`:459`、§15 B4）：Environment `release` 推到他冒烟与放行之后，P7a 不建、不请他建，不打标签、不建发布（含草稿）、不推镜像、不做来源证明。
- 版本（`:303`）：“默认值只留 `Makefile` 一处（`VERSION ?= 0.1.0-dev`）；`buildinfo` 不再写版本的默认值，没有注入时报 `unknown`。CI 注入 `0.0.0-ci.<运行编号>` 的检测照旧（M0-P6）。”
- 固定（`:354`）：“`release.yml` 与 `ci.yml` 的每个 Action 按提交 SHA 固定，行尾注释写版本 …… `distroless` 与 Postgres 按摘要固定。”CI 的工作流“只改 Actions 的固定方式”（`:347`）。

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构（`ci.yml` 只换 `uses:`；e2e 维持 C4），要动就写成 spec §7 的问题；**不做对外的发布动作**：不打标签、不建发布（含草稿）、不推镜像、不做来源证明、不改仓库设置，不运行 `RL`，不请负责人建 Environment；新的第三方工具或依赖而设计没有预先许可的写成负责人的问题（本段没有，spec R5）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；合并用 `--no-ff`；一次只跑一套起容器的检查，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`），不起停 Docker Desktop；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；文件超过 400 行先拆再加；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`；代码与测试的注释引“M8 P7a spec §…”“M8 P7a spec R…”；`cp1-quick.sh` 的范围列表与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核（P5、P6 的教训）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送、等 CI 与 `gh workflow run` 是主控的。

**本段的纪律**：
- **验证**：Go（T3、T5）与网页（T4）先写测试、留 RED，再改、GREEN；工具（T1、T6、T13）以自检的样本与每条规则的变异证；构建与部署的产物（T7–T10）以本机的收据证、以 T9 的冒烟脚本为永久的守卫（它在检查运行里跑）；工作流（T12、T13）以 GitHub 上的检查运行（`RB`，spec §2.12 的路 A 或 B）与闸的样本证，`RL` 本段不运行。只有竞态才能杀死的变异不算。每个提交都绿（spec §2.14）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`）。改产品或 `Makefile`、`Dockerfile` 的变异之后照 spec 重跑 `make build`/`make dist`/`make image` 还原产物。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **对外的请求**：T2 读登记处的摘要（`docker buildx imagetools inspect`）与 Actions 的标签（`git ls-remote` 公开仓库），请求不带项目的信息；不登录任何登记处；不 `docker push`；不调 GitHub 的写接口。
- **容器**：本段自己的容器名一律带 `nerve-smoke-`、`nerve-p7a-` 前缀，脚本只删自己的；每套之前 `python3 L/wait-containers.py`。
- **回归的边界**：既有断言不改，除了 spec §2.16 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。超过 400 行的文件只做不加净行的改动。设计文档、`tools/keywords.json` 不按 400 行拆，只改 spec 点名的。
- **范围**：只动各 Task 列的文件；`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum` 不动；`ci.yml` 只有 `uses:` 行（T11）；`package.json` 只有 12 个的 `version` 一行（T4）。快核十五项（spec §2.14）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；Docker Hub 拉 Postgres 的限流报主控（§15 B6）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/build/ci/docs(M8/P7)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并、不触发工作流。

## Review Focus

1. **没有任何对外的发布动作**（全段，R2、R3）：没有标签、发布（含草稿）、推送到 GHCR、来源证明、仓库设置的改动；验证的运行里没有任何作业引用 Environment（GitHub 会把不存在的建成没有保护的）；`RL` 的闸在 Environment 不在或没有审批人时让发布作业不跑；写权限只在 `publish`。钉：快核 `ci-scope`、`pins`，T13 的样本与变异，`SR` §5 的检查运行清单。
2. **版本只有一个来源**（T3，P6-1、P6-2）：默认只在 `Makefile`；`buildinfo` 报 `unknown`；提交以注入为准、印记为回落；校验合语义化版本且拒得住空格与 shell 字符；`-ldflags` 与 `NERVE_VERSION` 都加引号；CI 的注入检测照旧。钉：`buildinfo` 的 RED、`t3-version-table`、K13 (API) 与 `t3-mut-k13-commit`。
3. **发布物是对的**（T6–T9）：两种架构都是静态的 linux ELF、构建设置照实；包恰四个文件；`THIRD_PARTY_NOTICES` 覆盖编进去的每个 Go 模块、标准库与网页的生产依赖（含打包在 RapiDoc 里的 Lit），许可证不在允许表、登记缺或文本变了都让构建失败；镜像 nonroot、prod、带健康检查与 `/licenses`、构建不从 Docker Hub 拉。钉：T6 的变异、T7 的收据、T9 的冒烟与变异、检查运行里两种 runner 的日志。
4. **健康检查只做一件事**（T5，R8）：本机 `/readyz`、不走代理、不跟随重定向、有期限；不建池、模块与任务（archtest）。
5. **固定与更新**（T11、M0 K1）：每个 `uses:` 按 SHA、行尾版本；`ci.yml` 别的不动；摘要只写一处（Postgres 在 compose，冒烟读它）；README“维护”写清四样怎样更新。
6. **余量**（T2、mid、T13、T14）：e2e 的 Build 一步的实测对 R6 的估计；至多约 61.6%（e2e (2)）与 65.2%（第 1 路 bootstrap，底）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| 以字面量开头的条件不是标题（R1） | `t1-parity`（自检） | `t1-mut-r1-first-token`（改回只看首个记号）→ “reads its samples wrongly”（新的五段样本） | `tools/parity-read.mjs` 的 `tokens[k + 2]?.kind === "str"`（起草核过 1 处；T1 改写后以新串为锚） | T1 |
| `judge` 的旧规则有样本钉住（R3） | `t1-r3-probe`（18 处逐个关） | 18 处各自 → “judges its samples wrongly” | `tools/parity.mjs` 的 `judge` 里那 18 处（台账脚本照复核者的 `probes-r2` 列） | T1 |
| 版本没注入报 `unknown`；提交注入胜过印记 | `t3-go`（RED `t3-red-buildinfo`） | `t3-mut-unknown` → `Get` 一格；`t3-mut-precedence` → 表的“注入胜过印记”一行 | `SV/platform/buildinfo/buildinfo.go` 的新代码（T3 当场核） | T3 |
| `VERSION`、`COMMIT` 不合即停 | `t3-version-table` | `t3-mut-check`（ERE 换 `^.*$`）→ 七个坏值都过、表 exit 1 | `Makefile` 的 `check-version`（T3 当场核） | T3 |
| `/instance` 报的是给的版本与提交 | `t3-e2e`（K13 (API)、S3） | `t3-mut-k13-commit`（`-X …commit=` 写死 40 个 `0`）→ K13 (API) 的 `commit` 一句，S3 照过 | `Makefile` 的 `GO_LDFLAGS` | T3 |
| 帮助菜单的三种文字、不导入 `package.json` | `t4-web`（RED `t4-red-version`）、`t4-keywords` | `t4-mut-full-commit` → 带提交的两格；`t4-mut-no-unknown` → `unknown` 的两格；`t4-mut-pkg-import` → `web-package-json-import` | `version-number.tsx` 的新代码 | T4 |
| 健康检查：状态码、重定向、代理、本机地址、不建池 | `t5-go`（RED `t5-red-healthcheck`）、`t5-archtest`、`t5-cmd` | `t5-mut-any-status` → 503；`-follow` → 302；`-proxy` → 代理；`-host` → 映射表的 `0.0.0.0`；`-pool` → archtest 的 `Healthcheck` 一行 | `BS/healthcheck.go` 的新代码 | T5 |
| 第三方声明：允许表、登记、哈希、回落、打包的 | `t6-notices`、`t6-self` | `t6-mut-allow-any`、`-hash` → 样本；`-go-missing`、`-go-hash`、`-disallowed`、`-fallback`、`-bundled-stale` → 真跑 exit 1、点名 | `tools/notices-read.mjs`、`TN`（T6 当场核） | T6 |
| 包的内容、校验和、静态、版本、用户、健康检查 | `t9-smoke-arm64`（与检查运行的两种） | `t9-mut-version` → `nerve version` 一步；`-notice` → 包的内容；`-root` → 镜像的用户；`-health` → 等 `healthy`；`-sums` → 校验和 | `Makefile` 的 `dist`、`deploy/Dockerfile`、调用的参数 | T9 |
| 每个 `uses:` 按 SHA 带版本 | `t11-keywords` | `t11-mut-pin`（`ci.yml` 的一行改回 `@v7`）→ `pinned-actions` 报那一行 | `ci.yml` 的一行 checkout（T11 之后带上下文取恰一处） | T11 |
| 闸：没有 Environment 或没有审批人即失败 | `t13-gate-self` | `t13-mut-gate-404`、`-empty`、`-any-rule` → 样本 | `tools/release-gate.mjs` 的 `judge` | T13 |

T2、T7、T8、T10、T12、T14 不另加性质一级的守卫：T7、T8 的产物由 T9 的冒烟守（它的变异改的就是 T7、T8 的文件），T10 的 compose 以收据证、永久的两版在 P7b（spec R10），T12 以检查运行证。变异的命令：工具 `node tools/<工具>.mjs`（期望 exit 1、输出里那一条）；Go `cd server && go test -count=1 -run '<名>' <包>`；网页 `pnpm --filter web exec vitest run <文件>`；e2e `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev NERVE_COMMIT=$(git rev-parse HEAD) pnpm exec playwright test release/k13-instance-build smoke/s3-instance-info --project=chromium'`；冒烟 `sh -c 'make dist VERSION=0.0.0-local.1 && make image ARCH=arm64 VERSION=0.0.0-local.1 && sh deploy/smoke.sh dist arm64 0.0.0-local.1 $(git rev-parse HEAD)'`。表里多数的锚在本段新写的代码里，由实现代理在写完之后当场以 `/usr/bin/grep -cF` 核为恰一处、写台账；已有文件的锚（`parity-read.mjs` 一处）起草已核；实施时锚不再恰一处即停下报告。

## Tasks

14 个 Task（设计估约 12 个，`D:459`；T1 是 P6 交来的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T14 的 Step 4–5 是主控的。T12 之前主控以 AskUserQuestion 问 spec §7 的 Q1、Q2（别的 Task 不等）。

### T1 P6 的回填、限定复核的余项、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（9 个）：Modify：`SR6`（`docs/v0/M8-open-release/reviews/P6-parity-review.md`）、`docs/v0/M8-open-release/specs/P6-parity.md`、`docs/v0/M8-open-release/plans/P6-parity.md`、`D`（`:525`）、`tools/keywords.json`（`:2`）、`tools/parity-read.mjs`、`tools/parity-samples.mjs`、`knip.jsonc`（`:9`）；Create：`docs/v0/M8-open-release/reviews/P7a-release-review.md`（`SR` 骨架）。

- [ ] **Step 1 基线与重核**：`git rev-parse HEAD 12fae1b1 12fae1b1^1 12fae1b1^2 88b4224f f69677e9`；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P7a-release/bin`）；`t1-p6-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-20261212` 的文件数）；`t1-p6-numbers`（台账脚本 `L/t1-p6-numbers.py`：`A/fin-*`、`finb-*` 的收据的 `exit_code` 与 `head`，`A/ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数，bootstrap 逐个日志以 `/usr/bin/grep -H` 读；`A/review-limited.md` 的结论）。与 spec §2.1 不符以原件为准、写台账。
- [ ] **Step 2 文档**：spec §2.1 第 1–3 项与 R2、R4、N1、N3（`wc -l D` 前后相同）；phase（第 7 项）与 `SR` 骨架（第 8 项）；`t1-keywords`、`t1-parity`（`until` 照旧不到期）；`t1-doc-links`、`t1-tables`（`python3 L/t12-tables.py` 改到的四份）；提交 `docs(M8/P7): P6 的收尾回填（限定复核 9.3、终检与 fin-parity 的规则错与 finb 9.4、合并与 main CI 9.5，§9.2 的 M7 列表、四个边界与两种误报红；P6 spec 的 A1–A9 与三处行号、spec 与 plan 完成；设计 §14 的 P6 一行完成）；phase 改 M8/P7；P7a 阶段记录的骨架`。
- [ ] **Step 3 R1**：先 `git grep -n 'test\.fail(' -- e2e`（应为空）；加五段样本与两段反例（spec §2.1 第 4 项），`t1-red-r1`（样本先红：今天的读法把它们当标题）；改 `:144` 的判定与 `:128` 的名字、消息加 `.fail`；`t1-parity`（汇总三行与 `A/fxb-final-lint-web.log` 里的逐字节相同）；`t1-mut-r1-first-token`。
- [ ] **Step 4 R3**：`L/t1-r3-probe.mjs`（照 `A/probes/rereview-lim/` 的沙盒：拷 `tools/parity*.mjs` 与它读的文件到草稿目录，逐处关掉 spec §2.1 第 5 项的 18 处，各跑一次）；`t1-r3-before`（今天 18 处都 exit 0，与复核者的 `probes-r2.out` 对）；补 `JUDGED` 的样本；`t1-r3-probe`（18 处都 “judges its samples wrongly”，今天的树 exit 0）；`parity-samples.mjs` 行数写台账（≤ 330）。
- [ ] **Step 5 N2 与提交**：`knip.jsonc:9` 的注释；`t1-lint-web`、`t1-knip`；提交 `fix(M8/P7): 对等检查的余项——以字面量开头的条件与体内的 test.fail() 不再当成标题（R1）；JUDGED 补样本，旧规则的 18 处各有样本钉住（R3）；knip 的注释列全四个被导入的模块（N2）`。

### T2 基线（spec §2.2；只出台账，之后主控做检查点 0）

**Files**：无（台账）。

- [ ] **Step 1**：`t2-default-list`、`t2-docker`、`t2-go-build-warm`、`t2-go-build-cold`（`GOCACHE` 指向 `L/` 下的空目录、用完删）、`t2-lint-web`、`t2-test-web`。
- [ ] **Step 2 普查**：`t2-go-modules`（两种架构 `CGO_ENABLED=0 GOOS=linux GOARCH=<arch> go build -trimpath -o <草稿目录>` 之后 `go version -m`，列 `dep` 与许可证文件；写 `L/t2-go-modules.json`）；`t2-web-licenses`（写 `L/t2-web-licenses.json`）；`t2-web-nofile`；`t2-bundled`（`make build-web` 之后扫法律注释，写 `L/t2-bundled.txt`）。
- [ ] **Step 3 固定的底**：`t2-digests`、`t2-action-shas`（写 `L/t2-pins.txt`：每个 Action 的版本与提交、两个镜像的标签与索引摘要）。
- [ ] **Step 4**：`t2-margin-dry`（与 `draft-margin-dry` 相同）。写台账，不提交。

### T3 版本的来源与构建（spec §2.3）

**Files**（约 11 个）：Modify：`Makefile`、`SV/platform/buildinfo/buildinfo.go`、`buildinfo_test.go`、`api/modules/instance.yaml`、`README.md`、`TP`；生成：`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`web/packages/api-client/src/schema.gen.ts`、`SV/modules/instance/adapter/http/gen/server.gen.go`；Create：`ES/release/k13-instance-build.spec.ts`。

**Interfaces：** Produces：`make check-version`、`COMMIT`、`GO_BUILD`（T7、T8 用）；`buildinfo.version`、`buildinfo.commit` 两个 `-X` 的目标。

- [ ] **Step 1 RED**：`buildinfo_test.go` 的四行与 `Get` 的 `unknown`；`t3-red-buildinfo`（`go test ./internal/platform/buildinfo/` 失败在新格）；K13 (API) 写好，`t3-red-k13`（今天的 `make e2e` 没有 `NERVE_COMMIT`）。
- [ ] **Step 2 GREEN**：`buildinfo.go`；`Makefile`（`check-version`、`COMMIT`、`GO_LDFLAGS`、`GO_BUILD`、`build`、`e2e` 的两个环境变量与注释）；`t3-go`（`buildinfo`、`cmd/nerve` 两个包）；`t3-version-table`（`L/t3-version-table.sh`）；`t3-build`、`t3-buildinfo-settings`；`t3-e2e`（K13 (API) 与 S3，默认配置 chromium，经 `make e2e` 的同一组环境变量）。
- [ ] **Step 3 契约与文档**：`instance.yaml` 两句；`make gen`；`t3-gen-check`（`make gen-check`）；`TP` 的 K13；README `:110`、`:115-118`；`t3-parity`、`t3-lint-web`、`t3-lint-go`；`t3-default-list`（末行写进 `L/t3-default-total.txt`，估 “Total: 640 tests in 221 files”）。
- [ ] **Step 4 变异**：`t3-mut-unknown`、`-precedence`、`-check`、`-k13-commit`（之后 `make build` 还原）。
- [ ] **Step 5**：提交 `feat(M8/P7): 版本只有一个来源——默认只在 Makefile，buildinfo 没注入时报 unknown；VERSION 照语义化版本、COMMIT 照 40 位校验并加引号，注入提交（印记为回落）；make build 改为 CGO_ENABLED=0、-trimpath、-s -w；K13 (API) 核 /instance 的版本与提交`。

### T4 帮助菜单的版本与 `package.json` 的版本（spec §2.4）

**Files**（约 18 个）：Modify：`WEB/components/global/version-number.tsx`、`WEB/components/workspace/sidebar/help-section/root.test.tsx`、`web/packages/i18n/src/locales/{en,zh-CN}/common.json`、12 个 `package.json`、`tools/keywords.json`；Create：`WEB/components/global/version-number.test.tsx`。

- [ ] **Step 1 读者**：`git grep -n` 记 `VersionNumber`、`t("version")`、`"version"` 键与渲染真菜单的测试（`top-navigation-root.test.tsx` 是否要模拟，是即加进本 Task 的文件与 spec §2.16，写台账）。
- [ ] **Step 2 RED**：新单测；`t4-red-version`。
- [ ] **Step 3 GREEN**：组件、两份语言文件（加三个键；`version` 键再无读者即删）、`root.test.tsx` 的模拟；12 个 `package.json`；`t4-install`（`pnpm install --frozen-lockfile`，`git diff --quiet pnpm-lock.yaml`）；关键词 `web-package-json-import`；`t4-web`（两个测试文件）、`t4-keywords`、`t4-lint-web`、`t4-knip`、`t4-test-web`。
- [ ] **Step 4 变异**：`t4-mut-full-commit`、`-no-unknown`、`-pkg-import`。
- [ ] **Step 5**：提交 `feat(M8/P7): 帮助菜单的版本读 /instance——显示 Nerve v<版本> (<提交前 7 位>)，版本或提交不明时照实；不再导入 package.json，关键词挡它回来；12 个来自 Plane 的 package.json 的 version 改 0.0.0（B5-2）`。

### T5 `nerve healthcheck`（spec §2.5）

**Files**（6 个）：Create：`BS/healthcheck.go`、`BS/healthcheck_test.go`；Modify：`server/cmd/nerve/commands.go`、`server/cmd/nerve/main_test.go`、`SV/archtest/composition_test.go`、`README.md`（命令一览若有，Step 1 核；没有即 5 个文件）。

**Interfaces：** Produces：`bootstrap.Healthcheck(ctx, cfg) error`（T8 的 `HEALTHCHECK`、T9 的冒烟用）。

- [ ] **Step 1 RED**：`healthcheck_test.go` 的表与五格、`TestHealthcheckNotReady`；`t5-red-healthcheck`（编不过或失败）。
- [ ] **Step 2 GREEN**：`healthcheck.go`、命令、`TestServeUntilCancelled` 加的一次、archtest 一行；`t5-go`、`t5-cmd`（`go test ./cmd/nerve/`，要 Postgres 的那几个，一套容器）、`t5-archtest`、`t5-lint-go`；`t5-shard`（`python3 -I L/shard-of.py <新顶层测试名>`）。
- [ ] **Step 3 变异**：`t5-mut-any-status`、`-follow`、`-proxy`、`-host`、`-pool`。
- [ ] **Step 4**：提交 `feat(M8/P7): nerve healthcheck——按生效的配置向本机的 /readyz 发一次请求，200 退出 0；不走代理、不跟随重定向、3 秒期限，不建连接池与服务（archtest 的 Healthcheck 一行）`。

### T6 `THIRD_PARTY_NOTICES` 的生成（spec §2.6）

**Files**（7 个）：Create：`tools/notices.mjs`、`tools/notices-read.mjs`、`tools/notices-samples.mjs`、`TN`、`tools/notices-texts/MIT.txt`、`tools/notices-texts/BSD-3-Clause.txt`；Modify：`knip.jsonc`（`entry` 一项与注释）。

**Interfaces：** Produces：`node tools/notices.mjs <程序>=<输出> …`（T7 的 `dist` 调）。

- [ ] **Step 1 样本先行**：`notices-samples.mjs` 的十八条与判定的纯函数；`t6-self`（`node tools/notices.mjs --self-check`）。
- [ ] **Step 2 读与登记**：Go 与前端两半；`TN` 照 T2 的普查写（Go 55 + 标准库、`allowed` 十一个、回落按 scope、`bundled` 照 `L/t2-bundled.txt`）；`t6-notices`（对 T2 的两个草稿程序各写一份到 `L/`，数写台账：每节多少项）；`t6-diff-arch`（两份只差 Go 模块的那些行，写台账）。
- [ ] **Step 3 变异**：`t6-mut-allow-any`、`-hash`、`-go-missing`、`-go-hash`、`-disallowed`、`-fallback`、`-bundled-stale`。
- [ ] **Step 4**：`t6-lint-web`、`t6-knip`；提交 `build(M8/P7): THIRD_PARTY_NOTICES 的生成——Go 一半由 go version -m 的模块清单与标准库，网页一半由 pnpm licenses 的生产依赖，加打包在 RapiDoc 里的 Lit；许可证照 tools/notices.json 的允许表、Go 的许可证文本照登记的哈希，不合即失败；只用 Node 的内置模块`。

### T7 `NOTICE` 与 `make dist`（spec §2.7、§2.8）

**Files**（4 个）：Create：`NOTICE`；Modify：`Makefile`（`dist`）、`.gitignore`、`README.md`（“版权”一节）。

**Interfaces：** Produces：`dist/nerve_<v>_linux_<arch>/`、`.tar.gz`、`SHA256SUMS`、`dist/image-files/`（T8、T9、T12 用）。

- [ ] **Step 1**：`NOTICE`（spec §2.7）；README“版权”的指向与 OGL 一段的搬移（README 里改为一句指向）。
- [ ] **Step 2**：`dist`；`t7-dist`（`make dist VERSION=0.0.0-local.1`）；`t7-tar-list`、`t7-sums`、`t7-elf`、`t7-go-settings`、`t7-notices`；`t7-make-n`（`make -n dist` 读一遍）。
- [ ] **Step 3**：`t7-lint-web`（关键词的 `brand` 规则只读 `web/` 与 pnpm、turbo 的文件，根目录的 `NOTICE` 不在其内，起草核过）；提交 `build(M8/P7): 根目录的 NOTICE（Plane 的版权与 AGPL、Nerve 的修改说明、品牌素材、常见密码名单的 OGL v3.0）；make dist 出两种架构的静态程序与 tar.gz（LICENSE、NOTICE、THIRD_PARTY_NOTICES）和 SHA256SUMS`。

### T8 镜像（spec §2.9）

**Files**（2 个）：Create：`deploy/Dockerfile`；Modify：`Makefile`（`image`）。

- [ ] **Step 1**：`Dockerfile`（基础镜像的摘要照 `L/t2-pins.txt`）、`image`；`t8-image-arm64`、`t8-image-amd64`（在 `t7-dist` 的产物上）。
- [ ] **Step 2**：`t8-inspect`、`t8-files`、`t8-pulls`；`t8-image-bad-arch`（`make image ARCH=386` exit 2）。
- [ ] **Step 3**：提交 `build(M8/P7): distroless static nonroot 的镜像——按摘要固定、镜像里不编译，只拷本架构的程序与 /licenses 的三份；NERVE_ENV=prod、文件目录属 nonroot、HEALTHCHECK 跑 nerve healthcheck；make image 以默认的构建器各建一种架构并存成档案`。

### T9 冒烟（spec §2.10）

**Files**（1 个）：Create：`deploy/smoke.sh`。

- [ ] **Step 1**：脚本；`t9-smoke-arm64`（一套容器；之前 `wait-containers`）；`t9-sh-n`（`sh -n`）。
- [ ] **Step 2 变异**：`t9-mut-version`、`-notice`、`-root`、`-health`、`-sums`（各自之后重建产物；每条一套容器）。
- [ ] **Step 3**：提交 `test(M8/P7): 发布物的冒烟脚本——包的内容与校验和、静态 ELF，程序与镜像各以 Postgres 跑迁移、建账户、/readyz、/instance 的版本与提交、健康检查与按时停；镜像 nonroot、prod、/licenses 三份`。

### T10 示例 compose（spec §2.11）

**Files**（1 个）：Create：`deploy/compose.yaml`（另写台账脚本 `L/compose-run.sh`）。

- [ ] **Step 1**：compose（Postgres 的摘要照 `L/t2-pins.txt`；镜像名照 Q2，未答时用推荐的、写台账）；`t10-config`；`t10-compose-run`（一套容器）；`t9-smoke-arm64-2`（冒烟改读这里的摘要行之后再跑一次）。
- [ ] **Step 2**：提交 `feat(M8/P7): 示例 compose——PostgreSQL 18 按摘要、UTF-8，migrate 跑一次，nerve 等它成功之后起；密钥以 secrets 只读挂入（chown 65532 并保持 600 的说明），stop_grace_period 45 秒`。

### mid（主控，T10 之后）

- [ ] `sh L/gates.sh mid`、`sh L/extra-release.sh mid`；`python3 -I L/p7a-margin.py` 以本机的增量重算。

### T11 Actions 按 SHA 固定与“维护”（spec §2.15）

**Files**（3 个）：Modify：`.github/workflows/ci.yml`（只有 `uses:` 行）、`tools/keywords.json`（`pinned-actions`）、`README.md`（“维护”）。

- [ ] **Step 1**：五个 Action 照 `L/t2-pins.txt`；`t11-ci-diff`（spec §2.14 的 `ci-scope` 的那段 Python 对 `git diff`）；关键词；`t11-keywords`、`t11-lint-web`。
- [ ] **Step 2**：README“维护”四样；`t11-doc-links`。
- [ ] **Step 3**：`t11-mut-pin`；提交 `ci(M8/P7): 每个 Action 按提交 SHA 固定、行尾写版本（M0 K1），ci.yml 别的不动；关键词 pinned-actions 守住；README 加“维护”：Actions、golangci-lint、基础镜像的摘要与第三方登记怎样更新`。

### T12 `release-build.yml`（spec §2.12）

**Files**（1 个）：Create：`RB`。

- [ ] **Step 1**：工作流（Q1 的答案定 `push` 一段的有无）；`t12-keywords`（`pinned-actions` 过）；`t12-yaml`（`ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/release-build.yml`：macOS 自带的 Ruby 读得进，起草以 `ci.yml` 试过；不加工具，语义由检查运行证）；`t12-local-steps`（把 `build` 一步的命令在本机照序跑一遍：`make dist VERSION=0.0.0-check.0 COMMIT=$(git rev-parse HEAD)`、两个 `make image`、`deploy/smoke.sh dist arm64 …`）。
- [ ] **Step 2**：提交 `ci(M8/P7): release-build 工作流——只读权限，一次构建两种架构的程序、THIRD_PARTY_NOTICES、tar.gz、SHA256SUMS 与镜像档案，amd64 在 ubuntu-24.04、arm64 在 ubuntu-24.04-arm 上各自冒烟；不引用任何 Environment、不推、不发布`。

### T13 `release.yml` 与闸（spec §2.13）

**Files**（4 个）：Create：`RL`、`tools/release-gate.mjs`；Modify：`Makefile`（`lint-web` 一行与说明）、`knip.jsonc`（`entry` 一项）。

- [ ] **Step 1 闸**：样本先行；`t13-gate-self`；`t13-mut-gate-404`、`-empty`、`-any-rule`。
- [ ] **Step 2 工作流**：`RL`；`t13-yaml`（同 `t12-yaml`，读 `RL`）、`t13-keywords`、`t13-lint-web`（含闸的自检）、`t13-knip`；`t13-no-env-in-rb`（`sh -c '! git grep -n -w environment -- .github/workflows/release-build.yml'`）；`t13-perms`（写权限只在 `RL` 的 `publish`：以 `git grep -n -P 'contents:\s*write|packages:|id-token:|attestations:'` 读、只在那一段，写台账）。
- [ ] **Step 3 数与范围**：`t13-default-list`（与 `L/t3-default-total.txt` 相同）；`t13-margin`（`python3 -I L/p7a-margin.py --server <…> --web <…> --e2e <…>`，过八成即停、报告）；之后 `L/t13-e2e-files.txt`、`t13-tools-files.txt`、`t13-server-files.txt`、`t13-web-files.txt`、`t13-root-files.txt`（`git diff --name-status 12fae1b164ea1166ac4f295324b9e5c40ab109f3..HEAD -- <区> | sort`）与 `t13-makefile-lines.txt`、`t13-knip-lines.txt`、`t13-keywords-lines.txt`（`-U0` 的 +/- 行）写进台账，主控核。
- [ ] **Step 4**：提交 `ci(M8/P7): release 工作流——标签 v*.*.* 与手动的预演都先调 release-build；之后一道只读的闸核 Environment release 在且有必须的审批人，不然发布不跑；发布作业在 Environment 里、写权限只在它：标签建发布、推 GHCR 的两种架构与清单、来源证明，预演只建草稿；本段不运行它`。

### 分支 CI 1（主控，T13 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p7a <全 SHA>`；`ci1-fetch`（`bash L/ci-fetch.sh ci1 <run>`）；路 A 另 `sh L/wait-run.sh codex/m8-p7a <全 SHA> release-build.yml`、`bash L/ci-fetch.sh ci1-rb <run>`。核：`ci.yml` 七个作业全绿、e2e 640 条、K13 (API) 落哪一片、e2e 两片 Build 一步的秒数（对 P6 的 32–49 秒，即 R6 的实测）；路 A 时同一次推送的检查运行（`RB`）：`build` 绿、两个 `smoke` 绿、runner 的标签与架构、`file` 一行、`/instance` 的版本与提交，它的日志在 `L/ci-ci1-rb/`。`SR` §5 记这两行；`p7a-margin.py` 以实测重算；红了先查根因；任一作业越过期限的八成先报告。

### T14 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（约 8 个）：Modify：`D`、`SR`、`TP`（K14 的 `why`）、`docs/v0/M8-open-release/handoffs/M0-P6-release-notes.md`、`handoffs/M1-P5-brand.md`、`docs/v0/frontend-changes.md`；spec 与本 plan（照台账改实，主控的派单点名）。

- [ ] **Step 1 余量**：`t14-margin`（以分支 CI 1 与本机的实测），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.17 的各处；`SR` §1–§8（§5 写检查运行；§7 照 spec §5）；`t14-parity`、`t14-design-lines`（`sh -c 'wc -l < docs/v0/M8-open-release/M8-design.md | tr -d " " > .superpowers/sdd/M8-P7a-release/t14-design-lines.txt'`）。
- [ ] **Step 3 检查与提交**：`t14-doc-links`、`t14-keywords`、`t14-tables`、`t14-lint-web`；提交 `docs(M8/P7): P7a 的阶段记录；设计照实；两份交接的处理结果（P6-1、P6-2、B5-2）；前端改动清单的帮助菜单一行；K14 的登记照实`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁、`m8-pages` 三个引擎、`extra-release.sh`）；`bash L/cp1-quick.sh cp1`（十五张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2 <run>`（路 A 另取检查运行）；与 `cp1-…` 的数相符；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `D` §8.1、§8.2、§8.6、§8.7 与负责人 2026-12-12 的安排核：没有任何对外的发布动作、验证的运行里没有 Environment、闸与写权限的位置、`ci.yml` 只换了 `uses:`、`TN` 的允许表与登记（逐个 Go 模块的许可证类型对文本）、镜像与 compose 的写法对 `D:312-313`；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了哪一块，`cp1-quick.sh` 的范围列表与写死的期望值照改（新的 `fx-…` 列表、主控 Ruling）。
3. 终检：`final.sh fin`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T14 Step 5，路 A 含检查运行）；`git merge --no-ff codex/m8-p7a`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核，各作业按映像记进 `SR` §9；路 A 时 main 上的检查运行同核；**路 B 时**在这里由主控 `gh workflow run release-build.yml --ref main -f version=0.0.0-check.1`（负责人在权限提示里放行），核法同分支 CI 1，绿了才算 P7a 完成。任何一步都不运行 `RL`。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；`SR` §9 合并之后的几项与设计 §14 的 P7a 一行由下一段（P7b）的 T1 回填。

**超限时的拆法**：现在 14 个 Task（文件数：T1 9、T2 0、T3 约 11、T4 约 18、T5 5–6、T6 7、T7 4、T8 2、T9 1、T10 1、T11 3、T12 1、T13 4、T14 约 8，都在 50 个的停线之内）。检查运行或冒烟暴露要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec §7 末的“P7a1（T1–T10）、P7a2（T11–T14）”拆。
