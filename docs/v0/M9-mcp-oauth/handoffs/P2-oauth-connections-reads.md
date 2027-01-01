---
status: closed
from: M9/P2
to: M9/P3
created: 2027-01-01
---

# P3 移交 · 资源认证和出站复核

[来源](../reviews/P2-oauth-connections-review.md) · [接收阶段](../plans/P3-mcp-reads.md)

- 保留 [mountOAuth](../../../../server/internal/bootstrap/oauth_discovery.go) 的发现、请求限制与精确路径规则。[resource](../../../../server/internal/bootstrap/oauth_targets.go) 只接收 OAuth 访问令牌。以 `DelegatedAccess.Actor()` 和具体 grant/version 构造绑定。禁止在业务和日志中保留令牌、原始请求或完整回调。
- P2 生产没有候选能力。以已验收的目录分支为上限，按目标和原生权限填充具体动作及字段。区别工作区级与逐项目权限，保护 OwnOnly、代次和历史上限。保留旧授权不能随发版扩大的反例。隔离夹具只服务测试，不能经配置切入生产。
- [Access](../../../../server/internal/modules/identity/app/exchange.go) 在入站验证和记录最近使用。读回答正式发送前在原快照之外调用 `RevalidateRead` 并对本次实际用过的全部目标和字段核对差异，失权不得把原结果交给客户端。P2 返回的项目数组仅限私有探针，不是线上报文。
- 继续使用 [私有项目](../../../../e2e/playwright.config.ts)与 [独立客户端](../../../../e2e/fixtures/connections.ts)。L5–L8 的 MCP 版走真实协议，不把探针结果当工具结果。

2027-01-01 已接收并验证。见 [P3 评审](../reviews/P3-mcp-reads-review.md)。
