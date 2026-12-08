# M8 / P3b：对外接口文档（阶段记录）

> 状态：进行中（2026-12-09）。T1 做完 P3a 的回填：限定复审的次要 4（除 README `:207`，它随 T2）与观察 1（P3a 阶段记录 §4.8 的写入器变异 5 条、总 13，§4.7 的 9.36 一句，§1 与 §8 补 `e36306cd` 与 `728efaa5`，§9 第 1 条的括号，§6 与 §7 第 10 条的两处待回填照限定复审 §3.7，§7 第 6 条加观察 1），P3a 阶段记录的状态行、`:8`、§5 的两行（最终分支 CI 48050231347、main CI 48055433532）与 §9 的第 3–7 条（限定复审、终检与最终分支 CI、合并 `18466e08`、main CI、归档），P3a spec 的状态行与 §4 的 A1–A11、P3a plan 的抬头，设计 §14 的 P3a 一行（`:521`）；建本记录的骨架。默认套件此时 609 条、201 个文件（`t1-default-list`）。
>
> - **文档**：[P3b spec](../specs/P3b-api-docs.md)、[P3b plan](../plans/P3b-api-docs.md)，预检 [re-111](../../../reviews/re-111-M8P3b预检.md)（修正后可执行，严重 0、重要 5、次要 9、观察 11，逐条见 re-111 §6）；负责人 2026-12-09 定 Q1（文档页在 `/api-docs`，`api-docs` 进工作区地址的保留名单）与 Q2（`openapi.json` 以 `Cache-Control: no-cache` 回答），`D` §15 I。修正之后主控另派限定复核 re-112（与 T1 同时，以 `fe479f45` 为准），结论由主控记。
> - **基线与分支**：基线 main `18466e08`（P3a 的合并，`18466e0828ec1d4d3a533d00831917d95d1c4c22`，父 `26db5650`、`e36306cd`，树与分支头 `e36306cd` 相同；main CI 48055433532 attempt 1 全绿），分支 `codex/m8-p3b`；设计的修订、spec 与 plan 的提交 `a1e0b568`（起草，`a1e0b568ef1da077930e1e480170721dcb52b477`）、`fe479f45`（re-111 的修正与负责人的决定，`fe479f45233694ebd9da6958ce005fbab79053f1`）。
> - **台账**：`.superpowers/sdd/M8-P3b-api-docs/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T11 只写台账（T3 另有 `L/t3-renderers.md` 与主控的 Ruling）；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、T9 之后的本机三路与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段（P4）的 T1 回填（同 P3a 由本段的 T1 补记）。
> - **缩写**：同 spec（`SRa` = P3a 阶段记录 [P3a-api-call-log-review.md](P3a-api-call-log-review.md)，`A` = P3a 的归档台账）。

## 1. 方法与范围

（T12 写。）照 `D:455` 与 spec §1：把 K11（`D:42`）做全——契约的根补 `servers` 与顶层 `security`，以 `api/redocly.yaml` 的规则 lint 打包后的文档、进 `make gen-check-web`；`make gen-web` 把打包后的文档转成 `server/internal/platform/apidoc/openapi.json`，入库、`go:embed`；instance 模块的公开操作 `GET /api/v0/openapi.json` 原样答这些字节，带由内容得出的 `ETag`、`If-None-Match` 答 304、`Cache-Control: no-cache`（负责人 2026-12-09，Q2）；渲染器以三个引擎的证据选定（T3），网页的 `/api-docs` 在 app 壳之内、登录的包装层之外，渲染器单独成块、“试用”关着、不请求第三方、不违反 CSP、不带令牌取文档、不写浏览器存储，帮助菜单加“API 文档”，`api-docs` 进保留名单（Q1）；契约测试不再把契约的默认值写回请求，24 个带默认值的参数各有一格，目录守卫让以后加的默认值自动要一格；另做 P3a 交来的 T1（文档回填）与 T2（写入器两处、清理任务两格与 `MaxAttempts: 1`）。T2、T5–T8 与 T10 的单测先写测试、留 RED，再改、GREEN；T9 与 T11 写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不放宽 CSP，不动 CI 的预算、期限与作业结构；默认 e2e 609 → 611 条。

## 2. 设计条目 → Task

spec §1 的表：`D:455` 的条目 → 本段的做法、节与 Task、提交、验证（T12 写）。交接 3 行：P3-1（`H0`：lint 规则与 `servers`；405 一半是 P3-2，进 v0 之后）、M2-4（`H2` §4：文档页不请求第三方、带 CSP 时没有违规）、M7-M8-06.1（`H7` -06：契约测试不写默认值与省略参数走服务端默认的格）；段间交来的 P2b §7 第 12、13 条，P2c §7 第 2 条，P3a §7 第 2 条在表里各写去处（spec §2.11）；P3a 限定复审交来的几处与 `SRa` §9 的第 3–7 条（T1、T2）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T12 写），起草与预检的处置照 re-111 §6，负责人 2026-12-09 的 Q1、Q2（`D` §15 I）。T1 先记四条：

- **T1**：
  - 观察 1 写成 `SRa` §7 第 6 条（给 P8）的最后一个子条，不另加一条：在第 6 条之后另起一条会把第 7–10 条的号顺延，而本段的 spec、plan 与简报都按号引 `SRa` §7 的第 7、8、10 条（T2 改第 8、10 条）。
  - `SRa` 里七处“本记录所在的提交”改为 SHA（§1 的修复轮（文档）一行、§2 的 F1–F7 一行、§8 的修复轮、§9 第 2 条的三处是 `728efaa5`，§8 的 T10 一条是 `8ee0527e`），§1 加 `e36306cd` 一行、全 SHA 一段补 `728efaa5` 与 `e36306cd`——本段再提交一次那份记录之后，“本记录所在的提交”就指两个提交；P3a 的 T1 对 `SRd` 做过同样的改。
  - spec §2.1 只点名 §7 第 10 条的 `:256`；同一条的下一个子条（“有条件才要负责人”）也写着“最终分支 CI 待回填”，一并照原件填上（最终分支 CI 与 main 至多 50.7% 与 58.9%）。同属次要 4 的范围，另改了三处小的：§4.8 把 start-missing 的说明挪回它所在的 `BS/app.go` 一项，§1 的合计段加到合并的 HEAD 为止的一句（17 个提交、88 个文件），§5 的“映像”一条加最终分支 CI 与 main 的各七个。
  - plan 之外另加的收据（照 P3a 的 T1 的先例）：`t1-ci-summary-fin`、`t1-ci-summary-main`（`summary.txt` 重算相同）、`t1-pa-no-fail`（14 份作业日志没有 `FAIL`）、`t1-merge-facts`（合并与范围的事实）、`t1-pa-labels`（P3a spec 的 A1–A11 引的 135 个收据标签与台账文件在 `A` 里都在，条文一字不变）。

## 4. 证据

（T12 照台账写。）

### 4.1 P3a 交来的修

（T2，spec §2.2、R11：`Writer.Stop` 第二次等第一次收完或自己的 ctx、没起过的写入器停两次、`Stop` 之后的 `Start` 什么也不做（`writer_stop_test.go` 三格，2 秒的保险以 `select` 等完成）；`expire_logs.go:93`、`:102` 两处返回的两个新子格与表的三列；清理任务 `MaxAttempts: 1`——失败即 `discarded`、唯一键不含它、下一个整点照投（真 River 一格，以截止时间轮询 `river_job`），`Work` 只在任务的 ctx 未结束时记 ERROR `expire logs failed`（单元格三个子格）；`t2-audit-race`、`t2-river-repeat` 的墙钟。T12 写。）

### 4.2 渲染器的证据与选择

（T3，spec §2.3、R7：四个候选（Redoc、Swagger UI、Scalar、RapiDoc）在仓库之外的 `git archive` 副本里各装一次、打进构建，三个引擎 × 八条出口条件（设计的七条加“不带分析或遥测的代码”）、离页之后的观察窗口、构建块的静态扫描、两层许可证（照 SPDX 名单）、工作区设置、锁文件上的关键词、`pnpm audit`、渲染器独有的字符串；`L/t3-renderers.md` 的表与主控的 Ruling（`PR`）。T12 写。）

### 4.3 契约补齐与 lint

（T5，spec §2.5、R1、R2：根的 `servers: [{url: /}]` 与 `security: [{bearer: []}]`，`topLevelViolations` 对未剥的契约核；`webhooks:` 的项必写 `security: []`（新消息、旧消息去半句）；`api/redocly.yaml` 以 `all` 起、逐条关并写理由；lint 逐条的前后命中（`t4-lint-all` 对 `t5-lint`）、48 处说明与 `WebhookURL` 一句；`$(MAKE) lint-api` 在 `gen-check-web` 的配方里；生成物只多注释。T12 写。）

### 4.4 `openapi.json`

（T6，spec §2.6、R3：`make gen-web` 以 redocly 从 dist 转出、两次逐字节相同、与 dist 的对象相等（`t6-gen-twice`、`t6-json-equals-dist`、`AD` 的 kin 一格）；`GEN_WEB_OUT` 与 `.gitattributes` 的一行；`apidoc.OpenAPI()` 交拷贝；字节数与 gzip 之后的大小。T12 写。）

### 4.5 文档的操作与 `ETag`

（T7，spec §2.7、R4–R6：`getOpenApiDocument` 的契约与生成物；用例算一次 `ETag`（字节的 SHA-256）；处理器原样写出 200、生成的 304、`If-None-Match` 的弱比较与 `*` 与列表与坏项、200 与 304 都带 `Cache-Control: no-cache`（以 `Set` 盖掉平台给 `/api/` 的 `no-store`）；`instance.Deps.APIDocument` 由 bootstrap 交 `apidoc.OpenAPI()`；接线一级的格与 `TestOnlyAPIResponsesAreNotStored` 的新行。T12 写。）

### 4.6 契约测试不写默认值

（T8、T9，spec §2.8、R10：`SkipSettingDefaults` 与 `apitest` 的两格；7 个字符串默认（`stringDefaultCases`）与 17 个 `limit`（`limitDefaultCases`，`searchIssues` 与带 `total` 的按各自的回答断言）各一格，每格先核发出的请求没有这个参数、再核默认的结果、另两个对照；`Operation.Defaults()` 与目录守卫 `TestEveryContractDefaultHasAServerCase`；暴露的没兑现的默认（若有）与修法；各格的墙钟与种数据的写法。T12 写。）

### 4.7 文档页与帮助菜单

（T10，spec §2.9、R7–R9：`/api-docs` 的路由（app 壳之内、登录的包装层之外）、页面与懒加载的渲染器、“试用”与凭据的关法、不经带令牌的客户端取文档；帮助菜单的“API 文档”（新标签页）、两种语言的键、`api-docs` 进保留名单；登录页的闭包对 `t4-chunks` 的 gzip 之差（≤ 2048 字节）与渲染器独有的字符串 0 命中、文档页多出的块的大小（`t10-chunks`）；静态扫描（`t10-static-scan`）；两层许可证的清单（`t10-licenses`，交 P7a 的第三方声明，spec §5）与锁文件的差。T12 写。）

### 4.8 K11 的 e2e

（T11，spec §2.10、R13：K11 (API)（不登录取 `openapi.json`，与仓库里的逐字节相同、`ETag` 与 304、`no-cache`）与 K11 (page)（未登录：`webui` 的 CSP 之下 0 违规、没有第三方请求且离页之后 6 秒也没有、全部操作与 `webhooks:` 的负载、键盘、没有试用的控件、存储与登录页的基准相同、块的大小；已登录：从帮助菜单打开，取文档不带 `Authorization`、接口请求恰是三个、`login_id` 不变）；默认配置（chromium）与 `m8-pages` 的三个引擎；默认套件 611；各条的墙钟。T12 写。）

### 4.9 各 Task 的 RED、GREEN 与变异

T2、T5–T11 的 RED、GREEN、变异（plan 的“性质与变异”，各带改的文件与失败处）与按领域的旧测试扫查（`t<N>-scan`）；T1、T3、T4、T12 不加守卫。（T12 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T4 之后）、T9 之后的本机三路（当场以 `t9-calls-json` 跑 `L/t12-margin.py`；经 `CheckRequest` 的旧测试从此不带默认值地发请求，这一次是它们的全量证据）、分支 CI 1（T11 之后）、检查点 1 与分支 CI 2；照 `SRa` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code（从此含 `lint-api` 的输出）、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRa` §5 的 P3a 最终分支 CI 48050231347 与 main CI 48055433532（同树）作本段的比较；以 `SRa` §5 的判别法分 runner 与代码；快核七项（611、e2e 恰三个文件、web 恰 `L/t10-web-files.txt`、CI 三项不变、`Makefile` 只点名的几行、关键词不变、锁与工作区只 `L/t10-workspace-lines.txt`）；`L/pages.txt` 的 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T9 与 T11 记新的顶层名、各自的桶与路（`tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`，`L/t9-buckets.md`；spec §2.12 拟的七个名字与 `TestExpireLogsGoOnPastAModulesError` 的两个新子格）与墙钟；本机三路与 T9、T11 量完当场重算三路的余量（`L/t12-margin.py`，P3a 的四次 CI 为样本，最慢是最终分支 CI 第 1 路的 697.630 秒；spec §2.12：过八成即停下报告）；web 与 e2e 两片的余量（e2e 按两片算 K11 的两条）。T12 写。）

## 7. 交给 P4–P8 与收尾

（T12 写，照 spec §5：给 P4（`m8-pages` 的三引擎配置、契约的 lint 与目录守卫）、P6（K11 两版没有数据库的断言，R13）、P7a（渲染器的两层许可证进第三方声明）、P7c（内存里的两份文档、文档页的第三方与 CSP）、P8（`D:371` 的估计对实测、压缩与强 `ETag`）与 v0 之后（P3-2、文档页的“试用”）；三行交接（P3-1、M2-4、M7-M8-06.1）的处理结果；告知负责人的各项与有条件才要负责人的情形（spec §7）。）

## 8. 文档

- **T1**：`SRa` 的状态行、`:8`、§1 的表（修复轮的文档一行回填 `728efaa5`、3 个文件 +85 −39，加主控的措辞 `e36306cd` 一行）、全 SHA 一段与合计段、§2 的 F1–F7 一行、§4.7 的 9.36 一句与 §4.8 的写入器变异 5 条、总 13（次要 4）、§5 的两行（最终分支 CI 48050231347、main CI 48055433532）、“出处”一句、“映像”一条与“占期限”一句、§6 的“以分支 CI 的实测再算”（照限定复审 §3.7，加最终分支 CI 与 main 的实测一句）、§7 第 6 条的观察 1 与第 10 条的两个子条、§8 的 T10 与修复轮两条的 SHA 与主控的措辞一条、§9 的引言、第 1 条的括号、第 2 条的三处 SHA 与第 3–7 条（限定复审、终检与最终分支 CI、合并、main CI、归档）；P3a spec 的状态行与 §4 的 A1–A11 勾选、各带出处（条文一字不变，`t1-pa-labels`）；P3a plan 的抬头（步骤不勾）；设计 `:521`（行内改，771 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交（SHA 由 T12 写进 §1）。数都由 `t1-pa-numbers` 从 P3a 的归档原件重算（14 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 609 passed，`ci-fin/`、`ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志，限定复审的结论与 §3.7 的表，`A/progress.md` 的末五行，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），14 份作业日志没有 `FAIL`（`t1-pa-no-fail`），合并的事实 `t1-merge-facts`，档案 `t1-pa-verify`（3452 个文件、4328 个成员）；与 spec §2.1、`PR` 的起草核对逐个相同，没有不符。README `:207`（次要 4 的一处）随 T2。检查：`t1-doc-links`、`t1-keywords`、`t1-design-lines`。
- 其余（T12：README 的文档页一条与 `openapi.json` 的 `no-cache` 一句，总体设计 `docs/v0/v0-design.md:470` 的“除外”半句，差异清单三·接口差异一行，前端改动清单 §3.1 一行，`H0`、`H2` §4、`H7` -06 的处理结果，`D:522` 与实施不符的别处，本记录 §1–§8；T5、T6 的 README“接口与代码生成”两处，T2 的 README `:207` 与 `SRa` §7 第 8、10 条）。

## 9. 审查与集成

（整分支审查（`fable`；额度用尽时 Opus，负责人 2026-12-09）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段（P4）的 T1 回填，连同设计 §14 的 P3b 一行。）
