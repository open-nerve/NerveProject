# M8：开放与发布

> 状态：设计起草（2026-12-02），未预检。负责人 2026-12-02 定了范围（§15 第一条）；§15 A–E 待负责人定。
> 起点：`main@1302cb4312a54ef2eb9f4b2879db96cddbac7f10`（M7 完成，main CI 46443794839 全绿）。
> 当前文档分支为 `codex/m8-design`，根目录保持 main。常规设计、预检、实现、deep-review、`--no-ff` 集成、CI 和归档照 M5–M7 的节奏连续推进；架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。**对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。**

## 1. 目标、范围与输入

M8 是 v0 的最后一个 M（[总体设计 §9.2](../v0-design.md#92-各里程碑)）：Webhook、接口调用日志、对外接口文档页；完整的对等验收；Docker 镜像和单个可执行文件的发布、版本号的来源、备份文档与真实的恢复演练、空闲内存实测（目标：Go 进程空闲时低于 50 MB）；AGPL 合规。完成标志是发布 v0。

范围按负责人 2026-12-02 的决定：“发布必需的做完，其余挪到 v0 之后的清单”。M8 另做交接里所有影响数据正确或安全的项，以及会拖垮 CI 的不稳测试与余量；界面打磨、可访问性、翻译补全、对用户无感的性能与重构不在 M8，逐条写进 v0 之后的清单（每条带验收条件），输入交接照此关闭（§11）。

不做：Webhook 的重投、工作区管理员看的调用日志、项目级 Webhook、经出口代理的投递、工作区/成员/标签事件（都进 v0 之后的清单，§11.3）；Webhook 停用的邮件（v0 没有邮件）；`/api/` 下方法不对时答 405（v0 仍答 404，M0-P3）；darwin、windows 的可执行文件。

前置依据：[总体设计](../v0-design.md) §0、§6.6、§8.2、§9.2、§9.3；十份输入交接（§11）。Plane 的行为以只读的 `plane/` 为准，表结构以 `tools/plane-schema/plane-v1.4.2-schema.sql` 为起点。五份调研笔记在设计分支的台账 `.superpowers/sdd/M8-design/research/`（`plane-facts.md`、`server-facts.md`、`release-facts.md`、`web-facts.md`、`handoff-inventory.md`）；下文的 Plane 缺陷编号 D1–D30 指 Plane 调研 §6，交接行的编号（`P3-1`、`M5-06e`、`M7-M8-25.1` 等）指交接普查 §4。

### 1.1 设计起点事实

- **后端**（路径省去 `server/internal/`）：没有 `webhook`、`audit` 模块，也没有它们的契约（`git grep -il webhook -- server api` 为空，交接普查 §6）。领域事件 24 种，都不带资源，在写的事务里同步分发，没有 outbox（`server/internal/bootstrap/events.go:19-30`，服务端调研 §1.1、§1.3）。迭代、模块、项目只发布归档与删除，没有创建、修改的事件（服务端调研 §1.4）。写了动态却不发布事件的连带有三处：迭代转移（`modules/issue/app/cycle_transfer.go:68-75`）、迭代/模块删除时摘下成员关系（`modules/issue/app/membership_events.go:29-38`，在订阅者里）、收集箱除接受之外的分诊（`modules/issue/app/triage_intake.go:59-61`）；删除标签只软删 `issue_labels`，不写动态（`modules/issue/adapter/postgres/queries/cascade.sql:7-14`）。`platform/outbound` 只有 GET、最多跟 5 次重定向、UA 固定（`server/internal/platform/outbound/client.go:86-141`）；`outbound.allow_cidrs` 只许 test（`platform/config/validate.go:80-81`）。River 只有 `default`、`periodic` 两个队列，写死在 `platform/jobs/jobs.go:73`。按路由的中间件链是 requestMeta → deadline → bodyLimit → authenticate → rateLimit → bodyshape（`platform/httpserver/api.go:112-132`）。没有东西提供契约；契约 106 个路径、159 个操作，没有 `servers` 和顶层 `security`（服务端调研 §7）。各模块的 `app/purge.go` 有 8 份，其中 7 份逐字相同（M7-M8-09.1）。最新迁移 `00054`。
- **前端**：Webhook 的页面、store、service 都是 Plane 原样，经 `APIService` 打 Plane 的 `/api/workspaces/{slug}/webhooks/`，nerve 答 404，列表页永远转圈；`webhook.service.ts` 是 `APIService` 最后一个子类（前端调研 §1.1、§7）。调用日志、接口文档在 Plane 与 Nerve 都没有页面（前端调研 §3、§4）。帮助菜单显示 `package.json` 的 `v1.4.2`（`web/apps/web/core/components/global/version-number.tsx:8,13`），只打开仓库首页，不指向运行的提交。页面的 CSP 是 `script-src 'self'` 加内联脚本的哈希，没有 `worker-src`（`server/internal/platform/webui/csp.go:41-43`）。
- **发布**：没有 Dockerfile、发布工作流、标签与发布；仓库已公开、`main` 没有保护（发布调研 §3、§4.2）。`VERSION` 的默认值写在两处（`Makefile:38`、`server/internal/platform/buildinfo/buildinfo.go:9`），不注入提交，没有 `-trimpath`，没有关掉 cgo（发布调研 §1.1、§1.3）。`NERVE_ENV` 默认 dev（发布调研 §2.2）。没有任何内存实测；备份只有 `README.md:151` 一段与 M5-M8-03（发布调研 §5、§6）。
- **CI**（main CI 46443794839，服务端调研 §9）：第 0 路作业 1044/1500 秒（69.6%）；第 1 路 bootstrap 734.4/1200 秒（61.2%）；web 787/1500 秒；e2e 两片 1096、1213/2100 秒。慢 runner 约 1.27 倍，M7 期间第 1 路 bootstrap 在慢 runner 上到过 82.6%（P5b 的最终分支 CI，M7-M8-25）。负责人未定的 CI 与产品项见交接普查 §3.1。
- **对等**：故事编号 122 个，78 个有页面与接口两版，10 个只有接口版，17 个只有页面版，17 个是命令行、任务或未标注的；没有检查配对的工具（服务端调研 §8）。
- **Plane 不照搬的缺陷**：任何回答都算送达（D1）、退避不增长（D2）、停用的三处错误与已停用仍投（D3）、投递 id 每次重试都变（D4）、签名不覆盖发出的字节且可重放（D5）、一个字段一次投递（D6）、建后即删整批丢失（D7）、负载带邮箱（D10）、工作区级投递漏出私有项目（D11）、投递记录用 Python repr 与无界回答（D12）、记录不分页无索引（D13）、字段白名单失效与可写死列（D14、D15）、重复地址 409/400 不一致（D16）、密钥自动下载 CSV（D21）、调用日志存请求与回答体（D22–D25）、文档默认关闭（D27）、备份拷活库目录且不含密钥（D28、D29）。

## 2. 用户故事

`K` 是 M8 的故事编号。每条有接口与数据库证据，页面故事另有浏览器证据；PAT 与浏览器登录对等。

| 编号 | 行为及有区分度的拒绝路径 |
|---|---|
| K1 | 工作区管理员（会话或 PAT）建、列、取、改、删 Webhook（地址、五类事件、启用）；建与换密钥的回答只此一次带密钥，之后的读都不带；成员、访客 403，非成员 404；同工作区重复地址建与改都 409；不许的地址 422 |
| K2 | 23 种外部事件（§3.1）各投一次到订阅了它、启用着的 Webhook：负载照 §3.2，`data` 是投递时所有者读到的资源，已删的只有 `{id}`；一次修改一次投递；写回滚不投；nerve 自己的写 `actor_id` 为空；负载不带邮箱 |
| K3 | 连带的事件：迭代转移、除接受之外的分诊、关联、链接、附件各让工作项发 `issue.updated`；迭代/模块删除只发父事件；删标签、移出项目成员、表情不投（§3.1 的表） |
| K4 | 请求头与签名：`X-Nerve-Event`、`X-Nerve-Delivery`（重试不变）、`X-Nerve-Signature: t=…,v1=…` 覆盖发出的字节；接收端照 README 的做法验签通过，篡改正文或时间戳验签失败 |
| K5 | 重试与停用：非 2xx、超时、连不上照 §3.3 的间隔重试 5 次；3xx 不跟随、算失败；被地址规则挡下即终止；连续 N 次用尽重试即停用并显示原因；手动停用或删除之后排着的重试不再发出；重新启用清零 |
| K6 | 可见性（§15 A 的推荐）：所有者读不到的项目里的事件不投；所有者不再是工作区管理员时 Webhook 停用；另一位管理员重新启用即成为所有者 |
| K7 | 投递记录：每次真实的请求一行；按 Webhook 倒序游标分页，只给工作区管理员；30 天后清除；测试投递（ping）投一次、不重试、不计入连续失败 |
| K8 | 删除：删 Webhook 与删工作区之后不再投递；60 天后物理清理；删除守卫与清理目录照常通过 |
| K9 | 出站：私有、保留、本机、元数据地址都被拒（含 DNS 改指与重定向）；运维在配置里列出的 CIDR 之内的局域网接收端可达；链接预览的规则不变 |
| K10 | 接口调用日志：会话与 PAT 的每个通过认证的写请求一行（§3.8 的字段），没有请求与回答体、没有令牌头；自己读自己的（接口与个人设置页）；30 天后清除；看不到的请求照 §3.8 列明 |
| K11 | 接口文档：`GET /api/v0/openapi.json` 不登录可取；文档页不登录可开，列出全部操作，没有第三方请求、没有 CSP 违规；契约带 `servers`、`security`、许可证，启用的 lint 规则通过 |
| K12 | Webhook 页面：列表、新建、详情、密钥的显示与复制、换密钥、启用开关、删除、停用原因、投递记录子页、测试投递；被拒的提示、键盘与焦点、换会话与迟到的回答 |
| K13 | 版本与源码：`nerve version`、`GET /instance` 的版本、提交与源码地址；帮助菜单显示版本并链接运行提交的源码；各 `package.json` 的许可证字段 |
| K14 | 发布物：两种架构的静态可执行文件只配 Postgres 即可运行；镜像以非 root、prod 运行，带健康检查；照 README 从空库经示例 compose 起到登录、建工作区 |
| K15 | 备份与恢复演练：库、文件与密钥备份到新库新目录之后 nerve 能起、数据读得回（工作项、附件的字节、PAT、Webhook 验签）；换了密钥则 Webhook 停用为“密钥不可用”、换密钥后恢复；清理不删仍被引用的对象 |
| K16 | 内存：§8.5 的测法下空闲 RSS 低于 50 MB，或数与可选做法交负责人；M2 交接的六项数字 |
| K17 | 对等：每个故事编号要么有页面与接口两版、调同一组数据库断言，要么写明没有另一版的理由；机械检查守住 |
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
| 不投递 | `issue.reaction_*`（不写动态，Plane 也没有）；`workspace.deleted`（Webhook 随工作区删除） | — |

迭代、模块的成员变化以 `issue.updated` 的 `cycles`、`modules` 变化出现，不另设 Plane 映射了却从不发出的 `cycle_issue`、`module_issue`（D8）。

**原则：一次写了 `issue_activities` 行的改动，就发布 `issue.updated`。** 逐个连带的决定（起草人按原则逐项定，§14）：

| 连带 | 写动态 | 决定 |
|---|---|---|
| 迭代转移 | 是（每个被移的工作项一行 `CycleMoved`） | 发布：每个被移的工作项一个 `issue.updated`（变化 `cycles`），批量发布；通知照旧不通知（迭代的变化不可通知，M7 设计 §3.2） |
| 收集箱的拒绝、暂缓、取消暂缓、标重复 | 是（`field = intake`） | 发布 `issue.updated`（变化 `intake`）；通知的订阅者只认它列出的变化（`modules/notification/domain/changes.go:14-38`），P2a 以测试钉住不多发通知 |
| 关联、链接、附件 | 是 | 已有内部事件，Webhook 映射为 `issue.updated`，不加发布点（M5-M8-04） |
| 自动归档 | 是 | 已发布 `issue.archived`，`actor_id` 为空 |
| 迭代/模块删除摘下成员关系 | 是，但在 issue 的订阅者里 | **例外**：不逐项发布，只投 `cycle.deleted`、`module.deleted`。订阅者不再发布（`membership_events.go:29-38`），批量连带只发父事件是 M4 交接 M8-01 的规则 |
| 删除标签摘下 `issue_labels` | 否 | 不发布；标签事件进 v0 之后的清单（M8-01 的标签一句随之指向那里） |
| 移出项目成员 | 不动工作项 | 不发布；成员事件进 v0 之后的清单 |
| 删除项目、工作区 | — | 只发父事件（M8-01）：投 `project.deleted`，`workspace.deleted` 不投 |

### 3.2 负载

```json
{"id": "<事件 id>", "type": "issue.updated", "occurred_at": "…", "workspace_id": "…",
 "actor_id": "…或 null", "data": {…}, "changes": [{"field": "state", "old_value": "…", "new_value": "…"}]}
```

- `id` 是事件 id（UUIDv7），同一事件投到几个 Webhook 都一样；每个投递另有 `X-Nerve-Delivery`（§3.4）。`occurred_at` 是事件的业务时刻。
- `data` 是这个资源单个读接口的回答，以 Webhook 的所有者为读者，在每次尝试时读（Plane 也在投递时读，服务端调研 §1.5）：工作项照 `GET /issues/{id}`，评论照评论列表的一项，迭代、模块、项目照各自的单个读。资源已不存在、或是删除事件，`data` 只有 `{"id": …}`，照样投递（Plane 建后即删会整批丢，D7）。资源在但所有者读不到，这次不投（§3.6）。
- `changes` 来自事件：一次写一次投递、带这次写的全部变化（D6）；字段名与动态的字段一致；不带 HTML（描述的变化只给字段名，全文在 `data` 里）、不带提及；只改了 `sort_order` 的写不投（没有动态，与通知同一做法）。逐类型的变化清单由 P2a 的 spec 定。
- 账户只出现 id，不带邮箱（D10）；`data` 里若有账户摘要，P2b 核对其中没有邮箱。

### 3.3 投递、重试与停用

- **投递任务在写的事务里排**：订阅者 `webhook_enqueue_deliveries`（`HandleAll`）把事件映射为外部类型，没有外部类型或没有要投的变化就什么都不做；否则以一次带索引的查询读这个工作区启用着、订阅了这一类的 Webhook，用 `InsertManyFastTx` 每个 Webhook 一个 `webhook.deliver` 任务。参数只带投递 id（新的 UUIDv7）、事件 id、外部类型、时刻、工作区、项目、执行者、资源的类与 id 和变化，不带 HTML。写回滚则任务一同消失；River 的任务就是持久的记录，不需要 outbox（总体设计 §6.3 第 3 条）。nerve 自己的写以最低优先级插入（通知的先例）。
- **专用队列**：新队列 `webhook`，worker 数 `jobs.webhook_workers`（起草人提议默认 5）。慢的接收端只占这个队列，不挤通知与分批删除的 `default`（服务端调研 §3）。任务的 `Timeout` 显式给出。
- **每次尝试**：读 Webhook（已删、停用、这一类已关掉则结束，不发请求）；所有者已不是工作区的有效管理员则停用（原因 `owner_not_admin`）并结束；解不开密钥则停用（`secret_unavailable`）并结束；以所有者读资源（读不到则结束）；序列化一次、签名、经 `outbound` POST；写一行投递记录；2xx 为成功。Plane 的发送从不复核 `is_active`（D3），这里每次都复核。
- **成功只认 2xx**：其余状态（含 3xx，重定向不跟随）、超时、连不上都算失败并重试；被地址规则挡下（`ErrBlocked`）当次终止，算作用尽重试。
- **重试**：`MaxAttempts` 6（一次加重试 5 次），间隔由 worker 的 `NextRetry` 按配置 `webhook.retry_delays` 给出。起草人提议默认 1 分、5 分、30 分、2 小时、6 小时，各加减 10% 的抖动，合计约 8 小时 36 分，覆盖接收端一次部署或一个晚上的故障（River 默认曲线合计约 16.6 分钟，服务端调研 §3）。test 配置全部 1 秒。
- **自动停用**：一次投递用尽重试，Webhook 的 `consecutive_failures` 加一；任一投递成功清零；达到 `webhook.disable_after`（起草人提议默认 10）即停用，原因 `failures`。理由：用尽重试本身已是约 8.6 小时次次失败；要求连续 10 次中间没有一次成功，接收端只对某一种负载出错时不会因此停用，确实没了的地址在繁忙的工作区里几小时内停用、在安静的工作区里慢一些而代价也小。Plane 一次用尽即停用、每个在途投递各发一封邮件（D3、D17），这里不发邮件，状态显示在页面上。
- **次序**：不保证（Plane 也不保证）；接收端以 `X-Nerve-Delivery` 去重、以 `occurred_at` 排序，README 写明。

### 3.4 请求头、签名与密钥

- 请求头：`Content-Type: application/json`；`User-Agent: Nerve-Webhook/<版本>`；`X-Nerve-Event: <外部类型>`；`X-Nerve-Delivery: <投递 id>`，重试不变（D4）；`X-Nerve-Signature: t=<unix 秒>,v1=<十六进制>`，`v1` 是以密钥对 `"<t>.<正文字节>"` 的 HMAC-SHA256，正文就是发出的那份字节（D5）。`t` 取运行时钟。README 给出验签的做法，并建议接收端拒绝 `t` 与当前相差 5 分钟以上的请求（防重放）。
- 密钥：`nrv_whs_` 加 32 字节随机数的 base64url（起草人：前缀与 `nrv_pat_` 同一做法，便于密钥扫描）。只在建与换密钥的回答里出现一次，之后的读都不带。换密钥立即生效，没有重叠期；排着的重试按发送时的密钥签名。网页只显示、复制，不自动下载 CSV（D21）。
- 保管：AES-256-GCM 加密后存库。加密密钥由实例的签名密钥按用途 HKDF 派生（与刷新令牌、邀请、文件的 MAC 同一条派生路径，`server/internal/modules/identity/adapter/signing/mac.go:16,36`，发布调研 §5）；行里另存派生密钥的指纹。解不开（签名密钥换了或丢了）时，该 Webhook 停用为 `secret_unavailable`，管理员换密钥即恢复。
- **对备份的后果**：签名密钥从此是 Webhook 的数据所必需的。只恢复库而没有同一把密钥，全部 Webhook 停用到各自换密钥为止；README 的换密钥一节（`README.md:157-164`）加上这一条。

### 3.5 出站与 SSRF

- 投递经 `platform/outbound`，加一种 POST 用法，不另建 `http.Client`（M4 交接 M8-02）：沿用同一套地址规则、全部 DNS 候选的检查、固定 IP 拨号、TLS 与错误分类；不跟随重定向（3xx 作为回答交回）；整次调用 10 秒；回答体只留前 4 KiB、超出不算错；UA 与请求头由调用方给。`Proxy` 仍为空：需要出口代理的部署不能投递，写进发布说明的已知限制（v0 之后的清单一行）。
- 地址：只许 http、https，不带凭据与 zone，端口为数字（`outbound/client.go:143-166`），不长于 1024 字符（D16 的长度）。建与改时校验语法并解析（每个候选都要被允许，否则 422 `webhook.url_not_allowed`，文字不说明原因），每次投递在拨号时再检一次（DNS 改指）。
- 局域网接收端：运维在配置里列出可达的网段 `webhook.allow_cidrs`（只在配置文件或环境变量，没有界面）；prod 也可设（`outbound.allow_cidrs` 仍只许 test）。落在其中的地址越过特殊地址段的规则；配置校验拒绝 `0.0.0.0/0`、`::/0` 与含链路本地段（`169.254.0.0/16`、`fe80::/10`，云的元数据地址在其中）的前缀。只收 CIDR，不收主机名（起草人，§14）：主机名的白名单信的是 DNS 此刻的回答。链接预览的规则不变。

### 3.6 管理、可见性与删除

- **谁管**：工作区管理员，会话与 PAT 一样（账户不区分使用者，总体设计 §0.2；Plane 只许会话）。
- **所有者**：建它或最后一次重新启用它的管理员（`owner_id`）。按 §15 A 的推荐：只投所有者在投递那一刻读得到的项目里的事件，每次尝试按读权限复核（通知的先例，M7 设计 §3.3）；`project.deleted` 按删除前所有者是不是这个项目的有效成员判定（读法由 P2b 的 spec 定）。所有者不再是工作区的有效管理员（降级、离开、被停用）时 Webhook 停用；另一位管理员把它重新启用，即成为新的所有者，之后按他的可见投递。
- **状态**：`is_active` 与停用原因（`failures`、`owner_not_admin`、`secret_unavailable`；手动关掉时原因为空），页面显示。重新启用清零连续失败与原因。
- **唯一**：同一工作区未删除的 Webhook 地址不重复；建与改都答 409 `webhook.url_taken`（Plane 建答 409、改答 400，D16）。
- **删除**：删 Webhook 是软删，排着的投递在下一次尝试时看到已删即结束。删工作区时，Webhook 模块的订阅者在删除的事务里软删这个工作区的 Webhook（一条 UPDATE，行数小）。60 天后物理清理（§4.3）。

### 3.7 投递记录与测试投递

- 每次真实发出的请求写一行 `webhook_logs`（JSON 与真实状态，D12）：投递 id、事件 id、外部类型、第几次、地址、请求头、请求体（至多 64 KiB，另记是否截断）、回答状态或错误类（超时、连不上、被挡）、回答体前 4 KiB、耗时。结束而没发请求的尝试（已删、停用、读不到）不写：写了会让管理员看到所有者读不到的项目里发生过事件。数字是起草人的提议。
- `GET /webhooks/{webhook_id}/deliveries`：倒序游标分页（D13），工作区管理员可读。保留 30 天（`webhook.log_retention`，Plane 14 天）。
- 测试投递 `POST /webhooks/{webhook_id}/ping`：答 202，投一个类型为 `webhook.ping`、`data` 为 `{webhook_id}` 的投递；只尝试一次、不计入连续失败；停用着的 Webhook 也可以测。重投（redeliver）进 v0 之后的清单。

### 3.8 接口调用日志（`audit`）

- **挂点**：一个按路由的中间件，紧接在 rateLimit 之后（`api.go:122-129` 的 `inOrder`），所以 bodyshape 的 400 也记；`API.Middlewares` 的顺序测试核对（M2 交接 §1）。
- **记什么**：通过认证的写请求（POST、PUT、PATCH、DELETE），会话与 PAT 一样：方法、路由模式（`r.Pattern`）、路径（不含查询串）、状态、耗时、执行者 id、凭据种类（会话或 PAT）与 PAT 的 id、客户端 IP（`RequestMetaFrom`，按 `server.trusted_proxies` 取，不信第一跳 `X-Forwarded-For`，D24）、UA（至多 512 字符）、请求 id。
- **不记什么**：请求体与回答体（登录与改密码的密码、刷新令牌、新 PAT 的值都在体里），任何请求头（令牌头因此不会入库）。Plane 存两种体、只遮三个头（D22）。
- **写法**：审计模块里一个进程内的写入器：有界缓冲（起草人提议 1 万条），每秒或满 500 条批量写一次（sqlc 的 `unnest` 批量插入）；缓冲满则丢弃并计数，至多每分钟一条 WARN。停机时在 HTTP 排空之后、连接池关闭之前写完（`bootstrap/app.go:222-263`）。进程崩溃至多丢一秒，不与业务写同一事务。
- **看不到的请求**（已知限制，写进发布说明与差异清单）：401 与 429（在它之前就结束）；路径参数格式错的 400（生成的包装先答）；未知的 `/api/` 路径；原始文件传输（`TransferMiddleware`，不经这条链）；没有执行者的公开写（注册、登录、续期、退出）。
- **谁读**：每个人读自己的：`GET /me/api-calls`（游标分页）与个人设置“开发者”下、API 令牌旁的一页。工作区管理员看的视图进 v0 之后的清单：路径不带工作区（如 `/issues/{id}`），记下工作区要逐请求查归属。保留 30 天（`audit.retention`）。

### 3.9 对外接口文档

- **契约的文件**：`GET /api/v0/openapi.json`，公开。字节由 `make gen` 把打包后的 `api/dist/openapi.yaml` 转成 JSON，写进 `server/internal/platform/apidoc/openapi.json`，入库、由 `make gen-check` 守住、`go:embed` 嵌入，所以单纯 `go build` 也带着它（网页则不然，发布调研 §1.2）。用 JSON：渲染器原生读它，浏览器里不必带 YAML 解析器（起草人）。它是 instance 模块契约里的一个公开操作，字节由 bootstrap 从 `platform/apidoc` 交给它（今天 `/api/` 下只有契约里的路由，其余答兜底的 404，服务端调研 §7）。
- **契约补齐**（M0-P3）：`servers: [{url: "/"}]`——相对地址，即提供这份文件的实例本身（路径都以 `/api/v0` 开头，`api/openapi.yaml:37-38`），不需要配置；顶层 `security` 默认 `bearer`，逐操作的写法保留；`info.license` 为 `AGPL-3.0-only`。`redocly lint` 的规则在 P3b 逐条跑出命中数再定启用哪些，启用的进 `make gen-check`。
- **文档页**：网页的 `/api-docs`，不登录可开，单独的懒加载块；渲染器从 npm 打进构建，不用 CDN（M2 交接 §4）；在现有 CSP 不改的前提下工作——`worker-src` 未设、回落到 `script-src 'self'`，所以以 `blob:` 起 worker 的搜索会被挡（前端调研 §4）。渲染器在 P3b 的第一个 Task 以证据选（候选 Redoc、Swagger UI、Scalar、RapiDoc）：CSP 违规 0、第三方请求 0、块的大小、全部操作可见、键盘可用、许可证与 AGPL 相容。帮助菜单加“API 文档”。
- 方法不对仍答 404（P3-2 进 v0 之后的清单）。契约测试不再把契约的默认值写回请求（M7-M8-06.1，P3b）：文档公开的默认值要由服务端自己兑现。

### 3.10 权限

新的动作在 `access/domain/rules.go`。

| 动作 | 级别 | 角色 | 用例的相对规则 |
|---|---|---|---|
| `webhook.read`（列、取、投递记录） | 工作区 | 管理员 | — |
| `webhook.write`（建、改、删、换密钥、测试投递） | 工作区 | 管理员 | 重新启用者成为所有者（§3.6） |
| 投递时的可见 | 项目 | 所有者的读权限 | 每次尝试复核（§15 A） |
| `GET /me/api-calls` | 账户 | — | 只读自己的；契约标签 `audit` 照 `identity` 列入矩阵的豁免（账户级，`permission_matrix_test.go:44-55`） |
| `GET /api/v0/openapi.json`、文档页 | 公开 | — | 不要令牌 |

看不到的一律 404，看得到但没权限 403。Webhook 的矩阵行放在新文件 `permission_matrix_webhook_test.go`；审计模块没有动作，进 `actionlessModules`（`bootstrap/actions_test.go:37-49`）。

## 4. 数据、模块归属与删除图

### 4.1 模块归属

- **`webhook`**（新模块，总体设计 §6.2 已预留）：`webhooks`、`webhook_logs` 两张表；事件到外部类型的映射（纯规则，在 `domain`）；投递的订阅者、`webhook.deliver` 与 `webhook.ping` 的 worker；管理与投递记录的接口。资源的渲染、所有者的角色与可见、密钥的派生都经端口（§6.3）。
- **`audit`**（新模块，同上）：`api_activity_logs` 一张表、写入器、读自己的接口。中间件在 `platform/httpserver`，它声明的写入端口由审计模块实现。

### 4.2 表（迁移从 `00055` 起，`<v>_<模块>_<表>.sql`）

| 表 | 模块 | 要点 |
|---|---|---|
| `webhooks` | webhook | `workspace_id`（`CASCADE`）、`url varchar(1024)`、`secret_ciphertext bytea`、`secret_key_id`（派生密钥的指纹）、`owner_id`（`CASCADE`，账户从不物理删除）、五个事件开关、`is_active`、`disabled_reason` CHECK 三值或空、`consecutive_failures`、审计列与 `deleted_at`；部分唯一 `(workspace_id, url) WHERE deleted_at IS NULL`；部分索引 `(workspace_id) WHERE is_active AND deleted_at IS NULL` 供事务里的查询。删去 Plane 的明文 `secret_key`、`is_internal`、`version`（D15） |
| `webhook_logs` | webhook | `webhook_id`（`CASCADE`）、`delivery_id`、`event_id`、`event_type`、`attempt`、`request_url`、`request_headers jsonb`、`request_body`、`request_truncated`、`response_status`、`error_kind` CHECK、`response_body`、`duration_ms`、`created_at`；索引 `(webhook_id, created_at DESC, id DESC)` 与 `(created_at)`。删去 Plane 的 `workspace_id`（经 Webhook 归属）、`request_method`（恒为 POST）、`response_headers`、`retry_count`（改为 `attempt`）、`deleted_at` |
| `api_activity_logs` | audit | `actor_id`、`credential_kind` CHECK（session、pat）、`api_token_id`（PAT 时必有，不是外键：记录比令牌活得长）、`method`、`route`、`path`、`status`、`duration_ms`、`ip inet`、`user_agent`、`request_id`、`created_at`；没有外键与工作区；索引 `(actor_id, created_at DESC, id DESC)` 与 `(created_at)`。删去 Plane 的 `token_identifier`、`query_params`、`headers`、`body`、`response_body`（D22、D23） |

每条指向 `workspaces`、`webhooks` 的外键有不带条件的索引；运行时授权逐表加进 `deploy/runtime-grants.sql`；plane-diff 逐表登记（第四节的两行改写）。

### 4.3 删除图、清理与保留期

- **删工作区**：`webhooks` 是 `workspaces` 的下级，按删除守卫（`bootstrap/workspace_deletion_test.go:25-41`，从 `pg_constraint` 读每条指向 `workspaces` 的外键）在 `seedWorkspace` 里种一行，由 Webhook 的订阅者在删除的事务里软删；不加豁免。`webhook_logs` 只指向 `webhooks`，不在守卫的范围。
- **60 天清理**：`webhooks` 有 `deleted_at`，恰有一个清理者；`TestPurgeCatalogCoversTablesAndIncomingKeys` 的表数由 37 改为 38（`bootstrap/purge_catalog_test.go:154`）。清理用 P2a 先抽出的共用分页器（§12 P2a 第一件，M6-M8-02、M7-M8-09.1）：今天七份逐字相同的 `app/purge.go`，不加第八份（起草人，§14）。到期的 Webhook 被物理删除时，它残留的记录随外键连带删除。
- **30 天保留**：一个周期任务 `cleanup.expire_logs`（`periodic` 队列，起草人提议每小时、每批至多 1000 行、带运行预算），经两个模块的端口分批硬删 `webhook_logs`、`api_activity_logs` 中早于保留期的行；分批锁用 `MATERIALIZED` 的 CTE（M7-M8-05 的教训用在新代码上）。test 配置间隔 2 秒。`all_periodic_jobs_test.go` 的清单加它，并补上漏掉的 `asset.cleanup`（M5-06d）。

## 5. 接口

一个模块一个文件：`api/modules/webhook.yaml`、`api/modules/audit.yaml`；文档的文件进 `api/modules/instance.yaml`。

| 接口 | 说明 |
|---|---|
| `GET /workspaces/{slug}/webhooks`、`POST /workspaces/{slug}/webhooks` | 列表集合型、不分页（每个工作区几个）；建答 201，回答多一个只此一次的 `secret` |
| `GET /webhooks/{webhook_id}`、`PATCH /webhooks/{webhook_id}`、`DELETE /webhooks/{webhook_id}` | 改只收 `url`、`is_active`、五个开关；删 204 |
| `POST /webhooks/{webhook_id}/regenerate-secret` | 200，回答带新的 `secret` |
| `POST /webhooks/{webhook_id}/ping` | 202 |
| `GET /webhooks/{webhook_id}/deliveries` | 游标分页 |
| `GET /me/api-calls` | 自己的调用，游标分页，可按 `api_token_id` 筛 |
| `GET /openapi.json`（即 `/api/v0/openapi.json`） | 公开，`security: []` |
| `GET /instance` 加 `source_url` | 运行版本的源码地址（§8.6） |

错误按 RFC 9457 与模块前缀，每个操作写明 `x-problem-codes`，新码进 `error-messages.ts` 与两份 `errors.json`。新码至少有 `webhook.not_found`、`webhook.url_taken`（409）、`webhook.url_not_allowed`（422 字段错误）；P 段的 spec 定全集。外部事件的负载在契约里以 OpenAPI 3.1 的 `webhooks:` 根描述（前端的 `schema.gen.ts` 今天在这一项是空，前端调研 §9），文档页随之显示。

## 6. 跨模块协作、事件与任务

### 6.1 新的发布点（P2a）

- planning：`planning.cycle_created`、`_updated`、`_unarchived`，`planning.module_created`、`_updated`、`_unarchived`；变化照各自的字段，模块的负责人与成员算在 `_updated` 里。迭代进度的冻结（系统写的派生数据）不发布。
- project：`project.created`、`project.updated`、`project.unarchived`。
- issue：迭代转移在它的事务里批量发布 `issue.updated`；分诊（接受之外）发布 `issue.updated`（§3.1）。
- 只加事件与变化，不改已有事件；事件形状的测试同改；通知、导航、资产现有的订阅者不因新事件多做事，各以测试钉住；P2a 测 M4 的写入基准前后（M7/P1b 的先例）。

### 6.2 订阅者与任务

- `webhook_enqueue_deliveries`（§3.3）与 `webhook_forget_deleted_workspace`（§4.3），注册在现有订阅者之后。
- 任务：`webhook.deliver`、`webhook.ping`（`webhook` 队列）；`cleanup.expire_logs`（`periodic`）。都登记 `EnqueuedKinds` 并各有 worker、显式 `Timeout`。

### 6.3 端口

- issue、planning、project 各导出一个渲染端口：给定读者与资源 id，以本模块自己的读用例与授权得出回答的 JSON（用本模块 `adapter/http` 的映射与生成类型），并答“不存在”“读不到”。Webhook 模块只依赖自己声明的 `Renderer` 小接口，不 import 别的模块（总体设计 §6.3 第 2 条）。
- 所有者是否仍是工作区的有效管理员：以 `shared.Authorizer` 判他对这个工作区的 `webhook.write`（同一张规则表），不另开端口。project 给 webhook：项目删除前某账户是否有效成员（`project.deleted` 的判定）。
- identity 经 bootstrap 给 webhook：按用途派生的加密密钥与它的指纹（同刷新、邀请、文件 MAC 的做法）。
- platform 给 audit：中间件声明写入端口与“从 ctx 读执行者”的小接口，`shared` 的类型按结构满足、bootstrap 编译期断言（总体设计 §6.3 第 6 条：platform 不依赖 shared）。
- 所有端口由 bootstrap 适配；跨模块的 SQL 联表一律不做。

### 6.4 平台的改动

- `platform/jobs`：队列由配置给出（`default`、`periodic`、`webhook`），不再写死两个（`jobs.go:73`）。
- `platform/outbound`：POST 用法与按实例的允许网段（§3.5）；Webhook 用同一类型的第二个实例，规则与链接预览的那个各自独立。
- `platform/httpserver`：审计中间件的位置、端口与顺序测试（§3.8）。
- `platform/apidoc`（新）：嵌入的契约文件，经 bootstrap 交给 instance 模块的 `openapi.json` 操作。
- `cmd/nerve`：`nerve healthcheck` 子命令（§8.2），不构造服务与任务（`archtest` 的 `TestCommandsComposeNoServerAndNoJobs`）。

## 7. 前端

- **Webhook 页面（P4）**：服务、store、类型改写到生成的客户端与 v0 §7.7 的形状（会话分代、`useSessionSWR`、`Reconciled`、`oneAtATime`、地址只从路由），删去手写的 `IWebhook` 与 `TWebhookEventTypes`、router store 的 `webhookId`、密钥的 CSV（`web-hooks/utils.ts`）。事件的选择照五类开关重写。详情页以 Webhook 的 id 给子树 key（M3 交接 §2）；投递记录是详情页的子路由 `…/settings/webhooks/:webhookId/deliveries`，由 `/settings/webhooks` 的门守着（前端调研 §2）。页面显示停用原因、测试投递按钮。交接里这一领域的各条照做：`errorMessageKey`、`useCopyText`（删 `copy-hook` 的例外）、`useRouteWorkspace`、`t()`、`FieldError` 与 `aria-invalid`、一个字段一种规则的地址框、`ModalTitle`（M3 交接 §1、§4）。
- **删除的连带（P4）**：`webhook.service.ts` 改写之后，`APIService`（`web/apps/web/core/services/api.service.ts`）、`core/lib/api-request-url.ts` 与它的测试、`axios` 依赖都成死码，一并删除；以 `APIService.prototype` 当探针的两个测试帮手改写（前端调研 §7）。关键词：加 `old-webhook-urls`（锚在 `/api/workspaces/`，带命中与不命中的样例，`old-favorite-urls` 的先例）；`workspace-address-route` 的文件表加入改写后的三个文件，先把 `currentWorkspace` 这个名字改掉（M3 交接 §1）；`copy-hook` 的例外删除。
- **调用日志页（P4）**：个人设置“开发者”一组加 `api-calls` 一页，挨着 API 令牌（类型联合、`PROFILE_SETTINGS`、页面表、图标与导航测试，前端调研 §5）。
- **文档页（P3b）**：`/api-docs`，不经登录的包装层；帮助菜单加“API 文档”。
- **版本与源码（P7）**：帮助菜单的版本改读 `GET /instance` 的 `version`、`commit` 与 `source_url`，显示“Nerve v0.1.0（`abc1234`）”并给“源代码”入口；`version-number.tsx` 不再导入 `package.json`。帮助菜单的按钮套按钮（M3-17）不在 M8，只加项、不改它的结构。
- 中英文同一提交加键；改到的文件 oxlint 为零（Webhook 两条警告随改写清掉，前端调研 §9）；这一领域的死成员随改写消失（M1-1）。

## 8. 发布

### 8.1 版本与构建

- **唯一来源**：发布的版本取自标签：`v0.1.0` 即 `VERSION=0.1.0`。默认值只留 `Makefile` 一处（`VERSION ?= 0.1.0-dev`）；`buildinfo` 不再写版本的默认值，没有注入时报 `unknown`。CI 注入 `0.0.0-ci.<运行编号>` 的检测照旧（M0-P6）。
- **校验与引用**：`VERSION` 在 Makefile 里按语义化版本校验，`-ldflags` 与 `NERVE_VERSION` 都加引号（`Makefile:39,150,166`）。
- **提交**：`-X …buildinfo.commit=$(COMMIT)` 注入，没有 `.git` 的构建也能报出提交；没有注入时回落到 Go 的 VCS 印记。
- **静态与可复现**：`CGO_ENABLED=0 go build -trimpath`；起草人另加 `-s -w`（栈追踪不受影响）。目标 linux/amd64、linux/arm64。发布物一律经 `make build`，不会出现不带网页的程序（发布调研 §8.3）。
- 来自 Plane 的 `package.json`（今天 12 个仍是 `1.4.2` 与 `"license": "AGPL-3.0"`，`git grep`；M1 收尾时是 13 个）的 `version` 改为 `0.0.0`（私有、从不发布，网页不再读它）、`license` 改为 `AGPL-3.0-only`（M1-3、B5-2）。

### 8.2 镜像与示例部署

- **镜像**：多架构，基于 `distroless/static` 的 nonroot 版本并按摘要固定（它自带 CA 证书与 tzdata，P7 核实；`outbound` 依赖系统根证书，发布调研 §1.3）。镜像里不编译：工作流先 `make build` 出两种架构的程序，Dockerfile 只把对应的那个拷进去，所以构建不从 Docker Hub 拉任何镜像。`ENV NERVE_ENV=prod`（M2 交接 §3）、`NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files`（目录以 `COPY --chown` 预建、属 nonroot）；`EXPOSE 8080`；`ENTRYPOINT ["/nerve"]`、`CMD ["serve"]`；`HEALTHCHECK` 跑 `nerve healthcheck`：按生效的配置向本机的 `/readyz` 发一次请求，200 退出 0（distroless 没有 curl，发布调研 §2.4）。
- **示例 compose**（`deploy/compose.yaml`）：`db`（PostgreSQL 18，按摘要固定，UTF-8 locale，PG18 的数据路径，`pg_isready` 健康检查，卷）→ `migrate`（同一镜像跑一次 `migrate up`，prod 不自动迁移）→ `nerve`（等 `migrate` 成功结束；文件卷；签名密钥以只读文件挂入；`stop_grace_period` 不短于 40 秒，停机最坏约 36 秒，M2 交接 §3）。
- **单文件部署**：README 给 linux 下的步骤与一个 systemd 单元的样例（起草人）。
- **支持的 PostgreSQL**：只写 18（实测 18.6；起草人，发布调研 §8.1 第 8 条）。

### 8.3 部署文档（README）

README“部署”一节由规则清单改为三段步骤，并保留现有的规则：

- **安装**：生成签名密钥 → compose 或单文件起库与迁移 → `nerve users create` 建第一个账户 → 登录、建工作区（F18 的路径，M5-M8-01）。写明：PostgreSQL 18、UTF-8 locale、`pg_trgm` 不需要超级用户、迁移与服务分用两个角色时的授权（M4-03、M2-3）；存储只宣称本地与已实测的 SeaweedFS 4.52（M5-M8-01）；反向代理负责 HTTPS 与压缩、`server.trusted_proxies`；Webhook 的出站与 `webhook.allow_cidrs`、网络层的出口约束（M4-02）；通知表不设保留期与它的增长估计（M7-M8-01.1，照 Plane 维持）。
- **配置参考**：`server/configs/config.yaml` 就是全部配置项与默认值的清单（总体设计 §6.8）；README 给环境变量的命名与核对“启动日志的生效配置”一法，写明 `cleanup.*` 与 `files.cleanup_budget` 的命名（不改名，M5-M8-02）。
- **升级**：先备份 → 停 → 换程序或镜像 → `migrate up` → 启动 → 刷新开着的网页（旧页面的脚本块已不在新程序里，M5-06f 留在 v0 之后）。不支持降级：goose 看不出库比程序新（发布调研 §2.1），降级靠恢复备份。

### 8.4 备份与恢复演练

- **备份三样**：`pg_dump -Fc` 的库（分用角色时另存 `pg_dumpall --globals-only`）；文件根目录或 S3 前缀；签名密钥文件。顺序先库后文件：对象只由行决定、确认后不可改写，库之后拷的文件覆盖库里引用的全部对象（发布调研 §8.2）。备份不能依赖 S3 的版本（M5-M8-03）。
- **恢复**：新库、新目录或新前缀（恢复出的实例不能指向生产的根目录或前缀，否则清理会删掉生产的文件），同一把密钥。
- **自动演练**（P7 建、P8 在发布候选上跑，不进默认 CI）：一个 e2e 配置 `test:release-drill`：真程序、真 Postgres 18 容器、本地文件；经接口造数据（工作区、项目、带附件与图片的工作项、PAT、带接收端的 Webhook）→ 容器里 `pg_dump` → 拷文件与密钥 → 新库 `pg_restore`、新目录 → nerve 起来 → 经接口读回（工作项、附件的字节、PAT 可用、测试投递验签通过）→ 跑一次清理，仍被引用的对象都在；反例：换一把密钥起 → Webhook 显示 `secret_unavailable`、换密钥后恢复。另核 M2-3：停一次库再恢复，River 的定时任务恢复运行；分用两个角色时 `/readyz` 200、`river_job` 有完成的清理、`REINDEX INDEX CONCURRENTLY river_job_pkey` 以服务角色成功。M4-03 的 locale、中英文搜索、`jit`、`plan_cache_mode` 两条真实连接读回也在这里。

### 8.5 内存实测

- **测法**（P7 的 spec 定细节）：linux 容器里跑发布镜像（prod 配置）；预热：一次登录（一次 argon2）、取一遍 `index.html` 与构建里的全部资源、调首页、工作项列表与详情、通知页背后的读；然后空闲 60 秒，取 nerve 进程的 `VmRSS`（宿主上 `/proc/<pid>/status`）与容器 cgroup 的 `memory.current`；Go 堆的数取 `GODEBUG=gctrace=1` 的输出——Go 在空闲两分钟内会强制一次 GC，所以堆的数取 60 秒之后的第一行（起草人：对主控的“空闲 60 秒”补一句堆的取法）。另记 argon2 四个并发时的峰值与回落所需时间。
- **目标**：空闲 RSS 低于 50 MB。若 argon2 让它超出，数与可选做法交负责人：镜像设 `GOMEMLIMIT`、哈希之后 `debug.FreeOSMemory()`、调低 argon2 的内存（安全上的取舍，总体设计 §10）、改测更长的空闲。
- 同一次另测 M2 交接 §2 的其余五项（argon2 的峰值见上）：argon2 在生产参数下的 CPU、常见密码名单的内存、同一 IP 的失败闸门并发、常见请求体的结构检查开销、每个带令牌的请求多一次查询。每项写数字、测法与结论。

### 8.6 AGPL 合规

- **源码入口（§13 条）**：按 §15 E 的推荐，配置 `instance.source_url`，默认 `https://github.com/open-nerve/NerveProject/tree/{commit}`，`{commit}` 换成注入的提交；`GET /instance` 回答解析后的地址，帮助菜单显示“源代码”。改了代码再部署的运维把它指向自己的源码。
- **许可证字段与 NOTICE**：12 个 `package.json` 改 `AGPL-3.0-only`（`git grep -n '"license": "AGPL-3.0"' -- '*package.json'` 为空，M1-3）；根目录加 `NOTICE`：Plane 的版权与 AGPL、Nerve 的修改说明（集中在前端改动清单，日期见 git 历史）、品牌素材的来源（`web/apps/web/app/assets/brand/SOURCES.md`）、常见密码名单的 OGL v3.0 声明（`README.md:215-221` 的内容），README“版权”一节指向它。
- **propel 的对应源码**（M1-P5）：按 §15 E 的推荐，从 npm 包的 source map 还原 1375 个文件、补写缺的 `src/internal/variant-props.ts`，与出处说明（npm 来源证明里的提交 `0a31b152…`）一起随仓库提供，前端改动清单第一节写明。
- 第三方请求：jsDelivr 的两类已改（表情数据 M3/P10，标注图标 M4/P14，交接普查 §2）；P7 以 `git grep` 与文档页、首页的浏览器核对确认没有第三方请求。

### 8.7 发布流程与负责人放行

- 新工作流 `.github/workflows/release.yml`（CI 的工作流不动）：标签 `v*.*.*` 推送时发布；`workflow_dispatch` 只构建不发布（发布候选用）。步骤：两种架构的 `make build` → 多架构镜像 → 冒烟（amd64 镜像加 Postgres 服务：迁移、建账户、`/readyz`、`/instance` 的版本与提交）→ 内存实测（amd64）→ 只在标签时：GitHub 发布（两个程序、`SHA256SUMS`、发布说明）、推镜像、来源证明。写权限只在这个工作流（发布调研 §4.1：现有工作流只有 `contents: read`）。登记处、平台与签名按 §15 B。
- 发布说明 `docs/release-notes/v0.1.0.md`：支持的部署、已知限制（M5-M8-06 的前两条、§3.8 看不到的请求、§3.5 的代理与次序、密钥更换对 Webhook 的后果、S3 只实测 SeaweedFS）、升级与备份的入口。
- **打 `v0.1.0`、建 GitHub 发布、推镜像只在负责人当时放行之后**（收尾的最后一步，§12）。

### 8.8 运行与观察

新任务：`webhook.deliver`、`webhook.ping`（`webhook` 队列）、`cleanup.expire_logs`（`periodic`）。新配置：`jobs.webhook_workers`、`webhook.retry_delays`、`webhook.disable_after`、`webhook.allow_cidrs`、`webhook.log_retention`、`audit.retention`、`instance.source_url`；都在 `config.yaml` 列出默认值并启动校验。每次写多一次查询（这个工作区启用的 Webhook，部分索引，绝大多数工作区为空）：P2b 测写入基准前后；`webhook` 队列积压时的通知与删除耗时不受影响由一个测试钉住。

## 9. 验证策略

单元覆盖事件映射、变化的筛选、重试与停用、签名、地址规则、调用日志的字段与遮蔽等纯规则；adapter 覆盖 SQL、约束、批量写与分批删除；`bootstrap` 组合覆盖权限矩阵、事件到投递的全链（`httptest` 的接收端，注入短的重试间隔，不用 sleep）、可见的复核、删除图与清理、全程序接口；Playwright 覆盖真实页面与数据库断言，`e2e/fixtures/webhook.ts` 是本地接收端（普通函数加 fixture，核对负载与签名，M2 交接 §5）。负例至少：回滚不投、已删与停用不投、读不到不投且不写记录、所有者降级、重定向、DNS 改指、私有与元数据地址、`allow_cidrs` 的边界、重放（篡改时间戳）、调用日志里没有密码与令牌（逐个公开写与 `createApiToken` 的回答核对表里没有它们的值）、看不到的请求确实不记、文档页的第三方请求与 CSP 违规为零。每个安全与可见的性质至少有一个能让它失败的变异。

**CI 的预估**（数是估计：每个 bootstrap 测试按 1.62–1.74 秒、哈希约 54% 落第 1 路、慢 runner 1.27 倍，e2e 每条约 3.2–3.6 秒片时，都取自服务端调研 §9；新增条数是起草人的估计）：

| 阶段 | 新增 bootstrap（估） | 新增默认 e2e（估） | 对余量 |
|---|---|---|---|
| P2a、P2b | 约 60 | 约 12 | 第 1 路 bootstrap 约 +55 秒 → 快 789、慢约 1002 秒（83.5%），越过八成；e2e 每片约 +20 秒 |
| P3a、P3b | 约 18 | 约 6 | 第 1 路再约 +17 秒 |
| P4–P6 | 约 8 | 约 45（含对等补的接口版） | e2e 第 2 片约 1213 + 100 秒（约 62.5% 的 35 分钟） |

所以第 1 路在 P2 之后的慢 runner 上会越过八成：P1 先照 §15 C 加第三路。web 作业在慢 runner 上已到 79.7%（收尾的分支 CI 46423130019，M7-M8-11），P4 的单测会推过八成，照 M7-M8-11 的规矩报告负责人，不自行拆作业。每段的阶段记录照 M7 的写法记各作业与三步的秒数和 runner 映像（M7-M8-11.2–.4、M7-M8-25.4）。

## 10. 风险

| 风险 | 对策 |
|---|---|
| 每次写多一次查询与可能的 `InsertManyFastTx`，在项目锁与写闸门之内 | 部分索引；没有启用的 Webhook 则只一次索引探查；P2b 测写入基准 |
| 渲染端口要以别人的身份执行三个模块的读用例 | 端口只收读者 id，用各模块自己的授权；以权限矩阵的读者逐格比对“渲染得出”与“读接口 200” |
| 出站改动是安全攸关的（POST、不跟随重定向、按实例的网段） | 沿用同一 Client 与规则；反例测试先于功能；M4-02 的验收在 P2b |
| 密钥依赖签名密钥：丢钥或换钥则 Webhook 全停 | 停用原因明示、换密钥即恢复；README 与演练写明并测过 |
| 调用日志漏遮敏感值 | 结构上不存体与头；逐个公开写与 `createApiToken` 的值不入库的测试 |
| 第 1 路与 web 作业的余量 | §9 的估算；§15 C；越线先报告 |
| 抽共用的清理分页器动到七个模块 | 纯搬移，`TestPurgeScale` 与清理守卫照过；先于 Webhook 的清理落地 |
| 文档页的渲染器与 CSP、构建大小 | P3b 第一个 Task 以证据选；CSP 不放宽 |
| 发布工作流第一次跑在真标签上 | 发布候选先以 `workflow_dispatch` 只构建不发布跑通；放行之后才打标签 |
| 对等补版可能暴露页面与接口落库的差 | P6 逐条修根因，不改断言凑配对 |

## 11. 输入交接与后续交接

### 11.1 输入交接的落点

| 输入 | 条款落点 | 关闭阶段 |
|---|---|---|
| [M0-P3-public-api-docs](handoffs/M0-P3-public-api-docs.md) | lint 规则与 `servers`（§3.9）；405 进 v0 之后 | P3b |
| [M0-P6-release-notes](handoffs/M0-P6-release-notes.md) | 版本来源、引号与校验（§8.1）；必须检查按 §15 C；Docker Hub 限流进 v0 之后 | P1、P7 |
| [M1-P5-brand](handoffs/M1-P5-brand.md) | propel 源码、版本（§8.1、§8.6）；分享图的绝对地址进 v0 之后 | P7 |
| [M1-closeout](handoffs/M1-closeout.md) | Webhook 死成员（P4）、许可证字段与 AGPL（§8.6）；共享死成员、oxlint 清零、中文覆盖进 v0 之后 | P4、P7 |
| [M2-closeout](handoffs/M2-closeout.md) | 调用日志（§3.8）、实测（§8.5）、部署（§8.2–§8.4）、文档页（§3.9）、`webhook.ts`、会话分代（§7） | P2b–P4、P7 |
| [M3-closeout](handoffs/M3-closeout.md) | §1 Webhook 的事件与页面；§2 发布核对、IDN、`next_path`；§3、§4 与 §5 进 v0 之后 | P1、P2a、P4、P5、P8 |
| [M4-closeout](handoffs/M4-closeout.md) | [M8-01](handoffs/M4-closeout.md#M8-01) 事件边界、[M8-02](handoffs/M4-closeout.md#M8-02) 出站、[M8-03](handoffs/M4-closeout.md#M8-03) 部署；M8-04–06 进 v0 之后 | P2a、P2b、P7 |
| [M5-closeout](handoffs/M5-closeout.md) | M5-M8-01–05、06 的两条限制与三条不稳；M5-04 原文转交 | P1、P2b、P7、P8 |
| [M6-closeout](handoffs/M6-closeout.md) | CI 与不稳（-01、-04–07、-13、-16）、分页器（-02）、对等运行（-17）、正确性（-14、-18） | P1、P2a、P5、P8 |
| [M7-closeout](handoffs/M7-closeout.md) | CI 与测试（-07、-08.5、-11、-20 的六行、-25）、规模重跑（-01）、M8 的新代码碰到的（-06.1、-08.3、-09.1）、正确性与负责人的三件（-17.2、-19、-24、-26、-27）；-03、-04 原文转交，其余进 v0 之后 | P1、P2a、P3a、P3b、P5、P7、P8 |

### 11.2 204 行的去向（按主题；逐行见附录 A）

| 主题（交接普查 §1） | 行数 | M8 | v0 之后 | M8 的阶段 |
|---|---|---|---|---|
| Webhook、调用日志、文档 | 8 | 8 | 0 | P2a、P2b、P3a、P3b |
| 发布、打包与 CI 结构 | 14 | 11 | 3 | P1、P7 |
| 对等验收 | 10 | 5 | 5 | P8 |
| 不稳测试与 CI 余量 | 39 | 31 | 8 | P1、P8 |
| 后端正确性与性能 | 30 | 10 | 20 | P1、P2a、P2b、P3、P5、P7 |
| 前端 | 85 | 13 | 72 | P4、P5 |
| 文档 | 8 | 7 | 1 | P1、P7、P8 |
| 负责人的产品取舍 | 10 | 8 | 2 | P5 |
| **合计** | **204** | **93** | **111** | |

按阶段：P1 37 行、P2a 4、P2b 4、P3a 2、P3b 3、P4 5、P5 16、P6 0、P7 14、P8 8。另有交接普查 §2 已完成或可指针关闭的各项，收尾以指针关闭；其中 M7-M8-11.1 的第三个数（main CI 46443794839 的 web 作业 787 秒）由 P1 回填进 M7 交接 `:200`。

归类的规则：影响数据正确或安全的进 P5；会让默认 CI 或发布候选运行失败的不稳测试进 P1（只在本机、且不碍发布候选的进 v0 之后）；条款要的是发布物、部署文档、AGPL 或发布前运行的进 P7、P8；M8 自己的新代码会碰到的进碰到它的阶段（清理分页器、`permission_matrix_test.go` 的拆分、`TestAllPeriodicJobsRun` 的清单）；其余按负责人的范围进 v0 之后。

### 11.3 v0 之后的清单

- **去处**（主控定）：收尾时新建 `docs/v1/handoffs/M8-closeout.md`（`status: open`，`to: v0 之后`），一行一条、各带验收条件：上表 111 行原样移入（验收条件照原交接，附录 A 给了缩写）；7 行拆出的余项（M3-01 的工作区与成员事件、M4-01 的标签事件、M3-07 的全应用 key 核对、M3-21 的命令面板与全部弹窗的可及名、M6-13 版面位移的产品修复、M7-M8-09.1 的 `deletedProjects`、M7-M8-08.3 的另两份测试文件）；3 行设计新增（重投、工作区管理员看的调用日志、经代理的出站）。
- **两条原文转交**照原文整段转进同一份文件：M5-04/M7-M8-03（首个投递任务的命令行，M8 不加投递任务的命令，`nerve healthcheck` 不投递）与 M7-M8-04（迭代与模块成为资产宿主，M8 未触发）。
- 十份输入交接各加“处理结果（M8/P<k>）”，收尾各加“关闭（M8/closeout）”：M8 的行写结果与证据，v0 之后的行写“已移入 `docs/v1/handoffs/M8-closeout.md` 第 n 行”。

## 12. 分阶段推进

每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。后续阶段只在前置事实落实后写可执行 plan。P1 的第一个实现提交把关键词的 `phase` 改为 `M8/P1`，之后每段改为 `M8/P<k>`（拆开的段共用一个号），收尾改为 `M8/closeout`（M3-03）；纯设计分支不改 phase。

| Phase | 交付边界 | 交接行 | 必须同时完成的验证 |
|---|---|---|---|
| P1 | CI 与测试的地基：照 §15 C 加第三路、turbo 的 `web#test` 不缓存、lint 程序的缓存；必须检查与分支保护照 §15 C；不稳的根因与守卫（启动任务、锁检查、日期炸弹、G2 的时刻、I4 与 F16 的等待、F11 的中止读、晚到编辑器的六个故事、e2e 容器端口重试、TUN 下的局域网夹具、H20 的窗口）；每段记各作业的数与映像；`navigation.yaml` 照 §6.3 第 5 条关闭 | P6-3、M3-03、M5-06e/h/i、M6-01、-04–07、-13、-16、M7-M8-07.1–.5、.7、-08.5、-11.2–.5、-20.4/.5/.8/.9/.12/.13、-25.1–.8 | 三次分支 CI 第 1 路在八成之内（M7-M8-25.1）；变异让守卫失败 |
| P2a | 事件与 Webhook 的管理：抽共用清理分页器；§6.1 的新发布点；`webhook` 模块的表、管理接口、密钥的加密与换密钥、地址规则与 `allow_cidrs`、权限矩阵、删除图与清理 | M3-01、M4-01、M6-02、M7-M8-09.1 | K1、K8（管理一半）、K9（建与改时）的接口与数据库；事件形状；通知等订阅者不受影响；写入基准前后 |
| P2b | 投递：队列、`outbound` 的 POST、外部目录与映射、订阅者、渲染端口、签名、重试与停用、可见的复核、投递记录与 ping、`cleanup.expire_logs`、`e2e/fixtures/webhook.ts` | M2-5、M4-02、M5-04w、M5-06d | K2–K9 的接口与数据库；M4-02、M5-M8-04 的验收；写入基准 |
| P3a | 调用日志：中间件与顺序测试、写入器与停机、表与保留、`GET /me/api-calls`；先拆 `permission_matrix_test.go` 再加豁免 | M2-1、M7-M8-08.3 | K10 的接口与数据库；敏感值不入库；看不到的请求的负例 |
| P3b | 文档：契约补齐与 lint、`openapi.json` 的生成与提供、渲染器的证据与选择、`/api-docs` 页、契约测试不写默认值 | P3-1、M2-4、M7-M8-06.1 | K11 的接口与页面；省略参数走服务端默认的组合测试 |
| P4 | 网页的 Webhook 与调用日志页；删 `APIService`、`api-request-url`、`axios`；关键词规则 | M1-1、M2-6、M3-02、M3-07、M3-21 | K12 与 K10 的页面 |
| P5 | 正确性与安全，负责人 D 的三件 | M3-08、M3-09、M6-14、M6-18、M7-M8-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1 | K18 的接口、数据库与页面 |
| P6 | 完整的对等验收：122 个故事编号逐个配对或写明理由（17 个只有页面版、10 个只有接口版、17 个其他，服务端调研 §8），补缺的版本；配对的机械检查放进现有的 lint 步骤 | — | K17；补的接口版与页面版调同一组断言 |
| P7 | 发布打包：版本与构建、镜像与 `nerve healthcheck`、示例 compose、README 三段、配置参考、发布工作流（只构建）、恢复演练、内存实测、AGPL、发布说明 | P6-1、-2、B5-1、-2、M1-3、M1-5、M2-2、M2-3、M4-03、M5-01–03、M5-06a、M7-M8-01.1 | K13–K16；演练与实测的原件 |
| P8 | 发布候选验收：`workflow_dispatch` 构建候选；发布前清单（M5-M8-05、M6-M8-17、M7-M8-01 的重跑，全部页面配置本机一次跑完不被注销，演练、内存）；M3 交接 §2 的核对；v0 之后清单的草稿；文档同步（总体设计 §5.2、§6.6、§6.7、§9.4，plane-diff，前端改动清单，README） | M3-04、M5-05、M6-17、M7-M8-01.2–.4、-20.6、-20.7 | K1–K19 的最终证据，deep-review |
| closeout | 首次 noff / main 绿 → §13 勾选、写 `docs/v1/handoffs/M8-closeout.md`、关闭十份交接、总体 §9.4 → 第二次 noff / main 绿 → **请负责人放行** → 打 `v0.1.0`、发布工作流发布、拉取发布物冒烟 → 归档清理 | 全部 | §13 每条证据 |

P1 可与 P2a 的设计并行；P2a → P2b → P4 顺序（契约先行）；P3a、P3b 在 P2b 之后、可互换；P5 等负责人的 D；P7 的文档与打包可在 P4 之后开始，演练要 P2b 的 Webhook；P8 最后。

## 13. 完成标准

- [ ] K1–K19 每条有与失败路径相区分的接口、数据库与（适用时）页面证据。
- [ ] Webhook 的事件、负载、投递、签名、出站、可见、记录与删除按 §3.1–§3.7、§4；表外的 Plane 缺陷没有照搬。
- [ ] 调用日志按 §3.8，看不到的请求写进发布说明与差异清单。
- [ ] 文档页与 `openapi.json` 按 §3.9：没有第三方请求、没有 CSP 违规，契约带 `servers`、`security`、许可证，启用的 lint 规则通过。
- [ ] 每个故事编号配对或写明理由，机械检查通过（P6）。
- [ ] 两种架构的静态程序、多架构镜像、示例 compose、`nerve healthcheck`；版本取自标签、提交注入、默认值只有一处。
- [ ] README 的安装、升级、备份三段；自动恢复演练在发布候选上通过。
- [ ] 内存按 §8.5 实测：空闲 RSS 低于 50 MB，或负责人的决定写明；M2 交接 §2 的六项（含 argon2 的峰值）有数字、测法与结论。
- [ ] AGPL：源码入口指向运行的提交，`NOTICE`、许可证字段、propel 的对应源码到位，负责人的解读写明。
- [ ] P5 的正确性与安全各行、负责人 D 的三件落地。
- [ ] §15 C 落地；连续三次分支 CI 第 1 路在八成之内。
- [ ] 网页没有 `APIService`、`axios`、旧 Webhook 地址；`copy-hook` 没有例外；Webhook 与调用日志的 store 按会话分代。
- [ ] 十份输入交接关闭；`docs/v1/handoffs/M8-closeout.md` 写成（121 行与两条原文转交）。
- [ ] 总体设计、差异清单、前端改动清单、README 同步。
- [ ] 最终本地七项、deep-review 与修复复审、精确分支 / main CI 通过；历史失败诚实保留。
- [ ] 负责人放行之后发布 `v0.1.0`（标签、GitHub 发布、镜像），拉取发布物冒烟通过；总体 §9.4 标 M8 完成。

## 14. 进度与裁定

| 阶段 | 状态 | spec / plan / review |
|---|---|---|
| 设计 | 起草中（2026-12-02） | — |
| P1 CI 与测试的地基 | 未开始 | — |
| P2a 事件与 Webhook 的管理 | 未开始 | — |
| P2b 投递 | 未开始 | — |
| P3a 调用日志 | 未开始 | — |
| P3b 对外接口文档 | 未开始 | — |
| P4 网页的 Webhook 与调用日志 | 未开始 | — |
| P5 正确性、安全与负责人的取舍 | 未开始 | — |
| P6 完整的对等验收 | 未开始 | — |
| P7 发布打包 | 未开始 | — |
| P8 发布候选验收 | 未开始 | — |
| closeout | 未开始 | — |

**主控的裁定**（2026-12-02，各附理由）：

1. 投递沿用现有事件机制：事务里的订阅者为每个匹配的 Webhook 投一个任务，没有 outbox 也不丢；投递时经各模块导出的渲染端口重读资源；专用 `webhook` 队列；复用 `outbound` 加 POST。理由：River 任务已是事务内的持久记录（总体设计 §6.3），Plane 也在投递时读（服务端调研 §1.5），模块不互相 import。
2. 五类资源、新增的发布点与“写动态即发 `issue.updated`”的原则（§3.1、§6.1）。理由：Plane 的五类开关与页面一致；原则让接收端看到的与动态一致。
3. 签名带时间戳、投递 id 重试不变、密钥加密存放、有测试投递而无重投（§3.4、§3.7）。理由：防重放与去重（D4、D5）；不把签名秘密以明文进备份。
4. 复用出站的地址规则，另加运维配置的网段白名单（§3.5）。理由：自托管的局域网接收端是真实需要（Plane 有同类开关）。
5. 管理员经会话与 PAT 一样管理；记录 30 天、游标分页、周期清理；删工作区照删除图（§3.6、§4.3）。理由：账户不区分使用者。
6. 调用日志的范围、不存体、每秒批量、30 天、读自己的（§3.8）。理由：§6.6 的规则，避开 Plane 的 D22–D25；路径不带工作区，管理员视图要另查归属。
7. `openapi.json` 与公开的文档页、渲染器以证据选、404 不改（§3.9）。理由：M0-P3、M2 交接 §4。
8. Webhook 页面改写到生成的客户端，删去最后的 `APIService`（§7）。理由：前端类型只来自 OpenAPI。
9. 发布：标签定版本、静态程序、distroless 镜像、示例 compose、备份演练、内存测法；对外发布等负责人放行（§8）。
10. 阶段的顺序（§12）。理由：CI 余量先行，契约先于页面，发布候选最后。
11. v0 之后的清单放在 `docs/v1/handoffs/M8-closeout.md`，两条原文转交也进那里（§11.3）。理由：v0 没有 M9。

**起草人的裁定**（主控与预检可推翻；其中与主控的写法不同的四处标“不同”）：

- 迭代/模块删除摘下成员关系不逐项发布 `issue.updated`（**不同**：原则的例外）：摘下发生在订阅者里，订阅者不再发布；批量连带只发父事件是 M4-01 的规则（§3.1）。删标签不写动态，按原则本来就不发布。
- 网段白名单只收 CIDR、不收主机名（**不同**）：主机名信的是 DNS 此刻的回答（§3.5）。
- 共用清理分页器提前到 P2a（**不同**：主控把重构放在 v0 之后）：Webhook 的清理会是第八份逐字相同的 `app/purge.go`；这是七个模块的纯搬移，属跨模块的改动，请主控确认。同理 P3a 先拆 452 行的 `permission_matrix_test.go` 再加豁免（硬规则：超线文件加行前先拆）。
- 内存的堆数取空闲 60 秒之后第一次强制 GC 的 trace（**不同**：主控只写了 60 秒），RSS 仍在 60 秒取（§8.5）。
- 默认数：`webhook` 队列 5 个 worker、重试 1 分/5 分/30 分/2 时/6 时、连续 10 次停用、请求体记 64 KiB、回答体记 4 KiB、调用日志缓冲 1 万条与每批 500、清理每小时每批 1000（§3.3、§3.7、§3.8、§4.3）。
- 跳过的尝试不写投递记录（§3.7）；密钥前缀 `nrv_whs_`、不自动下载 CSV（§3.4）；`openapi.json` 用 JSON 并入库受 gen-check 守（§3.9）；外部负载以契约的 `webhooks:` 根描述（§5）。
- 镜像里不编译、只拷两种架构的程序（§8.2）；版本的唯一默认在 Makefile，`buildinfo` 没有注入时报 `unknown`，网页的版本读 `/instance`，`package.json` 的版本改 `0.0.0`（§8.1）；加 `-s -w`；只写支持 PostgreSQL 18；给 systemd 单元的样例。
- M3-08 的邮箱域名：推荐页面与 nerve 一种规则——只收 ASCII 的域名，nerve 也拒（422 字段错误），同一个邮箱不会因 Unicode 与 punycode 两种写法成为两个账户（M3 收尾的控制者裁定页面只收 ASCII；负责人曾表示可推翻）。M3-09：退出时不带 `next_path`。M6-14：表外的分组不抛错、照 Plane 不渲染，其余维持（只能经接口存下、选任一分组即恢复）。三者在 P5。
- M8 的故事前缀 `K`。

## 15. 决定记录

**负责人 2026-12-02 的决定（已定）**：M8 的范围选“发布必需的做完，其余挪到 v0 之后的清单”。M8 做 Webhook、接口调用日志、对外接口文档页；发布（镜像、单个程序、版本号来源、带真实恢复演练的备份文档、空闲内存实测，目标低于 50 MB）；完整的对等验收；AGPL 合规（源码入口、许可证字段、NOTICE、propel 源码）；交接中所有影响数据正确或安全的项；会拖垮 CI 的不稳测试与余量。界面打磨、可访问性、翻译补全、对用户无感的性能与重构逐条写进 v0 之后的清单，每条带验收条件，交接照此关闭（§11）。

下面五个问题待负责人定，各附选项与推荐。

- **A. Webhook 与私有项目**（§3.6）。Plane 的 Webhook 收工作区里所有项目的事件，包括配置它的管理员不是成员、看不到的私有项目（D11；服务端调研 §5：Nerve 的工作区管理员不是成员时看不到私有项目）。选项：(1) 只投所有者在投递那一刻读得到的项目里的事件，像通知一样每次复核；所有者不再是工作区管理员时 Webhook 停用，另一位管理员重新启用即成为所有者；(2) 照 Plane 投工作区里的全部项目；(3) 改为项目级的 Webhook。**推荐 (1)**：Webhook 不会把管理员自己看不到的内容送出去，与站内的权限一致；(2) 让任何工作区管理员经一个地址读到全部私有项目；(3) 要另一套表与页面，Plane 的项目级表早已弃用（`docs/v0/plane-diff.md:21`）。
- **B. 发布的渠道**（§8.7）。选项：(1) GitHub 的容器登记处 GHCR，linux amd64 与 arm64，GitHub 的来源证明，不用 cosign；(2) Docker Hub；(3) 两处都发。**推荐 (1)**：同一个组织、不要另开账户，没有 Docker Hub 的拉取限制（M0-P6 记过的问题），来源证明由工作流自带。新加的发布工作流（只在发布时有写权限）一并请负责人同意。
- **C. CI**（§9，M7-M8-25、M0-P6、M7-M8-07.7）。
  1. 第 1 路的余量：选项 (a) 加第三路 server 作业（作业结构的改动）；(b) 放宽期限；(c) 缩短 `TestPermissionMatrix` 的并行格。**推荐 (a)**：M7 期间第 1 路在慢 runner 上到过 82.6%，M8 的 Webhook 测试估计再推到约 83%（§9）；分界已持平、`TestPermissionMatrix` 一个桶约 85 秒分不开，只有加一路给出实在的余量。
  2. 分支保护：**推荐只禁止对 `main` 强推与删除**，不设必须通过的检查。理由：我们的流程是本机 `git merge --no-ff` 之后直接推 `main`；设了必须检查，GitHub 只接受那几个检查已在被推的那个提交上通过的推送，而本机新做的合并提交从没跑过 CI，推送会被拒——除非推的人越过规则，那时保护只是摆设；要用它就得改成在 GitHub 上合并 PR。于是 M0-P6 的汇总任务与跳过条件也不必处理，写明理由关闭。设置要管理员在仓库里改（发布调研 §4.2：当前的令牌读不到保护的设置）。
  3. turbo 的 `web#test`：**推荐不缓存**（`cache: false`）。缓存按输入文件重放，日期到期的测试在本机看不出（M7-M8-07.7）。
  4. （起草人补）golangci-lint 每次在线下载：推荐按锁定的版本缓存程序（M6-M8-04）；Playwright 的系统依赖：推荐维持在线安装，写明理由——35 分钟的期限吸收得了，再超时照“环境原因、只重跑一次”处理（M6-M8-06）。
- **D. M7 的三件产品取舍**（M7-M8-24、-26）。
  1. 未读数与收集箱待处理数在窗口重新聚焦时重取：**推荐 (c)**，只给这两类计数的键开聚焦重取的例外，改总体设计 §7.7 一句与 `useSessionSWR` 的允许选项。
  2. 既归档又在暂缓中的通知：**推荐列出**——`archived=true` 也列暂缓中的（改 P1c 合同的这一语义）。
  3. 已归档项目的状态：**推荐 i**，对项目成员只读地列出已归档项目的状态（改 `listStates` 的语义，网页不用改）；ii 让工作项的回答带状态名，iii 不开浮层或省去状态一栏，iv 维持。选 i 时同改 M3 设计 `:1524` 一带与差异清单，状态 store 的回落守护（M7-M8-27）与标签 store 的 `answeredAt`（M7-M8-17.2）一起核。
- **E. AGPL**（§8.6，M1-closeout、M1-P5）。第 13 条：**推荐**帮助菜单显示版本，并链接到运行提交的源码；改了代码再部署的运维在配置里设 `instance.source_url`。第 5(a) 条：推荐以 `NOTICE`、前端改动清单与 git 历史的集中说明为足够。第 5(d) 条：推荐适用原程序界面没有法律声明的例外（Plane 的界面没有），不另加。propel 0.3.0：推荐从 source map 还原并补缺的一个文件随仓库提供（另一条路是向上游索取那个提交）。另请负责人确认仓库在发布之前已公开是有意的（发布调研 §4.2）。

## 附录 A. 204 行的去向

“去向”为 M8 的阶段或“v0 后”；v0 后的行的“说明”是移入清单时的验收条件（照原条缩写，完整的以原交接为准）。带 * 的行另有余项进 v0 之后（§11.3）。

**M0-P3、M0-P6、M1-P5、M1、M2**

| 行 | 去向 | 说明 |
|---|---|---|
| P3-1 | P3b | lint 规则与 `servers`（§3.9） |
| P3-2 | v0 后 | 方法不对答 405：`/api/` 兜底按方法探测路由表，契约与平台测试 |
| P6-1、P6-2 | P7 | §8.1 |
| P6-3 | P1 | 按 §15 C2 不设必须检查，写明理由关闭；负责人若选设，则加 `if: always()` 的汇总任务与“与 main 同步” |
| P6-4 | v0 后 | 出现 Docker Hub 限流时在 CI 登录或改用镜像缓存（须负责人同意） |
| B5-1、B5-2 | P7 | §8.6、§8.1 |
| B5-3 | v0 后 | 有实例的公开地址配置之后，`og:image`、`twitter:image` 为绝对地址 |
| M1-1 | P4 | 随改写消失，`--rows M8` 为空 |
| M1-2 | v0 后 | `--rows shared` 为空，或逐行写明读者（含 M4-06 的 7 行） |
| M1-3、M1-5 | P7 | §8.6 |
| M1-4 | v0 后 | oxlint 清零、警告即错误、删各包上限（M8 改到的文件照旧清零） |
| M1-6 | v0 后 | zh-CN 界面没有未翻译的文字，核对方法写明 |
| M2-1 | P3a | §3.8 |
| M2-2、M2-3 | P7 | §8.5、§8.4 |
| M2-4 | P3b | §3.9 |
| M2-5 | P2b | `e2e/fixtures/webhook.ts` |
| M2-6 | P4 | §7 |

**M3-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M3-01* | P2a | 项目事件随 §6.1；工作区、成员事件进 v0 之后 |
| M3-02 | P4 | §7 |
| M3-03 | P1 | 每段改 phase，收尾 `M8/closeout` |
| M3-04 | P8 | 发布核对清单 |
| M3-05 | v0 后 | 全应用层叠顺序核对，手机与桌面 |
| M3-06 | v0 后 | 大工作区成员、项目列表的回答大小与加载时间，据数定分页 |
| M3-07* | P4 | Webhook 详情以 id 为 key；全应用的核对进 v0 之后 |
| M3-08 | P5 | 邮箱域名一种规则（§14） |
| M3-09 | P5 | 退出不带 `next_path`，页面检查 |
| M3-10 | v0 后 | 日期本地化的决定并实现（含日历 locale、“最近”的相对时间） |
| M3-11、M3-12 | v0 后 | `not-found` 与 propel 的英文、命令面板三处文字经 `t()` |
| M3-13、M3-14 | v0 后 | `AlertModalCore`、`CustomSearchSelect` 的文字 prop 必传，面包屑下拉框往下传 |
| M3-15 | v0 后 | 编辑器文字的翻译方式一次定并改名 |
| M3-16、M3-17 | v0 后 | `Toast.Close` 可及；页头按钮套按钮与 4 条警告 |
| M3-18、M3-19 | v0 后 | Firefox、Safari 的焦点与输入法核对；更多故事进 Firefox、WebKit（CI 改动须负责人同意） |
| M3-20 | v0 后 | 命令面板打开 200 毫秒内的输入不被清空 |
| M3-21* | P4 | Webhook 弹窗经 `ModalTitle`；命令面板与全部弹窗的可及名进 v0 之后 |
| M3-22–M3-24 | v0 后 | 再拒的播报、换页后的焦点、嵌套 `main` 与无名的图标，各以读屏或名字核对 |
| M3-25 | v0 后 | 嵌入文件加 `ETag` 与 304 的测试，或写明不加的理由 |

**M4-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M4-01* | P2a | 外部事件与映射（§3.1）；标签事件进 v0 之后 |
| M4-02 | P2b | §3.5 |
| M4-03 | P7 | §8.3、§8.4 |
| M4-04 | v0 后 | 容量方案（池、K、进程、任务并发的实测）与 `users set-email` 的 `lock_timeout` |
| M4-05 | v0 后 | 规模路线的决定（新索引须负责人） |
| M4-06 | v0 后 | 全应用的文字 prop、`ModalTitle`、焦点、复制失败的如实提示、7 行动态死成员 |

**M5-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M5-01–M5-03 | P7 | §8.3、§8.4 |
| M5-04w | P2b | 附件增删各投一次 `issue.updated`、回滚不投、重试幂等、没有签名地址 |
| M5-05 | P8 | 发布候选上逐项运行，原件入发布记录 |
| M5-06a | P7 | 发布说明列前两条限制 |
| M5-06b | v0 后 | 统计陈旧的清理、并发软删的邻域延迟、多进程公平的复核 |
| M5-06c | v0 后 | WebKit F8 的 `filechooser` 间歇，查因或记 |
| M5-06d | P2b | `TestAllPeriodicJobsRun` 补 `asset.cleanup`（§4.3） |
| M5-06e、M5-06h、M5-06i | P1 | 启动任务与锁测试、I4 先等表格、F16 确认展开 |
| M5-06f | v0 后 | 脚本加载失败时不停在启动画面（提示与重试） |
| M5-06j | v0 后 | 一百行首绘的三选一与 6× 降速的前后对比（依赖改动须负责人） |
| M5-07 | v0 后 | 原文转交（§11.3） |

**M6-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M6-01 | P1 | 余量复核；C7 查因，查不到记入不稳清单 |
| M6-02 | P2a | 抽共用分页器（§4.3） |
| M6-04 | P1 | 第三路（§15 C1）与 lint 程序的缓存（C4） |
| M6-05 | P1 | 本机端口的说明与验证；e2e 容器端口冲突重试 |
| M6-06 | P1 | 按 §15 C4 |
| M6-07 | P1 | 查重建的原因，定 watch 对中止读的处理 |
| M6-09 | v0 后 | Firefox 字体预加载的原因与改正，或故事避开再载入 |
| M6-10、M6-11、M6-12 | v0 后 | 一帧内关通知、两份 `useLocalStorage`、项目页首读失败的重试 |
| M6-13* | P1 | 守住六个未守的故事；产品修复进 v0 之后 |
| M6-14 | P5 | 表外分组不抛错（§14） |
| M6-15 | v0 后 | 守卫认任何接收者、五个列表读者改按路由 |
| M6-16 | P1 | G2 不依赖运行的时刻 |
| M6-17 | P8 | 发布前清单 |
| M6-18 | P5 | 自动归档逐项目提交、`errors.Join`、有上限 |
| M6-19、M6-21 | v0 后 | 访客的项目设置命令、子菜单选中首行，以 Plane 为准 |
| M6-20 | v0 后 | 冻结候选两种形状的计划复核与扩展统计 |
| M6-22 | v0 后 | 富筛选的英文改键，单测 |

**M7-closeout**

| 行 | 去向 | 说明 |
|---|---|---|
| M7-M8-01.1 | P7 | 增长估计写进部署文档，照 Plane 不设保留期 |
| M7-M8-01.2–.4 | P8 | 发布候选重跑与对比 |
| M7-M8-02.1 | v0 后 | 维持并在差异清单写明，或改为写时快照与组合测试 |
| M7-M8-02.2、.3 | v0 后 | 迟到的拒绝按页面守或写明维持；夏令时的半点带偏移或进已知限制 |
| M7-M8-03.1、M7-M8-04.1 | v0 后 | 原文转交（§11.3） |
| M7-M8-05.1 | v0 后 | 30 条改 `MATERIALIZED` CTE、五个模块各一个上限测试 |
| M7-M8-06.1 | P3b | §3.9 |
| M7-M8-07.1–.5、.7 | P1 | 各照原条 |
| M7-M8-08.1、.2 | v0 后 | 下次加行前按职责拆开，`--- PASS` 同名同数 |
| M7-M8-08.3* | P3a | 拆 `permission_matrix_test.go`；另两份进 v0 之后 |
| M7-M8-08.4 | v0 后 | `w3-workspace-settings.spec.ts` 按场景拆开（矩阵一半随 08.3） |
| M7-M8-08.5 | P1 | 契约文件不受 400 行约束（总体设计 §6.3 第 5 条），写明关闭 |
| M7-M8-09.1* | P2a | 清理一半；`deletedProjects` 进 v0 之后 |
| M7-M8-09.2、.3 | v0 后 | `csvListPaths` 由契约推出的单测；收集箱删除去掉一次归档检查 |
| M7-M8-10.1–.7 | v0 后 | B1–B5 与 100k 临时文件各照原条，或写明维持 |
| M7-M8-11.2–.5 | P1 | 每段记三步与映像、判别法、按映像分、e2e 增量估计 |
| M7-M8-12.1–.6 | v0 后 | 被超过的读不停在加载、`SessionChangedError` 的格，各照原条 |
| M7-M8-13.1–.8 | v0 后 | 列表挂载与读的去重、重选、会话结束关弹窗，各照原条 |
| M7-M8-14.1–.5 | v0 后 | 读失败与拒绝之后的入口，各照原条 |
| M7-M8-15.1–.7 | v0 后 | 共用控件的可及名与焦点，各照原条 |
| M7-M8-16.1–.7 | v0 后 | 视图默认值的一份来源与显示，各照原条 |
| M7-M8-17.1 | v0 后 | 同名状态的选项带项目 |
| M7-M8-17.2 | P5 | 随 §15 D3 与 27.1 一起定 |
| M7-M8-18.1–.10 | v0 后 | 网页结构整理十项（含 `make build` 之后 `tsc` 可用），各照原条 |
| M7-M8-19.1–.3 | P5 | 自动保存的两种竞态与前提核对 |
| M7-M8-20.1–.3 | v0 后 | WebKit 预载重取、C10 负载、F16 Firefox 上传，查因或记 |
| M7-M8-20.4、.5、.8、.9、.12、.13 | P1 | 定位器、H20 的窗口、TUN 下的局域网夹具、本机 Docker 的说明 |
| M7-M8-20.6、.7 | P8 | 发布候选时全部页面配置本机一次跑完、不被注销 |
| M7-M8-20.11、.14 | v0 后 | Firefox 滚动定位警告；Playwright 升级后 Ctrl 点击的新页 |
| M7-M8-21.1、.2 | v0 后 | 归档模块页读 `isFiltered`；首页“最近”跟随预览 |
| M7-M8-22.1 | v0 后 | 随全应用核对（M4-06） |
| M7-M8-23.1 | v0 后 | 换 slug 重取工作区列表，单测与两个标签页的故事 |
| M7-M8-24.1–.3 | P5 | §15 D1、D2 |
| M7-M8-25.1–.8 | P1 | §15 C1 |
| M7-M8-26.1–.4 | P5 | §15 D3 |
| M7-M8-27.1 | P5 | 状态 store 的回落守护，两格与变异 |
