# M8 / P2d：Webhook 投递的调度

> 状态：起草（2026-12-07），待预检。基线 main `40e67537`（P2c 的合并，`40e675376a67966f876303b6b848e967f917fc56`，父 `d1db1682`、`28f4d190`，树与分支头 `28f4d190` 相同），main CI 47775870642 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §2 的 K5（`:36`）、§3.3（`:122-133`；链在 `:127`，按时间停用在 `:131`）、§3.6（`:156`）、§3.7（`:183`）、§4.1–§4.3（`:222-240`）、§6.2（`:268-271`）、§8.8（`:360`）、§9（`:362-378`）、§12 的 P2d 一行（`:453`）、§14（`:520`）、§15 G（`:626`）；交来的是 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §7 第 6 条与 §9、P2c 的限定复审与主控的 Ruling（`A/progress.md` 末尾“限定复审”一行）。

缩写：`D` = M8 设计；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`WH` = `MOD/webhook`；`PF` = `server/internal/platform`；`MIG` = `server/migrations`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P2d-webhook-scheduling/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P2d-webhook-scheduling-review.md`（T1 建）；`SRc` = P2c 阶段记录；`A` = P2c 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2c-integration-20261207/payload/worktree/.superpowers/sdd/M8-P2c-webhook-delivery/`；`RV` = River v0.47.0 的源（`$(go env GOMODCACHE)/github.com/riverqueue/river@v0.47.0`）；`RVD` = 它的 Postgres 驱动（`$(go env GOMODCACHE)/github.com/riverqueue/river/riverdriver/riverpgxv5@v0.47.0`）。〔Q1-A〕、〔Q2-A〕标出只在负责人取 §7 推荐的那一支时才做的部分。

## 1. 目标与边界

P2d 是 M8 的第六个实现段、P2 的第四段（`D:453`）。负责人 2026-12-07 取 P2c 整审重要 1 的 C（`D` §15 G）：把投递的调度重做成每个 Webhook 一条串行的链——忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用。投递的内容不变（外部目录、渲染端口与判定表、签名、出站、记录与它的读者、ping 与记录接口的契约），换的是“什么时候、由谁、按什么次序做一次尝试”和“什么时候停用”。

| 设计的条目（`D:453`） | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P2c 交来，必做）P2c 的收尾回填 | 限定复审的次要 1、2，观察 2、3、4；SRc §9 第 4–8 条；`D` §14 的 P2c 一行；P2c spec 与 plan 的抬头 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| 基线与探针 | River 的轮转与行锁栅栏两个探针；名单、订阅者、周期任务、矩阵、清理三项；写入基准之前两次 | §2.2 / T2 | 台账；检查点 0 |
| 按时间停用 | 配置拆文件；`webhook.disable_after` 改为时长；`00057` 给 `webhooks` 加 `failing_since`；任一次失败记它、计一次；P2c 的 worker 先照新规则计；契约的 `failing_since`〔Q1-A〕 | §2.3 / T3 | 迁移、存储、用例与组合的格、变异 |
| 待投表与链的列 | `00058` 建 `webhook_deliveries`、给 `webhooks` 加 `draining`、`wake_at`；授权；删除守卫的窄例外扩到恰好两张表 | §2.4 / T4 | 迁移与守卫的格、变异 |
| 链的存储 | 插行、开链、选头、结束与改期、收尾的栅栏、补链、ping 的合并、积压的计数〔Q2-A〕 | §2.5 / T5 | 两条连接的确定性测试（栅栏、只开一次）、`EXPLAIN` |
| 补链 | 周期任务 `webhook.relink`：为 `wake_at` 已到的 Webhook 开链；总开关关着时删待投的行 | §2.6 / T6 | 用例与周期任务的格；周期任务 8 行 |
| 排干的一步 | `WH/app/drain.go`：头一行的一次尝试（三段照 P2c）、结束或改期、计失败、继续或收尾 | §2.7 / T7 | 用例单测与变异 |
| 换上链 | 订阅者插行与开链、ping 落成行、`webhook.drain` 的 worker 与接线；删去每个投递一个 River 任务的路 | §2.8 / T8 | P2c 组合测试的改写；变异 |
| 链的组合测试 | 大批积压下的公平与系统事件、链只一条且不断、繁忙时按时间停用、等重试不挡、ping 插队与合并、积压上限〔Q2-A〕 | §2.9 / T9 | R5 的上界；变异 |
| 写入基准之后、P2c 两个探针在 P2d 上重跑、文档、检查点 1 | — | §2.10 / T10 | `SR` §4 |

交接行：0 行（附录 A 没有去处为 P2d 的行）；交来的是 SRc §7 第 6 条的已知限制（本段消掉其中四条：到期的积压拖住别的投递、系统事件被饿住、ping 不受约束、自动停用在繁忙时封不住）与 P2c 限定复审交的几处。

**P2d 之后 main 的样子**：每个映射得出外部事件、又有启用着且订阅了那一类的 Webhook 的写，在它的事务里仍是 P2c 那一次带索引的查询，River 的批量插入换成一次批量插入 `webhook_deliveries`（外键的检查对这些 Webhook 行取 `FOR KEY SHARE`），这个 Webhook 没有链时另多一条开链的 UPDATE 与一次 River 插入。`webhook` 队列里每个有到期投递的 Webhook 至多一个 `webhook.drain`，每次被取到做头一行的一次尝试（复核的短事务、只读快照里的渲染、事务外的 POST、记录的短事务，照 P2c），之后 `JobSnooze(0)` 轮转，或在没有到期的行时收尾；进程内只剩按工作区的在途上限；`webhook.relink` 每 10 秒为等重试到期的 Webhook 开链；任一次失败记 `failing_since`，持续 24 小时没有成功即停用；ping 是链的头一行，每个 Webhook 至多一个待投。`webhook.deliver`、`webhook.ping` 两个任务种类，`DeliverArgs`、`PingArgs`、snooze 的退避、按 Webhook 的进程内限流与优先级 4 都已删去。迁移 58 个；订阅者仍 15 个；`TestAllPeriodicJobsRun` 8 行；矩阵格数不变；默认 e2e 套件仍 608 条。

**P2d 不做**：页面与 store（P4）；README（P7b，本段给它的写进 §5）；重投、停用期间的补投、多进程（`D:437` 的清单）；CI 的预算、期限与作业结构（§7）；P2c 的渲染端口、判定表、签名、出站与记录的读法（只换调度，不动这些）。

## 2. 交付合同

### 2.1 P2c 的收尾回填与本段阶段记录的骨架（T1，可派实现代理）

原件：`A/review-limited.md`（可合并，严重 0、重要 0、次要 2、观察 4）、`A/progress.md` 末尾六行（限定复审的 Ruling、最终分支 CI、终检与更正、合并、main CI）、`A/fin-*-receipt.json` 与 `fin-test-shard*.log`、`A/ci-fin/`、`A/ci-main/`、归档的 `manifest.json`。数都以原件重核，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；与本 spec 或 `PR` 的“起草的核对”不符，以原件为准、写台账。

1. **限定复审次要 1**（只动文档，各半句，行数不变）：P2c spec `:202`（§2.15 的“文档”一条）后半改为指向 R12 与 SRc §7 第 6 条；`:300`（§5 给 P7b）的“加 re-106 I2 (e) 的一条：几个工作区合起来仍可占满投递的工位”改为“到期的积压拖住别的投递（R12、SRc §7 第 6 条；README 照 P2d 之后的样子写）”，扇出的半句留着；`docs/v0/plane-diff.md:338` 的“v0 的已知限制”改为“P2c 的已知限制，P2d 重做”。
2. **限定复审次要 2**（SRc 五处）：(a) `:96` 的“由主控回填”改为“见 §5 的 H5 一条”；(b) `:190` 的“约每 10.3 秒”改为“约每 10–12 秒”（60 秒一档到停用 260.1 ÷ 22 = 11.8），“一个也不结束”限定到每 2 秒一档（每 10 秒一档有一个 discarded）；(c) `:349` 加一句“整审次要 1 另记的三项（8 个变异的守卫测试在变异之后、提交之前改过而没有重跑，`t13-mut-credential` 分不出两种红，集成一级“没有签名地址”的断言没有在变异里红过）不补，照整审原文留存”；(d) “本记录所在的提交”写成 SHA：`:355` 是 `98ad2d59`、`:37` 与 `:362` 是 `28f4d190`，§1 的修复轮一行补第七个提交的“6 个文件 +35 −24”与全 SHA，§9 第 3 条带 F7 的四张收据（`fx-doc-links-f7`、`fx-keywords-f7`、`fx-diff-check-f7`、`fx-vet-f7`，都 exit 0、HEAD `98ad2d59`）；(e) `:147` 的 `BS/webhook_blackhole_test.go:26-35` 写成“（`6306f0a0` 之前）”。
3. **观察**：观察 2 → SRc §9 第 2 条照 §5 “H5 的修”一行的写法加半句（十张 GREEN 收据的 HEAD 在各自的提交之前，改动未提交时跑、之后原样提交）；观察 3 → SRc §7 第 9 条那句后加“给值的字段以空串为无”；观察 4 → `BS/app.go` 的 `wiring` 结构体里 `hooks` 与 `proj` 两个字段换位，照 `modules()` 的次序（`t1-fields`：`go build ./... && go vet ./internal/bootstrap`）；观察 1（③ 比两只钟）→ SRc §7 加一条“本机库的钟比进程快 1 秒以上时 ③ 会误红，先看这一点”（P2d 的 T8 删去 ③，本条随之只留记录）。
4. **SRc §9 第 4–8 条与状态行、§5 的两行**（起草时读的值，T1 重核）：第 4 条限定复审（`fable`，只读，范围 `c20122e3..28f4d190`，7 个提交、25 个文件；可合并，0/0/2/4；主控的 Ruling：本分支不再加提交，次要 1–2、观察 2–4 交 P2d 的 T1，观察 1 记 §7）；第 5 条终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `28f4d190` 全合（13 张收据 exit 0、`inputs_unchanged`；bootstrap 263.006 / 445.479 / 494.401 秒；`fin-build-e2e` 608 passed，4.8 分钟；台账先误写的 501.223 已更正）与最终分支 CI 47771573242 @ `28f4d190` attempt 1 全绿（server 652 / 601 / 595 秒，bootstrap 297.850 / 552.574 / 545.652；web 462 / 633；e2e 848 / 862；映像都是 20261129.29.1）；第 6 条合并 `40e67537`（`--no-ff`，父 `d1db1682`、`28f4d190`，推送后 `ls-remote` 核过）；第 7 条 main CI 47775870642 @ `40e67537` attempt 1 全绿（server 651 / 817 / 587 秒，bootstrap 289.159 / 753.953 / 528.083，第 1 路 62.8%，P2c 各次最高；web 677 / 352；e2e 1165 / 1191）；第 8 条归档 `.superpowers/sdd/M8-P2c-integration-20261207`（`archive.py verify`：6769 个文件，manifest 的 `head` 是 `28f4d190`、成员 8094）。§5 的作业表“本段最终分支 CI”“P2c 合入后的 main”两行照 `A/ci-fin/`、`A/ci-main/` 的 `summary.txt` 与 `jobs.json` 填（`L/ci-summary.py`）；“修复轮之后”一行填终检；状态行写已完成。
5. **完成的标记**：`D:519`（§14 的 P2c 一行）改“已完成”（合并 `40e67537`、main CI 47775870642、15 个 Task，链 SRc）；P2c spec 的状态行与 §4 的 A1–A15 勾上并各带出处，P2c plan 抬头写已完成（步骤不勾）；`D:453` 行末的“预检待主控派”换成预检的链接（编号以主控派的为准）；`D:520` 照进度改。都是行内改，`D` 仍 769 行。
6. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 表与守卫、4.2 按时间停用、4.3 链的存储与栅栏、4.4 补链与排干的一步、4.5 换上链、4.6 链的组合测试、4.7 写入基准与 P2c 两个探针的重跑、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P3–P8 与收尾、§8 文档、§9 审查与集成。
- **phase** 不改（`tools/keywords.json:2` 是 `M8/P2`，P2a–P2d 共用）；台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2d-webhook-scheduling/bin`）、`t1-default-list`（608）、`t1-pc-verify`（`archive.py verify` 6769）。

### 2.2 基线与探针（T2，只出台账；检查点 0 在其后）

- **River 的轮转**（探针 `L/probes/zz_probe_snooze_rotation_test.go`，拷进 `PF/jobs` 跑、跑完删；`t2-probe-rotation`）：一个队列一个 worker，三种参数各排几个任务，worker 记下取到的次序、做完即 `JobSnooze(0)`：核 `RV/internal/jobexecutor/job_executor.go:388-420`（snooze 不过调度间隔即留在 `available`、`attempt` 减回去、`snoozes` 加一）与取任务的 `ORDER BY priority, scheduled_at, id`（`RVD/internal/dbsqlc/river_job.sql:200-216`，`JobGetAvailable`；`scheduled_at <= now()` 取库的钟）——snooze(0) 的任务排到比它早到期的之后，三种轮转；再排一个新任务，它排在已 snooze 过的之前还是之后（按 `scheduled_at`）。结论写 `L/t2-probes.md`：R3 的“轮转”与 R5 的上界所依的事实。
- **行锁的栅栏**（探针 `L/probes/zz_probe_chain_fence_test.go`，拷进 `WH/adapter/postgres` 跑、跑完删；`t2-probe-fence`）：在一个临时的表上（不改入库的迁移）照 R2 走两条连接：A 只插一行子行（外键的检查取父行的 `KEY SHARE`）、不提交；B 取父行 `FOR UPDATE`——B 等到 A 提交才拿到锁（以 `pg_stat_activity` 的 `wait_event_type = 'Lock'` 判，不靠计时），之后 B 新的一条语句看得见 A 的行（READ COMMITTED）；`FOR NO KEY UPDATE` 不等（对照，R2 的变异所依）；A 先插、B 先取 `FOR UPDATE` 时 A 的插入等 B 提交。另核 `UPDATE … WHERE id IN (SELECT … ORDER BY id FOR NO KEY UPDATE)` 等过锁之后重判子查询的条件（EvalPlanQual），落空的行不更新（R2 的“只开一次”所依）。任一项不成立：停下报告主控，R2 要换做法。
- **基线**（逐个，一套容器）：`t2-go-list`（bootstrap 顶层名，P2c 之后 845 = 217 + 292 + 336）；`t2-matrix`（3794 格与墙钟）；`t2-subscribers`（15）；`t2-periodic`（`-v -run '^TestAllPeriodicJobsRun$'`，7 行）；`t2-purge-guards`（P2a 的命令）；`t2-webhook-unit`（`go test -count=1 -v ./internal/modules/webhook/...` 的名单）、`t2-config`、`t2-jobs`（名单）；`t2-webhook-json`（`go test -p=1 -count=1 -json -run "Webhook|AllPeriodicJobsRun|KeysRequireExact" ./internal/bootstrap`，T9 以它算各路的增量）。
- **写入基准之前**：`t2-bench-1`、`t2-bench-2`（`TestThePatchBenchmark`，`NERVE_MEASURE_SCALE=1`、`NERVE_SCALE_EVIDENCE=<L/t2-bench-n>`），(i) 安静、(ii) 连续两组的 p50 / p95 / 最大进 `L/t2-bench.md`。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 608 passed。

### 2.3 按经过的时间停用（`D:131`、`:156`；T3，两个提交）

- **提交 1，配置拆文件**（纯搬移，R18）：`PF/config/config.go` 恰 400 行（SRc §7 第 1 条），先把 `WebhookConfig` 与它的 `validate`（`config.go:150-165`、`validate.go:128-174`）挪进新文件 `PF/config/webhook.go`，行为与测试不变（`t3-move`：`go test ./internal/platform/config/... ./configs/...` 名单与 `t2-config` 相同）。
- **提交 2**：
  - 迁移 **`MIG/sql/00057_webhook_webhooks_failing_since.sql`**（改表照 `00035_identity_users_avatar_asset.sql` 的先例）：`webhooks` 加 `failing_since timestamptz`（自第一次失败起，成功或重新启用即空；业务时钟）；Up 先把 `consecutive_failures > 0` 的行的 `failing_since` 置为 `now()`（发布前没有线上数据；`updated_at` 只记管理员的写，P2c R9），再加 CHECK `webhooks_failing_since_check`（`(consecutive_failures = 0) = (failing_since IS NULL)`）；Down 反过来。`server/sqlc.yaml` 的 webhook 一段加它，`make gen-go`。它与改计数的代码在同一个提交里：P2c 的 `RecordFailure` 只加计数、不写时刻，先加 CHECK 会让它违约。
  - 配置：`webhook.disable_after` 由次数改为时长（默认 `24h`，test `1m`；校验 1s–720h）；新键 `webhook.relink_interval`（默认 `10s`，test `1s`；1s–1h）；〔Q2-A〕`webhook.max_pending`（默认 10000，test 1000；1–1000000）。`LogValue`、`config.yaml` 的中文说明、`TestBuiltInProfiles` 的三个 profile、`TestValidateReportsEveryInvalidKey` 照改。`BS/app_test.go` 的 `testConfig`：`DisableAfter: time.Minute`、`RelinkInterval: time.Hour`（与别的周期任务一样，快的那一个由各世界自己设，re-106 I4）、〔Q2-A〕`MaxPending: 1000`。
  - 领域：`Webhook.FailingSince *time.Time`；`Enable`（PATCH 打开、换密钥之后重新启用）连同 `ConsecutiveFailures` 一起清空它；〔Q2-A〕`DisabledBacklog`。
  - 存储：`RecordFailure(ctx, id, at time.Time, after time.Duration)` 改为一条 UPDATE——`consecutive_failures + 1`、`failing_since = coalesce(failing_since, at)`；`at − coalesce(failing_since, at) >= after` 且仍启用即同一条语句里停用、原因 `failures`；已停用的不改原因（P2c 的规则）；系统的写不碰 `updated_at`、`updated_by_id`（P2c R9，本段新的几列的写都照此）；`ClearFailures` 清两列、只在 `consecutive_failures <> 0` 时写；`HookForDelivery`、`ListWebhooks`、`FindWebhook`、`LockWebhook`、`InsertWebhook`、`UpdateWebhook`、`RegenerateWebhookSecret` 读写 `failing_since`；`Change`、`NewSecret` 加它。
  - P2c 的 worker（T8 换掉之前仍在用）：`deliver.go` 的 `count()` 改为每一次失败（非 2xx、超时、连不上、被挡）都计、ping 不计、成功清零；`DeliverDeps.DisableAfter` 是时长，计时取业务时钟（R13）。
  - e2e 只改说明（不改断言与条数）：`e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的头注释（`:16-18`，重试由补链在 1 秒之后开）与 `:249`（“failed nothing”改为“失败的那一次计过、成功清零”）；`:254` 的断言 `{ is_active: true, consecutive_failures: 0 }` 照成立。
  - 契约〔Q1-A〕：`api/modules/webhook.yaml` 的 `Webhook` 与 `WebhookWithSecret` 加只读、必有、可空的 `failing_since`（date-time）；`consecutive_failures` 的说明改为“连续失败的请求数，任一次成功清零”；`WebhookDisabledReason` 的 `failures` 改为“持续失败到 `webhook.disable_after` 没有一次成功”（〔Q2-A〕加 `backlog`：待投的投递积到 `webhook.max_pending`）；`make gen`（`api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go`、`schema.gen.ts`），`adapter/http/convert.go` 映射。〔Q1-B〕只改两句说明，`failing_since` 不出契约。
- **格**：迁移（`MIG/webhook_schema_test.go` 加这一列与 CHECK 的两个反例：有失败没有时刻、有时刻没有失败；`MIG/trigram_schema_test.go` 56 → 57）。存储（新文件 `WH/adapter/postgres/failures_test.go`，替换 `deliveries_test.go` 里按次数的那几格；`deliveries_test.go` 362 行）：第一次失败记 `failing_since`、不停用；窗口内再失败只加一；恰到窗口停用为 `failures`；已停用的原因不变；成功清两列、为零时不写（`xmin` 不变）；CHECK 的“有失败必有时刻”在 PATCH、换密钥之后照成立。用例（`deliver_test.go`）：中间的一次失败也计（P2c 只在最后一次计）、ping 不计、被挡计一次并结束。领域、P2b 的 `update_webhook_test.go`、`regenerate_secret_test.go` 的期望加 `FailingSince`（记“改已有测试”）。组合：`BS/webhook_retry_test.go` 的 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff` 改写为按时间：世界的 `disable_after` 3 秒，一个答 500 的接收端，连续失败 3 秒之后的那一次失败即停用、原因 `failures`、`failing_since` 是第一次失败的业务时刻；一次成功清零；PATCH 打开清零（名字不改；记“改已有测试”）。

### 2.4 待投表与链的列（`D:229-231`、`:238-240`；T4）

- **`MIG/sql/00058_webhook_webhook_deliveries.sql`**：`id uuid PRIMARY KEY`（投递 id，`X-Nerve-Delivery`）；`webhook_id uuid NOT NULL REFERENCES webhooks ON DELETE CASCADE`；`event_id uuid NOT NULL`、`event_type text NOT NULL`、`occurred_at timestamptz NOT NULL`、`actor_id uuid`（不是外键：行活不过一次停用的时长，账户从不物理删除；不给 `users` 加入向的键）；`resource_kind text`、`resource_id uuid`（ping 两者都空，别的两者都有，`resource_kind` 是五类之一，CHECK）；`changes jsonb NOT NULL`（ping 是 `[]`）；`ping boolean NOT NULL`；`attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0)`；`next_attempt_at timestamptz NOT NULL`。索引 `webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx ON (webhook_id, ping DESC, next_attempt_at, id)`（选头；以 `webhook_id` 开头，也是这条连带外键的不带条件的索引），部分唯一 `webhook_deliveries_webhook_id_ping_key ON (webhook_id) WHERE ping`（R10）。没有 `workspace_id`、`deleted_at` 与审计列（`D:231`）。同一个迁移给 `webhooks` 加链的两列（它们是待投表的调度状态，与表同生同灭）：`draining boolean NOT NULL DEFAULT false`（有一个活的排干任务）、`wake_at timestamptz`（不在 `draining` 时，最早一行的到期时刻；运行时钟）；CHECK `webhooks_wake_at_check`（`NOT (draining AND wake_at IS NOT NULL)`）；部分索引 `webhooks_wake_at_idx ON webhooks (wake_at) WHERE wake_at IS NOT NULL`（补链）。〔Q2-A〕`webhooks_disabled_reason_check` 与 `webhooks_active_reason_check` 换成认四值（加 `backlog`）。名字照 `<表>_<列>_idx`、`_key`、`_check` 的惯例；Down 反过来。
- **授权**：`deploy/runtime-grants.sql` 加 `GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_deliveries TO nerve_runtime;`。`server/sqlc.yaml` 的 webhook 一段加这个迁移；`make gen-go` 之后 `WH/adapter/postgres/gen/models.go` 多 `WebhookDelivery` 与 `Webhook` 的两列（既有的查询都列明了列，不变）。
- **删除守卫**（R15）：`BS/workspace_deletion_catalog_test.go` 的 `keysTo` 把 P2c 的窄例外由一张表扩为恰好两张：`webhook_logs`、`webhook_deliveries` 各自只在端点恰是 `<表>.webhook_id → webhooks.id`（`ON DELETE CASCADE`）与 `webhooks.workspace_id → workspaces.id` 时从未盖章的表里去掉、不进盖章的键；`TestKeysRequireExactWebhookLogEndpoints` 的六格对两张表各跑一遍（名字不改，说明写两张表；记“改已有测试”）。别的未知路径照旧失败。
- **格**：新文件 `MIG/webhook_deliveries_schema_test.go`（名字、每个 CHECK 的反例、部分唯一的两个 ping、`ON DELETE CASCADE`）；`MIG/webhook_schema_test.go` 加两列与 CHECK 的反例（〔Q2-A〕`backlog` 收、别的拒）；`MIG/schema_test.go` 的名字表加 `webhookDeliveryNames`；`MIG/trigram_schema_test.go` 57 → 58、表名单加 `webhook_deliveries`、`Down` 的起点。自动覆盖、不改：`TestPurgeCatalogCoversTablesAndIncomingKeys`（表仍 38，`webhooks` 的入向多一条 `CASCADE`）、`MIG/purge_indexes_test.go`、`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestSQLCSchemaScope`、e2e 的 `catalog.ts`（`workspaceTables` 不收它）。

### 2.5 链的存储（`D:127`；T5）

全部在 `WH/adapter/postgres`，经 sqlc；新的查询放 `queries/chains.sql`，`app/ports.go` 加端口 `Chains`（下面的方法），由 `postgresadapter.Store` 实现（编译期断言）。时刻都由调用方给（R13）。

- `ActiveHooks`（P2c 的）不改、不加锁：栅栏靠插行时外键的检查取的 `FOR KEY SHARE`（R2）——显式地锁这个工作区所有启用着的 Webhook，会把没有订阅这一类的也锁上，每次写多写一批行锁。
- `InsertDeliveries(ctx, []app.PendingDelivery)`：一条 `unnest` 的批量插入，`ping` 假、`attempts` 0、`next_attempt_at` 是调用方给的运行时刻。
- `StartChains(ctx, webhookIDs) ([]app.Chain, error)`：`UPDATE webhooks SET draining = true, wake_at = NULL WHERE id IN (SELECT id FROM webhooks WHERE id = ANY($1) AND NOT draining ORDER BY id FOR NO KEY UPDATE) RETURNING id, workspace_id`——按 id 的次序取行锁（R17），只答这次开了的；两个同时开同一条的，后一个等行锁、重判 `NOT draining` 而答空（R2）。
- `EnqueuePing(ctx, d) (id uuid.UUID, err error)`：`INSERT … ping true … ON CONFLICT (webhook_id) WHERE ping DO NOTHING RETURNING id`，冲突则读已在的那一行的 id（R10）。
- `Head(ctx, webhookID, now) (row, found, err)`：`WHERE webhook_id = $1 AND (ping OR next_attempt_at <= $2) ORDER BY ping DESC, next_attempt_at, id LIMIT 1`（R4）；`EXPLAIN` 走选头的索引。
- `Finish(ctx, id)`（删一行：投到、放弃、读不到、这一类关掉）；`Reschedule(ctx, id, at)`（`attempts + 1`、`next_attempt_at = at`）；`EndDeliveries(ctx, webhookID, withPing bool, batch int) (int, error)`（删这个 Webhook 至多 `batch` 行，`withPing` 假时留着 ping：Webhook 停用着仍要发 ping，R8）。
- `EndIfIdle(ctx, webhookID, now) (more bool, err error)`——收尾，调用方给的事务里三步：① `SELECT … FROM webhooks WHERE id = $1 FOR UPDATE`（栅栏：等每个插了行、外键的检查锁着这一行而还没提交的写与持 `FOR UPDATE` 的 ping，R2；行已物理清理即答 `false`、什么也不写）；② 新的一条语句读这个 Webhook 的行：有 ping 或到期的答 `true`（链继续）；③ 否则 `UPDATE webhooks SET draining = false, wake_at = <最早一行的 next_attempt_at，没有行则空>`，答 `false`。
- `DueChains(ctx, now, batch) ([]app.Chain, error)`（补链）：`UPDATE webhooks SET draining = true, wake_at = NULL WHERE id IN (SELECT id FROM webhooks WHERE NOT draining AND wake_at <= $1 ORDER BY wake_at LIMIT $2 FOR NO KEY UPDATE SKIP LOCKED) RETURNING id, workspace_id`；`EXPLAIN` 走 `webhooks_wake_at_idx`。
- `DropDeliveries(ctx, batch) (int, error)`（总开关关着）：`WITH doomed AS MATERIALIZED (SELECT id FROM webhook_deliveries ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED) DELETE …`。
- 〔Q2-A〕`PendingAtLeast(ctx, webhookID, n) (bool, error)`：`SELECT count(*) >= $2 FROM (SELECT 1 FROM webhook_deliveries WHERE webhook_id = $1 LIMIT $2) t`（扫至多 n 个索引项）；`Disable` 加原因 `backlog`（带判定所依的事实：仍启用）。
- **格**（新文件 `chains_test.go`）：两条连接的**栅栏**——A 在事务里 `InsertDeliveries` 一行、不提交，B 的 `EndIfIdle` 在 `pg_stat_activity` 里等锁（不靠计时），A 提交之后 B 答 `true`、`draining` 仍真；ping 一支同理（A 以 `LockWebhook` 的 `FOR UPDATE`）。**只开一次**——A、B 两个事务同时 `StartChains` 同一个 Webhook，恰一个答它；A 回滚则 B 答它。**锁序**——`StartChains` 的 `EXPLAIN (FORMAT JSON)`：`LockRows` 之下是按 `id` 升序的 `Sort` 或 `webhooks_pkey` 的正向扫描。只有未来的行时 `EndIfIdle` 结束并记最早的时刻；没有行时 `wake_at` 空；`DueChains` 只取 `wake_at` 已到、不在 `draining` 的，另一条连接锁着的跳过；选头的次序（ping、到期时刻、id，未到期的不选）；`Reschedule`、`Finish`、`EndDeliveries` 留 ping；`EnqueuePing` 合并；`DropDeliveries` 一批至多 `batch`；三个 `EXPLAIN`；〔Q2-A〕`PendingAtLeast` 的两侧。

### 2.6 补链（`D:127`、`:125`；T6）

- `WH/app/relink.go` 的 `Relink.Execute(ctx)`：总开关开着——一个事务里 `DueChains(运行时刻, 1000)`，为答到的每条链排一个 `webhook.drain`（`Drains.Enqueue`，同一事务；多于 1000 条的下一次再开）；关着——在池上反复 `DropDeliveries(1000)`，到删光或用完 10 秒（R11）。都不读资源、不发、不写记录。
- `WH/app/ports.go` 加 `Drains`（`Enqueue(ctx, []Chain) error`）与 `Chain{WebhookID, WorkspaceID uuid.UUID}`。
- `WH/adapter/river/drain_args.go`：`DrainArgs{WebhookID, WorkspaceID}`（`Kind() = "webhook.drain"`，`InsertOpts` 的队列 `webhook`、`MaxAttempts` 是 `math.MaxInt16`，R12）与 `Drains`（以 `Inserter.InsertManyTx` 在调用方的事务里一次插入）；`WH/adapter/river/relink.go`：`RelinkArgs`（`Kind() = "webhook.relink"`）、周期任务（`periodic` 队列、`RunOnStart`、间隔 `webhook.relink_interval`、周期 ID 即类型）与它的 worker（`Timeout` 30 秒）。`webhook.drain` 的 worker 与 `EnqueuedKinds` 的登记在 T8（R16 的过渡：T6 到 T8 之间 P2c 的路上没有一个 Webhook 有 `wake_at`，补链什么也不排）。
- `WH/module.go`：`Deps.RelinkInterval`；`Jobs()` 加补链的周期任务。`BS/app_modules.go` 给它。
- **启动任务的名单**（`webhook.relink` 是第 8 个随启动跑一次的周期任务，re-106 I4 的先例）：`BS/all_periodic_jobs_test.go` 7 → 8 行（加 `relink` 一列与 `relink repeats` 一行）；`BS/issue_draft_publish_test.go` 的 `publishSnapshot` 与 `BS/issue_world_test.go` 的 `waitForStartupRuns` 各加它；`BS/runtime_role_test.go:277` 的等待加它（记“改已有测试”）。别处没有周期任务的名单（`git grep -n "expire_logs" -- server/internal/bootstrap` 起草时核过：上面四个文件、`app_test.go` 的间隔与 `expire_logs.go` 自己）。
- **格**：用例单测（假的端口）：开着时只为答到的链排任务、一个事务；关着时删、不开链；没有到期的什么也不做。适配器的格：参数、队列、`MaxAttempts`、周期任务的定义（队列、`RunOnStart`、间隔取配置）。

### 2.7 排干的一步（`D:127`、`:128-133`；T7，用例，先不接线）

`WH/app/drain.go` 的 `Drain.Step(ctx, webhookID, workspaceID) (Outcome, error)`，三种答法：`More`（还有到期的行：worker `JobSnooze(0)`）、`Later`（这个工作区的在途位满了：worker snooze 1 秒）、`Done`（链已收尾：worker 完成）。一步：

1. 总开关关着：`EndDeliveries(webhook, true, 1000)`；删了满一批答 `More`，否则 `EndIfIdle` 收尾（R11）。
2. 取这个工作区的在途位（端口 `WorkspaceSlots`，T8 的进程内 `Limiter` 实现它，至多 `max(1, jobs.webhook_workers − 1)`，R5），取不到答 `Later`、什么也不读；取到即 `defer` 放还（出错、超时、panic 都放，re-106 m4）。
3. 事务①（webhook 的 `Tx`，READ COMMITTED）：`HookForDelivery`；行已物理清理：答 `Done`。`Head(webhook, 运行时刻)`；没有头一行：在同一事务里 `EndIfIdle`，答 `More` 或 `Done`。Webhook 已删：`EndDeliveries(…, true, …)`；停用着而头一行不是 ping：`EndDeliveries(…, false, …)`（R8）；这一类关掉（不是 ping）：`Finish` 这一行；三者都不发请求、不写记录，答 `More`。所有者不再是管理员、解不开密钥：照 P2c 停用（带判定所依的事实，re-106 m5），答 `More`（下一步看到停用，结束这条链的行）。〔Q2-A〕待投行数到 `webhook.max_pending`：`Disable(backlog)`，答 `More`。提交。
4. 渲染（webhook 的 `ReadTx`，事务①提交之后；ping 不渲染）：读不到即 `Finish`、不写记录，答 `More`；已删照 P2c 组 `data`。
5. 事务之外：签名、经 Webhook 的出站实例 POST（照 P2c，`X-Nerve-Delivery` 是这一行的 id，重试不变）。
6. 事务③：`InsertLog`（所有者是事务①读到、渲染所用的那一位，第几次是 `attempts + 1`，照 P2c 规整接收端的列）；成功：`Finish`、`ClearFailures`（ping 不清）；失败：ping、被挡或这是第 `MaxAttempts(配置的间隔)` 次即 `Finish`（放弃），否则 `Reschedule(运行时刻 + RetryDelay)`；不是 ping 即 `RecordFailure(业务时刻, disable_after)`（R7）。
7. 还有到期的行答 `More`，否则开一个事务 `EndIfIdle`，答 `More` 或 `Done`。

`DrainDeps`：`Store`（`DrainStore`：P2c 的 `DeliveryStore` 与 T5 的 `Chains`）、`Authorizer`、`Sealer`、`Renderer`、`Poster`、`Slots`（`WorkspaceSlots`）、`Tx`、`ReadTx`、`Clock`（业务）、`RuntimeNow`、`NewID`、`Enabled`、`RetryDelays`、`DisableAfter`、`Version`（〔Q2-A〕`MaxPending`）。P2c 的三段（`recheck`、`render`、`send`、`record` 的规整与所有者）照搬到这里，`deliver.go` 在 T8 删（T7 到 T8 之间两份并存，R16）。

- **格**（`drain_test.go`，新的假件放 `drain_fakes_test.go`）：每种答法与每种结束的行（开关、在途位、无头、已删、停用而非 ping、停用而是 ping、类关掉、降级、解不开、读不到、〔Q2-A〕积压）各不发请求、不写记录；调用序列：事务①、提交、`ReadTx` 里渲染、事务外 `Post`、事务③，收尾的 `EndIfIdle` 在事务里；2xx 结束这一行并清零；500 改期、计一次；第 `MaxAttempts` 次失败结束；被挡结束并计；ping 不计不清、停用着照发；`Post` 期间换了所有者，记录仍归渲染时的那位（re-106 I1）；`Poster`、`Renderer` panic 之后在途位放还。

### 2.8 换上链（`D:124-127`、`:183`；T8）

- **订阅者**（`WH/app/enqueue_deliveries.go` 重写）：`NewEnqueueDeliveries(hooks ActiveHooks, chains Chains, drains Drains, enabled bool, newID func() uuid.UUID, runtimeNow func() time.Time)`，名、类型与 `HandleAll` 不变。开关关着什么也不做；映射与合并照 P2c；每个工作区一次 `ActiveHooks`（不加锁）；对每个外部事件、每个订阅了那一类的 Webhook 一行（投递 id 新取 UUIDv7、`next_attempt_at` 是运行时刻）；一次 `InsertDeliveries`；对这些行涉及的 Webhook 一次 `StartChains`，为答到的链一次 `Drains.Enqueue`。优先级不再分（R6）。
- **ping**（`WH/app/ping.go`）：判定与锁照 P2c（工作区 `FOR SHARE`、Webhook `FOR UPDATE`）；锁下 `EnqueuePing`；新插的再 `StartChains` 与 `Drains.Enqueue`；答这个投递 id（合并时是已在的那一个，R10）。
- **worker**（`WH/adapter/river/drain_worker.go`）：`Work` 调 `Drain.Step`，`More` → `river.JobSnooze(0)`，`Later` → `river.JobSnooze(1 秒 × (1 + 0.2 × 抖动))`，`Done` → `nil`，出错 → 原样返回；`NextRetry` 是 min(2^(attempt−1) 秒, 60 秒)（不 panic，越界取封顶）；`Timeout` 30 秒。`webhook.Jobs()` 是排干的 worker 与补链的周期任务，`EnqueuedKinds()` 只有 `webhook.drain`。
- **限流器**（`WH/app/limiter.go`）：只剩按工作区一层，`Take(workspaceID)`。
- **删去**（R16，读者以 `git grep -n` 前后各记一次）：`WH/app/deliver.go`、`deliver_test.go`、`deliver_fakes_test.go`；`WH/adapter/river/args.go`、`enqueue.go`、`enqueue_test.go`、`deliver_worker.go`、`deliver_worker_test.go`、`ping_worker.go`、`ping_worker_test.go`；`domain.SnoozeDelay` 与它的格；`nervePriority`；`webhook.Enqueueing.MaxAttempts` 与 `webhook.MaxAttempts`；`app.Deliveries`、`app.Pings`；`Inserter.InsertTx`（webhook 的接口里没了用者；bootstrap 的 `jobInserter` 照旧给别的模块）。
- **接线**：`WH/module.go`（`Deps`、`New`、`Jobs`、`EnqueuedKinds`）；`WH/module_events.go`（`Enqueueing{Enabled bool; RuntimeNow func() time.Time}`，去掉 `MaxAttempts`；`Subscribers` 的签名不变，以 `Drains(inserter)` 组订阅者）；`BS/app_modules.go`、`BS/app_ports.go`（`Enqueueing` 给开关与 `time.Now`）。`BS/event_subscribers_test.go`（`webhook.Enqueueing{}`）与 `BS/issue_project_deletion_jobs_test.go`（`testEnqueueing(t)`）的调用照编译、不改。
- **P2c 组合测试的改写**（只改依赖 River 任务的那部分，所守的性质不变；每个记“改已有测试”）：
  - `BS/webhook_enqueue_test.go`：`TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction` 改为 `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction`（接收端扣住第一个请求，第二个写的那一行在表里可读：各列照 §2.4、这条链恰一个 `webhook.drain`；被拒的发布连同行与开链一同回滚；自动归档的行 `actor_id` 为空，不再有优先级）；`TestWebhookEnqueueNothingWithTheSwitchOff` 改读 `webhook_deliveries`。
  - `BS/webhook_blackhole_test.go`：留 ①（一个黑洞只占一个 worker、请求期间不持连接；超时的重试由补链开，世界的 `relink_interval` 1 秒），删去 ②③（它们守的是 P2c 的工作区位与退避，P2d 由 T9 的格接过）。
  - `BS/webhook_ping_test.go`、`BS/webhook_outbound_wiring_test.go`（被挡：一行记录、这一行结束、没有请求到达、计一次；总开关关着：待投的行不读、不发、不写即删去）、`BS/permission_matrix_webhook_test.go` 的 ping 一格的 `check`（答的投递 id 在 `webhook_deliveries` 或 `webhook_logs` 里；所有者不变；净 0 行，文件恰 400 行）。
  - 帮手：`BS/webhook_delivery_test.go` 的 `awaitCompleted`（等这个 Webhook 至少有一行记录、没有待投行、不在 `draining`）与 `TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck` 直接构造的 `webhookapp.NewDeliver` 与 `NewLimiter`（`:280-283`，改为 `NewDrain`，先以 SQL 插一行待投、开链）；`BS/webhook_enqueue_test.go` 的 `testEnqueueing`（去掉 `MaxAttempts`）；`BS/webhook_retry_test.go` 的 `hookJobs`、`awaitJobs`、`usedUp`（改读待投行与记录）与 `retryWorld`（`webhook.relink_interval` 1 秒：`testConfig` 是一小时，等重试到期的链由补链开，要重试的世界自己设，同 re-106 I4 的做法）；`BS/webhook_blackhole_test.go` 的世界同样设 1 秒；`BS/webhook_cascades_test.go`、`BS/webhook_visibility_test.go` 里读 `river_job` 参数的几处改读记录与待投行。只调 `awaitCompleted` 的组合测试（`external_types`、`owner`、`deliveries_owner`、`payload_leaks`）不改。
- **守卫**：`TestTheAppsEventSubscribers` 的第 15 行不变（名、`all`、30 种）；目录守卫照过。

### 2.9 链的组合测试（`D:127`、`:131`、`:183`；T9）

`httptest` 的接收端起在 `127.0.0.1`；不 sleep 等结果（轮询带时限）；等满 `postLimit` 的黑洞在断言之后由接收端关掉连接（re-106 m10）；积压的行以 SQL 直接插（行的形状照 `InsertDeliveries`），再以一次写或补链开链。

- **`BS/webhook_backlog_test.go`**：`TestWebhookABacklogDelaysOnlyItsOwnWebhook`——acme 的 5 个 Webhook（test 的上限）各指一个黑洞、各积 200 行到期的（共 1000 行）；等 4 个黑洞在途（按工作区的上限 4）；beta 一个答 200 的 Webhook：beta 的一次写与一次自动归档（nerve 自己的写）各在 3 秒之内送到（R5 的上界：(5 − 4) × 0.1 秒 ÷ 1 加它自己那次尝试，余量给慢 runner）；River 里 acme 的 `webhook.drain` 恰 5 个。〔Q2-A〕`TestWebhookBacklogPastTheCapTurnsItOff`——`max_pending` 50，积 60 行：停用为 `backlog`、待投的行全部结束、没有新的请求。
- **`BS/webhook_chain_test.go`**：`TestWebhookChainIsOneDrainPerWebhook`——20 个并发的写打同一个 Webhook（接收端每次 200 毫秒）：每 20 毫秒采样，这个 Webhook 未结束的 `webhook.drain` 至多 1 个、`draining` 与它一致；静下来之后没有待投行、不在 `draining`、每个写恰一行记录。`TestWebhookChainLeavesNoRowBehind`——写成阵、阵间的空隙落在收尾附近（固定的种子），全程采样“有待投行的 Webhook 要么 `draining`、要么 `wake_at` 不晚于最早一行”，最后一阵之后全部送到（不变式的接线一级的观察；确定性的守卫是 T5 的栅栏格）。
- **`BS/webhook_disable_test.go`**：`TestWebhookFailingForTheWindowTurnsItOffWhileBusy`——`disable_after` 3 秒，接收端每次答 500，每 200 毫秒一次写：第一次失败之后 3 秒的下一次失败即停用（读 `failing_since` 与停用的业务时刻，相差 ≥ 3 秒、< 3 秒 + 2 秒），停用之后待投的行全部结束、此后没有新的请求；PATCH 打开清零 `failing_since`。
- **`BS/webhook_due_test.go`**：`TestWebhookARetryWaitsWithoutHoldingTheDueOnes`——`retry_delays` 一个 1 小时：第一行答 500 之后改期到一小时后，第二个写的行即刻送到；链已收尾（`wake_at` 是一小时后）；以 SQL 把第一行的 `next_attempt_at` 与这个 Webhook 的 `wake_at` 拨到现在，补链（1 秒）开链、它送到（第 2 次）。`TestWebhookPingGoesFirstAndOnce`——接收端每次 300 毫秒，积 20 行；ping 在至多 2 个请求之内到达；第一个 ping 还待投时再 ping 一次：答同一个投递 id、只一个 ping 请求。
- 落路与余量：`t9-go-list`、`t9-webhook-json`（同 T2 的 `t2-webhook-json`）、`L/t9-buckets.md`，当场以 `L/t12-margin.py L/t2-webhook-json.log L/t9-webhook-json.log` 重算三路，过八成即停下报告。

### 2.10 写入基准之后、P2c 两个探针的重跑、文档与检查点 1（T10，主控）

- **写入基准之后**：照 P2c T15 的做法，在基线 `40e67537` 的临时 detached worktree 与分支交替各跑两次（`t10-bench-base-1`、`-branch-1`、`-base-2`、`-branch-2`）；分支的 (i) 或 (ii) 的 p95 在两对里都高过同一对基线的 1.3 倍即停下查、报告。
- **P2c 的两个探针在 P2d 上重跑**（拷 `A/probes/zz_probe_pool_wait_test.go`、`zz_probe_auto_disable_test.go`，把读 `river_job` 的几处改为读待投行与链，场景不动，跑完删）：池的等待（6 个黑洞、60 个 PATCH 之后另一个工作区的投递要多久；P2c 是 26.28 秒）；自动停用（test 配置、`disable_after` 改为 30 秒，每 60、10、2 秒一次写；P2c 是 260.1 秒停用与两档 660 秒内不停用）。只记录、不设线，进 `SR` §4.7，交负责人知情。
- **文档**：`docs/v0/plane-diff.md` 二·按表加 `webhook_deliveries` 一行，四·行为的“Webhook 的投递与负载（M8/P2c）”一行（`:338`）改写调度、停用与 ping 的半句；`D:520` 照进度改；`SR` §1–§8（§7 照本 spec §5）。
- **检查点 1 与分支 CI 2**：照 §2.11。

### 2.11 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；`L/pages.txt` 为空（页面不变，e2e 不加条数）；快核 `L/cp1-quick.sh`（基线 `40e67537`）：`<p>-default-list` 608；`<p>-e2e-scope`（`e2e/` 恰改 `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 一个，T3 的两处说明）；`<p>-web-scope`（恰 `web/packages/api-client/src/schema.gen.ts` 一个：T3 契约的说明与〔Q1-A〕的字段）；`<p>-ci-scope`（`.github`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不变）。
- **检查点与 CI**：0（T2 之后）；本机三路（T8 之后，主控）；分支 CI 1（T9 之后）；1（T10）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；`failing_since` 与停用的判定相对业务时钟，`next_attempt_at` 与 `wake_at` 相对运行时钟、以注入的 1 秒间隔与以 SQL 拨到“现在”来测。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（组合测试只用 `127.0.0.1`）；别的红先查根因。
- **CI 的余量**（照 P1b 阶段记录的算法：样本 × 1.27–1.30、增量 × 1.30；主控 2026-12-07 另要以 P2c 最高的样本为底再算一遍）。P2c 的四次 CI（分支 CI 1、2，最终分支 CI，main CI，都在映像 20261129.29.1）里 bootstrap 最快的是 289.159 / 552.574 / 520.902 秒，最慢的是 312.320 / 753.953 / 601.799 秒（main CI 的第 1 路 = go test 20 分钟的 62.8%，作业 817 秒 = 25 分钟的 54.5%）。本段对各路的增量（起草的估计，新名字的桶以 `printf %s <名> | cksum` 算过，`cuts=(0 24 60 100)`）：第 0 路加 `TestWebhookChainLeavesNoRowBehind`（桶 20，约 3 秒）、改写的两格约 −2 秒，约 +1 秒，另加 webhook 模块新的包测试约 20–40 秒（只在第 0 路的作业）；第 1 路加 `TestWebhookABacklogDelaysOnlyItsOwnWebhook`（32，约 4–6 秒）、`TestWebhookARetryWaitsWithoutHoldingTheDueOnes`（42，约 3 秒）、〔Q2-A〕`TestWebhookBacklogPastTheCapTurnsItOff`（41，约 2 秒），`TestAllPeriodicJobsRun` 多一行（51，约 +2.5 秒），`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（33）改写约 +1.5 秒，删去 `…OneJobPerDelivery…`（25，−0.3 秒），约 +13–15 秒；第 2 路加 `TestWebhookChainIsOneDrainPerWebhook`（76，约 2 秒）、`…OneRowPerDelivery…`（98，0.4 秒）、`TestWebhookFailingForTheWindowTurnsItOffWhileBusy`（88，约 4–6 秒）、`TestWebhookPingGoesFirstAndOnce`（81，约 2 秒），删去 ②（89，−0.6 秒）、③（76，−10.4 秒），约 −1 秒（新的四个约 +9–10 秒，删去的两个 −11 秒）。**第 1 路**：最快 552.574 × 1.27–1.30 = 702–718 秒，加 15 × 1.30 → 约 721–738 秒（60.1–61.5%）；以最高的样本 753.953 秒为底、增量照它对最快的比 1.364 放大 → 约 774 秒（64.5%）；作业 817 + 20 → 约 837 秒（55.8%）。**第 0 路**：bootstrap 至多约 380 秒（31.7%）；作业 637 × 1.30 + (3 + 40) × 1.30 → 约 884 秒（58.9%）。**第 2 路**：bootstrap 至多约 677 秒（56.4%，以最慢的 601.799 为底约 600 秒）；作业约 751 秒（50.1%）。e2e 与 web 不变（e2e (2) 的三条故事里重试的那一条多至多一个补链的间隔）。以上三路的数由 `L/t12-margin.py`（起草时已换成 P2c 四次 CI 的样本，读 T2 与 T9 的同一条 `-json` 命令的两份日志，新增、删去与改写的测试都算）以起草的估计跑过一遍，相符。都在八成之下；T9 量完新测试当场重算，过八成即停下、写成负责人的问题，不自行改切点、期限或作业结构。
- **受影响的旧测试与测试一侧的入口（总表）**：

| 处 | 改法 | Task |
|---|---|---|
| `MIG/webhook_schema_test.go`、`trigram_schema_test.go` | `failing_since` 与它的 CHECK、56 → 57 | T3 |
| `PF/config/webhook_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）、`server/configs/embed_test.go` | `disable_after` 的类型、两个新键 | T3 |
| `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 的两处说明 | 只改注释，断言与条数不变 | T3 |
| `BS/app_test.go` 的 `testConfig` | `DisableAfter`、`RelinkInterval`（`time.Hour`）、〔Q2-A〕`MaxPending` | T3 |
| `WH/domain/webhook_test.go`、`WH/app/update_webhook_test.go`、`regenerate_secret_test.go`、`ping_test.go`、`WH/adapter/postgres/webhooks_test.go`、`deliveries_test.go`、`WH/adapter/http/handler_test.go`、`BS/webhook_management_test.go`（`:221`、`:269` 种 `consecutive_failures` 的 SQL 同时种 `failing_since`，清零的格加它为空）、`BS/webhook_ping_test.go`（`:38` 同理） | `FailingSince` 的期望；`RecordFailure` 的格改为按时间 | T3 |
| `WH/app/deliver_test.go` | 中间的失败也计（T8 删去） | T3 |
| `BS/webhook_retry_test.go` 的 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`、`BS/webhook_delivery_test.go:283` 的 `DisableAfter` | 按时间 | T3 |
| `MIG/schema_test.go`、`trigram_schema_test.go`、`webhook_schema_test.go` | 名字、57 → 58、表名单、两列与 CHECK | T4 |
| `BS/workspace_deletion_catalog_test.go` 的 `keysTo` 与 `TestKeysRequireExactWebhookLogEndpoints` | 例外扩到恰好两张表，六格各跑两遍 | T4 |
| `BS/all_periodic_jobs_test.go`、`issue_draft_publish_test.go` 的 `publishSnapshot`、`issue_world_test.go` 的 `waitForStartupRuns`、`runtime_role_test.go:277` | 加 `webhook.relink`；7 → 8 行 | T6 |
| `WH/app/enqueue_deliveries_test.go`、`ping_test.go`、`ping_fakes_test.go`、`limiter_test.go`、`domain/retry_test.go` | 订阅者插行与开链、ping 落成行、只按工作区、删 `SnoozeDelay` 的格 | T8 |
| `WH/app/deliver_test.go`、`deliver_fakes_test.go`、`WH/adapter/river/enqueue_test.go`、`deliver_worker_test.go`、`ping_worker_test.go` | 删去（`drain_test.go`、`drain_worker_test.go` 接过） | T8 |
| `BS/webhook_enqueue_test.go`、`webhook_blackhole_test.go`（删 ②③）、`webhook_ping_test.go`、`webhook_outbound_wiring_test.go`、`permission_matrix_webhook_test.go`（ping 的 `check`，净 0）、`webhook_delivery_test.go`、`webhook_retry_test.go`、`webhook_cascades_test.go`、`webhook_visibility_test.go` | 读 `river_job` 的改读待投行与记录（§2.8） | T8 |
| 自动覆盖、不改的守卫 | `TestTheAppsEventSubscribers`（第 15 行不变）、`BS/issue_project_deletion_jobs_test.go`（`webhook.Subscribers` 的签名不变）、`TestPurgeCatalogCoversTablesAndIncomingKeys`、`MIG/purge_indexes_test.go`、`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestSQLCSchemaScope`、`TestModulesRunSQLOnlyThroughSQLC`、`archtest`、`TestThePermissionMatrixCoversEveryOperation`（操作不变）、`BS/contract_test.go` 与 `apitest` 的各守卫、`BS/webhook_contract_test.go`（形状不变；〔Q1-A〕`Webhook` 多一个属性不在它钉的形状里）、只调 `awaitCompleted` 的四个组合测试、e2e 的三条 Webhook 故事与 `catalog.ts` | 各在点名的 Task 的 GREEN 里跑 |

## 3. 局部裁定

- **R1 待投表，而不是每个投递一个 River 任务**：比过四种。(a) P2c 的做法：每个投递一个任务、进程内取不到位即 snooze——到期的任务数等于投递数，River 只能逐个取出再放回（`RV` 的取任务严格按 `priority, scheduled_at, id`，`FetchCooldown` 100 毫秒，`client.go:46`），这就是重要 1。(b) River 的唯一任务按 Webhook 唯一：唯一只允许一个任务，装不下积压，插不进的投递会丢。(c) 每个 Webhook 一个 River 队列（运行时 `Queues().Add`）：每个队列一个生产者轮询，几千个 Webhook 就几千个轮询；删 Webhook 要删队列。(d) River Pro 的按键并发上限：不是开源版，不加依赖。待投表让 River 里到期的任务数以 Webhook 数为界，积压只是表里的行（索引上的范围），选头、改期、结束都是一条带索引的语句；投递的重试由我们改期这一行，不再经 River 的 `NextRetry`。代价：一张新表与它的删除守卫、授权；写的路上多一次批量插入（P2c 也是一次 `InsertManyFastTx`，数目相同）。
- **R2 链的开与收尾**：`webhooks` 行上的 `draining` 与 `wake_at`（不另建链表：收尾的栅栏本来就在这一行上，另建表要多一套删除守卫与授权）。不变式见 `D:127`。开链：`UPDATE … SET draining = true WHERE id IN (SELECT … AND NOT draining ORDER BY id FOR NO KEY UPDATE) RETURNING`，只为答到的排任务，同一事务——两个同时开的，后一个等前一个的行锁、在新版本上重判 `NOT draining` 而落空（T2 的探针核 EvalPlanQual）。收尾：排干任务在一个事务里先取这一行 `FOR UPDATE`，再以新的一条语句看有没有 ping 或到期的行，没有才清 `draining`。每个插行的写都在提交之前持着这一行的 `FOR KEY SHARE`（插入 `webhook_deliveries` 时外键的检查取的，不另加锁；外键由 T4 的迁移测试钉住），ping 持 `FOR UPDATE`，两者都与 `FOR UPDATE` 冲突：收尾要么在写提交之后拿到锁、READ COMMITTED 的下一条语句看得见它的行而不收尾；要么在写之前收完（提交），写的外键与开链等它提交之后在新版本上看到 `NOT draining` 而开链。不取 River 的唯一任务：`UniqueOpts.ByState` 必含 `available`、`pending`、`running`、`scheduled`（`RV/insert_opts.go:200-205`、`:244-249`），正在收尾、还是 `running` 的任务挡住新的插入，正是要堵的窗口；而 `InsertManyFastTx`（平台的批量插入，`PF/jobs/inserter.go`）遇唯一冲突整批失败。不取建议性锁：仓库的锁都在行上（P2c T11 的 Ruling）。T2 以探针核两条连接的锁行为，T5 以确定性的格与变异守住。
- **R3 一步一次尝试，`JobSnooze(0)` 轮转**：排干任务每次被取到只做一次尝试再让出——一次 Work 里排干整个积压会独占一个工位，别的链要等它排完。snooze 不过调度间隔（5 秒）即留在 `available`、`scheduled_at` 是现在、`attempt` 减回去（`RV/internal/jobexecutor/job_executor.go:388-420`），所以它排到所有比它早到期的任务之后：到期的链按 `scheduled_at` 轮转，每条链一轮一次尝试。代价：每次尝试一次 River 的取与写回（P2c 每个投递一个任务，同样是一次），`snoozes` 元数据随尝试增长（几个字节）。
- **R4 次序与等重试的行**：选头 `ORDER BY ping DESC, next_attempt_at, id`：ping 先（R10）；首次尝试的 `next_attempt_at` 是排入的时刻、`id` 是 UUIDv7，按排入的次序；改期的行按新的到期时刻插在其间，所以一个等重试的投递不挡后面已到期的。没有到期的行时链收尾、记 `wake_at`，由补链（R11）在它到期之后至多一个间隔开链。不让链 snooze 到下一个到期的时刻：写进来的新行叫不醒它——写只看 `draining`，而“改它在 River 里的 `scheduled_at`”有 River 状态的滞后（收尾的事务提交之后、River 的完成器写回 snooze 之前，任务仍是 `running`，`JobRetry` 不碰它），要么按 Webhook 轮询、几千个失败的 Webhook 就几千次每间隔的取。补链是全实例一条带部分索引的查询。
- **R5 按工作区的在途上限与“至多等多久”**：留着、数由 `jobs.webhook_workers` 推出（`c = max(1, W − 1)`，不加配置键，同 P2c re-106 I2 (a)）；按 Webhook 的那一层由链给出，进程内的表删去。取不到位的排干任务 snooze 1 秒（加 0–20% 的抖动）：被拒的只是那个工作区有到期投递的链，至多 `webhook.max_per_workspace`（M）条，不随积压长，不必退避。**上界**：一个工作区 A 占满它的 c 个位时，另一个工作区的投递 X 前面至多排着 A 的 M − c 条到期的链（每条被取到、拒、snooze 一次，花空 worker 一次取的冷却 f = 100 毫秒，之后排到 X 之后）与别的工作区正常的链；所以 X 至多多等约 (M − c) × f ÷ (W − c)，再加它前面别的链与它自己那次尝试。默认值 W = 5、c = 4、M = 20：(20 − 4) × 0.1 ÷ 1 = 1.6 秒；test 的 M = 5：0.1 秒。**几个工作区同时占满**（K × c ≥ W）时每个工位都可能在一个慢链上，X 等它前面每条所在工作区未到上限的到期链各轮到一次：约“这些链数 ÷ W × 一次尝试（至多约 10 秒）”。它与积压的行数无关（P2c 与行数成正比），与慢的 Webhook 数成正比；写进已知限制（`D:132`、§5 给 P7b），不加机制。
- **R6 不再分优先级**：P2c 把 nerve 自己的写排在优先级 4，好让一轮自动归档的大批投递排在账户的投递之后；那是每个投递一个任务时的做法，它让系统事件在有任何到期的优先级 1 时一个也取不到（SRc §7 第 6 条）。链里同一个 Webhook 的投递先进先出，排干任务都是默认优先级：一轮自动归档只排在它那些 Webhook 自己的链里，别的 Webhook 照轮转，系统事件也不会饿死。
- **R7 按经过的时间停用**：规则见 `D:131`。计的是每一次真实请求的失败（非 2xx、超时、连不上、被挡），不是“一个投递用尽”；ping 不计不清（P2c R13 与“ping 成功也不清零”）。`failing_since` 与判定用业务时钟（它是页面上的事实，〔Q1-A〕；测试可以拨它）；`consecutive_failures` 的语义随之改为“连续失败的请求数”。默认 24 小时（test 1 分钟，按时间停用的格自己设 3 秒）：长过重试的总长 8 小时 36 分，一个晚上的故障不必管理员出手；一天封住死的 Webhook 的积压（到达速度 × 24 小时）；Plane 一次用尽即停。重试的上限不变（1 + `webhook.retry_delays` 的个数次，默认 6），用尽的那一行结束（放弃、记录留着），与停用各管各的：停用看 Webhook，用尽看投递。
- **R8 停用或删除之后的行**：链下一次走到时把这个 Webhook 的行全部结束（删去，不发、不记，一步至多 1000 行、`More` 接着删）；停用着时留 ping（停用着也可以测，`D:183`）。在那之前又启用的照发（P2c 的规则不变，只是“那之前”现在短了：有到期的行时链一直在走）；只有等重试的行、链已收尾的，等补链在它到期时开链才结束。
- **R9 积压的上界**：死的 Webhook（每次都失败）在停用之前至多积“到达速度 × `disable_after`”行：快失败的（连不上）每行至多活过重试的总长，慢失败的（黑洞，每次 10 秒）每 10 秒才走一行，积压近于到达的全部；还在成功、只是慢的接收端（每次 10 秒答 200）永不停用，积压没有界。每个 Webhook 的到达速度至多是“每份凭据每分钟 1200 次写（`ratelimit.authenticated`）× 每次写对它的投递数”。是否另设每个 Webhook 的待投上限、超了怎么办，是放弃投递的事，写成 §7 第 2 问；推荐的一支〔Q2-A〕在排干的一步里查（扫至多上限个索引项），不在写的路上数。
- **R10 ping**：排在链的最前，不排在积压后面——ping 是管理员在排查时点的，排在一个黑洞的 1000 个积压之后就失去意义；只一次、不计失败、不清零（P2c 不变）。每个 Webhook 至多一个待投的 ping（部分唯一索引），再测答已在的那一个投递 id、不另发：否则一个管理员一分钟能排 1200 个 ping，个个插在最前，挤住那个 Webhook 自己的投递（只拖它自己，但没有必要）。发起者不是所有者时，记录里看不到这一行，回答的 id 是他唯一的回执（P2c R13）。这是起草人的裁定，请预检看（§7 的告知）。
- **R11 补链与总开关**：`webhook.relink` 在 `periodic` 队列、随启动跑一次，默认每 10 秒（重试的间隔最短 1 分钟，多 10 秒无妨；test 1 秒），开着时为 `wake_at` 已到的 Webhook 开链。总开关关着：订阅者不插行，ping 答 409，排干任务删它那个 Webhook 的行再收尾，补链在池上分批删所有的待投行——恢复出来的库以开关关着起，备份那一刻排着的投递在一个补链的间隔之内删光、一个也不发；之后再开，只投新的（K15，`D:125`）。`wake_at` 可能指向已删光的行：之后的补链开的链看不到行，即刻收尾，无害。
- **R12 排干任务自己的失败**：一步里的错误（库不可用、超时）原样还给 River：River 记下、照 `NextRetry`（min(2^(attempt−1) 秒, 60 秒)）再来；`snooze` 不耗尝试，`MaxAttempts` 取 `max_attempts` 列的上限 32767（`smallint`，`RVD/migration/main/002_initial_schema.up.sql:23`，CHECK `> 0` 在 `:44`），即连续出错约 22 天才会被丢弃——链不因暂时的故障而断。进程崩溃时正在跑的排干任务由 River 一小时后救回（`RescueStuckJobsAfter`），这期间这条链停着、写不另开链（`draining` 还在）：已知限制，与 P2c 的“至少一次”同一处，写进 §5。
- **R13 时钟**：`next_attempt_at`、`wake_at` 与重试的间隔用运行时钟（同 River 的 `scheduled_at`，测试注入 1 秒的间隔）；`failing_since` 与停用的判定、记录的 `created_at` 用业务时钟（P2c R17）。
- **R14 本地开发库里残留的旧任务**：发布前，没有线上数据，不加迁移去动 `river_job`（不让模块的迁移碰 River 的表）。没有 worker 的种类 River 照客户端的默认曲线重试至丢弃：`webhook.deliver`（`max_attempts` 6）约 17 分钟内、`webhook.ping`（1）第一次即丢弃，各记一行 ERROR 日志；开发者也可以重建库。`D` §3.3 的已知限制与 README 不写它。
- **R15 两个迁移与删除守卫**：`failing_since` 照 `00035` 的先例单开一个迁移，与改计数的代码同一个提交（先加它的 CHECK 会让 P2c 的计数违约）；待投表与链的两列一个迁移（链的状态与待投表同生同灭）。`webhook_deliveries` 与 `webhook_logs` 同理：经 Webhook 归属、没有 `workspace_id` 与 `deleted_at`，删工作区时不盖章；守卫的窄例外扩到恰好这两张表，端点不对、多一条外键或另一条路照旧失败。
- **R16 删掉的与过渡**：P2c 的每个投递一个 River 任务的路（§2.8 的删去一条）在 T8 删干净，读者前后各记一次。过渡只在分支的中间提交里：T6 到 T8 之间补链已在、`webhook.drain` 还没有 worker（P2c 的路上没有 `wake_at`，补链什么也不排）；T7 到 T8 之间 `drain.go` 与 `deliver.go` 两份三段并存（T8 删旧的一份，`t8-dead` 核没有读者）。
- **R17 锁序**：写：项目（或工作区）→ 插了行的 Webhook 行 `FOR KEY SHARE`（外键）→ 开链时按 id 次序 `NO KEY UPDATE`（两个写同时开几条链，次序一致而不成环；`KEY SHARE` 彼此相容）；ping 与管理写：工作区 `FOR SHARE` → Webhook `FOR UPDATE`；删工作区：工作区 `FOR NO KEY UPDATE` → 项目 → 订阅者里 Webhook 行的 `NO KEY UPDATE`（`MOD/workspace/app/delete_workspace.go:47-80`）；收尾：只这一个 Webhook 行的 `FOR UPDATE`，不持别的锁；补链：只 Webhook 行，`SKIP LOCKED`。删工作区与写都先项目后 Webhook，排干与补链不先持别的锁，没有环。新的等待（预检请看）：Webhook 的 PATCH、删除与 ping 的 `FOR UPDATE` 与收尾的 `FOR UPDATE` 都等正在插行、还没提交的写（反之亦然），各至多一个写事务的长短；收尾每条链一次，不是每次尝试一次。T8 的扫查带上删工作区与写交错的既有测试（`-run 'Deletion|Deleting|Lock'`）。
- **R18 配置拆文件**：`PF/config/config.go` 恰 400 行，加键之前先把 `WebhookConfig` 与它的校验挪进 `PF/config/webhook.go`（纯搬移，单独一个提交），`config.go` 约 386 行。

## 4. 验收标准

- [ ] A1 T1：限定复审的次要 1、2 与观察 2–4 照 §2.1；SRc §9 第 4–8 条、§5 两行与状态行，数与原件相符；`D:519`、P2c spec 与 plan 的抬头；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：两个探针的结论（轮转、栅栏）与基线（845、3794、15、7 行、清理三项、名单）、写入基准之前两次在台账；检查点 0 全 0。
- [ ] A3 T3：配置拆文件（纯搬移）与三个键；`00057`；按时间停用的一条 UPDATE、`failing_since` 经 P2b 的读写与重新启用清零；〔Q1-A〕契约；组合的按时间停用；变异各被抓住。
- [ ] A4 T4：`00058`、名字、授权、删除守卫的两张表；迁移与守卫的变异各被抓住。
- [ ] A5 T5：链的存储与栅栏、只开一次的两条连接的格、三个 `EXPLAIN`；变异各被抓住。
- [ ] A6 T6：补链的用例与周期任务、总开关删行、周期任务 8 行与三份启动名单；变异各被抓住。
- [ ] A7 T7：排干的一步的答法、结束的各种、调用序列、计与清、在途位的放还；变异各被抓住。
- [ ] A8 T8：订阅者插行与开链、ping 落成行与合并、worker 的三种答法与 `NextRetry`、接线；删去的读者为 0；P2c 组合测试的改写照过；变异各被抓住。
- [ ] A9 T9：§2.9 的组合测试、R5 的上界在 3 秒之内、T9 当场重算的余量；变异各被抓住。
- [ ] A10 T10：写入基准两对未过线（或已报告）；P2c 两个探针在 P2d 上的数；plane-diff、`D:520`、`SR` §1–§8。
- [ ] A11 T8 之后本机三路全过；检查点 1、终检与之后的分支 CI 全绿；快核的四项；`SR` §9 写全。

## 5. 交接与后续责任

- **给 P3a**：`PF/config/config.go` 拆过之后约 386 行，调用日志的配置可加；`BS/permission_matrix_webhook_test.go` 仍 400 行（本段净 0）；`cleanup.expire_logs` 不变。
- **给 P4**：〔Q1-A〕`failing_since`（“自 … 起失败”）与 `consecutive_failures` 的新语义；停用原因 `failures` 的新说法（持续失败到 `webhook.disable_after`）、〔Q2-A〕`backlog`；ping 合并时回答的是已在的那个投递 id；停用之后待投的投递在链下一次走到时结束，重新启用之前要说明。
- **给 P7b（README）**：P2c spec §5 的那一条照 P2d 之后的样子写——每个 Webhook 一条串行的链、按工作区的在途上限与 R5 的上界和“几个工作区同时占满”的限制、单进程的前提（按工作区的上限在进程内）；按时间停用与 `webhook.disable_after`、`webhook.relink_interval`、〔Q2-A〕`webhook.max_pending` 的含义；停用之后待投的投递结束；崩溃之后一条链停至多约一小时（R12）；怎么认积压（`webhook_deliveries` 按 `webhook_id` 数）、怎么止（停用那个 Webhook，或总开关）；总开关与恢复的次序（R11）。
- **给 P8**：写入基准与 P2c 两个探针在 P2d 上的数（`SR` §4.7）进发布前清单。
- **v0 之后**（`D:437` 的清单，本段改一处的说法）：“多个 nerve 进程时按 Webhook 的在途上限”改为“按工作区的在途上限”——按 Webhook 的串行在库里，多进程也成立。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T10）：二·按表加 `webhook_deliveries`（Plane 没有：它每个投递一个 Celery 任务，`plane/apps/api/plane/bgtasks/webhook_task.py`）；四·行为的“Webhook 的投递与负载（M8/P2c）”一行（`:338`）里调度与停用的半句改为：每个 Webhook 一条串行的链、按工作区的在途上限；持续失败到 `webhook.disable_after`（默认 24 小时）即停用（Plane 一次用尽即停、发邮件）；ping 排在最前、每个 Webhook 至多一个待投。

## 7. 给负责人

**须负责人决定**（实施之前答；不答则 T3、T4、T5、T7、T9 照推荐的一支写（Q1 管 T3，Q2 管 T3 的配置键与 T4、T5、T7、T9），答了别的由主控改本 spec 标〔Q1-A〕〔Q2-A〕的几处）：

1. **停用的字段与默认时长**（页面字段要变）。规则已定为按经过的时间（§15 G）；要定的是：
   - (A，推荐) `webhook.disable_after` 改为时长、默认 24 小时；`consecutive_failures` 改为“连续失败的请求数”；契约与页面加只读的 `failing_since`（“自何时起一直失败”），停用原因 `failures` 的说法改为“持续失败到时长没有一次成功”。理由：页面能说出“这个 Webhook 从昨天 10 点起一直失败，再过 3 小时会被停用”；24 小时长过重试的总长，一个晚上的故障不必管理员出手。
   - (B) 同 A，但不加 `failing_since`，契约只改两句说明：页面只显示连续失败数。
   - (C) 同 A，默认取别的时长（例如 12 小时：积压更小；72 小时：周末的故障也不停用，积压 3 倍）。
2. **每个 Webhook 的待投上限**（会放弃投递）。死的 Webhook 的积压由停用的时长封住；还在成功、只是慢的接收端（例如每次 10 秒才答 200）永不停用，它的待投行没有上界（R9）：
   - (A，推荐) 配置 `webhook.max_pending`（默认 10000，test 1000）；排干的一步看到这个 Webhook 的待投行到了上限即停用它、原因新加 `backlog`（库的 CHECK、契约的枚举、页面的话都多一值），它的待投行随之结束、事件丢失。理由：放弃是看得见的（页面显示停用与原因），管理员重新启用即恢复；不在写的路上数。
   - (B) 超过上限的新投递不排（丢最新），Webhook 照开：接收端看不出缺了哪些。
   - (C) 超过上限丢最旧的。
   - (D) 不设上限：只靠按时间停用，慢而成功的接收端的积压没有界，写进已知限制。

**告知负责人**（起草人的裁定，预检与负责人可推翻）：
- **ping 插队并合并**（R10）：ping 排在它那条链的最前；一个 ping 还没发出时再点测试，答同一个投递 id、不另发一次。
- **系统事件不再排在最低优先级**（R6）：同一个 Webhook 的投递先进先出，一轮自动归档只排在它那些 Webhook 自己的链里，饿不住别的 Webhook。
- **按工作区的在途上限的上界**（R5）：一个工作区占满时别的工作区多等约 1.6 秒（默认值）；几个工作区同时占满时，别的工作区的投递与慢的 Webhook 数成正比地等（不再与积压的行数成正比），写进已知限制。
- **CI 的余量**：§2.11 的预估第 1 路 bootstrap 约 60–65%，在八成之下；T9 量完新测试当场重算。本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**：写入基准两对都过线（§2.10）；e2e 因本段红；本段的 CI 任一作业越过各自期限的八成；T2 的栅栏探针不成立（R2 要换做法，属架构一级）。

**规模**：10 个 Task（T1–T10；T10 是主控的），在 16 之内，不拆段。若实施中某个 Task 要拆（plan 的“超限时的拆法”），至多到 16；再多停下报告主控，届时照“P2d-1 表、停用与链的存储（T1–T6）、P2d-2 排干、换上与验收（T7–T10）”拆。
