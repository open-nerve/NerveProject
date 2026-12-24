# S02 平台：数据库、任务、出站、迁移与工具

## 1. 范围与读法

被审的树是 `6aa1afaa`。清单 `.superpowers/sdd/final-reviews-1224/slices/S02.txt`：源码 88 个文件、5708 行，测试 85 个文件、13568 行。

**源码**

- 全读（84 个文件）：`platform/jobs` 3 个、`platform/outbound` 8 个与 `linkpreview` 3 个、`platform/postgres` 5 个、`platform/purge` 1 个、`migrations/embed.go`、手写的 58 个迁移（`00001`–`00004`、`00006`–`00059`）、`tools/bodyshapegen` 2 个、`tools/s3fixture` 3 个。
- 部分读（4 个文件）：`00005_river_main_v2_to_v7.sql`（521 行）读了文件头、第 5 版与第 7 版两段和 Down 的对应段，其余略看——它是 River 命令行导出的原文，文件头写明不手改；`sqlc.yaml` 读了十个条目各自的 `schema` 与 `queries`，十份相同的 `overrides` 略看；`server/go.mod` 读了直接依赖（前 36 行），间接依赖略看；`tools/go.mod` 读了前 30 行。

**测试**（约三分之一）

- 全读：测试支撑 `pgtest` 的 `pgtest.go`、`hostport.go`、`lockwait.go`、`rowwaits.go`、`soon.go`，`s3test` 的 `service.go`、`bucket.go`、`fault_proxy.go`（`s3test/hostport.go` 与两份 `hostport_test.go` 用 `diff` 逐行对过）；`postgres` 的 `tx_test.go`、`lock_timeout_test.go`、`migrator_test.go`、`protected_purge_test.go`、`protected_purge_progress_test.go`；`jobs` 的 `runner_test.go`、`queues_test.go`；`purge/purge_test.go`；`migrations` 的 `trigram_schema_test.go`、`embed_test.go`、`purge_indexes_test.go`；`bodyshapegen` 的三份 testdata。
- 读了一部分：`jobs_test.go`、`tx_hooks_test.go`、`snapshot_test.go`、`pool_test.go`，`outbound` 的 `transport_test.go`、`post_test.go`、`deadline_test.go`，`linkpreview` 的 `crawler_test.go`、`fixture_test.go`，`migrations` 的 `schema_test.go`、`notification_schema_test.go`，`bodyshapegen/generate_test.go`。
- 只看了测试名与子测试清单：`outbound` 其余 8 份、`linkpreview` 其余 5 份、`migrations` 其余 21 份、`pgtest` 其余 7 份 `*_test.go`、`s3test/service_test.go`、`jobs/registration_test.go`、`postgres/unique_test.go`、`s3fixture` 的 2 份；`outbound/testdata/sources.json` 没有读。

**跟出切片读的**：`bootstrap` 的 `app.go`、`app_serve.go`、`gate.go`、`purge.go`、`job_inserter.go`、`expire_logs.go`；`httpserver/apierrors.go`；`asset/app/cleanup.go`、`cleanup_rows.go` 与 `asset/adapter/river`；各模块的 `adapter/postgres/purge.go`；`archtest` 的 `rules_test.go`、`hostport_copies_test.go`；模块缓存里的 pgx v5.11.0、River v0.47.0、goose v3.28.0 的相关源码。

**跑过的**（都不要 Docker，只用回环地址；探针与 overlay 在 `.superpowers/sdd/final-reviews-1224/tmp/S02/`）

1. `go test -short -p 2 -overlay …/overlay-postgres.json -run TestS02Probe -v ./internal/platform/postgres`：真的 `TxManager` 与 pgx 连一个用 `pgproto3` 写的假服务端（S02-01）。
2. `go test -short -p 2 -overlay …/overlay-outbound.json -run TestS02Probe -v ./internal/platform/outbound`（S02-02）。
3. `go -C server/tools run ./bodyshapegen -config …/testdata/oapi-codegen.yaml -out … tmp/S02/recursive.yaml`（S02-04）。
4. 一段 Python 把 58 个迁移里的外键与索引对了一遍、量了标识符的长度（第 6 节）。

静态扫描里本片的 100 条逐条看过：与下面的发现有关的只有 `tx.go:152` 的 `errorlint`（那个 `%v` 是有意的，见 S02-01）与三段拷贝（S02-06）；其余是测试里的 `usestdlibvars`、`gocognit` 之类，没有真实的代价，不报。

## 2. 结论

这一片是全仓库里做得最扎实的一块：出站的地址策略、事务封装、River 的启停、迁移的命名与外键索引都有出处、有反例测试，职责也切得干净。最要紧的一件是事务封装的一个漏：语句在执行中被取消时 pgx 自己关掉连接，随后的 `ROLLBACK` 必然“失败”，`WithinTx` 就把 `context` 的错误包成了基础设施故障——客户端断开被记成 ERROR 与 500，文件清理的预算到点被当成任务失败，River 的软停认不出被它取消的任务（S02-01，已用探针跑出）。其次是三个少见条件下才显出来的缺陷：出站的连接预算被第一个不通的候选地址吃光（S02-02），库比程序新时什么都不挡（S02-03），`bodyshapegen` 对回指自己的可空 schema 生成错表（S02-04，今天没有命中）。结构上只有清理机制的胶水散在各模块里一处值得动（S02-05）。在这上面继续迭代可以放心；S02-01 建议在第一个带升级的版本之前修掉。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S02-01 | 重要 | 缺陷 | 高 | 事务里的语句在执行中被取消时，`WithinTx` 交回的错误丢掉 `context` 错误的身份，被当成基础设施故障 |
| S02-02 | 一般 | 缺陷 | 高 | 出站的连接预算由全部候选地址共用，第一个地址既不通也不拒绝时，后面的地址拿到的是已到期的 `context` |
| S02-03 | 一般 | 缺陷 | 中 | 库比程序新（只回退了程序）时，启动与 `/readyz` 都放行 |
| S02-04 | 一般 | 缺陷 | 高 | `bodyshapegen` 对经 `anyOf: [X, null]` 指回自己的 schema 生成一个“什么都收”的节点，不报错 |
| S02-05 | 一般 | 架构 | 中 | 清理的机制分在两个平台包里，每张表的胶水在各模块里照抄（37 个方法、两份同样的助手、三份同样的结构体） |
| S02-06 | 轻微 | 清理 | 中 | `hostport.go` 与它的测试在 `pgtest`、`s3test` 各留一份，守卫只比对其中一个文件 |
| S02-07 | 轻微 | 测试 | 高 | 测试的几处小问题：清理的校验分支没有测试、往返测试放在名不副实的文件里并钉着五个数、两处过长的测试函数、一处 18 秒的等待 |
| S02-08 | 轻微 | 清理 | 高 | 几处清理项：`sqlc.yaml` 十份相同的覆盖、清理两个文件没有文档注释、通用的出站客户端里写着“link preview” |

### S02-01 事务里的语句在执行中被取消时，`WithinTx` 丢掉 `context` 错误的身份

- **位置**：`server/internal/platform/postgres/tx.go:148-155`；受影响的读者 `server/internal/platform/httpserver/apierrors.go:186`、`server/internal/modules/asset/app/cleanup.go:132-139`（调用在 `cleanup_rows.go:13`、`:57`）。
- **现状与证据**：
  - `fn` 出错后 `WithinTx` 执行 `ROLLBACK`；`ROLLBACK` 也出错时返回 `fmt.Errorf("roll back transaction after %v: %w", err, rbErr)`——`fn` 的错误只留文字（`tx.go:150-152`）。这是 M2 的裁定：回滚失败是基础设施故障，不让领域错误的答复盖住它。
  - 但语句在**执行中**被取消（`context` 到期或被取消时语句还没答）时，pgx 自己把连接关掉：读失败后 `asyncClose()` 把状态置为 closed（pgx v5.11.0 `pgconn/pgconn.go:1613-1620`），之后 `dbTx.Rollback` 的 `Exec` 在 `lock()` 上得到 `conn closed`（`pgconn.go:829-834`、`tx.go:220-231`）。所以这种情况下 `ROLLBACK` **必然**失败，而事务其实已经随连接结束，没有任何故障。
  - 探针（`tmp/S02/tx_cancel_probe_test.go`，真的 `TxManager` 连假服务端）的输出：
    - 期限：`fn` 的错误 `timeout: context deadline exceeded`（`errors.Is(…, context.DeadlineExceeded)` 为真）→ `WithinTx` 的错误 `roll back transaction after timeout: context deadline exceeded: conn closed`（为假）。
    - 取消：`WithinTx` 的错误 `roll back transaction after context canceled: conn closed`（`errors.Is(…, context.Canceled)` 为假）。
    - 对照：语句发出之前 `context` 已结束时连接不关，`ROLLBACK` 成功，身份保留。
  - `tx_test.go` 只测了“语句做完之后取消”（`:148`、`:210`），没有“语句执行中取消”这一格。
- **触发条件与后果**：
  1. 客户端在事务里的语句执行中断开（刷新、关页、代理超时；等锁或慢查询时窗口最大，用只读快照事务的读同样在内，`bootstrap/app_ports.go:97`）：`apierrors.go:186` 的 `errors.Is(err, context.Canceled)` 不成立，走默认分支，记 ERROR `API handler failed` 并写 500，而不是 DEBUG `client went away` 与 499；调用日志记到的状态也随之是 500（`00059:31` 的注释把 499 留给这种情况；这一句是读代码推的，没有跑）。
  2. 文件清理的预算在 `cleanRow` 的事务语句执行中到点：`sweepError` 的 `errors.Is(err, context.DeadlineExceeded)` 不成立，本该安静让出（`JobSnooze(0)`，不耗次数）的一轮变成任务出错——耗一次尝试、按 River 的退避重排（`asset/adapter/river/output.go:61-80`）。积压越大，预算越常在语句中到点。
  3. River 软停：停机超过 `jobs.shutdown_timeout` 后它取消任务的 `context`，交回 `context.Canceled` 的任务被标成“中断”、不耗次数（River v0.47.0 `internal/jobexecutor/job_executor.go:485-490`、`:557-561`）；此时正在事务语句里的任务交回的是上面那种错误，被当成真的失败，耗一次尝试。
  4. 以后任何在 `WithinTx` 之外判断 `context` 错误的代码都会踩到同一个坑。
- **建议**：`fn` 出错后先看事务的连接是否已关（`tx.Conn().IsClosed()`）：已关就只调一次 `Rollback` 把连接还给池、原样返回 `fn` 的错误；没关才照现在的做法，回滚失败仍是基础设施故障（`pg_terminate_backend` 的那一格 `TestWithinTxReportsAFailedRollback` 不受影响：那时客户端还不知道连接已断）。补一格“语句执行中到期与取消”的测试（真库上用 `pg_sleep` 加短期限）。工作量：小。
- **裁定核对**：M2 设计 §3.6（`M2-design.md:340-344`）与 M2/P1 评审的 M3、F3（`reviews/P1-platform-core-review.md:70`）定下“`ROLLBACK` 本身失败（例如连接断了）是基础设施的故障”；当时举的例子与测试都是“语句做完之后”的情形，没有考虑 pgx 在取消时自己关连接。本条不推翻那条裁定，只把“连接是被取消关掉的”从它里面分出来。

### S02-02 出站的连接预算由全部候选地址共用

- **位置**：`server/internal/platform/outbound/transport.go:26-58`。
- **现状与证据**：`connect` 对一次连接只建一个 `context.WithTimeout(requestContext, timeout)`，依次拨每个候选地址（`:27-35`）。第一个地址既不答也不拒绝（黑洞）时，它的拨号等到这个期限才返回；循环接着拨第二个，用的是同一个已到期的 `context`。探针（`tmp/S02/connect_budget_probe_test.go`）：解析出 `[2606:4700::1111, 1.1.1.1]`，第一个的拨号等到期限，第二个立刻可达——`Get` 在 300 ms 后答 `ErrTimeout`，第二个候选被拨时 `ctx.Err()` 已是 `context deadline exceeded`。现有的测试 `literal_skips_dns_and_fallback_pins` 只覆盖“第一个立刻失败”的回落。
- **触发条件与后果**：运行 nerve 的机器有全局 IPv6 地址而 IPv6 出口不通（配置不全的自托管环境里常见），目标是双栈主机：Go 的解析器把 IPv6 排在前面，链接预览一律失败（`ConnectTimeout` 2 秒全给了第一个地址）；Webhook 更重——`Post` 把整个 10 秒都当连接预算（`post.go:45`），每次投递超时，连续失败到停用。自己固定了地址再拨，等于放弃了 `net.Dialer` 对多地址的分时与 Happy Eyeballs，却没有补上替代。
- **建议**：照 `net.Dialer` 的做法给每个候选分预算（剩余时间除以剩余候选数，设一个下限），或者前一个候选超过一个短的时限（例如 300 ms）没连上就并行拨下一个；策略检查与“只拨检查过的地址”不变。补一格“第一个黑洞、第二个可达”的测试。工作量：小。
- **裁定核对**：查了 M4 设计 §3.11（`M4-design.md:465`、`:1466`：连接 2 秒、整体 5 秒）、M8 设计 §3.5（`M8-design.md:145`：全部候选的检查、固定 IP 拨号）与 P2c spec §2.4；都只规定预算的总量与“每个候选都要被允许”，没有说候选之间怎样分。

### S02-03 库比程序新时，启动与 `/readyz` 都放行

- **位置**：`server/internal/platform/postgres/migrator.go:110-124`（就绪检查接在 `server/internal/bootstrap/app_serve.go:83`）。
- **现状与证据**：`CheckUpToDate` 只问 `provider.HasPending`。goose 的 `UpVersions`（v3.28.0 `internal/gooseutil/resolve.go:19-79`）只看“文件里有、库里没有”的版本；库里有、文件里没有的版本既不算待迁移也不报错。所以旧程序连上迁移到更高版本的库，`HasPending` 答 false，`/readyz` 答 200，启动也没有任何检查。
- **触发条件与后果**：v0.1.0 是第一个发布，今天碰不到；从 v0.1.1 起，升级出问题时只把镜像或程序换回旧版、没有恢复备份（README 写了不支持，但没有任何东西拦）：旧代码在新表结构上照常读写。轻的是新加的非空列让旧的 `INSERT` 一直 500；重的是新版加的表不在旧程序的删除与清理目录里，连带的软删漏掉它们，留下孤行。
- **建议**：`CheckUpToDate` 里再比一次 `provider.GetVersions`（goose `provider.go:178-180` 给出库的最高版本与文件的最高版本）：库更高时返回一个新的错误（例如 `ErrDatabaseNewer`），`/readyz` 不就绪；更稳的是 `serve` 启动时直接拒绝。十几行加一格测试（`migrator_test.go` 的 `sampleMigrations` 去掉一个文件即可造出这种库）。工作量：小。
- **裁定核对**：M8 设计（`M8-design.md:323`）、P7b spec（`specs/P7b-deploy.md:91`、R10）与 README:256 都写“不支持降级：goose 看不出库比程序新，回退靠恢复备份”。这是有意的取舍；本条的新理由是它的前提只对 goose 的默认行为成立——`GetVersions` 现成地给出两个数，守卫的代价很小，而没有守卫时“不支持”只是一句文档。

### S02-04 `bodyshapegen` 对经 `anyOf: [X, null]` 指回自己的 schema 生成错误的节点

- **位置**：`server/tools/bodyshapegen/generate.go:134-136`（先占位）、`:199-223`（`addNullable`）。
- **现状与证据**：`add` 为了支持自引用，先放一个零值的 `node{}` 占位，子节点建完才写回（`:134-136`、`:193`）。`addNullable` 对 `anyOf` 的另一支调 `g.add`，拿到编号后立刻 `n := g.nodes[x]` 复制（`:212-216`）；这一支若正是还在建的祖先，复制到的是占位的零值：`types` 为空、`extra` 与 `items` 都是 0（节点 0 的编号，不是 `open`）。实际跑 `tmp/S02/recursive.yaml`（`Node.parent: anyOf [Node, null]`），生成器以 0 退出，`parent` 的节点是 `{Types: bodyshape.Any, Extra: 0, Items: 0}`——任何 JSON 类型都收；不经 `anyOf` 的自引用（同一份里的 `children: array of Node`）是对的。
- **触发条件与后果**：今天没有命中——十一份 `bodyshape.gen.go` 里没有这种节点（`grep 'Types: bodyshape.Any, Extra: [0-9]'` 为 0）。第一个带“可空的自引用”的请求体出现时，结构检查对那个字段形同虚设，错的值漏到生成的解码器，客户端得到笼统的 400 而不是逐字段的问题；`make gen-check` 不会红，因为输出稳定。M2 设计说的是“生成器遇到不支持的写法时失败并说明原因，不会悄悄放过”，这一处恰恰是悄悄放过。
- **建议**：`addNullable` 里发现另一支还在建（记一个“在建”的集合，或 `add` 返回是否占位）时报错失败，与 `allOf`、`oneOf` 的处理一致；要支持就改成让可空节点引用 `X` 的编号而不是复制它。testdata 加这一格。工作量：小。
- **裁定核对**：M2 设计 §3.11（`M2-design.md:511`、`:2200`）预见过递归的请求体 schema（那时按表检查要改成一遍读完），并要求不支持的写法让生成失败；没有裁定这一种写法。

### S02-05 清理的机制分在两个平台包里，每张表的胶水在各模块里照抄

- **位置**：`server/internal/platform/purge/purge.go:19-45`、`:63-90`；`server/internal/platform/postgres/protected_purge.go:14-24`、`:42-46`；各模块的 `adapter/postgres/purge.go`（identity 1、workspace 4、project 5、issue 16、planning 6、navigation 3、notification 1、webhook 1 个方法）与 `purge_queries.go`（workspace、project、issue）。
- **现状与证据**：M8/P2a 把分页器搬进了 `platform/purge`，但“一页一条语句”的胶水留在各模块：
  - 37 个 `Purge<表>` 方法形状相同（校验批量、调生成的查询、把行换成 `purge.Page`）；planning 与 navigation 各自写了一个一样的 `purgePage` 助手，其余模块逐个内联。
  - 批量的上下限校验同一句话出现在 26 处（`purge.go:65`、`protected_purge.go:44`、各适配器 24 处）；经 `Purger.Page` 进来时后面 25 处都走不到。
  - `protectedPurgeQueries` 在三个模块里逐字相同；`postgres.PurgePage` 与 `purge.Page` 是同形的两个类型，12 处 `purge.Page(page)` 互转。
  - 一张表“受保护”要写两处：步骤表里的 `Protected: true` 与实现里调 `PurgeProtected`，靠 `bootstrap` 的目录测试对账。
  - `Purger.Page` 先校验步骤交回的进度、后看错误（`purge.go:86-95`）：步骤若在出错时交回零值的 `Page`，真正的错误会被 `invalid purge progress` 盖掉。今天每个适配器出错时都交回 `Page{After: b.After}`，没有触发。
- **代价**：下一次加一张要清理的表，要在模块里再抄一个十行的方法（issue 里是第 17 份）；改清理的协议（例如给 `Page` 加一个字段、改批量的上限）要动两个同形的类型、三份结构体与三十多个方法；新模块的作者要么再抄一份 `purgePage`，要么内联。
- **建议**：把 `PurgeProtected`、`ProtectedForeignKey` 搬进 `platform/purge`（它只用 `pgconn.PgError`，引的是 pgx 而不是 `platform/postgres`，不违反平台包互不引用的规则），删掉 `postgres.PurgePage`；`purge` 提供两个构造函数——`purge.Statement(table, func(ctx, cutoff, after, limit) (scanned, deleted, last, err))` 与 `purge.Protected(table, queries, refs)`（由它置 `Protected`）——校验只在 `Purger.Page` 一处；`Purger.Page` 出错时把步骤的错误与进度的错误 `errors.Join`。工作量：中（八个模块的适配器随之变薄，行为不变）。
- **裁定核对**：P2a spec（`specs/P2a-events.md:96` 起）把那次搬移定为纯搬移，并登记“`postgres.PurgePage` 与 `purge.Page` 同形而不并，属已知（re-104 o2）”，理由是平台包之间不许互引、`purge` 只引标准库。本条的新理由：受保护的清理并不需要 `platform/postgres` 的任何东西，搬到 `purge` 里只多引一个第三方包，那条规则挡不住；适配器的胶水那次没有碰，不在已知之列。跨模块的部分请 S16 一并看。

### S02-06 `hostport.go` 与它的测试在 `pgtest`、`s3test` 各留一份

- **位置**：`server/internal/platform/postgres/pgtest/hostport.go`、`server/internal/platform/s3test/hostport.go`（各 148 行，差三行）；两份 `hostport_test.go`（225 与 223 行）；守卫 `server/internal/archtest/hostport_copies_test.go:25`。
- **现状与证据**：两份 `hostport.go` 除包名、一行导入与容器类型外逐字相同，由 `TestHostPortCopiesAreTheSame` 比对；两份测试也基本相同（差十来行夹具的文字），**不在比对之内**。
- **代价**：改选口或认拒绝文字的逻辑要改两处源码、两处测试；测试那一半走样了没有东西报红。合计约 370 行重复加一个专门的守卫。
- **建议**：合并。新建一个只给测试用的包放这 148 行（`startPublished` 对容器类型用泛型，约束是带 `Terminate` 的接口），在 `platformPackagesAreIndependent` 里像 `config` 那样点名放行，并把它加进 `testHelpersOnlyInTests`；删掉一份源码、一份测试与那个守卫。工作量：小。
- **裁定核对**：M8/P1a spec §2.5 与 R6（`specs/P1a-flaky-tests-guards.md:85`、`:173`）明确裁定“不合成一个共用的包……副本是这条规则的代价”，并用守卫防走样。本条认为这条裁定可以重开：那条规则要防的是生产的平台包相互耦合，两个只许测试导入的支撑包共用一个同样只许测试导入的助手，不在它要防的范围里；规则本身已有 `config` 的例外。不重开也不影响发布。

### S02-07 测试的几处小问题

- **位置与现状**：
  1. `purge/purge.go:87-90` 的五个进度校验与 `postgres/protected_purge.go:57-65` 的两个候选校验没有任何测试走到（全仓库 `grep` 这三句错误文字只有定义处）。
  2. 全部迁移的往返测试 `TestMigrationsGoUpDownAndUpAgain` 放在 `migrations/trigram_schema_test.go`，从文件名找不到；它与 `purge_indexes_test.go` 钉着五个数（`:44` 与 `:106` 的 59、`:84` 的 59 与 29、`:96` 的 28、`purge_indexes_test.go:40` 的 38），每加一个迁移要改三四处。
  3. `outbound/client_test.go:23-204` 的 `TestOutboundLimitsAndHeaders` 与 `deadline_test.go:16` 的 `TestOutboundDeadlines` 各把七八组不相干的格子放在一个函数里（扫描的认知复杂度 109、85），`-run` 选不到单组，失败时要在两百行里找。
  4. `jobs/queues_test.go:108-124` 的 `assertHeld` 每次等 1.5 秒，一个子测试六次、两个子测试共约 18 秒。
- **代价**：都是读与改时的小摩擦；第 1 条是真的漏测，但被挡的是“适配器写错”这类内部错误。
- **建议**：第 1 条各补一个表驱动的小测试；第 2 条把往返测试移到 `roundtrip_test.go`，迁移的个数从 `migrations.FS()` 数出来，只留“第 29 个是 trigram”这一个有意义的边界；第 3 条按组拆成顶层测试；第 4 条给两个队列配短的 `PollIntervals`（`Config` 已有这个口）再缩短等待。工作量：小。
- **裁定核对**：没有相关裁定。

### S02-08 几处清理项

- **位置与现状**：
  1. `server/sqlc.yaml`：十个条目各带一份相同的 `overrides`（uuid 与 timestamptz 四条，issue、planning 多 date 两条），占 275 行里的一百多行；加一个模块要再抄一份。
  2. `platform/purge/purge.go` 与 `platform/postgres/protected_purge.go`：导出的类型与函数（`Batch`、`Cursor`、`Page`、`Progress`、`Purger`、`New`、`PurgePage`、`PurgeQueries`、`ProtectedForeignKey`）大多没有文档注释，方法挤在一行，与平台其余文件的写法差得多；`purge.go` 的包注释仍写“七个模块”，现在是八个（多了 webhook，`webhook/module.go:104`）。
  3. `outbound/client.go:89`：通用的出站客户端把 User-Agent 写死成 `Nerve/<版本> (+link preview)`，Webhook 的实例建的是同一个 `Client`；将来有第二个用 `Get` 的调用方时这个名字是错的。
- **建议**：第 1 条用 YAML 锚点或 sqlc 的顶层 `overrides` 收成一份（后者要先确认所用的 sqlc 版本支持）；第 2 条随 S02-05 一起补；第 3 条把后缀改成 `Options` 的一个字段。工作量：小。
- **裁定核对**：没有相关裁定。

## 4. 架构与 SOLID

**职责与边界**。五个平台包各管一件事，互不引用：`postgres`（池、事务、迁移、约束错误的识别）、`jobs`（River 的启停与登记）、`outbound`（地址策略与固定拨号）、`purge`（分页的清理）、`linkpreview`（预览的抓取，挂在 `outbound` 之下）。平台不认识任何模块：`linkpreview` 交回自己的 `Metadata`，由 `bootstrap` 换成 `shared.LinkMetadata`；任务的投递在 `bootstrap/job_inserter.go` 一处把事务上下文与 River 接起来，`jobs.Inserter` 只收 `pgx.Tx`。依赖方向是对的。

**值得保留的做法**

- `TxManager` 按结构满足 `shared.TxManager`，平台不引 `shared`；`DB(ctx, pool)` 让仓储不必知道自己在不在事务里；`BeforeCommit` 把“事务里只做一次、放在最后”的工作收成一个窄的钩子，而不是让各模块自己排次序。
- `outbound` 把依赖（解析器、拨号、接口地址、根证书）收在一个未导出的 `dependencies` 里，生产只有 `New` 一条路；策略是值类型、构造时复制输入；`fixedDeny` 与 IANA 的表分开，各有出处，IANA 的表有快照测试对账。
- `jobs.Register[T]` 把 kind、队列与 worker 绑在同一个类型参数上，模块没法把元数据与 worker 分开给；`registerJobs` 把“队列没配置”“周期任务没有 worker”“投递的 kind 没有 worker”都变成启动时的错误。
- 迁移：每个文件属于一个模块，`sqlc.yaml` 按模块限定 `schema`，查询碰到别的模块的表在生成时就报错；约束与索引全部显式命名并由目录测试钉住；每条会连带的外键都有不带条件的索引。

**扩展点的代价**

- 加一个队列：`config`（字段、校验、默认值）与 `bootstrap/app_serve.go:59` 各一处，平台不用动；队列名 `"periodic"` 以字面量出现在五个模块与 `bootstrap` 的八处，没有常量，但写错会在启动时被 `registerJobs` 拒掉（worker 与周期任务两种；投递时在 `InsertOpts` 里另写队列的不在检查之内，今天没有这样写的）。
- 加一张要清理的表：见 S02-05。
- 给工作项列表加一个显示属性或筛选键：四张表（`project_user_properties`、`cycle_user_properties`、`module_user_properties`、`issue_views`）的 CHECK 各写着完整的键集（`00045:15-25`、`00046:40-46`、`00047:40-46`、`00052:39-43`；筛选的键集四处还各不相同），一条迁移要改四张表的 CHECK、三个 DEFAULT 并回填，Down 同样。这是两条裁定叠出来的价（M2 设计 §3.13 `M2-design.md:646` 的“JSON 列用 CHECK 保证键的集合”，与迁移按模块归属）；应用一侧的词汇是 `shared` 里的一个结构体（`shared/list_settings.go`），漏改某张表时那一页的保存应当会在集成测试里被 CHECK 拒掉（没有逐个核对这四页的写测试）。没有更小的改法，不作为发现，记在这里供以后加属性的人预估工作量。
- `linkpreview.Metadata` 是 `map[string]*string`，五个键以字面量写在 `crawler.go`，又在 `issue_links`、`module_links` 的 CHECK 里各写一遍（`00027:11`、`00042:15`）；改成结构体能让编译器管住键名，属于顺手可做的事。

**过度设计**：没有看到。`jobs` 的 `client` 接口只有两个方法，是 `Runner` 的测试替身用的；`purge.Step` 是函数值而不是接口；`outbound` 没有为“将来的协议”留口。

## 5. 测试

**总体**：这一片的测试是按行为写的，质量高。

- `pgtest` 是全仓库集成测试的地基：每个测试一个从模板复制的库；`WaitForLockWait*` 一族用 `pg_stat_activity` 与 `pg_locks` 等“对方确实在等锁”，而不是 `sleep`；每个探针的适用范围与看不到的情形都写在注释里，并各有自己的测试。
- `outbound` 的测试全部经注入的解析器与拨号器，不碰真实网络；“应当被拒的地址一旦被拨就会到达一个替身”的夹具（`post_test.go` 的 victim）让“没有拨”成为可断言的事实；DNS 改指、每一跳重查、映射地址、长主机名、32 KiB 的响应头、截断的回答体都有格子。
- `jobs` 的 `Runner` 用假的 client 测启停的每个时序（启动失败重试、启动中停机、卡住的启动、停机不取消 River 的上下文），另有真库上的队列隔离测试。
- `migrations` 的测试对每张表钉住列、索引的定义与约束的接受和拒绝；这等于把 DDL 再写一遍，改表结构要同时改两三处清单，但按名字映射错误与按名字删约束都靠它，是值得的复式记账。全部迁移的 Up、逐个 Down、再 Up 有测试。

**缺的**

- `WithinTx` 在“语句执行中被取消”这一格（S02-01）；这是事务封装最常见的失败路径之一。
- 出站“第一个候选黑洞”这一格（S02-02）。
- `Migrator` 在“库比程序新”这一格（S02-03）。
- 清理的校验分支（S02-07 第 1 条）。

**脆或费时的**：见 S02-07。另外本片依赖 Docker 的测试在 `-short` 下整体跳过，本次没有运行它们，只读了代码。

## 6. 核过、没有问题的

**出站（SSRF）**

- DNS 重绑定：解析发生在拨号时（`transport.go:22`），每个候选先过策略再拨，拨的是 IP 字面量（`:31`），不会再解析；`Admit` 与 `Post` 之间改指由 `TestPostRefusesBeforeConnecting/dns_rebinding` 守住。
- 重定向：用 `transport.RoundTrip` 而不是 `http.Client`，不会自动跟随；每一跳重新 `parseTarget`、新建 transport、重新解析与检查，至多 5 跳；`Post` 不跟随。
- IPv4 映射与内嵌地址：解析得到的映射地址先 `Unmap` 再判再拨；URL 里的映射字面量被 `::ffff:0:0/96` 挡住，即使 allow 放行了外层，内嵌的 IPv4 仍按不带 allow 的规则再查一遍（`policy.go:73-92`）；NAT64、6to4、Teredo 同样解出内嵌地址；固定拒绝表先于任何 allow。
- 八进制、十进制写法的 IP（`0177.0.0.1`、`2130706433`）不是 `netip` 认的字面量，会走解析器；无论解析器答什么，判的是解析结果，回环地址照样被拒。
- 代理：`Proxy: nil`，不读环境变量。HTTP/2：自定义了 `DialTLSContext` 且没有 `ForceAttemptHTTP2`，不会协商。
- 响应体与解压炸弹：`Get` 读的是 transport 透明解压之后的流，`LimitReader(MaxBytes+1)` 限的是解压后的字节；`Post` 关掉压缩、只留 4 KiB；响应头 32 KiB；整体期限覆盖读体。
- 带凭据的 URL、zone、非数字端口、超过 1024 字节的主机名都在任何解析之前被拒。

**事务**

- `COMMIT` 与 `ROLLBACK` 在 `context.WithoutCancel` 加 `commitTimeout` 下执行；panic 的路径先回滚再让 panic 继续；`lock_timeout` 与 `BEGIN` 在同一个往返里用 `SET LOCAL` 设，事务结束后连接回到默认值（有测试）。
- 嵌套的 `WithinTx` 直接并入外层、不改隔离级别也不设自己的 `lock_timeout`：注释写明，`TestReadOnlySnapshotNestedInWriteKeepsWriteTransaction` 钉住；它对调用方的含义放在跨切片的线索里。

**任务**

- `Runner.started` 与 `release` 在后台协程里写、在 `Stop` 里读，中间隔着 `close(r.done)` 与 `<-r.done`，没有数据竞争。
- `Stop` 的预算是 `shutdown_timeout` 加 1 秒；River v0.47.0 配了 `SoftStopTimeout` 时由它自己在到点后取消任务的上下文（读了 `client.go:1143-1226`），与 `Runner` 的注释一致。
- 启动失败（库不可达、River 的表还没迁移）时退避重试，不挡 HTTP 的启动。

**清理**

- 游标只进不退；受保护的行被外键挡住时逐个重试并记 `Blocked`，游标越过它，下一轮从头再试；整批失败的语句在池上自动回滚，逐个成功的各自提交；各模块的步骤都在池上执行（`gen.New(s.pool)`），不会把调用方的事务带进来。

**迁移**

- 可逆性：`TestMigrationsGoUpDownAndUpAgain` 在空库上 Up 59 个、逐个 Down 到空、再 Up；带回填或改约束的迁移（`00038`、`00045`、`00051`、`00057`、`00058` 等）另有“迁到前一版、写入数据、再迁这一版、再 Down”的测试（读了 `attachment_display_test.go` 的前半，其余只看了结构）。
- 外键的索引：脚本对过，指向 `users` 之外的每条外键（连带、置空、NO ACTION）在引用列上都有不带条件、以它开头的索引。指向 `users` 的 96 条没有（`created_by_id`、`updated_by_id` 等）：M4 设计 §4 开头（`M4-design.md:883`）与各迁移的注释写明“v0 不物理删除账户，不触发”。以后做物理删除账户时这是要先还的账。
- 标识符长度：手写迁移里没有超过 63 字节的名字（`00054` 的注释说明了为什么缩写）。
- 锁表：所有 `CREATE INDEX` 都不带 `CONCURRENTLY`，`00038`、`00045` 在一个事务里改约束并回填。README 的升级步骤是停机迁移（停 → 换程序 → `migrate up` → 起），支持的部署是一个进程连一个库，prod 默认不在启动时迁移；所以不存在在线加锁与并发迁移的问题。以后要做不停机升级时再定约定。
- 主要查询的索引：列表的排序用不上索引是 M4 设计 §3.16 的明示取舍（一个项目约 2 万个工作项为目标，更大的交 M8，`M4-design.md:639-642`），不重复报；通知、收藏、最近访问、调用日志、Webhook 记录的列表与清理，照迁移里的注释各有对着查询建的索引；没有逐条对着各模块的 SQL 核。
- River 的迁移（`00005`）是锁定版本的命令行导出的原文，Up、Down 各包在一对 `StatementBegin/End` 里；升级 River 时另写迁移的做法写在文件头。

**工具**

- `s3fixture` 只接受 `http://127.0.0.1:<端口>` 的端点与 `nerve-e2e-<32 位十六进制>` 的桶名，10 秒的总期限，不可能被指到生产的存储上。
- `bodyshapegen` 对 `allOf`、`oneOf`、`not`、OpenAPI 3.0 的 `nullable`、`x-go-type`、类型映射之外的数字格式都失败并说明原因；节点编号按排序后的次序生成，输出稳定。

## 7. 复核

复核者没有看过审查过程。重要 1 条逐条核；一般 4 条（S02-02 至 S02-05）全核；轻微 3 条（S02-06 至 S02-08）照准则不核，下表不列。每条先只看位置、从代码推一遍，再对照审查者的说法。

**跑过的**（都不要 Docker，只用回环地址；都加了 `-count=1`，不取缓存的结果）

1. `go test -count=1 -short -p 2 -overlay …/tmp/S02/overlay-postgres.json -run TestS02Probe -v ./internal/platform/postgres`：先读过审查者的探针（真的 `TxManager` 与 pgx，假的只是服务端），再重跑。
2. `go test -count=1 -short -p 2 -overlay …/tmp/S02/overlay-outbound.json -run TestS02Probe -v ./internal/platform/outbound`。
3. `go -C server/tools run ./bodyshapegen -config …/testdata/oapi-codegen.yaml -out …/tmp/S02-verify/recursive.gen.go …/tmp/S02/recursive.yaml`，输出放在 `.superpowers/sdd/final-reviews-1224/tmp/S02-verify/`。
4. `go test -count=1 -short -p 2 -overlay …/tmp/S02-verify/overlay-bodyshape.json -run TestS02Verify -v ./internal/platform/httpserver/bodyshape`：把第 3 步生成的表原样交给真的 `Table.Check`，看它对几种请求体怎么答（S02-04）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S02-01 | 成立 | 重要 | 跑 | 重跑探针得到同样的两行：`roll back transaction after timeout: context deadline exceeded: conn closed` 与 `roll back transaction after context canceled: conn closed`，`errors.Is` 都为假；对照格保留身份。三条后果逐条读过都成立，没有找到上游的挡与相关裁定。详见下 |
| S02-02 | 成立 | 一般 | 跑 | 重跑探针：第二个候选被拨时 `ctx.Err()` 已是 `context deadline exceeded`，`Get` 在 300 ms 后答 `ErrTimeout`。触发面比原文写的窄，级别不变。详见下 |
| S02-03 | 成立 | 一般 | 读 | goose 的 `hasPending` 与 `UpVersions` 照原文所说；`CheckUpToDate` 是全仓库唯一的检查。它是一条写明了的裁定的重开，不是没人知道的缺陷。详见下 |
| S02-04 | 成立 | 一般 | 跑 | 生成器以 0 退出，`parent` 的节点是 `{Types: bodyshape.Any, Extra: 0, Items: 0}`。后果要改写：不只是“什么都收”，合法的非空对象反而被拒。详见下 |
| S02-05 | 成立 | 一般 | 读 | 原文的数逐个数过，都对；已知项（re-104 o2）只盖住两个同形的类型，不盖适配器的胶水。详见下 |

### S02-01

- **机制**（自己推的，与原文一致）：`NewPool` 没有设 `BuildContextWatcherHandler`（`server/internal/platform/postgres/pool.go:30-44`），用的是 pgx 默认的做法——`context` 结束时读失败，`ResultReader.receiveMessage` 与 `MultiResultReader.receiveMessage` 调 `asyncClose()`（pgx v5.11.0 `pgconn/pgconn.go:1929-1933`、`:1613-1620`）；之后 `dbTx.Rollback` 的 `Exec`（pgx `tx.go:220-231`）在 `lock()` 上得到 `conn closed`（`pgconn.go:829-834`）；`tx.go:152` 用 `%v` 包 `fn` 的错误。
- **试着推翻而没有推翻的**：`deadline` 中间件只加期限、不摘掉取消（`httpserver/api.go:174-180`）；全仓库写 499 的只有 `apierrors.go:186-188` 一处；M2 设计 §3.6（`M2-design.md:340-344`）列的测试只有“语句做完之后取消”与“语句失败之后取消”两格，`tx_test.go:148`、`:210` 正是这两格，没有“执行中取消”；`docs/v0` 里没有提到 pgx 在取消时自己关连接。
- **后果**：
  1. 成立。经只读快照事务的读也在内，而它是六个模块的读的走法（`bootstrap/app_modules.go:66`、`:79`、`:102`、`:108`、`:125`、`:202`），所以列表请求被客户端放弃时多半记 ERROR。调用日志只记写（`migrations/sql/00059_audit_api_activity_logs.sql:28`），“记成 500 而不是 499”只发生在写上。客户端已经走了，看不到那个 500；事务随连接结束，数据没有问题。
  2. 成立，位置比原文多两处：`asset/app/cleanup_inventory.go:80`（清点一段每页一次 `WithinTx`）与 `asset/app/delete_rows.go:66-84`（`DeleteScope` 同一个 `sweepError`）。预算是 1 到 30 秒（`platform/config/files.go:75`）。`finishSweep` 先记进度再交回错误（`asset/adapter/river/output.go:72-77`），进度不丢，丢的是一次尝试与退避的等待。
  3. 成立。`isSoftStopCancelError` 要 `errors.Is(err, context.Canceled)`（River v0.47.0 `internal/jobexecutor/job_executor.go:557-561`），`jobs.go:85` 设了 `SoftStopTimeout`，这条路是通的。
  - 原文没列的同根因读者：`asset/adapter/http/transfer.go:108` 把 `context.DeadlineExceeded` 答成 408 `asset.transfer_timeout`；传输预算在事务语句执行中到点时会落到默认分支答 500（只读了代码，没有跑）。
  - 核过不受影响的：`bootstrap/purge.go:84` 与 `bootstrap/expire_logs.go:107` 是同样的判断，但它们的语句都在池上跑、不经 `WithinTx`（`protected_purge.go:39-41`，webhook 与 audit 的 `ExpireLogs`）。
- **级别**：维持重要，在这一级里偏轻。偏轻是因为没有数据后果，害处只是错分（ERROR 日志、日志与调用日志里的 500、任务多耗一次尝试）；不降是因为触发条件是寻常的事（客户端在事务语句执行中断开），而 ERROR `API handler failed` 正是运维用来发现真故障的信号。

### S02-02

- 机制照原文（`outbound/transport.go:27-35`，`post.go:45` 把整个 10 秒当连接预算）。放弃掉的是 `net.Dialer` 对多地址的分时（Go 1.26.2 `net/dial.go:729-751` 的 `partialDeadline`）与 Happy Eyeballs。
- **触发面要收窄**：发布物是 `CGO_ENABLED=0`，用 Go 自己的解析器，它按 RFC 6724 排序，机器没有可用的 IPv6 源地址时 IPv6 排在后面（`net/addrselect.go` 的规则 1）。随仓库的 `deploy/compose.yaml` 没有配 IPv6 网络，容器默认只有 IPv4，照 README 用 compose 部署时这一条碰不到；碰得到的是直接跑程序、宿主机 IPv6 半通的环境，或者目标有多个地址而第一个是黑洞。所以“一般”合适，不该更高。没有相关裁定（查了 `docs/v0` 里的“候选”“预算”“黑洞”）。

### S02-03

- 读 goose v3.28.0 `provider.go:545-589` 与 `internal/gooseutil/resolve.go:19-79`：文件 1–59、库 0–60 时没有缺的也没有新的，`HasPending` 答 false。`CheckUpToDate` 之外没有别的版本检查（全仓库 `grep` 只有 `bootstrap/app_serve.go:83` 一处调用）。没有跑：要真的 PostgreSQL。
- **裁定在**，而且 README:256 把这个行为直接写给了使用者（“旧程序连上升级过的库照样起来”），`M8-design.md:323` 与 `specs/P7b-deploy.md:91` 同。原文引了出处并给了新的理由，照准则第 6 节可以报；新的理由属实——`GetVersions`、`GetDBVersion` 在 `provider.go:178`、`:185`，裁定里“goose 看不出”这个前提不成立。
- 后果里“新版加的表不在旧程序的清理目录里”之类取决于以后的迁移写什么，是推想；v0.1.0 碰不到。结论：成立，级别不变，但它该作为“请负责人决定要不要重开那条裁定、加一个十几行的守卫”交上去，而不是当作默认要修的缺陷。

### S02-04

- 重跑的输出：节点 0 是 `Node`，节点 3（`parent`）是 `{Types: bodyshape.Any, Extra: 0, Items: 0}`。十一份 `bodyshape.gen.go` 里今天没有命中（`grep -E 'Types: bodyshape.Any, Extra: [0-9]'` 为 0）。
- **后果要改写**：`Extra: 0` 不是 `Open`（-2），运行时 `n.Extra >= 0` 就拿未声明的属性去对节点 0（`httpserver/bodyshape/bodyshape.go:236-237`）。第 4 步跑出来的：合法的 `parent: {"name": "p"}` 被拒（`has the wrong type or format`，字符串对不上要求是对象的节点 0），答 400；`parent: 5`、`parent: "oops"` 与 `parent: {"bogus": {"name": "x"}}` 都放过；`parent: null` 与不经 `anyOf` 的 `children` 是对的。也就是说这张错表既放过错的、也拒掉对的。后一半让它在第一个送非空值的测试里就显形，悄悄上线的可能比原文写的小；但生成器以 0 退出、交出错表这一点不变，仍与 M2 设计 `M2-design.md:533` 的“遇到其他写法生成失败”相悖。级别维持一般（今天没有命中的潜在缺陷）。

### S02-05

- 数过：`Purge<表>` 方法 identity 1、workspace 4、project 5、issue 16、planning 6、navigation 3、notification 1、webhook 1，共 37；批量上限那句话 26 处（适配器 24、平台 2）；`purge.Page(` 互转 12 处；`protectedPurgeQueries` 三份逐字相同（workspace、project、issue 的 `purge_queries.go:10-20`）；planning 与 navigation 的 `purgePage` 逐字相同。`purge.go:86-95` 确是先校验进度、后看错误；今天各适配器与 `PurgeProtected` 出错时都交回 `After` 不变的页，盖不到。
- 代价照原文的场景数：加一张要清理的表是一个十行上下的方法、一个步骤条目与 SQL；改 `Page` 的形状或批量上限要动两个类型与 26 处校验。代价是真的，单次不大，“一般”合适。
- 裁定：`specs/P2a-events.md:98` 登记的已知项只是 `postgres.PurgePage` 与 `purge.Page` 同形而不并；原文对它给了新的理由（`protected_purge.go` 只引 `pgconn`，搬进 `platform/purge` 不触平台包互不引用的规则），属实。适配器的胶水不在已知之列。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的重要或阻塞级缺陷；上面 S02-01 多出的三处位置与 S02-04 改写的后果都属于原有的发现，不另编号。
