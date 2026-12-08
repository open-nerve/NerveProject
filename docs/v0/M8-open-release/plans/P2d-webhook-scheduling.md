# M8 / P2d plan：Webhook 投递的调度

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P2c 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-08：合并 `26db5650`（`--no-ff`），main CI 47932396784 attempt 1 全绿；10 个 Task，照本 plan，不拆（T1、T3 各两个提交，T5 另有主控要的纯搬移拆分 `a3940165`，T8 五个——`514c52be` 由 `ddefa329` 撤回，定稿是提交前的钩子 `48f45db4` 与订阅者在提交之前一次开链 `fe326092`；T2 只出台账，T10 的 Step 1–3 由实现代理做、Step 4–5 是主控的；分支 CI 1 之后修间歇 `eef5f05e`；整审之后的修复轮三个提交），见[阶段记录](../reviews/P2d-webhook-scheduling-review.md) §1、§3、§9；逐 Task 的审查由主控读收据与 diff；步骤不勾，同 P1a–P2c）。起草（2026-12-07），经预检 [re-107](../../../reviews/re-107-M8P2d预检.md) 与复核 [re-108](../../../reviews/re-108-M8P2d预检复核.md) 照改；spec §7 的两问负责人 2026-12-07 已答（Q1 取 A、Q2 取 A′，与起草的推荐相同）。

**Goal：** 把 P2c 的“每个投递一个 River 任务、进程内取不到位即 snooze”换成每个 Webhook 一条串行的链（`D` §15 G 选定的 C）：待投的投递落成 `webhook_deliveries` 的行；River 里每个有链的 Webhook 一个带令牌的排干任务 `webhook.drain`，每次被取到先报到、取在途位，在 2 秒的时间片里一行接一行地做，片完或一次尝试失败、变慢即 `JobSnooze(0)` 轮转，没有到期的行就以行锁的栅栏收尾；周期任务 `webhook.relink` 开到点的链、收回租约过期的链；进程内是按工作区与慢链两层在途上限；一步的错记在行上；按经过的时间停用（只在一个投递用尽重试时判）；ping 插队并合并；另做 P2c 交来的 T1。

**Architecture：** `webhook` 模块：`app` 加 `Drain`（`drain.go` 的时间片与各种结束、`drain_attempt.go` 的三段）、`Relink`、`chain_ports.go`（`Chains`、`Drains`、`DrainStore`、`WorkspaceSlots`），`EnqueueDeliveries` 与 `Ping` 改为先插行、后开链，`Limiter` 换成按工作区与慢链两层；`adapter/postgres` 加 `queries/chains.sql`；`adapter/river` 换成 `DrainArgs` 与它的 worker、`RelinkArgs` 与周期任务；`domain` 去掉 snooze 的退避。迁移 `00057`（`failing_since`）、`00058`（待投表与 `chain_id`、`chain_beat_at`、`wake_at`）。bootstrap 只改接线与测试；契约改几句说明，加只读的 `failing_since` 与停用原因 `backlog`。

**Tech Stack：** Go 1.27、River v0.47.0（`JobSnooze`、`NextRetry`、`Timeout`、周期任务、`InsertManyFastTx`）、PostgreSQL 18 的 testcontainers（行锁 `FOR KEY SHARE`/`FOR UPDATE`/`FOR NO KEY UPDATE`/`SKIP LOCKED`、`pg_stat_activity`、`EXPLAIN ANALYZE`）、sqlc、oapi-codegen v2.8.0、redocly、openapi-typescript。

**Spec：** [P2d spec](../specs/P2d-webhook-scheduling.md)（§2 是合同，§3 的 R1–R18 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.3、§3.6、§3.7、§4.1–§4.3、§6.2、§8.8、§9、§12、§15 G。缩写同 spec（`D`、`BS`、`MOD`、`WH`、`PF`、`MIG`、`R03`、`L`、`PR`、`SR`、`SRc`、`A`、`RV`、`RVD`，W、c、M）。台账 `L` = `.superpowers/sdd/M8-P2d-webhook-scheduling/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“P2a–P2d 都是 `M8/P2`”。
- 负责人的决定（`:626`）：“(C) **【选定】** 另开一段 P2d，把投递的调度重做成每个 Webhook 一条串行的链：忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用，不再按‘连续 10 个用尽’。”
- 链（`:127`）：“有待投行的 Webhook 要么有链（`chain_id` 非空），要么没有链而 `wake_at` 不晚于它最早的一行的到期时刻；有链而 `chain_beat_at` 早于两分钟（租约）的，由补链换令牌重开。”
- 三段（`:128`）：“① 一个短事务……② 事务之外……③ 一个短事务……P2c 的测试钉住请求期间不占连接”——P2d 不改这一条的任何一段，只改“一次尝试”由谁、何时做。
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；安全与数据正确性按设计做全，可见性照 P2c（§15 A：只投所有者读得到的，记录只归渲染时的所有者）；每个守卫要有能让它失败的变异，接线一级的性质要有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的测试；不碰别的项目的容器；不 stash、clean、reset --hard、force push、checkout/restore 文件；实现代理不带 `model`，审查者是只读的 `fable`；每段至多 16 个 Task。

**主控的裁定**（re-107，`PR`）：I1 取时间片（一次 `Work` 在片里连做几行再 `JobSnooze(0)`，片由起草定为 2 秒）；I4 / Q3 取 B（慢链的全局上限）；Q4 取链的令牌与租约；I5 取 (a)（只在一个投递的最后一次尝试失败或被挡时判窗口）；I2、I3、I6、I7、I8 与次要全照预检改。**主控的裁定**（re-108，`PR`）：I1 取 H 并照实改口——慢只按耗时判（1 秒以上的尝试），标记在最后一次慢的尝试之后留 10 分钟，“健康的链总留一个工位”改为“已被认成慢的链合起来至多占 W − 1 个工位”，头一次慢的那一阵写进告知；I2 失败不是慢——快的失败不进慢链的上限、不结束时间片；I3 补三处守卫；m1 事务③也核令牌、投递是至少一次；m2 记为已知限制；m9 落后不算 nerve 停着的时间；m6 行为不变、告知负责人；其余次要照复核改。**负责人的答复**（2026-12-07，spec §7）：Q1 取 A——`webhook.disable_after` 默认 24 小时，契约加只读的 `failing_since`，`consecutive_failures` 是连续失败的请求数，窗口照 I5 的 (a)；Q2 取 A′——头一行 `attempts = 0` 而 `occurred_at` 早过 `disable_after` 即停用为 `backlog`，待投的行随之结束。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字（`p2d-probe-…`）、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：配置、存储、用例与 worker（T3–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，证明是下表的变异。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`。
- **探针不入库**：`L/probes/` 的探针拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **回归的边界**：既有断言不改，除了 spec §2.11 的总表点名的，逐个记台账（`改已有测试`）；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；改到的文件超过 400 行的只做不加净行的改动（本段范围内：`PF/config/load_test.go` 461、`BS/permission_matrix_webhook_test.go` 恰 400），接近 400 行的（`WH/app/ports.go` 311、`WH/adapter/postgres/webhooks_test.go` 375、`deliveries_test.go` 362、`WH/adapter/http/handler_test.go` 359、`BS/webhook_delivery_test.go` 370、`webhook_management_test.go` 353）新的内容进新文件或替换旧的。
- **旧测试的扫查**：T3–T9 的 GREEN 各有一项按领域的扫查（`t<N>-scan`）；T8 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）并当场重算余量。
- **范围**：只动各 Task 列的文件；`web/` 只 `web/packages/api-client/src/schema.gen.ts`（T3），`e2e/` 只 `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的两处说明（T3）；`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不动（快核的四项）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（组合测试只用 `127.0.0.1` 的字面量）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P2)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。代码注释引“M8 P2d spec §…”“M8 P2d spec R…”。

## Review Focus

1. **链不断、只一条**（R2、R12、R17；T4、T5、T7、T8、T9）：开链按 id 次序取锁、`WHERE chain_id IS NULL`；收尾先 `FOR UPDATE` 再新的一条语句看行；插行的外键检查持 `KEY SHARE` 到提交；**订阅者先插行后开链**（T8 的调用序列与 `t8-mut-start-before-insert`）与**收尾先持锁的那一向**（T5 的栅栏第三格）；令牌：报到、选头（事务①）、记录（事务③）、收尾都核它，补链收回租约过期的链并换令牌，撞上没提交的收回时旧令牌等过之后落空（re-108 I3）。钉：`chain_fence_test.go`、`chains_test.go`、`enqueue_deliveries_test.go`、`BS/webhook_chain_test.go` 与 `t5-mut-fence-*`、`t5-mut-start-*`、`t5-mut-*-token`、`t5-mut-reclaim-same-token`、`t7-mut-record-token`、`t8-mut-start-before-insert`、`t9-mut-start-guard`、`t9-mut-wake-lost`、`t9-mut-reclaim-none`、`t9-mut-token-ignored`、`t9-mut-reclaim-same-token`。
2. **吞吐与公平**（R3、R5、R6；T7、T8、T9）：2 秒的时间片，只有 1 秒以上的尝试当次让出，快的失败接着做下一行；每次回到下一行之前看片；慢只按耗时判、标记留 10 分钟（快的成功不清）；按工作区与慢链两层上限、被拒的 snooze 1 秒与 30 秒、`defer` 放还；链被认定之后，一个工作区与几个工作区的慢链两档下另一个工作区 3 秒之内；快而部分失败的接收端照它的吞吐。R5 照实写的限制（头一次慢的那一阵、标记过期的重试、慢链之间不排队）不是守卫。钉：`drain_test.go`、`limiter_test.go`、`drain_worker_test.go`、`BS/webhook_backlog_test.go`、`BS/webhook_due_test.go` 与 `t7-mut-one-row`、`t7-mut-no-yield-slow`、`t7-mut-fail-yields`、`t7-mut-slice-ends`、`t7-mut-slow-report`、`t7-mut-slot`、`t7-mut-release`、`t8-mut-slow-cap`、`t8-mut-slow-hold`、`t8-mut-slow-clear`、`t8-mut-slow-forever`、`t9-mut-workspace-cap`、`t9-mut-slow-cap`、`t9-mut-fail-yields`。
3. **每一步必有进展、坏行不卡链**（R12，re-107 I2、I3；T7、T9）：ping 遇降级或解不开即结束；停用之后结束这条链的行；`Disable` 没写成才重读；行上的错 10 次结束；解不出的行结束；错事务自己失败才还给 River。钉：`drain_test.go` 的性质格与 ping 三格、`BS/webhook_chain_test.go` 的坏行与 `t7-mut-ping-spin`、`t7-mut-disable-unwritten`、`t7-mut-poison`、`t7-mut-poison-limit`、`t7-mut-undecodable`、`t9-mut-poison`。
4. **按时间停用**（R7、R13；T3、T7、T9）：每一次真实请求的失败都计、ping 不计；只在最后一次尝试或被挡时判窗口（稀疏不误停）；`failing_since` 取业务时钟、一条 UPDATE 里判与停；成功、PATCH 打开、换密钥之后（两处）清零；CHECK。钉：`failures_test.go`、`deliver_test.go`/`drain_test.go`、`BS/webhook_retry_test.go`、`BS/webhook_disable_test.go` 与 `t3-mut-*`、`t9-mut-window-any`、`t9-mut-count-exhausted`、`t9-mut-by-count`。
5. **安全与可见不退**（P2c 的三段照搬；T7、T8）：复核的短事务、只读快照里的渲染、事务外的 POST、记录的短事务；所有者降级与解不开即停用；记录归渲染时的所有者；请求期间不持事务与连接；总开关关着时待投的行不读、不发、不写即删；**接线一级的五条变异在新代码上重证**（re-107 I7）。钉：`drain_test.go` 的调用序列、`BS/webhook_blackhole_test.go` ①、`webhook_outbound_wiring_test.go`、`webhook_delivery_test.go` 的只读快照一格、`webhook_visibility_test.go`、`webhook_takeover_test.go` 与 `t7-mut-post-in-tx`、`t7-mut-owner`、`t7-mut-log-owner`、`t8-mut-post-in-tx`、`t8-mut-off-sends`、`t8-mut-render-readtx-wiring`、`-module`、`t8-mut-poster-instance`、`t8-mut-delivery-id`、`t8-mut-rollback`。
6. **ping**（R10；T5、T7、T8、T9）：排在最前、只一次、不计、停用着照发、每个 Webhook 至多一个待投、再测答同一个 id、执行者是先点的那位；总开关关着答 409。钉：`chains_test.go` 的合并、`drain_test.go` 的 ping 格、`BS/webhook_ping_test.go`、`BS/webhook_due_test.go` 与 `t5-mut-ping-coalesce`、`t7-mut-disabled-ping`、`t9-mut-ping-last`、`t9-mut-ping-dup`。
7. **删除、停用、落后与清理**（R8、R9、R11、R15；T4、T6、T7、T9）：停用或删除之后这条链的行结束、留 ping；头一行落后（从 max(`occurred_at`, 进程起来的时刻) 起算）过 `disable_after` 即停用为 `backlog`；删除守卫的例外恰好两张表；外键连带；授权；总开关关着补链删行。钉：`webhook_deliveries_schema_test.go`、`TestKeysRequireExactWebhookLogEndpoints`、`relink_test.go`、`drain_test.go`、`BS/webhook_backlog_test.go` 与 `t4-mut-*`、`t6-mut-relink-switch`、`t7-mut-deleted`、`t7-mut-backlog-start`、`t9-mut-backlog`。
8. **写的路上的代价与删干净**（R1、R14、R16、R17；T5、T8、T10）：一次批量插入、只在没有链时开链、`ActiveHooks` 不加锁；写与写在开链处的等待（T5 的一格）；写入基准两对（没有 Webhook 的写）与池的等待里 PATCH 的 p95（有 Webhook 的写）；删去的名字读者为 0（`t8-dead`，只认任务种类的名字，`webhook.ping` 是留下的外部事件类型）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 配置键的校验 | `t3-config`（RED `t3-red-config`） | `t3-mut-disable-after-min`（不拒 `0s`）→ 一格；`t3-mut-relink-min`（不拒 `0s`）→ 一格 | `PF/config/webhook.go` | T3 |
| “有失败必有时刻”的 CHECK | `t3-migrations`（RED `t3-red-schema`） | `t3-mut-failing-check`（删 `webhooks_failing_since_check`）→ 两个反例 | `MIG/sql/00057_webhook_webhooks_failing_since.sql` | T3 |
| 按时间停用的一条 UPDATE | `t3-adapter`（RED `t3-red-adapter`） | `t3-mut-window`（`>=` 改 `>`）→ 恰到窗口一格；`t3-mut-window-any`（去掉 `final` 的条件）→ 稀疏的一格（re-107 I5）；`t3-mut-since-moves`（不 `coalesce`）→ 窗口内再失败一格；`t3-mut-disabled-reason`（已停用的也写 `failures`）→ 一格；`t3-mut-clear-always`（去掉 `<> 0`）→ `xmin` 一格；`t3-mut-clear-since`（不清 `failing_since`）→ 一格；`t3-mut-disable-rows`（`Disable` 恒答写了）→ 事实变了一格（re-108 m3） | `WH/adapter/postgres/gen/deliveries.sql.go`、`deliveries.go` | T3 |
| 每次失败都计、`final`、ping 不计、业务时钟 | `t3-app`（RED `t3-red-app`）、`t3-boot` | `t3-mut-count-last`（只在最后一次计）→ 中间的失败一格与 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`；`t3-mut-final-never`（`final` 恒假）→ 最后一次一格与同一测试的停用一步；`t3-mut-ping-counts`（ping 也计）→ 一格；`t3-mut-runtime-clock`（传 `time.Now()`）→ 假钟一格 | `WH/app/deliver.go` | T3 |
| 重新启用清零 `failing_since`（两处） | `t3-domain`、`t3-boot` | `t3-mut-apply-since`（`Apply` 不清）→ 领域一格与 `BS/webhook_management_test.go` 的“on”一格；`t3-mut-regenerated-since`（`Regenerated` 不清）→ 领域一格（re-107 m7 ①） | `WH/domain/webhook.go` | T3 |
| 待投表与链的列的约束 | `t4-migrations`（RED `t4-red-schema`） | `t4-mut-ping-unique`（删部分唯一）→ 两个 ping 一格；`t4-mut-cascade`（去掉 `ON DELETE CASCADE`）→ 连带一格；`t4-mut-resource-check`（删资源的 CHECK）→ 两个反例；`t4-mut-wake-check`、`t4-mut-chain-check`（各删一个 CHECK）→ 各一个反例 | `MIG/sql/00058_webhook_webhook_deliveries.sql` | T4 |
| 删除守卫只认恰好的两张表与端点 | `t4-boot` | `t4-mut-keys-one-table`（例外只认 `webhook_logs`）→ 删除目录守卫与 deliveries 各格；`t4-mut-keys-loose`（deliveries 一支不查端点）→ 端点不对、多一条外键两格 | `BS/workspace_deletion_catalog_test.go` | T4 |
| 授权 | `t4-boot` | `t4-mut-grant`（删 `webhook_deliveries` 的一行）→ `TestTheGrantsFileCoversEveryRelationAndFunction` | `deploy/runtime-grants.sql` | T4 |
| 收尾的栅栏（三向、m1 两格与接管三格） | `t5-fence`（RED `t5-red`） | `t5-mut-fence-lock`（`FOR UPDATE` 改 `FOR NO KEY UPDATE`）→ 写先、ping 先、收尾先三格与非键更新一格；`t5-mut-fence-order`（先看行、后取锁）→ 写先一格；接管三格（re-108 I3 ②）由下一行的 `t5-mut-end-token`、`t5-mut-beat-token`、`t5-mut-relink-skip` 各杀一格 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T5 |
| 只开一次、写与写、锁序 | `t5-fence`、`t5-adapter` | `t5-mut-start-guard`（去掉 `chain_id IS NULL`）→ 只开一次与写与写两格；`t5-mut-start-order`（`ORDER BY id DESC`）→ 锁序的 `EXPLAIN` 一格 | `WH/adapter/postgres/gen/chains.sql.go` | T5 |
| 令牌与租约的查询 | `t5-adapter` | `t5-mut-beat-token`（`Beat` 不看 `chain_id`）→ 令牌一格；`t5-mut-end-token`（`EndIfIdle` 不看 `chain_id`）→ 令牌一格；`t5-mut-reclaim-cutoff`（去掉 `chain_beat_at < $cutoff`）→ 收回只取过期的一格；`t5-mut-wake-chained`（`WakeChains` 去掉 `chain_id IS NULL`）→ 一格；`t5-mut-relink-skip`（去掉 `SKIP LOCKED`，以 `lock_timeout` 判）→ 锁着的跳过一格与“收尾持锁时收回即刻答空”一格；`t5-mut-reclaim-same-token`（收回不换 `chain_id`）→ “旧令牌随之不符”一格（re-108 I3 ①）；`t5-mut-head-token`（`HoldsChain` 不看 `chain_id`）→ 令牌一格；`t5-mut-wake-cte`、`t5-mut-reclaim-cte`（改回 `IN` 子查询）→ 强制重扫的计划下一批不超过上限各一格（re-108 m4） | `WH/adapter/postgres/gen/chains.sql.go` | T5 |
| 选头与收尾的查询 | `t5-adapter`、`t5-explain` | `t5-mut-head-ping`（去掉 ping 那一支）→ 选头一格；`t5-mut-head-due`（去掉到期的条件）→ 未到期不选一格；`t5-mut-head-filter`（两支并成一条带 `OR` 的查询）→ `EXPLAIN ANALYZE` 一格（re-107 m3）；`t5-mut-wake-null`（收尾恒记 `wake_at` 为空）→ 只有未来的行一格；`t5-mut-end-ping`（`EndDeliveries` 不看 `withPing`）→ 留 ping 一格；`t5-mut-ping-coalesce`（冲突时答新 id）→ 合并一格；`t5-mut-ping-retry`（读不到即答错、不再插）→ “读之前那一行被删”一格（re-108 m8）；`t5-mut-backlog-active`（去掉 `AND is_active`）→ 一格；`t5-mut-backlog-deleted`（去掉 `deleted_at IS NULL`）→ 一格 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T5 |
| 补链：开关、收回、一个事务、周期任务 | `t6-app`（RED `t6-red`）、`t6-river`、`t6-boot` | `t6-mut-relink-switch`（关着时也开到点的链）→ 一格；`t6-mut-reclaim-off`（不调 `ReclaimChains`）→ 一格；`t6-mut-lease`（截止取 now）→ 一格；`t6-mut-relink-tx`（排任务在事务之外）→ 一格；`t6-mut-periodic-job`（`Jobs()` 去掉它）→ `TestAllPeriodicJobsRun` 的 relink 一行与启动名单；`t6-mut-relink-queue`（默认队列）→ `TestAllPeriodicJobsRun` 的“queue other than periodic” | `WH/app/relink.go`、`WH/module.go`、`WH/adapter/river/relink.go` | T6 |
| 排干：三段与各种结束 | `t7-app`（RED `t7-red`） | `t7-mut-post-in-tx`（`Post` 挪进事务①）→ 调用序列一格；`t7-mut-owner`（不核所有者）→ 降级一格；`t7-mut-kind`（不看这一类的开关）→ 一格；`t7-mut-deleted`（已删的照发）→ 一格；`t7-mut-disabled-ping`（停用着也结束 ping）→ 一格；`t7-mut-hidden-log`（读不到也写记录）→ 一格；`t7-mut-log-owner`（事务③重读所有者）→ re-106 I1 一格；`t7-mut-switch`（不看开关）→ 一格；`t7-mut-stale-token`（不看 `Beat` 的回答）→ 令牌不符一格（断言调用序列只有 `Beat`，re-108 I3 ④）；`t7-mut-record-token`（事务③不核令牌）→ “Post 期间被收回”一格（re-108 m1）；`t7-mut-backlog`（不查落后）→ 一格；`t7-mut-backlog-start`（落后只从 `occurred_at` 起算）→ “进程刚起来”一格（re-108 m9） | `WH/app/drain.go`、`drain_attempt.go` | T7 |
| 排干：每一步必有进展、行上的错 | `t7-app` | `t7-mut-ping-spin`（判定不过时不结束 ping）→ ping 三格与性质一格（re-107 I2）；`t7-mut-disable-unwritten`（不看 `Disable` 的回答，恒当写了）→ “停用没写成即重读”一格（re-108 m3）；`t7-mut-poison`（错不记在行上、原样还给调用者）→ 坏行之后那一行送到一格；`t7-mut-poison-limit`（`>= 10` 改为永不）→ 第 10 次结束一格；`t7-mut-undecodable`（解不出即还错）→ 一格（re-107 I3） | `WH/app/drain.go` | T7 |
| 排干：时间片、让出、重试、计数与收尾 | `t7-app` | `t7-mut-one-row`（每做一行即答 `DrainMore`）→ 一个片里连做几行一格（re-107 I1）；`t7-mut-no-yield-slow`（慢的尝试之后不让出）→ 一格；`t7-mut-fail-yields`（快的失败也让出）→ “每 5 行一个 500 照做满一片”一格（re-108 I2）；`t7-mut-slice-ends`（只在发了请求之后看片）→ “许多行不发请求地结束”一格（re-108 m7 ①）；`t7-mut-last`（`>=` 改 `>`）→ 第 `MaxAttempts` 次一格；`t7-mut-blocked-retry`（被挡改期）→ 一格；`t7-mut-ping-counts`（ping 也计）→ 一格；`t7-mut-final`（`final` 恒真）→ 500 改期一格；`t7-mut-no-fence`（没有到期的行即答 `DrainDone`、不调 `EndIfIdle`）→ 收尾一格 | `WH/app/drain.go`、`drain_attempt.go` | T7 |
| 在途位 | `t7-app` | `t7-mut-slot`（恒取到位）→ 两种 `Later` 各一格；`t7-mut-release`（去掉 `defer`）→ panic 之后再取一格；`t7-mut-slow-report`（放还时恒报不慢）→ “慢的尝试报慢”一格 | `WH/app/drain.go` | T7 |
| 订阅者：先插行后开链、开关、查询 | `t8-app`（RED `t8-red`）、`t8-boot` | `t8-mut-start-before-insert`（`InsertDeliveries` 与 `StartChains` 换位）→ 调用序列一格（re-107 I6）；`t8-mut-start-always`（不看 `StartChains` 的回答、每个 Webhook 都排任务）→ 单测一格与 `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction` 的“恰一个”；`t8-mut-switch`（不看开关）→ 单测与 `TestWebhookEnqueueNothingWithTheSwitchOff`；`t8-mut-query-empty`（没有外部事件也查）→ 0 次一格 | `WH/app/enqueue_deliveries.go` | T8 |
| ping 落成行并开链 | `t8-app`、`t8-boot` | `t8-mut-ping-chain`（插行之后不开链）→ ping 单测与 `TestWebhookPingIsOneAttemptThatCountsNothing`；`t8-mut-ping-order`（`EnqueuePing` 与 `StartChains` 换位）→ ping 的调用序列一格 | `WH/app/ping.go` | T8 |
| worker 的映射与两层上限 | `t8-river`、`t8-app` | `t8-mut-more`（`DrainMore` 答 `nil`）→ worker 一格；`t8-mut-later`（`DrainLaterWorkspace` 答错误）→ 一格；`t8-mut-later-slow`（慢链被拒只 snooze 1 秒）→ 一格；`t8-mut-retry-cap`（`NextRetry` 不封顶）→ 一格；`t8-mut-workspace-cap`（按工作区恒取到）→ `limiter_test.go` 一格；`t8-mut-slow-cap`（慢链的全局上限恒取到）→ 一格；`t8-mut-slow-workspace`（每个工作区的慢链上限恒取到）→ 一格；`t8-mut-slow-mark`（`release(true)` 不记）→ 一格；`t8-mut-slow-hold`（标记即刻过期）→ 交替的接收端一格；`t8-mut-slow-clear`（`release(false)` 清掉标记）→ 交替的接收端一格；`t8-mut-slow-forever`（标记不过期）→ “满 10 分钟回到健康的一档”一格；`t8-mut-slow-prune`（过期的项不清）→ 表的大小一格（re-108 I1、m5） | `WH/adapter/river/drain_worker.go`、`WH/app/limiter.go` | T8 |
| 接线一级（P2c 的保持与重证） | `t8-boot` | `t8-mut-post-in-tx`（同 `t7-mut-post-in-tx`）→ `TestWebhookABlackHoleHoldsOneWorkerAlone`；`t8-mut-off-sends`（开关关着时照常排干）→ `TestWebhookDeliveriesOffEndQueuedOnesUnread`；`t8-mut-gone-sends`（已删照发）→ `TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing`；`t8-mut-render-readtx-wiring`（`BS/app_modules.go` 的 `ReadTx: w.readTx` 换成 `w.tx`）、`t8-mut-render-readtx-module`（`WH/module.go` 给 `DrainDeps` 的 `ReadTx` 换成 `Tx`）→ `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`；`t8-mut-poster-instance`（`Poster` 换成链接预览的出站实例）→ `TestWebhookDeliveriesGoThroughTheWebhookInstance`；`t8-mut-delivery-id`（请求头的投递 id 每次新取）→ `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`；`t8-mut-rollback`（`InsertDeliveries` 走池）→ `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction` 的回滚一段与 `TestWebhookDeliveryOfEachExternalTypeOnce`（re-107 I7） | `WH/app/drain.go`、`drain_attempt.go`、`BS/app_modules.go`、`WH/module.go`、`WH/adapter/postgres/chains.go` | T8 |
| 一个工作区占满时别的工作区在上界之内 | `t9-boot` | `t9-mut-workspace-cap`（按工作区恒取到）→ `TestWebhookABacklogDelaysOnlyItsOwnWebhook`（beta 等过 3 秒） | `WH/app/limiter.go` | T9 |
| 几个工作区的慢链被认定之后同样 | `t9-boot` | `t9-mut-slow-cap`（慢链的全局上限恒取到）→ `TestWebhookSlowChainsAcrossWorkspacesLeaveAWorker`（第二段在途 5 个） | `WH/app/limiter.go` | T9 |
| 快而部分失败的接收端照它的吞吐 | `t9-boot` | `t9-mut-fail-yields`（同 `t7-mut-fail-yields`）→ `TestWebhookAFastReceiverKeepsItsPaceThroughSomeFailures`（每次失败等一个轮询，过 10 秒） | `WH/app/drain.go` | T9 |
| 链只一条、不留行、丢了的链接上 | `t9-boot` | `t9-mut-start-guard`（同 `t5-mut-start-guard`）→ `TestWebhookChainIsOneDrainPerWebhook`（扣住第一个请求时任务恰 1 个）；`t9-mut-wake-lost`（收尾恒把 `wake_at` 记为空，同 `t5-mut-wake-null`）→ `TestWebhookChainLeavesNoRowBehind`（等重试的行再没有人开链）；`t9-mut-reclaim-none`（`ReclaimChains` 什么也不取）→ `TestWebhookAStuckChainIsReclaimed` 的 ②；`t9-mut-token-ignored`（`Beat` 与 `HoldsChain` 都不看 `chain_id`，两处）→ 同一测试的 ①（旧令牌的任务发了请求）；`t9-mut-reclaim-same-token`（同 `t5-mut-reclaim-same-token`）→ 同一测试的 ③（被接管的令牌 A 再发一次，re-108 I3 ③） | `WH/adapter/postgres/gen/chains.sql.go` | T9 |
| 坏行不卡链 | `t9-boot` | `t9-mut-poison`（解不出即走行上的错、改期再试）→ `TestWebhookAPoisonRowLetsTheChainMoveOn`（好的那一行送到时坏行还在） | `WH/app/drain.go` | T9 |
| 繁忙时按时间停用 | `t9-boot` | `t9-mut-window-any`（同 `t3-mut-window-any`）→ `TestWebhookFailingForTheWindowTurnsItOffWhileBusy`（停在非最后一次）；`t9-mut-count-exhausted`（只在用尽时计）→ 同一测试（`failing_since` 不是第一次失败）；`t9-mut-by-count`（失败 3 次即停）→ 同一测试（停得太早） | `WH/adapter/postgres/gen/deliveries.sql.go`、`WH/app/drain_attempt.go` | T9 |
| 等重试不挡、补链开链 | `t9-boot` | `t9-mut-head-due`（同 `t5-mut-head-due`）→ `TestWebhookARetryWaitsWithoutHoldingTheDueOnes`（一小时后的那一行被提前再试、链不收尾）；`t9-mut-relink-none`（`Relink` 什么也不开）→ 同一测试的第二段 | `WH/adapter/postgres/gen/chains.sql.go`、`WH/app/relink.go` | T9 |
| ping 插队与合并 | `t9-boot` | `t9-mut-ping-last`（同 `t5-mut-head-ping`）→ `TestWebhookPingGoesFirstAndOnce`；`t9-mut-ping-dup`（合并时答新 id）→ 同一测试 | `WH/adapter/postgres/gen/chains.sql.go`、`chains.go` | T9 |
| 落后太久即停用 | `t9-boot` | `t9-mut-backlog`（同 `t7-mut-backlog`）→ `TestWebhookBacklogFallingBehindTurnsItOff` | `WH/app/drain.go` | T9 |

T1、T2、T10 不加守卫，没有变异。

## Tasks

10 个 Task（设计估约 10 个，`D:453`）。检查点 0、T8 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T10 是主控的。

### T1 P2c 的回填与本段阶段记录的骨架（可派实现代理）

**Files**（7 个）：
- Modify：`BS/app.go`（`wiring` 的 `hooks`、`proj` 两个字段换位）；`docs/v0/M8-open-release/specs/P2c-webhook-delivery.md`（`:3`、`:202`、`:300`、§4 的 A1–A15）；`docs/v0/M8-open-release/plans/P2c-webhook-delivery.md`（`:3`）；`docs/v0/plane-diff.md`（`:338`）；`SRc`（`:3`、`:37`、`:96`、`:147`、`:190`、`:349`、`:355`、`:362`、§5 的作业表三行、§7 两条、§9 第 2–8 条）；`D`（`:519`、`:520`）
- Create：`docs/v0/M8-open-release/reviews/P2d-webhook-scheduling-review.md`（`SR` 骨架）

**Interfaces：** 无（只换两个字段的次序）。

- [ ] **Step 1 基线**：`git rev-parse HEAD 40e67537^1 40e67537^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2d-webhook-scheduling/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 608；`t1-pc-verify`（`python3 .superpowers/sdd/M8-P2d-webhook-scheduling/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2c-integration-20261207`）`files` 6769。
- [ ] **Step 2 字段次序**：`BS/app.go:137-138` 两行换位（`modules()` 的次序是 `proj` 先、`hooks` 后，`app_modules.go:34`、`:37`）；`t1-fields`（`sh -c 'cd server && go build ./... && go vet ./internal/bootstrap'`）；`t1-lint-go`；提交 1 `refactor(M8/P2): wiring 结构体里 webhook 与 project 两个模块字段照 modules() 的建法次序排（P2c 限定复审观察 4）`。
- [ ] **Step 3 回填**（spec §2.1 第 1–5 项）：数以 `A` 的原件重核——`A/fin-*-receipt.json`（13 张，`exit_code` 0、`inputs_unchanged`、HEAD `28f4d190`）、`A/fin-test-shard0/1/2.log` 以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读、`A/fin-build-e2e.log` 的 “608 passed”、`A/ci-fin/`、`A/ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志（作业号对路：`summary.txt` 的名字，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个日志读）、`A/review-limited.md`、`A/progress.md` 末六行、归档的 `manifest.json`；与 spec §2.1 第 4 项或 `PR` 的“起草的核对”不符，以原件为准、写台账。`D` 的两行是行内改（`wc -l` 前后都 769）。
- [ ] **Step 4 `SR` 骨架**：九节（spec §2.1 第 6 项）。
- [ ] **Step 5 检查与提交 2**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）过；`t1-plane-diff-lines`（`wc -l docs/v0/plane-diff.md` 前后相同）；提交 `docs(M8/P2): P2c 的收尾回填（限定复审的次要 1–2 与观察 2–3，§9 第 4–8 条：限定复审、终检、最终分支 CI、合并、main CI 与归档，§5 两行，设计 §14 的 P2c 一行完成）；P2d 阶段记录的骨架`。

### T2 基线与探针（只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/probes/zz_probe_snooze_rotation_test.go`、`L/probes/zz_probe_chain_fence_test.go`、`L/t2-probes.md`、`L/t2-bench.md`、`L/t2-*.txt`

**Interfaces：**
- Produces：R2、R3、R5 所依的事实（次序、节奏、栅栏五项）；T3–T9 的“前”（名单、矩阵格数、订阅者、周期任务、清理三项、`t2-webhook-json`）；T10 的写入基准之前。

- [ ] **Step 1 轮转与节奏的探针**（spec §2.2 第 1 项）：`t2-probe-rotation`（拷进 `PF/jobs` 跑、跑完删）；次序与节奏（1、2、W、W+1 条链的相邻两次被取的间隔，一条做满 2 秒的链的周期）写 `L/t2-probes.md`。次序不符：停下报告主控。单链的再取间隔远大于约 1 秒：报主控（R3 的数要重估）。
- [ ] **Step 2 栅栏的探针**（spec §2.2 第 2 项，六项）：`t2-probe-fence`（拷进 `WH/adapter/postgres` 跑、跑完删；临时表在测试库里建，不改入库的迁移）；六项结论写 `L/t2-probes.md`（第 (6) 项是 re-108 I3 ② 的“等过换令牌之后落空”）。**任一项不成立：停下报告主控**（R2 要换做法，属架构一级）。
- [ ] **Step 3 基线**（逐个，一套容器）：`t2-go-list`（845）；`t2-matrix`（3794 格与墙钟）；`t2-subscribers`（15）；`t2-periodic`（7 行）；`t2-purge-guards`（P2a plan T2 Step 3 的命令）；`t2-webhook-unit`（`go test -count=1 -v ./internal/modules/webhook/...` 的名单）、`t2-config`、`t2-jobs`（名单）；`t2-webhook-json`（`sh -c 'cd server && go test -p=1 -count=1 -json -run "Webhook|AllPeriodicJobsRun|KeysRequireExact" ./internal/bootstrap'`，T8、T9 以它算增量）。
- [ ] **Step 4 写入基准之前**：`t2-bench-1`、`t2-bench-2`（`sh -c 'cd server && NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2d/.superpowers/sdd/M8-P2d-webhook-scheduling/t2-bench-<n> go test -p=1 -count=1 -timeout=20m -v -run "^TestThePatchBenchmark$" ./internal/bootstrap'`），(i)、(ii) 的 p50 / p95 / 最大进 `L/t2-bench.md`（没有 Webhook 的写，spec §2.2）。
- [ ] **Step 5**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 608 passed。

### T3 配置拆文件与按经过的时间停用（spec §2.3；两个提交）

**Files**（48 个）：
- 提交 1（3 个）：Create `PF/config/webhook.go`；Modify `PF/config/config.go`（`:150-165` 挪走）、`validate.go`（`:128-174` 挪走）
- 提交 2 另动 `PF/config/config.go`（`LogValue`，`:318`）与 `webhook.go`（已计）；Create（2 个）：`MIG/sql/00057_webhook_webhooks_failing_since.sql`；`WH/adapter/postgres/failures_test.go`（按时间停用的存储格，替换 `deliveries_test.go` 里按次数的那几格）
- 提交 2，Modify（43 个）：
  - 迁移与生成（8）：`server/sqlc.yaml`；`MIG/webhook_schema_test.go`（含 `:151`）、`trigram_schema_test.go`；`WH/adapter/postgres/queries/deliveries.sql`、`webhooks.sql`；`WH/adapter/postgres/gen/deliveries.sql.go`、`webhooks.sql.go`、`models.go`
  - 配置（7）：`PF/config/webhook_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）；`server/configs/config.yaml`、`config.test.yaml`、`embed_test.go`；`BS/app_test.go`
  - 领域、存储与用例（16）：`WH/domain/webhook.go`、`webhook_test.go`；`WH/adapter/postgres/deliveries.go`、`webhooks.go`、`deliveries_test.go`、`webhooks_test.go`；`WH/app/ports.go`、`deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`、`update_webhook.go`、`update_webhook_test.go`、`regenerate_secret.go`、`regenerate_secret_test.go`、`fakes_test.go`、`ping_test.go`
  - 模块、契约与生成物（7）：`WH/module.go`（`Deps.DisableAfter` 的类型）；`WH/adapter/http/convert.go`、`handler_test.go`、`gen/server.gen.go`；`api/modules/webhook.yaml`（两句说明、`failing_since`、`backlog`、ping 的两句）、`api/dist/openapi.yaml`；`web/packages/api-client/src/schema.gen.ts`
  - 组合测试与 e2e（5）：`BS/webhook_retry_test.go`、`webhook_delivery_test.go`（`:170`、`:192`、`:283`）、`webhook_management_test.go`（`:221`、`:269`）、`webhook_ping_test.go`（`:38`）；`e2e/stories/webhook/k2-webhook-delivery.spec.ts`（两处说明）

**Interfaces：**
- Consumes：P2c 的 `RecordFailure`、`ClearFailures`、`count()`、`WebhookConfig`。
- Produces：`config.WebhookConfig{DisableAfter time.Duration; RelinkInterval time.Duration}`；`domain.Webhook.FailingSince *time.Time`、`domain.DisabledBacklog`；`app.DeliveryStore.RecordFailure(ctx, id uuid.UUID, at time.Time, after time.Duration, final bool) error`（T7 用）。

- [ ] **Step 1 读者**：`git grep -n "DisableAfter\|RecordFailure\|ClearFailures\|ConsecutiveFailures\|consecutive_failures"` 写台账；`wc -l` 本 Task 的近 400 行文件。
- [ ] **Step 2 提交 1（纯搬移）**：照 spec §2.3 第 1 项；`t3-move`（`sh -c 'cd server && go test -count=1 -v ./internal/platform/config/... ./configs/...'` 的名单与 `t2-config` 相同、全过）；`t3-move-scope`（`sh -c '! git diff HEAD --name-only -- server | grep -v "platform/config/config.go\|platform/config/validate.go\|platform/config/webhook.go"'`）；`t3-lint-go-1`；提交 `refactor(M8/P2): WebhookConfig 与它的校验挪进 platform/config/webhook.go（纯搬移，config.go 恰 400 行，P2d 要加键）`。
- [ ] **Step 3 RED**：配置、迁移、存储、领域、用例的新格与改写的格（spec §2.3 的“格”）；`t3-red-config`、`t3-red-schema`、`t3-red-adapter`、`t3-red-app`。记“改已有测试”：spec §2.11 总表里 T3 的各行。
- [ ] **Step 4 改**：照 spec §2.3 第 2 项；`make gen`（`t3-gen`）。
- [ ] **Step 5 GREEN**：`t3-config`（`./internal/platform/config/... ./configs/...`）；`t3-migrations`（`go test -count=1 ./migrations/...`）；`t3-domain`、`t3-app`、`t3-adapter`（`./internal/modules/webhook/...`）；`t3-boot`（`-run 'WebhookRetries|WebhookManagement|WebhookPing|WebhookDelivery|Webhook.*Contract' ./internal/bootstrap`）；`t3-scan`（`-run 'Webhook|Config|Profile|Grant|SQLC' ./internal/bootstrap`）；`t3-e2e-comment-only`（`sh -c '! git diff -U0 HEAD -- e2e | grep "^[-+][^-+]" | grep -v "^[-+][[:space:]]*//"'`）。
- [ ] **Step 6 变异**：`t3-mut-disable-after-min`、`-relink-min`、`-failing-check`、`-window`、`-window-any`、`-since-moves`、`-disabled-reason`、`-clear-always`、`-clear-since`、`-count-last`、`-final-never`、`-ping-counts`、`-runtime-clock`、`-apply-since`、`-regenerated-since`、`-disable-rows`。
- [ ] **Step 7**：`t3-lint-go-2`；提交 `feat(M8/P2): 按经过的时间停用——webhook.disable_after 改为时长（默认 24h），00057 加 failing_since（有失败必有时刻的 CHECK），每次真实请求的失败计一次、只在一个投递的最后一次尝试失败或被挡时按业务时钟判窗口并在同一条 UPDATE 里停用，成功、PATCH 打开、换密钥之后清零；P2c 的 worker 先照新规则计；新键 webhook.relink_interval；契约的说明、只读的 failing_since 与停用原因 backlog`；之后 `t3-gen-check`（`make gen-check`）。

### T4 待投表与链的三列（spec §2.4）

**Files**（9 个）：
- Create：`MIG/sql/00058_webhook_webhook_deliveries.sql`、`MIG/webhook_deliveries_schema_test.go`
- Modify：`MIG/webhook_schema_test.go`、`schema_test.go`、`trigram_schema_test.go`；`deploy/runtime-grants.sql`；`server/sqlc.yaml`；`WH/adapter/postgres/gen/models.go`；`BS/workspace_deletion_catalog_test.go`

**Interfaces：**
- Produces：表 `webhook_deliveries`（含 `errors`）、`webhooks.chain_id`、`chain_beat_at`、`wake_at`（T5 的查询所依）；`gen.WebhookDelivery`。

- [ ] **Step 1 RED**：`webhook_deliveries_schema_test.go`、`webhook_schema_test.go` 的三列与两个 CHECK、`schema_test.go` 的名字、`trigram_schema_test.go` 57 → 58、`keysTo` 的两张表与 `TestKeysRequireExactWebhookLogEndpoints` 的 deliveries 一遍；`t4-red-schema`、`t4-red-boot`。记“改已有测试”：四个文件。
- [ ] **Step 2 改**：迁移、授权、`sqlc.yaml`、`make gen-go`（`t4-gen`）。
- [ ] **Step 3 GREEN**：`t4-migrations`；`t4-boot`（`-run 'Deletion|KeysRequire|PurgeCatalog|Grants|SQLC|Webhook.*Schema' ./internal/bootstrap`）；`t4-purge-guards`（同 `t2-purge-guards` 的命令，结果与 T2 相比只多 `webhooks` 一条入向的 `CASCADE`）；`t4-scan`（`-run 'Workspace|Deleting|Purge' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t4-mut-ping-unique`、`-cascade`、`-resource-check`、`-wake-check`、`-chain-check`、`-keys-one-table`、`-keys-loose`、`-grant`。
- [ ] **Step 5**：`t4-lint-go`；提交 `feat(M8/P2): 00058 建待投表 webhook_deliveries（一行一个投递，选头的索引，每个 Webhook 至多一个待投的 ping，行上的错的次数），给 webhooks 加链的令牌 chain_id、报到的 chain_beat_at 与 wake_at；授权；删除守卫的窄例外扩到恰好 webhook_logs 与 webhook_deliveries 两张`；之后 `t4-gen-check`。

### T5 链的存储（spec §2.5）

**Files**（7 个）：
- Create：`WH/adapter/postgres/queries/chains.sql`、`gen/chains.sql.go`、`chains.go`、`chains_test.go`、`chain_fence_test.go`；`WH/app/chain_ports.go`（`Chains`、`PendingDelivery`、`Chain`、`HeadRow`、`HeadState`）
- Modify：`WH/adapter/postgres/store.go`（编译期断言 `_ app.Chains = (*Store)(nil)`）

**Interfaces：**
- Produces：`app.Chains`（`InsertDeliveries`、`StartChains`、`Beat`、`HoldsChain`、`EnqueuePing`、`Head`、`Finish`、`Reschedule`、`RecordStepError`、`EndDeliveries`、`EndIfIdle`、`WakeChains`、`ReclaimChains`、`DropDeliveries`、`DisableForBacklog`），都在调用方给的事务里（`EndIfIdle` 必须）或池上。

- [ ] **Step 1 RED**：`chains_test.go`、`chain_fence_test.go`（spec §2.5 的“格”）；`t5-red`。
- [ ] **Step 2 改**：照 spec §2.5；`make gen-go`。
- [ ] **Step 3 GREEN**：`t5-adapter`（`go test -count=1 -v ./internal/modules/webhook/adapter/postgres/...`）；`t5-fence`（`-run 'Fence|Once|WriterWaits|Takeover'` 那几格，`-count=20`，全过）；`t5-explain`（`EXPLAIN` 与 `EXPLAIN ANALYZE` 的行进台账：选头与收尾第 ③ 步走选头的索引、`Rows Removed by Filter` 为 0，补链与收回各走自己的部分索引，开链的 `LockRows` 之下按 `id` 有序）；`t5-scan`（`-run 'Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t5-mut-fence-lock`、`-fence-order`、`-start-guard`、`-start-order`、`-beat-token`、`-end-token`、`-reclaim-cutoff`、`-wake-chained`、`-relink-skip`、`-reclaim-same-token`、`-head-token`、`-wake-cte`、`-reclaim-cte`、`-head-ping`、`-head-due`、`-head-filter`、`-wake-null`、`-end-ping`、`-ping-coalesce`、`-ping-retry`、`-backlog-active`、`-backlog-deleted`。
- [ ] **Step 5**：`t5-lint-go`；提交 `feat(M8/P2): 链的存储——插待投的行、按 id 次序开链并发令牌（只开一次）、报到、选头（ping 先、按到期，两支各带索引条件）、结束、改期与行上的错、收尾的栅栏（先取 Webhook 行的 FOR UPDATE、等插了行而未提交的写，再看行）、补链与收回过期的租约（MATERIALIZED 的 CTE、SKIP LOCKED，收回换令牌）、ping 的合并（读不到即再插一次）`；之后 `t5-gen-check`。

### T6 补链（spec §2.6）

**Files**（13 个）：
- Create：`WH/app/relink.go`、`relink_test.go`；`WH/adapter/river/drain_args.go`、`drain_args_test.go`、`relink.go`、`relink_test.go`
- Modify：`WH/app/chain_ports.go`（`Drains`）、`WH/module.go`（`Deps.RelinkInterval`、`Jobs()`、租约常量）；`BS/app_modules.go`；`BS/all_periodic_jobs_test.go`（7 → 8 行，`relink` 一列，SQL 的种类名单加它）、`issue_draft_publish_test.go`（`publishSnapshot` 的 `periodic`，`:150-158`）、`issue_world_test.go`（`waitForStartupRuns`，`:105-109`）、`runtime_role_test.go`（`:276-277`）

**Interfaces：**
- Consumes：T3 的 `RelinkInterval`、T5 的 `WakeChains`、`ReclaimChains`、`DropDeliveries`。
- Produces：`app.Relink`、`app.Drains`、`riveradapter.DrainArgs`（`webhook.drain`，三个 id）、`riveradapter.Drains`、`riveradapter.RelinkJob(uc, interval)`。

- [ ] **Step 1 RED**：用例与适配器的单测；`TestAllPeriodicJobsRun` 的第 8 行与三份启动名单；`t6-red`、`t6-red-boot`。记“改已有测试”：四个 bootstrap 文件。
- [ ] **Step 2 改**：照 spec §2.6。
- [ ] **Step 3 GREEN**：`t6-app`、`t6-river`（`./internal/modules/webhook/...`）；`t6-boot`（`-v -run 'AllPeriodicJobsRun|RuntimeRole|DraftPublish|IssueWorld' ./internal/bootstrap`，8 行）；`t6-scan`（`-run 'Periodic|Startup|Runtime|Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t6-mut-relink-switch`、`-reclaim-off`、`-lease`、`-relink-tx`、`-periodic-job`、`-relink-queue`。
- [ ] **Step 5**：`t6-lint-go`；提交 `feat(M8/P2): 补链的周期任务 webhook.relink（periodic 队列、随启动跑：收回两分钟没报到的链、为 wake_at 已到的开链；总开关关着时分批删待投的行）与排干任务的参数 webhook.drain（带链的令牌）；周期任务 8 个，启动名单跟着加`。

### T7 排干的一步（spec §2.7；用例，先不接线）

**Files**（5 个）：
- Create：`WH/app/drain.go`、`drain_attempt.go`、`drain_test.go`、`drain_fakes_test.go`
- Modify：`WH/app/chain_ports.go`（`DrainStore`、`WorkspaceSlots`）

**Interfaces：**
- Consumes：T3 的 `RecordFailure` 与答写没写成的 `Disable`，T5 的 `Chains`（含 `HoldsChain`）；P2c 的 `Authorizer`、`Sealer`、`Renderer`、`Poster`、`Tx`、`ReadTx`、`domain` 的信封、签名、规整与 `RetryDelay`、`MaxAttempts`。
- Produces：`app.Drain.Work(ctx, webhookID, workspaceID, chainID) (DrainOutcome, error)`、`DrainOutcome`（`DrainMore`、`DrainLaterWorkspace`、`DrainLaterSlow`、`DrainDone`）、`app.WorkspaceSlots`（`Take(workspaceID, webhookID uuid.UUID) (release func(slow bool), refusal Refusal)`，T8 的 `Limiter` 实现它）。名字与 `deliver.go` 的不重（re-107 m4）。

- [ ] **Step 1 RED**：`drain_test.go`（spec §2.7 的“格”）；`t7-red`。
- [ ] **Step 2 改**：照 spec §2.7；三段的几步照搬进 `drain_attempt.go`（`deliver.go` 到 T8 才删，R16）；`wc -l` 两个文件各不过约 400 行。
- [ ] **Step 3 GREEN**：`t7-app`（`go test -count=1 -v ./internal/modules/webhook/app/...`）；`t7-unit`（`./internal/modules/webhook/...` 全过）。
- [ ] **Step 4 变异**：`t7-mut-post-in-tx`、`-owner`、`-kind`、`-deleted`、`-disabled-ping`、`-hidden-log`、`-log-owner`、`-switch`、`-stale-token`、`-record-token`、`-backlog`、`-backlog-start`、`-ping-spin`、`-disable-unwritten`、`-poison`、`-poison-limit`、`-undecodable`、`-one-row`、`-no-yield-slow`、`-fail-yields`、`-slice-ends`、`-last`、`-blocked-retry`、`-ping-counts`、`-final`、`-no-fence`、`-slot`、`-release`、`-slow-report`。
- [ ] **Step 5**：`t7-lint-go`；提交 `feat(M8/P2): 排干的一步——以令牌报到，取在途位，在 2 秒的片里一行接一行：复核并取链的头一行（停用或删除即结束这条链的行、停用着照发 ping、降级或解不开即结束 ping 或停用之后的行，每一步必有进展），只读快照里以所有者渲染，事务外 POST，记录归渲染时的所有者；成功结束、失败按配置改期或放弃、每次失败计一次并在最后一次判停用；只有 1 秒以上的尝试当次让出，快的失败接着做下一行；事务③也核令牌；一步的错记在行上、10 次结束；落后不算本进程起来之前的时间；没有到期的行在栅栏下收尾`。

### T8 换上链（spec §2.8）

**Files**（37 个）：
- Create（2）：`WH/adapter/river/drain_worker.go`、`drain_worker_test.go`
- Modify（16）：`WH/app/enqueue_deliveries.go`、`enqueue_deliveries_test.go`、`ping.go`、`ping_test.go`、`ping_fakes_test.go`、`limiter.go`、`limiter_test.go`、`ports.go`；`WH/domain/retry.go`、`retry_test.go`；`WH/adapter/river/inserter.go`、`drain_args.go`（`Queue` 挪进来）；`WH/module.go`、`module_events.go`；`BS/app_modules.go`、`app_ports.go`
- Delete（10）：`WH/app/deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`；`WH/adapter/river/args.go`、`enqueue.go`、`enqueue_test.go`、`deliver_worker.go`、`deliver_worker_test.go`、`ping_worker.go`、`ping_worker_test.go`
- 组合测试（9）：`BS/webhook_enqueue_test.go`、`webhook_blackhole_test.go`（`seedPending` 在这里）、`webhook_ping_test.go`、`webhook_outbound_wiring_test.go`、`permission_matrix_webhook_test.go`（恰 400 行，净 0）、`webhook_delivery_test.go`、`webhook_retry_test.go`、`webhook_cascades_test.go`、`webhook_visibility_test.go`

**Interfaces：**
- Consumes：T5–T7 的全部。
- Produces：`webhook.Enqueueing{Enabled bool; RuntimeNow func() time.Time}`；`webhook.Jobs()` = 排干的 worker 与补链的周期任务；`webhook.EnqueuedKinds()` = `["webhook.drain"]`；`app.Limiter`（按工作区与慢链两层，慢的标记留 `SlowHold` 10 分钟，取运行时钟，实现 `WorkspaceSlots`）；`BS.seedPending`（T9 复用）。

- [ ] **Step 1 读者**（前）：`git grep -n "DeliverKind\|DeliverArgs\|PingKind\|PingArgs\|DeliverJob\|PingJob\|NewDeliveries\|NewPings\|nervePriority\|SnoozeDelay\|MaxAttempts\|Enqueueing\|NewDeliver\|NewLimiter\|app.Deliveries\|app.Pings\|app.Delivery\b\|Attempt{\|InsertTx\|enqueueDirectly\|issueUpdate"` 写台账。
- [ ] **Step 2 RED**：订阅者（调用序列）、ping（调用序列）、限流器（两层、标记）、worker 的单测；`BS` 九个文件的改写（spec §2.8）；`t8-red`、`t8-red-boot`。记“改已有测试”：上面九个 `BS` 文件、`enqueue_deliveries_test.go`、`ping_test.go`、`limiter_test.go`、`retry_test.go`。
- [ ] **Step 3 改**：照 spec §2.8；删去十个文件、`SnoozeDelay`、`app.Delivery`、`app.Attempt`；`WH/module.go` 的 `Deps.Inserter`、`Deps.WorkspaceInFlight` 的说明改写。
- [ ] **Step 4 GREEN**：`t8-app`、`t8-river`、`t8-unit`（`./internal/modules/webhook/...`）；`t8-boot`（`-v -run 'Webhook|AnotherAdmin|EachWriteOfAWebhook|TwoCreations|EventSubscribers' ./internal/bootstrap`）；`t8-matrix`（`-v -run '^TestPermissionMatrix$'`，格数与 `t2-matrix` 相同）；`t8-scan`（`-run 'Webhook|App|Deleting|Deletion|Lock|LateDelete|PurgeParent|Periodic' ./internal/bootstrap`）；`t8-dead`（re-107 m5：`sh -c '! git grep -n "DeliverKind\|DeliverArgs\|PingKind\|PingArgs\|NewPings\|NewDeliveries\|PingJob\|DeliverJob\|nervePriority\|SnoozeDelay\|app\.Delivery\b\|enqueueDirectly" -- server'`，另 `sh -c '! git grep -n "webhook\.deliver\b" -- server'` 与 `sh -c '! git grep -n "webhook\.ping" -- server/internal/modules/webhook/adapter/river'`；`webhook.ping` 是留下的外部事件类型，别处不查）；Step 1 的 `git grep` 再跑一次记“后”。
- [ ] **Step 5 锁的扫查**（spec §2.8，re-107 m2）：台账列出 13 个 `Handle` 订阅者各写哪些行，说明那条多次发布的边为什么不成环；找到环即停下报告主控。
- [ ] **Step 6 变异**：`t8-mut-start-before-insert`、`-start-always`、`-switch`、`-query-empty`、`-ping-chain`、`-ping-order`、`-more`、`-later`、`-later-slow`、`-retry-cap`、`-workspace-cap`、`-slow-cap`、`-slow-workspace`、`-slow-mark`、`-slow-hold`、`-slow-clear`、`-slow-forever`、`-slow-prune`、`-post-in-tx`、`-off-sends`、`-gone-sends`、`-render-readtx-wiring`、`-render-readtx-module`、`-poster-instance`、`-delivery-id`、`-rollback`（红在哪个测试逐条写台账，re-107 I7）。
- [ ] **Step 7**：`t8-lint-go`；提交 `feat(M8/P2): 换上链——订阅者在写的事务里先插待投的行、再为没有链的 Webhook 开链，ping 落成链头的一行（合并），webhook.drain 的 worker（More 即 snooze(0) 轮转、按工作区被拒 snooze 1 秒、慢链被拒 snooze 30 秒、自己的错封顶 10 秒地重来）；进程内按工作区与慢链两层在途上限（慢只按耗时判，标记留 10 分钟）；删去 webhook.deliver、webhook.ping、snooze 的退避与优先级 4；P2c 的组合测试改读待投行与记录，接线一级的五条变异在新代码上重证`。

### 本机三路（主控，T8 之后、T9 之前）

- [ ] 全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读），与 `cp0-test-shard*` 并列；`mid-webhook-json`（同 `t2-webhook-json` 的命令）与 `mid-margin`（`python3 L/t12-margin.py L/t2-webhook-json.log L/mid-webhook-json.log`），过八成即报告（re-107 m8）。红了先查根因，派修复，不重跑了事。

### T9 链的组合测试（spec §2.9）

**Files**（4 个）：
- Create：`BS/webhook_backlog_test.go`、`webhook_chain_test.go`、`webhook_disable_test.go`、`webhook_due_test.go`

**Interfaces：**
- Consumes：T8 之后的整条链与 `seedPending`。

- [ ] **Step 1 写**：照 spec §2.9（各世界的 `webhook.relink_interval`、`retry_delays`、`disable_after` 自己设；`127.0.0.1` 的接收端；拨时刻用测试进程的 `time.Now()`；轮询带时限，不 sleep 等结果）；`t9-boot`（`-v -run 'WebhookABacklog|WebhookSlowChains|WebhookBacklogFalling|WebhookChain|WebhookAStuckChain|WebhookAPoisonRow|WebhookFailingForTheWindow|WebhookARetryWaits|WebhookPingGoesFirst|WebhookAFastReceiver' ./internal/bootstrap`）；`t9-repeat`（同一命令 `-count=5`，全过；墙钟进台账）。
- [ ] **Step 2 变异**：`t9-mut-workspace-cap`、`-slow-cap`、`-fail-yields`、`-start-guard`、`-wake-lost`、`-reclaim-none`、`-token-ignored`、`-reclaim-same-token`、`-poison`、`-window-any`、`-count-exhausted`、`-by-count`、`-head-due`、`-relink-none`、`-ping-last`、`-ping-dup`、`-backlog`。
- [ ] **Step 3 落路与余量**：`t9-go-list`（顶层名）；`t9-webhook-json`（同 `t2-webhook-json` 的命令）；`L/t9-buckets.md`（新名字的桶与路，对 spec §2.11）；`t9-margin`（`python3 L/t12-margin.py L/t2-webhook-json.log L/t9-webhook-json.log`）：任一路过八成即停下报告主控。
- [ ] **Step 4**：`t9-lint-go`；提交 `test(M8/P2): 链的组合测试——一个工作区与几个工作区的慢链被认定之后另一个工作区的投递与系统事件在上界之内送到，快而部分失败的接收端照它的吞吐，链只一条且不留行，丢了的链由补链接上、旧令牌与被接管的令牌的任务都不发，坏行不卡链，繁忙时只在用尽重试时按经过的时间停用，等重试的投递不挡后面已到期的，ping 排在最前且合并，投递落后太久即停用`。

### 分支 CI 1（主控，T9 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p2d <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t9-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；e2e 的 608。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T10 写入基准之后、P2c 两个探针的重跑、文档、检查点 1 与分支 CI 2（主控）

**Files**（3 个）：
- Modify：`docs/v0/plane-diff.md`（二·按表加 `webhook_deliveries` 一行，四·行为 `:338` 的半句）；`SR` §1–§8；`D:520`

- [ ] **Step 1 写入基准之后**：照 spec §2.10 建临时 detached worktree（`git worktree add --detach <草稿区>/p2d-bench-base 40e675376a67966f876303b6b848e967f917fc56`，用完 `git worktree remove`），交替跑 `t10-bench-base-1`、`t10-bench-branch-1`、`t10-bench-base-2`、`t10-bench-branch-2`；照线判。
- [ ] **Step 2 P2c 的两个探针在 P2d 上**：`t10-probe-pool-wait`（PATCH 的 p50 / p95 与 P2c 的同一张表并列，p95 过 P2c 的 1.3 倍即停下查，re-107 m9）、`t10-probe-disable-60s`、`-10s`、`-2s`（拷 `A/probes/` 的两个探针、改读待投行与链、跑完删；时间线 `L/t10-probe-<节奏>/timeline.json`）。
- [ ] **Step 3 文档**：plane-diff、`D:520`、`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据，§6 新测试的落路与余量，§7 照 spec §5）；`t10-doc-links`、`t10-keywords`；提交 `docs(M8/P2): P2d 的阶段记录与差异清单；写入基准，P2c 的池的等待与自动停用两个探针在 P2d 上的数`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`bash L/cp1-quick.sh cp1`（四张收据）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，与分支 CI 1 比；以实测重算 spec §2.11 的余量，任一路过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”，另请它对着 `RV`、`RVD` 的源重核 R2、R3、R5、R12 所依的 River 行为与 Postgres 的行锁语义（测不全的靠审查）；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T10 Step 5）；`git merge --no-ff codex/m8-p2d`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2d-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P2d 一行与 `SR` §9 合并之后的几项由下一段（P3a）的 T1 回填。

**超限时的拆法**：现在 10 个 Task（T1 7、T2 0、T3 48、T4 9、T5 7、T6 13、T7 5、T8 37、T9 4、T10 3，都在 50 个的停线之内；T3 最近）。T3 若过 50，照它的两个提交拆成 T3a（配置拆文件与新键，不改 `disable_after` 的类型）与 T3b（按时间停用），Task 数到 11；T8 若一次做不完，拆成 T8a（订阅者、ping、限流器与 worker 的接线）与 T8b（删去旧路与 P2c 组合测试的改写、接线一级的变异重证），Task 数到 12。别的 Task 过 50 个文件或要拆，停下报告主控；拆到 16 以上照 spec §7 的“P2d-1 表、停用与链的存储（T1–T6）、P2d-2 排干、换上与验收（T7–T10）”由主控定。
