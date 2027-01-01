# P1-A2 双版协议与授权选型

[实施计划 T3](../plans/P1-contracts-ports.md) · [协议与授权](../protocol-and-access.md) · [线级适配与测试](../../../../server/internal/platform/mcp/) · [独立样本](../../../../server/internal/platform/mcp/testdata/)

## 结论与适用范围

采用已有 Go 1.27.5 标准库，限定方法集合，HTTP 边界与业务授权分开。生产新增第三方依赖为零，`server/go.mod` 和 `go.sum` 无需变更。保留官方 SDK 作为隔离的双向互操作对端。P1 只提供解析、字段核对和测试，未注册路由、申请令牌、访问真实 Agent 或联网抓取客户端文档。样本使用保留示例域名和 [RFC 7636 附录 B](https://www.rfc-editor.org/rfc/rfc7636.html#appendix-B) 公开向量。

| 候选与维护依据 | 原生能力、实测与边界 | 事务、适配及选择 |
|---|---|---|
| [MCP 官方 Go SDK v1.9.1](https://pkg.go.dev/github.com/modelcontextprotocol/go-sdk@v1.9.1/mcp)，模块发布时间 2026-12-07 | Streamable HTTP 两档、Stateless、JSONResponse、限定版本与 tools、SetCacheable、客户端指定版本。15/15 HTTP 状态相符，8 个失败中 7 个 JSON-RPC 错误码相符。旧批量请求返回 400 纯文本，旧版列举仍有 ttlMs 与 cacheScope。部分错误原样引用请求值 | 工具 handler 可接受 context，需另接授权事务、裁剪目录、统一失败及清除旧版多余字段。对端双向复测用，P1 不链接 |
| [go-oauth2 v4.6.1](https://github.com/go-oauth2/oauth2/blob/v4.6.1/server/server.go)，2026-12-18 | 仅准 code、ForcePKCE 与 S256 后，授权参数验证依次接受正常请求、拒绝缺方法、接受重复 client_id、重复 challenge 方法和错误 resource。此处只测 ValidationAuthorizeRequest。[默认回调校验](https://github.com/go-oauth2/oauth2/blob/v4.6.1/manage/util.go)允许子域及不同路径 | [AtomicTokenStore](https://github.com/go-oauth2/oauth2/blob/v4.6.1/store.go) 提供按码和 RT 原子领取。仍需自建与授权版本、单次签发、家族重用、撤权同事务的存储协议，且须覆盖精确回调、iss、CIMD、resource 和多重认证问题，故不引入 |
| [x/oauth2 v0.38.0](https://pkg.go.dev/golang.org/x/oauth2@v0.38.0)，2026-11-06 | 客户端 S256ChallengeFromVerifier 与手写向量一致 | 只做客户端对照，AS 的身份和事务由 identity 负责 |
| [本地线级检查](../../../../server/internal/platform/mcp/wire.go)与[表单检查](../../../../server/internal/platform/mcp/oauth.go) | 复用 net/http、url、encoding/json/v2、jsontext、SHA-256、base64.RawURLEncoding 与恒时比较。拒绝大小写混淆的必要字段、嵌套重名 JSON、重复头、混版、重复表单参数、非法编码与错绑 | 解析层不接触数据库和凭证存储。P2 将令牌生命周期与授权事务一并放在 identity。P3 明确实现下表中的结果编码和 HTTP 边界。后续升级须重跑独立报文与官方对端 |

模块时间取 `go list -m -json 模块@版本` 的 Time，许可核对各模块缓存的 LICENSE。隔离探针同时链接 11 个模块。相对 server 清单，新增候选为 go-sdk（新代码 Apache-2.0，过渡期保留原 MIT 贡献，非规范文档 CC-BY-4.0）、go-oauth2（MIT）、x/oauth2、x/time v0.15.0、uritemplate/v3 v3.0.2（均 BSD-3-Clause）、google/jsonschema-go v0.4.3、segmentio/asm v1.1.3、segmentio/encoding v0.5.4（均 MIT）。另用已有 jwt/v5 v5.3.1、x/sync v0.20.0、x/sys v0.41.0，后两项低于项目版本。无依赖回退。静态候选产物为 linux/arm64、CGO_ENABLED=0、8,519,840 字节，包含客户端、服务端及授权探针，不能等同生产大小增量。实际 make build 产物与 T1 按 P1 总验收记录对照。

## 逐项适配和验收交接

| 方向 | 已核对及 P2/P3 必守条件 |
|---|---|
| [2026-07-28 请求字段](https://modelcontextprotocol.io/specification/2026-07-28/basic#per-request-protocol-fields)与[传输](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) | `params._meta` 的 `io.modelcontextprotocol/protocolVersion` 与 `io.modelcontextprotocol/clientCapabilities` 必填，`io.modelcontextprotocol/clientInfo` 可选，绝不能用作认证。允许先 discover 或直接 list/call。版本、方法及调用名对应请求头，支持编码工具名。缺元数据 400/-32602，头体冲突 400/-32020，版本不支持 400/-32022 含 requested 和 supported，未知方法 404/-32601 |
| [主档结果](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) | 仅 tools，完整结果带 resultType=complete。发现和列举 ttlMs=0、cacheScope=private，固定排序和按授权裁剪留给 P3。业务错误、不可发现工具与 HTTP 认证失败按主设计分层 |
| [2025-11-25 生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)及[传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) | initialize 无头协商旧档，notifications/initialized 202 空体，后续按明确旧版头。保留旧 ping 和取消通知，剔除新版结果字段。禁止从缺头的新版请求回退。P3 处理连接取消、旧版通知、HTTP 方法与内容协商 |
| [发现和注册](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) | 独立挑战、资源与 AS 元数据、CIMD 文档。预注册公共客户端 none，机密客户端只准 client_secret_basic。当前用例的 CIMD 为 none，P2 复用 [outbound](../../../../server/internal/platform/outbound/) 只取符合策略且带路径的 HTTPS 文档，禁跳转、私网和重绑定，严格文档与回调绑定。DCR 默认关、无 registration_endpoint，只能 DCR 的客户端需另验部署策略，无法直接接入 |
| [PKCE](https://www.rfc-editor.org/rfc/rfc7636.html#section-4)、[resource](https://www.rfc-editor.org/rfc/rfc8707.html)、[授权响应 iss](https://www.rfc-editor.org/rfc/rfc9207.html#section-2) | 独立授权与换码表单、成功与拒绝回调均含对应字段，验证 challenge 的无填充规范编码、verifier 字符集及长度、元数据标志、state 与 iss、invalid_grant。仅缩写、明文、重复、缺方法、跳换 resource、错回调、错发行方、未支持客户端认证方式均被拒绝。scope、CSRF、客户端可信度和认证、错误落站、码的一次性和刷新家族由 P2 另验，不能仅靠表单通过即发码 |

## 复测

`rpc.json` 和 `oauth.json` 先独立编写。测试先确认缺失实现失败，再执行下列检查。项目内用例通过，含竞态检查、CGO 关闭静态编译和局部 lint。探针采用 httptest、内存 RoundTripper 和固定 JSON，未发出 HTTP 网络请求。模块下载只发生在独立目录。

```bash
go -C server test -race ./internal/platform/mcp -count=1
(cd server && ../bin/golangci-lint run ./internal/platform/mcp/...)
trial=$(mktemp -d)
CGO_ENABLED=0 go -C server test -c ./internal/platform/mcp -o "$trial/wire.test"
cp server/internal/platform/mcp/testdata/*.json "$trial/"
cp server/internal/platform/mcp/testdata/probe.go.txt "$trial/main.go"
(
  cd "$trial" || exit
  export GOTOOLCHAIN=go1.27.5
  go mod init p1trial
  go get github.com/modelcontextprotocol/go-sdk/mcp@v1.9.1 \
    github.com/go-oauth2/oauth2/v4/server@v4.6.1 golang.org/x/oauth2@v0.38.0
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o probe .
  go version -m probe
  file probe wire.test
  stat -c%s probe
  ./probe
)
```

探针前 15 项依次输出名称、预期与实际状态及 SDK 响应。反向将同一份手写结果返回给官方客户端，实际得到新版 discover/list/call 三次 POST，旧版 initialize/initialized/list/call 四次 POST，两边都列得 get_context 且调用返回 ok。最后五行 auth 预期只有第二行拒绝，末行 challenge match 为 true。此处验证协议交互，不作为真机或端到端授权记录。
