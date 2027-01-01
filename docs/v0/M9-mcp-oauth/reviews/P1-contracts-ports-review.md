# M9 / P1 工具契约、权限依据与共用端口评审

[专项进度](../M9-design.md#14-进度与裁定) · [规格](../specs/P1-contracts-ports.md) · [实施计划](../plans/P1-contracts-ports.md)

2027-01-01 · `m9-mcp-oauth` · 分阶段自审。基线取 `70221767f` 的业务、前端和迁移。实际报告分别见[原生测量](P1-performance.md)、[协议复测](P1-protocol.md)、[43 个工具与原命令](P1-business.md)、[11 项 UI 动作](P1-ui-rights.md)、[锁序与提交](P1-locks.md)。

## 1. 起点和范围

- 原工作树由 M9 文档分支起步，原迁移上限 `00069_webhook_webhook_logs_given_up.sql`。保留 [原 HTTP 装配](../../../../server/internal/bootstrap/app_serve.go)、现有代理和 SPA 回落行为、登录与 PAT 两种 Actor。P1 不挂协议路径，不增表、不签发第三种凭证，不安装 MCP 客户端。
- `M9 → M9/P1` 仅修改阶段。`node tools/keywords.mjs`、`node tools/parity.mjs` 核对 8 处到期约束、27 条故事。对相同登记只在内存换入阶段，`judge` 在 M9/P1、M8/P8、M8/closeout 分别报 0、27、27 条里程碑不匹配。M8 独立分支自行收尾，不回拨本分支。第三方登录禁词与命中样本原样保留。
- 原始版本单独归档，复制其已有 UI 嵌入产物，`make -j3 test` 通过。曾从正在新增模块的工作树并发采基线，出现未声明动作归属，弃用这次采样。后续实现把 MCP 明确登记在无自有角色动作的模块，另以 [TestMCPBaselineCoverage](../../../../server/internal/bootstrap/mcp_catalog_test.go) 核实全部原生动作。
- 空闲 600 秒主机 RssAnon 16,875,520 字节。两轮各跑原构建与计数探针，合计 500 次正式请求成功。低负载编号读取、两页查询、更新与留言两次调用 p95 分别为 5.097、11.543、15.450 毫秒。数据库协议写出批次仅作往返估计。发布镜像和 Agent 开销待 P7 另测。

### 后续入口受影响的位置

[HTTP 路由](../../../../server/internal/platform/httpserver/routes.go) 为未知 `/api/` 路径返回问题 JSON。[SPA](../../../../server/internal/platform/webui/handler.go) 处理根回退，[Vite](../../../../web/apps/web/vite.config.ts) 仅代理 `/api`。P2 必须明确声明发现与授权的服务端路径，在开关关闭时同样拦住 SPA，并检查斜杠重定向、前端保留名和登录前后的恢复。[配置](../../../../server/internal/platform/config/validate.go) 校验规范基址、启用开关和密钥。[AccessLog](../../../../server/internal/platform/httpserver/middleware.go) 记录路径，不能在路径中放令牌或可操作的机密。逐个验证恢复日志、代理、审计与失败附件。按[限流](../../../../server/internal/platform/httpserver/limit.go)分别约束匿名发现、换码和资源请求。新增迁移、sqlc 与 OpenAPI 生成按 [Makefile](../../../../Makefile) 检查，过期数据清理对照 [identity 作业](../../../../server/internal/modules/identity/adapter/river/) 与 [清理装配](../../../../server/internal/bootstrap/expire_logs.go) 独立核对。

## 2. 验收依据与反例

### P1-A1 · 目录与委托

[登记表](../../../../server/internal/modules/mcp/domain/inventory.go) 是契约版本 1。A–E 分别 6、11、9、9、8 个，首交 P3–P6 分别 6、11、18、8 个。43 名称共 134 分支，日常至多 12 个。当前全部关闭。OpenAPI 基线 169 个操作中 153 个有唯一主归属，16 个保留原入口，83 个既有动作逐项可回查。后续 API 增量独列。

- [逐支输入、预期状态和拒绝变体](../../../../server/internal/modules/mcp/domain/testdata/branches.json) 逐行校验。每条拒绝变体是在正例上增加伪造 caller，开启阶段还须执行[业务表](P1-business.md)中的场景、真实权限与副作用断言。`ValidInput` 负责被裁剪的结构和冲突，原生命令复核 ID、语义和实际效果。普通结果预算 4 KiB，详情上限 16 KiB。按[状态约定](../acceptance.md#操作状态与下一步)区分可续、只查和必须问人。
- 明确区分内部登记、已交付的授权候选、各目标投影与最终调用。`Inventory().Choices()` 包含规划中的键，仅供核账和夹具使用。生产同意页只从已开放投影枚举并保存具体字段，拒绝从角色、分组名、工作区其他项目或最近连接推断。
- 删除分支、复制或移除主归属、插入未知权限、只读遗留评论、移除旧角色复核、丢失文件类 X、去掉会话交接、组织规模改选填均有反例。六档快照覆盖空、只读、日常、管理、访客、完整。P4 宿主级联的 F.delete 只绑定相应宿主分支，不能据此调用 P5 独立文件删除。
- 自审增加了嵌套字段和 `clear` 的逐项检查，禁止读详情借 `include` 读历史版本。测试曾在 `history bypass` 失败。个人偏好的显示属性依原模型登记为布尔字段对象。动作级检查不代替原生的实际影响、作者、角色与锁内复核。

### P1-A2 · 协议边界

[独立消息集](../../../../server/internal/platform/mcp/testdata/) 覆盖两个版本、发现、授权、S256、换码、发行方和拒绝回调。原型以官方 Go SDK v1.9.1 作互通对端，评估授权库后选 Go 标准库实现有限协议集合，生产依赖和许可清单不变。按[主档元数据](https://modelcontextprotocol.io/specification/2026-07-28/basic#per-request-protocol-fields)校正 clientInfo 可省略，不据此认证。检查头体矛盾、重复字段、跨版本、错误回调与错误受众。隔离 SDK 互通不计入小模型试用。

### P1-A3 · 数据范围

[目标快照](../../../../server/internal/modules/mcp/domain/authority.go) 绑定人、客户端、发行方、资源、连接、授权及版本、工作区与成员代次。目标按 ID 取交集，一侧只读本人则保留 OwnOnly。工作区管理员未加入、项目访客与作者、同主体跨项目、异工作区同号、角色升降、失效后恢复、未知身份在 access 规则与端口测试中分别覆盖。未包含的项目先于候选、计数及页首截取剔除。授权未覆盖的原生可读项目占满首屏时，夹具仍只给 1 个授权结果。

`TestMCPIssueExactKeyIsIndependentOfHiddenProjects` 在隔离 PostgreSQL 上新增并删除隐藏 I。原 REST 对 I-1 按单一折叠候选规则先命中、再拒绝、再命中。端口及本站编号链接始终只命中 İ-1。显式候选搜索仍可按原规则折叠。去掉逐字判断时，原来拒绝的 I-1 误命中。[11 项 UI 核对](P1-ui-rights.md) 记录角色、控件、命令及拒绝样例。3 个相关前端文件 127 项测试通过。此处只有代码可达性和单测，页面配对验收由对应交付阶段完成。

### P1-A4 · 端口和原业务对照

[装配](../../../../server/internal/modules/issue/module.go) 持有原用例指针。委托调用复制接收者的本次调用参数并附窄范围，进入同一个 Execute。HTTP 保留原路径、形状、错误和事件链。`WorkSummary` 只保留当前值、修订和必要事实，更新前状态与是否变化来自锁内真实判定。相同时间戳连续修改也能识别变化。

[PostgreSQL 对照](../../../../server/internal/bootstrap/mcp_issue_ports_test.go) 验证非法重复负责人、空集合、成员越界、同一改动重发、评论清洗、活动、订阅、通知、隐藏父项历史、最后一个订阅者故障回滚。用原详情读取隐藏历史反证不能直出应用对象。单独用 Go overlay 省略 CheckIssuePatch 时，重复人员触发唯一约束，未得到原 422。重复发布会把两条更新事件变成三条。移除 overlay 后复测通过。

交叉复核曾发现内部范围未绑定人和动作。`TestMCPIssueRejectsReusedAuthority` 在补齐读侧守卫前以两次错误放行失败。现对照可信 Actor 和目标，读、改、留言分别校验对应动作和字段，空授权、替换项目、同项目其他账号、读授权尝试写入都拒绝。`TestPortScopeBindsSubjectAndIntent` 核验仅可改优先级时不可附带改日期。真实凭证有效性和最后一次提交复核须由 P2、P4 实现。

### P1-A5 · 锁序与执行主体

[事务表](P1-locks.md) 按业务列原生锁、写闸、资格行、浏览器、授权、租约与步骤回执。测试使用持有至模拟提交的屏障，无定时猜测。降权、关系终止、撤销、替换、换号、租约等分别让两个操作先提交。去除资格保护或复用旧快照均被检出。核对复制的外部存储间隔、后台收件人和 Webhook 所有者。P1 只证明接口顺序，真实事务隔离与复核由 P2/P4 接手。

### P1-A6 · 回归与复测

- 端口分类守卫曾报告 10 个未登记方法。逐个分类，保留默认未知调用按写处理。可能初始化资格行或预留回执的 ProtectQualification、ProtectReceipt 列作写入。
- `make build` 生成 linux/arm64 静态程序 41,418,912 字节，较同参数原始 41,353,376 字节增加 65,536 字节。未改模块依赖、路由表、迁移、代理和登录策略。`make gen-check` 通过，未遗留生成差异。
- `make lint` 通过，两个 Go 模块均无问题，前端 50 项全部通过。`go -C server test ./internal/archtest ./internal/modules/access/... ./internal/modules/issue/... ./internal/modules/mcp/... -count=1` 通过。
- `go -C server test -race ./internal/bootstrap -run '^TestMCP' -count=1` 通过。`go -C server test -race ./internal/modules/mcp/app ./internal/platform/mcp -count=20` 通过。`go -C server test -race ./internal/modules/mcp/domain -count=1` 通过。
- 组合权限复查补了原命令字段交集、数组项和子任务对象校验。批量修改和受理后更新不再借自身字段扩大单项修改。拆项和发布继承创建授权。恢复成员变角色必须另有对应动作及其必填字段，首次添加和同角色恢复不附加此限制。P6 必须以锁内旧值复判。

## 3. 后续交接

- [P2 授权与代次](../handoffs/P1-contracts-ports-identity.md)
- [P3 只读工具](../handoffs/P1-contracts-ports-reads.md)
- [P4 写入与回执](../handoffs/P1-contracts-ports-writes.md)
- [P5 计划与个人数据](../handoffs/P1-contracts-ports-personal.md)
- [P6 管理员工具](../handoffs/P1-contracts-ports-admin.md)
- [P7 全量复测](../handoffs/P1-contracts-ports-verification.md)

## 4. 裁定

P1-A1 至 A6 通过。最终 `make -j3 test` 三路通过，bootstrap 共 940 例。修复后重新跑架构、角色、issue、MCP 端口与双协议专项，竞态复测通过。P1 交付 0 个线上工具，未上线 OAuth，未执行真实客户端试用。允许开始 P2，先完成敏感自动化产物隔离。P7 结束后等待负责人切换模型。
