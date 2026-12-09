# M8 / P3b：对外接口文档（阶段记录）

> 状态：进行中（2026-12-09）。T1–T11 与 T12 的 Step 1–3 做完（§1），检查点 1 在 `e43f7e17` 全过、分支 CI 2（48303238146）七个作业全绿（§5）；整分支审查可合并（严重 0、重要 0、次要 2、观察 6），修复轮做完 F1–F6（代码与测试 `a0455f70`、文档 `463ab00b`）与主控之后定的 F7（K11 (page) 的“全部可见”一句读导航，本记录所在的提交；§9 第 1–2 条）；限定复审、终检与最终分支 CI 留了位置（§9 第 3–4 条），合并、main CI 与归档由 P4 的 T1 回填。T1 做完 P3a 的回填：限定复审的次要 4（除 README `:207`，它随 T2）与观察 1（P3a 阶段记录 §4.8 的写入器变异 5 条、总 13，§4.7 的 9.36 一句，§1 与 §8 补 `e36306cd` 与 `728efaa5`，§9 第 1 条的括号，§6 与 §7 第 10 条的两处待回填照限定复审 §3.7，§7 第 6 条加观察 1），P3a 阶段记录的状态行、`:8`、§5 的两行（最终分支 CI 48050231347、main CI 48055433532）与 §9 的第 3–7 条（限定复审、终检与最终分支 CI、合并 `18466e08`、main CI、归档），P3a spec 的状态行与 §4 的 A1–A11、P3a plan 的抬头，设计 §14 的 P3a 一行（`:521`）；建本记录的骨架。T2 做完 P3a 限定复审交来的写入器两处（第二次 `Stop` 只等、`Stop` 之后的 `Start` 什么也不做）与清理任务（两处返回的格、`MaxAttempts: 1` 与 ERROR）；T3 以三个引擎的证据选出 RapiDoc 15.0.0（负责人 2026-12-09 接受它打包的 Lit）；T4 只出台账；T5–T9 契约的根与 lint、`openapi.json` 的生成与公开的操作、契约测试不写默认值与 24 格；T10 `/api-docs`、帮助菜单与保留名单；T11 K11 的两条 e2e 与 `m8-pages`。检查点 0 主控漏做，以同日交替的基线三路与 P3a 的终检补（§5）；T9 之后的本机三路全过；分支 CI 1（48288678302 @ `0a663ce3`）attempt 1 七个作业全绿。默认套件 609 → 611 条，bootstrap 包 868 → 875 个顶层测试，web 应用的测试文件 663 → 665 个。
>
> - **文档**：[P3b spec](../specs/P3b-api-docs.md)、[P3b plan](../plans/P3b-api-docs.md)，预检 [re-111](../../../reviews/re-111-M8P3b预检.md)（修正后可执行，严重 0、重要 5、次要 9、观察 11，逐条见 re-111 §6）与复核 [re-112](../../../reviews/re-112-M8P3b预检复核.md)（可执行，严重 0、重要 0、次要 8、观察 8，逐条见 re-112 §6）；负责人 2026-12-09 定 Q1（文档页在 `/api-docs`，`api-docs` 进工作区地址的保留名单）与 Q2（`openapi.json` 以 `Cache-Control: no-cache` 回答），`D` §15 I；T3 之后负责人另定文档页用 RapiDoc、接受它打包的 Lit（PR:122）。实施之后 T12 照主控的 Ruling 把 spec 与 plan 改实九处（§8）。
> - **基线与分支**：基线 main `18466e08`（P3a 的合并，`18466e0828ec1d4d3a533d00831917d95d1c4c22`，父 `26db5650`、`e36306cd`，树与分支头 `e36306cd` 相同；main CI 48055433532 attempt 1 全绿），分支 `codex/m8-p3b`；设计的修订、spec 与 plan 的提交 `a1e0b568`（起草，`a1e0b568ef1da077930e1e480170721dcb52b477`）、`fe479f45`（re-111 的修正与负责人的决定，`fe479f45233694ebd9da6958ce005fbab79053f1`）、`3279d79b`（re-112 的修正，`3279d79b9eeee038a26fc8cff2e318a614030568`）。
> - **台账**：`.superpowers/sdd/M8-P3b-api-docs/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T11 只写台账（T3 另有 `L/t3-renderers.md` 与主控的 Ruling）；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、T9 之后的本机三路与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段（P4）的 T1 回填（同 P3a 由本段的 T1 补记）。
> - **缩写**：同 spec（`SRa` = P3a 阶段记录 [P3a-api-call-log-review.md](P3a-api-call-log-review.md)，`A` = P3a 的归档台账）。

## 1. 方法与范围

照 `D:455` 与 spec §1：把 K11（`D:42`）做全——契约的根补 `servers` 与顶层 `security`，以 `api/redocly.yaml` 的规则 lint 打包后的文档、进 `make gen-check-web`；`make gen-web` 把打包后的文档转成 `server/internal/platform/apidoc/openapi.json`，入库、`go:embed`；instance 模块的公开操作 `GET /api/v0/openapi.json` 原样答这些字节，带由内容得出的 `ETag`、`If-None-Match` 答 304、`Cache-Control: no-cache`（负责人 2026-12-09，Q2）；渲染器以三个引擎的证据选定（T3），网页的 `/api-docs` 在 app 壳之内、登录的包装层之外，渲染器单独成块、“试用”关着、不请求第三方、不违反 CSP、不带令牌取文档、不写浏览器存储，帮助菜单加“API 文档”，`api-docs` 进保留名单（Q1）；契约测试不再把契约的默认值写回请求，24 个带默认值的参数各有一格，目录守卫让以后加的默认值自动要一格；另做 P3a 交来的 T1（文档回填）与 T2（写入器两处、清理任务两格与 `MaxAttempts: 1`）。T2、T5–T8 与 T10 的单测先写测试、留 RED，再改、GREEN；T9 与 T11 写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不放宽 CSP，不动 CI 的预算、期限与作业结构；默认 e2e 609 → 611 条。

**Task 与提交**（全 SHA 由 `git rev-parse` 取，表里是前 8 位；增删照 `git diff --shortstat --minimal <父> <提交>`）：

| Task | 做了什么 | 提交 | 文件 | 增 / 删 | 台账 |
|---|---|---|---|---|---|
| 起草 | 设计的内联修订四处、spec 与 plan | `a1e0b568` | 3 | +553 −4 | PR:3–27 |
| 预检 re-111 的修正 | re-111 入库与它的修正、负责人 2026-12-09 的 Q1、Q2（设计 770 → 771 行，加 §15 I） | `fe479f45` | 4 | +480 −195 | PR:28–38 |
| T1 | P3a 的回填；本记录的骨架 | `146af62b` | 5 | +140 −40 | PR:39–52 |
| 复核 re-112 的修正 | re-112 入库与它的修正（spec、plan） | `3279d79b` | 3 | +216 −55 | PR:53–59 |
| T2 | 写入器第二次 `Stop` 与停后的 `Start`；清理任务两处返回的格、`MaxAttempts: 1` 与 ERROR | `bbdaf210` | 9 | +372 −39 | PR:60–91 |
| T3 | 渲染器的证据与选择；只出台账（`L/t3-renderers.md`） | — | — | — | PR:92–122 |
| T4 | 基线；只出台账 | — | — | — | PR:123–147 |
| T5 | 根的 `servers` 与 `security`、`topLevelViolations`、出站项必写 `[]`、`api/redocly.yaml`、48 处说明与 `WebhookURL` 一句、`make lint-api` 进 `gen-check-web` | `f06b7d8b` | 17 | +549 −72 | PR:148–188 |
| T6 | `make gen-web` 转出 `platform/apidoc/openapi.json`、`apidoc.OpenAPI()`、`.gitattributes` 一行 | `b3d805b7` | 6 | +17444 −3 | PR:189–211 |
| T7 | `GET /api/v0/openapi.json`（原字节、`ETag`、304、`no-cache`）与接线 | `6b0a3925` | 16 | +811 −14 | PR:212–246 |
| T8 | `SkipSettingDefaults` 与 7 个字符串默认的格 | `e472c32c` | 3 | +291 −1 | PR:247–270、290 |
| T9 | 17 个 `limit` 的格、`Operation.Defaults()` 与目录守卫 | `b97ca95d` | 4 | +339 −0 | PR:271–290 |
| 检查点 0 的补与本机三路（主控） | — | — | — | — | PR:291–292 |
| T10 | `/api-docs` 页、渲染器、帮助菜单、两种语言的键、保留名单 | `e49da734` | 13 | +377 −94 | PR:293–326 |
| T11 | K11 (API)、K11 (page) 与 `playwright.m8-pages.config.ts` | `0a663ce3` | 3 | +407 −1 | PR:327–359 |
| 分支 CI 1（主控） | — | — | — | — | PR:360 |
| T12 Step 1–3 | 余量、文档、spec 与 plan 改实九处、本记录 §1–§8；Step 4–5（检查点 1、分支 CI 2）是主控的 | `e43f7e17` | 11 | +297 −50 | PR:361–370 |
| 检查点 1、整分支审查与分支 CI 2（主控） | — | — | — | — | PR:371、372、380 |
| 修复轮：代码与测试 | F1 `inbox` 直接送检；F3 `REDOCLY_TELEMETRY=off`；F4、F5 两格（F6 的 e2e 变异只在台账） | `a0455f70` | 5 | +81 −9 | PR:373 起 |
| 修复轮：文档 | F2（169、“下一个间隔”）；§5 的检查点 1 与分支 CI 2、§7、§8、§9 | `463ab00b` | 5 | +73 −31 | PR:373 起 |
| 修复轮：F7 | K11 (page) 的“全部可见”一句的 `webhooks` 一半读导航；本记录 §1、§4.8、§7 第 10 条、§8、§9 | 本记录所在的提交（SHA 由主控记） | 2 | 由主控记 | PR:401 起 |

全 SHA：起草 `a1e0b568ef1da077930e1e480170721dcb52b477`；re-111 的修正 `fe479f45233694ebd9da6958ce005fbab79053f1`；T1 `146af62be5e54b23b5c4fc3c1adeb9bc5579d7d8`；re-112 的修正 `3279d79b9eeee038a26fc8cff2e318a614030568`；T2 `bbdaf2105d13236cd9647ccac0330f0c314b745f`；T5 `f06b7d8b308befd1927a5f4ebcb25e73feddb2e6`；T6 `b3d805b7b815207d6d9d1aab29e7787ad1048edc`；T7 `6b0a39250efbc6fd8c273ead70efbe18b8077057`；T8 `e472c32ccf5a9d83e5051175404091b2221963f0`；T9 `b97ca95d5b4c4c5f5cccc02bff3fbf34f1745428`；T10 `e49da7347581e3b14b9a3c6a81c19d3d7f61fc47`；T11 `0a663ce3bee860ed78fbfbae0d89274ef6c68162`（分支 CI 1 的 HEAD）；T12 `e43f7e17d35fdaca9281ed812d8149ff344c77a3`（检查点 1、分支 CI 2 与整分支审查的 HEAD）；修复轮的代码与测试 `a0455f70d1bd49c2dfd5ed9df3a0f7aa225c69e1`、文档 `463ab00b46b585d63fac73e59721ce9fc64c73ef`。

`18466e08..0a663ce3` 合计（`--minimal`）12 个提交、71 个文件 +21730 −269：`server/` 36 个（+19223 −89；其中测试文件 21 个 +1409 −45，生成 4 个 +17569 −13——`platform/apidoc/openapi.json` 一个就是 +17390，另三个 `server.gen.go`——手写的产品代码 11 个 +245 −31）、`api/` 8 个（+348 −4，含 `dist/openapi.yaml` 与 `redocly.yaml`）、`web/` 10 个（+571 −29，含生成的 `schema.gen.ts` +218 −28）、`e2e/` 3 个（+407 −1）、`docs/` 9 个（+1143 −48，含入库的 re-111、re-112）、`Makefile` 1 个（+9 −3）、`README.md` 1 个（+5 −3）、`.gitattributes` 1 个（+2）、`pnpm-workspace.yaml` 1 个（+1）、`pnpm-lock.yaml` 1 个（+21 −92）；`.github/`、`turbo.json`、`tools/` 0 个。`server/` 在 `instance`、`audit/app`、`platform/apidoc`、`platform/httpserver/apitest`、bootstrap 之外只动了 `workspace/domain` 的保留名单与它的测试（T10）和 issue、webhook 的生成码（T5，只多注释）。到 `e43f7e17`（整分支审查的范围）是 13 个提交、77 个文件 +21979 −271。

## 2. 设计条目 → Task

spec §1 的表：`D:455` 的条目 → 本段的做法、节与 Task、提交、验证。交接 3 行：P3-1（`H0`）、M2-4（`H2` §4）、M7-M8-06.1（`H7` -06），处理结果见 §7 第 1 条；段间交来的四条在表末。

| 设计的条目（`D:455`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P3a 交来，必做）P3a 的收尾回填 | §2.1 / T1 | `146af62b` | §8 的 T1：数逐个对 `A` 的原件，没有不符 |
| （P3a 交来，必做）两处代码与一格 | §2.2 / T2 | `bbdaf210` | §4.1：9 个变异都红；真 River 一格 `-count=5` 全过 |
| 渲染器的证据与选择 | §2.3 / T3 | —（台账） | §4.2：四个候选 × 三个引擎 × 八条，只有 RapiDoc 全过；正对照、静态扫描、两层许可证 |
| 基线 | §2.4 / T4 | —（台账） | 870 个顶层名、168 个操作与 24 个 `webhooks:` 项、24 个带默认值的参数、lint 63 条规则 1942 处、登录页的闭包、609、余量的干跑；检查点 0 的补（§5） |
| 契约补齐与 lint | §2.5 / T5 | `f06b7d8b` | §4.3：lint 49 → 0、别的规则的命中不变；9 个变异与 1 个反对照都红 |
| `openapi.json` 的生成 | §2.6 / T6 | `b3d805b7` | §4.4：两次逐字节相同、与 dist 对象相等；5 个变异都红 |
| `GET /api/v0/openapi.json` | §2.7 / T7 | `6b0a3925` | §4.5：12 个变异都红；整条链的 200 与 304 的头 |
| 契约测试不写默认值 | §2.8 / T8、T9 | `e472c32c`、`b97ca95d` | §4.6：24 格与目录守卫；12 个变异（另 3 条重跑）都红；旧测试无一失败 |
| `/api-docs` 页 | §2.9 / T10 | `e49da734` | §4.7：登录页的闭包 +149 gzip 字节、独有字串只在渲染器的块；静态扫描 0 个会被请求的；两层许可证同 T3；7 条变异都红 |
| K11 的 e2e | §2.10 / T11 | `0a663ce3` | §4.8：默认配置与 `m8-pages` 三个引擎都过；611；10 条变异，`-beacon` 在 chromium 照 T3 预言存活 |
| 文档、检查点 1 | §2.11 / T12 | 本记录所在的提交 | §8；检查点 1 与分支 CI 2 由主控记（§5） |
| P2b §7 第 12 条（`webhooks:` 的 lint 前后、文档页照它显示负载） | §2.5、§2.9、§2.10 / T4、T5、T10、T11 | `f06b7d8b`、`e49da734`、`0a663ce3` | lint 的前后见 §4.3（`webhooks:` 的 22 项补说明、24 项的 `operation-operationId` 关掉并写理由）；文档页一次的文本里 24 个 `webhooks:` 名齐全、`issue.updated` 的负载展开可见（§4.8） |
| P2b §7 第 13 条（主机名里的 `_` 与 `--`） | §2.5 / T5 | `f06b7d8b` | 契约 `WebhookURL` 的说明加一句（§4.3） |
| P2c §7 第 2 条（根加入之后 recommended 只多 24 条 `operation-operationId`） | §2.5 / T4、T5 | `f06b7d8b` | T4 实测 recommended 3 条有命中共 193（`operation-4xx-response` 168、`operation-operationId` 24、`no-empty-servers` 1）；`operation-operationId` 在 `api/redocly.yaml` 关掉并写理由（§4.3） |
| P3a §7 第 2 条（`audit.yaml` 一并 lint 与出 `openapi.json`） | §2.5、§2.6 / T5、T6 | `f06b7d8b`、`b3d805b7` | lint 与转换的对象都是整份 dist，`listApiCalls` 在其中；lint 0 个问题、`openapi.json` 与 dist 对象相等（§4.3、§4.4） |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，照台账逐条（实现代理的偏离与主控的收在各 Task 的末尾）；起草、预检与复核的处置照 re-111 §6、re-112 §6，负责人 2026-12-09 的 Q1、Q2（`D` §15 I）与 T3 之后的一问。

- **起草、预检与复核**（PR:3–38、53–59）：预检 re-111 的 fable 审查者因用量上限中途停，负责人 2026-12-09 定重置之前审查者用 Opus（PR:28）；re-111 修正后可执行（0/5/9/11）。负责人 2026-12-09（AskUserQuestion，取推荐）：Q1 `/api-docs` 与保留名单；Q2 `openapi.json` 以 `no-cache` 回答。Ruling（主控，PR:31）：I1 未登录比登录页的存储、登录时只核 `login_id` 不变、加“取文档不带 `Authorization`”与 `t11-mut-token-client`，页面留在 app 壳之内；I2 登录页的闭包按清单在小的 gzip 差之内；I3 构建块的静态扫描、观察窗延到离页之后、带分析代码的渲染器取消资格；I4 照 Q2；I5 许可证核到包内打进的第三方代码、SPDX 名单；m3 清理任务 `MaxAttempts: 1` 加 ERROR。复核 re-112 可执行（0/0/8/8），Ruling（主控，PR:53）：八条次要都照修法（停机时被打断的任务回 `available`、正对照、本机计数服务、清单含动态 import、独有字串只在文档页的块、横幅只认包、主机名规则与厂商名单、设计行号）。
- **T1**：
  - 观察 1 写成 `SRa` §7 第 6 条（给 P8）的最后一个子条，不另加一条：在第 6 条之后另起一条会把第 7–10 条的号顺延，而本段的 spec、plan 与简报都按号引 `SRa` §7 的第 7、8、10 条（T2 改第 8、10 条）。
  - `SRa` 里七处“本记录所在的提交”改为 SHA（§1 的修复轮（文档）一行、§2 的 F1–F7 一行、§8 的修复轮、§9 第 2 条的三处是 `728efaa5`，§8 的 T10 一条是 `8ee0527e`），§1 加 `e36306cd` 一行、全 SHA 一段补 `728efaa5` 与 `e36306cd`——本段再提交一次那份记录之后，“本记录所在的提交”就指两个提交；P3a 的 T1 对 `SRd` 做过同样的改。
  - spec §2.1 只点名 §7 第 10 条的 `:256`；同一条的下一个子条（“有条件才要负责人”）也写着“最终分支 CI 待回填”，一并照原件填上（最终分支 CI 与 main 至多 50.7% 与 58.9%）。同属次要 4 的范围，另改了三处小的：§4.8 把 start-missing 的说明挪回它所在的 `BS/app.go` 一项，§1 的合计段加到合并的 HEAD 为止的一句（17 个提交、88 个文件），§5 的“映像”一条加最终分支 CI 与 main 的各七个。
  - plan 之外另加的收据（照 P3a 的 T1 的先例）：`t1-ci-summary-fin`、`t1-ci-summary-main`（`summary.txt` 重算相同）、`t1-pa-no-fail`（14 份作业日志没有 `FAIL`）、`t1-merge-facts`（合并与范围的事实）、`t1-pa-labels`（P3a spec 的 A1–A11 引的 135 个收据标签与台账文件在 `A` 里都在，条文一字不变）。
  - 主控收（PR:52）：恰 5 个文件，数都对 `A` 的原件；偏离 1–4 接受；`SRa` 的行号已移，T2 以文字为锚。
- **T2**（PR:87–88、91）：写入器与清理的变异命令另加 `-v`（清理的另加 `-timeout=10m`），`t2-river-repeat` 也加 `-v`——`t2-mut-stop-twice` 让后一个子格 panic，不加时前一个子格的失败行随进程丢；River 一格比 spec 多核两样：`Stop` 之前两条 ERROR 的内容（ERROR、`deleted` 500、错的文字）与 `Stop` 之后恰三行 `[discarded 1 1, discarded 1 1, available 0 0]`，每段以 `t.Logf` 记行。另：`t2-red-writer` 里没起过的写入器停两次不是在保险上失败，而是记了两行 `api call log stopped`（今天第二次 `Stop` 立即返回、再 `finish` 一次），照实记。主控收：`Stop`、`Start` 与 `Work` 读过，对；真 River 一格四段的行与 re-112 的读法一致；偏离 1–4 接受。
- **T3**（PR:97、103、119–122）：Scalar 改量 1.87.0（spec 起草时的版本）——1.87.1 发布不足一天，装它要往 `minimumReleaseAgeExclude` 加 15 行；探针页改为在 effect 里建 `rapi-doc` 元素并加 `use-path-in-nav-bar="true"`（以 JSX 写时 React 丢弃的一次渲染留下的元素在 100 毫秒的定时器里抛 `TypeError`；不加这个属性 `webhooks:` 的名字不在页面上，代价是导航以路径代 summary）；正对照的 nerve 另以 `NERVE_LOG__LEVEL=info` 起，读它的访问日志判请求到没到。主控（PR:121）：三个引擎八条全过的只有 RapiDoc；它以 Lit 写成、Lit 打包在 `rapidoc-min.js` 里——spec §7 的有条件一问（第二个界面框架）问负责人。**负责人 2026-12-09**（AskUserQuestion，取推荐）：文档页用 RapiDoc，接受打包的 Lit（只在文档页加载，React 仍是 app 唯一的框架）。**Ruling（主控，PR:122）**：`rapidoc@15.0.0` 精确版本；工作区设置 0 行；peer 无；两层许可证照 `L/t3-renderers.md` §5（13 项打包的第三方声明交 P7a）；命令式地挂（effect 里建元素、设属性、`append`、`loadSpec`、清理时 `remove`）；`use-path-in-nav-bar="true"`（代价已告知负责人）；T11 的定位法照 §8；chromium 的离页窗口只作负的等待（K11 (page) 与 `t11-mut-beacon` 的断言在 firefox、webkit 上作证）；独有字串 `observeExpandedContent`、`nav-bar-webhook`。
- **T4**（PR:128、142–143、147）：lint 的两条命令比 plan 多 `--max-problems=100000`（redocly 的 JSON 输出也按它截断）与 `REDOCLY_TELEMETRY=off REDOCLY_SUPPRESS_UPDATE_NOTICE=true`（不带 `--config` 时 CLI 照默认上报）；另加不经 turbo 缓存的重建与两张全表的比对、`t4-chunks-selftest`、`t4-defaults-cross`、`t4-unique-absent`、`t4-margin-check`。与 spec 不一的数照实记：`all` 对 3.1 是 63 条、0 命中的 50 条（不是 66、53）；§2.12 第 0 路作业一行低估（`OTHER_PACKAGES` 25 秒）；顶层名 870 对 868 是 T2 的两个。**Ruling（主控，PR:147）**：① spec 的规则数照实 63/50，T5 以它为准，spec §2.4、§2.5 的表与 R2 由 T12 改（§8）；② §2.12 第 0 路作业的一行由 T12 以 `t12-margin` 的终值改（§8）；③ 仓库里每一处 redocly 都经 `$(REDOCLY)` 并带 `--config api/redocly.yaml`（那里 `telemetry: off`），不带 `--config` 的只许在台账的探针里并设 `REDOCLY_TELEMETRY=off`；④ `--max-problems` 与两个环境变量接受。
- **T5**（PR:151–152、168、179、188）：根有了 `servers` 之后 `AT/apitest_test.go` 的 `TestLoadIgnoresServers` 往根上再插一个 `servers`、撞 YAML 的重复键（kin 的 yaml3 开着 `uniqueKeys`）——这个测试不在 spec §2.12 的总表、文件不在 T5 的名单，实现者停下报告。**Ruling（主控，PR:152）**：照实现者的提议改这一格——根的一项改为把 dist 根上的 `servers`（`url: /`）整块换成 `https://nerve.example.org`（只剩绝对主机，否则 `/` 能配任何主机、格证不到 `load` 去掉 `servers`），路径与操作两级照旧插入，原文不在即 `Fatalf`；记“改已有测试”；T5 的文件上限 18 → 19；回归表由 T12 补（§8）。实现者另定：`t5-gen-comments-only` 对 Go 以词法核（`go/scanner` 的记号流、略过注释）而不是逐行——oapi-codegen 把说明写在字段上方并空一行，gofmt 随之重排结构体字段的对齐，issue 的 `server.gen.go` 有 16 行代码只差空白；`t5-mut-mime` 照 plan 跑（redocly 拒绝缺参数的配置）、另加 `t5-mut-mime-2`（`allowedValues` 收回 `[application/json]` 即数出 168）。主控收（PR:188）：偏离 1 接受，plan 那一步的写法由 T12 改实（§8）；偏离 2、3 接受。
- **T6**（PR:204、211）：多跑两条变异 `t6-mut-not-converted`（删 `gen-web` 的转换一行）与 `t6-mut-stale-json`（改 dist、不重生成）——plan 的接线守卫说“列进 `GEN_WEB_OUT`、`gen-web` 写它”两样，plan 的变异只动前一样。主控收：偏离 1–4 接受。
- **T7**（PR:238、246）：多跑三条变异 `t7-mut-cache-add`（`Add` 代 `Set`，留下两个值）、`t7-mut-star`、`t7-mut-list`（`*` 与列表各钉住哪一格）。**Ruling（主控，PR:246）**：200 不带 `Content-Length`（Go 默认分块，约 0.6 MB 的体）不改——spec 不要它；记作观察交整审（§7 第 9 条）。
- **T8**（PR:249、256、268、290）：请求体那一格的手写契约改为 `openapi: 3.0.3`——kin v0.149.0 只在自己校验体时（3.0 的文档，或 2020 校验器编译不了的 3.1 schema）写体的默认，写成 3.1 时这一格与 `SkipSettingDefaults` 无关、`t8-mut-write-defaults` 杀不死它；spec §2.8 的“对请求体的属性默认重编码”对 3.1 的文档不成立。`t8-scan` 两条命令加 `-timeout=30m`、模块那条加 `-p=1` 并拆成两张收据。观察：`BS/notification_list_test.go:31-39` 的 `inbox` 仍以 `req.Clone` 送检、说明写着 kin 会写回默认——不在 T8 的名单、断言不变，未改。主控收（PR:290）：偏离接受，spec §2.8 的那一句由 T12 改（§8）；`inbox` 一条交整审的修复轮（§7 第 9 条）。
- **T9**（PR:273、279、282、290）：种法——经接口：51 个指派给 alice 的工作项（三个列表与搜索共用）、bob 的 51 条评论（与 alice 的通知共用）、alice 与 bob 交替存描述 51 次（51 个版本与 51 条动态）、51 个草稿与最后一个草稿上 51 个准备、51 个令牌、收集箱的 51 个项、一个只给 URL 的 Webhook；以 SQL 直写（照 `BS/asset_attachment_capacity_fixture_test.go`，测试说明写明）：三种宿主各 51 个已上传已绑定的附件（绕过了准备、上传、完成与绑定）与 51 行投递记录（绕过了事件、投递与渲染）；调用日志取上面各写自己的行，`awaitCall` 等写入器写到最后一个。种之前 `waitForStartupRuns`、之后 `waitForFanouts`。三条变异之后守卫的消息改为分列“契约有、格没有”与“格有、契约没有”，三条以 `-2` 重跑。`t9-go-list` 875 = 870 + 5（plan 的“+ 7”里 T2 的两个已在 `t4-go-list` 的 870 里）。主控收（PR:290）：偏离 1–5 接受。
- **检查点 0 与 T9 之后的本机三路**（主控，PR:291–292）：检查点 0 漏做，补法见 §5（主控的过失）。
- **T10**（PR:301–302、315、326）：渲染器的元素以 `new rapidoc.RapiDoc()`（`import rapidoc from "rapidoc"`，包的默认导出 `{RapiDoc}` 即注册为 `<rapi-doc>` 的类，包自带 `dist/rapidoc.d.ts`）建，而不是 T3 Ruling 字面的 `import "rapidoc"` 加 `document.createElement`——只引副作用的写法让 oxlint 多一条 `import/no-unassigned-import`（15 > 上限 14，`t10-lint-web` exit 2），上限不升、不加 disable；以值导入，日后包加了 `sideEffects: false` 也摇不掉；页面的单测把 `rapidoc` 换成导出 `{default: {RapiDoc}}` 的替身。页面多一个键 `back_to_nerve`（spec §2.9 要页面的字经 `t()`，回到 Nerve 的链接要自己的字，不借“返回上一页”的 `common.go_back`）。另加 `t10-mut-renderer-in-entry-client`（`app/entry.client.tsx`）——plan 指定的 `root.tsx` 死在构建的预渲染，证不到 `t10-chunks` 对静态闭包的那一路。主控收（PR:326）：偏离 1–3 接受；spec 的几处由 T12 改实（§8）。
- **T11**（PR:332、352–356、359）：这个故事文件 `test.use({ trace: { mode: "retain-on-failure", snapshots: false } })`——默认配置在每个动作上给 RapiDoc 约 4 MB 的影子树拍 DOM 快照，K11 (page) 56 秒，去掉之后 18.9 秒，失败的 trace 仍有动作、截图与网络；每个性质写成软断言（`expect.soft`，`e2e/` 里第一次用），一次运行列出失败的每一句；计数服务用夹具已有的 `webhookReceiver`（`127.0.0.1`、`listen(0)`、测试结束即关）；`t11-mut-inline-script` 的 `eval("1")` 包在 `try {} catch {}` 里（不包时路由的错误边界接走 EvalError，失败落在“画好了”而不是 CSP 一句）；另跑 `t11-mut-try-it`（plan 的 `t10-mut-try-it` 一行点名 K11 (page)）；e2e 的命令另加 `--reporter=list,json`；标题与说明照 T3 的正对照写（“nor after the page is left in the engines that report it”）。主控收（PR:359）：偏离 1–8 接受（`make build` 不建 s3 夹具是 P1a 起的老样子，`t11-e2e` 第一次因此没跑到故事）。
- **分支 CI 1**（主控，PR:360）：全绿，见 §5；T12 的文件 9 → 11（另加 spec 与 plan 的改实，照上面各条 Ruling 的清单）。
- **T12**（Step 1–3，PR:361 起）：`t12-margin` 之外另加 `L/t12-mid-margin.py`，以 `t12-margin.py` 的常量与式子把本机三路之差（取与 0 的较大者）算一次，好与 calls-json 法并列（§6）；前两次（`t12-mid-margin`、`-2`）exit 1 是脚本读常量的写法错，`-3` 过。spec 与 plan 的改实只改说法与数，不改条文的处置与验收标准；同一个事实在别处的同一说法一并改（spec §2.5 的“只多注释”一句与 plan T5 同改；plan T4 的“66 条”与 spec 同改；`t10-mut-menu-href` 的去处 spec 与 plan 同改；plan 的回归的边界补 `TestLoadIgnoresServers`），都列在 §8。

## 4. 证据

### 4.1 P3a 交来的修

T2（`bbdaf210`，spec §2.2、R11）：
- **写入器**（`AU/app/writer.go`）：`Stop` 在置停止的同一段锁里先读“已停”，已停即解锁、`select { case <-w.done: case <-ctx.Done(): }`、返回；没起过的一路 `finish` 之后 `close(w.done)`，两种写入器的第二次 `Stop` 走同一句；`Start` 在锁里见已停即返回；`NewWriter`、`Start`、`Stop` 与 `done` 的说明随之。新文件 `writer_stop_test.go`：`TestASecondStopWaitsForTheFirst`（`started`、`never_started` 两格：第二次以不带期限的 ctx 在另一个 goroutine 里调，测试以 `select` 等完成或 2 秒的保险；`api call log stopped` 只一行）与 `TestStartAfterStopStartsNothing`（包内读 `started` 仍为假，之后的 `Add` 计入缓冲满）。
- **清理两处返回的格**（`BS/expire_logs_share_test.go` 的 `TestExpireLogsGoOnPastAModulesError`）：表加三列（运行时钟的步长、预算、两个模块各自的批数），旧两行的值不变；新子格“the first failing, the second full to the budget's end”（步长 100 毫秒、预算 1 秒 → 删 8000 行、1 与 8 批、错含第一个的）与“the first failing, the second's batch cut by the budget”（步长 1 毫秒、预算 50 毫秒 → 0 行、1 与 1 批）；今天的代码对，写好即过（`t2-share-new`），证明在变异。
- **`MaxAttempts: 1` 与 ERROR**（`BS/expire_logs.go`）：`expireLogsJob(uc, interval, logger)` 的 `InsertOpts` 加 `MaxAttempts: 1`；`Work` 照旧把 `Execute` 的错交给 River，另在 `err != nil && ctx.Err() == nil` 时 `ErrorContext("expire logs failed", deleted, error)`；说明写明停机打断（River 软停，行回 `available`、`attempt` 减一、不写 `errors`）、任务自己的期限（`discarded` 带错）与 re-112 o3 的边角；`app_serve.go:36` 传 `w.logger`。新文件 `expire_logs_worker_test.go`：`TestExpireLogsWorkerLogsAModulesError`（假存储、假钟：一个出错、都好、停机三个子格）与 `TestExpireLogsJobIsDiscardedAndTheNextOneRuns`（真 River，`ShutdownTimeout` 100 毫秒、预算 1 分钟；出错的假存储按调用次数切换）——四段的行 `[{discarded 1 1}]` → `[{discarded 1 1} {discarded 1 1}]` → `[… {running 1 0}]` → `Stop` 之后 `[{discarded 1 1} {discarded 1 1} {available 0 0}]`，`Stop` 之前 ERROR 恰 2 条、之后不多（`t2-boot-2`）。
- 读者：`expireLogsJob(` 代码 3 处 → 4 处，`expireLogsWorker{` 2 处 → 3 处（PR:61、68）。
- RED：`t2-red-writer`（`started` 在 2 秒的保险上、`never_started` 记两行 stopped、`started` 为真）、`t2-red-worker`（build failed）exit 1；GREEN：`t2-share-new`、`t2-audit-app`、`t2-audit-race`（`-count=20 -race`，3.7 秒）、`t2-boot`、`t2-boot-2`（12 个顶层）、`t2-river-repeat`（`-count=5`：6.21、5.10、3.38、4.70、2.90 秒，包 22.803 秒）、`t2-scan`（42 个顶层，41 过、`TestPurgeScale` 照旧 SKIP）、`t2-lint-go`、`t2-doc-links`、`t2-keywords` exit 0。River 一格本机 2.46–6.21 秒（7 个样本），spec §2.12 估约 5 秒。
- 9 个变异都红、`restored=yes`（PR:75–84，改的文件与失败处见 §4.9）。

### 4.2 渲染器的证据与选择

T3（只出台账，`L/t3-renderers.md`；spec §2.3、R7）。四个候选各在 `git archive` 导出的临时副本 `/private/tmp/claude-501/p3b-render-<候选>` 里装、建、量，做完删掉（`t3-clean`、`t3-worktree-same` exit 0）；量的版本 `rapidoc@15.0.0`、`swagger-ui-react@5.36.0`、`@scalar/api-reference@1.87.0`、`redoc@3.3.0`。

| 候选 | 1 CSP | 2 第三方 | 3 块 gzip | 4 全部可见 | 5 键盘 | 6 试用 | 7 许可证 | 8 无分析 | 八条全过 |
|---|---|---|---|---|---|---|---|---|---|
| RapiDoc 15.0.0 | 过 | 过 | 过 184 272 | 过 | 过 | 过 | 过 | 过 | **是** |
| Swagger UI 5.36.0 | 过 | 过 | 过 455 843 | 不过（≥150 行时虚拟化，缺 104 路径、159 summary） | 不过（chromium、webkit：webhook 的内容不进视口） | 过 | 不过（打包的 11 个包 UNKNOWN） | 过，附条件（`@scarf/scarf` 在生产依赖里，代码不在块里） | 否 |
| Scalar 1.87.0 | 过 | 过 | 不过 1 240 662 | 不过（缺 24 个 webhook 名） | 不过（firefox） | 过 | 不过（`lightningcss` MPL-2.0） | 不过（3 个 scalar.com 地址） | 否 |
| Redoc 3.3.0 | 不过（img-src、script-src eval、connect-src） | 不过（chromium：`cdn.redoc.ly`） | 过 588 810 | 不过（要点 4 处，缺 webhook 与负载） | 不过（webhook 到不了） | 过 | 过 | 不过（上报库在块里、5 个地址） | 否 |

- **正对照**（re-112 m2；`L/t3-renderers.md` §3，四个候选在每个引擎里一致，是引擎的性质）：探针页在 `pagehide` 里发同源 `sendBeacon`、同源 keepalive `fetch` 与到本机计数服务的 keepalive `fetch`。**chromium 的 context 监听看不见 `pagehide` 里的请求**——nerve 的访问日志证明两个同源请求都到了（`POST /p3b-control/pagehide-beacon 405`、`GET …-keepalive 200`），监听记 0；firefox 与 webkit 看得见同源的两个（webkit 把 keepalive 报成 `cancelled`，nerve 照样收到）；跨源的 keepalive 三个引擎都被 CSP（`connect-src 'self'`）挡下、计数服务 0；弹出页的导航三个引擎计数服务 1、监听 1。所以 chromium 的离页窗口只是负例的等待，那一格的防线是 CSP 与第 8 条的静态扫描。
- **RapiDoc 的数**（`t3-rapidoc-cf`、`-webkit` exit 0）：三个引擎 CSP 违规 0、主文档带 `webui` 的 CSP；到别的来源 0、计数服务 0；文档页多出的块 3 个，gzip −9 共 184 272 字节；不点即齐（168 个路径与 summary、24 个 `webhooks:` 名），`issue.updated` 的七个顶层属性名点 SCHEMA 之后可见；键盘 21 次到操作、171 次到 `issue.updated`，`:focus-visible` 2px 实线；没有试用与授权的控件；存储与登录页的基准相同；首屏到第一个操作 1017 / 1221 / 994 毫秒（chromium / firefox / webkit）；生效的配置在元素的属性上读得到。
- **静态扫描**（`t3-<候选>-scan`，`L/t3-scan.py`）：RapiDoc 23 个字面量，0 个会被请求的、0 个未归类，锁文件只加 `rapidoc`、词表 0 命中，没有随主机而起的请求；Swagger UI 81 个、0 个会被请求的（`validator.swagger.io` 归“随主机而起、此处关着”）；Scalar 347 个、3 个会被请求的（`api.scalar.com`、`proxy.scalar.com`、`registry.scalar.com`）；Redoc 83 个、5 个会被请求的（`cdn.redoc.ly` 的署名图、`cdn.redocly.com` 的图标、`otel.cloud.redocly.com` 的上报），`@redocly/redoc-opentelemetry` 的独有字串在块里。
- **两层许可证**（`t3-<候选>-licenses`）：RapiDoc 第一层 1 项 `rapidoc@15.0.0 MIT`；第二层以 `dist/rapidoc-min.js.LICENSE.txt:7-18` 与 `dist/rapidoc-min.js:1-7` 的横幅认出 12 个包，各取那个版本 npm 的 `license`：`@lit/reactive-element@2.1.2`、`lit@3.3.3`、`lit-element@4.2.2`、`lit-html@3.3.3` BSD-3-Clause，`@scalar/helpers@0.17.1`、`@scalar/json-magic@0.19.0`、`@scalar/openapi-parser@0.29.21`、`@scalar/openapi-upgrader@0.4.8`、`marked@18.2.0`、`microlighter@2.2.0` MIT，`github-slugger@2.0.0`、`yaml@2.9.1` ISC——都在名单；包里公开的 `src/` 的裸导入都在这 12 项里。Swagger UI 第二层 11 个包 UNKNOWN（`t3-swagger-licenses-2` exit 1）；Scalar 第一层 `lightningcss@1.32.0` 与 `lightningcss-darwin-arm64@1.32.0` MPL-2.0；Redoc 两层都在名单。
- **另记**：新增的包与 `node_modules/.pnpm` 增量 RapiDoc 1 个 2.5 MiB、Swagger UI 143 个 157 MiB、Scalar 152 个 268 MiB、Redoc 8 个 7.9 MiB；工作区设置 RapiDoc 0 行，Swagger UI `allowBuilds` 5 行，Scalar 1 行（1.87.1 另要 15 行 `minimumReleaseAgeExclude`），Redoc 0 行；`pnpm audit --prod` 之差 RapiDoc 0 个新的；12 个月的发布 RapiDoc 19 次（15.0.0 于 2026-11-24）；web 构建（`react-router build`，不走缓存）底子 4.6 / 4.7 秒，RapiDoc 4.8 / 4.9；关键词守卫在四份副本上 0 命中，Scalar 与 Redoc 关上报的选项（`telemetry: false`、`disableTelemetry: true`）一写即中 `unsplash-telemetry`；独有字串 RapiDoc `observeExpandedContent` 4、`nav-bar-webhook` 2，都只在 `renderer-*.js`（`t3-rapidoc-unique`）。
- 选定与 Ruling 见 §3 的 T3：RapiDoc 15.0.0，负责人 2026-12-09 接受打包的 Lit。

### 4.3 契约补齐与 lint

T5（`f06b7d8b`，spec §2.5、R1、R2）：`api/openapi.yaml` 的根在 `info` 之后加 `servers: [{url: /}]` 与 `security: [{bearer: []}]`（各一句注释；dist 只多 4 行，`schema.gen.ts` 不变——根的两项不进 TS）；新 `AT/rules_top_test.go` 的 `topLevelViolations`（不进 `authoringViolations`），`TestContractFollowsAuthoringRules` 另以 `newLoader().LoadFromFile(contractPath())` 载未剥的契约调它，`TestTopLevelRulesReportViolations` 的底文档与 9 格反例；出站项缺 `security` 给新消息 `declares no security; a delivery asks for no credential: write []`、写了别的的消息去掉 “or leave it out”；`TestLoadIgnoresServers` 照主控的 Ruling 改（§3）；`api/redocly.yaml` 以 `extends: [all]` 起，关 9 条各一句理由（`scalar-property-missing-example`、`required-string-property-missing-min-length`、`path-segment-plural`、`operation-4xx-response`、`operation-operationId`、`tags-alphabetical`、`boolean-parameter-prefixes`、`paths-kebab-case`、`info-contact`），`response-mime-type` 带 `allowedValues: [application/json, application/problem+json]`，`telemetry: off` 仍在；48 处说明（根的 22 个 `webhooks:` 项；identity 3；asset 2；issue 21，`order_by` 的服务端默认 `-created_at` 写进说明、不写 `default:`）与 `WebhookURL` 一句（`_` 与第 3、4 个字符的 `--` 照答 `webhook.url_not_allowed`）；`Makefile` 的 `lint-api` 与 `gen-check-web` 配方里的 `$(MAKE) lint-api`；README“接口与代码生成”。

- **lint 的前后**：T4（`t4-lint-all`、`t4-lint-all-rules-2`，`--extends=all`、不带 `--config`）对 dist（3.1.0）恰 63 条规则，13 条有命中共 1942（`scalar-property-missing-example` 873、`required-string-property-missing-min-length` 372、`path-segment-plural` 275、`operation-4xx-response` 168、`response-mime-type` 168、`operation-description` 27、`operation-operationId` 24、`parameter-description` 21、`tags-alphabetical` 6、`boolean-parameter-prefixes` 3、`paths-kebab-case` 3、`info-contact` 1、`no-empty-servers` 1），50 条 0 命中；`recommended` 开 40 条，3 条有命中共 193。T5 配好规则、未改说明时 `t5-red-lint`：49 处（`operation-description` 27、`parameter-description` 21、`no-empty-servers` 1），指针与 T4 逐行相同；改完 `t5-lint`、`t5-lint-json`、`t5-lint-rules`：0 个问题。对照 T4 的命令另跑 `t5-lint-all-rules`：63 条逐条按名对，只三条归 0，其余 10 条有命中的数不变、50 条仍 0，合计 1942 → 1893——根的两项与 48 处说明没有给别的规则添命中。
- **生成物只多注释**（`t5-gen-comments-only-2`）：issue 的 `server.gen.go` 29 行改动（13 注释或空行，16 代码行只差空白），词法相同 50778 个；webhook 的 10 行全是注释，词法相同 7847 个；`schema.gen.ts` 187 行全是注释；identity、asset 的不变。反对照 `t5-mut-gen-code`（`WebhookURL = string` → `[]byte`）→ “NOT comments only”。
- GREEN：`t5-apitest`（32 个顶层 = T4 的 31 + `TestTopLevelRulesReportViolations`）、`t5-make-wiring`、`t5-build`、`t5-archtest`、`t5-contract-boot`（六个顶层）、`t5-lint-web`、`t5-web-contract-readers`、`t5-lint-go`、`t5-keywords`、`t5-doc-links`、`t5-make-scope` exit 0；提交之后 `t5-gen-check` exit 0。行数：`AT/rules_test.go` 369 → 375、`rules_top_test.go` 87、`rules_outbound_test.go` 61 → 64、`rules_cases_test.go` 262 → 264、`apitest_test.go` 221 → 224、`api/redocly.yaml` 7 → 36。

### 4.4 `openapi.json`

T6（`b3d805b7`，spec §2.6、R3）：`Makefile` 的 `GEN_WEB_OUT` 加 `server/internal/platform/apidoc/openapi.json`，`gen-web` 在打包之后加 `$(REDOCLY) bundle api/dist/openapi.yaml -o server/internal/platform/apidoc/openapi.json --config api/redocly.yaml`（T4 ③）；`.gitattributes` 一行 `-text linguist-generated=true` 带一句注释；新包 `PF/apidoc`：`embed.go`（17 行，只 import `embed`，`OpenAPI()` 以 `append([]byte(nil), document...)` 交拷贝）与 `apidoc_test.go`（104 行：一个 JSON 对象、`openapi` 3.1.0、`paths` 与 `webhooks` 非空、`servers` 恰 `[{"url":"/"}]`；交拷贝；kin 以 `LoadFromFile` 载 dist、以 `LoadFromData` 载嵌入的字节，各 `json.Marshal` 后逐字节相等）。

- 字节：T6 时 616 159 字节、17 316 个换行、两空格缩进、末尾没有换行，SHA-256 `de4d7507…84cf`，`gzip -9` 67 777 字节（起草时的 609 010 / 66 459 是 T5 之前的 dist）；T7 加了提供它自己的操作之后 619 256 字节，SHA-256 `b6a3e70f…cafe`（`t7-gen`）。
- 确定性与等值：`t6-gen-twice`（两次生成 `cmp` 相同，再 `git diff --quiet -- api/dist schema.gen.ts`）；`t6-json-equals-dist`（Python 以 `json` 读 `openapi.json`、以 PyYAML 读 dist：对象相等、各层键序相同、字节恰是 `json.dumps(indent=2, ensure_ascii=False)`；`paths` 112 项、`webhooks` 24 项）；`t6-apidoc` 三格过（kin 一格 0.08 秒）。
- 接线：`t6-make-wiring`、`t6-attr`（`text: unset`、`linguist-generated: true`）与 `t6-attr-assert`、`t6-archtest`、`t6-build`、`t6-lint-go`、`t6-keywords`、`t6-doc-links`、`t6-make-scope`、`t6-diff-check` exit 0；提交之后 `t6-gen-check` 与 `t6-gen-check-web` exit 0。`go list` 核过产品代码只 import `embed`。
- 5 个变异（plan 3、另 2）都红（§4.9）。

### 4.5 文档的操作与 `ETag`

T7（`6b0a3925`，spec §2.7、R4–R6）：契约 `api/modules/instance.yaml` 加 `getOpenApiDocument`（`tags: [instance]`、`security: []`、`x-problem-codes: []`；头参数 `If-None-Match`；200 与 304 各声明 `ETag`、`Cache-Control`；200 的 schema 只 `description`、不带 `type`），根的 `paths` 一行；生成物 instance 的 `server.gen.go`（+153）、dist（+49）、`schema.gen.ts`（+59）、`openapi.json`（+73），`bodyshape.gen.go` 不变。用例 `IN/app/get_api_document.go`（32 行）在构造时算一次 `"` + hex(SHA-256) + `"`；`IN/module.go` 的 `Deps.APIDocument`，`New` 在它为空时答错；处理器 `IN/adapter/http/api_document.go`（70 行）：`If-None-Match` 有且 `holdsTag`（整个值去空白后是 `*` 即中，否则按逗号切、每项去 SP/HTAB、去一次 `W/` 再与强标签逐字比，坏项与空项比不中即跳过）即生成的 304，否则本包的 `documentAnswer` 以 `Set` 写 `Content-Type: application/json`、`ETag`、`Cache-Control: no-cache`，原样 `Write` 字节、不设 `Content-Encoding`；`PublicOperations` 加它；`BS/app_serve.go` 的 `route` 交 `apidoc.OpenAPI()`（instance 不 import `platform/apidoc`，`t7-no-apidoc-in-module`）。

- 格：`TestTheAPIDocumentsETagIsTheSHA256OfItsBytes`（两个写定的向量、两次相同、差一个字节即不同）、`TestNewRefusesAnEmptyAPIDocument`（nil、空、一份文档）、`TestTheAPIDocumentIsAnsweredAsItIs`（五格 200：没有头、另一个、另一个弱的、去了引号的、空）、`TestAnIfNoneMatchHoldingTheTagAnswers304`（六格 304：本身、`W/`、列表里、坏项之后、空白与空项、`*`），帮手先给记录器设平台的 `no-store`；接线一级 `TestServesTheAPIDocumentPublicly`（五个子格）；`TestOnlyAPIResponsesAreNotStored` 加 `{"/api/v0/openapi.json", "no-cache"}` 一行。
- 整条链的探针（`t7-probe-headers`，`startApp` 的真服务器）：200 是 619 256 字节、`Transfer-Encoding: chunked`（没有 `Content-Length`）、没有 `Content-Encoding`，`Cache-Control: [no-cache]` 一个值（平台的 `no-store` 被 `Set` 盖掉）、`ETag` 与安全头；304（强与 `W/` 各一次）0 字节，头 `Cache-Control: [no-cache]` 与 `ETag`，没有 `Content-Type`。
- RED：`t7-red-app`、`t7-red-http`（build failed）、`t7-red-boot`（兜底的 404 与 `no-store`）exit 1；GREEN：`t7-instance`、`t7-boot`（11 个顶层）、`t7-apitest`、`t7-apidoc`、`t7-archtest`、`t7-lint-api`、`t7-lint-web`、`t7-web-contract-readers`、`t7-lint-go`、`t7-keywords`、`t7-diff-check`、`t7-new-ws` exit 0；提交之后 `t7-gen-check` exit 0。读者 `instance.Deps`/`instance.New(`：1 处 → `BS/app_serve.go:69` 与 `IN/module_test.go:22`。
- 12 个变异（plan 9、另 3）都红（§4.9）。

### 4.6 契约测试不写默认值

T8（`e472c32c`）、T9（`b97ca95d`），spec §2.8、R10：`AT/apitest.go` 的 `validateRequest` 设 `SkipSettingDefaults: true`（一段说明引 M7-M8-06.1 与 M8 P3b spec R10）。`AT/apitest_defaults_test.go`：`TestCheckRequestLeavesAParametersDefaultOut`（真契约上不带 `limit` 的 `GET /api/v0/me/api-tokens` 经过之后 `RawQuery` 仍为空）、`TestCheckRequestLeavesABodyPropertysDefaultOut`（`openapi: 3.0.3` 的小契约，§3 的 T8）。T9：`AT/operations.go` 的 `Default{In, Name string; Value any}` 与 `(Operation) Defaults() []Default`（`TestDefaultsAreTheParametersDocumentedDefaults`）。

**24 格**（`t4-defaults`：契约里带默认值的参数 24 个、在 17 个操作上，请求体属性 0 个；每格先以 `newRequest` 建请求、经 `CheckRequest`、断言请求里没有这个参数，再发给应用断言默认的结果；另两个对照：写出默认值答案相同、非默认值不同）：

| 参数 = 默认 | 操作 | 格（文件、顶层测试） |
|---|---|---|
| `sub_issue` = `'true'` | `listIssues`、`listWorkspaceIssues`、`listMemberIssues`（3） | `BS/contract_defaults_filters_test.go` 的 `TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults`：不带即列出子项（`listMemberIssues` 带 `relation=assigned`） |
| `archived` = `'false'` | `listIssues`（1） | 同上：不带即不列已归档的 |
| `tab` = `'all'`、`archived` = `'false'`、`snoozed` = `'false'` | `listNotifications`（3） | `TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults`：不带三个参数只列出普通的那一条 |
| `limit` = 50 | `listDraftAssetPreparations`、`listApiTokens`、`searchIssues`、`getIssueAttachments`、`getCommentAttachments`、`getDraftAttachments`、`listDrafts`、`listMemberIssues`、`listWorkspaceIssues`、`listIssues`、`listIntakeIssues`、`listIssueActivities`、`listDescriptionVersions`、`listIssueComments`、`listNotifications`、`listWebhookDeliveries`、`listApiCalls`（17） | `BS/contract_defaults_limit_test.go` 的 `TestListsWithoutALimitAnswerAPageOfFifty`（`limitDefaultCases` 17 行）：50 行；`searchIssues` 之外的 16 个另断言非空的 `next_cursor`，其中 5 个另断言 `total` 为 51（`listDrafts`、三个工作项列表、`listIntakeIssues`），`searchIssues` 只断言 50 行；对照 `limit=50` 字节相同、`limit=51` 列出 51 行 |

- **目录守卫** `BS/contract_defaults_catalog_test.go` 的 `TestEveryContractDefaultHasAServerCase`（不起库）：契约的全部“操作 位置 参数=默认”与两张表的并逐个相等，失败时分列“契约有、格没有”与“格有、契约没有”。
- **kin 的事实**：参数的默认写在 `validate_request.go:188-216`（写回时以 `q.Encode()` 重编整串查询）；请求体属性的默认只在 kin 自己走 `visitJSON` 时写——3.1 的文档在 `validate_request.go:359-360` 加 `EnableJSONSchema2020()`，体交给 JSON Schema 2020 的校验器，它不写（spec §2.8 原文照此改实，§8）。
- **RED**：`t8-red-apitest`（只一格）、`t8-red-apitest-2`（改 3.0.3 之后两格：查询被写成 `limit=50`；重发读到的体 `{"kind":"plain","name":"a"}`、长度 27）、`t8-red-boot`（七格都只失败在“发出的请求没有这个参数”：kin 写回、连同 `limit=50`，并把整串按键重排，如 `?tab=all&snoozed=false` → `archived=false&limit=50&snoozed=false&tab=all`）exit 1。
- **GREEN**：`t8-apitest`、`-2`，`t8-boot`（`TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults` 1.46 秒、`TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults` 0.82 秒，包 2.928 秒）；`t8-scan`（`Issue.*List|ListIssues|Notification|Search|Intake|Draft|Webhook.*Deliver|ApiCalls|ApiTokens|Activit|DescriptionVersion|Comment|Attachment`，包 169.066 秒，没有 `--- FAIL`）与 `t8-scan-modules`（`./internal/modules/...` 64 个包 ok，372 秒）——经 `call`、`w.send` 与 `CheckRequest` 的旧测试从此不带默认值、不被规整地发请求，无一失败，没有依赖写回的测试，也没有没兑现的默认；`t8-lint-go`。T9：`t9-apitest`、`t9-boot`（守卫 0.06 秒、`TestListsWithoutALimitAnswerAPageOfFifty` 6.78 秒，17 个子格各 0.00–0.03 秒）、`t9-repeat`（`-count=3`：3.76、4.36、5.31 秒）、`t9-guard`、`t9-boot-2`（4.58 秒）、`t9-go-list`（875）、`t9-calls-json`、`t9-margin`、`t9-lint-go` exit 0。`TestListsWithoutALimitAnswerAPageOfFifty` 本机 3.76–6.78 秒（6 个样本），低于 spec 估的 8–12 秒。
- 本机三路（T9 之后，§5）全过：这是经 `CheckRequest` 的旧测试不带默认值发请求的全量证据。服务端与契约都没改。
- 行数：`AT/apitest.go` 213 → 220、`apitest_defaults_test.go` 82、`BS/contract_defaults_filters_test.go` 201；`AT/operations.go` 208 → 231、`operations_defaults_test.go` 30、`BS/contract_defaults_limit_test.go` 238、`contract_defaults_catalog_test.go` 48。
- 变异 T8 6 条、T9 6 条（另 3 条以 `-2` 重跑）都红（§4.9）。

### 4.7 文档页与帮助菜单

T10（`e49da734`，spec §2.9、R7–R9；13 个文件）：
- **依赖**：`pnpm-workspace.yaml` 的 `catalog` 加 `"rapidoc": "15.0.0"`，`WEB/package.json` 加 `"rapidoc": "catalog:"`（`t10-install`，pnpm 没有再改工作区文件，根的 `package.json` 不变）；`t10-lock-diff`：`packages:` 只加 `rapidoc@15.0.0`、不删任何包，integrity 与 T3 相同，snapshot 是 `{}`（没有依赖、没有 peer），另有 pnpm 写锁文件时把 dev 工具 tsdown 的两个 peer 变体并成一个（与 T3 副本里的锁文件差逐行相同，只差 catalog 的写法），`git diff --stat` +21 −92；`t10-peers` 只有底子就有的一条；`L/t10-workspace-lines.txt` 恰一行 `+  "rapidoc": "15.0.0"`。
- **路由与页面**：`WEB/app/routes/core.ts` 的“STANDALONE ROUTES”加 `route("api-docs", "./(all)/api-docs/page.tsx")`，在 `(all)/layout` 之内、不在任何 `AuthenticationWrapper` 里；`page.tsx`（66 行）：`const documentPath = "/api/v0/openapi.json" satisfies keyof paths`，effect 里 `fetch(documentPath, {credentials: "omit", signal})`，不经生成的客户端、不读会话、不写存储，回答不是 2xx 或取不到即抛给路由的错误边界；`React.lazy(() => import("./renderer"))` 在 `Suspense` 里、页头先画（`<h1>{t("api_documentation")}</h1>` 与回到 `/` 的 `back_to_nerve` 链接）；`meta` 是 `API documentation - Nerve` 与 `robots noindex, nofollow`。`renderer.tsx`（51 行）：`import rapidoc from "rapidoc"`，effect 里 `new rapidoc.RapiDoc()`、逐个设 13 个属性（`render-style=read`、`allow-try`、`allow-authentication`、`allow-server-selection`、`allow-spec-url-load`、`allow-spec-file-load`、`allow-spec-file-download`、`show-header`、`persist-auth`、`mcp`、`mock-server`、`update-route` 都是 `false`，`use-path-in-nav-bar=true`，`satisfies RapiDocAttributes`）、`append`、`loadSpec(spec)`、卸载时 `remove()`。
- **帮助菜单、键与保留名单**：`help-section/root.tsx` 在“Documentation”之后一项（`CodeOutline` 图标，`window.open("/api-docs", "_blank", "noopener,noreferrer")`）；两种语言的 `common.json` 加 `api_documentation`（API documentation / API 文档）与 `back_to_nerve`（Back to Nerve / 返回 Nerve）；`reserved_slugs.txt` 的 `[app]` 段首加 `api-docs`，`reserved_test.go` 的名单随之（改已有测试，spec §2.12 点名）。
- **web 单测**：`help-section/root.test.tsx`（81 行；en、zh-CN 两格，真的 `@nerve/i18n` 与 CustomMenu）、`page.test.tsx`（137 行，四格：只以 fetch 取那个地址、`credentials: "omit"`、没有 `authorization`、取一次、交给 `loadSpec` 的就是回答；属性恰是那 13 个；页面走时元素没了；回答 500 时到错误边界）；`navigation.test.ts` 不改即过。测试文件 663 → 665（`t10-test-web-list`）。
- **登录页的闭包**（`t10-chunks` 对 `t4-chunks`）：静态闭包 71 → 72 个文件，gzip −9 539 172 → 539 321（**+149 字节**，界 2048），两个独有字串 0 处。差的来源：一处拆块——`use-sync-external-store/shim` 从 `react-dom-*.js` 拆成自己的 `shim-CyxiZg4M.js`（820 字节、gzip 444；`react-dom` −761 字节、gzip −295），文档页的路由模块引 `@nerve/i18n` 而不引 `react-dom`，Rolldown 于是把它单拆；`layout-*.js` 与 `tooltip-*.js` 各多一条 `import`（gzip +9、+15）；其余 26 项是改了名的导入（字节 +0、gzip −4…+4）。spec 预计“只有改了名的导入”，照实改（§8）。
- **文档页多出的块**（文档页路由 `root -> layout -> (all)/layout -> (all)/api-docs/page` 的动态闭包 80 个文件，减登录页的动态闭包 113 个）3 个：`layout-CbVrkrh7.js` 331 字节 / gzip 252、`page-DnAYS9cj.js` 1 634 / 893、`renderer-Du377BFl.js` 680 097 / 182 436，gzip −9 共 **183 581**（Python；以 Node 的 `zlib.gzipSync` 量是 184 385，T3 量 184 272），上限 614 400 的 30%。`observeExpandedContent` 只在 `renderer-Du377BFl.js` 4 处、`nav-bar-webhook` 2 处，构建的另 575 个文件 0 处。变异之后 `t10-chunks-final` 与 `t10-chunks` 逐项相同。
- **静态扫描**（`t10-static-scan`）：22 个字面量，0 个会被请求的、0 个未归类，与 T3 的 23 个逐个相同，只少探针页自己的 `http://127.0.0.1:`；锁文件新增的包只 `rapidoc@15.0.0`，词表 0 命中；没有随主机而起的请求要关。
- **两层许可证**（`t10-licenses`，交 P7a 的第三方声明，spec §5）：第一层 `pnpm licenses list --prod --filter web --json` 对装前只多 `rapidoc@15.0.0 MIT`；第二层对装上的 `dist/` 与构建出的 `renderer-Du377BFl.js` 读出的声明与横幅和 T3 逐行相同（构建出的块里横幅 0 个），13 项：BSD-3-Clause ×4、MIT ×7（含 rapidoc）、ISC ×2，都在名单（清单见 §4.2）。
- **探针**（`t10-smoke`，不入库）：`<title>` “API documentation - Nerve”，一个 `<rapi-doc>`，影子树 165 349 个字符，接口请求恰 `GET /api/v0/instance` 与 `GET /api/v0/openapi.json` 各一次、都不带 `authorization` 与 cookie，`localStorage` 恰 `{theme: "system"}`，控制台安静；点 “Back to Nerve” 之后元素没了、没有 `observeExpandedContent` 的 `TypeError`。
- RED：`t10-red-web`（菜单两格停在 “Keyboard shortcuts”，页面的单测找不到 `./page`）、`t10-red-reserved` exit 1；GREEN：`t10-web-focused`、`t10-reserved`、`t10-lint-web-2`（`t10-lint-web` exit 2 是上面 oxlint 的两条，§3 的 T10）、`t10-knip`、`t10-test-web`（105.6 秒）、`t10-build-web`、`t10-chunks`、`t10-static-scan`、`t10-licenses`、`t10-keywords`、`t10-lint-go` exit 0；提交之后 `t10-web-files`、`t10-workspace-lines` 与快核的五项 `t10-web-scope`、`-lock-scope`、`-ci-scope`、`-keywords-scope`、`-make-scope` exit 0。
- 7 条变异（plan 6、另 `-entry-client`；`-entry-client-2` 是同一条两句各跑）都红（§4.9）。

### 4.8 K11 的 e2e

T11（`0a663ce3`，spec §2.10、R13）：`e2e/stories/apidocs/k11-api-docs.spec.ts`（387 行）、`e2e/playwright.m8-pages.config.ts`（18 行，三个引擎，`grep` 只留 `K\d+ (page)`）、`e2e/package.json` 的 `test:m8-pages`（36 → 37 行）。

- **K11 (API)**：不带令牌取 `/api/v0/openapi.json`：200、`application/json`、没有 `content-encoding`、`cache-control: no-cache`，体与仓库里的 `openapi.json` 逐字节相同，`etag` 是体的 SHA-256；再取一次相同；带它 304、没有体、`no-cache`。本机 15 毫秒（`t11-e2e-4`），分支 CI 1 68 毫秒。
- **K11 (page)**，三个引擎量到的数相同（`t11-e2e-4`、`t11-m8-pages-cf-2`、`t11-m8-pages-webkit-2` 的附件，`L/t11-measured.py`）：
  - 未登录：接口请求恰 `GET /api/v0/instance` 与 `GET /api/v0/openapi.json` 各一次；到别的来源 0、计数服务 0；存储 `{local: {theme: "system"}, session: {}, databases: [], cookie: "", cookies: []}` 与登录页的基准相同；文档页多出的块 3 个、Node 的 gzip −9 共 184 385 字节（上限的 30.0%），与 `t10-chunks` 的“文档页多出的块”同名同字节；登录页加载 98 个资源、文档页 65 个；169 个操作（T7 加了 `getOpenApiDocument`；T3、T4 时是 168）的路径与 summary、24 个 `webhooks:` 名一次的文本里齐全（T11 时的核法；修复轮 F7 起 `webhooks:` 一半改核导航里按名各列一次，三个引擎都过，§9 第 2 条）；`issue.updated` 的 7 个顶层属性名点 SCHEMA 之后可见；没有试用、授权、发送的控件与令牌框，RapiDoc 的 10 个开关都是 `false`；键盘 22 次到 `GET /api/v0/instance`、共 172 次到 `POST WEBHOOK issue.updated`，`:focus-visible`、`solid 2px`，回车之后标题进视口；主文档带 `webui` 的 CSP，违规 0，控制台安静。
  - 已登录（从侧栏的帮助菜单打开）：标签页的接口请求恰 `GET /api/v0/instance`、`GET /api/v0/openapi.json`、`POST /api/v0/auth/refresh` 各一次，取文档的请求不带 `authorization`，别的来源 0，关掉标签页之后 `nerve.auth` 的 `login_id` 不变。
  - 离页之后（`visibilitychange` 改 hidden、导航到 `about:blank`、再 6 秒）：firefox、webkit 看得见 `pagehide` 里的请求，照断言核了；**chromium 的 context 监听看不见**（T3 的正对照），那里只是负例的等待，防线是 CSP 与静态扫描——故事的标题与说明照此写，不写成三个引擎都证过；`t11-mut-beacon` 在 firefox、webkit 失败、在 chromium 存活即是这一点。
- **墙钟**：K11 (page) 本机 chromium 18.8–18.9、firefox 19.6、webkit 19.1–19.3 秒（spec 估 25–35 秒；去掉 trace 的 DOM 快照之前 56 秒）；分支 CI 1 的 e2e (1) 里 27.9 秒。
- 默认套件 **611**（`t11-default-list-2`：“Total: 611 tests in 202 files”，K11 (API) `:64`、K11 (page) `:217`）；`t11-m8-pages-list-2` 3 条（每个引擎 1 条）。
- 检查：`t11-e2e` exit 1 没跑到故事（`bin/nerve-s3-fixture` 不在：`make build` 只建 `bin/nerve`，`make e2e` 才另建它，根因与 P1a 的 `t4-s3-diag` 同），`t11-build-s3-fixture` 之后 `t11-e2e-2`、`-3`、`-4`、`t11-m8-pages-cf`、`-cf-2`、`t11-m8-pages-webkit`、`-webkit-2`、`t11-lint-web-2`（e2e 的 oxlint 0 = 上限 0）、`t11-build-2`、`t11-default-list-2`、`t11-m8-pages-list-2`、`t11-calls-json`、`t11-margin` exit 0；提交之后 `t11-e2e-scope` exit 0。最终文本上的七张收据的 `inputs-after` 对三个文件全同。
- 10 条变异（plan 9、另 `-try-it`）都红（`-beacon` 在 chromium 照预言存活），见 §4.9。

### 4.9 各 Task 的 RED、GREEN 与变异

每条变异都经 `L/mutate.py`（旧串恰出现一次，跑完复原、`restored=yes`），驱动 `L/t<N>-mutations.py`；起容器的每条之前一张 `t<N>-wait-mut-…`（testcontainers 为 0 再 20 秒）。69 张 `t*-mut-*` 收据都 exit ≠ 0。

| Task | RED | GREEN 与扫查 | 变异（改的文件 → 失败处） |
|---|---|---|---|
| T2 | `t2-red-writer`、`t2-red-worker` | `t2-share-new`、`t2-audit-app`、`t2-audit-race`、`t2-boot`、`-2`、`t2-river-repeat`（5/5）、`t2-scan` | `AU/app/writer.go` 3（stop-twice → `TestASecondStopWaitsForTheFirst/started` 2 秒的保险；unstarted-done → `/never_started`；start-after-stop → `TestStartAfterStopStartsNothing`）；`BS/expire_logs.go` 6（expire-93、expire-102 → `TestExpireLogsGoOnPastAModulesError` 各自的新子格；max-attempts → `TestExpireLogsJob` 与 River 一格第 1 段的截止时间（表里只一行 `{retryable 2 2}`）；work-silent → 单元格的 ERROR 一句与 River 一格第 3 段之前的条数；error-on-shutdown → 单元格的停机子格与 River 一格的“`Stop` 之后不多”；work-swallows → 单元格的“答错”与 River 一格（`completed`）） |
| T5 | `t5-red-top`、`t5-red-outbound`、`t5-red-lint`、`-lint-json`、`t5-red-make-wiring`、`t5-red-load-servers` | `t5-apitest-mid`、`t5-lint`、`t5-gen-comments-only-2`、`t5-apitest`、`t5-make-wiring`、`t5-build`、`t5-archtest`、`t5-contract-boot`、`t5-lint-web` | `api/dist/openapi.yaml` 4（servers → lint 的 `no-empty-servers` 与 `topLevelViolations`；security-top → `topLevelViolations`；param-desc → `parameter-description`；op-desc → `operation-description`）；`api/redocly.yaml` 2（mime → redocly 拒绝配置；另 mime-2 → `response-mime-type` 168）；`AT/rules_outbound_test.go` 1（outbound-security → “security left out”一格）；`Makefile` 1（lint-wiring → `t5-make-wiring`）；`AT/apitest.go` 1（另 load-root → `TestLoadIgnoresServers`）；反对照 gen-code → “NOT comments only” |
| T6 | `t6-red`（build failed） | `t6-apidoc`、`t6-gen-twice`、`t6-json-equals-dist`、`t6-make-wiring`、`t6-attr`、`t6-archtest`、`t6-build` | `AD/openapi.json` 1（hand-edit → 嵌入的就是打包的契约一格，`apidoc_test.go:86`）；`AD/embed.go` 1（shared → 拷贝一格 `:52`、`:55`）；`Makefile` 2（not-listed → `t6-make-wiring` 的后一半；另 not-converted → 前一半）；`api/dist/openapi.yaml` 1（另 stale-json → `:86`） |
| T7 | `t7-red-app`、`t7-red-http`、`t7-red-boot` | `t7-instance`、`t7-boot`、`t7-apitest`、`t7-apidoc`、`t7-archtest`、`t7-lint-api`、`t7-lint-web` | `IN/app/get_api_document.go` 1（etag-const → 用例四句与接线五个子格）；`IN/adapter/http/api_document.go` 8（reencode → 处理器五格与接线三个 200 子格的字节；ignore-inm → 304 六格与接线两格；strong-only → 弱的各格；cache → 处理器的 200、接线的 200 与 `TestOnlyAPIResponsesAreNotStored` 的新行，三处各自红；cache-304 → 304 各格；另 cache-add → 同 cache 三处；另 star → `/any`；另 list → 列表的三格）；`IN/adapter/http/handler.go` 1（not-public → 401 各格与 `TestPublicOperationsAreTheContractsPublicOperations`）；`BS/app_serve.go` 1（wiring-bytes → `TestServesTheAPIDocumentPublicly` 五个子格）；`IN/module.go` 1（empty-doc → `TestNewRefusesAnEmptyAPIDocument` 两格） |
| T8 | `t8-red-apitest`、`-2`、`t8-red-boot` | `t8-apitest`、`-2`、`t8-boot`、`t8-scan`、`t8-scan-modules` | `AT/apitest.go` 1（write-defaults → apitest 两格与七格的“请求里没有这个参数”）；`MOD/issue/domain/list_query.go` 2（sub-issue → 三格；archived → 三格：`listIssues` 的 `archived` 与另两个列表的 `sub_issue`）；`MOD/notification/domain/filter.go` 3（tab、notif-archived、snoozed → 各自一格） |
| T9 | 不留（证明是变异） | `t9-apitest`、`t9-boot`、`-2`、`t9-repeat`、`t9-guard`、`t9-go-list`、`t9-calls-json` | `internal/shared/page.go` 1（page-default → 17 格）；`MOD/webhook/app/list_deliveries.go` 1（one-limit → 只 `listWebhookDeliveries`）；`AT/apitest.go` 1（write-defaults → 17 格的“请求里没有 `limit`”）；`BS/contract_defaults_limit_test.go` 1（catalog-drop、-2 → 守卫：契约有、格没有 `listApiCalls query limit=50`）；`api/dist/openapi.yaml` 1（dist-default、-2 → 守卫：`searchIssues query q=`）；`AT/operations.go` 1（defaults-in、-2 → `operations_defaults_test.go:25` 与守卫） |
| T10 | `t10-red-web`、`t10-red-reserved` | `t10-web-focused`、`t10-reserved`、`t10-lint-web-2`、`t10-knip`、`t10-test-web`、`t10-build-web`、`t10-chunks`、`t10-static-scan`、`t10-licenses` | `help-section/root.tsx` 2（menu-href → `root.test.tsx` 两格，`navigation.test.ts` 不红：一段的 `/api-doc` 落在 `:workspaceSlug` 上；new-tab → `root.test.tsx` 两格）；`renderer.tsx` 1（try-it → `page.test.tsx` 的属性一格）；`reserved_slugs.txt` 1（reserved → `navigation.test.ts` 与 `TestFileNamespacePreservesReservedNames`）；`app/root.tsx` 1（renderer-in-entry → 死在构建的预渲染：`Prerender: … 500`）；`app/entry.client.tsx` 1（另 renderer-in-entry-client、-2 → `t10-chunks` 两句：静态闭包 +182 267 gzip 字节、独有字串在 `rapidoc-min-OsVYhWYR.js`）；`store-wrapper.tsx` 1（renderer-in-shell → 第 2 句：渲染器成了登录页动态闭包里的共享块，第 1 句照过） |
| T11 | 不留（证明是变异） | `t11-e2e-2`、`-3`、`-4`、`t11-m8-pages-cf`、`-cf-2`、`t11-m8-pages-webkit`、`-webkit-2`、`t11-lint-web-2`、`t11-default-list-2`、`t11-m8-pages-list-2` | `page.tsx` 8（third-party → 只第三方一句 `{1, 1}`；csp-link → CSP 违规一句，连带 `requestsElsewhere` 与 `expectQuietConsole`；inline-script → 只 CSP 违规 `script-src eval`；store-token → 只未登录的存储一句；token-client → 只已登录的“取文档的请求”`["Authorization"]`；auth-wrapper → 未登录一半被带去登录页；bloat → 只大小一句 660 287；beacon → firefox、webkit 两半的“接口请求恰是那几个”，chromium 存活）；`renderer.tsx` 1（另 try-it → “try it, token fields”169 个 `TRY`（一操作一个） 与开关一句）；`BS/app_serve.go` 1（api-bytes → K11 (API) 的逐字节一句） |

T1、T3、T4、T12 不加守卫，没有变异。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（plan：T4 之后、T5 之前） | — | **漏做，主控的过失**（PR:291）：T5 起已落了提交，事后在 HEAD 上跑就不是基线。补法（Ruling，主控）：① 七项门禁在基线上的过与 609 passed，以 P3a 的终检（`A` 的 `fin-*` 收据，`e36306cd`，与 P3b 的基线 `18466e08` 同树）与 main CI 48055433532 为据（T1 只改文档，T2 的格由 `t2-*` 证过）；② 三路 Go 的基线秒数在 `bbdaf210`（T4 的 HEAD）的临时 detached worktree 里同日重跑（`cp0b-test-shard0..2`），与下一行的 `mid-test-shard0..2` 逐路交替（基线 0、本 0、基线 1……），一套容器、20 秒的间隔，收据拷回 `L`、临时 worktree 删掉。`cp0b` 三张都 exit 0、`inputs_unchanged`（2026-12-09T09:05:09Z 起）：`cp0b-test-shard0` 423.2 秒（bootstrap 284.581；870 个中的 223 个，cksum `306081738 8606`）、`cp0b-test-shard1` 496.3（490.988；298 个，`3353522176 11328`）、`cp0b-test-shard2` 544.6（539.443；349 个，`1901849070 13415`），18 个 CPU，三路没有 `--- FAIL` | — |
| 本机三路（主控，T9 之后、T10 之前） | `b97ca95d` | 三张都 exit 0、`inputs_unchanged`，与 `cp0b` 逐路交替（09:12:43Z、09:29:04Z、09:47:11Z 起）：`mid-test-shard0` 418.2 秒（bootstrap 287.556；875 个中的 224 个，cksum `1373432518 8668`）、`mid-test-shard1` 476.4（471.224；300 个，`2631923219 11424`）、`mid-test-shard2` 523.1（517.926；351 个，`119073986 13489`）；对 `cp0b` 是 +2.975 / −19.764 / −21.517 秒——新测试的几秒淹在本机的漂移里；三路没有 `--- FAIL`：经 `CheckRequest` 的旧测试从此不带默认值地发请求，全量都过；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（PR:292；余量见 §6） | — |
| T11 之后（主控） | `0a663ce3` | — | 分支 CI 1 48288678302 attempt 1 七个作业全绿（`ci1-fetch`，原件 `L/ci-ci1/`）：bootstrap 333.600 / 699.114 / 547.181 秒；e2e 311 + 305 passed（14.8、15.3 分钟）（PR:360） |
| 检查点 1（`final.sh cp1` 与 `cp1-quick.sh cp1`，主控） | `e43f7e17` | 全过（PR:371）：七项门禁（gen-check、lint-go、三路 test、lint-web、knip、test-web、build 与 e2e 611 passed，4.7 分钟）；`m8-pages` chromium 与 firefox 2 passed、webkit 单独 `--workers=2` 1 passed；`cp1-quick.sh` 七张收据都 exit 0；bootstrap 286.033 / 477.295 / 528.698 秒（`mid` 287.556 / 471.224 / 517.926）；收据都 `inputs_unchanged` | — |
| 检查点 1 之后（主控） | `e43f7e17` | — | 分支 CI 2 48303238146 attempt 1 七个作业全绿（原件 `L/ci-ci2/`）：bootstrap 316.891 / 576.803 / 630.136 秒；224 + 300 + 351 = 875；e2e 311 + 305 passed（PR:380） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；前两行照抄 `SRa` §5 的 P3a 最终分支 CI 与 main CI（`e36306cd` 与 `18466e08` 同树，即本段的基线），作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 48050231347（P3a 最终分支 CI，`e36306cd`） | 760 / 41 / 82 / 603 / 338.773，20261129.29.1 | 755 / 726 / 697.630，20261129.29.1 | 598 / 572 / 549.610，20261129.29.1 | 467 / 1 / 65 / 351 / 5 / 10，20261129.29.1 | 419 / 384，20261129.29.1 | 1031 / 40 / 41 / 896，20261129.29.1 | 932 / 25 / 35 / 825，20261129.29.1 |
| 48055433532（P3a 合入后的 main，`18466e08`，与 `e36306cd` 同树） | 883 / 54 / 107 / 691 / 358.279，20261129.29.1 | 643 / 615 / 592.649，20261129.29.1 | 615 / 581 / 558.542，20261129.29.1 | 553 / 2 / 80 / 426 / 5 / 14，20261129.29.1 | 427 / 393，20261129.29.1 | 854 / 43 / 33 / 735，20261129.29.1 | 1009 / 23 / 39 / 890，20261129.29.1 |
| 48288678302（分支 CI 1，T11 之后，`0a663ce3`） | 778 / 43 / 83 / 612 / 333.600，20261129.29.1 | 760 / 727 / 699.114，20261129.29.1 | 595 / 570 / 547.181，20261129.29.1 | 400 / 3 / 58 / 304 / 4 / 9，20261129.29.1 | 614 / 588，20261129.29.1 | 1013 / 24 / 44 / 893，20261129.29.1 | 1028 / 23 / 41 / 919，20261129.29.1 |
| 48303238146（分支 CI 2，检查点 1 之后，`e43f7e17`） | 678 / 36 / 72 / 527 / 316.891，20261129.29.1 | 636 / 601 / 576.803，20261129.29.1 | 695 / 663 / 630.136，20261129.29.1 | 674 / 5 / 95 / 524 / 6 / 19，20261129.29.1 | 423 / 392，20261129.29.1 | 983 / 23 / 43 / 867，20261129.29.1 | 1227 / 24 / 55 / 1095，20261129.29.1 |

- **出处**：分支 CI 1 是 `ci1-fetch`（`L/ci-fetch.sh`，原件 `L/ci-ci1/` 的 `jobs.json` 与七份作业日志，`summary.txt` 由 `L/ci-summary.py` 生成）；作业表的秒数照 `summary.txt`，七个作业 `head_sha` 都是 `0a663ce3…`、`run_attempt` 1、`conclusion` success。分支 CI 2 是主控取的原件 `L/ci-ci2/`（`jobs.json`、七份作业日志与 `summary.txt`），七个作业 `head_sha` 都是 `e43f7e17…`、`run_attempt` 1、`conclusion` success（PR:380）。
- **映像**：两次各七个作业都是 20261129.29.1，与 P3a 的四次相同。
- **核**：三路是 875 个中的 224 + 300 + 351（`t9-go-list` 的 875），名单 cksum `1373432518 8668`、`2631923219 11424`、`119073986 13489`，与本机三路逐个相同，4 个 CPU；七个新顶层名都在 `-v` 日志里、所在的路与 §6 相同；e2e 两片 311 + 305 = 616 = 611 + 5（s3 夹具的依赖项目两片各计，同 609 时的 309 + 305），没有 failed、flaky，K11 的两条都在 e2e (1)（`stories/apidocs` 排在最前）；web (1) 333 个文件 / 3816 条，web (2) 332 / 3488 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147（P3a 是 332 / 3816 与 331 / 3482：两个新文件 6 条，vitest 的 `--shard` 按文件重分）；web (1) 的 “Generated code” 一步里 JSON 的转换带 `--config api/redocly.yaml`、`make lint-api` 答 “Your API description is valid”；七份作业日志都没有 `--- FAIL`；两个 web 作业的 pnpm 仓库缓存没有命中（T10 改了锁文件，键随之变），只影响 Install 一步（7、11 秒）。分支 CI 2 同：224 + 300 + 351 = 875、名单 cksum 与上面相同、4 个 CPU；e2e 311 + 305 passed；web (1) 333 / 3816，web (2) 332 / 3488 与各包同上；pnpm 仓库缓存这回命中。
- **占期限**：server 作业 778 / 760 / 595 秒占 25 分钟的 51.9% / 50.7% / 39.7%，bootstrap 占 `go test` 1200 秒的 27.8% / 58.3% / 45.6%，web 400 / 614 秒占 26.7% / 40.9%，e2e 1013 / 1028 秒占 35 分钟的 48.2% / 49.0%。都在八成之下；最高是第 1 路的 bootstrap 58.3% 与 server (0) 的作业 51.9%。分支 CI 2：server 678 / 636 / 695 秒占 45.2% / 42.4% / 46.3%，bootstrap 26.4% / 48.1% / 52.5%，web 674 / 423 秒占 44.9% / 28.2%，e2e 983 / 1227 秒占 46.8% / 58.4%；最高是 e2e (2) 的 58.4%，都在八成之下。
- **判别**：对 P3a 的最终分支 CI（与本段的基线同树、同映像），bootstrap −5.2 / +1.5 / −2.4 秒、server 作业 +18 / +5 / −3 秒，即本段的新测试在 CI 上几乎看不出（本机增量第 0 路 +0.69、第 1 路 +1.47、第 2 路 +5.92 秒，§6）；对 main 48055433532 是 −24.7 / +106.5 / −11.4 秒，第 1 路的差与 P3a 自己的 main 对最终分支 CI（726 → 615）同量级，是 runner。web (2) 的 Unit 384–393 → 588 秒（+195 秒，作业 40.9%）：这一路只多 6 条单测，vitest 自报 Duration 508.77 秒、import 合计 987.70 秒（web (1) 291.20 秒、559.70 秒），差在模块的加载。分支 CI 2 在同一份代码上正好对调：web (1) 慢（vitest 499.71 秒、import 986.74 秒，Unit 一步 524 秒），web (2) 正常（338.48 秒、import 648.35 秒，392 秒）——慢的一片跟着 runner 走，是 runner 的快慢，不是 P3b（主控查的根因，PR:370、380）。分支 CI 2 的 e2e (2) 的 E2E 一步 919 → 1095 秒：两次共有的 303 个测试时长之和 1577 → 1930 秒（1.22 倍），10 秒以上的 52 个比值的中位数 1.20（四分位 1.15 / 1.28），整体同比放慢，P3b 没给 e2e (2) 加测试——也是 runner（§7 第 8 条）。分支 CI 2 对 CI 1：bootstrap −16.7 / −122.3 / +83.0 秒、server 作业 −100 / −124 / +100 秒，两个方向都有。e2e 的 E2E 一步 893 / 919 秒，在 P3a 四次的 713–1010 秒之内。

## 6. 新测试的落路与余量

**新的顶层测试**（bootstrap：P3a 终检的 868 → `t4-go-list` 870（T2 的两个）→ `t9-go-list` 875（T7 1、T8 2、T9 2），没有重名；`L/t9-buckets.md`）。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；三路按名单 223 + 297 + 348 → 223 + 298 + 349（`cp0b`，T2 之后）→ 224 + 300 + 351（`mid` 与分支 CI 1）。spec §2.12 拟的七个名字都落在拟的桶与路。本机一列取 `-json` 的 `Elapsed`（`t9-calls-json` / `t11-calls-json`）；分支 CI 1 一列是 `-v` 日志里 Go 报的秒数（`L/ci-ci1/` 的作业日志逐个读）。

| 测试（文件，Task） | 桶 | 路 | 本机秒 | spec 估 | 分支 CI 1 |
|---|---|---|---|---|---|
| `TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults`（`contract_defaults_filters_test.go`，T8） | 22 | 0 | 0.68 / 0.70 | 约 3 | 0.87 |
| `TestExpireLogsWorkerLogsAModulesError`（`expire_logs_worker_test.go`，T2） | 27 | 1 | 0.00 / 0.00 | 约 0 | 0.00 |
| `TestEveryContractDefaultHasAServerCase`（`contract_defaults_catalog_test.go`，T9） | 40 | 1 | 0.05 / 0.06 | 约 0 | 0.13 |
| `TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults`（`contract_defaults_filters_test.go`，T8） | 49 | 1 | 1.39 / 1.41 | 约 2.5 | 0.45 |
| `TestListsWithoutALimitAnswerAPageOfFifty`（`contract_defaults_limit_test.go`，T9） | 69 | 2 | 6.37 / 5.33 | 8–12 | 5.36 |
| `TestExpireLogsJobIsDiscardedAndTheNextOneRuns`（`expire_logs_worker_test.go`，T2） | 78 | 2 | 2.71 / 4.93（`t4-calls-json` 2.31） | 约 5 | 4.31 |
| `TestServesTheAPIDocumentPublicly`（`api_document_test.go`，T7） | 98 | 2 | 0.10 / 0.11 | 约 0.5 | 0.15 |
| `TestExpireLogsGoOnPastAModulesError`（已有，两个新子格，T2） | 31 | 1 | 0.05 / 0.05 | 约 0.2 | 0.05 |

bootstrap 之外的新顶层测试 13 个，只在第 0 路的作业（“其他包”）：`audit/app` 的 `TestASecondStopWaitsForTheFirst`、`TestStartAfterStopStartsNothing`（T2）；`platform/apidoc` 的 `TestTheDocumentIsAnOpenAPIObject`、`TestOpenAPIHandsOutACopy`、`TestTheEmbeddedDocumentIsTheBundledContract`（T6）；instance 的 `TestTheAPIDocumentsETagIsTheSHA256OfItsBytes`、`TestNewRefusesAnEmptyAPIDocument`、`TestTheAPIDocumentIsAnsweredAsItIs`、`TestAnIfNoneMatchHoldingTheTagAnswers304`（T7）；`apitest` 的 `TestTopLevelRulesReportViolations`（T5）、`TestCheckRequestLeavesAParametersDefaultOut`、`TestCheckRequestLeavesABodyPropertysDefaultOut`（T8）、`TestDefaultsAreTheParametersDocumentedDefaults`（T9）。e2e 两条在 e2e (1)；web 的两个新单测文件由 vitest 的 `--shard` 分。

**余量**（spec §2.12 的算法：P3a 四次 CI 里 bootstrap 最快的样本 329.776 / 579.841 / 549.610 秒 × 1.27–1.30 加本机增量 × 1.30；作业照 `L/t12-margin.py` 另加 `OTHER_PACKAGES` 第 0 路 25 秒；另以最慢的样本 358.279 / 697.630 / 629.350 秒为底、增量乘“最慢的 CI ÷ 本机” 1.30 / 1.463 / 1.30；go test 的期限 20 分钟、作业 25 分钟，八成即停下报告）：

| 算法与收据 | 第 0 路：bootstrap；作业；以最慢为底 | 第 1 路 | 第 2 路 |
|---|---|---|---|
| T4 干跑（`t4-margin-dry`，增量 0） | 419–429 秒（34.9–35.7%）；998–1020 秒（66.5–68.0%）；358 秒（29.9%）、作业 916 秒（61.0%） | 736–754 秒（61.4–62.8%）；813–832（54.2–55.5%）；698 秒（58.1%）、755（50.3%） | 698–714 秒（58.2–59.5%）；759–777（50.6–51.8%）；629 秒（52.4%）、696（46.4%） |
| T9 当场（`t9-margin`，`t4` 对 `t9-calls-json`） | +0.68 → 420–430（35.0–35.8%）；999–1021（66.6–68.1%）；359（29.9%）、916（61.1%） | +1.44 → 738–756（61.5–63.0%）；815–834（54.3–55.6%）；700（58.3%）、757（50.5%） | +3.88 → 703–720（58.6–60.0%）；765–782（51.0–52.2%）；634（52.9%）、701（46.7%） |
| 本机三路（`t12-mid-margin-3`，`cp0b` 对 `mid` 之差，负的取 0） | +2.975 → 423–433（35.2–36.0%）；1002–1024（66.8–68.3%）；362（30.2%）、919（61.3%） | 0 → 同 T4 干跑 | 0 → 同 T4 干跑 |
| T11 与 T12（`t11-margin`、`t12-margin`，`t4` 对 `t11-calls-json`，结果逐行相同） | +0.69 → 420–430（35.0–35.8%）；999–1021（66.6–68.1%）；359（29.9%）、916（61.1%） | +1.47 → 738–756（61.5–63.0%）；815–834（54.3–55.6%）；700（58.3%）、757（50.5%） | +5.92 → 706–722（58.8–60.2%）；767–785（51.1–52.3%）；637（53.1%）、704（46.9%） |
| 分支 CI 1 实测（48288678302） | 333.600（27.8%）；778（51.9%） | 699.114（58.3%）；760（50.7%） | 547.181（45.6%）；595（39.7%） |

- 都在八成之下。估算里最高的是第 0 路作业以最快样本的 66.6–68.3%：那是 `OTHER_PACKAGES` 的 25 秒（在 P3a 自己的样本之上仍留 P3a 的 20 秒）乘 1.30 叠在 760 × 1.30 上，是上界；分支 CI 1 实测 778 秒（51.9%）。spec §2.12 起草时这一行按“非 bootstrap 的包约 1 秒”写成约 888 秒、59.2%，低估了，T12 照 `t12-margin` 的终值改实（§8）。
- 第 2 路的增量 +5.92 秒里有本机的波动：River 一格 2.31 → 4.93 秒、`TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock` 3.84 → 1.70 秒（−2.14）；只算新名字与 River 一格，`t9-margin` 时第 2 路是 +6.87 秒 → 549.610 × 1.30 + 6.87 × 1.30 ≈ 723 秒（60.3%），仍在八成之下。
- 本机三路的差法（第 1、2 路是 −19.8、−21.5 秒）与 calls-json 法给的增量同号的只有第 0 路；calls-json 法按名字算，不受别的测试的漂移影响，是主要的依据；分支 CI 1 的 bootstrap 对 P3a 的最终分支 CI −5.2 / +1.5 / −2.4 秒（§5）与它一致。
- **web 两片**：spec 估 web (1) 至多约 583 秒（38.9%）、web (2) 约 432 秒（28.8%）；分支 CI 1 实测 400 秒（26.7%）与 614 秒（40.9%）——web (2) 超过了 spec 的估计（Unit 588 秒，见 §5 的判别），仍远在八成（1200 秒）之下。T3、T10 量的 web 构建只多约 0.2 秒，分支 CI 1 的 Build 9 秒。
- **e2e 两片**（T11 的 Step 3）：K11 (page) 本机约 19 秒、K11 (API) 0.02 秒，这个文件单独一个 worker 约多 3 秒，增量 (18.9 + 0.02 + 3) × 1.30 ≈ 28.5 秒，Build 照 spec 的上界 +20 秒：e2e (1) 至多 1132 + 28.5 + 20 ≈ 1181 秒（56.2%），e2e (2) 至多 1029 秒（49.0%）。分支 CI 1 实测 1013 秒（48.2%）与 1028 秒（49.0%），K11 (page) 27.9 秒。

## 7. 交给 P4–P8 与收尾

1. **三行交接的处理结果**：P3-1（`H0`）——lint 与 `servers`、`security` 一件关闭，405 一半照 `D:638` 进 v0 之后、由 M8 的收尾写进 `docs/v1/handoffs/M8-closeout.md`（`H0` 的“处理结果（M8/P3b）”）；M2-4（`H2` §4）——文档页不请求第三方、带 CSP 没有违规，证据是 K11 (page) 与 `m8-pages` 三个引擎，离页之后那一段照 T3 的正对照写（chromium 只是负例的等待，防线是 CSP 与静态扫描），本节关闭（`H2` §4 的“处理结果（M8/P3b）”）；M7-M8-06.1（`H7` -06）——`SkipSettingDefaults`、24 格与目录守卫、`t8-mut-write-defaults`，本条关闭（`H7` -06 的“处理结果（M8/P3b）”）。段间交来的四条见 §2 的表末。
2. **给 P4**（Webhook 与调用日志页）：`m8-pages` 是 M8 页面故事的三引擎配置，P4 的 K10、K12 (page) 照 `K<n> (page)` 的标题与 `stories/<领域>/k<n>-….spec.ts` 的文件名即进；文档页已在帮助菜单，P4 不必再加入口；契约的 lint 从此在 `gen-check-web`，P4 改契约要让它过（新参数要说明、新的 `webhooks:` 项要 `security: []` 与说明）；契约新加 `default` 的参数，目录守卫要它的一格（`stringDefaultCases` 或 `limitDefaultCases` 加一行）。页面故事用 RapiDoc 一类带大影子树的组件时，trace 的 DOM 快照会拖慢（本段 56 → 19 秒）；`expect.soft` 已有先例。
3. **给 P6**（对等）：K11 两版都有，没有数据库的断言；配对的检查怎么认它由 P6 定（spec R13）。
4. **给 P7a**（第三方声明）：渲染器的两层进 `THIRD_PARTY_NOTICES`——第一层 `rapidoc@15.0.0` MIT（`pnpm licenses list` 之差只它一项）；第二层是预先打包在 `rapidoc-min.js` 里的 12 个包（§4.2 的清单：BSD-3-Clause ×4、MIT ×6、ISC ×2，以 `dist/rapidoc-min.js.LICENSE.txt:7-18` 与横幅认出，许可证取各包 npm 的 `license` 字段）。构建出的块里 Vite 去掉了这些注释（横幅 0 个），所以从 `web/apps/web` 的生产依赖取的清单看不见这 12 项，要另附；P7a 的允许表须含 BSD-3-Clause、MIT、ISC。
5. **给 P7c**（内存与全应用的第三方核验）：嵌入的 `openapi.json` 619 256 字节在只读段（`RssFile`），`OpenAPI()` 的拷贝在堆上另有一份（`RssAnon`）；文档页的第三方与 CSP 已由 K11 (page) 在三引擎核过，chromium 的离页一段只是负例的等待；渲染器与会话同源（R7），catalog 钉准确版本。
6. **给 P8**：`D:371` 的 P3 一行的估计与本段的实测对上（§6）；以后若给回答加压缩，强 `ETag` 要随编码区分（R4）；整审观察 1、2 的两件（200 的 `Content-Length`、客户端中途离开时日志的级别）也在 P8 与压缩一并定（第 11 条）。
7. **v0 之后**（`D:437` 的清单）：P3-2（方法不对答 405）；文档页的“试用”（要不存令牌的写法与 CORS 之外的同源调用，属对等之外的新功能）；目录守卫扩到请求体属性与 `allOf` 里的默认（整审观察 5，第 11 条）。
8. **CI**：web 的 Unit 两次都有一片慢，慢的一片随 runner 对调——分支 CI 1 是 web (2)（Unit 588 秒，P3a 四次 384–393 秒），分支 CI 2 在同一份代码上是 web (1)（vitest 499.71 秒、import 986.74 秒；web (2) 338.48 秒、import 648.35 秒）；e2e (2) 的 E2E 一步 919 → 1095 秒，两次共有的 303 个测试时长之和 1577 → 1930 秒（1.22 倍），10 秒以上的 52 个比值的中位数 1.20，整体同比放慢，P3b 没给 e2e (2) 加测试。两处都是 runner 的快慢，不是 P3b（主控查的根因，PR:370、380；§5 的判别）。分支 CI 2 最高的是 e2e (2) 的作业 1227 秒、35 分钟的 58.4%，都在八成之下；最终分支 CI 过八成照 spec §7 报告。本段不动 CI 的预算、期限与作业结构。
9. **交整分支审查**：
   - `BS/notification_list_test.go:31-39` 的 `inbox` 仍以 `req.Clone` 在 `CheckRequest` 之前送检，说明写着 kin 的检查会写回默认值——T8 之后这一层已不必要、说明不实；文件不在 T8 的名单、断言不变，本段没改（T8 的观察，主控交整审的修复轮）。
   - `GET /api/v0/openapi.json` 的 200 以分块发出、没有 `Content-Length`（`t7-probe-headers`；Go 对约 0.6 MB 的体默认分块）：spec 不要它，主控定不改（PR:246），作观察请整审看一眼。
   - plan 的“之后”第 1 条：对着 oapi-codegen 生成的严格服务器重核 R5 的原字节（自写的 200 类型与生成的 304 类型、`ResponseErrorHandlerFunc` 的路），对着 kin-openapi 的 `openapi3filter` 重核 R10（`SkipSettingDefaults` 之后请求与体都不变；3.1 的文档本来不写体的默认），对着 River v0.47 重核 R11 的 `MaxAttempts: 1`（`discarded` 与唯一键、停机时 ctx 的取消），以及文档页的块与渲染器带进的依赖（两层许可证、静态扫描、运行时是否取远端的东西）。
   - **处理**（整审 `L/review-whole-branch.md`，§9 第 1 条）：`inbox` 判次要 1，修复轮 F1 改了；分块的 200 判观察 1，不改（第 11 条）；“之后”第 1 条的四项整审逐条对着第三方源码与探针推过，都成立。
10. **告知负责人**（spec §7 的起草人与主控的裁定，预检核过；负责人 2026-12-09 已定的是 Q1、Q2 与 T3 之后的 RapiDoc 与 Lit）：
    - **已登录时从帮助菜单打开文档页，那个标签页与别的 app 标签页一样续期一次会话**（R8）：刷新令牌照常轮换、仍是同一次登录；文档页本身不读会话、不带令牌取文档、不往浏览器存东西，K11 (page) 逐条核过。
    - **文档页的“试用”关着**：页面只看、不发请求，令牌从不进文档页；RapiDoc 的 13 个属性里另把授权、换服务器、载入与下载文档、MCP、mock 都关了。
    - **帮助菜单的“API 文档”在新标签页打开**，与已有的“文档”一致。
    - **文档页的导航按路径列出操作**（`use-path-in-nav-bar`：不加则导航不以名字列出 `webhooks:` 的项——名字仍在各族负载的 `type` 枚举里，“全部可见”一句自修复轮 F7 起读导航里按名列出的项，`fx7-mut-nav-summary` 红在它与键盘一句，§9 第 2 条），summary 在正文的标题里（T3 时已告知负责人）。
    - **chromium 里离页之后的那一段只是负例的等待**：chromium 的 context 监听看不见 `pagehide` 里发的请求（四个候选一样，是浏览器的性质），那里靠 CSP 与静态扫描；firefox 与 webkit 里实证了。
    - **lint 关掉的规则**（R2 的表）：错误用 `default` 加问题码、webhook 项没有 `operationId`、标签按讲述的次序、不写例子等与 redocly 的通用规则冲突处，照 nerve 的惯例关 9 条；打开并照改的是操作与参数的说明（48 处）、媒体类型与 `servers`。
    - **CI 的余量**：`t12-margin` 最高是第 0 路作业以最快样本的 68.1%（`OTHER_PACKAGES` 25 秒所致，是上界），bootstrap 最高第 1 路 63.0%；分支 CI 1 实测各作业至多占期限的 51.9%（server (0)），bootstrap 至多 58.3%（第 1 路），web (2) 40.9%、e2e 至多 49.0%（§5、§6）。
    - **有条件才要负责人**（spec §7）：T3 的第二个界面框架一问已问、已答（Lit）；选定的候选不要工作区设置、没有名单外的许可证、没有分析或遥测的包；T8、T9 没有暴露没兑现的默认；本段的 CI 没有作业越过八成；e2e 没有因本段红（`t11-e2e` 第一次没跑到故事是 s3 夹具没建，§4.8）。
11. **整分支审查的观察，不改的四条**（主控 2026-12-09，整审 §2.4 与 §4；§9 第 1 条）：
    - 观察 1（`GET /api/v0/openapi.json` 的 200 分块发出、没有 `Content-Length`）：spec 不要它；HTTP/1.1 的分块与 HTTP/2 的帧都有明确的结尾，写到一半失败时连接断开，客户端分得清截断；补它只换来 `HEAD` 报大小与下载的进度，以后加压缩还得拿掉——与压缩一并交 P8（第 6 条）。
    - 观察 2（约 0.6 MB 的体写到一半客户端走了：`Errors.Write` 记 WARN “response failed after it started”、访问日志记 500）：平台对所有操作的既有做法（`HS/apierrors.go:163-165`、`HS/middleware.go:145-181`），不是 P3b 带来的；只是本操作的体大，关标签页或慢客户端撞 `server.write_timeout` 时更常见。运维嫌噪声时可在“已开始”一支对客户端已走的情形降到 DEBUG（交 P8，第 6 条）。
    - 观察 4（`paths-kebab-case`、`boolean-parameter-prefixes` 整条关，命中只 6 处）：`webhooks:` 的名字即事件类型、是接收方的契约（`issue_comment.created` 一类），按处的忽略文件每加一个事件就要加一条；`archived` 一类布尔参数名是 nerve 沿用 Plane 的约定，开着规则会把以后的参数推离约定。代价：以后新加的路径或布尔参数的大小写与命名不再有这两道检查（nerve 自己的 112 个路径今天没有一处违反 kebab-case）。
    - 观察 5（目录守卫只管参数的默认，请求体属性与 `allOf` 里的默认不在其内）：今天的契约里两样都没有（`t4-defaults` 的 `body_defaults` 0），守卫与 spec §2.8 的范围（“全部带默认值的（操作，参数）”）一致；交 v0 之后的清单（第 7 条）：契约加了请求体的默认或 `allOf` 里的默认时，`AT/operations.go` 的 `Defaults()` 与 `TestEveryContractDefaultHasAServerCase` 要跟上。

## 8. 文档

- **T1**：`SRa` 的状态行、`:8`、§1 的表（修复轮的文档一行回填 `728efaa5`、3 个文件 +85 −39，加主控的措辞 `e36306cd` 一行）、全 SHA 一段与合计段、§2 的 F1–F7 一行、§4.7 的 9.36 一句与 §4.8 的写入器变异 5 条、总 13（次要 4）、§5 的两行（最终分支 CI 48050231347、main CI 48055433532）、“出处”一句、“映像”一条与“占期限”一句、§6 的“以分支 CI 的实测再算”（照限定复审 §3.7，加最终分支 CI 与 main 的实测一句）、§7 第 6 条的观察 1 与第 10 条的两个子条、§8 的 T10 与修复轮两条的 SHA 与主控的措辞一条、§9 的引言、第 1 条的括号、第 2 条的三处 SHA 与第 3–7 条（限定复审、终检与最终分支 CI、合并、main CI、归档）；P3a spec 的状态行与 §4 的 A1–A11 勾选、各带出处（条文一字不变，`t1-pa-labels`）；P3a plan 的抬头（步骤不勾）；设计 `:521`（行内改，771 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交 `146af62b`。数都由 `t1-pa-numbers` 从 P3a 的归档原件重算（14 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 609 passed，`ci-fin/`、`ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志，限定复审的结论与 §3.7 的表，`A/progress.md` 的末五行，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），14 份作业日志没有 `FAIL`（`t1-pa-no-fail`），合并的事实 `t1-merge-facts`，档案 `t1-pa-verify`（3452 个文件、4328 个成员）；与 spec §2.1、`PR` 的起草核对逐个相同，没有不符。检查：`t1-doc-links`、`t1-keywords`、`t1-design-lines`。
- **T2**（`bbdaf210`）：README `:207`（只少 `api_activity_logs` 的权限时 `GET /me/api-calls` 答 500，`cleanup.expire_logs` 每次失败、记 ERROR、River 的表里是 `discarded`、下一个间隔照投——T2 写的是“下一个整点”，不实，修复轮改正，§9 第 2 条）；`SRa` §7 第 8 条加次要 1 的两句、第 10 条（`:258`）改实、§9 的 F6（`:292`）末加指向；`expire_logs.go` 与 `writer.go` 的说明。**T5**（`f06b7d8b`）：README“接口与代码生成”加 lint、根的两项与 `webhooks:` 的 `security: []`。**T6**（`b3d805b7`）：README 的 `make gen-web` 一条加 `openapi.json` 一句。
- **T12**（本记录所在的提交，11 个文件）：
  - `README.md`（235 → 237 行）：“前端”加“接口文档（M8/P3b）”一条（`:83`：`/api-docs` 不登录可开、帮助菜单新标签页、RapiDoc 15.0.0 打进构建与懒加载、“试用”关着、不读会话、不带令牌取文档、已登录时续期一次、保留名）；“部署”加“接口文档（M8/P3b）”一条（`:178`：公开、原字节、`ETag`、200 与 304 都 `no-cache`、`/api/` 一律 `no-store` 的特意例外、不需要配置）。
  - `docs/v0/v0-design.md:470`：`/api/` 不缓存一句加“公开且不带凭证的接口文档 `GET /api/v0/openapi.json` 除外：`no-cache`，见 M8 设计 §15 I”（行内改，789 行不变，`t12-v0-design-lines`）。
  - `docs/v0/plane-diff.md` 三·接口差异加“接口文档（M8/P3b）”一行（`:291`，746 → 747 行）。
  - `docs/v0/frontend-changes.md` §3.1 加接口文档页与帮助菜单一行（`:208`，413 → 414 行）。
  - 三份交接的处理结果：`H0` `:16-21`（17 → 23 行）、`H2` §4 `:45`（57 → 58 行）、`H7` -06 `:140`（441 → 442 行）。
  - 设计 `D`：`:201` 的渲染器一句写明“P3b 自己的第一个 Task（T3）”与选定的 RapiDoc（负责人接受 Lit）、`:522` 本段的进度；都是行内改，771 行不变（`t12-design-lines`）。
  - **spec 与 plan 改实九处**（主控的派单，每处出自台账里的主控 Ruling；条文的处置与验收标准不变）。spec 381 → 386 行（多的是 §2.10 的“实施的取法”一条与 §2.12 总表的一行），plan 274 行不变；两份的状态行各加一句指向本节（spec `:3`、plan `:3`）：
    1. lint 的规则数（PR:147 ①）：spec §2.4 `:118`、§2.5 `:130` 与表的“其余 50 条” `:147`、R2 `:323`——OpenAPI 3.1 是 63 条、0 命中的 50 条（66、53 是 3.2 的一套）；plan T4 的 Step 2 `:135` 同改。
    2. §2.12 第 0 路的作业一行（PR:147 ②）：spec `:291` 改为照 `OTHER_PACKAGES` 25 秒、`t12-margin` 的 999–1021 秒（66.6–68.1%）与 916 秒（61.1%），并记分支 CI 1 实测 778 秒；§7 的余量一句 `:375` 随之。
    3. §2.8 的请求体默认（PR:290）：spec `:191` 改为 kin v0.149.0 对 3.1 的文档把体交给 JSON Schema 2020 的校验器、不写默认，T8 的体一格用 `openapi: 3.0.3`（`:192` 同改）。
    4. §2.12 的总表补 `AT/apitest_test.go` 的 `TestLoadIgnoresServers` 一行（PR:152）：spec `:307`；plan 的“回归的边界” `:33` 同补。
    5. T5 的“只多注释”的核法（PR:188）：plan T5 的 Step 3 `:156` 改为 `go/scanner` 的记号流（略过注释）比、去掉注释行的代码行压缩空白之后相同；spec §2.5 的同一说法 `:126` 同改。
    6. §2.9 / T10（PR:326）：挂法 `new rapidoc.RapiDoc()`、类型来自包自带的声明、不另写声明文件（spec `:222`）；第二个键 `back_to_nerve`（`:221`）；登录页闭包的差 +149、含 `use-sync-external-store/shim` 的拆块（`:214`）；`t10-mut-renderer-in-entry` 死在构建的预渲染、`-entry-client` 证两句（`:226`）；同一段的 `t10-mut-menu-href` 只红在菜单的单测（`:226`，T10 实测，不在九处的清单里，同段一并改）。plan 的“性质与变异” `:71`、`:74` 与 T10 的 Step 4 `:238` 同改。
    7. §2.10 / T11（PR:359）：计数服务用夹具的 `webhookReceiver`（spec `:232`）；“实施的取法”一条（`:247-250`：trace 不拍快照、56 → 19 秒，`expect.soft` 在 `e2e/` 里第一次用，标题照 chromium 的事实写）；plan T11 的 Step 1 `:247` 同补。
    8. §2.8 / T8 的 `t8-mut-archived` 三格（PR:260、290）：spec `:208`；plan 的“性质与变异” `:67` 同改。
    9. 检查点 0 的漏做与补法（PR:291）：只在本记录 §5 照实写（主控的过失），spec 与 plan 不改。
  - 本记录：状态行、抬头的文档与基线两条、§1–§8（88 → 318 行，§9 照旧）。
  - 检查：`t12-margin`、`t12-mid-margin-3`（§6）；`t12-design-lines`（771）、`t12-v0-design-lines`（789）、`t12-doc-links`、`t12-keywords`、`t12-diff-check`（收据与结果见台账 PR:361 起）。

- **修复轮**（整审次要 2 与分支 CI 2；`463ab00b`，5 个文件；F7 是另一个提交，只改故事本身与本记录的 §1、§4.8、§7 第 10 条、本条与 §9）：本记录 §4.8 的“168 个操作”与 §4.9 的 T11 一行的“168 个 `TRY`”改 169（T7 之后的数，以 `t11-mut-try-it.json` 核过；`:50`、`:60`、§4.9 的 T5 一行与 spec、plan 里“起草时”与 T4 lint 的 168 是 T7 之前的数，以 `L/t4-defaults.json` 核过，不改）；“下一个整点照投”改为“下一个间隔照投”（`expireLogsJob` 经 `PF/jobs/registration.go:149` 的 `river.PeriodicInterval` 排期，从进程启动起算、不对齐整点）：README `:211`，spec `:14`、`:53`、`:58`（River 一格的“下一个整点的第三次运行”，那里的间隔是 1 秒）、`:66` 两处、`:332`、`:339`，plan `:47`、`:55`，设计 `:522`，本记录 §8 的 T2 一条（plan `:111` 引的是 T2 的提交信息 `bbdaf210`，照原样；`SRa` `:300` 是 P3a 限定复审的原话，不动）；spec 与 plan 的状态行各加一句指向本节；本记录的状态行、§1 的 T12 一行与修复轮两行、§5 的检查点 1 与分支 CI 2（作业表一行、出处、映像、核、占期限、判别）、§7 第 6–9 条、第 10 条的导航一句与第 11 条、§9。README `:62` 的 `REDOCLY_TELEMETRY=off` 一句在代码与测试的提交 `a0455f70`（F3）。设计 771、spec 386、plan 274 行不变。

## 9. 审查与集成

整分支审查与修复轮（第 1–2 条）由修复轮写；限定复审、终检与最终分支 CI（第 3–4 条）由主控在本段写；合并、main CI 与归档（第 5–7 条）由下一段（P4）的 T1 回填，连同设计 §14 的 P3b 一行（同 P3a 由本段的 T1 补记）。

1. **整分支审查**（没有参与 P3b 的审查者，Opus——`fable` 额度用尽，照负责人 2026-12-09 的决定；只读，2026-12-09；范围 `18466e08..e43f7e17`，13 个提交、77 个文件 +21979 −271（`--minimal`））：**可合并**，严重 0、重要 0、次要 2、观察 6。原文在台账的 `review-whole-branch.md`，探针在 `L/probes/rv-wb/`（`urls.py`、`muts.py`、`kin/main.go`，不碰仓库的 `go.mod`）。
   - 次要 1：`BS/notification_list_test.go:30-39` 的 `inbox` 先克隆请求再送检，说明写着 kin 会把契约的默认值写回查询串——T8 的 `SkipSettingDefaults` 之后不实，与同包的 `leftOut` 矛盾 → F1。
   - 次要 2：文档两处不实——§4.8 的“168 个操作”（T7 之后是 169）；“下一个整点照投”（River 的 `PeriodicInterval` 从进程启动起算，不对齐整点）在 README `:211`、spec 与本记录 → F2。
   - 观察 1：200 以分块发出、没有 `Content-Length` → 不改。观察 2：约 0.6 MB 的体写到一半客户端走了，平台记 WARN、访问日志记 500 → 不改。观察 3：`api/redocly.yaml` 载不进来时 redocly 照样上报（`telemetry: off` 在配置载入之后才读） → F3。观察 4：`paths-kebab-case`、`boolean-parameter-prefixes` 整条关 → 不改。观察 5：目录守卫只管参数的默认 → 不改、交 v0 之后。四条不改的理由在 §7 第 11 条。观察 6：几句性质没有自己的变异或格——写入器第二次 `Stop` 的 ctx 一路、契约写明的多行 `If-None-Match` 答 400、K11 (page) 的键盘、全部可见、`login_id` 三句 → F4、F5、F6。
   - 核过而没有问题的（原文 §3）：R5 的原字节（自写的 200 类型、生成的 304 类型、`ResponseErrorHandlerFunc` 的路、链上没有压缩或加头的层、`no-cache` 只在 200 与 304 上）、R10（kin v0.149.0 设了 `SkipSettingDefaults` 之后参数与体都不写默认，探针对 3.0.3 与 3.1.0 实测）、R11（`MaxAttempts: 1` 即 `discarded`、唯一键不含 `discarded`、停机的软取消回 `available`；写入器的 `done` 恰关一次）都对着第三方源码推过；文档页运行时不取远端的东西（`rapidoc-min.js` 的三处 `fetch` 都关着或不触发）；69 张变异收据都红在所指的一句；检查点 0 的补法成立；各 Task 的 Ruling 都同意。
   - 主控（原文末尾的“处理”与 PR:372）：修 F1–F6（修复轮之后另定 F7，PR:401）；观察 1、2、4、5 不改、理由进 §7；之后限定复审（Opus，至 12-11 05:00），只看修复轮的提交。门禁：检查点 1 在同一 HEAD `e43f7e17` 全过（§5，PR:371），分支 CI 2 在同一 HEAD 全绿（§5，PR:380）。
2. **修复轮**（实现者，起点 `e43f7e17`；代码与测试 `a0455f70`、文档 `463ab00b`、F7 在本记录所在的提交；没有推送）：
   - F1（`a0455f70`）：`inbox` 把请求直接交给 `CheckRequest`，说明删去“kin 回写默认”一句（386 → 382 行）；断言不变，`server/internal` 里没有别的同样的说法。用到它与 `inboxIDs` 的五个测试照过（`fx-boot`）。
   - F2（文档）：见 §8 的修复轮一条；台账里 Task 11 的两处 168 以一行改正（PR:388）。
   - F3（`a0455f70`）：`Makefile` 的 `REDOCLY :=` 前加 `REDOCLY_TELEMETRY=off`（与 `TURBO := TURBO_TELEMETRY_DISABLED=1 …` 同一种写法）与两行说明（219 → 221 行）；README `:62` 一句。证据是新台账脚本 `L/fx-redocly-env.py`：静态一半核 `make -n gen-web lint-api` 印出的 redocly 命令恰三条（打包、转 JSON、lint），每条的环境赋值里都有它；运行一半以 `NODE_OPTIONS=--require L/fx-redocly-probe.cjs` 在 redocly 的 CLI 进程里读它。改之前 `fx-red-redocly-env` exit 1（三条都缺，lint 的进程里没有）；改之后 `fx-redocly-env`（`make gen-check` 之下三个进程都见 `off`）、`fx-gen-check` 与提交之后的 `fx-gen-check-2` exit 0，生成物没有差异。
   - F4（`a0455f70`）：新格 `TestASecondStopReturnsOnceItsContextIsDone`（`AU/app/writer_stop_test.go`，54 → 108 行；两子格 started、never started）：假存储扣住第一次 `Stop` 的写、不看那次写的 ctx；第二次 `Stop` 带已结束的 ctx，在 2 秒的保险之内返回；放开之后第一次写下 3 条、只一行 `api call log stopped`。行为本已在 `writer.go:144-150`，格写成即过，证明在变异。
   - F5（`a0455f70`）：`TestServesTheAPIDocumentPublicly`（`BS/api_document_test.go`，69 → 89 行）加子格 “holding the tag on a second line”：`If-None-Match` 两行（另一个标签、本文档的标签）答 400、`bad_request If-None-Match invalid_format`、`Cache-Control` 恰一个 `no-store`、没有 `ETag`，经 `CheckResponse`。是已有测试的新子格，名字与桶（98，第 2 路）不变，已有的断言一字未改；不起库。
   - F6（只在台账）：K11 (page) 三句各一条只红自己那一句的变异（`L/fx-mutations.py`：每条之前 testcontainers 0 再 20 秒，`make build` 加默认配置 chromium 的 K11 (page)，之后在复原的文件上再建）；整审举的 `use-path-in-nav-bar` 一例另跑。
   - 新顶层名 1 个：`TestASecondStopReturnsOnceItsContextIsDone`（`audit/app`，第 0 路的“其他包”，本机 0.00 秒）；bootstrap 的 875 不变（F5 是子格）。
   - 变异 10 条都 exit 1、`restored=yes`（K11 (page) 的五条跑在 F7 之前的故事上；输出 `L/fx-mutations-go-check.out`、`-keyboard.out`、`-e2e.out`、`-shown-2.out`）：
     - `fx-mut-stop-ctx`（第二次 `Stop` 的 select 去掉 `case <-ctx.Done():`）→ 只新格的两子格红在 `writer_stop_test.go:77`（“Stop has not returned within 2s”）；整包别的测试都过，`TestASecondStopWaitsForTheFirst` 在内。
     - `fx-mut-inm-merge`（生成的 `IN/adapter/http/gen/server.gen.go` 本身：多行的 `If-None-Match` 以 “, ” 并成一行，生成器若改为合并同名头即如此）→ 只新子格红：`api_document_test.go:80` 答 304、`:83` `Cache-Control` 是 `no-cache`、`:86` 带 `ETag`；`fx-mut-inm-first`（只取第一行）→ 同一子格，`:80` 答 200 与整份文档；instance 的五个包与 `TestOnlyAPIResponsesAreNotStored` 都过。生成的绑定能有意义地变，不必另找钉法。
     - `fx-mut-redocly-env`（`REDOCLY :=` 去掉变量）→ 静态三条都 BAD、lint 的进程里没有它；`fx-mut-redocly-bypass`（转 JSON 那一行不经 `$(REDOCLY)`）→ 只静态的 json 一条 BAD——检查逐条认。这两条的命令里有 `make -n gen-web`：只印不跑（两个配方都没有 `$(MAKE)` 行），运行一半只跑不写文件的 `make lint-api`，收据 `inputs_unchanged`。
     - `fx-mut-keyboard`（RapiDoc 导航的 `a.nav-bar-path` 都设 `tabindex="-1"`）→ 只键盘一句：`GET /api/v0/instance` 与 `POST WEBHOOK issue.updated` 两处 `{found: false}`。
     - `fx-mut-shown`（删一个操作与 `webhooks:` 的 `module.unarchived`）→ 只“全部可见”一句，但只红 `paths` 与 `summaries`：`module.unarchived` 还在同族四项负载的 `type` 枚举里；`fx-mut-shown-2`（同一个操作与五个 `module.*` 项）→ 只“全部可见”一句，`webhooks` 收到那五个名字。
     - `fx-mut-login-id`（离页时改写 `nerve.auth` 的 `login_id`；未登录没有记录、不写）→ 只 `login_id` 一句：Expected 原值，Received 32 个 0。
     - `fx-mut-nav-summary`（整审的例子：去掉 `use-path-in-nav-bar`）→ 红在键盘一句（导航不以路径命名）；“全部可见”一句没红，名字仍在各族负载的枚举里。
   - F7（主控的 Ruling ②，PR:401；本记录所在的提交）：修复轮查出“全部可见”一句的 `webhooks` 一半只核名字在页面的文字里——一族的事件名也都在该族负载的 `type` 枚举里，同族还在时丢一个项（`fx-mut-shown`）、导航不以名字列出（`fx-mut-nav-summary`）都看不出。这是 P3b 自己的守卫，照主控的 Ruling 收紧：`e2e/stories/apidocs/k11-api-docs.spec.ts` 的新帮手 `webhooksListed` 读 RapiDoc 导航里的 webhook 项（`a.nav-bar-path:has(.nav-bar-webhook) .mono-font`，T3 §8 的 `nav-bar-webhook`），排序后的名字要恰等于契约的 24 个 `webhooks:` 名（同一份 `openapi.json`）、各一次；操作一半照旧（387 → 397 行）。默认配置的 `fx7-e2e`（chromium，K11 (API) 与 K11 (page) 都过）、`m8-pages` 的 `fx7-m8-pages-cf`（chromium 18.9 秒、firefox 19.5 秒）与 `fx7-m8-pages-webkit`（单独 `--workers=2`，18.6 秒）、`fx7-lint-web`、`fx7-default-list`（611）exit 0，各 e2e 之前一张 `fx7-wait-*`。变异（`L/fx7-mutations.py`：`fx-mutations.py` 的改法原样，chromium）都 exit 1、`restored=yes`：`fx7-mut-shown` → 只“全部可见”一句，这回 `webhooks` 一半也红（少 `module.unarchived`）；`fx7-mut-nav-summary` → “全部可见”一句（`webhooks` 收到 `[]`）与键盘一句；`fx7-mut-shown-2` → 只“全部可见”一句（少五个 `module.*`），同前；`fx7-mut-keyboard` → 只键盘一句，同前。快核 `cp1-quick.sh` 的 `make-scope` 名单主控已加 `REDOCLY :=` 的新旧两行与两行说明（PR:401 的 Ruling ①）。
   - 检查（台账，标签都以 `fx-` 起头）：RED `fx-red-redocly-env` exit 1；十条 `fx-mut-*` exit 1；其余都 exit 0：`fx-writer-stop`、`fx-audit-app-race`（`-race -count=20`）、`fx-wait-boot` 之后的 `fx-boot`（F1 的五个测试、`TestServesTheAPIDocumentPublicly` 六子格、`TestOnlyAPIResponsesAreNotStored`）、`fx-redocly-env`、`fx-gen-check`、`fx-gofmt`、`fx-lint-go-2`、`fx-gen-check-2`、`fx-make-scope`，e2e 变异各自的 `fx-wait-mut-*` 与 `fx-rebuild-*`，文档的六项 `fx-doc-links`、`fx-keywords`、`fx-design-lines`、`fx-v0-design-lines`、`fx-diff-check`、`fx-tables`（最终文本上是各自的 `-3`，没改的 v0 设计只一次）。`fx-lint-go` 的收据 `inputs_unchanged` 为假（它与 e2e 变异并行，变异正改着 `page.tsx`），不作证据，以 `fx-lint-go-2` 重跑（PR:389）。代码与测试的收据对提交的 5 个文件比过 sha256：`fx-redocly-env`、`fx-gen-check`、`fx-gofmt`、`fx-lint-go-2` 全同；`fx-writer-stop`、`fx-audit-app-race`、`fx-boot` 跑在改 Makefile 与 README 之前，三个 Go 文件相同。
3. **限定复审**：（主控回填：审查者、范围 `e43f7e17..<修复轮的末个提交>`、结论与发现、主控的处理。）
4. **终检与最终分支 CI**：（主控回填：`final.sh fin` 与 `cp1-quick.sh fin` 的 HEAD 与收据；最终分支 CI 的 run、作业、映像与占期限。）
5. **合并**：（P4 的 T1 回填。）
6. **main CI**：（P4 的 T1 回填。）
7. **归档**：（P4 的 T1 回填。）
