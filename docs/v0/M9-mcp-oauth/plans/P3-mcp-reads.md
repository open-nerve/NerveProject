# M9 / P3 实施计划 · MCP 协议与六个只读工具

**阶段结论**　[验收记录](../reviews/P3-mcp-reads-review.md) · 六项只读工具，允许进入 P4

> **给执行者**　用 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 按 Task 推进，用勾选框跟踪步骤。先核对 P2 的授权和失效证据。以下均为计划。

**Goal**　兼容客户端只凭授权连接即可查本人范围、项目词典、候选、简报、清单、详情与最新讨论。只读工具不改变业务状态。

**Architecture**　协议层负责传输与版本，mcp 适配器按 P1 登记生成目录与返回契约，应用层通过 bootstrap 接入各模块原有用例。P2 提供受限主体和出站复核。项目可见性在业务查询前收窄，详情只投影允许字段。

**Tech Stack**　Go、PostgreSQL、sqlc、P1 核准的 MCP 依赖、TypeScript、React Router 与 Playwright。独立报文夹具不复用待测服务的报文构造器。

**Spec**　[本阶段规格](../specs/P3-mcp-reads.md) · [选择与参数](../tool-catalog.md) · [样例和回归](../acceptance.md) · [总设计](../M9-design.md)

## Global Constraints

- 等 P2 契约、资源认证、应用管理和新旧凭证隔离通过后再开放只读入口。所有路径以仓库根为基准，模块短路径如 `issue/` 属于 `server/internal/modules/`。P3 仅新增六个工具，不生成 169 个 REST 代理，不开放未完成的动作。
- 请求总预算 15 秒，独立读并行最多 3 路，同一个快照的查询按连接串行。列表默认 10、最多 25，候选最多 5。评论默认最近 2 条，可指定 1–10。正文默认最多 1,200 字符。普通结果目标 4 KiB，详情上限 16 KiB。
- 原生 REST 响应、权限判断、日期词汇、列表顺序和评论顺序均有对照测试。不得从最后一页删隐藏项来代替查询前授权，不能为 UI 或 Agent 建新的业务角色表。
- 各 Task 先留下失败测试和差异，再执行实现、复跑与小范围回归，分别记录可复查命令与结果，按 Task 独立提交。P3 使用仅限测试环境的账号与模拟客户端。敏感故事全程使用 P2 专属项目和隔离产物检查，失败断言不回显原始报文、敏感 URL 或正文。

## Review Focus

1. 兼容客户端省略主档字段时，应按旧版有效握手处理。主档头体冲突不得自动降级（T1）。
2. 同一账号多连接、降权、撤销或人员离开后，旧目录、候选、历史与游标都不再携带过期权限（T2–T4）。
3. 模糊查询、精确编号、归档列表和成员主页各有独立授权路径，不能因统一输入错用分支（T3、T5）。
4. 跨时区、不可见阻塞、评论同一时间、正文截断不能造成错误的“没有”“最新”或“总计”（T6–T8）。
5. 单看文本或只有一部分工具可见时，下一步在当前目录中仍有效且能直接按 Schema 执行（T2、T8、T9）。

## Tasks

阶段入口先核对 P2 的依赖交付，推进 `tools/keywords.json` 的 phase 到 `M9/P3`。运行 `node tools/parity.mjs` 与 `node tools/keywords.mjs` 核对到期项。每补齐一个故事版本同步更新其 lacks，不能留到阶段末才改登记。

### T1 双协议传输与失败语义 · P3-A1、P3-A5

**路径**　`server/internal/bootstrap/app_serve.go`、`server/internal/platform/httpserver/`、按 P1 落位的协议层与 `mcp/adapter/`，新增 `server/internal/bootstrap/mcp_protocol_test.go`。

- [x] 先为主档直接调用、发现、兼容档初始化、已接受通知、默认方法和两版工具调用录入原始请求样本。固定预期 HTTP 状态、响应类型、版本信号和无凭证挑战。补冲突头、缺字段、错误版本、重复参数、跨来源和超预算。
- [x] 在 P2 的资源验证后选对应编解码器。建立版本无关的工具请求与返回对象。分别处理协议错误、业务错误和 scope 挑战，保留请求 ID，拒绝客户端注入调用者。按 P1 约定处理 Host、Origin、预检和取消。
- [x] 同一业务参数跑两档，比较剥离外壳后的业务结果。验证兼容档不接受主档矛盾信号，未知工具与不可发现名称不可区分，客户端取消不留下占用连接或未终止读取。

### T2 目录投影、上下文和当前连接 · P3-A1、P3-A6

**路径**　`mcp/app/`、`mcp/adapter/`、`identity/app/`、`project/app/list_projects.go`、`server/internal/bootstrap/app_modules.go`、P2 新增的连接页面及 `api/modules/identity.yaml` 中的连接详情。

- [x] 以相同用户的不同连接构造三组目录样本，覆盖完整读、仅项目日常预设和无完整项目成员资格。用一页放不下的目录测试尺寸验证稳定分页，列举未授权字段、示例、相邻推荐和复用旧目录调用的预期。
- [x] 接入 P1 登记及 P2 的逐目标授权。`get_context` 返回最少身份、时间、范围与入口。连接详情页面和 API 展示同一份当下有效的能力说明。缺乏项目详情权限时不读取内部词典。
- [x] 核对同一授权两版目录排序与集合相同。完整样本为六个只读工具，紧凑档没有 get_project。分别变更项目角色、同意范围和不相关隐藏对象，前两项及时收窄，后一项不改变目录。页面、文案、契约按生成流程验证。

### T3 受限读取与稳定引用 · P3-A2、P3-A4、P3-A5

**路径**　`access/app/authorizer.go`、`access/app/readable.go`、`issue/app/visible_projects.go`、`issue/app/get_issue_by_identifier.go`、`issue/domain/identifier.go`、`project/adapter/postgres/queries/{visible_issue_projects,historical_issue_projects}.sql`，新增 `server/internal/bootstrap/mcp_visibility_test.go`。

- [x] 审查 02。按[双副本表](../specs/P3-mcp-reads.md#25-详情和回答预算)先复现只有 `İ-1` 时 `I-1` 折叠命中，加入隐藏的 `I-1` 后同一请求变成未命中。固定角色、可见数据与授权不变。将同名项目改键复用、归档对象、跨项目历史、工作区管理员兼项目访客另列为 R02、R03、R06。
- [x] 接入 P1 精确定位端口，对 `get_context` 指定项、`get_issue` 和编号链接统一按原生全集定位，再核对输入项目键的规范大写与存储键逐字一致及实际权限。近似、隐藏、缺失都给同一未命中。直接命中失败不得暗中回落搜索。
- [x] 区分原编号的精确定位、受限模糊检索、历史关联和已签发 ref 四条路径。使用相同真实父级与工作区 ID。ref 及游标绑定授权版本、主体、用途和真实对象，本站链接只按已知路径解析。
- [x] 审查 01。在读取与出站间分别注入撤销、工作区角色从管理员降为成员且成员代次不变。构造依赖管理员资格的资源，验证原快照外重判后失权内容不出站，未受影响连接正常。分别去掉一次历史范围交集与精确目标复核，应各有失败断言。恢复后复跑原始用户、PAT 和访客路径。

### T4 项目设置与人员候选 · P3-A2

**路径**　`project/app/{get_project,list_members,list_states,list_labels}.go`、`workspace/app/list_members.go`、`issue/domain/issue.go`、`issue/app/description.go`、`server/internal/bootstrap/workspace_ports.go`，新增 `server/internal/bootstrap/mcp_people_test.go`。

- [x] 先布置两个同名候选、一个终止成员、一个访客和另一个项目的同名人员。准备两个项目同名状态及同一项目完成组的两个不同状态，分别检查概览、词典和指派资格。
- [x] 实现 `get_project` 和 `find_people`。复用既有项目读取与词典，先选有效项目账户再取可见显示名。同一读快照检查用途，明确区分账号引用和成员关系引用。当前账号可通过 me 解析，仍需满足指派限制。
- [x] 核对候选、排序和可见数量不受域外人员影响。歧义最多返回五个选项，不自动选中。禁止泄露邮箱和签名头像，P6 的新增成员与建项负责人用途在 P3 尚不可选。复测工作区访客与项目管理员的可用字段。

### T5 搜索与列表四条路线 · P3-A3、P3-A5

**路径**　`issue/domain/{search,list_query,listvocab,list_date}.go`、`issue/app/{search_issues,list_issues,list_member_issues,list_workspace_issues,listing}.go`、`issue/adapter/postgres/queries/{search_issues,list_issues}.sql`、`server/internal/bootstrap/permission_matrix_search_test.go`。

- [x] 先建有效组合表和无效语料。覆盖空数组、重复标量、仅裸数字、带项目条件、工作区禁用字段、来源与目的不成对、个人页关系、日期交集和 none 混用。记录相同查询在原页面及 API 的次序和范围。
- [x] `find_issues` 依据 query、project、filters 与 profile 调用正确用例。类型化检查必须在向原解析器提供值前完成。只有真正可分页的列表才签发 cursor。归档列表保留原额外判定，工作区本人筛选无需打开成员主页。
- [x] 构造至少两页可见记录并穿插域外记录。只修改隐藏记录，核对每页可见项、排序、总数与翻页行为不变。搜索达到上限提示缩小条件，不生成假下一页。旧游标与更改条件、连接、版本的组合均拒绝。
- [x] 复用 T3 双副本，只有独立发起的 `query` 才在授权内选候选。对比相同近似输入在两份副本的可见候选、排序、数量和下一步。选中可见项后用 ref 读到同一对象，撤权、改键复用或换连接不改指其他对象。

### T6 单项详情、历史与最新讨论 · P3-A4、P3-A6

**路径**　`issue/app/{get_issue,comments,activities,description_versions,list_relations,sub_issues}.go`、`issue/adapter/postgres/queries/comments.sql`、`issue/adapter/postgres/comments.go`、`issue/adapter/http/activities.go`。新增 `server/internal/bootstrap/mcp_issue_detail_test.go`。

- [x] 布置三页评论，最新两条同一时间，额外放入不可见历史关联和超长正文。要求默认两条的 ID 和顺序与数据库按 created_at、id 同向倒序一致，原 REST 的第一页仍为最早记录。
- [x] 在原模块增有界倒序读和分区游标，沿用原生鉴权和反应投影。`get_issue` 一次返回摘要、revision 和所需分区。正文历史、活动、关系、父子分别复核。隐藏关联在分页前剔除。
- [x] 分别用 `I-1`、`İ-1` 及对应链接调用两档协议，比较同一输入在两份副本上的文本、结构化状态与建议，前者均未命中，后者均读到 `İ-1`。REST 在仅有折叠候选时仍按原规则命中，委托的额外收紧单列为预期差异。
- [x] 验证新查询只取所需窗口及判断是否还有下一页的记录，不按页回扫旧评论。检查同时间翻页、最新与普通顺序隔离、不同分区游标不可互换。回复不含文件签名，业务表中关注、已读和最近访问无新增。

### T7 简报与受限聚合 · P3-A3、P3-A6

**路径**　`mcp/app/`、`issue/app/listing.go`、`issue/app/list_relations.go`、拟补 `issue/adapter/postgres/queries/brief.sql` 及模块内批量读端口。新增 `server/internal/bootstrap/mcp_brief_test.go`。

- [x] 用固定时钟构造同一瞬间当地日期不同的两个项目，含逾期、今天、未来、无日期、已完成、取消、本人非负责人、跨项目阻塞与不可见对象。预先写出逐项目精确清单和口径。
- [x] `get_brief` 按 mine、overdue、blocked 分流。按项目时区计算当地日期，复用 T5 的状态与指派口径。对可见关系批量读取，明确完成的证据和未覆盖来源。跨来源不能共用快照时分别给出统计边界。
- [x] 对照全清单结果和数据库断言。只有可见的显式阻塞进入结果，不按项目或任务逐条查询。故意压缩读取预算，只返回已核实的下界或明确失败，禁止报零。未接入的通知、收集箱与计划统计不生成入口。

### T8 回答预算、审计和超时 · P3-A5、P3-A6

**路径**　`mcp/adapter/`、`mcp/app/`、`audit/app/`、`server/internal/bootstrap/app_serve.go`，拟补 `server/internal/bootstrap/mcp_read_budget_test.go`。

- [x] 用中英文长文本、多字节字符、超长候选、正文中的恶意指令和隐藏引用构造边界样本。先断言文本与结构体的状态、下一步和截断信息相同，所有 next 均通过当前授权的输入 Schema。
- [x] 固定投影和裁剪顺序，先去掉非必需展开，再减小当前页。保留 UTF-8 完整性，游标从实际输出末项续读。对资源入口落实每用户和连接预算，记录最小调用统计，向 P6 提供本人时间线需要的字段。
- [x] 比对普通和详情响应字节数、查询次数和取消后的资源释放。模拟审计统计失败、断线与出站前撤销，核对不伪造成功、不记录原始内容。跑 `cd server && go test ./internal/modules/mcp/... ./internal/modules/issue/... ./internal/bootstrap -run 'MCP|Search|ListIssue|Comment|PermissionMatrix'`。

### T9 三端对照与阶段交付 · P3-A1 至 P3-A6

**路径**　`e2e/stories/mcp/`、`e2e/fixtures/assert/mcp-reads.ts`、`tools/parity.json`，拟写 `docs/v0/M9-mcp-oauth/reviews/P3-mcp-reads-review.md`。

- [x] L5–L8 分别提供 page 与 API 两份故事，独立文件实际导入、调用规格第 4 节的同一数据库断言。L5 本人连接接口走会话，L6–L8 原业务接口使用 PAT。L7 把页面和 REST 的实际可见清单作为摘要计算的依据，不为测试新增假页面。
- [x] 第三份隔离副本用真实 OAuth 交互产生受限凭据，由独立测试客户端调用六个工具。复验 R02、R03、R04、R06、R12 的查询场景，记录模型只读文本能拿到的信息，禁止将自动检查写成模型成绩。审查 11。核对专属项目命中 L5–L8 且普通项目未重复采集，复验失败报告仅含允许字段，上传前检查不可跳过。
- [x] 配对后移除 L5–L8 的 `until M9/P4` 记录，登记 pairs，执行 `node tools/parity.mjs`、`make gen-check`、`make lint`、`make knip`、`make test`、`make test-web` 和 `make e2e`。按编号登记正反例、输出摘要、性能和隐私证据。交接 P4 的双副本、编号判定、稳定引用、字段修订和读写前提，以及 P5、P6 延后的扩展分支。
