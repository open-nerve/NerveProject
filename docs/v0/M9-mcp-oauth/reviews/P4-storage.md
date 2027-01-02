# M9 / P4 操作存储与恢复

## T2 持久化边界

`00076_mcp_operations.sql` 只在 MCP 模块内建立关系。`sqlc.yaml`、运行时授权、迁移清单、索引与约束断言已登记。操作和键表允许增删改查，步骤表只允许增改查，删除只能随操作清理级联。与工作区、用户、issue、OAuth 无跨模块外键，原 `purge_catalog` 探针保持原断言。

| 关系 | 账实和访问边界 |
|---|---|
| `mcp_operation_keys` | 唯一键为固定顺序编码的用户、工作区、连接、grant、版本、客户端、资源、issuer、工具和键摘要的联合摘要。同一短事务先预留，再写操作和步骤。竞争者等待首事务结算，复用时比较规范参数摘要，回滚后不占键 |
| `mcp_operations` | 完整绑定、工具、三种摘要、密文计划、无用户原文的摘要、审批人、会话、浏览器定位摘要和代次、计划及证明期限、租约代次和终态。本人页面按用户过滤，连接内读取逐字段校验完整绑定。首开绑定本人，同会话可刷新，审批和拒绝只在已取得对应锁的外层事务内生效 |
| `mcp_operation_steps` | 预先为步骤 0 至 N−1 各建一个空位，主键为操作 ID 和步骤序号。只有 `committed_at` 非空才是回执。只记动作、实际效果、UUID、修订、变动字段名和影响计数，禁止存输入正文和凭证 |

`Claim` 的短事务只认领有效 prepared 或可恢复 partial。每次认领和失联接管单调增加代次。`Renew` 不复活过期租约。执行者先取得原生资源、必要会话、权限保护、浏览器和授权保护，再在原业务事务中共享保护租约，排他锁定该步空位。新语句复核后写业务和事件，最后原事务中写唯一回执。只在已有事务执行的端口用 `postgres.Tx` 明确拒绝池回退。`End` 清除不可继续的计划，`Finish` 不能把存在实际效果的多步结果说成 unchanged。

## 恢复与保留

`mcp.recover_operations` 由 River 在启动及周期运行，单次 30 秒、失败后等下个周期。`mcp.recovery_interval` 默认 1 分钟，最短 1 秒。禁用入口仍运行维护。每轮最多核对 100 份租约并对 1,000 行执行到期维护。每次核对只有一个短事务，不取业务锁，不调用业务写端口。

1. 只扫描 `pending` 且租约到期的行，按到期顺序排他获取，用 `SKIP LOCKED` 跳过仍在执行的原事务。条件更新再次检查原代次，先换代再以新语句读取所有步骤，不复用等待前快照。
2. 回执齐全则按实际影响结算。丢失步骤空位、外部状态未证实或超出证据窗口时只记 unknown。纯数据库操作、证据完整、无已提交步骤回 prepared，已有提交回 partial。审批或计划失效则 failed 或保留 partial 并清除密文。恢复不重新授予任何权限，是否可续仍由现有授权和原生业务复核决定。
3. 已完成、失败或不可续时清除密文。待批准计划过期走独立清理。清理跳过 pending 和被锁定的行。完整记录在创建或结算起保留 7 天，之后同一语句删操作、级联步骤并在原键行只留联合摘要及拒用截止时刻，再过 30 天删摘要。拒用期按原截止时刻计算，不因清理延迟续期。

## 定向验收

- 红灯从缺少仓储实现开始，恢复与配置入口分别单测。新增部分索引首次漏标索引条件、启动日志首次漏登记间隔，运行角色守卫首次要求步骤表具备多余 DELETE。现已精确登记，保留权限上限。
- `TestMCPConcurrentIntent` 同时发起 12 次竞争，只建一份操作、一个步骤空位、授出一份租约。绑定的 8 项分别变化皆不可读。`TestMCPIntentRollback` 证明首事务回滚，三表均为零行，原请求键可重新认领。
- `TestMCPOwnerApproval`、`TestMCPApprovalRollbackAndExpiry` 覆盖首开、刷新、错用户、错会话、换浏览器或代次、摘要变化、高风险时限、拒绝、回滚、过期和不可重复审批。
- `TestMCPRecoverySeparatesOldLease` 同一数据库上独立构造两个仓储，竞争者只有一个换代，旧代不得再写。`TestMCPRecoveryLockedAndRolledBack` 以事务屏障验证晚提交、明确回滚、步骤写入失败与已完成一部分，分别核对业务行及回执行。`TestMCPRecoveryMissingEvidence` 模拟缺失空位，不得从丢失证据推出可重试。`TestMCPConcurrentStepAndSettlement` 竞争同一步，最终一行业务、一份该步回执，恢复第二步保留真实效果。
- `TestMCPRecoveryOnRuntimeRole` 使用独立登录角色和真实 grants。提交步骤后刻意不结算，重启服务由启动任务核实，校验第 7 天前 1 微秒、到期时、再 30 天前 1 微秒及到期时的读取、拒用、剩余行与重用。另验证每个任务的启动、周期、超时与事务类型。
- 独立临时 `go test -overlay` 先将键冲突的拒用条件改成无条件再次认领，`TestMCPConcurrentIntent` 检出重复插入。另移除回执更新的租约代次相等检查，`TestMCPRecoverySeparatesOldLease` 检出旧执行者写入。临时文件与生成目录隔离，回到原树后全绿。

在 `server` 下定向重跑通过。SQLC 以 `CGO_ENABLED=0 go tool -modfile=tools/go.mod sqlc generate` 对临时副本的 MCP 条目生成，阶段统一检查完整生成物。仓库根 `node tools/deploy-docs.mjs` 和 `node --test tools/deploy-docs.test.mjs` 通过。

```sh
go test -race ./internal/modules/mcp/adapter/postgres/... -count=2
go test -race ./internal/modules/mcp/adapter/postgres/... ./internal/platform/config ./configs ./migrations -run 'Test(MCP|MigrationsGoUpDownAndUpAgain|ConstraintAndIndexNames|StartupLogNames|LoadApplies)' -count=1
go test -race ./internal/bootstrap -run '^Test(MCPRecoveryOnRuntimeRole|EachJobRunsAsItsPolicySays|EachJobIsInsertedAsItsPolicySays|PurgeCatalogCoversTablesAndIncomingKeys|TheGrantsFileCoversEveryRelationAndFunction)$|^TestAllPeriodicJobsRun$/mcp' -count=1
```

## T4 / T8 真实业务事务交错

存储及恢复首次提交 `7a6713ad1`，步骤目标及映射随 `864fef204` 登记。`TestMCPStepTargets`、`TestMCPStepInvalidTargets` 初跑分别暴露重读丢失映射和非法目标仍成功。步骤表新增四列 UUID 数组。按原顺序记录变动项与未变项，二者合计不超过 20 个、均非零且不重复。关系键、值按变动项顺序一一对应，键必须属于本步的变动项。跨仓储重新读回 19 个映射加 1 个未变目标，顺序和归属相同。越限、错绑、重复、空 ID 均未产生已提交回执。

`bootstrap/mcp_issue_atomic_test.go` 使用独立 PostgreSQL、真实 OAuth 授权、`archive_or_delete_issue` 删除计划、本人查看与重新认证、批准、`continue_operation`、原生删除及同步事件。创建人为 Alice，委托人为 Bob，后者是工作区管理员和项目普通成员。测试只装入在原生回调前后穿插第二请求的包装器和事务内的同步事件观察者，不替代业务命令、权限重查、租约和回执服务。

| 顺序 | 实证 |
|---|---|
| 原生预检后、委托复核前经 REST 先降权 | 工作区代次不变。新读权限不含 `W.delete`，原始权限快照仍可识别变化并拦截出站。删除、事件、回执均为零 |
| 委托末次复核完成后再发 REST 降权 | PostgreSQL 观察到 `LockPermissionGuards` 等待该事务。独立恢复器模拟超时仍跳过持锁行。业务、事件、回执在原事务内各一，其他连接各零。提交后三行 `xmin` 相同，重放不进入原生命令。降权后另一个非本人项不可删 |
| REST 移除项目成员时，删除已通过预检并排队 | 卡住 `EndMember`，观察到 `LockProjects` 在真实项目行上等待，再放行移除。原业务二次检查拒绝，未进入委托保护，未写入任何删除、事件和回执 |
| 租约认领后、保护前由恢复任务换代 | 原执行者无法继续，计划回到 `prepared`，旧代未追加回执 |
| 预检后撤销授权 | OAuth 撤销成功，原事务提交的删除、事件和步骤均为零 |
| 已发生业务修改，回执 SQL 被约束拒绝或写回执后主动回滚 | 两种失败均无业务删除、事件和回执 |
| 提交后模拟响应丢失 | 从唯一已提交回执恢复为 `ok`，重复续办不再调用原生命令 |

隔离 `go test -overlay` 分别让原生命令吞掉回执失败、让存储层在步骤落库后提前提交原事务。前者被回滚后仍成功的断言检出，后者被事务内共同可见的断言检出。变异仅存在于临时文件，未写入生产源码。

`identity/app/exchange.go` 的 `restrict` 按值接收授权。`current` 先覆写局部 `Active`，`effectiveLimits` 构造新项目切片，`intersect` 返回新权限切片，最后 `[:0]` 只作用于新切片。实测在两种降权顺序中原快照和新权限互不污染。

在 `server` 下 `go test -race ./internal/modules/mcp/adapter/postgres ./internal/bootstrap -run '^TestMCP(Step|Recovery|Operations)' -count=1` 通过。删除测试首轮七场景 `go test -race ./internal/bootstrap -run '^TestMCPIssueAtomicDeletion$' -count=2` 通过。新增排队移除、将降权请求提前到末次委托复核后，两处以 `go test ./internal/bootstrap -run '^TestMCPIssueAtomicDeletion$/(removed-while-queued|delete-first)$' -count=1` 复测通过。`go test ./internal/archtest -count=1`、`go test -race -c -o /dev/null ./internal/bootstrap` 与 bootstrap、mcp、migrations 定向 lint 通过。八场景统一竞态回归由阶段验收覆盖。
