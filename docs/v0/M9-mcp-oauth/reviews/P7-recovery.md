# M9 P7 · 撤权、提交和故障恢复

2027-01-01 完成 [T5](../plans/P7-automated-acceptance.md) 对应 [P7-A4 与审查 01、04、07、08](../specs/P7-automated-acceptance.md) 的定向验证。覆盖 L4、L9、L11、L12、L14、L16、L17、L19、L21、L22、L26 的故障窗口，与 R05、R09、R10、R11 交叉。接续 [P4](../handoffs/P4-issue-operations-verification.md)、[P5](../handoffs/P5-planning-personal-acceptance.md)、[P6](../handoffs/P6-admin-audit-verification.md)。最终候选版本和全量复测由阶段验收统一登记。

一次性 PostgreSQL、合成账号和受控接收器。独立发起 MCP HTTP 请求，使用本地签发的委托凭据。01、04 与 08 新增场景另经真实登录、本人 REST 审批及同源检查。进程退出按“已提交认领或业务事务，丢弃之后的处理”注入，另有独立应用启动恢复测试。未对运行中的用户服务杀进程、还原数据库或注册外部 Agent。停服和旧库恢复见 T6。

## 权限竞争的两种提交顺序

[HTTP 并发验证](../../../../server/internal/bootstrap/mcp_recovery_http_test.go)的 `TestMCPRevokeWhileWaiting` 共九例。工作区管理员兼普通项目成员获准删除他人两张工作项。每单先在待批准时调用查询与续办，均只建议 `get_operation`。随后本人在独立会话核对并再验证。REST 降权由另一位管理员执行，换号由同一浏览器完成。

| 竞争位置 | 观察与结果 |
|---|---|
| 01、04 权限保护前 | 持有项目行，确认 MCP 事务正等 `LockProjects`。先提交 REST 工作区降权、同浏览器换号、OAuth 撤销，或将业务钟推到高危证明第 5 分钟。四种情况删除、业务事件、步骤回执均为 0。旧批准不能再操作另一目标，撤销后旧连接查询和续办均为 HTTP 401 |
| 01、04 最后复核后、提交前 | 测试库在真实 `SaveStep` 写入未提交回执后阻塞。通过 `pg_blocking_pids` 验证三方等待链，分别看到 `LockPermissionGuards`、`RegisterBrowser`、`LockGrant` 等待原事务。此时外部读数仍全为 0。放行后首次删除、`issue.deleted` 和步骤回执各 1，三行 `xmin` 一致。第二目标保留。降权和换号使其旧批准不可消费，撤销后旧凭据不能读取明细 |
| 04 反向对照 | 另一设备登录及同浏览器换号事务被触发器强制回滚各一例，旧批准仍可执行一次。成功换号后原连接仍属于原账号，旧交互代次的批准失效 |
| 证明和期限 | [审批绑定](../../../../server/internal/bootstrap/mcp_approval_binding_test.go)验证审批第 10 分钟前 1 微秒可决定，到点拒绝。高危验证第 5 分钟失效，延迟批准不延长证明。另测拒绝、错误主体和审批重放 |

同步条件用实际等待链、操作单状态和提交结果。时间上限仅用于检测停滞。临时 Go overlay 分别将浏览器共享锁、成员保护替换为无锁复核，两个 `before-commit` 反例分别在缺少换号等待和降权等待时失败。恢复原实现后通过。变异没有写入生产文件。

## 认领、执行与外部效果

[操作单恢复](../../../../server/internal/bootstrap/mcp_recovery_test.go)对下一步同时核对工具名、唯一参数 `operation_ref`、本单引用和 `written`。测试订阅原生事件并在同事务落观察行。只有 `committed_at` 非空才计入已提交步骤。

| 故障 | 数据库、步骤和事件 | 允许的后续行为 |
|---|---|---|
| 07 无键建单，仅认领即退出 | 零创建，两个恢复实例同步扫描只接管一单，旧代不能结算。明确续办及重复续办后总计 1 工作项、1 创建事件、1 新代回执 | 接管前 `pending` 只能查。确认没有效果且仍获授权才回到 `prepared`，允许明确续办。重复续办零写 |
| 07 已写评论或已消费草稿，事务仍持锁 | 在 `SaveStep` 等待时越过 30 秒租约。两个恢复者均跳过，外部看到 0 行。放行后仅破坏最终结算，评论或草稿消费与事件、回执同事务各 1。重新竞争仅 1 个恢复者接管 | 丢结算响应时 `unknown`，结算前 `pending`，只查。恢复后 `ok` 无下一步。已消失草稿的原键请求在两次查询中均不重建 |
| 提交后丢弃响应，换 JSON-RPC ID | 按业务键找回，原键原参重放零写，同键异参返回 `request_key_conflict`。同标题新业务键复用 RPC ID 仍可新建。总计 2 个意图、2 个工作项、2 个创建事件、2 份回执 | 传输 ID 和标题不承担业务去重。跨日参数沿用原意图，失去可见性的目标裁掉明细 |
| 受理与字段更新分两步 | [TestMCPRecoveryTriage](../../../../server/internal/bootstrap/mcp_recovery_http_test.go)在第一步提交前排入 OAuth 撤销。仅受理、活动、更新事件、回执各 1，优先级未改。另令第二步落回执失败，再恢复。两步最终各有一个事件及对应回执 | 撤销后 HTTP 401。第二步回滚时查询及原键重放均报告已受理、只建议续办，明确续办仅执行字段更新。再续办零写 |
| 07 建项后初始化中断 | [新项目测试](../../../../server/internal/bootstrap/mcp_admin_project_test.go)首步提交 1 项目，初单 0。有效批准可只续余项。第 5 分钟过期后报告已建项目和 4 个未确认步骤 | 过期显示 `partial`，没有续办动作。提示勿重复建项，重新授权或交本人处理。新授权不能消费旧操作单 |
| 21 个显式目标、30 项原生结转 | [关系](../../../../server/internal/bootstrap/mcp_issue_graph_test.go)21 项 HTTP 400、协议错误 -32602，20 项提交恰好 20 条边。[整轮结转](../../../../server/internal/bootstrap/mcp_transfer_test.go)移 30 项、30 条活动，已完成 1 项留原轮且进度冻结 | 超限拆意图，整轮按原业务执行一次。原键、重复续办均不再移动 |
| 复制与上传 | [复制](../../../../server/internal/bootstrap/mcp_file_copy_test.go)覆盖预留、封存、已发布、撤权、回执回滚、来源改变、草稿补偿。每例只尝试一次外部复制，唯一预留。已发布 1 份同事务凭据，其余无可用副本。[上传](../../../../server/internal/bootstrap/mcp_file_recovery_test.go)结算丢失后核对已发布与证据缺失，附件活动均只 1 条 | 能证明发布才 `ok`。无法证明时 `unknown` 只建议查询，续办不会补发。已撤权为 401 |
| Webhook 与投递 | [管理测试](../../../../server/internal/bootstrap/mcp_admin_hook_test.go)核对本人领取、接管、无变动和测试入队。另核对业务事务入队、受控接收器签名日志、所有者可见性、停用、删除项目和删钩后不再外发 | 工具仅证明已入队，后续依原队列投递与重试，互联网送达仍可能重复 |

[存储回归](../../../../server/internal/modules/mcp/adapter/postgres/recovery_test.go)另验原事务迟交、回滚、部分提交、旧代回执被拒和证据缺失。恢复者用 `SKIP LOCKED` 跳过在途事务，下一次扫描取得排他锁后用新语句读取回执。运行角色在入口关闭时也能启动恢复。结算后第 7 天清理回执，摘要再保留 30 天防重，边界前 1 微秒及到点分别验证。

## 08 · 本人交接的 1001 条通知

[同源交接](../../../../server/internal/bootstrap/mcp_recovery_notification_test.go)由本人登录、审批并调用 `handoff`。首批 1000 条无锁提交后，另一标签通过独立 REST 会话标读最后 1 条，或另一事务锁住最后一条。两例本单都只有 1000 条已读行与批次凭据的 `xmin` 相同，第二批有 0 条效果的终结凭据。前者全库已读 1001、剩余 0，后者已读 1000、剩余 1。本人重复交接拒绝。释放行锁后查单、续办、原键重放均无新增。

[批次故障](../../../../server/internal/bootstrap/mcp_notification_faults_test.go)另覆盖第二批回执回滚、撤权、首批后退出、第二批提交后掉线、新到消息、过期、降权。次批失败或失权都只确认本次 1000 条，撤权后本人历史裁剪连接信息。两批均提交但掉线能查回 1001 条，恢复不补跑。

## 定向复验范围

在仓库根目录运行下列 Go 命令。限制并行度为 3，按顶层测试名核对，每组独立计数，存在交集。

```sh
export GOMAXPROCS=3
go -C server test ./internal/bootstrap -parallel=3 -count=1 -run 'Test.*MCP.*Recovery|Test.*MCP.*Revok'
go -C server test ./internal/modules/mcp/adapter/postgres -parallel=3 -count=1 -run '^TestMCP(Recovery|Concurrent|Unknown|Unresumable|Intent|Approval|OwnerApproval)'
go -C server test ./internal/modules/asset/app -parallel=3 -count=1 -run '^Test(AFileIsCopied|ACopy|AnExpiredLeaseIsNotUsed|WithdrawOnlyPendingCopy)'
go -C server test ./internal/modules/mcp/app -parallel=3 -count=1 -run '^Test(ReplayChecksFrozenParametersFirst|ReceiptFailureDoesNotSucceed|ReceiptRedactsLostTargets|FileRecoveryMustProvePublication)$'
```

依次命中 9、10、10、4 个顶层测试，均通过。另定向复跑 28 个操作、审批、复制、受理、通知、发布、结转及管理测试，6 个 Webhook 投递测试，全部通过。仅记录结果和断言位置，未收录凭据、签名、业务原文或原始日志。
