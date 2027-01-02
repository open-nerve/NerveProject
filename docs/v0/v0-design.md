# Nerve v0 总体设计

| 项 | 内容 |
|---|---|
| 版本 | v0（启动首版 M0–M8，追加专项 M9） |
| 日期 | 2026-09-22 |
| 状态 | 已批准 |
| 代码基线 | Plane v1.4.2，提交 `02c19e1`（仅作参考，放在仓库外的 `plane/`；`02c19e1` 是 `preview` 分支，`v1.4.2` 标签指向 `5f7d927`，两者的迁移文件逐字节相同，见 [`tools/plane-schema/README.md`](../../tools/plane-schema/README.md)） |
| 协议 | AGPL-3.0 |
| 仓库 | https://github.com/open-nerve/NerveProject |

相关文档：[文档约定](../README.md) · [与 Plane 的差异清单](plane-diff.md) · [前端改动清单](frontend-changes.md)

---

## 0. 背景与目标

### 0.1 产品定位
Nerve 是一个轻量的多人协作项目管理系统，面向企业和互联网团队，对标飞书项目、Plane、Jira，但更轻。v0 的目标是做出一个能用的启动版本：一个小团队可以用它真实地管理项目，并且可以按 AGPL 开源发布。

### 0.2 核心原则
1. **账户不区分使用者。** 一个账户就是一个用户，权限由管理员分配。它背后是真人在页面上操作，还是 Agent 在调接口，产品不知道，也不关心。数据模型中不存在"机器人账户""Agent 账户"之类的区分。
2. **页面能做的，接口都能做。** 前端只是公开接口的一个使用方，没有只给前端用的隐藏接口。所有规则都在服务端执行。
3. **站在 Plane 的肩膀上。** 前端复用 Plane 的代码（裁剪后）；后端用 Go 重写；保留下来的功能，其表结构和业务规则照搬 Plane。我们要做的是决定"要哪些、不要哪些"，而不是从零设计需求。
4. **轻量。** 默认部署只有一个 Go 可执行文件（前端内嵌其中）加一个 Postgres。不需要 Redis、消息队列或对象存储。
5. **代码干净。**
   - 后端严格遵循 SOLID，职责清楚，没有循环依赖，没有上帝文件，但也不过度设计（见第 6 节）。
   - 前端把不要的功能删干净，不保留兼容代码，前后端的数据结构统一（见第 7 节）。

### 0.3 做法概要
- **前端**：分叉 Plane 的 `apps/web` 及其依赖包，删掉不要的功能，然后直接对接新接口。前端的数据类型由 OpenAPI 生成。
- **后端**：用 Go 实现一套**全新设计的 REST 接口 `/api/v0`**。先写 OpenAPI 描述，再生成代码。
- **数据库**：保留的功能照搬 Plane 的表结构，每一处改动都登记到[差异清单](plane-diff.md)。

---

## 1. 范围

### 1.1 v0 保留的功能

| 领域 | 功能 |
|---|---|
| 账户与认证 | 邮箱密码注册、登录、退出、修改密码；个人资料和偏好；新手引导；个人访问令牌（PAT） |
| 工作区 | 工作区、成员与角色（管理员 / 成员 / 访客）、成员邀请（只有工作区管理员发出邀请，由他复制邀请链接交给对方，对方凭链接接受；不发邮件） |
| 项目 | 项目、项目成员与角色、项目标识（如 `PROJ`）、项目功能开关（迭代 / 模块 / 视图 / 收集箱）、每个成员的显示设置 |
| 状态与标签 | 按组划分的自定义状态（待规划 / 未开始 / 进行中 / 已完成 / 已取消 / 待分诊）、项目标签（支持层级） |
| 工作项 | 标题、富文本描述、状态、优先级、负责人、标签、起止日期、父子任务、关联关系（阻塞 / 关联 / 重复等）、链接、附件 |
| 列表视图 | 列表、看板、表格、日历四种布局；筛选、分组、子分组、排序 |
| 评论与动态 | 评论、表情回应（工作项和评论都支持）、操作动态 |
| 历史版本 | 描述修改历史（可查看、可还原） |
| 草稿 | 个人草稿，可发布为工作项 |
| **归档** | 工作项归档与恢复（仅限已完成或已取消的）；项目级自动归档（已完成或已取消、且 N 个月未更新的工作项自动归档）；迭代归档（仅限已结束的）；模块归档（仅限已完成或已取消的）；项目归档。已归档的对象默认不出现在列表、看板和搜索中，可以在"归档"页查看和恢复 |
| 迭代 | 迭代（Sprint）、进度与燃尽图、把未完成的工作项转到其他迭代 |
| 模块 | 模块、模块负责人和成员、模块链接 |
| 视图 | 保存的项目视图；跨项目的工作区视图（分配给我的、我创建的、我关注的等） |
| 需求收集箱 | 提交到收集箱、分诊（接受 / 拒绝 / 暂缓 / 标记重复） |
| 通知 | 站内通知、关注工作项、@提及 |
| 收藏与访问 | 侧边栏收藏、最近访问 |
| 文件 | 附件、描述中的图片、头像、工作区图标、项目封面 |
| 搜索 | 命令面板搜索、选择父任务或关联任务时的搜索、@成员搜索、按编号（`PROJ-12`）搜索 |
| 开放能力 | Webhook、接口调用日志、对外接口文档（OpenAPI） |

### 1.2 v0 不做的功能（从代码中彻底删除）
- 文档页（Pages）及其实时协作服务（apps/live）
- 估算（Estimates）、甘特图和时间线
- 自动关闭（项目自动化中的"长期未更新的工作项自动关闭"）
- 数据分析、导出、便签、首页快捷链接、首页个性化（包括侧边栏的自定义导航）、自定义主题
- 公开发布看板（apps/space）、实例管理后台（apps/admin；实例配置改由配置文件和命令行管理）
- 第三方登录（OAuth）、验证码登录、找回密码、所有邮件发送（包括通知邮件和邮件通知偏好）
- AI 助手、Unsplash 封面图、遥测、更新日志
- 项目邀请（改为直接从工作区成员中添加）
- Plane 企业版残留（Epic、团队、工作项类型、升级和计费提示）以及 Plane 自身的死代码

### 1.3 关键决策记录

| 决策 | 选择 | 放弃的方案及原因 |
|---|---|---|
| 架构形态 | 传统的客户端 + 服务端 + Postgres | Supabase 无服务方案：最初想尝试，经权衡后放弃，改用成熟的架构 |
| 后端语言 | Go | Node TS：能和前端共用类型，但内存占用更高。接口一致性改由"先写接口描述、再生成代码"来保证 |
| 后端架构 | 模块化单体 + 端口与适配器，只在一处接线 | 按技术分层堆放（容易长出上帝文件）；微服务、CQRS、依赖注入框架（对当前规模属于过度设计） |
| 接口策略 | 全新设计的干净接口 | 兼容 Plane 的接口：前端改动小，但要背上 Plane 接口的全部历史包袱，也不适合作为公开接口 |
| 接口版本 | `/api/v0`，与产品主版本号一致 | `/api/v1`：和文档中的 v0 不一致，容易混淆 |
| 前端数据类型 | 以 OpenAPI 生成的类型为准，store 直接使用新接口的数据结构 | 用转换层把新接口的数据翻译成 Plane 旧类型：属于兼容代码，会让前后端长期不统一 |
| 认证方式 | 所有调用方统一用 `Authorization: Bearer`（JWT 访问令牌 + 刷新令牌 + PAT） | 会话 Cookie：程序调用不方便，还需要处理 CSRF |
| 配置 | 分环境的配置文件（dev / test / prod）+ 环境变量覆盖 | 只用环境变量：不同环境的配置不直观，也不便于统一管理 |
| 开源协议 | AGPL-3.0，并换掉 Plane 品牌 | 闭源商业化：和复用 Plane 前端代码相冲突 |
| 文件存储 | 默认存本地磁盘；可切换到任意 S3 兼容存储 | MinIO：社区版已于 2026-04 归档，停止维护。RustFS：2026-09 才发布 1.0，过去一年有多个严重安全漏洞，内存占用也高 |
| 草稿 | 一张表，`payload` 字段存"创建工作项"的请求体 | Plane 的 5 张表：结构冗余。在工作项表上加 `is_draft` 标记：会占用编号，也会污染所有查询 |
| 分组 | 在服务端完成（一条 SQL 返回每组的前 N 条和总数） | 由前端拼装：看板加泳道时请求数会成倍增长 |
| 去掉的功能 | 从代码中彻底删除 | 用开关隐藏或返回空数据：留下的死代码会误导后续维护 |

---

## 2. 总体架构

```
            浏览器（Nerve 前端，基于 Plane 分叉）          Agent / 脚本
                         │ Bearer（JWT）                      │ Bearer（JWT 或 PAT）
                         └──────────────┬─────────────────────┘
                                        ▼
            ┌──────────────── nerve（Go，单个进程）───────────────────┐
            │  /api/v0 接口层（由 OpenAPI 生成）                       │
            │  业务模块（用例 + 领域规则），每个写操作一个事务             │
            │  River 后台任务：通知分发、Webhook 投递等                  │
            │  River 定时任务：自动归档、物理删除、各类清理               │
            │  托管前端静态文件（go:embed）                             │
            └───────────────┬──────────────────────────┬─────────────┘
                            ▼                          ▼
                      PostgreSQL 18            文件存储：本地磁盘（默认）
                                               或任意 S3 兼容存储
```

### 2.1 运行形态
- **默认部署**：一个 `nerve` 可执行文件加一个 Postgres。需要 HTTPS 时，在前面加一层 Caddy 等反向代理。
- **配置**：分环境的配置文件加环境变量覆盖，详见 6.8。
- **不需要的组件**：Redis、RabbitMQ、Celery、实时协作服务、独立的前端服务器。

### 2.2 仓库结构
```
NerveProject/
  api/          接口契约，是唯一的依据：按模块拆分的描述文件，打包为 api/dist/openapi.yaml
  server/       Go 后端
  web/          前端（pnpm monorepo：apps/web + 所需的 packages）
  e2e/          Playwright 端到端测试
  deploy/       docker compose 等部署配置
  tools/        不属于运行时的工具（如 Plane 表结构快照）
  docs/         设计与过程文档
  LICENSE       AGPL-3.0
```
仓库根目录同时是 pnpm 工作区的根（包含 `web/` 下的应用和包，以及 `e2e/`），这样端到端测试可以直接使用生成的 TS 客户端。`plane/` 和 `refer/` 只是本地的参考代码，已加入 `.gitignore`。完整布局见 [M0 设计文档](M0-foundation/M0-design.md#2-仓库布局m0-完成时)。

### 2.3 版权与品牌
- 仓库使用 AGPL-3.0。`web/` 中来自 Plane 的文件保留原有的版权声明。
- AGPL 授予的是代码的使用权，**不包括商标**。产品名为 Nerve，Plane 的名称和 Logo 必须全部替换。

---

## 3. 接口设计规范

### 3.1 基本约定
- **路径前缀**：`/api/v0`。**接口版本号与产品主版本号保持一致**：
  - v0 期间允许不兼容的修改，修改时同步更新 `openapi.yaml` 和前端。
  - 发布 v1 时，接口升级为 `/api/v1`，并从那时起承诺向后兼容。
  - v0 期间的不兼容修改，那一版的发布说明逐条写明（2026-12-25 起，总说明对外也这样答应）。
  - 接口会加属性、枚举值、错误码与 Webhook 事件类型而不改路径里的版本，调用方忽略不认识的；对外的那一份描述里，凡是回答或 Webhook 的负载里有的对象都不写成封闭的，请求与回答共用的也一样，只在请求里出现的才写成封闭（2026-12-26 起）；请求里不认识的属性一律拒绝，不看它的对象在描述里封不封闭，总说明也这样写明。
- **字段命名**：JSON 字段用 snake_case，和数据库列名、前端类型保持一致。
- **数据格式**：ID 一律用 UUID 字符串；时间用 RFC 3339 格式（UTC）；日期用 `YYYY-MM-DD`。
- **HTTP 方法**：
  - GET 查询，POST 创建，DELETE 删除（软删除）。
  - PATCH 部分更新：只改传入的字段，传 `null` 表示清空。
  - **POST 和 PATCH 都返回改完之后的完整资源。** 例外：注册（`POST /api/v0/auth/register`）返回令牌，不返回新建的账户，账户由 `GET /api/v0/me` 读取；登录（`POST /api/v0/auth/login`）和续期（`POST /api/v0/auth/refresh`）同样返回令牌；退出（`POST /api/v0/auth/logout`）、修改密码（`POST /api/v0/me/change-password`）和停用账户（`POST /api/v0/me/deactivate`）没有要返回的资源，返回 204（M2 设计 5.1）。
- **接口描述**：放在 `api/`，按模块拆分（`api/modules/<模块>.yaml`，公共组件放在 `api/common.yaml`），打包为 `api/dist/openapi.yaml`。先改接口描述，再写实现。
- **OpenAPI 版本：已定为 3.1**（`openapi: 3.1.0`）。M0/P3 验证了整条工具链，结论和写法约定见 [P3 spec](M0-foundation/specs/P3-api-contract.md) 2.2、2.4。

### 3.2 路由：列表挂在父资源下，单个资源用短路径
```
GET   /api/v0/workspaces
GET   /api/v0/workspaces/{slug}/projects
GET   /api/v0/projects/{project_id}/issues
POST  /api/v0/projects/{project_id}/issues
GET   /api/v0/issues/{issue_id}
PATCH /api/v0/issues/{issue_id}
GET   /api/v0/workspaces/{slug}/issues/{PROJ-12}     按编号取
GET   /api/v0/workspaces/{slug}/issues               跨项目列表（供工作区视图使用）
GET   /api/v0/issues/{issue_id}/comments
```
- **为什么不需要层级 ID**：项目、工作项等资源的 UUID 全局唯一，服务端能自己查出归属并校验权限，调用方不需要凑齐多层 ID。
- **关联字段放在工作项本身**：负责人、标签、迭代、模块都是工作项自己的字段（`assignee_ids`、`label_ids`、`cycle_id`、`module_ids`），一次 PATCH 就能改完。负责人、标签、模块有两种改法：给整份新名单，或给“加哪些、减哪些”（`add_label_ids`、`remove_label_ids`，另两样同式；2026-12-27 起）。后一种在锁住工作项所在的项目之后对着当时的名单做，两个人同时各加一个，两个都在；整份的后写盖掉先写的。
- **少数业务动作**：用 `POST /资源/{id}/动作名`，例如：
  - `POST /issues/{id}/archive`、`POST /issues/{id}/unarchive`（迭代、模块、项目同理）
  - `POST /cycles/{id}/transfer-issues`
  - `POST /drafts/{id}/publish`
  - `POST /api/v0/workspaces/{slug}/notifications/mark-all-read`（请求体是通知列表的筛选，回答标了几条；M7/P1c）
- **最近访问**：由前端显式调用 `POST /api/v0/me/recent-visits` 记录。所有 GET 请求都没有副作用。

### 3.3 筛选
- 用普通查询参数：`?state_id=a,b&assignee_id=me&priority=urgent,high&target_date=2026-09-01..2026-09-30`。
- 不同参数之间是 AND 关系；CSV 内是 OR；`me` 表示当前账户。工作项列表的 `label_id`、`assignee_id` 可用 `none` 表示没有值，`priority=none` 是优先级枚举；`none` 可与合格 UUID 并列。
- 工作项的 `start_date`、`target_date` 接受单日、闭区间 `a..b`、`..b`、`a..` 和 `none`；日期参数可重复，全部条件 AND。`none` 不与其他日期条件并存；两个合法范围交集为空返回空列表。空 CSV 项、错误 UUID/词值均 422 `validation_failed`，字段错误 `not_allowed`；读不出来的日期条件（没有这一天、反向区间、两头都空）答 `invalid_format`，指到第几个（`start_date[1]`），列表、搜索与存下的筛选（`filters.start_date[1]`）都这样，收集箱的 `created_at`、`updated_at` 只收一个，指着名字；没有声明的参数、给了两次的参数同样，这一条是全部操作的规则（2026-12-25 起，由契约生成名单，`platform/httpserver` 一处核对）；值不合参数声明的类型（布尔只收 `true`、`false`，整数，UUID）答 422 `invalid_format`；400 只剩读不出来的：路径参数不合类型、带空字节或不是 UTF-8，缺了必给的参数，查询串或 `cursor` 解不开。同一个日期上的几条没有条数的上限，服务端合成一段再查；具体页面允许的参数见 [M4/P5 spec §2.3](M4-issue-core/specs/P5-issue-list.md#23-查询语言与错误)。
- **归档**：列表默认不包含已归档的对象；传 `?archived=true` 只返回已归档的对象。
- 依据：Plane 社区版前端的筛选器只会生成"多个条件全部满足"的组合，每个条件只有"等于 / 属于 / 范围"三种判断，上面的格式能完整表达。

### 3.4 分页与分组
- **分页**：用游标。请求带 `?limit=50&cursor=...`，响应格式为 `{ "data": [...], "next_cursor": "..." }`，最后一页的 `next_cursor` 是 `null`。游标是不透明的字符串：封套（版本号加载荷，base64url 编码）由 `internal/shared` 定义，载荷由各个列表按自己的排序定义，例如 PAT 列表的载荷是这一页最后一行的 `(created_at, id)`（M2 设计 3.12）。解不开、版本不认识、载荷不合这个列表的格式、不是 `EncodeCursor` 原样写出的游标，都是 400 `bad_request`；游标不签名，改成另一个合格的位置照样可用，它只决定从哪里接着读。`limit` 超出 1–100、不是整数都是 422 `validation_failed`（`out_of_range`、`invalid_format`；后一种 2026-12-25 之前是 400）。
- **集合型的列表不分页**：页面要整个集合、大小由管理员的操作决定的列表（工作区、成员、邀请、项目、项目成员、状态、标签）一次返回全部，响应仍是 `{ "data": [...] }` 封套，没有 `limit`、`cursor`、`next_cursor`；每个列表写明顺序，同值时按 `id`（M3 设计 3.12）。一个工作项的子工作项、关联、链接、表情同样是集合型：它们的大小由人对这一个工作项的操作决定，页面要整个集合（M4 设计 3.16）。以后要给其中一个分页，是接口的改动，调用方同时改。第一个是 M3/P1 的 `listWorkspaces`，工作项一侧的第一个是 M4/P3 的 `listSubIssues`。
- **工作项列表**：`listIssues` 是 `GET /api/v0/projects/{project_id}/issues`，`listMemberIssues` 是 `GET /api/v0/workspaces/{slug}/members/{user_id}/issues?relation=assigned|created|subscribed`，M7/P3a 加了工作区跨项目列表 `listWorkspaceIssues`（`GET /api/v0/workspaces/{slug}/issues`，供工作区视图使用）。三者的 `IssuePage` 响应使用已有 `Issue` 列表行，不含 `description_html`；`link_count` 随 P8 加入。`listWorkspaceIssues` 只答平面页（分组参数 422，M7 设计 §3.7）；三种形状为：
  ```text
  平面          {total,data:Issue[],next_cursor}
  一组的续页    {total,list_total,data:Issue[],next_cursor}
  一格的续页    {total,list_total,group_total,subgroup_total,data:Issue[],next_cursor}
  分组          {total,groups:[{key,total,data:Issue[],next_cursor}]}
  泳道          {total,groups:[{key,total,subgroups:[{key,total,data,next_cursor}]}],
                      subgroup_totals:[{key,total}]}
  ```
  - 没有的分支省略，空数组为 `[]`，末页游标为 `null`；整体、组、泳道、格的 `total` 分别是该层去重的工作项数，不能相加格计数充当泳道总数。只返回非空组，`limit` 是每组/格条数，多标签/负责人行的数组仍完整。
  - `group_by=state_id&sub_group_by=priority` 返回组内 `subgroups`。组续页保留原筛选、`group_by`、`order_by`，另加 `group_key` 和该组游标；泳道还保留 `sub_group_by` 并加 `sub_group_key`。返回平面封套，`total` 为该组/格总数，旁边是它所在各处的总数：整张的 `list_total`，一格另有那一组跨各泳道的 `group_total`、那一道跨各组的 `subgroup_total`；这一组、这一格是空的时候照样给；`label_id=A&group_by=label_id&group_key=C` 仍是 A AND C。
  - 未知 `order_by`、`group_by`、`sub_group_by`、不合格组键及缺少续页所需组/格键均 422；有子分组时只支持格续页。键组合和错误优先级见 [P5 spec §2.4](M4-issue-core/specs/P5-issue-list.md#24-分组与响应)。
  - 列表鉴权、目录、三条静态 SQL、隐藏父项及空游标页补 `total` 都在同一独立 READ ONLY / REPEATABLE READ 快照内。目录里只有状态每次都读（按状态组筛选），标签、负责人与显示名、附件数、迭代名、模块名只在按它排序时读，分组不需要它们（2026-12-27 起）。每次请求重新鉴权，不承诺两次请求共用快照。
  - 工作项默认 `order_by=-created_at`，当前支持27码（P5原19码，P8新增正反向 `link_count`，M5 新增正反向 `attachment_count`，M6/P3b 新增正反向 `cycle_name`、`module_name`）；载荷为 `[order,key,id]`，键按排序定型、同键以同方向 `id` 稳序。时间保留微秒、名字按仅折 ASCII 大写后的 Unicode 码点序、两方向 null 均末尾。canonical 封套仍复用 shared；姓名或子项数跨请求变化可使行移动。精确键/游标和后续前端共用样例见 [P5 spec §2.5](M4-issue-core/specs/P5-issue-list.md#25-排序与游标)。

### 3.5 错误
- 统一使用 RFC 9457（`application/problem+json`），`code` 是给程序判断用的固定字符串：
  ```json
  { "status": 422, "code": "issue.state_not_in_project", "title": "Unprocessable Entity",
    "detail": "状态不属于该项目",
    "errors": [{ "field": "state_id", "code": "not_allowed", "message": "..." }] }
  ```
- 看不到的资源返回 **404**，不泄露它是否存在；能看到但没权限执行操作，返回 **403**。
- `title` 固定为 HTTP 状态短语，即 Go 的 `http.StatusText(status)`（不带 `type` 时符合 RFC 9457 的语义），具体说明放在 `detail`，程序按 `code` 分支。
- 平台自己的错误码不带模块前缀：`bad_request`（400）、`unauthorized`（401）、`forbidden`（403，`access` 的拒绝：看得到而角色不允许，M3 设计 3.4）、`not_found`（404）、`payload_too_large`（413）、`validation_failed`（422）、`rate_limited`（429，带 `Retry-After`）、`internal_error`（500）、`not_ready`（503，只用于 `/readyz`）、`server_busy`（503，带 `Retry-After`；2026-12-28 起任何操作都可能答它：等到期限也没等到连接池里的连接）、`outcome_unknown`（503，不带 `Retry-After`，2026-12-27 起：提交发出后没有得到回答，改动可能已经存下，先重新读，不要直接重发）；模块的错误码带模块前缀，例如 `identity.email_taken`（M2 设计 3.11）。
- **结构在接口边界，取值在领域**（M2 设计 3.11）：请求体不是合法 JSON、能有两种读法（同一个对象里同名的成员出现两次，名字按解码之后比较；字符串不是合法的 Unicode）、有未声明的字段、不可为空的字段传了 `null`、缺少必填字段、生成为 Go 类型的格式（`date-time`、`uuid`）写错，一律 400 `bad_request`，`errors` 一次列出全部问题（能有两种读法的请求体只列出这两种问题；每个问题只报一次，最多 16 个，路径最长 256 字节）；长度、其余格式、枚举、取值范围和跨字段的规则由领域层校验，一次返回 422 `validation_failed`。
- `errors` 的每一项是 `{field, code, message}`：`field` 是 JSON 路径（超过 256 字节的截短，以 `…` 结尾），`code` 取自一个封闭的集合（`required`、`invalid_format`、`too_short`、`too_long`、`out_of_range`、`not_allowed`、`duplicate`、`weak_password`、`common_password`、`must_be_future`、`contains_url`），前端按 `code` 显示文案。
- **错误码写进接口描述**：每个操作用扩展字段 `x-problem-codes` 列出它可能返回的码；所有操作都可能返回的平台码只写在 `api/openapi.yaml` 的顶层，声明了 `bearer` 的操作另外隐含 `unauthorized`。`apitest` 核对码的写法、测试中返回的码都已声明、每个声明的码都有测试返回过（M2 设计 3.11）。码的状态与一句话说明由 `make gen-go` 从 Go 的错误定义导出到 `api/problem-codes.json`；对外的那一份由 `tools/public-api.mjs` 把每个操作的码与状态写进它的说明，总说明末尾另有全部码的目录（2026-12-25 起）。
- 请求 ID 只出现在 `X-Request-Id` 响应头中，不放进响应体。

### 3.6 其他
- **限流**：在进程内实现，按键的令牌桶，每个桶有速率和突发两个配置项（`ratelimit.<桶>.per_minute`、`burst`）。超出时 429 `rate_limited`，带 `Retry-After`（秒，向上取整）（M2 设计 3.10）：
  - 公开操作按客户端 IP 计数（`anonymous`，每分钟 600、突发 100），其余操作按凭证计数（`authenticated`，每分钟 1200、突发 200）；
  - 登录另按 IP（`login_ip`，30、10）和"IP + 邮箱"（`login_ip_email`，10、5）计数，两个桶全扣或全不扣；注册另按 IP 计数（`register_ip`，10、5）；修改密码按账户计数（`password_user`，5、5）；
  - 本地存储的文件传输另按客户端 IP 计数，上传与读取各一个桶（`files.upload_rate`，60、20；`files.read_rate`，1200、200）；
  - **认证之前的失败闸门**：非公开操作带了令牌时，先预留本 IP 的一个单位（`auth_failure`，60、60），闸门已空就直接 429，不再验证令牌；认证失败时单位留下，成功、只是过期的访问令牌、内部错误时退回（M2 设计 3.6）；
  - 客户端 IP 取连接的对端，前面有反向代理时配置 `server.trusted_proxies`；IPv6 按前缀计数（`ratelimit.ipv6_prefix_len`，默认 64）。
- **关联对象只返回 ID**：以后按需增加 `?expand=`。关联字段的名字带 `_id`（例如 `WorkspaceMember.workspace_id`）。
  - **例外：工作区成员内嵌成员的公开资料**。`WorkspaceMember.member` 是 `MemberUser`（`id`、显示名、名字、头像的文件 id 与地址、邮箱；地址每次读都重新签，调用方靠文件 id 认出还是同一张图，2026-12-27 起）：v0 没有读别的用户的接口，成员列表是看到同事名字和头像的唯一来源（Plane 同样内嵌）。邮箱按调用者的角色给出，访客看到 `null`（M3 设计 5.2、11.3）。第一个是 M3/P2 的 `listWorkspaceMembers`。
  - **例外：关联内嵌对方的工作项**。`IssueRelation.issue` 是对方工作项的列表行（`Issue`）：对方可以在另一个项目里，页面没有它的数据，只给 id 就要为每个对方再取一次，理由与成员内嵌资料相同；只给调用者看得到的对方（M4 设计 3.10）。第一个是 M4/P3 的 `createIssueRelations`、`listIssueRelations`。
- **v0 不做乐观锁**：PATCH 只改传入的字段，同一字段并发修改时以后写入的为准。只有草稿例外：它的 `payload` 整份替换，后存的会连没有改的字段一起盖掉，所以改草稿时可以带 `base_updated_at`，说是在哪一版上改的（5.4）。

---

## 4. 认证

### 4.1 令牌
所有请求都使用 `Authorization: Bearer <token>`，服务端根据令牌格式区分类型。

| 令牌 | 获取方式 | 形式 | 有效期 |
|---|---|---|---|
| 访问令牌 | 登录，或用刷新令牌换取 | JWT（Ed25519 签名），只包含用户 id、会话 id 和过期时间，**不含任何权限信息** | 15 分钟 |
| 刷新令牌 | 注册、登录时一并下发 | `nrv_rt_` 加 68 字节的 base64url：会话 id、代数、32 字节的随机密文和 16 字节的 HMAC 标签，MAC 密钥从签名密钥派生；数据库只存当前一代密文的哈希（`auth_sessions`，M2 设计 3.4） | 从登录起 30 天，续期不延长（绝对期限，M2 设计 3.5）；每次使用后换新，并检测旧令牌是否被重复使用 |
| 个人访问令牌（PAT） | 在设置页生成 | `nrv_pat_` 前缀的随机字符串，数据库只存哈希（`api_tokens`） | 由用户设定；可随时撤销 |

### 4.2 规则
- **权限不放进令牌**：每个请求都从数据库读取成员关系和角色。所以移出项目、调整角色是立即生效的。
- **会话撤销**：退出登录只结束当前这一处登录，同一账户的其他会话不受影响（M2 设计 11.1）；修改密码结束该账户的其他会话，用 PAT 修改时没有当前会话，全部结束，PAT 不受影响；停用账户结束该账户的全部会话，PAT 不删除，但停用期间认证失败（M2 设计 3.5）。服务器管理员的 `nerve users reset-password` 结束该账户的全部会话并撤销全部 PAT，`set-email` 结束全部会话，`deactivate` 与自助停用相同；`activate` 恢复账户后，没有过期的 PAT 重新可用（M2 设计 3.5、3.17）。
- **账户行锁**：签发和变更凭证的事务（登录、创建 PAT、修改密码、停用）先锁账户行，再确认调用者的凭证仍然有效；服务器管理员改动已有账户的命令（`reset-password`、`set-email`、`deactivate`、`activate`）按邮箱锁同一行。所以并发的修改不会让已被撤销的凭证再签发或变更凭证；续期靠会话行上的条件更新（M2 设计 3.5）。
- **加锁顺序**（M3 设计 3.6；M4 设计 3.5；M5 到 M8 的表照代码与 SQL 补上）：全局顺序是 `users` → `profiles` → `auth_sessions` → `api_tokens` → `workspaces` → `workspace_member_invites` → `workspace_members` → `workspace_user_properties` → `projects` → `project_members` → `project_user_properties` → `states` → `labels` → `draft_issues` → `cycles` → `modules` → `module_members` → `module_links` → `cycle_user_properties` → `module_user_properties` → `issues` → `intake_issues` → `issue_assignees` → `issue_labels` → `cycle_issues` → `module_issues` → `issue_relations` → `issue_links` → `issue_subscribers` → `issue_mentions` → `issue_comments` → `issue_reactions` → `comment_reactions` → `issue_activities` → `issue_description_versions` → `file_assets` → `notifications` → `issue_views` → `user_favorites` → `user_recent_visits` → `webhook_logs` → `webhook_deliveries` → `webhooks`，同一张表的多行按 `id` 升序；`api_activity_logs` 不引用别的表，写它与删它的过期行都是单独一条语句，不在这条链上。另有十条约定，新的表照做：
  1. 锁账户行的事务最先锁它；事务中途要读别的账户（例如邮箱），只经不加锁的 `MemberProfiles`（或同等的只读端口）。
  2. **写事务先锁父行，再判定权限**：父行是判定所在的那一行（工作区级是工作区行，项目级是项目行），锁它的语句带 `deleted_at IS NULL`；成员关系和角色的改变、维护项目范围不变式的写、修改父行本身的写用 `FOR NO KEY UPDATE`，其余的写用 `FOR SHARE`。按资源寻址的写先读资源行得到父行，锁住父行之后重读。
  3. 让某人成为项目成员的写，先以 `FOR SHARE` 锁住他的工作区成员行；目标的 422 在判定之后给出。
  4. M3 的锁之后可以插入引用别的账户的行。
  5. 一条语句批量改子行时按扫描顺序加锁（都在父行的 `FOR NO KEY UPDATE` 之下）；别的写不持父行的锁也能写到的子行除外，先由一条语句按 `id` 升序锁住，再只写锁住的那些：工作区的邀请（停用按地址删除发给他邮箱的那些，M3/P6 的裁定 G-1），和 M4/P3 起跨项目的关联行（删除工作项软删除它和它下面的工作项两个方向的关联，删除项目、工作区软删除另一端在它里面的关联也算，另一个项目上的写不持这个项目的锁也能写到同一行；锁关联行的一步在全局顺序里关联行的位置，M4 设计 3.5）；只持父行的共享锁而批量插入时，按唯一键的顺序插入。
  6. 工作区成员关系的增长最先以 `FOR SHARE` 锁住得到它的账户行（项目成员关系的增长照约定三，锁他的工作区成员行、不锁账户行），收缩先改工作区成员行、再列举他的项目成员关系；恢复以前的成员关系不比新授予给得更多，也不比原来那一行更多。
  7. **跨项目的写按 `id` 升序同时锁住涉及的每个项目**（M4/P3 起，M4 设计 3.5）：不加锁地读出涉及的工作项、得到它们的项目，预检之后按项目 `id` 升序一次进入它们的写闸门（见下），再由一条语句按 `id` 升序以 `FOR NO KEY UPDATE` 锁住它们，然后重读、判定、写。今天只有关联：加关联、删除关联的两个工作项可以在两个项目里，关联的写会写到对方一侧的行（对方的 `updated_at`、对方工作项上的反向动态），所以两边的项目都要 N。加关联时调用者看不到的对方在预检里就被拒绝（锁下与别的问题一并答 422），它的项目不锁、不进闸门。与删除工作区按 `id` 升序锁它的全部项目同一个顺序，M3 的项目级的写持工作区 S 和一个项目的 N、不等别的项目，所以不会成环。
  8. **项目行的 N 之下，这个项目的子行之间不拘次序**：别的写要先等到这个 N，所以在这里与上面的链次序不同也不成环。今天有这几处：删除迭代、模块，转移迭代的工作项，加删附件与关联时，先写归属行、资产行、关联行或动态，然后才写工作项行的 `updated_at`；正文带文件的写先锁资产行、再写工作项；删除一棵工作项子树按 `id` 升序逐个工作项发布事件，每个事件依次写它的资产、通知、最近访问，所以这三张表的行是交替锁住的。例外是 `issue_subscribers`：关注自己不等这个 N（约定九），所以写它的每条路径都先锁工作项行。
  9. **不与项目 N 互斥、又能写到项目里的行的路径，不能拿着一行去等另一张表的行**，约定八靠它成立。只有关注自己与通知的扇出锁两张表：先以 `FOR SHARE` 锁工作项行，再写自己的关注行或插入通知；其余的，单条通知的修改、链接抓取的回写、文件的清理一次只锁一行；全部已读、最近访问的裁剪、会话清理、Webhook 的补链与日志的到期用 `SKIP LOCKED`，从不等待；删除项目、工作区之后分批软删的任务一个事务只写一张表，由一条语句按 `id` 升序锁住这一批。
     视图、收藏、最近访问、草稿的写先锁工作区 S，属于某个项目的再锁这个项目 S（迭代页、模块页的显示设置只锁项目 S），这个 S 与项目的 N 互斥，再照链往下锁：视图在收藏之前，收藏里文件夹在它的内容之前，草稿在资产之前。
  10. **不是行锁的两把，与排在最后的 Webhook**：写闸门在一切行锁之前、事务之外进入（见下）；最近访问的事务级咨询锁（每人每个工作区一把）在它的全部父行锁之后取，持着它的不再等别的表的行。Webhook 的行最后锁：发布事件的事务插入投递行时，外键在 `webhooks` 行上取 `FOR KEY SHARE`，提交之前才由一条语句按 `id` 升序以 `FOR NO KEY UPDATE` 锁住这个事务涉及的全部 Webhook、开它们的投递链。投递一次之后记结果的事务也是这个次序：插 `webhook_logs`（外键同样取 `FOR KEY SHARE`）→ 删或改 `webhook_deliveries` 里它那一行 → 改 `webhooks` 的失败计数。先锁 Webhook 行的是管理 Webhook 的写、链的收尾，与排干时把 Webhook 停用（所有者不再是管理员、密钥解不开、积压太久），它们都以 `FOR UPDATE` 锁它（管理的写在那之前先锁工作区行，创建用 N、其余用 S），再碰它的投递行。`FOR UPDATE` 与上面的 `FOR KEY SHARE` 互斥，所以要么等记结果的事务做完，要么让它在插记录时就等着，不会各拿一半。平时一个 Webhook 只有一条链在排干，记结果与停用一前一后；进程停顿过了租约、链被收回另起一条时，旧链的记结果与新链的停用会同时来，靠的就是这一条（停用原来只以改动本身的锁先改 `webhooks`，与 `FOR KEY SHARE` 不互斥，两边会互等，由 PostgreSQL 回滚其中一个；2026-12-27 改）。

     新写的路径要同时碰投递行与 Webhook 行时，先碰投递行；非先锁 Webhook 行不可的，用 `FOR UPDATE`。资产的物理清理先摘掉图片的引用、再删资产：`users` → `workspaces` → `projects` → `file_assets`，每张表按 `id` 升序，与带图片的写同一个次序。

  "先锁父行，再判定"从 M3/P2 起落地（修改、删除工作区，改成员的角色，修改显示设置）：两位管理员互相降级时，先拿到工作区锁的一方成功，后到的一方判定时已是成员而被拒绝。约定六的接受邀请一段从 M3/P3 起落地：接受、忽略邀请最先锁住调用者的账户行（忽略以 `FOR SHARE`，接受以凭据锁的 `FOR NO KEY UPDATE`），在锁下重读 `is_active` 和邮箱，再锁工作区（接受 `FOR NO KEY UPDATE`，忽略 `FOR SHARE`）和邀请行（`FOR UPDATE`）；接受比较的是在账户行锁下读到的邮箱，与改邮箱在账户行上串行：改邮箱先持有这一行时，接受等它提交，比较的是改后的邮箱；接受先持有时，比较的是原来的邮箱，改邮箱等接受结束（M3 设计 9.3 交错 12）。约定六的停用一段从 M3/P6 起落地：停用（自助的和服务器管理员的命令）最先以 `FOR NO KEY UPDATE` 锁住账户行，在锁下读邮箱，写完账户、新手引导和会话之后，按 `id` 锁住他有效成员关系所在的全部工作区（`FOR NO KEY UPDATE`，上锁时已删除的跳过），以一条语句按 `id` 锁住要删除的邀请（发给这个邮箱的全部邀请和他是唯一有效成员的工作区的待接受邀请，`FOR NO KEY UPDATE`：发给他邮箱的邀请多在他不锁的工作区里，两个停用不在这样锁住的邀请上互相等成环），在这之后读时刻，按锁回答的 `id` 删除这些邀请、不写别的（控制者的裁定 F-1），结束他的工作区成员行，再列举他的项目成员关系、按 `id` 一次锁住那些项目并结束它们；工作区一侧的增长在账户行上、项目一侧的增长在工作区行上与它串行（M3 设计 3.9，9.3 交错 7、8、13–16、19）。

  工作项一侧的写从 M4/P1a 起落地（M4 设计 3.5，决策点 1 负责人裁定 B）。约定二对它们的延伸是**最先锁项目行，不锁工作区行**：不加锁地读出资源（按项目 id 的写读项目，按资源 id 的写读资源、得到工作项和项目，没有时答资源的 404），再做一次不加锁的预检，**凡是判定拒绝的都在这里答**（看不到答资源的 404，看得到而不能做答 403），不取行锁；放行的写开始事务，以 `FOR NO KEY UPDATE` 锁住项目行（带 `deleted_at IS NULL`），重读资源、在锁下再判定一次（等锁期间被移出、降级的人照样得到 404 或 403，锁下的判定是最终的），然后检查依赖的行、读时刻、写入。项目的 N 让同一个项目里的写一个接一个（取号、同一状态最大的 `sort_order`、动态按提交的顺序得到不减的时刻都靠它）；不锁工作区行，最频繁的写就不会像 M3 设计 17.4 的探针 B 那样让工作区一级的写一直等下去。删除工作区在锁住它的邀请之后、读时刻之前，按 `id` 升序以 `FOR NO KEY UPDATE` 锁住它的全部未删除项目（`ProjectCascade.LockWorkspaceProjects`），所以它的时刻不早于这些项目上已提交的每个写。B 的两个代价：一、授权与时刻的先后可以不一致：只改工作区角色（不降为访客）的写不锁项目，降为访客、结束成员关系的连带在锁项目之前读时刻，一个工作项的写可以在成员关系的变更读了时刻之后才写下更晚的时刻、按旧的角色生效；二、草稿的写、发布草稿（M4 的 P8）和 M3 的项目管理类的写仍先取工作区 S，M3 设计 17.4 的饥饿在这些较少的路径上仍在。

  从 M4/P1b 起，工作项一侧的写在预检之后、开始事务（取连接）之前进入它的项目的**写闸门**（M4 设计 3.5，架构问题 11）：每个进程里一个项目至多 K 个写同时在数据库里（`issue.write_gate.per_project`，默认 2），多出的在进程里排队，不持连接、不持锁，排队至多 `issue.write_gate.max_queue` 个（默认 64），每个至多等 `issue.write_gate.max_wait`（默认 2 秒）；每个接口请求的事务，每一次等锁至多 `database.lock_timeout`（默认 5 秒，事务开始时 `SET LOCAL lock_timeout`；2026-12-25 起管所有模块，原来只管工作项一侧的写）。排满、等不到、在闸门上请求到期、等锁到期，和连着等几把锁、加起来先到了请求的期限，都答 503 `server_busy`，带 `Retry-After: 1`（末一种由 `platform/postgres` 在期限只剩半秒时问数据库才知道，`lock_wait.go`：整个进程共用池外的一个连接，用到时才开，闲 1 秒就关，每隔 50 毫秒替所有快到期的事务一次问完；开始时已不足半秒的事务，50 毫秒之后还在才问；连不上的，隔 1 秒再连，免得连接数满了的数据库在日志里一条接一条地记；问不到时，以及请求在做别的事时到期，仍是 500），只在组合根换成这个码：闸门的在 `bootstrap/gate.go`，等锁的在 `bootstrap/transactions.go`（提交没有回答的 `outcome_unknown` 也在那里）。不论读写、在不在事务里，请求等到期限也没等到连接、而池里的连接都在用（期限前 50 毫秒看一眼）时，答的也是 503 `server_busy`（2026-12-28 起，原来是 500；`platform/postgres/pool_wait.go`，换成这个码仍在 `bootstrap/transactions.go`，由 `httpserver` 答错误的那一处调它，因为头一个等连接的是核对凭证，还没有到任何模块）；连接正在建、建不起来的不算，数据库连不上仍答 500；占着连接的都在等一个没有回应的数据库时分不出来，答的是忙。连接池的代价：等项目行的写持着池里的一个连接，没有闸门时一个热的项目能占满整个池（`database.max_conns`，默认 24），别的项目上无关的读写排在池的等待者后面（M4 设计的 SP1：200 个写排在一个项目上时，别的项目的读等约 875 ms）；有了闸门，一个项目上的工作项的写至多占 K 个连接（M4/P1b 的交错 20：同样的突发之下别的项目的读不到 50 毫秒，没有闸门时一秒以上）；闸门限的是每个项目的份额，同时热的项目达到池的大小除以 K（默认 12 个）时，等锁的写仍能占满池。代价是热的项目上超出的写得到 503、要由客户端按 `Retry-After` 重试。v0 只支持一个进程连一个库。M4/P3 起，跨项目的写（约定七）在预检之后按项目 `id` 升序进入涉及的每个项目的闸门，一次取齐、共用一个 `max_wait`，其中一个等不到就退回已进入的全部；等后一个闸门时只占着前面闸门的位置，不持连接、不持锁。闸门不是数据库的锁，不走闸门的写不等它，所以闸门与数据库的锁之间不会成环（M4 设计 3.5、11.11）。
- **重复使用检测**：一旦发现某个已经换过新的刷新令牌又被使用，就作废这次登录派生出的所有令牌。只有交出的旧令牌确是这个会话签发过的（它的 MAC 标签成立）才作废；会话 id 和代数对、密文和标签是伪造的旧令牌得到 401，会话不受影响（M2 设计 3.5）。
- **密码哈希**：用 argon2id。
- **登录方式**：v0 只有邮箱加密码。是否开放注册由配置 `auth.signup_enabled` 控制：prod 默认关闭，dev、test 默认开放；关闭时，不带有效的邀请链接的注册先答"注册已关闭"，不查邮箱。prod 的第一个账户由服务器管理员用 `nerve users create` 创建（M2 设计决策点 2）。注册关闭时，带着有效的邀请链接、注册邮箱（规范化后）与邀请的邮箱相同的人仍可注册，按注册平常的规则回答（密码不合规 422、邮箱已注册 409，这两种不建账户）；邀请无效的各种情况（令牌不对、邀请不存在、已删除、已回应、邮箱不同）与不带邀请得到同一个"注册已关闭"。公开的邀请查看不显示被邀请的邮箱（M3 设计 3.8、决策点 1）。
- **忘记密码**：没有邮件服务，由服务器管理员通过命令行重置：`nerve users reset-password --email <email>`，它同时结束该账户的全部会话、撤销全部 PAT。

### 4.3 浏览器端
- **令牌存放**：访问令牌存在内存；刷新令牌存在 localStorage 的 `nerve.auth` 记录中，记录还带 `login_id`：每次登录、注册新生成，续期不变。其他标签页从 `login_id` 看出别处登录了另一个会话（可能是另一个账户），丢掉内存中的访问令牌，以新会话续期、重新取账户；记录被删除就退出（M2 设计 7.1）。浏览器不许本站存数据时（用户或策略禁了，读 `localStorage` 就抛错，`navigator.locks` 也被拒），应用照样能用：读写浏览器存储只经 `@nerve/hooks` 的 `siteStorage`，浏览器不收的留在这一页的内存里，会话因此只属于这个标签页，刷新后要重新登录，登录页事先说明（2026-12-27）。
- **不以别的会话的身份发请求**：会话每次变化（本标签页或另一个标签页登录、退出，会话结束），页面的 stores 都按新会话重建，每一代 stores 的请求只属于它的会话。标签页已不在请求所属的会话时，请求以 `SessionChangedError` 结束：还没发出的不再发出，已发出而得到 401 的不续期、不重发。这个错误本身不结束会话，也不跳转（M2 设计 7.1、7.5）。
- **防范 XSS**：HTML 在服务端清洗；配置严格的内容安全策略（CSP，只加在页面上，内联脚本按哈希放行，M2 设计 8.3）；刷新令牌每次使用后换新，并做重复使用检测。以后如需加强，只需把刷新令牌移进一个仅限续期接口使用的 HttpOnly Cookie，其他接口不受影响。
- **多标签页续期**：用 `navigator.locks` 保证同一时间只有一个标签页在续期；没有它时（用 HTTP 部署，浏览器不在安全上下文中）用 localStorage 的租约。登录、注册、续期、退出、结束会话写 `nerve.auth` 都在这同一把锁或租约下；每个请求的 `await` 回来之后，以及锁把失败的第一次续期交回来之后，写、删记录或改标签页的状态之前都再读一次记录，它已不是这次操作的会话（`login_id` 变了，或者记录没了）就不写、不删，跟随新的记录：续期的写回、退出的删除、启动时进入"会话暂不可用"都是这样；登录写新会话的记录，按"最后登录为准"不重读（M2 设计 7.1）。
- **401 处理**：先续期，再重发一次。只有续期得到 401、或者重发后仍是 401 才结束会话，跳转到登录页。续期超时（8 秒）、断网或得到 401 以外的错误（如 429、5xx）时，会话和记录都保留：启动时的第一次续期这样失败，页面显示"会话暂不可用"（标题是"暂时无法连接服务器"），按 `Retry-After` 或退避（1、2、4……最多 30 秒）自动重试，也可以手动重试；使用中的续期这样失败，需要它的请求失败，退避期间不再续期，也不自动重试；其中第一次取账户的请求失败时，页面同样显示这个界面，由用户重试；账户与资料已经在手里时，后来的一次读取这样失败，页面和没有保存的输入都留着（工作区、项目两层外壳与实例信息同样；nerve 明说没有权限、不存在或会话已结束时照旧撤下；M2 设计 7.1、7.4，2026-12-27）。
- **`<img src>` 没法带令牌**：
  - 编辑器图片：通过接口换取短期签名地址（Plane 编辑器本来就是异步获取图片地址的）。
  - 头像、图标、封面、附件：接口直接返回带签名的地址。

---

## 5. 数据库

### 5.1 原则
保留的功能照搬 Plane 的表结构。只做以下四类改动，每一处都登记到[差异清单](plane-diff.md)：
1. 删除被砍功能的表和外键列。
2. 删除已确认废弃的遗留列。
3. 把原本只写在应用代码里的默认值、非空约束和枚举检查挪进数据库。
4. 修复明显的缺陷和不一致。

### 5.2 保留的表（共 43 张：42 张来自 Plane，1 张新增）

| 领域 | 表 |
|---|---|
| 账户 | `users`、`profiles`、`api_tokens` |
| 认证（新增） | `auth_sessions` |
| 工作区 | `workspaces`、`workspace_members`、`workspace_member_invites`、`workspace_user_properties` |
| 项目 | `projects`、`project_members`、`project_user_properties` |
| 状态与标签 | `states`、`labels` |
| 工作项 | `issues`、`issue_assignees`、`issue_labels`、`issue_relations`、`issue_links`、`issue_subscribers`、`issue_mentions` |
| 评论与动态 | `issue_comments`、`issue_reactions`、`comment_reactions`、`issue_activities` |
| 历史版本 | `issue_description_versions` |
| 草稿 | `draft_issues`（重新设计，见 5.4） |
| 迭代 | `cycles`、`cycle_issues`、`cycle_user_properties` |
| 模块 | `modules`、`module_issues`、`module_members`、`module_links`、`module_user_properties` |
| 视图 | `issue_views` |
| 需求收集箱 | `intake_issues`（条目直接挂在项目上，收集箱就是项目的开关 `intake_view`；不建 Plane 的 `intakes`，M7 设计 §15 A） |
| 通知 | `notifications` |
| 收藏与访问 | `user_favorites`、`user_recent_visits` |
| Webhook | `webhooks`、`webhook_logs` |
| 接口日志 | `api_activity_logs` |
| 文件 | `file_assets` |

归档不需要单独的表，用 `issues`、`cycles`、`modules`、`projects` 上的 `archived_at` 列表示，项目的自动归档周期存在 `projects.archive_in`。另有 River 任务队列自带的表：用 River 为锁定版本导出的迁移 SQL（`river migrate-get`）写成 goose 迁移，和业务表在同一条迁移链上——一个版本表、一次 `migrate up`、一个就绪检查，e2e 的模板库也只迁移一次；不使用 River 自带的迁移命令（见 M2 的 [M0-P2-platform-notes](M2-auth/handoffs/M0-P2-platform-notes.md)）。升级 River 时，用新版本的 CLI 导出新增的版本（`--version N`），另写一份 goose 迁移，不改已发布的迁移文件（M2 设计 3.15）。Plane 原有 96 张表，未保留的 54 张及原因见[差异清单](plane-diff.md#一未保留的表)。

### 5.3 主要改动

| 改动 | 原因 |
|---|---|
| 删除 `users.is_bot`、`users.bot_type`、`api_tokens.user_type` | 在数据层区分人和机器人，违背核心原则 |
| `api_tokens` 只存令牌的哈希 | Plane 存令牌原文，数据库一旦泄露，令牌就一起泄露 |
| 工作项编号改由 `projects` 上的计数列生成（`UPDATE … RETURNING`），删除 `issue_sequences` | 同一项目内取号串行、编号不会复用，效果和原来一样，但省掉一张表和咨询锁 |
| 删除 `project_identifiers` | 和 `projects.identifier` 存的是重复数据 |
| 不保留 `issue_versions`；评论不支持回复，删除评论的 `parent_id` | 仅保留可查看、可还原的描述历史（M4/P4，决策点 5、6） |
| 删除被砍功能的列：`estimate_point_id`、`type_id`、`projects.close_in`、`description_binary`、`page_view` 等 | 对应功能已经砍掉 |
| `issues.archived_at` 由 `date` 改为 `timestamptz` | 和 `cycles`、`modules`、`projects` 的 `archived_at` 保持一致 |
| 删除遗留列：`issues.point`、`issues.is_draft`、`projects.emoji` 和 `icon_prop`、被新字段取代的旧 URL 列和旧筛选列、账单和移动端字段、`external_source` 和 `external_id` 等 | Plane 代码中已不再使用；v0 也不做导入 |
| 默认值、非空约束、枚举检查（优先级、状态组、角色等）都放进数据库 | Plane 的默认值全在 Python 代码里 |
| 补充约束：项目内编号唯一、同一工作项同一标签唯一、**一个工作项最多属于一个迭代**、标签名在项目内唯一（不分大小写）；没有工作区级标签（M3 设计 3.16） | Plane 只在代码里检查，或者本身就有缺陷 |

### 5.4 草稿：一张表
```
draft_issues(id, workspace_id, project_id NULL, payload jsonb,
             created_by_id, updated_by_id NULL, created_at, updated_at, deleted_at NULL)
```
- **payload**：`IssueDraftPayload` 使用创建工作项的全部字段（十一个）及类型，但全部可省略，出现时不可 null；不含 `project_id`、`sort_order`。`project_id` 单独存列且可空。创建要求 payload 是对象；PATCH 省略 payload 保留原值，提供则整体替换，`{}` 清空；省略 project 保留，null 清空。JSONB 等值修改不推进审计。PATCH 可以带 `base_updated_at`（读到的那一版的 `updated_at`）：草稿在这之后又存过，答 409 `issue.draft_changed`，什么都不改；不带就照样盖上去。这个时间就是草稿的版本，所以每次存都比上一次晚，时钟给出同一刻或倒退时也一样。
- **网页怎样改草稿**（`core/lib/draft-input.ts` 的 `DraftBase`、草稿 store 的 `saving`）：每次保存都带上它依据的那一版，被拒就重新读、在新的一版上再做一次。表单只送改过的字段，没动过的字段跟着草稿走（`followed-draft.ts`），所以发布出去的就是表单上看到的。同一个字段两边都改过，什么也不发，表单说出是哪几项，由用户选留哪一份，只换这几项；项目也算一项，它一换，属于它的状态、周期等跟着换。自己上一次保存的回答丢了，重新读到的那份不算别处改的。列表行上的改动同样在新的一版上再做，标签、负责人、模块按加减算；草稿已被挪到别的项目，属于原项目的那几项就不做，说一句。草稿在别处发布或删除了（404），表单留着，变成一份新草稿：可以另存，关上时照新草稿的规矩问。草稿归本人，在某个项目里的角色变了，与它无关。
- **改 `IssueCreate` 要想到存着的草稿**：payload 照发来的样子落库，所以创建工作项的请求体也是已经落库的格式。加一个可省略的字段不影响旧草稿；改名、改类型、收窄取值这类不兼容的改动，同一次改动里要带 `draft_issues.payload` 的数据迁移。测试里存着一份第一版的草稿，漏了迁移当场红。真漏到线上时，草稿页照常打开，但三种改法不一样：改了类型的字段与改了名的旧键都不返回，作者下一次保存，它们的原值就没了，没有重新保存就发布答 400；收窄了取值的，旧值照样返回，发布答 422。不返回的字段，每次回答这份草稿时记一条 WARN，写明草稿的 id 与字段名，不写内容。别的字段与同一页别的草稿不受影响。
- **保存草稿**：检查封闭结构、UUID/date 类型及 `name`、`description_html`、`priority` 三个自由字符串的 NUL 可存性（422 `payload.<字段>/invalid_format`），描述与工作项的走同一道清洗，存下的就是清洗过的；不执行标题长度、优先级取值、引用有效性等创建语义，不产生工作项事件或其他创建副作用。显式非空项目须为同工作区未删除、经 `project.read` 可见的项目，可归档；无效新参数422，旧关联项目已删除则草稿404。
- **发布**：先 PATCH 保存，再 `POST /api/v0/drafts/{draft_id}/publish`；只能零字节请求体，任意非空正文含空白均400。发布读取锁下存储 payload，要求 `issue_draft.write` 和目标项目 `issue.create`，无项目422、等待后项目改变409 `issue.draft_changed`、归档项目409。经直接创建的同一结构检查与唯一创建核心；结构400按规范存储字节比较，业务422保持同路径。创建工作项及其全部副作用、软删草稿使用同一事务/actor/At，任一步失败全部回滚；成功201 `IssueDetail`，重复发布404。附件在同事务移交的实现仍归 M5。
- **可见范围**：六操作统一工作区 `issue_draft.write`，管理员/成员只操作自己的草稿，别人404；工作区访客403。列表为 `(created_at DESC,id DESC)` 游标及独立 total，仅保留无项目或旧项目未删除的个人草稿，退出/归档项目不抹掉草稿。已交付与证据见 [P8 review](M4-issue-core/reviews/P8-drafts-search-review.md)。

### 5.5 照搬的机制
- **软删除**：删除把 `deleted_at` 设为请求时刻，部分唯一索引只约束未删除数据。删除工作项、状态、标签的连带仍在原事务同步完成；项目/工作区请求同步写M3行，并由同事务事件订阅者投递issue侧分批任务，保留原请求时刻/删除者且提交后API立即不可见。默认严格超过60天的墓碑由一个任务按issue→project→workspace→identity子先父清理，每表id键集、每批独立提交；父CASCADE可回收子链，账户不物理删除。协议、FK目录和约2万活工作项/项目的实测边界见 [P9 spec](M4-issue-core/specs/P9-purge.md)。
- **归档**（规则照搬 Plane）：
  - `archived_at` 不为空，就表示已归档。已归档的对象不参与默认查询，但仍然可以查看、可以恢复。
  - 工作项只有处于"已完成"或"已取消"状态组时才能归档。
  - 迭代只有已结束的才能归档；模块只有状态为"已完成"或"已取消"的才能归档。
  - 项目由项目管理员归档。
  - **自动归档**：项目设置了 `archive_in`（1–12 个月）后，定时任务按配置间隔（默认24小时，启动即运行一轮）把已完成或已取消、并且超过 `archive_in × 30` 天未更新的工作项自动归档，同时记录一条操作动态。
  - 归档与删除移除收藏（M7 设计 §3.8，在 Plane 的迭代归档之上扩大）：迭代、模块的删除与归档，视图的删除，都在原事务里移除所有人对它的收藏；项目的删除与归档移除这个项目里的全部收藏（项目自己、它的迭代、模块、视图）。恢复不加回。
- **审计字段**：`created_by` / `updated_by` 在业务代码中显式赋值为当前账户；`created_at` / `updated_at` 同样由应用在每次插入、每次业务更新时显式写入，取自用例的时钟，数据库的 `DEFAULT now()` 只是应用之外写入时的兜底（M2 设计 3.13）。
- **排序**：`sort_order` 是浮点数，拖拽时由前端计算新值；初始值的算法和 Plane 一致。
- **ID**：UUID 类型，由 Go 1.27 标准库的 `uuid.NewV7()` 生成；数据库不设默认值。
- **默认状态**：新建项目时自动生成 6 个状态：Backlog（默认）、Todo、In Progress、Done、Cancelled、Triage（待分诊，供收集箱使用）。
- **完成时间**：状态进入"已完成"组时填上 `completed_at`，离开时清空。

### 5.6 工具
- **数据库**：PostgreSQL 18。
- **迁移**：goose（纯 SQL），迁移文件内嵌进程序。
- **建表方式**：**每个 M 为自己模块的表编写迁移**，不在 M0 一次性建全部表。起点是 M0 生成的 Plane 表结构快照 [`tools/plane-schema/plane-v1.4.2-schema.sql`](../../tools/plane-schema/plane-v1.4.2-schema.sql)（在临时库上跑完 Plane 自带的 Django 迁移，再用 `pg_dump --schema-only` 导出），然后按 5.3 和[差异清单](plane-diff.md)修改。**不手抄。**
- **外键方向**：每个模块的迁移只建自己的表，以及指向更早建立的模块的外键；指向更晚建立的模块的外键，由后建的 M 用 `ALTER TABLE` 补上。这个迁移文件归**被改表的模块**：文件名带那个模块的名字，列在那个模块的 sqlc 条目里。例如 M5 给 `users` 加头像的外键，写 `<v>_identity_users_avatar_asset.sql`（M2 设计 3.14）。
- **数据访问**：pgx + sqlc，手写 SQL，生成类型安全的 Go 代码。

---

## 6. 后端架构

### 6.1 架构原则
后端是一个**模块化单体**：一个进程，内部按业务划分成边界清楚的模块，每个模块内部采用**端口与适配器**（六边形架构）。目标是职责清楚、接线清楚、方便以后扩展，同时不引入这个规模用不上的复杂度。

| SOLID 原则 | 在本项目中的落实方式 |
|---|---|
| 单一职责 | 每个模块只负责一块业务；应用层一个用例一个文件；handler 只做协议转换，仓储只做持久化 |
| 开闭原则 | 新增一种副作用（比如一种新的集成）= 新增一个事件订阅者，工作项模块的代码不用改；新增一种存储 = 新增一个存储适配器 |
| 里氏替换 | 同一个端口的不同实现（`local` 和 `s3` 存储、真实时钟和测试时钟）可以互换；每个端口都配一套共享的契约测试，所有实现都必须通过 |
| 接口隔离 | 接口要小，由**使用方**定义，只包含使用方真正需要的方法，不做"万能仓储" |
| 依赖倒置 | 应用层和领域层只依赖端口（接口），不依赖 pgx、River、HTTP 等具体技术；具体实现只在组合根里接上 |

### 6.2 目录结构
```
server/
  cmd/nerve/main.go         只负责解析命令行，然后交给 bootstrap
  configs/                  分环境的配置文件（见 6.8）
  migrations/               goose 迁移（纯 SQL）
  internal/
    bootstrap/              组合根：读取配置 → 创建适配器 → 接到各模块的端口上 → 启动 HTTP 和 River。
                            全项目只有这里负责"接线"
    platform/               与业务无关的技术基础件：config、postgres（连接池、事务管理器）、
                            logging、httpserver（中间件、problem+json）、ratelimit、clock、idgen、
                            gate（带 context 的按键的信号量：工作项的写闸门，M4 设计 3.5）、
                            outbound（M4/P7安全GET：全DNS候选验证、固定IP拨号、逐跳检查/限额，供M8复用）
    shared/                 共享内核，尽量小，只放值会跨越模块边界的东西（M2 设计 3.3）：Actor（当前账户）、
                            领域错误与错误码、TxManager 端口、分页游标的封套、Authorizer 端口和它的
                            Role、Action、Target、Grant（M3 设计 3.4），两个以上模块共用的纯取值规则
                            （邮箱、网址、时区，M3 设计 3.13）；M4/P6 已加入 `Event`/`EventPublisher`/`EventSubscriber` 共享值与端口。操作名常量不在这里，
                            在各模块的 domain（actions.go）。平台不导入它；时钟等其余端口由使用方的 app 层声明
    modules/
      instance/             实例的信息与时区列表（`GET /api/v0/instance`、`GET /api/v0/timezones`；
                            M0 的样板模块，M2 设计 5.3）
      identity/             账户、会话、PAT、密码
      access/               成员角色查询与权限规则表（实现 Authorizer 端口）
      workspace/            工作区、成员、邀请
      project/              项目、项目成员、状态、标签、显示设置
      issue/                工作项、评论、关联、链接、表情回应、操作动态、历史版本、草稿、归档、列表查询
                            （含工作区跨项目列表）、关注；需求收集箱（提交、分诊、列表、待处理数，M7 设计 §4.1、
                            §15 A：条目就是 Triage 工作项，不另建 intake 模块）；
                            拥有以工作项为根的 16 张表（`issues`、`issue_assignees`、`issue_labels`、
                            `issue_relations`、`issue_links`、`issue_subscribers`、`issue_mentions`、
                            `issue_comments`、`issue_reactions`、`comment_reactions`、`issue_activities`、
                            `issue_description_versions`、`draft_issues`，随各自的 Phase 建出；
                            `cycle_issues`、`module_issues` 由 M6 建出，负责人 2026-11-07 决定；
                            `intake_issues` 由 M7 建出），
                            经端口读写 project、workspace、identity、planning（M4 设计 3.3、M6 设计 4.1）
      planning/             迭代、模块（`cycles`、`modules` 及其成员、链接、显示设置）
      navigation/           保存的视图、收藏、最近访问：`issue_views`、`user_favorites`、`user_recent_visits`
                            三张表；工作项、项目、迭代、模块与权限的事实只经端口读，SQL 不联表别的模块
                            （M7 设计 §4.1、§6.3）
      notification/         站内通知（订阅领域事件）：`notifications` 一张表；工作项、收件人的角色与可见
                            只经端口读（M7 设计 §4.1、§6.3）
      webhook/              Webhook 配置与投递（订阅领域事件）
      asset/                文件（存储端口，以及 local 和 s3 两种适配器）
      audit/                接口调用日志
```

**每个模块内部的结构（以 issue 为例）：**
```
modules/issue/
  domain/            实体、值对象、业务规则、领域事件、领域错误：纯规则，没有 I/O
  app/               用例，一个用例一个文件（create_issue.go、archive_issue.go……）：
                     负责事务边界、权限检查和流程编排；本模块需要的端口（仓储、时钟等小接口）
                     声明在 app/ports.go，由使用方定义（M2 设计 3.3）
  adapter/
    postgres/        仓储实现（基于 sqlc）；列表引擎这类复杂读取写成专门的查询
    content/         HTML 清洗，顺带取出文字、提及与图片，实现 app 声明的小接口；domain 保持纯规则
    http/            handler：把 oapi-codegen 生成的请求类型转成用例的输入，再把结果转成响应
  module.go          模块入口：给别的模块提供适配器的模块有 Provide(pool, …)，返回这些适配器（6.3 第 4 条）；New(依赖)；(*Module).Register(router, api) 把模块生成的路由挂到 bootstrap 的根路由上，
                     api（httpserver.API）提供错误映射和按路由的中间件；PublicOperations() 列出不需要令牌的操作；
                     其他模块或 bootstrap 要用的能力由访问方法导出，例如 Authenticator()（M2 设计 3.3、3.6）
```

列表词汇在 `issue/domain/listvocab.go`（日期原子规则在 `list_date.go`）；`project/app` 声明消费端口 `IssueListSettings.Validate`，`issue.Provide` 交出 `issue/app.ListSettings` 的纯校验实现。两个模块各自声明 app 小值，只有 bootstrap 逐字段转换；模块不互相 import。显示设置的数据库形状与 HTTP 闭合结构由 project 负责，合法结构中的业务词值经该端口复用列表规则（[M4 §3.17](M4-issue-core/M4-design.md#317-项目的工作项显示设置架构问题-10)）。

### 6.3 依赖规则（在持续集成中强制检查）
1. **依赖方向只能向内**：`adapter → app → domain`。`domain` 只能依赖标准库和 `shared`。
2. **模块之间不能直接 import**：
   - 需要其他模块的能力时，在自己的 `app` 层声明一个小接口，由 `bootstrap` 用对方模块的实现接上。
   - 例外：所有模块都可以依赖 `shared` 和 `platform` 中的技术基础件。
3. **跨模块的副作用通过领域事件**：
   - M4/P6 的工作项模块发布已声明的 `issue.*` 事件，不知道谁在监听；P6当时12种类型与精确payload见 [P6 review](M4-issue-core/reviews/P6-issue-events-review.md#5-最终实现与-plan-的差异)。
   - 订阅者由 `bootstrap` 注册；P6时生产订阅为空；P7新增3种link事件（共15种），首个`crawl_on_link_change`用原事务InsertTx投`issue.crawl_link`，default worker已接通，见[P7 review](M4-issue-core/reviews/P7-issue-links-review.md)。通知已由 M7/P1b 接入：订阅者 `notify_on_issue_events` 在写的事务里投 `notification.fanout`（见 6.6）；M7 另让 planning 发布 `planning.cycle_archived`、`planning.module_archived`，project 发布 `project.archived`，供收藏的连带（M7 设计 §6.1、§15 D1）。Webhook 仍按后续阶段接入。
   - 订阅者在同一个事务内被调用，通常只做一件事：往 River 里投递任务。所以事务是原子的，同时各模块之间解耦。
    - M4/P9已接入 `project.deleted`、`workspace.deleted` 与 `issue_delete_rows_on_deletion`：原事务InsertTx投 `issue.delete_rows`，投递失败整体回滚；workspace Changes仅含本次锁住的活项目，另投workspace_drafts。邀请/M3行仍同步，更早删除项目保留自己的审计；未增加outbox或事件持久化。同一事务里另有 M6 的订阅者投 `planning.delete_rows`、M7 的两个订阅者投 `notification.delete_rows`（每个项目一个，等该项目的工作项删完再删通知）与 `navigation.delete_rows`（每个项目一个，工作区的删除另投工作区自己的一个）（M7 设计 §4.3）；Webhook 的责任不变。
4. **只在组合根接线**：禁止全局可变状态，禁止 `init()` 副作用，禁止服务定位器。所有依赖都通过构造函数显式传入。
   - 模块之间的端口可以是双向的，所以给别的模块提供适配器的模块分两段构造（M3 设计 6.6）：`Provide` 只返回给别的模块用的适配器，不建用例，只依赖连接池（webhook 另收投递的开关与时钟，它的订阅者照它们决定排不排）；`New(Deps)` 建出全部用例和 HTTP 的一侧，`Deps` 是它要的全部端口，其中 `Ports` 是本模块 `Provide` 的结果，存储只在那里建一次。各模块的入口同一个写法：`Provide(pool)`、`New(Deps)`、`Subscribers(ports, inserter)`、`Register(router, api)`、`Jobs()`；在 `Provided` 之上另建的一件是 `NewXxx(ports, …)`（如 `asset.NewPurger`、`planning.NewIssueTargets`、`project.NewCascade`）。构造之后不再登记、不再注入任何东西。组合根先调这些模块的 `Provide`，再按依赖的顺序调各模块的 `New`，没有构造的环。每一步的结果是下一步的参数，装它们的结构体按位置写、不写字段名：次序错了、漏了一个模块，编译不过。
   - 一个模块交给组合根的路由、任务与不要令牌的操作在一张表里各占一行（`bootstrap/app_modules.go` 的 `served`），路由、任务与公开操作都由它得出；事件的订阅与清理各有一张有次序的表，次序由各自的测试守住。架构测试核对每个模块交出的东西都有人用。投递端口建出来的时候说它投哪一种任务，说过的种类缺了 worker，程序起不来。
5. **不写大文件、不建大杂烩包**：
   - 一个文件只做一件事；超过约 400 行的文件在评审时必须说明理由或者拆分。接口描述按模块一个文件（3.1），不受这一条的限制（M2/P3a 评审）。
   - 禁止 `utils`、`common`、`helpers` 这类大杂烩包。
6. **强制手段**：
   - Go 编译器本身禁止包之间的循环依赖。
   - **架构测试**（写法类似 Java 的 ArchUnit，随 `go test` 一起运行）检查：依赖只能向内；`domain` 和 `app` 只能依赖标准库（不含 `net/http`、`database/sql`）、本模块的内层包和 `shared`；模块内的包只能放在 `domain`、`app`、`adapter` 和模块根；`shared` 本身也只能依赖标准库（不含 `net/http`、`database/sql`）；这几层连间接依赖也不能碰到 `net/http`、`database/sql` 和第三方库；模块之间不能互相导入；`platform` 不依赖模块、`bootstrap` 和 `shared`（平台声明自己需要的小接口，`shared` 的类型按结构满足它们，`bootstrap` 用编译期断言对上），`platform` 的各个包之间也不互相依赖（`config` 除外，谁都可以用；只给测试用的 `containertest` 也除外）；只有组合根能导入各个模块，而且只经模块根，不碰它的内层（组合根自己建的适配器除外：存储驱动，按配置选的那个先于任何模块打开；还有文件内容的检查）；`adapter/<技术>/gen` 下生成的代码只能被同一个适配器导入；测试工具只能被测试代码导入。
   - **sqlc 按模块限定**：`server/sqlc.yaml` 中每个模块的 `schema` 只列这个模块的迁移，一个模块的查询只能碰本模块的表（跨模块的读取在 `app` 层声明端口）；给别的模块的表加列、加约束的迁移归被改表的模块。架构测试 `TestSQLCSchemaScope` 核对这份配置（M2 设计 3.14）。
   - golangci-lint 的 depguard 只负责禁止使用某些库（比如第三方 uuid 库、viper、标准库 `log`）。
   - 以上都作为持续集成的门禁。

**几个模块都要用的东西放哪里**（三句话，依次问）：
1. **机制放 `platform/<包>`**：只用标准库、pgx 或 River 就写得出来、不认识任何一张表与任何一种业务的，例如到期行的物理清理（`platform/purge`）、父对象删除之后的分批软删（`platform/rowdeletion`）。它要开事务时，自己声明一个只有 `WithinTx` 的小接口，`shared.TxManager` 按结构满足它。各模块只写自己的 SQL，在自己的入口登记。
2. **约定放 `shared`**：发布方与订阅方都要认的事件（名字、载荷的形状，构造与解码各一个函数，两边用同一对）、从一个模块原样转手到另一个模块的值、各模块必须判得一样的纯规则。
3. **端口各模块自己留一份**：自己要别人的什么，由用的一方在 `app` 里声明小接口与它的值，`bootstrap` 转换对上；两个模块的值长得一样，不是合并的理由。名字与类型都对得上的直接赋值，不为改名写转发。

**加一个模块、加一个字段要改哪里**：同一件事要写在几处的，靠编译器或一条测试把几处钉在一起，漏了哪一处就报哪一处。下面照改的先后列，括号里是漏了的时候谁报；加了新的一处平行清单，就同时加上守着它的测试，并改这里。

加一个模块：
1. 接口描述 `api/modules/<模块>.yaml`，每条路径列进 `api/openapi.yaml`（`TestRootListsEveryModulePath`、`TestEveryOperationIsTaggedWithItsModule`），`make gen`。
2. 迁移，与 `server/sqlc.yaml` 里它自己的一项（`TestSQLCSchemaScope`）。软删的表列进模块的 `Purger`（`TestPurgeCatalogCoversTablesAndIncomingKeys`）；挂在项目、工作区、工作项下面的表随它们删除（`TestDeletingAProjectLeavesNoUndeletedRowUnderIt` 等三条照数据库的外键找表）。**只存了一个 id、没有做成外键的列（收藏与最近访问的目标就是），没有测试会顺着它找到那些行**：这种列要自己写删除的用例。
3. 目录 `domain`、`app`、`adapter` 与模块根（架构测试）；适配器的测试经 `apitest.Main` 跑（`TestEveryModuleRunsItsHTTPTestsThroughMain`）。
4. 动作在模块的 `Actions()`，规则在 `access`（`TestEveryModuleDeclaresItsActionsOrHasNone`、`TestEveryActionHasARuleAndEveryRuleAnAction`），每个操作列进权限矩阵（`TestThePermissionMatrixCoversEveryOperation`）。
5. 组合根：`modules`、`served` 与 `Provide` 的结果各加一项，都按位置写（编译器）；`Deps` 的字段给全（`TestDepsLiteralsGiveEveryField`）；模块交出来的订阅、任务、清理、事件类型都要有人用（`TestBootstrapTakesWhatEachModuleOffers`），路由与公开操作和契约一样（`TestAPIRoutesAreTheContractsOperations`、`TestPublicOperationsAreTheContractsPublicOperations`）。
6. 它发布的事件，Webhook 与通知各自收下或写明不收（`TestEveryEventIsTakenOrLeftOutOnPurpose`）。

给已有的东西加一个字段（以工作项的一个标量字段为例，它要改的地方最多）：
1. 契约里它出现的每个形状：列表的一行、详情、收集箱的一行、Webhook 的一份、草稿的内容（`TestShapesAreTheShapesTheyRepeat`、`TestIssueShape`、`TestWebhookContractShapesAreTheReadShapesLessTheReadersFields`）；请求体里的字段要有处理函数读它（`TestHandlersReadEveryFieldOfABody`）。
2. 迁移，与写它、读它的每条 SQL。读工作项的几条各列各的列：先加 `domain` 的字段，每处映射就都来要这一列。
3. 层与层之间的映射，写成给出全部字段的字面量：请求到输入、输入到要写的行、行到语句的参数、查出的行到 `domain`、`domain` 到回答（`TestMappingsGiveEveryField`；有意留空的在 `partialMappings` 里写明理由）。图标、列表的显示设置与筛选在用到它们的模块里各写一份转换（`project`、`planning`、`navigation` 的 `adapter/http`），加一栏要逐份加：`shared` 只有标准库、不认得生成的类型，`platform` 不认得 `shared`，两边都认得的只有模块的适配器；漏一份由同一条测试指出来。
4. 修改的一条路：`IssuePatch` 到 `Changes` 到写下的行与动态（`TestUpdateIssueWritesEveryFieldAPatchGives`、`TestChangesNone`）；收集箱里也能改的，加进 `IntakeIssueUpdate`（`TestAnIntakeEditIsThePatchOfItsFields`），访客缺省改不了它（`TestContentIsTheNameAndTheDescriptionAlone`）。
5. 事件：新建时的一条（`TestIssueCreatedEventSaysEveryFieldOfTheRow`），改动时 Webhook 怎么写、通知发不发（`TestWebhookRulesCoverEveryFieldOfTheExportedProducers`、`TestEveryFieldOfAnUpdateNotifiesOrIsLeftOutOnPurpose`）。
6. **没有测试会提醒的**，要自己想一遍：值的校验（`CheckNewIssue`、`CheckIssuePatch`）；要不要能筛选、分组、排序、进搜索（`listvocab.go`、列表的语句、保存的视图与各页的筛选键）；列表的显示设置里要不要有它的一栏；`docs/v0/plane-diff.md` 与前端。

**明确不做的事（避免过度设计）**：
- 不做 CQRS 和事件溯源，不引入依赖注入框架（接线是手写的构造函数调用）。
- 仓储只是 sqlc 之上的薄封装。
- 复杂的读取（比如列表引擎）允许在适配器中写专门的查询，不强制经过领域实体。

### 6.4 请求处理流程
```
请求 → 请求 ID → 异常恢复 → 访问日志 → 安全响应头              （固定链，httpserver.NewServer）
     → 路由匹配 → 按契约核对参数（没有声明的、重复的、值不合类型的 → 422；解不开的 → 400）→ 生成的代码绑定路径参数和查询参数（路径参数不合类型、缺必给的 → 400）
     → 请求元信息（客户端 IP 和限流用的 IP 键、UA）→ 请求期限 → 请求体上限（按路由，httpserver.API）
     → 失败闸门（非公开操作带了令牌时，先预留本 IP 的一个单位，已空 → 429）
     → 认证（识别 JWT 或 PAT，得到 Actor；公开操作不看令牌）→ 限流（有凭证按凭证，没有按 IP）
     → 请求体结构检查（不合契约 → 400）→ 生成的代码解码 JSON 请求体
     → handler（只做类型转换）
     → 用例：TxManager.WithinTx { 权限 → 领域校验（不合规 → 422）→ 业务规则 → 写数据 → 发布领域事件 } 提交
     → 响应；或者 error → APIErrors → problem+json
```
- **请求 ID → 异常恢复 → 访问日志 → 安全响应头**这四个平台中间件固定在 `httpserver.NewServer` 内部，不可漏掉或调换。安全响应头（`X-Content-Type-Options: nosniff`、`Referrer-Policy: same-origin`、`X-Frame-Options: DENY`）加在每个响应上，包括 panic 之后的 500；`/api/` 下的响应另带 `Cache-Control: no-store`（M2/P3a），接口的回答带凭证、都是调用者自己的数据，不能被缓存（公开且不带凭证的接口文档 `GET /api/v0/openapi.json` 除外：`no-cache`，见 [M8 设计](M8-open-release/M8-design.md) §15 I）；CSP 只加在页面上，由 `webui` 在 M2/P4 加入（M2 设计 8.3）。
- **按路由的中间件**由 `httpserver.API.Middlewares` 按上图的顺序交给每个模块的生成代码，只作用于 `/api/v0` 的操作，不作用于健康检查和前端页面（M2 设计 3.6）。认证默认拒绝：除了模块声明为公开的操作，没有有效令牌一律 401。限流的桶见 3.6；接口调用日志由 M8 挂在限流之后。
- **参数先于这些中间件核对与绑定**：先按契约核对参数，再由生成的代码绑定路径参数和查询参数，参数不对的请求在认证之前就得到 400 或 422；请求体在它们之后才解码，没有通过认证的请求不会被解析请求体。
- **每个写操作对应一个事务。** 业务数据、操作动态、历史版本、投递给 River 的任务，要么一起成功，要么一起回滚。
- **事务的传递**：`TxManager` 端口声明在 `internal/shared`（由使用方定义接口），`platform/postgres` 提供实现，`bootstrap` 负责接线；仓储从 `ctx` 中取出当前事务。用例代码不接触任何数据库类型。
- **提交不受请求期限的取消**：事务里的语句带请求的 `context`，请求期限（`server.request_timeout`）到了就取消；`COMMIT` 和 `ROLLBACK` 在 `context.WithoutCancel` 下执行，有自己的期限 `database.commit_timeout`。语句都已做完的事务不会因为请求期限在提交时被取消，失败的事务也总能回滚（M2 设计 3.6）。`COMMIT` 发出后没有得到回答（到期、连接断了）时结果未知，请求答 503 `outcome_unknown`；数据库答了拒绝的、`COMMIT` 没有发出的，都没有存下，照旧是 500。

### 6.5 权限
- **规则照搬 Plane**：
  - 三种角色：管理员 20、成员 15、访客 5。
  - 项目级操作：需要是项目成员且角色符合要求；或者是项目成员（角色不限），同时是工作区管理员。
  - 创建者本人可以修改或删除自己创建的对象。
  - 访客在项目没开 `guest_view_all_features` 时，只能看到自己创建的工作项。
  - 项目分公开和私密两种可见性。
- **集中定义**（M3 设计 3.4）：规则表放在 `modules/access/domain/rules.go`，以操作名为键，每行是级别（工作区级、项目级、看得到即可）和允许的角色；表里没有的操作一律拒绝。各模块通过 `shared` 里的 `Authorizer` 端口调用；操作名常量在各模块的 `domain/actions.go`，`bootstrap` 的测试核对各模块的操作名恰好是规则表的键：
  ```go
  "workspace.read": {Level: LevelWorkspace, Roles: []shared.Role{shared.RoleAdmin, shared.RoleMember, shared.RoleGuest}}
  ```
  创建者本人的规则（`AllowCreator`）随第一条用到它的规则 `issue.delete`（管理员 + `AllowCreator`）在 M4/P2 加入规则表：判定读目标的创建者（`Target.CreatorID`），调用者是它、仍是项目的有效成员、角色不低于成员时同样允许（锁下再判定，4.2），离开了项目或成了访客的创建者不能再凭它删（Plane 只看工作区成员关系，M4 设计 3.4）。访客的规则是判定交回的 `Grant.OwnOnly`：调用者是项目的访客（按项目角色算，工作区管理员在项目里是访客时同样）、项目没开 `guest_view_all_features` 时为真。同一条访客规则用在工作项的每个读、写和列表上，看不到的工作项和挂在它下面的一切都答 404，先于角色的 403，写在不加锁的预检和锁下的判定中各执行一次（Plane 只在约 6 处执行；单个工作项的读写从 M4/P2 起，列表、子资源随 M4 的各 Phase，M4 设计 3.4）。
- **前端按同样的动作名问**：`web/apps/web/core/lib/permissions.ts` 有同形的一张表，只写页面用到的动作，动作名与角色照 `rules.go`，每一行由 `core/store/user/access-rules.test.ts` 对着 `rules.go` 写出的 `api/testdata/access-rules.json` 核；页面给不给看、让不让做，用权限 store 的 `can("issue.update", …)` 或拿着角色时的 `allows`，不写角色。规则之外只看角色的（访客看不看得到、管理员改别人的角色）用同一份的 `isAdmin`、`isGuest`、`isMemberOrAdmin`；设置页、侧栏这类自己写着给谁看的项用 `isOpenTo`。关键词守卫的 `role-by-name` 拦住别处再写角色的枚举与数字。服务端仍逐个请求判定，前端的表只决定显示什么。
- **看不到与不能做**：不是有效成员、看不到的项目，判定答 `shared.ErrNotVisible`，用例换成自己资源的 404；看得到而角色不允许，403 `forbidden`。
- **相对的规则在用例中**：改自己的角色、目标的角色更高、唯一管理员这类要比较两个人的规则，由用例用判定交回的 `Grant` 和读到的目标判断。
- **判定的时机**：写操作在事务中取得父行（工作区行、项目行）的锁之后判定；普通单资源读直接判定。需要多次读取保持一致的列表，在只读的 `REPEATABLE READ` 事务中从首次目标读取和授权开始，连同目录、分页数据一起读取（M4/P4 的评论、工作项表情、动态、描述版本列表已使用 `ReadOnlySnapshot`，M4 设计 3.16）。每个请求都读角色，不缓存。
- **归属查询**：Plane 在每张属于项目的表上都存了 `workspace_id` 和 `project_id`，查一次资源就能知道它的归属。
- **测试**：用一张完整的"角色 × 操作"权限矩阵逐格测试。

### 6.6 操作动态、历史版本、通知、Webhook
```
事务内（同步）：
  issue 用例：字段变更比对 → issue_activities（格式照搬 Plane）
            → 描述变更时写 issue_description_versions
            → 自动关注：创建人、负责人、评论人、被提及而能读这个工作项的人（M4 设计 3.12）
            → 解析描述中的 @提及，同步 issue_mentions（评论的提及由 issue 算出、不存）
            → 发布领域事件（工作项与评论的事件带这一次新提及的人）
  事件订阅者（在同一个事务里）：
    notification 的 notify_on_issue_events：有可通知的变化才投 notification.fanout，
      一个事件一个任务（一次发布的一批事件一次批量插入，如自动归档）；nerve 自己的写以最低优先级插入
    notification 的 forget_deleted_issue_notifications：issue.deleted 时软删这个工作项的通知
    webhook 投递 deliver 任务（后续阶段）
事务提交后（River 执行）：
  notification.fanout → 以 FOR SHARE 锁住工作项行（已删除则什么都不写），读关注者与快照，
                        按此刻的读权限复核收件人，一条 INSERT … ON CONFLICT DO NOTHING 写出通知
  deliver             → 向订阅了该事件的 Webhook 投递
项目、工作区删除：notification.delete_rows 等这个项目的工作项删完，再分批软删它的通知（6.3 第 3 条）
```
- **通知**（M7/P1b，[M7 设计](M7-collaboration/M7-design.md) §3.2、§6.2，[P1b spec](M7-collaboration/specs/P1b-notification-core.md) §2.8、§2.9）：可通知的变化、收件人与复核的规则在 M7 设计；分发与删除之间的先后由工作项行的锁决定。
- **Webhook 负载**：`{id, type: "issue.updated", occurred_at, workspace_id, actor_id, data: <和接口返回一致的资源>, changes: [...]}`。
- **Webhook 投递**：
  - 签名：HMAC-SHA256，放在 `X-Nerve-Signature` 请求头中。
  - 超时 10 秒；失败后间隔逐次加长，最多重试 5 次。
  - 每次投递都写入 `webhook_logs`；连续失败达到上限时自动停用。
  - **禁止指向内网地址（防 SSRF）。**
- **接口调用日志**（`audit` 模块）：
  - 记录所有写请求，不区分令牌类型；读请求不记录。
  - **存储前去掉令牌等敏感请求头**。
  - 由进程内协程每秒批量写入一次，保留 30 天。

### 6.7 后台任务与文件存储
**River 任务：**

| 类型 | 任务 |
|---|---|
| 事件触发 | 已接入：链接标题/图标抓取、项目/工作区删除后的分批删除（issue 行的 `issue.delete_rows`、文件资产的 `asset.delete_scope`（M5/P2）、迭代与模块的 `planning.delete_rows`，M7 起另有通知的 `notification.delete_rows` 与视图、收藏、最近访问的 `navigation.delete_rows`）、通知分发（`notification.fanout`，M7/P1b）；后续：Webhook投递 |
| 定时 | 已接入：会话清理、自动归档、严格超过保留期的物理清理、活描述版本最新20保留、文件资产的清理（`asset.cleanup`，M5/P2：未完成的上传与未绑定的准备件 7 天后软删，对象回收与存储对账，[M5 设计](M5-files/M5-design.md) §10）、已结束迭代的进度冻结（`planning.freeze_cycles`，M6/P4，[M6 设计](M6-cycles-modules/M6-design.md) §3.5）；接口/Webhook日志清理仍由所属后续阶段接入 |

M4/P6 已以锁定的 River 0.47.0 落地只投递客户端、`default`/`periodic` 两队列（默认 worker 10/2）和 `issue.auto_archive`（默认24小时，test为2秒）。每项目一个事务，锁下读策略、终态和业务时钟；业务时钟 `clock.offset` 只允许 test 非零，River 调度仍用真实时间。自动归档动态行的 `actor_id` 为 SQL NULL；未持久化的事件值 `ActorID` 为 nil。P7抓取已在default接通：创建/URL改变投任务，title-only不投；页面/图标共享5秒、网络失败写blocked/failed后完成，DB/context错返回供至多3次attempt。P9已在periodic接入 `cleanup.purge_deleted` 与 `issue.trim_description_versions`，在default接入 `issue.delete_rows`；预算snooze不耗真实失败attempt，迟到父purge交叠允许40P01重试，配置/锁图/验证边界见 [P9 review](M4-issue-core/reviews/P9-purge-review.md)。P6历史证据见 [P6 review](M4-issue-core/reviews/P6-issue-events-review.md#2-验收标准逐条核对)。

**文件存储**（`asset` 模块的存储端口）：
- **两种实现**：
  - `local`（默认）：文件存在服务器磁盘上；由 Go 进程自己用 HMAC 签发带过期时间的地址，并处理上传和下载请求。
  - `s3`：任意 S3 兼容存储，包括 AWS S3、Cloudflare R2、阿里云 OSS、腾讯云 COS，以及自建的 Garage、SeaweedFS。
- **上传流程**：
  1. `POST /api/v0/assets`：检查权限、类型和大小，写入一条未完成的记录，返回 `{method, url, headers}`（预签名 PUT，文件大小和类型都写在签名里）。
  2. 前端按返回的信息直接上传文件。
  3. `POST /api/v0/assets/{asset_id}/complete`：服务端核实文件确实存在、大小相符，然后标记为已上传。
- **读取**：返回短期有效的签名地址，同一个人在一段时间里拿到的过期时刻相同（各人错开），以便浏览器缓存。
- 两种实现共用一套存储契约测试。

### 6.8 配置与环境
按环境划分配置文件，类似 Spring Boot 的 `application-{profile}.yml`。

```
server/configs/
  config.yaml          基础配置：列出所有配置项及其默认值
  config.dev.yaml      开发环境覆盖项
  config.test.yaml     测试环境覆盖项（集成测试和端到端测试使用）
  config.prod.yaml     生产环境覆盖项
  config.local.yaml    个人本地覆盖项（不进仓库，已加入 .gitignore）
```
- **选择环境**：用环境变量 `NERVE_ENV=dev|test|prod`，默认是 `dev`。
- **加载顺序**（后加载的覆盖先加载的）：
  1. 内置的 `config.yaml`（列出全部配置项及默认值，已编进程序；不在 Go 代码中重复写默认值）
  2. `config.{env}.yaml`
  3. `config.local.yaml`（只在 dev 环境加载）
  4. 环境变量 `NERVE_*`
- **环境变量命名**：`NERVE_` 加上配置路径，层级之间用双下划线分隔。例如 `database.url` 对应 `NERVE_DATABASE__URL`，`auth.jwt.private_key_file` 对应 `NERVE_AUTH__JWT__PRIVATE_KEY_FILE`；单个 `_` 保留在键名内（`NERVE_DATABASE__MAX_CONNS` → `database.max_conns`）。不含 `__` 的 `NERVE_*` 变量不是配置键。
- **密钥不进仓库**：数据库密码、JWT 私钥、S3 密钥等，只通过环境变量或 `*_file` 形式的配置项（指向挂载进来的密钥文件）提供。仓库里的配置文件只放非敏感的值。
- **强类型、启动即校验**：配置被加载到一个强类型的结构体中，启动时逐项校验；有错误就立即退出，并明确指出是哪个配置项出了问题。启动日志会打印生效的配置，密钥打码。未知的配置键直接报错；时长类配置项只接受字符串。
- **单文件部署**：配置文件通过 `go:embed` 编进程序，所以只带一个可执行文件也能运行；也可以用 `NERVE_CONFIG_DIR` 指向外部目录，作为内置文件之上的一层，按键覆盖，目录里缺失的文件会被跳过。
- **实现**：用 koanf 分层加载（它比 viper 轻，而且没有全局状态），放在 `platform/config`。
- **test 环境的典型设置**：降低 argon2 的计算强度、缩短定时任务的间隔、文件存到临时目录、日志输出为便于阅读的文本格式。
- **前端**：不使用 Vite 的模式文件（`.env.development` 等）。前端和后端同源部署，接口地址为空即相对路径，不设置任何前端环境变量（M0/P5 已验证，见 [P5 spec](M0-foundation/specs/P5-web-import.md) 2.6）；开发服务器把 `/api` 与 `/static` 转给哪个后端由 `NERVE_DEV_API_URL` 说，默认 `http://127.0.0.1:8080`，不进构建产物。
- 详见 [M0/P2 spec](M0-foundation/specs/P2-server-platform.md) 2.3 节。

### 6.9 其他
- **富文本安全**：描述和评论的 HTML 用 bluemonday 清洗，只放行 Plane 编辑器用到的标签；同时提取纯文本存入 `description_stripped`，供摘要/Webhook 使用，工作项搜索不搜该列。清洗顺着标签走一遍，不建树，用时与内存随长度线性；同时开着的元素与格式标签、一个链接重写的量、表格的行、列与缺的格子、编辑器用 React 画的节点的个数都有上限（2026-12-25 起，见 [M4 设计](M4-issue-core/M4-design.md) 3.7）；清洗两遍与一遍相同。带空字节的描述与评论答 422。
- **搜索（M4/P8）**：`GET /api/v0/workspaces/{slug}/issue-search` 返回完整 `Issue` 的 `{data:[]}`，无分页、total 或 page。q 去首尾空白后至多100个 Unicode 字符，拒非法UTF-8/NUL；未知参数、重复标量422。非空词候选为“完整项目编号精确匹配 OR 纯ASCII数字编号 OR 标题不分大小写的字面包含”，`%/_/反斜线` 不成为通配符；按精确0/数字1/标题2分级，再 similarity、created_at、id 降序。完整编号复用共享Unicode项目标识折叠与原编号规则；纯数字允许前导零，0/溢出只失去数字分支，仍可匹配标题。空词按 updated_at、id 降序。
- **搜索范围与选择器**：同一 ReadOnlySnapshot 内完成授权、有效项目成员目录、source、SQL、隐藏父与可见子数；排除已删/归档项目和工作项，逐项目 OwnOnly，全部过滤先于 limit（默认50，1–100）。显式项目不可见404；parent/sub_issue 限source项目，分别排自己/当前父/全部后代及自己/全部祖先且只根项；relation 排自己及双向所有类型活关联。递归穿过隐藏/删除/归档中间节点。start_date/target_date 单日/闭区间/none，重复非none为AND，none不可与同字段其他条件并用。详见 [P8 spec](M4-issue-core/specs/P8-drafts-search.md) §2.6。
- **搜索索引与计数**：标题部分 GIN 依赖 pg_trgm，但计划由实际选择性与locale决定；P8的10万中英文实测八个标题场景顺扫，单项目login使用bitmap，不承诺三字符必走索引或固定延迟。所有 Issue/IssueDetail 的 required 非负 int64 `link_count` 只数活链接，不看作者或metadata；当前排序为保留原19码并新增 ±link_count 的21码，跨请求数量变化仍可影响游标位置。
- **运维**：日志用 slog；prod 输出 JSON，dev 和 test 输出便于阅读的文本；提供 `/healthz` 和 `/readyz`；停机时先处理完正在进行的请求和任务。

---

## 7. 前端

### 7.1 代码来源
- **来源提交**：Plane `02c19e1341d93141e8ad7b3278298adce208bafc`（`preview` 分支）。M0/P5 已从这个提交原样迁入，之后的每一处改动登记在[前端改动清单](frontend-changes.md)。
- **使用**：Plane 的 `apps/web`，以及 packages 中的 types、constants、ui、propel、editor、i18n、hooks、utils、shared-state、tailwind-config、typescript-config。
- **已删除**：packages/services。M2/P5 删掉了其中的令牌服务和 axios 基类，M5/P7b 对接文件接口时删掉剩下的地址规范化与上传元数据工具，并整包删除（[前端改动清单](frontend-changes.md) 3.1）。
- **不使用**：apps/admin、apps/space、apps/live、apps/api、apps/proxy、packages/logger、packages/decorators、packages/codemods（已核实 web 及其依赖的包都不引用它们）。
- **工具链**：沿用 pnpm + turbo + Vite。开发时由 Vite 把 `/api` 转发给本地 Go 服务；发布时，打包好的静态文件通过 `go:embed` 编进 Go 程序。

### 7.2 对接新接口：不设转换层，前后端数据结构统一
```
页面组件（components）  → 按需调整，跟随新的数据类型
状态管理（stores）      → 直接使用新接口的数据结构（分页、分组、错误等）
接口调用（services）    → 薄封装：只调用生成的客户端，不做任何数据转换
packages/api-client    ← 由 api/dist/openapi.yaml 生成（openapi-typescript + openapi-fetch）
packages/types         ← 实体类型（Issue、Project、State……）直接使用生成的类型；
                          只有纯界面用的类型（显示设置、布局参数等）才手写
```
- **唯一的依据是 `api/` 中的接口描述**：接口一改，重新生成类型，TypeScript 编译器会指出所有受影响的 store 和组件。
- **不写转换层**：不把新接口的数据翻译成 Plane 的旧结构，也不保留任何为兼容 Plane 旧接口、旧字段而存在的代码。
- **改动量**：因为表结构和字段名基本照搬 Plane，大部分实体类型的字段本来就一致。改动主要集中在几层外壳上：分页和分组的响应结构、错误格式、认证、文件上传、迭代和模块的归属方式。
- **职责划分**：
  - services 只负责调用接口。
  - stores 只负责管理状态。
  - 组件不直接调用接口。

### 7.3 认证
- **保留**：注册、登录、退出、修改密码。登录改为调用 `POST /api/v0/auth/login`，登录页保留原有界面，只留下邮箱和密码。
- **删除**：第三方登录、验证码登录、找回 / 重置 / 设置密码页面、登录前的"检查邮箱"步骤、CSRF 相关代码。CSRF 属于认证的传输方式，和令牌管理器一起在 M2 删除（[M1 设计](M1-frontend-trim/M1-design.md) 3.6），其余在 M1 删除。
- **新增令牌管理器**：实现 4.3 中的规则。

### 7.4 删除不需要的功能
- **删除范围**：
  - 1.2 中列出的所有功能。
  - Plane 企业版的残留，包括写着 `extended` 的空壳扩展文件和空函数。
  - Plane 自身的死代码，包括没有被使用的 IndexedDB 和同步代码、从未被创建过的集成服务，以及调用后端并不存在的接口的方法。
  - **Next.js 兼容垫片**：Plane 从 Next.js 迁到 React Router 时留下的过渡层（`app/compat/next/*`）。约 330 处引用全部改为 React Router 原生写法，然后删除垫片。
- **每个功能都要删到的层面**：路由、导航和菜单入口 → 组件、store、services、hooks → `packages/types` 中的类型和字段 → 常量和枚举 → 多语言文案 → 不再使用的依赖（如 yjs、hocuspocus、y-prosemirror、y-indexeddb、comlink，删除后逐个核实）。
- **"自动化"设置页**：只保留自动归档，删除自动关闭。
- **怎么保证删干净**：反复运行 TypeScript 类型检查和 knip，直到结果为零。
- **验收标准**：
  - 类型检查通过，knip 报告为零。
  - 用关键词清单（如 `estimate`、`page_view`、`epic`、`oauth`、`magic`、`close_in`）全文搜索，没有结果。
  - 能正常构建。

### 7.5 品牌与多语言
- **品牌**：替换 Logo、页面标题和文案中所有的"Plane"。
- **多语言**：只保留 `zh-CN` 和 `en`，删除其他 19 种语言。

### 7.6 前端代码质量要求（长期有效）
- **不保留**死代码、兼容代码、没有用处的开关，也不保留"以后可能会用"的代码。
- **TypeScript 类型检查、oxlint、knip 长期作为持续集成的门禁**，不只在 M1 执行，防止死代码重新长回来。oxfmt 的格式检查和前端构建也是持续集成的门禁（M0/P5 加入）。删掉的功能由关键词守卫看住，防止重新长回来（M1 加入，见 [M1 设计](M1-frontend-trim/M1-design.md) 7.4；M8 起只认确切的名字与地址，不认普通词）。
- **oxlint 没有警告这一级**：开着的规则都是错误，违反一条持续集成就失败；某一处确有理由的，写在那一行上（见[检查与守卫](../checks.md)）。Plane 的代码带来的上万条警告从 M1 起按"只降不升"的上限逐步清掉，M8 清完，上限随之去掉。
- 新写的代码遵循 7.2 的职责划分，和 Plane 现有的写法保持一致（MobX store、`observer` 组件）。

### 7.7 stores 按会话分代（长期有效，M2 起）
4.3 的"不以别的会话的身份发请求"在代码上靠下面几条做到（M2 设计 7.1、7.5，M2/P4 spec 2.8）。M3 以后每个接上新接口的 store、service 和页面都照做；各 M 的交接只列自己的范围，不重复这些规则。
- **每个会话一个 `RootStore`**：会话（`login_id`）每次变化，`store-provider.tsx` 建一个新的 `RootStore`，交给它这个会话的客户端（`apiFor(loginId)`）。只有不属于账户的 `instance`、`router`、`theme` 从上一代沿用，其余 store 都新建。组件经 `StoreProvider` 拿到此刻的 `RootStore`，换代之后以新的一代重新渲染。
- **这一代还在不在、权限从何时起是现在这样，只问 `RootStore.session`**（`core/store/session.store.ts` 的 `SessionStore`）：它持有 `active` 与唯一的权限水位 `permissionReads`，权限没了或变了时告诉 `watchPermissions` 登记的。哪个 store 都不另记一份“已经结束”，也不另观察一遍权限。工作项的 store 只拿到工作项的根，经它问到的是同一份回答；别处直接问会话。页面用 `usePermissionIdentity` 与 `usePermissionScope`。
- **service 从构造函数拿这一代的客户端**：store 在构造时建它的 service，传入这一代的客户端。没有模块级的带令牌客户端，也没有用它的模块级 service 实例；只调公开操作的 service 用 `publicClient`，可以是模块级的（例如 `core/hooks/use-timezone.tsx` 的 `TimezoneService`）。工作项的 service（`core/services/issue/`）的方法照契约的操作名（`operationId`）叫，类名已经说了的不再说：`IssueCommentService` 的 `list`、`create`、`addReaction`，对 `listIssueComments`、`createIssueComment`、`addCommentReaction`；别的目录改到时照这样叫。
- **store 只经自己的 `RootStore` 找兄弟 store；组件与它们用的函数只经 `StoreContext` 拿 store**。`StoreContext` 在 `core/hooks/store/store-context.ts`，自己不建 store；`StoreProvider` 之外读到它会报错并说读的是什么。没有可以直接导入的单例：组件之外的函数要读 store，由调用它的组件传进去（例如分组的列，`getGroupByColumns` 的 `stores`）。
- **启动的次序写在入口里**：`app/entry.client.tsx` 调用 `api-client.ts` 的 `startTabSession()`，标签页的会话在 store 存在之前就定下；`app/layout.tsx` 随后载入 `store-provider.tsx`，它一载入就建第一代 `RootStore`，正是这个会话的。根路由的文件 `app/root.tsx` 先于入口执行，所以它与入口都不能（哪怕间接地）导入 `store-provider.tsx`。导入 `api-client.ts` 本身不启动什么。`app/entry.client.test.tsx` 跑真的根路由文件与入口看着这个次序。
- **应用起来之前的失败由 nerve 给的页面自己说**：头几个文件（清单、根路由、入口与它们的依赖）没取到，或取到了没有跑起来时，应用自己的代码说不了话。所以 `app/unstarted.tsx` 把那句话与重试按钮预先画在 `index.html` 里（藏着，中英两份），旁边一段内联脚本听脚本的失败，失败了就露出来：没取到与没跑起来是两句话；别的来源的脚本（浏览器扩展放进页面的）出错不算。入口把页面交给 React 之后结束它（`window.__nerveStart`），之后的失败归应用。内联脚本的 CSP 由 nerve 启动时照 `index.html` 算，不必登记。
- **填充 stores 的 SWR 键带上 `loginId`**：会话的每个经 SWR 的取数都经 `useSessionSWR`（`core/lib/use-session-swr.ts`），键只有 `sessionKey`（`core/lib/session-key.ts`）一种写法：`[取数的名称, loginId, ...取数的参数]`（例如 `["WORKSPACE_MEMBERS", loginId, workspaceId, slug]`）；标签页不在已登录的状态（`signed-in`）或有参数未知时是 `null`，不取。换了会话，新的一代取自己的数据。fetcher 收到键的参数，返回 store 的 Promise：取数失败是 SWR 的 `error`，不是未处理的拒绝（M3/P8a）。会话的取数只有一份 SWR 配置，在 `useSessionSWR` 里：`{ revalidateOnFocus: false, shouldRetryOnError: false }`，挂载和键变化的事不写，由应用的配置（`WEB_SWR_CONFIG`）决定：页面每次挂载时取，靠的是 `revalidateOnMount: true`；已挂载的页面换了键时取，SWR 没有这个键的回答时总是取，有时靠的是 `revalidateIfStale: true`；窗口聚焦时不取，被拒绝不重试（M3/P8a）。调用方只能传下面几个窄选项，不能覆盖其余配置（类型只收这几个，运行时只逐项拷这几个、别的键丢掉）：`dedupingInterval`，列表缩短去重窗口（例如工作项列表的 `use-issue-list-mount.ts`）；`revalidateOnMount: false` 与 `revalidateOnReconnect: false`，给自己负责重读的读者（浏览详情的路由 `browse/[workItem]/layout.tsx`、收集箱的选中 `intake/content/root.tsx`、通知页的预览两个都关，这一次挂载自己的读取由 `core/lib/use-own-read.ts` 的 `useOwnRead` 发；账户的读 `use-current-user-fetch.ts` 只关重连：图片的能力过期时自己刷新）；`revalidateIfStale: false`，换键时也不取，只给资料图片（`use-profile-image.ts`，与 `revalidateOnMount: false` 一起：读不读由手里的证明决定，要读时以 `mutate` 读）；`revalidateOnFocus: true` 只给两类计数——未读数与收集箱的待处理数（`NOTIFICATION_UNREAD_COUNT`、`INTAKE_COUNTS`；负责人 2026-12-03，[M8 设计](M8-open-release/M8-design.md#15-决定记录) §15 D1）：窗口重新聚焦时重取（SWR 自挂上或换键起 5 秒之内不理），别人的改动在回到标签页时就显示；名单 `FOCUS_READS` 在 `use-session-swr.ts`，两层守：类型（两个重载，名单外的名字以对象字面量带它编不过）与运行时（只对名单里的名字铺它，变量与强转带来的丢掉）（[M8/P5 spec](M8-open-release/specs/P5-correctness.md) §2.10）；同一个键的读者宜传同一组窄选项（`["PROJECT", id]` 的两份是已知的例外：`use-project-read.ts` 只关重连，通知页的预览另关挂载读；M8/P5）。唯一的例外是不属于会话的公开操作：经 `publicClient` 调用，回答对任何会话和没有会话都一样，键是取数的名称和它的输入，不带 `loginId`（例如查看邀请的链接，键是 `["INVITATION_PREVIEW", invitationId, token]`，`core/hooks/use-invitation-preview.ts`，M3 设计 7.1；M2 的实例信息、时区列表也是这样的公开操作，没有输入，键只有名称）。根目录 `.oxlintrc.json` 的 `no-restricted-imports` 静态地看住这一条，对全部文件生效：不能从 `swr` 或 `swr/*`（`swr/immutable`、`swr/infinite` 等）导入值，只能导入类型；测试与替身（`*.test.*`、`fake-*`、`*.fixture.ts`）与 `vitest.config.ts` 放行。与会话无关的读，在导入的那一行写 `oxlint-disable-next-line no-restricted-imports -- <理由>`：今天是 `useSessionSWR` 自己、应用的 `SWRConfig`（`app/provider.tsx`）、查看邀请、实例信息与时区列表五处。
- **store 按工作区存的东西都按工作区的 id 存**：一个 store 为每个工作区保存的任何状态，键都是工作区的 id，不是 slug；读它的 getter 收地址中的 slug，经调用者此刻的工作区列表找到 id；取它的 SWR 键带 id，请求仍发往 slug 的地址。于是删除或离开的工作区，它的状态立即读不到；同一个 slug 重新建的工作区从空开始，直到取到它自己的；SWR 也不会把旧工作区缓存的回答给新的。M3/P8a 的成员、邀请和调用者的显示设置是最先照做的；M3/P8b 的项目列表、工作区的状态和项目列表的筛选（`project-filter.store.ts`）也照做；之后的 M 保存每个工作区的状态时都照做。
- **一个实体有几份副本时显示 nerve 最后回答的那一份**：一个实体在 store 中有几份副本（自己的读取、所在的列表）时，显示 nerve 最后回答的那一份（`reconciled.ts` 的 `answeredAt`，由 `core/lib/newest-copy.ts` 挑出来）；store 确认的修改写进持有它的每一份；nerve 回答的是整个项目时，按回答里归档与否放进那一类的列表，并从另一类里去掉。M3/P10 的项目是最先照做的（`getProjectById`，M3/P10 spec 第 3 节第 4 条）；之后的 M 有这样的副本时照做（例如 M4 的工作项，列表中的一份和自己的读取）。周期与模块有同样的两份列表与自己的读取，怎么显示、nerve 的回答写到哪几份，是 `core/store/planning/planned-copies.ts` 的同一个类，两个 store 只写各自多出来的（周期进度里的状态与转移，模块的成员与链接）。项目另要判断“后来的列表里没有它”，哪一份算数单独在 `core/store/project/project-facts.ts`：一个动作只说 nerve 给的是整份回答、改了一部分还是不再有，写到哪几份、旧回答怎么办由它定。
- **M4 工作项列表的共享协调**：P10b 在同一 `Reconciled` 实现增加部分取数与原回答重放；组保存行证据和独立续页边界，唯一 canonical 工作项按服务器版本接收，根协调器按会话排队并向已取列表分发确认结果。权限范围身份独立于 loginId、列表 owner、删除水位和核实 freshnessFloor；它不是第二份实体缓存。整分支原5 Important/3 Minor、修复期N1及限定新增N2均已修复并限定复审闭环；P10b最终2aaef85c已授权--no-ff合并main df5d3bbc，准确main CI40908365144三任务全绿并归档清理。详见 [P10b review](M4-issue-core/reviews/P10b-web-list-data-review.md)。
- **页面按权限决定取数，不只决定显示**：页面只请求调用者有权读的资源；按权限隐藏的区域，它的取数同样按权限启用（没有权限时 `useSessionSWR` 的取数是 `null`）。例如工作区设置的成员页只在调用者是工作区的管理员时取邀请列表；项目包装层只在 nerve 对项目的回答说调用者是它的有效成员（`member_role` 不为 `null`）、项目属于地址的工作区之后才取项目的显示设置、标签、成员和状态（M3 设计 7.1，`use-project-fetch.ts`）；地址的工作区与工作区包装层一样，取自路由的参数、经调用者的工作区列表找到，不读随 effect 才更新的路由 store。
- **一次读失败，页面按一条规则说**：手里还没有数据，在原来放骨架的地方说原因并给重试，骨架不会停不下来；手里已有的留着，上面一行说有一部分没能读到，给重试。nerve 拒绝不是没读到（`isDenied`：没有权限，或已经不在了）：手里的收走，原处说原因，不给重试；一块由几份读合成时，没读到的只说一遍、一个重试把没读到的都重读，一份被拒绝就整块收走；所以给谁看不一样的几份各有各的一块（成员与邀请）。闸门只管外面读的那几份：里面那一层自己去读的，被拒绝由它自己在原处说（工作项列表的布局），闸门收走了它，就再没有人读。规则只写在 `components/common/read-gate.tsx`（`ReadGate`；只有“还没有数据”那一半的是 `FirstRead`）与它问的 `core/lib/page-read.ts`，不在页面里各写一遍。按了重试，那句话说正在重读，又没读到就说试过几次，按钮的焦点不丢；读到了，按钮随那句话一起走，焦点交给刚画出来的那一块，读屏接着念它（`RetryRead`）；菜单里不放重试，方向键走不到它，下拉框、新建工作项的迭代与模块两栏和照抄来的描述、挑工作项的弹窗、详情与行里的各节、描述的历史、编辑器的提及、侧栏的收藏也照这条（`DirectoryReadError`），命令面板的目录与搜索由 `PowerKReadFailure` 画，重试是其中一行，筛选取值自己画：被拒绝只说原因，没读到的给重试，读到之后焦点回到搜索框或那一处；给不给重试都由 `failureOf` 一处判。
  - 列表的“加载更多”读着的时候按钮在等（`loading`，再按不发），焦点不丢；读到了，焦点到新来的第一条，读屏念它；没读到，留在按钮上；人已经不在按钮上（去了别的控件，或点了不接焦点的地方；Safari 里鼠标按按钮本来就不给焦点），就不动。各处共用 `core/hooks/use-next-page.ts` 的 `useNextPage`（草稿列表、描述的历史也是），按钮由 7.9 的 `PlainButton` 画；收集箱列表末尾的重试也走这条。
  - 工作项列表自己的读由仓库发，不经 SWR，照同一条规则说，不另弹消息：第一次没读到或被拒绝，由 `IssueLayoutHOC` 在骨架的位置说；行已经在手里的，由 `IssueListFrame` 与这一页别的读一起在列表上方说一行，这一行在滚动的外框外面，列表怎么滚都在。拒绝的只是其中一个工作项（重读一行）时，别的行留着。
  - 外壳替每一页读的目录（成员、项目、状态、标签、迭代、模块、显示设置）由两个包装层经 `core/hooks/use-shell-reads.tsx` 交给里面的页面：整页或整块就是某个目录的（侧边栏的项目、状态与标签的设置页……），用 `useShellReads()` 里的那一份套 `ReadGate`；工作项列表的行与筛选用到全部，也由 `IssueListFrame` 说。
  - 以后多读一份而忘了处理，有三处会红：读的结果丢下不用，关键词规则 `read-result-dropped` 拦（确实不必说的，在例外里写理由）；包装层没把它交出去，`use-workspace-fetch.test.ts`、`use-project-fetch.test.ts` 拦；交出去了而页面不说，`shell-reads-failed.test.tsx` 拦，它自己找出打开页面时的每一个读，挨个让它失败。
  - 一次读被同一份的另一次读超过，仓库给它空手而回（下文“取数和修改的应答对齐”）。据它决定画什么的读者用 `core/lib/overtaken-read.ts` 再读一次，不停在“载入中”。
- **M4详情资源与宿主**：P11沿用会话唯一的权限水位（`RootStore.session`）；附属资源保存原生DTO或ID及读取证明，核心事实仍由canonical提供，写入共用队列、服务端确认及旧读重放。SWR键包含会话与权限身份；关闭/换范围的弹窗只结束自己的UI状态。输入时捕获的合法保存可在普通卸载时完成末次未尝试提交，退役/权限ABA仍阻断HTTP，旧宿主不能跟进。卸载时发不出去的输入（已被拒、挂起、不能保存）不悄悄丢：宿主保留的输入一处答“离开会不会丢”（`IssueDetailInputState.held`），`app/(all)/layout.tsx` 里的 `LeaveGuardProvider` 是唯一的 `useBlocker`，页面自己关掉或换掉详情时经 `useLeave`；弹窗与页面上的表单经 `useUnsentForm` 说自己有没有没发出去的字，走同一个守卫，关之前自己会问的（新建工作项、收集箱的新建）由它用自己那一句问，别的由守卫问；会话结束、权限变化后宿主不再有输入，不拦。自动保存的底分三类：自己的写的回声（以 nerve 存下的值认）、别人的修改（没有未存的输入时直接采纳）、与用户未存的输入相遇的别人的修改（由用户选）。编辑器自己不改内容，只打开不产生保存（2026-12-25 起）。版本恢复与本地autosave协调旧timer/revision，确认后才替换编辑器；草稿发布先保存再经root创建确认。P11已合并main ce3c39ab，准确main CI全绿、证据归档清理完成，见[P11 review§15](M4-issue-core/reviews/P11-web-detail-data-review.md#15-授权合并main-ci与归档清理2026-10-30)；本段不宣布M4总体完成。
- **一代退役时释放它的反应**：注册在跨代沿用的对象（`router` 等）上的 `reaction`、`autorun` 不会随旧的一代回收。这类反应由 `RootStore.dispose()` 释放，`store-provider.tsx` 在换代时对退役的一代调用它。M3/P8a 起它释放的只有 `project_filter` 跟随 `router` 的反应；迭代、模块的筛选 store 分别在 M6/P5a、M6/P6a 改为按项目 id 存取、不跟随 `router`，于是没有要释放的反应（[P5a spec](M6-cycles-modules/specs/P5a-web-cycles.md) R4、[P6a spec](M6-cycles-modules/specs/P6a-web-modules.md) R4；模块的筛选也不再写 `localStorage`，退役的一代不再写它）；M4/P10b 的工作项路由副本 autorun 已改为读取 router 的计算属性，本身没有反应需要释放；权限读取观察器是另一项，只跟踪权限证据，由退役时幂等释放（M3 设计 7.1、13.2）；之后注册这类反应的 store 照做。只观察本代对象的反应不用释放。
- **`SessionChangedError` 不是认证失败**：它表示请求属于标签页已经离开的会话：请求在发出之前被拦下；或者请求（或续期之后重发的副本）得到 401 时，标签页已经离开它的会话，于是不再续期、重发，也不结束标签页此刻的会话。它只出现在请求发出之前或一个 401 之后，所以操作确实没有做。调用方不退出、不跳转；后台加载忽略它，由新的一代重新取数；用户发起的操作被它截断时可以提示失败。
- **页面级的状态跟随当前的会话**：界面语言由 `StoreWrapper`（`core/layouts/wrappers/store-wrapper.tsx`）按当前一代的资料设置，store 不设。主题同样由 `StoreWrapper` 按会话设置，别处不设：没有会话时（本标签页或别的标签页退出、账户停用、续期被拒）是默认的"跟随系统"，每个会话第一次取到资料时按资料设置一次；之后由改它的组件在 nerve 应答成功之后设置，设置之前先核对标签页仍在发出修改时的会话（`core/lib/in-session.ts` 的 `sessionGuard()`：发出修改时取得核对，应答之后调用；M2/P5 spec 2.7 中 `theme-switcher.tsx` 自己的 `inSession()` 在 M3/P8a 移到这里）。store 不直接改全局状态；组件在一个 `await` 之后改页面级的状态时，都先核对会话没变：M3/P9 起经 `core/lib/in-session.ts` 的 `followInSession(change, { done?, failed })`，它在发出修改时取会话，修改兑现之后只在标签页仍在那个会话里时跟进，组件只给出跟进什么。这样旧一代迟到的应答就改不到新会话的页面（M2/P5 spec 第 3 节第 16 条）。
- **一个 store 的修改一个接一个发出**：前一个修改有了应答或失败之后才发出下一个（`core/lib/one-at-a-time.ts`），nerve 按做出的顺序应用有了应答的修改，最后的应答就是 nerve 保存的值；没有应答的失败（连接在请求到达之后断了）不在此列。只排队修改；取数不排队。每个 store 都照做，没有例外：M3/P8a 起 `ApiTokenStore` 的创建、撤销也经它的 `oneAtATime()`。不要用"丢弃较旧的应答"代替它：丢掉的只是应答，nerve 仍可能按另一种顺序写入（M2 设计 7.7，Codex 对 M2 的评审第 6 节）。这只在一个标签页之内成立。
- **修改的请求体取决于 store 所持的值时，轮到它发出时才算**：这样的修改在队列轮到它时，从 nerve 最近一次回答的值算出请求体和它改的是哪一项，不在调用时算，否则连续两个修改中的后一个用的是前一个回答之前的值，nerve 的回答被它盖掉，或者它发给已经不在的一项（M3/P8b 预检 PF-M2；M3/P8b 起侧边栏中项目的移动、项目标签栏的修改、项目成员的改角色和移出、状态的移动、删除和设默认、标签的移动和删除，和项目设置页的开关（功能、访客查看全部工作项、自动归档：项目 store 的 `toggleProject`、`toggleAutoArchive`）都这样做，M3/P8b spec 第 3 节第 15 条和 2.3、2.6、2.8、2.9；M3/P9 起侧边栏的项目导航也这样做：工作区显示设置的修改是 `PreferencesChange`，限制项目数的开关在轮到它时按 nerve 的回答打开或关闭，M3/P9 spec 2.8）。请求体本不必依赖所持的值时就不让它依赖：只改一个字段的修改只发这个字段（`ProjectUpdate` 这样的部分修改；例如项目设置的成员默认值）。
- **改一样东西的表单只发打开之后改过的字段**：`core/lib/changed-fields.ts` 的 `changedFields`（工作区与项目的设置页、视图的弹窗、视图页的“更新视图”（筛选、显示、显示的属性各为一项）、webhook；周期与模块的弹窗另有自己的比法：两个日期成对发，成员不分次序）。整张表单一起发，会把别人刚改的另一项写回旧值；只发改过的，两个人各改一项都在，同一项后写的算数。设置页一处没改时不发，按钮按不下；保存之后以 nerve 的回答重新开始。
- **取数和修改的应答对齐**：取数不排队，所以一个取数可以在修改的应答之前或之后答到。store 保存的每个值（按键的，每个键一个）都有这样的性质：每个键只有最新的取数写入，较旧的取数不论答到什么（回答或失败）都什么都不写、给出 `undefined`，由较新的那个决定；取数在外时 nerve 确认的修改按确认的顺序重放到它的回答上；修改是这个值的幂等函数（按 id 写），重放到已经含有它的回答上不重复；还没有取过的值，修改不写，留给取数；取数遇到 `SessionChangedError` 给出 `undefined`，不改这一代的状态。它不假定队列（排队是"一个接一个发出"一条的事）。这个性质只有一份实现：`core/lib/reconciled.ts`（`Reconciled`、按键的 `ReconciledByKey`，和按 id 的修改 `prepended`、`replaced`、`upserted`、`dropped`），M3/P8a 的工作区、成员、邀请、显示设置和令牌的 store 是它最先的使用者，M3/P8b 的项目、项目成员、状态、标签和项目的显示设置的 store 也用它（按工作区或按项目的值用 `ReconciledByKey`；状态和标签的 store 在任一个键的值里找一项，用 M3/P8b 给它加的 `values()`）。之后的 M 用它，不另写一份；一个集合的形状不是"一次取数写整个值"时（例如 M4 按游标分页、按组返回的列表），扩展这份实现，不复制它。按游标往后再读一页也在这里（`fetchNextPage`）。
- **一次修改怎么走，只有下面几种，各有一处**：加一种修改时从里面选，不另写一遍排队、取令牌、发、核对、写入、重读的次序。
  - 挂在工作项上的东西（评论、链接、表情、关联、子项）：`IssueResources.change`，按工作项排队，修改只说发什么、回答写到哪里、之后重读什么（`core/store/issue/issue-details/change.ts` 的 `Change`）；草稿有自己的队列，轮到之后同样走 `sendInTurn`。被拒时什么都不改；确认之后重读失败是那份数据的错误，不是这次修改失败。
  - 工作项自己的字段与收集箱的处理：`core/store/issue/issue-writes.ts`。没有得到回答时只有这两处会重读一次再下结论（`issue-write-unanswered.ts`）。
  - 同一个目标在路上时不收第二下、别的目标照收（表情、下拉框里的标签与人）：`core/store/issue/sends.ts` 的 `Sends`，记在 store 里，浮层关了再开仍知道。
  - 一个按钮或弹窗一次只发一个，在路上时再按不发：`core/hooks/use-sending.ts` 的 `useSending`；一列里每行各发各的，用同一道门带键的 `useSendings`。发出之后跟进什么仍经 `followInSession`；还要看组件或页面在不在的，用建在这道门上的 `use-followed-change.ts`；能不能发在 `send` 之前问，不该发的不让控件忙一拍。只显示一次的密钥另有 `useSecretOnce` 与 `SecretModal`：密钥一到就只有它自己的按钮能关，关掉之后随退场拿掉，退场走不完也在 350 毫秒后拿掉。
- **权限变了就重新开始，由一处说**：读取的键与组件的 key 要随权限变时用 `core/hooks/use-permission-identity.ts` 的 `usePermissionIdentity`；等待之后再问“还是不是刚才的权限”，跟着一个组件的用 `usePermissionScope`，不跟着组件的（列表上的命令、拖放、离开之后才说的拒绝）用 `PermissionReads.since`。
- **组件包里的字**：到哪里都一样的（“载入中”、“返回”、出错的一块上的重试）由组件自己经 `@nerve/i18n` 的 `useTranslation` 取；说的是什么东西的，由调用方经 `t()` 以 props 传入。组件包读的键同样由 `tools/i18n-keys.mjs` 看着。
- **nerve 的 problem 码的文案只有一张表**：`PROBLEM_MESSAGES`（`core/lib/error-messages.ts`，M3/P8a 起）把每个码对到 `errors` 命名空间的文案键，`en`、`zh-CN` 两份 `errors.json` 各有这条文案。接口新声明一个码（3.5 的 `x-problem-codes`）时，同一个提交把它加进这三处：`error-messages.test.ts` 对照 `api/dist/openapi.yaml` 核对表中的码不缺不多、每个文案键在 `en` 中都有，i18n 的 `check:sync` 核对两种语言的键相同（M3 设计第 12 节约束 4）。
- **属于一个工作区或项目的界面状态在以它的 id 为 key 的布局之下**（负责人 2026-10-13 选 B："B 在根上一次修"；M3 收尾 spec 2.7、3.2 第 4 条）：浏览器的后退、前进不受弹窗的约束，布局不以工作区、项目为 key 时，开着的确认框会留着、作用于路由新指向的那一个。所以 `web/apps/web/app/(all)/[workspaceSlug]/layout.tsx` 的 `WorkspaceContentWrapper` 以路由的 `workspaceSlug` 为 key，项目的两个布局 `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/layout.tsx`、`app/(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/layout.tsx` 返回的内容以路由的 `projectId` 为 key。换到别的工作区或项目时（后退、前进也是），其下的子树重新挂载，开着的弹窗和组件的状态随之结束。store 持有的弹窗开关不随 key 结束，由渲染它的宿主在卸载时关上（`useLayoutEffect` 的清理）：`core/components/modals/workspace-dialogs.tsx` 的 `WorkspaceDialogs`（命令在哪一页都打得开的：新建工作项、项目、迭代、模块、项目的视图，与删除这一页的工作项；挂在工作区的布局里，项目的页与设置的页共用一份）、`core/components/power-k/projects-app-provider.tsx` 的 `ProjectsAppPowerKProvider`（命令面板和它的页）、`core/components/power-k/global-shortcuts.tsx` 的 `GlobalShortcutsProvider`（快捷键列表）。一个页面在更深一层的 id 之下（工作项、迭代、模块、视图等）时，以那个 id 给自己的子树 key。之后的 M 把属于工作区、项目的界面状态放在这些 key 之下，store 持有的开关照样由宿主关上。只有一种例外：新一页的代码还在路上时，原来那一页的按钮照样能按，这时打开又写了字的新建弹窗，到了新的一页要留下来（离开的那一刻还没有字，问不了）。这由 `core/components/common/dialogs-of-place.tsx` 的 `DialogsOfPlace` 一处管：没有字的照旧关上；有字的留着，仍属于打开它的那个项目、迭代或模块，换工作区、权限变了、会话换了照样关上。先按了保存、之后才离开的，照旧随那一页结束，迟到的回答什么都不说。
- 代码在 `web/apps/web/core/hooks/store/store-context.ts`、`store-provider.tsx`、`core/store/root.store.ts`、`core/lib/session-key.ts`、`core/lib/use-session-swr.ts`、`core/lib/in-session.ts`（`sessionGuard`、`followInSession`）、`core/lib/auth/api-client.ts`、`core/lib/auth/auth-middleware.ts`（`SessionChangedError`）和 `core/layouts/wrappers/store-wrapper.tsx`；照这些规则写的 store 可以看 `core/lib/reconciled.ts` 和用它的 `core/store/user/api-token.store.ts`、`core/store/workspace/index.ts`；测试和变异见 M2/P4 spec 2.8、M2/P5 spec 2.4、M3/P8a spec 2.4。

### 7.8 web 应用的分层（长期有效）
`web/apps/web` 的代码分七层，一个文件只从自己这一层和下面的层导入，只导入类型也算：

| 层 | 放什么 | 可以导入 |
|---|---|---|
| `core/lib`（`helpers/` 算在内） | 不碰 store 的函数、类型与 hook：换算、比较、文案的键、会话与取数的底子 | 本层 |
| `core/services` | 接口的调用，回答原样给出 | `lib` |
| `core/store` | 一个会话的数据与它的修改 | `services`、`lib` |
| `core/hooks` | 组件拿 store 的入口（`hooks/store`），与几个功能都用的 hook | 以上全部 |
| `core/components` | 界面，按功能分目录 | `hooks`、`lib`；`store`、`services` 只许类型 |
| `core/layouts` | 页面的外壳与各级包装层 | 同 `components`，加上 `components` |
| `app` | 路由与页面 | 同 `layouts`，加上 `layouts` |

- **组件目录之间**：任何功能都用的目录（`tools/web-layers.mjs` 的 `SHARED`，例如 `common`、`dropdowns`、`editor`）只互相导入，不认识某一个功能的目录；几个功能都要的部件放进这些目录，不留在先写它的那个功能里。只有一个功能用的 hook 与它的组件放在一起。
- **没有循环导入**（只为类型的不算）。只为类型的写 `import type { A }`，不写 `import { type A }`：后一种在运行时仍载入那个文件，照样成环。同一个目录里直接从兄弟文件导入，用相对路径；`index.ts` 只转出目录外面用的，目录里面（下级目录也算）不从它取值。React 的上下文与它的类型单独一个文件，提供它的组件与读它的 hook 都从那里取。
- `app/assets` 里的图片与 `styles/` 的样式谁都可以导入。测试与替身（`*.test.*`、`fake-*`）导入它们要查的，不论哪一层。应用根目录的配置与构建插件、`scripts/` 不属于哪一层，也没有哪一层导入它们。
- 分层、组件目录与 `index.ts` 由 `tools/web-layers.mjs` 看住；循环由 oxlint 的 `import/no-cycle` 看住，类型的写法由 `typescript/no-import-type-side-effects` 看住（全部包）。都在 `make lint-web` 里。都没有例外名单：下层要用上层的一段，就把那一段搬下来。

### 7.9 界面组件用哪一份（长期有效）
三套组件库并存，各管各的一类东西；同一种东西只有一份给新代码用：

| 库 | 管什么 |
|---|---|
| `@nerve/ui`（源码在 `web/packages/ui`，底下是 Headless UI） | 会打开、会选择的：菜单 `CustomMenu`、右键菜单 `ContextMenu`、选择框 `CustomSelect` 与 `CustomSearchSelect`、弹窗 `ModalCore` 与 `AlertModalCore`、自己管开合的浮层 `Popover` 与 `PopoverMenu`；版面：`Header`、`Breadcrumbs`、`Row`、`ContentWrapper`、`Table`、`Loader`、`Spinner` |
| `@nerve/propel/*`（源码在 `web/packages/propel`，底下是 Base UI） | 按钮 `button` 与 `icon-button`、消息 `toast`、空状态 `empty-state`、表情与图标的选择、日历、图表、卡片 `card`、滚动区、页签；开合由外面管的浮层 `popover`；状态、优先级、迭代、模块的图标 |
| `@makeplane/propel`（npm，锁定 0.3.0） | 图标；表单的字段 `field`、`input`、`text-area`、`switch`、`checkbox`；提示 `tooltip`；`pill`（按钮）、`avatar`、`banner`、`collapsible`、两种进度 |

- **菜单、右键菜单、选择框、弹窗只用 `@nerve/ui` 的**：输入法、弹窗里的 Escape、焦点的归还，修正与测试都在这一份上。npm 的 `@makeplane/propel` 里与上面两套同类的组件（它也有按钮、菜单、弹窗、选择框……）不用；应用不直接拿 Headless UI 的 `Menu`、`Listbox`、`Popover`、`Dialog`。`Combobox`、`Disclosure`、`Tab`、`Transition` 没有包装，直接用。菜单里一项占一行，不横着滚。里面会开菜单的东西停下来时不能还带着位移：`translate-x-0` 也算，写 `translate-none`，不然菜单按它而不按窗口定位，离开自己的按钮。有一项伸出菜单，或菜单离开了按钮，任何一条端到端故事都不过（`e2e/fixtures/document-faults.ts`）。
- **一样东西的命令菜单**（工作项、草稿、迭代、模块、视图的行，按钮连同右键）用 `components/common/quick-actions-menu.tsx`；按钮是图标、按名字念的（迭代、模块、视图）用同一文件的 `ItemOptionsMenu`。命令的字与图标从 `components/common/menu-commands.ts` 取，不在菜单里另写。
- **按下之后在等的按钮传 `loading`，不传 `disabled`**：`loading` 时变灰、按不动，也不再提交它的表单（在字段里按 Enter 也不行），焦点还在它上面。原生的 `disabled` 会让浏览器把焦点挪到整页，再启用也不还，只给现在还不能按的。这一条只写在 `@nerve/propel` 的 `PlainButton`（`button/plain-button.tsx`）：`Button` 与 `IconButton` 由它画出，自己有样子的按钮直接用它。等完了、没有别的可按而停用的（保存过、还没有再改的表单），它把焦点还给按它之前有焦点的那一栏；那一栏不在了，给表单里第一个接得住的，再不然给所在的弹窗；页面自己给了焦点的照页面的，触屏上不还（会弹出键盘）。`CustomMenu`、`CustomSelect` 等的时候传 `busy`，键盘也打不开。测试里谁在有焦点的时候被原生停用，那条测试就红（8.1 节的环境）。
- **按下去自己就不见的按钮把焦点交出去**：用 `core/hooks/use-hands-focus.ts` 的 `useHandsFocus`，给它接着该有焦点的那一个。丢了焦点，用键盘的人要从页面最上面重来。按下之后还要等一会儿的，等的时候按钮留着、再按不动。
- **消息不压住弹窗的按钮**：消息平常从右下角出来；有弹窗开着时从上边正中出来，因为弹窗的按钮都在角上，保存失败时要再按的正是底部那一个。弹窗开着时看见过的，弹窗关了也留在原处，直到走完；随弹窗关上才来的在右下角。整摞换边只在弹窗打开的那一刻，别的时候换会落到指针底下，或盖住刚打开的菜单。弹窗由 `ModalCore` 在页面的根上记 `data-dialog-open`，选边在 `toast` 的 `useEdge` 一处，各处不用管。命令面板除外（`toastsFromTop={false}`）：它底下没有按钮，上边正是在打字的搜索框，消息照旧在右下角。
- **浮在页面上面的都在弹窗那一层**（`z-30`）：菜单、选择框、日期、名片、编辑器的列表与菜单都是，后开的在上，不另写更高的数。从弹窗里再开的弹窗例外：它排在挂在 `body` 上、还开着的列表与菜单底下，所以列表在焦点离开时要自己收起。`@nerve/propel/popover` 的面板默认就在这一层。在上面的只有提示（`z-50`）与消息。
- **Popper、Floating UI 摆的面板，过渡不管 `transform`**：它们用行内的 `transform` 摆位置，Tailwind 的 `transition`、`transition-all` 连它一起放慢，面板就从别处滑过来，这时按下、松手，点到的是滑到指针底下的另一样。写 `transition-[opacity,translate]`。从别处滑过来的，任何一条端到端故事都不过（`e2e/fixtures/document-faults.ts`）。
- **一次 Escape 只关最上面的一层**：页面自己要听的键（收起侧栏、面板、速览）用 `hooks/use-keypress.tsx` 的 `useKeypress`，它听在 `window` 上。React 的根与 Base UI 的浮层都听在 `document` 上，同在那里的话，日历、菜单、提示关了自己也拦不住页面再关一层；现在它们拦下的，页面就听不到。不另在 `document` 上听 Escape。
- **能打字的表单接上 `useUnsentForm`**（`components/common/leave-guard.tsx`），换页、后退、退出登录、刷新之前才会先问。写了东西就告诉它，正在发出去的另给 `isSending`：发着的时候离开不问。只显示这一次的密钥、令牌同样，用 `components/common/shown-once-question.tsx`，复制过就不再问。自己听 Escape 来关掉的表单（点外面不关的弹窗）用 `core/hooks/use-own-escape.ts` 的 `useOwnEscape`，不直接用 `useKeypress`：命令面板与弹窗不把自己的 Escape 拦下，那样连开在它上面的面板里按的也会听去。列表里的行内新建只听按在自己那一行里的。它写了一半的标题在列表重画、换布局、收起分组时由列表记着（`issue-layouts/quick-add/kept-titles.tsx`），那一行再画出来时还在。
- **平时藏着、指针指着一行才显出来的控件，键盘走到时也要显出来**：外面一层写 `opacity-0 group-hover:opacity-100 focus-within:opacity-100`，里面的菜单开着时也要显着的，再加 `has-[[aria-expanded=true]]:opacity-100`。没有悬停的设备（平板）上要直接显着的，加 `[@media(hover:none)]:opacity-100`，不拿屏幕宽度去猜。藏着时不该占地方的用 `sr-only`，不用 `hidden`：`hidden` 的 Tab 走不到。只给指针用的（拖动的把手、与标题做同一件事的箭头）写 `tabIndex={-1}`，并在那里说为什么。只有指针看得见的 Tab 站，任何一条端到端故事都不过（`e2e/fixtures/document-faults.ts`）。
- **指针从消息上面划过，消息才停下来等人看**；消息自己来到不动的指针底下，不算，照样按时走。
- **提示用 npm 的 `Tooltip`**。`@nerve/propel/tooltip` 的样子不同，只剩组件包与编辑器已有的几处在用，要退场，不加新的。
- **`cn` 只从 `@nerve/utils` 拿**，别处不再转出。
- **空状态**按说的是什么事选：列表或一块区域里还没有东西，用 `@nerve/propel/empty-state`（整页 `EmptyStateDetailed`，一块 `EmptyStateCompact`）；地址要的那一个不在或读不到，用 `components/empty-state` 的 `NotFoundState`；项目的某个功能没有打开，用同目录的 `FeatureOff`；卡片或对话框里带自己图片的一句话，用同目录的 `SimpleEmptyState`。
- **筛选的部件在 `components/common`**：菜单 `filter-menu/`，按日子、按成员的选项 `filters/`，已经用上的筛选 `applied-filters/`。各处只给自己的常量表与文字，不另写一份。
- **工作项的属性下拉框**（状态、优先级、成员、迭代、模块、项目）都套 `components/dropdowns` 的 `PropertySelect`，两种日期都套 `DatePopover`：手机上不聚焦搜索、列表离窗口的边距、读屏的念法写在壳里，加一种属性只写它的选项与按钮上的内容。
- **一页只有一个主区**（读屏按地标跳）：主区只由 `components/common/page-main.tsx` 的 `PageMain` 画，它在另一个里面时不再画一个；别处不写 `<main>`，由关键词规则 `main-landmark` 拦。
- 几个功能都用的组件放 `components/common`（一类东西一个目录）；`core/`、`ui/` 是搬来时的旧目录，不往里加（没有守卫，评审时看）。只有一个功能用的放在那个功能里，不算公共组件。
- **表里没有的新种类**：先看 npm 的 `@makeplane/propel` 有没有，有就直接用它的，在守卫的放行名单与上面的表里各加上名字；没有，或要改它的键盘、焦点，才自己写：会打开、会选择的与版面放 `@nerve/ui`，其余的放 `@nerve/propel`；只有应用一处用的不进组件库。
- 上面不许的，由 oxlint 的 `no-restricted-imports`（根目录的 `.oxlintrc.json`）拦。还在用的几处各自写明为什么，并登记在 `tools/import-rules.mjs`：没登记的例外、登记了却已经没有的，都不过，所以只减不增；oxlint 不看的 `import("…")` 也由它拦。

### 7.10 工作项列表：加一样东西改哪几张表（长期有效）
列表的事实分两半写在表里：不碰组件的一半在 `packages/constants`、`core/lib`、`core/hooks`，画出来的一半在 `core/components`。每张表都是写全的 `Record`，键就是那一类的类型：先在类型里加一个成员，漏了哪张表，类型检查就在哪张表报错。别处从表里推，不另写 `switch`、条件链与名单。

| 加什么 | 先改的类型 | 要填的表 |
|---|---|---|
| 一种列表页 | `@nerve/types` 的 `EIssuesStoreType`（`TListPageType` 由它推出） | `ISSUE_STORE_TO_FILTERS_MAP`（给哪些筛选、布局与显示）；`core/hooks/list-pages.ts` 的 `LIST_PAGES`（地址的哪个参数、谁能读、偏好存在哪、行上做得了哪几种写）；`core/hooks/store/use-issues.ts` 的 `stores`；`issue-layouts/list-page-parts.tsx` 的 `LIST_PAGE_PARTS`（行的菜单、空状态、何时只读）。能不能在列表里新建、行内改，另由这一页的 store 的 `viewFlags` 说，默认都能：只读的页要自己关上，否则画得出入口而没有动作 |
| 一种布局 | `EIssueLayoutTypes` | `ISSUE_LAYOUT_MAP`（名字、小屏给不给）；`core/lib/issue-list/display-words.ts`（怎么分组）；`issue-layouts` 的 `issue-list-layout.tsx`（根组件）、`layout-icon.tsx`、`issue-layout-HOC.tsx`（等的时候画什么）、`quick-add/form/root.tsx` |
| 一个显示属性 | `IIssueDisplayProperties` | `DISPLAY_PROPERTY_TITLES`、`SPREADSHEET_PROPERTY_DETAILS`（列的次序、标题与排序）；`issue-layouts/properties/row-properties.tsx`（行与卡片上的控件）、`spreadsheet/spreadsheet-columns.tsx`（表格的格子） |
| 一个筛选词 | nerve 的接口（`make gen`） | 是筛选的写进 `core/lib/issue-list/filter-words.ts`（怎么核值、怎么判一个工作项合不合）与 `components/work-item-filters/filter-configs.tsx`（筛选栏的控件）；不是筛选的写进 `issue-membership.ts` 的 `OTHER_WORDS` |
| 一条行命令 | `quick-action-dropdowns/menu-commands.ts` 的 `MenuCommands`（哪几份菜单有它） | `components/common/menu-commands.ts` 的 `COMMANDS`（字与图标，迭代、模块、视图与草稿的菜单也从这里取）；有它的每份菜单里写上什么时候给、做什么，次序就是写的次序 |

- **列表的计数**：哪一次修改让哪个计数加减，规则在 `core/lib/issue-list/paged-groups.*`：`refs` 说有哪几种计数，`counters` 说一次修改动哪几个，`changes` 说怎么放进手上的列表，`paged-groups` 只管读来的页。加一种计数，`refs` 的类型加一个成员，`refs` 自己（它在哪一格）、`counters`（一次修改动不动它、怎么数）与 `paged-groups`（读回来的数写到哪）按种类分的地方都编译不过；`changes` 除下面这一处不按种类分，不用改。
- **整张的合计**：各组不会有同一个工作项时，是各组之和；按标签、负责人、模块分组或分泳道时不是，由 nerve 数，一组或一格的那一页也带着它（`list_total`），一格的那一页还带着它那一列、那一道的（`group_total`、`subgroup_total`），翻一格的下一页时数目变了，照答里的改，不重读。那一页说不清它们算没算进一次修改时，整张重读；几组的页可以同时在路上，回来的先后不等于 nerve 数的先后：一页在路上时另一页到了，两边的数又不同，也整张重读；它与各组、各泳道加不到一起，或者一列、一道与它的各格加不到一起，就是别人改了没有读的那一处，也整张重读（`paged-groups.totals.ts` 的 `makeUpTheList`）。
- **行的能力**（能不能改、怎么改、显示哪些属性、做得了哪些命令）由 `RowCapabilitiesProvider` 给，行与卡片用 `useRowCapabilities` 读，不经布局一层层传。它包住整个布局，不放在随列表空了就卸载的里层：最后一行离开之后还有要跟进的。交给它的四样没变，就要是同一份，否则每一行都重画（`drawn-again.test.tsx` 看住）。
- **一个工作项在一页里可以画在几处**（几组、几条泳道、展开的父项下面、日历下面选中的那天、速览里的子工作项）：行与卡片用 `data-issue-id` 说自己是哪一个，按它找；DOM 的 `id` 说的是哪一处，由工作项与它所在的组、泳道、日子或它在哪一行下面拼成（`issue-layouts/utils.tsx` 的 `getIssueBlockId`），拖放落下后按它找；不拿工作项的 id 单独做 `id`。端到端的故事看着页面里看不出来的毛病，重复的 `id` 是其中一种，另一种见下一条（`e2e/fixtures/document-faults.ts`）：故事自带的上下文与另开的浏览器（第二个人的页面、重新登录、局域网的那一页，都经 `e2e/fixtures/people.ts` 的 `newBrowser`）里每个页面开着时一直看，关掉之前再看一眼；拨住时钟的页面只有最后那一眼，中途画了又收起的要自己核。自己 `browser.newContext` 的不看。
- **带着控件的行与卡片，链接只包名字**：用 `components/common/row-link.tsx` 的 `RowLink`。它靠一层透明的 `::before` 接住整行的点按（样式是 `row-link`，焦点环也画在这一层上），所以点空白处、⌘/Ctrl/中键、右键都还是这条链接的，读屏念出的只有名字。这一层有多大，看链接外面最近的那个定了位的元素，就是行自己（写上 `data-linked-row`）：链接与行之间不能再有定了位的。行里要自己被点、被悬停的（按钮、下拉、名字上的提示）要定位（`relative`），并且在文档里排在链接后面，才压在层上面；其余的不定位，留在层下面。只说一句话、不是控件的（链接数、附件数）压在上面才有提示，点它等于点这一行（`clickRowLink`）。控件都排在链接后面，Tab 先到链接再到它们；看起来在链接前面的（展开的箭头）用 `order` 或负边距摆回去。编号不是控件，照看起来的次序排在链接前面，复制与读屏就是先编号后名字。看板的卡片滚出视野后只剩这条链接，前后是同一个节点，焦点不丢（`RenderIfVisible` 的孩子写成函数）。链接或按钮里又包着控件，层不是它的行，控件压在层下面，任何一条端到端故事都不过。
- **工作项弹窗的用法**各有名字，写在 `issue-modal/mode.ts` 的 `IssueModalMode`：新建、编辑、收集箱转正、复制，草稿的新建、编辑（可以带发布）、复制。每种只收它用得到的，凑不出不合法的组合。弹窗按用法做什么（改手上的还是新建一个、描述读不读、项目能不能改、标题与按钮）只由同一文件的 `issueModalUse` 说，弹窗与表单里不从“有没有 id”之类再推一遍。加一种，先写进类型，`issueModalUse` 没有说全就编译不过。
- **迭代页与模块页**的页头、框架与正文各一份（`issue-layouts/planning-page-{header,frame,body}.tsx`），两边不同的写在各自路由的 `chrome.tsx`，不合成一张表：合了，一边的页面就带上另一边的弹窗与代码。

---

## 8. 测试策略

### 8.1 各层测试

| 层次 | 内容 | 工具与做法 |
|---|---|---|
| 后端单元测试 | 领域规则（归档条件、状态流转、完成时间等）、字段变更比对、筛选解析、游标、HTML 清洗、Webhook 签名 | Go testing，表格驱动 |
| 权限矩阵测试 | "角色 × 操作"的每一格 | 表格驱动 |
| 端口契约测试 | 同一个端口的每种实现（如 `local` 和 `s3` 存储）都跑同一套测试 | Go testing |
| 后端集成测试 | 用例和 SQL，**连接真实的 Postgres** | testcontainers；每个测试从模板库复制一个独立的数据库 |
| 接口契约测试 | 请求和响应是否与 `api/dist/openapi.yaml` 一致 | `platform/httpserver/apitest`（只被测试导入）用 kin-openapi 校验；每个测试对自己的响应调用 `CheckResponse`（M0/P3） |
| 架构测试 | 依赖方向、模块边界 | 仓库内的架构测试（随 `go test` 运行）；depguard 检查禁用的库 |
| 前端单元测试 | 工具函数、store 的对账与次序、令牌管理器；组件与页面在每一种应答之下的样子 | vitest；组件挂在 jsdom 里，接真的 store，只替边界，见下面“前端的单元测试” |
| 前端静态检查 | 类型错误、lint 警告、未使用的代码 | TypeScript 类型检查、oxlint 和 knip 都必须为零 |
| **端到端测试** | 每个领域的主线用户故事 | 见 8.2 |

**后端各层看什么**（长期有效）。一条规则只在一层穷举；别的层只证明自己那一层加上去的东西，规则改了，只有穷举它的那一层和走主路径的用例跟着改。

| 层 | 看什么 | 不看什么 |
|---|---|---|
| 模块的 `domain`、`app`（端口用替身） | 规则的穷举：每一种拒绝与它们的先后、写什么、发什么事件、每个端口失败时停在哪一步 | SQL、HTTP 的格式 |
| 仓储（`adapter/postgres`，真实的 Postgres） | 语句本身：哪些行、哪些列、排序、约束怎么变成领域的错误、锁哪一行、查询计划 | 谁能做：给什么写什么 |
| 模块的 `adapter/http`（用例用替身） | 请求怎么解码、交给用例什么、错误与结果怎么编码、和契约一致 | 规则的内容 |
| 整程序（`internal/bootstrap`，全部接好线，真实的 Postgres） | 接好线之后才成立的：装配、事务边界、跨模块的锁与交错、级联、事件到订阅者到后台任务、几份目录与实现对得上、权限矩阵 | 每个操作留一条主路径和一条拒绝，不再逐条重走 `app` 已经穷举的规则 |
| 端到端（8.2） | 每个故事的主路径，与故事清单里写明的拒绝 | 同上 |

**断言调用次序**。次序是规格的一部分时才断言，用 `internal/shared/sharedtest` 按名字写，期望里不写“第几个调用”。

- **整条日志逐字比**，只在加锁路径自己的测试里（各模块 `app` 的 `lock*_test.go`、`*locks_test.go`，和自己取锁、不走共用路径的用例）：两把锁之间、最后一把锁之后没有别的调用，只有整条比才说得出来。一条共用的加锁路径必须先有这样一份，走它的用例才能只断言自己的步骤。
- **写的用例只断言自己的步骤的先后**（`WantWrites`）：事务之外先判定，锁下再判定一次并点名是哪个动作，时钟在最后一把锁和判定之后读，写在时钟之后，事件在写之后、同一个事务里；写与读时钟必须一个不多一个不少，别的读不管：用例自己多读一次、多锁一次，模块的测试看不出来，锁的形状由整程序的测试按请求真正等在哪把锁后面看。认不出是读还是写的调用算写；端口多一个方法，要先在 `sharedtest` 里归到读或写。必须在锁下读的，逐个点名写在锁的后面。
- **拒绝与失败**写停在哪一步的名字（`WantGotTo`）：那一步之后什么都没有发生。加锁路径自己的拒绝写 `UnderTheLock`，走到哪一把锁由它自己的测试看。
- **读的用例**断言读的先后（`WantOrder`），多读一次不红。一页读几次不能随行数涨的，把判定之后自己的那一段整条比（`After`）：导航与规划的读是这样。
- **没有发生**（`WantNone`）的名字必须是被测的代码真的在调、替身也用它记日志的方法，写错或改了名会红。
- 互不相干的读彼此的先后、互不相干的写彼此的先后，不是规格，没有必要专门断言。
- 事务、时钟、授权的替身用 `sharedtest` 的 `Tx`、`Clock`、`Authorizer`，与模块自己的替身记进同一份日志；模块的替身用 `Note` 记，每一行以端口的方法名开头，在不在事务里由它按收到的 ctx 标：不另记开关，不把 ctx 丢掉，否则事务的闭包里误用了请求的 ctx，测试看不出来。一个用例开几次事务、或既有读的又有写的，给 `Tx` 起名，提交还是回滚也就记了下来。只有要多做一件事的（回滚写过的行、每读一次走一秒、按次序答不同的授权）才自己写；替身自己回滚的，被拒的用例比调用，不比回滚之后的行，那样分不出先写后拒。

**整程序测试的夹具**放在按职责命名的 `internal/bootstrap/*_fixture_test.go` 里；好几个文件要用的帮手不留在某条测试的文件里。通用的有 `app`（配置、起应用）、`http`、`db`、`locks`（持住行与表）、`jobs`、`interleaving`（两个写的交错）、`catalog`（从数据库的目录读表与外键）、`rows`（没有应用、或没有请求写得出那种行时直接写表，一张表一个函数）；各领域的有 `issue`、`collaboration`（评论、反应、关系、链接、描述）、`draft`、`intake`、`planning`、`notification`、`navigation`、`webhook`、`asset`、`project`，`issueWorld` 的方法跟着它的领域。只起一个模块的测试从 `composedOn` 取生产装配好的依赖，只换掉它要替换或要观察的端口，不另抄一份接线。

**前端的单元测试**（长期有效）。

单元测试与浏览器故事的分工。一条规则只在一层穷举，另一层至多留一条代表，证明接上了线：

| 放哪一层 | 看什么 |
|---|---|
| 不渲染的单测（`*.test.ts`，node） | 纯函数；store 的对账：先发后答、后发先答、被拒之后还原、换了会话之后不写；令牌管理器 |
| 组件的单测（`*.test.tsx`，jsdom） | 一个部件或一页，在应答丢了、被拒、晚到、中途换了账户时各是什么样；弹窗开着还是关了、手上的输入还在不在；字段的规则、按钮何时可按；谁看得到哪些命令；焦点去了哪；手机的分支（`usePlatformOS`） |
| 浏览器故事（8.2） | 每个故事接好线的主路径与数据库；只有真浏览器说得清的：布局、窄屏、滚动、层叠、谁盖住谁，拖放的手势，输入法，图片与文件 |

- **应答的丢失、被拒、晚到、换账户归单测**：`FakeNerve` 让每个请求停住，次序由测试定，故事里伪造应答又慢又只碰得到一种次序。故事里至多留一条代表。
- **jsdom 没有布局**。真的画出来谁盖住谁、放不放得下，写进故事。单测要问一样东西此时看不看得见、接不接指针、比另一样高还是低，用 `core/lib/fake-look.ts`：它拿应用自己的样式表，按窗口的宽窄、指针与焦点在哪算出来；一条规则的条件它判断不了（`prefers-reduced-motion` 之类）就报错，不当它不成立。看得见与收得到指针是两件事，分开断言。新的单测不拿样式的类名当证据，也不拿它找元素：改个层次值就红，层叠真错了反而不红。
- 两层都以为对方管着的，最后没有人管。真实的第三方控件乘以边角（空范围上选第一天、同一页第二次打开编辑器）写成挂真实件的单测。

什么用真的，什么用替身：

- **用真的**：`RootStore` 与它的 store，经 `StoreContext` 的 Provider 给下去（`draw(<Page />, tab.app)`），不逐个替 `core/hooks/store` 的 hook；路由（`MemoryRouter`；有离开守卫的用数据路由）；SWR；表单库；弹窗、菜单、选择框、日历；拖放库；纯函数，日期的写法也算，时区由测试钉住（`vi.stubEnv("TZ", …)`）。
- **每个测试的环境只在一处**，`web/apps/web/fake-environment.ts`：标签页已登录，文案就是它的键，提示的列表是空的，没有布局，补上 jsdom 缺的那几样；按下的按钮得到焦点，有焦点的控件被原生停用时这条测试失败（`core/lib/fake-lost-focus.ts`：浏览器此时把焦点扔给整页，jsdom 不扔，不这样看不见）；测试自己放的时钟、监视、全局变量，每条走的时候一并收回（环境变量 `vi.stubEnv` 不在内，自己收）。这些测试里不再写。所以监视与全局变量的替身放进 `beforeEach`：放在文件顶层或 `beforeAll` 里的只活到第一条用例，后面的“没有调用过”恒真。以某一样为题的测试用 `vi.unmock` 拿回真的，要另一种替身的自己给，自己的算数。
- **替身只用在边界上**，一个边界只有一份，叫 `fake-*`，放在它替的东西旁边：

| 边界 | 替身 | 说明 |
|---|---|---|
| nerve 的接口 | `core/lib/auth/fake-nerve.ts` 的 `FakeNerve` | 请求停住，由测试回答。会被服务端改写的字段，至少有一条用例的回答与请求不同 |
| 接口的记录 | 各 store 目录的 `fake-*.ts`（`issueOf`、`projectOf`……） | 类型取自契约，只写这条用例要的字段；带着 store 的标签页另放（工作项的 `fake-issue-tab.ts`；项目设置、成员、标签这些页与弹窗用 `core/store/fake-page-tab.tsx` 的 `pageTab`，连路由一起），只看纯函数的不为它装一遍 store |
| 标签页的会话 | `core/lib/auth/fake-tab.ts` | 每个测试开始时已登录；`sessionIs`、`signedIn`、`switchAccount` 换一个会话，`tabWith` 给出退出这样的操作 |
| 时间 | vitest 的假时钟，`core/lib/auth/fake-time.ts` 的 `until` | 没写 `now` 就从 `vitest.config.ts` 定的时刻开始，不读机器的日期。`until` 先走 20 秒假时间，再按真实时钟等至多两秒（装模块、解码这样的事不归假时钟管），还不成才失败，说出等的是什么 |
| 文案 | `core/lib/fake-i18n.ts`；要看代进去的值，用 `fake-i18n-values.ts` | 一句话就是它的键 |
| 消息 | `core/lib/fake-toast.ts` | 用例读 `toasts` |
| 编辑器 | `core/components/editor/fake-editor.tsx` | 用例不看文档内容时才替；看的，挂真编辑器（`fake-editor-dom.ts`） |
| 人的手 | `core/lib/fake-dom.tsx`；拖动用 `core/lib/fake-drag.ts`，工作项的用 `fake-issue-drag.ts` | 前者是全部测试的一套词汇，见“怎么写”；后两者只给浏览器的事件，能不能拖、放不放得下由真的拖放库与页面说 |

- **有行为的替身要与真实件对照**：同一张小表对两边各跑一遍（编辑器的 `fake-editor.test.tsx` 是样子，提示、会话、进入视野才画的那层也各有一份）。真实件变了，表先红，再改替身。没有对照的替身只许记下交给它的东西，不许自己有行为；真实件在 jsdom 里挂得起来的，直接用真的（日历就是）。
- **替身的形状由类型核**：让工厂直接 `import("…/fake-…")`，那份 `fake-*` 用真模块的类型写。手写字段的工厂在接口改名之后照样是绿的；非手写不可时写 `vi.mock(import("…"), 工厂)`，类型就管得到（现有的手写工厂还没有这样写的，动到哪个改哪个）。
- 兄弟组件与这条用例无关、又要拖进一大片别的东西时，可以替成空的；替它是为了量它收到什么 props，就换成看页面上的结果。

怎么写：

- 渲染用的文件第一行写 `// @vitest-environment jsdom`，页面用 `fake-dom.tsx` 的 `draw` 画：每条从空的页面开始，结束时一定拆掉。要 store 的静态导入它，不在钩子里 `import()`：装模块的时间会算进第一条测试的时限，机器一忙就超。hook 在组件里用，不当普通函数调：给 hook 加一个 `useCallback` 不该让测试红。只看它这一次给出什么，用 `core/lib/fake-component.ts` 的 `drawnOnce`（effect 在里面不跑，有 effect 的 hook 它直接报错）；看重画、收起、换了账户之后的，用 `draw` 画一个用它的组件。不替 `react`，也不在静态的渲染（`renderToStaticMarkup`）里拿控件的 props 当结果：那看不到提交之后的页面。
- 找元素用角色与念出来的名字；断言写看得见的结果与发出去的请求。store 的测试只经公开的读法断言，不读它内部的容器：收藏、视图、周期、模块的容器是私有的，读它过不了类型检查。同一样东西 store 有两份（列表里的一行，它自己的读取）时，只显示 nerve 后回答的那一份；一次修改写没写进每一份，就让两份轮流做后回答的那一份，各看一遍。
- **词汇只有 `fake-dom.tsx` 一套**，每个测试里意思都一样，各文件自己的帮手不用这些名字：

  | 词 | 意思 |
  |---|---|
  | `find(角色, 名字, 范围?)`、`get`、`button(名字, 范围?)`、`allNamed` | 没有时 `find` 给 `undefined`，`get` 与 `button` 报错并列出页上有的；同名的有几个时三者都报错，给出范围，或用 `allNamed` 取全部再说是第几个。对读屏隐藏的（`inert`、`aria-hidden`）不算在内 |
  | `press(名字或元素, 范围?)` | 人按下它：焦点过去，点下，再等页面静下来 |
  | `click` | 只有点这一下：按钮得到焦点，不走时间。看的就是点下之后那一刻时用 |
  | `pick` | 在列表里选一项（`mousedown`、`mouseup`、点下） |
  | `rest` | 指针移到它上面停住，等到提示打开 |
  | `type(栏, 文字)`、`key(键, 修饰?, 在哪?)`、`strike(控件, 键)`、`escape()` | 输入；按一个键；在控件上按键，回车与空格照浏览器的样子把它点下；按 Escape 再静下来 |
  | `settle(毫秒?)` | 走假时间，缺省 100 毫秒：过渡、菜单打开、应答的效果都落定 |

  各文件自己的帮手说的是它那一页有什么（`nameField()`、`menuButton()`），用这些词写成。**不并进来的有这几种**：等的是产品定的一段时间，用它的名字（`midnight`、`debounce`、`quiet`）；弹窗在真实时钟上跑的（`issue-modal/close-policy.test.tsx`），`press` 与 `settle` 走不动它；指针在别处按下（`pointAt`），没有点击；往富文本编辑器里写（`write`），走的是编辑器的命令；快捷键发给整个文档，不发给焦点；工作项选择框按选择器找（`clickSelection`）；`fake-time.ts` 的 `settle(承诺, 说明)` 等一个承诺有结果，用在不画页面的测试里。
- 用例的名字是一句话，说规则是什么，不是函数名。
- 只有编译器说得出的规则（某种调用不许写）放在 `*.types.test.ts`，用 `@ts-expect-error`，由类型检查判定，不另写一条恒真的断言。
- 样板各有一份：组件看 `core/components/project/delete-project-modal.test.tsx`，拖动看 `core/components/project-states/state-item.test.tsx`，整页看 `core/components/intake/fake-intake-page.tsx` 与用它的测试：显式地装上，用的就是上面那套词，结束时核没有 `console.error`。
- 早先的写法（逐个替 store 的 hook、手写字段的工厂、拿类名当证据）还在一些文件里，不成批重写，动到哪个改哪个，新的不照它们抄。拿类名当证据的今天是：`cursor-progress`（正在存）、`cursor-grab`、`bg-accent-primary`（放下的线与选中的行）、`highlight`、筛选条的底色、通知那一行的 `pr-17`，以及按 `.tiptap` 找富文本编辑器。

M4/P7安全与异步证据见[行为矩阵](M4-issue-core/reviews/P7-issue-links-behavior-matrix.md)和[变异矩阵](M4-issue-core/reviews/P7-issue-links-mutation-matrix.md)：独立官方地址清单/首尾、IPv4嵌入/本机地址、全部DNS候选在dial前检查、固定IP/Host/SNI/证书及每跳重检，拒绝目标零dial；本机真实页面/图标、5秒共享预算、1MiB/64KiB解压后限额、charset与日志脱敏。真实PG/原事务InsertTx/worker、精确linkID+URL任务完成、标题/URL/删除交错和运行角色均有断言。I10是API故事，页面接入仍归P11/P14；没有以blocked结果外推零socket，也没有声称实际注入DB故障观察了River三次重试。启动后网卡/NAT/LB与普通公网端口边界由部署出站策略覆盖。

### 8.2 端到端测试（Playwright + 真实数据库断言）
- **以用户故事为单位**：每个 M 的设计文档都要列出本领域的主线用户故事清单，每个故事对应一个 Playwright 测试文件。这份清单就是这个 M 的验收范围。
- **每个故事在三个层面断言**：
  1. **页面**：用户看到的结果正确。
  2. **数据库**：直接查表，核对业务数据，以及所有附带产生的数据：操作动态、历史版本、自动关注、审计字段、软删除和归档标记、文件是否真的写入了存储。
  3. **异步结果**：通知、Webhook 投递、自动归档。用"限时轮询数据库"等待结果，不用固定的等待时间。
- **对等验收**：每个故事都有一个接口版本，用 PAT 调接口走完同样的流程，**调用同一组数据库断言函数**，要求落库结果完全一样。
- **示例**（M4）：成员在看板上把工作项从"待办"拖到"已完成"。

  | 层面 | 断言 |
  |---|---|
  | 页面 | 卡片出现在"已完成"列，列头计数更新 |
  | `issues` | `state_id` 正确，`completed_at` 已填，`sort_order` 在相邻卡片之间，`updated_by` 是当前账户 |
  | `issue_activities` | 新增一条 `field=state` 的记录，新旧状态 ID 正确，`actor_id` 是当前账户 |
  | 异步 | 关注者收到通知，订阅了事件的 Webhook 收到投递 |
  | 接口版本 | 用 PAT 调用 `PATCH /api/v0/issues/{id}` 做同样的事，跑同一组数据库断言 |

- **测试环境**：
  ```
  e2e/
    fixtures/
      server.ts    每个 Playwright 并行进程启动一个 nerve（NERVE_ENV=test，在 127.0.0.1:0 上监听，
                   从 server.addr_file 读出实际地址）；需要另一种配置的故事在同一个库上另起一个
      db.ts        每个并行进程一个独立数据库（从模板库复制）和一个连接池
      assert/      数据库断言函数，按表分文件；页面版本和接口版本调用同一个函数
      auth.ts      通过接口注册、登录，创建 PAT；页面的登录状态（M2 起）
      api.ts       用生成的 TS 客户端通过接口准备数据
      test.ts      把以上几个接成 Playwright 的 fixture；故事从这里导入 test、expect
      webhook.ts   本地 Webhook 接收端，记录投递并验证签名
      storage.ts   检查文件是否真的写入了本地存储
    global-setup.ts  每次运行启动一次数据库容器，迁移出模板库（M0/P6 加入）
    stories/<领域>/*.spec.ts   一个故事一个测试文件，个别故事可以有多个测试；M0 没有业务领域，故事都放在 stories/smoke/ 下（M0/P6）
  ```
  - 被测对象是**真正要发布的产物**：打包好的 `nerve` 程序（内嵌前端）、Postgres 18、本地文件存储。
  - 前置数据通过接口准备，只有被测的那一步走页面。
  - 需要"时间流逝"的故事（比如自动归档），在测试环境中通过可注入的时钟来推进，不真的等待。
  - 失败时保存操作记录（trace）、截图、nerve 的日志和本 worker 数据库的快照（`pg_dump`，M2/P1 起）。不录像：trace 已含每一步的截屏，录像还要多下载 ffmpeg（M2 设计 9.5）。
- **运行时机**：
  - 本地：`make e2e` 一条命令完成编译、启动数据库和运行全部故事（M0/P6 裁定：命令入口是 Makefile，不是根 `package.json` 的脚本）。
  - **每次提交 PR 都运行完整的端到端测试。**
  - 完成一个 M，要求本 M 的所有故事通过，**并且之前所有 M 的故事也都通过**。

### 8.3 持续集成
生成物一致性检查、golangci-lint（含 depguard）、Go 测试（含 Postgres 和架构测试）、TypeScript 类型检查、oxlint、oxfmt 的格式检查、前端构建（M0/P5 加入）、knip（M0 只出报告，M1 起作为门禁）、vitest（M1/P1 接入）、关键词守卫（M1 加入）、Playwright 端到端测试（M0/P6 加入骨架和冒烟故事）。

---

## 9. 分期路线

### 9.1 依赖关系
```
M0 基础骨架 ─┬─→ M2 账户认证 → M3 工作区与项目 → M4 工作项核心 → M5 文件 ─→ ★ Demo 可用
M1 前端瘦身 ─┘                                                      │
                                                  M6 迭代与模块 ←────┘
                                                  M7 协作功能
                                                  M8 开放与发布
```
M0 和 M1 可以同时进行。M2 之后按顺序推进。2027-01-01 追加 [M9 内置 MCP Server 与 OAuth 2.1](M9-mcp-oauth/M9-design.md)，承接 M8 业务代码，独立立项和验收。原图保留启动首版的交付边界，M9 不改变已约定的首版发布条件。

### 9.2 各里程碑

| M | 目录 | 内容 | 完成标志 |
|---|---|---|---|
| M0 | `M0-foundation` | 按第 6 节搭好 Go 项目骨架（bootstrap、platform、模块模板、分环境配置、goose 迁移机制、problem+json、oapi-codegen 生成流程、架构测试）；试点模块 `instance`；Plane 表结构快照；前端代码原样迁入 `web/`、能构建并内嵌进程序；docker compose 开发环境；持续集成；端到端测试骨架。**不建业务表，不接入 River 和 sqlc** | 启动 `nerve` 后健康检查正常，内嵌的前端页面能打开，`GET /api/v0/instance` 可用（冒烟测试）；各项门禁在持续集成中生效。详见 [M0 设计文档](M0-foundation/M0-design.md) |
| M1 | `M1-frontend-trim` | 按第 7.4 节彻底删除不要的功能；Next.js 兼容垫片改为 React Router 原生写法；替换品牌（包括包名改为 `@nerve/*`）；只保留中英文；重新测出 oxlint 警告基线并制定清零计划 | 类型检查和 knip 为零，oxlint 不超过新基线；关键词搜索没有结果；能正常构建（不依赖后端，只做静态验收） |
| M2 | `M2-auth` | 注册、登录、续期、退出、修改密码、PAT、个人资料与偏好、实例配置（在 M0 的 `instance` 上扩展）、管理命令；前端令牌管理器和登录页；**首次接入 River（第一个定时任务：清理过期会话）和 sqlc（第一批查询）** | 本领域的用户故事全部通过端到端测试（含 PAT 对等验收） |
| M3 | `M3-workspace-project` | 工作区、成员、邀请；项目、项目成员、**项目归档**；状态、标签、个人显示设置；**权限框架和权限矩阵** | 同上 |
| M4 | `M4-issue-core` | 工作项增删改查；**列表引擎**（筛选、分组、子分组、排序、游标）；子任务、关联、链接、评论、表情回应、操作动态、搜索、历史版本、草稿；**工作项归档、恢复和自动归档** | 同上（工作量最大，实施时可能再拆分） |
| M5 | `M5-files` | 存储端口（local 和 s3）；附件、编辑器图片、头像、图标、封面 | 同上。**到此 Demo 可用** |
| M6 | `M6-cycles-modules` | 迭代（进度、燃尽图、转移工作项）、模块（链接、成员）；**迭代和模块的归档** | 同上 |
| M7 | `M7-collaboration` | 站内通知（关注、@提及）、需求收集箱、保存的视图和跨项目列表、收藏、最近访问 | 同上 |
| M8 | `M8-open-release` | Webhook、接口调用日志、对外接口文档页；完整的对等验收；Docker 镜像和单个可执行文件的发布；备份文档；内存实测（目标：Go 进程空闲时低于 50 MB） | 同上，并发布 v0 |
| M9 | [M9-mcp-oauth](M9-mcp-oauth/M9-design.md) | 追加专项。外部 Agent 通过浏览器委托连接内置 MCP，共用 UI 与 REST 业务能力，逐目标限制角色、数据和动作 | L1–L27 配对、MCP 独立验收、授权与恢复验证、负责人指定的 P8 自动化验收及收尾全部通过 |

### 9.3 所有 M 通用的完成标准
- 本 M 的后端测试、前端单元测试和端到端用户故事全部通过；之前所有 M 的端到端测试也都通过。
- 本 M 范围内的所有功能都能用 PAT 通过接口完整操作。M9 保持既有业务 REST/PAT 对等。新增的本人委托管理与审批只接受真实登录会话，协议端点按 OAuth 验证，MCP 只收本资源的访问令牌。相应接口版须验证 PAT 不能代批或用作 MCP 凭证，见 [M9 验证策略](M9-mcp-oauth/M9-design.md#9-验证策略)。
- 本 M 涉及的表由本 M 的迁移创建，以 Plane 表结构快照为起点；与 Plane 的差异已登记。
- `api/` 中的接口描述随本 M 一起扩展，先写接口描述，再写代码。
- 架构测试、depguard 和前端静态检查（类型检查、oxlint、knip 为零）全部通过。
- 本 M 不再留有 `open` 的 handoff。
- [差异清单](plane-diff.md)和[前端改动清单](frontend-changes.md)已同步更新。

### 9.4 里程碑进度表

| M | 名称 | 状态 | 设计文档 |
|---|---|---|---|
| M0 | 基础骨架 | 已完成 | [M0-design.md](M0-foundation/M0-design.md) |
| M1 | 前端瘦身 | 已完成 | [M1-design.md](M1-frontend-trim/M1-design.md) |
| M2 | 账户认证 | 已完成 | [M2-design.md](M2-auth/M2-design.md) |
| M3 | 工作区与项目 | 已完成 | [M3-design.md](M3-workspace-project/M3-design.md) |
| M4 | 工作项核心 | 已完成 | [M4-design.md](M4-issue-core/M4-design.md)、[收官证据](M4-issue-core/reviews/closeout-integration.md) |
| M5 | 文件 | 已完成 | [M5-design.md](M5-files/M5-design.md)、[收尾记录](M5-files/reviews/closeout-integration.md) |
| M6 | 迭代与模块 | 已完成 | [M6-design.md](M6-cycles-modules/M6-design.md)、[收尾记录](M6-cycles-modules/reviews/closeout-integration.md) |
| M7 | 协作功能 | 已完成 | [M7-design.md](M7-collaboration/M7-design.md)、[收尾记录](M7-collaboration/reviews/closeout-integration.md) |
| M8 | 开放与发布 | 未开始 | — |
| M9 | 内置 MCP Server 与 OAuth 2.1 委托授权（追加专项） | 已完成 | [M9-design.md](M9-mcp-oauth/M9-design.md) · [阶段进度](M9-mcp-oauth/M9-design.md#14-进度与裁定) · [收尾记录](M9-mcp-oauth/reviews/P8-small-model-trial-review.md) · [合并前复审](M9-mcp-oauth/reviews/P8-small-model-trial-review-r2.md) |

---

## 10. 风险与留待后续确定的事项

| 事项 | 在哪里确定 |
|---|---|
| 列表引擎的复杂度（分组、子分组、多值分组、游标和多种排序的组合）可能超出预期 | M4 设计文档；必要时把 M4 拆成两个 M |
| 操作动态的事件类型和格式：Plane 有 27 种，前端的渲染依赖这些格式 | M4 设计文档，逐一对照 Plane 的实现 |
| 前端对接新接口时，store 和组件的实际改动量 | 各 M 的设计文档中评估；M2 是第一个对接的领域，用它来校准后续的估算：实测和对 M3 以后的含义见 [M2 收尾 spec](M2-auth/specs/closeout.md) 附录 B |
| 通知的生成规则：谁在什么情况下会收到通知 | M7 设计文档，对照 Plane 的 `notification_task` |
| 依赖的版本和成熟度（2026-09-22 已核实，见 M0 设计文档第 1 节）；OpenAPI 3.1 工具链是否可用 | M0/P3 验证；River 在 M2 接入时锁定版本 |
| 各接口的限流数值、各类数据的保留期 | 相关 M 的设计文档 |
| 没有邮件服务时账户如何找回（目前只能由管理员用命令行重置） | 以后接入邮件服务时再议（v0 之后） |
| 调高 argon2 参数（`argon2_memory_kib`、`argon2_iterations`）之后，登录耗时能区分休眠的账户和不存在的邮箱，直到每个账户重新登录一次（M2 设计 §16） | 是否加缓解由负责人以后决定；M8 的 argon2 实测提供数字（[M8 的交接](M8-open-release/handoffs/M2-closeout.md)第 2 节） |
| 泄露的刷新令牌可以派生永不过期的 PAT，影响不以刷新令牌的 30 天为限（M2 设计 §16、8.5） | 恢复步骤已写在 README 的"部署"一节（自助：退出重登后在新会话里修改密码，再撤销不认识的 PAT 并重新核对；管理员：`nerve users reset-password`）。负责人以后可选的产品选项有两个，v0 都不采用（M2 设计 8.5）：创建 PAT 时重新输入密码；或者不允许用 PAT 创建 PAT，同时给 PAT 的有效期设上限（两者要一起做：只限有效期、仍允许无限派生，解决不了问题） |
