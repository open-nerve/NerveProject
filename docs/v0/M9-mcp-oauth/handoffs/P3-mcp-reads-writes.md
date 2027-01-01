---
status: closed
from: M9/P3
to: M9/P4
created: 2027-01-01
---

# P4 移交 · 工作项身份和变更前置条件

[来源](../reviews/P3-mcp-reads-review.md) · [接收阶段](../plans/P4-issue-operations.md)

- 重用 [精确定位](../../../../server/internal/modules/mcp/app/detail_target.go) 与 [双副本协议样本](../../../../server/internal/bootstrap/mcp_detail_protocol_test.go)。请求中的编号只代表当前映射，定位后保存工作区、项目和对象 ID。将预览和执行对齐，在写锁内对原身份、字段、修订、成员代次和当前同意重新判定。准备完成后不得再解释旧编号指向新对象。
- 项目、账号与关系的 ref 用途独立，候选先按用途筛选。不能把一个项目可用的字段带给另一个项目。复用 [Bind](../../../../server/internal/modules/mcp/app/bind.go) 并为写入分支叠加实际目标检查，保留跨连接、降权、Unicode 键复用及隐藏同名反例。
- [调度](../../../../server/internal/bootstrap/mcp_dispatch.go) 当前仅走读快照。写命令须有自己的事务、确定性锁序和提交证明。不可拿读快照或 mcp_calls 当写入收据，不能把审计失败表述为写失败。对已提交的动作在降权时隐藏详情并保留可查询结果。

2027-01-01 已接收并验证。见 [P4 评审](../reviews/P4-issue-operations-review.md)。
