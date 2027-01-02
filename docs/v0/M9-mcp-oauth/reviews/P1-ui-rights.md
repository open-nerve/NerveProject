# M9 P1 前端未逐项比对的 11 个权限动作

[P1 T4](../plans/P1-contracts-ports.md#t4-固定目标上限与读取投影--p1-a3) · [权限上限](../protocol-and-access.md#34-按界面可达性收窄) · [R08](../acceptance.md#实施前审查的验收证据)

2027-01-01。按 [NOT_COMPARED](../../../../web/apps/web/core/store/user/access-rules.test.ts#L396) 顺序核对 `70221767f` 的页面、控件、原生用例和现有回归用例，并与 [P1 工具分支登记](../../../../server/internal/modules/mcp/domain/inventory.go) 对照。该数组列出的是前端权限表没有逐条断言的动作。11 项都找到了页面入口，但页面展示、原生允许和委托可执行的范围有差异。

以下是源码核对与待验证样本。P1 未开放这些工具，也未以页面或真实 Agent 执行这些操作。P5、P6 按所列分支分别用隔离数据跑页面、REST 和独立 MCP 客户端。P7 按 R08 复核。原生拒绝时保持既有错误次序，委托额外拒绝必须在业务提交前完成。失权、版本或影响范围变化后不得继续用旧批准，且不得新增业务行、事件或外发。

## 共同前提

- 项目设置页基址为 `/{workspaceSlug}/settings/projects/{projectId}`，下文写作“项目设置”。[路由表](../../../../web/apps/web/app/routes/core.ts#L236) 的详情页用 [ProjectAuthWrapper](../../../../web/apps/web/core/layouts/auth-layout/project-wrapper.tsx#L54) 包裹。[读取结果](../../../../web/apps/web/core/layouts/auth-layout/use-project-fetch.ts#L96) 对归档和未加入分别显示限制页。**第 1–7 项及第 8 项的项目页面都要求未归档且已加入**。仅知深链、能看到公开项目概览或能在归档列表恢复项目都不足以执行这些操作。若批准后项目被归档，必须在原锁内识别并终止。另行恢复项目要有独立授权和意图。
- **项目管理资格**指有效工作区成员已加入项目，且为项目管理员或工作区管理员。前端 [permissions.store.ts](../../../../web/apps/web/core/store/user/permissions.store.ts#L77) 仅在项目成员资格存在时提升有效角色。原生 [Decide](../../../../server/internal/modules/access/domain/decide.go#L77) 对工作区和项目角色分别校验，保留真实项目角色及 `OwnOnly`。第 1–7 项需要项目管理资格，第 8 项另有所有者路径。成员管理仍看真实项目角色。工作区管理员未加入项目时不能写，不能暗中先调用加入。
- 第 1–7 项复用 [项目写锁和二次定位](../../../../server/internal/modules/project/app/lock.go#L13)。工作区共享锁，涉及改角色时再锁目标的工作区成员行，之后项目行 `FOR NO KEY UPDATE`。按子资源 ID 执行时先反查归属，锁内重读并复核归属和动作。委托另按 [P1 的提交顺序](../specs/P1-contracts-ports.md#22-端口与职责) 在原事务复核当前资格、目标上限、授权与批准。下列“需”指相应分支额外要有的显式委托，均不能替代原始 action。

## 逐项核对

### 1. `label.delete` · P6 T3 / L23

**页面和角色。** 项目设置 `/labels`，[成员可读](../../../../web/packages/constants/src/settings/project.ts#L76)，[列表](../../../../web/apps/web/core/components/labels/project-setting-label-list.tsx#L52) 按 `label.update` 控制编辑。项目管理者在标签或标签组菜单点删除，再经[含子标签数的确认框](../../../../web/apps/web/core/components/labels/delete-label-modal.tsx#L50) 提交标签 ID。

**执行和负例。** `manage_workflow(kind=label, action=delete)` 需 `J.delete_workflow` 和 `X.workflow`。原 `deleteLabel` 调 [DeleteLabel.Execute](../../../../server/internal/modules/project/app/delete_label.go#L31)，按 `label.delete` 判，删除标签与下级，再以实际删除 ID 集合同事务解绑工作项。原用例允许归档项目，委托按页面收窄。验证删除父标签同步清除子标签与关联，只有列表权的成员、无法覆盖关联影响的授权、批准后子标签变化均不得部分解绑。[旧页面故事](../../../../e2e/stories/project/p7-labels-page.spec.ts#L69)

### 2. `project.archive` · P6 T3 / L23

**页面和角色。** 项目设置根页按 `project.update` 显示项目管理者的[归档按钮](../../../../web/apps/web/core/components/project/settings/control-section.tsx#L45)。[归档确认框](../../../../web/apps/web/core/components/project/archive-restore-modal.tsx#L47) 按项目 ID 调归档，恢复是另一分支。

**执行和负例。** `manage_project(action=archive)` 需 `J.archive`。原 `archiveProject` 调 [ArchiveProject.Execute](../../../../server/internal/modules/project/app/archive_project.go#L40)，先锁调用人凭证，锁内按 `project.archive` 判，再写归档时间并发事件。**REST 重复归档会更新时间并再次发事件**。委托预览后若他人已归档，旧批准失效，不能再发。原键重放只读回执。普通项目成员和未加入的工作区管理员均不能归档。[旧页面故事](../../../../e2e/stories/project/p4-archive.spec.ts#L219)

### 3. `project_member.remove` · P6 T5 / L25

**页面和角色。** 项目设置 `/members`，项目管理者从成员行菜单移除。[成员列](../../../../web/apps/web/core/components/project/settings/useProjectColumns.tsx#L43) 传入调用者真实 `member_role`、目标角色和是否本人，[canRemove](../../../../web/apps/web/core/components/project/project-roles.ts#L70) 排除本人和高于自己真实项目角色的目标。允许移除同级。第 3、4 项都由[项目成员 store](../../../../web/apps/web/core/store/member/project/project-member.store.ts#L168) 用项目 ID 和用户 ID 解析到该项目的成员关系 ID，再发起原生操作。

**执行和负例。** `manage_members(target=项目, action=remove)` 需 `M.remove`。原 `removeProjectMember` 按成员关系 ID 调 [RemoveProjectMember.Execute](../../../../server/internal/modules/project/app/remove_member.go#L37)，复核关系仍活跃及 [CheckRemoval](../../../../server/internal/modules/project/domain/membership.go#L76)，[结束关系，保留角色](../../../../server/internal/modules/project/adapter/postgres/queries/members.sql#L53)。本人退出须另走 leave。工作区管理员的真实项目角色若为成员，不能移除项目管理员。已结束的关系不能再次移除。核对账号 ID 与成员关系 ID 混用不误删。[旧页面故事](../../../../e2e/stories/project/p5-project-members-page.spec.ts#L35)

### 4. `project_member.update` · P6 T5 / L25

**页面和角色。** 项目设置 `/members` 的[成员角色下拉框](../../../../web/apps/web/core/components/project/settings/useProjectColumns.tsx#L115) 用 [roleChoices](../../../../web/apps/web/core/components/project/project-roles.ts#L57)。项目管理员若非工作区管理员，不能改本人、同级或把别人提升至同级。已加入项目的工作区管理员可改自己及同级。任何人给工作区访客的项目角色只能是访客。

**执行和负例。** `manage_members(target=项目, action=set_role)` 需 `M.set_role`。原 `updateProjectMember` 用关系 ID 和 `role` 调 [UpdateProjectMember.Execute](../../../../server/internal/modules/project/app/update_member.go#L26)。校验角色 5、15、20，锁内核对活跃关系、原角色、目标工作区角色和新值，复用 [CheckRoleChange](../../../../server/internal/modules/project/domain/membership.go#L53)。原 [addProjectMembers](../../../../server/internal/modules/project/app/add_members.go#L60) 可恢复结束关系。按审查 05，委托恢复且换角色时需同时有 `M.add`、`M.set_role`，过 CheckTargets 和上述改角色检查。复现项目管理员先移除普通成员、换连接再按管理员角色恢复，必须拒绝。单独验证初次添加与同角色恢复不误加改角色授权。[旧页面故事](../../../../e2e/stories/project/p5-project-members-page.spec.ts#L35)

### 5. `state.create` · P6 T3 / L23

**页面和角色。** 项目设置 `/states`，[项目成员可读](../../../../web/packages/constants/src/settings/project.ts#L70)。第 5–7 项均按 [state.update](../../../../web/apps/web/core/components/project-states/root.tsx#L31) 控制项目管理者的编辑能力。[组标题的新增按钮](../../../../web/apps/web/core/components/project-states/group-item.tsx#L70) 打开[表单](../../../../web/apps/web/core/components/project-states/create-update/create.tsx#L23)，组由所在行决定，预填组色，可写名称、颜色、描述。

**执行和负例。** `manage_workflow(kind=state, action=create)` 需 `J.create_workflow`。原 `createState` 调 [CreateState.Execute](../../../../server/internal/modules/project/app/create_state.go#L39)。[领域校验](../../../../server/internal/modules/project/domain/state.go#L111) 要求非空名称和颜色各 1–255 字符，只接受 backlog、unstarted、started、completed、cancelled 五组，禁止 triage。项目锁内取末序号再插入。工具端缺组先澄清，不能臆测组或默认状态。颜色缺省只能复用该组的界面默认值或补问。[P1 分支校验](../../../../server/internal/modules/mcp/domain/validation.go#L40) 要求创建状态给组，标签不接受该组和描述字段。P6 要对状态的可选描述核对表单、登记与落库值。验证非法组、空名、重名和只读成员不新增状态。[旧页面故事](../../../../e2e/stories/project/p6-states-page.spec.ts#L58)

### 6. `state.delete` · P6 T3 / L23

**页面和角色。** 项目设置 `/states`，项目管理者经[状态行](../../../../web/apps/web/core/components/project-states/state-item-title.tsx#L56) 删除并确认。[删除控件](../../../../web/apps/web/core/components/project-states/options/delete.tsx#L38) 拦默认状态和组内唯一状态。

**执行和负例。** `manage_workflow(kind=state, action=delete)` 需 `J.delete_workflow` 和 `X.workflow`。原 `deleteState` 按状态 ID 调 [DeleteState.Execute](../../../../server/internal/modules/project/app/delete_state.go#L35)。先判工作项占用，含归档项，再删除非默认状态并查组内剩余数，删空组则整笔回滚。验证有同组替代、未占用且非默认时可删。占用、默认、组内唯一、批准后新增占用均不得删，不能代用户迁移工作项或改变默认状态。[旧页面故事](../../../../e2e/stories/project/p6-states-page.spec.ts#L58)

### 7. `state.mark_default` · P6 T3 / L23

**页面和角色。** 项目设置 `/states`，项目管理者点状态行的[设为默认](../../../../web/apps/web/core/components/project-states/options/mark-as-default.tsx#L32)，原默认行禁用。

**执行和负例。** `manage_workflow(kind=state, action=set_default)` 需 `J.default`。原 `markDefaultState` 传状态 ID 给 [MarkDefaultState.Execute](../../../../server/internal/modules/project/app/mark_default_state.go#L22)，同一事务先撤旧默认再设新默认，第二步未命中即回滚。工具遇原默认不得重复写，标签不提供此分支。审批后目标变更、被删或移至不可达范围，不能留下零个默认状态。[旧页面故事](../../../../e2e/stories/project/p6-states-page.spec.ts#L58)

### 8. `view.delete` · P5 T7 / L20

**页面和角色。** [项目视图列表](../../../../web/apps/web/app/routes/core.ts#L146) `/{workspaceSlug}/projects/{projectId}/views`，开启 `issue_views_view`。[快捷菜单](../../../../web/apps/web/core/components/views/quick-actions.tsx#L61) 对 [有写资格的所有者或项目管理者](../../../../web/apps/web/core/components/views/use-view-rights.ts#L35) 显示删除。此处是项目视图，工作区视图另判 `workspace_view.delete`。

**执行和负例。** `save_view(action=delete)` 需 `N.view_delete` 和 `X.view`。原 `deleteView` 用视图 ID 调 [DeleteView.Execute](../../../../server/internal/modules/navigation/app/delete_view.go#L17)。[写锁](../../../../server/internal/modules/navigation/app/view_locks.go#L55) 前后都判容器与角色，锁内复查功能开关。[视图可见性先于拒绝原因](../../../../server/internal/modules/navigation/app/view_sight.go#L137)，再依 [HiddenFrom 与 DeletableBy](../../../../server/internal/modules/navigation/domain/view.go#L47) 判所有者或管理者。同事务软删视图及关联收藏。普通成员可删自己的视图，不能删他人的。工作区管理员兼项目受限访客即使有项目管理资格，也不能借删除发现他人的视图。功能关闭后旧引用不可执行。[旧页面故事](../../../../e2e/stories/collaboration/h12-project-views-list-page.spec.ts#L339)

### 9. `webhook.write` · P6 T6 / L26

**页面和角色。** [列表和详情路由](../../../../web/apps/web/app/routes/core.ts#L216) `/{workspaceSlug}/settings/webhooks` 和其下 `/{webhookId}`。工作区设置按 [webhooks 的页面权限](../../../../web/packages/constants/src/settings/workspace.ts#L40) 仅允许工作区管理员，项目管理员身份单独无效。读取按 `webhook.read`，写入在 [Deps.run](../../../../server/internal/modules/webhook/app/locks.go#L71) 预检及事务内两次判 `webhook.write`。创建锁工作区并复核上限，其余动作锁工作区与订阅行。任何管理员都受工作区边界约束。投递日志按所有者另判。

**执行和负例。** `manage_webhook` 按整区授权和动作分别裁剪。列表的[创建表单](../../../../web/apps/web/core/components/web-hooks/create-webhook-modal.tsx#L114) 与[详情页控件](../../../../web/apps/web/core/components/web-hooks/detail/webhook-detail.tsx#L82) 可操作 URL、激活状态和项目、工作项、迭代、模块、评论五个事件开关。委托用 `destination_ref` 绑定本人确认的目的地。各分支都要有独立的预览和批准证据。

| 控件和动作 | 原生用例、附带效果 | 应拒绝或保留的边界 |
|---|---|---|
| 添加 `H.create` | [createWebhook](../../../../server/internal/modules/webhook/app/create_webhook.go#L25) 创建并密封新密钥，创建者为所有者 | URL 准入失败或超限不写。一次性密钥仅本人交接 |
| 编辑、启停 `H.update` | [updateWebhook](../../../../server/internal/modules/webhook/app/update_webhook.go#L30) 仅实际变更时接管 | 空改不接管。批准后所有者、目标或事件变化不得沿用旧批准 |
| 发送测试 `H.test` | [pingWebhook](../../../../server/internal/modules/webhook/app/ping.go#L27) 原订阅开或关都可排队，已有待测投递时合并，不接管 | 服务关闭投递时拒绝。仅有管理权不能代替测试授权。成功只承诺受理 |
| 重生成密钥 `H.rotate` | [regenerateWebhookSecret](../../../../server/internal/modules/webhook/app/regenerate_secret.go#L25) 接管订阅，[因密钥不可用而停用的订阅恢复](../../../../server/internal/modules/webhook/domain/webhook.go#L92) | 本人页面一次展示。提交后断线不得重轮换。其他停用原因不可被清除 |
| 删除 `H.delete` + `X.webhook` | [deleteWebhook](../../../../server/internal/modules/webhook/app/delete_webhook.go#L15) 软删，不转移所有者 | 缺删除授权、仅项目授权或目标被换均不得执行 |

旧页面故事覆盖[创建及接管](../../../../e2e/stories/webhook/k12-webhook-pages.spec.ts#L100)和[测试投递](../../../../e2e/stories/webhook/k12-webhook-detail-pages.spec.ts#L58)。MCP 负例还需验证未经批准不外发，任何失败、回执和模型结果均不带密钥、原始载荷或可用目的地凭据。

### 10. `workspace_invitation.delete` · P6 T5 / L25

**页面和角色。** [工作区成员页](../../../../web/apps/web/app/routes/core.ts#L212) `/{workspaceSlug}/settings/members`。成员可以进入该页，邀请区以 `workspace_invitation.create` 得到的 [isAdmin](../../../../web/apps/web/core/components/workspace/settings/members-list.tsx#L74) 单独控制。工作区管理员从[邀请行菜单](../../../../web/apps/web/core/components/workspace/settings/invitations-list-item.tsx#L110) 移除并确认。待处理与已拒绝邀请都可移除。

**执行和负例。** 整区 `manage_invitations(action=revoke)` 需 `M.revoke_invite` 和 `X.invite`。原 `deleteWorkspaceInvitation` 用邀请 ID 调 [DeleteWorkspaceInvitation.Execute](../../../../server/internal/modules/workspace/app/delete_invitation.go#L31)，[工作区共享锁、邀请行锁和重读](../../../../server/internal/modules/workspace/app/invitation_lock.go#L35) 后判删除权。测试已拒绝仍可移除，普通成员不可删、跨区引用不可用，不能用收到的邀请链接充当管理凭证。移除邀请也不得解释成移除已接受的成员。[旧页面故事](../../../../e2e/stories/workspace/w4-invite-members.spec.ts#L197)

### 11. `workspace_invitation.update` · P6 T5 / L25

**页面和角色。** 同一成员页，工作区管理员在[待处理邀请的角色下拉框](../../../../web/apps/web/core/components/workspace/settings/invitations-list-item.tsx#L80) 选角色。已拒绝的邀请只显示角色文字，没有角色编辑和复制链接入口。

**执行和负例。** 整区 `manage_invitations(action=set_role)` 需 `M.invite_role`。原 `updateWorkspaceInvitation` 调 [UpdateWorkspaceInvitation.Execute](../../../../server/internal/modules/workspace/app/update_invitation.go#L32)，只传邀请 ID 与[合法角色](../../../../server/internal/modules/workspace/domain/member.go#L45) 5、15 或 20。同上锁内判更新权，再拒绝已答复邀请。原成功结果附带令牌，MCP 只回脱敏变更事实，领取邀请链接走本人会话。测试改未答复邀请成功，批准后收件人拒绝则不得改、不得发新邀请或交付旧令牌。仅项目管理员不具备此权限。[旧页面故事](../../../../e2e/stories/workspace/w4-invite-members.spec.ts#L197)

## 验收交接

以上 11 项均以 C、R、角色和目标可见为前置。每项还需分支授权及本人批准，高风险操作按登记另验近期本人验证。管理动作、删除附加授权、可信页面交接都要分别核对，不能用一次工具级授权覆盖全部分支。

| 验收归属 | 需要把同一条件复现到三端的断言 |
|---|---|
| [P5 T7](../plans/P5-planning-personal.md#L75) | 第 8 项，以所有者、非所有者、管理员兼受限访客、视图关闭和项目归档为分支，核对视图和关联收藏 |
| [P6 T3](../plans/P6-admin-audit.md#L47) | 第 1、2、5、6、7 项，`expectProjectLifecycle` 核对子树关联、归档事件数、合法分组、占用、唯一默认、归档后拒绝 |
| [P6 T5](../plans/P6-admin-audit.md#L66) | 第 3、4、10、11 项，`expectMembershipAndInvites` 核对真实角色、活跃关系、恢复提级、已拒绝邀请的两种操作以及令牌隔离 |
| [P6 T6](../plans/P6-admin-audit.md#L77) | 第 9 项，`expectHookOwnership` 分开核对五个原生写用例的授权、接管、交接和队列。仅使用隔离假接收器 |

页面故事的既有代码可复用作种子和断言来源。若新增可达入口、前后端角色或字段变化，须更新证据并重新核对受限分支，通过前保持关闭。

## P1 自审记录

逐条比对 `NOT_COMPARED` 的顺序和本页编号，11/11 一致。每项均查到 [rules.go](../../../../server/internal/modules/access/domain/rules.go#L52) 与 P1 分支登记中的同名动作。下列定向回归在本机执行，3 个测试文件共 127 项通过。结果覆盖原权限表、项目角色辅助函数与标签及状态页已有单测，三端验收仍按上表进行。

```bash
export PATH="$PWD/bin/local/node24/bin:$PATH"
pnpm --filter web exec vitest run --maxWorkers=1 \
  core/store/user/access-rules.test.ts core/components/project/project-roles.test.ts states-labels.test.tsx
```
