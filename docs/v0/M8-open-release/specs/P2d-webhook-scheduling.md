# M8 / P2d：Webhook 投递的调度

> 状态：起草（2026-12-07），经预检 [re-107](../../../reviews/re-107-M8P2d预检.md)（修正后可执行，严重 0、重要 8、次要 14、观察 10）照改（re-107 §6）；§7 的两问待负责人，本 spec 暂按推荐写（标〔Q1〕〔Q2〕）。基线 main `40e67537`（P2c 的合并，`40e675376a67966f876303b6b848e967f917fc56`，父 `d1db1682`、`28f4d190`，树与分支头 `28f4d190` 相同），main CI 47775870642 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §2 的 K5（`:36`）、§3.3（`:122-133`；链在 `:127`，按时间停用在 `:131`，已知限制在 `:132`）、§3.6（`:156`）、§3.7（`:183`）、§4.1–§4.3（`:222-240`）、§6.2（`:268-271`）、§8.8（`:360`）、§9（`:362-378`）、§12 的 P2d 一行（`:453`）、§14（`:520`）、§15 G（`:626`）；交来的是 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §7 第 6 条与 §9、P2c 的限定复审与主控的 Ruling（`A/progress.md` 末尾“限定复审”一行）。

缩写：`D` = M8 设计；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`WH` = `MOD/webhook`；`PF` = `server/internal/platform`；`MIG` = `server/migrations`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P2d-webhook-scheduling/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P2d-webhook-scheduling-review.md`（T1 建）；`SRc` = P2c 阶段记录；`A` = P2c 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2c-integration-20261207/payload/worktree/.superpowers/sdd/M8-P2c-webhook-delivery/`；`RV` = River v0.47.0 的源（`$(go env GOMODCACHE)/github.com/riverqueue/river@v0.47.0`）；`RVD` = 它的 Postgres 驱动（`…/riverdriver/riverpgxv5@v0.47.0`）。W = `jobs.webhook_workers`（默认 5），c = 按工作区的在途上限 `max(1, W − 1)`，M = `webhook.max_per_workspace`（默认 20）。〔Q1〕〔Q2〕标出随负责人的答复而变的部分（§7）。

## 1. 目标与边界

P2d 是 M8 的第六个实现段、P2 的第四段（`D:453`）。负责人 2026-12-07 取 P2c 整审重要 1 的 C（`D` §15 G）：把投递的调度重做成每个 Webhook 一条串行的链——忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用。投递的内容不变（外部目录、渲染端口与判定表、签名、出站、记录与它的读者、ping 与记录接口的契约），换的是“什么时候、由谁、按什么次序做一次尝试”和“什么时候停用”。

| 设计的条目（`D:453`） | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P2c 交来，必做）P2c 的收尾回填 | 限定复审的次要 1、2，观察 2、3、4；SRc §9 第 4–8 条；`D` §14 的 P2c 一行；P2c spec 与 plan 的抬头 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| 基线与探针 | River 的轮转与节奏、行锁栅栏两个探针；名单、订阅者、周期任务、矩阵、清理三项；写入基准之前两次 | §2.2 / T2 | 台账；检查点 0 |
| 按时间停用 | 配置拆文件；`disable_after` 改为时长；`00057` 加 `failing_since`；每次失败计一次、只在最后一次尝试判窗口；契约〔Q1〕 | §2.3 / T3 | 迁移、存储、用例与组合的格、变异 |
| 待投表与链的列 | `00058` 建 `webhook_deliveries`、给 `webhooks` 加 `chain_id`、`chain_beat_at`、`wake_at`；授权；删除守卫扩到两张表 | §2.4 / T4 | 迁移与守卫的格、变异 |
| 链的存储 | 插行、开链（发令牌）、报到、选头、结束与改期、行上的错、收尾的栅栏、补链与收回、ping 的合并 | §2.5 / T5 | 两条连接的确定性测试、`EXPLAIN ANALYZE` |
| 补链 | 周期任务 `webhook.relink`：开到点的链、收回租约过期的链；总开关关着时删待投的行 | §2.6 / T6 | 用例与周期任务的格；周期任务 8 行 |
| 排干的一步 | `WH/app/drain.go`：报到、在途位、一个时间片里一行接一行的尝试（三段照 P2c）、每一步必有进展、行上的错 | §2.7 / T7 | 用例单测与变异 |
| 换上链 | 订阅者插行与开链、ping 落成行、`webhook.drain` 的 worker、两层在途上限（按工作区、慢链）与接线；删去每个投递一个任务的路 | §2.8 / T8 | P2c 组合测试的改写；接线一级的变异重证 |
| 链的组合测试 | 积压与慢链合起来时的公平、链只一条且不断、令牌接上丢掉的任务、坏行不卡链、繁忙时按时间停用、等重试不挡、ping 插队与合并、落后太久〔Q2〕 | §2.9 / T9 | R5 的上界；变异 |
| 写入基准之后、P2c 两个探针在 P2d 上重跑、文档、检查点 1 | — | §2.10 / T10 | `SR` §4 |

交接行：0 行（附录 A 没有去处为 P2d 的行）；交来的是 SRc §7 第 6 条的已知限制（本段消掉其中四条：到期的积压拖住别的投递、系统事件被饿住、ping 不受约束、自动停用在繁忙时封不住）与 P2c 限定复审交的几处。

**P2d 之后 main 的样子**：每个映射得出外部事件、又有启用着且订阅了那一类的 Webhook 的写，在它的事务里仍是 P2c 那一次带索引的查询，River 的批量插入换成一次批量插入 `webhook_deliveries`（外键的检查对这些 Webhook 行取 `FOR KEY SHARE`），这个 Webhook 没有链时另多一条开链的 UPDATE 与一次 River 插入。`webhook` 队列里每个有链的 Webhook 一个 `webhook.drain`：每次被取到先报到，再取在途位，然后在 2 秒的时间片里一行接一行地做（复核的短事务、只读快照里的渲染、事务外的 POST、记录的短事务，照 P2c），片完或一次尝试失败、变慢即 `JobSnooze(0)` 轮转，没有到期的行即收尾；进程内是按工作区与“慢链”两层在途上限；`webhook.relink` 每 10 秒开到点的链、收回两分钟没报到的链；每次失败计一次、最后一次尝试失败时持续失败已过 24 小时〔Q1〕即停用；链的头一行一次没试过而它的事件早过 `disable_after` 即停用〔Q2〕；ping 是链的头一行，每个 Webhook 至多一个待投。`webhook.deliver`、`webhook.ping` 两个任务种类，`DeliverArgs`、`PingArgs`、snooze 的退避、按 Webhook 的进程内限流与优先级 4 都已删去。迁移 58 个；订阅者仍 15 个；`TestAllPeriodicJobsRun` 8 行；矩阵格数不变；默认 e2e 套件仍 608 条。

**P2d 不做**：页面与 store（P4）；README（P7b，本段给它的写进 §5）；重投、停用期间的补投、多进程（`D:437` 的清单）；CI 的预算、期限与作业结构（§7）；P2c 的渲染端口、判定表、签名、出站与记录的读法（只换调度，不动这些）。

## 2. 交付合同

### 2.1 P2c 的收尾回填与本段阶段记录的骨架（T1，可派实现代理）

原件：`A/review-limited.md`（可合并，严重 0、重要 0、次要 2、观察 4）、`A/progress.md` 末尾六行（限定复审的 Ruling、最终分支 CI、终检与更正、合并、main CI）、`A/fin-*-receipt.json` 与 `fin-test-shard*.log`、`A/ci-fin/`、`A/ci-main/`、归档的 `manifest.json`。数都以原件重核，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；与本 spec 或 `PR` 的“起草的核对”不符，以原件为准、写台账。

1. **限定复审次要 1**（只动文档，各半句，行数不变）：P2c spec `:202`（§2.15 的“文档”一条）后半改为指向 R12 与 SRc §7 第 6 条；`:300`（§5 给 P7b）的“加 re-106 I2 (e) 的一条：几个工作区合起来仍可占满投递的工位”改为“到期的积压拖住别的投递（R12、SRc §7 第 6 条；README 照 P2d 之后的样子写）”，扇出的半句留着；`docs/v0/plane-diff.md:338` 的“v0 的已知限制”改为“P2c 的已知限制，P2d 重做”。
2. **限定复审次要 2**（SRc 五处）：(a) `:96` 的“由主控回填”改为“见 §5 的 H5 一条”；(b) `:190` 的“约每 10.3 秒”改为“约每 10–12 秒”（60 秒一档到停用 260.1 ÷ 22 = 11.8），“一个也不结束”限定到每 2 秒一档（每 10 秒一档有一个 discarded）；(c) `:349` 加一句“整审次要 1 另记的三项（8 个变异的守卫测试在变异之后、提交之前改过而没有重跑，`t13-mut-credential` 分不出两种红，集成一级“没有签名地址”的断言没有在变异里红过）不补，照整审原文留存”；(d) “本记录所在的提交”写成 SHA：`:355` 是 `98ad2d59`、`:37` 与 `:362` 是 `28f4d190`，§1 的修复轮一行补第七个提交的“6 个文件 +35 −24”与全 SHA，§9 第 3 条带 F7 的四张收据（`fx-doc-links-f7`、`fx-keywords-f7`、`fx-diff-check-f7`、`fx-vet-f7`，都 exit 0、HEAD `98ad2d59`）；(e) `:147` 的 `BS/webhook_blackhole_test.go:26-35` 写成“（`6306f0a0` 之前）”。
3. **观察**：观察 2 → SRc §9 第 2 条照 §5 “H5 的修”一行的写法加半句（十张 GREEN 收据的 HEAD 在各自的提交之前，改动未提交时跑、之后原样提交）；观察 3 → SRc §7 第 9 条那句后加“给值的字段以空串为无”；观察 4 → `BS/app.go` 的 `wiring` 结构体里 `hooks` 与 `proj` 两个字段换位，照 `modules()` 的次序（`t1-fields`：`go build ./... && go vet ./internal/bootstrap`）；观察 1（③ 比两只钟）→ SRc §7 加一条“本机库的钟比进程快 1 秒以上时 ③ 会误红，先看这一点”（P2d 的 T8 删去 ③，本条随之只留记录）。
4. **SRc §9 第 4–8 条与状态行、§5 的两行**（起草时读的值，T1 重核）：第 4 条限定复审（`fable`，只读，范围 `c20122e3..28f4d190`，7 个提交、25 个文件；可合并，0/0/2/4；主控的 Ruling：本分支不再加提交，次要 1–2、观察 2–4 交 P2d 的 T1，观察 1 记 §7）；第 5 条终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `28f4d190` 全合（13 张收据 exit 0、`inputs_unchanged`；bootstrap 263.006 / 445.479 / 494.401 秒；`fin-build-e2e` 608 passed，4.8 分钟；台账先误写的 501.223 已更正）与最终分支 CI 47771573242 @ `28f4d190` attempt 1 全绿（server 652 / 601 / 595 秒，bootstrap 297.850 / 552.574 / 545.652；web 462 / 633；e2e 848 / 862；映像都是 20261129.29.1）；第 6 条合并 `40e67537`（`--no-ff`，父 `d1db1682`、`28f4d190`，推送后 `ls-remote` 核过）；第 7 条 main CI 47775870642 @ `40e67537` attempt 1 全绿（server 651 / 817 / 587 秒，bootstrap 289.159 / 753.953 / 528.083，第 1 路 62.8%，P2c 各次最高；web 677 / 352；e2e 1165 / 1191）；第 8 条归档 `.superpowers/sdd/M8-P2c-integration-20261207`（`archive.py verify`：6769 个文件，manifest 的 `head` 是 `28f4d190`、成员 8094）。§5 的作业表“本段最终分支 CI”“P2c 合入后的 main”两行照 `A/ci-fin/`、`A/ci-main/` 的 `summary.txt` 与 `jobs.json` 填（`L/ci-summary.py`）；“修复轮之后”一行填终检；状态行写已完成。
5. **完成的标记**：`D:519`（§14 的 P2c 一行）改“已完成”（合并 `40e67537`、main CI 47775870642、15 个 Task，链 SRc）；P2c spec 的状态行与 §4 的 A1–A15 勾上并各带出处，P2c plan 抬头写已完成（步骤不勾）；`D:520` 照进度改。都是行内改，`D` 仍 769 行。
6. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 表与守卫、4.2 按时间停用、4.3 链的存储与栅栏、4.4 补链与排干的一步、4.5 换上链、4.6 链的组合测试、4.7 写入基准与 P2c 两个探针的重跑、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P3–P8 与收尾、§8 文档、§9 审查与集成。
- **phase** 不改（`tools/keywords.json:2` 是 `M8/P2`，P2a–P2d 共用）；台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2d-webhook-scheduling/bin`）、`t1-default-list`（608）、`t1-pc-verify`（`archive.py verify` 6769）。

### 2.2 基线与探针（T2，只出台账；检查点 0 在其后）

- **River 的轮转与节奏**（探针 `L/probes/zz_probe_snooze_rotation_test.go`，拷进 `PF/jobs` 跑、跑完删；`t2-probe-rotation`）：一个队列 W 个 worker。① 次序：三种参数各排几个任务，worker 记下取到的次序、做完即 `JobSnooze(0)`——snooze(0) 的任务排到比它早到期的之后，三种轮转；新任务按 `scheduled_at` 排（`RV/internal/jobexecutor/job_executor.go:388-420`；`RVD/internal/dbsqlc/river_job.sql:200-216` 的 `JobGetAvailable`）。② 节奏（re-107 I1）：1、2、W、W+1 条 snooze(0) 的链，各记相邻两次被取的间隔（中位、p95）；再以一个做满 2 秒才 snooze(0) 的 worker 量一条链的“片 + 再取”的周期。停线（re-107 m14）：次序不符即停下报告主控；节奏不停，量到的数进 `L/t2-probes.md`，R3 的周期、吞吐与 §2.11 的时长照它重估（单链的间隔远大于约 1 秒的轮询时先报主控）。
- **行锁的栅栏**（探针 `L/probes/zz_probe_chain_fence_test.go`，拷进 `WH/adapter/postgres` 跑、跑完删；`t2-probe-fence`）：在一个临时的表上（不改入库的迁移）走两条连接，以 `pg_stat_activity` 的 `wait_event_type = 'Lock'` 判等（不靠计时）：(1) A 只插一行子行（外键的检查取父行的 `KEY SHARE`）、不提交，B 取父行 `FOR UPDATE` 等到 A 提交，之后 B 新的一条语句看得见 A 的行；`FOR NO KEY UPDATE` 不等（对照）；(2) B 先取 `FOR UPDATE`，A 的插入等 B 提交；(3) `UPDATE … WHERE id IN (SELECT … ORDER BY id FOR NO KEY UPDATE)` 等过锁之后重判条件，落空的行不更新；(4)（re-107 m1）A 持着 `KEY SHARE` 未提交时 C 对父行做一次非键更新并提交，之后 B 在新版本上取 `FOR UPDATE` 仍等 A；(5)（m1）A 的开链 UPDATE 等过 C 对父行别的列的更新之后，条件仍满足的行照更新并答出。任一项不成立：停下报告主控，R2 要换做法。
- **基线**（逐个，一套容器）：`t2-go-list`（bootstrap 顶层名，P2c 之后 845 = 217 + 292 + 336）；`t2-matrix`（3794 格与墙钟）；`t2-subscribers`（15）；`t2-periodic`（`-v -run '^TestAllPeriodicJobsRun$'`，7 行）；`t2-purge-guards`（P2a 的命令）；`t2-webhook-unit`（`go test -count=1 -v ./internal/modules/webhook/...` 的名单）、`t2-config`、`t2-jobs`（名单）；`t2-webhook-json`（`go test -p=1 -count=1 -json -run "Webhook|AllPeriodicJobsRun|KeysRequireExact" ./internal/bootstrap`，T8、T9 以它算各路的增量）。
- **写入基准之前**：`t2-bench-1`、`t2-bench-2`（`TestThePatchBenchmark`，`NERVE_MEASURE_SCALE=1`、`NERVE_SCALE_EVIDENCE=<L/t2-bench-n>`），(i) 安静、(ii) 连续两组的 p50 / p95 / 最大进 `L/t2-bench.md`。它的世界里没有 Webhook，量的是“这个工作区没有启用的 Webhook 时只一次索引探查”这条最常见的路；有 Webhook 的那条路由 T10 的池的等待探针量（§2.10，re-107 m9）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 608 passed。

### 2.3 按经过的时间停用（`D:131`、`:156`；T3，两个提交）

- **提交 1，配置拆文件**（纯搬移，R18）：`PF/config/config.go` 恰 400 行（SRc §7 第 1 条），先把 `WebhookConfig` 与它的 `validate`（`config.go:150-165`、`validate.go:128-174`）挪进新文件 `PF/config/webhook.go`，行为与测试不变（`t3-move`：`go test ./internal/platform/config/... ./configs/...` 名单与 `t2-config` 相同）。
- **提交 2**：
  - 迁移 **`MIG/sql/00057_webhook_webhooks_failing_since.sql`**（改表照 `00035_identity_users_avatar_asset.sql` 的先例）：`webhooks` 加 `failing_since timestamptz`（自第一次失败起，成功或重新启用即空；业务时钟）；Up 先把 `consecutive_failures > 0` 的行的 `failing_since` 置为 `now()`（发布前没有线上数据；`updated_at` 只记管理员的写，P2c R9），再加 CHECK `webhooks_failing_since_check`（`(consecutive_failures = 0) = (failing_since IS NULL)`）；Down 反过来。`server/sqlc.yaml` 的 webhook 一段加它，`make gen-go`。它与改计数的代码在同一个提交里：P2c 的 `RecordFailure` 只加计数、不写时刻，先加 CHECK 会让它违约。
  - 配置：`webhook.disable_after` 由次数改为时长（〔Q1〕默认 `24h`，test `1m`；校验 1s–720h）；新键 `webhook.relink_interval`（默认 `10s`，test `1s`；1s–1h）。`PF/config/config.go` 的 `LogValue`（`:318` 的 `disable_after` 与新键）、`config.yaml` 的中文说明（`max_per_workspace` 的说明加半句：它也定一个工作区满时别的工作区多等多久，R5）、`TestBuiltInProfiles` 的三个 profile、`TestValidateReportsEveryInvalidKey` 照改。`BS/app_test.go` 的 `testConfig`：`DisableAfter: time.Minute`、`RelinkInterval: time.Hour`（与别的周期任务一样，要快的世界自己设，re-106 I4）。
  - 领域：`Webhook.FailingSince *time.Time`；清零在 `WH/domain/webhook.go` 的两处内联——`Apply`（`:78-80`，PATCH 打开）与 `Regenerated`（`:91-93`，原因是 `secret_unavailable` 时）——各连同 `ConsecutiveFailures` 一起清它（re-107 m7 ①）；〔Q2〕`DisabledBacklog`。
  - 存储：`RecordFailure(ctx, id, at time.Time, after time.Duration, final bool)` 改为一条 UPDATE——`consecutive_failures + 1`、`failing_since = coalesce(failing_since, at)`；只在 `final`（这是那个投递的最后一次尝试，或被挡）且 `at − coalesce(failing_since, at) >= after` 且仍启用时，同一条语句里停用、原因 `failures`（R7，re-107 I5 取 (a)）；已停用的不改原因（P2c 的规则）；系统的写不碰 `updated_at`、`updated_by_id`（P2c R9，本段新的几列的写都照此）；`ClearFailures` 清两列、只在 `consecutive_failures <> 0` 时写；`HookForDelivery`、`ListWebhooks`、`FindWebhook`、`LockWebhook`、`InsertWebhook`、`UpdateWebhook`、`RegenerateWebhookSecret` 读写 `failing_since`；`Change`、`NewSecret` 加它。
  - P2c 的 worker（T8 换掉之前仍在用）：`deliver.go` 的 `count()` 改为每一次失败（非 2xx、超时、连不上、被挡）都计、ping 不计、成功清零，`final` 是“被挡或 `Number >= MaxAttempts`”；`DeliverDeps.DisableAfter` 是时长，计时取业务时钟（R13）。
  - e2e 只改说明（不改断言与条数）：`e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的头注释（`:16-18`，重试由补链在 1 秒之后开）与 `:249`（“failed nothing”改为“失败的那一次计过、成功清零”）；`:254` 的断言 `{ is_active: true, consecutive_failures: 0 }` 照成立。
  - 契约：`consecutive_failures` 的说明改为“连续失败的请求数，任一次成功清零”；`WebhookDisabledReason` 的 `failures` 改为“一个投递用尽重试时，自第一次失败起已过 `webhook.disable_after` 没有一次成功”；〔Q1〕`Webhook` 与 `WebhookWithSecret` 加只读、必有、可空的 `failing_since`（date-time，“自何时起没有成功过”）；〔Q2〕`WebhookDisabledReason` 加 `backlog`（“链的头一个投递一次没试过而它的事件已早过 `webhook.disable_after`”）；`pingWebhook` 的说明与 202 的说明加一句（re-107 m6）：一个测试投递还没发出时再点，回答它的 id、不另排，它的执行者是先点的那位。`make gen`（`api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go`、`schema.gen.ts`），`adapter/http/convert.go` 映射。
- **格**：迁移（`MIG/webhook_schema_test.go` 加这一列与 CHECK 的两个反例：有失败没有时刻、有时刻没有失败；既有的 `set("consecutive_failures=2147483647")` 一格（`:151`）同时种 `failing_since`，记“改已有测试”，re-107 m7 ④；`MIG/trigram_schema_test.go` 56 → 57）。存储（新文件 `WH/adapter/postgres/failures_test.go`，替换 `deliveries_test.go` 里按次数的那几格；`deliveries_test.go` 362 行）：第一次失败记 `failing_since`、不停用；窗口之外的一次非最后的失败只加一、不停用（稀疏，I5）；窗口之内的最后一次失败不停用；窗口之外的最后一次失败停用为 `failures`；被挡（`final`）同；已停用的原因不变；成功清两列、为零时不写（`xmin` 不变）；CHECK 在 PATCH 打开、换密钥之后照成立。用例（`deliver_test.go`）：中间的一次失败也计（`final` 假）、最后一次 `final` 真、ping 不计、被挡计一次并 `final`。领域：`Apply` 与 `Regenerated` 两处各一格。P2b 的 `update_webhook_test.go`、`regenerate_secret_test.go` 的期望加 `FailingSince`（记“改已有测试”）。组合：`BS/webhook_retry_test.go` 的 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`——`retryWorld` 留 `testConfig` 的 1 分钟，302、连不上两格照留、只改计数的期望（每次失败都计）；按时间停用的几步在这个测试里另起一个世界（`disable_after` 3 秒、`retry_delays` 五个 1 秒、`relink_interval` 1 秒）：一个答 500 的接收端，第一个用尽重试的投递的最后一次失败（距第一次失败 ≥ 3 秒）即停用、原因 `failures`、`failing_since` 是第一次失败那一行记录的 `created_at`；一次成功清零；PATCH 打开清零（名字不改；记“改已有测试”，re-107 I8 ④）。`BS/webhook_delivery_test.go` 的 `TestWebhookDeliveryLogsWhatTheReceiverAnswers`：`:170` 的种子（`UPDATE webhooks SET consecutive_failures = 2`）同时种 `failing_since`；`:192` 的末一句断言改为“答 999 的那个 Webhook 的失败数随尝试增加、不被清零，带 NUL 的 200 清零”（re-107 I8 ①）；`:283` 的 `DisableAfter` 改为时长。`BS/webhook_management_test.go:221`、`:269` 与 `BS/webhook_ping_test.go:38` 种 `consecutive_failures` 的 SQL 同时种 `failing_since`，清零的格加它为空。

### 2.4 待投表与链的列（`D:229-231`、`:238-240`；T4）

- **`MIG/sql/00058_webhook_webhook_deliveries.sql`**：`id uuid PRIMARY KEY`（投递 id，`X-Nerve-Delivery`）；`webhook_id uuid NOT NULL REFERENCES webhooks ON DELETE CASCADE`；`event_id uuid NOT NULL`、`event_type text NOT NULL`、`occurred_at timestamptz NOT NULL`（业务时钟）、`actor_id uuid`（不是外键：行活不过一次停用的时长，账户从不物理删除）；`resource_kind text`、`resource_id uuid`（ping 两者都空，别的两者都有，`resource_kind` 是五类之一，CHECK）；`changes jsonb NOT NULL`（ping 是 `[]`）；`ping boolean NOT NULL`；`attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0)`；`errors smallint NOT NULL DEFAULT 0 CHECK (errors >= 0)`（一步在这一行上出错的次数，R12）；`next_attempt_at timestamptz NOT NULL`（运行时钟）。索引 `webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx ON (webhook_id, ping DESC, next_attempt_at, id)`（选头；以 `webhook_id` 开头，也是这条连带外键的不带条件的索引），部分唯一 `webhook_deliveries_webhook_id_ping_key ON (webhook_id) WHERE ping`（R10）。没有 `workspace_id`、`deleted_at` 与审计列（`D:231`）。
- **同一个迁移给 `webhooks` 加链的三列**（链的状态与待投表同生同灭）：`chain_id uuid`（链的令牌，非空即有链，R2）、`chain_beat_at timestamptz`（链最后一次报到，运行时钟，R12）、`wake_at timestamptz`（没有链时最早一行的到期时刻，运行时钟）；CHECK `webhooks_chain_check`（`(chain_id IS NULL) = (chain_beat_at IS NULL)`）、`webhooks_wake_at_check`（`NOT (chain_id IS NOT NULL AND wake_at IS NOT NULL)`）；部分索引 `webhooks_wake_at_idx ON webhooks (wake_at) WHERE wake_at IS NOT NULL`、`webhooks_chain_id_idx ON webhooks (chain_id) WHERE chain_id IS NOT NULL`（补链；`chain_beat_at` 不进任何索引，只写它的报到可以是 HOT 更新）。〔Q2〕`webhooks_disabled_reason_check` 与 `webhooks_active_reason_check` 换成认四值（加 `backlog`）。名字照 `<表>_<列>_idx`、`_key`、`_check` 的惯例；Down 反过来。
- **授权**：`deploy/runtime-grants.sql` 加 `GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_deliveries TO nerve_runtime;`。`server/sqlc.yaml` 的 webhook 一段加这个迁移；`make gen-go` 之后 `WH/adapter/postgres/gen/models.go` 多 `WebhookDelivery` 与 `Webhook` 的三列（既有的查询都列明了列，不变）。
- **删除守卫**（R15）：`BS/workspace_deletion_catalog_test.go` 的 `keysTo` 把 P2c 的窄例外由一张表扩为恰好两张：`webhook_logs`、`webhook_deliveries` 各自只在端点恰是 `<表>.webhook_id → webhooks.id`（`ON DELETE CASCADE`）与 `webhooks.workspace_id → workspaces.id` 时从未盖章的表里去掉、不进盖章的键；`TestKeysRequireExactWebhookLogEndpoints` 的六格对两张表各跑一遍（名字不改，说明写两张表；记“改已有测试”）。别的未知路径照旧失败。
- **格**：新文件 `MIG/webhook_deliveries_schema_test.go`（名字、每个 CHECK 的反例、部分唯一的两个 ping、`ON DELETE CASCADE`）；`MIG/webhook_schema_test.go` 加三列与两个 CHECK 的反例（〔Q2〕`backlog` 收、别的拒）；`MIG/schema_test.go` 的名字表加 `webhookDeliveryNames`；`MIG/trigram_schema_test.go` 57 → 58、表名单加 `webhook_deliveries`、`Down` 的起点。自动覆盖、不改：`TestPurgeCatalogCoversTablesAndIncomingKeys`（表仍 38，`webhooks` 的入向多一条 `CASCADE`）、`MIG/purge_indexes_test.go`、`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestSQLCSchemaScope`、e2e 的 `catalog.ts`（`workspaceTables` 不收它）。

### 2.5 链的存储（`D:127`；T5）

全部在 `WH/adapter/postgres`，经 sqlc；新的查询放 `queries/chains.sql`；链的端口放新文件 `WH/app/chain_ports.go`（`ports.go` 已 311 行，re-107 m4）：`Chains` 与类型 `PendingDelivery`、`Chain{WebhookID, WorkspaceID, ChainID uuid.UUID}`、`HeadRow`，由 `postgresadapter.Store` 实现（编译期断言）。时刻都由调用方给（R13）。`ActiveHooks`（P2c 的）不改、不加锁：栅栏靠插行时外键的检查取的 `FOR KEY SHARE`（R2）。

- `InsertDeliveries(ctx, []app.PendingDelivery)`：一条 `unnest` 的批量插入，`ping` 假、`attempts`、`errors` 0、`next_attempt_at` 是调用方给的运行时刻。
- `StartChains(ctx, webhookIDs, now) ([]app.Chain, error)`：`UPDATE webhooks SET chain_id = gen_random_uuid(), chain_beat_at = $now, wake_at = NULL WHERE id IN (SELECT id FROM webhooks WHERE id = ANY($1) AND chain_id IS NULL ORDER BY id FOR NO KEY UPDATE) RETURNING id, workspace_id, chain_id`——按 id 的次序取行锁（R17），只答这次开了的；两个同时开同一条的，后一个等行锁、重判而答空（R2）。
- `Beat(ctx, webhookID, chainID, now) (ok, failing bool, err error)`：`UPDATE webhooks SET chain_beat_at = $now WHERE id = $1 AND chain_id = $2 RETURNING failing_since IS NOT NULL`；没有行即令牌不符（R12）。
- `EnqueuePing(ctx, d) (id uuid.UUID, err error)`：`INSERT … ping true … ON CONFLICT (webhook_id) WHERE ping DO NOTHING RETURNING id`，冲突则读已在的那一行的 id（R10）。
- `Head(ctx, webhookID, chainID, now) (HeadRow, HeadState, error)`（`HeadFound`、`HeadNone`、`HeadStale`）：先核令牌（不加锁的一次读，不符即 `HeadStale`）；再两支各带索引条件的探查（re-107 m3）：`WHERE webhook_id = $1 AND ping LIMIT 1`，没有再 `WHERE webhook_id = $1 AND NOT ping AND next_attempt_at <= $3 ORDER BY next_attempt_at, id LIMIT 1`（R4）。
- `Finish(ctx, id)`（删一行：投到、放弃、读不到、这一类关掉、解不出）；`Reschedule(ctx, id, at)`（`attempts + 1`、`next_attempt_at = at`）；`RecordStepError(ctx, id, at) (errors int, err error)`（`errors + 1`、`next_attempt_at = at`，答新的次数，R12）；`EndDeliveries(ctx, webhookID, withPing bool, batch int) (int, error)`（删这个 Webhook 至多 `batch` 行，`withPing` 假时留着 ping：Webhook 停用着仍要发 ping，R8）。
- `EndIfIdle(ctx, webhookID, chainID, now) (more, stale bool, err error)`——收尾，调用方给的事务里三步：① `SELECT … FROM webhooks WHERE id = $1 AND chain_id = $2 FOR UPDATE`（栅栏：等每个插了行、外键的检查锁着这一行而还没提交的写与持 `FOR UPDATE` 的 ping；令牌不符或行已物理清理即答 `stale`、什么也不写）；② 新的语句，同 `Head` 的两支探查：有 ping 或到期的答 `more`；③ 否则 `UPDATE webhooks SET chain_id = NULL, chain_beat_at = NULL, wake_at = (SELECT next_attempt_at FROM webhook_deliveries WHERE webhook_id = $1 AND NOT ping ORDER BY next_attempt_at, id LIMIT 1)`（re-107 m3 ②），答都假。
- `WakeChains(ctx, now, batch) ([]app.Chain, error)`（补链）：`UPDATE webhooks SET chain_id = gen_random_uuid(), chain_beat_at = $1, wake_at = NULL WHERE id IN (SELECT id FROM webhooks WHERE chain_id IS NULL AND wake_at <= $1 ORDER BY wake_at LIMIT $2 FOR NO KEY UPDATE SKIP LOCKED) RETURNING …`；`ReclaimChains(ctx, now, cutoff, batch)`：同一做法，条件是 `chain_id IS NOT NULL AND chain_beat_at < $cutoff`（租约过期，换新令牌，R12）。`EXPLAIN` 各走 `webhooks_wake_at_idx`、`webhooks_chain_id_idx`（后者扫的是有链的行，条数以有积压的 Webhook 数为界）。
- `DropDeliveries(ctx, batch) (int, error)`（总开关关着）：`WITH doomed AS MATERIALIZED (SELECT id FROM webhook_deliveries ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED) DELETE …`。
- 〔Q2〕`DisableForBacklog(ctx, webhookID)`：`UPDATE webhooks SET is_active = false, disabled_reason = 'backlog' WHERE id = $1 AND is_active`（带判定所依的事实：仍启用）。
- **格**（新文件 `chains_test.go` 与 `chain_fence_test.go`，后者装两条连接的几格；以 `pg_stat_activity` 的 `wait_event_type = 'Lock'` 判等，“不等”以 `SET LOCAL lock_timeout` 判）：
  - **栅栏**三向：写先（A 在事务里 `InsertDeliveries` 一行、不提交，B 的 `EndIfIdle` 等锁，A 提交之后 B 答 `more`、链仍在）；ping 先（A 以 `LockWebhook` 的 `FOR UPDATE`，同理）；收尾先（re-107 I6 (b)：B 在事务里做完 `EndIfIdle`、不提交，A 的 `InsertDeliveries` 等锁，B 提交之后 A 的 `StartChains` 答这个 Webhook、`chain_id` 非空）。另两格（re-107 m1）：A 持着 `KEY SHARE` 时 C 对这一行做一次 `ClearFailures` 并提交，B 的 `EndIfIdle` 仍等 A；A 的 `StartChains` 等过 C 对 `failing_since` 的更新之后照开链并答出。
  - **只开一次**：A、B 两个事务同时 `StartChains` 同一个 Webhook，恰一个答它；A 回滚则 B 答它。**写与写**（re-107 m2）：A 开了链、未提交，B 的 `StartChains` 在 `pg_stat_activity` 里等，A 提交之后 B 答空、照常提交。
  - **锁序**：`StartChains` 的 `EXPLAIN (FORMAT JSON)`：`LockRows` 之下是按 `id` 升序的 `Sort` 或 `webhooks_pkey` 的正向扫描。
  - **令牌**：`Beat`、`Head`、`EndIfIdle` 见不符的令牌即答不符、什么也不写；`ReclaimChains` 只取租约过期的、换新令牌，旧令牌随之不符；`WakeChains` 只取 `wake_at` 已到、没有链的；两者都跳过另一条连接锁着的。
  - **选头与收尾**：选头的次序（ping、到期时刻、id，未到期的不选）；只有未来的行时 `EndIfIdle` 结束并记最早的时刻、没有行时 `wake_at` 空；`EXPLAIN ANALYZE` 在一个有 1000 行未来的行、没有 ping 的 Webhook 上：`Head` 与 `EndIfIdle` 第 ③ 步各走选头的索引、索引条件里有 `next_attempt_at`、`Rows Removed by Filter` 为 0（re-107 m3）。
  - `Reschedule`、`RecordStepError` 的次数、`Finish`、`EndDeliveries` 留 ping、`EnqueuePing` 合并、`DropDeliveries` 一批至多 `batch`；〔Q2〕`DisableForBacklog` 只对启用着的生效。

### 2.6 补链（`D:127`、`:125`；T6）

- `WH/app/relink.go` 的 `Relink.Execute(ctx)`：一个事务里 `ReclaimChains(运行时刻, 运行时刻 − 租约, 1000)`；总开关开着另 `WakeChains(运行时刻, 1000)`；为答到的每条链排一个 `webhook.drain`（`Drains.Enqueue`，同一事务；多于 1000 条的下一次再开）。总开关关着：之后在池上反复 `DropDeliveries(1000)`，到删光或用完 10 秒（R11）。都不读资源、不发、不写记录。租约是 `RelinkDeps.Lease`，模块给常量 2 分钟（R12）。
- `WH/app/chain_ports.go` 加 `Drains`（`Enqueue(ctx, []Chain) error`）。
- `WH/adapter/river/drain_args.go`：`DrainArgs{WebhookID, WorkspaceID, ChainID}`（`Kind() = "webhook.drain"`，`InsertOpts` 的队列 `webhook`，`MaxAttempts` 用 River 的默认 25，R12）与 `Drains`（以 `Inserter.InsertManyTx` 在调用方的事务里一次插入）；`WH/adapter/river/relink.go`：`RelinkArgs`（`Kind() = "webhook.relink"`）、`RelinkJob(uc, interval)`（照 `planning/adapter/river/freeze_cycles.go:48`：`periodic` 队列、`RunOnStart`、周期 ID 即类型）与它的 worker（`Timeout` 30 秒）。`webhook.drain` 的 worker 与 `EnqueuedKinds` 的登记在 T8（R16 的过渡：T6 到 T8 之间 P2c 的路上没有一个 Webhook 有链或 `wake_at`，补链什么也不排）。
- `WH/module.go`：`Deps.RelinkInterval`；`Jobs()` 加补链的周期任务。`BS/app_modules.go` 给它。
- **启动任务的名单**（`webhook.relink` 是第 8 个随启动跑一次的周期任务，re-106 I4 的先例）：`BS/all_periodic_jobs_test.go` 7 → 8 行（加 `relink` 一列与 `relink repeats` 一行，SQL 的种类名单加它）；`BS/issue_draft_publish_test.go` 的 `publishSnapshot` 与 `BS/issue_world_test.go` 的 `waitForStartupRuns` 各加它；`BS/runtime_role_test.go:277` 的等待加它（记“改已有测试”）。别处没有周期任务的名单（`git grep -n "expire_logs" -- server/internal/bootstrap`：上面四个文件、`app_test.go` 的间隔与 `expire_logs.go` 自己）。
- **格**：用例单测（假的端口）：开着时收回与开链都只为答到的排任务、一个事务；关着时收回照做、删行、不开到点的链；没有到点与过期的什么也不做；租约以 `Lease` 算截止。适配器的格：参数（三个 id）、队列、`MaxAttempts` 不设、周期任务的定义（队列、`RunOnStart`、间隔取配置）。

### 2.7 排干的一步（`D:127`、`:128-133`；T7，用例，先不接线）

`WH/app/drain.go` 的 `Drain.Work(ctx, webhookID, workspaceID, chainID) (DrainOutcome, error)`，四种答法：`DrainMore`（worker `JobSnooze(0)`）、`DrainLaterWorkspace`（按工作区的上限满：snooze 1 秒）、`DrainLaterSlow`（慢链的上限满：snooze 30 秒）、`DrainDone`（链已收尾或令牌不符：worker 完成）。名字与 P2c `deliver.go` 的 `Outcome`、`Later`、`target`、`sending`、`ended` 不重（T7 到 T8 两份并存，re-107 m4）；三段的照搬放 `WH/app/drain_attempt.go`（`drain.go` 不过约 400 行）。一次 `Work`：

1. **报到**：`Beat(webhook, chain, 运行时刻)`；令牌不符即 `DrainDone`（什么也不读、不发）。
2. **总开关关着**：`EndDeliveries(webhook, true, 1000)`；删了满一批答 `DrainMore`，否则 `EndIfIdle` 收尾（R11）。
3. **在途位**：`Slots.Take(workspace, webhook, failing)`（端口 `WorkspaceSlots`，T8 的 `Limiter` 实现它，R5）：按工作区的上限满答 `DrainLaterWorkspace`，慢链的上限满答 `DrainLaterSlow`，都什么也不读；取到即 `defer` 放还（出错、超时、panic 都放，re-106 m4），放还时报这一片最后一次尝试慢不慢。
4. **时间片**：从取到位起至多 `Slice`（模块给常量 2 秒，R3），一行接一行，每一行：
   a. 事务①（webhook 的 `Tx`，READ COMMITTED）：`HookForDelivery`；行已物理清理答 `DrainDone`。`Head(webhook, chain, 运行时刻)`：`HeadStale` 答 `DrainDone`；`HeadNone` 在同一事务里 `EndIfIdle`，`more` 即回到 a，否则答 `DrainDone`。Webhook 已删：`EndDeliveries(…, true, …)`；停用着而头一行不是 ping：`EndDeliveries(…, false, …)`（R8）；这一类关掉（不是 ping）：`Finish` 这一行；三者都不发、不记，回到 a（每次删至多 1000 行）。**每一步必有进展**（re-107 I2）：所有者不再是管理员、解不开密钥时照 P2c 停用（带判定所依的事实，re-106 m5），随即——头一行是 ping 即 `Finish` 它（不发、不记，照 P2c 的结束），否则（Webhook 此刻停用着）同一事务里 `EndDeliveries(…, false, …)`；只有停用没写成（事实变了、仍启用）才回到 a 重读。〔Q2〕头一行不是 ping、`attempts = 0`、它的 `occurred_at` 距业务时刻已过 `disable_after`、Webhook 仍启用：`DisableForBacklog` 并 `EndDeliveries(…, false, …)`，回到 a（这一检查在“停用着”的分支之后，不对 ping 生效）。头一行解不出（外部类型不在目录、`changes` 的形状不对）：`Finish` 并记一行 ERROR 日志（Webhook、投递 id、错误），回到 a。提交。
   b. 渲染（webhook 的 `ReadTx`，事务①提交之后；ping 不渲染）：读不到即 `Finish`、不写记录，回到 a；已删照 P2c 组 `data`。
   c. 事务之外：签名、经 Webhook 的出站实例 POST（照 P2c，`X-Nerve-Delivery` 是这一行的 id，重试不变）；记下这次尝试用了多久。
   d. 事务③：`InsertLog`（所有者是事务①读到、渲染所用的那一位，第几次是 `attempts + 1`，照 P2c 规整接收端的列）；成功：`Finish`、`ClearFailures`（ping 不清）；失败：ping、被挡或这是第 `MaxAttempts(配置的间隔)` 次即 `Finish`（放弃），否则 `Reschedule(运行时刻 + RetryDelay)`；不是 ping 即 `RecordFailure(业务时刻, disable_after, final)`，`final` 是被挡或最后一次（R7）。
   e. 这次尝试失败或用了 `SlowAttempt`（模块给常量 1 秒）以上：答 `DrainMore`（让出，下一次以慢链的身份取位）；片用完：答 `DrainMore`；否则回到 a。
5. **行上的错**（R12，re-107 I3）：a–d 里取到头一行之后出的错（库不可用之外的，也包括它），在错误的路上另开一个短事务 `RecordStepError(row, 运行时刻 + min(2^errors, 60) 秒)`；新的次数到 5 即 `Finish` 这一行并记一行 ERROR 日志；不写投递记录、不动 `failing_since`；这一事务成了答 `DrainMore`（链接着走），它自己也失败（库不可用）才把原来的错还给 River。取到头一行之前的错照样还给 River。

`DrainDeps`：`Store`（`DrainStore`：P2c 的 `DeliveryStore` 与 T5 的 `Chains`，放 `chain_ports.go`）、`Authorizer`、`Sealer`、`Renderer`、`Poster`、`Slots`、`Tx`、`ReadTx`、`Clock`（业务）、`RuntimeNow`、`NewID`、`Enabled`、`RetryDelays`、`DisableAfter`、`Version`、`Slice`、`SlowAttempt`、`Logger`。P2c 的三段（`recheck`、`render`、`send`、`record` 的规整与所有者）照搬到 `drain_attempt.go`，`deliver.go` 在 T8 删（R16）。

- **格**（`drain_test.go`，新的假件放 `drain_fakes_test.go`）：每种答法；每种结束的行（开关、令牌不符、在途位两种、无头、已删、停用而非 ping、停用而是 ping、类关掉、降级、解不开、读不到、解不出、〔Q2〕落后）各不发请求、不写记录；**ping ×（降级、解不开、停用着且降级）**各在有限步内到 `DrainDone`（re-107 I2）；**性质**：假件上反复调 `Work`，“行数不减、令牌与链都没变”的连续调用至多 2 次；调用序列：报到、事务①、提交、`ReadTx` 里渲染、事务外 `Post`、事务③，收尾的 `EndIfIdle` 在事务里；一个片里连做几行、片用完答 `DrainMore`；一次失败或慢的尝试之后答 `DrainMore` 并报慢；2xx 结束这一行并清零；500 改期、计一次、`final` 假；第 `MaxAttempts` 次失败结束、`final` 真；被挡结束、`final` 真；ping 不计不清、停用着照发；`Post` 期间换了所有者，记录仍归渲染时的那位（re-106 I1）；渲染端口恒报错的一行在 5 次 `Work` 之后被结束、它后面的一行送到（re-107 I3）；`RecordStepError` 也失败时错还给调用者；`Poster`、`Renderer` panic 之后在途位放还。

### 2.8 换上链（`D:124-127`、`:183`；T8）

- **订阅者**（`WH/app/enqueue_deliveries.go` 重写）：`NewEnqueueDeliveries(hooks ActiveHooks, chains Chains, drains Drains, enabled bool, newID func() uuid.UUID, runtimeNow func() time.Time)`，名、类型与 `HandleAll` 不变。开关关着什么也不做；映射与合并照 P2c；每个工作区一次 `ActiveHooks`（不加锁）；对每个外部事件、每个订阅了那一类的 Webhook 一行（投递 id 新取 UUIDv7、`next_attempt_at` 是运行时刻）；**先**一次 `InsertDeliveries`，**再**对这些行涉及的 Webhook 一次 `StartChains`，为答到的链一次 `Drains.Enqueue`，三者同一个 ctx（次序是承重的，re-107 I6）。优先级不再分（R6）。
- **ping**（`WH/app/ping.go`）：判定与锁照 P2c（工作区 `FOR SHARE`、Webhook `FOR UPDATE`）；锁下**先** `EnqueuePing`，**再** `StartChains` 与 `Drains.Enqueue`；答这个投递 id（合并时是已在的那一个，R10）。
- **worker**（`WH/adapter/river/drain_worker.go`）：`Work` 调 `Drain.Work`，`DrainMore` → `river.JobSnooze(0)`，`DrainLaterWorkspace` → `river.JobSnooze(1 秒 × (1 + 0.2 × 抖动))`，`DrainLaterSlow` → `river.JobSnooze(30 秒 × (1 + 0.2 × 抖动))`，`DrainDone` → `nil`，出错 → 原样返回；`NextRetry` 是 min(2^(attempt−1) 秒, 10 秒)（不 panic，越界取封顶；`attempt` 是这个任务累计的出错数，re-107 m10 ③）；`Timeout` 30 秒。`webhook.Jobs()` 是排干的 worker 与补链的周期任务，`EnqueuedKinds()` 只有 `webhook.drain`。
- **限流器**（`WH/app/limiter.go`，实现 `WorkspaceSlots`，R5）：`Take(workspaceID, webhookID, failing bool) (release func(slow bool), refusal)`；慢 = `failing` 或这个 Webhook 在本进程里的上一次尝试慢（标记由 `release` 写，一次快的成功清掉）；按工作区至多 c 个；慢的全实例至多 `max(1, W − 1)`、每个工作区至多 `max(1, c − 1)`。
- **删去**（R16，读者以 `git grep -n` 前后各记一次）：`WH/app/deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`；`WH/adapter/river/args.go`、`enqueue.go`、`enqueue_test.go`、`deliver_worker.go`、`deliver_worker_test.go`、`ping_worker.go`、`ping_worker_test.go`；`domain.SnoozeDelay` 与它的格；`nervePriority`；`webhook.Enqueueing.MaxAttempts` 与 `webhook.MaxAttempts`；`app.Deliveries`、`app.Pings`、`app.Delivery`、`app.Attempt`（re-107 m5 ②）；`Inserter.InsertTx`（webhook 的接口里没了用者；bootstrap 的 `jobInserter` 照旧给别的模块）。`WH/module.go` 的 `Deps.Inserter` 与 `Deps.WorkspaceInFlight` 的说明改写。
- **接线**：`WH/module.go`（`Deps`、`New`、`Jobs`、`EnqueuedKinds`；`Slice` 2 秒、`SlowAttempt` 1 秒、`Lease` 2 分钟是模块的常量）；`WH/module_events.go`（`Enqueueing{Enabled bool; RuntimeNow func() time.Time}`，去掉 `MaxAttempts`；`Subscribers` 的签名不变，以 `Drains(inserter)` 组订阅者）；`BS/app_modules.go`、`BS/app_ports.go`（`Enqueueing` 给开关与 `time.Now`）。`BS/event_subscribers_test.go`（`webhook.Enqueueing{}`）与 `BS/issue_project_deletion_jobs_test.go`（`testEnqueueing(t)`）照编译、不改。
- **P2c 组合测试的改写**（只改依赖 River 任务的那部分，所守的性质不变；每个记“改已有测试”）：
  - `BS/webhook_enqueue_test.go`：`TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction` 改为 `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction`（接收端扣住第一个请求，第二个写的那一行在表里可读：各列照 §2.4、这条链恰一个带当前令牌的 `webhook.drain`；被拒的发布连同行与开链一同回滚；自动归档的行 `actor_id` 为空，不再有优先级）；`TestWebhookEnqueueNothingWithTheSwitchOff` 改读 `webhook_deliveries`；`testEnqueueing` 去掉 `MaxAttempts`。
  - `BS/webhook_blackhole_test.go`：留 ①（一个黑洞只占一个 worker、请求期间不持连接；世界的 `relink_interval` 1 秒），删去 ②③（它们守的是 P2c 的工作区位与退避，P2d 由 T9 的格接过）；`issueUpdate`、`enqueueDirectly`（`:110-134`，参数是 River 的 `DeliverArgs`）换成 `seedPending`（以 SQL 插一行待投、`StartChains`、排一个 `webhook.drain`；T9 复用，re-107 I8 ②）。
  - `BS/webhook_ping_test.go`、`BS/webhook_outbound_wiring_test.go`（被挡：一行记录、这一行结束、没有请求到达、计一次；总开关关着：`:74` 以 `seedPending` 种的行不读、不发、不写即删去）、`BS/permission_matrix_webhook_test.go` 的 ping 一格的 `check`（答的投递 id 在 `webhook_deliveries` 或 `webhook_logs` 里；所有者不变；净 0 行，文件恰 400 行）。
  - `BS/webhook_delivery_test.go`：`awaitCompleted` 改为等“这个 Webhook 没有待投行、没有链”（不要求有记录：写已返回，行与链在它的事务里已落库，re-107 I8 ③，所以 `BS/webhook_owner_test.go` 的“没有请求、没有记录”照过、不改）；`TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck` 直接构造的 `webhookapp.NewDeliver` 与 `NewLimiter`（`:280-283`）改为 `NewDrain`，先以 `seedPending` 种行；`TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（`:345`）以 `seedPending` 种；`TestWebhookDeliveryLogsWhatTheReceiverAnswers` 的世界把 `relink_interval` 设为 1 秒（`:175` 等第二次尝试）。
  - `BS/webhook_retry_test.go` 的 `hookJobs`、`awaitJobs`、`usedUp`（改读待投行与记录）与 `retryWorld`（`relink_interval` 1 秒）；`BS/webhook_cascades_test.go`、`BS/webhook_visibility_test.go` 里读 `river_job` 参数的几处改读记录与待投行。只调 `awaitCompleted` 的组合测试（`external_types`、`owner`、`deliveries_owner`、`payload_leaks`）不改。
- **接线一级的变异重证**（re-107 I7）：P2c 的五条在新代码上各再跑一次，红处写进台账：`t8-mut-render-readtx-wiring`（`BS/app_modules.go` 的 `ReadTx: w.readTx` 换成 `w.tx`）与 `t8-mut-render-readtx-module`（`WH/module.go` 给 `DrainDeps` 的 `ReadTx` 换成 `Tx`）→ `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`；`t8-mut-poster-instance`（`Poster` 换成链接预览的出站实例）→ `TestWebhookDeliveriesGoThroughTheWebhookInstance`；`t8-mut-delivery-id`（请求头的投递 id 每次新取）→ `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`；`t8-mut-rollback`（`InsertDeliveries` 走池而不是调用方的事务）→ `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction` 的回滚一段与 `TestWebhookDeliveryOfEachExternalTypeOnce`。
- **锁的扫查**（re-107 m2）：T8 在台账里列出 13 个 `Handle` 订阅者各写哪些行，说明“持着 Webhook 行的多次发布的事务，在后面的订阅者里要取另一个写持着的行，而那个写正等这个 Webhook 行”这条边为什么不成环；找到环即停下报告主控。
- **守卫**：`TestTheAppsEventSubscribers` 的第 15 行不变（名、`all`、30 种）；目录守卫照过。

### 2.9 链的组合测试（`D:127`、`:131`、`:183`；T9）

`httptest` 的接收端起在 `127.0.0.1`；不 sleep 等结果（轮询带时限）；等满 `postLimit` 的黑洞在断言之后由接收端关掉连接（re-106 m10）；积压的行以 T8 的 `seedPending` 或 SQL 直接插，拨时刻一律以测试进程的 `time.Now()` 作参数（不用库的 `now()`，re-107 m13 ①）。

- **`BS/webhook_backlog_test.go`**：
  - `TestWebhookABacklogDelaysOnlyItsOwnWebhook`——acme 的 5 个 Webhook（test 的 M）各指一个黑洞、各积 200 行到期的；第一轮（这些链还不是慢链）等 4 个黑洞在途（按工作区的上限 c = 4）；beta 一个答 200 的 Webhook：beta 的一次写与一次自动归档（nerve 自己的写）各在 3 秒之内送到；River 里 acme 的 `webhook.drain` 恰 5 个。它量的是“一个工作区占满时”那一档（test 的 M = 5 下约 0.1 秒加一个轮询），3 秒的线守的是按工作区的上限还在（re-107 m11）。
  - `TestWebhookSlowChainsAcrossWorkspacesLeaveAWorker`（re-107 I4，主控定 B）——两个工作区各 3 个黑洞、各积 50 行，以 SQL 把这 6 个 Webhook 种成正在失败（`consecutive_failures`、`failing_since`），它们一开始就是慢链：在途的慢链至多 4 个（W − 1）、每个工作区至多 3 个；第三个工作区 beta 的一次写在 3 秒之内送到（没有慢链的全局上限时两个工作区各 3 个占满 5 个工位）。
  - 〔Q2〕`TestWebhookBacklogFallingBehindTurnsItOff`——世界的 `disable_after` 1 分钟，以 SQL 种一行 `occurred_at` 是业务时刻减 2 分钟、`attempts = 0` 的头一行与几行别的：停用为 `backlog`、待投的行全部结束、没有请求。
- **`BS/webhook_chain_test.go`**：
  - `TestWebhookChainIsOneDrainPerWebhook`——接收端扣住第一个请求，20 个并发的写打同一个 Webhook、都提交之后：River 里这个 Webhook 的 `webhook.drain` 恰 1 个（任何状态）、`chain_id` 没有变过（确定性的一段：链活着时写不开链）；放开之后接收端每次 200 毫秒，每 20 毫秒采样，未结束的 `webhook.drain` 至多 1 个（连读两次都是 2 才算违例，交接的一瞬不算，re-107 m10 ②），同一个投递 id 没有发两次；静下来之后没有待投行、没有链、每个写恰一行记录。
  - `TestWebhookChainLeavesNoRowBehind`——接收端对每个投递 id 的第一次答 500、之后答 200（`retry_delays` 一个 1 秒、`relink_interval` 1 秒，于是链常在只剩等重试的行时收尾）；写成阵，全程采样“有待投行的 Webhook 要么有链、要么 `wake_at` 不晚于最早一行”，最后一阵之后全部送到（每个投递恰两行记录）。它是接线一级的采样观察（收尾的时刻由 River 的轮询定，种子定不住，re-107 m13 ③）；确定性的守卫是 T5 的栅栏三向与 T8 的订阅者次序。
  - `TestWebhookAStuckChainIsReclaimed`（主控定 Q4）——以 SQL 种一行待投与一条没有任务的链（`chain_id` 是令牌 A、`chain_beat_at` 是测试进程的现在：任务丢了）；① 以另一个令牌 B 手工排一个 `webhook.drain`（旧任务）：等它在 `river_job` 里完成，接收端没有收到请求、那一行还在、`chain_id` 仍是 A；② 以 SQL 把 `chain_beat_at` 拨到测试进程的现在减 3 分钟：补链（1 秒）换新令牌重开，那一行送到、接收端恰收到一次，链随后收尾。
  - `TestWebhookAPoisonRowLetsTheChainMoveOn`（re-107 I3）——以 SQL 在一行好的之前插一行外部类型不在目录的：好的那一行送到，而那时坏行已被结束（不在表里、没有记录、记一行 ERROR；不是改期之后再试）。
- **`BS/webhook_disable_test.go`**：`TestWebhookFailingForTheWindowTurnsItOffWhileBusy`——`disable_after` 3 秒、`retry_delays` 五个 1 秒、`relink_interval` 1 秒，接收端每次答 500，每 200 毫秒一次写：停用发生在“距第一次失败 ≥ 3 秒的第一个最后一次尝试”上——读记录的次序判（停用之后再没有请求；停用前最后一行记录是某个投递的第 6 次、它的 `created_at` 距 `failing_since` ≥ 3 秒；`failing_since` 是第一行记录的 `created_at`），不比墙钟的上限（re-107 m13 ②）；停用之后待投的行全部结束；PATCH 打开清零 `failing_since`。
- **`BS/webhook_due_test.go`**：`TestWebhookARetryWaitsWithoutHoldingTheDueOnes`——`retry_delays` 一个 1 小时：第一行答 500 之后改期到一小时后，第二个写的行即刻送到；链已收尾（`wake_at` 是一小时后）；以测试进程的时刻把第一行的 `next_attempt_at` 与这个 Webhook 的 `wake_at` 拨到现在，补链（1 秒）开链、它送到（第 2 次）。`TestWebhookPingGoesFirstAndOnce`——接收端每次 300 毫秒，积 20 行；ping 在至多 2 个请求之内到达；第一个 ping 还待投时再 ping 一次：答同一个投递 id、只一个 ping 请求。
- 落路与余量：`t9-go-list`、`t9-webhook-json`（同 T2 的 `t2-webhook-json`）、`L/t9-buckets.md`，当场以 `python3 L/t12-margin.py L/t2-webhook-json.log L/t9-webhook-json.log` 重算三路，过八成即停下报告。

### 2.10 写入基准之后、P2c 两个探针的重跑、文档与检查点 1（T10，主控）

- **写入基准之后**：照 P2c T15 的做法，在基线 `40e67537` 的临时 detached worktree 与分支交替各跑两次（`t10-bench-base-1`、`-branch-1`、`-base-2`、`-branch-2`）；分支的 (i) 或 (ii) 的 p95 在两对里都高过同一对基线的 1.3 倍即停下查、报告。它量的是没有 Webhook 的写（§2.2）。
- **P2c 的两个探针在 P2d 上重跑**（拷 `A/probes/zz_probe_pool_wait_test.go`、`zz_probe_auto_disable_test.go`，把读 `river_job` 的几处改为读待投行与链，场景不动，跑完删）：池的等待（6 个黑洞、60 个 PATCH 之后另一个工作区的投递要多久；P2c 是 26.28 秒）——它的 PATCH 有启用着的 Webhook，PATCH 的 p50 / p95 与 P2c 的同一张表并列，**p95 过 P2c 的 1.3 倍即停下查**（有 Webhook 的那条写的路，re-107 m9）；自动停用（test 配置、`disable_after` 改为 30 秒，每 60、10、2 秒一次写；P2c 是 260.1 秒停用与两档 660 秒内不停用）只记录。进 `SR` §4.7，交负责人知情。
- **文档**：`docs/v0/plane-diff.md` 二·按表加 `webhook_deliveries` 一行，四·行为的“Webhook 的投递与负载（M8/P2c）”一行（`:338`）改写调度、停用与 ping 的半句；`D:520` 照进度改；`SR` §1–§8（§7 照本 spec §5）。
- **检查点 1 与分支 CI 2**：照 §2.11。

### 2.11 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；`L/pages.txt` 为空（页面不变，e2e 不加条数）；快核 `L/cp1-quick.sh`（基线 `40e67537`）：`<p>-default-list` 608；`<p>-e2e-scope`（`e2e/` 恰改 `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 一个、只许注释行，T3 的两处说明）；`<p>-web-scope`（恰 `web/packages/api-client/src/schema.gen.ts` 一个：T3 契约的说明与〔Q1〕〔Q2〕的字段与枚举）；`<p>-ci-scope`（`.github`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不变）。
- **检查点与 CI**：0（T2 之后）；本机三路（T8 之后，主控，当场以 `t8-webhook-json` 跑一次 `L/t12-margin.py`，re-107 m8）；分支 CI 1（T9 之后）；1（T10）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；`failing_since`、`occurred_at` 与停用的判定相对业务时钟，`next_attempt_at`、`wake_at`、`chain_beat_at` 相对运行时钟、以注入的 1 秒间隔与以测试进程的时刻拨“现在”来测。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（组合测试只用 `127.0.0.1`）；别的红先查根因。
- **CI 的余量**（照 P1b 阶段记录的算法：样本 × 1.27–1.30、增量 × 1.30；另以 P2c 最高的样本为底，增量乘“最慢的 CI ÷ 本机”，re-107 m8 ③）。P2c 的四次 CI（分支 CI 1、2，最终分支 CI，main CI，都在映像 20261129.29.1）里 bootstrap 最快的是 289.159 / 552.574 / 520.902 秒，最慢的是 312.320 / 753.953 / 601.799 秒（main CI 的第 1 路 = 20 分钟的 62.8%，作业 817 秒 = 25 分钟的 54.5%）；本机是 P2c 终检的 263.006 / 445.479 / 494.401 秒，所以三路的放大系数是 1.30 / 1.692 / 1.30。本段对各路的增量（起草的估计，链的节奏照 R3 的时间片算，桶以 `printf %s <名> | cksum` 算过，`cuts=(0 24 60 100)`）：
  - 第 0 路：`TestWebhookChainLeavesNoRowBehind`（桶 20，约 7 秒，含每个投递一次 1 秒的重试）、`TestWebhookSlowChainsAcrossWorkspacesLeaveAWorker`（8，约 5 秒），T8 改写的几个对同一个 Webhook 连投几次的测试约 +15 秒，约 +27 秒；另加 webhook 模块新的包测试约 40 秒（只在第 0 路的作业）。
  - 第 1 路：`TestWebhookABacklogDelaysOnlyItsOwnWebhook`（32，约 6 秒）、`TestWebhookARetryWaitsWithoutHoldingTheDueOnes`（42，约 4 秒）、`TestWebhookAStuckChainIsReclaimed`（35，约 4 秒），`TestAllPeriodicJobsRun` 多一行（51，约 +2.5 秒），`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（33）改写约 +3 秒，删去 `…OneJobPerDelivery…`（25，−0.3 秒），约 +19 秒，另留 +10 秒给 T8 的改写，约 +29 秒。
  - 第 2 路：`…OneRowPerDelivery…`（98，0.5 秒）、`TestWebhookChainIsOneDrainPerWebhook`（76，约 6 秒）、`TestWebhookFailingForTheWindowTurnsItOffWhileBusy`（88，约 8 秒）、`TestWebhookPingGoesFirstAndOnce`（81，约 3 秒）、`TestWebhookAPoisonRowLetsTheChainMoveOn`（75，约 2 秒）、〔Q2〕`TestWebhookBacklogFallingBehindTurnsItOff`（61，约 3 秒），`TestWebhookDeliveryLogsWhatTheReceiverAnswers`（66）约 +1 秒，删去 ②（89，−0.6 秒）、③（76，−10.4 秒），约 +12.5 秒。
  - **第 1 路**：最快 552.574 × 1.27–1.30 加 29 × 1.30 → 约 739–756 秒（61.6–63.0%）；以最高的样本 753.953 秒为底、增量乘 1.692 → 约 803 秒（66.9%）；作业 817 + 29 × 1.692 → 约 866 秒（57.7%）。**第 0 路**：bootstrap 至多约 411 秒（34.3%）；作业约 915 秒（61.0%）。**第 2 路**：bootstrap 至多约 693 秒（57.8%）；作业约 768 秒（51.2%）。e2e 与 web 不变（e2e (2) 的三条故事里重试的那一条多至多一个补链的间隔）。以上由 `L/t12-margin.py`（样本与放大系数照上）以起草的估计造的两份日志跑过，相符。都在八成之下；T8 之后与 T9 量完当场重算，过八成即停下、写成负责人的问题，不自行改切点、期限或作业结构。
- **受影响的旧测试与测试一侧的入口（总表）**：

| 处 | 改法 | Task |
|---|---|---|
| `MIG/webhook_schema_test.go`（含 `:151` 的 `set("consecutive_failures=2147483647")`）、`trigram_schema_test.go` | `failing_since` 与它的 CHECK、56 → 57 | T3 |
| `PF/config/webhook_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）、`server/configs/embed_test.go` | `disable_after` 的类型、新键 | T3 |
| `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的两处说明 | 只改注释，断言与条数不变 | T3 |
| `BS/app_test.go` 的 `testConfig` | `DisableAfter`、`RelinkInterval`（`time.Hour`） | T3 |
| `WH/domain/webhook_test.go`、`WH/app/update_webhook_test.go`、`regenerate_secret_test.go`、`ping_test.go`、`WH/adapter/postgres/webhooks_test.go`、`deliveries_test.go`、`WH/adapter/http/handler_test.go`、`BS/webhook_management_test.go`（`:221`、`:269`）、`BS/webhook_ping_test.go`（`:38`） | `FailingSince` 的期望；种 `consecutive_failures` 的 SQL 同时种 `failing_since`；`RecordFailure` 的格改为按时间 | T3 |
| `WH/app/deliver_test.go` | 中间的失败也计、`final`（T8 删去） | T3 |
| `BS/webhook_retry_test.go` 的 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff` | 计数的期望；按时间停用的几步另起世界 | T3 |
| `BS/webhook_delivery_test.go` 的 `TestWebhookDeliveryLogsWhatTheReceiverAnswers`（`:170`、`:192`）与 `:283` 的 `DisableAfter` | 种子、末一句断言、时长 | T3 |
| `MIG/schema_test.go`、`trigram_schema_test.go`、`webhook_schema_test.go` | 名字、57 → 58、表名单、三列与两个 CHECK | T4 |
| `BS/workspace_deletion_catalog_test.go` 的 `keysTo` 与 `TestKeysRequireExactWebhookLogEndpoints` | 例外扩到恰好两张表，六格各跑两遍 | T4 |
| `BS/all_periodic_jobs_test.go`、`issue_draft_publish_test.go` 的 `publishSnapshot`、`issue_world_test.go` 的 `waitForStartupRuns`、`runtime_role_test.go:277` | 加 `webhook.relink`；7 → 8 行 | T6 |
| `WH/app/enqueue_deliveries_test.go`、`ping_test.go`、`ping_fakes_test.go`、`limiter_test.go`、`domain/retry_test.go` | 订阅者插行与开链的次序、ping 落成行、两层上限、删 `SnoozeDelay` 的格 | T8 |
| `WH/app/deliver_test.go`、`deliver_fakes_test.go`、`WH/adapter/river/enqueue_test.go`、`deliver_worker_test.go`、`ping_worker_test.go` | 删去（`drain_test.go`、`drain_worker_test.go` 接过） | T8 |
| `BS/webhook_enqueue_test.go`、`webhook_blackhole_test.go`（删 ②③，`issueUpdate`、`enqueueDirectly` 换成 `seedPending`）、`webhook_ping_test.go`、`webhook_outbound_wiring_test.go`（`:74`）、`permission_matrix_webhook_test.go`（ping 的 `check`，净 0）、`webhook_delivery_test.go`（`awaitCompleted`、`:280-283`、`:345`、`TestWebhookDeliveryLogsWhatTheReceiverAnswers` 的世界）、`webhook_retry_test.go`、`webhook_cascades_test.go`、`webhook_visibility_test.go` | 读 `river_job` 的改读待投行与记录（§2.8） | T8 |
| 自动覆盖、不改的守卫 | `TestTheAppsEventSubscribers`（第 15 行不变）、`BS/issue_project_deletion_jobs_test.go`（签名不变）、`BS/webhook_owner_test.go`（`awaitCompleted` 不要求记录之后照过）、`TestPurgeCatalogCoversTablesAndIncomingKeys`、`MIG/purge_indexes_test.go`、`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestSQLCSchemaScope`、`TestModulesRunSQLOnlyThroughSQLC`、`archtest`、`TestThePermissionMatrixCoversEveryOperation`（操作不变）、`BS/contract_test.go` 与 `apitest` 的各守卫、`BS/webhook_contract_test.go`（形状不变）、只调 `awaitCompleted` 的四个组合测试、e2e 的三条 Webhook 故事与 `catalog.ts` | 各在点名的 Task 的 GREEN 里跑 |

## 3. 局部裁定

- **R1 待投表，而不是每个投递一个 River 任务**：比过四种。(a) P2c 的做法：每个投递一个任务、进程内取不到位即 snooze——到期的任务数等于投递数，River 只能逐个取出再放回（`RV` 的取任务严格按 `priority, scheduled_at, id`，`FetchCooldown` 100 毫秒，`client.go:46`），这就是重要 1。(b) River 的唯一任务按 Webhook 唯一：唯一只允许一个任务，装不下积压，插不进的投递会丢。(c) 每个 Webhook 一个 River 队列（运行时 `Queues().Add`）：每个队列一个生产者轮询，几千个 Webhook 就几千个轮询；删 Webhook 要删队列。(d) River Pro 的按键并发上限：不是开源版，不加依赖。待投表让 River 里到期的任务数以 Webhook 数为界，积压只是表里的行，选头、改期、结束都是一条带索引的语句；投递的重试由我们改期这一行，不再经 River 的 `NextRetry`。代价：一张新表与它的删除守卫、授权；写的路上多一次批量插入（P2c 也是一次 `InsertManyFastTx`，数目相同）。
- **R2 链的开与收尾、令牌**：链的状态在 `webhooks` 行上（不另建链表：收尾的栅栏本来就在这一行上）。`chain_id` 是链的令牌：开链时发新的（`gen_random_uuid()`），任务参数带着；报到、选头、收尾都核它，不符的任务什么也不做即结束（R12）。不变式见 `D:127`。开链：`UPDATE … SET chain_id = … WHERE id IN (SELECT … AND chain_id IS NULL ORDER BY id FOR NO KEY UPDATE) RETURNING`，只为答到的排任务，同一事务——两个同时开的，后一个等前一个的行锁、在新版本上重判而落空（T2 的探针核 EvalPlanQual）。收尾：持当前令牌的任务在一个事务里先取这一行 `FOR UPDATE`，再以新的一条语句看有没有 ping 或到期的行，没有才清链。每个插行的写都在提交之前持着这一行的 `FOR KEY SHARE`（插入 `webhook_deliveries` 时外键的检查取的，不另加锁；外键由 T4 的迁移测试钉住），ping 持 `FOR UPDATE`，两者都与 `FOR UPDATE` 冲突：收尾要么在写提交之后拿到锁、READ COMMITTED 的下一条语句看得见它的行而不收尾；要么在写之前收完（提交），写的外键与开链等它提交之后在新版本上看到没有链而开链。前提两个：写都是 READ COMMITTED（`PF/postgres/tx.go`），订阅者先插行、后开链（反过来就有孤行，re-107 I6）——两者都有确定性的守卫（T5 的栅栏三向、T8 的调用序列与 `t8-mut-start-before-insert`）。不取 River 的唯一任务：`UniqueOpts.ByState` 必含 `available`、`pending`、`running`、`scheduled`（`RV/insert_opts.go:200-205`、`:244-249`），正在收尾、还是 `running` 的任务挡住新的插入，正是要堵的窗口；而 `InsertManyFastTx` 遇唯一冲突整批失败。不取建议性锁：仓库的锁都在行上（P2c T11 的 Ruling）。
- **R3 时间片**（主控定，re-107 I1）：River 对 `JobSnooze(0)` 的任务不马上再取——做完的任务只在“上一次取满了要的个数”时才触发下一次取，否则等这个队列的插入通知或约 1 秒的轮询（`RV/producer.go:593-669`）；一条链独自排干时若一步一次尝试，每个 Webhook 约每秒只投一个。所以一次 `Work` 在一个时间片里一行接一行地做，片完再 `JobSnooze(0)`。片取 **2 秒**：① 一条链独自排干时一个周期是“2 秒的片 + 约 1 秒的再取”，约 65% 的时间在投，每个 Webhook 的吞吐由接收端定（接收端每次 20 毫秒约每秒 20 个、100 毫秒约每秒 6 个、200 毫秒约每秒 3 个），不被轮询封住；② 队列忙时（到期的链不少于 W）做完即再取，没有轮询的空当，片只决定轮转的粒度：一条健康的链一轮至多占一个工位约 2 秒加一次尝试（健康的尝试不到 1 秒，否则它变成慢链、当次让出），排在它后面的链多等的就是这么多；③ 远小于任务的 `Timeout` 30 秒与租约 2 分钟。片取 1 秒则单链的投递时间降到约一半，取 5 秒则排在忙链后面的多等 2.5 倍。一次尝试失败或用了 1 秒以上即当次让出（它从此是慢链，下一次按慢链取位，R5）。T2 的探针量节奏（§2.2），量到的与这里差得多先报主控。代价：`snoozes` 元数据随片增长（几个字节）。
- **R4 次序与等重试的行**：选头 ping 先（R10），再 `NOT ping AND next_attempt_at <= now ORDER BY next_attempt_at, id`：首次尝试的 `next_attempt_at` 是排入的时刻、`id` 是 UUIDv7，按排入的次序；改期的行按新的到期时刻插在其间，所以一个等重试的投递不挡后面已到期的。两支各是带索引条件的一次探查（re-107 m3），没有到期的行时不扫这个 Webhook 的全部待投行。没有到期的行时链收尾、记 `wake_at`，由补链（R11）在它到期之后至多一个间隔开链。不让链 snooze 到下一个到期的时刻：写进来的新行叫不醒它（写只看有没有链），按 Webhook 轮询又贵；补链是全实例一条带部分索引的查询。
- **R5 两层在途上限与“至多等多久”**（主控定 re-107 Q3 取 B）：进程内的 `Limiter`，数都由 W 推出（不加配置键）：每个工作区至多 c = max(1, W − 1) 条链在途（P2c re-106 I2 (a)）；“慢”的链合起来全实例至多 max(1, W − 1) 条、每个工作区至多 max(1, c − 1) 条。慢 = 这个 Webhook 正在失败（`failing_since` 非空，报到时读到，跨进程重启也在）或它在本进程里的上一次尝试失败或用了 1 秒以上（一次快的成功即清）。于是 W ≥ 3 时健康的链总留着一个工位，一个工作区慢的 Webhook 也给它自己健康的留一个位（re-107 o5）；ping 不回答的接收端同样是慢链，反复点测试不多占。被按工作区的上限拒的 snooze 1 秒（至多 M 条，不随积压长）；被慢链的上限拒的 snooze 30 秒（慢链本来每次尝试就要几秒，30 秒让空着的工位不花在一遍遍地拒上）；各加 0–20% 的抖动。**上界**：一个健康的链 X 新到期时，至多多等“一个轮询间隔（约 1.1 秒，它的通知被 River 的限流吃掉时）+ 排在它前面被拒的链数 × 0.1 秒 ÷ 空着的工位 + 排在它前面健康的链数 × 约 3 秒（一个片加一次尝试）÷ 空着的工位”，空着的工位至少 W − (W − 1) = 1。默认值（W = 5、c = 4、M = 20）下：一个工作区的 20 个死接收端，在途 3 条、拒 17 条（30 秒一次），空着的工位 2 个，X 稳态约 1–1.5 秒、它们同时到期的一阵至多约 2 秒（1.1 + 17 × 0.1 ÷ 2）；两个工作区各 20 个，在途 4、拒 36、空着的工位 1 个，稳态约 1–2 秒、一阵至多约 4.7 秒（1.1 + 36 × 0.1）；五个各 20 个一阵至多约 10.7 秒（每条慢链 0.1 秒，随慢链数线性）；许多忙而健康的链排在前面时每条约 3 秒 ÷ 空着的工位。按工作区的一档随 M 线性（M 可配到 1000，re-107 m11）。这些写进已知限制（`D:132`、§5 给 P7b），§7 告知负责人。
- **R6 不再分优先级**：P2c 把 nerve 自己的写排在优先级 4，那是每个投递一个任务时的做法，它让系统事件在有任何到期的优先级 1 时一个也取不到（SRc §7 第 6 条）。链里同一个 Webhook 的投递先进先出，排干任务都是默认优先级：一轮自动归档只排在它那些 Webhook 自己的链里，别的 Webhook 照轮转。另一面（re-107 o8）：一轮自动归档的几千行排在前面时，同一个 Webhook 之后账户自己的事件要等它们走完——只拖这个 Webhook 自己。
- **R7 按经过的时间停用**（规则见 `D:131`；主控照 re-107 I5 取 (a)，〔Q1〕的字段与默认时长待负责人）：计的是每一次真实请求的失败（非 2xx、超时、连不上、被挡），ping 不计不清（P2c R13）；只在一个投递的最后一次尝试失败或被挡时判窗口，所以每个投递照间隔重试 5 次，稀疏的 Webhook 不会被两次相隔一天以上的失败停掉，死的接收端至多晚一个重试的总长（8 小时 36 分）停用，繁忙时更早。`failing_since` 与判定用业务时钟；`consecutive_failures` 的语义随之改为“连续失败的请求数”。默认 24 小时（test 1 分钟，按时间停用的格自己设 3 秒）：长过重试的总长；它也是一个死的黑洞接收端在被停用之前当慢链的最长时间（R5 封住它占的工位）。重试的上限不变（1 + `webhook.retry_delays` 的个数次，默认 6），用尽的那一行结束（放弃、记录留着），与停用各管各的。
- **R8 停用或删除之后的行**：链下一次走到时把这个 Webhook 的行全部结束（删去，不发、不记，一步至多 1000 行）；停用着时留 ping（停用着也可以测，`D:183`）。在那之前又启用的照发；只有等重试的行、链已收尾的，等补链在它到期时开链才结束。
- **R9 积压与落后的上界**（〔Q2〕待负责人，暂取 A′）：死的 Webhook 在停用之前至多积“到达速度 ×（`disable_after` + 重试的总长）”行；还在成功、只是慢或比到达慢的接收端永不按失败停用，积压没有界。A′：链的头一行一次没试过（`attempts = 0`）而它的事件的 `occurred_at` 距业务时刻的现在已过 `disable_after`，即停用、原因 `backlog`，这个 Webhook 的待投行随之结束。它与 §15 G 的“按经过的时间”一致，与到达的快慢、一次写带来多少行无关；首次尝试按排入的次序，头一行就是最老的没试过的，判定不加列、不多扫。不对 ping 生效，放在“停用着”的分支之后。
- **R10 ping**：排在链的最前，不排在积压后面——ping 是管理员在排查时点的；只一次、不计失败、不清零（P2c 不变）。每个 Webhook 至多一个待投的 ping（部分唯一索引），再测答已在的那一个投递 id、不另发；它的执行者是先点的那位（契约照写，re-107 m6）。发起者不是所有者时，记录里看不到这一行，回答的 id 是他唯一的回执（P2c R13）。所有者降级或密钥解不开时这个 ping 被结束、不发（R7 的那一步，re-107 I2）。
- **R11 补链与总开关**：`webhook.relink` 在 `periodic` 队列、随启动跑一次，默认每 10 秒（test 1 秒）：收回租约过期的链（R12），开着时为 `wake_at` 已到的开链。总开关关着：订阅者不插行，ping 答 409，排干任务删它那个 Webhook 的行再收尾，补链在池上分批删所有的待投行——恢复出来的库以开关关着起，备份那一刻排着的投递在一个补链的间隔之内删光、一个也不发；之后再开，只投新的（K15，`D:125`）。`wake_at` 可能指向已删光的行：之后的补链开的链看不到行，即刻收尾，无害。
- **R12 一步的错误与链的自愈**（主控定 re-107 I3 与 Q4）：① **错记在行上**：取到头一行之后的错（包括渲染端口对某个资源恒报错、`InsertLog` 恒失败），在错误的路上另开一个短事务给这一行 `errors + 1`、改期 min(2^errors, 60) 秒，到 5 次即结束这一行并记一行 ERROR 日志；不写投递记录、不动 `failing_since`、不耗投递的次数；这一事务成了即答 `DrainMore`，链接着走；它自己也失败（库不可用）才把错还给 River。解不出的行直接结束加 ERROR。② **令牌与租约**：`chain_id` 是令牌，`chain_beat_at` 是租约——每次 `Work` 先报到（一条只写 `chain_beat_at` 的 UPDATE；这一列不进索引，可以是 HOT），补链收回两分钟没报到的链、换新令牌重开。活着的任务两次报到至多隔“一次 `Work`（`Timeout` 30 秒）+ 一次 snooze（至多 36 秒）或 `NextRetry`（至多 10 秒）”，远小于两分钟；所以排干任务崩溃、被远程取消、错到 `MaxAttempts` 被丢弃、被手工删掉，至多约两分钟加一个补链的间隔由补链接上；旧任务之后被救回或被取到，见令牌不符即结束，不出第二条在发的链。队列堵到一个活任务两分钟没被取到时它被换掉，也只是多一次结束。`MaxAttempts` 用 River 的默认 25，`NextRetry` 封顶 10 秒：任务累计出错（`attempt` 是累计的出错数，snooze 不清零）到 25 次被丢弃，链由租约接上，不靠 32767 撑着。进程崩溃之后它的排干任务由补链在约两分钟内接上（不等 River 一小时的救援）。代价：`webhooks` 多一列、每个片一次报到的写、补链多一条查询。
- **R13 时钟**：`next_attempt_at`、`wake_at`、`chain_beat_at`、重试的间隔与租约用运行时钟（同 River 的 `scheduled_at`，测试注入 1 秒的间隔、拨“现在”用测试进程的时刻）；`failing_since`、`occurred_at` 与停用的判定、记录的 `created_at` 用业务时钟（P2c R17）。库的钟与进程的钟有偏差时，River 取任务比的是库的 `now()`，`scheduled_at` 是进程给的（re-107 o4），README 提一句时钟同步。
- **R14 本地开发库里残留的旧任务**：发布前，没有线上数据，不加迁移去动 `river_job`。没有 worker 的种类 River 答 `UnknownJobKindError`、照默认曲线重试至丢弃：`webhook.deliver`（`max_attempts` 6）约 17 分钟内，每次尝试记一行 ERROR（“Unhandled job kind”，`RV/internal/jobexecutor/job_executor.go:214-219`，每个任务 6 行，re-107 m7 ⑤）；`webhook.ping`（1）第一次即丢弃。开发者也可以重建库。`D` §3.3 的已知限制与 README 不写它。
- **R15 两个迁移与删除守卫**：`failing_since` 照 `00035` 的先例单开一个迁移，与改计数的代码同一个提交（先加它的 CHECK 会让 P2c 的计数违约）；待投表与链的三列一个迁移（链的状态与待投表同生同灭）。`webhook_deliveries` 与 `webhook_logs` 同理：经 Webhook 归属、没有 `workspace_id` 与 `deleted_at`，删工作区时不盖章；守卫的窄例外扩到恰好这两张表，端点不对、多一条外键或另一条路照旧失败。
- **R16 删掉的与过渡**：P2c 的每个投递一个 River 任务的路（§2.8 的删去一条）在 T8 删干净，读者前后各记一次。过渡只在分支的中间提交里：T6 到 T8 之间补链已在、`webhook.drain` 还没有 worker（P2c 的路上没有链与 `wake_at`，补链什么也不排）；T7 到 T8 之间 `drain.go` 与 `deliver.go` 两份三段并存，名字不重（T8 删旧的一份，`t8-dead` 核没有读者）。
- **R17 锁序与等待**：写：项目（或工作区）→ 插了行的 Webhook 行 `FOR KEY SHARE`（外键）→ 开链时按 id 次序 `NO KEY UPDATE`（两个写同时开几条链，次序一致而不成环；`KEY SHARE` 彼此相容）；ping 与管理写：工作区 `FOR SHARE` → Webhook `FOR UPDATE`；删工作区：工作区 `FOR NO KEY UPDATE` → 项目 → 订阅者里 Webhook 行的 `NO KEY UPDATE`（`MOD/workspace/app/delete_workspace.go:47-80`）；收尾：只这一个 Webhook 行的 `FOR UPDATE`；报到：只这一行的 `NO KEY UPDATE`；补链：只 Webhook 行，`SKIP LOCKED`。删工作区与写都先项目后 Webhook，排干与补链不先持别的锁，没有找到环（re-107 m2；T8 的扫查与台账补那条多次发布的边）。**新的等待**：① 写与写（re-107 m2）：开了链的写持着这个 Webhook 行的 `NO KEY UPDATE` 到它提交，这期间同一个 Webhook 的别的写停在自己的 `StartChains` 上，等到之后重判落空；平常几毫秒，`Publish` 当场同步分派而一个事务可以发布多次（`issue/app/delete_core.go:60-65`、`sub_issues.go:152-159`），那时是余下整个循环的时长；工作项一侧的写等过 `issue.write_lock_timeout`（5 秒）即答 503 `server_busy`，写进 `D:132` 与 `SR` §7。不改成 `SKIP LOCKED`：前一个写回滚时，跳过的写就留下没有链的行。② Webhook 的 PATCH、删除、ping 的 `FOR UPDATE` 与收尾的 `FOR UPDATE` 都等正在插行、还没提交的写（反之亦然），各至多一个写事务的长短；收尾每条链一次，不是每次尝试一次。③ 等着的 `FOR UPDATE` 会被后来的 `KEY SHARE` 越过（re-107 o6），极端时收尾等满 30 秒的 `Timeout` 再由 River 重来，期间它占的工位受在途上限约束。T8 的扫查带上删工作区与写交错的既有测试（`-run 'Deletion|Deleting|Lock'`）。
- **R18 配置拆文件**：`PF/config/config.go` 恰 400 行，加键之前先把 `WebhookConfig` 与它的校验挪进 `PF/config/webhook.go`（纯搬移，单独一个提交），`config.go` 约 386 行。

## 4. 验收标准

- [ ] A1 T1：限定复审的次要 1、2 与观察 2–4 照 §2.1；SRc §9 第 4–8 条、§5 两行与状态行，数与原件相符；`D:519`、P2c spec 与 plan 的抬头；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：两个探针的结论（轮转的次序与节奏、栅栏五项）与基线（845、3794、15、7 行、清理三项、名单）、写入基准之前两次在台账；检查点 0 全 0。
- [ ] A3 T3：配置拆文件（纯搬移）与新键；`00057`；按时间停用的一条 UPDATE（只在最后一次判）、`failing_since` 经 P2b 的读写与两处重新启用清零；契约；组合的按时间停用；变异各被抓住。
- [ ] A4 T4：`00058`、名字、授权、删除守卫的两张表；迁移与守卫的变异各被抓住。
- [ ] A5 T5：链的存储、栅栏三向与 m1 两格、只开一次与写与写、令牌、`EXPLAIN ANALYZE`；变异各被抓住。
- [ ] A6 T6：补链的收回与开链、总开关删行、周期任务 8 行与三份启动名单；变异各被抓住。
- [ ] A7 T7：`Work` 的答法、结束的各种、每一步必有进展、时间片、行上的错、调用序列、计与清、在途位的放还；变异各被抓住。
- [ ] A8 T8：订阅者先插行后开链、ping 落成行与合并、worker 的四种答法与 `NextRetry`、两层上限、接线；删去的读者为 0；P2c 组合测试的改写照过；接线一级的五条变异重证；锁的扫查；变异各被抓住。
- [ ] A9 T9：§2.9 的组合测试、一个工作区与几个工作区的慢链两档都在 3 秒之内、令牌接上、坏行不卡链、T9 当场重算的余量；变异各被抓住。
- [ ] A10 T10：写入基准两对与池的等待里 PATCH 的 p95 未过线（或已报告）；P2c 两个探针在 P2d 上的数；plane-diff、`D:520`、`SR` §1–§8。
- [ ] A11 T8 之后本机三路全过（当场重算余量）；检查点 1、终检与之后的分支 CI 全绿；快核的四项；`SR` §9 写全。

## 5. 交接与后续责任

- **给 P3a**：`PF/config/config.go` 拆过之后约 386 行，调用日志的配置可加；`BS/permission_matrix_webhook_test.go` 仍 400 行（本段净 0）；`cleanup.expire_logs` 不变。
- **给 P4**：〔Q1〕`failing_since`（“自 … 起没有成功过，已失败 n 次”，不写倒计时：停用发生在窗口之后的那个投递用尽重试时）与 `consecutive_failures` 的新语义；停用原因 `failures` 的新说法、〔Q2〕`backlog`（“投递落后超过 …”）；ping 合并时回答的是已在的那个投递 id、执行者是先点的那位；停用之后待投的投递在链下一次走到时结束，重新启用之前要说明。
- **给 P7b（README）**：P2c spec §5 的那一条照 P2d 之后的样子写——每个 Webhook 一条串行的链与它的吞吐（一条链独自排干时约 65% 的时间在投，接收端每次 20 毫秒约每秒 20 个、200 毫秒约每秒 3 个）；两层在途上限与 R5 的上界和几档默认值下的数、许多慢的 Webhook 同时到期与许多忙而健康的链时的限制；单进程的前提（在途上限在进程内）；按时间停用与 `webhook.disable_after`（只在一个投递用尽重试时判）、`webhook.relink_interval` 的含义，〔Q2〕投递落后的停用；停用之后待投的投递结束；崩溃或排干任务丢了之后一条链约两分钟内由补链接上；一行反复出错 5 次被结束（ERROR 日志）；开链处写与写的等待（`issue.write_lock_timeout`）；时钟同步；怎么认积压（`webhook_deliveries` 按 `webhook_id` 数）、怎么止（停用那个 Webhook，或总开关）；总开关与恢复的次序（R11）。
- **给 P8**：写入基准与 P2c 两个探针在 P2d 上的数（`SR` §4.7）进发布前清单。
- **v0 之后**（`D:437` 的清单）：“多个 nerve 进程时按工作区的在途上限”——按 Webhook 的串行在库里，多进程也成立；两层在途上限在进程内。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T10）：二·按表加 `webhook_deliveries`（Plane 没有：它每个投递一个 Celery 任务，`plane/apps/api/plane/bgtasks/webhook_task.py`）；四·行为的“Webhook 的投递与负载（M8/P2c）”一行（`:338`）里调度与停用的半句改为：每个 Webhook 一条串行的链、两层在途上限；一个投递用尽重试时持续失败已过 `webhook.disable_after`（默认 24 小时）即停用（Plane 一次用尽即停、发邮件）；ping 排在最前、每个 Webhook 至多一个待投。

## 7. 给负责人

**须负责人决定**（待负责人：实施之前答；本 spec 暂按下面写〔Q1〕〔Q2〕的那一支，答了别的由主控改这几处——Q1 管 T3，Q2 管 T3 的领域与契约、T4 的 CHECK、T5 的一条查询、T7 的一步、T9 的一格）：

1. **〔Q1〕停用的字段与默认时长**（待负责人）。规则已定（主控照 re-107 I5 取 (a)）：每次失败都计，只在一个投递的最后一次尝试失败或被挡时判窗口；死的接收端至多晚一个重试的总长（8 小时 36 分）停用。要定的是：
   - (A，推荐，暂取) `webhook.disable_after` 改为时长、默认 24 小时；契约与页面加只读的 `failing_since`（“自何时起没有成功过”）；`consecutive_failures` 改为“连续失败的请求数”。理由：页面能说出“自昨天 10 点起没有成功过，已失败 37 次”；24 小时长过重试的总长，一个晚上的故障不必管理员出手。页面说不出倒计时（停用发生在窗口之后那个投递用尽重试时）。24 小时也是一个死的黑洞接收端被停用之前当慢链的最长时间（R5 已封住它占的工位）。
   - (B) 同 A，但不加 `failing_since`：页面解释不了“失败数很大却没停”与“失败数是 1 却停了”，不建议。
   - (C) 同 A，默认取别的时长（12 小时：仍长过重试的总长；72 小时：周末的故障也不停用，积压与慢链的时长 3 倍）。
2. **〔Q2〕投递落后太久的处理**（待负责人；会放弃投递）。死的 Webhook 的积压由停用封住；还在成功、只是比到达慢的接收端永不按失败停用，它的待投行没有上界（R9）：
   - (A′，推荐，暂取，re-107 提) 按时间：链的头一行一次没试过、而它的事件已早过 `disable_after`（就用这个键）即停用、原因 `backlog`，待投行随之结束、事件丢失。与 §15 G 一致，与到达的快慢、一次写带来多少行无关，判定只看头一行、不多扫；页面的话是“投递落后超过 24 小时”。库的 CHECK、契约的枚举、页面各多一值。
   - (A) 按行数：配置 `webhook.max_pending`，到上限即停用为 `backlog`。副作用（re-107 m12）：等重试的行也算，繁忙的 Webhook 一次几小时的故障会先于 `disable_after` 过线；nerve 自己一次大批写（自动归档、迭代转移）就能让健康的 Webhook 过线；每一步多一次至多上限个索引项的扫描。取它时至少只数到期的行、过线之后的下一步仍过线才停。
   - (D) 不设：一个每 10 秒才答 200 的接收端在每秒一个事件下每天多约 8 万行；写进已知限制，README 写怎么认、怎么止。

**主控已定**（re-107，记在 `PR`）：
- **慢链的全局上限**（re-107 Q3 取 B，R5）：慢链合起来至多占 W − 1 个工位、每个工作区至多 c − 1 个，健康的链总留着一个；默认值下别的工作区稳态多等约 1–2 秒，许多慢的 Webhook 同时到期的一阵里每条多等约 0.1 秒（五个工作区各 20 个时至多约 11 秒）。
- **链的令牌与租约**（re-107 Q4，R12）：排干任务丢了或卡住，约两分钟内由补链接上，不出第二条链。
- **时间片 2 秒**（re-107 I1，R3）：每个 Webhook 的吞吐由接收端定（见 §5 给 P7b 的数）。

**告知负责人**（起草人的裁定，预检核过属实）：
- **ping 插队并合并**（R10）：ping 排在它那条链的最前；一个 ping 还没发出时再点测试，答同一个投递 id、不另发一次。
- **系统事件不再排在最低优先级**（R6）：一轮自动归档只排在它那些 Webhook 自己的链里，饿不住别的 Webhook；同一个 Webhook 之后的账户事件要等它们走完。
- **忙而健康的链**（R5）：许多忙而健康的 Webhook 同时排干时，别的工作区每条多等约 3 秒 ÷ 空着的工位；这是合法流量本身的排队，写进已知限制。
- **CI 的余量**：§2.11 的预估第 1 路 bootstrap 约 62–67%（以 P2c main CI 的 753.953 秒为底、增量乘 1.692 是 66.9%），在八成之下；T8 之后与 T9 量完当场重算。本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**：写入基准两对或池的等待里 PATCH 的 p95 过线（§2.10）；e2e 因本段红；本段的 CI 任一作业越过各自期限的八成；T2 的栅栏探针不成立（R2 要换做法，属架构一级）。

**规模**：10 个 Task（T1–T10；T10 是主控的），在 16 之内，不拆段。若实施中某个 Task 要拆（plan 的“超限时的拆法”），至多到 16；再多停下报告主控，届时照“P2d-1 表、停用与链的存储（T1–T6）、P2d-2 排干、换上与验收（T7–T10）”拆。
