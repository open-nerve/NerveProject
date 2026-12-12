# M8 / P7a：版本、构建与发布工作流

> 状态：起草（2026-12-12），待预检。基线 main `12fae1b1`（`12fae1b164ea1166ac4f295324b9e5c40ab109f3`，P6 的合并，父 `8439bdcf`、`f69677e9`），main CI 48931050239 attempt 1 七个作业全绿（server 688 / 690 / 632 秒，bootstrap 319.571 / 637.292 / 585.655；web 649 / 606；e2e 1147 / 905，都在映像 20261129.29.1）。设计见 [M8 设计](../M8-design.md) §2 的 K13（`:44`，版本一半）与 K14（`:45`）、§8.1（`:301-308`）、§8.2（`:310-315`）、§8.6 的第三方声明（`:340`）与 `NOTICE`（`:341`）、§8.7（`:345-356`）、§9 的余量（`:362-378`）、§12 的 P7a 一行（`:459`）、§13 的发布两格（`:497-498`）、§14（`:526`）、§15 B（`:577-583`）。交来的：M0-P6 的 P6-1、P6-2（[交接](../handoffs/M0-P6-release-notes.md) 的“版本号的来源”“`VERSION` 的校验和引用”两节），M1-P5 的 B5-2（[交接](../handoffs/M1-P5-brand.md) 的“版本号”一节），M0 对抗评审的 K1（`docs/v0/M0-foundation/reviews/M0-codex-adversarial-review.md:403`，`:498` 的 M8 一格在收尾勾），P6 交来的 T1（`A/progress.md` 末尾的“交 P7a T1”与 `A/review-limited.md`）。**负责人 2026-12-12 的安排**约束本段（§1 末段，`D:459`、§15 B4 已照改）。设计的内联修订见 §3 R1（`D` 772 → 772 行）。起草的核对记在台账 `PR`，收据以 `draft-` 开头。

缩写：`D` = M8 设计；`E` = `e2e`；`ES` = `e2e/stories`；`EA` = `e2e/fixtures/assert`；`SV` = `server/internal`；`BS` = `SV/bootstrap`；`WEB` = `web/apps/web/core`；`L` = 本段台账 `.superpowers/sdd/M8-P7a-release/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P7a-release-review.md`（T1 建）；`SR6` = P6 阶段记录；`A` = P6 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-20261212/payload/worktree/.superpowers/sdd/M8-P6-parity/`；`TP` = `tools/parity.json`；`TN` = `tools/notices.json`（本段新建的许可证登记）；`RB` = `.github/workflows/release-build.yml`；`RL` = `.github/workflows/release.yml`；“检查运行”= `RB` 在 GitHub 上的一次运行（构建与两种架构的冒烟，不发布任何东西）。

## 1. 目标与边界

P7a 是 M8 的第十二个实现段（`D:459`）。它把发布要的东西做成并在本机与 GitHub 上验证，**但不发布任何东西**：版本只有一个来源、提交注入、静态构建；两种架构的程序、`tar.gz`（`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES`）与 `SHA256SUMS`；distroless 镜像与 `nerve healthcheck`；示例 compose；两个工作流（`RB` 构建与冒烟，`RL` 在它之后经只读的闸与 Environment `release` 的批准发布）；Actions 按 SHA 固定。另做 P6 交来的 T1。

| 设计的条目与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P6 交来，必做）回填与限定复核的余项 | `SR6` §9.3–9.5、P6 spec 与 plan 完成、`D:525`；R1 改 `parity-read.mjs` 的“有标题的声明”、R3 补 `JUDGED`、R2/R4/N1–N3 照写；phase `M8/P7`；`SR` 骨架 | §2.1 / T1 | 数以 `A` 的原件重核；R1 的四种写法与 R3 的 18 处关掉各红；`doc-links`、`keywords`、`parity` |
| 基线 | 默认套件 639、冷缓存的构建、第三方的普查、摘要与 Actions 的提交、余量的底 | §2.2 / T2 | 台账；检查点 0 |
| P6-1、P6-2（版本来源、引号与校验），§8.1 | 默认值只在 `Makefile`，`buildinfo` 没注入时报 `unknown`；`VERSION` 按语义化版本、`COMMIT` 按 40 位校验，都加引号；`-X …commit`；`CGO_ENABLED=0 -trimpath -s -w`；K13 (API) | §2.3 / T3 | RED/GREEN、变异；`go version -m` |
| B5-2、§7 的“版本（P7a）” | 帮助菜单读 `/instance` 的版本与提交；12 个来自 Plane 的 `package.json` 的 `version` 改 `0.0.0`；关键词挡网页再导入 `package.json` | §2.4 / T4 | 单测、变异 |
| §8.2、§6.4 的 `nerve healthcheck` | `bootstrap.Healthcheck` 按生效的配置向本机 `/readyz` 发一次请求；archtest 加一行 | §2.5 / T5 | RED/GREEN、变异 |
| §8.6 第三方声明 | `tools/notices.mjs` 生成 `THIRD_PARTY_NOTICES`（Go 一半由 `go version -m`，前端一半由 pnpm 自带的 `licenses list`），许可证不在 `TN` 的允许表里、登记缺或文本变了即失败 | §2.6 / T6 | 样本自检、变异、普查对照 |
| §8.6 `NOTICE`（由 P7c 移来，R4）与 §8.1 的发布物 | 根目录 `NOTICE`；`make dist`：两种架构的 `tar.gz` 与 `SHA256SUMS` | §2.7、§2.8 / T7 | 包的内容、校验和、静态 ELF |
| §8.2 镜像 | `deploy/Dockerfile`（distroless static nonroot 按摘要、不编译、`/licenses`、`ENV`、`HEALTHCHECK`）与 `make image` | §2.9 / T8 | 本机 arm64 跑、amd64 只建；`inspect` |
| K14 的冒烟 | `deploy/smoke.sh`：包、校验和、静态、程序与镜像各跑迁移、建账户、`/readyz`、`/instance`、健康检查 | §2.10 / T9 | 本机 arm64；变异 |
| §8.2 示例 compose | `deploy/compose.yaml`（PG18 按摘要、`migrate` 一次、`nerve`、密钥只读、`stop_grace_period: 45s`） | §2.11 / T10 | 本机从空库到登录、建工作区 |
| M0 K1 | `ci.yml` 与两个新工作流的每个 `uses:` 按 SHA、行尾注释版本；关键词 `pinned-actions`；README“维护” | §2.15 / T11 | 关键词的样本与变异；`ci-scope` |
| §8.7 作业 1–2 | `RB`：构建（只读）与两种架构各在原生的 runner 上冒烟 | §2.12 / T12 | GitHub 上的检查运行（R2） |
| §8.7 作业 4、预演与 Environment 的闸 | `RL`：标签与手动的预演 → `RB` → 只读的闸 → `environment: release` 的发布；本段不运行它 | §2.13 / T13 | 闸的样本自检与变异 |
| 文档、检查点 1 | `SR` §1–§8、`D` 照实、交接的处理结果 | §2.17 / T14 | 检查点 1 与分支 CI 2 |

**负责人 2026-12-12 的安排**（主控转述，本段照做，`D:459`、§15 B4 已写入）：GitHub 上的 Environment `release` 不急着建；这一版全部跑完之后负责人亲自仔细冒烟，另有后续迭代的计划。所以 P7a 照设计写 `RL` 与 Environment 的批准闸（写在工作流里），**不请负责人建 Environment**；要 Environment 才能走的一步（P8 的草稿预演、收尾的打标签与发布）等负责人冒烟与放行之后；本段**不打标签、不建 GitHub 发布（含草稿）、不推镜像到 GHCR、不做来源证明、不改仓库设置**，只验证不需要 Environment 的部分。

**P7a 之后 main 的样子**：`make build` 以 `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X '…version=<VERSION>' -X '…commit=<COMMIT>'"` 编出 `bin/nerve`，`VERSION`（默认 `0.1.0-dev`，只此一处）按语义化版本、`COMMIT`（默认 `git rev-parse HEAD`）按空或 40 位小写十六进制校验，不合即停；`go run` 的程序报 `version` 为 `unknown`。`make dist` 出 `dist/nerve_<v>_linux_{amd64,arm64}.tar.gz` 与 `dist/SHA256SUMS`，`make image ARCH=<arch>` 出本架构的镜像与它的 `docker save` 档案。`nerve healthcheck` 在本机就绪时退出 0。帮助菜单显示 “Nerve v0.1.0 (abc1234)”。`RB` 在（Q1 选定时）改了发布相关文件的推送上、或手动、或被 `RL` 调用时构建并在 `ubuntu-24.04` 与 `ubuntu-24.04-arm` 上冒烟；`RL` 在 `v*.*.*` 标签或手动预演时经闸与批准发布。`ci.yml` 只有 `uses:` 一种行变了。`tools/keywords.json` 的 phase 是 `M8/P7`。默认套件 639 → 640 条（K13 (API)）、220 → 221 个文件。

**P7a 不做**：任何对外的发布动作（上段）；建或请人建 Environment；内存实测与 `D` §8.7 的作业 3（P7c，§3 R1）；README 的“部署”三段、备份与发布说明（P7b）；`instance.source_url` 与帮助菜单的“源代码”（P7c）；`package.json` 的 `license` 字段（M1-3，P7c）与 propel 的源码（P7c）；`ci.yml` 的预算、期限与作业结构（只改 `uses:` 的写法，`D:354`）；新的依赖与第三方工具（§3 R5：用到的都是 Go、pnpm、Docker、`gh` 自带的，Actions 只用 GitHub 官方的、都是设计已许的）；迁移。

## 2. 交付合同

### 2.1 P6 的回填、限定复核的余项、phase 与本段阶段记录的骨架（T1）

原件：`A/progress.md`（末尾 “限定复核” 到 “交 P7a T1” 的各行）、`A/review-limited.md`（0/0/4 Minor/3 Nit）、`A/fin-*`、`finb-*` 的收据、`A/ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`、归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个作业日志读）；与本节不符以原件为准、写台账。起草核过的：最终分支 CI 48927982588 @ `f69677e9` 七个作业 attempt 1 全绿；main CI 48931050239 @ `12fae1b1`：server (0) 688 秒（bootstrap 319.571）、(1) 690（637.292）、(2) 632（585.655），web (1) 649、(2) 606，e2e (1) 1147（327 passed）、(2) 905（317 passed），都在映像 20261129.29.1。

1. **`SR6`**：状态行与 `:3` 改“已完成（2026-12-12）”；§9 的引言加 9.3–9.5；新写 **§9.3 限定复核**（fable，只读，`88b4224f..f69677e9`，13 个提交、21 个文件、+988 −471；修复照实、可以合并；0 Critical、0 Important、4 Minor（R1–R4）、3 Nit（N1–N3），原文 `A/review-limited.md`；主控：限定复核之后不再提交，余项交 P7a 的 T1）、**§9.4 终检与最终分支 CI**（`final.sh fin` @ `f69677e9` 全 exit 0；`extra-pages.sh fin 88b4224f` 三组各两次 exit 0；`cp1-quick.sh fin` 十一张 exit 0、`fin-parity` exit 1 是主控脚本的规则错——规则里写死的 F4 的函数名仍是 `storage:assetRows`，修复轮 I5 照裁定改成了 `expectBoundToComment`，工具本身 exit 0；主控的 Ruling 改规则的期望，`finb-*` 十二张都 exit 0；最终分支 CI 48927982588 七个作业 attempt 1 全绿）、**§9.5 合并、main CI 与归档**（`12fae1b1`，父 `8439bdcf`、`f69677e9`，推送、`ls-remote` 核过；main CI 48931050239 全绿，各作业照上面的数与映像；归档 `M8-P6-integration-20261212`，主控记 2684 个文件，`archive.py verify` 由 T1 重跑）。**R2**：§9.2 的 M7 列表补 F9 (API) `:83`、F9 (page) `:106`、`:107`、`:145`、`:172` 与 G14 (page) `:69-72`（变异之下没有红或到不了），“发出的一组”改“发出的附件”，偏离 ④ 改为“调用即断言；只提一句名字的仍过得了工具（R7 写明的代价）”。**R4**：§9.2 记一句四个边界（没有前导竖线的表行、目录与设计名不合、§2 另一节不带“用户故事”、`before` 的一项写成列表）——不修。**N3**：M3 的记录加本轮的两种误报红（任何对象上的 `.skip(`、`.fixme(`；§2 里不是故事的表）。
2. **P6 spec**：§4 的 A1–A9 逐个勾上、各带出处；抬头写“已完成”；**N1**：`:147` 的 `E/fixtures/content-files-page.ts:112` 改 `:114`，`:141`、`:199` 的 `f9-comment-assets.spec.ts:14`、`f9-comment-files-page.spec.ts:14` 改 `:16`（T1 以 `git grep -n` 重核，不符以实际为准）。**P6 plan**：抬头写“已完成”。
3. **完成的标记**：`D:525`（§14 的 P6 一行）改“已完成（2026-12-12）”：合并 `12fae1b1`、main CI 48931050239；12 个 Task、修复轮 A 与 B、限定复核交来的由 P7a 的 T1 做。行内改，`wc -l D` 不变。
4. **R1（工具）**：`tools/parity-read.mjs:144` 的 `tokens[k + 2]?.kind === "str"` 只看首个记号，以字面量开头的条件被当成标题。改为：首个参数恰是一个字面量（字符串或模板，替换段不论）、且其后有第二个参数，才算有标题的声明；`:128` 的名字加 `fail`（体内的 `test.fail()` 同类：它让测试只在失败时过）。`tools/parity-samples.mjs` 的 `SAMPLES` 加五段：`test.skip("chromium" === info.project.name, "parked")`、`` test.fixme(`${info.project.name}` === "chromium", "parked") ``、`test.skip("CI" in process.env, "parked")`、`test.fixme("parked: flaky")`、体内的 `test.fail()` → 都是 “a .skip or .fixme the tool does not know”（消息里加 `.fail`）；反例两段：`test.skip("not a story", async () => {})` 照许、`test.skip("X9 (page): …", …)` 仍只报标题的那一句。今天的树照绿、汇总三行与 `A/` 的 `fxb-final-lint-web` 逐字节相同（`git grep -n 'test\.fail('` 先核 `E` 里没有）。
5. **R3（工具，本 spec 定为补样本）**：`JUDGED` 加样本，直到复核者在 `A/probes/rereview-lim/probes-r2.out` 关掉的 18 处检查（规则 4 的五条；`fits` 的 `ui` 与 `command`/`task` 两处；过期的理由；理由不在分母；`lacks` 不符；对没有两版；两版在同一个文件；规则 7 的五条——一节里两次、不认得的键、空的 `why`/`source`、`lacks` 的形状、类或 `until` 二者有一；版本只在 `e2e/stories`）各自单独关掉时 `judges its samples wrongly`；估 8–12 个样本（一个样本可钉几处），`parity-samples.mjs` 219 → 不过 330 行。证法照复核者的沙盒：T1 写台账脚本 `L/t1-r3-probe.mjs`（拷工具到草稿目录、逐处关、跑），18 处都红（`t1-r3-probe`），今天的树照绿。
6. **N2**：`knip.jsonc:9` 的注释改列四个被导入的模块（`parity-read.mjs`、`parity-lex.mjs`、`parity-samples.mjs`、`phase.mjs`）。
7. **phase**：`tools/keywords.json:2` 的 `"M8/P6"` 改 `"M8/P7"`（`D:444`）；`TP` 的 `until: "M8/P8"` 在 `M8/P7` 之下不到期（`node tools/parity.mjs` 照绿）。
8. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P6 交来的、4.2 基线、4.3 版本与构建、4.4 帮助菜单、4.5 健康检查、4.6 第三方声明、4.7 发布物与镜像、4.8 冒烟与 compose、4.9 工作流与固定、4.10 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI（含检查运行）、§6 余量、§7 交给 P7b、P7c、P8 与收尾、§8 文档、§9 审查与集成。
- 两个提交：文档（1–3、7、8 与 R2、R4、N1、N3）；工具（4–6）。

### 2.2 基线（T2，只出台账；检查点 0 在其后）

- **名单**：`t2-default-list`（“Total: 639 tests in 220 files”）；`t2-tools`（`make tools BIN_DIR=$PWD/L/bin`）；`t2-docker`（`docker version`、`docker buildx version`：本机 29.10.1 linux/arm64，containerd 的快照器，起草核过；不起停 Docker Desktop）。
- **构建的底**：`t2-go-build-warm`、`t2-go-build-cold`（今天的 `make build` 的 Go 一步与同一步改成 `CGO_ENABLED=0 -trimpath -ldflags '-s -w'`、空 `GOCACHE` 的秒数；起草：冷 6.0 秒、18 核，`draft-go-build-cold`）——R6 的 CI 增量的本机依据。
- **第三方的普查**（`TN` 的底，§2.6）：`t2-go-modules`（`go version -m` 两种架构的程序各列多少个 `dep`、有无 `=>`；起草：amd64 55 个、没有替换，许可证粗分 MIT 22、Apache-2.0 17、BSD-3-Clause 11、MPL-2.0 5，每个模块目录都有许可证文件，Apache 的三个另带 `NOTICE`）；`t2-web-licenses`（`pnpm licenses list --prod --json --filter "web..."`：起草 369 个名字、377 个版本；`--filter web` 只列直接依赖，不够）；`t2-web-nofile`（没有许可证文件的包，起草 47 个：`@tiptap/*` 33、`@radix-ui/*` 6，另 8 个各一）；`t2-bundled`（`make build-web` 之后列 `web/apps/web/build/client` 里的法律注释 `/*! … */`、`@license`，对照普查找打包进去而 pnpm 看不见的，已知 RapiDoc 15.0.0 自带 Lit，P3b）。
- **固定的底**：`t2-digests`（`docker buildx imagetools inspect` 读 `gcr.io/distroless/static-debian<N>:nonroot` 与 `postgres:18.<x>` 的多架构索引摘要：`<N>` 取 distroless 当时发布的最新 Debian，`<x>` 取当时最新的 18.x，与 e2e 的 `postgres:18.6` 不必同；请求不带项目的信息）；`t2-action-shas`（`git ls-remote --tags https://github.com/actions/<名>` 取 `checkout`、`setup-go`、`setup-node`、`cache`、`upload-artifact` 同一大版本里最新的发布与 `download-artifact`、`attest-build-provenance` 最新大版本的发布，记 `^{}` 剥开之后的提交）。
- **门禁的前**：`t2-lint-web`、`t2-test-web`（本机秒数，T4、T11、T13 之后比）；`t2-margin-dry`（`python3 -I L/p7a-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 `draft-margin-dry` 相同）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`。

### 2.3 版本的来源与构建（T3；P6-1、P6-2，`D` §8.1）

1. **`Makefile`**：`VERSION ?= 0.1.0-dev` 是唯一的默认（注释改：`buildinfo` 没有默认，没注入时报 `unknown`）；新 `COMMIT ?= $(shell git rev-parse HEAD 2>/dev/null)`。新目标 `check-version`（`build` 与 `dist`、`image` 的前置）以 bash 的 `[[ =~ ]]` 校验（GNU Make 3.81 可用，`test-web-shard` 的先例）：`VERSION` 照 SemVer 2.0.0 的 ERE `^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(\.(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$`；`COMMIT` 为空或 `^[0-9a-f]{40}$`；不合即打印那个值、exit 2。`GO_LDFLAGS` 为 `-s -w -X '…buildinfo.version=$(VERSION)' -X '…buildinfo.commit=$(COMMIT)'`（单引号在 `-ldflags "…"` 里），新 `GO_BUILD := CGO_ENABLED=0 go build -trimpath -ldflags "$(GO_LDFLAGS)"`，`build` 用它；`e2e` 的环境变量写成 `NERVE_VERSION='$(VERSION)' NERVE_COMMIT='$(COMMIT)'`。CI 的 `VERSION: 0.0.0-ci.<运行编号>`（`ci.yml:133`）照旧合格，S3 的注入检测不变（P6-1 的第三条）。
2. **`SV/platform/buildinfo/buildinfo.go`**：`var version, commit string`（没有默认；文档注释写两条 `-X`）；`Get` 的 `Version` 为 `version`，空即 `unknown`；`Commit` 为注入的 `commit`，空即 VCS 印记的 `vcs.revision`，再空即 `unknown`；`CommitTime`、`Modified` 照旧只取印记。`fromSettings(version, commit, settings)`。
3. **契约**：`api/modules/instance.yaml` 的 `InstanceInfo.version` 说明加“`unknown` when the build was given none (a `go run`)”，`commit` 说明改为“the revision the build was given, else the VCS stamp; `unknown` when it has neither”；`make gen` 的产物（`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`web/packages/api-client/src/schema.gen.ts`、`SV/modules/instance/adapter/http/gen/server.gen.go` 的注释）一并提交。形状不变。
4. **K13 (API)**：新 `ES/release/k13-instance-build.spec.ts`，`K13 (API): GET /api/v0/instance, signed out, reports the version and the commit make build was given`——经类型化的客户端，`version` 等于 `NERVE_VERSION`、`commit` 等于 `NERVE_COMMIT`（两者都先 `toBeTruthy`，消息写明由 `make e2e` 给）。S3 不改（它只核 40 位）。`TP` 的 K13 条目 `lacks` 改 `["page"]`，`why` 改为“P7a 加了接口版（版本与提交，`ES/release/k13-instance-build.spec.ts`）；P7c 加源码地址与帮助菜单的页面版，之后删这一条、进 `pairs` 或照 R10 归类”，仍 `until: "M8/P8"`。默认套件 640 / 221（`L/t3-default-total.txt`）。
5. **README**：`:110` 的“版本号”一条写 `VERSION`、`COMMIT` 与校验；`:115-118` 直接跑 Playwright 的命令加 `NERVE_COMMIT=$(git rev-parse HEAD)`。
- **RED**（先写测试）：`TestGet…` 在 `go test`（没有 `-X`）下 `Version` 为 `unknown`（今天 `0.1.0-dev`）；`fromSettings` 的表加四行（版本空 → `unknown`；注入的提交胜过印记；注入为空取印记；两者都无 → `unknown`）；K13 (API) 在今天的 `make e2e` 下因没有 `NERVE_COMMIT` 失败。**GREEN** 之后：`t3-version-table`（台账脚本 `L/t3-version-table.sh`：`make check-version` 对合格的 `0.1.0`、`0.1.0-dev`、`0.0.0-ci.123`、`0.1.0-rc.45`、`1.0.0+build.7` exit 0，对 `0.1.0 x`、`v0.1.0`、`0.1`、`01.2.3`、`0.1.0-01`、`0.1.0;rm`、空串 exit 2；`COMMIT=abc`、大写的 40 位 exit 2）；`t3-buildinfo-settings`（`go version -m bin/nerve` 里 `CGO_ENABLED=0`、`-trimpath=true`、`-ldflags` 带两条 `-X`）。
- **变异**：`t3-mut-unknown`（`Get` 不回落 `unknown`）→ 新的 `Get` 一格；`t3-mut-precedence`（印记胜过注入）→ `fromSettings` 的“注入胜过印记”一行；`t3-mut-check`（`VERSION` 的 ERE 换成 `^.*$`）→ `t3-version-table` 的七个坏值；`t3-mut-k13-commit`（`Makefile` 的 `-X '…commit=$(COMMIT)'` 换成 40 个 `0`）→ K13 (API) 的 `commit` 一句，S3 照过（它只核形状）。

### 2.4 帮助菜单的版本与 `package.json` 的版本（T4；B5-2，`D` §7 `:296`、§8.1 `:308`）

1. **`WEB/components/global/version-number.tsx`**：不再导入 `package.json`；`observer`，读 `useInstance().config`（`InstanceWrapper` 之下已载入，没有时不渲染）。文字：版本与提交都知道时 “Nerve v0.1.0 (abc1234)”（提交取前 7 位），提交 `unknown` 时 “Nerve v0.1.0”，版本 `unknown` 时 “Nerve (version unknown)”；键 `build_version`、`build_version_commit`、`build_version_unknown` 中英文同一提交加（中文 “Nerve v{version}”“Nerve v{version}（{commit}）”“Nerve（版本未知）”；插值的写法照 `@nerve/i18n` 的现有用法）；旧键 `version` 若再无读者即删（`git grep` 核）。不加链接（P7c 加“源代码”）。帮助菜单的结构不改（M3-17 不在 M8）。
2. **单测**：新 `version-number.test.tsx`（模拟 `@/hooks/store/use-instance`）：三种文字 × 中英文 + 没有 `config` 时为空。`help-section/root.test.tsx` 今天不经 `StoreProvider` 渲染菜单，`VersionNumber` 改读 store 之后会抛：加一行 `vi.mock("@/hooks/store/use-instance", …)`（给一份 `config`），已有的断言不改（§2.16）。T4 Step 1 另核 `navigation/top-navigation-root.test.tsx` 是否渲染真的菜单，是即同法。
3. **12 个 `package.json`**（`web/apps/web` 与 `web/packages/` 的 constants、editor、hooks、i18n、propel、shared-state、tailwind-config、types、typescript-config、ui、utils）的 `"version": "1.4.2"` 改 `"0.0.0"`（私有、从不发布，网页不再读它；`license` 字段是 P7c 的 M1-3，不动）。锁文件里没有工作区包的版本（起草：`pnpm-lock.yaml` 的 `1.4.2` 只是 `valibot` 等），`t4-install`（`pnpm install --frozen-lockfile`）证锁文件不变。
4. **关键词** `web-package-json-import`（`tools/keywords.json`）：`files` `^web/apps/web/(?:app|core)/.*\.[jt]sx?$`；`content` 挡 `from "…package.json"` 与 `import("…package.json")`；样本 hit 三条（`import packageJson from "package.json";`、`import { version } from "../../package.json";`、`await import("package.json")`），miss 两条（`from "package-json-utils"`、注释里的 `package.json`），`files` 的 hit/miss 各一。
- **RED**：新单测（今天显示 `Version: v1.4.2`）。**变异**：`t4-mut-full-commit`（提交不截）→ 带提交的两格；`t4-mut-no-unknown`（版本 `unknown` 也走 “Nerve v…”）→ 那两格；`t4-mut-pkg-import`（`version-number.tsx` 加回 `import packageJson from "package.json";`）→ `node tools/keywords.mjs` 报 `web-package-json-import`。

### 2.5 `nerve healthcheck`（T5；`D` §8.2、§6.4 `:288`）

1. **`BS/healthcheck.go`**（新）：`Healthcheck(ctx context.Context, cfg config.Config) error`。地址取 `cfg.Server.Addr`：主机空或 `0.0.0.0` → `127.0.0.1`，`::` → `::1`，别的照用；向 `http://<主机:端口>/readyz` 发一次 GET：`http.Client{Timeout: 3 * time.Second}`，`Transport` 不读代理的环境变量（`Proxy: nil`：容器里设了 `HTTP_PROXY` 时探本机不能走代理），不跟随重定向（3xx 即未就绪）；200 → `nil`，否则带状态码或拨号错误的 error。不建连接池、模块、HTTP 服务、限流、任务与 `outbound`。
2. **命令**：`cmd/nerve/commands.go` 加 `newHealthcheckCommand(load)`（`healthcheck`，`cobra.NoArgs`），载入同一份生效的配置（prod 要的项在容器里与 `serve` 同一份环境）、调 `bootstrap.Healthcheck`；失败经 `run` 的路径打印 `nerve: not ready: …`、exit 1。
3. **archtest**：`SV/archtest/composition_test.go` 的表加 `Healthcheck` 一行——必须到达它自己读地址的帮手（实现时定名），不得到达连接池的构造与 `issue.Provide`，另受 `composesMore` 的通则（模块的 `New`、`platform/httpserver`、`ratelimit`、`jobs`、River、`outbound`）；文件头的说明加一句。
- **测试**：`BS/healthcheck_test.go`（纯单元，`httptest`）：地址映射一张表（`:8080`、`0.0.0.0:8080`、`[::]:8080`、`127.0.0.1:9000`、`localhost:8080`）；200 → `nil`；503、302（目标答 200）→ error；关掉的端口 → error；设了 `HTTP_PROXY`（指向一个记下请求的 `httptest`）照直连、代理收不到。`cmd/nerve/main_test.go`：`TestServeUntilCancelled` 在就绪之后跑一次 `healthcheck` → 0（同一份 `environ`）；新 `TestHealthcheckNotReady`：`NERVE_SERVER__ADDR` 指向没有监听的端口 → 1、stderr 含 `not ready`。顶层的新 bootstrap 测试一个（落哪一路以 `L/shard-of.py` 记），毫秒级。
- **变异**：`t5-mut-any-status`（不看状态码）→ 503 一格；`t5-mut-follow`（跟随重定向）→ 302 一格；`t5-mut-proxy`（`Proxy: http.ProxyFromEnvironment`）→ 代理一格；`t5-mut-host`（`0.0.0.0` 照用）→ 映射表那一行；`t5-mut-pool`（`Healthcheck` 里调一次连接池的构造）→ archtest 的 `Healthcheck` 一行。

### 2.6 `THIRD_PARTY_NOTICES` 的生成（T6；`D` §8.6 `:340`）

**文件**：新 `tools/notices.mjs`（入口：参数、输出、退出码）、`tools/notices-read.mjs`（读 Go 与前端、登记的核、SPDX 表达式的判定）、`tools/notices-samples.mjs`（自检的样本）、`TN`（登记）、`tools/notices-texts/MIT.txt`、`BSD-3-Clause.txt`（标准文本，`<copyright>` 占位；只放回落要用到的）。只用 Node 的内置模块（`node:fs`、`node:path`、`node:child_process`、`node:crypto`），每个文件 400 行以内。`knip.jsonc` 根的 `entry` 加 `tools/notices.mjs`（另两个由它导入）。

**用法**：`node tools/notices.mjs <程序>=<输出> [<程序>=<输出> …]`（`make dist` 两种架构一次调用）。先跑自检的样本（不符即 `notices: judges its samples wrongly`、exit 1），再：
1. **Go 一半**：在 `server/` 里跑 `go version -m <程序>`，取 `dep` 行（有 `=>` 的替换即失败：今天没有，真有时先改工具）；工具链的版本要等于 `go env GOVERSION`（否则标准库的许可证可能不对）；模块目录 = `go env GOMODCACHE` 下按大写转义的 `<路径>@<版本>`（构建之后都在，不下载）。每个目录里文件名合 `^(LICEN[CS]E|COPYING|NOTICE)(\.[A-Za-z]+)?$`（不分大小写）的都取。**判定**：`TN.go[<模块路径>]` 要有，`license` 是一个 SPDX 表达式，`files` 的名字与 sha256 恰等于取到的（多、少、变都失败，消息写模块、文件与两个哈希）；登记里有而两个程序都没有的模块即“过期的登记”。**标准库**：`go env GOROOT` 的 `LICENSE`，`TN.std` 同法登记（BSD-3-Clause 与哈希）。
2. **前端一半**：在根目录跑 `pnpm licenses list --prod --json --filter "web..."`（`web/apps/web` 与它依赖的工作区包的生产依赖；工作区包自己不在列，即 Nerve 的代码）；`license` 取包自己的 `package.json` 字段（pnpm 报的）；文本取包目录里同上的文件。没有任何文件的包要有 `TN.web.fallback`（键是名字或 `@scope/*`，值是版权行），输出它的 SPDX 的标准文本加那一行，`notices-texts/` 里没有那个 SPDX 的文本即失败；回落登记里没有对应包的即过期。`TN.web.bundled`：pnpm 看不见、打包在别的包里的第三方代码（今天 RapiDoc 自带的 Lit，BSD-3-Clause；T2 的 `t2-bundled` 找到的另加），每条写 `in`（宿主包）、名字、版本、SPDX、版权行与来处，`in` 不在列即过期。
3. **允许表**：`TN.allowed` 是 SPDX 标识与一句理由：MIT、ISC、BSD-2-Clause、BSD-3-Clause、Apache-2.0、MPL-2.0（文件级的 copyleft，未改的文件随发布附文本即可）、0BSD、Unlicense、Python-2.0（PSF 的许可证，与 GPL 相容）、OFL-1.1（三个 `@fontsource*` 的字体，随程序分发、不单卖）、AGPL-3.0-only（Plane 的 propel，与本项目同一许可证）——即今天 Go 与前端普查里出现的全部，没有多列。表达式：`OR` 至少一支允许、`AND` 每支都允许、括号照读，带 `WITH` 的一律不允许（今天没有）。不允许的即失败，消息写包、版本、表达式（`D:340`：“许可证不在允许表里的让构建失败”）。以后加一个标识是改 `TN` 一行、写理由，经审查。
4. **输出**：纯文本、按名字与版本排序、确定：开头一段说明（这是什么、由什么生成、与 `NOTICE`、`LICENSE` 的关系），然后“Go 标准库”“Go 模块（编进 nerve）”“网页（打包进 nerve 的网页）”“打包在别的包里的”四节，每项一行“名字 版本 — SPDX”，后接各文件的全文。两种架构各一份（模块集合可能不同）。

- **自检的样本**（`notices-samples.mjs`）：SPDX 判定十条（单个允许/不允许、`OR` 一支允许、`AND` 一支不允许、括号、`WITH`、空串、未知标识）；登记的判定六条（缺模块、哈希不符、多一个文件、过期的 Go 登记、缺回落、过期的 `bundled`）；转义两条（大写的路径、`!`）。
- **本机**：`t6-notices`（`make build` 之后对 `bin/nerve`……的 linux 交叉编译程序跑一次；`TN` 由实现者照 T2 的普查写出：Go 55 + 标准库、回落 47 个包按 scope 合并、`bundled` 照 `t2-bundled`；数写台账）。
- **变异**：`t6-mut-allow-any`（判定恒为允许）→ 样本；`t6-mut-hash`（不比哈希）→ 样本；`t6-mut-go-missing`（删 `TN.go` 里一个模块）→ 真跑 exit 1、点名它；`t6-mut-go-hash`（改一个模块的哈希一位）→ 点名它与两个哈希；`t6-mut-disallowed`（`allowed` 删 `OFL-1.1`）→ 点名三个字体包；`t6-mut-fallback`（删 `@tiptap/*` 的回落）→ 点名那 33 个；`t6-mut-bundled-stale`（`bundled` 的 `in` 改成不存在的名字）→ 过期。

### 2.7 根目录的 `NOTICE`（T7；`D` §8.6 `:341`，由 P7c 移来，§3 R4）

内容照 `D:341`：Plane 的版权（“Copyright (c) 2023-present Plane Software, Inc. and contributors”）与 AGPL-3.0（根目录 `LICENSE` 与 Plane 的 `LICENSE.txt` 同字节，M0 对抗评审）；Nerve 的修改说明集中在 `docs/v0/frontend-changes.md`，日期见 git 历史；品牌素材的来源在 `web/apps/web/app/assets/brand/SOURCES.md`；常见密码名单的 OGL v3.0 声明（README“版权”一节那一段的内容，原样搬来，README 改为指向 `NOTICE`）；第三方的版权与许可证在随发布物的 `THIRD_PARTY_NOTICES`（由 `make dist` 生成，不入库）。README“版权”一节加一句指向 `NOTICE`（`D:341` 的“README 版权一节指向它”）。纯文本，英文在前、中文在后各一段（发布物给谁都读得懂），不超过 60 行。

### 2.8 `make dist`：两种架构的发布物（T7；`D` §8.1 `:306-307`）

- 新目标 `dist`（前置 `check-version` 与 `build`：一次前端构建与嵌入，`bin/nerve` 顺带出来）：`rm -rf dist`；对 `amd64`、`arm64`：`cd server && GOOS=linux GOARCH=<arch> $(GO_BUILD) -o ../dist/nerve_<v>_linux_<arch>/nerve ./cmd/nerve`；`cp LICENSE NOTICE` 进同一目录；`node tools/notices.mjs` 一次写两份 `THIRD_PARTY_NOTICES`；`tar -C dist -czf dist/nerve_<v>_linux_<arch>.tar.gz nerve_<v>_linux_<arch>`（包里一个顶层目录、恰四个文件）；最后 `cd dist && shasum -a 256 nerve_*.tar.gz > SHA256SUMS`（两行，`sha256sum -c` 读得懂）；`mkdir -p dist/image-files`（镜像要的空目录，§2.9）。`.gitignore` 加 `/dist/`。不宣称可复现（`D:306`）。
- **本机**（`t7-dist`，`VERSION=0.0.0-local.1`）：`t7-tar-list`（两个包各恰四个文件、在顶层目录里）；`t7-sums`（`shasum -a 256 -c SHA256SUMS`）；`t7-elf`（`file`：`ELF 64-bit LSB executable, x86-64` / `ARM aarch64`、`statically linked`）；`t7-go-settings`（`go version -m` 两个程序：`GOOS=linux`、各自的 `GOARCH`、`CGO_ENABLED=0`、`-trimpath=true`、`-ldflags` 带版本与提交）；`t7-notices`（两份 `THIRD_PARTY_NOTICES` 非空、与单独跑工具的输出相同）。
- 变异与永久的守卫在 T9 的冒烟（它核包的内容、校验和与静态）。

### 2.9 镜像（T8；`D` §8.2 `:312`）

- **`deploy/Dockerfile`**：`FROM gcr.io/distroless/static-debian<N>:nonroot@sha256:<索引摘要>`（T2 定，注释写怎样更新指向 README“维护”）；不写 `# syntax=`（它会从 Docker Hub 拉 `docker/dockerfile`）；`ARG TARGETARCH`、`ARG VERSION`；`COPY --chown=0:0 --chmod=0755 nerve_${VERSION}_linux_${TARGETARCH}/nerve /nerve`（程序属 root、nonroot 改不了）；同目录的 `LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES` 拷到 `/licenses/`；`COPY --chown=65532:65532 image-files /var/lib/nerve/files`（预建、属 nonroot，`D:312`）；`ENV NERVE_ENV=prod NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files`；`EXPOSE 8080`；`USER 65532:65532`；`HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 CMD ["/nerve", "healthcheck"]`；`ENTRYPOINT ["/nerve"]`、`CMD ["serve"]`；OCI 标签 `org.opencontainers.image.source`（仓库地址）、`.version`、`.revision`、`.licenses=AGPL-3.0-only`。
- **`make image ARCH=<amd64|arm64>`**（前置 `check-version`；`ARCH` 不是这两个即 exit 2；要先 `make dist`）：`docker build --platform linux/$(ARCH) -f deploy/Dockerfile --build-arg VERSION=… --label …revision=$(COMMIT) -t nerve:$(VERSION)-$(ARCH) dist`，再 `docker save -o dist/nerve_$(VERSION)_linux_$(ARCH).image.tar nerve:$(VERSION)-$(ARCH)`。只有 `COPY`、没有 `RUN`，所以另一种架构的镜像不需模拟即可建（§3 R11），用 Docker 默认的构建器（不起 `moby/buildkit` 容器，构建不从 Docker Hub 拉任何镜像，`D:312`）。
- **本机**（`t8-image-arm64`、`t8-image-amd64`）：`t8-inspect`（两个：`Architecture`、`User` `65532:65532`、`Env` 两条、`Healthcheck.Test` 恰 `["CMD","/nerve","healthcheck"]`、`Entrypoint`、`Cmd`、标签）；`t8-files`（arm64：`docker create` 之后 `docker cp <c>:/licenses -` 恰三个文件，`/etc/ssl/certs/ca-certificates.crt` 与 `/usr/share/zoneinfo/UTC` 在（`D:312` 的“P7a 核实”），`/var/lib/nerve/files` 属 65532）；`t8-pulls`（构建日志里拉的只有 `gcr.io/distroless`）。amd64 的镜像本机只建、不跑（Apple 芯片上要模拟；GitHub 的 `ubuntu-24.04` 原生跑，§2.12）。

### 2.10 冒烟（T9；K14，`D` §8.7 作业 2、§15 B3）

**`deploy/smoke.sh <dist 目录> <arch> <version> <commit>`**（POSIX sh；要 `docker`、`curl`、`file`、`tar`、`shasum` 或 `sha256sum`、`openssl`、`python3`——GitHub 的两种 runner 与本机都有）。名字一律带 `nerve-smoke-<随机>` 前缀，`trap` 只删这些（不碰别的项目的容器）。依次，任一步不合即打印那一步、exit 1：
1. **包**：`SHA256SUMS` 里这个包的一行核得过；包里恰 `nerve`、`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES`（在顶层目录里）；解到临时目录；`file` 为本架构的静态 ELF。
2. **Postgres**：镜像取 `deploy/compose.yaml` 里 `db` 的那一行（摘要只写一处，§2.11），`docker run -d`、只绑 `127.0.0.1` 的随机端口、UTF-8 locale，`pg_isready` 等就绪；两个库（程序一个、镜像一个）。
3. **程序**（“只配 Postgres 即可运行”）：Linux 且本机架构相符时直接在主机上跑，否则（本机 Apple 芯片跑 linux 的程序）在 `Dockerfile` 的同一个基础镜像里挂进去跑（脚本打印走了哪一条，§3 R9）。环境只给 `NERVE_ENV=prod`、库地址、新生成的 Ed25519 签名密钥（`openssl genpkey -algorithm ed25519`）、文件目录与 `NERVE_SERVER__ADDR=127.0.0.1:<空闲端口>`；`nerve version` 以 `nerve <version> commit=<commit>` 开头；`nerve migrate up`；`nerve users create --email smoke@example.test …`（口令经 stdin）；`nerve serve` 起在后台，60 秒内 `/readyz` 200；`GET /api/v0/instance` 的 `version`、`commit` 恰等于参数；`nerve healthcheck` exit 0；`SIGTERM` 之后 45 秒内退出 0。
4. **镜像**：`docker load -i <dist>/nerve_<v>_linux_<arch>.image.tar`；`inspect` 的 `User` 为 `65532:65532`、`Env` 有 `NERVE_ENV=prod`、有健康检查；`/licenses` 恰三个文件（`docker create` + `docker cp`）；签名密钥照 README 与 compose 的话 `chown 65532:65532` 并 `chmod 600` 后只读挂入（Linux 上 `sudo -n` 可用时；本机 Docker Desktop 的挂载不保留属主，改 `0644` 并打印这一偏离，§3 R9）；同一镜像跑 `migrate up`，再 `docker run -d` 跑 `serve`（端口只绑 `127.0.0.1`）；120 秒内 `State.Health.Status` 为 `healthy`；`/api/v0/instance` 的版本与提交同上；`docker stop -t 45` 之后退出码 0。
- **本机**（`t9-smoke-arm64`：T7、T8 的 arm64 产物，一套容器）。
- **变异**（每条之后重跑 `make dist`/`make image` 还原产物）：`t9-mut-version`（以 `0.0.0-local.2` 调）→ 程序的 `nerve version` 一步；`t9-mut-notice`（`dist` 不拷 `NOTICE`）→ 包的内容一步；`t9-mut-root`（`Dockerfile` 的 `USER` 改 `0:0`）→ 镜像的用户一步；`t9-mut-health`（`HEALTHCHECK` 的命令改 `["/nerve", "healthz"]`）→ 等 `healthy` 一步；`t9-mut-sums`（`SHA256SUMS` 改一位）→ 校验和一步。`CGO_ENABLED=0` 去掉的变异在本机做不成（交叉编译 cgo 要 C 的交叉编译器，构建先失败），静态一步由 GitHub 上的检查运行的日志证（`file` 那一行，§2.12）。

### 2.11 示例 compose（T10；`D` §8.2 `:313`）

- **`deploy/compose.yaml`**（`name: nerve`）：`db`——`postgres:18.<x>@sha256:<索引摘要>`（T2 定，冒烟读这一行），`POSTGRES_USER`/`POSTGRES_DB` 为 `nerve`，口令取 `${NERVE_DB_PASSWORD:?…}`（不写死），`POSTGRES_INITDB_ARGS: --encoding=UTF8 --locale=C.UTF-8`，卷挂 PG18 镜像的 `/var/lib/postgresql`（数据在其下的 `18/docker`），`pg_isready` 健康检查；`migrate`——同一镜像 `${NERVE_IMAGE:-ghcr.io/open-nerve/nerve:0.1.0}`（名字照 §7 Q2），`command: ["migrate", "up"]`、`restart: "no"`，等 `db` healthy（prod 不自动迁移）；`nerve`——同一镜像，等 `migrate` `service_completed_successfully` 与 `db` healthy，`8080:8080`，文件卷挂 `/var/lib/nerve/files`，签名密钥以 compose 的 `secrets:` 只读挂到 `/run/secrets/nerve-signing-key` 并设 `NERVE_AUTH__JWT__PRIVATE_KEY_FILE`，`stop_grace_period: 45s`（停机最坏约 41 秒，`D:313`），`restart: unless-stopped`。注释写：生成密钥、挂入之前 `chown 65532:65532` 并保持 `600`（镜像以 uid 65532 运行，`D:313`）、反向代理与 `server.trusted_proxies`、摘要怎样更新（README“维护”）。README 的安装步骤是 P7b 的（§5）。
- **本机**（台账脚本 `L/compose-run.sh <version>`，T10 写：`NERVE_IMAGE=nerve:<v>-arm64`、项目名 `nerve-p7a-compose`、临时目录里的密钥与口令）：`t10-config`（`docker compose config -q`：不给口令时以那句话失败，给了即过；输出里 `nerve` 的 `depends_on` 两个条件）；`t10-compose-run`（`up -d --wait` → `docker compose run --rm nerve users create …` → 经接口 `login` → `createWorkspace` → 再读回 → `docker compose stop` 在 45 秒内、`nerve` 退出码 0 → `down -v`）。没有永久的守卫（K14 的“照 README 从空库经示例 compose 起到登录、建工作区”的两版在 P7b 写，§3 R10）。

### 2.12 `release-build.yml` 与 P7a 怎样在 GitHub 上验证（T12；`D` §8.7 作业 1–2）

**GitHub 的事实**（起草时读公开文档，请求不带项目的信息）：
- `workflow_dispatch`：“This event will only trigger a workflow run if the workflow file exists on the default branch.”（Events that trigger workflows）——P7a 的分支上新加的工作流在合并之前不能手动触发。
- `push`：“when you push a commit or tag … This includes workflows that are not merged into the default branch.”——推送事件跑被推的提交里的工作流，分支上新加的即可。同时用 `branches` 与 `paths` 时两者都满足才跑。
- 引用不存在的 Environment：“Running a workflow that references an environment that does not exist will create an environment with the referenced name. … the newly created environment will not have any protection rules or secrets configured.”（Managing environments）——所以验证的运行里不能有任何作业引用 `release`（§3 R3）。必须的审批人至多 6 个、批准一个即可，可选“Prevent self-review”；Free 与 Team 的计划只在公开仓库可用。
- 公开仓库的 arm64 托管 runner：标签 `ubuntu-24.04-arm`（另有 `ubuntu-22.04-arm`、`ubuntu-26.04-arm`），4 vCPU、16 GB、14 GB SSD，与 `ubuntu-24.04` 同规格；它的映像带 Docker、Compose、Buildx、`gh`、Node（`actions/partner-runner-images` 的 arm Ubuntu 24.04 一页）。
- 来源证明（`actions/attest-build-provenance`，现为 v4、包着 `actions/attest`）：公开仓库用公共的 Sigstore；要的权限照 `D:351`（`id-token: write`、`attestations: write`，推镜像另 `packages: write`）。本段不运行它。

**`RB`**：
- 触发：`workflow_call`（输入 `version`，必填）；`workflow_dispatch`（输入 `version`，可空）；**Q1 选定时**另有 `push`：`branches: ["**"]`（不含标签：标签由 `RL` 调它）与 `paths`：`.github/workflows/release-build.yml`、`.github/workflows/release.yml`、`deploy/**`、`tools/notices*`、`tools/notices-texts/**`、`NOTICE`、`Makefile`、`server/go.mod`、`server/go.sum`、`pnpm-lock.yaml`（依赖一变 `TN` 即可能缺登记，早在分支上红，而不是等到打标签）。`concurrency` 照 `ci.yml` 的分支一组、新推送取消旧的。顶层 `permissions: contents: read`。版本：输入，空则 `0.0.0-check.<运行编号>`；提交：`github.sha`。
- **`build`**（`ubuntu-24.04`，`timeout-minutes: 30`）：checkout、setup-go（`go-version-file`）、setup-node、corepack、pnpm 存储的缓存（与 `ci.yml` 同键）、`pnpm install --frozen-lockfile`、`make dist VERSION=… COMMIT=${{ github.sha }}`、`make image ARCH=amd64`、`make image ARCH=arm64`；上传一个制品 `release-<version>`（两个包、`SHA256SUMS`、两个镜像档案），`retention-days: 1`（Q1 的说明）；输出 `version`。
- **`smoke`**（`needs: build`；矩阵 `{arch: amd64, runner: ubuntu-24.04}`、`{arch: arm64, runner: ubuntu-24.04-arm}`，`fail-fast: false`，`timeout-minutes: 15`）：checkout（为 `deploy/smoke.sh` 与 compose 的摘要行）、下载制品、`sh deploy/smoke.sh dist ${{ matrix.arch }} <version> ${{ github.sha }}`。
- 不引用任何 Environment、不要写权限、不推、不发布。每个 `uses:` 按 SHA（§2.15）。

**P7a 的验证法**（§3 R2）：
- **路 A（推荐，Q1）**：上面的 `push` 触发。T12 之后的推送（分支 CI 1，T13 之后）即起一次检查运行，与 `ci.yml` 并行、互不 `needs`；主控在等 `ci.yml` 时同法等它（`sh L/wait-run.sh <分支> <全 SHA> release-build.yml`：台账的等待脚本已加第三个参数），核：`build` 绿、两个 `smoke` 都绿、各自的 runner 标签与架构、冒烟日志里 `file` 一行（静态）、`/instance` 的版本 `0.0.0-check.<n>` 与提交。分支 CI 2、最终分支 CI 同。合并之后 main 上改了这些路径的推送也跑。
- **路 B（Q1 不选时）**：`RB` 只有 `workflow_call` 与 `workflow_dispatch`；P7a 合并、main CI 绿之后，主控以 `gh workflow run release-build.yml --ref main -f version=0.0.0-check.1`（`gh workflow run` 不在预授权里，负责人在权限提示里放行）触发一次，核法同上；红了照常查根因，修在新分支上再合并。这时 P7a 的完成标记要等这次运行绿。
- 两条路都**不运行 `RL`**、不引用 `release`、不建发布与草稿、不推镜像、不做来源证明。触发的都是主控。
- **不采用**：临时的触发（只为本段加、合并前删）——最后合入的文件不是验证过的那份，P7c 接内存实测时同一个问题再来；在本段中途先把骨架合进 main 再在分支上手动触发——多一次对 main 的合并，偏离本项目“段末一次 `--no-ff`”的节奏。

### 2.13 `release.yml` 与 Environment 的闸（T13；`D` §8.7 作业 4、预演、失败的规则）

- **触发**：`push: tags: ["v*.*.*"]`；`workflow_dispatch`（预演，输入 `base`，默认 `0.1.0`）。顶层 `permissions: contents: read`。
- **`version`**：标签 → 去掉 `v`，要恰 `^[0-9]+\.[0-9]+\.[0-9]+$`（发布标签不带预发布段，不合即失败）；预演 → `<base>-rc.<运行编号>`（`D:352`、§15 B2）。
- **`build`**：`uses: ./.github/workflows/release-build.yml`（本地的可复用工作流，按 SHA 的规则放行 `./`），传 `version`。P7c 在其后接内存实测的作业（`D` §8.7 作业 3）。
- **`gate`**（`needs: build`；`ubuntu-24.04`；`permissions: {actions: read, contents: read}`）：checkout，`node tools/release-gate.mjs`：以 `GITHUB_TOKEN` 读 `GET /repos/<仓库>/environments/release`，只有 `protection_rules` 里有 `type: required_reviewers` 且 `reviewers` 至少一个才 exit 0；404（Environment 不在）、没有这条规则、审批人为空、别的 HTTP 错误或读不懂即 exit 1，消息说是哪一种、并说“在 GitHub 上建 Environment release 并设必须的审批人之后重跑”。理由：引用不存在的 Environment 会被 GitHub 自动建成没有保护的（§2.12），闸让发布作业在那种情形下不运行（§3 R3）。
- **`publish`**（`needs: [build, gate]`；`environment: release`；`permissions: {contents: write, packages: write, id-token: write, attestations: write}`，写权限只在这一个作业，`D:351`、§15 B5；`timeout-minutes: 20`）：下载制品、核 `SHA256SUMS`；发布说明取 `docs/release-notes/v<X.Y.Z>.md`（预演取 `<base>` 的那份；P7b 写；没有即失败）。**标签**：`gh release create v<版本> --verify-tag` 带两个包与 `SHA256SUMS`；`docker login ghcr.io`（`GITHUB_TOKEN`）、`docker load` 两个档案、推 `<镜像>:<版本>-amd64`、`-arm64`，`docker buildx imagetools create -t <镜像>:<版本>` 合成多架构的清单（在登记处做，不起构建容器）；`attest-build-provenance` 对两个包（`subject-path`）与镜像（`subject-name`、`subject-digest`、`push-to-registry: true`）。**预演**：`gh release create v<base>-rc.<n> --draft --prerelease --target ${{ github.sha }}` 带同样的附件，不登录 GHCR、不推、不做来源证明（`D:352`）。镜像名写在一处（`env: IMAGE`，§7 Q2）。失败的规则照 `D:353`（不删、不移、不重打标签），写在文件头的注释里。
- **本段不运行 `RL`**：没有标签、主控不手动触发它；合并之后它在 main 上也只在标签或手动时跑。P8 在负责人冒烟与放行、建好 Environment 之后第一次以预演跑它。
- **`tools/release-gate.mjs`**（只用内置模块；`knip.jsonc` 加入口）：纯函数 `judge(status, body)` 与样本：404、200 而没有规则、只有 `wait_timer`、`required_reviewers` 而 `reviewers: []`、一个用户、一个团队、读不懂的正文、500；`--self-check` 只跑样本。`Makefile` 的 `lint-web` 在 `node tools/parity.mjs` 之后加 `node tools/release-gate.mjs --self-check`（说明与帮助文字各加半句）。
- **变异**：`t13-mut-gate-404`（404 当作通过）→ 样本；`t13-mut-gate-empty`（不看 `reviewers` 是否为空）→ 样本；`t13-mut-gate-any-rule`（任何规则都算）→ 只有 `wait_timer` 的样本。

### 2.14 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（T3、T5 动 Go，九张收据都算数）；`L/final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K11 (page) 经帮助菜单开文档页，菜单的版本一行 T4 改了；别的页面配置不开这个菜单，起草以 `git grep` 核），之后 `L/extra-release.sh <前缀>`（`make dist`、两个镜像、arm64 的冒烟、compose；一次一套容器）。快核 `L/cp1-quick.sh`（基线 `12fae1b1`）十五项，各名单都以 `git diff 12fae1b1..HEAD` 记、同一种写法比（P5、P6 的教训：名单与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核）：`default-list`（`L/t3-default-total.txt`，估 “Total: 640 tests in 221 files”）、`e2e-scope`、`tools-scope`、`keywords-scope`（phase 一行与两条新规则）、`server-scope`、`web-scope`、`root-scope`（`NOTICE`、`.gitignore`、`README.md`、`Makefile`、`knip.jsonc`、`deploy/` 的三个新文件）、`makefile-scope`、`knip-scope`、`ci-scope`（`turbo.json`、`tools/go-test-shard.sh` 不变；`.github` 恰 `ci.yml` 改、两个新文件加；`ci.yml` 的差恰是 `uses:` 行一一换成同一个 Action 的 `@<40 位> # v<同一大版本>.x.y`）、`pins`（每个工作流的每个 `uses:` 都按 SHA 或是 `./`）、`migrations`、`deps-scope`（锁文件、`pnpm-workspace.yaml`、`go.mod`/`go.sum` 不变；`package.json` 恰 12 个、每个恰 `version` 一行）、`parity`（工具过；`pairs` 16；`until` 恰 K13（缺 `page`）与 K14–K16（缺两版）的 `M8/P8`）、`design-lines`（`L/t14-design-lines.txt`）。
- **检查点与 CI**：0（T2 之后）；mid（T10 之后，主控：`gates.sh mid` 与 `extra-release.sh mid`）；分支 CI 1（T13 之后：`ci.yml` 的七个作业，路 A 时另有检查运行）；1（T14）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI（路 A 时另有 main 上的检查运行；路 B 时主控在此触发它，§2.12）。
- **每个提交都绿**：动 Go 的（T3、T5）提交之前 `make lint-go`、改到的包的 `go test` 与它们落的那一路；动 `tools/` 的（T1、T6、T11、T13）提交之前 `make lint-web`、`make knip`；动 `web/` 的（T3、T4）`make lint-web`、`make test-web` 的那个包；动 e2e 的（T3）跑新文件（默认配置 chromium）与 `make lint-web`；动 `Makefile` 的 `make -n` 看一遍、跑改到的目标；工作流（T11–T13）`make lint-web`（`pinned-actions`）。
- **日期规则**（P1b spec §2.3）：新写的测试不写与真实时钟比较的死日期。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN；本机 WebKit 单独 `--workers=2`；e2e 装浏览器慢照 C4；检查运行里 Docker Hub 拉 Postgres 被限流照 §15 B6 报主控；别的红先查根因。
- **CI 的余量**（P6 spec §2.13 的方法；`L/p7a-margin.py` 由 `p6-margin.py` 改写，样本是 P6 的四次绿的 CI：`A/ci-ci1b`、`ci-ci2`、`ci-fin`、`ci-main`，都在映像 20261129.29.1，没有慢映像的样本；`ci-ci1` 的 e2e (2) 红在 apt 源的 403、不作样本）：两种估法取较大的。期限的八成：server 作业 1200 秒、bootstrap 960、web 1200、e2e 1680。`ci.yml` 的作业不变，但 `make build` 改为静态、`-trimpath`（R6）：`setup-go` 还原的构建缓存是 server 作业的测试构建（cgo、不带 `-trimpath`），e2e 的 Build 一步对新写法全部未命中，要重编全部依赖——本机冷 6.0 秒、18 核（`draft-go-build-cold`），4 vCPU 的 runner 上估 40–90 秒，按 90 秒算、两片都加。

| 作业 | 样本（秒） | 底（增量 0，`draft-margin-dry`） | 本段的增量（估，依据） | 估计（`draft-margin-est`） |
|---|---|---|---|---|
| server (0) 作业 / bootstrap | 651–831 / 294.719–342.714 | 846（56.4%）/ 383（31.9%） | buildinfo、`cmd/nerve` 的健康检查两格（就绪的那一格在已有的 serve 里）、archtest 一行，约 3 秒（脚本也记在 bootstrap 上，偏保守） | 850（56.7%）/ 387（32.3%） |
| server (1) 作业 / bootstrap | 648–851 / 601.388–781.895 | 851（56.7%）/ 782（65.2%） | `BS/healthcheck_test.go` 毫秒级（落哪一路由 T5 记） | 同底 |
| server (2) 作业 / bootstrap | 632–751 / 585.655–685.009 | 822（54.8%）/ 761（63.4%） | 同上 | 同底 |
| web (1) | 472–690 | 802（53.5%） | 两条关键词、闸的自检约 0.2 秒；新单测约 1–2 秒（web 应用的单测按文件分两路，落哪一路不定）；按 2 秒 × 1.7 | 806（53.7%） |
| web (2) | 431–606 | 733（48.8%） | 同上 | 736（49.1%） |
| e2e (1) | 856–1147 | 1147（54.6%） | Build 一步约 90 秒（R6），K13 (API) 约 0.2 秒；× 1.30 | 1264（60.2%） |
| e2e (2) | 905–1080 | 1176（56.0%） | 同上 | 1294（61.6%） |

  都在八成之下；最高是第 1 路的 bootstrap 65.2%（底，本段不加）与 e2e (2) 61.6%。在估计之上，e2e (2) 离八成还剩约 297 秒（(1680 − 1294) ÷ 1.3）。**停法**：mid 与 T13 之后以本机的增量重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像；Build 一步的秒数与 P6 的 32–49 秒比，即 R6 的实测）；任一作业或 bootstrap 过八成（`p7a-margin.py` exit 1）即停、写成负责人的问题，不自行改分路、期限或作业结构。`RB`、`RL` 是另外的工作流、有自己的期限（`build` 30、`smoke` 15、`publish` 20 分钟，起草的数：`build` 估 8–12 分钟——前端构建约 2–3、三次 Go 构建、两个镜像与上传；`smoke` 估 3–6 分钟），不在 `ci.yml` 的预算里；检查运行的实测写进 `SR` §5，过各自期限的八成同样报告。

### 2.15 Actions 按 SHA 固定与工具的校验（T11；M0 K1，`D:354`）

- **`ci.yml`**：五个 Action（`actions/checkout@v7`、`actions/setup-go@v7`、`actions/cache@v6`、`actions/setup-node@v7`、`actions/upload-artifact@v7`）的每个 `uses:` 换成同一大版本里最新发布的提交 SHA，行尾 `# v<X.Y.Z>`；别的一行不改（快核 `ci-scope` 逐行核）。`RB`、`RL` 写成时即按 SHA（`download-artifact`、`attest-build-provenance` 照 T2 的 `t2-action-shas`）。取法：`git ls-remote --tags https://github.com/actions/<名>`，取 `refs/tags/v<X.Y.Z>^{}`（附注标签剥开之后的提交），记进台账。
- **守卫**：关键词 `pinned-actions`：`files` `^\.github/workflows/[^/]+\.ya?ml$`；`content`（多行）挡 `uses:` 之后不是 `./…`、也不是 `<owner>/<repo>[/路径]@<40 位小写十六进制> # v<X.Y.Z>` 的；样本 hit：`uses: actions/checkout@v7`、`- uses: actions/cache@v6`、只有 SHA 没有版本注释的、`uses: docker://alpine:3`；miss：带 SHA 与 `# v7.0.1` 的、`uses: ./.github/workflows/release-build.yml`；`files` 的 hit 两个工作流、miss `deploy/compose.yaml`。变异：`t11-mut-pin`（`ci.yml` 的一行改回 `@v7`）→ 规则报那一行。
- **工具**：golangci-lint 已按版本与校验和（P1b，`Makefile:70-103`）；`RB`、`RL` 不下载任何工具：Docker、`gh`、`file`、`openssl`、`curl`、`python3` 是 runner 自带的，Go 与 Node 由按 SHA 固定的 setup 按 `server/go.mod`、`.node-version` 取，pnpm 由 corepack 按 `package.json` 的 `packageManager`（带 sha512）取。基础镜像按摘要：distroless（`Dockerfile`）、Postgres（compose，冒烟读同一行）。e2e 与 Go 测试的 `postgres:18.6`、`testcontainers/ryuk:0.14.0` 不是发布物，照旧按标签（Docker Hub 的限流是 P6-4，v0 之后）。
- **README“维护”**（新的小节，在“开发”之后）：怎样更新 ① Actions 的 SHA（查新发布、`git ls-remote` 取提交、改 SHA 与注释、推分支看 CI 与检查运行）；② golangci-lint（版本与 `tools/golangci-lint.sha256` 照发布的 `checksums.txt`）；③ distroless 与 Postgres 的摘要（`docker buildx imagetools inspect <镜像>:<标签>` 取索引摘要、改 `deploy/Dockerfile` 或 `deploy/compose.yaml`、跑检查运行）；④ 第三方的登记（加或升依赖之后 `make dist` 报缺或哈希不符：核许可证、在 `TN` 写 SPDX 与哈希；加允许的标识要写理由、经审查）。

### 2.16 被碰到的已有测试与入口（总表）

逐个点名；别的断言要变，先停下报告。

| 处 | 改法 | Task |
|---|---|---|
| `SV/platform/buildinfo/buildinfo_test.go` 的 `TestFromSettings`、`TestGetReportsStampedVersion` | `fromSettings` 多一个参数、表加四行；后者改核 `unknown`（名字随之改） | T3 |
| `server/cmd/nerve/main_test.go` 的 `TestVersion` | 不改（以 `Get().Version` 为前缀，`unknown` 照过） | — |
| `api/modules/instance.yaml` 两句说明与它的四个生成物 | 只改说明 | T3 |
| `ES/smoke/s3-instance-info.spec.ts`、`SV/platform/httpserver/apitest/apitest_test.go:19`、`:111` 的静态样例 | 不改 | — |
| `TP` 的 K13 | `lacks` 与 `why` | T3 |
| `Makefile` 的 `build`、`e2e` 与新目标、变量 | §2.3、§2.8、§2.9、§2.13 | T3、T7、T8、T13 |
| `README.md:110`、`:115-118`、“版权”、新“维护” | §2.3、§2.7、§2.15 | T3、T7、T11 |
| `WEB/components/workspace/sidebar/help-section/root.test.tsx`（与 T4 Step 1 核出的 `top-navigation-root.test.tsx`） | 加 `use-instance` 的模拟；断言不改 | T4 |
| 两份 `common.json` 的 `version` 键 | 再无读者即删 | T4 |
| 12 个 `package.json` | 只 `version` 一行 | T4 |
| `server/cmd/nerve/main_test.go` 的 `TestServeUntilCancelled` | 就绪之后加一次 `healthcheck` | T5 |
| `SV/archtest/composition_test.go` | 表加 `Healthcheck` 一行、文件头一句 | T5 |
| `knip.jsonc` | `:9` 的注释（N2）；`entry` 加两个工具 | T1、T6、T13 |
| `tools/parity-read.mjs`、`tools/parity-samples.mjs` | R1、R3 | T1 |
| `tools/keywords.json` | phase、两条新规则 | T1、T4、T11 |
| `.gitignore` | `/dist/` | T7 |
| `.github/workflows/ci.yml` | 只有 `uses:` 行 | T11 |

### 2.17 文档、检查点 1 与分支 CI 2（T14；Step 1–3 实现代理，Step 4–5 主控）

- `D` 照实（§8.1、§8.2、§8.7 里实施与写法不同的，例如 distroless 的 Debian 版本、`make dist`、`RB` 与 `RL` 的分法与闸；`:459`、`:526`）；行数照实（`L/t14-design-lines.txt`）。`TP` 的 K14 `why` 写 P7a 做了什么、两版交 P7b（§5）。
- **交接**：`handoffs/M0-P6-release-notes.md` 的两节各加“处理结果（M8/P7a）”（P6-1：唯一的默认在 `Makefile`、`buildinfo` 报 `unknown`、发布的版本取自标签、CI 的注入检测照旧；P6-2：语义化版本的校验与引号，`t3-version-table`），并写明 K1 的 Actions 固定已做、`:498` 的一格收尾勾；`handoffs/M1-P5-brand.md` 的“版本号”一节加处理结果（B5-2：网页读 `/instance`、`version-number.tsx` 不再导入 `package.json`、12 个包 `0.0.0`），另两节（propel、分享图）照旧。`docs/v0/frontend-changes.md` 加一行（帮助菜单的版本读 `/instance`，与 Plane 的不同）。
- `SR` §1–§8（§5 含检查运行的各作业、runner 与秒数；§6 的余量；§7 照 §5）。
- 检查点 1 与分支 CI 2：照 §2.14。

## 3. 局部裁定

- **R1 设计的内联修订**（起草时已做，`D` 772 → 772）：`D:306`（发布物经 `make dist`，它先跑 `make build`）；`D:351`（Environment 推到负责人冒烟与放行之后、发布作业之前有只读的闸）；`D:459`（P7a 一行：负责人 2026-12-12 的安排、`NOTICE` 移来、验证改为“构建与两种架构冒烟在 GitHub 上跑通、不发布”，内存实测给 P7c——§8.5 说测法由 P7c 定，作业 3 也随它接）；`D:461`（P7c 一行去掉 `NOTICE`、写明接进发布工作流的作业 3）；`D:462`（P8 的预演等负责人冒烟与放行、建好 Environment 之后）；`D:483`、`:485`（“还要负责人做的事”：P7a 一格为“—”，P8 一格加建 Environment）；`D:526`（进行中）；§15 B4 末句（2026-12-12 的安排与自动建的 Environment 没有保护）。
- **R2 验证走推送触发（路 A，须 Q1）**：事实见 §2.12。`workflow_dispatch` 在分支上用不了；推送触发在分支上即可，而且以后（P7b、P7c、P8 与 v0 之后）改发布相关的文件或依赖时自动在分支上核，不必等到打标签；代价是这些推送多用一次构建与两次冒烟的 runner 时间（不在 `ci.yml` 的预算里，不挡合并：本项目不设必须检查，§15 C2），与制品在 Actions 里留一天。它是新的、自动触发的工作流，所以问负责人（§7 Q1）；不选即路 B。
- **R3 两个文件、发布前一道只读的闸**：`RB` 不含任何 Environment，验证只跑它，GitHub 不会因验证而自动建一个没有保护的 `release`；`RL` 只在标签与手动时跑，发布作业之前的闸在 Environment 不在或没有必须的审批人时失败——负责人推迟建 Environment 留下的缺口（有人先推了标签）由它封住，不靠“记得先建”。闸读的是 GitHub 的接口，它的判定以样本钉住；它在 GitHub 上第一次真跑是 P8 的预演。
- **R4 `NOTICE` 由 P7c 移到 P7a**：`tar.gz` 与镜像的 `/licenses` 要带它（`D:307`、K14），P7a 的发布物与冒烟要核它；内容是 `D:341` 已写定的几段，不涉及 P7c 的判断（源码入口、propel）。P7c 一行随之改（R1）。许可证字段（M1-3）仍在 P7c。
- **R5 第三方声明用自写的 Node 工具，不加依赖**：Go 一半由 `go version -m`、前端一半由 pnpm 自带的 `pnpm licenses list`（不是新工具）；Go 的模块没有许可证的元数据，以 `TN` 登记 SPDX 与许可证文件的哈希（55 个，人核一次，文本一变即失败），而不是以短语猜类型；前端取包自己的 `license` 字段。`google/go-licenses`、`license-checker`、`rollup-plugin-license` 等都是新的第三方依赖，设计没有预先许可，又不必要，所以不用、也不成为负责人的问题。代价：允许表与登记是人维护的，README“维护”写怎样改。
- **R6 `make build` 本身就是静态、`-trimpath` 的**：e2e 测的就是发布的那种程序（`D:306`“发布物一律经 make build”的本意）。代价是 e2e 的 Build 一步多 40–90 秒（§2.14），余量仍在八成之下；告知负责人（§7）。
- **R7 `buildinfo`**：版本没注入报 `unknown`（`D:303`）；提交以注入为准、印记为回落（`D:305`），所以从源码包构建（没有 `.git`）给了 `COMMIT` 也报得出。`nerve version` 的格式不变。
- **R8 健康检查在 `bootstrap`**：它是组合（从配置组出一个探针），archtest 才查得到它不建服务与任务；探针不读代理、不跟随重定向、3 秒期限；它载入完整的配置（与 `serve` 同一份，生效的地址才对），prod 要的项在镜像里本来就有。
- **R9 冒烟的两处本机偏离**：Apple 芯片的本机跑不了 linux 的程序，程序一步改在同一个基础镜像里跑（不是主机）；Docker Desktop 的挂载不保留属主，密钥改 `0644`。两处都打印出来；GitHub 的两种 runner 走主机与 `chown 65532` + `600`，那才是 K14 的证据。
- **R10 K13、K14 的对等**：K13 (API) 本段加（版本与提交），K13 (page) 与成对由 P7c（它加“源代码”，同一个菜单）；K13 没有落库，成对时“同一组数据库断言”怎样读交 P7c 定，三类都不合即负责人的问题（P6 spec §5）。K14 的最后一句“照 README 从空库经示例 compose 起到登录、建工作区”要 README 的安装步骤（P7b）：两版（compose 上的接口版与页面版，共用一个 `EA/` 的库断言，例如工作区与成员的行）交 P7b；本段的 compose 以 `L/compose-run.sh` 的收据证、冒烟以检查运行证，K14 的条目仍 `until: "M8/P8"`、`why` 照实（T14）。
- **R11 镜像**：每种架构以 Docker 默认的构建器 `docker build --platform` 各建一次、`docker save` 成档案在作业之间传，发布时再 `load`、推、以 `imagetools create` 合清单：不起 `docker-container` 驱动（它从 Docker Hub 拉 `moby/buildkit`），只有 `COPY` 所以不需 QEMU；冒烟的就是将要推的那两个镜像。
- **R12 `package.json`**：只改 `version`（B5-2）；`license` 是 M1-3，P7c 照设计做。
- **R13 版本校验在 `Makefile`**：发布的版本取自标签，`RL` 先以更严的 `X.Y.Z` 核标签、再交 `make` 照语义化版本核；`Dockerfile` 只收 `make image` 传的值。

## 4. 验收标准

- [ ] A1 T1：`SR6` 的状态、§9 的引言与 §9.3–9.5，数与原件相符；R2、R4、N3 照写；P6 spec 的 A1–A9、抬头与 N1，plan 的抬头；`D:525`；R1 的五种写法变红、今天的树照绿；R3 的 18 处关掉各红；N2；phase `M8/P7`；`SR` 骨架；`doc-links`、`keywords`、`parity` 过。
- [ ] A2 T2：基线各收据；检查点 0 全 0。
- [ ] A3 T3：唯一的默认、校验与引号、提交注入、静态与 `-trimpath`；`buildinfo` 的 RED/GREEN；`t3-version-table`；契约两句；K13 (API)；四个变异。
- [ ] A4 T4：帮助菜单的三种文字 × 两种语言；12 个 `package.json`；关键词；三个变异。
- [ ] A5 T5：`nerve healthcheck` 与 `Healthcheck`；archtest 一行；五个变异。
- [ ] A6 T6：`THIRD_PARTY_NOTICES` 两份；`TN` 的普查对得上；自检的样本；七个变异。
- [ ] A7 T7：`NOTICE`；`make dist` 的包、校验和、静态 ELF、构建设置。
- [ ] A8 T8：两个镜像的 `inspect`；arm64 的 `/licenses`、CA、tzdata、文件目录；构建不从 Docker Hub 拉。
- [ ] A9 T9：`deploy/smoke.sh` 在本机 arm64 过；五个变异各红在自己那一步。
- [ ] A10 T10：`deploy/compose.yaml`；本机从空库到登录、建工作区、按时停。
- [ ] A11 T11：`ci.yml` 只换 `uses:`；`pinned-actions` 与变异；README“维护”。
- [ ] A12 T12：`RB`；GitHub 上一次检查运行（路 A：分支 CI 1 起每次推送；路 B：合并之后）`build` 与两个 `smoke` 都绿、runner 与架构照实。
- [ ] A13 T13：`RL` 与闸；闸的样本与三个变异；本段没有运行 `RL`、没有任何发布、没有 Environment。
- [ ] A14 T14：`D` 照实、交接的处理结果、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十五项与 `extra-release.sh`；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P6 的 §9.3–9.5 与状态、P6 spec 与 plan、`D:525` → §2.1；限定复核的 R1、R3 → §2.1 第 4、5 项（工具），R2、R4、N1、N3 → 第 1、2 项，N2 → 第 6 项。
- **给 P7b**：K14 的两版（R10）：照 P7b 写的 README 安装步骤，在示例 compose 上从空库起到登录、建工作区，接口版与页面版共用一个 `EA/` 的库断言，之后 `TP` 的 K14 进 `pairs` 或照 R10 写明；`docs/release-notes/v0.1.0.md`（`RL` 的发布作业读它，没有即失败）；README 的安装与升级引用 `deploy/compose.yaml`、`make dist` 的包与 `nerve healthcheck`。
- **给 P7c**：内存实测（`D` §8.5）接进发布工作流（`RB` 的作业，这样检查运行也跑它；或 `RL` 的作业，P7c 定），`RL` 的 `publish` 的 `needs` 随之；K13 (page) 与成对（R10）；`instance.source_url` 与帮助菜单的“源代码”（同一个 `version-number.tsx` 所在的菜单）；12 个 `package.json` 的 `license`（M1-3）；propel 的源码；文档页渲染器的许可证已在 `THIRD_PARTY_NOTICES`（`rapidoc` 与 `bundled` 的 Lit，`D:340` 的“并入同一份清单”）。
- **给 P8**：负责人冒烟与放行之后，请负责人建 Environment `release`、设必须的审批人（可勾 Prevent self-review）；再以 `RL` 的手动预演跑一次（闸过、批准、草稿发布、核附件与校验和、删草稿，`D:352`）；发布前清单加三行：`TP` 没有 `until`、闸在 main 上读得到 Environment、`TN` 对发布候选的依赖过。推镜像与来源证明第一次在真标签上跑（`D:352`）。
- **给收尾**：`M0-codex-adversarial-review.md:498` 的 M8 一格；GHCR 的包设公开并关联仓库（§15 B1，负责人）。
- **v0 之后**（T14 写进 `SR` §7）：e2e 与 Go 测试的 Docker Hub 镜像按摘要（P6-4 的同类）；检查运行的制品若负责人以后不愿在 Actions 里留，改为每种架构在本机 runner 上各自构建（不传制品）。

## 6. 与 Plane 的差异

帮助菜单的版本读 `/instance`、带提交（Plane 读 `package.json`，显示 `v1.4.2`）：T14 在 `docs/v0/frontend-changes.md` 加一行。别的不改产品对用户的行为（`nerve healthcheck` 是新命令，Plane 没有）。

## 7. 给负责人

**须负责人决定**（主控以 AskUserQuestion 问；T12 之前要答，别的 Task 不等）：

1. **Q1 发布构建在分支上怎么验证**（§2.12、R2）。GitHub 的手动触发要求工作流已在默认分支上，所以 P7a 在合并之前没法手动跑它。
   - (A) **推荐**：给“发布构建”（`release-build.yml`，只构建与冒烟、不碰 Environment、没有写权限）加一个推送触发：任何分支（含 main）的推送改了发布相关的文件（两个发布工作流、`deploy/`、第三方声明的工具与登记、`NOTICE`、`Makefile`）或依赖（`go.mod`、`go.sum`、`pnpm-lock.yaml`），就自动构建两种架构并各在原生的 runner 上冒烟。P7a 在合并之前就验证完；以后哪一段改了这些，分支上当场知道。代价：这类推送多用约 15–25 分钟的 runner 时间（与原来的 CI 并行、不挡合并、不在原来 CI 的期限里）；构建出的两个 `tar.gz` 与两个镜像档案作为这次运行的制品留 1 天，期间任何登录了 GitHub 的人都下载得到（公开仓库的规则）——不是发布，但是能拿到的程序。
   - (B) 不加推送触发：P7a 合并、main 的 CI 绿之后，主控手动触发一次（`gh workflow run`，届时请你在权限提示里放行）；它红了就开新分支修再合并。制品同样留 1 天。
   - (C) 同 (B)，另把制品改为不上传：每种架构在自己的 runner 上各自构建并冒烟（工作流更长，且与发布时“一次构建、冒烟的就是要推的那份”不同）。
2. **Q2 GHCR 的镜像名与标签**（`RL` 的 `env: IMAGE`、compose 的默认镜像；本段不推，只是写进文件）。(A) **推荐**：`ghcr.io/open-nerve/nerve`，只打版本号标签（`0.1.0`），不打 `latest`——compose 固定一个版本，升级是有意的一步（要先备份、迁移）。(B) `ghcr.io/open-nerve/nerveproject`（随仓库名）。(C) 另加 `latest`。

**告知负责人**：
- **CI 时间**：`ci.yml` 的作业、期限不变，但 `make build` 改为静态、`-trimpath`（e2e 测的就是发布的那种程序，R6），e2e 两片的 Build 一步估各多 40–90 秒；估计最高 e2e (2) 61.6%、第 1 路 bootstrap 65.2%（不变），都在八成之下（§2.14）。分支 CI 的实测照停法核。
- **许可证的允许表**：设计举了 MIT、BSD、Apache-2.0、ISC、MPL-2.0、AGPL/GPL/LGPL 相容的；今天的依赖另有 OFL-1.1（三个字体包）、Python-2.0、Unlicense、0BSD，都是可随 AGPL 程序分发的宽松许可证，列入；只列今天出现的，以后多一种即构建失败、改登记要写理由（§2.6）。
- **`NOTICE` 提前到 P7a**（R4）；发布工作流三个作业的期限（30、15、20 分钟）是起草的数；发布作业之前加了一道只读的闸，Environment 没建或没有审批人时发布不跑（R3）。

**有条件才要负责人**（撞上才问，主控报）：任一作业或 bootstrap 在本段的 CI 上过八成；检查运行的 Docker Hub 限流（§15 B6，主控处理、改 CI 照常报告）；普查出现允许表之外的许可证；`ubuntu-24.04-arm` 不可用或冒烟要的工具不在。

**规模**：14 个 Task（T1–T14；T14 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要过 16（例如检查运行暴露要另插修根因的 Task），照“P7a1 版本、程序与镜像（T1–T10：回填、基线、版本、菜单、健康检查、第三方声明、`NOTICE` 与 `dist`、镜像、冒烟、compose）与 P7a2 工作流（T11–T14：固定、`RB`、`RL`、文档）”拆：P7a1 自成一段可合并（不碰 `.github/`），P7a2 以它的合并为基线。
