# S15 事务、锁、任务与事件（横切）

## 1. 范围与读法

这一片没有自己的文件清单，按主题跟着调用读后端。下面照实写读到了哪里。

- **先读的记录**：S01–S13 的第 2 节、第 3 节的表、第 6 节与第 7 节的结论表；S02 全文的复核、S06-01 的原文与复核全文读了。`hints1.md` 119 行全读。
- **全读的源码**（约 4300 行）：
  - 平台：`server/internal/platform/postgres/tx.go`（228）、`pool.go`（56）；`platform/jobs/jobs.go`（180）、`inserter.go`（39）、`registration.go`（158）；`platform/gate/gate.go`（165）；`shared/each_project.go`（72）。
  - 组装根：`bootstrap/gate.go`、`events.go`、`app_modules.go`、`app_ports.go`、`app_serve.go`、`job_inserter.go`、`purge.go`、`purge_worker.go` 全文；`app.go:120-314`、`expire_logs.go:125-177`。
  - 取锁的一侧：`issue/app/lock.go`、`auto_archive.go`、`delete_rows.go`、`delete_rows_on_deletion.go`、`crawl_link.go`；`identity/app/credential_lock.go`、`get_me.go`、`identity/provide.go`；`workspace/app/get_workspace.go`、`list_workspaces.go`、`list_members.go`、`lock.go`；`project/app/image_read_locks.go`、`list_projects.go`；`asset/app/access.go`、`cleanup_rows.go`、`purge.go`；`webhook/app/enqueue_deliveries.go`；`navigation/app/recent_locks.go`；`notification/app/delete_rows.go`。
  - 任务的一侧：17 种任务的 worker（`*/adapter/river/` 里 issue 6 个文件、notification 的 `fanout.go` 与 `delete_rows.go`、asset 的 `workers.go`、`jobs.go`、`output.go`、webhook 的 `drain_worker.go`、`relink.go`、identity 的 `cleanup.go`、planning 的 `freeze_cycles.go`）。
- **读了相关段落的**：`issue/app/cycle_transfer.go:30-112`、`membership_events.go:30-75`、`delete_core.go:40-70`、`lock_draft.go:110-175`、`lock_draft_publish.go:30-60`、`lock_either.go:36-60`；`identity/app/login.go:40-140`、`change_password.go:60-140`；`workspace/app/delete_workspace.go:30-110`；`project/app/lock.go:150-215`、`update_project.go:40-75`；`planning/app/lock.go:60-170`、`freeze_cycles.go:60-130`；`issue/app/trim_versions.go:20-70`；`navigation/app/favorite_locks.go:160-215`；`notification/app/fanout.go:40-150`；`webhook/app/locks.go:60-199`；`asset/app/image_reads.go:1-90`；四个模块的 `delete_rows_on_deletion.go` 与 asset、notification 的 `deletion_events.go` 的订阅段。
- **SQL**：用脚本把 57 个查询文件里全部显式取锁的语句（`FOR … UPDATE/SHARE`、`SKIP LOCKED`、咨询锁）连同语句名列出来逐条看过；`webhook/…/chains.sql`、`asset/…/purge.sql`、`deletion.sql`、`issue/…/cascade.sql` 读了正文。没有逐条读不取锁的查询。
- **没有读的**：各模块其余的用例（只看了它们经哪一个取锁助手、哪一个事务管理器）、HTTP 适配器、领域层；所以第 4 节的锁次序表里，模块内部的次序一半来自自己读的取锁助手，一半引 S04–S13 第 6 节已经核过的结论，表里注明。
- **第三方源码**（模块缓存，只读指定的几处）：River v0.47.0 的 `client.go:52-54`、`:498-535`、`internal/jobexecutor/job_executor.go:240`、`:462-535`、`internal/maintenance/job_rescuer.go:30-31`；`riverpgxv5@v0.47.0/river_pgx_v5_driver.go:1083-1123`；pgx v5.11.0 的 `pgxpool/conn.go:71-83`；puddle v2.2.2 的 `pool.go:697-705`。
- **测试**：`platform/postgres/tx_test.go:107-137`、`bootstrap/issue_pool_test.go:1-60`、`:190-290`、`all_periodic_jobs_test.go`、`asset_image_auth_test.go:60-110`、`notification_backlog_scale_test.go:20-75` 读了正文；`platform/postgres`、`platform/gate`、`platform/jobs`、`shared/each_project_test.go`、`bootstrap/events_test.go` 与 `bootstrap` 里名字带 interleaving、races、locks、gate 的约 50 个文件只看了用例名。交错测试的设计归 S32，这里只看它们盖没盖住横切的性质。
- **跑过的**（都不要 Docker；探针在 `.superpowers/sdd/final-reviews-1224/tmp/S15/`，经 `-overlay` 编进去，源码树没有落文件；在 `server/` 下）：
  1. `go test -count=1 -short -p 2 -overlay …/tmp/S15/overlay-postgres.json -run TestS15Probe -v ./internal/platform/postgres`：真的 `TxManager`、pgxpool 与 pgx，假的只是服务端（照 S02 的写法，另记下收到的每条语句）。三格：A 监听器的连接算不算在池里；B 两个管理器嵌套；C 池被等锁的事务占满时别的请求得到什么。
  2. `go test -count=1 -short -p 2 -overlay …/tmp/S15/overlay-workspace.json -run TestS15Probe -v ./internal/modules/workspace/app`：真的 `GetWorkspace`、`ListWorkspaces`、`ListWorkspaceMembers`，替身的库只模拟三件从代码读到的事（事务从开始到结束占一个连接；账户行是持到事务结束的排它锁；工作区行被别人以 N 持着时 S 要等）。
  - 行锁之间谁等谁、会不会越过等待者，是照 PostgreSQL 的锁相容表与本仓库自己记下的探针（M3 设计 17.4 的探针 B）读出来的，没有在真实的库上跑。

## 2. 结论

事务、锁与任务这一层是按规矩搭的，规矩也真的被守住了：事务随 `ctx` 走、嵌套即并入；闸门一律在取连接之前进、键去重并升序；全局的取锁次序从 M2 一路延伸到 M8 的表，我把账户、工作区、项目、工作项、规划、资产、导航、通知、Webhook 九类路径连同后台任务的取锁次序列成了表（第 4 节），**没有找到反序，也没有找到会死锁的组合**；事件在发布方的事务里同步投递，订阅者只做事务内的事，对外的副作用全部经同一事务里插入的 River 任务；没有调用方吞掉内层事务的错误后继续写。没有阻塞项。

最要紧的一件是 S04-01、S05-01、S06-01、S12-05 四条发现合起来的后果（S15-01）：M5 的“签发的读必须在持锁的短写事务里做”把最频繁的读变成了取行锁的事务，并且每一个都以调用者的账户行为第一把排它锁；M7 又加了一批不进闸门、没有等锁上限的项目行共享锁。于是 M4 为之量过、并用写闸门修掉的“等锁的请求占满 10 个连接”又回来了，只是换了入口：一把被持有几秒的工作区或项目行锁，或者一个凭证的一阵并发读，就能让整个实例的请求排在池的队列里。它与 S06-01 同根，建议并案，按一条合同一次改。

其次是两件平台一侧的事：六个模块的请求事务没有等锁的上限，等满请求期限后答 500 而不是 503（S15-02）；River 的默认值被 17 种任务原样沿用，失败与丢弃大多只有 INFO，去重与不去重的周期任务各有一种相反的坏法（S15-03，与 S03-01、S09-01、S12-02 同根，改法在 `platform/jobs` 一处）。

在这一层上继续迭代是放心的，前提是下一次加“在锁下读”或“不进闸门的写”之前，先把 S15-01 的合同定下来。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S15-01 | 重要 | 并发 | 中 | 签发的读在事务里取行锁、并以调用者的账户行为第一把排它锁，加上 M7 不进闸门的项目行共享锁：一把被持有几秒的 N 锁或一个凭证的一阵并发读就能占满连接池，写闸门“一个项目至多占 K 个连接”的保证已不成立（S04-01、S05-01、S06-01、S12-05 的合并后果与统一改法） |
| S15-02 | 一般 | 并发 | 中 | identity、workspace、project、navigation、webhook 与通知的全部已读用不带 `lock_timeout` 的事务管理器：等锁等到 15 秒的请求期限、占着连接，然后答 500；嵌套并入时内层管理器的期限不生效；管理器的选择只在组装根手配 |
| S15-03 | 一般 | 缺陷 | 中 | River 的默认值被 17 种任务沿用：11 种的失败、丢弃与 panic 只有 INFO；去重的周期任务出错后约 20 天不开新一轮，不去重的每个间隔再排一份；进程被杀时在跑的任务一小时后才被救回（与 S03-01、S09-01、S12-02 同根的平台一侧） |
| S15-04 | 一般 | 测试 | 中 | 连接池的回归测试（交错 20）负载只有工作项的写、探针只有不取锁的读；M5 的取锁的读与 M7 的不进闸门的写不在内，另一条组合测试反而把“卡住的项目读让同项目的写 503”钉成了要保证的性质 |
| S15-05 | 轻微 | 性能 | 低 | 删除工作区时在工作区行与全部项目行的 N 锁下逐条插入 4P+3 个任务（P 是项目数） |
| S15-06 | 轻微 | 清理 | 高 | 文档与配置的三处没跟上：README 把池的配法指给一份没有写的“M8 的部署说明”；池与 worker 数之间没有任何校验或提示；总体设计的全局取锁次序停在 M4 的表 |

### S15-01 签发的读取行锁并以账户行为第一把排它锁，合起来能占满连接池

- **位置**：
  - 读：`server/internal/modules/identity/app/get_me.go:29-30`；`workspace/app/list_workspaces.go:41-45`、`get_workspace.go:43-47`、`list_members.go:53-57`；`project/app/list_projects.go:40-47`、`get_project.go:41-48`、`image_read_locks.go:32-46`；`asset/app/access.go:71-85`、`:107`（`GET /assets/{id}/content` 也走它）、`image_reads.go:38`
  - 锁的语句：`identity/adapter/postgres/queries/users.sql:24-33`（账户行 `FOR NO KEY UPDATE`）、`asset/adapter/postgres/queries/assets.sql:5`（资产行 `FOR UPDATE`）、`project/adapter/postgres/queries/issue_ports.sql:11-22`、`:86`
  - 不进闸门的项目行共享锁：`navigation/app/recent_locks.go:85-96`、`favorite_locks.go:172-184`、`locks.go:68`、`:92-112`；`project/app/lock.go:174-191`（显示设置，经 `update_preferences.go:41`）；`issue/app/lock_draft.go:130-154`；`planning/app/lock.go:119-131`
  - 接线与配置：`bootstrap/app.go:226`、`app_modules.go:108`、`:139`、`:152`、`:168`、`:204`；`configs/config.yaml:15`、`:27`、`:67`、`:159-163`
- **现状与证据**：
  1. **四条发现是同一条合同。** M5 P2-access §3（`docs/v0/M5-files/specs/P2-access.md:66-72`）与 P4-image-access §4（`specs/P4-image-access.md:80-94`）规定“所有签发读取都使用短写事务”。落到代码上是七个读：`GET /me`、`GET /workspaces`、`GET /workspaces/{slug}`、成员列表、项目列表、项目详情、`GET /assets/{id}/content`。每一个都是 `WithinTx`（此刻从池里取走一个连接，`platform/postgres/tx.go:127`）→ 第一条语句锁调用者自己的 `users` 行，`FOR NO KEY UPDATE`，与自身互斥 → 工作区行 S → 项目行 S（文件内容是 N）→ 资产行 `FOR UPDATE`。前六个用 `w.tx`，没有 `lock_timeout`，等锁只受 `server.request_timeout`（15 秒）约束；文件内容用带 5 秒期限的 `busyTx`。
  2. **M7 又加了一批。** 最近访问（打开一个工作项或项目页就记一次）、收藏、视图、项目显示设置的写，都是工作区 S → 项目 S，不进闸门、用 `w.tx`；草稿保存与规划页的显示设置同样取项目 S、不进闸门，用 5 秒期限的事务。它们各有“不进写闸门、不声明 503”的裁定（见裁定核对）。
  3. **池是 10 个，请求与 River 共用。** `bootstrap/app_serve.go:39`、`app_ports.go:79` 都拿 `w.pool`；监听器的连接不在池里（第 6 节第 4 条，探针 A）。闸门管得到的只有工作项的写、规划的写、资产的操作与项目的 Get、List、Update。
  4. **探针**（第 1 节的第 2 条）：一个工作区行被 N 持着时，4 个用户各发 3 个读（`GetWorkspace`、`ListWorkspaces`、`ListWorkspaceMembers`），输出 `open transactions=10 of 10, waiting for the workspace row=4, for their own account row=6`、`unrelated transaction: waited 500ms, err=context deadline exceeded`、`12 of 12 reads ended with their request's deadline`。占满池的 10 个事务里只有 4 个在等那一把工作区锁，另外 6 个是同一批用户的别的读，卡在自己的账户行上：账户行把一个被挡住的读变成了这个用户的每一个读各占一个连接。探针证明的是用例的走法（先开事务、再等账户行、没有期限），库是替身。
  5. **池满时别的请求得到什么**（探针 C，真的 pgxpool）：`unrelated read on the pool: waited 300ms, err=context deadline exceeded`；带 `LockTimeout` 的管理器是 `begin transaction: context deadline exceeded; LockNotAvailable=false`。也就是不走 `bootstrap/gate.go:64` 的 503，落到 `httpserver/apierrors.go:194-200` 的默认分支：ERROR 加 500。认证本身也要一个连接（每个请求读会话），所以别的工作区的请求、River 的取任务与收尾、`/readyz` 的 `pool.Ping`（`bootstrap/app_serve.go:82`）都排在同一个队列里。
- **触发条件与后果**：
  1. **一把被长时间持有的 N 锁。** 工作区行或项目行被持有 T 秒时，等它的请求各占一个连接：进了闸门的项目读（每项目 2 个）、这两个调用者的其余的读（卡在账户行上，上面的探针）、不进闸门的最近访问、收藏、视图、显示设置（各等到 15 秒）、草稿（5 秒）。凑满 10 个之后整个实例的请求与任务都等在池的队列里，直到持锁者提交；超过 15 秒的答 500。S06-01 说的是同一时刻闸门一侧的后果（全工作区的项目列表 503、别的项目的写被拖），这里是池一侧的：波及面从一个工作区变成整个实例。会长时间持有这两种行锁的路径，已知的有：
     - 自动归档一个项目的一轮（`issue/app/auto_archive.go:59-110`，一个事务，M7 P1b R12 实测 2 万个 3.2 秒起）；
     - 删除迭代或模块、迭代转移（`issue/app/membership_events.go:39-64`、`cycle_transfer.go:86-112`，动态逐行插入，S08-04）；
     - 删除一棵大的子树（`issue/app/delete_core.go:48-65`，每个工作项各发一次事件，订阅者逐个做）；
     - 删除一个项目很多的工作区（S15-05）；
     - 以及任何持着工作区 N 去等项目 N 的写：移出成员、离开、降为访客、停用（`project/app/cascade.go:47`、`:64`，`workspace/app/deactivate_memberships.go:47-69`），它们把一把项目锁的等待传到工作区行，再经工作区行传给这个工作区的每一个读。
     这些都要“上万行的一轮”才到秒级，小实例平时碰不到；频率没有实测，把握因此记“中”。
  2. **一个凭证的一阵并发读，不需要任何长事务。** `authenticated` 的突发额度是 200（`config.yaml:67`）。同一个凭证并发发 N 个取锁的读（脚本或智能体对 50 个项目各取一次详情、网页一次载入并发的四五个），它们在账户行上排成一队，排队的每一个占一个连接：N ≥ 10 时池里全是它的请求，别人的请求排在后面，直到这一队走完。这与 M4 设计的 SP1 是同一个形状（`docs/v0/M4-issue-core/M4-design.md:59`：200 个写压在一个项目上，别的项目的读等约 875 毫秒），M4 为此加了写闸门；读这一侧没有闸门，也没有量过。量级是推算（每个读几毫秒，200 个约几百毫秒），没有在库上测。
  3. **平时的代价**（S04-01、S06-01、S12-05 已分别写过）：每个这样的读都是一个写事务，候选要查两遍，行锁要写进元组头；成员列表给每个有头像的成员的资产行各上一把 `FOR UPDATE`。
  4. **总体设计的一句话不再成立。** `docs/v0/v0-design.md:253` 与 `README.md:448` 写“有了闸门，一个项目上的工作项的写至多占 K 个连接”，并据此说“同时热的项目少于 5 个时别的项目的读写不排在这些写后面”。今天等同一把项目行锁、占着连接的，还有上面第 1、2 条列的那些不进闸门的路径，这个数不再是 K。
- **建议**（按一条合同一次改，不要四处各改）：
  - **甲（要负责人定，重开 M5 的合同）：签发的读改在只读快照事务里做**（`bootstrap/app_ports.go:97` 的 `readTx`，`GET /assets/{id}` 今天就是这样，`P2-access.md:72`）。授权的事实与资产行出自同一个快照；不取账户、工作区、项目、资产的行锁，不进闸门。它放弃的只是“撤权提交之后绝不再签发”在几毫秒窗口里的线性：快照之后才提交的撤权，等价于这个读早到了几毫秒，而签出去的地址本来就是不记名的、有效到下一个整点（最长 65 分钟，`asset/domain/storage.go:21`），撤权之后照样能用到过期。清理不会在这个窗口里回收对象：能被读到的图片要求资产未删（`asset/app/image_reads.go:68-69`），而最终对象只在软删超过保留期之后才被认领（`asset/app/cleanup_rows.go:122`）。四条发现一起消掉。工作量 中。
  - **乙（合同不动，四处小改）**：① 读路径的账户行改取共享锁（新增一条 `FOR SHARE` 的语句给读用；改凭证的写仍取 N，两者仍互斥，同一账户的读不再互相排队）；② 没有可签发的图片时不进闸门、不取行锁（S06-01 的小改法，推广到工作区与成员列表）；③ 这些读事务设一个短的 `lock_timeout`（S15-02）；④ 资产行给读一条共享锁的路（S12-05）。工作量 小到中。
  - **丙（触发的一侧）**：动态改成一条语句批量插入（S08-04）；自动归档按批提交要重开 M7 P1b R12，交负责人；S15-05。
  - 无论选哪条，把 `v0-design.md:253` 与 `README.md:448` 的那句话改成实际的范围。
- **裁定核对**：这是有裁定的设计，新的理由是“合起来”的后果。查过：`M5-files/specs/P2-access.md:55-76`、`P4-image-access.md:80-96`、`M5-files/reviews/P4-profile-images-review.md`（S06 的复核引过 §16、§17：验的是单次请求与锁的交错）；M3 设计 17.4（`M3-design.md:250-254`，S 越过等待中的 N）；M4 设计 3.5 与 SP1（`M4-design.md:59`、`:265-270`）；M7 P1b R12（自动归档一个事务）；M7 的三条“不进写闸门、不声明 503”（`M7-collaboration/specs/P3b-views.md:92`、`P3c-favorites.md:79`、`P3d-recents.md:83` 的 DP-18）；M8-04（`M8-open-release/handoffs/M4-closeout.md:103-112`，容量方案，`M8-design.md:412` 记为进 v0 之后）。M8-04 登记的是“同时热的项目数达到池除以 K 时写能占满池”，没有算读与不进闸门的写；用“账户行”“CallerLock”与“池”“连接”“排队”同现搜 `docs/v0/M5-files`、`M7-collaboration`、`M8-open-release` 与 `docs/reviews`，没有一处讨论过账户行把等待放大，也没有登记为遗留。

### S15-02 六个模块的请求事务没有等锁的上限，等满请求期限后答 500

- **位置**：`server/internal/bootstrap/app.go:226`（`w.tx`，不带 `LockTimeout`）；用它的：`app_modules.go:102`（通知的全部已读）、`:108`（navigation）、`:125`（webhook）、`:139`（project）、`:152`（workspace）、`:168`（identity）、`:200`（asset 的任务）；对照 `bootstrap/gate.go:58-67`（带期限的 `issueTx` 与把 55P03 换成 503 的 `busyTx`）；`platform/postgres/tx.go:123-126`
- **现状与证据**：
  - 组装根里有五种事务：`w.tx`（无期限）、`w.issueTx`（`issue.write_lock_timeout`，任务用）、`busyTx{issueTx}`（同上，超时答 503）、`w.readTx`（只读快照），外加闸门。哪个用例用哪一种，只在 `app_modules.go` 的字段名与注释里；notification 一个模块就收四个（`:96-102` 的 `JobTx`、`ReadTx`、`Tx`、`MarkTx`）。
  - 用 `w.tx` 的写里，会等项目行或工作区行的不少：项目的状态、标签、成员、显示设置（等项目 N 或 S）；工作区的改、角色、移出（持工作区 N 再等项目 N）；最近访问、收藏、视图（等工作区 S、项目 S）；Webhook 的管理写（等工作区 S）。它们等锁没有上限，到 15 秒的请求期限被取消，这时语句在执行中，照 S02-01 得到 `roll back transaction after … conn closed`，答 500 并记 ERROR `API handler failed`。同一把锁上，工作项一侧的写等 5 秒、答 503 `server_busy` 带 `Retry-After`。
  - 嵌套（探针 B）：外层是无期限的管理器、内层是带 5 秒期限的管理器时，服务端只收到 `begin`、两条写、`commit`，没有 `SET LOCAL lock_timeout`；对照格（带期限的管理器自己开事务）收到 `BEGIN; SET LOCAL lock_timeout = 5000`。所以 project 与 workspace 的写里同步运行的订阅者（项目归档时 navigation 清收藏，`project.*` 事件的 Webhook 入队与提交前的开链）等锁同样没有上限。今天这些等待都很短，没有看到实际的问题。
- **代价**：
  1. 行为上：一把被长时间持有的父行锁后面，这些请求各占一个连接到 15 秒（S15-01 的池满就是这么凑起来的），然后以 500 结束，客户端没有 `Retry-After` 可循，日志里是一串 ERROR，看起来像故障而不是忙。
  2. 结构上：下一次给这六个模块加一个会等父行锁的写，或者把一个用例从工作项一侧挪过来，等锁的行为就从“5 秒、503”变成“15 秒、500”，没有守卫或测试提示；反过来想统一加上期限，要改 6 处接线，并给这些操作的契约补上 `server_busy`。
- **建议**：让带期限成为缺省：`app.go:226` 的 `w.tx` 也设 `lock_timeout`（可以另设一个 `database.lock_timeout`，不借 `issue.` 的键），对外的六个模块包一层把 55P03 换成 503 的管理器，契约里给这些操作补 `server_busy`；命令行的管理器保持没有期限（M3 17.4 写明管理命令等到操作者中断）。顺手给 `platform/postgres` 加一条“内层管理器的选项在嵌套时不生效”的测试，今天只有同一个管理器嵌套与快照嵌套两格（`tx_test.go:107`、`snapshot_test.go:83`）。工作量 中（接线小，契约与各模块的 503 测试是主要的量）。
- **裁定核对**：有三条裁定写明这些写“不进写闸门、不声明 503”：`M7-collaboration/specs/P3b-views.md:92`、`P3c-favorites.md:79`、`P3d-recents.md:83`（“用 `Deps.Tx`，无锁期限，DP-18”），Webhook 的是 M8 P2b spec R11（`M8-open-release/specs/P2b-webhook-management.md:140`），通知的单条修改则特意带了期限（`M7-collaboration/specs/P1c-notification-api.md:124`）。这些裁定回答的是“要不要进闸门”，没有一条讨论过等锁期间占着连接、到期答 500。M8-04 记着“耗尽请求期限的写是 500，不能写成全部过载都答 503”，说的是工作项一侧多次等锁的边角，不是这六个模块根本没有期限。新的理由是 S15-01 与探针 C。

### S15-03 River 的默认值被 17 种任务沿用，失败、去重与救回各有一个坑

- **位置**：`server/internal/platform/jobs/jobs.go:78-86`（没有 `JobTimeout`、`MaxAttempts`、`RescueStuckJobsAfter`、`ErrorHandler`、重试策略）；各模块 `adapter/river/` 与 `bootstrap/purge_worker.go:59-69`、`expire_logs.go:167-176`
- **现状与证据**：River v0.47.0 的缺省是任务期限 1 分钟（`client.go:53`、`job_executor.go:240`）、25 次尝试、第 n 次失败后等 n⁴ 秒（合计约 20.4 天）、卡在 running 的任务 1 小时后才被救回（`internal/maintenance/job_rescuer.go:30`，`client.go:500-502`）；出错、用尽、panic 都只记 INFO（`job_executor.go:467-475`）。17 种任务的现状：

  | 任务 | 队列 | 周期（启动时也跑） | 去重 | 期限 | 次数 | 用尽时 |
  |---|---|---|---|---|---|---|
  | `identity.cleanup_expired_sessions` | periodic | 1h | 无 | 缺省 1 分 | 25 | 只有 INFO |
  | `issue.auto_archive` | periodic | 24h | 无 | 缺省 | 25 | 只有 INFO |
  | `issue.trim_description_versions` | periodic | 24h | 无 | 缺省 | 25 | 只有 INFO |
  | `planning.freeze_cycles` | periodic | 1h | 无 | 缺省 | 25 | 只有 INFO |
  | `webhook.relink` | periodic | 10s | 无 | 30s | 25 | 只有 INFO |
  | `asset.cleanup` | periodic | 1h | 有 | 预算+5s | 25 | 只有 INFO |
  | `cleanup.purge_deleted` | periodic | 24h | 有 | 缺省（预算 ≤30s） | 25 | 只有 INFO |
  | `cleanup.expire_logs` | periodic | 1h | 有 | 预算+5s | 1 | 自己记 ERROR |
  | `issue.delete_rows`、`planning.delete_rows`、`navigation.delete_rows`、`notification.delete_rows` | default | — | — | 预算+5s | 25 | 自己记 ERROR |
  | `notification.fanout` | default | — | — | 30s | 5 | 自己记 ERROR |
  | `issue.crawl_link`、`planning.crawl_link` | default | — | — | 缺省 | 3 | 只有 INFO |
  | `asset.delete_scope` | default | — | — | 预算+5s | 25 | 只有 INFO |
  | `webhook.drain` | webhook | — | — | 30s | 25（自定退避，至多 10s） | 只有 INFO，由租约接手 |

- **触发条件与后果**：
  1. **看不见**：11 种任务出错、用尽、panic 时只有 River 的 INFO。运维照 WARN 以上的日志看，自动归档、冻结、版本保留、会话清理、物理清理、文件清理中的任何一个持续失败都没有信号。panic 这一种连自己补了 ERROR 的 6 种也盖不到（它们的日志在 `Work` 返回错误的路上）。
  2. **去重的周期任务**（`asset.cleanup`、`cleanup.purge_deleted`）：一次持久的错误之后，任务在 retryable 里按 n⁴ 退避，唯一键挡住新的一轮，约 20 天之内不再开新的一轮。这是 S03-01、S12-02 各自写过的；同包的 `cleanup.expire_logs` 已经为同一个理由改成只试一次（`expire_logs.go:160-166` 的注释）。
  3. **不去重的周期任务**（前五种）：正好相反。每个间隔、每次启动都再排一份，各自重试 25 次。一个项目持续失败的冻结任务（每小时一份）稳态下有约 490 份在重试；它们是幂等的，代价是任务表与日志里的噪声，以及“在重试”与“每次都失败”分不开。其中逐个项目走的三种（自动归档、版本保留、冻结）没有自己的期限，一轮超过 1 分钟时每次重试都从头来，是 S09-01 与它交来的线索。
  4. **进程被杀**（OOM、宿主机掉电、超过停止宽限期被 SIGKILL）：正在跑的任务留在 running，1 小时后才被救回并重试。对 `notification.fanout` 是这些通知晚到一小时以上；对各个 `delete_rows` 是删除停一小时（`notification.delete_rows` 的等待上限正好也是一小时，`notification/app/delete_rows.go:19`，到点开始按失败重试）；`webhook.drain` 有自己的两分钟租约，不受影响。正常停机不走这条路：River 把被取消的任务原样放回、不扣次数（`job_executor.go:484-490`），前提是错误认得出 `context.Canceled`，这一点受 S02-01 影响。
- **建议**：改在 `platform/jobs` 一处，模块不用各自打补丁：① `ErrorHandler`：出错记 WARN、用尽与 panic 记 ERROR，带任务种类与 id（六个模块里各自补的那几行随之可以删）；② 显式的 `JobTimeout` 与 `RescueStuckJobsAfter`（最长的任务是预算加 5 秒，救回设成几分钟就够）；③ 周期任务一种策略：全部去重，并且全部只试一次或用封顶的短退避，下一个间隔自然重来（即 `expire_logs` 的做法推广到另外七种）；④ `PeriodicSpec` 上把“去重、次数、期限”做成必填，漏了在 `registerJobs` 报错。工作量 中。
- **裁定核对**：M2 设计 3.15（`docs/v0/M2-auth/M2-design.md:693-721`）只定了 River 的接入与停机次序，没有定重试、期限与日志；`issue.delete_rows` 等四种写明“留用 River 的 25 次”是有意的（`adapter/river/delete_rows.go:28` 的注释），本条不动它们；`cleanup.expire_logs` 的只试一次是 M8 P3b spec §2.2 R11。在 `docs/v0` 与 README 里搜 `RescueStuckJobsAfter`、`JobTimeout`、`ErrorHandler`，没有相关的裁定或已登记的遗留。S03-01、S09-01、S12-02 是它在三个任务上的表现，本条是平台一侧的根与没人写过的第 3、4 点。

### S15-04 连接池的回归测试盖不到取锁的读与不进闸门的写

- **位置**：`server/internal/bootstrap/issue_pool_test.go:194-266`；`bootstrap/asset_image_auth_test.go:72-104`；`platform/postgres/tx_test.go:107-137`
- **现状与证据**：`TestAHotProjectHoldsUpNoReadOfAnother` 是 M4 设计 SP1 的回归（交错 20）：持住一个项目行，压 200 个 `PATCH /issues/{id}`，同时每 20 毫秒读两个工作项，断言每次读不超过 500 毫秒。负载只有工作项的写（都进闸门），探针只有 `GET /issues/{id}`（只读快照，不取任何锁）。M5 之后的取锁的读、M7 的最近访问、收藏、视图、显示设置都不在负载里，也不在探针里；`newPoolWorld`、`poolReadBound` 在全包只有这一个文件用。另一条组合测试 `TestImageAuthSharedGateAndCancel` 断言的是相反的方向：项目的 Get、List 卡在库里时，同项目的 `PATCH` 必须答 503（“must consume the same gate”）。
- **代价**：S15-01 说的“池被等锁的请求占满”今天没有一条测试会红；照 S15-01 的甲或乙去改时，也没有测试替它把关，反而要先改掉把耦合钉成性质的那一条。SP1 的回归名义上守着“一个热的项目不拖累别的项目”，实际守的只是“工作项的写不拖累不取锁的读”。
- **建议**：给 `issue_pool_test.go` 加两格，沿用它的夹具：① 持住项目行，负载换成同一个凭证的 N 个 `GET /projects/{id}` 加别的成员的最近访问，探针加一条别的工作区的 `GET /me`，断言探针不超过界；② 一个凭证并发 50 个 `GET /me`，探针是另一个账户的读。它们今天应当是红的，可以先以量出来的数记录，随 S15-01 的修法转绿。工作量 小到中。
- **裁定核对**：M4 设计 9.3 的交错 20（`M4-design.md:348`）定的就是今天这一格；M5 P2-access §5（`specs/P2-access.md:104`）要的“三阶段存储阻塞时池余量、普通 issue 写使用同一 gate”是存储一侧的池余量，不是读的排队。没有免去这类测试的裁定。

### S15-05 删除工作区时在全部父行锁下逐条插入 4P+3 个任务

- **位置**：`server/internal/modules/workspace/app/delete_workspace.go:63-80`；订阅者：`issue/app/delete_rows_on_deletion.go:24-30`、`planning/app/delete_rows_on_deletion.go:29-33`、`notification/app/deletion_events.go:35-39`、`navigation/app/delete_rows_on_deletion.go:24-30`、`asset/app/deletion_events.go:30`
- **现状与证据**：删除工作区的事务持着工作区行与它全部项目行的 N 锁，发布一个 `workspace.deleted`；issue、planning、notification、navigation 四个订阅者各自对每个项目调一次 `InsertTx`（一条语句一次往返），issue 与 navigation 另加一条工作区级的，asset 一条，合计 4P+3 次往返。通知的扇出早已改成一次批量插入（`notification/adapter/river/fanout.go:109-119` 的 `InsertManyTx`）。
- **触发条件与后果**：项目数上千的工作区被删除时，这个事务多出几千次往返，期间工作区行与全部项目行一直被持有，是 S15-01 第 1 条里“长时间持有的 N 锁”的又一个来源；项目更多时可能撞上 15 秒的请求期限，删除做不成。没有量过，单次往返的耗时取决于部署，把握记“低”。
- **建议**：四个订阅者改用已有的 `InsertManyTx` 一次投完。工作量 小。
- **裁定核对**：M4 设计 3.20 与 M6、M7 各自的 spec 定的是“在删除的事务里投任务”，没有定逐条还是批量；`deletedProjects` 四份拷贝的归并已登记为 M7-M8-09.1（v0 之后），归并时可以一起做。

### S15-06 文档与配置的三处没跟上

- **位置**：`README.md:448`；`server/internal/platform/config/validate.go:71-73`、`:109-117`；`docs/v0/v0-design.md:240`
- **现状与证据**：
  1. README 的“工作项的写闸门和锁的期限”一条以“连接池的大小怎样配合 `per_project`、同时热的项目数和进程数，由 M8 的部署说明定”结尾；M8 把这件事（M4 交接 M8-04）记为进 v0 之后（`M8-design.md:412`），仓库里没有这份说明。
  2. `database.max_conns` 与三个 worker 数各自只要求至少为 1，彼此没有关系，也没有启动时的提示；默认是池 10、worker 10+2+5。任务只在事务里才占连接，这个默认值有 M7 的规模测试量过（第 6 节第 13 条），但改小池的人得不到任何提示。另外每个进程实际连 `max_conns + 1` 个连接（监听器在池外，探针 A），给 PostgreSQL 配 `max_connections` 时要算上；README 没有写。
  3. 总体设计 4.2 的全局取锁次序列到 `issue_description_versions` 为止（M4 的表）；M5 到 M8 的表（`file_assets`、迭代与模块、通知、视图、收藏、最近访问的咨询锁、`webhooks`）在次序里的位置散在各自的 spec 里。
- **代价**：部署的人照 README 去找一份不存在的说明；下一个要取两类行锁的用例，作者得从六七份 spec 里拼出次序。
- **建议**：README 那一句改成现在知道的事实（池由请求与任务共用、每进程另加一个监听连接、等锁的请求各占一个）；启动时在池小于 worker 数之和时记一条 WARN（不拦）；把第 4 节的表整理进总体设计 4.2。工作量 小。
- **裁定核对**：M8-04 进 v0 之后是 M8 设计 §11 的裁定，本条不要求现在做容量方案，只要求 README 不指向没有的东西。S02 交来的线索“监听器长期占着池里的一个连接、`max_conns=1` 时别的一切都等不到连接”不成立，见第 6 节第 4 条。

## 4. 架构与 SOLID

**事务的边界是清楚的。** 一种写法贯穿全部模块：用例调 `TxManager.WithinTx`，事务放在 `ctx` 里，适配器用 `postgres.DB(ctx, pool)` 取到它；嵌套即并入，提交前的钩子登记在最外层。用例不碰 pgx，平台不认识用例。全仓库直接在池上执行语句的只有物理清理与日志到期两处（各模块的 `purge.go` 与 `webhook/adapter/postgres/logs.go:82`），都是有意不带事务的。没有哪段代码会同时占两个连接。

**取锁有一个助手、一条路。** 每个模块有自己的 `Locks`（或同形的类型）：锁外预检 → 闸门 → 事务里取锁、重读、再判定。闸门一律在取连接之前进，七个调用点都先去重再升序。跨模块的写（规划调工作项的转移、工作项调资产的绑定、资产调三个模块的访问判定）都在调用方已经开好的事务与已经进好的闸门里，不重进。这是值得保留的做法。它的代价是同一套“预检、取锁、重判”在七个模块里各写了一遍，归 S16。

**事件是同步的、事务内的，River 当发件箱用。** 发布方的事务里依次调订阅者，第一个错误让发布方的写失败并整个回滚；订阅者做的只有同一事务里的行写入与 `InsertTx`，没有对外的调用。34 处 `Publish`、`PublishAll` 都在写事务里（逐处看过所在的函数）。两点提醒，不作为发现：① 分发器自己不要求事务（`bootstrap/events.go:81-109`），靠的是第一个要投任务的订阅者报 `job insert requires a transaction`；只有 Webhook 订阅的那几种事件类型没有这层保护，在 `PublishAll` 开头加一句“`ctx` 里没有写事务就报错”更稳（S13 交来的线索，今天没有违反的调用点）。② 任何订阅者的错误都会挡住用户的写，是成文的取舍（M7 P3c spec §2.6、M8 P2c 阶段记录 §7 第 9 条）；Webhook 一侧有总开关可以退。

**薄弱的地方是“哪一种事务”这个选择。** 见 S15-02：五种管理器的语义差别（有没有等锁期限、超时答什么、能不能登记提交前的钩子）不在类型上，只在 `app_modules.go` 的接线与注释里。

**全局取锁次序表。** 模块内部的次序引 S04–S13 第 6 节核过的结论并抽看了取锁助手；跨模块的部分是这次自己读的。N 是 `FOR NO KEY UPDATE`，S 是 `FOR SHARE`，U 是 `FOR UPDATE`；“id 序”指一条语句按 id 升序。

| 路径 | 闸门 | 行锁的次序 | 事务 |
|---|---|---|---|
| 账户：读与改自己、改密码、建令牌 | — | `users` N → 资产 U | `w.tx` |
| 账户：停用 | — | `users` N → `workspaces` N（id 序）→ 邀请 N（id 序）→ 成员行 → `projects` N（id 序）→ 项目成员行 | `w.tx` |
| 工作区的读（列表、详情、成员） | — | `users` N → `workspaces` S（id 序）→ 资产 U（id 序） | `w.tx` |
| 工作区的写（改、邀请、角色、移出、离开、接受） | — | `users` N 或 S → `workspaces` N 或 S → 邀请 U → 成员行 → `projects` N（id 序）→ 资产 U | `w.tx` |
| 删除工作区 | — | `workspaces` N → 邀请 N（id 序）→ `projects` N（id 序）→ 连带 → 订阅者（投任务；`webhooks` 行） | `w.tx` |
| 项目的读（列表、详情） | 全部候选项目 | `users` N → `workspaces` S → `projects` S（id 序）→ 资产 U | `w.tx` |
| 项目级的写（项目、成员、状态、标签、显示设置） | 只有修改项目 | `users` N（带图片的几种）→ `workspaces` S → 目标的工作区成员行 S → `projects` N（显示设置 S）→ 子行 → 资产 U → 订阅者（收藏行；`webhooks`） | `w.tx` |
| 工作项的写 | 涉及的项目（id 序） | `projects` N（id 序）→ 工作项及其子行 → 资产 U → 订阅者（资产、通知、最近访问的行；投递行，外键在 `webhooks` 行上取 KEY SHARE）→ 提交前 `webhooks` N（id 序） | `busyTx` |
| 草稿 | 只有转正 | `workspaces` S → `projects` S（转正 N）→ 草稿 U → 资产 U | `busyTx` |
| 关注自己 | — | 工作项行 S → 关注行 | `busyTx` |
| 迭代与模块的写 | 项目 | `projects` N → 迭代、模块的行 →（删除、转移）归属行 N（id 序）→ 动态 → 工作项行 → 收藏行 → `webhooks` | `busyTx` |
| 规划页的显示设置 | — | `projects` S → 偏好行 | `busyTx` |
| 资产（申请、确认、复制、删除、取内容） | 涉及的项目（id 序） | `users` N → `workspaces` S（id 序）→ `projects` N（id 序）→ 草稿 U（id 序）→ 资产 U（id 序）→ 订阅者 → `webhooks` | `busyTx` |
| 视图、收藏、最近访问 | — | `workspaces` S → `projects` S → 视图 S 或 U → 收藏 S 或 U；最近访问最后取咨询锁 | `w.tx` |
| 通知的单条修改、全部已读 | — | 一行 N；全部已读 `SKIP LOCKED` | `busyTx`、`w.tx` |
| Webhook 的管理写 | — | `workspaces` S（创建 N）→ `webhooks` U | `w.tx` |
| 任务：扇出 | — | 工作项行 S → 插入通知 | `issueTx` |
| 任务：自动归档、冻结、版本保留 | — | 每个项目一个事务：`projects` N → 其下的行 → 订阅者 | `issueTx` |
| 任务：四个模块的分批软删 | — | 每批一张表的若干行 N（id 序），不取父行 | `issueTx` |
| 任务：文件清理 | — | 一次一行资产 U | `w.tx` |
| 任务：物理清理 | — | 池上逐条语句；资产一页：`users` N → `workspaces` N → `projects` N（各 id 序）→ 资产 U | 池、`w.tx` |
| 任务：Webhook 排干、补链 | — | `webhooks` 单行（收尾 U）；补链 `SKIP LOCKED` | `w.tx` |

合起来的次序是：`users` → `workspaces` → 邀请 → 工作区成员 → `projects` → 项目的子行 → 草稿 → 工作项及其子行 → 规划的行 → 视图 → 收藏 →（咨询锁）→ 通知与最近访问的行 → 资产 → `webhooks`；同一张表多行按 id 升序。每条路径都是这条链的一个子序列。闸门在一切行锁之前、事务之外，咨询锁在一切行锁之后，持着它的人不再等任何行。

## 5. 测试

- **有价值的**：`platform/gate` 的测试（先来先得、满即拒、放弃时不留位置、负载下不超过 K）；`platform/postgres` 的事务测试（取消之后照样提交、回滚失败如实报、钩子的次序与嵌套登记）；`shared/each_project_test.go`（一个项目失败不拖累后面的、错误有界）；`bootstrap/events_test.go`（登记次序、第一个错误即停、每个订阅者拿到自己的拷贝、事件目录）；`all_periodic_jobs_test.go`（八个周期任务各在启动时跑一次、只有调快的那个重复、都在 periodic 队列）。`pgtest/lockwait.go` 用 `pg_locks` 认出“谁在等哪张表的行”，不靠 sleep，是这一层的交错测试能够确定的原因。
- **缺的**：
  1. 池的回归只盖工作项的写（S15-04）。
  2. 嵌套两个不同的管理器时内层选项不生效，没有测试（S15-02 的建议里）。
  3. 任务的策略没有任何一条测试钉住：期限、次数、去重、用尽时的日志都靠各 worker 的注释。`TestAllPeriodicJobsRun` 的清单是手写的八个，漏登记一个新的周期任务它不会红（S03 已把同类的问题交给 S32）。
  4. 进程被杀之后任务怎样续跑、多久续跑，没有测试，也没有写进 README 的“停机”一条。
- **脆的**：没有在这一层看到；`issue_pool_test.go` 里的 500 毫秒界是量出来的墙钟界，CI 慢的时候会是第一个抖的，归 S32。

## 6. 核过、没有问题的

1. **全局取锁次序没有反序。** 重点推过的跨模块组合：项目的读（`users` → `workspaces` → 全部候选项目 S，id 序）对跨项目的写与删除工作区（项目 N，id 序）；资产物理清理的三步摘引用（`asset/app/purge.go:68-73`，`users`、`workspaces`、`projects` 各按 id 取 N，再锁资产）对带图片的读写；工作项删除事务里各订阅者的行（资产 → 通知 → 最近访问 → `webhooks`）对扇出（只持工作项行 S）、记最近访问（工作区 S → 项目 S → 咨询锁）、通知的单条修改（只锁一行）；Webhook 行上的三种锁（发布方的外键 KEY SHARE 与提交前的 N、管理写的 U、收尾的 U）。都是同一条链的子序列。成员列表会锁别人的头像资产，但改头像的人不持列表者的账户行，不成环。
2. **闸门不会自己等自己，也不与数据库的锁成环。** 七个 `Enter` 的调用点全在 `WithinTx` 之外（`asset/app/access.go:71`、`planning/app/lock.go:94`、`project/app/get_project.go:41`、`list_projects.go:40`、`update_project.go:55`、`issue/app/lock.go:108`、`lock_draft_publish.go:41`）；多个键的三处都先去重再排序（`issue/app/lock_across.go:57-59`、`asset/app/access.go:124-133`、`project/app/image_read_locks.go:48-55`）；没有哪个用例在事务里再调一个会进闸门的用例。S03 交来的“同一个键传两次”的线索到此为止。持着闸门等账户行或项目行是有的（S06-01、S15-01），那是排队，不是环。
3. **没有会自己耗尽池的代码。** 没有在读一个结果集的同时再向池要连接的写法（sqlc 的 `:many` 读完才返回）；`WithinTx` 遇到已有事务即并入，不取第二个连接；模块的用例里没有脱离 `ctx` 的后台上下文（全仓库的 `context.Background`、`WithoutCancel` 只在启动、停机、存储的生命周期与提交回滚里）。
4. **River 的监听器不占池里的位置**（更正 S02 交来的线索）。`riverpgxv5` 的 `Listener.Connect` 先 `Acquire` 再 `Hijack`（`river_pgx_v5_driver.go:1091`、`:1121`），puddle 的 `hijackAcquiredResource` 把它从池里摘掉并放回名额（`pool.go:697-705`）。探针 A：`max_conns=1` 时摘走一个连接之后 `pool.Exec` 成功，`pool total=1 acquired=0; server connections=2`。所以池里的 10 个都给请求与任务用，进程另外多连一个；`max_conns=1` 能跑（组合测试平时就用 4，`bootstrap/app_test.go:75`）。
5. **嵌套的 `WithinTx` 没有被用坏。** 没有调用方拿到内层的错误后继续写：全部唯一约束冲突都换成领域错误后直接返回、事务回滚（`grep UniqueViolation` 的 10 处逐个看过）；`app` 层没有丢弃错误的写法（`_ =` 只有三处 `rand.Read`）。所以“没有 savepoint、部分提交或 25P02”今天碰不到（语义本身见探针 B）。只读快照的管理器没有被写事务包住的用法，提交前的钩子登记在最外层有测试。
6. **事务里没有慢的外部动作。** 密码哈希在事务之外（`identity/app/login.go:78-90`、`change_password.go:76-88`，锁内只比对快照）；Webhook 改地址时的 DNS 检查在取锁之前（`webhook/app/locks.go:92-96`）；链接抓取在事务之外（`issue/app/crawl_link.go:34-35`）；投递的请求期间不持事务（S13）；文件的存储操作在三段之间（S12）。锁下最重的纯计算是描述的清洗（S08 量过，至多几十毫秒）。
7. **任务的幂等。** 扇出靠唯一键 `ON CONFLICT DO NOTHING`；分批软删带着固定的时刻与执行者、按游标前进；自动归档、冻结、版本保留重跑时已处理的不再命中，两份同时跑由项目行串行；物理清理与文件清理把游标记在任务的输出里，停机被打断时输出照样落库（`bootstrap/purge_worker.go:41-49`，River 的 interrupted 一支带着 metadata）；链接抓取按“链接仍是这个地址”才写。
8. **`notification.delete_rows` 每 500 毫秒探一次**（S11 交来的线索）。River 取任务按优先级、`scheduled_at`、id 排，被 snooze 的任务排到当下之后，早就排着的扇出与别的删除先被取走，不会被探测挤到后面；代价是每个被删的项目每秒两次轻查询，最长一小时。没有实测，按取任务的次序判断不构成饥饿。
9. **periodic 队列只有两个 worker。** 八个周期任务启动时一起排进来；长的那几个（物理清理、文件清理、日志到期）每个预算（至多 30 秒）让出一次并排到队尾，没有期限的三个至多 1 分钟。`webhook.relink`（每 10 秒）因此可能晚几十秒到一两分钟才跑，只是推迟重试与收回，不丢投递（它的不变式见 S13）。
10. **物理清理与连带删除的次序。** 清理按模块先子后父（`bootstrap/app_serve.go:33`：asset、notification、navigation、webhook、issue、planning、project、workspace、identity），一轮用同一个截止时刻；任务软删子行时写的是父对象被删的时刻，所以子行与父行同一轮到期、子行先清。清到父行时仍活着的子行只可能是分批软删的任务用尽之后剩下的，由外键的连带收走，是迁移 00015 注释里写明的取舍（S09 第 6 节第 5、6 条）。
11. **周期任务与在线写。** 自动归档、冻结、版本保留都先取项目 N，与写串行；会话清理、补链、日志到期、全部已读都是 `SKIP LOCKED`；文件清理靠租约与安全期（S12）。没有找到周期任务持着一类行去等另一类行的反序。
12. **停机。** HTTP 先停，所以停机期间没有请求再发布事件或投任务；调用日志 5 秒；任务 10 秒后被取消，再等 1 秒；池的关闭有 5 秒的界。被取消的事务随连接结束回滚。`deploy/compose.yaml:76` 的 45 秒宽限期盖得住。
13. **扇出积压与请求抢池。** 默认 10 个 default worker 加 2 加 5 多于池的 10 个，自动归档一轮排进上万个扇出时 worker 会一直占着大半个池。这一格 M7 有规模测试（`bootstrap/notification_backlog_scale_test.go:24-28` 用的就是生产的池与 worker 数，量的是积压期间请求的 p95 与一条普通通知的等待），结果登记在 M7-M8-01；扇出等工作项行有 5 秒的期限。不重复报。
14. **Webhook 收尾的 `FOR UPDATE` 会不会被一直进来的外键 KEY SHARE 越过而等不到。** 理论上会（KEY SHARE 不排在等待者后面），要整个工作区的写首尾相连不留空隙才出现，而每个发布方持这把锁只有提交前的几毫秒；等不到时这一步 30 秒后超时重试，不丢行。没有实测，作为线索交给 S13。
15. **提交结果未知。** `COMMIT` 在 2 秒内没有回答时用例得到错误而写可能已经提交，客户端重试会重复；这是 M2 设计 3.6 写明的边界。

## 7. 复核

复核者没有看过审查过程，只拿到上面的记录与发现清单。S15-01（重要）逐条核；“一般”三条（S15-02、S15-03、S15-04）全部核了；“轻微”两条（S15-05、S15-06）照准则不核，下表不列。每条先只看位置、从代码推一遍，再对照审查者的说法。

- **跑过的**（都不要 Docker，在 `server/` 下）：
  1. 重跑审查者的两个探针（`tmp/S15/` 的两份 overlay，命令同第 1 节），输出与记录一致：`open transactions=10 of 10, waiting for the workspace row=4, for their own account row=6`、`unrelated transaction: waited 500ms, err=context deadline exceeded`；探针 A `pool total=1 acquired=0; server connections=2`；探针 B 外层无期限时服务端只收到 `begin`、两条写、`commit`；探针 C `begin transaction: context deadline exceeded; LockNotAvailable=false`。
  2. 自己另写一个探针 `.superpowers/sdd/final-reviews-1224/tmp/S15-verify/verify_account_row_test.go`（overlay 是同目录的 `overlay.json`），命令 `go test -count=1 -short -p 2 -overlay <overlay.json 的绝对路径> -run TestV15 -v ./internal/modules/workspace/app`，通过。真实的 `GetWorkspace`、`ListWorkspaces`、`ListWorkspaceMembers`，替身的库与审查者的同一个模型，另加“取一次工作区锁花 4 毫秒”。两格：A 账户行会不会把等待带到根本不碰被持有行的读上；B 同一个账户的 50 个并发读对 50 个不同账户的 50 个读。
- 没有在真实的库上跑：行锁之间谁等谁是照 SQL 与 PostgreSQL 的锁相容表读的；探针 B 的 4 毫秒是假设的数，可信的只是两格之间的比例。
- 另读了模块缓存里 River v0.47.0 的 `client.go:45-54`、`:497-535`、`internal/jobexecutor/job_executor.go:455-478`、`internal/maintenance/job_rescuer.go:30-31`，核 S15-03 的默认值。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S15-01 | 成立（三处说法要改，见下） | 重要 | 跑 + 读 | 七个读的走法、没有期限、池与认证和 River 共用，逐条读过都对，上游没有挡；后果有界、自己恢复，触发少见，级别靠的是波及整个实例与修法跨四个模块，不是频率；与 S06-01 并案只算一条 |
| S15-02 | 成立 | 一般 | 跑 + 读 | `w.tx` 无期限、六处对外的接线、嵌套不生效都属实；“等到请求期限”本身有 M3 与 M7 的明文裁定，没有裁定的是到期答 500 与用在高频的写上 |
| S15-03 | 成立（两处裁定核对要更正） | 一般 | 读（River 源码与 17 种任务逐个对） | 默认值、11 种只有 INFO、去重与不去重的两种坏法都属实；第 ④ 点是 `README.md:450` 已写明的行为，逐项目任务没有期限已在 `M6-closeout.md:419` 登记 |
| S15-04 | 成立 | 一般 | 读 | 池的回归只有工作项的写与不取锁的读；别的看池的测试都是“连接放回”与单次请求的规模，盖不到 |

### S15-01

**先从代码自己推的结果，与审查者一致的部分。**

- 七个读都是先 `WithinTx`（`platform/postgres/tx.go:127` 取连接）、第一条语句取调用者的账户行：`identity/app/get_me.go:29-30`，`workspace/app/list_workspaces.go:41-45`、`get_workspace.go:43-47`、`list_members.go:53-57`，`project/app/image_read_locks.go:32-46`（经 `list_projects.go:46-47`、`get_project.go:47-48`），`asset/app/access.go:76-77`；锁是 `identity/adapter/postgres/queries/users.sql:24-33` 的 `FOR NO KEY UPDATE`，经 `identity/provide.go:84-87` 给别的模块。工作区的三个读锁的是**全部**候选工作区（`workspace/app/image_reads.go:32-39` 不看有没有图片）。
- 前六个用的事务是 `bootstrap/app.go:226` 的 `postgres.NewTxManager(pool, cfg.Database.CommitTimeout)`，没有 `LockTimeout`；连接一侧也没有全局的期限（`platform/postgres/pool.go:35-36` 只设 `jit` 与 `plan_cache_mode`，全仓库的 `lock_timeout` 只有 `tx.go:101` 一处）。
- 不进闸门、取项目行共享锁的写属实：`navigation/app/recent_locks.go:85-98`、`favorite_locks.go:172-186`、`project/app/lock.go:174-193`、`issue/app/lock_draft.go:130-157`。最近访问没有节流，打开一个工作项或进一个项目就发一次（`web/apps/web/core/components/recent-visits/use-record-visit.ts:18-24`、`app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout.tsx:85`）。
- “持着工作区 N 等项目 N”属实：`project/app/cascade.go:46-52`、`:63-75` 与 `queries/cascade.sql:38-49`、`:59-71`，都在调用方的工作区 `FOR NO KEY UPDATE` 之下、用无期限的 `w.tx`。
- 池是请求、认证与任务共用的：每个带令牌的请求先读一次会话（`identity/app/authenticate.go:72`），River 用同一个池（`bootstrap/app_serve.go:39`），`/readyz` 是 `pool.Ping`（`:82`）。等连接到期的请求得到的是 `context deadline exceeded`，`platform/httpserver/apierrors.go:186-196` 只把“请求已取消的 `context.Canceled`”单列，期限到走默认分支：ERROR 加 500。

**试过的推翻，都没有成。**

1. 上游有没有挡：没有。限流只有令牌桶（`configs/config.yaml:67`，按凭证 `identity/adapter/authn/authenticator.go:44-47`），没有按凭证或全局的在途上限；闸门只管到工作项、规划、资产与项目的 Get、List、Update，工作区的三个读与 `GET /me` 不经任何闸门。
2. 会不会死锁或者停下来不恢复：不会，这一点比“占满”要紧，审查者第 6 节第 3 条的结论我抽查了：`gen.New(s.pool)` 的三十来处全在各模块的 `purge.go`、`webhook/adapter/postgres/logs.go:82` 与 audit 的 store，没有一处在事务里调；持锁者在自己的连接上做完，提交不再向池要连接。所以后果是“停到持锁者提交为止”，有界：请求触发的持锁者至多 15 秒，任务触发的至多 River 的 1 分钟。
3. 裁定：`M5-files/specs/P2-access.md:66-72`、`P4-image-access.md:80-94` 是明文裁定（“所有签发读取都使用短写事务……不能把 readonly snapshot 当成可线性签发的替代”），代价一栏记的是“多锁批次代价明确记入 1000 引用实测”，是单次请求的；`M7-collaboration/specs/P1b-notification-core.md:127`（R12）算的是“这一轮期间该项目的写答 503”。两边都没有算池。新理由成立。

**要改的三处说法。**

1. **探针里“其中 6 个只是在等自己的账户行”不能当作放大的证据。** 那个探针的三个读（工作区详情、工作区列表、成员列表）每一个都要取被持有的那一行工作区的共享锁，没有账户行它们照样各占一个连接等在工作区行上，10 个还是 10 个。账户行真正多出来的，是把等待带到**不碰被持有行**的读上。我的探针 A 核的是这一点：alice 是被持有的工作区 W 与空闲的工作区 X 的成员，她的工作区列表等在 W 上之后，她对 X 的详情与成员列表也各占一个连接等在账户行上（`open transactions=3, waiting for W's row=1, waiting for her account row=2`），一直等到列表的请求到期才走；只在 X 里的 bob 读 X 立即返回。所以放大是真的，范围是“被挡住的人的 `GET /me`、别的工作区的读、文件内容”，不是探针里那 6 个。
2. **“写闸门‘一个项目至多占 K 个连接’的保证已不成立”说重了。** `README.md:448` 与 `v0-design.md:253` 的原话是“一个项目上的**工作项的写**至多占 K 个连接”，字面今天仍成立；M3 的项目管理类的写从来不进闸门，`v0-design.md:251` 当时就写了“饥饿在这些较少的路径上仍在”。不再成立的是它的推论（“同时热的项目少于 5 个时，别的项目的读写不排在这些写后面”）：M5 让被挡住的读带着同一账户的其余读一起占连接，M7 加了每次打开页面都发、不进闸门、没有期限的共享锁。文档要改的是这半句的范围。
3. **触发二在一个凭证的额度之内只是亚秒级的排队，不是“占满池”那种后果。** 探针 B（模型，4 毫秒是假设）：同一账户并发 50 个取锁的读，另一个调用者等连接约 190 毫秒；换成 50 个不同的账户是 22–27 毫秒。也就是一个账户的一阵读把整个实例的吞吐压到一个连接的量，持续“个数乘单次耗时”这么久；突发额度 200、每秒补 20，单凭证撑不出更长的停顿。单看这一条是“一般”（S04-01 就定在一般）。它的上界在别处，读出来的，没有跑：限流按凭证计、账户行按账户锁，而个人访问令牌的个数没有上限（`identity/app/create_api_token.go:47-84` 不计数），同一账户的 N 把令牌的突发与持续额度都叠在同一行上。限流按凭证是 M2 设计 3.10 的裁定，这里只作为选乙 ①（读改取共享锁）时该知道的事记下，不另立一条。

**级别。** 试过降为“一般”，没有降，理由如下，供主控裁量：

- 降级的理由：触发一要两件事同时有——一把父行锁被持有到秒级（照 R12 的实测是上万行的一轮；同量级的删除迭代、子树、工作区），加上这段时间里十来个等它的请求；平时每次持锁只有几毫秒，频率没有人量过。后果有界、自己恢复，持锁不到 15 秒时别的请求只是慢、不出错（出错的是 S06-01 那条路上的项目列表 503），不丢数据。触发二见上，单看是“一般”。
- 不降的理由：波及面是整个实例而不是一个项目或一个工作区，认证、River、`/readyz` 都在同一个池上；这正是 M4 当作架构问题 11、专门加闸门去挡的形状，M5 与 M7 从旁边把它放了回来，而给运维的容量说法（`README.md:448`）还照 M4 写着。占满不需要很多人：探针里是 4 个人各 3 个取锁的读，网页一次载入对同一账户并发的取锁的读就有两三个（`web/apps/web/core/layouts/auth-layout/use-workspace-fetch.ts:41-48` 的成员与项目，加上工作区列表与 `/me` 的重取）。修法不是顺手的：甲要重开 M5 的合同，乙要四个模块一起改，放在“一般”会被当成顺手项。它的一个组成部分 S06-01 已独立复核为重要。
- 结论：**重要，把握中**，与审查者相同；它站得住靠的是波及面与结构，不是出现的频率。与 S06-01 是同一根因在闸门一侧与池一侧的两面，主控并案时只算一条“重要”，不要算两条。

### S15-02

- `w.tx` 的类型是 `*postgres.TxManager`（`bootstrap/app.go:109`），全包用它的 8 处：对外的六处 `app_modules.go:102`（`MarkTx`）、`:108`、`:125`、`:139`、`:152`、`:168`，加上 asset 的任务（`:200`）与物理清理（`app_ports.go:54`）。“六处接线”数得对。
- 嵌套不生效从 `platform/postgres/tx.go:124-126` 直接读得出（`ctx` 里已有事务就原样调 `fn`，不看本管理器的选项），探针 B 重跑一致。
- 到期答 500 属实，见 S15-01 里 `apierrors.go:186-196` 的那一段。
- **裁定比审查者写的多两处，方向相同、不改结论。** `M3-workspace-project/M3-design.md:253` 明文接受“工作区一级的写……一直等到它的请求期限”；`M7-collaboration/specs/P3d-recents.md:83` 明文写“用 `Deps.Tx`（无锁期限……DP-18）”。所以“没有等锁的上限”本身是有裁定的选择，不是疏漏；没有裁定的是三件：到期答的是 500 而不是 503、M7 把它用在每次打开页面都发的写上、等的时候占着连接。定“一般”合适，不该更高。
- 代价照它说的场景数了一遍：期限本身只改 `app.go:226` 一处就对六个模块生效，但同一个管理器还接着 asset 的任务与物理清理，所以要先把请求用的与任务用的分开；55P03 换成 503 要在六处接线各包一层（或另立一个包好的管理器）；契约一侧，用脚本按 `x-problem-codes` 数，project、workspace、navigation、webhook 四个模块今天声明 `server_busy` 的操作是 3、0、0、0 个（project 的三个是 `listProjects`、`getProject`、`updateProject`），要补的写操作 17、12、8、5 共 42 个。“接线小，契约与各模块的 503 测试是主要的量”属实。

### S15-03

- 默认值逐项对上：`platform/jobs/jobs.go:78-86` 只给了 `Logger`、`Queues`、`Workers`、`PeriodicJobs`、`SoftStopTimeout`；River 的 `JobTimeoutDefault` 1 分钟（`client.go:53`）、救回默认 1 小时（`client.go:497-502`、`job_rescuer.go:30`）、出错、用尽与 panic 都是 `InfoContext`（`job_executor.go:469-475`）。
- 17 种的表用脚本对了每个 worker 文件里有没有日志、`Timeout`、`MaxAttempts`、`UniqueOpts`，与表一致。自己记日志的是四个 `delete_rows`、`notification.fanout`、`cleanup.expire_logs` 共 6 种；其余 11 种的 worker 与它们的用例（`shared/each_project.go`、`issue/app/auto_archive.go`、`trim_versions.go`、`crawl_link.go`、`planning/app/freeze_cycles.go`、`bootstrap/purge.go`）里都没有日志。第 ① 点属实。
- 第 ② 点属实：`asset/adapter/river/jobs.go:13`、`bootstrap/purge_worker.go:59-69` 的 `ByState` 都含 `retryable`、没有 `MaxAttempts`，对照 `expire_logs.go:158-176` 已为同一理由改成只试一次。它与 S03-01、S12-02 是同一件事，主控不要重复计。
- 第 ③ 点算过：Σn⁴（n 从 1 到 24）是 1763020 秒，约 20.4 天、490 小时，每小时一份即稳态约 490 份，属实。五种里最密的是审查者没有点出的 `webhook.relink`（10 秒一份，`webhook/adapter/river/relink.go:56`）：同样持续失败时稳态约 17.6 万份在重试。它要“补链的语句一直失败而别的都正常”才出现（比如迁移后漏跑 `deploy/runtime-grants.sql`），任务幂等，修好之后自己清掉，不改级别。
- **第 ④ 点的机制属实，但裁定核对有两处不对。**
  1. 它是已经成文的行为：`README.md:450`（“停机”一条）写着“正在运行的任务留在 `running`，River 在它开始运行 1 小时后才把它当作卡住的任务重新排入重试”。第 5 节“缺的”第 4 条说“也没有写进 README 的‘停机’一条”不对。README 说的是宽限期不够被 SIGKILL，OOM 与掉电走的是同一条路。新的只有“把救回的期限调短”这个建议（最长的任务是预算加 5 秒，调到几分钟可行）与两个具体的后果（通知晚一小时、删除停一小时）。
  2. “搜 `JobTimeout` 没有相关的裁定或已登记的遗留”不对：`M8-open-release/handoffs/M6-closeout.md:419`（re-79 m5）登记了“`FreezeCyclesWorker` 没有自己的 `Timeout`，nerve 的 River 配置也没设 `JobTimeout`，取默认 1 分钟……M8 的规模评估一并决定是否给它设自己的 `Timeout`”。第 ③ 点末尾“逐个项目走的三种没有自己的期限”里，冻结这一种是已登记的遗留，自动归档与版本保留是同形的、没有登记。
- 级别“一般”合适。类别记“缺陷”偏重：① 是可观测性，②③ 是策略不一致，④ 是成文的行为；任务都幂等，没有丢数据的路。改法收在 `platform/jobs` 一处是对的。

### S15-04

- `bootstrap/issue_pool_test.go:194-266` 读过：负载是 200 个 `PATCH /issues/{id}`，探针是两个 `GET /issues/{id}`；`newPoolWorld`、`poolReadBound` 全包只在这一个文件里（grep）。`asset_image_auth_test.go:72-104` 断言的确是项目的 get、list、update 卡在库里时，同项目的 `PATCH` 与文件内容答 503 `server_busy`、`Retry-After: 1`。
- 找过别的测试会不会盖住：`bootstrap` 里看 `AcquiredConns` 的二十来处都是“取消或出错之后连接放回”（断言回到 0）；`asset_image_capacity_test.go`、`asset_attachment_capacity_test.go` 量的是单次请求的规模；`notification_backlog_scale_test.go` 用生产的池与 worker 数，但探针仍是 M4 的那一对（`PATCH` 与 `GET` 工作项）。没有一条把取锁的读或不进闸门的写放进池的负载或探针。属实。
- 代价照它说的场景数：照甲改时要先动的不止它点的那一条，还有把“读在账户锁下复查凭证”钉成性质的 `asset_image_credentials_test.go:20-22`（`TestImageCredentialRace`）这一类；它们本来就该随合同改。数量上审查者说少了，不影响结论与级别。

### 补充发现

没有撞见审查者漏掉的“阻塞”或“重要”。S15-01 里“一个账户多把令牌叠在同一行账户锁上”是同一根因的上界，已并在 S15-01 的第 3 处说法里，不另编号。
