# P7 双协议、独立客户端与凭据复验

## 样本与证据边界

- [独立发现与回调样本](../../../../server/internal/platform/mcp/testdata/oauth.json)和[两档 RPC 样本](../../../../server/internal/platform/mcp/testdata/rpc.json)为固定合成值。[回调核验](../../../../server/internal/platform/mcp/oauth_test.go)直接比较字段，包含授权成功和拒绝。下面只记录字段名与公开常量。
- [浏览器授权客户端](../../../../e2e/fixtures/connections.ts)用随机校验值、标准 S256、独立 HTTP、指定跳转策略和本地回环的地址校验。授权与读取请求均使用经过检查的同一资源。浏览器真实登录、本人同意与受众校验由 L1–L4 覆盖。OAuth 测试代理不涉及模型。
- [双档浏览器测试客户端](../../../../e2e/fixtures/mcp-reads.ts)用 fetch 自行构造报文。独立的 [Go 测试](../../../../server/internal/bootstrap/mcp_interop_test.go)通过真实路由和数据库验证运行时权限，使用测试夹具获取授权，无真实用户登录。两者都不依赖服务端的报文生成器。

## 最小重放顺序

| 阶段 | 输入与预期 | 定位 |
| --- | --- | --- |
| 发现 | 无凭证 POST `/api/mcp` 返回 401、Bearer 与资源元数据地址。核对资源、授权服务器、支持 S256 和 `authorization_response_iss_parameter_supported=true`。不合法 Origin 返回 403 | `TestProtocolDiscovery`、L1 |
| 准入 | 预注册校验客户端和回调。CIMD 与受限 DCR 逐个核对开关、元数据声明、目标限制和限流。未启用时只选择可用路径，不向错误目标试送凭证 | `TestClientFile`、`TestCIMDBudgets`、`TestDynamicClientRegistration`、[发现复核](P2-discovery.md) |
| 授权 | `response_type=code`、`resource`、`client_id`、`redirect_uri`、`state`、`code_challenge`、`code_challenge_method=S256`。两类合法跳转检查 `iss`、`state`，只取一个 code 或 access_denied。缩写、重复、错误回调和发行方都不能继续 | `TestDiscoveryAndCallbacks`、`TestOAuthRequests`、`TestOAuthExchangeAuthorize`、L2 |
| 交换与重放 | `code_verifier` 只在换码提交。错误资源或校验值不能兑换。凭证绑定客户端、受众和用户。重放、换号、撤销、重启、持续授权和过期单独核验 | `TestOAuthExchangeBinding`、`TestOAuthExchangeConcurrentReplay`、`TestOAuthRecentProofAndSessionSwitch`、L3–L4 |
| 2025-11-25 | `initialize` 协商后 `notifications/initialized` 返回 202 空体，再带版本头 `tools/list`、`tools/call`。结果无新版专用字段 | `TestLegacyNegotiation`、`TestMCPInterop`、L5 |
| 2026-07-28 | `server/discover`、`tools/list`、`tools/call`。核对 `Mcp-Method`、工具名头与参数元数据。发现和目录限定 private、ttlMs=0，响应 resultType=complete | `TestWire`、`TestMCPInterop`、L5 |
| 错误 | 缺凭证、JWT 或 PAT 得 401。已知但作用域不足有 403 挑战。头体冲突拒绝，未知与隐藏工具均为 400、−32602，已知业务拒绝通过工具结果表达。取消、超时、限速与统计丢失各有检查 | `TestMCPProtocolIsolation`、`TestMCPHTTPMedia`、`TestMCPAuthBudget`、`TestMCPRequestCancellation`、`TestMCPDeadlineAtAuthentication`、[传输约定](P3-protocol.md) |

## 初次执行与修复

第一次重启后第二档只列出 10 项。核查发现 P2 的交换夹具在重新装配时插入了只读测试权限。重启后重新连接原生目标读取器，复用原授权和原凭证，无需放宽断言。两档均逐页核对 43 个唯一工具及输入输出 Schema，单页至多 12，跨连接与篡改游标均被拒绝，失权工具与虚构名无可见差异。两份完整目录逐字段一致。

首轮 `go -C server test -p 2 -parallel=3 ./internal/modules/identity/... ./internal/modules/mcp/... ./internal/bootstrap -run 'Test.*OAuth|Test.*MCP' -count=1 -v -timeout=15m` 命中 226 个顶层测试。另对 `./internal/platform/mcp`、身份模块和 bootstrap 执行 `-run 'TestWire|TestLegacyNegotiation|TestDiscoveryAndCallbacks|TestProtocol|TestCIMD|TestDynamicClient|TestClientFile|TestDecodeRejectsAmbiguity'`，10 个顶层测试通过。最终统一候选与全仓回归见 P7 总评审。

## 统一候选复验

2027-01-01 UTC，`3e362f2ee` 按上述两个范围关闭测试结果缓存再跑，专项报文 10 项、身份与工具联合 241 项全部通过，无跳过。计数是命中的顶层测试，两个范围可能重合。测试用的独立客户端没有注册到用户的会话或外部宿主。真实发现、同意与模型使用结果留待 P8。
