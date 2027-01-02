# M9 工具目录与覆盖账本

[专项设计](M9-design.md) · [授权代号与角色](protocol-and-access.md) · [提示与验收](acceptance.md)

下表是专项工具交付基线。“首交”指首次交付阶段与主故事，点击可直达阶段验收。选用提示写给模型，核心入参列出参数与结果要点。最后一列是对应的现有 OpenAPI `operationId`，供实现者找到模块用例，**不会要求模型构造 REST 路径**。同一用例可以被多个工具复用，右列仅登记一次主归属。`组合` 表示没有对应的一条操作，`新增` 表示要补基础设施。现有对照来自[公开契约](../../../server/internal/platform/apidoc/openapi.json)，尚不表示已实现或已通过 UI 可达性核验。

## 1. 让小模型有把握地选择

**给模型的第一条原则是按用户想得到的结果选工具。** 编号、本站链接和已返回的 ref 可直接用。不要强制先查自我、项目、人员、再查任务。下表中的“→”表示选择结果，不要求逐个调用。

| 用户的原话 | 首选入口 | 停下的条件 |
|---|---|---|
| “这个连接能改哪些项目” / “WEB 有哪些完成状态” / “今天有什么风险” | `get_context` / `get_project` / `get_brief` | 紧凑档未开放词典时，具体修改仍能按名称解析并返回候选。不用简报冒充完整列表 |
| “查结算超时” / “我的未完成项” / “WEB-42 最新两条评论” | `find_issues` 标题 / 同一工具条件列表 / `get_issue` | 多个标题命中需用户选，不能取第一条修改 |
| “给 42 留言” / “把 42 改到高并留言” | 项目明确后分别用 `discuss_issue` / `update_issue` | 裸数字跨项目不唯一要问项目。缺留言权限时整件停下 |
| “把这项 / 这三项排进 R2” / “把 R1 全部未完成项结转到 R2” | `update_issue` / `batch_update_issues` / `transfer_cycle` | “移走剩下的”要问选中项还是整轮，不能让过滤列表触发冻结 |
| “这单被谁卡住” / “设置 B 卡住 A” / “给 A 放个网址” | `get_issue` 关系 / `relate_issues` / `manage_web_links` | 缺方向、两端不确定或目标不可见先停 |
| “刚刚成功了吗” / “继续上次没做完的” | `get_operation` / 回执允许时 `continue_operation` | 未知结果只查，待本人确认只给入口，均不得补写 |

- **日常紧凑档上限 12 项**，为 `get_context`、`find_people`、`get_brief`、`find_issues`、`get_issue`、`create_issue`、`update_issue`、`discuss_issue`、`relate_issues`、`plan_overview`、`get_operation`、`continue_operation`。这是上限。只含当前项目定位、工作查询、指派和提及候选、计划只读、普通建改单、追加评论、添加一条关系及本人相应操作查询和续办。排除覆盖、改挂、删除、批量、评论编辑、项目设置、私有数据和外发。没有写授权时去掉续办。
- **单一目录。** 同意页默认只读，另有日常、规划、项目管理、工作区管理、完整预设。按授权和角色裁剪，固定名称与顺序，`tools/list` 可分页遍历，不能依赖宿主搜索。一个工具的可选分支不会因为同一组其他工具获批而自动开放。完整档另测。
- **字段能表达意图。** 每个工具有稳定英文名、本地化短标题、两句选择提示和带示例的参数。单一意图不加 action。相邻动作必须显式选择表中枚举，按分支校验必填与互斥，拒绝额外字段。多分支的 action 缺失绝不默认进写分支。裁剪清单、描述、示例、Schema 和 `next` 一起生成，服务端独立校验。混合工具按当前最危险分支标注破坏、外部效果与幂等性，只有全部分支纯读才可标 readOnlyHint。
- **通用输入。** `project` 用唯一标识或稳定引用，`issue` 用完整编号、本站链接或 ref，`me` 由当前账户解析。不能传调用者、角色或授权策略。普通写带短 `request_key` 可一步做完，缺键零写并给续办入口。`preview=true` 仅看影响，不能续办。`continue_operation` 只收原可执行引用。见[样例与状态](acceptance.md)。
- **门槛。** `读` 不改业务，不记最近访问或标已读。`写` 可提交明确请求的常规变更。`批` 先预览，由本人在 Nerve 批准。`交` 由本人在可信页面操作，工具核验结果。删除、完整替换用户内容或集合需 X，批量及这些危险操作至少为批。各行未重复列出基础 C、R 和这些附加限制。额外权限见[授权模型](protocol-and-access.md)。

按账号语言显示当前授权可见的描述、参数提示和示例。工具名、选择值和字段名不翻译。同名成员或项目词典项先澄清。简单更新可直接复用所选行的参数，复杂请求用单个 `choice_ref` 回到原工具。具体分支、时限和退路见[补全与权限继承](reviews/P8-small-model-trial-review.md#3-补全与权限继承)。

## 2. 工具及操作映射

当前版本的逐项说明、分支数、可见示例和待核实项见[工具引导复核](reviews/M9-tool-guidance-review.md)。上文的日常紧凑档是目录目标。实际同意页按权限组预选，日常协作不再自动选中父子关系变更。多目标关联仍需本人批准，不能把日常预设当作目标数量限制。全选仅作用于当前范围的可授权项，敏感项须另行确认。

L1–L4 验证连接与授权，L27 验证本人审计。它们通过协议、设置页与受限回执交付，不增加同名工具。后续阶段扩展早期工具的字段或来源时回跑主故事，包括 P5 的模块链接与评论附件、P6 的管理员候选。首交只开放当时已有完整证据的分支。

### A. 定位和简报

| 工具 | 首交 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|---|
| `get_context` | [P3 · L5](specs/P3-mcp-reads.md#4-验收标准) | 查连接、当前人、日期或可用权限。已有编号可直接办 | project?、issue?、need=access/time/projects → 当前别名、时区、工作区、项目候选、限制与可用入口。引导模式只给引导能力 | C，目标详情加 R，读 | getMe getProfile getInstance listTimezones listWorkspaces getWorkspace listProjects |
| `find_people` | [P3 · L6](specs/P3-mcp-reads.md#4-验收标准) | 查候选人。指派自己直接传 me，已有唯一人名可直接改 | project（建项选负责人时省略）、query、purpose=assign/mention/existing_member/add_to_project/project_lead → 仅合格候选的 ref、显示名、项目角色，不默认给邮箱 | R，按用途判目录权限，新增成员另需 M，建项目选负责人另需 J，读 | listWorkspaceMembers listProjectMembers |
| `get_project` | [P3 · L6](specs/P3-mcp-reads.md#4-验收标准) | 查项目配置和可选词典。进度用 plan_overview | project、include=settings/states/labels/features/cycles/modules → 授权词典、默认值、开关。迭代与模块为 P5 新增的未归档词典，续页保留原 project 和 include | R，读 | getProject listStates listLabels listWorkspaceStates listWorkspaceLabels |
| `get_brief` | [P3 · L7](specs/P3-mcp-reads.md#4-验收标准) | 要“今天先处理什么”或风险摘要。完整清单用 find_issues | focus=mine/overdue/blocked/cycle、project?、cycle?、period?、include? → 重点工作、阻塞依据、口径、as_of、缺口和受限明细入口 | R，通知加 N，仅读可见源 | 组合 |
| `get_operation` | [P4 · L9](specs/P4-issue-operations.md#4-验收标准) | 只查刚才的结果、审批进度或断线回执。永不执行或接管。结果未知时不要重发 | operation_ref 或原 tool + request_key，二选一 → 已完成、未执行、未知、批准状态和可行下一步 | C，仅本人同连接，详情按现权，读 | 新增 |
| `continue_operation` | [P4 · L9](specs/P4-issue-operations.md#4-验收标准) | 只按回执继续一次已准备、已获批或确定未提交的步骤。查结果用 get_operation | 只收 operation_ref → 由服务端判定剩余步骤，不能传新目标、确认或修改参数 | 重新核对原工具、分支、字段、目标、批准、交互代次与租约，写 | 新增 |

### B. 工作项和协作

| 工具 | 首交 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|---|
| `find_issues` | [P3 · L7](specs/P3-mcp-reads.md#4-验收标准) | 按标题找候选或按条件列清单。编号直读用 get_issue | query、filters、profile 三种意图按下节分流，project?、cursor? → 紧凑卡片、命中上限或分页。候选可指定源项和关系用途 | R，仅 profile 另判 member_issue.list，读 | searchIssues listMemberIssues listWorkspaceIssues listIssues |
| `get_issue` | [P3 · L8](specs/P3-mcp-reads.md#4-验收标准) | 用准确编号或引用看当前值、最新讨论或历史。不要拿相似编号替代 | issue、include?、comments_limit?、section_cursor? → 摘要、revision，按需展开正文、父子、关联、链接、活动、评论、反应和描述版本 | R，版本另判，读 | getIssue getIssueByIdentifier listSubIssues listIssueRelations listIssueActivities listDescriptionVersions getDescriptionVersion listIssueLinks listIssueComments listIssueReactions |
| `create_issue` | [P4 · L10](specs/P4-issue-operations.md#4-验收标准) | 新建一项，一次填计划和指派。省略可能使用默认负责人 | project、title，选填 description、state、priority、assignees 或 unassigned、labels、start、due、parent、cycle、modules → 编号、应用的默认值、订阅影响与链接 | W，issue.create，写 | createIssue |
| `update_issue` | [P4 · L11](specs/P4-issue-operations.md#4-验收标准) | 改一项，含单项排期，可同时留言。只留言用 discuss_issue | issue、changes、comment?、revision? → 字段真实差异、日期和留言独立结果。增减、清除、覆盖分开 | W，issue.update，留言加 D，覆盖或改挂批 | updateIssue |
| `batch_update_issues` | [P4 · L13](specs/P4-issue-operations.md#4-验收标准) | 把相同修改应用于列明的 2–20 项。只处理选中项 | issues、changes、on_error=stop/continue → 固定逐项差异与回执。仅共同状态、优先级、日期、指派、标签、迭代和模块，不含留言或集合覆盖。continue 只跳过独立且确定未提交的普通错误，撤权、批准漂移或未知提交一律停 | W，逐项 update，批 | 组合 |
| `split_issue` | [P4 · L13](specs/P4-issue-operations.md#4-验收标准) | 拆成新子项或一次挂入已有项。两者不能混用 | parent、new_children 或 existing_children → 编号、原父级和结果。新建按项回执，挂入走一次原生命令 | W，新建判 create，已有判原生父子命令，批 | addSubIssues |
| `relate_issues` | [P4 · L13](specs/P4-issue-operations.md#4-验收标准) | 设置工作项间的阻塞、重复或关联。网址用 manage_web_links | action=add/remove、source。添加传 relation 和 targets，移除传 relation_ref → 用一句话重述方向及实际变化。可选 relates_to、duplicate、blocked_by、blocking | W，同工作区两端逐一校验，单加写，多项或删批 | createIssueRelations deleteIssueRelation |
| `archive_or_delete_issue` | [P4 · L14](specs/P4-issue-operations.md#4-验收标准) | 归档、撤销归档或删除。完成工作请改状态 | issue、action=archive/unarchive/delete → 可归档状态、受影响后代与最终结果。不可将完成自动升级为归档 | W，archive 或 delete；删除加 X、批，连带删文件另验 F.delete 和文件类 X，其余写 | archiveIssue unarchiveIssue deleteIssue |
| `discuss_issue` | [P4 · L12](specs/P4-issue-operations.md#4-验收标准) | 只发一条评论或维护已有评论。改字段并留言用 update_issue | issue、action=add/edit/delete。新增传 text，可带 mentions、attachment_refs。编辑传 comment_ref、revision 和 text，删除仅给引用 → 评论及实际效果 | D，编辑仅作者，整条重写加 X、批，删除按作者或项目管理判且加 X、批，连带删文件加 F.delete 和文件类 X，新附件加 F | createIssueComment updateIssueComment deleteIssueComment |
| `watch_or_react` | [P4 · L12](specs/P4-issue-operations.md#4-验收标准) | 关注工作项或对工作项、评论回应，只影响本人 | issue、action=subscribe/unsubscribe/react/unreact，回应才收 reaction 和可选 comment_ref → 本人状态 | D，本人，写 | subscribeIssue unsubscribeIssue addIssueReaction removeIssueReaction addCommentReaction removeCommentReaction |
| `manage_web_links` | [P4 · L12](specs/P4-issue-operations.md#4-验收标准) | 维护工作项或模块上的网址。工作项间关系用 relate_issues | parent、action=add/edit/delete，新增需要 url，修改或删除需要 link_ref → 标题、链接引用及预览抓取影响 | 工作项 W，模块 P，沿用 URL 安全校验，写，删批 | createIssueLink updateIssueLink deleteIssueLink createModuleLink updateModuleLink deleteModuleLink |

### C. 收集箱、草稿和计划

| 工具 | 首交 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|---|
| `list_intake` | [P5 · L15](specs/P5-planning-personal.md#4-验收标准) | 查某项目投稿或各项目待处理数。正式清单用 find_issues | project 有值时收 status、cursor，返回可见投稿和可办动作。无 project 只返回可见项目待处理数 | R，intake.read/count，读 | listIntakeIssues getIntakeCounts |
| `submit_intake` | [P5 · L15](specs/P5-planning-personal.md#4-验收标准) | 投稿等待分诊。用户要建正式任务时不可自行改投 | project、title、description?，按角色可选 priority、assignees、labels、due → 投稿编号、默认效果与分诊状态 | W，开关开启的有效项目成员，含访客，写 | submitIntakeIssue |
| `edit_intake` | [P5 · L15](specs/P5-planning-personal.md#4-验收标准) | 修改待处理投稿或删除其工作项。删除会影响子树 | issue、action=update/delete。修改传 changes。仅开放待处理或暂缓的可达分支，访客只能按原规则改本人标题与描述 | W，作者与角色约束，删除加 X、批，连带删文件另验 F.delete 和文件类 X | updateIntakeIssue deleteIntakeIssue |
| `triage_intake` | [P5 · L16](specs/P5-planning-personal.md#4-验收标准) | 受理、暂缓、取消暂缓、拒绝或标重复。编辑投稿用 edit_intake | issue、decision=accept/snooze/unsnooze/decline/duplicate。分别限定 after_accept、until、duplicate_of → 分诊结果与后续改动独立回执 | T；受理后改字段另需 W；暂缓或取消暂缓为写，终局决定批 | triageIntakeIssue |
| `manage_drafts` | [P5 · L17](specs/P5-planning-personal.md#4-验收标准) | 个人草稿列表、保存或发布。发布将创建正式工作项并消费草稿 | action=list/get/create/update/publish/delete。创建给 fields 和可选 project，更新给 draft、revision、changes，发布只给 draft、revision → 缺项、文件准备状态或正式编号 | B，本人工作区成员或管理，发布另判 W 与实际载荷权限、批，移文件需 F.transfer，独立删稿按草稿与文件分别判权 | listDrafts createDraft getDraft updateDraft deleteDraft publishDraft |
| `plan_overview` | [P5 · L18](specs/P5-planning-personal.md#4-验收标准) | 查迭代或模块的列表、进度与未完成项。移入某项用 update_issue | project、kind=cycle/module、plan?、archived?、include? → 起止、状态、成员、模块链接、进度和统计依据。指定 plan 查详情 | R，按原用例保留访客过滤，读 | listCycles getCycle getCycleProgress listModules getModule getModuleProgress listModuleLinks |
| `manage_cycle` | [P5 · L18](specs/P5-planning-personal.md#4-验收标准) | 维护迭代本身。移入任务或全量结转另有入口 | action=create/update/archive/unarchive/delete。创建给 project、name，可带 description、start 和 end，其他给 cycle，调整用 changes → 日期、约束与影响 | P，cycle.write/delete，删除另判创建者，归档/删除批 | createCycle updateCycle archiveCycle unarchiveCycle deleteCycle |
| `manage_module` | [P5 · L18](specs/P5-planning-personal.md#4-验收标准) | 维护模块本身和模块成员。调整任务归属用 update_issue | action=create/update/archive/unarchive/delete。创建给 project、name，可带 description、start、due、status、lead、members，其他给 module，调整用 changes → 负责人、成员、日期与状态 | P，module.write/delete，成员集合覆盖与归档/删除批 | createModule updateModule archiveModule unarchiveModule deleteModule |
| `transfer_cycle` | [P5 · L18](specs/P5-planning-personal.md#4-验收标准) | 结转整个已结束迭代，哪怕零项也可能冻结。选几项请用批量更新 | source_cycle、destination_cycle → 同项目来源和目标、纳入与排除原因、快照变化及实际转移数 | P，同项目、原生转移判定，批 | transferCycleIssues |

### D. 通知、视图、个人组织与文件

| 工具 | 首交 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|---|
| `get_notifications` | [P5 · L19](specs/P5-planning-personal.md#4-验收标准) | 读我的消息，不自动标读。默认包含提及 | kind=both/mentions/other、read?、snoozed?、archived?、cursor? → 各栏未读数、可见消息与链接 | N 读，仅本人，读 | listNotifications getNotificationUnreadCount |
| `update_notifications` | [P5 · L19](specs/P5-planning-personal.md#4-验收标准) | 只修改所列消息。整栏仅支持本人全标读 | action=read/unread/snooze/unsnooze/archive/unarchive，指定 refs，暂缓需 until。仅 read 可改用 explicit_all 加 kind → 各栏本单已提交数、复查时剩余和未核实原因 | N 写，仅本人，多条批，整栏需整区授权、批、交 | updateNotification markAllNotificationsRead |
| `use_view` | [P5 · L20](specs/P5-planning-personal.md#4-验收标准) | 列出或执行已保存视图。看不到浏览器临时条件 | action=list/run、project?、view?、cursor? → 运行需 view，返回生效筛选与可见页。条件失效停止 | R，按视图和查项两层授权，读 | listProjectViews listWorkspaceViews getView |
| `save_view` | [P5 · L20](specs/P5-planning-personal.md#4-验收标准) | 把筛选保存为共享视图或维护已有视图。应用视图用 use_view | action=create/update/delete。创建给范围、name 和 filters，其他给 view → 范围、筛选及共享影响 | N 共享写，改仅所有者，删按所有者或相应管理者判，删批 | createProjectView createWorkspaceView updateView deleteView |
| `organize_shortcuts` | [P5 · L20](specs/P5-planning-personal.md#4-验收标准) | 查收藏或最近访问，按明示请求整理我的快捷入口 | action=favorites/recent/add/folder/move/rename/remove/record，按分支给 target、folder、name 或 position → 引用与位置。查询不记访问 | N 按读写分支，仅本人，工作区访客无收藏，删批 | listFavorites createFavorite updateFavorite deleteFavorite listRecentVisits recordRecentVisit |
| `display_preferences` | [P5 · L20](specs/P5-planning-personal.md#4-验收标准) | 查看或调整本人的页面显示。不会修改工作任务 | action=get/update、target=工作区/项目/迭代/模块。改动需 changes、revision → 当前显示或合并差异，禁止以摘要回写 | N，本人偏好按分支授权，整体覆盖加 X、批 | getWorkspacePreferences updateWorkspacePreferences getProjectPreferences updateProjectPreferences getCyclePreferences updateCyclePreferences getModulePreferences updateModulePreferences |
| `get_files` | [P5 · L21](specs/P5-planning-personal.md#4-验收标准) | 查文件元信息和准备状态，或给本人打开入口 | parent 或 file、include=metadata/open → 工作项、评论或草稿附件状态。首版不向模型返回内容和签名链接 | R，草稿加 B，打开加 F 及宿主授权，读/交 | listIssueAttachments listCommentAttachments listDraftAttachments listDraftAssetPreparations getAsset resolveAssetContent |
| `attach_file` | [P5 · L21](specs/P5-planning-personal.md#4-验收标准) | 请求本人上传，等待核对绑定。不能传本机路径 | parent、purpose、name、size、media_type → 同源交接、operation_ref、上传和绑定状态。新评论待发布时给 attachment_ref | F 写及父对象写权限，交 | createAsset completeAsset |
| `manage_file` | [P5 · L21](specs/P5-planning-personal.md#4-验收标准) | 将已绑定附件复制到工作项或本人草稿，或删除指定文件。不会自动发布评论 | action=copy/delete、file，复制才传 destination → 新文件引用、绑定状态和影响 | F 及源/目标权限，复制须批准，删除加 X 和高风险批准 | duplicateAsset deleteAsset |

### E. 项目和工作区管理

| 工具 | 首交 | 给模型的选择提示 | 核心入参 → 回答 | 门槛 | 主归属操作 |
|---|---|---|---|---|---|
| `start_project` | [P6 · L22](specs/P6-admin-audit.md#4-验收标准) | 创建项目并可选初始化。已有项目先查原回执，只补未完成步骤 | name、identifier、visibility、description?、lead?、setup? → 标识冲突、实际项目、标签、状态和首批任务逐步结果 | J，新建须工作区成员或管理、整区授权，指定他人负责人加 M，初始化按子动作授权，批 | checkProjectIdentifier createProject |
| `manage_project` | [P6 · L23](specs/P6-admin-audit.md#4-验收标准) | 维护项目设置及生命周期，或本人加入退出。不会自动加入以提权 | project、action=update/join/leave/archive/unarchive/delete，只有更新收 changes → 配置及成员影响 | J，加入/退出按本人规则，其他按项目管理判，批 | updateProject joinProject leaveProject archiveProject unarchiveProject deleteProject |
| `manage_workflow` | [P6 · L23](specs/P6-admin-audit.md#4-验收标准) | 维护状态或标签词典。给任务切换状态用 update_issue | project、kind=state/label、action=create/update/set_default/delete、ref?、name?、group?、color?、description?（新建状态明确分组，仅状态有描述） → 原值与占用限制。仅状态支持设默认 | J，项目管理，批 | createState updateState markDefaultState deleteState createLabel updateLabel deleteLabel |
| `manage_workspace` | [P6 · L24](specs/P6-admin-audit.md#4-验收标准) | 创建工作区、改设置、本人退出或删除。规模不明先问，新建后需重新授权 | action=create/update/leave/delete，新建必填 name、slug、organization_size，更新传 changes → 级联影响、结果和授权状态 | A，创建限引导，退出限本人，设置/删除限工作区管理，批 | checkWorkspaceSlug createWorkspace updateWorkspace leaveWorkspace deleteWorkspace |
| `manage_members` | [P6 · L25](specs/P6-admin-audit.md#4-验收标准) | 将现有成员加入项目、改角色或移除。邀请新人用 manage_invitations | target、action=add/set_role/remove、person、role? → 角色和级联差异。仅项目可 add，移除不收角色 | M，工作区/项目管理分开，恢复时变角色同时判 add 和 set_role，批 | updateWorkspaceMember removeWorkspaceMember addProjectMembers updateProjectMember removeProjectMember |
| `manage_invitations` | [P6 · L25](specs/P6-admin-audit.md#4-验收标准) | 查邀请、邀请新人、改邀请角色或撤回。不能代收件人接受 | action=list/create/set_role/revoke，新建给 addresses 和 role，修改或撤回给 invitation_ref → 状态与本人领取入口，不承诺已发邮件 | M 邀请，整区管理员，写批，令牌交 | listWorkspaceInvitations createWorkspaceInvitations updateWorkspaceInvitation deleteWorkspaceInvitation |
| `inspect_webhook` | [P6 · L26](specs/P6-admin-audit.md#4-验收标准) | 查订阅与投递，不返回密钥或原始负载 | action=list/detail/deliveries，后两者需 hook，日志可传 cursor → 脱敏目标域、事件、状态码与失败摘要 | H 读，整区管理员，历史记录再判所有者，读 | listWebhooks getWebhook listWebhookDeliveries |
| `manage_webhook` | [P6 · L26](specs/P6-admin-audit.md#4-验收标准) | 管理或测试对外投递。操作可能影响所有权和已排队事件 | action=create/update/test/rotate/delete、hook?、active?、events?、destination_ref? → 影响、提交状态和本人交接入口，丢失响应先查结果 | H 管理或独立 H 测试，整区管理员，批，机密交 | createWebhook updateWebhook pingWebhook regenerateWebhookSecret deleteWebhook |

### F. 不进入上述工具的原接口

| 原因 | 保留入口 | 主归属操作 |
|---|---|---|
| 账号登录、会话与安全资料 | 本人网页会话和原 REST；OAuth 同意独立处理 | register login refreshTokens logout updateMe updateProfile deactivateMe changePassword |
| 凭证管理 | 不能由模型给自己增发永久凭证 | listApiTokens createApiToken revokeApiToken |
| 邀请链接即凭据 | 收件人在真实页面核对身份和工作区后处理 | getWorkspaceInvitation acceptWorkspaceInvitation declineWorkspaceInvitation |
| 开发接口文档 | 用于构建覆盖账本；不向上下文塞整个契约 | getOpenApiDocument |
| 全账号 REST 调用历史 | 跨授权域，含 IP 和路径。当前应用仅查自己的最小步骤回执 | listApiCalls |

## 3. 每组工具必须守住的业务细节

### 3.1 查准、查全、查最新

`find_issues` 由字段决定查询路径，不要求模型再填 mode。除游标续页外，未给条件时要求明确意图，拒绝空条件扩大范围。首次列表最多 25 项，翻页沿用签发游标，不能改条件。普通用户不用分辨以下原生接口。续页只收 cursor，由服务端装入原查询。不支持的条件要明确说明。

| 输入 | 原生用例与授权 | 边界和返回 |
|---|---|---|
| `query` 为非空标题片段、序号或编号 | [searchIssues](../../../server/internal/modules/issue/domain/search.go#L28)，可限定项目、起止日，用关系候选时 source 与 purpose=parent/sub_issue/relation 成对 | 不搜正文。只有 limit，达到上限标明“可能还有，请缩小检索”，不生成虚假下一页。不能和任意列表筛选拼接 |
| `filters` 有 project 上下文 | [listIssues](../../../server/internal/modules/issue/app/list_issues.go#L31) | 支持状态、指派、标签、提及、订阅、日期、迭代、模块等，归档列表另判 issue.archive。已知编号直读归档项按 issue.read，两者不相互替代 |
| `filters` 无 project 上下文 | [listWorkspaceIssues](../../../api/modules/issue.yaml#L500) | 只在委托交集内查，支持 assignee=me 等，不能指定迭代、模块、归档或分组。查自己的任务无需打开成员主页 |
| `profile={person,relation}`，允许同页支持的附加 filters | [listMemberIssues](../../../api/modules/issue.yaml#L337) | relation 限 assigned/created/subscribed，另判 member_issue.list。工作区访客不能借普通筛选拿成员页或其汇总 |

字段类型和作用域依[列表词汇](../../../server/internal/modules/issue/domain/listvocab.go#L22)。普通筛选同字段多值取或、跨字段取且。[日期条件](../../../server/internal/modules/issue/domain/list_date.go#L62)同字段重复取交集，none 必须单独出现。`open=true` 明确展开 backlog、unstarted、started，默认包含子项。返回实际 filters、order、as_of 和 cursor。默认平铺，分组若开放须逐组分页，不能加总重复项。无法完整表达的组合返回 `unsupported_filter` 并指出可换的条件，不在第一页上二次过滤。

- **定位和候选分开。** 依[原编号解析器](../../../server/internal/modules/issue/domain/identifier.go#L25)按最后一个短横线分割，序号为正整数且无前导零。精确编号在模块内按[工作区原规则](../../../server/internal/modules/issue/app/get_issue_by_identifier.go#L54)确定唯一身份，再校验授权，不返回域外匹配信息。对直读、写入和编号链接，原解析得到的项目键还须与输入键的规范大写逐字相同。稳定 ref 按原绑定核实。仅有折叠近似命中时也统一未命中，不提示命中了其他项目。`I-1` 不能因授权裁剪而改指 `İ-1`。无权、缺失、歧义均不可回退另一个近似目标。用户明确要求另找候选时，用 `find_issues` 或 `get_context` [先收窄可见项目](../../../server/internal/modules/issue/app/search_issues.go#L51)再匹配，获选后用稳定 ref。本站链接只解析已知路径，核对工作区。项目键[可更名或复用](../../../api/modules/project.yaml#L145)，签发候选、预览时绑定 workspace/project/issue 的稳定 ID、父级及版本，锁内再核对，重试或改名绝不换目标。仅有旧文字编号而无历史锚点时只能识别当前映射，用户明确指旧项目时须澄清。
- **最新讨论。** [评论列表](../../../api/modules/issue.yaml#L1979)和[查询排序](../../../server/internal/modules/issue/adapter/postgres/queries/comments.sql#L8)最旧在前。`get_issue` 默认摘要加最近 2 条，可指定 comments_limit 1–10，返回时间、作者、ref。模块补按 created_at 和 id 同向倒序的有界读取与独立游标，REST 原排序保持。禁止翻遍历史或拿首屏冒充最新。[活动查询](../../../server/internal/modules/issue/app/activities.go#L45)另取历史可见项目，须对历史、归档、已删目标和 OwnOnly 先求交再分页，不能靠活动还原留言。
- **简报与视图。** mine 为本人被指派且未完成，优先逾期、今日、随后到期，无日期单列。逾期按项目当地今天前截止且未完成，未指明项目时分区展示。blocked 只认有权读取两端的显式未解阻塞，cycle 需定位唯一迭代。附截点、口径、证据编号和可行的明细入口。通知、收集箱按授权分别计算。缺聚合先补模块内批量读，未扫全只报已核实下界，不能声称“没有”。`use_view` 只能用保存版本，[浏览器临时条件](../../../web/apps/web/core/store/issue/workspace/filter.store.ts#L16)不可见。失效筛选不静默丢弃，过期列表不能直接变成写目标。

**续页仍按首次查询的权限计算。** 目录汇总多个项目可用的能力。服务端[按参数重新筛出合格项目](../../../server/internal/modules/mcp/app/bind.go)，再交给原生查询计数、分页。客户端优先照抄返回的 `next.arguments`。新授权或旧版游标失效后，从原条件的第一页重新读取，不能删掉筛选扩大结果。

| 工具 | 续页时传入 | 服务端复核 |
|---|---|---|
| `find_issues` | 只传 `cursor` | 原查询分支、范围、条件和当前字段权限 |
| `get_notifications` | 只传 `cursor` | 保留原始字段是否出现，包括显式 `false` 和 `kind=both`。先限制范围，再统计和读取 |
| `get_issue` | 原 `issue` 和 `section_cursor` | 同一个工作项、原 `include`、`comments_limit`、版本权限和分区续页权。失效时去掉游标重新读取所需分区 |
| `list_intake` | 原 `project`、原来提供的 `status` 和 `cursor` | 不能改项目、改状态或移除原有状态 |
| `use_view` | 沿用执行视图的参数和 `cursor` | 原视图、修订、原生词典及当前允许的列表筛选字段。条件失效时停止 |

### 3.2 建单、更新和协作

- **默认负责人是实际效果。** [普通创建](../../../api/modules/issue.yaml#L3213)和[投稿](../../../api/modules/issue.yaml#L2644)省略或空数组都可能启用项目默认负责人，更新时空集合的语义不同。工具建单仅接受非空 assignees 或省略。明确“不指派”用 `unassigned=true`，与 assignees 互斥。有生效默认时告知限制并停下，不能先建再删造成通知。委托区分允许沿用项目默认与允许指定人选，在锁内复算，前者未授权且会触发指派时拒绝。回执说明实际默认状态、负责人和新增订阅。
- **只有意图明确才改。** 更新省略即保留，`clear` 按字段白名单清除，集合默认增减，拒绝同项加减或与覆盖混用。完成指 completed 组，组内多状态请用户选。已是 urgent 时“调高”不得降为 high。按[归档条件](../../../api/modules/issue.yaml#L1387)仅 completed 或 cancelled 可归档。正文追加在锁内基于完整值安全转义后走原清洗器。替换正文或评论必须有完整修订、X 与确认，无法保留图片等节点就交 UI。[提及](../../../server/internal/modules/issue/app/description.go#L18)单独传受限候选，不能把文字中的 @ 当成操作，更不能承诺一定通知或订阅。
- **关系和拆分。** `A blocked_by B` 必须重述为“B 阻塞 A”。关系可跨同一工作区授权内项目。[创建关系](../../../server/internal/modules/issue/app/create_relations.go#L44)一组原子，回包按目标 ID 对齐，不能按数组顺序猜。[已有子项挂入](../../../server/internal/modules/issue/app/sub_issues.go#L105)限同项目，一次原子，按实际移动项回填，已挂入项为 unchanged。拆成新子项走多次原生建单，可部分成功。原生挂接最多 100、建关系最多 20，工具统一最多 20 个显式目标。[删除](../../../api/modules/issue.yaml#L1360)递归影响已归档后代，不能只用 listSubIssues 做预览。

### 3.3 规划、收集箱和个人数据

- [新建迭代](../../../api/modules/planning.yaml#L46)起止日期成对，同时省略为草稿，按项目日历检查与其他迭代含归档迭代的重叠。[模块](../../../api/modules/planning.yaml#L1275)可分别指定日期、成员和状态，不能根据日期自动调整模块状态。
- [结转](../../../api/modules/planning.yaml#L259)按项目当地日期从结束迭代转向同项目可接收的其他迭代，排除完成、取消和归档。即使移动 0 项也可能首次冻结快照，回执分别显示 moved、snapshot_changed。`plan_overview` 区分[实时与冻结进度](../../../server/internal/modules/planning/app/get_progress.go#L45)，OwnOnly 只有可见实时值，模块不承诺冻结快照。
- [投稿列表](../../../api/modules/issue.yaml#L897)含 accepted 和历史状态，不能等同[待处理计数](../../../api/modules/issue.yaml#L1229)。暂缓到期按 pending 统计。关闭收集箱时不提供列表，归档项目只读，删除和分诊限 UI 允许的 pending 或 snoozed，见[权限差异表](protocol-and-access.md#34-按界面可达性收窄)。[受理](../../../api/modules/issue.yaml#L1062)先按原用例转默认状态，after_accept 再调更新。已受理后只续第二步，不能再次分诊。duplicate_of 也要按原用例验证目标。
- [通知](../../../api/modules/notification.yaml#L31)的 all 不含 mentions。both 走两路取数，按时间与稳定 ID 归并，分别保存已消费位置。不要先计全区再过滤。提及不传 type，暂缓与归档不能同时选。[全标读](../../../api/modules/notification.yaml#L119)按条件分批，可能留下未读，交本人按栏确认。固定起始范围、筛选和截止时间，每批在原事务重验并记本单回执。复查的剩余数与本单累计数分别报告，跳锁、撤权、失败均不可说全清。不自动补跑，无全量归档或全量暂缓。
- `organize_shortcuts` 删除[收藏文件夹](../../../api/modules/navigation.yaml#L332)会连带里面的全部收藏，必须完整覆盖并获删除批准。主动[记录访问](../../../api/modules/navigation.yaml#L351)会永久裁掉工作区最近 20 条以外的历史。限定项目的连接不提供该写入，普通查询永不附带记录。
- [更新草稿](../../../server/internal/modules/issue/app/draft_writes.go#L88)会整份替换 payload。工具只按 revision 在完整存储值上合并增量并传 base_updated_at，不能把紧凑读取结果原样写回。未知字段不能无损保留时停止。[发布](../../../server/internal/modules/issue/app/publish_draft.go#L22)只解码锁内草稿，先查准备中文件，核对实际建单字段、附件和审批摘要。原事务内建单、转附件、消费草稿。断线先查回执。 改项目也要核对两端和实际迁移的 F.transfer。独立删除需 B.delete、草稿类 X 和高风险批准。发布固有消费不再要求独立删稿授权。

**无项目对象。** [草稿与文件](../../../server/internal/modules/mcp/app/project_scope.go)未绑定项目时，要求整区选择、非空项目集合和每个项目都覆盖本次所需的分支与字段。列表在计数前排除不能访问的对象。写入、回执和重复请求按当前授权复核。已绑定项目的对象按该项目判断，可继续操作有权限的部分。

### 3.4 文件、成员和对外操作

- [确认上传](../../../api/modules/asset.yaml#L134)后，已有宿主的普通附件可直接绑定，新评论附件仍待 `discuss_issue` 显式引用，[文件本身不能构成评论](../../../api/modules/issue.yaml#L2001)。正文图片要等内容保存。回执区分 waiting_upload、uploaded、bound、waiting_comment，工具顶层仍按统一状态。首版只接受受支持宿主的附件，图片编辑和账号图片交 UI。签名读链不能出现在模型上下文，[内容接口](../../../api/modules/asset.yaml#L216)不等同受限文本读取，首版只交本人打开。
- **先核实宿主会影响哪些文件。** 从 P4 起，删除评论、工作项子树等若会连带[删除资产](../../../server/internal/modules/asset/adapter/postgres/queries/deletion.sql)，在原宿主权限、该类 X 和批准之外，另需 F.delete 与文件类 X。后续删稿、删投稿与其他级联同判。按可披露的实际清单及修订审批，锁内变化整步停止。无法安全披露时同类统一关闭。P4 的级联授权不能用于 P5 独立文件工具。
- [项目创建表单](../../../web/apps/web/core/components/project/create/use-create-project.ts#L19)可指定负责人，未提供 timezone。默认继承工作区时区。可选 `setup.timezone` 作为独立的[项目设置](../../../web/apps/web/core/components/project/form.tsx#L284)步骤，另需 J 更新权限，安排在解释首批任务相对日期前，失败即停止。不能因为 REST 建项接受该字段就绕过设置权限。 项目已建而配置失败时保留原项目 ID。仅凭有效回执续做余项。批准过期时若无长期写权，交用户重新授权已有项目后单独配置，或转原页面。不能再调 `start_project` 重建。
- [新建项目](../../../server/internal/modules/project/app/create_project.go#L83)指定他人负责人会[一并授予项目管理权](../../../server/internal/modules/project/app/create_project.go#L146)，需 M 下明确的建项授予管理员分支、独立目录权限、本人近期认证与预览。缺一项则不创建。[修改已有项目的负责人](../../../server/internal/modules/project/app/update_project.go#L128)只选择当前有效非访客成员，不附加同样的提权效果。
- **建区时只问一次缺项。** `manage_workspace.create` 仅限引导授权。沿用[表单必填项](../../../web/apps/web/core/components/workspace/use-create-workspace.ts#L175)，`organization_size` 使用[原有枚举](../../../api/modules/workspace.yaml#L585)中的 `Just myself`、`2-10`、`11-50`、`51-200`、`201-500`、`500+`。缺少规模时返回 `needs_input` 和本地化选项，不猜规模、不占写键、不发起批准。提交后只给本人核对及重新同意入口。
- 账户与成员关系 ID 分开解析。[工作区降为访客](../../../api/modules/workspace.yaml#L267)影响项目，须展示级联。增加、改角色、移除分别按原规则判。目标 URL、邀请链接和一次性 [Webhook 密钥](../../../api/modules/webhook.yaml)由本人在同源页面输入或领取。创建或轮换密钥由本人提交，MCP 只核验非敏感结果。未核实不能说成功，无法保密交接时关闭该分支。
- **恢复旧项目成员。** 在项目成员写锁内检查已结束的原关系。首次添加或恢复原角色按 M.add 与原新增规则判，恢复且改角色还需 M.set_role，并用原角色调用 [CheckRoleChange](../../../server/internal/modules/project/domain/membership.go#L41)。两次操作、两份批准、换连接或换键均不豁免。无法安全判定时不开放。不得给出“移除后再加”作为降级方案。
- **委托中的本人交接。** 按[同源会话契约](protocol-and-access.md#本人交互换号与交接)绑定操作与步骤。模型只拿无授权能力的入口和核对参数，不能把 `continue_operation` 当作本人提交。若轮换已提交但密钥未送达，明确回答已轮换、旧值不可重显，用户需要时重新发起批准。

### 3.5 P7 在真实分支上复核的调用约定

- 查项目下的迭代或模块名，使用 `get_project`，`include` 分别填 `cycles` 或 `modules`。P5 增加的 `R.cycle_names`、`R.module_names` 在 [P7 差集](../../../server/internal/modules/mcp/domain/testdata/release-additions.json) 单列，按同一项目范围裁剪。134 个基线分支加 2 个实际分支共 136 个。工具仍为 43 个，日常档最多 12 个。
- 对工作项或评论回应，`watch_or_react` 的 `reaction` 填单个完整表情（如 👍）或界面代码（如 `128077`）。取消时传同一个表情。服务端复用界面选择器词表，规范化后走原业务校验。孤立的肤色、发型和单个区域指示符不能直接当作表情发送。REST 继续使用数字编码。
- 一次请求可能含多个实际写步骤。收到 `rate_limited` 先按返回的等待时间暂停。若已有部分结果，先看已完成项，只按当前授权返回的 `next` 用原引用续办。结果不明时先查 `get_operation`，勿重建整批。命中批准或本人交接时交还本人操作。

## 4. 维护约束

**四类混合工具的拆分条件。** `manage_drafts`、`organize_shortcuts`、`display_preferences`、`manage_invitations` 都有查询与修改。仅授读时只给查询枚举和读字段，不附写键和审批示例。授权读写时要求显式动作，列表和详情即使带写参数也拒绝，不能隐式“顺手更新”。盲测若出现查变写，立即阻断该分支。若宿主频繁要求给纯查询确认危险写，优先将该对象的读入口从混合工具拆出，不为维持 43 项压缩语义。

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
| discuss_issue、watch_or_react | issue_comment.create issue_comment.write issue_reaction.write |
| list_intake、submit_intake、edit_intake、triage_intake | intake.read intake.count intake.submit intake.update intake.delete intake.triage |
| manage_drafts | issue_draft.write |
| plan_overview、manage_cycle、manage_module、transfer_cycle、模块链接 | cycle.read cycle.write cycle.delete module.read module.write module.delete |
| get_notifications、update_notifications | notification.read notification.write |
| use_view、save_view | view.read view.create view.update view.delete workspace_view.read workspace_view.create workspace_view.update workspace_view.delete |
| organize_shortcuts | favorite.read favorite.write recent_visit.read recent_visit.write |
| display_preferences | workspace_preferences.read workspace_preferences.update project_preferences.read project_preferences.update cycle.preferences module.preferences |
| inspect_webhook、manage_webhook | webhook.read webhook.write |

以下映射容易混淆。

- [创建关系](../../../server/internal/modules/issue/app/create_relations.go#L42)要求源可改、目标可读；[删除关系](../../../server/internal/modules/issue/app/delete_relation.go#L32)按原用例判断能改哪一端。委托仍要覆盖两端且工具只使用可见关系，不能凭一端引用操作未授权项目。
- [关注和取消关注](../../../server/internal/modules/issue/app/subscription.go#L37)使用 `issue.read` 及特殊行锁，但它改变订阅，OAuth 依然要求 D 写。反过来，草稿读取走 [issue_draft.write](../../../server/internal/modules/issue/app/lock_draft.go#L39)，只授草稿读时不能因此开放写。不能由 action 的字面名字推断数据用途。
- 附件复用[宿主鉴权](../../../server/internal/modules/issue/app/asset_access.go)，发布草稿还会检查创建工作项资格。账户自身、新建工作区、实例开关、本人审批、OAuth 撤销等另有用例或新增策略，不凭空增加虚构的现有 action。
