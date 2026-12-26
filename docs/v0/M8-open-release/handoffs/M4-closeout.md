---
status: open
from: M4/closeout
to: M8
created: 2026-11-02
---

# M4 交给 M8：事件、出站安全、部署、锁等待与性能实数

这是接收方尚待完成的工作。M4 输入的“转交关闭”只表示责任和验收条件已落实到此处，不表示本页功能已经实现或通过验收。
来源为 [M4 设计 §13](../../M4-issue-core/M4-design.md#13-交接的落点)、[逐条交接索引](../../M4-issue-core/reviews/closeout-handoffs.md)和该索引中的各 Phase spec §5 / review §6。
M4 的最终 C12、准确分支 CI 和未来 main 集成分别由[验收台账](../../M4-issue-core/reviews/closeout-acceptance.md)记录；不以阶段历史绿灯替代最终输入。

<a id="M8-01"></a>
## M8-01 Webhook 的事件边界

事件是契约的一部分，当前共有下列 15 个工作项事件，另有 `project.deleted`、`workspace.deleted`：

| 类别 | Type |
|---|---|
| 工作项 | issue.created、issue.updated、issue.deleted、issue.archived、issue.unarchived |
| 评论 | issue.comment_created、issue.comment_updated、issue.comment_deleted |
| 关联 | issue.relation_added、issue.relation_removed |
| 表情 | issue.reaction_added、issue.reaction_removed |
| 链接 | issue.link_created、issue.link_updated、issue.link_deleted |

当前 `shared.Event` 是 ID、Type、OccurredAt、WorkspaceID、ProjectID、可空 ActorID、Entity{Kind,ID}、Changes[]{Field,Old/New *string,OldID/NewID *UUID}；真实定义与生产订阅链见 `server/internal/shared/events.go`、`server/internal/modules/issue/domain/events.go`。同步 publisher 在事务中调用订阅者，异步消费者用 InsertTx 在同事务投递，回滚不留任务；没有既存 outbox 可假定使用。Webhook 载荷、签名和投递策略由 M8 自己设计，不把内部 Event 直接冒称外部协议。

- 普通删工作项对子树每项一个 `issue.deleted`；项目/工作区批量删只发父事件，由消费者处理自己的范围，不虚构逐项工作项事件。
- 唯一没有工作项事件的标签连带是删除标签时摘下 `issue_labels`；M8 给标签增加的事件覆盖它。工作区/项目/成员其他 Webhook 事件接入现有机制，不能遗漏 M3 的原交接。
- 无变化、合法 ID 迁移和元数据爬取不因后台更新造事件；评论/表情有事件却不写工作项动态，两者不可混淆。空 actor 表示系统行为，不造假账户。

**何时验收：** 第一个 Webhook producer/consumer 合入时。覆盖 kind/args 登记、提交/回滚、批量删除入口、系统 actor、权限信息泄漏边界、重试和重复投递策略。

**处理结果（M8/P2a）：** 外部事件要的内部发布点与逐类型的变化清单做完（[P2a spec](../specs/P2a-events.md) §2.2、§2.5–§2.9；证据见 [P2a 阶段记录](../reviews/P2a-events-review.md) §4）。
- **新的发布点**：都在写的事务里、写之后，发布失败即写失败。迭代、模块的 created、updated、unarchived（T4，`8d619dc9`）；项目的 created、updated、unarchived（T5，`ef0687f6`）；迭代转移以一次 `PublishAll` 为每个被移的工作项发布一个 `issue.updated`，变化是 `cycles`（T6，`1ab2e291`）；分诊（接受之外）发布一个 `issue.updated`，变化是 `intake`，接受的那一个在状态之前带 `intake`（T7，`62d0393a`）；关联的创建由逐个 `Publish` 改为一次 `PublishAll`，每个事件不变（T8，`0c4ad486`）。内部事件由 24 种到 33 种。
- **上文第三条照旧**：没有改动的写不发布（迭代、模块照旧在写之前返回；项目的空改照旧写、不发布；恢复没归档的不发布）；执行者照旧，空执行者仍是系统行为。已有事件的形状只改了接受的那一条：`intake` 在前，状态的通知的 `change_seq` 由 0 变 1（阶段记录 §3 的 R8）。
- **订阅者**：仍是那 13 个。新的目录守卫 `TestTheAppsEventSubscribers`（`server/internal/bootstrap/event_subscribers_test.go`，T9，`0d11aca2`）钉住它们与各自的类型，九个新类型不进任何一个；转移、分诊、关联三处“通知不多做事”的守卫在基线上存活、改后被杀（阶段记录 §4.2）。
- 标签的事件不在 M8，已登记进 v0 之后（[M8 设计](../M8-design.md) §11.3 `:436`）。
- 继续（P2c）：本条在“第一个 Webhook producer/consumer 合入时”验收，那是 P2c（[M8 设计](../M8-design.md) §12 的 P2c 一行，P2a spec R11）；外部 `changes` 照 P2a spec §2.2 的八条映射，由 P2c 关。

**处理结果（M8/P2c）：** 第一个 Webhook 的生产者（订阅者 `webhook_enqueue_deliveries`）与消费者（`webhook.deliver`、`webhook.ping` 两个 worker）做完（[P2c spec](../specs/P2c-webhook-delivery.md) §2.5、§2.8、§2.10、§2.11；证据见 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §4.3、§4.5、§4.6）。验收的六项：
- **kind/args 登记**：外部事件是 Webhook 自己的目录（23 种外部类型、五类开关，由 30 种内部类型映射），不把内部 `shared.Event` 冒称外部协议（T5，`98167a7e`）。订阅者是第 15 个、收这 30 种，目录守卫 `TestTheAppsEventSubscribers` 第 15 行（T8，`97b6640a`；`t8-mut-not-registered` 红）；任务参数 `DeliverArgs` 带投递 id、外部事件 id、类型、时刻、工作区、执行者、资源的类与 id 和变化，不带 HTML 与项目（R4），队列 `webhook`，任务的队列不在配置里则 `jobs.New` 拒（T3，`f71c133d`）；两个 worker 与 `EnqueuedKinds` 在 `app_serve.go` 登记（T10、T11），不登记则第一个组合测试红（`t10-mut-no-worker`）。
- **提交与回滚**：订阅者在写的事务里以一次 `InsertManyFastTx` 排任务，回滚的写不留任务（`TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction` 的回滚一格，T8；`TestWebhookDeliveryOfEachExternalTypeOnce` 里被后面的订阅者拒掉的自动归档连同它排的任务一起回滚、一个也没投，`t12-mut-rollback` 让它红，T12）；总开关关着不排（`t8-mut-switch`、`t8-mut-switch-wiring`）。
- **批量删除入口只发父事件**：迭代、模块连同其下的删除只投 `cycle.deleted`、`module.deleted`（`TestWebhookCascadesAreTheirWorkItemsUpdates`，T12）；项目删除时排着的工作项、评论、迭代、模块的事件不投，`project.deleted` 只投给删除之前读得到它的所有者（组合测试 `TestWebhookAProjectsDeletionEndsItsQueuedEvents`（T13）核读得到的两格；读不到的不投由 T9 的端口单测 `TestADeletedProjectIsGoneForWhoReadItBeforeItsDeletion`（`MOD/project/app/webhook_render_test.go`）钉住）。
- **系统 actor**：nerve 自己的写（自动归档）`actor_id` 为 `null`（K2 一格，T12），它的任务以最低优先级 4 排（T8 的 nerve 自己的写一格，`t8-mut-priority`）。
- **权限信息泄漏边界**：只投所有者此刻读得到的，由三个模块不带凭据的渲染端口以所有者判（T9 的三个提交）；§3.6 的三类负例——只看自己的访客、读不到的父项与关联的另一端只给 id、项目删除时排着的不投（`TestWebhookDeliversOnlyWhatItsOwnerReads`、`TestWebhookAProjectsDeletionEndsItsQueuedEvents`，T13）；渲染与读接口逐个读者对照（`TestWebhookRenderIsTheReadAPIsReaderByReader`）；负载里没有签名地址、邮箱与读者专有的字段（`TestWebhookPayloadsHoldNoSignedURLNoAddressNoReadersField`）；投递记录只给渲染时的所有者读，POST 在途时被接管的那一行也归渲染时的所有者（`TestWebhookLogsAreTheRenderingOwnersAndATakeoverStartsAnew`，re-106 I1）。
- **重试与重复投递**：500、3xx、连不上按 `webhook.retry_delays` 重试，各次同一个 `X-Nerve-Delivery` 与外部事件 id、`attempt` 1、2，用尽计数，连续 `webhook.disable_after` 次即停用（`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`，T12；`t12-mut-retry-delivery-id` 红）；e2e 的 ③ 同核（T14）。投递是至少一次，接收端以 `X-Nerve-Delivery` 去重，写进 README（P7b）。

外部 `changes` 照 P2a spec §2.2 的八条映射：`WH/domain/changes.go` 的规则表，八条各有格与变异（T5），四个导出的生产者能发的每个字段都有规则（`TestWebhookRulesCoverEveryFieldOfTheExportedProducers`，T8 `0729cf67`），未导出的由组合测试覆盖 23 种。本条关闭。

<a id="M8-02"></a>
## M8-02 出站安全与部署环境

Webhook 复用 `platform/outbound`：IANA 两张地址登记表、本机接口地址、DNS **全部候选**、固定 IP 拨号、每次重定向重检和禁止 URL 凭据的边界继续生效。核代理配置、重绑定、私有/保留地址和多网卡；不能用新 http.Client 绕过平台。网络 egress 仍需部署层约束端口探测等范围。

P7 元数据读取有 1 MiB 响应、64 KiB HTML 扫描、5 秒/5 跳预算与位图图片边界、不接 SVG；这些是已有用途限制，不自动成为 Webhook 的产品预算。`outbound.allow_cidrs` 仅供测试，生产不能配置为绕过规则。

**何时验收：** Webhook 可用前；部署说明和运行配置同时落地，独立危险地址/全部 DNS/每跳/无危险 dial 反例通过。

**处理结果（M8/P2c，继续 P7b）：** 反例与运行配置做完，部署说明随 P7b 的 README。Webhook 的 POST 是 `platform/outbound` 同一个 `Client` 的 `Post`（T4，`bad2832c`），经 Webhook 自己的出站实例（P2b 的 `newWebhookOutbound`，白名单是 `webhook.allow_cidrs`）发出，没有另起 `http.Client`（`t12-mut-poster-instance` 让投递换成不认 `webhook.allow_cidrs`、与链接预览同一判法的实例即红）；证据见 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §4.1、§4.6 与 [P2b 阶段记录](../reviews/P2b-webhook-management-review.md) §4.2：
- **独立危险地址**：固定拒绝表九项先于白名单查、嵌入的地址也查，本机地址只认白名单里恰好的 `/32`、`/128`（P2b）；投递时把库里的地址改成固定表里的字面量（绕过 `Admit`，模拟 DNS 改指之后），那一次尝试记 `blocked`、没有请求到达任何接收端、任务取消、计数加一（`TestWebhookDeliveriesGoThroughTheWebhookInstance`，T12；`t12-mut-rebind` 红）。
- **全部 DNS 候选与重绑定**：`Admit` 查每个候选（P2b）；`Post` 在拨号时以同一策略再判，第二次解析答私网即拒、0 次拨号（`TestPostRefusesBeforeConnecting` 的 DNS 改指一格，T4；`t4-mut-rebind` 红）。
- **每跳**：`Post` 不跟随重定向，301、302、303、307、308 都照答到的记、算失败、按间隔重试（T4 五格、T12 的重试一格；`t4-mut-follow`、`t12-mut-redirect` 红）；`Get` 每跳重检照旧。
- **无危险 dial**：只拨判过的地址；主机在 IDNA 之前封 1024 字节、回答头限 32 KiB，链接、链接预览的重定向与图标、`Admit`、`Post` 同走一处（T1，`11454828`；`t1-mut-*` 四个红）。代理：出站的传输不读代理的环境变量（`Proxy: nil`），经代理的出站在 v0 之后（[M8 设计](../M8-design.md) §11.3 `:436`）；多网卡：接口地址在启动时快照（P2b 的 `ExactLocal`）。
- **运行配置**：`webhook.allow_cidrs` 任何环境可设、默认空，test 是 `127.0.0.1/32`，组合测试只用 IP 字面量（P2c spec R18）；`outbound.allow_cidrs` 仍只给链接预览。

继续（P7b）：部署说明——`webhook.allow_cidrs` 放行的段等于让每个工作区管理员能向其中任何主机与端口 POST，并经记录接口读回状态、错误类与回答的前 4 KiB；网络出口的端口探测等范围由部署层约束（[P2c spec](../specs/P2c-webhook-delivery.md) §5 的给 P7b 一条）。

**处理结果（M8/P7b）：** 上一段的部署说明写进 README“部署”的“运维”一节新的“Webhook 的出站”一条（M8/P7b 的 T5，`1110ee31`）：投递只发 http(s) 的 POST、不跟随重定向、一次至多 10 秒、回答只留前 4 KiB，地址的规则与链接抓取同一套（每次拨号再检、DNS 改指也挡），另有任何放行都越不过的固定拒绝表；`webhook.allow_cidrs`（默认空、只收 CIDR、prod 也可设）放行一段，等于让**每个工作区的管理员**都能向那一段里任何主机的任何端口发 POST，并经投递记录读回状态、错误的类与回答的前 4 KiB，所以只放行接收端所在的最小一段；出口能去哪些地址与端口由部署的网络层约束；经出口代理的投递不支持（v0 之后）。README“配置参考”表的 `webhook` 一行指向这一条，发布说明 `docs/release-notes/v0.1.0.md` 的“已知限制”写了代理一条。证据见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.4。本条关闭。

<a id="M8-03"></a>
## M8-03 pg_trgm 原部署要求与 locale

原文完整保留，含标题和来源；相对链接按原出处解释。可点击来源：[M0-P4 → M4](../../M4-issue-core/handoffs/M0-P4-pg-trgm.md)。

<!-- M0-DEPLOYMENT-BEGIN -->
```text
## 部署要求（转给 M8）

`pg_trgm` 自 PG13 起是"受信任扩展"（trusted extension）：拥有数据库 `CREATE` 权限的迁移角色就能安装它，不需要超级用户权限。M8 编写部署文档时，把这条记为部署要求：迁移账户不需要额外的超级用户权限。

来源：[M0/P4 评审记录](../../M0-foundation/reviews/P4-plane-schema-review.md)。

```
<!-- M0-DEPLOYMENT-END -->

M4 的迁移 00029 已在 PostgreSQL 18.6 验证：非 superuser、具有数据库 CREATE 的迁移角色创建受信任扩展和活工作项标题 GIN；已有扩展 Down/Up 保持 OID，Down 只删本次索引。runtime 依赖 PUBLIC EXECUTE，若运维回收则需显式授予实际使用的扩展函数，不授予额外 DDL。

实测库使用 libc / `en_US.utf8`、UTC。部署核 `LC_CTYPE` 和 locale provider，因为三元组及中文两字搜索依赖它；不能把迁移成功等同搜索语义一致，也不能保证三字符词必走索引。旧数据、升级和备份恢复均须验证。Nerve 自己设置 `jit=off`、`plan_cache_mode=force_custom_plan`；M8 在两条真实连接读回，确认池/部署没有覆盖。

**何时验收：** 部署文档与发布演练完成前；留非 owner/runtime 权限、locale、中文/英文搜索、升级/回滚和连接参数的真实证据。

**处理结果（M8/P7b，升级一项除外）：** 部署要求写进 README“部署”的引言（PostgreSQL 18、UTF-8 的 locale、`pg_trgm` 是受信任的扩展、迁移的角色是库的所有者而不要超级用户、两个角色照“运维”的“迁移”，M8/P7b 的 T4，`faa66520`），各项的真实证据如下（[P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.3、§4.6、§4.7）：
- **非 owner/runtime 权限**：演练的“部署核对”（`e2e/drills/deployment-checks.spec.ts`，T8，`25d5540b`）在照 compose 的 Postgres 上以库的所有者 `nerve`（不是超级用户）`migrate up`（`pg_trgm` 由它装），再以它执行 `deploy/runtime-grants.sql`；`serve` 以 `nerve_app`（属 `nerve_runtime`）连：`/readyz` 200、River 的清理完成、`REINDEX INDEX CONCURRENTLY river_job_pkey` 成功、日志里没有 `permission denied`（去掉 `MAINTAIN` 或 `goose_db_version` 的 `SELECT` 的变异各红）。
- **locale**：示例 compose 以 `--encoding=UTF8 --locale=C.UTF-8` 初始化，部署核对读到 `UTF8 | C.UTF-8 | C.UTF-8 | c`（`server_encoding`、`datctype`、`datcollate`、`datlocprovider`）；README 的安装第 6 步让部署者读 `pg_database` 的两列（PostgreSQL 16 起没有 `SHOW lc_ctype`），K14 的两版照它核（T6）；T2 的探针在 `C.UTF-8` 与 `en_US.utf8` 上比八项行为（三元组、相似度、`ILIKE`、`lower`/`upper` 的折叠），逐字相同。
- **中文/英文搜索**：部署核对以服务角色经接口搜 `中文` 得“中文”“中文词”两项、`中文词` 只得后者、一个英文词得它那一项（照 I18 的期望），标签 `Ä` 之后建 `ä` 答 409 `project.label_name_taken`；初始化参数换成 `--locale=C` 的变异红在 locale 与标签两句（`中文` 两项都在、次序反了）。备份恢复之后的搜索是 K15 的第 8 步（`e2e/drills/k15-backup-restore.spec.ts`，T9，`ef4f5c00`）。
- **回滚**：回滚即恢复升级之前的备份，K15 的演练证过（恢复出的库上 `migrate up` 什么也不做、`migrate status` 全部已应用，读回数据与搜索）；README“升级”写明不支持降级、`nerve migrate down` 是开发用的。**升级一项没有可升的旧版（v0.1.0 是第一个发布），转 v0.1.1 的发布清单：照 README 的“升级”做第一次版本到版本的升级、记进那一版的发布记录，本条在那时关闭**（P7b spec R10，预检 re-121 m14）。
- **连接参数**：`server/internal/platform/postgres/pool_test.go` 的 `TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings`（T3，`7f344b59`）在本测试的库上设 `ALTER DATABASE … SET jit = on` 与 `ALTER ROLE … IN DATABASE … SET plan_cache_mode = force_generic_plan`：不经池的连接读到 `on`/`database`、`force_generic_plan`/`database user`，池的两条真实连接读到 `off`、`force_custom_plan`，`source` 都是 `client`（删 `jit` 那一行的变异红）。从库外读不到 nerve 自己的会话，所以这一格在 Go 里（第 0 路，CI 上跑）；部署核对的原件另记服务器的默认值。

本条保持 open，到 v0.1.1 的升级。

<a id="M8-04"></a>
## M8-04 写闸门、任务与 CLI 的代价

- 当前每进程、每项目 K=2，等待队列 64，max_wait 默认 2 秒、`database.lock_timeout`（2026-12-25 前是 `issue.write_lock_timeout`）5 秒、server.request_timeout 15 秒；多个进程各自 K，不构成全局 K。
- 等闸门时没有连接和数据库锁；取得后仍可能等池。热项目数达到 `ceil(pool/K)` 时，持连接等项目锁的写仍可占满池。每次数据库等锁各受 timeout，不是整个事务合计只等一次。
- 配置 `issue.write_gate.max_wait + database.lock_timeout < server.request_timeout` 只保证闸门和**一次**等锁的预算；R02 已用剩余预算比较修复整数溢出。池等待/多次锁等待仍以请求期限为界；闸门/锁超时是 503 server_busy / Retry-After: 1，耗尽请求期限的写是 500，不能写成全部过载都答 503。
- `nerve users set-email` 在持续写入账户上会等外键 FOR KEY SHARE；M8 给这条 CLI 增加 lock_timeout 和可操作重试说明，M4 未新增账户物理清理。
- 删除/版本保留/purge 的周期、保留天数、批次和 worker 配置依实际 settings；Issue 删除任务的运行预算 delete_budget 默认 45 秒与请求 15 秒分开。观察失败、重试/snooze、积压和耗时；60 天 purge 每条 DELETE 至多 1000 行。自动归档在 `periodic` queue，启动运行并按配置间隔（默认 24h）调度，不写成“仅启动运行”。

**何时验收：** 发布容量方案与 CLI 加固阶段。选定连接池、K、进程数、任务并发，测正常/多热项目/队列满/请求耗尽，保留实际等待与拒绝码；不放宽锁顺序、预检或架构守卫。

<a id="M8-05"></a>
## M8-05 性能原数、已修问题与明确代价

完整场景、每个首样本及 5 个 warm 的 min/median/max、分布、SQL/EXPLAIN/原始失败在 [closeout 性能记录](../../M4-issue-core/reviews/closeout-performance.md) 及其证据根。macOS/arm64、18逻辑CPU、PG18.6；不是生产容量保证，不制造 p95。列表测模块 HTTP handler，不含网络/认证；搜索测只读 RR+Store，不冒称端到端。

| 测量 | 本次实数及限制 |
|---|---|
| 列表 | 10k/20k/100k 各 13 场景，共 39；v0 目标仍为每项目约 2 万个未删除工作项 |
| 20k 泳道空页修复 | 原 3 秒请求超时，Nested Loop 排除 101,995,000 对行；物化 cells 后请求 199.632ms，完整格数/续页/权限不变（已由 M7 插入段取代，见下方处理结果） |
| 100k 物化代价 | 首屏 SQL 中位 601.118→618.285ms（+2.9%）；空页请求 761.545→1031.342ms（+35.4%），空页 temp read/write 2876/2938→13099/16000 blocks。明确接受的本地修复代价，交 M8 评估规模路线（已由 M7 插入段取代、作废，见下方处理结果） |
| 搜索 | 100k、13 场景；中文“登录”常见/稀少 SQL 中位 44.679/42.718ms，英文 lo 38.365ms；单项目 login 31.899ms。八个标题词场景保留顺扫成本，不能承诺三字符索引 |
| 规模删除请求 | 单项目 DELETE 6.930ms；五项目工作区 DELETE 8.683ms；各含 20k 工作项及 660k 相关行，不等于任务已经结束 |
| 删除任务 | 单项目 6.282775s；工作区五任务 14.569132–14.594108s；草稿任务 0.002235s，各 1 次 attempt |
| 邻域与闸门 | 工作区任务处理中邻域 GET 最大 66.615ms / PATCH 最大 576.006ms；单热项目闸门 78 个读最大 19.774ms；200 burst 中 134 个 503、66 个成功。保留基线与完整样本 |
| 一次物理清理 | 660,026 行、697 条查询、23 表、每批≤1000，runtime 1 attempt，观察执行 12.214602s；61天删除、59天和存活行不动、严格 cutoff；不是 SLA |

**何时验收：** M8 依据这些数决定单项目超过 20k 工作项的路线、100k 临时文件代价、`-created_at` 单列索引查询、个人主页跨项目全工作区扫描、关系高度数及多进程容量。保留 P1b/P3/P5/P9 历史口径，不能选择最快一次或用机器误差抹去已测回归；任何新索引/架构另按负责人纪律裁定。

**处理结果（M7 插入段，泳道的计划翻转）：** 表里“20k 泳道空页修复”与“100k 物化代价”两行由 [M7 插入段](../../M7-collaboration/specs/M4fix-swimlanes-plan.md)取代，“100k 物化代价交 M8 评估”一项作废。M7/P3a 的规模测试查明，同一个两路窗口流按 `id` 的连接不经组键下推也会翻成嵌套循环：同库多 10 个项目时，1 万个工作项的项目的泳道列表 SQL 中位 2401 ms、空页过 3 秒期限，2 万时第一个请求就过期限。泳道 SQL 改成单流（每个工作项每个组键 × 子组键一行，三个总数都是这一条流上的窗口，组与泳道只数另一方向上的第一行），没有了两路流的连接，`cells` 不再物化；不加索引、`SET` 或统计对象，接口与游标不变。同一台机器、同一口径（1 次预热 + 5 次，列表 SQL 中位）修前 → 修后：M4 的原种子库泳道 10k 60.637 → 51.001 ms、20k 120.008 → 103.989 ms、100k 640.440 → 513.403 ms，空页请求 20k 199.1 → 164.5 ms、100k 1091.2 → 822.9 ms；多 10 个项目的库 10k 51.860 ms、20k 105.894 ms、100k 551.997 ms（空页请求 912.5 ms），计划里没有两条派生结果的连接。100k 的空页仍有临时文件（三个窗口的排序溢出，temp read/write 18005/15388 blocks，修前 14328/17302），随本条的“100k 临时文件代价”交 M8；本条其余各项不变。

<a id="M8-06"></a>
## M8-06 全应用核对与文案

- 标注块默认表情已在 M4 改原生，不再第三方图片、blob worker；M8 的原 M1/M2 CSP 事项只剩全应用核验，不重新引入 CDN。
- `CustomSearchSelect` 三个文字及 `AlertModalCore` 按钮文字，等 M4–M7 所有调用方传入后改为必传；全应用核 ModalTitle、焦点/层级/IME/嵌套 Escape。
- 编辑器当前英文操作名称已可访问，但不是全应用中文化；发布期补一致翻译并验证。（2026-12-27：编辑器的文字已全部中文化，切换语言时打开着的编辑器跟着换。）copy-hook 的 M4 例外已清空；局域网非安全上下文不能复制时应诚实反馈，Firefox 的已知浏览器限制不能靠假成功掩盖。
- M4 原 AST 动态死成员清账与历史 52 项、各包 lint 上限见 [closeout-dead-members](../../M4-issue-core/reviews/closeout-dead-members.md) / [同步核对](../../M4-issue-core/reviews/closeout-sync.md)；未来新读者/删除应重新数，不能永久借历史保留理由。

**何时验收：** M8 发布前，连同许可证、CSP、全应用文案、可达性和动态死成员统一收口。

**处理结果（M7/P8，第四条，不关闭）：** M7/P8 的死成员扫描（`--rows M7`，台账 `t1-dead-before` 与 `t7-dead-after` 逐字节相同）里有七行是本条的 M4 共用类型，路径含 “view” 被归到 M7：`web/packages/types/src/view-props.ts:82-84`（`IIssueFilterOptions` 的 `mentions`、`created_by`、`labels`：类型的用者 7 个文件都经 `keyof` 或下标读，这三个成员没有点读）与 `:147-150`（`TSpreadsheetColumn` 的 `issue`、`onClose`、`onChange`、`disabled`：`issue-column.tsx:53-57` 在 JSX 里写这四个 props，作为类型的成员没有读者）。P8 不删（M4 的共用类型，[预检 re-99](../../../reviews/re-99-M7P8预检.md) m6），读者表见 [P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#45-死成员的读者表) §4.5 与 [M1 交接的处理结果](../../M7-collaboration/handoffs/M1-closeout.md)。**何时验收：** 随本条的全应用死成员清账，这七行或删去，或在 M8 的阶段记录里逐行写明读者（文件、名称、谁在读或传它）。

**处理结果（M8/P7c，M4-06*）：** 不引入 CDN 的 CSP 与第三方请求的全应用核验做完（M8/P7c 的 T6、T10，`6b64297c`、`152dd7ba`）：CSP 不放宽、由已有的逐字测试守；`tools/keywords.json` 的 `web-absolute-urls` 让网页的源码与公开文件（`web/apps/web` 的 `app`、`core`、`public`、`styles`、`helpers` 之下与根上的 `.ts(x)`、它之下的 `.svg`，`web/packages/*/src` 之下与包根上的 `.css`；测试与生成物除外，见 [P7c spec](../specs/P7c-measure-agpl.md) §2.6）里新的 `http(s)://`、`ws(s)://` 与不带协议的 `//主机` 要么在允许的主机里、要么带理由登记（今天四条例外）；全应用巡检以构建的路由清单为准（清单里每个有路径的路由——46 个，含 404 页——都在巡检表里，多一个即红），三条页面测试走 51 站、每页判没有发往别处的请求、没有 CSP 违规，在默认套件（CI 的 Chromium）与 `m8-pages`（本机的 Chromium、WebKit；Firefox 一格未验证（环境：本机代理的 TUN；负责人 2026-12-20 定不补跑），留负责人冒烟时看）；删去 propel 的 `emojibaseUrl` 的变异让工作项详情里标注块的表情选择器一站红在 `connect-src cdn.jsdelivr.net`。许可证一项做完（12 个 `package.json` 改 `AGPL-3.0-only`，`package-license` 守住，见 [M1 交接](M1-closeout.md)的处理结果）。余项照 [M8 设计](../M8-design.md)附录 A 进 v0 之后：`CustomSearchSelect`、`AlertModalCore` 的文字 prop 改必传，全应用的 `ModalTitle`、焦点、层级、IME 与嵌套 Escape，编辑器操作名称的中文化，复制失败的如实提示，7 行动态死成员。证据：[P7c 阶段记录](../reviews/P7c-measure-agpl-review.md) §4.5、§4.8。
