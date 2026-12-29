# M8：开放与发布

> 状态：设计起草（2026-12-02）；[预检 re-101](../../reviews/re-101-M8设计预检.md) 结论“修正后可进入实施”，两处严重、十三处重要、十六处次要、五处观察已全部改入（2026-12-02）。负责人 2026-12-02 定了范围（§15 第一条），2026-12-03 定了 §15 A–F（每项都选了推荐）；各阶段依的决定与还要负责人做的事见 §12 的表。P2c 整分支审查之后，负责人 2026-12-07 定了 §15 G（另开 P2d 重做投递的调度）；P2d 的修订（§2 的 K5，§3.3、§3.6、§3.7，§4.1–§4.3，§6.2，§8.8，§9，§10，§12 与 §14 的 P2d 一行，§15 G 的末句）由它的起草 2026-12-07 写入，预检 [re-107](../../reviews/re-107-M8P2d预检.md)（修正后可执行）与复核 [re-108](../../reviews/re-108-M8P2d预检复核.md)（修正后可执行）之后照改；负责人 2026-12-07 又答了 P2d spec §7 的两问（停用的字段与默认时长、投递落后太久的处理，记在 §15 G）。
> 起点：`main@1302cb4312a54ef2eb9f4b2879db96cddbac7f10`（M7 完成，main CI 46443794839 全绿）。
> 设计已合入 main（noff `21d0617a`，2026-12-03），各阶段在各自的分支上推进，根目录保持 main。常规设计、预检、实现、deep-review、`--no-ff` 集成、CI 和归档照 M5–M7 的节奏连续推进；架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。**对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。**

## 1. 目标、范围与输入

M8 是 v0 的最后一个 M（[总体设计 §9.2](../v0-design.md#92-各里程碑)）：Webhook、接口调用日志、对外接口文档页；完整的对等验收；Docker 镜像和单个可执行文件的发布、版本号的来源、备份文档与真实的恢复演练、空闲内存实测（目标：Go 进程空闲时低于 50 MB）；AGPL 合规。完成标志是发布 v0。

范围按负责人 2026-12-02 的决定：“发布必需的做完，其余挪到 v0 之后的清单”。M8 另做交接里所有影响数据正确或安全的项，以及会拖垮 CI 的不稳测试与余量；界面打磨、可访问性、翻译补全、对用户无感的性能与重构不在 M8，逐条写进 v0 之后的清单（每条带验收条件），输入交接照此关闭（§11）。

不做：Webhook 的重投与停用期间到点的投递的补投、工作区管理员看的调用日志、公开写（注册、登录、续期、退出）的调用日志、项目级 Webhook、经出口代理的投递、多个 nerve 进程时按工作区的在途上限、工作区/成员/标签事件、迭代与模块删除时逐项的 `issue.updated`（都进 v0 之后的清单，§11.3）；Webhook 停用的邮件（v0 没有邮件）；`/api/` 下方法不对时答 405（v0 仍答 404，M0-P3）；darwin、windows 的可执行文件。

前置依据：[总体设计](../v0-design.md) §0、§6.6、§8.2、§9.2、§9.3；十份输入交接（§11）。Plane 的行为以只读的 `plane/` 为准，表结构以 `tools/plane-schema/plane-v1.4.2-schema.sql` 为起点。五份调研笔记在设计分支的台账 `.superpowers/sdd/M8-design/research/`（`plane-facts.md`、`server-facts.md`、`release-facts.md`、`web-facts.md`、`handoff-inventory.md`）；下文的 Plane 缺陷编号 D1–D30 指 Plane 调研 §6，交接行的编号（`P3-1`、`M5-06e`、`M7-M8-25.1` 等）指交接普查 §4。

### 1.1 设计起点事实

- **后端**（路径省去 `server/internal/`）：没有 `webhook`、`audit` 模块，也没有它们的契约（`git grep -il webhook -- server api` 为空，交接普查 §6）。领域事件 24 种，都不带资源，在写的事务里同步分发，没有 outbox（`server/internal/bootstrap/events.go:19-30`，服务端调研 §1.1、§1.3）。迭代、模块、项目只发布归档与删除，没有创建、修改的事件（服务端调研 §1.4）。写了动态却不发布事件的连带有三处：迭代转移（`modules/issue/app/cycle_transfer.go:68-75`）、迭代/模块删除时摘下成员关系（`modules/issue/app/membership_events.go:29-38`，在订阅者里）、收集箱除接受之外的分诊（`modules/issue/app/triage_intake.go:59-61`）；删除标签只软删 `issue_labels`，不写动态（`modules/issue/adapter/postgres/queries/cascade.sql:7-14`）。`platform/outbound` 只有 GET、最多跟 5 次重定向、UA 固定（`server/internal/platform/outbound/client.go:86-141`）；`outbound.allow_cidrs` 只许 test（`platform/config/validate.go:80-81`）。River 只有 `default`、`periodic` 两个队列，写死在 `platform/jobs/jobs.go:73`。按路由的中间件链是 requestMeta → deadline → bodyLimit → authenticate → rateLimit → bodyshape（`platform/httpserver/api.go:112-132`）。没有东西提供契约；契约 106 个路径、159 个操作，没有 `servers` 和顶层 `security`（服务端调研 §7）。各模块的 `app/purge.go` 有 8 份，其中 7 份逐字相同（M7-M8-09.1）。最新迁移 `00054`。
- **前端**：Webhook 的页面、store、service 都是 Plane 原样，经 `APIService` 打 Plane 的 `/api/workspaces/{slug}/webhooks/`，nerve 答 404，列表页永远转圈；`webhook.service.ts` 是 `APIService` 最后一个子类（前端调研 §1.1、§7）。调用日志、接口文档在 Plane 与 Nerve 都没有页面（前端调研 §3、§4）。帮助菜单显示 `package.json` 的 `v1.4.2`（`web/apps/web/core/components/global/version-number.tsx:9` 导入、`:15` 显示），只打开仓库首页，不指向运行的提交。页面的 CSP 是 `script-src 'self'` 加内联脚本的哈希，没有 `worker-src`（`server/internal/platform/webui/csp.go:41-43`）。
- **发布**：没有 Dockerfile、发布工作流、标签与发布；仓库已公开、`main` 没有保护（发布调研 §3、§4.2）。`VERSION` 的默认值写在两处（`Makefile:38`、`server/internal/platform/buildinfo/buildinfo.go:9`），不注入提交，没有 `-trimpath`，没有关掉 cgo（发布调研 §1.1、§1.3）。`NERVE_ENV` 默认 dev（发布调研 §2.2）。没有任何内存实测；备份只有 `README.md:151` 一段与 M5-M8-03（发布调研 §5、§6）。
- **CI**（main CI 46443794839，服务端调研 §9）：第 0 路作业 1044/1500 秒（69.6%）；第 1 路 bootstrap 734.4/1200 秒（61.2%）；web 787/1500 秒；e2e 两片 1096、1213/2100 秒。慢 runner 约 1.27 倍，M7 期间第 1 路 bootstrap 在慢 runner 上到过 82.6%（P5b 的最终分支 CI，M7-M8-25）。负责人未定的 CI 与产品项见交接普查 §3.1。
- **对等**：按“任何以编号开头的 Playwright 标题字面量”数（re-101 I1 重数；服务端调研 §8 只数了 `test("…")`，漏了经 `pageFileStory(`、`fileStory(` 包装声明的 21 条、合并编号与模板字符串标题），故事编号 **127** 个（`H2–H4` 按一个算）：两版都有 **87**，只有接口版 **8**（I21、F1、F3、F13–F15、G14、G18），只有页面版 **14**（W9、P9、C4、C10、C12、I22、F16–F18、G19、H20、S6–S8），命令行、任务或未标注的 **18**。各 M 设计 §2 的故事表里另有没有任何 Playwright 标题的编号（F2、G16、G17、H18、H19），不在这 127 个里；K17 的分母见 §12 的 P6。没有检查配对的工具。P6 起草时（2026-12-11，`8439bdcf`）按 K17 的分母重数（[P6 spec](specs/P6-parity.md) §2.4）：分母 138 个（M2–M8 设计“## 2. 用户故事”的表），两版都有 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18（上面漏了 G20、H21 两行收尾，另有 K 的 11 个）；S1–S8 与 C 号有标题而不在分母里（表外 17 个）。P6 之后（`0890b8db`，`node tools/parity.mjs` 在 `make lint-web` 里守住）：两版 108（92 加本段的 16 对：改标签的 W9、G17、H18、F4，补版的 F1、F2、F3、F13、F14、F18、G14、G18、K1、K6、K7、K9），命令行 5、任务 9、纯界面 7、收尾与发布 4、横切的规则 1、之后的阶段 4（K13–K16，`until: "M8/P8"`），共 138；表外 17 个登记来处、不计（[P6 记录](reviews/P6-parity-review.md) §4.2）。
- **Plane 不照搬的缺陷**：任何回答都算送达（D1）、退避不增长（D2）、停用的三处错误与已停用仍投（D3）、投递 id 每次重试都变（D4）、签名不覆盖发出的字节且可重放（D5）、一个字段一次投递（D6）、建后即删整批丢失（D7）、负载带邮箱（D10）、工作区级投递漏出私有项目（D11）、投递记录用 Python repr 与无界回答（D12）、记录不分页无索引（D13）、字段白名单失效与可写死列（D14、D15）、重复地址 409/400 不一致（D16）、密钥自动下载 CSV（D21）、调用日志存请求与回答体（D22–D25）、文档默认关闭（D27）、备份拷活库目录且不含密钥（D28、D29）。

## 2. 用户故事

`K` 是 M8 的故事编号。每条有接口与数据库证据，页面故事另有浏览器证据；PAT 与浏览器登录对等。

| 编号 | 行为及有区分度的拒绝路径 |
|---|---|
| K1 | 工作区管理员（会话或 PAT）建、列、取、改、删 Webhook（地址、五类事件、启用）；建与换密钥的回答只此一次带密钥，之后的读都不带；列与取的回答带所有者与密钥是否可用（§3.4）；成员、访客 403，非成员 404；同工作区规范化之后重复的地址建与改都 409；不许的地址 422、解析不出的 422（§3.5） |
| K2 | 23 种外部事件（§3.1）各投一次到订阅了它、启用着的 Webhook：负载照 §3.2，`data` 是投递时以与读者无关的形状渲染的资源（工作项不带 `is_subscribed`、`sub_issues_count`，项目不带 `member_role`、`sort_order` 与签名的封面地址），已删的只有 `{id, project_id}`（评论另带 `issue_id`）；`changes` 里指向别的资源的只给 id；一个写请求对每个受影响的资源一次投递；写回滚不投；nerve 自己的写 `actor_id` 为空；负载与投递记录里没有邮箱、没有签名地址；所有者没有任何活的会话与 PAT 时照样渲染 |
| K3 | 连带的事件：迭代转移、分诊（接受带 `intake` 的变化）、链接、附件各让工作项发 `issue.updated`；关联让两端各一个、各按自己的项目复核，一次加 N 条关联时请求所在的工作项只一个（§3.1）；迭代/模块删除只发父事件；删标签、移出项目成员、表情、模块链接不投（§3.1 的表） |
| K4 | 请求头与签名：`X-Nerve-Event`、`X-Nerve-Delivery`（重试不变）、`X-Nerve-Signature: t=…,v1=…` 覆盖发出的字节；契约与 README 的测试向量在 Go 与 e2e 的接收端都验得过；篡改正文或时间戳验签失败 |
| K5 | 重试与停用：非 2xx、超时、连不上照 §3.3 的间隔重试 5 次；3xx 不跟随、算失败；被地址规则挡下即终止；一个投递的最后一次尝试失败（或被挡）时，自第一次失败起已过 `webhook.disable_after` 而没有一次成功即停用并显示原因（P2d：按经过的时间）；停用或删除之后，待投的投递在它那条链下一次走到时不发请求即结束（在那之前又启用的，照发）；重新启用清零；一个黑洞或繁忙的接收端只拖它自己（每个 Webhook 一条串行的链），大批到期的积压下、已被认成慢的接收端（几个工作区合起来）至多占 W − 1 个工位，另一个工作区的投递在 §3.3 的上界（几秒）之内送到，许多接收端同一时刻头一次变慢的那一阵除外（几十秒，§3.3）；`webhook.delivery_enabled` 关着时不排、不发 |
| K6 | 可见性（§15 A 选定的 (1)）：所有者读不到的资源与项目里的事件不投、不写记录（§3.6 的判定表）；所有者不再是工作区管理员时 Webhook 停用；非所有者的管理员改它或换密钥即成为所有者，回答与页面都说明；不是私有项目成员的管理员经记录接口、经改地址都拿不到那个项目的内容 |
| K7 | 投递记录：每次真实的请求一行，记下渲染时的所有者；按 Webhook 倒序游标分页，每行（含正文）只给那一行的所有者，其余管理员只看得到 Webhook 的配置与状态；30 天后清除；测试投递（ping）投一次、不重试、不计入连续失败 |
| K8 | 删除：删 Webhook 与删工作区之后不再投递；60 天后物理清理；删除守卫与清理目录照常通过 |
| K9 | 出站：私有、保留、本机、元数据地址都被拒（含 DNS 改指与重定向，含固定拒绝表里的云元数据地址）；按 §15 F 的决定，运维在配置里列出的 CIDR 之内的局域网接收端可达（默认不列），本机接口地址与固定拒绝表仍拒；链接预览不受这个白名单影响 |
| K10 | 接口调用日志：会话与 PAT 的每个通过认证的写请求一行（§3.8 的字段），没有请求与回答体、没有令牌头；自己读自己的（接口与个人设置页）；30 天后清除；看不到的请求（含没有执行者的公开写）照 §3.8 列明 |
| K11 | 接口文档：`GET /api/v0/openapi.json` 不登录可取、带不变的 `ETag`；文档页不登录可开，列出全部操作与 `webhooks:` 的负载，没有第三方请求、没有 CSP 违规、不把令牌存进浏览器；契约带 `servers`、`security`，启用的 lint 规则通过 |
| K12 | Webhook 页面：列表、新建、详情、密钥的显示与复制、换密钥、启用开关、删除、停用原因、所有者与接管的提示、投递记录子页（只列自己的行）、测试投递；被拒的提示、键盘与焦点、换会话与迟到的回答 |
| K13 | 版本与源码：`nerve version`、`GET /instance` 的版本、提交与源码地址；帮助菜单显示版本并链接运行提交的源码（提交不明时链接仓库首页）；各 `package.json` 的许可证字段 |
| K14 | 发布物：两种架构的静态可执行文件只配 Postgres 即可运行，两种架构各在原生的 runner 上冒烟过（§15 B3）；`tar.gz` 带 `LICENSE`、`NOTICE` 与第三方声明，镜像的 `/licenses` 同；镜像以非 root、prod 运行，带健康检查；照 README 从空库经示例 compose 起到登录、建工作区 |
| K15 | 备份与恢复演练：库、文件与密钥备份到新库新目录之后 nerve 以 `webhook.delivery_enabled=false` 起、备份时排着的投递没有发出，核对之后打开、新事件照投；数据读得回（工作项、附件的字节、PAT、Webhook 验签）；换了密钥则列、取即显示密钥不可用、投递停用为 `secret_unavailable`、换密钥后恢复；清理不删仍被引用的对象 |
| K16 | 内存：§8.5 的测法下空闲 `RssAnon` 低于 50 MB（另分记 `VmRSS`、`RssFile`；负责人 2026-12-16 定以 `RssAnon` 判，§15），或数与可选做法交负责人；M2 交接的六项数字 |
| K17 | 对等：分母是各 M 设计 §2 的故事表加 K1–K19；每个编号要么有页面与接口两版、调同一组数据库断言，要么写明理由（允许的类别见 §12 的 P6）；机械检查守住 |
| K18 | 正确性与安全（P5）：自动归档越过失败的项目、表外分组不让版式抛错、邮箱域名一种规则、退出后不跟随别人的 `next_path`、自动保存的两种竞态、§15 D 的三件 |
| K19 | 收尾：没有 `APIService`、`axios`、旧 Webhook 地址与 `copy-hook` 的例外；十份交接关闭；v0 之后的清单写成；文档同步；发布 |

## 3. 业务模型与权限

### 3.1 事件目录与连带

外部事件是 Webhook 自己的契约，不是内部 `shared.Event`（M4 交接 M8-01）：类型名用 Plane 的五类资源，动词是 created、updated、deleted，有归档的另加 archived、unarchived。订阅照 Plane 按五类开关（`project`、`issue`、`cycle`、`module`、`issue_comment`）。

| 外部类型 | 来源（内部事件） | 开关 |
|---|---|---|
| `issue.created`、`.updated`、`.deleted`、`.archived`、`.unarchived` | `issue.*` 同名；`issue.updated` 另由 `issue.relation_*`、`issue.link_*`、`asset.attachment_*` 映射（它们都写动态），并由迭代转移与分诊新发布（下表） | issue |
| `issue_comment.created`、`.updated`、`.deleted` | `issue.comment_*` | issue_comment |
| `cycle.created`、`.updated`、`.deleted`、`.archived`、`.unarchived` | `planning.cycle_*`；created、updated、unarchived 新增 | cycle |
| `module.*`（同上五个） | `planning.module_*`；created、updated（含负责人与成员）、unarchived 新增 | module |
| `project.created`、`.updated`、`.deleted`、`.archived`、`.unarchived` | `project.*`；created、updated、unarchived 新增 | project |
| 不投递 | `issue.reaction_*`（不写动态，Plane 也没有）；`workspace.deleted`（Webhook 随工作区删除）；模块链接的增删改（`Module` 的读不带链接，`data` 不因它而变；模块没有动态）；状态、标签、视图、收藏、偏好、成员的写（不是五类资源，它们没有内部事件） | — |

迭代、模块的成员变化以 `issue.updated` 的 `cycles`、`modules` 变化出现，不另设 Plane 映射了却从不发出的 `cycle_issue`、`module_issue`（D8）。

**一个写请求、一个受影响的工作项、一个 `issue.updated`**（re-101 I2；照代码核过每种映射成 `issue.updated` 的内部事件带什么）：

| 内部事件（发布点） | 实体与变化（代码） | 受影响的工作项与外部事件 |
|---|---|---|
| `issue.updated`（`update_core.go:142`；加子项 `sub_issues.go:156` 每个被移的子项一个） | 实体是工作项；变化来自这次写的动态加 `sort_order` 与新提及（`issue_events.go:58-71`） | 那个工作项一个，带它自己的变化 |
| `issue.relation_added`（`create_relations.go:100`，一条关联一个，循环里逐个 `Publish`）、`issue.relation_removed`（`delete_relation.go:102`，一次一条） | 实体是关联本身，项目取关联行的；变化是 `relation_type`、两端的 id 与 `requested_on`，只有 id（`issue_events.go:95-119`）；动态两端各一行，两端可在不同项目（`create_relations.go:150-170`） | 两端各一个 `issue.updated`，各按自己的项目复核可见，变化是这一端读到的关联（类型按这一端读，另一端只给 id） |
| `issue.link_*`（`link_events.go:11-15`） | 实体是链接；变化是 `url`、`title` 与末尾的 `issue` id | 链接所属的工作项一个 |
| `asset.attachment_*`（`attachment_publication.go:43-56`） | 实体是附件；唯一的变化是 `issue` 的 id，没有文件名与地址 | 附件所属的工作项一个 |
| 迭代转移、分诊（§6.1 新增） | 见下表 | 每个被移的、被分诊的工作项一个 |

一次加 N 条关联今天是 N 次发布，所以照上表请求所在的工作项会收到 N 个。P2a 把 `create_relations.go:98-103` 的循环改为一次 `PublishAll`（事件的形状不变；对逐个处理的订阅者 `PublishAll` 就是逐个发布，`bootstrap/events.go:19-30`；通知的批订阅者把同样的事件一次排进去，`notification/app/fanout_events.go:19-36`，P2a 以测试钉住通知不变）；Webhook 的订阅者是批订阅者，在一次发布之内按受影响的工作项合并：同一个工作项的 `issue.updated` 合成一个，变化按事件的顺序接起来。于是一次加 N 条关联，请求所在的工作项一个、另外 N 个工作项各一个。别的写都是一次请求一个工作项至多一个映射成 `issue.updated` 的事件（上表与 `git grep -n "Events.Publish"` 的全部调用点），合并只在关联上起作用。接受分诊今天的 `issue.updated` 只带状态的变化（`triage_intake.go:94-99`，`intake` 那一行动态先写、不在事件里）：P2a 在这同一个事件里把 `intake` 的变化放在状态之前（与动态的次序一致），不另发第二个。

一个内部事件映射出几个外部事件（关联的两端），就各有自己的外部事件 id：外部事件的 `id` 在排任务时为每个外部事件生成一次（UUIDv7），写进每个 Webhook 的任务参数，同一外部事件投到几个 Webhook 都一样，重试不变。

**原则：一次写了 `issue_activities` 行的改动，就发布 `issue.updated`。** 逐个连带的决定（起草人按原则逐项定，§14）：

| 连带 | 写动态 | 决定 |
|---|---|---|
| 迭代转移 | 是（每个被移的工作项一行 `CycleMoved`） | 发布：每个被移的工作项一个 `issue.updated`（变化 `cycles`），批量发布；通知照旧不通知（迭代的变化不可通知，M7 设计 §3.2） |
| 收集箱的拒绝、暂缓、取消暂缓、标重复 | 是（`field = intake`） | 发布 `issue.updated`（变化 `intake`）；通知的订阅者只认 `updatedFields` 列出的变化（`modules/notification/domain/changes.go:168-171`），P2a 以测试钉住不多发通知 |
| 收集箱的接受 | 是（`intake` 一行，再加状态的一行） | 已发布的 `issue.updated` 加上 `intake` 的变化（上文），不另发 |
| 关联、链接、附件 | 是 | 已有内部事件，Webhook 照上表映射为 `issue.updated`，不加发布点（M5-M8-04）；关联的创建改为一次发布 |
| 自动归档 | 是 | 已发布 `issue.archived`，`actor_id` 为空 |
| 迭代/模块删除摘下成员关系 | 是，但在 issue 的订阅者里 | **例外**：不逐项发布，只投 `cycle.deleted`、`module.deleted`。订阅者不再发布（`membership_events.go:29-38`），批量连带只发父事件是 M4 交接 M8-01 的规则 |
| 删除标签摘下 `issue_labels` | 否 | 不发布；标签事件进 v0 之后的清单（M8-01 的标签一句随之指向那里） |
| 移出项目成员 | 不动工作项 | 不发布；成员事件进 v0 之后的清单 |
| 删除项目、工作区 | — | 只发父事件（M8-01）：投 `project.deleted`，`workspace.deleted` 不投 |

### 3.2 负载

```json
{"id": "<外部事件 id>", "type": "issue.updated", "occurred_at": "…", "workspace_id": "…",
 "actor_id": "…或 null", "data": {…},
 "changes": [{"field": "priority", "old_value": "low", "new_value": "high"},
             {"field": "state", "old_id": "…", "new_id": "…"}]}
```

- `id` 是外部事件 id（§3.1 末段），同一外部事件投到几个 Webhook 都一样；每个投递另有 `X-Nerve-Delivery`（§3.4）。`occurred_at` 是事件的业务时刻。
- **`data` 的形状与读者无关**（re-101 S1）：它是投递时这个资源的快照，以契约 `webhooks:` 里的形状给出，不等于某个读者调读接口得到的回答。逐个核过五类资源的读形状里随读者而变与带签名的字段：

| 资源 | `data` 的形状 | 与读接口的差别及理由 |
|---|---|---|
| 工作项 | `WebhookIssue` = `IssueDetail` 去掉 `is_subscribed`、`sub_issues_count` | `is_subscribed` 是读者自己的订阅（`api/modules/issue.yaml:2207-2210`）；`sub_issues_count` 只数读者看得到的子项。`parent_id` 与 `intake.duplicate_to_id` 给存着的 id，不按读者的可见置空（读接口对只看自己的访客置空）：负载里指向别的资源的一律只给 id（下文）。描述的 HTML 里没有签名地址（issue 模块不签地址） |
| 项目 | `WebhookProject` = `Project` 去掉 `member_role`、`sort_order`、`cover_image_url`、`cover_image_url_expires_at`，留 `cover_image_asset_id`、`cover_builtin_id` | 前两个是读者自己的角色与侧栏位置（`api/modules/project.yaml:914-917`）；后两个是签名的封面地址与到期时刻（`:987-992`），签名地址不得进负载（M5-M8-04） |
| 评论 | `IssueComment`，照读形状 | 核过：表情只带执行者的 id，没有随读者而变或签名的字段 |
| 迭代、模块 | `Cycle`、`Module`，照读形状 | 核过：没有随读者而变或签名的字段 |

  契约里另立 `WebhookIssue`、`WebhookProject` 两个形状（与 `IssueDetail`、`Project` 共有的部分怎样复用由 P2c 的 spec 定）；契约测试钉住五个形状，另一格核负载与 `webhook_logs.request_body` 里没有签名地址（查签名的查询参数）与上表去掉的字段。这偏离总体设计 §6.6 的“`data`：和接口返回一致的资源”（`v0-design.md:515`）：登记进差异清单，P8 同步总体设计，**告知负责人**（§14）。
- **何时读、读者是谁**：在每次尝试时读（Plane 也在投递时读，服务端调研 §1.5）；是否投由所有者在那一刻的可见决定（§3.6 的判定表），`data` 的内容不随所有者而变。资源已删（删除事件，或尝试时已软删），`data` 是 `{"id": …, "project_id": …}`，评论另带 `"issue_id"`（接收端否则不知道它属于谁），项目只有 `{"id": …}`；照样投递（Plane 建后即删会整批丢，D7），可见按软删的行判（§3.6）。
- `changes` 来自事件：一个写请求对一个资源一次投递、带这次写对它的全部变化（D6，§3.1）；字段名与动态的字段一致；不带 HTML（描述的变化只给字段名，全文在 `data` 里）、不带提及；只改了 `sort_order` 的写不投（没有动态，与通知同一做法）。**指向别的资源的变化只给 `old_id`、`new_id`**，不给名字与编号（状态、标签、负责人、父项、迭代、模块、关联的另一端、重复的目标）：名字与编号是那个资源的内容，所有者未必读得到（M7 预检 I3 改掉的同一类事，`re-81-M7设计预检.md:20`）；接收端要名字就以自己的凭据去读。资源自己的标量字段（名称、优先级、日期、收集箱的状态）给 `old_value`、`new_value`。逐类型的变化清单由 P2a 的 spec 定。
- 账户只出现 id，不带邮箱（D10）；P2c 核对 `data` 与 `changes` 里没有邮箱。
- **次序与新旧**：不保证投递的次序（§3.3）。README 写：`changes` 按 `occurred_at` 排、同一时刻按外部事件 `id`（UUIDv7）；`data` 是发送那一刻的快照，较早的事件晚到时带的是更新的快照，以 `data.updated_at` 比新旧（re-101 m4）。同一个投递 id 的各次尝试 `data` 可能不同（每次重读）。

### 3.3 投递、重试与停用

- **投递在写的事务里落成待投的行**（P2d，§15 G；P2c 是每个投递一个 River 任务）：订阅者 `webhook_enqueue_deliveries`（`HandleAll`）把一次发布的事件映射为外部事件（§3.1 的合并），没有外部类型或没有要投的变化就什么都不做；否则以一次带索引的查询读这个工作区启用着的 Webhook（同 P2c，不加锁），对每个外部事件、每个订阅了那一类的 Webhook 插一行进待投表 `webhook_deliveries`（§4.2，一条批量插入），再把这些 Webhook 记进这个写事务要开链的集合，提交之前一次为其中还没有链的开链（下面“每个 Webhook 一条串行的链”；插行时外键的检查对每个被插的 Webhook 行取 `FOR KEY SHARE` 直到写提交，链的栅栏靠它）。行只带投递 id（新的 UUIDv7）、外部事件 id、外部类型、时刻、执行者、资源的类与 id 和变化，不带 HTML，不带项目（项目由渲染端口读，P2c spec R4）。写回滚则行与开链的任务一同消失；表里的行就是持久的记录，不需要 outbox（总体设计 §6.3 第 3 条）。映射是 `domain` 里的纯函数，查询只此一条；订阅者出错即回滚整个写是既有的做法，所以它在每一个写的路上都要便宜：一格测试钉住“这个工作区没有启用的 Webhook 时只一次索引探查”（re-101 o1，§10 的写入基准）。P2c 把 nerve 自己的写排在优先级 4，P2d 去掉：同一个 Webhook 的投递先进先出，系统事件只排在它那个 Webhook 自己的投递之间，饿不住别的 Webhook。
- **总开关**：配置 `webhook.delivery_enabled`（默认 true）。关着时订阅者不插待投的行；已有的待投行由排干任务与补链任务删掉，不读资源、不发、不写记录、不计失败（P2d）；测试投递答 409 `webhook.delivery_disabled`。用途是恢复出来的库（演练、预发、排查）：备份那一刻排着的投递在 `webhook_deliveries` 里，恢复出的实例若照常起，会以同一把密钥签名送到生产的接收端（re-101 I9）。README 的恢复一段写定：先以它关着起，核对之后再打开（§8.4）。
- **专用队列**：新队列 `webhook`，worker 数 `jobs.webhook_workers`（起草人提议默认 5）。慢的接收端只占这个队列，不挤通知与分批删除的 `default`（服务端调研 §3）。任务的 `Timeout` 显式给出。P2d 之后这个队列里只有排干任务 `webhook.drain`，每个有到期投递的 Webhook 至多一个（下一条）。
- **每个 Webhook 一条串行的链**（re-101 I8；P2d，§15 G 选定的 C，取代 P2c 的进程内按 Webhook 限流与 snooze 的退避；预检 re-107 之后）：River 0.47 的开源版没有按键的并发上限，同一队列严格按 `priority, scheduled_at, id` 取任务、两次取之间至少 `FetchCooldown` 100 毫秒，队列不满时做完的任务要等插入的通知或约 1 秒的轮询才再取（re-107 I1）；P2c 每个投递一个任务、取不到位即逐个取出再 snooze，所以一处到期的积压拖住之后所有的投递（P2c 阶段记录 §4.7、§7 第 6 条）。P2d：待投的投递是表里的行；`webhooks.chain_id` 非空即这个 Webhook 有一条链，River 里有一个带着这个令牌的排干任务 `webhook.drain`（参数是 Webhook、工作区与令牌）。任务每次被取到先以令牌报到（写 `chain_beat_at`；令牌不符即结束，什么也不做），再取在途位，然后在一个 2 秒的时间片里一行接一行地做头一行（待投的 ping，否则最早到期的，§3.7）的一次尝试；片用完或一次尝试用了 1 秒以上即 `JobSnooze(0)` 回到队尾，与别的链按 `scheduled_at` 轮转（失败而快的尝试只给那一行排下一次的时刻，链接着做下一行，re-108 I2）；没有到期的行即收尾。于是 River 里到期的任务数以“有到期投递的 Webhook 数”为界，一个忙的或坏的 Webhook 的积压只排在它自己的链里；webhook 队列单设 200 毫秒的轮询（River 默认 1 秒；P2d spec R3 的主控裁定），一条链独自排干时一个周期约 2.3 秒（2 秒的片加约 0.25 秒的再取，约 89% 的时间在投），每个 Webhook 的吞吐由接收端定（接收端每次 20 毫秒约每秒 32 个，200 毫秒约每秒 4 个；P2d 的组合测试量的），不被轮询封成每秒一个。**链的不变式**：有待投行的 Webhook 要么有链（`chain_id` 非空），要么没有链而 `wake_at` 不晚于它最早的一行的到期时刻；有链而 `chain_beat_at` 早于两分钟（租约）的，由补链换令牌重开。开链只在写的事务（提交之前一次：这个事务各次发布涉及的 Webhook 并成一个集合，经平台的提交前钩子，在它做完别的之后取锁，P2d spec R17）、ping 的事务与补链任务里，以一条按 id 次序取行锁、`WHERE chain_id IS NULL` 的 UPDATE 发令牌并排一个任务，两个同时开的由行锁排开；收尾只在持当前令牌的排干任务里，先取这个 Webhook 行的 `FOR UPDATE`，再看一次有没有 ping 或到期的行——插行的写都由外键的检查以 `FOR KEY SHARE`（ping 以 `FOR UPDATE`）锁着这一行直到提交，收尾要等它们提交，之后的那一次读看得见它们的行；订阅者先插行、后开链（两个方向各有确定性的守卫）。River 的唯一任务挡不住这个窗口（`UniqueOpts.ByState` 必含 `running`）。没有到期的行、只有等重试的行时链结束并记 `wake_at`；周期任务 `webhook.relink`（`periodic` 队列，`webhook.relink_interval`，起草人提议 10 秒，test 1 秒）为 `wake_at` 已到的开链、为租约过期的换令牌重开：排干任务崩溃、被取消、被丢弃或被手工删掉，几分钟之内由补链接上，旧任务见令牌不符即自己结束；令牌在报到、选头与记录三处核，只有进程停顿或墙钟前跳过租约时，旧链在途的那一次与新链的头一次会各发一次（同一个 `X-Nerve-Delivery`，投递本来是至少一次，re-108 m1）。一行反复让一步出错（确定性的错）时错记在这一行上，10 次即放弃这个投递：结束它，记一行 ERROR 日志，链接着走；这一轮已经判定所有者读得到才出错的，同一个事务里另写一行投递记录（`error_kind` 是 `internal`，§3.7，2026-12-28 起；以前都不留记录）。这行记录写不进去时：这一轮没有发出请求的，放弃不算完成，照样记错、隔一分钟再试这一步，至多再试三次，第 13 次错仍写不进去才只留 ERROR 日志地结束它；请求已经发出去的不再试，只留 ERROR 日志地结束，接收端至多收到 10 次（P2d spec R12）。**在途上限**（进程内，W = `jobs.webhook_workers`，不加配置键）：每个工作区至多 c = max(1, W − 1) 条链在途；“慢”的链（只按耗时判：它在本进程里最近 10 分钟内有过一次用了 1 秒以上的尝试；快的失败不算，快的成功也不清，re-108 I1、I2）全实例合起来至多 max(1, W − 1) 条、每个工作区至多 max(1, c − 1) 条：已被认成慢的链合起来至多占 W − 1 个工位，一个工作区慢的 Webhook 也给它自己健康的留一个位；一个接收端头一次慢的尝试仍可用任何空着的工位（它在那一次之后才被认成慢），许多接收端同一时刻变慢时别的工作区会一次性地等十几秒到几十秒，慢链之间不排队、等多久随条数增长（P2d spec R5），运维可调大 `jobs.webhook_workers`。取不到位的：按工作区的上限 snooze 1 秒，慢链的上限 snooze 30 秒（各加至多 20% 的抖动）。另一个工作区一次新的投递至多多等约“一个轮询间隔 + 排在前面被拒的链数 × 0.1 秒 ÷ 空着的工位 + 排在前面健康的链各一个片（约 2.3 秒）÷ 空着的工位”（链都已被认定之后）：默认值下一个工作区的 20 个死接收端同时到期的一阵至多约 1.1 秒，两个工作区各 20 个一阵至多约 3.8 秒，五个各 20 个一阵至多约 9.8 秒，稳态更少（webhook 队列的轮询 200 毫秒之后各少约 0.9 秒，P2d spec R5）。按 Webhook 的串行由链本身给出，链在库里，多个进程时也成立；在途上限才按进程数放大（v0 不支持多副本，§11.3）。测试：大批积压下、几个工作区的慢链被认定之后另一个工作区的投递在 3 秒之内送到，快而部分失败的接收端照它的吞吐，链不断、令牌接上丢掉的任务（两条连接的确定性测试与组合测试），繁忙时按时间停用，各有让它失败的变异（P2d spec 的“性质与变异”）。
- **每次尝试（排干任务的一步）分三段，请求期间不持事务与连接**（re-101 m6；通知的任务是在一个持锁的事务里做完的，`v0-design.md:509-510`，这里不照搬）：① 一个短事务（READ COMMITTED，会写停用）：读 Webhook 与这条链的头一行（Webhook 已删或停用则这条链的行都结束、这一类已关掉则这一行结束，不发请求；停用着的照发 ping，§3.7）；所有者已不是工作区的有效管理员则停用（原因 `owner_not_admin`）、解不开密钥则停用（`secret_unavailable`），随即结束这一行（ping）或这条链停用之后的行，每一步必有进展（P2d spec §2.7，re-107 I2）；提交。随后在模块的只读快照（`ReadTx`，REPEATABLE READ、READ ONLY，与读接口同一隔离）里按 §3.6 的判定表以①读到的所有者判定可见并渲染 `data`（不投则结束）：渲染的几次读看同一个快照，①已提交、两者先后各用一条连接，不同时占两条（P2c spec R6、R10，预检 re-106 m6）。② 事务之外：序列化一次、签名、经 `outbound` POST（至多 10 秒）。③ 一个短事务：写一行投递记录，结束或改期这一行，计失败或清零（P2d）；记录归①读到、渲染所用的所有者，不再读 Webhook 行，POST 在途时被接管也归他（re-106 I1）。Plane 的发送从不复核 `is_active`（D3），这里每次都复核。P2c 的测试钉住请求期间不占连接（连接池默认 10 条，`server/configs/config.yaml:27`；§8.8）。
- **成功只认 2xx**：其余状态（含 3xx，重定向不跟随）、超时、连不上都算失败并重试；被地址规则挡下（`ErrBlocked`）这一行当次结束、不再重试，与别的失败一样计一次（P2d）。
- **重试**：每个投递至多尝试 1 + `webhook.retry_delays` 的个数次（默认 6），失败之后这一行的 `next_attempt_at` 推后配置的那一个间隔（P2d；P2c 由 River 的 `NextRetry` 给出），用尽即这一行结束（放弃，记录留着）。起草人提议默认 1 分、5 分、30 分、2 小时、6 小时，各加减 10% 的抖动，合计约 8 小时 36 分，覆盖接收端一次部署或一个晚上的故障（River 默认曲线合计 979 秒，约 16.3 分钟，服务端调研 §3）。test 配置全部 1 秒。
- **自动停用（按经过的时间，P2d）**：任一次真实请求失败（非 2xx、超时、连不上、被挡；ping 不算），`consecutive_failures` 加一，`failing_since` 为空则记这一刻（业务时钟）；只在一个投递的最后一次尝试失败或被挡时判窗口：这一刻距 `failing_since` 已到 `webhook.disable_after` 而仍启用，即在同一条 UPDATE 里停用，原因 `failures`（re-107 I5：每个投递照间隔重试 5 次，稀疏的 Webhook 不会被两次相隔一天的失败停掉；死的接收端至多晚一个重试的总长停用）；任一次成功（ping 除外）清零两者（不为零时才写）。默认 24 小时（test 10 分钟，2026-12-29 前是 1 分钟：短于放弃一个自己反复出错的投递的 5 分多钟，走不到那一行记录），契约与页面有只读的 `failing_since`，`consecutive_failures` 是连续失败的请求数（负责人 2026-12-07 定，§15 G）。理由：P2c 的“连续 10 个投递用尽”在繁忙时封不住（P2c 阶段记录 §4.7 的探针）；按时间判与到达的快慢无关；24 小时长过重试的总长 8 小时 36 分。页面能说的是“自 … 起没有成功过，已失败 n 次”，不是倒计时。死的 Webhook 在停用之前积下的行至多“到达速度 ×（`disable_after` + 重试的总长）”；投递落后太久即停用：链的头一行一次没试过（`attempts = 0`）、它落后已过 `disable_after`，即停用、原因 `backlog`，这个 Webhook 的待投行随之结束（负责人 2026-12-07 定，§15 G）；落后从 max(`occurred_at`, 本进程起来的时刻) 起算，nerve 自己停着的时间不算（re-108 m9）。Plane 一次用尽即停用、每个在途投递各发一封邮件（D3、D17），这里不发邮件，状态显示在页面上。
- **已知限制**（写进发布说明）：停用或删除之后，这个 Webhook 的待投行在它的链下一次走到时全部结束、不发，这些事件永久丢失（v0 没有重投，§3.7）；在那之前又启用的照发；在途上限与慢的标记是进程内的；慢链的上限只管已被认成慢的链：许多接收端同一时刻头一次变慢的那一阵别的工作区一次性地等十几秒到几十秒，标记过期的死链每 10 分钟各再试一次，慢链之间不排队、等多久随条数增长；认定之后许多慢的 Webhook 同时到期的一阵里别的工作区每条多等约 0.1 秒，许多忙而健康的链排在前面时每条多等约一个片（P2d spec R5）；到期的链多到约 300 条以上同时忙时，一轮超过租约，收回让轮转不再公平（P2d spec R12）；一步反复出错 10 次的投递被放弃、不再试，投递记录里有一行说它；在判定所有者读得到之前就出错的没有这一行，只有 ERROR 日志（§3.7）；开链在写的提交之前一次，同一个 Webhook 的别的写在开链处只等它提交前的那一小段（几毫秒；每次发布当场开链时，一次发布许多事件的长事务会让别的写等它余下的循环、还会与另一个写成环，P2d 的 T8 改为提交之前，P2d spec R17）；投递是“至少一次”——进程在请求发出之后、记录写入之前崩溃，那条链至多约两分钟后由补链换令牌重开、那一行再发一次，记录可能少一行；进程停顿或墙钟前跳过租约时一次尝试可能新旧两条链各发一次；接收端以 `X-Nerve-Delivery` 去重。
- **次序**：同一个 Webhook 的首次尝试按排入的次序，重试按到期的时刻插在其间（P2d）；不同 Webhook 之间不保证（Plane 都不保证）；接收端以 `X-Nerve-Delivery` 去重，按 §3.2 的规则排序与比新旧，README 写明。

### 3.4 请求头、签名与密钥

- 请求头：`Content-Type: application/json`；`User-Agent: Nerve-Webhook/<版本>`；`X-Nerve-Event: <外部类型>`；`X-Nerve-Delivery: <投递 id>`，重试不变（D4）；`X-Nerve-Signature: t=<unix 秒>,v1=<十六进制>`，`v1` 是以密钥对 `"<t>.<正文字节>"` 的 HMAC-SHA256，正文就是发出的那份字节（D5）。README 给出验签的做法，并建议接收端拒绝 `t` 与当前相差 5 分钟以上的请求（防重放）。
- **签名的细节**（re-101 m1）：HMAC 的密钥是整个密钥字符串（含 `nrv_whs_` 前缀）的 ASCII 字节，即管理员复制到的那一串，不解码；`v1` 是小写十六进制；`t` 取运行时钟，每次尝试重取并重签（每次尝试的正文也重读，§3.2）；以后加新的方案时在同一个头里以逗号并列（`t=…,v1=…,v2=…`），接收端忽略不认识的方案。契约 `webhooks:` 的说明与 README 给一组固定的测试向量（密钥、`t`、正文、期望的 `v1`），Go 的单测与 `e2e/fixtures/webhook.ts` 都用它。
- 密钥：`nrv_whs_` 加 32 字节随机数的 base64url，不带填充（起草人：前缀与 `nrv_pat_` 同一做法，便于密钥扫描）。只在建与换密钥的回答里出现一次，之后的读都不带。换密钥立即生效，没有重叠期；排着的重试按发送时的密钥签名（Plane 同样如此，D5 第三点；密钥多半因泄漏才换，登记进差异清单，re-101 o3）。网页只显示、复制，不自动下载 CSV（D21）。
- **保管**（re-101 m2）：identity 经 bootstrap 给 webhook 的是一个**封存器**（封、解、当前密钥的指纹），不是密钥的字节——现有的派生刻意不让密钥字节出包（`server/internal/modules/identity/adapter/signing/mac.go:22-30`）。封存：AES-256-GCM，密钥由实例的签名密钥以 HKDF 派生（info `nerve webhook-secret aead v1`，与刷新令牌、邀请、文件的 MAC 同一条派生路径，`mac.go:16,36`，发布调研 §5），12 字节随机 nonce，以 Webhook 的 id 作附加数据（两行的密文互换解不开），密文以一个版本字节开头；行里另存派生密钥的指纹。列与取的回答按指纹比出 `secret_available`（只读、不写），页面据此显示“密钥不可用”，不必等一次投递；投递时解不开则停用为 `secret_unavailable`；管理员换密钥即恢复。dev、test 的签名密钥是临时的，进程重启之后全部 Webhook 都要换密钥（README 写明）。
- **对备份的后果**：签名密钥从此是 Webhook 的数据所必需的。只恢复库而没有同一把密钥，全部 Webhook 显示密钥不可用、停用到各自换密钥为止；README 的换密钥一节（`README.md:157-164`）加上这一条。

### 3.5 出站与 SSRF

- 投递经 `platform/outbound`，加一种 POST 用法，不另建 `http.Client`（M4 交接 M8-02）：沿用同一套地址规则、全部 DNS 候选的检查、固定 IP 拨号（IPv6 与 IPv4 的候选交错着试，2026-12-27）、TLS 与错误分类；不跟随重定向（3xx 作为回答交回）；整次调用 10 秒；回答体只留前 4 KiB、超出不算错；UA 与请求头由调用方给。`Proxy` 仍为空：需要出口代理的部署不能投递，写进发布说明的已知限制（v0 之后的清单一行）。
- 地址：只许 http、https，不带凭据与 zone，端口为数字（`outbound/client.go:143-166`），不长于 1024 字符（D16 的长度）。建与改时校验语法并解析：每个候选都要被允许，否则 422 `webhook.url_not_allowed`（文字不说明原因）；解析不出（没有这个域名、解析超时）答 422 `webhook.url_unresolvable`，好让管理员看出是拼错了。主机名的末段是数字的（`0177.0.0.1`、`127.1`、`2130706433`、`0x7f000001`）也答 `webhook.url_not_allowed`，不去解析：各系统把它读成不同的地址，四段十进制的 IPv4 照收（2026-12-27）。每次投递在拨号时再检一次（DNS 改指）。
- 唯一与规范化（re-101 m5 ④）：存规范化之后的地址——协议与主机名小写、去掉默认端口（http 的 80、https 的 443）、路径与查询串原样；唯一性按规范化之后的串比。
- **固定拒绝表**（re-101 m5 ②）：元数据地址不都在链路本地段。`outbound` 加一张任何白名单都越不过的表：链路本地段（`169.254.0.0/16`、`fe80::/10`）、阿里云 `100.100.100.200/32`、AWS `fd00:ec2::254/128` 与 EKS Pod Identity 的 `fd00:ec2::23/128`、GCP 纯 IPv6 实例的 `fd20:ce::254/128`、Azure `168.63.129.16/32`（公网段，今天链接预览也够得到）、已废弃的 IPv4 兼容段 `::/96`（`::` 与 `::1` 之外，今天 `[::7f00:1]` 过得了策略；后三项是 P2b 预检 re-105 m1、o9 之后主控 2026-12-06 加的，盖住它们的白名单如 `fd00::/8` 同样越不过）、RFC 2765 的 IPv4 转换段 `::ffff:0:0:0/96`（与 `::/96` 同类，策略不解开它内嵌的 IPv4；P2b 整分支审查观察 1 之后主控 2026-12-06 加，共九项）。表对链接预览与 Webhook 两个实例都生效：链接预览因此多拒这几个地址，是安全上的收紧，不放宽它的规则。
- **局域网接收端**（§15 F 选定的 (1)）：只为 Webhook 开、默认关着（空）、只收 CIDR、写进 README。运维在配置里列出可达的网段 `webhook.allow_cidrs`（只在配置文件或环境变量，没有界面）；prod 也可设（`outbound.allow_cidrs` 仍只许 test，链接预览照 M4 交接“生产不能配置为绕过规则”，`handoffs/M4-closeout.md:40`）。落在其中的地址越过特殊地址段的规则，但越不过固定拒绝表与本机接口地址的拒绝（re-101 m5 ①：今天命中白名单的地址连本机接口地址也一并越过，`server/internal/platform/outbound/policy.go:36-54`；Webhook 的实例改为仍拒本机接口地址，除非配置的前缀恰是那一个地址的 `/32` 或 `/128`）。配置校验拒绝 `0.0.0.0/0`、`::/0` 与含固定拒绝表任何地址的前缀。只收 CIDR，不收主机名（起草人，§14）：主机名的白名单信的是 DNS 此刻的回答。

### 3.6 管理、可见性与删除

- **谁管**：工作区管理员，会话与 PAT 一样（账户不区分使用者，总体设计 §0.2；Plane 只许会话）。
- **所有者**（§15 A 选定的 (1)）：`owner_id`，建它的管理员。只投所有者在投递那一刻读得到的资源的事件，每次尝试按读权限复核（通知的先例，M7 设计 §3.3），判定照下表。所有者不再是工作区的有效管理员（降级、离开、被停用）时 Webhook 停用。
- **非所有者的写即接管**（re-101 S2 ②）：工作区管理员不能自己加入看不到的私有项目（`server/internal/modules/project/app/join_project.go:30`，`v0-design.md:480`），所以若别的管理员能改地址或换密钥而所有者不变，他就能把所有者看得到的事件引到自己那里。规则：非所有者的管理员对它做任何改动——`PATCH` 的任一字段（地址、五类开关、启用）、换密钥——调用者即成为所有者，之后按他的可见投递；在途的投递本来就按尝试时的所有者复核。删除与测试投递不转移（删了不再投；测试投递不带资源）。回答里的 `owner_id` 即调用者；页面在非所有者打开编辑、换密钥、启用之前写明“保存后你成为这个 Webhook 的所有者，之后按你看得到的项目投递，之前的投递记录你看不到”，保存后再提示一次。
- **状态**：`is_active` 与停用原因（`failures`、`owner_not_admin`、`secret_unavailable`，P2d 加 `backlog`（投递落后太久，§3.3）；手动关掉时原因为空），页面显示。重新启用清零连续失败、`failing_since`（P2d，§3.3）与原因。
- **唯一**：同一工作区未删除的 Webhook 地址（规范化之后，§3.5）不重复；建与改都答 409 `webhook.url_taken`（Plane 建答 409、改答 400，D16）。
- **删除**：删 Webhook 是软删，排着的投递在下一次尝试时看到已删即结束。删工作区时，Webhook 模块的订阅者在删除的事务里软删这个工作区的 Webhook（一条 UPDATE，行数小）。60 天后物理清理（§4.3）。

**投递时的判定表**（re-101 I3；每次尝试以所有者当时的授权判定；“只看自己的”指所有者在那个项目里是不看全部工作项的访客，工作区管理员也可能是，`server/internal/shared/authorize.go:42-47`）：

| 项目 | 资源 | 判定 |
|---|---|---|
| 已删（软删或已清理） | 任何 | 不投，结束，不写记录。项目的删除只投 `project.deleted`，接收端由它得知其下的全部资源已删 |
| 在，所有者读不到 | 任何 | 不投，结束，不写记录 |
| 在，所有者读得到 | 在 | 所有者按读规则读得到（只看自己的：他建的工作项及其评论；迭代、模块照各自的读规则）则投，`data` 照 §3.2 渲染；读不到则不投 |
| 在，所有者读得到 | 已软删（60 天内行还在） | 按软删的行判可见（只看自己的：行的创建者是他；评论按它所属的工作项的行），读得到则投，`data` 为 `{id, project_id}`（评论另带 `issue_id`）；读不到则不投 |
| 在，所有者读得到 | 已物理清理 | 不投 |

- `project.deleted`：按删除前所有者读得到这个项目判定（成员，或公开项目里工作区的有效成员；不是“有效成员”这一个条件），`data` 为 `{id}`；读法由 P2c 的 spec 定（project 给 webhook 的端口，§6.3）。
- 判定表之外，负载的另两条边界在 §3.2：`data` 的形状与读者无关；`changes` 里指向别的资源的只给 id。
- 负例（§9 列入）：① 只看自己的所有者：他读不到的工作项被改了又删，两次都不投、不写记录；② 指向别的资源的变化（父项、关联另一端在所有者读不到的项目里）只有 id、没有名字与编号，另一端的 `issue.updated` 不投；③ 项目删除时在途的事件不投、不写记录，`project.deleted` 对删除前读得到它的所有者照投（含不是成员的公开项目）。各有一个让它失败的变异。
- **投递记录的后果**（S2 ①）：记录的请求体是以所有者的可见渲染的，所以每行记下渲染时的所有者，只给那个账户读（§3.7）；已删的工作项的正文会在它的所有者能读的记录里留到保留期满（至多 30 天）。

**A 的另两项未选**（负责人 2026-12-03，§15 A）：
- (2) 照 Plane 投工作区里的全部项目：未选。
- (3) 项目级的 Webhook：未选，留在 v0 之后的清单（§11.3）。

### 3.7 投递记录与测试投递

- 每次真实发出的请求写一行 `webhook_logs`（JSON 与真实状态，D12）：投递 id、外部事件 id、外部类型、第几次、**渲染时的所有者**、地址、请求头、请求体（至多 64 KiB，另记是否截断）、回答状态或错误类（超时、连不上、被挡）、回答体前 4 KiB、耗时。结束而没发请求的尝试（已删、停用、读不到、总开关关着）不写：写了会让管理员看到所有者读不到的项目里发生过事件。数字是起草人的提议。
- **放弃的投递，判定读得到之后才写一行**（2026-12-28 起，迁移 00069）：nerve 自己的一步在一个投递上反复出错而放弃它时（§3.3），看最后出错的那一轮：这一轮已经判定所有者读得到这个资源（§3.6；测试投递没有资源，算读得到），之后的渲染、发送、记录才出错的，写一行；在判定之前就出错的，和判定为读不到、只是没能结束的，不写，只留 ERROR 日志，与上一条同一个理由。这一行的 `error_kind` 是 `internal`，`given_up_after` 是试过的次数，没有请求头、请求体为空、没有回答；归这一轮判定的那个所有者；说得出外部类型与事件 id，不说关于哪个资源。页面上写“试了 N 次，不再试”与“Nerve 没能完成”，点开说原因在服务器的日志里、按投递 id 查。请求已经发出去、记录写不进而放弃的也是这一行，所以不说“没能发出”。
- `GET /webhooks/{webhook_id}/deliveries`：倒序游标分页（D13）。**每行（含请求与回答的正文）只给那一行记下的所有者读**（re-101 S2 ②）：调用者只看得到 `owner_id` 是自己的行；别的工作区管理员看得到这个 Webhook 的配置与状态（停用原因、连续失败数），看不到这些行。接管之后，新的所有者只看得到自己接管之后的行。负例与变异：不是私有项目 P 成员的管理员乙，经这个接口拿不到所有者甲渲染出的 P 的工作项；去掉按所有者的筛选的变异让它失败。保留 30 天（`webhook.log_retention`，Plane 14 天）。
- 测试投递 `POST /webhooks/{webhook_id}/ping`：答 202，投一个类型为 `webhook.ping`、`data` 为 `{webhook_id}` 的投递；只尝试一次、不计入连续失败；排在这个 Webhook 的链的最前、不排在积压后面，每个 Webhook 至多一个待投的 ping，再测答同一个投递 id（P2d spec R10）；接收端不回答时它照样算慢链，反复点测试不多占工位；停用着的 Webhook 也可以测；总开关关着时答 409（§3.3）。重投（redeliver）进 v0 之后的清单。

### 3.8 接口调用日志（`audit`）

- **挂点**：一个按路由的中间件，紧接在 rateLimit 之后（`api.go:129-137` 的 `inOrder`），所以 bodyshape 的 400 也记；`API.Middlewares` 的顺序测试核对（M2 交接 §1）。
- **记什么**：通过认证的写请求（POST、PUT、PATCH、DELETE），会话与 PAT 一样：方法、路由模式（`r.Pattern`）、路径（不含查询串）、状态、耗时、执行者 id、凭据种类（会话或 PAT）与 PAT 的 id、客户端 IP（`RequestMetaFrom`，按 `server.trusted_proxies` 取，不信第一跳 `X-Forwarded-For`，D24）、UA（至多 512 字符）、请求 id。
- **不记什么**：请求体与回答体（登录与改密码的密码、刷新令牌、新 PAT 的值都在体里），除 UA 与 `X-Request-Id` 之外的任何请求头（令牌头因此不会入库）。Plane 存两种体、只遮三个头（D22）。
- **写法**：审计模块里一个进程内的写入器：有界缓冲（起草人提议上限 1 万条，按需增长、不预分配，re-101 m9 ④），每秒或满 500 条批量写一次（sqlc 的 `unnest` 批量插入）；批量写失败重试一次，再失败则丢弃这一批并计数；缓冲满则丢弃并计数；两种丢弃合起来至多每分钟一条 WARN（停机时有丢弃另记一条，P3a 预检 re-109 o8）。停机时在 HTTP 排空之后、连接池关闭之前写完（`bootstrap/app.go` 的 `run`：HTTP 排空之后先停写入器、再停 River，`close` 最后关连接池；[P3a spec](specs/P3a-api-call-log.md) R6）。进程崩溃至多丢一秒，不与业务写同一事务。
- **看不到的请求**（已知限制，写进发布说明与差异清单）：在认证或平台限流处结束的 401 与 429（在它之前就结束；处理器自己答的 401——凭据在请求中途失效——与模块自己的限流答的 429——改密码——在挂点之内，照记，P3a 预检 re-109 I3）；路径参数格式错的 400（生成的包装先答）；未知的 `/api/` 路径；原始文件传输（`TransferMiddleware`，不经这条链）；没有执行者的公开写（注册、登录、续期、退出）；崩溃丢的至多一秒与上面两种丢弃（re-101 m7 ②）。
- **公开写不记**（re-101 m7 ①）：M2 交接认可的只有 401 与 429 看不到（`handoffs/M2-closeout.md:17`），不记注册、登录、续期、退出超出了它，是对总体设计 §6.6“记录所有写请求”（`v0-design.md:522`）的偏离：登记进差异清单，P8 同步总体设计，**告知负责人**（§14）。由处理器在登录、退出成功之后补上执行者再记，进 v0 之后的清单。
- **谁读**：每个人读自己的：`GET /me/api-calls`（游标分页）与个人设置“开发者”下、API 令牌旁的一页。工作区管理员看的视图进 v0 之后的清单：路径不带工作区（如 `/issues/{id}`），记下工作区要逐请求查归属。保留 30 天（`audit.retention`）。
- **部署文档写明**（re-101 m7 ③④）：每个账户的写请求连同 IP 与 UA 存 30 天；网页自己的写（最近访问、偏好、自动保存）每人每天会有很多行，P3a 以 e2e 的一个典型会话数出每人每小时的行数，给出“活跃账户数 × 天 × 30”的增长估计，照 M7-M8-01.1 的写法进 README；负责人 2026-12-08 定网页自己的写照记（§15 H），README 另写每个凭据一天的上界。

### 3.9 对外接口文档

- **契约的文件**：`GET /api/v0/openapi.json`，公开。字节由 `make gen` 把打包后的 `api/dist/openapi.yaml` 转成 JSON，写进 `server/internal/platform/apidoc/openapi.json`，入库、由 `make gen-check` 守住、`go:embed` 嵌入，所以单纯 `go build` 也带着它（网页则不然，发布调研 §1.2）。用 JSON：渲染器原生读它，浏览器里不必带 YAML 解析器（起草人）。它是 instance 模块契约里的一个公开操作，字节由 bootstrap 从 `platform/apidoc` 交给它（今天 `/api/` 下只有契约里的路由，其余答兜底的 404，服务端调研 §7）。文件约几百 KB、不压缩，回答带一个由内容得出、不变的 `ETag`，条件请求答 304（re-101 m8 ⑤）；回答带 `Cache-Control: no-cache`，浏览器存一份、每次重验，是 `/api/` 一律 `no-store` 的特意例外（负责人 2026-12-09，§15 I）。
- **契约补齐**（M0-P3）：`servers: [{url: "/"}]`——相对地址，即提供这份文件的实例本身（路径都以 `/api/v0` 开头，`api/openapi.yaml:37-38`），不需要配置；顶层 `security` 默认 `bearer`，逐操作的写法保留。`info.license` 今天已是 `AGPL-3.0-only`（`api/openapi.yaml:13-15`），不用补。`redocly lint` 的规则在 P3b 逐条跑出命中数再定启用哪些，启用的进 `make gen-check`。
- **`webhooks:` 根的可用性**（re-101 m8 ③）：OpenAPI 3.1 的 `webhooks:` 根对 oapi-codegen、kin-openapi（`apitest`）与 redocly 是否可用没有核过；P2b 的第一个 Task 以一个最小的 `webhooks:` 条目跑通三个工具（生成、契约测试、lint 与打包），不行就退到 `components` 里的形状加 `x-webhooks` 扩展，文档页照退法显示。P2b 的 T2 已核（[P2b 记录](reviews/P2b-webhook-management-review.md) §4.1）：`webhooks:` 只写在根 `api/openapi.yaml`、负载的形状放模块的 `components`，五个工具都过，不退；P3b 的 lint 与文档页照它（P3b spec §2.5、§2.3）。
- **文档页**：网页的 `/api-docs`，不登录可开，单独的懒加载块；渲染器从 npm 打进构建，不用 CDN（M2 交接 §4）；在现有 CSP 不改的前提下工作——`worker-src` 未设、回落到 `script-src 'self'`，所以以 `blob:` 起 worker 的搜索会被挡（前端调研 §4）。渲染器在 P3b 自己的第一个 Task（T3；T1、T2 是 P3a 交来的）以证据选（候选 Redoc、Swagger UI、Scalar、RapiDoc；三个引擎里八条全过的只有 RapiDoc 15.0.0，选定它，负责人 2026-12-09 接受它打包在自己产物里的 Lit，[P3b 记录](reviews/P3b-api-docs-review.md) §4.2），出口条件（re-101 m8 ①②）：CSP 违规 0、第三方请求 0、文档页的块 gzip 之后不超过 600 KiB（起草人的数）、全部操作与 `webhooks:` 的负载可见、键盘可用、“试用”关掉或不把令牌存进浏览器、许可证与 AGPL 相容（并入 §8.6 的第三方声明）。四个都不过，则写一个最小的自写页面（列操作、参数、形状与负载），CSP 不放宽。帮助菜单加“API 文档”。
- 方法不对仍答 404（P3-2 进 v0 之后的清单）。契约测试不再把契约的默认值写回请求（M7-M8-06.1，P3b）：文档公开的默认值要由服务端自己兑现。

### 3.10 权限

新的动作在 `access/domain/rules.go`。

| 动作 | 级别 | 角色 | 用例的相对规则 |
|---|---|---|---|
| `webhook.read`（列、取、投递记录） | 工作区 | 管理员 | 投递记录只列 `owner_id` 是调用者的行（§3.7） |
| `webhook.write`（建、改、删、换密钥、测试投递） | 工作区 | 管理员 | 非所有者的改与换密钥使调用者成为所有者（§3.6）；删与测试投递不转移 |
| 投递时的可见 | 项目与资源 | 所有者的读权限 | 每次尝试按 §3.6 的判定表复核（§15 A） |
| `GET /me/api-calls` | 账户 | — | 只读自己的；契约标签 `audit` 照 `identity` 列入矩阵的豁免（账户级，`permission_matrix_exempt_test.go` 的 `matrixExempt`，P3a 由 `permission_matrix_test.go` 拆出） |
| `GET /api/v0/openapi.json`、文档页 | 公开 | — | 不要令牌 |

看不到的一律 404，看得到但没权限 403。Webhook 的矩阵行放在新文件 `permission_matrix_webhook_test.go`；审计模块没有动作，进 `actionlessModules`（`bootstrap/actions_test.go:37-49`）。

## 4. 数据、模块归属与删除图

### 4.1 模块归属

- **`webhook`**（新模块，总体设计 §6.2 已预留）：`webhooks`、`webhook_logs`、`webhook_deliveries` 三张表；事件到外部类型的映射（纯规则，在 `domain`）；投递的订阅者、排干任务 `webhook.drain` 与补链的周期任务 `webhook.relink`、按工作区的在途限流器（P2d）；管理与投递记录的接口。资源的渲染、所有者的角色与可见、密钥的封存都经端口（§6.3）。
- **`audit`**（新模块，同上）：`api_activity_logs` 一张表、写入器、读自己的接口。中间件在 `platform/httpserver`，它声明的写入端口由审计模块实现。

### 4.2 表（迁移从 `00055` 起，`<v>_<模块>_<表>.sql`）

| 表 | 模块 | 要点 |
|---|---|---|
| `webhooks` | webhook | `workspace_id`（`CASCADE`）、`url varchar(1024)`（规范化之后，§3.5）、`secret_ciphertext bytea`、`secret_key_id`（派生密钥的指纹）、`owner_id`（`CASCADE`，账户从不物理删除）、五个事件开关、`is_active`、`disabled_reason` CHECK 四值（P2d 加 `backlog`）或空、`consecutive_failures`、P2d 的 `failing_since`、`chain_id`（链的令牌，非空即有链）、`chain_beat_at`（链最后一次报到）、`wake_at`（§3.3 的按时间停用与链；`(wake_at) WHERE wake_at IS NOT NULL`、`(chain_id) WHERE chain_id IS NOT NULL` 两个部分索引供补链；`chain_beat_at` 不进索引，报到可以是 HOT）、审计列与 `deleted_at`；部分唯一 `(workspace_id, url) WHERE deleted_at IS NULL`；部分索引 `(workspace_id) WHERE is_active AND deleted_at IS NULL` 供事务里的查询；`owner_id` 是会连带的外键，照惯例另有不带条件的索引（`server/migrations/sql/00054_navigation_user_recent_visits.sql:43-45`，re-101 m14）。删去 Plane 的明文 `secret_key`、`is_internal`、`version`（D15） |
| `webhook_logs` | webhook | `webhook_id`（`CASCADE`）、`owner_id`（渲染时的所有者，§3.7；`CASCADE`，带不带条件的索引）、`delivery_id`、`event_id`（外部事件 id）、`event_type`、`attempt`、`request_url`、`request_headers jsonb`、`request_body`、`request_truncated`、`response_status`、`error_kind` CHECK、`given_up_after`（放弃的投递才有，与没有请求头两头绑住，00069）、`response_body`、`duration_ms`、`created_at`；索引 `(webhook_id, owner_id, created_at DESC, id DESC)` 供按所有者的列表、`(created_at)` 供保留期的清除。删去 Plane 的 `workspace_id`（经 Webhook 归属）、`request_method`（恒为 POST）、`response_headers`、`retry_count`（改为 `attempt`）、`deleted_at` |
| `webhook_deliveries`（P2d） | webhook | 待投的投递，一行一个：`id`（投递 id，即 `X-Nerve-Delivery`）、`webhook_id`（`CASCADE`）、`event_id`、`event_type`、`occurred_at`、`actor_id`（空即 nerve 自己的写）、`resource_kind`、`resource_id`、`changes jsonb`、`ping`、`attempts`（已做的尝试数）、`errors`（一步在这一行上出错的次数，P2d spec R12）、`next_attempt_at`（运行时钟）；索引 `(webhook_id, ping DESC, next_attempt_at, id)` 供排干选头，部分唯一 `(webhook_id) WHERE ping`（每个 Webhook 至多一个待投的 ping）；没有 `workspace_id`、`deleted_at` 与审计列：行在投到、放弃或链把它结束时删去，经 Webhook 归属。Plane 没有这张表（每个投递一个 Celery 任务） |
| `api_activity_logs` | audit | `actor_id`、`credential_kind` CHECK（session、pat）、`api_token_id`（PAT 时必有，不是外键：记录比令牌活得长）、`method`、`route`、`path`、`status`、`duration_ms`、`ip inet`、`user_agent`、`request_id`、`created_at`；没有外键与工作区；索引 `(actor_id, created_at DESC, id DESC)`、`(created_at)` 与按令牌筛的部分索引 `(actor_id, api_token_id, created_at DESC, id DESC) WHERE api_token_id IS NOT NULL`（P3a 预检 re-109 m10）。删去 Plane 的 `token_identifier`、`query_params`、`headers`、`body`、`response_body`（D22、D23） |

每条指向 `workspaces`、`webhooks` 的外键有不带条件的索引；运行时授权逐表加进 `deploy/runtime-grants.sql`；plane-diff 逐表登记（第四节的两行改写）。

### 4.3 删除图、清理与保留期

- **删工作区**：`webhooks` 是 `workspaces` 的下级，按删除守卫（`bootstrap/workspace_deletion_test.go:25-41`，从 `pg_constraint` 读每条指向 `workspaces` 的外键）在 `seedWorkspace` 里种一行，由 Webhook 的订阅者在删除的事务里软删；不加豁免。`webhook_logs` 只指向 `webhooks`、没有 `workspace_id` 与 `deleted_at`（§4.2），经 `webhooks` 挂在 `workspaces` 下：删工作区时它不盖章，随 Webhook 的 60 天清理连带；守卫的 `keysTo` 对它认一条窄的例外——恰是 `webhook_logs.webhook_id → webhooks`（`ON DELETE CASCADE`）与 `webhooks.workspace_id → workspaces` 两条外键时，从未盖章的表里去掉它、不进盖章的键，端点不对、多一条外键或另一条路即失败（P2c spec §2.7、R15，`TestKeysRequireExactWebhookLogEndpoints` 六格）。P2d 的 `webhook_deliveries` 同样只指向 `webhooks`、没有 `workspace_id` 与 `deleted_at`，例外照同一条规则扩到恰好这两张表（P2d spec R15）；删工作区之后它的行由链在下一次走到时结束（Webhook 已软删），余下的随 60 天清理连带。
- **60 天清理**：`webhooks` 有 `deleted_at`，恰有一个清理者；`TestPurgeCatalogCoversTablesAndIncomingKeys` 的表数由 37 改为 38（`bootstrap/purge_catalog_test.go:154`）。清理用 P2a 先抽出的共用分页器（§12 P2a 第一件，M6-M8-02、M7-M8-09.1）：今天七份逐字相同的 `app/purge.go`，不加第八份（起草人，§14）。到期的 Webhook 被物理删除时，它残留的记录与待投的行随外键连带删除。
- **30 天保留**：一个周期任务 `cleanup.expire_logs`（`periodic` 队列，起草人提议每小时、每批至多 1000 行、带运行预算；间隔、批量与预算都是配置 `cleanup.expire_logs_interval`、`cleanup.expire_logs_batch`、`cleanup.expire_logs_budget`，re-101 m14），经两个模块的端口分批硬删 `webhook_logs`、`api_activity_logs` 中早于保留期的行；分批锁用 `MATERIALIZED` 的 CTE（M7-M8-05 的教训用在新代码上）。test 配置间隔 2 秒。`all_periodic_jobs_test.go` 的清单加它，并补上漏掉的 `asset.cleanup`（M5-06d）。

## 5. 接口

一个模块一个文件：`api/modules/webhook.yaml`、`api/modules/audit.yaml`；文档的文件进 `api/modules/instance.yaml`。

| 接口 | 说明 |
|---|---|
| `GET /workspaces/{slug}/webhooks`、`POST /workspaces/{slug}/webhooks` | 列表集合型、不分页（每个工作区几个）；建答 201，回答多一个只此一次的 `secret`；每项带 `owner_id` 与 `secret_available`（§3.4） |
| `GET /webhooks/{webhook_id}`、`PATCH /webhooks/{webhook_id}`、`DELETE /webhooks/{webhook_id}` | 改只收 `url`、`is_active`、五个开关；非所有者改则回答的 `owner_id` 是调用者（§3.6）；删 204 |
| `POST /webhooks/{webhook_id}/regenerate-secret` | 200，回答带新的 `secret`；非所有者换则同上接管 |
| `POST /webhooks/{webhook_id}/ping` | 202；总开关关着 409 `webhook.delivery_disabled` |
| `GET /webhooks/{webhook_id}/deliveries` | 游标分页，只列调用者是所有者的行（§3.7） |
| `GET /me/api-calls` | 自己的调用，游标分页，可按 `api_token_id` 筛 |
| `GET /openapi.json`（即 `/api/v0/openapi.json`） | 公开，`security: []` |
| `GET /instance` 加 `source_url` | 运行版本的源码地址（§8.6） |

错误按 RFC 9457 与模块前缀，每个操作写明 `x-problem-codes`，新码进 `error-messages.ts` 与两份 `errors.json`。新码至少有 `webhook.not_found`、`webhook.url_taken`（409）、`webhook.url_not_allowed`、`webhook.url_unresolvable`（422，带模块码的问题）、`webhook.delivery_disabled`（409）；P 段的 spec 定全集。外部事件的负载在契约里以 OpenAPI 3.1 的 `webhooks:` 根描述，`data` 用 §3.2 的形状（前端的 `schema.gen.ts` 今天在这一项是空，前端调研 §9；三个工具不认它时的退法见 §3.9），文档页随之显示。

## 6. 跨模块协作、事件与任务

### 6.1 新的发布点（P2a）

- planning：`planning.cycle_created`、`_updated`、`_unarchived`，`planning.module_created`、`_updated`、`_unarchived`；变化照各自的字段，模块的负责人与成员算在 `_updated` 里。迭代进度的冻结（系统写的派生数据）不发布；模块链接的增删改不算 `module.updated`（§3.1 的“不投递”一行）。
- project：`project.created`、`project.updated`、`project.unarchived`。状态、标签、视图、成员的写不发布。
- issue：迭代转移在它的事务里以一次 `PublishAll` 发布每个被移的工作项一个 `issue.updated`；分诊（接受之外）发布 `issue.updated`；接受的那个 `issue.updated` 加 `intake` 的变化；关联的创建由逐个 `Publish` 改为一次 `PublishAll`（§3.1）。
- 只加事件与变化，不改已有事件的形状（接受的一条照 §3.1：`intake` 在前，状态的位置后移一位）；事件形状的测试同改；通知、导航、资产现有的订阅者不因新事件、新变化与关联的一次发布多做事，各以测试钉住；P2a 测 M4 的写入基准前后（M7/P1b 的先例）。

### 6.2 订阅者与任务

- `webhook_enqueue_deliveries`（§3.3）与 `webhook_forget_deleted_workspace`（§4.3），注册在现有订阅者之后。
- 任务：`webhook.drain`（`webhook` 队列，P2d 取代 P2c 的 `webhook.deliver`、`webhook.ping`）；`webhook.relink`、`cleanup.expire_logs`（`periodic`）。都各有 worker、显式 `Timeout`。

### 6.3 端口

- issue、planning、project 各导出一个渲染端口，**是不带凭据的读，与本模块的读用例并列实现，不经过读用例**（re-101 S1）：读用例要调用者的凭据锁（`getProject` 先取凭据锁，`server/internal/modules/project/app/get_project.go:48` → `image_read_locks.go:33`，没有有效的会话或 PAT 即 401，`server/internal/modules/identity/provide.go:36-46`），投递任务里的所有者没有凭据。端口的输入是读者的账户 id 与资源 id，只按角色与可见判定（`shared.Authorizer` 的授权读，§3.6 的判定表，含软删的行），不取凭据锁、不签地址；答 §3.2 形状的 JSON（用本模块 `adapter/http` 的映射与生成类型），或“已删（附 `project_id` 等判定用的事实）”“读不到”“不存在”。Webhook 模块只依赖自己声明的 `Renderer` 小接口，不 import 别的模块（总体设计 §6.3 第 2 条）。两条读路可能走散：组合测试以权限矩阵的读者逐格比对“渲染得出”与“读接口 200”，并比对两者共有的字段相同。测试另钉：所有者的全部会话与 PAT 都撤销之后，投递照样渲染得出。
- 两段构造下可行（re-101 o2）：排任务的订阅者只依赖连接池（`Provide` 阶段），投递的 worker 依赖各模块 `New` 之后的渲染端口。
- 所有者是否仍是工作区的有效管理员：以 `shared.Authorizer` 判他对这个工作区的 `webhook.write`（同一张规则表），不另开端口。project 给 webhook：项目删除前某账户是否读得到它（`project.deleted` 的判定，§3.6）。
- identity 经 bootstrap 给 webhook：一个封存器（封、解、当前密钥的指纹），不给密钥的字节（§3.4）。
- platform 给 audit：中间件只声明一个写入端口 `CallRecorder`（交出的 `Call` 只有平台自己知道的各项，没有体与头），审计模块实现它、自己从 ctx 读 `shared.Actor`（审计模块本来就依赖 shared），不另设“从 ctx 读执行者”的小接口（P3a 起草时修订，P3a spec R1；总体设计 §6.3 第 6 条：platform 仍不依赖 shared）。
- 所有端口由 bootstrap 适配；跨模块的 SQL 联表一律不做。

### 6.4 平台的改动

- `platform/jobs`：队列由配置给出（`default`、`periodic`、`webhook`），不再写死两个（`jobs.go:73`）。
- `platform/outbound`：POST 用法、按实例的允许网段、两个实例共用的固定拒绝表、Webhook 的实例命中白名单也拒本机接口地址（§3.5）；Webhook 用同一类型的第二个实例，白名单与链接预览的那个各自独立。
- `platform/httpserver`：审计中间件的位置、端口与顺序测试（§3.8）。
- `platform/apidoc`（新）：嵌入的契约文件，经 bootstrap 交给 instance 模块的 `openapi.json` 操作。
- `cmd/nerve`：`nerve healthcheck` 子命令（§8.2），不构造服务与任务（`archtest` 的 `TestCommandsComposeNoServerAndNoJobs`）。

## 7. 前端

- **Webhook 页面（P4）**：服务、store、类型改写到生成的客户端与 v0 §7.7 的形状（会话分代、`useSessionSWR`、`Reconciled`、`oneAtATime`、地址只从路由），删去手写的 `IWebhook` 与 `TWebhookEventTypes`、router store 的 `webhookId`、密钥的 CSV（`web-hooks/utils.ts`）。事件的选择照五类开关重写。详情页以 Webhook 的 id 给子树 key（M3 交接 §2）；投递记录是详情页的子路由 `…/settings/webhooks/:webhookId/deliveries`，由 `/settings/webhooks` 的门守着（前端调研 §2），只列调用者是所有者的行，不是所有者时写明“投递记录只给所有者看”。页面显示所有者、停用原因、密钥不可用、测试投递按钮；非所有者编辑、换密钥、启用之前与之后都写明接管（§3.6）。交接里这一领域的各条照做：`errorMessageKey`、`useCopyText`（删 `copy-hook` 的例外）、`useRouteWorkspace`、`t()`、`FieldError` 与 `aria-invalid`、一个字段一种规则的地址框、`ModalTitle`（M3 交接 §1、§4）。
- **删除的连带（P4）**：`webhook.service.ts` 改写之后，`APIService`（`web/apps/web/core/services/api.service.ts`）、`core/lib/api-request-url.ts` 与它的测试、`axios` 依赖都成死码，一并删除；以 `APIService.prototype` 当探针的两个测试帮手改写（前端调研 §7）。关键词：加 `old-webhook-urls`（锚在 `/api/workspaces/`，带命中与不命中的样例，`old-favorite-urls` 的先例）；`workspace-address-route` 的文件表加入改写后的三个文件，先把 `currentWorkspace` 这个名字改掉（M3 交接 §1；P4 实施时三个里的 `secret-key.tsx` 随改写删去，文件表照实加了改写之后读地址的工作区的 8 个文件）；`copy-hook` 的例外删除。P4 另加一条 `old-api-client`，挡 `APIService`、带引号的 `axios`、两个地址函数与裸的 `XMLHttpRequest` 回来（P4 spec R5）。
- **调用日志页（P4）**：个人设置“开发者”一组加 `api-calls` 一页，挨着 API 令牌（类型联合、`PROFILE_SETTINGS`、页面表、图标与导航测试，前端调研 §5）。
- **文档页（P3b）**：`/api-docs`，不经登录的包装层；帮助菜单加“API 文档”；`api-docs` 进工作区地址的保留名单（`[app]` 段，`navigation.test.ts` 核顶层路由段都在其内；负责人 2026-12-09，§15 I）。
- **版本（P7a）与源码（P7c）**：帮助菜单的版本改读 `GET /instance` 的 `version`、`commit`，显示“Nerve v0.1.0（`abc1234`）”，`version-number.tsx` 不再导入 `package.json`（P7a）；再读 `source_url` 给“源代码”入口（P7c）。帮助菜单的按钮套按钮（M3-17）不在 M8，只加项、不改它的结构。
- 中英文同一提交加键；改到的文件 oxlint 为零（Webhook 两条警告随改写清掉，前端调研 §9）；这一领域的死成员随改写消失（M1-1）。

## 8. 发布

### 8.1 版本与构建

- **唯一来源**：发布的版本取自标签：`v0.1.0` 即 `VERSION=0.1.0`。默认值只留 `Makefile` 一处（`VERSION ?= 0.1.0-dev`）；`buildinfo` 不再写版本的默认值，没有注入时报 `unknown`。CI 注入 `0.0.0-ci.<运行编号>` 的检测照旧（M0-P6）。
- **校验与引用**：`VERSION` 在 Makefile 里按语义化版本校验，`-ldflags` 与 `NERVE_VERSION` 都加引号（P7a 之前的 `Makefile:39,150,166`）。P7a 的做法：`VERSION`、`COMMIT` 导出给 shell，`check-version`（`build`、`dist`、`image` 的第一个前置）只读 `"$$VERSION"`、`"$$COMMIT"` 校验，值里带 `$` 的在读 `Makefile` 时就停（[P7a spec](specs/P7a-release.md) §2.3）。
- **提交**：`-X …buildinfo.commit=$(COMMIT)` 注入，没有 `.git` 的构建也能报出提交；没有注入时回落到 Go 的 VCS 印记。
- **静态**：`CGO_ENABLED=0 go build -trimpath`；起草人另加 `-s -w`（栈追踪不受影响）。目标 linux/amd64、linux/arm64。发布物一律经 `make dist`：它先跑 `make build`（一次前端构建、嵌入），再以同一条 `go build` 的写法交叉编译两种架构，不会出现不带网页的程序（发布调研 §8.3；P7a spec §2.3、§2.8）。不宣称可复现：没有“同一提交构建两次摘要相同”的验收，不用这个词（re-101 m15）。
- **发布物**（re-101 I12）：每种架构一个 `nerve_<版本>_linux_<架构>.tar.gz`，里面是程序、`LICENSE`、`NOTICE` 与第三方声明（§8.6），另有 `SHA256SUMS`；不发裸的程序。镜像里同样三份放在 `/licenses`。
- 来自 Plane 的 `package.json`（P7a 之前 12 个是 `1.4.2` 与 `"license": "AGPL-3.0"`，`git grep`；M1 收尾时是 13 个）的 `version` 改为 `0.0.0`（私有、从不发布，网页不再读它；P7a 已改，帮助菜单读 `/instance`）、`license` 改为 `AGPL-3.0-only`（M1-3，P7c）（B5-2）。

### 8.2 镜像与示例部署

- **镜像**：多架构，基于 `distroless/static` 的 nonroot 版本并按摘要固定（P7a：`gcr.io/distroless/static-debian13:nonroot` 按索引摘要，当时 distroless 最新的 Debian 是 13；它自带 CA 证书与 tzdata，P7a 以 `t8-files` 核实；`outbound` 依赖系统根证书，发布调研 §1.3）。镜像里不编译：`make dist` 出两种架构的程序，`make image ARCH=<架构>` 以 `dist/` 为构建上下文（不是仓库根）、Dockerfile 只把对应的那个拷进去、没有 `RUN`，所以构建不从 Docker Hub 拉任何镜像、另一种架构也不需模拟；构建器自带的来源证明与 SBOM 关掉（`--provenance=false --sbom=false`，正式的来源证明在发布作业里）。以 `USER 65532:65532` 运行。`ENV NERVE_ENV=prod`（M2 交接 §3）、`NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files`（目录以 `COPY --chown` 预建、属 nonroot）；`EXPOSE 8080`；`ENTRYPOINT ["/nerve"]`、`CMD ["serve"]`；`HEALTHCHECK` 跑 `nerve healthcheck`：按生效的配置向本机的 `/readyz` 发一次请求，200 退出 0（distroless 没有 curl，发布调研 §2.4）。
- **示例 compose**（`deploy/compose.yaml`）：`db`（PostgreSQL 18，按摘要固定——P7a 是 `postgres:18.7`，UTF-8 locale，PG18 的数据路径，卷；口令取 `NERVE_DB_PASSWORD`、不写死，不对外开端口，`restart: unless-stopped`；2026-12-25 起：超级用户是镜像默认的 `postgres`，口令随机、不留，角色与库 `nerve` 由内联的 `configs` 建；健康检查真的以 nerve 进 nerve 库查一句，不再是 `pg_isready`，初始化失败过的库因此不会冒充健康；三个服务的日志各至多 50 MB；2026-12-27 起 `migrate` 与 `nerve` 的根文件系统只读、去掉全部 capability、`no-new-privileges`，`deploy/smoke.sh` 照同样的三样跑镜像；默认镜像的标签由守卫 D4 与 Makefile 的 `VERSION ?=` 核对）→ `migrate`（同一镜像跑一次 `migrate up`，prod 不自动迁移；镜像的健康检查探的是 `serve`，对它关掉）→ `nerve`（等 `migrate` 成功结束；文件卷；签名密钥以 compose 的 `secrets:` 只读挂入，源是同目录的 `./nerve-jwt.pem`；端口默认只绑 `127.0.0.1`；`stop_grace_period` 不短于 45 秒，停机最坏约 41 秒——HTTP 20、调用日志 5、任务 10+1、连接池 5，M2 交接 §3、[P3a spec](specs/P3a-api-call-log.md) R6）。镜像以 nonroot（uid 65532）运行，而 README 让密钥文件 `chmod 600`（“运维”的“签名密钥”，今 `README.md:378-387`），挂进去会读不了：README 与 compose 的注释写明挂入前 `chown 65532:65532` 并保持 `600`（re-101 m15；compose 的注释 P7a 已写；README 的安装第 2 步是 P7b 的，今 `README.md:161-166`：先 `chmod 600`、再 `sudo chown 65532:65532`，反过来不是 root 的人 `chmod` 得 `Operation not permitted`，P7b 复核 re-122 重要 2）。镜像与 compose 里按摘要固定的基础镜像与 Postgres 怎样更新写进 README（§8.7 的固定与更新）。
- **单文件部署**：README 给 linux 下的步骤与一个 systemd 单元的样例（起草人）。
- **支持的 PostgreSQL**：只写 18（实测 18.6，P7a 的示例 compose 与冒烟按摘要用 18.7；起草人，发布调研 §8.1 第 8 条）。

### 8.3 部署文档（README）

README“部署”一节由规则清单改为安装、升级、备份与恢复三段步骤与一张配置参考，现有的规则留作“运维”（P7b 起草时照 §13 的“安装、升级、备份三段”写定，[P7b spec](specs/P7b-deploy.md) R1）：

- **安装**：生成签名密钥 → compose 或单文件起库与迁移 → `nerve users create` 建第一个账户 → 登录、建工作区（F18 的路径，M5-M8-01）。写明：PostgreSQL 18、UTF-8 locale、`pg_trgm` 不需要超级用户、迁移与服务分用两个角色时的授权（M4-03、M2-3）；存储只宣称本地与已实测的 SeaweedFS 4.52（M5-M8-01）；反向代理负责 HTTPS 与压缩、`server.trusted_proxies`；Webhook 的出站与 `webhook.allow_cidrs`（按 §15 F）、网络层的出口约束（M4-02）；只支持一个 nerve 进程连一个库（§3.3 的在途上限以它为前提）；通知表不设保留期与它的增长估计（M7-M8-01.1，照 Plane 维持）；调用日志存每个账户写请求的 IP 与 UA 30 天与它的增长估计（§3.8）；dev、test 的签名密钥是临时的（§3.4）。
- **配置参考**：`server/configs/config.yaml` 就是全部配置项与默认值的清单（总体设计 §6.8）；README 给环境变量的命名与核对“启动日志的生效配置”一法，写明 `cleanup.*` 与 `files.cleanup_budget` 的命名（不改名，M5-M8-02）。README 另有一张按节的键表（不抄默认值）；结构体、`config.yaml`、启动日志与这张表逐项相同由机械检查守（Go 的 `server/configs/reference_test.go` 与 `make lint-web` 的 `tools/deploy-docs.mjs`，P7b spec §2.3、§2.4）。
- **升级**：先备份 → 停 → 换程序或镜像 → `migrate up` → 启动 → 刷新开着的网页（旧页面的脚本块已不在新程序里，M5-06f 留在 v0 之后）。不支持降级，回退靠恢复备份：goose 自己看不出库比程序新（发布调研 §2.1），nerve 比两边最高的迁移，库更高时 `serve`、`migrate up`、`migrate down`、`users`、`workspaces` 都拒绝、什么也不写，`migrate status` 多印一行，`/readyz` 不就绪，错误里写明怎么办；启动时没核成的记一条 WARN（2026-12-25 起）。`prod` 档的 `migrate down` 不带 `--destroy-data` 就拒绝，错误里写明会连数据撤掉哪一个迁移、该恢复备份（负责人 2026-12-27 定）。

### 8.4 备份与恢复演练

- **备份三样**：`pg_dump -Fc` 的库（分用角色时另存 `pg_dumpall --globals-only`）；文件根目录或 S3 前缀；签名密钥文件。顺序先库后文件：对象只由行决定、确认后不可改写，库之后拷的文件覆盖库里引用的全部对象（发布调研 §8.2）。备份不能依赖 S3 的版本（M5-M8-03）。
- **恢复**：新库、新目录或新前缀（恢复出的实例不能指向生产的根目录或前缀，否则清理会删掉生产的文件），同一把密钥。**先以 `webhook.delivery_enabled=false` 起**（re-101 I9）：备份那一刻排着的投递与之后的每一次写，否则都会以有效的签名送到生产的接收端；核对数据、需要时改掉或停用指向生产的 Webhook，再打开。接替生产的恢复也照这个次序，核对之后打开（P7b：关着起来时，备份那一刻排着的投递在当选 River leader 之后的第一次补链全部丢弃、打开也不补投；备份那一刻在跑的 River 任务恢复出来仍是 `running`，同名的周期任务至多晚约一小时才再排，清理只会少删；README 与发布说明写明）。
- **自动演练**（P7b 建、P8 在发布候选上跑，不进默认 CI）：一个 e2e 配置 `test:release-drill`：真程序、真 Postgres 18 容器、本地文件；经接口造数据（工作区、项目、带附件与图片的工作项、PAT、带接收端的 Webhook）→ 让接收端暂不回答、留一个排着的重试 → 容器里 `pg_dump` → 拷文件与密钥 → 新库 `pg_restore`、新目录 → nerve 以 `webhook.delivery_enabled=false` 起 → 原库里排着的投递没有发出（接收端没收到、没有新的记录行），写一次也不排任务 → 经接口读回（工作项、附件的字节、PAT 可用）→ 打开总开关重启 → 新事件照投、测试投递验签通过 → 跑一次清理，仍被引用的对象都在；反例：换一把密钥起 → 列、取即显示密钥不可用、投递停用为 `secret_unavailable`、换密钥后恢复。另核 M2-3：停一次库再恢复，River 的定时任务恢复运行；分用两个角色时 `/readyz` 200、`river_job` 有完成的清理、`REINDEX INDEX CONCURRENTLY river_job_pkey` 以服务角色成功。M4-03 的 locale、中英文搜索、`jit`、`plan_cache_mode` 两条真实连接读回也在这里。（P7b：演练的 Postgres 照 compose 按摘要、同一初始化参数，原与新两个服务器、两个角色；三条——部署核对、备份与恢复、换了密钥——原件写进 `NERVE_DRILL_EVIDENCE`；“暂不回答”以接收端答 503 造；恢复出的库在 nerve 起之前先核排着的那一行在；清理的一格把恢复出的对象的存入时刻拨回 25 小时——本地存储给清理的是每个对象 `meta.json` 的 `stored_at`，不是文件的修改时刻；停库那一次不到一秒、River 没有丢掉 leader，租约过期之后的重新当选没有测；连接参数从库外读不到，以 Go 的一格核库与角色级的设置盖不住（`pg_settings.source` 对照）；README 里示例 compose 的备份与恢复另由 `test:release-compose` 的一条逐字照着跑（`--volumes-from`，命令里不写卷名；README 部署一节每个代码块有测试照跑或标明没人跑，`make lint-web` 核）；程序与镜像经 `NERVE_RELEASE_PROGRAM`、`NERVE_RELEASE_IMAGE` 给，P8 在 Linux runner 上以发布物把 compose 的三条与演练各跑通至少一次（负责人 2026-12-13；三条都要，主控按 P7b 复核 re-122 定）；P7b spec §2.3、§2.8–§2.11、R13、R14。）

### 8.5 内存实测

- **测法**（P7c 的 spec 定细节）：linux 容器里跑发布镜像（prod 配置）；预热：一次登录（一次 argon2）、取一遍 `index.html` 与构建里的全部资源、调首页、工作项列表与详情、通知页背后的读；然后空闲，在 60、180、600 秒各取一次 nerve 进程的 `VmRSS`、`RssAnon`、`RssFile`（宿主上 `/proc/<pid>/status`）与容器 cgroup 的 `memory.current`（re-101 m9 ①②：取一遍构建里的全部资源会把约 15 MB 内嵌文件的页算进 `RssFile`，与 argon2 无关；60 秒时那一次登录的约 19 MiB 多半还没被强制 GC 收走、也没还给系统）。Go 堆的数取 `GODEBUG=gctrace=1` 的输出——Go 在空闲两分钟内会强制一次 GC，所以堆的数取 60 秒之后的第一行（起草人）。另记 argon2 四个并发时的峰值与回落所需时间。（P7c：照 README 的示例 compose 起，以与 nerve 共用进程命名空间的旁车读同一份 `/proc/1/status` 与 cgroup 的 `memory.current`；“60 秒之后的第一行”以预热结束为零点（gctrace 的时刻是进程时间，以旁车读的进程年龄换算）；以 600 秒的 `RssAnon` 判、判线取 50 × 10⁶ 字节，[P7c spec](specs/P7c-measure-agpl.md) §2.11、R5；实施：旁车用 compose `db` 那一行的镜像、`--pid=container:` 与 `--cgroupns=host`，`GODEBUG` 经 README 写过的 `compose.override.yaml` 加，`/proc` 的 kB 是 KiB，判 `RssAnon` × 1024 < 50,000,000 字节（48,828 KiB）；分支 CI 2 的 amd64 runner 上 600 秒的 `RssAnon` 15,096 KiB（判线的 30.9%）、`VmRSS` 52,804 KiB、`RssFile` 37,708 KiB，argon2 四个并发之后常驻多约 76 MiB、180 秒内不回落，[P7c 记录](reviews/P7c-measure-agpl-review.md) §4.9、§6。）
- **目标**：以 600 秒（稳下来）的 `RssAnon` 判，低于 50 MB（负责人 2026-12-16 定，§15；起草时写的是 `VmRSS`）；`VmRSS`、`RssFile` 与 60、180 秒的值一并写进记录，看回落。超出时数与可选做法交负责人，做法按原因分（re-101 m9 ③）：argon2 留下的——镜像设 `GOMEMLIMIT`、哈希之后 `debug.FreeOSMemory()`、调低 argon2 的内存（安全上的取舍，总体设计 §10）；内嵌文件的页（`RssFile`）——它是可回收的页缓存，不进判据（负责人 2026-12-16 定），README 写明常驻约 55 MB、其中约 35 MB 是程序文件页；其余常驻（连接池、River、缓存）——逐项的堆剖面与对应的配置。
- 同一次另测 M2 交接 §2 的其余五项（argon2 的峰值见上）：argon2 在生产参数下的 CPU、常见密码名单的内存、同一 IP 的失败闸门并发、常见请求体的结构检查开销、每个带令牌的请求多一次查询。每项写数字、测法与结论。

### 8.6 AGPL 合规

- **源码入口（§13 条）**：按 §15 E 的决定，配置 `instance.source_url`，默认 `https://github.com/open-nerve/NerveProject/tree/{commit}`，`{commit}` 换成注入的提交；提交不明（`unknown`）时回落到仓库首页（re-101 m15；P7c：取地址的前两段路径，默认即仓库首页，P7c spec R2；提交只认 40 位小写十六进制，`{commit}` 至多一次、只在路径里独占一段、之前至少两段，载入配置时校验，[P7c 记录](reviews/P7c-measure-agpl-review.md) §4.6）；`GET /instance` 回答解析后的地址，帮助菜单显示“源代码”。改了代码再部署的运维把它指向自己的源码。
- **第三方声明**（re-101 I12，§15 E 已定）：程序与镜像里带着编译进去的 Go 模块与打包进去的前端依赖，它们的 MIT、BSD、Apache-2.0 等都要求随分发附上版权声明与许可证文本。P7a 的构建生成 `THIRD_PARTY_NOTICES`：Go 一半由编译进程序的模块清单（`go version -m` 的结果）取各模块的许可证文本，前端一半由 `web/apps/web` 的生产依赖取；两半都列名字、版本、许可证与全文，许可证不在允许表（MIT、BSD、Apache-2.0、ISC、MPL-2.0、AGPL/GPL/LGPL 相容的等，P7a 的 spec 定）里的让构建失败（P7a：`make dist` 里的 `tools/notices.mjs` 对着登记 `tools/notices.json` 核，Go 一半另加编进去的包目录里的许可证文件，允许表是今天出现的 11 个标识，表达式里每个许可证都要有一份印出的文本，[P7a spec](specs/P7a-release.md) §2.6）。文档页的渲染器许可证核对（§3.9）并入同一份清单。随 `tar.gz` 与镜像的 `/licenses` 分发（§8.1）。
- **许可证字段与 NOTICE**：12 个 `package.json` 改 `AGPL-3.0-only`（`git grep -n '"license": "AGPL-3.0"' -- '*package.json'` 为空，M1-3）；根目录加 `NOTICE`（P7a 起草时由 P7c 移来，`tar.gz` 与镜像要带它；P7a 已做）：Plane 的版权与 AGPL、Nerve 的修改说明（集中在前端改动清单，日期见 git 历史）、品牌素材的来源（`web/apps/web/app/assets/brand/SOURCES.md`）、常见密码名单的 OGL v3.0 声明（原 README“版权”一节的那一段：`NOTICE` 的中文一节照原文、英文一节是译文，README 那一段改为指向 `NOTICE`，今 `README.md:460`），README“版权”一节指向它（今 `README.md:456`；P7a 时是 `:265`、`:261`）。
- **propel 的对应源码**（M1-P5）：按 §15 E 的决定，从 npm 包的 source map 还原 1375 个文件、补写缺的 `src/internal/variant-props.ts`，与出处说明（npm 来源证明里的提交 `0a31b152…`）一起随仓库提供，前端改动清单第一节写明（P7c：`third_party/makeplane-propel-0.3.0/`；预检 re-123 查出包里另有 240 个没有 source map 的文件——118 个只做转出的入口模块与它们的类型声明、1 个类型声明、3 份 Tailwind 源 CSS，网页恰经过它们——原样收进它的 `dist-unmapped/`；`tools/propel-source.mjs` 在 `make lint-web` 里核三类都与 npm 包逐字节相同，P7c spec §2.9、R7；实施：目录共 1619 个文件——还原 1375、补写 1（sha256 记在出处）、原样 240，与包的 `LICENSE`、`package.json` 和出处 `README.md`，[P7c 记录](reviews/P7c-measure-agpl-review.md) §4.7）。
- 第三方请求：jsDelivr 的两类已改（表情数据 M3/P10，标注图标 M4/P14，交接普查 §2）；P7c 以 `git grep` 与文档页、首页的浏览器核对确认没有第三方请求（M4-06 的 CSP 一半，附录 A；P7c：CSP、`tools/keywords.json` 的两条与一次以构建的路由清单为准的全应用页面巡检，P7c spec §2.10、R8；实施：清单里 46 个有路径的路由（含 `*`）、51 站，三条页面测试在默认套件，没有发往别处的请求、没有 CSP 违规；构建产物里 18 个主机都不会被请求，[P7c 记录](reviews/P7c-measure-agpl-review.md) §4.8）。

### 8.7 发布流程与负责人放行

- 新工作流 `.github/workflows/release.yml`（CI 的工作流只改 Actions 的固定方式，见下）；P7a 拆成两个文件：作业 1–2 在它调用的 `release-build.yml`（推送改到发布相关的文件时与手动时，每种架构各在自己的 runner 上构建与冒烟、不上传任何东西；被 `release.yml` 调用时一次构建、上传、在两种 runner 上冒烟上传的那一份，§15 K），`release.yml` 是 `version` → 只读的闸 → 调 `release-build.yml` → 发布或预演（[P7a spec](specs/P7a-release.md) §2.12–§2.13）。登记处（GHCR）、平台（两种架构）、签名（GitHub 的来源证明）与下面的批准闸都照 §15 B 的决定。作业：
  1. **构建**（只读权限）：两种架构的 `make build`、第三方声明（§8.6）、`tar.gz` 与 `SHA256SUMS`、多架构镜像（只建、不推）。P7a：一次 `make dist`，每种架构一个 `make image` 与它的 `docker save` 档案；多架构的清单在发布时以 `docker buildx imagetools create` 合。
  2. **冒烟，每种架构在原生的 runner 上**（re-101 I10）：amd64 在 `ubuntu-24.04`，arm64 在 GitHub 给公开仓库的 arm64 托管 runner（`ubuntu-24.04-arm`）；各以本架构的程序与镜像加 Postgres 服务跑迁移、建账户、`/readyz`、`/instance` 的版本与提交（§15 B3）。P7a 的 `deploy/smoke.sh`：Postgres 是冒烟自起的容器（镜像取 compose 的那一行），nerve 不以超级用户连库（2026-12-28 起）：程序一步照 README 单个程序的安装分用两个角色，以所有者迁移、执行 `runtime-grants.sql`、以 `nerve_app` 起服务，镜像一步照 compose 用一个角色，库的所有者；程序一步跑迁移、建账户、`/readyz`、`/instance`、`nerve healthcheck` 与按时停，镜像一步跑迁移、等健康检查报 `healthy`、`/instance` 与按时停（账户只在程序一步建）。
  3. **内存实测**（amd64，§8.5；负责人 2026-12-16 对 P7c 的 Q1 答 (B)：`release-build.yml` 的 `runtime`（检查运行）与 `runtime-release`（被本工作流调用时，`needs: build`），compose 的三条与演练先跑、各步独立；`RssAnon` 超线即挡发布与 main 上的检查运行，交负责人；`paths` 只列发布专用的文件，内存的闸因此可能落在之后某个加表的段上，红时先找引入的那一段——负责人 2026-12-16 对 P7c 限定复核 re-124 重要 1 的回答，P7c spec §2.12、§7；分支 CI 2 的 `runtime (amd64)` 1361 秒、40 分钟的 56.7%（`make dist` 130、compose 的三条 63、演练 130、实测 917、四个基准 60 秒），制品数 0，[P7c 记录](reviews/P7c-measure-agpl-review.md) §4.10、§5）。
  4. **发布**：放在 GitHub Environment `release` 里，必须由负责人批准才运行（re-101 I11 ①，§15 B4；Environment 原定由主控在 P7a 请负责人建，负责人 2026-12-12 推到他亲自冒烟与放行之后，P7a 不建、也不请负责人建；构建之前先过一个只读的闸，Environment 不在或没有必须的审批人即失败、什么也不构建与上传（P7a 预检复核 re-120 m9）；等批准至多 30 天，经发布工作流的构建制品留 35 天，[P7a spec](specs/P7a-release.md) §2.13）；写权限只在发布与预演两个作业（发布：`contents: write`、`packages: write`、`id-token: write`、`attestations: write`；预演只有 `contents: write`，P7a 预检 re-119 m17；发布调研 §4.1：现有工作流只有 `contents: read`）。标签 `v*.*.*` 推送时：建 GitHub 发布（两个 `tar.gz`、`SHA256SUMS`、发布说明）、推镜像到 GHCR（`ghcr.io/open-nerve/nerve`，每版 `X.Y.Z`、`X.Y.Z-amd64`、`X.Y.Z-arm64` 三个标签，§15 K）、来源证明（两个包与镜像；镜像的那份不建组织 Linked Artifacts 页的存储记录，`create-storage-record: false`——要建就另加 `artifact-metadata: write`）；P7a 把建发布放在这个作业的最后（之前的步骤重跑无害，下面失败的规则），作业先核这一版没有发布过，推每种架构的镜像之前读远端同名的标签，已是同一份构建不再推、是另一份构建即停，发布说明在 `version` 作业里核（P7a 整分支审查 I1、M5）；包靠镜像的 `source` 标签关联仓库，之后由负责人把 GHCR 的包设为公开（§15 B1）。
- **不公开的预演**（re-101 I11 ②）：`workflow_dispatch` 跑 1–3，再经同一个 Environment 的批准建一个**草稿**发布（附件照真发布，草稿不公开），不推镜像；预演的版本是 `0.1.0-rc.<运行编号>`（P7a：手动触发的输入 `base` 必填、恰 `X.Y.Z`，版本 `<base>-rc.<运行编号>`，要在 `main` 上）。真发布之前只做这一次（§15 B4）：P8 在发布候选上跑，核对草稿的附件、校验和与 `tar.gz` 的内容之后删掉草稿，连那次运行的制品一起删。推镜像与来源证明两步只在真标签上第一次执行，它们失败时照下一条。
- **失败的规则**（re-101 I11 ③）：标签推出去而工作流失败——环境原因（查明之后，例如拉取限流）可重跑同一次运行的失败作业（只重跑失败的作业，不重跑全部：重跑全部会重新构建，推的是另一份字节，P7a 整分支审查 I1）；要改代码或工作流则修在 `main` 上、发 `v0.1.1`。公开的标签不删、不移、不重打。
- **Actions 与工具的固定**（M0 对抗评审 K1，`docs/v0/M0-foundation/reviews/M0-codex-adversarial-review.md:403`，re-101 I13）：`release.yml` 与 `ci.yml` 的每个 Action 按提交 SHA 固定，行尾注释写版本（P7a：连同 `release-build.yml`，关键词 `pinned-actions` 与五条 `workflow-*` 守住，两个发布工作流的结构由 `tools/workflows.mjs` 守，P7a 整分支审查 I2）；golangci-lint 的程序按锁定的版本与校验和取（与 §15 C4 的缓存一起，不再 `curl` 接 `sh`，原 `Makefile:72`；P1b 已做，今 `Makefile` 的 `tools` 目标 `:92-125`、版本 `:10-12`）；`distroless` 与 Postgres 按摘要固定。README 的“维护”一小节写怎样更新这三样（查新版本、核校验和或摘要、改 SHA 与注释、跑一次分支 CI 与发布预演；P7a 另写第三方的登记，共四样）。Docker Hub 的限流（K29，`:431`）由主控处理：CI 里出现时以 Docker Hub 登录或改用镜像副本（§15 B6）。
- 发布说明 `docs/release-notes/v0.1.0.md`：支持的部署（一个进程、PostgreSQL 18、linux 的两种架构）、已知限制（M5-M8-06 的前两条、§3.8 看不到的请求、§3.5 的代理、§3.3 的次序、停用期间不补投与至少一次、密钥更换对 Webhook 的后果、S3 只实测 SeaweedFS）、升级与备份的入口。
- **打 `v0.1.0`、建 GitHub 发布、推镜像只在负责人当时放行之后**（收尾的最后一步，§12），并且发布作业还要负责人在 Environment 上再批准一次。**提交的次序**（re-101 I11 ④，§9.4 的完成标记不走在 §13 前面）：① 第一次 noff：§13 除最后一格之外的勾选、v0 之后的清单、十份交接的关闭 → main CI 绿；② 第二次 noff：总体 §9.4 写“M8 已完成，待发布 `v0.1.0`”、§14 的状态 → main CI 绿，这就是被打标签的提交；③ 负责人放行 → 在②上推 `v0.1.0` → 发布作业经批准运行 → 拉取发布物冒烟；④ 第三个只改文档的提交：发布的证据（地址、摘要、冒烟）、§13 的最后一格、总体 §9.4 改为“已发布 `v0.1.0`”。
- **依赖的更新与漏洞**（2026-12-25 起）：三处提醒。开一版之前跑 `make audit`（两个 Go 模块、npm 的生产依赖与 pnpm 自己）；Dependabot 每月开更新的 PR（`.github/dependabot.yml`）；仓库设置里打开它的漏洞提醒。私下报告漏洞的路在 `SECURITY.md`。

### 8.8 运行与观察

新任务：`webhook.drain`（`webhook` 队列）、`webhook.relink`、`cleanup.expire_logs`（`periodic`）（P2d 取代 P2c 的 `webhook.deliver`、`webhook.ping`）。新配置：`jobs.webhook_workers`、`webhook.delivery_enabled`、`webhook.retry_delays`、`webhook.disable_after`（P2d 改为时长）、`webhook.relink_interval`（P2d）、`webhook.allow_cidrs`、`webhook.log_retention`、`audit.retention`、`cleanup.expire_logs_interval`、`cleanup.expire_logs_batch`、`cleanup.expire_logs_budget`、`instance.source_url`；都在 `config.yaml` 列出默认值并启动校验。每次写多一次查询（这个工作区启用的 Webhook，部分索引，绝大多数工作区为空）：P2c 测写入基准前后；`webhook` 队列积压时的通知与删除耗时不受影响、一个黑洞接收端或大批到期的积压不拖住别的工作区（P2d），各由一个测试钉住。连接池（默认 10 条）的新占用：5 个投递 worker 只在每次尝试的两个短事务里各占一条，请求期间不占（§3.3）；审计写入器每秒一次批量；容量方案（M4-04）仍在 v0 之后，P2c 以“投递 worker 全忙 + 写入基准”量一次池的等待写进记录。

## 9. 验证策略

单元覆盖事件映射、变化的筛选、重试与停用、签名、地址规则、调用日志的字段与遮蔽等纯规则；adapter 覆盖 SQL、约束、批量写与分批删除；`bootstrap` 组合覆盖权限矩阵、事件到投递的全链（`httptest` 的接收端，注入短的重试间隔，不用 sleep）、可见的复核、删除图与清理、全程序接口；Playwright 覆盖真实页面与数据库断言，`e2e/fixtures/webhook.ts` 是本地接收端（普通函数加 fixture，核对负载与签名，M2 交接 §5）。负例至少：回滚不投、已删与停用不投、读不到不投且不写记录、§3.6 判定表的三类负例（只看自己的所有者、指向别的资源只给 id、项目删除时在途的事件）、所有者降级、非所有者的管理员经记录接口与经改地址都拿不到私有项目的内容（S2）、所有者没有活的会话与 PAT 照样渲染、负载与记录里没有签名地址与邮箱、黑洞接收端与大批到期的积压不拖住别的工作区、链不断（孤行的不变式）、繁忙时按时间停用（P2d）、总开关关着时不排不发、重定向、DNS 改指、私有与元数据地址（含固定拒绝表）、`allow_cidrs` 的边界与本机接口地址、重放（篡改时间戳）、签名的测试向量、调用日志里没有密码与令牌（逐个公开写与 `createApiToken` 的回答核对表里没有它们的值）、看不到的请求确实不记、文档页的第三方请求与 CSP 违规为零。每个安全与可见的性质至少有一个能让它失败的变异。

**CI 的预估**（数是估计：每个 bootstrap 测试按 1.62–1.74 秒、哈希约 54% 落第 1 路、46% 落第 0 路，e2e 每条约 3.2–3.6 秒片时，都取自服务端调研 §9；慢 runner 取 1.27–1.30 倍，M7 的 82.6% 那一次约 1.30（re-101 m16 ③）；新增条数是起草人的估计）：

| 阶段 | 新增 bootstrap（估） | 新增默认 e2e（估） | 对余量（今天两路的分法） |
|---|---|---|---|
| P2a–P2c | 约 60（其中投递与重试的组合约 15 格） | 约 12 | 第 1 路 bootstrap 约 +78 秒 → 快约 812 秒、慢约 1031–1056 秒（86–88%），越过八成；e2e 每片约 +20 秒 |
| P3a、P3b | 约 18 | 约 6 | 第 1 路再约 +17 秒 → 快约 829、慢约 1053–1078 秒（88–90%） |
| P4–P6 | 约 8 | 约 40（含对等补的 22 个版本） | e2e 第 2 片约 1213 + 70–100 秒（约 62.5% 的 35 分钟） |

- **投递与重试的测试不按平均的 1.7 秒算**（re-101 m16 ①）：它们的墙钟由 River 取任务的间隔定，每次重试至少等一轮（注入 1 秒的间隔，River 在调度间隔之内直接置为可取）。上表 P2 一行把约 15 格投递全链与重试的组合测试按每格 3–6 秒算（共约 144 秒，按哈希约 54% 落第 1 路），其余按 1.7 秒。e2e 里等重试的故事同样按它的间隔另计。
- **第 0 路**（m16 ②，下面按今天的两路算）：它另跑新模块的非 bootstrap 包与 lint；M8 约加 80 秒的 bootstrap（46%）与 30–60 秒的包与 lint。今天的作业 1044 秒（69.6%）若本身是慢样本（P7 的 main CI 为 915 秒），慢映像上约 1180–1210 秒（79–81%）；若 915 秒是快映像的值，则慢映像上约 1300–1370 秒（87–91%）。两种算法都在八成上下或越过；§15 C1 选定的第三路让第 0、1 路都分出 bootstrap，P1b 照三路的分法重算。
- **web 作业**：在慢 runner 上已到 79.7%（M7 收尾的分支 CI 46423130019，M7-M8-11），P4 的单测（Webhook、调用日志两页与它们的 store）会推过八成：§15 C5 定为拆成两个作业、不改期限，P1b 先拆。

所以照今天的作业结构，P2 之后第 1 路、P4 之后 web 作业在慢映像上都会越线：P1b 照 §15 C1、C5 的决定先加第三路、拆 web 作业（§12 的 P1b）。**余量的验收**（re-101 I5）：在 P8 的最终分支 CI 与 M8 收尾的两次 main CI（共连续三次）上量，每一路（server 三路各自的作业与 bootstrap、web 的两个作业、e2e 的每一片）都按 runner 映像分开记，以慢映像上的最坏值与各自的期限比，在八成之内；三次都没有落在慢映像上时，按 1.30 倍折算快映像的值（M7-M8-25 第四行，`handoffs/M7-closeout.md:351`）。在 P1 结束时量没有意义：那时 Webhook 的测试还没加。每段的阶段记录照 M7 的写法记各作业与三步的秒数和 runner 映像（M7-M8-11.2–.4、M7-M8-25.4）。

## 10. 风险

| 风险 | 对策 |
|---|---|
| 每次写多一次查询与可能的 `InsertManyFastTx`，在项目锁与写闸门之内 | 部分索引；没有启用的 Webhook 则只一次索引探查（一格测试）；P2c 测写入基准 |
| 渲染端口与读用例是两条读路，可能走散；不带凭据的读要自己守可见 | 端口只收读者 id，按 `shared.Authorizer` 与 §3.6 的判定表；以权限矩阵的读者逐格比对“渲染得出”与“读接口 200”及共有字段 |
| Webhook 把所有者看得到的内容送到别人手里（记录、改地址） | 记录按行的所有者给读、非所有者的写即接管（§3.6、§3.7）；负例与变异 |
| 一个黑洞接收端拖住全实例的投递 | 每个 Webhook 一条串行的链、按工作区的在途上限与慢链的全局上限、链的令牌与租约、按经过的时间停用（§3.3，P2d）；按工作区的上限是进程内的，单进程的前提写进 README |
| 恢复出的库向生产的接收端投递 | `webhook.delivery_enabled` 与 README 的恢复次序；演练的一格（§8.4） |
| 出站改动是安全攸关的（POST、不跟随重定向、按实例的网段、固定拒绝表） | 沿用同一 Client 与规则；反例测试先于功能；M4-02 的验收在 P2c；白名单只为 Webhook、默认关、只收 CIDR（§15 F） |
| 密钥依赖签名密钥：丢钥或换钥则 Webhook 全停 | 列、取即显示密钥不可用、换密钥即恢复；README 与演练写明并测过 |
| 调用日志漏遮敏感值 | 结构上不存体与头；逐个公开写与 `createApiToken` 的值不入库的测试 |
| 第 0、1 路与 web 作业的余量 | §9 的估算；P1b 加第三路、拆 web 作业（§15 C1、C5）；余量在 P8 与收尾按映像核 |
| 抽共用的清理分页器动到七个模块 | 纯搬移，`TestPurgeScale` 与清理守卫照过；先于 Webhook 的清理落地 |
| 文档页的渲染器与 CSP、构建大小 | P3b 第一个 Task 以证据选，大小有上限；都不过则自写最小页；CSP 不放宽 |
| 发布作业（推镜像、建发布、来源证明）第一次跑在真标签上 | Environment 的批准闸；预演建草稿发布；推镜像只在真标签上第一次执行，失败照 §8.7 的规则发 `v0.1.1`，不重打标签 |
| arm64 从没运行过 | 原生 arm64 runner 上冒烟（§15 B3） |
| 发布物缺第三方许可证声明 | 构建生成清单，`tar.gz` 与镜像的 `/licenses` 带上（§8.6） |
| 对等补版可能暴露页面与接口落库的差 | P6 逐条修根因，不改断言凑配对 |

## 11. 输入交接与后续交接

### 11.1 输入交接的落点

| 输入 | 条款落点 | 关闭阶段 |
|---|---|---|
| [M0-P3-public-api-docs](handoffs/M0-P3-public-api-docs.md) | lint 规则与 `servers`（§3.9）；405 进 v0 之后 | P3b |
| [M0-P6-release-notes](handoffs/M0-P6-release-notes.md) | 版本来源、引号与校验（§8.1）；必须检查照 §15 C2 不设、只禁强推与删除；Docker Hub 限流由主控处理（§15 B6），P6-4 的做法进 v0 之后、出现即照做；另有不在十份交接里的 M0 对抗评审 K1（Actions 按 SHA 固定、工具校验、摘要的更新，P7a，§8.7）与 K29（限流的处理人，§15 B），`M0-codex-adversarial-review.md:498` 的 M8 一格在收尾时勾上（re-101 I13） | P1b、P7a |
| [M1-P5-brand](handoffs/M1-P5-brand.md) | propel 源码、版本（§8.1、§8.6）；分享图的绝对地址进 v0 之后 | P7a、P7c |
| [M1-closeout](handoffs/M1-closeout.md) | Webhook 死成员（P4）、许可证字段与 AGPL（§8.6）；共享死成员、oxlint 清零、中文覆盖进 v0 之后 | P4、P7c |
| [M2-closeout](handoffs/M2-closeout.md) | 调用日志（§3.8）、实测（§8.5）、部署（§8.2–§8.4）、文档页（§3.9）、`webhook.ts`、会话分代（§7） | P2c、P3a、P3b、P4、P7b、P7c |
| [M3-closeout](handoffs/M3-closeout.md) | §1 Webhook 的事件与页面；§2 的发布核对（M3-04）、IDN（M3-08）、`next_path`（M3-09）在 M8，§2 的层叠顺序与列表大小（M3-05、M3-06）与 §3–§5 进 v0 之后（re-101 m12 ⑤） | P1a、P2a、P4、P5、P8 |
| [M4-closeout](handoffs/M4-closeout.md) | [M8-01](handoffs/M4-closeout.md#M8-01) 事件边界、[M8-02](handoffs/M4-closeout.md#M8-02) 出站、[M8-03](handoffs/M4-closeout.md#M8-03) 部署、M8-06 的 CSP 与许可证一半；M8-04、M8-05 与 M8-06 的其余进 v0 之后 | P2a、P2c、P7b、P7c |
| [M5-closeout](handoffs/M5-closeout.md) | M5-M8-01–05、06 的两条限制与三条不稳；M5-04 原文转交 | P1a、P2c、P7b、P8 |
| [M6-closeout](handoffs/M6-closeout.md) | CI 与不稳（-01、-04–07、-13、-16）、分页器（-02）、对等运行（-17）、正确性（-14、-18） | P1a、P1b、P2a、P5、P8 |
| [M7-closeout](handoffs/M7-closeout.md) | CI 与测试（-07、-08.5、-11、-20 的六行、-25）、规模重跑（-01）、M8 的新代码碰到的（-06.1、-08.3、-09.1）、正确性与负责人的三件（-17.2、-19、-24、-26、-27）；-03、-04 原文转交，其余进 v0 之后 | P1a、P1b、P2a、P3a、P3b、P5、P7b、P8 |

### 11.2 204 行的去向（按主题；逐行见附录 A）

| 主题（交接普查 §1） | 行数 | M8 | v0 之后 | M8 的阶段 |
|---|---|---|---|---|
| Webhook、调用日志、文档 | 8 | 8 | 0 | P2a、P2c、P3a、P3b |
| 发布、打包与 CI 结构 | 14 | 11 | 3 | P1a、P1b、P7a、P7b、P7c |
| 对等验收 | 10 | 5 | 5 | P8 |
| 不稳测试与 CI 余量 | 39 | 31 | 8 | P1a、P1b、P8 |
| 后端正确性与性能 | 30 | 10 | 20 | P1a、P2a、P2c、P3a、P3b、P5、P7b、P7c |
| 前端 | 85 | 14 | 71 | P1a、P4、P5、P7c |
| 文档 | 8 | 7 | 1 | P1a、P7b、P8 |
| 负责人的产品取舍 | 10 | 8 | 2 | P5 |
| **合计** | **204** | **94** | **110** | |

按阶段：P1a 20 行、P1b 16、P2a 4、P2b 0、P2c 4、P3a 2、P3b 3、P4 5、P5 17、P6 0、P7a 3、P7b 7、P7c 5、P8 8。M7-M8-07.4 由 P1a 移到 P5（[re-102](../../reviews/re-102-M8P1a预检.md) I7，主控 2026-12-03：逐写的锁序缺口在 P1a 预检时已确定，属正确性）。前端一行比初稿多一行：M4-06 的 CSP 与许可证一半在 P7c 做，改为带 * 的 M8 行（re-101 m12 ③）。另有交接普查 §2 已完成或可指针关闭的各项，收尾以指针关闭；其中 M7-M8-11.1 的第三个数（main CI 46443794839 的 web 作业 787 秒）由 P1a 回填进 M7 交接 `:200`。

归类的规则：影响数据正确或安全的进 P5；会让默认 CI 或发布候选运行失败的不稳测试进 P1a（只在本机、且不碍发布候选的进 v0 之后），CI 的结构与余量进 P1b；条款要的是发布物、部署文档、AGPL 或发布前运行的进 P7a–P7c、P8；M8 自己的新代码会碰到的进碰到它的阶段（清理分页器、`permission_matrix_test.go` 的拆分、`TestAllPeriodicJobsRun` 的清单）；其余按负责人的范围进 v0 之后。

### 11.3 v0 之后的清单

- **去处**（主控定）：收尾时新建 `docs/v1/handoffs/M8-closeout.md`（`status: open`，`to: v0 之后`），一行一条、各带验收条件，共 130 行：上表 110 行原样移入（验收条件照原交接，附录 A 给了缩写）；8 行拆出的余项（M3-01 的工作区与成员事件、M4-01 的标签事件、M3-07 的全应用 key 核对、M3-21 的命令面板与全部弹窗的可及名、M4-06 的文字 prop、`ModalTitle`、焦点、复制失败的如实提示与 7 行动态死成员、M6-13 版面位移的产品修复、M7-M8-09.1 的 `deletedProjects`、M7-M8-08.3 的另两份测试文件）；8 行设计新增（re-101 m12 ①②）：重投、工作区管理员看的调用日志、经代理的出站、项目级 Webhook（§15 A 未选 (3)）、迭代与模块删除时逐项的 `issue.updated`（§3.1 的例外）、停用期间到点的投递的补投（§3.3）、公开写的调用日志（登录、退出由处理器补执行者，§3.8）、多个 nerve 进程时按工作区的在途上限（§3.3）；2 行 P1a 加的（[P1a 阶段记录](reviews/P1a-flaky-tests-guards-review.md) §3 的 T16、T17 与 §7）：① ModalCore 的对话框在面板退场结束、背景还没结束的那一刻再开，焦点留在对话框上，不在它的第一个字段（自然时机下没有见到，窗口小于一帧；照负责人的范围归 a11y 与界面细节），复现是 P1a 台账（`.superpowers/sdd/M8-P1a-flaky-tests-guards/`，随阶段归档）的 `probes/h20-reopen.spec.ts` 加 `H20_LEVER=backdrop`（背景的退场拉到 1.5 秒，面板先结束）；② 本机（macOS）与 CI（Linux）按键的语义不同的测试：`ControlOrMeta+End` 4 处、`End`/`Home` 10 处，在 macOS 上 Playwright 不移光标（编辑命令表没有 `Meta+End`，`End`/`Home` 只滚动），在 Linux 上是原生的移到末尾或行首行尾；都在 CI 上过，但本机验证时与 CI 测的不是同一件事，逐处核对或换成不依赖平台的放法（名单在 SR §7）；2 行 P1b 加的（[P1b 阶段记录](reviews/P1b-ci-structure-review.md) §7 的第 13、14 条）：① 建单弹窗（T11c）的描述编辑器（懒加载、载完之前没有框）还没载完时点 Save，有效的保存被 `web/apps/web/core/components/issues/issue-modal/form-submission.ts:106-116` 的守卫拒绝，只出 “Editor is not ready to discard changes” 的提示、不发请求（草稿提示里的 Save to Drafts 同一个守卫，`draft-issue-layout.tsx:93-97`）；文案与情形不符，数据不丢、再点即可，守卫沿自 Plane（`plane/apps/web/core/components/issues/issue-modal/form.tsx:213`），`e2e/stories/issue/editor-loading.spec.ts:84-88` 以故事钉着它，照负责人 2026-12-02 的范围归界面细节；验收：编辑器就绪之前点 Save 时等它就绪再提交，或提示改为与情形相符的话并保留表单，以一格单测与改写的 `editor-loading.spec.ts` 那一格核，与 Plane 的差异照登记；② web 的单测在通过的运行里往 stderr 打既有的警告：拖放自动滚动的 “Auto scrolling has been attached to an element that appears not to be scrollable” 连同整个 React fiber 对象，与未包在 `act(...)` 里的更新（例子在 SR §7 第 14 条），不让测试失败、不碍 CI，照负责人 2026-12-02 的范围归测试的整洁；验收：`make test-web` 真跑的输出里这两类为零（以一个只读的计数脚本核）。
- 目录名 `docs/v1/` 预设了下一版叫 v1，负责人的原话是“v0 之后”：放行时顺带问负责人（re-101 o4），改名只改这一个目录与指向它的链接。
- **两条原文转交**照原文整段转进同一份文件：M5-04/M7-M8-03（首个投递任务的命令行，M8 不加投递任务的命令，`nerve healthcheck` 不投递）与 M7-M8-04（迭代与模块成为资产宿主，M8 未触发）。
- 十份输入交接各加“处理结果（M8/P<k>）”，收尾各加“关闭（M8/closeout）”：M8 的行写结果与证据，v0 之后的行写“已移入 `docs/v1/handoffs/M8-closeout.md` 第 n 行”。

## 12. 分阶段推进

每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。后续阶段只在前置事实落实后写可执行 plan。P1a 的第一个实现提交把关键词的 `phase` 改为 `M8/P1`，之后每段改为 `M8/P<k>`（拆开的段共用一个号：P1a、P1b 都是 `M8/P1`，P2a–P2d 都是 `M8/P2`，P7a–P7c 都是 `M8/P7`），收尾改为 `M8/closeout`（M3-03）；纯设计分支不改 phase。

| Phase | 交付边界 | 交接行 | 规模（Task，估） | 必须同时完成的验证 |
|---|---|---|---|---|
| P1a | 不稳测试与守卫，不等负责人：启动任务与锁检查的不稳（M5-06e、M7-M8-07.1–.3、.5）、I4 与 F16 的等待、F11 的中止读、晚到编辑器的六个故事、G2 的时刻、C7 的查因、e2e 容器端口重试、TUN 下的局域网夹具、H20 的窗口、本机 Docker 的说明；`navigation.yaml` 照 §6.3 第 5 条关闭；第一个提交改 phase；回填 M7-M8-11.1 的第三个数（[P1a spec](specs/P1a-flaky-tests-guards.md)、[P1a plan](plans/P1a-flaky-tests-guards.md)，预检 [re-102](../../reviews/re-102-M8P1a预检.md)） | M3-03、M5-06e/h/i、M6-01、-05、-07、-13*、-16、M7-M8-07.1–.3、.5、-08.5、-20.4/.5/.8/.9/.12/.13（20 行） | 约 15 | 每个守卫有让它失败的变异；各作业的秒数与映像从这段起照 M7-M8-11.2 记 |
| P1b | CI 结构，照 §15 C 的决定（下文）：加第三路 server 作业（C1）；请负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查，P6-3 写明理由关闭（C2）；turbo 的 `web#test` 不缓存与日期炸弹的扫查（C3）；golangci-lint 按锁定版本与校验和缓存、Playwright 依赖维持在线安装并写明理由（C4）；web 作业拆成两个（C5）；M7-M8-25.2 的矩阵墙钟（[P1b spec](specs/P1b-ci-structure.md)、[P1b plan](plans/P1b-ci-structure.md)，预检 [re-103](../../reviews/re-103-M8P1b预检.md)） | P6-3、M6-04、-06、M7-M8-07.7、-11.2–.5、-25.1–.8（16 行） | 约 8 | 改动后的一次分支 CI 全绿，三路 server 与两个 web 作业按映像记数；余量的验收在 P8 与收尾（§9） |
| P2a | 事件：抽共用清理分页器；§6.1 的新发布点（迭代、模块、项目的 created、updated、unarchived，迭代转移，分诊，接受带 `intake`，关联的一次发布）（[P2a spec](specs/P2a-events.md)、[P2a plan](plans/P2a-events.md)，预检 [re-104](../../reviews/re-104-M8P2a预检.md)） | M3-01*、M4-01*、M6-02、M7-M8-09.1*（4 行） | 约 10 | 事件形状；通知、导航、资产的订阅者不受影响（关联改为一次发布之后通知照旧）；`TestPurgeScale` 与清理守卫；写入基准前后 |
| P2b | Webhook 的管理：第一个 Task 试 `webhooks:` 根（§3.9）；`webhook` 模块的表、管理接口、封存器与换密钥、`secret_available`、地址的规则、规范化、固定拒绝表与 `allow_cidrs`（§15 F）、所有者与接管、权限矩阵、删除图与 60 天清理（[P2b spec](specs/P2b-webhook-management.md)、[P2b plan](plans/P2b-webhook-management.md)，预检 [re-105](../../reviews/re-105-M8P2b预检.md)） | — | 约 12 | K1、K8（管理一半）、K9（建与改时）的接口与数据库；接管的负例与变异 |
| P2c | 投递：队列由配置给出、`outbound` 的 POST、外部目录与合并、订阅者、三个不带凭据的渲染端口与 §3.2 的形状、判定表、签名与测试向量、重试与停用、在途限流、总开关、投递记录（按所有者读）与 ping、`cleanup.expire_logs`、`e2e/fixtures/webhook.ts`（[P2c spec](specs/P2c-webhook-delivery.md)、[P2c plan](plans/P2c-webhook-delivery.md)，预检 [re-106](../../reviews/re-106-M8P2c预检.md)） | M2-5、M4-02、M5-04w、M5-06d（4 行）；另接 P2a 交来的 M3-01*、M4-01* 的验收（P2a spec R11） | 约 15 | K2–K9 的接口与数据库；§9 的负例；M4-02、M5-M8-04 的验收；写入基准 |
| P2d | 投递的调度（§15 G 选定的 C）：待投表 `webhook_deliveries` 与每个 Webhook 一条串行的链（排干任务 `webhook.drain` 的时间片、开链与收尾的栅栏、链的令牌与租约、补链的周期任务 `webhook.relink`）；按工作区的在途上限保留、加慢链的全局上限，进程内按 Webhook 的限流与 snooze 的退避去掉；按经过的时间停用（`webhook.disable_after` 改为时长）；ping 插队且合并；总开关删待投的行；P2c 交来的 T1（限定复审的次要 1–2 与观察 2–4，P2c 阶段记录 §9 第 4–8 条，§14 的 P2c 一行）（[P2d spec](specs/P2d-webhook-scheduling.md)、[P2d plan](plans/P2d-webhook-scheduling.md)，预检 [re-107](../../reviews/re-107-M8P2d预检.md) 与复核 [re-108](../../reviews/re-108-M8P2d预检复核.md)：都是修正后可执行，已改入） | —（交来的是 P2c 阶段记录 §7 第 6 条与限定复审） | 约 10 | 大批到期的积压下、几个工作区的慢链合起来时另一个工作区的投递在 §3.3 的上界之内送到；链不断、令牌接上丢掉的任务、坏行不卡住链（两条连接的确定性测试与组合测试）；繁忙时按时间停用；每个守卫有让它失败的变异；写入基准前后；P2c 的两个探针在 P2d 上重跑 |
| P3a | 调用日志：中间件与顺序测试、写入器与停机、表与保留、`GET /me/api-calls`、增长估计；先拆 `permission_matrix_test.go` 再加豁免（[P3a spec](specs/P3a-api-call-log.md)、[P3a plan](plans/P3a-api-call-log.md)，预检 [re-109](../../reviews/re-109-M8P3a预检.md)（修正后可执行）与复核 [re-110](../../reviews/re-110-M8P3a预检复核.md)（可执行），已改入） | M2-1、M7-M8-08.3*（2 行） | 约 8 | K10 的接口与数据库；敏感值不入库；看不到的请求的负例 |
| P3b | 文档：契约补齐与 lint、`openapi.json` 的生成、提供与 `ETag`、渲染器的证据与选择、`/api-docs` 页、契约测试不写默认值（[P3b spec](specs/P3b-api-docs.md)、[P3b plan](plans/P3b-api-docs.md)，预检 [re-111](../../reviews/re-111-M8P3b预检.md)（修正后可执行），已改入） | P3-1、M2-4、M7-M8-06.1（3 行） | 约 8 | K11 的接口与页面；省略参数走服务端默认的组合测试 |
| P4 | 网页的 Webhook 与调用日志页；删 `APIService`、`api-request-url`、`axios`；关键词规则（[P4 spec](specs/P4-web-pages.md)、[P4 plan](plans/P4-web-pages.md)） | M1-1、M2-6、M3-02、M3-07*、M3-21*（5 行） | 约 14 | K12 与 K10 的页面 |
| P5 | 正确性与安全；§15 D 的三件照选定的做：未读数与收集箱待处理数两类键的聚焦重取（改总体设计 §7.7 与 `useSessionSWR` 的允许选项）、`archived=true` 也列暂缓中的通知（改 P1c 合同）、已归档项目的状态对成员只读列出（改 `listStates` 的语义、M3 设计 `:1524` 一带与差异清单，状态 store 的回落守护与标签 store 的 `answeredAt` 一起核）；`writesOnAProject` 排除的 `planning`、`asset` 两个标签逐写对到自有锁序测试（M7-M8-07.4，原在 P1a，re-102 I7）：契约里 `planning` 16 个写、`asset` 4 个写，今天点名的锁序测试（都在 `server/internal/bootstrap/`）在 `planning` 只盖迭代工作项的转移与页面偏好（`planning_transfer_lock_test.go:22`、`:83`，`planning_preferences_lock_test.go:55`），在 `asset` 只盖复制与内容（`assets_lock_order_test.go:18`、`:59`；`:18` 驱动的是读 `resolveAssetContent`，不是四个写之一，P5 spec §2.4）；逐写读测试来对（不以 operationId 的 `git grep` 为据），缺的照 `TestEachIssueWriteLocksItsProjectFirst`（`issue_write_locks_test.go:239`）补目录驱动的锁序测试（[P5 spec](specs/P5-correctness.md)、[P5 plan](plans/P5-correctness.md)） | M3-08、M3-09、M6-14、M6-18、M7-M8-07.4、-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1（17 行） | 约 12 | K18 的接口、数据库与页面；`planning`、`asset` 的每个写各有锁序测试 |
| P6 | 完整的对等验收（下文）：补只有接口版的 8 个的页面版、只有页面版的 14 个的接口版，或写明理由（实数与逐号的去处见 P6 spec §2.4：补 16 对；实施补成 16 对——改标签 4、补版 12，两版 92 → 108，其余 30 个在 `tools/parity.json` 写理由，[P6 记录](reviews/P6-parity-review.md) §4）；配对的机械检查放进现有的 lint 步骤（[P6 spec](specs/P6-parity.md)、[P6 plan](plans/P6-parity.md)） | — | 约 12 | K17；补的接口版与页面版调同一组断言 |
| P7a | 版本、构建与发布工作流：版本的来源、引号与校验、提交注入、`-trimpath`；第三方声明与 `tar.gz`；镜像与 `nerve healthcheck`；示例 compose；`release.yml`（GHCR、两种架构各在原生的 runner 上冒烟、Environment `release` 的批准闸、预演的草稿发布）；根目录的 `NOTICE`（P7a 起草时由 P7c 移来：`tar.gz` 与镜像要带它）；负责人 2026-12-12：Environment `release` 不急着建，这一版全部跑完之后负责人亲自冒烟、另有后续的迭代计划——P7a 照写工作流与批准闸，**不请负责人建 Environment**，不打标签、不建发布（含草稿）、不推镜像、不做来源证明（§15 B4）；Actions 按 SHA 固定与工具校验（M0 K1）；帮助菜单的版本（[P7a spec](specs/P7a-release.md)、[P7a plan](plans/P7a-release.md)、[P7a 记录](reviews/P7a-release-review.md)；实施拆成 `release-build.yml` 与 `release.yml` 两个文件） | P6-1、-2、B5-2（3 行） | 约 12 | K13（版本一半）、K14（“照 README……”一句与两版在 P7b）；构建与两种架构各在原生的 runner 上冒烟在 GitHub 上跑通、不发布任何东西（§15 K 的 (A′)：推送触发的检查运行不上传，完成标记是合并之后 main 上的那一次，P7a spec §2.12）；内存实测由 P7c 接进发布工作流，发布的全路与草稿发布在 P8 的预演里第一次走 |
| P7b | 部署文档与演练：README 三段与配置参考、备份与恢复（含总开关的次序）、自动演练、M2-3 与 M4-03 的核对、发布说明（[P7b spec](specs/P7b-deploy.md)、[P7b plan](plans/P7b-deploy.md)、[P7b 记录](reviews/P7b-deploy-review.md)） | M2-3、M4-03、M5-01–03、M5-06a、M7-M8-01.1（7 行） | 约 10 | K14 的“照 README 从空库经示例 compose 起到登录、建工作区”一句与两版（P7a 交来，P7a spec R10）、K15；演练的原件 |
| P7c | 实测与 AGPL：内存与 M2 的六项实测（接进发布工作流的第 3 个作业；同时定 compose 的三条与演练怎样上 Linux runner——负责人 2026-12-16 答 (B)，`release-build.yml` 的 `paths` 只列发布专用的文件，P7c spec §7）；源码入口与帮助菜单的“源代码”；许可证字段、propel 的对应源码（`NOTICE` 移到 P7a）；第三方请求与 CSP 的全应用核验（[P7c spec](specs/P7c-measure-agpl.md)、[P7c plan](plans/P7c-measure-agpl.md)、[P7c 记录](reviews/P7c-measure-agpl-review.md)） | M2-2、B5-1、M1-3、M1-5、M4-06*（5 行） | 约 10 | K13（源码一半）、K16；实测的原件 |
| P8 | 发布候选验收：一次不公开的预演（§8.7，经负责人批准建草稿发布、不推镜像，§15 B4；负责人 2026-12-12：要 Environment 的这一步等负责人冒烟与放行、设好 Environment `release` 的必须审批人之后——它可能已因误推的标签被自动建出，P7a spec §5）；发布前清单（M5-M8-05、M6-M8-17、M7-M8-01 的重跑，全部页面配置本机一次跑完不被注销，演练、内存；负责人 2026-12-13 的硬条件：compose 的三条（K14 两版、compose 的备份与恢复）与演练各在 Linux runner 上以发布候选的 linux 程序与镜像跑通至少一次，P7b spec §5）；M3 交接 §2 的核对；v0 之后清单的草稿；文档同步（总体设计 §5.2、§6.6、§6.7、§9.4，plane-diff，前端改动清单，README）；余量的第一次验收（§9）；P1a 偶发清单的复核：C7（M6-01）在 P8 的最终检查与最终分支 CI 都不复现才算过，复现则 P8 修或报告负责人——M6-01 不由 P1a 关闭，永不挪到 v0 之后（re-102 m10） | M3-04、M5-05、M6-17、M7-M8-01.2–.4、-20.6、-20.7（8 行） | 约 10 | K1–K19 的最终证据，deep-review；C7 在最终检查与最终分支 CI 不复现（或已修、已报告负责人） |
| closeout | §8.7 的提交次序：第一次 noff / main 绿 → 第二次 noff / main 绿（被打标签的提交）→ **请负责人放行** → 打 `v0.1.0`、发布作业经批准运行、拉取发布物冒烟 → 第三个只改文档的提交记发布的证据 → 归档清理 | 全部 | — | §13 每条证据；两次 main CI 的余量（§9） |

**P1b 的做法**（照 §15 C 的决定）：
- **第三路（C1 (a)）**：`tools/go-test-shard.sh` 按哈希分三路（第 0 路仍少分，它另跑 lint 与别的包），矩阵 `[0, 1, 2]`，期限不变，e2e 的 `needs` 不变；`TestPermissionMatrix` 的桶照 M7-M8-25.2 量墙钟；§9 的估算照三路的分法重算，写进阶段记录。C1 的 (b) 放宽期限、(c) 缩并行格、(d) 维持都未选。
- **web 作业拆成两个（C5 (a)）**：一个跑生成物检查、lint、类型、knip 与构建，一个跑单测，各 25 分钟，e2e 的 `needs` 加上新的那个。负责人 2026-12-05 改定组成：单测对半分进两个作业，检查与构建在第一个、各包的单测在第二个（P1b spec R3）。
- C2–C4 照 §15 的选定：分支保护由主控在这一段请负责人在仓库设置里改；`web#test` 加 `cache: false`；golangci-lint 的缓存与校验和；Playwright 依赖的理由写进 `ci.yml` 的注释与 M6-M8-06。

**P6 的分母与机械检查**（re-101 I1）：K17 的分母是各 M 设计 §2 的故事表加 K1–K19，不是标题的普查。没有 Playwright 版本的编号（由 Go 测试或演练核的，例如 F2、G16、G17、H18、H19）逐个写理由。允许的理由只有三类：命令行（经 `nerve` 子命令）、任务（River 的周期任务或投递，没有用户的写）、纯界面（只有页面上的行为，没有接口可调）。机械检查认三种写法：包装函数（`pageFileStory(`、`fileStory(`，标题在下一行）、合并编号（`H5–H7 (API)`）、模板字符串的标题；“调同一组断言”只核 P6 新补的版本：两版都从 `e2e/fixtures/assert/` 导入同名的断言函数；现有的 87 对不核（按分母重数是 92 个，P6 spec §2.4），检查的输出写明这一点。P6 的读法（P6 spec §2.4、R2–R4）：“§2 的故事表”是各 M 设计“## 2. 用户故事”一节的表（M0、M1 没有；M0 的冒烟表在 §9、写明不做对等），有标题而不在这些表里的编号（S1–S8 冒烟、M4 §9.7 的 C 号）登记来处、不计；“版本”只算 `e2e/stories/` 下标 `(page…)`、`(API…)` 的标题（`e2e/acceptance/`、`e2e/drills/` 不在默认配置）；负责人 2026-12-12（§15 J）另加两个闭名单的类：“收尾与发布”只许 G20、H21、K17、K19，“横切的规则，由 Go 测试逐格核”只许 H19；G17、H18 以已有故事里调同一个数据库断言的格成对；K13–K16 由 P7 的各段补版本或归类，F18 补接口版（P6 spec §2.4、§7）。实施（[P6 记录](reviews/P6-parity-review.md) §4.3）：`tools/parity.mjs` 与 `tools/parity-read.mjs` 读分母、标题与导入，`tools/parity.json` 登记理由与本段的 16 对（每对点名两版共用的一个 `e2e/fixtures/assert/` 函数，两版在不同的文件），进 `make lint-web`；`F18 (API)` 在 `m5-demo`；K13–K16 以 `until: "M8/P8"` 登记，P8 的第一个提交改 phase 时还没去处即失败。

**各阶段依的决定与还要负责人做的事**（re-101 I4；§15 A–F 负责人 2026-12-03 已定，没有阶段再等决定）：

| 阶段 | 依的决定 | 还要负责人做的事 |
|---|---|---|
| P1a | — | — |
| P1b | C1–C5 | 在仓库设置里只禁止对 `main` 强推与删除（C2，主控在这一段请他改） |
| P2a–P2d | A (1)、F (1)；P2d 另依 G (C) | P2d：spec §7 的两问（停用的字段与默认时长；投递落后太久的处理）负责人 2026-12-07 已答（§15 G）；re-107 的 Q3（慢链的全局上限）与 Q4（链的令牌）由主控定为做 |
| P3a、P3b | — | — |
| P4 | A (1)、C5 | — |
| P5 | D（三件都选推荐） | — |
| P6 | — | — |
| P7a | B、E | —（负责人 2026-12-12：Environment `release` 推到负责人冒烟与放行之后，不在这一段建） |
| P7b、P7c | B、E | — |
| P8 | B4、K | 冒烟与放行之后：在 GitHub 上设 Environment `release`（不在即建）与自己为必须的审批人、能部署的分支与标签 `main` 与 `v*.*.*`；加只许自己建 `v*` 标签的规则集；账户不分开就不勾 Prevent self-review（B4，P7a spec §5）；批准预演的草稿发布 |
| 发布 | B、K | 当时放行；在 Environment 上批准发布作业；发布后把 GHCR 的包设为公开（包已由镜像的 `source` 标签关联仓库，B1、K） |

依赖：P1a 现在开始，P1b 随后（第三路要在 P2 加测试之前就位）；两者都可与 P2a 的设计并行；P2a → P2b → P2c → P2d → P4 顺序（契约先行）；P3a → P4（调用日志页要它的接口，re-101 m14）；P3b 在 P2c 之后（契约的 `webhooks:` 根）；P7a → P7b、P7c，演练要 P2c 的 Webhook；P8 最后。

## 13. 完成标准

- [ ] K1–K19 每条有与失败路径相区分的接口、数据库与（适用时）页面证据。
- [ ] Webhook 的事件、负载、投递、签名、出站、可见、记录与删除按 §3.1–§3.7、§4；`data` 与读者无关、负载与记录里没有签名地址；投递记录只给行的所有者、非所有者的写即接管（§15 A）；表外的 Plane 缺陷没有照搬。
- [ ] 调用日志按 §3.8，看不到的请求写进发布说明与差异清单；对总体设计 §6.6 的两处偏离（`data` 的形状、公开写不记）登记并已告知负责人。
- [ ] 文档页与 `openapi.json` 按 §3.9：没有第三方请求、没有 CSP 违规，显示 `webhooks:` 的负载，契约带 `servers`、`security`，启用的 lint 规则通过。
- [ ] 各 M 设计 §2 的故事表加 K1–K19 的每个编号配对或按允许的类别写明理由，机械检查通过（P6）。
- [ ] 两种架构的静态程序（`tar.gz` 带 `LICENSE`、`NOTICE` 与第三方声明）、多架构镜像（`/licenses`）、示例 compose、`nerve healthcheck`；两种架构各在原生的 runner 上冒烟过；版本取自标签、提交注入、默认值只有一处。
- [ ] `release.yml` 的发布作业在 Environment `release` 的负责人批准之后才推 GHCR、建发布；真发布之前做过一次不公开的预演（草稿发布）；Actions 按 SHA 固定、工具带校验、摘要的更新写进 README（M0 K1）；`M0-codex-adversarial-review.md:498` 的 M8 一格勾上。
- [ ] README 的安装、升级、备份三段，恢复以 `webhook.delivery_enabled=false` 起；自动恢复演练（含总开关的一格）在发布候选上通过。
- [ ] 内存按 §8.5 实测：空闲 `RssAnon` 低于 50 MB（`VmRSS`、`RssFile` 分记；负责人 2026-12-16 定，§15），或负责人的决定写明；M2 交接 §2 的六项（含 argon2 的峰值）有数字、测法与结论。
- [ ] AGPL：源码入口指向运行的提交，`NOTICE`、许可证字段、第三方声明、propel 的对应源码到位，§15 E 的解读写进前端改动清单与 README。
- [ ] P5 的正确性与安全各行、§15 D 选定的三件落地。
- [ ] §15 C 落地：第三路 server 作业、`main` 只禁强推与删除（负责人已在仓库设置里改）、`web#test` 不缓存、golangci-lint 的缓存与校验和、web 作业拆成两个；余量按 §9 在 P8 的最终分支 CI 与收尾的两次 main CI 上、每一路按映像分开、以慢映像的最坏值核在八成之内。
- [ ] 网页没有 `APIService`、`axios`、旧 Webhook 地址；`copy-hook` 没有例外；Webhook 与调用日志的 store 按会话分代。
- [ ] 十份输入交接关闭；`docs/v1/handoffs/M8-closeout.md` 写成（130 行与两条原文转交）。
- [ ] 总体设计、差异清单、前端改动清单、README 同步。
- [ ] 最终本地七项、deep-review 与修复复审、精确分支 / main CI 通过；历史失败诚实保留。
- [ ] 负责人放行之后发布 `v0.1.0`（标签、GitHub 发布、镜像），拉取发布物冒烟通过；照 §8.7 的提交次序，这一格与总体 §9.4 的“已发布”由发布之后的第三个只改文档的提交勾上。

## 14. 进度与裁定

| 阶段 | 状态 | spec / plan / review |
|---|---|---|
| 设计 | 预检 re-101 修正后通过，修正已改入（2026-12-02）；§15 A–F 负责人 2026-12-03 已定 | [re-101](../../reviews/re-101-M8设计预检.md) |
| P1a 不稳测试与守卫 | 已完成（2026-12-04）：合入 main（noff `8b82bb37`），main CI 47315205446 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并，修复轮与 T17 之后限定复审可合并；终检 `fin` 全过；最终分支 CI 47307054481 attempt 1 全绿；main CI 的 web 作业 1256 秒是 25 分钟的 83.7%，越过八成，同树同映像的分支 CI 是 790 秒，是慢 runner，主控已报告负责人，由 P1b 拆 web 作业）；spec 与 plan 经预检 [re-102](../../reviews/re-102-M8P1a预检.md) 修正后通过，基线 main `21d0617a`（M8 设计与本段 spec、plan 的 noff）；17 个 Task（T1–T15，加上检查点 1 查出的 T16 与其后的分支 CI 查出的 T17，超过 `:443` 的约 16 个）；不加接口、表、迁移与依赖，`.github/` 不动，产品代码一行未改（T13 查实根因不在编辑器）；默认套件 594 → 605 条（两个不开浏览器的纯检查）；20 行交接各有处理结果，`navigation.yaml` 写明关闭；偶发清单为空，C7 已由根因修好，M6-01 照 §12 的 P8 一行留给 P8 复核；M7-M8-07.4 移到 P5；终检、集成与限定复审交来的几处由 P1b 的 T1 回填 | [P1a spec](specs/P1a-flaky-tests-guards.md) / [P1a plan](plans/P1a-flaky-tests-guards.md) / [P1a 记录](reviews/P1a-flaky-tests-guards-review.md) |
| P1b CI 结构 | 已完成（2026-12-05）：合入 main（noff `4cb84640`），main CI 47542302914 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 47538861385 attempt 1 全绿；分支保护到合并时负责人仍未设，P6-3 转 P8 之前再核）；spec 与 plan 经预检 [re-103](../../reviews/re-103-M8P1b预检.md) 修正后可执行，修正已改入（Task 重新编号为 T1–T13）；基线 main `8b82bb37`（P1a 的合并）；15 个 Task：plan 的 13 个之中，T11 照 plan 的超限拆法分为 T11a（e2e 普查与 15 个文件的修）、T11b（扫查），T11a 的页面配置查出的两处故事竞态另加 T11c，都是主控的裁定（阶段记录 §3）；检查点 0、分支 CI 1（47443045049）、分支 CI 2（47503987669）、检查点 1 与分支 CI 3（47530062579）全绿；只动 CI 与构建的配置、测试与文档，产品代码不动，`e2e/` 只动 T11a 的日期普查点名的 15 个文件与主控裁定的两处（共用的 `nerveDay` 所在的夹具 `cycle-pages.ts`、i15 的竞态）；默认套件 605 条不变；16 行交接各有“处理结果（M8/P1b）”；web 的组成与 e2e 两片的余量负责人 2026-12-05 已定，告知的两件在 spec §7；日期照主控 2026-12-05 的一条规则：与真实时钟比较、结果会随时间变的死日期一律改为相对时钟（一直停在过去一侧的不改），vitest、Go、e2e 三处普查，扫查的期限同为 2032-01-01；阶段记录 §9 的第 3–8 条与限定复审交来的几处由 P2a 的 T1 回填 | [P1b spec](specs/P1b-ci-structure.md) / [P1b plan](plans/P1b-ci-structure.md) / [P1b 记录](reviews/P1b-ci-structure-review.md) |
| P2a 事件 | 已完成（2026-12-06）：合入 main（noff `43e2f6c1`），main CI 47592263330 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 47589451673 attempt 1 全绿）；spec 与 plan 经预检 [re-104](../../reviews/re-104-M8P2a预检.md) 修正后可执行，修正已改入（T3 逐模块九个提交）；基线 main `4cb84640`（P1b 的合并）；10 个 Task；T1 已回填 P1b 的文档（P1b 记录的 §9 第 3–8 条与限定复审交来的几处、P1b spec 的 §4、P1b plan 的抬头、本节的 P1b 一行），`:265`、`:449`、`:451` 行内照 spec §2.1 改，关键词的 phase 改为 `M8/P2`，建本段阶段记录的骨架；T2–T9 做完：清理分页器只剩 `platform/purge` 一份（T3 逐模块九个提交，`TestPurgeScale`、清理守卫与清理演练前后都过），迭代、模块、项目的 created、updated、unarchived 与迭代转移、分诊、接受带 `intake`、关联的一次发布（内部事件 24 → 33 种），订阅者仍是 13 个、由目录守卫钉住，写入基准前后各两次、未过 spec §2.10 的线；T8 之后的本机三路与分支 CI 1（47573715338）全绿；T10 写了 4 行的处理结果（M6-02 关闭，M7-M8-09.1 清理一半关闭，M3-01*、M4-01* 继续 P2c）与阶段记录 §1–§8；检查点 1（`final.sh cp1` @ `72150352`）全合，分支 CI 2（47580534540）全绿；整分支审查可合并（严重 0、重要 0、次要 3、观察 5），修复轮已做（次要全修，观察照主控的 Ruling，写入基准与基线交替补跑两对、未过线）；限定复审可合并（严重 0、重要 0、次要 2、观察 3），本分支不再加提交；阶段记录 §9 的第 3–8 条与限定复审交来的几处由 P2b 的 T1 回填 | [spec](specs/P2a-events.md)、[plan](plans/P2a-events.md)、[记录](reviews/P2a-events-review.md) |
| P2b Webhook 的管理 | 已完成（2026-12-06）：合入 main（noff `d1db1682`），main CI 47646342444 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查修正后可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 47643325470 attempt 1 全绿）；spec 与 plan 经预检 [re-105](../../reviews/re-105-M8P2b预检.md) 修正后可执行，修正已改入（重要 5、次要 13 照主控的裁定，观察择廉者）；基线 main `43e2f6c1`（P2a 的合并）；12 个 Task（T1 回填 P2a 的文档与本节的 P2a 一行，T2 先试 `webhooks:` 根，T12 是主控的）；交接 0 行；`web/` 只动问题码的文案，`e2e/` 只动 `furnishWorkspace` 的夹具与 W3（API）自己的 `furnish`，页面与 CI 不动；固定拒绝表照 §3.5 由五项加到八项（修复轮加到九项）；T1 已回填 P2a 的文档（P2a 记录的 §9 第 3–8 条、§5 的最终分支 CI 与 main CI 两行与限定复审交来的几处，P2a spec 的 §4、P2a plan 的抬头，本节的 P2a 一行），`triage_intake.go` 的引文写明 M7，`:450` 行内链本段的 spec、plan 与预检，建本段阶段记录的骨架；T2–T11 做完：`webhooks:` 根的试验（spec 的两处写法 oapi-codegen 不过，主控定 P2c 只在 `api/openapi.yaml` 的根写，§3.9），出站的固定拒绝表、`ExactLocal` 与 `Admit`，`webhook.allow_cidrs`，封存器，领域与严格的 RFC 3986（T6 加 T6b 一个提交），`webhooks` 表与删工作区的订阅者、60 天清理（订阅者 14、表 38、迁移 55，`TestPurgeScale`、清理守卫与演练与 T2 并列都过），六个用例与存储，契约、接线与矩阵 9 行 54 格（3704 → 3758），组合测试九个；179 个变异都被杀；检查点 0 与 T10 之后的本机三路全合；T12 写了差异清单三、四各一行与阶段记录 §1–§8；分支 CI 1、检查点 1、分支 CI 2 全合；整分支审查修正后可合并（重要 1、次要 3、观察 6），修复轮已改（主机名在 IDNA 之前封长度、解析器答的 IPv4 映射地址解开再判与拨、固定表的第九项与几处说明）；限定复审可合并（修复轮之内次要 1、观察 2），本分支不再加提交，范围外的一条（链接预览的重定向与图标地址的主机没有长度上界）交 P2c 的 T1 必做；阶段记录 §9 的第 3–8 条与限定复审交来的几处由 P2c 的 T1 回填 | [spec](specs/P2b-webhook-management.md)、[plan](plans/P2b-webhook-management.md)、[记录](reviews/P2b-webhook-management-review.md) |
| P2c 投递 | 已完成（2026-12-07）：合入 main（noff `40e67537`），main CI 47775870642 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查修正后可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 47771573242 attempt 1 全绿）；spec 与 plan 经预检 [re-106](../../reviews/re-106-M8P2c预检.md) 修正后可执行，修正已改入（重要 4、次要 18 照主控的裁定，观察择廉者）；基线 main `d1db1682`（P2b 的合并）；15 个 Task（T1 做完 P2b 交来的出站主机上界与 P2b 的文档回填，T2 只出台账，T15 的 Step 1–2（写入基准之后、池的等待与文档）由写手做、Step 3–4 是主控的；T6、T8 各两个提交，T9 逐模块三个）；交接 4 行，另接 M3-01*、M4-01* 的验收；`web/` 只动两个码的文案与 `schema.gen.ts`，`e2e/` 只加接收端与一个 API 故事（分支 CI 1 之后另给 H5 (page) 一个既有的文件改了期限），页面与 CI 不动；T1 做完：出站在 IDNA 之前拒原样超过 1024 字节的主机（`parseTarget` 一处封住链接、重定向、图标与 `Admit`，之后的 POST 同走它）、回答头限 32 KiB，P2b 的文档回填（P2b 记录的 §9 第 3–8 条、§5 两行与限定复审交来的几处，P2b spec 的 §4、P2b plan 的抬头，本节的 P2b 一行），`url.go` 与契约 `WebhookURL` 的说明改实，`:451` 行内链本段的 spec、plan 与预检，建本段阶段记录的骨架；T2–T14 做完：契约的布局整条工具链都过（R2）、基线与写入基准之前两次；队列由配置给出与九个配置键；`outbound` 的 `Post`；外部目录（23 种、五类开关）、`changes` 的八条、合并、信封、签名与测试向量、重试与 snooze 的退避；负载的契约与 `webhooks:` 根 24 项；`webhook_logs`（迁移 56）、删除守卫的窄例外与 `cleanup.expire_logs`（周期任务 5 → 7 行）；第 15 个订阅者与变化字段的完备守卫；三个模块不带凭据的渲染端口；`webhook.deliver`（复核、只读快照里的渲染、事务外的 POST、记录与计数，两层在途限流与退避，重试与停用）；ping、投递记录与每个工作区的上限（矩阵 3758 → 3794）；组合测试与 e2e 的接收端和 API 故事（bootstrap 的顶层测试 807 → 845，默认套件 608 条）；检查点 0 与 T14 之后的本机三路全合；T15 写了 6 行交接的处理结果（M2-5、M3-01* 的事件、M4-01*、M5-04w、M5-06d 关闭，M4-02 继续 P7b）、差异清单三行与阶段记录 §1–§8，写入基准与基线交替两对、未过线，池的等待已记（一个工作区新的积压在前时，别的工作区的投递排在它之后，交整审与 P8）；分支 CI 1（H5 (page) 的期限红一条，`c20122e3` 修）、检查点 1 与分支 CI 2 全合；整分支审查修正后可合并（严重 0、重要 1、次要 4、观察 5），修复轮做完次要 1–4 与观察 1、2、4、5；重要 1（取不到位的投递逐个 snooze，一处到期的积压拖住别的投递、自动停用在繁忙时封不住）负责人 2026-12-07 定由 P2d 重做（§15 G），本段记为已知限制、各处的话改实；限定复审可合并（严重 0、重要 0、次要 2、观察 4），本分支不再加提交；阶段记录 §9 的第 4–8 条与限定复审交来的几处由 P2d 的 T1 回填 | [spec](specs/P2c-webhook-delivery.md)、[plan](plans/P2c-webhook-delivery.md)、预检 [re-106](../../reviews/re-106-M8P2c预检.md)、[记录](reviews/P2c-webhook-delivery-review.md) |
| P2d 投递的调度 | 已完成（2026-12-08）：合入 main（noff `26db5650`），main CI 47932396784 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 47925704004 attempt 1 全绿）；负责人 2026-12-07 定 §15 G 的 C；设计的修订（§2 的 K5，§3.3 的链与按时间停用，§3.6，§3.7，§4.1–§4.3，§6.2，§8.8，§9，§10，§12 的 P2d 一行，本行，§15 G 的末句）与 spec、plan 由起草写，经预检 [re-107](../../reviews/re-107-M8P2d预检.md)（修正后可执行，0/8/14/10）与复核 [re-108](../../reviews/re-108-M8P2d预检复核.md)（修正后可执行，0/3/10/8）照改；基线 main `40e67537`（P2c 的合并）；10 个 Task（T1、T3、T5 各两个提交，T2 只出台账，T8 五个——第一个修 `514c52be` 改了 M7 钉住的取锁次序、由 `ddefa329` 撤回——T10 的 Step 1–3 由实现代理做、Step 4–5 是主控的）；spec §7 的两问负责人 2026-12-07 已答（§15 G），spec 已照此写定；T1 做完：P2c 的回填（P2c 记录的状态行、§9 第 4–8 条、§5 三行与限定复审交来的几处，P2c spec 的 §4 与两处半句、P2c plan 的抬头，差异清单 `:338` 的一个词，本节的 P2c 一行，`BS/app.go` 的 `wiring` 两个字段换位），建本段阶段记录的骨架；T2–T9 做完：基线、两个探针与写入基准之前两次（栅栏六项成立；节奏与 R3 不符，主控定 webhook 队列 200 毫秒的轮询）；按经过的时间停用（`webhook.disable_after` 改为时长、`failing_since`，迁移 57）；待投表与链的三列（迁移 58），删除守卫的窄例外扩到两张表；链的存储（开链、补链、收回、选头、收尾的栅栏与 ping 的合并）；补链的周期任务 `webhook.relink`（周期任务 7 → 8 行）；排干的一步（时间片、两层在途上限、错记在行上、按时间与落后停用）；换上链（`webhook.deliver`、`webhook.ping` 与 snooze 的退避去掉，订阅者在写的提交之前一次开链，用 `PF/postgres` 新的提交前钩子，T8 的锁的扫查找到的环由此消掉）；链的组合测试 12 个（bootstrap 的顶层测试 845 → 856，矩阵 3794 不变，默认套件 608 条）；检查点 0 全合，T8 之后的本机三路第 1 路先红（M7 的交错测试，根因 `514c52be`），撤回并改为提交之前开链之后复跑全合；T10 的 Step 1–3 做完：写入基准与基线交替两对、未过线；P2c 的两个探针在 P2d 上——另一个工作区的投递 26.28 秒 → 14–22 毫秒，有 Webhook 的 PATCH 的 p95 对 P2c 归档的表过 1.3 倍、同一时段与 P2c 的代码交替两对不过（机器的时段），自动停用三档 147.6、133.7、83.0 秒都停（P2c 后两档 660 秒之内不停）；差异清单两处、spec 的 R3、R5、R17 与 §2.8、本节的链一节照实改，阶段记录 §1–§8；分支 CI 1 红在名单外的一个旧测试（M5 起的竞态，`eef5f05e` 修测试的同步），检查点 1 全合，分支 CI 2 全绿；整分支审查可合并（0/0/3/2），修复轮改为拿到栅栏的锁之后读运行时钟、补钩子 panic 的一格与本节一处过时的默认数（阶段记录 §5、§9）；限定复审可合并（严重 0、重要 0、次要 2、观察 4），本分支不再加提交；阶段记录 §9 的第 3–7 条、§5 的两行与限定复审交来的几处（含 webhook 模块两处说明里锁后读钟在多进程下的前提）由 P3a 的 T1 回填 | [spec](specs/P2d-webhook-scheduling.md)、[plan](plans/P2d-webhook-scheduling.md)、[记录](reviews/P2d-webhook-scheduling-review.md) |
| P3a 调用日志 | 已完成（2026-12-08）：合入 main（noff `18466e08`），main CI 48055433532 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 48050231347 attempt 1 全绿）；起草经预检 [re-109](../../reviews/re-109-M8P3a预检.md)（修正后可执行，0/5/11/12）与复核 [re-110](../../reviews/re-110-M8P3a预检复核.md)（可执行，0/0/7/8）照改（各自的 §6）；负责人 2026-12-08 定调用日志照记网页自己的写（§15 H）；基线 main `26db5650`（P2d 的合并）；10 个 Task（T1 回填 P2d 的文档与本节的 P2d 一行、改 phase 为 `M8/P3`，T2 只出台账，T3 先拆 `permission_matrix_test.go`，T10 的 Step 4–5 是主控的）；交接 2 行（M2-1、M7-M8-08.3*，处理结果写进两份交接）；起草与预检的修订：§3.8 的不记的头、停机与看不到的请求、部署一句，§4.2 的第三个索引，§6.3 的端口一条，§15 H（行内改，另加 §15 H 一行）；T1–T9 做完：P2d 的回填与 phase，基线，`permission_matrix_test.go` 拆成三份（纯搬移），`api_activity_logs`（迁移 59）与存储，写入器，平台的挂点（rateLimit 与 bodyshape 之间），`GET /me/api-calls` 与 `audit.retention`，接线、停机（最坏 41 秒）与清理的分份，K10 的组合测试与 e2e（bootstrap 的顶层测试 856 → 866，矩阵 3794 不变，默认套件 609 条）；检查点 0 与 T8 之后的本机三路全合；T10 的 Step 1–3 做完：增长估计（每人每天约 500 行、每行约 500 字节，30 天 10 / 100 / 1000 个活跃账户约 77 MB / 765 MB / 7.65 GB，每个凭据一天至多约 173 万行）、写入基准与基线交替两对未过线、README 的调用日志与停机两条、差异清单两处、本文 `:213`、`:313` 与本行、两份交接的处理结果、阶段记录 §1–§8；分支 CI 1、检查点 1 与分支 CI 2 全绿或全合；整分支审查可合并（0/0/5/4），修复轮照主控的 F1–F7 做完（写入器的 WARN 带最后一次写失败的原因、`Stop` 不经 `Start` 也安全、停写入器有界与别人的令牌答空页的接线格、清理一个模块出错不再整次返回、几处措辞；bootstrap 的顶层测试 866 → 868）；限定复审可合并（严重 0、重要 0、次要 4、观察 2），本分支不再加提交；阶段记录 §9 的第 3–7 条、§5 的两行与限定复审交来的文档几处由 P3b 的 T1 回填，次要 1–3（写入器的第二次 `Stop` 与停后的 `Start`、清理任务两处返回的格、一个模块一直出错时清理的轮次）与 README 的一处交 P3b 的 T2 | [P3a spec](specs/P3a-api-call-log.md)、[P3a plan](plans/P3a-api-call-log.md)、[记录](reviews/P3a-api-call-log-review.md) |
| P3b 对外接口文档 | 已完成（2026-12-09）：合入 main（noff `9df9f240`），main CI 48331743546 attempt 1 红在 e2e (1) 的 M7 H20 (page)（M7 收集箱的竞态，合并的树与绿的最终分支 CI 同，不是本段的改动），H20 修复 `a8c620db` 合入（noff `7ca1fae2`）之后 main CI 48354918600 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可合并、修复轮已做，限定复审可合并；终检 `fin` 全过；最终分支 CI 48324372680 attempt 1 全绿）；起草 spec 与 plan，经预检 [re-111](../../reviews/re-111-M8P3b预检.md)（修正后可执行，0/5/9/11）与复核 [re-112](../../reviews/re-112-M8P3b预检复核.md)（可执行，0/0/8/8）照改（各自的 §6）；负责人 2026-12-09 定 Q1（`/api-docs`、`api-docs` 进保留名单）与 Q2（`openapi.json` 以 `no-cache` 回答），§15 I，T3 之后另定文档页用 RapiDoc、接受它打包的 Lit；基线 main `18466e08`（P3a 的合并）；12 个 Task（T1 回填 P3a 的文档与本节的 P3a 一行，T2 做 P3a 限定复审交来的写入器两处与清理任务的一处，T3 以三个引擎的证据选渲染器、做完即停等主控的裁定，T4 只出台账，T12 的 Step 4–5 是主控的）；交接 3 行（P3-1、M2-4、M7-M8-06.1，处理结果写进三份交接）；起草与预检之后的修订：§3.9 的 `webhooks:` 根一句（P2b 的结论）与 `openapi.json` 的 `no-cache` 一句、§7 的文档页加保留名单一句、§12 的 P3b 一行加链接与本行（行内改），§15 加 I 一条（新的一行，本文 770 → 771 行）；T1–T11 做完：P3a 的回填，写入器第二次 `Stop` 与停后的 `Start`、清理任务两处返回的格与 `MaxAttempts: 1`（失败即 `discarded`、下一个间隔照投、ERROR 只在任务的 ctx 未结束时记），渲染器的证据（四个候选 × 三个引擎 × 八条，只有 RapiDoc 15.0.0 全过），基线，契约的根补 `servers` 与 `security`、`api/redocly.yaml` 以 `all` 起逐条关 9 条、48 处说明、`make lint-api` 进 `gen-check-web`，`make gen-web` 转出入库的 `platform/apidoc/openapi.json`，公开的 `GET /api/v0/openapi.json`（原字节、SHA-256 的 `ETag`、304、`no-cache`），契约测试不写默认值与 24 个默认值逐个一格加目录守卫，`/api-docs`、帮助菜单与保留名单（文档页多出的块 gzip 约 18 万字节，上限的 30%），K11 (API) 与 K11 (page)（默认套件 609 → 611，`m8-pages` 三个引擎；bootstrap 的顶层测试 868 → 875）；T9 之后的本机三路全过（检查点 0 漏做，以同日交替的基线三路与 P3a 的终检补）；分支 CI 1 全绿；T12 的 Step 1–3 做完：README、差异清单、前端改动清单、总体设计 `:470` 的例外半句、三份交接的处理结果、本文 `:201` 与本行、spec 与 plan 照主控的 Ruling 改实九处、阶段记录 §1–§8；检查点 1 全合、分支 CI 2 全绿；整分支审查可合并（0/0/2/6），修复轮照主控的 F1–F7 做完（`inbox` 直接送检、169 与“下一个间隔”的说法、`REDOCLY_TELEMETRY=off`、写入器第二次 `Stop` 随自己的 ctx 返回与两行 `If-None-Match` 答 400 的两格、K11 (page) 三句各有变异、“全部可见”一句的 `webhooks:` 一半读导航；bootstrap 之外的新顶层测试 13 → 14）；限定复审可合并（严重 0、重要 0、次要 1、观察 4），本分支不再加提交；阶段记录 §9 的第 3–7 条、§5 的四行与限定复审交来的几处（e2e (2) 的逐个比、River leader 的半句、K11 的消息与变量名）由 P4 的 T1 回填，H20 修复的复审交来的收集箱几处（两格、两格拒与选第一行的守卫）由 P4 的 T2 做 | [P3b spec](specs/P3b-api-docs.md)、[P3b plan](plans/P3b-api-docs.md)、[记录](reviews/P3b-api-docs-review.md) |
| P4 网页的 Webhook 与调用日志 | 已完成（2026-12-10）：合入 main（noff `8308569d`），main CI 48473953391 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可以合并、修复轮已做，限定复审修复都接受、可进终检；终检 `fin` 全过；最终分支 CI 第一次 48461827367 红在 M7 的 H20 (page)（接受弹窗的描述编辑器还没挂上，不是 P4 的产品回归），编辑器等待的两个只改 `e2e/` 的提交 `41d18a6b`、`f939de55` 之后第二次 48470089973 全绿）；起草 spec 与 plan，经预检 [re-113](../../reviews/re-113-M8P4预检.md)（修正后可执行，0/6/11/10）与复核 [re-114](../../reviews/re-114-M8P4预检复核.md)（修正后可执行，0/1/7/8）照改；基线 main `7ca1fae2`（H20 修复的合并，其前是 P3b 的合并 `9df9f240`），main CI 48354918600 全绿；12 个 Task（T1 回填 P3b 与 H20 修复的文档、改 phase 为 `M8/P4`，T2 做 H20 修复交来的收集箱三格与选第一行的守卫，T3 只出台账，T11 是 P1b 交来的五处等编辑器，T12 的 Step 4–5 是主控的），另两个提交是主控的裁定：T2 之后的 I14 (page) 等附件的读（`aac2f578`），T9 查出的 T5 的删除之后的修（`bd0fdade`）；整审之后另有修复轮六个提交，最终分支 CI 第一次红之后另有编辑器等待的两个提交；检查点 0、mid、检查点 1 全过，分支 CI 1、2 全绿（阶段记录 §5）；交接 5 行（M1-1、M2-6、M3-02、M3-07*、M3-21*）与 M7-M8-11.5，处理结果写进四份交接；后端与契约不动；默认套件 611 → 619 条，`APIService`、`api-request-url`、`axios` 删去，关键词加 `old-webhook-urls`、`old-api-client`；e2e 的余量负责人 2026-12-10 在本段之后定为维持 C4（P4 spec §7 第 1 条的 (e)，证据在阶段记录 §6）；限定复审交来的由 P5 做（F1 进 P5 spec §2.11，F2、O1 由 P5 的 T2，F3 与阶段记录 §9.3–9.5 的回填由 P5 的 T1） | [P4 spec](specs/P4-web-pages.md)、[P4 plan](plans/P4-web-pages.md)、[P4 记录](reviews/P4-web-pages-review.md) |
| P5 正确性、安全与负责人的取舍 | 已完成（2026-12-11）：合入 main（noff `8439bdcf`），main CI 48673620241 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查可以合并（0/0/4），修复轮四个提交 `53102492`、`d716546d`、`3fb3cc6a`、`0b162278` 与阶段记录的 `f8ccba41`；限定复核可以合并（0/0/0，两条 Nit）；终检 `fin` 全过；最终分支 CI 48667860607 attempt 1 全绿）；起草 spec 与 plan，经预检 [re-115](../../reviews/re-115-M8P5预检.md)（修正后可执行，0/6/17/10）与限定复核 [re-116](../../reviews/re-116-M8P5预检复核.md)（修正后可执行，0/2/4/7）照改；负责人 2026-12-10 定 P5 spec §7 的问题 1、2（都取 (c)），主控确认 R3、R7；基线 main `8308569d`（P4 的合并），main CI 48473953391 全绿；15 个 Task（T1 回填 P4 的文档与本节的 P4 一行、维持 C4 的一句、改 phase 为 `M8/P5`，T2 做 P4 限定复审的 F2、O1，T3 只出台账，T11、T13 各两个提交，T15 的 Step 4–5 是主控的）；检查点 0、mid、检查点 1 全过，分支 CI 1（48635136147）、2（48652026858）七个作业全绿（第 1 路 bootstrap 至多 58.5%）；交接 17 行（M3-08、M3-09、M6-14、M6-18、M7-M8-07.4、-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1），处理结果写进三份交接；`planning` 16 个写与 `asset` 4 个写各有目录驱动的锁序测试（bootstrap 的顶层测试 875 → 878），三个周期任务经 `shared.EachProject` 越过失败的项目；契约改了邮箱的说明、`archived`/`snoozed` 与 `listStates` 的语义，没有迁移、没有新依赖、CI 不动；默认套件 619 → 628 条；限定复核交来的由 P6 做（N1 由 P6 的 T1，N2 与 `reactivate-member --slug` 由 P6 的 T2） | [P5 spec](specs/P5-correctness.md)、[P5 plan](plans/P5-correctness.md)、[P5 记录](reviews/P5-correctness-review.md) |
| P6 完整的对等验收 | 已完成（2026-12-12）：合入 main（noff `12fae1b1`），main CI 48931050239 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查修正后可合并（0/6/12），修复轮两批 12 个提交（批 A 工具、批 B 故事与 Go）与阶段记录的 `f69677e9`；限定复核可以合并（0/0/4，三条 Nit）；终检 `fin` 全过；最终分支 CI 48927982588 attempt 1 全绿）；起草 spec 与 plan，经预检 [re-117](../../reviews/re-117-M8P6预检.md)（修正后可执行，0/8/17/10）与限定复核 [re-118](../../reviews/re-118-M8P6预检复核.md)（修正后可执行，0/1/10/5）照改；负责人 2026-12-12 定 P6 spec §7 的 Q1、Q2（都取推荐，§15 J）；基线 main `8439bdcf`（P5 的合并），main CI 48673620241 全绿；12 个 Task（T1 回填 P5 的文档与本节的 P5 一行、改 phase 为 `M8/P6`，T2 做 P5 限定复核的 N2 与 `reactivate-member --slug`，T3 只出台账，T12 的 Step 4–5 是主控的）；检查点 0、mid 全过，分支 CI 1（48905620813）七个作业全绿（attempt 1 的 e2e (2) 装浏览器时外部的 apt 源答 403，照 C4 重跑一次即过；第 1 路 bootstrap 58.4%）；`tools/parity.mjs` 进 `make lint-web`，分母 138 的去处：两版 108（本段补成 16 对，各点名两版共用的断言）、命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1、K13–K16 `until: "M8/P8"`；`nerve workspaces reactivate-member` 对不像 slug 的参数答“没有这个工作区”；默认套件 628 → 639 条；web 与契约不动，没有迁移、没有新依赖、CI 不动；检查点 1（`88b4224f`）全过、分支 CI 2（48915777145）全绿；限定复核交来的由 P7a 的 T1 做（R1、R3 与 N2 改工具的“有标题的声明”、补 `JUDGED` 的样本、改 `knip.jsonc` 的注释，N1 改 P6 spec 的三处行号，R2、R4、N3 与阶段记录 §5 的检查点 1、§9.3–9.5 回填） | [P6 spec](specs/P6-parity.md)、[P6 plan](plans/P6-parity.md)、[P6 记录](reviews/P6-parity-review.md) |
| P7a 版本、构建与发布工作流 | 已完成（2026-12-13）：合入 main（noff `2c85c912`），main CI 49024631433 attempt 1 全绿，main 上的检查运行 49024631417 两个 `check` 绿、制品数 0（本段的完成标记）；审查与集成见阶段记录 §9（整分支审查修正后可合并（0/3/12），修复轮 A（工作流与闸）、B（冒烟、镜像、声明与文档）与主控的一处注释共 9 个提交，阶段记录的回填 `c0255588`；限定复核可照现状合并（0/0/5）；终检 `fin` 的七项门禁、`extra-release.sh` 与快核十六张都过，本机 Firefox 的页面故事红、主分支在本机同样红，判为环境；最终分支 CI 49021280240 attempt 1 全绿，检查运行 49021280209 制品数 0）；归档 `M8-P7a-integration-20261213`；起草 spec 与 plan，经预检 [re-119](../../reviews/re-119-M8P7a预检.md)（修正后可执行，0/5/20/12）与负责人的两问（§15 K）、预检复核 [re-120](../../reviews/re-120-M8P7a预检复核.md)（修正后可执行，0/2/11/9）修订；基线 main `12fae1b1`（P6 的合并），main CI 48931050239 全绿；15 个 Task（14 加主控在 mid 之后另插的 T10a——`make test-web` 红在 M5 的传输夹具，修根因；T1 是 P6 交来的回填与限定复核的 R1–R4、N1–N3，改 phase 为 `M8/P7`；T2 只出台账；T14 的 Step 4–5 是主控的）；检查点 0、mid 全过，分支 CI 1（CI 48997546917 七个作业全绿，第一次检查运行 48997546957 两个 `check` 绿、制品数 0）、T13 之后的推送与分支 CI 2 全绿、检查运行制品数 0；没有任何对外的发布动作，`release.yml` 一次也没有运行；负责人 2026-12-12 的安排写进 §12 的 P7a 一行与 §15 B4；交 P7b、P7c、P8 的在阶段记录 §7；阶段记录 §9.4 末与 §9.5、P7a spec §4 的勾（A14 带本机 Firefox 的环境例外）由 P7b 的 T1 回填 | [P7a spec](specs/P7a-release.md) / [P7a plan](plans/P7a-release.md) / [P7a 记录](reviews/P7a-release-review.md) |
| P7b 部署文档与演练 | 已完成（2026-12-14）：合入 main（noff `6ec0a833`），main CI 49145891919 attempt 1 只红在 e2e (2) 的 W11 (page)（测试只等地址、分不清两个工作区，与 `docs/v0/claude_to_gpt/06-ci-w11-flake.md` §8 同一类，不是本段的改动），照 2026-11-08 的规则重跑一次失败的作业，attempt 2 全绿；main 上的检查运行 49145891924 两个 `check` 绿、制品数 0（本段的完成标记）；W11 的测试修复另行合入（noff `6743681c`），main CI 49159364622 attempt 1 全绿；审查与集成见阶段记录 §9（整分支审查修复后可合并（0/2/8），修复轮 A、B、C 与主控补的 §7 共 9 个提交，阶段记录的回填 `7037e451`；限定复审可合并（0/0/3）；终检 `fin` 的九项门禁、`extra-release.sh` 与快核十九张都过；最终分支 CI 49141813261 attempt 1 全绿，没有检查运行）；归档 `M8-P7b-integration-20261214`；spec 与 plan 起草，经预检 [re-121](../../reviews/re-121-M8P7b预检.md)（修正后可执行，0/6/15/10）与限定复核 [re-122](../../reviews/re-122-M8P7b预检复核.md)（修正后可执行，0/2/8/7）修订；基线 main `2c85c912`（P7a 的合并），main CI 49024631433 与 main 上的检查运行 49024631417 全绿；13 个 Task（T1 是 P7a 交来的回填，T2 只出台账，T10 是预检加的 compose 的备份与恢复，T13 的 Step 4–5 是主控的），另有 mid 红之后 K14 夹具的修复 `694b8840`（Docker Desktop 的文件共享看不见被删了重建的目录下新的名字，项目目录改放 `os.tmpdir()`）与 T10 之前拆读的模块 `9ec7c00c`；Q1 负责人已答 (A)：compose 的三条与演练在 P7b 只在本机跑，P8 硬性要求各在 Linux runner 上以发布物跑通一次；检查点 0、mid（红一次，修根因之后 `mid2-` 过）、检查点 1 全过，分支 CI 1（CI 49097480263 七个作业全绿，检查运行 49097480268 两个 `check` 绿、制品数 0）、分支 CI 2（49124942564）全绿；七行交接与 M4 M8-02 的继续的处理结果写进四份交接（M4-03 的升级一项转 v0.1.1 的发布清单）；不改产品、`deploy/` 与 `.github/`，没有对外的发布动作；交 P7c、P8 的在阶段记录 §7；阶段记录 §9.4、P7b spec §4 的勾由 P7c 的 T1 回填 | [P7b spec](specs/P7b-deploy.md) / [P7b plan](plans/P7b-deploy.md) / [P7b 记录](reviews/P7b-deploy-review.md) |
| P7c 实测与 AGPL | 进行中（2026-12-19）：T1–T12 做完，另有 mid 红之后的修复 A `57af9c01`（apitest 手写的实例 JSON 补 `source_url`）与 Q2 的回写 `c46bd517`；T13 的 Step 1–3 写阶段记录 §1–§8、设计照实与五行交接的处理结果；检查点 0、mid（红一次，修根因之后 `mid2-` 过）全过；分支 CI 1（CI 50237307223 全绿，检查运行 50237307066 制品数 0）与分支 CI 2（CI 50390455593 全绿；检查运行 50390455521 的两个 `check` 与 `runtime (amd64)` 绿、制品数 0——compose 的三条、演练与实测第一次在 Linux runner 上跑，K16 的 600 秒 `RssAnon` 15,096 KiB，线下）；本机 Firefox 的页面故事由负责人 2026-12-18 延后；检查点 1、分支 CI 3、整审与集成待做；基线 main `6ec0a833`（P7b 的合并），main CI 49145891919（attempt 1 只红在 W11 (page) 的测试竞态，attempt 2 全绿）与 main 上的检查运行 49145891924 绿、制品数 0；13 个 Task（T1 是 P7b 交来的回填，T2 只出台账，T13 的 Step 4–5 是主控的）；经预检 [re-123](../../reviews/re-123-M8P7c预检.md) 与限定复核 [re-124](../../reviews/re-124-M8P7c预检复核.md) 修订（2026-12-16）；Q1 负责人 2026-12-16 答 (B)：`release-build.yml` 加 `runtime` 与 `runtime-release` 两个作业，compose 的三条与演练先跑、各步独立，K16 超线即挡发布与 main 上的检查运行；`paths` 只列发布专用的文件（负责人对 re-124 重要 1 的回答）；Q2 负责人 2026-12-16 答：K16 以空闲 600 秒的 `RssAnon` 判 | [P7c spec](specs/P7c-measure-agpl.md) / [P7c plan](plans/P7c-measure-agpl.md) / [P7c 记录](reviews/P7c-measure-agpl-review.md) |
| P8 发布候选验收 | 未开始 | — |
| closeout | 未开始 | — |

**主控的裁定**（2026-12-02，各附理由）：

1. 投递沿用现有事件机制：事务里的订阅者为每个匹配的 Webhook 投一个任务，没有 outbox 也不丢；投递时经各模块导出的渲染端口重读资源；专用 `webhook` 队列；复用 `outbound` 加 POST。理由：River 任务已是事务内的持久记录（总体设计 §6.3），Plane 也在投递时读（服务端调研 §1.5），模块不互相 import。
2. 五类资源、新增的发布点与“写动态即发 `issue.updated`”的原则（§3.1、§6.1）。理由：Plane 的五类开关与页面一致；原则让接收端看到的与动态一致。
3. 签名带时间戳、投递 id 重试不变、密钥加密存放、有测试投递而无重投（§3.4、§3.7）。理由：防重放与去重（D4、D5）；不把签名秘密以明文进备份。
4. 复用出站的地址规则，另加运维配置的网段白名单（§3.5）。理由：自托管的局域网接收端是真实需要（Plane 有同类开关）。它与 M4 的“生产不能绕过规则”的冲突由负责人 2026-12-03 定为 §15 F (1)。
5. 管理员经会话与 PAT 一样管理；记录 30 天、游标分页、周期清理；删工作区照删除图（§3.6、§4.3）。理由：账户不区分使用者。
6. 调用日志的范围、不存体、每秒批量、30 天、读自己的（§3.8）。理由：§6.6 的规则，避开 Plane 的 D22–D25；路径不带工作区，管理员视图要另查归属。
7. `openapi.json` 与公开的文档页、渲染器以证据选、404 不改（§3.9）。理由：M0-P3、M2 交接 §4。
8. Webhook 页面改写到生成的客户端，删去最后的 `APIService`（§7）。理由：前端类型只来自 OpenAPI。
9. 发布：标签定版本、静态程序、distroless 镜像、示例 compose、备份演练、内存测法；对外发布等负责人放行（§8）。
10. 阶段的顺序（§12）。理由：CI 余量先行，契约先于页面，发布候选最后。
11. v0 之后的清单放在 `docs/v1/handoffs/M8-closeout.md`，两条原文转交也进那里（§11.3）。理由：v0 没有 M9。
12. 预检 re-101 的处置（2026-12-02，全部采纳）：`data` 取与读者无关的形状、渲染端口是不带凭据的读（S1）；A(1) 之下非所有者的写即接管、投递记录按行的所有者给读（S2）；对等的数更正（I1）；一个写请求对每个受影响的工作项一个 `issue.updated`，关联两端各一、各自复核，接受带 `intake`（I2）；判定表、指向别的资源只给 id、已删的 `data` 为 `{id, project_id}`（评论另带 `issue_id`）（I3）；A(2)、A(3) 的差别与各阶段的等待表（I4）；P1b 按 C1 的每种回答写、余量在 P8 与收尾按映像量（I5）；C5（I6）；预拆 P1a/b、P2a/b/c、P7a/b/c（I7）；每个 Webhook 同时一个在途（I8）；`webhook.delivery_enabled`（I9）；arm64 原生冒烟并入 B（I10）；Environment 的批准、不公开的预演、不重打标签、提交的次序（I11）；第三方声明随发布物（I12）；M0 K1 进 P7a、K29 进 B（I13）；另加 F；D 各加“挪到 v0 之后”。理由与逐条的处理见 [re-101](../../reviews/re-101-M8设计预检.md) §2 的“处理”一列。

**须告知负责人的裁定**（负责人可推翻；主控已于 2026-12-03 §15 定下之后以大白话告知负责人，负责人若推翻即照改）：

- **M3-08 的邮箱域名——告知负责人**：页面与 nerve 一种规则，只收 ASCII 的域名，**服务端也拒收 Unicode 域名**（422 字段错误），同一个邮箱不会因 Unicode 与 punycode 两种写法成为两个账户。这是改服务端行为的裁定（M3 收尾只定了页面）。已有账户不迁移：v0 之前没有已发布的实例（re-101 m10）。
- **调用日志不记登录等公开写——告知负责人**：注册、登录、续期、退出没有执行者，不进调用日志（§3.8），偏离总体设计 §6.6 的“记录所有写请求”；登记进差异清单，处理器补执行者进 v0 之后的清单。
- **Webhook 的 `data` 不再等于读接口的回答——告知负责人**：去掉了随读者而变与签名的字段（§3.2），偏离总体设计 §6.6 的“和接口返回一致的资源”；登记进差异清单，P8 同步总体设计。

**起草人的裁定**（主控与预检可推翻；其中与主控的写法不同的四处标“不同”）：

- 迭代/模块删除摘下成员关系不逐项发布 `issue.updated`（**不同**：原则的例外）：摘下发生在订阅者里，订阅者不再发布；批量连带只发父事件是 M4-01 的规则（§3.1）。删标签不写动态，按原则本来就不发布。
- 网段白名单只收 CIDR、不收主机名（**不同**）：主机名信的是 DNS 此刻的回答（§3.5）。
- 共用清理分页器提前到 P2a（**不同**：主控把重构放在 v0 之后）：Webhook 的清理会是第八份逐字相同的 `app/purge.go`；这是七个模块的纯搬移，属跨模块的改动，请主控确认。同理 P3a 先拆 452 行的 `permission_matrix_test.go` 再加豁免（硬规则：超线文件加行前先拆）。
- 内存的堆数取空闲 60 秒之后第一次强制 GC 的 trace（**不同**：主控只写了 60 秒）；RSS 照预检 m9 改为 60、180、600 秒各取、以 600 秒判（§8.5）。
- 默认数：`webhook` 队列 5 个 worker、每个 Webhook 同时一个在途、重试 1 分/5 分/30 分/2 时/6 时、失败持续 24 小时停用（test 10 分钟；P2d，§15 G）、请求体记 64 KiB、回答体记 4 KiB、调用日志缓冲上限 1 万条与每批 500、清理每小时每批 1000、文档页的块 gzip 之后 600 KiB（§3.3、§3.7、§3.8、§3.9、§4.3）。
- 跳过的尝试不写投递记录（§3.7）；密钥前缀 `nrv_whs_`、不自动下载 CSV（§3.4）；`openapi.json` 用 JSON 并入库受 gen-check 守（§3.9）；外部负载以契约的 `webhooks:` 根描述（§5）。
- 镜像里不编译、只拷两种架构的程序（§8.2）；版本的唯一默认在 Makefile，`buildinfo` 没有注入时报 `unknown`，网页的版本读 `/instance`，`package.json` 的版本改 `0.0.0`（§8.1）；加 `-s -w`；只写支持 PostgreSQL 18；给 systemd 单元的样例。
- M3-08 的邮箱域名：推荐页面与 nerve 一种规则——只收 ASCII 的域名，nerve 也拒（422 字段错误），同一个邮箱不会因 Unicode 与 punycode 两种写法成为两个账户（M3 收尾的控制者裁定页面只收 ASCII；负责人曾表示可推翻）；主控收为裁定并告知负责人（上文）。M3-09：退出照旧带 `next_path`，登录之后它指向新账户进不去的工作区时不跟随（负责人 2026-12-10 在 P5 预检 re-115 之后取 M3 交接的第二种做法，P5 spec §2.13）。M6-14：表外的分组不抛错、照 Plane 不渲染，其余维持（只能经接口存下、选任一分组即恢复）。三者在 P5。
- M8 的故事前缀 `K`。

## 15. 决定记录

**负责人 2026-12-02 的决定（已定）**：M8 的范围选“发布必需的做完，其余挪到 v0 之后的清单”。M8 做 Webhook、接口调用日志、对外接口文档页；发布（镜像、单个程序、版本号来源、带真实恢复演练的备份文档、空闲内存实测，目标低于 50 MB）；完整的对等验收；AGPL 合规（源码入口、许可证字段、NOTICE、propel 源码）；交接中所有影响数据正确或安全的项；会拖垮 CI 的不稳测试与余量。界面打磨、可访问性、翻译补全、对用户无感的性能与重构逐条写进 v0 之后的清单，每条带验收条件，交接照此关闭（§11）。**负责人 2026-12-16 的决定（已定；P7c spec §7 的 Q2，主控以 AskUserQuestion 问，负责人取推荐）**：“低于 50 MB”以空闲 600 秒的 `RssAnon` 判（50 × 10⁶ 字节）；`VmRSS`、`RssFile` 与 60、180 秒的值照记、不判；README 写明常驻约 55 MB、其中约 35 MB 是程序文件页（程序代码与嵌入的网页资源，系统需要时可收回）；不改产品。理由：P7c 的本机预览（linux/arm64）600 秒 `VmRSS` 56.06 MB = `RssAnon` 20.05 MB + `RssFile` 36.0 MB，`RssFile` 是启动就碰到的程序页与嵌入的网页资源；cgroup 的 `memory.current` 不计程序的文件页、`VmHWM` 懒更新，都不宜作判据。未选：以 `VmRSS` 判（§8.5 起草时的写法）。

**负责人 2026-12-03 的决定（已定）**：主控以 AskUserQuestion 分两轮问了 A–F，负责人每一项都选了推荐。下面各条保留选项，选定的标 **【选定】**；各阶段依的决定与还要负责人动手的事见 §12 的表。另有三条“告知负责人”的裁定在 §14。

- **A. Webhook 与私有项目**（§3.6）。Plane 的 Webhook 收工作区里所有项目的事件，包括配置它的管理员不是成员、看不到的私有项目（D11；服务端调研 §5：Nerve 的工作区管理员不是成员时看不到私有项目）。选项：
  - (1) **【选定】** 只投所有者在投递那一刻读得到的项目里的事件，像通知一样每次复核。连带的规则：非所有者的管理员做任何 `webhook.write` 的改动（地址、开关、启用、换密钥），就成为所有者，回答与页面都说明；投递记录（含请求体）每行只给渲染时记下的所有者读，别的管理员只看得到 Webhook 的配置与状态，已删的工作项的正文在所有者的记录里留到保留期满（至多 30 天）；所有者不再是工作区管理员时 Webhook 停用。
  - (2) 照 Plane 投工作区里的全部项目。
  - (3) 改为项目级的 Webhook。
  
  理由：Webhook 不会把管理员自己看不到的内容送出去，与站内的权限一致。(2) 让任何工作区管理员经一个地址读到全部私有项目；(3) 要另一套表与页面，Plane 的项目级表早已弃用（`docs/v0/plane-diff.md:21`）。
- **B. 发布的渠道与发布的批准**（§8.7）。
  1. 登记处：(1) **【选定】** GHCR，用 GitHub 的来源证明，不用 cosign；(2) Docker Hub；(3) 两处都发。理由：同一个组织，不必另开账户；没有 Docker Hub 的拉取限制（M0-P6 记过的问题）；来源证明由工作流自带。GHCR 的包第一次推送多为私有，**发布时由负责人在组织的包设置里设为公开并关联仓库**（re-101 m11）。
  2. 版本号：**【选定】** 第一个发布是 `v0.1.0`（发布调研 §8.1 第 3 条把它列为负责人的事）；预演用 `0.1.0-rc.<运行编号>`。
  3. 平台：**【选定】** linux/amd64 与 linux/arm64，**每种在原生的 GitHub runner 上冒烟**（arm64 用给公开仓库的 `ubuntu-24.04-arm`，re-101 I10）。为此加的作业，负责人一并同意。未选的一支：只冒烟 amd64，并在发布说明写明 arm64 未运行。
  4. 批准闸（re-101 I11）：**【选定】** 仓库加 GitHub Environment `release`，负责人为必须的审批人；发布作业只在批准之后推镜像、建发布，标签只把工作流带到等待批准。真发布之前先做一次**不公开的预演**：`workflow_dispatch` 构建、两种架构冒烟，经同一个批准建草稿发布，不推镜像。失败的规则：不删、不重打标签，要改代码就发 `v0.1.1`。Environment 是仓库设置：原定主控在 P7a 请负责人在 GitHub 上建；负责人 2026-12-12 改为不急着建——这一版全部跑完之后他亲自仔细冒烟、另有后续的迭代计划，要 Environment 的步骤（P8 的草稿预演、收尾的打标签与发布）都等他冒烟与放行之后；P7a 照写批准闸、不请他建，也不打标签、不建发布（含草稿）、不推镜像、不做来源证明。GitHub 遇到工作流引用不存在的 Environment 会以同名自动建一个、不带任何保护规则，所以发布作业之前有一个只读的闸核 Environment 在、且有必须的审批人（P7a spec §2.13）。
  5. **【选定】** 新加的发布工作流 `release.yml`，写权限只在发布作业。
  6. Docker Hub 的限流（M0 对抗评审 K29，`M0-codex-adversarial-review.md:431`）：**【选定】** 由主控处理。CI 里出现限流时，在 CI 以 Docker Hub 登录（凭据向负责人要，存为仓库的 secret），或改用镜像的副本（例如 GHCR 上同摘要的副本）。改 CI 的那一步照常报告。
- **C. CI**（§9，M7-M8-25、M0-P6、M7-M8-07.7、M7-M8-11）。P1b 照这里做（§12）。
  1. 第 1 路（与第 0 路）的余量：今天第 1 路 bootstrap 快 734 秒（61.2%），M7 期间慢 runner 上到过 82.6%；M8 估计把它推到慢映像上约 88–90%，第 0 路也到八成上下或越过（§9）。选项：
     - (a) **【选定】** 加第三路 server 作业：bootstrap 按哈希分三路，第 0、1 路都得到余量；不改期限。
     - (b) 放宽期限。
     - (c) 缩短 `TestPermissionMatrix` 的并行格。
     - (d) 维持。
     
     理由：分界已持平，`TestPermissionMatrix` 一个桶约 85 秒、分不开，只有加一路才有实在的余量。
  2. 分支保护：**【选定】** 只禁止对 `main` 强推与删除，不设必须通过的检查。理由：我们的流程是本机 `git merge --no-ff` 之后直接推 `main`。设了必须检查，GitHub 只接受那几个检查已在被推的提交上通过的推送；本机新做的合并提交从没跑过 CI，推送会被拒——除非推的人越过规则，那时保护只是摆设。要用它，就得改成在 GitHub 上合并 PR。于是 M0-P6 的汇总任务与跳过条件也不必处理，写明理由关闭。设置要管理员在仓库里改（当前的令牌读不到保护的设置，发布调研 §4.2）：**主控在 P1b 请负责人改**。未选的一支：设必须检查，加 `if: always()` 的汇总任务。
  3. turbo 的 `web#test`：**【选定】** 不缓存（`cache: false`），本机跑单测不走 turbo 的缓存。理由：缓存按输入文件重放，日期到期的测试在本机看不出（M7-M8-07.7）。未选的一支：维持缓存。
  4. golangci-lint 与 Playwright：**【选定】** golangci-lint 的程序按锁定的版本缓存，带校验和（M6-M8-04，并入 §8.7 的工具固定）；Playwright 的系统依赖维持在线安装并写明理由：35 分钟的期限吸收得了，再超时照“环境原因、只重跑一次”处理（M6-M8-06）。负责人 2026-12-10 在 P4 之后重问时维持（[P4 spec](specs/P4-web-pages.md) §7 第 1 条的 (e)，证据在 [P4 阶段记录](reviews/P4-web-pages-review.md) §6）。
  5. web 作业的余量（re-101 I6）：今天 main CI 787 / 1500 秒（52.5%，单测 682 秒），慢 runner 上已到 79.7%（M7 收尾的分支 CI 46423130019）；P4 的单测估计把它在慢映像上推过八成。选项：
     - (a) **【选定】** 拆成两个作业，不改期限：一个跑生成物检查、lint、类型、knip 与构建，一个跑单测；各 25 分钟，e2e 的 `needs` 加上新的那个。负责人 2026-12-05 改定组成：单测对半分进两个作业，检查与构建在第一个、各包的单测在第二个（P1b spec R3）。每个作业各装一次依赖，总的 runner 时间多一两分钟，墙钟与余量都改善。
     - (b) 把期限提到 30 分钟。
     - (c) 维持，越线只报告。
- **D. M7 的三件产品取舍**（M7-M8-24、-26）。三件都在 P5 照选定的做。
  1. 未读数与收集箱待处理数在窗口重新聚焦时不重取（v0 §7.7 的会话取数关掉了聚焦重取，Plane 会重取）。选项：
     - (1) **【选定】** 只给这两类计数的键开聚焦重取的例外，改总体设计 §7.7 一句与 `useSessionSWR` 的允许选项。
     - (2) 维持。
     - (3) 挪到 v0 之后。
  2. 既归档又在暂缓中的通知在网页的每个视图里都看不到，直到暂缓到期。选项：
     - (1) **【选定】** 列出：`archived=true` 也列暂缓中的，改 P1c 合同的这一语义。
     - (2) 维持。
     - (3) 挪到 v0 之后。
  3. 已归档项目的状态（通知页浮层与“最近”的行）。选项：
     - i **【选定】** 对项目成员只读地列出已归档项目的状态：改 `listStates` 的语义；通知页的浮层不用改，首页“最近”的工作项行要读这个项目的状态（M7-M8-26.3 在 i 之下的验收，P5 spec §2.9；负责人 2026-12-10 取 (c)：一次工作区级的已归档项目列表，只对是成员的已归档项目再读状态）。同改 M3 设计 `:1524` 一带与差异清单；状态 store 的回落守护（M7-M8-27）与标签 store 的 `answeredAt`（M7-M8-17.2）一起核。
     - ii 让工作项的回答带状态名。
     - iii 不开浮层，或省去状态一栏。
     - iv 维持。
     - v 挪到 v0 之后。
- **E. AGPL**（§8.6，M1-closeout、M1-P5）。全部 **【选定】** 推荐：
  - 第 13 条：帮助菜单显示版本，并链接到运行提交的源码；改了代码再部署的运维在配置里设 `instance.source_url`。
  - 第 5(a) 条：以 `NOTICE`、前端改动清单与 git 历史的集中说明为足够。
  - 第 5(d) 条：适用原程序界面没有法律声明的例外（Plane 的界面没有），不另加。
  - propel 0.3.0：从 source map 还原，补上缺的那一个文件，随仓库提供。未选的一支是向上游索取那个提交。
  - 第三方声明（re-101 I12）：构建时生成 Go 模块与前端生产依赖的清单，附许可证全文；`LICENSE`、`NOTICE` 与第三方声明随 `tar.gz` 与镜像的 `/licenses` 分发。
  - 仓库在发布之前已公开，负责人确认是有意的。
- **F. Webhook 的局域网放行与 M4 的规则**（§3.5，re-101 m5 ⑤）。M4 交接写的是“`outbound.allow_cidrs` 仅供测试，生产不能配置为绕过规则”（`handoffs/M4-closeout.md:40`）；主控裁定 4 让 Webhook 的 `webhook.allow_cidrs` 在生产可设，与它冲突。选项：
  - (1) **【选定】** 只为 Webhook 允许运维列出的网段：默认关着（空）、只收 CIDR、仍拒本机接口地址与固定拒绝表、写进 README；链接预览照 M4 的规则不变。
  - (2) 维持 M4 的规则：生产不能放行任何网段，局域网里的接收端在 v0 不支持。
  
  理由：自托管时接收端在同一局域网是真实的需要（Plane 有同类开关）；默认关着、只收网段，风险由运维显式承担。
- **G. Webhook 投递的调度**（负责人 2026-12-07 的决定，已定；P2c 整分支审查的重要 1，不属上面 12-03 的一轮）。取不到在途位的投递逐个取出、拒、snooze，一处到期的积压拖住之后所有的投递、系统事件被饿住、自动停用在繁忙时封不住（P2c 阶段记录 §4.7、§7 第 6 条）。选项：(A) 照实记为已知限制；(B) 等位的上限，等太久的投递计一次失败、不再 snooze；(C) **【选定】** 另开一段 P2d，把投递的调度重做成每个 Webhook 一条串行的链：忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用，不再按“连续 10 个用尽”。P2c 照 (A) 记为已知限制、修复轮之后合并；P2d 的设计（§12、§14 的行与新的调度一节）由它的起草写。 P2d 的设计（§3.3 的链与按时间停用、§4.2 的待投表、§12 与 §14 的 P2d 一行）由它的起草 2026-12-07 写入，预检 re-107 与复核 re-108 之后照改（链的时间片、令牌与租约、慢链的全局上限与“慢只按耗时判”、只在最后一次尝试判停用）。负责人 2026-12-07 又答了 P2d spec §7 的两问（已定，两问都选了推荐）：(1) 停用的字段与默认时长：**【选定】** `webhook.disable_after` 是时长、默认 24 小时；契约加只读的 `failing_since`；`consecutive_failures` 是连续失败的请求数；窗口照 re-107 I5 的 (a)，只在一个投递的最后一次尝试失败或被挡时判（未选：不加 `failing_since`；12 或 72 小时）。(2) 投递落后太久：**【选定】** A′，链的头一行一次没试过（`attempts = 0`）而它的 `occurred_at` 早过 `disable_after` 即停用、原因 `backlog`，待投的行随之结束（未选：按行数的上限 `webhook.max_pending`；不设上界）。
- **H. 调用日志照记网页自己的写**（负责人 2026-12-08 的决定，已定；P3a 预检 [re-109](../../reviews/re-109-M8P3a预检.md) I4，主控以 AskUserQuestion 问，负责人取推荐）。网页自己在后台发的写——打开页面记的最近访问、显示偏好、编辑描述时停手 1.5 秒一次的自动保存——照起草的估计约占一个人的写的八成（P3a spec R9）。选项：(A) **【选定】** 照记：调用日志记每一个通过认证的写，会话与 PAT 一样（§3.8 `:188` 不变），没有例外的名单，“每个写一行”可以逐个操作地验证；README 写明量（约每人每天 500 行、存 30 天，P3a 的 T10 以实测写实）与上界（每个凭据照 `ratelimit.authenticated` 一天至多约 173 万行）；页面要筛由 P4 定。(B) 不记网页的这几类：规则多一张例外的名单，同一个接口经令牌调也一样不记。(C) 只记令牌的写：回到 Plane 的范围（只记 API Key），偏离总体设计 §6.6 更远。T10 的实测只把数写实，不再是问不问的条件。
- **I. 对外接口文档的地址与缓存**（负责人 2026-12-09 的决定，已定；P3b spec §7 的 Q1 与 P3b 预检 [re-111](../../reviews/re-111-M8P3b预检.md) I4 的 Q2，主控以 AskUserQuestion 问，负责人都取推荐）。Q1，文档页的地址：(A) **【选定】** 照 §3.9 用 `/api-docs`，`api-docs` 进工作区地址的保留名单（`[app]` 段）——以后新建名叫 `api-docs` 的工作区被拒，v0 之前没有已发布的实例、没有要迁的；(B) 改用已保留的 `/docs`，不多占名字。Q2，`GET /api/v0/openapi.json` 让不让浏览器缓存：(A) **【选定】** 这一个公开操作答 `Cache-Control: no-cache`——浏览器存一份，每次带 `If-None-Match` 重验，没变答 304、约 0.6 MB 的体不重传；它是总体设计 `docs/v0/v0-design.md:470`“`/api/` 下的回答不能被缓存”的特意例外（那条规矩为带凭证、各人不同的数据而定，这份文档公开、不带凭证、对谁都一样），P3b 的 T12 在那一句加“除外”的半句，T7 以格与变异核 `no-cache` 与 304；(B) 照 `no-store`，文档页每开一次传约 0.6 MB，`ETag` 只给自己存一份的脚本用。
- **J. 对等验收的两个闭名单的理由类**（负责人 2026-12-12 的决定，已定；P6 spec §7 的 Q1 与 P6 预检 [re-117](../../reviews/re-117-M8P6预检.md) §5 的问题 2，主控以 AskUserQuestion 问，负责人都取推荐）。Q1：G20、H21、K17、K19 归第四个理由类“收尾与发布”，闭名单写死在检查里，恰许这四个（别的编号用它、或这四个里有不用它的，检查都失败），理由写由谁守；K14、K16 不在其中，与 K13、K15 一样由 P7 的各段补版本或归类。Q2：G17、H18 以已有故事里调同一个数据库断言的格成对（G17 经 G5、G12，H18 经 W3，只核工作区删除的盖章），标题照实；H19 不成对，理由“横切的规则，由 Go 测试逐格核”，归只许 H19 的闭名单类。
- **K. 发布构建在分支上怎样验证、镜像的名字与标签**（负责人 2026-12-12 的决定，已定；P7a spec §7 的 Q1、Q2 与 P7a 预检 [re-119](../../reviews/re-119-M8P7a预检.md)，主控以 AskUserQuestion 问，负责人都取推荐）。Q1：`workflow_dispatch` 要工作流已在默认分支上，分支上的 `release-build.yml` 不能手动触发。选项：(A′) **【选定】** 给 `release-build.yml` 加推送触发（改到发布相关的文件或依赖时跑）；推送与手动触发时每种架构在自己的原生 runner（`ubuntu-24.04`、`ubuntu-24.04-arm`）上各自构建与冒烟，**不上传任何东西**（没有制品、没有可下载的东西）；只有被 `release.yml` 调用时才一次构建、上传、在两种 runner 上冒烟上传的那一份——发布的全路，第一次在 P8 的预演里跑。代价照实：arm 的 runner 上多一次前端构建；平时的检查运行验的不是发布的全路；它是新的、自动运行的工作流，红了不挡合并。路径过滤按每次推送的差算，所以 P7a 的完成标记是合并之后 main 上的那一次检查运行（P7a spec §2.12）。（(A′) 取起草的 (A) 的推送触发与 (C) 的不上传。未选：(A) 推送触发、检查运行也一次构建并上传、制品留 1 天；(B) 不加推送触发，合并之后主控手动触发一次；(C) 同 (B)，另改为每种架构各自构建、不上传。）Q2：(A) **【选定】** 镜像 `ghcr.io/open-nerve/nerve`，只打版本号、没有 `latest`（compose 固定一个版本，升级是有意的一步）；每版三个标签：`X.Y.Z`（多架构）、`X.Y.Z-amd64`、`X.Y.Z-arm64`。包靠镜像的 `source` 标签关联仓库，第一次推送默认私有，设公开是发布那天负责人的事（B1）。未选：(B) `ghcr.io/open-nerve/nerveproject`（随仓库名）；(C) 另加 `latest`。（P7c 注：Q1 的“分支上不能手动触发”是 P7a 时的前提——那时 `release-build.yml` 还不在 main 上；P7c 时它已在 main 上，分支上手动触发的障碍只剩“不 `gh workflow run`”的规矩，[P7c spec](specs/P7c-measure-agpl.md) §7 Q1、re-123 I2。）
## 附录 A. 204 行的去向

“去向”为 M8 的阶段或“v0 后”；v0 后的行的“说明”是移入清单时的验收条件（照原条缩写，完整的以原交接为准）。带 * 的 8 行另有余项进 v0 之后（§11.3）。阶段按预检 re-101 I7 预拆之后的写。

**M0-P3、M0-P6、M1-P5、M1、M2**

| 行 | 去向 | 说明 |
|---|---|---|
| P3-1 | P3b | lint 规则与 `servers`（§3.9） |
| P3-2 | v0 后 | 方法不对答 405：`/api/` 兜底按方法探测路由表，契约与平台测试 |
| P6-1、P6-2 | P7a | §8.1 |
| P6-3 | P1b | 照 §15 C2 只禁止对 `main` 强推与删除、不设必须检查，写明理由关闭；设置由主控在 P1b 请负责人改 |
| P6-4 | v0 后 | 出现 Docker Hub 限流时在 CI 登录或改用镜像缓存（须负责人同意）；处理人：主控（§15 B6，M0 K29） |
| B5-1 | P7c | §8.6 |
| B5-2 | P7a | §8.1 |
| B5-3 | v0 后 | 有实例的公开地址配置之后，`og:image`、`twitter:image` 为绝对地址 |
| M1-1 | P4 | 随改写消失，`--rows M8` 为空 |
| M1-2 | v0 后 | `--rows shared` 为空，或逐行写明读者（含 M4-06 的 7 行） |
| M1-3、M1-5 | P7c | §8.6 |
| M1-4 | v0 后 | oxlint 清零、警告即错误、删各包上限（M8 改到的文件照旧清零） |
| M1-6 | v0 后 | zh-CN 界面没有未翻译的文字，核对方法写明 |
| M2-1 | P3a | §3.8 |
| M2-2 | P7c | §8.5 |
| M2-3 | P7b | §8.4 |
| M2-4 | P3b | §3.9 |
| M2-5 | P2c | `e2e/fixtures/webhook.ts`（§3.4 的测试向量） |
| M2-6 | P4 | §7 |

**M3-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M3-01* | P2a | 项目事件随 §6.1；工作区、成员事件进 v0 之后 |
| M3-02 | P4 | §7 |
| M3-03 | P1a | 每段改 phase，收尾 `M8/closeout` |
| M3-04 | P8 | 发布核对清单 |
| M3-05 | v0 后 | 全应用层叠顺序核对，手机与桌面 |
| M3-06 | v0 后 | 大工作区成员、项目列表的回答大小与加载时间，据数定分页 |
| M3-07* | P4 | Webhook 详情以 id 为 key；全应用的核对进 v0 之后 |
| M3-08 | P5 | 邮箱域名一种规则（§14） |
| M3-09 | P5 | 退出不带 `next_path`，页面检查 |
| M3-10 | v0 后 | 日期本地化的决定并实现（含日历 locale、“最近”的相对时间） |
| M3-11、M3-12 | v0 后 | propel 的英文、命令面板三处文字经 `t()`（`not-found` 2026-12-25 已做） |
| M3-13、M3-14 | v0 后 | `AlertModalCore`、`CustomSearchSelect` 的文字 prop 必传，面包屑下拉框往下传 |
| M3-15 | v0 后（2026-12-27 提前做完） | 编辑器文字的翻译方式一次定并改名：编辑器直接依赖 `@nerve/i18n`，见 [frontend-changes](../frontend-changes.md) 3.6 |
| M3-16、M3-17 | v0 后 | `Toast.Close` 可及；页头按钮套按钮与 4 条警告 |
| M3-18、M3-19 | v0 后 | Firefox、Safari 的焦点与输入法核对；更多故事进 Firefox、WebKit（CI 改动须负责人同意） |
| M3-20 | v0 后 | 命令面板打开 200 毫秒内的输入不被清空 |
| M3-21* | P4 | Webhook 弹窗经 `ModalTitle`；命令面板与全部弹窗的可及名进 v0 之后 |
| M3-22–M3-24 | v0 后 | 再拒的播报、换页后的焦点、嵌套 `main` 与无名的图标，各以读屏或名字核对 |
| M3-25 | v0 后（2026-12-28 提前做完） | 嵌入文件加 `ETag` 与 304 的测试：每次复核的（`index.html`、`public/` 来的）有，带哈希的不用 |

**M4-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M4-01* | P2a | 外部事件与映射（§3.1）；标签事件进 v0 之后 |
| M4-02 | P2c | §3.5 |
| M4-03 | P7b | §8.3、§8.4 |
| M4-04 | v0 后 | 容量方案（池、K、进程、任务并发的实测）与 `users set-email` 的 `lock_timeout` |
| M4-05 | v0 后 | 规模路线的决定（新索引须负责人） |
| M4-06* | P7c | 不引入 CDN 的 CSP 与第三方请求的全应用核验、许可证（§8.6，re-101 m12 ③）；全应用的文字 prop、`ModalTitle`、焦点、复制失败的如实提示、7 行动态死成员进 v0 之后 |

**M5-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M5-01–M5-03 | P7b | §8.3、§8.4 |
| M5-04w | P2c | 附件增删各投一次 `issue.updated`、回滚不投、重试幂等、没有签名地址 |
| M5-05 | P8 | 发布候选上逐项运行，原件入发布记录 |
| M5-06a | P7b | 发布说明列前两条限制 |
| M5-06b | v0 后 | 统计陈旧的清理、并发软删的邻域延迟、多进程公平的复核 |
| M5-06c | v0 后 | WebKit F8 的 `filechooser` 间歇，查因或记 |
| M5-06d | P2c | `TestAllPeriodicJobsRun` 补 `asset.cleanup`（§4.3） |
| M5-06e、M5-06h、M5-06i | P1a | 启动任务与锁测试、I4 先等表格、F16 确认展开 |
| M5-06f | v0 后 | 脚本加载失败时不停在启动画面（提示与重试） |
| M5-06j | v0 后 | 一百行首绘的三选一与 6× 降速的前后对比（依赖改动须负责人） |
| M5-07 | v0 后 | 原文转交（§11.3） |

**M6-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M6-01 | P1a | 余量复核；C7 查因，查不到记入不稳清单，由 P8 复核（§12 的 P8 一行）；不由 P1a 关闭、不挪到 v0 之后 |
| M6-02 | P2a | 抽共用分页器（§4.3） |
| M6-04 | P1b | 第三路（§15 C1）与 lint 程序按锁定版本与校验和缓存（C4） |
| M6-05 | P1a | 本机端口的说明与验证；e2e 容器端口冲突重试 |
| M6-06 | P1b | 照 §15 C4 维持在线安装，写明理由 |
| M6-07 | P1a | 查重建的原因，定 watch 对中止读的处理 |
| M6-09 | v0 后 | Firefox 字体预加载的原因与改正，或故事避开再载入 |
| M6-10、M6-11、M6-12 | v0 后 | 一帧内关通知、两份 `useLocalStorage`、项目页首读失败的重试 |
| M6-13* | P1a | 守住六个未守的故事；产品修复进 v0 之后 |
| M6-14 | P5 | 表外分组不抛错（§14） |
| M6-15 | v0 后 | 守卫认任何接收者、五个列表读者改按路由 |
| M6-16 | P1a | G2 不依赖运行的时刻 |
| M6-17 | P8 | 发布前清单 |
| M6-18 | P5 | 自动归档逐项目提交、`errors.Join`、有上限 |
| M6-19、M6-21 | v0 后 | 访客的项目设置命令、子菜单选中首行，以 Plane 为准 |
| M6-20 | v0 后 | 冻结候选两种形状的计划复核与扩展统计 |
| M6-22 | v0 后 | 富筛选的英文改键，单测 |

**M7-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M7-M8-01.1 | P7b | 增长估计写进部署文档，照 Plane 不设保留期 |
| M7-M8-01.2–.4 | P8 | 发布候选重跑与对比 |
| M7-M8-02.1 | v0 后 | 维持并在差异清单写明，或改为写时快照与组合测试 |
| M7-M8-02.2、.3 | v0 后 | 迟到的拒绝按页面守或写明维持；夏令时的半点带偏移或进已知限制 |
| M7-M8-03.1、M7-M8-04.1 | v0 后 | 原文转交（§11.3） |
| M7-M8-05.1 | v0 后（2026-12-28 提前做完） | 30 条改 `MATERIALIZED` CTE、五个模块的上限测试（`pgtest.Rescanning`），写法由 `archtest` 守着 |
| M7-M8-06.1 | P3b | §3.9 |
| M7-M8-07.1–.3、.5 | P1a | 各照原条 |
| M7-M8-07.4 | P5 | `planning` 16 个写、`asset` 4 个写逐写对到锁序测试，缺的补目录驱动的锁序测试（§12 的 P5 一行；re-102 I7 由 P1a 移来） |
| M7-M8-07.7 | P1b | 日期炸弹的扫查与显式的 `now`；`web#test` 不缓存（§15 C3） |
| M7-M8-08.1、.2 | v0 后 | 下次加行前按职责拆开，`--- PASS` 同名同数 |
| M7-M8-08.3* | P3a | 拆 `permission_matrix_test.go`；另两份进 v0 之后 |
| M7-M8-08.4 | v0 后 | `w3-workspace-settings.spec.ts` 按场景拆开（矩阵一半随 08.3） |
| M7-M8-08.5 | P1a | 契约文件不受 400 行约束（总体设计 §6.3 第 5 条），写明关闭 |
| M7-M8-09.1* | P2a | 清理一半；`deletedProjects` 进 v0 之后 |
| M7-M8-09.2、.3 | v0 后 | `csvListPaths` 由契约推出的单测；收集箱删除去掉一次归档检查 |
| M7-M8-10.1–.7 | v0 后 | B1–B5 与 100k 临时文件各照原条，或写明维持 |
| M7-M8-11.2–.5 | P1b | web 作业照 §15 C5 拆成两个；每段记各步与映像、判别法、按映像分、e2e 增量估计 |
| M7-M8-12.1–.6 | v0 后 | 被超过的读不停在加载、`SessionChangedError` 的格，各照原条 |
| M7-M8-13.1、.3、.7 | 已做（2026-12-25，发布前修复） | 一次打开只读一次整表；离开又回来不留着别的页面的行 |
| M7-M8-13.2、.4–.6、.8 | v0 后 | 列表挂载与读的去重、会话结束关弹窗，各照原条 |
| M7-M8-14.1–.5 | v0 后 | 读失败与拒绝之后的入口，各照原条 |
| M7-M8-15.1–.7 | v0 后 | 共用控件的可及名与焦点，各照原条 |
| M7-M8-16.1–.7 | v0 后 | 视图默认值的一份来源与显示，各照原条 |
| M7-M8-17.1 | v0 后 | 同名状态的选项带项目 |
| M7-M8-17.2 | P5 | 随 §15 D3 选定的 i 与 27.1 一起核 |
| M7-M8-18.1–.10 | v0 后 | 网页结构整理十项（含 `make build` 之后 `tsc` 可用），各照原条 |
| M7-M8-19.1–.3 | P5 | 自动保存的两种竞态与前提核对 |
| M7-M8-20.1–.3 | v0 后 | WebKit 预载重取、C10 负载、F16 Firefox 上传，查因或记 |
| M7-M8-20.4、.5、.8、.9、.12、.13 | P1a | 定位器、H20 的窗口、TUN 下的局域网夹具、本机 Docker 的说明 |
| M7-M8-20.6、.7 | P8 | 发布候选时全部页面配置本机一次跑完、不被注销 |
| M7-M8-20.11、.14 | v0 后 | Firefox 滚动定位警告；Playwright 升级后 Ctrl 点击的新页 |
| M7-M8-21.1、.2 | v0 后 | 归档模块页读 `isFiltered`；首页“最近”跟随预览 |
| M7-M8-22.1 | v0 后 | 随全应用核对（M4-06） |
| M7-M8-23.1 | v0 后 | 换 slug 重取工作区列表，单测与两个标签页的故事 |
| M7-M8-24.1–.3 | P5 | §15 D1、D2 选定的 (1)：两类计数的聚焦重取；`archived=true` 也列暂缓中的 |
| M7-M8-25.1–.8 | P1b | 照 §15 C1 加第三路；余量按 §9 在 P8 与收尾核 |
| M7-M8-26.1–.4 | P5 | §15 D3 选定的 i：已归档项目的状态对成员只读列出 |
| M7-M8-27.1 | P5 | 状态 store 的回落守护，两格与变异 |
