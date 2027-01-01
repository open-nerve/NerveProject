# M9 / P2 委托授权与已连接应用评审

[专项进度](../M9-design.md#14-进度与裁定) · [规格](../specs/P2-oauth-connections.md) · [实施计划](../plans/P2-oauth-connections.md) · [P1 移交](../handoffs/P1-contracts-ports-identity.md)

2027-01-01 · `m9-mcp-oauth`。专项只在隔离库和模拟客户端验证。阶段入口为 P1 的 `79bf193a2` 和关键词阶段推进 `0a4d62925`。此前的登录、PAT 与角色矩阵为兼容性基线。

## 1. 边界与证据

P2 交付协议发现、本人登录与决断、凭证生命周期和权限复核。生产默认关闭，[生产目录](../../../../server/internal/bootstrap/oauth_release.go)没有候选工具。仅 [mcpfixture 独立构建](../../../../server/internal/bootstrap/oauth_fixture.go)为自动化测试提供 C.context、R.issue、W.update 三个候选，返回经授权的项目集合、可更新集合和限本人集合。高风险意图在 Go 测试内由单独的目标适配器提供。二者都不代表生产业务工具上线。

| 验收项 | 证据与失败判据 |
|---|---|
| P2-A1 发现与准入 | [发现、登记和独立报文](P2-discovery.md)覆盖双资源元数据、签发方、S256、iss、三类登记和开关。未核实的回调无跳转。L1 共用 `expectClientBinding` |
| P2-A2 本人同意 | [会话与交互](../../../../server/internal/modules/identity/app/interactions.go)、[真实 HTTP 边界](../../../../server/internal/bootstrap/oauth_browser_test.go)、[页面测试](P2-ui.md)。L2 共用 `expectConsentOutcome`。未知工作区与不可访问工作区同样拒绝，不能按提交的任意 UUID 建保护行 |
| P2-A3 多连接 | [连接版本](../../../../server/internal/modules/identity/app/connections.go)、[凭证事务](../../../../server/internal/modules/identity/app/exchange.go)、[交换与撤销竞争](../../../../server/internal/bootstrap/oauth_exchange_test.go)。L3 共用 `expectConnectionVersion`。客户端不能撤其他客户端连接，关闭入口后本人仍可断开 |
| P2-A4 角色与关系 | [逐目标代次和事务时序](P2-membership.md)。L4 共用 `expectTargetEpoch`。仅使用新语句重新读到的资格与已同意的上限交集，任一侧限定本人时不能扩大。工作区或项目成员关系一经终止，新加入不续接旧权限 |
| P2-A5 轮换与重放 | [客户端协议复测](P2-discovery.md#t5-真实事务和线级复核)。短码一次，刷新单次轮换。重放结果在撤销提交后返回。无持续访问时不发刷新令牌，首次换码将授权期限收至访问令牌到期 |
| P2-A6 安全与治理 | [产物隔离](P2-artifacts.md)、[真实运行角色](../../../../server/internal/bootstrap/oauth_protection_test.go)、[数据库约束](../../../../server/migrations/oauth_schema_test.go)、[迁移回退](../../../../server/migrations/roundtrip_test.go)、[分批清理](../../../../server/internal/modules/identity/adapter/postgres/delegation_cleanup_test.go)。停用客户端后重启不可恢复。原凭证验证仍独立 |

## 2. 深度复审与修复

### T1、T2 发现与持久化

- 先用合成标记复现失败现场泄漏，再隔离敏感 worker 和报告，最后才接真实测试凭证。候选上传目录仅含本轮核验过的白名单汇总，取消、损坏压缩包与缺失核验均关闭上传。[CI](../../../../.github/workflows/ci.yml)和[三浏览器清单检查](../../../../tools/browsers.mjs)覆盖默认项目与派生配置。
- 迁移从 00069 增至 00074。曾发现新增保护行未被旧清理夹具识别，修正约束清单和实际物理清理断言，保留对未知外键、丢失级联和列变化的反例。运行角色沿用[授权脚本](../../../../deploy/runtime-grants.sql)。过期清理在原任务内按批跳过已锁定记录，授权码与刷新摘要保留到家族无法再使用之后。
- 客户端登记只按请求重查存在恢复原配置后旧凭证复活的风险。增加[启动核对](../../../../server/internal/modules/identity/app/client_bindings.go)，仅在启用时对本签发方已撤除的登记执行永久撤销。因网络故障无法确认 CIMD 身份时拒绝本次请求。恢复备份的本地作废步骤见[运维说明](../../../../README.md#外部-agent-委托)，恢复演练交 P7。

### T3、T5 同意、换号与版本

- [六个本人操作](../../../../api/modules/identity.yaml)另列增量。原 169 项、153 项映射、16 项排除及 83 个动作键的分母保持。补齐了四个写操作等待锁超时的 `server_busy`、六个会话专用操作的 `forbidden` 及双端契约断言。GET 详情从只读查询生成绑定本次会话、浏览器、目标版本和截止时刻的防伪值，成功断开后不能再次生效。
- 校验来源前保留标准身份认证和问题响应。只有浏览器定位值不能认证，只有旧会话不能接回已绑定请求。注册和登录与定位代次一起提交。近期密码校验走原频控和密码校验器。证明换意图、跨会话或重复消费都不成立。审批及本人交接的后续接口只交付[契约样本与凭证矩阵](P2-handoff.md)。
- 首版只比较当前连接列表。新建再断开可能使列表再次相同。现按账号串行决断，并令同客户端其他已呈现的交互在创建、替换或本人断开时失效。原交互和意图摘要共同约束其证明，重新展示也不能复活。凭证重放、客户端停用与账号变更均保留最小事件。

### T4、T6 业务资格与并发

- [成员保护](P2-membership.md)覆盖已有行、首次使用、混合批次、角色降级与终止回滚。复审发现，若先插入缺少的后序键再等待已有前序键，另一个按序事务可能反向等待。修复后缺行批次严格按键创建并取得保护。
- 初稿实现把委托撤销放进通用会话撤销，导致停用账户时可能先锁授权再锁成员。现保留原生会话、PAT 和成员操作顺序，最后依序保护浏览器和授权，审计同事务写入。任何失败均回滚。按用户、目标、连接复核资格，出站读取使用 `RevalidateRead`，事务写使用 `Recheck`。调用前先取得原有业务锁和资格保护。
- 经生成或外部接入的混合主体不能被 REST 默认为会话。反例将有效委托标识与会话、PAT 或空凭证组合，原实现会返回会话键，修订后 [REST 认证器](../../../../server/internal/modules/identity/adapter/authn/authenticator.go)仅接受一个合法原生凭证。后台按人重判的入口不变。
- 委托写入的真实工作项命令留到 P4。本阶段的提交交错以单事务写入唯一事实作为验证。授权先撤则零写，业务先持共享保护则撤销等它提交，已提交事实保留。后续业务和读结果都必须重新核对。

### T7、T8 界面和配对

- [页面细节](P2-ui.md)包括零工作区、未完成引导、登录返回、窄屏、键盘、切号和卸载恢复。页面分别显示当初批准的范围及此时仍可用的目标与操作，失效连接仍能断开。WebKit 在本机 HTTP 回环拒收 Secure Cookie，只有私有 WebKit 项目使用临时 HTTPS 反向代理。
- [差异清单](../../plane-diff.md) · [前端改动清单](../../frontend-changes.md) · [页面清单](../../web-pages.md) · [配对断言](../../../../e2e/fixtures/assert/connections.ts) · [四对故事](../../../../e2e/stories/mcp/)。
- 补齐各版本后立即调整 [parity](../../../../tools/parity.json)。M9 总分母 27 个故事，L1–L4 四对完成，原有按期保留的 L5–L27 不提前消项。P2 尚未与任何真实外部 Agent 连接。


## 3. 验收与交接

- `make gen-check`、`make lint-go`、`make lint-api`、`make lint-web` 和 `make knip` 通过。核对两端生成物、SQL、配置、翻译和导入规则。`node tools/parity.mjs` 与 `node tools/keywords.mjs` 均通过，P2 入口到退出没有放宽旧故事或第三方登录规则。
- `go -C server test ./internal/modules/identity/... ./internal/modules/audit/... ./internal/bootstrap -run 'OAuth|Credential|Revoke|Reset|SetEmail' -count=1` 通过。`go -C server test ./migrations ./internal/archtest` 通过，涵盖真实测试库的升级和回退。
- `go -C server test -race ./internal/bootstrap -run '^(TestOAuth|TestProtocol)' -count=2` 对应的竞态二进制连续两轮各 29 组通过。首次管理页仅发定位 Cookie 时，登录需先用 `RegisterBrowser` 创建或保护这行，再执行 `BindBrowser`。原断言等待第二条语句，两轮均失败。修订后直接观察第一条语句在 PostgreSQL 等待同一持锁者，仍核对释放后登录成功、旧证明被拒和授权码总数为一。
- 首次 `make e2e` 收到 861 项，通过 854 项。五个协作页面遇到本机网络切换或响应超时，独立安排复测以排除其他测试容器的网卡变化。另两项分别为巡检漏列两条新路由及 L3 新的连接断言先于新夹具构建。已补巡检并用最新服务及夹具重新构建。首轮产物核验通过，错误详情不进入上传白名单。
- 首轮 `make -j3 test` 还查出六个管理操作缺少权限矩阵中的拒绝证据。身份模块按本人账户决策，无法用项目角色格子表达。按原有[矩阵登记](../../../../server/internal/bootstrap/permission_matrix_exempt_test.go)机制逐操作指向 [TestOAuthManagementRequiresSession](../../../../server/internal/bootstrap/oauth_browser_test.go)，增加双向检查，每项实际验证有效 PAT 得到 403 且问题码为 `forbidden`。该用例及矩阵完整性复测通过。
- `playwright.browsers.config.ts` 的 `mcp-webkit` 和 `mcp-firefox` 各通过四个页面。分别扫描报告并重建上传目录，两轮均通过。
- 首次修复后的全量 `make -j3 test` 通过。969 个 bootstrap 顶层测试按 243、341、385 分路，非 bootstrap 包与工具包同跑。重建后默认私有项目 L1–L4 的两个入口 8/8 通过，六项旧失败连同全站完整巡检和两项产物自测 11/11 通过。所有复测独立执行 `tools/mcp-artifacts.mjs`，均成功构造白名单。此处计数为首轮全量加逐项复测。
- 前端大套件首次完成时发现 [RootStore](../../../../web/apps/web/core/store/root.store.test.ts) 新增服务未登记。补换号断言，旧服务不能再读、决断或断开，网络请求数不变。其他旧页面失败与公共包产物重建重叠。错开构建后五文件 45 项通过。

### 追加独立复审

1. 新授权在用户已登出、会话过期或被清理后发起。[回归测试](../../../../server/internal/bootstrap/oauth_protection_test.go)三种情况原先均在重新登录后返回 403。现在创建交互时先取得浏览器行，用新语句判断原会话。只有新请求预留下一次登录代次，浏览器绑定不提前解除。新会话可以展示新请求，无法接管之前已展示或尚未展示的请求。换号、原登录刷新和失效凭据均复测。
2. [真实登出交错](../../../../server/internal/bootstrap/oauth_logout_race_test.go)在授权已过最后一次会话复读、等待待决行时发起 HTTP 登出。原版可先登出后发码。修复后本人操作在账号锁后、资格及浏览器保护前，对本会话取得共享锁，持至事务结束。验证 EndSession 真实等待，授权只提交一份，登出返回 204。反向以登出先提交、旧令牌不可决断验证。P4 批准和本人交接必须采用相同会话保护。
3. 两个已有连接的名字要能区分。原版新增会查重，替换却允许把 Office 换成另一条连接 Travel 的名称。先复现页面按钮可用及 [L3 API](../../../../e2e/stories/mcp/l3-connection-control-api.spec.ts) 未拒绝，后对当前账号、同一客户端的其他连接同时检查。替换目标可保留原名，冲突时界面有中英文提示，服务器在作废旧版本前拒绝。L3 核对两份版本和原访问令牌都仍可用。

### 最终复验

- 两项登出回归加入后再跑 `make -j3 test`，971 个 bootstrap 测试分为 243、342、386 项，三个分片及其余包全部通过。再跑 `go -C server test -race ./internal/bootstrap -run '^(TestOAuth|TestProtocol)' -count=2`，31 组共 62 次通过，无竞态。`make gen-check` 和 `make lint-go` 复测通过。
- `make test-web` 全量 18 个任务成功，重名修改与整轮运行有重叠，另以最终版本 62 条定向断言和前端静态检查复查。[页面证据](P2-ui.md)记录两次测试范围。
- 最终同时重建前端、普通程序和测试程序。`mcp` 默认项目 8/8，`mcp-chromium`、`mcp-firefox`、`mcp-webkit` 三项目 12/12，均通过上传前检查。L1–L4 的 API 断言数依次为 102、82、124、116，每个引擎的页面断言数为 80、81、86、57。
- P2-A1 至 P2-A6 通过，生产可用业务工具数为零。允许进入 P3。[读取](../handoffs/P2-oauth-connections-reads.md)、[写入和本人批准](../handoffs/P2-oauth-connections-writes.md)、[治理](../handoffs/P2-oauth-connections-governance.md)分别交接。未重置原库，未注册或试用真实 Agent。
