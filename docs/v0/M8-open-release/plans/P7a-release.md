# M8 / P7a plan：版本、构建与发布工作流

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P6 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-13：合并 `2c85c912`（`--no-ff`），main CI 49024631433 attempt 1 七个作业全绿，main 上的检查运行 49024631417 两个 `check` 绿、制品数 0；15 个 Task 照本 plan（T10a 是主控在 mid 之后另插的），整审之后另有修复轮 A、B 与主控的一处注释 9 个提交与阶段记录的回填 `c0255588`，见阶段记录 §9.1–9.2；检查点 1、分支 CI 2、终检与最终分支 CI 49021280240 全过或全绿，只有本机 Firefox 的 `m8-pages` 红、判为环境（阶段记录 §5、§9.4）；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P7a-release-review.md)；阶段记录 §9.4 末与 §9.5 由 P7b 的 T1 回填）。起草（2026-12-12），经预检 [re-119](../../../reviews/re-119-M8P7a预检.md)（修正后可执行，0/5/20/12）与负责人 2026-12-12 的两问（Q1 (A′)、Q2，`D` §15 K）修订，再经预检复核 [re-120](../../../reviews/re-120-M8P7a预检复核.md)（修正后可执行，0/2/11/9）照主控的裁定修订（2026-12-12）：可执行。实施（2026-12-13）：T1–T13、主控在 mid 之后另插的 T10a（M5 的传输夹具，共 15 个 Task）与 T14 的 Step 1–3 做完；步骤的勾选不回填，各 Task 的证据见[阶段记录](../reviews/P7a-release-review.md) §4、§5；“性质与变异”表不改，实际的失败处在阶段记录 §4.10；T13 的 Files 照实（`knip.jsonc` 不加入口）。

**Goal：** 把发布要的东西做成并验证，但**不发布任何东西**（负责人 2026-12-12）：版本只有一个来源（`Makefile` 的默认、标签定发布的版本）、校验与引号、提交注入、静态 `-trimpath` 构建（P6-1、P6-2）；帮助菜单读 `/instance` 的版本与提交、12 个 `package.json` 的版本 `0.0.0`（B5-2）；`nerve healthcheck`；`THIRD_PARTY_NOTICES` 与 `NOTICE`；两种架构的 `tar.gz` 与 `SHA256SUMS`；distroless 镜像；示例 compose；冒烟脚本；Actions 按 SHA 固定与工作流的六条关键词守卫（M0 K1、re-119 I3、I4、re-120 重要 1）；`release-build.yml`（推送与手动时每种架构各自构建与冒烟、不上传）与 `release.yml`（先过闸、再构建，Environment `release` 的批准之后发布或建草稿，本段不运行）；两个工作流的结构由台账的 `rl-triggers.rb` 核。另做 P6 交来的 T1。

**Architecture：** 构建：`Makefile` 的 `check-version`（导出、只读 shell 变量）、`GO_BUILD`、`dist`、`image`；`tools/pack-release.py`（Python 标准库，属主与权限定的包与 `SHA256SUMS`）；`server/internal/platform/buildinfo`；`bootstrap.Healthcheck` 与 `cmd/nerve` 的 `healthcheck`。工具（Node 内置模块）：`tools/notices.mjs`、`notices-read.mjs`、`notices-samples.mjs` 与登记 `tools/notices.json`、`tools/notices-texts/MIT.txt`（T6 另加 `Apache-2.0.txt`）；`tools/release-gate.mjs`。部署：`deploy/Dockerfile`、`deploy/compose.yaml`、`deploy/smoke.sh`；根目录 `NOTICE`。工作流：`.github/workflows/release-build.yml`（`check` 矩阵；被调用时 `build` + `smoke`；不含 Environment）、`release.yml`（`version` → `gate` → `release-build` → `publish` 或 `rehearse`，后两个在 `environment: release` 里）；`ci.yml` 只换 `uses:`；`tools/keywords.json` 七条新规则。网页：`version-number.tsx`、两份语言文件、12 个 `package.json` 的一行。e2e：K13 (API) 一条。契约：`instance.yaml` 两句说明。没有迁移、没有新依赖。

**Tech Stack：** Go 1.27（`runtime/debug`、`net/http`、`httptest`、cobra）；Node 24（`node:fs`、`node:path`、`node:child_process`、`node:crypto`）；Python 3 标准库（`tarfile`、`hashlib`）；pnpm 11 自带的 `licenses list`；Docker 29（本机 arm64）与 GitHub 的 `ubuntu-24.04`（Docker 28.0.4）、`ubuntu-24.04-arm`；distroless static nonroot；PostgreSQL 18；Playwright 1.63；vitest；macOS 自带的 Ruby（只读 YAML）。

**Spec：** [P7a spec](../specs/P7a-release.md)（§2 是合同，§3 的 R1–R13 是裁定，§7 是负责人的决定与告知）；设计 [M8 设计](../M8-design.md) §2 的 K13、K14，§8.1、§8.2、§8.6、§8.7，§9，§12 的 P7a–P8 四行，§13，§14，§15 B、K。缩写同 spec（`D`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`SR`、`SR6`、`A`、`TP`、`TN`、`RB`、`RL`、检查运行、发布的全路）。台账 `L` = `.superpowers/sdd/M8-P7a-release/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P7`（P7a–P7c 共用，T1 改）。
- 对外发布（`:5`）：“对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。”负责人 2026-12-12（`:459`、§15 B4、K）：Environment `release` 推到他冒烟与放行之后，P7a 不建、不请他建，不打标签、不建发布（含草稿）、不推镜像、不做来源证明；检查运行不上传任何东西。
- 版本（`:303`）：“默认值只留 `Makefile` 一处（`VERSION ?= 0.1.0-dev`）；`buildinfo` 不再写版本的默认值，没有注入时报 `unknown`。CI 注入 `0.0.0-ci.<运行编号>` 的检测照旧（M0-P6）。”
- 固定（`:354`）：“`release.yml` 与 `ci.yml` 的每个 Action 按提交 SHA 固定，行尾注释写版本 …… `distroless` 与 Postgres 按摘要固定。”CI 的工作流“只改 Actions 的固定方式”（`:347`）。

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构（`ci.yml` 只换 `uses:`；e2e 维持 C4），要动就写成负责人的问题；**不做对外的发布动作**：不打标签、不建发布（含草稿）、不推镜像、不做来源证明、不改仓库设置，不运行 `RL`，不请负责人建 Environment，检查运行不上传；新的第三方工具或依赖而设计没有预先许可的写成负责人的问题（本段没有，spec R5）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；合并用 `--no-ff`；一次只跑一套起容器的检查，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`），不起停 Docker Desktop；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；文件超过 400 行先拆再加；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`；代码与测试的注释引“M8 P7a spec §…”“M8 P7a spec R…”；`cp1-quick.sh` 的范围列表与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核（P5、P6 的教训）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：Go（T3、T5）与网页（T4）先写测试、留 RED，再改、GREEN；工具（T1、T6、T11、T13）以自检的样本与每条规则的变异证；构建与部署的产物（T7–T9）以本机的收据证、以 T10 的冒烟脚本为永久的守卫（它在检查运行里跑）；工作流（T12、T13）以 GitHub 上的检查运行（spec §2.12，制品数 0）、六条工作流关键词、`rl-triggers` 的结构核与闸的样本证，`RL` 本段不运行。只有竞态才能杀死的变异不算。每个提交都绿（spec §2.14）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`）。改产品、`Makefile`、`Dockerfile`、`pack-release.py` 的变异之后照 spec 重跑 `make build`/`make dist`/`make image` 还原产物。“期望失败”而不是改文件的检查写成 `run-check` 的一张收据，核它的退出码与失败的那一步。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…`、`fix-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **对外的请求**：T2 读登记处的摘要（`docker buildx imagetools inspect`）与 Actions 的标签（`git ls-remote` 对着 `actions/<名>` 本库），请求不带项目的信息；不登录任何登记处；不 `docker push`；不调 GitHub 的写接口。
- **容器**：本段自己的容器与网络一律带 `nerve-smoke-`、`nerve-p7a-` 前缀，脚本只删自己的；每套之前 `python3 L/wait-containers.py`。
- **回归的边界**：既有断言不改，除了 spec §2.16 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。超过 400 行的文件只做不加净行的改动。设计文档、`tools/keywords.json` 不按 400 行拆，只改 spec 点名的。
- **范围**：只动各 Task 列的文件；`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum` 不动；`ci.yml` 只有 `uses:` 行（T11）；`package.json` 只有 12 个的 `version` 一行（T4）。快核十六项（spec §2.14）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；Docker Hub 拉 Postgres 的限流报主控（§15 B6）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/build/ci/docs(M8/P7)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并、不触发工作流。

## Review Focus

1. **没有任何对外的发布动作**（全段，R2、R3）：没有标签、发布（含草稿）、推送到 GHCR、来源证明、仓库设置的改动、制品的上传；`RL` 之外的工作流里没有 `environment`、写权限、登录推送发布与名单外的 Action（关键词，流式、带引号的写法都认，永久）；`./` 只许 `RL` 调 `RB`；`RL` 的闸在构建之前，Environment 没设审批人时什么也不构建、不上传、不发布；`rehearse` 只有 `contents: write`、`publish` 是唯一有那四项写权限的作业；检查运行不上传（`RB` 的 `if` 与 `upload` 的默认）；`run:` 里只许白名单里的 `${{ }}`。钉：T11 的六条变异（`t11-mut-pin`、`-allowed`、`-env`、`-write`、`-publish`、`-inline`）、T13 的 `t13-rl-triggers` 与八条变异（`RL` 的布局、闸在前、`RB` 的上传、`persist-credentials`）、闸的样本与四条变异、快核 `ci-scope`、`pins`、`rl-triggers`，`SR` §5 的检查运行清单（每次检查运行制品数 0；T13 之后的推送，同一个提交上没有 `release.yml` 的运行）。
2. **版本只有一个来源**（T3，P6-1、P6-2）：默认只在 `Makefile`；`buildinfo` 报 `unknown`；提交以注入为准、印记为回落；校验合语义化版本、只读导出的 shell 变量，拒得住引号、反引号与 `$(`，与“没跑成”分得开；CI 的注入检测照旧。Make 一级的那一道在解析时，任何目标、任何次序都先停（re-120 m3）；`check-version` 是三个目标的第一个前置。钉：`buildinfo` 的 RED、带哨兵的 `t3-version-table`（含接线的 `make -n` 几行）、`t3-mut-quote`、`t3-mut-make-expand`、`t3-mut-check-wiring`、K13 (API) 与 `t3-mut-k13-commit`。
3. **发布物是对的**（T6–T10）：两种架构都是静态的 linux ELF；包恰四个文件、属 0:0、权限定；`THIRD_PARTY_NOTICES` 覆盖编进去的每个 Go 模块（含包目录里的嵌套许可证）、标准库、网页的生产依赖（随主机的超集，发布以 runner 的为准）与捆绑的（RapiDoc 的 12 个包、`@tailwindcss/typography`），不印绝对路径；镜像 nonroot、prod、`linux/<arch>`、带健康检查与 `/licenses`、构建上下文是 `dist/`、构建不从 Docker Hub 拉。钉：T6 的变异、T7 的收据、T10 的冒烟与变异、检查运行里两种 runner 的日志。
4. **健康检查只做一件事**（T5，R8）：本机 `/readyz`、不走代理、不跟随重定向、期限是参数；不建池、模块与任务（archtest）。
5. **固定与更新**（T11、M0 K1）：每个 `uses:` 按 SHA、行尾版本；`ci.yml` 别的不动；摘要只写一处；README“维护”写清四样怎样更新。
6. **检查运行的规则**（T12、T14，R2、re-119 I1、re-120 m5）：有没有检查运行由 `rb-expected.py` 先算；完成标记是 main 上的那一次（制品数 0）；修的不在 `paths` 里时由主控在 main 上手动触发一次。
7. **余量**（T2、mid、T13、T14）：e2e 的 Build 一步的实测对 R6 的估计；至多约 61.6%（e2e (2)）与 65.2%（第 1 路 bootstrap，底）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| 以字面量开头的条件不是标题（R1） | `t1-parity`（自检） | `t1-mut-r1-first-token`（改回只看首个记号）→ “reads its samples wrongly”（新的五段样本） | `tools/parity-read.mjs` 的 `tokens[k + 2]?.kind === "str"`（起草核过 1 处；T1 改写后以新串为锚） | T1 |
| `judge` 的旧规则有样本钉住（R3） | `t1-r3-probe`（18 处逐个关） | 18 处各自 → “judges its samples wrongly” | `tools/parity.mjs` 的 `judge` 里那 18 处 | T1 |
| 版本没注入报 `unknown`；提交注入胜过印记 | `t3-go`（RED `t3-red-buildinfo`） | `t3-mut-unknown` → `Get` 一格；`t3-mut-precedence` → “注入胜过印记”一行 | `buildinfo.go` 的新代码（T3 当场核） | T3 |
| `VERSION`、`COMMIT` 不合即停，引号、反引号、`$(` 不被执行、与“没跑成”分得开 | `t3-version-table`（哨兵） | `t3-mut-check`、`-commit-check`（ERE 换 `^.*$`）→ 坏值 exit 0、表 exit 1；`t3-mut-quote`（`"$$VERSION"` 改回 `"$(VERSION)"`）→ 哨兵出现或那一句没有；`t3-mut-make-expand`（删解析时 `VERSION` 的那一道 `ifneq … endif`）→ 命令行 `$(shell …)` 的哨兵出现；`t3-mut-check-wiring`（`build` 的前置去掉 `check-version`）→ 接线的 `-n build` 一行 exit 0 | `Makefile` 的解析时一道与 `check-version`（T3 当场核；形状照 `L/probes/fix2-make/spec-v3.mk`，起草已试过它与两条变异） | T3 |
| `/instance` 报的是给的版本与提交 | `t3-e2e`（K13 (API)、S3） | `t3-mut-k13-commit`（`-X …commit=` 写死 40 个 `0`）→ K13 (API) 的 `commit` 一句，S3 照过 | `Makefile` 的 `GO_LDFLAGS` | T3 |
| 帮助菜单的三种文字、不导入 `package.json` | `t4-web`（RED `t4-red-version`）、`t4-keywords` | `t4-mut-full-commit` → 带提交的两格；`-no-unknown` → `unknown` 的两格；`-pkg-import` → `web-package-json-import` | `version-number.tsx` 的新代码 | T4 |
| 健康检查：状态码、重定向、代理、本机地址、期限、不建池 | `t5-go`（RED `t5-red-healthcheck`）、`t5-archtest`、`t5-cmd` | `t5-mut-any-status` → 503；`-follow` → 302；`-proxy` → 代理；`-host` → 映射表的 `0.0.0.0`；`-timeout` → 不回答的那一格；`-pool` → archtest 的 `Healthcheck` 一行 | `BS/healthcheck.go` 的新代码 | T5 |
| 第三方声明：允许表、登记、哈希、嵌套、回落、捆绑、不印路径 | `t6-notices`、`t6-self`、`t6-no-abs` | `t6-mut-allow-any`、`-hash` → 样本；`-go-missing`、`-go-nested`、`-go-hash`、`-disallowed`、`-fallback`、`-bundled-hash` → 真跑 exit 1、点名 | `tools/notices-read.mjs`、`TN`（T6 当场核） | T6 |
| 包的内容、属主、校验和、静态与架构、版本、用户、健康检查 | `t10-smoke-arm64`（与检查运行的两种） | `t10-mut-version`（`GO_LDFLAGS` 的版本写死 `9.9.9`）→ `nerve version` 那一句；`t10-mut-notice` → 包的内容；`-owner` → 属主；`-sums` → 校验和；`-root` → 镜像的用户；`-health` → 等 `healthy`；`-platform` → 架构 | `tools/pack-release.py`、`deploy/Dockerfile`、`Makefile` 的 `image` 与 `GO_LDFLAGS` | T10 |
| 每个 `uses:` 是按 SHA 带版本的 `actions/…` 或 `RL` 调 `RB` 的那一处；`RL` 之外只许名单上的七个 | `t11-keywords` | `t11-mut-pin`（`ci.yml` 的一行改回 `@v7`）→ `pinned-actions`；`t11-mut-allowed`（`ci.yml` 加一步钉好的 `docker/login-action`）→ `workflow-allowed-actions` | `ci.yml` 的一行 checkout（T11 之后带上下文取恰一处） | T11 |
| `RL` 之外没有 `environment`、写权限、登录推送发布（流式、带引号也算）；`run:` 只许白名单里的 `${{ }}` | `t11-keywords` | `t11-mut-env`（流式的 `environment`）、`-write`（顶层流式的 `{ contents: write }`）、`-publish`（`docker image push`）、`-inline`（`${{ github.event.inputs.x }}`）→ 各自那条规则 | `ci.yml` 的 `permissions` 一段与一个 `run:`（T11 当场核） | T11 |
| 两个工作流的结构：`RL` 的触发、各作业的权限与 `environment`、闸在构建之前；`RB` 的触发、`upload` 的默认与 `if`、`check` 不上传；`persist-credentials: false` | `t13-rl-triggers`（同快核） | `t13-mut-rl-branch`、`-rb-upload`、`-rl-rehearse-perm`、`-rb-flow-write`、`-rb-build-if`、`-rb-check-upload`、`-rl-gate-order`、`-persist`（spec §2.13 末）→ 各自点名文件与那一条 | 两个工作流里的那一处（T13 当场核；起草以 `L/probes/fix2-wf` 的草稿试过这八条与另 23 个改动） | T13 |
| 闸：没有审批人、网络错误即失败 | `t13-gate-self` | `t13-mut-gate-404`、`-empty`、`-any-rule`、`-network` → 样本 | `tools/release-gate.mjs` 的 `judge` | T13 |

T2、T7、T8、T9、T12、T14 不另加性质一级的守卫：T7、T8 的产物由 T10 的冒烟守（它的变异改的就是 T7、T8 的文件），T9 的 compose 以收据证、永久的两版在 P7b（spec R10），T12 以检查运行、六条工作流关键词与 `rl-triggers` 证。变异的命令：工具 `node tools/<工具>.mjs`（期望 exit 1、输出里那一条）；Go `cd server && go test -count=1 -run '<名>' <包>`；网页 `pnpm --filter web exec vitest run <文件>`；e2e `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev NERVE_COMMIT=$(git rev-parse HEAD) pnpm exec playwright test release/k13-instance-build smoke/s3-instance-info --project=chromium'`；冒烟 `sh -c 'make dist VERSION=0.0.0-local.1 && make image ARCH=arm64 VERSION=0.0.0-local.1 && sh deploy/smoke.sh dist arm64 0.0.0-local.1 $(git rev-parse HEAD)'`（`t10-mut-sums` 的命令同样从 `make dist` 起：它改的是写校验和的那一行，不是产物）；关键词 `node tools/keywords.mjs`。表里多数的锚在本段新写的代码里，由实现代理在写完之后当场以 `/usr/bin/grep -cF` 核为恰一处、写台账；已有文件的锚（`parity-read.mjs` 一处）起草已核；实施时锚不再恰一处即停下报告。

## Tasks

14 个 Task（设计估约 12 个，`D:459`；T1 是 P6 交来的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T14 的 Step 4–5 是主控的。负责人已答 Q1、Q2（`D` §15 K），没有 Task 再等决定。

### T1 P6 的回填、限定复核的余项、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（9 个）：Modify：`SR6`（`docs/v0/M8-open-release/reviews/P6-parity-review.md`）、`docs/v0/M8-open-release/specs/P6-parity.md`、`docs/v0/M8-open-release/plans/P6-parity.md`、`D`（`:525`）、`tools/keywords.json`（`:2`）、`tools/parity-read.mjs`、`tools/parity-samples.mjs`、`knip.jsonc`（`:9`）；Create：`docs/v0/M8-open-release/reviews/P7a-release-review.md`（`SR` 骨架）。

- [ ] **Step 1 基线与重核**：`git rev-parse HEAD 12fae1b1 12fae1b1^1 12fae1b1^2 88b4224f f69677e9`；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P7a-release/bin`）；`t1-p6-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-20261212` 的文件数）；`t1-p6-numbers`（台账脚本 `L/t1-p6-numbers.py`：`A/fin-*`、`finb-*` 的收据的 `exit_code` 与 `head`，`A/ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数，bootstrap 逐个日志以 `/usr/bin/grep -H` 读；`A/review-limited.md` 的结论）。与 spec §2.1 不符以原件为准、写台账。
- [ ] **Step 2 文档**：spec §2.1 第 1–3 项与 R2、R4、N1、N3（`wc -l D` 前后相同）；phase（第 7 项）与 `SR` 骨架（第 8 项）；`t1-keywords`、`t1-parity`；`t1-doc-links`、`t1-tables`（`python3 L/t12-tables.py` 改到的四份）；提交 `docs(M8/P7): P6 的收尾回填（限定复核 9.3、终检与 fin-parity 的规则错与 finb 9.4、合并与 main CI 9.5，§9.2 的 M7 列表、四个边界与两种误报红；P6 spec 的 A1–A9 与三处行号、spec 与 plan 完成；设计 §14 的 P6 一行完成）；phase 改 M8/P7；P7a 阶段记录的骨架`。
- [ ] **Step 3 R1**：先 `git grep -n 'test\.fail(' -- e2e`（应为空）；加四种写法与体内的 `test.fail()` 共五段样本与两段反例（spec §2.1 第 4 项），`t1-red-r1`；改 `:144` 的判定与 `:128` 的名字、消息加 `.fail`；`t1-parity`（汇总三行与 `A/fxb-final-lint-web.log` 里的逐字节相同）；`t1-mut-r1-first-token`。
- [ ] **Step 4 R3**：`L/t1-r3-probe.mjs`（照 `A/probes/rereview-lim/` 的沙盒）；`t1-r3-before`（今天 18 处都 exit 0，与复核者的 `probes-r2.out` 对）；补 `JUDGED` 的样本；`t1-r3-probe`（18 处都 “judges its samples wrongly”，今天的树 exit 0）；`parity-samples.mjs` 行数写台账（≤ 330）。
- [ ] **Step 5 N2 与提交**：`knip.jsonc:9` 的注释；`t1-lint-web`、`t1-knip`；提交 `fix(M8/P7): 对等检查的余项——以字面量开头的条件与体内的 test.fail() 不再当成标题（R1）；JUDGED 补样本，旧规则的 18 处各有样本钉住（R3）；knip 的注释列全四个被导入的模块（N2）`。

### T2 基线（spec §2.2；只出台账，之后主控做检查点 0）

**Files**：无（台账）。

- [ ] **Step 1**：`t2-default-list`、`t2-docker`、`t2-go-build-warm`、`t2-go-build-cold`（`GOCACHE` 指向 `L/` 下的空目录、用完删）、`t2-lint-web`、`t2-test-web`。
- [ ] **Step 2 普查**：`t2-go-modules`（两种架构的草稿程序的 `go version -m` 与 `go list -deps` 的包目录，根目录与包目录里的许可证文件；写 `L/t2-go-modules.json`，许可证类型以文本逐个定）；`t2-web-licenses`（写 `L/t2-web-licenses.json`）；`t2-web-nofile`（照 spec §2.6 的写法，与更深处的许可证文件）；`t2-bundled`（`.LICENSE.txt` 与子目录里的许可证文件，写 `L/t2-bundled.txt`）。
- [ ] **Step 3 固定的底**：`t2-digests`、`t2-action-shas`（附注标签取 `^{}`、轻量标签取标签那一行；写 `L/t2-pins.txt`）。
- [ ] **Step 4**：`t2-margin-dry`（与 `draft-margin-dry` 相同）。写台账，不提交。

### T3 版本的来源与构建（spec §2.3）

**Files**（约 11 个）：Modify：`Makefile`、`SV/platform/buildinfo/buildinfo.go`、`buildinfo_test.go`、`api/modules/instance.yaml`、`README.md`、`TP`；生成：`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`web/packages/api-client/src/schema.gen.ts`、`SV/modules/instance/adapter/http/gen/server.gen.go`；Create：`ES/release/k13-instance-build.spec.ts`。

**Interfaces：** Produces：`make check-version`、导出的 `VERSION`、`COMMIT`、`GO_BUILD`（T7、T8 用）；`buildinfo.version`、`buildinfo.commit` 两个 `-X` 的目标。

- [ ] **Step 1 RED**：`buildinfo_test.go` 的四行与 `Get` 的 `unknown`；`t3-red-buildinfo`；K13 (API) 写好，`t3-red-k13`。
- [ ] **Step 2 GREEN**：`buildinfo.go`；`Makefile`（解析时的一道紧接 `VERSION ?=`、`COMMIT` 只求值一次、`export`、`check-version` 的两行带 `+`、它是 `build`、`dist`、`image` 的第一个前置、`GO_LDFLAGS`、`GO_BUILD`、`build`、`e2e` 的两个环境变量与注释；形状照 `L/probes/fix2-make/spec-v3.mk`）；`t3-go`；`t3-version-table`（`L/t3-version-table.sh`，哨兵 `L/t3-sentinel`；含目标不是 `check-version` 的两行与 `build` 的接线两行；`dist`、`image` 的接线由 T7、T8 各加一张收据）；`t3-build`、`t3-buildinfo-settings`、`t3-nerve-version`；`t3-e2e`。
- [ ] **Step 3 契约与文档**：`instance.yaml` 两句；`make gen`；`t3-gen-check`；`TP` 的 K13；README；`t3-parity`、`t3-lint-web`、`t3-lint-go`；`t3-default-list`（末行写进 `L/t3-default-total.txt`）。
- [ ] **Step 4 变异**：`t3-mut-unknown`、`-precedence`、`-check`、`-commit-check`、`-quote`、`-make-expand`、`-check-wiring`、`-k13-commit`（之后 `make build` 还原）。
- [ ] **Step 5**：提交 `feat(M8/P7): 版本只有一个来源——默认只在 Makefile，buildinfo 没注入时报 unknown；VERSION、COMMIT 导出给 shell、只以 shell 变量校验（语义化版本、40 位），引号、反引号与 $( 都拒得住；注入提交（印记为回落）；make build 改为 CGO_ENABLED=0、-trimpath、-s -w；K13 (API) 核 /instance 的版本与提交`。

### T4 帮助菜单的版本与 `package.json` 的版本（spec §2.4）

**Files**（约 18 个）：Modify：`WEB/components/global/version-number.tsx`、`WEB/components/workspace/sidebar/help-section/root.test.tsx`、`web/packages/i18n/src/locales/{en,zh-CN}/common.json`、12 个 `package.json`、`tools/keywords.json`；Create：`WEB/components/global/version-number.test.tsx`。

- [ ] **Step 1 读者**：`git grep -n` 记 `VersionNumber`、`t("version")`、`"version"` 键与渲染真菜单的测试（`top-navigation-root.test.tsx` 是否要模拟，是即加进本 Task 的文件与 spec §2.16，写台账）。
- [ ] **Step 2 RED**：新单测；`t4-red-version`。
- [ ] **Step 3 GREEN**：组件、两份语言文件、`root.test.tsx` 的模拟；12 个 `package.json`；`t4-install`（`git diff --quiet pnpm-lock.yaml`）；关键词 `web-package-json-import`；`t4-web`、`t4-keywords`、`t4-lint-web`、`t4-knip`、`t4-test-web`。
- [ ] **Step 4 变异**：`t4-mut-full-commit`、`-no-unknown`、`-pkg-import`。
- [ ] **Step 5**：提交 `feat(M8/P7): 帮助菜单的版本读 /instance——显示 Nerve v<版本> (<提交前 7 位>)，版本或提交不明时照实；不再导入 package.json，关键词挡它回来；12 个来自 Plane 的 package.json 的 version 改 0.0.0（B5-2）`。

### T5 `nerve healthcheck`（spec §2.5）

**Files**（5 个）：Create：`BS/healthcheck.go`、`BS/healthcheck_test.go`；Modify：`server/cmd/nerve/commands.go`、`server/cmd/nerve/main_test.go`、`SV/archtest/composition_test.go`。

**Interfaces：** Produces：`bootstrap.Healthcheck(ctx, cfg) error`（T8 的 `HEALTHCHECK`、T10 的冒烟用）。

- [ ] **Step 1 RED**：`healthcheck_test.go` 的表与六格、`TestHealthcheckNotReady`；`t5-red-healthcheck`。
- [ ] **Step 2 GREEN**：`healthcheck.go`（`readyCheck` 的期限是参数）、命令、`TestServeUntilCancelled` 加的一次、archtest 一行；`t5-go`、`t5-cmd`（一套容器）、`t5-archtest`、`t5-lint-go`；`t5-shard`（`python3 -I L/shard-of.py <新顶层测试名>`）。
- [ ] **Step 3 变异**：`t5-mut-any-status`、`-follow`、`-proxy`、`-host`、`-timeout`、`-pool`。
- [ ] **Step 4**：提交 `feat(M8/P7): nerve healthcheck——按生效的配置向本机的 /readyz 发一次请求，200 退出 0；不走代理、不跟随重定向、3 秒期限，不建连接池与服务（archtest 的 Healthcheck 一行）`。

### T6 `THIRD_PARTY_NOTICES` 的生成（spec §2.6）

**Files**（6 个）：Create：`tools/notices.mjs`、`tools/notices-read.mjs`、`tools/notices-samples.mjs`、`TN`、`tools/notices-texts/MIT.txt`；Modify：`knip.jsonc`（`entry` 一项与注释）。

**Interfaces：** Produces：`node tools/notices.mjs <程序>=<输出> …`（T7 的 `dist` 调）。

- [ ] **Step 1 样本先行**：`notices-samples.mjs` 的二十五条与判定的纯函数；`t6-self`（`node tools/notices.mjs --self-check`）。
- [ ] **Step 2 读与登记**：Go（`go version -m` 与 `go list -deps` 的包目录）与前端两半、捆绑的；`TN` 照 T2 的普查写（Go 55 + 标准库，嵌套的两处；`allowed` 十一个、各一句理由；回落按 scope，46 个；`bundled`：`rapidoc` 的 `dist/rapidoc-min.js.LICENSE.txt` 与 12 个包、`recharts`、`recharts-scale` 的 UMD、带 `devDependencies` 标记的 `@tailwindcss/typography`；Go 的来处一行写 `<模块路径>@<版本>` 与 `pkg.go.dev` 的地址）；`t6-notices`（对 T2 的两个草稿程序各写一份到 `L/`，数写台账）；`t6-diff-arch`；`t6-no-abs`。
- [ ] **Step 3 变异**：`t6-mut-allow-any`、`-hash`、`-go-missing`、`-go-nested`、`-go-hash`、`-disallowed`、`-fallback`、`-bundled-hash`。
- [ ] **Step 4**：`t6-lint-web`、`t6-knip`；提交 `build(M8/P7): THIRD_PARTY_NOTICES 的生成——Go 一半由 go version -m 的模块清单、编进去的包目录与标准库，网页一半由 pnpm licenses 的生产依赖，捆绑的以它们自带的许可证文件原样附上（RapiDoc 的 12 个包）；许可证照 tools/notices.json 的允许表、文本照登记的哈希，不合即失败；不印绝对路径；只用 Node 的内置模块`。

### T7 `NOTICE` 与 `make dist`（spec §2.7、§2.8）

**Files**（5 个）：Create：`NOTICE`、`tools/pack-release.py`；Modify：`Makefile`（`dist`）、`.gitignore`、`README.md`（“版权”一节）。

**Interfaces：** Produces：`dist/nerve_<v>_linux_<arch>/`、`.tar.gz`、`SHA256SUMS`、`dist/image-files/`（T8、T10、T12 用）。

- [ ] **Step 1**：`NOTICE`（spec §2.7，含 Nerve 自己的一行与源码地址）；README“版权”的指向与 OGL 一段的搬移。
- [ ] **Step 2**：`pack-release.py`、`dist`；`t7-dist`（`make dist VERSION=0.0.0-local.1`）；`t7-tar-list`（`python3` 的 `tarfile` 读成员，照 `L/probes/fix2-tar/members.py`；`tar -tvzf` 只记进台账）、`t7-sums`、`t7-elf`、`t7-go-settings`、`t7-notices`；`t7-make-n`；`t7-check-wiring`（`make -n dist VERSION=v0.1.0` → 2 与 VERSION 那一句）。
- [ ] **Step 3**：`t7-lint-web`；提交 `build(M8/P7): 根目录的 NOTICE（Nerve 与 Plane 的版权与 AGPL、修改说明、品牌素材、常见密码名单的 OGL v3.0）；make dist 出两种架构的静态程序与 tar.gz（LICENSE、NOTICE、THIRD_PARTY_NOTICES，成员属 0:0、权限定）和 SHA256SUMS`。

### T8 镜像（spec §2.9）

**Files**（2 个）：Create：`deploy/Dockerfile`；Modify：`Makefile`（`image`）。

- [ ] **Step 1**：`Dockerfile`（基础镜像的摘要照 `L/t2-pins.txt`）、`image`；`t8-image-arm64`、`t8-image-amd64`。
- [ ] **Step 2**：`t8-inspect`、`t8-files`、`t8-pulls`；`t8-image-bad-arch`（`make image ARCH=386` exit 2）；`t8-check-wiring`（`make -n image ARCH=arm64 VERSION=v0.1.0` → 2 与 VERSION 那一句）。
- [ ] **Step 3**：提交 `build(M8/P7): distroless static nonroot 的镜像——按摘要固定、镜像里不编译，构建上下文是 dist/，只拷本架构的程序与 /licenses 的三份；NERVE_ENV=prod、文件目录属 nonroot、HEALTHCHECK 跑 nerve healthcheck；make image 以默认的构建器各建一种架构并存成档案`。

### T9 示例 compose（spec §2.10）

**Files**（1 个）：Create：`deploy/compose.yaml`（另写台账脚本 `L/compose-run.sh`）。

- [ ] **Step 1**：compose（Postgres 的摘要照 `L/t2-pins.txt`；镜像名 `ghcr.io/open-nerve/nerve:0.1.0`，§15 K）；`t9-config`；`t9-compose-run`（一套容器；先核本机 Compose 的 `up --wait` 遇到退出的 `migrate` 怎样，不行即自己等 `nerve` healthy，写台账）。
- [ ] **Step 2**：提交 `feat(M8/P7): 示例 compose——PostgreSQL 18 按摘要、UTF-8、不对外开端口，migrate 跑一次，nerve 等它成功之后起、只绑本机（地址与端口可配）；密钥以 secrets 只读挂入（chown 65532 并保持 600 的说明），stop_grace_period 45 秒`。

### T10 冒烟（spec §2.11）

**Files**（1 个）：Create：`deploy/smoke.sh`。

- [ ] **Step 1**：脚本（自建网络、读 compose 的摘要行、`python3` 的 `tarfile`、ELF 与密钥）；`t10-smoke-arm64`（一套容器；之前 `wait-containers`）；`t10-sh-n`（`sh -n`）。
- [ ] **Step 2 变异**：`t10-mut-version`（`Makefile` 的 `GO_LDFLAGS` 里版本的 `-X` 写死 `9.9.9`，命令从 `make dist` 起；实证冒烟停在 `nerve version` 一步，re-120 m6）、`t10-mut-notice`、`-owner`、`-sums`、`-root`、`-health`、`-platform`（各自之后重建产物；每条一套容器）。
- [ ] **Step 3**：提交 `test(M8/P7): 发布物的冒烟脚本——包的内容、属主与校验和、静态与架构，程序与镜像各以 Postgres 跑迁移、建账户、/readyz、/instance 的版本与提交、健康检查与按时停；镜像 linux/<arch>、nonroot、prod、/licenses 三份`。

### mid（主控，T10 之后）

- [ ] `sh L/gates.sh mid`、`sh L/extra-release.sh mid`；`python3 -I L/p7a-margin.py` 以本机的增量重算。

### T11 Actions 按 SHA 固定、工作流的守卫与“维护”（spec §2.15）

**Files**（3 个）：Modify：`.github/workflows/ci.yml`（只有 `uses:` 行）、`tools/keywords.json`（六条规则）、`README.md`（“维护”）。

- [ ] **Step 1**：五个 Action 照 `L/t2-pins.txt`；`t11-ci-diff`（spec §2.14 的 `ci-scope` 的那段 Python 对 `git diff`）；六条规则与样本（正则照 spec §2.15 逐字写——两个否定的前瞻之前的 `(?!\s)` 不能掉，不然规则自己的 miss 样本先红，re-120 m1；`L/probes/fix2-keywords/rules.mjs` 是它们对各种写法的预期）；`t11-keywords`、`t11-lint-web`。
- [ ] **Step 2**：README“维护”四样；`t11-doc-links`。
- [ ] **Step 3**：`t11-mut-pin`、`-allowed`、`-env`、`-write`、`-publish`、`-inline`；提交 `ci(M8/P7): 每个 Action 按提交 SHA 固定、行尾写版本（M0 K1），ci.yml 别的不动；关键词守住：uses 只许按 SHA 的 actions/…，release.yml 之外只许一张短名单、不许本仓库的 ./ 调用；release.yml 之外的工作流没有 environment、写权限与登录推送发布（流式与带引号的写法也算），run 里只许白名单里的 ${{ }}；README 加“维护”：Actions、golangci-lint、基础镜像的摘要与第三方登记怎样更新`。

### T12 `release-build.yml`（spec §2.12）

**Files**（1 个）：Create：`RB`。台账脚本 `L/rb-expected.py`（读 `RB` 的 `paths`，对两个 SHA 的两点差判这次推送有没有检查运行）起草已写好、在草稿仓库里试过，T12 对真的 `RB` 核它。

- [ ] **Step 1**：工作流（三种触发、并发组、`check` 矩阵与 `build`/`smoke` 的被调用路、`cache: false`、`persist-credentials: false`、值经 `env:`）；`t12-keywords`（六条规则过）；`t12-rl-triggers`（`ruby .superpowers/sdd/M8-P7a-release/rl-triggers.rb`：只答“release.yml is missing”与它带出的几条，没有一条点名 `RB`）；`t12-yaml`（`ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/release-build.yml`）；`t12-local-steps`（`check` 一步的命令在本机照序跑，三步都经环境给同一个版本与提交，像工作流那样：`sh -c 'export VERSION=0.0.0-check.0 COMMIT=$(git rev-parse HEAD); make dist && make image ARCH=arm64 && sh deploy/smoke.sh dist arm64 "$VERSION" "$COMMIT"'`，re-120 m11）；`t12-rb-expected`（`python3 -I L/rb-expected.py 12fae1b164ea1166ac4f295324b9e5c40ab109f3 HEAD --expect yes`；`HEAD HEAD --expect no`（空的差）；T1 的两个提交 `--expect no`（提交里还没有 `RB`，脚本答 no、exit 0，re-120 m2））。
- [ ] **Step 2**：提交 `ci(M8/P7): release-build 工作流——推送（改到发布相关的文件或依赖时）与手动时，每种架构在自己的原生 runner 上构建并冒烟，不上传任何东西（上传的作业只在 upload 为真时跑，upload 默认 false）；被 release.yml 调用时一次构建、上传、在两种 runner 上冒烟上传的那一份；只读权限，不引用任何 Environment`。

### 分支 CI 1（主控，T12 之后，re-119 o9）

- [ ] 推送准确的 HEAD（`git rev-parse`；这是分支的第一次推送，`rb-expected.py 12fae1b1… <HEAD>` 必为 yes），`sh L/wait-run.sh codex/m8-p7a <全 SHA>`、`sh L/wait-run.sh codex/m8-p7a <全 SHA> release-build.yml`；`ci1-fetch`、`ci1-rb-fetch`（`bash L/ci-fetch.sh ci1 <run>`、`ci1-rb <run>`）。核：`ci.yml` 七个作业全绿、e2e 640 条、K13 (API) 落哪一片、e2e 两片 Build 一步的秒数（对 P6 的 32–49 秒，即 R6 的实测）；检查运行两个 `check` 绿、runner 的标签与架构、ELF 一行、`/instance` 的版本与提交、**制品数 0**（`wait-run.sh` 印的那一行，re-120 重要 2）。`SR` §5 记这两行；`p7a-margin.py` 以实测重算；红了先查根因；任一作业越过期限的八成先报告。

### T13 `release.yml` 与闸（spec §2.13）

**Files**（4 个）：Create：`RL`、`tools/release-gate.mjs`；Modify：`Makefile`（`lint-web` 一行与说明）、`knip.jsonc`（注释半句；`entry` 不加 `tools/release-gate.mjs`——knip 的 GitHub Actions 插件从 `RL` 认出它，列了反报多余，T13 Ruling）。台账脚本 `L/rl-triggers.rb` 起草已写好（两个工作流的结构，spec §2.13 末），T13 对真的两个文件核它。

- [ ] **Step 1 闸**：样本先行；`t13-gate-self`；`t13-mut-gate-404`、`-empty`、`-any-rule`、`-network`。
- [ ] **Step 2 工作流**：`RL`（`version` 的两条核、`gate` 在 `build` 之前、`build` 以 `upload: true` 与 35 天、`gate` 带 setup-node、`publish` 与 `rehearse` 分开、三个标签、`persist-credentials: false`）；`t13-yaml`、`t13-keywords`（`RL` 自己只受 `pinned-actions` 与 `workflow-untrusted-inline` 管）、`t13-lint-web`（含闸的自检）、`t13-knip`；`t13-rl-triggers`（`ruby .superpowers/sdd/M8-P7a-release/rl-triggers.rb`，快核 `rl-triggers` 的同一条命令；起草以 `L/probes/fix2-wf` 的草稿试过它与 31 个改动）；八条变异 `t13-mut-rl-branch`、`-rb-upload`、`-rl-rehearse-perm`、`-rb-flow-write`、`-rb-build-if`、`-rb-check-upload`、`-rl-gate-order`、`-persist`（spec §2.13 末；命令同上，期望 exit 1、点名那个文件与那一条）。
- [ ] **Step 3 数与范围**：`t13-default-list`（与 `L/t3-default-total.txt` 相同）；`t13-margin`（过八成即停、报告）；之后 `L/t13-e2e-files.txt`、`t13-tools-files.txt`、`t13-server-files.txt`、`t13-web-files.txt`、`t13-root-files.txt`（`git diff --name-status 12fae1b164ea1166ac4f295324b9e5c40ab109f3..HEAD -- <区> | sort`）与 `t13-makefile-lines.txt`、`t13-knip-lines.txt`、`t13-keywords-lines.txt`（`-U0` 的 +/- 行）写进台账，主控核。
- [ ] **Step 4**：提交 `ci(M8/P7): release 工作流——标签 v*.*.*（要在 main 上）与手动的预演（base 必填）先过一道只读的闸（Environment release 有必须的审批人，不然什么也不构建、不上传），再调 release-build 走发布的全路；发布作业建发布、推 GHCR 的三个标签与来源证明，预演另成一个只有 contents: write 的作业、只建草稿；本段不运行它`。

### T13 之后的推送（主控）

- [ ] T13 改了 `release.yml`，照 `rb-expected.py` 这次推送有检查运行：推送、两种等待与取日志（`ci1b-…`、`ci1b-rb-…`），核法同分支 CI 1（制品数 0）；另核同一个提交上只有 `CI` 与 `release-build` 两个运行、**没有 `release.yml` 的**（树里第一次有它：既证它没跑，也证 GitHub 读得进它，re-119 o11、re-120 m8），`SR` §5 记在这一行。

### T14 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（约 8 个）：Modify：`D`、`SR`、`TP`（K14 的 `why`）、`docs/v0/M8-open-release/handoffs/M0-P6-release-notes.md`、`handoffs/M1-P5-brand.md`、`docs/v0/frontend-changes.md`；spec 与本 plan（照台账改实，主控的派单点名）。实施：主控的裁定另派两处注释——`server/internal/modules/instance/domain/info.go:14`（T3 之后 ①）与 `tools/pack-release.py` 的文件头（T7 之后 ①、T10 之后 ②），共 10 个文件；`tools/pack-release.py` 在 `RB` 的 `paths` 里，这个提交推上去会起检查运行。

- [ ] **Step 1 余量**：`t14-margin`（以分支 CI 1 与本机的实测），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.17 的各处（含 `D:313`、`:341` 引 README 的行号照实）；`SR` §1–§8（§5 写检查运行与哪次推送没有；§7 照 spec §5）；`t14-parity`、`t14-design-lines`（`sh -c 'wc -l < docs/v0/M8-open-release/M8-design.md | tr -d " " > .superpowers/sdd/M8-P7a-release/t14-design-lines.txt'`）。
- [ ] **Step 3 检查与提交**：`t14-doc-links`、`t14-keywords`、`t14-tables`、`t14-lint-web`；提交 `docs(M8/P7): P7a 的阶段记录；设计照实；两份交接的处理结果（P6-1、P6-2、B5-2）；前端改动清单的帮助菜单一行；K14 的登记照实`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁、`m8-pages` 三个引擎、`extra-release.sh`）；`bash L/cp1-quick.sh cp1`（十六张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账。
- [ ] **Step 5 分支 CI 2**：先 `rb-expected.py <推送之前的 origin/codex/m8-p7a> <HEAD>` 记台账；推送准确的 HEAD，`wait-run.sh`（`ci.yml`；检查运行只在 yes 时等），`L/ci-fetch.sh ci2 <run>`；与 `cp1-…` 的数相符；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `D` §8.1、§8.2、§8.6、§8.7、§15 K 与负责人 2026-12-12 的安排核：没有任何对外的发布动作与上传、验证的运行里没有 Environment、闸（在构建之前）与写权限的位置、`rehearse` 只有 `contents: write`、`ci.yml` 只换了 `uses:`、`TN` 的允许表与登记（逐个 Go 模块的许可证类型对文本、捆绑的哈希）、镜像与 compose 的写法对 `D:312-313`；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了哪一块，`cp1-quick.sh` 的范围列表与写死的期望值照改（新的 `fx-…` 列表、主控 Ruling）。修复轮的推送照 `rb-expected.py` 定等不等检查运行。
3. 终检：`final.sh fin`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T14 Step 5）；最终候选相对上一次绿的检查运行若改了 `server/`、`web/`、`api/`，`SR` §9 写“合并前未在 GitHub 上复验，以 main 的那次为准”；`git merge --no-ff codex/m8-p7a`（主目录在 main），推送后 `git ls-remote` 核；main CI 与 **main 上的检查运行**（合并的推送差含全部改动，必起；`sh L/wait-run.sh main <全 SHA> release-build.yml`）照实核，各作业按映像、制品数 0 记进 `SR` §9。**P7a 的完成标记是 main 上的这一次检查运行绿**；红了修在新分支、再合并——再合并的推送先跑 `rb-expected.py`，答 no 时（修的不在 `paths` 里）由主控在 main 的那个提交上 `gh workflow run release-build.yml --ref main` 手动触发一次（不上传；负责人在权限提示里放行），以它为完成标记（spec §2.12，re-120 m5）；连续两次不绿报负责人。任何一步都不运行 `RL`。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；`SR` §9 合并之后的几项与设计 §14 的 P7a 一行由下一段（P7b）的 T1 回填。

**超限时的拆法**：现在 14 个 Task（文件数：T1 9、T2 0、T3 约 11、T4 约 18、T5 5、T6 6、T7 5、T8 2、T9 1、T10 1、T11 3、T12 1、T13 4、T14 约 8，都在 50 个的停线之内）。检查运行或冒烟暴露要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec §7 末的“P7a1（T1–T10）、P7a2（T11–T14）”拆。
