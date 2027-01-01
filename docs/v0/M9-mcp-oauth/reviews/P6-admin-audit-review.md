# M9 / P6 评审 · 管理、本人交接与审计

## 交付范围与验收方法

在 P5 的 35 项上增加 8 个管理工具。`tools/list` 的 43 是完整样本的工具名数量。一次建区与普通整区授权互斥，归档、加入和退出等分支也依赖目标当前状态。没有任何一个令牌天然拥有全部分支。测试使用独立 OAuth 客户端、隔离库、受控浏览器和本机假接收器，未注册外部 Agent。

[发布清单](../../../../server/internal/modules/mcp/domain/admin_catalog.go)定义分支与字段。[权限投影](../../../../server/internal/bootstrap/mcp_admin_scope.go)分别按工作区和项目生成可选能力。发现阶段只合并已完整满足依赖的分支。[调用绑定](../../../../server/internal/modules/mcp/app/bind.go)重新核对目标，组合写入逐步冻结同意上限、资格代次、批准会话和业务影响。[提交保护](../../../../server/internal/bootstrap/mcp_guard.go)在原业务锁内复查。原生 REST 继续走既有用例，运行时没有由 Agent 指定身份或借用站内令牌的通道。

## P6-A1 至 P6-A6

| 故事与断言 | 正向证据 | 拒绝与恢复 |
|---|---|---|
| L22 · `expectProjectSetup` | [项目复核](P6-project.md)检查创建、初始管理员、状态、时区、首单、订阅及创建活动。`start_project` 只从第一个已提交回执取项目 ID | 缺授管理员或目录权限、申请后降权时零创建。首步成功后按同一批准计划继续，过期只办余项。未获授权的项目不会永久加入目录 |
| L23 · `expectProjectLifecycle` | `manage_project` 和 `manage_workflow` 复用项目和词典命令。更改已有负责人保留其原角色，标签树删除联动解除挂接 | 归档后阻断词典写和重复归档。状态占用、整组最后一项、默认状态、授权缺项、项目改键和文件范围漂移都有拒绝路径 |
| L24 · `expectWorkspaceLifecycle` | [首次建区页面](../../../../e2e/stories/mcp/l24-workspace-lifecycle-page.spec.ts)从尚未引导的用户同意到本人核对成功。新建必须传名称、路径、规模，原 REST 仍可省略规模 | [实库反例](../../../../server/internal/bootstrap/mcp_admin_workspace_test.go)覆盖并发、回执失败回滚、退出约束、权限变化、含文件删除、不同连接及未来项目只读 |
| L25 · `expectMembershipAndInvites` | [成员与邀请复核](P6-members.md)覆盖 `manage_members`、`manage_invitations`。按用途区分账号、项目关系、工作区关系。只在本人交接时签发链接 | 同一成员移除再加仍检查锁内原角色。跨键、跨连接、换移除人均不能绕过。未领取、已拒绝、失效和邀请批次冲突分开验证 |
| L26 · `expectHookOwnership` | [订阅复核](P6-hooks.md)覆盖 `inspect_webhook` 与 `manage_webhook`。测试和无变化不接管，实际更新与轮换改变后续所有者 | 地址在本人页填写，工具只传受限引用。本人领取并发、过期、失联和回执失败均有反例。原密钥、投递体和完整目标地址不出现在工具结果 |
| L27 · `expectConnectionHistory` | [历史接口](../../../../server/internal/modules/audit/app/history.go)按本人、连接、请求和时间核对。[事务回执](../../../../server/internal/modules/mcp/adapter/postgres/operation_audit.go)与原业务同事务写入 | 撤销后原用户仍可查历史。Agent 仅查当前授权下本连接操作。统计丢失和响应丢失不能触发新写。无记录不得推断未执行 |

## 复审与修正

### 首次建区及退出

[同意目标](../../../../server/internal/bootstrap/oauth_targets.go)只在开启建区且明确请求委托时提供独立引导。使用与真实工作区 v7 ID 隔离的保留 v8 目标和 `CreationOnly` 标志，拒绝真实目标碰撞。只有 `A.create_workspace`、`C.receipt`、`C.key`、`C.resume`，不能混入项目、持久化或未来读取。本人需明确选择。通过预览调用原生路径检查。缺少字段只提示缺项和规模选项，其余输入仍经授权投影校验，不生成申请或占用请求键。

[原事务](../../../../server/internal/modules/workspace/app/lifecycle.go)把批准检查、[一次消费](../../../../server/migrations/sql/00079_identity_workspace_creation.sql)、建区、管理员资格和步骤回执放在一起。不同键、不同审批单并发也只成功一次。模拟写回执失败时创建与额度同时回滚。成功后原目录只余 `get_operation`。用原键核对结果，重新同意新区后才可进入。新区连接也不能继承旧操作引用。

设置复用名称、规模、时区和原头像绑定保护，不允许改路径或直接传资源标识。退出预检工作区与项目唯一管理员、本人未决邀请及项目成员级联。删除按当前项目、成员、邀请和文件影响复核。原命令同步使父级及资格失效并发布删除事件，后续清理由原作业执行。成功退出或删除后，旧令牌在出站复核即可能收到 401，由本人在历史核对。失败不提前撤权。

### 目录与回执

- 第一次创建项目会暂时失去完整工作区覆盖。原先空工作区在这个时刻连继续工具也会消失。现在只为原计划保留继续入口，只有同一份已提交建项回执能够解释新增的这一个项目。原项目的成员代次、行权、范围和上下文仍须成立，新增项目没有独立写权。
- 建项、改角色、退出等可能改变调用时的目录。按提交后的授权交集读取原回执，序列化后再次校验。用户降权、退出再加入、项目后续改键不能借旧回执获得新信息。
- 未来项目只读选项原先会被工作区同名读取项误去重。现在由项目字段独立生成读取上限。后续只读项目可以查，但不计入允许跨项目写的完整覆盖。`TestMCPAdminFutureProjectsAreReadOnly` 覆盖了新项目可读、不可写和跨项目级联被阻断。降权或范围变动后旧目录游标失效。
- 按批准时的同一浏览器领取邀请和密钥。服务端无法证明浏览器实际收到内容。提交确认后才允许一次性返回，失联后只能查询原回执。历史只保留[受控对账事实](../../../../server/migrations/sql/00080_audit_connection_history.sql)，不保留私密摘要和领取材料。
- 首轮 L22、L25 的三端断言分别漏计原生创建活动、使用了已移除的列。L26 的两个测试进程曾争用同一投递队列，随后为投递样本分离数据库并核对实际收件人。L27 最初在同一个浏览器绑定里切账号，被同意页拒绝。改为独立绑定后，实际验证了跨连接和跨用户读取失败。


### 删除范围的二次复核

实库反例在批准后由另一名成员新建没有附件的工作项。原提交只核对项目、成员、邀请和资产，仍能删除工作区，调用者在出站收到 401。单看协议拒绝会漏报这次删除。现在 [工作区](../../../../server/internal/bootstrap/mcp_admin_workspace.go)和[项目](../../../../server/internal/bootstrap/mcp_admin_project.go)都使用 [工作项范围](../../../../server/internal/modules/issue/adapter/postgres/queries/admin_scope.sql)的计数及内部版本摘要。覆盖关联、阻塞方向、订阅等，版本取行的实际写入事务，能区分相同时间戳的两次提交。复跑检查父项仍存在、未生成成功回执。新任务、成员、文件和订阅漂移分别有拒绝证据。内部版本不作为外部标识。

[订阅并发反例](../../../../server/internal/bootstrap/mcp_admin_project_subscription_test.go)用两个真实事务验证另一个窗口。订阅只锁工作项，删除即使持有项目锁仍会漏掉未提交的订阅变更。修复前，项目、工作区两种删除都能提前提交。现在先锁父级，再按 ID 锁工作项，以另一条语句获取新快照，核对受影响行后才锁资产。两种删除都会等待订阅提交并拒绝旧批准。项目与工作区删除定向 24 项和两个访客守卫通过。

## P6-A7 · 目录与隔离

| 组 | 数量 | 本阶段复核的完整工具名 |
| --- | ---: | --- |
| A | 6 | `get_context`、`find_people`、`get_project`、`get_brief`、`get_operation`、`continue_operation` |
| B | 11 | `find_issues`、`get_issue`、`create_issue`、`update_issue`、`batch_update_issues`、`split_issue`、`relate_issues`、`archive_or_delete_issue`、`discuss_issue`、`watch_or_react`、`manage_web_links` |
| C | 9 | `list_intake`、`submit_intake`、`edit_intake`、`triage_intake`、`manage_drafts`、`plan_overview`、`manage_cycle`、`manage_module`、`transfer_cycle` |
| D | 9 | `get_notifications`、`update_notifications`、`use_view`、`save_view`、`organize_shortcuts`、`display_preferences`、`get_files`、`attach_file`、`manage_file` |
| E · 新增 | 8 | `start_project`、`manage_project`、`manage_workflow`、`manage_workspace`、`manage_members`、`manage_invitations`、`inspect_webhook`、`manage_webhook` |

[角色实测](../../../../server/internal/bootstrap/mcp_admin_matrix_test.go)和[全量目录测试](../../../../server/internal/modules/mcp/domain/catalog_test.go)校验 43 项完整样本。项目初始化覆盖第 21 项、批准失效和重新授权。`TestMCPApprovalRollbackAndExpiry`、`TestMCPApprovalIntentAndExpiry` 重跑批准期限与回滚，成员和 Webhook 另测近期验证。角色裁剪覆盖描述、参数、下一步与旧缓存调用，不能把一个目标满足的条件借给另一个目标。对照 169 条原 REST、83 项动作、6 条授权及连接路由、7 条审批与历史路由，保留原权限来源。

在临时副本先撤掉 L27 的 API 文件，再还原文件并替换其具名断言。两次 `node tools/parity.mjs` 都报告 L27 缺口。原树有 137 对，其中 L1–L27 均已配对，带截止期理由为零。`node tools/keywords.mjs` 90 条规则、50 个例外、零命中。敏感产物自测 7 项通过，含 L25 和 L26 本人展示后故意失败、取消及相邻普通故事。复核隔离目录、日志、报告、嵌套附件与上传拒绝，未将原始浏览器产物附在评审中。

## 全仓检查暴露的问题

1. 并发订阅用例只声明子用例可并行。补充顶层 `t.Parallel()` 后，`TestBootstrapTestsSayHowTheyRun` 通过。
2. `RecordOperation`、`ScopeRevision` 对已经取消的调用先返回了输入或权限错误。改为先传播调用取消，实际访问仍需原校验。两个模块的 `TestAFailureOfTheStoreIsAnError` 均通过。
3. 历史保留截止字段按时间命名规则改为 `retention_starts_at`，同步原始契约、Go、页面和 TS 客户端。按迁移 SQL 将三个部分索引明确登记为含 WHERE 条件，保留其中一步的唯一性。建区消费表只需 SELECT、INSERT，继续限制实际数据库授权并在角色预期中逐项列出。`TestContractFollowsAuthoringRules`、`TestConstraintAndIndexNames`、`TestTheGrantsFileCoversEveryRelationAndFunction` 均通过。
4. 初轮 `prepareDestination` 的失败样本使用占位凭据，授权层提前 403，无法证明业务写入的锁等待。现在让浏览器在隔离工作区实际完成授权，取得本人连接详情，先运行正常的目的地准备，再对受阻写入核验 503。历史接口另测非法区间 422，两条路由均检查 403 问题码。按真实应答登记四个条目。`TestEveryDeclaredCodeIsAnsweredByTheApp` 和 `TestEveryWriteThatMayBeBusyRunsInARequestsTransaction` 通过。

## 出口记录

- 修复后在 `9dd72bbe2` 按顺序执行 `make gen-check`、`make build-mcp-fixture build-s3-fixture`、`make lint`、`make knip`。全部通过，前端静态检查 50/50。另在 `e2e` 运行 `pnpm exec tsc --noEmit` 通过。先前只有故障脚本使用的 Webhook 样本被依赖检查指出，补入常规 L26 用例验证本人批准后仍不可委托执行。
- `GOMAXPROCS=8 make -j3 test` 通过，bootstrap 的三个分片分别 290、402、444 项，合计 1,136 个顶层测试。`GOMAXPROCS=3 go -C server test -parallel=3 -race ./internal/bootstrap -run '^TestMCP' -count=2 -v -timeout=12m` 通过 344 项。
- `make test-web` 共 18/18 个任务。主应用 877 个文件、10,933 项，8 份摘要合计 979 个文件、13,651 项。
- 首轮独立浏览器回归在 L18 WebKit 出现一次失败，单独复测 4/4，未确定最初原因。最终在同一构建执行 `pnpm exec playwright test --config=playwright.browsers.config.ts --project=mcp-chromium --project=mcp-firefox --project=mcp-webkit --workers=2 stories/mcp`，162/162，每条均有断言。`node ../tools/mcp-artifacts.mjs .` 返回 0。WebKit 在本机用户态依赖和隔离回环 TLS 下运行。
- `make e2e` 四个 worker，940/940，全程 14.2 分钟。实际报告含 82 项隔离用例，失败和空断言均为零。L22–L25 及 L27 各 3 项，L26 共 5 项。全仓产物检查退出 0。已更新 [使用说明](../../../../README.md)、[页面](../../web-pages.md)、[前端差异](../../frontend-changes.md)和[业务差异](../../plane-diff.md)。

## 结论

P6-A1 至 P6-A7 通过。已接收 P1 权限与管理差异、P3 人员用途与出站、P4 锁序与回执、P5 受控文件交接。43 项目录、L1–L27、故障复现和部署演练交 [P7](../handoffs/P6-admin-audit-verification.md) 做综合验收。真实 Agent 未注册、未授权、未连接。
