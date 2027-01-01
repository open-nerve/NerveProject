# M9 / P6 实施计划 · 管理工具和本人审计

> **给执行者**　使用 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans`，按 Task 顺序推进。下列步骤均未执行。进度回填 [M9 主文](../M9-design.md)。

**Goal**　补齐 8 个管理工具。让用户核对授权、批准和每次真实效果，让 P7 能从 27 个故事追到可重跑的证据。

**Architecture**　MCP 从 P1–P5 的注册表、授权、影响分析与步骤回执进入原模块。管理页面持有机密交接，审计模块记录经过筛选的事件。客户端不能选择执行主体。

**Tech Stack**　Go、PostgreSQL、goose、sqlc、OpenAPI、TypeScript、React、Playwright。

**Spec**　[P6 交付合同及 P6-A1 至 P6-A7](../specs/P6-admin-audit.md) · [权限和凭证](../protocol-and-access.md) · [工具目录](../tool-catalog.md)。

## Global Constraints

- 以下后端相对位置从 `server/internal/` 起，`modules/mcp/` 及 M9 新命名的文件是拟建或由前序阶段交付的路径。已有模块只经根与 bootstrap 装配。前置是 [P5](P5-planning-personal.md) 完成，所有测试仅用隔离资源。
- 每个 Task 先记录能失败的测试和具体原因，再做最小修改，复跑目标测试与相邻旧用例。每项独立留变更、运行命令、预期、实测、修复和脱敏证据，复核后按显式路径提交。不能用未执行的占位测试消除缺口。
- 20 个独立目标或业务步骤、审批计划 10 分钟、近期认证 5 分钟。涉及机密由本人在同源入口完成。旧凭证、缺批准、无权读取或无法界定级联时不输出细节。不得将业务操作包进跨用例大事务。
- 页面与原 API 共用同一组数据库断言，测试客户端对 MCP 做独立端到端比对。注册表、授权、审批、审计、错误和页面一起验证。不得在 P6 连接真实 Agent。

## Review Focus

1. 创建项目时添加负责人可能隐式增设管理员，修改已有项目负责人能否保持角色不变。T2、T3。
2. 归档任务仍可能占用状态，删除标签树会解除多项挂接。T3。
3. 退出被唯一管理员条件阻止时，已准备的成员终止、授权和邀请会不会只回滚一部分。T4、T5。
4. 邀请列表看似纯读也可能带领取 token。Webhook 轮换、更新和测试的接管效果各不相同。T5、T6。
5. 统计队列丢失、切号、撤销后查看历史以及断线恢复不能导致假成功、串号或重复执行。T7、T8。

## Tasks

### T1 逐分支冻结管理权限与审批条件

范围为 `modules/mcp/` 的工具登记、`modules/access/domain/rules.go` 的规则对照、`bootstrap/permission_matrix_*_test.go` 及 `web/apps/web/core/store/user/access-rules.test.ts`。输入为 P5 目录与授权上限，输出为 E 组按动作、字段、主体、目标、风险和可见结果编排的登记。

- [ ] 推进阶段到 M9/P6，核对 L1–L21 已配对，L22–L27 只剩截至 M9/P7 的临时理由。先跑 `node tools/parity.mjs`。前置缺口先退回责任阶段。
- [ ] 在拟增 `bootstrap/mcp_admin_matrix_test.go` 的 `TestMCPAdminMatrix` 建两个工作区、工作区管理员未入项目、项目管理员、成员和访客样本。加“仅 H 读出现 test”“项目范围可新增全区成员”“授权外目标仍可通过缓存调用”等必拒案例，先证未登记或错误放行能被发现。
- [ ] 建立 8 个工具的分支约束，先不公开未接通的分支。逐条标注受限字段、可信页面、X 及近期验证要求，复跑 `go -C server test ./internal/bootstrap -run TestMCPAdmin -count=1`。核对禁止枚举和危险参数同时从描述、Schema、next 中消失。对应 P6-A7。

### T2 项目创建和初始化

范围为 `modules/project/app/create_project.go`、`modules/project/app/update_project.go`、`modules/issue/app/`、`modules/mcp/app/` 与 `bootstrap/`。输入为已批准的确定性初始化步骤，输出为唯一新项目引用、每步结果及最小恢复状态。

- [ ] 写 L22 的两个反例。缺“授管理员”许可仍传 lead 时项目行数不变。创建成功、时区步骤失败时没有首批任务，批准期内恢复只有一个新项目。
- [ ] 复用创建事务，返回并绑定实际 ID，逐步执行设置、状态、标签和任务。预览与写入各核验目标时区、默认指派和字段能力。试同名项目、键冲突、重放、21 项及新项目无永久写权。
- [ ] 在 `e2e/fixtures/assert/mcp-admin.ts` 增加 `expectProjectSetup`，复用 `project.ts` 的项目、成员及状态断言，补项目数、订阅和事件计数。跑 `go -C server test ./internal/modules/project/... ./internal/modules/mcp/... -count=1`，对照 P6-A1、R05、R07。

### T3 项目管理和工作流

范围为 `modules/project/app/` 的 join、leave、archive、delete、update、state 和 label 用例，`modules/project/domain/membership.go` 与 MCP 管理编排。输出为针对单动作的影响和真实变更。

- [ ] 先测管理员未加入、公开项目可见、改项目负责人、批准后改键、删除含归档占用的状态、默认状态和组内唯一状态。增加标签父子及工作项挂接夹具，限定域不能拿到隐藏数量。
- [ ] 将两工具分支接回现有原子命令。确认退出与加入不会提升旧 grant。对照项目归档、标签删除、状态新增、删除与标默认的真实 UI 路径。原生角色和界面不一致时记录原因并收窄。
- [ ] 在 `expectProjectLifecycle` 验证项目角色、标签树、关联、状态组完整性及失败回滚。复跑项目测试和 `go -C server test ./internal/bootstrap -run 'TestMCPAdmin|TestPermissionMatrix' -count=1`。对应 P6-A2、R02、R08。

### T4 引导创建、工作区退出和删除

范围为 `modules/workspace/app/{create_workspace,leave_workspace,delete_workspace,end_membership}.go`、身份授权复核端口及 P2 同意页。输入为单独引导授权或指定工作区授权，二者不可互换。

- [ ] 先测引导授权列项目、借旧连接访问新建工作区、并发提交两次、唯一工作区管理员和项目唯一管理员退出。准备保留邀请和有效项目权限的回滚前快照。
- [ ] 接入四个动作。引导连接只给建区与最小核对。退出、删除后原事务使受影响授权失效。拒绝时比对成员、邀请和授权代次，成功后用原令牌读写都应失败。
- [ ] 用 `expectWorkspaceLifecycle` 复用 `workspace.ts` 的创建、成员终止和删除断言。跑 `go -C server test ./internal/modules/workspace/... ./internal/modules/identity/... -count=1`，记录级联与异步清理分界。对应 P6-A3、R06。

### T5 成员级联与邀请机密交接

范围为 `modules/project/app/{add_members,update_member,remove_member}.go`、`modules/workspace/app/` 的成员与邀请用例、`modules/mcp/` 投影及同源邀请交接页。

- [ ] 先区分账号 ID 与成员关系 ID，分别测同名、本人、同级、已退出、访客、跨域。新增工作区降级后的活跃与已结束项目关系断言。模拟一批邀请中含已加入用户，必须整批回滚。
- [ ] 接入 `manage_members` 和 `manage_invitations`。新增与改角色走各自规则，禁止自动组合绕过。邀请创建后将用户指向可信领取页面。用不同哨兵值分别扫描列表、创建和修改回包、错误、日志与报告，禁止泄露令牌。
- [ ] 用 `expectMembershipAndInvites` 核对成员及角色、邀请状态、有效期和实际写入数。复跑工作区、项目与 MCP 三模块测试，补已拒邀请改角色、缺 M 和批准后被移除的负例。对应 P6-A4、R06、R08。

### T6 Webhook 所有权、日志和本人接手

范围为 `modules/webhook/app/{update_webhook,regenerate_secret,ping,list_deliveries,drain_attempt}.go`、`bootstrap/webhook_*_test.go`、`web/apps/web/core/components/web-hooks/` 与批准页。

- [ ] 先测管理员 A 建立订阅，B 只读及测试不接管，B 传相同配置不接管，真实变化或轮换才接管。用已排队与已完成两批事件核对日志所有者。模拟投递关闭、测试合并与重复提交。
- [ ] 将读、管理、测试分开投影。地址只接受本人页面生成的受限引用，创建或轮换在原页面确认并提交。交接前后验授权、目的地和版本。不得复用原始机密返回体。
- [ ] `expectHookOwnership` 复用 `webhook.ts` 的订阅和日志读取。仅向隔离假接收器投递，观察重启清理失败标记与原出网限制。跑 `go -C server test ./internal/modules/webhook/... ./internal/bootstrap -run 'Test.*Webhook|TestMCPAdmin|Test.*Ping' -count=1`。对应 P6-A5、R10。

### T7 本人时间线与对账

范围为 `api/modules/audit.yaml`、`modules/audit/`、`modules/mcp/`、`server/migrations/sql/` 和 `web/apps/web/core/components/settings/profile/content/pages/`。页面复用 P2 连接详情与 M8 个人调用日志的会话隔离方式。

- [ ] 在本人会话接口契约先定分页、连接范围和允许字段。先测账号切换时旧响应晚到、撤销后查看、同账号不同连接、PAT 代查和管理员代查。模拟统计写入故障和业务已提交后断线。
- [ ] 衔接授权、工具与操作单事件，按本人、连接和时间索引取数。补清理任务、运行时数据库角色授权与边界测试。实现中英文页面、空态、超时、拒绝、重放和待核对提示。过期记录不得误报为“未执行”。
- [ ] 在 `expectConnectionHistory` 比对受限记录与独立提交回执。跑 `make gen-go`、`make gen-web`、`go -C server test ./internal/modules/audit/... ./internal/modules/mcp/... -count=1` 和 `make test-web`。查看生成差异、原 API 调用日志、应用日志和测试产物是否含哨兵。对应 P6-A6、R11。

### T8 交付三端证据并移除临时登记

- [ ] 在 `e2e/stories/mcp/` 分别写 L22–L27 的 `-page.spec.ts` 和 `-api.spec.ts` 两份文件。标题使用编号加 `(page)`、`(API)`，两份都直接导入并调用 T2–T7 的相应断言。第三份数据副本由独立 OAuth 测试客户端跑 MCP，核对相同业务断言与额外委托限制。L27 专验本人时间线和 MCP 回执的边界。
- [ ] 每一对通过后将 `tools/parity.json` 的临时理由换成 `mcp-admin:函数名` 对应的真实配对。运行 `node tools/parity.mjs`，检查 L1–L27 均成对，删掉暂缓理由。临时删掉一个断言调用验证检查能发现问题，恢复后再跑。不得推进阶段绕过失败。
- [ ] 运行 `make gen-check`、`make lint`、`make knip`、`make test`、`make test-web`、`make e2e`，确认测试名有命中、全部步骤通过。更新三份差异与页面文档，按 P6-A1–A7 写 `reviews/P6-admin-audit-review.md`，附 43 项目录差异和敏感材料检查结果。P7 只接收可复验的通过项和明确的阻断项，不将未执行项记为成功。
