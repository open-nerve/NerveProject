# M8 / P1a plan：不稳测试与守卫

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后一次新的审查，全部 Task 之后整分支审查）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`（T1 写）。

**Goal：** 把会让默认 CI 或发布候选运行失败的 21 行不稳测试与守卫查到根因、修掉或守住，每个守卫带一个让它失败的变异，第一个提交把 phase 改为 `M8/P1`。

**Architecture：** 只动测试、测试夹具、测试容器的助手与本机说明；产品代码只在 T12 查实根因在编辑器的图片读取时改。每个间歇先以确定性的复现（探针、替身或降速，放台账不入库）看它失败，再修，再以变异证明守卫生效；查不到根因的进 `SR` 的偶发清单。不加接口、表、迁移、依赖，`.github/` 不动。

**Tech Stack：** 既有 Go 1.27、pgx、River、testcontainers-go；Playwright 1.63、testcontainers 12.1（node）；React/tiptap/vitest。不加依赖。

**Spec：** [P1a spec](../specs/P1a-flaky-tests-guards.md)（§2 是合同，§3 的 R1–R15 是裁定）；设计 [M8 设计](../M8-design.md) §12。缩写同 spec（`D`、`HO8`、`BS`、`E`、`C`、`K`、`V0`、`R03`、`L`、`SR`）。台账 `L` = `.superpowers/sdd/M8-P1a-flaky-tests-guards/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p1a`，分支 `codex/m8-p1a`，基线是设计与本 spec、plan 合入 main 的 noff（T1 以 `git rev-parse` 取全 SHA）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- phase（`:443`）：“P1a 的第一个实现提交把关键词的 `phase` 改为 `M8/P1`，之后每段改为 `M8/P<k>`（拆开的段共用一个号：P1a、P1b 都是 `M8/P1`，P2a–P2c 都是 `M8/P2`，P7a–P7c 都是 `M8/P7`），收尾改为 `M8/closeout`（M3-03）；纯设计分支不改 phase。”
- 段的节奏（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”
- 归类，CI 结构不在 P1a（`:432`）：“会让默认 CI 或发布候选运行失败的不稳测试进 P1a（只在本机、且不碍发布候选的进 v0 之后），CI 的结构与余量进 P1b”；P1b 的边界（`:448`）：“CI 结构，照 §15 C 的决定（下文）：加第三路 server 作业（C1）；……turbo 的 `web#test` 不缓存与日期炸弹的扫查（C3）；golangci-lint 按锁定版本与校验和缓存……（C4）；web 作业拆成两个（C5）”。
- P1a 的验证（`:447`）：“每个守卫有让它失败的变异；各作业的秒数与映像从这段起照 M7-M8-11.2 记”；不等负责人（`:474`）：“| P1a | — | — |”。
- 变异（`:363`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 文件上限（`:554`）：“硬规则：超线文件加行前先拆”。
- 上报（`:5`）：“常规设计、预检、实现、deep-review、`--no-ff` 集成、CI 和归档照 M5–M7 的节奏连续推进；架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**硬规则**（`R03` §3，`:37-61`）：`plane/`、`refer/` 只读、不在其内跑 git；`make test`、`make e2e`、每个 Playwright 配置一次只跑一个套件；不停、不重建、不重启已有的容器，不动 Docker Desktop、开发库与别的项目或会话的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；不用 `stash`、`clean`、`reset --hard`，还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`。

**本段的纪律**：
- **测试先行**：有行为变化的 Task 先写确定性的复现或测试，看它因所测性质失败（不是编译失败、不是超时在别处），留 RED 收据，再改到绿；只改故事的 Task 以探针或变异代 RED。每个守卫至少一个能让它失败的变异（下表），只有竞态杀得死的不算；预期存活的对照单列并写理由。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录下跑，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`。台账的行照 M7：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — <标签> → 失败（…），restored=yes`、`Task N: 对照 — …`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：复现与降速的探针（Go 的临时 `zz_probe_*_test.go`、Playwright 的临时 spec）写在台账、拷进 worktree 跑、跑完删掉；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **超线文件**（`wc -l` 于基线）：`BS/project_write_locks_test.go` 426、`E/stories/issue/i2-update-issue.spec.ts` 525、`i18-search.spec.ts` 500、`i4-list-order-calendar.spec.ts` 555、`collaboration-interactions.spec.ts` 798、`E/stories/files/f16-content-lifetime-page.spec.ts` 827、`web/packages/editor/src/editor-images.test.tsx` 472：只做净行数不增的改动；要净增就先按职责或场景拆开（纯搬移、单独提交，Go 的 `--- PASS` 同名同数、e2e 的 `--list` 前后同名同数）。新文件约 400 行以内，版权头 `Copyright (c) 2026-present OpenNerve`。
- **回归的边界**：既有断言不改；允许的改动只有：本 plan 点名的等待、定位与顺序；T4 的搬移；T5 两份 `hostport.go` 的 `startPublished` 让起容器的函数多收一个端口（既有断言不变）；T10 的 I4 拆文件与一个断言的期限；T11 的 G2 改写（断言的数据与结论不变，时刻来源变）。别的断言要变，先停下报告。
- **第 1 路**：本机以检查点 0 的 bootstrap 第 1 路秒数为基线，超过 +30 秒先停下查；本机 Go 两路因 M6-M8-05 失败且重跑一次仍不过，以分支 CI 为准并记录。
- **已知的环境间歇**：M6-M8-05（testcontainers 的端口、“invalid port”）与 M6-M8-07（F11 的 `ERR_ABORTED`，T12 修好之前）只重跑一次、记下；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `test/fix/docs/refactor(M8/P1)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；lint 过了再提交，用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **只读或晚到的描述上的等待**（T8）：归档的工作项与只看的访客没有 `contenteditable="true"`，只认可编辑编辑器的等待会挂到期限。钉：T8 Step 6 的 `review-interactions.spec.ts:263` 归档一支与 F16 `:672` 的访客只读一段在 chromium、firefox 下照过，F16 的展开等的是 `.ProseMirror`（可编辑与只读都有）。
2. **两个启动同时选到同一个主机端口**（T5、T6）：并行的 Go 包、global setup 里同时起的 Postgres 与 S3。钉：T5 的 `TestPickNeverGivesAPortTwice`（进程内连取不重号）与既有的 `startPublished` 重试格（第一口被拒即换口，至多三次）；T6 的 `host-port.spec.ts` 同样两格。
3. **本机唯一的非回环 IPv4 是 TUN，或覆盖变量写错**（T7）：夹具应报错并列出候选，不退回 TUN。钉：`lan-address.spec.ts` 的“只有 TUN 即报错”与“覆盖为本机没有的地址即报错”两格。
4. **为一处中止放宽观察器，吞掉真失败的读**（T12）：钉：修了编辑器则观察器一行不改（`git diff` 为空）；取 F11 局部放过时，T12 Step 6 的变异“放过任何资产的中止读”让 `t12-ctl-other-abort` 那格（别的资产被中止的读）照旧失败。
5. **等待掩盖真回归**（T2、T10）：等待放在锁之后、或更长的期限让坏表格也“过”。钉：T2 每类一个“去掉等待即失败”的确定性复现，补的等待都在第一把锁或墓碑之前（Step 5 的核对）；T10 的变异“列表只取 99 行”在 15 秒后照败。

## 性质与变异

| 性质 | 变异（标签） | Task |
|---|---|---|
| 补了启动等待的测试不被启动任务插队 | 每类去掉补的等待，探针让任务排在持有者之后（`t2-mut-<类>`） | T2 |
| m-2（若修）先等启动任务再扣项目锁 | 去掉 `:67` 之前的等待（`t2-mut-m2-no-wait`） | T2 |
| 锁检查不被在途的分发误报、不与它死锁 | 探针里去掉 `waitForFanouts`（`t3-mut-nowait-no-wait`、`t3-mut-exclusive-no-wait`） | T3 |
| 资产清理的间隔够这个测试用 | `asset_fixture_test.go:37` 改一分钟（`t4-mut-cleanup-1m`） | T4 |
| 排除的标签都有自有锁序测试 | 登记表删去 `asset`（`t4-mut-registry-no-asset`） | T4 |
| Go 测试容器的端口在段内、不撞占用 | `pickHostPort` 返回 0（`t5-mut-pick-zero`、`t5-mut-s3-pick-zero`）；不试绑（`t5-mut-no-bind-check`）；不记已发（`t5-mut-no-reservation`） | T5 |
| e2e 测试容器同上 | 同三种（`t6-mut-…`） | T6 |
| 局域网地址跳过 TUN | 恢复“第一个非回环”（`t7-mut-first-ipv4`） | T7 |
| 描述之下的点击等编辑器 | 探针里去掉加的等待（`t8-mut-i8`、`t8-mut-i10`、`t8-mut-f16`） | T8 |
| 收集箱描述的定位唯一 | 改回 `[contenteditable]`（`t9-mut-locator`） | T9 |
| H20 的窗口杀得死它守的变异 | 每个窗口一个产品变异，6 倍降速（`t9-mut-h20-<行>`） | T9 |
| I4 先等表格再查表头 | 列表只取 99 行（`t10-mut-99-rows`）；表头 `aria-sort` 恒为 `none`（`t10-mut-aria-sort`） | T10 |
| G2 的日子由拨好的时钟定 | 目标改 23:59:50（`t11-mut-midnight`）；offset 为 0（`t11-mut-real-clock`） | T11 |
| 撤销不重读已有图片（若修） | 撤回修复（`t12-mut-revert`） | T12 |
| C7（若修） | 按根因定，名字写台账 | T13 |

## Tasks

### T1 phase、回填、台账与检查点 0（主控）

**Files：**
- Modify：`tools/keywords.json:2`；`docs/v0/M8-open-release/handoffs/M7-closeout.md`（`:200` 之后插一段）；`docs/v0/M8-open-release/M8-design.md:513`（§14 的 P1a 一行）、`:447`（§12 的 P1a 一行链本 spec 与 plan）
- Create：`docs/v0/M8-open-release/reviews/P1a-flaky-tests-guards-review.md`（`SR` 骨架）；`L/` 下的工具与 `L/implementer-brief.md`

**Interfaces：**
- Produces：`L/run-check.py`、`L/mutate.py`、`L/wait-run.sh`、`L/archive.py`、`L/doc-links.py`（取 `.superpowers/sdd/M8-design/`，台账路径改 `L`）；`L/gates.sh <前缀>`（七项：gen-check、lint-go、test 两路、lint-web、knip、test-web、build+e2e）、`L/final.sh <前缀>`（七项之后八个页面配置：m7-pages、m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content，每个 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次），都取 M7/P8 归档的同名脚本、只改路径；基线数：`cp0` 的第 0、1 路秒数，`t1-default-list` 的条数。

- [ ] **Step 1 核对基线**：`git rev-parse HEAD HEAD^1 HEAD^2`（noff 的双父），`python3 L/run-check.py t1-default-list sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list'`，末行应为 594（本段之后 604，spec §2.14）；不符照实写、改 spec 与本 plan 的数。
- [ ] **Step 2 phase**：`K:2` 改 `"M8/P1"`；`python3 L/run-check.py t1-keywords node tools/keywords.mjs` → exit 0。提交 `test(M8/P1): 关键词的 phase 改为 M8/P1`（这是 P1a 的第一个实现提交）。
- [ ] **Step 3 回填 M7-M8-11.1**：以 GitHub 的作业接口只读取 run 46443794839 的 web 作业各步秒数与 runner 映像（`gh run view 46443794839 --json jobs`；`gh` 未登录时读 Actions 页的作业与步骤，收据 `t1-ci-46443794839`）；在 `HO8/M7-closeout.md:200` 之后插“**处理结果（M8/P1，回填第三个数）：**”一段（spec §2.1 的数与出处、三次连续都在八成之内、由收尾以指针关闭）。
- [ ] **Step 4 `SR` 骨架与设计**：`SR` 九节（spec §2.1）；设计 §14 的 P1a 一行改“进行中”、链本 spec、plan 与预检；`python3 L/run-check.py t1-doc-links python3 L/doc-links.py` → 0 broken。提交 `docs(M8/P1): …`。
- [ ] **Step 5 检查点 0**：`sh L/gates.sh cp0`；台账记 bootstrap 第 0、1 路秒数（第 1 路是 +30 秒的基线）。

### T2 启动任务与锁测试（M5-06e、M7-M8-07.2、-07.5）

**Files：**
- Modify：普查判为“要等”的 bootstrap 测试（只在第一把锁或墓碑之前加一行 `waitForStartupRuns(t, w.pool)`，带一行注释指向本条）；若 m-2 要修：`BS/row_lock_fixture_acquisition_test.go:67`（之前一行）
- Create（台账）：`L/t2-footprints.md`、`L/t2-candidates.sh`、`L/t2-census.md`、探针 `L/probes/zz_probe_startup_test.go`

**Interfaces：**
- Consumes：`waitForStartupRuns(t *testing.T, pool *pgxpool.Pool)`（`BS/issue_world_test.go:105`）；`queuedRun(t, pool, holder uint32, sql string, args ...any) (take func() pgx.Tx)`（`BS/startup_run_stand_in_test.go:25`）；`waitForCompletedKinds(t, pool, want map[string]int, logs *lockedBuffer)`（`BS/all_periodic_jobs_test.go:72`）。
- Produces：普查名单（`SR` §4）；偶发清单的行（若有）。

- [ ] **Step 1 足迹**：读六个启动任务（`waitForStartupRuns` 列的六个 kind，各自的 worker 与 SQL），`L/t2-footprints.md` 每个任务一行：锁什么（表、行、模式）、读写什么、file:line。
- [ ] **Step 2 候选**：`L/t2-candidates.sh` 以 `git grep` 列出 `BS/*_test.go` 里调 `lockedTables(`、`holding(`、`acquireFixtureRow(` 或 SQL 含 `FOR UPDATE`、`FOR NO KEY UPDATE`、`FOR SHARE`、`LOCK TABLE`、`NOWAIT`、`SET deleted_at` 的顶层测试，减去同一函数里已有 `waitForStartupRuns`/`waitForCompletedKinds` 或用 `newObservedIssueWorld*` 的（收据 `t2-candidates`）。
- [ ] **Step 3 逐个判**：`L/t2-census.md` 每个候选一行：持有或断言的东西、相交的足迹、判据（阻塞的探针、`NOWAIT`、行数、墓碑复原、应用只剩一个连接）、处理（补等待 / 不需要与理由）。扣住三个连接的测试单列一节。
- [ ] **Step 4 每类的 RED**：每一类补法各挑一个代表测试，探针照抄它、在扣锁之后以 `queuedRun` 让替身（照足迹里那个任务的语句）排在持有者之后，跑（`t2-red-<类>`），看原断言失败；替身不让它失败的类，改用“挑世界”的探针（建世界后启动任务未完成就扣锁，等它排到持有者之后再发请求，至多试 10 个世界）。两种都复现不了：这一类写进偶发清单，不补。
- [ ] **Step 5 补等待**：照 Step 3 的“要等”逐个补在第一把锁或墓碑之前；`python3 L/run-check.py t2-order sh -c '…'`（台账的小脚本核每处 `waitForStartupRuns` 的行号小于同一函数里第一处锁或墓碑的行号）。
- [ ] **Step 6 GREEN 与变异**：每类的探针在补了等待的测试上通过（`t2-green-<类>`）；`mutate.py t2-mut-<类>` 去掉代表测试的那一行 → 探针失败。补过的测试各 `-count=3` 跑一次（`t2-touched`）。
- [ ] **Step 7 m-2**：探针照抄 `TestRowFixtureAcquisitionWaitsBeforeMemberRecheck`，在 `:72` 之后 `queuedRun(t, w.pool, first.Conn().PgConn().PID(), "SELECT 1 FROM projects WHERE id=$1 FOR NO KEY UPDATE", w.web)`（`t2-red-m2`）。失败：在 `:67` 之前补 `waitForStartupRuns`，以“挑世界”的探针核修前失败、修后通过，`t2-mut-m2-no-wait`；不失败：`Ruling:` 写“机制成立、探针分得清”，不改，偶发清单的“已核”一栏。
- [ ] **Step 8 时长**：`python3 L/run-check.py t2-shard1 make test-shard SHARD=1 SHARDS=2`，bootstrap 第 1 路与 `cp0` 比，超过 +30 秒先停下报告主控；`make lint-go`（`t2-lint-go`）。
- [ ] **Step 9 提交** `test(M8/P1): 启动任务的普查——足迹相交的锁测试在第一把锁之前等启动任务`（名单在 `SR`，由 T14 抄入）。

### T3 分发与锁检查（R10，M7-M8-07.1）

**Files：**
- Modify：`BS/assets_resources_test.go:89`（之前一行）、`BS/asset_s3_recovery_test.go:88`（之前一行）、`BS/issue_draft_resources_test.go:25`（之前一行）、`BS/asset_image_account_first_test.go:40`（之前一行）
- Create（台账）：`L/probes/zz_probe_r10_test.go`

**Interfaces：**
- Consumes：`waitForFanouts(t *testing.T, pool *pgxpool.Pool)`（`BS/notification_fixture_test.go:182`）；`lockedTables(t, pool, tables, mode string) pgx.Tx`（`BS/issue_write_locks_test.go:384`）。

- [ ] **Step 1 RED（NOWAIT）**：探针建 `assets_resources_test` 的世界，另开事务 A 持收件人在 `users` 的行 `FOR UPDATE`，建有收件人的工作项，等分发的后端以 `pg_blocking_pids` 排在 A 之后；以 `pg_locks` 记它此时持有的 `KEY SHARE` 行（台账写是哪几行）；照 `:89-103` 的形状对那几行 `FOR UPDATE NOWAIT` → 失败（`t3-red-nowait`）。
- [ ] **Step 2 RED（EXCLUSIVE）**：同一挡法下 `lockedTables(t, pool, issueTables, "EXCLUSIVE")` → 40P01 或锁超时（`t3-red-exclusive`）。
- [ ] **Step 3 补等待**：四处各在第一把锁之前加 `waitForFanouts(t, w.pool)`，注释“R10（`R03:134`）：在途的分发持 KEY SHARE，M7-M8-07.1”。
- [ ] **Step 4 GREEN**：探针在放开 A、`waitForFanouts` 之后再做两种检查 → 通过（`t3-green`）；`mutate.py t3-mut-nowait-no-wait`、`t3-mut-exclusive-no-wait`（探针里去掉等待）→ 回到失败。
- [ ] **Step 5 回归**：四个测试 `-count=10`（`t3-four`）；`make lint-go`。提交 `test(M8/P1): 四处锁检查先等通知的分发（R10）`。

### T4 测试前提的守卫（M7-M8-07.3、-07.4）

**Files：**
- Modify：`BS/purge_late_deletion_test.go:20-40`；`BS/issue_retention_interleaving_test.go:23-34`；`BS/project_write_locks_test.go:129-204`（搬出）
- Create：`BS/project_write_shapes_test.go`

**Interfaces：**
- Produces：`const purgeLateDeletionNeeds time.Duration`（`purge_late_deletion_test.go`）；`func newRetentionWorldWith(t *testing.T, also func(*config.Config)) issueWorld`（`BS/issue_retention_interleaving_test.go`，`newRetentionWorld` 改调它、行为不变）；`func ownLockOrders() map[string][]func(*testing.T)`（`project_write_shapes_test.go`，用函数而不是包级变量，免得登记的测试经 `writesOnAProject` 回指时成初始化环）；`writesOnAProject(ops []apitest.Operation, rows []matrixRow) []string` 签名不变；`TestEachOwnLockOrderTagNamesItsTests(t *testing.T)`。

- [ ] **Step 1 量**：`TestPurgeParentCascadesUnprocessedIssueRows` 本机 `-count=3` 的最长用时（`t4-purge-time`）与最近三次 CI 日志里的用时；`purgeLateDeletionNeeds` = 最长 × 5，向上取整到分钟，台账写数。
- [ ] **Step 2 RED（07.3）**：先写守卫——世界改由 `newRetentionWorldWith(t, func(cfg *config.Config){ interval = cfg.Files.CleanupInterval })` 建，`interval < purgeLateDeletionNeeds` 即 `t.Fatalf("M7-M8-07.3: the next asset cleanup (every %s) must stay out of this test's %s window", …)`；以 `mutate.py t4-mut-cleanup-1m`（`asset_fixture_test.go:37` 的 `CleanupInterval: time.Hour` → `time.Minute`）看它在守卫处失败。
- [ ] **Step 3 GREEN（07.3）**：干净的源跑这个测试（`t4-purge`）→ 过。
- [ ] **Step 4 搬移（07.4）**：`project_write_locks_test.go:129-204` 的说明、`writesOnAProject` 与 `TestWritesOnAProjectAreEachShape` 原样搬进 `project_write_shapes_test.go`；`go test -v` 的 `--- PASS` 名单前后相同（`t4-move-before`、`t4-move-after`）。单独提交 `refactor(M8/P1): writesOnAProject 搬出超线的 project_write_locks_test.go`。
- [ ] **Step 5 RED（07.4）**：写 `TestEachOwnLockOrderTagNamesItsTests`：`ownLockOrders()` 的每个键是契约里某个操作的标签、值非空；`TestWritesOnAProjectAreEachShape` 不改。先让 `ownLockOrders` 只有 `issue`、`planning` 两个键，`writesOnAProject` 改为按它排除 → `TestWritesOnAProjectAreEachShape` 失败（`createAsset` 被算进项目的写，`t4-red-registry`）。
- [ ] **Step 6 GREEN**：补 `asset` 一项（spec §2.4 的三组测试函数）→ 过（`t4-green-registry`）；`mutate.py t4-mut-registry-no-asset` → 失败。
- [ ] **Step 7 逐写核对**：三个标签下的每个写（`api/dist/openapi.yaml` 里非 GET 的 `issue`、`planning`（16）、`asset`（4））对到覆盖它的锁序测试（`git grep` 每个 operationId 在锁序测试里出现，收据 `t4-per-write`），表进 `SR` §4。有写没有锁序测试：先提交已做的，停下报告主控（spec §2.4）。
- [ ] **Step 8** `make lint-go`；提交 `test(M8/P1): 资产清理间隔的前提成为守卫；自有锁序的标签由登记表守住`。

### T5 Go 测试容器的主机端口（M6-05 的 Go 一半）

**Files：**
- Modify：`server/internal/platform/postgres/pgtest/hostport.go:13-57` 与 `hostport_test.go`；`server/internal/platform/s3test/hostport.go` 与 `hostport_test.go`（两份同样改）；`server/internal/platform/postgres/pgtest/pgtest.go:110-117`；`server/internal/platform/s3test/service.go:64-79`
- Create（台账）：`L/probes/zz_probe_ports_test.go`

**Interfaces**（两个包各一份，都不导出；不合成共用的包：`server/internal/archtest/rules_test.go:42`、`:251-258` 的 `platformPackagesAreIndependent` 不许平台的包互相导入）：
- Produces：`const hostPortFirst, hostPortLast = 20000, 32767`；`func pickHostPort() (int, error)`——段内、此刻在 `127.0.0.1` 与 `0.0.0.0` 都绑得上、本进程没发过的口；接缝 `func pick(candidate func() int, bindable func(int) bool) (int, error)`；`func hostPortRefused(err error) bool`（由 `hostPortTaken` 改名）——Linux 的 “programming external connectivity … address already in use”、“port is already allocated”，与 Step 1 实录的 Docker Desktop 文字；`startPublished(start func(port int) (C, error)) (C, error)`（`C` 为各包的容器类型）——至多三次，每次新 `pickHostPort`，被拒即删容器再起，别的错误立即返回，与今天相同。

- [ ] **Step 1 根因与文字（本机探针）**：① 在 55000–65535 里占住一批端口（`net.Listen` 0.0.0.0，台账写数），让 Docker 挑口连起 20 个 Postgres 容器，记失败数与签名（`t5-probe-vm-range`）；同样的占用下以段内显式端口起 20 个（`t5-probe-band`）→ 20/20。② 占住端口 p，以 `HostPort: p` 起容器，实录 Docker Desktop 的错误文字（`t5-probe-refusal-text`）。① 的前一半一次都没失败：照实写，根因的证据只剩 M6 的日志，仍照 R6 做。
- [ ] **Step 2 RED**：两个包的 `hostport_test.go` 各加 `TestPickGivesPortsInTheBandOnly`（候选序列含 0、49152、55000、60999、65535 与段内一个，只发段内的）、`TestPickSkipsAPortHeldOnTheHost`（真监听占住段内口 q，候选先给 q，发的不是 q）、`TestPickNeverGivesAPortTwice`（候选重复给同一口，第二次不发它）、`TestHostPortRefusedKnowsDockersTexts`（Linux 两种与 Step 1 实录的一种为真；“context deadline exceeded”、nil 为假）；既有的 `startPublished` 各格断言不变，起函数多收一个 `port`。补空实现后跑，看新格因性质失败（`t5-red`）。
- [ ] **Step 3 实现**：两份 `hostport.go` 逐字同改；`pgtest.go` 以 `testcontainers.WithHostConfigModifier` 把 `5432/tcp` 绑到选出的口；`s3test/service.go:73-75` 的 `HostConfigModifier` 给 `8333/tcp` 带上 `HostPort`。`python3 L/run-check.py t5-copies bash -c 'diff <(sed 1,12d server/internal/platform/postgres/pgtest/hostport.go) <(sed 1,12d server/internal/platform/s3test/hostport.go)'` 只差容器类型的几行（台账贴出）。
- [ ] **Step 4 GREEN**：`go test -count=1 ./internal/platform/postgres/pgtest ./internal/platform/s3test`（`t5-green`）；Step 1 ① 的占用下 `go test -count=3 ./internal/platform/postgres/pgtest`（`t5-under-load`）过；`go test ./internal/archtest`（`t5-archtest`）过。
- [ ] **Step 5 变异**（pgtest 的一份三个、s3test 的一份一个）：`t5-mut-pick-zero`、`t5-mut-no-bind-check`、`t5-mut-no-reservation`、`t5-mut-s3-pick-zero` 各在所守的格失败。
- [ ] **Step 6** `make lint-go`；提交 `fix(M8/P1): Go 的测试容器在不与临时端口重叠的段里自选主机端口、被拒换口`。

### T6 e2e 测试容器的主机端口与本机说明（M6-05 的 e2e 一半、M7-M8-20.12、-20.13）

**Files：**
- Create：`e2e/fixtures/host-port.ts`、`e2e/stories/smoke/host-port.spec.ts`
- Modify：`e2e/fixtures/db.ts:52-58`；`e2e/fixtures/s3-container.ts:6-11`、`:21-27`（`start` 消息收 `port`）；`e2e/fixtures/s3.ts:117-180`；`README.md:18-21` 之后一条、`:89-110` 之间一条（指回前一条）

**Interfaces：**
- Produces（e2e 不受 Go 的架构测试约束，一份）：`export const hostPortBand = { first: 20000, last: 32767 } as const`；`export async function pickHostPort(): Promise<number>`；`export function choosePort(candidate: () => number, bindable: (port: number) => Promise<boolean>): Promise<number>`（纯检查用的接缝）；`export function hostPortRefused(error: unknown): boolean`（T5 的三种文字，加 testcontainers 的 “Timed out after … waiting for container ports to be bound to the host”）；`export async function onHostPort<C>(start: (port: number) => Promise<C>): Promise<C>`（至多三次）。

- [ ] **Step 1 RED**：`host-port.spec.ts`（用 `@playwright/test` 的 `test`，不开浏览器；标题不以故事编号开头）六格：段内、跳过被占、不重号、认出拒绝的文字（含 testcontainers 的绑定超时）、被拒换口重起至多三次、别的错误立即返回；跑 `--project=chromium e2e/stories/smoke/host-port.spec.ts` → 失败（`t6-red`）。
- [ ] **Step 2 实现** `host-port.ts`；`startPostgres` 以 `.withExposedPorts({ container: 5432, host: port })` 经 `onHostPort` 起；S3 子进程的 `LoopbackContainer` 用消息里的 `port`，`startS3` 被拒时关掉子进程、换口整体重起。
- [ ] **Step 3 GREEN**：smoke 过（`t6-green`）；`make build build-s3-fixture` 之后跑 s3 夹具的自检 `e2e/stories/smoke/s3-lifecycle.spec.ts`（`--project=s3-fixture`）与一个用 S3 的故事（`t6-s3`）；T5 Step 1 ① 的占用下跑一次 `e2e/stories/smoke/s1-server-ready.spec.ts`（`t6-under-load`）。
- [ ] **Step 4 变异**：`t6-mut-pick-zero`、`t6-mut-no-bind-check`、`t6-mut-no-reservation`。
- [ ] **Step 5 README**：spec §2.5 的“本机说明”写成“开发环境”里一条（端口段与原因、回收器的残余、守护进程超时的记法与“连续两次停下”、等回收器收尸与容器为 0 再等 20 秒、不动别的容器与 Docker Desktop），“端到端测试”里一条指回去；`t6-doc-links`。
- [ ] **Step 6** `make lint-web`、`make knip`；提交 `fix(M8/P1): e2e 的测试容器自选主机端口、被拒换口；README 写本机 Docker 的做法`。

### T7 局域网夹具（M7-M8-20.8、-20.9）

**Files：**
- Create：`e2e/fixtures/lan-address.ts`、`e2e/stories/smoke/lan-address.spec.ts`
- Modify：`e2e/fixtures/issue-collaboration-page.ts:1`、`:9-12`

**Interfaces：**
- Produces：`export function lanAddress(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>, override?: string): string`（规则见 spec §2.6；报错的消息列出全部候选与跳过的理由）。

- [ ] **Step 1 本机 RED**：`ifconfig` 有 `198.18.` 的 `utun` 时（`t7-tun`），`make build build-s3-fixture` 之后跑 C8/C12 的局域网一支（`collaboration-interactions.spec.ts:582` 所在的测试，`--project=chromium`）→ 败在 `/readyz`（`t7-red-lan`）。没有 TUN：记下，Step 5 交主控。
- [ ] **Step 2 RED（纯）**：`lan-address.spec.ts` 四格：`utun1024: 198.18.0.1` 在前、`en0: 192.168.1.20` 在后 → `192.168.1.20`；只有 `utun` 与回环 → 抛错且消息含 `198.18.0.1`；覆盖为 `192.168.1.20` → 它；覆盖为 `10.9.9.9`（表里没有）→ 抛错。跑 → 失败（`t7-red-pure`）。
- [ ] **Step 3 实现** `lanAddress`；`collaborationLANPage` 改调 `lanAddress(networkInterfaces(), process.env.NERVE_E2E_LAN_ADDRESS)`。
- [ ] **Step 4 GREEN**：纯检查过（`t7-green-pure`）；Step 1 的那一支开着 TUN 时全过（`t7-green-lan`）；`mutate.py t7-mut-first-ipv4` → 第一格失败。
- [ ] **Step 5** `make lint-web`；提交 `fix(M8/P1): 局域网夹具跳过代理的 TUN、可由 NERVE_E2E_LAN_ADDRESS 覆盖`。TUN 不在时台账写“20.8 待开着 TUN 补跑”，主控请负责人（spec §7）。

### T8 晚到的描述编辑器（M6-13*、M5-06i）

**Files：**
- Modify：`e2e/fixtures/issue-detail-page.ts:26-33`（加 `expandBelowDescription`，必要时 `descriptionMounted`）；`e2e/stories/issue/i8-sub-issues.spec.ts:110-111`；`e2e/stories/issue/i10-links.spec.ts:48-49`；按 Step 1 的结论：`i2-update-issue.spec.ts`、`i17-delete-issue.spec.ts`、`review-interactions.spec.ts`；`e2e/stories/files/f16-content-lifetime-page.spec.ts:143-146`、`:695-697`；`e2e/stories/files/f9-comment-files-page.spec.ts:154`、`:163`；`e2e/stories/files/f18-default-deployment.spec.ts:171`、`:236`
- Create（台账）：`L/probes/held-editor.spec.ts`

**Interfaces：**
- Consumes：`descriptionEditorMounted(page, issue: Pick<Issue, "id">)`（`issue-detail-page.ts:31`）；`holdEditorImplementation(page): Promise<{ held: string[]; release: () => void }>`（`e2e/fixtures/editor-chunks.ts:30`）。
- Produces：`export async function expandBelowDescription(description: Locator, trigger: Locator): Promise<void>`——等 `description` 可见，`trigger` 未展开才点，再 `expect(trigger).toHaveAttribute("aria-expanded", "true")`，不重点；只在只读页要点描述之下时：`export async function descriptionMounted(page: Page, issue: Pick<Issue, "id">): Promise<void>`（等 `[id="editor-container-<id>"] .ProseMirror`）。

- [ ] **Step 1 判**：照 spec §2.7 的表读六个文件全文，每个打开详情页之后的点击标出相对描述的位置（`main-content.tsx:71`、`:88`、`:98`、`:134`、`:153`），台账一行一个故事写“加 / 不加 + 理由”；18 个用 `openIssueDetail(` 的文件逐个写已守或判断（`t8-detail-files`）。
- [ ] **Step 2 RED（探针）**：`held-editor.spec.ts` 照抄 i8 `:110-113`、i10 `:48-51` 与 F16 的重连一条（`:593`）的打开与第一次点击，打开前 `holdEditorImplementation`，在目标的 `mousedown` 时 `release()`（按下与抬起夹着挂载）；chromium、firefox 各 `--repeat-each=6`（`t8-red-held`）→ 原写法在点击处失败（F16 是 `aria-expanded` 未变或文件选择器不来）。
- [ ] **Step 3 改**：i8、i10 在第一次点击之前 `await descriptionEditorMounted(page, <工作项>)`；Step 1 判为“加”的其余故事同（`i2-update-issue.spec.ts` 525、`i18-search.spec.ts` 500 行超线：要加行先按场景拆文件，单独提交，`--list` 前后同名同数）；`openFiles` 改为一行 `expandBelowDescription(c.document, c.trigger)`，`ownerFileReadOnly` 的 `:696` 同（净行数不增）；f9、f18 的评论附件照同一写法。
- [ ] **Step 4 GREEN**：探针对改后的写法 12/12 过（`t8-green-held`）；`t8-mut-i8`、`t8-mut-i10`、`t8-mut-f16`（探针里去掉等待）→ 失败。
- [ ] **Step 5 配置**：改过的文件在 m4-detail、m4-cleanup、m5-content 各跑 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次（`t8-m4-detail`、`-webkit` 等）；f18 在 m5-demo 跑一次。
- [ ] **Step 6 Review Focus 1**：`review-interactions.spec.ts:263` 的归档一支与 F16 `:672` 的访客只读段在 chromium、firefox 下过（含在 Step 5，台账单列这两格）。
- [ ] **Step 7** `make lint-web`；提交 `test(M8/P1): 描述之下的点击先等编辑器挂上——六个详情故事与 F16 的展开`。

### T9 收集箱描述的定位与 H20 的窗口（M7-M8-20.4、-20.5）

**Files：**
- Modify：`e2e/fixtures/intake-pages.ts:274-277`；按 Step 4 的结论：`e2e/stories/collaboration/h20-view-pages.spec.ts:111`、`:139`、`:168`、`:206`
- Create（台账）：`L/probes/intake-image.spec.ts`、`L/probes/h20-throttle.spec.ts`

- [ ] **Step 1 RED（20.4）**：探针给收集箱条目的描述放一张图片（照 `E/stories/files/f11-editor-images-page.spec.ts` 的造法），打开收集箱页，`intakeDescription(page, issue).click()` → strict mode 多元素（`t9-red-locator`）。
- [ ] **Step 2 改与 GREEN**：定位改为 `` intakeDetail(page).locator(`[id="editor-container-${issue.id}"] .ProseMirror`) ``，注释改“编辑器的根，可编辑与只读都是它”；探针过（`t9-green-locator`）；六处调用所在的三个文件 chromium 过（`t9-intake-files`）；`t9-mut-locator` → 探针失败。
- [ ] **Step 3 H20 的变异**：四个窗口各找它守的产品变异（M7/P6a 台账的 `t12-mut-late-seed-revives` 等；没有就照窗口的断言写一个让迟到的回答写进页面的变异），台账一行一个窗口。
- [ ] **Step 4 降速裁定**：`h20-throttle.spec.ts` 照抄第一个测试、开头 CDP `Emulation.setCPUThrottlingRate` 6，四个变异各跑 3 次（`t9-mut-h20-<行>`）。3/3 被杀：窗口留下；有没杀的：那一处改为“回答答到、`settled` 之后再两帧（`requestAnimationFrame` 两次）立即断言”，以同一变异核（3/3 被杀），台账 `Ruling:`。
- [ ] **Step 5** 第一个测试三种引擎的时长前后各记一次（`t9-h20-before`、`t9-h20-after`；WebKit 单独 `--workers=2`）；文件净增超过 25 行先把 `:283` 的键盘一条另起文件。`make lint-web`；提交 `test(M8/P1): 收集箱描述的定位改为 .ProseMirror；H20 的一秒窗口以降速的证据定留换`。

### T10 I4 的表格排序（M5-06h）

**Files：**
- Modify：`e2e/stories/issue/i4-list-order-calendar.spec.ts:267-375`（搬出）
- Create：`e2e/stories/issue/i4-table-order-page.spec.ts`；（台账）`L/probes/i4-throttle.spec.ts`

- [ ] **Step 1 拆**：`tableOrders` 与按列的四条故事（`:267` 起到它们的末尾）连同只有它们用的导入原样搬进 `i4-table-order-page.spec.ts`；`--list` 前后同名同数（`t10-list-before`、`t10-list-after`）。单独提交 `refactor(M8/P1): I4 的表格排序四条另起文件`。
- [ ] **Step 2 RED**：探针照抄一条（`label_name`），打开列表之后 CDP 降速 8 倍，3 次（`t10-red-8x`）→ 败在表头的 `aria-sort`。
- [ ] **Step 3 改**：选排序之后先轮询查询（原 `:358-360`），再 `await expect(tableRows).toHaveCount(100, { timeout: 15_000 })`（注释写 h13ci 的数与本 Task 量到的数），再查 `aria-sort`。
- [ ] **Step 4 GREEN**：探针对新写法 8 倍降速 3/3 过（`t10-green-8x`）；四条 chromium `--repeat-each=3` 过（`t10-repeat`）。
- [ ] **Step 5 变异**：`t10-mut-99-rows`（列表的页大小让第一页只到 99 行，台账写改的行）→ 15 秒后在表格的断言失败；`t10-mut-aria-sort`（`spreadsheet-header-column.tsx:33` 恒为 `"none"`）→ 在 `aria-sort` 失败。
- [ ] **Step 6** m4-list 配置 chromium+firefox、WebKit 单独各一次；`make lint-web`；提交 `test(M8/P1): I4 的表格排序先等一百行的表格再查表头`。

### T11 G2 (page) 不依赖运行的时刻（M6-16）

**Files：**
- Modify：`e2e/stories/planning/g2-cycle-status-page.spec.ts`（全文，约 125 → 130 行）

**Interfaces：**
- Consumes：`clockTest`（`e2e/fixtures/test.ts:103`）的 `clockWorld: ClockWorld`；`ClockWorld.advance(offset: string): Promise<ClockRun>`（`e2e/fixtures/clock.ts:16`、`:103-114`；`ClockRun` 有 `nerve.baseURL`、`api`）；`anotherBrowser(browser, baseURL, tokens, timezoneId?)`（`e2e/fixtures/workspace-pages.ts:17`）。
- Produces（文件内）：`function shanghaiNoonTwoDaysOn(now: Date): { at: Date; day: string }`——`day` = 上海此刻的日子加两天，`at` = `${day}T04:00:00Z`。

- [ ] **Step 1 RED（复现原失败）**：先把故事改成拨钟的写法，但目标取 `${day}T15:59:50Z`（那天上海的 23:59:50），offset = `Math.ceil((at − now)/1000)` 秒、`world.advance(`${s}s`)`，账户、项目、迭代都经 `advanced.api` 建，浏览器 `anotherBrowser(browser, advanced.nerve.baseURL, tokens, "Pacific/Pago_Pago")`；跑 chromium（`t11-red-midnight`）→ 在跨日处失败（`:121` 的消息或状态的断言）。
- [ ] **Step 2 改**：目标改为 `shanghaiNoonTwoDaysOn(new Date())`；删 `anotherDayZone`；`:63` 改为断言浏览器的真实日子不是 `day`、`:121` 改为以 `Date.now() + offset` 算的上海日子仍是 `day`；`test.setTimeout(60_000)`（两个 nerve 进程，H2–H4 (page) 的先例）；文件头注释写来历（M6-M8-16）。
- [ ] **Step 3 GREEN**：chromium `--repeat-each=3`（`t11-green`）与 m6-pages（chromium+firefox、WebKit 单独）各一次过。
- [ ] **Step 4 变异**：`t11-mut-midnight`（目标回到 23:59:50）→ 失败；`t11-mut-real-clock`（offset 为 0，`day` 照旧）→ 状态的断言失败。
- [ ] **Step 5** `make lint-web`；提交 `test(M8/P1): G2 (page) 把 nerve 的时钟拨到上海正午，不再依赖运行的时刻`。

### T12 F11 的中止读（M6-07，限时一天）

**Files：**
- Create：`web/packages/editor/src/editor-image-undo.test.tsx`（`editor-images.test.tsx` 472 行，不往里加）
- Modify（按根因）：`web/packages/editor/src/extensions/custom-image/components/node-view.tsx:24`、`use-image-read.ts` 或撤销所在的扩展；或 `e2e/stories/files/f11-editor-images-page.spec.ts` 的 `finish(expected)` 调用
- Create（台账）：`L/probes/f11-undo-reads.spec.ts`

- [ ] **Step 1 RED**：`editor-image-undo.test.tsx` 的 `test("does not read an existing image again when an undo follows a refused paste")`：正文含一张已有图片，照 F11 做一次被拒的粘贴再撤销，断言对那张图片的读（元数据与内容）次数在撤销前后不变；`pnpm --filter @nerve/editor exec vitest run src/editor-image-undo.test.tsx`（`t12-red`）。jsdom 里不失败：改用浏览器探针 `f11-undo-reads.spec.ts` 数撤销前后的 `GET /api/v0/assets/{id}` 与 `…/content`（`t12-red-browser`）。
- [ ] **Step 2 根因**：从 RED 的复现定是哪一个事务、节点视图为何被销毁重建（ProseMirror 的 `NodeView.update` 返回假，或撤销换了节点），`SR` §3 写根因与证据；台账 `Ruling:` 写“非预期 → 修编辑器”或“预期 → F11 局部放过”。
- [ ] **Step 3a 修编辑器**（非预期）：最小的修法让撤销不再重读（同一节点保留视图，或读按资产 id 复用已答到的快照）；Step 1 的测试过（`t12-green`）；`t12-mut-revert` → 失败；`make test-web`、F11、F12、F16 的页面故事（m5-content 配置）过；观察器不改。
- [ ] **Step 3b 局部放过**（预期）：F11 的 `finish` 传 `expected`，只认“撤销之后那一张复制品的读被中止”（资产 id 与三种引擎的中止文字）；探针 `t12-ctl-other-abort` 以 `route.abort` 中止另一张资产的读，断言 `finish` 照旧报错 → 过；`t12-mut-any-asset`（`expected` 放宽到任何资产的中止）→ 这个探针失败（`finish` 不再报错）。
- [ ] **Step 4** F11 在 m5-content（chromium+firefox、WebKit 单独）与 chromium `--repeat-each=5`（`t12-repeat`）都过。一天之内 Step 2 定不下：先提交已做的，停下报告主控，F11 进偶发清单。
- [ ] **Step 5** `make lint-web`、`make test-web`、`make knip`；提交 `fix(M8/P1): …`（按 3a/3b 写明）；3a 时 `docs/v0/frontend-changes.md` 的 M8 一节加一行（由 T14 统一写）。

### T13 C7 与 e2e 每片的余量（M6-01，C7 限时半天）

**Files：**
- Modify（按根因）：`e2e/stories/issue/collaboration-interactions.spec.ts:456-475`（净行数不增；要增先拆文件）
- Create（台账）：`L/probes/c7-recorder.spec.ts`、`L/t13-margin.md`

- [ ] **Step 1 证据**：读三次 CI 失败的记录与 trace 摘要（`HO8/M6-closeout.md:12`、`:25`、`:41`；`/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M6-P7c-integration-20261116/payload/worktree/.superpowers/sdd/P7c-palette-mobile/ci-evidence/` 与同目录的 `ci-main/`），台账按形状分三类。
- [ ] **Step 2 复现**：`c7-recorder.spec.ts` 照抄 `:423` 的故事，`addInitScript` 装 MutationObserver 记面板的 `data-leave`、`data-closed`、`hidden` 与 `getAnimations().length` 及 `performance.now()`；chromium 自然时序 `--repeat-each=40`、CDP 4 倍降速 `--repeat-each=40`（`t13-natural`、`t13-rate4`）；记每种形状出现的次数。
- [ ] **Step 3 定因**：每个候选（spec §2.12 的例子之外的也照此）以一个对照或变异证实或证伪（例：慢退场的规则改为对面板恒生效，看形状是否消失），台账逐条 `Ruling:`。
- [ ] **Step 4 修或记**：根因在故事的技法 → 只改故事，复现的探针修前有失败、修后 80 次全过，再以一个把修法撤回的变异核；根因在产品且用户可感 → 先提交已做的、停下报告主控；半天之内定不下 → 偶发清单（证据、形状、规则“再失败只重跑一次，再不过停下报告”）。
- [ ] **Step 5 余量**：`L/t13-margin.md`：main CI 46443794839、46429329789、46406483846 与本段检查点 1 的分支 CI 的 e2e 两片（作业、E2E 一步、runner 映像，`gh` 只读取），以慢映像的最坏值或快映像 × 1.30 比 2100 秒与 1680 秒，加上本段的增量估计（spec §2.14）；结论进 `SR` §5（本 Task 先写三次 main，检查点 1 的一行由 T14 补）。
- [ ] **Step 6** 改了故事时 `make lint-web` 与 m4-collaboration（chromium+firefox、WebKit 单独）；提交 `test(M8/P1): …` 或只记台账。

### T14 处理结果、`navigation.yaml`、阶段记录与检查点 1（主控）

**Files：**
- Modify：`HO8/M3-closeout.md`、`M5-closeout.md`、`M6-closeout.md`、`M7-closeout.md`（21 行各加“处理结果（M8/P1）”）；`docs/v0/frontend-changes.md`（T12 走 3a 时）；`SR`；`docs/v0/M8-open-release/M8-design.md:513`

- [ ] **Step 1 08.5**：`HO8/M7-closeout.md:165` 一条下写“处理结果（M8/P1，写明关闭）”：契约文件按模块一个、不受 400 行约束（`V0:444`），`navigation.yaml` 893 行、`issue.yaml` 3285、`planning.yaml` 1880 同理，不拆。
- [ ] **Step 2 处理结果**：spec §1 表的每一行在原交接的那一条下写做法、证据（`SR` 节、收据、提交）与“本段关闭”或“继续（去处）”；`status` 不改。偶发清单的行写清去 P8。
- [ ] **Step 3 `SR`**：§2 行 → Task；§3 各 Task 的 `Ruling:`；§4 普查名单、锁序逐写表、偶发清单；§6 本段增加的时长与两片的增量估计；§7 给 P1b 与 P8。`t14-doc-links`、`t14-keywords`；提交 `docs(M8/P1): …`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项与八个页面配置）；`t14-default-list` 应为 604；`sh -c '! git diff --name-only <基线>.. -- .github'`（`t14-no-ci-change`）；本机被注销时同一 HEAD 以新前缀只补没到的配置。
- [ ] **Step 5 分支 CI**：主控推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p1a <全 SHA>`；`SR` §5 记 web 三步、server 两路（作业、Test、bootstrap 与比例）、e2e 两片（作业、E2E 一步），各带 runner 映像（M7-M8-11.2）；T13 的余量表补这一行。

## 之后：整审、修复与集成（主控）

1. 一次新的只读整分支 deep-review（`fable`），重点是上面的 Review Focus 与“性质与变异”表；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh t15-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检 `sh L/final.sh fin`；分支 CI（照 T14 Step 5）；`git merge --no-ff codex/m8-p1a`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替）。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P1a 一行与 `SR` §9 由 P1b 的 T1 回填。

**超限时的拆法**：T2 的候选判下来要补的超过约 20 处，或 T12 的根因要改编辑器之外的扩展时，在实施前拆成 T2a（普查与补等待）/ T2b（m-2），T12a（根因）/ T12b（修与观察器），P1a 仍在 16 个 Task 以内（`D:443`）。
