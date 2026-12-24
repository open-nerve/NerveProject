# S11 导航与通知

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `server/internal/modules/navigation/`（视图、收藏、最近访问）与 `server/internal/modules/notification/`。

- **源码全读**：清单里的 95 个文件、8490 行，一行不落。`navigation` 54 个（`domain` 8、`app` 24、`adapter/http` 5、`adapter/postgres` 5 个 Go 与 5 个 SQL、`adapter/river` 3、模块根 3）；`notification` 41 个（`domain` 9、`app` 9、`adapter/http` 3、`adapter/postgres` 7 个 Go 与 6 个 SQL、`adapter/river` 4、模块根 3）。
- **测试**：74 个文件、13452 行。全读 13 个文件约 2970 行，另读 9 个文件的一部分约 1330 行，合计约 4300 行，约三分之一。
  - 全读：`notification/app` 的 `fanout_fakes_test.go`、`fanout_test.go`、`inbox_fakes_test.go`、`update_notification_test.go`、`mark_all_read_test.go`；`notification/domain/recipients_test.go`；`notification/adapter/http/notifications_test.go`；`notification/adapter/postgres/mark_read_test.go`；`navigation/app` 的 `views_fakes_test.go`、`favorites_fakes_test.go`、`recent_fakes_test.go`、`update_favorite_test.go`、`delete_rows_test.go`。
  - 读了一部分：`navigation/app/create_favorite_test.go`（1–200）、`notification/app/list_notifications_test.go`（1–120）、`notification/adapter/postgres/inbox_test.go`（1–140）、`navigation/adapter/postgres` 的 `delete_rows_test.go`（100–215）、`purge_test.go`（150–303）、`recent_visit_cap_test.go`（60–286）、`navigation/adapter/http/handler_test.go`（1–120）、`notification/adapter/river/fanout_test.go`（1–190）、`notification/domain/changes_test.go`（1–60）。
  - 其余 52 个测试文件只看了文件名、测试名与按关键词的 grep（`wantCalls`、`time.Sleep`、`notifiedBy` 等）。
- **跟出切片读过的**（只为确认本片的路径，不展开评价）：`bootstrap` 的 `notification_ports.go`、`navigation_ports.go`、`app_modules.go` 里两个模块的装配与 `gate.go` 的事务；`issue` 的 `module_notification_issues.go`、`app/list_settings.go`、`domain/listvocab.go` 的 `ListFilterValueAllowed`、`app/delete_rows.go`；`planning/app/delete_rows.go` 与它的 River worker；`shared/list_settings.go`、`shared` 的 `Event`；迁移 `00049`、`00052`、`00053`、`00054`；`api/common.yaml` 的 `IssueListDisplayFilters`；前端的 `use-unread-notification-count.ts` 与 `top-navigation-root.tsx`（S11-01 的触发频率）；`bootstrap/navigation_views_round_trip_test.go`（视图词的守卫）；`configs/config.yaml` 的几个默认值。
- **文档**：M7 设计 §3.2–§3.4、§3.7–§3.9、§6、§15；M8 的 `handoffs/M7-closeout.md` 的 M7-M8-01、-02、-05、-08、-09；M8 设计 §11.3 与附录 A 里 M7-M8 的各行；P1b、P1c 阶段记录 §3、§4；预检 re-84、re-91 的相关条目；README 与发布说明里“通知表不设保留期”一条。
- **跑过的**：`go vet ./navigation/... ./notification/...`（无输出）。没有跑测试：`domain`、`app` 的结论都能从代码读出；`adapter/postgres` 的测试与 S11-01 的实测要 Docker，按准则不跑，所以 S11-01 的量级是推算，不是实测。
- **静态扫描**：本片的线索是测试里的 `bodyclose`（`httptest` 的记录器，没有连接可漏）、测试函数的复杂度（并入 S11-03、S11-05）、`prealloc`、`delete_rows.go` 等处的 `int → int32`（适配器在调用前已把上限卡到 `MaxInt32`，`navigation/adapter/postgres/delete_rows.go:99-104`、`notification/adapter/postgres/inbox.go:54-59`）、两处 `exhaustive`（`favorite_sight.go:152` 对文件夹答“不是目标”，`see.go:156` 对读与建答“许可”，都是有意的缺省）。克隆线索里 `deletedProjects` 的四份已登记到 v0 之后（见第 6 节），删除任务的那一份并入 S11-02。

## 2. 结论

这两个模块的行为质量很高。通知的扇出（谁收、去重、发送时与读时两次复核、与删除的串行、重试的幂等）、收藏与最近访问对“已删或失去权限的目标”的处理、视图存的筛选词的演进，都有写明的规则、一处实现、能失败的测试；重点怀疑的路径（第 6 节列了 14 条）没有找到错误行为，**没有阻塞项，也没有重要项**。

最要紧的一件是通知的读侧（S11-01）：未读数、带稀疏筛选的列表与“全部已读”三条查询的代价都随收件人没清掉的通知线性增长，而通知不设保留期；其中未读数在每个工作区页面挂载与每次窗口聚焦时都精确地数一遍，顶栏却只用到“是否大于零”。写侧有三个规模测试，读侧一个都没有。

第二件是结构上的重复（S11-02）：“父对象删除之后分批软删”的整套机制在四个模块各实现一遍，本片占两份，副本之间已经出现行为差别。

测试覆盖的性质很全，但 `app` 层的写法偏脆（S11-03）：约六十处断言逐字钉住整条调用序列，夹具三层嵌入。

模块边界合适：两个模块都是纯下游，只经端口读别的模块、只经事件得知删除与归档，自己不发布事件。在这上面继续迭代是放心的。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S11-01 | 一般 | 性能 | 中 | 通知读侧的三条查询随未清的积压线性变慢：未读数每次挂载与聚焦都把未读行全数一遍，稀疏筛选的列表整段扫，读侧没有规模测试 |
| S11-02 | 一般 | 架构 | 中 | “父对象删除后分批软删”的机制（带预算的循环、River worker、两项配置）在四个模块各实现一遍，本片两份，副本之间已有行为差别 |
| S11-03 | 一般 | 测试 | 中 | `app` 的用例测试约六十处逐字断言整条调用序列，夹具 `world` ← `shelf` ← `recents` 三层嵌入，改一次读的次序或日志格式要改几十处期望 |
| S11-04 | 轻微 | SOLID | 高 | 通知的事件清单 `EventTypes()` 与规则表 `notifiedBy` 是手写的两份，`commentOf`、`WorkItem` 又各有一份分支，漏改没有测试提醒 |
| S11-05 | 轻微 | 测试 | 中 | 清理（purge）测试逐表复制同一个模板，几份 adapter 测试用编号与取模条件造夹具，读的人要心算 |
| S11-06 | 轻微 | 清理 | 高 | 零散清理项：视图的文件与类型用了通用名、“target” 一词三义、只有测试读的返回值、注释引用评审内部编号、`FavoriteLocks.run` 过于稠密 |

### S11-01 通知读侧的代价随未清的积压线性增长，读侧没有规模测试

- **位置**：
  - `server/internal/modules/notification/adapter/postgres/queries/inbox.sql:31-37`（未读数）、`:12-24`（列表）
  - `server/internal/modules/notification/adapter/postgres/queries/mark_read.sql:18-29`（全部已读的批）
  - `server/migrations/sql/00049_notification_notifications.sql:47-51`（两条索引）
  - 触发频率（跨切片，S26）：`web/apps/web/core/hooks/use-unread-notification-count.ts:22-31`、`web/apps/web/core/components/navigation/top-navigation-root.tsx:32-33`、`:60-62`
- **现状与证据**：
  - 未读数是精确的 `count(*) FILTER`，走部分索引 `notifications_receiver_unread_idx (receiver_id, workspace_id) WHERE deleted_at IS NULL AND read_at IS NULL AND archived_at IS NULL`。查询还要 `sender`、`snoozed_till`、`project_id`、`issue_created_by_id` 四列，索引里没有，所以每一条未读行都要回表，再逐行做 `EXISTS (… unnest …)` 的可见判断。代价与“这个人在这个工作区的未读、未归档行数”成正比。
  - 这个数被取得很勤：钩子的注释写明“as a page mounts, as the workspace changes, and as the tab regains focus”，写操作之后还会再取。而顶栏只画一个红点（`unreadCount > 0`），精确的数只进读屏标签与通知页的页签。
  - 列表走 `notifications_receiver_list_idx (receiver_id, workspace_id, created_at DESC, id DESC)`，`sender`、`archived_at`、`snoozed_till`、`read_at` 都是回表后的过滤。匹配行不足 `limit+1` 时要把这个人在这个工作区的全部未删通知扫完才停：`tab=mentions`（被提及不满一页）、`archived=true`、`snoozed=true` 都是这种形状。
  - 全部已读的每一批对“剩余未读”按 id 排序一次（预检 re-84 m7 已知，P1c 只记了 1 万条时单批的耗时、不设门槛），总代价是未读数的平方除以 1000。
  - 通知不设保留期（M7 设计 §3.4，M7-M8-01 维持）。README“通知表不设保留期”一条自己的中档假设是每人每天引起 80 个写、每个写 3 个收件人，折到一个账户上是一年约 8.7 万行；多数人不会去清未读。
  - `bootstrap` 的三个规模测试（`notification_scale_test.go`、`notification_backlog_scale_test.go`、`notification_auto_archive_scale_test.go`）量的都是写侧：一次分发的持锁、积压的排空、自动归档一轮。读侧没有。
- **触发条件与后果**：一个账户在一个工作区积了 N 条未读（按上面的假设，一年约 9 万、三年约 26 万）。每次页面挂载或窗口聚焦，未读数的查询回表 N 行；N 到几十万时热缓存下是百毫秒级、冷缓存下更久，乘以每个在线用户每天几十次。打开“提及”“已归档”“已暂缓”页签时同样整段扫。第一次点“全部已读”时，N 超过约二十万就很可能在 `server.request_timeout`（默认 15 秒，`server/configs/config.yaml:15`）内标不完，回答是错误、已标的留着，要再点（这一条的行为是写明的，量级没有写）。没有数据错误，是随使用时间变差的延迟。以上量级是由查询与索引的形状推出来的，没有实测。
- **建议**（工作量 中；要加迁移或改契约的部分可放到 v0 之后）：
  1. 未读数封顶：两个页签各数到一个上限（例如 100）即停（`SELECT count(*) FROM (SELECT 1 … LIMIT 100)` 两段），契约写明上限，页面显示“99+”。这一条去掉了最常走的那条线性路径，不用迁移。
  2. 或者给未读的部分索引加 `INCLUDE (sender, snoozed_till, project_id, issue_created_by_id)`，让计数不回表。
  3. 给“提及”页签加一条 `WHERE deleted_at IS NULL AND sender = 'mentioned'` 的部分索引；“已归档”“已暂缓”可以接受整段扫，但要写明。
  4. 补一个读侧的规模测试（一个收件人 10 万行：未读数、`tab=mentions`、`archived=true`、全部已读各量一次），把数字写进 M7-M8-01 的观察里。
- **裁定核对**：M7 设计 §3.4（“通知不设保留期……M8 观察增长”）、M7-M8-01（处理结果只估了磁盘，README 与发布说明的已知限制也只讲磁盘）、预检 re-84 m7 与 P1c spec `:155`（全部已读的排序，已知、不设门槛）、M8 设计 §15 D1（聚焦重取两类计数）。没有一处谈到未读数与稀疏筛选的列表随积压变慢，所以报；“不设保留期”这条裁定本身不在这里重提。

### S11-02 “父对象删除后分批软删”的机制在四个模块各实现一遍

- **位置**（本片）：
  - `server/internal/modules/navigation/app/delete_rows.go:71-105`、`adapter/river/delete_rows.go:41-76`、`adapter/river/row_deletions.go:11-21`
  - `server/internal/modules/notification/app/delete_rows.go:60-101`、`adapter/river/delete_rows.go:44-83`、`adapter/river/row_deletions.go:9-19`
  - 同一套的另两份（跨切片，S08/S09、S10、S16）：`server/internal/modules/issue/app/delete_rows.go`、`server/internal/modules/planning/app/delete_rows.go:84-127` 与各自的 `adapter/river/delete_rows.go`；配置四组 `delete_batch`、`delete_budget`（`server/internal/platform/config/config.go:185-228`）
- **现状与证据**：四个模块各有一个 `DeleteRows` 用例与一个 `DeleteRowsWorker`，骨架相同（导航、通知、规划三份的循环几乎逐句相同，`issue` 那一份多包了一层 `deleteRowBatches`）：校验参数 → 记开始时刻 → 逐步骤、逐批（每批一个事务）→ 查 `ctx.Err()` → 到预算即停 → 空批结束一步 → `slices.MaxFunc` 推游标；worker 都是“失败且到最后一次时记一条 exhausted 日志、未完成则 `JobSnooze(0)`、`Timeout = budget + 5s`”。`diff` 导航与规划的 worker，只差参数名与日志里的模块名。四份的 app 循环合计约 450 行、worker 约 300 行。
  - 副本之间已经有行为差别：`issue`、`planning` 在到预算时多查一次“还有没有剩余”来决定 `Complete`（`planning/app/delete_rows.go:101-108`），`navigation`、`notification` 不查，直接答未完成、多跑一轮（`navigation/app/delete_rows.go:84-86`、`notification/app/delete_rows.go:82-84`）。两种都对，但同一个机制有两种行为，读的人要逐份确认。
  - 同一条线上的另外两件已经有着落：清理（purge）那一半已在 M8/P2a 抽成 `platform/purge`；订阅者里的 `deletedProjects` 四份已登记到 v0 之后（M7-M8-09.1）。循环与 worker 这一半没有登记。
- **代价**：下一次要动这个机制时要改四到五处，而且要动它的事已经排着：M7-M8-05 要把 30 条 `IN (SELECT … LIMIT … FOR UPDATE)` 改成 `MATERIALIZED` 的 CTE 并给五个模块各补一个上限测试（其中本片 7 条）；想让任务结束时记一条“删了多少行”的日志（见 S11-06 第 3 项）也要改四处。v0 之后再加一个有自己表的模块，就要再拷约 250 行、再加两项配置。
- **建议**（工作量 中；与 M7-M8-09.1、M7-M8-05 一起做最省）：在平台里放一个不知道表的小帮手，例如 `rowdeletion.Run(ctx, tx, now, budget, batch, steps ...Step) (deleted int, complete bool, err error)`，`Step` 是 `func(ctx, after, limit) ([]uuid.UUID, error)`；再放一个泛型的 worker（参数类型、日志名、用例三样可变）。各模块留下自己的步骤表与前置条件（通知的“等工作项删完”、导航的范围）。到预算时查不查剩余，统一成一种。不要再往上抽“删除框架”。
- **裁定核对**：M7-M8-09（`deletedProjects` 与 purge，没有提循环与 worker）、M6-M8-02（purge 的分页器）、M8 设计 §11.3 的 v0 之后清单、总体设计 §6.1/§6.3 的“不要过度设计”。没有相关裁定；跨切片，请 S16 归并。

### S11-03 `app` 的用例测试逐字断言整条调用序列，夹具三层嵌入

- **位置**：
  - 断言的帮手：`server/internal/modules/navigation/app/views_fakes_test.go:26-29`（注释写明“a test holds the whole order of a call's reads, locks, decisions, clock and writes”）、`:271-276`（`wantCalls`）；`server/internal/modules/notification/app/list_notifications_test.go:37-42`（`sameCalls`）
  - 期望序列的样板：`navigation/app/create_favorite_test.go:34-74`（`kindCalls`、`callsOf`）、`navigation/app/favorite_rows_test.go:88-104`（`rowCalls`、`checked`）、`notification/app/fanout_test.go:22-27`（`commentedCalls`）、`notification/app/list_notifications_test.go:26-29`（`inboxOpened`）、`notification/app/update_notification_test.go:29-32`（`reachedCalls`）
  - 夹具：`navigation/app/views_fakes_test.go:29`（`world`）← `favorites_fakes_test.go:32`（`shelf`）← `recent_fakes_test.go:49`（`recents`）
  - 按时钟被读的次数写的测试：`navigation/app/delete_rows_test.go:178-196`、`notification/app/delete_rows_test.go:142-160`
- **现状与证据**：`navigation/app` 有 32 处 `wantCalls`，`notification/app` 有约 30 处对调用记录的逐字比较（`sameCalls` 与 `slices.Equal(f.calls, …)`）。序列里既有契约性的次序（锁的次序、404 先于 422、锁后读时钟、哪些调用在哪个事务里），也有偶然的次序：不加锁的读彼此的先后（`"cycles sprint"` 在 `"project targets web"` 之前、`"readable alice acme"` 在最后；`State` 在 `Identifier` 之前、`DecideMany` 在 `CommentText` 之前）与日志的文字格式。`TestDeleteRowsStopsAtItsBudget` 让假时钟每读一次走 10 秒，期望值取决于循环里读了几次时钟。
  - 三个领域的替身层层嵌入：最近访问的测试用的是收藏的 `shelf`，`shelf` 用的是视图的 `world`；`newRecents()` 还回头改 `shelf` 里 `web` 的项目目标。`alice`、`moment`、`icon`、`ptr` 这些包级变量跨文件共用。
  - 同一种写法的代价在仓库里有过记录：M8/P2 给规划的写加一行 `Publish`，提交 `8d619dc99` 的说明里列出“断言整条调用序列的 `TestUpdateCycle`、`TestUpdateModule`……四格……在写之后多一行 Publish”，逐个改期望。
- **代价**：下一次把扇出里 `State` 与 `Identifier` 两次读合成一次，或把收藏的 `Readable` 提到读目标之前，行为不变，两个包里各有二三十处期望的序列要跟着改；改 `world` 里一条日志的文字，视图、收藏、最近访问三个领域的测试一起红。红的原因是“次序变了”，看不出是不是契约性的那一部分变了，评审的人要逐条判断。真正的锁序在 `adapter/postgres` 的锁序测试与 `bootstrap` 的交错测试里另有一层守着（`favorite_locks_test.go`、`navigation_*_interleaving_*_test.go`）。
- **建议**（工作量 中，可以随下一次动到这些测试时渐进做）：每个用例留一条完整次序的测试；其余的测试只断言契约性的那部分——一个 `wantOrder(calls, "share workspace", "share project", "lock favorite")` 式的子序列帮手，加上已有的 `wroteNothing`、`wroteNoFavorite`。预算测试让假时钟由测试显式拨动，不靠被读的次数。最近访问的测试给自己一个只含所需端口的小替身，不嵌 `shelf`。
- **裁定核对**：硬规则对锁序测试的要求（M7-M8-07.4 的“目录驱动的锁序测试”）与 P1c spec 2.7 的七步次序——次序本身是契约，这条不反对断言它，只反对把偶然的次序与日志格式一起钉死。没有规定“必须断言整条序列”的裁定。跨切片，请 S33 归并（S10-02 是同一种写法）。

### S11-04 通知的事件清单与规则表并行几份，漏改没有守卫

- **位置**：`server/internal/modules/notification/domain/changes.go:16-31`（类型常量）、`:35-38`（`EventTypes()`）、`:111-126`（`notifiedBy`）、`:197-204`（`commentOf` 的分支）、`:264-282`（`WorkItem` 的分支）、`:290-292`（`MayNameAnotherProject`）；`server/internal/modules/notification/domain/changes_test.go:15-23`
- **现状与证据**：订阅者订哪些事件由 `EventTypes()` 的手写列表定（`app/fanout_events.go:20`），每个事件怎么通知由 `notifiedBy` 的键定，两者没有互相推出。`TestEventTypes` 把 14 个名字再手写一遍去比 `EventTypes()`，不比 `notifiedBy`；测试里没有一处引用 `notifiedBy`。评论类事件的 `CommentID`、工作项从哪个变化取，又各在一个 `switch` 里按类型列一遍。
  - 同一个文件旁边的 `navigation` 已经做对了：收藏连带的订阅类型由 `cascades` 表的键排序推出（`navigation/app/favorite_cascades.go:49`，提交 `5d0a6d454` 专门为此重构）。
- **代价**：下一次加一种可通知的事件（v0 之后的清单里有标签事件、迭代与模块删除时逐项的 `issue.updated`）要在这一个文件里改四到五处。只加进 `notifiedBy` 而漏了 `EventTypes()`，订阅者收不到这个事件，结果是静默地不通知，`domain` 的测试全绿；只有写了那种事件的 `bootstrap` 全链测试才会发现。评论类的新事件漏了 `commentOf`，通知就没有评论 id 与摘录，同样不报错。
- **建议**（工作量 小）：`EventTypes()` 由 `notifiedBy` 的键按固定次序推出（保留现在的次序可以用一个有序的切片做规则表的唯一来源，再由它建索引）；把“是不是评论的事件”“工作项取自哪个变化”做成 `notified` 的两个字段，去掉 `commentOf` 与 `WorkItem` 里按类型的分支。至少先加一条测试：`EventTypes()` 与 `notifiedBy` 的键集相等。
- **裁定核对**：P1b spec 2.3、2.9 与 P1b 阶段记录 §3，没有相关裁定。

### S11-05 清理测试逐表复制，几份 adapter 测试用编号与取模造夹具

- **位置**：
  - 复制的模板：`server/internal/modules/navigation/adapter/postgres/purge_test.go:77-141`、`:164-229`、`:243-303`；`server/internal/modules/notification/adapter/postgres/purge_test.go:68-131`（另五个模块各有一份同形的，跨切片）
  - 编号与条件造的夹具：`navigation/adapter/postgres/delete_rows_test.go:121-205`（认知复杂度 54）；`notification/adapter/postgres/mark_read_test.go:45-93`（`:54` 的 `[]int{1, 3, 4, 5, 6, 7, 8, 9, 18, 21}` 指向另一个文件 `inbox_test.go:109-133` 里 19 条按编号的通知）
- **现状与证据**：四个 `TestPurge*` 的步骤、断言与报错文字逐句相同（“first batch=… want the lowest eligible id only”“after the greatest=…”“page in a caller's transaction=…”“accepted invalid batch”），只换表名与造行的函数；收藏那一份多一个文件夹连带的情形。`TestDeleteFavoritesOfADeletedParent` 在一个函数里覆盖三种范围，夹具由 `if n%2 == 0 { user = w.other }`、`if tt.kind == "folder" || n == 2 || n > 3 { in = nil }` 这样的条件生成，期望值是 `numberedID(1)、(3)、(4)、(5)`；要知道 4 为什么被删、2 为什么留下，得把循环在心里跑一遍。静态扫描在这两个模块的测试里标了约 25 个复杂度超线的函数，多数是这一类。
- **代价**：purge 的行为改一处（例如 `platform/purge` 的分页换游标），七个模块的同形测试逐份改。夹具靠编号与取模的测试，在加一种情形时容易错成“改了循环条件，顺带改变了别的行的归属”，而断言只比 id 的集合，错了不一定红得明白。
- **建议**（工作量 小到中）：在 `platform/purge` 旁放一个测试帮手（给它“造一行”的函数与要测的 `Delete`，它跑那五步），各表只留自己特有的情形（收藏的文件夹连带）。按编号的夹具改成具名的行表（`{name: "bob 的、在文件夹里", …}`），期望按名字写；`mark_read_test.go` 的那一串编号换成从 `readNotes` 里按性质选出来。
- **裁定核对**：M7-M8-08（测试文件的行数）、M7-M8-07（测试的隔离与前提），没有相关裁定。跨切片，请 S33 归并。

### S11-06 零散清理项

- **位置与现状**：
  1. **视图的文件与类型用了通用名**：`server/internal/modules/navigation/app/` 里 `locks.go`、`reads.go`、`writes.go`、`see.go`、`ports.go` 与类型 `Locks`、`Reads`、`WriteDeps`、`Words`、`named`、`held`、`write` 都只属于视图，而同一个包里收藏与最近访问的都带前缀（`favorite_locks.go` 的 `FavoriteLocks`、`recent_locks.go` 的 `RecentVisitLocks`）。读到 `app.Locks` 看不出它不管收藏。
  2. **“target” 一词三义**：`see.go:120` 的 `target()` 造的是鉴权的 `shared.Target`；收藏里 `Targets`、`entity`、`aim` 说的是收藏指向的对象；最近访问里又有 `recentTarget`、`targetOf`、`RecentTargets`。
  3. **只有测试读的返回值**：`DeleteRowsResult.Deleted`（`navigation/app/delete_rows.go:16`、`notification/app/delete_rows.go:25`）在生产代码里只被累加，worker 不读、不记日志；删除任务做完时没有一条“删了多少行”的记录。
  4. **注释引用评审内部编号**：`re-84 I1/I2/m7`、`T5's probe`（`notification/adapter/postgres/queries/mark_read.sql:5`、`:12`、`:15`、`:17`）、`re-115 m11`（`notification/domain/filter.go:119`）、`re-91 I2/m3`（`navigation/app/favorite_locks.go:23`、`favorite_cascades.go:62`）、`D33, PE-7`（`navigation/domain/favorite.go:58`）、`DP-15`、`D42`、`R5` 等。这些编号要到 `docs/reviews/` 与各 spec 里才查得到，光看代码不知道指什么；`notification/app/fanout.go:42-56` 的方法注释是一句十五行的长句。
  5. **`FavoriteLocks.run` 过于稠密**：`navigation/app/favorite_locks.go:167-218`，认知复杂度 36。`favoriteWrite`（`:62-70`）用六个可空字段（`target`、`project`、`view`、`parentID`、`row`、`children`）区分建、改、删、删文件夹四种写，`run` 里靠判空分流，锁序由语句的先后保证。
  6. **两个模块的 HTTP 测试比较回答的方式不一**：`navigation` 用 `sameJSON` 按值比，`notification` 用整串字节相等（`body != want+"\n"`），后者依赖生成代码的键次序。
- **代价**：都是读与找的成本。第 3 项是运维上少一条能核对的日志；第 5 项是下一次给收藏加一种写或一把锁时，要把六个判空的组合重新推一遍。
- **建议**（工作量 小）：1、2 改名（`view_locks.go` 的 `ViewLocks` 等；鉴权的那个叫 `authTarget`）；3 在 worker 结束时记一条带行数的 Info，或去掉这个字段；4 注释里把编号换成一句能独立读懂的理由，编号留在提交说明与 spec 里；5 把四种写各自要取的锁列成一个小表（或三个小函数），`run` 只按表的次序取；6 统一用按值比较。
- **裁定核对**：没有相关裁定。

## 4. 架构与 SOLID

**职责与边界**。两个模块都是纯下游：`notification` 读 `issue`（行锁、列、关注者、评论文字、访客规则）、`project`（状态名、标识）、`access`（批量判定、可读项目）、`workspace`（按 slug 找）；`navigation` 再多读 `planning`（迭代、模块的目标）与 `issue` 的列表词。全部经端口，值在 `bootstrap` 里转换；没有模块依赖它们，它们不发布事件，删除与归档只经事件得知。这个方向是对的，也回答了“边界是否合适”：合适。`navigation` 一个模块装了视图、收藏、最近访问三块，三块之间只有“收藏可以指向视图”一条真实的联系，共用的是工作区与项目的端口、`allow`/`decideWorkspace` 与一个删除任务；合在一起没有造成纠缠，拆开反而要多三套装配，不建议拆，只建议把名字理清（S11-06）。

**值得保留的做法**：

- 写的套路一致：锁之前先读、先判（拒绝的人不取锁），事务里取锁、重读、再判，时钟在最后一把锁之后读（`navigation/app/locks.go:55-81`、`favorite_locks.go:167-218`、`recent_locks.go:84-111`）。
- “看不看得到”只有一个谓词，列表与写共用：收藏的 `sight.shows`、最近访问的 `recentSight.sees`、通知的三条 SQL 里同一段 `EXISTS`。
- 指向已删或失去权限的对象，用“读时过滤兜底 + 事件连带清理”两层：连带漏了（交错、任务失败）读时过滤仍然挡得住。
- 扇出的幂等放在数据库（部分唯一键加 `ON CONFLICT DO NOTHING`），与删除的串行放在工作项的行锁上，都不靠任务不重复。
- 所有 404 用同一个错误值，测试用 `err != want` 比值本身，保证回答不透露是哪一种“看不到”。
- 视图存的筛选词有一条从契约出发的往返守卫（`bootstrap/navigation_views_round_trip_test.go`）：契约里每个筛选键、次序、分组都存一遍、读回、发给列表；新加一个键而漏了 CHECK 或词表就会红。已存的失效 id（删掉的标签、迭代）只做格式校验（`issue/domain/listvocab.go:95-116`），不会让列表 422。
- `cascades` 的订阅类型由表的键推出（对照 S11-04）。

**扩展时要知道的耦合**（都有裁定或守卫，不作为发现，写在这里免得以后踩）：

- **访客规则有四份**：`issue` 的 `HiddenFrom`、通知三条 SQL 里的 `NOT g.own_only OR issue_created_by_id = receiver`（`inbox.sql:17`、`:37`，`mark_read.sql:23`），由 `bootstrap/notification_guest_rule_sql_test.go` 的六格测试钉在一起（P1c spec R2，为了在 `LIMIT` 之前过滤）。规则若要改成“访客也看分配给自己的”，端口 `HiddenFrom(creator, account, ownOnly)` 的签名、三条 SQL、通知行里只存创建者的快照列都不够用，是一次带迁移的改动。
- **事件的形状靠字符串约定**：通知按字段名读变化（`assignees`、`mention`、`requested_on`、`comment_html`、`url` 等十几个），导航按类型名订事件，都不引入发布方的包；由 `bootstrap` 的全链测试守。订阅者对事件做整体校验，不合就让发布方的写失败（P3c spec §2.6、re-91 m3 的裁定），例如 `cascadeOf` 要求归档事件没有变化、删除事件恰好一条 `name`、执行者不为空（`navigation/app/favorite_cascades.go:68-84`）。给这些事件加一条变化，或以后有“系统自动归档迭代”（执行者为空），要同时改订阅者，否则归档、删除会 500。
- **快照里的归属不会跟着变**：通知行存 `project_id` 与 `issue_created_by_id`。今天工作项不能换项目；以后若能，旧通知的可见会按旧项目判。
- **端口的值各存一份**：`ProjectGrant`（导航）、`Grant`（通知）、`issue.ProjectGrant`、`access` 的授权是同一个两字段的结构；`ProjectTarget`、`PlanningTarget`、`IssueSummary`、`IssueColumns` 等也是提供方与消费方各一份，`bootstrap` 用类型转换接上（两个模块合计 293 行转发）。字段不一致会编译失败，这是守卫；代价是给最近访问的摘要加一个字段要动提供方、消费方、HTTP 转换、契约四处。这是全仓库的端口约定，交 S16 评价。
- **事务的策略在装配处**：`notification.Deps` 有四个 `TxManager`（`JobTx`、`ReadTx`、`Tx`、`MarkTx`），哪个带锁期限、哪个把超时答成 503，由 `bootstrap/app_modules.go:95-103` 决定，用例里只有注释说明。接错了，模块自己的测试看不出来。
- **领域层解析查询串**：`notification/domain/filter.go:139-182` 的 `ListQuery`、`ParseListFilter` 认的是查询串的写法（逗号分隔、`"true"`/`"false"`），为的是把所有问题合成一个 422。别的传输要复用这个用例时得先把参数编回字符串。
- **收藏的种类是并行的几张表**：`FavoriteKind.valid()`、`Targets.read`、`sight.find`、`cascades`、表上的两条 CHECK。只有四种目标，漏改时新种类会被答成“不是可收藏的目标”，任何一条该种类的测试都会发现；不建议为此引入注册表。

## 5. 测试

**有价值的**：

- `adapter/postgres` 的测试跑在真实的 PostgreSQL 上，锁的行为用 `pgtest.WaitForLockWait` 与语句级的探针判断，两个模块的测试里没有一处 `time.Sleep`。`TestMarkReadBatchMarksAtMostItsLimitWhateverThePlan` 关掉规划器的各种算子逼出重扫计划，钉住“一批不越过上限”；`TestTheTrimPassesOverAHeldVisit`、`TestTheRecentVisitsLockIsOnePersonsInOneWorkspace` 把“从不等行锁”“咨询锁只属于一个人一个工作区”做成能失败的断言。
- `inbox_test.go` 的 19 条通知覆盖了每一条边界：暂缓到此刻、差一微秒、已过；只看自己的项目里自己建的、别人建的、创建者不明的；别的收件人、别的工作区、已删的。列表、未读数、全部已读三条 SQL 用同一批数据。
- `app` 的测试用 `meanwhile` 钩子模拟“检查之后、取锁之前别人提交了改动”，逐个情形确认锁下的判定才算数。
- HTTP 的测试用替身用例，回答逐个对照契约（`apitest`），每个错误码一格。
- 测试名读得懂（`TestAFavoriteOfATargetIsStoredOnce`、`TestEveryNotificationSheCannotReachIsTheSameNotFound`）。

**问题**：

- 逐字的调用序列与三层嵌入的夹具（S11-03）。
- 复制的模板与按编号的夹具（S11-05）。
- 替身里重写了存储的规则：`shelf.InsertFavorite`、`ShareFolder`、`UpdateFavorite` 照着 SQL 再实现一遍（“mirrors the store's rules”，`favorites_fakes_test.go:145-203`、`:279-293`），`inboxPorts.HiddenFrom` 重写了访客规则（`inbox_fakes_test.go:215-222`）。SQL 那一边有 adapter 测试，所以不会漏掉真实的错误，但两边可以各自为对而彼此不同；改 SQL 的规则时记得同时改替身。
- `river/fanout_test.go:161` 用 `reflect.DeepEqual` 核“任务带回来的事件与交出去的相同”，夹具没有填的字段不在核对之内：`shared.Event` 以后加了字段而 `FanoutArgs` 没带，这条测试仍然绿。
- `mark_all_read_test.go:15` 把生产的批长 1000 在测试里再声明一次。

**缺的**：

- 读侧的规模测试（S11-01）。
- `EventTypes()` 与 `notifiedBy` 的一致（S11-04）。

## 6. 核过、没有问题的

1. **扇出的幂等**：一个事件一个事务、一条 `INSERT … ON CONFLICT (event_id, change_seq, receiver_id) WHERE deleted_at IS NULL DO NOTHING`（`notifications.sql:9-17`，唯一键在 `00049:44-45`）。任务重复投递时收件人按运行时重算，已发的不重写，后来关注的人补上。同一个事件的两次并发运行在唯一键上互等，不会多写。
2. **扇出与删除的交错**：扇出先取工作项行的 `FOR SHARE`（`fanout.go:63`），删除的 `UPDATE` 与它互等；工作项先删则扇出什么都不写，扇出先提交则删除事务里的订阅者软删刚写的行。项目删除后，`Identifier` 读不到即不写（`fanout.go:138-141`）；项目的通知要等它的工作项删完才删（`delete_rows.go:65-75`），所以不会有扇出在删除之后再写进来。
3. **收件人**：执行者不收；这次被提及的人只收提及；复核按运行时的读权限加访客规则；指向另一个工作项的 id 读时按读的人此刻的可见换成名字，看不到的答 `null`。“快照与关注者在任务运行时读”是已登记的观察（M7-M8-02.1，v0 之后定），不重复报。
4. **未读数与列表的口径**：逐项比了三条 SQL 的谓词（可见、`sender`、已归档、暂缓的方向与边界、已删）。未读数（全部）等于列表 `tab=all&read=false` 的行数，提及同理；暂缓按读的时刻算，`snoozed_till <= now` 即回到收件箱并重新计入；全部已读与列表用同一个 `Filter`，多一个“事件时刻不晚于请求时刻”的界。
5. **单条修改**：先读、判工作区、判项目与访客规则，全部看不到的答同一个 404，然后才取锁、读时钟、校验 `snoozed_till`（404 先于 422）；“没有变化不写”按锁下读到的行判。
6. **文件夹的物理清理不会带走活的收藏**：`parent_id` 是 `ON DELETE CASCADE`，60 天清理删文件夹时连带物理删子行。逐条路径核过：用户删文件夹是一条语句连子行一起软删，且先锁文件夹再锁子行；往文件夹里放（建、改）要先取文件夹的 `FOR SHARE` 并在锁下确认它未删，与删除互等；工作区删除时文件夹与其中各项由同一时刻的任务软删。没有“文件夹已软删而子行还活着”的路径，也没有恢复的接口。
7. **收藏指向已删或失去权限的目标**：读时过滤（不列），改与删答与“不存在”相同的 404；迭代、模块、视图的删除或归档、项目的归档在发布方的事务里带走所有人的收藏；恢复不带回。都是 M7 设计 §3.8 写明的。重复收藏靠锁加部分唯一键，两次并发的建立一个 201、一个 200。
8. **最近访问**：一个人一个工作区的咨询锁串行、同一事务里裁到 20 条；裁剪 `SKIP LOCKED` 不等行锁；列表先滤掉看不到的再取 20；收集箱里的条目能记、接受之前不列；工作项删除在原事务里软删所有人指向它的访问。
9. **视图**：只有所有者能改、所有者或管理员能删，只看自己的访客看不到别人的视图并且先于 403 答 404；开关关闭时写 409、读照常；视图列表不分页是 M7 设计 §3.7 的裁定（集合型）。已存的筛选见第 4 节。
10. **HTTP 层**：`grouping()` 对可空值调 `MustGet`（`navigation/adapter/http/convert.go:155-161`），未给键时会 panic，但 `group_by`、`sub_group_by` 在契约里是必填，`BodyShapes` 的中间件在处理器之前就拒绝了（`bodyshape.gen.go` 的 `Required`）。`mark-all-read` 的请求体必填，生成代码总会给 `req.Body`。
11. **删除任务的批查询与索引**：`WHERE project_id = … AND deleted_at IS NULL AND id > after ORDER BY id LIMIT …` 只有 `(project_id)` 的索引可用，担心过每批整段扫。规划器对大项目会选主键的有序扫描，对小项目整段扫也便宜；每次运行游标从头再来是写明的。没有实测，不报；`IN (SELECT … FOR UPDATE)` 的写法本身已登记（M7-M8-05，v0 之后）。
12. **已登记、不重复报的**：`deletedProjects` 四份逐字相同（M7-M8-09.1，v0 之后）；通知不设保留期（M7-M8-01，README 已知限制）；全部已读的每批排序（re-84 m7）；一次工作区删除时各项目的通知删除任务每 500 毫秒探一次（`notification/adapter/river/delete_rows.go:22`、`:69`，P1b spec 2.8 的设计，项目很多时的影响交 S15 看，见交回的跨切片线索）。
13. **事件订阅者的整体校验**：是 P3c spec §2.6 与 re-91 m3 的裁定，有 `bootstrap` 的事件目录测试守；代价写在第 4 节，不作为发现。
14. **排序值 `sequence`**：任何有限数都收，新收藏取“最大值加 10000”。把某一项设成极大的数之后，新收藏会与它同值（浮点加不动），列表靠 id 倒序仍把新的排在前面，CHECK 不会违反。

## 7. 复核

复核者没有看过审查过程。本片没有“阻塞”与“重要”；三条“一般”（S11-01、-02、-03）全部核了，三条“轻微”照准则不核。被核的树是 `6aa1afaa`。每条先只看位置、从代码自己推一遍，再对照原文。

跑过的（准则第 2 节许的方式，`GOPROXY=off`；探针与覆盖文件都在 `.superpowers/sdd/final-reviews-1224/tmp/S11/`，源码树没有动）：

- `go test -short -p 2 ./internal/modules/notification/app`：基线通过，37 个顶层测试。
- 覆盖一（`overlay_fanout.json`）：把 `notification/app/fanout.go:134-141` 里两次不加锁的读 `State`、`Identifier` 对调，行为不变。37 个里红 3 个：`TestFanoutLocksTheWorkItemFirstThenOnlyReads`、`TestFanoutWritesNothingNoOneIsSentOrReads`（三格）、`TestFanoutFailsAtAPortsFailure`，都在 `fanout_test.go`。再覆盖测试文件的三行（`fanout_test.go:24`、`:246`、`:247`，`overlay_fanout_with_fix.json`）即全绿。
- `go test -short -p 2 ./internal/modules/navigation/app`：基线通过，58 个顶层测试。
- 覆盖二（`overlay_sight.json`）：把 `navigation/app/favorite_sight.go:102-120` 的 `Readable` 提到读目标之前（有目标就问）。58 个里红 9 个（48 个子格），全是收藏的建、改、删与列表。
- S11-01 没有跑：三条 SQL 的量级要一个 PostgreSQL，照准则不起容器。与审查者一样，只能从查询与索引的形状推。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S11-01 | 成立 | 一般 | 读（量级无法实测） | 见下；形状与频率都对，量级仍是推算，“全部已读”那一半是已登记项的外推 |
| S11-02 | 成立 | 一般 | 读，逐份数过并 `diff` | 见下；重复与行为差别都对，但 M7-M8-05 不算它的代价 |
| S11-03 | 成立 | 一般 | 跑（两个覆盖探针）；读，逐项数过 | 见下；写法属实，数量与例子要订正，代价主要在 `navigation` 一半 |

### S11-01 成立，维持“一般”

**从代码推出来、与原文一致的**：

- 未读数（`inbox.sql:31-37`）的条件字面上含 `deleted_at IS NULL AND read_at IS NULL AND archived_at IS NULL`，能用的索引是 `notifications_receiver_unread_idx (receiver_id, workspace_id)`（`00049:50-51`）；`sender`、`snoozed_till`、`project_id`、`issue_created_by_id` 都不在任何一条索引里，每一条未读、未归档的行都要回表再做 `EXISTS`。代价与这个人在这个工作区的未读行数成正比，没有上限。
- 每次请求都是一条直接的查询，没有缓存（`app/list_notifications.go:126` → `adapter/postgres/inbox.go:42`）。
- 列表（`inbox.sql:12-24`）只有 `(receiver_id, workspace_id, created_at DESC, id DESC)` 一条索引可走，`sender`、`archived_at`、`snoozed_till`、`read_at` 全是回表后的过滤；匹配不满 `limit+1` 时扫完这个人全部未删的行。`tab=mentions`、`archived=true`、`snoozed=true` 三种形状都对。（`read=false` 而未读很少时可能是第四种：`read` 是可空参数（`:19`），通用计划下用不上未读索引；自定义计划下规划器也许改走未读索引再排序。走哪一种没有实测，不作为订正。）
- 没有东西给积压封顶：通知只在工作项或项目删除时软删，没有自动归档或自动已读（`domain/changes.go` 里的 `issue.archived` 是“发一条通知”，不是清通知）；不设保留期是 M7-M8-01 的裁定（`handoffs/M7-closeout.md:22`）。
- `bootstrap` 的三个规模测试（`TestAFanoutToAThousandSubscribers`、`TestRequestsWhileAFanoutBacklogDrains`、`TestTheAutoArchiveRoundWithAndWithoutNotifications`）都不碰 `unread-count` 与通知列表；读侧确实没有规模数据。
- 裁定：M7 设计 `:89`（“有一个只含未读、未归档行的部分索引”）、P1b spec `:39`、M8 设计 §15 D1（聚焦重取）、M7-M8-01（只估了磁盘）都读了，没有一处谈未读数或稀疏筛选随积压变慢。

**订正三处**（都不改结论）：

1. **“每次页面挂载”说大了。** 顶栏挂在 `app/(all)/[workspaceSlug]/layout.tsx` 的 `WorkspaceContentWrapper` 里（`core/components/workspace/content-wrapper.tsx:19`），在工作区里换页不重挂。取数的时机是：整页加载或进入工作区、进通知页（页签也用这个钩子）、窗口重新聚焦（SWR 的 5 秒节流，`core/lib/use-session-swr.ts:30-36`）、通知的写之后（`store/notification/notification-changes.ts:131`、`workspace-notifications/sidebar/header-options.tsx:90`）。量大的是聚焦那一项，“每天几十次”的估计仍然合理。
2. **“全部已读”那一半是已登记项的外推，不是新发现。** 每批对剩余未读排序是 re-84 m7（`docs/reviews/re-84-M7P1c预检.md:42`）与 P1c spec `:155` 已知并接受的，当时的估计是“上万条时每批是毫秒到十毫秒级”。照它线性外推，20 万条是 200 批、平均每批面对 10 万条，合计约 2–20 秒：15 秒内标不完是“可能”，不是原文的“很可能”。超时之后已标的留着、再点接着标，写在 `app/mark_all_read.go:43-48`。
3. **建议 1 的封顶在界面上已有先例，差的是契约。** 通知页的页签本来就是“99 以上显示 99+”（`workspace-notifications/sidebar/tabs.tsx:50` 的 `getNumberCount`，P4 spec `:148`），只有顶栏的读屏标签用精确数。但 `unread-count` 的契约今天答精确数，发布之后再改成封顶是接口行为的变更；要走这条路，契约的措辞最好在发布之前就留出“可封顶”。建议 2（部分索引加 `INCLUDE`）只是一次迁移，不动契约，发布之后做没有代价。

**级别**：不升——没有错误结果，要到积压上万条才显，README 的 80 × 3 是“每天都有人用的上沿”，“全部未读”又是其中最坏的情形，百毫秒级是推算。不降——这是每个在线用户每次回到页面都走的路，积压只增不减是通知的常态，而读侧一个数都没有量过。原文建议 4（补一个读侧规模测试、把数写进 M7-M8-01）是这条里最该先做的。

### S11-02 成立，维持“一般”；代价里有一条不算

**逐份数过，与原文一致的**：

- app 的循环四份 105 + 101 + 127 + 121 = 454 行（`navigation`、`notification`、`planning`、`issue` 的 `app/delete_rows.go`），worker 四份 76 + 83 + 73 + 68 = 300 行，另各有一份 17–21 行的 `row_deletions.go` 与一组 `delete_batch`、`delete_budget`（`platform/config/config.go:185-228`）。
- `diff` 四份 worker：只差包名、参数、日志里的模块名；`notification` 多一个 `Waiting` 分支与 `issueWait`。`navigation`、`notification`、`planning` 三份循环逐句同形。
- 到预算时的行为确有两种：`planning/app/delete_rows.go:101-108` 与 `issue/app/delete_rows.go:64-77` 探一次剩余再定 `Complete`；`navigation/app/delete_rows.go:84-86` 与 `notification/app/delete_rows.go:82-84` 直接答未完成。两种都对，各自写在注释里。
- `asset/app/delete_rows.go` 是另一种机制（带持久游标的扫描），不是第五份。
- 没有登记：M7-M8-09（`handoffs/M7-closeout.md:196-197`）与 M8 设计 §11.3 `:437` 只有 `deletedProjects` 与 purge；也没有“各模块自留一份”的裁定（P1b spec `:103` 的“M6 `planning.delete_rows` 的写法”是照抄的来历，不是不抽的决定）。

**订正三处**：

1. **M7-M8-05 不能算这条的代价。** 它要改的是各表的 SQL（30 条 `IN (SELECT … FOR UPDATE)`）与 adapter 的上限测试（`handoffs/M7-closeout.md:135`）。建议里抽走的是循环与 worker；抽完之后 30 条语句还是 30 条、五个模块的测试还是各一份，一处也不少改。“一起做最省”只是同一片代码顺路。
2. **代价是将来的，过去没有发生过。** 四份循环与 worker 建成之后（M4/P9、M6/P1–P3b、M7/P1b、M7/P3b–P3d）的每一次改动都是本模块自己加步骤，没有一次要几份同时改（逐份 `git log` 看过）。成立的 X 是这三件：给任务加一条带行数的日志（4 个 worker）、把到预算时的行为统一成一种（2 到 4 处）、再加一个有自己表的模块（拷约 250 行加两项配置）。
3. **建议的 `Step` 签名套不上 `issue`。** 它的关系一步里“候选”与“写了的”不是一个数（`issue/app/relation_deletions.go:23-26` 的 `BatchProgress{After, Candidates, Written}`，`issue/app/delete_project_rows.go:92-103` 以候选为零结束一步）。帮手的步骤要答这三样，而不是一串 id。

**级别**：不是缺陷；约 750 行近于逐句的重复、已有一处分歧，够“一般”。没有在拖累维护的记录，不到“重要”。交 S16 归并是对的。

### S11-03 成立，维持“一般”；数量与例子要订正

**与原文一致的**：

- `navigation/app` 的 `wantCalls` 调用 32 处、分在 12 个测试文件（另一处是定义，`views_fakes_test.go:271`）。
- 夹具确是三层：`recents{*shelf}`（`recent_fakes_test.go:49`）、`shelf{*world}`（`favorites_fakes_test.go:32`）、`world`（`views_fakes_test.go:29`）；`newRecents()` 回头改 `shelf` 的 `projectTargets[web]`。
- 两份预算测试的期望取决于时钟被读了几次（`navigation/app/delete_rows_test.go:178-190`、`notification/app/delete_rows_test.go:142-155`）。
- 没有“必须断言整条序列”的裁定。

**订正四处**：

1. **数量。** `notification/app` 对调用记录的逐字比较是 17 处（`sameCalls` 12 处、`slices.Equal(f.calls, …)` 5 处），不是“约 30”；两个包合计约 49，不是“约六十”。
2. **“两个包各有二三十处期望要改”对原文举的例子不成立**（跑出来的）：
   - 扇出里对调 `State` 与 `Identifier`：红 3 个测试，改 3 行、1 个文件即绿。`notification/app` 的序列每种只写一遍、其余切片引用：`commentedCalls`（`fanout_test.go:22`）、`inboxOpened`（`list_notifications_test.go:26`）、`reachedCalls`（`update_notification_test.go:29`）、`batchCalls`（`mark_all_read_test.go:22`）。
   - 收藏的 `Readable` 提前：红 9 个测试（48 格）；收藏的测试里写着 `"readable alice acme"` 的字面量是 10 行、3 个文件（`create_favorite_test.go:43`、`:45`、`:47`、`:50`、`:314`，`favorite_rows_test.go:71-74`，`list_favorites_test.go:44`）。
3. **四个“偶然的次序”里只有一个是偶然的。** `State` 与 `Identifier` 可以对调（探针为证）。`"cycles sprint"` 在 `"project targets web"` 之前是数据依赖：项目的 id 取自读到的迭代（`navigation/app/favorite_sight.go:82-93`）。`"readable …"` 在最后、`DecideMany` 在 `CommentText` 之前是短路：没有项目就不问 `Readable`（`favorite_sight.go:108-110`），没有人可见就不读评论（`notification/app/fanout.go:97-101`，由 `fanout_test.go:249` 的“no one allowed”一格钉住）。挪它们会改变调了哪些端口，钉住它们不算钉错。所以“行为不变”的第二个例子其实不是纯换次序。
4. **“二三十处”成立的地方在 `navigation` 的开头一段，原文没有举。** `"authorize alice …"` 作为字面量写在 `navigation/app` 的 49 行、12 个测试文件里，“slug → authorize”这段开头没有共用的帮手（对照 `notification` 的 `inboxOpened`）；`kindCalls`（`create_favorite_test.go:34-54`）与 `targetReads`（`favorite_rows_test.go:70-75`）又把每种目标的读各写一遍。给这段开头加一步（与 `8d619dc99` 给写加一行 `Publish` 是同一类改动；那个提交在 `planning`，动了 7 个测试文件、各 2–16 行，是一次真的行为增加，不是偶然次序的例子），要改的就是这个量级。

**改的时候要守住的一条**：P1b plan `:62` 写的是“单元测试钉住调用次序（先锁后读、锁后没有取项目锁的调用）”。“锁后没有别的调用”是靠整条序列全等才钉得住的；子序列的帮手钉不住它。原文建议“每个用例留一条完整次序的测试”与此相容，照做时这一条不能省。

**级别**：维持“一般”——局部的测试问题，可以随手渐进地修；成立的部分主要在 `navigation`，`notification` 一半比原文写的轻（序列已集中在四个帮手里）。S33 归并时与 S10-02 是同一类，本条较轻。

### 补充发现

没有。核的过程中读过 `inbox.sql`、`mark_read.sql`、迁移 `00049`、`app/mark_all_read.go`、`app/fanout.go`、`domain/cursor.go`（游标带纳秒，翻页不丢行）、`navigation/app/favorite_sight.go`、四个模块的 `delete_rows` 循环与 worker、`asset/app/delete_rows.go`，以及前端的 `use-session-swr.ts`、`use-unread-notification-count.ts`、`top-navigation-root.tsx`、`tabs.tsx`，没有撞见漏报的“重要”或“阻塞”缺陷。
