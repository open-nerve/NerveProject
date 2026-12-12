# M8 / P7a：版本、构建与发布工作流

> 状态：起草（2026-12-12），经预检 [re-119](../../../reviews/re-119-M8P7a预检.md)（修正后可执行：严重 0、重要 5、次要 20、观察 12）与负责人 2026-12-12 的两问（Q1 取 (A′)、Q2 取推荐，`D` §15 K）修订（2026-12-12）：可执行。基线 main `12fae1b1`（`12fae1b164ea1166ac4f295324b9e5c40ab109f3`，P6 的合并，父 `8439bdcf`、`f69677e9`），main CI 48931050239 attempt 1 七个作业全绿（server 688 / 690 / 632 秒，bootstrap 319.571 / 637.292 / 585.655；web 649 / 606；e2e 1147 / 905，都在映像 20261129.29.1）。设计见 [M8 设计](../M8-design.md) §2 的 K13（`:44`，版本一半）与 K14（`:45`）、§8.1（`:301-308`）、§8.2（`:310-315`）、§8.6 的第三方声明（`:340`）与 `NOTICE`（`:341`）、§8.7（`:345-356`）、§9 的余量（`:362-378`）、§12 的 P7a、P7b 两行（`:459-460`）、§13 的发布两格（`:497-498`）、§14（`:526`）、§15 B（`:577-583`）与 K（负责人 2026-12-12，本段加）。交来的：M0-P6 的 P6-1、P6-2（[交接](../handoffs/M0-P6-release-notes.md) 的“版本号的来源”“`VERSION` 的校验和引用”两节），M1-P5 的 B5-2（[交接](../handoffs/M1-P5-brand.md) 的“版本号”一节），M0 对抗评审的 K1（`docs/v0/M0-foundation/reviews/M0-codex-adversarial-review.md:403`，`:498` 的 M8 一格在收尾勾），P6 交来的 T1（`A/progress.md` 末尾的“交 P7a T1”与 `A/review-limited.md`），与 P3b、P1b、P6 记录里“给 P7a”的三条（§5）。**负责人 2026-12-12 的安排**约束本段（§1 末段）。设计的内联修订见 §3 R1（`D` 772 → 773 行）。起草与修订的核对记在台账 `PR`，收据以 `draft-`、`fix-` 开头。

缩写：`D` = M8 设计；`E` = `e2e`；`ES` = `e2e/stories`；`EA` = `e2e/fixtures/assert`；`SV` = `server/internal`；`BS` = `SV/bootstrap`；`WEB` = `web/apps/web/core`；`L` = 本段台账 `.superpowers/sdd/M8-P7a-release/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P7a-release-review.md`（T1 建）；`SR6` = P6 阶段记录；`A` = P6 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-20261212/payload/worktree/.superpowers/sdd/M8-P6-parity/`；`TP` = `tools/parity.json`；`TN` = `tools/notices.json`（本段新建的许可证登记）；`RB` = `.github/workflows/release-build.yml`；`RL` = `.github/workflows/release.yml`；“检查运行”= `RB` 以推送或手动触发的一次运行（每种架构在自己的 runner 上构建与冒烟，不上传、不发布任何东西）；“发布的全路”= `RL` 调 `RB`（一次构建、上传、在两种 runner 上冒烟上传的那一份，再经闸与批准发布）。

## 1. 目标与边界

P7a 是 M8 的第十二个实现段（`D:459`）。它把发布要的东西做成并在本机与 GitHub 上验证，**但不发布任何东西**：版本只有一个来源、提交注入、静态构建；两种架构的程序、`tar.gz`（`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES`）与 `SHA256SUMS`；distroless 镜像与 `nerve healthcheck`；示例 compose；两个工作流（`RB` 构建与冒烟，`RL` 在它之后经只读的闸与 Environment `release` 的批准发布）；Actions 按 SHA 固定与工作流的守卫。另做 P6 交来的 T1。

| 设计的条目与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P6 交来，必做）回填与限定复核的余项 | `SR6` §9.3–9.5、P6 spec 与 plan 完成、`D:525`；R1 改 `parity-read.mjs` 的“有标题的声明”、R3 补 `JUDGED`、R2/R4/N1–N3 照写；phase `M8/P7`；`SR` 骨架 | §2.1 / T1 | 数以 `A` 的原件重核；R1 的四种写法加体内的 `test.fail()` 共五段变红、R3 的 18 处关掉各红；`doc-links`、`keywords`、`parity` |
| 基线 | 默认套件 639、冷缓存的构建、第三方的普查（含嵌套与捆绑的许可证文件）、摘要与 Actions 的提交、余量的底 | §2.2 / T2 | 台账；检查点 0 |
| P6-1、P6-2（版本来源、引号与校验），§8.1 | 默认值只在 `Makefile`，`buildinfo` 没注入时报 `unknown`；`VERSION`、`COMMIT` 导出给 shell、只以 `"$$VERSION"` 校验，拒得住引号、反引号与 `$(`；`-X …commit`；`CGO_ENABLED=0 -trimpath -s -w`；K13 (API) | §2.3 / T3 | RED/GREEN、带哨兵的坏值表、变异 |
| B5-2、§7 的“版本（P7a）” | 帮助菜单读 `/instance` 的版本与提交；12 个来自 Plane 的 `package.json` 的 `version` 改 `0.0.0`；关键词挡网页再导入 `package.json` | §2.4 / T4 | 单测、变异 |
| §8.2、§6.4 的 `nerve healthcheck` | `bootstrap.Healthcheck` 按生效的配置向本机 `/readyz` 发一次请求；archtest 加一行 | §2.5 / T5 | RED/GREEN、变异 |
| §8.6 第三方声明 | `tools/notices.mjs` 生成 `THIRD_PARTY_NOTICES`（Go 一半由 `go version -m` 与编进去的包目录，前端一半由 pnpm 自带的 `licenses list` 与捆绑的许可证文件），许可证不在 `TN` 的允许表里、登记缺或文本变了即失败 | §2.6 / T6 | 样本自检、变异、普查对照 |
| §8.6 `NOTICE`（由 P7c 移来，R4）与 §8.1 的发布物 | 根目录 `NOTICE`；`make dist`：两种架构的 `tar.gz`（成员属 0:0、权限定）与 `SHA256SUMS` | §2.7、§2.8 / T7 | 包的内容、属主、校验和、静态 ELF |
| §8.2 镜像 | `deploy/Dockerfile` 与 `make image` | §2.9 / T8 | 本机 arm64 跑、amd64 只建；`inspect` |
| §8.2 示例 compose | `deploy/compose.yaml`（PG18 按摘要、`migrate` 一次、`nerve`、端口可配、密钥只读、`stop_grace_period: 45s`） | §2.10 / T9 | 本机从空库到登录、建工作区 |
| K14 的冒烟 | `deploy/smoke.sh`：包、属主、校验和、静态与架构，程序与镜像各跑迁移、建账户、`/readyz`、`/instance`、健康检查 | §2.11 / T10 | 本机 arm64；变异 |
| M0 K1 与“不发布”的永久守卫（re-119 I3、I4） | 每个 `uses:` 按 SHA；五条关键词：`pinned-actions`、`RL` 之外不许 `environment:`、写权限、登录推送发布与来源证明，所有工作流不许把输入与上游的值写进 `run:`；README“维护” | §2.15 / T11 | 各规则的样本与变异；快核 |
| §8.7 作业 1–2 | `RB`：推送与手动时每种架构在自己的 runner 上构建与冒烟、不上传；被 `RL` 调用时一次构建、上传、两种 runner 冒烟上传的那一份 | §2.12 / T12 | GitHub 上的检查运行（R2） |
| §8.7 作业 4、预演与 Environment 的闸 | `RL`：标签与手动的预演 → `RB` → 只读的闸 → 发布（标签）或预演（手动）两个作业，各在 `environment: release` 里；本段不运行它 | §2.13 / T13 | 闸的样本自检与变异；快核 `rl-triggers` |
| 文档、检查点 1 | `SR` §1–§8、`D` 照实、交接的处理结果 | §2.17 / T14 | 检查点 1 与分支 CI 2；合并之后 main 上的检查运行 |

**负责人 2026-12-12 的安排**（`D:459`、§15 B4 已写入）：GitHub 上的 Environment `release` 不急着建；这一版全部跑完之后负责人亲自仔细冒烟，另有后续迭代的计划。所以 P7a 照设计写 `RL` 与 Environment 的批准闸（写在工作流里），**不请负责人建 Environment**；要 Environment 才能走的一步（P8 的草稿预演、收尾的打标签与发布）等负责人冒烟与放行之后；本段**不打标签、不建 GitHub 发布（含草稿）、不推镜像到 GHCR、不做来源证明、不改仓库设置**，只验证不需要 Environment 的部分。同日负责人又答了 §7 的 Q1、Q2（`D` §15 K）：检查运行每种架构各自构建、**不上传任何东西**；镜像名 `ghcr.io/open-nerve/nerve`，每版三个标签、没有 `latest`。

**P7a 之后 main 的样子**：`make build` 以 `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X '…version=<VERSION>' -X '…commit=<COMMIT>'"` 编出 `bin/nerve`；`VERSION`（默认 `0.1.0-dev`，只此一处）按语义化版本、`COMMIT`（默认 `git rev-parse HEAD`）按空或 40 位小写十六进制校验，不合即停；`go run` 的程序报 `version` 为 `unknown`。`make dist` 出 `dist/nerve_<v>_linux_{amd64,arm64}.tar.gz` 与 `dist/SHA256SUMS`，`make image ARCH=<arch>` 出本架构的镜像与它的 `docker save` 档案。`nerve healthcheck` 在本机就绪时退出 0。帮助菜单显示 “Nerve v0.1.0 (abc1234)”。`RB` 在改了发布相关文件的推送上、或手动时每种架构各自构建并冒烟（不上传）；被 `RL` 调用时走发布的全路。`RL` 在 `v*.*.*` 标签（要在 main 的历史上）或手动预演时经闸与批准发布或建草稿。`ci.yml` 只有 `uses:` 一种行变了。`tools/keywords.json` 的 phase 是 `M8/P7`，多六条规则。默认套件 639 → 640 条（K13 (API)）、220 → 221 个文件。

**P7a 不做**：任何对外的发布动作（上段）；建或请人建 Environment；内存实测与 `D` §8.7 的作业 3（P7c，§3 R1）；README 的“部署”三段、备份与发布说明（P7b）；K14 的两版（P7b，R10）；`instance.source_url` 与帮助菜单的“源代码”（P7c）；`package.json` 的 `license` 字段（M1-3，P7c）与 propel 的源码（P7c）；`ci.yml` 的预算、期限与作业结构（只改 `uses:` 的写法，`D:354`）；新的依赖与第三方工具（§3 R5）；迁移。

## 2. 交付合同

### 2.1 P6 的回填、限定复核的余项、phase 与本段阶段记录的骨架（T1）

原件：`A/progress.md`（末尾“限定复核”到“交 P7a T1”的各行）、`A/review-limited.md`（0/0/4 Minor/3 Nit）、`A/fin-*`、`finb-*` 的收据、`A/ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`、归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个作业日志读）；与本节不符以原件为准、写台账。起草核过的：最终分支 CI 48927982588 @ `f69677e9` 七个作业 attempt 1 全绿；main CI 48931050239 @ `12fae1b1`：server (0) 688 秒（bootstrap 319.571）、(1) 690（637.292）、(2) 632（585.655），web (1) 649、(2) 606，e2e (1) 1147（327 passed）、(2) 905（317 passed），都在映像 20261129.29.1。

1. **`SR6`**：状态行与 `:3` 改“已完成（2026-12-12）”；§9 的引言加 9.3–9.5；新写 **§9.3 限定复核**（fable，只读，`88b4224f..f69677e9`，13 个提交、21 个文件、+988 −471；修复照实、可以合并；0 Critical、0 Important、4 Minor（R1–R4）、3 Nit（N1–N3），原文 `A/review-limited.md`；主控：限定复核之后不再提交，余项交 P7a 的 T1）、**§9.4 终检与最终分支 CI**（`final.sh fin` @ `f69677e9` 全 exit 0；`extra-pages.sh fin 88b4224f` 三组各两次 exit 0；`cp1-quick.sh fin` 十一张 exit 0、`fin-parity` exit 1 是主控脚本的规则错——规则里写死的 F4 的函数名仍是 `storage:assetRows`，修复轮 I5 照裁定改成了 `expectBoundToComment`，工具本身 exit 0；主控的 Ruling 改规则的期望，`finb-*` 十二张都 exit 0；最终分支 CI 48927982588 七个作业 attempt 1 全绿）、**§9.5 合并、main CI 与归档**（`12fae1b1`，父 `8439bdcf`、`f69677e9`，推送、`ls-remote` 核过；main CI 48931050239 全绿，各作业照上面的数与映像；归档 `M8-P6-integration-20261212`，主控记 2684 个文件，`archive.py verify` 由 T1 重跑）。**R2**：§9.2 的 M7 列表补 F9 (API) `:83`、F9 (page) `:106`、`:107`、`:145`、`:172` 与 G14 (page) `:69-72`（变异之下没有红或到不了），“发出的一组”改“发出的附件”，偏离 ④ 改为“调用即断言；只提一句名字的仍过得了工具（R7 写明的代价）”。**R4**：§9.2 记一句四个边界（没有前导竖线的表行、目录与设计名不合、§2 另一节不带“用户故事”、`before` 的一项写成列表）——不修。**N3**：M3 的记录加本轮的两种误报红（任何对象上的 `.skip(`、`.fixme(`；§2 里不是故事的表）。
2. **P6 spec**：§4 的 A1–A9 逐个勾上、各带出处；抬头写“已完成”；**N1**：`:147` 的 `E/fixtures/content-files-page.ts:112` 改 `:114`，`:141`、`:199` 的 `f9-comment-assets.spec.ts:14`、`f9-comment-files-page.spec.ts:14` 改 `:16`（T1 以 `git grep -n` 重核，不符以实际为准）。**P6 plan**：抬头写“已完成”。
3. **完成的标记**：`D:525`（§14 的 P6 一行）改“已完成（2026-12-12）”：合并 `12fae1b1`、main CI 48931050239；12 个 Task、修复轮 A 与 B、限定复核交来的由 P7a 的 T1 做。行内改，`wc -l D` 不变。
4. **R1（工具）**：`tools/parity-read.mjs:144` 的 `tokens[k + 2]?.kind === "str"` 只看首个记号，以字面量开头的条件被当成标题。改为：首个参数恰是一个字面量（字符串或模板，替换段不论）、且其后有第二个参数，才算有标题的声明；`:128` 的名字加 `fail`（体内的 `test.fail()` 同类）。`tools/parity-samples.mjs` 的 `SAMPLES` 加五段——四种写法 `test.skip("chromium" === info.project.name, "parked")`、`` test.fixme(`${info.project.name}` === "chromium", "parked") ``、`test.skip("CI" in process.env, "parked")`、`test.fixme("parked: flaky")`，加体内的 `test.fail()`——都是 “a .skip or .fixme the tool does not know”（消息里加 `.fail`）；反例两段：`test.skip("not a story", async () => {})` 照许、`test.skip("X9 (page): …", …)` 仍只报标题的那一句。今天的树照绿、汇总三行与 `A/` 的 `fxb-final-lint-web` 逐字节相同（`git grep -n 'test\.fail('` 先核 `E` 里没有）。
5. **R3（工具，本 spec 定为补样本）**：`JUDGED` 加样本，直到复核者在 `A/probes/rereview-lim/probes-r2.out` 关掉的 18 处检查（规则 4 的五条；`fits` 的 `ui` 与 `command`/`task` 两处；过期的理由；理由不在分母；`lacks` 不符；对没有两版；两版在同一个文件；规则 7 的五条——一节里两次、不认得的键、空的 `why`/`source`、`lacks` 的形状、类或 `until` 二者有一；版本只在 `e2e/stories`）各自单独关掉时 `judges its samples wrongly`；估 8–12 个样本，`parity-samples.mjs` 219 → 不过 330 行。证法照复核者的沙盒：台账脚本 `L/t1-r3-probe.mjs`（拷工具到草稿目录、逐处关、跑），18 处都红（`t1-r3-probe`），今天的树照绿。
6. **N2**：`knip.jsonc:9` 的注释改列四个被导入的模块（`parity-read.mjs`、`parity-lex.mjs`、`parity-samples.mjs`、`phase.mjs`）。
7. **phase**：`tools/keywords.json:2` 的 `"M8/P6"` 改 `"M8/P7"`（`D:444`）；`TP` 的 `until: "M8/P8"` 在 `M8/P7` 之下不到期。
8. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P6 交来的、4.2 基线、4.3 版本与构建、4.4 帮助菜单、4.5 健康检查、4.6 第三方声明、4.7 发布物与镜像、4.8 compose 与冒烟、4.9 工作流、固定与守卫、4.10 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI（含检查运行）、§6 余量、§7 交给 P7b、P7c、P8 与收尾、§8 文档、§9 审查与集成。
- 两个提交：文档（1–3、7、8 与 R2、R4、N1、N3）；工具（4–6）。

### 2.2 基线（T2，只出台账；检查点 0 在其后）

- **名单**：`t2-default-list`（“Total: 639 tests in 220 files”）；`t2-tools`（`make tools BIN_DIR=$PWD/L/bin`）；`t2-docker`（`docker version`、`docker buildx version`：本机 29.10.1 linux/arm64，containerd 的快照器；不起停 Docker Desktop）。
- **构建的底**：`t2-go-build-warm`、`t2-go-build-cold`（今天的 `make build` 的 Go 一步与同一步改成 `CGO_ENABLED=0 -trimpath -ldflags '-s -w'`、空 `GOCACHE` 的秒数；起草：冷 6.0 秒、18 核）——R6 的 CI 增量的本机依据。
- **第三方的普查**（`TN` 的底，§2.6）：`t2-go-modules`——两种架构 `go version -m` 的 `dep`（起草与预检：各 55 个、相同、没有 `=>`），再以 `GOOS=linux GOARCH=<arch> CGO_ENABLED=0 go list -deps -f '{{.Dir}} {{with .Module}}{{.Path}}{{end}}' ./cmd/nerve` 列编进去的包目录：模块根目录与这些包目录里合 §2.6 文件名写法的文件都记下（预检：`aws-sdk-go-v2`、`smithy-go` 各在 `internal/sync/singleflight/LICENSE` 另有一份 BSD-3-Clause）；许可证类型以文本逐个定（粗分 MIT 22–23、Apache-2.0 15–17、BSD-3-Clause 11、MPL-2.0 5——River 与它的四个子模块，起草与预检差在两三个，以文本为准）；`t2-web-licenses`（`pnpm licenses list --prod --json --filter "web..."`：369 个名字、377 个版本；`--filter web` 只列直接依赖，不够）；`t2-web-nofile`（照 §2.6 的写法根目录没有许可证文件的包：47 个——旧写法会漏 `emoji-regex`、`punycode.js` 的 `LICENSE-MIT.txt`、数成 49；其中 `victory-vendor` 的文本在 `lib-vendor/d3-*/LICENSE` 的 13 份，其余 46 个走回落，全是 MIT）；`t2-bundled`（普查的每个包的目录之下、不进嵌套的 `node_modules`，文件名以 `.LICENSE.txt` 结尾或在子目录里另有许可证文件的：预检找到 `rapidoc` 的 `dist/rapidoc-min.js.LICENSE.txt`（捆了 12 个包）、`recharts` 与 `recharts-scale` 的 UMD、`victory-vendor`；构建产物里扫横幅的法子 P3b 已证无效——Vite 去掉了这些注释）。
- **固定的底**：`t2-digests`（`docker buildx imagetools inspect` 读 `gcr.io/distroless/static-debian<N>:nonroot` 与 `postgres:18.<x>` 的多架构索引摘要：`<N>` 取 distroless 当时发布的最新 Debian，`<x>` 取当时最新的 18.x；请求不带项目的信息）；`t2-action-shas`（`git ls-remote --tags https://github.com/actions/<名>`：`checkout`、`setup-go`、`setup-node`、`cache`、`upload-artifact` 取同一大版本里最新的发布，`download-artifact`、`attest-build-provenance` 取最新大版本的发布；附注标签取 `^{}` 剥开的一行，轻量标签没有那一行、取标签本身那一行，两种都记进 `L/t2-pins.txt`）。
- **门禁的前**：`t2-lint-web`、`t2-test-web`（本机秒数）；`t2-margin-dry`（`python3 -I L/p7a-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 `draft-margin-dry` 相同）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`。

### 2.3 版本的来源与构建（T3；P6-1、P6-2，`D` §8.1）

1. **`Makefile`**：`VERSION ?= 0.1.0-dev` 是唯一的默认（注释改：`buildinfo` 没有默认，没注入时报 `unknown`）；新 `COMMIT ?= $(shell git rev-parse HEAD 2>/dev/null)`；`export VERSION COMMIT`。新目标 `check-version`（`build`、`dist`、`image` 的前置）：
   - 先在 Make 一级、**不展开**地看：`VERSION` 的 `$(value VERSION)` 里有 `$`，或 `COMMIT` 来自命令行或环境（`$(origin COMMIT)` 不是 `file`）而 `$(value COMMIT)` 里有 `$`，即以“VERSION（或 COMMIT）里有 Make 的展开：<原值>”停（配方第一行的 `$(if …$(error …))`；命令行与环境来的变量 Make 都按递归展开，`$(touch x)` 会被悄悄展开成空、`$(shell …)` 会被执行——起草在本机 GNU Make 3.81 上试过：这一行在任何展开之前停，`$(shell touch …)` 没有执行）。
   - 再在 shell 里只读导出的变量：正则放进 shell 变量再 `[[ "$$VERSION" =~ $$re ]]`（bash 3.2 与 5 都认），`VERSION` 照 SemVer 2.0.0 的 ERE `^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(\.(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$`；`COMMIT` 为空或 `^[0-9a-f]{40}$`；不合即打印固定的一句（“VERSION 不是语义化版本：<原值>”“COMMIT 不是 40 位小写十六进制：<原值>”）、exit 2。配方里不出现 `$(VERSION)`、`$(COMMIT)` 的字面展开；校验过的值只含 `[0-9A-Za-z.+-]`，之后的 `$(VERSION)` 才无害。
   - `GO_LDFLAGS` 为 `-s -w -X '…buildinfo.version=$(VERSION)' -X '…buildinfo.commit=$(COMMIT)'`，新 `GO_BUILD = CGO_ENABLED=0 go build -trimpath -ldflags "$(GO_LDFLAGS)"`（两者都用递归的 `=`：`:=` 会在读 `Makefile` 时就展开 `$(VERSION)`，早于 `check-version`），`build` 用它；`e2e` 写成 `NERVE_VERSION="$$VERSION" NERVE_COMMIT="$$COMMIT"`。CI 的 `VERSION: 0.0.0-ci.<运行编号>`（`ci.yml:133`）照旧合格，S3 的注入检测不变（P6-1 的第三条）。
2. **`SV/platform/buildinfo/buildinfo.go`**：`var version, commit string`（没有默认；文档注释写两条 `-X`）；`Get` 的 `Version` 为 `version`，空即 `unknown`；`Commit` 为注入的 `commit`，空即 VCS 印记的 `vcs.revision`，再空即 `unknown`；`CommitTime`、`Modified` 照旧只取印记。`fromSettings(version, commit, settings)`。
3. **契约**：`api/modules/instance.yaml` 的 `InstanceInfo.version` 说明加 “`unknown` when the build was given none (a `go run`)”，`commit` 说明改为 “the revision the build was given, else the VCS stamp; `unknown` when it has neither”；`make gen` 的产物（`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`web/packages/api-client/src/schema.gen.ts`、`SV/modules/instance/adapter/http/gen/server.gen.go` 的注释）一并提交。形状不变。
4. **K13 (API)**：新 `ES/release/k13-instance-build.spec.ts`，`K13 (API): GET /api/v0/instance, signed out, reports the version and the commit make build was given`——经类型化的客户端，`version` 等于 `NERVE_VERSION`、`commit` 等于 `NERVE_COMMIT`（两者都先 `toBeTruthy`，消息写明由 `make e2e` 给）。S3 不改（它只核 40 位）。`TP` 的 K13 条目 `lacks` 改 `["page"]`，`why` 改为“P7a 加了接口版（版本与提交，`ES/release/k13-instance-build.spec.ts`）；P7c 加源码地址与帮助菜单的页面版，之后删这一条、进 `pairs` 或照 R10 归类”，仍 `until: "M8/P8"`。默认套件 640 / 221（`L/t3-default-total.txt`）。
5. **README**：“开发环境”一节的“版本号”一条（`:110`）写 `VERSION`、`COMMIT`、校验，与“`bin/nerve` 带 `-s -w`，要以调试器挂上用 `go run` 或自己去掉”（re-119 o6）；`:115-118` 直接跑 Playwright 的命令加 `NERVE_COMMIT=$(git rev-parse HEAD)`。
- **RED**（先写测试）：`Get` 在 `go test`（没有 `-X`）下 `Version` 为 `unknown`（今天 `0.1.0-dev`）；`fromSettings` 的表加四行（版本空 → `unknown`；注入的提交胜过印记；注入为空取印记；两者都无 → `unknown`）；K13 (API) 在今天的 `make e2e` 下因没有 `NERVE_COMMIT` 失败。
- **GREEN 之后**：`t3-version-table`（台账脚本 `L/t3-version-table.sh`，每个值以 `make check-version VERSION=<值>` 跑一次，核退出码、stderr 恰含那一句与原值、哨兵文件 `L/t3-sentinel` 不在）：合格 `0.1.0`、`0.1.0-dev`、`0.0.0-ci.123`、`0.1.0-rc.45`、`1.0.0+build.7` → 0；坏 `0.1.0 x`、`v0.1.0`、`0.1`、`01.2.3`、`0.1.0-01`、`0.1.0;rm`、空串、`0.1.0"x`、`0.1.0'x`、``0.1.0`touch L/t3-sentinel` `` → 2 与 VERSION 那一句；`0.1.0$(touch L/t3-sentinel)`、`0.1.0$(shell touch L/t3-sentinel)`（命令行一次、经环境 `VERSION=… make check-version` 一次——工作流走的就是环境）→ 2 与“Make 的展开”一句；`COMMIT=abc`、大写的 40 位 → 2 与 COMMIT 那一句；`COMMIT='$(shell touch L/t3-sentinel)'` → 2 与 COMMIT 的“Make 的展开”一句。`t3-buildinfo-settings`：`go version -m bin/nerve` 的构建设置有 `CGO_ENABLED=0`、`-trimpath=true`（`-trimpath` 之下 Go 不记 `-ldflags`，re-119 m1；注入由 `nerve version`、K13 (API) 与冒烟证）；`t3-nerve-version`（`bin/nerve version` 以 `nerve 0.1.0-dev commit=<HEAD>` 开头）。
- **变异**：`t3-mut-unknown`（`Get` 不回落 `unknown`）→ 新的 `Get` 一格；`t3-mut-precedence`（印记胜过注入）→ 表的“注入胜过印记”一行；`t3-mut-check`（`VERSION` 的 ERE 换成 `^.*$`）→ 表的坏值都 exit 0、表 exit 1；`t3-mut-commit-check`（`COMMIT` 的 ERE 换成 `^.*$`）→ 两个 COMMIT 坏值；`t3-mut-quote`（`"$$VERSION"` 改回 `"$(VERSION)"`）→ 反引号那一行的哨兵出现（或双引号那一行成了 shell 的语法错、没有那一句）；`t3-mut-make-expand`（删掉配方第一行的 `$(if …$(error …))`）→ `$(shell …)` 那几行的哨兵出现、`$(touch …)` 那一行 exit 0；`t3-mut-k13-commit`（`-X '…commit=$(COMMIT)'` 换成 40 个 `0`）→ K13 (API) 的 `commit` 一句，S3 照过。

### 2.4 帮助菜单的版本与 `package.json` 的版本（T4；B5-2，`D` §7 `:296`、§8.1 `:308`）

1. **`WEB/components/global/version-number.tsx`**：不再导入 `package.json`；`observer`，读 `useInstance().config`（`InstanceWrapper` 之下已载入，没有时不渲染）。文字：版本与提交都知道时 “Nerve v0.1.0 (abc1234)”（提交取前 7 位），提交 `unknown` 时 “Nerve v0.1.0”，版本 `unknown` 时 “Nerve (version unknown)”；键 `build_version`、`build_version_commit`、`build_version_unknown` 中英文同一提交加（中文 “Nerve v{version}”“Nerve v{version}（{commit}）”“Nerve（版本未知）”；插值的写法照 `@nerve/i18n` 的现有用法）；旧键 `version` 若再无读者即删（`git grep` 核）。不加链接（P7c 加“源代码”）。帮助菜单的结构不改（M3-17 不在 M8）。
2. **单测**：新 `version-number.test.tsx`（模拟 `@/hooks/store/use-instance`）：三种文字 × 中英文 + 没有 `config` 时为空。`help-section/root.test.tsx` 今天不经 `StoreProvider` 渲染菜单，`VersionNumber` 改读 store 之后会抛：加一行 `vi.mock("@/hooks/store/use-instance", …)`（给一份 `config`），已有的断言不改（§2.16）。T4 Step 1 另核 `navigation/top-navigation-root.test.tsx` 是否渲染真的菜单，是即同法。
3. **12 个 `package.json`**（`web/apps/web` 与 `web/packages/` 的 constants、editor、hooks、i18n、propel、shared-state、tailwind-config、types、typescript-config、ui、utils）的 `"version": "1.4.2"` 改 `"0.0.0"`（私有、从不发布，网页不再读它；`license` 字段是 P7c 的 M1-3，不动）。锁文件里没有工作区包的版本，`t4-install`（`pnpm install --frozen-lockfile`）证锁文件不变。
4. **关键词** `web-package-json-import`：`files` `^web/apps/web/(?:app|core)/.*\.[jt]sx?$`；`content` 挡 `from "…package.json"` 与 `import("…package.json")`；样本 hit 三条（`import packageJson from "package.json";`、`import { version } from "../../package.json";`、`await import("package.json")`），miss 两条（`from "package-json-utils"`、注释里的 `package.json`），`files` 的 hit/miss 各一。
- **RED**：新单测（今天显示 `Version: v1.4.2`）。**变异**：`t4-mut-full-commit`（提交不截）→ 带提交的两格；`t4-mut-no-unknown`（版本 `unknown` 也走 “Nerve v…”）→ 那两格；`t4-mut-pkg-import`（加回 `import packageJson from "package.json";`）→ `node tools/keywords.mjs` 报 `web-package-json-import`。

### 2.5 `nerve healthcheck`（T5；`D` §8.2、§6.4 `:288`）

1. **`BS/healthcheck.go`**（新）：`Healthcheck(ctx context.Context, cfg config.Config) error` 以 3 秒调内部的 `readyCheck(ctx, addr string, timeout time.Duration) error`。地址取 `cfg.Server.Addr`：主机空或 `0.0.0.0` → `127.0.0.1`，`::` → `::1`，别的照用；向 `http://<主机:端口>/readyz` 发一次 GET：`http.Client{Timeout: timeout}`，`Transport` 不读代理的环境变量（`Proxy: nil`），不跟随重定向（3xx 即未就绪）；200 → `nil`，否则带状态码或拨号错误的 error。不建连接池、模块、HTTP 服务、限流、任务与 `outbound`。
2. **命令**：`cmd/nerve/commands.go` 加 `newHealthcheckCommand(load)`（`healthcheck`，`cobra.NoArgs`），载入同一份生效的配置、调 `bootstrap.Healthcheck`；失败经 `run` 的路径打印 `nerve: not ready: …`、exit 1。
3. **archtest**：`SV/archtest/composition_test.go` 的表加 `Healthcheck` 一行——必须到达 `readyCheck`，不得到达连接池的构造与 `issue.Provide`，另受 `composesMore` 的通则；文件头的说明加一句。
- **测试**：`BS/healthcheck_test.go`（纯单元，`httptest`）：地址映射一张表（`:8080`、`0.0.0.0:8080`、`[::]:8080`、`127.0.0.1:9000`、`localhost:8080`）；200 → `nil`；503、302（目标答 200）→ error；关掉的端口 → error；设了 `HTTP_PROXY`（指向一个记下请求的 `httptest`）照直连、代理收不到；一个不回答的 `httptest` 以 50 毫秒调 `readyCheck`，在 1 秒之内返回 error（外层另有 2 秒的 ctx 兜底）。`cmd/nerve/main_test.go`：`TestServeUntilCancelled` 在就绪之后跑一次 `healthcheck` → 0；新 `TestHealthcheckNotReady`：`NERVE_SERVER__ADDR` 指向没有监听的端口 → 1、stderr 含 `not ready`。顶层的新 bootstrap 测试一个（落哪一路以 `L/shard-of.py` 记），毫秒级。
- **变异**：`t5-mut-any-status` → 503 一格；`t5-mut-follow` → 302 一格；`t5-mut-proxy`（`Proxy: http.ProxyFromEnvironment`）→ 代理一格；`t5-mut-host`（`0.0.0.0` 照用）→ 映射表那一行；`t5-mut-timeout`（`readyCheck` 不设 `Timeout`）→ 不回答的那一格；`t5-mut-pool`（`Healthcheck` 里调一次连接池的构造）→ archtest 的 `Healthcheck` 一行。

### 2.6 `THIRD_PARTY_NOTICES` 的生成（T6；`D` §8.6 `:340`）

**文件**：新 `tools/notices.mjs`（入口：参数、输出、退出码）、`tools/notices-read.mjs`（读 Go 与前端、登记的核、SPDX 表达式的判定）、`tools/notices-samples.mjs`（自检的样本）、`TN`（登记）、`tools/notices-texts/MIT.txt`（回落要用的标准文本，`<copyright>` 占位；今天的回落全是 MIT）。只用 Node 的内置模块（`node:fs`、`node:path`、`node:child_process`、`node:crypto`），每个文件 400 行以内。`knip.jsonc` 根的 `entry` 加 `tools/notices.mjs`。

**用法**：`node tools/notices.mjs <程序>=<输出> [<程序>=<输出> …]`（`make dist` 两种架构一次调用）。先跑自检的样本（不符即 `notices: judges its samples wrongly`、exit 1），再：
1. **许可证文件的写法**：文件名合 `^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE)([-.][A-Za-z0-9.-]+)?$`（不分大小写；认 `LICENSE-MIT.txt`、`LICENSE.md`、`NOTICE.txt`）。
2. **Go 一半**：在 `server/` 里跑 `go version -m <程序>`，取 `dep` 行（有 `=>` 的替换即失败）；工具链的版本要等于 `go env GOVERSION`；再照程序的 `GOOS`、`GOARCH` 跑 `go list -deps -f '{{.Dir}} {{with .Module}}{{.Path}}{{end}}' ./cmd/nerve`，得编进去的包目录。每个模块要的文件 = 模块根目录里合写法的文件，加编进去的包目录里合写法的文件（相对模块根的路径，例如 `internal/sync/singleflight/LICENSE`）。**判定**：`TN.go[<模块路径>]` 要有，`license` 是一个 SPDX 表达式，`files` 的相对路径与 sha256 恰等于取到的（多、少、变都失败，消息写模块、文件与两个哈希）；登记里有而两个程序都没有的模块即过期。**标准库**：`go env GOROOT` 的 `LICENSE`，`TN.std` 同法登记。输出里每个 Go 模块另带一行来处 “source: https://<模块路径>（<版本>）”（MPL-2.0 §3.2 要告知可执行形式的接收者怎样取得源码：River 与它的四个子模块，re-119 m11）。
3. **前端一半**：在根目录跑 `pnpm licenses list --prod --json --filter "web..."`（`web/apps/web` 与它依赖的工作区包的生产依赖，含只在构建或服务端渲染时用的；工作区包自己不在列）。它是**随构建主机略有不同的超集**（例如 `@tailwindcss/oxide-<平台>`、`lightningcss-<平台>`），发布物以 runner 上生成的为准（§2.12），本机的只作开发时的核对。`license` 取包自己的 `package.json` 字段；文本取包目录根上合写法的文件；根上没有而更深处（不进嵌套的 `node_modules`）有的，取那些（今天只有 `victory-vendor` 的 13 份）；都没有的包要有 `TN.web.fallback`（键是名字或 `@scope/*`，值是版权行；只许单个 SPDX、且 `notices-texts/` 里有它的文本），回落登记里没有对应包的即过期。
4. **捆绑的**（re-119 I2）：普查的每个包目录之下（不进嵌套的 `node_modules`）文件名以 `.LICENSE.txt` 结尾的，每个都要在 `TN.web.bundled` 里：一条 = 宿主包、包里的文件、它的 sha256、它列的包（名字、版本、SPDX）与一句来处；工具原样附上那个文件，哈希不符（宿主升级）即失败，宿主不在列即过期，列的包逐个过允许表。今天：`rapidoc` 的 `dist/rapidoc-min.js.LICENSE.txt`（12 个包：`@lit/reactive-element` 2.1.2、`lit` 3.3.3、`lit-element` 4.2.2、`lit-html` 3.3.3 为 BSD-3-Clause，`@scalar/helpers` 0.17.1、`@scalar/json-magic` 0.19.0、`@scalar/openapi-parser` 0.29.21、`@scalar/openapi-upgrader` 0.4.8、`marked` 18.2.0、`microlighter` 2.2.0 为 MIT，`github-slugger` 2.0.0、`yaml` 2.9.1 为 ISC；网页导入的就是 `dist/rapidoc-min.js`，P3b 记录 `:282`）；`recharts`、`recharts-scale` 的 UMD 构建（网页不导入 UMD：登记它的文件与哈希、`packages` 为空、写明“不进程序”）。另一条手登的：`@tailwindcss/typography`（MIT，在 `web/apps/web` 的 `devDependencies`，由 `styles/globals.css` 的 `@plugin` 引入，它的样式定义进了产出的 CSS，re-119 m10）：宿主是它自己、文件是它包里的许可证文件、哈希照钉。
5. **允许表**：`TN.allowed` 是 SPDX 标识与一句理由：MIT、ISC、BSD-2-Clause（`entities`）、BSD-3-Clause、Apache-2.0、MPL-2.0（编进程序的是 River 的五个模块——文件级的 copyleft：随发布附文本、并告知源码的取处，第 2 项的来处一行；前端清单里的 `lightningcss` 只在构建时用）、0BSD（`tslib`，进程序）、Unlicense（`isbot`，只在构建与服务端渲染时用）、Python-2.0（`argparse`，只有 `markdown-it` 的命令行引它）、OFL-1.1（三个字体包，随程序分发）、AGPL-3.0-only（`@makeplane/propel`，与本项目同一许可证）——即今天 Go 与前端普查里出现的全部，没有多列；理由一句写它是谁的、进没进程序（§7 的告知）。表达式：`OR` 至少一支允许、`AND` 每支都允许、括号照读，带 `WITH` 的一律不允许（今天没有）。不允许的即失败，消息写包、版本、表达式（`D:340`）。
6. **输出**：纯文本、按名字与版本排序：开头一段说明（这是什么、由什么生成、与 `NOTICE`、`LICENSE` 的关系；网页一节是“web 的生产依赖，含只在构建时用的，随构建主机略有不同”）；然后“Go 标准库”“Go 模块（编进 nerve）”“web 的生产依赖”“捆绑在别的包里的”四节，每项一行“名字 版本 — SPDX”，后接各文件的全文。两种架构各一份。**不印任何绝对路径**（pnpm 的 JSON 带 `paths`、模块缓存在本机的家目录下：工具只印相对的文件名；re-119 m12、o5）。
- **自检的样本**（`notices-samples.mjs`）：SPDX 判定十条（单个允许/不允许、`OR` 一支允许、`AND` 一支不允许、括号、`WITH`、空串、未知标识）；登记的判定九条（缺模块、哈希不符、多一个文件、包目录里的嵌套文件未登、过期的 Go 登记、缺回落、回落写成表达式、过期的 `bundled`、`.LICENSE.txt` 未登）；`go version -m` 的两条（有 `=>`、工具链与 `GOVERSION` 不等）；转义两条（大写的路径、`!`）；输出一条（含 `/Users/…` 或模块缓存路径的输入，输出里没有绝对路径）。
- **本机**：`t6-notices`（对 T2 的两个草稿程序各写一份到 `L/`，数写台账：每节多少项）；`t6-diff-arch`（两份的差，写台账）；`t6-no-abs`（输出里没有 `/Users/`、`/home/` 与 `go env GOMODCACHE` 的前缀）。
- **变异**：`t6-mut-allow-any`（判定恒为允许）→ 样本；`t6-mut-hash`（不比哈希）→ 样本；`t6-mut-go-missing`（删 `TN.go` 里一个模块）→ 真跑 exit 1、点名它；`t6-mut-go-nested`（删 `aws-sdk-go-v2` 的嵌套文件那一条）→ 点名它；`t6-mut-go-hash` → 点名模块与两个哈希；`t6-mut-disallowed`（`allowed` 删 `OFL-1.1`）→ 点名三个字体包；`t6-mut-fallback`（删 `@tiptap/*` 的回落）→ 点名那 33 个；`t6-mut-bundled-hash`（`rapidoc` 那一条的哈希改一位）→ 点名它。

### 2.7 根目录的 `NOTICE`（T7；`D` §8.6 `:341`，由 P7c 移来，§3 R4）

内容照 `D:341` 与 re-119 o8：Nerve 自己的一行（“Copyright © 2026 OpenNerve”，AGPL-3.0-only，源码在 `https://github.com/open-nerve/NerveProject`）；Plane 的版权（“Copyright (c) 2023-present Plane Software, Inc. and contributors”）与 AGPL-3.0（根目录 `LICENSE` 与 Plane 的 `LICENSE.txt` 同字节，M0 对抗评审）；Nerve 的修改说明集中在仓库的 `docs/v0/frontend-changes.md`（写成仓库里那份文件的地址，包里读到的人没有这个文件），日期见 git 历史；品牌素材的来源在 `web/apps/web/app/assets/brand/SOURCES.md`（同写地址）；常见密码名单的 OGL v3.0 声明（README“版权”一节那一段，原样搬来，README 改为指向 `NOTICE`）；第三方的版权与许可证在随发布物的 `THIRD_PARTY_NOTICES`（由 `make dist` 生成，不入库）。README“版权”一节加一句指向 `NOTICE`。纯文本，英文在前、中文在后，不超过 60 行。

### 2.8 `make dist`：两种架构的发布物（T7；`D` §8.1 `:306-307`）

- 新目标 `dist`（前置 `check-version` 与 `build`）：`rm -rf dist`；对 `amd64`、`arm64`：`cd server && GOOS=linux GOARCH=<arch> $(GO_BUILD) -o ../dist/nerve_<v>_linux_<arch>/nerve ./cmd/nerve`；`cp LICENSE NOTICE` 进同一目录；`node tools/notices.mjs` 一次写两份 `THIRD_PARTY_NOTICES`；再以新的 `tools/pack-release.py`（只用 Python 的标准库 `tarfile`、`gzip`、`hashlib`；runner 与本机都有 `python3`，冒烟也用它）打两个包并写 `SHA256SUMS`：每个包一个顶层目录 `nerve_<v>_linux_<arch>/`、恰四个文件，成员的 uid/gid 为 0、用户名与组名为空、`nerve` 0755、其余 0644（GNU tar 与 bsdtar 的写法不同，runner 上打的包不能带 runner 的 uid 1001，re-119 m8）；`SHA256SUMS` 两行（`<hash>  <文件名>`，`sha256sum -c` 读得懂）；`mkdir -p dist/image-files`（镜像要的空目录，§2.9）。`.gitignore` 加 `/dist/`。不宣称可复现（`D:306`）。
- **本机**（`t7-dist`，`VERSION=0.0.0-local.1`）：`t7-tar-list`（`tar -tvzf`：两个包各恰四个文件、在顶层目录里、属 `0/0`、权限照上）；`t7-sums`（`shasum -a 256 -c SHA256SUMS`）；`t7-elf`（`python3` 读 ELF 头：本架构的 `e_machine`、没有 `PT_INTERP`；另记 `file` 的一行）；`t7-go-settings`（`go version -m` 两个程序：`GOOS=linux`、各自的 `GOARCH`、`CGO_ENABLED=0`、`-trimpath=true`）；`t7-notices`（两份 `THIRD_PARTY_NOTICES` 非空、与单独跑工具的输出相同）。
- 变异与永久的守卫在 T10 的冒烟（它核包的内容、属主、校验和、静态与架构）。

### 2.9 镜像（T8；`D` §8.2 `:312`）

- **`deploy/Dockerfile`**：`FROM gcr.io/distroless/static-debian<N>:nonroot@sha256:<索引摘要>`（T2 定，注释写怎样更新指向 README“维护”）；不写 `# syntax=`（它会从 Docker Hub 拉 `docker/dockerfile`）；`ARG TARGETARCH`、`ARG VERSION`；`COPY --chown=0:0 --chmod=0755 nerve_${VERSION}_linux_${TARGETARCH}/nerve /nerve`；同目录的 `LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES` 拷到 `/licenses/`；`COPY --chown=65532:65532 image-files /var/lib/nerve/files`；`ENV NERVE_ENV=prod NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files`；`EXPOSE 8080`；`USER 65532:65532`；`HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 CMD ["/nerve", "healthcheck"]`（`--start-interval` 要 Docker 25 以上，x64 runner 是 28.0.4）；`ENTRYPOINT ["/nerve"]`、`CMD ["serve"]`；OCI 标签 `org.opencontainers.image.source`（仓库地址：GHCR 以它把包关联到仓库，§15 K）、`.version`、`.revision`、`.licenses=AGPL-3.0-only`。**不变式**（re-119 o5、m17 c）：构建上下文是 `dist/`，不是仓库根——令牌、`.git` 与签名密钥都进不了镜像的层。
- **`make image ARCH=<amd64|arm64>`**（前置 `check-version`；`ARCH` 不是这两个即 exit 2；要先 `make dist`）：`docker build --platform "linux/$$ARCH" -f deploy/Dockerfile --build-arg VERSION="$$VERSION" --label …revision="$$COMMIT" -t "nerve:$$VERSION-$$ARCH" dist`，再 `docker save -o dist/nerve_<v>_linux_<arch>.image.tar …`。只有 `COPY`、没有 `RUN`，另一种架构的镜像不需模拟即可建（§3 R11），用 Docker 默认的构建器（构建不从 Docker Hub 拉任何镜像，`D:312`）。
- **本机**（`t8-image-arm64`、`t8-image-amd64`）：`t8-inspect`（两个：`Os`/`Architecture`、`User` `65532:65532`、`Env` 两条、`Healthcheck.Test` 恰 `["CMD","/nerve","healthcheck"]`、`Entrypoint`、`Cmd`、标签）；`t8-files`（arm64：`docker create` 之后 `docker cp <c>:/licenses -` 恰三个文件，`/etc/ssl/certs/ca-certificates.crt` 与 `/usr/share/zoneinfo/UTC` 在（`D:312` 的“P7a 核实”），`/var/lib/nerve/files` 属 65532）；`t8-pulls`（构建日志里拉的只有 `gcr.io/distroless`）。amd64 的镜像本机只建、不跑。

### 2.10 示例 compose（T9；`D` §8.2 `:313`）

- **`deploy/compose.yaml`**（`name: nerve`）：`db`——`postgres:18.<x>@sha256:<索引摘要>`（T2 定；冒烟读这一行，摘要只写一处），`POSTGRES_USER`/`POSTGRES_DB` 为 `nerve`，口令取 `${NERVE_DB_PASSWORD:?…}`（不写死；注释写它拼进连接地址，只用字母与数字，免得 `@`、`/`、`:` 要转义），`POSTGRES_INITDB_ARGS: --encoding=UTF8 --locale=C.UTF-8`，卷挂 PG18 镜像的 `/var/lib/postgresql`，`pg_isready` 健康检查，不对外开端口；`migrate`——同一镜像 `${NERVE_IMAGE:-ghcr.io/open-nerve/nerve:0.1.0}`（§15 K），`command: ["migrate", "up"]`、`restart: "no"`，等 `db` healthy；`nerve`——同一镜像，等 `migrate` `service_completed_successfully` 与 `db` healthy，端口 `"${NERVE_BIND:-127.0.0.1}:${NERVE_PORT:-8080}:8080"`（前面有反向代理，nerve 自己不对外；注释写怎样放开），文件卷挂 `/var/lib/nerve/files`，签名密钥以 compose 的 `secrets:` 只读挂到 `/run/secrets/nerve-signing-key` 并设 `NERVE_AUTH__JWT__PRIVATE_KEY_FILE`，`stop_grace_period: 45s`（`D:313`），`restart: unless-stopped`。注释写：生成密钥、挂入之前 `chown 65532:65532` 并保持 `600`、反向代理与 `server.trusted_proxies`、摘要怎样更新（README“维护”）。README 的安装步骤是 P7b 的（§5）。
- **本机**（台账脚本 `L/compose-run.sh <version>`，T9 写：`NERVE_IMAGE=nerve:<v>-arm64`、项目名 `nerve-p7a-compose`、`NERVE_PORT` 取一个空闲端口、临时目录里的密钥与口令）：`t9-config`（`docker compose config -q`：不给口令时以那句话失败，给了即过；输出里 `nerve` 的 `depends_on` 两个条件、端口绑 `127.0.0.1`）；`t9-compose-run`（`up -d`，等 `nerve` 的 `healthy`——`--wait` 遇到跑完就退出的 `migrate` 各版 Compose 处理不同，T9 先核本机的，不行即自己等；→ `docker compose run --rm nerve users create …` → 经接口 `login` → `createWorkspace` → 再读回 → `docker compose stop` 在 45 秒内、`nerve` 退出码 0 → `down -v`）。没有永久的守卫（K14 的两版在 P7b，§3 R10）。

### 2.11 冒烟（T10；K14，`D` §8.7 作业 2、§15 B3）

**`deploy/smoke.sh <dist 目录> <arch> <version> <commit>`**（POSIX sh；要 `docker`、`curl`、`tar`、`sha256sum` 或 `shasum`、`python3`——GitHub 的两种 runner 与本机都有；不用 `file` 与 `openssl`，arm 的映像清单没有列它们，re-119 o10）。名字一律带 `nerve-smoke-<随机>` 前缀，自建一个同名的 Docker 网络，`trap` 只删这些容器与这个网络。自己的输出每行以 `smoke: <步>: ` 开头（过了的一步写 `ok` 与它核到的：包名、ELF 的机器与 static、程序走了哪一条路、`nerve version` 的一行、`/instance` 的版本与提交、镜像的平台；不合的写 `FAILED` 与原因），GitHub 的日志由 `L/ci-summary.py` 摘这些行。依次，任一步不合即打印那一步、exit 1：
1. **包**：`SHA256SUMS` 里这个包的一行核得过；包里恰 `nerve`、`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES`（在顶层目录里，`tar -tvzf` 的属主 `0/0`、`nerve` 0755、其余 0644）；解到临时目录；`python3` 读 ELF：`e_machine` 是本架构、没有 `PT_INTERP`（静态）。
2. **Postgres**：镜像取 `deploy/compose.yaml` 里 `db` 的那一行；在冒烟的网络上起、别名 `db`，另把 5432 发布到 `127.0.0.1` 的随机端口；`pg_isready` 等就绪；两个库（程序一个、镜像一个）。
3. **程序**（“只配 Postgres 即可运行”）：Linux 且本机架构相符时直接在主机上跑（走发布到 `127.0.0.1` 的端口），否则（本机 Apple 芯片跑 linux 的程序）在 `Dockerfile` 的同一个基础镜像里挂进去、接在冒烟的网络上跑（走别名 `db`；脚本打印走了哪一条，§3 R9）。环境只给 `NERVE_ENV=prod`、库地址、签名密钥（`python3` 以 Ed25519 的 PKCS#8 固定前缀 `302e020100300506032b657004220420` 加 32 个随机字节写成 PEM；`nerve` 起时自己验它）、文件目录与 `NERVE_SERVER__ADDR`；`nerve version` 以 `nerve <version> commit=<commit>` 开头；`nerve migrate up`；`nerve users create --email smoke@example.test …`（口令经 stdin）；`nerve serve` 起在后台，60 秒内 `/readyz` 200；`GET /api/v0/instance` 的 `version`、`commit` 恰等于参数；`nerve healthcheck` exit 0；`SIGTERM` 之后 45 秒内退出 0。
4. **镜像**：`docker load -i <dist>/nerve_<v>_linux_<arch>.image.tar`；`inspect` 的 `Os/Architecture` 恰 `linux/<arch>`（re-119 m7）、`User` 为 `65532:65532`、`Env` 有 `NERVE_ENV=prod`、有健康检查；`/licenses` 恰三个文件（`docker create` + `docker cp`）；签名密钥照 README 与 compose 的话 `chown 65532:65532` 并 `chmod 600` 后只读挂入（Linux 上 `sudo -n` 可用时；本机 Docker Desktop 的挂载不保留属主，改 `0644` 并打印这一偏离，§3 R9）；同一镜像接在冒烟的网络上跑 `migrate up`，再 `docker run -d` 跑 `serve`（端口只发布到 `127.0.0.1`）；120 秒内 `State.Health.Status` 为 `healthy`；`/api/v0/instance` 的版本与提交同上；`docker stop -t 45` 之后退出码 0。
- **本机**（`t10-smoke-arm64`：T7、T8 的 arm64 产物，一套容器）。
- **变异与反例**（各自之后重跑 `make dist`/`make image` 还原产物）：`t10-wrong-version`（不是对文件的改动：以 `0.0.0-local.2` 调，一张期望 exit 1 的收据，失败在 `nerve version` 一步）；`t10-mut-notice`（`tools/pack-release.py` 打包时略过 `NOTICE`；镜像照建——它从包目录拷）→ 包的内容一步；`t10-mut-owner`（`pack-release.py` 不改属主）→ 属主一句；`t10-mut-sums`（`pack-release.py` 写校验和的算法换成 `sha1`）→ 校验和一步；`t10-mut-root`（`Dockerfile` 的 `USER` 改 `0:0`）→ 镜像的用户一步；`t10-mut-health`（`HEALTHCHECK` 的命令改 `["/nerve", "healthz"]`）→ 等 `healthy` 一步；`t10-mut-platform`（`make image` 的 `--platform` 写死成 `linux/amd64`，以 `ARCH=arm64` 调）→ 架构一句（在跑之前）。`CGO_ENABLED=0` 去掉的变异本机做不成（交叉编译 cgo 要 C 的交叉编译器），静态一步由 GitHub 上的检查运行的日志证（§2.12）。

### 2.12 `release-build.yml` 与 P7a 怎样在 GitHub 上验证（T12；`D` §8.7 作业 1–2，§15 K 的 (A′)）

**GitHub 的事实**（读公开文档，请求不带项目的信息；re-119 §4.2 复核并补）：
- `workflow_dispatch`：“This event will only trigger a workflow run if the workflow file exists on the default branch.”——分支上新加的工作流在合并之前不能手动触发。
- `push`：“… This includes workflows that are not merged into the default branch.”同时用 `branches` 与 `paths` 时两者都满足才跑；“If you define only `tags`/`tags-ignore` or only `branches`/`branches-ignore`, the workflow won't run for events affecting the undefined Git ref.”**`paths` 按每次推送的差算**：“Pushes to existing branches: A two-dot diff compares the head and base SHAs directly with each other.”“Pushes to new branches: A two-dot diff against the parent of the ancestor of the deepest commit pushed.”“If there are no files changed, the workflow will not run.”
- 引用不存在的 Environment：“Running a workflow that references an environment that does not exist will create an environment with the referenced name. … the newly created environment will not have any protection rules or secrets configured.”——所以验证的运行里不能有任何作业引用 `release`（§3 R3）。改 Environment 的接口要 Administration 的写，工作流的令牌没有。
- 并发组：“concurrency group names must be unique across workflows to avoid canceling in-progress jobs or runs from other workflows”。
- 运行的上限：35 天，“This period includes execution duration, and time spent on waiting and approval.”（Actions limits）
- 不可信的输入：“set the value of the expression to an intermediate environment variable”（安全使用参考）。
- 公开仓库的 arm64 托管 runner：`ubuntu-24.04-arm`，4 vCPU、16 GB、14 GB SSD；x64 的映像 20261129.29.1 是 Docker 28.0.4、Compose 2.38.2、默认 Node 22；arm 的映像列 Docker、Compose、Buildx、`gh`、Node、Python、`curl`。

**`RB`**：
- **触发**：`workflow_call`（输入 `version`：必填；`upload`：布尔，默认 `false`；`retention-days`：数字，`upload` 时必给）；`workflow_dispatch`（输入 `version`，可空；**没有** `upload`——手动的检查运行不上传）；`push`：`branches: ["**"]`（不含标签：标签由 `RL` 调它；路径过滤对标签本来不算）与 `paths`：`.github/workflows/release-build.yml`、`.github/workflows/release.yml`、`deploy/Dockerfile`、`deploy/compose.yaml`、`deploy/smoke.sh`、`tools/notices*`、`tools/notices-texts/**`、`tools/pack-release.py`、`NOTICE`、`LICENSE`、`Makefile`、`.node-version`、`package.json`、`server/go.mod`、`server/go.sum`、`pnpm-lock.yaml`（re-119 m18；`deploy/` 下开发与测试的文件不列）。
- **并发**：`group: ${{ github.ref == 'refs/heads/main' && format('release-build-main-{0}', github.run_id) || format('release-build-{0}-{1}', github.workflow, github.ref) }}`、`cancel-in-progress: true`（组名不与 `ci.yml` 相撞；被 `RL` 调用时 `github.workflow` 是调用者的名字，自然分开；`RL` 自己不设同名的组）。顶层 `permissions: contents: read`。
- **值的传法**（re-119 I3）：`inputs.*`、上游作业与步骤的输出一律经 `env:` 进脚本、在 shell 里加双引号；`run:` 里不写这些 `${{ }}`（`github.sha`、`github.run_number`、矩阵的字面量可以）。版本：`INPUT_VERSION` 空则 `0.0.0-check.<运行编号>`；提交：`github.sha`；都交 `make` 校验。
- **`check`**（`if: ${{ !inputs.upload }}`；矩阵 `{arch: amd64, runner: ubuntu-24.04}`、`{arch: arm64, runner: ubuntu-24.04-arm}`，`fail-fast: false`，`timeout-minutes: 30`）：checkout（`persist-credentials: false`）、setup-go（`go-version-file`、**`cache: false`**：三次 Go 构建本来就冷，免得与 `ci.yml` 抢同一个缓存键、存下对测试没用的静态对象，re-119 m3）、setup-node、corepack、pnpm 存储的缓存（与 `ci.yml` 同键，以 `actions/cache/restore`——同一个仓库、同一个 SHA——只还原，由 `ci.yml` 的作业存）、`pnpm install --frozen-lockfile`、`make dist`、`make image ARCH=<本架构>`、`sh deploy/smoke.sh dist <本架构> "$VERSION" "$COMMIT"`。**不上传任何东西**。
- **`build`**（`if: ${{ inputs.upload }}`；`ubuntu-24.04`，`timeout-minutes: 30`）：同上的构建、两个 `make image`；上传一个制品 `release`（两个包、`SHA256SUMS`、两个镜像档案），`retention-days` 取输入。**`smoke`**（`if: ${{ inputs.upload }}`；`needs: build`；同一矩阵，`timeout-minutes: 15`）：checkout、下载制品、`sh deploy/smoke.sh dist …`——冒烟的就是将要发布的那一份。
- 不引用任何 Environment、没有写权限、不登录、不推、不发布；每个 `uses:` 按 SHA（§2.15 的规则守）。

**代价**（§15 K，照实）：arm 的 runner 上要多一次前端构建；检查运行验的不是发布的全路（一次构建、上传、下载、冒烟上传的那一份），全路第一次跑是 P8 的预演；检查运行是新的、自动运行的工作流，红了不挡合并，主控此后每段要多看一个。

**P7a 的验证**（§3 R2，主控的裁定照 re-119 I1）：
- 一次推送有没有检查运行，由 `paths` 对这次推送的差定：主控推送之前以 `python3 -I L/rb-expected.py <上次推送的 SHA> <本次的 SHA>`（读 `RB` 的 `paths`、对 `git diff --name-only` 的两点差，第一次推送新分支取与 main 的合并基）算出、记台账，有才等（`sh L/wait-run.sh <分支> <全 SHA> release-build.yml`）。分支 CI 1（T12 之后，re-119 o9）是这个分支的第一次推送，必有；之后只改文档或 Go、网页的推送（分支 CI 2、多数修复轮）通常没有。
- 核：两个 `check` 都绿、各自的 runner 标签与架构、冒烟日志里 ELF 一行（静态、架构）、`/instance` 的版本 `0.0.0-check.<n>` 与提交；同一个提交上只有 `CI` 与 `release-build` 两个运行、**没有 `release.yml` 的**（既证它没跑，也证 GitHub 读得进它：坏的工作流会在每次推送留一个失败的运行，re-119 o11）。
- **P7a 的完成标记是合并之后 main 上的那一次检查运行绿**（合并的推送差含全部改动，必起）。它红了：已在 main 上，修在新分支、再合并；连续两次不绿报负责人。最终候选相对上一次绿的检查运行若改了会影响发布物的东西（`server/`、`web/`、`api/`），`SR` §9 写明“合并前未在 GitHub 上复验，以 main 的那次为准”。
- 本段**不运行 `RL`**、不引用 `release`、不建发布与草稿、不推镜像、不做来源证明、不上传制品。触发的都是主控的推送；本段不需要 `gh workflow run`。

### 2.13 `release.yml` 与 Environment 的闸（T13；`D` §8.7 作业 4、预演、失败的规则）

- **触发**：`push: tags: ["v*.*.*"]`；`workflow_dispatch`（预演，输入 `base`：**必填、没有默认**，误把 `release-build.yml` 敲成它时提交就被拒）。顶层 `permissions: contents: read`。所有 checkout 写 `persist-credentials: false`。值照 §2.12 的传法。
- **`version`**：标签 → `REF_NAME` 经 `env:` 进来，去掉 `v`、要恰 `^[0-9]+\.[0-9]+\.[0-9]+$`（发布标签不带预发布段），并要在 main 的历史上（checkout 以 `fetch-depth: 0` 取全历史，`git merge-base --is-ancestor "$GITHUB_SHA" origin/main`；`D:356` 的次序是“在②上推”）；预演 → 要在 `refs/heads/main` 上，`BASE` 要恰 `X.Y.Z`，版本 `<base>-rc.<运行编号>`（`D:352`、§15 B2）。
- **`build`**：`uses: ./.github/workflows/release-build.yml`，`with: {version, upload: true, retention-days: 35}`——35 天是 GitHub 一次运行的上限（含等待与批准）：负责人哪天批，制品都还在，不会出现“构建绿了、发布取不到制品、只能整次重跑、发的不是等过批准的那份”（re-119 I5）。P7c 在其后接内存实测的作业。
- **`gate`**（`needs: build`；`ubuntu-24.04`；`permissions: {actions: read, contents: read}`）：checkout、按 SHA 的 setup-node（`.node-version`，不靠 runner 默认的 Node 22），`node tools/release-gate.mjs`：以 `GITHUB_TOKEN` 读 `GET /repos/<仓库>/environments/release`（10 秒期限），只有 `protection_rules` 里有 `type: required_reviewers` 且 `reviewers` 至少一个才 exit 0；404、没有这条规则、审批人为空、超时或网络错误、别的 HTTP 错误或读不懂即 exit 1，消息说是哪一种、并说“设好 Environment release 的必须审批人之后重跑”。误推的标签让 GitHub 自动建出一个空的 `release` 时，闸照样不过（re-119 o2）。
- **`publish`**（`if: ${{ github.event_name == 'push' }}`；`needs: [version, build, gate]`；`environment: release`；`permissions: {contents: write, packages: write, id-token: write, attestations: write}`；`timeout-minutes: 20`）：下载制品、核 `SHA256SUMS`；发布说明取 `docs/release-notes/v<X.Y.Z>.md`（P7b 写；没有即失败）；`gh release create "v$VERSION" --verify-tag` 带两个包与 `SHA256SUMS`；`docker login ghcr.io`（`GITHUB_TOKEN`）、`docker load` 两个档案、推 `ghcr.io/open-nerve/nerve:<X.Y.Z>-amd64`、`-arm64`，`docker buildx imagetools create -t ghcr.io/open-nerve/nerve:<X.Y.Z>` 合多架构的清单——每版恰这三个标签，没有 `latest`（§15 K）；`attest-build-provenance` 对两个包与镜像（`push-to-registry: true`）。镜像名写在一处（`env: IMAGE`，写死本组织，fork 里的运行推不进来，re-119 o12）。
- **`rehearse`**（`if: ${{ github.event_name == 'workflow_dispatch' }}`；`needs: [version, build, gate]`；`environment: release`；`permissions: {contents: write}`——**只有这一项**，它没有权限推镜像与做来源证明，不靠步骤上的 `if`，re-119 m17 b；`timeout-minutes: 10`）：下载制品、核校验和；`gh release create "v$VERSION" --draft --prerelease --target "$GITHUB_SHA"` 带同样的附件，发布说明取 `<base>` 的那份。`D:351` 的“写权限只在这一个作业”随之改为发布与预演两个作业（预演只有 `contents: write`）。
- 失败的规则照 `D:353`（不删、不移、不重打标签），写在文件头的注释里。
- **本段不运行 `RL`**。P8 在负责人冒烟与放行、设好 Environment 的审批人之后第一次以预演跑它。
- **`tools/release-gate.mjs`**（只用 Node 24 的内置模块；`knip.jsonc` 加入口）：纯函数 `judge(status, body)` 与样本：404、200 而没有规则、只有 `wait_timer`、`required_reviewers` 而 `reviewers: []`、一个用户、一个团队、读不懂的正文、500、超时与网络错误；`--self-check` 只跑样本。`Makefile` 的 `lint-web` 在 `node tools/parity.mjs` 之后加 `node tools/release-gate.mjs --self-check`（说明与帮助文字各加半句）。
- **变异**：`t13-mut-gate-404`（404 当作通过）→ 样本；`t13-mut-gate-empty`（不看 `reviewers` 是否为空）→ 样本；`t13-mut-gate-any-rule`（任何规则都算）→ 只有 `wait_timer` 的样本；`t13-mut-gate-network`（网络错误当作通过）→ 那一条样本；`t13-mut-rl-branch`（`RL` 的 `on.push` 加 `branches: [main]`）→ `t13-rl-triggers`（快核 `rl-triggers` 的同一条命令）点名 `RL` 的触发；`t13-mut-rb-upload`（`RB` 的 `workflow_dispatch` 加 `upload` 输入）→ 同一条点名 `RB`。

### 2.14 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（T3、T5 动 Go，九张收据都算数）；`L/final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K11 (page) 经帮助菜单开文档页，菜单的版本一行 T4 改了；别的页面配置不开这个菜单），之后 `L/extra-release.sh <前缀>`（`make dist`、两个镜像、arm64 的冒烟、compose；一次一套容器）。快核 `L/cp1-quick.sh`（基线 `12fae1b1`）十六项，各名单都以 `git diff 12fae1b1..HEAD` 记、同一种写法比（P5、P6 的教训：名单与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核）：`default-list`（`L/t3-default-total.txt`，估 “Total: 640 tests in 221 files”）、`e2e-scope`、`tools-scope`、`keywords-scope`（phase 一行与六条新规则）、`server-scope`、`web-scope`、`root-scope`（`NOTICE`、`.gitignore`、`README.md`、`Makefile`、`knip.jsonc`、`deploy/` 的三个新文件）、`makefile-scope`、`knip-scope`、`ci-scope`（`turbo.json`、`tools/go-test-shard.sh` 不变；`.github` 恰 `ci.yml` 改、两个新文件加；`ci.yml` 的差恰是 `uses:` 行一一换成同一个 Action 的 `@<40 位> # v<同一大版本>.x.y`）、`pins`（每个工作流的每个 `uses:` 都按 SHA 或是 `./`）、`rl-triggers`（以系统的 Ruby 读 YAML：`RL` 的 `on` 恰是 `push.tags: ["v*.*.*"]` 与带必填 `base` 的 `workflow_dispatch`；`RB` 的 `on.push` 没有 `tags`、`tags-ignore`，`workflow_dispatch` 没有 `upload`；re-119 I4）、`migrations`、`deps-scope`（锁文件、`pnpm-workspace.yaml`、`go.mod`/`go.sum` 不变；`package.json` 恰 12 个、每个恰 `version` 一行）、`parity`（工具过；`pairs` 16；`until` 恰 K13（缺 `page`）与 K14–K16（缺两版）的 `M8/P8`）、`design-lines`（`L/t14-design-lines.txt`）。“验证的运行里没有 Environment、写权限与发布的动作只在 `RL`”由 §2.15 的三条关键词在 `make lint-web` 里守，快核不另设。
- **检查点与 CI**：0（T2 之后）；mid（T10 之后，主控：`gates.sh mid` 与 `extra-release.sh mid`）；分支 CI 1（**T12 之后**：`ci.yml` 的七个作业与第一次检查运行）；T13 之后的推送照 `rb-expected.py`（改了 `release.yml`，会起）；1（T14）与分支 CI 2（照 `rb-expected.py`，通常没有检查运行）；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI 与 main 上的检查运行（完成标记，§2.12）。
- **每个提交都绿**：动 Go 的（T3、T5）提交之前 `make lint-go`、改到的包的 `go test` 与它们落的那一路；动 `tools/` 的（T1、T6、T7、T11、T13）`make lint-web`、`make knip`；动 `web/` 的（T3、T4）`make lint-web`、`make test-web` 的那个包；动 e2e 的（T3）跑新文件（默认配置 chromium）与 `make lint-web`；动 `Makefile` 的 `make -n` 看一遍、跑改到的目标；工作流（T11–T13）`make lint-web`（六条规则）与 `ruby -ryaml` 读得进。
- **日期规则**（P1b spec §2.3）：新写的测试不写与真实时钟比较的死日期。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN；本机 WebKit 单独 `--workers=2`；e2e 装浏览器慢照 C4；检查运行里 Docker Hub 拉 Postgres 被限流照 §15 B6 报主控；别的红先查根因。
- **CI 的余量**（P6 spec §2.13 的方法；`L/p7a-margin.py` 由 `p6-margin.py` 改写，样本是 P6 的四次绿的 CI：`A/ci-ci1b`、`ci-ci2`、`ci-fin`、`ci-main`，都在映像 20261129.29.1，没有慢映像的样本；`ci-ci1` 的 e2e (2) 红在 apt 源的 403、不作样本）：两种估法取较大的。期限的八成：server 作业 1200 秒、bootstrap 960、web 1200、e2e 1680。`ci.yml` 的作业不变，但 `make build` 改为静态、`-trimpath`（R6）：`setup-go` 还原的构建缓存是 server 作业的测试构建（cgo、不带 `-trimpath`），e2e 的 Build 一步对新写法全部未命中、也存不进去（键相同、server 先存，re-119 o7），要重编全部依赖——本机冷 6.0 秒、18 核，4 vCPU 的 runner 上估 40–90 秒，按 90 秒算、两片都加。`RB` 的 `cache: false` 让它不碰这个键（m3）。

| 作业 | 样本（秒） | 底（增量 0，`draft-margin-dry`） | 本段的增量（估，依据） | 估计（`draft-margin-est`） |
|---|---|---|---|---|
| server (0) 作业 / bootstrap | 651–831 / 294.719–342.714 | 846（56.4%）/ 383（31.9%） | buildinfo、`cmd/nerve` 的健康检查两格（就绪的那一格在已有的 serve 里）、archtest 一行，约 3 秒（脚本也记在 bootstrap 上，偏保守） | 850（56.7%）/ 387（32.3%） |
| server (1) 作业 / bootstrap | 648–851 / 601.388–781.895 | 851（56.7%）/ 782（65.2%） | `BS/healthcheck_test.go` 毫秒级（落哪一路由 T5 记） | 同底 |
| server (2) 作业 / bootstrap | 632–751 / 585.655–685.009 | 822（54.8%）/ 761（63.4%） | 同上 | 同底 |
| web (1) | 472–690 | 802（53.5%） | 六条关键词、闸的自检约 0.2 秒；新单测约 1–2 秒（web 应用的单测按文件分两路，落哪一路不定）；按 2 秒 × 1.7 | 806（53.7%） |
| web (2) | 431–606 | 733（48.8%） | 同上 | 736（49.1%） |
| e2e (1) | 856–1147 | 1147（54.6%） | Build 一步约 90 秒（R6），K13 (API) 约 0.2 秒；× 1.30 | 1264（60.2%） |
| e2e (2) | 905–1080 | 1176（56.0%） | 同上 | 1294（61.6%） |

  都在八成之下；最高是第 1 路的 bootstrap 65.2%（底，本段不加）与 e2e (2) 61.6%。在估计之上，e2e (2) 离八成还剩约 297 秒（(1680 − 1294) ÷ 1.3）。**停法**：mid 与 T13 之后以本机的增量重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像；Build 一步的秒数与 P6 的 32–49 秒比，即 R6 的实测）；任一作业或 bootstrap 过八成（`p7a-margin.py` exit 1）即停、写成负责人的问题，不自行改分路、期限或作业结构。`RB`、`RL` 是另外的工作流、有自己的期限（`check`、`build` 30，`smoke` 15，`publish` 20，`rehearse` 10 分钟，起草的数：构建估 8–12 分钟——前端构建约 2–3、三次 Go 构建、镜像；冒烟估 3–6 分钟），不在 `ci.yml` 的预算里；检查运行的实测写进 `SR` §5，过各自期限的八成同样报告。

### 2.15 Actions 按 SHA 固定、工作流的守卫与“维护”（T11；M0 K1，`D:354`，re-119 I3、I4）

- **`ci.yml`**：五个 Action（`actions/checkout@v7`、`actions/setup-go@v7`、`actions/cache@v6`、`actions/setup-node@v7`、`actions/upload-artifact@v7`）的每个 `uses:` 换成同一大版本里最新发布的提交 SHA，行尾 `# v<X.Y.Z>`；别的一行不改（快核 `ci-scope` 逐行核）。`RB`、`RL` 写成时即按 SHA（`download-artifact`、`attest-build-provenance` 照 `L/t2-pins.txt`）。
- **五条关键词规则**（`tools/keywords.json`，进 `make lint-web`，各带样本与一条变异）：
  1. `pinned-actions`：`files` `^\.github/workflows/[^/]+\.ya?ml$`；`content`（多行）挡 `uses:` 之后不是 `./…`、也不是 `<owner>/<repo>[/路径]@<40 位小写十六进制> # v<X.Y.Z>` 的；样本 hit：`uses: actions/checkout@v7`、`- uses: actions/cache@v6`、只有 SHA 没有版本注释的、`uses: docker://alpine:3`；miss：带 SHA 与 `# v7.0.1` 的、`uses: ./.github/workflows/release-build.yml`。变异 `t11-mut-pin`（`ci.yml` 的一行改回 `@v7`）。
  2. `workflow-no-environment`：`files` 是 `^\.github/workflows/(?!release\.yml$)[^/]+\.ya?ml$`（`release.yml` 之外的每个工作流，下两条同）；`content` 挡行首的 `environment:`。变异 `t11-mut-env`（给 `ci.yml` 的一个作业加 `environment: release`）。
  3. `workflow-no-write`：挡 `^\s*[\w-]+\s*:\s*write\b`（含 `write-all`）。变异 `t11-mut-write`（`ci.yml` 的 `contents: read` 改 `write`）。
  4. `workflow-no-publish`：挡 `docker\s+login`、`docker\s+push`、`gh\s+release`、`attest-build-provenance`、`imagetools\s+create`。变异 `t11-mut-publish`（给 `ci.yml` 加一步 `run: docker push x`）。
  5. `workflow-untrusted-inline`：`files` 是全部工作流；一行里有 `${{ inputs.`、`${{ github.ref_name`、`${{ github.head_ref`、`${{ needs.`、`${{ steps.` 的，必须整行是 `<键>: ${{ … }}` 而键不是 `run`（`env:`、`with:`、`if:` 与 `ci.yml` 已有的 `path: ${{ steps.pnpm-store.outputs.path }}` 的写法），否则即命中——`run:` 里与 `run: |` 的块里不许内联它们（re-119 I3）。样本 hit：`run: make dist VERSION=${{ inputs.version }}`、`run: ${{ inputs.cmd }}`、`  echo "${{ github.ref_name }}"`；miss：`VERSION: ${{ inputs.version }}`、`if: ${{ inputs.upload }}`、`path: ${{ steps.pnpm-store.outputs.path }}`、`run: echo "$VERSION"`。变异 `t11-mut-inline`（`ci.yml` 的一行 `run:` 里写 `${{ github.head_ref }}`）。
  `t13-no-env-in-rb`、`t13-perms` 两张一次性的收据由此取代：规则 2–4 对 `RB` 永久地守着，P7c 以后往 `RB` 加作业时误带一处即红。
- **工具**：golangci-lint 已按版本与校验和（P1b，`Makefile:70-103`）；`RB`、`RL` 不下载任何工具：Docker、`gh`、`curl`、`python3` 是 runner 自带的，Go 与 Node 由按 SHA 固定的 setup 按 `server/go.mod`、`.node-version` 取，pnpm 由 corepack 按 `package.json` 的 `packageManager`（带 sha512）取。基础镜像按摘要：distroless（`Dockerfile`）、Postgres（compose，冒烟读同一行）。e2e 与 Go 测试的 `postgres:18.6`、`testcontainers/ryuk:0.14.0` 不是发布物，照旧按标签（P6-4，v0 之后）。
- **README“维护”**（新的小节，在“开发环境”之后）：怎样更新 ① Actions 的 SHA（查新发布、`git ls-remote` 对着 `actions/<名>` 本库取提交——附注标签取 `^{}` 那一行、轻量标签取标签本身那一行——改 SHA 与注释、推分支看 CI 与检查运行）；② golangci-lint（版本与 `tools/golangci-lint.sha256` 照发布的 `checksums.txt`；lint 档案的缓存坏了时不自愈一事照 P1b 记录维持，§5）；③ distroless 与 Postgres 的摘要（`docker buildx imagetools inspect <镜像>:<标签>` 取索引摘要、改 `deploy/Dockerfile` 或 `deploy/compose.yaml`，推送即起检查运行）；④ 第三方的登记（加或升依赖之后 `make dist` 报缺或哈希不符：核许可证、在 `TN` 写 SPDX 与哈希；加允许的标识要写理由、经审查）。

### 2.16 被碰到的已有测试与入口（总表）

逐个点名；别的断言要变，先停下报告。

| 处 | 改法 | Task |
|---|---|---|
| `SV/platform/buildinfo/buildinfo_test.go` 的 `TestFromSettings`、`TestGetReportsStampedVersion` | `fromSettings` 多一个参数、表加四行；后者改核 `unknown`（名字随之改） | T3 |
| `server/cmd/nerve/main_test.go` 的 `TestVersion` | 不改（以 `Get().Version` 为前缀，`unknown` 照过） | — |
| `api/modules/instance.yaml` 两句说明与它的四个生成物 | 只改说明 | T3 |
| `ES/smoke/s3-instance-info.spec.ts`、`SV/platform/httpserver/apitest/apitest_test.go:19`、`:111` 的静态样例 | 不改 | — |
| `TP` 的 K13；K14 的 `why` | `lacks` 与 `why`；K14 照实 | T3；T14 |
| `Makefile` 的 `build`、`e2e`、`lint-web` 与新目标、变量 | §2.3、§2.8、§2.9、§2.13 | T3、T7、T8、T13 |
| `README.md:110`、`:115-118`、“版权”、新“维护” | §2.3、§2.7、§2.15 | T3、T7、T11 |
| `WEB/components/workspace/sidebar/help-section/root.test.tsx`（与 T4 Step 1 核出的 `top-navigation-root.test.tsx`） | 加 `use-instance` 的模拟；断言不改 | T4 |
| 两份 `common.json` 的 `version` 键 | 再无读者即删 | T4 |
| 12 个 `package.json` | 只 `version` 一行 | T4 |
| `server/cmd/nerve/main_test.go` 的 `TestServeUntilCancelled` | 就绪之后加一次 `healthcheck` | T5 |
| `SV/archtest/composition_test.go` | 表加 `Healthcheck` 一行、文件头一句 | T5 |
| `knip.jsonc` | `:9` 的注释（N2）；`entry` 加两个工具 | T1、T6、T13 |
| `tools/parity-read.mjs`、`tools/parity-samples.mjs` | R1、R3 | T1 |
| `tools/keywords.json` | phase、六条新规则 | T1、T4、T11 |
| `.gitignore` | `/dist/` | T7 |
| `.github/workflows/ci.yml` | 只有 `uses:` 行 | T11 |

### 2.17 文档、检查点 1 与分支 CI 2（T14；Step 1–3 实现代理，Step 4–5 主控）

- `D` 照实（§8.1、§8.2、§8.7 里实施与写法不同的，例如 distroless 的 Debian 版本；`:313` 引的 `README.md:159-162` 与 `:341` 引的 `README.md:215-221` 照 README 的实际行改，re-119 m15；`:526`）；行数照实（`L/t14-design-lines.txt`）。`TP` 的 K14 `why` 写 P7a 做了什么、两版交 P7b（§5）。
- **交接**：`handoffs/M0-P6-release-notes.md` 的两节各加“处理结果（M8/P7a）”（P6-1：唯一的默认在 `Makefile`、`buildinfo` 报 `unknown`、发布的版本取自标签、CI 的注入检测照旧；P6-2：语义化版本的校验与引号、带哨兵的坏值表），并写明 K1 的 Actions 固定已做、`:498` 的一格收尾勾；`handoffs/M1-P5-brand.md` 的“版本号”一节加处理结果（B5-2）。`docs/v0/frontend-changes.md` 加一行（帮助菜单的版本读 `/instance`，与 Plane 的不同）。
- `SR` §1–§8（§5 含检查运行的各作业、runner 与秒数，与哪次推送照 `rb-expected.py` 没有检查运行；§6 的余量；§7 照 §5）。
- 检查点 1 与分支 CI 2：照 §2.14。

## 3. 局部裁定

- **R1 设计的内联修订**（`D` 772 → 773）：起草时 `D:306`（发布物经 `make dist`）、`D:351`（Environment 推到负责人冒烟与放行之后、发布作业之前有只读的闸）、`D:459`（P7a 一行）、`D:461`（P7c 一行去掉 `NOTICE`、写明接进发布工作流的作业 3）、`D:462`（P8 的预演在冒烟与放行之后）、`D:483`、`:485`、`D:526`、§15 B4 末句；预检之后（re-119）：`D:351` 的“写权限只在这一个作业”改为发布与预演两个作业（m17 b）；`D:459` 的验收栏写 K14 的“照 README”一句与两版在 P7b、验证照 (A′) 以 main 上的检查运行为完成；`D:460`（P7b 一行）加 K14 的两版（m15）；`D:462`、`:485` 的 P8 写“设好 Environment 的必须审批人”（它可能已因误推标签被自动建出，o2）与交负责人的清单（o3、o4）；`:486` 的发布一行写包已由 `source` 标签关联；`:526` 写经预检与两问修订；§15 加 K 一行（负责人 2026-12-12 的两问，`:630`）。
- **R2 验证走推送触发、检查运行不上传**（§15 K 的 (A′)）：`workflow_dispatch` 在分支上用不了；推送触发在分支上即可，以后改发布相关的文件或依赖时也在分支上核。路径过滤按每次推送的差算，所以“有没有检查运行”由主控先算、记台账，完成标记是合并之后 main 上的那一次（§2.12）。检查运行每种架构各自构建、不上传，没有可下载的东西；代价照 §2.12 写。
- **R3 两个文件、发布前一道只读的闸**：`RB` 不含任何 Environment，验证只跑它，GitHub 不会因验证而自动建一个没有保护的 `release`；`RL` 只在标签与手动时跑，`publish`、`rehearse` 之前的闸在 Environment 不在或没有必须的审批人时失败。三条关键词让 `RL` 之外的工作流永远没有 `environment:`、写权限与发布的动作（§2.15）。
- **R4 `NOTICE` 由 P7c 移到 P7a**：`tar.gz` 与镜像的 `/licenses` 要带它（`D:307`、K14）；许可证字段（M1-3）仍在 P7c。
- **R5 第三方声明用自写的 Node 工具，不加依赖**：Go 一半由 `go version -m` 与 `go list -deps`、前端一半由 pnpm 自带的 `pnpm licenses list`；Go 的模块没有许可证的元数据，以 `TN` 登记 SPDX 与许可证文件（含编进去的包目录里的）的哈希；捆绑的第三方以它们自带的 `.LICENSE.txt` 原样附上、哈希照钉（RapiDoc 的 12 个包，I2）；前端清单是随主机的超集，发布物以 runner 生成的为准（m10）。`google/go-licenses`、`license-checker`、`rollup-plugin-license` 等都是新的第三方依赖，不用。
- **R6 `make build` 本身就是静态、`-trimpath` 的**：e2e 测的就是发布的那种程序。代价是 e2e 的 Build 一步多 40–90 秒（§2.14），余量仍在八成之下；告知负责人。
- **R7 `buildinfo`**：版本没注入报 `unknown`；提交以注入为准、印记为回落。`nerve version` 的格式不变。
- **R8 健康检查在 `bootstrap`**：它是组合，archtest 才查得到它不建服务与任务；探针不读代理、不跟随重定向、期限是参数（3 秒）；载入完整的配置。
- **R9 冒烟的两处本机偏离**：Apple 芯片的本机跑不了 linux 的程序，程序一步改在同一个基础镜像里、接在冒烟的网络上跑；Docker Desktop 的挂载不保留属主，密钥改 `0644`。两处都打印；GitHub 的两种 runner 走主机与 `chown 65532` + `600`，那才是 K14 的证据。
- **R10 K13、K14 的对等**：K13 (API) 本段加，K13 (page) 与成对由 P7c；K13 没有落库，成对时“同一组数据库断言”怎样读交 P7c 定，三类都不合即负责人的问题。K14 的最后一句“照 README 从空库经示例 compose 起到登录、建工作区”要 README 的安装步骤（P7b）：两版（compose 上的接口版与页面版，共用一个 `EA/` 的库断言）交 P7b，库断言怎样够得着 compose 里不对外开端口的库（另一份 override，或 `docker compose exec`）由 P7b 定；`D:459-460` 已照写（m15）。
- **R11 镜像**：每种架构以 Docker 默认的构建器 `docker build --platform` 各建一次、`docker save` 成档案；发布的全路在作业之间传档案、发布时再 `load`、推、以 `imagetools create` 合清单。冒烟（两种模式）都核镜像配置里的 `linux/<arch>`。
- **R12 `package.json`**：只改 `version`（B5-2）；`license` 是 M1-3，P7c 照设计做。
- **R13 版本校验在 `Makefile`，值经环境进 shell**：`RL` 先以更严的 `X.Y.Z` 与“在 main 上”核标签，再交 `make` 照语义化版本核；工作流里的值一律经 `env:`（§2.12）。

## 4. 验收标准

- [ ] A1 T1：`SR6` 的状态、§9 的引言与 §9.3–9.5，数与原件相符；R2、R4、N3 照写；P6 spec 的 A1–A9、抬头与 N1，plan 的抬头；`D:525`；R1 的四种写法加体内的 `test.fail()` 共五段变红、今天的树照绿；R3 的 18 处关掉各红；N2；phase `M8/P7`；`SR` 骨架；`doc-links`、`keywords`、`parity` 过。
- [ ] A2 T2：基线各收据（含嵌套与捆绑的许可证文件、`t2-pins.txt`）；检查点 0 全 0。
- [ ] A3 T3：唯一的默认、导出与只读 shell 变量的校验、引号、提交注入、静态与 `-trimpath`；`buildinfo` 的 RED/GREEN；带哨兵的 `t3-version-table`；契约两句；K13 (API)；七个变异。
- [ ] A4 T4：帮助菜单的三种文字 × 两种语言；12 个 `package.json`；关键词；三个变异。
- [ ] A5 T5：`nerve healthcheck` 与 `Healthcheck`；archtest 一行；六个变异。
- [ ] A6 T6：`THIRD_PARTY_NOTICES` 两份（含 RapiDoc 的 12 个包、`@tailwindcss/typography`、AWS 两处的嵌套文件、River 的来处，没有绝对路径）；`TN` 对得上普查；自检的样本；八个变异。
- [ ] A7 T7：`NOTICE`；`make dist` 的包（属主、权限）、校验和、静态 ELF、构建设置。
- [ ] A8 T8：两个镜像的 `inspect`；arm64 的 `/licenses`、CA、tzdata、文件目录；构建不从 Docker Hub 拉。
- [ ] A9 T9：`deploy/compose.yaml`；本机从空库到登录、建工作区、按时停。
- [ ] A10 T10：`deploy/smoke.sh` 在本机 arm64 过；一张反例与六个变异各红在自己那一步。
- [ ] A11 T11：`ci.yml` 只换 `uses:`；五条关键词与各自的变异；README“维护”。
- [ ] A12 T12：`RB`；分支 CI 1 的检查运行两个 `check` 都绿、runner 与架构照实、同一个提交上没有 `release.yml` 的运行。
- [ ] A13 T13：`RL`（`publish` 与 `rehearse` 分开、版本作业的两条核）与闸；闸的样本与四个变异；`t13-rl-triggers` 与它的两个变异；本段没有运行 `RL`、没有任何发布、没有 Environment、没有上传。
- [ ] A14 T14：`D` 照实、交接的处理结果、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十六项与 `extra-release.sh`；合并之后 main 上的检查运行绿（完成标记）；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P6 的 §9.3–9.5 与状态、P6 spec 与 plan、`D:525` → §2.1；限定复核的 R1、R3 → §2.1 第 4、5 项，R2、R4、N1、N3 → 第 1、2 项，N2 → 第 6 项。[P3b 记录](../reviews/P3b-api-docs-review.md) `:282`（渲染器的两层：`rapidoc` 与它捆的 12 个包）→ §2.6 第 4 项（re-119 I2）。[P1b 记录](../reviews/P1b-ci-structure-review.md) `:521`（lint 档案的缓存坏了时不自愈）→ 维持，写进 README“维护”的第 ② 条（§2.15）。[P6 记录](../reviews/P6-parity-review.md) `:244`（给负责人一份本机运行与冒烟的指引）→ P7b 的 README（安装一节）或收尾；`:245`（HTTP 的 `{slug}` 路径参数原样交到查询）→ v0 之后的清单（不在发布路上，P7a 不动服务端的路由）。
- **给 P7b**：K14 的两版（R10）：照 P7b 写的 README 安装步骤，在示例 compose 上从空库起到登录、建工作区，接口版与页面版共用一个 `EA/` 的库断言（compose 的库不对外开端口：另一份 override 或 `docker compose exec`，P7b 定），之后 `TP` 的 K14 进 `pairs` 或照 R10 写明；`docs/release-notes/v0.1.0.md`（`publish`、`rehearse` 读它，没有即失败）；README 的安装与升级引用 `deploy/compose.yaml`、`make dist` 的包与 `nerve healthcheck`；P6 的本机运行与冒烟的指引。
- **给 P7c**：内存实测（`D` §8.5）接进发布工作流（`RB` 的作业，这样检查运行也跑它；或 `RL` 的作业，P7c 定），`RL` 的 `publish`、`rehearse` 的 `needs` 随之；五条关键词照样守它（`RB` 里不许 `environment:`、写权限与发布的动作）；K13 (page) 与成对（R10）；`instance.source_url` 与帮助菜单的“源代码”；12 个 `package.json` 的 `license`（M1-3）；propel 的源码；文档页渲染器的许可证已在 `THIRD_PARTY_NOTICES`（`rapidoc` 与它捆的 12 个包，`D:340` 的“并入同一份清单”）。
- **给 P8**：负责人冒烟与放行之后，交负责人的清单（re-119 o2–o4、m17 a，主控 2026-12-12 记下、现在不问）：① 设 Environment `release` 的必须审批人（它可能已在：写“设”，不写“新建”），同时设“能部署的分支与标签”为 `main` 与 `v*.*.*`；② 加一条只许负责人建 `v*` 标签的规则集（与 main 的规则集一起；标签触发跑的是被打标签的提交里的工作流，闸挡得住误操作、挡不住改了工作流的人）；③ 账户不分开（标签由主控以负责人的账户推）就**不勾** Prevent self-review。之后以 `RL` 的手动预演跑一次（`base` 必填；闸过、批准、草稿发布、核附件与校验和、删草稿，`D:352`）——发布的全路第一次在这里跑。发布前清单加三行：`TP` 没有 `until`、闸在 main 上读得到 Environment、`TN` 对发布候选的依赖过。推镜像与来源证明第一次在真标签上跑。
- **给收尾**：`M0-codex-adversarial-review.md:498` 的 M8 一格；GHCR 的包设公开（第一次推送默认私有、靠镜像的 `source` 标签关联仓库，§15 B1、K，负责人）。
- **v0 之后**（T14 写进 `SR` §7）：e2e 与 Go 测试的 Docker Hub 镜像按摘要（P6-4 的同类）；HTTP 的 `{slug}` 路径参数（上）。

## 6. 与 Plane 的差异

帮助菜单的版本读 `/instance`、带提交（Plane 读 `package.json`，显示 `v1.4.2`）：T14 在 `docs/v0/frontend-changes.md` 加一行。别的不改产品对用户的行为（`nerve healthcheck` 是新命令，Plane 没有）。

## 7. 给负责人

**负责人已定**（2026-12-12，主控以 AskUserQuestion 问，两问都取推荐；`D` §15 K）：
1. **Q1 发布构建在分支上怎么验证 → (A′)**：给 `release-build.yml` 加推送触发，改到发布相关的文件或依赖的推送即跑；推送与手动触发时每种架构在自己的原生 runner（`ubuntu-24.04`、`ubuntu-24.04-arm`）上各自构建、冒烟，**不上传任何东西**（没有制品、没有可下载的东西）；只有被 `release.yml` 调用时才“一次构建、上传、冒烟上传的那一份”——发布的全路，第一次在 P8 的预演里跑。代价照实：arm 的 runner 上多一次前端构建；平时的检查运行验的不是发布的全路；它是新的自动运行的工作流，红了不挡合并。检查运行的 `retention-days: 1` 随之去掉（检查运行不上传；被 `release.yml` 调用时留 35 天，§2.13）。合并进 main 的那个提交以 main 上的那一次检查运行为准（§2.12）。(A′) 取起草的 (A) 的推送触发与 (C) 的不上传；未选的 (A)（检查运行也上传、留 1 天）、(B)（合并之后主控手动触发一次）、(C)（同 (B)、另不上传）记在 `D` §15 K。
2. **Q2 GHCR 的镜像名与标签 → `ghcr.io/open-nerve/nerve`**：只打版本号，没有 `latest`；每版三个标签：`X.Y.Z`（多架构）、`X.Y.Z-amd64`、`X.Y.Z-arm64`。包靠镜像的 `source` 标签关联仓库、第一次推送默认私有，设公开是发布那天负责人的事（§15 B1）。未选：随仓库名的 `nerveproject`；另加 `latest`。

**告知负责人**：
- **CI 时间**：`ci.yml` 的作业、期限不变，但 `make build` 改为静态、`-trimpath`（e2e 测的就是发布的那种程序，R6），e2e 两片的 Build 一步估各多 40–90 秒；估计最高 e2e (2) 61.6%、第 1 路 bootstrap 65.2%（不变），都在八成之下（§2.14）。`release-build.yml` 的 Go 不用缓存，不碰 `ci.yml` 的缓存键。
- **许可证的允许表**：设计举了 MIT、BSD、Apache-2.0、ISC、MPL-2.0、AGPL/GPL/LGPL 相容的；今天的清单另有四种，都可随 AGPL 的程序分发：OFL-1.1 是三个字体包，随程序分发；0BSD 是 `tslib`，进程序；Python-2.0 是 `argparse`，只有 `markdown-it` 的命令行 `bin/markdown-it.mjs` 引它、库本身不引，不进程序；Unlicense 是 `isbot`，只在构建与服务端渲染时用，不进程序（后两种在清单里是因为它列的是生产依赖的超集）。编进程序的 MPL-2.0 是任务队列 River（五个模块），声明里写明源码的取处（前端清单里另有 MPL-2.0 的 `lightningcss`，只在构建时用）；AGPL-3.0-only 的是 Plane 的 `@makeplane/propel`，与本项目同一许可证。只列今天出现的，以后多一种即构建失败、改登记要写理由（§2.6）。
- **`NOTICE` 提前到 P7a**（R4）；发布工作流各作业的期限是起草的数；发布与预演之前有一道只读的闸，Environment 没设审批人时它们不跑（R3）。

**交 P8、现在不问**（主控 2026-12-12）：§5“给 P8”的三条——Environment 能部署的分支与标签（`main`、`v*.*.*`）；只许负责人建 `v*` 标签的规则集；账户不分开就不勾 Prevent self-review。

**有条件才要负责人**（撞上才问，主控报）：任一作业或 bootstrap 在本段的 CI 上过八成；检查运行的 Docker Hub 限流（§15 B6，主控处理、改 CI 照常报告）；普查出现允许表之外的许可证；`ubuntu-24.04-arm` 不可用或冒烟要的工具不在；main 上的检查运行连续两次不绿。

**规模**：14 个 Task（T1–T14；T14 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要过 16（例如检查运行暴露要另插修根因的 Task），照“P7a1 版本、程序与镜像（T1–T10：回填、基线、版本、菜单、健康检查、第三方声明、`NOTICE` 与 `dist`、镜像、compose、冒烟）与 P7a2 工作流（T11–T14：固定与守卫、`RB`、`RL`、文档）”拆：P7a1 自成一段可合并（不碰 `.github/`），P7a2 以它的合并为基线。
