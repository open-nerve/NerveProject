# M8 / P2d plan：Webhook 投递的调度

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P2c 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-07），待预检。

**Goal：** 把 P2c 的“每个投递一个 River 任务、进程内取不到位即 snooze”换成每个 Webhook 一条串行的链（`D` §15 G 选定的 C）：待投的投递落成 `webhook_deliveries` 的行；River 里每个有到期投递的 Webhook 至多一个排干任务 `webhook.drain`，每次被取到做头一行的一次尝试再 `JobSnooze(0)` 轮转，没有到期的行就以行锁的栅栏收尾；周期任务 `webhook.relink` 为等重试到期的链开链；进程内只剩按工作区的在途上限；按经过的时间停用（`webhook.disable_after` 改为时长，`failing_since`）；ping 插队并合并；另做 P2c 交来的 T1。

**Architecture：** `webhook` 模块：`app` 加 `Drain`（排干的一步，复用 P2c 三段的做法）、`Relink`、端口 `Chains`、`Drains`，`EnqueueDeliveries` 与 `Ping` 改为插行与开链，`Limiter` 只剩按工作区一层；`adapter/postgres` 加 `queries/chains.sql`（插行、开链、选头、结束与改期、收尾的栅栏、补链、ping 的合并）；`adapter/river` 换成 `DrainArgs` 与它的 worker、`RelinkArgs` 与周期任务；`domain` 去掉 snooze 的退避。迁移 `00057`（`failing_since`）、`00058`（待投表与链的两列）。bootstrap 只改接线与测试；契约只改两句说明〔Q1-A〕加 `failing_since`。

**Tech Stack：** Go 1.27、River v0.47.0（`JobSnooze`、`NextRetry`、`Timeout`、周期任务、`InsertManyFastTx`）、PostgreSQL 18 的 testcontainers（行锁 `FOR KEY SHARE`/`FOR UPDATE`/`FOR NO KEY UPDATE`/`SKIP LOCKED`、`pg_stat_activity`）、sqlc、oapi-codegen v2.8.0、redocly、openapi-typescript。

**Spec：** [P2d spec](../specs/P2d-webhook-scheduling.md)（§2 是合同，§3 的 R1–R18 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.3、§3.6、§3.7、§4.1–§4.3、§6.2、§8.8、§9、§12、§15 G。缩写同 spec（`D`、`BS`、`MOD`、`WH`、`PF`、`MIG`、`R03`、`L`、`PR`、`SR`、`SRc`、`A`、`RV`、`RVD`）。台账 `L` = `.superpowers/sdd/M8-P2d-webhook-scheduling/`。〔Q1-A〕〔Q2-A〕同 spec：只在负责人取 spec §7 推荐的一支时做。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“P2a–P2d 都是 `M8/P2`”。
- 负责人的决定（`:626`）：“(C) **【选定】** 另开一段 P2d，把投递的调度重做成每个 Webhook 一条串行的链：忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用，不再按‘连续 10 个用尽’。”
- 链（`:127`）：“有待投行的 Webhook 要么 `draining`（恰有一个活的排干任务），要么不 `draining` 而 `wake_at` 不晚于它最早的一行的到期时刻。”
- 三段（`:128`）：“① 一个短事务……② 事务之外……③ 一个短事务……P2c 的测试钉住请求期间不占连接”——P2d 不改这一条的任何一段，只改“一次尝试”由谁、何时做。
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；安全与数据正确性按设计做全，可见性照 P2c（§15 A：只投所有者读得到的，记录只归渲染时的所有者）；每个守卫要有能让它失败的变异，接线一级的性质要有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的测试；不碰别的项目的容器；不 stash、clean、reset --hard、force push、checkout/restore 文件；实现代理不带 `model`，审查者是只读的 `fable`；每段至多 16 个 Task。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字（`p2d-probe-…`）、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：配置、存储、用例与 worker（T3–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，证明是下表的变异。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`。
- **探针不入库**：`L/probes/` 的探针拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **回归的边界**：既有断言不改，除了 spec §2.11 的总表点名的，逐个记台账（`改已有测试`）；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；改到的文件超过 400 行的只做不加净行的改动（本段范围内：`PF/config/load_test.go` 461、`BS/permission_matrix_webhook_test.go` 恰 400），接近 400 行的（`WH/adapter/postgres/webhooks_test.go` 375、`deliveries_test.go` 362、`WH/adapter/http/handler_test.go` 359、`BS/webhook_delivery_test.go` 370、`webhook_management_test.go` 353）新格进新文件或替换旧格。
- **旧测试的扫查**：T3–T9 的 GREEN 各有一项按领域的扫查（`t<N>-scan`）；T8 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）。
- **范围**：只动各 Task 列的文件；`web/` 只 `web/packages/api-client/src/schema.gen.ts`（T3），`e2e/` 只 `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的两处说明（T3）；`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不动（快核的四项）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（组合测试只用 `127.0.0.1` 的字面量）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P2)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。代码注释引“M8 P2d spec §…”“M8 P2d spec R…”。

## Review Focus

1. **链不断、只一条**（R2、R17；T4、T5、T8、T9）：开链 `WHERE NOT draining` 按 id 次序取行锁；收尾先 `FOR UPDATE` 再新的一条语句看行；插行的外键检查持 `KEY SHARE` 到提交；补链 `SKIP LOCKED`；不变式。钉：`chains_test.go` 的栅栏、只开一次、锁序三格，`BS/webhook_chain_test.go` 两个测试，与 `t5-mut-fence-*`、`t5-mut-start-*`、`t9-mut-start-guard`、`t9-mut-end-early`。
2. **公平与上界**（R3、R5、R6；T7、T8、T9）：一步一次尝试、`JobSnooze(0)` 轮转；按工作区的在途上限、取不到位 snooze 1 秒、`defer` 放还；不再分优先级；大批积压下另一个工作区 3 秒之内。钉：`drain_test.go`、`limiter_test.go`、`drain_worker_test.go`、`BS/webhook_backlog_test.go` 与 `t7-mut-slot`、`t7-mut-release`、`t8-mut-more`、`t9-mut-workspace-cap`。
3. **按时间停用**（R7、R13；T3、T7、T9）：每一次真实请求的失败都计、ping 不计；`failing_since` 取业务时钟、一条 UPDATE 里判与停；成功、PATCH 打开、换密钥之后清零；CHECK。钉：`failures_test.go`、`deliver_test.go`/`drain_test.go`、`BS/webhook_retry_test.go`、`BS/webhook_disable_test.go` 与 `t3-mut-*`、`t9-mut-count-exhausted`、`t9-mut-by-count`。
4. **安全与可见不退**（P2c 的三段照搬；T7、T8）：复核的短事务、只读快照里的渲染、事务外的 POST、记录的短事务；所有者降级与解不开即停用；记录归渲染时的所有者；请求期间不持事务与连接；总开关关着时待投的行不读、不发、不写即删。钉：`drain_test.go` 的调用序列、`BS/webhook_blackhole_test.go` ①、`BS/webhook_outbound_wiring_test.go`、`BS/webhook_visibility_test.go`、`BS/webhook_takeover_test.go` 与 `t7-mut-post-in-tx`、`t7-mut-owner`、`t7-mut-log-owner`、`t8-mut-post-in-tx`、`t8-mut-off-sends`。
5. **ping**（R10；T5、T7、T8、T9）：排在最前、只一次、不计、停用着照发、每个 Webhook 至多一个待投、再测答同一个 id；总开关关着答 409。钉：`chains_test.go` 的合并、`drain_test.go` 的 ping 格、`BS/webhook_ping_test.go`、`BS/webhook_due_test.go` 与 `t5-mut-ping-coalesce`、`t7-mut-disabled-ping`、`t9-mut-ping-last`、`t9-mut-ping-dup`。
6. **删除、停用与清理**（R8、R11、R15；T4、T6、T7）：停用或删除之后这条链的行结束、留 ping；删除守卫的例外恰好两张表；外键连带；授权；总开关关着补链删行。钉：`webhook_deliveries_schema_test.go`、`TestKeysRequireExactWebhookLogEndpoints`、`relink_test.go`、`drain_test.go` 与 `t4-mut-*`、`t6-mut-relink-switch`、`t7-mut-deleted`。
7. **写的路上的代价**（R1、R17；T5、T8、T10）：一次批量插入、只在没有链时开链、`ActiveHooks` 不加锁；写入基准两对；新的锁等待只在 Webhook 的管理写、ping 与收尾之间。钉：`enqueue_deliveries_test.go`、`BS/webhook_enqueue_test.go`、写入基准与 `t8-mut-query-empty`、`t8-mut-start-always`。
8. **删干净**（R14、R16；T8）：`webhook.deliver`、`webhook.ping`、`DeliverArgs`、`PingArgs`、`Pings`、`Deliveries`、`nervePriority`、`SnoozeDelay`、按 Webhook 的限流、`Enqueueing.MaxAttempts`、`MaxAttempts` 的读者为 0（`t8-dead`）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 配置键的校验 | `t3-config`（RED `t3-red-config`） | `t3-mut-disable-after-min`（不拒 `0s`）→ 一格；`t3-mut-relink-min`（不拒 `0s`）→ 一格；〔Q2-A〕`t3-mut-max-pending`（不拒 0）→ 一格 | `PF/config/webhook.go` | T3 |
| “有失败必有时刻”的 CHECK | `t3-migrations`（RED `t3-red-schema`） | `t3-mut-failing-check`（删 `webhooks_failing_since_check`）→ 两个反例 | `MIG/sql/00057_webhook_webhooks_failing_since.sql` | T3 |
| 按时间停用的一条 UPDATE | `t3-adapter`（RED `t3-red-adapter`） | `t3-mut-window`（`>=` 改 `>`）→ 恰到窗口一格；`t3-mut-since-moves`（`failing_since = at`，不 `coalesce`）→ 窗口内再失败一格；`t3-mut-disabled-reason`（已停用的也写 `failures`）→ 已停用一格；`t3-mut-clear-always`（`ClearFailures` 去掉 `<> 0`）→ `xmin` 一格；`t3-mut-clear-since`（`ClearFailures` 不清 `failing_since`）→ 成功清零一格 | `WH/adapter/postgres/gen/deliveries.sql.go` | T3 |
| 每次失败都计、ping 不计、取业务时钟 | `t3-app`（RED `t3-red-app`）、`t3-boot` | `t3-mut-count-last`（照 P2c 只在最后一次计）→ `deliver_test.go` 中间的失败一格与 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`；`t3-mut-ping-counts`（ping 也计）→ 一格；`t3-mut-runtime-clock`（`RecordFailure` 传 `time.Now()`）→ 假钟一格 | `WH/app/deliver.go` | T3 |
| 重新启用清零 `failing_since` | `t3-domain`、`t3-boot` | `t3-mut-enable-since`（`Enable` 不清 `FailingSince`）→ 领域一格与 `BS/webhook_management_test.go` 的“on”一格 | `WH/domain/webhook.go` | T3 |
| 待投表的约束 | `t4-migrations`（RED `t4-red-schema`） | `t4-mut-ping-unique`（删部分唯一）→ 两个 ping 一格；`t4-mut-cascade`（外键去掉 `ON DELETE CASCADE`）→ 连带一格；`t4-mut-resource-check`（删资源的 CHECK）→ 两个反例；`t4-mut-wake-check`（删 `webhooks_wake_at_check`）→ 一个反例 | `MIG/sql/00058_webhook_webhook_deliveries.sql` | T4 |
| 删除守卫只认恰好的两张表与端点 | `t4-boot` | `t4-mut-keys-one-table`（例外只认 `webhook_logs`）→ 删除目录守卫与 `TestKeysRequireExactWebhookLogEndpoints` 的 deliveries 各格；`t4-mut-keys-loose`（deliveries 一支不查端点）→ 端点不对、多一条外键两格 | `BS/workspace_deletion_catalog_test.go` | T4 |
| 授权 | `t4-boot` | `t4-mut-grant`（删 `webhook_deliveries` 的一行）→ `TestTheGrantsFileCoversEveryRelationAndFunction` | `deploy/runtime-grants.sql` | T4 |
| 收尾的栅栏 | `t5-adapter`（RED `t5-red`） | `t5-mut-fence-lock`（`FOR UPDATE` 改 `FOR NO KEY UPDATE`）→ 栅栏两格（写、ping）；`t5-mut-fence-order`（先看行、后取锁）→ 栅栏的写一格 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T5 |
| 只开一次与锁序 | `t5-adapter` | `t5-mut-start-guard`（去掉 `AND NOT draining`）→ 只开一次一格；`t5-mut-start-order`（`ORDER BY id DESC`）→ 锁序的 `EXPLAIN` 一格 | `WH/adapter/postgres/gen/chains.sql.go` | T5 |
| 选头、收尾与补链的查询 | `t5-adapter` | `t5-mut-head-ping`（去掉 `ping DESC`）→ 选头一格；`t5-mut-head-due`（去掉到期的条件）→ 未到期不选一格；`t5-mut-wake-null`（收尾恒记 `wake_at` 为空）→ 只有未来的行一格；`t5-mut-relink-draining`（`DueChains` 去掉 `NOT draining`）→ 一格；`t5-mut-relink-skip`（去掉 `SKIP LOCKED`，格以 `lock_timeout` 判）→ 锁着的跳过一格；`t5-mut-end-ping`（`EndDeliveries` 不看 `withPing`）→ 留 ping 一格；`t5-mut-ping-coalesce`（冲突时不读已在的那一行、答新 id）→ 合并一格；〔Q2-A〕`t5-mut-pending-limit`（`>=` 改 `>`）→ 恰在上限一格 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T5 |
| 补链：开关、一个事务、周期任务 | `t6-app`（RED `t6-red`）、`t6-river`、`t6-boot` | `t6-mut-relink-switch`（不看开关）→ 关着时删一格；`t6-mut-relink-tx`（排任务在事务之外）→ 一格；`t6-mut-periodic-job`（`Jobs()` 去掉它）→ `TestAllPeriodicJobsRun` 的 relink 一行与启动名单；`t6-mut-relink-queue`（默认队列）→ `TestAllPeriodicJobsRun` 的“queue other than periodic”；`t6-mut-drain-attempts`（`MaxAttempts` 25）→ 参数一格 | `WH/app/relink.go`、`WH/module.go`、`WH/adapter/river/relink.go`、`drain_args.go` | T6 |
| 排干的一步：三段与各种结束 | `t7-app`（RED `t7-red`） | `t7-mut-post-in-tx`（`Post` 挪进事务①）→ 调用序列一格；`t7-mut-owner`（不核所有者）→ 降级一格；`t7-mut-kind`（不看这一类的开关）→ 一格；`t7-mut-deleted`（已删的照发）→ 一格；`t7-mut-disabled-ping`（停用着也结束 ping）→ 一格；`t7-mut-hidden-log`（读不到也写记录）→ 一格；`t7-mut-log-owner`（事务③重读所有者）→ re-106 I1 一格；`t7-mut-switch`（不看开关）→ 一格；〔Q2-A〕`t7-mut-backlog`（不查上限）→ 一格 | `WH/app/drain.go` | T7 |
| 排干的一步：重试、计数与收尾 | `t7-app` | `t7-mut-last`（`>=` 改 `>`）→ 第 `MaxAttempts` 次一格；`t7-mut-blocked-retry`（被挡改期）→ 一格；`t7-mut-ping-counts`（ping 也计）→ 一格；`t7-mut-no-fence`（没有到期的行即答 `Done`、不调 `EndIfIdle`）→ 收尾一格 | `WH/app/drain.go` | T7 |
| 在途位 | `t7-app` | `t7-mut-slot`（恒取到位）→ 答 `Later` 一格；`t7-mut-release`（去掉 `defer`，只在正常返回时放还）→ panic 之后再取一格 | `WH/app/drain.go` | T7 |
| 订阅者：插行、开链、开关、查询 | `t8-app`（RED `t8-red`）、`t8-boot` | `t8-mut-start-always`（不看 `StartChains` 的回答、每个 Webhook 都排任务）→ 单测一格与 `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction` 的“恰一个”；`t8-mut-switch`（不看开关）→ 单测与 `TestWebhookEnqueueNothingWithTheSwitchOff`；`t8-mut-query-empty`（没有外部事件也查）→ 0 次一格 | `WH/app/enqueue_deliveries.go` | T8 |
| ping 落成行并开链 | `t8-app`、`t8-boot` | `t8-mut-ping-chain`（插行之后不开链）→ ping 单测与 `TestWebhookPingIsOneAttemptThatCountsNothing` | `WH/app/ping.go` | T8 |
| worker 的映射与只剩按工作区的限流 | `t8-river`、`t8-app` | `t8-mut-more`（`More` 答 `nil`，任务完成）→ worker 一格；`t8-mut-later`（`Later` 答错误）→ 一格；`t8-mut-retry-cap`（`NextRetry` 不封顶）→ 一格；`t8-mut-workspace-cap`（按工作区恒取到）→ `limiter_test.go` 一格 | `WH/adapter/river/drain_worker.go`、`WH/app/limiter.go` | T8 |
| 接线一级：请求期间不占连接、开关关着删行、停用或删除之后不发 | `t8-boot` | `t8-mut-post-in-tx`（同 `t7-mut-post-in-tx`）→ `TestWebhookABlackHoleHoldsOneWorkerAlone`；`t8-mut-off-sends`（开关关着时照常排干）→ `TestWebhookDeliveriesOffEndQueuedOnesUnread`；`t8-mut-gone-sends`（已删照发）→ `TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing` | `WH/app/drain.go` | T8 |
| 大批积压下别的工作区在上界之内 | `t9-boot` | `t9-mut-workspace-cap`（按工作区恒取到）→ `TestWebhookABacklogDelaysOnlyItsOwnWebhook`（beta 等过 3 秒） | `WH/app/limiter.go` | T9 |
| 链只一条、不留行 | `t9-boot` | `t9-mut-start-guard`（同 `t5-mut-start-guard`）→ `TestWebhookChainIsOneDrainPerWebhook`；`t9-mut-end-early`（每次尝试之后都收尾、不看还有没有到期的行）→ `TestWebhookChainLeavesNoRowBehind` | `WH/adapter/postgres/gen/chains.sql.go`、`WH/app/drain.go` | T9 |
| 繁忙时按时间停用 | `t9-boot` | `t9-mut-count-exhausted`（只在用尽时计）→ `TestWebhookFailingForTheWindowTurnsItOffWhileBusy`（`failing_since` 不是第一次失败）；`t9-mut-by-count`（失败 3 次即停）→ 同一测试（停得太早） | `WH/app/drain.go`、`WH/adapter/postgres/gen/deliveries.sql.go` | T9 |
| 等重试不挡、补链开链 | `t9-boot` | `t9-mut-head-fifo`（选头不看到期，同 `t5-mut-head-due`）→ `TestWebhookARetryWaitsWithoutHoldingTheDueOnes`；`t9-mut-relink-none`（`Relink` 什么也不开）→ 同一测试的第二段 | `WH/adapter/postgres/gen/chains.sql.go`、`WH/app/relink.go` | T9 |
| ping 插队与合并 | `t9-boot` | `t9-mut-ping-last`（同 `t5-mut-head-ping`）→ `TestWebhookPingGoesFirstAndOnce`；`t9-mut-ping-dup`（合并时答新 id）→ 同一测试 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T9 |
| 〔Q2-A〕积压过上限即停用 | `t9-boot` | `t9-mut-backlog`（同 `t7-mut-backlog`）→ `TestWebhookBacklogPastTheCapTurnsItOff` | `WH/app/drain.go` | T9 |

T1、T2、T10 不加守卫，没有变异。

## Tasks

10 个 Task（设计估约 10 个，`D:453`）。检查点 0、T8 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T10 是主控的。

### T1 P2c 的回填与本段阶段记录的骨架（可派实现代理）

**Files**（7 个）：
- Modify：`BS/app.go`（`wiring` 的 `hooks`、`proj` 两个字段换位）；`docs/v0/M8-open-release/specs/P2c-webhook-delivery.md`（`:3`、`:202`、`:300`、§4 的 A1–A15）；`docs/v0/M8-open-release/plans/P2c-webhook-delivery.md`（`:3`）；`docs/v0/plane-diff.md`（`:338`）；`SRc`（`:3`、`:37`、`:96`、`:147`、`:190`、`:349`、`:355`、`:362`、§5 的作业表三行、§7 两条、§9 第 2–8 条）；`D`（`:453`、`:519`、`:520`）
- Create：`docs/v0/M8-open-release/reviews/P2d-webhook-scheduling-review.md`（`SR` 骨架）

**Interfaces：** 无（只换两个字段的次序）。

- [ ] **Step 1 基线**：`git rev-parse HEAD 40e67537^1 40e67537^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2d-webhook-scheduling/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 608；`t1-pc-verify`（`python3 .superpowers/sdd/M8-P2d-webhook-scheduling/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2c-integration-20261207`）`files` 6769。
- [ ] **Step 2 字段次序**：`BS/app.go:137-138` 两行换位（`modules()` 的次序是 `proj` 先、`hooks` 后，`app_modules.go:34`、`:37`）；`t1-fields`（`sh -c 'cd server && go build ./... && go vet ./internal/bootstrap'`）；`t1-lint-go`；提交 1 `refactor(M8/P2): wiring 结构体里 webhook 与 project 两个模块字段照 modules() 的建法次序排（P2c 限定复审观察 4）`。
- [ ] **Step 3 回填**（spec §2.1 第 1–5 项）：数以 `A` 的原件重核——`A/fin-*-receipt.json`（13 张，`exit_code` 0、`inputs_unchanged`、HEAD `28f4d190`）、`A/fin-test-shard0/1/2.log` 以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读、`A/fin-build-e2e.log` 的 “608 passed”、`A/ci-fin/`、`A/ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志（作业号对路：`jobs.json` 的名字，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个日志读）、`A/review-limited.md`、`A/progress.md` 末六行、归档的 `manifest.json`；与 spec §2.1 第 4 项或 `PR` 的“起草的核对”不符，以原件为准、写台账。`D` 的三行是行内改（`wc -l` 前后都 769）。
- [ ] **Step 4 `SR` 骨架**：九节（spec §2.1 第 6 项）。
- [ ] **Step 5 检查与提交 2**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）过；`t1-plane-diff-lines`（`wc -l docs/v0/plane-diff.md` 前后相同）；提交 `docs(M8/P2): P2c 的收尾回填（限定复审的次要 1–2 与观察 2–3，§9 第 4–8 条：限定复审、终检、最终分支 CI、合并、main CI 与归档，§5 两行，设计 §14 的 P2c 一行完成）；P2d 阶段记录的骨架`。

### T2 基线与探针（只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/probes/zz_probe_snooze_rotation_test.go`、`L/probes/zz_probe_chain_fence_test.go`、`L/t2-probes.md`、`L/t2-bench.md`、`L/t2-*.txt`

**Interfaces：**
- Produces：R2、R3、R5 所依的两个事实；T3–T9 的“前”（名单、矩阵格数、订阅者、周期任务、清理三项、`t2-webhook-json`）；T10 的写入基准之前。

- [ ] **Step 1 轮转的探针**（spec §2.2 第 1 项）：`t2-probe-rotation`（拷进 `PF/jobs` 跑、跑完删）；结论（snooze(0) 排到比它早到期的之后、三种参数轮转、新任务按 `scheduled_at` 排）写 `L/t2-probes.md`。
- [ ] **Step 2 栅栏的探针**（spec §2.2 第 2 项）：`t2-probe-fence`（拷进 `WH/adapter/postgres` 跑、跑完删；临时表在测试库里建，不改入库的迁移）；四项结论写 `L/t2-probes.md`。**任一项不成立：停下报告主控**（R2 要换做法，属架构一级）。
- [ ] **Step 3 基线**（逐个，一套容器）：`t2-go-list`（845）；`t2-matrix`（3794 格与墙钟）；`t2-subscribers`（15）；`t2-periodic`（7 行）；`t2-purge-guards`（P2a plan T2 Step 3 的命令）；`t2-webhook-unit`（`go test -count=1 -v ./internal/modules/webhook/...` 的名单）、`t2-config`、`t2-jobs`（名单）；`t2-webhook-json`（`sh -c 'cd server && go test -p=1 -count=1 -json -run "Webhook|AllPeriodicJobsRun|KeysRequireExact" ./internal/bootstrap'`，T9 以它算增量）。
- [ ] **Step 4 写入基准之前**：`t2-bench-1`、`t2-bench-2`（`sh -c 'cd server && NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2d/.superpowers/sdd/M8-P2d-webhook-scheduling/t2-bench-<n> go test -p=1 -count=1 -timeout=20m -v -run "^TestThePatchBenchmark$" ./internal/bootstrap'`），(i)、(ii) 的 p50 / p95 / 最大进 `L/t2-bench.md`。
- [ ] **Step 5**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 608 passed。

### T3 配置拆文件与按经过的时间停用（spec §2.3；两个提交）

**Files**（48 个）：
- 提交 1（3 个）：Create `PF/config/webhook.go`；Modify `PF/config/config.go`（`:150-165` 挪走）、`validate.go`（`:128-174` 挪走）
- 提交 2，Create（2 个）：`MIG/sql/00057_webhook_webhooks_failing_since.sql`；`WH/adapter/postgres/failures_test.go`（按时间停用的存储格，替换 `deliveries_test.go` 里按次数的那几格）
- 提交 2，Modify（43 个）：
  - 迁移与生成（8）：`server/sqlc.yaml`；`MIG/webhook_schema_test.go`、`trigram_schema_test.go`；`WH/adapter/postgres/queries/deliveries.sql`、`webhooks.sql`；`WH/adapter/postgres/gen/deliveries.sql.go`、`webhooks.sql.go`、`models.go`
  - 配置（7）：`PF/config/webhook_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）；`server/configs/config.yaml`、`config.test.yaml`、`embed_test.go`；`BS/app_test.go`
  - 领域、存储与用例（16）：`WH/domain/webhook.go`、`webhook_test.go`；`WH/adapter/postgres/deliveries.go`、`webhooks.go`、`deliveries_test.go`、`webhooks_test.go`；`WH/app/ports.go`、`deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`、`update_webhook.go`、`update_webhook_test.go`、`regenerate_secret.go`、`regenerate_secret_test.go`、`fakes_test.go`、`ping_test.go`
  - 模块、契约与生成物（7）：`WH/module.go`（`Deps.DisableAfter` 的类型）；`WH/adapter/http/convert.go`、`handler_test.go`、`gen/server.gen.go`；`api/modules/webhook.yaml`、`api/dist/openapi.yaml`；`web/packages/api-client/src/schema.gen.ts`
  - 组合测试与 e2e（5）：`BS/webhook_retry_test.go`、`webhook_delivery_test.go`（`:283` 的 `DisableAfter`）、`webhook_management_test.go`（种 `consecutive_failures` 的 SQL 同时种 `failing_since`，“on”与清零两格加 `FailingSince` 为空，`:221`、`:269`）、`webhook_ping_test.go`（`:38` 同理）；`e2e/stories/webhook/k2-webhook-delivery.spec.ts`（两处说明）

**Interfaces：**
- Consumes：P2c 的 `RecordFailure`、`ClearFailures`、`count()`、`WebhookConfig`。
- Produces：`config.WebhookConfig{DisableAfter time.Duration; RelinkInterval time.Duration; MaxPending int〔Q2-A〕}`；`domain.Webhook.FailingSince *time.Time`、〔Q2-A〕`domain.DisabledBacklog`；`app.DeliveryStore.RecordFailure(ctx, id uuid.UUID, at time.Time, after time.Duration) error`（T7 用）。

- [ ] **Step 1 读者**：`git grep -n "DisableAfter\|RecordFailure\|ClearFailures\|ConsecutiveFailures\|consecutive_failures"` 写台账；`wc -l` 本 Task 的近 400 行文件。
- [ ] **Step 2 提交 1（纯搬移）**：照 spec §2.3 第 1 项；`t3-move`（`sh -c 'cd server && go test -count=1 -v ./internal/platform/config/... ./configs/...'` 的名单与 `t2-config` 相同、全过）；`sh -c '! git diff HEAD --stat -- server | grep -v "config.go\|validate.go\|webhook.go"'`（`t3-move-scope`）；`t3-lint-go-1`；提交 `refactor(M8/P2): WebhookConfig 与它的校验挪进 platform/config/webhook.go（纯搬移，config.go 恰 400 行，P2d 要加键）`。
- [ ] **Step 3 RED**：配置、迁移、存储、领域、用例的新格与改写的格（spec §2.3 的“格”）；`t3-red-config`、`t3-red-schema`、`t3-red-adapter`、`t3-red-app`（各自缺类型、列或行为而失败）。记“改已有测试”：`webhook_test.go`、`validate_test.go`、`load_test.go`、`embed_test.go`、`app_test.go`、`webhook_schema_test.go`、`trigram_schema_test.go`、`deliveries_test.go`、`webhooks_test.go`、`webhook_test.go`（领域）、`update_webhook_test.go`、`regenerate_secret_test.go`、`deliver_test.go`、`ping_test.go`、`handler_test.go`、`BS/webhook_retry_test.go`、`webhook_management_test.go`、`webhook_ping_test.go`、`webhook_delivery_test.go`。
- [ ] **Step 4 改**：照 spec §2.3 第 2 项；`make gen`（`t3-gen`）。
- [ ] **Step 5 GREEN**：`t3-config`（`./internal/platform/config/... ./configs/...`）；`t3-migrations`（`go test -count=1 ./migrations/...`）；`t3-domain`、`t3-app`、`t3-adapter`（`./internal/modules/webhook/...`）；`t3-boot`（`-run 'WebhookRetries|WebhookManagement|WebhookPing|WebhookDelivery|Webhook.*Contract' ./internal/bootstrap`）；`t3-scan`（`-run 'Webhook|Config|Profile|Grant|SQLC' ./internal/bootstrap`）；`t3-e2e-comment-only`（`git diff -U0 -- e2e` 去掉 `//` 注释行之后为空）。
- [ ] **Step 6 变异**：`t3-mut-disable-after-min`、`-relink-min`、〔Q2-A〕`-max-pending`、`-failing-check`、`-window`、`-since-moves`、`-disabled-reason`、`-clear-always`、`-clear-since`、`-count-last`、`-ping-counts`、`-runtime-clock`、`-enable-since`。
- [ ] **Step 7**：`t3-lint-go-2`；提交 `feat(M8/P2): 按经过的时间停用——webhook.disable_after 改为时长（默认 24h），00057 加 failing_since（有失败必有时刻的 CHECK），任一次真实请求的失败计一次并在同一条 UPDATE 里按业务时钟判停，成功、PATCH 打开、换密钥之后清零；P2c 的 worker 先照新规则计；新键 webhook.relink_interval〔与 webhook.max_pending〕；契约〔加 failing_since 与〕两句说明`；之后 `t3-gen-check`（`make gen-check`）。

### T4 待投表与链的两列（spec §2.4）

**Files**（9 个）：
- Create：`MIG/sql/00058_webhook_webhook_deliveries.sql`、`MIG/webhook_deliveries_schema_test.go`
- Modify：`MIG/webhook_schema_test.go`、`schema_test.go`、`trigram_schema_test.go`；`deploy/runtime-grants.sql`；`server/sqlc.yaml`；`WH/adapter/postgres/gen/models.go`；`BS/workspace_deletion_catalog_test.go`

**Interfaces：**
- Produces：表 `webhook_deliveries`、`webhooks.draining`、`webhooks.wake_at`（T5 的查询所依）；`gen.WebhookDelivery`。

- [ ] **Step 1 RED**：`webhook_deliveries_schema_test.go`、`webhook_schema_test.go` 的两列与 CHECK、`schema_test.go` 的名字、`trigram_schema_test.go` 57 → 58、`keysTo` 的两张表与 `TestKeysRequireExactWebhookLogEndpoints` 的 deliveries 一遍；`t4-red-schema`、`t4-red-boot`。记“改已有测试”：`webhook_schema_test.go`、`schema_test.go`、`trigram_schema_test.go`、`workspace_deletion_catalog_test.go`。
- [ ] **Step 2 改**：迁移、授权、`sqlc.yaml`、`make gen-go`（`t4-gen`）。
- [ ] **Step 3 GREEN**：`t4-migrations`；`t4-boot`（`-run 'Deletion|KeysRequire|PurgeCatalog|Grants|SQLC|Webhook.*Schema' ./internal/bootstrap`）；`t4-purge-guards`（同 `t2-purge-guards` 的命令，结果与 T2 相比只多 `webhooks` 一条入向的 `CASCADE`）；`t4-scan`（`-run 'Workspace|Deleting|Purge' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t4-mut-ping-unique`、`-cascade`、`-resource-check`、`-wake-check`、`-keys-one-table`、`-keys-loose`、`-grant`。
- [ ] **Step 5**：`t4-lint-go`；提交 `feat(M8/P2): 00058 建待投表 webhook_deliveries（一行一个投递，选头的索引，每个 Webhook 至多一个待投的 ping），给 webhooks 加链的 draining 与 wake_at；授权；删除守卫的窄例外扩到恰好 webhook_logs 与 webhook_deliveries 两张`；之后 `t4-gen-check`。

### T5 链的存储（spec §2.5）

**Files**（6 个）：
- Create：`WH/adapter/postgres/queries/chains.sql`、`gen/chains.sql.go`、`chains.go`、`chains_test.go`
- Modify：`WH/adapter/postgres/store.go`（编译期断言 `_ app.Chains = (*Store)(nil)`）、`WH/app/ports.go`（`Chains`、`PendingDelivery`、`Chain`、`DeliveryRow`）

**Interfaces：**
- Produces：`app.Chains`（`InsertDeliveries`、`StartChains`、`EnqueuePing`、`Head`、`Finish`、`Reschedule`、`EndDeliveries`、`EndIfIdle`、`DueChains`、`DropDeliveries`、〔Q2-A〕`PendingAtLeast`、`DisableForBacklog`），都在调用方给的事务里（`EndIfIdle` 必须）或池上。

- [ ] **Step 1 RED**：`chains_test.go`（spec §2.5 的“格”：两条连接的栅栏两格以 `pg_stat_activity` 的 `wait_event_type = 'Lock'` 判等，只开一次与回滚，锁序的 `EXPLAIN`，选头、收尾、补链、结束、改期、合并、`DropDeliveries`、三个 `EXPLAIN`、〔Q2-A〕两侧）；`t5-red`。
- [ ] **Step 2 改**：照 spec §2.5；`make gen-go`。
- [ ] **Step 3 GREEN**：`t5-adapter`（`go test -count=1 -v ./internal/modules/webhook/adapter/postgres/...`）；`t5-explain`（三个 `EXPLAIN` 的行进台账：选头走 `webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx`，补链走 `webhooks_wake_at_idx`，开链的 `LockRows` 之下按 `id` 有序）；`t5-repeat`（栅栏与只开一次两格 `-count=20`，全过）；`t5-scan`（`-run 'Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t5-mut-fence-lock`、`-fence-order`、`-start-guard`、`-start-order`、`-head-ping`、`-head-due`、`-wake-null`、`-relink-draining`、`-relink-skip`、`-end-ping`、`-ping-coalesce`、〔Q2-A〕`-pending-limit`。
- [ ] **Step 5**：`t5-lint-go`；提交 `feat(M8/P2): 链的存储——插待投的行、按 id 次序开链（只开一次）、选头（ping 先、按到期）、结束与改期、收尾的栅栏（先取 Webhook 行的 FOR UPDATE、等插了行而未提交的写，再看行）、补链（SKIP LOCKED）、ping 的合并`；之后 `t5-gen-check`。

### T6 补链（spec §2.6）

**Files**（13 个）：
- Create：`WH/app/relink.go`、`relink_test.go`；`WH/adapter/river/drain_args.go`、`drain_args_test.go`、`relink.go`、`relink_test.go`
- Modify：`WH/app/ports.go`（`Drains`）、`WH/module.go`（`Deps.RelinkInterval`、`Jobs()`）；`BS/app_modules.go`；`BS/all_periodic_jobs_test.go`（7 → 8 行，`relink` 一列，SQL 的种类名单加它）、`issue_draft_publish_test.go`（`publishSnapshot` 的 `periodic`，`:150-158`）、`issue_world_test.go`（`waitForStartupRuns`，`:105-109`）、`runtime_role_test.go`（`:276-277`）

**Interfaces：**
- Consumes：T3 的 `RelinkInterval`、T5 的 `DueChains`、`DropDeliveries`。
- Produces：`app.Relink`、`app.Drains`、`riveradapter.DrainArgs`（`webhook.drain`）、`riveradapter.Drains`、`riveradapter.RelinkJob(uc, interval)`（照 `planning/adapter/river/freeze_cycles.go:48` 的 `FreezeCyclesJob`）。

- [ ] **Step 1 RED**：用例与适配器的单测；`TestAllPeriodicJobsRun` 的第 8 行与三份启动名单；`t6-red`、`t6-red-boot`。记“改已有测试”：四个 bootstrap 文件。
- [ ] **Step 2 改**：照 spec §2.6。
- [ ] **Step 3 GREEN**：`t6-app`、`t6-river`（`./internal/modules/webhook/...`）；`t6-boot`（`-v -run 'AllPeriodicJobsRun|RuntimeRole|DraftPublish|IssueWorld' ./internal/bootstrap`，8 行）；`t6-scan`（`-run 'Periodic|Startup|Runtime|Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t6-mut-relink-switch`、`-relink-tx`、`-periodic-job`、`-relink-queue`、`-drain-attempts`。
- [ ] **Step 5**：`t6-lint-go`；提交 `feat(M8/P2): 补链的周期任务 webhook.relink（periodic 队列、随启动跑，为 wake_at 已到的 Webhook 开链；总开关关着时分批删待投的行）与排干任务的参数 webhook.drain；周期任务 8 个，启动名单跟着加`。

### T7 排干的一步（spec §2.7；用例，先不接线）

**Files**（4 个）：
- Create：`WH/app/drain.go`、`drain_test.go`、`drain_fakes_test.go`
- Modify：`WH/app/ports.go`（`DrainDeps` 所需的端口：`DeliveryStore` 与 `Chains` 合为 `DrainStore`；`WorkspaceSlots`）

**Interfaces：**
- Consumes：T3 的 `RecordFailure`，T5 的 `Chains`；P2c 的 `Authorizer`、`Sealer`、`Renderer`、`Poster`、`Tx`、`ReadTx`、`domain` 的信封、签名、规整与 `RetryDelay`、`MaxAttempts`。
- Produces：`app.Drain.Step(ctx, webhookID, workspaceID) (Outcome, error)`、`Outcome`（`More`、`Later`、`Done`）、`app.WorkspaceSlots`（`Take(workspaceID) (release func(), ok bool)`，T8 的 `Limiter` 实现它）。

- [ ] **Step 1 RED**：`drain_test.go`（spec §2.7 的“格”）；`t7-red`。
- [ ] **Step 2 改**：照 spec §2.7；P2c 三段的几步照搬（`deliver.go` 到 T8 才删，R16）。
- [ ] **Step 3 GREEN**：`t7-app`（`go test -count=1 -v ./internal/modules/webhook/app/...`）；`t7-unit`（`./internal/modules/webhook/...` 全过）。
- [ ] **Step 4 变异**：`t7-mut-post-in-tx`、`-owner`、`-kind`、`-deleted`、`-disabled-ping`、`-hidden-log`、`-log-owner`、`-switch`、〔Q2-A〕`-backlog`、`-last`、`-blocked-retry`、`-ping-counts`、`-no-fence`、`-slot`、`-release`。
- [ ] **Step 5**：`t7-lint-go`；提交 `feat(M8/P2): 排干的一步——取这个工作区的在途位，复核并取链的头一行（停用或删除即结束这条链的行、停用着照发 ping），只读快照里以所有者渲染，事务外 POST，记录归渲染时的所有者；成功结束、失败按配置改期或放弃、每次失败计一次；还有到期的行答 More，否则在栅栏下收尾`。

### T8 换上链（spec §2.8）

**Files**（37 个）：
- Create（2）：`WH/adapter/river/drain_worker.go`、`drain_worker_test.go`
- Modify（16）：`WH/app/enqueue_deliveries.go`、`enqueue_deliveries_test.go`、`ping.go`、`ping_test.go`、`ping_fakes_test.go`、`limiter.go`、`limiter_test.go`、`ports.go`；`WH/domain/retry.go`、`retry_test.go`；`WH/adapter/river/inserter.go`、`drain_args.go`（`Queue` 挪进来）；`WH/module.go`、`module_events.go`；`BS/app_modules.go`、`app_ports.go`
- Delete（10）：`WH/app/deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`；`WH/adapter/river/args.go`、`enqueue.go`、`enqueue_test.go`、`deliver_worker.go`、`deliver_worker_test.go`、`ping_worker.go`、`ping_worker_test.go`
- 组合测试（9）：`BS/webhook_enqueue_test.go`、`webhook_blackhole_test.go`、`webhook_ping_test.go`、`webhook_outbound_wiring_test.go`、`permission_matrix_webhook_test.go`（恰 400 行，净 0）、`webhook_delivery_test.go`、`webhook_retry_test.go`、`webhook_cascades_test.go`、`webhook_visibility_test.go`

**Interfaces：**
- Consumes：T5–T7 的全部。
- Produces：`webhook.Enqueueing{Enabled bool; RuntimeNow func() time.Time}`；`webhook.Jobs()` = 排干的 worker 与补链的周期任务；`webhook.EnqueuedKinds()` = `["webhook.drain"]`；`app.Limiter`（只按工作区，实现 `WorkspaceSlots`）。

- [ ] **Step 1 读者**（前）：`git grep -n "DeliverKind\|DeliverArgs\|PingKind\|PingArgs\|DeliverJob\|PingJob\|nervePriority\|SnoozeDelay\|MaxAttempts\|Enqueueing\|NewDeliver\|NewLimiter\|webhook.deliver\|webhook.ping\|app.Deliveries\|app.Pings\|InsertTx"` 写台账。
- [ ] **Step 2 RED**：订阅者、ping、限流器、worker 的单测；`BS` 九个文件的改写（spec §2.8）；`t8-red`、`t8-red-boot`。记“改已有测试”：上面九个 `BS` 文件、`enqueue_deliveries_test.go`、`ping_test.go`、`limiter_test.go`、`retry_test.go`。
- [ ] **Step 3 改**：照 spec §2.8；删去十个文件与 `SnoozeDelay`。
- [ ] **Step 4 GREEN**：`t8-app`、`t8-river`、`t8-unit`（`./internal/modules/webhook/...`）；`t8-boot`（`-v -run 'Webhook|AnotherAdmin|EachWriteOfAWebhook|TwoCreations|EventSubscribers' ./internal/bootstrap`）；`t8-matrix`（`-v -run '^TestPermissionMatrix$'`，格数与 `t2-matrix` 相同）；`t8-scan`（`-run 'Webhook|App|Deleting|Deletion|Lock|LateDelete|PurgeParent|Periodic' ./internal/bootstrap`）；`t8-dead`（Step 1 的 `git grep` 再跑一次：只剩 `MaxAttempts` 的新读者、`InsertTx` 在别的模块与 `BS/job_inserter.go`，删去的名字 0 处；包成 `sh -c '! git grep -n "DeliverKind\|DeliverArgs\|PingKind\|PingArgs\|nervePriority\|SnoozeDelay\|webhook\.deliver\b\|webhook\.ping\b" -- server'`）。
- [ ] **Step 5 变异**：`t8-mut-start-always`、`-switch`、`-query-empty`、`-ping-chain`、`-more`、`-later`、`-retry-cap`、`-workspace-cap`、`-post-in-tx`、`-off-sends`、`-gone-sends`。
- [ ] **Step 6**：`t8-lint-go`；提交 `feat(M8/P2): 换上链——订阅者在写的事务里插待投的行并为没有链的 Webhook 开链，ping 落成链头的一行（合并），webhook.drain 的 worker（More 即 snooze(0) 轮转、取不到位 snooze 1 秒、自己的失败封顶 60 秒地重来）；进程内只剩按工作区的在途上限；删去 webhook.deliver、webhook.ping、snooze 的退避与优先级 4；P2c 的组合测试改读待投行与记录`。

### 本机三路（主控，T8 之后、T9 之前）

- [ ] 全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读），与 `cp0-test-shard*` 并列。红了先查根因，派修复，不重跑了事。

### T9 链的组合测试（spec §2.9）

**Files**（4 个）：
- Create：`BS/webhook_backlog_test.go`、`webhook_chain_test.go`（另有本段几个测试共用的帮手：以 SQL 插积压的行、读链的状态）、`webhook_disable_test.go`、`webhook_due_test.go`

**Interfaces：**
- Consumes：T8 之后的整条链。

- [ ] **Step 1 写**：照 spec §2.9（各世界的 `webhook.relink_interval`、`retry_delays`、`disable_after`、〔Q2-A〕`max_pending` 自己设；`127.0.0.1` 的接收端；轮询带时限，不 sleep 等结果）；`t9-boot`（`-v -run 'WebhookABacklog|WebhookChain|WebhookFailingForTheWindow|WebhookARetryWaits|WebhookPingGoesFirst|WebhookBacklogPast' ./internal/bootstrap`）；`t9-repeat`（同一命令 `-count=5`，全过；墙钟进台账）。
- [ ] **Step 2 变异**：`t9-mut-workspace-cap`、`-start-guard`、`-end-early`、`-count-exhausted`、`-by-count`、`-head-fifo`、`-relink-none`、`-ping-last`、`-ping-dup`、〔Q2-A〕`-backlog`。
- [ ] **Step 3 落路与余量**：`t9-go-list`（顶层名）；`t9-webhook-json`（同 `t2-webhook-json` 的命令）；`L/t9-buckets.md`（新名字的桶与路，对 spec §2.11 的表）；`t9-margin`（`python3 L/t12-margin.py L/t2-webhook-json.log L/t9-webhook-json.log`）：任一路过八成即停下报告主控。
- [ ] **Step 4**：`t9-lint-go`；提交 `test(M8/P2): 链的组合测试——大批积压下另一个工作区的投递与系统事件在上界之内送到，链只一条且不留行，繁忙时按经过的时间停用，等重试的投递不挡后面已到期的、补链开链，ping 排在最前且合并〔，积压过上限即停用〕`。

### 分支 CI 1（主控，T9 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p2d <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t9-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；e2e 的 608。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T10 写入基准之后、P2c 两个探针的重跑、文档、检查点 1 与分支 CI 2（主控）

**Files**（3 个）：
- Modify：`docs/v0/plane-diff.md`（二·按表加 `webhook_deliveries` 一行，四·行为 `:338` 的半句）；`SR` §1–§8；`D:520`

- [ ] **Step 1 写入基准之后**：照 spec §2.10 建临时 detached worktree（`git worktree add --detach <草稿区>/p2d-bench-base 40e675376a67966f876303b6b848e967f917fc56`，用完 `git worktree remove`），交替跑 `t10-bench-base-1`、`t10-bench-branch-1`、`t10-bench-base-2`、`t10-bench-branch-2`；照线判。
- [ ] **Step 2 P2c 的两个探针在 P2d 上**：`t10-probe-pool-wait`、`t10-probe-disable-60s`、`-10s`、`-2s`（拷 `A/probes/` 的两个探针、改读待投行与链、跑完删；时间线 `L/t10-probe-<节奏>/timeline.json`）；只记录、不设线。
- [ ] **Step 3 文档**：plane-diff、`D:520`、`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据，§6 新测试的落路与余量，§7 照 spec §5）；`t10-doc-links`、`t10-keywords`；提交 `docs(M8/P2): P2d 的阶段记录与差异清单；写入基准，P2c 的池的等待与自动停用两个探针在 P2d 上的数`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`bash L/cp1-quick.sh cp1`（四张收据）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，与分支 CI 1 比；以实测重算 spec §2.11 的余量，任一路过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”，另请它对着 `RV`、`RVD` 的源重核 R2、R3、R12 所依的 River 行为与 Postgres 的行锁语义（测不全的靠审查）；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T10 Step 5）；`git merge --no-ff codex/m8-p2d`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2d-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P2d 一行与 `SR` §9 合并之后的几项由下一段（P3a）的 T1 回填。

**超限时的拆法**：现在 10 个 Task（T1 7、T2 0、T3 48、T4 9、T5 6、T6 13、T7 4、T8 37、T9 4、T10 3，都在 50 个的停线之内；T3 最近）。T3 若过 50，照它的两个提交拆成 T3a（配置拆文件与新键，不改 `disable_after` 的类型）与 T3b（按时间停用），Task 数到 11；T8 若一次做不完，拆成 T8a（订阅者、ping 与 worker 的接线）与 T8b（删去旧路与 P2c 组合测试的改写），Task 数到 12。别的 Task 过 50 个文件或要拆，停下报告主控；拆到 16 以上照 spec §7 的“P2d-1 表、停用与链的存储（T1–T6）、P2d-2 排干、换上与验收（T7–T10）”由主控定。
