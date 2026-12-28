---
status: open
from: M7/P8
to: M8
created: 2026-11-29
---

# M7 交给 M8：通知表的增长与分发耗时、通知的三条行为观察、首个投递任务的 CLI、迭代与模块成为资产宿主的条件、分批锁的写法、契约测试不设 SkipSettingDefaults、测试的隔离与前提、测试与契约文件的行数、服务端重复的帮手与登记、列表规模的已知余量与规模种子的附件、web 作业的期限与 e2e 两片的增长、被超过的读与 SessionChangedError、列表挂载与读的去重、读失败与拒绝之后的入口、共用控件的可及名与焦点、视图的合同默认值与显示、同名状态与标签 store 的两份、网页代码的结构整理、自动保存与写的竞态、e2e 的引擎与本机环境、归档模块页的筛选判断与首页“最近”不跟随预览、M7-05 的全应用最后核验、已挂载的工作区包装层换 slug 不重取列表、聚焦重取与既归档又暂缓的通知两件产品取舍的落地、第 1 路的最坏余量与分界、已归档项目的状态网页读不到、状态 store 的回落没有归档守护

这是接收方尚待完成的工作。转交只表示责任和验收条件已落实到此处，不表示本页问题已经解决。M7 各段（P1a–P7 与 M4 泳道、分路两个插入段）的阶段记录交给 M8 的条目，由 M7/P8 按主题并成下面 27 条（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) §2.12 的表是 25 条，实施中的裁定 F-22 把第 17 条里 R32 与 T3 的根因分开、第 24 条的第三件取舍并入 T3 的根因，成为 M7-M8-26、-27，见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#3-实施中的裁定) §3；R13、R14）；每条下逐个列出原条目的来源行，每个来源有它自己的“何时验收”，来源里没有写验收的由 P8 补成可核的一句。已有同类 M8 条目的（[M6-M8-01](M6-closeout.md#M6-M8-01)、[M6-M8-04](M6-closeout.md#M6-M8-04)、[-05](M6-closeout.md#M6-M8-05)、[-06](M6-closeout.md#M6-M8-06)、[-07](M6-closeout.md#M6-M8-07)、[-12](M6-closeout.md#M6-M8-12)、[-13](M6-closeout.md#M6-M8-13)、[-17](M6-closeout.md#M6-M8-17)、[-22](M6-closeout.md#M6-M8-22)）不新开，补在那些条目的“处理结果（M7/P8）”里。

[M7 设计](../../M7-collaboration/M7-design.md) `:288` 要 P8 写给 M8 的四件里，“对等验收”（m7-pages 三种引擎的页面故事与 M7 的规模测试，都不在默认 CI 里）落在 [M6-M8-17](M6-closeout.md#M6-M8-17) 的“处理结果（M7/P8）”，与 M6 的对等验收同一份发布前清单；“通知表的增长与分发耗时的观察”是 [M7-M8-01](#M7-M8-01)；M5-04/M6-M7-08 与 M6-M7-09 的原文是 [M7-M8-03](#M7-M8-03)、[M7-M8-04](#M7-M8-04)。

下文 `RV/` 是 `docs/v0/M7-collaboration/reviews/`，`HO/` 是 `docs/v0/M7-collaboration/handoffs/`，`D` 是 M7 设计（`docs/v0/M7-collaboration/M7-design.md`）；网页的路径沿用各阶段记录的缩写：`C` 是 `web/apps/web/core`，`IL` 是 `C/components/issues/issue-layouts`，`IN` 是 `C/components/inbox`，`WN` 是 `C/components/workspace-notifications`，`VC` 是 `C/components/views`。来源的行号除 `HO/` 之外都是 `c79a6233`（P8 的检查点 1）上的（这些文件此后没有再改）；`HO/` 的行号是 P8 给八份输入交接写下处理结果之后的（与本文同一组提交，行号随之后移）；每个来源后括号里的代码位置照原记录引、是原记录写时的行号，以来源行为准，本文另核过的写明“今天”。“台账”是 P8 的 `.superpowers/sdd/P8-closeout-evidence/`（不入库，P8 集成时归档为 `.superpowers/sdd/M7-P8-integration-20261130`；修复分支 `codex/m7-p8-cifix` 的台账 `P8-cifix/`——M7-M8-07、M7-M8-20 的末行引它——归档为 `.superpowers/sdd/M7-P8-cifix-20261130`），其中的运行以收据的标签称（如 `t3-probe-peek-r2`）。

<a id="M7-M8-01"></a>
## M7-M8-01 通知表的增长与分发耗时（通知不设保留期）

通知不设保留期（同 Plane），软删的照 60 天清理；最近访问有每人每工作区 20 条的上限，收藏与视图随人的操作（`D:92`、`D:255`）。P1b 量过一个工作项 1000 个关注者的一次分发、写入基准、自动归档一轮 2 万个工作项（批量投递之后带通知是不带的 1.05 倍）与积压排空期间的请求（2 万个分发约 202 秒排空，全部 200、没有 503）；P8 的最终矩阵在最终代码上各重跑一次：`t8-fanout-scale` 一次分发的行锁持有 45.5 毫秒（P1b 40–44），持锁期间同一工作项的 PATCH 在分发放开后 40.6 毫秒答（P1b 约 40）；`t8-auto-archive-scale` 一轮不带通知 3.54、3.16 秒、带通知 3.44、3.43 秒，约 1.03 倍（P1b 批量之后 1.05 倍），每个工作项多约 0.004 毫秒（P1b 约 0.009）；`t8-backlog-scale` 2 万个分发 202.5 秒排空（P1b 约 202），没有重试与错误，排空中两组的 p95 GET 2.10、2.96 毫秒、PATCH 4.74、5.70 毫秒，人的一条评论在答后 170 毫秒通知到（P1b 196）；`t8-patch-benchmark` 每次之前等队列空 p50 / p95 / 最大 8.78 / 9.75 / 10.33 毫秒、连续 4.66 / 6.35 / 7.84 毫秒（P1b 分支 (i) 的 p95 9.02–9.89、(ii) 5.35–6.29）；四个都 exit 0（`c79a6233`，[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#41-最终矩阵) §4.1）。命令与证据目录见 [M6-M8-17](M6-closeout.md#M6-M8-17) 的“处理结果（M7/P8）”。

- **来源** `D:92`（保留期）：“通知不设保留期（Plane 相同）；软删的照 60 天清理；M8 观察增长。”**何时验收：** M8 的规模与部署评估给出通知表的增长估计（按每个工作区每天的写与关注者数推算，或在一个部署上实测行数与表的大小），据此定是否设保留期——设则附迁移、清理任务与它的规模测试；或写明维持“不设”的理由（同 Plane）。
  - **处理结果（M8/P7b）：** 取第二种：维持不设保留期（同 Plane，[M8 设计](../M8-design.md)附录 A 的 M7-M8-01.1 一行），增长估计写进 README“部署”的“运维”一节新的“通知表不设保留期”一条（M8/P7b 的 T5，`1110ee31`）。每行的字节是量的：照 P3a 的量法把 e2e 两条通知故事留下的 `notifications` 行复制成 50014 行的同形表（`LIKE notifications INCLUDING ALL`），786.7 字节/行，每份另给新的工作项 id 的变体 814.2（P7b 台账的 `t5-growth`、`-2`），取 814；行数照“活跃账户数 × 每人每天引起通知的写 × 每个写的收件人数 × 365”推算（同“每天的写与关注者数”的推法，按账户而不是工作区计），后两个数是明说的假设、分三档：中档（80 × 3）一年 100 个活跃账户约 7 GB、1000 个约 71 GB，低档（20 × 3）1000 个约 18 GB，高档（80 × 10）约 240 GB；README 另给在自己的部署上量行数与表大小的 SQL。中档的 1000 个过了 [P7b spec](../specs/P7b-deploy.md) R11 的“一年超过 50 GB”那一线：照 R11 不自行改保留期（加保留期要迁移、清理任务与它的规模测试，是 v0 之后的事），告知负责人（P7b spec §7）。发布说明 `docs/release-notes/v0.1.0.md` 的“已知限制”有一条。证据见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.4。本行关闭；本条的另三行在 P8。
- **来源** `D:255`（分发耗时）：“M8 观察通知表的增长与分发耗时。”**何时验收：** M8 在发布候选上重跑通知的三个规模测试与写入基准，一次分发的行锁持有不过 1 秒、排空期间的请求全部 200、各组 p95 与本条 P8 的数同量级；任一项越过即先查原因再发布。
- **来源** `D:288`（P8 写给 M8 的后续交接：对等验收、本条的观察、两份原文）。**何时验收：** 对等验收照 M6-M8-17 的处理结果（M7/P8）写进发布前的清单并在发布候选上跑一次，本条的两项观察照上两行，M7-M8-03、-04 照各自的验收；四件都有着落时本行关闭。
- **来源** `RV/P1b-notification-core-review.md:71-105`（P1b 的规模与基准：1000 个关注者的行锁持有 40–44 毫秒；写入基准 (i) 的 p95 两对之比 1.20×、0.98×；自动归档 2.2× → 1.05×；排空期间 nerve 自己的写以 River 的最低优先级插入，`218a24e5`）。**何时验收：** 发布候选上的重跑（上面 `D:255` 一行）与 P1b 的表、P8 的数（本条开头的四个 `t8-*` 收据）并列写进 M8 的记录；写入基准 (i) 的 p95 明显高出（例如 1.5 倍以上，P1b 两次运行之间的噪声在 1.2 倍以内）或自动归档带通知的比回到 2 倍上下，即查。

<a id="M7-M8-02"></a>
## M7-M8-02 通知的三条行为观察：快照在任务运行时读、被拒的迟到回答在同一会话的新页面提示、夏令时结束那天重复的半点

P4 记下、照设计或现有规则不改的三条观察；每条要 M8 定“维持并写明”或“改”。

- **来源** `RV/P4-web-notifications-review.md:143`（通知的快照在扇出任务运行时读：写之后、任务运行之前关注的人也收到那一次写的通知，P1b §2.6 的设计；`t13-explore-h5-timing` 抓到过 104 条）。**何时验收：** M8 定其一：维持，并在 plane-diff 的通知一节写明“任务运行时的关注者收到”；或改为写时的快照（事件带关注者的快照或版本），以组合测试“写之后、任务运行之前关注 → 收不到这一次的通知”钉住。
- **来源** `RV/P4-web-notifications-review.md:144`（被拒的迟到回答在同一会话的新页面提示：`followInSession` 按会话守、不按页面，M4 起所有写的共同行为）。**何时验收：** M8 的全应用核对定其一：维持并写明理由；或改为按页面守，以单测“离开通知页之后到达的拒绝不提示、留在本页的照常提示”钉住，受影响的故事随之改。
- **来源** `RV/P4-web-notifications-review.md:146`（夏令时结束那天，自定义暂缓的时段以 `new Date(y, m, d, h, mm)` 取浏览器时区的那一刻，重复的 01:00、01:30 只选得到第一次）。**何时验收：** M8 定其一：时段带上时区偏移，以单测（`America/Los_Angeles`，11 月第一个周日的两个 01:30 都选得到、发出的时刻相差一小时）钉住；或写进发布说明的已知限制。

<a id="M7-M8-03"></a>
## M7-M8-03 首个投递任务的 CLI（原文转交）

下面完整引用 M6 交给 M7 的 M6-M7-08（其中又完整引用 M5 交给 M6 的 M5-04，再往里是 M4 交给 M5 的 M5-04 与 M2 原第 1 节）；相对链接按原出处解释，原文不改。可点击来源：[M6 → M7 原交接](../../M7-collaboration/handoffs/M6-closeout.md#M6-M7-08)。M8 已有的 [M5 → M8 交接 M5-04](M5-closeout.md#M5-04) 是同一条款由 M5 直接交来的一份，M7/P8 在它下面补了一句。

<!-- M6-M7-08-BEGIN -->
``````text
## M6-M7-08 首个投递任务的 CLI（原文转交）

下面完整引用 M5 交给 M6 的 M5-04（其中又完整引用 M4 交给 M5 的 M5-04 与 M2 原第 1 节）；相对链接按原出处解释，原文不改。可点击来源：[M5 → M6 原交接](../../M6-cycles-modules/handoffs/M5-closeout.md#M5-04)。M7 自己的 [M5-closeout](M5-closeout.md#M5-04) 持有同一条款的 M5 原文。

<!-- M5-M6-04-BEGIN -->
`````text
## M5-04 首个投递任务的 CLI（原文转交）

下面完整引用 M4 交给 M5 的 M5-04，其中又完整引用 M2 原第 1 节；相对链接按原出处解释，原文不改。可点击来源：[M4 → M5 原交接](../../M5-files/handoffs/M4-closeout.md#M5-04)。

<!-- M4-M5-04-BEGIN -->
````text
## M5-04 首个投递任务的 CLI

下面完整引用 M2 原第 1 节；其中相对链接按原出处解释，原文不改。可点击来源：[M2 → M4 原交接](../../M4-issue-core/handoffs/M2-closeout.md)。

<!-- M2-SECTION-1-BEGIN -->
```text
## 1. 命令行的"只投递"River 客户端（负责人：做好记录，以后别漏了）

- **负责人的要求**：2026-09-26 批准把它推迟到 M4 时说，"做好记录，以后别漏了"。M4 用不到它，也要把这一节原样转进下一个 M 的交接，不能随本交接关闭而丢掉。
- **做什么**：第一个"用例会投递 River 任务、又能从命令行触发"的命令加入时，`platform/jobs` 提供一个只投递的客户端（不配队列，不调用 `Start`，`river@v0.47.0/client.go:89-95`），`bootstrap` 的命令组合把它交给这些用例。
- **为什么**：命令行的组合只有连接池和 `identity` 的管理用例，没有 River 客户端（`server/internal/bootstrap/users.go:22-26`，M2 设计 3.17）。服务用的客户端（`server/internal/platform/jobs/jobs.go:70` 的 `New`）配队列、启动 worker，命令行不能用它。用例在事务里用 `InsertTx` 投递（M2 设计 3.15）；命令行上没有客户端时，任务要么没投递，要么用例在运行中失败。M2 的命令都不投递任务，所以推迟（M2 设计 3.15、3.17、13.2）。
- **可能早于 M4**：M3 给停用加端口（[M3 的交接](../../M3-workspace-project/handoffs/M2-closeout.md)第 6 节），`nerve users deactivate` 也走这个用例；端口的实现投递任务时，这一项提前到 M3。
- **建议的守法**：投递任务的端口在用例的构造参数里必填，命令的组合漏了它，在构造时就失败，而不是运行到一半；`server/internal/bootstrap/users_test.go` 这样的组合测试覆盖每个命令。
- **关闭条件**：M3 已为停用的端口加入这个客户端时，M4 的 review 核对它合这一节（没有队列、不调用 `Start`，组合测试覆盖每个命令）并写明；否则，M4 加入了这样的命令时，命令的组合有只投递的客户端，一个测试在测试库上运行这条命令，核对 `river_job` 多了这条任务、事务回滚时没有。M4 结束时仍没有这样的命令，M4 的 review 写明，并把本节原样写进下一个 M 的交接，本交接才能改为 `closed`。

```
<!-- M2-SECTION-1-END -->

**当前事实与责任：** 只投递的客户端已在 `platform/jobs`（`NewInserter`，M4/P6）；M3、M4 没有投递任务的命令，现有 CLI 组合无需构造它。**第一个投递任务的命令加入时，把它交给命令行的组合**，按 §3.20 显式声明投递的 kinds，启动时验证对应 worker。

**何时验收：** 首个投递任务的 CLI 提交中完成。真实命令经运行角色执行，验证 `river_job` 的 kind/args、提交留任务、回滚不留任务；少登记一个 worker 的负例必须失败。不能把服务端已有 NewInserter 当 CLI 已接通。
````
<!-- M4-M5-04-END -->

**M5 结束时的事实：** M5 仍没有投递任务的命令。CLI 的组合（`bootstrap/users.go`、`workspaces.go`、`commands.go`）只构造连接池与管理用例，不接事件发布者；`jobs.NewInserter` 唯一的非测试调用在 `bootstrap/app.go`（serve），由 `issueInserter` 与 `assetInserter` 包装。M5 新增的投递均在服务中：`asset.delete_scope` 由 `project.deleted`/`workspace.deleted` 的订阅者在发布者事务内投递。

**何时验收：** 首个投递任务的 CLI 提交中完成，验收同上文原文；M6、M7、M8 谁先加入这样的命令，谁完成并在另两份交接中写明。
`````
<!-- M5-M6-04-END -->

**M6 结束时的事实：** M6 仍没有投递任务的命令。CLI 的组合（`server/cmd/nerve` 与 `server/internal/bootstrap/users.go`、`workspaces.go`、`commands.go`）不构造 River 客户端，`jobs.NewInserter` 唯一的非测试调用仍在 `server/internal/bootstrap/app.go`（serve）。M6 新加的投递都在服务里：`planning.delete_rows` 由 `project.deleted`、`workspace.deleted` 的订阅者在发布者的事务里投递，`planning.crawl_link` 在模块链接的写事务里投递，`planning.freeze_cycles` 是周期任务（[M5 → M6 交接](../../M6-cycles-modules/handoffs/M5-closeout.md)的“处理结果（M6/P8）”）。

**何时验收：** 首个投递任务的 CLI 提交中完成，验收同上文原文；M7、M8 谁先加入这样的命令，谁完成并在另一份交接中写明。转交不表示已实现。
``````
<!-- M6-M7-08-END -->

**M7 结束时的事实：** M7 仍没有投递任务的命令。CLI 的组合（`server/cmd/nerve` 与 `server/internal/bootstrap/users.go`、`workspaces.go`、`commands.go`）不构造 River 客户端，M7 全期没有改这几处（`git log d5b5134e..c79a6233` 对它们为空）。`jobs.NewInserter` 唯一的非测试调用现在是 `server/internal/bootstrap/app_ports.go:56` 的 `dispatchEvents`——M7/P3c 把接线从 `app.go` 拆出（`dab60dd0`），它只由 serve 的应用构造调用（`server/internal/bootstrap/app.go:197`）。M7 新加的投递都在服务里：`notification.fanout` 由工作项事件的订阅者在发布者的事务里投递（`server/internal/modules/notification/app/fanout_events.go:19`），nerve 自己的写（执行者为空）以 River 的最低优先级（`server/internal/modules/notification/adapter/river/fanout.go:32-33`）；`notification.delete_rows` 与 `navigation.delete_rows` 由 `project.deleted`、`workspace.deleted` 的订阅者在发布者的事务里投递；自动归档的通知按负责人 2026-11-18 的决定批量投递（`RV/P1b-notification-core-review.md:56`），也在服务的周期任务里。

- **来源** `HO/M6-closeout.md:127-172`（M6-M7-08；`:128-172` 逐字嵌在上面，逐字比对的收据 `t12-verbatim-08`）。**何时验收：** 首个投递任务的 CLI 提交中完成，验收同上文原文：真实命令经运行角色执行，核 `river_job` 的 kind 与 args、提交留任务、回滚不留任务，少登记一个 worker 的负例必须失败，不能把服务端已有的 `NewInserter` 当作 CLI 已接通；M8 加入这样的命令时完成，并在 [M5 → M8 交接 M5-04](M5-closeout.md#M5-04) 写明。转交不表示已实现。

<a id="M7-M8-04"></a>
## M7-M8-04 迭代与模块成为资产宿主的条件（原文转交，M7 未触发）

下面完整引用 M6 交给 M7 的 M6-M7-09（其中又完整引用 M5 交给 M6 的 M5-M6-01）；相对路径按原出处解释，原文不改。可点击来源：[M6 → M7 原交接](../../M7-collaboration/handoffs/M6-closeout.md#M6-M7-09)。

<!-- M6-M7-09-BEGIN -->
````text
## M6-M7-09 迭代与模块成为资产宿主的条件（M5-M6-01 原文转交）

M5-M6-01 在 M6 以“未触发”结束：M6 结束时迭代、模块的描述是纯文本，模块链接的图标以 `data:` 地址内嵌，`api/modules/asset.yaml` 与 `server/internal/modules/asset` 在 M6 全期没有改动（[M5 → M6 交接](../../M6-cycles-modules/handoffs/M5-closeout.md#M5-M6-01)的“处理结果（M6/P8）”）。M7 若给迭代、模块带图片或附件，照下面的原文接入；相对路径按原出处解释，原文不改。可点击来源：[M5 → M6 原交接](../../M6-cycles-modules/handoffs/M5-closeout.md#M5-M6-01)。

<!-- M5-M6-01-BEGIN -->
```text
## M5-M6-01 迭代与模块现在不是资产的宿主

- **现状**：资产用途由 OpenAPI 的 `AssetPurpose` 给出，共十种（`api/modules/asset.yaml`；Go 为 `asset/domain/scope.go` 的 `Purpose` 与 `ScopeKind`，数据库为 `file_assets_scope_check`）：`USER_AVATAR`、`USER_COVER`（用户本人）、`WORKSPACE_LOGO`（工作区）、`PROJECT_COVER`（项目，或建项目前以工作区为 id 的 `new_project`）、`ISSUE_ATTACHMENT`/`ISSUE_DESCRIPTION`（工作项）、`COMMENT_ATTACHMENT`/`COMMENT_DESCRIPTION`（评论，或发评论前以工作项为 id 的 `new_comment`）、`DRAFT_ISSUE_ATTACHMENT`/`DRAFT_ISSUE_DESCRIPTION`（草稿）。迭代与模块的表单是纯文本（`components/cycles/form.tsx`、`components/modules/form.tsx` 的 `TextArea`），进度侧栏只读，没有图片或附件。
- **若 M6 让迭代/模块带图片或附件**，照现有宿主（工作项、评论、草稿）的接法新增宿主，不另起一套：
  1. 用途与范围加入 `asset/domain/scope.go`、`content.go` 与 YAML 枚举；迁移给 `file_assets` 加 `<host>_id … ON DELETE NO ACTION` 外键与新的范围检查分支（先例 `00034_asset_file_assets.sql`）。
  2. 宿主模块导出 `AssetAccess{Inspect, Check}` 与 `AssetHostNotFound`/`AssetHostChanged`（先例 `issue/module_assets.go`、`issue/app/asset_access.go`），在 `bootstrap/asset_access.go` 加一支；宿主行需要锁时加锁端口（`bootstrap/asset_ports.go`）。
  3. 导出 `Asset<Host>Facts` 返回 `AssetParent{ID, DeletedAt, DeletedByID}`，在 `bootstrap/asset_parent_reader.go` 加一批读取；`asset.cleanup` 的行阶段据此判断父删除。
  4. 删除：宿主删除事件由 `asset/app/deletion_events.go` 订阅（现订 `issue.deleted`、`issue.comment_deleted` 同步软删，`project.deleted`、`workspace.deleted` 在发布者事务内投递 `asset.delete_scope`），或像草稿一样调直接端口；`DeleteScopeRows` 现在只处理 issue/comment/draft，需同步扩展。
  5. 富文本图片：issue 模块从 `image-component[src]` 取规范 UUID，写宿主前 `LockContent`、写后以同一时刻 `BindContent`（`issue/app/create_core.go`）。新宿主须扩展 `asset/app/content_bindings.go` 的宿主检查与 `content_binding_rules.go` 的用途与放置规则；前端 `store/asset/content-view.ts` 的 `ContentHost` 与 EditorImages 能力随之扩展。描述中只存资产 ID，不存签名地址。
  6. 物理清理：外键加入 `ProtectedParentReferences`，宿主的 purge 步骤标 `Protected: true`，模块在 `bootstrap/app.go` 的 `newPurgeDeleted` 中排在 asset 之后、被它引用的父模块之前；`asset_protection_catalog_test.go` 与 `purge_catalog_test.go` 会核对覆盖。
- **不能做的**：跨模块 JOIN `file_assets`；绕开宿主的权限检查读文件；把旧的 Plane 文件地址或 `/api/assets/v2` 带回。

**何时验收：** 迭代/模块第一次带文件之前。上传、拒绝、取消、换宿主与迟到结果、权限矩阵、删除立即不可见、60 天清理与存储重试，均需与 M5 的 F8–F15 同等的 API、字节与页面证据（local 与 S3）。
```
<!-- M5-M6-01-END -->

**何时验收：** 同上文原文：迭代或模块第一次带文件之前，与 M5 的 F8–F15 同等的 API、字节与页面证据（local 与 S3）。M7 不让它们带文件时，本条在 M7 收尾时以“未触发”关闭并照原文转交下一个 M。
````
<!-- M6-M7-09-END -->

**M7 未触发：** M7 没有让迭代、模块带图片或附件。两者的表单仍是纯文本（`web/apps/web/core/components/cycles/form.tsx:151`、`web/apps/web/core/components/modules/form.tsx:178` 的 `TextArea`）；资产的用途没有加迭代、模块——M7 对 `api/modules/asset.yaml` 只有 P2c 的 `9b1af055`（资产的四个写加收集箱的两个 409 与说明，`git log d5b5134e..c79a6233 -- api/modules/asset.yaml`）；M7 新的视图的 `description` 是纯文本（`RV/P3b-views-review.md:96` 的 M5-M7-03）。所以本条在 M7 以“未触发”结束，照原文（`HO/M6-closeout.md:199`）的要求转给 M8。

- **来源** `HO/M6-closeout.md:176-199`（M6-M7-09；`:177-199` 逐字嵌在上面，逐字比对的收据 `t12-verbatim-09`）。**何时验收：** 同上文原文：迭代或模块第一次带文件之前，上传、拒绝、取消、换宿主与迟到结果、权限矩阵、删除立即不可见、60 天清理与存储重试，都有与 M5 的 F8–F15 同等的接口、字节与页面证据（local 与 S3）。M8 也不让它们带文件时，本条在 M8 收尾时以“未触发”关闭，并照原文转交下一个 M。

<a id="M7-M8-05"></a>
## M7-M8-05 分批锁的写法 `IN (SELECT … LIMIT … FOR UPDATE)`

- **来源** `RV/P1c-notification-api-review.md:72`（“`IN (SELECT … ORDER BY id LIMIT … FOR [NO KEY] UPDATE)`”在重扫计划下一批可越过上限，结果仍对、每个事务的锁数随计划；P1c 数了 23 条，要统一改为 `MATERIALIZED` 的 CTE 并照 P1c T5 加“强制重扫计划下一批不超过上限”的测试）。到 `c79a6233` 同形的语句是 30 条：identity 的 `DeleteExpiredSessions` 1 条（`server/internal/modules/identity/adapter/postgres/queries/sessions.sql`）、issue 的 `delete_rows.sql` 16 条（P2a 加了 `DeleteProjectIntakeRows`）、planning 的 `delete_rows.sql` 6 条、notification 的 `DeleteProjectNotifications` 1 条（`deletion.sql`）、navigation 的 `delete_rows.sql` 6 条（P3b–P3d 加的，`server/internal/modules/navigation/adapter/postgres/queries/delete_rows.sql:11`、`:22`、`:34`、`:47`、`:59`、`:71`）；M7 自己写的两个带锁的批量写已是 `MATERIALIZED` 的 CTE（`server/internal/modules/notification/adapter/postgres/queries/mark_read.sql:17`、`server/internal/modules/navigation/adapter/postgres/queries/recent_visits.sql:45`）。**何时验收：** 这 30 条（或那时的全部）都改为 `MATERIALIZED` 的 CTE，五个模块各至少一个“强制重扫计划下一批不超过上限”的测试（探针与测试的源码在 P1c 台账的归档 `.superpowers/sdd/M7-P1c-integration-20261118`），改回 `IN` 子查询的变异让它失败；`server/internal` 的 `.sql` 里不再有这种写法；或写明维持的理由。
  - **处理结果（2026-12-28）：** 30 条都改为 `MATERIALIZED` 的 CTE（identity 1、issue 16、navigation 6、notification 1、planning 6）。五个模块的每一条都在强制重扫的计划下跑过一批：改前两条的上限删掉五条（或全部），改后恰两条；强制的设置收在 `pgtest.Rescanning` 一处，审计日志与 Webhook 原有的几条也改用它。`archtest` 的 `TestABatchReadsTheRowsItLocksOnce` 守着写法。10 万行的表上改前改后计划同形（同一个索引取行，嵌套循环按主键更新），一批 1000 行的用时相同（没有统计时约 31–35 毫秒，有统计时约 8 毫秒）。本条关闭。

<a id="M7-M8-06"></a>
## M7-M8-06 契约测试不设 `SkipSettingDefaults`

- **来源** `RV/P1c-notification-api-review.md:73`（`apitest.Contract.CheckRequest`，`server/internal/platform/httpserver/apitest/apitest.go:64`，调 kin-openapi 的 `ValidateRequest` 时没有设 `SkipSettingDefaults`，契约的默认值被写回请求再发出，经 `w.send`、`call` 的 bootstrap 测试从不走服务端的默认值：各列表的 `limit=50`、工作项列表的两个字符串默认等）。**何时验收：** `CheckRequest` 对请求的副本校验（或设 `SkipSettingDefaults`），发出的请求不带契约的默认值；补“省略参数走服务端默认”的组合测试，至少各列表的 `limit` 与工作项列表的两个字符串默认各一格，改回写入默认值的变异让它们失败。
  - **处理结果（M8/P3b）：** `apitest` 的 `validateRequest` 设 `SkipSettingDefaults: true`（M8/P3b 的 T8，`e472c32c`）：契约测试发出的请求就是测试写的请求，kin 也不再以 `q.Encode()` 重编整串查询。`apitest` 的两格：真契约上不带 `limit` 的请求经过之后 `RawQuery` 仍为空；手写的 `openapi: 3.0.3` 小契约上请求体属性带默认的 POST，经过之后体与 `ContentLength` 不变（kin v0.149.0 只在自己校验体时写体的默认，3.1 的文档交给 JSON Schema 2020 的校验器，它不写）。契约里 24 个带默认值的参数逐个一格“省略即走服务端默认”，每格先核发出的请求里没有这个参数、再核默认的结果，另两个对照（写出默认值答案相同、非默认值不同）：7 个字符串默认（工作项三个列表的 `sub_issue`、`listIssues` 的 `archived`，通知的 `tab`、`archived`、`snoozed`；`server/internal/bootstrap/contract_defaults_filters_test.go`）与 17 个列表的 `limit`（`contract_defaults_limit_test.go`，T9，`b97ca95d`）；目录守卫 `TestEveryContractDefaultHasAServerCase` 让契约以后加了默认值的参数自动要一格。改回写入默认值的变异 `t8-mut-write-defaults`、`t9-mut-write-defaults` 让 `apitest` 两格与 24 格的“请求里没有这个参数”一句都失败。关掉写回之后，经 `call`、`w.send` 与 `CheckRequest` 的旧测试无一失败（`t8-scan`、`t8-scan-modules` 与 T9 之后的本机三路），服务端的默认都兑现，服务端与契约都没改。`server/internal/bootstrap/notification_list_test.go:31-39` 的 `inbox` 仍在 `CheckRequest` 之前克隆请求、说明写着 kin 会写回默认：已不必要、说明过时，交 P3b 的整分支审查。见 [P3b 阶段记录](../reviews/P3b-api-docs-review.md) §4.6。本条关闭。

<a id="M7-M8-07"></a>
## M7-M8-07 测试的隔离与前提

M7 的服务端测试按根因修过几处既有的竞态（P2a 的三处、分路段的一处），修的时候记下同一类还没修、或靠一个前提成立的地方。

- **来源** `RV/P2a-intake-submit-triage-review.md:86`（锁检查的 R10 缺口，误报、不会死锁：`bootstrap/assets_resources_test.go:90–99`、`asset_s3_recovery_test.go:88–97` 建了有收件人的工作项之后不等分发就 `FOR UPDATE NOWAIT`，分发插入时持 `FOR KEY SHARE`；`issue_draft_resources_test.go:25`、`asset_image_account_first_test.go:40` 的多表 `EXCLUSIVE` 有死锁的形状）。**何时验收：** M8 在前两处的 `appPool.Begin` 之前加 `waitForFanouts`，以“建工作项之后立即扣锁”的确定性复现修前失败、修后通过；后两处在它们前面加工作项的写之前先等分发（硬规则 03 §5 的 R10 已登记），或在测试里加注释指向本条；或写明维持的理由。
  - **处理结果（M8/P1）：** 四处都在第一把锁之前加了 `waitForFanouts(t, w.pool)`（M8/P1a 的 T5，`980fa6f3`）。前两处 `assets_resources_test.go:90`、`asset_s3_recovery_test.go:89` 的注释指向 R10（硬规则 03 §5）与本条。后两处 `issue_draft_resources_test.go:26`、`asset_image_account_first_test.go:41`（`EXCLUSIVE`）只加等待与注释：它们前面今天没有工作项的写，不设 RED 与变异。前两处有确定性的复现。探针另开事务 A 扣住收件人 bob 的 `users` 行，分发就停在插通知时的外键检查上，此时已持工作区与项目两行的 `KEY SHARE`（以同形的排队检查读 `pg_blocking_pids` 核得，`t5-fanout-rows`）。不等分发就 `FOR UPDATE NOWAIT`，立即败于 `55P03`（`t5-red-nowait`）；先 `waitForFanouts`，等到 A 放开、分发做完再检查，就过（`t5-green-nowait`）；去掉等待的变异回到失败（`t5-mut-nowait-no-wait`）。四个测试 `-count=10` 各 10/10（`t5-four`）。见 [P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §3 的 T5。本段关闭。
- **来源** `RV/P2a-intake-submit-triage-review.md:87`（启动任务与测试的隔离：`RunOnStart` 的周期任务落进测试以为隔离的窗口，测试应用只有 4 个连接）。**何时验收：** M8 普查“造好数据后扣锁或写墓碑再断言”的 bootstrap 测试，没有先 `waitForStartupRuns` 的逐个补上或写明不需要的理由，名单写进 M8 的记录；扣住三个连接的测试一并核。
  - **处理结果（M8/P1）：** 普查做完，名单写进 [P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §4.1（M8/P1a 的 T3、T4；与 [M5-M8-06](M5-closeout.md#M5-M8-06) 的启动任务一条是同一件）。候选取 spec 的文件级式子与 plan 的函数级式子的并集，再减去 5 个已在会等的世界里的，得 104 个文件、213 个顶层测试，每个都写了判据、处理与理由；经别的文件的帮手扣锁、或经 API 写墓碑的测试，两式都选不中，不补（同记录 §4.1 的“两式都漏的缺口”）。要等的 2 个都在“墓碑（清除）”一类。`TestAssetParentLocksAndFacts` 在第一把锁之前补了等待（`a1f547fd`）。`TestLiveIssueDeletionLeavesRelationToEarlierProject` 的写死日期 2026-10-28 是日期炸弹（2026-12-27 起早于清除界限）；墓碑改取业务时钟的相对时刻（`f29420a2`）之后，它不再要等（`t4-ctl-relation-no-wait` 10/10）。扣住三个连接的测试一并核了：`TestDeletionInterleaving25`、`TestMarkAllReadPassesOverTheNotificationsAWorkItemsDeletionHolds`、`TestInvitationImageLockBoundary` 都没有“启动任务扣着第四个连接等”的形状，不需要等；已在扣锁之前等启动任务的四个另列。外来 River 领导者的探针修前 5/5 失败、修后 5/5 过、去掉等待 5/5 失败。本机第 1 路没有越过 +30 秒（`t4-shard1` 636.958 秒，检查点 0 是 649.236 秒）。另两处写死的日期交 P1b 的日期炸弹扫查（同记录 §7）。本段关闭。
- **来源** `RV/P2a-intake-submit-triage-review.md:88`（`purge_late_deletion_test.go` 的修法依赖测试配置里资产清理的一小时间隔）。**何时验收：** M8 给这个前提一个会失败的守卫（测试配置的资产清理间隔短于测试所需即失败、并指向本条），以把间隔改成一分钟的变异核守卫生效；或改为写墓碑之前停住或排除周期任务。
  - **处理结果（M8/P1）：** 前提成了会失败的守卫（M8/P1a 的 T6，`70f7136c`）。`newRetentionWorld` 改调新的 `newRetentionWorldWith(t, also)`，行为不变。`TestPurgeParentCascadesUnprocessedIssueRows` 经 `also` 读出 `cfg.Files.CleanupInterval`，短于 `purgeLateDeletionNeeds`（2 分钟）即 `t.Fatalf`，消息指向本条（`purge_late_deletion_test.go:22`、`:33-34`）。两分钟的由来：本机五次最长 8.11 秒，× 5 = 40.6 秒，向上取整得 1 分钟，再取下限两分钟；CI 的日志不带 `-v`，读不到这个测试的用时，以整包的比估约 39 秒。间隔改成一分钟的变异败在守卫（`t6-mut-cleanup-1m`，注释定稿后的 `-final`）。守卫写之前，同一个变异照样过（对照 `t6-ctl-1m-no-guard`），这正是本条要补的缺口。用这个世界的四个测试 `-count=3` 12/12（`t6-retention`）。本段关闭。
- **来源** `RV/P2c-intake-assets-review.md:68`（`writesOnAProject` 按标签排除工作项 issue、计划 planning 与资产 asset 的写，它们有自己的锁序与锁序测试；以后加别的按宿主授权、自有锁序的写照这一条）。**何时验收：** 每加一种按宿主授权、自有锁序的写，同一提交在 `writesOnAProject`（`server/internal/bootstrap/project_write_locks_test.go:150`）按标签排除并给它自己的锁序测试；M8 的审查以 `git grep writesOnAProject` 核排除的标签与有自己锁序测试的写一一对应。
  - **处理结果（M8/P1）：** 不在 P1a，移到了 P5（主控 2026-12-03，预检 re-102 的 I7；[M8 设计](../M8-design.md) §12 的 P5 一行与附录 A）。缺口今天就看得见：契约里 `planning` 有 16 个写、`asset` 有 4 个写，`writesOnAProject` 按标签排除它们；而点名的自有锁序测试——`planning_transfer_lock_test.go:22`、`:83`，`planning_preferences_lock_test.go:55`，`assets_lock_order_test.go:18`、`:59`，加上 `issue` 的目录驱动测试 `issue_write_locks_test.go:239`——在 `planning` 只盖转移与页面偏好，在 `asset` 只盖复制与内容。P5 照 [P1a spec](../specs/P1a-flaky-tests-guards.md) §5，把这两个标签的每个写读测试对到锁序测试，不以 operationId 的 `git grep` 为据；没有的，照 `TestEachIssueWriteLocksItsProjectFirst` 补目录驱动的锁序测试。P1a 没有搬 `writesOnAProject`，也没有加登记表。继续（P5）。
  - **处理结果（M8/P5）：** 做完（M8/P5 的 T4，`f4a003b2`；[P5 spec](../specs/P5-correctness.md) §2.4、R2）。先逐个写读了测试（T3 的 `t3-lock-census`）：20 个写里钉住 1、部分 6、只串行 5、无 8。之后两个标签的每个写各有照 `TestEachIssueWriteLocksItsProjectFirst` 的目录驱动的锁序测试：`server/internal/bootstrap/planning_write_locks_test.go` 的 `TestEachPlanningWriteLocksItsProjectFirst`（`planning` 16 行；探针的接线在 `planning_write_locks_world_test.go`）与 `asset_write_locks_test.go` 的 `TestEachAssetWriteTakesTheAccessLockOrder`（`asset` 4 行，含两个两事务的写）：每行先核目录与契约里这个标签的写一一对应（在碰数据库之前），再扣住它先碰的表、核这一笔写等在 `projects` 上、所等的是项目锁、强度对，扣着时它没写任何表；`planning` 另逐行核进不进整个应用之下的写闸门（经闸门的 14 行，同项目第二笔写答 `server_busy`；两个偏好不经闸门）。纯单元的 `TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog` 守住 `writesOnAProject` 排除的标签恰是有自己目录（`ownLockOrder`）的标签，`writesOnAProject` 改读 `ownLockOrder` 的键、不再内联标签（`project_write_locks_test.go` 426 → 405 行）。今天的代码上全绿，没有产品的发现；五个变异（目录删一行、偏好的项目锁由 `FOR SHARE` 改强、项目锁挪到写之后、资产两步换序、名单去掉 `asset`）各死在自己的行或格。排除的标签与有自己锁序测试的写一一对应，由这一格与两个目录的完整性守住，不以 `git grep` 为据（P1a spec §5）：以后加按宿主授权、自有锁序的写，不给目录即红。三个新顶层测试落 bootstrap 第 1 路。见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.3。本条关闭。
- **来源** `RV/shard-hash-review.md:47`（m-2 `TestRowFixtureAcquisitionWaitsBeforeMemberRecheck` 的偶发机制：启动时的修剪按 `FOR NO KEY UPDATE` 锁所有未删除的项目，排在持有者与请求之间会让阻塞探针看到修剪；200 次未复现）。**何时验收：** M8 以确定性的复现（启动时的修剪排在持有者与请求之间）核这个机制，复现得到就照同一记录 §5 的修法（扣锁前 `waitForStartupRuns`）修、去掉修复的变异让它失败；复现不了则写明并留在偶发的清单里。
  - **处理结果（M8/P1）：** 复现得到，修了（M8/P1a 的 T4，`a1f547fd`）。替身以 `queuedRun` 让修剪的 `FOR NO KEY UPDATE` 排在 `first` 之后，测试就败在它自己的 2 秒探针上（`t4-mech-m2`；隔离启动任务之后的 `t4-mech-m2-isolated`：夹具 blocked by 替身，看不到 `first`）。机制成立，且探针分不清。外来领导者让真的启动修剪在 7.0–8.8 秒排到 `first` 之后，修前 5/5 失败（`t4-red-m2`）。`row_lock_fixture_acquisition_test.go:68` 在扣项目锁之前加 `waitForStartupRuns`（`:67` 的注释指向本条）之后，5/5 过（`t4-green-m2`）；去掉这一行的变异 5/5 失败（`t4-mut-m2-no-wait`）。`t4-order-2` 核了等待在 `Begin` 之前，把等待挪到后面的变异被它抓住（`t4-mut-order-late`）。m-2 由“已核”改为“已修”，不在偶发清单。本段关闭。
- **来源** `RV/shard-hash-review.md:55`（交 M7 收尾 / M8：m-2 的偶发机制、m-4 的交接措辞）。**何时验收：** m-2 照上一行；m-4 由 [M6-M8-04](M6-closeout.md#M6-M8-04) 的“处理结果（M7/P8）”补了一行（`:90` 的“轮流分”是历史），已满足。
- **来源** 修复分支 `codex/m7-p8-cifix` 的台账 `P8-cifix/progress.md`（triageflake；分支 CI 46394460959 的 Unit tests 在 `web/apps/web/core/components/inbox/content/header/triage.test.tsx` 三格失败）：测试数据里的日期到期——`useIntakePageFixture` 的 `vi.useFakeTimers()` 不给 `now`，假时钟从机器的真实日期起走，`triage.test.tsx` 的 `snoozed` 暂缓到 2026-11-30，到了这一天按产品规则算待处理（`status.ts:14-19`），菜单不再给“取消暂缓”。修复 `0e03b1b2`：fixture 把假时钟固定在 2026-11-25 15:10，删去两份重复的 `NOW` 与 `setSystemTime`；把机器日期移到 2025、2026-12-31、2028、2031 年，web 应用全部 662 个测试文件都过（`tf-sweep-*`）。turbo 只按输入文件缓存 `web#test`，日期变了不重跑，本机门禁看不见这类炸弹（这次本机的“过”是缓存的重放）。**何时验收：** M8 的测试整理里——`web/packages/*` 的 vitest 照 `tf-sweep-*` 的做法移日期各跑一次；凡是 `useFakeTimers()` 而测试数据含绝对日期的写明 `now`；`web/packages/editor/src/editor-block-menu.test.tsx:145` 只假 `setTimeout`、rAF 与 Date 走真实时间，记一句或改；turbo 的测试任务要不要缓存（构建配置）由负责人定。

**处理结果（M7/closeout，2026-11-30）：** 上面最后一行末句的“turbo 的测试任务要不要缓存（构建配置）由负责人定”是 2026-11-30 修复分支查明 triageflake 时才出现的一件，P8 2026-11-29 给负责人的报告里没有它，所以不写“未定”：收尾时首次报告——随 M7 的最终报告第一次请负责人定，M8 照负责人的决定改构建配置，决定写在本条下。本条不关闭。

**处理结果（M8/P1b）：** 上面最后一行（07.7）的四件与上一段要的决定都已落地（[P1b 阶段记录](../reviews/P1b-ci-structure-review.md) §3、§4）。
- **turbo 的测试任务不缓存**（上一段的决定）：负责人 2026-12-03 选定 [M8 设计](../M8-design.md) §15 C3，“本机跑单测不走 turbo 的缓存”。
  - 主控 2026-12-05 裁定三个 test 任务都不缓存（`dfa976de`）。之后删掉不再起作用的 inputs、outputs 与两个和通用 `test` 相同的覆写，今天只有一个通用的 `test` 任务带 `"cache": false`（`turbo.json:45-48`，`91b3a7f3`）。
  - 改前本机 `make test-web` 的第二次是 0.43 秒的重放（`t6-red-replay`，16/16 缓存）；改后七个 test 任务都是 “cache bypass”，真跑 95–103 秒（`t6-green-1`–`-3`）。去掉 `cache: false` 的变异在静态（`t6-dry`，14 个 test 任务）与动态（连跑两次、第二次重放）两处都被抓住。
- **假时钟的 `now`，以配置一处代替“逐个写明”**（`1a85fbcf`）：`web/apps/web/vitest.config.ts:27` 的 `fakeTimers.now` 是 2026-12-01T04:00:00Z。不带 `now` 的假时钟从这一刻起，不读机器日期；测试自己的 `now` 盖过它。逐个写是 121 个文件，以后新加的照样会漏（P1b spec R8）。
  - 钉了之后被改写的三种情形，钉之前都普查过（静态，加一次动态的记录，5671 次装）：(a) 先 `setSystemTime` 后 `useFakeTimers()`，0 处；(b) 已装再不带参数装，3 处，只有 `date-filter-modal.test.tsx:27` 的时刻变了，照原意写了自己的 `now`；(c) 带选项不带 `now`，`web/apps/web` 里 0 处。
  - 守卫 `web/apps/web/fake-timers.test.ts` 四格（含 (b)、(c) 两种）：基线上 3 格失败（`t8-red-guard`）；去掉配置的 `now` 的变异败在第一格（`t8-mut-no-pin`）。全量 663 个文件、7298 个测试都过（`t8-pin-full`）。
- **`web/packages/*` 的移日期扫查**：照 `tf-sweep-*` 的做法，另加 `web/apps/web`。六处（应用与 editor、ui、utils、constants、i18n）各在 2026-12-31、2028-06-01、2032-01-01 的 12:00Z 跑一次，18 次全过（`t9-sweep-*`）；每处先以自检核位移确实到达（`t9-shift-self-*` 过，不注入的对照失败）。
- **`editor-block-menu.test.tsx:145`**：不改，在它之前加一行注释（`4d9e8097`；调用今在 `:146`）。它只假复制标记的那一对 `setTimeout`、`clearTimeout`，数的是这一个计时器；全假时 rAF 与 `Date` 也假，计数与结果都一样（`t9-block-menu-allfake-file`）。editor 的配置没有钉 `now`，全假反让 `Date` 从机器日期起。
- **日期的规则与期限**（主控 2026-12-05，P1b spec §2.3）：测试里与真实时钟比较、结果会随真实时间推移而变的写死日期——将来会过去的，或落在随时间移动的窗口里的——一律改为相对时钟，不论远近；一直停在过去一侧的不改。vitest、Go、e2e 三处各做一次全量普查，扫查只是兜底，期限同为 2032-01-01；不往 v0 之后的清单登记日期。
  - web（T9）：1313 行，P 841、V 472，没有 D、L；18 次扫查全过。
  - Go（T3、T10）：逐行归类 488 行，P 84、V 380、D 23、L 1。D、L 在 bootstrap 的 12 个文件里，都已修（`3c6977a6`）：D 拨过引爆日修前 RED、修后同一位移与不位移都 GREEN；L（`issue_search_test.go:132`）以去掉“先筛可见”的变异，修前存活、修后被杀。扫查照主控的 B 案只算小样（153 个测试，6 个失败，都是位移的假象）。整包也跑了（53 个失败，七种机理，都是假象），照停线不算结论；这 53 个测试的日期由全量的静态普查兜着。
  - e2e（T11a、T11b）：252 行，P 11、V 144、D 97、L 0。15 个 D 文件都已修（`79dd8ff9`、`ae6c4f77`、`b5f2ceac`；共用的 `nerveDay` 在 `d49c4562`），三种钟（nerve 的业务时钟、Playwright 进程、浏览器日历的年份窗口）各有 RED、引爆前的对照与 GREEN。扫查 9 个配置、248 个 chromium 测试，18 个失败（11 个测试），都是位移的假象；停在早段的 11 个测试由静态普查兜着。

本段关闭。

<a id="M7-M8-08"></a>
## M7-M8-08 测试与契约文件的行数

手写文件约 400 行的上限（硬规则）下，M7 各段记下的超线文件；行数是 `c79a6233` 上 `wc -l` 的。

- **来源** `RV/P2b-intake-list-edit-delete-review.md:77`（`server/internal/bootstrap/issue_write_locks_test.go` 403 行，再加行之前先拆；今天仍 403）。**何时验收：** 下一次往里加行之前按职责拆开，拆后各约 400 行以内、`go test -v` 的 `--- PASS` 同名同数；或 M8 统一拆。
- **来源** `RV/P2c-intake-assets-review.md:64`（`server/internal/bootstrap/ports_test.go` 522 行，下次动它之前先拆；今天仍 522）。**何时验收：** 同上一行。
- **来源** `RV/P3b-views-review.md:55`（`bootstrap/app.go` 397 行、三个测试文件略超）。`app.go` 一件已由 P3c 拆开（`dab60dd0`，今天 264 行）；`permission_matrix_test.go` 今天 452、`permission_matrix_seeded_test.go` 430、`project_write_locks_test.go` 426 行。**何时验收：** 三个测试文件在下一次加行之前按职责拆开（矩阵的表按列或按领域分文件），拆后各约 400 行以内，`TestPermissionMatrix` 的格数（P8 时 3703，台账 `t6-matrix-before`）与其余测试的 `--- PASS` 同名同数。
  - **处理结果（M8/P3a，矩阵一件）：** `permission_matrix_test.go`（452 行）按职责拆成三份（M8/P3a 的 T3，`ca872fd6`，纯搬移，标识符、注释与次序都不改）：留下的 240 行（头注释、列与格的类型、`matrixRows`、`matrixApps`、`TestPermissionMatrix`），新 `permission_matrix_exempt_test.go`（`matrixExempt`、`matrixExemptions`、`notTarget`，50 行；之后加豁免只动它，P3a 的 T7 在这里加 `audit`，53 行）与 `permission_matrix_prepare_test.go`（`matrixData` 与它的方法、`prepareMatrix`，174 行）。`go test -list` 的 856 个顶层名前后相同（`t3-list-same`），三段文本去掉空行之后按序逐行相同（`t3-moved-2`，对提交再核一次 `t3-moved-committed`），`TestPermissionMatrix` 3794 格全过、格名前后相同（`t3-matrix-cells-same`）（[P3a 阶段记录](../reviews/P3a-api-call-log-review.md) §4.8）。矩阵一件本段关闭，下一行的矩阵一件同此。另两份 `permission_matrix_seeded_test.go`（430 行）、`project_write_locks_test.go`（426 行）与下一行的 `e2e/stories/workspace/w3-workspace-settings.spec.ts`（今天 403 行）不在 M8 拆：[M8 设计](../M8-design.md) §11.3 定为 v0 之后的拆出的余项（附录 A 的 M7-M8-08.3*），收尾时连同验收条件移入 v0 之后的交接。
- **来源** `RV/P3c-favorites-review.md:59`（`permission_matrix_test.go` 452 行、`e2e/stories/workspace/w3-workspace-settings.spec.ts` 404 行；今天同）。**何时验收：** 矩阵一件同上一行；`w3-workspace-settings.spec.ts` 在下一次加故事之前按场景拆开，拆后各约 400 行以内、默认配置的条数与标题不变（`--list` 前后相同）。
- **来源** `RV/P3d-recents-review.md:62`（`api/modules/navigation.yaml` 893 行；今天同）。**何时验收：** M8 按资源（视图、收藏、最近访问）把契约分成几份 YAML（照其余模块的分法），`make gen-check` 无差异、生成的客户端与服务端代码不变；或写明契约文件不受 400 行约束的理由。
  - **处理结果（M8/P1，写明关闭）：** 取第二种：契约文件不受约 400 行的限制。依据是[总体设计](../../v0-design.md) §6.3 第 5 条（`:444`）：“接口描述按模块一个文件（3.1），不受这一条的限制（M2/P3a 评审）”。`api/modules/navigation.yaml` 893 行；同理的还有 `issue.yaml` 3285 行、`planning.yaml` 1880 行（收据 `t15-contract-lines`）。按资源拆开就违背“按模块一个文件”，所以不拆。本段关闭。

<a id="M7-M8-09"></a>
## M7-M8-09 服务端重复的帮手与登记

- **来源** `RV/P3b-views-review.md:91`（删除订阅者里校验 `project.deleted`、`workspace.deleted` 载荷的 `deletedProjects` 四份逐字相同——`server/internal/modules/issue/app/delete_rows_on_deletion.go:38`、`navigation/app/delete_rows_on_deletion.go:39`、`notification/app/deletion_events.go:47`、`planning/app/delete_rows_on_deletion.go:41`；各模块的 `app/purge.go` 七份除包注释外逐字相同，asset 另是一种）。**何时验收：** M8 评估之后，抽到 `shared`（或一个平台包）则四个订阅者与七个清理改用它，删除守卫、`TestPurgeScale` 与 [M6-M8-02](M6-closeout.md#M6-M8-02) 的清理守卫照常通过（与 M6-M8-02 的分页器一起做）；不抽则写明理由。
  - **处理结果（M8/P2a）：** 清理一半做完，与 [M6-M8-02](M6-closeout.md#M6-M8-02) 是同一件（M8/P2a 的 T3，`e9cddd59`..`5cb9cf1f`）：七份 `app/purge.go` 抽成 `server/internal/platform/purge` 一份，七个模块与 bootstrap 改用它，asset 另是一种、不并；`TestPurgeScale`、清理守卫与清理演练在搬移前后都过（[P2a 阶段记录](../reviews/P2a-events-review.md) §4.3）。清理一半本段关闭。`deletedProjects` 的四份一半不在 M8：已登记进 v0 之后（[M8 设计](../M8-design.md) §11.3 `:436` 的拆出的余项、附录 A `:743`），收尾时连同验收条件移入 v0 之后的交接。
- **来源** `RV/P2b-intake-list-edit-delete-review.md:78`（生成的网页客户端按路由决定数组参数的发法，`csvListPaths` 在 `web/packages/api-client/src/index.ts:35`；新的 CSV 列表要登记，今天只靠硬规则 03 §5）。**何时验收：** M8 把它变成能失败的检查：一个单测从契约里找出所有以逗号分隔的数组参数的路由，与 `csvListPaths` 比较，缺一即失败（以删掉其中一条的变异核）；或写明以硬规则与审查守的理由。
- **来源** `RV/P2b-intake-list-edit-delete-review.md:79`（非接受的收集箱删除路径里项目归档检查两次，无害，当时为保持纯搬移）。**何时验收：** M8 整理收集箱的删除时去掉多的一次（保留先于写的那一次），既有的删除组合测试与归档 409 的格照过；或写明维持的理由。

<a id="M7-M8-10"></a>
## M7-M8-10 列表规模的已知余量 B1–B5 与规模种子的附件

P3a 的工作区跨项目列表与 M4 泳道的修复（[泳道记录](../../M7-collaboration/reviews/M4fix-swimlanes-plan-review.md)）记下的五处余量；P3a 的工作区场景都在 M4 定、负责人认可的绝对线（20k，105.53 ms）之内（`RV/P3a-workspace-list-review.md:115`），绝对线管的是 20k 的列表 SQL；P8 的最终矩阵重跑 `TestIssueListScale`：`t8-list-scale` exit 0（`c79a6233`）：20k 的十项目·标签名排序对配对的项目列表 1.58 倍（列表 SQL 中位 71.8 对 45.6 毫秒；P3a 的 T7 1.61、最终树 1.51），十项目·负责人 1.43、关注者 1.43 倍（P3a 最终树 1.42、1.31），其余工作区场景 0.96–1.11 倍，都在 105.53 毫秒的绝对线之内；泳道的列表 SQL 中位 10k / 20k / 100k 50.4 / 104.2 / 566.8 毫秒（P3a 最终树 49.1 / 101.3 / 556.3），拥挤库 51.5 / 105.5 / 594.0 毫秒，在泳道修复的线（10k ≤ 66.7、20k ≤ 128.2）之内。

- **来源** `RV/P3a-workspace-list-review.md:55`、`:58`、`:83`；`RV/M4fix-swimlanes-plan-review.md:54`（B4：`label_name` 排序的相关子查询，十项目 1.61–1.67 倍，最终树 1.51 倍，`RV/P3a-workspace-list-review.md:112`；负责人 2026-11-20 接受 1.61 倍、交 M8）。**何时验收：** M8 改写这个排序键（例如先物化范围内的标签目录再连接，不再每行两次重读），`TestIssueListScale` 的十项目·标签名排序对配对的项目列表不过 1.5 倍、仍在绝对线之内，附前后的计划；或写明维持（负责人已接受）。
- **来源** `RV/P3a-workspace-list-review.md:84`；`RV/M4fix-swimlanes-plan-review.md:52` 的 B2（多项目列表连 projects，十项目的负责人、关注者场景 1.42 倍，计划里每行与每个项目比较）。**何时验收：** M8 让多项目列表对 projects 的比较不随行数线性（例如先物化范围内的项目），这两个场景对配对的项目列表不过约 1.2 倍并附计划；或写明维持（线性、在绝对线之内）。
- **来源** `RV/P3a-workspace-list-review.md:85`（泳道记录的 B1、B3、B5 与 100k 临时文件同在 M8 的清单里）。**何时验收：** M8 的规模清单列入这四项，各自照下面四行的验收；四行都有着落时本行关闭。
- **来源** `RV/M4fix-swimlanes-plan-review.md:52` 的 B1（第二次连 states，行 × 目录，线性；拥挤库最大的 Rows Removed 是 states 目录的循环 40,800 / 81,600 / 408,000，同一记录 `:30`）。**何时验收：** M8 让工作项列表对 states 的第二次连接不随“行 × 目录”增长（拥挤库里那个循环的 Rows Removed 明显下降），附前后的计划；或写明维持。
- **来源** `RV/M4fix-swimlanes-plan-review.md:53`（B3：附件数组的连接，与泳道的悬崖同一形状类；规模种子没有附件、按 `attachment_count` 排序未测；建议 M8 的规模种子加附件，收尾报告向负责人提一句）。**何时验收：** M8 的规模种子让范围内一部分工作项带附件，`TestIssueListScale` 加按 `attachment_count` 排序的场景，在 10k / 20k / 100k 上不越过绝对线并附计划；负责人知悉的一句随 P8 的收官报告（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) §2.13）。
- **来源** `RV/M4fix-swimlanes-plan-review.md:55`（B5：`filtered` 里的 `EXISTS` 筛选在哈希子计划与逐行相关探查之间翻转，`list_issue_subgroups.sql:30-51` 与另两条列表 SQL 的同一段，拥挤库 1.2–1.6 倍）。**何时验收：** M8 让这一段的计划不再随库的形状翻转（例如改写为半连接或补统计），拥挤库里 `member_assigned`、`member_subscribed`、`none`、`intersection` 四个场景对健康库不过约 1.2 倍，附计划；或写明维持（有界、不是悬崖）。
- **来源** `RV/M4fix-swimlanes-plan-review.md:56`（100k 空页仍写临时文件，三个窗口的排序；执行 520–540 ms）。**何时验收：** M8 的规模评估定是否让它不写临时文件（调 `work_mem` 或改排序），以 `EXPLAIN (ANALYZE, BUFFERS)` 的 temp 块为 0 核；或写明维持。

<a id="M7-M8-11"></a>
## M7-M8-11 web 作业的 20 分钟期限与 e2e 两片的增长（负责人定之后照做）

web 作业的期限是负责人 2026-11-17 定的 20 分钟。P7 合入的 main CI 46238411215 attempt 1 的 web 作业第一次在 main 上被期限取消（单测 16/16 个 turbo 任务都过、这一步 17m42s，慢 runner），只重跑失败的作业一次 attempt 2 全绿（web 804 秒、Unit 695 秒）（`RV/P7-web-favorites-recents-review.md:249`；台账 `t1-p7-main-web-a1`）。趋势与可选做法（Unit 一步拆成两个作业或按包分片、turbo 的测试结果缓存、期限提到 25 分钟）在 [P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) `:247`，P8 的阶段报告正式写给负责人；P8 检查点 1 的分支 CI 46260573034 上 web 742 秒（Unit 651）、e2e 两片 1121、823 秒（台账 `progress.md:127`）。**web 作业第二次被期限取消**：P8 的 T13 之后，分支 CI 46276683145（`1a8ed948`）attempt 1 的 web 作业在 1216 秒被取消（Lint 98 / Unit 1088，Unit 一步还没跑完）；自检查点 1 以来 P8 没有改网页的代码，同一份单测在检查点 1 是 Lint 57 / Unit 651，两步同比约 1.7 倍，同一 runner 映像 `ubuntu-24.04`、`20261122.23.1`——慢 runner，不是单测涨了。照下面第一行的规矩只重跑失败的作业一次：attempt 2 的 web 1050 秒（Lint 86 / Unit 921）过，越过 960 秒的报告线；同一次 attempt 2 的 e2e (1) 1131 秒（E2E 1010）失败于 H13 (page)（另一个原因，见 [M7-M8-20](#M7-M8-20)），e2e (2) 1237 秒（E2E 1107）过。主控 2026-11-29 已在同一会话里把这次取消连同 CI 三项的可选做法告诉负责人（入库的见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#46-给负责人) §4.6 A ①、§5、§9.5；台账 `progress.md:173`、`:199`、`:200`，收据 `wrap-ci-a1`、`wrap-ci-a2`、`wrap-ci-logs`）。

- **来源** `RV/P7-web-favorites-recents-review.md:249`（main CI 的 web 作业被 20 分钟期限取消，“进 M7 收官，由负责人定期限与拆分”）。**何时验收：** 负责人定下 web 作业的期限与拆分之后，M8 的 CI 工作照做，以之后连续三次 main CI 的 web 作业都在新期限的八成之内核；负责人决定维持 20 分钟时在此写明理由。在此之前，web 作业再被期限取消时只重跑失败的作业一次并报告负责人。
- **来源** `RV/P7-web-favorites-recents-review.md:217`（web 作业的时长趋势：Unit 一步 600 → 690 → 743 秒，M7 的每段都加几千行单测）。**何时验收：** 上一行的决定落地之后，M8 每段的阶段记录照 M7 的写法记 web 作业三步（Lint、Unit、Build）的秒数与 runner 映像；Unit 一步在慢 runner 上越过期限的八成时先报告负责人，不自行改作业结构。
- **来源** `RV/P6b-web-workspace-views-review.md:113`（检查点 0 的 web 作业 1078 秒、89.8%，Unit 一步在涨；“web 作业的期限与第 1 路的分界在 M7 收官时请负责人一并定”——web 的一半在此，分界的一半见 [M7-M8-25](#M7-M8-25)）。**何时验收：** M8 的 CI 复核用“三步同比例是 runner、Unit 单独变长才是代码”的判别法（`RV/P5b-web-intake-files-embed-review.md:120`）区分慢 runner 与单测的增长，结论写进复核的记录。
- **来源** `RV/P6a-web-project-views-review.md:117`（检查点 2 的 web 作业 1098 秒、91.5%，慢 runner 加上约 2,500 行单测）。**何时验收：** M8 的 CI 复核按 runner 映像（`.133`、`.376` 等）分开记 web 作业的时长，以慢 runner 上的最坏值与期限比；越过九成时先报告负责人。
- **来源** [P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) `:247` 的第 ③ 项（e2e 的增长：默认套件 M6 末 480 条 → P7 594 条，两片的 main CI 作业 P7 1095、1020 秒，离 30 分钟的报告线仍远，只报告；装浏览器的下载慢的几次——P1c 738 秒、P3b 检查点 2 的 19 分钟、P5b 检查点 2 的 758、762 秒、P6a 最终分支 225、216 秒，`RV/P1c-notification-api-review.md:84`、`RV/P3b-views-review.md:62`、`RV/P5b-web-intake-files-embed-review.md:102`、`RV/P6a-web-project-views-review.md:249`——属 [M6-M8-06](M6-closeout.md#M6-M8-06)）。**何时验收：** M8 的 CI 工作照 [M6-M8-01](M6-closeout.md#M6-M8-01)、M6-M8-06 复核每片与 35 分钟的余量与浏览器的安装；P8 没有给默认套件加故事（594 条，`t1-default-list`；最终矩阵复核 `t8-default-list` 594 条、195 个文件），M8 每加一份默认套件的故事，阶段记录照 M6、M7 的写法估两片的增量，估算越过 30 分钟先报告负责人。

**处理结果（M7/P8 合入之后，负责人 2026-11-30）：** P8 的 main CI 46294025580 attempt 1 的 web 作业又在 1200 秒被期限取消（Lint 96 / Unit tests 1055 秒，同一份网页代码在最终分支 CI 46290506827 是 66 / 701 秒，约 1.5 倍的慢 runner）——M7 期间第三次（P7 的 main、P8 的分支 46276683145、本次）；重跑的 attempt 2 用了 1176 秒（期限的 98%）。负责人 2026-11-30 定：web 作业的 `timeout-minutes` 由 20 改为 25（修复分支 `codex/m7-p8-cifix` 的 `1f35fd8d`，`.github/workflows/ci.yml` 的注释写明来历），不拆作业、不动别的作业与预算。本条不关闭：M8 照“何时验收”继续看 web 作业的余量（25 分钟 = 1500 秒，八成 1200 秒为报告线）与 Unit 一步的增长；拆分或缓存仍是可选做法，再改期限或结构须负责人同意。

**处理结果（M7/closeout，2026-11-30）：** 25 分钟之下的头两个数（收尾 T1 以 GitHub 的作业接口只读核过，收尾台账的 `t1-p8-ci-jobs`）：修复分支的分支 CI 46400611228（`38b583d4`）的 web 作业 957 秒（Lint 80、Unit tests 831、Unused code 5、Build 13 秒），是期限 1500 秒的 63.8%；修复分支合入之后的 main CI 46406483846（`d7f0a840`）的 web 作业 796 秒（Lint 65、Unit tests 683、Unused code 4、Build 10 秒），53.1%——“之后连续三次 main CI 的 web 作业都在新期限的八成之内”的第一次。第二次是收尾的首次 main CI 46429329789（`d7c08675`，收尾 T6 同样只读核过，`t6-ci-jobs`）的 web 作业 797 秒（Lint 65、Unit tests 691、Unused code 4、Build 10 秒），53.1%。其间收尾的分支 CI 46423130019（`cbdbf006`）的 web 作业用了 1195 秒（Lint 95、Unit tests 1043、Unused code 6、Build 19 秒），79.7%，贴着八成（1200 秒）、未越过：同一份网页代码合入之后在 main 上 797 秒，Lint 与 Unit tests 两步同比约 1.5 倍，是慢 runner、不是单测涨了；它是分支 CI，不计入这三次，只报告。第三次是收尾的第二次 main CI，它的 web 作业写在仓库外的集成收据（主目录的 `.superpowers/sdd/M7-closeout-integration-<日期>/`）与 M7 的最终报告，由 M8 的第一个阶段回填进本条；三次里任何一次越过八成（1200 秒）即在本条照实写、计数从下一次重来，并告诉负责人。本条不关闭。

**处理结果（M8/P1，回填第三个数）：** 上一段说的第三个数：M7 收尾的第二次 main CI 46443794839（`1302cb43`）attempt 1 的 web 作业 787 秒（Lint 63、Unit tests 682、Unused code 4、Build 10 秒），是期限 1500 秒的 52.5%，runner 映像 `ubuntu-24.04`、`20261122.23.1`。出处是主目录的集成收据 `.superpowers/sdd/M7-closeout-integration-20261130/IR/receipt.md:6`（作业 787 秒、Lint 63 / Unit 682）；Unused code、Build 两步的秒数与映像由 M8/P1a 的 T1 以 GitHub 的作业接口与作业日志只读取得（P1a 台账的 `t1-ci-46443794839`，作业 141935614918）。连同上一段的 796 秒（46406483846）、797 秒（46429329789），25 分钟之下连续三次 main CI 的 web 作业都在八成（1200 秒）之内（53.1%、53.1%、52.5%），第一行“何时验收”要的三次已满。这一行照 [M8 设计](../M8-design.md) §11.2（`:430`）由 M8 的收尾以指针关闭；其余几行（web 作业三步的秒数与映像、Unit 一步的增长、e2e 两片的余量）照各自的“何时验收”继续，CI 的结构属 M8/P1b。

**处理结果（M8/P1b）：** web 作业照负责人的决定拆成两个；11.2–11.5 四行的结论分开写（[P1b 阶段记录](../reviews/P1b-ci-structure-review.md) §5、§6）。
- **P1a 合入后的 1256 秒**：P1a 的 main CI 47315205446 的 web 作业 1256 秒，是 1500 秒的 83.7%，越过八成的报告线。同树同映像的分支 CI 47307054481 是 790 秒，Lint 与 Unit 两步同比约 1.65、1.63 倍，是慢 runner；P1a 的主控已报告负责人（[P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §9）。
- **web 的组成**（`a505563c`）：负责人 2026-12-03 批准 [M8 设计](../M8-design.md) §15 C5 (a)，2026-12-05 定组成。
  - web 矩阵 `[1, 2]`，各 25 分钟，期限不变。web 应用的 vitest 按文件对半分（`make test-web-shard WEB_SHARD=<路>/2`，vitest 的 `--shard`）；生成物检查、Lint（含类型）、Unused code 与 Build 只在第 1 个，各包的单测在第 2 个。e2e 的 `needs: [server, web]` 不改，等两个 web 作业。本机 `make test-web` 照旧全跑。
  - 两路的文件合起来是全集、两两不交（`t5-web-partition`）；`make -n` 的五格（`t5-make-n`）与台账的 `ci-shape.py` 守着组成，七个变异各被抓住。
  - 分支 CI 1、2、3：web (1) 461、467、511 秒（30.7%、31.1%、34.1%），web (2) 421、429、413 秒（28.1%、28.6%、27.5%）。web (1) 是 332 个文件、3816 个测试（分支 CI 1 在 T8 的守卫之前，331、3812），web (2) 是 331、3482 加各包的单测，与同一 HEAD 上本机的数相同；web (2) 的四步是 skipped。分支 CI 3 与分支 CI 2 代码相同，web (1) 的 Lint、Unit 同比慢约 14%，是 runner（同一记录 §5）。
  - 以后要把各包的单测换到别的作业，须负责人。
- **11.2**（每段记 web 各作业的各步与映像）：本段起按两个 web 作业立表，每个作业写它自己的映像（同一记录 §5，七次 CI）。继续：P2–P8 各段照记，收尾以指针关闭。
- **11.3**（判别法）：写进同一记录 §5。同一棵树、同一映像的两次，只比两次都不短于 30 秒的步，它们的比相互之差不到一成五即是 runner，只有单测一步单独变长才是代码。用于 P1a 的 1256 对 790 秒：Lint 1.651、Unit 1.626，相差 1.5%，是 runner。分支 CI 1 → 2 照算：server 与 web 各长步的比在 0.96–1.04 之间；分支 CI 2 → 3（同一棵树，只差文档）有两个长步的作业相差 0.5–12.5%，都是 runner。本段关闭。
- **11.4**（按映像分开记，以慢映像的最坏值比期限）：同一记录 §5、§6 按作业逐个写映像。本段三次的 21 个作业都在 20261129.29.1，没有一个过八成（最大的 e2e (2) 1235 秒，58.8%，分支 CI 3，与分支 CI 2 同代码、慢的机器）。20261122.23.1 上没有本段的样本，慢映像照倍数估（server 与 e2e × 1.30，web × 1.7，§6.2）。继续（P8、收尾的余量验收）。
- **11.5**（e2e 每片的余量）：本段不加故事，默认套件 605 条。照设计 §9 估到 P6，最坏一片约 1784 秒（35 分钟的 84.9%）；以本段的实测（分支 CI 2 的 e2e (2) 1111 秒）估约 1613 秒（76.8%），以分支 CI 3 的 1235 秒（同代码、慢的机器）估约 1775 秒（84.5%）（§6.3）。负责人 2026-12-05 定：等 P4 的分支 CI 之后按实测（各片、按映像）再定，越线即报告。两片不均（P1a 阶段记录 §7 的第 2 条）的新数也在 §6.3：两片的活只差约 4%，不均主要是 runner。继续（P4 的分支 CI 之后主控按实测报负责人；P8 验收）。

**处理结果（M8/P4，11.5）：** P4 加了 8 条页面故事，默认套件 611 → 619 条（`t10-default-list`）：K10 (page) 两条落 e2e (1)、K12 (page) 六条（两个文件）落 e2e (2)（`t10-shard1-list`、`-shard2-list`，`--shard` 按文件分）；本机整套 619 passed，每条时长之和 1946.6 → 1867.7 秒、墙钟 290.7 → 281.2 秒，新故事本机 e2e (1) +5.0、e2e (2) +18.8 秒（spec 估的上界 187 秒）。以 P3b 与 H20 修复的六次 CI（都在 20261129.29.1）为底照 P4 spec §2.12 的两种算法重算（`t10-margin`）：e2e (1) 1109–1135 秒（52.8–54.0%），以最慢的 1202 秒为底 1208 秒（57.5%）；e2e (2) 1189–1217 秒（56.6–57.9%），以最慢的 1227 秒为底 1251 秒（59.6%）。分支 CI 1（48441204242，20261129.29.1）：e2e (1) 1148 秒（54.7%），e2e (2) 964 秒（45.9%）；CI 上新故事 e2e (1) 8.1、e2e (2) 33.5 秒，比本机慢 1.6–1.8 倍，以它再算（`t12-margin-ci`）至多 60.5%。没有一片过八成；装浏览器一步若像 P2d 那次多出约 700 秒，以上面的估计任一片都会越线，以分支 CI 1 的实测 e2e (1) 越线、e2e (2) 差 28 秒（1652 秒）。负责人 2026-12-05 定的“等 P4 的分支 CI 之后按实测（各片、按映像）再定”由主控在 P4 收尾时以 [P4 阶段记录](../reviews/P4-web-pages-review.md) §6 的证据与 P4 spec §7 第 1 条的选项问负责人；负责人定了之后由主控在此补一句。继续（负责人的决定；P8 验收）。

**处理结果（M8/P5，负责人 2026-12-10）：** 主控在 P4 收尾时以 [P4 阶段记录](../reviews/P4-web-pages-review.md) §6 的证据与 [P4 spec](../specs/P4-web-pages.md) §7 第 1 条的选项问负责人，负责人取 (e) 维持 C4（设计 §15 C4：Playwright 的系统依赖维持在线安装，35 分钟的期限吸收得了，再超时照环境原因只重跑一次；不改 e2e 的作业结构与期限）。P4 的五次 CI 都在 20261129.29.1，e2e 最慢的一片是合入后的 main CI 48473953391 的 e2e (2) 1209 秒（57.6%），没有一片过八成（P4 阶段记录 §5）。11.5 关闭；余量的验收照 11.4 在 P8 与收尾。

<a id="M7-M8-12"></a>
## M7-M8-12 被超过的读与 `SessionChangedError`

P7 的 fix1 之后由只读子代理普查、主控按行核过的一类（`RV/P7-web-favorites-recents-review.md:207-213`；`:207` 是总述，`:213` 是它给的验收）：以 `useSessionSWR` 读、取数经 `Reconciled`/`ReconciledByKey` 的 `fetch`（被超过给 `undefined`）、读者把 `data === undefined` 当“没答/没有”的地方，被别处直接的读超过时会停在加载态。P5b 另记了同一族的 `SessionChangedError`。统一的读法照 fix1：读者在没有 data、没有 error、不在 validating 时再读一次，或 `Reconciled` 的读者经一个共用的帮手。

- **来源** `RV/P7-web-favorites-recents-review.md:208`（① 通知预览的 `useProjectRead`，`web/apps/web/core/components/workspace-notifications/root.tsx:106`：被直接的 `fetchProject` 超过而对方答无角色或失败时，预览永远停在 `PreviewLoading`；确定的形状，触发少见）。**何时验收：** 一格“扣住预览的项目读 → 别处的直接读超过它并答无角色 → 预览不停在加载（提示并清选中）”，去掉修法的变异让它失败；或写明维持的理由。
- **来源** `RV/P7-web-favorites-recents-review.md:209`（② 个人页侧栏 `use-profile-member.ts:37` 的 `members.data === undefined` → “loading”：被成员下拉等直接读超过时骨架永远不走、页头名字空白；可能）。**何时验收：** 同上一行的形状，一格“扣住成员读 → 别处的直接读超过并答 → 侧栏不停在骨架”；或写明维持的理由。
- **来源** `RV/P7-web-favorites-recents-review.md:210`（③ 迭代详情页、④ 模块详情页以 `cycle === undefined && read.data !== undefined` 判找不到：被超过则 Loader 永远代替“找不到”；今天 `fetchCycle`、`fetchModule` 只由同一个键调，SWR 自己丢弃同键较旧的答，潜在、今天触发不了）。**何时验收：** M8 采用统一读法时这两页一并改，或写明“只由同一个键调”的前提，并以 `git grep -n "fetchCycle\|fetchModule"` 核调用方仍只有那一个键。
- **来源** `RV/P7-web-favorites-recents-review.md:211`（⑤ 视图页的读 `use-view-page-read.ts:53` 被超过时抛 `NoViewDraftError`、被 `noDraftIsNoFailure` 吞掉，显示 `ViewNotFound`；唯一的异键超过者是同一视图在 `PROJECT_VIEW_PAGE` 与 `WORKSPACE_VIEW_PAGE` 下各读一次，边缘）。**何时验收：** 一格单测“同一视图在两种页类型下各读一次、一方超过另一方 → 不显示 `ViewNotFound`”，或写明维持的理由。
- **来源** `RV/P7-web-favorites-recents-review.md:212`（另一类：`browse/[workItem]/layout.tsx:66` 与其余 `DetailResource` 读者被超过时抛 `SessionChangedError`，browse 页显示通用的错误空态；边缘的列表页、`use-planning-names.ts:82`、`inbox/root.tsx:71`、`directory-read.tsx:31` 的反向情形与归档工作项页的两键）。**何时验收：** browse 页一格“读被超过（`SessionChangedError`）→ 不显示错误空态、照新的读显示”；边缘各处逐个写明维持或随统一读法改。
- **来源** `RV/P5b-web-intake-files-embed-review.md:177`（`SessionChangedError` 不算失败的规则在三处——`WN/root.tsx:222`、`IN/content/root.tsx:131`、`C/components/issues/peek-overview/root.tsx:111`——都没有测试，变异 `t6b-fix-mut-session-changed-failure` 存活；通知预览的判定以它结束时判为浮层并锁定）。**何时验收：** 照原条：三处各一格（读答 `SessionChangedError` 时不画失败界面、照所持的判定或显示），那个变异与另两处的同类变异被杀；通知预览的判定分成三态（嵌入、浮层、未定则再读），`SessionChangedError` 与“读成而 store 没有详情”都走“未定”，一格钉住。

<a id="M7-M8-13"></a>
## M7-M8-13 列表挂载与读的去重

都是 M4、M6 的共用挂载或读的既有形状，M7 的页面接上它们时记下；P6b 在工作区视图页上修了“挂载不选回”的一种。

- **来源** `RV/P5a-web-intake-review.md:149`（M4 的工作项列表每次挂载同一个 `GET /api/v0/projects/{id}/issues?…&limit=100` 发两次，只在列表与收集箱之间来回也是两次，`t11-explore-4`、`-5`）。**何时验收：** M8 的列表整理让一次挂载只发一次这个读，以页面故事的请求集或挂载的单测核（来回一次各一次）；或写明两次的来由与维持的理由。**已做**（2026-12-25，发布前修复）：每次打开一个页面只读一次整表，`page-opened-again.test.tsx` 按布局各核一格；在浏览器里核过列表与收集箱来回。
- **来源** `RV/P5a-web-intake-review.md:152`（收集箱提交之后重取这一代取过的每一份筛选：`intake.store.ts` 的 `fetched` 只增不减，整审 O3）。**何时验收：** M8 定只重取当前显示的一份、其余标成待读，以 store 单测“试过 N 种筛选之后提交只发一个列表读、切回别的筛选时再读”核；或写明维持（P5a spec §2.3 的字面）。
- **来源** `RV/P6a-web-project-views-review.md:198`（列表挂载在“同一页的列表读还在途时离开又回来”时不再选回自己的列表，`C/hooks/use-issue-list-mount.ts:67`；整审 O6，M6 的迭代、模块页同形状）。**何时验收：** 与下面 `RV/P6b-web-workspace-views-review.md:208` 一行一起在共用的挂载 hook 里解决，项目视图页以“扣住 A 的列表读 → 进 B → 回 A”一格核。**已做**（2026-12-25，发布前修复）：选列表与读列表分开，见 [frontend-changes 3.9](../../frontend-changes.md#39-发布前修复回读时留在原处2026-12-25)；`use-list-read.test.tsx` 七种页面各一条，`page-opened-again.test.tsx` 六种布局各一条。
- **来源** `RV/P6a-web-project-views-review.md:199`（以 `viewId`、项目 id 为 key 的宿主不随会话重挂：另一个标签页换了账号之后，开着的删除确认框持有旧会话读到的 `View`、页头的 `switcherOpened` 留着；整审 O7，M6 的 `ModuleActionsHost` 同样）。**何时验收：** M8 统一“弹窗与页头的状态随会话结束”时一并定，以一格“换会话 → 开着的确认框关上、切换器的状态复位”核；或写明维持（nerve 照新账号的权限答，不越权）。
- **来源** `RV/P6a-web-project-views-review.md:202`（另两处“每次挂载读自己的”与 P6a m1 同形状：`browse/[workItem]/layout.tsx:65-69` 与 `C/components/inbox/content/root.tsx:108-112` 的键里没有“哪一次挂载”，没有核）。**何时验收：** 照原条：M8 读到底；它们的取数对“被后一次超过的读”若是拒绝，就照 P6a 的 `noDraftIsNoFailure` 改并补一格乱序的读，不是则写明。
- **来源** `RV/P6b-web-workspace-views-review.md:203`（列表先于项目答到时按行补读项目：`C/store/issue/helpers/issue-list-read.ts:130-134` 逐个 `fetchProject`，工作区页的首读多出每个项目至多一个 `GET /api/v0/projects/{id}`，次数由两个读的竞态定）。**何时验收：** 照原条：随 M8 的列表整理定首读等工作区的项目列表或把补读并成一次，以首读的读表核；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:208`（列表挂载不选回，M4 的共用挂载 hook `C/hooks/use-issue-list-mount.ts:64-78`：同键的读在途时再挂上，SWR 并进那一次、不 `select`；P6b 在工作区视图页上以布局根挂载时的 `selectIssues` 修了，项目页、迭代页、模块页、项目视图页照旧；剩下“一次列表读之内离开又回来、其间偏好被别处改了”的一种停在骨架上）。**何时验收：** 照原条：M8 在共用的挂载 hook 里一起解决（让“同键在途”蕴含“同一种查询”，键里带上这一页的查询；或并进之后选中的绑定既没有值也不在读时另读一次），以“扣住 A 的首读 → 离开 → 改 A 的偏好 → 回来”与项目页的同形状各一格核；或写明维持的理由。**已做**（2026-12-25，发布前修复）：同上一条；其间改了显示设置的，为选好的那张另读一次。
- **来源** `RV/P6b-web-workspace-views-review.md:219` 的工作区一侧（工作区视图页的宿主以 `globalViewId`、`workspaceSlug` 为 key、不随会话重挂，与 P6a 的同形状）。**何时验收：** 与上面 `RV/P6a-web-project-views-review.md:199` 一行同一次定、同一格的形状在工作区视图页上再核一次。

<a id="M7-M8-14"></a>
## M7-M8-14 读失败与拒绝之后的入口

- **来源** `RV/P5a-web-intake-review.md:153`（收集箱下一页的读失败之后没有专门的重试入口：骨架留在列表底部，下一次渲染或滚动再试；整审 O4）。**何时验收：** M8 定是否给下一页的读失败一个重试入口（与 [M6-M8-12](M6-closeout.md#M6-M8-12) 的“可重试的说明”同一种），以扣住下一页的读答 500 的一格核；或写明维持（滚动即再试）。
- **来源** `RV/P5a-web-intake-review.md:154`（内容修改被拒为“不在收集箱”之后的提示：重读答 404 时提示一次，重读读到 `intake` 为 `null` 时提示两次相同的 `errors.issue_intake_not_found`；推断，页面上未核）。**何时验收：** M8 以页面测试核两种情形各提示一次（原条的可选修法：`content/root.tsx:162` 宿主的条件加 `&& !outOfIntake`，配一格先经 `useIssueOperations().update` 的页面测试，未核）；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:211`（目录的读失败没有人说：`C/hooks/use-workspace-label-catalog.ts:23-25` 不取 SWR 的 `error`，标签选项不全、行上的标签没有名字，没有提示也没有重试；与外壳读工作区状态、偏好、项目的写法相同）。**何时验收：** 照原条：M8 定旁路的读失败时要不要提示与重试（与外壳的几个读一起），定了就各以一格核；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:212`（工作区视图列表页读失败时收起已有的已存行，只画默认四行与“失败、重试”；P6a 的项目视图列表页同形状）。**何时验收：** 照原条：M8 定失败时是否保留已有的行，项目、工作区两页各一格核；或写明维持的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:183` 的第三件（资产的写被拒——`issue.intake_closed`、`issue.intake_disabled`——之后页面不重读条目、上传的控件留着，P5b spec §2.2、预检 m7）。**何时验收：** M8 定被拒之后重读条目、上传的控件随之消失，以 H11 (page) 的一格（上传在途时别处关了条目或关了收集箱）核；或写明维持的理由。

<a id="M7-M8-15"></a>
## M7-M8-15 共用控件的可及名与焦点

M4、M5 起的共用控件在 M7 的页面上显出的可及名与焦点的缺口；M8 的全应用键盘与焦点核对（[M7-M8-22](#M7-M8-22)）一并做。

- **来源** `RV/P4-web-notifications-review.md:147`（共用的 `DateDropdown` 的名字不带所选的日子：按钮的 `aria-label` 恒为 placeholder，`core/components/dropdowns/date.tsx:102`；主控 T15 裁定交 M8 以“字段，值”统一）。**何时验收：** M8 让所有带字段名的选择控件读作“字段，值”（时间选择的 “Time, 12:30 AM” 是参照），`DateDropdown` 选了日子之后名字带日子，以单测与受影响故事的定位核；或写明维持的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:172`（共用编辑器在表单里困住 Tab：`ListKeymap` 在编辑器没有 `tabIndex` 时吞掉列表之外的 Tab 与 Shift+Tab，M4 的新建弹窗被困，详情、浮层与收集箱详情的描述按代码同样；新建弹窗描述的 textbox 没有可及名）。**何时验收：** 照原条：每个把编辑器当表单一栏的地方，Tab 与 Shift+Tab 在列表之外能离开描述（根上让 `ListKeymap` 放行，或每处给非正的 `tabIndex`，二选一并写明），描述的编辑器有可及名，三种引擎的页面故事核 M4 的新建与编辑弹窗、详情与浮层；或负责人决定维持现状并写明理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:174`（删除链接没有成功的提示；链接的加、改、删之后焦点可能落到 `body`——重读在途时详情换成 “Loading”，打开弹窗的按钮一起卸下）。**何时验收：** 照原条：删除的提示也由活得比列表久的作用域判（同新建、修改），收集箱详情与浏览页的详情各以页面故事核删除之后的提示，并核加、改、删链接之后焦点不落 `body`（写明落点）；或写明不提示、不还焦点的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:183` 的第一件（共用组件的焦点轮廓是否被 `overflow-hidden` 裁掉，今天在 `HO/M3-closeout.md:77` 的末句，记录写时是 `:51`、`:53`；`RV/P6a-web-project-views-review.md:203` 同一条照旧）。**何时验收：** M8 以键盘走到 M7 页面上的共用组件（下拉框、菜单、`IconButton` 等），三种引擎核焦点轮廓完整（照 M6 的 `e2e/acceptance/g19-focus-outlines.spec.ts` 的写法）；有被裁的就改（例如内缩的焦点环），或写明维持的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:183` 的第二件（链接折叠栏里的加号按钮没有名字：`C/components/issues/issue-detail-widgets/links/quick-action-button.tsx:31-33`、`links/root.tsx:37`，预检 O4）。**何时验收：** 给它一个经 `t()` 的名字（en 与 zh-CN 同一提交，过 `check:sync`），以单测按名字找到它核。
- **来源** `RV/P6a-web-project-views-review.md:200`（“更新视图”被拒之后的焦点：在途时按钮是原生 `disabled`，落定之后 240 毫秒才恢复，被拒一支没有落点也没有故事；推断）。**何时验收：** 照原条：M8 的全应用核对里在 H12 (page) 被拒的一步（`e2e/stories/collaboration/h12-project-view-page.spec.ts:303-308` 一带）以键盘按一次、记三种引擎的焦点，再定是否落回按钮。
- **来源** `RV/P7-web-favorites-recents-review.md:224`（命令面板晚到的命令：面板开着时页面的上下文命令组晚到，cmdk 的选择停在原先的第一项，键盘的人按 Enter 得到的不是页面列在最前的命令；M4 的工作项命令与 Plane 同一类）。**何时验收：** 照原条：M8 定面板在命令组变化时把选择移回第一项（或等页面命令注册之后再开），以一格“命令组晚到之后 Enter 执行页面列在最前的命令”核；与 [M6-M8-21](M6-closeout.md#M6-M8-21)（打开子菜单时没有选中的行）一起定。

<a id="M7-M8-16"></a>
## M7-M8-16 视图的合同默认值与显示

- **来源** `RV/P6a-web-project-views-review.md:191`（看板的 “Load more ↓” 被同一列吸底的快速新建条盖住：两者都 `sticky bottom-0`，指针点不到；M4/M6 共用的看板，项目页同样）。**何时验收：** 照原条：M8 让两者不叠（按钮在快速新建条之上，或快速新建条不吸底），在项目页与视图页的看板上以指针点 “Load more ↓” 各核一次；或负责人决定维持现状并写明理由。
- **来源** `RV/P6a-web-project-views-review.md:194`（合同默认值的第三份：“Add view” 的默认显示与属性 `NEW_VIEW_CONTENT` 在合同 `ViewCreate` 的说明与服务端的 `DefaultListDisplayFilters` 之外；合同的默认一变三处都要改）。**何时验收：** 照原条：M8 定一个来源（网页不发显示与属性、由 nerve 给默认，或从合同生成常量），H12 (page) 的请求体与读回照之改；或写明保留的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:219` 的工作区一侧（合同默认值又多一份 `WORKSPACE_VIEW_CONTENT`，`C/store/views/view-content.ts`，表格版）。**何时验收：** 与上一行同一次定，H13 (page) 的请求体与读回照之改。
- **来源** `RV/P6a-web-project-views-review.md:197`（视图在别处被改之后，这一页的“更新视图”会自己出现：`hasAdditionalChanges` 拿草稿比 store 里最后答到的一份；整审 O2，推断）。**何时验收：** 照原条：M8 定让 `hasAdditionalChanges` 比播种时的那一份并以单测钉住，或维持并写明理由。
- **来源** `RV/P6b-web-workspace-views-review.md:202`（没有条件的已存视图存不了只改显示：“Update view” 在只在有条件时出现的筛选行上；项目视图同）。**何时验收：** 照原条：M8 定“更新视图”在没有条件时也可达（例如放到页头），以项目视图与工作区视图各一格核；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:210`（默认视图的显示：① 这一会话改过的内存副本盖过浏览器，第二个标签页的改动要重载才跟上；② 读回的 `order_by` 只验是字符串，另存把它原样放进请求体）。**何时验收：** 照原条：M8 定两处的取舍（① 只在写浏览器失败时才记内存；② 读回时按 `IssueListOrder` 的词表验），各以单测核；或写明维持的理由。
- **来源** `RV/P7-web-favorites-recents-review.md:218`（视图列表页头只开“收藏”时筛选按钮不亮：照 P6a 传 `isFiltersApplied={false}`，只开负责人筛选时同样；模块列表页头读 `isFiltered`）。**何时验收：** 照原条：M8 定视图列表页头是否也读 `viewFiltersApplied`，以页面一级的格核；或写明维持的理由。

<a id="M7-M8-17"></a>
## M7-M8-17 同名状态与标签 store 的两份

状态与标签的目录里两件与归档无关的事。已归档项目的状态网页读不到见 [M7-M8-26](#M7-M8-26)，状态 store 的回落没有归档守护（R32）见 [M7-M8-27](#M7-M8-27)。

- **来源** `RV/P6b-web-workspace-views-review.md:195`（R31 同名状态的选项不带项目标识：工作区页的状态选项是各项目 `getProjectStateIds` 拼起来的，同名状态各一项、看不出是哪个项目的；要带标识就是 M4 共用的筛选配置的改动）。**何时验收：** 照原条：M8 定选项带项目标识，以单测钉两个项目的同名状态各自可辨；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:209`（标签 store 两份都持有时一律取项目的那一份，`C/store/label.store.ts:126-135` 不比哪一份答得新；视图 store 以 `answeredAt` 取新的一份）。**何时验收：** 照原条：M8 给状态 store 加回落的判断时（[M7-M8-27](#M7-M8-27)）一并定标签 store 要不要比 `answeredAt`，定了就以一格“项目的列表早读、目录刚读 → 取新的一份”核；或写明维持的理由。
  - **处理结果（M8/P5）：** 定为比 `answeredAt`，与状态 store 一起（M8/P5 的 T9，`fc6aadb2`；[P5 spec](../specs/P5-correctness.md) §2.9 第 2 项、R7，主控确认 R7）：状态与标签两个 store 在项目自己的列表与工作区目录里它的那一部分都在时，取 `answeredAt` 较新的一份（私有的 `listsOf`；`getProjectStates`、`getProjectLabels` 与单个的 `stateMap`、`labelMap` 同理；目录的一份仍先过 `joinedAndUnarchived`），同视图 store 的做法。`store/state.store.catalog.test.ts` 与 `store/label.store.catalog.test.ts` 的“项目的列表早读、目录刚读 → 取新的一份”各一格在旧代码上失败（今天一律取项目的），“项目的列表刚读”两格照过；`t9-mut-state-newest`、`t9-mut-label-newest` 各死在自己的格。`state.store.test.ts:215-217` 的一格两个读对调（它的假目录不列 web 的状态，nerve 对已加入的项目永不如此答；主控的 Ruling，断言不变）。见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.7。本条关闭。

<a id="M7-M8-18"></a>
## M7-M8-18 网页代码的结构整理

不改行为的整理候选；每一件都以既有的格与故事照过为底，改了的给能失败的变异。

- **来源** `RV/P6b-web-workspace-views-review.md:205`（`core/store` 的产品代码里从 components 引常量的只剩 Plane 留下的 `power-k.store.ts:9-11`）。**何时验收：** M8 把这几个常量移到 store 或 constants 一侧，`git grep -n "@/components" -- web/apps/web/core/store ':!*.test.*'` 为空；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:206`（`useIssuesActions` 在每个读者上无条件调七个类型的命令 hook 再 `switch`，`C/hooks/use-issues-actions.tsx:69-76`；每加一种页面，所有页面多付一份）。**何时验收：** 照原条：M8 的代码整理定是否改成每页经 context 提供自己的命令（M4、M6、P6a、P6b 的共用代码一起改），改则各页的命令格照过；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:207`（`common/applied-filters/{members,date}.tsx` 与 `project/applied-filters/` 的两份逐行相同，仍被视图列表页读；P6a 限定复审 O4，`RV/P6a-web-project-views-review.md:185`）。**何时验收：** 照原条：M8 让视图列表页读项目页的两份、删 `common/` 的两份，以 `choices.test.tsx` 与 H12 (page) 核；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:213`（`joinedAndUnarchived` 的两个读者各有一半没有格：`filters-hoc/workspace-level.tsx:61` 的项目选项、`IL/empty-states/global-view.tsx:57` 的“未归档”一半）。**何时验收：** 照原条：M8 各补一格，读者漏调它的变异让格失败。
- **来源** `RV/P6b-web-workspace-views-review.md:214`（同一判断的另三份：M4 的 `IL/group-columns.tsx:213`、`:272`，P5 的 `C/hooks/use-intake-counts.ts:19` 仍各自写“成员、未归档”）。**何时验收：** 照原条：M8 改用 `joinedAndUnarchived`（收集箱那一处另加开关），各自的格照过；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:215`（永不画的 mutation loader 另三份：`IL/roots/project-layout-root.tsx:101`、`planning-page-layout-root.tsx:118`、`project-view-layout-root.tsx:96`）。**何时验收：** 照原条：M8 一并删，三个根的格照过；或写明维持的理由。
- **来源** `RV/P6b-web-workspace-views-review.md:216`（M6 两个页头给快捷操作传一个从不挂上的 `parentRef`，`cycles/quick-actions.tsx:115`、`modules/quick-actions.tsx:115` 无条件画 `ContextMenu`）。**何时验收：** 照原条：M8 照 `VC/quick-actions.tsx` 把 `parentRef` 改为可选、两个页头不传，迭代、模块详情页的测试照过；或写明维持的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:181`（负责人与模块的集合帮手两份同形：`C/lib/assignee-set.ts` 的 `assigneesAfter`、`assigneeSetChange` 与 `C/lib/planning-directory.ts:67`、`:80` 的 `modulesAfter`、`moduleSetChange`）。**何时验收：** 照原条：M8 的整理合成一份按 id 集合的改动与一对帮手（M4、M6 的调用方随之改名，`moduleSetChange` 与 `assigneeSetChange` 的“没变”定一种），既有的格与变异照旧过；或写明保留两份的理由。
- **来源** `RV/P5b-web-intake-files-embed-review.md:182`（嵌入的关闭收成容器一处、任何状态都画：今天通知预览里的关闭分在几处，写之后的重读在途或失败时嵌入里没有 Close，一次打开里至多四个不同的 Close，关闭有 “Close” 与 “Close the peek view” 两个名字，窄于 768 像素的页面没有走过）。**何时验收：** 照原条：收成一处之后，嵌入在写之后的重读在途与失败时有 Close（一格在 store 不给详情时断言它、按下经落点）；读落定时 Close 不换元素，持有焦点时焦点不落 `body`（一格）；H2–H4 (page) 的 Close 断言挪到等页头之后；预览里的关闭一个名字或写明两个名字的理由；以窄于 768 像素的宽度在扣住判定的读与写之后的重读时各核一次能按 Close 回到列表；或负责人决定维持现状并写明理由。
- **来源** `RV/P6a-web-project-views-review.md:195`（`make build` 清掉 `.react-router` 的路由类型，之后 `tsc --noEmit` 与变异的命令在路由文件上报错，要先 `pnpm --filter web exec react-router typegen`；P8 的简报同样要求）。**何时验收：** 照原条：M8 的本机门禁让 `make build` 之后类型照旧可用（`make build` 末尾重跑 typegen，或 tsc 前置 typegen），以一次 `make build` 之后直接 `tsc --noEmit` 通过核；或写明维持的理由。

<a id="M7-M8-19"></a>
## M7-M8-19 自动保存与写的竞态

M4 的描述自动保存 hook（`web/apps/web/core/components/editor/use-confirmed-autosave.tsx`）在 M7 的页面上显出的两种竞态与一处修复的来历。

- **来源** `RV/P5a-web-intake-review.md:150`（描述编辑器的自动保存窗口里工作项被重读：块 id 的迁移还在 1.5 秒的去抖里时，一个在轮次里重读工作项的写让详情的正文撤下，编辑器卸下时挂起输入，重挂之后显示 “Your unsaved input has been preserved…”、页头一直 “Saving”，之后换行被离开确认挡住；M4 的详情同样）。**何时验收：** M8 以一格（hook 与 store 一起渲染：迁移在去抖里时评论触发重读）核不再挂起输入、不出“已保留输入”、离开不被确认挡住——改挂起的判断或重读期间保留正文，二选一并写明；或写明维持的理由。
  - **处理结果（M8/P5）：** 改挂起的判断（M8/P5 的 T12，`96333276`；[P5 spec](../specs/P5-correctness.md) §2.12、R10）：`useConfirmedAutosave` 加选项 `transient`，描述框传 `input.isMigrationUpdate`；核准期间撤下正文、保留不许冲刷时，只由编辑器做出的块 id 迁移不当作用户的输入保留，报 `saved`，再挂之后编辑器再迁移一次；用户的输入照旧保留并提示。`issues/autosave-races.test.tsx`（hook 与 store 一起渲染，迁移在去抖里时评论触发重读）：收集箱一格（读扣着时离开不被确认挡住、再挂不出“已保留输入”、迁移的写恰一次）与 M4 详情一格在旧代码上失败，对照两格（同一窗口里用户打的字照旧保留、提示、不写）两边都过；`t12-mut-transient-kept`、`-transient-status` 与对照的 `-transient-any` 各死在所指的格；m4-detail 的 i2-description 与 editor-loading 三个引擎照过。M4 详情的状态在被撤下的 `main-content` 里、再挂即复位；别的重挂之后保留的用户输入的页头状态交 v0 之后（spec §5）。见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.9。本条关闭。
- **来源** `RV/P6b-web-workspace-views-review.md:197`（两笔保存同时在途、用户改回第一笔写的值时，第一笔答到渲染进来，`use-confirmed-autosave.tsx:114` 一带的 layout effect 以 `same(value, initial)` 把值记为干净，第二笔答到之后改回丢失；`fixi2-probe-two-out-head`、`fixi2-probe-two-out` 修前修后同样败）。**何时验收：** 照原条：M8 以两笔同时在途、改回第一笔的格（hook 与 store 一起渲染）核一次，修 layout effect 的判断；或写明维持的理由。
  - **处理结果（M8/P5）：** 修 layout effect 的判断（T12，`96333276`）：规范的底的“干净”只在值等于底、且没有一笔在途的写与底不同时成立（`same(value, initial) && writing.every(…)`），它依的次序不变量写在说明里。同一文件的标题与描述一格（两笔同时在途、改回第一笔的值）在旧代码上失败（存下的只有 `["first","second"]`），之后改回的值作为第三笔发出；只看值的变异 `t12-mut-clean-any` 与另加的次序变异 `t12-mut-order` 各死在所指的格。见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.9。本条关闭。
- **来源** `RV/P6b-web-workspace-views-review.md:198`（I2 的竞态的来历，已在 P6b 修、交 M8 知悉：修复在 `:156`，它成立的前提是同一工作项的写按发出的次序答到——`IssueWrites` 的每工作项 FIFO，写在 `:155` 的注释里；以后有不排队的 `save` 接这个 hook 要重看）。**何时验收：** 有不排队的 `save` 接这个 hook 的提交里，同时补“后发的一笔先答到”的格并重看 `:155` 的前提；在此之前，M8 的审查以 `git grep -n "useConfirmedAutosave"` 核每个调用方的 `save` 都经 `IssueWrites` 的队列，结论写进 M8 的记录即关。
  - **处理结果（M8/P5）：** 普查做完（T12 的 `t12-census`）：`useConfirmedAutosave` 的产品调用方恰两处——描述 `web/apps/web/core/components/editor/rich-text/description-input/root.tsx:142` 与标题 `web/apps/web/core/components/issues/title-input.tsx:64`，读者各三（收集箱、M4 详情、浮层）；`save` 都经 `useIssueOperations` 的 `detail.updateIssue` 到 `IssueWrites.changeIssue` 与 `updateIssue` 的 `enqueueIssueChanges`（`web/apps/web/core/store/issue/issue-writes.ts:111`）——每工作项的队列，没有不排队的调用方；`:155` 的前提注释末尾加了调用方的出处。链与行号写进 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.9。本条关闭。

<a id="M7-M8-20"></a>
## M7-M8-20 e2e 的引擎与本机环境

引擎之间的差异与本机的环境，都不是产品的缺陷，但会让故事偶发或让本机的门禁中断。本机带 WebKit 的运行自负责人 2026-11-28 起拆成 chromium 与 firefox 一起、WebKit 单独 `--workers=2`（CI 不变），P6b 的检查点 1 起没有再被注销（`RV/P6b-web-workspace-views-review.md:117`、`RV/P7-web-favorites-recents-review.md:201`；P8 检查点 1 的八个配置两次都过，台账 `progress.md:128`）。P8 的最终矩阵在各自出过的引擎上隔离重复（`--repeat-each=5`，`c79a6233`）：`t8-repeat-c10-webkit` 55 条（同一文件的 C10 (page) 与 C12 (page) 11 条 × 5，WebKit 单独 `--workers=2`）、`t8-repeat-h8a` 10 条（H8 测试 A，chromium 与 firefox 各 5）、`t8-repeat-f16-firefox` 10 条（F16 (page, peek) 两条 × 5）都过；`t8-repeat-c12-firefox` 35 条有 2 条失败，查明根因、以 `8a932434` 修了故事（下面 `RV/P6b-web-workspace-views-review.md:201` 一行）。P8 的分支 CI 46276683145 attempt 2 的 e2e (1) 里，H13 (page) 的一百行故事（`e2e/stories/collaboration/h13-workspace-list-page.spec.ts:314`）在“第一百行”的 5 秒内没有等到表格：不是引擎差异，是慢 runner 上一百条刚建成的行第一次绘制是一个长任务（`isIssueNew` 的整行先画、Headless UI 的整文档扫描与 `useTranslation` 的克隆），P8 只给这一个断言有依据的 15 秒（`3acb8e31`，h13ci）；根因、降速下的数与产品一侧的验收并进 [M5-M8-06](M5-closeout.md#M5-M8-06) 的“处理结果（M7/P8）”（M4 的 I4 (page) 同一根因），入库的见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#3-实施中的裁定) §3 的 h13ci 一条。

- **来源** `RV/P5b-web-intake-files-embed-review.md:173`（WebKit 在路由下重取预载：页面载入或动态 import 一个代码块时有 `page.route` 生效，WebKit 不用预载、再取一次，约 3 秒后报 “preloaded … not used”；C10 靠在 3 秒内结束才过，H8 关闭的测试 A 因此在 WebKit 跳过，`e2e/stories/collaboration/h8-intake-close-page.spec.ts:104-107`；`holdUploads` 的谓词 `() => true`）。**何时验收：** 照原条：M8 定 e2e 的做法，让这类故事在 WebKit 里能活过 3 秒仍保持安静的控制台（扣住的手段不经 `page.route`，或查明能否让 WebKit 在路由下用上预载），H8 的测试 A 去掉 WebKit 的跳过，C10 在负载下也过；或负责人决定维持现状并写明理由。在此之前 WebKit 的这类告警先看路由与载入的次序，不当作偶发重跑。
- **来源** `RV/P6a-web-project-views-review.md:192`（同一条又一次：检查点 0 的 C10 (page) 两格在 WebKit 以几十条 “preloaded … not used” 失败，负载 19.9；负载降到 5.4 之后重跑过）。**何时验收：** 照上一行；P8 的隔离重复 `t8-repeat-c10-webkit`（exit 0，55 条都过，没有 “preloaded … not used”）作为 M8 复核时的对照。
- **来源** `RV/P5b-web-intake-files-embed-review.md:178`（F16 (page, peek) 在 Firefox 偶发不发上传：点了 “Upload file” 之后 5 秒内没有 `POST /api/v0/assets`；`perform()` 的提前返回与晚到的重渲染的竞争是候选，未查实；诊断的重复 52 格全过）。**何时验收：** 照原条：M8 查明点击被接受而上传没开始的原因，修正或写明；在此之前再出现按“与所在阶段无关、只重跑该文件一次、记下”处理，重跑仍不过就停下报告。P8 的隔离重复 `t8-repeat-f16-firefox` exit 0，10 条都过，没有再现。
- **来源** `RV/P5b-web-intake-files-embed-review.md:180`（e2e 的定位 `intakeDescription` 在描述有图片时不唯一：`e2e/fixtures/intake-pages.ts:275-277` 以 `[contenteditable]` 定位，图片的节点视图带 `contenteditable="false"`）。**何时验收：** 照原条：下一个在有图片的描述上用它的故事之前改为 `.ProseMirror`（或 `[contenteditable="true"]` 与只读两种分开），或 M8 的 e2e 整理时改。
  - **处理结果（M8/P1）：** 改为 `.ProseMirror`（M8/P1a 的 T10，`ac188661`）。`intakeDescription`（`e2e/fixtures/intake-pages.ts:276`）改为定位 `[id="editor-container-<id>"] .ProseMirror`：编辑器的根，可编辑与只读都是它。探针给收集箱条目的描述放一张图片，旧定位的 `click()` 报 strict mode，匹配到编辑器的根与图片的节点视图两个元素（`t10-red-locator`）；新定位过（`t10-green-locator`）；改回旧定位的变异回到失败（`t10-mut-locator`）。六处调用（只读与可编辑两种）在 chromium 与 m7-pages 三种引擎都过（`t10-intake-files`、`t10-m7-pages`、`-webkit`）。本段关闭。
- **来源** `RV/P6a-web-project-views-review.md:201`（H20 (page) 第一个测试的四个一秒窗口与 Firefox 的增长：时长由 5.2、6.1、7.1 秒升到 7.0、10.3、8.2 秒；文件当时 371 行，今天 `e2e/stories/collaboration/h20-view-pages.spec.ts` 375 行）。**何时验收：** 照原条：负载下这个测试再变慢或偶发时先看这四处；M8 的页面故事整理时定是否以扣住代替“一秒之内没有发生”，并在文件到 400 行之前另起文件。
  - **处理结果（M8/P1）：** 四个窗口以降速的证据定了留或换，结论是都留（M8/P1a 的 T10；`e2e/stories/collaboration/h20-view-pages.spec.ts` 一行未改）。每个窗口找它守的产品变异，在 chromium 的 CDP 6 倍降速下各跑 3 次，记“回答答到 → 不该有的东西出现”的毫秒数；降速以同一个忙循环校准，1 倍 58 毫秒、6 倍 383 毫秒。`:111`（Web 的视图列表迟到，`t10-mut-h20-111`）、`:168`（“更新视图”的回答迟到，`t10-mut-h20-168`）、`:206`（Hot 第一次的读迟到，`t10-mut-h20-206`）三个窗口，变异都 3/3 在窗口里被杀，最多 94、52、33 毫秒，都不过窗口的一半（500 毫秒）；1 倍下三种引擎也都在窗口里被杀。这三个窗口留下；Firefox、WebKit 的降速结论是从 chromium 推的。`:139` 照原样留（主控裁定）：三个候选变异——M7/P6a 的 `t12-mut-late-seed-revives`、两层的 `t10-mut-h20-139`、地址错记的 `t10-mut-h20-139-name`——都死在 `:148` 或 `:141`，到不了这个窗口，因为迟到的 Hot 读的消费者都以 Hot 为键。它守的性质实际由 `:148` 与 `:141` 钉住，换成别的写法也没有变异能核。第一个测试的时长前后（chromium 6.6 → 6.5、firefox 7.4 → 7.6、WebKit 7.4 → 7.1 秒）只是噪声；文件仍是 375 行，没有加行。见 [P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §3 的 T10。本段关闭。
- **来源** `RV/P6a-web-project-views-review.md:196`（本机 WebKit 页面配置让 WindowServer 被杀：Playwright WebKit 的 GPU 进程大量产生崩溃快照、占满内核的 corpse 额度，WindowServer 被杀、登录会话结束，P6a 三个检查点各一次）。**何时验收：** 照原条：M8 在本机门禁的说明里写明不触发它的做法并验证（负责人 2026-11-28 的规矩即“分开跑、降低 WebKit 的并发”），本机连续跑完全部页面配置不再被注销；或负责人决定维持现状（以补跑为准）并写明理由。
- **来源** `RV/P6b-web-workspace-views-review.md:218`（同一条的数据：P6b 检查点 0 第五次被注销，`:116`；负责人 11-28 定 WebKit 单独 `--workers=2` 之后检查点 1、2 各跑满十二次都没有注销，`:117`；P7、P8 照此也没有，P8 检查点 1 八个配置两次都过，台账 `progress.md:128`）。**何时验收：** 上一行的“本机门禁的说明”把这条规矩写进 README 的本机运行一段（命令与 `--workers=2`），M8 照它跑一次全部页面配置不被注销。
- **来源** `RV/P6b-web-workspace-views-review.md:115`（代理的 TUN 网卡：本机开着代理的 TUN 时 C8/C12 的 LAN HTTP 夹具取到 `198.18.0.1`，24 格全败在 nerve 30 秒内没答 `/readyz`；按环境记下，由分支 CI 判）。**何时验收：** 随下一行的夹具改动，在开着 TUN 的本机跑一次 C8/C12 全过；在此之前本机遇到这一签名按环境记下、以分支 CI 为准。
  - **处理结果（M8/P1）：** 开着 TUN 的本机跑过了（M8/P1a 的 T2，`03e48a6f`）。`ifconfig` 有 `utun1024 inet 198.18.0.1`（`t2-tun`）。换了新夹具之后，C8、C12 的 24 条 chromium+firefox 48/48、WebKit 单独 `--workers=2` 24/24 都过（`t2-green-lan`、`t2-green-lan-webkit`），lan-http 的日志都是 `192.168.31.9`。检查点 0 的 build+e2e 598 条全过，TUN 也开着（`cp0-build-e2e`）。今天本机的网卡次序让旧代码取到 en0，旧代码在本机不自然复现。RED 以 `mutate.py` 把网卡表倒序取得，即 P6b 当时 TUN 排在前面的次序：旧代码 24/24 败在 `/readyz`（`t2-red-lan-tun-first`），新夹具在同样的倒序下 24/24 过（`t2-ctl-tun-first`）。本段关闭。
- **来源** `RV/P6b-web-workspace-views-review.md:204`（LAN 夹具选网卡脆弱：`e2e/fixtures/issue-collaboration-page.ts:9-11` 取第一个非回环的 IPv4）。**何时验收：** 照原条：M8 让夹具跳过 `utun`/TUN 的地址或给一个覆盖的环境变量，以开着 TUN 的本机跑一次 C8/C12 核；或写明维持的理由。
  - **处理结果（M8/P1）：** 夹具跳过 TUN，也可以覆盖（M8/P1a 的 T2，`03e48a6f`）。新文件 `e2e/fixtures/lan-address.ts` 的 `lanAddress(interfaces, override)`：给了 `NERVE_E2E_LAN_ADDRESS` 就用它，它须是本机某个非回环的 IPv4，否则报错并列出候选；没给就取第一个非回环的 IPv4，跳过名字以 `utun` 或 `tun` 开头的接口与 `198.18.0.0/15` 里的地址；一个都没有就报错并列出全部候选，不退回 TUN 的地址。`issue-collaboration-page.ts` 改调它。默认套件加了纯检查 `e2e/stories/smoke/lan-address.spec.ts` 四格（`t2-red-pure` → `t2-green-pure`）。三个变异——恢复“第一个非回环”、去掉名字规则、去掉网段规则——各在第一格失败（`t2-mut-first-ipv4`、`-no-name-rule`、`-no-range-rule`）。这是启发式：有真地址的 VPN 的 `utun` 也会被跳过，要用它就经覆盖变量。本段关闭。
- **来源** `RV/P6b-web-workspace-views-review.md:201`（firefox 的 C12 一次：`e2e/stories/issue/review-boundaries.spec.ts:241`，在 `:286` 等 `DELETE /reactions/128077` 的回答超时，trace 里点击完成却没有发出 DELETE；换标签重跑过）。**何时验收：** 照原条：再出现时先看点击之后表情回应的处理有没有发请求；连续两次再查（定位根因、修或写明）。**处理结果（M7/P8，本行关闭）：** P8 的隔离重复 `t8-repeat-c12-firefox`（firefox，`--repeat-each=5`）35 条有 2 条在同一处失败（en、zh-CN 各一次，exit 1），连同 P6b 的那一次即连续再现，照本行查根因（台账 `progress.md:132-146`，收据 `c12ff-*`）：是 [M6-M8-13](M6-closeout.md#M6-M8-13) 的机制作用在点击上——懒加载的描述编辑器恰在按下与抬起之间挂上、把反应一行推下约 28 像素，click 派给共同的祖先，反应的处理函数根本没有被调用；firefox 的按下到抬起间隔（中位 12、最大 39 毫秒）比 chromium（3.2、5.8）宽，所以只在 firefox 见到（`c12ff-probe-natural-firefox-r2` 40 次丢 2 次、`c12ff-probe-natural-chromium` 0 次，`c12ff-probe-held` 两种引擎扣住编辑器的块 6/6 复现、先等编辑器 6/6 过）。故事在这一处与同一文件子工作项的 “Filters” 点击之前先等描述的编辑器挂上（`8a932434`），之后 firefox 70 + 140 条、chromium 21 条、WebKit 21 条都过（`c12ff-repeat-after-firefox`、`-firefox-20`、`-chromium`、`-webkit`）。P6b 的一次与 T8 的两次由此解释，这一个来源关闭；版面位移的产品一半留在 M6-M8-13。
- **来源** `RV/P7-web-favorites-recents-review.md:214`（Firefox 的 “scroll-linked positioning effect” 控制台警告：弹窗打开时应用侧栏的 `ScrollArea` 溢出到某些高度，或 M3 的项目设置页在 720 高打开归档与删除的弹窗，Firefox 记一条；H16 (page) 以视口 1280×1080 避开）。**何时验收：** 照原条：M8 查明是哪一个定位（弹窗的、侧栏的还是 `ScrollArea` 的）触发这条提示并改掉，以 Firefox 在 720 高的项目设置页打开删除弹窗、`expectQuietConsole` 过核；或写明维持的理由（例如判为 Firefox 的提示、故事统一换视口）。
  - **处理结果（M8/P4，补证据，不关闭）：** K12 (page) 在 Firefox 撞上这条警告（`t9-m8-pages-cf` 三条 firefox 的故事红在 `expectQuietConsole`，多出的一条在 `/settings/webhooks/<id>`）。T9 的探针 `t9-probe-ff-where`（临时量设置页滚动区的 `scrollTop`、`scrollHeight`、`clientHeight`，量完即删）：1280×1080 时 Webhook 详情页的滚动区内容 1037 像素高、可见 986，溢出 51；页面刚画出时 `scrollTop` 是 0，删除弹窗打开之后成了 51（滚到底），警告随之出现（`t9-probe-ff-1080x3` 3/3）；1440 高时不溢出，0/3（`t9-probe-ff-1440x3`）。即设置页的 `ScrollArea` 溢出、在弹窗打开时被滚动是触发的那一下。K12 的两个文件照 H16 (page) 的先例以视口避开（列表的那个 1280×1080，详情的那个 1280×1440），`expectQuietConsole` 与夹具不放宽——只替这几条故事避开；本行要的“查明是哪一个定位并改掉”照旧开着（[P4 阶段记录](../reviews/P4-web-pages-review.md) §4.8）。
- **来源** `RV/P7-web-favorites-recents-review.md:220`（本机的环境：T10、T13 的开发轮各一次 testcontainers 的端口绑定超时，属 [M6-M8-05](M6-closeout.md#M6-M8-05)；`cp1r` 的 Docker 守护进程超时——pgtest 起容器时查状态 “context deadline exceeded”——是另一个签名，只出现一次）。**何时验收：** 端口一件照 M6-M8-05；守护进程超时再出现时记下 Docker Desktop 的后端日志，同一 HEAD 以新前缀重跑整套（P7 的做法），连续两次就停下查 Docker 的资源（与 M6-M8-05 的本机说明一起写进 README）。
  - **处理结果（M8/P1）：** 端口一件照 [M6-M8-05](M6-closeout.md#M6-M8-05) 的“处理结果（M8/P1）”：显式端口，本段关闭。守护进程超时的做法写进了同一段本机说明（`d366d58a`，`README.md:34`）：`docker.sock` 上出现 “context deadline exceeded” 时，记下 Docker Desktop 后端日志同一时刻的行，同一 HEAD 以新前缀整套重跑一次，连续两次就停下查 Docker 的资源（`t8-doc-links` 0 断链）。本段关闭。
- **来源** 台账 `progress.md:41`、`:47`，入库的见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#3-实施中的裁定) §3 的 T3 一条（P8 的 T3：`t3-probe-browse`、`-r2` 两次以 M6-M8-05 的签名失败在全局准备——“Timed out after 10000ms while waiting for container ports to be bound to the host”；第二次失败之后看到那次的 postgres 容器 21 秒时已 healthy，没有重启 Docker；等 ryuk 回收、testcontainers 的容器为 0、再等 20 秒之后 `t3-probe-browse-r3` 过）。**何时验收：** 照 M6-M8-05（数据已补进它的“处理结果（M7/P8）”）；“等 ryuk 收尸、容器为 0 再跑”的做法写进 M6-M8-05 要的本机说明。
  - **处理结果（M8/P1）：** 写进了同一段本机说明（`d366d58a`，`README.md:35`）：重跑之前先等回收器收尸，这次运行留下的 testcontainers 容器（`docker ps --filter label=org.testcontainers`，含回收器）都退出、数为 0，再等 20 秒。回收器的端口：e2e 的绑段内的口，T8 的探针核过被拒的回收器容器由 Docker 自己删掉、下一次起容器会重读变量（`t8-probe-reaper`）；Go 的每次 `go test` 仍有一个由 Docker 挑的口，这是 [M6-M8-05](M6-closeout.md#M6-M8-05) 的处理结果里写的残余。本段关闭。
- **来源** 修复分支 `codex/m7-p8-cifix` 的台账 `P8-cifix/progress.md`（h17ci；P8 的 main CI 46294025580 attempt 2 的 e2e (1) 在 H17 (page) `e2e/stories/collaboration/h17-recent-visits-page.spec.ts:247` 的 Ctrl/⌘ 点击失败）：新标签页其实打开了（CI 的 trace 里第二个页面 270 个请求、`POST /api/v0/me/recent-visits` 204），但 Playwright 1.63 要等新页面第一个文档的非初始 `Page.frameNavigated` 才报告 `page` 事件，Chromium 153 在 renderer 慢时偶尔不给 Ctrl/⌘ 打开的后台标签页发这个事件（本机 6× 降速 80 次里 7 次，正是缺这一事件的 7 个；常速 1000/1000 都报告）——`context.waitForEvent("page")` 便等到测试超时。修复 `6f26acd8` 只改故事与 `e2e/fixtures/home-pages.ts`：Ctrl/⌘ 与中键都改看页面自己的信号（窗口在页面的处理之后看到这次点击没有被阻止，再自己阻止默认、不开标签页），代价是故事不再看见浏览器真的打开标签页（P7 spec 2.9 的“照链接”即浏览器的默认）。候选：`e2e/stories/issue/review-interactions.spec.ts:274`（M4 的 C12 (review) 等 `window.open` 的 `popup`，前台标签页，4× 降速 6/6 过，未改）。**何时验收：** 升级 Playwright 或 Chromium 之后，以台账的探针在 6× 降速下 Ctrl/⌘ 点 80 次，`page` 事件 80/80；或向上游报告（附 `h17ci-probe-6x-protocol.log` 的七个会话）；C12 (review) 的 `popup` 若出现同形的超时，照本条改看页面的信号。

<a id="M7-M8-21"></a>
## M7-M8-21 归档模块页的筛选判断与首页“最近”不跟随预览

- **来源** `RV/P7-web-favorites-recents-review.md:215`（归档模块页以 `calculateTotalFilters(…archived)` 判“有没有筛选”，与筛选 store 的 `isFiltered(…, "archived")` 等价，同一判断分在两处写）。**何时验收：** 照原条：M8 改为统一读 `isFiltered`，以归档模块页的已应用一行核；或写明维持的理由。
- **来源** `RV/P7-web-favorites-recents-review.md:223`（整审与限定复审的观察 O1–O4、O7：O1 fix1 的重读可能超过一个在途的直接 `fetchProject`，今天没有找到能走到的路径；O2 首页“最近”不跟随在它自己的预览里做的删除与改名，到下一次挂载才变；O3 `deleteProject` 的 `forget` 不在一个 `runInAction` 里；O4 文件夹的开合在改名与收起区之后不保留；O7 没持有列表而上次读失败时，重读在途期间照旧画失败行与 Retry）。**何时验收：** O2：M8 让首页“最近”跟随它自己预览里的删除与改名（一格：预览里删除或改名之后不必重挂即更新），或写明维持；O1、O3、O4、O7：M8 读过之后逐个写明维持（今天走不到、看不出来或与基线、Plane 同）即关。

<a id="M7-M8-22"></a>
## M7-M8-22 M7-05 的全应用最后核验

- **来源** `HO/M4-closeout.md:129`（M7-05 的“何时验收”：新页面同时遵循 ModalTitle、FieldError/useRefusedFocus、嵌套两级 Escape、带行名控件、按钮/菜单角色和翻译文字；“M8 只做全应用最后核验”）。M7 的通知页、收集箱页、视图与收藏照这些规则写，各段在 `HO/M4-closeout.md` 的 M7-05 下写了处理结果（P4、P5a、P5b、P6a，`:131-137`）；P4 的那一段写明暂缓弹窗里日历或时间列表开着时的两级 Escape 没有单独的故事（`:131`）。**何时验收：** 随 [M4 → M8 交接 M8-06](M4-closeout.md#M8-06) 的全应用核对一起做：M7 的新页面（通知页与它的预览和嵌入、收集箱页、项目视图与工作区视图、侧栏收藏与首页“最近”）逐页核这六条，暂缓弹窗的两级 Escape 补一次三种引擎的核对，结果写在本条下；发现的偏差就地修或另开条目。

<a id="M7-M8-23"></a>
## M7-M8-23 已挂载的工作区包装层换 slug 不重取列表

M3 交接 §2 的三项里，P8 的 T2 关了 ②（`createWorkspace` 不再在建成之后读列表，`t2-create-cell`、变异 `t2-mut-refetch-after-create`）与 ①（三处布局的探针都不复现：个人设置页的路由没有工作区、不给 “Open a workspace”，与 Plane 同；工作区页的命令面板挂在包装层的列表读答到之后，`t2-probe-palette-profile`、`t2-probe-palette-workspace-r2`、`t2-probe-palette-workspace-held`），只有 ③ 转到这里（台账 `progress.md:27`、`:32-33`）。

- **来源** `HO/M3-closeout.md:37`（M3 §2 ③：已挂载的工作区包装层换 slug 时不重取列表，在别的标签页加入的工作区要到下一次挂载才显示；要改，改 `useWorkspaceFetch` 这一个判断，M3/P9 spec 第 5 节）。P8 读码确认仍成立（台账 `progress.md:34`）：`web/apps/web/core/layouts/auth-layout/use-workspace-fetch.ts:41` 经 `useWorkspacesFetch()`，键恒为 `["WORKSPACES"]`（`web/apps/web/core/hooks/use-workspaces-fetch.ts:19`，不带 slug）；`WorkspaceAuthWrapper` 不以 slug 为 key（`web/apps/web/app/(all)/[workspaceSlug]/layout.tsx:17`，只有内层的 `WorkspaceContentWrapper` 以 slug 为 key，`:21`），应用内换 slug 时包装层不重挂、键不变，SWR 不重取（`useSessionSWR` 关掉聚焦重取，`web/apps/web/core/lib/use-session-swr.ts:26`）；于是经应用内的链接换到别的标签页刚加入的工作区时显示“找不到”（同一文件 `:54`），直到重载或挂上另一个读者。**何时验收：**（台账 `progress.md:35` 的验收）① 单测（`useWorkspaceFetch` 或 `WorkspaceAuthWrapper`，`FakeNerve` 与真 store）：列表已读为 [acme]，路由换到 gamma、nerve 此时列 [acme, gamma] → 包装层再读一次列表并显示 gamma（ready），不是 not-found；路由换到 nerve 仍不列的 slug → 恰好一次读之后 not-found、不循环重读；在列表已有的两个 slug 之间换 → 不多读（S2 的挂载清单不变）。② 页面故事：两个标签页，B 接受 gamma 的邀请，A 经应用内的链接换到 `/gamma` → 显示 gamma 的页面而不是“找不到”。改法照 M3/P9 spec 第 5 节只改 `useWorkspaceFetch` 这一个判断。或写明维持现状的理由（重载即可、跨标签不同步是 v0 §7.7 的既定取舍）。

<a id="M7-M8-24"></a>
## M7-M8-24 聚焦重取与既归档又暂缓的通知：两件产品取舍的落地

P8 的收官报告请负责人定三件产品取舍（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) §7，`:378`），都要改契约或横切的规则，不在 M7 改；负责人定之后由 M8 落地。下面是前两件；第三件（最近访问的工作项行对已归档项目没有状态）与通知页浮层的 “State: State” 同根，并成 [M7-M8-26](#M7-M8-26)。

- **来源** `RV/P4-web-notifications-review.md:79`（R6 顶栏的未读点不是实时的：v0 §7.7 的会话取数只有一份 SWR 配置、聚焦时不重取；Plane 在窗口聚焦时重取；可选 (c)：为这一个键开聚焦重取的例外，改 v0 §7.7 一句与 `useSessionSWR`）。**何时验收：** 负责人选 (c)：M8 改 v0 §7.7 与 `useSessionSWR` 的允许选项（只给这类计数的键），以单测“窗口重新聚焦 → 重读未读数”与一个页面故事核，`useSessionSWR` 的其余读者不受影响（它的选项白名单的格照过）；负责人决定维持：在此写明理由（plane-diff 的“未读数的更新”一行已登记差异）。
- **来源** `RV/P5a-web-intake-review.md:77`（R8 侧栏的待处理数不是实时的，与 P4 R6 同类，同一个可选的 (c)）。**何时验收：** 与上一行同一个决定、同一次改；侧栏的待处理数照样以“重新聚焦 → 重读”的一格核；维持则同上写明。
- **来源** `RV/P4-web-notifications-review.md:80`（R25 的缺口：服务端的 `archived`、`snoozed` 两个筛选是相与的等式，页面发不出两者都为真的列表；经接口造出的既归档又在暂缓中的通知在网页的每个视图里都看不到，直到暂缓到期；是否让 `archived=true` 也列暂缓中的，是 P1c 已合入合同的语义）。**何时验收：** 负责人选“列出”：M8 改 P1c 合同的这一语义（契约、服务端与列表的组合测试一格“既归档又暂缓的通知在 `archived=true` 的列表里”），网页的“已归档”视图以一个页面故事核；负责人决定维持：在此写明理由（网页不造出这种通知，经接口造出的到期即出现）。

**处理结果（M7/closeout，2026-11-30）：** 截至收尾负责人未定。这两件（[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#46-给负责人) §4.6 B.1 的第 1、2 件）P8 的主控 2026-11-29 已以大白话报告负责人，随 M7 的最终报告再报告；M8 照上面各行的“何时验收”，以负责人的决定为准，决定写在本条下。本条不关闭。

**处理结果（M8/P5）：** 负责人 2026-12-03 定：两件都选 (1)（[M8 设计](../M8-design.md) §15 D 的第 1、2 件），P5 照做（[P5 spec](../specs/P5-correctness.md) §2.7、§2.10、R5）。
- **24.1**（未读数）：只给这两类计数的键开聚焦重取的例外（M8/P5 的 T10，`2a84fb0a`）：`useSessionSWR`（`web/apps/web/core/lib/use-session-swr.ts`）的 `FOCUS_READS` 只两个名字——`NOTIFICATION_UNREAD_COUNT`、`INTAKE_COUNTS`——可带 `revalidateOnFocus: true`：类型的两个重载拦别的键的对象字面量，运行时以一个 `Set` 再核、别的名字带了也丢掉；`use-unread-notification-count.ts` 与 `use-intake-counts.ts` 传字面量 `{ revalidateOnFocus: true }`。[总体设计](../../v0-design.md) §7.7 的一句改实（列出全部允许的选项），[差异清单](../../plane-diff.md)“未读数的更新”一行方向反过来、聚焦的半句同 Plane。`hooks/use-unread-notification-count.focus.test.tsx`：窗口重新聚焦（挂上超过 SWR 的 5 秒之后）→ 读第二次、显示新的数、`/me` 只读一次，在旧代码上失败；`use-session-swr` 的选项白名单的格照过，另加“计数不带选项 → 不开”“名单外以变量带 → 丢掉”与类型文件 `use-session-swr.types.test.ts`。页面故事是 H7 (page) 的翻转（`e2e/stories/collaboration/h7-unread-counts-page.spec.ts:90-105`：重新聚焦 → 重读、显示新的数），默认配置与 `m7-pages` 三个引擎照过；计请求次数的故事在三个引擎上一个都不用放宽（`t10-counted`）。七个变异（运行时去掉名单、对任何名字都铺、两个 hook 不传、`Set` 少一个名字、第二个重载也收、名单多一个名字、e2e 一条）各死在所指处。本段关闭。
- **24.2**（待处理数）：与上一行同一个决定、同一次改；`hooks/use-intake-counts.focus.test.tsx` 照样以“重新聚焦 → 重读”一格核；K18 (page) 的待处理数一条（`e2e/stories/collaboration/k18-notifications-pages.spec.ts:163`，`bdc515b7`，`m8-pages` 三个引擎：bob 经接口再提交一条，alice 的标签页再显示、过了 SWR 的 5 秒 → 数再读一次、说二），hook 不传选项的 e2e 变异让它失败。本段关闭。
- **24.3**（既归档又暂缓）：列出（M8/P5 的 T7，`4577ed80`）：`archived=true` 列全部已归档的（含暂缓中的），`snoozed` 只管未归档的，两者同真 422 `not_allowed`（在 `snoozed` 上，排在布尔值本身的错误之后）；P1c 合同的这一语义在契约、服务端与网页一起改。服务端：列表与全部已读两条 SQL 同一条规则，组合测试 `TestNotificationsListedThroughTheApp` 的 “archived and snoozed” 一格（`server/internal/bootstrap/notification_list_test.go`）与 `TestMarkingAllReadAndTheUnreadCountsThroughTheApp` 在旧代码上失败；网页：`store/notification/filters.ts` 的 `matches` 在已归档视图不比暂缓，已归档视图里一张暂缓中的卡标已读之后仍在。网页的“已归档”视图以 K18 (page) 核（`k18-notifications-pages.spec.ts:132`：bob 经接口归档又暂缓的通知在他的已归档视图里、带 Till，标已读之后仍在），接口版本是同一文件的 K18 (API)（`:95`）。四个计划的变异与另加的两个（错误的次序、给了 `snoozed=false` 也拒）各死在所指的格，e2e 的 SQL 与 `matches` 两个变异各死在那一句。页面仍不造这种通知；这个 422 告知负责人（[P5 阶段记录](../reviews/P5-correctness-review.md) §7）。本段关闭。

见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.6、§4.8、§4.11。本条关闭。

<a id="M7-M8-25"></a>
## M7-M8-25 第 1 路的最坏余量、`TestPermissionMatrix` 的并行格与分界的调整

server 作业分两路：第 0 路受作业 25 分钟（另跑 lint 与 bootstrap 以外的包），第 1 路受 bootstrap 包的 `go test` 20 分钟（1200 秒）。M7 的分路段把分法改为按名字的哈希（`tools/go-test-shard.sh:4`、`:18` 的 `p0=46`，[分路记录](../../M7-collaboration/reviews/shard-hash-review.md)），解决了换路，没有改善最坏的余量。第 1 路 bootstrap 占 1200 秒的比例：P4 的 main CI 970.9 秒（80.9%，第一次越过八成）、P5a 与 P5b 最终分支 80.7%、82.6%（慢 runner `.376`），P7 的 main CI 760.1 秒（63.3%），P8 检查点 1 的分支 CI 968.5 秒（80.7%，P8 的 Go 改动只有默认跳过的规模测试、矩阵没加行，同一份 Go 在 P7 的 main CI 是 760.1，判为 runner 慢约 1.27 倍，台账 `progress.md:127`）（`RV/P5a-web-intake-review.md:109`、`RV/P5b-web-intake-files-embed-review.md:231`、`RV/P7-web-favorites-recents-review.md:249`）。P8 的 `-v` 全量两路只记时长：`t8-go-v-shard0` 879.2 秒（bootstrap 包 448.1 秒）、`t8-go-v-shard1` 647.7 秒（bootstrap 642.2 秒），顶层 2709 / 423 个、没有 FAIL；`t8-matrix` 57.3 秒（包 56.1 秒），`TestPermissionMatrix` 3703 格（另有 `prepare` 一个子测试）全过、与 T6 的 `t6-matrix-before` 相同（[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#41-最终矩阵) §4.1）。CI 的期限、路数与作业结构是负责人的；P8 的阶段报告把第 ② 项与它的可选做法正式写给负责人（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) `:247`）。

- **来源** `RV/shard-hash-review.md:31-32`（`TestPermissionMatrix` 一个桶约 85 秒、桶的粒度分不开它；结论：哈希分路解决了换路，但没有给最坏情况的余量带来明显改善，要实质的余量需要第三路作业或缩短测试）。**何时验收：** 负责人定下其一（第三路、放宽期限、或缩短测试）之后 M8 照做，以之后连续三次分支 CI 的第 1 路 bootstrap 都在 1200 秒（或新期限）的八成以内核；负责人决定维持时在此写明理由。
- **来源** `RV/shard-hash-review.md:54`（两路的最坏余量与 `TestPermissionMatrix` 在 2 核机器上的并行格的代价）。**何时验收：** M8 量 `TestPermissionMatrix` 在 CI 的 2 核 runner 上的墙钟（照 P8 `t6-matrix-before-json` 的量法：run 事件到 pass 事件，Go 报告的父测试时长不含并行子测试；P8 本机 36.56 秒、3703 格），缩短并行格时格数不变、前后的墙钟写进记录。
- **来源** `RV/P3d-recents-review.md:59`（“趋势在 M7 收官时报告：此后 P4–P8 再加测试，第 1 路在慢 runner 上会碰到八成，届时带分析请负责人定分片或期限”）。**何时验收：** P8 的阶段报告带上 M7 全期的趋势与分析（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) §2.13 ②）；负责人的决定写在本条下，M8 照做并照第一行核。
- **来源** `RV/P5a-web-intake-review.md:109`（runner 的映像 `.133` 与 `.376` 混用，`.376` 上的 server 与 e2e 作业一致地慢：第 1 路 bootstrap 在 `.376` 为 970.9、864.6，在 `.133` 为 754.8–764.0；“收官报告与第 1 路分界的建议带上这条”）。**何时验收：** M8 的余量复核按 runner 映像分开统计（作业日志的 “Runner Image” 一节），以慢映像上的最坏值与期限比，不以快映像的数下结论。
- **来源** `RV/P5b-web-intake-files-embed-review.md:232`（web 作业与第 1 路在慢 runner 上越线，“第 1 路分界的调整（只改 `tools/go-test-shard.sh` 的分界，不加作业、不改期限）进 M7 收官给负责人的报告”）。**何时验收：** 负责人批准调分界时，M8 只改 `tools/go-test-shard.sh` 的 `p0`，两次分支 CI 的两路都离各自期限更远才算有效；P8 的报告已写明它现在给不出余量的依据——P7 的 main 两路已经持平（第 0 路作业 915 / 1500 秒 = 61.0%，第 1 路 bootstrap 760.1 / 1200 秒 = 63.3%），桶 46 分不开（[P8 spec](../../M7-collaboration/specs/P8-closeout-evidence.md) `:247`）。
- **来源** `RV/P6a-web-project-views-review.md:250`（web 作业在慢 runner 上两次越线与第 1 路分界的调整进 M7 收官，由负责人定）。**何时验收：** 分界一半照上一行；web 一半照 [M7-M8-11](#M7-M8-11)。
- **来源** `RV/P6b-web-workspace-views-review.md:113` 的分界一半（第 1 路的 bootstrap 在 CI 上 867.8 秒 72.3%、760.8 秒 63.4%、893.3 秒 74.4%；“web 作业的期限与第 1 路的分界在 M7 收官时请负责人一并定”）。**何时验收：** 与上面 `RV/P5b-web-intake-files-embed-review.md:232` 一行同一个决定、同样的核法。
- **来源** 台账 `progress.md:127`，入库的见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#5-门禁检查点与-ci) §5（P8 检查点 1 的分支 CI 46260573034 第 1 路 bootstrap 968.5 秒、80.7%，越过 80% 的报告线，只报告；本机第 1 路 647.9 秒，在检查点 0 的 634.2 + 30 秒之内，`progress.md:128`）。**何时验收：** 作为负责人决定时的数据之一；M8 的第一次 CI 复核把它与 P8 的最终分支 CI 和合入后的 main CI 并列（closeout 回填的数），判 runner 还是代码时照第四行按映像分开。

**处理结果（M7/closeout，2026-11-30）：** 上面末行要的数，与检查点 1 的 968.5 秒（80.7%）并列（收尾 T1 以 GitHub 的作业接口与作业日志只读核过：收尾台账的 `t1-p8-ci-jobs`、`t1-p8-ci-logs-r2`；十个 server 作业都在 runner 映像 `ubuntu-24.04`、`20261122.23.1` 上；[P8 阶段记录 §9.7](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#97-最终分支-ci合并main-ci修复分支与归档)）。各为第 0 路作业 / 占 1500 秒、第 0 路 bootstrap、第 1 路作业、第 1 路 bootstrap / 占 1200 秒：P8 的最终分支 CI 46290506827 是 805 秒 / 53.7%、494.2、979、915.4 / 76.3%；P8 合入后的 main CI 46294025580 attempt 1 是 837 / 55.8%、498.6、794、746.9 / 62.2%（attempt 2 沿用这两个作业）；修复分支的分支 CI 46400611228 是 969 / 64.6%、547.6、947、888.7 / 74.1%；修复分支合入后的 main CI 46406483846 是 808 / 53.9%、491.5、794、736.9 / 61.4%；另有修复分支第一次的分支 CI 46394460959（web 失败于单测）902 / 60.1%、515.0、803、756.4 / 63.0%。这五次运行的 Go 代码相同（修复分支没有改服务端），第 1 路的 bootstrap 在 736.9–915.4 秒之间，同一映像上差约 1.24 倍，是 runner 的快慢；五次都在八成之内，这一批里越过报告线的只有检查点 1。截至收尾负责人未定 A ②（第 1 路的做法：[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#46-给负责人) §4.6 A ② 的三个做法与本条的放宽期限），随 M7 的最终报告再报告；负责人的决定写在本条下。本条不关闭。

**处理结果（M8/P1b）：** 八行的结论分开写（[P1b 阶段记录](../reviews/P1b-ci-structure-review.md) §3、§5、§6）。
- **负责人的决定**（第三行要写在本条下）：2026-12-03，[M8 设计](../M8-design.md) §15 C1 选 (a)：加第三路 server 作业，bootstrap 按哈希分三路，第 0、1 路都得到余量，不改期限。(b) 放宽期限、(c) 缩短 `TestPermissionMatrix` 的并行格、(d) 维持都未选。理由：分界已持平，`TestPermissionMatrix` 一个桶约 85 秒、分不开，只有加一路才有实在的余量。
- **做法**（`c34115d6`）：`tools/go-test-shard.sh` 的分法改为切点表 `cuts=(0 24 60 100)`。
  - 第 0 路是桶 [0, 24)，200 个顶层测试；第 1 路 [24, 60)，272 个，含桶 46 的 `TestPermissionMatrix`；第 2 路 [60, 100)，315 个。路数与表的段数不符，或表不从 0 严格递增到 100，即以用法错误退出。
  - 矩阵 `[0, 1, 2]`；期限、`fail-fast` 与步骤不变；bootstrap 的 `go test` 带 `-v`。
  - 切点按墙钟的桶重定，目标取在估到 P8 的慢 runner 上（同一记录 §3 的 T4）。三路合起来恰是 787 个、两两不交（`t4-partition-after`），五个变异各被抓住，路数不符的对照照预期以用法错误退出；本机三路的 bootstrap 256.4、416.8、458.7 秒。
- **25.1**（第三路，以之后连续三次分支 CI 的第 1 路核）：本段的分支 CI 1、2、3，第 1 路 bootstrap 520.394、539.245、686.859 秒（1200 秒的 43.4%、44.9%、57.2%；分支 CI 3 与分支 CI 2 同代码，多出的是慢的机器，同一记录 §5），第 2 路 491.274、495.983、495.007 秒，都在八成之内。继续（P8、收尾的三次，设计 §9）。2026-12-27 起包内并行，这里的数都是那之前的，现状见 [M6-M8-04](M6-closeout.md#M6-M8-04)。
- **25.2**（`TestPermissionMatrix` 在 CI 上的墙钟）：它在第 1 路。CI 上 `=== RUN` 到 `--- PASS` 是 105.2 秒（分支 CI 1，`ci1-matrix-wall-2`）、107.0 秒（分支 CI 2，`ci2-matrix-wall`）与 183.2 秒（分支 CI 3，`ci3-matrix-wall`，慢的机器），Go 报告的只有 1.43、0.68、2.11 秒。runner 有 4 个 CPU（分路一行打印的 `getconf _NPROCESSORS_ONLN`），不是本条写的 2 核。本机 33.034 秒（T2，18 核），3703 个并行格加 `prepare` 一个子测试，格数与 P8 相同。C1 (c) 未选，并行格不缩。本段关闭。
- **25.3**：负责人的决定见本段第一条；照第一行核，同 25.1，继续。
- **25.4**（按映像分开统计）：同一记录 §5 的表每个作业写各自的映像，§6.4 按映像并列。本段三次都只落在 20261129.29.1，20261122.23.1 上没有三路的样本；把分支 CI 2 当快映像 × 1.30，第 1 路 bootstrap 约 701 秒（58.4%）。继续（P8、收尾）。
- **25.5**（只调分界的一支）：未选，被 C1 (a) 取代。它的核法照用于本段：两次分支 CI 的各路都离各自期限更远才算有效。P1a 在 20261129.29.1 上最好的一次是第 0 路作业 818 秒（54.5%）、第 1 路 bootstrap 746.154 秒（62.2%）；本段三次里最坏的是第 0 路作业 782 秒（52.1%，分支 CI 2）、第 1 路 bootstrap 686.859 秒（57.2%，分支 CI 3，慢的机器），都更远。第 0 路只远 2.4 个百分点：它作业里 bootstrap 以外的几步没有变（同一记录 §6.5）。本段关闭（被 C1 (a) 取代）。
- **25.6**：分界一半照上一行；web 一半照 [M7-M8-11](#M7-M8-11) 的“处理结果（M8/P1b）”。本段关闭（指针）。
- **25.7**：与 25.5 同一个决定、同样的核法，见上。本段关闭（指针）。
- **25.8**（并列）：P8 检查点 1 的 968.5 秒，与 P8 最终分支 915.4、P8 合入后的 main 746.9、修复分支 888.7、修复分支合入后的 main 736.9 秒，P1a 各次 927.9、751.9、774.5、746.2 秒，以及本段三路的三次，按映像并列在同一记录 §6.4。两路时第 1 路是 61.4–80.7%；三路之后最重的一路是 43.4–57.2%（57.2% 是分支 CI 3 的第 1 路，慢的机器）。本段关闭。

<a id="M7-M8-26"></a>
## M7-M8-26 已归档项目的状态网页读不到（“State: State” 与“最近”的工作项行，负责人定）

已归档项目的工作项在通知页的浮层里，状态按钮是占位 “State: State”（停用）；首页“最近”里已归档项目的工作项行也没有状态。两件同根：已归档项目的状态网页读不到。P8 的 T3 以探针查明（台账 `progress.md:40-44`，主控的裁定 `rulings.md` 的 F-22）：

- 契约规定已归档项目的状态列表为空：`listStates` 对已归档项目 “lists none”（`api/modules/project.yaml:451`），查询以 `p.archived_at IS NULL` 过滤（`server/internal/modules/project/adapter/postgres/queries/states.sql:24`，注释引 Plane 的 `views/state/base.py:37`，Plane 同样过滤，`plane/apps/api/plane/app/views/state/base.py:37`），是 M3 设计的有意规定（`docs/v0/M3-workspace-project/M3-design.md:1524`，“`listStates` ✓ 空列表（3.17）”）；工作区的状态列表也不含已归档项目（`api/modules/project.yaml:606`）。工作项的回答只带 `state_id`，没有按 id 读状态的接口；“最近”的 `RecentVisitIssue` 同样只有 `state_id`（`api/modules/navigation.yaml:858-883`）。
- 网页侧没有可修之处：浮层自己的读已读过项目的状态，状态 store 的这个项目的列表是已读的 `[]`，`getProjectStates` 不回落（`web/apps/web/core/store/state.store.ts:114-121`）；项目 store 给出已归档的项目、角色 15；回答里有状态时现有的 store 与下拉画得出名字（反事实的探针把那次读答成归档前的 5 条，按钮即 “State: Backlog”）。下拉画 `selected?.name ?? t("state")`（`web/apps/web/core/components/dropdowns/state/base.tsx:97`，读屏的前缀 `:132`）即 “State: State”。收据 `t3-probe-peek-r2`、`t3-probe-browse-r3`、`t3-probe-peek-answered`（都 exit 0）。
- 只有通知页的浮层会画已归档项目的工作项：浏览页与首页“最近”走链接之后都是 “This project is archived”（`t3-probe-browse-r3`）。另请负责人知悉一处设计上的不对称：已归档项目的标签照列、状态不列（M3 设计同一行）。

P8 不改契约（契约是负责人的）：这一件进 P8 的收官报告，作为三件产品取舍的第三件请负责人定，四个做法——**i** 已归档项目的状态对它的成员只读地列出（改 `listStates` 的语义，网页不用改，反事实的探针即证）；**ii** 工作项的回答（与 `RecentVisitIssue`）带状态的名、组与颜色；**iii** 不改契约：通知页不为已归档项目的工作项开浮层（像浏览页那样说 “This project is archived”），或浮层在已归档项目上省去状态一行——前者改 P4 的通知预览，后者改 M4 共用的 `peek-overview/properties.tsx`；**iv** 维持并写明理由。M8 照负责人定下的做。

- **来源** `RV/P5b-web-intake-files-embed-review.md:176`（已归档项目的工作项在通知页浮层里状态是占位，状态的读答 200，`t9-probe-4-peek-fields`，根因未查；“M7 收官或 M8 查明原因”）。**何时验收：** 原因已由 P8 查明（上文）；照负责人选的做法：i 或 ii——已归档项目的工作项在通知页浮层里状态一栏显示状态名；iii——照取舍不开浮层（说已归档）或不画状态一栏；以一格单测（`FakeNerve` 加真的 store，由 `GET /api/v0/projects/{id}/states` 或工作项的回答决定）与一个 `e2e/acceptance/` 的页面核对钉住，`e2e/stories/collaboration/h20-notification-late-pages.spec.ts` 的请求集不变；iv——在此写明理由。
- **来源** `RV/P4-web-notifications-review.md:150` 的末句（同一现象最初由 P5b 的 T9 探查记下：不是收集箱的事，是 P4 浮层在已归档项目上的缺口，交 M7 收官与 M8）。**何时验收：** 与上一行同一个决定、同一组格。
- **来源** `RV/P7-web-favorites-recents-review.md:219` 的末项（最近访问的工作项行对已归档项目没有状态，要显示是契约的改动：`RecentVisitIssue` 加状态的名与组，负责人）。**何时验收：** 照负责人选的做法：i——首页“最近”的工作项行对已归档项目也画状态（读这个项目的状态列表，一格单测核）；ii——`RecentVisitIssue` 带状态的名、组与颜色（契约、服务端与组合测试，网页的行以一格单测核）；iii、iv——写明“最近”的行不画状态的理由。
- **来源** 台账 `progress.md:44`、`rulings.md` 的 F-22，入库的见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#3-实施中的裁定) §3 的 T3 一条与 §4.6 B.1 的第 3 件（T3 的根因与四个做法；P8 不改契约）。**何时验收：** 负责人的决定写在本条下（日期与选的做法）；M8 照它落地并满足上面三行的验收；选 i 或 ii 时同时更新 M3 设计 `:1524` 一带与 plane-diff（i 与 Plane 不同）。

**处理结果（M7/closeout，2026-11-30）：** 截至收尾负责人未定（[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#46-给负责人) §4.6 B.1 的第 3 件，F-22；P8 的主控 2026-11-29 已与 CI 的三项一起以大白话报告负责人），随 M7 的最终报告再报告。M8 照上面各行的“何时验收”，以负责人的决定为准，决定（日期与选的做法）写在本条下。本条不关闭。

**处理结果（M8/P5）：** 负责人 2026-12-03 选 **i**（[M8 设计](../M8-design.md) §15 D 的第 3 件），2026-12-10 在 P5 预检之后定首页“最近”的读法取 (c)（[P5 spec](../specs/P5-correctness.md) §7 问题 1）；P5 照做（spec §2.8、§2.9 第 3 项、R6）。
- **26.1**（通知页浮层）：`listStates` 对已归档项目的有效成员照列（M8/P5 的 T8，`35610971`）：查询去掉隐藏已归档项目的过滤（与 `listLabels` 同形），授权不变（`findAndDecide`、`state.list`），工作区的状态列表仍不含已归档项目；契约 `api/modules/project.yaml` 的一句改实。浮层不用改：它自己的读给出状态名，按钮停用（只读）。单测 `web/apps/web/core/components/issues/peek-overview/archived-state.test.tsx` 两格（`FakeNerve` 与真的 store，状态名由 `GET /api/v0/projects/{id}/states` 的回答决定）；服务端 `TestListStates`（adapter）、`TestPermissionMatrix` 的 `listStates` 已归档一格与 `TestListingWorkspaceStatesIsListingEachProjects` 在旧代码上失败，后者另核每个矩阵账户“已归档项目的状态恰在他是有效成员时列得出”。页面核对是 K18 (page) 的已归档项目一条（`e2e/stories/collaboration/k18-notifications-pages.spec.ts:189`，`m8-pages` 三个引擎：bob 的通知的浮层说 “State: Backlog”、只读；放在 `e2e/stories/` 的 `m8-pages`，不另建 `e2e/acceptance/` 的文件），`h20-notification-late-pages.spec.ts` 的请求集不变（`t9-h20-notification`）。四个变异（加回过滤、工作区的列表也含、不判授权、访客不许读）各死在所指的格，e2e 加回过滤的变异死在接口的一句与页面的两句。本段关闭。
- **26.2**：与上一行同一个决定、同一组格。本段关闭。
- **26.3**（“最近”的工作项行）：取 (c)（T9，`fc6aadb2`）：新 `home/widgets/recents/use-archived-member-projects.ts` 的 `useArchivedMemberProjects` 等地址的工作区在项目 store 里的未归档项目列表答到，之后对“最近”里不在那张列表的项目以项目页的键读一次已归档项目列表（`useArchivedProjectsFetch(slug, wanted)`），交出其中 `member_role` 不为空的；`recents/index.tsx` 对每个 id 画一个 `ArchivedProjectStates`（`archived-project-states.tsx`，恰一次读这个项目的状态）——1 + N 次读。单测 `recents/archived-rows.test.tsx` 六格与 `rows.test.tsx:120-123` 改过的一格；H17 (page) 改 `:246` 的标题、`:278`（已归档项目的行带状态）与 `:305-310`，加“首页恰一次 `GET …/projects?archived=true`”的正断言（主控的 Ruling）；K18 (page) 同一条：他的首页“最近”画出 Note 的状态，读已归档项目列表一次、Old 的状态一次；曾是 Old 的成员、访问过 Note 的 walt 首页不再有它，不读 Old 的状态。“最近”的七个变异各死在所指处（两条 `swr` 的 lint 变异由 `make lint-web` 杀），e2e 不画子组件的变异死在 Note 的行与 Old 的状态两句。副作用：已归档列表读进来之后，“最近”里这个已归档项目的项目行显示它的成员（之前不显示），告知负责人（[P5 阶段记录](../reviews/P5-correctness-review.md) §7）。本段关闭。
- **26.4**：负责人的决定写在本条上（2026-12-03 的 i，2026-12-10 的 (c)）；M3 设计 `:1524` 一带（与 `:119`、`:538`、`:913`）行内改，[差异清单](../../plane-diff.md) §四 加已归档项目的状态一行（i 与 Plane 不同）；状态 store 的回落与 [M7-M8-27](#M7-M8-27)、标签 store 的 `answeredAt` 与 [M7-M8-17](#M7-M8-17) 的 17.2 一起核。本段关闭。

见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.7、§4.11。本条关闭。

<a id="M7-M8-27"></a>
## M7-M8-27 状态 store 的回落没有归档守护（R32）

与 [M7-M8-26](#M7-M8-26) 的根因无关：那里状态 store 自己的列表是已读的 `[]`，回落根本走不到（台账 `progress.md:44`，`rulings.md` 的 F-22），所以单独成条。

- **来源** `RV/P6b-web-workspace-views-review.md:196`（R32：`web/apps/web/core/store/state.store.ts:114-121` 的 `getProjectStates` 对没读过自己列表的项目回落到外壳读的工作区目录，不看项目是否已归档、调用者是否成员；工作区目录不含已归档的项目，于是已归档项目回落得 `[]`、说成“这个项目没有状态”。标签 store 在 P6b 加了这层判断——`web/apps/web/core/lib/project-scope.ts:10` 的 `joinedAndUnarchived`，`label.store.ts:131` 用；状态 store 同形状，不是 P6b 引入的）。**何时验收：** 照原条：M8 照标签 store 以 `joinedAndUnarchived` 判断，并补“已归档不回落”“不是成员不回落”两格（去掉判断的变异让它们失败）；同一次定 [M7-M8-17](#M7-M8-17) 的标签 store 要不要比 `answeredAt`；或写明维持的理由。M7-M8-26 若选 i，回落与列表的语义要一起核（已归档项目有自己的列表之后，不回落的那一支仍成立）。
  - **处理结果（M8/P5）：** 照标签 store 做（M8/P5 的 T9，`fc6aadb2`；[P5 spec](../specs/P5-correctness.md) §2.9 第 1 项、R7）：`getProjectStates` 只对调用者已加入且未归档的项目回落到工作区目录（`joinedAndUnarchived`），不是成员或已归档的给 `undefined`（没读过，不是“没有状态”）。`store/state.store.catalog.test.ts` 的“已归档不回落”“不是成员不回落”两格在旧代码上失败（答的是数组），去掉判断的变异 `t9-mut-state-guard` 让这两格失败。与 [M7-M8-26](#M7-M8-26) 的 i 一起核过：已归档项目有了自己的列表之后（`listStates` 对成员照列），不回落的那一支仍成立——浮层与“最近”都读这个项目自己的列表、不经回落。标签 store 的 `answeredAt` 见 [M7-M8-17](#M7-M8-17) 的 17.2。见 [P5 阶段记录](../reviews/P5-correctness-review.md) §4.7。本条关闭。
