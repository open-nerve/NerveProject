# M9 / P4 实施计划 · 工作项协作、批准和续办

**阶段结论**　[验收记录](../reviews/P4-issue-operations-review.md) · 17 个工具，审批和续办、L9–L14 三端与 892 项全量通过

> 执行代理按 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 逐 Task 实施，以勾选框跟踪证据。立项时全部待实施。

**Goal**　完成 L9–L14 的 11 个工具、审批页面、操作恢复与对等验收。

**Architecture**　MCP 编排只持有 P1 定义的端口。业务模块拥有校验、事务、锁、真实变化与事件。bootstrap 注入委托复核、事务内步骤记录和审批端口。原 REST、PAT 和普通页面保留原行为。

**Tech Stack**　Go、PostgreSQL、goose、sqlc、OpenAPI、React、TypeScript、Playwright。协议库和生成流程沿用 P1–P3 的交付版本。

**Spec**　[本阶段合同](../specs/P4-issue-operations.md) · [专项设计](../M9-design.md) · [工具与权限](../tool-catalog.md) · [状态及 R01–R12](../acceptance.md)

## Global Constraints

- P3 已通过，包含目录、候选、精确定位、已签发引用和隔离 OAuth 客户端。P2 交付有效会话、近期认证、连接版本和撤权判据。未交付的分支必须隐藏，不能给出无效 next。
- 阶段内路径以仓库根为准。下文 `M` 指 `server/internal/modules/mcp`，`I` 指 `server/internal/modules/issue`，`BS` 指 `server/internal/bootstrap`。新增文件名为实施落点，已有同职责文件在原处扩展。
- 15 秒请求预算。显式独立目标与业务写次数取较大者，最多 20。普通人审计划 10 分钟，高风险本人证明 5 分钟。回执 7 天，过期键摘要另留 30 天。承接原工具清单中的风险和字段控制。
- 每个 Task 先留失败证据，再完成该段最小变更，以同一测试验证通过。记录调用、实际数据库差异、异常与修复提交号。所有变异仅在隔离测试中进行，恢复后再运行。按任务独立提交。沿用 P2 对敏感故事的独立 worker、数据库、脱敏证据和上传检查（审查 11）。不得用当前 Agent 做预演。

## Review Focus

1. 查询和预览永远不会提交，审批不能改目标，换号、换连接后不能继续。T1、T3。
2. 旧租约、同键并发、断线跨日和回执失败不能制造第二条记录。T2、T4、T9。
3. 默认指派、隐藏的评论字段、集合覆盖和富文本追加均受实际授权控制。T5、T6。
4. 关系方向、反向删除、已有子项一次挂入与多次新建有不同的原子性。T7。
5. 归档后代、工作区外引用与审批后的子树变化不能被误删或泄露。T8。

## Tasks

阶段入口先把 `tools/keywords.json` 的 phase 推进到 `M9/P4`，执行 `node tools/parity.mjs` 和 `node tools/keywords.mjs`。确认 L1–L8 已配对，L9–L27 的缺口各有期限。本阶段 L9–L14 每补一版同步缩减 lacks，两版齐全立即移入 pairs。不能延后前序阶段的到期项。

### T1 先固定状态与动作边界 · P4-A1、A7

- [x] 在 `M/domain/operation_test.go` 先列状态表。失败样本包括从 previewed 续办、把 unknown 当作可重试、状态查询携带 execute、缺键直接写、重放时修改目标，以及只读连接见到继续工具。
- [x] 在 `M/domain/operation.go` 约束可达转换。拟增 `M/app/plan_issue.go` 以 P3 候选和稳定引用、当前 grant、结构化意图为输入，输出受限动作、已解析日期、版本、风险及依赖顺序。明确已有键先查、歧义未决不占键。按审查 02 复验编号及链接先原解析再验规范大写键。用有无隐藏 I 的成对夹具，验证 I-1 不能作为可见 İ-1 的父项引用或更新目标，拒绝与建议相同。
- [x] 在 `M/adapter` 的 P3 工具登记处补两个操作工具的输入、错误及输出规则。未接通执行链前保持分支关闭。以 `cd server && go test ./internal/modules/mcp/...` 核对拒绝原因与下一步参数。

### T2 操作记录、租约和清理 · P4-A1

- [x] 新建 `M/adapter/postgres/operations_test.go`，用真实数据库复现同键两次认领、旧租约提交、首个事务回滚及跨用户查引用。无唯一约束或代次核对时测试必须失败。
- [x] 在 `server/migrations/sql/` 按实施时下一个空号登记操作、计划与步骤，含唯一键、主体归属、加密参数、审批摘要、租约代次、过期和最小回执。同步 `server/sqlc.yaml` 与运行角色授权。查询归 `M/adapter/postgres/queries/operations.sql`，运行 `make gen-go`。
- [x] 实现原子认领、续期、同键摘要比对及受限读取。通过 `BS/job_policies.go` 和原有清理设施接入到期清除，核对 `BS/purge_catalog_test.go` 所管关系。用运行角色验证 7 天、再 30 天、撤权、重启边界，不得删掉活跃步骤。
- [x] 按审查 07 新增 `M/app/recover_operations.go` 并接 `BS/job_policies.go`。启动和周期扫描只处理失联执行，不碰待用户交互。恢复者排他获取原租约行，仍被占用的步骤下轮再查。锁内验证代次与失联条件、换代隔离，随后新语句查同事务回执并结算。不得倒取业务锁、自动补写或因租约到期便判未提交。
- [x] 用两个进程模拟领租即崩溃、原事务晚提交、原事务回滚、两个恢复者竞争、旧代迟到及提交后失联。验证已做不重做，纯数据库步骤有完整未提交证据时按 `prepared` 或 `partial` 恢复。未知外部步骤保留 `unknown`。失效批准不得给原续办参数。恢复作业单独运行时业务记录与事件数不变。
- [x] 以 `cd server && go test ./internal/modules/mcp/adapter/postgres/... -count=1` 核对唯一性、事务回滚和清理后剩余列。并发测试必须断言最后总行数，不能只看返回码。

### T3 本人审批与连接记录 · P4-A1

- [x] 沿 P2 的同源 API 契约补 `/api/v0/me/approvals` 及单项详情、批准与拒绝操作，先在 `BS/mcp_approval_test.go` 验证无会话、PAT、OAuth 凭证、过期证明、不同账号和重复消费均失败。批准本身不得写工作项。
- [x] 由 `M/app/approval.go` 绑定用户、会话、服务端浏览器交互代次、grant 版本、摘要及时间。预留本人交接 `POST /api/v0/me/approvals/{id}/handoff` 的服务端绑定与拒绝样本（审查 09）。审批 ID 只用于定位，P5、P6 各自登记已交付动作后才开放。经 P2 端口验证高风险近期认证，用同源防伪与一次性检查，拒绝来自工具参数的本人确认。运行 `make gen`，核对生成客户端及错误目录。
- [x] 在 `web/apps/web/core/components/settings/profile/connections/` 扩充审批详情与进度组件，接 P2 连接页。核对键盘操作、中文和英文、过期、换号、拒绝、刷新恢复。用 `make test-web` 证明迟到回答不污染当前会话。
- [x] 按审查 04 在甲批准后暂停，同一浏览器另一标签成功切乙，甲的独立 OAuth 客户端再调 `continue_operation` 必须零写。测消费先提交保留一次效果、换号先提交使待办和未消费批准失效、其他设备登录和甲未撤销的持续授权互不误伤。浏览器定位信息只由同源交互处理。
- [x] 以受控时钟在到期前、到期时及本人密码验证过期而会话仍有效时分别尝试。保留批准可见差异与锁内重算结果的相同摘要，不留密码或正文。

### T4 业务事务与回执共同提交 · P4-A1、A3

- [x] 先在 `BS/mcp_issue_atomic_test.go` 设屏障，覆盖预检后撤销、排队时移除、认领后旧租约、业务已写而步骤落库失败、提交后响应丢失。注入提前单独提交时必须检出孤儿回执或无记录的业务行。
- [x] 由 `M/app/execute_operation.go` 调度依赖顺序。经 `BS/transactions.go` 和 `I/module.go` 注入原事务内端口，按 `I/app/lock.go`、`lock_share.go`、`lock_across.go`、`lock_either.go` 分别画锁序。保留普通订阅的共享锁例外。原业务锁后按 P1 顺序保护工作区内账号权限、浏览器交互代次、grant、租约及步骤回执。业务共享保护与角色变更排他保护互斥。新语句重读当前角色和目标，锁内核对授权、批准与步骤唯一性，持有租约行到业务与回执一同提交。
- [x] 按审查 01、07 在等待权限保护行前及末次复核后分别暂停，触发另一管理员经 REST 将工作区管理员降为普通成员及 T2 恢复任务。确认降权先行时原操作拒绝，委托先行时降权或换代等到原事务结算，旧代永不追加第二份写入。用 T8 的真实删除重复竞态。
- [x] 以 `M/app/get_operation.go`、`M/app/continue_operation.go` 对接查询和续办。跨进程只能接管确定未提交的步骤，回包按当前读权限重投影。原授权失效不展示旧内容。与 T3 合测查询零写、预览零写及同意后仅执行一次。
- [x] 用 `cd server && go test ./internal/bootstrap -run 'TestMCP' -count=1`，要求新测试实际被选中。保存并发交错顺序、数据库提交次数和回滚证明。

### T5 建单、默认值和字段变更 · P4-A2、A3

- [x] 在 `I/app` 的创建与更新测试中先构造默认指派变更、同名状态、默认无人、同项同时加减、修订过期、描述含图片、字段未变仍绑定内容和 UTC 跨日样本。
- [x] 扩展 `I/app/create_core.go`、`update_core.go` 的内部结果，按锁内实际变化提供类型化事实。预览与执行共用字段校验、默认和影响判断。普通 HTTP 保持原返回格式。`M/app/issue_writes.go` 只通过模块根调用 `CreateIssue.Execute` 与 `UpdateIssue.Execute`。
- [x] 先校验包括留言的整体请求。更新只用一次补丁，单项排期不触发结转。核对默认指派和显式指派权限、跨项目父级、增量和覆盖互斥。对照 `BS/issue_create_core_test.go` 和 `BS/issue_description_atomic_test.go`，比对订阅、版本、活动与事件。
- [x] 重跑 `cd server && go test ./internal/modules/issue/... ./internal/modules/mcp/...`。并发修改时回执只能反映本次持锁看到的变化。

### T6 评论与协作 · P4-A3、A4

- [x] 在 `BS/mcp_discussion_test.go` 重现更新后留言失败、字段不变仍有留言、只读古旧 Schema 夹带评论、非作者编辑、越域评论、重复回应和非法网址。断言拒绝时原数据未变。
- [x] 新增 `M/app/discussion.go`，经模块根接 `I/app/comments.go`、`comment_writes.go`、`subscription.go`、`reactions.go`、`comment_reactions.go` 和工作项链接三种命令。对编辑全文要求完整修订，文字里的 @ 不作为授权。显式提及按当前合格人选复核。
- [x] 按审查 06 由资产模块结合 `server/internal/modules/asset/adapter/postgres/queries/deletion.sql` 的实际集合提供只读影响和锁内核对，先接评论，再供 T8 与 P5 复用。P4 登记 F.delete 和文件类 X 的宿主级联同意，独立文件工具仍关闭。用 UI 预置附件，分别测无附件、缺任一授权、批准后增删文件及完整授权，拒绝时宿主、文件和事件零变化。
- [x] 更新与留言作为两个顺序步骤，故障只续确定未提交的留言。核对 `BS/issue_comment_events_test.go` 和 `BS/issue_crawl_jobs_test.go`，检查订阅者通知和网页预览任务没有重复。验证日志无正文和私密链接。

### T7 固定批量、拆分及关系 · P4-A5

- [x] 在 `BS/mcp_issue_graph_test.go` 覆盖 1、2、20、21 个目标、重复 ID、冻结后授权变化、子项环路、已挂入、两端反向权限与目标数组重排。让错误的位置配对和跳过授权失败的变异都被测试捕获。
- [x] 在 `M/app/issue_graph.go` 复用 T5 补丁或建单，分别调用 `I/app/sub_issues.go`、`create_relations.go`、`delete_relation.go` 的用例。已存在的子项一批原子，新增第 2 个失败只报告剩余步骤。移除关系保留“任意一端可改”并额外复核双方均在委托内。
- [x] 核对 `on_error=continue` 仅适用普通独立失败，撤权、目标漂移或结果未知停止。完整核对关系方向、活动、旧父级、转移计数和未处理项，不能按返回位置推断。

### T8 归档、恢复和删除 · P4-A6

- [x] 在 `BS/mcp_issue_lifecycle_test.go` 先建含归档后代的 31 项树，配一组有隐藏外部关系的样本与一组无关系样本。受限连接对两者的目录和拒绝信息应一致。
- [x] 复用 `I/app/archive_issue.go`、`delete_issue.go` 的业务边界，在模块内抽取与 `delete_core.go` 一致的受影响集合。`M/app/issue_lifecycle.go` 仅展示授权覆盖的影响。锁内重算，批准后增删后代、父级变化或关系改变均使旧计划失效。
- [x] T6 同一检查覆盖后代及其评论的实际文件影响。以工作区管理员兼项目普通成员删除非本人项复验 T4 两种顺序，前者无删除、无事件，后者原回执唯一且降权后再删另一项被拒。无法证明附件可见时，有无隐藏附件的同类操作一律关闭。
- [x] 核对软删、关联、归档后代、事件数量和删除后最小回执。注入任一步失败，整棵树保留。重跑 `BS/issue_deletion_test.go` 所在包，核对原生行为。

### T9 三端对照与阶段出口 · P4-A1–A7

- [x] 在 `e2e/stories/mcp/` 按 L9–L14 每个故事写两个独立的 page、API 文件。各自直接导入并调用 `e2e/fixtures/assert/mcp-operations.ts` 中合同第 4 节的函数。普通 API 使用 PAT，L9 本人决断改用真实会话，另验 PAT 拒绝。第三份副本走自动 MCP 客户端，保留同条件下的步骤、最终状态与副作用证据。
- [x] 将上述六项从 `tools/parity.json` 临时理由移入 pairs，断言键为 `mcp-operations` 与实际函数名，不能登记到 before。`M9/P5` 是到期兜底，须在 P4 退出前完成。执行 `node tools/parity.mjs`，删去任一版本或共享断言必须被检出，恢复后通过。
- [x] 依次运行 `make gen-check`、`make lint`、`make knip`、`make test`、`make test-web`、`make e2e`。确认新增 L 和原有对等故事实际执行。P4-A7 遍历 17 个名称及按角色裁剪后的分支。记录定向故障与恢复结果。故意在批准页失败和取消，按 P2 检查最终产物无敏感标记、原始 trace 或数据库导出。
- [x] 新建 `reviews/P4-issue-operations-review.md`，按 P4-A1–A7 列证据、差异和未决项，更新专项进度、受影响文档及 P5 交接。仅在实施、验证和评审均通过后标记完成。
