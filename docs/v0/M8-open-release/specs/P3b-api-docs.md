# M8 / P3b：对外接口文档

> 状态：起草（2026-12-08），经预检 [re-111](../../../reviews/re-111-M8P3b预检.md)（修正后可执行，0/5/9/11）照改（re-111 §6），再经复核 [re-112](../../../reviews/re-112-M8P3b预检复核.md)（可执行，0/0/8/8）照改（re-112 §6）；负责人 2026-12-09 定 Q1（`/api-docs`、`api-docs` 进保留名单）与 Q2（`openapi.json` 以 `Cache-Control: no-cache` 回答），见 §7 与设计 §15 I。基线 main `18466e08`（P3a 的合并，`18466e0828ec1d4d3a533d00831917d95d1c4c22`，父 `26db5650`、`e36306cd`），main CI 48055433532 attempt 1 全绿（server (1) 的 bootstrap 592.649 秒；本段估余量的最慢样本是 P3a 的最终分支 CI 48050231347 的 697.630 秒 = 20 分钟的 58.1%）。设计见 [M8 设计](../M8-design.md) §1（`:13` 的“405 不做”）、§2 的 K11（`:42`）、§3.9（`:196-202`）、§3.10 的公开一行（`:214`）、§5（`:254`）、§6.4 的 `platform/apidoc`（`:287`）、§7 的文档页（`:295`）、§8.6 的第三方声明（`:340`）、§9（`:362-378`）、§10 的“文档页的渲染器与 CSP、构建大小”（`:394`）、§11.1（`:406`、`:410`、`:415`）、§12 的 P3b 一行（`:455`）、§14（`:521-522`）、附录 A 的 P3-1、P3-2、M2-4、M7-M8-06.1（`:637`、`:638`、`:653`、`:740`）；交来的是 [M0-P3 交接](../handoffs/M0-P3-public-api-docs.md)、[M2 收尾交接](../handoffs/M2-closeout.md) §4、[M7 收尾交接](../handoffs/M7-closeout.md#M7-M8-06) 的 -06.1、[P2b 阶段记录](../reviews/P2b-webhook-management-review.md) §7 的第 12、13 条、[P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §7 的第 2 条、[P3a 阶段记录](../reviews/P3a-api-call-log-review.md) §7 的第 2 条，与 P3a 的限定复审和主控的 Ruling（`A/progress.md` 末尾“限定复审”一行）。设计的内联修订：起草时 `D:200` 的 `webhooks:` 根照 P2b 的结论写实、`D:295` 加保留名单一句、`D:455` 加本 spec 与 plan 的链接、`D:522` 的进度行（行内改）；预检之后 `D:198` 加 `no-cache` 一句、`D:295` 与 `D:455`、`D:522` 照改（行内），§15 加 I 一条（负责人 2026-12-09，新的一行）：`D` 770 → 771 行。实施之后（T12，2026-12-09）照主控在台账里的 Ruling 改实：§2.4、§2.5 的表与 R2 的 lint 规则数（OpenAPI 3.1 是 63 条、0 命中的 50 条），§2.5 的“生成码只多注释”的核法，§2.8 的请求体默认（对 3.1 的文档不写）与 `t8-mut-archived`（三格），§2.9 的挂法（`new rapidoc.RapiDoc()`）、第二个键 `back_to_nerve`、登录页闭包的差（+149，含一处拆块）与 `t10-mut-renderer-in-entry`、`-menu-href` 两条变异，§2.10 的实施取法（trace 不拍快照、软断言、计数服务用 `webhookReceiver`、标题），§2.12 第 0 路的作业一行与总表的 `TestLoadIgnoresServers`，§7 的余量一句；条文的处置与验收标准不变，见[阶段记录](../reviews/P3b-api-docs-review.md) §8。整分支审查之后的修复轮（次要 2）把 §1 的表、§2.2（`:53`、`:58`、`:66`）、R11 与 A2 的“下一个整点照投”改为“下一个间隔照投”（River 的周期从进程启动起算，不对齐整点），同见阶段记录 §8。

缩写：`D` = M8 设计；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`IN` = `MOD/instance`；`AU` = `MOD/audit`；`PF` = `server/internal/platform`；`HS` = `PF/httpserver`；`AT` = `HS/apitest`；`AD` = `PF/apidoc`（本段新建）；`WEB` = `web/apps/web`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P3b-api-docs/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P3b-api-docs-review.md`（T1 建）；`SRa` = P3a 阶段记录；`A` = P3a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P3a-integration-20261208/payload/worktree/.superpowers/sdd/M8-P3a-api-call-log/`；`H0` = M0-P3 交接；`H2` = M2 收尾交接；`H7` = M7 收尾交接。“文档”= OpenAPI 3.1 的契约打包之后的那一份（`api/dist/openapi.yaml`）；“文档页”= 网页的 `/api-docs`；“渲染器”= 文档页用来显示文档的 npm 包。

## 1. 目标与边界

P3b 是 M8 的第八个实现段、P3 的第二段（`D:455`）。它把 K11（`D:42`）做全：`GET /api/v0/openapi.json` 不登录可取、带由内容得出的不变 `ETag`、条件请求答 304；文档页 `/api-docs` 不登录可开，列出全部操作与 `webhooks:` 的负载，没有第三方请求、没有 CSP 违规、不把令牌存进浏览器；契约带 `servers`、顶层 `security`，启用的 lint 规则通过；契约测试不再把契约的默认值写回请求，文档公开的每个默认值由服务端自己兑现（M7-M8-06.1）。

| 设计的条目（`D:455`） | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P3a 交来，必做）P3a 的收尾回填 | 限定复审的次要 4 与观察 1；`SRa` §9 第 3–7 条、§5 两行、`:224`、`:256`、`:274`、`:35`；`D` §14 的 P3a 一行；P3a spec 与 plan 的抬头 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| （P3a 交来，必做）两处代码与一格 | 次要 1（`Writer.Stop` 第二次、`Start` 在 `Stop` 之后）、次要 2（`expire_logs.go` 两处返回补格）、次要 3（清理任务 `MaxAttempts: 1`：失败即 `discarded`、下一个间隔照投（River 的周期从进程启动起算），另记 ERROR，停机打断时不记） | §2.2 / T2 | RED/GREEN 与变异 |
| 渲染器的证据与选择（P3b 自己的第一件） | 在仓库之外的临时副本里四个候选各装一次、打进构建，以 Playwright 量八个出口条件（设计的七条加“不带分析或遥测的代码”）与构建块的静态扫描；选定或都不过即停下报告主控 | §2.3 / T3 | 台账的表；主控的 Ruling |
| 基线 | 名单、默认值的目录、lint 逐条的命中、构建的块、默认套件；余量脚本换 P3a 的样本 | §2.4 / T4 | 台账；检查点 0 |
| 契约补齐与 lint | 根加 `servers: [{url: "/"}]` 与顶层 `security`；`apitest` 的写作规则加顶层两条、出站项的 `security` 改为必写 `[]`；`api/redocly.yaml` 的规则（全开、逐条关，写明理由）；命中的照改（48 处描述）；`WebhookURL` 加一句（P2b 第 13 条）；lint 进 `make gen-check-web` | §2.5 / T5 | lint 与写作规则的反例、变异 |
| `openapi.json` 的生成 | `make gen-web` 以 redocly 把 `api/dist/openapi.yaml` 转成 JSON 写进 `AD/openapi.json`，入库、`gen-check-web` 守、`go:embed`；两次生成逐字节相同 | §2.6 / T6 | `AD` 的格、确定性两次、变异 |
| `GET /api/v0/openapi.json` | instance 契约里一个公开操作；字节由 bootstrap 从 `AD` 交给它；原字节写出、不压缩；强 `ETag`、`If-None-Match` 答 304；`Cache-Control: no-cache`（负责人 2026-12-09，Q2） | §2.7 / T7 | 用例、处理器与接线一级的格，变异 |
| 契约测试不写默认值 | `apitest` 校验请求时不写默认值；契约里 24 个带默认值的参数逐个一格“省略即走服务端默认”（7 个字符串默认在 T8、17 个 `limit` 在 T9），目录守卫钉住“每个带默认值的参数都有一格” | §2.8 / T8、T9 | `apitest` 的格、组合测试与变异 |
| `/api-docs` 页 | 照 T3 的裁定：渲染器打进单独的块，页面在 app 壳之内、登录的包装层之外，不经带令牌的客户端取文档；`api-docs` 进工作区 slug 的保留名单（负责人 2026-12-09，Q1）；帮助菜单加“API 文档” | §2.9 / T10 | web 单测、类型、lint、knip、构建 |
| K11 的 e2e | K11 (API) 与 K11 (page) 两条；`playwright.m8-pages.config.ts` 三个引擎 | §2.10 / T11 | 变异；默认套件 609 → 611 |
| 文档、检查点 1 | README、差异清单、前端改动清单、三份交接的处理结果、`SR` §1–§8 | §2.11 / T12 | 检查点 1 与分支 CI 2 |

交接行：3 行——P3-1（`H0`：lint 规则与 `servers`；405 一半是 P3-2，进 v0 之后，`D:638`）、M2-4（`H2` §4：文档页不请求第三方的来源，带 CSP 时没有违规）、M7-M8-06.1（`H7` -06：`CheckRequest` 不写默认值，补“省略参数走服务端默认”的组合测试，至少各列表的 `limit` 与工作项列表的两个字符串默认各一格，改回写入默认值的变异让它们失败）。段间交来的：P2b §7 第 12 条（`webhooks:` 的试验与 lint 的前后命中、文档页照它显示负载）、第 13 条（主机名里的 `_` 与 `--` 文档提一句）、P2c §7 第 2 条（根加入之后 recommended 只多 24 条 `operation-operationId`，交本段的规则）、P3a §7 第 2 条（`audit.yaml` 一并 lint 与出 `openapi.json`）。

**P3b 之后 main 的样子**：`api/openapi.yaml` 的根带 `servers: [{url: /}]` 与 `security: [{bearer: []}]`，每个操作照旧写自己的 `security`，`webhooks:` 的 24 项显式写 `security: []`；`make gen-web` 打包之后再以 redocly 把 `api/dist/openapi.yaml` 转成 `server/internal/platform/apidoc/openapi.json`（两空格缩进、键序随打包、末尾没有换行），`make gen-check-web` 重生成、核入库并以 `api/redocly.yaml` 的规则 lint 打包后的文档；`apidoc.OpenAPI()` 交出嵌入的字节，bootstrap 把它给 instance 模块，`GET /api/v0/openapi.json` 不要令牌，答这些字节本身（`Content-Type: application/json`，不压缩），`ETag` 是字节的 SHA-256 的十六进制加引号，`If-None-Match` 对上（弱比较，或 `*`）答 304，200 与 304 都带 `Cache-Control: no-cache`（浏览器存一份、每次重验，负责人 2026-12-09 定的 `/api/` 一律 `no-store` 的特意例外）；契约测试发出的请求就是测试写的请求，契约里 24 个带默认值的参数各有一格省略它而得到默认的组合测试；网页的 `/api-docs` 在 app 壳之内、登录的包装层之外，渲染器在自己的块里、从同源不带令牌地取 `/api/v0/openapi.json`，“试用”关着；文档页本身不读会话、不写浏览器存储（已登录时它所在的标签页与别的 app 标签页一样续期一次会话）；帮助菜单的“API 文档”在新标签页打开它；`api-docs` 是保留的 slug；默认 e2e 611 条，`m8-pages` 在三个引擎里跑 K11 (page)。

**P3b 不做**：方法不对答 405（P3-2，`D:13`、`D:638`，v0 之后的清单；`/api/` 下方法不对仍答兜底的 404）；把文档页挪到 app 壳之外（re-111 I1 (b)，主控取 (a)：留在壳内）；放宽 CSP（`worker-src`、`unsafe-eval`、`wasm-unsafe-eval` 都不加）；CDN；文档页的“试用”；第三方声明的生成（P7a，本段只把渲染器与它带进的包的许可证记进 `SR` §7 交 P7a）；Webhook 与调用日志的页面（P4）；CI 的预算、期限与作业结构（§7）；`bodyshape` 的 `TestCheckCostsAboutTheBody` 在 `-race` 下的超限（`SRa` §7 第 7 条的去处不变：本段不在 `httpserver` 跑 `-race`，不顺手）。

## 2. 交付合同

### 2.1 P3a 的收尾回填与本段阶段记录的骨架（T1，只改文档，可派实现代理）

原件：`A/review-limited.md`（可合并，0/0/4/2）、`A/progress.md` 末尾的“限定复审”“终检全合”“最终分支 CI”“合并”“main CI”五行、`A/fin-*-receipt.json`（14 张）与 `fin-test-shard0/1/2.log`、`A/fin-build-e2e.log`、`A/ci-fin/`、`A/ci-main/`、归档的 `manifest.json`。数都以原件重核，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；与本节或 `PR` 的“起草的核对”不符，以原件为准、写台账。起草时核过的值：14 张 `fin-*` 收据都 exit 0、`inputs_unchanged`、HEAD `e36306cd`；终检 bootstrap 287.617 / 476.914 / 537.536 秒，`fin-build-e2e` 609 passed（4.7 分）；最终分支 CI 48050231347 @ `e36306cd` attempt 1 七个作业全 success（server 760 / 755 / 598 秒，bootstrap 338.773 / 697.630 / 549.610；web 467 / 419；e2e 1031 / 932）；合并 `18466e08`（父 `26db5650`、`e36306cd`）；main CI 48055433532 @ `18466e08` attempt 1 全 success（server 883 / 643 / 615 秒，bootstrap 358.279 / 592.649 / 558.542；web 553 / 427；e2e 854 / 1009）；七个作业都在映像 20261129.29.1；归档 `.superpowers/sdd/M8-P3a-integration-20261208`（`manifest.json`：`head` `e36306cd`、members 4328；`archive.py verify` 的文件数由 T1 重跑，主控记的是 3452）。

1. **次要 4**（不含 README，README `:207` 随 T2 改）：`SRa` §4.8 `:169` 的“`AU/app/writer.go` 6 条”改为 5 条、总 13（5 + 1 + 2 + 3 + 2）；`SRa` §4.7 `:144` 的“分支的 9.12、9.36 落在其间”改为“9.12 在其间、9.36 比 9.27 高 0.09 毫秒，四次基线的安静 p50 是 8.00–9.27、摆幅 1.27 毫秒，结论（在基线自己的波动之内、归因不明）不变”（台账 `t10-bench.md` 在档案里，只读，不改）；`SRa` 记 `e36306cd`（§1 的表、全 SHA 一段、§8 各加一处；`:35` 的两格回填 `728efaa5`、3 个文件 +85 −39）并改 `:274` 的括号（spec R7 与差异清单 `:255` 的同一说法已由主控的 `e36306cd` 改）；`:224`、`:256` 两处“待回填”照 `A/review-limited.md` §3.7 的表（底 581.533 × 1.27–1.30 加 3.2 × 1.30 → 743–760 秒（61.9–63.3%）；以最慢的 771.597 为底 777 秒（64.8%）、作业 844 秒（56.3%）；以分支 CI 2 的 690.712 为底 696 秒（58.0%）、作业 751 秒（50.1%）；第 0、2 路以分支 CI 实测 bootstrap 至多 333.691 秒（27.8%）与 629.350 秒（52.4%））并加最终分支 CI 与 main CI 的实测一句。
2. **观察 1**：`SRa` §7 第 6 条之后加一条（或第 8 条加一子条）：`AU/adapter/postgres/calls.go` 的 `reason` 对非 PostgreSQL 的错原样带出；pgx 在客户端编码参数失败时以 `%#v` 带出整个参数（对 `InsertCalls` 即一整列，含 UA），今天的参数类型走不到；22P02 的消息会引那个 IP 的文字（`IsValid()` 与平台去掉 zone 挡着）——以后改 `InsertCalls` 的参数类型时看一眼。
3. **`SRa` §9 第 3–7 条与状态行**：第 3 条限定复审（没有参与修复轮的审查者，只读，范围 `8ee0527e..e36306cd`；可合并，0/0/4/2；主控的 Ruling：本分支不再提交，次要 1–4 与观察 1 交 P3b 的 T1、T2，观察 2 已在 §7 第 6 条交 P8）；第 4 条终检与最终分支 CI（上面的数）；第 5 条合并；第 6 条 main CI；第 7 条归档（`archive.py verify` 的文件数与成员数）。§5 的作业表加“最终分支 CI”“main”两行（照 `A/ci-fin/`、`A/ci-main/` 的 `summary.txt`，七格的格式同表里已有的行），出处与“占期限”各补一句；状态行写已完成；`:8` 的“合并之后的几项由下一段的 T1 回填”改为“由 P3b 的 T1 回填（2026-12-0x）”。
4. **完成的标记**：`D:521`（§14 的 P3a 一行）改“已完成”（合并 `18466e08`、main CI 48055433532、10 个 Task，链 `SRa`，限定复审交来的几处由 P3b 的 T1、T2 回填）；P3a spec 的状态行与 §4 的 A1–A11 勾上、各带出处，P3a plan 抬头写已完成（步骤不勾）。都是行内改，`D` 仍 771 行（预检修正之后的数）。
5. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P3a 交来的修、4.2 渲染器的证据与选择、4.3 契约补齐与 lint、4.4 `openapi.json`、4.5 文档的操作与 `ETag`、4.6 契约测试不写默认值、4.7 文档页与帮助菜单、4.8 K11 的 e2e、4.9 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P4–P8 与收尾、§8 文档、§9 审查与集成。
- phase 不改（`tools/keywords.json:2` 已是 `M8/P3`，P3a、P3b 共用）。台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P3b-api-docs/bin`）、`t1-default-list`（609）、`t1-pa-verify`（`archive.py verify`）、`t1-pa-numbers`（上面各数由原件重算的脚本输出）。

### 2.2 P3a 交来的两处代码与一格（T2）

1. **次要 1**（`AU/app/writer.go:110-144`）：今天起过的写入器第二次 `Stop` 往无缓冲的 `w.stop` 发、永远等（循环已退出）；`Stop` 之后的 `Start` 起一个没人停的循环。改为：
   - `Stop` 在置停止的同一段锁里先读“已停”：已停即不再取缓冲、不再写，只 `select { case <-w.done: case <-ctx.Done(): }` 后返回（第一次的收尾还在进行时等它，至多到自己的 ctx）；没起过的那一路在 `finish` 之后也关 `w.done`，所以两种写入器的第二次 `Stop` 走同一句。第二次不多记 INFO 与 WARN。
   - `Start` 在锁里看到已停即什么也不做（不起循环）：停之后的 `Add` 照旧计入缓冲满，没有循环替它每分钟记 WARN（`Add` 的说明“nothing tells those after”由此成立）。
   - `NewWriter` 的说明（`:76-79`）改为“`Stop` 可以调多次，第二次起等第一次收完或自己的 ctx 到期；`Start` 至多一次，`Stop` 之后的 `Start` 什么也不做”。
   - 格（新文件 `AU/app/writer_stop_test.go`，包内测试；`writer_test.go` 394 行不加）：起过的写入器停两次——第二次以不带期限的 ctx 调，在 2 秒之内返回（在另一个 goroutine 里调，测试以 `select` 等它的完成或 2 秒的保险，超过即失败；对的实现立即返回，所以这不是等时间来同步），`api call log stopped` 只一行；没起过的停两次——同；没起过的写入器停之后 `Start`——包内读 `w.mu` 之下的 `started` 仍为假，之后的 `Add` 计入缓冲满（没有循环可起，也就没有第二次关 `done` 的 panic）。变异：`t2-mut-stop-twice`（去掉“已停即等 done”，第二次照旧往 `w.stop` 发）→ 第一格在 2 秒的保险上失败；`t2-mut-unstarted-done`（没起过的那一路不关 `done`）→ 第二格同；`t2-mut-start-after-stop`（去掉 `Start` 的已停判断）→ 第三格的 `started`。
2. **次要 2**（`BS/expire_logs.go:93`、`:102`）：`TestExpireLogsGoOnPastAModulesError`（`BS/expire_logs_share_test.go:112-139`）加两个子格，数照 `A/review-limited.md` 次要 2：第一个出错、第二个一直满（`stepping(100 * time.Millisecond)`、预算 1 秒 → 删 8000 行、1 与 8 批、错含第一个的）；第一个出错、第二个的一批等到预算的 ctx 结束再答它的错（预算 50 毫秒 → 0 行、1 与 1 批、错含第一个的；这一格真等 50 毫秒，对的与错的只差返回值，不靠调度）。表加三列——运行时钟的步长、预算、两个模块各自该有的批数——旧两行的值不变（`stepping(time.Millisecond)`、1 秒、1 与 1），断言 `tt.first.batches != 1 || tt.second.batches != 1` 随之改读这两列（re-111 m3 ③）。变异：`t2-mut-expire-93`（`:93` 改 `return deleted, nil`）→ 第一个新子格；`t2-mut-expire-102`（`:102` 同改）→ 第二个新子格。
3. **次要 3**（`BS/expire_logs.go:124-128`、`:136-149`；re-111 m3 ②，主控取）：今天 `Work` 把 `Execute` 的错交给 River，任务失败、按 attempt⁴ 秒退避，周期投递的唯一键（`ByState` 含 `retryable`）又把等重试的任务算作重复——一个模块一直出错时，健康模块的清理由每小时一次稀到至多约 3.8 天一次（25 次约 20.4 天后丢弃再从头）。改为：
   - `expireLogsJob` 的 `InsertOpts` 加 `MaxAttempts: 1`：失败的任务不重试、直接进 `discarded`，带着错留在 River 的表里；唯一键的状态表（`:145-146`）不含 `discarded`，下一个间隔照投（River 的周期从进程启动起算，不对齐整点），健康模块照每个间隔（默认一小时）清理。先例：`MOD/notification/adapter/river/fanout.go` 的 `MaxAttempts`。不另设 `NextRetry`。
   - `Execute` 不变（照旧删、照旧把各模块的错 `errors.Join` 返回——次要 2 的两格守的就是它）；`Work` 照旧把错交给 River，另在任务的 ctx 还没结束时以 ERROR 记一条 `expire logs failed`（带删了几行与错的文字）：River v0.47 对任务的错只以 INFO 记（`internal/jobexecutor/job_executor.go:470`），所以这一句要有。任务的 ctx 已结束时不记 ERROR（re-111 m3 ①：那不是哪个模块坏了），这时 River 按两路处理（re-112 m1 ①，River v0.47.0 的 `reportError`，`internal/jobexecutor/job_executor.go:449-561`）：**停机打断**（River 的软停到时以 `ErrStop` 为 cause 取消 ctx）——River 记一条 INFO “Job stopped due to client shutdown; retrying”，以 `JobSetStateInterrupted` 把行放回 `available`、`attempt` 减一、**不写 `errors`**，下次启动照跑；**任务自己的期限**——照普通的错写进 `errors`，`MaxAttempts: 1` 之下即 `discarded`。`Work` 的说明写明这两路，另写一个边角（re-112 o3）：一次运行里先有一个模块真出错、随后被停机打断，那一次既不记 ERROR、行也不写 `errors`，真错到下次启动重跑时才显出来。
   - `expireLogsJob` 多一个参数 `logger`（`BS/app_serve.go:36` 传 `w.logger`）。
   - 格（新文件 `BS/expire_logs_worker_test.go`）：
     - `TestExpireLogsWorkerLogsAModulesError`（不起库，假存储与假钟）：一个模块出错、一个照删——`Work` 答的错含那个模块的、恰一条 ERROR、带删了的行数；两个都好——答 nil、没有 ERROR；任务的 ctx 在一批之中被取消（停机）——答错、没有 ERROR。
     - `TestExpireLogsJobIsDiscardedAndTheNextOneRuns`（起库，真的 River：`jobs.New` 只带 `expireLogsJob(uc, time.Second, logger)`；仿 `PF/jobs/jobs_test.go:135` 的 `TestRunnerWorksAPeriodicJobUntilStopped`）。`uc` 里出错的那个模块的假存储按**调用次数**决定行为，不靠时机（re-112 m1 ③）：第 1、2 次调用答错，第 3 次起等到 ctx 结束；一个模块出错即结束它这一轮，每次运行只调它一次，所以第三次运行必定挂住（轮询看到第二行之后再切换会有竞态：下一个间隔（1 秒）的第三次运行可能在切换之前照旧出错）。以截止时间轮询 `river_job`，分三段：
       1. 第一个 `cleanup.expire_logs` 的行到 `discarded`、`attempt` 为 1、`errors` 非空。
       2. 第二个同类的行被插入、也跑过、同样到 `discarded`，证明唯一键没有挡住下一次。
       3. 第三个行到 `running` 之后停 River（`Runner.Stop`，正常的停机）。“没有 ERROR”只核停的这一段（re-112 m1 ②）：调 `Stop` 之前记下日志里 `expire logs failed` 的条数，它恰等于前两段 `discarded` 的行数（2，两次运行按设计各记一条）；`Stop` 返回之后条数不多。再核那一行 `state = 'available'`、`attempt = 0`、`errors` 为空（River 的软停把它放回重跑；River 升级改了软停的语义时在这里看出）。

       这一格的 `jobs.Config` 取 `ShutdownTimeout` 100 毫秒、清理的预算取 1 分钟（任务的 `Timeout` 随之是 1 分 5 秒）：`Runner` 以 River 的软停（`SoftStopTimeout`）等运行中的任务，到时才取消它们的 ctx，所以这一批由停机而不是预算或任务的期限结束（`PF/jobs/jobs.go:83-85`、`:163-172`）。日志收在测试自己的 `slog` handler 里。
     - 已有的 `TestExpireLogsJob`（`expire_logs_test.go:192-205`）随签名加 `logger` 一参，并加一个条件：`spec.InsertOpts.MaxAttempts == 1`（改已有测试，§2.12 的表点名）。
   - 变异：`t2-mut-max-attempts`（去掉 `MaxAttempts: 1`）→ River 那一格（第一个任务出错之后被重排——attempt 1 的退避约 1 秒、不超过调度的间隔，River 直接置回 `available`，再跑之后进 `retryable`——唯一键挡住第二次插入，到截止时间看不到两行 `discarded`，失败；re-112 m1 ④）与 `TestExpireLogsJob`；`t2-mut-work-silent`（不记 ERROR）→ 单元格的 ERROR 一句；`t2-mut-error-on-shutdown`（不判 ctx，取消时也记 ERROR）→ 单元格的停机子格与 River 那一格的第 3 段（`Stop` 之后多一条）；`t2-mut-work-swallows`（`Work` 记了 ERROR 之后答 nil）→ 单元格的“答错”一句与 River 那一格（任务成了 `completed`）。
4. **随之的文档**：`expire_logs.go:59-62` 的说明改实（错记下、下一个模块照做、末尾合起来返回；任务失败即 `discarded`、下一个间隔照投（River 的周期从进程启动起算），所以一个模块持续出错不拖慢别的模块的节奏；River 的表里看得到每一次失败，停机打断的那一次除外——River 把它放回重跑，下次启动时显出）；`expireLogsWorker.Work` 的说明（“an error makes River retry the job”）改实；`expire_logs_share_test.go:105-110` 的测试说明里“one table failing keeps no other past its retention”改实（只改说明，§2.12 的表点名）；`SRa` §7 第 8 条“写入器的约定”补次要 1 的两句，第 10 条（T1 之后在 `:258`）的“一个模块的删除出错也不再拖住另一个……任务照样失败、照样记”改实（F6 只让同一轮里的下一个模块照做；任务失败之后 River 的退避与唯一键仍会把健康模块的清理拉疏，限定复审次要 3；P3b 的 T2 以 `MaxAttempts: 1` 修），§9 的 F6 一条（T1 之后在 `:292`）末尾加同一句的指向；README `:207` 的括号改为“只少了 `api_activity_logs` 的权限时写请求照常成功，调用日志整批丢弃（WARN `api call log dropped` 带上 `permission denied`），读它的 `GET /api/v0/me/api-calls` 答 500，`cleanup.expire_logs` 每次失败、记一条 ERROR `expire logs failed`，River 的表里是 `discarded`，投递记录照删、下一个间隔（`cleanup.expire_logs_interval`，从进程启动起算、不对齐整点）照投”（次要 3、次要 4 的 README 一半）。
- 时钟：写入器的界取运行时钟与注入的 ctx，清理的单元格用假钟与假存储，不睡（50 毫秒那一格是预算的 ctx 自己的期限）；River 那一格以截止时间轮询表，周期是 1 秒（River 每秒取一次任务），不以睡眠同步。

### 2.3 渲染器的证据与选择（T3，P3b 自己的第一件，只出台账，带停法）

设计要“P3b 的第一个 Task 以证据选”（`D:201`、`:394`）；T1、T2 是 P3a 交来的，照 P2b 的先例（T1 回填、T2 试验），本段自己的第一件是 T3。它不改入库的文件，页面的 Task（T10）等它的裁定；T4–T9 不依赖它，主控可以照常往下派。

- **在哪里量**：每个候选一份仓库之外的临时副本（`git archive --format=tar <HEAD 的全 SHA> | tar -x -C /private/tmp/claude-501/p3b-render-<候选>`，只读地导出；副本里 `git init -q` 只为让 `tools/keywords.mjs` 能列文件，那是与本仓库无关的另一个库；用完 `rm -rf` 整个目录。不用 `git worktree`：装过包的 worktree 有改过的 `package.json` 与锁文件，`git worktree remove` 不加 `--force` 删不掉，而本段不 force 任何东西）。在副本里：
  - `pnpm install --frozen-lockfile`，记下装前的 `pnpm licenses list --prod --filter web --json` 与 `pnpm audit --prod --json`；`pnpm --filter web add <包>@<版本>`（只在副本里改 `package.json` 与锁文件），记下装后的同两项、`pnpm why <包>`、锁文件的差里新增的包（含工作区开着的自动装 peer 装上的），以及装的时候 pnpm 要求或建议的工作区设置（`overrides`、`peerDependencyRules`、`allowBuilds`、`minimumReleaseAgeExclude` 一类，照实记要加哪几行；re-111 m5）。
  - 一个探针页 `/api-docs`（照 §2.9 的放法：app 壳之内、登录的包装层之外，渲染器以 `React.lazy` 单独加载，“试用”与凭据的选项关掉，文档不经带令牌的客户端取）；文档以 `redocly bundle api/dist/openapi.yaml -o web/apps/web/public/probe-openapi.json` 放成同源的静态文件（`openapi.json` 的操作要到 T7 才有）；`make build`（嵌进 `bin/nerve`，页面带 `webui` 生产的 CSP）。
  - 一份探针用的三引擎配置 `e2e/playwright.probe.config.ts`（照 `playwright.m7-pages.config.ts`，`testMatch` 只选 `stories/probe/` 下的文件，chromium、firefox、webkit 三个 project；默认的 `playwright.config.ts` 没有 webkit，firefox 只选 A4 与静态资源，选不中探针，re-111 m4 ①）与探针故事 `e2e/stories/probe/renderer.spec.ts`（照 §2.10 的 K11 (page) 的写法，含离页之后的观察窗口与存储的比法）。探针故事另有一个**正的对照**（re-112 m2），三个引擎各跑：探针页在 `pagehide` 里各发一个同源的 `navigator.sendBeacon`、一个同源的 `fetch(…, {keepalive: true})`，再发一个到别的来源的 keepalive fetch——目标是故事自己在 `127.0.0.1` 上以 `listen(0)` 起的只计数的小 HTTP 服务（端口经探针页的查询串交给它，§2.10 的做法）；记下每个引擎里 context 一级的监听看见了哪几个、计数服务收到了几个、报没报 CSP 违规。同源的两个在某个引擎里看不见时，那个引擎的离页窗口只是负例的等待，防线是 CSP 与第 8 条的静态扫描：照实写进 `L/t3-renderers.md`，T11、T12 写 K11 的说明、`SR` 与 `H2` §4 的处理结果时照它写，不写成“三个引擎证过”。命令：`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --config=playwright.probe.config.ts --project=chromium --project=firefox`，再 `--project=webkit --workers=2`。
- **候选与版本**（起草时 `npm view` 的最新，T3 照实）：
  - Redoc 3.3.0（MIT；peer：react、react-dom、react-router、styled-components ^6、`@redocly/config` ≥ 0.65）。唯一的运行时依赖是 `@redocly/redoc-opentelemetry` ^0.7.0，npm 上自述为 “Unified Redoc analytics library”：调用者给了收集地址时，它在攒满一批、5 秒的定时器、`visibilitychange` 与 `pagehide` 时以 `fetch(…, {keepalive: true})` 发出（re-111 I3）。
  - Swagger UI（`swagger-ui-react` 5.36.0，Apache-2.0）。
  - Scalar（`@scalar/api-reference` 1.87.0，MIT，Vue）。
  - RapiDoc 15.0.0（MIT，Lit 的 web component，没有运行时依赖——第三方代码预先打包在它自己的产物里，I5）。
  - 起草时只量了 npm 包里的独立构建，不作证据，T3 以真实的构建量：Redoc 的 `bundles/redoc.js` 2.05 MB、gzip −9 之后 573 KB（不含 peer）；`swagger-ui-dist` 的 `swagger-ui-bundle.js` 1.81 MB、473 KB（另 CSS 30 KB），文本里有 `WebAssembly` 与 `new Function`；Scalar 的 `browser/standalone.js` 4.84 MB、1.40 MB，文本里有 `proxy.scalar.com`；RapiDoc 的 `rapidoc-min.js` 680 KB、186 KB。
- **出口条件**（`D:201` 的七条，加第 8 条；每条都要过，三个引擎各量）：
  1. **CSP 违规 0**：`watchPage` 的 `cspViolations` 为空，并核文档页的主文档带 `webui` 的 CSP（`default-src 'self'; script-src 'self'` 起头、没有 `worker-src`），否则“0 违规”是空话；控制台没有 CSP 的报错；离页之后的观察窗口（第 2 条）里也没有。
  2. **第三方请求 0**：以 context 一级的 `request` 监听（在第一次导航之前挂上，记下每个请求的地址与头）判，nerve 的来源之外的请求为 0（`data:`、`blob:` 在 Playwright 里不成请求，见到即另记）。观察窗口延到离页之后（re-111 I3 ②）：判之前先在文档页里把 `document.visibilityState` 改为 `hidden` 并派发一次 `visibilitychange`，再把这个标签页导航到 `about:blank`（触发 `pagehide`），之后再看 6 秒。离页时文档的定时器随文档没了，离页之后会出现的只有 `visibilitychange` 与 `pagehide` 里发出的请求（keepalive 的请求可能晚到）；6 秒照主控 re-111 的 Ruling，宽裕。这 6 秒是负例的观察窗口，不是以睡眠同步。离页之后旧文档的 CSP 违规不再经页面里的监听报出（`e2e/fixtures/browser.ts:103-111`），所以那一段只以 context 一级的请求判；每个引擎看不看得见 `pagehide` 里的请求，以上面的正对照为准（re-112 m2）。
  3. **文档页的块 gzip 之后不超过 600 KiB**（614 400 字节；`D:201` 写它是起草人的数，`D:559` 的默认数清单也列它）：一个新的上下文开 `/api-docs`、做完第 4、5 条的展开与键盘操作（懒加载的块在交互时才来）、离页之前，它加载过的 JS、CSS 与字体，减去另一个新的上下文开 `/`（登录页）加载的，余下各文件以 gzip −9（Node 的 `zlib.gzipSync(…, {level: 9})`）求和。量的是文档页多带的东西（文档页与渲染器的块、几个极小的路由模块），文档本身（JSON）不算，作上限是保守的；nerve 不压缩静态文件，线上的字节约是这个数的三倍，除非前面有反代压缩（re-111 o8）。
  4. **全部操作与 `webhooks:` 的负载可见**：文档里每个操作的路径与 `summary`、每个 `webhooks:` 项的名字都在页面上（展开到这一步至多点一次；以页面主体的 `innerText` 一次核齐全，再对几项做 `toBeVisible`，不逐个用定位器，re-112 o5）；`issue.updated` 一项的负载（信封的 `id`、`type`、`occurred_at`、`data`、`changes` 等顶层属性名）展开之后可见。
  5. **键盘可用**：只用键盘从页面开头到达导航、打开一个操作与一个 `webhooks:` 项，焦点看得见、内容进入视口。
  6. **“试用”关掉或不把令牌存进浏览器**：能关即关（页面上没有 “Try it”“Authorize”“Send” 一类的控件与令牌输入框）；关不掉的，在里面填一个假令牌、刷新之后存储（照 §2.10 的比法）里没有它。
  7. **许可证与 AGPL-3.0-only 相容**（re-111 I5，主控的 Ruling）：
     - 看两层：包本身与它带进生产依赖的每个包（`pnpm licenses list --prod --filter web --json` 装前装后之差）；以及预先打包在包内的第三方代码，分两步（re-112 m6）：
       1. **认出打包进去的包与版本**：包自带的第三方声明或合并的 `LICENSE`、构建产物里的 `/*! … */` 与 `@license` 横幅、它公开的构建清单，三处都读、取并集。横幅只用来认包，不用来定许可证。
       2. **每个认出的包的许可证**：取那个版本在 npm 上的 `package.json` 的 `license` 字段（SPDX 表达式）；认不出版本时取横幅里明写的 SPDX 标识；都没有，记 `UNKNOWN`、停下。例如 DOMPurify 的横幅写 “Apache license 2.0 and Mozilla Public License 2.0”，它的 `license` 字段是 `(MPL-2.0 OR Apache-2.0)`，照字段判即过。
     - 台账每行写包、版本、来源（哪个文件、哪一行）与取得的表达式，别人照着能重做。
     - 判法：许可证写成 SPDX 标识。允许的名单是 `MIT`、`ISC`、`BSD-2-Clause`、`BSD-3-Clause`、`Apache-2.0`、`0BSD`、`Python-2.0`、`CC0-1.0`、`Unlicense`、`BlueOak-1.0.0`。SPDX 表达式里 `OR` 任一项在名单内即过，`AND` 每一项都要在名单内。不在名单上的（`BSD-4-Clause`、`MPL-2.0`、`UNKNOWN` 与别的）不自行判过或不过：记下、停下，成为 §7 的有条件问负责人。
  8. **不带分析或遥测的代码**（re-111 I3，主控的 Ruling）：
     - 静态扫描（`t3-<候选>-scan`，`L/t3-scan.py`；re-112 m7 写定判据）：
       1. **地址与主机名**：构建出的文档页的块（第 3 条的那组文件）里，以 `http://`、`https://`、`//`、`ws://`、`wss://` 起头的字面量全部列出；主机名 = 这些地址里的主机，加上整串是“若干段 + 公共后缀表里的顶级域”的**字符串字面量**（只看字符串字面量，不看标识符与属性链，`e.target.value` 一类不算）。
       2. **归类**：任何部署之下，代码里有一条路把它当作请求的目标——`fetch`、XHR、`sendBeacon`、`img`/`script`/`link` 的地址、WebSocket、`iframe`——即算“会被请求的”，与在 `127.0.0.1` 上量时发没发无关；其余（命名空间、文档链接、许可证地址、只作显示的文字）是“不会被请求的”。逐个写进台账。
       3. **随主机而起的请求**（如 Swagger UI 的 `validatorUrl`，默认 `https://validator.swagger.io/validator`，只在文档不在本机时发）：以渲染器的配置关掉（`page.test.tsx` 核交给渲染器的参数），并在运行时核——T3 的探针故事与 K11 (page) 在页面上读渲染器生效的配置（各渲染器的取法由 T3 定，如 Swagger UI 的 `getConfigs().validatorUrl`；取不到的照实写明，只以 `page.test.tsx` 核）。关不掉的，算“会被请求的”。
       4. **分析与遥测的包**：以锁文件的差与 `pnpm why` 列出名字、说明或 npm `keywords` 里带下列任一词的包：analytics、telemetry、opentelemetry、tracking、sentry、posthog、segment、mixpanel、amplitude、gtag、google-analytics、datadog、newrelic、hotjar、plausible、matomo、bugsnag、rollbar、logrocket、fullstory、intercom（与关键词守卫的 `unsplash-telemetry` 对齐）。
     - 判法：有“会被请求的”第三方地址的候选不过。带这类包的候选取消资格，除非静态扫描证明它的代码不在构建出的块里（以那个包独有的标识或字符串——如收集地址的参数名——在这组文件里 0 命中为证，写明用了哪几个）；即使如此，选定它仍是 §7 的有条件问负责人。
- **另记**：
  - React 19.2 与 react-router 8.3 下 peer 是否满足（`pnpm install` 的警告）；新增的包数与 `node_modules` 的大小；要加的工作区设置（见上）。
  - 关键词守卫在副本锁文件上的命中：扫 `pnpm-lock.yaml` 的规则只有 `serve`、`storybook`、`analytics`、`plane-package`、`brand` 五条（以包名与文字判）；`unsplash-telemetry` 不看锁文件（re-111 I3 ③、m9 ③）。命中的候选不过，或停下报主控。副本里的守卫也扫未跟踪的文件（探针页与 `probe-openapi.json` 在 `web/**` 的规则之下），命中按文件分开记：锁文件里的包名，与探针页的配置（如为关掉上报而写的 `telemetry: false`、`analytics` 一类的选项）——后者是对候选真的约束，T10 的页面同样过不了 `make lint-web`，`tools/` 又不能改（re-112 o7）。
  - `pnpm audit --prod` 装前装后之差（已知漏洞）；最近 12 个月的发布次数与最后一次发布的日期；构建时长的变化；文档页首屏到第一个操作可见的毫秒数（chromium）。
  - 一个只在该渲染器的包里出现的字符串：T10 以它核渲染器只在文档页多出的块里（§2.9）。
- **选法**：三个引擎里八条都过的候选中，取 gzip 之和最小的；相差不到一成时依次看：不带进第二个界面框架（Vue）、新增的包少、不要工作区设置、`pnpm audit` 没有新的已知漏洞、最近 12 个月有发布。台账 `L/t3-renderers.md` 一张表（候选 × 引擎 × 八条与另记的各项，每格带收据标签）与选择的理由。
- **停法**：T3 做完即停，报告主控（表、提议、理由）。主控的 Ruling 写进 `PR`：选定的包与版本、它要的工作区设置的几行、它自动带进的 peer、两层许可证的清单、T11 的定位法；T10 照它做。
  - 停下问负责人的情形（§7 的有条件一问）：没有候选八条全过，而有候选只差大小一条（600 KiB 是起草人的数，放宽它还是自写由负责人定，re-111 m4 ②）；只有带分析或遥测的包的候选八条全过；选定的候选带进第二个界面框架、要工作区一级的 pnpm 设置、或有名单外的许可证。
  - 四个都不过（且不是上面的情形）：报告主控，照 `D:201` 写一个最小的自写页面（列出操作、参数、请求与回答的形状、`webhooks:` 的负载；不带“试用”；CSP 不放宽）。它要渲染 OpenAPI 3.1 的 `$ref`、`allOf`/`oneOf`、`type: [T, 'null']` 与 169 个操作，规模不小，届时由主控补 spec 的一节并做一次限定的预检（re-111 o10）。
  - 不得为了过条件而改 CSP、`webui` 或 `watchPage`。
- **台账另记**：每个候选的 `pnpm why`、两层许可证的清单、版本与发布日期；四份副本删掉之后 `ls /private/tmp/claude-501/` 里没有 `p3b-render-*`，本 worktree 的 `git status --porcelain` 为空、`package.json` 与锁文件不变（`git diff --quiet -- package.json pnpm-lock.yaml pnpm-workspace.yaml web/apps/web/package.json`）。

### 2.4 基线（T4，只出台账；检查点 0 在其后）

- **名单**（逐个，一套容器）：`t4-go-list`（bootstrap 顶层名，起草时 868）；`t4-apitest-list`、`t4-instance-list`、`t4-audit-app-list`（`go test -list . ./internal/platform/httpserver/apitest ./internal/modules/instance/... ./internal/modules/audit/app`）；`t4-calls-json`（`go test -p=1 -count=1 -json -run "ServesTheInstance|ServesTheAPIDocument|ExpireLogs|OnlyAPIResponses|SecurityHeaders|PublicOperationsAre|APIRoutesAre|WithoutSubIssueOrArchived|WithoutTabArchivedOrSnoozed|WithoutALimit|EveryContractDefault" ./internal/bootstrap`）。`t9-calls-json`、`t11-calls-json` 用同一个式子：它选得中本段的七个新顶层名（`ExpireLogs` 盖住 T2 的两个），`L/t12-margin.py` 只按两份日志里出现的名字算增量，所以八成的停线看得见 T2、T7–T9 的新测试（re-111 m8）。
- **契约的事实**：`t4-defaults`（`L/t4-defaults.py` 以 PyYAML 读 `api/dist/openapi.yaml`，数操作与 `webhooks:` 项——起草时 168 与 24——并列出每个带默认值的参数与请求体属性：起草时参数 24 个、在 17 个操作上，请求体 0 个——§2.8 的表）；`t4-lint-all`、`t4-lint-recommended`（`redocly lint api/dist/openapi.yaml --extends=all|recommended --format=json`，按规则数命中；`all` 对 OpenAPI 3.1 的 63 条规则逐条列出，含 0 命中的，规则名单从 `--extends=all` 的配置导出，见 §2.5 的表；起草时写的 66 条是 OpenAPI 3.2 的一套，T4 实测 63，主控的 Ruling 由 T12 改实）。
- **网页**：`t4-build-web`（`make build-web`）与 `t4-chunks`（`L/t4-chunks.py`，re-111 I2）：读构建出的路由清单（`build/client/assets/manifest-*.js` 的 `window.__reactRouterManifest`：`entry` 与各路由的 `module`、`imports`、`css`、`parentId`、`index`），求登录页（`/`）的路由链（从 `root` 起，以 `parentId` 与 `index` 求到 `(home)` 的页面，链写进台账）与 `entry` 的静态导入闭包——这组文件各自的字节与 gzip −9 字节、和——另存 `assets/` 的全表；T10 对它比（§2.9）。脚本另收 `--route <路由 id>`（re-112 m4）：从清单取该路由链的 `module`、`imports`、`css`，再递归解析这些文件里的动态导入（Vite 产物的 `import("./x.js")` 与 `__vite__mapDeps([...])` 的依赖表），得这条路由的**动态闭包**；清单只列静态导入，壳的 `lazy` 块（`provider.tsx` 的三个）与翻译的命名空间只在动态闭包里。T4 以登录页的路由跑一次，记下它的动态闭包；`t4-default-list`（609）；`t4-test-web-list`（`pnpm --filter web exec vitest list` 的文件数，T10 加的单测对它比）。
- **余量脚本**：`L/t12-margin.py` 的样本换成 P3a 的四次 CI（§2.12 的数）与 P3a 终检的本机秒数，`OTHER_PACKAGES` 的第 0 路取 25 秒（本段加 `AD`、instance、`apitest`、audit 的格）；注释照 P3b 改；`t4-margin-dry`（增量 0，三路的数照 §2.12 的底）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 609 passed。`L/pages.txt` 起草时已写 `m8-pages`，只由 `final.sh`（检查点 1 与终检，都在 T11 之后）读；检查点 0 与整审时的 `gates.sh` 不读它。

### 2.5 契约补齐与 lint（`D:199`、`H0`、P2b 第 12–13 条、P2c 第 2 条；T5）

- **根**（`api/openapi.yaml`，`info` 之后、`x-problem-codes` 之前）：`servers: [{url: /}]`（相对地址：提供这份文档的实例本身，路径都以 `/api/v0` 起头，不需要配置；一句注释写明）；`security: [{bearer: []}]`（文档的默认；每个操作照旧写自己的，`AT` 的写作规则照旧要求）。
- **对生成物的影响**（R1）：oapi-codegen 与 bodyshapegen 读模块文件，根的两项不进它们；openapi-typescript 不为 `servers`、`security` 出类型。所以根的两项只改 `api/dist/openapi.yaml`。本 Task 另加的描述（下面 48 处）在 Go 的生成码与 `schema.gen.ts` 里只成注释：`t5-gen-comments-only`（`L/t5-gen-comments.py`：Go 的生成码以 `go/scanner` 的记号流（略过注释，`L/t5-gotokens.go`）比 HEAD 与工作区，两者相同，另核去掉注释行之后增删的代码行压缩空白之后相同；`schema.gen.ts` 改动的行去掉注释行之后为空。起草时写的“`git diff -U0` 里改动的行去掉注释行之后为空”对 Go 不成立：oapi-codegen 把说明写在字段上方并空一行，gofmt 随之重排结构体字段的对齐，issue 的 `server.gen.go` 有 16 行代码只差空白——T5 的 Ruling，主控收）。
- **写作规则**（`AT`）：
  - 新文件 `AT/rules_top_test.go`：独立的 `topLevelViolations(doc *openapi3.T) []string`——顶层 `security` 恰是 `[{bearer: []}]`；`servers` 恰是一项 `{url: /}`。它**不进** `authoringViolations`（re-111 m2 ①）：`rules_cases_test.go` 手写的底文档 `ruleCasesBase`、`outboundCasesBase` 都没有根的这两项，并进去会让那里“底文档不违规／恰一条违规”的各格全红；`Load` 又在 `load` 里为路由剥掉了 `servers`。所以 `TestContractFollowsAuthoringRules` 另以 `newLoader().LoadFromFile(contractPath())` 载一份未剥的文档，对它调 `topLevelViolations`；`rules_top_test.go` 自带一份最小的底文档与反例（缺、多一项、别的地址、顶层 `security` 缺或为 `[]`）。`rules_test.go`（369 行）只加这两三行与 `security` 一函数的说明改写（模块文件的顶层 `security` 打包时被丢掉这一理由照旧成立，另说根的默认）。
  - 出站项（`AT/rules_outbound_test.go:30`）：`security` 由“不写或 `[]`”改为“必写 `[]`”：根有了默认的 `bearer` 之后，不写即按 OpenAPI 的语义要令牌，文档会说错（re-106 m8 的“不写与 `[]` 等价”从此不成立）。缺 `security` 另给一条新消息 `declares no security; a delivery asks for no credential: write []`；写了别的的旧消息去掉“or leave it out”，成 `declares security; a delivery asks for no credential: write []`。随之改的已有测试与说明（re-111 m2 ②，§2.12 的表逐个点名）：`rules_outbound_test.go` 的 `outbound` 的说明（“security left out or exactly []”）；`rules_cases_test.go` 的 `TestOutboundItemsFollowTheirRules` 的说明（“security left out passes as [] does”）、常量 `security` 的文字、“security left out”一格（`:216`，由不违规改为期望新消息）、“a scheme”与“a requirement of no scheme”两格（期望随常量变）。今天 24 项都已显式写 `[]`（起草时核过），契约不用改。
- **lint**（R2）：`api/redocly.yaml` 加规则，lint 的对象是打包之后的 `api/dist/openapi.yaml`（客户端与文档页看到的那一份；以根为对象会多出 21 条 `component-name-unique`——模块文件各自抄一份 `Problem` 等组件是有意的，打包时合并）。`extends: [all]`（redocly 2.53.3 对 OpenAPI 3.1 的一套是 63 条——起草时写的 66 条是 3.2 的一套，T4 实测；redocly 由锁文件钉在 2.53.3，升级时新规则会显出来、当场定），再逐条关掉与 nerve 的惯例冲突的，每条一句理由写在配置的注释里。起草时 `--extends=all` 的命中与处置：

| 规则 | 命中 | 处置 |
|---|---|---|
| `scalar-property-missing-example` | 873 | 关：契约以类型与说明定值，不写例子；例子会与说明走散 |
| `required-string-property-missing-min-length` | 372 | 关：必有的串可以是空串（如 `description`），该有下界的已写 `minLength` |
| `path-segment-plural` | 275 | 关：`/me`、`/api/v0`、`/archive` 一类的段不是集合 |
| `operation-4xx-response` | 168 | 关：错误一律是 `default` 的 problem 加 `x-problem-codes`（M2 设计 3.11），`AT` 核码 |
| `response-mime-type` | 168 | 开，`allowedValues: [application/json, application/problem+json]`：命中全是 problem 的 `application/problem+json`，配上即 0 |
| `operation-description` | 27 | 开、照改：5 个操作（`getMe`、`getProfile` 与草稿的取、改、删）与 22 个 `webhooks:` 项（`issue.updated` 与 `webhook.ping` 已有）各补一句 |
| `operation-operationId` | 24 | 关：命中全是 `webhooks:` 的项，P2c 的出站规则不许它们有 `operationId`（只有 nerve 的操作有）；nerve 的操作有 `operationId` 由 `AT` 的写作规则守 |
| `parameter-description` | 21 | 开、照改（服务端有默认而契约没写 `default` 的，如工作项列表的 `order_by` 是 `-created_at`，把默认写进说明，不写成 `default:`，否则目录守卫要多一格，re-111 o3）：21 个参数各补一句：路径参数 `draft_id`（两处）、`token_id`、`issue_id`、`comment_id`（四处）、`reaction`（两处）、`version_id`、`link_id`，组件 `AssetID`（`id`）与 `DraftID`，`issue-search` 的 `q`，工作项三个列表的 `group_by`、`sub_group_by`、`order_by`（共六处）——`t4-lint-all` 的指针为准 |
| `tags-alphabetical` | 6 | 关：标签的次序是文档页的目录次序，按模块讲述的先后排 |
| `boolean-parameter-prefixes` | 3 | 关：`archived` 沿用 Plane 与别的列表的名字 |
| `paths-kebab-case` | 3 | 关：命中是 `issue_comment.*` 三项，名字即事件类型（Plane 的五类资源名，`X-Nerve-Event` 的值） |
| `no-empty-servers` | 1 | 开：由根的 `servers` 消掉 |
| `info-contact` | 1 | 关：自托管，联系的是运维这个实例的人，不是一个厂商 |
| 其余 50 条（起草时写 53，以 3.2 的 66 条算的；T4 实测） | 0 | 开（守住：`no-unused-components`、`operation-summary`、`security-defined`、`no-ambiguous-paths`、`path-parameters-defined`、`no-invalid-media-type-examples` 等） |

  T4 的 `t4-lint-all` 若与此表不符，照实改表、写台账；命中的照改完之后 `t5-lint` 为 0。
- **`make`**：新目标 `lint-api`（`$(REDOCLY) lint api/dist/openapi.yaml --config api/redocly.yaml`，一行 `##` 说明；它不依 `gen-web`，契约一侧的变异要改 dist 本身再 lint）；`gen-check-web: gen-web` 的配方先 `$(MAKE) lint-api`、再核入库（写在配方里而不是并列的前提，`make -j` 下也不会读到写了一半的 dist，re-111 o7），`make gen-check` 因此带着它；持续集成的 web (1) 的“Generated code”一步照旧执行 `make gen-check-web`，`.github/` 不改。守它的接线：`t5-make-wiring`（`make -n gen-check-web` 的输出含 `redocly lint api/dist/openapi.yaml`）。
- **`WebhookURL`**（`api/modules/webhook.yaml:623-`，P2b 第 13 条）：说明加一句——带 `_` 的主机名（如 Compose 的服务名）与第 3、4 个字符是 `--` 的（如 `r3---sn-…`）都答 `webhook.url_not_allowed`，即使 HTTP 客户端拨得出；局域网的接收端以合乎规则的名字或 IP 登记。
- README“接口与代码生成”（`:53-63`）：`make gen-web` 多出 `openapi.json`（T6 写）、`make gen-check` 带 lint 与规则在 `api/redocly.yaml`（本 Task 写）、根的 `servers` 与 `security`。
- 格与变异见 plan 的“性质与变异”。lint 与写作规则都读 `api/dist/openapi.yaml`，所以契约一侧的变异改 dist 本身、只跑 `make lint-api` 与 `apitest`（不重新生成：`gen-web` 会从模块文件重写 dist，`mutate.py` 只复原它改的那个文件）：`t5-mut-servers`（dist 删根的 `servers`）→ `no-empty-servers` 与 `topLevel`；`t5-mut-security-top`（dist 删根的 `security`）→ `topLevel`；`t5-mut-param-desc`（dist 删一个参数的说明）→ `parameter-description`；`t5-mut-op-desc`（dist 删一个 `webhooks:` 项的说明）→ `operation-description`；`t5-mut-outbound-security`（出站规则改回“不写也行”）→ `rules_cases_test` 的那一格；`t5-mut-lint-wiring`（`gen-check-web` 去掉 `lint-api`）→ `t5-make-wiring`。

### 2.6 `openapi.json` 的生成（`D:198`、`:287`；T6）

- **转换**（R3）：`gen-web` 在 `redocly bundle` 之后加一行 `$(REDOCLY) bundle api/dist/openapi.yaml -o server/internal/platform/apidoc/openapi.json --config api/redocly.yaml`（不加依赖：redocly 已是开发依赖，`pnpm-lock.yaml` 钉住版本；不另写 Go 或 Node 的转换器——Go 的 map 不保键序，要保就得拿 YAML 的节点树另写一个工具；以打包后的 dist 为输入而不是再从根打一次，两者因此同源同义）。起草时在草稿区试过：609 010 字节、两空格缩进、键序与 dist 相同、末尾没有换行，与 dist 以 YAML 读出的对象相等，两次逐字节相同，`gzip -9` 之后 66 459 字节（re-111 m9 ⑤）。`GEN_WEB_OUT` 加这个路径，`gen-check-web` 因此核它入库且与 dist 一致。
- **`.gitattributes`** 加一行 `server/internal/platform/apidoc/openapi.json -text linguist-generated=true`，带一句注释（re-111 o6）：它的字节就是 `ETag`，也是 K11 (API) 逐字节比的对象，不做换行符转换；在 GitHub 上按生成物折叠（照 Plane 表结构快照与 River 迁移的先例）。
- **确定性**：`t6-gen-twice`（`make gen-web` 两次，之间与之后 `cmp` 与 `git diff --quiet`）；`t6-json-equals-dist`（台账脚本以 Python 读两者、比对象相等）；守“列进 `GEN_WEB_OUT`、`gen-web` 写它”的接线：`t6-make-wiring`（`make -n gen-web` 的输出含转换的一行，`make -p -n` 的 `GEN_WEB_OUT` 含这个路径）。
- **`AD`**（新包 `server/internal/platform/apidoc`）：`embed.go`——`//go:embed openapi.json` 与 `OpenAPI() []byte`（交一份拷贝：bootstrap 启动时取一次，调用者改它不影响别人）；包说明写明文件由 `make gen-web` 生成、不手改、`make gen-check-web` 守。格 `apidoc_test.go`：字节是一个 JSON 对象，`openapi` 为 `3.1.0`，`paths` 与 `webhooks` 非空，`servers` 为 `[{"url":"/"}]`；两次取得相等，改第一次的不影响第二次；**嵌入的就是打包的契约**——以 kin-openapi（已是模块的依赖）的 `openapi3.NewLoader()` 分别载入 `api/dist/openapi.yaml`（`LoadFromFile`）与嵌入的字节（`LoadFromData`），各以 `json.Marshal` 写出，两者相等（Go 一侧在 server 作业里核“没人手改、没漏生成”，不必等 web (1) 的 `gen-check-web`；不直接引 YAML 库，不改 `go.mod`）。kin 的模型对原文丢 4 处（一个空的 `properties: {}`、三个 `required: false`），手改落在那里这一格看不见，由 `gen-check-web` 的重生成核出——两道守卫互补（re-111 o1）。`archtest` 照过（产品代码只依赖标准库与 `embed`；kin 只在测试里）。
- README“接口与代码生成”补 `openapi.json` 一句；`make gen-web` 的 `##` 说明随之。
- 变异：`t6-mut-hand-edit`（改入库的 `openapi.json` 里一个说明的文字）→ “嵌入的就是打包的契约”一格（`gen-check-web` 会先重生成、把手改盖掉，所以它不是这条变异的守卫）；`t6-mut-not-listed`（`GEN_WEB_OUT` 去掉这个路径）→ `t6-make-wiring`；`t6-mut-shared`（`OpenAPI` 交出包里的切片本身）→ 拷贝一格。

### 2.7 `GET /api/v0/openapi.json`（`D:198`、`:214`、`:254`；T7）

- **契约**（`api/modules/instance.yaml`，根的 `paths` 加一行 `$ref`）：
  - `operationId: getOpenApiDocument`、`tags: [instance]`、`security: []`、`x-problem-codes: []`。
  - `summary` 与 `description`：这个实例运行的接口的 OpenAPI 3.1 文档，JSON，全部操作、`webhooks:` 的请求与问题码；公开；`ETag` 是字节的 SHA-256；回答带 `Cache-Control: no-cache`，浏览器存一份、每次带 `If-None-Match` 重验，文档不变时答 304、不重传（负责人 2026-12-09，Q2）；同名的 `If-None-Match` 头写成多行时答 400（生成的绑定不合并同名头，RFC 9110 把多行等同逗号相连，少见，re-111 o4），请写成一行、逗号分隔。
  - 头参数 `If-None-Match`（可选，`schema: {type: string}`，有说明）。
  - `'200'`：头 `ETag` 与 `Cache-Control`（都 `required`、`type: string`，后者的说明写 `no-cache`）；`content.application/json.schema` 是不带 `type` 的 `{description: …}`（任何 JSON；一份 OpenAPI 文档是开放的对象，写成 `type: object` 就得照写作规则闭合，R5）。
  - `'304'`：头 `ETag` 与 `Cache-Control`（同上）、没有体。
  - `default` 照例是 problem。
  - 生成物：instance 的 `server.gen.go`、`schema.gen.ts`、dist、`AD/openapi.json`（文档里有了提供它自己的操作）。
- **用例**（`IN/app/get_api_document.go`）：`NewGetAPIDocument(body []byte)` 在构造时算 `ETag` = `"` + SHA-256 的十六进制 + `"`（强校验器，由内容得出、同一个构建不变），`Execute()` 答 `Document{Body, ETag}`；`instance.New` 在 `Deps.APIDocument` 为空时答错（启动即失败：一个不带文档的构建不该起来）。
- **处理器**（`IN/adapter/http/api_document.go`）：
  - `If-None-Match` 按 RFC 9110 §13.1.2 判——逗号分隔的实体标签，弱比较（去掉 `W/` 前缀再比不透明的部分），`*` 匹配任何，坏的项跳过；对上即答生成的 `GetOpenAPIDocument304Response`，头 `ETag` 与 `Cache-Control: no-cache`。
  - 否则答本包的一个小类型，实现生成的 `VisitGetOpenAPIDocumentResponse`：设 `Content-Type: application/json`、`ETag`、`Cache-Control: no-cache`、状态 200，原样写出字节（R5：生成的 200 类型会经 `json.Encoder` 重编码，键序与字节都变，`ETag` 就对不上内容）。
  - 平台在处理器之前给 `/api/` 的回答设 `Cache-Control: no-store`（`HS/middleware.go:50-57`），处理器的 `Set` 盖掉它：例外只在这一个操作、写在它自己的契约与处理器里，平台的规矩不变（R4）。
  - 不设 `Content-Encoding`（不压缩，`D:198`）；HEAD 由 `net/http` 照 GET 答、不写体。`PublicOperations()` 加 `"GET /api/v0/openapi.json"`。
- **接线**（`BS/app_serve.go` 的 `route`）：`instance.Deps{…, APIDocument: apidoc.OpenAPI()}`（R6：instance 不 import `PF/apidoc`，字节由 bootstrap 交给它，`D:198`）。
- **格**：
  - 用例 `IN/app/get_api_document_test.go`：`ETag` 是那串字节的 SHA-256 加引号、两次相同、换一个字节即不同。空文档 `New` 答错的一格在 `IN` 的 `module_test.go`（新文件）。
  - 处理器 `IN/adapter/http/api_document_test.go`（经 `apitest` 的 `CheckResponse`）：200 的字节与给的相同、`ETag`、`Cache-Control: no-cache`；304 的五种 `If-None-Match`——相同、`W/` 相同、列表里有它、`*`、空格与逗号的写法——都带 `ETag` 与 `Cache-Control: no-cache`、没有体；200 的三种——不同、坏的、空。`IN/adapter/http/handler_test.go` 的 `get` 帮手照旧，新文件另有带头的那个。
  - 接线一级 `BS/api_document_test.go` 的 `TestServesTheAPIDocumentPublicly`（不起库的应用）：不带令牌 200、字节等于 `apidoc.OpenAPI()`、`Content-Type`、`ETag` 等于字节的 SHA-256、没有 `Content-Encoding`、`Cache-Control: no-cache`；再取一次 `ETag` 相同；带它 304、没有体、带 `ETag` 与 `Cache-Control: no-cache`；带 `W/` 的 304；带别的 200；每个回答过 `CheckResponse`。
  - 已有的 `TestOnlyAPIResponsesAreNotStored`（`BS/headers_test.go:58-81`）的表加一行 `{"/api/v0/openapi.json", "no-cache"}`，说明加“公开的接口文档除外（负责人 2026-12-09）”（改已有测试，§2.12 的表点名；文件 94 行）。
- 自动覆盖、不改的守卫：`TestPublicOperationsAreTheContractsPublicOperations`、`TestAPIRoutesAreTheContractsOperations`、`TestOperationsThatNeedATokenAnswer401WithoutOne`（公开的跳过）、`TestParametersThatDoNotBindAnswer400`（头参数不在 `ParamCases`）、`TestEveryProblemResponseDeclaresItsHeaders`、`TestThePermissionMatrixCoversEveryOperation`（`instance` 整个模块豁免）、`AT` 的 `TestEveryModuleRunsItsHTTPTestsThroughMain`、`TestContractFollowsAuthoringRules`；`headers_test.go` 的另两个测试不变。
- 变异：`t7-mut-reencode`（处理器以 `json.Marshal` 重编码）→ 处理器与接线两格的字节；`t7-mut-etag-const`（`ETag` 取常量）→ 用例一格与接线一格；`t7-mut-ignore-inm`（不看 `If-None-Match`）→ 304 各格；`t7-mut-strong-only`（不去 `W/`）→ 弱的那格；`t7-mut-wiring-bytes`（bootstrap 交 `[]byte("{}")`）→ 接线一格的字节；`t7-mut-not-public`（`PublicOperations` 去掉它）→ 接线一格的 200（与 `TestPublicOperationsAreTheContractsPublicOperations`）；`t7-mut-cache`（200 不设 `Cache-Control`，平台的 `no-store` 留下）→ 处理器的 200 格、接线一格与 `TestOnlyAPIResponsesAreNotStored` 的新行；`t7-mut-cache-304`（304 的 `Cache-Control` 给 `no-store`）→ 处理器与接线的 304 各格。

### 2.8 契约测试不写默认值（`D:202`、`H7` -06；T8、T9）

- **写回的地方**：`AT/apitest.go:171-176` 的 `validateRequest` 调 kin-openapi 的 `ValidateRequest` 时没有设 `SkipSettingDefaults`；kin-openapi v0.149.0 的 `openapi3filter/validate_request.go:188-216` 在参数缺省而 schema 有 `default` 时把它写进 `req.URL.RawQuery`（查询）、`req.Header`（头）或 cookie，`:342-393` 在 kin 自己校验请求体（`visitJSON`）时把属性的默认写进体、重编码并改 `ContentLength`（`validateRequest` 的 `defer` 只把体换回原来的字节，`ContentLength` 留着新的）。这一半对 3.1 的文档不成立（T8 实测，主控收）：kin v0.149.0 对 `openapi: 3.1.x` 的文档在 `validate_request.go:359` 加 `EnableJSONSchema2020()`，体交给 JSON Schema 2020 的校验器（`openapi3/schema_jsonschema_validator.go:290`），它从不写默认，只有它编译不了的 schema 才退回 `visitJSON`；所以写体的默认只发生在 3.0 的文档上，今天的契约（3.1，请求体 0 个默认，`t4-defaults`）不受它影响，T8 的请求体一格因此用 `openapi: 3.0.3` 的小契约。经 `call`（`BS/account_test.go:26`）、`w.send`（`BS/issue_world_test.go:141`）与 74 处 `CheckRequest` 的测试，发出的请求从不缺省带默认的参数。
- **改法**（R10）：`Options` 加 `SkipSettingDefaults: true`（kin-openapi 在设了它时不动请求）。格 `AT/apitest_defaults_test.go`（新文件）：真契约上一个不带 `limit` 的 `GET /api/v0/me/api-tokens` 经 `CheckRequest` 之后 `RawQuery` 仍为空、头与体不变；一个手写的小契约（`openapi: 3.0.3`，理由见上一条：写成 3.1 时 kin 不写体的默认，这一格与 `SkipSettingDefaults` 无关、变异杀不死它）上请求体属性带默认的 POST，经过之后 `ContentLength` 与体的字节都不变。变异 `t8-mut-write-defaults`（去掉 `SkipSettingDefaults`）→ 这两格，与下面每一格的“发出的请求没有这个参数”一句。
- **契约里带默认值的**（`t4-defaults` 起草时的数，请求体 0 个）：

| 参数 | 默认 | 操作 | 服务端兑现的地方（起草时读过） |
|---|---|---|---|
| `limit` | 50 | `listDraftAssetPreparations`、`listApiTokens`、`searchIssues`、`getIssueAttachments`、`getCommentAttachments`、`getDraftAttachments`、`listDrafts`、`listMemberIssues`、`listWorkspaceIssues`、`listIssues`、`listIntakeIssues`、`listIssueActivities`、`listDescriptionVersions`、`listIssueComments`、`listNotifications`、`listWebhookDeliveries`、`listApiCalls`（17 个） | `internal/shared/page.go:13-21` 的 `PageSize(nil)` 答 50，由各用例或查询的解析调（`git grep -n 'shared.PageSize'` 13 处；工作项三个列表经 `issue/domain/list_query.go:108`，搜索经 `issue/domain/search.go:33`、`:88`，收集箱经 `issue/domain/intake_query.go:115`） |
| `sub_issue` | `'true'` | `listIssues`、`listWorkspaceIssues`、`listMemberIssues` | `issue/domain/list_query.go:43` 的 `ListFilters{SubIssues: true}` |
| `archived` | `'false'` | `listIssues` | `ListFilters.Archived` 的零值（`list_filters.go:25-33` 只在给了时改） |
| `tab` | `'all'` | `listNotifications` | `notification/domain/filter.go:88-91` |
| `archived`、`snoozed` | `'false'` | `listNotifications` | `filter.go:107` 的 `v.Archived != nil && *v.Archived` 等 |

- **逐个，不按类**（R10）：每个带默认值的（操作，参数）一格“省略它即得到默认”，共 24 格；每格两句——发出的请求里没有这个参数（守 `apitest` 不再写回），回答是默认的结果（守服务端兑现）。理由：M7-M8-06.1 写的是“至少各列表的 `limit`”；17 个 `limit` 虽然都经 `shared.PageSize`，从处理器到它的那一段各操作各写一次，按类只能证明那个函数，证明不了每个操作把参数原样交了过去；逐个的代价是种数据（见下），约 8–12 秒本机，可承受（§2.12）。
- **T8**（字符串默认，7 格，两个顶层测试）：`BS/contract_defaults_filters_test.go`——`TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults`：一个父项与一个子项、一个已归档的项（完成组的状态之下归档），三个列表不带 `sub_issue` 都列出子项（`listMemberIssues` 带 `relation=assigned`，种的项指派给调用者），`listIssues` 不带 `archived` 不列已归档的；`TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults`：调用者有一条普通的、一条被提及的（`mentions` 页签的）、一条已归档的、一条暂缓中的通知（照 M7 的通知世界种），不带三个参数只列出普通的那一条。各带对照：同一请求显式带上默认值，答案相同；显式带上非默认的值，答案不同（证明这一格看得出区别）。
- **T9**（`limit`，17 格，一个顶层测试 `TestListsWithoutALimitAnswerAPageOfFifty` 在 `BS/contract_defaults_limit_test.go`，子测试一个操作一格，共用一个世界）：每格种至少 51 行、不带 `limit` 取第一页。断言按操作写（re-111 m1）：16 个答 50 行与非空的 `next_cursor`；`searchIssues` 的回答只有 `data`（契约里没有 `next_cursor`，`ParseSearchQuery` 以 `shared.DefaultPageSize` 起，`issue/domain/search.go:33`），断言 50 行（种了 51 个命中）；回答带 `total` 的（`listDrafts`、三个工作项列表、`listIntakeIssues`）另断言 `total` 为种下的数。种法以便宜为先：51 个令牌；51 个指派给调用者、标题带同一个词的工作项（四个工作项的列表与搜索共用）；51 个收集箱的项；51 个草稿；一个草稿上 51 个准备；一个工作项上 51 次改动（动态）；两人交替改描述 51 次（合并窗口只合同一个人 600 秒之内的，`issue/domain` 的 `CanMergeDescriptionVersion`）或拨业务时钟；另一人的 51 条评论（评论与调用者的通知共用）；投递记录与三种附件以 SQL 种（照 `BS/asset_attachment_capacity_fixture_test.go` 的先例，“这些行证明计数与分页，不证明上传”），调用日志取上面各写自己的行（等写入器写完）。哪些用接口、哪些用 SQL 由 T9 定、写台账，用 SQL 的写明它绕过了什么。
- **目录守卫**（T9，`TestEveryContractDefaultHasAServerCase`，不起库）：`AT` 的 `Operation` 新导出 `Defaults()`（参数的位置、名字与默认值，`AT/operations.go`），守卫把契约里全部带默认值的（操作，参数）与两个文件的格的表比：多一个（契约新加了默认值而没有格）、少一个、默认值不同都失败。变异：`t9-mut-catalog-drop`（表里删一行）→ 守卫；`t9-mut-dist-default`（手改 `api/dist/openapi.yaml` 给一个参数加 `default`）→ 守卫。
- **会不会暴露服务端没兑现的默认**：起草时读过上表的每一处，都兑现了（预检逐处再读过）。另一处随之去掉的副作用（re-111 o2）：kin 写默认值时以 `req.URL.RawQuery = q.Encode()` 重编整串查询（`validate_request.go:207`）——键排序、重新转义，`URL.Query()` 解不了的坏转义整对丢掉；凡省略了带默认值的参数的旧测试，发出去的查询串一直是被规整过的，从此原样发出。服务端以解码后的值判，结果应当相同；T8、T9 以格实证，另在本机三路（T9 之后）里看全部经 `call`、`w.send` 的旧测试——它们从此不带默认值地发请求，红了即是一个依赖写回的测试或一个没兑现的默认：后者是产品的缺陷，照 RED/GREEN 在 T8 或 T9 里修，修法改变客户端看得到的回答时停下报告主控（§7 的有条件一问）；前者的测试照“回归的边界”报告主控再改。
- 变异（服务端）：`t9-mut-page-default`（`shared.DefaultPageSize` 改 49）→ 17 格；`t9-mut-one-limit`（一个用例——如 `webhook/app/list_deliveries.go`——把 `limit` 换成 `&twenty`）→ 只那一格；`t8-mut-sub-issue`（`list_query.go:43` 去掉 `SubIssues: true`）→ 三格；`t8-mut-archived`（`ListQuery` 的默认加 `Archived: true`）→ 三格（T8 实测）：`listIssues` 的 `archived`，与 `listWorkspaceIssues`、`listMemberIssues` 的 `sub_issue`——这两个列表不收 `archived`，与 `listIssues` 共用 `ParseListQuery` 的默认，变异让它们也只列出归档的；`listIssues` 的 `sub_issue` 一格显式带 `archived=false`，照过；`t8-mut-tab`（`filter.go:88` 的默认改 `TabMentions`）→ 通知的 `tab` 一格；`t8-mut-notif-archived`（`filter.go:107` 的 `Archived` 改为“没给即真”）→ 通知的 `archived` 一格；`t8-mut-snoozed`（`Snoozed` 同改）→ 通知的 `snoozed` 一格。

### 2.9 `/api-docs` 页与帮助菜单（`D:201`、`:295`、`H2` §4；T10，照 T3 的裁定）

- **路由**（`WEB/app/routes/core.ts`）：`route("api-docs", "./(all)/api-docs/page.tsx")`，放在 `layout("./(all)/layout.tsx", …)` 之内、“STANDALONE ROUTES”一段（与个人设置并列），不在任何 `AuthenticationWrapper` 之内（R8）：页面在 app 壳（`app/layout.tsx` 的 `AppProvider`：store、翻译、主题、`InstanceWrapper`）之内。壳在未登录时只多 `GET /api/v0/instance` 一个请求（S2 的规矩），并照 next-themes 往 `localStorage` 写 `theme`（任何一页都这样）；已登录时，壳加载的令牌管理器在这个标签页里续期一次会话（`POST /api/v0/auth/refresh`，同一个 `login_id`，与任何新开的 app 标签页相同，re-111 I1）。React Router 按路由分块，页面模块与渲染器（以 `React.lazy` 再分一块，页面的壳先画）都不进登录页的块。
- **登录页的块**（re-111 I2，主控的 Ruling）：`t10-chunks` 以 T4 的 `L/t4-chunks.py`（读路由清单）求同一组文件——`entry` 的静态导入闭包与登录页的路由链（`root` → `layout` → `(home)` 的布局与页面）的 `module`、`imports`、`css`——两句：
  1. 这组文件 gzip −9 之和对 `t4-chunks` 的差 ≤ 2 KiB（2048 字节）。路由清单本身不在这组文件里（它由 `index.html` 加载），`common-*.js` 是动态导入、也不在其中；组内的差只来自改了名的导入（被引的块的哈希变了，每处 8 个字符），量级是几十字节，2048 是很松的上界，所以不写“逐字节不变”；差的来源（改了名的导入）逐个列进台账（re-112 o4）。T10 实测 +149 字节、在界内，但差不只来自改了名的导入（照实改）：`use-sync-external-store/shim`（react-i18next 经 `@nerve/i18n` 用它）从 `react-dom-*.js` 拆成自己的 `shim-*.js`——文档页的路由模块引 `@nerve/i18n` 而不引 `react-dom`，Rolldown 于是把它单拆出来——静态闭包 71 → 72 个文件（新块 gzip 444、`react-dom` −295，壳的 `layout-*.js` 与 `tooltip-*.js` 各多一条 `import`），其余 26 项才是改了名的导入。
  2. **渲染器只在文档页多出的块里**（re-112 m5）：“文档页多出的块”= 文档页路由的动态闭包减去登录页路由的动态闭包（`t4-chunks.py --route`，§2.4；re-112 m4）。T3 记下的、只在该渲染器的包里出现的字符串，在 `build/client/assets/` 的全部文件里只出现在这组块里（至少 1 处），别的文件 0 命中——静态闭包与壳的懒加载块两路都盖住，不必知道登录页加载了什么。
  这组“文档页多出的块”也是 `t10-static-scan` 的对象；T11 以浏览器量的名单（K11 (page) 的附件）与它比一次，不同即写台账。
- **页面**：
  - 文档的地址是一个常量 `"/api/v0/openapi.json"`，以 `satisfies keyof paths`（`@nerve/api-client` 生成的类型）核它在契约里（类型来自 OpenAPI；契约删了这个操作，`tsc` 即失败）。
  - 渲染器自己同源取（或页面以 `fetch(url, {credentials: "omit"})` 取了交给它，视渲染器的接口，T10 照 T3 定）：**不经生成的带令牌的客户端、不发 `Authorization`、不读会话**（K11 (page) 以 context 一级的请求监听核，§2.10）。
  - “试用”与凭据的选项关掉；不加载外部字体（系统字体或 `@fontsource` 已有的）；搜索若以 `blob:` 起 worker 而被 CSP 挡，关掉搜索（CSP 不放宽）。
  - 页面自己的字（标题、回到 Nerve 的链接）经 `t()`，中英文同一提交加键：标题与帮助菜单同用 `api_documentation`，回到 Nerve 的链接另一个键 `back_to_nerve`（en “Back to Nerve”、zh-CN “返回 Nerve”；不借 `common.go_back`，那是“返回上一页”，这里去 `/`；T10 的 Ruling）；`<title>` 经路由的 `meta`。
- **依赖**：渲染器经 `pnpm-workspace.yaml` 的 `catalog` 钉准确的版本，`WEB/package.json` 写 `"<包>": "catalog:"`，锁文件随之（渲染器与工作区开着的自动装 peer 带进的包，re-111 m5）；T3 的 Ruling 若定了别的工作区设置（须负责人先答，§7），照它加。新加的 npm 依赖的两层许可证、大小、维护状况在 `L/t3-renderers.md`（T3）与 `SR` §4.7（T10）；`t10-licenses` 照 §2.3 第 7 条的两层与判法再核一次，`t10-static-scan` 照第 8 条对真实构建的“文档页多出的块”（上面第 2 句的那组）再扫一次。类型与挂法（照实改，T10 的 Ruling）：选定的 RapiDoc 是 web component，页面不以 JSX 写它，也不另写声明文件——渲染器模块以 `import rapidoc from "rapidoc"` 取包的默认导出 `{RapiDoc}`（注册为 `<rapi-doc>` 的那个类），在 effect 里 `new rapidoc.RapiDoc()`、逐个设属性、`append`、`loadSpec(spec)`、卸载时 `remove()`，类型来自包自带的 `dist/rapidoc.d.ts`（属性表 `satisfies RapiDocAttributes`）。T3 的 Ruling 写的是只引副作用的 `import "rapidoc"` 加 `document.createElement("rapi-doc")`：那让 oxlint 多一条 `import/no-unassigned-import`，15 条过了上限 14，上限不升、也不加 disable；以值导入，元素是同一个类、在同一个时刻建，日后包加了 `sideEffects: false` 也摇不掉（`t10-mut-renderer-in-entry` 的同一个顾虑）。knip、oxlint 的上限（`WEB` 的 `check:lint` 14 条，不变）、`check:types`、`check:format` 都过。
- **保留名单**（R9，负责人 2026-12-09 定 Q1）：`server/internal/modules/workspace/domain/reserved_slugs.txt` 的 `[app]` 段加 `api-docs`（`navigation.test.ts:203-210` 要求 `[app]` 恰是 `core.ts` 的顶层静态段加 `public/` 的顶层目录，不加即红）；`workspace/domain/reserved_test.go:82-90` 的 `TestFileNamespacePreservesReservedNames` 的名单加 `api-docs`（改已有测试，§2.12 的表点名；它的说明写的正是“新保留的名字会把同名的工作区的页面挤掉”——v0 之前没有已发布的实例）。
- **帮助菜单**（`WEB/core/components/workspace/sidebar/help-section/root.tsx`）：“文档”之后加一项“API 文档”（键 `api_documentation`：en “API documentation”、zh-CN “API 文档”，放在 `common.json` 与“documentation”相邻），`window.open("/api-docs", "_blank", "noopener,noreferrer")`，与“文档”一样开新标签页；只加项、不改菜单的结构（M3-17 不在 M8，`D:296`）。
- **web 单测**：`help-section/root.test.tsx`（新）：菜单里有名为 “API documentation” 的菜单项，选它即以那三个参数调 `window.open`；`navigation.test.ts` 不改（它从源码读出 `"/api-docs"` 并要求它落在页面上，加了路由即过）；页面的单测 `(all)/api-docs/page.test.tsx`（新）：交给渲染器的文档地址是那个常量、试用与凭据的选项是关的（照渲染器的接口断言属性或参数）。
- 变异见 plan：`t10-mut-menu-href`（菜单项开 `/api-doc`）→ 菜单的单测（`navigation.test.ts` 读源码里以 `/` 起头的字面量、要求落在页面上，但 `/api-doc` 只一段，落在工作区首页的 `:workspaceSlug` 上，它抓不到一段的错字；T10 实测，照实改）；`t10-mut-new-tab`（`"_blank"` 改 `"_self"`）→ 菜单的单测；`t10-mut-reserved`（保留名单去掉 `api-docs`）→ `navigation.test.ts` 与 `reserved_test.go`；`t10-mut-try-it`（打开试用）→ 页面的单测与 K11 (page) 的“没有试用的控件”一句；`t10-mut-renderer-in-entry`（`app/root.tsx` 静态 import 渲染器、并在 `Root()` 里引用一下，免得日后某版加了 `sideEffects: false` 被摇掉，re-112 o4）→ 起草时写“`t10-chunks` 的第 2 句”，T10 实测死在构建：SPA 模式在 Node 里求值 `root.tsx` 以预渲染 `index.html`，自定义元素在那里定义不了（`Prerender: … Received a 500 status code from entry.server.tsx`），渲染器进 `root.tsx` 连构建都过不去；证 `t10-chunks` 对静态闭包那一路的是另加的 `t10-mut-renderer-in-entry-client`（`app/entry.client.tsx`，清单的 `entry` 模块、只在浏览器求值，照它自己 `void polyfills` 的先例引一下）→ 两句都失败（静态闭包 +182 267 gzip 字节、两个独有字串在静态闭包新多的 `rapidoc-min-*.js` 里，文档页多出的块里 0 处）；`t10-mut-renderer-in-shell`（`core/lib/wrappers/store-wrapper.tsx` 同样引渲染器：壳的懒加载块，不在静态闭包里，re-112 m5）→ `t10-chunks` 的第 2 句；“不经登录的包装层”由 T11 的 `t11-mut-auth-wrapper` 证（页面包进 `AuthenticationWrapper` → 未登录被带去登录页）。

### 2.10 K11 的 e2e 与 `m8-pages`（`D:42`、`:364`；T11）

- 新文件 `e2e/stories/apidocs/k11-api-docs.spec.ts`，两条：
  - **K11 (API)**：以 `request` 不带令牌取 `/api/v0/openapi.json`：200、`content-type` 是 `application/json`、没有 `content-encoding`、`cache-control: no-cache`，体与仓库里的 `server/internal/platform/apidoc/openapi.json` 逐字节相同（证明 `make build` 的程序嵌的是入库的这一份），`etag` 是体的 SHA-256 的十六进制加引号；再取一次 `etag` 相同；带它的 `If-None-Match` 答 304、没有体、`cache-control: no-cache`。
  - **K11 (page)**，两半，都以 context 一级的 `request` 监听（在第一次导航或点菜单之前挂上：新标签页的第一批请求早于 `waitForEvent("page")` 返回）记下每个请求的地址、方法与头。故事开头另在 `127.0.0.1` 上以 `listen(0)` 起一个只计数的小 HTTP 服务（re-112 m3：系统给的临时端口在 bad port 表之外，表上最大的是 10080；它本身就是别的来源；T11 用测试夹具已有的 `webhookReceiver`——`startWebhookReceiver`：`127.0.0.1`、`listen(0)`、记下每个请求、测试结束即关——不在故事里另写，夹具不改，T11 的 Ruling），“第三方 0”一句以 `{到别的来源的请求数, 计数服务收到的数}` 等于 `{0, 0}` 断言，变异之下两个数都是 1，证明不靠调试协议对被拦请求的报法：
    1. **未登录**：
       - 先以同一引擎里另一个新的、未登录的上下文开 `/`（登录页），等它画好，记下它的存储——`localStorage` 与 `sessionStorage` 的键与值、IndexedDB 的库名、cookie——作基准（今天是 `{theme: "system"}`）。
       - 一个新的、未登录的上下文开 `/api-docs?p3b-probe=<计数服务的端口>`（`watchPage` 在第一次导航之前；页面不读这个参数，它只给 `t11-mut-third-party` 用）。主文档的 `content-security-policy` 是 `webui` 的（`default-src 'self'; script-src 'self'` 起头、没有 `worker-src`）。
       - 文档里每个操作的路径与 `summary`、每个 `webhooks:` 项的名字都在页面上（以页面主体的 `innerText` 一次核齐全，再对几项做 `toBeVisible`，re-112 o5），`issue.updated` 的负载展开之后可见（T3 定的找法）；随主机而起的请求（如 `validatorUrl`）在渲染器生效的配置里是关的（§2.3 第 8 条，T3 定取法；取不到的不写这一句，只以 `page.test.tsx` 核）；只用键盘打开一个操作与一个 `webhooks:` 项；页面上没有试用与授权的控件（T3 定的定位法，如名为 Try it、Authorize、Send 的按钮与令牌输入框，re-111 m6）。
       - 接口请求恰是 `GET /api/v0/instance` 与 `GET /api/v0/openapi.json` 各一次（以排好序的列表比，不以集合比；T3 量到渲染器另有同源请求时照实写进断言）；没有失败的请求与未处理的异常（控制台照 `expectQuietConsole`，渲染器的警告若有，照 S2 的先例逐条点名，不放宽观察器）。
       - 文档页的块 gzip −9 之和（在展开与键盘操作之后、离页之前；减去基准那个上下文开 `/` 加载的）≤ 614 400 字节，数写进测试的附件。
       - 离页之前的存储与基准相同：文档页不多出任何键、不改任何值（re-111 I1 ①）。
       - 离页之后的观察窗口（re-111 I3 ②，同 §2.3 第 2 条）：把 `document.visibilityState` 改为 `hidden` 并派发 `visibilitychange`，导航到 `about:blank`（`pagehide`），再看 6 秒。从开页到这 6 秒结束，context 一级的请求里：到 nerve 的来源之外的为 0、计数服务收到 0；到 nerve 的接口请求恰是上面那两个、各一次（离页之后不得多出）；`cspViolations` 为空（离页之后旧文档的违规不再报出，那一段只以请求判）。T3 的正对照看不见 `pagehide` 里的请求的引擎，这一段只是负例的等待：故事的说明与 `SR` 照实写，不写成“三个引擎证过”（re-112 m2）。
    2. **已登录**：一个 `signedInPage` 从侧栏的帮助菜单选“API 文档”，新标签页打开 `/api-docs`、列出操作。
       - 文档页标签页取 `/api/v0/openapi.json` 的请求不带 `authorization` 头（re-111 I1 ③）；它的接口请求恰是 `POST /api/v0/auth/refresh`、`GET /api/v0/instance`、`GET /api/v0/openapi.json` 各一次（续期是壳的令牌管理器做的，任何新开的 app 标签页都这样）。
       - 关掉文档页之后，原页面的 `nerve.auth` 记录的 `login_id` 不变（刷新令牌已轮换，所以不比整条记录）。
       - 离页之后同 ① 的观察窗口：没有到别的来源的请求，接口请求不多出。
- **`e2e/playwright.m8-pages.config.ts`**（照 `playwright.m7-pages.config.ts`）：`testMatch: /stories\/[\w-]+\/k\d+(?:-k\d+)?-[\w-]+\.spec\.ts$/`、`grep: /K\d+(?:–K\d+)? \(page\)/`，三个引擎；`e2e/package.json` 加 `"test:m8-pages"`（只加脚本，不加依赖）；`L/pages.txt` 起草时已写 `m8-pages`。它的 `testMatch` 也选得中已有的 `k2-…`、`k10-…`，靠 `grep` 的 “(page)” 只剩 K11 (page)。M8 之后的段（P4 的 K10、K12 的页面故事）沿用它。
- 默认套件 609 → 611（`t11-default-list`）；`t11-m8-pages-list`：每个引擎 1 条。K11 (page) 多了离页之后的两个 6 秒，每个引擎约多 12 秒。
- **实施的取法**（T11 的 Ruling，主控收；照实补）：
  - 这个故事文件 `test.use({ trace: { mode: "retain-on-failure", snapshots: false } })`：默认配置的 `retain-on-failure` 在每个动作上给 RapiDoc 约 4 MB 的影子树拍 DOM 快照，K11 (page) 因此 56 秒；去掉快照之后约 19 秒，失败时的 trace 仍有动作、截图与网络。`trace` 是 worker 级的选项，这个文件因此单独一个 worker（多起一个 nerve，约 3 秒）；配置文件与夹具不动。
  - 每个性质写成一句软断言（`expect.soft`，`e2e/` 里第一次用；步骤的等待与 `expectQuietConsole` 仍是硬的）：一次运行列出失败的每一句，变异因此看得出“只失败在哪一句”（如 `t11-mut-third-party` 只在第三方一句）。
  - 标题照 T3 的正对照写：“nothing sent elsewhere, nor after the page is left in the engines that report it”——chromium 的 context 监听看不见 `pagehide` 里的请求，那里离页的一段只是负例的等待，标题与说明不写成三个引擎都证过；`t11-mut-beacon` 在 firefox、webkit 失败、在 chromium 存活，即是这一点。
- 变异：
  - `t11-mut-third-party`（re-111 m7、re-112 m3）：页面读查询串的 `p3b-probe`，以 `window.open("http://127.0.0.1:<它>/p3b-probe", "_blank", "noopener")` 开计数服务——CSP 不管导航，不报违规；弹出页属同一个 context，context 一级的监听记到一个到别的来源的请求，计数服务收到一个 → 第三方一句（`{1, 1}`，只让这一句失败：`watchPage` 只看文档页，弹出页的请求不是接口请求）。不用 9 号一类的端口：它在浏览器的 bad port 表上，请求在发出之前就被拦下。默认的 e2e 配置没有存储的来源，CSP 的 `img-src` 里没有可放行的别的来源，所以也不用图。
  - `t11-mut-csp-link`（页面加一个指向 `https://example.invalid/x.css` 的 `<link>`）→ CSP 违规一句。
  - `t11-mut-inline-script`（页面以 `eval` 或内联的 `<script>` 跑一句）→ CSP 违规一句。
  - `t11-mut-store-token`（页面往 `localStorage` 写一个键）→ 未登录的存储一句。
  - `t11-mut-token-client`（页面改以 `apiFor(tokenManager.state.loginId)` 取文档，带 `Authorization`）→ 已登录的“不带 `authorization` 头”一句（re-111 I1 ③）。
  - `t11-mut-beacon`（re-112 m2：页面在 `pagehide` 时 `fetch("/api/v0/instance", {keepalive: true})`——与要防的分析库同一个机制；同源，CSP 放行）→ 未登录一半的“接口请求恰是那两个、各一次”一句（只在离页之后多出，证观察窗口延到了离页之后）。以 `m8-pages` 在三个引擎各跑（chromium 与 firefox 一起、webkit 单独 `--workers=2`）；T3 的正对照看不见的引擎里它活下来是预期，照实记。
  - `t11-mut-auth-wrapper`（页面包进 `AuthenticationWrapper`）→ 未登录那一半。
  - `t11-mut-bloat`（页面静态 import 一个大的模块，T11 照实挑一个让块过 600 KiB 的）→ 大小一句。
  - `t11-mut-api-bytes`（bootstrap 交 `apidoc.OpenAPI()` 之外的字节，同 `t7-mut-wiring-bytes`）→ K11 (API) 的逐字节一句。

### 2.11 文档、检查点 1 与分支 CI 2（T12；Step 1–3 由实现代理做，Step 4–5 是主控的）

- `README.md`：“前端”一节加文档页一条（`/api-docs`，不登录可开，渲染器与它的版本，“试用”关着；文档页本身不读会话、不带令牌地从 `/api/v0/openapi.json` 取文档，已登录时它所在的标签页与别的 app 标签页一样续期一次会话）；“部署”一节加 `openapi.json` 一句（公开、`ETag`、`Cache-Control: no-cache`——浏览器存一份、每次重验，没变答 304，是 `/api/` 一律 `no-store` 的例外，负责人 2026-12-09；不需要配置，`servers` 是相对的）；“接口与代码生成”已在 T5、T6 改。
- `docs/v0/plane-diff.md` 三·接口差异加一行“接口文档（M8/P3b）”：Plane 以 drf-spectacular 在 `ENABLE_DRF_SPECTACULAR=1` 时提供 `/api/schema/` 与它的 Swagger、Redoc 两页（`plane/apps/api/plane/urls.py:27-38`，`settings/common.py:561` 默认 `0`），两页从 CDN 取脚本（drf-spectacular 的默认，`settings/openapi.py` 没有改它）；nerve 恒提供 `GET /api/v0/openapi.json` 与 `/api-docs`，渲染器打进构建、不请求第三方。
- `docs/v0/frontend-changes.md` §3.1 的表加一行（接口文档页与帮助菜单的“API 文档”，M8/P3b，已完成）。
- 三份交接的“处理结果（M8/P3b）”：`H0`（lint 规则与 `servers`、`security`，本条关闭；405 一半照 `D:638` 进 v0 之后，由收尾写进 `docs/v1/handoffs/M8-closeout.md`）；`H2` §4（文档页不请求第三方、没有 CSP 违规，证据是 K11 (page) 与 `m8-pages` 三个引擎，本节关闭；离页之后那一段照 T3 的正对照写：看不见 `pagehide` 里的请求的引擎，那一段只是负例的等待，防线是 CSP 与静态扫描，re-112 m2）；`H7` -06（`SkipSettingDefaults`、24 格与目录守卫、`t8-mut-write-defaults`，本条关闭）。P2b 第 12、13 条与 P2c 第 2 条、P3a 第 2 条在 `SR` §2 的表里各写去处。
- 总体设计 `docs/v0/v0-design.md:470`（`/api/` 下的回答不能被缓存）一句加“公开且不带凭证的接口文档 `GET /api/v0/openapi.json` 除外：`no-cache`，见 M8 设计 §15 I”（负责人 2026-12-09 的 Q2；行内改）。
- `D:522` 照进度改；`D` 的别处若与实施不符，照实行内改并写进 `SR` §8（`D` 在预检修正之后是 771 行，T12 只做行内改）。
- `SR` §1–§8（§7 照 §5）。
- **检查点 1 与分支 CI 2**：照 §2.12。

### 2.12 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；`L/pages.txt` 是 `m8-pages`（起草时写；`final.sh` 在名字没有配置文件时停在门禁之前，所以只在 T11 之后用），`final.sh` 在 chromium 与 firefox、再在 webkit 单独 `--workers=2` 跑它。快核 `L/cp1-quick.sh`（基线 `18466e08`）七项：
  - `<p>-default-list`：611。
  - `<p>-e2e-scope`：`e2e/` 恰是 `A e2e/stories/apidocs/k11-api-docs.spec.ts`、`A e2e/playwright.m8-pages.config.ts`、`M e2e/package.json`，且 `e2e/package.json` 只多 `test:m8-pages` 一行（连同前一行加的逗号）。
  - `<p>-web-scope`：`web/` 对基线的改动恰是 `L/t10-web-files.txt`（T10 提交之后记下、主控核过的名单，含 `schema.gen.ts`）。
  - `<p>-ci-scope`：`.github`、`turbo.json`、`tools/go-test-shard.sh` 不变。
  - `<p>-make-scope`：`Makefile` 对基线的差逐行只在 `GEN_WEB_OUT`、`gen-web` 的说明与转换一行、`lint-api` 目标、`gen-check-web` 的说明与配方里的 `$(MAKE) lint-api` 之内。
  - `<p>-keywords-scope`：`tools/keywords.json` 不变。
  - `<p>-lock-scope`：根的 `package.json` 不变；`pnpm-workspace.yaml` 对基线的差恰是 `L/t10-workspace-lines.txt`（T10 提交之后记下的、主控照 T3 的 Ruling 核过的行：`catalog` 加渲染器一行，T3 的 Ruling 定了的工作区设置另几行，re-111 m5）。
- **检查点与 CI**：0（T4 之后）；本机三路（T9 之后，主控，当场以 `t9-calls-json` 跑一次 `L/t12-margin.py`）；分支 CI 1（T11 之后）；1（T12）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **每个提交都绿**：T5、T6、T7 的提交之后各跑 `make gen-check`，GREEN 各跑整个 `./internal/archtest/...`；T5、T7、T8、T9 跑整个 `./internal/platform/httpserver/apitest/...`；T10 跑 `make lint-web`、`make knip`、`make test-web` 与 `make build-web`。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；T8、T9 的世界拨业务时钟用 `Clock.Offset`，写入器与清理的界用注入的运行时钟或 ctx；T2 的 River 一格与 T11 的观察窗口以截止时间轮询或负例的窗口等，不以睡眠同步。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（组合测试只用 `127.0.0.1`）；e2e 装浏览器的镜像慢；本机 WebKit 单独 `--workers=2`（负责人 2026-11-28）；别的红先查根因。
- **CI 的余量**（P3a §2.11 的方法：最快的样本 × 1.27–1.30、增量 × 1.30；另以最慢的样本为底、增量乘“最慢的 CI ÷ 本机”，至少 1.30）。P3a 的四次 CI（都在映像 20261129.29.1）里 bootstrap 最快的是 329.776（分支 CI 2）/ 579.841（分支 CI 1）/ 549.610（最终分支）秒，最慢的是 358.279（main）/ 697.630（最终分支，58.1%）/ 629.350（分支 CI 1）秒；server 作业最快 760 / 640 / 598 秒，最慢 883 / 755 / 696 秒；本机是 P3a 终检的 287.617 / 476.914 / 537.536 秒，放大系数 1.246 → 1.30 / 1.463 / 1.171 → 1.30。本段的增量（起草的估计，本机秒；七个新顶层名的桶以 `printf %s <名> | cksum` 算过，`cuts=(0 24 60 100)`）：
  - 第 0 路：`TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults`（桶 22，约 3 秒）；非 bootstrap 的包（`AD`、instance、`apitest`、audit 的新格）约 1 秒，只在第 0 路的作业；约 +4 秒。
  - 第 1 路：`TestExpireLogsWorkerLogsAModulesError`（27，约 0 秒，不起库）、`TestEveryContractDefaultHasAServerCase`（40，约 0 秒）、`TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults`（49，约 2.5 秒），`TestExpireLogsGoOnPastAModulesError`（31）的两个新子格约 0.2 秒；约 +3 秒。
  - 第 2 路：`TestListsWithoutALimitAnswerAPageOfFifty`（69，约 8–12 秒）、`TestExpireLogsJobIsDiscardedAndTheNextOneRuns`（78，约 5 秒：两个 1 秒周期的任务与一次停机）、`TestServesTheAPIDocumentPublicly`（98，约 0.5 秒）；约 +17 秒。
  - **第 0 路**：bootstrap 最快 329.776 × 1.27–1.30 加 3 × 1.30 → 约 423–433 秒（35.3–36.1%）；最慢 358.279 + 3.9 → 约 362 秒。作业照 `L/t12-margin.py` 另加 `OTHER_PACKAGES` 25 秒（§2.4：在 P3a 自己的样本之上仍留 P3a 的 20 秒，本段自己的约 1 秒在其中）——起草时这里按“非 bootstrap 的包约 1 秒”写成“883 + 4 × 1.30 → 约 888 秒（59.2%）”，低估了（T4 指出，主控的 Ruling 由 T12 以 `t12-margin` 的终值改）：`t12-margin`（`t4-calls-json` 对 `t11-calls-json`，第 0 路增量 +0.69 秒）以最快的样本 760 × 1.27–1.30 加（0.69 + 25）× 1.30 → 999–1021 秒（66.6–68.1%），以最慢的样本 883 加（0.69 + 25）× 1.30 → 916 秒（61.1%）；bootstrap 420–430 秒（35.0–35.8%）、最慢 359 秒（29.9%）。分支 CI 1（48288678302）实测 server (0) 的作业 778 秒（51.9%）、bootstrap 333.600 秒（27.8%）。
  - **第 1 路**：579.841 × 1.27–1.30 加 3 × 1.30 → 约 740–758 秒（61.7–63.1%）；最慢 697.630 + 3 × 1.463 → 约 702 秒（58.5%）；作业 755 + 4.4 → 约 759 秒（50.6%）。
  - **第 2 路**：549.610 × 1.27–1.30 加 17 × 1.30 → 约 720–737 秒（60.0–61.4%）；最慢 629.350 + 22.1 → 约 651 秒（54.3%）；作业 696 + 22.1 → 约 718 秒（47.9%）。
  - **web 两片**（P3a 四次：web (1) 464–553 秒、web (2) 416–427 秒，期限 25 分钟、八成 1200 秒）：web (1) 多 `lint-api` 与 JSON 的转换（约 3 秒）、lint 与类型（约 2 秒）、渲染器进构建（Build 今天 10–14 秒，估 +5–20 秒，T3 量构建时长的差）、新单测落在哪一片由 vitest 的 `--shard` 定（约 +2 秒）：至多约 553 + 30 → 583 秒（38.9%）；web (2) 至多约 427 + 5 → 432 秒（28.8%）。
  - **e2e 两片**（P3a 四次：e2e (1) 848–1132 秒、e2e (2) 856–1009 秒，期限 35 分钟、八成 1680 秒）：两条新故事（K11 (API) 约 2 秒；K11 (page) 约 25–35 秒，含登录页的基准、两个 6 秒的观察窗口与帮助菜单的一半）按条数平分进两片，各片的 Build 一步多渲染器（今天 32–50 秒，估 +5–20 秒）：至多 e2e (1) 1132 + 55 → 约 1187 秒（56.5%）、e2e (2) 1009 + 55 → 约 1064 秒（50.7%）。负责人 2026-12-05 定的 e2e 余量在 P4 之后决定，本段只量、不改作业结构。
  - 都在八成之下（bootstrap 960 秒、server 与 web 作业 1200 秒、e2e 1680 秒）；本机三路与 T9、T11 量完当场以 `L/t12-margin.py` 重算（`t4`、`t9`、`t11-calls-json` 用 §2.4 的同一个式子，选得中七个新名字），任一路过八成即停下、写成负责人的问题，不自行改切点、期限或作业结构。
- **受影响的旧测试与测试一侧的入口（总表）**（消息或行为变的已有测试逐个点名，re-111 m2）：

| 处 | 改法 | Task |
|---|---|---|
| `AU/app/writer_test.go`（394 行） | 不改；新格在 `writer_stop_test.go` | T2 |
| `BS/expire_logs_share_test.go` 的 `TestExpireLogsGoOnPastAModulesError` | 表加三列（运行时钟的步长、预算、两个模块各自的批数），旧两行的值不变（`stepping(time.Millisecond)`、1 秒、1 与 1），批数的断言改读这两列；加两个子格；测试说明（`:105-110`）里“one table failing keeps no other past its retention”改实 | T2 |
| `BS/expire_logs_test.go` 的 `TestExpireLogsJob`（`:192-205`） | `expireLogsJob` 加 `logger` 一参；断言加 `spec.InsertOpts.MaxAttempts == 1` 一个条件 | T2 |
| `AT/rules_test.go`（369 行） | `TestContractFollowsAuthoringRules` 另载一份未剥的文档、调 `topLevelViolations`（两三行）；`security` 一函数的说明改写；`authoringViolations` 不变 | T5 |
| `AT/rules_outbound_test.go` | `outbound` 的检查：缺 `security` 给新消息，写了别的的消息去掉“or leave it out”；说明里“security left out or exactly []”改实 | T5 |
| `AT/rules_cases_test.go` 的 `TestOutboundItemsFollowTheirRules` | 说明里“security left out passes as [] does”改实；常量 `security` 的文字随新消息改；“security left out”一格（`:216`）由不违规改为期望新消息；“a scheme”“a requirement of no scheme”两格的期望随常量变。`TestAuthoringRulesReportViolations` 与两份底文档不变 | T5 |
| `AT/apitest_test.go` 的 `TestLoadIgnoresServers`（T5 时补进本表） | 根的一项由“在第一个 `paths:` 之前插入根的 `servers`”改为把 dist 根上的 `servers:`（`url: /`）整块换成 `https://nerve.example.org`：根有了 `servers` 之后再插一个即 YAML 的重复键（kin 的 yaml3 开着 `uniqueKeys`），而根只剩绝对主机才证得到 `load` 去掉了 `servers`（`/` 能配任何主机）；路径与操作两级照旧插入，被换的原文不在即 `Fatalf`。T5 撞上即停下报告，主控的 Ruling（预检与复核都没看见）；另加变异 `t5-mut-load-root`（`load` 不剥 `servers`）→ 这一格 | T5 |
| `AT/apitest.go` 的 `validateRequest` | `SkipSettingDefaults: true` | T8 |
| `AT/operations.go` | 加 `Operation.Defaults()`，已有的不变 | T9 |
| 经 `CheckRequest` 的 74 处（`call`、`w.send`、模块的处理器测试） | 不改；从此不带默认值地发请求，查询串也不再被 kin 规整（o2）。本机三路（T9 之后）全过即无依赖写回的测试；有则照“回归的边界”报告 | T8、T9 |
| `BS/headers_test.go` 的 `TestOnlyAPIResponsesAreNotStored`（94 行） | 表加 `{"/api/v0/openapi.json", "no-cache"}` 一行，说明加“公开的接口文档除外（负责人 2026-12-09）” | T7 |
| `IN/adapter/http/handler_test.go`、`main_test.go` | 不改；新操作的格在 `api_document_test.go`（`apitest.Main(m, "instance")` 照旧收它的码，`x-problem-codes: []`） | T7 |
| `workspace/domain/reserved_test.go:82-90` | 名单加 `api-docs` | T10 |
| `WEB/app/routes/navigation.test.ts` | 不改（读 `core.ts` 与保留名单，加了即过） | T10 |
| 自动覆盖、不改的守卫 | `TestPublicOperationsAreTheContractsPublicOperations`、`TestAPIRoutesAreTheContractsOperations`、`TestOperationsThatNeedATokenAnswer401WithoutOne`、`TestBodiesThatBreakTheStructureAnswer400`、`TestParametersThatDoNotBindAnswer400`、`TestEveryProblemResponseDeclaresItsHeaders`、`TestThePermissionMatrixCoversEveryOperation`、`TestEveryAuthenticatedWriteHasOneCallLogRow`（只看写）、`TestNoWritePathParameterIsASecret`、`TestAuthoringRulesReportViolations`、`TestRootListsEveryModulePath`、`TestEveryModuleRunsItsHTTPTestsThroughMain`、`archtest`（`AD` 只依赖标准库）、`headers_test.go` 的另两个；web 的 `client.test.mjs`、`error-messages.test.ts`、`tools/i18n-keys.mjs`（新操作没有新码） | 各在点名的 Task 的 GREEN 里跑 |
| 权限矩阵 | 不加行、不加格：`instance` 整个模块在 `matrixExempt`，新操作公开；3794 格不变（T7 的 `t7-boot` 跑 `TestThePermissionMatrixCoversEveryOperation`，全量矩阵由本机三路与 CI 跑） | T7 |
| web 单测、knip、lint 的上限 | 新单测两个文件（`root.test.tsx`、`page.test.tsx`）；`navigation.test.ts` 不改；knip 由 React Router 的路由表认页面模块、由页面的动态 `import` 认渲染器，新依赖被用到、没有未用的导出；oxlint 的上限 14 不变（`WEB/package.json` 的 `check:lint` 不改）；`tools/i18n-keys.mjs` 核新键两种语言都有 | T10 |
| e2e | 加 K11 (API)、K11 (page) 两条（611）；`playwright.m8-pages.config.ts` 与 `test:m8-pages`；别的故事与夹具不改（`watchPage`、`requestsElsewhere`、`expectQuietConsole` 不放宽；K11 (page) 另以 context 一级的请求监听记离页之后与新标签页的请求，是故事自己的，不改夹具） | T11 |

## 3. 局部裁定

- **R1 根的两项只在根**（`D:199`）：`servers` 与顶层 `security` 只写在 `api/openapi.yaml`：模块文件是 oapi-codegen 的输入，打包时它们的顶层 `security` 本来就被丢掉（M0-P3 交接 3），不必也不该写进去；`apitest` 的 `load` 照旧为路由剥掉 `servers`（`AT/apitest.go:122-130`，M0-P3 交接已说明不影响契约测试），核根的两项另载一份未剥的文档（§2.5）。顶层 `security` 是文档对读者说的默认，nerve 的每个操作仍写自己的（写作规则照旧要求，`AT/rules_test.go:146-149`）；出站项从此必写 `[]`，否则文档说投递要令牌。
- **R2 lint 全开、逐条关、对象是打包之后的**：以 `extends: [all]` 起（redocly 2.53.3 对 OpenAPI 3.1 是 63 条规则，13 条有命中、50 条 0 命中，T4 实测；起草时以 3.2 的一套写成 66 与 53），关掉的每条在配置里一句理由——新规则随 redocly 的升级显出来，当场定，不悄悄缺席；`recommended` 的写法会让升级时规则集默默变。对象是 dist：它是文档页与客户端看到的那一份，模块文件各抄一份组件是有意的（以根为对象多 21 条 `component-name-unique`）。命中的问题要指回源文件：消息带 JSON 指针（`#/paths/~1api~1v0~1me/get`），README 写明怎么对回模块文件。进 `make gen-check-web`（CI 的 web (1) 已在跑它），不另开 CI 步骤。
- **R3 转换用 redocly、从 dist 转、入库**（`D:198`）：不加依赖（redocly 已在，锁文件钉版本）；以 dist 为输入，`openapi.json` 与 dist 同源同义；两空格缩进、键序随 dist、末尾没有换行，是 redocly 的输出，`gen-check-web` 守“两者一致”，确定性以两次生成逐字节相同证。Go 一侧另以 kin-openapi 的载入器把两者各载一次、比写出的 JSON（`AD` 的格，server 作业里跑；不直接引 YAML 库，不加 Go 模块），手改入库的 JSON 在两个作业里都会红。约 60 万字节不压缩地发出（`D:198`：不压缩）；浏览器靠 `no-cache` 与 304 不必每次重传（R4）。
- **R4 `ETag` 与缓存**（负责人 2026-12-09 的 Q2，设计 §15 I）：强校验器 `"<SHA-256 的十六进制>"`，同一个构建永远相同、换了文档即换；`If-None-Match` 按 RFC 9110 弱比较（GET 的 304 用弱比较）、`*` 匹配；多行的同名头答 400（o4）。200 与 304 都带 `Cache-Control: no-cache`：浏览器存一份、每次带 `If-None-Match` 问，没变答 304、体不重传——设计给它配 `ETag` 的本意（`D:198`，re-101 m8 ⑤）。这是总体设计 `docs/v0/v0-design.md:470`“`/api/` 下的回答不能被缓存”的特意例外：那条规矩是为带凭证、各人不同的数据定的，这份文档公开、不带凭证、对谁都一样（网页自己的 `index.html` 也是 `no-cache`）。例外只在这一个操作：平台照旧先给 `/api/` 的回答设 `no-store`（`HS/middleware.go:50-57`），这个操作的处理器以契约声明的头盖掉它；平台的规矩与别的操作都不变。总体设计那一句由 T12 加“除外”的半句。以后若给静态或接口的回答加压缩，强 `ETag` 要随编码区分（交 P8，o4）。
- **R5 回答写原字节**：200 的 schema 不带 `type`（任何 JSON）：一份 OpenAPI 文档是开放的对象，写成 `type: object` 就得照 `closedObject`（`AT/rules_test.go` 的写作规则）写 `additionalProperties: false` 并列全顶层键，而它的下层又都是开放的；不带 `type` 的 schema 不受那条规则管，`CheckResponse` 照样核它是 JSON。生成的 200 类型会以 `json.Encoder` 重编码（`IN/adapter/http/gen/server.gen.go` 的 `Visit…`：键序重排、末尾加换行），处理器因此答本包的一个实现生成接口的小类型、原样写出字节；304 用生成的类型。这是 oapi-codegen 严格服务器的正常用法（回答对象是接口），不是兼容层。
- **R6 字节经 bootstrap**（`D:198`、`:287`）：instance 模块不 import `PF/apidoc`，`Deps.APIDocument` 收字节；嵌入的位置是平台的事，模块只知道“有这样一份文档”。启动时取一次、算一次 `ETag`。内存：嵌入的约 0.6 MB 在二进制的只读段（`RssFile`），`OpenAPI()` 交的拷贝在堆上另有约 0.6 MB（`RssAnon`），P7c 量时两份都在（re-111 m9 ⑥）。
- **R7 渲染器以证据选，量法与停法**（`D:201`、`:394`）：见 §2.3。出口条件在三个引擎各量一次，因为 `worker-src` 的回落与内联样式的处理各引擎不一；设计的七条之外加第 8 条“不带分析或遥测的代码”，并把观察窗口延到离页之后（re-111 I3：Redoc 3.3.0 唯一的运行时依赖是分析库，它在 `visibilitychange` 与 `pagehide` 里发送，离页之前判看不见；关键词守卫也看不见它）；各引擎看不看得见 `pagehide` 里的请求以 T3 的正对照实证，看不见的引擎照实写，防线是 CSP 与静态扫描（re-112 m2）；静态扫描的地址、主机名、归类与包的词表写定（re-112 m7）；许可证看到包内预先打包的第三方代码，横幅只用来认包，许可证取各包 npm 的 `license` 字段，以 SPDX 的名单判（I5、re-112 m6）。量块用“文档页加载的减去登录页加载的”，量的是文档页自己多带的，不受 app 壳的块影响；选法以大小为主、以不带第二个界面框架、不要工作区设置与维护为次；都不过则自写最小页（`D:201`），自写的 spec 一节由主控在那时补、限定预检。渲染器与 `nerve.auth`（刷新令牌在 `localStorage`）同源运行，一个被投毒的版本读得到它——与任何打进构建的依赖相同，不是新的一类，但它是本段加进来的最大一块第三方代码：catalog 钉准确版本，P7c 的核验在（re-111 o9）。
- **R8 文档页的放法**（re-111 I1，主控取 (a)）：在 app 壳之内（`app/routes.ts` 的说明：每个路由都在 `app/layout.tsx` 之下，`root.tsx` 保持薄）、登录的包装层之外（`D:295`）。壳在任何一页都做两件事：未登录时照 next-themes 写 `localStorage` 的 `theme`；已登录时令牌管理器在这个标签页里续期一次会话（刷新令牌轮换、`login_id` 不变）。所以要守的不是“浏览器存储不变”，而是：**文档页本身不读会话、不带令牌取文档、不写存储**——未登录时存储与登录页留下的相同，已登录时取文档的请求不带 `Authorization`、`login_id` 不变（§2.10）。不经生成的客户端取文档：那个客户端带令牌、走续期，文档是公开的。地址的类型来自 OpenAPI（`satisfies keyof paths`），不手写文档的类型（渲染器自己解析）。另一种放法（壳外，文档页根本不加载令牌管理器）让 `routes.ts` 的“每个路由都在壳下”有例外、页面要自己接翻译与主题，不取。
- **R9 `api-docs` 进保留名单**（M3 设计 3.10 的机制；负责人 2026-12-09 定 Q1，设计 §15 I）：路由的顶层静态段必须在 `[app]` 段（`navigation.test.ts` 核），否则名叫 `api-docs` 的工作区的首页会被文档页盖住（静态段优先）。用户看得到的变化：新建工作区时 `api-docs` 被拒；开发或测试库里若已有这个名字的工作区，它的首页被文档页盖住，数据不受影响。v0 之前没有已发布的实例，没有要迁的（re-101 m10 的先例）。
- **R10 契约测试不写默认值，逐个参数一格**（`D:202`、`H7` -06）：`SkipSettingDefaults` 比“对副本校验”简单，且请求体一侧不再改 `ContentLength`；逐个而不按类的理由见 §2.8；目录守卫让以后加了默认值的参数自动要一格。暴露的没兑现的默认是产品缺陷，照修（§2.8）。
- **R11 P3a 次要 1–3 的修法**：次要 1 取“第二次 `Stop` 等 `done` 或 ctx”（审查者的 (a)），并让 `Stop` 之后的 `Start` 什么也不做（简报只要求写明它的行为；起一个没人停的循环是缺陷，一行即修，比写明后果更省后来的人）；第三格在包内读 `started`，钉的是标志而不是“没有循环”（行为上的证明要等“一段时间里什么也没发生”，违反不睡；re-111 o5 认可）。次要 2 照审查者给的两格。次要 3 取 re-111 m3 ② 的做法（主控的 Ruling）：任务 `MaxAttempts: 1`——失败的任务即 `discarded`，River 的表照样看得到失败，唯一键不含 `discarded`，下一个间隔照投（River 的周期从进程启动起算）；`Work` 另在任务的 ctx 还没结束时记一条 ERROR（River 对任务的错只记 INFO），停机打断时不记——那一路 River 把行放回 `available`、`attempt` 减一、不写 `errors`，下次启动照跑；任务自己的期限照普通的错，即 `discarded`（re-112 m1 ①）。取舍见 §2.2 第 3 项。
- **R12 方法不对仍答 404**：`/api/` 下路径存在而方法不对的请求照旧由兜底答 404 problem（`HS/routes.go:66-73`，`H0`）；405 要兜底按方法探测路由表，是 P3-2，进 v0 之后的清单（`D:13`、`:638`），本段不碰兜底。`/api-docs` 不在 `/api/` 之下（兜底的模式是 `/api/`，带斜杠），由 `webui` 当作页面答 `index.html` 与 CSP。
- **R13 K11 的两版**：K11 有接口与页面两面（`D:42`），各一条故事；数据库没有写，两版的“同一组数据库断言”（P6 的配对规则）由 P6 判，本段在 `SR` §7 写明。文档页的大小、第三方、CSP 与存储在页面故事里量，三个引擎由 `m8-pages` 在本机跑（CI 只跑 chromium，作业结构不变）。

## 4. 验收标准

- [ ] A1 T1：`SRa` 的次要 4（README 一半在 T2）与观察 1、§9 第 3–7 条、§5 两行、`:8`、`:35`、`:224`、`:256`、`:274` 与状态行，数与原件相符；`D:521`、P3a spec 与 plan 的抬头；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：`Stop` 两次与 `Start` 在 `Stop` 之后；`expire_logs.go:93`、`:102` 的两格；清理任务 `MaxAttempts: 1`、失败即 `discarded`、下一个间隔照投、ERROR 只在任务的 ctx 未结束时记、停机打断的那一行回到 `available`（单元格与 River 一格，River 一格的第 3 段只核停）；随之的说明、`SRa` 第 8、10 条与 README `:207`；变异各被抓住。
- [ ] A3 T3：四个候选 × 三个引擎 × 八条与另记的各项（`pagehide` 里请求的正对照、静态扫描、两层许可证、工作区设置、锁文件与探针页上的关键词、`pnpm audit`、渲染器独有的字符串）在 `L/t3-renderers.md`，每格有收据；主控的 Ruling 在 `PR`；临时副本已删、本 worktree 不变。
- [ ] A4 T4：名单、`t4-defaults`、`t4-lint-*`、`t4-chunks`（含登录页的静态闭包与 `--route` 的动态闭包）、609、余量脚本的样本、`t4-calls-json` 选得中新名字的式子；检查点 0 全 0。
- [ ] A5 T5：根的 `servers` 与 `security`；`topLevelViolations` 与出站的 `security`（新消息、旧消息去半句、点名的已有测试）；`api/redocly.yaml` 的规则表与理由；48 处描述与 `WebhookURL` 一句；`$(MAKE) lint-api` 在 `gen-check-web` 的配方里；生成物只多注释；变异各被抓住。
- [ ] A6 T6：`openapi.json` 入库、`gen-check-web` 守、两次逐字节相同、与 dist 相等；`.gitattributes` 一行；`AD` 的格；变异各被抓住。
- [ ] A7 T7：`getOpenApiDocument` 的契约（`ETag` 与 `Cache-Control` 两个头）与生成物；原字节、强 `ETag`、304、`no-cache` 的各格；接线一级的格与 `TestOnlyAPIResponsesAreNotStored` 的新行；`make gen-check`、`archtest`、`apitest` 过；变异各被抓住。
- [ ] A8 T8：`SkipSettingDefaults` 与 `apitest` 的两格；7 个字符串默认各一格；变异各被抓住。
- [ ] A9 T9：17 个 `limit` 各一格（`searchIssues` 与带 `total` 的按各自的回答断言）；`Defaults()` 与目录守卫；本机三路全过（当场重算余量）；暴露的缺陷（若有）已修或已报告；变异各被抓住。
- [ ] A10 T10：路由、页面、渲染器的块（登录页的静态闭包在 2 KiB 之内；渲染器独有的字符串只在文档页多出的块里）、两层许可证与对文档页多出的块的静态扫描再核、保留名单、帮助菜单、两种语言的键、web 单测、lint、knip、类型、构建；变异各被抓住。
- [ ] A11 T11：K11 (API) 与 K11 (page)（未登录的存储与登录页的基准相同、已登录取文档不带 `Authorization` 与 `login_id` 不变、离页之后的观察窗口、第三方一句与计数服务）在默认配置（chromium）与 `m8-pages` 的三个引擎都过；611；变异各被抓住（`t11-mut-beacon` 三个引擎各跑，T3 的正对照看不见的引擎照实记）。
- [ ] A12 T12：README、差异清单、前端改动清单、总体设计 `:470` 的例外半句、三份交接的处理结果、`D:522`、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核的七项；`SR` §9 写全。

## 5. 交接与后续责任

- **给 P4**（Webhook 与调用日志页）：`m8-pages` 是 M8 页面故事的三引擎配置，P4 的 K10、K12 (page) 照 `K<n> (page)` 的标题与 `stories/<领域>/k<n>-….spec.ts` 的文件名即进；文档页已在帮助菜单，P4 不必再加入口；契约的 lint 从此在 `gen-check-web`，P4 改契约要让它过（新参数要说明、新的 `webhooks:` 项要 `security: []` 与说明）；契约新加 `default` 的参数，目录守卫要它的一格。
- **给 P6**（对等）：K11 两版都有，没有数据库的断言；配对的检查怎么认它由 P6 定（§3 R13）。
- **给 P7a**（第三方声明）：渲染器的两层——它与它带进的生产依赖的名字、版本、许可证（`pnpm licenses list` 之差），以及预先打包在包内的第三方代码的名字、版本与许可证（以横幅、包自带的声明与构建清单认出，许可证取各包 npm 的 `license` 字段，re-112 m6）——在 `SR` §4.7，并进 `THIRD_PARTY_NOTICES`；P7a 的允许表须含它们的许可证（本段的 SPDX 名单见 §2.3 第 7 条）。
- **给 P7c**（内存与全应用的第三方核验）：嵌入的 `openapi.json` 约 0.6 MB 在只读段（`RssFile`），`OpenAPI()` 的拷贝在堆上另有约 0.6 MB（`RssAnon`）；文档页的第三方与 CSP 已由 K11 (page) 在三引擎核过（含离页之后的窗口），P7c 的全应用核对可引它；渲染器与会话同源（R7）。
- **给 P8**：`D:371` 的 P3 一行的估计与本段的实测对上；以后若给回答加压缩，强 `ETag` 要随编码区分（R4）。
- **v0 之后**（`D:437` 的清单）：P3-2（方法不对答 405）；文档页的“试用”（要不存令牌的写法与 CORS 之外的同源调用，属对等之外的新功能）。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T12）：三·接口差异加“接口文档（M8/P3b）”一行，内容见 §2.11。四·行为不加行（文档页是新功能，Plane 的两页默认关着）。

## 7. 给负责人

**负责人已定**（2026-12-09，主控以 AskUserQuestion 问，两条都取推荐；设计 §15 I）：
1. **Q1 文档页的地址与保留的工作区地址**（R9）：照设计用 `/api-docs`，`api-docs` 进工作区地址的保留名单。以后新建名叫 `api-docs` 的工作区会被拒；开发或测试库里若已有这个名字的工作区，它的首页被文档页盖住，数据不受影响。（另一选是用已保留的 `/docs`，未取。）
2. **Q2 `openapi.json` 让不让浏览器缓存**（R4，P3b 预检 re-111 I4）：这一个公开操作以 `Cache-Control: no-cache` 回答——浏览器存一份，每次带 `If-None-Match` 重验，没变答 304、体不重传。这是总体设计“`/api/` 下的回答不能被缓存”的特意例外（那条规矩是为带凭证、各人不同的数据定的；这份文档公开、不带凭证、对谁都一样）。契约的说明、README、设计 §15 I 与总体设计那一句（T12）都写明；T7 以格与变异核 `no-cache` 与 304。（另一选是照 `no-store`、每次传约 0.6 MB，未取。）

**告知负责人**（起草人或主控的裁定，预检核过）：
- **已登录时从帮助菜单打开文档页，那个标签页与别的 app 标签页一样续期一次会话**（R8，re-111 I1，主控取“留在 app 壳之内”）：刷新令牌照常轮换、仍是同一次登录；文档页本身不读会话、不带令牌取文档、不往浏览器存东西，K11 (page) 逐条核。
- **文档页的“试用”关着**（`D:201`）：页面只看、不发请求；令牌因此从不进文档页。
- **帮助菜单的“API 文档”在新标签页打开**，与已有的“文档”一致。
- **lint 关掉的规则**（R2 的表）：契约的写法（错误用 `default` 加问题码、webhook 项没有 `operationId`、标签按讲述的次序、不写例子）与 redocly 的通用规则冲突处，照 nerve 的惯例；打开并照改的是操作与参数的说明（48 处）、媒体类型与 `servers`。
- **CI 的余量**：§2.12 的预估第 1 路 bootstrap 至多约 63.1%、第 2 路约 61.4%、第 0 路的作业约 59.2%（改实：照 `OTHER_PACKAGES` 25 秒，`t12-margin` 是 66.6–68.1%，分支 CI 1 实测 51.9%）、web (1) 约 38.9%、e2e (1) 约 56.5%，都在八成之下；增量的式子选得中本段的七个新名字（re-111 m8），本机三路与 T9、T11 量完当场重算。本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**（T3 或之后撞上才问，主控报）：
- T3：没有候选八条全过，而有候选只差大小一条（放宽 600 KiB 还是自写页面，§2.3 的停法）。
- T3：只有生产依赖里带分析或遥测的包的候选八条全过（即使静态扫描证明它的代码不在构建出的块里），或选定的候选带这类包——用它，还是换一个、自写（re-111 I3）。
- T3：选定的候选带进第二个界面框架（如 Scalar 的 Vue）。
- T3：选定的候选要工作区一级的 pnpm 设置（`overrides`、`peerDependencyRules`、`allowBuilds`、`minimumReleaseAgeExclude` 一类；`catalog` 一行不算，re-111 m5）。
- T3、T10：许可证（含包内预先打包的第三方代码）不在 §2.3 第 7 条的 SPDX 名单上，或是 `UNKNOWN`（re-111 I5）。
- T8、T9：暴露的没兑现的默认，修法会改变客户端看得到的回答。
- 本段的 CI 任一作业越过各自期限的八成（e2e 先看装浏览器那一步是不是镜像）；e2e 因本段红。

**规模**：12 个 Task（T1–T12；T3 带停法，T12 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要拆（plan 的“超限时的拆法”），至多到 15；再多停下报告主控，届时照“P3b-1 回填、渲染器、契约、文档的操作与默认值（T1–T9）、P3b-2 页面、e2e 与文档（T10–T12）”拆。
