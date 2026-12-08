# M8 / P3a plan：接口调用日志

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P2d 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-08：合并 `18466e08`（`--no-ff`），main CI 48055433532 attempt 1 全绿；10 个 Task，照本 plan，不拆（T1 两个提交；整审之后的修复轮三个提交与主控的措辞一个，见阶段记录 §9；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P3a-api-call-log-review.md)；限定复审交来的几处由 P3b 的 T1、T2 做）。起草（2026-12-08），经预检 [re-109](../../../reviews/re-109-M8P3a预检.md)（修正后可执行，0/5/11/12）照改（re-109 §6），再经复核 [re-110](../../../reviews/re-110-M8P3a预检复核.md)（可执行，0/0/7/8）照改（re-110 §6）；负责人 2026-12-08 定网页自己的写照记（spec §7、`D` §15 H）。

**Goal：** 把 K10（`D:41`）的服务端做全：`platform/httpserver` 在 rateLimit 与 bodyshape 之间挂一个只交平台自己知道的各项的挂点；新模块 `audit` 只收有执行者的写（网页自己发的也记，负责人 2026-12-08），补上执行者、凭据种类与 PAT 的 id，进程内有界缓冲、每秒或满 500 条以一条 `unnest` 的幂等 INSERT 写进 `api_activity_logs`，失败重试一次再丢、丢弃计数与限频的 WARN；停机时 HTTP 排空之后、River 停之前写完（最坏停机 36 → 41 秒，README 与设计的 compose 宽限期随之）；`cleanup.expire_logs` 按 `audit.retention`（30 天）分批硬删，与 `webhook_logs` 分预算；`GET /me/api-calls` 读自己的；先拆 `permission_matrix_test.go` 再加豁免；以 e2e 的页面故事把增长估计的数写实进 README（量与上界）；另做 P2d 交来的 T1。

**Architecture：** `HS/calls.go`（`Call`、`CallRecorder`、`recordCall`）与 `HS/api.go` 的 `inOrder`；`AU`：`domain/call.go`（规整）、`app/`（`Writer`、`RecordCall`、`ListCalls`、端口）、`adapter/postgres/`（`queries/calls.sql` 的批量写、读与分批删）、`adapter/http/`（`listApiCalls` 的处理器、实现 `CallRecorder` 的记录器）、`module.go`；迁移 `00059`；`PF/config/audit.go`；bootstrap 接路由、挂点、起停与保留名单，`expire_logs.go` 分预算；契约 `api/modules/audit.yaml`。

**Tech Stack：** Go 1.27（标准库的 `uuid`、`net/http` 的 `ResponseController`）、PostgreSQL 18 的 testcontainers（`unnest`、`MATERIALIZED` 的 CTE、`SKIP LOCKED`、`inet`）、sqlc、oapi-codegen v2.8.0 与 bodyshapegen、redocly、openapi-typescript、Playwright。

**Spec：** [P3a spec](../specs/P3a-api-call-log.md)（§2 是合同，§3 的 R1–R14 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.8、§3.10、§4.1–§4.3、§5、§6.3、§6.4、§8.3、§9、§12。缩写同 spec（`D`、`BS`、`MOD`、`AU`、`WH`、`PF`、`HS`、`MIG`、`R03`、`L`、`PR`、`SR`、`SRd`、`A`、`H2`、`H7`）。台账 `L` = `.superpowers/sdd/M8-P3a-api-call-log/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“拆开的段共用一个号”——P3a、P3b 都是 `M8/P3`。
- 挂点（`:187`）：“一个按路由的中间件，紧接在 rateLimit 之后……所以 bodyshape 的 400 也记；`API.Middlewares` 的顺序测试核对（M2 交接 §1）。”
- 不记（`:189`，预检之后的行内修订）：“请求体与回答体（登录与改密码的密码、刷新令牌、新 PAT 的值都在体里），除 UA 与 `X-Request-Id` 之外的任何请求头（令牌头因此不会入库）。”
- 负责人的决定（`:627`，§15 H）：“照记：调用日志记每一个通过认证的写，会话与 PAT 一样（§3.8 `:188` 不变），没有例外的名单”。
- 写法（`:190`）：“有界缓冲（起草人提议上限 1 万条，按需增长、不预分配……），每秒或满 500 条批量写一次……批量写失败重试一次，再失败则丢弃这一批并计数；缓冲满则丢弃并计数；两种丢弃合起来至多每分钟一条 WARN（停机时有丢弃另记一条，P3a 预检 re-109 o8）。……进程崩溃至多丢一秒，不与业务写同一事务。”
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；安全与数据正确性按设计做全（体与头不入库、看不到的请求照 `D:191`）；每个守卫要有能让它失败的变异，接线一级的性质要有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的测试；不碰别的项目的容器；不 stash、clean、reset --hard、force push、checkout/restore 文件；实现代理不带 `model`，审查者是只读的 `fable`；每段至多 16 个 Task；文件超过 400 行先拆再加。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字（`p3a-probe-…`）、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异与探针的临时改动只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：表、领域、存储、写入器、挂点、配置与接线（T4–T8）先写测试、留 RED，再改、GREEN；K10 的组合测试（T9）写在实现之后，证明是下表的变异。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。每个提交都绿：T4、T5、T7 的 GREEN 各跑整个 `./internal/archtest/...`，T4 的 `t4-boot` 选 `TestEveryModuleDeclaresItsActionsOrHasNone`，T7 另跑 `./internal/platform/httpserver/apitest/...`（RV9 I1）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`。
- **探针不入库**：T10 的增长探针只经 `mutate.py` 临时改 `e2e/fixtures/test.ts`、跑完复原；提交之前 `git status --porcelain` 不含 `probe`。
- **回归的边界**：既有断言不改，除了 spec §2.11 的总表点名的，逐个记台账（`改已有测试`）；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；超过 400 行的文件只做不加净行的改动（本段范围内：`PF/config/load_test.go` 461；`BS/permission_matrix_test.go` 452 由 T3 先拆），接近 400 行的（`PF/config/validate_test.go` 384、`config.go` 384、`HS/middleware_test.go` 295 不改）只加 spec 点名的一两行。
- **旧测试的扫查**：T4–T9 的 GREEN 各有一项按领域的扫查（`t<N>-scan`）；T8 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）并当场重算余量。
- **范围**：只动各 Task 列的文件；`web/` 只 `web/packages/api-client/src/schema.gen.ts`（T7），`e2e/` 只新加 `e2e/stories/audit/k10-api-calls.spec.ts`（T9）；`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh` 不动，`tools/keywords.json` 只 T1 改 phase 一行（快核的五项）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（组合测试只用 `127.0.0.1` 的字面量）；e2e 装浏览器的镜像慢；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P3)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。代码注释引“M8 P3a spec §…”“M8 P3a spec R…”。

## Review Focus

1. **体、头与秘密不入库**（R1、R4；T4、T6、T9）：`HS.Call` 没有放体与头的字段；路径取 `EscapedPath()`、不含查询串；UA 规整之后截 512 个字符；公开写没有执行者、不记（规则只在 `RecordCall`，RV9 I5）；`createApiToken`、改密码、续期、邀请与 Webhook 的密钥、签过名的上传地址都在体或回答里（名单照契约补全，RV9 m8）；写的路径参数名按契约守（路径原样入库，re-110 m6）。钉：`AU/domain/call_test.go`、`HS/calls_test.go`、`BS/call_log_secrets_test.go`（含 `TestNoWritePathParameterIsASecret`）与 `t6-mut-query`、`t9-mut-query`、`t9-mut-ua-auth`、`t9-mut-public`、`t9-mut-path-param`、`t4-mut-ua-utf8`。
2. **挂点的位置与看不到的请求**（R2；T6、T9）：rateLimit 之后、bodyshape 之前；在认证或平台限流处结束的 401 与 429、路径参数格式错的 400、未知的 `/api/`、原始文件传输、公开写都不记；bodyshape 的 400、处理器自己答的 401 与模块限流（改密码）的 429 记——领域与测试都不按状态筛，负例按各个请求自己的请求 id 断言（RV9 I3）。行为一级与接线一级各钉一次。钉：`HS/calls_test.go`、`BS/call_log_test.go` 与 `t6-mut-before-auth`、`t6-mut-before-ratelimit`、`t6-mut-after-bodyshape`、`t9-mut-before-ratelimit`、`t9-mut-after-bodyshape`、`t9-mut-skip-429`。
3. **每个写恰一行**（R1、R2；T9）：契约里每个需要令牌的写在真实的应用上各一行，`(method, route)` 的集合等于契约的。钉：`TestEveryAuthenticatedWriteHasOneCallLogRow` 与 `t9-mut-skip-delete`、`t9-mut-skip-4xx`、`t8-mut-calls-wiring`。
4. **写入器的界、丢弃与停机**（R5、R6；T5、T8）：上限 1 万、满 500 即写、每批至多 500、重试一次且幂等（`ON CONFLICT (id) DO NOTHING`）、两种丢弃计数、WARN 至多每分钟一条（每一拍都看）与停时一条；停的语义（到期取消在途的写、返回时循环已结束、没写出的计入写失败、停后的 `Add` 计入缓冲满；置停止与取走最后一批在同一段锁里，守恒一格与停的那一刻的 `Add` 一格；RV9 m3、m4，re-110 m4）；停在 HTTP 排空之后、River 与连接池之前，写完缓冲、至多 5 秒，停机最坏 41 秒，README、`D:313` 与 `H2:35` 随之（RV9 I2）；请求的路上不读库、不阻塞。钉：`AU/app/writer_test.go`、`BS/call_log_run_test.go` 与 `t5-mut-*`、`t8-mut-stop-*`。
5. **只读自己的**（R12；T4、T5、T9）：`ListCalls` 只以执行者读，`api_token_id` 只在自己的行里筛；次序与游标不重不漏；按令牌筛走部分索引，不筛的不是顺序扫描（RV9 m10、re-110 m1）。钉：`calls_test.go`（含 `EXPLAIN` 一格）、`list_calls_test.go`、`BS/call_log_list_test.go` 与 `t4-mut-list-*`、`t4-mut-token-index`、`t9-mut-list-actor`。
6. **保留与分份**（R8；T4、T8）：`<` 的界、`MATERIALIZED` 的 CTE 与 `SKIP LOCKED`、业务时钟；`audit.retention` 接进名单；预算分份、用不完往后流、份是软的、不为算份另读钟（一个模块时读钟的次数与行为都不变，RV9 m6）。钉：`calls_test.go` 的三格、`BS/expire_logs_share_test.go` 与 `t4-mut-expire-*`、`t8-mut-expire-list`、`t8-mut-retention-key`、`t8-mut-share-*`。
7. **纯搬移与旧测试的稳**（R11、R14；T3、T8）：矩阵三个文件的名单与三段文本按序前后相同；`writtenInTheBackground` 以全名判；十处“放还了连接”的轮询；矩阵格数与墙钟。
8. **写的路上的代价**（R5；T2、T10）：写入基准两对；增长估计的式子、网页自己的写的份额与上界（照记已由负责人定，T10 只把数写实）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 字段的规整与收什么 | `t4-domain`（RED `t4-red-domain`） | `t4-mut-write-only`（读也收）→ 读一格；`t4-mut-kind`（有 PAT 的 id 也记 `session`）→ PAT 一格；`t4-mut-route`（不去方法）→ 一格；`t4-mut-path-cap`（不截）→ 2049 字节一格；`t4-mut-ua-bytes`（按字节截）→ 汉字一格；`t4-mut-ua-utf8`（不换坏字节）→ 坏 UTF-8 一格 | `AU/domain/call.go` | T4 |
| 表的约束 | `t4-migrations`（RED `t4-red-schema`） | 九个 CHECK 各一条（各删一个，RV9 m1 ③）：`t4-mut-kind-check`、`-token-check`、`-method-check`、`-route-check`、`-path-check`、`-status-check`、`-duration-check`、`-ua-check`、`-request-id-check` → 各自的反例；`t4-mut-token-index`（删部分索引）→ 索引定义一格与 `t4-adapter` 的 `EXPLAIN` 一格的按令牌筛的一半 | `MIG/sql/00059_audit_api_activity_logs.sql` | T4 |
| 授权 | `t4-boot` | `t4-mut-grant`（删那一行）→ `TestTheGrantsFileCoversEveryRelationAndFunction` | `deploy/runtime-grants.sql` | T4 |
| 模块的动作表（RV9 I1） | `t4-boot` | `t4-mut-actionless`（`actionlessModules` 去掉 `audit`）→ `TestEveryModuleDeclaresItsActionsOrHasNone` | `BS/actions_test.go` | T4 |
| 批量写 | `t4-adapter`（RED `t4-red-adapter`） | `t4-mut-token-null`（`api_token_id` 去掉 `nullif`）→ 会话行一格；`t4-mut-ip-null`（`ip` 去掉 `nullif`）→ 没有 IP 一格；`t4-mut-insert-conflict`（去掉 `ON CONFLICT (id) DO NOTHING`）→ 同一批写两次一格（RV9 m5） | `AU/adapter/postgres/gen/calls.sql.go` | T4 |
| 读自己的一页 | `t4-adapter` | `t4-mut-list-actor`（去掉 `actor_id =`）→ 别人的行一格；`t4-mut-list-token`（适配器有 `tokenID` 时也走不筛的那条）→ 筛一格；`t4-mut-list-order`（`DESC` 改 `ASC`）→ 次序一格；`t4-mut-list-cursor`（`<` 改 `<=`）→ 翻页不重一格 | `AU/adapter/postgres/gen/calls.sql.go`、`calls.go` | T4 |
| 分批删 | `t4-adapter` | `t4-mut-expire-bound`（`<` 改 `<=`）→ 界上一格；`t4-mut-expire-cte`（改回 `IN` 子查询）→ 强制重扫的计划下一批不超过上限一格；`t4-mut-expire-skip`（去掉 `SKIP LOCKED`）→ 锁着的行跳过一格 | `AU/adapter/postgres/gen/calls.sql.go` | T4 |
| 有界缓冲与批 | `t5-app`（RED `t5-red`） | `t5-mut-cap`（不设上限）→ 上限一格；`t5-mut-kick`（满 500 不踢）→ “不等间隔”一格；`t5-mut-chunk`（一次写整个缓冲）→ 每批至多 500 一格 | `AU/app/writer.go` | T5 |
| 重试与丢弃 | `t5-app` | `t5-mut-retry-none`（不再试）→ 再试成功一格；`t5-mut-retry-forever`（一直试）→ 丢这一批一格；`t5-mut-drop-uncounted`（写失败不计）→ 计数一格 | `AU/app/writer.go` | T5 |
| WARN 的频度 | `t5-app` | `t5-mut-warn-every`（每次写完都 WARN）→ 一分钟一条一格；`t5-mut-warn-clock`（一分钟取 `time.Now` 而不取注入的运行时钟，RV9 m1 ②）→ 假钟拨过一分钟才有第二条一格；`t5-mut-warn-idle`（只在写过的一拍看 WARN）→ 缓冲空着而有计数一格 | `AU/app/writer.go` | T5 |
| 停 | `t5-app` | `t5-mut-stop-noflush`（停时不写）→ 一格；`t5-mut-stop-unbounded`（最后的各批不由 `Stop` 的 ctx 派生、仍用与之无关的 2 秒）→ 卡住的存储一格（`Stop` 按界返回、返回时循环已结束、卡住的那一次已取消）；`t5-mut-stop-uncounted`（到期没写出的不计）→ 同一格的 WARN 的数；`t5-mut-add-after-stop`（停后照追加）→ 一格；`t5-mut-after-stop-uncounted`（停后的 `Add` 不计）→ “停之后 `Add` 计入缓冲满”一格与守恒一格；`t5-mut-stop-flag-late`（最后一批写完才置已停）→ 停的那一刻的 `Add` 一格（re-110 m4）；`t5-mut-stop-warn`（停时不另写 WARN）→ 一格。“置停止与取走最后一批在同一段锁里”只有竞态能破，照本段的纪律不另设变异，由守恒一格在 `t5-repeat`（`-race -count=20`）里跑、整审看（RV9 m3、m4） | `AU/app/writer.go` | T5 |
| 记录与读的用例 | `t5-app` | `t5-mut-record-clock`（`created_at` 取运行时钟）→ 业务时钟一格；`t5-mut-record-public`（`RecordCall` 不判执行者、以零 id 记）→ 没有执行者一格（规则只在这里，RV9 I5）；`t5-mut-list-next`（不多读一行）→ 下一页一格 | `AU/app/record_call.go`、`list_calls.go` | T5 |
| 挂点的位置 | `t6-httpserver`（RED `t6-red`） | `t6-mut-before-auth`（`a.recordCall` 挪到 `a.authenticate` 之前）→ 401 一格与失败闸门的 429 一格；`t6-mut-before-ratelimit`（挪到 `a.rateLimit` 之前）→ 限流的 429 一格（RV9 m1 ①）；`t6-mut-after-bodyshape`（挪到 bodyshape 之后）→ 400 一格 | `HS/api.go` | T6 |
| 交出的各项 | `t6-httpserver` | `t6-mut-query`（`Path` 取 `r.URL.RequestURI()`）→ 路径一格；`t6-mut-panic`（状态不看是否正常返回）→ panic 一格；`t6-mut-duration`（耗时恒 0）→ 一格；`t6-mut-unwrap`（删 `statusRecorder.Unwrap`）→ Flush 一格；`t6-mut-nil-wraps`（`Calls` 为空也包装）→ 不包装一格 | `HS/calls.go`、`HS/middleware.go` | T6 |
| 配置 | `t7-config`（RED `t7-red-config`） | `t7-mut-retention-min`（不拒 `0s`）→ 一格 | `PF/config/audit.go` | T7 |
| 读接口的映射 | `t7-http`（RED `t7-red-http`） | `t7-mut-filter-dropped`（处理器不传 `api_token_id`）→ 筛一格 | `AU/adapter/http/handler.go` | T7 |
| 路由与豁免 | `t7-boot`（RED `t7-red-boot`） | `t7-mut-register`（`route` 不注册 audit）→ `TestAPIRoutesAreTheContractsOperations`；`t7-mut-exempt`（`matrixExempt` 去掉 `audit`）→ `TestThePermissionMatrixCoversEveryOperation`（`actionlessModules` 的一条在 T4） | `BS/app_serve.go`、`BS/permission_matrix_exempt_test.go` | T7 |
| 挂点接上、停机次序（接线一级） | `t8-boot`（RED `t8-red`） | `t8-mut-calls-wiring`（去掉 `Calls:`）→ `TestRunWritesTheCallLogAfterHTTP`（没有那一行）；`t8-mut-stop-missing`（`run` 不停写入器）→ 同一测试；`t8-mut-stop-after-close`（停写入器挪进 `close`、在连接池之后）→ 同一测试；`t8-mut-stop-first`（ctx 一结束即停写入器，在 HTTP 排空之前）→ 同一测试（放锁之前已有 `api call log stopped`，那一行被丢） | `BS/app_serve.go`、`BS/app.go` | T8 |
| 保留的接线与分份 | `t8-boot` | `t8-mut-expire-list`（名单没有 audit）→ `TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock`；`t8-mut-retention-key`（audit 取 `webhook.log_retention`）→ 同一测试；`t8-mut-share-none`（每个模块到总预算的尽头）→ `TestExpireLogsGiveEachModuleItsShare` 的第一段；`t8-mut-share-fixed`（份 = 总预算 ÷ 模块数，不往后流）→ 第二段；`t8-mut-share-hard`（每份各带一个到期的 ctx）→ 第三段（假钟，按 `ctx.Deadline()` 判那一批被截，re-110 m3）；`t8-mut-share-extra-read`（每个模块开头、含第 1 个，为算份另读一次运行时钟）→ 既有的 `TestExpireLogsDeleteInBatchesWithinTheBudget`（三次运行各删 0 行，要 2、2、1；新测试的第一段也红；RV9 m6、re-110 m2） | `BS/app_serve.go`、`BS/expire_logs.go` | T8 |
| 后台写的表 | `t8-boot` | `t8-mut-skip-loose`（以前缀 `public.api_` 判）→ `TestTheBackgroundTablesAreRiversAndTheCallLog` | `BS/table_rows_test.go` | T8 |
| 会话与 PAT、字段（接线一级） | `t9-boot` | `t9-mut-start-missing`（`run` 不起写入器）→ `TestAPICallsOfSessionsAndTokensAreLogged`（等不到行）；`t9-mut-kind`（同 `t4-mut-kind`）→ 同一测试；`t9-mut-ua-bytes`（同 `t4-mut-ua-bytes`）→ 同一测试；`t9-mut-after-bodyshape`（同 `t6-mut-after-bodyshape`）→ 同一测试（400 的行）；`t9-mut-skip-429`（领域不收 429）→ 同一测试（处理器一级的 429 一行，RV9 I3） | `BS/app.go`、`AU/domain/call.go`、`HS/api.go` | T9 |
| 看不到的请求（接线一级） | `t9-boot` | `t9-mut-before-ratelimit`（同 `t6-mut-before-ratelimit`）→ `TestTheCallLogSkipsWhatItCannotSee`（平台限流 429 的那个请求 id 有了行）；`t9-mut-public`（同 `t5-mut-record-public`）→ 同一测试（公开写的请求 id 有了行） | `HS/api.go`、`AU/app/record_call.go` | T9 |
| 敏感值不入库 | `t9-boot` | `t9-mut-query`（同 `t6-mut-query`）→ `TestNoSecretReachesTheCallLog`（查询串的标记）；`t9-mut-ua-auth`（挂点的 `UserAgent` 取 `Authorization` 头）→ 同一测试（bearer 的令牌）；`t9-mut-path-param`（“不是秘密”的规则去掉 `reaction`）→ `TestNoWritePathParameterIsASecret`（报出带 `{reaction}` 的写，re-110 m6） | `HS/calls.go`、`BS/call_log_secrets_test.go` | T9 |
| 每个写恰一行 | `t9-boot` | `t9-mut-skip-delete`（领域的写去掉 `DELETE`）→ `TestEveryAuthenticatedWriteHasOneCallLogRow`；`t9-mut-skip-4xx`（只收 400 以下）→ 同一测试 | `AU/domain/call.go` | T9 |
| 只读自己的（接线一级） | `t9-boot` | `t9-mut-list-actor`（同 `t4-mut-list-actor`）→ `TestListApiCallsReadsOnlyTheCallersOwn` | `AU/adapter/postgres/gen/calls.sql.go` | T9 |

T1、T2、T3、T10 不加守卫，没有变异（T3 的纯搬移以三种核法证：名单、三段文本按序、格数）。

## Tasks

10 个 Task（设计估约 8 个，`D:454`）。检查点 0、T8 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T10 的 Step 4–5 是主控的。

### T1 P2d 的回填、phase 与本段阶段记录的骨架（可派实现代理）

**Files**（8 个）：
- Modify：`WH/adapter/postgres/chains.go`（`:231-235` 的注释）、`WH/app/chain_ports.go`（`:45-50` 的注释）；`tools/keywords.json`（`:2`）；`docs/v0/M8-open-release/specs/P2d-webhook-scheduling.md`（`:3`、`:75`、`:84`、`:238`、§4 的 A1–A11）；`docs/v0/M8-open-release/plans/P2d-webhook-scheduling.md`（`:3`）；`SRd`（`:3`、`:8`、`:207`、`:251`、`:287`、§5 的作业表两行、§8 的修复轮、§9 第 3–7 条）；`D`（`:520`）
- Create：`docs/v0/M8-open-release/reviews/P3a-api-call-log-review.md`（`SR` 骨架）

**Interfaces：** 无（只改注释）。

- [ ] **Step 1 基线**：`git rev-parse HEAD 26db5650^1 26db5650^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P3a-api-call-log/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 608；`t1-pd-verify`（`python3 .superpowers/sdd/M8-P3a-api-call-log/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2d-integration-20261208`）`files` 4445。
- [ ] **Step 2 注释与 phase**：spec §2.1 第 2 项的两处注释（多进程的前提：同一只不倒退的钟；慢 δ 时退回修复轮之前的行为，不丢不重）；第 7 项的 phase；`t1-build`（`sh -c 'cd server && go build ./... && go vet ./internal/modules/webhook/...'`）、`t1-lint-go`、`t1-keywords-1`（`node tools/keywords.mjs`）；提交 1 `docs(M8/P3): 关键词的 phase 改为 M8/P3；P2d 收尾的两处说明——锁后读钟在多进程下的前提（P2d 限定复审次要 2，只改注释）`。
- [ ] **Step 3 回填**（spec §2.1 第 1–6 项）：数以 `A` 的原件重核——`A/fin-*-receipt.json`（13 张，`exit_code` 0、`inputs_unchanged`、HEAD `f56248b9`）、`A/fin-test-shard0/1/2.log` 以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读、`A/fin-build-e2e.log` 的 “608 passed”、`A/ci-fin/`、`A/ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个日志读）、`A/review-limited.md`、`A/progress.md` 末五行、归档的 `manifest.json`；与 spec §2.1 或 `PR` 的“起草的核对”不符，以原件为准、写台账。`D` 一行是行内改（`wc -l` 前后都 770）。
- [ ] **Step 4 `SR` 骨架**：九节（spec §2.1 第 8 项）。
- [ ] **Step 5 检查与提交 2**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords-2` 过；`t1-design-lines`（`wc -l docs/v0/M8-open-release/M8-design.md` 前后 770）；提交 `docs(M8/P3): P2d 的收尾回填（限定复审的次要 1–2 与观察 1、3、4，§9 第 3–7 条：限定复审、终检、最终分支 CI、合并、main CI 与归档，设计 §14 的 P2d 一行完成）；P3a 阶段记录的骨架`。

### T2 基线（只出台账）

**Files**：仓库的文件 0 个。Modify（台账）：`L/t12-margin.py`；Create（台账）：`L/t2-bench.md`、`L/t2-*`

**Interfaces：**
- Produces：T3–T9 的“前”（名单、矩阵格数与墙钟、周期任务、清理三项、两份名单、`t2-calls-json`）；T10 的写入基准之前；照 P2d 的样本算余量的脚本。

- [ ] **Step 1 基线**（逐个，一套容器）：`t2-go-list`（`sh -c 'cd server && go test -list . ./internal/bootstrap'`，顶层名的数进台账）；`t2-matrix`（`-v -run '^TestPermissionMatrix$'`，30 分钟的期限；格数 3794 以 `/usr/bin/grep -c -- "--- PASS: TestPermissionMatrix/"`，墙钟以 `L/t12-matrix-wall.py`）；`t2-periodic`（`-v -run '^TestAllPeriodicJobsRun$'`，8 行）；`t2-purge-guards`（P2a plan T2 Step 3 的命令）；`t2-httpserver`（`go test -count=1 -v ./internal/platform/httpserver/...` 的名单）、`t2-config`（`./internal/platform/config/... ./configs/...` 的名单）；`t2-calls-json`（spec §2.2 的命令）。
- [ ] **Step 2 写入基准之前**：`t2-bench-1`、`t2-bench-2`（`sh -c 'cd server && NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p3a/.superpowers/sdd/M8-P3a-api-call-log/t2-bench-<n> go test -p=1 -count=1 -timeout=20m -v -run "^TestThePatchBenchmark$" ./internal/bootstrap'`），(i)、(ii) 的 p50 / p95 / 最大进 `L/t2-bench.md`。
- [ ] **Step 3 余量脚本**：`L/t12-margin.py` 的 `BASE`、`JOB`、`SLOWEST_BASE`、`SLOWEST_JOB`、`LOCAL_FIN` 换成 spec §2.11 的 P2d 数（先以 `A/ci-*` 的 `summary.txt` 与 `A/fin-test-shard*.log` 逐个重核），`OTHER_PACKAGES` 第 0 路 20 秒，注释与用法改为 `t2-calls-json` 与 `t8`/`t9-calls-json`；`t2-margin-dry`（`python3 L/t12-margin.py L/t2-calls-json.log L/t2-calls-json.log`：增量 0，三路的数照 spec §2.11 的底）。
- [ ] **Step 4**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 608 passed。

### T3 先拆 `permission_matrix_test.go`（spec §2.3；纯搬移，一个提交）

**Files**（3 个）：
- Modify：`BS/permission_matrix_test.go`
- Create：`BS/permission_matrix_exempt_test.go`、`BS/permission_matrix_prepare_test.go`

**Interfaces：**
- Produces：`matrixExempt` 在 `permission_matrix_exempt_test.go`（T7 只动它）。

- [ ] **Step 1 搬**：照 spec §2.3（`:45-92` 与 `:231-383` 两段原样挪出，补 `package bootstrap` 与各自的 `import`，`gofmt`）；`wc -l` 三个文件都在 400 之内。
- [ ] **Step 2 核**：`t3-list`（同 `t2-go-list` 的命令）与 `t3-list-same`（`sh -c 'L=.superpowers/sdd/M8-P3a-api-call-log; test "$(/usr/bin/grep ^Test $L/t2-go-list.log | sort)" = "$(/usr/bin/grep ^Test $L/t3-list.log | sort)"'`：顶层名前后相同）；`t3-moved`（`python3 L/t3-moved.py`：以 `git show HEAD:server/internal/bootstrap/permission_matrix_test.go` 为前，`:28-43` 加 `:94-229` 加 `:385-452`、`:45-92`、`:231-383` 三段去掉空行，依次逐行等于三个新文件各自去掉 `package` 行、`import` 块与空行之后的行——按序的序列相等，不是多重集合（RV9 m2）；脚本先建在台账）；`t3-matrix`（同 `t2-matrix` 的命令，3794 格）；`t3-coverage`（`-run 'PermissionMatrixCovers|ThePermissionMatrix'`）；`t3-lint-go`。
- [ ] **Step 3**：提交 `refactor(M8/P3): permission_matrix_test.go（452 行）按职责拆成三份——豁免（matrixExempt）与准备（matrixData、prepareMatrix）各一个文件，纯搬移，go test -list、三段文本按序与 3794 格前后相同（M7-M8-08.3，P3a 要加豁免）`。

### T4 表、领域与存储（spec §2.4）

**Files**（17 个）：
- Create（12）：`MIG/sql/00059_audit_api_activity_logs.sql`、`MIG/audit_schema_test.go`；`AU/domain/call.go`、`call_test.go`；`AU/app/ports.go`；`AU/adapter/postgres/queries/calls.sql`、`gen/db.go`、`gen/models.go`、`gen/calls.sql.go`、`store.go`、`calls.go`、`calls_test.go`
- Modify（5）：`MIG/schema_test.go`、`trigram_schema_test.go`；`deploy/runtime-grants.sql`；`server/sqlc.yaml`；`BS/actions_test.go`（`actionlessModules` 加 `"audit"`，与 `MOD/audit/` 同一个提交，RV9 I1）

**Interfaces：**
- Produces：`domain.Call`、`domain.CredentialKind`、`domain.NewCall(domain.Facts) (domain.Call, bool)`、`app.CallCursor`；`app.CallStore`、`app.CallLog`、`app.Clock`；`postgresadapter.Store` 的 `InsertCalls`（幂等）、`ListCalls`（按 `tokenID` 是否为空选两条查询之一）、`ExpireLogs(ctx, before time.Time, batch int) (int, error)`（bootstrap 的 `logExpirer`）。

- [ ] **Step 1 RED**：迁移、领域与存储的格（spec §2.4 的“格”）；`t4-red-schema`、`t4-red-domain`、`t4-red-adapter`。记“改已有测试”：`MIG/schema_test.go`、`trigram_schema_test.go`、`BS/actions_test.go`（`actionlessModules`）。
- [ ] **Step 2 改**：迁移、授权、`sqlc.yaml`、查询、领域、端口、存储、`actionlessModules`；`make gen-go`（`t4-gen`）。
- [ ] **Step 3 GREEN**：`t4-migrations`（`go test -count=1 ./migrations/...`）；`t4-domain`、`t4-adapter`（`go test -count=1 ./internal/modules/audit/...`）；`t4-boot`（`-run 'Grants|SQLC|PurgeCatalog|Deletion|RunSQLOnly|EveryModuleDeclares' ./internal/bootstrap ./internal/archtest`）；`t4-archtest`（`go test -count=1 ./internal/archtest/...`，整个包）；`t4-adapter` 的 `-v` 日志里分批删一批 1000 行的时长进台账（README 用，RV9 m9 ②），`EXPLAIN` 一格里不筛的读实际取的索引也进台账（re-110 m1、o7：真的 `EXPLAIN` 实证按令牌筛的走部分索引、不筛的不是顺序扫描）；`t4-purge-guards`（同 `t2-purge-guards` 的命令，结果与 T2 相同：没有外键、没有 `deleted_at`）；`t4-scan`（`-run 'Schema|Migrat' ./migrations/... ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t4-mut-write-only`、`-kind`、`-route`、`-path-cap`、`-ua-bytes`、`-ua-utf8`、`-kind-check`、`-token-check`、`-method-check`、`-route-check`、`-path-check`、`-status-check`、`-duration-check`、`-ua-check`、`-request-id-check`、`-token-index`、`-grant`、`-actionless`、`-token-null`、`-ip-null`、`-insert-conflict`、`-list-actor`、`-list-token`、`-list-order`、`-list-cursor`、`-expire-bound`、`-expire-cte`、`-expire-skip`。
- [ ] **Step 5**：`t4-lint-go`；提交 `feat(M8/P3): 00059 建 api_activity_logs（执行者、凭据种类与 PAT 的 id、方法、路由、转义的路径、状态、耗时、IP、UA、请求 id、业务时钟的时刻；九个 CHECK，读自己的、按令牌筛的部分索引与分批删三个索引，没有外键与工作区）；授权；actionlessModules 加 audit；audit 模块的领域（只收写，执行者由用例判；UA 换坏字节后按字符截 512，路径截 2048 字节）与存储（unnest 加 ON CONFLICT 的幂等批量写、读自己的一页（不筛与按令牌筛两条）、MATERIALIZED 加 SKIP LOCKED 的分批删）`；之后 `t4-gen-check`（`make gen-check`）。

### T5 写入器与用例（spec §2.5；先不接线）

**Files**（8 个）：
- Create：`AU/app/writer.go`、`writer_test.go`、`record_call.go`、`record_call_test.go`、`list_calls.go`、`list_calls_test.go`、`fakes_test.go`
- Modify：`AU/app/ports.go`

**Interfaces：**
- Consumes：T4 的领域与端口。
- Produces：`app.NewWriter(store CallStore, logger *slog.Logger, runtimeNow func() time.Time) *Writer`，`(*Writer).Add(domain.Call)`、`Start(every time.Duration)`、`Stop(ctx context.Context)`；`app.NewRecordCall(w *Writer, clock Clock, newID func() uuid.UUID)`，`Execute(ctx, CallInput)`；`app.NewListCalls(log CallLog)`，`Execute(ctx, tokenID *uuid.UUID, limit *int, cursor *string) (CallPage, error)`。

- [ ] **Step 1 RED**：spec §2.5 的“格”（假的存储能卡住、能失败 n 次；两只假钟；写的循环以注入的通道或短间隔驱动，断言以有界的轮询，不睡；含守恒一格）；`t5-red`。
- [ ] **Step 2 改**：照 spec §2.5 与 R5。
- [ ] **Step 3 GREEN**：`t5-app`（`go test -count=1 -race ./internal/modules/audit/app/...`）；`t5-repeat`（同一命令 `-count=20`，全过）；`t5-scan`（`./internal/modules/audit/...`）；`t5-archtest`（`go test -count=1 ./internal/archtest/...`）。
- [ ] **Step 4 变异**：`t5-mut-cap`、`-kick`、`-chunk`、`-retry-none`、`-retry-forever`、`-drop-uncounted`、`-warn-every`、`-warn-clock`、`-warn-idle`、`-stop-noflush`、`-stop-unbounded`、`-stop-uncounted`、`-add-after-stop`、`-after-stop-uncounted`、`-stop-flag-late`、`-stop-warn`、`-record-clock`、`-record-public`、`-list-next`。
- [ ] **Step 5**：`t5-lint-go`；提交 `feat(M8/P3): 调用日志的写入器——至多 1 万条的缓冲（按需增长），每秒或满 500 条一次、每批至多 500 条的批量写，失败即刻再试一次再丢，两种丢弃计数、WARN 至多每分钟一条与停时一条，停时写完缓冲、受时限（到期取消在途的写，没写出的计入写失败），批量写再试幂等；记录的用例（有没有执行者只在这里判，业务时钟的时刻）与读自己的一页的用例`。

### T6 平台的挂点（spec §2.6；`Calls` 还没人给）

**Files**（4 个）：
- Create：`HS/calls.go`、`HS/calls_test.go`
- Modify：`HS/api.go`（`APIConfig.Calls`、`API.calls`、`inOrder`、`Middlewares` 的注释）、`HS/middleware.go`（状态的规则抽成一个函数，`withAccessLog` 改用它）

**Interfaces：**
- Produces：`httpserver.Call`、`httpserver.CallRecorder`、`httpserver.APIConfig.Calls`（T7 的记录器实现它，T8 接上）。

- [ ] **Step 1 RED**：spec §2.6 的“格”（顺序的几格用 `mount`；要自己的处理器、请求 id 或 `withRecover` 的几格经 `API.Middlewares` 挂在 `NewRouter` 上、外包 `middleware(router, logger)`，RV9 m11 ②）；`t6-red`。
- [ ] **Step 2 改**：照 spec §2.6、R1–R3、R10。
- [ ] **Step 3 GREEN**：`t6-httpserver`（`go test -count=1 -race ./internal/platform/httpserver/...`，名单比 `t2-httpserver` 只多新格）；`t6-archtest`（`./internal/archtest/...`）；`t6-scan`（`-run 'Contract|Bodies|Parameters|401|Authentication|RateLimit|AccessLog' ./internal/bootstrap`：`Calls` 为空，行为不变）。
- [ ] **Step 4 变异**：`t6-mut-before-auth`、`-before-ratelimit`、`-after-bodyshape`、`-query`、`-panic`、`-duration`、`-unwrap`、`-nil-wraps`。
- [ ] **Step 5**：`t6-lint-go`；提交 `feat(M8/P3): httpserver 的调用日志挂点——只交平台自己知道的各项（方法、路由模式、不含查询串的路径、状态、耗时、IP、UA、请求 id，没有体与头），挂在 rateLimit 与 bodyshape 之间（M2 交接 §1），在认证与平台限流处结束的 401、429 看不到，bodyshape 的 400 与处理器之内答的各种状态都交；状态与访问日志同一条规则，包装经 Unwrap 不挡 ResponseController；APIConfig.Calls 为空即不挂`。

### T7 契约、模块、配置与路由（spec §2.7）

**Files**（27 个）：
- 契约与生成（7）：Create `api/modules/audit.yaml`、`AU/adapter/http/gen/oapi-codegen.yaml`、`gen/server.gen.go`、`gen/bodyshape.gen.go`；Modify `api/openapi.yaml`、`api/dist/openapi.yaml`、`web/packages/api-client/src/schema.gen.ts`
- 模块（4）：Create `AU/adapter/http/handler.go`、`recorder.go`、`handler_test.go`、`AU/module.go`
- 配置（9）：Create `PF/config/audit.go`、`audit_test.go`；Modify `PF/config/config.go`、`validate.go`、`config_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）、`server/configs/config.yaml`、`server/configs/embed_test.go`
- bootstrap（7）：Modify `BS/app.go`（`wiring`）、`app_ports.go`、`app_modules.go`、`app_serve.go`（`route` 注册）、`app_test.go`（`testConfig`）、`permission_matrix_exempt_test.go`、`permission_matrix_test.go`（头注释的两处方位词，RV9 o12 ①；`actions_test.go` 已在 T4）

**Interfaces：**
- Consumes：T5 的用例、T6 的 `CallRecorder`。
- Produces：`audit.Provide(pool) audit.Provided{Logs}`、`audit.New(audit.Deps) *audit.Module`、`(*Module).Calls() httpserver.CallRecorder`、`Register`、`Start`、`Stop`、`audit.FlushInterval`；`config.AuditConfig{Retention}`、`config.Config.Audit`。

- [ ] **Step 1 RED**：配置的格（`t7-red-config`）；契约写好、`make gen` 之后、写 `AU/adapter/http/handler_test.go` 之前，`t7-red-boot`（`-run 'APIRoutesAreTheContracts|ThePermissionMatrixCovers' ./internal/bootstrap`：路由没接、豁免没加时红）与 `t7-red-apitest`（`-run 'EveryModuleRunsItsHTTPTests' ./internal/platform/httpserver/apitest`：audit 的 `TestMain` 还没写时红，re-110 o4）；之后处理器与记录器的格（`t7-red-http`，`handler_test.go` 里带 `TestMain`）。记“改已有测试”：spec §2.11 总表里 T7 的各行。
- [ ] **Step 2 改**：照 spec §2.7；`make gen`（`t7-gen`）。
- [ ] **Step 3 GREEN**：`t7-config`（`./internal/platform/config/... ./configs/...`，名单比 `t2-config` 只多新格）；`t7-http`（`./internal/modules/audit/...`：含 `apitest.Main(m, "audit")`，契约列的每个码都有一格经 `CheckResponse` 答出）；`t7-apitest`（`go test -count=1 ./internal/platform/httpserver/apitest/...`）；`t7-archtest`（`./internal/archtest/...`）；`t7-boot`（同 RED 的命令）；`t7-contract`（`-run 'Contract|Operations|Bodies|Parameters|EveryProblem|Public' ./internal/bootstrap`）；`t7-scan`（`-run 'Config|Profile|Matrix.*Cover|Action' ./internal/bootstrap`）；`t7-load-lines`（`wc -l server/internal/platform/config/load_test.go` 仍 461）。
- [ ] **Step 4 变异**：`t7-mut-retention-min`、`-filter-dropped`、`-register`、`-exempt`。
- [ ] **Step 5**：`t7-lint-go`；提交 `feat(M8/P3): GET /me/api-calls（listApiCalls：读自己的、游标分页、可按 api_token_id 筛）与 audit 模块（读的处理器、实现 CallRecorder 的记录器、Provide 与 New）；新键 audit.retention（默认 720h）；bootstrap 接上模块与路由，矩阵照 identity 豁免 audit（动作表的一条已在 T4）；audit 的 HTTP 测试经 apitest.Main`；之后 `t7-gen-check`（`make gen-check`）与 `t7-lint-web`（`make lint-web`）。

### T8 接线、停机与保留（spec §2.8）

**Files**（12 个）：
- Modify（10）：`BS/app.go`（`callLog`、`callFlushEvery`、`callLogStopTimeout`、`run`）、`app_serve.go`（`Calls:`、保留的名单）、`expire_logs.go`（分份）、`table_rows_test.go`（改名与新格）、`deactivation_locks_test.go`、`deactivation_test.go`、`ending_test.go`、`invitations_test.go`、`reactivation_races_test.go`、`reactivation_test.go`
- Create（2）：`BS/call_log_run_test.go`、`BS/expire_logs_share_test.go`

**Interfaces：**
- Consumes：T7 的模块与 `Calls()`。

- [ ] **Step 1 读者**：`git grep -n "riversOwn"`、`git grep -n "newExpireLogs\|expiringLogs"`、`git grep -n "jobs.Stop\|jobs.Start"` 写台账（前后各一次）。
- [ ] **Step 2 RED**：spec §2.8 的三个新文件的格；`t8-red`（`-run 'RunWritesTheCallLog|ExpireLogsGiveEach|ExpireLogsKeepTheAudit|BackgroundTables' ./internal/bootstrap`）。记“改已有测试”：`table_rows_test.go` 与七个读者（改名，spec §2.11）。
- [ ] **Step 3 改**：照 spec §2.8、R6、R8、R11。
- [ ] **Step 4 GREEN**：`t8-boot`（`-run 'RunWritesTheCallLog|ExpireLogsGiveEach|ExpireLogsKeepTheAudit|ExpireLogsDeleteInBatches|BackgroundTables' ./internal/bootstrap`：RED 的命令加既有的预算一格，`t8-mut-share-extra-read` 以它跑，re-110 m2）；`t8-scan`（spec §2.8 的扫查）；`t8-matrix`（同 `t2-matrix`，格数 3794，墙钟与 `t2-matrix` 并列）；`t8-periodic`（8 行）；`t8-calls-json`（同 `t2-calls-json` 的命令）与 `t8-margin`（`python3 L/t12-margin.py L/t2-calls-json.log L/t8-calls-json.log`）。
- [ ] **Step 5 变异**：`t8-mut-calls-wiring`、`-stop-missing`、`-stop-after-close`、`-stop-first`、`-expire-list`、`-retention-key`、`-share-none`、`-share-fixed`、`-share-hard`、`-share-extra-read`、`-skip-loose`。
- [ ] **Step 6**：`t8-lint-go`；提交 `feat(M8/P3): 调用日志接上——APIConfig 给 audit 的记录器，run 在 HTTP 排空之后先停写入器（写完缓冲，至多 5 秒）、再停 River，close 最后关连接池；cleanup.expire_logs 加 audit（audit.retention），预算在模块间分份（软的，不为算份另读钟）、用不完往后流；比较整库的测试略过 River 的表与恰好 api_activity_logs`。

### 本机三路（主控，T8 之后、T9 之前）

- [ ] 全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读），与 `cp0-test-shard*` 并列（它包含每个应用停时多的一次写与矩阵的写格）；`mid-margin`（以 `cp0` 与 `mid` 的三路之差当增量，手算一次 spec §2.11 的两种算法），过八成即报告。红了先查根因，派修复，不重跑了事。

### T9 K10 的组合测试与 e2e（spec §2.9）

**Files**（5 个）：
- Create：`BS/call_log_test.go`、`call_log_secrets_test.go`、`call_log_contract_test.go`、`call_log_list_test.go`；`e2e/stories/audit/k10-api-calls.spec.ts`

**Interfaces：**
- Consumes：T8 之后的整条路；`apitest` 的 `Operations()`、`BodyCases()`、`Target()`、`Pattern()`、`CheckResponse`；`registerAccount`、`newRequest`、`send` 等既有帮手。

- [ ] **Step 1 写**：照 spec §2.9（各世界自己设限流的桶；`127.0.0.1`；负例都以标记的一行为界、按各个请求自己的请求 id 断言没有那一行，不按状态、不睡，RV9 I3）；`t9-boot`（`-v -run 'APICallsOfSessions|TheCallLogSkips|NoSecretReaches|NoWritePathParameter|EveryAuthenticatedWrite|ListApiCalls' ./internal/bootstrap`）；`t9-repeat`（同一命令 `-count=5`，全过；墙钟进台账）；`t9-e2e`（`sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test stories/audit --project=chromium'`）与 `t9-default-list`（609）。
- [ ] **Step 2 变异**：`t9-mut-start-missing`、`-kind`、`-ua-bytes`、`-after-bodyshape`、`-before-ratelimit`、`-public`、`-query`、`-ua-auth`、`-skip-delete`、`-skip-4xx`、`-skip-429`、`-path-param`、`-list-actor`。
- [ ] **Step 3 落路与余量**：`t9-go-list`（顶层名 = `t2-go-list` + 10）；`t9-calls-json`；`L/t9-buckets.md`（十个新名字的桶与路，对 spec §2.11）；`t9-margin`（`python3 L/t12-margin.py L/t2-calls-json.log L/t9-calls-json.log`）：任一路过八成即停下报告主控。
- [ ] **Step 4**：`t9-lint-go`、`t9-lint-web`（`make lint-web`，e2e 的类型与 lint）；提交 `test(M8/P3): K10 的组合测试——会话与 PAT 各成行、字段照实（路径不含查询串、UA 按字符截），看不到的请求（认证与平台限流处的 401、429，路径参数、未知路径、原始传输、公开写）按请求 id 不记，处理器一级的 429 照记，密码、令牌、邀请与 Webhook 的密钥都不入库，写的路径参数名没有秘密，契约里每个需要令牌的写恰一行，GET /me/api-calls 只读自己的；e2e 的 K10（API）一条`。

### 分支 CI 1（主控，T9 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p3a <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t9-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；e2e 的 609。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T10 增长估计、写入基准之后、文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（6 个）：
- Modify：`README.md`（“部署”加调用日志一条；`:205` 的“停机”一条加写完调用日志至多 5 秒、36 → 41 秒、宽限期要比 41 秒长，RV9 I2；“前两步到期时……”改为 HTTP 与后台任务两步、调用日志一步到期只记 WARN，末句加缓冲里没写完的调用日志丢失，re-110 m5）；`docs/v0/plane-diff.md`（二·按表加一行，四·行为 `:340`）；`D`（`:213`；`:313` 的 `stop_grace_period` 40 → 45 秒、最坏 36 → 41 秒；`:521`）；`H2`（§1 的处理结果；`:35` 的 36 → 41 秒、加调用日志 5 与出处“M8/P3a”）；`H7`（-08.3 的处理结果）；`SR` §1–§8

- [ ] **Step 1 增长估计**：照 spec §2.10 与 R9：`t10-growth`（`python3 L/mutate.py t10-growth e2e/fixtures/test.ts '<nerve 夹具收尾的那一句>' '<同一句加探针的读表与写 JSON>' -- sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev NERVE_CALL_LOG_PROBE=<L/t10-growth> pnpm exec playwright test issue/detail-interactions.spec.ts issue/list-interactions.spec.ts collaboration/h17-recent-visits-page.spec.ts --project=chromium --workers=1'`，`restored=yes`）；`L/t10-growth.md`：按 UA 的类分开浏览器与夹具经接口的准备（只有浏览器的算页面发的写，RV9 m9 ①），每个动作几行、网页自己的写的份额、每行字节（实测，含三个索引）、人的一小时的假设、每人每天、30 天的三档、每个凭据一天的上界；负责人 2026-12-08 已定照记，份额只写实，不是问不问的条件。`git status --porcelain` 不含 `probe`、`e2e/fixtures/test.ts` 不在其内。
- [ ] **Step 2 写入基准之后**：照 spec §2.10 建临时 detached worktree（`git worktree add --detach <草稿区>/p3a-bench-base 26db5650ca12e11b4f079a63c567d79f7240b7b8`，用完 `git worktree remove`），交替跑 `t10-bench-base-1`、`t10-bench-branch-1`、`t10-bench-base-2`、`t10-bench-branch-2`；照线判。
- [ ] **Step 3 文档**：README 两条、plane-diff、`D` 三行（行内，`wc -l` 仍 770）、`H2` 两处、`H7`、`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据，§6 新测试的落路与余量，§7 照 spec §5）；`t10-doc-links`、`t10-keywords`；提交 `docs(M8/P3): P3a 的阶段记录、差异清单与 README 的调用日志一条（存什么、30 天、量与上界、清理的能力）与停机一条（最坏 41 秒）；设计的 compose 宽限期 45 秒；M2-1 与 M7-M8-08.3 的处理结果；写入基准与增长估计的数`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`bash L/cp1-quick.sh cp1`（五张收据）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，与分支 CI 1 比；以实测重算 spec §2.11 的余量，任一路过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”，另请它对着 `net/http` 与 oapi-codegen 生成的包装重核 R2 的“看不到的请求”（包装里绑定参数与应用中间件的先后）与 R3 的包装（`Unwrap`、`responseStarted`），以及 R5 的停（置停止与取走最后一批在同一段锁里，只有竞态能破），测不全的靠审查；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T10 Step 5）；`git merge --no-ff codex/m8-p3a`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P3a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P3a 一行与 `SR` §9 合并之后的几项由下一段（P3b）的 T1 回填。

**超限时的拆法**：现在 10 个 Task（T1 8、T2 0、T3 3、T4 17、T5 8、T6 4、T7 27、T8 12、T9 5、T10 6，都在 50 个的停线之内；T7 最近）。T7 若一次做不完，拆成 T7a（契约、生成物、模块与路由、矩阵的豁免）与 T7b（配置 `audit.retention`），Task 数到 11；T9 若一次做不完，拆成 T9a（四个组合测试）与 T9b（e2e），Task 数到 12；T4 若过大，拆成 T4a（迁移、授权与领域）与 T4b（存储），到 13。别的 Task 过 50 个文件或要拆，停下报告主控；拆到 16 以上照 spec §7 的“P3a-1（T1–T6）、P3a-2（T7–T10）”由主控定。
