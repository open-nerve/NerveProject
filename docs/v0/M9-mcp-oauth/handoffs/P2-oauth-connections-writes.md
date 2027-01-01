---
status: closed
from: M9/P2
to: M9/P4
created: 2027-01-01
---

# P4 移交 · 本人审批与写入锁序

[来源](../reviews/P2-oauth-connections-review.md) · [接收阶段](../plans/P4-issue-operations.md)

- [withSession](../../../../server/internal/modules/identity/app/interactions.go) 和近期证明已经覆盖现有交互。后续批准需有独立意图与有效期，绑定原用户、会话、浏览器代次、授权、具体步骤与参数。证明和委托均不得在调用者侧自报。
- 在原生业务锁和资格共享保护之后，再依次保护绑定的浏览器记录、授权、操作租约和步骤，写事务内调用 [Recheck](../../../../server/internal/modules/identity/app/exchange.go)。获锁后重新执行原生资格、权限和版本判断，确保业务、事件及步骤回执一同提交。降权、撤销、换号先到时不得留下本次写入。
- [保护交错](../../../../server/internal/bootstrap/oauth_protection_test.go)与[成员交错](../../../../server/internal/bootstrap/oauth_membership_order_test.go)给出等待关系。P4 用真实工作项命令重验两个方向，P5/P6 跟随 [交接样本](../reviews/P2-handoff.md)接本人页面及凭证矩阵。
- [登出交错](../../../../server/internal/bootstrap/oauth_logout_race_test.go)证明只保护账号和浏览器仍会放行迟到的证明。本人审批、使用绑定会话的批准及交接必须在账号后、资格和浏览器前保护具体会话，等待后重查。已登出或过期时，只有新发起的授权交互能预留下一登录代次。已批待消费步骤不能接回。普通持久委托不要求原登录会话仍有效。

2027-01-01 已接收并验证。见 [P4 评审](../reviews/P4-issue-operations-review.md)。
