# M9 / P1 工具契约、权限依据与共用端口实施计划

> **给执行者**　按 superpowers:subagent-driven-development 或 superpowers:executing-plans 逐 Task 执行，使用 `- [ ]` 跟踪。本文件只登记计划，实际检查结果进阶段评审。

**Goal**　让每个工具分支可追查到 UI、用例、权限、事务和反例。证明共用用例可行并保持现有服务对外行为。

**Architecture**　模块内保留业务决策。MCP 内层定义所需端口与任务语义，bootstrap 连接业务模块根。协议适配器隔离 SDK。以 issue 的读取、更新和留言为首批验证样本。

**Tech Stack**　Go 1.27、PostgreSQL、OpenAPI、Node 24、现有 Makefile 与架构测试。依赖选型在 T3 定案。

**Spec**　[P1 规格](../specs/P1-contracts-ports.md) · [总设计](../M9-design.md) · [工具目录](../tool-catalog.md) · [授权边界](../protocol-and-access.md)

## Global Constraints

- 从交付时的工作树核对增量，基线见总设计。以下路径相对仓库根，新增文件均为拟定落点。`modules/` 省略前缀 `server/internal/`。模块只能通过 bootstrap 和各自的根协作。
- P1 不启用 HTTP 新入口，不迁入业务数据，不连接实际 Agent。只用一次性验证环境，不重置本机开发库。协议与访问令牌示例只用测试值。
- 各任务先跑反例并留存失败原因，再让通过的断言和命令记录到本阶段评审。每个任务用独立可复查的变更交付，先核差异再提交。不能靠删掉旧断言、加永久例外或放宽架构测试完成。

## Review Focus

1. 目录隐藏字段，而调用仍能带入。T2 验证裁剪和运行时拒绝使用同一份动作定义。
2. 只在 SDK 内部互通。T3 验证独立报文及错误路径。
3. 精确编号与搜索误用相同项目集。T4 用 I/İ 与键复用证明不会改错单。
4. 窄端口漏掉原始输入校验或响应脱敏。T5 对照同一非法输入和历史活动。
5. 为了统一事务而倒转写闸与锁。T6 用可控阻塞和状态变化证明执行次序。

## 实施任务

### T1 固定可比较的起点 · P1-A6

**路径**　`tools/keywords.json`、`tools/parity.json`、`Makefile`、`server/go.mod`，产出 `docs/v0/M9-mcp-oauth/reviews/P1-contracts-ports-review.md` 的基线段。

- [ ] 确认工作树基线、版本、已有迁移、原路由表、代理配置、前端会话边界和上次评审所列差异。将 phase 从 M9 推进到 M9/P1，执行 `node tools/keywords.mjs` 与 `node tools/parity.mjs`，核对 27 条限期记录和 8 条精确关键词记录。
- [ ] 在隔离副本用同一构建参数测无入口时的二进制大小、空闲 RssAnon、编号直读、跨项目分页、更新与留言两次原生请求。记录数据规模、时区、并发、预热、样本量、p50/p95、数据库往返和失败数。
- [ ] 记录原有测试失败及复现条件，区分原始基线与本阶段引入的变化。缺少可复用种子或命令时先补齐，再进入 T2。

### T2 登记分支与拒绝路径 · P1-A1

**路径**　`modules/mcp/domain/catalog.go`、`modules/mcp/domain/catalog_test.go`、`modules/mcp/adapter/`、`server/internal/bootstrap/mcp_catalog_test.go`，对照 `server/internal/platform/apidoc/openapi.json` 和 `modules/access/domain/rules.go`。

- [ ] 先建完整性检查，故意去掉一个分支、复制一个主归属、加一个未登记 action、在只读目录残留 comment，四次都应指出具体问题。原接口名只用于测试和追踪。
- [ ] 按规格 第 2.1 节 把每个工具分成动作与字段组，记录适用对象、权限、组合效果、提示和正反例。定义工具登记、授权选择与目录投影的输入输出。未交付状态不得进入同意页或发现结果。
- [ ] 按 A–E 核对 6、11、9、9、8 个名称；按交付 P3–P6 核对 6、11、18、8 个。空授权、只读、日常、管理、访客和完整档各做目录快照，禁止复用上个连接缓存。T2 完成后向 P2 提供同意摘要，向 P3 提供目录与校验数据。

### T3 验证协议、依赖和构建 · P1-A2

**路径**　`server/go.mod`、`server/go.sum`、`server/internal/platform/httpserver/`、`server/internal/platform/outbound/`、拟新增的协议测试样本目录 `server/internal/platform/mcp/testdata/`。候选库先在隔离环境验证。

- [ ] 固定两个版本的发现或初始化、工具列举、有效与畸形请求、挑战、回调和令牌错误样本。用独立 HTTP 报文核对服务端与客户端角色，先确认交叉版本、错误 resource、错误回调和不支持的客户端身份会失败。
- [ ] 给候选方案逐项登记原生支持、需要适配和不支持的部分，注明依赖版本、静态编译、事务存储扩展点、许可与维护证据。沿用已有出站保护，不为本机实验打开任意远端访问。
- [ ] 用 `make build` 核对产物，比较 T1 记录并检查依赖和许可清单。把决定及剩余缺口交 P2/P3。若没有满足安全要求的方案，先报告具体阻塞，不能用 PAT 产品化替代。

### T4 固定目标上限与读取投影 · P1-A3

**路径**　`server/internal/shared/{actor,authorize}.go`、`modules/access/app/{authorizer,readable}.go`、`modules/issue/app/{get_issue_by_identifier,search_issues}.go`、`server/internal/bootstrap/permission_matrix_coverage_test.go`、`web/apps/web/core/store/user/access-rules.test.ts`。

- [ ] 建角色与数据种子，验证管理员未加入、访客仅看本人、同账号两项目不同上限、同号不同工作区和目标被更名。先令“先裁剪再匹配精确编号”“先分页后裁剪”分别产生失败。
- [ ] 定义受限目标、身份版本、主体、动作上限和读投影的中立值。模块继续从可信调用者推导实际权限。仅提供 P2 需要的凭证接口与拒绝默认值，不让未认证请求形成 OAuth 身份。
- [ ] 对 11 个前端差异逐个填页面入口、原生用例、适用角色、拒绝样本和负责阶段。验证现有角色规则 `cd server && go test ./internal/modules/access/... -count=1`，保留跨项目侧信道与部分授权回归。

### T5 证明原生用例可共同使用 · P1-A4

**路径**　`modules/issue/module.go`、`modules/issue/adapter/http/`、`modules/issue/app/{get_issue_by_identifier,update_issue,update_core}.go`、`modules/mcp/app/ports.go`、`server/internal/bootstrap/{issue_ports,mcp_issue_ports}.go`，新增 `server/internal/bootstrap/mcp_issue_ports_test.go`。

- [ ] 克隆数据分别经现有 REST 和拟接端口运行编号读取、追加负责人、追加评论。先证明直出 app 对象会漏掉原投影或输入限制。覆盖空数组、非法重复参数、越界历史、清洗、已为目标值、订阅与动态。
- [ ] 将 issue 内 HTTP 专属的组装拆出可复用的用例实例。模块根映射窄输入与结果，bootstrap 接 T4 判定。写端口返回原事务计算出的真实变化，保留 HTTP 格式和原状态码。
- [ ] 核对两份种子的有效字段、拒绝语义、数据库、通知和事件数量。对端口绕过原校验、原订阅者重复执行各做一次可还原的失败验证。P3/P4 从这三个端口继续。

### T6 锁序与执行主体 · P1-A5

**路径**　`modules/identity/app/credential_lock.go`、`modules/issue/app/lock.go`、`server/internal/bootstrap/{transactions,events}.go`、`modules/asset/app/duplicate.go`、`server/internal/archtest/bounded_locks_test.go`。

- [ ] 把普通业务更新、受理后更新、草稿发布、项目成员变更、资产复制的原生锁和事务逐步列出。标记可等待点、授权末次复核点、回执提交点、明确无法加入同一事务的存储阶段。
- [ ] 用可控制的阻塞点让“预检后变权”“撤权先提交”“旧执行者延迟返回”重新排序。先验证少一次最终复核会错误放行，再验证正确顺序拒绝。P1 只验证端口契约，P2/P4 再用真实数据库验证授权和租约。
- [ ] 对同一事件分别检查命令、收件人和 Webhook 所有者的授权主体，禁止通过全局上下文改变后两者。确认不会嵌套等待写闸或跨人机交互持锁。

### T7 退出检查和移交 · P1-A1–A6

- [ ] 跑 `cd server && go test ./internal/archtest ./internal/modules/access/... ./internal/modules/issue/... ./internal/modules/mcp/... -count=1`，再在仓库根执行 `make test`、`make lint`、`make gen-check`。检查旧路由、权限矩阵、SQL 表归属、模块根边界和关闭状态。
- [ ] 确认现有第三方登录禁止规则仍覆盖原样本。交由 P2 使用“已连接应用”等准确的页面术语。若生成物确需协议词，须用精确路径、用途和命中反例单独评审。
- [ ] 按 P1-A1–A6 汇总命令、基线、变异与恢复、未解决差异。评审通过后在总设计 第 14 节 回填证据，向 P2 至 P7 逐项交接。任一安全边界未定，不得开始开放相关入口。
