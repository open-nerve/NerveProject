# M8 / P3a：接口调用日志

> 状态：起草（2026-12-08），待预检。基线 main `26db5650`（P2d 的合并，`26db5650ca12e11b4f079a63c567d79f7240b7b8`，父 `40e67537`、`f56248b9`），main CI 47932396784 attempt 1 全绿（server (1) 的 bootstrap 771.597 秒 = 20 分钟的 64.3%，本段估余量的最慢样本）。设计见 [M8 设计](../M8-design.md) §1、§2 的 K10（`:41`）、§3.8（`:185-194`）、§3.10 的 `GET /me/api-calls` 一行（`:213`）、§4.1（`:223`）、§4.2 的 `api_activity_logs` 一行（`:232`）、§4.3（`:240`）、§5（`:253`）、§6.3（`:279`）、§6.4（`:286`）、§8.3（`:321`）、§8.8（`:360`）、§9（`:362-378`）、§10 的“调用日志漏遮敏感值”（`:391`）、§12 的 P3a 一行（`:454`）、§14（`:521`、`:550`）、附录 A 的 M2-1（`:648`）与 M7-M8-08.3*（`:743`）；交来的是 [M2 收尾交接](../handoffs/M2-closeout.md) §1、[M7 收尾交接](../handoffs/M7-closeout.md#M7-M8-08) 的 -08.3 与 [P2d 阶段记录](../reviews/P2d-webhook-scheduling-review.md) §9、P2d 的限定复审与主控的 Ruling（`A/progress.md` 末尾“限定复审”一行）。起草时设计的内联修订：`D:190` 的停机一句（指向 `run` 的次序，R6）、`D:279` 的端口一条（一个写入端口，执行者由模块自己读，R1）、`D:454` 加本 spec 与 plan 的链接、`D:521` 的进度行；`D` 仍 769 行。

缩写：`D` = M8 设计；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`AU` = `MOD/audit`（本段新建）；`WH` = `MOD/webhook`；`PF` = `server/internal/platform`；`HS` = `PF/httpserver`；`MIG` = `server/migrations`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P3a-api-call-log/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P3a-api-call-log-review.md`（T1 建）；`SRd` = P2d 阶段记录；`A` = P2d 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2d-integration-20261208/payload/worktree/.superpowers/sdd/M8-P2d-webhook-scheduling/`；`H2` = `docs/v0/M8-open-release/handoffs/M2-closeout.md`；`H7` = `…/handoffs/M7-closeout.md`。“写”= POST、PUT、PATCH、DELETE；“执行者”= 认证放进请求上下文的 `shared.Actor`。

## 1. 目标与边界

P3a 是 M8 的第七个实现段、P3 的第一段（`D:454`）。它把 K10（`D:41`）的服务端做全：会话与 PAT 的每个通过认证的写请求一行，不存体、不存任何头，个人读自己的，30 天后清除；看不到的请求照 `D:191` 逐类有负例。页面在 P4。

| 设计的条目（`D:454`） | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P2d 交来，必做）P2d 的收尾回填 | 限定复审的次要 1、2，观察 1、3、4；`SRd` §9 第 3–7 条；`D` §14 的 P2d 一行；P2d spec 与 plan 的抬头；关键词的 phase 改为 `M8/P3` | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords`、`go build`、`lint-go` |
| 基线 | 名单、矩阵格数与墙钟、周期任务、清理三项、写入基准之前两次；余量脚本换 P2d 的样本 | §2.2 / T2 | 台账；检查点 0 |
| 先拆 `permission_matrix_test.go` | 452 行纯搬移成三个文件，名字与覆盖不变 | §2.3 / T3 | `go test -list` 与格数前后相同 |
| 表与存储 | `00059` 建 `api_activity_logs`；授权；领域的规整；sqlc 的批量写、读自己的一页、分批删 | §2.4 / T4 | 迁移、领域、存储的格，变异 |
| 写入器 | 有界缓冲、每秒或满 500 条、重试一次再丢、丢弃计数与限频的 WARN、停；记录与读的用例 | §2.5 / T5 | 用例单测（假的存储与钟），变异 |
| 中间件与顺序测试 | `HS` 只放挂点与端口 `CallRecorder`，挂在 rateLimit 与 bodyshape 之间 | §2.6 / T6 | 行为一级的顺序测试，每个位置一个变异 |
| `GET /me/api-calls` 与配置 | 契约 `api/modules/audit.yaml`、生成物、`AU` 的 HTTP 适配器与模块、`audit.retention`、路由的接线、矩阵的豁免 | §2.7 / T7 | 契约测试、矩阵覆盖、配置的格 |
| 停机与保留 | 写入器的起停接进 `run`；挂点接进 `APIConfig`；`cleanup.expire_logs` 加 audit、预算分份；后台写的表 | §2.8 / T8 | 停机次序的组合测试、保留与分份的格，接线一级的变异 |
| K10 的组合测试与 e2e | 会话与 PAT、看不到的请求、敏感值不入库、整个契约的写各一行、只读自己的；一条 K10（API）故事 | §2.9 / T9 | 变异；默认 e2e 608 → 609 |
| 增长估计、写入基准之后、文档 | e2e 的典型会话数行数、README 的部署一条、差异清单、两份交接的处理结果、`SR` | §2.10 / T10 | `SR` §4；检查点 1 |

交接行：2 行——M2-1（`H2` §1：中间件在限流之后，`API.Middlewares` 的顺序测试核对，被限流、认证失败的不进日志）与 M7-M8-08.3*（`H7` -08.3：拆 `permission_matrix_test.go`，另两份进 v0 之后，`D:743`）。

**P3a 之后 main 的样子**：每个经 `API.Middlewares` 的请求在 rateLimit 之后经过挂点；处理器答完（或 panic）之后，挂点把方法、路由模式、转义后的路径、状态、耗时、客户端 IP、UA 与请求 id 交给 `AU` 的记录器；记录器只收有执行者的写，补上执行者、凭据种类与 PAT 的 id、业务时钟的时刻与新 id，放进进程内的缓冲（至多 1 万条）。写入器每秒（或攒满 500 条即刻）把缓冲一次取走、每 500 条一条 `unnest` 的 INSERT 写进 `api_activity_logs`，失败重试一次再丢；两种丢弃合起来至多每分钟一条 WARN。停机时 HTTP 排空之后先停写入器（写完缓冲），再停 River，`close` 最后关连接池。`cleanup.expire_logs` 先删 `webhook_logs`、再删 `api_activity_logs` 早于各自保留期的行，两者分预算。`GET /api/v0/me/api-calls` 按 `(created_at DESC, id DESC)` 一页页答调用者自己的行，可按 `api_token_id` 筛。迁移 59 个；`TestAllPeriodicJobsRun` 仍 8 行；矩阵格数不变（`audit` 整个模块豁免）；清理目录仍 38 张；默认 e2e 609 条。

**P3a 不做**：页面与 store（P4）；工作区管理员看的视图、处理器给公开写补执行者（`D:192-193`，`D:437` 的清单）；P3b 的契约 lint、`openapi.json` 与文档页；CI 的预算、期限与作业结构（§7）。

## 2. 交付合同

### 2.1 P2d 的收尾回填、phase 与本段阶段记录的骨架（T1，可派实现代理）

原件：`A/review-limited.md`（可合并，0/0/2/4）、`A/progress.md` 末尾的“限定复审”“终检全合”“最终分支 CI”“合并”“main CI”五行、`A/fin-*-receipt.json` 与 `fin-test-shard0/1/2.log`、`A/fin-build-e2e.log`、`A/ci-fin/`、`A/ci-main/`、归档的 `manifest.json`。数都以原件重核，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；与本节或 `PR` 的“起草的核对”不符，以原件为准、写台账。

1. **次要 1**：`SRd:207` 的“分支 CI 1 跑了的六个作业”改为五个（跳过的 e2e 没有日志与映像），行数不变。
2. **次要 2**（锁后读钟在多进程下的前提）：写者的 `Due` 与收尾读的钟出自同一只不倒退的钟（单进程的运行时钟）；多进程时收尾的进程的钟慢 δ，则 δ 之内的那一行退回修复轮之前的行为——链照样收尾、那一行等补链（默认至多 10 秒），不丢不重。写进 `SRd:251`（§7 第 5 条，v0 之后）与 P2d spec `:238`（§5 的 v0 之后）各一句；`WH/adapter/postgres/chains.go:233-235` 与 `WH/app/chain_ports.go:46-48` 的说明各加这个条件（只改注释）。
3. **观察 1**：P2d spec `:75` 的“时刻都由调用方给（R13）”与 `:84` 的 `EndIfIdle(ctx, webhookID, chainID, now)` 改实：`EndIfIdle` 拿到的是运行时钟本身（`now func() time.Time`），在取到行锁之后才读（修复轮 `b7493907`）。
4. **观察 3**：`SRd` §9 的修复轮一条加半句：修复轮的收据 HEAD 是 `eef5f05e`，改动未提交时跑、`inputs` 与之后提交的 blob 相同。**观察 4**：`SRd` §8 的修复轮一条写明台账的“偏离 1–3”即 `SRd` 的 ①–⑤ 中的哪几条（对应关系照 `A/progress.md` 修复轮的几行）。
5. **`SRd` §9 第 3–7 条与状态行**（起草时读的值，T1 重核）：第 3 条限定复审（`fable`，只读，范围 `eef5f05e..f56248b9`；可合并，0/0/2/4；主控的 Ruling：本分支不再提交，次要 1–2 与观察 1、3、4 交 P3a 的 T1）；第 4 条终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `f56248b9` 全合（13 张收据 exit 0、`inputs_unchanged`；bootstrap 277.037 / 452.052 / 525.207 秒；`fin-build-e2e` 608 passed，4.7 分钟）与最终分支 CI 47925704004 @ `f56248b9` attempt 1 全绿（server 作业 758 / 828 / 615 秒，bootstrap 326.718 / 765.989 / 554.122；web 461 / 424；e2e 1192 / 896，装浏览器 26 / 44 秒，分支 CI 2 的慢是镜像）；第 5 条合并 `26db5650`（`--no-ff`，父 `40e67537`、`f56248b9`，推送后 `ls-remote` 核过）；第 6 条 main CI 47932396784 @ `26db5650` attempt 1 全绿（server 933 / 839 / 600 秒，bootstrap 382.097 / 771.597 / 539.650，第 1 路 64.3%；web 682 / 430；e2e 879 / 1205）；第 7 条归档 `.superpowers/sdd/M8-P2d-integration-20261208`（`archive.py verify`：4445 个文件，成员 5320，manifest 的 `head` 是 `f56248b9`）。§5 的作业表“最终分支 CI”“main”两行照 `A/ci-fin/`、`A/ci-main/` 的 `summary.txt` 与 `jobs.json`；状态行写已完成。
6. **完成的标记**：`D:520`（§14 的 P2d 一行）改“已完成”（合并 `26db5650`、main CI 47932396784、10 个 Task，链 `SRd`）；P2d spec 的状态行与 §4 的 A1–A11 勾上并各带出处，P2d plan 抬头写已完成（步骤不勾）。都是行内改，`D` 仍 769 行。
7. **phase**：`tools/keywords.json:2` 由 `M8/P2` 改为 `M8/P3`（`D:444`：P3a、P3b 共用；没有 `until` 到期，起草时核过：`M8/closeout` 一条、`M9` 两条）。
8. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 表与存储、4.2 写入器、4.3 挂点与顺序、4.4 接口与配置、4.5 停机与保留、4.6 K10 的组合测试与 e2e、4.7 写入基准与增长估计、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P3b–P8 与收尾、§8 文档、§9 审查与集成。
- 台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P3a-api-call-log/bin`）、`t1-default-list`（608）、`t1-pd-verify`（`archive.py verify` 4445）。

### 2.2 基线（T2，只出台账；检查点 0 在其后）

- **名单与格数**（逐个，一套容器）：`t2-go-list`（bootstrap 顶层名，起草时数的是 856，T2 照实）；`t2-matrix`（`TestPermissionMatrix` 的格数 3794 与墙钟，`L/t12-matrix-wall.py`）；`t2-periodic`（`TestAllPeriodicJobsRun` 8 行）；`t2-purge-guards`（P2a 的命令，清理目录 38 张）；`t2-httpserver`、`t2-config`（`go test -count=1 -v` 的名单）；`t2-calls-json`（`go test -p=1 -count=1 -json -run "CallLog|APICalls|ApiCalls|AuthenticatedWrite|ExpireLogs|RunStopsTheJobsAfterHTTP|RowChecks|BackgroundTables|BodiesThatBreak" ./internal/bootstrap`，T8、T9 以它算各路的增量）。
- **写入基准之前**：`t2-bench-1`、`t2-bench-2`（`TestThePatchBenchmark`，`NERVE_MEASURE_SCALE=1`），(i) 安静、(ii) 连续两组的 p50 / p95 / 最大进 `L/t2-bench.md`。挂点之后每个 PATCH 多一次进缓冲，写入器每秒（或每 500 条）一次批量写，量的就是这两项的代价（`D:360`）。
- **余量脚本**：`L/t12-margin.py` 的样本换成 P2d 的四次 CI（§2.11 的数）与 P2d 终检的本机秒数，`OTHER_PACKAGES` 的第 0 路取 20 秒；注释照 P3a 改。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 608 passed。

### 2.3 先拆 `permission_matrix_test.go`（`D:557`、`H7` -08.3；T3，纯搬移，一个提交）

- 452 行按职责拆成三个文件，标识符、注释与次序都不改，只各自补 `package` 与 `import`（goimports）：
  - 留在 `BS/permission_matrix_test.go`：头注释（`:28-43`）、`caller`、列与格的类型、`matrixRows`、`matrixApps`、`TestPermissionMatrix`（约 250 行）。
  - 新 `BS/permission_matrix_exempt_test.go`：`matrixExempt`、`matrixExemptions`、`notTarget`（`:45-92`，约 55 行）——之后加豁免只动它。
  - 新 `BS/permission_matrix_prepare_test.go`：`matrixData` 与它的方法、`prepareMatrix`（`:231-383`，约 160 行）。
- 核：`t3-list`（`go test -list . ./internal/bootstrap` 的顶层名排序之后与 `t2-go-list` 逐行相同，起草时 856 个）；`t3-moved`（`L/t3-moved.py`：三个文件去掉 `package`、`import` 块与空行之后的行，作为多重集合等于拆前的文件同样处理之后的行）；`t3-matrix`（格数 3794；墙钟记台账，不判）；`t3-coverage`（`-run 'PermissionMatrixCovers|ThePermissionMatrix'` 过）；`lint-go`。拆后三个文件都在 400 行之内。
- 不动 `permission_matrix_seeded_test.go`（430）与 `project_write_locks_test.go`（426）：`D:743` 定为进 v0 之后，本段不往里加行。

### 2.4 表、领域与存储（`D:188-189`、`:232`；T4）

- **迁移 `MIG/sql/00059_audit_api_activity_logs.sql`**（照 `00056_webhook_webhook_logs.sql` 的头注释与命名；Up 建、Down 删）：
  - 列：`id uuid PRIMARY KEY`；`actor_id uuid NOT NULL`；`credential_kind text NOT NULL`；`api_token_id uuid`；`method text NOT NULL`；`route text NOT NULL`；`path text NOT NULL`；`status integer NOT NULL`；`duration_ms integer NOT NULL`；`ip inet`；`user_agent text NOT NULL`；`request_id text NOT NULL`；`created_at timestamptz NOT NULL`（业务时钟，由写入的一方给，不设默认）。
  - CHECK（各具名 `api_activity_logs_<列>_check`）：`credential_kind IN ('session', 'pat')`；`(credential_kind = 'pat') = (api_token_id IS NOT NULL)`；`method IN ('POST', 'PUT', 'PATCH', 'DELETE')`；`route <> ''`；`octet_length(path) BETWEEN 1 AND 2048`；`status BETWEEN 100 AND 999`；`duration_ms >= 0`；`char_length(user_agent) <= 512`；`char_length(request_id) <= 128`。
  - 索引：`api_activity_logs_actor_id_created_at_idx ON (actor_id, created_at DESC, id DESC)`（读自己的一页）与 `api_activity_logs_created_at_idx ON (created_at)`（分批删）。
  - 没有外键、没有工作区列、没有 `deleted_at`（R7）。
- **授权**：`deploy/runtime-grants.sql` 加 `GRANT SELECT, INSERT, UPDATE, DELETE ON api_activity_logs TO nerve_runtime;`（`TestTheGrantsFileCoversEveryRelationAndFunction` 要求每张表四项；运行时只用 INSERT、SELECT、DELETE，记在 R7）。
- **sqlc**：`server/sqlc.yaml` 加 audit 一段（照 webhook 那段的 overrides），`TestSQLCSchemaScope` 要求它列出 `00059`。
- **领域 `AU/domain/call.go`**：`Call`（表的一行）、`CredentialKind`（`session`、`pat`）、`NewCall(Facts) (Call, bool)` 与规整（R4）：只收写且有执行者的（不是即答 false）；`route` 取路由模式去掉方法的部分；`path` 截到 2048 字节；UA 先 `strings.ToValidUTF8(…, "\uFFFD")`、去掉 NUL，再截到 512 个字符（rune），截在字符的边界上；请求 id 截到 128 字节（平台给的本来是至多 128 字节的安全记号，`HS/middleware.go:16`）；`duration_ms` 取毫秒、不小于 0；IP 的零值为“没有”。`CallCursor{CreatedAt, ID}` 照 `WH/app/list_deliveries.go` 的 `LogCursor` 编成 `[created_at, id]`。
- **端口 `AU/app/ports.go`**：`CallStore`（`InsertCalls(ctx, []domain.Call) error`）、`CallLog`（`ListCalls(ctx, actorID uuid.UUID, tokenID *uuid.UUID, after *CallCursor, limit int) ([]domain.Call, error)`）、`Clock`；由 `postgresadapter.Store` 实现（编译期断言）。
- **存储 `AU/adapter/postgres/queries/calls.sql`**（经 sqlc）：
  - `InsertCalls :exec`：一条 `INSERT … SELECT … FROM ROWS FROM (unnest(…), …)`，照 `WH/adapter/postgres/queries/chains.sql:1-14` 的 `InsertDeliveries`；`api_token_id` 以 `nullif(…, 零 uuid)`、`ip` 以 `text[]` 传、`nullif(…, '')::inet`（数组里不放 NULL）。
  - `ListCalls :many`：`WHERE actor_id = $actor AND (sqlc.narg(token)::uuid IS NULL OR api_token_id = sqlc.narg(token)) AND (游标为空 OR (created_at, id) < (…))`，`ORDER BY created_at DESC, id DESC LIMIT $n`，照 `WH/adapter/postgres/queries/logs.sql:9-21` 的 `ListLogs`（两个参数都显式转型）。
  - `ExpireLogs :execrows`：至多 `batch` 行早于界的，最旧的先，`MATERIALIZED` 的 CTE 加 `FOR UPDATE SKIP LOCKED`，照 `logs.sql:23-36`（M7-M8-05）。
- **格**：`MIG/audit_schema_test.go`（新）：每个 CHECK 的反例（`credential_kind = 'x'`；`pat` 而没有 token、`session` 而有 token；`GET`；空 `route`；2049 字节的 `path`；`status` 99 与 1000；`duration_ms` −1；513 个字符的 UA、512 个汉字的 UA 能写；129 字节的请求 id）、两个索引的定义、表上没有外键；`MIG/schema_test.go` 的表名单加它、`trigram_schema_test.go` 58 → 59 与表名单。领域 `AU/domain/call_test.go`：写四种收、读与 HEAD 不收、没有执行者不收；会话与 PAT 的种类；路由去方法；路径 2048 / 2049 字节；UA 512 个汉字原样、513 个截成 512、坏 UTF-8 换成 U+FFFD 之后再截、NUL 去掉；请求 id 129 截；耗时负数为 0。存储 `AU/adapter/postgres/calls_test.go`：批量写 501 行一条语句、各列照写（会话行 `api_token_id` 为空、没有 IP 的行 `ip` 为空）；读：只见 `actor_id` 的、按 `api_token_id` 筛、次序、游标翻页不重不漏（同一 `created_at` 的两行以 id 分先后）；分批删：界上的那一行留着（`<`）、一批至多 `batch`、锁着的行跳过不等，强制重扫的计划下一批不超过上限（照 `WH/adapter/postgres/logs_test.go:173`、`:239` 的两格）。

### 2.5 写入器与用例（`D:190`；T5，先不接线）

- **`AU/app/writer.go` 的 `Writer`**（R5）：`NewWriter(store CallStore, logger *slog.Logger, runtimeNow func() time.Time)`；`Add(domain.Call)` 不阻塞：缓冲不足 1 万条即追加（`append` 按需增长、不预分配），满则丢弃并计数；追加之后满 500 条即不阻塞地踢一下写的循环。`Start(every time.Duration)` 起一个 goroutine：每 `every`、或被踢、或停时，把缓冲整个取走（换成空的，不留底层数组），每至多 500 条一次 `InsertCalls`，每次用一个与请求和 `run` 无关的上下文、2 秒的超时；失败即刻再试一次，再失败丢弃这一批并计数。两种丢弃（满、写失败）分别计数，写的循环每次写完看：有计数且距上一条 WARN 已满一分钟（运行时钟）即写一条 WARN `api call log dropped`（带两种计数）并清零。`Stop(ctx)`：停掉循环、最后写一次缓冲，以 ctx 为界；之后的 `Add` 丢弃并计数；停时还有计数即再写一条 WARN（不受一分钟的限，否则停机之前的丢弃无从知道；R5），最后 INFO `api call log stopped`。`Stop` 不答错：写不进的只按丢弃计（R6）。
- **`AU/app/record_call.go` 的 `RecordCall`**：`Execute(ctx, CallInput)`——`CallInput` 是平台给的各项（方法、路由模式、路径、状态、耗时、IP、UA、请求 id）；从 ctx 读 `shared.Actor`（没有即不记），`domain.NewCall` 规整，补 `uuid.NewV7()` 与业务时钟的 `created_at`，交 `Writer.Add`。不答错、不阻塞、不读库。
- **`AU/app/list_calls.go` 的 `ListCalls`**：`Execute(ctx, tokenID *uuid.UUID, limit *int, cursor *string) (CallPage, error)`——照 `WH/app/list_deliveries.go`：先 `shared.RequireActor`，游标 `shared.DecodeCursor` 不过即 400 `bad_request`，`shared.PageSize` 不过即 422；读 `size + 1` 行判下一页，`NextCursor` 由最后一行编。只读调用者自己的行（`actorID` 取执行者，不收参数）。
- **格**（`AU/app/*_test.go`，假的存储、假的两只钟）：`Add` 到上限之后的丢弃与计数、缓冲长度不过上限；满 500 即写（不等 `every`）；一次写的每批至多 500；第一次失败再试成功不丢；两次失败丢这一批、计数、下一批照写；WARN 一分钟至多一条（假的运行时钟拨过一分钟才有第二条）；停：最后一次写、停之后 `Add` 丢、停时有计数即 WARN、`Stop` 受 ctx 的界（存储卡住时按界返回）；`RecordCall`：会话、PAT、没有执行者、读、`created_at` 取业务时钟而不取运行时钟；`ListCalls`：游标与页大小的错、下一页、只以执行者读。

### 2.6 平台的挂点（`D:187`、`H2` §1；T6）

- **新文件 `HS/calls.go`**：`Call`（`Method`、`Pattern`、`Path`、`Status int`、`Duration time.Duration`、`ClientIP netip.Addr`、`UserAgent`、`RequestID string`——只有平台自己知道的，没有体、没有头）、`CallRecorder interface{ Record(ctx context.Context, c Call) }`（实现者不得阻塞、不得 panic）、中间件 `(*API).recordCall`：`Calls` 为空即原样返回 `next`；否则包一层 `statusRecorder`（`HS/middleware.go:175-198`，有 `Unwrap`，`http.ResponseController` 的 Flush 等照旧经它取到；`responseStarted` 先遇到的是这一层，它看到的写与外层相同），`defer` 里交 `Record`：`r.Method`、`r.Pattern`、`r.URL.EscapedPath()`（不含查询串）、状态（与访问日志同一条规则：处理器没有正常返回记 500，什么也没写记 200——从 `withAccessLog` 抽出一个小函数两处共用）、自挂点起的耗时（运行时钟）、`RequestMetaFrom(ctx)` 的 IP 与 UA、`RequestID(ctx)`。ctx 是挂点收到的请求的 ctx（认证之后，带执行者）。
- **`HS/api.go`**：`APIConfig.Calls CallRecorder`（可选，R10）；`API.calls`；`inOrder` 在 `a.rateLimit` 与 `bodyshape.Middleware(…)` 之间加 `a.recordCall`；`Middlewares` 的注释的次序图加一格（`… → rate limit → call log → body structure`）。
- **格**（新文件 `HS/calls_test.go`，用 `api_test.go` 的 `mount`、`testAPIConfig`、`newFakeLimiter`，经 `NewRouter` 的整条链）：没有令牌的 401 不交；失败闸门的 429 与限流的 429 不交；bodyshape 的 400 交、状态 400；处理器的 201 交，方法、模式、路径（请求带 `?q=secret` 时不含它）、IP（受信代理的 `X-Forwarded-For`）、UA、请求 id 照实，耗时不短于处理器睡的 20 毫秒；什么也没写的处理器记 200；panic 的处理器记 500（`withRecover` 照旧答 500）；处理器经 `http.NewResponseController(w).Flush()` 不报 `ErrNotSupported`；交给 `Record` 的 ctx 带认证放进的值；公开的操作也交（是否记由模块定）；`Calls` 为空时中间件不包装（`ResponseWriter` 原样）。

### 2.7 契约、模块、配置与路由（`D:193`、`:213`、`:253`；T7）

- **契约 `api/modules/audit.yaml`**（新，`Makefile` 的 `API_MODULES` 自动收进）：`GET /api/v0/me/api-calls`，`operationId: listApiCalls`，`tags: [audit]`，`security: [{bearer: []}]`，`x-problem-codes` 照 `listWebhookDeliveries` 的写法（`validation_failed`；`bad_request` 是否另列以 `TestEveryProblemResponseDeclaresItsHeaders` 与 apitest 的规则为准）；参数 `../common.yaml` 的 `Limit`、`Cursor` 与 `api_token_id`（query，`format: uuid`，可省；是别人的令牌时答空的一页）；200 是 `ApiCallPage{data, next_cursor}`（`additionalProperties: false`，`next_cursor` 引 `NextCursor`）；`ApiCall`：`id`、`method`（四值的枚举）、`route`、`path`、`status`、`duration_ms`、`credential_kind`（`session`、`pat`）、`api_token_id`（uuid 或 null）、`ip`（string 或 null）、`user_agent`、`request_id`、`created_at`（date-time），全必有；说明写明记什么、不记什么、看不到的请求（`D:191`）与 `audit.retention`。`api/openapi.yaml` 的 `tags` 加 `audit`（“The caller's own log of API calls.”）、`paths` 加一行 `$ref`；`make gen`：`api/dist/openapi.yaml`、`AU/adapter/http/gen/{oapi-codegen.yaml（照 instance 的模板）, server.gen.go, bodyshape.gen.go}`、`web/packages/api-client/src/schema.gen.ts`。
- **HTTP 适配器**：`AU/adapter/http/handler.go`（`Register(router, api, uc)`，strict 处理器调 `ListCalls`、映射）、`recorder.go`（实现 `httpserver.CallRecorder`：把 `httpserver.Call` 搬成 `app.CallInput` 交 `RecordCall`，不加规则）。
- **模块 `AU/module.go`**：`Provide(pool) Provided`（`Logs`：`ExpireLogs` 的端口，给 bootstrap 的清理）；`Deps{Pool, Clock, Logger}`；`New(Deps) *Module`；`(*Module).Calls() httpserver.CallRecorder`、`Register(router, api)`、`Start(every)`、`Stop(ctx)`；常量 `FlushInterval = time.Second`。包注释照 `WH/module.go` 写全（表、端口、保留、读的接口）。
- **配置**：新文件 `PF/config/audit.go`：`AuditConfig{Retention time.Duration \`koanf:"retention"\`}` 与 `validate`（至少 1h，照 `webhook.log_retention`）；`config.go` 加字段与 `LogValue` 的 `audit` 一组（384 → 约 388 行）、`validate.go` 调它；`server/configs/config.yaml` 加 `audit:` 一段（中文说明：每个账户的写请求连同 IP 与 UA 存多久）与 `cleanup.expire_logs` 的说明（`:131`）加“接口调用日志，`audit.retention`”。测试：新 `PF/config/audit_test.go`（默认、环境变量、下限）；`config_test.go` 的 `LogValue` 名单加一行；`validate_test.go` 的合法配置与错误名单各加一处（384 → 385）；`load_test.go`（461 行，**净 0**：`testBase` 的 `workspace:` 两行并成 `workspace: {creation_enabled: true}` 一行、腾出一行给 `audit: {retention: 720h}`，期望的结构体在 `Outbound`/`Webhook` 那一行尾加 `Audit`）；`server/configs/embed_test.go` 的 `TestBuiltInProfiles` 加 `Audit`。`config.test.yaml` 不改（test 与默认同为 720h）。
- **bootstrap（只接路由，不接挂点）**：`BS/app.go` 的 `wiring` 加 `auditPorts audit.Provided` 与 `calls *audit.Module`（`modules` 一组的末尾）；`app_ports.go` 的 `provide` 加 `audit.Provide(pool)`；`app_modules.go` 的 `modules` 加 `audit.New`；`app_serve.go` 的 `route` 加 `w.calls.Register(a.router, api)`（在 `w.hooks` 之后）。`BS/app_test.go` 的 `testConfig` 加 `Audit: config.AuditConfig{Retention: 720 * time.Hour}`。矩阵：`BS/permission_matrix_exempt_test.go` 的 `modules` 加 `"audit"`（账户级：读自己的，没有工作区或项目的角色决定它，`D:213`）；`BS/actions_test.go` 的 `actionlessModules` 加 `"audit"`。
- **格**：`AU/adapter/http/handler_test.go`（照 `WH/adapter/http/handler_test.go` 的 fakeAuth）：参数与筛的映射、页的形状、`api_token_id` 不是 uuid 的 400；`recorder` 原样交出各项。RED 也包括 `TestAPIRoutesAreTheContractsOperations`（路由没接时）与 `TestThePermissionMatrixCoversEveryOperation`（豁免没加时）两格。

### 2.8 接线、停机与保留（`D:187`、`:190`、`:240`；T8）

- **挂点**：`BS/app_serve.go` 的 `httpserver.NewAPI(httpserver.APIConfig{…, Calls: w.calls.Calls()})`。
- **起停**（R6）：`BS/app.go` 的 `app` 加 `callLog *audit.Module`、`callFlushEvery time.Duration`（“the package's, but for tests”，`newAppWithFactories` 里取 `audit.FlushInterval`）与常量 `callLogStopTimeout = 5 * time.Second`；`run` 在 `a.jobs.Start(ctx)` 之前 `a.callLog.Start(a.callFlushEvery)`，`ListenAndServe` 返回之后先 `a.callLog.Stop(<5 秒的上下文>)`、再 `a.jobs.Stop(ctx)`；`run` 与 `close` 的注释照改（M2 design 3.15 的次序加一步）。
- **保留与预算**（R8）：`app_serve.go` 的 `newExpireLogs` 的名单加 `{"audit", w.auditPorts.Logs, w.cfg.Audit.Retention}`（webhook 之后）；`BS/expire_logs.go` 的 `Execute` 给第 i 个模块的份是“剩下的预算 ÷ 还没轮到的模块数”，用不完的留给后面的（只一个模块时与今天相同）；`logExpirer` 等处的注释（“P3a adds audit's”）改实。
- **后台写的表**（R11）：`BS/table_rows_test.go` 的 `riversOwn` 改名 `writtenInTheBackground`，报告 River 的表（`public.river_` 前缀）与恰好 `public.api_activity_logs`（全名相等，不用前缀：`public.api_tokens` 不在其内）；七个文件的读者跟着改名（`deactivation_locks_test.go`、`deactivation_test.go`、`ending_test.go`（含 `rowsBut`）、`invitations_test.go` 的 `registrationRows`、`reactivation_races_test.go`、`reactivation_test.go` 与定义处），`invitations_test.go:209` 的 `expectNoTokenStored` 仍以 nil 读每张表（它因此也查调用日志）。
- **格**（bootstrap，新文件）：
  - `BS/call_log_run_test.go` 的 `TestRunWritesTheCallLogAfterHTTP`（桶 3，第 0 路）：照 `jobs_test.go` 的 `TestRunStopsTheJobsAfterHTTP`；`callFlushEvery` 设一小时；一个以会话认证的写（如 `PATCH /me`）被测试的事务持着的行锁挡在处理器里，`cancel` 开始停机；等日志出现 `http server shutting down` 之后有界（1 秒，照先例）地看日志里还没有 `api call log stopped`（写入器不在 HTTP 排空之前停），再放锁；`run` 返回之后表里有那一行（以它的请求 id 找）、状态照实；日志的次序 `http server stopped` < `api call log stopped` < `jobs stopped` < `database pool closed`。
  - `BS/expire_logs_share_test.go`：`TestExpireLogsGiveEachModuleItsShare`（桶 79，第 2 路；假的两个模块、每批总是满、运行时钟每读一次走 100 毫秒、预算 1 秒：两个模块都分到批，第二个不少于 4 批；第一个模块一批不满即停时，第二个用得上整个预算的余下）；`TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock`（桶 71，第 2 路；真实的应用：`Clock.Offset` 十天、`audit.retention` 1 小时、`webhook.log_retention` 720 小时，起应用之前以业务时钟种两行——两小时前与半小时前——`cleanup.expire_logs` 启动即跑一次，等两小时前的那一行没了、半小时前的还在，有界 10 秒）。
  - `BS/table_rows_test.go` 的 `TestTheBackgroundTablesAreRiversAndTheCallLog`（桶 74，第 2 路）：在迁移过的库上，`writtenInTheBackground` 报告的恰是 `river_` 的各表与 `api_activity_logs`，`api_tokens` 等别的表都不报。
- **扫查**：`t8-scan`（`-run 'Deactivat|Ending|Invitation|Reactivat|RowChecks|RunStops|CloseDoesNot|ExpireLogs|AllPeriodicJobsRun|Contract|Bodies|Parameters|PermissionMatrixCovers'`）；`t8-matrix`（格数 3794 与墙钟，与 `t2-matrix` 并列）；`deactivation_locks_test.go:320` 的单连接池那一格 `-count=3`。之后主控在本机跑三路（`mid-…`）。

### 2.9 K10 的组合测试与 e2e（`D:41`、`:191`、`:364`；T9）

都在真实的应用上（`startApp`，`127.0.0.1`，不用真 DNS）。读表的帮手在 `BS/call_log_test.go`：`awaitCall(t, pool, requestID)` 以请求 id 有界地等一行（写入器每秒一次；单个写入的循环先进先出，等到标记的一行即它之前交的都已写完）；`callRows(t, pool, actor)`。负例都以“之后再发一个会记的写作标记、等到它”之后断言，不以睡眠判“没有”。

- `BS/call_log_test.go`：
  - `TestAPICallsOfSessionsAndTokensAreLogged`（桶 92，第 2 路）：注册、登录（公开，不记）；会话建一个 PAT（`createApiToken`，种类 `session`）；PAT 发一个 `PATCH /me`（种类 `pat`、`api_token_id` 是它）；会话发一个 bodyshape 不过的写（记 400）；一个带 `?q=…` 的写（路径不含查询串）；一个 UA 是 600 个汉字的写（存 512 个）、一个带坏 UTF-8 字节的 UA；`X-Request-Id` 照存；`created_at` 在两次业务时钟的读数之间；IP 是 `127.0.0.1`。
  - `TestTheCallLogSkipsWhatItCannotSee`（桶 75，第 2 路；这个世界的 `ratelimit.authenticated` 设小，如 burst 3，桶按凭据分）：没有令牌的写与坏令牌的写（401）、路径参数格式错的写（400，生成的包装先答）、未知的 `/api/v0/…` 写（404）、原始文件传输的 `PUT`（`localprotocol.ObjectPrefix`，不经这条链）、四个公开写（注册、登录、续期、退出）都不记；第二个会话连发 bodyshape 不过的写直到 429：429 之前的几个照记（状态 400）、429 那一个不记；第一个会话只发一个读（不记）与标记的写。标记的写到了之后，表里恰是第二个会话 429 之前的那几行与标记一行，没有 401、404、429 的行；日志里没有 `api call log dropped`。
- `BS/call_log_secrets_test.go` 的 `TestNoSecretReachesTheCallLog`（桶 5，第 0 路；`D:364`、`:391`）：注册（邮箱与密码）、登录、续期（刷新令牌）、退出、改密码（新旧密码）、`createApiToken`（回答里的令牌）、以那个 PAT 与访问令牌作 bearer 的写、接受工作区邀请（体里的令牌）、建 Webhook 与换密钥（回答里的密钥）、一个体里带标记的写、一个查询串带标记的写、一个自定义请求头带标记的写；标记写到之后，`SELECT row_to_json(a)::text FROM api_activity_logs a` 的每一行里都没有这些值中的任何一个（原样、去前缀的部分）。
- `BS/call_log_contract_test.go` 的 `TestEveryAuthenticatedWriteHasOneCallLogRow`（桶 0，第 0 路）：契约里每个需要令牌的写（起草时 99 个）由一个新注册的账户以会话各发一次——有 JSON 体的发 `op.BodyCases()` 里第一个不被接受的体（bodyshape 400，不改状态），没有体的发 `op.Target()`（多半 404），`deactivateMe` 最后发；表里这个账户的 `(method, route)` 的集合恰等于契约的这 99 个（`apitest` 的 `op.Pattern()`），每个恰一行，状态与回答相同。
- `BS/call_log_list_test.go` 的 `TestListApiCallsReadsOnlyTheCallersOwn`（桶 66，第 2 路）：两个账户各写几次（一个另以 PAT 写）；`GET /me/api-calls` 只答自己的、`(created_at DESC, id DESC)`、`limit=2` 翻页不重不漏到 `next_cursor` 为 null；按自己的 `api_token_id` 筛只答那个令牌的行，按别人的令牌筛答空的一页；坏游标 400、`limit=0` 422、`api_token_id=x` 400；回答经 `contract.CheckResponse`。
- **e2e** `e2e/stories/audit/k10-api-calls.spec.ts`（新，标题 “K10 (API): …”）：构建出的二进制与 test profile；新账户以会话建 PAT、以 PAT 写一次、以会话发一个 bodyshape 不过的写，`GET /me/api-calls` 轮询到三行，字段照 §3.8，按 `api_token_id` 筛只一行；数据库断言 `api_activity_logs` 里没有 PAT、访问令牌与密码的值、登录没有行；另一个账户读到的是空的。默认套件 608 → 609。

### 2.10 增长估计、写入基准之后、文档与检查点 1（T10；Step 1–3 由实现代理做，Step 4–5 是主控的）

- **增长估计**（`D:194`、`:321`；R9）：探针（不入库）以 `L/mutate.py` 临时改 `e2e/fixtures/test.ts` 的 `nerve` 夹具的收尾：`nerve.stop()`（写入器已写完）之后把 `api_activity_logs` 按执行者、方法、路由、状态分组的行数与 `pg_total_relation_size` ÷ 行数写进 `L/t10-growth/<worker>.json`，跑完复原（`restored=yes`）。以 `--workers=1 --project=chromium` 跑三条代表性的页面故事：`issue/detail-interactions.spec.ts`（打开工作项、改描述的自动保存、属性）、`issue/list-interactions.spec.ts`（列表、偏好）、`collaboration/h17-recent-visits-page.spec.ts`（最近访问）；换故事要在台账写理由。把行分成网页自己的写（`POST /me/recent-visits`；`PATCH` 各种 preferences；描述的自动保存：停手 1.5 秒发一次，`web/apps/web/core/components/editor/use-confirmed-autosave.tsx:189`）与人明确做的写，各自每个动作几行；再以起草的人的一小时（R9 的假设，T10 可照数改）得出每人每小时与每天的行数、每行的字节（含两个索引），写成“活跃账户数 × 天 × 每人每天的行数 × 每行字节”，30 天的表大小给 10、100、1000 个活跃账户三档。进 `SR` §4.7。网页自己的写占一半以上：照 §7 的条件问题报告，不自行减记。
- **写入基准之后**：照 P2d T10 的做法，在基线 `26db5650` 的临时 detached worktree 与分支交替各跑两次（`t10-bench-base-1`、`-branch-1`、`-base-2`、`-branch-2`）；分支的 (i) 或 (ii) 的 p95 在两对里都高过同一对基线的 1.3 倍即停下查、报告。
- **文档**：`README.md` 的“部署”（`:118` 起）加一条调用日志（照 M7-M8-01.1 的通知一条：存什么、30 天、`audit.retention`、增长估计的式子与三档的数、看不到的请求与“公开写不记”）；`docs/v0/plane-diff.md` 二·按表加 `api_activity_logs`（M8/P3a）一行，四·行为的“接口调用日志”一行（`:340`）照 §6 改写；`D:213` 的 `permission_matrix_test.go:44-55` 改指 `permission_matrix_exempt_test.go` 的 `matrixExempt`、`D:521` 照进度改；`H2` §1 加“处理结果（M8/P3a）”（中间件在限流之后、顺序测试、看不到的请求与差异清单怎样对上，证据是本段的测试名与 `SR`）；`H7` -08.3 加“处理结果（M8/P3a）”（`permission_matrix_test.go` 拆成三份，`go test -list` 与格数前后相同；`permission_matrix_seeded_test.go`、`project_write_locks_test.go` 与 `w3-workspace-settings.spec.ts` 进 v0 之后，`D:437`）；`SR` §1–§8（§7 照本 spec §5）。
- **检查点 1 与分支 CI 2**：照 §2.11。

### 2.11 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；`L/pages.txt` 为空（本段没有页面）；快核 `L/cp1-quick.sh`（基线 `26db5650`）五项：`<p>-default-list` 609；`<p>-e2e-scope`（`e2e/` 恰新加 `e2e/stories/audit/k10-api-calls.spec.ts` 一个）；`<p>-web-scope`（恰 `web/packages/api-client/src/schema.gen.ts` 一个）；`<p>-ci-scope`（`.github`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh` 不变）；`<p>-keywords-scope`（`tools/keywords.json` 恰只改 phase 一行，`M8/P2` → `M8/P3`）。
- **检查点与 CI**：0（T2 之后）；本机三路（T8 之后，主控，当场以 `t8-calls-json` 跑一次 `L/t12-margin.py`）；分支 CI 1（T9 之后）；1（T10）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；`created_at` 与保留的界相对业务时钟（`Clock.Offset` 的世界或假钟），写入器的间隔、WARN 的一分钟、超时相对运行时钟、以注入的假钟或短间隔来测。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（组合测试只用 `127.0.0.1`）；e2e 装浏览器的镜像慢（P2d 分支 CI 2，68.9 kB/s）；别的红先查根因。
- **CI 的余量**（P2d §2.11 的方法：最快的样本 × 1.27–1.30、增量 × 1.30；另以最慢的样本为底、增量乘“最慢的 CI ÷ 本机”，至少 1.30）。P2d 的四次 CI（都在映像 20261129.29.1）里 bootstrap 最快的是 292.209 / 581.533 / 521.660 秒（都是分支 CI 2），最慢的是 382.097（main）/ 771.597（main，64.3%）/ 636.960（分支 CI 1）秒；作业最快 650 / 641 / 581 秒（分支 CI 2），最慢 933（main）/ 839（main）/ 701（分支 CI 1）秒；本机是 P2d 终检的 277.037 / 452.052 / 525.207 秒，放大系数 1.379 / 1.707 / 1.30。本段的增量（起草的估计，本机秒；桶以 `printf %s <名> | cksum` 算过，`cuts=(0 24 60 100)`）：
  - 第 0 路：`TestEveryAuthenticatedWriteHasOneCallLogRow`（桶 0，约 3 秒，99 个请求加一次写）、`TestNoSecretReachesTheCallLog`（5，约 3 秒）、`TestRunWritesTheCallLogAfterHTTP`（3，约 2.5 秒，含 1 秒的有界等待），各应用停时多一次写约 +2 秒，约 +10.5 秒；另加 `AU` 的包测试（含一套库）、`HS` 与配置的新格约 20 秒（只在第 0 路的作业）。
  - 第 1 路：没有新名字；各应用停时多一次写、矩阵的写格各自的应用停时多一次写（`TestPermissionMatrix` 在桶 46），约 +5 秒（T8 以 `t8-matrix` 与本机三路量）。
  - 第 2 路：`TestAPICallsOfSessionsAndTokensAreLogged`（92，约 2.5 秒）、`TestTheCallLogSkipsWhatItCannotSee`（75，约 3 秒）、`TestListApiCallsReadsOnlyTheCallersOwn`（66，约 2 秒）、`TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock`（71，约 2.5 秒）、`TestTheBackgroundTablesAreRiversAndTheCallLog`（74，约 0.5 秒）、`TestExpireLogsGiveEachModuleItsShare`（79，约 0.1 秒），`TestBodiesThatBreakTheStructureAnswer400`（81）多记约 150 行，停时多一次写约 +3 秒，约 +14 秒。
  - **第 1 路**：最快 581.533 × 1.27–1.30 加 5 × 1.30 → 约 745–763 秒（62.1–63.5%）；以最慢的 771.597 秒为底、增量乘 1.707 → 约 780 秒（65.0%）；作业 839 + 5 × 1.707 → 约 848 秒（56.5%）。**第 0 路**：bootstrap 至多约 397 秒（33.0%）；作业 933 + 30.5 × 1.379 → 约 975 秒（65.0%）。**第 2 路**：bootstrap 至多约 696 秒（58.0%，最快 × 1.30 那一算）；作业约 774 秒（51.6%）。e2e：K10（API）一条约 4 秒，按条数平分的分片边界挪一条，两片各至多约 +5 秒：e2e (1) 最慢 1192 → 约 1197 秒（57.0% of 35 分钟），e2e (2) 除去分支 CI 2 那一次镜像的 1923 秒，最慢 1205 → 约 1210 秒（57.6%）。web 只多生成的类型。都在八成之下（bootstrap 960 秒、作业 1200 秒、e2e 1680 秒）；T8 之后本机三路与 T9 量完当场以 `L/t12-margin.py` 重算，任一路过八成即停下、写成负责人的问题，不自行改切点、期限或作业结构。
- **受影响的旧测试与测试一侧的入口（总表）**：

| 处 | 改法 | Task |
|---|---|---|
| `BS/permission_matrix_test.go`（452 行） | 纯搬移成三个文件，名字、格数与覆盖不变 | T3 |
| `MIG/schema_test.go`、`trigram_schema_test.go` | 表名单加 `api_activity_logs`；58 → 59、Down 从 59 起 | T4 |
| `PF/config/config_test.go`、`validate_test.go`、`load_test.go`（461 行，净 0）、`server/configs/embed_test.go` | `audit.retention` 的默认、校验与 `LogValue` | T7 |
| `BS/app_test.go` 的 `testConfig` | 加 `Audit`（720 小时） | T7 |
| `BS/permission_matrix_exempt_test.go` 的 `matrixExempt`、`BS/actions_test.go` 的 `actionlessModules` | 加 `"audit"` | T7 |
| `BS/table_rows_test.go` 的 `riversOwn` 与七个文件的读者 | 改名 `writtenInTheBackground`，另报恰好 `public.api_activity_logs`（R11） | T8 |
| `BS/expire_logs.go` 的分份（产品代码）与 `expire_logs_test.go` 的三格 | 单模块时行为不变，三格不改、照过 | T8 |
| `BS/jobs_test.go` 的 `TestRunStopsTheJobsAfterHTTP` | 不改：它在途的是公开的登录（不记），停机多的一步不碍它的次序 | T8 |
| `HS/api_test.go` 的 `testAPIConfig`、`TestNewAPIRequiresItsDependencies`，十个模块的 HTTP 适配器测试与 `BS/project_connection_test.go` 的 `APIConfig{…}` | 不改：`Calls` 可选（R10） | T6 |
| 自动覆盖、不改的守卫 | `TestAPIRoutesAreTheContractsOperations`、`TestOperationsThatNeedATokenAnswer401WithoutOne`、`TestBodiesThatBreakTheStructureAnswer400`、`TestParametersThatDoNotBindAnswer400`、`TestEveryProblemResponseDeclaresItsHeaders`（新操作自动在内）；`TestThePermissionMatrixCoversEveryOperation`（加豁免之后照过）；`TestAllPeriodicJobsRun` 与三份启动名单（8 行不变：`asset.cleanup` 已由 P2c `15ac3501` 补上，本段不加周期任务）；`TestPurgeCatalogCoversTablesAndIncomingKeys`（没有 `deleted_at`，仍 38 张）、`MIG/purge_indexes_test.go`；`workspace_deletion_catalog_test.go` 与 e2e 的 `fixtures/assert/catalog.ts`（没有外键、没有 `workspace_id`/`project_id` 列）；`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestSQLCSchemaScope`、`TestModulesRunSQLOnlyThroughSQLC`、`archtest`；`TestPermissionMatrix`（格数不变）；`invitations_test.go` 的 `expectNoTokenStored`（仍读每张表） | 各在点名的 Task 的 GREEN 里跑 |
| 时序上可能受影响、要重跑的 | `deactivation_locks_test.go:320`（单连接的池：写入器每秒一次借连接）、借 `appPool.Stat().AcquiredConns()` 判“放还了连接”的十处（都是有界的轮询，写入器借了又还）、`TestThePatchBenchmark` | T8 的扫查与 `-count=3`；T10 的写入基准 |
| e2e | 加 K10（API）一条（609）；别的故事与夹具不改 | T9 |

## 3. 局部裁定

- **R1 挂点在平台、规则在模块，一个端口**：`HS` 只声明 `Call` 与 `CallRecorder`，`Call` 只放平台自己知道的东西（没有体与头的字段，“不记体、不记头”因此是结构上的：挂点拿不到体，接口里也没有放它们的地方）；记不记、记成什么、执行者从哪来都在 `AU`：`RecordCall` 从 ctx 读 `shared.Actor`（审计模块本来就依赖 `shared`）。比 `D:279` 的写法（平台另声明“从 ctx 读执行者”的小接口、由 bootstrap 断言 `shared` 的类型满足）少一个接口与一处断言，平台照样不依赖 `shared`、不知道账户是什么——起草照此内联修订了 `D:279`。挂点对每个请求都交（读与公开的也交），由模块筛：规则只在一处。
- **R2 位置**（`D:187`、`H2` §1）：`inOrder` 是 requestMeta → deadline → bodyLimit → authenticate → rateLimit → **recordCall** → bodyshape。认证与限流之前结束的（401、429，含失败闸门的 429）看不到；bodyshape 的 400 与读体时超过 `server.max_body_bytes` 的 413 都在挂点之内、记。看不到的还有：路径参数格式错的 400（生成的包装在应用中间件之前绑定参数，如 `MOD/workspace/adapter/http/gen/server.gen.go:598-601`；起草时核过，契约里没有带查询或头参数的写）、未知的 `/api/` 路径（`HS/routes.go` 的兜底不经这条链）、原始文件传输（`TransferMiddleware`，不经这条链）、没有执行者的公开写。顺序以行为钉：`HS/calls_test.go` 的 401、两种 429 不交与 400 交，三个位置的变异各红一格（`t6-mut-before-auth`、`-before-ratelimit`、`-after-bodyshape`）；接线一级由 T9 的 `TestTheCallLogSkipsWhatItCannotSee` 与 `TestAPICallsOfSessionsAndTokensAreLogged` 在真实的应用上再钉一次。
- **R3 状态与耗时**：复用 `statusRecorder`（`Unwrap` 让 `http.ResponseController` 照旧取到 Flush、截止时间等；API 的处理器今天已在访问日志那一层包装之下，再包一层不改变它们取得到的接口）。状态的规则与访问日志相同（panic 记 500、什么也没写记 200），抽成一个函数两处用。耗时自挂点起，不含认证与限流（它们在挂点之前），是处理器与 bodyshape 的时长；取运行时钟。
- **R4 字段与截断**（`D:188`）：`route` 存模式去掉方法的部分（方法另一列）；`path` 存 `r.URL.EscapedPath()`——转义之后是 ASCII，截到 2048 字节在任何处都是合法的 UTF-8，不含查询串（`?token=` 一类的值因此不入库）；UA 是请求头的字节，net/http 不拒 0x80–0xFF，PostgreSQL 的 `text` 却拒坏 UTF-8——一行坏的会让整批 500 行写失败，所以先 `ToValidUTF8` 换成 U+FFFD、去掉 NUL，再按字符截 512（与表的 `char_length` 同一种数法）；请求 id 平台已限 128 字节的安全记号，领域再截一次。规整在领域里，表的 CHECK 是第二道：领域漏了时那一批写失败、按丢弃计，有格钉住领域。
- **R5 写入器**（`D:190`、`D:559` 的 1 万条与每批 500）：一个 goroutine、一把锁、一个切片；`Add` 只在锁里追加或计数，请求的路上不读库、不等；满 500 条踢一下、不等一秒；一次把缓冲换走（不留大数组：一阵高峰之后内存随之回落）；每批至多 500 条、一条语句、每次 2 秒的超时、失败即刻再试一次（再失败通常是库不可用，等下一秒没有用处，丢掉这一批让缓冲不被一批卡住）。WARN 至多每分钟一条，停时另写一条（起草的裁定：否则停机之前一分钟里的丢弃无从知道）。时钟：`created_at` 取业务时钟（与 `webhook_logs` 同，保留的界也是业务时钟，P2c R16）；间隔、超时、一分钟取运行时钟（M8 P2d spec R13 的分法）。不与业务写同一事务：写入器自己借连接，每秒至多一次（满 500 时更多）。
- **R6 停机次序**（`D:190`）：HTTP 排空（`server.shutdown_timeout`，默认 20 秒）→ 写入器停（写完缓冲，至多 5 秒）→ River 停（`jobs.shutdown_timeout`）→ `close`：存储、迁移器、连接池（至多 5 秒）。写入器在 River 之前：停机时最先写下调用日志，被外面的进程管理器提前杀掉时少丢；River 的任务不产生调用。最坏的停机时长因此多至多 5 秒（库不可用时），平常是一次批量写。`Stop` 不答错：`run` 的错只报 HTTP 与 River 的（一个测试世界里库先没了，调用日志写不进只算丢弃，不让 `run` 失败）。进程崩溃至多丢缓冲里的约一秒。
- **R7 表**（`D:232`）：没有外键（记录比令牌活得长，账户在 v0 不物理删除）、没有工作区列（路径里有工作区的 slug 或资源的 id，`D:193`）、没有 `deleted_at`（只有按保留期的硬删）；所以不进清理目录与工作区的删除守卫，e2e 的目录（`fixtures/assert/catalog.ts`，按外键与 `workspace_id`/`project_id` 列）也不变。授权四项是 `TestTheGrantsFileCoversEveryRelationAndFunction` 的规则；运行时只 INSERT、SELECT、DELETE。
- **R8 保留与预算**（`D:240`）：`cleanup.expire_logs` 一个任务、两个模块；今天的 `Execute` 让第一个模块用完整个预算，`webhook_logs` 积压很多时 `api_activity_logs` 会几个小时轮不到。改为第 i 个的份 = 剩下的 ÷ 还没轮到的个数（用不完的往后流），一个模块时与今天完全相同（既有三格不改）。不另设两个预算键（不过度设计）。
- **R9 增长估计**（`D:194`）：e2e 的故事是机器的节奏，“每小时”不能用墙钟量；量的是每个动作几行（与网页自己的写各占多少）与每行字节，再乘一个写明的人的一小时（起草的假设，T10 照数改：打开约 30 个工作项或页、约 6 次描述的编辑各约 3 次自动保存、约 10 次明确的写、约 5 次偏好的改，约 63 行；按每天 8 小时约 500 行；每行约 350 字节含索引时每个活跃账户 30 天约 5 MB）。PAT 的自动化另算：每个写一行。
- **R10 `Calls` 可选**：`NewAPI` 的依赖今天都是必需的；`Calls` 若也必需，十个模块的 HTTP 适配器测试与 `BS/project_connection_test.go` 都要给一个什么也不做的实现（平台就得为测试导出一个空的记录器）。取可选：空即不包装（`HS/calls_test.go` 的一格钉住“不包装”）；生产的接线由 bootstrap 的组合测试钉住，`t8-mut-calls-wiring`（去掉 `Calls:`）让 T8 的停机测试与 T9 的五个组合测试都红。代价：漏接线不在编译期而在组合测试里被发现。
- **R11 后台写的表**：写入器在请求答完之后约一秒才写，比较整库前后的测试（`tableRows` 的七个读者）会随写入的时刻时红时绿——与 River 的表同理，所以一起略过；以全名相等判（前缀 `public.api_` 会连 `api_tokens` 一起略过），由 `TestTheBackgroundTablesAreRiversAndTheCallLog` 与 `t8-mut-skip-loose` 钉住。查令牌是否入库的 `expectNoTokenStored` 不略过任何表。
- **R12 账户、令牌与工作区的删除**（`D:232`、`:240`）：v0 的账户只停用、不物理删除也不匿名化（`MOD/identity` 的清理只删撤销 60 天的 `api_tokens`），停用账户的行照常到期；撤销的令牌 60 天后被删，它的行 30 天就到期，所以默认配置下不会有指向已删令牌的行（`audit.retention` 调过 60 天时会有，读接口照样答 id）。删除工作区不删调用日志（没有工作区列），路径里的 slug 与 id 随行到期。v0 之后若加账户的删除或匿名化，这张表要随之删行或清 `actor_id`、`ip`、`user_agent`（写进 §5）。
- **R13 时钟**：见 R5；`ListCalls` 不读钟。测试里业务时钟以 `Clock.Offset` 或假钟拨，运行时钟以注入的函数或短间隔。
- **R14 拆矩阵**（`D:557`）：按职责拆三份，豁免单独一份（以后的段加豁免只动它，不碰 `TestPermissionMatrix` 的主文件）；纯搬移以两种核法证（`go test -list` 逐行相同、行的多重集合相同），单独一个 `refactor` 提交。

## 4. 验收标准

- [ ] A1 T1：限定复审的次要 1、2 与观察 1、3、4 照 §2.1；`SRd` §9 第 3–7 条、§5 两行与状态行，数与原件相符；`D:520`、P2d spec 与 plan 的抬头；phase `M8/P3`；`SR` 骨架；`go build`、`lint-go`、`doc-links`、`keywords` 过。
- [ ] A2 T2：基线（名单、3794 格与墙钟、8 行、清理三项、两份名单、`t2-calls-json`）与写入基准之前两次在台账；余量脚本换过样本；检查点 0 全 0。
- [ ] A3 T3：三个文件、`go test -list` 与行的多重集合前后相同、3794 格。
- [ ] A4 T4：`00059`、授权、sqlc、领域的规整、批量写、读、分批删；变异各被抓住。
- [ ] A5 T5：写入器的上限、批、重试、丢弃、WARN、停与记录、读的用例；变异各被抓住。
- [ ] A6 T6：挂点的位置（401、两种 429 不交，bodyshape 400 交）、状态、耗时、路径、Flush；变异各被抓住。
- [ ] A7 T7：契约与生成物、`listApiCalls` 的处理器与记录器、模块、`audit.retention`、路由与矩阵的豁免；`gen-check` 过。
- [ ] A8 T8：挂点接进 `APIConfig`、写入器的起停与停机次序、保留的名单与分份、后台写的表；接线一级的变异各被抓住；扫查与矩阵格数。
- [ ] A9 T9：§2.9 的五个组合测试与 K10（API）故事；T9 当场重算的余量；变异各被抓住。
- [ ] A10 T10：增长估计（每个动作的行数、网页自己的写的份额、每行字节、三档）、写入基准两对未过线（或已报告）；README、plane-diff、`D`、`H2`、`H7` 的处理结果、`SR` §1–§8。
- [ ] A11 T8 之后本机三路全过（当场重算余量）；检查点 1、终检与之后的分支 CI 全绿；快核的五项；`SR` §9 写全。

## 5. 交接与后续责任

- **给 P3b**：`api/modules/audit.yaml` 是新的模块文件，契约的 lint 与 `openapi.json` 照它一并处理；`listApiCalls` 的说明写了看不到的请求。
- **给 P4**（调用日志页，个人设置“开发者”下、API 令牌旁）：读 `GET /me/api-calls`（游标、`api_token_id` 筛、字段与枚举照契约）；页面要说明看不到的请求（`D:191`）与 30 天；页面本身的写（偏好等）也会成行；`ip` 与 `api_token_id` 可为 null。
- **给 P7b**（README 的重排）：P3a 加的调用日志一条（存什么、`audit.retention`、增长估计）照留；停机最坏多至多 5 秒（R6）。
- **给 P8**：写入基准两对与增长估计的数（`SR` §4.7）进发布前清单；“公开写不记”照 `D:192` 同步总体设计 §6.6。
- **v0 之后**（`D:437` 的清单）：处理器在登录、退出成功之后补执行者再记公开写（`D:192`）；工作区管理员看的视图（`D:193`）；账户的删除或匿名化要连带这张表（R12）；多个 nerve 进程时每个进程各有一个写入器，各自至多丢一秒，不需要协调。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T10）：二·按表加 `api_activity_logs`（M8/P3a）——迁移 `00059_audit_api_activity_logs.sql`；Plane 的模型（`plane/apps/api/plane/db/models/api.py:51-70`）有 `BaseModel` 的审计列与 `deleted_at`、`token_identifier`（令牌的 HMAC）、`query_params`、`headers`、`body`、`response_body`、`path varchar(255)`；nerve 删去这些，加 `actor_id`、`credential_kind`、`api_token_id`、`route`、`duration_ms`、`request_id`，`path` 至多 2048 字节、`method` 四值。四·行为的“接口调用日志”一行（`:340`）改写：Plane 只记带 `X-Api-Key` 的请求（任何方法），存查询串、请求体与回答体、遮去三个头之外的请求头（`plane/apps/api/plane/middleware/logger.py:117-158`），经 Celery 异步写，保留 14 天（`API_ACTIVITY_LOG_RETENTION_DAYS`）；nerve 记会话与 PAT 的每个通过认证的写、不存体与任何头，进程内缓冲每秒批量写，30 天（`audit.retention`），看不到的请求照 `D:191`，公开写不记是对总体设计 §6.6 的偏离（`D:192`）。

## 7. 给负责人

**已告知过**：“调用日志不记登录等公开写”（偏离总体设计 §6.6）在 `D:550`（“须告知负责人的裁定”）里，主控 2026-12-03 已以大白话告知；本段照它做，不再报。

**告知负责人**（起草人的裁定，预检可推翻）：
- **处理器 panic 的请求记为 500**（R3），与访问日志一致。
- **路径存转义后的形式、不含查询串**（R4）；UA 的坏字节换成 U+FFFD 再按字符截到 512。
- **耗时只算处理器与请求体检查**（R3），不含认证与限流。
- **停机时先写调用日志、再停后台任务**（R6）：最坏的停机多至多 5 秒；停机时有丢弃另写一条 WARN（R5）。
- **停用的账户的调用记录照常保留到期**（R12）。
- **清理任务的预算在两个模块间分份**（R8）：调用日志不会被积压的投递记录饿住。
- **CI 的余量**：§2.11 的预估第 1 路 bootstrap 约 62–65%（以 P2d main CI 的 771.597 秒为底、增量乘 1.707 是 65.0%），第 0 路的作业约 65%，都在八成之下；T8 之后与 T9 量完当场重算。本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**：增长估计里网页自己的写（最近访问、偏好、自动保存）占一半以上（§2.10）——要不要少记这几类是对 `D:188`“会话与 PAT 一样”的改动，起草的推荐是照记、只在 README 写明；写入基准两对过线（§2.10）；本段的 CI 任一作业越过各自期限的八成（e2e 先看装浏览器那一步是不是镜像）；e2e 因本段红。

**规模**：10 个 Task（T1–T10；T10 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中某个 Task 要拆（plan 的“超限时的拆法”），至多到 13；再多停下报告主控，届时照“P3a-1 表、存储、写入器与挂点（T1–T6）、P3a-2 接口、接线、验收与文档（T7–T10）”拆。
