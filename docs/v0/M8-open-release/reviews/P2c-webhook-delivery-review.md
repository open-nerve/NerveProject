# M8 / P2c：Webhook 的投递（阶段记录）

> 状态：已完成（2026-12-07）。合并 `40e67537`（`--no-ff`），main CI 47775870642 attempt 1 全绿；15 个 Task，照 plan，不拆（T6、T8 各两个提交，T9 逐模块三个）。T1–T14 做完（20 个提交，§1），检查点 0 与 T14 之后的本机三路全合（§5）；T15 的 Step 1–2 做完：写入基准之后与基线交替两对、未过线，投递 worker 全忙时池的等待已记（§4.7，量到一条已知限制，§7）；6 行交接的“处理结果（M8/P2c）”（M2-5、M3-01* 的“事件”、M4-01*、M5-04w、M5-06d 关闭，M4-02 继续 P7b）、差异清单三行、设计 `:128`、`:237`、`:517`、spec 三处说法与 re-106 m11 的注、本记录 §1–§8（§8）。分支 CI 1（H5 (page) 的期限红一条，根因与修 `c20122e3`）、检查点 1 与分支 CI 2 全合（§5，主控；本记录由修复轮回填）；整分支审查修正后可合并（严重 0、重要 1、次要 4、观察 5，§9），修复轮做完次要 1–4、观察 1、2、4、5 与自动停用的探针（§4.7、§9）；负责人 2026-12-07 定重要 1 由新的一段 P2d 重做，本段记为已知限制、各处的话改实（§7 第 6 条、§9 第 3 条）；限定复审可合并（严重 0、重要 0、次要 2、观察 4），本分支不再加提交；终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `28f4d190` 全合，最终分支 CI 47771573242 attempt 1 全绿（§9 第 4、5 条）。§9 的第 4–8 条、§5 的三行与限定复审交来的几处由 P2d 的 T1 回填（2026-12-07）。此时默认 e2e 608 条，bootstrap 包 845 个顶层测试，矩阵 3794 格。
>
> - **文档**：[P2c spec](../specs/P2c-webhook-delivery.md)、[P2c plan](../plans/P2c-webhook-delivery.md)，预检 [re-106](../../../reviews/re-106-M8P2c预检.md)（修正后可执行；重要 4 条、次要 18 条照主控的裁定改入，观察择廉者改，逐条见 re-106 §6）。
> - **基线与分支**：基线 main `d1db1682`（P2b 的合并，`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，父 `43e2f6c1`、`d92d4d80`，树与分支头 `d92d4d80` 相同；main CI 47646342444 attempt 1 全绿），分支 `codex/m8-p2c`；spec 与 plan 的提交 `877de148`、`20a62646`（re-106 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2c-webhook-delivery/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 T1 与 §8 的 T1；T2–T14 只写台账；T15 照台账写 §1–§8（Step 1–2 由实现者写；§5 的检查点 0 与本机三路在内，分支 CI 1、检查点 1 与分支 CI 2 由主控回填）；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2b 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRb` = P2b 阶段记录（[P2b-webhook-management-review.md](P2b-webhook-management-review.md)），`PB` = P2b 的归档台账。

## 1. 方法与范围

照 `D:451` 与 spec §1：把 P2b 管理着的 Webhook 接上投递——外部事件的目录与合并、写的事务里排任务的订阅者、issue/planning/project 三个不带凭据的渲染端口与 §3.6 的判定表、`webhook.deliver` 的三段尝试（按 Webhook 与按工作区的在途限流与 snooze 的退避、总开关、签名、经 Webhook 的出站实例 POST、重试与停用）、`webhook_logs` 与按所有者读的记录接口、ping、每个工作区的 Webhook 数上限、`cleanup.expire_logs`、负载的契约与 `webhooks:` 根、e2e 的接收端；T1 做完 P2b 交来的出站主机上界与文档回填。纯规则与适配器测试先行（T1、T3–T5、T7–T11 先 RED，再改，再 GREEN）；契约（T6）以钉住的测试与反例、未改契约的一次运行为 RED；组合测试（T12、T13）与 e2e（T14）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 605 → 608 条只经 T14；分支 CI 1 之后主控另给 H5 (page) 一个既有的 e2e 文件改了期限（`c20122e3`，不加条数，§5、§8）。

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
| T15 | Step 1–2：写入基准之后、池的等待、文档与本记录 §1–§8；Step 3–4（检查点 1、分支 CI 2）是主控的 | `215c07a3` | 9 | +268 −27 | PR:481–501 |
| H5 的期限（主控，分支 CI 1 之后） | H5 (page) `test.setTimeout(60_000)` 与依据（§5） | `c20122e3` | 1 | +3 −0 | PR:484、502 |
| 修复轮（整审之后） | 次要 2 的两处、观察 4 的 `wiring.wire`、次要 3 的注释、观察 1、2 与次要 1、4 的测试；本记录与文档（§9） | `2df2e3d4`、`75637955`、`e5cdb276`、`e4785022`、`6306f0a0`；文档 `98ad2d59`；重要 1 的话改实 `28f4d190` | 2、4、3、4、3、8、6 | +16 −4、+6 −5、+30 −23、+15 −11、+56 −28、+148 −80、+35 −24 | PR:506 起 |

全 SHA：起草 `877de1484409aa541a4f961dbc9739b92c1eebcb`；预检的修正 `20a62646d3c206578950ad048da3b0d69a1b70cd`；T1 `11454828118c7514bcccd6583a5703642d07dbc3`；T1 `b3df5c21f7929b944382cd238306576332367160`；T3 `f71c133d90951631c1c9894854cd9fd92dd1897d`；T4 `bad2832c5d5e404c15964882b1f31354d419ef50`；T5 `98167a7e23db2f0a2190d2d25dfd4a1bf2f462bb`；T6 `f024c81d53d4c9b89977acd30d3167c882db6d3d`；T6 `cea50152ca84d5a25366bb868bdeedd2d0968e9d`；T7 `15ac35012d74fd2ef6797a0aa0aca6c98cc5f8e4`；T8 `97b6640ac771e2021dc2ab62c27abef3c369a0c7`；T8 `0729cf678f9aba169390c30f768587d8c1797bc3`；T9 `0258a8406ab6634d57716565246e4b573e04f7ab`；T9 `813b47fde88826c95afff70df48ba62134d22206`；T9 `87a5dc63854028a9e194b49ef106ce18771488a3`；T10 `b4936eb10c0e33a43b26d458d08e7c70b810570c`；T11 `66c20dade15c9fd62af58e94654eec087e8ed3ae`；T12 `9bc3f7014f27352e3b8b399a6189d216e1ead2b6`；T13 `ae586dbf90b29600e1394ad33e9ecc0bc43c97a1`；T14 `18a514442d937aa11f93a9474b9b0d34c1065b4a`；T15 `215c07a3b525e4333e3296eb830d58d89669cb3b`；H5 `c20122e38409b367f319e3b42901b5ecd1f29341`；修复轮 `2df2e3d49fc2118f80a6de6895618290b24d05a6`、`75637955796018c8aa0c42cf6d1df230d52fdef2`、`e5cdb27695b6bf48268955e141392ee56f33e5b8`、`e4785022d7accf8d684e16304824fad17f577128`、`6306f0a04fddce94efbbbbe7869b6a67adc9fe02`、`98ad2d5967842ac75dc9a6e8b2ce621d9e506dc2`、`28f4d1904196b646b6a2f2f05a69dca0383933a0`。

`d1db1682..18a51444` 合计（`--minimal`）199 个文件 +20917 −342：`server/` 178 个（+14974 −293，其中测试文件 94 个）、`api/` 5 个（+2545 −10）、`web/` 4 个（+2007 −3）、`e2e/` 3 个（+397）、`deploy/` 1 个（+1 −1）、`docs/` 8 个（+993 −35）；`tools/`、`.github/`、`Makefile`、`turbo.json` 0 个。到 `c20122e3`（加 T15 与 H5，整审的范围）205 个文件 +21164 −345：`docs/` 13 个（+1237 −38）、`e2e/` 4 个（+400，H5 的文件 +3），其余同上。修复轮的五个代码提交 `c20122e3..6306f0a0` 16 个文件 +123 −71（`server/` 13、`api/` 2、`web/` 1，`web/` 的是 `schema.gen.ts` 一行说明）。

## 2. 设计条目 → Task

spec §1 的表：`D:451` 的条目 → 本段的做法、节与 Task、提交、验证。

| 设计的条目（`D:451`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P2b 交来）出站主机的上界、回答头的上界 | §2.1 / T1 | `11454828` | §4.1：5 个顶层 11 + 2 = 13 格，4 个变异 |
| 队列由配置给出 | §2.3 / T3 | `f71c133d` | §4.2：config 525 名、jobs 48 名，15 个变异 |
| `outbound` 的 POST | §2.4 / T4 | `bad2832c` | §4.1：拨号时再判、3xx、4 KiB、只发调用方的头；11 个变异 |
| 外部目录与合并 | §2.5 / T5 | `98167a7e` | §4.3：39 个顶层，签名向量独立算过，39 个变异 |
| §3.2 的形状与契约 | §2.6 / T6（布局 T2） | `f024c81d`、`cea50152` | §4.3：根 24 项，出站规则 17 个反例，8 个变异 |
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
- **T7**：存储的新方法各自成接口（`ActiveHooks`、`DeliveryStore`、`DeliveryLogs`），不进 P2b 的 `app.Store`（PR:197）；`Disable` 的 `keyID` 取 `[16]byte`，与 `SecretKeyID` 同型（spec 写 `[]byte`，PR:198）；`ActiveHooks` 只读 id 与五个开关，`ExpireLogs` 自成一条提交的语句、批量越界即错（PR:199）。主控收（PR:234）：`t7-mut-expire-plain-cte` 两次存活，是等价变异（PostgreSQL 不内联带 `FOR UPDATE` 的 CTE，探针 `t7-probe-expire-plan`），接受；`t7-mut-expire-in` 第一次也存活（exit 0：测试按 n 递增插的行越新越在前，表的扫描在下一批之前已走过它们），把行改为最旧的在前之后 `-2` 才红（PR:223）；`store.go` 的 `Store` 说明只提 P2b 的两个端口，交 T10 或整审。
- **T8**：`WH/app/fakes_test.go`（394 行）不改，订阅者的两个假端口写在新测试文件里（PR:241）；`riveradapter.Inserter` 带 `InsertTx` 与 `InsertManyTx`，前者给 T11（PR:242）；投递 id 与外部事件 id 取自同一个 `newID`（PR:243）；`projectDeletionPublisher` 的 `Enqueueing` 取 `testEnqueueing(t)`（PR:244）。停下报告（PR:262）：issue 模块没有导出的活动字段名单，完备守卫没写。Ruling（主控，PR:265）：取 A——新文件 `BS/webhook_rules_complete_test.go`：project、planning 的 `*Changes` 以反射把每个字段设成非零，issue 导出的 `Update` 经 `UpdateActivity`，加 `TriageActivity`、`ParentActivity`、`CycleMoved`，都经 `Externals` 不出错；未导出的生产者（`sort_order`、提及、评论、关联、链接、附件）由组合测试守（T12 覆盖 23 种），说明照实写；不取 C（从 issue 模块导出字段目录是跨模块的重构）。偏离 1、2 接受。守卫收（`0729cf67`，PR:273）。
- **T9**：端口在调用方给的事务里读、自己不开事务（PR:276）；issue 的端口放 `MOD/issue/app/webhook_render.go`，`ports.go` 已 395 行（PR:277）；`shared.RenderSeen` 的零值是 `RenderHidden`（PR:278）；R7 的“被移出的成员”由 `is_active` 挡、不是由 `deleted_at`——移出是 `EndMember`（行留着），删项目时以同一刻软删全部成员行（PR:293）；已删项目的“工作区的角色取现在的”经 `Authorizer` 对 `project.list` 取，不另读 `workspace_members`（PR:294）。主控收（PR:304）：偏离 1 接受，T10 须有格与变异钉住渲染在 `ReadTx` 里；偏离 2 接受；偏离 3 两个条件都留、各有格与变异，T15 改 spec 的话（做了，§8）；记：`project/module.go` 389 行。
- **T10**：`t10-mut-last-by-config` 改在 worker（`MaxAttempts` 由 `domain.MaxAttempts(w.delays)` 取），不在用例（PR:315）；新的假件放 `WH/app/deliver_fakes_test.go`（PR:316）；`Poster` 的端口不带 `net/http`，错误类由 bootstrap 的 `webhookPoster` 转（PR:317）；`Execute` 答 `(Outcome, error)`（PR:318）；渲染的隔离与“不同时占两条连接”在 bootstrap 一格里以一条连接的池钉（PR:319）。主控收（PR:331）：偏离 1–3 接受；写手指出接线一级的错（把 `Tx` 当 `ReadTx` 传）T10 抓不到——Ruling：交 T12 经真的 `newApp` 钉，两处变异必红（P2b re-105 I5 的教训）；`store.go` 的 `Store` 说明与 `app.go` `newAppWithFactories` 的“六个次序”说明交整审的修复轮。
- **T11**：开工前停下报告（PR:341）：建时锁工作区行要 workspace 模块给端口；上限会让不在名单的 `webhook_takeover_test.go` 第 6 次建起 409。Ruling（主控，PR:341）：(1) 取 A——workspace 模块加窄端口 `WorkspaceLocks.LockWorkspaceBySlug`（以已有的查询，无新 SQL），webhook 的 `ShareWorkspaceBySlug` 失去调用者即删；不取 B（建议性锁不是 R23 说的工作区行）；(2) 准改 `webhook_takeover_test.go` 的准备（建后软删），不抬上限；(3) 准名单外的 `deliver.go`、新的假件文件、契约的一个反例、`adapter/http` 的新测试文件，约 41–42 个文件。续做的 Ruling：记录页的形状是 `{data, next_cursor}`（`v0-design.md:182` 与仓库 10 个分页无一例外；spec 的字面是 `{items, …}`，PR:352）；记录列表先解游标（400）、再判页的大小（422）、再判定（PR:353）；ping 成功也不清连续失败（PR:357）；`t11-mut-limit-lock` 改在 `BS/webhook_ports.go`，另加 `t11-mut-dir-lock`（PR:358）；建的互斥一格是新顶层 `TestTwoCreationsInAWorkspaceTakeItsRowInTurn`（PR:359）；`webhook_locks_test.go` 每个写在自己的格前建两个、格后软删（PR:360）；`X-Nerve-Delivery` 不带 `format: uuid`（PR:361）。主控：自动的安全审查报 `ping.go` 让非所有者接管——核过是 `L/t11-mutations.py:60` 的变异、已还原，不适用（PR:362）。主控收（PR:370）：偏离 1–7 接受；记：`permission_matrix_webhook_test.go` 恰 400 行。
- **T12**：请求头的允许集合多 `Connection`（出站传输 `DisableKeepAlives`，`net/http` 自加 `Connection: close`，PR:378）；K2 放新文件 `BS/webhook_external_types_test.go`（PR:379）；等投递的写之间隔 120 毫秒（`insertNotifyGap`：River 同一队列 100 毫秒之内只发一次插入通知；K2 8.9 → 3.5 秒，PR:380）；级联、重试两个世界的 `webhook` 队列只 1 个 worker、重试世界的间隔只一个 1 秒（PR:381）；“超时按间隔重试”在黑洞①一格核（re-106 m10，PR:382）；接线一级的渲染隔离 `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（PR:383）；② ③ 的时限 3 秒、1 秒（① 2 秒），不取“有层时最慢值的两倍”（PR:385）；`t12-mut-rollback` 改在 `PF/jobs/inserter.go`（PR:389）；`t12-mut-poster-instance` 写作 `outbound.New(outbound.Options{})`（PR:390）；拨号时再判的地址是 169.254.169.254 的字面量（PR:391）；主控点名的两个 `ReadTx` 变异记为 `t12-mut-render-readtx-wiring`、`-module`（PR:392）；`t12-new-tests-json` 多带 `TestAllPeriodicJobsRun`（PR:393）。主控收（PR:401）：偏离 1–10 接受；② ③ 的时限在分支 CI 上看抖不抖。
- **T13**：对照直接调端口，端口由 `appRenderer` 照 `newAppWithFactories` 的几步接出（PR:410）；对照的读者按账户去重、每个读者读全部资源（PR:411）；③ 的“在途”以一个 worker 的世界与被扣住的 ping 造（PR:412）；② 的父项取所有者读不到的父项（PR:413）；`t13-mut-credential` 写成 issue 端口先 `shared.RequireActor(ctx)`（PR:414）；`t13-mut-project-gone` 把 `ErrNotVisible` 判成 `RenderGone`（PR:415）；“不泄漏”查 T13 产出的每一个负载（PR:416）；降级的三种照设计 §3.6（PR:417）。偏差（PR:444）：每个变异跑全部 7 个测试、记下的红比 plan 写的多；另加三个变异；`appRenderer` 在测试里镜像 `newAppWithFactories`。主控收（PR:447）：接受；`appRenderer` 抄约 30 行接线，交整审：是否抽一个共用的构造。
- **T14**：`t14-mut-receiver` 的验签一格落在 ② 与 ③（ping 的正文重新序列化不变，PR:469）；只跑 plan 点名的这一个故事，W3（API）等交分支 CI 1（PR:470）；偏差（PR:475）：另加 7 个变异（6 个计入，`plain-compare` 等价不计）、`answerNext` 依次收多个状态等。主控：自动的安全审查报 `webhook.ts` 的验签短路——核过是 `t14-mut-verify` 的变异、已还原，不适用（PR:455）。主控收（PR:477）：偏离 1–6 接受；`t14-mut-plain-compare` 存活（时序测不出），已在整审清单。
- **主控（T14 之后）**：计划 `:91` 的“T11 之后的本机三路”漏了，补在 T14 之后（PR:478，§5）。分支 CI 1 之后的一条（PR:484）见 §5 的 H5 一条。
- **T15（Step 1–2）**：
  - 池的等待的探针第一稿以 15 秒的 `await` 断言另一个工作区的投递送到，红在那里（`t15-pool-wait` exit 1，写总结之前）；那是要记的发现、不是探针该断言的，改为只量（至多 3 分钟）并读那一刻 `webhook` 队列的状态，以 `t15-pool-wait-2` 为准（§4.7）。探针另把 `webhook.max_per_workspace` 设 20（test 的 5 建不出 6 个）、加一段无 Webhook 的对照与另一个工作区的投递时间，都在 spec 的最低要求之外。
  - spec 三处说法照实改：§2.9 的“被移出的成员”（T9 偏离 3）、§2.11 的 `{data, next_cursor}`（T11 的 Ruling）、§2.12 的请求头加 `Connection`（T12 的 Ruling）；re-106 m11 的“修法”一格留原话、加 T15 的注。plan 的文件名单 7 个，因此 9 个（§8）。
- **修复轮（整审之后，PR:506 起）**：
  - 观察 1：③ 的 1 秒上限去掉，改以 `river_job` 的 `scheduled_at − attempted_at` 判退避（各 snooze 两次之后每个等着的至少 5 秒）；另一个 Webhook 的投递照旧要送到、用时只记。理由：那 1 秒只在写入落进“一轮拒完、下一轮最早一批到期之前”的窗口时成立；杀变异的角色由新断言接过；重要 1 说明积压到期时别的投递等多久随积压而定，上限是机制没有许诺的。代价：spec §2.12 ③ 的“在时限之内送到”与测试不再逐字一致，随重要 1 的话改实一并改成测试的样子（§9 第 3 条）。
  - 观察 2：① 池的借出数那一半保留（spec §2.12 写了它），说明与报错写明它守的是“请求在途时池没被占满”；一条被占的连接由 `idle in transaction` 那一半守。
  - 观察 4：只抽四步的次序为 `wiring.wire`（`BS/app_ports.go`），不抽整个构造：生产一侧每步之间夹着 `a.close()` 的清理。
  - 次要 1 的邮箱变异：没有哪个渲染端口读得到邮箱，`fx-mut-email` 只能把一个地址写进评论的渲染（作者的地址，如账户的资料会给的那样），证的是检查查得到负载与记录里的地址；正的对照另以读接口的成员表核正则查得到 `alice@example.com`、`bob@example.com`。
  - 次要 2 的“无”：`fields()` 对给值的一条把空串也当作无、省掉（三类资源一致），不改 issue 模块（活动记录以空串写无，是它自己的格式）。

## 4. 证据

### 4.1 出站的上界与 POST

- **T1 的主机上界**（`PF/outbound/client.go` 的 `maxHostBytes` 与 `parseTarget`）：`target.Hostname()`（`url.Parse` 解过百分号之后、任何转换之前）超过 1024 字节即 `ErrBlocked`，查在 `parseTarget` 的第一步；`parseTarget` 是 `Get` 每一跳（第一个地址、重定向的 `Location` 回到循环顶上再过它）与 `Admit` 的第一步，链接预览的图标地址经 `Get`，所以拒在任何解析、`net/http` 的转换与拨号之前。与 `WH/domain/url.go` 的 `maxRawHostBytes` 同数同理，说明互相指着（平台引不到模块，不共用一个常量）。
- **T1 的回答头上界**（`PF/outbound/transport.go`）：`MaxResponseHeaderBytes: 32 << 10`（S3 传输的先例），超出的回答 `classify` 归 `ErrUnreachable`。
- **格**（新文件 `PF/outbound/host_limit_test.go`、`PF/outbound/linkpreview/long_host_test.go`，五个顶层 11 + 2 = 13 格）：`TestParseTargetBoundsTheHostInBytes`（1024 收、1025 拒、百分号编码的 1025 拒）；`TestGetRefusesALongHostBeforeNetHTTPConvertsIt`（链接、重定向各 1024、1025）；`TestAdmitRefusesALongHostBeforeAnyLookup`（1024 查一次、1025 不查即拒）；`TestGetReadsAtMost32KiBOfResponseHeaders`（31 KiB 收、32 KiB 的值答 `ErrUnreachable`）；`TestAnIconHostLongerThan1024BytesIsBlockedBeforeIDNA`（1024 图标取回；1025 图标一步归 `blocked`、没有套接字、页面的元数据照常）。
- **RED、GREEN 与变异**：RED `t1-red`（恰是 1025 字节与回答头的 7 格红）；GREEN `t1-outbound`、`t1-outbound-2`（686 个名字，对 `PB` 的 `t2-outbound`、`t3-outbound-2`、`fx-outbound` 与本段的 `t1-outbound-base` 都缺 0，`t1-outbound-compare`、`-2`）；扫查 `t1-scan`（bootstrap 的 Outbound、LinkPreview、Crawl、Webhook 21 个顶层）；变异（`L/t1-mutations.py`）`t1-mut-host-cap` → 1025 的 6 格，`t1-mut-host-off-by-one` → 1024 的 5 格，`t1-mut-host-chars` → 1025 的 6 格，`t1-mut-header-cap` → 32 KiB 一格，都 `restored=yes`，在最终的字节上以 `-2` 重跑一次相同。
- **T4 的 `Post`**（`PF/outbound/post.go`，与 `Get` 共用 `client.go` 的判定与拨号；格在 `post_test.go`）：同一个 `Client` 的 `Post` 走 `parseTarget`（含 T1 的上界）、`Admit` 的判定与拨号时以同一策略的再判——DNS 改指的一格：第二次解析答私网即拒、0 次拨号；不跟随重定向（3xx 照答到的交回）；10 秒的期限；回答体至多留 4 KiB（无尽的体也即回）；请求头只发调用方给的（传输关压缩，§3 的 T4），`net/http` 只多加 `Content-Length` 与 `Connection: close`。RED `t4-red`（编译：缺 `Post`、`PostResult`）→ GREEN `t4-outbound`、`-2`（715 个名字，对 686 缺 0、多 29）、`t4-scan`（21 个顶层）、`t4-stress`（`-race` ×30）；11 个变异（plan 6 个、另 5 个）都红，`t4-mut-ua` 在最终字节上 `-2` 也红（PR:125–126）。

### 4.2 队列与配置

- **队列**（`PF/jobs`，T3）：`jobs.Config` 去掉写死的两个 worker 数、改为 `Queues map[string]int`，由配置给出（新的 `webhook` 队列的 worker 数取 `jobs.webhook_workers`）；`jobs.New` 拒空表与小于 1 的数；登记任务与周期任务时它的队列不在配置里即失败（R22；`TestJobRegistration` 加 9 格，`TestAQueueTheConfigGivesIsWorked`）。
- **九个配置键**：`jobs.webhook_workers`（默认 5）、`webhook.delivery_enabled`（true）、`webhook.retry_delays`（`[1m, 5m, 30m, 2h, 6h]`：6 次尝试、间隔合计 8.6 小时）、`webhook.disable_after`（10）、`webhook.log_retention`（720h）、`webhook.max_per_workspace`（20，1–1000）、`cleanup.expire_logs_interval`（1h）、`cleanup.expire_logs_batch`（1000，1–10000）、`cleanup.expire_logs_budget`（30s）；`config.test.yaml` 的 `retry_delays` 五个 1 秒、`disable_after` 3、`max_per_workspace` 5；`testConfig` 的周期间隔照别的周期用 `time.Hour`（I4）；按工作区的在途上限由 `jobs.webhook_workers` 推出、不加键（I2 (a)）。
- **测试与变异**：RED `t3-red-jobs`、`t3-red-config`（编译）→ GREEN `t3-config` 525 名（T2 的 431 缺 0、多 94：`TestDeliveryKeysLoad` 36 格、`TestDeliveryKeysRefuseMalformedValues` 7 格、`TestDeliveryKeysValidate` 34 格等）、`t3-jobs` 48 名（38 缺 0、多 10）、`t3-scan` 106 过 3 跳、`t3-scan-extra` 8 过；15 个变异（plan 8 个、另 7 个）都红，`t3-mut-args-queue` 第一次是编译失败、以 `-2` 为准（PR:95–107）。

### 4.3 外部目录与契约

- **T2 的布局试验**（`L/t2-payload-layout.md`）：契约的摆法（R2：`WebhookIssue` 在 `issue.yaml`、`WebhookProject` 在 `project.yaml`，跨文件 `$ref`）整条工具链都过（codegen、build、bundle、dedupe、ts、tsc、kin、apitest），不用退路。
- **T5 的领域**（`WH/domain`，纯函数）：33 种内部事件里取 30 种，映射成 23 种外部类型、五类开关；`changes` 照 P2a spec §2.2 的八条，各有格；一次发布之内按工作项合并；信封；签名 `X-Nerve-Signature: t=<秒>,v1=<十六进制>` 覆盖 `"<t>.<正文>"`，spec §2.5 的测试向量 `v1=4cd58b56…` 由 Python 的 `hmac` 独立算出、与 spec 相同（`t5-vector`）；`NextRetry` 与 snooze 的退避。RED `t5-red`（编译）→ GREEN `t5-domain`、`-2`…`-4`（39 个顶层：新 27 个、P2b 的 12 个不少；30 种内部类型各一格）；39 个变异（plan 16 个、另 23 个）两轮 78 次都红（PR:145–146）。
- **T6 的契约**：`webhooks:` 根 24 项（23 种外部类型与 `webhook.ping`）、六个信封；`WebhookIssue`、`WebhookProject` 两个显式的形状由读形状钉（`TestWebhookContractShapesAreTheReadShapesLessTheReadersFields`）；24 种类型以 T5 的 domain 造体逐一过契约（`TestWebhookContractTakesWhatTheDomainSends`）；根与目录一致（`TestWebhookContractRootIsTheCatalog`）；说明里的测试向量以 `domain.Sign` 重算（`TestWebhookContractSignsAsTheDomainDoes`）；`apitest` 的出站项规则 17 个反例（`rules_cases_test.go:204` 的 `TestOutboundItemsFollowTheirRules`，规则本身在 `rules_outbound_test.go`）；生成物只加。RED `t6-red`（bootstrap 4 个顶层、apitest 17 个反例）→ GREEN `t6-contract`、`t6-apitest`（125 = T2 的 106 + 19，少 0）、`t6-api-client`、`t6-scan`（18 个顶层）、`t6-gen-check`；8 个变异（plan 4 个、另 4 个）两轮都红，契约的变异之后生成物与变异之前逐字节相同（`t6-regen-*`）；`redocly lint`（recommended）只多 24 条 `operation-operationId`，交 P3b（PR:177–178）。

### 4.4 表、记录与保留

- **`webhook_logs`**（`00056_webhook_webhook_logs.sql`）：每次真正发出的请求一行；`webhook_id`、`owner_id` 两条外键 `ON DELETE CASCADE`；投递 id、外部事件的 id 与类型、第几次；请求的地址、头（`jsonb`）、体（至多 65536 字节，另记是否截断）；回答的状态（0–999）或错误类（`timeout`、`unreachable`、`blocked`）恰有一个，回答体至多 4096 字节且只在有状态时；耗时非负；7 个 CHECK、3 个索引；没有 `workspace_id` 与 `deleted_at`。与 Plane 的对照见差异清单二。
- **存储**（`WH/adapter/postgres`）：`HookForDelivery`、`Disable`（七格）、`RecordFailure`（五格与并发）、`ClearFailures`、`InsertLog`（状态 0、99、600、999 与规整的体）、`ListLogs`（翻页与所有者）、`ActiveHooks` 与它的 `EXPLAIN`（走 `webhooks_workspace_id_active_idx`）、`ExpireLogs`（界、批、锁与强制重扫的计划）。
- **删除守卫的窄例外**：`keysTo` 恰认 `webhook_logs.webhook_id → webhooks`（CASCADE）与 `webhooks.workspace_id → workspaces` 两条外键时，从未盖章的表里去掉 `webhook_logs`、不进盖章的键；`TestKeysRequireExactWebhookLogEndpoints` 六格：五个反例（端点不对、`SET NULL`、多一条外键、另一条路即失败）与一个正例（the schema：现在的库照收、`webhook_logs` 不进键）。清理三项与 T2 相同（47 名、660048 行 1 次、演练逐键同）。
- **`cleanup.expire_logs`**（`BS/expire_logs.go`）：分批、预算、`MATERIALIZED` 的 CTE 锁住到期的行再删；`TestExpireLogsJob`、`TestExpireLogsKeepTheRetentionOnTheBusinessClock`、`TestExpireLogsDeleteInBatchesWithinTheBudget`、`TestExpireLogsLeaveACleanedUpWebhooksLogsToTheCascade`；`TestAllPeriodicJobsRun` 5 → 7 行（`files repeats` 补上 `asset.cleanup`，`expire repeats` 新），`t7-boot` 里七行都过（`files repeats` 3.61 秒），去掉 `cleanup.expire_logs` 的登记七行都红（`t7-mut-expire-job`）。
- **测试与变异**：迁移 203 个过（加 `TestWebhookLogsSchema`）、`t7-boot` 189 个过；25 个变异（plan 13 个、另 12 个），24 个红，`t7-mut-expire-plain-cte` 是等价变异、存活；`t7-mut-expire-in` 第一次也存活，测试改行序之后 `-2` 红（§3 的 T7）（PR:223、232–234）。

### 4.5 订阅者与渲染端口

- **T8 的订阅者** `webhook_enqueue_deliveries`（第 15 个，`HandleAll` 收 30 种）：总开关关着不映射、不读；一次发布每个工作区一次带索引的读（`ActiveHooks`）；一次 `InsertManyTx`（平台的 `InsertManyFastTx`），在写的事务里；优先级：账户的写 1、nerve 自己的写 4；次数照配置（test 6）。目录守卫 `TestTheAppsEventSubscribers` 第 15 行与改写的第二格；组合 `TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction`（账户的写恰一个任务、带的参数；被拒的发布连同任务回滚；自动归档无执行者、优先级 4）与 `TestWebhookEnqueueNothingWithTheSwitchOff`；bootstrap 368 个测试过（每次经应用发布者的写都跑 `Externals`）。10 个变异（plan 7 个、另 3 个）都红（PR:264–265）。
- **T8 的完备守卫**（`0729cf67`，`BS/webhook_rules_complete_test.go`）：七格 43 个字段名（project 16、cycle 5、module 8、工作项的改 11、分诊、父、迭代转移各 1）经 `Externals` 不出错；RED `t8-red-guard` → GREEN `t8-guard`；8 个变异（主控点名 2 个、另 6 个）都红（PR:272–273）。
- **T9 的渲染端口**（issue 的工作项与评论、planning 的迭代与模块、project 的项目与删除前的可读，各一个提交、每个提交自绿）：以所有者经 `Authorizer` 判，镜像各模块的读接口（含访客只看自己的规则）；输出过 T6 的契约形状（`gen.WebhookIssue`、`gen.WebhookProject` 由映射格以 `CheckSchema` 走到）；读者专属与签名的字段不出；端口在调用方给的事务里读（五个 outside-tx 变异）；删除前的可读：删除时的成员、工作区管理员、公开项目的工作区成员，被移出的成员由 `is_active` 挡（两个条件各有格与变异）。RED `t9-red-issue`、`-planning`、`-project`（编译）→ GREEN 新顶层 8 + 7 + 7 = 22 个；扫查 137、70、103 个过；20 个变异（plan 9 个、另 11 个）都红（PR:303–304）。

### 4.6 投递、限流与停用

- **T10 的 `webhook.deliver`**（`WH/app/deliver.go`、`WH/adapter/river/deliver_worker.go`）：总开关（关着即结束、不读）→ 限流器（每个 Webhook 至多 1 个、每个工作区至多 `max(1, worker 数 − 1)` 个在途，`defer` 放；取不到即 `Later`，照 snoozes 退避）→ 事务①（READ COMMITTED：读行，以所有者判 `webhook.write`，`Open` 密钥，两种停用）→ 渲染（`ReadTx`，REPEATABLE READ READ ONLY，事务①提交之后开；一条连接的池上实证，`TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck`）→ 事务外签名与 POST（五个头）→ 事务③（记录行归事务①的所有者，接收端的列经 `LogResponseBody` 规整，计数的原子 UPDATE，用尽即计、连续 `disable_after` 个即停用）。RED `t10-red`、`-2`（编译）→ GREEN `t10-boot`（21 个顶层，新 5 个）、`t10-app`、`t10-river`（`-race`，新 21 个顶层）、`t10-scan`（153 过 1 跳）；24 个变异（plan 17 个、另 7 个）都红（PR:330–331）。
- **T11 的 ping、记录与上限**：`POST …/ping` 答 202 与投递 id（总开关关着 409 `webhook.delivery_disabled`）；`webhook.ping` 的 worker 同一个 `Deliver`，一次、不重试、不计数、停用着的也发、不接管；`GET …/deliveries` 游标分页 `{data, next_cursor}`，只列调用者是所有者的行；建到 `webhook.max_per_workspace` 答 409 `webhook.limit_reached`，建时经 workspace 的窄端口在工作区的行上 `FOR NO KEY UPDATE`，锁外数一次、锁内再数（`TestTwoCreationsInAWorkspaceTakeItsRowInTurn`）。RED `t11-red`、`-2`（编译）与 `t11-red-boot`（矩阵红 31 格等）→ GREEN `t11-matrix`：`TestPermissionMatrix` 3794 格 = T2 的 3758 + 36，0 失败、0 跳过；15 个变异（plan 表的 6 个里 5 个，第 6 个 `t11-mut-ping-count` 在 T12 跑；另 10 个）都红（PR:351–370）。
- **T12 的全链**（K2–K5、K9 的投递时；8 个文件，无产品代码）：`TestWebhookDeliveryOfEachExternalTypeOnce`（23 种逐一写一次，订阅了的恰收一次、没订阅的不收，信封以契约的形状核，签名验得过；自动归档 `actor_id` 为 `null`；被后面的订阅者拒掉的发布连同任务回滚、一个不投）；`TestWebhookCascadesAreTheirWorkItemsUpdates`（迭代转移、分诊、链接、附件、关联并入所属工作项的 `issue.updated`；迭代、模块连同删除只投父事件）；`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（500、302、连不上，同一投递 id，用尽计数、连续 3 个停用）；`TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing`；黑洞三格（① 一个黑洞只占一个 worker、请求期间不持连接，超时按间隔再排；② 一个工作区 5 个黑洞时另一工作区的投递 3 秒内到，有层 65–67 毫秒、去层 9.88 秒；③ 一个黑洞积压 200 个任务、各 snooze 两次之后另一个 Webhook 1 秒内到，有退避 16–19 毫秒、去退避 1.66–1.80 秒，`BS/webhook_blackhole_test.go:26-35`（`6306f0a0` 之前）；修复轮改为不靠墙钟：各 snooze 两次之后每个等着的任务被推到上一次取之后至少 5 秒，读 `river_job` 的 `scheduled_at − attempted_at`，本机最少 6.012 秒、去退避 3.00 秒，另一个 Webhook 的用时只记，整审观察 1、§3 的修复轮）；`TestWebhookDeliveriesGoThroughTheWebhookInstance`（经 Webhook 的出站实例；库里改成 169.254.169.254 的那一个记 `blocked`、0 个请求、任务取消、计一次失败）；`TestWebhookDeliveriesOffEndQueuedOnesUnread`（总开关）；ping 两格；`TestWebhookRelationReadingsAreTheIssueModules`；接线一级的 `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（`t12-mut-render-readtx-wiring`、`-module` 红）。17 个变异都红（PR:400–401）。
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

**自动停用的探针**（修复轮，整审重要 1 的 (c)；只记录、不设线；探针 `L/probes/zz_probe_auto_disable_test.go`，拷进 `BS` 跑三次、跑完删；时间线 `L/fx-probe-<节奏>/timeline.json`）：test 配置（`webhook.retry_delays` 五个 1 秒即 6 次尝试、`disable_after` 3、`webhook` 队列 5 个 worker），acme 一个订阅工作项的 Webhook 指一个黑洞（只收不答，每次尝试占它的位直到 `Post` 的 10 秒期限），alice 以定速改一个工作项的名字（每次写一个投递），每秒读 `consecutive_failures`、`is_active`、这个 Webhook 的任务行数与它的记录行数，每次跑至多 11 分钟，停用之后再看 30 秒。

| 节奏（收据） | 停用 | 连续失败 | 写 / 任务行 / 结束时等着的 | 请求 | 审查的模型 |
|---|---|---|---|---|---|
| 每 60 秒一次（`fx-probe-60s`，296.8 秒） | 260.1 秒停用（`failures`，第 5 个写之后） | 68.3 秒 1、138.6 秒 2、260.1 秒 3 | 5 / 5 / 停用前至多 3 个，最老的等了 140 秒；停用之后排着的 2 个在复核处结束 | 22 | 约 330 秒 |
| 每 10 秒一次（`fx-probe-10s`，664.0 秒） | 660.6 秒之内没有 | 约 360 秒到 1，之后不再动 | 67 / 67 / 66，每 10 秒多一个，最老的从第 0 秒等到最后 | 62 | 约 1600 秒 |
| 每 2 秒一次（`fx-probe-2s`，664.0 秒） | 660.5 秒之内没有 | 一直 0，没有一个投递走到最后一次尝试 | 331 / 331 / 331，每分钟多 30 个，没有一个结束 | 64 | 6 小时之内不停用 |

- 读法：黑洞的位约每 10–12 秒让出一次（每 2 秒一档 660.5 秒 64 次、每 10 秒一档 660.6 秒 62 次、每 60 秒一档到停用 260.1 秒 22 次，即每 10.3、10.7、11.8 秒一次），让给哪个任务看谁先被取到；到达比每 10 秒一个慢时，一个投递的 6 次尝试一个接一个用完，三个连着用尽就停用（每 60 秒一次：260 秒，比模型的下界还早）；到达比它快时，尝试摊在越来越多的任务上，凑不齐某一个投递的 6 次，连续失败几乎不涨，`river_job` 里这个 Webhook 的行随写入线性增长（每 2 秒一档一个也不结束；每 10 秒一档只结束了约 360 秒用尽的那一个，末样本 `discarded` 1）。模型的 (c) 由此实测成立：越繁忙越停不掉，持续到运维出手（停用这个 Webhook 或总开关）。默认配置（6 次尝试、间隔合计约 8.6 小时、`disable_after` 10）下同样的形状更慢，本段没有实测。
- 交整审重要 1 的裁定（§9 第 1、3 条）、P7b 与负责人知情；本条只记实测，不改机制。

### 4.8 各 Task 的 RED、GREEN 与变异

| Task | RED | GREEN | 变异 | 扫查与旧名单 |
|---|---|---|---|---|
| T1 | `t1-red`（7 格） | `t1-outbound`、`-2` | 4 个，都红 | `t1-scan` 21 个顶层；outbound 686 名缺 0 |
| T2 | — | — | — | 基线名单（807 = 203 + 280 + 324、矩阵 3758、订阅者 14、周期 5 行、清理三项） |
| T3 | `t3-red-jobs`、`t3-red-config`（编译） | `t3-config`、`t3-jobs`、`t3-build`、`t3-lint-go` | 15 个（plan 8、另 7），都红 | `t3-scan` 106 过 3 跳、`t3-scan-extra` 8 过；config 431、jobs 38 名缺 0 |
| T4 | `t4-red`（编译） | `t4-outbound`、`-2`、`t4-stress` | 11 个（plan 6、另 5），都红 | `t4-scan` 21 个顶层；outbound 686 名缺 0 |
| T5 | `t5-red`（编译） | `t5-domain`、`-2`…`-4`、`t5-vector` | 39 个（plan 16、另 23），两轮都红 | P2b 的 12 个顶层不少 |
| T6 | `t6-red`（bootstrap 4 个顶层、apitest 17 个反例） | `t6-contract`、`t6-apitest`、`t6-api-client`、`t6-gen-check` | 8 个（plan 4、另 4），两轮都红 | `t6-scan` 18 个顶层；apitest 106 名缺 0 |
| T7 | `t7-red-schema`、`t7-red-adapter`、`t7-red-boot-2` | `t7-migrations`、`t7-adapter-2`、`-3`（`t7-adapter` exit 1）、`t7-boot`、`t7-purge-guards` | 25 个（plan 13、另 12），24 个红（`expire-in` 以 `-2` 为准）、1 个等价 | `t7-boot` 189 过；清理三项与 T2 相同 |
| T8 | `t8-red`（编译）、`t8-red-guard` | `t8-app`、`t8-boot`、`t8-guard` | 10 个（plan 7、另 3）+ 守卫 8 个，都红 | `t8-scan` 123 过 2 跳、`t8-scan-extra` 245 过 2 跳 |
| T9 | `t9-red-issue`、`-planning`、`-project`（编译） | `t9-issue`、`t9-planning`、`t9-project`（新顶层 22 个） | 20 个（plan 9、另 11），都红 | `t9-scan-*` 137、70、103 过 |
| T10 | `t10-red`、`-2`（编译） | `t10-boot`、`t10-app`、`t10-river` | 24 个（plan 17、另 7），都红 | `t10-scan` 153 过 1 跳 |
| T11 | `t11-red`、`-2`（编译）、`t11-red-boot`（31 格） | `t11-app`、`t11-boot`、`t11-matrix`（3794）、`t11-contract` 等 | 15 个（plan 6 个中的 5 个、另 10；`ping-count` 在 T12），都红 | 矩阵 3758 格缺 0 |
| T12 | 实现之后写，以变异为证 | `L/t12-green.sh` | 17 个，都红 | `t12-go-list` 838 个（807 缺 0） |
| T13 | 同上 | `L/t13-green.sh`（5 组） | 19 个（plan 16、另 3），都红 | `t13-scan` 59 个顶层全过；`t13-go-list` 845 个 |
| T14 | 同上 | `t14-story`、`t14-list`（608） | 10 个：9 个红、1 个等价 | `t14-lint-web`、`t14-knip`、`t14-pages-scope` |
| 修复轮 | `fx-red-changes`（次要 2） | `fx-domain`、`fx-boot-changes`、`fx-blackhole`、`fx-boot-tests`、`fx-unit-2`、`fx-scan` | 15 个，都红（下） | `fx-scan` 62 个顶层全过（`-run 'Webhook|Permission|Periodic'`，含矩阵与七行的周期任务） |

每个变异都由各 Task 的驱动（`L/t<N>-mutations.py`）以旧串恰现一次改入、跑完 `restored=yes`；失败处与改的文件逐个在台账各 Task 的“变异”行。

**修复轮的 15 个**（`L/fx-mutations.py`，都在 `6306f0a0` 的字节上，旧串照今天的代码；整审次要 1、2、4 与观察 1）：
- T10 的六个在定稿上重跑（T11 改写过 `deliver.go`）：`fx-mut-kind` → `TestSevenEndsSendNothingAndLogNothing/not_taking_the_kind`；`fx-mut-blocked` → `TestTheAnswerDecidesTheOutcome/blocked`、`/blocked_at_the_last_attempt` 与 ping 的 `blocked`；`fx-mut-switch` → `/the_switch_off`（投递与 ping 各一）；`fx-mut-last`（`deliver.go:281` 的 `case blocked || a.Number >= a.MaxAttempts:` → `case true:`）→ 302、500、第三次的 500、999、199、超时、连不上七格“counted [3]; want []”；`fx-mut-render-tx`（照 `u.render(ctx, to.owner, a)` 重写）→ 单测的调用序列各格与 `TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck`（`:293`，读到改后的名字、READ COMMITTED）；`fx-mut-release` → `TestAnAttemptGivesItsPlacesBackHoweverItEnds` 的四格。
- `t5-mut-retry-bound` 拆成两个：`fx-mut-retry-bound-lower` 红在 `retry_test.go:36` 的 `RetryDelay(0)`（下标 −1），`fx-mut-retry-bound-upper` 红在 `:38` 的 `RetryDelay(6)`（下标 5，长 5；下界两格先过）。
- `fx-mut-owner-filter`（= `t11-mut-owner-filter`）对 T13 的 S2：`webhook_deliveries_owner_test.go:67` 乙列出甲的行。
- `fx-mut-email`（评论的渲染多带作者的地址）→ `webhook_payload_leaks_test.go:164` 请求与 `:166` 记录的同一行；邮箱的正对照见 §3 的修复轮。
- `fx-mut-snooze-backoff`（不翻倍）、`fx-mut-snooze-meta`（worker 不读 snoozes）→ ③ 的新断言（最少推后 3.0037、3.0025 秒，要 5 秒以上）。
- `fx-mut-empty-side`（空串不当作无）→ `TestScalarsGiveTheirValues`；`fx-mut-values`（= `t5-mut-values` 在新行上）→ 目录、合并与标量各格。
- `fx-mut-compression`（`Post` 不关压缩）→ `webhook_delivery_test.go:124`“the request carried the header Accept-Encoding”。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `b3df5c21` | 九张收据全 0、`inputs_unchanged`（2026-12-06T15:25:51Z 起）：`cp0-gen-check` 4.7 秒、`cp0-lint-go` 1.7、`cp0-test-shard0` 371.3（bootstrap 240.281）、`cp0-test-shard1` 433.7（428.588）、`cp0-test-shard2` 458.6（451.649；203 + 280 + 324 = 807，名单 cksum `609409434 7704`、`93730143 10543`、`908306569 12298`，18 个 CPU，顶层 199 过 4 跳、279 过 1 跳、320 过 4 跳，三路没有 `FAIL` 行）、`cp0-lint-web` 32.3、`cp0-knip` 3.2、`cp0-test-web` 120.5（16 个任务，9 个缓存）、`cp0-build-e2e` 327.0（605 passed，5.3 分钟）。以 `L/t15-shards.py` 逐个文件读 | — |
| 本机三路（主控，T14 之后；计划写在 T11 之后，PR:478） | `18a51444` | 三张收据全 0、`inputs_unchanged`（2026-12-07T00:02:22Z 起）：`mid-test-shard0` 393.8 秒（bootstrap 260.540；217 个，213 过、4 跳）、`mid-test-shard1` 464.0（458.633；292 个，291 过、1 跳）、`mid-test-shard2` 502.0（495.908；336 个，332 过、4 跳）；共 845 = 807 + 38，名单 cksum `2617825917 8361`、`51263682 11108`、`144715494 12879`；没有 `FAIL` 行。bootstrap 对检查点 0 +8.4%、+7.0%、+9.8%，新测试的 `-v` 墙钟之和 19.32、9.37、26.96 秒（§6），第 1 路另有 `TestAllPeriodicJobsRun` 19.39 秒（检查点 0 17.08）、`TestPermissionMatrix` 1.68 秒（1.64），其余是本机的起伏 | — |
| T14 之后（主控） | `18a51444` | — | 分支 CI 1：47719701388 attempt 1（推送 2026-12-07T00:01:54Z，PR:478）：e2e (1) 红一条（H5 (page)，下面“H5”一条），其余六个作业绿，见下表 |
| H5 的修（主控，PR:484、502） | `c20122e3` | `h5-chromium` 6 passed、`h5-pages-ff` 2 passed、`h5-pages-webkit` 1 passed，都 exit 0（收据的 HEAD 是 `215c07a3`，改动未提交时跑，之后原样提交） | — |
| 检查点 1（`final.sh cp1` 与 `cp1-quick.sh cp1`） | `c20122e3` | 13 张收据全 0、`inputs_unchanged`（2026-12-07T01:04:01Z 起，`L/cp1-final.out`、`L/cp1-quick.out`）：门禁 `cp1-gen-check` 5.0 秒、`cp1-lint-go` 2.0、`cp1-test-shard0` 405.5（bootstrap 272.544）、`cp1-test-shard1` 460.3（454.819）、`cp1-test-shard2` 507.5（501.223；217 + 292 + 336 = 845，名单 cksum 与 `mid-` 相同，18 个 CPU，顶层 213 过 4 跳、291 过 1 跳、332 过 4 跳，三路没有 `--- FAIL`；以 `L/t15-shards.py` 逐个文件读，`fx-cp1-shards`）、`cp1-lint-web` 5.6、`cp1-knip` 2.7、`cp1-test-web` 104.4（16 个任务，9 个缓存）、`cp1-build-e2e` 290.2（608 passed，4.8 分钟，没有 flaky）；快核（`L/cp1-quick.sh`）`cp1-default-list` 608、`cp1-e2e-scope`（e2e 恰四个文件：T14 的三个与 H5 的一个）、`cp1-web-scope`（web 恰四个文件）、`cp1-ci-scope` | — |
| 检查点 1 之后（主控） | `c20122e3` | — | 分支 CI 2：47726490582 attempt 1，七个作业全绿（作业 2026-12-07T01:03:44Z 起），见下表 |
| 修复轮之后（终检，`final.sh fin` 与 `cp1-quick.sh fin`，主控） | `28f4d190` | 13 张收据全 0、`inputs_unchanged`（2026-12-07T07:25:20Z 起，与限定复审并行）：门禁 `fin-gen-check` 5.0 秒、`fin-lint-go` 34.1、`fin-test-shard0` 396.0（bootstrap 263.006）、`fin-test-shard1` 451.0（445.479）、`fin-test-shard2` 499.8（494.401；217 + 292 + 336 = 845，名单 cksum 与 `mid-` 相同，18 个 CPU，顶层 213 过 4 跳、291 过 1 跳、332 过 4 跳，三路没有 `--- FAIL`；以 `/usr/bin/grep -H` 逐个文件读，P2d 的 `t1-pc-numbers`；台账先把第 2 路误写成检查点 1 的 501.223，已更正）、`fin-lint-web` 3.5、`fin-knip` 2.7、`fin-test-web` 101.3（16 个任务，9 个缓存）、`fin-build-e2e` 295.8（608 passed，4.8 分钟）；快核 `fin-default-list` 608、`fin-e2e-scope`、`fin-web-scope`、`fin-ci-scope` | 最终分支 CI：47771573242 attempt 1，七个作业全绿，见下表与 §9 第 5 条 |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是本段基线之前的同一棵树（`d92d4d80` 与 `d1db1682` 同树），照抄 `SRb` §5，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47643325470（本段最终分支 CI，修复轮之后，`d92d4d80`） | 749 / 50 / 94 / 575 / 307.215，20261129.29.1 | 766 / 734 / 703.180，20261129.29.1 | 551 / 515 / 492.930，20261129.29.1 | 663 / 2 / 93 / 520 / 6 / 18，20261129.29.1 | 639 / 611，20261129.29.1 | 1141 / 22 / 53 / 1022，20261129.29.1 | 1058 / 27 / 42 / 934，20261129.29.1 |
| 47646342444（P2b 合入后的 main，`d1db1682`，与 `d92d4d80` 同树） | 604 / 36 / 67 / 461 / 263.514，20261129.29.1 | 685 / 654 / 624.682，20261129.29.1 | 547 / 518 / 497.884，20261129.29.1 | 688 / 2 / 99 / 536 / 6 / 19，20261129.29.1 | 482 / 455，20261129.29.1 | 948 / 22 / 41 / 841，20261129.29.1 | 896 / 20 / 36 / 798，20261129.29.1 |
| 47719701388（本段分支 CI 1，T14 之后，`18a51444`） | 637 / 37 / 72 / 504 / 290.816，20261129.29.1 | 603 / 576 / 553.709，20261129.29.1 | 578 / 542 / 520.902，20261129.29.1 | 688 / 3 / 101 / 536 / 7 / 18，20261129.29.1 | 369 / 348，20261129.29.1 | 1145 / 23 / 53 / 1019（红），20261129.29.1 | 1040 / 23 / 44 / 932，20261129.29.1 |
| 47726490582（本段分支 CI 2，检查点 1 之后，`c20122e3`） | 724 / 42 / 79 / 571 / 312.320，20261129.29.1 | 719 / 689 / 662.066，20261129.29.1 | 666 / 634 / 601.799，20261129.29.1 | 462 / 2 / 67 / 353 / 4 / 11，20261129.29.1 | 423 / 394，20261129.29.1 | 903 / 45 / 35 / 772，20261129.29.1 | 1088 / 25 / 45 / 975，20261129.29.1 |
| 47771573242（本段最终分支 CI，修复轮之后，`28f4d190`） | 652 / 38 / 71 / 515 / 297.850，20261129.29.1 | 601 / 575 / 552.574，20261129.29.1 | 595 / 569 / 545.652，20261129.29.1 | 462 / 2 / 68 / 349 / 4 / 10，20261129.29.1 | 633 / 609，20261129.29.1 | 848 / 38 / 35 / 734，20261129.29.1 | 862 / 36 / 31 / 748，20261129.29.1 |
| 47775870642（P2c 合入后的 main，`40e67537`，与 `28f4d190` 同树） | 651 / 36 / 69 / 505 / 289.159，20261129.29.1 | 817 / 787 / 753.953，20261129.29.1 | 587 / 550 / 528.083，20261129.29.1 | 677 / 3 / 98 / 526 / 6 / 19，20261129.29.1 | 352 / 334，20261129.29.1 | 1165 / 26 / 53 / 1036，20261129.29.1 | 1191 / 35 / 52 / 1051，20261129.29.1 |

- **出处**：分支 CI 1 取自 `ci1-fetch`（2026-12-07T00:33:33Z，`L/ci-fetch.sh`，`gh` 只读；原件 `L/ci-ci1/` 的 `jobs.json`、作业日志、`summary.txt` 与 e2e (1) 的 Playwright 报告 `artifacts/`），分支 CI 2 取自 `ci2-fetch`（01:34:11Z，原件 `L/ci-ci2/`）；两行的数由修复轮的 `fx-ci-numbers`（`L/fx-ci-numbers.py`，P2b 的同名脚本换上本段的 38 个新测试）从原件重算，与 `summary.txt` 相符；分支 CI 1 的 e2e (1) 的 E2E 一步是红的，脚本照 P2b 的写法只取 success 的步，1019 秒取自 `jobs.json`（`summary.txt` 同）。秒数、bootstrap、映像与顶层的过与跳照 `SRb` §5 的定义。
- **映像**：两次的十四个作业都在 20261129.29.1，与基线的两次相同。
- **核**（两次相同的项）：三路的“第 k 路（共 3 路，桶 …）”是 845 个中的 217 + 292 + 336（4 个 CPU），等于 `t13-go-list` 与 `mid-`、检查点 1，名单 cksum 依次 `2617825917 8361`、`51263682 11108`、`144715494 12879`；顶层 213 过 4 跳、291 过 1 跳、332 过 4 跳；十四个作业的日志都没有 `--- FAIL` 与 `FAIL` 行（分支 CI 1 的红是 Playwright 的 “1 failed”）。38 个新的 bootstrap 测试都 PASS、在各自的路（§6）。web (1) 332 个文件 / 3816 条，web (2) 331 / 3482、各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，与基线相同。lint 的档案缓存命中（核对、解出两行，没有下载）。e2e：分支 CI 1 307 passed 1 failed（16.9 分钟）、305 passed（15.5 分钟），分支 CI 2 308、305 passed（12.8、16.2 分钟）；两片合计 613 = 默认 608 + 两片的 `s3-fixture` 依赖 5 条，同 P2b 的 610 = 605 + 5。`TestPermissionMatrix` 在 server (1)：Go 报 1.57s、1.79s，`=== RUN` 到 `--- PASS` 的墙钟 114.6、168.6 秒（`fx-matrix-wall`）。
- **占期限**（server、web 25 分钟，e2e 35 分钟；bootstrap 占 `go test` 的 1200 秒）：分支 CI 1 server (0) 42.5%（bootstrap 24.2%）、(1) 40.2%（46.1%）、(2) 38.5%（43.4%），web (1) 45.9%、(2) 24.6%，e2e (1) 54.5%、(2) 49.5%；分支 CI 2 server (0) 48.3%（26.0%）、(1) 47.9%（55.2%）、(2) 44.4%（50.1%），web (1) 30.8%、(2) 28.2%，e2e (1) 43.0%、(2) 51.8%；都未过八成。
- **判别**（与前两行比）：
  - 分支 CI 1 对基线 main（`d1db1682`）：server 跑的代码不同（本段的 server 改动与 38 个新的 bootstrap 测试）；bootstrap 第 0 路 263.514 → 290.816 秒（+10.4%，14 个新测试 `-v` 之和 21.29 秒），第 1 路 624.682 → 553.709（−11.4%，多了 12 个新测试与矩阵的 36 格反而少），第 2 路 497.884 → 520.902（+4.6%，12 个新测试 31.82 秒，其中黑洞两格 24.0 秒）；第 1 路的差在 runner 的幅度里。web (1) 688 → 688、web (2) 482 → 369。e2e (1) 948 → 1145：H5 红在 30 秒的期限上（下一条），E2E 一步 841 → 1019；e2e (2) 896 → 1040（本段的三条 API 故事在这一片）。
  - 分支 CI 2 对分支 CI 1：两次之间改的是 T15 的文档与 H5 的 `test.setTimeout`，server 代码相同；server (1) 603 → 719（bootstrap 553.709 → 662.066，+19.6%）、(2) 578 → 666（bootstrap 520.902 → 601.799，+15.5%）、web (1) 688 → 462 都只能是 runner；e2e (1) 1145 → 903，H5 21.1 秒过。
- **H5（分支 CI 1 的红）**：`E/stories/collaboration/h5-notification-list-page.spec.ts:50` H5 (page)，“Test timeout of 30000ms exceeded.”，列表行记 33.2 秒。trace（`L/ci-ci1/artifacts/report/playwright-report/data/0577af21….zip` 的 `test.trace`，修复轮以草稿区的脚本读）：正文在 30.01 秒被截断，之后 After Hooks 30.01–33.23 秒（3.2 秒是收尾，其中 context 夹具 2.66 秒）；“一百张卡同时按归档”那一步的 `toHaveCount(0)` 13.99–28.07 秒（约 14.1 秒），它自己的期限 30 秒恰等于整条测试默认的 30 秒。不是本段带来的慢：e2e (1) 两次的 308 条（按项目、文件、行与标题）与 P2b 终检的 e2e (1) 逐条相同，用时之和 1932.8 / 1945.5 秒，比 0.993（`fx-h5-numbers`，`L/fx-h5-numbers.py` 从 `L/ci-ci1/job-146308221031.log` 与 `PB/ci-fin/job-146066090887.log` 重算）；H5 在取回过的十次 CI（P2a 四次、P2b 四次、本段两次，`fx-h5-history-2`）里过的九次 20.1–28.7 秒（P2b 终检 28.7、P2a 分支 CI 2 27.6），本段分支 CI 1 33.2 秒红、分支 CI 2 21.1 秒过。本段没有碰通知的代码与页面（web 只加两个码的文案），第 15 个订阅者不收通知的事件，H5 的世界里没有 Webhook。修（`c20122e3`，主控的 Ruling，PR:484）：照仓库的先例（G2、G5、G6、G12、G13、H2–H4）给 H5 `test.setTimeout(60_000)` 与一句依据，产品不改，CI 的预算与作业不动；`cp1-quick.sh` 的 e2e 范围 3 → 4 个文件（§8）。更正：H5 的提交说明与 `PR:484` 写的“共有的 197 条用时之和 1456.7 / 1459.1 = 0.998”从两份作业日志重算不出来，以上面的 308 条为准（结论“一样慢”成立）；`PR:484` 的“M7 P4 时 8.8–16.8 秒”是本机的数，不与 CI 的数比，作废。每次归档在 CI 上约 136 毫秒（整审观察 3）是 M7 页面既有的行为，交 P4 或 P8（§7 第 10 条）。

## 6. 新测试的落路与余量

**新的顶层测试**（`t2-go-list` 807 → `t12-go-list` 838 → `t13-go-list` 845，多 38、少 0、没有重名；`L/t12-buckets.md`、`L/t13-buckets.md`）：T6 4 个、T7 5 个、T8 3 个、T10 5 个、T11 1 个、T12 13 个、T13 7 个。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；三路按名单是 217 + 292 + 336（检查点 0 时 203 + 280 + 324）。本机 `-json` 一列：T12 之前的 31 个取 `t12-new-tests-json`，T13 的 7 个取 `t13-new-tests-json`；`mid-` 一列以 `/usr/bin/grep -H` 逐个文件读；分支 CI 一列是 Go 在各作业日志里报的 `--- PASS` 的秒数（`fx-ci-numbers`，修复轮回填）。

| 测试（文件，Task） | 桶 | 路 | 本机 `-json` | 本机 `mid-` 的 `-v` | 分支 CI 1 / 2 的 `-v` |
|---|---|---|---|---|---|
| `TestWebhookPortsPostAsTheOutboundClientAnswers`（`webhook_ports_test.go`，T10） | 2 | 0 | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestWebhookDeliveriesOffEndQueuedOnesUnread`（`webhook_outbound_wiring_test.go`，T12） | 3 | 0 | 4.20 | 2.94 | 3.22 / 1.76 |
| `TestWebhookCascadesAreTheirWorkItemsUpdates`（`webhook_cascades_test.go`，T12） | 4 | 0 | 1.44 | 1.42 | 1.47 / 1.62 |
| `TestWebhookANewSigningKeyTurnsItOffUntilANewSecret`（`webhook_owner_test.go`，T13） | 5 | 0 | 0.77 | 0.78 | 1.43 / 0.85 |
| `TestExpireLogsKeepTheRetentionOnTheBusinessClock`（`expire_logs_test.go`，T7） | 7 | 0 | 0.04 | 0.03 | 0.04 / 0.06 |
| `TestWebhookAProjectsDeletionEndsItsQueuedEvents`（`webhook_visibility_test.go`，T13） | 7 | 0 | 1.68 | 1.70 | 1.71 / 1.85 |
| `TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing`（`webhook_retry_test.go`，T12） | 8 | 0 | 4.70 | 4.69 | 4.55 / 4.84 |
| `TestWebhookDeliveryOfEachExternalTypeOnce`（`webhook_external_types_test.go`，T12） | 8 | 0 | 3.68 | 2.91 | 2.97 / 3.09 |
| `TestWebhookContractShapesAreTheReadShapesLessTheReadersFields`（`webhook_contract_test.go`，T6） | 9 | 0 | 0.05 | 0.04 | 0.06 / 0.07 |
| `TestExpireLogsJob`（`expire_logs_test.go`，T7） | 10 | 0 | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestTwoCreationsInAWorkspaceTakeItsRowInTurn`（`webhook_locks_test.go`，T11） | 12 | 0 | 2.71 | 2.16 | 3.33 / 3.36 |
| `TestWebhookContractTakesWhatTheDomainSends`（`webhook_contract_test.go`，T6） | 14 | 0 | 0.04 | 0.04 | 0.09 / 0.10 |
| `TestWebhookLogsAreTheRenderingOwnersAndATakeoverStartsAnew`（`webhook_deliveries_owner_test.go`，T13） | 17 | 0 | 1.42 | 1.42 | 1.21 / 1.36 |
| `TestWebhookDeliversOnlyWhatItsOwnerReads`（`webhook_visibility_test.go`，T13） | 22 | 0 | 1.18 | 1.19 | 1.21 / 1.25 |
| `TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction`（`webhook_enqueue_test.go`，T8） | 25 | 1 | 0.20 | 0.17 | 0.25 / 0.39 |
| `TestWebhookAnOwnerNoLongerAnAdminTurnsItOff`（`webhook_owner_test.go`，T13） | 25 | 1 | 0.67 | 0.67 | 0.82 / 0.85 |
| `TestWebhookEnqueueNothingWithTheSwitchOff`（`webhook_enqueue_test.go`，T8） | 26 | 1 | 0.16 | 0.18 | 0.33 / 0.27 |
| `TestWebhookRulesCoverEveryFieldOfTheExportedProducers`（`webhook_rules_complete_test.go`，T8） | 26 | 1 | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestWebhookRenderIsTheReadAPIsReaderByReader`（`webhook_render_parity_test.go`，T13） | 26 | 1 | 2.50 | 2.51 | 2.55 / 2.98 |
| `TestWebhookRelationReadingsAreTheIssueModules`（`webhook_relation_readings_test.go`，T12） | 28 | 1 | 0.06 | 0.06 | 0.11 / 0.12 |
| `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（`webhook_retry_test.go`，T12） | 33 | 1 | 4.70 | 4.65 | 4.72 / 4.77 |
| `TestWebhookPingIsRefusedWithDeliveriesOff`（`webhook_ping_test.go`，T12） | 34 | 1 | 0.28 | 0.26 | 0.21 / 0.25 |
| `TestExpireLogsDeleteInBatchesWithinTheBudget`（`expire_logs_test.go`，T7） | 35 | 1 | 0.03 | 0.03 | 0.04 / 0.07 |
| `TestWebhookPortsRenderByTheResourcesKind`（`webhook_ports_test.go`，T10） | 37 | 1 | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestKeysRequireExactWebhookLogEndpoints`（`workspace_deletion_catalog_test.go`，T7） | 43 | 1 | 0.33 | 0.17 | 0.25 / 0.42 |
| `TestWebhookPayloadsHoldNoSignedURLNoAddressNoReadersField`（`webhook_payload_leaks_test.go`，T13） | 45 | 1 | 0.71 | 0.67 | 0.73 / 0.75 |
| `TestWebhookContractRootIsTheCatalog`（`webhook_contract_test.go`，T6） | 65 | 2 | 0.04 | 0.03 | 0.06 / 0.08 |
| `TestWebhookDeliveryLogsWhatTheReceiverAnswers`（`webhook_delivery_test.go`，T10） | 66 | 2 | 1.16 | 1.21 | 2.24 / 2.36 |
| `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`（`webhook_delivery_test.go`，T12） | 68 | 2 | 1.33 | 1.24 | 2.75 / 2.57 |
| `TestWebhookABlackHoleHoldsOneWorkerAlone`（`webhook_blackhole_test.go`，T12） | 71 | 2 | 11.34 | 11.61 | 13.63 / 12.21 |
| `TestWebhookContractSignsAsTheDomainDoes`（`webhook_contract_test.go`，T6） | 75 | 2 | 0.03 | 0.03 | 0.06 / 0.09 |
| `TestWebhookABlackHolesBacklogLeavesTheQueueToTheOthers`（`webhook_blackhole_test.go`，T12） | 76 | 2 | 10.56 | 10.42 | 10.37 / 10.47 |
| `TestWebhookAWorkspacesBlackHolesLeaveAWorkerToTheOthers`（`webhook_blackhole_test.go`，T12） | 89 | 2 | 0.44 | 0.44 | 0.56 / 0.56 |
| `TestExpireLogsLeaveACleanedUpWebhooksLogsToTheCascade`（`expire_logs_test.go`，T7） | 94 | 2 | 0.03 | 0.02 | 0.03 / 0.05 |
| `TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck`（`webhook_delivery_test.go`，T10） | 95 | 2 | 0.04 | 0.04 | 0.04 / 0.06 |
| `TestWebhookPingIsOneAttemptThatCountsNothing`（`webhook_ping_test.go`，T12） | 98 | 2 | 1.67 | 1.06 | 1.06 / 1.03 |
| `TestWebhookDeliveriesGoThroughTheWebhookInstance`（`webhook_outbound_wiring_test.go`，T12） | 99 | 2 | 0.45 | 0.43 | 0.46 / 0.62 |
| `TestWebhookDeliveryPostsAWritesEventSignedAndLogsIt`（`webhook_delivery_test.go`，T10） | 99 | 2 | 0.40 | 0.43 | 0.56 / 0.53 |

`mid-` 的和：第 0 路 14 个 19.32 秒、第 1 路 12 个 9.37 秒、第 2 路 12 个 26.96 秒。另：`TestAllPeriodicJobsRun`（桶 51，第 1 路）5 → 7 行；`TestPermissionMatrix`（桶 46，第 1 路）多 36 格，按 P2b CI 里它最慢的墙钟 195.2 秒（3758 格，`t12-matrix-wall-pb`）摊得 1.87 秒。分支 CI 1 / 2 的 `-v` 之和：第 0 路 21.29 / 20.21 秒、第 1 路 10.01 / 10.87 秒、第 2 路 31.82 / 30.63 秒；`TestAllPeriodicJobsRun` 16.57 / 17.58 秒；`TestPermissionMatrix` Go 报 1.57 / 1.79 秒，墙钟 114.6 / 168.6 秒（`fx-matrix-wall`）。

**余量**（spec §2.16 的算法：P2b 的 CI 里 bootstrap 最快的样本 × 1.27–1.30，加新测试本机墙钟之和 × 1.30；go test 的期限 20 分钟、作业 25 分钟，八成即停下报告）：

- T12 当场重算（`t12-margin-2`）：第 0 路 349–357 秒（20 分钟的 29.1–29.7%），作业 864–883 秒（25 分钟的 57.6–58.8%）；第 1 路 812–831 秒（67.7–69.2%），作业 888–909 秒（59.2–60.6%）；第 2 路 661–676 秒（55.1–56.3%），作业 720–736 秒（48.0–49.1%）。预检的 73–80% 没有发生：第 1 路的增量本机只 14.23 秒。
- T13 再算（`t13-margin`，同一个脚本，T13 不加矩阵格）：第 0 路 354–362 秒（29.5–30.1%），作业 869–887 秒（58.0–59.2%）；第 1 路 825–843 秒（68.7–70.3%），作业 901–922 秒（60.1–61.4%）；第 2 路 665–680 秒（55.4–56.7%），作业 725–741 秒（48.3–49.4%）。以 T13 的 GREEN 里较大的墙钟作增量，第 0 路至多约 367 秒（30.6%）、第 1 路至多约 847 秒（70.6%）。三路都在八成（960 秒，作业 1200 秒）之下，不停、不报负责人。
- 以分支 CI 2 的实测再算（修复轮，`fx-margin-ci2`，`L/fx-margin-ci2.py` 读 `fx-ci-numbers` 从原件取的数）：bootstrap 第 0 路 312.320 秒（20 分钟的 26.0%）、作业 724 秒（25 分钟的 48.3%）；第 1 路 662.066 秒（55.2%）、719 秒（47.9%）；第 2 路 601.799 秒（50.1%）、666 秒（44.4%）。再乘 spec §2.16 的慢 runner 系数 1.27–1.30：第 0 路 397–406 秒（33.1–33.8%）、作业 919–941 秒（61.3–62.7%）；第 1 路 841–861 秒（70.1–71.7%）、913–935 秒（60.9–62.3%）；第 2 路 764–782 秒（63.7–65.2%）、846–866 秒（56.4–57.7%）。三路都在八成之下。第 2 路高过 T13 的预估（55.4–56.7%）：预估以 P2b 四次 CI 里最快的样本为底，分支 CI 2 是本段两次里慢的一次（第 2 路 520.902 → 601.799 秒，同一份代码，新测试的 `-v` 之和 31.82 → 30.63 秒），差在 runner。第 1 路仍是最重的一路（分支 CI 1 是 46.1%）。

## 7. 交给 P3–P8 与收尾

1. **给 P3a**：`cleanup.expire_logs` 在 `BS/expire_logs.go`，`audit` 的到期器照 webhook 的一份接进去、用 `audit.retention`（R16）。`PF/config/config.go` 恰 400 行（T3 收，PR:108）——P3a 加调用日志的配置之前须先拆。`BS/permission_matrix_webhook_test.go` 恰 400 行（PR:370），再加矩阵行须先拆；`permission_matrix_test.go` 仍 452 行、`permission_matrix_seeded_test.go` 仍 430 行（本段未动）。近 400 的：`MOD/project/module.go` 389 行（PR:304）、`MOD/issue/app/ports.go` 395 行、`WH/app/fakes_test.go` 397 行。去处：P3a 与之后动这些文件的段。
2. **给 P3b**：`webhooks:` 根 24 项与六个信封、出站项的 `apitest` 规则（R3）、跨文件 `$ref` 的布局（R2，`L/t2-payload-layout.md`）；`redocly lint`（recommended）在根加入之后只多 24 条 `operation-operationId`（`L/t6-lint-*`），交 P3b 的规则；文档页照它显示负载。
3. **给 P4**：两个新操作与 `webhook.delivery_disabled`、`webhook.limit_reached`（建到上限时页面的话）；ping 的 202 带投递 id，非所有者发起的 ping 在记录里看不到（R13），页面要说明；记录只列调用者是所有者的行；停用原因与连续失败数由投递写，P2b 的 PATCH 开即清零；R7 的结果（管理员所有者收得到私有项目的项目事件）若负责人改规则，页面的说明随之改。
4. **给 P7b（README）**：spec §5 的一条全部——总开关与恢复的次序（`webhook.delivery_enabled=false` 起、核对、再开）；验签的做法、测试向量、拒绝 `t` 与当前相差 5 分钟以上；`X-Nerve-Delivery` 去重、`changes` 与 `data.updated_at` 的次序规则；单进程的前提（R12）；至少一次与下面第 6 条的已知限制；`webhook.allow_cidrs` 放行的段等于让每个工作区管理员能向其中任何主机与端口 POST 并经记录接口读回状态、错误类与回答的前 4 KiB（M4 交接 M8-02 写“继续（P7b）”的就是这件）；`webhook_logs` 的增长（每次尝试一行，至多 64 KiB 加 4 KiB，留 30 天）；`webhook.retry_delays` 以环境变量写的格式；e2e 的 `verifyWebhookSignature` 作接收端的参考写法；各配置键的含义。
5. **给 P8**：写入基准与池的等待的数（§4.7）进发布前清单；差异清单与总体设计的同步（`v0-design.md:515-519` 的 Webhook 一段，`D:116` 的偏离）。
6. **已知限制，交 P2d**（re-106 I2 (e)、整审重要 1；负责人 2026-12-07 定由新的一段 P2d 把投递的调度重做成每个 Webhook 一条串行的链，§9 第 3 条、`D` §15 G；P7b 的 README 照 P2d 之后的样子写）：
   - **到期的积压拖住之后的投递**：取不到位的任务只能逐个取出、拒、snooze——River v0.47.0 同一队列按 `priority, scheduled_at, id` 取，两次取之间 `FetchCooldown` 100 毫秒，没有按键的公平，也没有批量改期的接口——之后排入的投递约等“到期积压 × 0.1 秒 ÷ 空 worker 数”。一个工作区、甚至一个接收端慢的 Webhook 的积压就够，工作区没到上限也一样；T15 的探针：270 个到期，另一工作区的投递 26.28 秒才到（§4.7）。积压过约 600–700（空 worker 每秒拒约 10 个、封顶的 snooze 平均约 66 秒）就回来得比拒得快，不再消退（审查的模型）。按工作区的在途位（`max(1, jobs.webhook_workers − 1)`）保住的是一个工位，不是那个工位干什么；worker 数设 1 时位也是 1，那一个 worker 可被一个工作区占住。
   - **系统事件被饿住**：nerve 自己的写排在优先级 4，取任务先按优先级，只要还有到期的优先级 1 的任务，所有工作区的系统事件（自动归档）一个也取不到。
   - **ping 两头都不受约束**：一次请求一个任务，停用着的 Webhook 也发（不受停用约束），成败都不计（不受计数约束），没有自己的限流，是最便宜的积压来源。
   - **自动停用在繁忙时封不住**：失败只在一个投递的最后一次尝试计，黑洞的位约每 10 秒才让出一次、让给先被取到的任务。修复轮的探针（test 配置、一个黑洞，§4.7）：每 60 秒一次写 260.1 秒停用；每 10 秒一次 660 秒内没有（连续失败只到 1，等着的 66 个）；每 2 秒一次 660 秒内连续失败一直 0、331 个任务一个也没结束；`river_job` 随写入线性增长，持续到运维出手。审查的模型（默认配置）：每秒一个投递 14 天之内不停用。
   - 这几条在单租户的部署上同样成立：一次批量操作（迭代转移、导入）加一个慢接收端就够，不需要恶意。不丢事件、不泄漏、不影响写入（§4.7 的 PATCH 数字），坏的是投递的时效与 `river_job` 的体积。
   - 每次写的扇出至多“外部事件数 × `webhook.max_per_workspace`”。
   - P2d 合入之前：认它看 `river_job` 里 `queue = 'webhook' AND state = 'available'` 的行数、按 `args->>'webhook_id'` 数；止住它停用那个 Webhook 或关总开关 `webhook.delivery_enabled`。P2d 的目标（负责人定）：忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用。
7. **整分支审查（`fable`）的清单**：`WH/adapter/postgres/store.go` 的 `Store` 说明只提 P2b 的两个端口（PR:234、331）；`BS/app.go:144` `newAppWithFactories` 的“六个次序”说明（PR:331）；T13 的 `appRenderer` 抄约 30 行接线，是否抽一个共用的构造（PR:447）；e2e `verifyWebhookSignature` 的常量时间比较（`t14-mut-plain-compare` 等价存活，spec §2.14、re-106 m16）；第 6 条的最后一项；T12 ② ③ 的时限（3 秒、1 秒）在 CI 上是否抖（PR:401）。整审的处置见 §9。
8. **v0 之后**（已在 `D:436` 的清单，本段不新增）：重投、多进程的在途上限、经代理的出站；每个工作区的 Webhook 数（P2b o10）本段以 `webhook.max_per_workspace` 定了（R23）。
9. **给 P3 之后动事件的段**（整审观察 5）：订阅者在查 Webhook 之前先映射（`WH/app/enqueue_deliveries.go:29-32`），一个没有规则的变化字段让那一类写在整个实例上失败（与工作区有没有 Webhook 无关，总开关关着除外）；导出的生产者由 `BS/webhook_rules_complete_test.go` 以反射守，未导出的（`sort_order`、提及、评论、关联、链接、附件）只靠 T12 的 23 种类型各写一次——在这些生产者里加字段的段，先在 `WH/domain/changes.go` 的 `rules` 里给它定规则（给值的字段以空串为无：可以清成空串的字段若定为给值，清空的那一侧会被省掉，限定复审观察 3），再加一格走到它的组合测试。
10. **给 P4 或 P8**（整审观察 3）：H5 (page) 一百张卡同时归档，CI 上每次约 136 毫秒，是 M7 页面既有的行为（逐个改、逐个读计数、整表重画）；值不值得查交 P4 或 P8。
11. **本机看黑洞 ③ 的红**（限定复审观察 1）：③ 的 `scheduled_at − attempted_at` 两头出自两只钟——`attempted_at` 是库的 `now()`，`scheduled_at` 是进程的 `time.Now()` 加 snooze 的间隔；CI 上库与进程同一只钟，本机的库在 Docker 的虚拟机里，本机库的钟比进程快 1 秒以上时 ③ 会误红，先看这一点。P2d 的 T8 删去 ③，本条随之只留记录。

## 8. 文档

- **T1**：P2b 阶段记录的状态行、`:8`、§3 的修复轮一条、§4.2 的三处、§4.5、§5 的作业表两行与出处、映像两条各一句、§8（P2c 的 T1 一条）、§9 的引言、第 2 条与第 3–8 条；P2b spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2b plan 的抬头（步骤不勾）；设计 `:451`、`:516`、`:517`（行内改，766 行不变）；`WH/domain/url.go` 的 `maxRawHostBytes` 的说明（只动注释）与契约 `WebhookURL` 的“第 3、4 个字节，按 UTF-8 计”（`make gen` 重生成 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go` 的类型说明与 `schema.gen.ts`）；`PF/outbound/admit.go` 的说明重排；本记录的骨架。数都由 `t1-pb-numbers` 从 P2b 的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pb-fin-boot`、`t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`），引的收据 `t1-pb-labels` 核过都在；与原件不符的一处：P2b 台账记的 main CI 最重是 e2e (1) 45.1%，原件是 web (1) 45.9%，`SRb` 照原件写。
- **T15（Step 1–2）**：9 个文件（plan 的名单 7 个，加 spec 与 re-106）：
  - 交接 6 行的“处理结果（M8/P2c）”：`HO8/M2-closeout.md:49`（§5，关闭）、`HO8/M3-closeout.md:16`（§1 的“事件”，本条关闭）、`HO8/M4-closeout.md:42`（M8-01，关闭）与 `:61`、`:68`（M8-02，继续 P7b）、`HO8/M5-closeout.md:64`（M5-M8-04，关闭）与 `:94`（M5-M8-06 的 `TestAllPeriodicJobsRun` 一条，关闭）。
  - `docs/v0/plane-diff.md`：二·按表加 `webhook_logs`（M8/P2c）一行（`:253`）；三·接口差异加“Webhook 的测试投递与投递记录（M8/P2c）”一行（`:288`）；四·行为差异的“Webhook 负载”一行改写为“Webhook 的投递与负载（M8/P2c）”（`:338`，原 `:336`）。Plane 一侧都照 `plane/apps/api/plane/` 的原文核过行号（`db/models/webhook.py`、`bgtasks/webhook_task.py`、`app/urls/webhook.py`、`app/views/webhook/base.py`、`api/serializers/user.py`、`settings/common.py`、`utils/url_security.py`）。
  - 设计（行内改，766 行不变）：`:128` 的三段照 R10 与 re-106 m6 改（渲染在事务①提交之后、模块的 `ReadTx` 里，记录归渲染时的所有者）；`:237` 的 `webhook_logs` 改为删除守卫的窄例外（§4.4）；`:517` 的 P2c 一行照进度改。
  - spec：§2.9 的 R7“被移出的成员”（`is_active` 挡，行的 `deleted_at` 与项目相同）、§2.11 的 `WebhookDeliveryPage{data, next_cursor}`、§2.12 的请求头加 `Connection`（行数 327 不变）；re-106 m11 的“修法”一格（`:74`）留原话、加 T15 的注。
  - 本记录：状态行、`:8`、§1–§8。数都取自收据与日志：基准由 `L/t15-bench-compare.py` 从四次的 `summary.json` 与样本重算；本机的三路由 `L/t15-shards.py` 逐个文件读；新测试的墙钟取 `t12-new-tests-json`、`t13-new-tests-json` 与 `mid-` 的 `-v`。
- **分支 CI 1 之后（主控）**：H5 (page) 的期限（`c20122e3`）是计划之外的一个 e2e 文件（`e2e/stories/collaboration/h5-notification-list-page.spec.ts` +3 行），`cp1-quick.sh` 的 e2e 范围 3 → 4（§5 的 H5 一条）；spec 的 R19 与 §2.16 的快核、设计 `:517` 随之补半句（修复轮）。
- **修复轮**（整审之后；改的文件、为什么与偏离）：
  - 代码与测试：`WH/domain/changes.go`、`changes_test.go`（次要 2）；契约 `api/modules/issue.yaml` 的一句说明与三份生成物（次要 2）；`BS/app.go`、`app_ports.go`、`webhook_render_parity_test.go`（观察 4 与次要 3 的“八个次序”）；`WH/adapter/postgres/store.go`、`WH/module.go`、`PF/outbound/client.go`、`BS/webhook_enqueue_test.go` 的注释（次要 3）；`BS/webhook_blackhole_test.go`、`webhook_payload_leaks_test.go`、`webhook_delivery_test.go`（观察 1、2，次要 1、4）。偏离：③ 不再有“另一个 Webhook 在时限之内送到”的上限（§3 的修复轮），spec §2.12 ③ 随重要 1 的话改实改成测试的样子；`wiring.wire` 是 bootstrap 里新的一个方法。
  - 文档（次要 4，审查逐条列的）：本记录 §1–§9 的回填与更正（§2 的格数与反例数，§3 的 T7，§4.1、§4.3–§4.8 的数，§6 的算法一词）；设计 `:517`（T15 的 Step 1–2 是写手做的、e2e 的 H5、进度）；spec `:176`（`Post` 关了压缩，没有 `Accept-Encoding`）、`:210` 与 R19（e2e 的 H5）、`:270`（`config.test.yaml:60`）；差异清单 `:253`（Plane 的 `event_type`、`request_method` 是限长的字段，记录的出处是 spec §2.10 第 6 步与 §2.11，每次真正发出的请求一行）与 `:338`（三处 Plane 的行号；拨号时被挡当次即计）；交接三句（`HO8/M5-closeout.md:65`、`HO8/M4-closeout.md:45`、`HO8/M3-closeout.md:16`，结论不变，话照测试断言的写）；`SRb` `:190`（58 → 64 格，同一种数法）与 `:441`（自引的 `:433`）。`webhook_delivery_test.go` 的允许集合去掉 `Accept-Encoding`（`6306f0a0`）。H5 的数写在 §5，提交说明改不了。

## 9. 审查与集成

整分支审查、修复轮与负责人的裁定（第 1–3 条）在本段写；限定复审、终检与最终分支 CI（第 4、5 条）照主控的 Ruling（`PR` 末尾“限定复审”一行）与合并、main CI、归档（第 6–8 条）一起由 P2d 的 T1 回填。

1. **整分支审查**（`fable`，只读，2026-12-07；范围 `d1db1682..c20122e3`，22 个提交、205 个文件，`--minimal` +21164 −345）：**修正后可合并**，严重 0、重要 1、次要 4、观察 5。原文在台账的 `review-whole-branch.md`。
   - 重要 1：取不到位的投递逐个取出、拒、snooze——River v0.47.0 同一队列严格按（优先级、到期时刻、id）取，两次取之间至少 100 毫秒；一处到期的积压（一个工作区占满位，或一个接收端慢的 Webhook）把之后排入的投递拖在后面，等待约“到期积压 × 0.1 秒 ÷ 空 worker 数”，积压过约 600–700 不再消退，系统事件（优先级 4）在此期间取不到；ping 不受停用约束；自动停用在繁忙时封不住（审查的模型，探针见 §4.7）。没有小的修法（取不到位只能逐个放回）。处置：主控定为架构一级，停下报负责人（A 照实记录、B 等位的上限、C 每个 Webhook 一条串行的队列）；话的改实（`WH/app/limiter.go:8-14`、spec R12 与 §2.12 ②、设计 `:127`、`:131`、本记录 §7 第 6 条、差异清单在途上限的半句、② ③ 的测试说明）负责人裁定之后改（第 3 条）；(c) 的探针本轮做了。
   - 次要 1：变异证据的缺口（T10 的六个跑在 T11 改写之前的字节上、`t5-mut-retry-bound` 只走到下界、`t11-mut-owner-filter` 没对 S2 跑、邮箱没有正对照与变异）→ 修复轮补（第 2 条）。整审次要 1 另记的三项（8 个变异的守卫测试在变异之后、提交之前改过而没有重跑，`t13-mut-credential` 分不出两种红，集成一级“没有签名地址”的断言没有在变异里红过）不补，照整审原文留存。
   - 次要 2：契约里两句与实际不符（`WebhookChange` 的“无的一侧省掉”对工作项的日期不成立；`IssueIntake.duplicate_to_id` 与 `WebhookIssue.intake` 两句相反）→ 修复轮改。
   - 次要 3：四处过时的注释与一处测试说明 → 修复轮改。次要 4：文档的二十来处事实与 H5 的数 → 修复轮改（§8）。
   - 观察 1（③ 的 1 秒靠窗口）、2（① 池的一半测不出一条连接）、4（`appRenderer` 抄接线）→ 修复轮改；观察 3（H5 的 60 秒）：主控已以大白话告知负责人，归档的慢交 P4 或 P8（§7 第 10 条）；观察 5（映射出错即回滚写）→ §7 第 9 条。
   - 核过而没有问题的（原文 §3）：出站、签名（测试向量以 python 独立重算）、可见性的次序、记录只给渲染时的所有者、锁序、`00056` 与删除、队列与配置、契约与 HTTP；123 个计划内的变异都有收据、红在所守性质的测试上；各 Ruling 站得住。
   - 主控（PR:504）：见上；修复轮先做与负责人答复无关的各项。门禁：检查点 1 已在同一 HEAD `c20122e3` 全合（§5），即审查的门禁。
2. **修复轮**（实现者，起点 `c20122e3`；代码五个提交，加文档提交 `98ad2d59`；没有推送）：
   - 次要 2（`2df2e3d4`、`75637955`）：`WH/domain/changes.go` 的 `fields()` 给值的一条经 `some` 把 nil 与空串都当作无、省掉，三类资源一致，`WebhookChange` 那句从此成立；`changes_test.go` 的工作项一格先 RED（`fx-red-changes`）再 GREEN（`fx-domain`，171 个 PASS），组合测试照绿（`fx-boot-changes`）。`IssueIntake.duplicate_to_id` 改为“读接口对看不到它的调用者置空；Webhook 的负载给存着的 id”，`make gen`（`fx-gen`）、`fx-apitest`、`fx-contract`，提交之后 `fx-gen-check`。
   - 观察 4 与次要 3（`e5cdb276`）：`BS/app_ports.go` 的 `wiring.wire` 依次 `provide`、`dispatchEvents`、`share`、`modules`，`newAppWithFactories` 与 `appRenderer` 各一行（读者 8 → 4，都在 `wire` 里）；`BS/app.go` 的说明成八个次序（补 planning 在 issue 之后、webhook 在三者之后）。
   - 次要 3（`e4785022`，只动注释）：`Store`、`Deps.Workspaces`、`parseTarget`、`deliverJobs`。
   - 观察 1、2，次要 1、4 的测试（`6306f0a0`）：③ 以 `river_job` 的时刻判退避（本机 197 个等着的、最少推后 6.012 秒）；① 池的一半写明守的是“没被占满”；邮箱的正对照；`sentHeaders` 去掉 `Accept-Encoding`。
   - 变异 15 个都红、`restored=yes`（§4.8 的修复轮一段）；自动停用的探针三种节奏（§4.7）；本记录、设计、spec、差异清单、交接三句与 `SRb` 两处（§8）。
   - 检查（台账，标签都以 `fx-` 起头）：`fx-red-changes` exit 1 是 RED；`fx-unit` exit 1 是 Go reaper 的已知签名（“invalid port”，没先等 testcontainers 归零），等过之后 `fx-unit-2` exit 0；`fx-h5-history` exit 1 是脚本把文件当成了目录，改后 `-2`；其余都 exit 0：`fx-domain`、`fx-gen`（生成器，`inputs_unchanged` 为假）、`fx-apitest`、`fx-contract`、`fx-lint-go-1`、`fx-boot-changes`、`fx-gen-check`、`fx-blackhole`、`fx-boot-tests`、`fx-lint-go-2`、`fx-archtest`、15 个 `fx-mut-*`（都红，即 exit 1、`restored=yes`）、`fx-probe-60s`、`-10s`、`-2s`、`fx-ci-numbers`、`fx-h5-numbers`、`fx-cp1-shards`、`fx-margin-ci2`、`fx-matrix-wall`、`fx-scan`；文档提交之前的 `fx-lint-go-3`、`fx-doc-links`、`fx-keywords`、`fx-diff-check`、`fx-lint-web`。其中十张 GREEN 收据的 HEAD 在各自的提交之前（`fx-domain`、`fx-apitest`、`fx-contract`、`fx-lint-go-1`、`fx-boot-changes` 是 `c20122e3`，`fx-blackhole`、`fx-boot-tests`、`fx-lint-go-2`、`fx-archtest`、`fx-unit-2` 是 `75637955`），改动未提交时跑，之后原样提交（限定复审观察 2）；已提交的字节上另有 `fx-gen-check`（`75637955`）、15 个变异与 `fx-scan`（`6306f0a0`）。
3. **负责人的裁定与重要 1 的话改实**（2026-12-07）：负责人定由新的一段 P2d 把投递的调度重做成每个 Webhook 一条串行的链——忙的或坏了的 Webhook 只拖它自己，别的工作区至多等几秒，死了的接收端按经过的时间停用，不再按“连续 10 个用尽”；P2c 照审查的 A 记为已知限制，修复轮之后合并（设计 §15 G）。话的改实（实现者，照主控告知的措辞，`28f4d190`，6 个文件 +35 −24；检查 `fx-doc-links-f7`、`fx-keywords-f7`、`fx-diff-check-f7`、`fx-vet-f7` 都 exit 0、HEAD `98ad2d59`，改动未提交时跑、之后原样提交）：`WH/app/limiter.go` 的说明；spec R12 与 §2.12 ②③（③ 改成测试的样子）；设计 `:127`、`:131`、`:517` 与 §15 G（G 占了 F 与附录 A 之间的空行，766 行不变）；本记录 §7 第 6 条（改为交 P2d）；差异清单在途上限的半句；`BS/webhook_blackhole_test.go` ② ③ 的说明各一句（没有覆盖大批新到期的积压）。P2d 自己的设计（设计 §12、§14 的行与新的调度一节）由 P2d 的起草写。
4. **限定复审**（没有参与修复轮的 `fable`，只读，2026-12-07；范围 `c20122e3..28f4d190`，7 个提交、25 个文件 +295 −164（`--minimal`，P2d 的 `t1-merge-facts`））：**可合并**，严重 0、重要 0、次要 2、观察 4。原文在台账的 `review-limited.md`。
   - 次要 1：F7 漏了三处——spec `:202`、`:300` 仍写“几个工作区合起来仍可占满工位”，与改实后的 R12 相抵；差异清单 `:338` 写成“v0 的已知限制”（负责人定的是 P2d 在发布之前重做，没有选整审的 A）。次要 2：本记录五处小事实（`:96` 的“由主控回填”已回填；`:190` 的“÷ 10.3”与“一个也不结束”只对每 2 秒一档成立；`:349` 没有记整审次要 1 另记的三项；“本记录所在的提交”指两个提交；`:147` 的行号已过时）。
   - 观察 1：黑洞 ③ 比的是两只钟，CI 上是同一只，本机库的钟快 1 秒以上才误红（§7 第 11 条）。观察 2：修复轮的十张 GREEN 收据 HEAD 在各自的提交之前（第 2 条）。观察 3：`some()` 对所有给值的字段生效，以后加以空串为合法值的字段要想到（§7 第 9 条）。观察 4：`BS/app.go` 的 `wiring` 里 `hooks` 与 `proj` 两个字段的次序与 `modules()` 差一位（旧的）。
   - 核过而没有问题的（原文 §3）：F2 没有误省合法的空值（23 个给值的字段逐个对着校验读过）；`wiring.wire` 不改次序与清理；黑洞 ③ 的新断言守得住退避、在 CI 上不靠会漂的量；15 个变异的旧串是今天的代码、红在所守的性质上；F7 与重要 1 的数与原件对得上，交给 P2d 的条目齐；§5、§6 从原件重算相符；没有越出 Ruling 的改动。
   - 主控（`PR` 末尾“限定复审”一行）：照先例限定复审之后本分支不再加提交，合并的 HEAD 即终检与最终分支 CI 的 HEAD `28f4d190`；次要 1–2、观察 2–4 与本节第 4–8 条交 P2d 的 T1，观察 1 记 §7。P2d 的 T1 做了（2026-12-07，P2d spec §2.1）：次要 1 改 spec `:202`、`:300` 与差异清单 `:338`；次要 2 的五处改在本记录（`:37`、`:39`、`:96`、`:147`、`:190`、第 1–3 条）；观察 2、3 各半句（第 2 条、§7 第 9 条），观察 1 记 §7 第 11 条；观察 4 是 P2d 的 `010858fb`（两个字段换位）。
5. **终检与最终分支 CI**：终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `28f4d190` 全合（2026-12-07T07:25:20Z 起，与限定复审并行；`L/pages.txt` 为空，只跑门禁）：13 张收据都 exit 0、`inputs_unchanged`、HEAD `28f4d190`，各项的秒数见 §5 的“修复轮之后”一行；bootstrap 263.006 / 445.479 / 494.401 秒（台账先误写的 501.223 是检查点 1 第 2 路的数，已更正）；`fin-build-e2e` 608 passed（4.8 分钟）。最终分支 CI 47771573242 @ `28f4d190` attempt 1 全绿（`cifin-fetch`，原件 `L/ci-fin/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 652、(1) 601、(2) 595 秒，web (1) 462、(2) 633，e2e (1) 848、(2) 862；占各自期限依次 43.5%、40.1%、39.7%，30.8%、42.2%，40.4%、41.0%，最重的是 server (0)，都在八成之下；三路的“中的 n 个”217 + 292 + 336 = 845、4 个 CPU，名单 cksum 同 §5 的核，顶层 213 过 4 跳、291 过 1 跳、332 过 4 跳，七个作业的日志都没有 `--- FAIL`；bootstrap 297.850 / 552.574 / 545.652 秒（第 1 路占 1200 秒的 46.0%）；web (1) 332 个文件 / 3816 条，web (2) 331 / 3482 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，web (2) 的四步 skipped；lint 的档案缓存命中（核对、解出两行，没有下载）；e2e 两片 308 passed（12.2 分钟）、305 passed（12.4 分钟）。数由 P2d 的 `t1-pc-numbers` 从收据、日志与 `jobs.json` 读出（bootstrap 以作业号对名字、逐个日志读），`summary.txt` 以 `L/ci-summary.py` 重算逐字节相同（`t1-ci-summary-fin`）。
6. **合并**：主目录 main 上 `git merge --no-ff`（`merge(M8/P2): 合入 P2c Webhook 的投递`）= `40e67537`（`40e675376a67966f876303b6b848e967f917fc56`，父 `d1db1682`、`28f4d190`，树与 `28f4d190` 相同 `8c1daa93…`，P2d 的 `t1-merge-facts`）；分支 `d1db1682..28f4d190` 共 29 个提交、207 个文件 +21322 −372（`--minimal`，同一张收据）；推送之后 `ls-remote` 核过（`PR` 末尾“合并”一行）；P2d 的 T1 时 `origin/main` 是 `40e67537`。
7. **main CI** 47775870642 @ `40e67537` attempt 1 全绿（`cimain-fetch`，原件 `L/ci-main/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 651、(1) 817、(2) 587 秒，web (1) 677、(2) 352，e2e (1) 1165、(2) 1191；占各自期限依次 43.4%、54.5%、39.1%，45.1%、23.5%，55.5%、56.7%，最重的是 e2e (2)，都在八成之下；三路 845、顶层同第 5 条、七个作业的日志都没有 `--- FAIL`；bootstrap 289.159 / 753.953 / 528.083 秒（第 1 路占 1200 秒的 62.8%，本段各次 CI 里最高，P2d 以它为估余量的样本）；web 332 / 3816 与 331 / 3482；lint 的档案缓存命中；e2e 两片 308 passed（17.2 分钟）、305 passed（17.5 分钟）。与最终分支 CI 同树（第 6 条），差的只能是 runner：server (1) 的 Test 575 → 787（1.37）、bootstrap 552.574 → 753.953（1.36），server (2) 569 → 550、545.652 → 528.083（0.97），web (1) Unit 349 → 526（1.51），web (2) Unit 609 → 334（0.55），e2e 的 E2E 734 → 1036、748 → 1051（都 1.41），两个方向都有，树相同已排除代码。数由 `t1-pc-numbers` 与 `t1-ci-summary-main` 读出。P2c 完成。
8. **归档**：`archive.py create` 到 `.superpowers/sdd/M8-P2c-integration-20261207`（清单的 `head` 是 `28f4d190`、成员 8094、`source_unchanged`）；P2c 的 worktree 与本地分支已删（P2d 的 `t1-merge-facts`：`git worktree list` 里没有 P2c 的，本地与远端跟踪的 `codex/m8-p2c` 都没有）。P2d 的 T1 再 `verify` 一次（`t1-pc-verify`）：6769 个文件、8094 个成员、没有清单之外的路径。
