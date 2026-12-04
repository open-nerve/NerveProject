# M8 / P1b plan：CI 结构

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a T1 的裁定；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`（T1 改写）。状态：起草（2026-12-04），待预检 re-103。

**Goal：** 照负责人 2026-12-03 的 §15 C1–C5 改 CI 的结构——server 三路、web 两路、本机单测不缓存、golangci-lint 的档案按版本与校验和缓存、Playwright 维持在线安装、分支保护只读核对——并做完 vitest 与 bootstrap 的日期炸弹扫查，16 行交接各有处理结果，P1a 的文档回填完。

**Architecture：** 只动 CI 与构建的配置（`.github/workflows/ci.yml`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、新 `tools/golangci-lint.sha256`）、测试（假时钟的配置与守卫、日期炸弹的修法）与文档。CI 结构的改动没有“测试先行”：以“改动前后同一树的测试集合不变”（Go 的顶层名、vitest 的文件、turbo 的 test 任务）、`L/ci-shape.py`（期限与片数只改批准的）与分支 CI 的作业表代替，每个核对有能让它失败的变异；日期炸弹照测试先行（位移下 RED、修后 GREEN）。不加接口、表、迁移、依赖与产品行为，`e2e/` 不动。

**Tech Stack：** 既有 GitHub Actions（`actions/cache@v6`）、GNU Make 3.81 兼容的 `Makefile`、bash、turbo 2.10、vitest 4.1.11、Go 1.27、golangci-lint 2.13.2、PyYAML（台账的 `ci-shape.py`）。不加依赖。

**Spec：** [P1b spec](../specs/P1b-ci-structure.md)（§2 是合同，§3 的 R1–R14 是裁定，§7 是给负责人与主控的）；设计 [M8 设计](../M8-design.md) §9、§12、§15 C。缩写同 spec（`D`、`HO8`、`BS`、`W`、`CI`、`GS`、`MK`、`TJ`、`R03`、`L`、`SR`、`SRa`、`PA`）。台账 `L` = `.superpowers/sdd/M8-P1b-ci-structure/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p1b`，分支 `codex/m8-p1b`，基线 main `8b82bb37`（T1 以 `git rev-parse` 取全 SHA）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“拆开的段共用一个号：P1a、P1b 都是 `M8/P1`”。
- P1b 的边界（`:448`）：“CI 结构，照 §15 C 的决定（下文）：加第三路 server 作业（C1）；请负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查，P6-3 写明理由关闭（C2）；turbo 的 `web#test` 不缓存与日期炸弹的扫查（C3）；golangci-lint 按锁定版本与校验和缓存、Playwright 依赖维持在线安装并写明理由（C4）；web 作业拆成两个（C5）；M7-M8-25.2 的矩阵墙钟”；验证：“改动后的一次分支 CI 全绿，三路 server 与两个 web 作业按映像记数；余量的验收在 P8 与收尾（§9）”。
- 第三路（`:464`）：“`tools/go-test-shard.sh` 按哈希分三路（第 0 路仍少分，它另跑 lint 与别的包），矩阵 `[0, 1, 2]`，期限不变，e2e 的 `needs` 不变；`TestPermissionMatrix` 的桶照 M7-M8-25.2 量墙钟；§9 的估算照三路的分法重算，写进阶段记录。”
- 负责人的选定（`:583`、`:589`、`:590`、`:591`、`:593`）：C1 (a)“加第三路 server 作业……不改期限”；C2“只禁止对 `main` 强推与删除，不设必须通过的检查”；C3“不缓存（`cache: false`），本机跑单测不走 turbo 的缓存”；C4“golangci-lint 的程序按锁定的版本缓存，带校验和……Playwright 的系统依赖维持在线安装并写明理由”；C5 (a)“拆成两个作业，不改期限……各 25 分钟，e2e 的 `needs` 加上新的那个”。
- 余量（`:377`）：“在 P1 结束时量没有意义：那时 Webhook 的测试还没加。每段的阶段记录照 M7 的写法记各作业与三步的秒数和 runner 映像”。
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报）：改 CI 的预算、期限或作业结构，只限 C1–C5；其余写成 spec §7 的问题，不自行定。合并用 `--no-ff`。一次只跑一套会起容器的检查。

**硬规则**（`R03` §3，`:37-61`）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，不动 Docker Desktop、开发库与别的项目或会话的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；不用 `stash`、`clean`、`reset --hard`、`checkout`/`restore` 文件、强推，还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用（推送与等 CI 是主控的）。

**本段的纪律**：
- **验证**：每个结构改动先在基线上跑它的核对、留 RED（`t3-ci-shape-base`、`t4-make-n-base`、`t5-red-replay`、`t6-tamper-base`、`t7-red-guard`），再改，再 GREEN；“测试集合不变”的核对前后各一次；每个核对至少一个能让它失败的变异（下表，写明改哪个文件），只有竞态杀得死的不算。日期炸弹照测试先行：同一位移下修前失败、修后通过。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`。台账的行照 P1a：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — …，restored=yes`、`Task N: 对照 — …`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：位移模块、自检的临时测试、Go 的 `zz_probe_*_test.go` 都在 `L/probes/`，拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **回归的边界**：既有断言不改。允许的改动：T7 给测试写自己的 `now`、把 `setSystemTime` 挪到 `useFakeTimers` 之后；T7、T8 的日期炸弹改为相对的时刻或钉住的时钟（断言的数据与结论不变，时刻的来源变）；`editor-block-menu.test.tsx:145` 前加一行注释。别的断言要变，先停下报告。改到的文件超过 400 行时只做净行数不增的改动，要增先拆（纯搬移、单独提交）。
- **CI 的改动**：只限 C1–C5；终稿上 `ci-shape` 全过（期限、e2e 的片数、`GO_TEST_TIMEOUT`、并发组都不变）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `ci/build/test/docs/refactor(M8/P1)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **测试集合不变**（T3、T4）：三路的并集是 bootstrap 的全部顶层名、两两不交；`GS` 的 `-run` 恰好选中分到的；web 两路的文件合起来是 `W` 的全部、各包的单测恰在一路。钉：`t3-partition-before`、`-after`，`t4-web-partition`，`t4-make-n`，五个变异；T9 以 CI 日志里的个数之和复核。
2. **期限与片数只改批准的**（T3、T4、T6）：钉 `ci-shape` 在基线上 RED（server 与 web 的矩阵）、终稿上 GREEN，变异 `t3-mut-ci-timeout`、`t4-mut-web-timeout` 被抓住。
3. **切点不按 Go 报告的父测试时长算**（T2、T3）：`TestPermissionMatrix` 报告 2 秒、实际约 85 秒（`R03:138`）。钉：`t2-weights` 取 run 到 pass 事件的墙钟，`t3-cuts` 以它为输入；T9 以 CI 的 `-v` 时间戳复核矩阵的墙钟。
4. **校验和不能被缓存绕过**（T6）：缓存的是档案，命中之后照样核。钉：`t6-tamper` 与 `t6-mut-no-verify`；T10 的分支 CI 命中缓存时日志里仍有核对的一行。
5. **假时钟的钉法不改测试的意思**（T7）：先 `setSystemTime` 再 `useFakeTimers()` 的会被配置的 `now` 盖掉。钉：守卫两格、`t7-mut-no-pin`、`t7-pin-full` 的红逐个处理且不改断言（台账逐个写）。
6. **扫查的“全过”有意义**（T7、T8）：位移确实到达测试或应用。钉：`t7-shift-self`、`t8-shift-self` 先于扫查。
7. **假象与炸弹分得清**（T8）：每个失败写 file:line 的理由；炸弹的修法保持测试原意，不以拨钟掩盖产品的日期规则。
8. **C2 不写成事实**（T10）：`SR` 与 P6-3 处理结果的措辞与 `t10-branch-protection` 的原文一致，读不到的一半写来源。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| bootstrap 三路合起来恰是全部、两两不交 | `t3-partition-after`（基线 `t3-partition-before`） | `t3-mut-gap`（一路的上界少一个桶）→ 并集缺测试；`t3-mut-overlap`（一路的下界多拿一个桶）→ 相交 | `tools/go-test-shard.sh` | T3 |
| 切点表与矩阵不走散 | 脚本的自检；`t3-bash-n` | `t3-mut-cuts-order`（P0、P1 对调）→ 脚本以用法错误退出 | `tools/go-test-shard.sh` | T3 |
| CI 的期限与片数只改批准的 | `ci-shape`（基线 `t3-ci-shape-base` RED） | `t3-mut-ci-timeout`（server 25 → 30）、`t4-mut-web-timeout`（web 25 → 30）→ `ci-shape` 失败 | `.github/workflows/ci.yml` | T3、T4 |
| web 两路合起来恰是全部单测 | `t4-web-partition`、`t4-make-n`（基线 `t4-make-n-base` RED） | `t4-mut-no-packages`（去掉各包那一行）、`t4-mut-fixed-shard`（`--shard` 写死 `1/2`）→ `t4-make-n` 失败 | `Makefile` | T4 |
| 本机单测不走缓存 | `t5-dry`、`t5-green-second`（基线 `t5-red-replay` RED） | `t5-mut-web-cached`（去掉 `web#test` 的 `cache: false`）→ `t5-dry` 失败 | `turbo.json` | T5 |
| lint 的档案核过才用 | `t6-tamper`、`t6-offline`、`t6-fresh`（基线 `t6-tamper-base` RED） | `t6-mut-no-verify`（去掉比较）→ `t6-tamper` 不再失败 | `Makefile` | T6 |
| 假时钟不读机器日期 | 守卫 `W/fake-timers.test.ts` 两格（`t7-red-guard` RED） | `t7-mut-no-pin`（去掉配置的 `now`）→ 守卫第一格 | `web/apps/web/vitest.config.ts` | T7 |
| 找到的 vitest 炸弹不再依赖日期 | 同一位移下修前 RED、修后 GREEN（`t7-bomb-<名>-red/-green`） | 撤回修法即 RED | 各测试文件（台账写） | T7 |
| 找到的 bootstrap 炸弹不再依赖日期 | 业务时钟拨过引爆日修前 RED、修后 GREEN（`t8-bomb-<名>-red/-green`） | 撤回修法即 RED | 各测试文件（台账写） | T8 |
| 位移到达测试或应用 | `t7-shift-self`、`t8-shift-self`（对照） | — | — | T7、T8 |

## Tasks

现在 10 个 Task。检查点 0 在 T2 之后，由主控做，不另算 Task；T9、T10 是主控的。

### T1 P1a 的回填、阶段记录的骨架与台账（主控，可派实现代理）

**Files：**
- Modify：`D:448`、`:465`、`:513`、`:514`；`SRa`（`:3`、`:33`、`:81`、`:259`、§4.2、§5 `:281-317`、§7 `:346-360`、§8 `:394-414`、§9 `:416-418`）；`HO8/M6-closeout.md:184-194`；P1a spec（`:3`、§4 `:187-201`）、P1a plan（`:3`）
- Create：`docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md`（`SR` 骨架）；改写 `L/implementer-brief.md`

- [ ] **Step 1 基线**：`git rev-parse HEAD HEAD^1 HEAD^2`（`8b82bb37` 的双父）；`python3 L/run-check.py t1-install pnpm install --frozen-lockfile`；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行应为 605。
- [ ] **Step 2 SRa §9 与状态行**（spec §2.1 第 2 项）：照 PA 的 `review-whole-branch.md:10-14`、`review-limited.md:18-24`、`progress.md:420-480` 写整审、修复轮、T17、限定复审、终检、最终分支 CI、合并、main CI 与归档；状态行改“已完成（2026-12-04）”。
- [ ] **Step 3 M6-M8-07 与 SRa 的 T17**（第 3 项）：`HO8/M6-closeout.md:184-194` 照 spec §2.1 改写（`caretAfterImage` 在 `f11-editor-images-page.spec.ts:25-29`、间隙光标的断言 `:28`、“复制品仍在” `:164`、`Control+End` 的竞态、“不动它”只在 macOS），结尾“见 §3 的 T13、T17”；SRa `:81` 加 T17 与 `97c96e95`，`:259` 改“T13、T17”。
- [ ] **Step 4 SRa 的 CI 数**（第 4、6 项）：§5 第一张表头改“各次 CI 的作业（秒）”，加 47307054481 与 47315205446 两行（数取 `L/draft-ci-steps.log`，各作业的映像逐个写）；e2e 余量表加四行；出处补 `cp1-ci-47297253578`、`fin-ci-47307054481`、`main-ci-47315205446`（原件 PA 的 `ci-cp1/`、`ci-fin/`、`ci-main/`）；`:290` 与 `:358` 改为“同一映像上 1172 与 804 秒、同树同映像上 1256 与 790 秒，各步约同比例，是 runner”；`:307` 的次数改为表里的实数；“比期限”一表 20261129.29.1 一行改为 1154 秒（47307054481 的 e2e (1)）并重算；`:359` 带上 751.9、774.5、746.2 秒。
- [ ] **Step 5 SRa §4.2、§8、§1**（第 5 项）：§4.2 加修复轮一行（重起的打印，`fx-mut-no-warn`）；§8 加 `b224acfa`、`86a4ded4` 的文档改动；`:33` 补整分支 24 个提交、51 个文件 +2025 −390。
- [ ] **Step 6 P1a spec、plan 与设计**（第 1、7 项）：P1a spec 状态行“已完成”，§4 的 A1–A15 勾上并各带出处（M7/P8 spec §4 的写法）；P1a plan 抬头写已完成；`D:513` 改“已完成”（合并 `8b82bb37`、main CI 47315205446、17 个 Task，链 SRa）；`D:448` 行末链本 spec、plan 与 re-103；`D:465` 行内加“组成按数据取 Unit 一分为二，见 P1b spec R3”；`D:514` 照预检的结论改状态。四处都是行内改，行号不动。
- [ ] **Step 7 `SR` 骨架与简报**：`SR` 九节（spec §2.1）；`L/implementer-brief.md` 自抬头起改为 P1b 的：worktree、台账、可动的文件（`.github/workflows/ci.yml`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/golangci-lint.sha256`、`README.md:31`、`:70`、`W/vitest.config.ts`、`W/fake-timers.test.ts`、日期炸弹的测试）、不可动的（`e2e/`、产品代码、`api/`、迁移、设计与 spec、plan）、回归的边界、已知的环境间歇、证据的写法、超线文件的规则。
- [ ] **Step 8 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）；提交 `docs(M8/P1): P1a 的收尾回填（§9、M6-M8-07 的 T17、三次 CI 的作业数）；P1b 阶段记录的骨架；设计 §12、§14`。

### T2 基线、桶重与测试集合（M7-M8-25.2 的本机一半；只出台账）

**Files：**
- Create（台账）：`L/t2-ci-baseline.py`、`L/t2-ci-baseline.md`、`L/t2-weights.py`、`L/t2-boot.json`

**Interfaces：**
- Produces：每桶的秒数与测试数（`L/t2-weights.md`）；`TestPermissionMatrix` 的本机墙钟与格数；四个测试集合的基线（T3、T4 的“前”）。

- [ ] **Step 1 CI 的基线**：`t2-ci-baseline` 读 PA 的 `ci-46443794839`、`ci-t15`、`ci-cp1`、`ci-fin`、`ci-main`，每个作业一行：映像、作业与各步的秒数、bootstrap 秒数；算第 0 路作业里非 bootstrap 的部分（作业 − bootstrap）与 47307054481、47315205446（同树同映像）各步的比，写 `L/t2-ci-baseline.md`。
- [ ] **Step 2 桶重**：`python3 L/run-check.py t2-boot-json sh -c 'cd server && go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap > ../.superpowers/sdd/M8-P1b-ci-structure/t2-boot.json'`（一套容器，约 19 分钟）；`t2-weights`：`L/t2-weights.py` 取每个顶层测试 run 到 pass/fail/skip 事件的墙钟、按 `printf %s 名字 | cksum` 的第一个数对 100 取余归桶，出 `L/t2-weights.md`（每桶秒数与个数、合计、与 `ok` 行的差、`TestPermissionMatrix` 的墙钟与它的子测试数）。合计与包时长相差超过 5% 先查。
- [ ] **Step 3 测试集合**：`t2-go-list`（`cd server && go test -list . ./internal/bootstrap`，去掉末行，应为 787）；`t2-vitest-files`（`cd web/apps/web && pnpm exec vitest list --filesOnly`）；`t2-turbo-test-tasks`（`pnpm exec turbo run test --dry=json`，取 `tasks[].taskId`）；`t2-unit-full`（`make test-web TURBO_QUIET=--output-logs=full`，各包与 `W` 的 Test Files、Tests）。
- [ ] **Step 4**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`（今天的两路）；台账记 bootstrap 两路秒数（T3 的比较基线）与 `cp0-test-web` 的秒数（T2 之后应是重放，C3 的 RED 旁证）。别的红照“已知的环境间歇”或先查根因。

### T3 第三路 server 作业（C1 (a)，M6-04、M7-M8-25.1、-25.5）

**Files：**
- Modify：`tools/go-test-shard.sh`（`:1-23` 的注释与分法、`:40` 的一行、`:47` 加 `-v`）；`.github/workflows/ci.yml:24-30`；`README.md:31`
- Create（台账）：`L/ci-shape.py`、`L/t3-cuts.py`、`L/t3-partition.sh`；改 `L/gates.sh` 的 test 一项为三路

**Interfaces：**
- Consumes：`L/t2-weights.md`、`L/t2-ci-baseline.md`。
- Produces：`bash tools/go-test-shard.sh <shard> <shards> <timeout>`（接口不变）；脚本里 `cuts=(0 P0 P1 100)`，第 k 路 `[cuts[k], cuts[k+1])`，`shards` 不等于段数或表不从 0 严格递增到 100 即以用法错误（exit 2）退出；`python3 L/ci-shape.py [--skip web]`（不合即列出每一处、exit 1）。

- [ ] **Step 1 核对与 RED**：写 `L/ci-shape.py`（spec §2.3 的各项：并发组与权限、三个作业的期限与矩阵、e2e 的 `needs`、没有别的 `timeout-minutes`、`MK` 的 `GO_TEST_TIMEOUT ?= 20m`）；基线上 `t3-ci-shape-base` → 失败于 server 与 web 的矩阵（只此两处）。写 `L/t3-partition.sh`（截取入库 `GS` 到算出名单与核对 `-run` 为止的一段，改 `cd` 到 `server/`，末尾打印名单；对每一路跑，并集与 `t2-go-list` 比、两两求交）；基线上 `t3-partition-before`（`SHARDS=2`）→ 过。
- [ ] **Step 2 切点**：`t3-cuts`：`L/t3-cuts.py` 以 `t2-weights` 的桶重 × CI 对本机的比（P1a 的 fin、main 两次两路之和对本机 `cp0` 两路之和）、第 0 路的非 bootstrap 部分与第 1、2 路约 50 秒的 setup 与编译，列出 P0 ∈ [15, 40]、P1 ∈ [P0+20, 85] 的候选与各路的比值（第 0 路作业 / 1500、第 1、2 路 bootstrap / 1200 与作业 / 1500），取最大比值最小的；再加 §9 的 M8 增量、× 1.30 估到 P8。台账 `Ruling:` 写选定的 (P0, P1) 与估计；估到 P8 任一路过七成五即停下报告主控。
- [ ] **Step 3 改**：`GS` 改为切点表与自检，bootstrap 那次 `go test` 加 `-v`，分路一行加 CPU 数（`getconf _NPROCESSORS_ONLN`），开头注释写历史与切点的来历（指 `SR` §3）；`CI:29-30` 矩阵 `[0, 1, 2]`，`:24-25` 的注释写负责人 2026-12-03 批准 C1 (a)、再改路数须负责人同意；`README.md:31` 改三路（`make test-shard SHARD=<路> SHARDS=3`）。`L/gates.sh` 的 test 一项改跑 `SHARDS=3` 的三路（标签 `<前缀>-test-shard0/1/2`）。
- [ ] **Step 4 GREEN**：`t3-bash-n`（`bash -n tools/go-test-shard.sh`）；`t3-partition-after`（`SHARDS=3`）→ 并集等于全集、两两不交；`t3-ci-shape`（`--skip web`）→ 过。
- [ ] **Step 5 变异**（`mutate.py`）：`t3-mut-gap`、`t3-mut-overlap`（改 `GS` 算上下界的一行，跑 `t3-partition.sh`）→ 各被抓住；`t3-mut-cuts-order`（表里 P0、P1 对调，跑 `bash tools/go-test-shard.sh 1 3 20m`）→ exit 2；`t3-mut-ci-timeout`（`CI` 的 server `timeout-minutes: 25` → `30`，跑 `ci-shape`）→ 失败。
- [ ] **Step 6 本机三路**：`make test-shard SHARD=k SHARDS=3`（`t3-shard0`、`t3-shard1`、`t3-shard2`，依次）全过；三行的个数之和为 787；三路的 bootstrap 秒数各不超过 `cp0-test-shard1`，超过即停下查；台账记三路的秒数与日志行数（`-v` 之后）。
- [ ] **Step 7 提交** `ci(M8/P1): server 作业加第三路——bootstrap 按名字的桶以切点表分三路，第 0 路仍少分，bootstrap 带 -v 以量矩阵的墙钟（负责人 2026-12-03 批准 C1 (a)）`。

### T4 web 作业拆成两路（C5 (a)，M7-M8-11）

**Files：**
- Modify：`Makefile`（`:142-144` 之后加 `test-web-shard`）；`.github/workflows/ci.yml:50-88`；`README.md:70`
- Create（台账）：`L/t4-make-n.sh`、`L/t4-partition.py`

**Interfaces：**
- Produces：`make test-web-shard WEB_SHARD=<k>/<n>`——各路都跑 `$(TURBO) run test --filter=web $(TURBO_QUIET) -- --shard=$(WEB_SHARD)`，第 2 路先跑 `$(TURBO) run test --filter='!web' $(TURBO_QUIET)`；`make test-web` 不改。

- [ ] **Step 1 RED**：`L/t4-make-n.sh` 读 `make -n test-web-shard WEB_SHARD=1/2` 与 `2/2` 的命令，核第 k 路带 `--shard=k/2`、各包那一行只在第 2 路；基线上 `t4-make-n-base` → 失败（没有这个目标）；`t4-ci-shape-before`（`ci-shape`，不跳过 web）→ 只败在 web。
- [ ] **Step 2 改**：`MK` 加目标（注释：持续集成的 web 任务分两路，`W` 的 vitest 按文件平分，第 1 路另有生成物、lint、knip 与构建，所以各包的单测放第 2 路；各路合起来与 `make test-web` 相同）；`CI` 的 web 改矩阵（`name: web (${{ matrix.shard }})`、`fail-fast: false`、`matrix: shard: [1, 2]`；Generated code、Lint、Unused code、Build 四步 `if: matrix.shard == 1`；单测一步 `make test-web-shard WEB_SHARD=${{ matrix.shard }}/${{ strategy.job-total }}`；`:54-58` 的注释续写负责人 2026-12-03 批准 C5 (a) 与拆法、再改须负责人同意）；e2e 的 `needs: [server, web]` 不改。`README.md:70` 写持续集成分两路、本机 `make test-web` 全跑。
- [ ] **Step 3 GREEN**：`t4-make-n` 过；`t4-web-partition`：`W` 的 `vitest list --filesOnly --shard=1/2`、`--shard=2/2` 的并集等于 `t2-vitest-files`、两两不交（`list` 不认 `--shard` 就以两路运行的 `--reporter=json` 核文件，台账写明）；`turbo run test --filter='!web' --dry=json` 的 test 任务加 `web#test` 等于 `t2-turbo-test-tasks` 的 test 任务；`t4-ci-shape`（全部）过。
- [ ] **Step 4 本机两路**：`t4-shard1`、`t4-shard2`（`make test-web-shard WEB_SHARD=k/2 TURBO_QUIET=--output-logs=full`）都过；`W` 两路的 Test Files、Tests 之和等于 `t2-unit-full` 的 `W`，各包的数只在第 2 路且与 `t2-unit-full` 相等；两路的秒数记下，第 1 路的 lint 等之外两路相差过三成则台账 `Ruling:`（各包挪第 1 路或维持）。
- [ ] **Step 5 变异**：`t4-mut-no-packages`、`t4-mut-fixed-shard`（改 `MK`，跑 `t4-make-n.sh`）→ 失败；`t4-mut-web-timeout`（`CI` 的 web 25 → 30，跑 `ci-shape`）→ 失败。
- [ ] **Step 6**：`t4-keywords`（`node tools/keywords.mjs`）；提交 `ci(M8/P1): web 作业拆成两路——web 应用的单测按文件平分，第 1 路另跑生成物、lint、knip 与构建，第 2 路另跑各包的单测（负责人 2026-12-03 批准 C5 (a)，组成见 P1b spec R3）`。

### T5 本机单测不走 turbo 的缓存（C3 的一半，M7-M8-07.7）

**Files：**
- Modify：`turbo.json:45-63`；`README.md:70`
- Create（台账）：`L/t5-dry.py`

- [ ] **Step 1 RED**：基线（T4 之后、改 `TJ` 之前）上 `make test-web` 连跑两次，第二次 `t5-red-replay`：不到两秒，turbo 的汇总里 test 任务都是缓存。
- [ ] **Step 2 改**：`TJ` 的 `test`、`@nerve/api-client#test`、`web#test` 各加 `"cache": false`（R5）；`README.md:70` 加“不走 turbo 的缓存，每次真跑（M7-M8-07.7）”。
- [ ] **Step 3 GREEN**：`t5-dry`（`pnpm exec turbo run test --dry=json`，`L/t5-dry.py` 核每个 `test` 任务解析后的定义 `cache` 为 `false`、构建任务照旧缓存）；`t5-green-second`（再跑 `make test-web`：真跑，秒数记下）。
- [ ] **Step 4 变异**：`t5-mut-web-cached`（去掉 `web#test` 的 `"cache": false`，跑 `t5-dry`）→ 失败。
- [ ] **Step 5**：`make lint-web`（`t5-lint-web`，`check:format` 管 `turbo.json`）；提交 `build(M8/P1): 本机的单测不走 turbo 的缓存（负责人 2026-12-03 选定 C3）`。

### T6 golangci-lint 的档案与 Playwright 的依赖（C4，M6-04 的一半、M6-06）

**Files：**
- Create：`tools/golangci-lint.sha256`；（台账）`L/t6-tools.sh`
- Modify：`Makefile:10`、`:66-73`；`.github/workflows/ci.yml:44-46` 之前（缓存一步）、`:130-134`（注释）

**Interfaces：**
- Produces：`make tools`（目标名不变）：已装的版本对即止；否则取 `$(BIN_DIR)/golangci-lint-$(GOLANGCI_LINT_VERSION)-<goos>-<goarch>.tar.gz`（不在才下载），以 `tools/golangci-lint.sha256` 里同名的一行核 sha256，不符即删档案、报错；核过才解出 `$(BIN_DIR)/golangci-lint`。表里没有这一行即报错。
- `L/t6-tools.sh <fresh|offline|tamper> <BIN_DIR>`：在台账的临时目录里跑 `make tools BIN_DIR=…`，按情形预置档案或在 `PATH` 前放必败的 `curl`。

- [ ] **Step 1 校验和**：`t6-sums`：`gh release download v2.13.2 -R golangci/golangci-lint -p 'golangci-lint-2.13.2-checksums.txt' -D <台账的临时目录>`，取四种平台的行写入 `tools/golangci-lint.sha256`；linux-amd64 与 darwin-arm64 两个档案另下载、`shasum -a 256` 核对相同。
- [ ] **Step 2 RED**：基线的 `MK` 上 `t6-tamper-base`（`L/t6-tools.sh tamper`）→ 照样装上（基线不看档案，经 `install.sh` 另取），即“篡改的档案不被拒”。
- [ ] **Step 3 改**：`MK` 的 `tools` 照 Interfaces 改写（不再 `curl … install.sh | sh`；注释写 C4 与来历）；`CI` 第 0 路在 Lint 之前加 `actions/cache@v6`（路径是档案，键 `golangci-lint-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('tools/golangci-lint.sha256') }}`，`if: matrix.shard == 0`，注释写缓存的是档案、用前照样核）；`:130-134` 的注释加 C4 的决定与理由（spec §2.6）。
- [ ] **Step 4 GREEN**：`t6-fresh`（空目录：下载、核、装上，`--version` 为 2.13.2）、`t6-offline`（档案在、`curl` 必败：照样装上）、`t6-tamper`（档案被换：失败、档案被删、没有程序）。
- [ ] **Step 5 变异**：`t6-mut-no-verify`（去掉比较的那一句，跑 `t6-tools.sh tamper`）→ 篡改的档案被装上，检查失败。
- [ ] **Step 6**：`t6-lint-go`（`make lint-go BIN_DIR=<台账的临时目录>`，以刚装的程序跑）；`t6-ci-shape`；`t6-keywords`；提交 `build(M8/P1): golangci-lint 的档案按锁定版本与校验和缓存、每次用前核对；Playwright 依赖维持在线安装并写明理由（负责人 2026-12-03 选定 C4）`。

### T7 vitest 的日期炸弹与显式的 `now`（M7-M8-07.7）

**Files：**
- Create：`web/apps/web/fake-timers.test.ts`；（台账）`L/probes/shift.mjs`、`L/probes/shift-self.test.ts`
- Modify：`web/apps/web/vitest.config.ts`；`web/packages/editor/src/editor-block-menu.test.tsx:145`（之前一行）；按结果：`t7-pin-full` 与扫查里红的测试

**Interfaces：**
- Produces：`W/vitest.config.ts` 的 `test.fakeTimers.now`（2026-12-01T04:00:00Z，数值写 `Date.UTC(2026, 11, 1, 4)`；配置传给工作进程，用数而不是 `Date`）；守卫两格：`useFakeTimers()` 之后 `Date.now()` 等于这一刻；`useFakeTimers({ now: X })` 之后等于 X。

- [ ] **Step 1 RED**：先写守卫，跑 `t7-red-guard`（`pnpm --filter web exec vitest run fake-timers.test.ts`）→ 第一格因起点是机器日期失败。
- [ ] **Step 2 改与 GREEN**：配置加 `now`（注释：不带 `now` 的假时钟从这一刻起，不读机器日期，M7-M8-07.7；测试自己的 `now` 盖过它）；`t7-green-guard` 过。
- [ ] **Step 3 全量**：`t7-pin-full`（`pnpm --filter web exec vitest run`）；红的逐个看：原来读了机器日期——照它的意图写自己的 `now`，或把 `setSystemTime` 挪到 `useFakeTimers` 之后；不改断言；台账一行一个文件写原因与改法。全过为止（`t7-pin-full-<n>`）。
- [ ] **Step 4 变异**：`t7-mut-no-pin`（去掉配置的 `now`，跑守卫）→ 第一格失败。
- [ ] **Step 5 位移的自检**：`L/probes/shift.mjs` 照 `tf-shift` 把全局 `Date` 换成从 `TF_SHIFT_TO` 起走的子类；注入的办法实施时定（`NODE_OPTIONS=--import=<绝对路径>`，或台账的临时配置拷入、跑完删，台账写明）；`t7-shift-self`：`shift-self.test.ts` 拷进 `W` 与 utils 各跑一次，断言读到的年份是位移的年份 → 过（再不注入跑一次 → 失败，证明它测的是位移）。
- [ ] **Step 6 扫查**：`W`、editor、ui、utils、constants、i18n 各在 `TF_SHIFT_TO` = 2026-12-31T12:00:00Z、2028-06-01T12:00:00Z、2031-06-01T12:00:00Z 跑一次（`t7-sweep-<包>-<日期>`，18 次）。红的逐个判：炸弹即修（写明 `now` 或改相对日期），`t7-bomb-<名>-red`（同一位移、修前）与 `-green`（修后，位移与不位移各一次）；不是炸弹的写理由。`api-client` 的 `node --test` 读一遍有没有日期，照实记。
- [ ] **Step 7 `editor-block-menu.test.tsx:145`**：读清楚只假 `setTimeout`、`clearTimeout` 的原因，`t7-block-menu-allfake`（台账的拷贝改为全假，看计数与结果）核实；在 `:145` 之前加一行英文注释写明（或改，台账 `Ruling:`）。
- [ ] **Step 8**：`make lint-web`、`make test-web`（真跑）、`make knip`；提交 `test(M8/P1): vitest 的假时钟从配置的固定时刻起，不读机器日期；web 包与应用移日期扫查（M7-M8-07.7）`（拆分提交按实际）。

### T8 bootstrap 的日期炸弹（SRa §7 第 1 条，M7-M8-07.7）

**Files：**
- Create（台账）：`L/t8-census.sh`、`L/t8-census.md`、`L/t8-sweep.md`、`L/probes/zz_probe_clock_offset_test.go`、`L/probes/zz_probe_datebomb_<名>_test.go`
- Modify：按结果，炸弹所在的测试（只改日期的来源）

- [ ] **Step 1 普查**（只读）：`t8-census`：`L/t8-census.sh` 列 spec §2.8 的四部分（bootstrap 的 `time.Date(2026` 17 处；bootstrap 测试里 2025–2043 年的日期字符串 78 行；bootstrap 里别的年份的 `time.Date` 与 `issue_trim_jobs_test.go:36`；bootstrap 之外同时有固定日期与 `time.Now()`/`clock.System{` 的 22 个文件），数与 `draft-date-literals` 不符照实写。`L/t8-census.md` 每行一类（P、V、D、S）与理由，D 类写引爆的日子。
- [ ] **Step 2 位移的自检**：`t8-shift-self`：`mutate.py` 在 `BS/app_test.go` 的 `testConfig` 里 `Env: config.EnvTest,` 之后加 `Clock: config.ClockConfig{Offset: <到 2029-01-01T00:00Z 的时长>},`，跑台账的 `zz_probe_clock_offset_test.go`（起一个应用，读它的业务时钟是 2029 年）→ 过；不加时 → 失败。
- [ ] **Step 3 位移扫查**：`t8-sweep-2029`：同一改动下整包跑 `go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap`（一套容器）。失败的顶层测试写进 `L/t8-sweep.md`，逐个判：炸弹（普查的 D 或新发现）、位移的假象（写 file:line 的理由）、别的（先查）。超过 40 个即停下报告主控。
- [ ] **Step 4 修**：每个炸弹先写 `zz_probe_datebomb_<名>_test.go`（照抄测试、世界的业务时钟拨过引爆日，P1a `t4-datebomb-red` 的写法）→ `t8-bomb-<名>-red` 失败；照 `f29420a2` 改为相对业务时钟的时刻或钉住世界的时钟；`t8-bomb-<名>-green`（探针换成修后的测试）过、`-count=3`（`t8-touched`）过；`t8-probe-diff-<名>` 贴出探针与真测试只差拨钟的几行。
- [ ] **Step 5**：`make lint-go`（`t8-lint-go`）；有改动时提交 `test(M8/P1): bootstrap 的日期炸弹——……改取业务时钟的相对时刻`；没有炸弹：`Task 8: complete (no commits)`，结论写台账。

### T9 分支 CI 与 CI 的记录（主控；M7-M8-11.2–.5、-25.2、.4、.5、.8）

**Files：**
- Modify：`SR` §5、§6
- Create（台账）：`L/t9-ci.sh`、`L/t9-matrix-wall.py`、`L/ci-t9/`

- [ ] **Step 1 推送与等**：推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p1b <全 SHA>`；`t9-ci`：`L/t9-ci.sh` 以 `gh api` 只读取各作业的 JSON 与日志存进 `L/ci-t9/`，打印 spec §2.9 的各项。红了先查根因。
- [ ] **Step 2 核**：三路的个数之和为 787（或 T8 之后的实数）；web 两路 `W` 的 Test Files 之和等于 `t2-vitest-files`；CPU 数；`t9-matrix-wall`（`TestPermissionMatrix` 的 `=== RUN` 到 `--- PASS` 的时间戳差，与 T2 的本机数并列）；lint 的缓存未命中并已存下。
- [ ] **Step 3 记**：`SR` §5 的表（每个作业的秒数、关键步骤与各自的映像，P1a 的五次在前）；判别法（`SRa` 的 1256 对 790、本段各次）；`SR` §6：§9 照三路重算、web 两路加 P4、e2e 每片（spec §7 的 Q1）、25.8 的并列、25.5 的比较。任一作业越过期限的八成先报告主控。

### T10 分支保护、处理结果、阶段记录与检查点 1（主控）

**Files：**
- Modify：`HO8/M0-P6-release-notes.md`（`:20-23` 一节之下）、`HO8/M6-closeout.md`（M6-M8-04、-06 之下）、`HO8/M7-closeout.md`（07.7、M7-M8-11、-25 之下）；`SR` §1–§8；`D:514`

- [ ] **Step 1 C2**：`t10-branch-protection`（`draft-branch-protection` 的四个只读请求）；照 spec §2.10 判；负责人没改则 P6-3 写“待负责人（主控已请）”、不关闭，交主控跟进。
- [ ] **Step 2 处理结果**：16 行各写“**处理结果（M8/P1b）：**”（spec §1 表的“预期的结论”照实改），25.3 写负责人的决定（§15 C1 (a)，2026-12-03），M7-M8-11 加 47315205446 的 1256 秒一句；`status` 不改。
- [ ] **Step 3 `SR`**：§1–§8（§3 各 Task 的 `Ruling:`，§4 两份日期普查与扫查的结论，§7 给 P2–P8 与收尾）；`t10-doc-links`、`t10-keywords`；提交 `docs(M8/P1): P1b 的处理结果与阶段记录`。
- [ ] **Step 4 检查点 1**：`sh L/gates.sh cp1`（三路）；`t10-default-list` 605；`t10-ci-shape`；`python3 L/run-check.py t10-no-e2e-change git diff --quiet 8b82bb37.. -- e2e`。
- [ ] **Step 5 分支 CI**：推送准确的 HEAD，`wait-run.sh`；`SR` §5 加这一行；lint 的缓存命中、没有下载、核对的一行在日志里。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检 `sh L/gates.sh fin`（三路）、`fin-ci-shape`、`fin-no-e2e-change`；最终分支 CI（照 T10 Step 5）；`git merge --no-ff codex/m8-p1b`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），web 两路与 server 三路按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1b-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P1b 一行与 `SR` §9 的合并之后的几项由下一段的 T1 回填。

**超限时的拆法**：现在 10 个 Task。T7 的全量或扫查红得多（过 20 个文件），或 T8 的位移扫查停在 40 个，在实施前把那一个一分为二（T7 分“钉 now”与“扫查”；T8 分“普查”与“扫查与修”），仍在 16 个以内（`D:443`）。
