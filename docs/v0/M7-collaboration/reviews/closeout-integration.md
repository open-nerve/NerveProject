# M7 收尾：完成标准的证据与集成记录

> 收尾合同：[closeout spec](../specs/closeout.md)、[plan](../plans/closeout.md)，预检 [re-100](../../../reviews/re-100-M7收尾预检.md)。本页列出各阶段的合入、main CI 与归档（§1），[设计 §13](../M7-design.md#13-完成标准) 十四条各自的最终证据（§2），输入交接里条件为“M7 的评审 / review 写明”的各条写明在哪里（§3）与本阶段的预检（§4）。§13 只在收尾首次 `--no-ff` 的 main CI 全绿之后勾选，本页写成时（T3）一条都没有勾；首次集成（§5.1）之后由 T6 照 §2 在设计 §13 各条自己的那一行勾选并写明证据与范围；第二次 main CI、归档与清理的结果写在仓库外的集成收据（§5.2），不由被它验证的提交预报。
> 本页的数字与 SHA 取自收尾台账 `.superpowers/sdd/M7-closeout/` 的收据（git 排除，随 T6 归档）：`t3-merges`（main 上 M7 的合并与双父）、`t3-main-ci`（GitHub 的接口，只读，原件在台账 `ci-main/`）、`t3-archives` 与 `t3-archives-verify`（各归档的清单与只读的核验）、`t3-review-pointers`（§3 引的条款与结果的行），T1 的 `t1-*` 与 T2 的 `t2-*`；各阶段的细节以该阶段记录的集成一节为准。引 M8 的交接只按锚（`#M7-M8-nn`），不按行。

## 1. 各阶段的合入、main CI 与归档

`d5b5134e..d7f0a840`（M7 的起点——设计抬头写的 M6 完成之后 CI 的两项改动合入——到 P8 修复分支的 noff）的 main 上有 22 个合并，都是双父，first-parent 上没有非合并的提交（`t3-merges`）。main CI 一列是合入后的运行在 GitHub 接口上的结论与 attempt（`t3-main-ci`）；未过的运行照实列出，随后的修复写在同一行。归档根都在主目录的 `.superpowers/sdd/` 下（git 排除），括号里是清单 `manifest.json` 的 `head`，21 个都等于对应合并的第二个父（`t3-archives`），都以 `archive.py verify` 只读再核过、unknown 0（`t3-archives-verify`）；建档、核验与清理的收据见各阶段记录的集成一节。整分支审查写在各阶段记录里（M7 没有单独的整审报告），下表逐段写实际的节。

| 阶段 | main 上的 noff | 合入后的 main CI | 阶段记录 | 预检 / 整分支审查 | 归档根（清单的 head） |
|---|---|---|---|---|---|
| 设计与 P1a 的 spec、plan | `8d17eed7` | 44004492566 attempt 1 通过 | — | [re-81](../../../reviews/re-81-M7设计预检.md) / — | `M7-design-integration-20261117`（`5dceee16`） |
| P1a 关注接口与通知要用的事件 | `9a3a388a` | 44034770817 attempt 1 通过 | [P1a](P1a-subscriptions-events-review.md) | [re-82](../../../reviews/re-82-M7P1a预检.md) / 记录 §7 | `M7-P1a-integration-20261117`（`71b44377`） |
| P1b 通知模块的核心 | `1a23f6f8` | 44179902213 attempt 1 通过 | [P1b](P1b-notification-core-review.md) | [re-83](../../../reviews/re-83-M7P1b预检.md) / §9 | `M7-P1b-integration-20261118`（`9f148376`） |
| P1c 通知的接口与读 | `31f38580` | 44337846563 attempt 1 通过 | [P1c](P1c-notification-api-review.md) | [re-84](../../../reviews/re-84-M7P1c预检.md) / §9 | `M7-P1c-integration-20261118`（`b5e8d139`） |
| P2a 收集箱条目的生命周期 | `670399c4`；M5 测试竞态的根因修复 `057176e5` | 44439978269 未过：server (0) 失败于 M5 的 `TestLocalTransferDeadlines`（与 P2a 无关的测试竞态），e2e 跳过；`057176e5` 合入之后 44448217339 attempt 1 通过 | [P2a](P2a-intake-submit-triage-review.md) | [re-85](../../../reviews/re-85-M7P2a预检.md) / §9 | `M7-P2a-integration-20261119`（`51277005`）；`057176e5` 没有归档根——修复分支的原件随 worktree 删除而失去（[P2a 记录](P2a-intake-submit-triage-review.md) `:103`） |
| P2b 收集箱的列表、内容修改、删除与待处理数 | `f25cccad` | 44488525189 attempt 1 通过 | [P2b](P2b-intake-list-edit-delete-review.md) | [re-86](../../../reviews/re-86-M7P2b预检.md) / §9 | `M7-P2b-integration-20261119`（`29ee6361`） |
| P2c Triage 宿主的资产判定 | `7dfaa8a1` | 44647295601 attempt 1 通过 | [P2c](P2c-intake-assets-review.md) | [re-87](../../../reviews/re-87-M7P2c预检.md) / §9 | `M7-P2c-integration-20261120`（`612d77c9`） |
| 插入段：bootstrap 测试按名字的哈希分路 | `33a19ee1` | 44720865989 attempt 1 通过 | [分路记录](shard-hash-review.md) | — / 记录 §6 | `M7-shard-hash-20261120`（`aab77adb`） |
| 插入段：M4 泳道查询的计划翻转 | `2083c0b7` | 44724861021 attempt 1 通过 | [泳道记录](M4fix-swimlanes-plan-review.md) | [re-89](../../../reviews/re-89-M4泳道计划预检.md) / 记录 §5 | `M7-swimlanes-20261120`（`5075f234`） |
| P3a 工作区跨项目列表 | `17e0b1ac` | 44743168952 attempt 1 通过 | [P3a](P3a-workspace-list-review.md) | [re-88](../../../reviews/re-88-M7P3a预检.md) / §9 | `M7-P3a-integration-20261120`（`c5629ec7`） |
| P3b navigation 模块与视图 | `1168fd25` | 44820762025 attempt 1 通过 | [P3b](P3b-views-review.md) | [re-90](../../../reviews/re-90-M7P3b预检.md) / §9 | `M7-P3b-integration-20261121`（`ac121cce`） |
| P3c 收藏与三种归档事件 | `9d26b1c3` | 44947828240 attempt 1 通过 | [P3c](P3c-favorites-review.md) | [re-91](../../../reviews/re-91-M7P3c预检.md) / §9 | `M7-P3c-integration-20261122`（`d2511e56`） |
| P3d 最近访问 | `3d9293bd` | 44989539530 attempt 1 通过 | [P3d](P3d-recents-review.md) | [re-92](../../../reviews/re-92-M7P3d预检.md) / §9 | `M7-P3d-integration-20261122`（`abe2f209`） |
| P4 网页的通知与关注 | `89be91e5` | 45051719903 attempt 1 通过 | [P4](P4-web-notifications-review.md) | [re-93](../../../reviews/re-93-M7P4预检.md) / §9 | `M7-P4-integration-20261123`（`3280e48e`） |
| P5a 网页的收集箱：数据层、列表、详情与分诊 | `ab86965f` | 45197451256 attempt 1 通过 | [P5a](P5a-web-intake-review.md) | [re-94](../../../reviews/re-94-M7P5a预检.md) / §9 | `M7-P5a-integration-20261123`（`9983ed46`） |
| P5b 网页的收集箱：新建、文件与嵌入 | `47bd860b` | 45375109166 attempt 1 通过 | [P5b](P5b-web-intake-files-embed-review.md) | [re-95](../../../reviews/re-95-M7P5b预检.md) / §9 | `M7-P5b-integration-20261124`（`54889d42`） |
| P6a 网页的项目视图 | `6dead17d` | 45778376995 attempt 1 通过 | [P6a](P6a-web-project-views-review.md) | [re-96](../../../reviews/re-96-M7P6a预检.md) / §9 | `M7-P6a-integration-20261126`（`d7597112`） |
| P6b 网页的工作区视图、跨项目列表与工作区标签目录 | `c9f26bc2` | 46146403651 attempt 1 通过 | [P6b](P6b-web-workspace-views-review.md) | [re-97](../../../reviews/re-97-M7P6b预检.md) / §9 | `M7-P6b-integration-20261128`（`e83b0881`） |
| P7 网页的收藏与最近访问 | `a8cb2c80` | 46238411215：attempt 1 的 web 在 20 分钟期限被取消（慢 runner，e2e 跳过），只重跑失败的作业，attempt 2 通过 | [P7](P7-web-favorites-recents-review.md) | [re-98](../../../reviews/re-98-M7P7预检.md) / §9 | `M7-P7-integration-20261129`（`e9c0a7cb`） |
| P8 收官证据 | `7b57d581`；修复分支的 noff `d7f0a840` | 46294025580 两个 attempt 都未过：attempt 1 的 web 在 20 分钟期限被取消（e2e 跳过），只重跑失败的作业，attempt 2 的 e2e (1) 失败于 H17 (page)；负责人 2026-11-30 的两项决定之后修复分支（期限 25 分钟、h17ci、triageflake）合入，46406483846 attempt 1 通过 | [P8](P8-closeout-evidence-review.md)（§9.6、§9.7） | [re-99](../../../reviews/re-99-M7P8预检.md) / §9.1（限定复审 §9.3） | `M7-P8-integration-20261130`（`586a25b1`）、`M7-P8-cifix-20261130`（`38b583d4`） |

P8 与修复分支的两份归档在清理之后由收尾的 T1 以 `archive.py verify` 再核（`t1-p8-archive-verify`：5802 个文件、1,022,772,748 字节、7161 个成员、unknown 0；`t1-cifix-archive-verify`：620、370,093,210、927、0），数与各自 `cleanup.log` 的末行相同（[P8 阶段记录 §9.7](P8-closeout-evidence-review.md#97-最终分支-ci合并main-ci修复分支与归档)）。

## 2. 设计 §13 十四条的证据

[P8 阶段记录 §4.3](P8-closeout-evidence-review.md#43-设计-13-的对照) 把十四条对到了 P8 的收据（`P8-closeout-evidence-review.md:198-217`）；下表在那份对照之上补齐 P8 合入之后的事实（最终分支 CI、两次 main CI、修复分支，[§9.6](P8-closeout-evidence-review.md#96-合入之后的-main-ci-与修复分支)、[§9.7](P8-closeout-evidence-review.md#97-最终分支-ci合并main-ci修复分支与归档)）与收尾的再核（`t1-*`、`t2-*`、`t3-*`）。“范围”一列写明第 8、9、10 条只对本领域（通知、收集箱、视图、收藏、最近访问）成立的部分与别的条件。首次集成的 main CI 全绿之后（§5.1），设计 §13 照本表在各条自己的那一行勾选（T6；第 13、14 条行末写明由集成收据签结）。

| # | §13 的一条（`M7-design.md`） | 最终证据 | 范围 |
|---|---|---|---|
| 1 | `:319` H1–H21 每条有与失败路径相区分的接口、数据库与页面证据 | [P8 §4.2](P8-closeout-evidence-review.md#42-h1h21) 的 H1–H21 表：Go 的全量 `t8-go-v-shard0`、`-shard1` 与逐例表 `t9-go-v-cases`（顶层 3132 个、0 FAIL），`t8-matrix`，七项规模，页面 `cp1-build-e2e`（594 过）、`cp1-m7-pages`、`-webkit`；各 H 落地时的 RED、GREEN 与变异在 §1 的各阶段记录。P8 之后修复分支只改了 H17 (page) 的故事与夹具、分诊单测的夹具（`t2-handoff-claims` 的末段），合进 main 的最终代码上 main CI 46406483846 五个作业全绿 | H18、H19、H21 的页面一侧照 P8 spec §2.9 写明证据所在 |
| 2 | `:320` 通知的触发、收件人、复核、类型、快照与另一端；状态、列表、未读与全部已读 | §4.2 的 H2–H7 行；通知的规模与写入基准 `t8-fanout-scale`、`t8-auto-archive-scale`、`t8-backlog-scale`、`t8-patch-benchmark`（[P8 §4.1](P8-closeout-evidence-review.md#41-最终矩阵)） | 相关的产品取舍截至收尾负责人未定：未读点不在窗口聚焦时更新、既归档又暂缓的通知（P8 §4.6 B.1 第 1、2 件，[M7-M8-24](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-24)），已归档项目的工作项在通知浮层里的状态（B.1 第 3 件，[M7-M8-26](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-26)）；都是已合入的合同之上的取舍，不挡本条 |
| 3 | `:321` 收集箱的提交、迁移规则、接受、动态、删除；条目作为工作项的读写边界 | §4.2 的 H8–H11 行；收集箱条目由 `issue.delete_rows` 删（`t8-delete-scale`、T5 的变异 `t5-mut-issue-steps-no-intake`）；分诊单测在 11-30 的失败是测试数据的日期到期，修复分支修了夹具、产品不改（`0e03b1b2`，P8 §9.6） | — |
| 4 | `:322` 视图与工作区跨项目列表走同一列表引擎，Go 与前端同 fixture；规模测试通过 | H12–H14 行；`api/testdata/issue-order.json` 的四个读者（`t9-greps`）：Go 的 `TestIssueOrderSamples`、`TestFlatIssueListOrders`、`TestIssueListAllOrders` 在 `t9-go-v-cases`，网页的 `core/lib/issue-order.test.ts` 在 `make test-web`；`t8-list-scale` 过（十项目·标签名排序 1.58 倍，负责人 2026-11-20 接受 1.61 倍、交 [M7-M8-10](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-10)） | — |
| 5 | `:323` 收藏的校验、文件夹、连带；最近访问的记录、上限、排序、过滤 | H15–H17 行；H17 (page) 在 main CI 46294025580 attempt 2 的失败查明是 Playwright 1.63 与 Chromium 153 在慢渲染下不报告 Ctrl/⌘ 打开的后台标签页（点击没有丢、产品照 P7 spec 2.9），修复分支让故事看页面自己的信号（`6f26acd8`），46400611228、46406483846 的 e2e 都过（P8 §9.6、§9.7） | 已归档项目的工作项在首页“最近”里没有状态，截至收尾负责人未定（B.1 第 3 件，[M7-M8-26](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-26)） |
| 6 | `:324` 权限矩阵与开关、访客与只看自己、私有项目、撤权；没有 Plane 的默认 PUT 与不鉴权的新建 | `t8-matrix`（3703 格与覆盖守卫 `TestThePermissionMatrixCoversEveryOperation`）、§4.2 的 H19 与 T6 的结论（访客的五个写都是 403，三个要杀的变异都被杀）；契约里没有 `put:` 操作（P8 的 `t9-greps`；收尾在 T1 的提交上以同一正则再核，`t2-handoff-claims`），合同之外的方法答 404 problem（`TestUnknownAPIRequestsStillAnswerProblem404`） | — |
| 7 | `:325` 删除图延伸、事件与清理任务、60 天有界清理，`TestPurgeScale` 与删除规模测试在 M7 代码上重跑 | H18 行；`t8-purge-scale`（夹具含 M7 的五张表）、`t8-delete-scale`（T5 扩过：M7 的五类数据与 `notification.delete_rows`、`navigation.delete_rows`）；五张表每条指向 `users` 与工作项的外键的去向见 [M2 → M7 交接](../handoffs/M2-closeout.md)第 5 节 | — |
| 8 | `:326` 前端只调 `/api/v0`，类型来自 OpenAPI，stores 按会话分代，旧 service、类型、地址删除并有关键词规则守着 | 关键词 `old-notification-urls`、`old-intake-urls`、`old-view-urls`、`old-favorite-urls` 连同其余规则在 phase `M7/closeout` 下无命中（`t1-keywords`：82 条、3 个例外）；H20 (page) 的故事核页面只问 nerve 的接口；类型来自 `@nerve/api-client`（[M1/P3 交接](../handoffs/M1-P3-trim-platform.md)的 `TFavoriteEntityType` 换成生成的 `FavoriteKind`；收尾再核旧类型没有，`t2-handoff-claims`）；按会话分代见 [M2 → M7 交接](../handoffs/M2-closeout.md)第 2 节（三处模块级单例消失、M7 的 SWR 键带 `loginId`；同一收据再核只剩 M7 之外的 `TimezoneService`）与 [M6 → M7 交接](../handoffs/M6-closeout.md#M6-M7-04)的 M6-M7-04（视图的 store 与读只调 `/api/v0`、按会话分代） | 本领域成立。别的领域的旧服务——Webhook 设置、接口调用日志——属 M8（[前端改动清单](../../frontend-changes.md) 3.1 的 M8 一行） |
| 9 | `:327` 交接中的键盘、弹窗、下拉框、地址、复制逐项在浏览器核对；本领域死成员与改到文件的告警为零，清一类规则 | 浏览器核对：[M3 交接](../handoffs/M3-closeout.md)第 3 节的逐项表在 [P8 §4.4](P8-closeout-evidence-review.md#44-m3-交接-3-的逐项表)（三引擎的 (page) 故事与 F-25 的 `e2e/acceptance/` 核对），M2 交接第 3、6 节见本页 §3；死成员：`t1-dead-before`、`t7-dead-after` 与 [P8 §4.5 的读者表](P8-closeout-evidence-review.md#45-死成员的读者表)；告警：M7 全期改动的 696 个 `.ts`/`.tsx` oxlint 0、12 个包的上限等于实际（`t7-oxlint-m7`），之后改到的 9 个各有提交后的 lint 收据（`t2-lint-coverage`；最终代码 `38b583d4` 上 `cifix-g3-lint-web`）；清一类是 P4 的 `no-empty-pattern` | 本领域。死成员为零指没有真死成员：`--rows M7` 的 115 行都有读者或去处——测试与替身 106 行（读者是测试本身）、`as const` 的误报 2 行、M4 共用的 `view-props.ts` 7 行（没有读者，路径含 view 被归到 M7，转 [M8-06](../../M8-open-release/handoffs/M4-closeout.md#M8-06)）；焦点轮廓是否被 `overflow-hidden` 裁掉转 [M7-M8-15](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-15)；全应用的最后核验转 [M7-M8-22](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-22) |
| 10 | `:328` `copy-hook` 的 M7 例外删除，`getTabIndex`、`projectMemberIds` 全套删除；差异清单与前端改动清单同步 | `K` 的 3 个例外（`billing`、`brand` 的 `until: "M9"`，`copy-hook` 的 `until: "M8/closeout"`）没有 M7 的：`copy-hook` 的 4 个 `M7/closeout` 例外在 P5a、P6a、P6b 删去（`t1-keywords`、`t2-handoff-claims`）；`getTabIndex` 一族（P6a `5a58db86`）与 `projectMemberIds` 的 store 成员（P6a）删去，P8 的 `t7-tabindex-gone`、`t7-member-ids-gone` 与收尾在 T1 的提交上的再核（`t2-handoff-claims`）；[差异清单](../../plane-diff.md)与[前端改动清单](../../frontend-changes.md)（P8 的 T10 `2f87b152`；收尾的 T1 改 `FC:206`、`:331`、`:384`） | 余下的 `projectMemberIds` 是 `sub-issues/title-actions.tsx:45` 的局部变量（`getProjectMemberIds(projectId, false)` 的结果），不是成员 store 的 getter；`copy-hook` 余下的一条是 M8 的 Webhook 页面（`web-hooks/form/secret-key.tsx`） |
| 11 | `:329` 所有输入交接 closed；M8 收到 M7-closeout，M5-04/M6-M7-08、M6-M7-09 原文未丢 | 收尾的 T2（`05b11284`）：八份 `status: closed`，各有“关闭（M7/closeout）”一段，每个带条件的节都有 M7 的结论（`t2-open-clauses-r2`），改动只有第 2 行与文末的追加（`t2-diff-shape`）；[M8 的 M7-closeout](../../M8-open-release/handoffs/M7-closeout.md) 27 条、120 个来源各恰一个验收、0 游离（`t1-acceptance-count`；P8 时 118，修复分支给 M7-M8-20、-07 各加一条），保持 open；M5-04/M6-M7-08、M6-M7-09 的原文在 [M7-M8-03](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-03)、[M7-M8-04](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-04)，逐字节相同（`t2-verbatim-08`、`-09`；T4 改 M8 交接之后再跑） | M8 交接保持 open、不改称已实现 |
| 12 | `:330` 最终本地七项、deep-review 与修复复审、精确分支 / main CI 通过；历史失败诚实保留 | 本机：P8 的检查点 1（`final.sh cp1` @ `c79a6233`）与终检 `fin`（@ `82f0ca2a`，24 个收据全 0，P8 §9.4）；合进 main 的最终代码 `38b583d4` 上的本机七项是修复分支的 `cifix-g3`——六项 0，build+e2e 593 过 1 败（F11 (page)，M6-M8-07 的签名），只重跑该文件 `cifix-g3-f11` 过；其中 test-web 是 turbo 的缓存重放，网页单测的实跑是 triageflake 的 `tf-test-web` 与分支 CI 46400611228 的 Unit 831 秒（`t1-cifix-gates`）。审查：P8 的整分支审查、修复轮与限定复审（都是修正后可合并，P8 §9.1–§9.3），各段的整审见 §1。CI：P8 的最终分支 CI 46290506827 attempt 1 全绿；P8 自己的 noff 的 main CI 46294025580 两个 attempt 都没过；修复分支的分支 CI 46400611228 与合入后的 main CI 46406483846 attempt 1 全绿（`t1-p8-ci-jobs`，P8 §9.7） | 历史失败照实留着：P8 的 `t8-repeat-c12-firefox`（c12ff）、分支 CI 46276683145 的 web 期限与 H13 (page)（h13ci，P8 §9.5）、main CI 46294025580 的 web 期限与 H17 (page)、修复分支的分支 CI 46394460959（triageflake）、本机 `cifix-g2` 的 M6-M8-05 与作废的 `cifix-g`（P8 §9.7）；收尾的首次与第二次 main CI 另记（§5） |
| 13 | `:331` 全阶段与收尾 noff 合入，完成标记第二次 noff 后 main 全绿，总体 §9.4 标完成 | §1 的 22 个 noff（都是双父，`t3-merges`）；收尾的首次与第二次 noff、总体 §9.4 在 T5、T6（§5） | 第二次 main CI 由集成收据签结 |
| 14 | `:332` 原始证据完整归档并核验，分支与 worktree 正常清理、未知文件为零 | §1 的 21 个归档根（`t3-archives`：清单的 head 都等于对应合并的第二个父；`t3-archives-verify`：都 unknown 0）与各阶段记录集成一节的核验与清理；P8 与修复分支的两份在清理之后以 `t1-p8-archive-verify`、`t1-cifix-archive-verify` 再核；收尾的归档、清理与再核在 T6 | `057176e5`（P2a 合入后 main CI 暴露的 M5 测试竞态的修复分支）的原件随 worktree 删除而失去、没有归档根（[P2a 记录](P2a-intake-submit-triage-review.md) `:103`），其余 21 个归档根 unknown 0；收尾的归档与清理由集成收据签结（§5） |

## 3. 输入交接里条件为“评审 / review 写明”的各条

六处关闭条件写的是“写进 / 写明在 M7 的评审（review）”。各项的处理结果散在各阶段的处理结果里，下表只指出写明它们的地方，不重抄（`t3-review-pointers` 打出条款与结果的行）。

| 条款（交接与行） | 各段的处理结果 | 写明它的地方 |
|---|---|---|
| [M1 → M7](../handoffs/M1-closeout.md) `:22` 死成员与死 prop：每一行已消失，或写进 review（文件、名称、谁在读或传它） | P4、P5a、P7（`:24-28`），P8 补记的 P5b、P6a、P6b（`:30-33`），P8 的结果（`:35-39`） | [P8 §4.5 的读者表](P8-closeout-evidence-review.md#45-死成员的读者表)：`--rows M7` 的 115 行按类写读者，7 行转 [M8-06](../../M8-open-release/handoffs/M4-closeout.md#M8-06) |
| M1 `:47` oxlint：review 写明改到的文件的警告数（0）、清掉的规则与各包上限的变化 | P4、P5a、P7（`:49-53`），P8 补记的三段（`:55-58`），P8 的结果（`:60`） | 同一交接 `:60` 与 P8 的 `t7-oxlint-m7`（[P8 阶段记录](P8-closeout-evidence-review.md) §2 的 A8）；之后改到的 9 个文件见收尾的 `t2-lint-coverage` |
| [M2 → M7](../handoffs/M2-closeout.md) `:48` 下拉框：M7 的 review 逐项写明列表在按钮旁、调用方在浏览器中核对过 | P4（`:50`）、P5a（`:52`）、P6a（`:54`）、P6b（`:56`，“这一条关闭”） | 各段的处理结果与它们指的故事：H20 (page) 的暂缓弹窗的时间列表（`h20-notification-pages.spec.ts`）、视图页的布局切换与切换器（`h20-view-pages.spec.ts:52-69`、`:331-348`）、工作区视图页的切换器（`h20-workspace-view-pages.spec.ts:60-72`）；`intake-state` 下拉框与 `Dropdown` 已在 M3/P8b、M4/P16 删去，按不适用关闭 |
| M2 `:90` CSP：M7 的 review 写明收集箱或视图是否嵌入 iframe | P4（`:92`）、P5a（`:94`）、P6a（`:96`）、P6b（`:98`） | [P4](P4-web-notifications-review.md) §8、[P5a](P5a-web-intake-review.md) §8、[P6a](P6a-web-project-views-review.md) §8、[P6b](P6b-web-workspace-views-review.md) §3 的 T11：都不嵌，CSP 不改；收尾在 T1 的提交上再核 `git grep -i iframe` 为空（`t2-handoff-claims`） |
| [M3 → M7](../handoffs/M3-closeout.md) `:54` 第 2 节：17 行死成员在 M7 的评审中有结论 | P4（`:44`）：文件随 T5 删除 | [P4](P4-web-notifications-review.md) §5（T2 的基线与 T15 的终表整份比对） |
| M3 `:100` 第 3 节：M7 的评审写明上面每一项的浏览器核对 | P4–P7 各段（`:60-99`），P8 的结果（`:102`） | [P8 §4.4 的逐项表](P8-closeout-evidence-review.md#44-m3-交接-3-的逐项表)，不在此重抄：窄屏的筛选按钮由 F-25 的 `e2e/acceptance/` 核对关闭，焦点轮廓转 [M7-M8-15](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-15) |

## 4. 预检

一次 fresh 只读预检（`fable`），结论修正后通过：严重 0、重要 4（I1 M8 交接的来源数是 120 而不是 118；I2 `cifix-g` 的去向修复分支的台账记了；I3 设计 §13 第 13、14 条照 M6 勾选并注由集成收据签结；I4 `FC:384` 的“P8 收官进行中”没有人改）、次要 15、观察 7，都只涉及文档与台账，主控全部采纳、改入收尾的 spec 与 plan（`262820bc`），没有须改产品代码或测试的事，也没有新的须负责人决定的事。落点：I1 → T1 的基线 `t1-acceptance-count` 与本页 §2 第 11 条；I2 → [P8 阶段记录 §9.7](P8-closeout-evidence-review.md#97-最终分支-ci合并main-ci修复分支与归档) 的 `cifix-g` 一段；I3 → T6 的勾选；I4 → T1 改 `FC:384`、T6 再改；次要与观察的落点见 [re-100](../../../reviews/re-100-M7收尾预检.md) §2 的“处理”一列。

## 5. 集成

### 5.1 首次集成

（由 T6 写：分支 CI、noff 的双父与树、main CI 的作业与秒数。）

### 5.2 第二次集成、归档与清理

第二次 main CI、收尾的全量归档与正常清理发生在被它们验证的提交之后，结果写在仓库外的集成收据：主目录的 `.superpowers/sdd/M7-closeout-integration-<日期>/`（git 排除），与归档的 payload 并列而不在其中。第二次 main CI、归档与清理由它签结：设计 §13 的第 13、14 条与[收尾合同 §4](../specs/closeout.md#4-验收标准) 的最后两项以这份收据为准；[M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11) 要的“25 分钟之下连续三次 main CI”的第三个 web 数也在其中，由 M8 的第一个阶段回填进那一条。
