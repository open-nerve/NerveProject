# M8 / P2c：Webhook 的投递（阶段记录）

> 状态：进行中（2026-12-07）。T1–T14 做完（20 个提交，§1），检查点 0 与 T14 之后的本机三路全合（§5）；T15 的 Step 1–2 做完：写入基准之后与基线交替两对、未过线，投递 worker 全忙时池的等待已记（§4.7，量到一条已知限制，§7）；6 行交接的“处理结果（M8/P2c）”（M2-5、M3-01* 的“事件”、M4-01*、M5-04w、M5-06d 关闭，M4-02 继续 P7b）、差异清单三行、设计 `:128`、`:237`、`:517`、spec 三处说法与 re-106 m11 的注、本记录 §1–§8（§8）。分支 CI 1、检查点 1 与分支 CI 2 待主控回填（§5）；§9 由主控写。此时默认 e2e 608 条，bootstrap 包 845 个顶层测试，矩阵 3794 格。
>
> - **文档**：[P2c spec](../specs/P2c-webhook-delivery.md)、[P2c plan](../plans/P2c-webhook-delivery.md)，预检 [re-106](../../../reviews/re-106-M8P2c预检.md)（修正后可执行；重要 4 条、次要 18 条照主控的裁定改入，观察择廉者改，逐条见 re-106 §6）。
> - **基线与分支**：基线 main `d1db1682`（P2b 的合并，`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，父 `43e2f6c1`、`d92d4d80`，树与分支头 `d92d4d80` 相同；main CI 47646342444 attempt 1 全绿），分支 `codex/m8-p2c`；spec 与 plan 的提交 `877de148`、`20a62646`（re-106 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2c-webhook-delivery/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 T1 与 §8 的 T1；T2–T14 只写台账；T15 照台账写 §1–§8（Step 1–2 由实现者写；§5 的检查点 0 与本机三路在内，分支 CI 1、检查点 1 与分支 CI 2 由主控回填）；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2b 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRb` = P2b 阶段记录（[P2b-webhook-management-review.md](P2b-webhook-management-review.md)），`PB` = P2b 的归档台账。

## 1. 方法与范围

照 `D:451` 与 spec §1：把 P2b 管理着的 Webhook 接上投递——外部事件的目录与合并、写的事务里排任务的订阅者、issue/planning/project 三个不带凭据的渲染端口与 §3.6 的判定表、`webhook.deliver` 的三段尝试（按 Webhook 与按工作区的在途限流与 snooze 的退避、总开关、签名、经 Webhook 的出站实例 POST、重试与停用）、`webhook_logs` 与按所有者读的记录接口、ping、每个工作区的 Webhook 数上限、`cleanup.expire_logs`、负载的契约与 `webhooks:` 根、e2e 的接收端；T1 做完 P2b 交来的出站主机上界与文档回填。纯规则与适配器测试先行（T1、T3–T5、T7–T11 先 RED，再改，再 GREEN）；契约（T6）以钉住的测试与反例、未改契约的一次运行为 RED；组合测试（T12、T13）与 e2e（T14）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 605 → 608 条只经 T14。

**Task 与提交**（全 SHA 由 `git rev-parse` 取，表里是前 8 位；增删照 `git diff --shortstat --minimal <父> <提交>`）：

| Task | 做了什么 | 提交 | 文件 | 增 / 删 | 台账 |
|---|---|---|---|---|---|
| 起草 | spec 与 plan | `877de148` | 3 | +624 −1 | PR:13–22 |
| 预检的修正 | re-106 的修正改入 spec、plan 与设计 | `20a62646` | 4 | +408 −168 | PR:23–29 |
| T1 | 出站主机的 1024 字节上界与回答头的 32 KiB；P2b 的文档回填、本记录的骨架 | `11454828`、`b3df5c21` | 5、10 | +301 −4、+148 −49 | PR:33–57 |
| T2 | 基线与试验：契约的布局（R2）、名单与分路、清理三项、写入基准之前两次；只出台账 | — | — | — | PR:61–86 |
| T3 | 队列由配置给出（`jobs.Config.Queues`）与九个配置键 | `f71c133d` | 28 | +496 −80 | PR:89–108 |
| T4 | `outbound` 的 `Post` | `bad2832c` | 3 | +465 −5 | PR:109–126 |
| T5 | 领域：外部目录、`changes`、合并、信封、签名与测试向量、重试与 snooze 的退避 | `98167a7e` | 13 | +1480 −0 | PR:127–146 |
| T6 | 负载的契约与 `webhooks:` 根、`apitest` 的出站规则；第二个提交是主控要的纯搬移拆分 | `f024c81d`、`cea50152` | 14、2 | +4641 −4、+61 −53 | PR:147–186 |
| T7 | `webhook_logs`（`00056`）、存储、删除守卫的窄例外、`cleanup.expire_logs` | `15ac3501` | 25 | +2021 −34 | PR:187–234 |
| T8 | 第 15 个订阅者；第二个提交是主控要的变化字段完备守卫 | `97b6640a`、`0729cf67` | 15、1 | +852 −25、+179 −0 | PR:235–273 |
| T9 | 三个模块不带凭据的渲染端口，issue、planning、project 各一个提交 | `0258a840`、`813b47fd`、`87a5dc63` | 10、10、10 | +959 −1、+810 −8、+649 −5 | PR:274–304 |
| T10 | `webhook.deliver`：两层在途限流、三段、重试与停用 | `b4936eb1` | 17 | +1891 −24 | PR:305–331 |
| T11 | ping、投递记录、每个工作区的上限；矩阵 6 行 36 格 | `66c20dad` | 42 | +2563 −155 | PR:335–370 |
| T12 | 组合测试：投递的全链 | `9bc3f701` | 8 | +1251 −8 | PR:374–401 |
| T13 | 组合测试：可见、记录与渲染的对照 | `ae586dbf` | 5 | +1003 −0 | PR:405–447 |
| T14 | e2e 的接收端与 API 故事 | `18a51444` | 3 | +397 −0 | PR:451–477 |
| T15 | Step 1–2：写入基准之后、池的等待、文档与本记录 §1–§8；Step 3–4（检查点 1、分支 CI 2）是主控的 | 本记录所在的提交 | 9 | — | PR:480 起 |

全 SHA：起草 `877de1484409aa541a4f961dbc9739b92c1eebcb`；预检的修正 `20a62646d3c206578950ad048da3b0d69a1b70cd`；T1 `11454828118c7514bcccd6583a5703642d07dbc3`；T1 `b3df5c21f7929b944382cd238306576332367160`；T3 `f71c133d90951631c1c9894854cd9fd92dd1897d`；T4 `bad2832c5d5e404c15964882b1f31354d419ef50`；T5 `98167a7e23db2f0a2190d2d25dfd4a1bf2f462bb`；T6 `f024c81d53d4c9b89977acd30d3167c882db6d3d`；T6 `cea50152ca84d5a25366bb868bdeedd2d0968e9d`；T7 `15ac35012d74fd2ef6797a0aa0aca6c98cc5f8e4`；T8 `97b6640ac771e2021dc2ab62c27abef3c369a0c7`；T8 `0729cf678f9aba169390c30f768587d8c1797bc3`；T9 `0258a8406ab6634d57716565246e4b573e04f7ab`；T9 `813b47fde88826c95afff70df48ba62134d22206`；T9 `87a5dc63854028a9e194b49ef106ce18771488a3`；T10 `b4936eb10c0e33a43b26d458d08e7c70b810570c`；T11 `66c20dade15c9fd62af58e94654eec087e8ed3ae`；T12 `9bc3f7014f27352e3b8b399a6189d216e1ead2b6`；T13 `ae586dbf90b29600e1394ad33e9ecc0bc43c97a1`；T14 `18a514442d937aa11f93a9474b9b0d34c1065b4a`。

`d1db1682..18a51444` 合计（`--minimal`）199 个文件 +20917 −342：`server/` 178 个（+14974 −293，其中测试文件 94 个）、`api/` 5 个（+2545 −10）、`web/` 4 个（+2007 −3）、`e2e/` 3 个（+397）、`deploy/` 1 个（+1 −1）、`docs/` 8 个（+993 −35）；`tools/`、`.github/`、`Makefile`、`turbo.json` 0 个。

## 2. 设计条目 → Task

spec §1 的表：`D:451` 的条目 → 本段的做法、节与 Task、提交、验证。

| 设计的条目（`D:451`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P2b 交来）出站主机的上界、回答头的上界 | §2.1 / T1 | `11454828` | §4.1：5 个顶层 13 + 2 格，4 个变异 |
| 队列由配置给出 | §2.3 / T3 | `f71c133d` | §4.2：config 525 名、jobs 48 名，15 个变异 |
| `outbound` 的 POST | §2.4 / T4 | `bad2832c` | §4.1：拨号时再判、3xx、4 KiB、只发调用方的头；11 个变异 |
| 外部目录与合并 | §2.5 / T5 | `98167a7e` | §4.3：39 个顶层，签名向量独立算过，39 个变异 |
| §3.2 的形状与契约 | §2.6 / T6（布局 T2） | `f024c81d`、`cea50152` | §4.3：根 24 项，出站规则 16 个反例，8 个变异 |
| `webhook_logs` 与 `cleanup.expire_logs` | §2.7 / T7 | `15ac3501` | §4.4：守卫六格、周期 7 行，25 个变异（1 个等价） |
| 订阅者 | §2.8 / T8 | `97b6640a`、`0729cf67` | §4.5：目录守卫第 15 行、完备守卫七格，18 个变异 |
| 三个不带凭据的渲染端口、判定表 | §2.9 / T9 | `0258a840`、`813b47fd`、`87a5dc63` | §4.5：22 个新顶层，20 个变异；与读接口的对照在 T13 |
| 签名、重试与停用、在途限流、总开关 | §2.10 / T10 | `b4936eb1` | §4.6：24 个变异；组合在 T12，在途接管在 T13 |
| 投递记录与 ping、每个工作区的上限 | §2.11 / T11 | `66c20dad` | §4.6：矩阵 3794 格，15 个变异 |
| 组合与 e2e | §2.12–§2.14 / T12–T14 | `9bc3f701`、`ae586dbf`、`18a51444` | §4.6：17、19、9 个变异（e2e 另 1 个等价） |
| 写入基准 | §2.2、§2.15 / T2、T15 | — | §4.7 |

交接 6 行（附录 A 去处为 P2c 的 4 行与 P2a 交来的两条验收）的“处理结果（M8/P2c）”：

| 交接 | 结果 | 证据 |
|---|---|---|
| M2-5（[`HO8/M2-closeout.md`](../handoffs/M2-closeout.md) §5，`webhook.ts`） | 关闭 | T14 |
| M3-01*（[`HO8/M3-closeout.md`](../handoffs/M3-closeout.md) §1 的“事件”） | 本条关闭（项目与工作项一半；工作区、成员的事件在 v0 之后）；§1 的“页面”与另两项照旧开着 | T12、T13、T14 |
| M4-01*（[`HO8/M4-closeout.md`](../handoffs/M4-closeout.md) M8-01） | 关闭（六项逐项指证据） | T5、T8–T14 |
| M4-02（同上 M8-02） | 反例与运行配置做完；部署说明继续（P7b） | T1、T4、T12，P2b |
| M5-04w（[`HO8/M5-closeout.md`](../handoffs/M5-closeout.md) M5-M8-04） | 关闭 | T5、T8、T12、T13 |
| M5-06d（同上 M5-M8-06 的 `TestAllPeriodicJobsRun` 一条） | 关闭 | T7 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，照台账逐条（写手的偏离与主控的收在各 Task 的末尾）；起草与预检的一条照 re-106 §6。

- **起草与预检**（PR:22–29）：起草 15 个 Task，没有须负责人决定的。re-106 修正后可执行（严重 0、重要 4、次要 18）。Ruling（主控，PR:24）：I1 照改（POST 在途时被接管，记录归渲染时的所有者，事务③不重读所有者，有格与变异）；I2 取 (a)–(e)——(a) 按工作区的在途上限由 `jobs.webhook_workers` 推出（至多 worker 数减一、至少 1，不加配置键），(b) snooze 按任务元数据里的 snoozes 退避（3 秒起、翻倍、封顶 60 秒、加抖动），(c) `webhook.max_per_workspace`（默认 20），建到上限 409 `webhook.limit_reached`（理由：任何账户都能建工作区，扇出须有界；是配置，负责人可推翻），(d) 组合测试两格各带变异，(e) 仍挡不住的写成已知限制（§7）；I3 照改（`response_status` 0–999，越出 100–599 照非 2xx 记，NUL 在截断之前换掉）；I4 照改（`cleanup.expire_logs` 进 `publishSnapshot` 与 `waitForStartupRuns` 的名单）；m6 渲染放进模块已有的 `ReadTx`（REPEATABLE READ READ ONLY），与复核的短事务先后各用一条连接；m7 `request_headers` 写成五个属性的闭合对象；m8 出站项的 `security` 规则“不带，或恰是空表”；m9 `webhookRenderer` 挪到 T10；m10 CI 的预估照 73–80% 写、T12 量完当场重算；其余次要全改，观察择廉者改。
- **T1**：
  - 格比 spec §2.1 的多：链接、重定向、图标、`Admit` 各有 1024 字节收的一格（派单的要求），是 1025 字节那一格的正的对照——1024 处转换确实发生、请求照常完成，所以 1025 处“没被叫到”说明的是上界，不是夹具不通。
  - 不靠计时的“IDNA 没被走到”：`net/http` 在 `connectMethodForRequest` 里先做 `canonicalAddr`（IDNA），随即拨号，拨号函数再解析转换后的名字。链接与重定向的格用 508 个 ü 的主机与注入的解析器：1024 字节时解析器收到 `idna.Lookup.ToASCII` 的结果（转换跑了），1025 字节时解析器与拨号都没被叫到。图标的格在 `linkpreview` 包外引不到注入的依赖，改用回环字面量垫 IDNA 丢掉的码点（U+00AD、U+200B）：`net/http` 把它转回 `127.0.0.1` 再拨，本机的 danger 夹具收到套接字就是转换跑了，不经 DNS（探针 `t1-probe-idna-padding`）。
  - `Post` 的格不在 T1：`Post` 是 T4 加的，同走 `parseTarget`，它的格在 T4 的 `post_test.go`。
  - 契约只改 `WebhookURL` 说明里“第 3、4 位”那一句，不加“原样超过 1024 字节的主机名答 `url_not_allowed`”半句：spec §2.1 只点名那一句；代价是契约字面上仍不提原样的上界（PR:53）。
- **T2**（PR:84、86）：plan 点名的标签都跑了、都过；另加的只读检查（全布局的整条工具链、lint 的 recommended 比较、名单脚本、清理三项）与两张失败或误跑的收据留档；预言全中（807 = 203 + 280 + 324、订阅者 14、周期 5 行、矩阵 3758）。主控收：布局不用退路，交 T6 四件（webhook 的配置保持修剪、kin 分得出 `security: []` 与缺、写作规则给出站项一条、`operationId` 的警告交 P3b）；写手误在主目录写了一个 `.placeholder` 又删去，主控核过主目录干净、在 main `d1db1682`。
- **T3**：`TestValidateReportsEveryInvalidKey` 加 8 行期望——新键的校验对零值配置必各报一行（PR:93）；`load_test.go` 的 `testBase` 带上新键、净 0 行（PR:94）。主控收（PR:108）：两条确认；记给 P3a：`config.go` 恰 400 行。
- **T4**：`Post` 的那次传输关压缩（`DisableCompression`），否则 `net/http` 自加 `Accept-Encoding: gzip` 并透明解压，违“请求头整组由调用方给”（探针 `t4-probe-post-headers`，PR:114）；`t4-mut-rebind` 不换成真的 `http.DefaultTransport`（会真解析 `hook.test`、真拨元数据地址），换成以注入的拨号函数拨、不判的传输（PR:119）。主控收（PR:126）：两条接受。
- **T5**：`Externals` 答 `([]External, error)`，spec R5“未知的类型是错误”（PR:132）；导出比 plan 多 `Kind` 与五个常量、`TypePing`、`Resource`、`Change`、`OtherEndReads`、`PingData`，各有用者（PR:133）；`Change` 的 JSON 一侧为空即省（PR:134）；评论的 `issue` 变化在规则表里是“不给”（PR:135）；三个变异的写法不照字面（循环的守卫，PR:140）。主控收（PR:146）：偏离 1 照收，并要 T8 加 bootstrap 一级的完备守卫（生产者能发的每个变化字段经 `Externals` 不出错，变异必红）；偏离 2–6 接受（`WebhookChange` 四个字段可缺或 null，交 T6）。
- **T6**：契约文字改实两处——每项 `2XX` 写“投递再试到最后一次”，`webhook.ping` 写“测试投递不再试”（PR:159）；形状的钉法：属性除去各级 `description` 比、`required` 作集合（PR:167）；渲染的 `data` 样本取读形状的生成类型去掉 `webhookShapes` 的字段（PR:168）；另加 `TestWebhookContractSignsAsTheDomainDoes` 与四个变异（PR:169）；bootstrap 直接以 kin 载 `api/dist/openapi.yaml` 校验（PR:170）；`WebhookPingEvent` 的 `actor_id` 先照 T2 可空（PR:171）。主控收（PR:178）：偏离 1（`rules_test.go` 422 行，越 400）不照收，同一写手补一个纯搬移的提交拆出 `rules_outbound_test.go`（`cea50152`，422 → 369 + 61 行，PR:186）；偏离 2–5、7 接受；偏离 6 交 T11 收紧为非空（T11 做了：契约拒不带发起者的 ping，PR:350）。
- **T7**：存储的新方法各自成接口（`ActiveHooks`、`DeliveryStore`、`DeliveryLogs`），不进 P2b 的 `app.Store`（PR:197）；`Disable` 的 `keyID` 取 `[16]byte`，与 `SecretKeyID` 同型（spec 写 `[]byte`，PR:198）；`ActiveHooks` 只读 id 与五个开关，`ExpireLogs` 自成一条提交的语句、批量越界即错（PR:199）。主控收（PR:234）：`t7-mut-expire-plain-cte` 两次存活，是等价变异（PostgreSQL 不内联带 `FOR UPDATE` 的 CTE，探针 `t7-probe-expire-plan`），接受；`store.go` 的 `Store` 说明只提 P2b 的两个端口，交 T10 或整审。
- **T8**：`WH/app/fakes_test.go`（394 行）不改，订阅者的两个假端口写在新测试文件里（PR:241）；`riveradapter.Inserter` 带 `InsertTx` 与 `InsertManyTx`，前者给 T11（PR:242）；投递 id 与外部事件 id 取自同一个 `newID`（PR:243）；`projectDeletionPublisher` 的 `Enqueueing` 取 `testEnqueueing(t)`（PR:244）。停下报告（PR:262）：issue 模块没有导出的活动字段名单，完备守卫没写。Ruling（主控，PR:265）：取 A——新文件 `BS/webhook_rules_complete_test.go`：project、planning 的 `*Changes` 以反射把每个字段设成非零，issue 导出的 `Update` 经 `UpdateActivity`，加 `TriageActivity`、`ParentActivity`、`CycleMoved`，都经 `Externals` 不出错；未导出的生产者（`sort_order`、提及、评论、关联、链接、附件）由组合测试守（T12 覆盖 23 种），说明照实写；不取 C（从 issue 模块导出字段目录是跨模块的重构）。偏离 1、2 接受。守卫收（`0729cf67`，PR:273）。
- **T9**：端口在调用方给的事务里读、自己不开事务（PR:276）；issue 的端口放 `MOD/issue/app/webhook_render.go`，`ports.go` 已 395 行（PR:277）；`shared.RenderSeen` 的零值是 `RenderHidden`（PR:278）；R7 的“被移出的成员”由 `is_active` 挡、不是由 `deleted_at`——移出是 `EndMember`（行留着），删项目时以同一刻软删全部成员行（PR:293）；已删项目的“工作区的角色取现在的”经 `Authorizer` 对 `project.list` 取，不另读 `workspace_members`（PR:294）。主控收（PR:304）：偏离 1 接受，T10 须有格与变异钉住渲染在 `ReadTx` 里；偏离 2 接受；偏离 3 两个条件都留、各有格与变异，T15 改 spec 的话（做了，§8）；记：`project/module.go` 389 行。
- **T10**：`t10-mut-last-by-config` 改在 worker（`MaxAttempts` 由 `domain.MaxAttempts(w.delays)` 取），不在用例（PR:315）；新的假件放 `WH/app/deliver_fakes_test.go`（PR:316）；`Poster` 的端口不带 `net/http`，错误类由 bootstrap 的 `webhookPoster` 转（PR:317）；`Execute` 答 `(Outcome, error)`（PR:318）；渲染的隔离与“不同时占两条连接”在 bootstrap 一格里以一条连接的池钉（PR:319）。主控收（PR:331）：偏离 1–3 接受；写手指出接线一级的错（把 `Tx` 当 `ReadTx` 传）T10 抓不到——Ruling：交 T12 经真的 `newApp` 钉，两处变异必红（P2b re-105 I5 的教训）；`store.go` 的 `Store` 说明与 `app.go` `newAppWithFactories` 的“六个次序”说明交整审的修复轮。
- **T11**：开工前停下报告（PR:341）：建时锁工作区行要 workspace 模块给端口；上限会让不在名单的 `webhook_takeover_test.go` 第 6 次建起 409。Ruling（主控，PR:341）：(1) 取 A——workspace 模块加窄端口 `WorkspaceLocks.LockWorkspaceBySlug`（以已有的查询，无新 SQL），webhook 的 `ShareWorkspaceBySlug` 失去调用者即删；不取 B（建议性锁不是 R23 说的工作区行）；(2) 准改 `webhook_takeover_test.go` 的准备（建后软删），不抬上限；(3) 准名单外的 `deliver.go`、新的假件文件、契约的一个反例、`adapter/http` 的新测试文件，约 41–42 个文件。续做的 Ruling：记录页的形状是 `{data, next_cursor}`（`v0-design.md:182` 与仓库 10 个分页无一例外；spec 的字面是 `{items, …}`，PR:352）；记录列表先解游标（400）、再判页的大小（422）、再判定（PR:353）；ping 成功也不清连续失败（PR:357）；`t11-mut-limit-lock` 改在 `BS/webhook_ports.go`，另加 `t11-mut-dir-lock`（PR:358）；建的互斥一格是新顶层 `TestTwoCreationsInAWorkspaceTakeItsRowInTurn`（PR:359）；`webhook_locks_test.go` 每个写在自己的格前建两个、格后软删（PR:360）；`X-Nerve-Delivery` 不带 `format: uuid`（PR:361）。主控：自动的安全审查报 `ping.go` 让非所有者接管——核过是 `L/t11-mutations.py:60` 的变异、已还原，不适用（PR:362）。主控收（PR:370）：偏离 1–7 接受；记：`permission_matrix_webhook_test.go` 恰 400 行。
- **T12**：请求头的允许集合多 `Connection`（出站传输 `DisableKeepAlives`，`net/http` 自加 `Connection: close`，PR:378）；K2 放新文件 `BS/webhook_external_types_test.go`（PR:379）；等投递的写之间隔 120 毫秒（`insertNotifyGap`：River 同一队列 100 毫秒之内只发一次插入通知；K2 8.9 → 3.5 秒，PR:380）；级联、重试两个世界的 `webhook` 队列只 1 个 worker、重试世界的间隔只一个 1 秒（PR:381）；“超时按间隔重试”在黑洞①一格核（re-106 m10，PR:382）；接线一级的渲染隔离 `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（PR:383）；② ③ 的时限 3 秒、1 秒（① 2 秒），不取“有层时最慢值的两倍”（PR:385）；`t12-mut-rollback` 改在 `PF/jobs/inserter.go`（PR:389）；`t12-mut-poster-instance` 写作 `outbound.New(outbound.Options{})`（PR:390）；拨号时再判的地址是 169.254.169.254 的字面量（PR:391）；主控点名的两个 `ReadTx` 变异记为 `t12-mut-render-readtx-wiring`、`-module`（PR:392）；`t12-new-tests-json` 多带 `TestAllPeriodicJobsRun`（PR:393）。主控收（PR:401）：偏离 1–10 接受；② ③ 的时限在分支 CI 上看抖不抖。
- **T13**：对照直接调端口，端口由 `appRenderer` 照 `newAppWithFactories` 的几步接出（PR:410）；对照的读者按账户去重、每个读者读全部资源（PR:411）；③ 的“在途”以一个 worker 的世界与被扣住的 ping 造（PR:412）；② 的父项取所有者读不到的父项（PR:413）；`t13-mut-credential` 写成 issue 端口先 `shared.RequireActor(ctx)`（PR:414）；`t13-mut-project-gone` 把 `ErrNotVisible` 判成 `RenderGone`（PR:415）；“不泄漏”查 T13 产出的每一个负载（PR:416）；降级的三种照设计 §3.6（PR:417）。偏差（PR:444）：每个变异跑全部 7 个测试、记下的红比 plan 写的多；另加三个变异；`appRenderer` 在测试里镜像 `newAppWithFactories`。主控收（PR:447）：接受；`appRenderer` 抄约 30 行接线，交整审：是否抽一个共用的构造。
- **T14**：`t14-mut-receiver` 的验签一格落在 ② 与 ③（ping 的正文重新序列化不变，PR:469）；只跑 plan 点名的这一个故事，W3（API）等交分支 CI 1（PR:470）；偏差（PR:475）：另加 7 个变异（6 个计入，`plain-compare` 等价不计）、`answerNext` 依次收多个状态等。主控：自动的安全审查报 `webhook.ts` 的验签短路——核过是 `t14-mut-verify` 的变异、已还原，不适用（PR:455）。主控收（PR:477）：偏离 1–6 接受；`t14-mut-plain-compare` 存活（时序测不出），已在整审清单。
- **主控（T14 之后）**：计划 `:91` 的“T11 之后的本机三路”漏了，补在 T14 之后（PR:478，§5）。分支 CI 1 之后的一条（PR:484）由主控回填。
- **T15（Step 1–2）**：
  - 池的等待的探针第一稿以 15 秒的 `await` 断言另一个工作区的投递送到，红在那里（`t15-pool-wait` exit 1，写总结之前）；那是要记的发现、不是探针该断言的，改为只量（至多 3 分钟）并读那一刻 `webhook` 队列的状态，以 `t15-pool-wait-2` 为准（§4.7）。探针另把 `webhook.max_per_workspace` 设 20（test 的 5 建不出 6 个）、加一段无 Webhook 的对照与另一个工作区的投递时间，都在 spec 的最低要求之外。
  - spec 三处说法照实改：§2.9 的“被移出的成员”（T9 偏离 3）、§2.11 的 `{data, next_cursor}`（T11 的 Ruling）、§2.12 的请求头加 `Connection`（T12 的 Ruling）；re-106 m11 的“修法”一格留原话、加 T15 的注。plan 的文件名单 7 个，因此 9 个（§8）。

## 4. 证据

### 4.1 出站的上界与 POST

- **T1 的主机上界**（`PF/outbound/client.go` 的 `maxHostBytes` 与 `parseTarget`）：`target.Hostname()`（`url.Parse` 解过百分号之后、任何转换之前）超过 1024 字节即 `ErrBlocked`，查在 `parseTarget` 的第一步；`parseTarget` 是 `Get` 每一跳（第一个地址、重定向的 `Location` 回到循环顶上再过它）与 `Admit` 的第一步，链接预览的图标地址经 `Get`，所以拒在任何解析、`net/http` 的转换与拨号之前。与 `WH/domain/url.go` 的 `maxRawHostBytes` 同数同理，说明互相指着（平台引不到模块，不共用一个常量）。
- **T1 的回答头上界**（`PF/outbound/transport.go`）：`MaxResponseHeaderBytes: 32 << 10`（S3 传输的先例），超出的回答 `classify` 归 `ErrUnreachable`。
- **格**（新文件 `PF/outbound/host_limit_test.go`、`PF/outbound/linkpreview/long_host_test.go`，五个顶层 13 + 2 格）：`TestParseTargetBoundsTheHostInBytes`（1024 收、1025 拒、百分号编码的 1025 拒）；`TestGetRefusesALongHostBeforeNetHTTPConvertsIt`（链接、重定向各 1024、1025）；`TestAdmitRefusesALongHostBeforeAnyLookup`（1024 查一次、1025 不查即拒）；`TestGetReadsAtMost32KiBOfResponseHeaders`（31 KiB 收、32 KiB 的值答 `ErrUnreachable`）；`TestAnIconHostLongerThan1024BytesIsBlockedBeforeIDNA`（1024 图标取回；1025 图标一步归 `blocked`、没有套接字、页面的元数据照常）。
- **RED、GREEN 与变异**：RED `t1-red`（恰是 1025 字节与回答头的 7 格红）；GREEN `t1-outbound`、`t1-outbound-2`（686 个名字，对 `PB` 的 `t2-outbound`、`t3-outbound-2`、`fx-outbound` 与本段的 `t1-outbound-base` 都缺 0，`t1-outbound-compare`、`-2`）；扫查 `t1-scan`（bootstrap 的 Outbound、LinkPreview、Crawl、Webhook 21 个顶层）；变异（`L/t1-mutations.py`）`t1-mut-host-cap` → 1025 的 6 格，`t1-mut-host-off-by-one` → 1024 的 5 格，`t1-mut-host-chars` → 1025 的 6 格，`t1-mut-header-cap` → 32 KiB 一格，都 `restored=yes`，在最终的字节上以 `-2` 重跑一次相同。
- **T4 的 `Post`**（`PF/outbound/post.go`，与 `Get` 共用 `client.go` 的判定与拨号；格在 `post_test.go`）：同一个 `Client` 的 `Post` 走 `parseTarget`（含 T1 的上界）、`Admit` 的判定与拨号时以同一策略的再判——DNS 改指的一格：第二次解析答私网即拒、0 次拨号；不跟随重定向（3xx 照答到的交回）；10 秒的期限；回答体至多留 4 KiB（无尽的体也即回）；请求头只发调用方给的（传输关压缩，§3 的 T4），`net/http` 只多加 `Content-Length` 与 `Connection: close`。RED `t4-red`（编译：缺 `Post`、`PostResult`）→ GREEN `t4-outbound`、`-2`（715 个名字，对 686 缺 0、多 29）、`t4-scan`（21 个顶层）、`t4-stress`（`-race` ×30）；11 个变异（plan 6 个、另 5 个）都红，`t4-mut-ua` 在最终字节上 `-2` 也红（PR:125–126）。

### 4.2 队列与配置

- **队列**（`PF/jobs`，T3）：`jobs.Config` 去掉写死的两个 worker 数、改为 `Queues map[string]int`，由配置给出（新的 `webhook` 队列的 worker 数取 `jobs.webhook_workers`）；`jobs.New` 拒空表与小于 1 的数；登记任务与周期任务时它的队列不在配置里即失败（R22；`TestJobRegistration` 加 9 格，`TestAQueueTheConfigGivesIsWorked`）。
- **九个配置键**：`jobs.webhook_workers`（默认 5）、`webhook.delivery_enabled`（true）、`webhook.retry_delays`（`[1m, 5m, 30m, 2h, 6h]`：6 次尝试、间隔合计 8.6 小时）、`webhook.disable_after`（10）、`webhook.log_retention`（720h）、`webhook.max_per_workspace`（20，1–1000）、`cleanup.expire_logs_interval`（1h）、`cleanup.expire_logs_batch`（1000，1–10000）、`cleanup.expire_logs_budget`（30s）；`config.test.yaml` 的 `retry_delays` 五个 1 秒、`disable_after` 3、`max_per_workspace` 5；`testConfig` 的周期间隔照别的周期用 `time.Hour`（I4）；按工作区的在途上限由 `jobs.webhook_workers` 推出、不加键（I2 (a)）。
- **测试与变异**：RED `t3-red-jobs`、`t3-red-config`（编译）→ GREEN `t3-config` 525 名（T2 的 431 缺 0、多 94：`TestDeliveryKeysLoad` 36 格、`TestDeliveryKeysRefuseMalformedValues` 7 格、`TestDeliveryKeysValidate` 34 格等）、`t3-jobs` 48 名（38 缺 0、多 10）、`t3-scan` 106 过 3 跳、`t3-scan-extra` 8 过；15 个变异（plan 8 个、另 7 个）都红，`t3-mut-args-queue` 第一次是编译失败、以 `-2` 为准（PR:95–107）。

### 4.3 外部目录与契约

- **T2 的布局试验**（`L/t2-payload-layout.md`）：契约的摆法（R2：`WebhookIssue` 在 `issue.yaml`、`WebhookProject` 在 `project.yaml`，跨文件 `$ref`）整条工具链都过（codegen、build、bundle、dedupe、ts、tsc、kin、apitest），不用退路。
- **T5 的领域**（`WH/domain`，纯函数）：33 种内部事件里取 30 种，映射成 23 种外部类型、五类开关；`changes` 照 P2a spec §2.2 的八条，各有格；一次发布之内按工作项合并；信封；签名 `X-Nerve-Signature: t=<秒>,v1=<十六进制>` 覆盖 `"<t>.<正文>"`，spec §2.5 的测试向量 `v1=4cd58b56…` 由 Python 的 `hmac` 独立算出、与 spec 相同（`t5-vector`）；`NextRetry` 与 snooze 的退避。RED `t5-red`（编译）→ GREEN `t5-domain`、`-2`…`-4`（39 个顶层：新 27 个、P2b 的 12 个不少；30 种内部类型各一格）；39 个变异（plan 16 个、另 23 个）两轮 78 次都红（PR:145–146）。
- **T6 的契约**：`webhooks:` 根 24 项（23 种外部类型与 `webhook.ping`）、六个信封；`WebhookIssue`、`WebhookProject` 两个显式的形状由读形状钉（`TestWebhookContractShapesAreTheReadShapesLessTheReadersFields`）；24 种类型以 T5 的 domain 造体逐一过契约（`TestWebhookContractTakesWhatTheDomainSends`）；根与目录一致（`TestWebhookContractRootIsTheCatalog`）；说明里的测试向量以 `domain.Sign` 重算（`TestWebhookContractSignsAsTheDomainDoes`）；`apitest` 的出站项规则 16 个反例（`rules_outbound_test.go`）；生成物只加。RED `t6-red`（bootstrap 4 个顶层、apitest 17 个反例）→ GREEN `t6-contract`、`t6-apitest`（125 = T2 的 106 + 19，少 0）、`t6-api-client`、`t6-scan`（18 个顶层）、`t6-gen-check`；8 个变异（plan 4 个、另 4 个）两轮都红，契约的变异之后生成物与变异之前逐字节相同（`t6-regen-*`）；`redocly lint`（recommended）只多 24 条 `operation-operationId`，交 P3b（PR:177–178）。

### 4.4 表、记录与保留

- **`webhook_logs`**（`00056_webhook_webhook_logs.sql`）：每次真正发出的请求一行；`webhook_id`、`owner_id` 两条外键 `ON DELETE CASCADE`；投递 id、外部事件的 id 与类型、第几次；请求的地址、头（`jsonb`）、体（至多 65536 字节，另记是否截断）；回答的状态（0–999）或错误类（`timeout`、`unreachable`、`blocked`）恰有一个，回答体至多 4096 字节且只在有状态时；耗时非负；7 个 CHECK、3 个索引；没有 `workspace_id` 与 `deleted_at`。与 Plane 的对照见差异清单二。
- **存储**（`WH/adapter/postgres`）：`HookForDelivery`、`Disable`（七格）、`RecordFailure`（五格与并发）、`ClearFailures`、`InsertLog`（状态 0、99、600、999 与规整的体）、`ListLogs`（翻页与所有者）、`ActiveHooks` 与它的 `EXPLAIN`（走 `webhooks_workspace_id_active_idx`）、`ExpireLogs`（界、批、锁与强制重扫的计划）。
- **删除守卫的窄例外**：`keysTo` 恰认 `webhook_logs.webhook_id → webhooks`（CASCADE）与 `webhooks.workspace_id → workspaces` 两条外键时，从未盖章的表里去掉 `webhook_logs`、不进盖章的键；`TestKeysRequireExactWebhookLogEndpoints` 六个反例格（端点不对、多一条外键、另一条路即失败）。清理三项与 T2 相同（47 名、660048 行 1 次、演练逐键同）。
- **`cleanup.expire_logs`**（`BS/expire_logs.go`）：分批、预算、`MATERIALIZED` 的 CTE 锁住到期的行再删；`TestExpireLogsJob`、`TestExpireLogsKeepTheRetentionOnTheBusinessClock`、`TestExpireLogsDeleteInBatchesWithinTheBudget`、`TestExpireLogsLeaveACleanedUpWebhooksLogsToTheCascade`；`TestAllPeriodicJobsRun` 5 → 7 行（`files repeats` 补上 `asset.cleanup`，`expire repeats` 新），`t7-boot` 里七行都过（`files repeats` 3.61 秒），去掉 `cleanup.expire_logs` 的登记七行都红（`t7-mut-expire-job`）。
- **测试与变异**：迁移 203 个过（加 `TestWebhookLogsSchema`）、`t7-boot` 189 个过；25 个变异（plan 13 个、另 12 个），24 个红，`t7-mut-expire-plain-cte` 是等价变异、存活（§3 的 T7）（PR:232–234）。

### 4.5 订阅者与渲染端口

- **T8 的订阅者** `webhook_enqueue_deliveries`（第 15 个，`HandleAll` 收 30 种）：总开关关着不映射、不读；一次发布每个工作区一次带索引的读（`ActiveHooks`）；一次 `InsertManyTx`（平台的 `InsertManyFastTx`），在写的事务里；优先级：账户的写 1、nerve 自己的写 4；次数照配置（test 6）。目录守卫 `TestTheAppsEventSubscribers` 第 15 行与改写的第二格；组合 `TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction`（账户的写恰一个任务、带的参数；被拒的发布连同任务回滚；自动归档无执行者、优先级 4）与 `TestWebhookEnqueueNothingWithTheSwitchOff`；bootstrap 368 个测试过（每次经应用发布者的写都跑 `Externals`）。10 个变异（plan 7 个、另 3 个）都红（PR:264–265）。
- **T8 的完备守卫**（`0729cf67`，`BS/webhook_rules_complete_test.go`）：七格 43 个字段名（project 16、cycle 5、module 8、工作项的改 11、分诊、父、迭代转移各 1）经 `Externals` 不出错；RED `t8-red-guard` → GREEN `t8-guard`；8 个变异（主控点名 2 个、另 6 个）都红（PR:272–273）。
- **T9 的渲染端口**（issue 的工作项与评论、planning 的迭代与模块、project 的项目与删除前的可读，各一个提交、每个提交自绿）：以所有者经 `Authorizer` 判，镜像各模块的读接口（含访客只看自己的规则）；输出过 T6 的契约形状（`gen.WebhookIssue`、`gen.WebhookProject` 由映射格以 `CheckSchema` 走到）；读者专属与签名的字段不出；端口在调用方给的事务里读（五个 outside-tx 变异）；删除前的可读：删除时的成员、工作区管理员、公开项目的工作区成员，被移出的成员由 `is_active` 挡（两个条件各有格与变异）。RED `t9-red-issue`、`-planning`、`-project`（编译）→ GREEN 新顶层 8 + 7 + 7 = 22 个；扫查 137、70、103 个过；20 个变异（plan 10 个、另 10 个）都红（PR:303–304）。

### 4.6 投递、限流与停用

- **T10 的 `webhook.deliver`**（`WH/app/deliver.go`、`WH/adapter/river/deliver_worker.go`）：总开关（关着即结束、不读）→ 限流器（每个 Webhook 至多 1 个、每个工作区至多 `max(1, worker 数 − 1)` 个在途，`defer` 放；取不到即 `Later`，照 snoozes 退避）→ 事务①（READ COMMITTED：读行，以所有者判 `webhook.write`，`Open` 密钥，两种停用）→ 渲染（`ReadTx`，REPEATABLE READ READ ONLY，事务①提交之后开；一条连接的池上实证，`TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck`）→ 事务外签名与 POST（五个头）→ 事务③（记录行归事务①的所有者，接收端的列经 `LogResponseBody` 规整，计数的原子 UPDATE，用尽即计、连续 `disable_after` 个即停用）。RED `t10-red`、`-2`（编译）→ GREEN `t10-boot`（21 个顶层，新 5 个）、`t10-app`、`t10-river`（`-race`，新 21 个顶层）、`t10-scan`（153 过 1 跳）；24 个变异（plan 17 个、另 7 个）都红（PR:330–331）。
- **T11 的 ping、记录与上限**：`POST …/ping` 答 202 与投递 id（总开关关着 409 `webhook.delivery_disabled`）；`webhook.ping` 的 worker 同一个 `Deliver`，一次、不重试、不计数、停用着的也发、不接管；`GET …/deliveries` 游标分页 `{data, next_cursor}`，只列调用者是所有者的行；建到 `webhook.max_per_workspace` 答 409 `webhook.limit_reached`，建时经 workspace 的窄端口在工作区的行上 `FOR NO KEY UPDATE`，锁外数一次、锁内再数（`TestTwoCreationsInAWorkspaceTakeItsRowInTurn`）。RED `t11-red`、`-2`（编译）与 `t11-red-boot`（矩阵红 31 格等）→ GREEN `t11-matrix`：`TestPermissionMatrix` 3794 格 = T2 的 3758 + 36，0 失败、0 跳过；15 个变异（plan 5 个、另 10 个）都红（PR:351–370）。
- **T12 的全链**（K2–K5、K9 的投递时；8 个文件，无产品代码）：`TestWebhookDeliveryOfEachExternalTypeOnce`（23 种逐一写一次，订阅了的恰收一次、没订阅的不收，信封以契约的形状核，签名验得过；自动归档 `actor_id` 为 `null`；被后面的订阅者拒掉的发布连同任务回滚、一个不投）；`TestWebhookCascadesAreTheirWorkItemsUpdates`（迭代转移、分诊、链接、附件、关联并入所属工作项的 `issue.updated`；迭代、模块连同删除只投父事件）；`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（500、302、连不上，同一投递 id，用尽计数、连续 3 个停用）；`TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing`；黑洞三格（① 一个黑洞只占一个 worker、请求期间不持连接，超时按间隔再排；② 一个工作区 5 个黑洞时另一工作区的投递 3 秒内到，有层 65–67 毫秒、去层 9.88 秒；③ 一个黑洞积压 200 个任务、各 snooze 两次之后另一个 Webhook 1 秒内到，有退避 16–19 毫秒、去退避 1.66–1.80 秒，`BS/webhook_blackhole_test.go:26-35`）；`TestWebhookDeliveriesGoThroughTheWebhookInstance`（经 Webhook 的出站实例；库里改成 169.254.169.254 的那一个记 `blocked`、0 个请求、任务取消、计一次失败）；`TestWebhookDeliveriesOffEndQueuedOnesUnread`（总开关）；ping 两格；`TestWebhookRelationReadingsAreTheIssueModules`；接线一级的 `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（`t12-mut-render-readtx-wiring`、`-module` 红）。17 个变异都红（PR:400–401）。
- **T13 的可见、记录与对照**（5 个新测试文件，无产品代码）：只投所有者读得到的（只看自己的访客、读不到的父项与关联的另一端只给 id、另一端不投）；项目删除时排着的不投，R7 两面（`project.*` 投给不是成员的管理员，工作项的不投）；降级、离开、被停用即 `owner_not_admin`，撤会话与 PAT 照投；新签名密钥即 `secret_unavailable`，换密钥恢复；记录归渲染时的所有者（接管与在途，I1）；渲染与读接口 24 个读者逐格同，只容两处（只看自己的访客的 `parent_id`、管理员兼访客的 `intake.duplicate_to_id`：读接口置空、渲染给存的 id，合设计 §3.6 负例 ②）；负载里没有签名地址、邮箱与读者专有的字段。19 个变异（plan 16 个、另 3 个）都红（PR:419–447）。
- **T14 的 e2e**：`e2e/fixtures/webhook.ts` 的接收端记原样字节、以 `crypto.timingSafeEqual` 验签；`e2e/stories/webhook/k2-webhook-delivery.spec.ts` 三条（① 测试向量与 14 格的验签表、ping 与记录；② 建、改、删各一次、没有读者字段与邮箱；③ 先 500 再 200，同一投递 id 重签再来）；`t14-story` 过（8 passed = 本故事 3 条 + chromium 依赖的 s3-fixture 5 条）；`t14-list` 608 条 / 200 个文件；9 个变异红、`t14-mut-plain-compare` 等价存活（PR:453–477）。

### 4.7 写入基准与池的等待

**写入基准**（`TestThePatchBenchmark`，spec §2.15、R20；`L/t15-bench.md`）：基线 `d1db1682` 在临时 detached worktree 里（用完删，`t15-worktree-list`），分支 `18a51444`；两边的两个基准文件逐字节相同。次序 base-1、branch-1、base-2、branch-2，每次之前 testcontainers 0 再 20 秒（`t15-wait-bench-*`）；命令同 T2。PATCH 的 p50 / p95 / 最大（毫秒），各 20 个样本（最近秩，p95 = 排序后第 19 个）：

| 运行 | 树 | 收据（exit、秒） | (i) 安静 | (ii) 连续 |
|---|---|---|---|---|
| `t2-bench-1`（T2，之前） | `b3df5c21` | 见 `L/t2-bench.md` | 7.48 / 9.20 / 9.23 | 4.22 / 6.47 / 8.75 |
| `t2-bench-2`（T2，之前） | `b3df5c21` | 同上 | 8.03 / 9.37 / 9.44 | 4.00 / 4.78 / 6.58 |
| `t15-bench-base-1` | `d1db1682` | 0、55.0（新 worktree 第一次编译） | 6.15 / 7.71 / 8.57 | 3.73 / 4.08 / 4.55 |
| `t15-bench-branch-1` | `18a51444` | 0、47.0 | 6.91 / 8.10 / 10.20 | 3.66 / 4.15 / 4.49 |
| `t15-bench-base-2` | `d1db1682` | 0、46.0 | 9.39 / 10.37 / 10.76 | 3.99 / 6.82 / 7.18 |
| `t15-bench-branch-2` | `18a51444` | 0、46.4 | 8.97 / 11.20 / 11.85 | 3.74 / 5.58 / 6.38 |

分支对同一对的基线（`t15-bench-compare`）：p95 第 1 对 (i) 1.051、(ii) 1.016，第 2 对 (i) 1.081、(ii) 0.818；线是两对都过 1.3 倍，没有一项过，不停。两次基线之间（安静 p50 6.15 → 9.39）差得比任一对内都大，是时段；读路径 GET 同样漂（安静 p50 3.82、3.90、6.33、5.20）。安静的间隔四次都 2000–2002 毫秒，每个样本 200。无 Webhook 时分支给 PATCH 加的只是订阅者映射一次、以 `webhooks_workspace_id_active_idx` 读一次、什么也不插。

**池的等待**（spec §2.15、`D:359`、re-106 o12；只记录、不设线；探针 `L/probes/zz_probe_pool_wait_test.go`，拷进 `BS` 跑、跑完删）：基准的世界（app 的池 4 条，`webhook` 队列 5 个 worker、工作区的在途位 4），基准的三组跑两段——对照（无 Webhook）；再加 acme 的 6 个订阅 issue、各指一个黑洞（只收不答）的 Webhook（每个 PATCH 在它的事务里排 6 个投递，60 个 PATCH 共 360 个）与另一个工作区 Beta 的一个答 200 的 Webhook。每组前后读 app 池的 `pgxpool.Stat`，每 100 毫秒采样 `webhook` 队列 running 的任务数与池借出的连接数；最后写一次 Beta 的工作项，量它的投递多久到。`t15-pool-wait-2` exit 0（116.0 秒）：

| 组 | PATCH p50 / p95 / 最大（毫秒） | 取连接 | 遇空（每次等，毫秒） | 取连接的总时长（毫秒） |
|---|---|---|---|---|
| 对照 预热 | 3.47 / 5.07 / 5.61 | 167 | 15（4.55） | 68.30 |
| 对照 安静 | 6.88 / 7.88 / 10.90 | 334 | 0 | 0.16 |
| 对照 连续 | 3.73 / 5.39 / 6.72 | 166 | 12（3.67） | 44.04 |
| 6 个黑洞 预热 | 3.96 / 4.54 / 8.77 | 181 | 18（2.09） | 37.58 |
| 6 个黑洞 安静 | 7.40 / 8.02 / 8.39 | 878 | 2（0.88） | 2.29 |
| 6 个黑洞 连续 | 3.86 / 4.18 / 4.55 | 168 | 13（3.63） | 47.25 |

- PATCH 看不出代价：6 个黑洞占满工作区的位时安静、连续的 p95 8.02、4.18 毫秒，对照 7.88、5.39。`webhook` 队列的周转多了取连接的次数（安静 878 对 334），没有多出等待：遇空在安静组 2 次（每次 0.88 毫秒），预热与连续组两段一样 12–18 次（每次 2–4.6 毫秒，是 4 条连接对 M4 的背靠背请求对，有无 Webhook 一样）；取消 0；100 毫秒采样的借出数两段都至多 1。
- `webhook` 队列：running 的采样 p50 5、p95 7、至多 10（多于 5 个 worker 的读法：River 的完成器分批写回，答完的任务写回之前仍是 running）；黑洞收了 28 个请求；`webhook_logs` 25 行；末了 361 个任务未结束（acme 的 360 个——超时的再排——与 Beta 的 1 个）。
- **另一个工作区的投递等了 26.28 秒**（Beta 的任务：第 1 次、snooze 0 次，插入之后 26.27 秒才被取）。那一刻 `webhook` 队列 available 292 个（已到期 270 个）、scheduled 64 个、running 4 个（acme 的黑洞）。读法：按工作区的在途位让第 5 个 worker 空着（T12 ② 只有 5 个投递时 65–67 毫秒），可 River 按 priority、scheduled_at 取到期的任务，每次取至多空着的 worker 数、取的冷却 100 毫秒；Beta 的任务最后插入，排在 acme 已到期的 270 个之后，那一个空 worker 每取到一个 acme 的，就被拒工作区的位、再 snooze——270 个约 27 秒，与量到的相合。snooze 的退避要 snoozes 长了才把积压摊开（T12 ③ 各 snooze 两次之后 16–19 毫秒），这么新的积压（snoozes 0–2）还没摊开。所以工作区的在途位保住的是 worker，不是另一个工作区取任务的次序：别的工作区的投递约等“排在前面的到期积压 ÷ 空 worker 的取速”。记进 §7 的已知限制，交整审、P7b、P8 与负责人知情。
- 第一次运行 `t15-pool-wait` exit 1：探针第一稿以 15 秒断言 Beta 的投递送到，红在那里（§3 的 T15），部分证据留在 `L/t15-pool-wait/`。

### 4.8 各 Task 的 RED、GREEN 与变异

| Task | RED | GREEN | 变异 | 扫查与旧名单 |
|---|---|---|---|---|
| T1 | `t1-red`（7 格） | `t1-outbound`、`-2` | 4 个，都红 | `t1-scan` 21 个顶层；outbound 686 名缺 0 |
| T2 | — | — | — | 基线名单（807 = 203 + 280 + 324、矩阵 3758、订阅者 14、周期 5 行、清理三项） |
| T3 | `t3-red-jobs`、`t3-red-config`（编译） | `t3-config`、`t3-jobs`、`t3-build`、`t3-lint-go` | 15 个（plan 8、另 7），都红 | `t3-scan` 106 过 3 跳、`t3-scan-extra` 8 过；config 431、jobs 38 名缺 0 |
| T4 | `t4-red`（编译） | `t4-outbound`、`-2`、`t4-stress` | 11 个（plan 6、另 5），都红 | `t4-scan` 21 个顶层；outbound 686 名缺 0 |
| T5 | `t5-red`（编译） | `t5-domain`、`-2`…`-4`、`t5-vector` | 39 个（plan 16、另 23），两轮都红 | P2b 的 12 个顶层不少 |
| T6 | `t6-red`（bootstrap 4 个顶层、apitest 17 个反例） | `t6-contract`、`t6-apitest`、`t6-api-client`、`t6-gen-check` | 8 个（plan 4、另 4），两轮都红 | `t6-scan` 18 个顶层；apitest 106 名缺 0 |
| T7 | `t7-red-schema`、`t7-red-adapter`、`t7-red-boot-2` | `t7-migrations`、`t7-adapter`…`-3`、`t7-boot`、`t7-purge-guards` | 25 个（plan 13、另 12），24 个红、1 个等价 | `t7-boot` 189 过；清理三项与 T2 相同 |
| T8 | `t8-red`（编译）、`t8-red-guard` | `t8-app`、`t8-boot`、`t8-guard` | 10 个（plan 7、另 3）+ 守卫 8 个，都红 | `t8-scan` 123 过 2 跳、`t8-scan-extra` 245 过 2 跳 |
| T9 | `t9-red-issue`、`-planning`、`-project`（编译） | `t9-issue`、`t9-planning`、`t9-project`（新顶层 22 个） | 20 个（plan 10、另 10），都红 | `t9-scan-*` 137、70、103 过 |
| T10 | `t10-red`、`-2`（编译） | `t10-boot`、`t10-app`、`t10-river` | 24 个（plan 17、另 7），都红 | `t10-scan` 153 过 1 跳 |
| T11 | `t11-red`、`-2`（编译）、`t11-red-boot`（31 格） | `t11-app`、`t11-boot`、`t11-matrix`（3794）、`t11-contract` 等 | 15 个（plan 5、另 10），都红 | 矩阵 3758 格缺 0 |
| T12 | 实现之后写，以变异为证 | `L/t12-green.sh` | 17 个，都红 | `t12-go-list` 838 个（807 缺 0） |
| T13 | 同上 | `L/t13-green.sh`（5 组） | 19 个（plan 16、另 3），都红 | `t13-scan` 59 个顶层全过；`t13-go-list` 845 个 |
| T14 | 同上 | `t14-story`、`t14-list`（608） | 10 个：9 个红、1 个等价 | `t14-lint-web`、`t14-knip`、`t14-pages-scope` |

每个变异都由各 Task 的驱动（`L/t<N>-mutations.py`）以旧串恰现一次改入、跑完 `restored=yes`；失败处与改的文件逐个在台账各 Task 的“变异”行。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `b3df5c21` | 九张收据全 0、`inputs_unchanged`（2026-12-06T15:25:51Z 起）：`cp0-gen-check` 4.7 秒、`cp0-lint-go` 1.7、`cp0-test-shard0` 371.3（bootstrap 240.281）、`cp0-test-shard1` 433.7（428.588）、`cp0-test-shard2` 458.6（451.649；203 + 280 + 324 = 807，名单 cksum `609409434 7704`、`93730143 10543`、`908306569 12298`，18 个 CPU，顶层 199 过 4 跳、279 过 1 跳、320 过 4 跳，三路没有 `FAIL` 行）、`cp0-lint-web` 32.3、`cp0-knip` 3.2、`cp0-test-web` 120.5（16 个任务，9 个缓存）、`cp0-build-e2e` 327.0（605 passed，5.3 分钟）。以 `L/t15-shards.py` 逐个文件读 | — |
| 本机三路（主控，T14 之后；计划写在 T11 之后，PR:478） | `18a51444` | 三张收据全 0、`inputs_unchanged`（2026-12-07T00:02:22Z 起）：`mid-test-shard0` 393.8 秒（bootstrap 260.540；217 个，213 过、4 跳）、`mid-test-shard1` 464.0（458.633；292 个，291 过、1 跳）、`mid-test-shard2` 502.0（495.908；336 个，332 过、4 跳）；共 845 = 807 + 38，名单 cksum `2617825917 8361`、`51263682 11108`、`144715494 12879`；没有 `FAIL` 行。bootstrap 对检查点 0 +8.4%、+7.0%、+9.8%，新测试的 `-v` 墙钟之和 19.32、9.37、26.96 秒（§6），第 1 路另有 `TestAllPeriodicJobsRun` 19.39 秒（检查点 0 17.08）、`TestPermissionMatrix` 1.68 秒（1.64），其余是本机的起伏 | — |
| T14 之后（主控） | `18a51444` | — | 分支 CI 1：待回填（主控） |
| 检查点 1（`final.sh cp1`） | 待回填 | 待回填（主控） | — |
| 检查点 1 之后（主控） | 待回填 | — | 分支 CI 2：待回填（主控） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是本段基线之前的同一棵树（`d92d4d80` 与 `d1db1682` 同树），照抄 `SRb` §5，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47643325470（本段最终分支 CI，修复轮之后，`d92d4d80`） | 749 / 50 / 94 / 575 / 307.215，20261129.29.1 | 766 / 734 / 703.180，20261129.29.1 | 551 / 515 / 492.930，20261129.29.1 | 663 / 2 / 93 / 520 / 6 / 18，20261129.29.1 | 639 / 611，20261129.29.1 | 1141 / 22 / 53 / 1022，20261129.29.1 | 1058 / 27 / 42 / 934，20261129.29.1 |
| 47646342444（P2b 合入后的 main，`d1db1682`，与 `d92d4d80` 同树） | 604 / 36 / 67 / 461 / 263.514，20261129.29.1 | 685 / 654 / 624.682，20261129.29.1 | 547 / 518 / 497.884，20261129.29.1 | 688 / 2 / 99 / 536 / 6 / 19，20261129.29.1 | 482 / 455，20261129.29.1 | 948 / 22 / 41 / 841，20261129.29.1 | 896 / 20 / 36 / 798，20261129.29.1 |
| 分支 CI 1（T14 之后，`18a51444`） | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 |
| 分支 CI 2（检查点 1 之后） | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 | 待回填 |

- **出处、映像、核、占期限、判别**：待回填（主控，照 `SRb` §5 的写法；`TestPermissionMatrix` 的 CI 墙钟以 `L/t12-matrix-wall.py` 取）。

## 6. 新测试的落路与余量

**新的顶层测试**（`t2-go-list` 807 → `t12-go-list` 838 → `t13-go-list` 845，多 38、少 0、没有重名；`L/t12-buckets.md`、`L/t13-buckets.md`）：T6 4 个、T7 5 个、T8 3 个、T10 5 个、T11 1 个、T12 13 个、T13 7 个。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；三路按名单是 217 + 292 + 336（检查点 0 时 203 + 280 + 324）。本机 `-json` 一列：T12 之前的 31 个取 `t12-new-tests-json`，T13 的 7 个取 `t13-new-tests-json`；`mid-` 一列以 `/usr/bin/grep -H` 逐个文件读。

| 测试（文件，Task） | 桶 | 路 | 本机 `-json` | 本机 `mid-` 的 `-v` | 分支 CI 1 / 2 的 `-v` |
|---|---|---|---|---|---|
| `TestWebhookPortsPostAsTheOutboundClientAnswers`（`webhook_ports_test.go`，T10） | 2 | 0 | 0.00 | 0.00 | 待回填 |
| `TestWebhookDeliveriesOffEndQueuedOnesUnread`（`webhook_outbound_wiring_test.go`，T12） | 3 | 0 | 4.20 | 2.94 | 待回填 |
| `TestWebhookCascadesAreTheirWorkItemsUpdates`（`webhook_cascades_test.go`，T12） | 4 | 0 | 1.44 | 1.42 | 待回填 |
| `TestWebhookANewSigningKeyTurnsItOffUntilANewSecret`（`webhook_owner_test.go`，T13） | 5 | 0 | 0.77 | 0.78 | 待回填 |
| `TestExpireLogsKeepTheRetentionOnTheBusinessClock`（`expire_logs_test.go`，T7） | 7 | 0 | 0.04 | 0.03 | 待回填 |
| `TestWebhookAProjectsDeletionEndsItsQueuedEvents`（`webhook_visibility_test.go`，T13） | 7 | 0 | 1.68 | 1.70 | 待回填 |
| `TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing`（`webhook_retry_test.go`，T12） | 8 | 0 | 4.70 | 4.69 | 待回填 |
| `TestWebhookDeliveryOfEachExternalTypeOnce`（`webhook_external_types_test.go`，T12） | 8 | 0 | 3.68 | 2.91 | 待回填 |
| `TestWebhookContractShapesAreTheReadShapesLessTheReadersFields`（`webhook_contract_test.go`，T6） | 9 | 0 | 0.05 | 0.04 | 待回填 |
| `TestExpireLogsJob`（`expire_logs_test.go`，T7） | 10 | 0 | 0.00 | 0.00 | 待回填 |
| `TestTwoCreationsInAWorkspaceTakeItsRowInTurn`（`webhook_locks_test.go`，T11） | 12 | 0 | 2.71 | 2.16 | 待回填 |
| `TestWebhookContractTakesWhatTheDomainSends`（`webhook_contract_test.go`，T6） | 14 | 0 | 0.04 | 0.04 | 待回填 |
| `TestWebhookLogsAreTheRenderingOwnersAndATakeoverStartsAnew`（`webhook_deliveries_owner_test.go`，T13） | 17 | 0 | 1.42 | 1.42 | 待回填 |
| `TestWebhookDeliversOnlyWhatItsOwnerReads`（`webhook_visibility_test.go`，T13） | 22 | 0 | 1.18 | 1.19 | 待回填 |
| `TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction`（`webhook_enqueue_test.go`，T8） | 25 | 1 | 0.20 | 0.17 | 待回填 |
| `TestWebhookAnOwnerNoLongerAnAdminTurnsItOff`（`webhook_owner_test.go`，T13） | 25 | 1 | 0.67 | 0.67 | 待回填 |
| `TestWebhookEnqueueNothingWithTheSwitchOff`（`webhook_enqueue_test.go`，T8） | 26 | 1 | 0.16 | 0.18 | 待回填 |
| `TestWebhookRulesCoverEveryFieldOfTheExportedProducers`（`webhook_rules_complete_test.go`，T8） | 26 | 1 | 0.00 | 0.00 | 待回填 |
| `TestWebhookRenderIsTheReadAPIsReaderByReader`（`webhook_render_parity_test.go`，T13） | 26 | 1 | 2.50 | 2.51 | 待回填 |
| `TestWebhookRelationReadingsAreTheIssueModules`（`webhook_relation_readings_test.go`，T12） | 28 | 1 | 0.06 | 0.06 | 待回填 |
| `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（`webhook_retry_test.go`，T12） | 33 | 1 | 4.70 | 4.65 | 待回填 |
| `TestWebhookPingIsRefusedWithDeliveriesOff`（`webhook_ping_test.go`，T12） | 34 | 1 | 0.28 | 0.26 | 待回填 |
| `TestExpireLogsDeleteInBatchesWithinTheBudget`（`expire_logs_test.go`，T7） | 35 | 1 | 0.03 | 0.03 | 待回填 |
| `TestWebhookPortsRenderByTheResourcesKind`（`webhook_ports_test.go`，T10） | 37 | 1 | 0.00 | 0.00 | 待回填 |
| `TestKeysRequireExactWebhookLogEndpoints`（`workspace_deletion_catalog_test.go`，T7） | 43 | 1 | 0.33 | 0.17 | 待回填 |
| `TestWebhookPayloadsHoldNoSignedURLNoAddressNoReadersField`（`webhook_payload_leaks_test.go`，T13） | 45 | 1 | 0.71 | 0.67 | 待回填 |
| `TestWebhookContractRootIsTheCatalog`（`webhook_contract_test.go`，T6） | 65 | 2 | 0.04 | 0.03 | 待回填 |
| `TestWebhookDeliveryLogsWhatTheReceiverAnswers`（`webhook_delivery_test.go`，T10） | 66 | 2 | 1.16 | 1.21 | 待回填 |
| `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（`webhook_delivery_test.go`，T12） | 68 | 2 | 1.33 | 1.24 | 待回填 |
| `TestWebhookABlackHoleHoldsOneWorkerAlone`（`webhook_blackhole_test.go`，T12） | 71 | 2 | 11.34 | 11.61 | 待回填 |
| `TestWebhookContractSignsAsTheDomainDoes`（`webhook_contract_test.go`，T6） | 75 | 2 | 0.03 | 0.03 | 待回填 |
| `TestWebhookABlackHolesBacklogLeavesTheQueueToTheOthers`（`webhook_blackhole_test.go`，T12） | 76 | 2 | 10.56 | 10.42 | 待回填 |
| `TestWebhookAWorkspacesBlackHolesLeaveAWorkerToTheOthers`（`webhook_blackhole_test.go`，T12） | 89 | 2 | 0.44 | 0.44 | 待回填 |
| `TestExpireLogsLeaveACleanedUpWebhooksLogsToTheCascade`（`expire_logs_test.go`，T7） | 94 | 2 | 0.03 | 0.02 | 待回填 |
| `TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck`（`webhook_delivery_test.go`，T10） | 95 | 2 | 0.04 | 0.04 | 待回填 |
| `TestWebhookPingIsOneAttemptThatCountsNothing`（`webhook_ping_test.go`，T12） | 98 | 2 | 1.67 | 1.06 | 待回填 |
| `TestWebhookDeliveriesGoThroughTheWebhookInstance`（`webhook_outbound_wiring_test.go`，T12） | 99 | 2 | 0.45 | 0.43 | 待回填 |
| `TestWebhookDeliveryPostsAWritesEventSignedAndLogsIt`（`webhook_delivery_test.go`，T10） | 99 | 2 | 0.40 | 0.43 | 待回填 |

`mid-` 的和：第 0 路 14 个 19.32 秒、第 1 路 12 个 9.37 秒、第 2 路 12 个 26.96 秒。另：`TestAllPeriodicJobsRun`（桶 51，第 1 路）5 → 7 行；`TestPermissionMatrix`（桶 46，第 1 路）多 36 格，按 P2b CI 里它最慢的墙钟 195.2 秒（3758 格，`t12-matrix-wall-pb`）摊得 1.87 秒。

**余量**（spec §2.16 的算法：P2b 的 CI 里 bootstrap 最慢的样本 × 1.27–1.30，加新测试本机墙钟之和 × 1.30；go test 的期限 20 分钟、作业 25 分钟，八成即停下报告）：

- T12 当场重算（`t12-margin-2`）：第 0 路 349–357 秒（20 分钟的 29.1–29.7%），作业 864–883 秒（25 分钟的 57.6–58.8%）；第 1 路 812–831 秒（67.7–69.2%），作业 888–909 秒（59.2–60.6%）；第 2 路 661–676 秒（55.1–56.3%），作业 720–736 秒（48.0–49.1%）。预检的 73–80% 没有发生：第 1 路的增量本机只 14.23 秒。
- T13 再算（`t13-margin`，同一个脚本，T13 不加矩阵格）：第 0 路 354–362 秒（29.5–30.1%），作业 869–887 秒（58.0–59.2%）；第 1 路 825–843 秒（68.7–70.3%），作业 901–922 秒（60.1–61.4%）；第 2 路 665–680 秒（55.4–56.7%），作业 725–741 秒（48.3–49.4%）。以 T13 的 GREEN 里较大的墙钟作增量，第 0 路至多约 367 秒（30.6%）、第 1 路至多约 847 秒（70.6%）。三路都在八成（960 秒，作业 1200 秒）之下，不停、不报负责人。
- 以分支 CI 2 的实测再算：待回填（主控，spec §7）。

## 7. 交给 P3–P8 与收尾

1. **给 P3a**：`cleanup.expire_logs` 在 `BS/expire_logs.go`，`audit` 的到期器照 webhook 的一份接进去、用 `audit.retention`（R16）。`PF/config/config.go` 恰 400 行（T3 收，PR:108）——P3a 加调用日志的配置之前须先拆。`BS/permission_matrix_webhook_test.go` 恰 400 行（PR:370），再加矩阵行须先拆；`permission_matrix_test.go` 仍 452 行、`permission_matrix_seeded_test.go` 仍 430 行（本段未动）。近 400 的：`MOD/project/module.go` 389 行（PR:304）、`MOD/issue/app/ports.go` 395 行、`WH/app/fakes_test.go` 397 行。去处：P3a 与之后动这些文件的段。
2. **给 P3b**：`webhooks:` 根 24 项与六个信封、出站项的 `apitest` 规则（R3）、跨文件 `$ref` 的布局（R2，`L/t2-payload-layout.md`）；`redocly lint`（recommended）在根加入之后只多 24 条 `operation-operationId`（`L/t6-lint-*`），交 P3b 的规则；文档页照它显示负载。
3. **给 P4**：两个新操作与 `webhook.delivery_disabled`、`webhook.limit_reached`（建到上限时页面的话）；ping 的 202 带投递 id，非所有者发起的 ping 在记录里看不到（R13），页面要说明；记录只列调用者是所有者的行；停用原因与连续失败数由投递写，P2b 的 PATCH 开即清零；R7 的结果（管理员所有者收得到私有项目的项目事件）若负责人改规则，页面的说明随之改。
4. **给 P7b（README）**：spec §5 的一条全部——总开关与恢复的次序（`webhook.delivery_enabled=false` 起、核对、再开）；验签的做法、测试向量、拒绝 `t` 与当前相差 5 分钟以上；`X-Nerve-Delivery` 去重、`changes` 与 `data.updated_at` 的次序规则；单进程的前提（R12）；至少一次与下面第 6 条的已知限制；`webhook.allow_cidrs` 放行的段等于让每个工作区管理员能向其中任何主机与端口 POST 并经记录接口读回状态、错误类与回答的前 4 KiB（M4 交接 M8-02 写“继续（P7b）”的就是这件）；`webhook_logs` 的增长（每次尝试一行，至多 64 KiB 加 4 KiB，留 30 天）；`webhook.retry_delays` 以环境变量写的格式；e2e 的 `verifyWebhookSignature` 作接收端的参考写法；各配置键的含义。
5. **给 P8**：写入基准与池的等待的数（§4.7）进发布前清单；差异清单与总体设计的同步（`v0-design.md:515-519` 的 Webhook 一段，`D:116` 的偏离）。
6. **已知限制**（re-106 I2 (e)；去处：P7b 的 README，负责人知情）：
   - 每个工作区的在途位是 `max(1, jobs.webhook_workers − 1)`：worker 数设 1 时位也是 1，那一个 worker 可被一个工作区占住。
   - 几个工作区合起来仍可占满 `webhook` 队列的工位。
   - 每次写的扇出至多“外部事件数 × `webhook.max_per_workspace`”。
   - T15 量到的一条（§4.7）：一个工作区新积下的大批到期投递排在前面时，另一工作区的投递排在其后，约等“积压 ÷ 空 worker 的取速”（这次 270 个、26.28 秒）；工作区的在途位保住的是 worker、不是取任务的次序。是否在本段处理（例如 snooze 的首个间隔、取任务的次序）交整分支审查判断。
7. **整分支审查（`fable`）的清单**：`WH/adapter/postgres/store.go` 的 `Store` 说明只提 P2b 的两个端口（PR:234、331）；`BS/app.go:144` `newAppWithFactories` 的“六个次序”说明（PR:331）；T13 的 `appRenderer` 抄约 30 行接线，是否抽一个共用的构造（PR:447）；e2e `verifyWebhookSignature` 的常量时间比较（`t14-mut-plain-compare` 等价存活，spec §2.14、re-106 m16）；第 6 条的最后一项；T12 ② ③ 的时限（3 秒、1 秒）在 CI 上是否抖（PR:401）。
8. **v0 之后**（已在 `D:436` 的清单，本段不新增）：重投、多进程的在途上限、经代理的出站；每个工作区的 Webhook 数（P2b o10）本段以 `webhook.max_per_workspace` 定了（R23）。

## 8. 文档

- **T1**：P2b 阶段记录的状态行、`:8`、§3 的修复轮一条、§4.2 的三处、§4.5、§5 的作业表两行与出处、映像两条各一句、§8（P2c 的 T1 一条）、§9 的引言、第 2 条与第 3–8 条；P2b spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2b plan 的抬头（步骤不勾）；设计 `:451`、`:516`、`:517`（行内改，766 行不变）；`WH/domain/url.go` 的 `maxRawHostBytes` 的说明（只动注释）与契约 `WebhookURL` 的“第 3、4 个字节，按 UTF-8 计”（`make gen` 重生成 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go` 的类型说明与 `schema.gen.ts`）；`PF/outbound/admit.go` 的说明重排；本记录的骨架。数都由 `t1-pb-numbers` 从 P2b 的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pb-fin-boot`、`t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`），引的收据 `t1-pb-labels` 核过都在；与原件不符的一处：P2b 台账记的 main CI 最重是 e2e (1) 45.1%，原件是 web (1) 45.9%，`SRb` 照原件写。
- **T15（Step 1–2）**：9 个文件（plan 的名单 7 个，加 spec 与 re-106）：
  - 交接 6 行的“处理结果（M8/P2c）”：`HO8/M2-closeout.md:49`（§5，关闭）、`HO8/M3-closeout.md:16`（§1 的“事件”，本条关闭）、`HO8/M4-closeout.md:42`（M8-01，关闭）与 `:61`、`:68`（M8-02，继续 P7b）、`HO8/M5-closeout.md:64`（M5-M8-04，关闭）与 `:94`（M5-M8-06 的 `TestAllPeriodicJobsRun` 一条，关闭）。
  - `docs/v0/plane-diff.md`：二·按表加 `webhook_logs`（M8/P2c）一行（`:253`）；三·接口差异加“Webhook 的测试投递与投递记录（M8/P2c）”一行（`:288`）；四·行为差异的“Webhook 负载”一行改写为“Webhook 的投递与负载（M8/P2c）”（`:338`，原 `:336`）。Plane 一侧都照 `plane/apps/api/plane/` 的原文核过行号（`db/models/webhook.py`、`bgtasks/webhook_task.py`、`app/urls/webhook.py`、`app/views/webhook/base.py`、`api/serializers/user.py`、`settings/common.py`、`utils/url_security.py`）。
  - 设计（行内改，766 行不变）：`:128` 的三段照 R10 与 re-106 m6 改（渲染在事务①提交之后、模块的 `ReadTx` 里，记录归渲染时的所有者）；`:237` 的 `webhook_logs` 改为删除守卫的窄例外（§4.4）；`:517` 的 P2c 一行照进度改。
  - spec：§2.9 的 R7“被移出的成员”（`is_active` 挡，行的 `deleted_at` 与项目相同）、§2.11 的 `WebhookDeliveryPage{data, next_cursor}`、§2.12 的请求头加 `Connection`（行数 327 不变）；re-106 m11 的“修法”一格（`:74`）留原话、加 T15 的注。
  - 本记录：状态行、`:8`、§1–§8。数都取自收据与日志：基准由 `L/t15-bench-compare.py` 从四次的 `summary.json` 与样本重算；本机的三路由 `L/t15-shards.py` 逐个文件读；新测试的墙钟取 `t12-new-tests-json`、`t13-new-tests-json` 与 `mid-` 的 `-v`。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段的 T1 回填。）
