# S32 Go 组合测试（bootstrap）

## 1. 范围与读法

被审的树：`6aa1afaa`（工作区 HEAD `6511d78d` 只多文档提交，`git diff 6aa1afaa HEAD -- server tools .github` 为空）。

- **本片没有源码**，是 `server/internal/bootstrap` 的 583 个测试文件、103873 行（879 个顶层测试；`grep` 数到的 886 个里有 7 个是 `package_tests_test.go` 里字符串字面量中的名字）。同目录的 39 个生产文件归 S03，为了判断夹具我读了其中的 `app.go:60-314`、`app_ports.go`、`app_modules.go`、`app_serve.go`、`purge.go`、`purge_worker.go`、`purge_cursor.go`、`gate.go`、`commands.go:1-45`、`events.go:155-181`。
- **逐行读过的约 9400 行、70 个文件（约 9%），没有达到准则要求的三分之一**，照实写：
  - 夹具与基础设施（全读或读了主体）：`app_test.go`、`app_fixture_test.go`、`contract_test.go`（约 230 行）、`sessions_test.go`（约 135 行）、`issue_world_test.go`、`interleaving_test.go`、`request_locks_test.go`、`request_app_test.go`、`issue_interleaving_test.go`（前 330 行）、`notification_fixture_test.go`（后 130 行）、`webhook_receiver_test.go`、`webhook_fixture_test.go`、`workspace_deletion_catalog_test.go`、`package_tests_test.go`、`startup_run_stand_in_test.go`（前 60 行）、`project_connection_test.go`（约 60 行）。
  - 守卫与目录：`permission_matrix_test.go`、`permission_matrix_exempt_test.go`、`permission_matrix_coverage_test.go`（前 200 行）、`permission_matrix_prepare_test.go`（约 100 行）、`permission_matrix_issues_test.go`（约 110 行）、`purge_catalog_test.go`、`purge_runtime_test.go`、`purge_test.go`、`purge_worker_test.go`、`purge_cursor_test.go`、`purge_scale_test.go`、`all_periodic_jobs_test.go`、`event_subscribers_test.go`、`webhook_external_types_test.go`、`project_deletion_test.go`。
  - 交错与计时：`interleaving_deletion_test.go`（约 160 行）、`interleaving_writes_test.go`（约 156 行）、`project_preferences_interleaving_test.go`、`asset_complete_races_test.go`、`asset_duplicate_races_test.go`、`asset_image_creation_races_test.go`、`asset_image_account_first_test.go`、`gate_test.go`（前 250 行）、`gate_across_test.go`（约 110 行）、`issue_pool_test.go`（约 140 行）、`webhook_due_test.go`（约 180 行）、`webhook_backlog_test.go`（约 200 行）、`webhook_chain_test.go`（约 105 行）、`webhook_delivery_test.go`（约 200 行）、`asset_transfer_slow_test.go`、`call_log_run_test.go` 与 `jobs_test.go` 的停机两段。
  - 各家族的行为测试各抽一两份：`issue_writes_test.go`（前 140 行）、`issue_retention_sets_test.go`（前 80 行）、`issue_list_orders_test.go`（约 80 行）、`issue_list_encoding_test.go`、`issue_hierarchy_events_test.go`（约 100 行）、`notification_issue_writes_test.go`（约 195 行）、`notification_deletion_test.go`（约 65 行）、`planning_modules_test.go`、`workspace_images_test.go`、`invitation_image_preview_test.go`、`ports_test.go`（前 235 行）、`webhook_render_parity_test.go`（约 75 行）。
  - **没有逐行读的**：其余约 510 个文件、约 9.4 万行。其中 `asset_*`（71 个文件只读了 6 个）、`navigation_*`（29 个只读了夹具的一段）、`planning_*`（33 个读了 1 个）、`intake_*`、`deactivation_*`、`ending_*`、`reactivation_*`、`call_log_*`、`expire_logs_*`、`runtime_role_test.go`、`limits_test.go`、规模与演练的工具（21 个文件约 5200 行）基本只看了名字与下面的机械扫描。
- **对全部 583 个文件做的机械扫描**（脚本在 scratchpad，不进仓库）：顶层测试与辅助函数的索引（1304 个辅助函数、各被几个文件用）、文件之间经辅助函数的依赖图、对生产标识符的直接引用、`time.Sleep` 62 处逐处归类、`t.Parallel`、环境变量开关、裸 SQL、手工 `module.New`、各种等锁探针的用量、手抄的清单。
- **跨层对照**（只为第 5 节的重叠表）：`modules/issue/app/create_issue_test.go`、`modules/issue/adapter/http/issues_test.go:140-200`、`modules/notification/app/fanout_test.go` 与 `fanout_events_test.go` 的用例说明、`modules/planning/app/create_module_test.go` 的用例名、`modules/project/adapter/postgres/cascade_test.go` 的用例名；e2e 的 `i1`、`i17`、`i20`、`i21`、`h2-h4`、`w3`、`w11`、`k2` 的标题与 `k2-webhook-delivery.spec.ts` 前 140 行、`e2e/fixtures/assert/catalog.ts` 的存在。
- **跑过的**（都不起容器）：
  1. `go test -short -p 2 -count=1 -run '^$' ./internal/bootstrap`：只编译，缓存热时 2.1 秒。
  2. 用 `-overlay` 改一个测试文件的一行注释再编译（探针在 `.superpowers/sdd/final-reviews-1224/tmp/S32/`）：墙钟 4.6 秒、CPU 15.7 秒；测试二进制 62 MB。
  3. `go test -short -p 2 -count=1 -v -run . ./internal/bootstrap`：46.9 秒，**包的结果是 FAIL**（见 S32-02）；141 个顶层测试不要 Docker 而通过（合计 35 秒，其中 32 秒是一条），542 个跳过，195 个因子测试全跳过而“通过”，1 个失败。
  4. 用 `-overlay` 加一个只数数的探针测试（同上目录的 `zz_probe_test.go`）：权限矩阵 407 行、3793 格、3089 格各起一个应用、151 个操作。
- **CI 与本机的用时**取自 `docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md` §5、§9 与 `P7c-measure-agpl-review.md` §5、§6，没有自己跑。
- 静态扫描：`findings.tsv` 里本片 983 条（`gocognit` 334、`prealloc` 134、`bodyclose` 117、`gocyclo` 92……），都是测试代码的线索；`gocognit` 最高的几条进了 S32-07，其余没有真实代价。`clones.txt` 里本片没有拷贝段。

## 2. 结论

这一片里最好的东西是真正只有组合层才测得了的那些：按契约穷举、带“会红”自检的权限矩阵；按 `pg_constraint` 读出来的删除与清理目录；每个写操作一行的锁次序目录；用闸门加锁等待探针、两种次序都跑的交错测试。它们的质量明显高于一般项目，交错测试确实能抓到它声称的竞态（去掉锁，探针到期即红，不会静默通过）。

问题不在单条测试，在**形状**：879 个测试串行跑在一个包里，每个测试各建一个库、各起一个完整的应用。按 P7c 终检的实测，本机三路之和已经是 1302 秒，README 写的不分路的 `make test`（整包期限 20 分钟）推算已经会超时；CI 靠按名字哈希分三路撑着，第 1 路最高到过期限的 66%，而路数再改要负责人批准。这是本片唯一的“重要”。

其余都是“一般”：README 写的 `go test -short ./...` 在这个包上是红的；清理目录的守卫核的是测试自己手抄的模块清单；与应用后台任务抢锁的同步靠各测试记得等，启动任务的清单手抄了五份、已经不一致；夹具没有收口（129 个被广泛使用的辅助函数里 90 个长在功能测试文件里，`issueWorld` 的 224 个方法分在 86 个文件）；同一条行为在模块层、组合层、e2e 接口版各断言一遍。

能不能放心在上面继续迭代：能，但每加一个里程碑量级的功能，这个包的用时还会涨一到两成（M8 的 16 天里涨了 21%），不重组的话下一次就要第四路。第 4 节给了分阶段的方案与估计。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S32-01 | 重要 | 架构 | 中 | 879 个测试串行跑在一个包里：本机不分路的 `make test` 推算已超过 20 分钟的整包期限，CI 靠按名字哈希分三路撑着，M8 的 16 天里用时涨了 21% |
| S32-02 | 一般 | 测试 | 高 | README 写的 `go test -short ./...` 在这个包上是红的（`TestIssueListAllOrders`），而且“只跑单元测试”仍要等一条 32 秒的慢上传 |
| S32-03 | 一般 | 测试 | 中 | 清理目录的守卫核的是测试自己手抄的模块清单，不是生产的 `schedule()`：新模块给了 Purger 却没接进清理任务，没有测试会红 |
| S32-04 | 一般 | 测试 | 中 | 测试与应用的后台任务抢同一个库的锁，同步靠各测试记得等（约 40 处加约 80 处）；启动任务的清单手抄五份，已经是 8、8、8、7、5 种 |
| S32-05 | 一般 | 测试 | 高 | 夹具没有收口：被 10 个以上文件使用的 129 个辅助函数有 90 个长在功能测试文件里，`issueWorld` 的 224 个方法分在 86 个文件，生产接线被手抄 22 处，造数有三种写法 |
| S32-06 | 一般 | 测试 | 中 | 同一条行为在三四层各断言一遍：36 个“…ThroughTheApp”与粗筛约 99 个纯 HTTP 进出的整应用测试，和模块层、e2e 接口版重叠；权限矩阵 3793 格里 3089 格各起一个应用 |
| S32-07 | 轻微 | 清理 | 高 | 清理项合并：只在环境变量下才跑的规模与演练工具约 5200 行混在默认测试里；名不副实的测试名与按阶段起的文件名；工作项的表清单手抄十余处、子集各不相同；过时的注释；重复的等锁辅助 |

### S32-01 879 个测试串行跑在一个包里，本机的 `make test` 推算已超时

- **位置**：`Makefile:14`（`GO_TEST_TIMEOUT ?= 20m`）、`Makefile:207-209`（`make test` 不分路）；`README.md:23`、`:31`；`tools/go-test-shard.sh:2-9`、`:20`（`cuts=(0 24 60 100)`）；`.github/workflows/ci.yml:22-32`；`server/internal/bootstrap/app_test.go:129-187`（每个测试起一个应用）、`issue_world_test.go:54-58`（每个世界一个库）、`server/internal/platform/postgres/pgtest/pgtest.go:80-100`；全包只有三处 `t.Parallel()`：`jobs_test.go:75`、`limits_test.go:141`、`permission_matrix_test.go:199`，都是子测试。
- **现状与证据**：
  - 879 个顶层测试里 738 个要 Docker。除权限矩阵的格子之外全部串行：每个测试 `CREATE DATABASE … TEMPLATE`、`newApp`、起 River 与 HTTP、经 API 注册五个账户建一个世界、停机、`DROP DATABASE`。`pgtest.NewDatabase` 有 141 处调用（另有 9 处 `NewDatabaseFrom`），`newIssueWorld` 一族出现在 262 个文件里。
  - 用时（各阶段记录里 `ok … internal/bootstrap` 一行，秒）：

    | 时间 | 测试数 | 本机三路 | 本机合计 | CI 三路 | CI 合计 |
    |---|---|---|---|---|---|
    | 2026-12-05（P1b 终检与最终分支 CI） | 787 | 256.0 / 420.8 / 446.5 | 1123 | 313.9 / 517.7 / 491.8 | 1323 |
    | 2026-12-21（P7c 终检与最终分支 CI） | 879 | 297.3 / 471.4 / 533.3 | 1302 | 310.0 / 629.0 / 665.6 | 1605 |

    16 天里测试多了 12%，CI 用时多了 21%。P7c 期间第 1 路最高 794.7 秒，是 1200 秒期限的 66.2%（`P7c-measure-agpl-review.md` §5）。
  - `tools/go-test-shard.sh:2` 写着“本地用 make test，不分路”，README 也这样教。本机三路之和 1302 秒已经超过 `-timeout=20m` 的 1200 秒；每一路各起一次容器、各迁一次模板库，不分路时省下两次（各几秒到十几秒），仍在 1260 秒以上。M6 收尾时记的本机整包是 840–860 秒（`M8-open-release/handoffs/M6-closeout.md:109`），两路时是 1128 秒（P1b 的 `cp0`），所以是 M8 的 P2–P7 期间越过去的。各阶段的本机门禁早已改跑 `make test-shard` 三次，没有人再跑不分路的 `make test`，所以没被发现。**这一条是按记录里的数推算的，我没有实跑**（要 Docker）。
  - 编译与链接不是问题：改一个测试文件后重编 4.6 秒（墙钟），二进制 62 MB。代价全在运行。
  - 分路的代价：桶号是名字的 CRC32，切点表按量出来的桶重定；加一批慢测试会让某一路变重，重定切点或加路都要负责人同意（脚本头与 `ci.yml:26-27`）。`TestPermissionMatrix` 一个测试在 CI 上 105–183 秒（`tools/go-test-shard.sh:8`），落在哪一路，那一路就重。
- **代价**：
  - 照 README 来的贡献者 `make test` 等 20 分钟得到 `panic: test timed out`（推算）。
  - 下一个里程碑量级的功能（P1b 到 P7c 加了 92 个组合测试）会把第 1、2 路推到八成的线上，届时只能加第四路或重组；每加一路多一个 runner 作业与一次容器启动。
  - 找一个测试：`go test -list` 是 879 个英文整句的名字；文件名前缀有的按领域（`issue_`、`asset_`、`planning_`），有的按机制（`interleaving_*` 14 个文件其实是工作区与项目成员关系的交错）、按阶段（`p5_*`）、按夹具（`request_*`、`row_lock_*`），成员关系一族散在 `deactivation_*`、`ending_*`、`demotion_test.go`、`reactivation_*`、`membership_world_test.go`。只能靠 grep。
- **建议**：
  - 先止血（小，但动的是预算，要负责人定）：让 `make test` 对这个包也走三路依次跑，或给本机另设期限；README 同步。
  - 根治见第 4 节的分阶段方案（大）。
- **裁定核对**：M8 设计 §15 C1（选了 (a) 加第三路，(b) 放宽期限、(c) 缩并行格、(d) 维持都未选；没有讨论过拆包或包内并行）；`M8-open-release/handoffs/M6-closeout.md:109-128`（记了整包期限的约束与分路的来历）；M4 P14 plan `:55`“数据库/testcontainers 套件绝不并行”是各阶段跑门禁的做法，不是对包结构的裁定；P7c §7 的遗留里没有本机 `make test` 超时这一条。

### S32-02 `go test -short ./...` 在这个包上是红的

- **位置**：`server/internal/bootstrap/issue_list_orders_test.go:37-40`、`:96-98`；`server/internal/bootstrap/asset_transfer_slow_test.go:19-26`；`README.md:28`。
- **现状与证据**：README 写“只跑单元测试、跳过需要 Docker 的集成测试：在 `server/` 下执行 `go test -short ./...`”（M0 设计 `:268` 的约定）。`TestIssueListAllOrders` 在每个子测试里才调 `seedListOrder`（经 `pgtest.NewDatabase` 跳过），计数器 `orders` 在子测试里才加；`-short` 下子测试全跳过，父测试走到 `:96` 的 `if orders != 25 { t.Fatalf(...) }`。实跑：`go test -short -p 2 -count=1 -v -run . ./internal/bootstrap` → `issue_list_orders_test.go:97: executed 0 orders, want 25 in each of four shapes`，包 FAIL，46.9 秒。另外 `TestRawStorageDefaultSlowUpload` 用 `unreachableDB` 起应用，不经 `pgtest`，`-short` 下照跑 32 秒（它有意用真实时长，注释写了理由）。
- **触发条件与后果**：没有 Docker 的贡献者照 README 跑，`./...` 的退出码非零，而且要等 47 秒。
- **建议**（小）：`TestIssueListAllOrders` 的计数检查前加 `if testing.Short() { t.Skip(...) }`，或把 `seedListOrder` 之前先调一次会跳过的入口；慢上传一条加 `testing.Short()` 跳过。可以加一条不要 Docker 的守卫：CI 第 0 路多跑一次 `go test -short ./internal/bootstrap`（约 15 秒），以后不会再坏。
- **裁定核对**：`docs/v0/M0-foundation/M0-design.md:268`、`specs/P2-server-platform.md:243`（`-short` 的约定）；没有把 bootstrap 排除在 `-short` 之外的裁定。

### S32-03 清理目录的守卫核的是测试自己手抄的模块清单

- **位置**：`server/internal/bootstrap/purge_catalog_test.go:80-90`（`providedPurgeTables`）、`:153-182`；`issue_retention_sets_test.go:22-24`（`retentionPurge`，8 个模块，少 `webhook`）；`asset_image_retention_fixture_test.go:126-135`；`purge_runtime_test.go:49-62`、`:118`、`:209`；生产的清单在 `app_serve.go:33`（行内字面量，取不出来）。
- **现状与证据**：
  - `TestPurgeCatalogCoversTablesAndIncomingKeys` 的说明是“Dropping a cleaner … must fail”。它核的是：带 `deleted_at` 的表恰 38 张，每张在 `providedPurgeTables` 里恰有一个清理者。`providedPurgeTables` 是测试自己按九个模块逐个 `X.Provide(pool).Purger.Tables()` 拼出来的，与 `app_serve.go:33` 交给 `newPurgeDeleted` 的那一份没有关系。
  - 唯一走生产清单的是 `TestPurgeDeletedRunsWithRuntimeRole`：起真应用，用 `BEFORE DELETE` 触发器记下实际删除的次序，断言等于手写的九个模块名（`:209`）。它能抓住“生产漏掉或调换了已有的某个模块”（S03 提的“漏接一个模块没有直接的测试”，对已有的九个不成立）。但它的表清单（`:118`）与触发器分组（`:49-62`）也是手写的。
- **触发条件与后果**：加第十个带软删除表的模块时，目录测试因 38 变 39 而红，开发者把新模块加进 `providedPurgeTables`、改掉 38，测试即绿；`purge_runtime_test.go` 的两份手写清单里没有新表，仍绿。此时生产的 `schedule()` 没有接这个模块，它的软删行过了保留期永远不物理删除，没有任何测试会红。同理，守卫名字说的“每张表恰有一个清理者”其实是“某个模块声称清它”，不是“清理任务会清它”。
- **建议**（小）：把 `app_serve.go:33` 的清单提成一个函数（如 `purgeModules(w *wiring) []purgeModule`），`purgeModule` 带出 `Tables()`；目录测试改读它（用 `unreachableDB` 建应用即可，不需要库），`retentionPurge` 与 `imagePurgeModules` 需要子集时从它筛。`purge_runtime_test.go` 的表清单改为从同一处取。
- **裁定核对**：M4 设计 3.21、6.6（清理放在 bootstrap、按序）；`slices/S03-bootstrap-audit.md` 的 S03-03 记了“模块清单在 bootstrap 里手写十处”，说的是生产一侧；测试一侧的这个缺口没有裁定。

### S32-04 与后台任务抢锁的同步靠各测试记得等，启动任务的清单手抄五份

- **位置**：`server/internal/bootstrap/issue_world_test.go:88-112`（`waitForStartupRuns` 与它 17 行的使用说明）；`notification_fixture_test.go:167-204`（`waitForFanouts`）；同一份清单的另外四份：`all_periodic_jobs_test.go:49-53`、`:62-63`，`issue_draft_publish_test.go:158-159`，`runtime_role_test.go:276-277`（7 种，少 `asset.cleanup`），`purge_scale_fixture_test.go:50-53`（5 种，少 `asset.cleanup`、`cleanup.expire_logs`、`webhook.relink`）；探针基础设施：`request_locks_test.go:28-194`、`request_app_test.go:26-120`、`startup_run_stand_in_test.go`、`row_lock_probe_test.go`、`row_lock_fixture_acquisition_test.go` 等 11 个文件约 1840 行；`server/internal/platform/postgres/pgtest/lockwait.go:14-23`。
- **现状与证据**：
  - 交错与锁次序的测试多数建在 `issueWorld` 上：应用整个活着，八个启动即跑的周期任务、通知的 fan-out、Webhook 的投递都在同一个库里取同样的行锁。于是有三样补救：
    1. `waitForStartupRuns`（约 40 处、37 个文件）：注释自己写着哪几类测试必须等、为什么不能每个世界都等（“would double the package's run time”）。
    2. `waitForFanouts`（约 80 处、50 个文件）。
    3. 按请求身份认等待者的 `requestProbe` 一套，加上给它自己写的测试（`TestRowLockProbe*`、`TestRequestLockProbe*`、`TestRowFixtureAcquisition*` 等十余条）。
  - 这一类偶发已经出过至少三次，每次都是逐例补等待：M7 P1b 的 R10（`lockwait.go:18-23`）、P1a 的 T5“四处锁检查之前 `waitForFanouts`”（`P1a-flaky-tests-guards-review.md:41`）、`issue_world_test.go:91` 记的 P8 T14。
  - `waitForStartupRuns` 等的八种任务是手写的。没有任何测试把它与生产实际注册的 `RunOnStart` 任务对上（`TestAllPeriodicJobsRun` 只保证这八种都在，多一种不会红）。五份清单现在就不一致：8、8、8、7、5。
- **触发条件与后果**：下一次加一个启动即跑的周期任务，或一个新的事件订阅者去锁项目行或工作项行：`waitForStartupRuns` 不等它，建在世界上的锁测试里它偶尔排在测试持有的锁后面，表现为偶发失败——正是 T14 那一类，而且要到 CI 上才撞得见。哪些测试该补等待，没有清单可查，只有那段注释。
- **建议**（中）：
  - 启动任务的清单从生产取：`schedule()` 里已经有 `definitions`，留一个只读的出口（或让 `jobs.New` 的返回值给出周期任务的 kind），`waitForStartupRuns`、`publishSnapshot` 的过滤、`TestAllPeriodicJobsRun` 的期望都从它来，另加一条“集合恰等”的守卫。
  - 给锁测试一个“安静的世界”：建完数据即等启动任务与 fan-out 清空（现在 `newObservedIssueWorld` 已经这样做，`issue_world_test.go:80-84`），作为这一类测试的默认入口，而不是各测试自己记得调。经手工接线的路由做交错的那些（`serialize*`、`inBothOrders*` 一族，32 个文件约 75 处）可以在竞态之前先停掉应用（`runBuiltAppWithStop` 已经给了 `stop`），那样连 `requestProbe` 都可以换回 `pgtest` 的探针。
- **裁定核对**：M7 P1b spec R10（按语句名认等待者）；`issue_world_test.go:88-105` 的注释是现行约定，写明“每个世界都等会让包的用时翻倍”，所以默认不等是有意的；清单要不要从生产取、有没有守卫，没有裁定。

### S32-05 夹具没有收口

- **位置**（各举几处，数是对全包的扫描）：
  - 通用辅助长在功能测试里：`decodeAnswer` 在 `permission_matrix_test.go:153`（230 个文件在用）、`openPool` 在 `sessions_test.go:36`（107）、`queryIDs` 在 `deactivation_test.go:305`（103）、`createdProject` 在 `project_writes_test.go:236`（103）、`holding` 在 `project_write_locks_test.go:189`（79）、`sendInBackground` 在 `workspace_test.go:137`（65）、`call` 在 `account_test.go:26`（49）、`clockAt` 在 `issue_collaboration_clock_test.go:25`（42）、`waitForCompletedKinds` 在 `all_periodic_jobs_test.go:82`（28）。
  - `issueWorld`（`issue_world_test.go:34-42`）：名字是工作项的，实际是全包的通用世界；224 个方法分在 86 个文件。
  - `fakeIssueProjects`：类型在 `ports_test.go:236`，19 个方法分在 `ports_test.go`、`asset_parent_ports_test.go:18`、`issue_intake_projects_test.go:16`、`issue_list_directories_test.go:34-42`、`issue_ports_test.go:20`（S06 的线索属实）。
  - 手抄生产接线：`issue_writes_test.go:113-125`（`newIssueModuleWithConfig`，一行约 700 字符）、`notification_fixture_test.go:140-157`、`project_connection_test.go:86-90`、`planning_cycles_test.go:214-231`、`app_test.go:276`、`asset_host_matrix_test.go:29-31` 等，`X.New(X.Deps{…})` 共 22 处、14 个文件（`issue.New` 6 处、`planning.New` 5 处）；另有 `access.New` 9 处（如 `interleaving_growth_test.go:108-111` 的 `authorizerOn`）。
  - 造数三种写法：经 API（`issueWorld`）、经模块的 store（`permission_matrix_seed_test.go` 一族）、裸 SQL（`project_deletion_test.go:99-155` 等；`INSERT INTO` 213 处、85 个文件，其中 `INSERT INTO issues` 18 处、14 个文件，`INSERT INTO webhooks` 3 处：`webhook_fixture_test.go:25`、`permission_matrix_webhook_test.go:121`、`webhook_locks_test.go:138`）。
- **现状与证据**：1304 个辅助函数里 817 个被别的文件用，129 个被 10 个以上文件用，其中 90 个定义在同时放着测试的文件里；平均每个测试文件依赖另外 6.6 个文件里的辅助函数。世界与夹具的构造函数约 40 个、十来族（`issueWorld` 及其约 20 个变体、M3 的 `memberWorld`、`endingWorld`、`deactivationWorld`、五个 `*Race`、矩阵的种子、`twoProjects`、`splitRoles`、导航的四个世界、规模与演练的夹具）。手工接线的函数上写着“as bootstrap wires it”，其实是抄的：`newIssueModuleWithConfig` 与生产的 `issueModule()`（`app_modules.go:54-74`）今天就有三处不同（`Tx` 不包 `busyTx`、没有 `LinkCrawler`、`Clock` 由调用方给），是有意留的缝，但注释没有说。仓库里已经有照生产接线的写法：`webhook_render_parity_test.go:42-68` 直接建 `wiring` 调 `w.wire(…)`，资产一族用 `newAppWithFactories`。
- **代价**：
  - 拆包的第一道障碍就是它（见第 4 节）：方法不能跨包，辅助函数的家不明。
  - 给 `issue.Deps` 加一个必给的依赖：生产改一处，测试要改 6 处，漏改的编译照过（结构体字面量可以缺字段），到跑到那条路径才空指针（S16-03 记了生产一侧同样的事）。
  - 给 `project.IssueProjects` 加一个方法：要去五个文件里找 `fakeIssueProjects` 该加在哪。
  - 改 `issues` 表的必填列：18 处裸 `INSERT` 逐个改。
  - 新写一个测试要先 grep 出 `w.newCycle`、`w.hookTo`、`w.turnModulesOn` 在哪、有没有。
- **建议**（中，纯搬移为主）：
  1. 通用辅助搬进按职责命名的夹具文件（`fixture_app_test.go`、`fixture_http_test.go`、`fixture_db_test.go`、`fixture_locks_test.go`、`fixture_jobs_test.go`），`issueWorld` 的方法按领域收进 `world_<领域>_test.go`，`fakeIssueProjects` 收成一个文件。
  2. 手工接线改为从生产的 `wiring` 出发：一个 `wireOn(t, pool, cfg)` 跑 `provide`、`dispatchEvents`、`share`，测试覆盖要换的字段（`authorizer`、`tx`、`events`、`businessClock`、`projectWrites`）再调 `w.issueModule()` 等；有意不同的地方写在调用处。
  3. 每张表一个种子函数，裸 `INSERT` 收进去。
- **裁定核对**：`project_deletion_test.go:96-98`、`:115-117` 写明删除目录的种子“不依赖模块有哪些写操作”，裸 SQL 在那里是有意的；别处没有裁定。负责人的质量要求里有“无上帝文件”（记忆中的 code quality bar），`issueWorld` 是测试里的同类。

### S32-06 同一条行为在三四层各断言一遍

- **位置**：`server/internal/bootstrap` 里名字带 `ThroughTheApp` 的 36 个测试（规划 17 个、收集 8 个、通知 7 个、导航 4 个）；粗筛出的约 99 个测试体里只有 HTTP 进出的整应用测试（如 `issue_list_encoding_test.go:10`、`planning_modules_test.go:80`、`:153`、`:184`）；`permission_matrix_issues_test.go:48-99`、`:154-202`；对面的 `e2e/stories/**` 接口版故事与各模块的 `app`、`adapter` 测试。五条主线的逐层对照在第 5 节。
- **现状与证据**：
  - 组合层的整应用测试与 e2e 的接口版故事是同一种测试：都是真库、真应用、只走 HTTP。差别只在一个用 `newApp` 加测试配置、一个用发布的二进制。两边各有一套 Webhook 接收器（`webhook_receiver_test.go:30` 与 `e2e/fixtures/webhook.ts`）、各有一套读 `pg_constraint` 的删除目录（`workspace_deletion_catalog_test.go:43` 与 `e2e/fixtures/assert/catalog.ts:17`、`:60`）。
  - 组合层又把模块层已经用替身测过的规则逐条再走一遍。例：建模块的拒绝次序与名字唯一，`planning/app/create_module_test.go` 五条，组合层 `TestCreateModuleThroughTheApp`、`TestCreateModuleRefusals`、`TestCreateModuleLeadAndMembers` 三条，矩阵里 `createModule` 59 格，e2e 再有接口版与页面版。畸形查询串答 400，`issue/adapter/http/list_query_test.go` 与 `issue_list_encoding_test.go:10` 各一份。
  - 权限矩阵里夹着非权限的断言：`createsTheIssue`（`permission_matrix_issues_test.go:154-176`）对每个获准的列再核默认状态、优先级 `none`、排序 65535、编号；四条 422 的变体（别的项目的状态、别的项目的标签、收集状态、访客负责人）各乘 12 列，每格一个库加一个应用。矩阵共 3793 格，3089 格各起一个应用；`updateIssue` 一个操作 230 格，`createIssue` 97 格。
- **代价**：
  - 改一条规则，例如“新建工作项不再自动关注负责人”，要改 `issue/app/create_issue_test.go:116`、`issue/adapter/postgres/issues_test.go:95`、`issue_writes_test.go:53-56`、`notification_issue_writes_test.go` 的期望、e2e 的 `i1-create-issue.spec.ts:199` 与页面版：五处、两种语言。
  - 这些测试每个要起一个应用，是 S32-01 用时的主要来源之一。
- **建议**（中，逐族做）：
  - 立一条分工并写进测试的约定：规则的穷举在模块层（替身）；组合层只留必须看库内部或跨模块才成立的断言（锁、事务边界、目录、任务、事件到订阅者的组成、两套实现的互核）；每个故事的主路径与一两个拒绝留给 e2e 接口版（那是负责人定的对等，不动）。
  - 照这条线，“…ThroughTheApp”一族里只做 HTTP 进出、模块层已有同一断言的用例可以删或并；矩阵里校验类的变体行（带 `refusal:` 的有 28 行）只留一个获准的列与一个被拒的列（“被拒的人看不到校验结果”这一条权限含义还在），估计能去掉两三百格。
  - 先别动的：目录守卫、交错、锁次序、矩阵的权限格、`TestDecideManyIsAuthorizeOnTheMatrixSeed` 这类互核。
- **裁定核对**：M3 设计 9.2（矩阵“逐格”断言、每个操作一行）——矩阵的穷举是裁定，建议只动其中非权限的变体行，要负责人点头；M8 设计 §1 的“对等”与 K17（每个故事有接口版与页面版）——e2e 一侧不动；`slices/S35-e2e.md` 的 S35-08 从 e2e 一侧记了同一件事。组合层与模块层怎么分工，各 M 的设计里没有写。

### S32-07 清理项合并

- **规模与演练的工具混在默认测试里**：`issue_scale_*`、`issue_list_scale_*`、`purge_scale_*`、`planning_freeze_scale_*`、`notification_*scale*`、`issue_patch_benchmark_test.go`、`files_cleanup_drill_*` 等 21 个文件约 5200 行、十余个顶层测试，只在 `NERVE_MEASURE_SCALE`、`NERVE_LIST_SCALE`、`NERVE_PURGE_SCALE`、`NERVE_FILES_DRILL` 设了才跑（`issue_scale_test.go:20`、`issue_list_scale_test.go:79`、`purge_scale_test.go:23`、`files_cleanup_drill_test.go:24`），Makefile 与 CI 里没有入口，用法只在各阶段的 plan 里。它们每次都编译，但从不在 CI 上运行，表结构变了要到有人手动跑才知道；`purge_scale_fixture_test.go:50-53` 的启动任务清单停在 M6 的五种就是例子。建议加 `//go:build scale` 或挪进子包，Makefile 给一个 `make measure-…`。
- **名不副实**：`TestNewAppCrawlJobCatalog`（`app_test.go:267`）、`TestNewAppNotificationJobCatalog`（`notification_deletion_test.go:29`）、`TestNewAppNavigationJobCatalog`（`navigation_fixture_test.go:190`）都不调 `newApp`，测的是模块的 `New(...).Jobs()` 与 `jobs.New`，是模块层的测试；`p5_member_roles_test.go` 等四个文件与 `TestP5ReadBoundary` 按阶段起名；`navigation_favorites_interleaving_again_test.go`。
- **手抄的表清单**：“工作项一侧的表”手写了十余处（以 `[]string{"issues", "issue_…` 开头的字面量就有 11 处），子集各不相同：`issue_interleaving_test.go:289`（6 张，`workItemRows` 靠它数“被拒的写什么也没写”，不含后来加的 `issue_mentions`、`issue_description_versions`、`issue_comments`）、`issue_description_atomic_test.go:116`、`issue_event_writes_test.go:248`、`issue_sort_order_test.go:21`（各 7 张）、`issue_collaboration_interleaving_test.go:273`（11 张）、`issue_world_test.go:273-289`（另 11 张）、`issue_write_locks_test.go:189` 的 `issueTables`（锁屏障，M6 的 `cycles`、`modules`、`cycle_issues`、`module_issues` 与 M5 的 `file_assets` 不在内）。事务是整体回滚的，今天没有错；建议收成一处，能从目录读的从目录读。
- **过时或不准的注释**：`workspace_deletion_catalog_test.go:305`、`:319`（“until link/draft creation is available through the API”，两个接口早已有了）；手工接线上的“as bootstrap wires it”（见 S32-05）。
- **重复的等锁辅助**：`awaitLockWait`（`webhook_delivery_test.go:312-329`）是 `pgtest.WaitForLockWait` 的又一份，且在活着的应用旁数“任何等锁的后端”，与 `pgtest/lockwait.go:14-23` 自己立的规矩不一致（今天那一刻没有别的后端会碰 `issue_labels`，不会错）。
- **两种写法并存**：880 个测试里 264 个没有说明（`issue_*` 107 个、`asset_*` 68 个），176 行超过 250 字符（最长 754）；后期的测试常是一个函数一两百行、`t.Fatal(page)` 这样不带期望的失败信息（`issue_list_encoding_test.go:23`），认知复杂度最高到 191（`issue_hierarchy_events_test.go:113`）。早期的测试每条有成段的说明。新写的测试建议照早期的写。
- **在别的 goroutine 里调会 `t.Fatal` 的辅助**：`sessions_test.go:117`、`webhook_chain_test.go:129`、`jobs_test.go:194`。只在失败路径上有差别（那个 goroutine 退出、主测试等到自己的期限），顺手改成返回错误。
- **建议的工作量**：合计小到中。
- **裁定核对**：M4 `plans/closeout.md:154` 给的是手动跑规模测试的命令（`NERVE_MEASURE_SCALE=1 … -timeout=40m`），默认不跑是有意的；其余没有裁定。

## 4. 架构与 SOLID

**这个包里其实是四种测试**（按测试体里直接用的装置粗分，880 个里）：

| 种类 | 约数 | 例 | 该在哪 |
|---|---|---|---|
| 整应用、走 HTTP、看库 | 约 630 | `newIssueWorld` 一族 | 组合层，但不必与组装根同包 |
| 手工接线的模块或用例加真库（为了塞闸门） | 约 50 | `interleaving_*`、`newIssueRoute` | 组合层，白盒 |
| 只要库（目录、命令行、角色） | 约 35 | `purge_catalog_test.go`、`users_test.go` | 组合层 |
| 组装根自己的单元测试及其他 | 约 160（其中 141 个不要 Docker） | `ports_test.go`、`events_test.go`、`gate_test.go` | 留在 `bootstrap` |

**十万行放在一个包里合不合理**：编译、链接不是理由（4.6 秒）。不合理的地方是三件：`go test` 的整包期限与串行（S32-01）、Go 的方法与未导出标识符把所有夹具绑在一个包里（S32-05）、测试的归属看不出来。合理的地方也有：这些测试确实都要组装根，而 `archtest` 规定只有组装根能同时导入各模块。

**能不能按领域拆，障碍是什么**：

1. 全部是 `package bootstrap` 的内部测试。扫描的结果（两种口径，差在算不算注释与字符串里出现的名字）：350–400 个文件、6 万到 7 万行不直接引用组装根任何未导出的标识符，只经辅助函数到 `startApp`；其余 180–230 个文件、3.3 万到 4.4 万行直接用未导出的东西（用得最多的是 `assetComponents` 31 个文件、端口适配器 `issueProjects` 29、`jobInserter` 21、`newDispatcher` 20、`newWriteGate` 16、`eventTypes` 15、`newIssueJobTx` 15、`newClock` 13）。前一类可以搬走，后一类搬不走。
2. 前一类依赖的辅助函数长在后一类的文件里，`issueWorld` 的方法又不能跨包（S32-05）。先收口夹具，才谈得上拆。
3. 要一个可导入的测试支撑包。`bootstrap.Serve` 已经导出，但它用内嵌的前端与 `logging.New`；测试要的是 `newApp` 加 `testWebUI`、还要连接池的工厂。需要在 `bootstrap` 导出一个窄的只给测试的入口，由 `archtest` 像管 `pgtest` 那样限定只许测试导入。
4. `pgtest` 是每个测试二进制一个容器。拆成七八个包就是七八个容器，各多一次启动与模板迁移；`go test ./...` 默认按 CPU 数并行跑包，容器会同时在。今天已有 17 个包各用各的容器，不是新问题，但与“数据库套件绝不并行”的门禁习惯相左，要负责人知道。
5. 计时断言：`webhook_due_test.go`、`webhook_backlog_test.go`、`gate_test.go`、`gate_across_test.go`、`issue_pool_test.go`、`limits_test.go` 等约二十个测试有墙钟的上界（如 `refetchLimit` 600 毫秒、`gate_across_test.go:63` 的 750 毫秒窗口，都有 spec 的出处）。并行之后 CPU 争用会让它们变紧，要单独留在串行的一处。
6. 两处跨家族的共用：矩阵的种子被 `webhook_render_parity_test.go` 与 `access_*_test.go` 复用；矩阵的豁免表按名字引用“本包的测试”（`packageTests(t, ".")`）。
7. CI 的分路脚本按“一个包、名字哈希”写的，路数与切点受批准约束。

**一个可行的方案与估计**（用时都是估计，没有实测，把握低）：

| 阶段 | 做什么 | 工作量 | 得到什么 |
|---|---|---|---|
| 0 | S32-02、S32-03，S32-04 的清单从生产取 | 半天到一天 | 守卫补齐，`-short` 变绿 |
| 1 | 夹具收口（S32-05 的 1、2），规模与演练工具加 build tag；纯搬移，不改断言 | 2–3 天 | 找得到夹具；拆包的前提 |
| 2a（先试） | 包内并行的试验：给只走 HTTP、没有计时断言的家族在世界的构造里 `t.Parallel()`，限流照矩阵的做法（`matrixApps = 8`） | 1 天出数 | 不搬文件就知道并行能快多少、哪些测试受不了争用 |
| 2b | 建测试支撑包，把那 350–400 个黑盒文件按领域搬成六到八个包（工作项、规划、文件、通知与导航、Webhook、工作区与项目、权限矩阵）；白盒的约 200 个文件留在 `bootstrap` | 1–2 周，多为脚本化的搬移 | 每包自己的期限，`go test` 按包并行；本机 `make test` 估计从约 21 分钟降到最大一包的用时（工作项一族约占 27% 的行数，估 5–7 分钟）；CI 估计可回到一到两路，哈希分路脚本可以退役 |
| 3 | 照 S32-06 的分工瘦身：删并“…ThroughTheApp”里与模块层重复的、矩阵里校验类变体的多余列 | 逐族做，每族半天到一天 | 估计少起 200–300 次应用 |

顺序上 0、1 没有争议，可以直接做；2a 便宜，先做它再决定 2b 值不值；2b 与 3 动结构与裁定（矩阵、CI 的路数），要负责人定。

**值得保留的做法**：

- 守卫都带“会红”的自检：`TestMatrixViolationsCatchesEachGap`、`TestKeysRefuseATableWithoutItsParent`、`TestPurgeCatalogRejectsEachGap`、`TestDeletionViolationsCatchesEachGap`。
- 目录驱动：新表、新操作、新外键不用人记得加测试，守卫自己红。
- 矩阵的数据只备一次，写的格子各拿一份 `NewDatabaseFrom` 的拷贝并行跑。
- 每个等待都有期限；`pgtest.Soon` 管住测试自己的语句。
- 防空转：矩阵数“该核的答案”与“核过的答案”，规模测试先断言夹具非空。

## 5. 测试

**有价值的**（建议原样保留）：权限矩阵及其覆盖守卫；删除与清理的目录守卫（`project_deletion_test.go`、`workspace_deletion_test.go`、`issue_deletion_test.go`、`purge_catalog_test.go`、`purge_runtime_test.go`）；锁次序目录（`project_write_locks_test.go`、`issue_write_locks_test.go`、`planning_write_locks_test.go`、`webhook_locks_test.go`）；交错（`interleaving_*`、`issue_*interleaving*`、`*_races_test.go`）；契约驱动的整程序测试（`contract_test.go` 的 401、400、响应头）；`webhook_external_types_test.go`（23 种外部事件，与 `webhookdomain.ExternalTypes()` 两个方向都对，见第 6 节）；两套实现的互核（`access_decide_many_test.go`、`access_readable_projects_test.go`、`webhook_render_parity_test.go`）。

**五条主线逐层对一遍**（S32-06 的证据）：

| 主线 | 模块 domain 与 app（替身） | 模块 adapter | bootstrap | e2e | 重复的断言 |
|---|---|---|---|---|---|
| 建工作项 | `issue/app/create_issue_test.go:116`、`:225`、`:278`、`:313` | `issue/adapter/postgres/issues_test.go:95`；`adapter/http/issues_test.go:74`、`:148` | `issue_writes_test.go:39`；矩阵 `createIssue` 7 行 97 格（`permission_matrix_issues_test.go:48-99`）；`issue_interleaving_test.go:315` | `i1-create-issue.spec.ts:24`（页面）、`:199`（接口） | 默认状态、编号、排序、“各行同一时刻、都是创建者写的”、创建者与负责人被关注：4 遍；四条 422：app、矩阵（4 行 × 12 列）、http 映射各一遍 |
| 删项目、删工作区 | `project/app/delete_project_test.go:36` | `project/adapter/postgres/cascade_test.go:210`、`:259` | `project_deletion_test.go:206`、`:287`、`:344`；`workspace_deletion_test.go:97`；`interleaving_deletion_test.go` | `w3-workspace-settings.spec.ts:32`；`i17-delete-issue.spec.ts:46`、`:169` | “它下面每张表的行同一时刻由删除者软删、别的项目不动”：3 遍，其中读目录的守卫 Go 与 TypeScript 各实现一份 |
| 通知 | `notification/domain/recipients_test.go`；`app/fanout_test.go:68`；`app/fanout_events_test.go:81` | `notification/adapter/postgres` | `notification_issue_writes_test.go:188`（逐字段）；`notification_mentions_test.go:39`；`notification_list_test.go:168` | `h2-h4-notifications.spec.ts:36`；`h5-h7-notification-inbox.spec.ts` 与页面版 | 谁收到、以创建者、负责人还是关注者的身份、不发给写的人：4 遍。组合层这一条有它独有的价值：只有它核“工作项模块发出的事件长什么样”与“通知模块期望什么样”对得上 |
| Webhook 投递 | `webhook/domain/signature_test.go`、`retry_test.go`；`app/drain_test.go`、`app/ping_test.go` | `webhook/adapter/postgres/chains_test.go` 等 | `webhook_delivery_test.go:112`、`:169`；`webhook_external_types_test.go:137`；`webhook_retry_test.go:107`；`webhook_ping_test.go:32` | `k2-webhook-delivery.spec.ts`（K2、K4、K5、K7 的接口版）；K12 的页面版 | 签名可验而改了正文或 t 不过、每种事件恰一次、500 之后重试、记录里有请求与应答：3–4 遍；接收器夹具两份 |
| 权限 | `access/domain/rules_test.go`、`decide_test.go`；各模块 app 里对假 Authorizer 的拒绝 | 各模块 http 的 403、404 映射 | 矩阵 3793 格；各功能自己的权限测试（`issue_comment_permissions_test.go`、`asset_content_permissions_test.go`、`project_visibility_test.go` 等） | `i20-guest-boundary.spec.ts:27`；`w11-guest-bounds.spec.ts:31`、`:101`；`p2-visibility.spec.ts` | 访客只看自己的、非成员 404、成员 403：3 遍。矩阵是唯一按契约穷举的一层，别处是抽样 |

**夹具**：见 S32-05。清楚的是 M3 一族（`race`、`growthRace`、`memberWorld`，每个类型开头有一段说明它是什么世界）与矩阵的种子；不清楚的是 `issueWorld` 的方法与各处的 `seed*`。互相依赖：`imageRetentionWorld`、`parityWorld` 等叠在 `issueWorld` 或矩阵种子上；`issueWorld` 又依赖 `contract_test.go`、`project_writes_test.go`、`permission_matrix_test.go`、`account_test.go` 里的辅助函数。

**时间与轮询**：62 处 `time.Sleep` 逐处看过，分四类：

- 带期限的轮询的步长（约 35 处）：没有问题。
- “没有发生”的固定等待（`call_log_run_test.go:82`、`jobs_test.go:204` 各 1 秒）：只可能假通过，不会假失败，其后还有日志次序的断言兜着。
- 有意的真实时长（`asset_transfer_slow_test.go` 32 秒、接收器里模拟慢应答的 20 毫秒到 1.5 秒、`webhook_backlog_test.go:241` 等到进程起来满 3 秒）：都有 spec 出处，代价是用时。
- River 通知冷却的间隔 `insertNotifyGap`（120 毫秒，约 15 处）：复制了 River v0.47 的内部行为，注释写明升级后要核（`webhook_external_types_test.go:99-102`、`notification_fixture_test.go:206-216`）。

真正对负载敏感的是墙钟上界的断言（第 4 节障碍 5 列的那些）。串行跑时余量是够的，记录里也没有它们偶发的条目；并行化时要留意。可能偶发的另一类是 S32-04。

**交错测试是否真的能抓到它声称的竞态**：能。三种写法我各读了几份：

- 闸门塞在替身的端口调用里，加 `pgtest.WaitForLockWaitOn`（M3 一族）：先证第一方停在闸门，再证第二方在指定的表上等锁，才放行，然后断言两边的结果，两种次序都跑。把锁去掉，探针 5 秒到期即红。
- `holding` 持一行，加 `requestBlocked` 按请求自己的 PID 认等待（M4 之后）：还断言等待时持有的锁的强度（`requestRowLock`、`lockOn`）与“等待时还没有写过任何表”（`requestWrittenTables`）。
- 受控的外部步骤（`controlledAssetSeal`）：把两个请求都停在对象存储的一步，逐个放行。

两点保留：其一，M3、M4 一族的竞态走的是测试手工接的模块（S32-05），证的是模块代码的取锁次序，不是生产接线；取锁次序由模块决定，风险小。其二，`issue_write_locks_test.go:189` 的屏障表没有包含 M5、M6 之后工作项写操作会碰的表，“第一把锁是项目行”对这些表没有约束力；我没有找到别处补上这一点的守卫，也没有逐个核，记为低把握的观察（S32-07 里）。

**关键路径上缺的**：新模块的清理接线（S32-03）；启动任务集合的守卫（S32-04）；不要 Docker 的那 141 个测试没有单独的入口（S32-02）。

## 6. 核过、没有问题的

- **编译与链接的代价**：改一个测试文件重编 4.6 秒，不是问题（S32-01 里已写）。
- **测试之间的隔离**：全包没有 `t.Setenv`、`os.Setenv`、`t.Chdir`、`slog.SetDefault`；包级变量只有只读的表与一个 `http.Client`。每个测试自己的库、自己的端口（`127.0.0.1:0` 加 `addr_file`）。清理的次序对：`pgtest.NewDatabase` 的 `DROP DATABASE … WITH (FORCE)` 最先登记、最后执行。
- **`runBuiltAppWithStop` 读两次 `done`**（`app_test.go:146-187`）：`done` 发送之后即关闭，启动失败的路径上第二次读得到零值，不会卡住；`TestAppFixtureStartupFailureClosesResources` 用子进程证了这一条。
- **`interleaving_deletion_test.go:253` 的 `time.Sleep(1200ms)`**：只在已经判定失败的分支里，为了让失败信息准确，不影响通过的路径。
- **`webhook_external_types_test.go` 的 23 种写**（S13 的线索）：`:173` 把“全收”的接收器收到的类型集合与 `webhookdomain.ExternalTypes()` 比等，`:197-206` 把按种类分的接收器逐个比；手写的清单少写一种、生产多一种、某种的 `Subscribes` 分支漏了，三种情况都红。
- **`purgeWorker` 遇到读不懂的游标**（S03 的线索）：有测试。`purge_worker_test.go:37-48`（`output` 为 null、版本 2、未知模块都不调清理者并返回错误）、`purge_test.go:115-119`、`purge_cursor_test.go:36-40`（未知字段、多余数据、超长）。它们钉住的行为就是 S03-01 说的“返回错误、交给 River 重试”，行为该不该改归 S03。
- **“漏接一个已有的清理模块”**（S03 的线索）：`purge_runtime_test.go:209` 以触发器记下的实际删除次序与九个模块名比等，会红。缺口只在新模块（S32-03）。
- **`UpdateProject` 在锁下判定被拒**（S06 的线索）：`interleaving_writes_test.go:62-150`（降级在先，写等工作区行，之后 403，两种次序）；`interleaving_not_found_test.go:70` 与 `interleaving_deletion_test.go:105`（项目或工作区在等待中被删）。走的是手工接的 project 模块。
- **`GET /me`、`PATCH /me` 在真库上先锁账户行**（S04 的线索）：`asset_image_account_first_test.go:23-24`，整应用、表级屏障下第一条取锁的语句等在 `users` 上。两个并发读彼此排队没有单独的测试（共享锁之间本来不排队）。
- **工作区图片的挂载、换 logo、`logo_asset_id` 的解码**（S05 的线索）：`workspace_images_test.go:16`、`invitation_image_preview_test.go:10` 与 `asset_image_*` 一族在组合层覆盖。模块层缺不缺归 S05。
- **在活着的应用旁用“任何后端”的探针**：只有 `project_preferences_interleaving_test.go:50`（`WaitForKeyWaitOn`）与 `webhook_delivery_test.go:353`（`awaitLockWait`）两处；那两个时刻没有后台任务会写 `project_user_properties` 或碰 `issue_labels`，不会被别的后端满足。
- **`requestWait` 对 `transactionid` 等待按 SQL 文本里含不含表名来认表**（`request_locks_test.go:148`）：`"issues"` 也会匹配 `cycle_issues` 之类的语句，但等待者必须被夹具持有的那个后端挡住，夹具只持一行，所以认错表的空间很小；直接以 `"issues"` 调 `requestBlocked` 的只有 `issue_subscriptions_test.go:291` 一处。
- **`TestConcurrentRefreshesOfOneToken`、`TestWebhookChainIsOneDrainPerWebhook` 这类不定序的并发测试**：断言的是“无论怎样交错结果都成立”的不变量，确定性的版本在模块层或别的用例里，注释也写明了哪一部分是观察而不是守卫。
- **事件订阅者的十五行期望**（`event_subscribers_test.go:33-57`）：是断言一侧的手写期望，调的是生产的 `eventSubscribers`，改了订阅者就要改这张表，属于有意的变更探测，不算走散。
- **静态扫描**：`bodyclose` 117 条，抽看的几条都是经 `send`（`contract_test.go:303-316`）读完并关闭、再把响应交回的写法；`prealloc`、`usestdlibvars`、`gosec`（拼表名的测试 SQL）没有真实代价。

## 7. 复核

复核者没有看过审查过程，只拿到本记录与发现清单。“重要”一条（S32-01）逐项核了；“一般”五条（S32-02 到 S32-06）全核了，其中 S32-02 是跑出来的；S32-07（轻微）按准则不核。被核的树是工作区 HEAD `14b8e802`，`git diff 6aa1afaa HEAD -- server tools .github Makefile README.md` 为空。

跑过的（都不起容器，没有落文件进源码树，也没有用探针）：

1. `go test -list . ./internal/bootstrap`：879 个顶层测试，与记录相同。
2. `go test -short -p 2 -count=1 -run '^TestIssueListAllOrders$' -v ./internal/bootstrap`：25 个子测试全部 SKIP，父测试 FAIL，退出码 1，0.39 秒。
3. `go test -short -p 2 -count=1 -v -run . ./internal/bootstrap`：包 FAIL，45.1 秒；顶层 336 个 PASS、542 个 SKIP、1 个 FAIL（`TestIssueListAllOrders`），合计 879；`TestRawStorageDefaultSlowUpload` 31.97 秒。`pgtest.go:82` 与 `s3test/service.go:41` 在 `-short` 下先跳过，没有容器起来。

其余靠读代码、对各阶段记录里的数、对全包重数（`grep`）。S32-01 的本机超时我同样没有实跑（要 Docker，准则不许），只是换一条路把推算重做了一遍。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S32-01 | 成立；两处数要改，见下文 | 重要 | 读（记录里的数重算；`go test -list` 数测试） | 整包期限、不分路的 `make test`、README 的写法、分路脚本与 CI 都与所写相同；本机超时的推算用 P1b 的另一组数重做仍然越线，CI 一类的机器上越得更多；没有相关裁定或登记。“CI 用时涨 21%”取样偏高，“CI 靠三路撑着”这一半已在裁定与 P8 的验收里，不是新东西 |
| S32-02 | 成立 | 一般 | 跑 | 两条命令都复现，数与记录相同；没有任何门禁跑 `-short`，所以一直没人看见 |
| S32-03 | 成立 | 一般 | 读 | 目录守卫的清理者清单是测试自己拼的，生产的清单是 `app_serve.go:33` 的行内字面量，唯一走生产的测试的表与分组都是手写的；全包没有第二处把生产的清理模块与目录对上 |
| S32-04 | 成立 | 一般 | 读 | 五份清单 8、8、8、7、5 属实，生产今天恰有八个 `RunOnStart` 任务；只有“少一种会红”这一个方向的守卫 |
| S32-05 | 成立；“给 `issue.Deps` 加依赖要改 6 处”说多了 | 一般 | 读（全包重数） | 各项数重数相符；六处 `issue.New` 里只有一处是整份抄的接线 |
| S32-06 | 成立；五处里有一处其实不用改 | 一般 | 读 | 36 个 `ThroughTheApp`、矩阵里 `createIssue` 的四条 422 变体与 `createsTheIssue` 的非权限断言、e2e 一侧另一份读 `pg_constraint` 的目录都属实；矩阵逐格与接口版、页面版对等是裁定，审查者已避开 |
| S32-07 | 未核 | 轻微 | — | 轻微不核。核 S32-04 时顺带看到其中一处属实：`purge_scale_fixture_test.go:50-53` 的启动任务清单确是五种 |

### S32-01

想推翻的是三件：不分路是不是真的超时、是不是已有裁定、够不够“重要”。

- **机制**：`Makefile:14` 的 `GO_TEST_TIMEOUT ?= 20m`，`make test` 是 `cd server && go test -count=1 -timeout=20m ./...`，`-timeout` 管的是每个测试二进制，bootstrap 是一个二进制。`README.md:23` 把 `make test` 写在“第一次启动”里，`tools/go-test-shard.sh:2` 写“本地用 make test，不分路”。全包三处 `t.Parallel()`，位置与记录相同。上游没有挡。
- **推算重做**：审查者把三路的 `ok` 行相加（297.347 + 471.444 + 533.259 = 1302.0 秒，`P7c-measure-agpl-review.md:244`）。我另取 P1b 在同一台机器、同一个 HEAD 附近量过的三种跑法来看“不分路”与“分路之和”差多少：整包一次跑 1108.1 秒（`P1b-ci-structure-review.md:215` 的 `t10-sweep`，787 个测试，业务时钟被拨过、53 个失败，数只作参考）、两路之和 478.3 + 649.9 = 1128.2（`:280`）、三路之和 1105.1–1131.9（`:257`、`:283`、`:584`）。不分路约是分路之和的 0.98，三次三路之和彼此只差 ±1.3%。照此 P7c 的树不分路约 1280 秒，越过 1200 秒约 7%，在这台机器的波动之外。`make test` 还同时跑别的十几个带容器的包（`go test ./...` 默认按 CPU 数并行跑包），只会更慢，不会更快。
- **CI 一类的机器**：三路之和 1605–1723 秒（`P7c-measure-agpl-review.md:256-257`），越过 1200 秒三到四成，省下的两次容器启动补不回来。这其实不是新事：M6/P2 时 CI 不分路就超过了 1200 秒（`handoffs/M6-closeout.md` 的 M6-M8-04），分路正是为此。所以“照 README 在一台不比 GitHub runner 快的机器上跑 `make test` 会超时”是确定的；“在负责人这台机器上也超时”是推算，把握中。
- **裁定与登记**：M8 设计 §15 C1 (a)（`M8-design.md:466`）选的是加第三路，§9（`:378`）把余量的验收放在 P8 与收尾，线是慢映像上八成之内。P7c 的实测最高 66.2%（`:295-297`），在线内。所以“CI 靠三路撑着、第 1 路到过 66%”这一半**已在裁定与 P8 的验收之内，单独不算发现**。本机不分路的 `make test` 没有人裁过，也不在 P7c §7 的遗留里；M6-M8-04 只写了一句“本地 `make test` 照旧整包串行运行”，那时本机是 840–860 秒。
- **两处数要改**：
  1. “M8 的 16 天里 CI 用时涨了 21%”拿的是两个单点（1323 → 1605）。P1b 当天同一份代码的 main CI 是 313.5 + 643.1 + 582.2 = 1538.8 秒（`P1b-ci-structure-review.md:587`），比最终分支 CI 的 1323 慢 16%，runner 的快慢就有这么大；换一对样本，涨幅在 4% 到 30% 之间。可靠的是本机同一台机器的数：1123 → 1302，涨 16%，测试数涨 11.7%。结论（用时比测试数涨得快）不变，“21%”不要引用。
  2. “再加一个里程碑量级的功能就要第四路”：以 794.7 秒再涨 16–21% 是 922–962 秒，占期限的 77–80%，是贴线，不是越线。说“下一个里程碑会把第 1 路推到八成的线上”是准确的。
- **级别**：保持“重要”。支撑它的是没有被裁过的那一半：README 教的第一条测试命令在发布的树上多半以 `panic: test timed out` 结束，而且这是包的形状带来的（整包一个期限、串行、每个测试一个库加一个应用），不是哪一条慢测试；本机用时照现在的走势每个里程碑涨一成半。止血很小（本机另设期限或让 `make test` 依次跑三路），根治才大。把握维持“中”：定论之前在有 Docker 的机器上实跑一次不分路的 `make test`，把推算变成实测。

### S32-02

`issue_list_orders_test.go:37-40` 的计数器只在子测试里加，子测试经 `seedListOrder` → `pgtest.NewDatabase` 在 `-short` 下跳过，父测试走到 `:96` 的 `t.Fatalf`。两条命令的结果见上。`Makefile`、`.github/workflows/`、`tools/*.sh` 里没有一处跑 `-short`，M0 设计 `:268` 的约定（“`go test -short` 跳过集成测试，没有 Docker 时也能跑单元测试”）没有守卫，所以从这条测试写成这样起（`git log` 最早到 2026-10-25 的 M4/P5）就是红的。没有把 bootstrap 排除在 `-short` 之外的裁定。级别“一般”合适：只影响没有 Docker 的人照 README 跑的那一条路，不影响任何门禁。

### S32-03

- `purge_catalog_test.go:80-90` 的 `providedPurgeTables` 逐个调 `X.Provide(pool).Purger.Tables()`；`app_serve.go:33` 的清单是 `newPurgeDeleted([]purgeModule{…})` 的行内字面量。两边今天都是同样的九个模块，但没有代码把它们连起来。
- 全包调 `newPurgeDeleted` 的地方：生产一处，测试十余处，测试的都是自己给的清单（`issue_retention_sets_test.go:23`、`asset_image_retention_fixture_test.go:127`、`webhook_purge_test.go:68`、`expire_logs_test.go:181` 等）。把 `cleanup.purge_deleted` 经真应用跑起来的测试里，只有 `purge_runtime_test.go` 断言模块的次序（`:209`），它的触发器分组（`:49-62`，27 张表）与老化的表清单（`:118`）都是手写的；没有一处用 `purgeTables(t, pool)` 读出全部带 `deleted_at` 的表再去核真应用删了没有。`archtest` 里也没有相关规则。
- 所以所写的场景成立：第十个模块进了测试的清单、没进 `schedule()`，没有测试红。后果要补一句限定：新表对 `workspaces`、`projects` 的外键按目录守卫必须是 CASCADE 或 SET NULL，整个工作区被清理时它的行会跟着级联删掉；永远留下的是**活着的工作区里单独软删的行**。这仍是所写的“过了保留期不物理删除”，范围比“全部”小一点。
- 是将来才会发生的漏，今天九个模块都接着，`TestPurgeDeletedRunsWithRuntimeRole` 证着。“一般”、把握中，合适。

### S32-04

- 生产里 `RunOnStart: true` 恰八处：`purge_worker.go:63`、`expire_logs.go:170`、`webhook/adapter/river/relink.go:56`、`identity/adapter/river/cleanup.go:51`、`asset/adapter/river/jobs.go:13`、`planning/adapter/river/freeze_cycles.go:51`、`issue/adapter/river/trim_versions.go:49`、`auto_archive.go:51`。`issue_world_test.go:106-109` 的八种今天与它们一一对上。
- 五份清单：`issue_world_test.go:106`（8）、`all_periodic_jobs_test.go:49-63`（8，同一个测试里又写了三遍）、`issue_draft_publish_test.go:158-159`（8）、`runtime_role_test.go:276-277`（7，没有 `asset.cleanup`）、`purge_scale_fixture_test.go:50-53`（5）。属实。
- `TestAllPeriodicJobsRun` 等的是“这八种各完成一次、快的那种两次、其余恰一次”，队列的检查也只查这八种；生产多一种，它不红。全包没有读 `river_job` 里全部 kind 或读 `definitions` 的测试。`waitForStartupRuns` 的注释自己列了哪几类测试要等、并写明“每个世界都等会让包的用时翻倍”，默认不等是有意的。
- 用量重数：`waitForStartupRuns(` 40 处、37 个文件（含定义），`waitForFanouts(` 82 处、50 个文件。P1a 的 T5“四处锁检查之前 `waitForFanouts`”在 `P1a-flaky-tests-guards-review.md:41`、`:334`。代码注释里的“P8 T14”我没有找到对应的记录（M8/P7c 的 T14 是 e2e 的 G1，不是这一件），不影响结论。
- 后果是“下次加任务时可能偶发”，不是今天的错；“一般”、把握中，合适。

### S32-05

- 重数相符：`issueWorld` 的方法 224 个、86 个文件；`fakeIssueProjects` 的方法 19 个、5 个文件（`ports_test.go` 13、`issue_list_directories_test.go` 3、另三个文件各 1）；`INSERT INTO` 213 处、85 个文件，`issues` 表 18 处、14 个文件，`webhooks` 表 3 处；`decodeAnswer` 被 231 个文件用、`openPool` 108、`queryIDs` 104、`createdProject` 104、`holding` 83（我的数含定义所在的文件，各比记录多 1 到 4）。单行写法的 `X.New(X.Deps{` 我数到 20 处（`issue` 6、`planning` 5、`navigation` 3、`project` 3、`workspace` 2、`notification` 1），另 `access.New` 9 处；与记录的 22 处、9 处相差在跨行的写法上。
- `newIssueModuleWithConfig`（`issue_writes_test.go:113-125`）与生产的 `issueModule()`（`app_modules.go:54-74`）的三处不同属实：`Tx: tx` 对 `busyTx{tx: w.issueTx}`，没有 `LinkCrawler`，`Clock` 由调用方给。`issue.New`（`modules/issue/module.go:236`）不核 `Deps`、不返回错误，漏给的依赖到用时才空指针，属实。
- **代价说多了的一处**：“给 `issue.Deps` 加一个必给的依赖，测试要改 6 处”。六处 `issue.New` 里，三处只为取 `PlanningTransfer()`，只给 `Pool` 与 `BatchEvents`（`planning_cycles_test.go:231`、`planning_list_rows_test.go:281`、`planning_progress_snapshot_test.go:112`），一处只为看任务目录（`app_test.go:276`），一处只给六个字段（`asset_host_matrix_test.go:31`）；整份抄生产接线的只有 `issue_writes_test.go:116` 一处。新依赖一定要改的是这一处，其余五处只在新依赖落在它们走的那条路上时才要改。照实说是“改 1 处、另 5 处要逐个判断”，判断本身就是代价，结论不变。
- “一般”、把握高，合适。

### S32-06

- 36 个 `…ThroughTheApp`、`permission_matrix_issues_test.go:48-99` 的七行 `createIssue`（四条带 `refusal:` 的变体各铺在 `projectColumns` 上）、`createsTheIssue`（`:154-176`）核状态、优先级、排序、编号，属实。`e2e/fixtures/assert/catalog.ts:17` 起确是另一份读 `pg_constraint` 的目录，`e2e/fixtures/webhook.ts` 在。
- “新建工作项不再自动关注负责人要改五处”：`issue/adapter/postgres/issues_test.go:95` 测的是 store 的 `InsertSubscribers`，给什么写什么，规则不在这一层，**不用改**。要改的是 `issue/app/create_issue_test.go:248`（期望的关注者）、`issue_writes_test.go:57-58`、组合层通知测试里“因被指派而关注”的期望（`notification_issue_writes_test.go:176-181` 的说明所指）、e2e 的 `i1-create-issue.spec.ts` 接口版（`:264`–`:329`）与页面版（`:174`）。仍是四到五处、两种语言，数量级不变。
- 矩阵的四条 422 变体有它的权限含义（“校验在判定之后，被拒的人看不到校验结果”，各行的注释写着），审查者的建议保留了一个获准列与一个被拒列，没有碰 M3 设计 9.2 的逐格裁定，也没有碰 K17 的对等。这一条更多是分工的取舍而不是错，“一般”、把握中，合适；要不要做由负责人定。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”。
