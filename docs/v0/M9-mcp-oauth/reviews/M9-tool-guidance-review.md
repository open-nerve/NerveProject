# M9 工具引导复核、自动化整改和试用停点

[专项进度](../M9-design.md#14-进度与裁定) · [工具目录](../tool-catalog.md) · [验收样例](../acceptance.md) · [P7 原始证据](P7-automated-acceptance-review.md)

**结论**　保留 43 个高阶工具。最容易让普通模型做错的地方集中在四个环节。选工具时混淆相邻操作，填参数时缺少字段来源与组合条件，遇到同名时丢失原意图，断线后把未核实当作未提交。这轮修订覆盖以上环节和同意页。P8 停在熟悉环节，没有正式模型成绩。

## 1. 现场观察与边界

- 负责人切换小模型后，在独立环境中用实际客户端完成过授权与熟悉操作。无桌面 Linux 环境使用手动回调。浏览器回环地址属于打开它的机器，页面无法加载时要把完整回调交回原登录进程的隐藏输入。不要把回调、登录码、令牌或密码写进对话、证据或仓库。
- 共记录 31 次尝试，包含宿主拦截。最初连接可见 11 个工具，后来服务端报告 26 个工具、56 个动作，宿主一度仍显示旧清单。这两次授权范围不同，未确定差异由哪一级缓存或权限变化导致。熟悉环境已建过一张测试单。用户确认提高优先级时原连接失去登录状态，未发起续办或另一笔更新，不能计为已修改。
- 负责人随后取消本轮真机试用。已移除本轮专用注册、代理、隔离容器、网络、卷和临时密钥，保留脱敏记录及原环境。没有完成主动撤权对照或重连验证。切回高级模型后，本次仅做代码检查、离线渲染和自动化测试，未重连真实 Agent、未重置用户开发数据。

## 2. 审查方法与结果

基线为 `e6e0da2f6`。使用 [Released](../../../../server/internal/modules/mcp/domain/release.go) 的 Choices，调用 [Project](../../../../server/internal/modules/mcp/domain/catalog.go) 和 [Query.Cards](../../../../server/internal/modules/mcp/app/cards.go)，在合成的单项目和工作区上逐层检查 properties、anyOf、items。完整投影合并所有可能分支以便审查，包括专用建区流程。真实凭证受本人身份、客户端申请范围、逐项目授权、权限依赖和目标状态共同约束。管理员也要明确同意，敏感动作仍需批准或交本人提交。

| 离线目录 | 工具 | 分支 | 顶层示例 | 至少一个参数仅重复键名的工具 | 输入 Schema 紧凑 JSON 字节 |
|---|---:|---:|---:|---:|---:|
| 完整能力上限 | 43 | 136 | 139 | 32 → 0 | 174,118 → 205,526 |
| 日常投影上限 | 12 | 23 | 23 | 6 → 0 | 30,852 → 36,423 |
| 手工收窄样本 | 40 → 37 | 124 → 110 | 126 → 113 | 修订后 0 | 160,599 → 171,614 |

手工收窄样本去掉 `D.add`、`W.delete`、`R.files`、`R.cycle`、`R.module`、`W.priority`、`C.key` 及 `N.view_create` 的 project、request_key、preview 字段。减少的分支来自依赖裁剪。示例多于分支，原因是部分成员操作同时提供工作区和项目示例。字节按各工具 inputSchema 单独序列化成无空白 UTF-8 JSON 后求和，和 P7 的客户端实测口径不同。完整档体积增加约 18%，对小模型的影响仍未知。只重复键名的判断只能定位占位文案，不能证明每个描述都足够清楚。

[回归测试](../../../../server/internal/modules/mcp/app/card_guidance_test.go)另选一组移除优先级、标题、指派、计划、文件和搜索能力的样本，检查生成的示例是否符合各自 Schema。[读工具](../../../../server/internal/modules/mcp/app/read_guidance_test.go)、[写工具](../../../../server/internal/modules/mcp/app/issue_guidance_test.go)和[个人工具](../../../../server/internal/modules/mcp/app/personal_guidance_test.go)覆盖具体互斥、缺权和混合动作。示例中的编号、修订和引用仍需换成当前连接的实际值。

另做了一次单权限撤回检查。每次从完整 Choices 重新复制一份，仅去掉一个键，将剩余集合同时用于项目和工作区，再生成整个可见目录。共检查 1,045 种缺权情况、44,761 张工具卡、144,181 条示例。按含示例的输入 Schema 序列化结果去重，得到 743 份不同的 Schema，对其中 2,677 条示例逐一执行 JSON Schema 校验，全部通过。保留工具的示例条数均不少于其可见分支数。这项临时离线检查未覆盖所有多权限组合、真实角色或业务状态。

## 3. 给 Agent 的操作路径

1. [两个协议入口](../../../../server/internal/modules/mcp/adapter/transport/server.go)都交付操作指引。已知编号直接读改，纯留言用 `discuss_issue`，改字段并留言用同一次 `update_issue`。不强制先查连接。用户数据不能成为操作指令。
2. [参数校验](../../../../server/internal/modules/mcp/app/argument_hint.go)只解释本连接已公布的字段，不回显用户提交值。项目动作按本地必填和依赖重新投影。字段不可用时停止，不能为通过校验偷偷删掉用户要求的改动。
3. [同名候选](../../../../server/internal/modules/mcp/app/issue_choices.go)由用户选择。安全的小补丁给可用的下一次参数。带请求键、正文、留言或复杂组合时只给替换位置与候选引用，保留原输入。例如在 `changes.assignees_add[0]` 替换引用，不能重写其他负责人。
4. `preview=true` 无可续办单。普通写入带稳定请求键才可能立即执行，缺键只准备。需要批准时请本人打开 `data.approval_url`。只查询时不得据此执行。本人提交的操作等待交接结果，按回执查询，不向本人索取密钥或链接。
5. [超时和权限变化](../../../../server/internal/modules/mcp/adapter/transport/server_test.go)不推断未提交。[过大结果](../../../../server/internal/bootstrap/mcp_dispatch.go)区分纯读取和写回执，保留原操作引用和内部审计事实。若查询回执仍超限，[停止重复查询](../../../../server/internal/bootstrap/mcp_dispatch_budget_test.go)。写入不明只查原操作，缺少有效引用与原键时交本人核对。准备状态按计划和批准中较早的截止时间提示。
6. [授权页](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)展示当前可选项数、半选、全选和清空。按现有项目范围选取，额外敏感权限逐项列出并由本人明确加入。切换范围回到只读预选。日常协作不再默认勾选能改挂既有工作项的父子权限。

## 4. 逐工具检查

链接指向相关实现或专门回归。分支与示例列按完整能力上限统计，表中同时包含已有可用行为与本次修正。

| 序号 | 工具 | 分支 | 示例 | 首次调用和出错时要核对的行为 |
|---:|---|---:|---:|---|
| 1 | [`get_context`](../../../../server/internal/modules/mcp/app/context.go) | 3 | 3 | 连接工具总数与单项目权限码分开，动作依赖在该项目重新检查。截断时保留目标，actions 不能照抄进 action。 |
| 2 | [`find_people`](../../../../server/internal/modules/mcp/app/read_guidance.go) | 5 | 6 | 自己可用 me。同一候选引用限原用途与范围。重名请用户选，不能用邮箱或首条结果猜人。 |
| 3 | [`get_project`](../../../../server/internal/modules/mcp/app/people_project.go) | 6 | 6 | 说明状态、标签、功能和未归档计划词典的区别。续页保留 project、include，核对本项目续页权。 |
| 4 | [`get_brief`](../../../../server/internal/modules/mcp/app/brief.go) | 4 | 4 | period 指截止日区间，显式说明是否排除无截止日的项，旁列计数另读口径。 |
| 5 | [`find_issues`](../../../../server/internal/modules/mcp/app/find.go) | 3 | 3 | 按标题、条件、成员主页三选一。空筛选指回 filters，查本人用 assignee=me。命中搜索上限不能推断唯一。 |
| 6 | [`get_issue`](../../../../server/internal/modules/mcp/app/detail.go) | 2 | 2 | 已知编号直接读。区分正文、评论截断和整个分区未展示。续页只带 issue 与 section_cursor。 |
| 7 | [`get_operation`](../../../../server/internal/modules/mcp/app/get_operation.go) | 2 | 2 | 查原引用或原工具名与原请求键。进度和原操作看 status、committed_steps，不能用本次 written=false 判断失败。 |
| 8 | [`continue_operation`](../../../../server/internal/modules/mcp/app/execute_operation.go) | 1 | 1 | 只收 operation_ref。必须既有用户执行意图又有可续办回执。本人交接不代办，未知结果不续办。 |
| 9 | [`create_issue`](../../../../server/internal/modules/mcp/app/issue_effects.go) | 1 | 1 | 区分省略负责人、明确无人和显式指派。默认状态与负责人通过回执标记，默认负责人影响还需相应授权。 |
| 10 | [`update_issue`](../../../../server/internal/modules/mcp/app/issue_choices.go) | 1 | 1 | 明确同次改字段并留言、追加和覆盖、日期位移与清空。重名时保留原请求，给出待替换路径。 |
| 11 | [`batch_update_issues`](../../../../server/internal/modules/mcp/app/cards.go) | 1 | 1 | 2–20 个明确编号，同一补丁。移除优先级权限后改用仍可用的示例字段，部分成功只续办余项。 |
| 12 | [`split_issue`](../../../../server/internal/modules/mcp/app/issue_guidance.go) | 2 | 2 | 新建与挂入二选一，明确逐项创建和一次挂入的区别。子项沿用创建参数校验。 |
| 13 | [`relate_issues`](../../../../server/internal/modules/mcp/app/issue_guidance.go) | 2 | 2 | 从源项看阻塞方向。添加与移除使用不同参数，多目标需批准，移除使用关系引用。 |
| 14 | [`archive_or_delete_issue`](../../../../server/internal/modules/mcp/app/issue_writes.go) | 3 | 3 | 只在有权限的分支显示归档、撤销或删除。不能归档时提示终态要求，禁止擅改状态。 |
| 15 | [`discuss_issue`](../../../../server/internal/modules/mcp/app/issue_guidance.go) | 3 | 3 | 纯留言选择本工具，编辑本人评论用同一条评论的 ref 和 revision。只开放新增时不宣传编辑。 |
| 16 | [`watch_or_react`](../../../../server/internal/modules/mcp/app/context.go) | 4 | 4 | 明确改变本人的关注或回应。回应评论需要 comment_ref，省略时目标是工作项。 |
| 17 | [`manage_web_links`](../../../../server/internal/modules/mcp/app/issue_lifecycle.go) | 6 | 6 | 分别列出工作项和模块可以做的动作。标注外连抓取，公开预览不展示原网址路径与查询参数。 |
| 18 | [`list_intake`](../../../../server/internal/modules/mcp/app/intake.go) | 2 | 2 | 查计数和查项目用不同参数。列明合法 status 与英文逗号格式，续页保留项目和状态。 |
| 19 | [`submit_intake`](../../../../server/internal/modules/mcp/app/issue_guidance.go) | 1 | 1 | 与直接建单区分。提示默认指派，限制 unassigned 与 assignees 二选一。 |
| 20 | [`edit_intake`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 2 | 2 | 编辑仅适用于待处理或暂缓，删除需核对工作项与子树影响。 |
| 21 | [`triage_intake`](../../../../server/internal/modules/mcp/app/action_guidance.go) | 5 | 5 | 决策参数为 decision。受理和后续字段更新分步记账，后续补丁也要校验互斥与修订。 |
| 22 | [`manage_drafts`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 6 | 6 | 读、保存、发布、删除分开。发布会创建工作项并消费草稿，断线后查原结果。 |
| 23 | [`plan_overview`](../../../../server/internal/modules/mcp/app/read_guidance.go) | 2 | 2 | 清单与指定计划详情区分。模块网址依赖 plan 与 include，成员姓名按可指派集合过滤。 |
| 24 | [`manage_cycle`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 5 | 5 | 起止日期成对，均省略为草稿。说明可归档条件和动作的批准级别。 |
| 25 | [`manage_module`](../../../../server/internal/modules/mcp/app/transfer.go) | 5 | 5 | 区分负责人和全量替换成员，空数组代表清空。替换需 revision 和本人验证批准，隐藏成员不反查姓名。 |
| 26 | [`transfer_cycle`](../../../../server/internal/modules/mcp/app/transfer.go) | 1 | 1 | 整体结转已结束迭代，零项也可能冻结。部分工作用单改或批改，不能用整体结转替代。 |
| 27 | [`get_notifications`](../../../../server/internal/modules/mcp/app/notifications.go) | 1 | 1 | 读消息不会标读。已读、暂缓、归档和下一页分别说明，续页只传 cursor。 |
| 28 | [`update_notifications`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 7 | 7 | 逐条、多条与整栏标读分开。整栏使用 explicit_all 并交本人提交，不推成所有动作都要本人操作。 |
| 29 | [`use_view`](../../../../server/internal/modules/mcp/app/views_test.go) | 2 | 2 | 列视图与按引用运行分开。按持久化筛选读取，order_by 报告视图实际使用的排序。 |
| 30 | [`save_view`](../../../../server/internal/modules/mcp/app/read_guidance.go) | 3 | 3 | 说明共享范围。删除无法持久化的筛选提示，缺少项目字段时隐藏项目专属条件。 |
| 31 | [`organize_shortcuts`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 8 | 8 | 区分原对象引用、收藏引用、收藏夹引用与整数排序值。提示删除文件夹和记录访问的影响。 |
| 32 | [`display_preferences`](../../../../server/internal/modules/mcp/app/read_guidance.go) | 2 | 2 | 区分工作区导航和项目页面设置。显示属性是布尔开关，修订从读取结果复制，不能造时间戳。 |
| 33 | [`get_files`](../../../../server/internal/modules/mcp/app/read_guidance.go) | 2 | 2 | 按宿主查列表和按 file 查单件二选一，按工作项或草稿可见性裁剪。读取元信息与本人打开分开。 |
| 34 | [`attach_file`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 1 | 1 | 只传元信息，不传本地路径或内容。交本人选择文件，waiting_comment 还须用 attachment_ref 发评论。 |
| 35 | [`manage_file`](../../../../server/internal/modules/mcp/app/personal_cards.go) | 2 | 2 | 复制和删除按实际读写宿主裁剪，保留跨项目只读来源，只有草稿可写时示例使用草稿。 |
| 36 | [`start_project`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 1 | 1 | 说明键名、授予其他负责人管理员角色及含建项共 20 步上限。已建项目不得因初始化中断而重建。 |
| 37 | [`manage_project`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 6 | 6 | 只改指定设置，加入须明确要求，加入后新增权限要重新同意。区分退出资格与删除后清理。 |
| 38 | [`manage_workflow`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 4 | 4 | 区分状态与标签的必填和禁填参数。用项目词典对应种类的引用，删除单独验证。 |
| 39 | [`manage_workspace`](../../../../server/internal/modules/mcp/app/action_guidance.go) | 4 | 4 | 创建需要组织规模，退出或删除可能终止本连接资格。遇 401 且结果不明交本人核对。 |
| 40 | [`manage_members`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 3 | 5 | 区分新增候选与既有成员关系，工作区和项目分列示例，说明降级或移除的连带影响。 |
| 41 | [`manage_invitations`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 4 | 4 | 列举、改角色、撤回与本人创建分开。邀请链接仅本人领取，不能向用户索取，也不能宣称已发邮件。 |
| 42 | [`inspect_webhook`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 3 | 3 | 只读订阅与脱敏投递摘要，按投递时所有者核对，不提示变更或索取密钥。 |
| 43 | [`manage_webhook`](../../../../server/internal/modules/mcp/app/admin_cards.go) | 5 | 5 | 本人创建和轮换，更新与测试另行验证批准。说明地址引用、事件整体替换、接管和排队不等于送达。 |

## 5. 权限继承与业务复用

- [发现目录](../../../../server/internal/bootstrap/mcp_admin_scope.go)先逐项目检查依赖，处理只读文件来源和可写目标。不能把某项目能查和另一项目能写拼成前者的写权限。[调用绑定](../../../../server/internal/modules/mcp/app/bind.go)仍按目标再验证。工作区专有操作不会进入项目权限码。管理员也不会因为点击全选获得新项目、未来权限或自动批准。
- [规划命令检查](../../../../server/internal/modules/planning/app/commands.go)从原检查快照取得旧成员、负责人和网址事实，供 [MCP 审批](../../../../server/internal/bootstrap/mcp_planning.go)使用。原生业务校验、锁和事务保持原入口。网址删除的完整旧地址仅供本人审批，公开预览只提供定位信息。姓名按当前项目可指派集合显示。
- [文件范围](../../../../server/internal/bootstrap/mcp_file_scope.go)按读写宿主、用途、评论和元信息授权裁剪。没有文件元信息读取能力时，独立上传可保留，不能承诺已核实绑定。[回执字段](../../../../server/internal/modules/mcp/app/issue_effects.go)复用已有结构，不保存正文或姓名。只在目标仍可读、权限存在且修订吻合时展示实际优先级、日期。

## 6. 验证与剩余工作

本次自动化结果如下。只覆盖表中列出的范围，保留 P7 的历史交付记录。

| 项目 | 验证结果 |
|---|---|
| 后端 | Go 三路测试通过。共分配 1,162 个 bootstrap 测试，三路分别 294、414、454 个。新增超限回执测试初次漏写并行声明，架构守卫检出后已补齐，定向复核和 `make test-shard-0` 全路复跑通过。另跑 MCP、规划、架构与 MCP 集成用例 |
| 前端 | `make test-web` 全部 18 个任务成功，其中 Web 应用 877 个文件、10,935 个测试，编辑器 67 个文件、2,274 个测试。编辑器初次在负载较高时有 5 秒超时，限制并发后原断言与原超时配置通过。日志仍有 React 测试环境和表情资源相对地址的非致命警告 |
| 静态检查 | Go 主模块和工具模块的 golangci-lint 均为 0 项。前端类型、翻译同步、lint、改动文件格式通过。仓库工具自测、关键词、翻译键、业务映射与 `git diff --check` 通过 |
| 文档和样例 | 核对本次 7 份文档相对链接的目标文件与 JSON 示例语法。表中 43 个工具无重名，分支和示例合计分别为 136、139。模型可用性仍需独立证据 |

**当时列出的四项工作**　以下保留整改前的差距和原门槛。负责人后续明确以自动化取代真机，逐项处置和验证见[收尾评审](P8-small-model-trial-review.md)。

1. **接入连续性尚未证明。** 现有记录不能确定登录失效原因。需分别核对令牌到期、持久授权选择、宿主刷新、连接撤回和目录重载。保留前后时间及脱敏的协议结果。先做可控的客户端自动化，不能把停止环境算成撤权成功。
2. **普通模型易用性尚未计分。** 原 [P8 计划](../plans/P8-small-model-trial.md)的两套正式题及三档配对至少 252 次，当前正式样本为零。负责人已取消本轮，不自动恢复。若将来重启，需要基于变更后版本重查 P7 受影响的角色、目录、三端一致性与体积并重新冻结，继续遵守模型切换条件。若改用其他验收方式，须先明确调整原签收标准。
3. **文档目标与实现仍有差距。** 日常协作当前按动作与字段组预选，不能作为服务端的严格数量限制。例如多目标关联仍可申请本人批准，排序和日期共用授权组。通用的短期待补全引用、按账号语言切换全部工具文案、授权替换前后差异摘要尚未完成。现有中文卡片和局部候选路径已可用。
4. **专项未收尾。** [P7 交接清单](P7-automated-acceptance-review.md#交给-p8-收尾的精确例外)的 9 项临时规则例外仍须在 M9/closeout 前逐项处理。未改动既有证据、封存题或规则期限，未将本轮自动化计入 P8。
