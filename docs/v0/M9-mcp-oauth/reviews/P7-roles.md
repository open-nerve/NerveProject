# P7 角色、影响与恢复反例

## 运行时核对

同一授权对每个目标单独判定。整区管理员身份只使当前有资格的分支可发现，访客仅本人、归档、项目身份、共享或个人归属、凭证上限及本人确认继续约束实际写入。先用两个独立临时 Go 覆盖层制造错误。移除 `issue/app/lock_either.go` 的第二端资格存在性检查使 `TestDeleteRelationChecksBothLockedProjects` 失败，取消 `mcp/domain/authority.go` 的授权和最新动作交集使 `TestDelegationByTarget` 失败。清除覆盖层后全部重跑。

`go -C server test ./internal/bootstrap -run 'TestPermissionMatrix|TestThePermissionMatrixCoversEveryOperation|Test.*MCP' -count=1 -parallel=4 -v -timeout=15m` 共 195 项顶层命中，包括新分支和原权限矩阵。按 `TestMCP` 加表中后缀定位各组。含本人交接或组合写时，批准、调度、业务变更、异步完成依次独立取证。

| 验收项 | 复核路径与观察 |
| --- | --- |
| R01 | `CalledIssueWrites`、`TransferWholeRound`、`TransferEmpty`、`TransferRollbackAndObsoleteApproval`。单改、两项排期与原生整轮迁移分别定界。空迭代首次结转仍会改变冻结状态。L9、L18 预览不能直接续办 |
| R02 | `VisibilityTwinIdentifiers`、`DetailProtocolTwinIdentifiers`、`IssueExactKeyIsIndependentOfHiddenProjects`、`FindAuthorizedSearchTwins`、`VisibilityReferenceSurvivesRenameWithoutRetargeting`。在有无隐藏项目两份副本分别查编号、引用、链接与写，原生折叠后再核规范键，搜索只列可见项 |
| R03 | `IssueDetailNewestComments`、`IssueDetailCommentQueryWindow`、`IssueDetailRestrictedHistory`、`FindWorkspaceGuestAndProfile`。同刻末两条、多页顺序、隐藏关联、归档、按本人筛选及受限历史。读取不记访问 |
| R04 | `FindArchiveAndInvalidFilters`、`ViewsNoWideningOrQuasiOwnership`、`PlanningProjectBoundary`、`BriefBoundaries`。无效日期、筛选组合与失效视图不扩大集合，收窄提示和续页与身份绑定 |
| R05 | `NativeDefaults`、`DraftMemberAndDefault`、`TriageDefaultDriftAndHiddenTarget`、`AdminProjectInitializationDrift`、L10–L11。省略和清空分开，核对默认负责人和授权漂移。不因幂等重放追加第二条评论。见 [P4](P4-issue-operations-review.md) 和 [P5](P5-planning-personal-review.md) |
| R06 | `VisibilityWorkspaceAdminStillProjectGuest`、`AdminMatrix`、`AdminMemberRestoration`、`AdminBlockedLeave`。覆盖整区与单项目、未加入、仅本人和不受限访客。资格终止再加入不复活原授权，原角色变化需独立许可。本人目录用途单独校验 |
| R07 | `DraftPublishConsentAndTransfer`、`AdminProjectLeadRequiresConsent`、`AdminProjectLeadCreationVersusUpdate`、`AdminProjectFileCascade`、`AdminWorkspaceCascadeDrift`。联查投稿、草稿、评论、项目和工作区文件授权，移动与删除分别判定，批准后新增文件阻断。见 [附件边界](P5-asset-boundaries.md)、[管理复审](P6-admin-audit-review.md) |
| R08 | `IntakeEffectiveStatusAndGuest`、`IntakeAcceptedInvalidatesDelete`、`PlanningOwnOnlyAndClosed`、`PersonalRoleCards`、`AdminCreationOnly` 与 L24。核对状态、直达路径、个人范围和未引导账号的必填规模及重新同意 |
| R09 | `NativeGraphProtection`、`GraphConnectionBoundary`、`GraphCardinality`、`CalledIssueWrites`、`RecoveryTriage`、`AdminProjectSetupExpiryAndNewGrant`。关联两端分开判定，目录外引用拒绝。已受理、已建项不重做 |
| R10 | [文件窗口](../../../../server/internal/bootstrap/mcp_file_copy_test.go)、[上传回执](../../../../server/internal/bootstrap/mcp_file_recovery_test.go)与[投递归属](P6-hooks.md)。复制前后、上传和绑定、换所有者、测试与轮换逐项区分。投递只按已证实状态报告 |
| R11 | `NotificationCommittedFacts`、`RecoveryNotificationBatches`、`Recovery`、`AdminHistoryWithoutStatistics`。双栏去重，跳锁、首批 1000、次批失权、恢复者互斥与业务回执按 [故障窗口](P7-recovery.md) 复核 |
| R12 | `Interop`、`ReleasedBranchCoverage`、`DirectoryByConnection`、L5、L11。只读和去掉 D 的授权都不能借缓存写。工具名、参数、动作、候选、错误、下一步及只读委托重新裁剪，未自动删掉原请求中的留言 |

## 11 个界面差异

[前端保留清单](../../../../web/apps/web/core/store/user/access-rules.test.ts)逐名与 [P1 页面、组件和角色证据](P1-ui-rights.md)对照。原生接口可能支持更多状态，MCP 仍取界面可达交集。

| 动作 | 复查结果 | 真实业务路径 |
| --- | --- | --- |
| `label.delete` | 删除词典项前展示子标签及实际解除挂接，审批时绑定层级 | L23、`AdminProjectLabelImpact` |
| `project.archive` | 仅可对活动项目归档，归档后关闭普通设置及词典写 | L23、`AdminProjectArchiveAndRestore` |
| `project_member.remove` | 操作者、目标角色、唯一管理员与项目归属复核 | L25、`AdminMemberCascade` |
| `project_member.update` | 恢复前一角色与更改原角色分判，重加不能偷换角色 | L25、`AdminMemberRestoration` |
| `state.create` | 必须明确分组，颜色与描述按原界面处理 | L22–L23、`AdminProjectWorkflowEditAndDefault` |
| `state.delete` | 默认、占用含已归档、组内最后一个均拒绝 | L23、`AdminProjectStateRefusals` |
| `state.mark_default` | 只对状态可见，检查已有默认和实际变更 | L23、`AdminProjectWorkflowEditAndDefault` |
| `view.delete` | 区分项目、工作区和本人，编辑权不推导删除权 | L20、`ViewsOwnerAndFilters`、`ViewsWorkspaceOwnership` |
| `webhook.write` | 测试和空改不接管，新增、实际更新和轮换单独授权。机密由本人交接 | L26、[分支对照](P6-hooks.md) |
| `workspace_invitation.delete` | 查看不含领取材料，撤销要复核当前状态和影响 | L25、[邀请列表和交接](P6-members.md) |
| `workspace_invitation.update` | 未决、已拒绝及失效分开处理。冲突不静默覆盖 | L25、`AdminMemberInvitationDrift` |


## 候选上的反例和修复

- **02**　[规范键](../../../../server/internal/bootstrap/mcp_visibility_test.go)和 [搜索](../../../../server/internal/bootstrap/mcp_find_test.go)都限定项目 `İ`。以不存在及实际存在隐藏 `I` 两种初态验证。`I-1` 直读、链接、写入时的父项都不能被重定向到 `İ-1`，隐藏项不作为建议，授权键精确命中。目标改名后对已有引用复核原身份。
- **05**　[项目管理员](../../../../server/internal/bootstrap/mcp_admin_member_test.go)移除普通成员后，保留第 2 代、已离开的事实。旧连接及另一连接各换两个键尝试以管理员重加均拒绝。对更高身份去掉 `M.set_role` 仍拒绝变更。按原角色恢复成功，旧委托不会复活。另验首次添加、管理者足权变更及自改、自移除。不能通过更换连接或先删后加绕过原生 `CheckRoleChange`。
- **06**　R07 的六类宿主逐项查文件。无附件不凭空要求文件删除授权，有实际级联则宿主、`F.delete` 和文件类高风险授权缺一不可。移动存量文件另查 `F.transfer`。批准后新增附件时旧计划不再对应真实影响。检查拒绝时的业务行、关联、事件及存储状态。
- **只读对照**　页面显式记录最近访问、主动标读或关注时会产生写入。工具查询保持只读。与页面比对的是可见集合、排序和访问限制，MCP 另验无隐式写入。对通知显式标读才核对本人批次回执。
- **消费问题**　仅接受数字回应时，模型照抄界面表情会失败。修订为[共用界面码表](../../../../server/internal/modules/issue/domain/picker_reaction_test.go)并走原生命令，3773 个完整表情可用，35 个单独分量拒绝。数字路径及原生 REST 保持原约束。[实际调用](../../../../server/internal/bootstrap/mcp_called_discussion_test.go)覆盖评论、回应、网址和同键重放。
- **目录差集**　旧 134 项样本未逐名登记 `get_project` 的 `R.cycle_names` 和 `R.module_names`。保留旧样本，另列两项增量。最终 [136 个分支](P7-schema.md)全部命中，裁剪目录中下一步、工具卡和原始参数通过独立验证。其他状态单独计数，等待回执不折算为成功。

统一候选 `3e362f2ee` 再次通过 195 项顶层测试，其中 `TestPermissionMatrix` 下记录 3845 次子测试启动。按名称计数，包含嵌套分组，不代表 3845 种不同角色。前端 `make test-web` 通过 979 个文件、13651 项测试。
