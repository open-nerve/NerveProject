# M9 / P5 受控上传与失败复制的补充复审

本次复审覆盖 [T9、T10](../plans/P5-planning-personal.md) 的两处资产边界，对应 [P5-A7](../specs/P5-planning-personal.md)。验证使用独立 PostgreSQL、临时文件存储和测试客户端。这里只记录补充回归，阶段验收见主记录。

## 同一账号的其他凭据能否确认受控上传

[集成测试](../../../../server/internal/bootstrap/mcp_file_controlled_test.go)先由本人批准、预留、传输文件，再从服务端账本取得目标 ID，模拟另一凭据已知 ID 的情况。修复前，同一账号的 PAT 调用原生确认接口返回 200，绕过批准会话和操作回执。

- [预留](../../../../server/internal/modules/asset/app/prepare.go)将原委托 ID 记入临时对象的存储元数据。[原生确认](../../../../server/internal/modules/asset/app/complete.go)在预读、锁定并申请候选、锁定并发布三处检查委托及保护回调。有效的交接仍由原审批链核准会话、宿主、目标和租约。
- 修复后，PAT 和普通登录态分别返回 409。数据库中没有候选、上传、绑定和附件动态。原批准会话继续确认后仅产生一条附件动态。不同委托或丢失保护回调也不能确认。普通上传和已完成文件的幂等重试保留原行为。
- [发布](../../../../server/internal/modules/asset/domain/lifecycle.go)将原临时对象 ID 记入最终对象。临时对象到期后按原生规则清理，最终证据仍能与操作账本核对。[元数据校验](../../../../server/internal/modules/asset/domain/metadata.go)拒绝候选携带发布证据、临时对象 ID 错配及复制来源冒用上传证据。原 JSON 顶层结构不变，无需迁移。新字段只在受控上传的嵌套记录出现，旧版严格解码器会拒绝含新字段的记录。

## 单端撤回能否安全处理双端复制失败

修复前，复制请求保留了同时核对源和目标的保护回调，撤回仅锁目标，回调拒绝执行。[复制租约测试](../../../../server/internal/bootstrap/mcp_file_copy_test.go)先在预留后中断、封存后中断、撤销委托、回执回滚、源被删除五种情况下复现了同一结果。操作封存为 `unknown`，唯一目标未发布且仍未撤回。

[资产撤回](../../../../server/internal/modules/asset/app/duplicate.go)沿用原生目标权限、宿主锁和资产锁。委托复制失败时使用只准撤回本次预留的检查，不能预留或发布。锁内逐项核对用户、目标、宿主、用途、复制来源、唯一候选及租约。目标已发布、已绑定、已删除或关键事实变化时均不改动。权限变化导致撤回失败时，保留原生清理路径。对象字节仍按安全期限回收。

修复后，以上五种中断都只产生一次外部尝试、一个已撤回目标、零个已发布副本。额外两组分别验证了存储失败后目标草稿可继续发布，以及发布与步骤回执同事务提交后丢失应答仍能核对为 `ok`。重复查询和续办均没有重建副本。[单元测试](../../../../server/internal/modules/asset/app/delegated_withdraw_test.go)另覆盖候选、归属、宿主、绑定、来源及发布状态变化。

## 定向复验

以下命令均通过。资产应用与领域全包包括原有的 `TestACopyPublishedWithoutAnAnswerStays`、`TestACopyThatCannotBeDeletedIsLeft`、`TestDeleteFailedCopy` 和新增的 [临时对象清理测试](../../../../server/internal/modules/asset/domain/handoff_test.go)。

```sh
go -C server test ./internal/modules/asset/app ./internal/modules/asset/domain -count=1
go -C server test -race ./internal/bootstrap ./internal/modules/asset/app ./internal/modules/asset/domain \
  -run '^(TestMCPFile|TestWithdrawOnlyPendingCopy|TestCompleteRejectsUnrelatedGrant|TestHandoffEvidenceSurvivesStagingCleanup|TestAsset(Duplicate|Complete|CopyProjectLockOrder)|TestACopy|TestAFileIsConfirmed|TestStorageMetadata)' -count=1
```
