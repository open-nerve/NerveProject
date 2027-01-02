# P5 · 投稿、分诊与私人草稿复核

对应 [P5 规格 2.1、2.2 和 A1–A3](../specs/P5-planning-personal.md)、[实施计划 T1–T3、T11](../plans/P5-planning-personal.md)。路径 BS 为 `server/internal/bootstrap`，业务模块路径相对 `server/internal/modules`。此处记录自动化验收。P8 才进行会话注册和小模型真机试用。

## 业务入口和锁内复核

- `BS/mcp_intake.go` 经 `mcp/app/intake.go` 选读或规划路径。列表、计数、草稿读取和写入均使用 issue 根装配的原生实例。预览只读，可见项目及 OwnOnly 随受限身份进查询。执行从 `BS/mcp_native.go` 进入同一原生命令，权限保护与步骤回执复用 [P4](P4-native.md)。
- 投稿、分诊按原项目写门及工作项锁序执行。投稿删除加锁并重查子树、关系和完整文件选择。标重复还要检查目标可读、非自己、同项目及原生允许的状态。收集箱已关闭时拒绝明细和写，归档项目依原生可见性只读，两者均不计入待办。
- 保存、迁移、删除私人草稿沿 `issue/app/lock_draft.go`，工作区共享锁 → 源和目的项目按 ID 升序共享锁 → 草稿行更新锁。发布沿 `lock_draft_publish.go`，项目写门 → 工作区共享锁 → 项目原生创建锁 → 草稿更新锁。稿件和资产在同一事务中处理。
- 资产经 `asset/app/draft_assets.go` 和 `draft_impact.go` 共用原始选择器、绑定检查及实际迁移判断。预览遍历全部分页，执行按资产 ID 加锁。删稿单独匹配原 `DeleteDraftAssets` 影响，包括尚未完成上传的行及被原生逻辑提前删除的未来删除时间戳。核对资产 ID、属主与位置、存储修订、绑定和就绪状态。无法完整匹配时不执行。
- 在原生锁内重算影响并比对批准摘要，接续 `NativeHooks.Protect` 保护会话、资格、委托及操作步骤，再用新语句复核。原生命令负责活动、订阅、通知和文件迁移，回执拒绝会回滚整步。迁移后按实际新项目返回引用，已消费或已退出当前授权范围的草稿不重新发引用。

## 定向验收

测试位于 `BS/mcp_intake_test.go`、`BS/mcp_triage_test.go` 与 `BS/mcp_drafts_test.go`。HTTP 用例经真实 OAuth、MCP 入口和隔离 PostgreSQL，锁内断点通过原生端口注入。提示语的两个分支另用纯 Go 用例核对。

| 项目 | 检查和结果 |
|---|---|
| A1 范围与状态 | 五种有效状态逐一回读，计数只含 pending 和已到期暂缓。本人访客看不到其他提交人的结果和数量，能改自己标题，不能传优先级。简报有项目参数时只统计该项目，无参数按授权求和。 |
| A1 投稿与删除 | 默认指派及本人和默认负责人两份订阅随原生事务提交。缺默认指派授权、明确无人但原生仍会指派、指派语义矛盾都零写。拒绝三个终态删除，批准后被受理也不能继续删。分别撤 F.delete 和文件类 X 时宿主、资产、事件及队列快照不变，全权删除重放一次仍只有一份结果。 |
| A2 生效状态 | 暂缓缺日期、已过期的暂缓再取消、不存在或越域的重复目标、重复终局均拒绝。批准后变更受理默认状态使原计划失效。 |
| A2 组合动作 | `after_accept` 复用 P4 字段解析和预检。撤去 W.update 或 W.priority 时受理也未发生。第二步绑定第一步回执中的实际修订。注入第二步权限保护拒绝及回执失败，分别核对受理保留、优先级未变或原计划只补更新。重放不再产生受理活动。不可再继续时提示先查回执，仅对确认未提交的字段另办 `update_issue`。 |
| A3 私人载荷 | 同名其他作者和范围外项目从数量及列表排除。无项目草稿仅完整工作区连接可见。原始 JSON 按指定字段合并，未知键和未写字段保留，`base_updated_at` 绑定修订。过期或可能丢失现有描述图片时拒绝。 |
| A3 完整发布 | 按存储载荷核对 W.create、实际指派、排期、提及、默认指派及迁移授权。逐一撤去 W.assign、W.schedule、D.mention、W.default 和 F.transfer，检查原稿、任务及文件。待上传、批准后新加附件、缺任一删文件授权均阻断。原生 `TestDraftAssetPublishRollback`、`TestDraftAssetsMoveRollback` 与新增消费后回执失败断点覆盖回滚，按原单查证只发布一次。 |
| A3 跨项目 | 缺目标范围不能迁移。无文件可不授 F.transfer，有文件时两端须授予且本人批准。核对文件随稿移至实际目标、发布后转属正式任务、独立删稿随删文件。 |

首轮反例检出未接分支、错误的预期默认状态和回执路径。自审复现 `unassigned=false` 被当作默认值、指定项目简报累计了范围内其他项目待办、超长中文标题使整页超出 4096 字节、受理后原审批失效仅给通用提示。修订后按真实编码预算仅在必要时缩短展示标题并标记，引用、修订、分页位置完整保留。换筛选复用游标拒绝。

在 server 目录完成下列回归。

- `go test ./internal/bootstrap -run '^TestMCP(Intake|Triage|Draft)' -count=1`，22 个定向测试全部通过。
- `go test ./internal/bootstrap ./internal/modules/issue/... ./internal/modules/asset/... ./internal/archtest -run '^Test(Draft|IssueDraft|ADraft|Intake|MCP(Intake|Triage|Draft)|EveryRead|BootstrapTestsSayHowTheyRun)' -count=1`，原业务、访客读取守卫及测试登记通过。
- `go test ./internal/modules/mcp/app ./internal/modules/issue/app ./internal/modules/asset/app -count=1` 通过。

## 三端故事

页面使用实际控件，REST 使用各操作者个人令牌，MCP 使用独立授权码和 PKCE 客户端。三者按同一数据库断言核对。环境初始化和测试断言之外，MCP 主流程只发协议调用及授权、本人审批请求。

| 故事 | 入口 | 共享断言 |
|---|---|---|
| L15 | `e2e/stories/mcp/l15-intake-{page,api}.spec.ts`，访客投稿并编辑，管理者删除 | `expectIntakeState` 核对编号、本人范围、状态、默认指派与双行删除 |
| L16 | `l16-triage-{page,api}.spec.ts`，管理者受理并提升优先级 | `expectTriageOutcome` 核对默认状态、原生活动和实际通知顺序 |
| L17 | `l17-draft-publication-{page,api}.spec.ts`，成员编辑带实传附件的私人草稿并发布 | `expectDraftPublication` 核对修订、未改优先级、原稿消费、正式编号和原文件转属 |

八个新增脚本及断言经格式、静态检查和 E2E 类型检查。浏览器运行由阶段统一隔离执行，最终结果以 P5 验收记录为准。

首轮 Chromium 暴露 L15 创建页编辑器等待不足、同一授权浏览器切换账户及 L16 二次授权未显式保留原连接。页面现等待编辑器、选中反馈与标题就绪，管理员、访客各持独立授权浏览器，第二次授权保留并区分原连接。阶段协调者重跑后 **Chromium 9/9 通过，621 次断言**。以下仅记录私有报告 `p5preview2.json` 的白名单计数，不保存请求正文、访问令牌、签名地址或审批内容。

| 故事 | 页面 | REST | MCP | 总计 |
|---|---:|---:|---:|---:|
| L15 | 33 | 27 | 150 | 210 |
| L16 | 32 | 31 | 128 | 191 |
| L17 | 42 | 37 | 141 | 220 |

## 授权交叉复核

使用最小差异授权在真实 OAuth 和 MCP HTTP 入口复现并修复下列问题。测试只记录判定和库内效果。

| 场景 | 首轮观察 | 修订和验收 |
|---|---|---|
| 撤去 `W.title` | 原草稿改名仍返回 HTTP 200 | 草稿创建和修改、投稿改名、受理补丁改名均返回 HTTP 400 与 `-32602`，不产生操作单。投稿必填标题保留 `W.submit:title` 原语义 |
| 缺 `R.issue` 或其 `issue` 字段 | 仍列出需要解析工作项或返回新编号的动作 | 投稿写入、全部分诊动作、发布及草稿父项选择均按读依赖收窄。保留独立的投稿列表和草稿列表 |
| 受理后补丁 | 原值校验已拦截未授权截止日清除，但参数说明未同步收窄。孤立修订可被忽略，已授权的集合清除又被拒绝 | 按实际授权的标量和集合覆盖字段生成 `clear`。仅受理不能带修订。替换或清空集合须有对应字段、覆盖权限和修订，禁止同集合同时增减。审批本身未写业务，继续后只清除负责人，原截止日保持 |
| 只读草稿 | 查看摘要仍引导编辑和发布 | 返回摘要、修订和准备状态，不提示写操作 |

回归见 [目录反例](../../../../server/internal/modules/mcp/domain/personal_catalog_test.go) 与 [OAuth、HTTP、数据库断言](../../../../server/internal/bootstrap/mcp_consent_test.go)。`mcp/domain`、`mcp/app` 全包单测通过。隔离 PostgreSQL 上 `go test ./internal/bootstrap -run '^TestMCP(Personal|Intake|Draft|Triage|WriteConsent|WriteThroughProduction|ResumeAfterReceiptFailure)' -count=1` 通过 33 项，含原工作项写入和中断恢复。
