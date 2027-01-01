# M9 / P2 实施计划 · 委托授权与已连接应用

**阶段结论**　[验收记录](../reviews/P2-oauth-connections-review.md) · 0 个线上工具，允许进入 P3

> **给执行者**　按 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 逐 Task 实施，用勾选框记录步骤。先读本阶段规格及 P1 交付记录。以下均为计划。

**Goal**　用户从一个地址进入可信同意流程，能够拒绝、授权、区分与断开连接。自动化客户端证明从挑战到凭证失效的完整链路。

**Architecture**　identity 持有授权事务与凭证，workspace 和 project 各自维护成员代次。bootstrap 注入 P1 的目标授权端口和审计，浏览器复用登录、会话与生成客户端。资源验证先用隔离请求验证，P3 再挂业务工具。

**Tech Stack**　Go、PostgreSQL、goose、sqlc、River、OpenAPI、React Router、TypeScript、Playwright，协议库以 P1 的兼容性和依赖审查结果为准。

**Spec**　[阶段规格](../specs/P2-oauth-connections.md) · [授权细则](../protocol-and-access.md) · [总设计](../M9-design.md)

## Global Constraints

- P1 契约、路由边界和锁序通过评审后进入。文件路径以仓库根为基准，下文 `identity/` 等模块短路径均在 `server/internal/modules/` 下。新增文件为拟定落点，生成物通过生成命令更新。
- 协议入口和本人管理接口各守自己的凭据边界。保留已有 REST 的会话与 PAT 行为。仅启用已完成的委托能力。所有凭据、授权码和完整 URL 在记录前脱敏。从 T1 起使用隔离产物规则，含故意失败和取消。不得在未隔离的 worker 先跑浏览器敏感样本。
- 交互和近期认证窗口均为 5 分钟，授权码 60 秒，访问令牌 10 分钟，持续访问刷新令牌闲置 7 天、绝对 30 天。虚拟时钟覆盖临界点。出网只用隔离模拟接收端，P2 不注册真实 Agent。
- 每个 Task 记录失败断言、最小实现后的通过结果、受影响旧测试和复查路径，按 Task 单独提交。在独立测试库执行升级、回滚与并发场景。

## Review Focus

1. 同浏览器换号、后退重提或旧会话晚到，服务端必须拒绝旧代次。新账号无工作区且未完成引导也能回到原请求（T3、T6、T7）。
2. 回调、issuer 或资源错配不发生错误跳转，CIMD 缓存失效后不能沿用不可信元数据（T1）。
3. 并发刷新触发重放时，失败响应不能回滚已做的家族撤销（T5）。
4. 角色变更和终止覆盖不同路径。只降工作区角色仍须与业务提交互斥。退出失败不误撤，恢复旧行不复权（T4、T6）。
5. 旧连接替换、撤销与授权复核竞争时禁止旧提交，敏感用例失败及取消不能把凭证送进 CI 产物（T1、T5、T6、T8）。

## Tasks

阶段入口先核对 P1 的依赖交付，推进 `tools/keywords.json` 的 phase 到 `M9/P2`。运行 `node tools/parity.mjs` 与 `node tools/keywords.mjs` 核对到期项。每补齐一个故事版本同步更新其 lacks，不能留到阶段末才改登记。

### T1 发现、挑战与客户端登记 · P2-A1、P2-A6

**路径**　`server/internal/bootstrap/app_serve.go`、`server/internal/platform/config/`、`identity/adapter/http/`、`server/internal/platform/outbound/`，新增 `server/internal/bootstrap/oauth_discovery_test.go`，复核 `asset_contract_test.go`、`reserved_test.go` 与 `contract_test.go`。测试隔离涉及 `e2e/playwright*.config.ts`、`e2e/fixtures/{test,own-world,db}.ts`、`.github/workflows/ci.yml`，新增 `e2e/selftests/mcp-artifacts.spec.ts` 和 `tools/mcp-artifacts.mjs`。

- [x] 审查 11。先用不含任何真实敏感值的私有子运行，模拟回调、邀请、密钥和正文各自的唯一虚构标记，触发失败、取消及同轮普通故事失败。只在本地检查实际报告、日志、压缩附件和候选上传目录，禁止上传。证明原始默认产物会留下标记。
- [x] 在 `make e2e` 默认配置下增加专属 `mcp` 项目，独占 `stories/mcp/`、worker、库和产物目录，普通项目排除该路径且保留原有忽略项。敏感项目从源头停用原始 trace、截图、整库附件和日志回显，断言异常、标准输出和报告按规格第 4 节允许字段生成。用 `pnpm --filter @nerve/e2e exec playwright test --list` 核对分配，T8 再验实际故事。
- [x] 复核 `e2e/playwright.browsers.config.ts` 等派生配置，三浏览器页面也走同等隔离，普通项目不重复采集。更新[只收集 chromium 项目的检查器](../../../../tools/browsers.mjs#L71)，按真实浏览器归并专属项目，纳入全部 M9 页面。用漏掉其中一个浏览器的配置反例证明检查仍能拒绝。
- [x] 将 CI 上传改为只取本轮检查通过的目录，取消、未执行或未完成检查不得上传。用 `pnpm --filter @nerve/e2e exec playwright test --project=selftests mcp-artifacts.spec.ts` 跑私有故障样本。正常脱敏证据应通过，实际产物和上传目录均无标记。向副本注入标记、构造嵌套 trace、损坏压缩包或中断检查均须阻断上传。之后才允许首条敏感故事运行。

- [x] 审查 03。用独立 HTTP 请求断言 401 挑战、资源元数据两个地址、授权元数据和开关状态。`code_challenge_methods_supported` 仅有 `S256`，`authorization_response_iss_parameter_supported=true`。记录缺路由时的错误响应，补错误 Host、错误方法、尾斜杠和 HTML 兜底样本。
- [x] 以配置的规范地址建立资源与签发方，增设协议专用入口。校验预注册、CIMD、受限 DCR 各自可用的认证方式与回调，动态登记持久化在 T2 接入。CIMD 复用既有出站限制，禁止转向、私网与超预算响应。
- [x] 让模拟来源改变元数据、返回不同 client_id、改变回调路径或解析到禁止地址。核对未发码、未向未验证回调跳转，DCR 关闭时无声明。单独证明本机应用动态端口例外不扩到其他主机和路径。

### T2 持久化、运行角色与时钟 · P2-A5、P2-A6

**路径**　`server/migrations/sql/`、`server/sqlc.yaml`、`deploy/runtime-grants.sql`、`identity/adapter/postgres/queries/`、`audit/adapter/postgres/queries/`，新增 `server/migrations/oauth_schema_test.go`。

- [x] 先用迁移测试规定客户端与交互、授权与逐目标上限、码和两种令牌、刷新家族、最小审计事件的唯一性、到期和删除依赖。验证客户端标识与连接 ID 互不替代。
- [x] 给 identity 交互记录加浏览器定位摘要、当前账号、会话及代次，绑定待办和近期证明。给 workspace 权限保护行建立工作区 ID 与账号 ID 的唯一键，测试并发首次取用仍只建立一行，结束成员关系、恢复同一行均沿用原保护行。校验过期清理不误删仍被引用的绑定或在用保护行。
- [x] 按所属模块分别写迁移、运行角色授权、sqlc 读写和条件更新。一次消费通过受影响行数判定。建立授权版本、主体和到期索引，明文凭证不入库。将 T1 的持久化客户端接上。
- [x] 验证空库安装、旧库升级、回滚后再升级、真实运行角色读写和按批清理。模拟清理未运行时凭证已过期。执行 `make gen-go` 和 `cd server && go test ./migrations ./internal/archtest`，留存权限与删除图检查结果。

### T3 交互与用户决断 · P2-A2

**路径**　`api/openapi.yaml`、`api/modules/identity.yaml`、`identity/app/{login,register}.go`、`identity/adapter/http/auth.go`、`identity/adapter/argon2/`，新增 `identity/app/consent_test.go` 与 `server/internal/bootstrap/oauth_browser_test.go`。

- [x] 先写本人管理接口契约和交互状态测试。覆盖未登录、恢复会话、交互过期、用户拒绝、会话不匹配、伪造回调、重复提交与非会话凭证。
- [x] 审查 09。登记 `POST /api/v0/me/approvals/{id}/handoff` 的绑定口径、仅限本人会话的凭证矩阵、禁缓存及丢响应后的核对方式。P2 只交付契约样本，不挂未完成的业务路由。P4 交付基础，P5/P6 按分支登记实际 OpenAPI 和拒绝证据，保留原 REST 的 PAT 对照。
- [x] 审查 04。用两个浏览器、同浏览器两个标签测试成功登录或注册换号、失败回滚、旧 JWT 迟到、刷新、定位丢失、仅有 Cookie。换号先提交时旧标签不能发码或取得新代次，独立客户端也不能消费旧批准。P2 用证明消费夹具验证，P4 再用实际续办。
- [x] 由 identity 建立同源 Cookie 定位与服务端代次。首次未登录的待定请求在登录成功后绑定。换号在登录或注册成功事务中排他推进代次后才安装新会话。交互决断和消费按 T4、T6 锁序共享保护并验证绑定，失败回滚和独立浏览器均不误伤。普通刷新不能延长证明或接管待办。
- [x] 分离协议请求校验、绑定用户会话、读取服务器计算的范围和执行同意。对决断校验 Origin、单次防伪值、会话及当前权限，按 T4 的目标快照端口算出差异。只对已验证的回调发回结果。用 P1 独立报文检查成功、本人拒绝及可安全回调的其他错误均带 `iss`，与元数据 `issuer` 逐字一致，`state` 如有原样返回。错误发行方客户端停止换码。
- [x] 将近期认证复用到新增管理授权与 P4 审批基础。验证相同证明换意图、换账号、换会话或二次使用均失败。成功只产生一次授权和一个短码，拒绝不改变既有连接。执行 `make gen` 后核对生成差异。

### T4 目标上限与成员失效 · P2-A4

**路径**　`workspace/app/{update_member,end_membership,deactivate_memberships,reactivate_member}.go`、`project/app/{update_member,cascade,join_project,leave_project,remove_member}.go`、各自迁移和查询、`server/internal/bootstrap/app_modules.go`。新增 `workspace/adapter/postgres/queries/permission_guards.sql` 与 `server/internal/bootstrap/oauth_membership_test.go`。

- [x] 先以同一用户在两个项目分别为管理员和受限访客建组。构造工作区和项目成员原行再激活、角色升级、访客开关变化、管理员未加入、唯一管理员导致退出失败等样本。
- [x] 审查 01。把权限保护行的取锁放在原业务必要锁之后。workspace 提供端口，各入口角色变更或终止对受影响账号取排他保护。覆盖只降为工作区普通成员、降访客、项目改角色和批量级联。多目标按工作区 ID、账号 ID 升序去重，同键取最强模式。记录每个调用点，确保不会锁后再等前序业务锁。
- [x] 将成员代次变化放进原终止事务，按模块端口向 identity 提供工作区和项目有效关系、上限、代次。提交同意时与读取时都逐目标取交集，任一侧要求 OwnOnly 就保留。整区模式的未来项目只读和旧项目重新加入分别处理。
- [x] 用 T3 真决断替换目标夹具。验证退出成功旧引用失效，失败时邀请、成员与授权同回滚，未受影响项目和独立连接保持可用。抽去一次代次比较应使 R06 失败，恢复后通过。

### T5 换码、轮换、撤销与竞争 · P2-A3、P2-A5

**路径**　`identity/app/`、`identity/domain/`、`identity/adapter/postgres/`、`identity/adapter/http/`，新增 `identity/interleavings_oauth_test.go` 和 `server/internal/bootstrap/oauth_exchange_test.go`。

- [x] 审查 03。按 P1 独立样本核对 `code_challenge`、`code_challenge_method=S256` 加换码 `code_verifier` 的正例，以及只发缩写、缺方法、plain、重复关键字段和错 verifier。覆盖客户端认证、回调绑定、resource、时限、scope 缩小与未知参数。并发事务用同步点控制次序，分别验证两个请求消费同一码或同一刷新令牌。
- [x] 实现码的一次消费、刷新家族、重放处置与客户端撤销。重放导致的作废动作在事务提交后才回错误。用户断开撤整份授权。替换旧连接与新授权建立同事务，保留并新增须明确选择。
- [x] 中途重启后重试，核对同一码最多一次换发、并发轮换后无有效重放家族。验证访问令牌过期可按原范围续期、绝对期限不滑动、未同意持续访问无刷新令牌、客户端停用立即拒绝。

### T6 资源端复核、账户联动与审计 · P2-A3、P2-A4、P2-A6

**路径**　`server/internal/shared/actor.go`、`identity/app/credential_lock.go`、`identity/adapter/authn/`、`identity/app/{change_password,reset_password,set_email,deactivate,logout}.go`、`audit/app/`、`server/internal/bootstrap/transactions.go`。

- [x] 先建凭证与入口的正反矩阵。覆盖网页、PAT、OAuth、错误资源、无凭证、停用和后台主体。验证普通登出不误撤持续连接，所有关联高风险证明同时失效。
- [x] 在原业务锁后对依赖的资格按 T4 取共享保护，按需继续保护浏览器交互代次、授权版本，给 P4 留操作租约与回执位置。持锁到提交。获锁后以同事务新语句复核最新角色、授权及代次，验证旧快照和资格缓存无法放行。读出站在原快照之外独立复核，不进入写锁链。
- [x] 用真实数据库屏障验证 REST 把工作区管理员兼项目普通成员降为普通成员。降权先提交则该人在受控事务中的模拟删除他人项无写入、无事件。委托先到末次复核后暂停，降权不能在其提交前完成，已提交事实仅一份，后续动作立即失权。再测降权回滚、换号与旧证明消费的两种提交次序。P4 用真实命令复验。
- [x] 交替控制撤销先提交与业务先提交两种顺序。核对撤销后无新提交、已提交事实保留。记录最小授权事件，扫描测试日志、审计和错误响应不含秘密。禁用后仍可从本人管理页撤销。跑 `cd server && go test ./internal/modules/identity/... ./internal/modules/audit/... ./internal/bootstrap -run 'OAuth|Credential|Revoke|Reset|SetEmail'`。

### T7 同意页和已连接应用 · P2-A1 至 P2-A4、P2-A6

**路径**　`web/apps/web/app/routes/core.ts`、`web/apps/web/core/components/settings/profile/`、拟增 `web/apps/web/core/services/connection.service.ts`、`web/packages/i18n/src/locales/`、`web/apps/web/vite.config.ts`、`server/internal/platform/webui/`、`tools/keywords.json`。联查 `web/apps/web/core/layouts/wrappers/{authentication-wrapper.tsx,use-landing.ts}` 与 `web/apps/web/core/lib/auth/token-manager.ts`。

- [x] 先用路由和组件测试验证输入地址、登录返回、只读预选、应用来源、权限差异、拒绝按钮、键盘与焦点、空态和撤销结果。两页都模拟窄屏、浏览器刷新和切换账号后旧请求晚到。
- [x] 审查 10。以零工作区、未完成引导的账号，从同意页经登录或获准注册回到原短期请求。本人会话校验、受控回跳和过期处理保留，只为委托页解除已完成引导和工作区选择前提。覆盖同意、连接核对空态、非法站外路径及普通设置仍按旧门槛。将独立路由条件交 P4 审批及 P6 一次建区复用。
- [x] 接入生成类型与 `useSessionSWR`。新增或替换须明确显示旧连接去向、持续访问与未来项目。授权提交不在页面加载时自动触发，交互页面不加载第三方资源。仅为必要路由和文案调整关键词登记，第三方登录禁令继续生效。
- [x] 核对开发代理及内嵌 UI 的发现地址、CSP、来源策略和缓存。用 `make test-web`、`make lint-web`、`make knip` 验证中英文、类型和分层，连接管理及其服务不得保存令牌明文。

### T8 配对、回归与交接 · P2-A1 至 P2-A6

**路径**　`e2e/stories/mcp/`、`e2e/fixtures/assert/connections.ts`、`tools/parity.json`，拟写 `docs/v0/M9-mcp-oauth/reviews/P2-oauth-connections-review.md`。

- [x] 为 L1–L4 各写独立的 page 与 API 文件，使用可识别的故事标题。两个文件实际导入、调用规格第 4 节所列共同断言。页面经真实浏览器和模拟客户端回调，API 版经协议端点与会话管理接口，PAT 作拒绝样本。使用独立请求实现复核报文。
- [x] 核实 T1 的专属项目在默认运行中只收取一次各敏感文件，`node tools/browsers.mjs` 的页面分母确实含 M9。核对 T3 两个标签换号和 T7 无区登录返回的真实页面证据。复测故意失败、取消、同轮普通故事失败及上传前检查。报告只保留允许字段。
- [x] 配对成立后同步从 reasons 移除四项 `until M9/P3` 记录并登记 pairs。执行 `node tools/parity.mjs`、`make gen-check`、`make lint-go`、`make test`、`make e2e`。未配对或凭据泄漏时停止向 P3 推进。
- [x] 在评审记录逐项填入断言、时序、运行角色、审计脱敏和兼容性证据。同步差异及页面清单，交接 P3 的鉴权端口、P4 的事务末次复核和审批限制。协议客户端模拟结果只记自动验证。
