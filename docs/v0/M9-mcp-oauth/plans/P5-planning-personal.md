# M9 / P5 实施计划 · 规划、协作与个人数据

**阶段结论**　[验收记录](../reviews/P5-planning-personal-review.md) · 35 个工具，三端 L15–L21，918 项端到端及 244 次竞态测试通过

> 执行代理按 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 逐 Task 实施，用勾选框跟踪证据。所有检查均为实施时要求。

**Goal**　交付 L15–L21 的 18 个工具和已发布工具的受限扩展，证明投稿、分诊、草稿、规划与个人数据经过正确授权并能真实恢复。

**Architecture**　复用 P4 受限操作单与审批页面。issue、planning、asset、notification、navigation、workspace 和 project 各自持有数据、事务和业务决策。跨模块协作由 bootstrap 装配，MCP 只协调步骤与输出。

**Tech Stack**　Go、PostgreSQL、sqlc、goose、原有作业设施与文件存储、OpenAPI、React Router、TypeScript、Playwright 及隔离 S3 夹具。

**Spec**　[本阶段合同](../specs/P5-planning-personal.md) · [P4 交接](../specs/P4-issue-operations.md) · [目录](../tool-catalog.md) · [授权](../protocol-and-access.md) · [验收](../acceptance.md)

## Global Constraints

- 入口条件为 P4-A1–A7 通过、L9–L14 已完成配对。`server/internal/modules/` 下的路径省去该前缀，`BS` 指 `server/internal/bootstrap`。新增文件是拟定落点，实际以 P1–P4 模块装配为准。
- 每项先在隔离副本记录失败，落入原用例或中立端口后重复同一测试。分项提交，记录差异、受影响的旧测试与证据路径。原生事务、登录隔离、用户可达动作和既有 REST 返回保持兼容。承接 P4 角色保护、浏览器交互代次与恢复作业（审查 01、04、07）。
- 每请求 15 秒。显式独立目标或业务写次数最多 20，原生完整集合另判。批量、终局分诊与发布先审批，删除和整体覆盖另加 X 及本人近期验证。每个新分支都要裁剪目录、参数、示例和 next，旧 grant 不自动开通。
- 仅用隔离自动化客户端、临时存储和本地假接收器。不得在当前 Agent 注册、授权、发外部消息或重置真实数据。对象存储交互不得占用数据库事务。

## Review Focus

1. 受理前后的可用操作不同，旧删除批准不能改成清记录或删正式工作项。T1、T2。
2. 小模型只能看到草稿摘要，但发布必须检查锁定的完整存储值和附件。T3、T9。
3. 首次零项冻结与已冻结后零项不同，受限访客不能获得全量统计。T4、T5。
4. all 不含提及，双路分页不能漏掉未消费的消息。个人入口可能连带其他项目。T6、T7、T8。
5. 确认上传、实际绑定和复制完成有不同边界，连接中断不能让副本翻倍。T9、T10。

## Tasks

阶段入口先把 `tools/keywords.json` 的 phase 推进到 `M9/P5`，执行 `node tools/parity.mjs` 和 `node tools/keywords.mjs`。确认 L1–L14 已配对，L15–L27 的缺口各有期限。本阶段 L15–L21 每补一版同步缩减 lacks，两版齐全立即移入 pairs。不能延后前序阶段的到期项。

### T1 收集箱列表、投稿与编辑 · P5-A1

- [x] 在 `BS/mcp_intake_test.go` 先对照启用、关闭、归档、本人访客、他人访客与五种有效状态。将一条暂缓设在时钟边界，检出把列表总数当未处理数、允许终态删除和读取隐藏投稿的错误。
- [x] 在 `issue/app/list_intake.go`、`count_intake.go` 与 `issue/adapter/postgres/queries/intake_counts.sql` 中保留当前有效状态及 OwnOnly，增加委托项目约束。通过 `mcp/app/intake.go` 对接列表和计数，P3 简报只接授权内待办。
- [x] 经模块根复用 `issue/app/submit_intake.go`、`update_intake.go`、`delete_intake.go`。将 [UI 状态限制](../../../../web/apps/web/core/components/intake/content/header/intake-actions.ts#L87)与 P4 默认指派、子树及文件影响预览、锁内复核接到相应分支。含附件的投稿分别撤去 F.delete 和文件类 X，验证宿主、附件和事件均不变（审查 06）。
- [x] 在 server 目录运行 `go test ./internal/bootstrap -run 'Test(MCPIntake|Intake)' -count=1`，核对原生投稿、默认订阅、字段限制和无权零写。提交删除批准后改成受理，再请求继续必须拒绝。

### T2 分诊与后续更新 · P5-A2

- [x] 在 `BS/mcp_triage_test.go` 验证错误状态转换、已到期暂缓、缺失 until、越域重复目标、终局重放以及只获 T 却要求受理后改负责人。先证明显式缺权会在错误实现中留下半次受理。
- [x] 由 `mcp/app/triage.go` 将五种操作映射到 `issue/app/triage_intake.go`。复用原生转移校验和锁内时间，after_accept 先经 P4 全字段预检，再以受理结果为基准提交第二步。
- [x] 注入默认状态变化、受理提交后断线、第二步失败、两步之间撤权。比对 `BS/intake_triage_events_test.go`，恢复最多追加一次字段变化，不能多一次分诊活动、通知或事件。审批过期后只建议针对已受理项另发已确认未完成的更新或本人处理。

### T3 私人草稿、合并与发布 · P5-A3

- [x] 在 `BS/mcp_drafts_test.go` 建同名不同作者、无项目、跨项目、未知字段、过期修订和未完成附件样本。逐个去掉指派、排期、提及和文件移动的授权。每个拒绝都要证明原稿、文件和正式任务数量未变。
- [x] 接入 `issue/app/draft_reads.go`、`draft_writes.go`。`mcp/app/drafts.go` 只传增量与修订，原模块负责从完整值合并，绑定 base_updated_at。更新项目时两端均复核，禁用无损性不可证的写法。
- [x] 按 `issue/app/lock_draft_publish.go` 的工作区、项目和草稿锁序进入 `publish_draft.go`。在建单及附件转移之前核对解码后的真实动作与批准快照。`asset/app/draft_assets.go` 和步骤回执进入原事务，不能拆出 MCP 自己的删稿请求。
- [x] 在 `issue/app/draft_writes.go` 与 `asset/app/draft_assets.go` 复用迁移集合，独立删稿按 `asset/adapter/postgres/queries/deletion.sql` 的完整影响复核。覆盖无附件改项目、有附件改项目或发布缺 F.transfer、删稿缺 F.delete 或文件类 X、批准后新增附件、全权通过与隐藏影响统一关闭。核对旧新两端、文件版本、原稿和事件同成败。
- [x] 结合 `BS/draft_assets_atomic_test.go` 和 `BS/issue_draft_publish_effects_test.go`，在转移前、转移后、消费后及提交响应丢失处断开。前者全回滚，已提交者按原操作查单。T9 接通真实上传后再用页面复测一次。

### T4 规划读取与维护 · P5-A4

- [x] 用 `BS/mcp_planning_test.go` 覆盖开关关闭仍可达详情、归档项目、原生访客角色的工作区管理员、OwnOnly、归档迭代日期重叠、模糊同名候选和模块负责人非有效成员。
- [x] 经 `planning/app/list_cycles.go`、`list_modules.go`、`get_progress.go`、`module_links.go` 和 `issue/app/planning_stats.go` 补 `mcp/app/planning.go`。补 P3 简报与项目词典中的可用规划来源，P4 网址只对已授权模块开通。按同一受限读快照验证进度与候选。
- [x] 管理迭代和模块分别使用 planning 的 create、update、archive、delete 用例及 `planning/app/lock.go`，明确恢复分支。预览日期、成员集合与归档影响，锁内复核状态和删除者资格。成员覆盖需修订和 X。
- [x] 运行 `cd server && go test ./internal/modules/planning/... ./internal/modules/mcp/...`。验证选择某项排期仍是 W 字段写，规划本体按 P，工作项修改不能获得模块管理权。

### T5 整轮结转和冻结 · P5-A4

- [x] 在 `BS/mcp_transfer_test.go` 构造同项目未完成 0 项、30 项、只有取消和完成项、已冻结、跨项目目标、日期刚跨日及后台冻结先提交的序列。先用仅看移动数量的判断证实会漏掉冻结。
- [x] 在 `planning/app/transfer_cycle_issues.go`、`freeze.go` 与 `issue/app/cycle_transfer.go` 内复用同一资格集合，给预览和锁内执行提供受限目标、快照变化和实际转移数。`mcp/app/transfer.go` 只调用一次原生命令，批准后范围改变拒绝重算执行。
- [x] 注入写快照后转移失败，断言两者同时回滚。整轮 30 项不截断。对比 P4 单项和多项更新，两者均无冻结。重放原回执不得重复发出活动。

### T6 通知双栏、计数与更新 · P5-A5

- [x] 在 `BS/mcp_notifications_test.go` 建同时间交错两栏、晚到事件、关联项目被移除、未读与暂缓及归档组合。先用过早推进游标的变异观察缺项，检查第一屏与全量去重后的 ID 列表。
- [x] 在 `notification/app/inbox.go`、`list_notifications.go` 及 `notification/adapter/postgres/queries/inbox.sql` 让受限项目和行级资格先于计数、分页与关联解引用。`mcp/app/notifications.go` 保存两路已消费位置。P3 简报只按 N 读加入提及摘要。
- [x] 指定消息使用 `notification/app/update_notification.go`。按审查 08、09 在 P4 会话交接合同登记整栏 read，只允许整区授权及本人提交。`notification/app/mark_all_read.go` 保留原 REST 行为。委托路径先绑定批准的筛选、主体和栏，由首次本人提交固定事件截止时间、项目集合及逐项目 OwnOnly。
- [x] 先以 `BS/mcp_notifications_test.go` 检出只在起点检查授权、仅按前后计数差报告及业务写与回执分开落库。复用 `notification/adapter/postgres/queries/mark_read.sql` 的筛选和跳锁规则，委托批次在同一事务先选锁最多 1000 行，再按 P4 顺序保护并借新语句复核当前授权、角色、范围和有效期，只改本批锁定行。批间撤权或范围变动立即停止。
- [x] 用 P4 原事务端口写唯一的操作、栏、批序回执，登记本批实际改动数、末尾游标与终结标志。补齐迁移、运行角色授权、清理和 `make gen`。回执故障回滚该批。只按回执聚合，查询和恢复作业均不得自动补标。
- [x] 用 1001 条无锁未读，第一批提交后分别注入第二批失败、撤权、服务进程在启动第二批前退出及第二批提交后丢响应。另让其他标签在第二批失败后标读剩余一条。仅首批成功时本次仍为 1000 条，两批成功则为 1001 条。撤权后仅本人会话核对。另验跳锁、归档、暂缓、晚到事件及跨栏计数。运行 `go -C server test ./internal/modules/notification/... ./internal/bootstrap -run 'Test(MCPNotification|MarkRead|MarkAllRead)' -count=1`，核实用例被选中。

### T7 已保存视图与列表 · P5-A6

- [x] 在 `BS/mcp_views_test.go` 用工作区访客、项目 OwnOnly、所有者、其他管理员及失效筛选建立样本。验证越域筛选不能被删除后跑更宽的列表，界面临时变更不应出现在保存结果中。
- [x] 经 `navigation/app/view_reads.go`、`view_sight.go`、`view_writes.go`、`view_locks.go` 和 P3 类型化查询入口实现 `mcp/app/views.go`。视图读取及运行归 R，写共享配置另需 N。限制项目授权不可写工作区视图。
- [x] 核对项目和工作区两套创建、修改、删除。其他管理员仍不能编辑，删除按原权限及 X 验证。查询只消费持久化条件，不能写最近访问或把过期结果直接转为批量任务。

### T8 收藏、最近访问与四类偏好 · P5-A6

- [x] 在 `BS/mcp_shortcuts_test.go` 和 `BS/mcp_preferences_test.go` 建跨域文件夹、20 条旧访问记录、并发修改布局和账号切换。先重现删除文件夹连带隐藏项、记录新访问挤掉原项的风险。
- [x] 在 `mcp/app/shortcuts.go` 经 `navigation/app/favorite_locks.go`、`delete_favorite.go`、`record_recent_visit.go` 和原生列表用例分开核验。只读不触发记录。无法证明完整覆盖的授权统一禁相关写，不通过观察某一隐藏记录切换入口。
- [x] 在 `mcp/app/preferences.go` 分别接入 `workspace/app`、`project/app`、`planning/app` 的 get_preferences 与 update_preferences。先读完整当前值，在原写边界内核对修订再合并。清单移除无权限字段与示例。
- [x] 运行 `cd server && go test ./internal/modules/navigation/... ./internal/modules/notification/... ./internal/modules/mcp/...`。验证旧修订不覆盖较新的布局，偏好不改变其他账户或业务对象。

### T9 受控文件交接与绑定 · P5-A7

- [x] 先由 `BS/mcp_file_handoff_test.go` 构造换号、失效操作单、错误宿主、文件大小或类型不一致、待发布评论和禁用授权。检测所有结果、文本回退和审计字段中的签名地址与对象键。
- [x] 在 `mcp/app/files.go` 对接 `issue/app/asset_access.go` 和 `asset/app/prepare.go`、`complete.go`、`attachment_publication.go`、`draft_preparations.go`、`delete.go`。扩展 `POST /api/v0/me/approvals/{id}/handoff` 的文件动作并执行 `make gen`。通过同源防伪检查、本人会话和服务端浏览器交互代次后，按审批 ID 反查操作、目标及步骤。PAT、OAuth、过期和跨会话交接均拒绝。核对 P4 操作结果与宿主绑定事实。本人打开只能在授权后由同源页面取得地址。
- [x] 在 `web/apps/web/core/components/settings/profile/connections/` 接入 `web/apps/web/core/components/assets/` 既有传输控件。本人选文件并确认，区分上传完成、等待评论、已绑定。P4 的讨论入口复核附件来源与非空评论文本，P5 的发布入口复查文件准备状态。
- [x] 在临时文件与隔离 S3 两套夹具中验证相同字节、重复确认和删除。新评论文件只有留言成功后可报绑定。切换账号或撤销时未完成页面不能继续。用 `make test-web` 核对交接页与异常文案。

### T10 复制与断线对账 · P5-A7

- [x] 在 `BS/mcp_file_copy_test.go` 分别于预留提交、对象写完、最终发布提交后切断响应。原生重复复制会新建文件，先证明直接重试造成重复的用例能被检测。
- [x] 在 `asset/app/duplicate.go` 的首次 Access.Within 中把唯一目标 ID、候选和步骤关联。对象复制在事务外。最终事务复查源、目标、当前授权、租约和候选内容，发布及最小回执同提交。P4 独立恢复作业通过 `mcp/app/file_copy.go` 按同一目标对账，隔离原执行者后仍须核实存储和发布状态。回执缺失不等于未复制，不能自动再次调用新建复制。
- [x] 回归 `asset/app/cleanup.go` 的失败清理。已上传且丢响应的目标保留，未完成对象可收回。人工核对前不给未知状态续办。用 `cd server && go test ./internal/modules/asset/... ./internal/bootstrap -run 'Test(MCPFile|Duplicate|Asset)' -count=1` 核对实际用例被选中且最多一个可用副本。

### T11 三端证据与阶段出口 · P5-A1–A8

- [x] 在 `e2e/stories/mcp/` 为 L15–L21 各写独立页面、API 两个文件。两个版本直接调用 `e2e/fixtures/assert/mcp-personal.ts` 中合同第 4 节的同名断言。第三份以隔离 OAuth 客户端及必要的本人交接页面跑相同意图，核对差别与零写。
- [x] 将 `tools/parity.json` 的七个临时登记替换为 pairs，指定 `mcp-personal` 及对应导出函数。`M9/P6` 为到期兜底，P5 结束前须完成。运行 `node tools/parity.mjs`，再按角色遍历所有 35 个工具名、分支、示例和 next，交叉解读 P4 旧授权与新增授权。
- [x] 顺序运行 `make gen-check`、`make lint`、`make knip`、`make test`、`make test-web`、`make e2e`。复检 M4–M7 既有测试，确认页面、存储、行锁竞态与异步事件都实际执行。沿用 P2 隔离夹具，在通知与文件交接页注入失败和取消，检查报告、日志及压缩包无正文、签名与文件内容标记（审查 11）。
- [x] 新建 `reviews/P5-planning-personal-review.md`，按 P5-A1–A8 列证据和变异检出记录，回填差异清单及主文进度，明确 P6、P7 接收项。禁止把等待本人操作或未能复核的文件写为成功。
