---
status: closed
from: M9/P2
to: M9/P5
created: 2027-01-01
---

# P5 移交 · 本人操作与后续治理

[来源](../reviews/P2-oauth-connections-review.md) · [接收阶段](../plans/P5-planning-personal.md)

- P5 与 P6 分别按 [本人交接样本](../reviews/P2-handoff.md)登记审批子资源、对应 OpenAPI 和自动化拒绝矩阵。普通 PAT 反例必须配一个原生 API 的成功对照。丢响应后只能核对，不能自动重发或重新展示已领取秘密。
- P6 的一次建区能力要复用 [引导前认证](../../../../web/apps/web/core/layouts/wrappers/authentication-wrapper.tsx)。普通工作区授权与建区前的授权相互独立，旧连接不自动扩展。
- P7 复测[隔离与取消](../reviews/P2-artifacts.md)、[备份恢复](../../../../README.md#外部-agent-委托)、运行角色和三浏览器覆盖。WebKit 的 HTTPS 代理只接测试回环。真实 Agent 注册和本人授权等用户切换模型后再开始。

2027-01-01 已接收并验证。见 [P5 评审](../reviews/P5-planning-personal-review.md)。
