# M8 / P2c：Webhook 的投递（阶段记录）

> 状态：进行中（2026-12-06）。T1 做完 P2b 交来的安全修复：`platform/outbound` 的 `parseTarget` 在 IDNA 之前拒原样超过 1024 字节的主机（一处封住链接、链接预览的重定向 `Location` 与图标地址、`Admit`，之后的 POST 同走它），传输的回答头限 32 KiB（§4.1）；回填 P2b 的文档（P2b 阶段记录的状态行、`:8`、§3 的修复轮一条、§4.2 的三处、§4.5、§5 的最终分支 CI 与 main CI 两行、§8、§9 的引言、第 2 条与第 3–8 条，`WH/domain/url.go` 与契约 `WebhookURL` 的说明，P2b spec 的 §4、P2b plan 的抬头，设计 §14 的 P2b 一行）；设计 `:451`、`:516`、`:517` 照 spec §2.1 行内改；建本记录的骨架。phase 不改（P2a–P2c 共用 `M8/P2`）；默认套件此时 605 条、199 个文件（`t1-default-list`）。
>
> - **文档**：[P2c spec](../specs/P2c-webhook-delivery.md)、[P2c plan](../plans/P2c-webhook-delivery.md)，预检 [re-106](../../../reviews/re-106-M8P2c预检.md)（修正后可执行；重要 4 条、次要 18 条照主控的裁定改入，观察择廉者改，逐条见 re-106 §6）。
> - **基线与分支**：基线 main `d1db1682`（P2b 的合并，`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，父 `43e2f6c1`、`d92d4d80`，树与分支头 `d92d4d80` 相同；main CI 47646342444 attempt 1 全绿），分支 `codex/m8-p2c`；spec 与 plan 的提交 `877de148`、`20a62646`（re-106 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2c-webhook-delivery/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 T1 与 §8 的 T1；T2–T14 只写台账；T15（主控）照台账写 §1–§8，检查点 0、T11 之后的本机三路、分支 CI 1、检查点 1 与分支 CI 2 写 §5；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2b 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRb` = P2b 阶段记录（[P2b-webhook-management-review.md](P2b-webhook-management-review.md)），`PB` = P2b 的归档台账。

## 1. 方法与范围

（T15 写。）照 `D:451` 与 spec §1：把 P2b 管理着的 Webhook 接上投递——外部事件的目录与合并、写的事务里排任务的订阅者、issue/planning/project 三个不带凭据的渲染端口与 §3.6 的判定表、`webhook.deliver` 的三段尝试（按 Webhook 与按工作区的在途限流与 snooze 的退避、总开关、签名、经 Webhook 的出站实例 POST、重试与停用）、`webhook_logs` 与按所有者读的记录接口、ping、每个工作区的 Webhook 数上限、`cleanup.expire_logs`、负载的契约与 `webhooks:` 根、e2e 的接收端；T1 做完 P2b 交来的出站主机上界与文档回填。纯规则与适配器测试先行（T1、T3–T5、T7–T11 先 RED，再改，再 GREEN）；契约（T6）以钉住的测试与反例、未改契约的一次运行为 RED；组合测试（T12、T13）与 e2e（T14）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 605 → 608 条只经 T14。

## 2. 设计条目 → Task

spec §1 的表：`D:451` 的条目 → 本段的做法、节与 Task、提交、验证（T15 写）。交接 4 行（M2-5、M4-02、M5-04w、M5-06d，附录 A 去处为 P2c 的，`D:649`、`:681`、`:692`、`:697`），另接 P2a 交来的 M4-01*、M3-01* 的验收（P2a spec R11）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T15 写），起草与预检的一条照 re-106 §6（I1–I4、m6–m10 的处置，主控核过的五处读法）。T1 先记一条：

- **T1**：
  - 格比 spec §2.1 的多：链接、重定向、图标、`Admit` 各有 1024 字节收的一格（派单的要求），是 1025 字节那一格的正的对照——1024 处转换确实发生、请求照常完成，所以 1025 处“没被叫到”说明的是上界，不是夹具不通。
  - 不靠计时的“IDNA 没被走到”：`net/http` 在 `connectMethodForRequest` 里先做 `canonicalAddr`（IDNA），随即拨号，拨号函数再解析转换后的名字。链接与重定向的格用 508 个 ü 的主机与注入的解析器：1024 字节时解析器收到 `idna.Lookup.ToASCII` 的结果（转换跑了），1025 字节时解析器与拨号都没被叫到。图标的格在 `linkpreview` 包外引不到注入的依赖，改用回环字面量垫 IDNA 丢掉的码点（U+00AD、U+200B）：`net/http` 把它转回 `127.0.0.1` 再拨，本机的 danger 夹具收到套接字就是转换跑了，不经 DNS（探针 `t1-probe-idna-padding`）。
  - `Post` 的格不在 T1：`Post` 是 T4 加的，同走 `parseTarget`，它的格在 T4 的 `post_test.go`。

## 4. 证据

（T15 照台账写，T1 的一节由 T1 写。）

### 4.1 出站的上界与 POST

- **T1 的主机上界**（`PF/outbound/client.go` 的 `maxHostBytes` 与 `parseTarget`）：`target.Hostname()`（`url.Parse` 解过百分号之后、任何转换之前）超过 1024 字节即 `ErrBlocked`，查在 `parseTarget` 的第一步；`parseTarget` 是 `Get` 每一跳（第一个地址、重定向的 `Location` 回到循环顶上再过它）与 `Admit` 的第一步，链接预览的图标地址经 `Get`，所以拒在任何解析、`net/http` 的转换与拨号之前。与 `WH/domain/url.go` 的 `maxRawHostBytes` 同数同理，说明互相指着（平台引不到模块，不共用一个常量）。
- **T1 的回答头上界**（`PF/outbound/transport.go`）：`MaxResponseHeaderBytes: 32 << 10`（S3 传输的先例），超出的回答 `classify` 归 `ErrUnreachable`。
- **格**（新文件 `PF/outbound/host_limit_test.go`、`PF/outbound/linkpreview/long_host_test.go`，五个顶层 13 + 2 格）：`TestParseTargetBoundsTheHostInBytes`（1024 收、1025 拒、百分号编码的 1025 拒）；`TestGetRefusesALongHostBeforeNetHTTPConvertsIt`（链接、重定向各 1024、1025）；`TestAdmitRefusesALongHostBeforeAnyLookup`（1024 查一次、1025 不查即拒）；`TestGetReadsAtMost32KiBOfResponseHeaders`（31 KiB 收、32 KiB 的值答 `ErrUnreachable`）；`TestAnIconHostLongerThan1024BytesIsBlockedBeforeIDNA`（1024 图标取回；1025 图标一步归 `blocked`、没有套接字、页面的元数据照常）。
- **RED、GREEN 与变异**：RED `t1-red`（恰是 1025 字节与回答头的 7 格红）；GREEN `t1-outbound`、`t1-outbound-2`（686 个名字，对 `PB` 的 `t2-outbound`、`t3-outbound-2`、`fx-outbound` 与本段的 `t1-outbound-base` 都缺 0，`t1-outbound-compare`、`-2`）；扫查 `t1-scan`（bootstrap 的 Outbound、LinkPreview、Crawl、Webhook 21 个顶层）；变异（`L/t1-mutations.py`）`t1-mut-host-cap` → 1025 的 6 格，`t1-mut-host-off-by-one` → 1024 的 5 格，`t1-mut-host-chars` → 1025 的 6 格，`t1-mut-header-cap` → 32 KiB 一格，都 `restored=yes`，在最终的字节上以 `-2` 重跑一次相同。
- （T4 的 `Post`：T15 写。）

### 4.2 队列与配置

（T3：`jobs.Config.Queues`、任务的队列要在配置里、九个配置键。T15 写。）

### 4.3 外部目录与契约

（T5、T6：23 种外部类型、`changes` 与合并、信封、签名与测试向量、重试与 snooze；`WebhookIssue`、`WebhookProject`、六个信封与 `webhooks:` 根 24 项，`apitest` 的出站规则；T2 的布局试验。T15 写。）

### 4.4 表、记录与保留

（T7：`webhook_logs`（`00056`）、投递与记录的查询、删除守卫的窄例外、`cleanup.expire_logs` 与 `TestAllPeriodicJobsRun` 7 行，与 T2 的清理守卫并列。T15 写。）

### 4.5 订阅者与渲染端口

（T8、T9：第 15 个订阅者、一次带索引的查询；三个模块的渲染端口与判定表。T15 写。）

### 4.6 投递、限流与停用

（T10–T13：三段、两层的在途限流与 snooze 的退避、总开关、重试与原子的停用、ping 与记录、每个工作区的上限，组合测试与矩阵 6 行 36 格。T15 写。）

### 4.7 写入基准与池的等待

（T2 之前两次，T15 之后与基线交替两对，投递 worker 全忙时池的等待。T15 写。）

### 4.8 各 Task 的 RED、GREEN 与变异

T1–T14 的 RED、GREEN、变异（plan 的“性质与变异”，各带改的文件与失败处）与按领域的旧测试扫查（`t<N>-scan`）。（T15 写。）

## 5. 门禁、检查点与 CI

（检查点 0、T11 之后的本机三路、分支 CI 1、检查点 1 与分支 CI 2；照 `SRb` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRb` §5 的 P2b 最终分支 CI 47643325470 与 main CI 47646342444（同树）作本段的比较；以 `SRb` §5 的判别法分 runner 与代码；`TestPermissionMatrix` 的 CI 墙钟（`L/t12-matrix-wall.py`）。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T12、T13 记新的顶层名、各自的桶与路（`tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`）与墙钟，T12 当场重算三路的余量（spec §2.16：过八成即停下报告）。T15 写。）

## 7. 交给 P3–P8 与收尾

（T15 写，照 spec §5：给 P3a、P3b、P4、P7b、P8；已知的限制（几个工作区合起来仍可占满投递的工位，re-106 I2 (e)）。）

## 8. 文档

- **T1**：P2b 阶段记录的状态行、`:8`、§3 的修复轮一条、§4.2 的三处、§4.5、§5 的作业表两行与出处、映像两条各一句、§8（P2c 的 T1 一条）、§9 的引言、第 2 条与第 3–8 条；P2b spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2b plan 的抬头（步骤不勾）；设计 `:451`、`:516`、`:517`（行内改，766 行不变）；`WH/domain/url.go` 的 `maxRawHostBytes` 的说明（只动注释）与契约 `WebhookURL` 的“第 3、4 个字节，按 UTF-8 计”（`make gen` 重生成 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go` 的类型说明与 `schema.gen.ts`）；`PF/outbound/admit.go` 的说明重排；本记录的骨架。数都由 `t1-pb-numbers` 从 P2b 的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pb-fin-boot`、`t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`），引的收据 `t1-pb-labels` 核过都在；与原件不符的一处：P2b 台账记的 main CI 最重是 e2e (1) 45.1%，原件是 web (1) 45.9%，`SRb` 照原件写。
- 其余（T15：差异清单、交接 6 行的“处理结果（M8/P2c）”、设计 `:128` 与 `:517`、本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段的 T1 回填。）
