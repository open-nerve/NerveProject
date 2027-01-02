# M9 合并前复审与回归验收

[专项设计](../M9-design.md) · [P8 首次签收](P8-small-model-trial-review.md) · [权限与失效](../protocol-and-access.md) · [验收约束](../acceptance.md#合并前新增回归)

2027-01-02，沿用负责人指定的自动化验收。复核从本地 `main@74cbeeb32` 到 M9 候选的全部变更，着重检查授权生命周期、客户端实际可见的工具、项目和字段范围、原生命令及回执。使用隔离 PostgreSQL、受控客户端和独立恢复环境。未接入真实宿主，未改开发库。原 P8 的评审、计数和问题记录保留为当次证据。

## 1. OAuth 连接连续性

| 检查位置 | 复现与原因 | 修复及验证 |
|---|---|---|
| [停用期间撤销](../../../../server/internal/modules/identity/app/client_registration.go) | 保留公开基址、停用协议、登记文件暂不可读。首次加载失败被永久保留，文件恢复后同一进程依然无法撤销 | 仅缓存成功加载的策略，串行加载。恢复后下一次撤销成功，旧访问凭证不可用。授权和换码入口仍关闭 |
| [换码、刷新与访问](../../../../server/internal/modules/identity/app/exchange.go) | 锁内检查后查询目标，期间可能跨过有效期。早先取到的时间仍被用于后续决策 | 在实际消费和认证结束时重新判定。分别让授权码、刷新令牌、访问令牌在目标读取时到期，逐项验证拒绝 |
| [无锁读取末尾](../../../../server/internal/bootstrap/mcp_dispatch.go) | 目标查询前读到的授权可能在查询期间被撤销。原路径复用了旧授权记录 | 权限重算后补读授权，校验绑定、撤销、版本和时限。两版协议 `2025-11-25`、`2026-07-28` 分别在返回目录前撤销，均收到 401，未返回原结果 |
| [临时依赖故障](../../../../server/internal/modules/identity/app/credential_lock.go) | 已认证命令再次查授权时，所有错误都走未认证分支。服务故障可能导致误判失效 | 明确失效才走拒绝路径。基础设施错误阻止写入，按暂时不可用处理。验证[命令与审批查询](../../../../server/internal/modules/identity/app/delegation_availability_test.go)、[令牌查询](../../../../server/internal/modules/identity/app/exchange_failures_test.go)和[资源入口](../../../../server/internal/bootstrap/oauth_resource_failure_test.go) |

[HTTP 与时钟回归](../../../../server/internal/bootstrap/oauth_continuity_test.go)验证上述边界。无锁读的保证截至发送前最后一次检查，此后提交的撤销由后续访问检查。写入由原生事务内的授权锁、步骤锁及租约保护。

这些复现分别证明了服务端的具体问题。旧试用只留下宿主未登录现象，缺少原始授权时长、换码与刷新证据，不能据此指定历史断开的唯一原因。临时连接仍为 10 分钟，持续连接依赖宿主轮换刷新，闲置 7 天、绝对 30 天上限均未放宽。浏览器回环可达性、宿主刷新目录和服务端令牌有效性需分别排查。

## 2. 权限继承与 Agent 的下一步

核心对照是同一用户在两个项目具备不同字段权限。目录可以合并两处可用分支，一次执行仍须在目标项目内独立匹配用户角色、原有业务规则、授权动作和完整输入。已授权项目须保持可用。

| 场景 | 修复与对照 |
|---|---|
| [上下文与负责人](../../../../server/internal/bootstrap/mcp_context_scope_test.go) | 新建项目可用的工作区权限曾被用于指定项目和工作项的上下文。现在指定目标按项目裁剪，负责人和默认指派人的名称还需相应成员字段。列表不再给出当前授权下不可执行的详情入口 |
| [保存视图](../../../../server/internal/modules/mcp/app/views.go) | 执行视图时逐个核对可用列表分支、实际筛选字段、项目、范围、词典值和修订。没有可用筛选字段时也从目录移除相应执行分支。旧条件不能通过别名扩大范围 |
| [通知](../../../../server/internal/bootstrap/mcp_inbox_projection_test.go) | 显式 `read=false` 首次仅 12 条，续页却恢复至 15 条。原因是保存归一化结果后丢失了显式字段。现在恢复原输入并在计数前投影，前后均为 12 条。未要求该筛选的查询仍为 15 条 |
| [详情与收集箱](../../../../server/internal/modules/mcp/app/read_projection_test.go) | 分区游标保留首次展开、评论条数及版本读取条件，跨项目关系按原条件复核。收集箱核对原项目和状态。旧通知或详情游标缺少原始字段时停止续读，按中英文提示去掉旧游标，从原条件重新读取 |
| [草稿](../../../../server/internal/bootstrap/mcp_draft_coverage_test.go)和[文件](../../../../server/internal/modules/mcp/app/files_scope_test.go) | 无项目对象曾能借用单一项目的权限。现在[统一检查](../../../../server/internal/modules/mcp/app/project_scope.go)整区、非空、所有项目均具备需要的分支和字段。草稿在计数前过滤。撤掉读取权后，原请求重放仅保留可见的执行事实，收回引用和修订信息。撤掉另一项目标题权后禁止新增无项目草稿，仍可在有权项目创建 |

[权限绑定](../../../../server/internal/modules/mcp/app/bind.go)负责还原原始输入，业务查询仍处理游标与对象的匹配。各工具的续页传参在[目录](../tool-catalog.md#31-查准查全查最新)中逐项列出。旧分区游标在参数绑定时即可被拒绝，[提示](../../../../server/internal/modules/mcp/app/argument_hint.go)不回显编号、正文或隐藏的字段。

## 3. 业务复用与写入恢复

| 调用 | 代码路径与复用结论 |
|---|---|
| 工作项读写 | [Find](../../../../server/internal/modules/issue/module_find.go)取用原搜索与三类列表用例。写入由[适配器](../../../../server/internal/bootstrap/mcp_native.go)交给[原生命令](../../../../server/internal/modules/issue/app/native_execute.go)，按实际影响检查、执行并登记回执。[讨论操作](../../../../server/internal/modules/issue/app/native_discussion.go)复用评论、订阅与反应用例 |
| 草稿与附件 | [草稿入口](../../../../server/internal/modules/issue/module_drafts.go)在业务层限定本人和范围。[草稿发布](../../../../server/internal/modules/issue/app/native_drafts.go)复用建单载荷解码器。[文件](../../../../server/internal/bootstrap/mcp_files.go)通过资产模块检查宿主和操作意图，上传、复制及回显分别核对用途和目标 |
| 计划、个人设置 | [计划变更](../../../../server/internal/bootstrap/mcp_planning.go)在事务内重算实际影响，经规划模块 ChangePlan 提交。[个人设置](../../../../server/internal/bootstrap/mcp_preferences.go)按工作区、项目或迭代调用各自 PageSettings 和 SavePageSettings |
| 成员与对外操作 | [成员适配](../../../../server/internal/bootstrap/mcp_admin_member_apply.go)在同一事务接入资格复核和回执。[项目](../../../../server/internal/modules/project/admin_members.go)与[工作区](../../../../server/internal/modules/workspace/admin_members.go)调用已有 AddMembers、UpdateMember 或 RemoveMember。[Webhook](../../../../server/internal/bootstrap/mcp_admin_hook.go)交给业务模块 ApplyAdmin 处理 |

**实际修复。** 查询本人审批、会话、浏览器代次或授权失败时，部分路径将暂时故障当作已拒绝，清掉剩余计划。另一些路径仍给出继续执行的建议。现在[事务保护](../../../../server/internal/bootstrap/mcp_guard.go)区分已确认失效与暂不可查。[执行](../../../../server/internal/modules/mcp/app/execute_operation.go)保留已提交的步骤和仍有效的待办，未知结果只引导 [get_operation](../../../../server/internal/modules/mcp/app/get_operation.go) 核实。查回执不认领步骤。恢复后核对用户意图、原审批及当前授权，才能继续。

[八组 HTTP 与数据库对照](../../../../server/internal/bootstrap/mcp_operation_guard_failure_test.go)保留原生问题更新、审批、租约和两步事务，分别在查询、批准复核、会话、浏览器、授权、权限重算和第二步注入短暂故障，另有真实拒绝语义的对照。故障时比对业务行、已提交回执和剩余计划。第二步中断只保留首步的一次变更与一条回执，恢复后两步总计两次，拒绝对照没有写入或继续入口。

## 4. 验收与集成

本轮候选从 `e6e0da2f6` 加入 P8 及复审修复。测试时 `modified=true`，单独记录程序摘要，提交时核对候选树。开发版 `0.1.0-dev`，普通构建与测试构建分别用于部署和隔离夹具。

| 验收项 | 本轮结果 |
|---|---|
| Go | `make -j3 test` 三路通过，bootstrap 共 1,182 个测试，分为 296、421、465 项。旧游标提示补入后，重跑该项、identity/app、mcp/app 和 mcp/domain 全包竞态检查及两模块 lint，均通过 |
| 前端与仓库 | `make test-web` 18/18，8 组共 981 个文件，13,672 项。静态检查 50/50、Knip、578 个工具自测、2,193 个翻译键通过。90 条关键词规则保留原 41 条例外，无命中 |
| 生成物 | 在独立目录重建 Go 接口、SQL 访问代码、权限样例、公开 API 与 TypeScript 类型，207 个文件逐字节相同，OpenAPI lint 通过。隔离目录使用已安装的生成器直接运行，避免让 pnpm 重建工作区依赖 |
| 目录 | 中英文完整目录均为 43 工具、136 分支、139 示例，分别为 147,447 和 145,341 字节。日常目录均为 12 工具、23 分支、23 示例，分别为 30,350 和 30,017 字节 |
| 字段撤权 | [逐项移除测试](../../../../server/internal/modules/mcp/app/catalog_budget_test.go)共 1,045 组，检查 44,761 张工具卡与 144,181 份示例，743 个不同 Schema，验证去重后示例 2,677 份 |
| 实际分支 | [临时 Go overlay](../../../../tools/mcp-branches.mjs)记录 136/136 分支存在正例，882 次正例、242 次其他结果，352 份带下一步，计数只来自成功渲染的响应 |
| [升级与恢复](../../../../e2e/drills/m9-upgrade-restore.spec.ts) | 从 `70221767f` 的基线升至 00081。10 步全过。遗漏撤销时能检出，按完整流程执行后旧授权码、令牌、批准与租约均不可用，未授权投递为 0 |
| F18 默认部署 | Chromium、Firefox、WebKit 分别跑页面与 API，6/6 通过。该主机使用用户目录 WebKit 运行库，跳过系统依赖预检，保留真实浏览器和业务断言 |
| 默认端到端 | `1798851003-9-1`，940/940，15.0 分钟。含 L1–L27 的 82 条受控记录、8,096 次断言。页面、API、工具分别命中共同业务断言 71、78、64 次。受控产物检查与逐故事覆盖检查通过 |
| 三浏览器专项 | `1798851908-9-1`，Chromium、Firefox、WebKit 各 54 项，162/162，19,535 次断言，27 个故事均通过逐浏览器检查。轮询次数会影响断言总数 |

**提交核对。** 实现提交 `61c515168` 的文件树与隔离检查时记录的 `5dfefd0ed0cec63877c17b31899a4f3224469557` 相同。普通构建 SHA-256 为 `da134a02f621efb842364297e35af26441f946e0dc16b0dd7b4a8e08e5900181`，受控构建为 `a2008fc4aca03bb6a48e7878bb0fa8c4f8020c873e4a5cf990a65b3e1a5c92e4`。两轮端到端及恢复演练均使用该批次。实现提交后在原工作区运行 `make gen-check`，生成物未变化。

**结论。** 本轮复现的问题均已修复并覆盖正反例。按 P8 自动化口径同意合入本地 main。版本部署仍需[迁移至 00081 并重放运行时授权](../../../../README.md#委托恢复步骤)。本轮没有发布、连接真实 Agent 或给小模型评分。正式宿主热更新和用户网络下的登录体验不在本次结论内。
