# S09 工作项：附属对象、删除与归档

## 1. 范围与读法

- **源码**：清单 110 个文件、6533 行，全部读完（`issue/adapter/content/sanitize.go`、`adapter/http` 12 个、`adapter/postgres` 的 Go 23 个与 `queries/*.sql` 21 个、`adapter/river` 5 个、`app` 48 个）。
- **为了看懂调用而读的切片外文件**（发现记在代码所在处，属于别的切片的放在跨切片提示里）：`issue/adapter/content/policy.go`、`projection.go`；`issue/app/lock.go`、`lock_across.go`、`lock_either.go`、`lock_share.go`、`parents.go`、`triage_guard.go`、`writes.go`（前 120 行）；`issue/domain/hierarchy.go`、`comment.go`、`rich_text.go`、`reaction.go`、`description_version.go`；`issue/module.go`（前 140 行）、`module_jobs.go`、`module_events.go`、`adapter/river/row_deletions.go`、`inserter.go`；`migrations/sql/00015、00020、00021、00023、00027、00033、00050`；`platform/purge/purge.go`、`platform/postgres/protected_purge.go`、`shared/each_project.go`、`platform/jobs/jobs.go`（客户端配置一段）；`asset/app/content_bindings.go`、`attachment_publication.go`；`planning`、`navigation` 的 `delete_rows_on_deletion.go`（与本片的逐行对比）；River v0.47.0 的 `client.go`（`JobTimeoutDefault`）与 `worker.go`（`Timeout` 的语义）。
- **测试**：清单 82 个文件、12235 行。全部文件的测试名过了一遍；细读约 4000 行（约 33%）：
  - 全读：`content/sanitize_test.go`、`http/comment_reactions_test.go`、`postgres/relation_deletions_test.go`、`app/auto_archive_test.go`、`app/delete_rows_test.go`、`app/delete_rows_on_deletion_test.go`、`app/sub_issues_test.go`、`app/delete_relation_test.go`、`app/collaboration_events_test.go`、`app/archive_issue_test.go`、`app/comments_test.go`、`app/comment_writes_test.go`、`app/relation_deletions_test.go`。
  - 读了一半以上：`postgres/purge_test.go`、`postgres/delete_rows_test.go`（夹具与第一个测试）、`postgres/subscriptions_test.go`、`postgres/auto_archive_test.go`、`postgres/delete_issue_test.go`、`app/subscription_test.go`、`app/asset_intake_access_test.go`。
  - 夹具：`app/fakes_test.go`（前 140 行）、`app/fakes_deletion_test.go`、`app/cascade_test.go`。
  - 其余测试只看了名字，没有读正文。
- **静态扫描**：`findings.tsv` 里本片源码 26 条（gocognit、gocyclo、interfacebloat、gosec G115、errorlint 等）、测试 248 条（bodyclose 74、gocognit 61、usestdlibvars 45 为主），`clones.txt` 里本片 4 条，逐条看过；有真实代价的并进了下面的发现，其余在第 6 节说明。
- **跑过的**：一个只读探针，`go test -short -p 2 -overlay .superpowers/sdd/final-reviews-1224/tmp/S09/overlay.json -run TestS09Probe -v ./internal/modules/issue/adapter/content/`（31 组绕过输入过真实的 `Sanitizer.Clean`，结果见第 6 节）。`adapter/postgres` 的测试要 Docker，没有跑。没有跑别的。

## 2. 结论

这一片的质量高：授权、锁序、删除与清理的连带、关联行的归属、分批续跑，都经过了多轮设计与交错测试，我带着“它会怎么坏”去追评论、表情、关联、父子、订阅、提及、描述版本、软删除三条路（单个工作项、项目任务、物理清理）与自动归档，**没有找到阻塞或重要级别的缺陷**。HTML 清洗的 31 组探针输入里没有一组留下脚本、事件属性或危险协议，页面一侧另有 CSP 与不用 `dangerouslySetInnerHTML` 两层。最要紧的三件事都是为以后迭代打基础的：两个逐项目的周期任务没有自己的超时与续跑点（S09-01，规模上去之后才会遇到）；工作项附属表的删除与清理按表各写一份，加一张表要动十余处（S09-02）；“归档后只读”靠每个用例自己记得写（S09-03）。测试覆盖很全，但 app 一层大量以整条调用日志为断言，重构时代价高（S09-04）。可以放心在上面继续迭代，下一次加附属表或加写用例之前先做 S09-02、S09-03 更省事。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S09-01 | 一般 | 缺陷 | 中 | 自动归档与描述版本保留两个周期任务没有自己的超时，落在 River 默认的 1 分钟上；一轮超时后每次重试都从第一个项目重来，排在后面的项目可能长期轮不到 |
| S09-02 | 一般 | SOLID | 高 | 工作项附属表的软删除、续跑探测、物理清理按表各写一份：两个端口 15、16 个方法，两份各自维护的表序，`purge.go` 13 份拷贝；加一张附属表要改生产代码 11 处 |
| S09-03 | 一般 | 架构 | 中 | “归档的项目、归档的工作项只读”的两条检查散在 16 个写用例里，默认放行，新写一个用例漏了它不会有守卫报红 |
| S09-04 | 一般 | 测试 | 高 | app 层的用例测试以整条端口调用日志（及其前缀长度）作断言，改一次内部读写次序就成片变红，失败信息难读 |
| S09-05 | 轻微 | 测试 | 高 | 测试卫生：一处永远为真的断言、一个没有测试的 `cascade_test.go`、只断言“有错”的拒绝格、没有上下文的失败信息 |
| S09-06 | 轻微 | 清理 | 高 | 清理项合并：拷贝错的 SQL 注释、不一致的错误文案与包装、散落的 scope 字面量、只转发的 `Cascade`、落在适配器里的业务规则 |

### S09-01 自动归档与描述版本保留两个周期任务没有自己的超时与续跑点

- **位置**：
  - `server/internal/modules/issue/adapter/river/auto_archive.go:30-33`、`:48-53`
  - `server/internal/modules/issue/adapter/river/trim_versions.go:28-31`、`:46-51`
  - `server/internal/modules/issue/app/auto_archive.go:44-53`
  - `server/internal/modules/issue/app/trim_versions.go:43-53`
  - 跨切片的两处根因：`server/internal/platform/jobs/jobs.go:78-86`（`river.Config` 没有设 `JobTimeout`）、`server/internal/shared/each_project.go:21-40`（每一轮从 `ids[0]` 起）
- **现状与证据**：
  - 两个 worker 都只嵌 `river.WorkerDefaults`，没有覆盖 `Timeout()`；平台建客户端时也没有给 `JobTimeout`。River v0.47.0 的 `client.go:53` 是 `JobTimeoutDefault = 1 * time.Minute`，`client.go:524` 是 `cmp.Or(c.JobTimeout, JobTimeoutDefault)`，`worker.go:55-56` 写明 worker 返回 0 即继承客户端的值。所以这两个任务一次运行最多 1 分钟，到点 ctx 被取消。
  - 一次运行要走完实例里的**全部**项目：自动归档是所有设了 `archive_in` 的项目（`ArchiveProjects`），版本保留是所有未删除的项目、含已归档的（`UndeletedProjectIDs`，`trim_versions.go:47-52` 每次按 id 排序）。每个项目一个事务：锁项目行、读状态或开着的迭代与模块、一条 `UPDATE` 或一条带窗口函数的 `DELETE`（`queries/trim_versions.sql:4-17` 每次都扫这个项目全部活的版本行，不管有没有要删的）。
  - `shared.EachProject` 在每个项目之前查 `ctx.Err()`，超时后带着错误返回，River 按退避重试（默认 25 次）；重试没有续跑点，仍从第一个项目开始。同仓库里的两个对照：`issue.delete_rows` 覆盖了 `Timeout()` 并用预算加 `JobSnooze`（`adapter/river/delete_rows.go:58-65`），`cleanup.purge_deleted` 把游标记在任务的输出里并设了唯一性（`bootstrap/purge_worker.go:23-68`）。这两个任务两样都没有。
- **触发条件与后果**：实例的项目多到一轮超过 60 秒时（版本保留的每项目成本是常驻的：有 2 万个工作项、每个几条版本的项目，窗口查询估计在百毫秒量级，几百个这样的项目即到线；自动归档在首次给多个大项目开策略时，M7 P1b 实测一个项目 2 万个工作项的一轮是 3.2 秒）：
  1. 每次运行都在大致同一个项目处被取消，按 id 排在后面的项目**每一轮都轮不到**：它们的描述版本无限增长，或到期的工作项不被归档，直到规模降下来。
  2. 任务每次都以失败收场、进入退避重试，第二天又有一个新的周期任务进来，重试链叠在 `periodic` 队列的两个 worker 上，与清理、冻结抢位置。
  3. 没有任何一处把“这一轮没走完”当作一件要报的事，只有 River 的错误记录。
  - 自动归档因为已归档的项目在重试里变快，通常几次重试能收敛；版本保留不收敛。在 v0 的目标规模（设计只给了“每个项目约 2 万个工作项”，没有给项目数）之内多半遇不到，所以定为一般。这条没有实测，把握中。
- **建议**：
  - 小（一小时内）：给两个 worker 各加 `Timeout()`，取任务间隔或一个明确的上限（或 -1），并照 `purgeJob` 给周期任务加 `UniqueOpts`，不让上一轮的重试与下一轮重叠。
  - 中（一天内）：照 `delete_rows` 的做法给 `EachProject` 加预算与续跑点（把走到的项目 id 用 `river.RecordOutput` 记下，`JobSnooze(0)` 续跑），三个逐项目的周期任务（另一个是 planning 的冻结）一起得到。
- **裁定核对**：查过 `v0-design.md` §5.5 与 :534、`M4-design.md` 3.8/3.14/3.20、`M4/specs/P6-issue-events.md`、`P9-purge.md` 与其 review、`M7/specs/P1b-notification-core.md` R12、`M8/specs/P5-correctness.md` §2.5。R12 裁定了“每个项目一个事务”与 2 万个工作项 5 秒以内；P5 §2.5 定了越过失败的项目与错误的上限。**没有**关于这两个任务的运行期限、续跑或重叠的裁定，也不在 P7c review §7 的遗留里。

### S09-02 附属表的删除与清理按表各写一份，加一张表要改十余处

- **位置**：
  - `server/internal/modules/issue/app/delete_issue.go:27-45`（`IssueRowsDeleter`，15 个方法）、`:52-57`（`issueRowSteps`）
  - `server/internal/modules/issue/app/delete_project_rows.go:34-51`（`ProjectRowsDeleter`，16 个方法）、`:57-74`（`rowSteps` 的名字到方法的表）
  - `server/internal/modules/issue/app/delete_rows.go:119-121`（`DeletionRowSteps`）
  - `server/internal/modules/issue/adapter/postgres/delete_issue.go:44-114`、`delete_rows.go:31-136`、`purge.go:18-200`（13 个函数除表名外逐字相同）
  - `server/internal/modules/issue/adapter/postgres/queries/delete_issue.sql`、`delete_rows.sql`、`deletion_remaining.sql:3-36`、`purge.sql`
  - `server/internal/modules/issue/module.go:82-99`（清理的 16 步）
- **现状与证据**：“工作项下面的一张表”这一个概念，在生产代码里被展开成四组按表的语句和三组按表的 Go 包装，再由 app 层的两个胖端口一个方法对一张表地接出来。表的次序有两份各自维护：`issueRowSteps`（单个工作项的删除）是手写的方法列表，`DeletionRowSteps` + `rowSteps`（项目的任务）是名字列表加一张 map，两者必须与设计 3.5 的全局次序一致，却没有共同的来源。`deletion_remaining.sql` 已经是“按步骤名分派”的写法（`CASE step WHEN …`），说明按名字寻址在这里行得通。`purge.go` 的 13 个函数各 10 行，只差表名与生成的参数类型，而这些参数类型字段相同、可以互转（`delete_rows.go:17-19` 的 `batch()` 就是这么做的）。扫描的 `interfacebloat`（15、16）指的就是这两个端口。
- **代价**：下一次给工作项加一张附属表（比如投票、工时）时，生产代码要手改 11 处：4 个 SQL 文件各加一条、3 个适配器文件各加一个包装、`IssueRowsDeleter` 与 `issueRowSteps`、`ProjectRowsDeleter` 与 `rowSteps`、`DeletionRowSteps`、`module.go` 的清理步骤；测试一侧另有 5 份按表的清单（`app/fakes_deletion_test.go`、`app/cascade_test.go` 的 `fakeRows`、`postgres/purge_test.go:22-41`、`postgres/delete_rows_test.go` 的 `batchStatements`、`postgres/delete_issue_test.go:112-129`）。漏改会被 bootstrap 的目录守卫（从 `pg_constraint` 取表的 `issue_deletion_test.go`、`project_deletion_test.go`、`purge_catalog_test.go`）报红，所以不会带病上线，代价是纯粹的重复劳动和两份次序走偏的可能。
- **建议**（中，一天内；SQL 仍由 sqlc 生成，不引入动态 SQL）：
  1. 端口收成按步骤寻址的两个方法：`DeleteIssueStepRows(ctx, step RowStep, d IssueDeletion) error`、`DeleteProjectStepRows(ctx, step RowStep, b RowBatch) ([]uuid.UUID, error)`，适配器里一张 `map[RowStep]…` 分派到生成的查询；`issueRowSteps` 由 `DeletionRowSteps()` 去掉 `draft_issues` 得出，次序只剩一份。
  2. `purge.go` 的 13 个函数改成一个泛型帮手加每表一行的绑定（参数、返回类型互转）。
  3. 做完之后加一张表是：4 条 SQL、适配器三张 map 各一行、`DeletionRowSteps` 一项、`module.go` 一行。
- **裁定核对**：`M4-design.md` 3.5、3.6 定了“逐张表、全局次序、每批一个短事务、一条语句”，`M4/plans/P2-issue-access.md:2765-2781` 给出了这两个端口最初的形状（那时只有 4、5 张表）；没有裁定说端口必须一表一方法。`platform/purge` 的抽取（M8/P2a，M6-M8-02）只收了分页器，没有收每个模块的按表包装。P7c review §7 的遗留里没有这一条。

### S09-03 “归档后只读”的检查散在每个用例里，默认放行

- **位置**（本片 12 处，另有 4 处在 S08）：
  - 两条都查：`app/comments.go:43-48`、`app/comment_writes.go:51-56`、`:148-153`、`app/comment_reactions.go:45-50`、`:97-102`、`app/reactions.go:33-38`、`:80-85`、`app/delete_issue_link.go:37-42`、`app/sub_issues.go:114-119`、`app/delete_relation.go:71-74`（两端）
  - 只查项目：`app/archive_issue.go:83-84`、`app/delete_core.go:45-47`
  - 变体：`app/asset_access.go:114-119`
  - S08 的同一段：`app/create_issue_link.go:34`、`app/update_issue_link.go:41`、`app/create_relations.go:83`、`app/update_core.go:85`
- **现状与证据**：设计 3.8 的规则是“已归档的工作项只读：除恢复和删除之外，它和它下面的一切写都是 409；已归档的项目一切写 409”。实现上 `Locks.run` 只管预检、闸门、项目锁与判定，这条规则由每个用例在闭包开头自己写 `if h.project.Archived {…}; if h.issue.ArchivedAt != nil {…}`，一共 16 处、三种变体。用例不写就是放行。每个用例各有自己的拒绝测试，但我没有找到一个按目录列出全部写、逐个断言归档时 409 的守卫（锁序有这样的目录测试，归档没有；bootstrap 不在本片，这一句把握中）。
- **代价**：下一次加一个工作项下面的写用例（或把一个读改成写）时，容易漏掉其中一条，错成在归档的项目或工作项上可写；评审时也要靠人去数。反过来要改规则（比如加一种“冻结”）时，要动 16 处与它们各自的测试。
- **建议**（中）：把它做成 `write` 的一个字段、由 `Locks.lockAndDecide` 在 `w.check` 之后统一拒绝，零值即两条都查（默认关闭）；恢复、删除、归档三个用例显式声明只查项目，订阅走 `share`、本来就不经过它。`eitherUnder` 对两端同样处理。错误的先后（先 `project.archived` 再 `issue.archived`，在判定与 `check` 之后、用例自己的拒绝之前）与现在一致，各用例里的 16 段删掉。做不到这一步时，退一步是给 `held` 加一个 `refuseArchived()`，并在 bootstrap 加一个按操作目录的归档守卫。
- **裁定核对**：`M4-design.md` 3.5 的取锁表逐行写了“项目已归档 409 → 工作项已归档 409”，3.8 写了规则本身，`triage_guard.go:10-24` 说明 `write.check` 是“按用例选择”的；没有裁定说归档检查必须留在用例里。

### S09-04 app 层的用例测试以整条调用日志作断言

- **位置**（举例，不是全部）：
  - `server/internal/modules/issue/app/fakes_test.go:22-45`（`callLog`：每个假实现把每次调用连同参数、是否在事务里记成一行）
  - `app/archive_issue_test.go:146-194`（期望值是 `calls int`：6、7、9、10、12，即黄金日志的前缀长度）
  - `app/delete_relation_test.go:48-64`、`:255-259`（`unrelating(farID, 1, 1)[:9]`、`[:10]`、`[:11]`、`[:12]`）
  - `app/sub_issues_test.go:78-81`、`:167-171`、`app/auto_archive_test.go:131`、`app/comments_test.go:77`
  - 条件化的期望：`app/comment_writes_test.go:91-97`（循环里按用例名字改期望）
  - 复合断言：`adapter/http/comment_reactions_test.go:51`、`app/comments_test.go:48-52`
  - 身份的复用：`app/auto_archive_test.go:40`（状态 id 用 `bob`、`alice`、`dave`，被归档的工作项也是这几个，候选项目里有工作区 `acme`）
- **现状与证据**：`issue/app` 的 100 个测试文件里有 37 个直接对 `w.log.calls` 做整串比较（连同经 `wantRefusal`、`wantStoppedAt` 这些帮手比较的是 44 个）。成功路径断言“端口调用的完整序列”，拒绝路径断言“序列在第 N 个处停下”，N 写成数字或对帮手返回的切片取前缀。锁序与“拒绝时不取锁、不读时钟”确实是设计的一部分，值得钉；但同一条序列里也钉进了与规则无关的东西：读 `GetIssues` 与读 `Ancestry` 谁先、`GetComment` 一共读 3 次（`comment_writes_test.go:233`）、回读之后再数子项。
- **代价**：下一次在 `Locks` 里加一次读（比如 S09-03 的归档检查挪进去、或给判定多带一个事实），几十张表里的数字与前缀要逐个重算，没有一处行为变了；失败时输出的是两条几十项的字符串切片，要人肉对位。复合断言（一个 `if` 里七八个 `||`）失败时不知道是哪一个条件。这些不影响正确性，影响的是以后每一次重构的成本。
- **建议**（中，可以随着动到的文件逐步做，不必一次改完）：
  1. 把“必须钉的次序”缩成具名的断言：`wantNoLockTaken(t, w)`、`wantOrder(t, w, "MarkChanged", "InsertComment")`、`wantStoppedBefore(t, w, "Now")`，`comment_writes_test.go:61-70` 的 `noCommentResources` 与 `:221-232` 已经是这个方向；整串比较只留在 `lock*_test.go` 这类专测锁序的地方。
  2. 拒绝表的期望改成“最后一个调用的名字”，不用数字；`app/asset_intake_access_test.go` 的判定表（断言答案与判了哪些动作）是本片里读起来最清楚的一份，可以当样板。
  3. 复合断言拆开，或失败信息里把每一项的实际值打出来；夹具里的 id 各取各的名字。
- **裁定核对**：`v0-design.md` 第 7 节（测试的三层断言）、`M4-design.md` 9.3（交错测试）与 13 节没有规定 app 层必须整串比较调用；`M4/plans/P2-issue-access.md` 的任务书里给了这种写法的样例，是沿用下来的习惯，不是裁定。

### S09-05 测试卫生的几处

- **位置与现状**：
  1. `server/internal/modules/issue/app/delete_rows_on_deletion_test.go:27`、`:57-61`：`old` 是一个新生成的 id，没有放进任何事件，“older project included” 这一段断言永远不会失败。订阅者只把事件里的项目照搬出来，本来也没有“更早的项目”可言；这层保证在工作区的删除那一侧。
  2. `server/internal/modules/issue/app/cascade_test.go`（163 行）：没有一个 `Test` 函数，装的是 `delete_rows_test.go` 用的 `fakeRows`、`ids`、`twoProjects`、`batches`；名字是过渡期 `IssueCascade.DeleteProjectIssues` 留下的，现在的 `cascade.go` 与它无关，`app.Cascade` 自己没有测试。
  3. `app/collaboration_events_test.go:218-220`、`:285-287`：十几种拒绝只断言 `err == nil` 为假与没有发布事件，不看是哪一种错；夹具配错了也会过。
  4. `app/comments_test.go:52`、`:109`、`app/comment_writes_test.go:212`、`:219` 等：`t.Fatal("stamps")`、`t.Fatal("limit+1 page")` 这类失败信息不带实际值。
- **代价**：第 1 条是空转；第 2 条让人以为 `cascade.go` 有测试、找夹具时找不到；第 3、4 条降低测试挡住回归与定位问题的能力。
- **建议**（小）：删掉第 1 条的那一段与 `old`；`cascade_test.go` 改名 `fakes_project_rows_test.go`；第 3 条按用例给出期望的错误（同文件 `TestCommentEvents` 的写法）；第 4 条带上实际值。
- **裁定核对**：无相关裁定。

### S09-06 清理项

- **位置与现状**：
  1. 拷贝错的注释：`adapter/postgres/queries/delete_issue.sql:96`（评论的表情写成“reactions”）、`:109`、`:116`（提及、描述版本都写成“subscribers”）；`queries/delete_rows.sql:107`、`:127`、`:138` 同样。
  2. 错误文案不一致：`adapter/postgres/delete_issue.go:108`、`:113` 与 `delete_rows.go:112`、`:118` 用 `"Mention"`、`"DescriptionVersion"`，其余都是 `"the assignees"` 这样的短语。
  3. 适配器返回裸错误、没有上下文：`adapter/postgres/mentions.go:13`、`:18`、`:23`、`description_versions.go:20-22`、`:47-49`、`:61-64`、`:74`、`:79`、`description_activity.go:21-23`、`:31`、`relation_deletions.go:13-16`、`:25-28`、`:37-38`；同目录别的文件都包了 `fmt.Errorf("…: %w")`。
  4. scope 的字面量 `"project"`、`"workspace_drafts"` 散在 `app/delete_rows.go:53`、`:66`、`:91` 与 `app/delete_rows_on_deletion.go:25`、`:30`；`navigation` 同一处用的是常量。`app/attachments.go:51-60` 的 `kind string` 同理（非法值到运行时才报 500）。
  5. `app/cascade.go:21-37`：`Cascade` 只把两个方法原样转给 `StateLabelUses`，没有逻辑，只改了一个方法名（`DetachLabels` → `DetachLabel`）。
  6. `adapter/postgres/attachment_events.go:12-27`：`RecordAttachmentChange` 在适配器里做了三件事并带一条业务规则（附件变化必须与工作项的工作区、项目相符，然后写动态、再改 `updated_at`），app 层的订阅者（`app/attachment_events.go:18-28`）只解包；规则要改时得进适配器，app 的假实现测不到。
  7. `queries/delete_rows.sql:108-114` 与 `deletion_remaining.sql:30-31`：评论的表情按 `comment_id IN (SELECT … FROM issue_comments WHERE project_id = …)` 找，表上本来有 `project_id` 与它的索引，别的表都直接用。
  8. 订阅者的名字 `delete_rows_on_deletion`（`app/delete_rows_on_deletion.go:19`）没有模块前缀，另三个模块的同类都带（`planning_…`、`navigation_…`、`notification_…`）。
- **代价**：都不影响行为；第 1–3 条在排查删除与清理的问题时会误导或少信息，第 6 条是职责放错了层。
- **建议**（小，可以与 S09-02 一起做）：照上面逐条改；第 5 条让 `Provide` 直接交出实现端口的 store（或把端口的方法名对齐）；第 6 条把三步挪回 app 的订阅者，端口留 `GetIssue`、`InsertActivities`、`MarkChanged`。
- **裁定核对**：无相关裁定。`deletedProjects` 的四份拷贝不在此列，见第 4 节。

## 4. 架构与 SOLID

**职责与边界。** 这一片的分层是清楚的：`domain` 只有值与纯规则，`app` 的用例经小端口读写，`adapter` 各管一种技术。`Locks` 是全片最好的一个抽象：预检、闸门、项目锁、锁下再判定、`check` 钩子、跨项目与“二选一”的两种变体都收在一处，用例只写锁下的业务。`IssueRemoval.deleteLocked` 把“删除一个工作项的子树”做成不带授权、不带事务的核心，`DeleteIssue` 与 `DeleteIntakeIssue` 共用，是对的切法。`RelationDeletions` 把“跨项目的关联行归先删除的那一端”这条不好懂的规则单独成类型，并且单个工作项的删除与项目的任务共用同一段，测试也按这条规则的真值表写。物理清理共用 `platform/purge` 的分页器，带外键保护的三张表共用 `PurgeProtected`。

**值得保留的做法。** 用例消费方定义的小端口（`CommentCreator`、`CommentUpdater`、`CommentDeleter` 各取所需）；写用例的拒绝都在取锁之前先答一次、锁下再答一次；子资源（评论、链接、关联、描述版本）的 404 与“不存在”逐字相同，不泄露存在性；分批任务的“候选数”与“写入数”分开（`BatchProgress`），跳过整批也不会提前结束；软删除一律 `AND deleted_at IS NULL`，重做不改先前的审计。

**不足。** 三条已在第 3 节：按表展开的样板与两个胖端口（S09-02，接口隔离与开闭）、归档只读规则的散落（S09-03，同一规则散在几处）、落在适配器里的一小段编排（S09-06 第 6 条）。另有两点不单独成条：

- **`delete_rows_on_deletion.go` 该不该抽成一处（规划里点名的问题）。** 该抽，而且拷贝比登记的多一份：`deletedProjects` 在 `issue`、`planning`、`navigation`、`notification` 四个模块逐字相同（圈复杂度 22），`asset/app/deletion_events.go` 另有一种对同一载荷的解码。它解的是 `project.deleted`、`workspace.deleted` 两个事件的形状，属于事件的发布方与 `shared` 的约定，不属于任何一个订阅模块；放进 `shared`（比如 `shared.DeletedProjects(e) ([]uuid.UUID, error)`）之后各模块的订阅者只剩“为每个项目投一个任务”的三五行。**这一条已经登记**为 M7-M8-09.1 的后一半，M8/P2a 明确留到 v0 之后（`M8-design.md` §11.3 `:437`、附录 A `:750`，`M8/handoffs/M7-closeout.md:196-197`），照准则不重复报；我同意它的级别（清理），只补一句：移入 v1 的交接时把 asset 的那一份也写进验收条件。
- **子树删除逐个发布事件。** `app/delete_core.go:60-66` 对子树里的每个工作项各 `Publish` 一次，自动归档同样的场合已经改用 `PublishAll`（M7 P1b R12）。子树是人手搭的，通常很小，不成问题；以后若有批量造子项的入口，这里照自动归档改成一次 `PublishAll` 即可。

**依赖方向。** `app` 没有引用任何适配器；`adapter/postgres` 引用 `app` 的端口类型与 `platform/purge`，方向正确。测试里 `app_test` 引用了 `adapter/content` 的真清洗器（`comments_test.go`、`comment_writes_test.go`），是测试的取舍，不是生产依赖。

## 5. 测试

**有价值的。**

- `adapter/postgres` 的测试是全片最好的：每条语句都在真库上测边界（`auto_archive_test.go` 的“恰在阈值上”“每个排除条件各有一行只差这一条”），并且写明了它挡的是哪种错误写法；`delete_rows_test.go`、`purge_test.go`、`delete_issue_test.go` 用一张按表的清单驱动同一组断言；`relation_deletions_test.go` 的同时刻竞争、`subscriptions_test.go` 的 `FOR SHARE` 与写互等，都是确定性的交错测试，用 `pg_locks` 等锁而不是睡眠。
- `app/delete_rows_test.go`、`app/auto_archive_test.go`、`app/relation_deletions_test.go` 用带提交与回滚语义的假世界测“续跑、幂等、越过失败的项目、预算边界”，断言的是提交后的状态，重构不容易误伤。
- `app/asset_intake_access_test.go` 是一张判定表，行名就是规则，读起来最清楚。
- `content/sanitize_test.go` 与前端共用 `api/testdata/issue-richtext.json`，并断言“清洗的结果再清洗一次不变”。

**脆、重复或看不懂的。** 见 S09-04（整条调用日志作断言、数字与切片前缀作期望、按名字改期望、复合断言、身份复用）与 S09-05（空转的断言、没有测试的测试文件、只断言“有错”）。另外测试函数里分支很多（扫描的 gocognit 在测试里 61 条）：`collaboration_events_test.go` 的 `TestReactionEvents` 三层循环里再按 `comment`、`remove`、`fail` 分支，等于把四个测试压在一个函数里。扫描的 `bodyclose`（74 条）出在 HTTP 测试的帮手上，响应体由帮手读完，不是泄漏，可以在帮手里统一关掉以消掉噪声。

**关键路径上缺的。**

- 没有一处测“周期任务一轮超过期限会怎样”（S09-01）；`adapter/river/auto_archive_test.go`、`trim_versions_test.go` 只测了上下文与错误的透传。
- 清洗器的不安全输入只有 4 格（`sanitize_test.go:65-78`）加共用的夹具；我用探针跑的 31 组（协议大小写与实体、`image-component` 与 `data-emoji-url` 的地址、`background`、`style`、`svg`/`math`、`iframe`/`form`）都过了，值得把其中十来组收进 `TestCleanUnsafeHTML`，以后改放行表时有东西挡。
- `app.Cascade` 没有测试（它只转发，见 S09-06 第 5 条；删掉这层就不需要了）。

## 6. 核过、没有问题的

1. **HTML 清洗的绕过。** 探针 31 组：`javascript:`（前导空白、`&#9;` 实体、大小写混写）、`data:`、`ftp:` 的链接被去掉；`image-component` 的 `src` 与 `div` 的 `data-emoji-url` 经 `safeURL`，危险协议的属性被删；`on*` 事件、`style` 里的 `position`、`url()`、`expression()`、`script`、`style`、`svg`、`math`、`iframe`、`object`、`form`、注释全部去掉；`td` 的 `background` 只许颜色词。允许通过的有三样，都不构成问题：外链图片（`img`、`image-component` 的 `http(s)` 与 `//` 地址）在页面上被 CSP 的 `img-src 'self' data: blob:` 加存储源挡住（`platform/webui/csp.go:44`）；任意的 `class`、`id`（前端没有一处 `dangerouslySetInnerHTML`，都经 TipTap 的 schema 重建）；链接的 `rel`、`target` 原样保留（Plane 的 nh3 会强制 `noopener noreferrer`，这里为了“清洗两次不变”没有强制；页面的点击处理用 `window.open(href, target, "noopener,noreferrer")`，`custom-link/helpers/clickHandler.ts`），只对直接渲染接口返回的 HTML 的第三方有意义，可以作为加固项，不是缺陷。
2. **空评论的判定。** 没有 `src` 的 `image-component`、不是成员的 `mention-component` 也算“有内容”。设计 3.12（`M4-design.md:474`）写的就是“没有文字、没有 `mention-component` 和 `image-component` 时 422（页面的规则）”，按节点判，与实现一致。
3. **父子不成环。** `AddSubIssues` 与改父项都在项目锁下读祖先链（`parents.sql`，`UNION` 保证已有的环也会结束）再判 `domain.Loops`；子项必须同项目、未归档、不在收集箱、调用者看得见（`inReach`）；库里另有 `issues_not_own_parent_check`。跨项目的父子进不来，所以两个项目各持一把锁造环的时序不存在。
4. **关联的对称。** 一对工作项一行，`issue_relations_pair_key`（`LEAST`/`GREATEST` 的部分唯一索引）兜底；删除关联锁两端的项目、两端都改 `updated_at`、各写一条动态；一端已删除时答 `relation_not_found`。
5. **跨项目关联行的归属。** 单个工作项的删除遇到对端项目已删除时跳过（留给那个项目的任务），两个项目的任务按删除时刻分先后、同刻的抢同一把行锁；逐种时序推过（对端先删、后删、同刻、对端的任务已走完或还没到），没有漏删、没有被第二次盖掉审计的行；任务次数用尽时剩下的活行由 60 天后的物理级联收走（迁移 00015 的注释写明）。
6. **物理清理与外键。** `parent_id`、子表到 `issues`、`comment_reactions` 到 `issue_comments` 都是 `ON DELETE CASCADE`；因为子树在一个事务里同一时刻软删、项目的行由任务写同一时刻，清理不会级联掉活的行。`file_assets` 到工作项、评论是 `NO ACTION`，对应的三张表走 `PurgeProtected`，被挡住的记 `Blocked` 并前进。
7. **分批扫描的结束条件。** `… ORDER BY id LIMIT n FOR NO KEY UPDATE` 的计划里 `LockRows` 在 `Limit` 之下，等锁期间被别人删掉的行会被跳过并取下一行，空批才是真的没有了（`TestABatchPassesOverARowDeletedWhileItWaits`）；关联一步按候选数前进，整批被跳过也不结束这张表。
8. **预算边界与续跑。** 到预算时用 `Remaining` 从当前表的游标起探到最后一张表；被跳过的关联行会让它答“还有”，下一轮从头扫、正常走到末尾即完成，不会无限 snooze。`delete_rows.go:104` 的 `err == budgetReached`（errorlint）是函数内的哨兵、没有被包装过，没问题。
9. **订阅不取项目锁。** `share` 持工作项行的 `FOR SHARE`，与每个改这行的写互等；删除（单个与任务）在删工作项这一步等它，之后的订阅读到的是已删除，所以不会有“已删除的工作项下面新写进一条活的关注行”。
10. **自动归档的批量与幂等。** 一个项目一条 `UPDATE`、不分批，是 M4 3.8 与 M7 P1b R12 的裁定（负责人 2026-11-18，2 万个 5 秒以内）；重试时已归档的不再命中，天然幂等；收集箱里没有接受的工作项停在 triage 状态组，状态条件已经把它排除（`M7-design.md:112`）；与改状态的交错由项目锁排队（交错 18）。
11. **描述动态与版本的合并。** 同一个人连续改描述时把上一条动态的 `created_at` 往后挪、10 分钟内的版本合成一行，是照 Plane 的行为，设计 3.13、3.14 写明；增量读取靠“时刻不减”不漏行。
12. **工作项的表情改 `updated_at`、评论的表情不改。** 设计 3.7（`M4-design.md:413`）的裁定，与 Plane 相同。
13. **附件变化的订阅者遇到已删除的工作项会报错回滚。** 事件只在用户的绑定与删除两条路上发布（`asset/app/attachment_publication.go:37`、`delete.go:48`），发布方持着宿主项目的锁，工作项此时一定在。
14. **gosec G115（`int` 转 `int32`）。** 页大小经 `shared.PageSize` 限在 100 以内加一，分批的 `Limit` 来自配置，清理的 `Limit` 在 `purge.go` 与 `PurgeProtected` 里先查过上界。
15. **`deletedProjects` 的拷贝。** 已登记为 v0 之后的遗留（M7-M8-09.1），见第 4 节。

## 7. 复核

复核者没有看过审查过程，只拿到发现的清单与本记录。本片没有阻塞与重要级别的发现；四条一般全部核了（S09-01 是缺陷类，跑了探针；其余三条照它说的场景数了一遍），两条轻微照准则不核。

- **跑过的**：一个只读探针，`go test -short -p 2 -overlay .superpowers/sdd/final-reviews-1224/tmp/S09/verify/overlay.json -run TestS09Verify -v ./internal/modules/issue/adapter/river/`（文件在 `.superpowers/sdd/final-reviews-1224/tmp/S09/verify/`，没有落进源码树）。两格都过：两个 worker 的 `Timeout()` 都是 0、`river.JobTimeoutDefault` 是 `1m0s`；真的 `app.TrimVersions` 经真的 `TrimVersionsWorker`，期限按比例缩成 100 毫秒、每个项目 10 毫秒、40 个项目、连续 6 次尝试——第一个项目被走了 6 次，最远走到第 9 个，后 31 个一次也没走到。
- **没有跑的**：要 Docker 的测试；S09-01 的规模阈值（多少个项目会超过 60 秒）与审查者一样没有实测。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S09-01 | 成立 | 一般 | 跑（探针）、读 | 机制属实：`adapter/river/auto_archive.go:30-33`、`trim_versions.go:28-31` 只嵌 `river.WorkerDefaults`，`platform/jobs/jobs.go:78-86` 没有 `JobTimeout`；River v0.47.0 的 `client.go:53`、`:524` 与 `internal/jobexecutor/job_executor.go:240`（`cmp.Or(WorkUnit.Timeout(), ClientJobTimeout)`）给出 1 分钟。全仓覆盖 `Timeout()` 的有 10 个 worker，没有这两个。`shared/each_project.go:23-26` 每轮从 `ids[0]` 起、`ctx` 结束即带错返回，探针照此重现了“后面的项目每一轮都轮不到”。没有找到上游的挡。**审查者的裁定核对漏了一处登记**：`docs/v0/M8-open-release/handoffs/M6-closeout.md:419`（M6-M8-20 的末段）已经记下同形的冻结任务“没有自己的 `Timeout`、取 River 默认 1 分钟、下一次接着做，由 M8 的规模评估决定是否设”，`M8-design.md:729` 把 M6-20 归到 v0 之后；`M4-design.md:712` 也写明“River 默认的 1 分钟期限只有这个 worker 覆盖”。所以 1 分钟的期限本身是已知并留到 v0 之后的事。本条仍不算重复报，因为：这两个任务不在那条登记里；登记里“下一次接着做”对冻结成立（冻结过的迭代退出候选），对截断描述版本不成立——候选是全部未删除的项目（`app/trim_versions.go:47-52`），每个项目每次都重扫全部活的版本行（`queries/trim_versions.sql:4-17`），做过的不会变快也不退出候选（这一点是读 SQL 得的，探针里按常数成本建模，不是实测）。级别维持一般：要到几万个小项目或几百个版本很多的大项目才到线，后果是整理类任务失效（版本行不截、到期的不归档），不丢数据。后果里“重试链叠在两个 worker 上”偏重：退避是 `attempt^4` 秒，几次之后间隔就到小时，占位有限，不影响级别。修的时候与 M6-M8-20 合成一件，三个任务一起改 |
| S09-02 | 成立 | 一般 | 读（逐处数） | `app/delete_issue.go:27-45` 15 个方法、`app/delete_project_rows.go:34-51` 16 个方法；`adapter/postgres/purge.go` 16 个 `Purge*`，13 个只差表名（另 3 个走 `PurgeProtected`）；两份次序 `app/delete_issue.go:52-57` 与 `app/delete_rows.go:119-121` 各自手写，今天一致（后者多一个 `draft_issues`）。“11 处”按文件数属实：4 个 SQL、3 个适配器、`delete_issue.go`、`delete_project_rows.go`、`delete_rows.go`、`module.go:82-99`，编辑点是 13 个（两个 app 文件各两处）。**代价别高估**：照建议改完，加一张表仍要 9 处（4 条 SQL、三张 map、`DeletionRowSteps`、`module.go`），省下的是 4 个编辑点、两个胖端口与一份次序，不是从 11 降到 1。守卫属实，漏改不会带病上线：`bootstrap/issue_deletion_test.go:17-27` 从 `pg_constraint` 取表；`adapter/postgres/deletion_remaining_test.go:15-45` 逐步骤断言，连 `queries/deletion_remaining.sql:36` 的 `ELSE false`（新步骤漏写 `CASE` 分支会答“没有剩余”）也会报红。一般合适 |
| S09-03 | 成立 | 一般 | 读（grep 全部检查点，查了 bootstrap 的守卫） | `Locks.run` 闭包里用 `h.project.Archived` 的恰是 16 处（本片 12、S08 4），另有 `app/asset_access.go:114-119` 的变体。审查者没有算进去的还有 S08 里 5 处不经 `h` 的“项目已归档”检查（`app/create_core.go:143`、`cycle_membership.go:31`、`membership.go:84`、`publish_draft.go:32`、`submit_intake.go:96`，后者经 `refuseIntakeOff` 被受理、改收集箱两个用例共用），改规则时要看的是 22 处。**今天没有漏查的**：`Locks.run`、`share` 的 26 个调用点逐个对过，不查的只有有裁定的——订阅两个（M7 P1a R3，`app/subscription.go:24-25`、`:46-47`）、草稿的保存（`M4-design.md:180`，草稿可以指着已归档的项目，发布时才查）、归档、恢复、删除只查项目（设计 3.8）。**“没有守卫”成立，把握可以从中提到高**：bootstrap 的权限矩阵有已归档项目的三列（`bootstrap/permission_matrix_columns_test.go:32-49`），多数写手写了 `archived` 变体的行（`cellProjectArchived`、`cellIssueArchived` 出现在 58 行），但 `matrixViolations`（`bootstrap/permission_matrix_coverage_test.go:50-142`）只要求每个操作有一行，不要求每个写有归档的变体；同类的强制目前只有 planning 的 `TestEachPlanningWriteHasAGuestsSeeAllMatrixRow`（`bootstrap/permission_matrix_guests_see_all_test.go:106-131`），照它写一个“每个 issue 的写有归档变体的行”就是建议里退一步的那个守卫，工作量小 |
| S09-04 | 成立 | 一般 | 读（计数） | `issue/app` 有 100 个 `_test.go`；37 个文件里有 `slices.Equal(…log.calls…)`，共 88 处；约 20 个文件、30 余处用前缀切片或数字作期望（grep 前缀切片得 22 个文件 34 处，其中 `description_versions_test.go:51`、`trim_versions_test.go:83` 两处切的不是调用序列）。`app/archive_issue_test.go:153-168` 的 6、7、9、10、12 与 `:183-184` 的 `[:tt.calls]`、`app/delete_relation_test.go:255-258` 的 `[:9]` 到 `[:12]` 属实。代价核对：锁下的公共前缀集中在帮手 `locked`、`lockedAs`（`app/update_issue_test.go:61`、`:69`），在 `Locks` 里加一次读时成功路径改帮手一处就跟上；但数字与前缀长度是拼接后序列的绝对下标，仍要逐个重算——“成片变红”成立，要重算的是这 20 个上下的文件、30 余处，不是全部 37 个文件 |
| S09-05 | 未核 | 轻微 | — | 轻微级别照准则不核 |
| S09-06 | 未核 | 轻微 | — | 轻微级别照准则不核 |

### 补充发现

没有撞见审查者漏掉的重要或阻塞级别的缺陷。核的过程中顺带看过、没有问题的三处，记在这里免得重复查：

1. `queries/deletion_remaining.sql:36` 的 `ELSE false`：新步骤漏写分支会让预算边界上的探测答“没有剩余”，任务提前结束；`adapter/postgres/deletion_remaining_test.go:15-45` 对 `DeletionRowSteps` 的每一步都断言“有行时答有”，漏写即红。
2. 归档只读的检查今天没有漏的（见 S09-03 一行的 26 个调用点）。
3. `issue.delete_rows` 的 `Timeout()` 是预算加 5 秒（`adapter/river/delete_rows.go:63-65`），预算在每批之前看（`app/delete_rows.go:61-77`），不会被期限打断在半批上；S09-01 的问题不波及它。
