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
