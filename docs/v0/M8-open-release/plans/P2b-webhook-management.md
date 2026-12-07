# M8 / P2b plan：Webhook 的管理

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P2a 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-06：合并 `d1db1682`（`--no-ff`），main CI 47646342444 attempt 1 全绿；12 个 Task，照本 plan，不拆（T6 另有主控追加的 T6b），见[阶段记录](../reviews/P2b-webhook-management-review.md) §1、§3、§9；逐 Task 的审查由主控读收据与 diff；步骤不勾，同 P1a–P2a）。起草（2026-12-06）；预检 [re-105](../../../reviews/re-105-M8P2b预检.md) 结论“修正后可执行”，重要 5 条、次要 13 条照主控的裁定改入，观察择廉者改（2026-12-06，逐条见 re-105 §6）。

**Goal：** 建 `webhook` 模块的管理一半：`webhooks` 表与运行角色的授权、六个管理接口、identity 的封存器与换密钥、`secret_available`、地址的规则与规范化、`outbound` 的固定拒绝表与 Webhook 实例的本机规则、配置 `webhook.allow_cidrs`、所有者与接管、权限矩阵、删工作区的连带与 60 天清理；第一个技术 Task 试 `webhooks:` 根；P2a 留下的文档回填完。

**Architecture：** 新模块 `server/internal/modules/webhook`（domain、app、`adapter/postgres`、`adapter/http`，`Provide`/`New` 两段构造）；平台的 `outbound`（固定拒绝表、`ExactLocal`、`Admit`）与 `config`（`webhook.allow_cidrs`）；identity 的封存器（`adapter/signing` 与 `Keys` 的门面）；`access` 的两条规则；bootstrap 的接线、订阅者、清理与组合测试；契约 `api/modules/webhook.yaml` 与生成物；`web/` 的三个文案文件、`e2e/` 的两个夹具文件与 W3（API）故事自己的 `furnish`；webhook 自己的 IDNA 适配器（`golang.org/x/net/idna`，已是直接依赖的模块）。纯规则与适配器测试先行（RED 再 GREEN）；组合测试写在实现之后，以变异为证（P2a T9 的先例）；每个安全与可见的性质至少一个能让它失败的变异（`D:363`）。不加依赖，页面不动，CI 的配置不动。

**Tech Stack：** Go 1.27（标准库的 `uuid`、`crypto/aes`、`crypto/cipher`、`crypto/hkdf`；`golang.org/x/net/idna`，在已是直接依赖的 `golang.org/x/net` 里）、PostgreSQL 18 的 testcontainers、sqlc、oapi-codegen 与 bodyshapegen、redocly、openapi-typescript 7.13.0、kin-openapi（`apitest`）、Playwright（只跑三个故事与默认套件）。

**Spec：** [P2b spec](../specs/P2b-webhook-management.md)（§2 是合同，§3 的 R1–R17 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §3.4–§3.6、§3.9、§3.10、§4、§5、§6.2–§6.4、§12。缩写同 spec（`D`、`HO8`、`BS`、`MOD`、`WH`、`PF`、`MIG`、`R03`、`L`、`PR`、`SR`、`SRa`、`PA`）。台账 `L` = `.superpowers/sdd/M8-P2b-webhook-management/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p2b`，分支 `codex/m8-p2b`，基线 main `43e2f6c1`（`43e2f6c11da50e2b29a5b35dd7e147ade1e7691f`）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“P2a–P2c 都是 `M8/P2`”。
- P2b 的边界（`:450`）：“Webhook 的管理：第一个 Task 试 `webhooks:` 根（§3.9）；`webhook` 模块的表、管理接口、封存器与换密钥、`secret_available`、地址的规则、规范化、固定拒绝表与 `allow_cidrs`（§15 F）、所有者与接管、权限矩阵、删除图与 60 天清理”；验证：“K1、K8（管理一半）、K9（建与改时）的接口与数据库；接管的负例与变异”。
- `webhooks:` 根（`:200`）：“P2b 的第一个 Task 以一个最小的 `webhooks:` 条目跑通三个工具（生成、契约测试、lint 与打包），不行就退到 `components` 里的形状加 `x-webhooks` 扩展”。
- 封存（`:140`）：“AES-256-GCM，密钥由实例的签名密钥以 HKDF 派生（info `nerve webhook-secret aead v1`……），12 字节随机 nonce，以 Webhook 的 id 作附加数据（两行的密文互换解不开），密文以一个版本字节开头；行里另存派生密钥的指纹。列与取的回答按指纹比出 `secret_available`”。
- 固定拒绝表（`:148`，主控照 re-105 m1、o9 改过）：八项——链路本地两段、阿里云、AWS 两项、GCP、Azure、`::/96`（`::` 与 `::1` 之外）。
- 地址（`:146-149`）：“建与改时校验语法并解析：每个候选都要被允许，否则 422 `webhook.url_not_allowed`（文字不说明原因）；解析不出……答 422 `webhook.url_unresolvable`”；“协议与主机名小写、去掉默认端口……路径与查询串原样”；固定拒绝表“对链接预览与 Webhook 两个实例都生效”；“Webhook 的实例改为仍拒本机接口地址，除非配置的前缀恰是那一个地址的 `/32` 或 `/128`。配置校验拒绝 `0.0.0.0/0`、`::/0` 与含固定拒绝表任何地址的前缀”。
- 接管（`:155`）：“非所有者的管理员对它做任何改动——`PATCH` 的任一字段（地址、五类开关、启用）、换密钥——调用者即成为所有者……删除与测试投递不转移”。
- 删除与清理（`:158`、`:237-238`）：“删工作区时，Webhook 模块的订阅者在删除的事务里软删这个工作区的 Webhook（一条 UPDATE，行数小）”；“`TestPurgeCatalogCoversTablesAndIncomingKeys` 的表数由 37 改为 38……不加第八份”。
- 权限（`:216`）：“看不到的一律 404，看得到但没权限 403。Webhook 的矩阵行放在新文件 `permission_matrix_webhook_test.go`”。
- 变异（`:363`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；安全与数据正确性按设计做全，SSRF 的拒绝表、封存器、权限与接管都要有让它失败的变异；合并用 `--no-ff`；一次只跑一套会起容器的检查，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`）；不用 stash、clean、reset --hard、强推，不 checkout/restore 文件；实现者不带 `model`，审查者是只读的 `fable`；新测试守 P1b spec §2.3 的日期规则；产品代码守质量门槛（端口与适配器、无循环依赖、不过度设计、删掉不用的代码）。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：纯规则（T3–T6）、存储（T7、T9）与用例（T8）先写测试、留 RED，再改、GREEN；契约与接线（T10）以“先写契约与矩阵行、未接线的一次运行”为 RED；组合测试（T11）写在实现之后，证明是下表的变异。每个守卫至少一个能让它失败的变异（写明改哪个文件），只有竞态杀得死的不算。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`。台账的行照 P2a：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — …，restored=yes`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: 改已有测试 — <file>（spec 的哪一节点名）`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：台账的探针（`L/probes/`）拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`；T2 的契约副本只在 `L/probes/webhooks-root/`。
- **回归的边界**：既有断言不改，除了 spec §2.13 的总表点名的（37 → 38、54 → 55、订阅者第 14 行、`seedWorkspace`、`TestPurgeDeletedRunsWithRuntimeRole`、`TestBuiltInProfiles` 的一列、规则表两行、`moduleActions` 一项、`matrixRows` 与 `seeded` 的净 0 改动、`furnishWorkspace`、`policy_test.go:30-34` 的 `zone_is_never_allowed`（白名单 `::/0` → `2000::/3`）、`TestKeysAndTheirMACsShowNoKey` 的表、`projectDeletionPublisher` 的一项、W3（API）的 `furnish`）与“只跟着签名改的帮手”（`mustPolicy`、`eventSubscribers` 的调用），逐个记台账；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；改到的文件超过 400 行（`BS/permission_matrix_test.go` 452、`BS/permission_matrix_seeded_test.go` 430、`PF/config/load_test.go` 461、`e2e/stories/workspace/w3-workspace-settings.spec.ts` 404）只做净行数不增的改动；矩阵的两个文件要增先停下报告（拆分是 P3a 的，spec R10），W3 的文件做不到净 0 即先纯搬移拆开（主控对 re-105 I1 的裁定，spec §2.10）。
- **旧测试的扫查**（re-104 m1）：T3–T11 的 GREEN 各有一项按领域的扫查（`t<N>-scan`）；T10 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）。
- **范围**：只动 spec 写的文件；`web/` 只四个（三个文案、`schema.gen.ts`），`e2e/` 只三个文件——两个夹具与 W3（API）的故事，拆了再加一个（`cp1-web-scope`、`cp1-e2e-scope`）；`.github/`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不动（`cp1-ci-scope`）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN 让局域网与 DNS 的答案不可信（spec R16），组合测试不经真的 DNS；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/test/refactor/docs(M8/P2)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **地址的拒绝越不过**（T3、T4、T10、T11）：固定拒绝表先于白名单、对嵌入的地址也查；与它重叠的白名单两个实例都构造即错（nerve 不启动）；Webhook 实例的本机地址（接口地址、回环、未指定）只认恰好的 `/32`、`/128`；`Admit` 查每一个候选；链接预览的实例只多了固定表，配置了 `webhook.allow_cidrs` 时仍拒那一段（接线一级）。钉：`fixed_deny_test.go`、`exact_local_test.go`、`admit_test.go`、`BS/webhook_addresses_test.go` 与 `t3-mut-*`、`t11-mut-fixed`、`t11-mut-exact-local`、`t11-mut-allow-source`、`BS/webhook_link_preview_test.go` 与 `t11-mut-preview-client`、`t11-mut-preview-source`（re-105 I5）。存的地址只含 ASCII，最长的多字节输入答 422 不答 500（`url_test.go`、`webhook_schema_test.go` 的 1024 字节一格，re-105 I3）。
2. **密钥只此一次、库里只有密文**（T5、T8、T10、T11）：契约与用例的读答类型都没有 `secret`；附加数据是这一行的 id；指纹比出 `secret_available`；换签名密钥之后为 false、换密钥恢复；PATCH 不碰密文与指纹（逐字节不变，re-105 I4）；日志里没有密钥。钉：`sealer_test.go`、`BS/webhook_management_test.go`、`BS/webhook_secret_key_test.go` 与 `t5-mut-*`、`t8-mut-aad`、`t9-mut-update-ciphertext`、`t9-mut-update-key-id`、`t11-mut-row-secret`、`t11-mut-secret-available`。
3. **接管只在真改动时**（T6、T8、T11）：非所有者的任一字段与换密钥即接管；空改与改成原值不写、不接管；删除不转移。钉：`webhook_test.go`、用例单测、`BS/webhook_takeover_test.go`、矩阵的“另一位管理员的”两行与 `t6-mut-*`、`t8-mut-delete-owner`、`t11-mut-takeover`。
4. **次序与锁**（T8、T11）：判定（404、403）→ 请求体 → `Admit`（事务之外）→ 事务里工作区 `FOR SHARE`、Webhook `FOR UPDATE`、锁下再判定；被拒的调用者不解析、不取锁。钉：用例单测的调用序列、`BS/webhook_locks_test.go` 与 `t8-mut-admit-*`、`t8-mut-recheck`、`t11-mut-lock-order`。
5. **删除图与清理**（T7、T11）：订阅者在删除的事务里盖上时刻与执行者；`seedWorkspace` 的一行看得见漏盖；清理一步、次序在 navigation 之后，运行角色删得动；两处 38、迁移数 55。钉：删除守卫、`TestPurgeCatalogCoversTablesAndIncomingKeys`、`TestPurgeDeletedRunsWithRuntimeRole`、`TestWorkspaceDeletionSubscriberRollsBackFullCatalog`（经 `projectDeletionPublisher`）、`BS/webhook_purge_test.go` 与 `t7-mut-*`（含“同一事务”的 `t7-mut-forget-pool`）。
6. **权限矩阵**（T10）：9 行 54 格，格数比 T2 恰多 54；两个过 400 行的文件净 0。钉：`t10-matrix`、`t10-matrix-lines`。
7. **契约与生成物**（T2、T10）：`webhooks:` 的试验不碰入库的文件；`apitest.Main` 的码全答到；路由即契约；文案与 i18n 的键。
8. **e2e 的夹具与红窗口**（T10）：`furnishWorkspace` 与 W3（API）的 `furnish` 经接口建一个 Webhook；红窗口的四条（I21、W2 API、W3 页面、W3 API）以 chromium 过；它们不在页面配置里；W3 的文件净行数不增。钉：`t10-e2e-stories`、`t10-pages-scope`、`t10-w3-lines`、`t10-mut-furnish`、`t10-mut-furnish-w3`。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 固定拒绝表（八项）任何白名单越不过、嵌入的也查 | `t3-outbound`（RED `t3-red`） | `t3-mut-fixed-after-allow`（固定表的检查挪到白名单命中之后）→ 绕过构造的 `policy{…}` 一格（白名单 `168.63.0.0/16`）；`t3-mut-fixed-embedded`（固定表只查原地址，`original` 为假时跳过）→ `::ffff:168.63.129.16`、NAT64、白名单盖住外层的嵌入前缀几格；`t3-mut-fixed-entry`（删 `168.63.129.16/32` 一项）→ 那一格；`t3-mut-fixed-v4compat`（删 `::/96` 一项）→ `::7f00:1` 一格 | `PF/outbound/policy.go`、`fixed_deny.go` | T3 |
| 与固定表重叠的白名单构造即错（含 `::/0`、`0.0.0.0/0`） | `t3-outbound` | `t3-mut-overlap`（`newPolicy` 去掉重叠的检查）→ 构造的各格；`t3-mut-overlap-loopback`（`::/96` 一项也算 `::1`）→ `::1/128` 构造成功的一格 | `PF/outbound/policy.go`、`fixed_deny.go` | T3 |
| Webhook 实例的本机地址只认恰好的前缀 | `t3-outbound` | `t3-mut-exact`（恰好的判断恒真）→ `10.1.0.0/16` 对接口地址一格；`t3-mut-loopback`（本机地址不含回环段）→ `127.0.0.0/8` 一格；`t3-mut-unspecified`（不含未指定）→ `0.0.0.0/8` 一格 | `PF/outbound/policy.go` | T3 |
| `Admit` 查每个候选、分出解析不出、尊重调用者的 `ctx` | `t3-outbound` | `t3-mut-admit-first`（只查第一个候选）→ `[公网, 10.0.0.1]` 与 `[127.0.0.1, ::1]` 两格；`t3-mut-admit-class`（解析出错答 `ErrBlocked`）→ 三格；`t3-mut-admit-ctx`（调用者的 `ctx` 结束也答 `ErrUnresolvable`）→ 取消一格（re-105 m10）；`t3-mut-admit-dial`（`Admit` 之后拨号）→ 不拨号一格 | `PF/outbound/admit.go` | T3 |
| `webhook.allow_cidrs` 的校验 | `t4-config`（RED `t4-red`） | `t4-mut-unspecified`（去掉含未指定地址的检查）→ `0.0.0.0/0`、`::/0` 两格；`t4-mut-mapped`（去掉 IPv4 映射的检查）→ 一格；`t4-mut-prod`（加“只许 test”）→ prod 一格与 `TestBuiltInProfiles` | `PF/config/validate.go` | T4 |
| 封存：附加数据、随机 nonce、版本、按 purpose 隔离、不印密钥 | `t5-identity`（RED `t5-red`） | `t5-mut-aad`（`Seal` 以 nil 作附加数据）→ “换 id 解不开”；`t5-mut-nonce`（全零 nonce）→ “两次密文不同”；`t5-mut-version`（`Open` 不核版本字节）→ “`0x02` 解不开”；`t5-mut-purpose`（HKDF 的 info 不含 purpose）→ “另一个 purpose 解不开、`KeyID` 不同”；`t5-mut-format`（删 `Format`）→ `TestKeysAndTheirMACsShowNoKey`（`MOD/identity/keys_test.go:105`，re-105 m11） | `MOD/identity/adapter/signing/sealer.go` | T5 |
| 规则表：只许管理员 | `t6-rules` | `t6-mut-rule`（`webhook.write` 加 `RoleMember`）→ `rules_test.go`；T10 之后同一变异 → 矩阵（`t10-mut-rule`） | `MOD/access/domain/rules.go` | T6、T10 |
| 规范化与语法（只含 ASCII、IDNA、按字节计长） | `t6-domain`（RED `t6-red`） | `t6-mut-default-port`（不去 `:443`）→ 两格；`t6-mut-fragment`（不拒片段）→ 一格；`t6-mut-host-case`（主机名不转小写）→ 一格；`t6-mut-non-ascii`（不拒路径与查询的原样非 ASCII）→ 那几格与最长多字节的负例（re-105 I3）；`t6-mut-idna`（不调 `asciiHost`、原样存主机）→ Unicode 主机一格；`t6-mut-ipv6-canon`（IPv6 字面量不改写成规范写法）→ 一格；`t6-mut-port-zeros`（端口不按数值规范化）→ `:080` 一格（re-105 m5） | `WH/domain/url.go` | T6 |
| 接管与状态 | `t6-domain` | `t6-mut-takeover`（`Apply` 不改所有者）→ 非所有者的各格；`t6-mut-noop-takeover`（没有改动也接管）→ 空改各格；`t6-mut-reenable`（开时不清零）→ 一格；`t6-mut-regen-restore`（换密钥不恢复 `secret_unavailable`）→ 一格；`t6-mut-takeover-clears`（接管时清空停用原因）→ `owner_not_admin` 照旧一格（re-105 m2） | `WH/domain/webhook.go` | T6 |
| 表的约束与名字 | `t7-migrations`（RED `t7-red-schema`） | `t7-mut-reason-check`（删 `webhooks_active_reason_check`）→ 它的反例与名字守卫；`t7-mut-unique-partial`（部分唯一去掉 `WHERE`）→ “软删之后可再建”一格；`t7-mut-url-ascii`（`webhooks_url_check` 去掉 ASCII 一半）→ 非 ASCII 地址的反例；`t7-mut-ciphertext-len`（删 `webhooks_secret_ciphertext_check`）→ 短密文的反例 | `MIG/sql/00055_webhook_webhooks.sql` | T7 |
| 删工作区在同一事务里盖上 Webhook | `t7-boot`（删除守卫、两个回滚、`TestWorkspaceDeletionSubscriberRollsBackFullCatalog`）、`t7-app` | `t7-mut-forget-by`（`ForgetWorkspace` 不写 `updated_by_id`）→ `TestDeletingAWorkspaceLeavesNoUndeletedRowUnderIt`；`t7-mut-forget-pool`（`ForgetWorkspace` 走连接池、不走 ctx 的事务）→ `TestADeletionRefusedAtItsCommitChangesNoRow`（回滚之后那一行仍被盖着，re-105 m8 ①）；`t7-mut-no-subscriber`（`Subscribers` 答空）→ 订阅者的目录与删除守卫；`t7-mut-shape`（不核 `ActorID`）→ 用例单测 | `WH/adapter/postgres/queries/forget.sql` 的生成物、`WH/adapter/postgres/store.go`、`WH/module_events.go`、`WH/app/forget_deleted_workspace.go` | T7 |
| 清理接上、次序与运行角色 | `t7-boot`、`t7-purge-guards` | `t7-mut-no-step`（`Provide` 不给清理步）→ `TestPurgeCatalogCoversTablesAndIncomingKeys`；`t7-mut-app-purge`（`BS/app_serve.go` 的清理表去掉 webhook）→ `TestPurgeDeletedRunsWithRuntimeRole` | `WH/module.go`、`BS/app_serve.go` | T7 |
| 用例的次序、锁下再判定、附加数据 | `t8-app`（RED `t8-red`） | `t8-mut-admit-before-decide`（`Admit` 挪到判定之前）→ 被拒的调用者一格；`t8-mut-admit-in-tx`（`Admit` 挪进事务）→ 调用序列；`t8-mut-recheck`（锁下不再判定）→ 一格；`t8-mut-aad`（`Seal` 以 `uuid.Nil`）→ 建与换密钥两格；`t8-mut-noop-write`（没有改动也写）→ 空改一格；`t8-mut-delete-owner`（删时改所有者）→ 一格 | `WH/app/*.go` | T8 |
| 唯一、只管未删的行、改不碰密文与指纹 | `t9-adapter`（RED `t9-red`） | `t9-mut-unique-map`（不映射唯一冲突）→ `ErrURLTaken` 一格；`t9-mut-deleted-filter`（列表的查询去掉 `deleted_at IS NULL`）→ 列表一格；`t9-mut-update-ciphertext`（`UpdateWebhook` 的 `SET` 加 `secret_ciphertext = secret_ciphertext \|\| '\x00'::bytea`）、`t9-mut-update-key-id`（`SET` 加 `secret_key_id = substring(sha256(secret_key_id) for 16)`）→ “改之后两列逐字节不变”一格（re-105 I4 ④） | `WH/adapter/postgres/webhooks.go`、`gen/webhooks.sql.go` | T9 |
| 契约、路由与矩阵 | `t10-http`、`t10-contract`、`t10-matrix` | `t10-mut-route`（`Register` 漏换密钥的路由）→ `TestAPIRoutesAreTheContractsOperations`；`t10-mut-rule`（同 `t6-mut-rule`）→ 矩阵的 member 格。读的回答不带 `secret` 由类型保证（处理器答生成的严格类型，`Webhook` 没有这个字段，先例 `MOD/navigation/adapter/http/views.go:54`），写成变异是编译错、不是测试的失败，所以不设（re-105 m4）；矩阵的 `check` 与 K1 的“没有 `secret` 键”是第二道 | `WH/adapter/http/handler.go`、`MOD/access/domain/rules.go` | T10 |
| e2e 的夹具有一个 Webhook | `t10-e2e-stories`（四条） | `t10-mut-furnish`（`furnishWorkspace` 不建 Webhook）→ I21 的 `parentIDs` 与三处 `expectWorkspaceDeleted`（I21、W2、W3 页面）；`t10-mut-furnish-w3`（W3（API）的 `furnish` 不建）→ W3（API）的 `expectWorkspaceDeleted`（`:304`，re-105 I1） | `e2e/fixtures/furnish.ts`、`e2e/stories/workspace/w3-workspace-settings.spec.ts` | T10 |
| K1：密文、指纹、只此一次、PATCH 不碰密文 | `t11-management` | `t11-mut-row-secret`（封存器的端口适配器原样返回明文）→ “密文不含密钥”；`t11-mut-patch-secret`（同 `t9-mut-update-ciphertext`）→ “每次 PATCH 之后 `Open` 仍得到建时的密钥”；`t11-mut-secret-available`（`SecretAvailable` 恒真）→ `BS/webhook_secret_key_test.go`。日志里没有密钥（re-105 m7）是断言，不设变异 | `BS/webhook_ports.go`、`WH/adapter/postgres/gen/webhooks.sql.go`、`WH/domain/webhook.go` | T11 |
| 接管的负例 | `t11-takeover` | `t11-mut-takeover`（更新的用例不接管）→ 各格；`t11-mut-delete-transfer`（删时接管）→ 删一格 | `WH/app/update_webhook.go`、`delete_webhook.go` | T11 |
| K9：建与改时的地址 | `t11-addresses` | `t11-mut-fixed`（同 `t3-mut-fixed-entry`）→ `168.63.129.16` 一格；`t11-mut-exact-local`（`newWebhookOutbound` 的 `ExactLocal` 关）→ `127.0.0.0/8` 一格；`t11-mut-allow-source`（Webhook 的实例取 `cfg.Outbound.AllowCIDRs`）→ `10.77.1.2` 一格；`t11-mut-error-key`（`newWebhookOutbound` 不以 `webhook.allow_cidrs` 包错）→ 键名两格（re-105 m6） | `PF/outbound/fixed_deny.go`、`BS/outbound.go` | T11 |
| 链接预览不拿 Webhook 的白名单（接线一级） | `t11-link-preview` | `t11-mut-preview-client`（`BS/app.go` 把 Webhook 的实例交给 `w.share`）→ 两格；`t11-mut-preview-source`（`newOutbound` 取 `cfg.Webhook.AllowCIDRs`）→ 两格（re-105 I5） | `BS/app.go`、`BS/outbound.go` | T11 |
| 锁序 | `t11-locks` | `t11-mut-lock-order`（先锁 Webhook 的行、后锁工作区）→ 写在等工作区时持 Webhook 行的一格 | `WH/app/locks.go` | T11 |
| K8：60 天 | `t11-purge` | `t11-mut-no-step`（同 `t7-mut-no-step`）→ 61 天一格 | `WH/module.go` | T11 |

变异的确切旧串在实施时以 `grep -c` 核恰出现一次，写台账；上表的写法是它要做的事。改生成物的变异（`t7-mut-forget-by`、`t9-mut-deleted-filter`）改 `gen/*.sql.go` 里执行的 SQL 串，不重跑 sqlc。

## Tasks

12 个 Task（设计估约 12 个，`D:450`）。检查点 0、T10 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T12 是主控的。

### T1 P2a 的回填、阶段记录的骨架与台账（主控，可派实现代理）

**Files**（6 个）：
- Modify：`MOD/issue/app/triage_intake.go:60-61`；`SRa`（`:3`、`:8`、§5 的作业表、`:104`、`:116`、`:367`、§8、§9 `:400`、`:417-422`）；`D:450`、`:515`、`:516`；P2a spec（`:3`、§4 `:194-204`）、P2a plan（`:3`）
- Create：`docs/v0/M8-open-release/reviews/P2b-webhook-management-review.md`（`SR` 骨架）

- [ ] **Step 1 基线**：`git rev-parse HEAD 43e2f6c1^1 43e2f6c1^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2b-webhook-management/bin`）；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行 605；`t1-pa-verify`（`python3 .superpowers/sdd/M8-P2b-webhook-management/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2a-integration-20261206`）`files` 为 2607。
- [ ] **Step 2 注释**（spec §2.1 第 1 项）：`triage_intake.go:60-61` 的 “(updateLocked, R6)” 改 “(updateLocked, M7 P2a spec R6)”，这一段按原宽度重折；`t1-comment-only`（`sh -c 'git diff -U0 -- server/internal/modules/issue/app/triage_intake.go | grep "^[-+][^-+]" | grep -v "^[-+][[:space:]]*//"'` 应为空，包成 `! …`）；`t1-build`（`cd server && go build ./... && go vet ./internal/modules/issue/...`）。
- [ ] **Step 3 `SRa` 的行内改**（第 2 项）：`:367` 加半句、`:104` 补半句、`:116` 的终点改 `t7-mut-ignore-error`（以 `PA/t7-*-receipt.json` 的时刻与快照重核 22 张 `t7-` 收据，写台账）。
- [ ] **Step 4 `SRa` §9 与 §5**（第 3、4 项）：照 `PA/review-limited.md`、`PA/progress.md:376-377`（限定复审收与主控的 Ruling）、`PA/fin-*-receipt.json` 与日志、`PA/ci-fin/`、`PA/ci-main/`、`t1-pa-verify` 写第 3–8 条与引言；bootstrap 的秒数以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个文件读（`fin-test-shard0/1/2.log` 与两次 CI 的三个 server 作业日志，作业与路的对应以日志里的 `go-test-shard.sh "<k>"` 定）；§5 的表加最终分支 CI 与 main CI 两行（`L/ci-shape.py` 或同法从 `jobs.json` 与日志算）。状态行、“谁写哪一节”改为已完成；§8 加“P2b 的 T1 回填”一条。起草时核过的值在 `PR` 的“起草的核对”一节，与原件不符以原件为准、写台账。
- [ ] **Step 5 P2a 的抬头与设计**（第 5 项）：P2a spec 状态行“已完成”、§4 的 A1–A11 勾上并各带出处（`SRa` 的节或收据）；P2a plan 抬头写已完成（步骤不勾）；`D:515` 改“已完成”（合并 `43e2f6c1`、main CI 47592263330、10 个 Task，链 `SRa`）；`D:450` 行末链本段的 spec、plan 与预检；`D:516` 照进度改。`wc -l` 前后 `D` 都是 766。
- [ ] **Step 6 `SR` 骨架与台账**：`SR` 九节（spec §2.1）；`L/implementer-brief.md` 照预检的处置补改。
- [ ] **Step 7 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）过；提交 `docs(M8/P2): P2a 的收尾回填（§9 的限定复审、终检、两次 CI、合并与归档，§7 与 §5、设计 §14、triage_intake 的引注带 M7）；P2b 阶段记录的骨架`。

### T2 `webhooks:` 根的试验与基线（只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/probes/webhooks-root/`（`api/` 的副本与各工具的输出）、`L/probes/zz_probe_webhooks_root_test.go`、`L/t2-webhooks-root.md`、`L/t2-*.txt`

**Interfaces：**
- Produces：P2c、P3b 用的结论（`SR` §4.1）；T3、T4、T7、T10 的“前”（测试名单、矩阵格数、清理三项）。

- [ ] **Step 1 副本**：`cp -R api L/probes/webhooks-root/api`；照 spec §2.2 在副本的 `openapi.yaml` 与 `modules/instance.yaml` 加最小的 `webhooks:` 与 `WebhookPing`；`t2-root-clean`（`git status --porcelain` 为空，包成 `sh -c 'test -z "$(git status --porcelain)"'`）。
- [ ] **Step 2 生成**：`t2-root-codegen`（`Makefile:107-118` 的写法：`cd server && go tool -modfile=tools/go.mod oapi-codegen -config <副本里的配置> <副本的 instance.yaml>`，配置照 `MOD/instance/adapter/http/gen/oapi-codegen.yaml`、输出指向副本）；与仓库的 `server.gen.go` `diff` 记差；`t2-root-bodyshape`（`go -C server/tools run ./bodyshapegen -config <副本里的配置> -out <副本>/bodyshape.gen.go <副本的 instance.yaml>`），与仓库的 `bodyshape.gen.go` 比。
- [ ] **Step 3 打包与 lint**：`t2-root-bundle`（仓库根目录，`REDOCLY_SUPPRESS_UPDATE_NOTICE=true pnpm exec redocly bundle --config L/probes/webhooks-root/api/redocly.yaml`，路径相对配置文件，输出在副本的 `api/dist/openapi.yaml`，`Makefile:120-122` 的写法）；`t2-root-lint-before`、`t2-root-lint-after`（另一份未改的副本与改后的副本各一次 `redocly lint --config <副本>/api/redocly.yaml`，以命中的条目比）。
- [ ] **Step 4 前端类型**：`t2-root-ts`（照 `web/packages/api-client/package.json` 的 `gen` 参数以副本的打包结果生成到副本）；`t2-root-tsc`（副本里只引它的 tsconfig，`pnpm --filter @nerve/api-client exec tsc -p <副本的 tsconfig> --noEmit`）。
- [ ] **Step 5 kin-openapi**：拷 `L/probes/zz_probe_webhooks_root_test.go` 进 `PF/httpserver/apitest`，以环境变量给副本的路径，`t2-root-kin`（`go test -count=1 -run '^TestZZProbeWebhooksRoot$' -v ./internal/platform/httpserver/apitest`）：载入与 `Validate`、`Operations()` 的个数与仓库相同、模块文件的载入、`validateSchema` 的一过一不过；删拷贝；`t2-root-clean-after`。
- [ ] **Step 6 结论**：`L/t2-webhooks-root.md`：五项各过或不过（工具、版本、错的原文），用不用 `webhooks:` 根，模块文件与根各自要不要放；别的读契约的六处（spec §2.2，re-105 m9）各对副本跑过或写明与 `webhooks:` 无关，作者规则看不看得到 `webhooks:` 下的条目照实记；任一项不过，同一轮把 `D:200` 的退法（`components` 的形状加 `x-webhooks`）也过一遍五个工具（`t2-fallback-*`）。
- [ ] **Step 7 基线**（逐个，一套容器）：`t2-go-list`（`cd server && go test -list . ./internal/bootstrap`，去掉末行，794）；`t2-matrix`（`go test -p=1 -count=1 -timeout=30m -v -run '^TestPermissionMatrix$' ./internal/bootstrap`，以 `/usr/bin/grep -c -- "--- PASS: TestPermissionMatrix/"` 数格，记绝对数与墙钟）；`t2-purge-guards`、`t2-purge-scale`、`t2-files-drill`（P2a plan T2 Step 3 的命令，证据目录在 `L`）；`t2-outbound`（`go test -count=1 -v ./internal/platform/outbound/...` 的测试名单）；`t2-config`（`./internal/platform/config/... ./configs/...` 同）；`t2-subscribers`（`-v -run '^TestTheAppsEventSubscribers$'`，13）。
- [ ] **Step 8**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 605 passed。别的红照“已知的环境间歇”或先查根因。

### T3 出站：固定拒绝表、`ExactLocal` 与 `Admit`（spec §2.3）

**Files**（9 个）：
- Create：`PF/outbound/fixed_deny.go`、`fixed_deny_test.go`、`exact_local_test.go`、`admit.go`、`admit_test.go`
- Modify：`PF/outbound/policy.go`（固定表、重叠的拒绝、`ExactLocal`）、`client.go`（`Options.ExactLocal`、交给 `newPolicy`）、`errors.go`（`ErrUnresolvable`）、`policy_test.go`（`:100`、`:109` 两处 `newPolicy` 的调用跟着签名；`:30-34` 的 `zone_is_never_allowed` 白名单 `::/0` → `2000::/3`，断言与意思不变，re-105 I2，台账记“改已有测试”）

**Interfaces：**
- Produces：`outbound.Options{AllowCIDRs, Version, ExactLocal bool}`；`outbound.ErrUnresolvable`；`(*Client).Admit(ctx context.Context, rawURL string) error`。

- [ ] **Step 1 RED**：照 spec §2.3 写三个测试文件；`t3-red`（`go test -count=1 ./internal/platform/outbound`）失败于“没有这个函数/字段/常量”。
- [ ] **Step 2 改**：照 spec §2.3；`Get` 与链接预览的行为除固定表外不变。
- [ ] **Step 3 GREEN**：`t3-outbound`（`go test -count=1 -v ./internal/platform/outbound/...`）过，名单与 `t2-outbound` 比只多不少；`t3-scan`（`go test -count=1 -run 'Outbound|LinkPreview|Crawl' ./internal/bootstrap`）过；`t3-archtest`。
- [ ] **Step 4 变异**：上表 T3 的十三个各被抓住（`t3-mut-fixed-after-allow`、`-fixed-embedded`、`-fixed-entry`、`-fixed-v4compat`、`-overlap`、`-overlap-loopback`、`-exact`、`-loopback`、`-unspecified`、`-admit-first`、`-admit-class`、`-admit-ctx`、`-admit-dial`）。
- [ ] **Step 5**：`t3-lint-go`；提交 `feat(M8/P2): outbound 加固定拒绝表（八项含 GCP、AWS 的 IPv6 元数据与 ::/96，两个实例都生效、白名单越不过、重叠即构造失败）、按实例的本机规则与不拨号的 Admit`。

### T4 配置 `webhook.allow_cidrs`（spec §2.4）

**Files**（6 个）：
- Modify：`PF/config/config.go`、`PF/config/validate.go`、`server/configs/config.yaml`、`server/configs/config.test.yaml`、`server/configs/embed_test.go`（`TestBuiltInProfiles` 加一列）
- Create：`PF/config/webhook_test.go`

- [ ] **Step 1 RED**：`webhook_test.go`；`TestBuiltInProfiles` 的新列；`t4-red`（`go test -count=1 ./internal/platform/config/... ./configs/...`）失败。
- [ ] **Step 2 改**：照 spec §2.4；`load_test.go` 不改（若 `t4-config` 因它红，只做净行数不增的改动、记台账）。
- [ ] **Step 3 GREEN**：`t4-config`（同上）过，名单与 `t2-config` 比只多不少；`t4-scan`（`go test -count=1 -run 'Config|Outbound|Profile' ./internal/bootstrap ./cmd/...`）。
- [ ] **Step 4 变异**：`t4-mut-unspecified`、`t4-mut-mapped`、`t4-mut-prod`。
- [ ] **Step 5**：`t4-lint-go`；提交 `feat(M8/P2): 配置 webhook.allow_cidrs——只给 Webhook、任何环境可设、只收网络写法的 CIDR，拒映射与含未指定地址的前缀`。

### T5 封存器（spec §2.5）

**Files**（4 个）：
- Create：`MOD/identity/adapter/signing/sealer.go`、`sealer_test.go`
- Modify：`MOD/identity/keys.go`（`Sealer` 接口与 `(*Keys).Sealer`）、`MOD/identity/keys_test.go`（门面一格；`:105` 的 `TestKeysAndTheirMACsShowNoKey` 表加封存器的值与指针、`secrets` 加派生的 AEAD 密钥，re-105 m11）

**Interfaces：**
- Produces：`identity.Sealer`（`Seal(plaintext, aad []byte) []byte`、`Open(sealed, aad []byte) ([]byte, error)`、`KeyID() [16]byte`）；`(*identity.Keys).Sealer(purpose string) (identity.Sealer, error)`。

- [ ] **Step 1 RED**：`sealer_test.go`、`keys_test.go` 的门面一格；`t5-red`（`go test -count=1 ./internal/modules/identity/...`）失败。
- [ ] **Step 2 改**：照 spec §2.5、R7。
- [ ] **Step 3 GREEN**：`t5-identity`（同上）；`t5-scan`（`go test -count=1 -run 'Keys|Signing|Invitation|Token' ./internal/bootstrap`）。
- [ ] **Step 4 变异**：`t5-mut-aad`、`t5-mut-nonce`、`t5-mut-version`、`t5-mut-purpose`、`t5-mut-format`。
- [ ] **Step 5**：`t5-lint-go`；提交 `feat(M8/P2): identity 的封存器——AES-256-GCM、按 purpose 以 HKDF 派生、id 作附加数据、版本字节与派生密钥的指纹，不给密钥的字节`。

### T6 领域：动作、地址、密钥、所有者与状态（spec §2.6）

**Files**（14 个）：
- Create：`WH/module.go`（包注释与 `Actions()`）、`WH/domain/actions.go`、`errors.go`、`url.go`、`url_test.go`、`secret.go`、`secret_test.go`、`webhook.go`、`webhook_test.go`；`WH/adapter/idna/idna.go`、`idna_test.go`（re-105 I3：主机经 IDNA 转 punycode，`golang.org/x/net/idna` 的 `Lookup`，domain 与 app 引不到它）
- Modify：`MOD/access/domain/rules.go`（两行）、`rules_test.go`（`tableCells` 两行）、`BS/actions_test.go:24-33`（`moduleActions` 一项）

**Interfaces：**
- Produces：`domain.ActionRead`、`ActionWrite`；`domain.ErrNotFound`、`ErrURLTaken`、`ErrURLNotAllowed`、`ErrURLUnresolvable`；`domain.NormalizeURL(raw string, asciiHost func(string) (string, error)) (string, error)`；`idna.ASCII(host string) (string, error)`（`WH/adapter/idna`）；`domain.Secret`、`SecretPrefix`；`domain.Webhook`、`Patch`、`DisabledReason`；`(Webhook).Apply`、`Regenerated`、`SecretAvailable`；`webhook.Actions()`。

- [ ] **Step 1 RED**：四个测试文件、两处表；`t6-red`（`go test -count=1 ./internal/modules/webhook/... ./internal/modules/access/...`）失败。
- [ ] **Step 2 改**：照 spec §2.6、R4–R6。
- [ ] **Step 3 GREEN**：`t6-domain`（`./internal/modules/webhook/...`）、`t6-rules`（`./internal/modules/access/...`）、`t6-actions`（`go test -count=1 -run 'Action|Rule' ./internal/bootstrap`）、`t6-archtest`。
- [ ] **Step 4 变异**：`t6-mut-rule`、`t6-mut-default-port`、`t6-mut-fragment`、`t6-mut-host-case`、`t6-mut-non-ascii`、`t6-mut-idna`、`t6-mut-ipv6-canon`、`t6-mut-port-zeros`、`t6-mut-takeover`、`t6-mut-noop-takeover`、`t6-mut-reenable`、`t6-mut-regen-restore`、`t6-mut-takeover-clears`。
- [ ] **Step 5**：`t6-lint-go`；提交 `feat(M8/P2): webhook 模块的领域——webhook.read/write 只许管理员、地址的规范化（只含 ASCII、主机经 IDNA、按字节计长）、nrv_whs_ 密钥、真改动才接管与启用的状态`。

### T7 表、清理与删除图（spec §2.7）

**Files**（34 个）：
- Create（18）：`MIG/sql/00055_webhook_webhooks.sql`、`MIG/webhook_schema_test.go`；`WH/adapter/postgres/store.go`、`purge.go`、`forget.go`、`queries/purge.sql`、`queries/forget.sql`、`gen/db.go`、`gen/models.go`、`gen/purge.sql.go`、`gen/forget.sql.go`、`purge_test.go`、`forget_test.go`；`WH/module_events.go`、`WH/app/ports.go`、`WH/app/forget_deleted_workspace.go`、`forget_deleted_workspace_test.go`；`BS/webhook_fixture_test.go`（`seedWebhook`，种一行、密文任意但不短于 29 字节、指纹 16 字节）
- Modify（16）：`WH/module.go`（`Provided`、`Provide`）；`BS/issue_project_deletion_jobs_test.go:249-264`（`projectDeletionPublisher` 的已有语句里加 Webhook 的订阅者一项，re-105 m8 ②）；`server/sqlc.yaml`；`deploy/runtime-grants.sql`；`MIG/schema_test.go:97-104`、`:184`；`MIG/purge_indexes_test.go:40-41`；`MIG/trigram_schema_test.go:44-45`、`:51-54`、`:84`、`:106-107`；`BS/app.go`（`wiring.webhookPorts`）、`BS/app_ports.go:31`、`:61`、`BS/events.go:165-175`、`BS/app_serve.go:25`；`BS/purge_catalog_test.go:79-88`、`:154-155`；`BS/event_subscribers_test.go`（`:15-21` 的说明、`:42-46` 之后第 14 行、`:47-48` 的调用、`:50` 的名字）；`BS/workspace_deletion_test.go:161-207`；`BS/purge_runtime_test.go`（`:50-58`、`:93-98` 一带的夹具、`:114`、`:205-206`）；`docs/v0/plane-diff.md`（二·按表一行）

**Interfaces：**
- Produces：`webhook.Provided{Purger *purge.Purger}`、`webhook.Provide(pool *pgxpool.Pool) Provided`、`webhook.Subscribers(ports Provided) []shared.EventSubscriber`；`app.ForgetStore`（`ForgetWorkspace(ctx, workspaceID uuid.UUID, at time.Time, by uuid.UUID) error`）；`eventSubscribers(issue, asset, notification, navigation, webhook Provided, inserter)`。

- [ ] **Step 1 RED**：`webhook_schema_test.go`（`t7-red-schema`：`go test -count=1 -run 'Webhook' ./migrations`，没有表）；`purge_test.go`、`forget_test.go`（`t7-red-adapter`）；`forget_deleted_workspace_test.go`（`t7-red-app`）；`BS` 的四处同改的旧测试先改（`t7-red-boot`：`-run 'TestTheAppsEventSubscribers|TestPurgeCatalog|TestDeletingAWorkspace'` 失败于 14/38/`webhooks`）。
- [ ] **Step 2 改**：照 spec §2.7、R12、R13；`make gen-go` 生成 `gen/`。
- [ ] **Step 3 GREEN**：`t7-migrations`（`go test -count=1 ./migrations/...`）；`t7-module`（`./internal/modules/webhook/...`）；`t7-boot`（`go test -p=1 -count=1 -timeout=30m -run 'Purge|Deleting|Deletion|Subscribers|RuntimeRole|Grants|Catalog' ./internal/bootstrap`）；`t7-archtest`；`t7-scan`（`-run 'Workspace|Delete'`）。
- [ ] **Step 4 清理三项**：`t7-purge-guards`、`t7-purge-scale`、`t7-files-drill`（同 T2）；与 T2 的收据逐项并列，差照 spec §2.7；别的差停下报告。
- [ ] **Step 5 变异**：`t7-mut-reason-check`、`t7-mut-unique-partial`、`t7-mut-url-ascii`、`t7-mut-ciphertext-len`、`t7-mut-forget-by`、`t7-mut-forget-pool`、`t7-mut-no-subscriber`、`t7-mut-shape`、`t7-mut-no-step`、`t7-mut-app-purge`。
- [ ] **Step 6**：`t7-lint-go`；提交 `feat(M8/P2): webhooks 表（00055）、运行角色的授权、删工作区的订阅者在删除的事务里软删它的 Webhook、60 天清理的一步（目录 38、迁移 55）`。e2e 从此有四条红到 T10：I21、W2（API）、W3（页面）、W3（API）（spec R17 的红窗口，台账逐条记）。提交之后 `t7-gen-check`（`make gen-check-go`：它要求生成物已提交、重新生成无差，所以在提交之后跑；不过则修、另提交）。

### T8 用例（spec §2.8）

**Files**（16 个）：
- Create：`WH/app/locks.go`（判定、锁与锁下再判定的一处）、`views.go`（`View`、`WithSecret`）、`list_webhooks.go`、`get_webhook.go`、`create_webhook.go`、`update_webhook.go`、`delete_webhook.go`、`regenerate_secret.go`；`fakes_test.go`、`list_webhooks_test.go`、`get_webhook_test.go`、`create_webhook_test.go`、`update_webhook_test.go`、`delete_webhook_test.go`、`regenerate_secret_test.go`
- Modify：`WH/app/ports.go`

- [ ] **Step 1 RED**：七个测试文件（spec §2.8 的“证明”）；`t8-red`（`go test -count=1 ./internal/modules/webhook/app`）失败。
- [ ] **Step 2 改**：照 spec §2.8、R3、R4、R5、R6、R11、R15；`Store` 的两个写各只写列明的列，改走的写没有密文与指纹（re-105 I4 ①）；`HostNames` 端口给 `NormalizeURL` 的 `asciiHost`。
- [ ] **Step 3 GREEN**：`t8-app`（`./internal/modules/webhook/...`）、`t8-archtest`。
- [ ] **Step 4 变异**：`t8-mut-admit-before-decide`、`t8-mut-admit-in-tx`、`t8-mut-recheck`、`t8-mut-aad`、`t8-mut-noop-write`、`t8-mut-delete-owner`。
- [ ] **Step 5**：`t8-lint-go`；提交 `feat(M8/P2): Webhook 的六个用例——先判定再查地址、事务外解析、锁下再判定，密钥只在建与换密钥时答一次`。

### T9 存储（spec §2.9）

**Files**（6 个）：
- Create：`WH/adapter/postgres/webhooks.go`、`webhooks_test.go`、`queries/webhooks.sql`、`gen/webhooks.sql.go`
- Modify：`WH/adapter/postgres/gen/models.go`（若 sqlc 改写它）、`store.go`

- [ ] **Step 1 RED**：`webhooks_test.go`；`t9-red`（`go test -count=1 ./internal/modules/webhook/adapter/postgres`）失败。
- [ ] **Step 2 改**：照 spec §2.9；`make gen-go`。
- [ ] **Step 3 GREEN**：`t9-adapter`（同上）、`t9-archtest`（含 `TestModulesRunSQLOnlyThroughSQLC`、`TestSQLCSchemaScope`）。
- [ ] **Step 4 变异**：`t9-mut-unique-map`、`t9-mut-deleted-filter`、`t9-mut-update-ciphertext`、`t9-mut-update-key-id`（改生成物里 `UpdateWebhook` 的 SQL 串）。
- [ ] **Step 5**：`t9-lint-go`；提交 `feat(M8/P2): Webhook 的存储——只管未删的行，改与换密钥各只写列明的列（改不碰密文与指纹），地址重复以部分唯一索引映射为 webhook.url_taken`；提交之后 `t9-gen-check`（`make gen-check-go`）。

### T10 契约、HTTP、接线、权限矩阵、文案与 e2e 的夹具（spec §2.10）

**Files**（29 个；W3（API）的文件若要先拆，加拆出的一个，是 30 个）：
- Create（13）：`api/modules/webhook.yaml`；`WH/adapter/http/gen/oapi-codegen.yaml`、`gen/server.gen.go`、`gen/bodyshape.gen.go`、`handler.go`、`webhooks.go`、`convert.go`、`handler_test.go`、`refusals_test.go`；`BS/webhook_ports.go`、`BS/webhook_ports_test.go`、`BS/permission_matrix_webhook_test.go`；`e2e/fixtures/webhook.ts`
- Modify（16）：`api/openapi.yaml`、`api/dist/openapi.yaml`、`web/packages/api-client/src/schema.gen.ts`、`web/apps/web/core/lib/error-messages.ts`、`web/packages/i18n/src/locales/en/errors.json`、`web/packages/i18n/src/locales/zh-CN/errors.json`；`WH/module.go`（`Deps`、`New`、`Register`、`SecretSealerPurpose`）；`BS/outbound.go`（`newWebhookOutbound`）、`BS/app.go`、`BS/app_modules.go`、`BS/app_serve.go:77` 之后、`BS/app_test.go`（`testConfig`）、`BS/permission_matrix_test.go:221`（净 0）、`BS/permission_matrix_seeded_test.go:141`、`:175`、`:405`（净 0）；`e2e/fixtures/furnish.ts`；`e2e/stories/workspace/w3-workspace-settings.spec.ts`（`:55` 的 `furnish`，404 行，净 0，re-105 I1）

**Interfaces：**
- Produces：契约的六个操作（spec §2.10）；`webhook.Deps`、`webhook.New(Deps) *Module`、`(*Module).Register(router, api)`；`webhook.SecretSealerPurpose = "webhook-secret"`；`newWebhookOutbound(cfg config.Config, version string) (*outbound.Client, error)`；`createWebhook`（e2e）。

- [ ] **Step 1 契约与 RED**：写 `webhook.yaml` 与根的三条路径、标签；`make gen`（Go 与 web 两份生成物）；写 `handler_test.go`、`refusals_test.go`（`t10-red-http`：处理器还没有）；写矩阵的新文件与两个过 400 行的文件的净 0 改动、`testConfig`（`t10-red-matrix`：`go test -run '^TestThePermissionMatrixCoversEveryOperation$|^TestAPIRoutesAreTheContractsOperations$' ./internal/bootstrap` 失败于路由未注册）。
- [ ] **Step 2 改**：HTTP、模块的 `New`/`Register`、`BS/webhook_ports.go` 的三个适配器、`newWebhookOutbound`、接线（spec §2.10）；三个文案文件；e2e 的两个夹具文件与 W3（API）的 `furnish`（R17、spec §2.10：先试净 0；做不到即先做一个纯搬移的提交 `refactor(M8/P2): W3 的空工作区删除一测挪到自己的文件（纯搬移）`，把 `:344-404` 挪进 `e2e/stories/workspace/w3-workspace-deletion-empty.spec.ts`，测试的名字与条数不变，台账记主控的 Ruling）；`WH/module.go` 以 `WH/adapter/idna` 接上 `HostNames`；`newWebhookOutbound` 以 `webhook.allow_cidrs` 包错（re-105 m6）。
- [ ] **Step 3 GREEN**：`t10-http`（`go test -count=1 ./internal/modules/webhook/...`，`apitest.Main` 不报未答的码）；`t10-apitest`（`./internal/platform/httpserver/...`）；`t10-contract`（`go test -p=1 -count=1 -run 'Contract|Operations|Bodies|Parameters|ProblemResponse|Public' ./internal/bootstrap`）；`t10-ports`（`-run '^TestWebhook' ./internal/bootstrap` 里不起库的适配器测试）；`t10-matrix`（`go test -p=1 -count=1 -timeout=30m -v -run '^TestPermissionMatrix$|^TestThePermissionMatrixCoversEveryOperation$|^TestMatrixViolationsCatchesEachGap$|^TestWritesOnAProjectAreEachShape$' ./internal/bootstrap`；格数以 T2 的数法比 `t2-matrix` 恰多 54，墙钟并列）；`t10-matrix-lines`（`wc -l` 两个文件仍 452、430）；`t10-actions`；`t10-web`（`pnpm --filter web exec vitest run core/lib/error-messages.test.ts` 与 `node tools/i18n-keys.mjs`）；`t10-lint-web`（`make lint-web`）、`t10-knip`（`make knip`）；`t10-pages-scope`（每个 `e2e/playwright.m*.config.ts` 的 `--list` 都不含这四个故事的文件（与拆出的文件，若有），`L/t10-pages-scope.sh`）；`t10-e2e-stories`（`make build` 之后 `cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --project=chromium stories/issue/i21-purge.spec.ts stories/workspace/w2-landing.spec.ts stories/workspace/w3-workspace-settings-page.spec.ts stories/workspace/w3-workspace-settings.spec.ts`，红窗口的四条都跑，拆了再加拆出的文件）；`t10-w3-lines`（`wc -l e2e/stories/workspace/w3-workspace-settings.spec.ts` 不多于 404）；`t10-keywords`、`t10-archtest`；`t10-scan`（`-run 'Workspace|Outbound|Contract'`）。
- [ ] **Step 4 变异**：`t10-mut-route`、`t10-mut-rule`（跑 `t10-matrix` 的 `-run`）、`t10-mut-furnish`（跑 I21、W2、W3 页面三个文件）、`t10-mut-furnish-w3`（跑 W3（API）的文件）。“读的回答不带 `secret`”由类型保证，不设变异（re-105 m4）。
- [ ] **Step 5**：`t10-lint-go`；提交 `feat(M8/P2): Webhook 的六个接口——契约、HTTP、接线（Webhook 的出站实例与封存器）、权限矩阵 9 行 54 格、四个问题码的文案；e2e 的 furnishWorkspace 与 W3（API）的 furnish 各建一个 Webhook（四条红窗口关闭）`；提交之后 `t10-gen-check`（`make gen-check`，Go 与 web 两份生成物）。

**停线**：改到的文件多于 50 个，或要动 `prepareMatrix`、`permission_matrix_test.go` 的别处、页面的文件、W3（API）之外的 e2e 故事，停下报告。

### 本机三路（主控，T10 之后、T11 之前）

- [ ] 按名字的扫查不全，全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）、与 `cp0-test-shard*` 并列。红了先查根因，派修复，不重跑了事。

### T11 组合测试（spec §2.11）

**Files**（7 个，Create）：`BS/webhook_management_test.go`、`BS/webhook_takeover_test.go`、`BS/webhook_addresses_test.go`、`BS/webhook_link_preview_test.go`（re-105 I5）、`BS/webhook_secret_key_test.go`、`BS/webhook_locks_test.go`、`BS/webhook_purge_test.go`

- [ ] **Step 1 写**：照 spec §2.11；日期相对业务时钟；只用 IP 字面量（R16）；每个文件约 400 行以内。
- [ ] **Step 2 GREEN**：`t11-management`、`t11-takeover`、`t11-addresses`、`t11-link-preview`、`t11-secret-key`、`t11-locks`、`t11-purge`（各 `go test -p=1 -count=1 -run '^<名字>$' ./internal/bootstrap`）；`t11-scan`（`-run 'Webhook|Purge|Deleting'`）。
- [ ] **Step 3 变异**：`t11-mut-row-secret`、`t11-mut-patch-secret`、`t11-mut-secret-available`、`t11-mut-takeover`、`t11-mut-delete-transfer`、`t11-mut-fixed`、`t11-mut-exact-local`、`t11-mut-allow-source`、`t11-mut-error-key`、`t11-mut-preview-client`、`t11-mut-preview-source`、`t11-mut-lock-order`、`t11-mut-no-step`。不被杀的先查测试，不放宽变异。
- [ ] **Step 4 落路**：`t11-go-list` 对 `t2-go-list` 列新的顶层名；`t11-new-tests-json`（`go test -p=1 -count=1 -json -run '^(<新名>)$' ./internal/bootstrap`）取各自的墙钟；桶与路（`cuts=(0 24 60 100)`）进 `L/t11-buckets.md`。
- [ ] **Step 5**：`t11-lint-go`；提交 `test(M8/P2): Webhook 管理的组合测试——K1 的接口与库（PATCH 不碰密文、日志里没有密钥）、接管的负例、K9 的建与改、链接预览不拿 Webhook 的白名单、换签名密钥后的 secret_available、锁序、60 天清理`。

### 分支 CI 1（主控，T11 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p2b <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t11-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；`TestPermissionMatrix` 的墙钟（`L/t12-matrix-wall.py`）。`SR` §5 记这一行（`SRa` §5 的写法）。红了先查根因；任一作业越过期限的八成先报告。

### T12 阶段记录、差异清单、检查点 1 与分支 CI 2（主控）

**Files**（3 个）：
- Modify：`docs/v0/plane-diff.md`（三·接口差异、四·行为差异各一行）；`SR` §1–§8；`D:516`，与 `D:256` 的“422 字段错误”行内改为“422，带模块码的问题”（re-105 o3）

- [ ] **Step 1 文档**：plane-diff 照 spec §2.12、§6；`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的试验、出站、封存、表、接口与接管的证据，§6 新测试的落路，§7 给 P2c–P8 与收尾，照 spec §5）；`t12-doc-links`、`t12-keywords`；提交 `docs(M8/P2): P2b 的阶段记录与差异清单`。
- [ ] **Step 2 检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`cp1-default-list` 605；`cp1-e2e-scope`、`cp1-web-scope`、`cp1-ci-scope`（spec §2.12）。
- [ ] **Step 3 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，照 `SRa` §5 的判别法与分支 CI 1 比。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`（只跑门禁）、`fin-e2e-scope`（同 `cp1-e2e-scope` 的三个文件，拆了是四个）、`fin-web-scope`、`fin-ci-scope`；最终分支 CI（照 T12 Step 3）；`git merge --no-ff codex/m8-p2b`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2b-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P2b 一行与 `SR` §9 合并之后的几项由 P2c 的 T1 回填。

**超限时的拆法**：现在 12 个 Task（re-105 之后：T6 14、T7 34、T10 29（W3 先拆则 30）、T11 7 个文件，都在 50 个的停线之内）。T10 的停线见它的一节；别的 Task 改到的文件过 50 个，停下报告。T10 若一次做不完，照“契约、HTTP、接线与文案”和“矩阵与 e2e 的夹具”拆为 T10a、T10b——但两者要同一个提交才全绿（路由即契约、矩阵覆盖每个操作），所以 T10a 的提交之前先跑 T10b 的测试、两者一同提交；T7 的旧测试同改若牵出 spec §2.13 之外的文件，先报告主控。最多到 16 个（`D:443`）；再多停下报告主控。
