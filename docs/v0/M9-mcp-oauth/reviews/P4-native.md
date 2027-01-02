# P4 · 工作项原生写入复用与核对

覆盖 [P4 计划](../plans/P4-issue-operations.md) T4 的原生事务接入、T5–T8 及 L13/L14 的三端断言。审批、租约交错及三端实际浏览器结果由阶段总验收记录。以下 `BS` 指 `server/internal/bootstrap`，`I`、`A`、`M` 分别指 `server/internal/modules` 下的 `issue`、`asset`、`mcp`。

## 事务与信任边界

- `864fef204` 的 `M/app/native.go` 仅传递已解析的 ID、本地日期、用户文本和显式意图。模块根通过 `BS/mcp_native.go` 对接。原生业务对象、HTML、文件定位和原始凭证不会进入步骤回执。
- `c0347a99d` 的 `I/module.go` 将同一组用例实例交给原 HTTP 适配器和 `NativeCommands`。直接调用原命令，权限仍走 `access/app/authorizer.go` 当前成员事实、项目交集、创建者和 OwnOnly。委托专属入口另外要求真实授权身份和项目边界。普通 REST、PAT 没有委托上下文，继续直达原命令。
- 只读预览使用独立、可重复读的 `ReadTx`，经原生选择、校验、影响计算后生成摘要。摘要包括解析后的步骤、依赖项目与账号、修订、实际默认值、关联端点、父级、归档状态和文件版本。正文只在业务模块中参与核对。没有执行命令再回滚的预览路径。
- 执行先结束只读预检，再等待原业务入口。`BS/mcp_native.go` 拒绝外层已有事务。以下顺序在原生事务内衔接。业务写入与同步订阅者均成功后，才在同一事务回调写回执。回执失败、上下文失效或受保护事实变动都使整步回滚。

| 业务路径 | 到达委托核验前的顺序 |
| --- | --- |
| `I/app/lock.go` 普通命令 | 无连接等待项目写门 → 开事务 → 原项目锁与动作决策 → 检查归档限制 → 已解析工作项按 ID 升序加行锁 |
| `lock_share.go` 关注 | 按 issue.read 预检 → 开事务 → ShareIssue 共享锁 → 再判当前可读。无需项目排他锁，无额外工作项排他行锁 |
| `lock_across.go` 建关系 | 预读可见端点 → 项目集合排序去重 → 同一批写门 → 原 LockMany → 再判来源和各目标 → 两端工作项按 ID 加锁 |
| `lock_either.go` 删关系 | 检查关系引用确实连接指定来源、两端均可读、任一端可改 → 两端项目升序入门及 LockMany → 重新取两端判定 → 工作项升序加锁 |
| 删树与删评论 | 原项目及宿主写锁 → 子树工作项升序 → 删除涉及的关系行 → 匹配的资产行升序。评论只锁宿主及对应资产。描述追加保持已有绑定图片时按资产 ID 加锁 |

之后共用 `nativeLocked`。先重算锁内影响，确认等待期间没有增加漏锁对象，再调用 `Protect`。审批步骤先保护原会话，之后为工作区账号资格保护行、已绑定的浏览器代次、授权、租约和本步骤回执，顺序见 [P1 锁序](P1-locks.md) 及 `BS/mcp_guard.go`。新语句核对租约代次、未过期批准和当前角色上限。权限保护后再读原生选择与业务事实，两次核对都须匹配冻结摘要。业务模块只观察原同步发布成功的事件、实际受影响的订阅行、描述版本及最终修订，未额外发事件。审批失效或权限拒绝无法进入原业务写入。

## 分项复核

| 任务 | 调用与负例 | 已验证的业务结果 |
| --- | --- | --- |
| T5 建单和修改，`c0347a99d`、`4e07200c3` | `TestMCPNativeAtomic`、`TestMCPNativeDefaults`、`TestNativePatchPreservesStoredRichText` | 只读预览及注入回执失败后均零建单。正常创建只产生一个编号、一个事件、两个去重订阅和一个描述版本。默认负责人改变使旧摘要失效，明确无人被拒。创建人同时是默认负责人时仅一次订阅。同项加减冲突、覆盖缺修订、无效日期被拒。跨闰日移动按日历计算 |
| T5 已有图片，`TestMCPNativeContent` | 通过原生上传与 REST 正文写入绑定图片，再走 MCP 追加纯文本 | 首轮发现已有图片误列为待删除文件。已改为只冻结图片依赖，追加后旧图片仍在、版本增加一次、绑定数为零，不要求删除文件授权。P4 不接收未绑定图片，P5 方可开放 F.bind。原正文含图时拒绝整段纯文本覆盖 |
| T6 评论和个人行为，`7cbbab557` | `TestMCPNativeDiscussion`、`TestMCPNativeStableResources`、`TestMCPDiscussionOriginAndFiles` | 独立评论不依赖前一步预期改变的宿主修订。伪造宿主、跨连接引用、管理者编辑他人评论、重复回应、非法网址均被拒。评论修订、关系引用、链接引用有各自宿主。重复关注按实际行数区分无变化 |
| T6 资产 | `TestMCPNativeCommentFiles`、`TestMCPDiscussionOriginAndFiles` 分别去掉 F.delete 或 X.file，批准后修改 storage_revision，注入回执失败 | 缺任一授权不准删除，版本漂移停止后续执行，保留评论和文件。重新检查并授权后原生级联软删两者 |
| T7 集合与关系，`0feba9400` | `TestMCPGraphCardinality`、`TestMCPGraphConnectionBoundary`、`TestMCPGraphDowngradeAfterApproval`、`TestMCPNativeGraph`、`TestMCPNativeUnrelateEither` | 1、2、20 项可预览，批准后一次产生 20 条关系，21 项被协议拒绝。编号大小写重复、改序、成环、跨域目标、降权后继续均不能部分写入。已挂入项单列 unchanged。关系回执按另一端 ID 映射，单目标才有单资源引用。blocking 的物理方向为对端 blocked_by 来源。反向可改仍允许解绑 |
| T8 归档及递归删除，`d9fb172c7` | `TestMCPNativeLifecycle`、`TestMCPLifecycleCoverageAndDrift` | 非终态拒归档，终态归档、恢复和再次归档各一次事件。31 项树含归档后代，受限授权在增加外部关系及后代评论附件前后目录相同、同一删除请求均以参数错误拒绝。全覆盖批准后新子项或新附件使旧计划失败。原生回执失败保留整棵树。成功后原生 31 项样本产生 31 个删除事件，HTTP 扩增样本保留树外邻项、移除边与附件，重复继续无新增删除 |

文件筛选与 `A/adapter/postgres/queries/deletion.sql` 同口径。工作项覆盖所有对应 issue_id，包括后代评论文件。评论精确匹配 comment_id。两者均包括未发布准备行和晚于删除时刻的软删行。只向内部冻结宿主与文件 ID、版本、绑定状态，未向工具返回原文件定位。受限连接先由 `identity/app/coverage.go` 依据授权类别裁剪危险动作，再由业务端复核源和边的完整可见性。

## 实测与变异

1. 原生端口未实现时，建单、评论、图关系、归档和删除测试依次因缺少对应命令失败。第一版详情缺少稳定的评论修订及关系引用。补齐后定向通过。多目标回执只取最后一条时 `TestMCPNativeGraph` 为红，修为按目标 ID 配对。文件版本漂移起初仍给出 prepared，修订变化已按终止处理。
2. 使用临时 `go test -overlay` 同时将关系 ID 循环错位、忽略保护回调拒绝。前者令 `TestMCPNativeGraph` 在核对真实数据库方向与 ID 时失败，后者令 `TestMCPNativeGraphProtection` 检出拒绝后仍发生写入。两处变异均只存在于临时目录。
3. 撤掉变异后以真实 PostgreSQL 复测 `go test ./internal/bootstrap -run '^TestMCP(DiscussionOrigin|Graph|Lifecycle|Native|IssueDetail)' -count=1 -timeout=90s`，5.839 秒通过。该次定向编译临时排除了并行编写的 `mcp_issue_atomic_test.go`，生产代码未替换。并发原子性用例及全量结果以阶段总验收为准。涉及模块和 bootstrap 的 golangci-lint 为零问题。
4. L13、L14 在 `e2e/fixtures/assert/mcp-graph.ts` 共用数据库断言。页面、PAT 和独立 OAuth MCP 客户端分别建样本，核对父级、两端活动、关系方向、删除时间、归档后代和邻接边。TypeScript、oxfmt、oxlint 已通过。此处未执行外部 Agent 真机测试。

## 首轮全量回归后的访客权限复审

首次全量执行发现 `TestEveryReaderOfWorkItemsAsksTheGuestRule` 报告写后修订走了未经访客复判的 `readBack`。`TestEveryReadOfWorkItemsAsksTheGuestRule` 同时指出 `NativeTree` 和 `NativeRelations` 共三处工作项读取没有在 SQL 中应用访客规则。此前只跑业务定向测试，遗漏了原生适配器守卫。

修订 `c620164ca` 保留两项守卫的源码与检查范围，并在生产路径完成以下收紧。

1. 工作项回执改用 `Locks.see` 重新判断 issue.read 和创建者条件。没有可读性的写后对象无法产生可消费的修订。
2. 树节点查询同时限制宿主项目并使用原有 OwnOnly 与创建者谓词。与原生递归影响数量不一致时，整个预览无效。新增 `TestNativeTreeRefusesPartialVisibility` 在 PostgreSQL 上分别验证本人可读、混入其他创建者整组拒绝、完整权限包含归档后代和跨项目整组拒绝。
3. 关系查询只读取边，使用既有 `NavigationIssuePlaces` 批量定位端点，无法定位或不在同一工作区时拒绝。每个仍生效的端点项目都须通过授权边界和 `Locks.seeProject` 的当前 issue.read 判定。任一项目受 OwnOnly 限制也不消费整步删除。锁内沿用 `LockIssueRelationRows` 的原顺序。

复测未使用 overlay。PostgreSQL 适配器上述三项在 1.776 秒内通过。随后 `go test ./internal/bootstrap -run '^TestMCP(DiscussionOrigin|Graph|Lifecycle|Native|IssueDetail|IssueAtomicDeletion|WriteThroughProduction)' -count=1 -timeout=100s` 在 6.034 秒内通过，含原先并行编写的真实删除、降权与回执事务交错测试。
