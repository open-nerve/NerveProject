# M8 / P2c plan：Webhook 的投递

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P2b 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-07：合并 `40e67537`（`--no-ff`），main CI 47775870642 attempt 1 全绿；15 个 Task，照本 plan，不拆（T6、T8 各两个提交，T9 逐模块三个；T15 的 Step 1–2 由写手做、Step 3–4 是主控的；分支 CI 1 之后主控另给 H5 (page) 改了期限 `c20122e3`；整审之后的修复轮七个提交），见[阶段记录](../reviews/P2c-webhook-delivery-review.md) §1、§3、§9；逐 Task 的审查由主控读收据与 diff；步骤不勾，同 P1a–P2b）。起草（2026-12-06）；预检 [re-106](../../../reviews/re-106-M8P2c预检.md) 结论“修正后可执行”，重要 4 条、次要 18 条照主控的裁定改入，观察择廉者改（2026-12-06，逐条见 re-106 §6）。

**Goal：** 把 P2b 管理着的 Webhook 接上投递：外部事件的目录与合并、写的事务里排任务的订阅者、issue/planning/project 三个不带凭据的渲染端口与 §3.6 的判定表、`webhook.deliver` 的三段尝试（按 Webhook 与按工作区的在途限流与 snooze 的退避、总开关、签名、经 Webhook 的出站实例 POST、重试与停用）、`webhook_logs` 与按所有者读的记录接口、ping、每个工作区的 Webhook 数上限、`cleanup.expire_logs`、负载的契约与 `webhooks:` 根、e2e 的接收端；T1 做完 P2b 交来的出站主机上界（安全）与文档回填。

**Architecture：** `webhook` 模块加 domain（目录、`changes`、合并、信封、签名、重试）、app（排投递的订阅者、`Deliver`、两层的限流器、`Ping`、`ListDeliveries`、建时的上限）、`adapter/river`（参数、批量插入、两个 worker）、`adapter/postgres`（`webhook_logs` 与投递的查询）、`adapter/http`（两个操作）；issue、planning、project 各加一个不带凭据的渲染用例与映射，结果的形状在 `shared/rendering.go`，bootstrap 按资源的类分派；平台的 `jobs`（队列由配置给出、任务的队列要在配置里）、`outbound`（主机上界、回答头上界、`Post`）、`config`（九个键）；bootstrap 的 `cleanup.expire_logs`、模块的次序、接线与组合测试；契约 `issue.yaml`、`project.yaml`、`webhook.yaml` 的形状与 `api/openapi.yaml` 的 `webhooks:` 根，`apitest` 的出站规则；`web/` 两个码的文案与生成的 `schema.gen.ts`，`e2e/` 的接收端与一个 API 故事。纯规则与适配器测试先行（RED 再 GREEN）；组合测试写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`）。不加依赖，页面不动，CI 不动。

**Tech Stack：** Go 1.27（标准库的 `uuid`、`crypto/hmac`、`crypto/sha256`、`math/rand/v2`）、River v0.47.0（`InsertManyFastTx`、`JobSnooze`、`JobCancel`、`NextRetry`、`Timeout`）、PostgreSQL 18 的 testcontainers、sqlc、oapi-codegen v2.8.0 与 bodyshapegen、redocly 2.53.3、openapi-typescript 7.13.0、kin-openapi v0.149.0（`apitest`，`openapi3.T.Webhooks`）、Playwright（一个 API 故事与默认套件）。

**Spec：** [P2c spec](../specs/P2c-webhook-delivery.md)（§2 是合同，§3 的 R1–R23 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.1–§3.7、§3.9、§4.2–§4.3、§5、§6.2–§6.4、§8.8、§9、§12。缩写同 spec（`D`、`HO8`、`BS`、`MOD`、`WH`、`PF`、`MIG`、`R03`、`L`、`PR`、`SR`、`SRb`、`PB`、`PA`、`SRa`）。台账 `L` = `.superpowers/sdd/M8-P2c-webhook-delivery/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2c`，分支 `codex/m8-p2c`，基线 main `d1db1682`（`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“P2a–P2c 都是 `M8/P2`”。
- P2c 的边界（`:451`）：“投递：队列由配置给出、`outbound` 的 POST、外部目录与合并、订阅者、三个不带凭据的渲染端口与 §3.2 的形状、判定表、签名与测试向量、重试与停用、在途限流、总开关、投递记录（按所有者读）与 ping、`cleanup.expire_logs`、`e2e/fixtures/webhook.ts`”；验证：“K2–K9 的接口与数据库；§9 的负例；M4-02、M5-M8-04 的验收；写入基准”。
- 订阅者（`:124`）：“没有外部类型或没有要投的变化就什么都不做；否则以一次带索引的查询读这个工作区启用着、订阅了这一类的 Webhook，用 `InsertManyFastTx` 每个外部事件、每个 Webhook 一个 `webhook.deliver` 任务……一格测试钉住‘这个工作区没有启用的 Webhook 时只一次索引探查’”。
- 三段（`:128`）：“① 一个短事务……② 事务之外：序列化一次、签名、经 `outbound` POST（至多 10 秒）。③ 一个短事务：写一行投递记录与计数……P2c 的测试钉住请求期间不占连接”。
- 限流（`:127`）：“一个接收端不回答（黑洞）时，另一个 Webhook 的投递在它自己的时限之内送到；去掉限流器的变异让它失败。”
- 端口（`:274`）：“是不带凭据的读，与本模块的读用例并列实现，不经过读用例……组合测试以权限矩阵的读者逐格比对‘渲染得出’与‘读接口 200’，并比对两者共有的字段相同。测试另钉：所有者的全部会话与 PAT 都撤销之后，投递照样渲染得出。”
- 记录（`:182`）：“不是私有项目 P 成员的管理员乙，经这个接口拿不到所有者甲渲染出的 P 的工作项；去掉按所有者的筛选的变异让它失败。”
- 变异（`:363`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；安全与数据正确性按设计做全，SSRF、签名、可见性（投递时与渲染时）、限流与停用都要有让它失败的变异，接线一级的性质要有接线一级的守卫（re-105 I5）；合并用 `--no-ff`；一次只跑一套会起容器的检查，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`）；不用 stash、clean、reset --hard、强推，不 checkout/restore 文件；实现者不带 `model`，审查者是只读的 `fable`；新测试守 P1b spec §2.3 的日期规则；组合测试不用真 DNS、本地接收端用 IP 字面量；产品代码守质量门槛。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：纯规则与平台（T1、T3–T5）、存储（T7）、用例与渲染（T8–T11）先写测试、留 RED，再改、GREEN；契约（T6）以“先写钉住的测试与反例、未改契约的一次运行”为 RED；组合测试（T12、T13）与 e2e（T14）写在实现之后，证明是下表的变异。每个守卫至少一个能让它失败的变异（写明改哪个文件），只有竞态杀得死的不算。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`。台账的行照 P2b：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — …，restored=yes`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: 改已有测试 — <file>（spec 的哪一节点名）`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：台账的探针（`L/probes/`）拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`；T2 的契约副本只在 `L/probes/payload-layout/`。
- **回归的边界**：既有断言不改，除了 spec §2.16 的总表点名的与“只跟着签名改的帮手”（`jobs.Config` 的调用、`eventSubscribers` 与 `webhook.Subscribers` 的调用），逐个记台账；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；改到的文件超过 400 行（`BS/permission_matrix_test.go` 452、`BS/permission_matrix_seeded_test.go` 430、`PF/config/load_test.go` 461、`BS/permission_matrix_coverage_test.go` 416）只做净行数不增的改动（本段只碰 `load_test.go:196`）。
- **旧测试的扫查**（re-104 m1）：T3–T14 的 GREEN 各有一项按领域的扫查（`t<N>-scan`）；T11 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）。
- **范围**：只动 spec 写的文件；`web/` 只四个（`error-messages.ts`、两份 `errors.json`、`schema.gen.ts`），`e2e/` 只三个（`fixtures/test.ts`、`fixtures/webhook.ts`、`stories/webhook/k2-webhook-delivery.spec.ts`）；`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不动（快核的四项，spec §2.16）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN 让 DNS 不可信（spec R18），组合测试只用 `127.0.0.1` 的字面量；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P2)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **出站越不过**（T1、T4、T10、T12）：主机在 IDNA 之前封 1024 字节，重定向与图标两条路在拨号之前拒；回答头 32 KiB；`Post` 不跟随重定向、拨号时再判（DNS 改指）、走 Webhook 的实例（接线一级）。钉：`host_limit_test.go`、`long_host_test.go`、`post_test.go`、`BS/webhook_outbound_wiring_test.go` 与 `t1-mut-*`、`t4-mut-*`、`t12-mut-poster-instance`、`t12-mut-rebind`。
2. **只投所有者读得到的、记录只给所有者读**（T9、T11、T13）：判定表五行；只看自己的所有者；指向别的资源只给 id；项目删除时在途的不投；`project.deleted` 的删除前可读（R7）；记录接口与接管（S2）；渲染与读接口逐格对照；POST 在途时被接管，记录仍归渲染时的所有者（re-106 I1）。钉：三个模块的渲染单测、`BS/webhook_visibility_test.go`、`webhook_deliveries_owner_test.go`、`webhook_render_parity_test.go`、矩阵的两行记录与 `t9-mut-*`、`t10-mut-log-owner`、`t11-mut-owner-filter`、`t13-mut-*`。
3. **签名与负载**（T5、T6、T10、T12、T14）：HMAC 的密钥与消息、测试向量在 Go 与 e2e 都验得过；`data` 与读者无关（形状钉住、没有签名地址与邮箱）；`changes` 只给 id 的那几类。钉：`signature_test.go`、`changes_test.go`、`BS/webhook_contract_test.go`、`webhook_payload_leaks_test.go`、e2e 的第一条与 `t5-mut-sign-*`、`t6-mut-shape-*`、`t13-mut-cover-url`。
4. **三段、限流与放大**（T10、T11、T12）：复核的短事务、只读快照里的渲染、记录的短事务，请求期间不持事务与连接；七种结束不发请求、不写记录；按 Webhook 与按工作区的在途上限、`defer` 放开、snooze 的退避；每个工作区的 Webhook 数上限与建的互斥（re-106 I2）。钉：`deliver_test.go` 的调用序列、`limiter_test.go`、`BS/webhook_blackhole_test.go` 的三格、矩阵“到了上限”一行与 `t10-mut-post-in-tx`、`t10-mut-render-tx`、`t10-mut-workspace-cap`、`t10-mut-release`、`t11-mut-limit`、`t11-mut-limit-lock`、`t12-mut-no-limiter`、`t12-mut-workspace-cap`、`t12-mut-snooze-backoff`、`t12-mut-post-in-tx`。
5. **重试与停用**（T5、T7、T10、T12）：间隔与抖动、`MaxAttempts`、用尽与被挡计数、原子的停用、成功只在非零时清零、停用或删除之后不发、重新启用照发；越界的间隔取末项、最后一次按任务行判；`Disable` 带判定所依的事实；接收端答什么（999、带 NUL 的正文）事务③都不失败（re-106 I3、m3、m5）。钉：`retry_test.go`、`payload_test.go`、`deliveries_test.go`、`BS/webhook_retry_test.go` 与 `t7-mut-*`、`t10-mut-*`、`t12-mut-*`。
6. **订阅者在每个写的路上要便宜**（T7、T8、T15）：没有外部事件不查询、一次带索引的查询、回滚不排、开关关着不排、目录守卫第 15 行；任务行的次数照配置（re-106 m2）；写入基准两对。钉：`enqueue_deliveries_test.go`、`deliveries_test.go` 的 `EXPLAIN`、`BS/webhook_enqueue_test.go`、`TestTheAppsEventSubscribers` 与 `t8-mut-*`、`t15-bench-*`。
7. **表、守卫与保留**（T7）：`webhook_logs` 的约束与名字、授权、删除守卫的窄例外、30 天、`TestAllPeriodicJobsRun` 7 行、启动任务的两份名单（re-106 I4）、清理连带删记录。钉：`webhook_logs_schema_test.go`、`TestKeysRequireExactWebhookLogEndpoints`、`BS/expire_logs_test.go` 与 `t7-mut-*`。
8. **契约与生成物**（T1、T6、T11）：`skip-prune` 与跨文件 `$ref` 不改现有的生成物；根 24 项与目录一致；`apitest` 的出站规则有反例；`apitest.Main` 的码全答到；矩阵格数差恰 36；出站项的 `security` 只许空表（re-106 m8）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 主机在 IDNA 之前封 1024 字节（链接、重定向、图标、`Admit`、`Post`） | `t1-outbound`（RED `t1-red`） | `t1-mut-host-cap`（删去长度的检查）→ 1025 字节、重定向、`Admit`、图标各格；`t1-mut-host-off-by-one`（`>` 改 `>=`）→ 1024 字节收的一格；`t1-mut-host-chars`（按 `utf8.RuneCountInString` 计）→ 多字节 1025 字节一格 | `PF/outbound/client.go` | T1 |
| 回答头的上界 | `t1-outbound` | `t1-mut-header-cap`（删 `MaxResponseHeaderBytes`）→ 超过 32 KiB 一格 | `PF/outbound/transport.go` | T1 |
| 任务的队列要在配置里、配置的队列建得起 | `t3-jobs`（RED `t3-red-jobs`） | `t3-mut-queue-check`（`registerJobs` 不查队列）→ 未配的队列一格；`t3-mut-queues-hardcoded`（`New` 照旧只建 `default`、`periodic`）→ `webhook` 队列的任务被取走一格 | `PF/jobs/registration.go`、`jobs.go` | T3 |
| 配置键的校验 | `t3-config`（RED `t3-red-config`） | `t3-mut-max-per-workspace`（不拒 0）→ 一格；`t3-mut-retry-empty`（不拒空的 `retry_delays`）→ 一格；`t3-mut-retry-min`（不拒小于 1s 的）→ 一格；`t3-mut-disable-after`（不拒 0）→ 一格；`t3-mut-webhook-workers`（不拒 0）→ 一格；`t3-mut-expire-batch`（不拒 0）→ 一格 | `PF/config/validate.go` | T3 |
| `Post`：不跟随、拨号时再判、10 秒、4 KiB、调用方的 UA | `t4-outbound`（RED `t4-red`） | `t4-mut-follow`（`Post` 跟随 302）→ 第二个地址被请求一格；`t4-mut-rebind`（`Post` 的传输换成不带拨号检查的 `http.DefaultTransport`）→ DNS 改指与固定表字面量两格；`t4-mut-body-limit`（不截断）→ 4 KiB 一格；`t4-mut-ua`（`request` 照旧为 `Post` 设链接预览的 UA）→ UA 一格；`t4-mut-limit`（`postLimit` 改 1 分钟）→ 超时一格；`t4-mut-body-error`（正文读失败即答错）→ “200 之后正文不来”一格（re-106 m12） | `PF/outbound/post.go`、`client.go` | T4 |
| `changes` 的八条与合并 | `t5-domain`（RED `t5-red`） | `t5-mut-ref-names`（指向别的资源的变化也给 `old_value`、`new_value`）→ 状态、父项、负责人各格；`t5-mut-sort-order`（不去 `sort_order`）→ “只改 `sort_order` 不投”一格；`t5-mut-no-merge`（不合并）→ 一次加 N 条关联一格；`t5-mut-reading`（另一端读到的类型不反转）→ `blocked_by` 一格；`t5-mut-html`（`description` 带值）→ 一格 | `WH/domain/changes.go`、`catalog.go` | T5 |
| 签名与测试向量 | `t5-domain` | `t5-mut-sign-order`（消息写成 `"<正文>.<t>"`）→ 测试向量；`t5-mut-sign-key`（密钥去掉 `nrv_whs_` 前缀）→ 测试向量；`t5-mut-sign-case`（大写十六进制）→ 测试向量 | `WH/domain/signature.go` | T5 |
| 重试的间隔与次数、snooze 的退避 | `t5-domain` | `t5-mut-jitter`（抖动 ±20%）→ 上下界两格；`t5-mut-max-attempts`（`MaxAttempts` = 个数）→ 一格；`t5-mut-retry-bound`（不夹住 `attempt`）→ 越界一格（re-106 m3）；`t5-mut-snooze-cap`（去掉 60 秒的封顶）→ 封顶两格；`t5-mut-snooze-double`（不翻倍）→ 第 2、3 次两格 | `WH/domain/retry.go` | T5 |
| 记录的规整与成功的判定（re-106 I3） | `t5-domain` | `t5-mut-nul`（去掉换 NUL 的一步）→ 含 `\x00` 一格；`t5-mut-utf8-cut`（截断不按 UTF-8 边界）→ 第 4096 字节处断开的多字节一格；`t5-mut-succeeded`（`Succeeded` 认 `status < 300`）→ 状态 0、99 两格 | `WH/domain/payload.go` | T5 |
| 形状与目录钉住、出站规则 | `t6-contract`（RED `t6-red`）、`t6-apitest` | `t6-mut-shape-issue`（`WebhookIssue` 多一个 `is_subscribed`）→ 形状一格；`t6-mut-shape-project`（`WebhookProject` 少 `cover_image_asset_id`）→ 形状一格；`t6-mut-root-key`（根删 `module.archived`）→ 目录一格；`t6-mut-rule-security`（规则不查 `security`）→ 那条反例 | `api/modules/issue.yaml`（改后 `make gen-web`）、`project.yaml`、`api/openapi.yaml`、`PF/httpserver/apitest/rules_test.go` | T6 |
| `webhook_logs` 的约束 | `t7-migrations`（RED `t7-red-schema`） | `t7-mut-outcome`（删 `webhook_logs_outcome_check`）→ 两者都有、都没有两个反例；`t7-mut-body-len`（删请求体的长度检查）→ 一格；`t7-mut-status-range`（状态的约束改回 100–599）→ 存储的状态 0、99、600、999 四格（re-106 I3）；`t7-mut-log-cascade`（`webhook_id` 的外键去掉 `ON DELETE CASCADE`）→ 清理连带删记录一格与清理目录 | `MIG/sql/00056_webhook_webhook_logs.sql` | T7 |
| 计数、停用与清零 | `t7-adapter`（RED `t7-red-adapter`） | `t7-mut-disable-reason`（达到上限时不管启用与否都写 `failures`）→ 已停用一格；`t7-mut-clear-always`（`ClearFailures` 去掉 `<> 0`）→ `xmin` 一格；`t7-mut-limit`（`>=` 改 `>`）→ 恰在上限一格；`t7-mut-disable-facts`（`Disable` 去掉 `AND owner_id = $owner`）→ “所有者已变不停用”一格（re-106 m5） | `WH/adapter/postgres/gen/deliveries.sql.go` | T7 |
| 记录只出这个所有者的、只启用的 Webhook 被排 | `t7-adapter` | `t7-mut-owner-filter`（`ListLogs` 去掉 `owner_id = $2`）→ 列表一格；`t7-mut-active`（`ActiveHooks` 去掉 `is_active`）→ 停用的不出一格与 `EXPLAIN` 一格 | `WH/adapter/postgres/gen/logs.sql.go`、`deliveries.sql.go` | T7 |
| 删除守卫只认恰好的端点 | `t7-boot` | `t7-mut-keys-loose`（例外不查端点）→ `TestKeysRequireExactWebhookLogEndpoints` 两格 | `BS/workspace_deletion_catalog_test.go` | T7 |
| 30 天保留与周期任务 | `t7-boot` | `t7-mut-expire-cutoff`（界取 now）→ 29 天一格；`t7-mut-expire-job`（`definitions` 去掉它）→ `TestAllPeriodicJobsRun` 那一行与 `runtime_role` 的等待 | `BS/expire_logs.go`、`BS/app_serve.go` | T7 |
| 订阅者：一次查询、开关、回滚、优先级、接线 | `t8-app`（RED `t8-red`）、`t8-boot` | `t8-mut-query-per-event`（每个外部事件查一次）→ N 个事件一格；`t8-mut-query-empty`（没有外部事件也查）→ 0 次一格；`t8-mut-switch`（不看开关）→ 单测与组合各一格；`t8-mut-priority`（恒为默认优先级）→ 系统写一格；`t8-mut-not-registered`（`Subscribers` 不答排投递的）→ 目录守卫与组合；`t8-mut-switch-wiring`（`app_ports.go` 传常量 `true`）→ 组合“开关关着没有任务”一格；`t8-mut-max-attempts`（`Enqueue` 不设 `MaxAttempts`、落 River 的默认 25）→ 次数一格（re-106 m2） | `WH/app/enqueue_deliveries.go`、`WH/adapter/river/enqueue.go`、`WH/module_events.go`、`BS/app_ports.go` | T8 |
| 渲染端口的判定 | `t9-issue`、`t9-planning`、`t9-project`（RED 各一） | `t9-mut-own-only`（不看 `OwnOnly`）→ 只看自己的一格；`t9-mut-comment-judge`（评论按自己的创建者判）→ 一格；`t9-mut-forbidden`（`Forbidden` 当作读得到）→ 迭代、模块各一格；`t9-mut-gone-hidden`（软删的不判、一律 `RenderGone`）→ 读不到的已删一格；`t9-mut-before-deletion-admin`、`-member`、`-public`（删除前可读各去掉一项）→ 端口单测各一格（T13 之后同一变异另红 `webhook_visibility_test.go` ③ 的私有项目一格、对照里非管理员读者的各格）；`t9-mut-removed-member`（删除那一刻的成员关系不比 `deleted_at`）→ 被移出的成员一格（re-106 m11）；`t9-mut-cover`（项目经 `withProjectImages`）→ 映射“没有封面地址”一格 | 三个模块的 `app/webhook_render.go`、`MOD/project/adapter/http/webhook_render.go` | T9 |
| 一次尝试的三段与七种结束 | `t10-app`（RED `t10-red`） | `t10-mut-post-in-tx`（`Post` 挪进事务①）→ 调用序列一格；`t10-mut-owner`（不核所有者）→ 降级一格；`t10-mut-open`（解不开照发，用空密钥）→ 一格；`t10-mut-kind`（不看这一类的开关）→ 一格；`t10-mut-hidden-log`（读不到也写记录）→ 一格；`t10-mut-blocked`（被挡照常重试）→ 一格；`t10-mut-last`（每次失败都计数）→ 中间的尝试一格；`t10-mut-switch`（不看开关）→ 一格；`t10-mut-render-tx`（渲染挪进事务①）→ 调用序列一格（re-106 m6）；`t10-mut-log-owner`（事务③重读 Webhook 行取所有者）→ “`Post` 期间换了所有者”一格（re-106 I1）；`t10-mut-last-by-config`（最后一次以 `1 + len(配置的间隔)` 判）→ 配置改短一格（re-106 m3） | `WH/app/deliver.go` | T10 |
| 两层限流与放开 | `t10-app` | `t10-mut-limiter`（按 Webhook 那一层恒取到）→ 占着时答稍后一格；`t10-mut-workspace-cap`（按工作区那一层恒取到）→ 工作区占满一格（re-106 I2 (a)）；`t10-mut-release`（去掉 `defer`、只在正常返回时放开）→ panic 之后再取一格（re-106 m4） | `WH/app/limiter.go`、`deliver.go` | T10 |
| worker 的映射 | `t10-river` | `t10-mut-next-retry`（`NextRetry` 不加间隔）→ 上下界一格；`t10-mut-cancel`（终止答普通错误）→ 一格；`t10-mut-snooze-meta`（snooze 不读元数据的 `snoozes`、恒按 0）→ 一格（re-106 I2 (b)） | `WH/adapter/river/deliver_worker.go` | T10 |
| ping 与记录接口 | `t11-app`、`t11-matrix`（RED `t11-red`） | `t11-mut-owner-filter`（`ListDeliveries` 以 Webhook 的所有者代替调用者）→ 矩阵“另一位管理员的”一行与 T13 的 S2；`t11-mut-ping-owner`（ping 改所有者）→ 矩阵的 `check`；`t11-mut-switch-first`（开关先于判定）→ 矩阵“总开关关着”的成员、访客与 404 各格；`t11-mut-ping-count`（ping 失败也计数）→ T12 的 ping 一格；`t11-mut-limit`（建不数）→ 矩阵“到了上限”一行与用例单测；`t11-mut-limit-lock`（建在工作区的行上照旧取 `FOR SHARE`）→ `webhook_locks_test.go` 的互斥一格（re-106 I2 (c)） | `WH/app/list_deliveries.go`、`ping.go`、`deliver.go`、`create_webhook.go`、`locks.go` | T11、T12 |
| K2、K3、K5 的全链 | `t12-delivery`、`t12-cascades`、`t12-retry` | `t12-mut-merge`（同 `t5-mut-no-merge`）→ 关联一格；`t12-mut-rollback`（订阅者在 `HandleAll` 里另开事务插入）→ 回滚一格；`t12-mut-retry-delivery-id`（每次尝试取新的投递 id）→ 同一个 `X-Nerve-Delivery` 一格；`t12-mut-redirect`（同 `t4-mut-follow`）→ 3xx 一格；`t12-mut-disable`（同 `t7-mut-limit`）→ 第三次停用一格；`t12-mut-nul`（同 `t5-mut-nul`）→ 带 NUL 的 200 一格（re-106 I3） | `WH/domain/catalog.go`、`WH/adapter/river/enqueue.go`、`WH/app/deliver.go`、`PF/outbound/post.go`、`WH/adapter/postgres/gen/deliveries.sql.go`、`WH/domain/payload.go` | T12 |
| 黑洞、放大与不持连接 | `t12-blackhole` | `t12-mut-no-limiter`（同 `t10-mut-limiter`）→ ①；`t12-mut-workspace-cap`（同 `t10-mut-workspace-cap`）→ ② 同一工作区 5 个黑洞；`t12-mut-snooze-backoff`（`SnoozeDelay` 恒 3 秒）→ ③ 积压 200（re-106 I2 (d)）；`t12-mut-post-in-tx`（同 `t10-mut-post-in-tx`）→ `idle in transaction` 一格 | `WH/app/limiter.go`、`deliver.go`、`WH/domain/retry.go` | T12 |
| 走 Webhook 的出站实例、拨号时再判、开关（接线一级） | `t12-outbound-wiring` | `t12-mut-poster-instance`（`webhookPoster` 包链接预览的实例）→ “只有 `webhook.allow_cidrs` 放行”一格；`t12-mut-rebind`（`Post` 不查拨号时的地址）→ 固定表字面量一格；`t12-mut-switch-worker`（`BS/app_modules.go` 给 `DeliveryEnabled: true` 常量）→ 开关关着的那一格 | `BS/webhook_ports.go`、`PF/outbound/post.go`、`BS/app_modules.go` | T12 |
| 关联的读法两处一致 | `t12-relation-readings` | `t12-mut-reading`（同 `t5-mut-reading`）→ 一格 | `WH/domain/catalog.go` | T12 |
| §3.6 的三类负例 | `t13-visibility` | `t13-mut-own-only`（同 `t9-mut-own-only`）→ ①；`t13-mut-ref-names`（同 `t5-mut-ref-names`）→ ②；`t13-mut-project-gone`（项目已删时 issue 的端口答读得到）→ ③；`t13-mut-before-deletion`（同 `t9-mut-before-deletion-admin`）→ ③ 的“所有者不是成员的私有项目”一格（re-106 m11）；`t13-mut-renderer-dispatch`（`webhookRenderer` 把迭代分给模块的方法）→ 迭代一格 | `MOD/issue/app/webhook_render.go`、`WH/domain/changes.go`、`BS/webhook_renderer.go` | T13 |
| 所有者降级、无凭据、换签名密钥 | `t13-owner` | `t13-mut-owner-actor`（授权的 `Actor` 用空的 `UserID`）→ 降级一格；`t13-mut-credential`（issue 的端口先取凭据锁）→ 会话撤销一格；`t13-mut-secret`（同 `t10-mut-open`）→ 一格 | `WH/app/deliver.go`、`MOD/issue/app/webhook_render.go` | T13 |
| S2：记录与接管 | `t13-deliveries-owner` | `t13-mut-owner-filter`（同 `t7-mut-owner-filter`）→ 乙看到甲的行；`t13-mut-takeover-render`（渲染以 Webhook 的创建者代替所有者）→ 接管之后 P 的事件仍投；`t13-mut-log-owner`（同 `t10-mut-log-owner`）→ 在途接管一格（re-106 I1） | `WH/adapter/postgres/gen/logs.sql.go`、`WH/app/deliver.go` | T13 |
| 渲染与读接口对照、删除前可读 | `t13-parity` | `t13-mut-parity-parent`（渲染按读者藏 `parent_id`）→ 逐格写明的那几格；`t13-mut-before-deletion-member`、`-public`（同 T9 的）→ 对照里非管理员读者（成员、公开项目里的工作区成员）的各格 | `MOD/issue/app/webhook_render.go`、`MOD/project/app/webhook_render.go` | T13 |
| 负载里没有签名地址、邮箱、去掉的字段 | `t13-leaks` | `t13-mut-cover-url`（同 `t9-mut-cover`）→ 项目一格；`t13-mut-subscribed`（映射成 `gen.IssueDetail`）→ 工作项一格 | `MOD/project/adapter/http/webhook_render.go`、`MOD/issue/adapter/http/webhook_render.go` | T13 |
| e2e 的验签与投递 | `t14-story` | `t14-mut-verify`（`verifyWebhookSignature` 恒真）→ 篡改的两格；`t14-mut-receiver`（接收端不记原始正文、记重新序列化的）→ 验签一格；`t14-mut-skew`（不比 `now`）→ 差 5 分钟一格（re-106 m16） | `e2e/fixtures/webhook.ts` | T14 |

变异的确切旧串在实施时以 `grep -c` 核恰出现一次，写台账；上表的写法是它要做的事。改生成物的变异（`t7-mut-*` 里改 `gen/*.sql.go` 的）改执行的 SQL 串，不重跑 sqlc。改契约的变异（`t6-mut-shape-*`、`t6-mut-root-key`）改了 YAML 之后在变异的命令里先 `make gen-web` 再跑测试，`mutate.py` 还原 YAML 之后再 `make gen-web` 一次、`git diff --quiet` 核生成物复原（`t6-regen-after`）。

## Tasks

15 个 Task（设计估约 15 个，`D:451`）。检查点 0、T11 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T15 是主控的。

### T1 P2b 的回填、出站主机的上界、阶段记录的骨架与台账（可派实现代理）

**Files**（15 个）：
- Modify：`PF/outbound/client.go`（`parseTarget` 的上界与常量）、`transport.go`（`MaxResponseHeaderBytes`）、`admit.go:12-18`（说明重排）；`WH/domain/url.go:16-23`（说明）；`api/modules/webhook.yaml`（`WebhookURL` 的话）与 `make gen` 的生成物（预计 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go`、`web/packages/api-client/src/schema.gen.ts`，以实际为准写台账）；`SRb`（`:3`、`:8`、`:150`、`:190`、`:196`、`:234`、§4.2 的修复轮一条、§5 的作业表、§8、§9 第 3–8 条）；P2b spec（`:3`、§4）、P2b plan（`:3`）；`D:451`、`:516`、`:517`
- Create：`PF/outbound/host_limit_test.go`、`PF/outbound/linkpreview/long_host_test.go`；`docs/v0/M8-open-release/reviews/P2c-webhook-delivery-review.md`（`SR` 骨架）

**Interfaces：**
- Produces：`parseTarget` 拒原样超过 1024 字节的主机（`ErrBlocked`）；传输的回答头上界 32 KiB。

- [ ] **Step 1 基线**：`git rev-parse HEAD d1db1682^1 d1db1682^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2c-webhook-delivery/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 605；`t1-pb-verify`（`python3 .superpowers/sdd/M8-P2c-webhook-delivery/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2b-integration-20261206`）`files` 3815；`t1-outbound-base`（`sh -c 'cd server && go test -count=1 -v ./internal/platform/outbound/...'`，改之前的名单）。
- [ ] **Step 2 RED**：照 spec §2.1 的格写两个测试文件（注入的拨号与解析器计数，不靠计时）；`t1-red`（`cd server && go test -count=1 ./internal/platform/outbound/...`）失败于长主机被收、回答头不受限。
- [ ] **Step 3 改**：`parseTarget` 的上界（常量与说明互指 `WH/domain/url.go` 的 `maxRawHostBytes`）；`transport.go` 的 `MaxResponseHeaderBytes: 32 << 10`；`admit.go` 的说明重排。`t1-outbound`（`go test -count=1 -v ./internal/platform/outbound/...`）过，名单与 `t1-outbound-base`（同一命令，Step 2 之前在基线的字节上跑）比只多不少；`t1-scan`（`go test -p=1 -count=1 -run 'Outbound|LinkPreview|Crawl|Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t1-mut-host-cap`、`t1-mut-host-off-by-one`、`t1-mut-host-chars`、`t1-mut-header-cap`。
- [ ] **Step 5 提交 1**：`t1-lint-go`；提交 `fix(M8/P2): outbound 在 IDNA 之前拒原样超过 1024 字节的主机（一处封住链接、链接预览的重定向与图标、Admit 与之后的 POST），传输的回答头限 32 KiB；P2b 限定复审范围外 1`。
- [ ] **Step 6 回填**：`url.go` 的说明（`t1-comment-only`：`git diff -U0` 去注释之后为空）；契约的话、`make gen`、`t1-gen-check`；`SRb` 照 spec §2.1 第 3、4 项（数以 `PB` 的收据与 `ci-*` 原件重核：`fin-*-receipt.json`、`fin-test-shard0/1/2.log` 以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读、`PB/ci-fin/`、`PB/ci-main/` 的 `jobs.json` 与作业日志经 `L/ci-summary.py`；与 `PR` 的“起草的核对”不符以原件为准）；P2b spec 与 plan 的抬头、§4 勾上带出处；`D:451`、`:516`、`:517`（`wc -l` 前后都 766）。
- [ ] **Step 7 `SR` 骨架**：九节（spec §2.1）。
- [ ] **Step 8 检查与提交 2**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）过；提交 `docs(M8/P2): P2b 的收尾回填（§9 的限定复审、终检、两次 CI、合并与归档，§5 两行，过时的数，url.go 与契约的说明改实）；P2c 阶段记录的骨架`。

### T2 基线与试验（只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/probes/payload-layout/`（`api/` 的副本、改过的生成配置与各工具的输出）、`L/probes/zz_probe_payload_layout_test.go`、`L/t2-payload-layout.md`、`L/t2-bench.md`、`L/t2-*.txt`

**Interfaces：**
- Produces：T6 用的布局结论；T3–T14 的“前”（测试名单、矩阵格数、订阅者、周期任务、清理三项）；T15 的写入基准之前。

- [ ] **Step 1 布局的试验**（spec §2.2 的三项）：`t2-layout-codegen`（跨文件 `$ref` 之后 webhook 模块的 `server.gen.go`、`bodyshape.gen.go` 与仓库逐字节相同）、`t2-layout-prune`（四个配置加 `skip-prune` 之后生成物逐字节相同；副本的 `issue.yaml` 加 `WebhookIssue` 之后生成为类型）、`t2-layout-bundle`、`t2-layout-dedupe`（打包后 `IssueComment` 只一份、`api/dist/openapi.yaml` 既有的部分 diff 为空）、`t2-layout-headers`（三个 `in: header` 参数加入之后 webhook 模块的 `server.gen.go`、`bodyshape.gen.go` 仍不变）、`t2-layout-ts`、`t2-layout-tsc`、`t2-layout-kin`（探针拷进 `PF/httpserver/apitest`，跑完删；re-106 m15）；`t2-layout-clean`（`git status --porcelain` 为空）。结论写 `L/t2-payload-layout.md`；任一项不过，停下报告主控。
- [ ] **Step 2 基线**（逐个，一套容器）：`t2-go-list`（807）；`t2-matrix`（格数与墙钟）；`t2-subscribers`（14）；`t2-periodic`（5 行）；`t2-purge-guards`（P2a plan T2 Step 3 的命令）；`t2-outbound`、`t2-config`、`t2-jobs`、`t2-apitest`（测试名单）。
- [ ] **Step 3 写入基准之前**：`t2-bench-1`、`t2-bench-2`（`sh -c 'cd server && NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2c/.superpowers/sdd/M8-P2c-webhook-delivery/t2-bench-<n> go test -p=1 -count=1 -timeout=20m -v -run "^TestThePatchBenchmark$" ./internal/bootstrap'`），(i)、(ii) 的 p50 / p95 / 最大进 `L/t2-bench.md`。
- [ ] **Step 4**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 605 passed。

### T3 队列由配置给出与本段的配置键（spec §2.3）

**Files**（28 个）：
- Modify：`PF/jobs/jobs.go`、`registration.go`、`jobs_test.go`、`registration_test.go`、`queues_test.go`；`PF/config/config.go`、`validate.go`、`jobs_test.go`、`webhook_test.go`、`purge_test.go`、`load_test.go`（`:196`，净 0）、`validate_test.go`；`server/configs/config.yaml`、`config.test.yaml`、`embed_test.go`；`BS/app_serve.go`（`jobQueues`）、`app_test.go`（`:92`、`:285`）、`asset_image_purge_child_test.go`、`assets_cleanup_test.go`、`issue_delete_job_fixture_test.go`、`issue_lifecycle_events_test.go`、`navigation_fixture_test.go`、`notification_backlog_scale_test.go`、`notification_deletion_test.go`、`planning_deletion_fixture_test.go`、`purge_integration_test.go`、`purge_resume_test.go`；`MOD/asset/adapter/postgres/s3_recovery_process_test.go`

**Interfaces：**
- Produces：`jobs.Config{ShutdownTimeout, Logger, Queues map[string]int}`；`config.JobsConfig.WebhookWorkers`；`config.WebhookConfig{AllowCIDRs, DeliveryEnabled, RetryDelays, DisableAfter, LogRetention, MaxPerWorkspace}`；`config.CleanupConfig` 加 `ExpireLogsInterval`、`ExpireLogsBatch`、`ExpireLogsBudget`；`bootstrap.jobQueues(config.JobsConfig) map[string]int`。

- [ ] **Step 1 读者**：`git grep -n "DefaultWorkers\|PeriodicWorkers"`（前 43 行，spec §2.16 的表）写台账。
- [ ] **Step 2 RED**：`PF/jobs` 的队列格与 `PF/config` 的各键的格；`t3-red-jobs`、`t3-red-config` 失败于没有这些字段。
- [ ] **Step 3 改**：照 spec §2.3；旧的调用者逐个改（只跟着签名、断言不变；`registration_test.go:82-86` 的表改两格的字面，记“改已有测试”）；`config.yaml` 的说明照 `webhook` 节的写法；`testConfig` 的 `ExpireLogsInterval` 是 `time.Hour`，别的新键照 test 的值（spec §2.3，re-106 I4）。
- [ ] **Step 4 GREEN**：`t3-jobs`（`go test -count=1 -v ./internal/platform/jobs/...`）、`t3-config`（`./internal/platform/config/... ./configs/...`），名单与 `t2-jobs`、`t2-config` 比只多不少；`t3-build`（`go build ./... && go vet ./...`）；`t3-scan`（`go test -p=1 -count=1 -run 'Jobs|Periodic|Purge|Cleanup|Deletion|Runtime' ./internal/bootstrap ./internal/modules/asset/...`）。
- [ ] **Step 5 变异**：`t3-mut-queue-check`、`-queues-hardcoded`、`-max-per-workspace`、`-retry-empty`、`-retry-min`、`-disable-after`、`-webhook-workers`、`-expire-batch`。
- [ ] **Step 6**：`t3-lint-go`；`wc -l PF/config/load_test.go` 仍 461；提交 `feat(M8/P2): River 的队列由配置给出（default、periodic、webhook），任务的队列不在配置里即不启动；P2c 的九个配置键（jobs.webhook_workers、webhook 的总开关、重试间隔、停用阈值、记录保留、每个工作区的上限，cleanup.expire_logs 的间隔、批量与预算）`。

### T4 `outbound` 的 POST（spec §2.4）

**Files**（3 个）：Create `PF/outbound/post.go`、`post_test.go`；Modify `PF/outbound/client.go`（`request` 只在 `Get` 的路上设 UA，`client.go:138-145`）

**Interfaces：**
- Produces：`(*Client).Post(ctx context.Context, rawURL string, header http.Header, body []byte) (outbound.PostResult, error)`；`outbound.PostResult{StatusCode int; Body []byte; Truncated bool}`（既有的 `outbound.Response` 不动，re-106 m1）。

- [ ] **Step 1 RED**：`post_test.go` 照 spec §2.4 的格；`t4-red`。
- [ ] **Step 2 改**；**Step 3 GREEN**：`t4-outbound`（名单与 `t1-outbound` 比只多不少）；`t4-scan`（`-run 'Outbound|LinkPreview|Crawl|Webhook' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t4-mut-follow`、`-rebind`、`-body-limit`、`-ua`、`-limit`、`-body-error`。
- [ ] **Step 5**：`t4-lint-go`；提交 `feat(M8/P2): outbound 加 POST——同一套地址规则、拨号时再判、不跟随重定向、10 秒、回答体留前 4 KiB、请求头由调用方给`。

### T5 领域：外部目录、合并、变化、负载、签名与重试（spec §2.5）

**Files**（13 个）：
- Create：`WH/domain/catalog.go`、`catalog_test.go`、`changes.go`、`changes_test.go`、`payload.go`、`payload_test.go`、`signature.go`、`signature_test.go`、`retry.go`、`retry_test.go`
- Modify：`WH/domain/errors.go`（`ErrDeliveryDisabled`、`ErrLimitReached`）、`webhook.go`（`Subscribes`）、`webhook_test.go`

**Interfaces：**
- Produces：`domain.ExternalTypes()`、`InternalTypes()`、`KindOf`、`Externals(events []shared.Event, newID func() uuid.UUID) []External`、`External{ID, Type, OccurredAt, WorkspaceID, ActorID, Resource{Kind, ID}, Changes []Change}`、`Envelope`、`GoneData`、`Sign`、`RetryDelay`、`MaxAttempts`、`SnoozeDelay`、`LogResponseBody`、`LogRequestBody`、`Succeeded`、`ErrDeliveryDisabled`、`ErrLimitReached`、`(Webhook).Subscribes(kind)`。

- [ ] **Step 1 RED**：逐类型的表（30 种内部类型各至少一格；P2a spec §2.2 八条各一格以上；合并；信封与已删；测试向量；间隔的上下界与越界；snooze 的 0、1、4、5、100 次与抖动的两端；回答体含 `\x00`、含 `\xff`、在第 4096 字节处断开的多字节序列；状态 0、99、199、200、299、300、600、999 的 `Succeeded`）；`t5-red`（`go test -count=1 ./internal/modules/webhook/domain`）。
- [ ] **Step 2 测试向量独立核**：`t5-vector`（`python3 -c` 以 `hmac`、`hashlib` 算 spec §2.5 的 `v1`，与 spec 的值相同），写台账。
- [ ] **Step 3 改**；**Step 4 GREEN**：`t5-domain`（`-v`）；`t5-archtest`（`go test -count=1 ./internal/archtest`）。
- [ ] **Step 5 变异**：`t5-mut-ref-names`、`-sort-order`、`-no-merge`、`-reading`、`-html`、`-sign-order`、`-sign-key`、`-sign-case`、`-jitter`、`-max-attempts`、`-retry-bound`、`-snooze-cap`、`-snooze-double`、`-nul`、`-utf8-cut`、`-succeeded`。
- [ ] **Step 6**：`t5-lint-go`；提交 `feat(M8/P2): Webhook 的外部事件目录（23 种、五类开关）、changes 照 P2a spec §2.2 的八条、一次发布之内按工作项合并、信封与已删的 data、HMAC-SHA256 签名与测试向量、重试的间隔与抖动（越界取末项）、snooze 的退避、记录正文的规整与成功的判定`。

### T6 负载的契约与 `webhooks:` 根（spec §2.6）

**Files**（14 个）：
- Modify：`api/modules/issue.yaml`、`api/modules/project.yaml`、`api/modules/webhook.yaml`、`api/openapi.yaml`；`MOD/issue/adapter/http/gen/oapi-codegen.yaml`、`MOD/project/adapter/http/gen/oapi-codegen.yaml`；生成的 `api/dist/openapi.yaml`、`MOD/issue/adapter/http/gen/server.gen.go`、`MOD/project/adapter/http/gen/server.gen.go`、`web/packages/api-client/src/schema.gen.ts`；`PF/httpserver/apitest/rules_test.go`、`rules_cases_test.go`；`WH/module.go`（`ExternalTypes()`）
- Create：`BS/webhook_contract_test.go`

**Interfaces：**
- Produces：`gen.WebhookIssue`（issue）、`gen.WebhookProject`（project）；打包契约里的 `WebhookIssueEvent` 等六个信封、`WebhookChange`、三个已删的形状、`webhooks:` 根 24 项；`webhook.ExternalTypes()`。

- [ ] **Step 1 RED**：`BS/webhook_contract_test.go` 与 `rules_cases_test.go` 的反例先写；`t6-red`（契约未改，钉住的测试失败于没有这些形状与根）。`t6-lint-before`（`pnpm exec redocly lint --config api/redocly.yaml`，只记录）。
- [ ] **Step 2 改契约与配置**：照 spec §2.6 与 R2；`make gen`；`t6-gen-diff`（`git diff --stat`：webhook 的 `server.gen.go`、各模块的 `bodyshape.gen.go` 不变；issue、project 的 `server.gen.go` 只多两个类型）。
- [ ] **Step 3 规则**：`rules_test.go` 走 `doc.Webhooks`（`security` 不带或恰是空表，带任何方案即拒，re-106 m8）。
- [ ] **Step 4 GREEN**：`t6-contract`（`go test -count=1 -run 'WebhookContract' ./internal/bootstrap`）、`t6-apitest`（`./internal/platform/httpserver/apitest/...`，名单与 `t2-apitest` 比只多不少）、`t6-api-client`（`pnpm --filter @nerve/api-client test` 与 `tsc`）、`t6-gen-check`（提交之后）；`t6-scan`（`-run 'Contract|Problem|Route|Operation' ./internal/bootstrap`）；`t6-lint-after`（只记录，与 `-before` 的差写台账交 P3b）。
- [ ] **Step 5 变异**：`t6-mut-shape-issue`、`-shape-project`、`-root-key`、`-rule-security`（契约的变异照“性质与变异”表下的做法，`t6-regen-after`）。
- [ ] **Step 6**：`t6-lint-go`；提交 `feat(M8/P2): Webhook 负载的契约——WebhookIssue、WebhookProject 归资源的模块（明写，由测试钉住与读形状只差读者相关与签名的字段），六个信封与请求头在 webhook.yaml，api/openapi.yaml 的 webhooks: 根 24 项；apitest 为出站项立规则`。

### T7 `webhook_logs`、存储、删除守卫与 30 天保留（spec §2.7）

**Files**（25 个）：
- Create：`MIG/sql/00056_webhook_webhook_logs.sql`、`MIG/webhook_logs_schema_test.go`；`WH/adapter/postgres/queries/deliveries.sql`、`queries/logs.sql`、`deliveries.go`、`logs.go`、`deliveries_test.go`、`logs_test.go`；sqlc 的 `gen/deliveries.sql.go`、`gen/logs.sql.go`；`BS/expire_logs.go`、`BS/expire_logs_test.go`
- Modify：`MIG/schema_test.go`、`MIG/trigram_schema_test.go`；`server/sqlc.yaml`；`deploy/runtime-grants.sql`；sqlc 的 `gen/models.go`；`WH/app/ports.go`；`WH/module.go`（`Provided` 加到期器）；`BS/workspace_deletion_catalog_test.go`；`BS/app_serve.go`；`BS/all_periodic_jobs_test.go`；`BS/runtime_role_test.go`；`BS/issue_draft_publish_test.go`（`publishSnapshot` 的名单）、`BS/issue_world_test.go`（`waitForStartupRuns` 的名单，re-106 I4）

**Interfaces：**
- Produces：`webhook.Provided.Logs`（到期器 `ExpireLogs(ctx, before time.Time, batch int) (int, error)`）；存储的 `ActiveHooks`、`HookForDelivery`、`Disable(ctx, id, reason, owner, keyID)`、`RecordFailure`、`ClearFailures`、`InsertLog`、`ListLogs`（`app/ports.go` 的接口，T8、T10、T11 用）。

- [ ] **Step 1 RED**：迁移的测试（名字、约束的反例、状态 0–999、授权）、存储的格（含带事实的 `Disable`）、`keysTo` 的反例、`expire_logs_test.go`（直接调用任务；含清理连带删记录一格，re-106 m17）与 `TestAllPeriodicJobsRun` 的两行（表的每行是按位置排的间隔，加两列）；`t7-red-schema`、`t7-red-adapter`、`t7-red-boot`。
- [ ] **Step 2 改**：迁移、`sqlc.yaml`、`make gen-go`、授权、存储、端口、`keysTo` 的例外（照 `comment_reactions` 的写法，`:73-91`）、`expire_logs.go` 与 `app_serve.go`；改已有测试照 spec §2.16（`schema_test.go`、`trigram_schema_test.go`、`all_periodic_jobs_test.go`、`runtime_role_test.go:276`、`issue_draft_publish_test.go:157-158`、`issue_world_test.go:105-109`），逐个记台账；`purge_scale_fixture_test.go:50-53` 不加（spec §2.7）。
- [ ] **Step 3 GREEN**：`t7-migrations`（`go test -count=1 ./migrations/...`）、`t7-adapter`（`./internal/modules/webhook/...`）、`t7-boot`（`-run 'Keys|Deleting|Deletion|Purge|Periodic|Runtime|ExpireLogs|Grants|Draft|Publish|Snapshot' ./internal/bootstrap`，后三项扫 `publishSnapshot` 的用者）、`t7-purge-guards`（同 `t2-purge-guards`，并列）；`t7-gen-check`（提交之后）。
- [ ] **Step 4 变异**：`t7-mut-outcome`、`-body-len`、`-status-range`、`-log-cascade`、`-disable-reason`、`-clear-always`、`-limit`、`-disable-facts`、`-owner-filter`、`-active`、`-keys-loose`、`-expire-cutoff`、`-expire-job`。
- [ ] **Step 5**：`t7-lint-go`；提交 `feat(M8/P2): webhook_logs（00056：渲染时的所有者、请求与回答有上限、状态照实记 0–999、状态与错误类恰有一个）与投递的查询（启用的 Webhook 走部分索引、原子的计数与停用、按所有者的游标列表、MATERIALIZED 的分批到期），删除守卫认 webhook_logs 的恰好端点，cleanup.expire_logs（进启动任务的两份名单）与 TestAllPeriodicJobsRun 补 asset.cleanup`。

### T8 排投递的订阅者（spec §2.8）

**Files**（16 个）：
- Create：`WH/app/enqueue_deliveries.go`、`enqueue_deliveries_test.go`；`WH/adapter/river/args.go`、`enqueue.go`、`enqueue_test.go`、`inserter.go`；`BS/webhook_enqueue_test.go`
- Modify：`WH/app/ports.go`（`Deliveries`）、`WH/app/fakes_test.go`、`WH/module_events.go`；`BS/events.go`、`BS/app_ports.go`、`BS/event_subscribers_test.go`、`BS/issue_project_deletion_jobs_test.go`、`BS/job_inserter.go`（编译期断言加一条，re-106 m14 ③）、`BS/webhook_fixture_test.go`（`seedWebhook` 的说明一句，re-106 o7）

**Interfaces：**
- Consumes：T5 的 `domain.Externals`、T7 的 `ActiveHooks`、`jobInserter.InsertManyTx`（`BS/job_inserter.go:43-49`）。
- Produces：`webhook.Subscribers(ports Provided, inserter riveradapter.Inserter, enqueueing Enqueueing)`、`webhook.Enqueueing{Enabled bool; MaxAttempts int}`、`webhook.MaxAttempts(delays)`；`riveradapter.DeliverArgs`（`Kind() = "webhook.deliver"`，队列 `webhook`）；`eventSubscribers(…, inserter jobInserter, webhookEnqueueing webhook.Enqueueing)`。

- [ ] **Step 1 读者**：`git grep -n "eventSubscribers(\|webhook.Subscribers("`（前 4 处）写台账。
- [ ] **Step 2 RED**：单测与 `BS/webhook_enqueue_test.go`、目录守卫的第 15 行与改写的第二格；`t8-red`。
- [ ] **Step 3 改**：照 spec §2.8；`TestTheAppsEventSubscribers` 照 `SRa` §7 第 4 条改写，记“改已有测试”。T8 之后、T10 之前日志里的 “Unhandled job kind”（`webhook.deliver` 还没有 worker）属预期，台账记一句（re-106 o8）。
- [ ] **Step 4 GREEN**：`t8-app`（`./internal/modules/webhook/...`）、`t8-boot`（`-run 'Subscribers|WebhookEnqueue|Deletion|ProjectDeletion' ./internal/bootstrap`）；`t8-scan`（`-run 'Notif|Navigation|Event|Deleting|Deletion|LateDelete|PurgeParent' ./internal/bootstrap`，后四项是夹具里有活的 Webhook 的删除与清理测试，re-106 o7）。
- [ ] **Step 5 变异**：`t8-mut-query-per-event`、`-query-empty`、`-switch`、`-priority`、`-not-registered`、`-switch-wiring`、`-max-attempts`。
- [ ] **Step 6**：`t8-lint-go`；提交 `feat(M8/P2): webhook_enqueue_deliveries——第 15 个订阅者，在写的事务里把一次发布映射为外部事件，一次带索引的查询、InsertManyFastTx 每个外部事件每个 Webhook 一个 webhook.deliver，次数照配置；总开关关着不排、系统的写最低优先级`。

### T9 三个模块的渲染端口（spec §2.9；逐模块一个提交）

**Files**（31 个）：
- Create（25 个）：`server/internal/shared/rendering.go`；issue 的 8 个：`MOD/issue/app/webhook_render.go`、`webhook_render_test.go`、`adapter/postgres/queries/webhook_render.sql`、`adapter/postgres/gen/webhook_render.sql.go`、`adapter/postgres/webhook_render.go`、`webhook_render_test.go`、`adapter/http/webhook_render.go`、`webhook_render_test.go`；planning、project 各同名的 8 个（映射用各模块 `adapter/http` 里已有的未导出映射：issue 的 `issueDetail` 的字段与 `commentDetail`，planning 的 `cycle`、`module`，project 的 `project`，同包可用）
- Modify（6 个）：`MOD/issue/app/ports.go`、`MOD/issue/module.go`；`MOD/planning/app/ports.go`、`MOD/planning/module.go`；`MOD/project/app/ports.go`、`MOD/project/module.go`

**Interfaces：**
- Produces：`shared.Rendering`、`shared.RenderSeen`；`(*issue.Module).WebhookRenderer()`（`RenderIssue`、`RenderComment`）、`(*planning.Module).WebhookRenderer()`（`RenderCycle`、`RenderModule`）、`(*project.Module).WebhookRenderer()`（`RenderProject`），每个 `func(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error)`，在调用方给的事务里读（T10 给的是 `ReadTx`）。按资源分派的 `bootstrap.webhookRenderer` 在 T10（re-106 m9）。

- [ ] **Step 1 RED**（每个模块）：用例单测（判定表的五行、`OwnOnly`、`Forbidden`、未知的行）、仓储的格（含已删）、映射的格（`apitest.Load(t).CheckSchema` 与“没有去掉的键”）；`t9-red-issue`、`t9-red-planning`、`t9-red-project`。
- [ ] **Step 2 issue**：照 spec §2.9；`t9-issue`（`go test -count=1 ./internal/modules/issue/...`）、`t9-scan-issue`（`-run 'Issue|Comment|Intake' ./internal/bootstrap`，这一项长，`-timeout=30m`）；变异 `t9-mut-own-only`、`-comment-judge`、`-gone-hidden`；`t9-lint-go-1`；提交 `feat(M8/P2): issue 的 Webhook 渲染端口——工作项与评论，不带凭据、在调用方的事务里按所有者的授权与只看自己的规则判，已删的按软删的行判，映射成 WebhookIssue 与 IssueComment`。
- [ ] **Step 3 planning**：同上；`t9-planning`、`t9-scan-planning`（`-run 'Cycle|Module|Planning'`）；`t9-mut-forbidden`；`t9-lint-go-2`；提交 `feat(M8/P2): planning 的 Webhook 渲染端口——迭代与模块`。
- [ ] **Step 4 project**：同上，加 R7 的“删除前读得到”（三项各一格、被移出的成员一格）；`t9-project`、`t9-scan-project`（`-run 'Project'`）；`t9-mut-before-deletion-admin`、`-member`、`-public`、`t9-mut-removed-member`、`t9-mut-cover`；`t9-archtest`；`t9-lint-go-3`；提交 `feat(M8/P2): project 的 Webhook 渲染端口（WebhookProject，没有签名的封面地址；已删的按删除前读得到判）`。

### T10 投递的 worker（spec §2.10）

**Files**（16 个）：
- Create：`WH/app/deliver.go`、`deliver_test.go`、`limiter.go`、`limiter_test.go`；`WH/adapter/river/deliver_worker.go`、`deliver_worker_test.go`；`BS/webhook_renderer.go`（自 T9 挪来，re-106 m9）、`BS/webhook_receiver_test.go`（接收端帮手）、`BS/webhook_delivery_test.go`（第一个测试）
- Modify：`WH/app/ports.go`（`Sealer.Open`、`Renderer`、`Poster`）、`WH/app/fakes_test.go`、`WH/module.go`（`Deps`、`New`、`Jobs()`、`EnqueuedKinds()`）；`BS/webhook_ports.go`（`Open`、`webhookPoster`）、`BS/webhook_ports_test.go`、`BS/app_modules.go`（次序与 `Deps`）、`BS/app_serve.go`（`Jobs`、`EnqueuedKinds`）

**Interfaces：**
- Consumes：T3 的 `webhook` 队列与配置、T4 的 `Post`、T5 的信封、签名、退避与规整、T7 的存储、T8 的 `DeliverArgs`、T9 的五个渲染方法（本 Task 建分派它们的 `webhookRenderer`）。
- Produces：`app.Deliver`（T11 的 ping 复用）、`app.Limiter`（两层）、`riveradapter` 的 `webhook.deliver` worker、`bootstrap.webhookRenderer`。

- [ ] **Step 1 读者**：`git grep -n "webhookModule\|w.hooks"` 写台账（次序的挪动）。
- [ ] **Step 2 RED**：用例与 worker 的单测、第一个组合测试；`t10-red`。
- [ ] **Step 3 改**：照 spec §2.10。
- [ ] **Step 4 GREEN**：`t10-app`、`t10-river`（`./internal/modules/webhook/...`）、`t10-boot`（`-run 'WebhookDelivery|WebhookEnqueue|WebhookPorts|Periodic|Runtime' ./internal/bootstrap`）；`t10-scan`（`-run 'Webhook|App|Deleting|Deletion|LateDelete|PurgeParent' ./internal/bootstrap`，re-106 o7）。
- [ ] **Step 5 变异**：`t10-mut-post-in-tx`、`-render-tx`、`-owner`、`-open`、`-kind`、`-hidden-log`、`-blocked`、`-last`、`-last-by-config`、`-log-owner`、`-switch`、`-limiter`、`-workspace-cap`、`-release`、`-next-retry`、`-cancel`、`-snooze-meta`。
- [ ] **Step 6**：`t10-lint-go`；提交 `feat(M8/P2): webhook.deliver——每个 Webhook 至多一个、每个工作区至多 worker 数减一个在途，取不到按退避 snooze；总开关；三段（短事务里复核，只读快照里以所有者渲染，事务之外签名并经 Webhook 的出站实例 POST，再写记录——归渲染时的所有者——与计数）；按配置重试、用尽与被挡计数、原子的停用；按资源分派的渲染器，webhook 模块在 project 之后构造`。

### T11 ping 与投递记录（spec §2.11）

**Files**（32 个）：
- Create：`WH/app/ping.go`、`ping_test.go`、`list_deliveries.go`、`list_deliveries_test.go`；`WH/adapter/river/ping_worker.go`、`ping_worker_test.go`；`WH/adapter/http/deliveries.go`
- Modify：`WH/app/ports.go`、`WH/app/fakes_test.go`、`WH/app/views.go`、`WH/app/create_webhook.go`、`create_webhook_test.go`、`WH/app/locks.go`（建在工作区的行上取 `FOR NO KEY UPDATE`）；`WH/adapter/postgres/queries/webhooks.sql`、`gen/webhooks.sql.go`、`webhooks.go`、`webhooks_test.go`（`CountWebhooks`）；`WH/adapter/http/handler.go`、`handler_test.go`、`refusals_test.go`、`gen/server.gen.go`；`BS/app_modules.go`（`MaxPerWorkspace`）；`WH/module.go`（路由、`Jobs`、`EnqueuedKinds`）；`api/modules/webhook.yaml`、`api/openapi.yaml`、生成的 `api/dist/openapi.yaml`、`web/packages/api-client/src/schema.gen.ts`；`BS/permission_matrix_webhook_test.go`、`BS/webhook_locks_test.go`；`web/apps/web/core/lib/error-messages.ts`、`web/packages/i18n/src/locales/en/errors.json`、`web/packages/i18n/src/locales/zh-CN/errors.json`

**Interfaces：**
- Produces：`pingWebhook`、`listWebhookDeliveries` 两个操作；`riveradapter` 的 `webhook.ping` worker；`createWebhook` 的上限与 409 `webhook.limit_reached`（re-106 I2 (c)，spec R23）；矩阵 6 行 36 格。

- [ ] **Step 1 RED**：用例单测（含建到上限、锁外与锁下各数一次）、存储的 `CountWebhooks`、矩阵 6 行（先于接线跑一次：路由不在、格失败）、`handler_test.go` 经 `apitest.Main` 的码、`refusals_test.go` 的两个新操作与两个新码、`webhook_locks_test.go` 的建的互斥一格；`t11-red`。
- [ ] **Step 2 改**：契约（`WebhookDelivery.request_headers` 是五个属性的闭合对象，re-106 m7）、`make gen`、用例、worker、处理器、`Register`、建的上限与锁、矩阵行与 `cellAccepted`、`cellLimitReached`、记录与上限的种子、`webhook_locks_test.go` 的清单与 `create_webhook_test.go` 的调用序列（记“改已有测试”）、两个码的文案。
- [ ] **Step 3 GREEN**：`t11-app`（`./internal/modules/webhook/...`）、`t11-http`（`./internal/modules/webhook/adapter/http/...`）、`t11-matrix`（`-v -run '^TestPermissionMatrix$'`，格数比 `t2-matrix` 恰多 36、墙钟）、`t11-apitest`（`go test -count=1 ./internal/platform/httpserver/apitest/...`，作者规则看新的形状，re-106 m7）、`t11-contract`（`-run 'Contract|Route|Operation|Problem|Matrix' ./internal/bootstrap`）、`t11-web`（`pnpm --filter web exec vitest run core/lib/error-messages.test.ts`、`node tools/i18n-keys.mjs`）、`t11-gen-check`（提交之后）；`t11-scan`（`-run 'Webhook' ./internal/bootstrap`；P2b 的 Webhook 测试每个工作区建的都在 test 的上限 5 之内，红了先看这一条）。
- [ ] **Step 4 变异**：`t11-mut-owner-filter`、`-ping-owner`、`-switch-first`、`-limit`、`-limit-lock`（`t11-mut-ping-count` 在 T12）。
- [ ] **Step 5**：`t11-lint-go`；`make lint-web`、`make knip` 各一张收据；提交 `feat(M8/P2): Webhook 的测试投递（POST …/ping 答 202 与投递 id，总开关关着 409，一次、不重试、不计失败）与投递记录（GET …/deliveries，游标分页，只列调用者是所有者的行）；每个工作区的 Webhook 数上限（webhook.max_per_workspace，建到上限 409 webhook.limit_reached，建在工作区的行上互斥）；权限矩阵 6 行 36 格`。

### 本机三路（主控，T11 之后、T12 之前）

- [ ] 全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读），与 `cp0-test-shard*` 并列。红了先查根因，派修复，不重跑了事。

### T12 组合测试：投递的全链（spec §2.12）

**Files**（7 个）：Modify `BS/webhook_delivery_test.go`；Create `BS/webhook_cascades_test.go`、`webhook_retry_test.go`、`webhook_blackhole_test.go`、`webhook_outbound_wiring_test.go`、`webhook_ping_test.go`、`webhook_relation_readings_test.go`

- [ ] **Step 1 写**：照 spec §2.12；接收端只用 `127.0.0.1`（R18）；轮询带时限，不 sleep 等结果；等满 `postLimit` 的只留黑洞①一格，各格断言之后由接收端关掉连接（re-106 m10）；②③ 的时限先在台账里量定（spec §2.12，Ruling）；每个文件约 400 行以内。
- [ ] **Step 2 GREEN**：`t12-delivery`、`t12-cascades`、`t12-retry`、`t12-blackhole`、`t12-outbound-wiring`、`t12-ping`、`t12-relation-readings`（各 `go test -p=1 -count=1 -run '^<名字>$' ./internal/bootstrap`）；`t12-scan`（`-run 'Webhook'`）。
- [ ] **Step 3 变异**：`t12-mut-merge`、`-rollback`、`-retry-delivery-id`、`-redirect`、`-disable`、`-nul`、`-no-limiter`、`-workspace-cap`、`-snooze-backoff`、`-post-in-tx`、`-poster-instance`、`-rebind`、`-switch-worker`、`-reading`，与 `t11-mut-ping-count`。不被杀的先查测试，不放宽变异。
- [ ] **Step 4 落路**：`t12-go-list` 对 `t2-go-list` 列新的顶层名；`t12-new-tests-json`（`go test -p=1 -count=1 -json -run '^(<新名>)$' ./internal/bootstrap`）取各自的墙钟；桶与路（`cuts=(0 24 60 100)`）进 `L/t12-buckets.md`；当场照 spec §2.16 的算法重算三路的预测（`t12-margin`，写台账），任一路过八成即停下报告主控、写成负责人的问题，不等分支 CI 1（re-106 m10）。
- [ ] **Step 5**：`t12-lint-go`；提交 `test(M8/P2): Webhook 投递的全链——23 种外部类型、连带与合并、接收端的怪回答、重试与停用、黑洞、放大的两格与不持连接、走 Webhook 的出站实例与拨号时再判、ping、关联的读法两处一致`。

### T13 组合测试：可见、记录与渲染的对照（spec §2.13）

**Files**（5 个，Create）：`BS/webhook_visibility_test.go`、`webhook_owner_test.go`、`webhook_deliveries_owner_test.go`、`webhook_render_parity_test.go`、`webhook_payload_leaks_test.go`

- [ ] **Step 1 写**：照 spec §2.13；对照的读者照 re-106 m13：工作项与评论用 `issueColumns`（`BS/permission_matrix_issue_columns_test.go:39-41`）、迭代与模块用 `cycleColumns`（`permission_matrix_cycles_test.go:40-42`）、项目用 `projectColumns`（`permission_matrix_columns_test.go:45-46`），只读调用，不改那几个矩阵文件；日期相对业务时钟。
- [ ] **Step 2 GREEN**：`t13-visibility`、`t13-owner`、`t13-deliveries-owner`、`t13-parity`、`t13-leaks`；`t13-scan`（`-run 'Webhook|Permission'`）。
- [ ] **Step 3 变异**：`t13-mut-own-only`、`-ref-names`、`-project-gone`、`-renderer-dispatch`、`-owner-actor`、`-credential`、`-secret`、`-owner-filter`、`-takeover-render`、`-log-owner`、`-parity-parent`、`-before-deletion`、`-before-deletion-member`、`-before-deletion-public`、`-cover-url`、`-subscribed`。
- [ ] **Step 4 落路**：同 T12 的 Step 4（`t13-go-list`、`t13-new-tests-json`，进 `L/t13-buckets.md`）。
- [ ] **Step 5**：`t13-lint-go`；提交 `test(M8/P2): Webhook 的可见与记录——判定表的三类负例、所有者降级与无凭据、换签名密钥、记录只给所有者与接管（S2，含在途的接管）、渲染端口与读接口逐格对照、负载里没有签名地址与邮箱`。

### T14 e2e 的接收端与故事（spec §2.14）

**Files**（3 个）：Modify `e2e/fixtures/webhook.ts`、`e2e/fixtures/test.ts`；Create `e2e/stories/webhook/k2-webhook-delivery.spec.ts`

- [ ] **Step 1 写**：照 spec §2.14；测试向量与 spec §2.5 同；验签的头解析、5 分钟的容差与 `crypto.timingSafeEqual`（先比长度）照 spec §2.14（re-106 m16）。
- [ ] **Step 2 GREEN**：`make build`；`t14-story`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --project=chromium stories/webhook/k2-webhook-delivery.spec.ts`）；`t14-list`（`--list` 末行 608）；`t14-pages-scope`（各页面配置的 `--list` 不含新文件）；`pnpm --filter web exec react-router typegen` 之后 `make lint-web`（`t14-lint-web`）。
- [ ] **Step 3 变异**：`t14-mut-verify`、`-receiver`、`-skew`。
- [ ] **Step 4**：提交 `test(M8/P2): e2e 的 Webhook 接收端与验签（e2e/fixtures/webhook.ts 的普通函数与 fixture）；API 故事：测试向量与 ping、工作项的三种事件、500 之后的重试`。

### 分支 CI 1（主控，T14 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p2c <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t13-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；`TestPermissionMatrix` 的墙钟（`L/t12-matrix-wall.py`）；e2e 的 608。`SR` §5 记这一行（`SRb` §5 的写法）。红了先查根因；任一作业越过期限的八成先报告。

### T15 写入基准之后、阶段记录、文档、检查点 1 与分支 CI 2（主控）

**Files**（7 个）：
- Modify：`docs/v0/plane-diff.md`（二·按表、三·接口差异各一行，四·行为差异 `:336` 改写）；`HO8/M2-closeout.md`、`HO8/M3-closeout.md`、`HO8/M4-closeout.md`、`HO8/M5-closeout.md`（处理结果）；`SR` §1–§8；`D:237`、`:517`

- [ ] **Step 1 写入基准之后**：照 spec §2.15 建临时 detached worktree（`git worktree add --detach <草稿区>/p2c-bench-base d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，用完 `git worktree remove`），交替跑 `t15-bench-base-1`、`t15-bench-branch-1`、`t15-bench-base-2`、`t15-bench-branch-2`；照线判。池的等待：`t15-pool-wait`（探针，跑完删）。
- [ ] **Step 2 文档**：处理结果、plane-diff、`D:237`、`:517`、`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据，§6 新测试的落路与余量，§7 照 spec §5，含 re-106 I2 (e) 的已知限制）；`t15-doc-links`、`t15-keywords`；提交 `docs(M8/P2): P2c 的阶段记录、差异清单与 6 行交接的处理结果；写入基准与池的等待`。
- [ ] **Step 3 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`bash L/cp1-quick.sh cp1`（四张收据）。
- [ ] **Step 4 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，照 `SRb` §5 的判别法与分支 CI 1 比；以实测重算 spec §2.16 的余量，任一路过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”，另核 e2e 的 `verifyWebhookSignature` 以常量时间比较（测不出来，靠审查，re-106 m16）；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T15 Step 4）；`git merge --no-ff codex/m8-p2c`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2c-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P2c 一行与 `SR` §9 合并之后的几项由下一段（P3a）的 T1 回填。

**超限时的拆法**：现在 15 个 Task（re-106 之后：T1 15、T3 28、T4 3、T5 13、T6 14、T7 25、T8 16、T9 31、T10 16、T11 32、T12 7、T13 5、T14 3、T15 7，都在 50 个的停线之内）。T9 若一次做不完，照模块拆成 T9a（issue）与 T9b（planning、project），Task 数到 16；别的 Task 改到的文件过 50 个或要拆，停下报告主控——再拆就超过 16（`D:443`），届时照 spec §7 的“P2c-1 投递核心（T1–T10）、P2c-2 记录、ping 与验收（T11–T15）”由主控定。
