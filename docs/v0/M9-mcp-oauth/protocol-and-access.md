# M9 连接、委托和权限边界

[回到专项设计](M9-design.md) · [工具目录](tool-catalog.md) · [验收](acceptance.md)

## 1. 一键连接承诺到哪里

用户只需添加一个可达地址，经过浏览器登录和授权，回到客户端即可使用。已有合适的登录会话时省去登录。主动选范围、拒绝和确认危险动作始终属于用户。未实现 OAuth、没有可用的客户端身份机制、回调不被信任或服务网络不可达时，给出准确诊断。不能静默改用 PAT、索要密码或把模型带进登录表单。

**协议基线（2027-01-01 核对）。** 采用 [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog) 及其[授权规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)，另设 [2025-11-25 兼容档](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)。[OAuth 2.1 draft-18](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/18/) 仍是 Internet-Draft，按该快照及 [RFC 9700 安全最佳实践](https://www.rfc-editor.org/rfc/rfc9700.html) 实现与测试，P1 重新核对；不宣称已获标准认证。下述地址、时限、存储与审批是 Nerve 的设计选择。

### 路由与部署

公开基址配置为 `https://nerve.example.com`，同源部署，issuer 取该基址，规范资源 URI 为 `https://nerve.example.com/api/mcp`。不从未校验的 Host 或转发头推导。停用 MCP 后，保留公开基址配置才继续提供撤销入口，其他协议入口返回非 HTML 404。撤销按需加载客户端策略，只缓存成功结果。文件暂时不可用时拒绝本次操作，恢复后下次撤销可重新加载。首次启用须验证 HTTPS、密钥、域名、代理和重定向配置。

| 路径 | 职责 |
|---|---|
| `POST /api/mcp` | Streamable HTTP。仅此处消费 MCP access token；精确路径，不吞掉尾斜杠或改写方法 |
| `GET /.well-known/oauth-protected-resource/api/mcp` | [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728.html) 资源元数据，声明 resource、authorization_servers、scopes_supported、bearer_methods_supported。单资源时另供根路径 `/.well-known/oauth-protected-resource` 同内容 |
| `GET /.well-known/oauth-authorization-server` | [RFC 8414](https://www.rfc-editor.org/rfc/rfc8414.html) 公开 issuer、授权/token/撤销端点、`response_types_supported` 含 `code`、`code_challenge_methods_supported` 含且只含 `S256`、`authorization_response_iss_parameter_supported=true`、支持的 grant、认证方式、CIMD 和实际开放的注册方式 |
| `GET /api/oauth/authorize` | 校验授权请求，创建短期交互记录，转同源同意页 |
| `POST /api/oauth/token`、`/api/oauth/revoke` | 表单编码，授权码交换、轮换、撤销；不走现有登录刷新接口 |
| `POST /api/oauth/register` | 可选，专为兼容客户端的受限 DCR。未开启时不公布 |
| `/settings/connections/authorize`、`/settings/connections` | 新增 SPA 同意、已连接应用、审批记录与撤销页，沿用 `settings` 保留路径。登录后凭未过期交互可达同意、审批、核对页，不要求已有工作区或完成 onboarding |
| `/api/v0/me/connections`、`/api/v0/me/consents`、`/api/v0/me/approvals` 及其子资源 | 拟增同源会话管理接口，详情/确认/拒绝/撤销，纳入 OpenAPI、英文错误目录、中文翻译与前端生成客户端。凭证种类在服务端逐操作校验 |
| `POST /api/v0/me/approvals/{id}/handoff` | 本人提交或领取的专用子资源。P2 登记契约，P4 建操作单基础，P5、P6 按分支启用。只接受绑定的本人会话，响应禁止缓存。原业务 REST 的 PAT 规则不变 |

采用 `/api/mcp` 可避开现有工作区 slug `mcp`、`oauth`，见[保留名](../../../server/internal/modules/workspace/domain/reserved_slugs.txt)。更新[整棵路由枚举](../../../server/internal/bootstrap/asset_contract_test.go)、[保留名校验](../../../server/internal/bootstrap/reserved_test.go)和[契约检查](../../../server/internal/bootstrap/contract_test.go)，仅对不合法 slug 的 `.well-known` 作明确登记。保持 `/api/v0` 的公开操作与契约精确相等。协议路径单独列方法、错误和认证契约。前端[关键词守卫](../../../tools/keywords.json#L699)只为授权管理页面加受限规则，仍排除第三方登录。

开发建议由构建后的 Go 服务统一提供 UI、元数据和协议，或在 [Vite](../../../web/apps/web/vite.config.ts) 同时转发 `/api` 与明确的发现路径。每次连接只公布一个基址，授权和登录不得混用 localhost、127.0.0.1 与不同端口。线上强制 HTTPS。真机优先使用本机受信 HTTPS；测试用明文 loopback 只限显式开发配置、客户端允许的互操作实验，单独记录，不声称生产兼容。云端客户端无法直接连到用户机器的回环地址，不自动开放公网、开隧道或关闭证书校验。

### 连接时序

1. 客户端向 MCP 端点发起请求。无凭证答 HTTP 401，附 `WWW-Authenticate: Bearer resource_metadata="https://nerve.example.com/.well-known/oauth-protected-resource/api/mcp", scope="nerve.delegate"`。无用户信息。客户端按[发现规则](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery)验证 resource、issuer 和端点。
2. 按[客户端注册规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)选已预注册 ID、CIMD 或兼容注册。公共客户端不要求保管共享密钥。机密客户端需预注册并在换码、刷新和撤销时认证，首版支持 `client_secret_basic`，禁止把密钥放 URL。每个客户端固定一种认证方式。
3. 客户端生成随机 `code_verifier` 和 `state`。浏览器授权请求携带 `response_type=code`、`client_id`、`redirect_uri`、`scope`、`state`、`code_challenge`、`code_challenge_method=S256` 与 [RFC 8707 resource](https://www.rfc-editor.org/rfc/rfc8707.html)。按 [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html#section-4.3) 计算挑战值，换码时才交 `code_verifier`。不接受缩写替代标准字段、plain、缺方法、重复关键参数、多目标、隐式、密码和 client_credentials grant。换码及刷新均须带同一 resource。state 如有原样返回，无 state 的客户端兼容性另记。交互自身另有一次性防重放状态。
4. 校验完客户端和回调后保存待定请求，5 分钟有效。**当前 SPA 的登录态不会随浏览器顶层 GET 自动附上 JWT**，见[浏览器认证设计](../v0-design.md#43-浏览器端)。只传短期随机交互句柄至同源页面，SPA 恢复会话，未登录时走原登录再返回。以 session JWT 在服务端绑定用户、会话和待定请求；审批 POST 校验 Origin、一次性 CSRF 值、绑定和过期。同一浏览器换号按下文交互代次作废旧待办，PAT、OAuth 和匿名均不得同意。交互页禁外链资源、禁嵌框、禁缓存、no-referrer；日志屏蔽 URL 参数。
5. 只展示可信来源和已校验回调域，列出应用自报名称、是否已验证、当前账号、资源、当前与未来数据边界、每组典型动作、持续访问与有效期。默认仅浏览。勾选成员管理等危险分支须单独明确，不能根据角色自动勾选。服务端按最新事实复核选择，展示最终范围后才允许确认。
6. 同意后生成一次性授权码，60 秒内绑定交互摘要、账号、会话、授权版本、issuer、client、回调、resource、PKCE。仅向已校验的回调发 `code` 或 `error=access_denied` 等错误。按 [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207.html#section-2) 两者均携带与元数据 `issuer` 逐字相同的 `iss`，若请求有 `state` 则原样返回。客户端或回调不可信时只在本站报错。前端不得传任意跳转地址。授权码和令牌不得进入模型。
7. 客户端验证 state 和 issuer。服务端验证 client、resource、code_verifier、有效期和回调绑定，在事务内一次消费授权码并发令牌。兼容客户端如在换码时发 redirect_uri 必须与授权阶段逐字匹配。令牌响应 `no-store`，错误使用 OAuth 标准错误，失败不泄露记录是否存在。客户端安全保存并只在请求头发送 access token。首次列出可用工具即可使用。

### 本人交互、换号与交接

- **谁在操作。** [现有登录](../../../web/apps/web/core/lib/auth/token-manager.ts#L137)只更新本地凭证，旧会话可能仍有效。identity 为同源浏览器分配随机定位值，持有不可由前端脚本读取的安全 Cookie（HttpOnly、Secure、SameSite=Lax、仅本主机），服务端存摘要、当前用户、绑定会话和交互代次。它不能代替登录、充当令牌或单独取回待办。SPA 用有效 session、同源校验和一次性防伪值提交，服务端记录交互与浏览器代次的绑定，模型不得传入。首次未登录的交互在登录成功后才绑定。在原站点恢复受控路径及短期句柄，超时重新开始。
- **何时失效。** 同一浏览器登录或注册切换到其他账号，服务端在成功事务内、安装新会话前排他更新代次，未完成或回滚的换号不消耗原批准。旧待同意、待批准、近期认证证明和已批准未消费的步骤随即失效。旧标签迟到的请求不能把旧会话重新绑定给新代次。登出或会话失效按会话撤销相应待办。其他浏览器及已签发的持续 OAuth 连接按各自原规则保留。前端清缓存只是显示处理。定位丢失不得以新值接回原交互，重新登录或发起审批。
- **何时检查。** 同意、批准、交接和消费批准时按服务端存储绑定在事务内共享锁定并核对代次、账号、原会话和摘要，持有到提交。Agent 续办只传 `operation_ref`，服务端反查原批准记录，无需浏览器 Cookie。先换号则旧批准零执行，先执行则保留唯一回执，余项不得越过换号继续。此规则不将 OAuth 普通调用改成会话认证。
- **由谁提交。** 本人交接按审批 ID 反查原操作、动作、授权、目标和步骤，不能从 URL 或表单覆盖参数。受控页面按动作只接收允许的本人输入，复核权限、批准时效和目标版本。原模块命令与步骤回执同事务。上传、对象存储和批次按各自阶段分别记证。邀请令牌和 Webhook 一次性密钥只在本人页展示，委托回执仅含状态。页面丢失密钥响应只核对是否提交，再次轮换须新意图和新批准。业务 PAT 仍按原接口权限使用，不能借原接口完成、确认或改写委托操作单。

**客户端准入。** 预注册适合企业部署。CIMD 只取带路径的 HTTPS client_id，校验文档内 client_id 与请求完全一致、client_name 和 redirect_uris 合法。复用 [outbound](../../../server/internal/platform/outbound/) 的地址限制、解析与连接校验，额外禁重定向、内网/回环/链路本地、凭据、过大响应和过长等待；限速、短缓存，防 DNS 重绑定。元数据或回调变更须重新核验，缓存失败不放宽。客户端名称不是认证证明。回调按登记字符串精确匹配，拒绝通配、片段和开放跳转；仅已识别的本机原生应用按 [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html) 对回环 IP 的动态端口例外，固定主机及路径。兼容 DCR 参照 [RFC 7591](https://www.rfc-editor.org/rfc/rfc7591.html)，新版 MCP 已将其列为弃用兼容机制。建议默认关，仅按部署策略给已核对的应用类型、回调和配额启用，禁任意远程元数据、自动信任或自动授权。依赖 DCR 的目标客户端须在该策略下单独验收。

## 2. 协议适配与错误

| 项 | 2026-07-28 主档 | 2025-11-25 兼容档 |
|---|---|---|
| 开始 | 实现 `server/discover`，每次请求自带版本及客户端元数据，允许先调用业务方法 | `initialize` 协商、`notifications/initialized`，按旧版生命周期处理 |
| HTTP | 依[传输规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)校验 `MCP-Protocol-Version`、`Mcp-Method`、调用时 `Mcp-Name` 与消息体一致，按[逐请求元数据](https://modelcontextprotocol.io/specification/2026-07-28/basic#per-request-protocol-fields)要求 `params._meta` 中有 `io.modelcontextprotocol/protocolVersion` 和 `io.modelcontextprotocol/clientCapabilities`。`io.modelcontextprotocol/clientInfo` 可省，不作为身份或授权依据 | 按旧版协商后的版本头处理，不强制新头或新结果字段 |
| 返回 | 普通结果 `resultType=complete`；discover/list 带 `ttlMs=0`、`cacheScope=private`，目录按名字稳定排序 | 同一工具、同一业务结果，剔除新版信封字段；无 GET 事件流时返回 405 |
| 失败 | 不支持的版本按[版本规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)返回 `-32022` 及支持清单，头体不符返回 400 / `-32020`，缺必需元数据 400 / `-32602`，未知方法 404 / `-32601` | 明确报告可协商版本，禁止把新版缺头误判成可降级请求 |

按明确的旧初始化、后续旧版头或新版元数据选择编解码器，拒绝互相矛盾的信号。两档共用 OAuth、工具、事务和日志。首版只声明 tools，支持对应基础方法与 `tools/list`、`tools/call`；不依赖 prompts、sampling、elicitation、订阅或私有 SDK。只用单条 JSON-RPC POST，客户端 Accept 包含 JSON 与 SSE；同步 JSON 响应，接受的通知回 202。对非预期 Origin 回 403，无 Origin 的原生客户端仍须认证。固定 Host 白名单，跨域浏览器只对已配置来源开放必要的 OPTIONS、头和可见挑战；请求断开传播取消，已提交结果按回执查。无隐式连接选区或会话授权。

- 无效、已撤销、过期、错受众的凭证一律 401，带凭证时指示 `invalid_token`。临时存储或复核异常返回 503 或超时，不触发登录质询。临时授权不续期。持续授权仍须客户端刷新，换授权要重新列目录。详见[连续性复核](reviews/P8-small-model-trial-review.md#1-oauth-接入连续性)。已认证但 OAuth scope 不足按规范 403 + `insufficient_scope`，一次列全所需 scope。用户主动缩小的授权、角色不足和对象不可见不可诱导自动提权。
- 进入合法工具后的对象级 404/403/409/422 继承业务语义，使用 [工具执行错误](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) `isError=true` 附纠正建议。协议畸形、未知工具走 JSON-RPC 错误；有效但对该角色完全不可发现的名字与未知名字同口径。先做授权范围校验再读对象，错误不得提示隐藏项目名或“其实存在”。HTTP 429 附 Retry-After，超时区分有无已提交可能。

## 3. 授权上限和角色

**允许执行 = OAuth 有效且目标受众正确 ∩ 客户端获准范围 ∩ 用户选定的数据域与动作 ∩ 当前账户的实际业务允许 ∩ 已验证的 UI 可达业务边界 ∩ 本次必要的本人批准。** 读结果的每个字段同样适用。授权是上限，角色降级立即收窄，角色晋升不自动扩展同意时未列出的动作。

### 3.1 授权怎么表达

为兼容只能传一个初始 scope 的客户端，`nerve.delegate` 表示“由本人选择委托内容”。它本身不带任何读写权限。授权服务器将下表中用户选中的**能力组和具体动作快照**作为服务端 grant 的上限；这不是要求模型拼接的 OAuth scope 字符串。也支持客户端明确申请 `nerve.read`（仅 C、R）或 `nerve.collaborate`（最多 C、R、W、D、P、N，不含分诊及敏感动作）。省略 scope 最多只读，未知值拒绝。客户端在增量授权时可能同时请求先前与新 scope，按明确请求的预设取并集作为可选上限，再与客户端策略和用户批准取交集；更新必须经过同意页。令牌返回实际协议 scope，绝不扩大请求。C 返回精确的授权清单摘要。客户端策略、用户同意和协议 scope 三者取交集。只有超出协议预设才发 scope 挑战，已在预设内但未勾选的功能引导用户主动重新同意，禁止循环弹窗。

| 代号 | 授权页用语 | 允许进入的分支，仍需业务判定 |
|---|---|---|
| C | 了解当前连接 | 脱敏身份、授权摘要、已授权目标的最少定位信息及自己的操作状态 |
| R | 浏览项目工作 | 可见项目、成员候选、工作项、讨论、规划和视图，含必要附件名；不含私有草稿、通知、文件内容 |
| W | 创建和调整工作 | 工作项、关系、链接、归档和收集箱投稿，按角色限制 |
| D | 参与讨论 | 评论、提及、回应、本人关注 |
| T | 分诊 | 受理、暂缓、拒绝、标重复等管理决定 |
| P | 管理计划 | 迭代、模块、模块链接与转移 |
| N | 个人协作 | 本人通知、收藏、访问记录和显示偏好分别勾选读写。共享视图写单独选择，已保存视图的读取和运行归 R |
| B | 私有草稿 | 只操作本人草稿，发布另需 W |
| F | 文件 | 本人打开、上传、复制、转移和删除分开选。删除还需 X，全部复核宿主权限 |
| J | 项目管理 | 新建、加入、退出、项目配置、状态与标签按动作分别授予 |
| M | 成员和邀请 | 项目成员与工作区成员、外部邀请分别选，管理域不可互推 |
| A | 工作区管理 | 工作区配置、退出与生命周期；新建工作区单独引导 |
| H | 外部集成 | Webhook 查看、管理、测试分开选，显示外发风险 |
| X | 删除或覆盖 | 附加条件，和对应写组同时满足，不能单独使用。只对明确勾选的资源种类生效 |

除引导授权外均需 C 和 R；读写分开，依赖组由同意页明示，拒绝其中一项则不提供依赖功能。默认仅 C、R，日常紧凑档只预选 W、D 中的常规协作分支，规划写 P、个人数据 N 另选。高级选项可细到工具分支和字段，如可改状态、不可指派或增加评论。组合写先展开显式字段、存储值、默认值和隐式变更，再逐个校验。缺一项整件停下。全量选项展开为**当前工具版本的具体动作列表**，新动作、新敏感字段、新数据类别必须重新同意。工具清单由一份版本化登记表派生，记录输入、输出、读集、写集、目标解析、业务动作、确认级别、预算、UI 证据和失败示例；没有登记默认不开放。

同意页的[全选与取消](../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)按当前工作区、已选项目、角色和客户端可申请范围计算。计数单位为可勾选的权限项。一个工具可能对应多个权限项。点击全选保留已有选择，先补入普通权限，单独列出尚未选择的敏感权限。本人可以保留当前选择，或明确加入这些敏感权限并继续原有验证流程。取消全部后无法提交空授权。改变项目或工作区后重置为适用的只读预选。不会连带选择全部项目、未来项目、持久授权，建区专用连接继续单独确认。服务端仍按当前授权快照、目标及字段核对。

**同一个人、三种连接的差别。** 假设林夕在研发工作区为成员，在 WEB 为项目管理员，在 APP 为访客。以下三行分别授权，不能相互借用候选或引用。

| 用户在同意页作的选择 | Agent 实际体验 |
|---|---|
| 只看 WEB | 可查 WEB-42，工具目录没有可写分支。猜中 APP 编号也看不到 |
| WEB 项目管理，勾选 J、M、W，未勾 D | 可改 WEB 工作流和符合条件的现有项目成员。要求“改状态并留言”时先提示缺 D，两个动作都不写；不能拉取整个工作区人员来加成员 |
| 研发全区，含未来项目，勾选所有可选动作 | WEB 有项目管理，APP 只有访客可用分支。林夕依旧不能管理工作区 Webhook。即使目录中能看见 `update_issue`，它对 APP 也不能生效 |

同样数据下，另一位有有效项目成员身份的工作区管理员选全量，可在符合业务前提的目标上使用所有可委托工具。工具覆盖与对象授权分别验收，不要求单个对象可走所有互斥状态分支。角色变化后按最新权限重新计算，未经同意的新增分支不随之开放。

### 3.2 数据域和动态裁决

- 一份普通 grant 绑定不可变 workspace ID。可选指定项目或当前整个工作区，另有“包含未来新项目的只读信息”独立选项。按 ID，不能用可变 slug、名称或模型自报目标决定边界。同一客户端并行多连接分别存授权、缓存和引用。无工作区且未完成引导也能以本人会话单独授权 `C+A:create_workspace` 引导模式，只能检查 slug、按 UI 提供 name、slug、organization_size 后批准建区一次及查询本人结果。重新同意后才可进入新工作区。
- **每个目标各有上限。** 同意时按工作区、每个项目分别存用户勾选与当时有资格委托的动作、字段、可见范围上限、成员关系代次。工作区层动作不能下放到项目层。WEB 可管理、APP 只看自己，两者不能取并集再套给 APP。每次按最新角色、成员状态、项目开关、对象条件与当初上限取交集。任一侧要求 OwnOnly 就保持。升职、加入项目或取消访客限制均不自动扩大旧连接。动态行级条件如“是作者”每次由原规则判。
- **未来项目。** 只读选项只针对授权后新建、首次有权读取的项目，首次纳入时记录其可读上限，拒绝用同名旧键或再加入复活旧目标。`start_project` 是单独批准的例外，允许明确列出的初始化步骤，创建事务把操作单与返回的新项目 ID 绑定，仅在该计划内按新项目实际角色继续。不能用名称替换或获得后续常驻写权。新建权限、初始化权限、长期委托分别在同意页解释。
- **退出后的旧凭证。** [工作区成员会被原行激活](../../../server/internal/modules/workspace/adapter/postgres/queries/members.sql#L67)，[项目重加也可复用旧关系](../../../server/internal/modules/project/app/join_project.go#L34)。仅比 ID 和 active 会复活旧权限。拟在关系终止的同一事务推进相应代次，工作区终止永久废止该域旧授权，项目终止永久排除旧连接中的该项目，整区授权也适用。失效覆盖缓存、游标、候选和待办。授权内只要一个目标失效，涉及它的待执行组合整体停止。[工作区退出](../../../server/internal/modules/workspace/app/end_membership.go#L20)可联动邀请与各项目，也会因唯一管理员回滚。回滚时不得留下虚假撤销。本人退出操作成功后由会话页核对结果，失效连接不能拿回详情。
- 仅项目模式禁工作区管理、全员目录、工作区级成员/邀请、全区视图写、全区清空/标读、Webhook、工作区偏好和无项目草稿等不能安全切片的动作。只返回所选项目需要的最小工作区元数据。可限定的列表、进度、通知、附件和个人数据在查询前求交，不求交就关闭该分支。工作区级引导或新建项目需单独明确授权。
- **重连默认替换，新增须明说。** 连接由用户、issuer、client 和独立 connection ID 标识。只有一条旧连接时同意页默认“替换此连接”，对比旧、新工作区和增减动作；多条必须点选，不靠客户端自报名称猜。可另选“保留旧授权并新增”，明确显示仍有效的旧权限，并要求用户给连接起可区分的名称。对未证明支持多凭证隔离的宿主关闭新增选项。拒绝不改变旧连接；确认替换与旧 grant、AT、RT、待换授权码、审批、操作租约失效在同一事务，若客户端随后丢码需重连。代际更新用版本条件，竞争的后确认者须重看差异。旧计划不可续跑，旧引用在新凭证下无效。本人可在连接历史凭会话核对旧操作是否提交和脱敏时间，明细仍按当前权限裁剪，不能把新授权当作旧操作重试。引导授权也能通过本人页面查核创建结果。
- `tools/list` 按当前授权、角色与项目级可用分支投影工具，不能靠扫描某个隐藏对象是否存在决定展示；多动作工具删除不可用枚举，隐藏禁止的敏感参数。对创作者、作者等行级条件，只提示“取决于目标”。`get_context` 可按具体项目或工作项解释可做动作。列表缓存或复制旧调用都不构成许可。调用时解析所有源、目标、父对象、成员、引用和附件，二次按真实对象裁决；跨工作区拒绝，跨项目只在原用例支持且两端均获授权时允许。
- 在 [Authorizer](../../../server/internal/modules/access/app/authorizer.go)、[ReadableProjects](../../../server/internal/modules/access/app/readable.go) 以及独立的 [Visible 查询入口](../../../server/internal/modules/issue/app/search_issues.go#L51) 落实范围。候选检索先缩小可选项目集合，保留每个 `OwnOnly`，再做匹配、分页、总数、分组、聚合、关系和建议。不能只过滤最后一页。[精确编号](tool-catalog.md#31-查准查全查最新)先走原工作区解析，对唯一对象再检查权限及输入项目键的规范大写与存储键逐字一致。直读、写和编号链接同判，近似、缺失及授权外统一未命中，不能因隐藏项目出现而改变提示。稳定 ref 核对原绑定。近似候选只从另行发起的授权内搜索取得。按 ID 的路径在模块内反查真实父级，不让传入“合法项目 A + 对象 B”越界。通知旧快照、历史版本、自由文本引用、签名链接和日志分别做投影，不展开外域内容。原本可读的用户正文可能提及其他项目，不能承诺自动识别和抹除自然语言中的所有秘密。
- **预览不应充当隐藏数据探针。** 先按授权类型和能力边界判断影响是否有可能越界，不能先查到不可见对象再决定是否给预览。无法证明影响集合始终可见的授权类别，对该分支一律不提供预览或执行。例如仅选项目时，如果删除子树可能同时清除外项目关系，则统一关闭该删除分支，与当前有无外部关系无关；OwnOnly 看不全项目时不提供全项目操作。只有确证能完整判定的类别才显示真实差异。不能对隐藏依赖做可区分的错误、数量、耗时提示或“换权限试试”。UI 允许但当前委托不能覆盖的能力登记为额外限制。
- 对工作区级变动、删除、移交、关系与外发，必须覆盖所有被显式改变的资源。若固有级联越出授权边界，不能静默截断业务效果，拒绝并引导本人去 UI。正常通知与已配置的事件订阅遵循原有接收者规则，同意页要说明。

### 3.3 角色语义以现有服务为准

[shared.Role](../../../server/internal/shared/authorize.go)、[83 条规则](../../../server/internal/modules/access/domain/rules.go)、[Decide](../../../server/internal/modules/access/domain/decide.go#L77) 分别定义工作区和项目的 Admin 20、Member 15、Guest 5。按集合判，不做数值大小猜测。没有全站超级管理员业务身份；主机 CLI 权限不能签发成 OAuth 角色。表中“项目管理员”特指工作区非管理员但已在该项目担任管理员，工作区管理员栏默认已加入目标项目且无访客过滤。

| 动作示例 | 工作区管理员 | 项目管理员 | 普通项目成员 | 项目访客 |
|---|---|---|---|---|
| 读工作项、评论、提交收集箱 | 依可见性/开关 | 同左 | 同左 | 可见项，可能仅本人创建 |
| 普通建单、调整迭代 | 可 | 可 | 可 | 不可 |
| 删除工作项、迭代或模块 | 可 | 可 | 仅本人创建等条件 | 不可 |
| 编辑他人评论、修改他人保存视图 | 不可 | 不可 | 不可 | 不可 |
| 分诊、状态标签、项目配置 | 可 | 可 | 不可 | 不可 |
| 项目成员管理 | 有相对限制 | 有相对限制 | 不可 | 不可 |
| 工作区邀请、成员管理、Webhook | 可 | 不可 | 不可 | 不可 |

表只解释典型组合。工作区成员可创建项目，访客不可。工作区管理员可见全部项目，未加入仍不能改项目内工作项。已加入者按原规则获得管理能力；即便是工作区管理员，若项目角色是访客且 `guest_view_all_features=false`，`OwnOnly` 仍生效。普通工作区成员能看公开项目概览，不能据此读取内部工作项。项目管理员改成员角色不能改自己、同级或提为同级，新增和移除另有[各自规则](../../../server/internal/modules/project/domain/membership.go#L44)。MCP 禁止自动移除再添加。对已有结束记录的添加，模块锁内查旧角色。仍走原添加检查，若角色改变还需 M.set_role、[CheckRoleChange](../../../server/internal/modules/project/domain/membership.go#L41) 和对应 UI 可达条件。跨键、跨连接、跨调用者仍查目标的旧关系。首次添加和同角色恢复只按原添加授权与限制。此处额外收窄不改变 REST。唯一管理员、功能开关、归档、已有状态、对象作者仍由模块裁决。

UI 对等以用户确实可执行的业务动作和字段为边界。[前端现有对照测试](../../../web/apps/web/core/store/user/access-rules.test.ts) 还存在未对照项。若真实 UI 与服务端不一致，先保守关闭有差异的工具分支，记录复现和修复任务；需要共享的约束落回业务用例，前端用该事实决定展示，绝不在 MCP 抄一份 TS 规则。UI 暂时没加载、按钮位置、样式或浏览器窗口尺寸都不是权限判据。

### 3.4 按界面可达性收窄

代码事实分为三层。先用 [Decide](../../../server/internal/modules/access/domain/decide.go#L77) 取有效角色和可见性，再经应用用例处理作者、状态、开关、锁和级联，最后以同一账号可经页面、深链或合法交互完成的行为作为委托上限。页面可见并不会放宽服务端。UI 差异规则优先放进原模块提供的共享能力判断，前端和适配器共同消费，不能独立维护一张 MCP 角色表。需要保留的 REST 宽行为单列为兼容差异。

| 易错分支及依据 | 本轮决定 |
|---|---|
| [收集箱列表](../../../web/apps/web/core/components/intake/use-intake-list.ts#L43)、[操作菜单](../../../web/apps/web/core/components/intake/content/header/intake-actions.ts#L87)、[删除契约](../../../api/modules/issue.yaml#L1196) | 关闭时不列，归档只读。界面只在启用、未归档、有效状态 pending/snoozed 且具备相应能力时给删除或分诊。REST 的 accepted 删除仅清记录，其他状态可能删整棵树。MCP 不开放 accepted/declined/duplicate 删除。批准到执行之间状态改变即作废，不能改走普通删单 |
| [规划页](../../../web/apps/web/core/hooks/use-planning-reads.ts#L20)、[写锁](../../../server/internal/modules/planning/app/lock.go#L136) | 项目归档不读此页。功能关闭时不列活动计划，但有项目身份仍可按已知引用看详情、进度及可达归档页。不能用侧栏缺项推断访客完全无权。OwnOnly 禁规划写、禁全员冻结快照，个人偏好另判 |
| [前端权限计算](../../../web/apps/web/core/store/user/permissions.store.ts#L166)、[视图规则](../../../server/internal/modules/access/domain/rules.go#L229) | 项目访客与工作区访客分开判。保存视图只允许所有者改，删除按所有者或相应管理者判。工作区访客仅有四个默认视图，无收藏，最近访问仍单独校验。可读视图不保证可读其中每一项 |
| [尚无逐条比对的 11 项](../../../web/apps/web/core/store/user/access-rules.test.ts#L396) | 标签删除、项目归档、项目成员修改和移除、状态创建和删除及设默认、项目视图删除、Webhook 写、邀请删除与修改。P1 每项补实际页面入口、拒绝场景、字段与锁内判据。不能凭前端测试通过就登记为对等 |

**[人员候选按用途查询](../../../server/internal/bootstrap/mcp_people.go)。** [项目成员列表](../../../server/internal/modules/project/app/list_members.go#L22)只给有效成员关系，未开读事务，不能直接解决中文同名。[工作区成员列表](../../../api/modules/workspace.yaml#L141)含失效成员，访客邮箱受限。按 project_member.list、项目范围与用途先取允许的有效账户，再经 [PublicProfiles 端口](../../../server/internal/modules/workspace/app/list_members.go#L82)仅补这批人的界面可见名称，保持同一受限快照并在返回前复核。禁止把全区通讯录、头像签名或邮箱当消歧信息。`assign` 按[实际项目角色](../../../server/internal/modules/issue/domain/issue.go#L214)仅 Admin/Member，工作区管理员若在项目中是访客，`me` 也不能被指派。`mention` 按提及规则，`existing_member` 只查已有有效成员。`add_to_project` 另走独立授权的工作区目录，要求整区与 M，只给有资格且未加入该项目的有效成员。`project_lead` 在新建项目前以工作区为范围，不收 project，需整区目录和 J，选择他人还要明确允许建项授予管理权。候选和最终写入都要按当时资格复核。

### 3.5 组合工具必须按实际效果授权

拟由模块提供同一套“计算有效动作、锁内复算、执行、生成事实”接口，登记表引用它。下表点号后缀用于说明授予的业务分支，均非新 OAuth scope 或现有 Go action。调用者必须有入口及其实际业务动作授权。无需把内部用例另行发布成工具，但封装不能补齐未授权的业务动作。`next` 和续办也不能拓展原动作集合。

| 入口 | 必须展开检查 | 缺项或漂移时 |
|---|---|---|
| create_issue、submit_intake、update_issue | W 对应动作、项目默认指派或显式指派、状态、父级和计划字段分开。维护任务的 cycle/modules 属 W 排期，维护迭代、模块本体属 P。留言与显式提及另加 D，文件按 F 校验。新指派的原生自动订阅属于已披露的固有效果，不等于允许独立替人关注 | 整个请求先拒绝。即使 Schema 已删 comment 字段，也要拒绝旧客户端夹带它。模型若只传了一部分意图，服务端无法推断遗漏，盲测单独判错 |
| batch_update_issues、split_issue、triage_intake、start_project | 外层批量、拆分、T 或 J 各自获批。新子项逐个 W.create，挂入按原父子命令。受理后再指派需 W.update 与指派字段。建项目时指定其他负责人需 M 对应授权、目录权限和高风险验证，状态或标签需 J 工作流，首批任务按 W 逐项展开 | 不得借包装绕过 create/update 的限制。可预知问题零写。若前一步已提交，保留真实结果并停止依赖步骤 |
| manage_drafts.publish | B.publish 与 W.create，并从[锁定的存储载荷](../../../server/internal/modules/issue/app/publish_draft.go#L22)展开实际字段、指派、父级、排期、提及及附件移动。转文件需明确 F.transfer 授权。发布固有的消费草稿在批准页单列，独立删除走 B.delete + 草稿类 X，并按下行核对文件 | 任何缺权、修订或文件变化都不能发布。不得丢掉字段后发布。跨项目改草稿需同时核对旧、新宿主和文件 |
| 改草稿项目、删除宿主和全部级联 | 在原生影响分析中按实际文件展开。跨项目迁移需两端资格与 F.transfer。删草稿、评论、投稿、工作项子树及其他宿主须有各自删除授权与对应 X，若[连带删除文件](../../../server/internal/modules/asset/adapter/postgres/queries/deletion.sql#L1)再加 F.delete 和文件类 X。能证明不影响文件时不额外要求文件权限 | 不能安全判断或展示文件影响的权限类别一律关闭相关分支，不能按有无隐藏行分别答复。能核对时冻结文件集合与版本，锁内增删或修订漂移整步拒绝。P4 可仅授权宿主级联，P5 独立操作需另授 |
| update_notifications.explicit_all | N 写、整区、明确 read 和目标栏，先审批再由本人页面交接。每批重核原范围、有效资格，冻结截止时间。回执按操作、栏、批次唯一，与标读同事务 | 任一批失权或失败停止。跳锁未处理与已提交分别核对。禁止用全局未读增减推算本单效果或重放整栏 |
| manage_members.add | 整区 M.add、目标项目及真实工作区成员资格，复用 [CheckTargets 与旧关系查询](../../../server/internal/modules/project/app/add_members.go#L60)。恢复且角色变化再走 M.set_role 和旧角色校验 | 预览到执行之间旧关系、角色变化须重新核对。不得凭新键或另一条连接规避 |
| relate_issues、跨项目引用 | [建立](../../../server/internal/modules/issue/app/create_relations.go#L45)源 update、目标 read。[删除](../../../server/internal/modules/issue/app/delete_relation.go#L34)保留原生任一端可改规则，委托另要求两端均可见、关系操作覆盖两端，删除另加 X | 无法覆盖另一端则整个关系不可操作，不能把原生“或”当委托“或”，也不强制双方都可更新 |
| inspect_webhook、manage_webhook | H 读、管理、测试独立。仅[有效修改](../../../server/internal/modules/webhook/app/update_webhook.go#L23)或[轮换密钥](../../../server/internal/modules/webhook/app/regenerate_secret.go#L26)才在相应变更中接管所有权。测试会外发，不能因可读就允许。[重新启用](../../../api/modules/webhook.yaml#L110)会清空连续失败等标记，启停与事件开关独立，变更需近期本人验证 | [投递日志](../../../server/internal/modules/webhook/app/list_deliveries.go#L25)逐行按投递当时的 owner 过滤，现任不能看前任记录。批准页解释已排队事件可能受新配置影响 |

**分清执行主体。** [事件发布](../../../server/internal/bootstrap/events.go#L113)沿用事务上下文。[通知分发](../../../server/internal/modules/notification/app/fanout.go#L95)按收件人重判，[Webhook 投递](../../../server/internal/modules/webhook/app/drain_attempt.go#L90)按出队时配置和所有者重新授权及渲染。委托限制只绑定请求执行者及其直接命令、级联和结果；不能用全局 context 过滤器替换收件人或后台主体，也不能把令牌带进任务队列。跨事件只传必要的审计关联，禁止 MCP 重发原事件。

## 4. 凭证、数据和运行治理

**状态边界。** [Actor](../../../server/internal/shared/actor.go) 在 SessionID、APITokenID、GrantID 中恰好设置一个。[CheckCaller](../../../server/internal/modules/identity/app/credential_lock.go) 拒绝将 GrantID 当作会话。委托写入必须携带身份模块生成的 CommandContext 并匹配同一主体，仅有 GrantID 不足以执行命令。沿所有凭证分支检查速率桶、锁内复核、审计、文件读和失效处理。不能造临时 PAT、代填 session ID、把 MCP 令牌转发给 REST 或让现有 JWT/PAT 在 MCP 生效。

[凭证复核](../../../server/internal/modules/identity/app/exchange.go)在实际消费时核对有效期。无锁读取在重新取得项目权限后再查一次授权，校验主体、客户端、连接、版本、资源与期限。输出前[比对本次权限](../../../server/internal/bootstrap/mcp_dispatch.go)，撤销、替换或权限收窄时丢弃原结果。最后一次复核之后的变更由后续请求处理。

[写入保护](../../../server/internal/bootstrap/mcp_guard.go)把审批会话、浏览器代次与授权的临时查询错误和确实失效分开处理。暂时无法复核时阻止本次写入，保留已提交步骤和待核实的计划。此时只允许查询原回执，不能根据未知结果重新提交。恢复后由原连接用现有权限和审批重新核对，按回执与用户意图决定是否继续。确认失效仍阻止执行。

| 所有者与记录 | 关键绑定与生命周期 |
|---|---|
| identity · clients、interactions | 客户端 ID、身份方式、回调、允许预设、元数据摘要、禁用状态；交互摘要、一次性随机数、账号与会话、过期和消费时间 |
| identity · 浏览器交互 | 仅定位摘要、用户、会话与单调代次，覆盖所绑定的交互和未消费批准有效期。过期或缺行按失效处理，不复用旧值 |
| workspace · 权限保护行 | 按工作区 ID、账号 ID 唯一，按需初始化，关系结束和恢复不重建。仅作锁定，资格仍由原生模块判断 |
| identity · grants、grant_targets | user、client、resource、协议 scope、能力与动作快照、逐目标 ID、成员代次、行级上限、未来项目只读选项、版本、同意时间、到期与撤销。重新同意创建新版本，过期令牌不可引用新权限 |
| identity · codes、access_tokens、refresh_families、refresh_tokens | 分类型高熵不透明令牌只存单向摘要，唯一索引。记录 grant 版本、绑定、有效期、消费/替换/撤销和家族，用原子条件更新处理竞争。建议 AT 10 分钟，持续访问明确同意后 RT 闲置 7 天、绝对 30 天，非持续授权至 AT 过期，客户端申明 refresh_token 也不保证获发 |
| mcp · plans、operations、steps | 仅本模块的批准、受保护参数和执行回执。跨模块用 bootstrap 注入事务内端口。申请、批准、拒绝、失效、执行中、已结算按状态转移，唯一键和租约见[主文档](M9-design.md) |
| audit · delegation_events、tool_calls | 授权与撤销事件、工具及步骤结果，区分客户端和具体授权，默认本人可见。日志与回执独立 |

- 连接设置页只接受本人的有效 session，列应用来源、工作区和项目、权限差异、最近一次访问、到期、明确的断开按钮；给出最近一次调用的动作与结果。高风险批准规则见[主文 3.2](M9-design.md#32-组合预览确认与可靠重试)。发起同意、批准和表单提交分离，拒绝按钮与同意同等可见。审批摘要必须以服务端规范化事实展示，禁从模型收到 HTML 或回调地址。
- 每次受保护调用查有效性、账号、目标和 grant 版本。访问令牌只在授权资源有效。刷新仅在原范围内轮换，客户端单飞，已消费 RT 再用则整族和关联 AT 作废，要求重新登录授权；换码重放拒绝并撤销相关已发凭证。客户端禁用、用户撤销、账号停用、改密、管理员重置或变更登录邮箱使相关授权及计划失效，重新激活不复活。[现有改邮箱命令](../../../server/internal/modules/identity/app/set_email.go#L40)撤会话、保留 PAT，上述 OAuth 失效为拟新增策略。普通登出或会话过期使绑定该会话的待批准交互和未消费批准失效，持续连接在授权页和退出页明确提示，可单独断开。按 [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009.html) 撤销，不能由其他客户端撤销；“断开连接”在事务内撤全 grant。
- **提交顺序。** 仅锁 grant 挡不住[单独调整工作区角色](../../../server/internal/modules/workspace/app/update_member.go#L82)。在写闸及原业务必要锁之后，统一按工作区 ID、账号 ID 升序取 workspace 独立权限保护行，再依次保护浏览器交互代次、grant、操作租约与回执，只取相关项。普通委托对资格行取共享锁，任何入口的角色变化或关系终止对受影响账号取排他锁。同一行兼有两种需要时直接取排他。只改角色也必须参加。撤销或替换与 grant 共享复核互斥。只读不进入该写锁链。
- **提交判据。** 所有必要保护持有至提交，获锁后用能看见已提交变动的新语句重读原生角色、有效性、成员代次、授权版本、审批及影响范围。旧快照不可作证。发生序列化冲突则整步回滚并重新核对。降权或撤销先提交，旧资格不能产生业务写或事件。业务先提交则保留回执，后续步骤按新资格处理。拿到后段锁不得回头等业务锁。P1 逐路径列锁序，无法安全接入时先关闭该分支。读取维持受限快照，敏感结果出站前复核；撤销即时封锁，不等待异步清理。
- [现有调用审计](../../../api/modules/audit.yaml) 面向 REST 已认证写，有损且有凭证类型限制。MCP 读写都是 POST，按业务记录 request ID、client、user、grant、tool、分支、资源引用、所需组、结果、错误、步骤和耗时。绝不存密钥、码、Bearer、签名、邀请 token、原始提示、参数、正文、完整回调和响应。高风险批准与写回执在原事务内持久化，统计失败可报警，不能无批准执行。保留期建议跟现有 30 天配置，用户在设置中按应用查看授权和时间线。
- 服务入口显式配置请求大小、超时、连接数和限速；先做 IP/无效认证限流，再限制 client、grant、用户和写目标。一次批量按实际子步骤计费并限制扇出。沿用 15 秒请求预算，首版独立写入上限按[批量边界](M9-design.md#32-组合预览确认与可靠重试)计算，原生集合操作单独估算、读聚合限并行 3、排队不持数据库连接，耗尽预算返回可恢复进度。文件不通过 JSON-RPC 传大包。监测 OAuth 失败、异常刷新、拒绝、调用耗时、部分成功、重复写和未知结果。
- 迁移按现有 goose、sqlc 和运行时授权脚本登记，索引覆盖 token 摘要、授权用户与 client、过期清理、操作幂等键。复用现有作业设施清理，关闭功能时仍可撤销、禁签发、禁调用。回滚先关闭入口和撤销活动凭据，再按迁移手册处理，保留安全审计。备份恢复不能让旧授权复活，恢复开放前失效所有已恢复交互和委托、审批及租约并核对外发任务。

### 4.1 P7 验证的运行限额

- [入口](../../../server/internal/bootstrap/mcp_protocol_budget.go)按 IP 先限流。无凭证发现只返回挑战。带凭证的请求预留一次失败配额，通过认证后释放。认证后的请求按用户、客户端、授权、连接组合扣费。耗尽返回 429 和 `Retry-After`。MCP 与 REST 的桶独立。
- [每步准入](../../../server/internal/bootstrap/mcp_write_budget.go)另按用户、客户端、授权、连接及冻结计划中服务端解析的去重目标联合检查。两层均复用 [authenticated 配置](../../../server/configs/config.yaml)，默认每桶每分钟 1200，突发 200。不把多个目标拆成多次用户扣费。集合写对每个具名目标各扣一次，缺少具体目标时依次回落到项目、工作区。新建工作区及个人通知的目标按人区分。单进程联合扣费，任一桶不足则该组均不扣，不承诺跨副本共享限额。
- 实际尝试一次原生写才走第二层，包括本人交接中的批次。只读与重放不重复扣写额度。处理中耗尽时保留已提交事实，可续办的工具结果带 `rate_limited`、`retry_after_seconds` 和原引用的下一步。交接入口返回原生限流错误。续办重新核身份、权限、授权和影响范围。见 [候选实测](reviews/P7-performance.md)。
