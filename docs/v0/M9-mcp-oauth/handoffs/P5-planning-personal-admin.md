---
status: closed
from: M9/P5
to: M9/P6
created: 2027-01-01
---

# P6 移交 · 管理、审计和机密动作

[来源](../reviews/P5-planning-personal-review.md) · [接收阶段](../plans/P6-admin-audit.md)

- 全标读和文件上传、打开已经在 [本人入口](../../../../server/internal/modules/identity/app/handoff.go)登记。P6 追加机密用途时须显式注册，校验原会话、浏览器、授权和宿主。一次性展示不可进入操作回执、工具内容、日志或重试响应。
- 管理操作沿用 [冻结计划](../../../../server/internal/modules/mcp/app/plan_issue.go)和原生权限锁。项目创建、退出、迁移与删除分别检查被影响范围。工作区操作需要完整覆盖时保留 RequiresComplete，不据某一项目的权限推测全区。一次建区与既有工作区连接隔离。
- 参考受控附件的[失败撤回](../reviews/P5-asset-boundaries.md)和[通知分批证据](../reviews/P5-handoff.md)。附件影响沿用业务选择器，包括准备中的文件。业务事件、授权和管理审计均需保留真实操作者和委托主体。

2027-01-01 已接收并验证。见 [P6 评审](../reviews/P6-admin-audit-review.md)。
