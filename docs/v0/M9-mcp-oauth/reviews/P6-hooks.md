# M9 P6 管理授权、Webhook 与本人交接评审

覆盖 [P6 计划](../plans/P6-admin-audit.md) T1 的 H 分支、T4 的首次建区页面、T5 的邀请领取页面、T6 和 T8 的 L24、L26 及敏感产物检查。对照 [P6 规格](../specs/P6-admin-audit.md) 2.4–2.6、P6-A3–A5、R06–R11。全部样本在本机临时实例使用合成账号、隔离 PostgreSQL 18.6、环回假接收器与受控协议客户端。本文没有外部 Agent 真机结果。

## 1. H 分支的资格和结果

原生授权只认有效工作区管理员。客户端还必须持有覆盖当前整个工作区的授权、对应动作和字段。工作区内的项目管理员不会因项目权限得到 H，管理员选择部分项目同样没有 H。目录按当前授权裁剪，调用重新检查所选分支。写动作依赖本人回执与续办权限。删除还要求 `X.webhook`。读、配置、测试互相独立。

| 分支 | 复用的业务入口 | 审查结论 |
|---|---|---|
| `H.list`、`H.detail` | `ListWebhooks`、`GetWebhook` | 只读。返回订阅引用、脱敏域、本人是否为所有者、启用状态、事件、失败计数和关闭原因。详情依赖列表定位能力。 |
| `H.logs` | `ListDeliveries` | 先按投递时的所有者查行，再分页。MCP 只取时间、事件类型、尝试数、HTTP 状态和有限的失败种类或停止次数。空列表不能证明从未投递。 |
| `H.create` | `CreateWebhook` | 本人验证地址，客户端提交订阅事件与引用，审批后由本人再次明确提交。密钥仅对成功提交的当前页面返回一次。 |
| `H.update` | `UpdateWebhook`、`Webhook.Apply` | 同值和空补丁不改所有者，实际修改才接管。`events` 整体替换，`[]` 清空事件。重新启用清除失败标记。地址变更在本人审批同时列出旧目的地和新目的地。 |
| `H.test` | `PingWebhook` | 单独批准外发，测试不接管。只承诺已排队，待处理测试可合并，投递关闭时拒绝。查单不得把提交当作送达。 |
| `H.rotate` | `RegenerateWebhookSecret` | 由本人提交，轮换即接管，撤销旧密钥，保留原生对禁用原因的处理。 |
| `H.delete` | `DeleteWebhook` | 高风险复核，保留原生软删除和清理语义，不发生接管。 |

[原生管理端口](../../../../server/internal/modules/webhook/module_admin.go)复用原实例。列表按原创建时间和 ID 降序，游标密封原位置。日志只转发原生查询已按所有者筛选的行，续读引用绑定动作、授权、有效范围和订阅。新所有者不能查看旧所有者的投递记录。读模型没有完整 URL、请求头、载荷、响应正文或秘密。域投影去掉全部路径、查询、端口和租户子域，IP 只显示遮罩。

## 2. 本人地址与机密提交

1. 当前账号在连接详情选新建或更换地址，更换时还必须提供订阅引用。[同源入口](../../../../server/internal/modules/identity/app/destination.go)为 `POST /api/v0/me/connections/{connection_id}/destination`。要求本人会话、精确 Origin、浏览器绑定、防伪令牌、连接版本和当前完整授权。拒绝 PAT、委托令牌、过期令牌和未经授权的动作。浏览器仅在单个输入框中暂存地址，提交后清除。
2. 原出网校验在事务之外进行。有效规范化地址生成最长五分钟的加密 `destination_ref`，有效期还受当前授权截止时间限制。绑定用户、应用、授权版本、工作区、成员代次、动作、订阅及目标摘要。旧地址引用不能挪用到其他连接、变更后的目标或新意图类型。引用只用于准备计划，单凭它无法执行。
3. [计划与执行](../../../../server/internal/bootstrap/mcp_admin_hook.go)分离模型摘要和本人审批内容。前者只含脱敏域和动作影响。后者来自已密封计划，给出实际目标、开关、事件、接管或重启影响与出队风险。服务端按审批 ID 反查意图，禁止从 `handoff` 请求指定 URL、目标、密钥、业务参数或身份。
4. 原生 [Deps.run](../../../../server/internal/modules/webhook/app/locks.go) 保留权限检查、地址准入、配额、工作区及订阅行锁。持锁后由[原生应用层](../../../../server/internal/modules/webhook/app/admin.go)重算目标、现有配置、所有者、动作及影响。短时版本包含通过 [SQLC 查询](../../../../server/internal/modules/webhook/adapter/postgres/queries/approval.sql)取得的 PostgreSQL 行版本，能区分同一时间发生的轮换，不读取密钥字节。它只作短时并发失效判据，长期核对以提交回执为准。
5. 同一事务完成批准保护、原生写入和最小回执。回执失败时回滚，禁止交出密钥。已确认目标变更时将操作结束为失败。若成功提交后响应丢失，只允许核对原提交事实。再次轮换需要新意图和新批准。失联不能推断本人已领取。
6. [本人交接 UI](../../../../web/apps/web/core/components/settings/profile/connections/handoff.tsx)按已批准类型显示只读值，邀请调用现有 `invitationLink` 逐项生成链接，不自动跳转、复制或发邮件。类型错配、失败和未知结果不呈现值，也没有原地重写按钮。关闭、换号和页面冻结清除本页状态。新入口通过 `no-store`、`no-referrer` 和宿主会话保护，不改原 REST/PAT 行为。

## 3. 首次建区与小模型交互

[同意页](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)通过目标上的 `A.create_workspace` 标识引导模式。默认不勾选，勾选后只允许 `C.receipt`、`C.key`、`C.resume` 和 `A.create_workspace`。使用现有全覆盖字段表达，隐藏项目、未来项目和持久化控件。切换目标清除本次选择和验证信息。连接详情显式写明只允许建区一次和核对，避免误解为可以读取全部项目。引导账号沿用 `SESSION` 路由和受控登录返回，不要求已完成产品引导。

[管理工具说明](../../../../server/internal/modules/mcp/app/admin_cards.go)和 [schema](../../../../server/internal/modules/mcp/app/cards.go)按投影生成。工作区和项目成员的示例分开，`target` 与 `find_people.project` 一致。状态与标签按可用字段提示，状态创建需要分组，标签不能带分组或描述。只有单个颜色、描述、分组或父标签修改权限时，示例仍包含实际修改。新项目允许只建一个工作项，总步骤由原计划限制。邀请地址最多二十个。Webhook 卡片区分配置和测试，提醒本人先生成地址引用、事件替换、接管、一次性密钥与排队语义。

## 4. 回归证据

| 证据 | 发现与复验 |
|---|---|
| 本人路由 | `TestOAuthBrowserBoundary` 首次因新地址入口 404 失败。补契约、生成类型、处理器及会话保护后，未登录、PAT、错误来源、合法来源和禁缓存断言通过。 |
| 目标保护与隐私 | `TestWebhookDelegation*`、`TestWebhookDestinationIsPrivateAndBound` 初次缺少实现。加入原生事务保护与目的地址绑定后通过。覆盖同时间版本变化、无操作、重启、原出网拒绝、连接或操作替换及过期。 |
| 授权与实际业务 | `TestMCPAdminWebhook*` 经真实 OAuth 测试凭据、MCP 报文和原生存储核对。覆盖创建、轮换、测试、更新、删除、原生接管、日志可见范围、游标错用、回执错误回滚、换会话、错误交接输入、撤销、失联重放和停投。发现目标变化后仍报等待，修正确定性失败收尾。地址变更初审只列新地址，增加双地址断言后修正。 |
| 定向 Go 复验 | Webhook 所有子包、身份 HTTP 适配器和 bootstrap 的 Webhook、Ping、OAuth 浏览器边界定向用例通过。含原生待处理测试合并、链调度和假接收器用例。 |
| 前端 | 地址、一次性值、邀请及账号切换初次有 6 条失败，修复后 68/68。引导新增 3 条初次失败，修复后连接组件、路由保护、登录返回和根会话等五文件 92/92。定向 oxlint、web 与 E2E 类型、双语键和前端关键字守卫通过。 |
| 工具卡片 | `TestAdminCardExamples*` 初次检出成员目标、单条工作项、外发提示、邀请上限和四种投影示例错误。修正后 `go -C server test ./internal/modules/mcp/app -count=1` 通过。 |

[首次建区断言](../../../../e2e/fixtures/assert/mcp-admin-workspace.ts)复用原生工作区和唯一管理员事实。[Webhook 断言](../../../../e2e/fixtures/assert/mcp-admin-hook.ts)复用订阅、投递日志和环回假接收器，逐步比较 A 的日志、B 的有效接管和后续投递。L24、L26 分别提供页面、REST/PAT 和独立协议样本。[敏感产物自检](../../../../e2e/selftests/mcp-artifacts.spec.ts)新增邀请链接和签名密钥实际展示后的故障及取消路径。浏览器矩阵、产物自检和全量门禁结果由阶段统一验收记录，不能用静态检查代替。

## 5. 交付前的二次审查

- 旧授权可能保留 `H.update` 但没有 `H.update:destination_ref`。删除这一字段的回归样本最初仍可生成引用。现在本人端口在提交地址校验前同时查字段，`TestMCPAdminWebhookPrivateAddressChange`、`TestMCPAdminWebhookAddressAuthority`、`TestMCPAdminWebhookHandoffExactlyOnce` 三项复验通过。
- 成员变更在项目限定授权下保留 `M.set_role` 和 `M.remove`，不提供须使用整区目录的 `M.directory` 及 `M.add`。级联删除工作区、项目、工作项与投稿要求完整范围和每个项目无限定的工作项读能力，空区仍可由符合资格的管理员申请删除。本人评论删除继续按项目判断。原同意页面不会按这些条件裁剪，补负例后修正。五个前端测试文件复验 95/95，定向格式与静态检查通过。
- 一次性引导连接的 `get_operation` 原示例误用了 `create_issue`。现优先举该连接实际可写的工具，建区时为 `manage_workspace`。撤去目录读取依赖后不再建议在工作区修改成员关系。撤去负责人、预览或请求键字段后同步去掉相关指引。修复前 `TestAdminCardExamplesOnlySuggestGrantedWritesAndScopes` 检出三项问题，修复后 MCP 应用测试通过。
- Chromium 第一轮 L26 的隐私断言把同源 `approval_url` 误判作订阅地址。现单独校验完整同源路径和审批 ID，其余响应仍做泄露检查。普通页面曾等待假接收器超时，测试进程和通用服务共用队列但各有临时密钥。投递故事改用当前隔离容器内新建的 `e2e_mcp_hooks_*` 模板副本，只有对应真实进程能消费队列，且页面同时验证原生接口返回 202。新增轮换响应丢失的浏览器样本，服务端真实提交成功后切断响应，页面显示未知、无密钥和重提按钮，客户端仅核实已提交状态及同键未重写。阶段统一复测 Chromium L22–L26 共 16/16 通过，L26 四条故事均通过。
