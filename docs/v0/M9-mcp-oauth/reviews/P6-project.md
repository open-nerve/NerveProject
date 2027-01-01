# P6 项目创建、生命周期与工作流复核

对应 [计划 T1–T3、T8](../plans/P6-admin-audit.md)、[规格 P6-A1、A2、A7](../specs/P6-admin-audit.md) 的项目部分。对照 [P1 业务入口](P1-business.md)、[界面差异](P1-ui-rights.md)、[锁序](P1-locks.md) 与 [P4 存储和租约](P4-storage.md)。下面的授权均指本人已同意的上限与当前有效资格的交集。所有管理命令先由本人逐单批准。

## 分支及使用边界

| 工具和分支 | 界面与原用例 | 附加约束和实际影响 |
|---|---|---|
| `start_project` | [创建表单](../../../../web/apps/web/core/components/project/create/use-create-project.ts) 和 [CreateProject](../../../../server/internal/modules/project/app/create_project.go) | 整区覆盖、J.create 和检查项目键。空区也可用。默认建本人管理员关系、偏好和六个初始状态，Backlog 为默认，Triage 留给分诊。项目键查重不预留。 |
| 指定新项目负责人 | [负责人候选](../../../../web/apps/web/core/components/project/create/lead-candidates.ts) | 只接受同一工作区 `find_people(purpose=project_lead)` 所签引用。要求 J.directory 和 M.project_lead。指定他人须近期本人验证，确认页说明该人同时成为项目管理员。锁内重核对方工作区角色、资格代次及展示身份。 |
| 初始化 | [UpdateProject](../../../../server/internal/modules/project/app/update_project.go)、[原生词典命令](../../../../server/internal/modules/project/module_admin.go)、[原生建单](../../../../server/internal/modules/issue/app/create_issue.go) | 时区走 J.update。状态和标签走 J.create_workflow。首批工作项走 W.create 和 R.issue，各嵌套字段复用原授权。顺序为建项、时区、状态、标签、工作项，共至多 20 次业务写。 |
| `manage_project` 更新 | [项目设置](../../../../web/apps/web/core/components/project/use-update-project-details.ts) 和 UpdateProject | J.update。名称、键、可见性、说明、时区、功能开关、负责人及默认指派。人员只取本项目仍有效的非访客，引用来自 assign，支持 me 和 none。改负责人不改变角色。 |
| 加入和退出 | [加入](../../../../web/apps/web/core/components/project/join-project-modal.tsx)、[JoinProject](../../../../server/internal/modules/project/app/join_project.go)、[LeaveProject](../../../../server/internal/modules/project/app/leave_project.go) | J.join 限可见公开项目、可加入者和非成员，仅看项目元数据，按原规则恢复角色并提示重新授权。J.leave 只处理本人，近期验证，拒绝最后一名管理员退出。终止资格后旧引用不沿用。 |
| 归档、恢复、删除 | [恢复界面](../../../../web/apps/web/core/components/project/archive-restore-modal.tsx) 和 [DeleteProject](../../../../server/internal/modules/project/app/delete_project.go) | 分别为 J.archive、J.unarchive、J.delete。归档期间关闭常规设置、词典写和再次归档。删除须整区完整覆盖，各项目均有工作项读取范围且不限本人，另需 X.project 和近期验证。涉及文件时追加 F.delete 与 X.file。 |
| `manage_workflow` 状态 | [状态设置](../../../../web/apps/web/core/components/project-states/use-state-changes.ts) 和 [标默认](../../../../web/apps/web/core/components/project-states/options/mark-as-default.tsx) | J.create_workflow、J.update_workflow、J.default、J.delete_workflow。新增缺分组先列五种可选值，默认颜色随组，支持描述。修改和删除以 R.states 获取对象。原生删除检查归档占用、默认和组内最后一个状态。 |
| 标签 | [标签设置](../../../../web/apps/web/core/components/labels/use-label-changes.ts) 和 [DeleteLabel](../../../../server/internal/modules/project/app/delete_label.go) | 支持创建、修改与删除，父级引用取自 R.labels。标签拒绝状态分组、描述及设默认。未指定颜色时明确预览固定的 #60646C。删除预览列出父子标签总数和实际解除的挂接数。状态和标签删除均需 X.workflow、近期验证和完整项目工作项读取。 |

[投影](../../../../server/internal/modules/mcp/domain/admin_project.go) 随授权剪除无来源的引用和不可写的 kind。只有 parent 可写时仅显示 label，只有 group 或 description 时仅显示 state。失去 R.issue 后关闭涉及状态占用、标签挂接信息的删除。没有授予管理员的许可时仍可建本人项目，lead 及首批任务中指派 lead 的选项一起消失。

## 实施与故障边界

- [只读影响分析](../../../../server/internal/modules/project/app/admin_preview.go) 复用角色决策、字段校验、状态组及父子规范。项目、成员代次、有效词典与目标组成批准摘要。加入预览只看自己与项目元数据，不查词典或工作项。预览不执行原生写。
- [初始化计划](../../../../server/internal/modules/mcp/app/admin_project_setup.go) 把时间解释为目标时区的绝对日期。状态和标签只能引用本计划先前明确创建的名称，省略状态使用默认。新项目无预置周期和模块，不开放跨项目搬用。指派限 me 和本计划的 lead，均需 W.assign。描述按原生文本处理，不把内容推断为提及或上传。预检调用 [建单校验](../../../../server/internal/modules/issue/app/admin_setup.go)，实际建单遇到新出现的默认指派即停止。
- [命令桥接](../../../../server/internal/bootstrap/mcp_admin_project_execute.go) 保留原用例业务锁，在锁内前后各核对一次影响，中间由 P4 标准回调保护授权、本人交互、租约和步骤。增加管理员、本人加入退出或终止资格使用公共排他保护。项目设置仍先进入原写入门，再开启原事务。所有回执在对应业务事务内写入。原页面及 PAT 调用无委托回调。
- 初始化只认同一操作单第 0 步真实返回的新项目 ID 以及相同前缀中词典步骤返回的实际 ID。锁内核对项目键、时区、归档状态、管理员资格、成员和词典摘要。旧连接仅可继续预列步骤，不获得新项目的常规权限。恢复时跳过已提交步骤，期限失效后只提示已建、未完成序号及由本人核对、重新授权另办。提交情况不明时只查原回执。
- [回执投影](../../../../server/internal/bootstrap/mcp_admin_project_progress.go) 单独核对首步创建时的键与成员代次摘要。即使已完成的计划密文已清理，也不能在旧回执中追踪后续新键或重新加入后的项目。跨连接不能兑换旧操作引用。
- [标签解除范围](../../../../server/internal/modules/issue/adapter/postgres/queries/admin_labels.sql) 采用 DetachLabels 相同条件，按挂接 ID 冻结，含归档项上有效挂接。宿主删除使用 [ScopeEffects](../../../../server/internal/modules/asset/app/scope_effects.go) 按原清理选择器每批 256 行扫描。锁内按资产 ID 递增锁定并重读放置、修订、上传和绑定状态，含准备中、尚未绑定的资产。无文件时不要求额外文件许可。成功回执区分项目删除已提交和异步清理尚待核对。

## 反例和验收

| 范围 | 复现与修订 | 证据 |
|---|---|---|
| P6-A1、R05、R07 | 先证不应接受未授权 lead、时区写入回执失败不可越过任务、改键后旧批准不可执行。修复了建项后的完整覆盖判断误伤同一计划，以及空区建项后原回执无法重放。修订只认可该操作单唯一新增项目，旧项目资格仍复核。 | [创建和恢复测试](../../../../server/internal/bootstrap/mcp_admin_project_test.go) 注入第 2 步回执失败。第一次仅建项目，重试两次只有一个项目、一个新增状态、一个标签、一条指派且带目标日期的首单。另验时区漂移、中断后高风险审批恰到 5 分钟、撤销旧凭据和换连接，均无补写。 |
| P6-A2、R02、R07、R08 | 新建时指定他人成为管理员，已有项目改负责人仍为成员。批准后退出重入、项目改键、占用状态、默认状态、组内唯一状态、归档后写均拒绝。父子标签批准后增加挂接，整次停止。批准后新增待上传文件，原批准和缺少任一文件授权的请求都不能删除。 | [生命周期测试](../../../../server/internal/bootstrap/mcp_admin_project_lifecycle_test.go) 断言授权重入、角色、归档时间、挂接、文件及实际清理作业。无文件可在缺文件删除授权时删除。 |
| P6-A7、R12 | 同名或重复键不产生操作单，建项加 20 条任务在入参层整体拒绝。自审红例发现旧回执跟随后续改键及资格重入、仅部分字段可写时列出无效 kind、删除缺工作项读取时仍可推断关联。均修复并补反例。 | [目录单测](../../../../server/internal/modules/mcp/domain/admin_project_test.go)、[审批与范围单测](../../../../server/internal/modules/mcp/app/admin_project_test.go)、[项目实库测试](../../../../server/internal/bootstrap/mcp_admin_project_test.go)。 |
| L22 | [页面](../../../../e2e/stories/mcp/l22-project-setup-page.spec.ts)、[PAT 和独立 OAuth 客户端](../../../../e2e/stories/mcp/l22-project-setup-api.spec.ts) 分别在独立副本建项、改时区、建单。 | 共用 [expectProjectSetup](../../../../e2e/fixtures/assert/mcp-admin-project.ts) 核对项目、初始成员、偏好、默认状态、任务编号、订阅及活动。首轮三端同时发现活动数期望有误。按 [CreationActivity](../../../../server/internal/modules/issue/domain/activity.go) 改为活动总数 1 且本人 created 记录 1。 |
| L23 | [页面](../../../../e2e/stories/mcp/l23-project-lifecycle-page.spec.ts)、[PAT 和独立 OAuth 客户端](../../../../e2e/stories/mcp/l23-project-lifecycle-api.spec.ts) 分别改负责人、删父标签。 | 共用 [expectProjectLifecycle](../../../../e2e/fixtures/assert/mcp-admin-project.ts) 核对批准前后角色、状态组完整、两级标签和两条挂接同刻删除。L22、L23 六条故事在统一 L22–L26 复测中通过。 |

## 专项复跑记录

- `go -C server test ./internal/modules/project/... ./internal/modules/mcp/... -count=1` 通过。资产影响范围、项目应用层和领域单测、Go 架构中的访客读守卫及端口检查通过。L22、L23 的五个故事及断言文件通过格式和静态检查，E2E 工程类型检查通过。
- 合并跑 `TestMCPAdminProject` 和 `TestPermissionMatrix` 时，权限矩阵、搜索和草稿矩阵均通过。新增降权用例发现一处错误分类。原生建项在用户确认后因负责人已降为访客而拒绝，未写入业务，但普通字段错误让操作单仍建议继续。现将已通过预检的管理计划在写阶段遇到的原生参数失效判为计划失效，禁止继续沿用旧批准。可恢复的短暂回执故障仍可续办。
- 修复后 `go -C server test ./internal/bootstrap -run '^TestMCPAdminProject' -count=1` 的 19 项实库用例全部通过。另验无工作项读取时隐藏级联、拒绝宿主删除时清理作业数为零、归档后原批准的状态和标签命令均无写入。精确的审批过期边界与换连接拒绝在同一真实 OAuth 用例中串行验证。

## 删除级联专项复查

[真实项目删除反例](../../../../server/internal/bootstrap/mcp_admin_project_cascade_test.go) 复现了在批准后由其他成员新增无附件工作项，原项目时间戳和文件清单均未反映变化，旧批准仍成功删除。修订后，新增、修改、外部项目指向该项目的工作项关联变化均使旧批准失效。单独在其他项目建无关任务不影响原决定。

- [工作项级联摘要](../../../../server/internal/modules/issue/adapter/postgres/queries/admin_scope.sql) 按原生 ProjectDeletion 及 WorkspaceDraftDeletion 的 16 类记录取有效行。关联查两端，排除已归先前删除项目处理的边。项目删除含项目草稿，工作区删除另含未分配项目的草稿。
- 仅在受限主体和完整存活项目目录中查询。拒绝任一项目仅可看本人行的请求。审批界面只显示含归档的工作项数。其他依赖和私有草稿只参加摘要，不返回内容、计数或 ID 列表。按表和 ID 排序，每 512 行计算一段摘要，合并后只向调用层返回摘要及工作项总数。
- 第二个红例证实，同一业务时刻两次写入仅查 updated_at 会漏掉后一次。改用数据库行版本 xmin，覆盖同时间修改、未分配项目的草稿归属、外部发起的关联以及受限请求。摘要只用于审批期内复核。
- 把工作项摘要、[其余业务级联摘要](../../../../server/internal/bootstrap/mcp_admin_cascade.go) 和文件清单纳入同一预览及宿主锁内复核。增补后 `^TestMCPAdminProject` 共 21 项实库用例通过，`TestEveryReaderOfWorkItemsAsksTheGuestRule` 和 `TestEveryReadOfWorkItemsAsksTheGuestRule` 均通过。

### 删除与订阅并发

[原生订阅锁](../../../../server/internal/modules/issue/app/lock_share.go) 只对工作项取 FOR SHARE，不等待项目锁。[双事务测试](../../../../server/internal/bootstrap/mcp_admin_project_subscription_test.go) 在一个事务里按原规则锁住工作项并取消订阅，先不提交。另一事务继续真实授权批准的项目或工作区删除。修复前，两种删除都越过未提交的订阅并返回成功。

修复后，仅写阶段在持有宿主锁、取得资产与授权保护锁之前，按工作项 ID 递增取 FOR NO KEY UPDATE。[取锁及重读](../../../../server/internal/modules/issue/adapter/postgres/admin_scope.go) 分为两条 SQL，第二条使用等待结束后的快照，复核行数和级联摘要。预览保持只读。测试通过 PostgreSQL 的阻塞方 PID 确认删除已等待，提交取消订阅之后两次删除均返回失败，项目及工作区仍在。原访客 SQL 与调用方两项守卫均通过。

并发修复后的定向复跑使用 `go -C server test ./internal/bootstrap -run '^TestMCPAdminProject|^TestMCPAdminWorkspace(Delete|CascadeDrift)' -count=1`，24 个顶层用例全部通过。issue 根模块、PostgreSQL 适配及 bootstrap 的定向静态检查为零项问题。
