# M9 / P4 评审 · 工作项协作、批准和续办

2027-01-01 · [规格](../specs/P4-issue-operations.md) · [九项实施任务](../plans/P4-issue-operations.md) · [持久化与交错](P4-storage.md) · [业务复用和删除范围](P4-native.md)

## 交付边界

[上线目录](../../../../server/internal/modules/mcp/domain/operation_catalog.go)由六个原只读工具、两个操作工具和九个业务工具组成。授权完整的管理员可发现 17 个，按项目逐一投影后再取并集。项目成员、访客及只读连接继续使用业务规则。兼容只读连接没有新动作的历史授权快照时，不能因升级自动获得查询回执等新能力。重新同意只读后，完整与日常两档最多为 7 和 6。

[新适配器](../../../../server/internal/bootstrap/mcp_native.go)沿用 [P1 原型](../../../../server/internal/bootstrap/mcp_issue_ports.go)的业务模块根、当前操作者、作用域和命令。P1 的三个最小签名不足以表达持锁回调、完整影响和同事务回执，保留为边界回归。正式调用经 P3 精确定位和类型化 `Inspect/Apply` 进入原模块。外层只对规划开读快照，执行阶段由原用例负责事务。已受理意图的业务步骤与同一步骤回执在一笔事务提交。操作单认领、结算和本人决定分别使用短事务。

## 验收矩阵

| 标准 | 复现入口和结果 |
|---|---|
| A1 · L9 | [存储与故障证据](P4-storage.md)覆盖 7 天回执、另 30 天键摘要、启动清理、旧代、双进程和响应丢失。`TestMCPWriteThroughProduction` 验证预览零写、缺键准备、查询零写、继续只提交一次、另一键独立建单，最终共两条。`TestMCPApprovalIntentAndExpiry`、`TestMCPApprovalCannotFollowBrowserSwitch`、`TestMCPApprovalDoesNotRenewPasswordProof` 验证独立设备、换号、证明不能延长。普通批准不执行，待同意、过期和重复决定无法拿来续办。 |
| A2 · L10 | [字段规划](../../../../server/internal/modules/mcp/app/issue_writes.go)处理项目时区、下周五、明确无人、默认指派和重名状态。`TestMCPVisibilityTwinIdentifiers` 将 `I-1` 与 `İ-1` 的两份夹具扩展到建单父项与更新目标，隐藏项存在与否不改变拒绝或建议。页面、PAT 和 MCP 的建单结果以默认状态、订阅、父项、指派、计划与创建事件核对。 |
| A3 · L11 | [真实事务测试](../../../../server/internal/bootstrap/mcp_issue_flow_test.go)的第二步强制回执失败。原更新提交一份，评论为零，查询与同键重放仍为零。仅合法续办增加一条，回执两步，重复继续不再写。另测无 D 的旧工具参数、字段未变仍显式留言、追加描述和绑定版本。 |
| A4 · L12 | [讨论边界](../../../../server/internal/bootstrap/mcp_discussion_test.go)核对作者、宿主、附件权限、漂移和越域引用。`F.delete` 与 `X.file` 只对本阶段已交付的宿主连带删除生效。关注、回应只影响本人，网址经原抓取任务处理。 |
| A5 · L13 | [批量与关系](../../../../server/internal/bootstrap/mcp_issue_graph_test.go)覆盖 1、2、20、21 项、复用同一目标、降权、反向端点与内容漂移。新子项逐件建单，已存在的子项在单次命令中挂入。目标按 ID 记录移动、原本已挂入和对应关系，查询再检查可读性。 |
| A6 · L14 | [生命周期测试](../../../../server/internal/bootstrap/mcp_issue_lifecycle_test.go)及 [八种交错](../../../../server/internal/bootstrap/mcp_issue_atomic_test.go)以 31 项树、含归档后代及跨项目关系检验。删除只向可证全域覆盖的委托开放。工作区管理员兼项目成员删除非本人项，REST 降权和原生事务的两个先后顺序分别产生零份和一份效果。 |
| A7 · L9–14 | `TestEveryOperationCardOffersAValidExample`、`TestDelegatedFieldGroupsAreIndependent`、`TestMCPWriteConsentActionsAreDistinct` 遍历工具卡、分支、字段和授权说明。预览示例不带真实身份与可用凭据。实测按 [共享断言](../../../../e2e/fixtures/assert/mcp-operations.ts)核对各自独立数据副本。 |

## 自审修复

- 同一会话的本人验证只在签发时起算五分钟。审批列表另核对绑定会话和浏览器代次，换号后旧计划显示过期。批准只决定冻结计划，批准入口、令牌与会话不能互换。后续本人交接动作仍未登记。
- 授权按角色计算上限。状态、描述、标题、优先级、排期、标签、父项、指派、默认指派与提及可分别关闭。清空集合继承整组覆盖的授权、修订和批准。批量字段和嵌套新子项也受原字段控制，服务端拒绝旧目录残留参数。未选人员或词典读取权限时不得返回未授权候选。
- 旧回执一度仍会在丧失读取资格后展示变更字段和事件计数。`TestReceiptRedactsLostTargets` 先复现再修复。可读目标附编号、站内链接和新引用，失权、目标已消失或不匹配时仅保留必要状态。审批摘要引用公开名称并转义换行与方向控制字符，避免用户文本伪造系统步骤。
- 对等登记从 118 对增加到 124 对，M9 已有 L1–L14。分别在隔离副本中移走 L14 的 API 版本与替换共享断言，两次均被拒绝。主工作区的原始登记未受变异影响。

## 出口记录

- [批准和界面](P4-approvals.md)另记授权预设、表单、摘要和脱敏探针。定向前端 55 项。隔离 Chromium 38/38，三浏览器配置收集的 72/72，产物自测 3/3，扫描退出均为 0。故意断言失败和中断均使用合成数据。当前会话没有接入站点。
- 初轮生成物一致。静态检查发现部署文档测试文件格式，Knip 发现审批夹具冗余导出，修复后复核。首次完整 Go 测试三个业务分片通过，访客架构的调用与 SQL 两项和共享端口分类三处失败。按原规则修复树、关系和回读，登记端口读写，区分 `RecordDecision`、`EndExecution` 与纯判断、测试事务结束标记。三项定向复验均通过。恢复测试也跟进更名并格式化。最终 `go test -race ./internal/bootstrap -run '^TestMCP' -count=1 -parallel 3` 通过，覆盖 58 个顶层测试。

- 新增授权说明测试补齐并行声明后，`TestBootstrapTestsSayHowTheyRun` 与 `TestMCPWriteConsentActionsAreDistinct` 通过。原链接预览 `TestCrawlerLogsRedacted/page_connection` 曾出现预期关闭的端口仍收到请求的单次失败，独立连续 12 次通过，未改该模块及断言。重跑 `make gen-check`、`make lint`（50 项）、`make knip`、`make -j3 test` 全绿，`make test-web` 的 18 项任务通过，Web 应用 876 文件、10,911 项断言全部通过。Node 的 6 条 `TimeoutNaNWarning` 在 P3 也存在，不计为新失败。

- `make e2e` 首轮 882/892。六处失败来自工作区外键目录未登记 `mcp_operations`，四处来自 `jobsAtRest` 用 20 秒等待生产默认 1 分钟周期的恢复任务。核对历史键为不可空 UUID、唯一父表为键表、唯一级联子表为步骤表，再从工作区归属树排除。向回执表添加错误的 CASCADE 或 RESTRICT 都必须被检出。`config.test.yaml` 将恢复周期与其它周期测试任务对齐为 2 秒，开发和生产仍为 1 分钟，未放宽等待。`TestBuiltInProfiles/test` 先红后绿，配置和平台包通过。修正提交 `84afcf3ed`。
- 重新通过静态检查、Knip 和构建。相关 11 个故事文件 34/34，全量第二轮 **892/892**（4 workers）。产物检查退出均为 0。脱敏报告 38 条 M9 记录全绿，L9–L14 各 3 条。
- 最后一次跨浏览器复核初次为 71/72，Firefox 的 L14 页面版在归档流程中断。原脚本只等弹窗关闭，可能与详情页自身的跳转竞争。改为等待真实列表路径，恢复后直接在已回到的详情页操作，删除也断言实际路径。未改服务、数据断言和超时。三个浏览器各重复四次 **12/12**，完整复核 **72/72**，两轮产物检查退出 0。E2E 类型、格式、静态检查、配对和关键词再次通过。

## 结论

P4-A1 至 A7 均通过。P1–P3 三份写入移交已接收。转交 [P5 个人事务与文件](../handoffs/P4-issue-operations-personal.md)、[P6 管理和审计](../handoffs/P4-issue-operations-admin.md)、[P7 故障与恢复](../handoffs/P4-issue-operations-verification.md)。本轮未重置本地业务库，未注册外部客户端到当前会话，未开始小模型盲测。
