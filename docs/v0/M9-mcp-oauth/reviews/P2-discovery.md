# P2-A1、A3、A5、A6 发现、客户端准入与连接生命周期

[实施计划 T1、T2](../plans/P2-oauth-connections.md) · [P1 线级独立基准](P1-protocol.md) · [部署说明](../../../../README.md#外部-agent-委托) · [协议路由](../../../../server/internal/bootstrap/oauth_discovery.go) · [身份准入](../../../../server/internal/modules/identity/app/client_registration.go)

## 验收边界

本页覆盖 T1 协议部分、T2 动态登记、T5 授权码与刷新、T8 的 L1 和 L3 配对。没有注册本会话、启动真实外部 Agent、获取在线客户端文档或修改本机业务库。Go 测试入站报文由 httptest 独立组装，出站只用替身和专用回环测试服务器，数据库由 pgtest 在临时容器按完整迁移建库。浏览器测试使用专属 mcp 项目、私有临时目录、独立数据库和受控客户端回调。

| 位置 | 验证与决定 |
|---|---|
| [部署配置](../../../../server/internal/platform/config/mcp.go) | 默认关闭。规范源必须是固定 HTTPS 源，禁止路径、片段、前端口令、通配和错误端口。只有 dev/test 的显式开关允许 HTTP 回环，生产拒绝该开关。Host 和可信来源按配置校验，不从转发头建立 issuer。日志只记录敏感配置是否存在。配置样本、结构、启动日志与 README 登记为 17 节 108 键 |
| [路径守卫](../../../../server/internal/bootstrap/oauth_discovery_test.go) | 只登记 `/api/mcp`、`/api/oauth`、`/.well-known` 和各自带斜杠的树，内部匹配精确方法与路径。缺凭证 401 带 Bearer 挑战，重复认证头同样拒绝。错误 Host 和 Origin 403，错误方法 405，错误路径和尾斜杠 404，不重定向、不交给 SPA。代理来源及限流复用现有客户端 IP 策略。合法 Bearer 形状仍交真实资源认证。两个 PRM 地址相同，仅 code、S256、明确 iss 支持，按配置公布注册能力。`/api/v0/` 原合同比对不变，整棵路由计入六个模式，保留名只排除两个点开头的非法 slug 模式 |
| [预注册和 Basic](../../../../server/internal/modules/identity/adapter/delegation/clients.go) | JSON 文件限 1 MiB、显式方法、拒绝未声明字段和同名 ID。公共客户端 none。机密客户端只用 client_secret_basic，按表单编码解开用户名和口令，比较已配置的 SHA-256 摘要。拒绝多头、多重身份和 form secret。多凭证并存仅限预先核实的客户端。禁用时若仍配置规范源，仅保留撤销入口，第一次撤销再加载登记策略。缺少文件不影响关闭状态的启动，验证失败不放宽 |
| [CIMD](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) | 只支持公共客户端。HTTPS 元数据 ID 带路径，无用户信息、片段和查询。复用 [outbound](../../../../server/internal/platform/outbound/client.go) 独立实例，绝不继承链接抓取和 Webhook 白名单。解析、连接校验、禁跳转、1 秒连接与 3 秒总预算、64 KiB 解码量限制。结构及 client_id 精确校验，不跟随元数据中的任何附加地址。仅按明确的 max-age 缓存，最多 30 秒和 128 项，no-store 等禁用缓存。回调前强制重新抓取，重算身份、方法、名称、回调和 scope 等已校验字段的摘要，错误或变化立即失败 |
| [回环应用](https://www.rfc-editor.org/rfc/rfc8252.html#section-7.3) | 完整回调逐字匹配，禁止用户信息、通配、片段、拼接跳转及会混淆响应参数的查询。只有部署方预先明确识别的本机应用允许 HTTP 回环 IP 动态端口。IP、路径和查询仍固定，未认可的客户端不能自报 native 获得例外 |
| [兼容动态登记](https://www.rfc-editor.org/rfc/rfc7591.html#section-2) | 默认关闭且不声明。非空完整 HTTPS 回调白名单才接受公共 Web 客户端，显式 none。登记体限 16 KiB，拒绝未知字段、远程元数据、密码 grant、自选 ID 和越过白名单的回调，成功只生成公共客户端 ID。省略动态登记 scope 最多只读。使用本机匿名及注册 IP 两套配额。公有 ID 不能替代本人授权 |
| [持久化](../../../../server/migrations/sql/00070_identity_clients.sql) | 仅动态客户端使用 oauth_clients。运行角色只需 SELECT、INSERT。随机 ID 主键、独立唯一 slot 限制 256 个持久名额，竞争不覆盖旧客户端。禁用保留历史标识，无自动删除。策略撤除时复查当前白名单。身份绑定单独由授权、连接和版本决定。表内没有明文秘密、令牌、授权码或用户权限 |

## 复测与结果

测试先于对应实现运行。初始缺少配置、准入解析和禁跳转接口，启用关闭状态的撤销前也能重现“已登记客户端不能撤销”。修复后以下测试覆盖正常与拒绝路径。

```bash
go -C server test ./configs ./internal/platform/config ./internal/platform/outbound -count=1
go -C server test ./internal/bootstrap -run 'TestProtocolDiscovery|TestProtocolRevocationWhenDisabled|TestTheReservedServerSlugsAreTheServersTopLevelPaths|TestAPIRoutesAreTheContractsOperations' -count=1
go -C server test ./internal/modules/identity/app ./internal/modules/identity/adapter/delegation ./internal/modules/identity/adapter/postgres -run 'TestMCPRegisteredClients|TestMCPChangedDocument|TestCredentialsAreExclusive|TestCIMDBudgets|TestDynamicClientRegistration|TestClientFile|TestPublicRegistrationPersistenceAndQuota' -count=1
node tools/deploy-docs.mjs
node --test tools/deploy-docs.test.mjs
```

- 两个 PRM 地址、AS 发现、默认关闭、单独保留撤销、代理头不改挑战、可信浏览器预检、错误方法、路径及非 HTML 回退均完成定向验证。
- 预注册、Basic、CIMD、DCR 测试通过。替换客户端名称、回调、ID、过期后解析失败、跨源跳转或响应超预算均不能沿用先前的信任。HTTP 禁跳转测试只观察到一次请求。
- PostgreSQL 中登记后重建注册服务仍能读取。相同 ID 不能覆盖，停用即拒绝。预留最后一个名额后同时启动四个登记，只能写入一项。独立 sqlc v1.31.1 生成与主工程生成均已验证。
- 配置检查首次检测到 README 缺少 mcp。增加部署行并补默认开启和默认允许动态登记两个变异后，文档守卫通过，76 项检查通过。HTTP、准入与数据库定向用例也在隔离副本通过竞态检查。


## T5 真实事务和线级复核

[换码测试](../../../../server/internal/bootstrap/oauth_exchange_test.go) 用 HTTP 创建用户、工作区和项目，在同意完成处写入随机码的摘要及授权上限。只补充 P2 未发布工具的测试读取权，仍用真实注册、成员查询、权限锁、换码、审计和 PostgreSQL。模块重启重建注册表、签名密钥、路由和委托服务，沿用同一数据库。独立于此处的浏览器故事还覆盖正常签发路径。

| 场景 | 实测结果 |
|---|---|
| 公开与机密客户端 | 标准 S256、未知扩展、正确或省略换码回调成功。只发缩写、缺方法、plain、关键字段重复、错 verifier、错客户端、错误回调、错误 resource 或 issuer、混合 Basic 与表单凭据被阻断。已验证回调的错误附原 state 和 iss，未验证回调无跳转 |
| 临界时刻 | 60 秒时码失效。持续访问令牌在第 600 秒前 1 微秒仍有效，边界失效后可续。只读缩权后不能恢复写权限。刷新闲置满 7 天拒绝，每 6 天以内续期也不能越过第 30 天。最后 60 秒换发的访问令牌只剩 60 秒。未同意持续访问无刷新凭据，签码时先保留 11 分钟上限，换码后连接缩至访问令牌的确切到期时刻 |
| 双请求重放 | 两次请求都先读取未消费记录并进入事务。屏障同时释放后，一次换发成功、另一次 invalid_grant。再次调用前独立查询提交结果，检查撤销、恰一条 replay 记录、同族、新签发和已消费的行数。对授权码、刷新令牌分别运行，重建服务后新旧访问令牌及刷新令牌均无法再用 |
| 注册与主体变化 | 另一客户端撤销响应不暴露存在性且不改变有效凭据。停用协议后，原 Basic 客户端可以重复撤销。恢复服务仍不可用。撤除注册、改变客户端摘要、工作区或项目代次均拒绝 |

```bash
go -C server test -race ./internal/bootstrap -run '^Test(OAuthExchange|Protocol)' -count=2
```

八组换码与停用测试、两组协议测试各通过两轮竞态检查。该统计只包含上述筛选范围。

### 停用的持久效果

复核暴露了只在请求时重新查登记的缺陷。撤除客户端可以当场阻止使用，但恢复原配置后，旧凭据仍能匹配同一登记摘要。现在 [启动入口](../../../../server/internal/bootstrap/app.go) 仅在协议启用时、迁移结束后和服务接收流量前调用 [核对逻辑](../../../../server/internal/modules/identity/app/client_bindings.go)。同一签发方下，移除或修改预注册、撤掉 DCR 回调准入、禁用登记记录或关闭 CIMD 会作废相应授权。临时关闭整个协议保留原登记。启动不联网读取 CIMD，运行时仍逐次重验，临时网络故障不能使旧权限被沿用，也不会据此执行永久撤销。

[事务查询](../../../../server/internal/modules/identity/adapter/postgres/queries/clients.sql) 合并当前有效授权与未完成交互，包含尚未登录且没有任何授权的客户端。先结束待同意交互，清除防伪摘要，再撤销对应授权并逐连接记录 invalidated。旧证明绑定原交互，无法再消费，到期由正常清理回收。未消费的码及已换发的访问和刷新凭据共同受授权状态约束。登记读取或审计写入失败时回滚，启动失败，避免部分撤权。

- `TestOAuthExchangeRetireClient` 只移除一个有授权的客户端及另一个无授权的待同意客户端，保留机密客户端。模拟审计故障后，两份授权和两项交互均未被部分修改。经真实服务启动再恢复原登记，旧码、访问令牌与刷新令牌全部失效，两个待同意交互均作废，恰有两条失效事件。独立的机密客户端仍可用。临时关闭协议再恢复时，未撤销的原凭据继续有效。
- `TestOAuthExchangeRetireDynamic` 分别停用动态登记记录和移走白名单地址，重启后再恢复，两次均不能恢复旧凭据。另用 `TestClientBindingReconciliation` 验证本地登记内容变化、数据库错误与 CIMD 网络隔离。普通版和 mcpfixture 版的 identity、bootstrap 静态检查均通过，独立生成的 clients.sql.go 与全量生成文件逐字一致。

## T8 L1 和 L3 配对

[共用断言](../../../../e2e/fixtures/assert/mcp-clients.ts) 经 [统一入口](../../../../e2e/fixtures/assert/connections.ts) 导出。每个故事各有独立 API 和页面文件。模拟客户端自己生成每次请求的 verifier、state，浏览器接收回调后核对 state、iss 及 code 的有无。浏览器拦截已批准回调，测试不向外部发送数据。

- **L1** [API](../../../../e2e/stories/mcp/l1-add-application-api.spec.ts) 与 [页面](../../../../e2e/stories/mcp/l1-add-application-page.spec.ts) 从一次 401 找到资源和签发者，校验 S256、iss、注册声明和 DCR 开关。预注册、CIMD 与白名单动态登记均展示应用及回调源。核对未验证名称、拒绝回调、错误地址零跳转、无授权写入和 PAT 拒绝。仅 `mcpfixture` 构建替换 [客户端文档 HTTP 传输](../../../../server/internal/modules/identity/module_clients_transport_fixture.go)，固定唯一测试地址并拒绝其他网络请求。普通构建沿用 [受限出站实现](../../../../server/internal/modules/identity/module_clients_transport.go)。
- **L3** [API](../../../../e2e/stories/mcp/l3-connection-control-api.spec.ts) 与 [页面](../../../../e2e/stories/mcp/l3-connection-control-page.spec.ts) 各新增两个独立连接，再让两个同意窗口竞争同一版本。仅一个更新到版本 2，另一个拒绝。旧版立即失效，过时的断开确认和 PAT 均无法断开新版。取消后凭据继续有效，确认断开后不能续期，另一连接仍能按原范围续期。另一客户端无权代撤。复用旧刷新令牌后新旧凭据均不可用。

```bash
make build-mcp-fixture
pnpm --filter @nerve/e2e exec playwright test --project=mcp --workers=1 --grep 'L(1|3) '
pnpm --filter @nerve/e2e exec playwright test -c playwright.browsers.config.ts --project=mcp-firefox --project=mcp-webkit --workers=1 --grep 'L(1|3) '
```

首轮定向测试复制夹具、测试程序与构建物至权限 0700 的独立目录，沿用默认的敏感项目隔离与脱敏报告。Chromium 两组 API 与两组页面、Firefox 两组页面均通过。WebKit 通过专用 HTTPS 回环代理验证两组页面，保持 Secure、HttpOnly 和仅本主机 Cookie 约束。

复核时给 L3 增加两项验收。被另一窗口淘汰的待同意请求再次呈现返回 403。替换后从列表、详情读取的 `effective` 均只保留原项目的上下文与读取权，另一条连接继续拥有已授予的修改权。全量故事首次运行时测试程序早于上述改动构建，缺失旧交互作废逻辑和有效范围字段，L3 API 在第 56 次断言处失败。重建测试程序后重跑，未放宽断言。以下为按故事和浏览器核对的脱敏报告，仅列通过的断言数。

| 故事 | API | Chromium 页面 | Firefox 页面 | WebKit 页面 |
|---|---:|---:|---:|---:|
| L1 | 102 | 80 | 80 | 80 |
| L3 | 124 | 86 | 86 | 86 |

L3 API 增加同一客户端两条连接重名拒绝与原凭证仍可用的检查后，由 108 条增至 124 条。表中 API 数字取最后一次重建后的默认私有项目，页面取三个独立的浏览器项目。表内结果仅覆盖 L1 与 L3。实际外部 Agent 注册和真实模型体验保留到 P7 之后。
