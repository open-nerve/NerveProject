# M8 / P2a plan：事件

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a、P1b 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-06），待预检（`docs/reviews/re-104-M8P2a预检.md`，未写）。

**Goal：** 抽出共用的清理分页器（M6-M8-02、M7-M8-09.1 的清理一半），照 `D` §6.1 加新的发布点——迭代、模块、项目的 created、updated、unarchived，迭代转移，分诊，接受带 `intake`，关联的一次发布——定下逐类型的变化清单（spec §2.2），以测试钉住通知、导航、资产的订阅者不多做事，测写入基准前后；4 行交接各有处理结果，P1b 的文档回填完。

**Architecture：** 服务端的事件与清理：`server/internal/platform/purge`（新）、七个模块的清理接线、`planning`、`project`、`issue` 的发布点与它们的测试、`bootstrap` 的接线与组合测试；文档。事件的改动测试先行（单测与组合测试先 RED，再改，再 GREEN）；分页器是纯搬移，以“逐字等价、测试集合不变、清理的三项前后都过”代替测试先行；每个守卫有能让它失败的变异，“订阅者不多做事”的三个守卫另在基线上跑同一变异作对照（spec R9）。不加接口、契约、表、迁移、依赖与订阅者；`e2e/`、`web/`、CI 的配置不动。

**Tech Stack：** Go 1.27（标准库的 `uuid`）、River 0.47 的既有任务、PostgreSQL 18 的 testcontainers、既有的 `bootstrap` 测试帮手。不加依赖。

**Spec：** [P2a spec](../specs/P2a-events.md)（§2 是合同，§2.2 是逐类型的变化清单，§3 的 R1–R12 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.1、§3.2、§4.3、§6.1、§12。缩写同 spec（`D`、`HO8`、`BS`、`MOD`、`PF`、`R03`、`L`、`PR`、`SR`、`SRb`、`PB`）。台账 `L` = `.superpowers/sdd/M8-P2a-events/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2a`，分支 `codex/m8-p2a`，基线 main `4cb84640`（`4cb84640df624effc753a2b7c49e795dc182812a`）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“P2a–P2c 都是 `M8/P2`”。
- P2a 的边界（`:449`）：“事件：抽共用清理分页器；§6.1 的新发布点（迭代、模块、项目的 created、updated、unarchived，迭代转移，分诊，接受带 `intake`，关联的一次发布）”；验证：“事件形状；通知、导航、资产的订阅者不受影响（关联改为一次发布之后通知照旧）；`TestPurgeScale` 与清理守卫；写入基准前后”。
- 发布点（`:262-265`）：“变化照各自的字段，模块的负责人与成员算在 `_updated` 里。迭代进度的冻结（系统写的派生数据）不发布；模块链接的增删改不算 `module.updated`”；“状态、标签、视图、成员的写不发布”；“迭代转移在它的事务里以一次 `PublishAll` 发布每个被移的工作项一个 `issue.updated`；分诊（接受之外）发布 `issue.updated`；接受的那个 `issue.updated` 加 `intake` 的变化；关联的创建由逐个 `Publish` 改为一次 `PublishAll`”；“只加事件与变化，不改已有事件的形状；事件形状的测试同改；通知、导航、资产现有的订阅者不因新事件、新变化与关联的一次发布多做事，各以测试钉住；P2a 测 M4 的写入基准前后（M7/P1b 的先例）”。
- 变化（`:118`）：“字段名与动态的字段一致……只改了 `sort_order` 的写不投……指向别的资源的变化只给 `old_id`、`new_id`……逐类型的变化清单由 P2a 的 spec 定。”
- 分页器（`:238`）：“清理用 P2a 先抽出的共用分页器……今天七份逐字相同的 `app/purge.go`，不加第八份”。
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；合并用 `--no-ff`；一次只跑一套会起容器的检查，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`）；不用 stash、clean、reset --hard、强推，不 checkout/restore 文件；实现者不带 `model`，审查者是只读的 `fable`；新测试守 P1b spec §2.3 的日期规则。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：事件的改动先写测试、留 RED，再改、GREEN；分页器的搬移先在基线上留 `t2-copies` 的 RED 与三项清理的收据，搬完逐字比、测试集合比、三项重跑；每个守卫至少一个能让它失败的变异（下表，写明改哪个文件），只有竞态杀得死的不算；“通知不多做事”的三个变异另在基线上跑一次作对照（T2），改后被杀才算钉住。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`ci1-…`、`ci2-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`。台账的行照 P1b：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — …，restored=yes`、`Task N: 对照 — …`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: 改已有测试 — <file>（spec 的哪一节点名）`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：台账的探针（`L/probes/zz_probe_*_test.go`）拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **回归的边界**：既有断言不改，除了 spec 点名的“事件形状的测试同改”（§2.5–§2.9 各节末的名单），逐个记台账；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名），不往近 400 行的文件里加（`BS/notification_issue_writes_test.go` 390 行、`MOD/project/module.go` 374、`MOD/issue/app/update_core.go` 372）；改到的文件超过 400 行时只做净行数不增的改动，要增先拆（纯搬移、单独提交）。
- **范围**：只动 spec 写的文件；`e2e/`、`web/`、`api/`、迁移、`deploy/`、`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh` 不动（`cp1-e2e-scope`、`cp1-ci-scope` 守着）；`tools/keywords.json` 只由 T1 改 phase。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `refactor/feat/test/docs(M8/P2)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **搬移是逐字的**（T3）：`PF/purge` 与基线的 `app/purge.go`、`purge_test.go` 只差改名、包名与包注释；七个模块的步骤表、次序、`Protected` 一个不改；asset 不并。钉：`t3-body-diff`、`t3-purge-tests`、`t3-copies`；`TestPurgeScale`、清理守卫、清理演练与 T2 的收据并列；`t3-mut-drop-step` 证明目录守卫仍看得见接线。
2. **发布在写的事务里、在写之后，时刻与执行者是这次写的**（T4–T8）：钉：组合测试的探针核 `postgres.Tx(ctx)` 与写下的行；一格探针出错则请求失败、行不变（变异：吞掉发布的错误）。
3. **只在真有改动时发布**（T4、T5）：迭代、模块的不改照旧在写之前返回；项目的空改照旧写、不发布；恢复没归档的不发布。钉：单测与组合测试各一格，变异 `t4-mut-noop`、`t5-mut-noop-update`、`t5-mut-unarchive-noop`。
4. **变化照 spec §2.2**（T4–T7）：字段名、次序、值的写法、id 只填 OldID/NewID、没有值是 nil。钉：`CycleChanges`、`ModuleChanges`、`ProjectChanges` 的表驱动单测与字段名的变异。
5. **已有事件的形状不变**（T6–T8）：关联的 N 个事件与逐个发布时相同、只是一次交付；接受的事件只在最前多一条 `intake`；别的事件一个不动。钉：`issue_hierarchy_events_test.go`、`relation_requested_on_test.go` 的断言不改；`t7-mut-intake-last`。
6. **订阅者不多做事**（T6–T9）：目录守卫钉住 13 个订阅者与各自的类型；转移、分诊、关联的通知守卫在改后被杀、在基线存活（`t2-ctl-*` 对 `t6/t7/t8-mut-*`）。接受的通知只有位置由 0 变 1。
7. **端口与接线**（T6）：转移端口由 issue 的 `New` 造、拿 `BatchEvents`，`Provided` 不再有它，planning 在 issue 之后构造；读者前后 `git grep` 记台账。
8. **写入基准与新测试的落路**（T2、T9）：前后各两次并列；新测试的桶与路照切点表。
9. **处理结果的措辞**（T10）：M4-01*、M3-01* 写“继续（P2c）”，M6-02 关闭，M7-M8-09.1* 清理一半关闭。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 分页器翻页、换表、拒坏输入照旧 | `t3-purge-unit`（两格单测随搬移而来）、`t3-body-diff` | `t3-mut-no-advance`（`if page.Scanned == 0 {` → `if page.Scanned < 0 {`）→ `TestPurgeCursorResume`；`t3-mut-limit`（`limit < 1 ||` → `limit < 0 ||`）→ `TestPurgeCursorRejectsInvalidInput` | `server/internal/platform/purge/purge.go` | T3 |
| 七个模块的清理步骤照旧接上 | `t3-purge-guards`、`t3-purge-scale`、`t3-files-drill`（基线 `t2-*`） | `t3-mut-drop-step`（`Provide` 去掉 `issue_links` 一步）→ `TestPurgeCatalogCoversTablesAndIncomingKeys` | `server/internal/modules/issue/module.go` | T3 |
| 没有第八份分页器 | `t3-copies`（基线 `t2-copies` RED，7 处） | — | — | T3 |
| 迭代、模块的事件与变化 | `t4-domain`、`t4-app`、`t4-events`（RED `t4-red-*`） | `t4-mut-no-publish`（`UpdateCycle` 去掉发布）→ 单测与组合；`t4-mut-field`（`CycleChanges` 的 `"end_date"` 写成 `"target_date"`）→ 单测；`t4-mut-noop`（`update_cycle.go` 的 `case !changed:` → `case false:`）→ “不改不发布”一格；`t4-mut-members`（`ModuleChanges` 不出减的成员）→ 单测；`t4-mut-unarchive`（恢复不发布）→ 单测与组合；`t4-mut-ignore-error`（吞掉发布的错误）→ 回滚一格 | `server/internal/modules/planning/app/*.go`、`domain/` 的变化文件 | T4 |
| 项目的事件与变化 | `t5-domain`、`t5-app`、`t5-events` | `t5-mut-field`（`ProjectChanges` 漏 `timezone`）→ 单测；`t5-mut-noop-update`（空的变化也发布）→ 单测与组合；`t5-mut-unarchive-noop`（恢复不看原来归档没有）→ 单测与组合；`t5-mut-ignore-error` → 回滚一格 | `server/internal/modules/project/app/*.go`、`domain/` 的变化文件 | T5 |
| 转移一次发布、每个被移的工作项一个 | `t6-app`、`t6-events` | `t6-mut-first-only`（`PublishAll(ctx, events)` → `events[:1]`）→ 单测与组合；`t6-mut-no-publish` → 同上 | `server/internal/modules/issue/app/cycle_transfer.go` | T6 |
| 转移不多发通知 | `TestWorkItemWritesThatNotifyNoOne` 的转移一格 | `t6-mut-notify-cycles`（`updatedFields` 加 `"cycles": true`）→ 转移一格失败；对照 `t2-ctl-notify-cycles` 转移一格存活 | `server/internal/modules/notification/domain/changes.go` | T2、T6 |
| 分诊发布、接受的 `intake` 在前 | `t7-app`、`t7-events` | `t7-mut-no-triage-event`（接受之外不发布）→ 单测与组合；`t7-mut-intake-last`（`intake` 放到最后）→ 单测；`t7-mut-no-intake`（接受不传前置变化）→ 单测与组合 | `server/internal/modules/issue/app/triage_intake.go`、`update_core.go` | T7 |
| 分诊不多发通知 | `TestTriagingThroughTheApp` 的 “none of them notifies” 与接受一格 | `t7-mut-notify-intake`（`updatedFields` 加 `"intake": true`）→ 失败；对照 `t2-ctl-notify-intake` 存活 | `server/internal/modules/notification/domain/changes.go` | T2、T7 |
| 关联一次发布，事件不变 | `t8-app`、`t8-events` | `t8-mut-each`（逐个事件各一次 `PublishAll`）→ 组合的“恰一次交付”；`t8-mut-first-only` → 单测与组合 | `server/internal/modules/issue/app/create_relations.go` | T8 |
| 关联的通知照旧 | `TestNotificationsNameTheOtherEndsTheReaderReads`、`t8-events` 的分发任务数 | `t8-mut-fanout-first`（`fanouts.Enqueue(ctx, sent)` → `sent[:1]`）→ 两者失败；对照 `t2-ctl-fanout-first` 存活 | `server/internal/modules/notification/app/fanout_events.go` | T2、T8 |
| 已有订阅者不拿新类型 | `t9-catalog`（表照 `t2-subscribers`） | `t9-mut-nav-type`（导航的 `cascades` 加 `"planning.cycle_updated"`）、`t9-mut-notify-type`（通知的 `EventTypes()` 加 `"project.updated"`）→ 失败 | `server/internal/modules/navigation/app/favorite_cascades.go`、`notification/domain/changes.go` | T9 |

变异的确切旧串在实施时以 `grep -c` 核恰出现一次，写台账；上表的写法是它要做的事。

## Tasks

10 个 Task（设计估约 10 个，`D:449`）。检查点 0、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T10 是主控的。

### T1 P1b 的回填、phase、阶段记录的骨架与台账（主控，可派实现代理）

**Files：**
- Modify：`SRb`（`:3`、`:8`、§1 的 Task 表 `:42-62`、§5 的作业表、`:348`、`:356`、§8 `:555-557`、§9 `:560-578`）；`HO8/M7-closeout.md:234`；P1b spec（`:3`、§4 `:217-232`）、P1b plan（`:3`）；`D:449`、`:514`、`:515`；`tools/keywords.json:2`
- Create：`docs/v0/M8-open-release/reviews/P2a-events-review.md`（`SR` 骨架）

- [ ] **Step 1 基线**：`git rev-parse HEAD 4cb84640^1 4cb84640^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2a-events/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 605；`t1-pb-verify`（`python3 .superpowers/sdd/M8-P2a-events/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1b-integration-20261206`）`files` 为 4733。
- [ ] **Step 2 `SRb` §9 与状态行**（spec §2.1 第 1 项）：照 `PB/review-limited.md:14-19`（结论）与 `:39-66`（四条观察）、`PB/progress.md:459-468`、`PB/fin-*-receipt.json` 与日志、`PB/ci-fin/summary.txt`、`PB/ci-main/summary.txt` 写第 3–7 条与新的第 8 条（归档，`t1-pb-verify`）；bootstrap 三路以 `/usr/bin/grep -H` 逐个文件读（本机的 `grep` 是 ugrep 的函数，多个文件时不按次序打印）；状态行与“谁写哪一节”改为已完成。
- [ ] **Step 3 `SRb` §1 与 §5**（第 2 项）：Task 表加修复轮一行（`0d1bedd4`，9 个文件 +54 −35）；§5 的作业表加 47538861385 与 47542302914 两行（各作业的秒数、关键步骤与映像取自 `PB/ci-fin/`、`PB/ci-main/` 的 `summary.txt` 与 `jobs.json`）。
- [ ] **Step 4 12.5% 与缓存的出入**（第 3、4 项）：`HO8/M7-closeout.md:234`、`SRb:348`、`:356` 的 12.4% 改 12.5%（以 `PB/ci-ci2/jobs.json`、`PB/ci-ci3/jobs.json` 重算一次，台账写算式）；`SRb` §8 的“没有改的”加 spec `:138`、plan `:175` 的“缓存按分支隔离”一句。都是行内改。
- [ ] **Step 5 P1b 的抬头与设计**（第 5 项与设计）：P1b spec 状态行“已完成”、§4 的 A1–A14 勾上并各带出处（`SRb` 的节或收据），P1b plan 抬头写已完成（步骤不勾）；`D:514` 改“已完成”（合并 `4cb84640`、main CI 47542302914、15 个 Task，链 `SRb`）；`D:449` 行末链 P2a 的 spec、plan 与预检；`D:515` 照进度改。`wc -l` 前后 `D` 都是 766。
- [ ] **Step 6 phase**：`t1-keywords-before`（`node tools/keywords.mjs`）；`tools/keywords.json:2` 改 `M8/P2`；`t1-keywords`（82 条规则、3 个例外、无命中、无到期）。
- [ ] **Step 7 `SR` 骨架与简报**：`SR` 九节（spec §2.1）；`L/implementer-brief.md` 照预检的处置补改（起草者已改写为 P2a 的）。
- [ ] **Step 8 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords` 过；提交 `docs(M8/P2): P1b 的收尾回填（§9、修复轮、两次 CI、12.5%、缓存的出入、设计 §14）；关键词的 phase 改为 M8/P2；P2a 阶段记录的骨架`。

### T2 基线与对照（只出台账）

**Files：**
- Create（台账）：`L/probes/zz_probe_subscribers_test.go`、`L/t2-subscribers.txt`、`L/t2-purge-tests.txt`、`L/t2-bench.md`、`L/t2-*-evidence/`

**Interfaces：**
- Produces：T3 的“前”（测试集合、三项清理的收据）；T9 的表（13 个订阅者）；写入基准之前的两次；三个对照。

- [ ] **Step 1 测试集合**：`t2-go-list`（`cd server && go test -list . ./internal/bootstrap`，去掉末行，787）；`t2-purge-tests`（`go test -list .` 于七个模块的 `app`、`adapter/postgres` 与 `BS`，取含 `Purge` 的名字，进 `L/t2-purge-tests.txt`）；`t2-copies`（`sh -c '! git grep -n "type PurgeStep struct" -- server/internal/modules'`）→ exit 1、7 处。
- [ ] **Step 2 订阅者**：`L/probes/zz_probe_subscribers_test.go` 拷进 `BS`，以 `BS/events_test.go:262` 的零值端口写法调用 `eventSubscribers(...)`，打印每个订阅者的名字、`Handle`/`HandleAll`、类型（`t2-subscribers`，13 行，进 `L/t2-subscribers.txt`）；删掉拷贝。
- [ ] **Step 3 清理**（逐个，一套容器）：`t2-purge-guards`（`sh -c 'cd server && go test -p=1 -count=1 -timeout=30m -run Purge ./internal/bootstrap ./internal/modules/...'`）；`t2-purge-scale`（`sh -c 'cd server && NERVE_PURGE_SCALE=1 NERVE_PURGE_SCALE_EVIDENCE=<L 的绝对路径>/t2-purge-scale-evidence go test -p=1 -count=1 -timeout=30m -v -run "^TestPurgeScale$" ./internal/bootstrap'`）；`t2-files-drill`（`NERVE_FILES_DRILL=1`，`-timeout=20m -v -run "^TestFilesCleanupDrill$"`）。台账记秒数、`TestPurgeScale` 的删除行数与运行次数、演练两格的结果。
- [ ] **Step 4 写入基准**：`t2-bench-1`、`t2-bench-2`（`sh -c 'cd server && NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=<L>/t2-bench-<n> go test -p=1 -count=1 -timeout=20m -v -run "^TestThePatchBenchmark$" ./internal/bootstrap'`）；(i)、(ii) 两组的 p50 / p95 / 最大进 `L/t2-bench.md`。
- [ ] **Step 5 对照**（`mutate.py`，spec §2.3、R9）：`t2-ctl-notify-cycles`（`MOD/notification/domain/changes.go` 的 `updatedFields` 加 `"cycles": true`，跑 `-run '^TestWorkItemWritesThatNotifyNoOne$'`）→ 只有 “its cycle” 一格败、转移一格过；`t2-ctl-notify-intake`（加 `"intake": true`，跑 `-run '^TestTriagingThroughTheApp$'`）→ 过；`t2-ctl-fanout-first`（`MOD/notification/app/fanout_events.go:35` 的 `sent` 改 `sent[:1]`，跑 `-run '^TestNotificationsNameTheOtherEndsTheReaderReads$'`）→ 过。各 `restored=yes`。
- [ ] **Step 6**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 605 passed。别的红照“已知的环境间歇”或先查根因。

### T3 共用的清理分页器（M6-M8-02、M7-M8-09.1 的清理一半）

**Files：**
- Create：`server/internal/platform/purge/purge.go`、`purge_test.go`；（台账）`L/t3-normalize.sh`
- Delete：`server/internal/modules/{identity,issue,navigation,notification,planning,project,workspace}/app/purge.go`、同目录的 `purge_test.go`、各模块的 `module_purge.go`；`server/internal/bootstrap/purge_ports.go`
- Modify：七个模块的 `adapter/postgres/purge.go` 与它们的清理测试（含四份 `purge_pages_test.go`、`MOD/planning/adapter/postgres/module_rows_test.go`、`store_test.go` 里的游标）；七个模块根造 `Purger` 的文件（`module.go` 或 `provide.go`）；`BS/purge.go:12-23`、`BS/app_serve.go:25`、`BS/asset_deletions.go:31` 一带；`BS` 里用到这些类型的测试（`purge_catalog_test.go` 等，以 `git grep` 列全）

**Interfaces：**
- Produces：`package purge`——`type Batch struct{ Cutoff time.Time; After uuid.UUID; Limit int }`、`type Cursor struct{ Table string; After uuid.UUID }`、`type Page struct{ Scanned, Deleted, Blocked int; After uuid.UUID }`、`type Progress struct{ Cursor Cursor; Scanned, Deleted, Blocked int; Done bool }`、`type Step struct{ Table string; Protected bool; Delete func(context.Context, Batch) (Page, error) }`、`type Purger`、`func New(steps []Step) *Purger`、`(*Purger).Tables() []string`、`ProtectedTables() []string`、`Page(ctx, cutoff time.Time, limit int, cursor Cursor) (Progress, error)`——语义与基线的 `app.Purger` 逐字相同。bootstrap 的 `Purger` 接口：`Page(context.Context, time.Time, int, purge.Cursor) (purge.Progress, error)`。

- [ ] **Step 1 读者（前）**：`t3-readers-before`：`git grep -n` 旧名（spec §2.4 的名单），写台账。
- [ ] **Step 2 搬移**：照 spec §2.4 与 Interfaces 建 `PF/purge`（`purge.go` 自 `MOD/issue/app/purge.go`、`purge_test.go` 自 `MOD/issue/app/purge_test.go`，只改名与包），改七个模块、bootstrap 与测试；删副本。`gofmt`。
- [ ] **Step 3 等价**：`L/t3-normalize.sh` 照改名的表把基线（`git show 4cb84640:<路径>`）的两份文件替换之后与新文件 `diff`（`t3-body-diff`）：只差包名、包注释与引入；同一脚本核七份旧 `purge.go`、`purge_test.go` 在基线上逐字相同（除包注释）。
- [ ] **Step 4 GREEN**：`t3-copies`（同 `t2-copies` 的命令）exit 0；`t3-purge-tests` 与 `t2-purge-tests` 比（两个分页器测试只在 `PF/purge`、各一次，其余不变）；`t3-go-list` 与 `t2-go-list` 相同；`t3-build`（`cd server && go build ./... && go vet ./...`）；`t3-purge-unit`（`go test -count=1 ./internal/platform/purge`）；`t3-archtest`（`go test -count=1 ./internal/archtest`）；`t3-lint-go`（`make lint-go BIN_DIR=…`）；`t3-purge-guards`、`t3-purge-scale`、`t3-files-drill`（同 T2 的命令）都过，台账与 T2 的收据逐项并列；`t3-readers-after`（旧名只剩 asset 的）。
- [ ] **Step 5 变异**：`t3-mut-no-advance`、`t3-mut-limit`（改 `PF/purge/purge.go`，跑 `t3-purge-unit` 的命令）→ 各自的测试失败；`t3-mut-drop-step`（`MOD/issue/module.go` 去掉 `issue_links` 一步，跑 `-run '^TestPurgeCatalog'`）→ 失败（不败则照 spec §2.4 换一个、写台账）。
- [ ] **Step 6 提交** `refactor(M8/P2): 七个模块逐字相同的清理分页器抽成 platform/purge，模块与 bootstrap 改用它，行为不变（M6-M8-02、M7-M8-09.1 的清理一半）`。

### T4 迭代、模块的事件（`D:262`）

**Files：**
- Modify：`MOD/planning/domain/events.go`、`MOD/planning/module_events.go:12-14`、`MOD/planning/app/create_cycle.go`、`create_module.go`、`update_cycle.go`、`update_module.go`、`archive_cycle.go`、`archive_module.go`（与 `archive_event.go` 同处加造事件的帮手）、`MOD/planning/module.go:221-232`；已有测试 `BS/events_test.go:252-259`、`MOD/planning/app/archive_cycle_test.go:104-120`、`archive_module_test.go:108` 起，以及因 `Deps` 加 `Events` 要补假发布者的 use case 测试
- Create：`MOD/planning/domain/changes.go`、`changes_test.go`；`BS/planning_events_test.go`；use case 的单测加在各自已有的测试文件（不过 400 行）或新文件

**Interfaces：**
- Produces：`domain.EventCycleCreated`、`EventCycleUpdated`、`EventCycleUnarchived`、`EventModuleCreated`、`EventModuleUpdated`、`EventModuleUnarchived`；`planning.EventTypes()` 十个（今天的四个在前）；`domain.CycleChanges(before, after Cycle) []shared.Change`、`domain.ModuleChanges(before, after Module) []shared.Change`；`CreateCycleDeps`、`UpdateCycleDeps`、`CreateModuleDeps`、`UpdateModuleDeps` 的 `Events shared.EventPublisher`。

- [ ] **Step 1 RED**：写 `changes_test.go`（spec §2.5 的表驱动各格）、use case 的单测（各发布点恰一个事件与形状；不改、不恢复不发布；发布者出错则出错）、`BS/planning_events_test.go`（经 `newPlanningRouteWith` 与探针订阅者：建、改、空改、只改 `sort_order`、归档、恢复、再恢复，迭代与模块各一遍；探针核事务与写下的行；一格探针出错：500、行不变；日期相对业务时钟）；`t4-red-domain`、`t4-red-app`、`t4-red-events` 失败于“没有这个函数/类型”或“没有事件”。
- [ ] **Step 2 改**：照 spec §2.5；`events.go` 的包注释改写。
- [ ] **Step 3 GREEN**：`t4-domain`（`go test -count=1 ./internal/modules/planning/domain`）、`t4-app`（`./internal/modules/planning/...`）、`t4-events`（`-run` 新测试与同改的已有测试，`BS`）都过。
- [ ] **Step 4 同改的已有测试**：`TestPlanningEventDirectory` 的 `want`、`TestUnarchiveCycle`、`TestUnarchiveModule` 改为发布恢复（只改事件的一半），各记“改已有测试”；`git grep -n 'publish none\|publishes nothing'` 于 `MOD/planning` 的说明与注释，照新的发布点改写。
- [ ] **Step 5 变异**：`t4-mut-no-publish`、`t4-mut-field`、`t4-mut-noop`、`t4-mut-members`、`t4-mut-unarchive`、`t4-mut-ignore-error`（上表）各被抓住。
- [ ] **Step 6**：`t4-lint-go`；提交 `feat(M8/P2): 迭代、模块的创建、修改与恢复在写的事务里发布事件，变化照各自的字段（模块的负责人与成员在 updated 里）`。

### T5 项目的事件（`D:263`，M3-01 的项目一半）

**Files：**
- Modify：`MOD/project/domain/events.go`、`MOD/project/module_events.go:7`、`MOD/project/app/create_project.go`、`update_project.go`、`archive_project.go`、`MOD/project/module.go:328-334`；已有测试 `BS/events_test.go:227`、`MOD/project/app/archive_project_test.go:45-80`，以及因 `Deps` 加 `Events` 要补假发布者的 use case 测试
- Create：`MOD/project/domain/changes.go`、`changes_test.go`；`BS/project_events_test.go`

**Interfaces：**
- Produces：`domain.EventCreated`、`EventUpdated`、`EventUnarchived`；`project.EventTypes()` 为 `archived`、`deleted`、`created`、`updated`、`unarchived`；`domain.ProjectChanges(before, after Project) []shared.Change`；`CreateProjectDeps.Events`、`UpdateProjectDeps.Events`。

- [ ] **Step 1 RED**：`changes_test.go`（16 个字段各单改、几个一起、没有改动、id 与值的写法、`logo_props` 的 JSON）、use case 的单测、`BS/project_events_test.go`（经 `newProjectRouteWithPublisher` 与探针：建、改、空改、归档、恢复、恢复没归档的；事务与一格探针出错）；`t5-red-*` 失败。
- [ ] **Step 2 改**：照 spec §2.6。
- [ ] **Step 3 GREEN**：`t5-domain`、`t5-app`、`t5-events`。
- [ ] **Step 4 同改的已有测试**：`TestIssueEventDirectory` 里 project 的目录、`archive_project_test.go` 的 “unarchive ops” 一格；`EventArchived` 的注释。
- [ ] **Step 5 变异**：`t5-mut-field`、`t5-mut-noop-update`、`t5-mut-unarchive-noop`、`t5-mut-ignore-error`。
- [ ] **Step 6**：`t5-lint-go`；提交 `feat(M8/P2): 项目的创建、修改与恢复在写的事务里发布事件；空改与恢复没归档的不发布（M3-01 的项目一半）`。

### T6 迭代转移（`D:87`）

**Files：**
- Modify：`MOD/issue/app/cycle_transfer.go`、`MOD/issue/module.go`（`:74`、`:100`、`:173-176`、`:251`，`Module` 加 `PlanningTransfer()`）、`BS/app_modules.go:17-22`、`:51`、`:71`、`MOD/planning/app/issue_transfer.go:20-23`（说明）、`MOD/issue/app/cycle_transfer_test.go`；以 `issue.Provide(...).PlanningTransfer` 造路由的测试（`BS/planning_cycles_test.go:221` 等，`git grep` 列全）
- Create：`BS/issue_transfer_events_test.go`

**Interfaces：**
- Produces：`app.NewCycleTransfers(rows CycleTransferRows, events shared.EventBatchPublisher) *CycleTransfers`；`(*issue.Module).PlanningTransfer() PlanningTransfer`；`issue.Deps.BatchEvents shared.EventBatchPublisher`（原 `ArchiveEvents`）。

- [ ] **Step 1 读者（前）**：`t6-readers-before`：`git grep -n 'PlanningTransfer\|ArchiveEvents\|NewCycleTransfers'`，写台账。
- [ ] **Step 2 RED**：`cycle_transfer_test.go` 加：批发布者恰一次、N 个事件、次序与形状（spec §2.2）；没移的不调用；发布者出错则答错（`t6-red-app`）；`BS/issue_transfer_events_test.go`：经 planning 的转移接口移三个工作项，批的探针恰一次交付三个 `issue.updated`、在事务里；不移的转移没有交付（`t6-red-events`）。
- [ ] **Step 3 改**：照 spec §2.7；`ArchiveEvents` 改名 `BatchEvents`；转移端口挪到 `New`；接线与注释；测试的构造照新的写法。
- [ ] **Step 4 GREEN**：`t6-app`（`./internal/modules/issue/...`）、`t6-events`、`t6-transfer`（`BS` 里 `-run 'Transfer'` 的既有测试）、`t6-notify`（`-run '^TestWorkItemWritesThatNotifyNoOne$'`）都过；`t6-readers-after`。
- [ ] **Step 5 变异**：`t6-mut-first-only`、`t6-mut-no-publish`（改 `cycle_transfer.go`）；`t6-mut-notify-cycles`（同 `t2-ctl-notify-cycles` 的改法）→ 转移一格失败（台账与对照并列）。
- [ ] **Step 6**：`t6-lint-go`、`t6-archtest`；提交 `feat(M8/P2): 迭代转移以一次 PublishAll 为每个被移的工作项发布 issue.updated；转移端口由 issue 的 New 造，批发布者改名 BatchEvents`。

### T7 分诊与接受（`D:88-89`）

**Files：**
- Modify：`MOD/issue/app/triage_intake.go`、`update_core.go`（`updateLocked` 的前置变化参数）、`update_issue.go:49`、`update_intake.go:68`、`MOD/issue/module.go`（分诊的 `Events`）；已有测试 `MOD/issue/app/triage_intake_test.go`（`:104` 起的接受、`:259` 的 `TestTriageIntakeIssueMovesItsRow`）、`BS/intake_triage_test.go:226-228`
- Create：`BS/intake_triage_events_test.go`

- [ ] **Step 1 RED**：单测：九种非接受的情形各恰一个 `issue.updated`（`intake`，Old/New 照 spec §2.2）；接受的事件 `intake` 在前、状态在后；更新与收集箱编辑传 nil 时事件不变（`t7-red-app`）；`BS/intake_triage_events_test.go`：拒绝、暂缓、取消暂缓、标重复、接受各核事件（`t7-red-events`）。
- [ ] **Step 2 改**：照 spec §2.8。
- [ ] **Step 3 同改的已有测试**：`TestTriageIntakeIssueMovesItsRow` 的“no event”、接受的 `wantIssueEvent`、`TestTriagingThroughTheApp` 的 `sending{…, 0, state}` 改 1（spec R8），各记“改已有测试”。
- [ ] **Step 4 GREEN**：`t7-app`、`t7-events`、`t7-triage`（`-run '^TestTriagingThroughTheApp$'`）。
- [ ] **Step 5 变异**：`t7-mut-no-triage-event`、`t7-mut-intake-last`、`t7-mut-no-intake`；`t7-mut-notify-intake`（同 `t2-ctl-notify-intake`）→ 失败（与对照并列）。
- [ ] **Step 6**：`t7-lint-go`；提交 `feat(M8/P2): 分诊发布 issue.updated（变化 intake）；接受的那一个 issue.updated 在状态之前带 intake`。

### T8 关联的一次发布（`D:79`）

**Files：**
- Modify：`MOD/issue/app/create_relations.go:27`、`:98-103`、`MOD/issue/module.go:302`、`MOD/issue/app/events_test.go:13`、`issue_events_test.go:24`（假发布者加 `PublishAll`）与用到它们的测试的构造
- Create：`BS/issue_relation_publication_test.go`

- [ ] **Step 1 RED**：单测：一次请求关联三个，批的假发布者恰一次、三个事件，与逐个发布时的事件逐个相等（`t8-red-app`）；`BS/issue_relation_publication_test.go`：批的探针订阅者恰一次交付三个；通知的分发任务恰三个（`river_job` 的 `notification.fanout`），各自的参数与逐个发布时的字段相同（`t8-red-events`）。
- [ ] **Step 2 改**：照 spec §2.9。
- [ ] **Step 3 GREEN**：`t8-app`、`t8-events`、`t8-relations`（`BS` 里 `-run 'Relation'` 的既有测试）、`t8-notify`（`-run '^TestNotificationsNameTheOtherEndsTheReaderReads$'`）。
- [ ] **Step 4 变异**：`t8-mut-each`、`t8-mut-first-only`（改 `create_relations.go`）；`t8-mut-fanout-first`（同 `t2-ctl-fanout-first`）→ `t8-notify` 与 `t8-events` 失败（与对照并列）。
- [ ] **Step 5**：`t8-lint-go`；提交 `feat(M8/P2): 关联的创建一次 PublishAll，事件不变，通知的分发照旧`。

### T9 订阅者的目录、写入基准与新测试的落路

**Files：**
- Create：`BS/event_subscribers_test.go`；（台账）`L/t9-bench.md`、`L/t9-buckets.md`

- [ ] **Step 1 守卫**：照 `L/t2-subscribers.txt` 写 13 行的表与“九个新类型不在任何订阅者的类型里”一格；`t9-catalog` 过。
- [ ] **Step 2 变异**：`t9-mut-nav-type`、`t9-mut-notify-type` → 失败。
- [ ] **Step 3 写入基准**：`t9-bench-1`、`-2`（同 T2）；与 `t2-bench` 并列进 `L/t9-bench.md`；越过 spec §2.10 的线即停下报告。
- [ ] **Step 4 落路**：`t9-go-list` 对 `t2-go-list` 列新的顶层名；`t9-new-tests-json`（`go test -p=1 -count=1 -json -run '^(<新名>)$' ./internal/bootstrap`）取各自的墙钟；桶与路（`cuts=(0 24 60 100)`）进 `L/t9-buckets.md`。
- [ ] **Step 5**：`t9-lint-go`；提交 `test(M8/P2): 订阅者的目录守卫——13 个订阅者与各自的类型，新事件不进已有的订阅者`。

### 分支 CI 1（主控，T9 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p2a <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t9-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路。`SR` §5 记这一行（`SRb` §5 的写法）。红了先查根因；任一作业越过期限的八成先报告。

### T10 处理结果、阶段记录、检查点 1 与分支 CI 2（主控）

**Files：**
- Modify：`HO8/M3-closeout.md`（`:14` 一条之下）、`HO8/M4-closeout.md`（M8-01 之下）、`HO8/M6-closeout.md`（M6-M8-02 之下）、`HO8/M7-closeout.md`（M7-M8-09 第一条之下）；`SR` §1–§8；`D:515`

- [ ] **Step 1 处理结果**：4 行各写“**处理结果（M8/P2a）：**”（spec §2.11、R11），`status` 不改。
- [ ] **Step 2 `SR`**：§1–§8（§3 各 Task 的 `Ruling:`，§4 的变化清单与各发布点的证据、订阅者的目录、清理的前后、写入基准，§6 新测试的落路，§7 给 P2b–P8 与收尾）；`t10-doc-links`、`t10-keywords`；提交 `docs(M8/P2): P2a 的处理结果与阶段记录`。
- [ ] **Step 3 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`cp1-default-list` 605；`cp1-e2e-scope`（`git diff --quiet 4cb84640.. -- e2e web`）；`cp1-ci-scope`（`git diff --quiet 4cb84640.. -- .github Makefile turbo.json tools/go-test-shard.sh`）；`cp1-copies`。
- [ ] **Step 4 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，照 `SRb` §5 的判别法与分支 CI 1 比。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）、`fin-e2e-scope`、`fin-ci-scope`、`fin-copies`；最终分支 CI（照 T10 Step 4）；`git merge --no-ff codex/m8-p2a`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P2a 一行与 `SR` §9 合并之后的几项由 P2b 的 T1 回填。

**超限时的拆法**：现在 10 个 Task。T3 的搬移若改到的文件过 50 个或某个模块要改行为才能过，停下报告；T4 若过大，一分为二（迭代、模块各一个）；T6 的接线若牵出别的端口的移动，先报告主控。最多到 16 个（`D:443`）；再多停下报告主控。
