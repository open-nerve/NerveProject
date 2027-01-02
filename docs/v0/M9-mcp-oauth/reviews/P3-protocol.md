# M9 / P3 协议、预算与调用记录

## T1 双版本传输

公用入口为经 [P2 的 OAuth 授权和资源验证](P2-discovery.md) 的 `POST /api/mcp`。生产路径经 `authorizedResource` 绑定当次令牌，`protocolHandler` 只把工具名、参数或目录游标送给同一调度器。客户端信息、请求 ID、连接头和 Cookie 都不参与授权。协议层先完成序列化，再由 `mcpRecheck` 复核当下授权，在复核成功前不写任何业务字节。

| 分界 | [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) | [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) |
|---|---|---|
| 版本 | 校验版本头、方法、调用名及逐请求 `_meta`，客户端能力必填，clientInfo 可省。允许直接调用工具 | 初始化可无版本头，协商到兼容版本。后续传兼容版本头，初始化完成通知收 202 |
| 回包 | `server/discover` 只声明 tools，正常结果标 complete，发现及目录仅私有且 TTL 为 0 | `initialize`、`ping` 与工具结果不附主档字段。接受的通知无正文 |
| 取消 | 独立 HTTP 上下文，断连取消，无跨请求 ID 去重 | 断连或同一 grant 与版本的 `notifications/cancelled` 取消在途读取。释放后可重用 ID |

1. 复用 [P1 独立样本](P1-protocol.md)，按[逐请求字段](https://modelcontextprotocol.io/specification/2026-07-28/basic#per-request-protocol-fields)及[版本协商](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)拒绝混档。两档仅单条 JSON，Accept 要求同时支持 JSON 与 SSE，无 GET 事件流。支持工具名 Base64 值和超过 2^53 的整数 ID，不对解析失败的请求编造 ID。
2. 未认证走资源挑战，只有协议 scope 缺失才发 403 加已知 scope。未知和当前权限不可发现的工具给同一 -32602，业务错误传 `isError`。出站前失权清空已准备结果，引导重列工具或重新认证。客户端自传 RPC ID 只用于回包，协议和本人授权敏感路径的日志由服务端另发请求 UUID，隐藏路径尾部及 panic 内容。
3. `platform/mcp/http_test.go` 从 P1 报文独立断言响应字段和错误。`bootstrap/mcp_protocol_test.go` 通过 HTTP 路由与固定委托主体比较两个版本内的业务结果，`mcpToolHTTP` 另供真实 OAuth 夹具复用。`adapter/transport/server_test.go` 以屏障卡住业务读取，验同 grant 取消、其他 grant 不影响、断连终止、已编码后失权清空。未注册真实 Agent。
4. 红灯覆盖旧代码缺传输入口、敏感请求 ID 透传、未识别方法被当作参数错误、混用参数和编码错误丢 ID。修复后在 `server` 下运行下列用例通过。

```sh
go test -race ./internal/platform/mcp ./internal/platform/httpserver ./internal/modules/mcp/adapter/transport ./internal/bootstrap -run '^(TestWire|TestLegacy|TestDecode|TestMCP(HTTP|Unsupported|Request|UsesServer|Recheck|Protocol)|TestProtocolDiscovery)'
```


## T3 出站复核的 PostgreSQL 证据

在 `bootstrap/mcp_outbound_test.go` 中用授权页、真实批准和换码建立同一用户的两条独立连接。业务结果准备好后、协议出站前插入受控变更。业务文本和结构各放一个标记，直接检查两处都未发出。

- `TestMCPVisibilityRoleOnly` 中，用户从未加入私密项目。工作区管理员起初只可读取该项目元数据，没有 `R.issue`。只把工作区角色从 20 降到 15，成员代次保持不变。旧结果报 `access_changed`，重新获取委托可见公开项目，另一条只选公开项目的连接在两个协议版本中均能继续查询。
- `TestMCPVisibilityProjectAndRevocation` 对项目标识、时区和名称分别取新快照再修改，均拦截旧投影。随后调撤销端点，待发响应改为 401，其他连接仍可复核。复用二次检查确保首轮比较不会改变传入快照。

## T8 资源预算

| 阶段 | 约束和失败处理 |
|---|---|
| 资源入口 | 共用代理和匿名 IP 规则。无凭据的发现探测返回挑战。携带凭据时先预留 IP 认证失败额度，校验成功立即返还，认证失败消耗。过期的认证请求回 504，不发无效凭据挑战 |
| 认证后 | 复用 `ratelimit.authenticated` 数值，各设独立用户、客户端、grant 和连接桶，原子核算。客户端键只用摘要。被任一桶拒绝时不扣其他额度 |
| 传输 | 从资源验证前起最长 15 秒，请求体最多 1 MiB，与服务器已配置的更短时限和更小体积上限取交集。慢读按 socket 期限中止，读取时限错误 408，体积超限 413，业务超时 504。取消传播到底层查询 |
| 执行 | `tools/list` 和 `tools/call` 的并发上限取本进程 `database.max_conns`，耗尽不排队。兼容档取消通知不占用工具槽。并发或额度不足回 429 加整秒 `Retry-After`，不会执行工具。单次业务请求内的扇出与输出裁剪由业务读取层另行限制 |

先用 60 秒服务器时限、2 MiB 请求限制及单次额度复现越界与漏扣。`TestMCPReadBudget` 分别只重用一个维度，第二次请求受限，换成全新组合可用。`TestMCPAuthBudget` 和 `TestMCPDeadlineAtAuthentication` 核对成功返还、无凭据探测、无效凭据、取消及超时。`TestMCPInflightBudget` 占满工具槽后用同 grant 通知取消，下一次读取立即可用。`TestMCPHTTPDisconnect` 用 loopback HTTP 与隔离 PostgreSQL 运行阻塞语句，断开客户端后等待驱动异步释放占用，再验证 Ping 和下一次请求。无需真实 Agent。

## T8 调用统计与 P6 交接

`00075_audit_mcp_calls.sql`、`sqlc.yaml`、`deploy/runtime-grants.sql` 与模式断言同步登记。P6 本人入口始终先按 `actor_id` 限定，需要时加 `connection_id`，按 `(created_at,request_id)` 倒序稳定分页。即使凭据撤销，统计仍保留到 `audit.retention`。用户查看具体资源时另按当前权限重新投影。

| 数据 | 来源和约束 |
|---|---|
| 请求、主体和连接 | 服务端 HTTP 请求 UUID、actor、工作区、连接、grant、版本和客户端 ID 的 SHA-256 摘要。原始 JSON-RPC ID、客户端 URL、凭证和地址不入表 |
| 工具与资源 | 只从已发布工具登记匹配工具名、分支和所需动作。只保留成功交付、由业务层提供的可见资源 UUID，最多 25 个。缺少引用则保持空数组，不解析原始参数、引用令牌和响应补全 |
| 结果 | 版本、已识别的方法、结果类别、固定错误代码、步骤数、状态、耗时和时间。对端取消或发送失败内部记 499，禁止把内部标记当已送达结果 |
| 保存与故障 | 共用 REST 调用日志的有界批处理实现，独立队列，可缓冲 10,000 条，每秒或积累 500 条写入，一次最多 500 条。重试一次，按请求 UUID 去重，失败只记录固定原因和数量。`cleanup.expire_logs` 在三个表共享每批总额，跳过被锁行 |

`TestMCPUsageTimeline` 在 PostgreSQL 逐行检查成功、取消、超时、内部失败、工具失败、协议错误和限流，核实资源归属和标记不落库。`TestMCPLogSchema` 固定 19 列白名单。`TestMCPUsageStorage` 检查重复提交、非法分类、清理上限、锁和边界。`TestMCPAuditDropsNeverLogContents` 注入带敏感字样的存储故障，两次写失败只报一条丢失计数。统计是有损的，缓冲中断或重试失败可能丢记录。P4 高风险批准与写回执仍须与业务写同事务，P6 不得从统计推断提交结果。

在 `server` 下定向复测通过。迁移、审计模块另已分别通过完整竞态回归。数据库来自 `pgtest`，日志中不包含报文和凭据。

```sh
go test -race ./internal/bootstrap -run '^TestMCPVisibility' -count=1
go test -race ./internal/modules/audit/... ./internal/modules/mcp/adapter/transport ./internal/platform/mcp ./internal/platform/httpserver ./internal/bootstrap -run '^(TestMCP(ReadBudget|AuthBudget|Usage|AuditRegistry|AuditDrops|CallBudget|HTTP|Deadline|Visibility|Recheck|Protocol|Inflight|Request)|TestProtocol|TestTheWriter|TestAFailureOfTheStoreIsAnError|TestExpireLogs)' -count=1
go test -race ./internal/platform/mcp ./internal/modules/mcp/adapter/transport ./internal/modules/audit/app -count=1
```
