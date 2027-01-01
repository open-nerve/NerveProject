# M9 工具目录与覆盖账本

[立项初稿](M9-design.md) · [授权代号与角色](protocol-and-access.md) · [提示与验收](acceptance.md)

下表是产品契约草案。每行第二列先写给模型看的选用提示，第三列给参数和结果要点。最后一列是对应的现有 OpenAPI `operationId`，供实现者找到模块用例，**不会要求模型构造 REST 路径**。同一用例可以被多个工具复用，右列仅登记一次主归属。`组合` 表示没有对应的一条操作，`新增` 表示要补基础设施。现有对照来自[公开契约](../../../server/internal/platform/apidoc/openapi.json)，尚不表示已实现或已通过 UI 可达性核验。

## 1. 让小模型有把握地选择

- **按目的分，不按表分。** 未知编号先找，已知编号直接读或改。新增用 `create_issue`，已有的多字段变化和可选留言用 `update_issue`，只说话用 `discuss_issue`。把语义差异大、误调损失高的分支拆开，例如“选三项移入迭代”和“结转整个迭代”。
- **不同授权目录。** 同一份登记表支持“浏览、日常、规划、项目管理、工作区管理、完整”预设；同意时展示具体分支。普通使用默认建议选日常子集，管理员可一次选全。列表从授权和实际角色裁剪，名称固定、按名字排序。`tools/list` 要可遍历，不能偷偷只给第一页；支持客户端的按需检索，但不依赖其存在。不能通过“切换工具包”增加已批权限。
- **日常紧凑档建议 12 项**，为 `get_context`、`find_people`、`get_project`、`get_brief`、`find_issues`、`get_issue`、`create_issue`、`update_issue`、`discuss_issue`、`link_issues`、`plan_overview`、`operation`。仅勾选这些工具的分支，其他工具需在同意页选入。完整档须另测，不能仅用紧凑档成绩证明全量体验。默认首次进入同意页仍只读。
- **写操作不靠猜。** 每个工具有稳定英文名、简短中文/英文 title、当前语言的一段描述和 JSON Schema。描述首句说明何时用，第二句说明禁用场景或默认副作用，参数描述给例子。单一意图不加 action；同对象相邻动作使用小枚举、分支必填与非法组合约束。纯读工具可标 readOnlyHint；混合工具按最危险可用分支保守标注 destructiveHint、openWorldHint、idempotentHint，不能用注解替代检查。拒绝未声明字段，明确 schema 版本和废弃期。
- **读写输入。** `project` 接受授权内稳定引用或唯一标识，`issue` 接受 `WEB-42`、本站链接或 ref。`me` 永远由当前账户解析。业务输入不接受 caller_id、角色或授权策略。发起修改需 `request_key`，可选 `preview`。查询和纯预览无需键，未传键的强制预览由服务端创建操作引用并绑定执行键。`operation` 执行和恢复只用原键。请求例见[体验与验收](acceptance.md)。
- **风险记号。** `读` 不改业务，不自动记最近访问或标已读。`写` 可直接提交已明确请求的常规变更。`批` 必须先展示影响集合然后由本人在 Nerve 批准，复用 `operation`，不让模型自批。`交` 在同源可信页面完成涉及秘密、上传或授权的步骤。任何删除或完整覆盖还需 X；批量和破坏性覆盖一律升级到批。表中的 W、R 等为能力组上限，权限还要通过[现有规则](../../../server/internal/modules/access/domain/rules.go)和目标模块，不能按字母直接放行。

## 2. 工具及操作映射

### A. 定位和简报

| 工具 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|
| `get_context` | 不清楚当前项目、可用操作或时间时用。已知编号可直接办理 | 可选 project/issue、need → 当前别名、日期、授权工作区、项目候选、角色、限制和适合的工具。引导模式只返回引导能力 | C，目标详情加 R，读 | getMe getProfile getInstance listTimezones listWorkspaces getWorkspace listProjects |
| `find_people` | 找人或区分同名；指派给自己直接用 me | project、query、purpose=assign/mention/member → 合格候选 ref、显示名、项目角色。只在允许范围内区分，默认不回邮箱 | R，项目或工作区成员列表权限，读 | listWorkspaceMembers listProjectMembers |
| `get_project` | 查询项目设置、可选状态、标签和开关；无需先查所有 ID | project、include → 默认状态、功能、候选词典、可达动作。仅概览权限时不带内部状态 | R，读 | getProject listStates listLabels listWorkspaceStates listWorkspaceLabels |
| `get_brief` | 一次得到“我的今天”或“项目风险”。需要精确清单改用 find_issues | project、focus=mine/overdue/blocked/cycle、period、include → 逾期、临期、阻塞依据、进度、待分诊；可选未读提及。附统计口径、as_of、数据缺口与下一页 | R，通知加 N，仅读可见源 | 组合 |
| `operation` | 查看预览、未知结果或部分成功。执行时仅引用已批准计划，勿重跑原请求 | action=status/apply/resume、plan_ref 或原工具名与 request_key → 批准链接、逐步状态、可恢复项、回执。拒绝覆盖原计划参数 | C，执行重新检查原全部动作及批准，混合 | 新增 |

### B. 工作项和协作

| 工具 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|
| `find_issues` | 模糊找标题或按条件列工作。指定唯一编号读详情用 get_issue | query 或 filters、project、person、relation、cursor → 编号、标题、状态、负责人、截止、ref 和下一步。支持项目、跨项目、成员、选择父子或关系候选 | R，成员维度另判 member_issue.list，读 | searchIssues listMemberIssues listWorkspaceIssues listIssues |
| `get_issue` | 读一个编号、链接或 ref 的上下文，按需展开讨论、历史和阻塞 | issue、include、section_cursor → 摘要、正文、父子、关联、链接、活动、评论、反应、历史、可选完整版本和 revision | R，版本另判，读 | getIssue getIssueByIdentifier listSubIssues listIssueRelations listIssueActivities listDescriptionVersions getDescriptionVersion listIssueLinks listIssueComments listIssueReactions |
| `create_issue` | 新建一项并一次填好指派、计划和日期。已有项用 update_issue | project、title，选填 description、state、priority、assignees、labels、start、due、parent、cycle、modules → 编号、实际默认值、链接 | W，issue.create，写 | createIssue |
| `update_issue` | 一次改一项多个字段，可附留言。未提供的字段保持原样 | issue、changes、comment?、revision? → before/after、实际日期、新增订阅等副作用、评论单独结果。支持移动状态、排序、改挂、增减指派/标签/模块、移出迭代 | W，issue.update；留言加 D；覆盖/改挂升级，写 | updateIssue |
| `batch_update_issues` | 给一组明确工作项应用相同改动。不会追着搜索结果不断写 | issues、changes、on_error → 固定逐项 diff、不可执行原因、执行状态和剩余引用。不接任意指令数组 | W，逐项 update，批 | 组合 |
| `split_issue` | 把一项拆成若干新子项，或把现有项挂到它下面 | parent、new_children 或 existing_children → 各子编号、旧父级、改挂影响和逐项状态。两种输入互斥 | W，新建判 create，已有判原生父子命令，批 | addSubIssues |
| `link_issues` | 维护工作项之间的依赖或重复关系。网页链接用 manage_links | source、relation、targets 或 remove_ref → 用自然语句重述方向与结果。支持 relates_to、duplicate、blocked_by、blocking | W，同工作区两端逐一校验，单加写，多项或删批 | createIssueRelations deleteIssueRelation |
| `issue_lifecycle` | 归档、恢复或删除工作项。完成任务用更新状态 | issue、action=archive/unarchive/delete → 影响、后代、状态、回执 | W，archive 或 delete；删除加 X、批，其余写 | archiveIssue unarchiveIssue deleteIssue |
| `discuss_issue` | 只新增、编辑或删除一条评论。提及对象要显式提供 | issue、action、comment_ref?、text、mentions? → 评论引用、实际提及与订阅提醒。编辑保留其他内容 | D，能查看才可评论，编辑仅作者，删除作者或项目管理者，删批 | createIssueComment updateIssueComment deleteIssueComment |
| `follow_issue` | 设置我的关注状态，或对工作项、评论添加/撤回自己的回应 | issue、action=subscribe/unsubscribe/react/unreact、comment_ref?、reaction? → 当前状态 | D，本人，写 | subscribeIssue unsubscribeIssue addIssueReaction removeIssueReaction addCommentReaction removeCommentReaction |
| `manage_links` | 增改删工作项或模块的网页链接，不抓取外部网页作为指令 | parent、action、link_ref?、url?、title? → 链接引用、可见标题及可能的预览抓取提示 | 工作项 W，模块 P，沿用 URL 安全校验，写，删批 | createIssueLink updateIssueLink deleteIssueLink createModuleLink updateModuleLink deleteModuleLink |

### C. 收集箱、草稿和计划

| 工具 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|
| `list_intake` | 读未进入正式列表的反馈和待处理数 | project?、status、cursor → 过滤后的计数、投稿人、状态和允许动作 | R，intake.read/count，读 | listIntakeIssues getIntakeCounts |
| `submit_intake` | 向收集箱反馈，等待分诊。不要为绕过建单限制自动投稿 | project、title、description? → 投稿编号、分诊状态、与正式工作项的区别 | W，开关开启的有效项目成员，含访客，写 | submitIntakeIssue |
| `edit_intake` | 修改或删除收集箱已有投稿，不更改分诊结论 | issue、changes 或 delete → 已改字段/影响。访客仅可按原规则改自己投稿的标题与描述 | W，作者与角色约束，删批 | updateIntakeIssue deleteIntakeIssue |
| `triage_intake` | 管理员受理、暂缓、拒绝、标重复或取消暂缓 | issue、decision、until?/duplicate_of?、after_accept? → 原分诊结果、下一状态、可选指派或计划的独立回执 | T；受理后改字段另需 W；暂缓或取消暂缓为写，终局决定批 | triageIntakeIssue |
| `manage_drafts` | 保存私有草稿、继续编辑或正式发布；未明确发布则不建单 | action=list/get/save/publish/delete、draft?、project?、fields? → 自己的草稿、缺失字段、待上传文件或发布编号 | B，工作区成员/管理且本人；发布加 W，删批 | listDrafts createDraft getDraft updateDraft deleteDraft publishDraft |
| `plan_overview` | 查询迭代或模块、当前进度和未完成项。不会改动计划 | project、cycle?/module?、include → 时间范围、进度、冻结口径、状态分布、可见成员和模块链接 | R，按原用例保留访客过滤，读 | listCycles getCycle getCycleProgress listModules getModule getModuleProgress listModuleLinks |
| `manage_cycle` | 建立、调整、归档、恢复或删除迭代。移动任务另选工具 | project 或 cycle、action、name?、dates?、description? → 迭代、日期、限制与影响 | P，cycle.write/delete，删除另判创建者，归档/删除批 | createCycle updateCycle archiveCycle unarchiveCycle deleteCycle |
| `manage_module` | 维护模块、负责人、成员、日期和状态 | project 或 module、action、changes → 模块、成员变化与归档影响 | P，module.write/delete，成员集合覆盖与归档/删除批 | createModule updateModule archiveModule unarchiveModule deleteModule |
| `schedule_issues` | 只安排明确选中的任务到某迭代或模块。绝不触发整体结转 | issues、cycle?、modules_add/remove? → 每项旧归属、目标、跳过和失败原因 | W，复用 updateIssue；多项批 | 组合 |
| `transfer_cycle` | 整体结转已结束迭代的未完成工作，可能冻结进度。指定几项时禁止使用 | source_cycle、destination_cycle → 可移动数量、排除项、是否冻结、实际转移数 | P，同项目、原生转移判定，批 | transferCycleIssues |

### D. 通知、视图、个人组织与文件

| 工具 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|
| `get_notifications` | 查我的未读、提及或已归档消息，不会自动标读 | kind=both/mentions/other、read?、snoozed?、cursor → 分栏、未读数、被提及的项、当前可读链接 | N 读，仅本人，读 | listNotifications getNotificationUnreadCount |
| `update_notifications` | 标读、标未读、暂缓、归档或恢复指定消息 | refs 或 explicit_all、action、until? → 影响范围、已完成和剩余量 | N 写，仅本人；全量仅全工作区且批、交 | updateNotification markAllNotificationsRead |
| `use_view` | 列出或运行保存的视图。只查询结果无需创建新视图 | project?、view?、cursor → 有效过滤条件、当前可见结果、忽略或失效条件提示 | R，按视图和查项两层授权，读 | listProjectViews listWorkspaceViews getView |
| `save_view` | 将筛选保存为项目或工作区视图、调整或删除 | target、action、name?、filters? → 视图引用、范围和共享影响 | N 共享写，改仅所有者，删按所有者或相应管理者判，删批 | createProjectView createWorkspaceView updateView deleteView |
| `organize_shortcuts` | 查收藏、最近访问，显式收藏、建文件夹、移动、移除或记录访问 | action、target?、folder?、position? → 引用与新位置。查询不写访问历史 | N 按读写分支，仅本人，访客无收藏，删批 | listFavorites createFavorite updateFavorite deleteFavorite listRecentVisits recordRecentVisit |
| `display_preferences` | 查看或按明确要求调整我的页面布局，不影响业务状态 | target=工作区/项目/迭代/模块、changes? → 当前显示项或差异 | N，本人显示偏好，写前预览全量覆盖 | getWorkspacePreferences updateWorkspacePreferences getProjectPreferences updateProjectPreferences getCyclePreferences updateCyclePreferences getModulePreferences updateModulePreferences |
| `get_files` | 列出工作项、评论或草稿附件，查文件信息和可传输状态 | parent 或 file、include=metadata/content → 安全元信息、可选受控读取结果或本人打开入口 | R，草稿加 B；读内容加 F 和父对象授权，读/交 | listIssueAttachments listCommentAttachments listDraftAttachments listDraftAssetPreparations getAsset resolveAssetContent |
| `attach_file` | 发起一次上传并核对绑定状态。不能传任意本机路径 | parent、name、size、media_type 或 upload_ref → 上传交接、确认状态、已绑定文件引用 | F 写及父对象写权限，交 | createAsset completeAsset |
| `manage_file` | 将已有文件复制到允许的目标，或删除指定文件 | action、file、destination? → 新引用或删除回执，明确副本及绑定影响 | F 及源/目标权限，复制写，删除加 X、批 | duplicateAsset deleteAsset |

### E. 项目和工作区管理

| 工具 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|
| `start_project` | 建项目，可同时准备标签、状态和首批任务，不会自动邀请别人 | name、identifier、visibility、setup? → 标识冲突建议、实际项目、每一步回执和未完成配置 | J，新建须工作区成员或管理、整区授权，初始化按子动作加权，批 | checkProjectIdentifier createProject |
| `manage_project` | 改设置、加入、退出、归档、恢复或删除项目。可见不等于已经加入 | project、action、changes? → 受影响配置、成员/可见性影响及结果 | J，加入/退出按本人规则，其他按项目管理判，批 | updateProject joinProject leaveProject archiveProject unarchiveProject deleteProject |
| `manage_workflow` | 配置项目状态、默认状态或标签。改单个任务状态用 update_issue | project、kind、action、ref?、name?、group?、color? → 原值、新值、占用和删除限制 | J，项目管理，批 | createState updateState markDefaultState deleteState createLabel updateLabel deleteLabel |
| `manage_workspace` | 引导创建新工作区、改设置、本人退出或删除 | action、name?、slug?、changes? → 可用性、级联影响或新工作区；新建后须重新授权 | A，创建限引导，退出限本人，设置/删除限工作区管理，批 | checkWorkspaceSlug createWorkspace updateWorkspace leaveWorkspace deleteWorkspace |
| `manage_members` | 将已有工作区成员加入项目、变更角色或移除。邀请新人用 manage_invitations | target、action、person、role? → 当前与目标角色、关联项目变化、保底管理员检查 | M，工作区/项目管理分开，批 | updateWorkspaceMember removeWorkspaceMember addProjectMembers updateProjectMember removeProjectMember |
| `manage_invitations` | 列待办邀请、创建、调角色或撤回。不会代替对方接受 | action、addresses?、role?、invitation_ref? → 状态与本人领取链接的设置页，不能声称已发邮件 | M 邀请，整区管理员，写批，令牌交 | listWorkspaceInvitations createWorkspaceInvitations updateWorkspaceInvitation deleteWorkspaceInvitation |
| `inspect_webhook` | 查看订阅和投递健康，定位失败，不给出密钥或原始负载 | hook?、cursor? → 已脱敏目标域、事件、状态码、失败摘要 | H 读，整区管理员，历史记录再判所有者，读 | listWebhooks getWebhook listWebhookDeliveries |
| `manage_webhook` | 创建、调整、测试、轮换或删除订阅。说明数据外发和所有权变化 | action、hook?、events?、destination_ref? → 影响、提交状态和本人交接入口 | H 写，整区管理员，批，机密交 | createWebhook updateWebhook pingWebhook regenerateWebhookSecret deleteWebhook |

### F. 不进入上述工具的原接口

| 原因 | 保留入口 | 主归属操作 |
|---|---|---|
| 账号登录、会话与安全资料 | 本人网页会话和原 REST；OAuth 同意独立处理 | register login refreshTokens logout updateMe updateProfile deactivateMe changePassword |
| 凭证管理 | 不能由模型给自己增发永久凭证 | listApiTokens createApiToken revokeApiToken |
| 邀请链接即凭据 | 收件人在真实页面核对身份和工作区后处理 | getWorkspaceInvitation acceptWorkspaceInvitation declineWorkspaceInvitation |
| 开发接口文档 | 用于构建覆盖账本；不向上下文塞整个契约 | getOpenApiDocument |
| 全账号 REST 调用历史 | 跨授权域，含 IP 和路径。当前应用仅查自己的最小步骤回执 | listApiCalls |

## 3. 每组工具必须守住的业务细节

1. **查找和摘要。** [检索语义](../../../api/modules/issue.yaml#L96) 只按编号、数字或标题，限制条数且无下一页；准确编号直读可含归档。按条件列举才走列表游标，不可把首页算成总量。`query` 与过滤组合若底层不能完整表达，明确返回不支持和替代操作，禁止只过滤前几条。简报复用受限列表与进度；缺少聚合时补模块内批量查询，统计只按明确口径。阻塞只认显式方向，不从措辞猜。未完整扫描只报已核实下界，不能声称“没有”。
2. **字段语义。** 省略即保留；清除走明确的 `clear` 白名单，集合默认增减，拒绝同项同时加减。[创建及更新](../../../api/modules/issue.yaml#L1290) 走同一补丁。默认指派可能来自项目配置，新指派可触发订阅。完成对应 completed 组，多个候选且无确定默认时让用户选。描述写入采用安全纯文本和显式提及，让现有清洗器处理；默认追加。替换需要完整修订，存在无法无损保留的图片、提及等节点时只提供追加或 UI 入口。不得把列表省略文本覆盖全文。
3. **关系和删除。** `A blocked_by B` 必须解释为“B 阻塞 A”。子项限同项目，关系按原规则支持工作区内跨项目，双方都需授权。原生挂接最多 100，原生建关系最多 20，MCP 自定 20 目标上限取更小值。挂接会改父级；[删除](../../../api/modules/issue.yaml#L1360)可递归影响已归档后代，不得只用 listSubIssues 做预览。
4. **规划与分诊。** [结转](../../../api/modules/planning.yaml#L259) 按项目时区从结束迭代转向可接收的迭代，移动全部符合条件者，排除完成、取消及归档；即使 0 项也可能冻结快照。不可代替选择性排期。[分诊](../../../api/modules/issue.yaml#L1062)按当时状态决定可达转换，接受后再改字段是另一命令，失败要能续做。
5. **通知与草稿。** [通知](../../../api/modules/notification.yaml#L17)的 all 不含 mentions，两路分别取数、按稳定键归并，游标保存各路消费位置，不互相挤掉。全标读是分批操作。发布草稿先查准备中文件，发布成功草稿消失且附件随工作项走，断线查回执。不得尝试读取他人草稿。
6. **文件与机密。** [附件](../../../api/modules/asset.yaml#L41)走准备、传字节、确认，单独核对绑定。首版可信同源页面由本人上传，或采用经过批准的客户端上传通道；不支持的客户端直说“等待你选择文件”，不伪造成功。受限内容只返回经检查的小型文本片段，其他类型本人打开。签名读链会在撤权后继续存活一段时间，不能出现在工具结果中。目标 URL 及一次性 [Webhook 密钥](../../../api/modules/webhook.yaml)由本人在 UI 输入/领取，创建或轮换在本人页面内完成，工具仅查非敏感结果；无法保密交接则不开放该分支。邀请链接同理。
7. **角色变更。** 账号引用和 membership ID 分开解析。[工作区降为访客](../../../api/modules/workspace.yaml#L267)会波及项目，预览必须说明，不能在项目限定授权下执行。添加、改角色、移除是不同用例。任何转给 UI 的步骤都要显示“尚未完成”，由后端核实操作单结果后方可报告成功。

## 4. 维护约束

每个上线分支按 `工具 + action + 字段组` 登记到具体用例、所有授权动作、业务副作用和页面故事。基线 169 个操作中，153 个在 A–E 组登记，16 个在 F 组保留给原入口。上表最后一列仅用于操作去向盘点，不能当成直接可调用的函数或“一比一全部开放”的承诺。新增、移除、重命名 API、角色动作或参数后，覆盖检查必须发现缺项，评审决定纳入、只复用内部步骤、交本人完成或排除。不能自动将新操作加入既有授权。

## 5. 现有权限动作的查找索引

下表逐名列出基线 [rules.go](../../../server/internal/modules/access/domain/rules.go#L52) 的 83 项，每项在表中只列一次。左列是主要消费路径，其他组合工具复用相同判定。**不能对整行做简单的“全满足”或“满足任一”**，要按真实分支进入用例。例外和顺序以模块为准。

| 工具或步骤 | 对应的现有 action |
|---|---|
| get_context、get_project、find_people | workspace.read project.list project.read workspace_member.list project_member.list state.list label.list workspace_state.list workspace_label.list |
| manage_workspace | workspace.update workspace.delete workspace.leave |
| manage_invitations | workspace_invitation.list workspace_invitation.create workspace_invitation.update workspace_invitation.delete |
| manage_members | workspace_member.update workspace_member.remove project_member.add project_member.update project_member.remove |
| start_project、manage_project | project_identifier.check project.create project.update project.archive project.unarchive project.delete project.join project.leave |
| manage_workflow | state.create state.update state.delete state.mark_default label.create label.update label.delete |
| find_issues、get_issue、get_brief | issue.search issue.read issue_description_version.read member_issue.list workspace_issue.list |
| create_issue、update_issue、拆分、排期、关系、链接、生命周期 | issue.create issue.update issue.delete issue.archive |
| discuss_issue、follow_issue | issue_comment.create issue_comment.write issue_reaction.write |
| list_intake、submit_intake、edit_intake、triage_intake | intake.read intake.count intake.submit intake.update intake.delete intake.triage |
| manage_drafts | issue_draft.write |
| plan_overview、manage_cycle、manage_module、transfer_cycle、模块链接 | cycle.read cycle.write cycle.delete module.read module.write module.delete |
| get_notifications、update_notifications | notification.read notification.write |
| use_view、save_view | view.read view.create view.update view.delete workspace_view.read workspace_view.create workspace_view.update workspace_view.delete |
| organize_shortcuts | favorite.read favorite.write recent_visit.read recent_visit.write |
| display_preferences | workspace_preferences.read workspace_preferences.update project_preferences.read project_preferences.update cycle.preferences module.preferences |
| inspect_webhook、manage_webhook | webhook.read webhook.write |

几个容易映射错的例子：

- [创建关系](../../../server/internal/modules/issue/app/create_relations.go#L42)要求源可改、目标可读；[删除关系](../../../server/internal/modules/issue/app/delete_relation.go#L32)按原用例判断能改哪一端。委托仍要覆盖两端且工具只使用可见关系，不能凭一端引用操作未授权项目。
- [关注和取消关注](../../../server/internal/modules/issue/app/subscription.go#L37)使用 `issue.read` 及特殊行锁，但它改变订阅，OAuth 依然要求 D 写。反过来，草稿读取走 [issue_draft.write](../../../server/internal/modules/issue/app/lock_draft.go#L39)，只授草稿读时不能因此开放写。不能由 action 的字面名字推断数据用途。
- 附件复用[宿主鉴权](../../../server/internal/modules/issue/app/asset_access.go)，发布草稿还会检查创建工作项资格。账户自身、新建工作区、实例开关、本人审批、OAuth 撤销等另有用例或新增策略，不凭空增加虚构的现有 action。
