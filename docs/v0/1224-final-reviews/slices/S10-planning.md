# S10 规划：迭代与模块

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `server/internal/modules/planning/`。

- **源码全读**：清单里的 94 个文件、7660 行，一行不落。`domain` 17 个、`app` 36 个、`adapter/http` 7 个、`adapter/postgres` 15 个 Go 文件与 14 个 SQL 文件、`adapter/river` 6 个、模块根 4 个。
- **测试**：74 个文件、12126 行。全读 17 个文件 3670 行，另读四个文件的一部分约 365 行，合计约三分之一。
  - 全读：`app` 的 `lock_test.go`、`freeze_cycles_test.go`、`transfer_cycle_issues_test.go`、`update_cycle_test.go`、`get_progress_test.go`、`list_rows_test.go`、`delete_rows_steps_test.go`、`preferences_test.go`；`domain` 的 `frozen_test.go`、`progress_test.go`、`burndown_test.go`；`adapter/postgres` 的 `store_test.go`、`progress_test.go`、`cycles_test.go`；`adapter/http` 的 `handler_test.go`、`list_rows_test.go`；`adapter/river` 的 `freeze_cycles_test.go`。
  - 读了一部分：`adapter/http/cycles_test.go`（1–100 行）、`adapter/postgres/module_rows_test.go`（60–185 行）、`domain/rules_test.go`（1–80 行）、`adapter/river/delete_rows_test.go`（1–60 行）。
  - 其余 53 个测试文件只看了文件名、测试名，`app` 下还看了全部辅助函数与替身的签名。
- **跟出切片读过的**（为了确认本片的路径，不在这里展开评价）：`issue` 模块的 `planning_stats.sql`、`cycle_transfer.go`、`cycle_membership.go`、`submit_intake.go`、收件箱的领域类型；`project` 模块对分诊状态与状态删除的规则；`bootstrap` 的 `planning_issues.go` 与 `ports.go` 里的转换；`platform/jobs` 的客户端配置；`shared` 的 `Error.Is` 与 `EachProject`；迁移 `00039`–`00048` 中与规划有关的表与外键。
- **文档**：M6 设计 §3.1–§3.7，P4 spec 全文，M8 的 `handoffs/M6-closeout.md` 条目清单与 M6-M8-02，P7c 阶段记录 §7 中与规划有关的条目；另按关键词在 `docs/v0` 里查了 `progress_snapshot`、`DecodeFrozen`、`decodeExact`、`deletedProjects`。
- **跑过的**：
  - `go test -short -p 2 -run 'TestDecodeFrozen|TestFrozen' ./internal/modules/planning/domain`，通过。
  - 一个探针（S10-01 的证据）：用 `-overlay` 把 `domain/progress.go` 换成给 `Counts` 多加一个字段的副本，再加一个测试去读现在的黄金文档。文件在 `.superpowers/sdd/final-reviews-1224/tmp/S10/`（`overlay.json`、`progress_with_field.go`、`probe_test.go`），源码树没有改动。
  - `adapter/postgres` 的测试要 Docker，没有跑。
- **静态扫描**：本片的线索是测试里的 `bodyclose`（`httptest` 的记录器，没有连接可漏）、测试函数的复杂度、`prealloc`，以及 `delete_rows.go` 的六处 `int → int32`（`planning.delete_batch` 在 `platform/config/validate.go:192` 已限定到 `MaxInt32`）。逐条看过，都没有真实的代价，不报。

## 2. 结论

这一片的行为质量很高：加锁之路、时区边界、冻结与转移的先后、权限的回答次序都有明确的规则，规则写在一处，并且有测试钉住；重点怀疑的几条路径（见第 6 节）都没有找到错误行为，没有阻塞项。

最要紧的一件事是冻结快照的存储格式（S10-01）：它直接用实时进度的类型，解码要求逐键全等，没有版本。今天没有错误；但以后只要给进度加一个字段，线上已有的快照就全部读不出来，有已冻结迭代的项目的迭代列表会整页 500，而现有测试不会提醒。建议在下一个版本动进度之前修。

第二件是 `app` 层用例测试的夹具（S10-02）：一个 38 字段的共用替身加 49 处逐字的调用序列断言，改一次加锁之路要改十几个文件的期望。

迭代与模块两套平行代码的重复是结构上的平行，规则各不相同；公共部分已经抽出，不建议再抽通用框架（第 4 节）。在这一片上继续迭代是放心的。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S10-01 | 重要 | 架构 | 高 | 冻结快照存的就是实时进度的类型，解码逐键全等、没有版本：给进度加一个字段，旧快照全部读不出来，迭代列表整页 500 |
| S10-02 | 一般 | 测试 | 高 | `app` 的用例测试共用一个 38 字段、64 个方法的 `lockWorld`，49 处逐字断言调用序列，共用夹具散在十几个文件里 |
| S10-03 | 轻微 | SOLID | 中 | 删除任务的步骤有三份并行的表，SQL 那一份以 `ELSE false` 收尾，漏改时静默答“没有剩余”，且有两条分支没有测试 |
| S10-04 | 轻微 | SOLID | 高 | `IssueStats` 一个端口五个方法，冻结与转移只用其中一个，替身被迫实现另外四个 |
| S10-05 | 轻微 | 清理 | 高 | 零散清理项：端口与包注释放错文件、过时的名字与注释、按用例名分支的测试等 |

### S10-01 冻结快照的存储格式不能演进

- **位置**：
  - `server/internal/modules/planning/domain/progress.go:62-69`（`Counts`）、`:113-118`（`Progress`）、`:122-125`（`Frozen`）、`:139-142`（`FrozenCounts`）、`:316-345`（编解码）、`:350-370`（`decodeExact`）
  - `server/internal/modules/planning/adapter/postgres/queries/progress.sql:13`
  - `server/internal/modules/planning/adapter/postgres/progress.go:38-52`
  - 读它的三处：`app/list_cycles.go:121-123`、`app/get_progress.go:56-60`、`app/transfer_cycle_issues.go:114-118`
- **现状与证据**：
  1. 存进 `cycles.progress_snapshot` 的文档就是 `Frozen` 的 JSON，而 `Frozen` 内嵌 `Progress`，`Progress` 内嵌 `Counts`。这几个类型同时是实时进度的计算结果、接口回答的来源、模块列表行的计数（`domain/list_row.go:22-25` 的 `ModuleListItem.Live`）。存储格式没有自己的类型，也没有版本号。
  2. 解码用 `decodeExact`：把读到的文档与“按当前结构体重新编码”的结果逐键逐值比较，多一个键、少一个键都拒绝。`domain/frozen_test.go:177-186` 把这两种拒绝都钉成了预期行为。
  3. 列表行读快照时，SQL 用 `progress_snapshot - '{assignees,labels,burndown}'` 减掉三个键，再由 `DecodeFrozenCounts` 同样逐键全等地读。SQL 里的三个键名是存储格式的第三处副本。
  4. `CycleSnapshotCounts` 对一页迭代里任何一份读不出来的快照，都让整次读取失败（`progress.go:44-48`；`adapter/postgres/progress_test.go:160-167` 钉住）。`ListCycles` 把它当作列表的失败返回。
  5. 探针：只给 `Counts` 加一个字段 `overdue_issues`，用现在的黄金文档（`frozen_test.go:15-22`，即今天会写进库的内容）去读，`DecodeFrozen` 与 `DecodeFrozenCounts` 都答 `a key is unknown, missing or written otherwise`。
- **代价**：下一次要给进度加或改一个字段时（最可能的是估算点数，M1 删掉、P4 spec §1 明写“不做”；也可能只是给模块列表行加一个计数，因为 `Counts` 是共用的），因为它：
  - 必须另写一次数据迁移，重写每个已冻结迭代的 jsonb；新增的键若不是计数，还要改 `progress.sql:13` 的减键表。
  - 容易错成：只改结构体与黄金文档。单元测试与 e2e 用的都是当场编码的快照，全绿；升级之后，对看得到全部工作项的调用者，`GET /projects/{id}/cycles` 里凡是含有已冻结迭代的那一页（未归档页或归档目录）整页 500，已冻结迭代的 `GET /cycles/{id}/progress` 500，从它转移也 500（转移靠读快照计数判断是否已冻结）。冻结任务只写不读，不受影响，所以新快照照写，读者却读不到旧的。
  - 没有任何测试会在“旧文档读不出来”时变红：现有测试只证明“当前代码写的文档能读回”。
- **建议**（工作量 中）：
  1. 给存储格式立自己的类型（例如 `frozenV1`，键就是今天的键），`Frozen` 与它之间显式转换。这样改 `Progress` 或 `Counts` 时编译器会在转换处停下来，逼人决定旧快照怎么办。今天的文档不必改写：没有版本键的就是第一版，以后的版本再带版本键。
  2. 解码按版本分派；每个版本内部仍可严格，新版本新增的字段对旧版本给明确的缺省。
  3. 列表行改为按名字取那七个键（SQL 里 `jsonb_build_object`，或在 Go 里只读需要的键），不再靠“减掉其余的键”。
  4. 把 `frozenDoc` 标成“已发布的第一版，不许改”，以后每个版本加一份黄金文档，测试要求每一份都读得出来。
  5. 顺手把编解码从 379 行的 `progress.go` 搬到单独的文件。
- **裁定核对**：P4 spec §2.2、§2.4 定了“存的内容就是 `FrozenProgress` 的 JSON（字段名同接口）”，R1、R5 定了“不是 `EncodeFrozen` 写的文档是缺陷，回答 500”。这两条是有意的，本条不反对严格本身。但在 `docs/v0` 里查不到关于格式怎么演进、要不要版本、改字段时旧数据怎么办的裁定；`handoffs/M6-closeout.md` 与 P7c §7 的遗留里也没有这一条。

### S10-02 用例测试共用一个巨型替身，并逐字断言调用序列

- **位置**：
  - 替身：`server/internal/modules/planning/app/lock_test.go:17-66`
  - 序列断言的例子：`app/lock_test.go:181-182`、`app/update_cycle_test.go:54-55`、`app/transfer_cycle_issues_test.go:102-104`、`app/get_progress_test.go:154`、`app/list_rows_test.go:75-76`
  - 散落的共用夹具：`app/create_cycle_test.go:52`（`date`）、`app/update_cycle_test.go:22,30,34,78`（`lockEditor`、`str`、`sprintWorld`、`ptrTo`）、`app/archive_cycle_test.go:39`（`completedSprint`）、`app/delete_cycle_test.go:64`（`deletionEvents`）、`app/read_modules_test.go:142`（`ascendingIDs`）、`app/lock_modules_test.go:40`（`newModuleWorld`）、`app/get_progress_test.go:100`（`progressBacklog` 等）
- **现状与证据**：
  1. `lockWorld` 一个结构体 38 个字段，实现了模块几乎全部的端口：64 个方法分散定义在 13 个测试文件里，`app` 的 28 个测试文件有 19 个用它。任何测试都能碰到任何状态。
  2. 49 处用 `slices.Equal(w.calls, want)` 逐字比较整条调用序列。其中加锁之路的前缀（`"GetCycle outside tx", "Facts outside tx", "Authorize … outside tx", "Enter 1 outside tx", "Begin", "Lock", …`）在 11 个文件里重复出现 18 次，而它的合同只属于 `lock_test.go` 与 `lock_modules_test.go`。
  3. 共用的辅助函数与变量放在第一次用到它的文件里，文件名与它无关：读 `transfer_cycle_issues_test.go` 要去 `update_cycle_test.go`、`archive_cycle_test.go`、`create_cycle_test.go`、`get_progress_test.go`、`lock_test.go` 找定义。
- **代价**：下一次给加锁之路加一步（例如多读一个事实、多一次判定）时，要改 18 处字面量序列，分在 11 个文件；给任一用例多读一个端口，要改它自己的序列，还可能碰到共用替身上别的测试依赖的状态。这些失败与被测的行为无关，容易被当成噪声随手改掉期望，反而削弱了“锁后才读时钟”这类真正要钉住的次序。新人读一个测试要跨五六个文件。
- **建议**（工作量 中）：
  1. 立一个 `world_test.go`，把替身、共用的 id、`date`、`sprintWorld` 等集中进去；事件的替身改名（它记录的是全部事件，不只是删除）。
  2. 整条序列的断言只留在加锁之路自己的测试里。用例测试改成断言自己关心的相对次序（例如一个 `inOrder(calls, "Lock", "Now", "UpdateCycle")` 的小函数），或者由一个辅助函数核对并剥掉加锁之路的前缀，只比较其后的部分。
  3. 替身按端口拆成几个内嵌的小结构体（迭代存储、模块存储、链接、统计、偏好），每个测试只接自己用到的。
- **裁定核对**：查过 M6 的 P1、P4 spec 与各阶段记录，只有“以调用序列钉住动作名与锁后读时钟”的做法说明（P4 spec §5、§6），没有关于夹具组织的裁定。

### S10-03 删除任务的步骤表有三份，SQL 那一份漏改时静默

- **位置**：
  - `server/internal/modules/planning/app/delete_rows.go:28-30`（次序表 `DeletionRowSteps`）、`:90-94`（步骤到函数的表）
  - `server/internal/modules/planning/adapter/postgres/queries/delete_rows.sql:65-80`（`CASE … ELSE false`）
  - `server/internal/modules/planning/adapter/postgres/delete_rows.go:78-96`
  - `server/internal/modules/planning/adapter/postgres/module_rows_test.go:130-183`
- **现状与证据**：同一张“六个表、按这个次序”的清单有三份：Go 的次序表、用例里的函数表、SQL 的 `CASE`。前两份由 `app/delete_rows_steps_test.go` 逐步骤跑过，漏了会红或崩。SQL 那一份对不认识的步骤名答 `false`，即“没有剩余”；`TestProjectDeletionRemainingFromItsStep` 只让 `cycles`、`modules`、`module_links`、`module_user_properties` 四条分支答过 `true`，`module_members` 与 `cycle_user_properties` 两条分支删掉或拼错，测试照样通过。
- **代价**：下一次给规划加一张表时，要改八处（次序表、函数表、端口方法、Store 方法、删除的 SQL、`CASE` 分支、`module.go:130-137` 的清理步骤、清理的 SQL 与方法）。漏掉 `CASE` 分支不会有任何测试失败；结果是任务恰好在预算边界停下、且只剩那张表有行时，报告“已完成”，这些行留着不删，要等 60 天后项目行被物理清理时才级联消失。影响小，所以定为轻微。
- **建议**（工作量 小）：`CASE` 的 `ELSE` 改成答 `NULL`（Go 一侧当错误）；测试改为遍历 `DeletionRowSteps()`，逐步骤种一行、断言答 `true`。
- **裁定核对**：查过 P1、P2、P3b spec 的 §2.4/§2.5 与 M6-M8-02（清理分页器已抽成 `platform/purge`，那是另一半）；`deletedProjects` 的四份副本已登记到 v0 之后（M7-M8-09），不重复报。步骤表的这一处没有裁定。`issue` 模块的 `deletion_remaining.sql:36` 是同一写法，见跨切片线索。

### S10-04 `IssueStats` 端口过宽

- **位置**：`server/internal/modules/planning/app/issue_stats.go:21-38`；使用方 `app/freeze.go:29-30`、`app/freeze_cycles.go:44`、`app/transfer_cycle_issues.go:26`；证据 `app/freeze_cycles_test.go:107-125`
- **现状与证据**：`IssueStats` 有五个方法。冻结任务与转移经 `freezing.freeze` 只调用 `CycleItems` 一个，却依赖整个端口；冻结任务的替身 `freezeWorld` 为此写了四个只记日志、永不被调用的方法。
- **代价**：下一次给 `IssueStats` 加方法（例如模块行也要负责人）时，冻结这条与之无关的路径的替身也要跟着改。
- **建议**（工作量 小）：`freezing.freeze` 的参数改成只有 `CycleItems` 的小接口，`FreezeCyclesDeps`、`TransferCycleIssuesDeps` 随之收窄；列表与进度继续用各自需要的方法。`app` 里别的端口（`Projects` 拆成 `FactsReader`、`RoleReader`、`StateGroupReader`、`ProjectLocker`）已经是这样做的。
- **裁定核对**：P4 spec R2 定了 `IssueStats` 的五个方法由 planning 声明、issue 实现，没有要求每个使用方依赖整个端口。

### S10-05 零散清理项

- **位置与现状**（同类合并）：
  - 端口与包注释的位置：`Clock` 定义在 `app/create_cycle.go:12-15`，被十几个用例共用；`app` 的包注释写在 `app/delete_rows_on_deletion.go:1-2`。都该在 `ports.go`。
  - 过时的名字与注释：`app/delete_rows_test.go:16` 的 `fakeCycles` 实现的是全部六张表；`app/delete_cycle_test.go:64` 的 `deletionEvents` 被所有事件的测试当发布者用；`module_events.go:20-21` 的注释说订阅者做的是“删除已删项目的迭代”，实际是六张表。
  - `adapter/postgres/preferences.go:108` 的 `foundPreferences` 把 `err` 放在参数中间。
  - 测试按用例名分支：`app/lock_test.go:230`、`app/update_cycle_test.go:160`、`app/update_module_test.go:230-231`、`app/preferences_test.go:252,255,258`、`adapter/river/delete_rows_test.go:67`。改名会悄悄改变被测的内容，应改成用例结构体里的字段。
  - 领域层收集字段错误有两种写法：迭代用 `[]shared.FieldError` 加 `shared.Invalid`（`domain/cycle.go:61-78`、`domain/patch.go:22-43`），模块用 `invalid(found...)`（`domain/module.go:177`）；两边共用的 `CleanName`、`checkDescription`、`NextSortOrder` 放在 `domain/cycle.go`。
  - `adapter/postgres/delete_rows.go:16-72` 的六个 `DeleteProject*` 除了查询名逐字相同；同目录的 `purge.go:16-26` 已经有 `purgePage` 这样的公共函数可以照做。
- **代价**：都不影响行为，只增加阅读成本。
- **建议**（工作量 小）：顺手改；不值得单独排期。
- **裁定核对**：无相关裁定。

## 4. 架构与 SOLID

**职责与边界**。分层干净：`domain` 是纯函数与规则，`app` 的每个用例一个文件、一个 `Deps`，端口由使用方声明并且大多很窄，`adapter` 只做翻译。`Store` 一个结构体实现了几十个方法，但没有任何使用方依赖它的全部。跨模块的事实都经端口进来（项目的事实与锁、状态组、工作项的统计与转移），规则留在 planning：迭代“已结束”只在 `domain.StatusOf` 定义一次，issue 模块经 `CycleCompleted` 来问，SQL 里的两处副本（`OpenCycleIDs`、`CyclesToFreeze`）有数据库测试对照 `StatusOf`。这一点值得保留。

**加锁之路只有一条**。写经 `Locks.run`（预检、写闸门、项目行锁、锁下重读与再判定），读经 `Reads.run`，偏好经 `Locks.share`，三者共用 `see`。新加一个写操作不可能绕开锁与再判定，这是这一片最好的设计。`named` 与 `held` 用三个可空指针表示“迭代、模块、链接之一”，`notFound`、`find`、`creator`、`object` 四处各有一个分支；再加第四种可命名的对象要改这四处，但都在 `decide.go` 一个 176 行的文件里，可以接受。

**迭代与模块两套平行代码**。粗略按行比对（把 cycle、module 换成同一个词，含括号与 `return` 这类行），成对的文件有六到八成的行相同：归档、删除、读取、列表的用例，`postgres` 的 `cycles.go` 与 `modules.go`，`http` 的 `cycles.go` 与 `modules.go`。判断是**不值得再抽**：

- 相同的是骨架，而骨架里该共用的已经共用了：加锁与判定、读的快照、事件的构造、状态组计数、偏好（`Preferences[F]` 泛型，两页共用一套用例与一套测试，是这一片里抽得最好的例子）。
- 不同的正是规则：迭代的状态由日期、时区与时钟推出，只有已结束才能归档，日期不能重叠；模块的状态是存的，只有关闭的才能归档，名字唯一，负责人与成员要查项目角色。把这些塞进一个带四五个回调的泛型用例，省下每对四十行左右，换来的是读一个用例要同时读它的参数化。
- SQL 的重复（清理六份、按批删除六份）是 sqlc 不能把表名当参数造成的，属于全仓库的做法。

值得做的只有小处：S10-05 里的六个 `DeleteProject*`，以及测试一侧照 `onBothPages` 的办法合并归档、删除这几组平行的测试。

**开闭**。事件类型、动作、删除步骤各有一张表。动作与开关的对应有 `TestModuleAction` 按前缀守住；事件类型有 bootstrap 的目录测试；删除步骤的 SQL 一份没有守卫（S10-03）。

**领域类型带着存储的 JSON 标签**。`Progress`、`Counts`、`CycleFilters` 等领域类型的 `json` 标签同时是存储格式。偏好的列读得宽松（多键忽略、少键为零），所以没事；快照读得严格，于是有 S10-01。两处一松一紧各有道理，但“实时类型就是存储类型”在严格的那一处是隐患。

**过度设计**：没有发现。没有只转发的层，也没有为将来留的钩子。`http` 适配器里每个用例一个单方法接口，是为了处理器测试能逐个替换，有实际用途。

## 5. 测试

**有价值的**：

- `domain` 的测试是全仓库可以照着学的样子：表驱动、按行为命名、每个用例一句话说清规则；燃尽的用例专门选了“项目时区与 UTC 不在同一天”的时刻，按 UTC 切天会失败；失败信息用紧凑的自定义格式。
- “拒绝次序”的表（`lock_test.go:209-243`、`transfer_cycle_issues_test.go:145-215`、`preferences_test.go:233-268`）让每个用例同时满足所有靠后的拒绝条件，次序答错就会失败。这个办法很稳。
- `adapter/postgres` 的测试跑真实的 PostgreSQL，并且有意去改“这条语句不该写的列”再断言它没有被写（`cycles_test.go:185-194`）；`OpenCycleIDs` 用 `domain.StatusOf` 对照。
- `adapter/http` 的测试每个回答都过契约校验，并且比较整个响应体；列表行的期望由详情的黄金文档加上额外字段拼出来，所以列表行漏拷一个字段会被发现。
- `preferences_test.go` 的 `onBothPages` 用一个泛型的测试体同时测迭代页与模块页。

**有问题的**：

- 夹具与调用序列的问题见 S10-02，是这一片测试的主要毛病。
- 快照只测了“当前代码写的能读回”，没有“以前写的还能读”的测试（S10-01）。
- 按用例名分支（S10-05）。
- 归档、删除、读取这几组迭代与模块的测试是两份平行的拷贝，没有照 `onBothPages` 合并。
- `adapter/http/handler_test.go` 的搭服务器、发请求的辅助函数与 `notification`、`issue` 模块的同名文件重复（扫描的 `clones.txt`），该由 `apitest` 提供；这属于平台一侧，见跨切片线索。

**关键路径上缺的**：除上面两条外没有发现。冻结与转移、转移与改状态等交错的测试在 `bootstrap`（P4 spec A6），不在本片。

## 6. 核过、没有问题的

- **冻结任务与转移的竞争**：两者都先取项目行的 `FOR NO KEY UPDATE`，所以串行；写入带 `progress_snapshot IS NULL`，先写者为准；时钟都在锁后读。转移先查是否已冻结，再冻结、再移动，在同一个事务里。
- **冻结的候选**：按 UTC 日期取 `end_date <= 今天`。任何时区的“今天”至多比 UTC 日期晚一天（UTC+14），所以这是“已结束”的超集；权威的判定在锁下按项目时区做。推过一遍，没有漏。
- **时区**：`time.LoadLocation` 在发布的二进制里可用，`cmd/nerve/main.go:11` 嵌入了 `time/tzdata`，`archtest/binary_test.go:59` 守住。日期是纯日历日，读写都按 UTC 零点，没有夏令时问题。
- **改项目时区让已冻结的迭代回到进行中**：P4 spec R5 明确接受这个边角，不报。
- **迭代结束到冻结之间的窗口**（至多一个间隔加停机时间），其间的改动会进快照：设计 §3.5 定的是“第一次被看到已结束时写一次”，`frozen_at` 记着时刻，不报。
- **分诊状态的工作项进入迭代或模块会让列表与进度 500、冻结永远失败**：走不到。收件箱的提交与编辑都不带迭代与模块；`updateIssue` 拒绝分诊中的工作项；状态组不能设成分诊；删状态要求没有未删除的工作项（含已归档）在用。
- **计数的口径一致**：列表行与进度用 `issue` 模块同一个谓词的语句，都经 `Counts.add` 汇总；OwnOnly 两处都只算自己的，并且都不读冻结。
- **日期重叠没有数据库约束**：迭代的所有写都在项目行锁下读全部迭代再判定，已归档的也算（设计 §3.1），没有绕开锁的写。
- **已结束的迭代只能改排序、不能被加入**：`UpdateCycle` 与 issue 模块的 `refuseEnded` 都用锁后的时钟；移出不受限是 P3a R3 定的。
- **`ModuleChanges` 里对循环变量取地址**：`go.mod` 是 Go 1.27，循环变量每轮一份。
- **Webhook 渲染里的 `errors.Is(err, shared.Forbidden())`**：`shared.Error.Is` 按种类与码比较，成立。
- **清理的次序与外键**：子表先清；`cycle_issues`、`module_issues` 对迭代、模块是 `ON DELETE CASCADE`，清理不会被挡住。
- **冻结任务的重试**：River 默认重试加每小时重排，对“某个项目永远失败”的情形会多出一些重复的尝试与日志，但锁超时这类暂时的失败正需要它；规模在 M6/P8 测过，候选查询的余量已登记为 M6-M8-20。
- **偏好的 `FOR SHARE`**：与删除、写的 `FOR NO KEY UPDATE` 互斥，所以不会在正被删除的页面下写入偏好行。

## 7. 复核

复核者没有看过审查过程，只从代码与文档重新推。范围：S10-01（重要）逐条核；S10-02 是本片唯一的“一般”，核了；S10-03 至 S10-05 是“轻微”，照准则不核，下表不给结论（只顺带看过 S10-03 的六条 `CASE` 分支今天与 `DeletionRowSteps()` 逐一对得上，没有现成的错）。

跑过的（都在 `server/` 下，只跑 `planning/domain` 一个包，不用 Docker）：

- `go test -short -p 2 -count=1 -run TestProbeOldSnapshotAfterAFieldIsAdded -v -overlay ../.superpowers/sdd/final-reviews-1224/tmp/S10/overlay.json ./internal/modules/planning/domain`：通过，`DecodeFrozen` 与 `DecodeFrozenCounts` 都答 `a key is unknown, missing or written otherwise`。审查者的探针重现。
- 同一个 overlay 跑整个包（即“只给 `Counts` 加一个字段，别的不动”）：`TestFrozenEncoding`（`domain/frozen_test.go:60`）与 `TestDecodeFrozenCounts`（`domain/frozen_test.go:135`）变红，其余通过。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S10-01 | 成立但降级 | 一般 | 跑（探针重现；另跑了整个包看哪些测试变红）；读代码与文档 | 见下 |
| S10-02 | 成立 | 一般 | 读，并逐项数过 | 见下 |

### S10-01 成立但降级为“一般”

**成立的部分**（事实都对）：

- 存的就是 `Frozen` 的 JSON，没有自己的类型与版本（`domain/progress.go:113-125`、`:316-318`）；`decodeExact` 逐键全等（`:350-370`）；列表行靠 SQL 减三个键（`adapter/postgres/queries/progress.sql:13`）。
- 一份读不出的快照让三条路失败：列表整页（`app/list_cycles.go:121-123` 经 `adapter/postgres/progress.go:44-48`，只对 `viewer == nil` 的调用者）、进度（`app/get_progress.go:56-59`）、转移（`app/transfer_cycle_issues.go:115-117`）。冻结任务只写不读（`app/freeze_cycles.go:103-121`），不受影响。
- 仓库里除 `domain/frozen_test.go:15-22` 的 `frozenDoc` 之外，没有任何测试持有“以前写下的文档”：`adapter/postgres`、`adapter/http`、`bootstrap` 的测试全部用 `EncodeFrozen` 或当前的结构体当场生成（按 `EncodeFrozen|DecodeFrozen|domain.Frozen` 全仓库 grep 过）。

**推翻的两处**：

1. **有裁定，审查者没有查到。** `docs/v0/M6-cycles-modules/reviews/P4-progress-transfer-review.md:40`（§3 局部裁定）写的是：“冻结的格式：`cycles.progress_snapshot` 存接口的 `FrozenProgress`；解码严格（解码再编码比对），**以后改格式要先回填旧行**。列表行只取六个数与时刻（语句去掉分布与燃尽）。”所以“改字段时旧数据怎么办”有答案，“必须另写一次数据迁移”是当时接受的代价，不是没人想过的后果；原文“在 `docs/v0` 里查不到关于格式怎么演进……的裁定”不对。照准则 §6，要反对这条裁定得引它并给新的理由。
2. **“没有任何测试会变红”说过了头。** 只改结构体时有两个测试变红（上面跑出来的），而且正是因为 `frozenDoc` 读不出来。原文的场景要成立，改的人得同时去改 `frozenDoc`——它的注释写着“as a cycle's progress_snapshot stores it”，`DecodeFrozen` 的注释写着不是 `EncodeFrozen` 写的文档会被拒绝。绊线是有的，只是红了之后没有一句话告诉人“先回填旧行”。

**剩下的、仍然值得记的**：那条裁定只写在阶段记录里；`frozenDoc`、`Frozen`/`Counts`、`DecodeFrozen`、迁移 `00048` 的注释都没有提“改格式要先回填旧行”。把黄金文档当普通期望随手改绿的人得不到第二次提醒，之后单元测试、数据库测试与 e2e 确实全绿，升级后的后果如原文所述（范围大，但很响、不丢数据，补一条回填迁移即可恢复）。

**为什么不是“重要”**：今天没有错误行为；v0 还没有发布，库里没有要迁的快照；这不是“已在明显拖累维护”的结构问题，而是下一次改这几个类型时的一个陷阱，并且有裁定与一道绊线挡在前面。

**建议随之收小**（工作量 小）：在 `frozenDoc` 与 `Frozen`、`Counts` 的注释里写明“这是已发布的存储格式，改它要带回填迁移”，并引上面的裁定；`frozenDoc` 改名为第一版的黄金文档，以后每改一次格式加一份、旧的保留并要求读得出来（或由回填迁移的测试证明旧文档被改写）。原文建议的带版本的存储类型与按名取键可以等到第一次真要改格式时再做，不必排在发布之前。

### S10-02 成立，维持“一般”

逐项数过（`server/internal/modules/planning/app/`）：

- `lockWorld` 38 个字段（`lock_test.go:17-66`），64 个方法分在 13 个测试文件，28 个测试文件里 19 个用到它。都对。
- 加锁之路的前缀（含 `"Enter 1 outside tx"` 的字面量序列）18 处、11 个文件，对。其中 6 处在 `lock_test.go`（2）与 `lock_modules_test.go`（4），是这份合同自己的测试，本来就该跟着改；与被测用例无关的是其余 12 处、9 个文件。给加锁之路加一步时 18 处都要改，原文的数字成立。
- “49 处”略有出入：`slices.Equal(w.calls, …)` 有 48 行（21 个文件），其中 10 行属于 `freezeWorld`（`freeze_cycles_test.go` 3、`freeze_cycles_failures_test.go` 1）与 `targetWorld`（`issue_targets_test.go` 6），不是 `lockWorld` 的；属于 `lockWorld` 的约 38 处。不影响结论。
- 散落的夹具位置逐个核过（`date`、`lockEditor`、`str`、`sprintWorld`、`ptrTo`、`completedSprint`、`deletionEvents`、`ascendingIDs`、`newModuleWorld`、`progressFrozen`），行号都对；`transfer_cycle_issues_test.go` 确实要到 `update_cycle_test.go`、`archive_cycle_test.go`、`create_cycle_test.go`、`get_progress_test.go`、`lock_test.go` 五个文件找定义；`deletionEvents` 被 10 个文件当发布者用。

没有推翻它的裁定：文档里没有关于夹具组织的规定。但改的时候有一条要守住——`docs/v0/M6-cycles-modules/specs/P4-progress-transfer.md:202` 记着“只有用例单测的调用序列钉住动作名”（把 `*.write` 换成 `*.read` 时权限矩阵不会失败）。所以建议 2 里“剥掉加锁之路的前缀”的辅助函数必须以动作名为参数并核对 `Authorize <动作>` 的两次出现，不能只剥不核；否则会丢掉这些序列今天唯一在起作用的那部分保护。

### 补充发现

没有。核的过程中读过 `app/lock.go`、`app/read.go`、`app/freeze.go`、`app/freeze_cycles.go`、`app/transfer_cycle_issues.go`、`app/list_cycles.go`、`app/get_progress.go`、`adapter/postgres/progress.go` 与 `progress.sql`、`domain/progress.go` 全文，没有撞见漏报的“重要”或“阻塞”缺陷。
