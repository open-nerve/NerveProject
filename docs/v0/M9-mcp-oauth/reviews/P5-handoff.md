# M9 P5 通知与本人交接评审

覆盖 [P5 计划](../plans/P5-planning-personal.md) T6、T9 的本人入口和 T11 的 L19 与隔离检查。原始约束见[规格 2.4、2.5](../specs/P5-planning-personal.md)。所有验证均使用一次性数据库、合成账号及受控协议客户端，未进行外部 Agent 真机试用。

## 1. 交接的授权边界

[身份用例](../../../../server/internal/modules/identity/app/handoff.go)和[同源接口](../../../../server/internal/modules/identity/adapter/http/handoff.go)扩展 P4。`POST /api/v0/me/approvals/{approval_id}/handoff` 仅供本人会话。PAT、委托凭据、缺失或错误 Origin 及失效的浏览器绑定均不能触发业务。审批 ID 仅用于定位。同源决断令牌与用户、会话、浏览器交互代次、授权版本、操作及密封计划绑定。登录切换、失效、已发生决定的二次提交和不同用途的输入均会被拦截。

| 原意图 | 本人提交 | 服务端效果 |
|---|---|---|
| `update_notifications` 的整栏已读 | 只交决断令牌 | 仅使用已批准的栏与归档、暂缓条件。由服务端固定截止时间并分批提交，MCP 只能查进度。 |
| `get_files` 的打开 | 只交决断令牌 | 由原宿主与原文件重验资格。只有本人页面取得短时地址。 |
| `attach_file` | 首次交决断令牌和所选文件的名称、大小、类型。传输后交决断令牌及 `complete=true` | 原意图匹配后由服务端预留。文件内容通过原 `putAsset` 通道上传。最后按服务端记录的唯一目标完成确认。 |

[白名单](../../../../server/internal/modules/mcp/app/handoff.go)只允许已冻结且要求本人批准的单步操作。[装配](../../../../server/internal/bootstrap/mcp_handoff.go)在业务调用前重读操作归属、状态、期限、同意和计划。提交时重验原会话和当前委托。没有可以另传命令、资源 ID、替代账号或其他目标的入口。`F.copy` 虽涉及外部存储，仍走原操作续办路径。用户输入、网络上传和连续多批写入之间均不持有外层审批事务。

[本人页面](../../../../web/apps/web/core/components/settings/profile/connections/handoff.tsx)在批准后留在原会话，要求本人再次确认具体动作。刷新可恢复仍有效的意图。打开文件时只显示按钮，点击才向新窗口交出有效地址，禁用 opener 和来源头。DOM、持久化数据和 MCP 响应不写临时地址。上传前用户须自行核对内容。浏览器只把名称、大小和类型交给业务接口。切换账号或关闭页面会中止进行中的文件传输。页面提示区分准备失败、传输中断、最终确认未核实，以及已上传、等待评论、已绑定。丢响应后先查记录和宿主，禁止自动重发。

## 2. 通知的原生路径和证据

- [读写适配](../../../../server/internal/modules/notification/module_personal.go)调用原生 `GetUnreadCount` 和 `ListNotifications`。原有可读项目查询先取连接上限与 OwnOnly 的交集，再进入通知 SQL 的列表、计数和关联解引用。`all` 与 `other` 是相同的普通栏，均排除提及。`both` 合并两栏。按发生时刻和 ID 倒序，仅推进实际装入结果的行。重复查看不标读，迟到事件需刷新首屏。简报缺少 N 读时不补提及。目标项目的可见范围不能核实时标记 `mentions_omitted`。
- [指定消息](../../../../server/internal/modules/notification/app/personal_change.go)复用 `UpdateNotification.reach` 的原生收件人、项目和访客判定。规划使用同一次授权判定返回的消息行。执行沿用原生锁行、业务时钟、状态变更和响应。锁内复核冻结状态与权限，改变和操作回执在同一事务。多个目标先批准。普通 REST 未挂委托回调时保留原行为。
- [整栏标读](../../../../server/internal/modules/notification/app/personal_marks.go)要求整区有效覆盖、明确 `explicit_all=true`、`action=read` 和目标栏。范围摘要绑定各项目、成员代次和 OwnOnly。本人提交时固定原生截止时刻。每批按 ID 选锁至多 1,000 行，跳过锁定行。锁后在同一事务复核主体、会话、委托、操作租约、范围摘要和原生权限。后续批次仍用首次时钟，早期事件迟到按原有规则处理。
- [批次 SQL](../../../../server/internal/modules/notification/adapter/postgres/queries/mark_personal.sql)使用与原 `mark_read.sql` 相同的筛选。在选锁与写之间插入业务保护，核对实际更新数量。以操作、栏、批序唯一记录实际写入数、末尾游标、截止时刻、范围摘要和是否结束。最后一批同时写 P4 步骤回执。迁移 `00077`、sqlc、运行角色及定期清理同步登记。批次证据保留七天，按每次最多一千行清理。
- [进度](../../../../server/internal/bootstrap/mcp_notification_progress.go)只由已提交回执累计。复查剩余单独显示，无法复查时显式提示。存在未完成批次时，P4 单步骤底层没有终结回执，按 `unknown` 封存。查询依据已提交的批次证据投影 `partial`。恢复作业不会重新标读。撤销授权后，仅本人近期记录保留脱敏数量，隐藏连接名、目标、原始消息与差异。

## 3. 先红后绿和故障注入

| 测试 | 观察和回归 |
|---|---|
| `TestOAuthBrowserBoundary`、`TestHandoffRequiresCurrentPersonalDecision` | 新接口最初 404，白名单函数未定义。接入 OpenAPI 与浏览器保护后，身份 HTTP 与 MCP 单测通过。过期、错会话、错代次、错授权版本、已落回执及文件复制均不能作为本人交接。 |
| `TestConstraintAndIndexNames`、`TestMigrationsGoUpDownAndUpAgain` | 先命中新表命名清单缺漏。补表、主键、约束、索引及回滚清单后两项通过。 |
| `TestMCPNotificationConsumesOnlyReturnedRows` | 先缺少实现。使用 Go overlay 将游标改为推进到预取末尾，40 条同时间交错数据在第 30 号目标报缺项。恢复按实际消费推进后通过。改筛选或变更授权版本的游标被拒绝。 |
| `TestMCPNotificationPageBeforeProjection` | 首轮夹具引用不存在的项目触发外键，改为真实另一项目。逐屏解开受控测试引用，对照 33 个合资格数据库 ID。项目外消息和非本人创建的工作项不挤占位置，前后读状态一致，限定项目无整栏分支。 |
| `TestMCPNotificationBriefSelection` | WEB 有 7 条提及，TWO 有 2 条。最初 WEB 单项目错误返回跨项目总数，修正后两项分别为 7 和 2，整区为 9。目标缺失或只在其他项目有 N 读时明确省略。 |
| `TestMCPNotificationsScopeAndSingleChange`、`TestMCPNotificationPersonalBatchProgress` | 先观察到工具未接入。随后真实协议客户端读、单条变更、整栏计划、生效前零改动、两次确认、浏览器越界、重放拒绝、历史与 `get_operation` 核对通过。普通栏 1,001 条提交两批，提及栏 3 条独立提交。 |
| `TestMCPNotificationCommittedFacts` | 真实 PostgreSQL 提交边界注入七组故障。第二批回执拒写会回滚该批，其他标签再标读最后一条后本次仍计 1,000、剩余为 0。撤权、降权、过期、第一批提交后模拟进程退出均只计 1,000。第二批已提交但响应丢失计 1,001。插入一个早期迟到和一个新事件后，前者纳入，后者保留，计 1,002，剩余 1。恢复与重放不追加改动。进程中断用提交边界取消和真实恢复任务重放模拟。 |
| `TestMCPNotificationSkipLockedAndSeparateFilters` | 独立事务持锁，普通、归档、暂缓各处理一条，保留提及与锁定消息，反复扫描时显示 `unchanged` 及剩余 1。 |
| 前端单测 | 首轮新增 6 项失败，补服务与页面后 60 项通过。再次补签名地址隐藏与失败恢复，3 项先红，最终 3 文件 62 项通过。 |
| 浏览器与隔离 | 主流程 Chromium 报告 L19 与 L21 均通过。L19 原生页面、PAT 和真实协议客户端共用 `expectInboxState` 核对两栏计数、修改者、已读时间、暂缓和归档。`mcp-artifacts.spec.ts` 五组通过，包括本人页面故障与中断。上传探针用真实本机预留并拦截合成 PUT，检查标记不进入控制台、报告及压缩包。 |

定向执行 `go -C server test ./internal/modules/notification/... ./internal/bootstrap -run 'Test(MCPNotification|MarkRead|MarkAllRead)' -count=1 -parallel=4`，实际命中原生 app、PostgreSQL 和 bootstrap，均通过。另验工作项访客规则守卫、原生更新、迁移升降级、关键词、双语键、页面与故事类型。统一生成检查、跨浏览器复验和全量门禁以主流程记录为准。

## 4. 复审补充 · 授权、工具目录与原生动作

逐项追踪[当前授权交集](../../../../server/internal/modules/identity/app/coverage.go)、[工具目录](../../../../server/internal/bootstrap/mcp_capabilities.go)、[目标解析](../../../../server/internal/modules/mcp/app/shortcuts.go)和[界面勾选](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)。同一请求所需字段必须能在实际目标共同成立。新项目缺失授权或仅继承未来读取权时，不能借旧项目的选择获得整区写入。

| 操作 | 精确上限 |
|---|---|
| 通知整栏标读 | 完整覆盖且每个项目均可使用该分支。可用筛选取交集。仅本人可见项目由原生逐行判定，测试两条提及仅处理自己创建工作项的那条。卡片传 `action=read`、`explicit_all=true` 和 `kind`。`all` 是普通栏的兼容名称。 |
| 访问记录 | 截断会删除当前区较旧的记录，要求全部项目具备资格且都没有 OwnOnly 限制。在计划内冻结全区条件，防止记录前范围变化。 |
| 收藏 | 限定项目可经批准移除本人在该项目下的单项收藏。新建、改名、指定收藏夹及删除整夹需要整区资格，整夹删除另验无 OwnOnly、X、近期本人批准及每个受影响项目。根目录与父文件夹信息依当前有效范围输出。 |
| 偏好与视图 | 限定项目仅提供项目和规划页可用的布局输入，样例为项目键及单字段布局。工作区导航字段取各项目共同上限。共享视图的新建在项目限定时要求 `project`，工作区级写入在目标解析时再验当前范围。 |
| 卡片与提示 | 归档和暂缓按通知口径说明。投稿日期为单日。私有草稿与编辑投稿示例从实际授权字段中选取。文件 metadata 的宿主、文件二选一及上传目的说明都按投影后的真实选项输出。 |

`TestPersonalCoverageKeepsLocalRights` 先发现受限分支误删单项收藏。`TestPersonalHintsFollowProjectedInputs` 先发现限定项目示例指向工作区。`TestMCPPersonalScopedCatalog` 在真实数据库中先发现仍展示整区专属的 `N.folder`。新增授权页用例先发现选单项项目时仍可勾选全区动作。修复后，上述用例与双项目、模拟新增只读项目、跨项目裁剪和原有导航、视图、偏好、通知、审批检查均通过。定向前端 63 项、TypeScript、关键词、oxlint 和 Go 模块及装配 lint 通过。
