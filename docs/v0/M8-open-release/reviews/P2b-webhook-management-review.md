# M8 / P2b：Webhook 的管理（阶段记录）

> 状态：已完成（2026-12-06）。合并 `d1db1682`（`--no-ff`），main CI 47646342444 attempt 1 全绿；12 个 Task，照 plan，不拆（T6 另有主控追加的 T6b）。T1 已回填 P2a 的文档（P2a 阶段记录的状态行、`:8`、§3 的 T5 与 T7 各一处、§5 的最终分支 CI 与 main CI 两行、§7 第 9 条的半句、§8、§9 的引言与第 3–8 条，`triage_intake.go:61` 的引文写明 M7，P2a spec 的 §4、P2a plan 的抬头，设计 §14 的 P2a 一行），设计 `:450`、`:516` 照 spec §2.1 行内改，建本记录的骨架；phase 不改（P2a–P2c 共用 `M8/P2`）；默认套件此时 605 条、199 个文件（`t1-default-list`）。T2–T11 做完：`webhooks:` 根的试验（T2，主控定 P2c 只在根里写）；出站的固定拒绝表、`ExactLocal` 与 `Admit`（T3），`webhook.allow_cidrs`（T4），封存器（T5），领域与严格的 RFC 3986（T6、T6b），表、清理与删除图（T7），六个用例（T8），存储（T9），契约、HTTP、接线、矩阵 9 行 54 格与 e2e 的夹具（T10），组合测试九个（T11）；检查点 0 与 T10 之后的本机三路全合；分支 CI 1（47631249741 @ `2206920f`）全绿。T12 的 Step 1（`93f86398`）写了差异清单三、四各一行、本记录的 §1–§8、设计 `:256` 与 `:516`、P2a 记录遗留的 SHA；检查点 1 与分支 CI 2（47635527279 @ `93f86398`）全合（§5）。整分支审查（`fable`）修正后可合并（严重 0、重要 1、次要 3、观察 6）；修复轮照主控的裁定改完（四个代码提交与修复轮的文档提交，§9 第 2 条）；限定复审可合并（修复轮之内严重 0、重要 0、次要 1、观察 2，另范围外的既有问题 1 条交 P2c 的 T1），本分支不再加提交；终检 `final.sh fin` @ `d92d4d80` 与最终分支 CI 47643325470 全过（§9）。§9 的第 3–8 条、§5 的最终分支 CI 与 main CI 两行与限定复审交来的几处由 P2c 的 T1 回填（2026-12-06）。
>
> - **文档**：[P2b spec](../specs/P2b-webhook-management.md)、[P2b plan](../plans/P2b-webhook-management.md)，预检 [re-105](../../../reviews/re-105-M8P2b预检.md)（修正后可执行；重要 5 条、次要 13 条照主控的裁定改入，观察择廉者改，逐条见 re-105 §6）。
> - **基线与分支**：基线 main `43e2f6c1`（P2a 的合并，`43e2f6c11da50e2b29a5b35dd7e147ade1e7691f`，父 `4cb84640`、`2faee4f0`，树与分支头 `2faee4f0` 相同；main CI 47592263330 attempt 1 全绿），分支 `codex/m8-p2b`；spec 与 plan 的提交 `70a32f07`、`56be979b`（re-105 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2b-webhook-management/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T11 只写台账；T12（主控，Step 1 交写手）照台账写 §1–§8，检查点 0、T10 之后的本机三路写 §5，分支 CI 1、检查点 1 与分支 CI 2 由主控回填 §5；整分支审查与修复轮写 §9 的第 1、2 条；限定复审、终检与最终分支 CI（第 3–5 条，主控 `PR:515` 交来）与合并之后的几项（合并、main CI、归档，第 6–8 条）、§5 的最终分支 CI 与 main CI 两行由 P2c 的 T1 回填（同 P2a 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRb` = P1b 阶段记录（[P1b-ci-structure-review.md](P1b-ci-structure-review.md)，P2a spec 的叫法），§6、§7 引它的 §6.1。

## 1. 方法与范围

照 `D:450` 与 spec §1：建 `webhook` 模块的管理一半——`webhooks` 表与运行角色的授权、六个管理接口、identity 的封存器与换密钥、`secret_available`、地址的规则与规范化、`outbound` 的固定拒绝表与 Webhook 实例的本机规则、配置 `webhook.allow_cidrs`、所有者与接管、权限矩阵、删工作区的连带与 60 天清理；第一个技术 Task（T2）在台账的契约副本上试 `webhooks:` 根。纯规则、存储与用例的测试先行（T3–T9 先 RED，再改，再 GREEN）；契约与接线（T10）以未接线的一次运行为 RED；组合测试（T11）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 605 条不变。

- **范围**（spec §1，`D:450`）：交接 0 行（附录 A 去处为 P2b 的，`D:430`）；另 T1 回填 P2a 留下的文档（§8）。
- **改了什么**：
  - 出站（T3，`PF/outbound`）：固定拒绝表八项（`fixed_deny.go`；修复轮加第九项 `::ffff:0:0:0/96`）在两个实例里都先于白名单查、嵌入的地址也查，与它重叠的白名单前缀让 `New` 失败；`Options.ExactLocal` 让 Webhook 的实例把接口地址、`127.0.0.0/8`、`::1`、`0.0.0.0/8`、`::` 只认白名单里恰好的 `/32`、`/128`；`(*Client).Admit` 解析、查每个候选、不拨号，解析不出答新的 `ErrUnresolvable`（5 秒上限）；修复轮起解析器答的 IPv4 映射地址先解开再判、再拨（`lookupHost`，§9）。
  - 配置（T4）：`webhook.allow_cidrs`，任何 profile 可设（dev、prod 空，test `[127.0.0.1/32]`），逐项四条校验，日志值多一组。
  - 封存器（T5）：`identity/adapter/signing/sealer.go` 与 `Keys.Sealer(purpose)` 的门面（`Seal`、`Open`、`KeyID`）。
  - `webhook` 模块（T6–T10）：domain（`webhook.read`、`webhook.write` 两个动作，四个码加 `workspace.not_found`，`NormalizeURL`（修复轮起原样超过 1024 字节的主机名在 IDNA 之前即拒），`Secret`，`Apply`、`Regenerated` 的接管与状态）；`adapter/idna`（`golang.org/x/net/idna` 的 `Lookup`，再查空标签与 DNS 长度）；`adapter/postgres`（读三条、写四条、清理一页、删工作区的一条 UPDATE）；app（六个用例、删工作区的订阅者 `webhook_forget_deleted_workspace`）；`adapter/http` 与契约 `api/modules/webhook.yaml`。`access` 的规则表两行只许 `RoleAdmin`。
  - 表（T7）：`00055_webhook_webhooks.sql`；`deploy/runtime-grants.sql` 一行；`server/sqlc.yaml` 一项；清理的模块次序在 navigation 之后加 webhook。
  - bootstrap（T7、T10）：订阅者 13 → 14；`newWebhookOutbound`（与链接预览的实例共用 `outboundClient`，各以自己的键名包错）；`webhook_ports.go`（工作区的端口转给 workspace 的目录、封存器以 id 的 16 字节作附加数据、`Admit` 的两个错映射为领域的错）；封存器在 `invitationMAC` 之后取。
  - `web/`（T10）：三个文案文件各加四个码，`schema.gen.ts` 重生成；`e2e/`（T10）：新 `fixtures/webhook.ts`，`furnishWorkspace` 与 W3（API）自己的 `furnish` 各建一个 Webhook。
- **不做**（spec §1）：投递的一切、`webhook_logs`、ping、`outbound` 的 POST、队列与 P2c 的配置键（P2c）；契约的 `webhooks:` 根与负载形状（P2c，照 §4.1）；文档页（P3b）；网页（P4）；README（P7b）；CI 的预算、期限与作业结构；矩阵两个文件的拆分（P3a）。`43e2f6c1..2206920f` 在 `server/`、`api/`、`web/`、`e2e/`、`deploy/`、`docs/` 之外一个文件没改（`.github`、`Makefile`、`turbo.json`、`tools/` 都 0）。
- **做法**：
  1. T3–T9 测试先行：新测试先 RED（没有这个函数、类型、表或规则行），再改，再 GREEN；T10 的 RED 是契约与矩阵的行在接线之前（`t10-red-http`、`t10-red-matrix`）；T11 的测试一写就过，以变异为证。
  2. 每个守卫至少一个能让它失败的变异，经 `L/mutate.py`（旧串先核恰一次，跑完 `restored=yes`）；179 个算数的变异都被杀（§4.7）。编译不过的变异作废、日志留着，以 `-2` 的同义写法重做；改了测试或说明之后在定稿的字节上以 `-2`、`-3` 重跑（T6 的 47 个与 T8 的 22 个除外：跑在定稿之前的字节上——只差测试里的一个转义与两处说明——没有重跑，见 §4.7）。修复轮另 7 个（§4.7、§9）。
  3. 旧测试的扫查：T3–T11 各按领域扫 bootstrap 的旧测试（`t<N>-scan`）；T10 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）。
  4. 每次检查经 `L/run-check.py` 留收据（exit、秒数、HEAD、`inputs_unchanged`）。探针放台账（`L/probes/`），拷进 worktree 跑、跑完删；每次提交之后 `t<N>-head-no-probe`（或 `-2`）核 `server`、`web`、`e2e`、`api`、`tools` 里没有 `zz_probe`。
  5. 逐 Task 的审查由主控读每个 Task 的收据与 diff（P1a–P2a 的先例）；整分支的 `fable` 审查在 §9。
- **测试的数**：默认套件 605 条不变（`t1-default-list`、`cp0-build-e2e`）。bootstrap 的顶层测试 794 → 807，多 13 个（T10 4、T11 9）、少 0 个（`t11-go-list` 对 `t2-go-list`，§6）。权限矩阵 `--- PASS: TestPermissionMatrix/` 3704 → 3758（`t2-matrix` → `t10-matrix`，恰 +54）。`PF/outbound` 的名字 348 → 635（`t3-outbound-compare-2`），修复轮 668（`fx-outbound-compare`），`PF/config` 与 `configs` 330 → 431（`t4-config-compare`），都只多不少。新的 `webhook` 模块五个包 258 个 PASS（`t10-http`；修复轮 261，`fx-domain`）。订阅者 13 → 14，`deleted_at` 的业务表 37 → 38，迁移 54 → 55。
- **Task 数**：12 个，照 plan，不拆；T6 另有主控追加的 T6b（一个提交，`PR:269-286`），不另算 Task。文件数：T7 35（plan 34，主控准 `BS/purge_scale_test.go`，`PR:312`）、T8 17（plan 16，`domain/errors.go`，`PR:340`、`:363`）、T9 5（plan 6，sqlc 没改写 `gen/models.go`，`PR:387`）、T10 29（W3 不拆），别的同 plan。
- **规模**：13 个提交（`70a32f07`..`2206920f`，含 spec、plan 与预检的修正、T1），128 个文件 +11515 −135（`git diff --shortstat --no-renames 43e2f6c1..2206920f`）。其中 T3–T11 的 10 个提交 119 个文件 +10647 −103：`server/` 107 个 +9440 −88（测试 50 个 +5555 −59，生成物与 oapi-codegen 的配置 8 个 +1575，其余 49 个 +2310 −29），`api/` 3 个 +798（`api/dist/openapi.yaml` 占 +351），`web/` 4 个 +351（`schema.gen.ts` 占 +339），`e2e/` 3 个 +56 −15，`deploy/` 1 个 +1，`docs/` 1 个 +1（T7 的差异清单一行）。本段的这个文档提交（T12）不计在内。

| Task | 提交 | 文件（行） | 要点 |
|---|---|---|---|
| 起草与预检 | `70a32f07`、`56be979b` | 3（+533 −1）、4（+327 −104） | spec 与 plan；预检 re-105 与修正（12 个 Task；T6 14、T7 34、T10 29、T11 7 个文件） |
| T1 | `5f0828b9` | 6（+112 −31） | P2a 的回填；设计 `:450`、`:515`、`:516`；本记录的骨架 |
| T2 | 无 | — | `webhooks:` 根的试验（五个工具、只放根、两种退路，`L/t2-webhooks-root.md`）；基线：794 个顶层名、矩阵 3704、清理三项、出站 18 个与配置 33 个顶层、订阅者 13 个（`L/t2-*`） |
| 检查点 0（主控） | — | — | `gates.sh cp0` @ `5f0828b9`，九张收据全 0（§5） |
| T3 | `8dc598e1` | 9（+640 −9） | 固定拒绝表八项、重叠即构造失败、`ExactLocal`、`Admit`、`ErrUnresolvable`；`zone_is_never_allowed` 的白名单 `::/0` → `2000::/3` |
| T4 | `48891f71` | 6（+175 −3） | `webhook.allow_cidrs` 的四条校验、三个 profile 的值、日志的一组 |
| T5 | `a7e71e49` | 4（+487 −23） | 封存器：AES-256-GCM、HKDF 按 purpose、id 作附加数据、版本字节、指纹；`Keys.Sealer` 的门面 |
| T6 | `50b8d719`；T6b `2f3e008c` | 14（+849）；2（+68 −16） | 动作与规则表、四个码、`NormalizeURL`、IDNA 的适配器、`nrv_whs_` 密钥、`Apply` 与 `Regenerated`；T6b：路径与查询串只收严格的 RFC 3986 |
| T7 | `37f2ac81` | 35（+1039 −35） | `00055` 与它的测试、授权、sqlc；存储的骨架、清理一页、删工作区的订阅者；清理目录与迁移的数 38、55；`TestPurgeScale` 的零行表名单加 `webhooks`（主控准） |
| T8 | `581efb1d` | 17（+1968） | 六个用例：先判定、再查地址、事务外 `Admit`、锁下再判定；`Store` 的两个写各只写列明的列；`View` 没有密钥 |
| T9 | `26fcb269` | 5（+941 −1） | 七条查询只管未删的行；读不选密文，改不碰密文与指纹，换密钥不碰地址与开关；地址重复映射为 `webhook.url_taken` |
| T10 | `4959d5c4` | 29（+3582 −34） | 契约六个操作与生成物、HTTP、接线（Webhook 的出站实例与封存器）、矩阵 9 行 54 格、四个码的文案、e2e 的两处 `furnish` |
| 本机三路（主控） | — | — | `mid-test-shard0`–`2` @ `4959d5c4`，三张收据全 0（§5）；之前清掉 P1a 留下的 20 个孤儿进程（§3） |
| T11 | `2206920f` | 7（+916） | 组合测试九个：K1、接管、K9 的建与改、链接预览的接线、换签名密钥、锁序、60 天清理 |
| 分支 CI 1（主控） | — | — | 推送 `2206920f`（2026-12-06T09:05:27Z，`PR:459`）；47631249741 attempt 1，七个作业全绿（§5） |
| T12（主控，Step 1 交写手） | `93f86398` | 4（+350 −26） | 差异清单三、四各一行；本记录 §1–§8；设计 `:256`、`:516`；P2a 记录 §1 与 §9 第 2 条的修复轮文档提交 |
| 检查点 1、分支 CI 2（主控） | — | — | `final.sh cp1` 与快核四项 @ `93f86398`，13 张收据全 0；分支 CI 2 47635527279 attempt 1，七个作业全绿（§5） |
| 整分支审查（`fable`，只读） | — | — | @ `93f86398`：修正后可合并，严重 0、重要 1、次要 3、观察 6（`L/review-whole-branch.md`，§9 第 1 条） |
| 修复轮（主控裁定，实现者） | `9c0c4a16`、`f7a31cf2`、`ca39d7e0`、`6aedcf29`，加修复轮的文档提交 | 2（+42 −1）、5（+119 −7）、6（+24 −15）、2（+5 −16），文档 | 主机名在 IDNA 之前封长度；解析器答的映射地址解开再判、再拨；固定表第九项；三处说明与契约；`hookAnswer`；本记录与设计、spec、差异清单（§3 的修复轮、§9 第 2 条） |

## 2. 设计条目 → Task

spec §1 的表：`D:450` 的条目 → 本段的做法、Task、提交与验证。交接行 0 行（附录 A 去处为 P2b 的，`D:430`）。

| 设计的条目（`D:450`） | 本段的做法 | Task | 提交 | 验证 |
|---|---|---|---|---|
| 第一个 Task 试 `webhooks:` 根 | 在 `L/probes/webhooks-root/` 的契约副本上试五个工具与六处别的读者；spec 的写法 oapi-codegen 不过，只放根五项都过；主控定 P2c 只在根里写（§3 的 T2） | T2 | 无 | §4.1；结论交 P2c、P3b（§7） |
| 表 | `00055`：19 列、6 个 CHECK、5 个索引；运行角色的授权；sqlc 一项 | T7 | `37f2ac81` | `t7-migrations`（202 PASS，含 `TestWebhooksSchema`、名字、迁移 55）；`TestTheGrantsFileCoversEveryRelationAndFunction`；§4.4 |
| 管理接口 | 六个操作：列、建、取、改、删、换密钥；四个模块码；用例的次序与锁；`Store` 的两个写 | T8–T10 | `581efb1d`、`26fcb269`、`4959d5c4` | 用例与存储的单测、契约与路由的守卫、`apitest.Main`；K1 的组合测试（T11）；§4.5、§4.6 |
| 封存器与换密钥、`secret_available` | identity 的 `Sealer`（`Seal`、`Open`、`KeyID`），用例的 `newSecret` 与 `Regenerated`，回答的 `secret_available` 以指纹比 | T5、T8、T10 | `a7e71e49`、`581efb1d`、`4959d5c4` | 封存器 13 个变异；库里的密文以同一把密钥、这一行的 id 解得开，另一行的 id 解不开（T11）；换签名密钥之后 false、换密钥之后 true（T11）；§4.3 |
| 地址的规则、规范化、固定拒绝表与 `allow_cidrs` | `PF/outbound` 的固定表、`ExactLocal`、`Admit`；`webhook.allow_cidrs`；`NormalizeURL` 与 IDNA；严格的 RFC 3986 | T3、T4、T6、T6b、T10 | `8dc598e1`、`48891f71`、`50b8d719`、`2f3e008c`、`4959d5c4` | K9 的建与改（T11 的地址两个测试）；各自的变异；§4.2 |
| 所有者与接管 | 真改动与换密钥即接管，空改与删除不接管，接管不清停用原因 | T6、T8 | `50b8d719`、`581efb1d` | 接管的负例与变异（T6、T8、T11）；§4.6 |
| 权限矩阵 | `webhook.read`、`webhook.write` 只许工作区管理员；矩阵 9 行用工作区的列，`write: true` 加 `prepare` | T6、T10 | `50b8d719`、`4959d5c4` | 规则表的单测；矩阵 3704 → 3758；§4.5 |
| 删除图与 60 天清理 | 删工作区的订阅者在删除的事务里一条 UPDATE 软删；`PF/purge` 一步；两处 37 → 38 | T7、T11 | `37f2ac81`、`2206920f` | 删除守卫与两个回滚、清理目录、`TestPurgeScale`、清理守卫与演练，与 T2 并列；K8 的管理一半（T11）；§4.4 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，后者标“主控”，括号里是台账的行（`PR:`）。与 spec、plan 的出入逐个写在所在的 Task 下；spec、plan 是计划原文，不改。

- **起草与预检**（主控）：
  - 起草的裁定 R1–R17 写进 spec §3（`PR:35`）；起草者照先例加的两项：T1 把最终分支 CI 与 main CI 两行加进 `SRa` §5，把 P2a 的 spec 状态行、§4 与 plan 的抬头改为已完成（`PR:36`）。
  - 预检 re-105 的处置（`PR:42-43`）：I1 → T10 一并改 W3（API）的 `furnish`，净行数不增、做不到先拆；I2 → `policy_test.go:30-34` 列进 T3 的同改名单，白名单改为不与固定表重叠的；I3 → 存的地址只含 ASCII，主机经 IDNA，路径与查询里原样的非 ASCII 一律 422，按规范化之后的字节计长，加最长多字节的负例；I4 → PATCH 只写列明的列，PATCH 前后密文与指纹逐字节不变，有变异；I5 → 接线一级的守卫：配置了 `webhook.allow_cidrs` 时链接预览仍拒那一段，“把 Webhook 的客户端交给 `share`”的变异必红；m1 与 o9 → 固定表加 GCP `fd20:ce::254`、AWS `fd00:ec2::23` 与 `::/96`，设计 `D:148` 同改；m3 → R5 照写，主控在汇报里告知负责人；其余次要全改，观察择廉者改。代价：spec、plan 多改几处。
  - 主控核过 re-105 §6 请核的两处（`PR:55`）：(1) W3（API）自己的 `furnish` 有它自己的断言（谢绝的邀请、角色 15 与 20、项目负责人），默认只共用“建一个 Webhook”一步，整体替换只在不丢断言时做——对；(2) 路径与查询里的非 ASCII 用已有的 `webhook.url_not_allowed`（与 R3 一致），不新加码——对。
  - 修正之后 Task 仍 12 个；文件数变了的：T6 12 → 14、T7 33 → 34、T10 28 → 29、T11 6 → 7（`PR:52`）。
- **T1**（`PR:59-74`）：
  - `MOD/issue/app/triage_intake.go` 的 `Execute` 说明按原宽度重折：文件的说明折在 80 列（P2a 修复轮的规矩），只 `:61` 由 64 列变为 76 列，没有越界，别的行不动（`t1-comment-only`、`t1-build`、`t1-lint-go`）。
  - P2a 的数都由 `t1-pa-numbers-2` 从 `PA` 的原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pa-boot-fin`、`t1-pa-boot-ci-fin`、`t1-pa-boot-ci-main`），与 spec §2.1 第 3 项、`PR` 起草时核过的值逐个相同，没有出入。
  - P2a spec 的 A1–A11 所引的收据由 `t1-pa-labels-2` 核过都在 `PA`（引 P2b 的一个在 `L`）。
  - SRa §1 的 Task 表末行与 §9 第 2 条的“SHA 见台账”plan 没点名，T1 没动（写手偏离 3，`PR:74`）；主控交 T12（`PR:82`），T12 写成 `2faee4f0`（§8）。
- **T2**：
  - **`webhooks:` 根只写在根里**（主控，`PR:111`）：spec §2.2 的写法（根与 `modules/instance.yaml` 两处都写）在 oapi-codegen 不过——剪枝只走 `paths`，只被 `webhooks:` 引用的形状被剪掉，生成码编译不过；“只在 `api/openapi.yaml` 的根写 `webhooks:`、载荷的形状放模块的 `components`”五个工具都过、Go 的生成物逐字不变、打包与两处都写的相同。照它定：P2c 用 `webhooks:` 根、只写在根里；不退到 `x-webhooks`（退路一打包丢形状，退路二没有工具核那一项）。交 P2c、P3b 的两件见 §4.1、§7。代价：spec §2.2 的“任一项不过即退”改为以变体定。
  - plan 的 `redocly lint` 命令照仓库的配置比不出东西：`api/redocly.yaml` 没有 `extends`，前后都 “No rules were configured”、exit 1、日志逐字节相同；另以 `--extends recommended --format=json` 按规则与位置比（台账脚本 `L/t2-lint-compare.py`）（写手，`PR:90`、`:108`）。
  - 矩阵的数：plan 的数法（`--- PASS: TestPermissionMatrix/`）3704 含 `TestPermissionMatrix/prepare` 一行，格是 3703；T10 以同一数法比（写手，`PR:98`）。
  - 编译生成物与对副本跑 `apitest` 用 `go build/test -overlay`，入库的文件不动；`t2-root-apitest-copy` exit 1 是探针的假象（副本旁没有 `server/`），加符号链接后 `-copy-2` 过，`-control` 证 overlay 生效（写手，`PR:93`）。`error-messages.test.ts` 与 `navigation_views_round_trip_test.go` 没对副本整个跑，各以读法核过（`PR:108`）。
- **T3**（`PR:147`；主控照收 `PR:149`）：
  - 另加八个变异（plan 十三个）：固定表的其余六项各删一行（每一项都有因删它而红的格），`t3-mut-option`（`ExactLocal` 的传递）与 `t3-mut-admit-limit`（5 秒上限）。
  - 第一轮之后 `admit_test.go` 修了测试的卫生（表里的解析器闭包抓了父测试的 `t`，失败报在父测试而不是那一格），断言与格数不变；21 个变异以 `-2` 在改后的测试上全部重跑，第一轮的收据留着（`PR:125`）。
  - `fixedEntry` 带一个 `except`（只 `::/96` 一项用 `::/127`，即 `::` 与 `::1`）；固定表不是 `policy` 的字段，`checkAddr` 每次取一份，spec 点名的“绕过 `newPolicy` 的 `policy{…}`”一格才有意义；`Admit` 的 `ErrUnresolvable` 不包解析器的错。
  - **偏离 4 由 T4 兜住**（主控，`PR:149`、`:170`）：IPv4 映射写法的白名单前缀（如 `::ffff:169.254.0.0/112`）不算与 IPv4 的表项重叠（`netip` 的 `Overlaps` 分族），查时嵌入的地址仍被固定表拒；`webhook.allow_cidrs` 由 T4 拒映射的前缀，`t4-mut-mapped` 红 18 格，含映射到固定表上的 `::ffff:169.254.0.0/112` 与 `::ffff:168.63.129.16/128` 两组。
  - `t3-red-all` 是错的取法（`go vet` 只报第一处），作废，以 `-gcflags=-e` 的 `-2` 列全；`t3-head-no-probe` exit 1 是写法太宽（命中库里早有的 `*_probe_test.go`），作废，`-2` 过（`PR:121`、`:146`）。
- **T4**（`PR:168`；主控照收 `PR:170`）：
  - `t4-mut-prod` 的失败处：plan 写“prod 一格与 `TestBuiltInProfiles`”，实际是 `TestWebhookAllowCIDRsLoads` 的 dev、prod 共 6 格；`TestBuiltInProfiles` 不红（内置的 dev、prod 是空表，“只许 test”对空表不报）。主控接受（偏离 1）。
  - 另加四个变异（`network`、`parse-2`、`log`、`test-profile`）；`t4-mut-parse` 编译不过，作废。拒的格比 spec 点名的多（映射到固定表上的两项、`fd12:3456::1/48`、主机名、带 zone、空项），每个值在三个环境、YAML 与环境变量两种来源各一格；错误里带第几项与写的值；校验的次序是 CIDR → 网络写法 → 映射 → 未指定，每项只报第一条。
- **T5**（`PR:200`；主控照收 `PR:202`）：
  - `t5-mut-aad` 照 plan 只改 `Seal`，红的是往返与“A's under none”；另加 `t5-mut-aad-both`（两边都不绑），恰让绑定的六格（含两行互换）红。`t5-mut-purpose` 的“KeyID 不同”一格不红：指纹的哈希前缀本身含 purpose（spec §2.5 的写法）。`t5-mut-format` 要连 `import "io"` 一起删才编得过，作废的一张留着。
  - 另加八个变异，让调用者要的每条性质各有自己的一个；说明改过之后全部以 `-2`（format 是 `-3`）在定稿的字节上重跑。
  - `Sealer{state *sealerState}` 比 spec 的“照 `MAC`”多一层指针：为的是 `TestKeysAndTheirMACsShowNoKey` 里没有 `Keys`、`MAC` 那种 residual（探针 `t5-probe-print` 与 `t5-mut-key-field` 为证）。
  - 29 字节与 T7 的 CHECK 一致（空明文封出 29 字节；Webhook 的 51 字节密钥封出 80 字节）。
  - `adapter/signing/keys.go:1-5` 的包说明只说签名与 MAC，不在 T5 的名单里，没改；主控交整分支审查（`PR:202`，§7）。
- **T6**（`PR:256-260`、`:266-267`；主控照收 `PR:269`）：
  - Ruling（写手）：不单写“须是合法 UTF-8、不含控制字符”的两步——`url.Parse` 拒一切 ASCII 控制符，只含 ASCII 的规则拒一切 ≥ 0x80 的字节，主机里的由 IDNA 与 `isHostName` 拒；单写是杀不死的等价变异。各类输入都有格。代价：读代码的人要从 `NormalizeURL` 的说明里知道这两条由谁兑现。
  - Ruling（写手）：不单写 opaque 与“方括号里须是 IPv6”——opaque 的地址没有主机，方括号里的 IPv4 与不带方括号的多冒号 `url.Parse` 自己就拒（探针 `t6-probe-idna`、`-2`）。代价：依赖 `url.Parse` 的这两条行为，三格钉着。
  - Ruling（写手）：IDNA 的适配器在 `Lookup` 之外自己查空标签与 DNS 长度（标签 1–63、去掉末尾的点 ≤ 253）——`Lookup` 不开 `VerifyDNSLength`，开了的那种配置又拒末尾的点（R4 要留）。代价：适配器多 10 行，四个变异钉着。
  - Ruling（写手）：`isHostName` 再查 `asciiHost` 的回答只含 `[a-z0-9.-]` 且非空——domain 不信端口，回答里若有 `/ @ : ? #` 会让权威部分读成别的。
  - **主机名一律经 `Lookup`，严格**（写手 Ruling，主控 `PR:269`）：ASCII 的主机名也经 IDNA（不照 `net/http` 对纯 ASCII 跳过），结果只比 `net/http` 拨得出的少；含 `_` 的名字（如 compose 的服务名）与第 3、4 位是 `--` 的名字（如 `r3---sn-…`）答 `webhook.url_not_allowed`。主控：保持严格，交 P3b 的文档与 P4 表单的说明提一句（§7）。
  - 变异 47 个（plan 13、另 34），使每条规范化的规则与每种拒绝各有一个；`t6-mut-path-rebuilt` 编译不过，作废，`-2` 重做。`t6-lint-go` exit 2（staticcheck ST1018：测试的字面量里是原样的 U+200D），改成转义之后 `-2`、`-3` 过。写完之后各有一次未经 `run-check` 的预跑（T6、T6b 的写手自记，不算证据，`PR:209`、`:273`）。
  - **T6b：存的地址是严格的 RFC 3986**（主控，`PR:269`）：主控以草稿区的探针看到 Go 的 `RequestURI` 把 `RawQuery` 原样放进请求行——`?x=a b` 发出 `POST /a?x=a b HTTP/1.1`，`?x=%zz` 与 `<"|>` 也原样——路径里的空格则被 `EscapedPath` 改写成 `%20`，存的与发的不同。裁定：路径与查询串只收 unreserved、sub-delims、`:`、`@`、`/`、`?` 与合式的 `%HH`（大小写照写、不解码），其余（空格、`` "<>\^`{|} ``、`[ ]`、坏的百分号转义）一律 422 `webhook.url_not_allowed`，与 I3 的“调用方自行百分号编码”一致，存的即 P2c 发的。T6 的写手补一个提交 `2f3e008c`（只 `url.go`、`url_test.go`）：新规则替代原第 7 条的“只含 ASCII”（`isASCII` 删去，非 ASCII 仍被拒），拒的次序是空 → `#` → 解析、协议、凭据 → 主机 → 端口 → 路径与查询的字符 → 长度（`PR:270-285`）。代价：T6 多一个提交。
- **T7**（`PR:335`；主控 `PR:312`、`:337`）：
  - **`purge_scale_test.go:51`**（主控，`PR:311-312`）：`t7-purge-scale` exit 1——清理本身与 T2 相同（660048 行、1 次、0 snoozes、0 errors），SQL 语句 789 = 788 + 对 `webhooks` 的一页零行；唯一的失败是 `purge_scale_evidence_test.go:324-326`（报在 `purge_scale_test.go:111`）要每张执行过清理语句的表都在 `want` 里，而 `want` 由夹具的项目表加 `:51` 的五张零行表组成，没有 `webhooks`（38 ≠ 37）。spec §2.7 预见了行数与次数相同，没预见这条断言。写手照简报停下（文件在 T7 的名单之外）；探针 `t7-probe-purge-scale` 以 overlay 只加一个词即过。主控：准把 `"webhooks"` 加进 `:51` 的零行表名单（一个词、净 0 行），这是名单跟上目录，是根因不是补丁；T7 的文件 34 → 35。重跑 `t7-purge-scale-2` 过（§4.4）。
  - `t7-red-boot` 是运行时的红：不引新符号的旧测试先改，跟着签名的三处（`eventSubscribers` 的调用、`providedPurgeTables`、`projectDeletionPublisher`）留到 Step 2。
  - `t7-module` exit 1 是测试夹具的错（INSERT 把 `$1` 既当 uuid 又写 `$1::text`），夹具改为在 Go 里拼好地址，`-2` 过；`BS/webhook_fixture_test.go` 同改。
  - 另加六个变异（`shape-zero`、`grant`、`purge-le`、`purge-pool`、`forget-deleted`、`forget-at`）；变异的驱动挪进 `L/t7-mutations.py`（主控的要求）。
  - `projectDeletionPublisher` 的一项在已有的 `slices.Concat` 一句里续一行，没有牵出别的红（`t7-scan-publisher`），不退回（re-105 m8 ②）。
  - `webhooks_url_check` 照 spec 只管 `http(s)` 开头与只含 ASCII；T6b 的 RFC 3986 字符集不进库。`owner_id` 的 `CASCADE` 合 `D:229`（账户从不物理删除，主控 `PR:337`）。
- **T8**（`PR:340`、`:361`；主控照收 `PR:363`）：
  - **偏离 1**（写手 Ruling，主控确认）：`workspace.not_found` 的错 `ErrWorkspaceNotFound` 放进 `WH/domain/errors.go`，照 issue、navigation、notification、project 各自 `domain/errors.go` 的写法；放进 app 会让一个模块的问题码离开它的 domain。T8 的文件 16 → 17。
  - **偏离 2**（主控确认）：spec §2.8 把 `ForgetWorkspace` 列在 `Store` 里；实现保留 T7 的 `ForgetStore` 为订阅者自己的小端口，`Store` 只放用例要的七法（接口隔离），T9 的 postgres `Store` 两个都实现（`store.go` 的两行编译期断言）。
  - `HostNames` 端口的方法即 `idna.ASCII` 的签名，模块根给一个方法适配（T10）；`NewWebhook` 的五个开关与启用是 `bool`，契约的缺省（省略即开、开关全关）由 T10 的 HTTP 转换填。主控把这两件交 T10。
  - 变异比 plan 多 19 个（派单要的先读请求体再判 403、空改接管、真改不接管、改写了密文、错里带密钥，另有锁、读与密钥的几个）；`t8-mut-store-plaintext`、`-regen-plaintext`、`-noop-write` 编译不过，作废，`-2` 重做；`views.go` 只改了说明，它的三个以 `-2` 重跑。读的回答没有密钥由类型保证（`View` 没有这个字段），写成变异是编译错，不设（re-105 m4）。
  - **注释里的 him/his 不改**（主控，`PR:363`）：用例的说明称调用者为 him、his 是仓库既有的写法，不改。主控记的 2737 是 `him|his|he|her|she` 在 `server/` 的 Go 文件里的行数（`git grep -c -w -E 'him|his|he|her|she' 43e2f6c1 -- 'server/*.go'`，主控 `PR:470` 更正）；只数 `him|his`，`git grep -c -w -E 'him|his' 43e2f6c1 -- server` 是 1762 行，同一条命令对整个仓库 4517 行、加 `-i` 4658 行。数法不同，结论不变。
- **T9**（`PR:387`；主控照收 `PR:389`）：
  - 文件 5 个不是 6 个：三条读查询各有自己的 Row 类型、都列出密文以外的列，sqlc 没有改写 `gen/models.go`。
  - 另加十一个变异；`t9-mut-taken-any` 编译不过，作废，`-2` 重做。
  - **偏离 5**（主控，`PR:389`）：工作区的 `FOR SHARE` 在 `Workspaces` 端口之后（bootstrap 接 workspace 模块的目录），不在 T9 的存储里；T10 接线时须核那个实现确是 `FOR SHARE`（有格或变异）。T10 两样都做了（§4.5）。
- **T10**（`PR:420`；主控照收 `PR:422`，偏离 1–6 接受）：
  - `seeded` 的 `webhooks` 字段放在 `:142` 的 `drafts` 一行，不在 `:141`：放在 `:141` 名字宽过 `descriptionVersions`，gofmt 要重排整个结构 22 个字段；两种都净 0。
  - `webhook_ports_test.go` 多一格起库的 `TestTheWebhookPortsShareTheWorkspaceRow`（spec §2.11 写这个文件“不起库”，指的是地址的映射），与 `t10-mut-share-slug`、`-id` 一起钉住 T9 的偏离 5；它不以 `TestWebhook` 起头，`t10-ports` 仍不起库，另以 `t10-ports-share` 跑。
  - W3（API）以净 −1 行做到（一处 `if`/`throw` 写成同文件已有的单行），不拆，404 → 403 行。
  - `newOutbound` 的 `outbound.New` 之错也包上 `outbound.allow_cidrs`（以前只包解析的错）：两个构造共用 `outboundClient`，各以自己的键名包错（spec §2.10）。
  - 契约多一个组件 `WebhookURL`（地址的规则只写一处）；缺 `url` 是请求体的结构、答 400，空白的才是 `validation_failed` 的 `required`。封存器在 `app.go` 里紧跟 `invitationMAC` 取，Webhook 的出站实例与链接预览的同处建。
  - 变异比 plan 多十个。
- **本机三路之前**（主控，`PR:423`）：本项目 P1a 时留下的 20 个 `nerve serve` 孤儿进程（12-03 20:22–20:34 起，二进制所在的 m8-p1a worktree 已删，都听在 TUN 的 198.18.0.1 上，共 712 MB；TUN 让 LAN e2e 的 `/readyz` 超时之后 Playwright 没收的服务）以 SIGTERM 停掉，剩 0；没碰别的项目的进程与容器。
- **T11**（`PR:428-429`、`:456`；主控照收 `PR:458`）：
  - Ruling（写手，主控接受为偏离 1）：K1 的“Unicode 主机存 punycode”一格在组合测试里以全角数字与全角句点写的 `127.0.0.1` 代替（`http://１２７．０．０．１:9/wide` → 库里与回答 `http://127.0.0.1:9/wide`，探针 `t11-probe-idna`）——punycode 的主机名要真的 DNS 才过得了 `Admit`，R16 不许；全角的写法同样经真程序的 `hostNames` → `WH/adapter/idna` 转成 ASCII 再存。punycode 本身由 T6 的 `url_test.go` 与 `idna_test.go` 证；另加 `t11-mut-idna-wiring` 钉这一格。代价：组合一级看不到 `xn--` 的串。
  - Ruling（写手）：重复地址一格以 IP 字面量（`HTTP://127.0.0.1:80/dup` 对 `http://127.0.0.1/dup`，改时 `http://127.0.0.1:080/dup`）代替 spec 写的 `HTTP://Example.COM:80/a`，同一理由；主机名的大小写在 T6 的单测里。
  - 管理与地址两个文件各有两个顶层，收据的 `-run` 是两个名字的并；共用的帮手放在 `webhook_management_test.go`；锁的测试里建只有“先等工作区”一相，共 7 格。
  - 另加两个变异（`regen-takeover`、`idna-wiring`）；第一轮之后改进两个测试（地址的测试每格各记行数，只让肇事的格红；链接预览的失败文字印存的 JSON），受影响的六个以 `-2` 重跑也都红。`t11-head-no-probe` exit 1 是检查写错（命中库里早有的 `*_probe_test.go`），以 T10 的写法 `-2` 过。
- **T12**（写手）：
  - 差异清单四·行为差异的 Plane 一侧没有照抄 spec §6 的“Plane 只拒字面的 `localhost`、`127.0.0.1`”：Plane v1.4.2 模型的校验确只拒这两个（`apps/api/plane/db/models/webhook.py:27-31`），但建与改时序列化器另解析主机、拒私有等地址，`WEBHOOK_ALLOWED_IPS` 的网段越过这些拒绝、`WEBHOOK_ALLOWED_HOSTS` 的主机名不检查（`apps/api/plane/app/serializers/webhook.py:27-55`、`:81-90`，`apps/api/plane/utils/ip_address.py:67-95`、`:159-196`）。差异清单照源码写；spec §6 是计划原文，不改。
  - §4 照简报分为 4.1–4.6，骨架的“各 Task 的 RED、GREEN 与变异”挪为 4.7。
  - 设计 `:516` 的状态照本表的用词仍写“进行中”，后接 T1–T11 完成与待检查点 1、整审的几项。
- **整分支审查之后**（主控，`PR:474`）：检查点 1 已在同一 HEAD `93f86398` 全合，即审查的门禁，不另跑 `rv-gate`（P2a 的 `rv-gate` 是因回填提交改了 HEAD）；分支 CI 1、检查点 1 与分支 CI 2 的回填并入修复轮的文档提交。
- **修复轮**（主控 `PR:476`；实现者 `PR:481-504`）：
  - 主控的裁定：重要 1 在 `normalHost` 调 `asciiHost` 之前拒原样超过 1024 字节的主机名、答 `ErrURLNotAllowed`、拒的次序不变（当时的理由：合法的 DNS 名经 IDNA 至多 253 个 ASCII 字节，每个留下的码点至少出一个，UTF-8 每码点至多 4 字节，所以合法的主机原样至多约 1012 字节，1024 只拒垫了 IDNA 会丢的码点的垃圾；限定复审次要 1 指出它漏了 NFC 的合成——分解写法的合法主机原样可过 1012 字节，实际的名字极少到得了 1024，到了的答 `url_not_allowed`；上界不动，说明由 P2c 的 T1 改实）；次要 1 取审查的第一种修法（解析器的回答逐个 `Unmap()` 再判，`Admit` 与 `resolve` 都经它，URL 里的字面量规则不动）；次要 2、3 照改；观察 1 固定表加 `::ffff:0:0:0/96`（设计 `D:148` 八项 → 九项），`64:ff9b:1::/48` 列进白名单的后果交 P7b；观察 2 本记录改实、草稿区还在的驱动拷进 `L`；观察 3 契约 `WebhookURL` 加主机名标签的规则、给 P4 补“缺键是 400”；观察 4 给 P4 补“提示连同当前地址一起显示”；观察 5 改 `config.yaml` 的说明；观察 6 `hookAnswer` 加 `WorkspaceID` 顶替 `webhookAnswer`，`seeded` 的折行留 P3a，`lock-order` 照表不改。代价：修复轮多几处，T12 之后多一轮检查。
  - Ruling（实现者，`PR:490`）：解开只对不带 zone 的回答——`Unmap()` 会丢掉 zone（探针：`::ffff:10.1.2.4%eth0` → `10.1.2.4`），审查核过的“带 zone 的回答由 `checkAddr` 的第一行拒”不因修复变弱。代价：帮手多一个条件，多一格（`zoned`）与一个变异（`fx-mut-unmap-zone`）。
  - 派单每处要一个变异，实现者另加三个：`fx-mut-host-cap-bound`（`>` 改 `>=`，钉 1024 那一格）、`fx-mut-unmap-admit`、`fx-mut-unmap-resolve`（两条路各自绕过帮手），加上面的 `-unmap-zone`。
  - 出入（实现者记，交主控看）：前两个代码提交的前缀是 `fix(M8/P2)`（M8/P1 修复轮的先例，简报列的是 feat、test、refactor、docs）；第四个提交的说明里 `hookAnswer` 的读者数写错（18），以 `git commit --amend` 只改说明（未推送、无人引用的提交）；`fx-domain`、`fx-apitest` 含起库的包，跑之前 testcontainers 是 0、没有别的套件在跑，但没有另等 20 秒；差异清单 `:451` 的“八项”派单没有点名，事实跟着代码改为九项；spec 照派单改三处（§8）。

## 4. 证据

### 4.1 `webhooks:` 根的试验

T2 在 `L/probes/webhooks-root/` 的契约副本上（入库的文件不变，`t2-root-clean`、`-clean-after` 都 exit 0；所有收据 HEAD `5f0828b9`、`inputs_unchanged`）。试验的形状：`api/openapi.yaml` 的 `paths` 之后加 `webhooks:`（`webhook.ping` 的 `post`，请求体引 `modules/instance.yaml` 的 `WebhookPing`，回答只一个 `'2XX'`），`modules/instance.yaml` 加同一个根与 `components.schemas.WebhookPing`（两层都 `additionalProperties: false`，`type` 是单值 enum）。原表在 `L/t2-webhooks-root.md`。

| 工具（版本） | 两处都放（spec 的写法） | 只放根（诊断） | 收据 |
|---|---|---|---|
| oapi-codegen v2.8.0（内带 kin-openapi v0.142.0） | **不过**：生成不报错，多出接收端（`WebhookReceiverInterface` 等）与 `WebhookPingJSONRequestBody = WebhookPing`，却没有 `type WebhookPing struct`——剪枝只走 `swagger.Paths`；`go build -overlay`：`server.gen.go:94:35: undefined: WebhookPing` | 与仓库的生成物逐字节相同（形状被剪、没有接收端）；再加 `skip-prune: true` 生成 `WebhookPing`、`WebhookPingType` 与 `Valid()`，没有接收端，编译过 | `t2-root-codegen` 0、`t2-root-codegen-build` 1；`t2-root-codegen-rootonly`、`-rootonly-noprune`、`-noprune` 0 |
| bodyshapegen | 过（只走 `doc.Paths`，与仓库逐字节相同） | 同左 | `t2-root-bodyshape` 0 |
| redocly 2.53.3 bundle | 过：根上留 `webhooks:`，`$ref` 改为 `#/components/schemas/WebhookPing`，形状并入 `components.schemas` 之末 | 与两处都放的逐字节相同 | `t2-root-bundle` 0 |
| redocly 2.53.3 lint | 照仓库的配置比不出（没有规则）；以 `recommended` 比：前 1 error（`no-empty-servers`）+ 159 warn（`operation-4xx-response`），后只多 1 条 `security-defined` 于 `#/webhooks/webhook.ping/post` | 同左，只多那一条 | `t2-root-lint-before`、`-after` 1（No rules）；`-before-recommended`、`-after-recommended`、`t2-rootonly-lint-recommended` 1 |
| openapi-typescript 7.13.0 与 `tsc` | 过：`webhooks` 由 `Record<string, never>` 变为带 `"webhook.ping"` 的 interface，加 `WebhookPing` 与 `operations.webhookPing`，`paths` 不变 | 同左（打包相同） | `t2-root-ts`、`t2-root-tsc` 0 |
| kin-openapi v0.149.0（`apitest`） | 过：载入、`Validate`、legacy 路由都过；`Operations()` 159 = 仓库 159、逐个相同；九个模块文件都载入过；`validateSchema("WebhookPing")` 合法的过、缺字段与多一个键的不过 | 过 | `t2-root-kin`、`t2-rootonly-kin` 0 |

- **别的读者**（re-105 m9）：`apitest` 整个包对副本跑 30 PASS（`t2-root-apitest-copy-2`；`-control` 证 overlay 生效）；作者规则与 `apitest.Main` 的 `unanswered` 只走 `Paths` 与 `Components`，**看不到** `webhooks:` 下的条目——若对 webhook 的操作跑 `operation` 检查，会报 4 条：没有 `security`、没有 `x-problem-codes`、没有 tag、没有 Problem 的 `default`；`client.test.mjs` 11 pass（只读 `contract.paths`）；`tools/i18n-keys.mjs` 副本与仓库都 “1638 keys read”；`error-messages.test.ts` 只读 `x-problem-codes`（副本与仓库这一行都 160 个）；`navigation_views_round_trip_test.go` 的读法在探针里对副本跑过，相同。
- **退路**（`D:200`）：退路一（原样改名 `x-webhooks:`，以外部 `$ref` 引模块的形状）打包不对——扩展里的外部引用原样留在单文件里，形状不进打包，kin 找不到形状（`t2-fallback-kin` exit 1）；退路二（形状在根的 `components.schemas` 钉住，`x-webhooks` 引它）五项都过，但打包的 `components` 次序变了，`x-webhooks` 的条目没有一个工具检查（`t2-fallback2-*`）。
- **结论与裁定**（主控 `PR:111`，§3 的 T2）：P2c 用 `webhooks:` 根，只写在 `api/openapi.yaml`，负载的形状放模块（`api/modules/webhook.yaml`）的 `components`；不退到 `x-webhooks`。交 P2c：oapi-codegen 不为只被 `webhooks:` 引用的形状生成 Go 类型（要生成就在 webhook 模块的 `oapi-codegen.yaml` 开 `skip-prune`，它对整个模块文件生效）；作者规则与 `apitest.Main` 看不到 `webhooks:` 下的项，要为出站的 webhook 定适用的规则。交 P3b：`api/redocly.yaml` 没有配规则；文档页要显示 `webhooks:`（§7）。

### 4.2 出站与配置

**固定拒绝表**（T3，`PF/outbound/fixed_deny.go`）八项，修复轮加第九项，在链接预览与 Webhook 两个实例里都先于白名单查，原地址与每层嵌入的地址都查：

| 项 | 来历 | 没有白名单时的情形 |
|---|---|---|
| `169.254.0.0/16` | IPv4 链路本地（含 `169.254.169.254`） | 特殊地址段本就拒，白名单曾能越过 |
| `fe80::/10` | IPv6 链路本地 | 同上 |
| `100.100.100.200/32` | 阿里云的元数据 | 在 `100.64.0.0/10` 里，同上 |
| `fd00:ec2::254/128` | AWS 的元数据 | 在 `fc00::/7` 里，同上 |
| `fd00:ec2::23/128` | AWS EKS Pod Identity（re-105 m1） | 同上 |
| `fd20:ce::254/128` | GCP 只有 IPv6 的实例的元数据（re-105 m1） | 同上 |
| `168.63.129.16/32` | Azure 的主机地址 | 公网段，只有固定表拒它 |
| `::/96`，除 `::/127` | 已废弃的 IPv4 兼容段（re-105 o9）；`::`、`::1` 归特殊地址段与本机规则 | `::7f00:1` 以前放行 |
| `::ffff:0:0:0/96` | RFC 2765 的 IPv4 转换段（整分支审查观察 1，修复轮）；与 `::/96` 同类，策略不解开它内嵌的 IPv4 | `::ffff:0:7f00:1`、`::ffff:0:a9fe:a9fe` 以前放行 |

- **重叠**：与任一项重叠的白名单前缀让 `newPolicy` 答错 “outbound allow prefix <前缀> overlaps the fixed deny table”，两个实例都是（`TestFixedDenyOverlapFailsConstruction` 58 格：两个实例各 19 个拒的前缀与 10 个收的（T3 时；修复轮之后每个实例拒 21 个、收 11 个，64 格；两数都只数叶子格，不数两个实例的父测试），`::1/128`、`::/127`、`2000::/3` 构造成功）。IPv4 映射写法的前缀不算与 IPv4 的项重叠（§3 的 T3 偏离 4），由 T4 在配置里拒。
- **`ExactLocal`**（只 Webhook 的实例开，`BS/outbound.go` 的 `newWebhookOutbound`）：本机地址 = 接口地址的快照 + `127.0.0.0/8`、`::1/128`、`0.0.0.0/8`、`::/128`；白名单命中而地址是本机的，只在白名单里恰有它的 `/32`、`/128` 时放行（`TestPolicyExactLocal` 77 格、`TestExactLocalOption` 2 格）。
- **`Admit`**：解析（字面量不解析）、每个候选都须过策略、不拨号；解析出错、空答与 5 秒的上限答 `ErrUnresolvable`；调用者的 `ctx` 已结束即答它的错（`TestAdmitSyntax` 11、`TestAdmitLiterals` 15、`TestAdmitChecksEveryCandidate` 6、`TestAdmitUnresolvable` 3、`TestAdmitCallerContext` 2、`TestAdmitNeverDials`）。
- **前后并列**：`t2-outbound` 348 个名字（18 个顶层 + 330 个子测试）→ `t3-outbound-2` 635（31 + 604），`t3-outbound-compare-2`：缺 0、都 PASS，新 287 个 = 13 个顶层 + 274 个子测试。改的旧测试只有 `policy_test.go` 3 行（两处 `newPolicy` 加 `false`，`zone_is_never_allowed` 的白名单 `::/0` → `2000::/3`，含它判的 `2001:4860::8888`，re-105 I2）。`newPolicy` 的读者 4 → 5 处（加 `fixed_deny_test.go` 的 `policyFor`）。按名字的扫查 `t3-scan` 8 个顶层（bootstrap 的 Outbound、LinkPreview、Crawl）都过。
- **修复轮**（§9 第 2 条）：解析器的回答经 `lookupHost` 逐个 `Unmap()`（带 zone 的不动），`Admit` 与 `Get` 的拨号都经它；URL 里的映射字面量照旧。链接预览因此对解析器答的映射地址也照内嵌的 IPv4 判（hosts 文件里的公网 IPv4 名字从此抓得到），加上固定表的第九项，是本轮对链接预览仅有的两处行为变化（限定复审观察 2）。`fx-outbound-compare`（同一数法，`L/fx-outbound-compare.py`）：668 个名字（32 个顶层 + 636 个子测试）都 PASS，对 `t3-outbound-2` 缺 0、多 33（新顶层 `TestAResolvedMappedAddressIsJudgedAndDialedAsIPv4` 10 格，既有测试里第九项、重叠与 `Get` 的新格 22 个），对 `t2-outbound` 缺 0；linkpreview 的 4 个顶层照过；`fx-scan-outbound` 11 个顶层（`t3-scan` 的 8 个与 Webhook 地址、链接预览的 3 个）都过。

**`webhook.allow_cidrs`**（T4，`PF/config/validate.go:125-149`）：任何环境可设，逐项依次四条、每项只报第一条——不是 CIDR（“entry N must be a CIDR prefix such as 192.168.10.0/24”）、不是网络写法（“write <网络>”）、IPv4 映射的前缀、含未指定地址（覆盖 `0.0.0.0/0`、`::/0`）；与固定表重叠的由 `serve` 启动时的 `outbound.New` 拒（配置包引不到 `outbound`，R9）。profile：dev `[]`、test `[127.0.0.1/32]`、prod `[]`；`config.yaml` 的 `webhook` 节有六行注释（T4 时五行，修复轮加一行，文件 186 行）。`t2-config` 330（33 + 297）→ `t4-config` 431（36 + 395），`t4-config-compare`：缺 0，新 3 个顶层（`TestWebhookAllowCIDRsLoads` 18、`TestWebhookAllowCIDRsRefuses` 78、`TestWebhookConfigLogValue` 2）；行为的 RED `t4-red-validate` 是拒的 78 格都答 `<nil>`。`load_test.go`（461 行）不改；`embed_test.go` 的 `TestBuiltInProfiles` 加一列（143 → 145 行）。`t4-scan` 53 个 PASS。

**接线一级**（T10、T11）：Webhook 的实例取 `cfg.Webhook.AllowCIDRs`、`ExactLocal: true`，错误带 `webhook.allow_cidrs`；链接预览的实例照旧取 `cfg.Outbound.AllowCIDRs`、错误带 `outbound.allow_cidrs`（§4.6 的地址与链接预览两件）。

### 4.3 封存器

T5，`MOD/identity/adapter/signing/sealer.go`（112 行）与 `MOD/identity/keys.go` 的门面：

- **格式**：版本字节 `0x01` ‖ `crypto/rand` 的 12 字节 nonce ‖ GCM 的密文与 16 字节的标签；最短（空明文）1 + 12 + 16 = 29 字节，即 `webhooks_secret_ciphertext_check` 的下限（re-105 I4 ⑤）；Webhook 的密钥 51 字节封出 80 字节。
- **KDF**：`K = HKDF-SHA256(签名密钥的种子, info "nerve <purpose> aead v1", 32 字节)`，与 MAC 的 `nerve <purpose> mac v1` 分开；AES-256-GCM；派生出的密钥字节不留，AEAD 隔两层指针。
- **附加数据**：Webhook 的 id 的 16 字节（`BS/webhook_ports.go` 的 `webhookSealer`，`t10-mut-sealer-aad` 证它）；换一个 id、改版本、nonce、密文或标签、截短与加长，`Open` 都答同一个 `errNotOpened`（固定文字，不引任何输入）；版本字节由 `Open` 显式核，不在附加数据里（R7）。
- **指纹**：`KeyID = SHA-256("nerve <purpose> aead key id v1" ‖ 0x00 ‖ K)` 的前 16 字节，单向；已知答案 `d51fccdc0ad695dfbfa547eb443b06c2`（`testKeyPEM`、`webhook-secret`）由写手以 Python 标准库照 RFC 5869 另算（先以同法复现 `signing_test.go` 已有的已知答案核算法，`PR:174`）；回答的 `secret_available` 是存的指纹与封存器此刻的相等。
- **不印密钥**：`Format` 只印 `signing.Sealer(redacted)`；`TestKeysAndTheirMACsShowNoKey` 的 Format 表加 `signing.Sealer`、`*signing.Sealer`，输出表加 `identity.Sealer` 与两者，`secrets` 加派生的 AEAD 密钥；探针 `t5-probe-print`：最坏的一处只印一个地址与指纹（不是秘密），所以封存器不进 residual。
- **数**：`t5-identity`、`-2` 9 个包 535 个 PASS，新的顶层 8 个（signing 包 7 个、门面 `TestKeysSealerIsThePurposes`）；`t5-scan` 34 个顶层、217 个 PASS（Keys、Signing、Invitation、Token）；`keys_test.go` 250 → 339 行。`Open` 今天只有 identity 自己的测试与 T11 的组合测试用，P2c 的投递加进 webhook 的端口（R7）。

### 4.4 表、清理与删除图

- **迁移**（T7，`MIG/sql/00055_webhook_webhooks.sql`，56 行）：19 列（删去 Plane 的明文 `secret_key`、`is_internal`、`version`，新加 `secret_ciphertext`、`secret_key_id`、`owner_id`、`disabled_reason`、`consecutive_failures`）；CHECK 六个：`webhooks_url_check`（`^https?://` 且 `octet_length = char_length`）、`webhooks_secret_ciphertext_check`（≥ 29）、`webhooks_secret_key_id_check`（= 16）、`webhooks_disabled_reason_check`（三值）、`webhooks_consecutive_failures_check`（≥ 0）、`webhooks_active_reason_check`（有原因必停用）；索引五个：部分唯一 `webhooks_workspace_id_url_key`（`deleted_at IS NULL`）、P2c 用的 `webhooks_workspace_id_active_idx`（R2）、不带条件的 `webhooks_workspace_id_idx`、`webhooks_owner_id_idx`、清理的 `webhooks_deleted_at_idx`；外键 `workspace_id`、`owner_id` `CASCADE`，审计列 `SET NULL`；Down 删表。`TestWebhooksSchema`（`MIG/webhook_schema_test.go`）逐列、逐个约束与反例；`t7-migrations` 202 个 PASS，含迁移 55、`TestPurgeIndexes` 38、`TestConstraintAndIndexNames`。授权 `GRANT SELECT, INSERT, UPDATE, DELETE ON webhooks TO nerve_runtime`。差异清单二·按表的一行（T7）。
- **订阅者**：`webhook_forget_deleted_workspace`，只收 `workspace.deleted`，核类型、实体是这个工作区、执行者非空非零、时刻非零，再以事件的时刻与执行者在删除的事务里一条 UPDATE 盖上 `deleted_at`、`updated_at`、`updated_by_id`（R12）；注册在 navigation 之后，第 14 个（`TestTheAppsEventSubscribers/the_fourteen,_in_their_order`）。`seedWorkspace` 以 member 为写的人种一行，删除守卫 `TestDeletingAWorkspaceLeavesNoUndeletedRowUnderIt` 看得见“没盖上执行者”（`t7-mut-forget-by` 为证）；提交被拒时回滚（`t7-mut-forget-pool` → `TestADeletionRefusedAtItsCommitChangesNoRow`）；`TestWorkspaceDeletionSubscriberRollsBackFullCatalog` 经 `projectDeletionPublisher`，`webhooks` 不再空过。
- **清理**：`purge.New` 一步 `{Table: "webhooks", Delete: PurgeWebhooks}`（`MATERIALIZED` 的 CTE，在连接池上提交）；`BS/app_serve.go:25` 的次序 navigation → webhook → issue（R13，`TestPurgeDeletedRunsWithRuntimeRole` 的日志 “runtime DELETE module order=[asset notification navigation webhook issue planning project workspace identity]”）；清理目录 “catalog tables=38 incoming=101 non-purge-source=3”（`t7-boot`）。
- **与 T2 并列**：

| 项 | T2（`5f0828b9`） | T7（`2f3e008c` 之上的工作区） |
|---|---|---|
| 清理守卫（`-run Purge` 的 bootstrap 与 `./internal/modules/...`） | `t2-purge-guards` 0，110.9 秒；bootstrap 66.160 s；有测试跑的 10 个包 | `t7-purge-guards` 0，113.8 秒；bootstrap 68.224 s；11 个包 = 10 + `webhook/adapter/postgres` |
| 守卫选中的顶层测试 | 45（`t2-purge-guards-list`） | 46 = 45 一个不少 + `TestPurgeWebhooks`（`t7-purge-guards-list`） |
| `TestPurgeScale` | `t2-purge-scale` 0，38.7 秒（PASS 37.17s）；删 660048 行、运行 1 次、running 4.916 s、snoozes 0、errors 0、SQL 语句 788 | `t7-purge-scale` 1（§3 的 T7）→ `t7-purge-scale-2` 0，36.7 秒（PASS 34.79s）；660048 行、1 次、5.091 s、0、0、789 = 788 + `webhooks` 的一页零行（次序 `user_recent_visits` → `webhooks` → `comment_reactions`） |
| `TestFilesCleanupDrill` | `t2-files-drill` 0，75.0 秒；local 29.81s、s3 43.32s | `t7-files-drill` 0，85.0 秒；local 37.28s、s3 45.32s；两格的报告逐键与 T2 相同，只多 pages 的 `PurgeWebhooks [5, 0]`（40 项 = 39 + 1）与每次随机的上传散列 |
| 订阅者 | 13（`t2-subscribers`） | 14（`t7-boot`） |
| `deleted_at` 的业务表、迁移 | 37、54 | 38、55 |

- `TestPurgeScale` 的夹具按项目取范围、不含工作区级的表，所以行数与次数不变；多的一条语句即主控裁定的差（§3 的 T7）。
- **e2e 的红窗口**（R17）：自 `37f2ac81` 起四条红——I21（`i21-purge.spec.ts:95` 的 `parentIDs`）、W2（API，`w2-landing.spec.ts:89`）、W3（页面，`w3-workspace-settings-page.spec.ts:98`）、W3（API，`w3-workspace-settings.spec.ts:304`，红窗口时的行；T10 之后在 `:303`）——`e2e/fixtures/assert/catalog.ts` 从 `pg_constraint` 读到 `webhooks`；这期间没跑 e2e，T10 的 `t10-e2e-stories` 关上（§4.5）。

### 4.5 接口、契约与权限矩阵

- **用例的次序**（T8，`WH/app/locks.go`）：`find` → 判定 `webhook.write`（不可见即所名之物的 404、可见无权 403）→ `NormalizeURL`（经 `HostNames`）→ `Admit`，都在事务之外 → 事务里工作区的行 `FOR SHARE`、Webhook 的行 `FOR UPDATE` → 锁下再判定 → 写；读是只读事务里 `find` → 判定 `webhook.read`。不进写闸门，不取凭据锁，唯一以部分唯一索引为准（R11）。改：`Apply` 没有改动即不写、不接管、答锁下读到的；真改动以 `changeOf` 交 `UpdateWebhook`（`Change` 没有密文与指纹）。换密钥：`Regenerated` 与 `newSecretOf` 交 `RegenerateSecret`（`NewSecret` 没有地址与开关）。删：不动所有者。密钥是 `crypto/rand` 的 32 字节，`nrv_whs_` 加 unpadded base64url，以整个串的字节封，附加数据是 id。`t8-app` 的 app 包 33 个顶层（新 31 个）、96 个子测试。
- **存储**（T9，`WH/adapter/postgres/queries/webhooks.sql` 七条）：都只管 `deleted_at IS NULL` 的行；读的三条列出除密文与 `deleted_at` 之外的 17 列；`UpdateWebhook` 的 `SET` 不含 `secret_ciphertext`、`secret_key_id`，`RegenerateWebhookSecret` 的不含 `url` 与开关；`LockWebhook` 是 `FOR UPDATE`；违反 `webhooks_workspace_id_url_key` 映射为 `webhook.url_taken`，别的错原样包上。`t9-adapter` 9 个 PASS（T7 的 2 + 新 7），`TestAChangeWritesItsColumnsAndNeverTheSecret` 钉住改前改后两列逐字节相同（re-105 I4）。
- **契约**（T10，`api/modules/webhook.yaml` 445 行（T10 时 439 行，修复轮加主机名标签的规则）；`api/openapi.yaml` 加 `webhook` 标签与三条路径，不加 `webhooks:` 根）：

| 操作 | 方法与路径 | 成功 | `x-problem-codes` |
|---|---|---|---|
| `listWebhooks` | `GET /api/v0/workspaces/{slug}/webhooks` | 200 `WebhookList` | `workspace.not_found`、`forbidden` |
| `createWebhook` | `POST /api/v0/workspaces/{slug}/webhooks` | 201 `WebhookWithSecret` | `validation_failed`、`workspace.not_found`、`forbidden`、`webhook.url_not_allowed`、`webhook.url_unresolvable`、`webhook.url_taken` |
| `getWebhook` | `GET /api/v0/webhooks/{webhook_id}` | 200 `Webhook` | `webhook.not_found`、`forbidden` |
| `updateWebhook` | `PATCH /api/v0/webhooks/{webhook_id}` | 200 `Webhook` | 同 `createWebhook`，`webhook.not_found` 代 `workspace.not_found` |
| `deleteWebhook` | `DELETE /api/v0/webhooks/{webhook_id}` | 204 | `webhook.not_found`、`forbidden` |
| `regenerateWebhookSecret` | `POST /api/v0/webhooks/{webhook_id}/regenerate-secret` | 200 `WebhookWithSecret` | `webhook.not_found`、`forbidden` |

- **四个模块码**：`webhook.not_found`（404）、`webhook.url_taken`（409，建与改都是）、`webhook.url_not_allowed`、`webhook.url_unresolvable`（422，带模块码的问题，不带字段表，文字不说原因）；缺与过长的地址是通用的 `validation_failed`（`required`、`too_long`），缺 `url` 字段是请求体的结构、答 400。`apitest.Main` 没有报未答的码——六个操作声明的 2、6、2、6、2、2 个码都经 `CheckResponse` 答到（`t10-http`：webhook 五个包 258 个 PASS）；`t10-apitest` 363 个 PASS（含 `TestContractFollowsAuthoringRules`、`TestEveryModuleRunsItsHTTPTestsThroughMain`）；`t10-contract` 22 个顶层（含 `TestAPIRoutesAreTheContractsOperations`、`TestOperationsThatNeedATokenAnswer401WithoutOne`、`TestBodiesThatBreakTheStructureAnswer400`、`TestEveryProblemResponseDeclaresItsHeaders`）。读的回答没有 `secret` 由生成的类型保证（re-105 m4），HTTP 测试的 `noSecret` 与矩阵的 `check` 是第二道。省略的五个开关为 `false`、`is_active` 为 `true`（T8 交来的缺省，`t10-mut-default-active`、`-default-kind`）。
- **权限矩阵**：规则表两行（`MOD/access/domain/rules.go`，工作区级、只许 `RoleAdmin`；`rules_test.go` 的 `tableCells` 两行）；新文件 `BS/permission_matrix_webhook_test.go` 9 行 × 6 列 = 54 格，每行 `write: true`，`prepare` 在格的副本上以 SQL 种四个 Webhook（acme 的两位管理员各一、gone 的软删一个、other 的一个），密钥以 `identity.LoadKeys(testKeyPEM).Sealer("webhook-secret")` 封、存 `KeyID()`。9 行：`listWebhooks`、`createWebhook` 两行（a new URL；a URL acme's admin's webhook has）、`getWebhook`、`deleteWebhook`、`updateWebhook` 两行（his own；another admin's, taken over）、`regenerateWebhookSecret` 两行（同）。`t2-matrix` 3704（3703 格 + `prepare`）→ `t10-matrix` 3758，恰 +54，新格逐行各 6 个，0 FAIL；本机的 Go 报告 `TestPermissionMatrix` 2.91s → 2.79s、包 49.097 s → 38.617 s，R10 估的“多几秒”在本机没看到；CI 里 Go 报 1.95s（分支 CI 1）、2.07s（分支 CI 2），`=== RUN` 到 `--- PASS` 的墙钟 158.4、196.6 秒（server (1)，`fx-matrix-wall`）。修复轮 `fx-matrix` 仍 3758、格名与 `t10-matrix` 逐个相同（`fx-matrix-compare`）。两个过 400 行的文件仍 452、430（`t10-matrix-lines`）。`TestThePermissionMatrixCoversEveryOperation`、`TestWritesOnAProjectAreEachShape` 照过。
- **工作区的 `FOR SHARE`**（T9 的偏离 5）：`webhookWorkspaces` 三法转给 workspace 的目录；`TestTheWebhookPortsShareTheWorkspaceRow`（`t10-ports-share`，起库）：`ShareWorkspaceBySlug`、`ShareWorkspaceByID` 持 acme 的行 `FOR SHARE`（`FOR NO KEY UPDATE NOWAIT` 失败、`FOR SHARE NOWAIT` 成功），`WorkspaceBySlug` 不持锁；`t10-mut-share-slug`、`-id` 都红。
- **文案与 e2e**：三个文案文件各加四个码（`error-messages.test.ts` 12 passed，`i18n-keys` 1642 个键）；`t10-lint-web`、`t10-knip` 过。`furnishWorkspace` 在建项目 Web 之前以管理员建 `http://127.0.0.1:9/<slug>`，W3（API）的 `furnish` 只共用这一步（404 → 403 行）；`t10-pages-scope`：13 个页面配置的 `--list` 都不含四个文件（对照 `-control` 在默认配置里抓到 7 条）；`t10-e2e-stories` 12 passed（四个故事 7 条 + 依赖的 s3-fixture 5 条），红窗口关上；`t10-mut-furnish` 让 I21、W2（API）、W3（页面）三条红，`t10-mut-furnish-w3` 让 W3（API）的第一条红。

### 4.6 接管与组合测试

T11 的七个新文件（`BS/`，都在 400 行以内：352、101、114、78、85、104、82），经真程序与真库，只用 IP 字面量（R16），日子相对业务时钟（P1b 的日期规则）：

| 测试（文件） | 证的性质 | 收据 |
|---|---|---|
| `TestAWebhooksSecretIsAnsweredOnceAndStoredOnlySealed`（`webhook_management_test.go`） | K1：会话与 PAT 各建一个；密钥的格式、只此一次；库里的密文不含密钥的字节、整行文本也不含；指纹等于同一把签名密钥的 `KeyID()`；以这一行的 id `Open` 得回答里的密钥、另一行的 id 打不开；改每个字段、全角写的主机经 IDNA 存 ASCII、关与开（开清零失败数与原因）之后两列与建时逐字节相同、仍以 id 解得开建时的密钥（re-105 I4 ③）；删、换密钥（`secret_unavailable` 恢复、`owner_not_admin` 仍停用）；日志里没有回答过的密钥与 `nrv_whs_`（m7） | `t11-management` 0（9 个子测试） |
| `TestAWebhooksURLIsComparedAndCountedOnceNormalized`（同上） | 规范化之后重复的建、改都 409、库里不变；别的路径、别的工作区可以；删掉之后可再建；缺地址、1025 字节与最长的多字节输入答 422、不是 500、没有新行（re-105 I3） | 同上 |
| `TestAnotherAdminsChangeTakesAWebhookOver`（`webhook_takeover_test.go`） | 接管的负例：乙改地址、改开关、关、开、换密钥 → 所有者是乙；乙删 → 仍是甲；乙空改 → 不写、仍是甲；甲自己改 → 仍是甲；`owner_not_admin` 停用时乙改开关 → 所有者乙、仍停用、原因照旧（re-105 m2） | `t11-takeover` 0（9 个子测试） |
| `TestAWebhooksAddressIsCheckedWhenItIsCreatedAndChanged`（`webhook_addresses_test.go`） | K9 的建与改：白名单 `127.0.0.1/32` 下 `http://127.0.0.1:9/h` 可建；15 个地址（私有、回环、链路本地与云的元数据、未指定、映射与 NAT64 嵌入、`ftp`、凭据、zone）建与改都 422 `webhook.url_not_allowed`、库里不变 | `t11-addresses-2` 0 |
| `TestWebhookAllowCIDRsAreTheWebhookInstancesOwn`（同上） | 白名单 `10.77.0.0/16` 可建 `10.77.1.2`、拒 `10.78.0.1`；`127.0.0.0/8` 不放过 `127.0.0.1`（不是恰好的 `/32`）；`168.63.0.0/16` → `newApp` 出错、带键名与前缀、连接池已关；`10.0.0.1/33` → 错误带键名；同一配置下链接预览的实例仍拒 `10.77.1.2` | 同上（4 个子测试） |
| `TestTheLinkPreviewNeverGetsTheWebhookAllowList`（`webhook_link_preview_test.go`） | re-105 I5 的接线一级：默认配置下指向本地 `httptest` 的链接答 `blocked`、接收端 0 个请求；白名单 `10.77.0.0/16` 时 `http://10.77.1.2/` 答 `blocked` 而不是连不上 | `t11-link-preview-2` 0 |
| `TestANewSigningKeyLeavesAWebhooksSecretUnavailableUntilANewOne`（`webhook_secret_key_test.go`） | 换签名密钥之后 `secret_available` 为 false；新密钥下换密钥 → true，指纹是新的、密文以新的解得开 | `t11-secret-key` 0 |
| `TestEachWriteOfAWebhookSharesItsWorkspaceFirst`（`webhook_locks_test.go`） | R11 的锁序：另一事务持工作区的行时写在等它、期间不持 Webhook 的行；持 Webhook 的行时写在等它、期间只持工作区的 `FOR SHARE`（日志里请求在 `ShareDirectoryWorkspaceByID` 与 `LockWebhook` 上等）；建只有前一相，共 7 格 | `t11-locks` 0 |
| `TestAWebhookIsPurgedSixtyDaysAfterItsDeletion`（`webhook_purge_test.go`） | K8 的管理一半：删除之后 59 天仍在，61 天物理删除，未删的与删于 59 天内的都在 | `t11-purge` 0 |

- 15 个变异都红（plan 13、另 2），见 §4.7；接管一半的变异在 T6（领域）、T8（用例）、T11（组合）三层各有：`t6-mut-takeover`、`-noop-takeover`、`-takeover-clears`、`-regen-restore`；`t8-mut-change-keeps-owner`、`-regen-keeps-owner`、`-delete-owner`、`-noop-takeover`；`t11-mut-takeover`、`-regen-takeover`、`-delete-transfer`。
- **扫查**：`t11-scan`（`-run 'Webhook|Purge|Deleting'`）63 个顶层 PASS、1 个照旧跳过（`TestPurgeScale`，要 `NERVE_PURGE_SCALE`），含 T11 的九个、T10 的四个与删除、清理的守卫。

### 4.7 各 Task 的 RED、GREEN 与变异

“变异”一栏都 `restored=yes`、exit 1、没有编译错（作废的除外）；失败处详见台账的行。

| Task | 守的性质 | RED | GREEN | 变异 → 失败处 | 作废与重跑 |
|---|---|---|---|---|---|
| T3 | 固定表八项先于白名单、嵌入的也查、重叠即构造错；`ExactLocal`；`Admit` 查每个候选、分出解析不出、尊重 `ctx`、不拨号 | `t3-red`（编译：`Admit`、`ErrUnresolvable`、`ExactLocal`、`fixedEntry`、`fixedDeny`、`newPolicy` 的参数；全集 `t3-red-all-2`） | `t3-outbound-2`（635）、`t3-outbound-compare-2`、`t3-scan`（8）、`t3-archtest-2`、`t3-lint-go-2` | 21 个（plan 13、另 8，`-2`）：`fixed-after-allow` → 绕过构造的 15 格与 Azure 白名单一格；`fixed-embedded` → `Embedded/outer_allowed` 10 格；`fixed-entry`（删 Azure）→ 24 格；`fixed-v4compat` → 21 格；`overlap` → 38 格；`overlap-loopback` → 10 格；`exact` → 9 格；`loopback`、`unspecified` → 各 3 格；`admit-first` → 3；`admit-class` → 3；`admit-ctx` → 2；`admit-dial` → 3；另六项各删一行（链路本地 v4 8 格、v6 8、阿里云 6、AWS 元数据 4、EKS 4、GCP 6）；`option` → `TestExactLocalOption/exact_local`；`admit-limit` → `lookup_limit` | `t3-red-all`；第一轮 21 张（`admit_test.go` 修卫生之前） |
| T4 | `webhook.allow_cidrs` 的四条、profile 的值、日志 | `t4-red`、`-2`（编译）；`t4-red-validate`（拒的 78 格答 `<nil>`） | `t4-config`（431）、`t4-config-compare`、`t4-scan`（53）、`t4-lint-go`、`t4-keywords` | 7 个（plan 3、另 4）：`unspecified` → 24 格；`mapped` → 18 格；`prod` → `Loads` 的 6 格；`network` → 12；`parse-2` → 24；`log` → 2；`test-profile` → `TestBuiltInProfiles/test` | `t4-mut-parse`（编译） |
| T5 | 附加数据、nonce、版本、purpose 与签名密钥的隔离、指纹、不印密钥、一种错 | `t5-red`（编译） | `t5-identity`、`-2`（535）、`t5-scan`（217）、`t5-archtest`、`t5-lint-go`、`-2`、`t5-keywords`；探针 `t5-probe-print` | 13 个（plan 5、另 8，定稿上 `-2`/`-3`）：`aad` → 4 格；`nonce` → `NoncesAreFresh`；`version` → 2；`purpose` → 4；`format-3` → Format 表 16 行；`key-field` → 6 行 “shows the sealer's key”；`aad-both` → 3；`nonce-unbound` → 3；`auth-error` → 7；`short` → `cut_short`（panic）；`keyid-key` → 4；`one-error` → 3；`facade-purpose` → 1 | `t5-mut-format`（编译）；第一轮 13 张 |
| T6 | 规则表；规范化的每条与每种拒绝；IDNA 的适配器；密钥的形状；`Apply`、`Regenerated` 的接管与状态 | `t6-red`（两个包没有非测试文件；规则表少两行） | `t6-domain`、`-2`、`-3`（80；加 access 105）、`t6-rules`（25）、`t6-archtest`（54）、`t6-actions`（9）、`t6-lint-go-2`、`-3`、`t6-keywords`；探针 `t6-probe-idna`、`-2` | 47 个（plan 13、另 34）：规范化 26 个（默认端口、片段、大小写、非 ASCII、IDNA、IPv6 规范写法、端口的前导零、去空白、必填、协议、凭据、zone、IP 字面量不经 IDNA、空端口、端口 0、端口范围、默认端口分协议、IDNA 的错、主机字符、空主机、路径重建、权威部分的终点、长度、按原串计长、层规则等）→ `TestNormalizeURL*` 各格与 archtest；状态 10 个（`takeover` → 14 处、`noop-takeover` → 16、`reenable` → 4、`regen-restore`、`takeover-clears`、`regen-other`、`secret-available`、`updated`、`patch-field`、`regen-key`）；密钥 3 个；适配器 5 个；`rule`、`rule-read` → `TestEveryRuleDecidesItsCells`；`actions` → `TestEveryActionHasARuleAndEveryRuleAnAction` | `t6-mut-path-rebuilt`（编译）；`t6-lint-go`（exit 2，ST1018）；47 个都跑在定稿之前的字节上、没有重跑（整分支审查观察 2）：`adapter/idna/idna_test.go` 那时 U+200D 是原样的字符（把提交的文件里唯一的转义换回字符，sha256 恰是快照里的 `8b9c835f73…`），`domain/url.go` 是 T6 提交之前的字节（台账记的是只改了 `normalHost` 说明的半句；旧字节没有留，旁证是 26 个变异的旧串在提交的 `url.go` 里都恰好出现一次）；`t6-mut-non-ascii` 的旧串在 T6b 之后已不存在，它守的性质由 `t6b-mut-uri-check` 钉着 |
| T6b | 路径与查询只收严格的 RFC 3986 与合式的 `%HH` | `t6b-red`（新的 29 格全红） | `t6b-domain`（113 = 13 + 100）、`t6b-lint-go`、`t6b-keywords` | 6 个（主控要的 2、另 4）：`uri-check` → 29 格与 Refuses 6 格；`percent` → 5；`percent-second` → 1；`hex-case` → 1；`uri-chars` → 24；`uri-subdelims` → 1 | — |
| T7 | 表、约束与索引；订阅者在删除的事务里盖章；清理一步与次序；授权 | `t7-red-schema`、`-migrations`、`-adapter`、`-app`、`-boot`（14 / 38 / `webhooks`） | `t7-migrations`（202）、`t7-module-2`（124）、`t7-archtest`、`t7-boot`（116：113 过、3 跳）、`t7-scan`（72）、`t7-scan-publisher`（8）、`t7-purge-guards`、`-list`（46）、`t7-purge-scale-2`、`t7-files-drill`、`t7-lint-go`、`t7-keywords`、`t7-gen-check` | 16 个（plan 10、另 6）：`reason-check`、`unique-partial`、`url-ascii`、`ciphertext-len` → `TestWebhooksSchema` 的反例与名字；`forget-by` → 删除守卫 `:134`、`:155`；`forget-pool` → `TestADeletionRefusedAtItsCommitChangesNoRow`；`no-subscriber` → 14 → 13 与删除守卫；`shape` → panic，`shape-zero` → `the_zero_deleter`；`no-step` → 目录 “webhooks has 0 cleaners”；`app-purge` → 模块次序；`grant` → 授权文件的守卫；`purge-le`、`purge-pool`、`forget-deleted`、`forget-at` → 存储的格 | `t7-module`（夹具）；`t7-purge-scale`（§3 的 T7） |
| T8 | 先判定后查体、事务外 `Admit`、锁下再判定；空改不写不接管；真改与换密钥接管、删不接管；`Change` 不碰密文；密钥只此一次 | `t8-red`（编译） | `t8-app`、`-2`、`t8-archtest`、`t8-lint-go`、`-2`、`t8-build`、`t8-keywords` | 25 个（plan 6、另 19）：`admit-before-decide`、`body-before-decide` → 9 格；`admit-in-tx` → 11；`recheck` → 12；`no-share` → 9；`lock-pre` → 2；`read-decide` → 8，`read-action` → 3，`not-found` → 27；`aad-2` → 4；`secret-zero-2`、`secret-available-2`、`store-plaintext-2`、`regen-plaintext-2`、`key-id`、`regen-key-id`；`error-secret`；`noop-write-2`、`noop-takeover` → 11；`change-keeps-owner` → 10；`regen-keeps-owner`、`create-owner`、`delete-owner`；`update-secret` → 15；`update-url` | 三个编译不过的；`views.go` 的三个以 `-2` 在提交的字节上重跑，红的格同第一轮；算数的另 22 个跑时 `app/views.go` 是改说明之前的字节（`6cd50e94…`，提交的是 `fa7b01f4…`），被改的文件与全部测试文件是提交的字节，没有重跑（观察 2） |
| T9 | 只管未删的行；读不答密文；改不碰两列；换密钥不碰地址；锁与次序；409 的映射 | `t9-red`（编译） | `t9-adapter`（9）、`t9-archtest`、`t9-module`（55 个顶层）、`t9-lint-go`、`t9-build`、`t9-keywords`、`t9-gen-check` | 15 个（plan 4、另 11）：`unique-map`、`taken-any-2` → 409 的格；`deleted-filter`、`list-order` → 列表；`update-ciphertext`、`update-key-id`、`update-deleted` → 改的格；`find-deleted`、`find-locks`、`lock-deleted`、`lock-no-key`、`lock-pool` → 读与锁的格；`regen-deleted`、`regen-url` → 换密钥的格；`delete-deleted` → 删的格 | `t9-mut-taken-any`（编译） |
| T10 | 路由即契约；矩阵；工作区 `FOR SHARE`；地址的映射；封存的附加数据；契约的缺省；文案；e2e 的夹具 | `t10-red-http`（没有非测试文件）、`t10-red-matrix`（契约的六条路由未注册） | `t10-http`（258）、`t10-apitest`（363）、`t10-contract`（22）、`t10-ports`（3）、`t10-ports-share`、`t10-matrix`（3758）、`t10-matrix-lines`、`t10-actions`、`t10-archtest`、`t10-scan`（53）、`t10-web`、`t10-lint-web`、`t10-knip`、`t10-pages-scope`、`t10-e2e-stories`（12）、`t10-w3-lines`、`t10-keywords`、`t10-build`、`t10-lint-go`、`t10-gen-check` | 14 个（plan 4、另 10）：`route` → `TestAPIRoutesAreTheContractsOperations`；`rule` → 7 个 member 格；`rule-read` → 4 格；`share-slug`、`share-id` → `:144`；`addresses-map`、`addresses-raw`、`sealer-aad` → 端口的格；`default-active`、`default-kind`、`patch-active` → HTTP 的格；`message` → `error-messages.test.ts`；`furnish` → I21、W2（API）、W3（页面）；`furnish-w3` → W3（API） | — |
| T11 | K1、接管、K9、链接预览的接线、换签名密钥、锁序、60 天清理 | —（写完即过，以变异为证） | `t11-management`、`-takeover`、`-addresses`、`-2`、`-link-preview`、`-2`、`-secret-key`、`-locks`、`-purge`、`-scan`（63）、`-go-list`（807）、`-new-tests-json`、`-lint-go`、`-keywords`、`-build` | 15 个（plan 13、另 2）：`row-secret` → 行里有密钥；`patch-secret` → 管理九格与接管五格；`secret-available` → `:71`；`takeover` → 五格；`delete-transfer` → `deleting`；`fixed-2` → 168.63.129.16 一格与 `newApp`；`exact-local-2` → `127.0.0.0/8`；`allow-source-2` → 四格；`error-key-2` → 两格；`preview-client-2`、`preview-source-2` → 链接预览两格；`lock-order` → `updateWebhook` 一格；`no-step` → 61 天一格；`regen-takeover`；`idna-wiring` | 测试改进之前的六张第一轮 |
| 修复轮 | 原样的主机名在 IDNA 之前封长度；解析器答的映射地址解开再判、再拨，带 zone 的照拒；固定表第九项 | `fx-red-host-cap`（1025 字节一格：`asciiHost` 被调用一次、地址被存）；`fx-red-outbound`（第九项的各格、两个应放的映射回答在 `Admit` 与 `Get` 上都被拒） | `fx-domain`（261）、`fx-outbound`、`fx-outbound-compare`（668）、`fx-scan-outbound`（11）、`fx-matrix`（3758）、`fx-matrix-compare`、`fx-hook-tests`、`fx-apitest`、`fx-gen-check`、`fx-lint-go-1`、`-2`、`-4`；探针 `fx-probe-host-cap` | 7 个（`L/fx-mutations.py`）：`host-cap` → 1025 字节一格；`host-cap-bound` → 1024 字节一格；`unmap` → 应放的两行的 `admit`、`get` 四格；`unmap-admit` → 两格 `admit`；`unmap-resolve` → 两格 `get`；`unmap-zone` → `zoned` 的两格；`fixed-translated` → 表、两个实例 8 格、绕过构造 4 格、重叠 4 格、`Get` 的字面量一格 | — |

- **合计**：算数的变异 179 个（plan 73、另加 106），都被杀；作废的 7 张（都是编译不过：`t4-mut-parse`、`t5-mut-format`、`t6-mut-path-rebuilt`、T8 三张、`t9-mut-taken-any`）与改测试或说明之前的第一轮都留着；台账里变异的收据共 229 张（T3 42、T4 8、T5 27、T6 48、T6b 6、T7 16、T8 31、T9 16、T10 14、T11 21）。修复轮另 7 个都被杀（`fx-mut-*`，7 张），共 186 个。变异的驱动：T7、T8、T10、T11 的在 `L/t*-mutations.py`；T6、T6b、T9 的由修复轮从草稿区找回，逐字节拷成 `L/t6-mutations-recovered.py`、`L/t6b-mutations-recovered.py`、`L/t9-mutations-recovered.py`；T3、T4、T5 的没有找回（草稿区里的 `t5_mutate.py` 是 P2a 的），替换串只在台账的文字里；修复轮的在 `L/fx-mutations.py`。
- **按领域的扫查**都过：`t3-scan` 8、`t4-scan` 53 个 PASS、`t5-scan` 217 个 PASS、`t6-actions` 9、`t7-scan` 72、`t7-scan-publisher` 8、`t10-scan` 53、`t11-scan` 63（1 跳）；T8、T9 的 plan 没有单列扫查，新方法没有别的读者。
- **偶发与重跑**：本段本机没有因 README 的两种环境间歇重跑过。exit 非 0 而不是 RED、变异、对照或试验结论的收据，都是写手的命令、测试夹具或台账脚本的错，改正后另起标签重跑：`t1-pa-scope`、`t2-root-apitest-copy`、`t3-head-no-probe`、`t6-lint-go`、`t7-module`、`t11-head-no-probe`；`t7-purge-scale` 是停线（§3 的 T7）。T2 的 `t2-root-codegen-build`、`t2-fallback-kin`、lint 的几张 exit 1 是试验的结论或“没有规则”，`t2-root-apitest-control` 是预期失败的对照。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `5f0828b9` | 九张收据全 0、`inputs_unchanged`（2026-12-06T04:13:47Z 起）：`cp0-gen-check` 4.3 秒、`cp0-lint-go` 1.7、`cp0-test-shard0` 380.0（bootstrap 250.594）、`cp0-test-shard1` 419.5（414.911）、`cp0-test-shard2` 465.5（460.650；200 + 275 + 319 = 794，18 个 CPU，顶层 196 过 4 跳、274 过 1 跳、315 过 4 跳，三路没有 `--- FAIL`）、`cp0-lint-web` 4.9、`cp0-knip` 5.0、`cp0-test-web` 98.8（16 个任务，9 个缓存）、`cp0-build-e2e` 277.7（605 passed，4.6 分钟，无 flaky）。本段本机各路的比较基线 | 未推送 |
| 本机三路（主控，T10 之后、T11 之前） | `4959d5c4` | 三张收据全 0、`inputs_unchanged`（08:03:15Z 起）：`mid-test-shard0` 369.6 秒（bootstrap 237.196；200 个，196 过、4 跳）、`mid-test-shard1` 420.5（415.443；277 个，276 过、1 跳）、`mid-test-shard2` 475.8（470.076；321 个，317 过、4 跳）；共 798 = 794 + T10 的 4（桶 30、58 在第 1 路，61、71 在第 2 路）；没有 `--- FAIL`；跳过的都是要开关的规模与演练。以 `/usr/bin/grep -H` 逐个文件读 | — |
| T11 之后（主控） | `2206920f` | — | 分支 CI 1：47631249741 attempt 1，七个作业全绿（推送 2026-12-06T09:05:27Z，`PR:459`），见下表 |
| 检查点 1（`final.sh cp1`，T12 的 Step 2） | `93f86398` | 13 张收据全 0、`inputs_unchanged`（2026-12-06T09:25:16Z 起）：快核（`L/cp1-quick.sh`）`cp1-default-list` 605、`cp1-e2e-scope`（e2e 恰三个文件）、`cp1-web-scope`（web 恰四个文件）、`cp1-ci-scope`；门禁（`L/pages.txt` 为空，只跑门禁）`cp1-gen-check` 5.0 秒、`cp1-lint-go` 2.0、`cp1-test-shard0` 369.2（bootstrap 238.851）、`cp1-test-shard1` 426.0（420.781）、`cp1-test-shard2` 443.2（437.887；203 + 280 + 324 = 807，18 个 CPU，顶层 199 过 4 跳、279 过 1 跳、320 过 4 跳，三路没有 `--- FAIL`；以 `/usr/bin/grep -H` 逐个文件读）、`cp1-lint-web` 3.4、`cp1-knip` 2.8、`cp1-test-web` 111.9（16 个任务，9 个缓存）、`cp1-build-e2e` 315.3（605 passed，5.2 分钟） | — |
| 检查点 1 之后（主控） | `93f86398` | — | 分支 CI 2：47635527279 attempt 1，七个作业全绿（推送 2026-12-06T09:53:39Z），见下表 |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是基线的同一棵树（`2faee4f0` 与 `43e2f6c1` 同树），照抄 `SRa` §5（P2b 的 T1 以 `t1-pa-numbers-2` 从原件重算过），作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47589451673（P2a 最终分支 CI，`2faee4f0`） | 602 / 37 / 69 / 458 / 266.246，20261129.29.1 | 574 / 548 / 525.686，20261129.29.1 | 535 / 498 / 477.059，20261129.29.1 | 462 / 1 / 67 / 353 / 4 / 11，20261129.29.1 | 485 / 461，20261129.29.1 | 894 / 46 / 33 / 761，20261129.29.1 | 1175 / 24 / 53 / 1056，20261129.29.1 |
| 47592263330（P2a 合入后的 main，`43e2f6c1`，本段的基线） | 602 / 36 / 68 / 459 / 266.586，20261129.29.1 | 731 / 702 / 672.205，20261129.29.1 | 609 / 576 / 545.562，20261129.29.1 | 461 / 2 / 66 / 352 / 4 / 11，20261129.29.1 | 425 / 391，20261129.29.1 | 860 / 44 / 33 / 744，20261129.29.1 | 1021 / 24 / 41 / 906，20261129.29.1 |
| 47631249741（本段分支 CI 1，T11 之后，`2206920f`） | 602 / 33 / 61 / 476 / 270.066，20261129.29.1 | 690 / 658 / 631.754，20261129.29.1 | 559 / 533 / 509.497，20261129.29.1 | 600 / 2 / 87 / 462 / 5 / 15，20261129.29.1 | 423 / 395，20261129.29.1 | 867 / 27 / 37 / 758，20261129.29.1 | 1165 / 22 / 51 / 1048，20261129.29.1 |
| 47635527279（本段分支 CI 2，检查点 1 之后，`93f86398`） | 605 / 36 / 68 / 461 / 257.453，20261129.29.1 | 780 / 744 / 712.907，20261129.29.1 | 539 / 514 / 492.354，20261129.29.1 | 514 / 2 / 74 / 400 / 5 / 12，20261129.29.1 | 417 / 385，20261129.29.1 | 942 / 21 / 40 / 831，20261129.29.1 | 843 / 41 / 31 / 730，20261129.29.1 |
| 47643325470（本段最终分支 CI，修复轮之后，`d92d4d80`） | 749 / 50 / 94 / 575 / 307.215，20261129.29.1 | 766 / 734 / 703.180，20261129.29.1 | 551 / 515 / 492.930，20261129.29.1 | 663 / 2 / 93 / 520 / 6 / 18，20261129.29.1 | 639 / 611，20261129.29.1 | 1141 / 22 / 53 / 1022，20261129.29.1 | 1058 / 27 / 42 / 934，20261129.29.1 |
| 47646342444（P2b 合入后的 main，`d1db1682`，与 `d92d4d80` 同树） | 604 / 36 / 67 / 461 / 263.514，20261129.29.1 | 685 / 654 / 624.682，20261129.29.1 | 547 / 518 / 497.884，20261129.29.1 | 688 / 2 / 99 / 536 / 6 / 19，20261129.29.1 | 482 / 455，20261129.29.1 | 948 / 22 / 41 / 841，20261129.29.1 | 896 / 20 / 36 / 798，20261129.29.1 |

- **出处**：分支 CI 1 取自 `ci1-fetch`（2026-12-06T09:37:21Z，`L/ci-fetch.sh`，`gh` 只读；原件 `L/ci-ci1/` 的 `jobs.json`、作业日志与 `summary.txt`），分支 CI 2 取自 `ci2-fetch`（10:23:29Z，原件 `L/ci-ci2/`）；两行的数由修复轮的 `fx-ci-numbers`（`L/fx-ci-numbers.py`，照 `ci-summary.py` 的算法）从原件重算，与 `summary.txt` 相符。最终分支 CI 与 main CI 两行由 P2c 的 T1 回填，取自 `fin-ci-fetch`、`main-ci-fetch`（原件 `L/ci-fin/`、`L/ci-main/` 的 `jobs.json` 与作业日志），以 P2c 的 `t1-pb-numbers` 照同一算法重算（不经 `summary.txt`）；bootstrap 另以 `/usr/bin/grep -H` 逐个作业日志读过，作业与路以日志里的 `go-test-shard.sh "<k>"` 对应（P2c 的 `t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`）。秒数是作业与步骤起止之差的整秒；bootstrap 是日志里 `ok … internal/bootstrap` 一行；映像是日志里 “Image: ubuntu-24.04” 下一行的 `Version:`；顶层的过与跳数的是该路的标题行与 bootstrap 的 `ok` 行之间不缩进的 `--- PASS`、`--- SKIP`。
- **映像**：两次的十四个作业都在 20261129.29.1，与基线的两次相同；之后的最终分支 CI 与 main CI 的 14 个作业也是。
- **核**（两次相同的项）：三路的“第 k 路（共 3 路，桶 …）”是 807 个中的 203 + 280 + 324（4 个 CPU），等于 `t11-go-list` 与 T11 的预报，名单 cksum 依次 `609409434 7704`、`93730143 10543`、`908306569 12298`，与检查点 1 相同；顶层 199 过 4 跳、279 过 1 跳、320 过 4 跳，跳过的都是要开关的规模与演练；七个作业的日志都没有 `--- FAIL` 与 `FAIL` 行。13 个新的 bootstrap 测试都 PASS、在各自的路（§6）；新的单测随 server 的其他包在第 0 路（`platform/outbound`、`platform/config`、`identity`、`identity/adapter/signing`、`access/domain`、`migrations` 与 webhook 的五个包各有 `ok` 行）。web (1) 332 个文件 / 3816 条，web (2) 331 / 3482、各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，与基线相同；web (2) 的四步 skipped。lint 的档案缓存命中：没有下载一行，核对、解出两行在，不再存。e2e 两片 308 passed、302 passed（分支 CI 1 12.6、17.4 分钟，分支 CI 2 13.8、12.1 分钟），同基线的条数。`TestPermissionMatrix` 在 server (1)，Go 报 1.95s、2.07s，`=== RUN` 到 `--- PASS` 的墙钟 158.4、196.6 秒（`fx-matrix-wall`，`L/t12-matrix-wall.py`）。
- **占期限**（server、web 25 分钟，e2e 35 分钟；bootstrap 占 `go test` 的 1200 秒）：分支 CI 1 server (0) 40.1%（bootstrap 22.5%）、(1) 46.0%（52.6%）、(2) 37.3%（42.5%），web (1) 40.0%、(2) 28.2%，e2e (1) 41.3%、(2) 55.5%；分支 CI 2 server (0) 40.3%（21.5%）、(1) 52.0%（59.4%）、(2) 35.9%（41.0%），web (1) 34.3%、(2) 27.8%，e2e (1) 44.9%、(2) 40.1%；都未过八成。分支 CI 2 第 1 路的 bootstrap 712.907 秒、占 1200 秒的 59.4%，是至今见过最重的一格（基线 main 672.205 秒、56.0%），见 §6 的余量。
- **判别**（照 `SRa` §5，与前两行比）：
  - 分支 CI 1 对基线 main（`43e2f6c1`）：server 跑的代码不同（本段的 server 改动与 13 个新的 bootstrap 测试）；bootstrap 第 0 路 266.586 → 270.066 秒（+1.3%，三个新测试合计 1.40 秒），第 1 路 672.205 → 631.754（−6.0%，多了 5 个新测试、3.20 秒，反而少），第 2 路 545.562 → 509.497（−6.6%），第 1、2 路的差在 runner 的幅度里，看不出代码的份。web (1) 461 → 600 秒，Lint 66 → 87、Unit 352 → 462（约 1.31 倍）同比例；本段 web 只改三个文案文件与 `schema.gen.ts`，文件与条数不变，分支 CI 2 在同一份 web 代码上是 514 秒（Lint 74、Unit 400），多出的是 runner。e2e (2) 1021 → 1165（E2E 906 → 1048），分支 CI 2 在同一份 e2e 代码上 843（730），也是 runner；e2e (1) 860 → 867 相当。
  - 分支 CI 2 对分支 CI 1：两次之间只改了文档（`93f86398` 的四个文件），代码相同；server (1) 690 → 780（bootstrap 631.754 → 712.907，+12.8%）、e2e (2) 1165 → 843、web (1) 600 → 514 都只能是 runner。

## 6. 新测试的落路与余量

**新的顶层测试**（`t11-go-list` 对 `t2-go-list`：807 对 794，多 13、少 0；`L/t11-buckets.md`）。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；T10、T11 报的桶由 T12 逐个重算，都相同，三路按名单是 203 + 280 + 324。

| 测试（文件，Task） | 桶 | 路 | 本机：单跑 | 本机：`mid-` 的 `-v` | 本机：`t11-scan` | 分支 CI 1 / 2 的 `-v` |
|---|---|---|---|---|---|---|
| `TestAWebhookIsPurgedSixtyDaysAfterItsDeletion`（`webhook_purge_test.go`，T11） | 0 | 0 | 0.03 | —（`mid-` 时还没写） | 0.02 | 0.06 / 0.04 |
| `TestAWebhooksSecretIsAnsweredOnceAndStoredOnlySealed`（`webhook_management_test.go`，T11） | 1 | 0 | 0.19 | — | 0.19 | 0.23 / 0.25 |
| `TestTheLinkPreviewNeverGetsTheWebhookAllowList`（`webhook_link_preview_test.go`，T11） | 4 | 0 | 0.83 | — | 0.86 | 1.11 / 1.01 |
| `TestWebhookAddressesNameTheModulesRefusals`（`webhook_ports_test.go`，T10） | 30 | 1 | 0.00（不起库） | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestAWebhooksURLIsComparedAndCountedOnceNormalized`（`webhook_management_test.go`，T11） | 44 | 1 | 0.16 | — | 0.15 | 0.27 / 0.34 |
| `TestEachWriteOfAWebhookSharesItsWorkspaceFirst`（`webhook_locks_test.go`，T11） | 47 | 1 | 1.99 | — | 1.21 | 2.55 / 4.12 |
| `TestANewSigningKeyLeavesAWebhooksSecretUnavailableUntilANewOne`（`webhook_secret_key_test.go`，T11） | 51 | 1 | 0.17 | — | 0.17 | 0.38 / 0.36 |
| `TestWebhookSealerSealsWithTheWebhooksID`（`webhook_ports_test.go`，T10） | 58 | 1 | 0.00（不起库） | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestTheWebhookPortsShareTheWorkspaceRow`（`webhook_ports_test.go`，T10） | 61 | 2 | 1.28（含包内第一次起库） | 0.03 | 0.03 | 0.17 / 0.04 |
| `TestWebhookAllowCIDRsAreTheWebhookInstancesOwn`（`webhook_addresses_test.go`，T11） | 68 | 2 | 0.27 | — | 0.50 | 0.57 / 0.61 |
| `TestWebhookAddressesOfTheWebhookInstance`（`webhook_ports_test.go`，T10） | 71 | 2 | 0.00（不起库） | 0.00 | 0.00 | 0.00 / 0.00 |
| `TestAWebhooksAddressIsCheckedWhenItIsCreatedAndChanged`（`webhook_addresses_test.go`，T11） | 83 | 2 | 1.32（含包内第一次起库） | — | 0.18 | 0.28 / 0.24 |
| `TestAnotherAdminsChangeTakesAWebhookOver`（`webhook_takeover_test.go`，T11） | 86 | 2 | 0.18 | — | 0.28 | 0.31 / 0.36 |

（秒。“单跑”：T10 的四个取 `t10-ports`、`t10-ports-share`，T11 的九个取 `t11-new-tests-json` 的 `Elapsed`，九个同一进程；分支 CI 是 Go 在作业日志里报的秒数，`fx-ci-numbers`。）

- **每一路**（本机，“单跑”的合计 / `t11-scan` 的合计，T10 的两个在后者里取 `mid-`）：第 0 路 3 个（T11）1.05 / 1.07 秒；第 1 路 5 个（T10 2、T11 3）2.32 / 1.53 秒；第 2 路 5 个（T10 2、T11 3）3.05 / 0.99 秒，前者有两个各含包内第一次起库；分支 CI 1 / 2 的合计是第 0 路 1.40 / 1.30 秒、第 1 路 3.20 / 4.82 秒、第 2 路 1.33 / 1.25 秒。`TestPermissionMatrix` 仍是一个顶层（第 1 路），54 格在它里面：本机 `cp0-test-shard1` 1.67s、`mid-test-shard1` 1.65s，分支 CI 1、2 1.95s、2.07s。
- **单测**（不在 bootstrap，随 server 的其他包在第 0 路）：`platform/outbound`（13 个新顶层）、`platform/config`（3 个）、`identity/adapter/signing` 与 `identity`（8 个）、`access/domain`（规则表的两行）、`migrations` 的 `TestWebhooksSchema`，与新的 `webhook` 模块五个包（`domain`、`adapter/idna`、`adapter/postgres`、`app`、`adapter/http`，`t10-http` 258 个 PASS）。
- **本机三路**：`mid-` 对 `cp0` 的 bootstrap 是 237.196 对 250.594（−5.3%）、415.443 对 414.911（+0.1%）、470.076 对 460.650（+2.0%）；T10 的四个在 `mid-` 的 `-v` 里合计 0.03 秒。T11 的九个之后，检查点 1 的本机三路 bootstrap 238.851 / 420.781 / 437.887 秒（对 `mid-` +0.7%、+1.3%、−6.8%）。
- **余量**：基线的 main CI 47592263330 第 1 路 bootstrap 672.205 秒、占 `go test` 期限 1200 秒的 56.0%，是 P2a 见过最重的一格（`SRa` §9 第 7 条）；本段在第 1 路加 5 个、本机合计约 2.3 秒。分支 CI 的第 1 路：分支 CI 1 631.754 秒（52.6%）、分支 CI 2 712.907 秒（59.4%），两次的代码相同、差在 runner（§5），后者是至今最重的一格，仍在八成之下，交 P2c 的估计（§7 第 10 条）。`SRb` §6.1 估到 P8 的比值不重算：照 spec，估计在 P2c 之后照 `SRb` §6.1 的算法更新，本段只记（§7）。

## 7. 交给 P2c–P8 与收尾

照 spec §5，加上台账里交出来的几件。每条写“去处”；标“建议”的由主控定。

**给 P2c**：

1. **`webhooks:` 根**（§4.1，主控 `PR:111`）：只写在 `api/openapi.yaml` 的根，负载的形状放 `api/modules/webhook.yaml` 的 `components`；模块文件不放 `webhooks:`。oapi-codegen 不为只被 `webhooks:` 引用的形状生成 Go 类型：渲染用 P2c 自己的类型、以 `apitest` 的 `validateSchema` 钉住与契约一致，或只在 webhook 模块的 `oapi-codegen.yaml` 开 `skip-prune`（对整个模块文件生效，`t2-root-codegen-rootonly-noprune`）。去处：P2c。
2. **出站 webhook 的写作规则**：`apitest` 的三条作者规则与 `apitest.Main` 只走 `Paths` 与 `Components`，看不到 `webhooks:` 下的项；照 operation 的规则套上去有 4 处违规（没有 `security`、没有 `x-problem-codes`、没有 tag、没有 Problem 的 `default`），要为出站的 webhook 定适用的规则（改规则去走 `doc.Webhooks`）；`api/redocly.yaml` 没有配规则（以 `recommended` 比只多 `security-defined` 一条，写 `security: []` 应可消、未试）。去处：P2c（规则）、P3b（lint 与文档页）。
3. **`webhook_logs` 与删除守卫**：设计 `D:237` 的“不在守卫的范围”对 `webhook_logs` 不成立——`D:230` 删去了它的 `workspace_id`，删除守卫的 `keysTo` 对只经别的表挂在工作区下、自己没有外键的表直接失败（`BS/workspace_deletion_catalog_test.go:35-42`、`:92-95`），它也没有 `deleted_at`（`unstamped` 要这一列）。建表时定：给它 `workspace_id`，或照 `comment_reactions` 的先例扩守卫；`D:237` 随之改（R2）。去处：P2c。
4. **封存器的 `Open` 已备**：identity 的 `Sealer` 已有 `Open` 与它的测试（§4.3），P2c 把它加进 webhook 的 `Sealer` 端口；解不开即停用为 `secret_unavailable`（`D:128`），换密钥已会恢复（R6）。去处：P2c。
5. **投递时再判地址**：建与改时的 `Admit` 只是那一刻的判定，DNS 改指（重绑定）的窗口由投递时拨号的那一次检查挡；Webhook 的 `outbound` 实例已有固定拒绝表与 `ExactLocal`，POST 加在同一个实例上，拨号时的检查与 `Admit` 是同一个策略（R8）；两者取地址都经 `lookupHost`（解析器答的 IPv4 映射地址解开再判，拨的也是解开后的，修复轮）。去处：P2c。
6. **存的即发的**：路径与查询里原样的空格、`` "<>\^`{|} ``、`[ ]` 与坏的百分号转义已由 T6b 拒，存的地址只含 ASCII、主机已是 punycode（R4）；拨号用存下的规范化串，不再编码或解码（`net/http` 把查询串原样写进请求行）。去处：P2c。
7. **订阅者与查询**：排任务的查询用 `webhooks_workspace_id_active_idx`；投递的订阅者加进 `BS/event_subscribers_test.go` 的表（第 15 行），第二格照 `SRa` §7 第 4 条改写。去处：P2c。
8. **所有者是否仍是有效管理员**：以 `shared.Authorizer` 判 `webhook.write`（`D:276`），规则在 T6 已有；`consecutive_failures`、`disabled_reason` 的写由投递做，PATCH 的开已清零（R6）。去处：P2c。
9. **re-105 o10 的四件**：`outbound` 的 UA 今天定死为链接预览的（`PF/outbound/client.go:87`），Webhook 的实例要自己的；`localhost` 解析出两族地址、会被拒，本地接收端用 `127.0.0.1` 的字面量（hosts 文件里的 IPv4 名字在 Go 的解析器下以映射地址回来，修复轮起解开再判，不再因此一律被拒）；每个工作区的 Webhook 没有上限、列表不分页，要不要上限 P2c 或之后定；改密码、吊销会话不影响 Webhook（按所有者，不按凭据），是预期。去处：P2c。
10. **写入基准与 server 三路的估计**：照 `SRa` §7 第 7、8 条（P2c 测时与基线交替跑；投递全链加完之后照 `SRb` §6.1 更新估到 P8 的比值）；本段分支 CI 2 的第 1 路 bootstrap 712.907 秒、占 1200 秒的 59.4%（同代码的分支 CI 1 是 631.754 秒），估计时计入 runner 的这个幅度（§6）。去处：P2c。

**给 P3a**：

11. **矩阵的两个文件**：`permission_matrix_test.go` 仍 452 行（本段只改了 `matrixRows` 那一行）、`permission_matrix_seeded_test.go` 仍 430 行（三处净 0）；拆分照 M7-M8-08.3* 在 P3a（R10）。去处：P3a。

**给 P3b**：

12. **文档页与 lint**：`webhooks:` 的试验与 `redocly lint` 的前后命中（§4.1、第 2 条），文档页照它显示负载。去处：P3b。
13. **主机名里的 `_` 与 `--`**：主机名一律经 IDNA 的 `Lookup`，含 `_` 的（如 compose 的服务名）与第 3、4 位是 `--` 的（如 `r3---sn-…`）答 `webhook.url_not_allowed`，`net/http` 其实拨得出；主控定保持严格（`PR:269`），文档提一句；契约 `WebhookURL` 的说明已写明标签的规则（修复轮，整分支审查观察 3）。去处：P3b（与第 15 条的 P4 同一件）。

**给 P4**：

14. **接口与接管**：接口的形状与码（§4.5）；空改不接管（R5），接管的提示要看有没有改动；PATCH 里的 `url` 与原值相同也要过 `Admit`、可能答 422，页面只发改了的字段（re-105 o11）；换密钥对 `secret_unavailable` 的恢复（R6）；`owner_not_admin` 在接管之后照旧留着（re-105 m2）；Unicode 主机在回答里是 punycode；文案是最小的。缺 `url` 键（与字段为 null、多余的字段）是请求体的结构，由 bodyshape 先答 400、不调用用例，所以成员发 `{}` 得 400 而不是 403，spec §2.6 的“缺地址即 `required`”只对空白的串成立（整分支审查观察 3）；“保存后你成为所有者”的提示连同当前的地址一起显示——另一位管理员把地址改成他的接收端之后，任何一次真改动都把这个带着他的地址的 Webhook 接回自己的可见之下，回答里能看的只有 `url` 与 `owner_id`（观察 4）。去处：P4。
15. **表单的说明**：地址只含 ASCII，路径与查询里的空格、非 ASCII 等要百分号编码；主机名含 `_` 或第 3、4 位为 `--` 的不收（第 13 条）。去处：P4。

**给 P7b（README）**：

16. **`webhook.allow_cidrs` 与地址**：只收网络写法的 CIDR，拒 IPv4 映射与含未指定地址的前缀；本机地址只认恰好的 `/32`、`/128`；与固定拒绝表重叠即 `serve` 不启动——别的子命令照常、链接预览不受影响；含固定表地址的段如 `100.64.0.0/10`、`fd00::/8` 不能整段列；接口地址是启动时的快照，容器里的“本机”只是容器自己（re-105 o5、m6）；地址只含 ASCII、严格的 RFC 3986，要百分号编码；dev、test 的签名密钥是临时的，重启之后全部 Webhook 显示密钥不可用、要换密钥（`D:140`）；签名密钥从此是备份的一部分（`D:141`）；NAT64 的本地段 `64:ff9b:1::/48` 或自定的 NAT64 前缀列进 `webhook.allow_cidrs` 时，内嵌的 IPv4 不再检查（策略不猜它的位置，`policy.go:93-95`），固定表与特殊地址段都管不到它（整分支审查观察 1）；接收端的名字可以由 hosts 文件给出（修复轮起映射写法解开再判）。去处：P7b。

**给 P8**：

17. **文档同步**：差异清单与总体设计（`v0-design.md:515-519` 的 Webhook 一段由 P2c 之后的 P8 改）。去处：P8。

**给整分支审查**：

18. **`identity/adapter/signing/keys.go:1-5` 的包说明**只说签名与 MAC，没提本段加的封存器（T5 的名单之外，主控 `PR:202`）。去处：本段的整分支审查与修复轮（§9）；修复轮已改（`ca39d7e0`，次要 2）。

**给 P2–P8 各段**：

19. **记 CI** 照 `SRa` §5 与本记录 §5（按作业、关键步骤与各自的映像，以判别法分 runner 与代码；新测试落哪一路由名字的桶与切点表定）；新写的测试守 P1b spec §2.3 的日期规则；代码里引本段的 spec 写“M8 P2b spec”（M7 有同名的 P2b、P2c）。去处：各段。

**收尾**：

20. **交接**：本段没有交接行（`D:430`），没有 `status` 要改。spec §7 “告知负责人”的 R5（空 PATCH 与改成原值的不写、不接管）由主控在汇报里告知负责人。去处：主控。

## 8. 文档

- **T1**：P2a 阶段记录的状态行、`:8`、§3 的 T5（`:104`）与 T7（`:116`）各一处、§5 的作业表加最终分支 CI 与 main CI 两行（出处、映像两条各加一句）、§7 第 9 条的半句、§8（P2b 的 T1 回填一条）、§9 的引言与第 3–8 条；`MOD/issue/app/triage_intake.go:61` 的 “M7 P2a spec R6”（只动注释）；P2a spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2a plan 的抬头（步骤不勾）；设计 `:450`、`:515`、`:516`（行内改，766 行不变）；本记录的骨架。数都由 `t1-pa-numbers-2` 从 P2a 的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读。
- **T7**：`docs/v0/plane-diff.md` 二·按表在 `intake_issues` 之后加 `webhooks`（M8/P2b）一行（739 → 740 行）。
- **代码里的说明**（随各 Task 的提交）：新写的引文一律写 “M8 P2b spec”；`WH/module.go` 的包说明写职责与 P2b、P2c 的分工；`NormalizeURL` 的说明写清不单写的两步由谁兑现（§3 的 T6）。
- **T12（本段的文档提交，Step 1 交写手）**：
  - `docs/v0/plane-diff.md`：三·接口差异在“个人访问令牌的路径”之后加“Webhook 的管理接口（M8/P2b）”一行；四·行为差异在 M7/P4 的末行之后加“Webhook 的管理（M8/P2b）”一行（Plane 一侧照 v1.4.2 的源码写，与 spec §6 的说法有出入，见 §3 的 T12）；原有的“Webhook 负载”一行是 P2c 的，不动。740 → 742 行。
  - 本记录的状态行、`:8` 与 §1–§8；§5 的分支 CI 1、检查点 1、分支 CI 2，§6 的分支 CI 一栏与 §9 留作待回填。
  - 设计：`:256` 的 “（422 字段错误）” 行内改为 “（422，带模块码的问题）”（re-105 o3）；§14 的 P2b 一行（`:516`）照进度改，仍是“进行中”，指向本记录；都是行内改，设计仍 766 行。
  - P2a 阶段记录（`SRa`）：§1 的 Task 表末行与 §9 第 2 条的“修复轮的文档提交（SHA 见台账）”改为 `2faee4f0`（`git rev-parse 2faee4f0` = `2faee4f0a4332313fbf1cecd781a965443e09091`，“docs(M8/P2): P2a 修复轮——阶段记录补整分支审查、修复轮与交替的写入基准，回填的几处理齐”，父 `08f7e514`，即修复轮三个代码提交之后的文档提交）；P2b 的 T1 写手的偏离 3（`PR:74`、`:82`），在 plan 的 3 个文件之外，主控准；行内改，仍 428 行。
- **修复轮**（修复轮的文档提交，§9 第 2 条）：
  - 本记录：状态行、`:9` 的缩写（`SRb`）、§1 的改了什么、做法第 2 条、测试的数与 Task 表、§3 的 T8 与整分支审查之后的两条、§4.2、§4.4、§4.5、§4.7、§5 的三行与作业表两行与核、§6 的分支 CI 一栏与余量、§7 第 5、9、10、13、14、16、18 条、本条、§9；整分支审查次要 3 的五处事实与观察 2 的话都改实。
  - 设计：`:148` 的固定拒绝表加第九项 `::ffff:0:0:0/96`，`:516` 写九项与 CI、审查、修复轮的进度；行内改，仍 766 行。
  - spec（主控准，派单点名）：状态行加一句、§2.3 的 `:71` 加第九项、`:75` 的证明与 §4 的 A3 写九项；行内改，仍 278 行。
  - 差异清单：四·行为差异“Webhook 的管理”一行的“固定拒绝表八项”改为九项（加 RFC 2765 的 `::ffff:0:0:0/96`），行内改，仍 742 行（派单没有点名，事实跟着代码改）。
  - 代码里的说明随各自的提交：`signing/keys.go` 的包说明、`config.yaml` 的一句、契约 `WebhookURL` 的主机名规则（`ca39d7e0`），`url.go`、`client.go`、`fixed_deny.go` 的新说明（`9c0c4a16`、`f7a31cf2`）。
- **P2c 的 T1**（2026-12-06，P2b 限定复审之后主控的 Ruling `PR:515` 交来）：本记录的状态行、`:8`、§3 的修复轮一条（主控裁定里上界的理由改实）、§4.2 的三处（重叠的格数注明 T3 时、修复轮一条的半句、`config.yaml` 的六行注释）、§4.5 的 445 行、§5 的作业表两行与出处、映像两条各一句、本条、§9 的引言、第 2 条（常量说明的理由）与第 3–8 条；P2b spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2b plan 的抬头（步骤不勾）；设计 `:451`、`:516`、`:517`（行内改，766 行不变）。代码与契约的说明随 P2c 的 T1 的提交：`WH/domain/url.go` 的 `maxRawHostBytes`（只动注释：上界封的是转换的代价，合法的名字极少到得了，到了的答 `url_not_allowed`）、契约 `WebhookURL` 的“第 3、4 个字节，按 UTF-8 计”（重生成 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go` 的类型说明与 `schema.gen.ts`）、`PF/outbound/admit.go` 的说明重排。数都由 P2c 的 `t1-pb-numbers` 从本段的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pb-fin-boot`、`t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`）。范围外 1 的修（`parseTarget` 的主机上界与 `MaxResponseHeaderBytes`）在 P2c 的阶段记录。
- **没有改的**：
  - spec、plan 的正文（修复轮主控准改的 spec 三处见上）：§3 记下的出入（T2 的“任一项不过即退”、T4 的 `t4-mut-prod`、T5 的两个变异、T7 的 `purge_scale_test.go`、T8 的 `ForgetStore`、T9 的 5 个文件、T11 的 IP 字面量、spec §6 的 Plane 一句等）照留，是计划原文；
  - `docs/v0/frontend-changes.md`：页面不变（R14）；
  - `v0-design.md:515-519`：P8 的文档同步（§7 第 17 条）。
- **检查**：`t12-doc-links`（`doc-links.py`）、`t12-keywords`（`node tools/keywords.mjs`）、`git diff --check`，结果见台账；修复轮的文档提交之前 `fx-doc-links`、`fx-keywords`、`fx-diff-check`。

## 9. 审查与集成

整分支审查与修复轮（第 1、2 条）在本段写；限定复审、终检与最终分支 CI（第 3–5 条）照主控的 Ruling（`PR:515`）与合并、main CI、归档（第 6–8 条）一起由 P2c 的 T1 回填（plan “之后”第 4 条）。

1. **整分支审查**（`fable`，只读，2026-12-06；范围 `43e2f6c1..93f86398`，14 个提交、128 个文件 +11842 −138）：**修正后可合并**，严重 0、重要 1、次要 3、观察 6。原文在台账的 `review-whole-branch.md`。
   - 重要 1：主机名的 IDNA 转换在任何长度检查之前（`WH/domain/url.go` 的 `normalHost` 先于 `NormalizeURL` 的长度检查，`WH/adapter/idna/idna.go` 的 `Lookup.ToASCII` 先于标签与总长的检查），punycode 的代价是不同码点数 × 码点总数；审查者的探针（`L/probes/review-wb-url/big/`）：约 1 MB 的主机（2 万个不同的汉字、共 34 万个码点）占一个核 22.957 秒，取消不了；能建工作区的账户都发得出。
   - 次要 1：Go 的解析器读 hosts 文件时把 IPv4 名字答成映射地址，`Admit` 与链接预览的拨号一律拒、白名单也救不了（拒得多了，不是口子）。次要 2：`signing` 的包说明没有跟上封存器（§7 第 18 条交来）。次要 3：本记录的五处事实（§1 做法第 2 条、§7 第 9 条与 §4.4 的行号、§3 的 T8 的数、`SRb` 没有定义）。
   - 观察 1：`::ffff:0:0:0/96`（RFC 2765）既不在特殊地址段与固定表、也不解开，没有白名单时 `::ffff:0:7f00:1` 过得了策略；`64:ff9b:1::/48` 列进白名单时内嵌的 IPv4 不解开。观察 2：T6 的 47 个与 T8 的 22 个变异跑在定稿之前的字节上；T3、T4、T5、T6、T6b、T9 的驱动不在台账。观察 3：主机名的严格与请求体的结构在契约里查不到。观察 4：接管的固有性质，给 P4 的提示用。观察 5：未指定地址“恰好的 /32”在配置里写不出来。观察 6：测试里可以顺手理齐的小处（`hookAnswer` 与 `webhookAnswer`、`seeded` 的折行、`lock-order` 只红一格、K1 在组合一级的层次）。
   - 核过而没有问题的（原文 §3）：简报点名的绕法（大小写、尾点、端口、用户信息、IDN、全角、数字写法的 IP、`::/96`、映射前缀）以探针试过都越不过；179 个算数的变异逐个核过（被改的都只是点名的文件，红的都是所守性质的测试，还原属实）；封存器、密钥只此一次、权限与接管、锁序、删除图与清理、契约与矩阵、文档的事实。
   - 主控（台账的“Ruling（主控，修复轮）”，`PR:476`）：见 §3 的修复轮一条。代价：修复轮多几处，T12 之后多一轮检查。
   - 门禁：检查点 1 已在同一 HEAD `93f86398` 全合（§5），即审查的门禁，不另跑 `rv-gate`（主控，`PR:474`）。
2. **修复轮**（实现者，起点 `93f86398`；代码四个提交 `9c0c4a16`、`f7a31cf2`、`ca39d7e0`、`6aedcf29`，加修复轮的文档提交；没有推送）：
   - 重要 1（`9c0c4a16`）：`WH/domain/url.go` 的 `normalHost` 在调 `asciiHost` 之前拒原样超过 `maxRawHostBytes`（1024）字节的主机名，答 `ErrURLNotAllowed`（同适配器今天对过长名字的回答），IP 字面量那一支在前，拒的次序别处不变；常量的说明写 253 × 4 ≈ 1012 的理由（漏了 NFC 的合成，限定复审次要 1；P2c 的 T1 改为上界封的是转换的代价，合法的名字极少到得了，到了的答 `url_not_allowed`）。`url_test.go` 的 `TestNormalizeURLRefusesALongHostBeforeIDNA` 两格，不靠计时：1025 字节时假的 `asciiHost` 一次没被调用、答 `url_not_allowed`，1024 字节时被调用一次、照常存。RED `fx-red-host-cap` → GREEN `fx-domain`（webhook 五个包 261 个 PASS）；探针 `fx-probe-host-cap`：真的适配器下，审查者那个约 1 MB 的主机 2.46 毫秒答 `url_not_allowed`。
   - 次要 1 与观察 1（`f7a31cf2`）：`PF/outbound/client.go` 的新帮手 `lookupHost` 把解析器的回答逐个 `Unmap()`（带 zone 的不动，照旧被拒），`Admit`（`admit.go`）与 `resolve`（`Get` 的拨号）都经它，判的与拨的都是解开后的 IPv4；固定表加 `::ffff:0:0:0/96`（九项）。新测试 `mapped_answer_test.go` 的 `TestAResolvedMappedAddressIsJudgedAndDialedAsIPv4`（注入的解析器，`Admit` 与 `Get` 各一格）：`::ffff:10.1.2.4`、白名单 `10.1.0.0/16` → 放、拨 `10.1.2.4:80`；`::ffff:169.254.169.254` → 拒；`::ffff:127.0.0.1`、Webhook 实例白名单 `127.0.0.1/32` → 放、拨 `127.0.0.1:80`，`127.0.0.0/8` → 拒；`::ffff:10.1.2.4%eth0` → 拒、不拨。`fixed_deny_test.go` 加第九行（两个实例与绕过构造的格）、重叠的 `::ffff:0:a00:0/104`、不重叠的 `::fffe:0:0:0/96` 与 `Get` 的字面量一格。RED `fx-red-outbound` → GREEN `fx-outbound`；名单比较与扫查见 §4.2。
   - 次要 2、观察 3、观察 5（`ca39d7e0`，只动说明与由契约生成的文件）：`signing/keys.go` 的包说明补封存与“Keys、MAC 或 Sealer”；契约 `WebhookURL` 加主机名标签的规则，`make gen` 重生成 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go`（类型说明的注释）与 `schema.gen.ts`；`config.yaml` 写明未指定地址没有写得出的恰好前缀。`fx-gen-check` 在提交之后过。
   - 观察 6（`6aedcf29`）：`hookAnswer` 加 `WorkspaceID`，矩阵的 `webhookOf` 改用它，`webhookAnswer` 删去（读者 3 → 0 行）；`fx-matrix` 仍 3757 格（3758 行含 `prepare`），格名与 `t10-matrix` 逐个相同（`fx-matrix-compare`）；用 `hookAnswer` 的四个组合测试 `fx-hook-tests` 都过。
   - 次要 3、观察 2 的话、观察 1 后半与观察 3、4 的交接：本记录与设计、spec、差异清单，见 §8 的修复轮一条；三份驱动找回进 `L`（§4.7 的合计）。
   - 变异 7 个都被杀、`restored=yes`（§4.7 的修复轮一行）。
   - 检查（台账，标签都以 `fx-` 起头）：`fx-red-host-cap`、`fx-red-outbound` exit 1 是 RED；其余都 exit 0：`fx-domain`、`fx-probe-host-cap`、`fx-lint-go-1`、`fx-outbound`、`fx-outbound-compare`、`fx-scan-outbound`、`fx-lint-go-2`、`fx-gen`（生成器，`inputs_unchanged` 为假）、`fx-apitest`、`fx-gen-check`、`fx-matrix`、`fx-matrix-compare`、`fx-hook-tests`、`fx-lint-go-4`、`fx-ci-numbers`、`fx-matrix-wall`；文档提交之前的 `fx-lint-go-5`、`fx-doc-links`、`fx-keywords`、`fx-diff-check`。
3. **限定复审**（没有参与 P2b 的 `fable`，只读，2026-12-06；范围 `93f86398..d92d4d80`，5 个提交、19 个文件 +294 −98，P2c 的 `t1-limited-range`）：**可合并**，修复轮之内严重 0、重要 0、次要 1、观察 2；另有修复轮范围之外的既有问题 1 条（审查者建议按重要处理）。原文在台账的 `review-limited.md`。
   - 次要 1：`maxRawHostBytes` 的理由漏了 NFC 的合成——`validateAndMap` 在映射之后做 NFC，分解写法的合法主机原样可过 1012 字节（探针 `review-ltd-host`：四种分解写法的主机 1133–2001 字节，修复轮之后都答 `url_not_allowed`）；实际的名字到不了 1024，结论不受影响，要改的是说明（`url.go:16-23`、本记录 `:150`、`:433`）。
   - 观察 1：契约 `WebhookURL` 的“第 3、4 位”，库（`golang.org/x/net/idna` 的 `validateLabel`）判的是 UTF-8 的字节，以非 ASCII 的字起头的标签与字面不一样（`üb--c.example` 收、`ü--c.example` 拒）。观察 2：本记录随修复轮过时的几个数（§4.2 的五行注释与重叠的 60 格、§4.5 的 439 行）、§4.2 修复轮一条可补的半句、`admit.go` 说明的版式。
   - 范围外 1：链接预览的重定向 `Location`（`PF/outbound/client.go:111-123`）与图标地址（`linkpreview/crawler.go:75-83`）的主机没有长度上界，`net/http` 拨号之前对它做同一个不看 `ctx` 的 IDNA 转换（探针 `review-ltd-redirect`：`parseTarget` 都收，5000 → 40000 个码点时 `RoundTrip` 在叫拨号之前用了 0.089 → 2.703 秒，超线性）；`transport.go` 没有设 `MaxResponseHeaderBytes`（默认 10 MiB）。是 M4/P7 的代码（`2a4a2196e`），本段没有引入，也没有让它变坏；够得到的是能给工作项、迭代或模块加链接的成员。
   - 核过而没有问题的（原文 §3）：重要 1 的位置与次序、上界处的代价（最坏约 0.6 毫秒）、长度检查之前的路径都是线性的；`lookupHost` 解开之后没有多放（6 种实例 × 18 个地址，0 处不同），带 zone 的照拒；第九项与各处的“九项”；7 个变异逐字节复现，30 张 `fx-*` 收据的快照与提交的树相符；§5 的三行与作业表两行从原件重算相符。
   - 主控（`PR:515`）：照 P1b、P2a 的先例本分支不再加提交，合并的 HEAD 即终检与最终分支 CI 的 HEAD `d92d4d80`。范围外那一条是安全项（负责人 12-02 定的 M8 范围含“每一项数据正确与安全”），交 P2c 的 T1 必做：`parseTarget` 拒过长的主机（一处封住 Webhook、链接、重定向、图标）、`transport.go` 设 `MaxResponseHeaderBytes`，各有格与变异；次要 1、观察 1–2 与本节第 3–8 条同交 P2c 的 T1（做法见 §8 的 P2c 的 T1 一条）。
4. **终检** `final.sh fin` @ `d92d4d80` exit 0（2026-12-06T10:51:00Z 起，与限定复审并行；`L/pages.txt` 为空，只跑门禁）：13 张收据都 exit 0、`inputs_unchanged`、HEAD `d92d4d80`——快核（`L/cp1-quick.sh fin`）`fin-default-list`（605）、`fin-e2e-scope`、`fin-web-scope`、`fin-ci-scope`；门禁 `fin-gen-check` 5.0 秒、`fin-lint-go` 1.8、`fin-test-shard0` 379.2（bootstrap 245.991）、`fin-test-shard1` 433.5（428.335）、`fin-test-shard2` 465.4（460.038；三路 203 + 280 + 324 = 807，顶层 199 过 4 跳、279 过 1 跳、320 过 4 跳，都没有 `--- FAIL`；以 `/usr/bin/grep -H` 逐个文件读）、`fin-lint-web` 24.6、`fin-knip` 2.5、`fin-test-web` 124.6（16 个任务、9 个缓存）、`fin-build-e2e` 326.7（605 passed，5.3 分钟）。数由 P2c 的 `t1-pb-numbers`、`t1-pb-fin-boot` 从收据与日志读出。
5. **最终分支 CI** 47643325470 @ `d92d4d80` attempt 1 全绿（推送 2026-12-06T11:20:47Z，`PR:516`；`fin-ci-fetch`，原件 `L/ci-fin/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 749、(1) 766、(2) 551 秒，web (1) 663、(2) 639，e2e (1) 1141、(2) 1058；占各自期限依次 49.9%、51.1%、36.7%，44.2%、42.6%，54.3%、50.4%，最重的是 e2e (1)，都在八成之下；三路的“中的 n 个”203 + 280 + 324 = 807、4 个 CPU，名单 cksum 同 §5 的核，顶层同第 4 条、没有 `--- FAIL`；bootstrap 307.215 / 703.180 / 492.930 秒（第 1 路占 1200 秒的 58.6%）；web (1) 332 个文件 / 3816 条，web (2) 331 / 3482 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，web (2) 的四步 skipped；lint 的档案缓存命中（没有下载一行，核对、解出两行在）；e2e 两片 308 passed（17.0 分钟）、302 passed（15.5 分钟）。
6. **合并**：主目录 main 上 `git merge --no-ff`（`merge(M8/P2): 合入 P2b Webhook 的管理`）= `d1db1682`（`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，父 `43e2f6c1`、`d92d4d80`，树与 `d92d4d80` 相同 `f6fee2bb…`，P2c 的 `t1-merge-facts`）；分支 `43e2f6c1..d92d4d80` 共 19 个提交、130 个文件 +12041 −141（同一张收据）；2026-12-06T11:55:04Z 推送 main（`PR:518`），远端 main 是 `d1db1682`（`t1-ls-remote-main`）。
7. **main CI** 47646342444 @ `d1db1682` attempt 1 全绿（`main-ci-fetch`，原件 `L/ci-main/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 604、(1) 685、(2) 547 秒，web (1) 688、(2) 482，e2e (1) 948、(2) 896；占各自期限依次 40.3%、45.7%、36.5%，45.9%、32.1%，45.1%、42.7%，最重的是 web (1)（台账 `PR:519` 写的“最重 e2e (1) 45.1%”以原件改正），都在八成之下；三路 807、顶层同第 4 条、没有 `--- FAIL`；bootstrap 263.514 / 624.682 / 497.884 秒（第 1 路占 1200 秒的 52.1%）；web 332 / 3816 与 331 / 3482；lint 的档案缓存命中；e2e 两片 308 passed（14.0 分钟）、302 passed（13.3 分钟）。与最终分支 CI 同树（第 6 条），差的只能是 runner：server (0) 的三个长步 50 / 94 / 575 → 36 / 67 / 461（0.72、0.71、0.80），第 1 路 Test 734 → 654（0.89）、bootstrap 703.180 → 624.682（0.89），第 2 路 515 → 518、492.930 → 497.884（1.01），web (1) Lint 93 → 99、Unit 520 → 536（1.06、1.03），web (2) Unit 611 → 455（0.74），e2e 的 E2E 1022 → 841（0.82）、934 → 798（0.85），两个方向都有，树相同已排除代码。P2b 完成。
8. **归档**：`archive.py create` 到 `.superpowers/sdd/M8-P2b-integration-20261206`（清单的 `head` 是 `d92d4d80`，`source_unchanged`）；P2b 的 worktree 与本地分支已删，远端分支核过已含于 main 之后删除（P2c 的 `t1-p2b-cleanup`：`git worktree list` 里没有 P2b 的，本地与远端跟踪的 `codex/m8-p2b` 都没有，`d92d4d80` 是 main 的祖先；`t1-p2b-remote-gone`：远端没有 `codex/m8-p2b*`，同一写法认得出 `main`）。P2c 的 T1 再 `verify` 一次（`t1-pb-verify`）：3815 个文件、4735 个成员、没有清单之外的路径。
