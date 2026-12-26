# S03 组装根、archtest、实例与审计

## 1. 范围与读法

被审的树：`6aa1afaa`（工作区 HEAD `82d0d096a` 只多一个文档提交，`git diff 6aa1afaa HEAD -- server api` 为空）。

- **源码 61 个文件、5549 行，全读**：`server/internal/bootstrap` 39 个文件 3891 行，`modules/audit` 11 个文件 1037 行，`modules/instance` 11 个文件 621 行。只有 `instance/domain/timezones.go:19-145` 的时区表（数据）略看。
- **测试 33 个文件、4163 行，读了约六成**：
  - `archtest` 13 个文件：规则与守卫的 11 个全读（`rules`、`rules_cases`、`deps`、`repo`、`binary`、`composition`、`purity`、`generated`、`hostport_copies`、`sqlc`、`rawsql`）；`sqlc_cases_test.go`、`rawsql_cases_test.go` 各读前 60 行与用例名。
  - `audit` 9 个文件：`app/fakes_test.go`、`app/record_call_test.go` 全读，`app/writer_test.go` 前 200 行与其余用例的说明，`app/writer_stop_test.go` 前 60 行，`adapter/postgres/calls_test.go` 约 180 行（夹具、写入、索引计划），`adapter/http/handler_test.go` 约 70 行；`list_calls_test.go`、`writer_reason_test.go`、`domain/call_test.go` 只看了用例名。
  - `instance` 11 个文件：`module_test.go`、`main_test.go`、`get_info_test.go`、`source_url_test.go` 全读，`handler_test.go` 前 60 行；其余 6 个小文件没读。
- **跟出切片看过的**（只为判断本片的路径，发现不记在这里）：`platform/jobs/jobs.go`、`registration.go`、`inserter.go`，`platform/httpserver/calls.go`、`server.go:58-113`、`middleware.go` 的请求 id，`platform/purge/purge.go`，`platform/gate/gate.go:60-87`，`shared/events.go`，迁移 `00059`，`configs/config.yaml` 的 `cleanup`、`files`、`audit`，River v0.47.0 的 `internal/jobexecutor/job_executor.go:395-475`，`bootstrap` 的几份测试（`purge_catalog_test.go`、`purge_runtime_test.go`、`app_serve_test.go` 的开头，只为确认有没有守卫；bootstrap 的测试归 S32）。
- **跑过的**：`go test -short -p 2 -count=1 ./internal/archtest`（22 个测试全过，约 2 秒）；`go test -short -p 2 -count=1 -run TestNoSuchTestXYZ ./internal/bootstrap`（只编译、不跑任何测试，2.4 秒）；几条 `go list` 取导入图。没有起容器，没有写探针文件。
- 静态扫描的线索：`findings.tsv` 里本片源码 15 条（`gocognit` 3、`gosec` 5、`prealloc` 3、`containedctx` 2、`contextcheck` 1、`exhaustive` 1），逐条看过，都没有真实代价（见第 6 节）；`clones.txt` 里本片没有源码的拷贝段。

## 2. 结论

这一片的质量是好的：没有发现阻塞或重要级别的问题。组装根的接线清楚（两段构造、失败即收、启停次序与 README 逐句对得上），`audit` 的批量写入是全片写得最严谨的一块（丢弃有界、有计数、停机有期限、请求路径不碰库），`archtest` 的规则与总体设计 6.3 一致，而且每条规则都有“会红”与“不该红”的合成用例和防空转的检查。

最要紧的三件事都是“一般”：清理任务 `cleanup.purge_deleted` 失败时没有 ERROR、游标不兼容时要等约 20 天才自愈（同包的 `cleanup.expire_logs` 已按同样的理由修过）；`archtest` 的“不许手写 SQL”只查 `internal/modules`，握着连接池、正好是两个模块的数据相遇之处的 `bootstrap` 不在其内；模块清单在 `bootstrap` 里手写十处、接线的次序靠 `wiring` 的字段与注释维持。

`bootstrap` 有没有变成上帝包：3891 行里约 28% 是真正的接线，38% 是跨模块的类型转换，17% 是自带逻辑的机制（事件分发、清理与到期两个用例、闸门），其余是命令行与两处按种类分派的适配器。每一块放在这里都有成文的裁定，目前还撑得住；但“只有组装根能导入模块”的规则决定了一切跨模块的东西只能落在这里，它只会变大。可以放心在上面迭代，建议在加下一个模块之前先做 S03-03。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S03-01 | 一般 | 缺陷 | 中 | 清理任务 `cleanup.purge_deleted` 失败时只有 River 的 INFO，游标不兼容时每次都失败、约 20 天后才重来 |
| S03-02 | 一般 | 架构 | 高 | `archtest` 的手写 SQL 规则不含 `bootstrap`：在组装根里联表两个模块的表，所有规则都不会红 |
| S03-03 | 一般 | SOLID | 中 | 模块清单在 `bootstrap` 里手写十处，接线的次序靠 `wiring` 的字段与注释；加一个模块要动 6 个文件 |
| S03-04 | 轻微 | 清理 | 高 | `bootstrap` 的可读性与一致性：最要紧的接线写成三五百字符的单行、同一个适配器的方法散在文件各处、重复的转换、不准的注释、对模块内层包的导入不一致 |

### S03-01 清理任务失败时只有 INFO，游标不兼容时约 20 天后才重来

- **位置**：`server/internal/bootstrap/purge_worker.go:23-55`（`Work`）、`:59-70`（`purgeJob`）；`purge_cursor.go:13-45`；`purge.go:101-110`；对照 `expire_logs.go:144-150`、`:166-176`。
- **现状与证据**：
  - `purgeWorker` 没有 logger，`Work` 把错误原样交回 River（`purge_worker.go:26、31、43、46、49`）。River v0.47.0 对任务的错只记 INFO（`internal/jobexecutor/job_executor.go:466-474`：`Job errored; retrying`，最后一次也是 INFO），`platform/jobs/jobs.go:78-86` 没有配 `ErrorHandler`。
  - `purgeJob` 没有设 `MaxAttempts`，用 River 默认的 25 次、间隔按 attempt⁴ 秒增长（1 秒、16 秒……第 24 次之后约 3.8 天），合计约 20 天；唯一键含 `retryable`（`purge_worker.go:64-67`），其间下一个周期的清理投不进去。
  - 游标存在任务的 `metadata` 里，带模块名与表名。读不懂时没有退路：`decodePurgeOutput` 用 `DisallowUnknownFields`（`purge_cursor.go:34`）并要求 `Version == 1`（`:61`）；模块名不在清单里是 `unknown purge cursor module`（`purge.go:105-108`）；表名不在模块的步骤里是 `unknown purge cursor table`（`platform/purge/purge.go:82-85`）；“已完成但不在最后一个模块”也是错（`purge_worker.go:33-36`）。这些错都直接 `return err`。
  - 同一个包里的 `cleanup.expire_logs` 已经按同样的理由处理过：`MaxAttempts: 1`，并在任务的上下文还活着时记 ERROR（`expire_logs.go:144-150`、`:171`；M8 P3b spec R11：“River 对任务的错只记 INFO”“等重试的那一次会把下一个间隔的挡在外面”）。清理任务没有跟着改。
- **触发条件与后果**：
  1. 任何持续的失败（某个模块的一页一直报错，例如程序先升级、迁移后跑，或清理语句本身的缺陷）：日志里只有间隔越来越长的 INFO，没有 ERROR、没有 WARN，`/readyz` 也不反映。软删除的行过了保留期一直不物理删除，运维不会被提醒。
  2. 一轮清理还没跑完（积压大时一轮是很多个 10 秒的片，中间靠 `JobSnooze(0)` 续跑）时升级或回滚到一个清理步骤的表名、模块名或游标字段不同的版本：这个任务每次尝试都在解码或定位游标处失败，25 次、约 20 天之后被丢弃，下一个周期才从头来。清理本身按截止时间幂等，从头来是安全的，只是没有人让它从头来。
  - 没有丢数据、没有错删；后果是“该删的没删且没人知道”。条件 2 要升级正好撞上未跑完的一轮，少见。
- **建议**（小）：
  - `purgeWorker` 带上 logger，`workErr != nil && ctx.Err() == nil` 时记一条 ERROR（照 `expireLogsWorker.Work`）。重试可以保留（M5 P2 spec 明写“保留……真实 PostgreSQL 重试”，一过性的库故障靠它在几秒内续上）。
  - 游标解码或定位失败时不要当普通错误：记 ERROR，然后以空游标开新的一轮（或 `river.JobCancel`，让下一个周期重投）。
  - 更彻底的一处（交 S02）：在 `platform/jobs` 给 River 配 `ErrorHandler`，把任务的错与 panic 统一记到 ERROR，各模块的 worker 就不必各自补。
- **裁定核对**：M4 设计 3.21、6.6（清理任务放 bootstrap、一个任务按序）；M5 `specs/P2-assets.md:101`（单页协议、River output 续跑、保留重试）；M8 P3b spec R11（只裁了 `expire_logs`）；M8 P7c 阶段记录 §7 的遗留里没有这一条。日志级别与游标不兼容时的出路没有裁定。

### S03-02 `archtest` 的手写 SQL 规则不含 `bootstrap`

- **位置**：`server/internal/archtest/rawsql_test.go:26-54`（`:29` 的 `root := filepath.Join(moduleRoot, "internal", "modules")`）；`server/internal/archtest/sqlc_test.go:18-36`。
- **现状与证据**：总体设计 6.3 第 6 条靠两条测试守“一个模块的查询只能碰本模块的表”：`TestSQLCSchemaScope` 只看 `sqlc.yaml`（sqlc 的查询），`TestModulesRunSQLOnlyThroughSQLC` 补上“不许绕过 sqlc 手写”，但只遍历 `internal/modules`。`bootstrap` 握着 `*pgxpool.Pool`（`app.go:58`、`wiring.pool`），有 56 个适配器类型（把一个模块或平台的能力转成另一个模块的端口），正是两个模块的数据相遇的地方（例如 `notification_ports.go:114-138` 的 `notificationIssueRefs` 先读 issue 再读 project 的两次往返）。今天 `bootstrap` 的 39 个源码文件里没有一处语句调用或 SQL 字面量（按规则的十个方法名与 `sqlText` 的模式逐个文件 grep，零命中），所以把它纳入规则现在就是绿的。
- **代价**：下一次有人为了省一次往返，在 `bootstrap` 的适配器里用 `w.pool` 直接写一条联表两个模块的表的查询，`archtest` 的全部规则、sqlc 与 lint 都不会红，模块之间“只经端口、不共享 SQL”的边界就在最容易破的地方破了，只能靠评审看出来。
- **建议**（小）：`TestModulesRunSQLOnlyThroughSQLC` 的遍历加上 `internal/bootstrap`（`generated()` 对它恒为假，不用改）；防空转的那一条照旧。`internal/platform` 不必纳入（迁移器与连接池的探活是正当的）。
- **裁定核对**：M2 设计 3.14、M3 设计 6.5（规则的来历，`rawsql_test.go:19-25` 的注释）；M4 设计 `:626`、`:2653`（“没有手写查询的退路”）；`docs/v0` 里没有把 `bootstrap` 排除在外的裁定。

### S03-03 模块清单手写十处，接线的次序靠字段与注释

- **位置**：
  - 清单：`bootstrap/app.go:117-126`（各模块的 `Provided` 字段）、`:145-154`（各模块的字段）；`app_ports.go:41-51`（`Provide`）；`app_modules.go:29-50`（`New`）；`events.go:163`（`eventTypes`）、`:176-181`（`eventSubscribers`）；`app_serve.go:33`（清理的模块与次序）、`:36`（`Jobs`）、`:39-40`（`EnqueuedKinds`）、`:85`（`PublicOperations`）、`:104-114`（`Register`）；`job_inserter.go:28-35`（编译期断言）。
  - 次序：`app.go:94-155`（`wiring`，43 个字段分五组、由五步先后填）、`:157-166`（“eight orders”的注释）；`app_modules.go:20-52`。
  - 特例：`audit` 的后台写入由 `app` 单独起停（`app.go:67-70、237、273、276、282-286`）。
- **现状与证据**：模块没有共同的形状：`Jobs()` 是方法、`EnqueuedKinds()` 是包级函数、`Register` 的签名不一（`asset` 多一个限流桶，`app_serve.go:110`）、清理者从 `Provided` 取、公开操作只有三个模块有。所以 `schedule` 与 `route` 把模块一个个点名。M7/P3c 为守 400 行把 `app.go` 拆开之后，各步之间的值放进了 `wiring` 的字段：原来局部变量“先定义后使用”由编译器查，现在“先填后读”只靠注释里的八条次序。多数模块的 `New` 不校验 `Deps`（只有 `identity`、`asset`、`instance` 返回 error），次序错了时一个 nil 的端口会被接进去，编译通过、启动不报。
- **代价**：下一次加第 12 个模块，要在 `bootstrap` 的 6 个文件里改约 10 处，再加一个 `<模块>_ports.go`。漏掉的后果各不相同：
  - 有守卫的：漏 `EnqueuedKinds` 的 worker 或队列，`jobs.New` 拒绝启动（`platform/jobs/registration.go:103-105、152-156`）；漏事件类型，发布时报错（`events.go:87-89`）；公开操作、订阅者、清理的表与次序各有一条组合测试（`TestTheAppsEventSubscribers`、`TestPurgeCatalogCoversTablesAndIncomingKeys`、`TestPurgeDeletedRunsWithRuntimeRole`）。
  - 没有守卫的：`Jobs()` 与 `EnqueuedKinds()` 一起漏（任务投得进去、没有 worker，只有等那个功能的组合测试超时才知道）；`Register` 漏挂（接口 404）；下一个有自己的后台协程的模块（像 `audit` 的写入器）要在 `app` 上再加字段、在 `run` 里手排一步停机次序。
  - 这些守卫都在 `bootstrap` 的组合测试里，而且测试各自手抄了一份清单（交 S32）。
  - 现实的风险不高：接线只有一条路，组合测试都从这条路起应用，次序错了几乎一定红。代价主要是“加一个模块要记得十处”与评审时对着注释核次序。
- **建议**（中）：仍旧手写构造、不引入框架（总体设计 6.3 明确不要）。两件小事：
  1. `modules()` 之后在 `bootstrap` 里建一张有次序的表（包内的小结构：名字、`register`、`jobs`、`kinds`、`public`、`purger`），`schedule` 与 `route` 遍历它；清理的次序仍是一份显式的名单，但核对“有清理者的模块恰好各出现一次”。漏填一项就在一处看得见。
  2. 各步改成“入参、返回值”（`provide(base) provided`、`share(base, provided) shared`、`modules(...)` 里用局部变量），把次序交回给编译器；`wiring` 只留最初的那一组。
- **裁定核对**：总体设计 6.1、6.3 第 4 条与“明确不做的事”（手写构造、两段构造）；M3 设计 6.6；M7 `plans/P3c-favorites.md:11、122`（先拆 `app.go`、保持六条次序）。裁定的是“手写”与“拆文件”，没有裁定“清单写几处”与“次序靠什么守”。

### S03-04 `bootstrap` 的可读性与一致性（清理项，合并）

- **位置与现状**：
  1. **最要紧的接线是超长的单行**：`app_serve.go:33`（清理的九个模块与次序，495 字符）、`:36`、`:39`；`app_modules.go:200`、`:204`（518 字符）；`asset_access.go:72、74`。文件守住了 400 行，是靠把一个 `Deps` 的十几个字段挤在一行。改一个模块时整行是一个 diff，评审看不出动了哪一项。
  2. **同一个适配器的方法散在文件各处**：`ports.go` 里 `issueProjects` 的 19 个方法分三段（`:171-240`、`:280-357`、`:364-378`），中间夹着 `issueWorkspaces`、`issueMembers`、`issueProfiles`；`issueWorkspaces` 的第二个方法在 `:359`。是按加的先后追加的。
  3. **重复的转换**：把 workspace 目录转成“只要 id”的适配器有四个，方法体逐字相同（`ports.go:244-251、359-362`，`navigation_ports.go:35-52`，`notification_ports.go:70-77`，`webhook_ports.go:21-38`；Go 按结构满足接口，一个类型就够）；“不许并入已有事务”的闸门两份（`asset_ports.go:41-49`、`project_images.go:49-56`）；`ports.go` 里“逐个转换一个切片”的循环手写了 11 遍（`out := make([]…` 11 处），`navigation_ports.go:128` 只给映射写了泛型的 `convertedTargets`，切片的没有；`States`/`ListStates`、`Labels`/`ListLabels`、`Historical`/`Visible` 的方法体两两相同（`ports.go:202-224、292-347`）；`ports.go:317-323` 的 `IntakeOn` 有一段多余的错误分支。
  4. **注释不准或指向测试**：`app_ports.go:36-39` 说每个 `Provide` 都“from the pool alone”，而 `:44-47` 给 workspace、project、issue 传了 `protected`、给 planning 传了 project 的端口（`planning.Provide(pool, projects)`，交 S10/S16）；`app.go:157-166` 的“八条次序”因此少一条（project 的 `Provide` 先于 planning 的）；`expire_logs.go:17-20` 的产品代码注释引用测试辅助函数 `publishSnapshot`。
  5. **注释的密度两极**：`audit`、`events.go`、`expire_logs.go` 每个函数都有长注释（`expire_logs.go:56-84` 用 29 行解释 35 行的函数，并自认第三个模块要重看规则），而 `purge.go:14-43`、`asset_*.go`、`job_inserter.go` 的类型几乎没有说明；`purge.go:14` 的 `Purger` 是这个包里唯一没有外部使用者的导出类型。
  6. **对模块内层包的导入不一致**：`bootstrap` 导入的 27 个模块包里 15 个不是模块根。存储驱动的 4 个（`asset/adapter/{content,http,local,s3}`，组装时选驱动）是正当的；其余是取值类型（`asset/app`、`asset/domain`、`webhook/app`、`webhook/domain`、`issue/app` 的一个 `DraftDeletion`，`asset_deletions.go:8、15`）和 6 个只为编译期断言的 `adapter/river`（`job_inserter.go:9-14`）。别的模块都经模块根的别名导出（总体设计 6.2：“其他模块或 bootstrap 要用的能力由访问方法导出”），`archtest` 没有这一条规则。
  7. **只为测试留的口子在产品结构上**：`app` 的三个字段 `poolCloseTimeout`、`callLogStopTimeout`、`callFlushEvery`（`app.go:64-70`）与三层构造函数（`newApp` → `newAppWithPoolFactory` → `newAppWithFactories`，`app.go:78-92`）。
- **代价**：都不影响行为。第 1、2、3 条让评审与查找变慢；第 4 条会误导照着注释加模块的人；第 6 条使重构 `asset/app`、`webhook/domain` 的类型时要连带改 `bootstrap`，而别的模块不用。
- **建议**（小，可分次顺手做）：长行按字段折行（行数会涨，`app_modules.go` 仍远在 400 行内）；`ports.go` 按消费方拆成 `issue_ports.go` 等并把同一类型的方法放在一起；合并四个 workspace 适配器与两个闸门，复用泛型的切片与映射转换；改正两处注释；`asset`、`webhook`、`issue` 在模块根补上别名，`bootstrap` 只导入模块根与存储驱动，必要时给 `archtest` 加一条规则。
- **裁定核对**：总体设计 6.3 第 5 条（400 行、评审说明理由）、6.2（模块根导出）；M3 设计 6.5（各模块各自声明值、bootstrap 逐字段转换，所以转换本身不是问题）；M7 `reviews/P3b-views-review.md:103`（m4：文件大小不必当时拆）。没有关于行宽与文件内次序的裁定。

## 4. 架构与 SOLID

**职责划分。** `bootstrap` 的 3891 行按内容分五类：

| 类 | 文件 | 行 |
|---|---|---|
| 接线 | `app*.go`、`assets*.go`、`clock.go`、`settings.go`、`outbound.go` | 1082 |
| 跨模块的类型转换 | `ports.go`、`*_ports.go`、`planning_issues.go`、`asset_{attachments,content,deletions,images,references}.go`、`project_images.go`、`webhook_renderer.go`、`link_previews.go`、`signup_policy.go`、`job_inserter.go` | 1472 |
| 自带逻辑的机制 | `events.go`（分发器）、`gate.go`、`purge*.go`、`expire_logs.go` | 671 |
| 命令行 | `commands.go`、`users.go`、`workspaces.go`、`healthcheck.go` | 418 |
| 按种类分派并校验的适配器 | `asset_access.go`、`asset_parent_reader.go` | 248 |

- **适配器里有没有混进业务规则。** `ports.go` 等是纯转换，靠 Go 的结构体类型转换（两边的结构体逐字段相同才编译得过），是编译期守着的约定。带规则的只有几处，各有裁定：`signupPolicy`（M3 设计 3.8、6.5）、`assetHostAccess` 与用户范围的判定（M5 `specs/P2-access.md:53`）、`assetParentReader` 的完整性检查（同上 `:57`）、`webhookRenderer` 的按种类分派（M8 P2c plan）、`notificationIssueRefs` 把两次读合成一次（M7 P1c spec 2.6）。加一种文件宿主要改的四处有成文的步骤（M7/M8 的 `handoffs/M6-closeout.md`、`M7-closeout.md`）。
- **机制为什么在这里。** 分发器、`jobInserter`、`busyTx`/`writeGate`、两个清理用例都同时要用 `platform` 与 `shared`（或几个模块），而平台不许导入 `shared`、模块不许互相导入，只剩组装根一处可放（M4 设计 `:1285` 逐个文件裁过，M8 P2c spec R16）。这是规则的直接后果，不是失手。它的代价是 `bootstrap` 里有两个带预算、游标与重试策略的用例（S03-01 就出在这里）。规则本身允许 `internal/bootstrap` 下设子包（`archtest` 用的是 `inModuleDir`），到第三个这样的用例时可以把 `cleanup`（清理与到期）与 `events` 拆成 `bootstrap/` 的子包，接线留在根上；现在不必动。
- **开闭。** 加一个跨模块的读：消费方 `app/ports.go` 声明端口与值、模块根加 `Deps` 字段与别名、提供方实现并加进 `Provided`、`bootstrap` 一个转换方法、`app_modules.go` 一行，共 5 处、5 个文件，且两边的结构体要逐字段同步。这是“模块互不导入”的固定成本，可以接受；`project.IssueProjects` 这类 19 个方法的宽端口把成本放大了（交 S16）。加一个模块见 S03-03。
- **依赖倒置与接口隔离。** `audit` 与 `instance` 是干净的样板：`app` 只认自己声明的小端口（`CallStore` 一个方法、`CallLog` 一个方法、`Clock`），HTTP 一侧经 `httpserver.CallRecorder` 结构对接，`audit/app` 不知道平台。`bootstrap/assets.go:21-30` 把八个存储端口聚成一个只在组装根用的 `assetStore`，用例仍各拿各的小接口，做法对。
- **archtest 与 6.3。** 十条导入规则、两条传递依赖的遍历、sqlc 的范围、手写 SQL、二进制不链接测试库、命令行的最小组合，与 6.3 第 6 条逐句对得上。6.3 里没有机械守卫的：第 4 条的“禁止全局可变状态、服务定位器”（lint 只有 `gochecknoinits`；我扫了一遍，产品代码里没有当作状态用的包级变量：只有常量性质的表、正则与错误值，缓存、注册表、单例一个也没有）、第 5 条的 400 行与大杂烩包名（扫了一遍：非生成的源码没有超过 400 行的文件，没有 `utils`/`common`/`helpers`）。两条目前都干净，靠评审守住了；要机械化只是在 `archtest` 里各加一个遍历。口子见 S03-02 与 S03-04 第 6 条。另有一处文字不齐：总体设计 6.3 写“platform 的各个包之间也不互相依赖”，规则与 M0 设计 3.1 都有 `config` 的例外。
- **值得保留的做法。**
  - 两段构造（`Provide` 再 `New`）加“失败即 `a.close()`”，每一步失败的清理路径只有一条（`app.go:196-246`）。
  - 启停次序写在 `run` 的注释里并与 README 的“停机”逐句一致；调用日志的写入器只在 `run` 里起停，`close` 不碰它。
  - `archtest` 的每条规则都有合成的违例（`TestRules` 末尾检查“每条规则至少红过一次”），每个真实的遍历都有“加载出错不能当成没有违例”的检查。
  - `composition_test.go` 用静态调用图证明命令行的组合不建 HTTP、任务与出站客户端，而且先证明“走得到该建的东西”。
  - `audit` 的写入器：`Add` 只取锁、不碰库；丢弃分两类计数并限频告警；`Stop` 在一段锁里“标记停止并取走缓冲”，使并发的 `Add` 非此即彼。

## 5. 测试

本片的测试（`archtest`、`audit`、`instance`）设计得好，没有要报的问题。

- **archtest**：规则是“一条导入边上的纯谓词”，先在合成的边上测，再跑真实的导入图；`sqlc` 与手写 SQL 两条规则的注释照实写了“看不见什么”（`sqlc_test.go:118-122`、`rawsql_test.go:81-89`），不夸大守卫的能力。全包约 2 秒。两点小的观察，不作发现：`rules_cases_test.go:15-24` 把十条规则的名字又抄了一遍作常量（改名要改两处，是有意的对照）；`hostport_copies_test.go` 用一条测试守两份 147 行的 `hostport.go` 逐行相同，这是“平台的包互不导入”的规则逼出来的拷贝（S02 的范围）。
- **audit**：
  - `app` 的测试写在包内，理由写明了（产品代码不在 `Stop` 之后读计数，`fakes_test.go:20-21`）；替身只有三个（存储、运行时钟、日志），都很小。
  - 等待一律是有上限的轮询（`await`，5 秒），没有以睡眠代替等待；并发的性质有专门的用例（`TestEveryCallAddedIsWrittenOrCounted`、`TestACallAddedAsStopWritesIsCounted`），注释里写了它们靠 `-race -count=20` 才有意义。
  - 适配器的测试对着真实的库，连“一批一条语句”“冲突的 id 跳过”“违反 CHECK 时日志不带行内容”“两种分页各走哪个索引”都钉住了；`TestListCallsReadByAnIndex` 断言的是“不走 Seq Scan、令牌的一页走部分索引（两种扫描都认）”，不绑死某一个计划。
  - HTTP 一侧用 `apitest.Main` 对着契约核对每个声明的错误码。
  - 一点观察：`Writer` 的生命周期接口比唯一的调用者（`app.run`）需要的宽（二次 `Stop`、`Stop` 之后的 `Start`），为此有约 110 行测试；这是 P3a 限定复审与 P3b R11 的裁定，不报。
- **instance**：小而足，`SourceURL` 的表覆盖了提交不明、带尾斜杠、没有占位符的情形。
- **关键路径上缺什么**：
  - `purgeWorker` 遇到读不懂的游标时的行为没有“应当怎样”的测试（现在的行为就是 S03-01）。
  - “漏接一个模块”没有一条直接的测试（见 S03-03）。
  - 这两条都落在 `bootstrap` 的测试里，归 S32。

## 6. 核过、没有问题的

- **调用日志的毒行**：一批 500 条共用一条语句，一行违反约束整批作废，所以逐列核了来源。请求 id 由平台限定为 `[A-Za-z0-9._:-]` 的 1–128 个字符（`httpserver/middleware.go:80-83`）；路径取 `EscapedPath()`，恒为 ASCII、非空，领域再截到 2048 字节；UA 由领域换掉非法 UTF-8、去掉 NUL、截到 512 个字符；IP 只在 `IsValid` 时成文；状态、耗时有界；路由是匹配到的模式。没有能让整批失败的输入。
- **调用日志的积压与延迟**：`Add` 只在一把不被写入持有的锁里追加；缓冲上限 10 000，超出计数丢弃；库挂起时一批最多 2 秒乘两次，最坏占用内存是“在写的一份加缓冲的一份”；写入只用连接池的一个连接。丢弃是成文的取舍（M8 设计 3.8，README 的“接口调用日志”）。
- **停机时的冲刷**：HTTP 先停，再给写入器 5 秒，再停任务，最后关池（`app.go:273-277`）。库挂起时 `Stop` 靠 `context.AfterFunc(ctx, w.cancel)` 取消在写的那一条，循环随后收到停止、把剩下的计为失败并告警，不会卡住。没有启动过的写入器由 `Stop` 自己写。宽限期与 README、`deploy/compose.yaml:76` 的 45 秒一致。
- **隐私**：存的是方法、路由模式、不含查询串的路径、状态、耗时、账户、凭据的种类与 PAT 的 id、IP、UA、请求 id 与时刻，没有体与别的头；认证的写操作的路径里没有秘密（`api/modules` 的路径参数只有各种 id）；告警只带数目与库的消息加 SQLSTATE，不带行的内容（`adapter/postgres/calls.go:52-58`）；只有账户自己能读（按 `actor.UserID`，别人的令牌给空页）；保留期默认 720 小时、不能关，是负责人 2026-12-08 的决定。
- **清理任务的预算与 River 的任务期限**：预算是 `files.cleanup_budget`（1–30 秒），小于 River 默认的 60 秒任务期限，所以 `purgeWorker` 不必像 `expireLogsWorker` 那样覆盖 `Timeout`。键名放在 `files` 下已有裁定（M5-M8-02，M8 设计 `:322`：不改名、README 写明）。
- **`expireLogs` 的预算份额**：两个模块时第二个的份额总到预算的末尾；三个模块时规则要重看，已登记（re-110 o3，`expire_logs.go:81-84`）。
- **`assetIssueKind` 返回 0**（扫描的 `exhaustive`）：`issue.AssetHostKind` 从 1 起，0 在 issue 一侧被拒绝；调用它的两处 `switch` 已先按种类筛过。
- **`assetParentReader` 的 1000 上限**：唯一的调用者是 `asset/app/cleanup.go:115`，批量是 `files.cleanup_batch`，配置的上限正是 1000。
- **分发器的拷贝**：`cloneEvent` 覆盖了 `shared.Event` 的全部引用字段（`ActorID`、`Changes` 及其四个指针）；先核全部事件的类型再投递，错了一个都不投。
- **启动失败的清理**：池之前失败什么也不用收；迁移器失败关池；之后任何一步失败都走 `a.close()`，`assetClose` 为 nil 时跳过。`readSigningKey` 与 `readS3Secret` 的错误都不带路径。
- **命令行的字段名**：`cliFieldName` 把 `email` 说成 `--email`，而 `workspaces create` 的旗标是 `--admin-email`；核过，管理员邮箱的错误（找不到、已停用）不带 `Fields`，不会说错旗标。
- **导入图**：模块内没有适配器之间的导入（只有 asset 的 `http`、`local` 共用 `localprotocol`）；测试文件也没有跨模块或从平台到 `shared` 的导入；平台内只有三个包导入 `config`。
- **实例**：二进制嵌入时区库有 `archtest` 守（`binary_test.go:57-62`）；GitLab 子组的源码地址回落到组的页面已登记为 v0 之后（M8 P7c 阶段记录 §7）；`/instance` 公开版本与提交是设计（M2 设计 5.3、K13）。
- **扫描的其余线索**：`gosec` G304（读配置给的密钥文件，路径来自管理员的配置）、G115（`int`→`int32`，状态与批量都有界，`ExpireLogs` 先核范围）；`containedctx`（`Writer.base` 与 `stopping.ctx` 是有意的后台上下文）；`contextcheck`（`identity.New` 在启动时不带请求上下文）；`gocognit` 三处在 21–23 之间，读得下来。

## 7. 复核

复核者没有看过审查过程，只拿到本记录与发现清单。这一片没有“阻塞”与“重要”；“一般”三条（S03-01、S03-02、S03-03）全核了。S03-04（轻微）按准则不核。

跑过的（都不起容器；探针与改动过的副本放在 `.superpowers/sdd/final-reviews-1224/tmp/S03/`，经 `-overlay` 编进去，源码树没有落文件）：

1. S03-01：`go test -short -p 2 -count=1 -overlay …/purge_overlay.json -run 'TestS0301Probe|TestPurgeCursorBadOutputDoesNotCallOwner|TestPurgeCursorRecordOutputFailureIsNotCompletion' -v ./internal/bootstrap`。三格探针加两条已有的测试，全过。
2. S03-02：`go test -short -p 2 -count=1 -overlay …/rawsql_overlay.json -run 'TestS0302Probe|TestModulesRunSQLOnlyThroughSQLC' -v ./internal/archtest`。把规则自己的 `rawSQLViolations` 对着 `internal/bootstrap` 跑一遍，再喂一个编出来的联表适配器。
3. S03-03：四份改动过的接线（各换掉一个源文件的副本），每份跑同一组不要库的测试：`-run 'TestAPIRoutesAreTheContractsOperations|TestPublicOperationsAreTheContractsPublicOperations|TestNewApp|TestTheAppsEventSubscribers|TestOperationsThatNeedATokenAnswer401WithoutOne' ./internal/bootstrap`。不改时全过（1.2 秒）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S03-01 | 成立，一个例子与建议的第二条要改 | 一般 | 跑 | 游标指向不认得的表时三次尝试错得一模一样、清理语句一次没跑、worker 自己一行日志没有；River 的 INFO、25 次与约 20.4 天都对得上；没有相关裁定，详见下文 |
| S03-02 | 成立 | 一般 | 跑 | 规则的遍历根只有 `internal/modules`；同一个检查器对 `bootstrap` 今天零违例，对编出来的联表报两条；没有把 `bootstrap` 排除在外的裁定，详见下文 |
| S03-03 | 成立，两处细节不对 | 一般 | 跑 | 改动处的数（6 个文件、十来处）数得出来；但漏挂 `Register` 有两条测试直接红，模块的 `New` 排错次序是启动时 panic 而不是静默，详见下文 |

### S03-01 成立（一般）

**事实逐项对得上。**

- River v0.47.0 对任务的错只记 INFO，最后一次也是（`internal/jobexecutor/job_executor.go:470、472`）。`platform/jobs/jobs.go:78-86` 没有 `ErrorHandler`，也没有 `MaxAttempts`；`purgeJob` 的 `InsertOpts` 没设 `MaxAttempts`（探针读出来是 0，即 River 的默认 25，`internal/rivercommon/river_common.go:16`）；同包的 `expireLogsJob` 是 1。退避是错误次数的四次方秒、加减一成（`internal/retrypolicy`）：24 次等待合计 1 763 020 秒，20.4 天，最后一次 3.84 天。
- 唯一键的状态含 `retryable`、不含 `cancelled`、`discarded`、`completed`（`purge_worker.go:64-67`）。
- 探针：游标的模块在清单里、表不在该模块的步骤里时，`Work` 连着三次返回同一个 `unknown purge cursor table`，清理语句跑了 0 次，进程的日志里什么也没有（探针不在 River 里，`RecordOutput` 那一步是读的：`Execute` 交回的游标没有动，`purge.go:77-87`，写回去的还是原来那一个）；游标多一个不认得的字段是 `purge output: json: unknown field`，模块名不认得是 `unknown purge cursor module`。
- 没跑完的一轮确实带着游标过得了重启：`Work` 先 `RecordOutput` 再把错交回（`purge_worker.go:45-49`），停机打断的那一路 River 把输出写回并放回 `available`（`job_executor.go:486`）。所以触发二的路径是通的。

**试着推翻，没推翻。**

- 裁定：M5 `specs/P2-assets.md:101` 写明清理“保留……真实 PostgreSQL 重试”，重试是有意的，这条发现也没有反对重试。M8 P3b spec R11（`specs/P3b-api-docs.md:332`）、re-111 m3、P3a 阶段记录 `:258` 讲的是同一个机制，只裁了 `expire_logs`。清理任务的日志级别、读不懂游标之后怎么办，`docs/v0` 里没有裁定。P2d 阶段记录 `:261` 的“v0 单进程、不滚动升级”裁的是 webhook 的 `readEvent`，而且那一路记 ERROR，不是先例。
- 上游的挡：没有。各模块的清理者与 `platform/purge` 都不记日志；`/readyz` 只有 `database` 与 `migrations` 两项（`app_serve.go:82-83`）。

**三处要改，都不动结论。**

1. 触发一的例子“程序先升级、迁移后跑”不算完全看不见：那种时候 `/readyz` 的 `migrations` 一项是红的。清理语句本身的缺陷这一类才是日志与 `/readyz` 都不反映的。
2. “其间新的清理投不进去”在触发一里分量很小。清理每 24 小时一轮、保留期 1440 小时（`configs/config.yaml:141-142`）；在重试的那一个任务就是清理本身，带着游标接着做；前 17 次等待每次都不到 24 小时（17⁴ 秒是 23.2 小时）。所以触发一的实际后果只是“没有 ERROR”。真正白等约 20 天的只有触发二，而它要一轮没跑完时正好换到一个改了清理表名、模块名或游标字段的版本。级别“一般”合适，不该更高。
3. 第 5 节说读不懂游标时“没有‘应当怎样’的测试”，不准：`purge_worker_test.go:37` 的 `TestPurgeCursorBadOutputDoesNotCallOwner` 钉着“输出为 null、版本不是 1、模块不认得时返回错误、不调清理者”。建议第二条里的“以空游标开新的一轮”会让同一次 `Work` 去调清理者，与这条测试冲突；括号里的另一种（`river.JobCancel` 加一条 ERROR）不冲突：`cancelled` 不在唯一键的状态里，下一个周期或下次启动照投一轮新的。River 对主动取消只记 DEBUG（`job_executor.go:465`），那条 ERROR 要 worker 自己记。

### S03-02 成立（一般）

- 规则的遍历根是 `internal/modules`（`rawsql_test.go:29`）；`TestSQLCSchemaScope` 只读 `sqlc.yaml`（`sqlc_test.go:18-36`）；`.golangci.yml` 只有 depguard 禁库；没有哪条导入规则拦 `bootstrap` 用 pgx（它本来就导入 `pgxpool`，`app.go:13`、`gate.go:9`）。数据库一侧也没有兜底：运行角色对所有业务表都有权限。
- 探针：`rawSQLViolations` 对 `internal/bootstrap` 读了 622 个文件，其中 39 个源码，违例 0 条；喂一个编出来的 `internal/bootstrap/notification_ports.go`（`j.pool.Query(ctx, "SELECT … FROM issues i JOIN projects p …")`），报两条（调用一条、字面量一条）。所以把遍历加上 `bootstrap` 今天是绿的，而且真能拦住原文说的那种写法；`generated()` 对 `bootstrap` 的路径恒为假。
- 裁定：规则当初的规格就写的是“`internal/modules` 下”（M3 `plans/P2-workspaces.md:381`），是范围没有想到组装根，不是有意排除；M4 设计 `:626` 的说法是“没有手写的查询这条退路”。没有找到把 `bootstrap` 放在规则之外的裁定。
- 代价是将来的，今天没有违例；要有人把 `pool` 传进适配器并通过评审才会发生。守卫的口子、一行可修，“一般”合适。改的时候 `:46-50` 那条防空转的检查仍要按 `internal/modules` 的 `store.go` 判。

### S03-03 成立（一般），两处细节不对

**改动处的数数得出来。** 拿 navigation 当样本，在 `bootstrap` 里它出现在：`app.go:124、148`，`app_ports.go:49、85`，`app_modules.go:33、106`，`app_serve.go:33、36、40、112`，`events.go:177、179`，`job_inserter.go:33`。不算 import 是 6 个文件 13 处，另有 `navigation_ports.go`。最小的 audit 是 4 个文件 8 处（`app.go:126、154`，`app_ports.go:51`，`app_modules.go:50、193`，`app_serve.go:34、97、114`），外加 `app` 上为写入器起停的几处（`app.go:68、237、273、276、282-286`）。“6 个文件约 10 处”对一个带任务、事件与软删除的模块成立。`wiring` 是 43 个字段；`New` 返回 error 的只有 identity、asset、instance：都对。

**“没有守卫”的两项，一项不对。**

- 漏挂 `Register` 有直接的守卫。把 `w.calls.Register(a.router, api)` 去掉：`TestAPIRoutesAreTheContractsOperations` 红（`contract_test.go:47-73`，路由与契约的操作两个方向都要相等），`TestOperationsThatNeedATokenAnswer401WithoutOne` 也红（`GET /api/v0/me/api-calls` 答 404）。两条都不要库。新模块的操作只要进了契约，漏挂就过不了。
- `Jobs()` 与 `EnqueuedKinds()` 一起漏，确实没有启动时或不要库的守卫。把 navigation 的两处连同 import 去掉，上面那组测试全过；`TestNewAppNavigationJobCatalog` 也过，它用自己的 `jobs.New` 核的是模块自己的声明（`navigation_fixture_test.go:189-210`），不经 `schedule`。只投不跑的客户端没有 `Workers`，River 跳过“不认得的种类”的检查（`platform/jobs/inserter.go:19`，River `client.go:2269-2272`）。运行时不是全无声息：River 取到这种任务时记 ERROR `Unhandled job kind`（`job_executor.go:215`）；测试里要等那个功能的组合测试超时。

**“次序错了……启动不报”只对一半。**

- 模块的 `New` 之间的次序（注释里的第 2–6 条）排错是启动时 panic，不是静默。把 planning 的 `New` 挪到 issue 之前：`newApp` 在 `issue.(*Module).PlanningTransfer` 上空指针，栈指到 `app_modules.go:84`。这五条次序取的都是对方模块的访问方法，方法体都读接收者的字段（`issue/module.go:329、344`，`planning/module.go:283`，`project/module.go:370、383`，`workspace/module.go:223、229`，三个 `module_assets.go` 的 `AssetAccess`），排错了每一条起应用的测试都红。
- 静默的是 `wiring` 的字段先填后读这一层。把 `planning.Provide` 挪到 `project.Provide` 之前：那组测试全过，`planningProjects{projects: nil}` 被接了进去，要到第一次用到才空指针。这一条次序正好不在“八条”里（S03-04 第 4 条说的那处）。

**合起来。** “要记得十来处”的代价成立；“容易错成什么”比原文少：启动时与不要库的测试都拦不住的只剩三样，任务与种类一起漏、订阅者漏（`TestTheAppsEventSubscribers` 调的是真的 `eventSubscribers`，对照的清单是手抄的，`event_subscribers_test.go:58`）、`provide`/`share` 这一层的字段次序。建议的第 2 条（各步改成入参与返回值）正对着最后一样；第 1 条的表对路由没有新增的保护，价值在任务与种类。级别维持“一般”：是结构上的代价，不是清理项，也没有重到“重要”。

### 补充发现

没有。核这三条时没有撞见审查者漏掉的“阻塞”或“重要”级别的缺陷。
