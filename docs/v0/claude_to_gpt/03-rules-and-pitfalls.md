# 03 规矩和坑

## 1. 负责人的纪律
原话：

> 局部问题调整，优化，加固自行决策，不用停下来，只需要符合 SOLID ，不要打补丁 乱接线，根因解决问题 就 OK。 但是如果遇见 架构级问题，比如架构回归 ，或者跨模块协同调整 ，或者 意料之外的 高风险发现，那么就停下来 ，用大白话汇总上报问题 和 你的建议方案 ， 等我决策

**怎么做**：
- 局部的决定写进台账和评审记录第 3 节：结论、理由、错了的代价。
- 要上报时：先提交已完成的工作；用大白话一条条说问题、可选的方案和推荐；然后停下，不再往下做。
- 负责人的决策点和已批准的架构问题（设计第 10、11 节，17.4）不重开。
- 负责人习惯用中文交流。

## 2. 代码标准和产品原则
**后端（Go）**：
- 严格 SOLID。每个包职责清楚，依赖只在一个组合根（`server/internal/bootstrap`）里接线。
- 端口由使用它的一方声明，小接口。
- 模块之间不互相 import，不跨模块 JOIN；模块的 SQL 只经 sqlc，模块的 SQL 里没有 `SET`。
- 没有上帝文件（文件约 400 行以内，plan 的 Global Constraints 写明例外），没有循环依赖，没有全局可变状态，没有 `init()`，没有 `utils`、`common`、`helpers` 一类的包。
- 不过度设计：不做 CQRS、事件溯源，不用依赖注入框架。
- 端口的错误原样返回，不吞掉、不当成空。
- 角色按集合判定，不比较级别的大小。

**前端**：
- 实体类型直接用 OpenAPI 生成的类型，store 直接消费我们的接口的形状，不加把我们的接口翻译成 Plane 旧类型的层，不留兼容代码。

**删干净**：
- 砍掉的功能连同路由、组件、store、service、类型、常量、翻译键、不再用的依赖一起删除。
- 不用开关、桩或返回空的 service 藏起来。
- 没有使用者的代码不留。

**产品**：
- 不区分人和代理，不要提"代理账户"或人机标志。
- 保留的功能照 Plane 一比一（含表结构），先读 `plane/` 的实现再写。
- 和 Plane 不同的地方登记进 [plane-diff.md](../plane-diff.md)。

## 3. 硬规则
- **只读**：`plane/` 和 `refer/` 不改，也不在里面跑 git。
- **容器**：
  - `make test`、`make e2e` 用自己的 testcontainers；一次只跑一个套件；
  - 不停、不重建、不重启已有的容器，也不动 Docker Desktop；
  - 开发库 `nerve-dev-db-1` 是 Exited，别动它，不跑 `make dev-db-down`、`make dev-db-reset`；
  - 别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`nervewiki-*`、`e2e-postgres`、`e2e-redis-app` 等）、别的会话的 testcontainers、遗留的 `Created` 状态的 testcontainers 都不动；
  - 自己起的临时容器用可识别的名字，用完删掉。
- **安装**：
  - 不做全局安装，不 `corepack enable`；
  - 不加设计没有点名的 Go 模块或 npm 包，需要就上报；
  - 不给副本的 `node_modules` 建符号链接，用仓库自己的安装命令。
- **git**：
  - 主项目目录 HEAD 始终保持 `main`；开发分支用 worktree，Codex 路径为 `.codex/worktress/<分支>/`，不在主目录切开发分支；
  - 提交说明按负责人最新 AGENTS 使用详细中文；推送优先用系统 `/usr/bin/git`，不从钥匙串或其他位置提取凭据；
  - 不用 `stash`、`clean`、`reset --hard`（工作树之间共享 stash，别的会话可能在用）；
  - 需要完整 SHA 时用 `git rev-parse` 取，不手工补全；
  - 合并见 [02](02-method.md) 第 8 步。
- **持续集成和凭据**：
  - 本环境已装 `gh`（M8/P1a 起以它取 CI 的作业与日志）：核对准确 SHA、run/job 身份与结论、读日志用它的只读调用（`gh run view`、`gh api`）；它用不了时用公开 metadata；
  - 负责人已授权使用本机已登录 GitHub 的浏览器；需要详细日志、产物（如 Playwright 报告）或重跑时，直接通过该浏览器 UI 读取或操作，不因没有 `gh` 就转交负责人；
  - 不从钥匙串、浏览器或其他位置提取 cookies、token 等凭据；仅在浏览器未登录、账号无权限，或无法访问、操作所需内容时请求负责人协助；
  - 浏览器授权不扩大为合并授权，main 集成仍另获负责人明确授权。
- **用户的邮箱**只用来识别身份，不发到任何服务。

## 4. M4 的技术不变式（每个 Phase 都要守住）
**加锁的路**（设计 3.5，D1 = B）。普通工作项的每个写都经 `issue/app/lock.go` 的 `Locks.run`，按这个次序：
1. 不加锁读工作项（写指名它时）；
2. 预检：经 `Locks.decide` 回答判定会给的每个 404/403，不取锁、不开事务、不进闸门；访客规则的 404 在任何 403 之前；
3. 这个写到达的每个项目的写闸门：按 `id` 升序、一次全部取得（`Keyed.Enter(ctx, keys...)`）；等闸门时不持有连接和数据库锁；失败时放回取得的每个位置；事务结束后离开；
4. 开事务，项目行 `FOR NO KEY UPDATE`：一个项目用 `Lock`，多个用 `LockMany`（一条语句，`id` 次序）；从不锁工作区行；
5. 在锁下重读；
6. 在锁下再判定（以这次为准）；
7. 按裁定的次序拒绝（已归档的项目 → 已归档的工作项 → 无改动），然后是相关的检查，全部问题在一个 422 里；
8. 在最后一把锁之后读时钟；
9. 写：这个请求写的每一行同一个时刻、同一个写者。

P3 加了这条路的两种形式，不是第二条路：
- `lock_across.go`（加关联）：调用者看不到的另一端不到达，它的项目不进闸门、不加锁，拒绝与不存在的相同；
- `lock_either.go`（删除关联）：先判定 `issue_id` 一端，被拒绝时再判定另一端，预检通过之后两个项目都进闸门、都加锁。

M7/P1a 的手动关注、取消关注是写明理由的例外：编排是 `Locks.share`（`lock_share.go`，与 `Locks.run`、`DraftLocks.run` 并列，不在用例里写近似副本），不进写闸门、不取项目锁——不加锁地预检（拒绝在那里答、不开事务），事务里以 `FOR SHARE` 锁住工作项行（已删除 404），在锁住的行上再判定，再只写关注行；它的锁下判定不与成员关系的变更串行，安全的理由（撤权留下的行与“自动关注后被移出”同一状态，通知发送时复核，列表按成员关系过滤）与锁序不变式（每个写关注行的路径都先锁工作项行）见 [M7 P1a spec](../M7-collaboration/specs/P1a-subscriptions-events.md) §2.4，以后写关注行的新路径必须守它。

M7/P1c 的通知的两个写（单条修改、全部已读）也是例外：通知是收件人自己的行，不决定别的写的判定，两个写都不进写闸门、不取工作项与项目的锁，只锁通知行。`notifications` 各个写者的锁序（以后写它的新路径必须守）：分发只插入；工作项删除在原事务里逐个工作项按 id 升序软删它的通知（子树逐个，整体不是全局升序）；项目删除的分批按 id 升序；单条修改锁一行，带 `database.lock_timeout`，超时 503；全部已读 `FOR NO KEY UPDATE SKIP LOCKED`、从不等待通知行（等待会与子树删除成环）；它的批也在请求的事务里、带同一个期限（2026-12-25 起），通知行之外唯一可能的等待是 `updated_by_id` 外键对账户行的 `KEY SHARE`，今天没有路径与它冲突（没有删除账户行的路径，identity 只取 `FOR NO KEY UPDATE`）——以后若有路径删除账户行或以 `FOR UPDATE` 锁它，要给批加锁期限；清理照 P1b。全部已读的业务时刻在请求开始时读一次，它同时是“只标事件不晚于它的”的界，是“最后一把锁之后读时钟”的登记例外。见 [M7 P1c spec](../M7-collaboration/specs/P1c-notification-api.md) §2.7、R5。

M7/P2a 的收集箱：条目行（`intake_issues` 里未删除且 `status <> 'accepted'` 的）是“在收集箱里”的权威标记，与 Triage 状态按构造等价（不变式测试 `bootstrap/intake_invariant_test.go`）。只有 `GetIssue`、`GetIssues`、`SubIssues` 三条查询的行带 `Intake`，`NavigationIssueRows` 带它的 `status`（M7/P3d R3：最近访问的列出经 issue 的 `NavigationIssues` 问 `InTriage()`），列表与搜索的行不带，不在它们上面调 `InTriage()`。选择性的 Triage 守卫：六个源端写（修改、归档、取消归档、删除、加子工作项的父端、建关联的源端）经 `write.check` 答 409 `issue.in_triage`，在 404、403 之后、上面第 7 步的“已归档的项目 → 已归档的工作项”之前（登记的例外）；链接、评论、表情、关注不拦，另一端沿用 422（`inReach`、关联的另一端）。守卫挂在 `UpdateIssue.Execute` 的 `write.check` 上，不在修改核心 `updateLocked` 里（分诊的接受经它）。以后给工作项加的写，要写明它对在收集箱里的工作项加不加这个守卫。提交与分诊的开关 `intake_view` 只在锁下判，归档先于开关。

M7/P2b 的收集箱：“提交者”就是工作项的创建者，只有一个定义 `Issue.CreatedBy`（访客规则的 `HiddenFrom` 也用它），创建者为空即没有提交者；内容修改的相对规则写在 `write.check` 里，它收到的 `Grant` 就是那一次的判定（`ProjectAdmin`、`ProjectRole`），不要再调一次 Authorizer。修改核心 `IssueUpdate`、删除核心 `IssueRemoval` 各是自己的类型，第三个调用者经它们，不复制编排；工作项修改的源端守卫仍在 `UpdateIssue` 的 `write.check`。有效状态（到期的暂缓算待处理）在列表与计数的 SQL 里按请求读一次的时刻算，回答里按同一时刻 `AsOf`。

M7/P2c 的收集箱资产：工作项宿主的写在工作项在收集箱里时（`inIntake`：`AssetIssue`、写的意图、`InTriage()`）按 `intake.update` 判定，`Locks.seeChoosing` 读一次工作项后选动作；提交者规则 `refuseNonSubmitter` 与内容修改共用；锁下复用 `refuseIntakeOff`、`CheckOpen`，开关与时段不进 `Inspect`，评论宿主与读不受影响。以后给收集箱里的工作项加新的写，照这一套判定。

M7/P3d 的最近访问：记录（`recordRecentVisit`）不是工作项的写，不进写闸门、不取项目的 N 锁、不加 Triage 守卫（收集箱里的条目能记），编排是 navigation 的 `RecentVisitLocks`：工作区 `FOR SHARE` → 目标所在项目 `FOR SHARE`（与工作项每条删除路径整个事务持的项目 N、项目与工作区的删除、成员变更串行，不锁工作项行）→ 锁下重读地点与可见、重判 → 本人与这个工作区的事务级咨询锁（存储的 `LockRecentVisits`，键的公式只在这条 SQL 里）→ 读一次时钟 → upsert → 裁剪。不变式：持咨询锁的事务从不等行锁——upsert 撞的只能是本人对这个目标的未删行（同一人的别的记录被咨询锁挡住，这个工作项的连带被本事务的项目 S 挡住，项目的任务只在项目删除之后跑），裁剪 `SKIP LOCKED`，唯一可能的等待是外键对账户行的 `KEY SHARE`，今天没有路径与它冲突（同上）；所以等咨询锁的人等的是一个不会再等的人。`user_recent_visits` 各个写者的锁序（以后写它的新路径必须守）：记录的 upsert 只碰本人对这个目标的一行；记录的裁剪对本人在这个工作区第 20 条之后的未删行按 `id` `FOR UPDATE SKIP LOCKED`、物理删，从不等；工作项删除的连带在发布者的事务里（持项目 N）逐个工作项按 `id` 升序 `FOR NO KEY UPDATE` 软删所有人的行（子树逐个，整体不是全局升序），可能等裁剪锁住的行；项目删除的任务（`navigation.delete_rows` 的第三步）按 `id` 升序分批，只动未删的行；60 天清理只删已删的行，与上面几个的行不相交。裁剪必须 `SKIP LOCKED`：本人第 20 条之后有两条以上的行（回滚留下的瞬时行累积时）分属同一子树的两个工作项、行的 `id` 次序与子树的次序相反时，按 `id` 等待的裁剪锁住一条、等另一条，连带锁住另一条、等这一条，40P01；只多一条时等待不成环，但会让持着两把 S 与咨询锁的记录挂在慢的删除后面。不是经别的项目的锁成环：删除先取齐项目锁、做完行步骤才逐个发 `issue.deleted`，拿到访问行之后不再等任何项目。见 [M7 P3d spec](../M7-collaboration/specs/P3d-recents.md) §2.8、R9。

P8 草稿已按设计3.5的既定形式补齐：`DraftLocks`组合上述`Locks`并复用授权、闸门与写事务，不在各用例另接一套。保存/修改/删除为工作区S → 旧新项目S（去重升序）→ 草稿U；发布先在无连接、无锁时进入项目闸门，再工作区S → 项目N → 草稿U。等待后重读、权限重判、全部锁后读时钟照旧，普通工作项写仍不取工作区锁。具体端口见[P8 spec](../M4-issue-core/specs/P8-drafts-search.md)，T7真实PID/交错16/17、T15 race五遍及首次整审证据见[P8 review](../M4-issue-core/reviews/P8-drafts-search-review.md)；文档a65e8605已独评Approved/D1 ADDRESSED（task-16-review.md）；最终分支 `cde70d9735994cb6a579e0b800469f32631e9981` 的CI通过后，已授权 `--no-ff` 合并为main `6b9d08d4821f1423c7bb9795557727c206b7880f`，[main CI 40520609987](https://github.com/open-nerve/NerveProject/actions/runs/40520609987)三任务全绿。1,598文件、37,552,117字节及1空目录归档核验后，P8本地/远端分支与worktree已正常清理；原件新根和清理后哈希核验见[P8 review §9](../M4-issue-core/reviews/P8-drafts-search-review.md#9-授权合并main-ci-与归档清理2026-10-27)。

另外：
- 503 `server_busy`（`Retry-After: 1`）只在 `bootstrap/gate.go` 映射，每个工作项的写都声明它。
- 新的写使用相应的集中编排，不在用例里写近似副本，不放宽架构守卫。

**访客规则**（设计 3.4、6.7）：
- 访客看不到的工作项，在每个指名它的操作上回答 404，从不 403；与不存在的**逐值**相同（码、体、头、数目、次序、422 的位置都不透露）。
- 判定只有一个谓词 `domain.Issue.HiddenFrom`，不复制"创建者 ≠ 调用者"。
- 登记的例外（M7/P1c R2）：通知的列表、未读数、全部已读三条 SQL 要在 SQL 里分页与计数，按各项目 `OwnOnly` 加 `issue_created_by_id = 调用者`（M4 设计 3.4 列表与搜索的同一写法，创建者未知时不选中），由六格等价测试（`bootstrap/notification_guest_rule_sql_test.go`）钉在经 issue 交出的 `HiddenFrom` 上；单条修改不写这一份，经 `GuestRule` 端口。
- 列表和计数只算调用者在各项目里能看到的：`sub_issues_count`、`listSubIssues`、`listIssueRelations`、内嵌的 `Issue`。
- 回答里不指名看不到的工作项：`seen` 把看不到的父工作项的 `parent_id` 回答为 `null`。
- 负责人裁定 A（2026-10-24）：修改时 patch 里的父工作项与"调用者看到的父工作项"比较，看不到的当前父工作项算作没有。
- 管理员兼访客：在项目里是访客的工作区管理员通过项目的规则；`guest_view_all_features=false` 时 `OwnOnly` 仍为真，设为 true 时 `OwnOnly=false`。是否隐藏统一依返回的 Grant 和 `Issue.HiddenFrom`，不能从访客角色直接断言只看自己。"访客不能 X"的句子对他往往不成立，要写清。
- P4 起每个读动态、评论、表情、描述版本的操作都要套用它；动态里按标识指名别的工作项的行（第 5、20–23 行）也要过滤。

**M3 的约定**（M3 设计 3.6）：
- 约定五：批量写的行按 `id` 先锁；关联行的例外见 P3 spec §3 第 4 条。
- 约定七：几个项目在一条语句里、按 `id` 一次锁住。
- 全局的表序。
- 一次改动一个时刻。
- 按目录驱动的删除测试，没有豁免。

**设计第 12 节的约束**（每个 Phase 都适用）：
1. 故事的前置数据经接口准备，不写 SQL。
2. 每段约 16 个 Task、每个约 1,500 行 plan 以内。
3. 评审敏感的内容不放在同一段。
4. 新的错误码在同一个 Task 里加文案：`web/apps/web/core/lib/error-messages.ts` 的 `PROBLEM_MESSAGES`，以及 `en`、`zh-CN` 两份 `errors.json`，然后跑 `make test-web`。
5. 字段随它的数据进入接口。
6. 每段开始的提交改关键词守卫的 phase。
7. 故事随 Phase 长大。
8. 给工作项加表的段，同时延伸三处：`deleteIssue` 的连带、删除的语句（`issue/adapter/postgres/delete_rows.go`）、e2e 的 `furnishIssueRows`。

## 5. 反复出现的坑（P1a–P3 的评审几乎每个 Task 都抓到）
**测试数据分不出性质**。数据要包含变异会错放进来的那一行、会错排出来的那个次序：
- id 不总是升序，调用者不总是最小的；
- 次序是性质时不能只比相等；
- 创建者不是删除者；
- 要证明"只有这一个"时准备两个；
- 父子要两层以上；
- 关联要两个方向、每种存储的类型；
- 项目对要两种 `id` 次序；
- 拒绝的次序要在两个交叉方向上都钉住；
- 加 issue 的操作时，按目录驱动的守卫一起补（M7/P2a 检查点 1 漏了一个）：权限矩阵、写锁表、删除窗口 `deletionWindowCases`（遍历它的 `issue_null_creator_test.go` 随之跟进）、逐码的处理器测试；红窗口的清单按 `contract.Operations()` 的使用者找全。
- 锁检查的测试在每次持表锁或行锁之前 `waitForFanouts`（R10）：分发先 `FOR SHARE` 工作项行、有收件人时再插入（外键 `FOR KEY SHARE` 工作区与项目），与 `LOCK TABLE workspaces … issues` 的次序相反，会死锁（M7/P2a 检查点 1 的 CI）。
- 造好数据后扣锁、写墓碑再断言的测试，先 `waitForStartupRuns`：应用一启动就跑的周期任务（资产清理等，River 随机延迟插入）会落进测试的窗口，改写资产或排在屏障后占住测试应用 4 个连接里的一个（M7/P2a 最终候选与最终 CI 各一次）。等真实周期任务出现的窗口要盖住首次插入的延迟：River 选主后依次启动六个维护服务、各自随机睡 0–1 秒，首次周期插入最晚约 6 秒，先 `waitForStartupRuns` 再只等每个周期的节奏（M4 的 `TestPublishSnapshotIgnoresPeriodicProgress` 在 5 秒窗口里超时一次，M7 分路段）；扣锁时间没有上界的测试，任务的等锁时限放宽到长过扣锁（`barriersOutlasted`）。
- 生成的网页客户端按路由决定数组参数怎么发（`web/packages/api-client/src/index.ts` 的 `csvListPaths` 与 `csvKeys`）：新的列表若用逗号分隔的多值参数，要把路由与参数加进去，否则客户端发重复参数、服务端答 422（M7/P2b T9，`client.test.mjs` 按契约钉住）。
- 契约里加操作，生成的服务端接口（`StrictServerInterface`）要求处理器，契约与处理器放在同一个 Task；抽一个核心先单独提交纯搬移（断言不改，只为编译改构造处），再加新的调用者（M7/P2b T2、T7）。
- bootstrap 的顶层测试按名字的哈希固定分路（算法在 `tools/go-test-shard.sh` 开头，`printf %s 名字 | cksum` 可查一个名字的桶）：加一个顶层名不让别的测试换路，一路的增量就是落在这一路的新测试（第 0 路还有 bootstrap 以外的包）。不靠改名调路。Go 不把并行子测试的时间算进父测试（`TestPermissionMatrix` 报告 2 秒、持续集成上约 85 秒），按报告的时间估一路的重量会漏掉它们（M7 分路段）。
- 规模测试先写下可判定的通过线（度量、规模、配对的场景、比值与绝对值），再测；场景的数据不能为空（请求的人要在一部分行上是负责人、关注者），种子的统计（`n_distinct`）要与要复现的情形一致（M7/P3a T7、泳道插入段）。
- 列表次序的同值打破（`ORDER BY created_at DESC, id DESC` 的 `id`）在小表上测不出来：部分索引本身已按 `id` 排，去掉打破的变异照样通过。存储测试在事务里关掉索引扫描再读一遍，组合测试先 `ANALYZE` 再测，并留一条“不 `ANALYZE` 时变异存活”的对照（M7/P3b T6、T11）。
- 锁下的重判有两层（容器的 `FOR SHARE` 读不到，`Authorize` 也看已删）时，只去掉一层的变异是等价的；变异要两层一起去掉，并留下只去一层的对照（M7/P3b T12）。
- 锁下重判的层数按真实的 app 数，不按用例的假实现数：项目删除在 SQL 里两处看 `deleted_at`（项目的 `FOR SHARE`、`NavigationTargets`），锁下的可见又经 `Readable`（只读未删的项目），两处一起去的变异在组合测试里存活，三层一起去才杀；两层的杀法在用例的单测（M7/P3d T7、T13）。
- 部分唯一索引上的 `INSERT … ON CONFLICT (列) WHERE 谓词` 要求写出的谓词推得出索引的谓词：索引多一个条件（如 `AND entity_identifier IS NOT NULL`）就推断不到，答 42P10。空值在唯一索引里本不相撞，不必为它加谓词（M7/P3c T3a）。
- 反过来，写出的谓词比索引的强（多一个 `AND` 条件）仍推得出同一条索引、冲突判定不变，这样的变异是等价的；42P10 只来自推不出的写法（去掉谓词、用 `OR` 放宽），变异表照这个方向写（M7/P3d T5）。
- 同一张表里有父与子两类行（文件夹与它里面的收藏）时，多行加锁要一个全序：父类先于子类、同类按 `id` 升序。“一条按 `id` 排序的语句同时锁本行与它的父”在子行 `id` 小于父时，与“先锁父、再锁子”的删父成环（M7/P3c，re-91 I2；交错测试在真实库上约 1 秒后答 500）。
- 运行角色的清理守卫数的是“运行角色之外的 DELETE”：外键 `CASCADE` 由表的主人执行，父先于子被清时子行的物理删除会记成运行角色之外。夹具让子行早于父（逐行清），不为它加豁免（M7/P3c T3a）。
- bootstrap 里等咨询锁（应用在跑）：持有者在自己的事务里经存储的方法取锁，用 `pgtest.WaitForStatementLockWaitBehind`（持有者的连接、语句名）等到排在它后面的后端，再由请求探针 `readRequestLock` 认出是这个请求自己的等待。`pgtest.WaitForLockWait` 数库里任何等锁的后端（River 任务也算），只适合没有应用在跑的存储测试；`requestBlocked` 只认行与表的等待（M7/P3d T10，re-92 I1）。
- e2e 的删除目录按表计数：表里有一行随父删就过，夹具多造的第二种行（项目的访问之外，工作项的访问）去掉时变异存活。它的价值由“删除只删一种行”的变异证明：两种行都在时失败，只剩一种时存活（M7/P3d T11）。
- 访客与成员、自己的与别人的、管理员兼访客、已归档与否、已删除与否都要有。

**其他测试的坑**：
- **只在单元一层的理由常常是假的**：组合测试的每个请求都经 `call`，它的 `CheckResponse` 按契约的 `x-problem-codes` 跑 `checkProblemCode`，契约的变异在组合一层就会失败。说"只能在单元一层"之前，先在更高的层跑一遍。
- **时间**：
  - 等待按条件、有会失败的期限，不用固定的 sleep 同步任何东西；
  - 时间的断言要在慢的、负载高的、`-race` 下的机器上也成立：下界来自不会提前触发的期限，上界放在对与错的行为之间。
- **锁等待**：新测试用 `postgres.LockNotAvailable` 和 `pgtest` 的帮手（含 `pgtest.RowWaits`），不手写 `55P03` 的判断。
- **复制的测试帮手**：扩展已有的，不重写。每种动态行的形状只有一个构造者。已有的帮手：
  - `bootstrap`（分散在几个 `_test.go` 文件里，用 grep 找定义）：`issueWorld` 和它的 `newWorkItem`、`newWorkItemIn`、`makeMember`，`workItemStamps`、`activityBy`、`idArray`、`names`、`createdProject`/`createdProjectFrom`、`keyOfRow`、`relating`、`subIssueIDs`、`listIn`；交错的 `itemWrite`、`wroteNothing`、`serializeOnTable`、`serializeAt`、`inBothOrdersAt`、`heldTx`、`holding`；矩阵的 `matrixRow.prepare`。
  - `issue/app`：`wantStopped*`、`wantRefusal`/`wantRefused`、`wantActivityRows`、`wantNothingWritten`，假实现的 `lost`/`lose`，`ascending`，`held.own()`，`deleteOver`/`archiveOver`。
  - e2e：`fixtures/assert/issue.ts` 的 `byId`、`activityRow`（`changed`、`parentRow`、`relatedRow`、`unrelatedRow`、`createdFor` 都经它）、`madeBy`、`expectIssueArchival`、`expectRelations`；`assert/catalog.ts` 的 `tablesUnder`、`keysBelow`。

**文档的坑**：
- 句子比代码宽：Go 文档（尤其是哨兵错误的文档）、契约描述、测试的文档、交接的处理结果、plane-diff 的行、设计 5.1 的码列，都要与代码逐句相符。
- 不写面向未来的注释，不写会过时的数目、行号。
- 文档不写代码没有提供的路由。
- 错误里不列出一长串 id：错误覆盖一个列表时写数目。

**plan 的大小**：修复轮约增长 5–10%，切 Task 时留余量。

## 6. 环境的坑
- **Firefox**：早期执行环境没有Firefox，这是历史事实而非永久豁免。P7使用项目内Playwright 1.63缓存，T15准确tested `6e28cc16`完整E2E实测153=151Chromium+2Firefox通过；之后按当次缓存/运行结果记录，不全局安装、不把缺浏览器当性质红。C12/WebKit仍由M4收尾核验。
- **负载**：别的会话常在跑容器。第一次运行时容器起不来、套接字超时、Ryuk 不见了、页面故事 5 秒期望超时，都出现过。Docker 空闲时重跑一次再下结论，结果连同数字记下来。
- **持续集成比本机慢**：e2e 那一步约 5 分钟，本机约 2 分钟。持续集成在 Linux 上，`ControlOrMeta` 是 Ctrl。本机 macOS 上通过，不等于持续集成通过。
- **副本**：在 `git archive` 出来的副本里跑时：
  - S3 会失败（构建没有提交号）；
  - `server/internal/platform/webui/dist/.gitkeep` 和 `i18n/locales` 的链接可能要补回；
  - `gen-check` 跑不了（没有 git），要手工比较生成物。

## 7. 怎么看持续集成

有产品变化的开发检查点先完整本地CI，再推分支；逐Task聚焦/受影响回归继续。现行核验先按Git准确40位SHA查Actions run的head_sha、branch与三个job/步骤终态，保存公开JSON/HTML原件及摘要。分支CI不替代mainCI；main合并须另获授权。T12因浏览器安装耗时后整job取消保留为历史失败，T15准确d2的CI40387396589全绿也不能替代T16最终新HEAD。下列旧脚本只作已有工具导航，使用前核可用性；读公开元数据不需要提取凭据，受限raw日志/产物仍按实际权限处理。
- 公开的 Actions 页面（`https://github.com/open-nerve/NerveProject/actions?query=branch%3Amain`）列出每次运行的标签，形如"failed: Run 340 of CI. Merge M4/P3 …"。
- 本机有现成的脚本（[05](05-local-materials.md)）：
  - `wait-page.sh <分支> '<标题开头>'`：每分钟看一次，直到结束，在后台跑；
  - `ci-labels.sh <分支>`：最近几次的标签；
  - `ci-run-jobs.sh <run id>`、`ci-job.sh <run id> <job id>`：作业和步骤的结论；
  - `ci-annotations.sh <job id>`：注解。
- 标签在约 90 个字符处截断，标题开头要短；开头里的 `(`、`)` 要转义，`'` 写成 `&#x27;`。
- 公开的 API `https://api.github.com/repos/open-nerve/NerveProject/actions/runs/<id>/jobs` 给出步骤的时间和结论，不用凭据。
- 详细日志、Playwright 报告及已授权的重跑，优先通过负责人本机已登录 GitHub 的浏览器 UI 直接处理；保留准确 run/job/attempt 身份及所读结果，不提取 cookies/token 或钥匙串凭据。只有浏览器未登录、无权限，或无法访问、操作所需内容时再请求协助（第3节）；重跑通过不等于查明或修复原失败根因。

## 8. 只属于 Claude 执行环境的规则（Codex 不必照搬）
Claude 的会话有这些额外的限制，都来自它的权限设置，不是项目的要求：
- 每次只跑一条 git 命令、不串联；
- 不用 `cd` 和 `git -C`；
- 路径里不用 shell 变量；
- 循环和 Python 写成脚本文件再跑；
- 用 `git commit-tree` 做合并提交。

它们留下的痕迹是 plan 里的命令都写绝对路径。

## 9. P9交付前证据快照与后续接续（2026-10-28）

P9本机ignored证据已随授权集成归档清理；本节历史收据链接现指向P9 review§14稳定归档入口，原收据名/身份与历史结论保留，不把已清理本机路径当现存文件。

M4/P9实施与终审完成、集成待办；首次整审238文件60363行与d253/e003局部复审、两席文档独评及CORE-1/2修复复审闭环；当前产品e003e96625ba51264d3aeb77729729d53a770103，最终F/准确分支CI/T16文档独评见 [P9 review](../M4-issue-core/reviews/P9-purge-review.md)，最终文档HEAD CI另核，不由产品CI代替。M4总体/后续阶段未完成，本轮不合并。

- 观察锁必须绑定实际请求PID/事务/SQL与blocker，任意表waiter可被trim误满足；tuple链只证明等待可达，持行锁仍核XID实际冲突。测试暂停夹具要在join前释放；FF-CLEAN-1异常次序经控制流独评，未冒称Fatal注入实验。
- purge候选ORDER BY不等于DELETE物理锁序；trim是项目N保护，普通交错无40P01与>60d父CASCADE/迟到软删允许40P01重试分列。预算用monotonic运行时钟、审计用原请求At/By，不因worker重试覆戳。
- NULL creator组合不等于物理删账户；relation任一工作项/项目已删即404，但存活且对调用者不可见的另一端不等于已删。契约/生成说明已随I-D1修复。
- Shell not found为锁定上游已接受fallback时保留原输出，不当未修产品缺陷，也不声称历史镜像缺sh原因查明；实际不ready/失败仍独立核验。
- T12 run40610708261 attempt2与T15 run40623599731各准确SHA三job绿；旧T12 attempt1 W11失败保留，重跑成功不等于根因修复。最终产品/文档HEAD/未来main CI各绑定各的身份。

局部裁定的结论/理由/代价及实际验证范围见P9 review§9；原准备/历史失败不覆写，ignored证据保留至未来授权合并、准确mainCI与归档核验后。M5首个投递命令、M8部署/性能等原责任不变。


**P9最终交付接续（2026-10-28）：** M4/P9实施与终审完成、集成待办。最终文档HEAD及其准确分支CI由主控[交付收据](../M4-issue-core/reviews/P9-purge-review.md#14-授权合并main-ci-与归档清理2026-10-28)记录；该可变指针当前待核，须按准确HEAD核验，不代替未授权的main集成/CI；两席文档独评及CORE-1/2修复复审见[P9 review](../M4-issue-core/reviews/P9-purge-review.md)。M4总体、输入handoff总状态和后续阶段保持开放。


**P9 集成后接续（2026-10-28，当时快照）：** P9已完成：最终369b39a0授权--no-ff合并main `4599a9cfc5be90b2c242977f194157778a5f6ec9`，[main CI 40642368845](https://github.com/open-nerve/NerveProject/actions/runs/40642368845)三任务全绿，3,317个证据文件归档并逐hash核验后，本地/远端分支和worktree已清理。原件新根、manifest及清理后再次核验见[P9 review §14](../M4-issue-core/reviews/P9-purge-review.md#14-授权合并main-ci-与归档清理2026-10-28)。以上“不合并/待授权/待CI”保留为历史时点；当时P10仅准备；后续T1–T8已实施并提交，当前T9/终审与CI接续见[04 §12](04-next-steps.md#12-p10a实施后接续2026-10-28)。M4总体与后续交接仍开放。


P10a最后产品已提交5f7085bce4aa5103a0133fa982847d274efa6e47，实施与代码终审完成，文档最后独评/最终分支CI待核，集成待办；当前准确检查点/源桥/后续责任见[04 §12](04-next-steps.md#12-p10a实施后接续2026-10-28)，不以808产品CI替代最后交付HEAD。


**P10a 集成后接续（2026-10-29）：** 前段“集成待办/最终 CI 待核”为历史快照。P10a 最终 d1a19e78 已授权 --no-ff 合并 main a06e3f70，准确 [main CI 40723697041](https://github.com/open-nerve/NerveProject/actions/runs/40723697041) 三任务全绿；工作树与根外准备原件共 5,898 文件归档逐哈希核验、分支/worktree正常清理后再次核验通过。[review §10](../M4-issue-core/reviews/P10a-web-issue-types-review.md#10-授权合并main-ci-与归档清理2026-10-29)给新根映射及历史证据限制。P10b 基于准确 main 的 spec/plan 已完成执行前预检，尚不实施，接续见 [04 §13](04-next-steps.md#13-p10a完成p10b执行前预检2026-10-29)。硬规则与架构守卫不变；准备记录在根外须单独归档，不能随 worktree 生命周期漏掉。
