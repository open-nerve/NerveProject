# M9 / P5 评审 · 规划、协作和个人操作

## 交付范围

[计划](../plans/P5-planning-personal.md)的 11 项任务补入 18 个工具，至此完整范围 35 个。原生业务模块持有读取条件和写事务，MCP 负责筛选分支、标识解析、预览、审批、幂等和输出。目录中出现一个工具只代表至少有一个可用分支。每次执行按当前项目再投影，写入前在锁内复核授权。旧连接不会自动获得新的字段、附件绑定或本人交接权限。

## 验收矩阵

| 验收 | 故事与断言 | 自审与证据 |
|---|---|---|
| A1 | L15 · `expectIntakeState` | [投稿](P5-intake.md)按当前有效状态和 UI 可达性处理。访客限本人，过期暂缓按待处理，禁用与归档按页面限制。批准后转正或缺少级联删除权时零写。 |
| A2 | L16 · `expectTriageOutcome` | [分诊](P5-intake.md)覆盖默认状态变化、重复目标不可读、暂缓恢复和第二步部分提交。撤销 W.title、W.schedule 或 R.issue 后，投影与实际调用均不再接受所需字段。清空集合与覆盖要求修订和相同的附加权限。 |
| A3 | L17 · `expectDraftPublication` | [私有草稿](P5-intake.md)复核完整原稿、修订、宿主、隐含指派、提及、迁移和删除集合。未准备好或影响变化时中止。消费后重试只产生一个编号。 |
| A4 | L18 · `expectPlanningEffects` | [计划与结转](P5-planning.md)区分选中项和整轮、归档重合、当地日期跨界、零项和 30 项转移。`TestMCPPersonalPlanDictionaries` 覆盖迭代和模块词典到详情的引用。 |
| A5 | L19 · `expectInboxState` | [通知与分批证据](P5-handoff.md)覆盖交错时间、分栏、跳锁、1001 行及第二批中断、撤权、其他页签和回执失败。本人只确认一份筛选，回执只归因于本操作。 |
| A6 | L20 · `expectPersonalNavigation` | [视图与偏好](P5-planning.md)和[范围补审](P5-handoff.md)覆盖过期筛选、他人视图、工作区访客、四类偏好、限定连接和 OwnOnly。含近期访问裁剪、文件夹影响的动作要求完整覆盖。单项收藏删除仍逐条判断。 |
| A7 | L21 · `expectFilePlacement`、`expectDraftFilePlacement` | [受控上传和失败撤回](P5-asset-boundaries.md)与[交接](P5-handoff.md)覆盖同会话、切号、代办拒绝、媒体类型、绑定阶段、跨宿主、撤权和存储中断。详见下文。 |
| A8 | L15–L21 与既有 M4–M7 | [目录矩阵](../../../../server/internal/bootstrap/mcp_consent_test.go)覆盖 3 种工作区角色、3 种项目角色、3 种 scope 和 2 种归档状态。读授权去掉写提示，示例按剩余字段生成。[交接失败保护](../../../../e2e/selftests/mcp-artifacts.spec.ts)另测失败与取消。 |

## 复审补充

- **覆盖变化。** 初次准备曾丢掉无项目草稿这个来源。加密计划现在单列完整覆盖要求，冻结参与的项目与成员代次。旧 ID 全部仍有效但新增了未授权项目，或已纳入新项目，都不能沿用旧批准。[计划回归](../../../../server/internal/modules/mcp/app/personal_step_test.go)和[新建项目后的真实交接](../../../../server/internal/bootstrap/mcp_file_recovery_test.go)覆盖两类变化，后者核对没有文件预留。
- **对象和权限。** 同名副本批准页原先缺来源编号。现在显示源和目标的工作项编号，草稿使用转义后的截短标题和区分标记。收集箱宿主按 W.edit_intake 判定，正式项按 W.update，准备后转正不能用旧批准写。文件列表游标绑定原宿主和授权，长名称按实际编码预算分页。详见[文件交接回归](../../../../server/internal/bootstrap/mcp_file_handoff_test.go)。
- **发布与清理。** [复制测试](../../../../server/internal/bootstrap/mcp_file_copy_test.go)在预留、封存、最终提交、撤权、回执回滚、源变化和草稿失败之间切换。失败只撤回匹配的未发布候选，已发布副本在掉线后仍保留。[上传中断](../../../../server/internal/bootstrap/mcp_file_recovery_test.go)在实际提交后中断结算，有精确回执与模块证据才结算成功，缺证据保持未知。两种情况均只产生一次绑定活动。升级顺序及旧解码器限制见[部署说明](../../../../README.md#外部-agent-委托)。
- **测试可靠性。** 首轮发现页面乐观删除早于数据库提交，改为等待实际删除响应。WebKit 的临时 HTTPS 页面还需要 S3 测试夹具接受本机 HTTPS 来源，上传走专属回环证书，保留原 Host 和签名。测试夹具仍只管理自己的 HTTP 回环存储服务，生产传输和授权配置保持不变。

### 从页面到工具的附件复制证据

[P1](P1-business.md)只证实编辑器复用图片，不能据 REST 有接口直接开放所有用途。这次为两类附件目的分别补证。普通页面没有声称存在一键复制按钮。等效性比较的是同一个人能否取得源内容、能否在目标添加附件，以及最终字节、元信息、绑定和生命周期。

| 入口 | 工作项附件和本人草稿附件 |
|---|---|
| [页面](../../../../e2e/stories/mcp/l21-file-placement-page.spec.ts) | 浏览器点击原件下载，读取真实字节，通过文件选择器上传到第二项或草稿。保留原件，删除原件后重新打开目标，仍可下载。 |
| [PAT](../../../../e2e/stories/mcp/l21-file-placement-api.spec.ts) | 调用原生 duplicateAsset，源和两个目标拥有独立 ID。已绑定副本和删除后的副本均复查。 |
| [自动化委托](../../../../e2e/stories/mcp/l21-file-placement-page.spec.ts) | 只交给模型元信息和受限引用。实际上传和打开由本人处理，复制单独核对源与目标。重复续办仍只产生一份目标，另一个目标为本人草稿。 |
| [共用断言](../../../../e2e/fixtures/assert/mcp-personal.ts) | 按宿主全部记录验证唯一性、类型、名称、大小、MIME、字节、归属和绑定。仅原生 UI 途径重新上传，API 和委托走原生复制，存储来源按事实保留。 |

`TestMCPFileBrowserCompletionAndNewComment` 在收紧前证实待发评论可申请复制，修复后拒绝，正文与有效引用一同提交后才绑定。`TestMCPFileCopyBindsOwnDraftAndBack` 另测往返本人草稿。工具不支持指定任意附件用途、评论目的、正文替换、签名读取地址或本机路径。

## 出口记录

- **先红后绿。** 原生 `TestAssetDuplicateAuthorizationAndBytes` 对同一请求直接重复复制，断言不同对象。委托测试重复续办只留下一个可发布副本。对临时副本删除 L21 API 文件或移除共用断言，parity 均拒绝。原先 7 条临时登记全部改为实际配对，现为 131 对、34 个有理由的例外，仅 L22–L27 仍有 M9 到期要求。
- **自动化测试的自审。** 初次全量 Go 检出通知端口未优先传播上下文取消和 9 个未分类的端口。修复后复验并重新全量通过。工作区目录夹具对新外键先报 2 与 3 不符。现在精确验证预留和步骤同随操作清理，移除预留外键或改 RESTRICT 必须失败，恢复后再对照原目录。前端测试项目类型、格式和 lint 单独复跑通过。
- **后端门禁。** `make gen-check`、`make lint`（50 项）、`make knip`、`GOMAXPROCS=8 make -j3 test` 通过。`go test -race ./internal/bootstrap -run '^TestMCP' -count=2 -parallel=3` 通过 122 个测试各两次，共 244 次，无跳过。权限继承、事务、断线恢复和回执均使用真实 PostgreSQL 测试库。
- **额外浏览器门禁。** 首轮 116/117，WebKit 的 S3 场景经两步修复后 117/117。补齐页面真实复用和 PAT 对照后 120/120。将三端草稿目标统一到 WEB 并加 MCP 草稿回读后，L21 在三浏览器共 12/12。另有 5/5 失败取消与相邻普通用例。各次测试均检查隔离产物，未检出敏感标记或文件原文。
- **完整前端与端到端。** `make test-web` 18/18，主应用 876 个文件、10,919 项测试，八份测试摘要合计 978 个文件、13,637 项。`make e2e` 四个 worker，918/918，含 62 条隔离记录，每条均有断言。L15–L20 各 3 条，L21 包含本地和 S3 共 6 条。产物扫描退出 0。
- **文档与清单。** 原 169 个 REST 操作、83 项动作与新增 11 个同源操作核对，43 个工具设计项、日常 12 项和 14 处复审追溯完整。公开使用与部署说明、[页面](../../web-pages.md)、[前端差异](../../frontend-changes.md)及[能力差异](../../plane-diff.md)一并更新。

## 结论

P5-A1 至 A8 通过。已接收 P1 业务入口与附件、P2 本人交接、P3 读取扩展和 P4 事务范围。余下的管理与机密动作交 [P6](../handoffs/P5-planning-personal-admin.md)，故障、权限变化和浏览器验证交 [P7](../handoffs/P5-planning-personal-acceptance.md)。当前证据来自隔离自动化环境，未连接会话内的真实 Agent。
