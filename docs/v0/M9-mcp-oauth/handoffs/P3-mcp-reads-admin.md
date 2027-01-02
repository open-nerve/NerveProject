---
status: closed
from: M9/P3
to: M9/P6
created: 2027-01-01
---

# P6 移交 · 人员候选与本人调用记录

[来源](../reviews/P3-mcp-reads-review.md) · [接收阶段](../plans/P6-admin-audit.md)

- [用途与成员](../../../../server/internal/modules/mcp/app/people.go) 区分账号和项目成员关系。新增项目成员和建项负责人的目录资格必须独立判断，复用原工作区成员规则。不得把指派候选直接当新增成员候选。
- [调用记录](../../../../server/migrations/sql/00075_audit_mcp_calls.sql) 可作本人时间线的统计来源。入口不存明文，按人、连接、工作区复核，读时按当前权限裁剪资源，调用 ID 与写回执 ID 分开。失败统计可能缺失，禁止据此重放。
- [出站复核](../../../../server/internal/bootstrap/mcp_outbound_test.go) 覆盖工作区角色直接变化、目标属性变化和撤销。管理动作引起的降权及权限对象须纳入同一回归。

2027-01-01 已接收并验证。见 [P6 评审](../reviews/P6-admin-audit-review.md)。
