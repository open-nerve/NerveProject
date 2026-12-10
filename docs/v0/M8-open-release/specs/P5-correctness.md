# M8 / P5：正确性、安全与负责人的取舍

> 状态：起草（2026-12-10），待预检。基线 main `8308569d`（`8308569d171e043eec91d1e7a3282aaba2399387`，P4 的合并，父 `7ca1fae2`、`f939de55`），main CI 48473953391 attempt 1 七个作业全绿（server 672 / 651 / 622 秒，bootstrap 311.485 / 600.455 / 563.318；web 477 / 505；e2e 857 / 1209，都在映像 20261129.29.1）。设计见 [M8 设计](../M8-design.md) §2 的 K18（`:49`）、§9（`:362-378`）、§12 的 P5 一行（`:457`）、§14（`:524`；起草时改为“进行中”）、§15 D（`:599-613`，三件都选推荐）与 §15 C4（`:594`），附录 A 去处为 P5 的 17 行（`:668`、`:669`、`:721`、`:725`、`:742`、`:758`、`:760`、`:768`、`:770`、`:771`）；交来的是 [M3 收尾交接](../handoffs/M3-closeout.md) §2 的两条（`:33-34`）、[M6 收尾交接](../handoffs/M6-closeout.md) 的 M6-M8-14（`:318-332`）与 -18（`:393-399`）、[M7 收尾交接](../handoffs/M7-closeout.md) 的 M7-M8-07.4（`:153-154`）、-17.2（`:308`）、-19（`:326-333`）、-24（`:380-389`）、-26（`:422-438`）、-27（`:440-445`），与 P4 交来的 T1（[P4 阶段记录](../reviews/P4-web-pages-review.md) §7 第 3 条、§9 的末句，`A/review-limited.md`，`A/progress.md` 末三十行）。设计的内联修订（起草，§3 R1）：`D:457` 加本 spec 与 plan 的链接、`asset` 的“内容”一句照实；`D:524` 的进度行；`D:609` 的“网页不用改”照实（只对浮层成立）——都是行内改，`D` 仍 771 行。起草的核对（读码、读测试、读档案）记在台账 `PR` 的“起草”一节，起草的收据以 `draft-` 开头。

缩写：`D` = M8 设计；`V` = 总体设计 `docs/v0/v0-design.md`（§7.7 在 `:637-657`）；`WEB` = `web/apps/web`；`C` = `WEB/core`；`PKG` = `web/packages`；`SV` = `server/internal`；`BS` = `SV/bootstrap`；`API` = `api/modules`；`E` = `e2e`；`L` = 本段台账 `.superpowers/sdd/M8-P5-correctness/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P5-correctness-review.md`（T1 建）；`SR4` = P4 阶段记录；`A` = P4 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P4-integration-20261210/payload/worktree/.superpowers/sdd/M8-P4-web-pages/`；`H3`、`H6`、`H7` = M3、M6、M7 的收尾交接；`RR` = react-router 8.3.0 的 `dist/development/lib/`（主目录的 `node_modules/.pnpm/react-router@8.3.0_…/node_modules/react-router/`）。“锁序”= 一个写拿锁的次序与强度；“迟到的回答”= 用户已改了地址或输入之后才到的回答。

## 1. 目标与边界

P5 是 M8 的第十个实现段（`D:457`）。它把 K18（`D:49`）做全：自动归档越过失败的项目、表外的分组不让版式抛错、邮箱一种规则、退出之后不跟随别人的 `next_path`、自动保存的两种竞态、§15 D 的三件；`planning`、`asset` 的每个写各有锁序测试；另做 P4 交来的回填与限定复审的余项，和 P4 交给本段自己的一件——数据路由下导航在途时页面自己的 replace 打断用户的导航（与 M7-M8-19 同族：迟到的回答不盖用户此刻的地址或输入，一起设计，§2.11、§2.12）。

| 设计的条目（`D:457`）与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P4 交来，必做）回填、C4 的决定、phase | `SR4` §9.3–9.5、F3；P4 spec 与 plan 照实；`D:523`、§15 C4 一句；`H7` 11.5 关闭；phase `M8/P5`；`SR` 骨架 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| （P4 交来，必做）限定复审的 F2、O1 | 两句说明；删除之后“在不在它的页上”照路由的匹配（大小写、尾斜杠） | §2.2 / T2 | RED/GREEN、变异 |
| 基线 | 默认套件 619、web 的测试文件数、bootstrap 的测试名单与分路、本机三路、余量的底 | §2.3 / T3 | 台账；检查点 0 |
| M7-M8-07.4 | `planning` 16 个写、`asset` 4 个写逐个对到锁序测试；两个目录驱动的锁序测试；排除与目录一一对应 | §2.4 / T4 | 组合测试、变异 |
| M6-18 | 三个周期任务共用的逐项目提交、越过失败、错误有上限 | §2.5 / T5 | 单测、变异 |
| M3-08 | 邮箱一种规则 P（服务端与网页同一个谓词，Unicode 域名只以 `xn--` 来），一份向量钉住两边 | §2.6 / T6 | 单测、组合、K18 |
| §15 D2（M7-M8-24.3） | `archived=true` 也列暂缓中的；两者同真 422；网页的客户端过滤同改 | §2.7 / T7 | 单测、组合、K18 |
| §15 D3 的服务端（M7-M8-26.1–.4） | `listStates` 对已归档项目的成员照列；M3 设计与差异清单 | §2.8 / T8 | 权限矩阵、组合、p6 |
| §15 D3 的网页、M7-M8-27.1、-17.2 | 状态 store 回落的守护；两份取新的；浮层的格；首页“最近”的行读已归档项目的状态 | §2.9 / T9 | 单测、K18 |
| §15 D1（M7-M8-24.1、.2） | `useSessionSWR` 的 `revalidateOnFocus: true` 只给两类计数（类型与运行时两层）；`V` §7.7 一句 | §2.10 / T10 | 单测、H7 (page) 翻转、K18 |
| （P4 交来）数据路由在途的导航 | 守卫读路由此刻的状态（在途即不动）、路由每变一次再判；先以数据路由的确定性格实证每一种情形 | §2.11 / T11 | 确定性的 RED/GREEN、变异 |
| M7-M8-19.1–.3 | 迁移不是用户的输入；两笔在途时改回不丢；调用方都经 `IssueWrites` 的队列（普查） | §2.12 / T12 | hook 与 store 一起渲染的格、变异 |
| M6-14、M3-09 | `?.` 与删去断言；自己的退出不带 `next_path` | §2.13 / T13 | 单测、K18 |
| K18 的故事 | 接口与页面两版（`E/stories/*/k18-*.spec.ts`），进 `m8-pages` 三个引擎 | §2.14 / T14 | 数据库断言、变异 |
| 文档、检查点 1 | README、前端改动清单、差异清单、17 行的处理结果、`SR` §1–§8 | §2.15 / T15 | 检查点 1 与分支 CI 2 |

交接行（17 行，`D:457`）：M3-08、M3-09（`H3:33-34`）；M6-14、M6-18（`H6`）；M7-M8-07.4、-17.2、-19.1、-19.2、-19.3、-24.1、-24.2、-24.3、-26.1、-26.2、-26.3、-26.4、-27.1（`H7`）。每行的现状、改法、验收的层与变异在 §2 的各节；处理结果由 T15 写进三份交接，全部关闭（-17.2 若主控撤掉 §2.9 第 2 项，写理由关闭）。

**P5 之后 main 的样子**：`planning` 与 `asset` 的每个写都在一个目录驱动的锁序测试里，`writesOnAProject` 排除的三个标签各对一个目录，新加的写没有一行即失败；三个周期任务（冻结、自动归档、截断描述版本）经 `shared.EachProject` 逐项目提交、越过失败的项目、错误至多五条；服务端与网页以同一个邮箱谓词 P 判（整个地址可打印的 ASCII，国际化域名只以 `xn--` 来），一份 `api/testdata/email-address.json` 钉住两边；`archived=true` 列全部已归档的通知（暂缓与否），`snoozed` 只管未归档的，两者同真 422；`listStates` 对已归档项目的有效成员照列；状态 store 的回落照标签 store 只给已加入且未归档的项目，两个 store 在两份都有时显示 nerve 最后回答的那一份；通知页浮层与首页“最近”的行对已归档项目的工作项画状态名；`useSessionSWR` 只对未读数与收集箱待处理数两个名字许 `revalidateOnFocus: true`（类型与运行时两层），`V` §7.7 写明全部允许的选项；收集箱的选第一行与 `leave`、Webhook 删除之后的回列表都只在路由此刻停在页面画出的地址、没有导航在途时才动地址，路由每变一次再判；自动保存不把编辑器的迁移当作用户的输入挂起，两笔在途时改回第一笔不丢；表外的分组不抛错；自己的退出落在 `/`、不带 `next_path`；`tools/keywords.json` 的 phase 是 `M8/P5`；默认 e2e 约 627 条（T14 定实数），`m8-pages` 在三个引擎里跑 K10、K11、K12、K18 的页面故事。

**P5 不做**：CI 的预算、期限与作业结构（e2e 维持 C4，负责人 2026-12-10）；新依赖；迁移；别处同族的“回答之后导航”（`PR` 起草一节的 21 处：4 处 replace、17 处以挂载或 `followInSession` 守着的 push，以挂载、会话或范围守着，§5 交 v0 之后）；别的标签页看到的退出、续期被拒与停用之后的 `next_path`（M2 设计有意的“回到原处”，§3 R9）；状态的写在已归档项目上的服务端的拒（不在 D3 的 i 里，§3 R6）；`trim_versions` 之外别的周期任务（起草普查只见三处同形）；自动保存在别的重挂（非迁移的用户输入）之后的页头状态（§5）。

## 2. 交付合同

### 2.1 P4 的回填、C4 的决定、phase 与本段阶段记录的骨架（T1，只改文档，可派实现代理）

原件：`A/progress.md` 末三十行（“SR 的回填”到“main CI（主控）……归档”），`A/review-limited.md`（可合并，0/0/3/1），`A/fin-*-receipt.json`（22 张）与 `fin-test-shard0/1/2.log`、`fin-build-e2e.log`，`A/ci-fin`（红）、`ci-fin2`、`ci-main` 的 `summary.txt` 与 `jobs.json`，归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读）；与本节或 `PR` 的起草核对不符，以原件为准、写台账。起草时核过的值：22 张 `fin-*` 收据；终检 bootstrap 286.778 / 459.019 / 530.163 秒，`fin-build-e2e` 619 passed（4.7 分）；最终分支 CI 第一次 48461827367 @ `60c41699`（`60c41699c76fcf1c61feffdf6f27b22ec939023f`）e2e (1) failure 1086 秒、别的六个作业绿；`41d18a6b`（`41d18a6b02e87b6f0d0a694acc7e839c9d4c6b17`）、`f939de55`（`f939de55ec0232570e6add6a1413ce56dceb35b2`）之后第二次 48470089973 全绿；合并 `8308569d`（父 `7ca1fae2`、`f939de55`），main CI 48473953391 全绿（数见抬头；e2e (2) 1209 秒 = 35 分钟的 57.6%，P4 最慢）；五次都在映像 20261129.29.1；归档 `.superpowers/sdd/M8-P4-integration-20261210`（主控记的 3824 个文件，`archive.py verify` 由 T1 重跑）。

1. **`SR4` §9.3 限定复审**：Opus，只读，`77c6bbf8..60c41699`（7 个提交）；修复都接受、可进终检；0 Critical、0 Important、3 Minor 与 1 观察（`A/review-limited.md`）；主控的处理：都交 P5——F1 进本 spec §2.11（`useNavigation` 回到 idle 盖不住“只差画面”的 POP → POP），F2、O1 由 T2 做，F3 由本节第 4 项做。
2. **`SR4` §9.4 终检与最终分支 CI**：`final.sh fin` @ `60c41699` 九项门禁与 `m8-pages` 三个引擎、`extra-pages.sh fin 77c6bbf8`（收集箱 `h8`–`h11`、`h20` 三个引擎；T11 的五个故事自检查点 1 未改、不跑）、`cp1-quick.sh fin` 九项，22 张收据都 exit 0；最终分支 CI 第一次 **红**——e2e (1) 的 H20 (page) 收集箱键盘一条（`h20-intake-keys-pages.spec.ts:205`，`:227` 的 `sentHeld` 等 `POST …/triage` 5 秒未发）：接受弹窗的描述编辑器还没挂上就点了“Add to project”，`form-submission.ts:139` 的守卫拒绝保存（M7/P5a 的故事，P1b §7 第 6 条同族，不是 P4 的产品回归）→ 根因修 `41d18a6b`（`E/fixtures/intake-pages.ts` 的 `descriptionReady`，四个收集箱故事在提交之前等编辑器）、`f939de55`（`g15-module-list-page.spec.ts` 404 行先拆出 `g15-module-list-writes-page.spec.ts`，再在 Keep 的编辑弹窗点 Update 之前等）；`60c41699` 之后只改了 `e2e/`，受影响的故事三个引擎重跑、以最终分支 CI 为核（主控的 Ruling）→ 第二次全绿（web 663 / 617 秒，server 688 / 829 / 751，e2e 859 / 931）。
3. **`SR4` §9.5 合并、main CI 与归档**：`8308569d`；main CI 48473953391 全绿；归档（文件数照 `archive.py verify`）。`SR4` §5 的作业表加三行（最终分支 CI 第一次（红）、第二次、main），照 `A/ci-fin`、`ci-fin2`、`ci-main` 的 `summary.txt`，格式同表里已有的行；“占期限”各补一句。另记 `A/extra-pages.sh:24` 只按路径列 `g15-module-list-page`（拆出的新文件不在内），P5 的 `L/extra-pages.sh` 不列规划的页（本段不改规划的页面）。
4. **F3**：`SR4` §9.2 末段的“`fx-test-web`（677 个文件 7416 条 = 7411 + 5）”改为“`fx-test-web` exit 0（677 个文件、7416 条 = 7411 + 5 是实现者看到的，没有收据：`fx-test-web.log` 只有 turbo 的汇总，`A/progress.md:467`）”。
5. **负责人 2026-12-10 对 e2e 余量的决定**：维持 C4（在线装浏览器的系统依赖；环境原因的超时只重跑一次；不改作业结构与期限）——`D:594` 的 C4 一条末尾行内加一句“负责人 2026-12-10 在 P4 之后重问时维持（P4 spec §7 第 1 条的 (e)，证据在 P4 阶段记录 §6）”；`SR4` §9 末加一段；`H7` 的 M7-M8-11.5（`:241` 那一段之后）加“处理结果（M8/P5，负责人 2026-12-10）”：维持 C4，11.5 关闭。
6. **P4 spec 与 plan 照实**：spec §2.10（`:176`）末加一句“最终分支 CI 查出的同族五处另补（`41d18a6b`、`f939de55`，`SR4` §9.4）”；§2.12 的 `e2e-scope` 一句（`:192`）的“10 行”改为“16 行（编辑器等待的补加 `E/fixtures/intake-pages.ts` 与四个收集箱故事的 `M`、`g15-module-list-writes-page.spec.ts` 的 `A`）”；回归表（`:230-232` 之后）加一行“`E/fixtures/intake-pages.ts` 的 `descriptionReady` 与四个收集箱故事；`g15-module-list-page.spec.ts` 拆出 `g15-module-list-writes-page.spec.ts`（最终分支 CI 红之后主控的 Ruling，断言不改）”；状态行写“已完成”（合并、main CI、Task 数），§4 的 A1–A11 勾上、各带出处（`SR4` 的节）；plan 抬头写已完成（步骤不勾）。行内改与表里加一行，行数的增减照实记台账。
7. **完成的标记**：`D:523`（§14 的 P4 一行）改“已完成（2026-12-10）”：合并 `8308569d`、main CI 48473953391 全绿；最终分支 CI 第一次红在 M7 的 H20 (page)（编辑器还没挂上，不是 P4 的产品回归），`41d18a6b`、`f939de55` 之后第二次全绿；12 个 Task、主控的两个提交（`aac2f578`、`bd0fdade`）与编辑器等待的两个提交；默认套件 611 → 619；负责人维持 C4；限定复审交来的由 P5 的 T1、T2 做。行内改。
8. **phase**：`tools/keywords.json:2` 的 `"phase": "M8/P4"` 改 `"M8/P5"`（`D:444`）。
9. **`SR` 骨架**：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（4.1 P4 交来的、4.2 基线、4.3 锁序、4.4 逐项目提交、4.5 邮箱、4.6 通知的已归档、4.7 已归档项目的状态与两个 store、4.8 聚焦重取、4.9 导航与自动保存、4.10 M6-14 与 M3-09、4.11 e2e、4.12 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P6–P8 与收尾、§8 文档、§9 审查与集成。
- 台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P5-correctness/bin`）、`t1-default-list`（619）、`t1-p4-verify`（`archive.py verify` P4 的归档）、`t1-p4-numbers`（台账脚本 `L/t1-p4-numbers.py`：上面各数由原件重算）。

### 2.2 限定复审的 F2 与 O1（T2，P4 交来，必做）

1. **F2 两句说明**（只改注释）：`C/components/inbox/landing.ts:46-47` 的 “One still pending (a lazy module, a loader) is in neither” 改为 “A push or replace still pending (a link, a row's press, a tab, ↑ or ↓, to a route whose loader or lazy module is not in yet) is in neither; a pending Back is in the window already”；`C/components/web-hooks/delete-webhook-modal.tsx:36-38` 的 “Not while a link of his is still pending …” 改为 “That fails while a link of his is still pending (a route's loader or lazy module): the window is still the webhook's page, and the replace cancels his navigation (M8 P5 spec §2.11)”。T11 换守卫时这两段说明随之改实，这里只先把错的一句改对。
2. **O1：删除之后“在不在它的页上”照路由的匹配**：`onItsPage`（`delete-webhook-modal.tsx:51`）今天以字符串比 `pathname.replace(/\/+$/, "") === \`${list}/${webhook.id}\``；路由的匹配不分大小写（`RR/router/utils.js:530` 的 `compilePath` 以 `"i"` 建正则）、认任意个尾斜杠，于是在 `/acme/Settings/webhooks/<id>` 删除成功时不提示、不回列表（修复轮修尾斜杠之前的同一症状）。改为 react-router 的 `matchPath({ path: \`${list}/${webhook.id}\`, caseSensitive: false, end: true }, window.location.pathname) !== null`：与路由同一个规则，不另写；`webhook.id` 是 UUID、`list` 由路由的 slug 拼成，都不含 `matchPath` 的特殊字符（`:`、`*`），写进说明。
   - 格（`C/components/web-hooks/delete-webhook-modal.test.tsx`，206 行，照已有“尾斜杠”一格写）：在 `/acme/Settings/Webhooks/<id>` 上删除成功 → 提示 `…delete.done`、以 replace 回列表（RED `t2-red-o1`：今天 `said()` 为 `[]`、地址不动）；回答之前用户推到 `…/<id>/deliveries` → 不提示、不导航（今天照过，钉 `end: true`）。
   - 变异：`t2-mut-o1-case`（`caseSensitive: false` 改 `true`）→ 大小写一格；`t2-mut-o1-end`（`end: true` 改 `false`）→ 子路由一格。

### 2.3 基线（T3，只出台账；检查点 0 在其后）

- **名单**：`t3-default-list`（619）；`t3-vitest-files`（`pnpm --filter web exec vitest list --filesOnly` 的行数，P4 之后 677）；`t3-vitest-shards`（`--shard=1/2`、`2/2` 各自的文件名单，T13 之后比换路的文件）；`t3-go-list`（`cd server && go test -list . ./internal/bootstrap` 的顶层测试名单，P4 时 875 个）与 `t3-shards`（`python3 -I L/shard-of.py <本段计划的新顶层测试名>`：`TestEachPlanningWriteLocksItsProjectFirst`、`TestEachAssetWriteTakesTheAccessLockOrder`、`TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog` 起草时算得都落第 1 路（桶 52、48、47）；新测试按意思起名、不为挑路改名，P1b 阶段记录 `:501`）。
- **起草核对的复核**（读，不改）：`t3-lock-census`（§2.4 的表：每个写读测试来对，结论与表不符即写台账、交主控）；`t3-email-census`（§2.6 的三个谓词的分歧表，以 `go test -run TestValidEmail` 与一个只读的 `node -e` 对表里每个地址各算一次，不改代码）；`t3-callers`（`git grep -n useConfirmedAutosave -- web`、§2.11 的受影响测试文件名单、§5 的 21 处同族导航）。
- **门禁的前**：`t3-test-web`（`make test-web` 的本机秒数）；`t3-e2e-json`（`make build` 之后整套 `--reporter=list,json`，一套容器，619 passed；T14 的增量对它比）。
- **余量的底**：`t3-margin-dry`（`python3 -I L/p5-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 §2.16 的表相同；起草时 `draft-margin-dry` 已跑）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数（`/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 619 passed。

### 2.4 `planning` 与 `asset` 的每个写各有锁序测试（M7-M8-07.4；T4）

**现状**（起草时读测试来对，不以 operationId 的 `git grep` 为据；`PR` 的起草一节，T3 的 `t3-lock-census` 复核）：契约里 `planning` 16 个写、`asset` 4 个写（`api/dist/openapi.yaml` 里 `planning` 25 个操作、9 个 GET，`asset` 7 个、3 个 GET），与 `D:457` 的数相同。`writesOnAProject`（`BS/project_write_locks_test.go:150-169`）按标签内联排除 `issue`、`planning`、`asset`（`:162-163`），没有登记表，也没有测试核被排除的写在别处有锁序测试；`issue` 有自己的完整性守卫（`checkIssueWriteDirectories`，`BS/issue_draft_write_locks_test.go:46-86`，四张表的并集必须等于契约里每个带 `issue` 标签的非 GET），`planning`、`asset` 没有。逐写的覆盖分三档：**钉住**（测试观察到锁的强度与次序）、**部分**、**只串行**（`serializeAt` / `inBothOrdersAt` 一类：第二个请求排在第一个之后、等在 `projects` 上，`BS/issue_interleaving_test.go:208-221`，不核强度、不核“第一把”、不核工作区、不核别的没拿）：

| 写 | 产品代码的锁（公共的一段之后） | 今天的测试 | 档 |
|---|---|---|---|
| createCycle | `create_cycle.go:58` 插 cycles | `TestCreateCycleInterleaving`（`BS/planning_cycles_test.go:246`） | 只串行 |
| updateCycle | `update_cycle.go:56` | 无 | 无 |
| deleteCycle | `delete_cycle.go:50`；之后 `cycle_user_properties` 按 id `FOR NO KEY UPDATE` | 两个删除的交错（`BS/planning_deletion_interleaving_test.go:54`、`planning_preferences_interleaving_test.go:31`）、`planning_transfer_interleaving_test.go:283` | 只串行 |
| archiveCycle、unarchiveCycle | `archive_cycle.go:59` | 无 | 无 |
| transferCycleIssues | `transfer_cycle_issues.go:59`；之后 issue 模块按 id 锁 `cycle_issues` 再写 | `planning_transfer_lock_test.go:22`、`:83`（扣项目行的是 `FOR UPDATE`，挡住任何强度，强度没证） | 部分 |
| createModule | `create_module.go:67` | `TestCreateModuleInterleaving`（`planning_modules_test.go:225`） | 只串行 |
| updateModule | `update_module.go:69` | 无 | 无 |
| deleteModule | `delete_module.go:54`；之后 `module_members`、`module_links`、`module_user_properties` 按 id | 两个删除的交错 | 只串行 |
| archiveModule、unarchiveModule | `archive_module.go:60` | 无 | 无 |
| createModuleLink | `module_links.go:69`（另插一个 River 的抓取任务） | `TestCreateModuleLinkInterleaving`（`planning_module_links_test.go:189`） | 只串行 |
| updateModuleLink、deleteModuleLink | `module_links.go:108`、`:151` | 无 | 无 |
| updateCyclePreferences | `Locks.share`：项目行 `FOR SHARE`、不经写闸门 | `TestAPagePreferencesChangeSharesItsProject`（`planning_preferences_lock_test.go:55`，直接调用例、不经 HTTP，不核工作区） | 钉住（用例一级） |
| updateModulePreferences | 同上 | 只有删除的交错 | 只串行 |
| createAsset | `Access.Within`（无资产 id，故无 `file_assets` 锁）再插 | `asset_draft_preparations_concurrency_test.go:65`、`assets_late_host_interleaving_test.go:138` | 部分 |
| deleteAsset | `Within`（Remove）：users → workspaces → projects → drafts → `file_assets` `FOR UPDATE` | 只作夹具，不探锁 | 无 |
| completeAsset | 预留与收尾两个事务（`complete.go:38`、`:89`） | `attachment_transaction_test.go:10`（不核次序、users、workspaces） | 部分 |
| duplicateAsset | 两个宿主，源资产、目标 | `TestAssetCopyProjectLockOrder`（`assets_lock_order_test.go:59`：两个项目按 id 先于源资产；只第一个事务，users、workspaces 不核） | 部分 |

`D:457` 写的“`asset` 只盖复制与内容”里的“内容”是 `TestAssetContentLockOrder`（`assets_lock_order_test.go:18`）：它钉住 `Within` 的整条链（users `FOR NO KEY UPDATE` → workspaces `FOR SHARE` → projects `FOR NO KEY UPDATE` → drafts `FOR UPDATE` → `file_assets` `FOR UPDATE`，最后一把之前什么都没写），但驱动的是 GET `resolveAssetContent`，不是四个写之一（设计这一句照实改，§3 R1）。单元一级另有调用记录器的次序测试（`modules/planning/app/lock_test.go:175`、`lock_modules_test.go:71`、`preferences_test.go:161`，`modules/asset/app/access_test.go:104`），不经数据库。所以 20 个写里钉住的只有 2 个（`updateCyclePreferences` 在用例一级、`duplicateAsset` 只在项目一级），9 个没有任何测试观察锁。

**每个写的锁序（契约，本段钉住）**：
- `planning` 的写（`Locks.run`，`modules/planning/app/lock.go:89-106`）：事务外的预读与判定（`decide.go:62-100`）→ 写闸门 `gate.Enter(project)` → BEGIN → 项目行 `FOR NO KEY UPDATE`（`LockPlanningProject`，`modules/project/adapter/postgres/queries/planning_ports.sql:8-15`，不锁工作区行）→ 复读迭代、模块或链接并再判 → 用例的写（各自之后的按 id 锁见上表）。两个页面偏好（`Locks.share`，`lock.go:119-131`）：不经写闸门；BEGIN → 项目行 `FOR SHARE`（`planning_ports.sql:17-26`）→ 复读再判 → 时钟 → upsert。
- `asset` 的写（`Access.Within`，`modules/asset/app/access.go:35-122`，`BS/app_modules.go:204` 接 `busyTx` 与 `forAssetWrites` 的闸门）：事务外看宿主 → 按排好的项目 id 进写闸门 → BEGIN → 调用者的 `users` 行 `FOR NO KEY UPDATE` → `workspaces` `FOR SHARE`（按 id）→ `projects` `FOR NO KEY UPDATE`（按 id）→ `draft_issues` `FOR UPDATE`（按 id）→ `Hosts.Check` → `file_assets` `FOR UPDATE`（按 id；`createAsset` 没有这一步）→ 时钟 → 写。`completeAsset` 两个事务各走一遍；`duplicateAsset` 的两个宿主的项目按 id。

**做法**：照 `TestEachIssueWriteLocksItsProjectFirst`（`BS/issue_write_locks_test.go:239`）补两个目录驱动的锁序测试，新文件：
1. `BS/planning_write_locks_test.go`：`TestEachPlanningWriteLocksItsProjectFirst`。
   - **目录与完整性**（不碰数据库，先跑）：每行是 `op`、`method`、`path`、项目行的强度（`FOR NO KEY UPDATE`，两个偏好 `FOR SHARE`）、工作区行“不锁”、是否经写闸门、`target`/`body` 的建法、期望的状态；每行的 (id, method, path) 与契约相同、`target` 是 `path` 的一条（`pathOf`）；行的 id 排好之后必须恰等于 `writesOn(contract, "planning")`——契约里每个带 `planning` 标签的非 GET。漏一个新写即失败（“want every tagged non-GET planning write”）。
   - **每行的性质**（照 `checkProjectLocksWith` 的四条，`issue_write_locks_test.go:263-380`）：① 被拒的调用者（访客 403、非成员 404）在规划的表都被 `LOCK TABLE … EXCLUSIVE` 扣着时照样答，即不拿锁；② 允许的调用者的第一个等待是 `projects` 上的关系等待；③ 一个夹具以冲突的强度扣着项目行时：等在 `projects` 上、没有 `RowExclusiveLock`（什么都没写）、项目行恰是这一行声明的强度（`requestRowLock`）、工作区行没有锁（`lockOn`）；④ 工作区行被扣 `FOR NO KEY UPDATE` 时照样答。经写闸门的行另核：两个偏好不进写闸门（`noWriteGate` 的先例，`planning_preferences_lock_test.go`）。
   - 要的接线：规划的路由经 `requestProbe` 包 `busyTx`（照 `observedIssueRoute`，`BS/request_locks_test.go:256`）；River 的抓取任务的插入（`createModuleLink`、`updateModuleLink`）落在项目锁之后。
2. `BS/asset_write_locks_test.go`：`TestEachAssetWriteTakesTheAccessLockOrder`。
   - 目录与完整性同上（`writesOn(contract, "asset")`，4 行）；每行声明它的链（`TestAssetContentLockOrder` 的五步，`createAsset` 没有最后一步，`duplicateAsset` 的两个项目按 id，`completeAsset` 的两个事务各一次）。
   - 每行的性质照 `TestAssetContentLockOrder`：链上每一步扣一个夹具，请求依次等在那一张表上；等在第 n 步时前 n−1 步的行恰是声明的强度、什么都没写；放开最后一个之后答 2xx、过契约。
3. **排除与目录一一对应**（接线一级的守卫，§3 R2）：`writesOnAProject` 的内联排除改为读一处的名单 `ownLockOrder`（新文件里，`issue`、`planning`、`asset` 三个标签各对一个目录的函数：`writesOnIssues`、规划的、资产的）；`project_write_locks_test.go`（426 行，过线）只做不加净行的改动（两行的三个 `slices.Contains` 换成一行读名单）。新文件里一格纯单元的 `TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog`：`ownLockOrder` 的每个标签的目录都非空、且它们与 `writesOnAProject` 的并集恰是契约里每个落在项目上的非 GET——以后排除一个标签而不给它目录即失败。
- 两个测试碰到某个写的锁与上面的契约不符（例如在项目锁之前写了、锁了工作区、强度不对）：**停下报告**（产品的锁序要改，属跨模块或高风险，`D:5`），不改断言去凑。
- RED：今天没有这两个测试，所以 RED 是变异（plan 的“性质与变异”）：`t4-mut-planning-row-missing`（目录删去 `updateModuleLink` 一行）→ 完整性一格；`t4-mut-planning-share`（`planning_ports.sql` 里偏好的 `FOR SHARE` 改 `FOR NO KEY UPDATE`，`sqlc` 重生成）→ 两个偏好行的“恰是声明的强度”；`t4-mut-planning-late-lock`（`lock.go` 的 `run` 把项目锁挪到复读与用例的写之后，照实挑一处能挪的）→ ②③；`t4-mut-asset-order`（`access.go` 把 `projects` 与 `workspaces` 两步对调）→ 资产四行；`t4-mut-tag-no-catalog`（`ownLockOrder` 加一个没有目录的标签，或去掉 `asset` 的目录）→ 接线一格。产品代码的变异以 `mutate.py` 改、跑完还原（`sqlc` 的变异另把生成物一并改回，台账写明）。
- 用时：CI 上 `TestEachIssueWriteLocksItsProjectFirst` 26 行 12.09 / 13.07 秒（`A/ci-main`、`ci-ci2` 的 `-v` 日志），`TestAssetContentLockOrder` 1.59–3.68、`TestAssetCopyProjectLockOrder` 4.09–8.87 秒；估规划 16 行约 8–12 秒、资产 4 行约 6–12 秒（§2.16）。

### 2.5 周期任务逐项目提交、越过失败、错误有上限（M6-18；T5）

**现状**：`modules/issue/app/auto_archive.go`（110 行）的 `Execute`（`:36-110`）每个项目一个事务，一个项目失败即 `return total, err`（`:104-106`），`ctx` 结束时同样返回（`:46`），id 在它之后的项目这一次轮不到，River 的每次重试都停在同一处。M6/P8 修过同形的冻结任务：`modules/planning/app/freeze_cycles.go`（173 行）的 `Execute`（`:77-103`）一个项目失败只回滚它自己的事务、`failed.add(id, err); continue`，跑完以 `failures.join` 交回（`:105-135`：只留前 5 个项目的错误、各带项目 id 与完整的错误链，其余只计个数，`errors.Join`），`ctx` 结束即停并交回此前的失败与 `ctx` 的错误；单测在 `planning/app/freeze_cycles_failures_test.go`（125 行，三个：越过失败的项目 `:56`、停在 `ctx` 的结束 `:80`、错误有上限 `:98`）。读码另见第三处同形：`modules/issue/app/trim_versions.go:46-66`（`issue.trim_description_versions` 任务，68 行），一样 `return total, err`，不在任何交接里。

**改什么**（§3 R3：抽一处、三个任务共用）：
1. 新 `server/internal/shared/each_project.go`：`EachProject(ctx context.Context, tx TxManager, ids []uuid.UUID, fn func(ctx context.Context, id uuid.UUID) (int, error)) (int, error)`——`ctx` 在每个项目之前核；每个项目一个 `tx.WithinTx`；`fn` 的错误回滚它自己、记下、接着下一个；交回已提交的计数与 `failures` 的 join（照 `freeze_cycles.go:105-135` 原样搬来：前 5 个各带 `project <id>: %w`，其余“and N more of the projects failed”；`ctx` 的错误接在最后）。`shared` 只依赖标准库与 `uuid`（`archtest/rules_test.go:38`、`:46` 许 app 层导入 `internal/shared`）。
2. `freeze_cycles.go` 的循环与 `failures` 类型删去，改调它（纯搬移，三个单测照过、断言不改）；`auto_archive.go` 与 `trim_versions.go` 改调它（行为改变：越过失败的项目）。三个任务的说明改实、引“M8 P5 spec §2.5”。
3. 新 `server/internal/shared/each_project_test.go`：照 `freeze_cycles_failures_test.go` 的三格写在帮手一级（中间一个失败时前后都提交、错误含它的原错误与 id 且 `errors.Is`/`errors.As` 穿得过；`ctx` 在第 N 个事务之后取消即停、不丢此前的失败、含 `context.Canceled`；七个失败只留五条加“and 2 more”）。
4. 任务一级各补“越过失败的项目”一格：`issue/app/auto_archive_test.go`（260 行）加“三个候选、中间的失败”（`archiveWorld` 的 `failProject` 已有）；`issue/app/trim_versions_test.go`（134 行）加同一格。

**受影响的旧断言**（回归表点名）：`TestAutoArchivePropagatesEveryPortFailure`（`auto_archive_test.go:211-222`）——对 `line("Event", bob)`、`line("Event", dave)` 两个端口，失败的只有 `web`，改后 `acme` 照样提交（n = 1、`committed` 非空），这两格的期望照新语义改（其余七个端口在全部项目上失败或在扫描时失败，照旧 n = 0）；`TestAutoArchivePreservesCommittedProjectsOnFailureAndRetry`（`:223`，失败的项目在最后）与 `TestAutoArchiveCancellation`（`:236`）照过；`trim_versions_test.go` 若有“第一个失败即停”的期望同样照改（T5 读了照实记）。组合：`BS/issue_auto_archive_test.go`（296 行）的 `JobLockTimeoutPreservesPostgresError`（`:211`，靠 `errors.As` 穿过链：`Join` 加 `%w` 保得住）、`DatabasePartialCommitAndRetry`（`:241`，失败的项目在第二个）照过，T5 跑这个文件与 `issue_auto_archive_policy_interleaving_test.go` 核。

- RED：`t5-red`（新的帮手测试在帮手写之前编不过不算 RED；RED 取任务一级的两格：`auto_archive_test.go` 与 `trim_versions_test.go` 的“中间的失败”在今天的代码上失败——后面的项目没提交）。
- 变异：`t5-mut-stop`（`EachProject` 在失败时 `return`）→ 帮手与两个任务的“越过”格；`t5-mut-unbounded`（不设上限）→ 上限一格；`t5-mut-drop-ctx`（`ctx` 结束时不接 `ctx.Err()`）→ `ctx` 一格；`t5-mut-no-id`（不带项目 id）→ 帮手的“含 id”一句。

### 2.6 邮箱一种规则（M3-08；T6）

**现状**（`PR` 的起草一节，T3 的 `t3-email-census` 复核）：服务端的规则是 `shared.ValidEmail`（`server/internal/shared/email.go:27-37`）——Django 5.2 的 `EmailValidator` 改写成 RE2，在 `NormalizeEmail`（`:19-21`，`strings.ToLower(strings.TrimSpace)`）之后核：至多 255 个字符、不含空白与控制字符；域名的标签与顶级域的字符类含 `\x{00a1}-\x{ffff}`（`:49-53`），所以 `ab@bücher.de` 今天收；另收 `localhost` 与 `[IPv4/IPv6]` 的字面量（`:61`、`:75-84`）；本地部分是 ASCII 的 atext 加 `ı`、`ſ`（Python 的 IGNORECASE 的怪处，`:43-47`），或引号串。读它的：注册（`identity/app/register.go:58-69` → `domain.NewAccount` → `checkEmail`，`identity/domain/user.go:119-128`，422 `validation_failed` 字段 `email`，`required`/`too_long`/`invalid_format`）、`nerve users create` 与 `set-email`（`create_user.go:27`、`set_email.go:53-56`）、邀请（`workspace/domain/invitation.go:79-100`，字段 `invitations[i].email` 的 `invalid_format`）；登录不核格式，不合格的地址当作找不到，401 `identity.invalid_credentials`（`login.go:65`、`:134-139`），这是对的、不改。网页两条规则：`checkEmailValidity`（`web/packages/utils/src/string.ts:67-77`，注册与登录的 `password.tsx:90`）与邀请框的 `pattern`（`workspace/invite-modal/fields.tsx:56-64`，`/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i`，不先修剪；成员页的邀请与新手引导的 `steps/team/root.tsx` 共用）。三个谓词远不止 IDN 一处不同：`x@xn--80ak6aa92e.xn--p1ai`、`email@localhost`、IP 字面量、带连字符的顶级域服务端收、两条网页的规则拒；`o'brien@x.com` 邀请框拒；`é@x.com`、`"a b"@x.com`、`a@-x.com`、`[999.1.1.1]`、过长的标签服务端拒、`checkEmailValidity` 收；`a..b@c.com` 服务端拒、邀请框收。契约里 `RegisterRequest.email`、`LoginRequest.email`、`User.email` 是 `format: email`（`api/modules/identity.yaml:382-385`、`:411-414`、`:465-467`），`InvitationCreate.email`（`workspace.yaml:826`）是普通字符串；kin-openapi 默认不核 `email` 格式，契约不定规则，规则的文字在 M2 设计 4.2（`docs/v0/M2-auth/M2-design.md:861`）。

**改什么**（`D:549` 的裁定，已告知负责人：页面与 nerve 一种规则，只收 ASCII 的域名，服务端也拒 Unicode 域名，422 字段错误）——**规则 P** 是服务端今天的规则去掉 Unicode：
1. 规范化：去掉首尾的 ASCII 空白（空格、`\t\n\v\f\r`），再小写；之后整个地址只许可打印的 ASCII（`0x21–0x7E`），否则不合格。两边的修剪取同一个集合（Go 的 `TrimSpace` 去 U+0085 不去 U+FEFF，JS 的 `trim` 反之，取 ASCII 空白两边才相同）。
2. 长度 1–255；在最后一个 `@` 处分开；本地部分：``[a-z0-9!#$%&'*+/=?^_`{|}~-]`` 的 dot-atom，或引号串（`[!#-\[\]-~]` 与 `\\[!-~]`）；域名：`localhost`，或 LDH 的标签（1–63 个字符，首尾是 `[a-z0-9]`、中间是 `[a-z0-9-]`，点分）加顶级域（`[a-z][a-z-]{0,61}[a-z]` 或 `xn--[a-z0-9]{1,59}`），或 `[IPv4]`、`[IPv6]` 的字面量。于是 Unicode 的域名只能以 `xn--` 的写法来（punycode 照收），同一个邮箱不会因两种写法成为两个账户。
3. 服务端：`shared.ValidEmail` 与 `NormalizeEmail` 照 P 改（`ı`、`ſ` 随“只许 ASCII”一并不收，§3 R4，告知负责人）；读它的四处不改，`invalid_format` 照旧。
4. 网页：`checkEmailValidity` 照 P 重写（IP 字面量：IPv4 点分十进制 0–255；IPv6 一个严格的小解析，与 Go 的 `netip.ParseAddr` 在向量上相同）；邀请框去掉 `pattern`，改 `validate: (v) => checkEmailValidity(v.trim()) || t(…)`，与注册登录的同一个函数、同一句“Email is invalid”（`workspace-settings.json:67`、`auth.json:8`）。
5. **一处向量钉住两边相同**：新 `api/testdata/email-address.json`（`api/testdata/identifier-fold.json`、`issue-order.json` 的先例：Go 与 TypeScript 读同一份）：合格与不合格两张单、规范化的成对，覆盖上表每一种分歧与 `bücher.de`/`xn--bcher-kva.de`、U+0085、U+FEFF、U+00A0、`ı`、引号串、IP 字面量、标签与总长的边界；`server/internal/shared/email_test.go`（115 行）与 `web/packages/utils/src/string.test.ts`（120 行）各加一个读它的格。已有的向量里 `test@domain.with.idn.tld.उदाहरण.परीक्षा`（`email_test.go:34`）、`elodie@exämple.com`（`:42`）由合格移到不合格，`TestNormalizeEmail` 的 `:13` 照 P 改（“改已有测试”，回归表点名）；`workspace/domain/invitation_test.go:29` 以 `elodie@exämple.com` 作合格的邀请，换成 ASCII 的地址（同上）。
6. 契约：四个邮箱字段的说明加一句“ASCII only; an internationalised domain in its xn-- form (M2 design 4.2, M8 §14)”，不加 `pattern`（会成第三份规则）；生成物由 `gen-check` 守。M2 设计 4.2（`:861`）行内补 P 的一句。

**验收**：单元（两份向量格、`identity/domain/user_test.go` 的 `TestNewEmail`、`TestNewAccountReportsEveryField` 加 Unicode 域名一格、`invitation_test.go` 的 `TestCheckInvitationsRefuses` 加一格；网页的 `C/components/workspace/members/invite-modal.test.tsx` 加两格：`o'brien@example.com` 照发、`ab@bücher.de` 不发并显示 “Email is invalid”）；组合（`BS/users_test.go` 的 `TestUsersCommandErrors`（`:156`）加 `--email ab@bücher.de` 一行，已有顶层测试里加格）；接口与页面在 K18（§2.14）：A2 那一种的注册以 `ab@bücher.de` 422 `email invalid_format`、以 `ab@xn--bcher-kva.de` 201、数据库里只一行；邀请以 Unicode 域名 422 `invitations[0].email invalid_format`；注册页与邀请框都以同一句拒。`E/stories/identity/a2-sign-up-refused.spec.ts:32-45` 的页面一段（`"ab"@example.com` 不读作不合格）照 P 重核：P 收 Django 的引号形式，那一句照过；不照过即停下报告。
- 变异：`t6-mut-unicode`（Go 的标签字符类加回 `\x{00a1}-\x{ffff}`）→ 向量格；`t6-mut-web-unicode`（TS 的域名许非 ASCII）→ TS 的向量格；`t6-mut-invite-pattern`（邀请框加回旧 `pattern`）→ `invite-modal.test.tsx` 的 `o'brien` 一格；`t6-mut-trim`（Go 改回 `TrimSpace`）→ U+0085 一行。

### 2.7 `archived=true` 也列暂缓中的通知（§15 D2，M7-M8-24.3；T7）

**现状**：P1c 合同（`docs/v0/M7-collaboration/specs/P1c-notification-api.md` §2.3 `:48-51`）：`archived` “`false` 只列未归档的，`true` 只列已归档的”，`snoozed` “`false` 只列不在暂缓中的（含已到期的），`true` 只列暂缓中的”，“各条件合取”；同语义在 `M7-design.md:88` 与 `plane-diff.md:361`。契约 `api/modules/notification.yaml`：`listNotifications`（`:14`，“The filters are ANDed”，`:17-37`），`archived`（`:59-66`）、`snoozed`（`:67-75`）都 `default: 'false'`；`NotificationMarkAllRead`（`:461-482`）的同名两项“as listNotifications' filters of the same names select them”。服务端：`modules/notification/domain/filter.go` 的 `Filter{Senders, Archived, Snoozed}`（`:44-48`）由列表与全部已读共用，`newFilter`（`:86-108`）；SQL 两处都是相与的等式——`queries/inbox.sql:19-20`、`mark_read.sql:24-25`：`(n.archived_at IS NOT NULL) = sqlc.arg(archived)`、`coalesce(n.snoozed_till > sqlc.arg(now), false) = sqlc.arg(snoozed)`。于是网页（已归档视图发 `archived=true&snoozed=false`，`WEB/core/store/notification/filters.ts:72-83`）发不出“两者都真”的列表，既归档又在暂缓中的通知在每个视图里都看不到，直到暂缓到期（`P4-web-notifications-review.md:80`，M7-M8-24.3）。网页另有一处客户端的同一个洞：`matches()`（`filters.ts:97-105`）要求 `snoozedNow(…) === filters.snoozed`，`notification-changes.ts:53-60` 的 `written` 把不再相合的行拿掉——服务端改了之后，已归档视图里一张暂缓中的卡一标已读或未读就会消失。

**改什么**（负责人选的 (1)：“列出”）：
1. **语义**：`archived=true` 列全部已归档的通知，暂缓与否都列；`snoozed` 只对未归档的列表起作用（`false`（默认）只列不在暂缓中的，`true` 只列暂缓中的）；`archived=true` 与 `snoozed=true` 同给是 422 `validation_failed`，字段 `snoozed` 的 `not_allowed`（照 `tab=mentions` 给了 `type` 的先例，`filter.go:97-99`；§3 R5）。全部已读的同名两项随之同义（它们是同一个 `Filter`）。`snoozed` 的默认仍是静态的 `'false'`，`TestEveryContractDefaultHasAServerCase`（`BS/contract_defaults_catalog_test.go:19`）与它的 `{"listNotifications","snoozed","false"}` 一行不动；网页的请求（`archived=true&snoozed=false`）不改。
2. **契约**（`api/modules/notification.yaml`）：`listNotifications` 的说明（“ANDed”一句补“but snoozed applies to the notifications not archived”）、`archived`、`snoozed` 两项与 `NotificationMarkAllRead` 的两项照上改；`make gen` 的生成物（`api/dist/openapi.yaml`、`server/internal/modules/notification/adapter/http/gen/server.gen.go`、`server/internal/platform/apidoc/openapi.json`、`web/packages/api-client/src/schema.gen.ts`）由 `gen-check` 守。
3. **服务端**：`newFilter` 加“`archived` 与 `snoozed` 都真即 `not_allowed`”（列表与全部已读共用，一处）；两条 SQL 的 snooze 一项改为 `AND (sqlc.arg(archived)::bool OR coalesce(n.snoozed_till > sqlc.arg(now), false) = sqlc.arg(snoozed))`（`sqlc` 重生成 `gen/inbox.sql.go`、`gen/mark_read.sql.go`）；`Filter` 的说明照改。
4. **网页**：`matches()` 在 `filters.archived` 时不比暂缓（与服务端同一条规则）；说明“nerve 不在任何视图里列出”的几处改实（`card/actions.tsx:33-37`、`filters.ts:122-127`、`view-menu.tsx:18-20`、`actions.test.tsx:15-18` 的注释）。卡片本来就在暂缓中时显示“till …”（`card/item.tsx:61`、`:104-110`），已归档视图只给归档、取消归档（`filters.ts:128-131` 的 `viewOffers`），不改：已归档的暂缓卡在这里只能取消归档，取消之后它在“暂缓”视图里。
5. **P1c 合同的这一语义**：`P1c-notification-api.md:48-51` 与 `M7-design.md:88` 各在原句后行内加“（M8/P5 起：`archived=true` 也列暂缓中的，`snoozed` 只对未归档的起作用，两者同真 422；§15 D2）”；`plane-diff.md:361` 的一行照改（Plane 的 `archived` 与 `snoozed` 也是相与，`plane/apps/api/plane/app/views/notification/base.py` 的过滤，T7 读源码核实之后写；与 Plane 不同即在这一行写明）。

**验收**（接口、数据库与页面）：
- 单元：`domain/filter_test.go`（`:74-81`、`:157-158` 照改，加“两者同真 422 `not_allowed`”一格）；`adapter/postgres/inbox_test.go`（`:182` 的 “archived” 期望加上夹具里既归档又暂缓的第 18 条，`:130`；`:185-186` 的“归档且暂缓”照新语义）、`mark_read_test.go:66`；`app/mark_all_read_test.go:48-56`；`adapter/http/notifications_test.go:110`、`:198-199`——都是“改已有测试”（回归表点名）。
- 组合：`BS/notification_list_test.go` 的 `TestNotificationsListedThroughTheApp`（`:166`）在已归档一格（`:370-375`）之后加“既归档又暂缓的那一条在 `archived=true` 的列表里、不在 `snoozed=true` 的列表里、`archived=true&snoozed=true` 422”；`BS/notification_mark_all_read_test.go`（`:109-138`）加“已归档视图的全部已读把既归档又暂缓的也标上”。都是已有顶层测试里加格，不加顶层测试（不换路）。
- 页面：`E/stories/collaboration/h6-notification-states-page.spec.ts`（311 行）的已归档视图一段（`:126-142`）之后不加（过 400 的风险与 M7 的故事范围）；新故事放 K18 (page)（§2.14）：经接口造一条既归档又暂缓的通知，开“已归档”视图——卡在、带“till …”，标已读之后仍在（`matches` 的修），数据库里它 `archived_at`、`snoozed_till`、`read_at` 照期望。
- 变异：`t7-mut-sql-and`（`inbox.sql` 改回相与）→ 组合格；`t7-mut-filter-both`（`newFilter` 去掉同真的拒）→ `filter_test.go` 的 422 一格与组合格的 422 一句；`t7-mut-mark-read-and`（`mark_read.sql` 改回）→ 全部已读一格；`t7-mut-matches`（`matches` 改回比暂缓）→ `notification.store.changes.test.ts` 的新格（“已归档视图里暂缓中的一行，标已读之后仍在”）与 K18 (page) 那一句。

### 2.8 已归档项目的状态对成员只读列出（§15 D3 i，M7-M8-26.1–.4；服务端 T8）

**现状**：契约 `api/modules/project.yaml` 的 `listStates`（`:441-464`）写“An archived project lists none.”（`:451`），只给项目的有效成员（`:452-453`）；`listLabels` 的写法是“an archived project's as any other's”（`:661`）。四个状态的写对已归档项目本来就照做（`createState` `:472`、`updateState` `:512`、`deleteState` `:549`、`markDefaultState` `:581`，`x-problem-codes` 都没有 `project.archived`；M3 设计 3.19）。服务端唯一的过滤在 SQL：`modules/project/adapter/postgres/queries/states.sql:17-25` 的 `ListStates` 连 `projects` 只为加 `AND p.archived_at IS NULL`（`:24`，注释引 Plane `views/state/base.py:37`，Plane 同样过滤）；授权不看归档（`list_states.go:26-35` 经 `findAndDecide`，规则 `access/domain/rules.go:122` 的 `state.list`：项目的管理员、成员、访客）。`listWorkspaceStates`（`:597-623`，`states.sql:81-92`）不含已归档的项目，不改。M3 设计 §3.17（`M3-design.md:538`）是这条规则的出处，`:119`（P6 的故事表）、`:1524`（§9.2 的“已归档的项目”小表）照它写。

**改什么**：
1. 契约 `:451` 改为“An archived project's states are listed as any other's, to its active members (M8 §15 D3)”，`listWorkspaceStates` 的说明（`:605-608`）补半句“archived projects' are listed by listStates alone”；生成物四份由 `make gen` 出、`gen-check` 守。
2. `states.sql` 的 `ListStates` 去掉连表与过滤，与 `ListLabels`（`labels.sql:17-23`）同形，注释改“an archived project's too (M8 P5 spec §2.8)”；`sqlc` 重生成 `gen/states.sql.go`（`ListStatesRow` 的字段不变，`states.go:73` 照编）；说明旧规则的三处注释改实（`adapter/postgres/states.go:64-65`、`app/state_ports.go:18-19`、`app/list_states.go:23-25`）。
3. 设计与清单：M3 设计 `:538`（§3.17 的规则）、`:119`、`:1524` 行内改为“列出（M8/P5，§15 D3）”，`:1941`、`:2204` 是历史的计划与预检的回应，照原样；`docs/v0/plane-diff.md` 四·行为的表在“列出标签”一行（`:626`）之前加“列出状态（已归档的项目）”一行：Plane 不列（`views/state/base.py:37` 的 `project__archived_at__isnull=True`），nerve 对项目的有效成员照列、写照旧可做（M3 设计 3.19），工作区的状态列表仍不含。
4. “只读”的意思：页面上只读——通知页的浮层对已归档项目把属性停用（`peek-overview/view.tsx:80-83`、`:235`），状态的写本来就允许（M3 3.19，契约不改）；本段不加服务端的拒（不在负责人选的 i 里，§3 R6）。

**验收**（接口与数据库）：
- `BS/permission_matrix_states_test.go`：`listStates` 的 `archived` 变体（`:41-43`）的说明改实，`listsTheStates`（`:116-141`）去掉“已归档答空”的特例（`:134-136`）——已归档项目带着矩阵的状态（`permission_matrix_seeded_test.go:64`、`:94-95`），于是同一格核“答的是那几个状态”；格的允许与拒绝（`ofArchived(cellOK, cellForbidden)`）不变。
- `BS/project_visibility_test.go` 的 `TestListingWorkspaceStatesIsListingEachProjects`（`:67-96`）：今天以“已归档的答空”让三个项目的并等于工作区的；改为照 `workspace_labels_visibility_test.go:25-49`：先核 PA 列得出已归档项目的状态（前提），再从并里去掉 `acme/archived`、核工作区的仍不含它。
- `modules/project/adapter/postgres/states_test.go` 的 `TestListStates`（`:204-232`）：已归档的 Ops 由空改为它的五个状态（`:46-49` 的默认，分诊除外）。
- `E/stories/project/p6-states.spec.ts`（227 行）：标题 `:63` 与 `:198-213` 的“Ops 已归档、列不出”改为列出它的状态（`:212`），`:213`（工作区的只有 Web 的）不变。
- 注释改实：`BS/workspace_labels_visibility_test.go:19-21`。
- 以上都是“改已有测试”（§2.16 的回归表点名），不加顶层测试。
- 变异：`t8-mut-archived-filter`（`states.sql` 加回 `archived_at IS NULL`，重生成）→ 矩阵的 `listStates`/`archived` 一格、`TestListingWorkspaceStatesIsListingEachProjects` 的前提、`TestListStates` 的 Ops；`t8-mut-workspace-includes`（`ListWorkspaceStates` 去掉它的过滤）→ 工作区的那一句。

### 2.9 状态与标签的两份、已归档项目的状态在网页上（M7-M8-26、-27.1、-17.2；网页 T9）

**现状**：
- 状态 store（`WEB/core/store/state.store.ts`，225 行）的 `getProjectStates`（`:114-121`）：项目自己的列表（`ReconciledByKey` `projects`，`:62`，`fetchProjectStates` `:150-151`）没有读过时回落到外壳读的工作区目录，不看项目是否已归档、调用者是否成员（R32）；标签 store（`label.store.ts`，236 行）的 `getProjectLabels`（`:126-135`）有这层判断（`WEB/core/lib/project-scope.ts:10-11` 的 `joinedAndUnarchived`）。两个 store 都在两份都有时一律取项目的那一份，不比哪一份答得新（17.2）；视图 store 以 `answeredAt` 取新的（`store/views/view.store.ts:137-146`；`ReconciledByKey.answeredAt` 在 `lib/reconciled.ts:148-151`，计数器是模块级的，跨 store 可比）。
- D3 之后：通知页浮层的状态不用网页改——浮层自己的读经 `issue.store.ts` 的 `loadIssueResources`（`:71-91`）调 `fetchProjectStates`（`:89`），项目 store 经预览自己的项目读持有已归档的项目，`stateMap` 给出状态，`dropdowns/state/base.tsx:97` 画状态名（M7 P8 的反事实探针 `t3-probe-peek-answered` 即 “State: Backlog”）；没有任何单测或 e2e 核过浮层在已归档项目上的状态。
- 首页“最近”的工作项行**要网页改**：`home/widgets/recents/issue-row.tsx` 的 `IssueState`（`:116-129`）只 `getStateById`，首页只读工作区目录（不含已归档的项目，`use-workspace-fetch.ts:40-50`），没有东西去读已归档项目的状态；`RecentVisitProject`、`RecentVisitIssue`（`api/modules/navigation.yaml:840-884`）没有 `archived_at`、`member_role`。只改服务端，这一行仍不画状态，`rows.test.tsx:120-123` 与 H17 (page) `:278` 照过——不满足 M7-M8-26.3 在 i 之下的验收（“读这个项目的状态列表，一格单测核”）。设计 `D:457`、`:609` 的“网页不用改”只对浮层成立，起草照实改（§3 R1、R6；做不做是 §7 的问题 1）。

**改什么**：
1. **回落的守护（27.1）**：`getProjectStates` 的回落照标签 store 以 `joinedAndUnarchived(project)` 判，不是成员或已归档即不回落（给 `undefined`，“没读过”不是“没有状态”）。D3 之后已归档项目有自己的列表，第一支就给出，回落那一支仍成立（工作区目录仍不含它）。三个在 `undefined` 时去读的读者（`hooks/use-issue-search.ts:76`、`store/issue/issue-details/sub_issues.store.ts:86`、`store/issue/helpers/issue-list-catalog.ts:109`）此后会读到已归档项目的真状态；它们只处理工作项，`issue.read` 只给成员（`rules.go:144`），不会对非成员去读。`services/project/states.service.ts:14` 的“none of an archived project”改实。
2. **两份取新的（17.2，主控可撤）**：`getProjectStates` 与 `getProjectLabels` 在项目的列表与目录的那一部分都在时，取 `answeredAt` 较新的一份（`V` §7.7“一个实体有几份副本时显示 nerve 最后回答的那一份”是全应用的规则，这两个 store 是剩下没照做的）；`stateMap`、`labelMap` 的单个状态与标签同理。理由与代价写进 §3 R7；主控若定维持，删去这一项、在 `H7` 的 17.2 写理由（“目录与项目的列表同一次外壳的读之内很少错开”）。
3. **首页“最近”的工作项行**（26.3）：行的状态不在 store 里时，经 `useSessionSWR` 读这个工作项的项目（`["PROJECT", loginId, projectId]`，项目 store 已有的读；它答 `member_role`、`archived_at`），是有效成员才读它的状态（`["PROJECT_STATES", …]`，与项目页同一个键与 fetcher，`use-project-fetch.ts:67`）——按权限决定取数（`V:646`）；不是成员（403、404）不读、不画。只对 store 给不出状态的行读（未归档且已加入的项目的状态在工作区目录里，不多读）。新文件 `home/widgets/recents/use-row-states.ts`（hook）进 `.oxlintrc.json` 的 `swr` 限制的文件表（只加）。
4. **说明**：`project-scope.ts` 的说明（`:4-9`）加状态 store 一个读者；`docs/v0/frontend-changes.md:313` 的标签目录一行补状态 store 的同一守护（T15 写）。

**验收**（单测为主，页面在 §2.14）：
- `WEB/core/store/state.store.test.ts` 已 353 行，新格放新文件 `state.store.catalog.test.ts`（照 `label.store.catalog.test.ts` 的 `catalogTab`：加一个 `member_role` 为空的项目与一个归档之前读进目录的项目）：“已归档不回落”“不是成员不回落”两格（`t9-mut-state-guard`：去掉判断 → 两格失败），“项目的列表早读、目录刚读 → 取新的”“目录早读、项目的列表刚读 → 取新的”两格（`t9-mut-state-newest`：改回一律取项目的 → 前一格失败）；`label.store.catalog.test.ts`（168 行）加同样两格（`t9-mut-label-newest`）。
- 浮层（26.1、26.2）：新文件 `WEB/core/components/issues/peek-overview/archived-state.test.tsx`（`properties.test.tsx` 已 351 行）：`FakeNerve` 加真的 store，已归档项目的工作项开在浮层里，`GET /api/v0/projects/{id}/states` 答它的状态 → 状态按钮的名字是 “State: Backlog”、停用；答 `[]`（D3 之前的合同）→ “State: State”（对照，证状态名由那一个读决定）。
- 首页（26.3）：`home/widgets/recents/rows.test.tsx` 的 `:120-123` 一格（“store 给不出状态时不画：已归档项目的工作项”）改为“读这个项目与它的状态之后画出”，另加“不是成员（项目答 403）不读状态、不画”一格——改已有测试（回归表点名）；`t9-mut-row-ungated`（不等项目的回答即读状态）→ 不是成员一格；`t9-mut-row-no-read`（不读）→ 改后的一格。
- `h20-notification-late-pages.spec.ts` 的请求集不变（它没有已归档的项目，T9 以 `t9-h20-notification` 照过）。

### 2.10 两类计数在窗口重新聚焦时重取（§15 D1，M7-M8-24.1、.2；T10）

**现状**：`V` §7.7 `:642` 一句：“会话的取数只有一份 SWR 配置，在 `useSessionSWR` 里，调用方仅可传窄选项 `dedupingInterval`，不能覆盖其余配置：`{ revalidateOnFocus: false, shouldRetryOnError: false }`……窗口聚焦时不取，被拒绝不重试”。这一句已落后于代码：`useSessionSWR`（`WEB/core/lib/use-session-swr.ts`，47 行）的选项另收 `revalidateOnMount?: false`、`revalidateOnReconnect?: false`（`:38`），八个读者在用。选项两层守：类型的白名单（`:38`）与运行时逐项拷（`:42-45`，先铺 `SESSION_FETCH`，`:26`），别的键丢掉；单测 `use-session-swr.test.ts`（112 行）的 `:105-112` 以强转传 `revalidateOnFocus: true`、`shouldRetryOnError: true`，期望两者仍是 false——这是运行时守卫的证据。应用的配置 `WEB_SWR_CONFIG` 的 `revalidateOnFocus` 是 true（`PKG/constants/src/swr.ts:7-13`），`useSessionSWR` 盖成 false。SWR 2.4.2 的聚焦重取只在挂上超过 `focusThrottleInterval`（5000 毫秒）、文档可见且在线、窗口的 `focus` 或文档的 `visibilitychange` 时由 `setTimeout` 排（`swr` 的 `index.mjs:543-555`）。两类计数：未读数 `WEB/core/hooks/use-unread-notification-count.ts:21-28`（键 `["NOTIFICATION_UNREAD_COUNT", workspace.id, workspace.slug]`，两个读者顶栏的点与通知页的页签，同一个 hook、同一个键）；收集箱待处理数 `WEB/core/hooks/use-intake-counts.ts:29-43`（键 `["INTAKE_COUNTS", workspace.id, workspace.slug, projectIds]`，侧栏一个读者）；两个 hook 的说明各写“never as the tab regains focus（R6、R8）”。页面故事 `E/stories/collaboration/h7-unread-counts-page.spec.ts:90-102` 钉着相反的行为（`page.clock.fastForward("00:05")` 之后发 `focus` 与 `visibilitychange`、期望不重读）。

**改什么**（负责人选的 (1)：只给这两类计数的键开例外）：
1. `useSessionSWR` 的允许选项加 `revalidateOnFocus: true`，只对一处封闭的名单 `FOCUS_READS = ["NOTIFICATION_UNREAD_COUNT", "INTAKE_COUNTS"] as const`（同一文件，说明引 `V` §7.7 与 `D` §15 D1）：
   - 类型一层：两个重载——第一个的 `fetch` 是 `readonly [name: FocusRead, ...args] | null`、`config` 带 `revalidateOnFocus: true`；第二个照今天的（不收 `revalidateOnFocus`）。名单外的名字带这个选项编不过（第一个重载拒名字、第二个拒多余的属性）。
   - 运行时一层：只在 `config?.revalidateOnFocus === true && fetch !== null && FOCUS_READS.includes(fetch[0])` 时铺 `{ revalidateOnFocus: true }`；`shouldRetryOnError` 仍是 false。`:105-112` 的强转一格照过（名单外的名字）。
   - 两个 hook 传 `{ revalidateOnFocus: true }`、说明改实；一个名字只在一个 hook 里用，于是同一个键不会有两份配置（`V` §7.7 的“同一个键不会有两份不同的配置”照旧成立）。
2. `V` §7.7 `:642` 那一句改写为列全今天的允许选项：`dedupingInterval`；`revalidateOnMount: false` 与 `revalidateOnReconnect: false`（读者自己负责重读的，举一两个例）；`revalidateOnFocus: true` 只给未读数与收集箱待处理数两类计数（负责人 2026-12-03，M8 §15 D1），名单在 `use-session-swr.ts`、类型与运行时两层守；其余照旧（行内改）。`use-session-swr.ts` 的说明（`:15-25`）同改。
3. 差异清单：`plane-diff.md:376`（收集箱待处理数“不在聚焦时重取”）与 `:443`（未读数）改为“聚焦时重取，与 Plane 同（M8/P5）”，或这两行已无差异即删去并在 M8 的一行里写明（T10 照实）。

**验收**：
- `use-session-swr.test.ts`：两个名字带选项 → 配置里 `revalidateOnFocus: true`、`shouldRetryOnError: false`；计数的名字不带选项 → false；名单外的名字强转带选项 → false（已有的 `:105-112`）；新文件 `use-session-swr.types.test.ts`（`archived-issue.types.test.ts` 的先例）以 `@ts-expect-error` 钉“名单外的名字带这个选项编不过”（由 `make lint-web` 的类型检查执行）。
- `fake-session-swr.ts`（32 行）的 `HandedFetch` 加可选的第三项记配置；`use-intake-counts.test.ts`、`top-navigation-root.test.tsx` 核交出了这个选项。
- 真的 SWR 一级（新文件 `use-unread-notification-count.focus.test.tsx`、`use-intake-counts.focus.test.tsx`：已有的两个文件整文件替身了 `use-session-swr`）：`SWRConfig` 的 `provider: () => new Map()`、`FakeNerve`、假时钟推过 5 秒，发 `visibilitychange`（可见）→ 读一次新的计数、页面上的数随之变；名单外的读（如 `CURRENT_USER`）不读——`C/hooks/profile-image-owner-reads.test.tsx:282-288` 照过即证其余读者不受影响。
- 页面：`h7-unread-counts-page.spec.ts:90-102` 的期望翻成“重新聚焦 → 重读、显示新的数”（`fastForward` 要过 5 秒，SWR 比的是严格的 `>`；改已有测试，回归表点名，标题 `:49` 与说明 `:30-37` 随改）；收集箱的一条放 K18 (page)（§2.14）。
- 风险：重数请求次数的故事若在挂上 5 秒之后碰到 `focus`/`visibilitychange` 会多一次计数的读——`h7` `:88`、`:169`，`h20-intake-late-pages.spec.ts:202-205`、`:265-267`（`anotherTabSignsIn` 开关第二个标签页），`h20-notification-late-pages.spec.ts:138`，`E/fixtures/mounts.ts` 的 S2 请求清单。T10 读一遍并跑它们所在的配置（`m7-pages` 的 `h7`、`h20-*` 与默认配置的 S2），撞上即照“计数可在聚焦时多读一次”改那一句的写法（只放宽对计数这一个键的次数，别的请求不放宽），记“改已有测试”。
- 变异：`t10-mut-focus-any`（运行时去掉名单的判断）→ 名单外强转的一格；`t10-mut-focus-type`（第二个重载也收 `revalidateOnFocus`）→ `make lint-web`（`@ts-expect-error` 不再有错，tsc 报未用的指令）；`t10-mut-focus-off`（两个 hook 不传选项）→ 两个 focus 文件与 h7 的翻转一句。

### 2.11 迟到的回答不盖用户此刻的地址：数据路由在途的导航（P4 §7 第 3 条、限定复审 F1；T11）

**现状**（读码，`PR` 的起草一节；没有运行，标“推断”的由 T11 Step 0 实证）：
- 守卫：`C/components/inbox/address.ts:25-27` 的 `drawnIsTheWindows`（窗口的 `pathname + search` 等于画出的）；读者是 `inbox/root.tsx:88-104` 选第一行的 effect（依赖 `useLocation()` 的对象，P4 修复轮的 M2）与 `inbox/landing.ts:91-107` 的 `leave`（比它那一次渲染画出的、P4 主控的 Ruling ⑤）；Webhook 的删除之后 `delete-webhook-modal.tsx:51` 的 `onItsPage`（窗口的路径，T2 改为照路由的匹配）。别处没有以窗口的地址守着的回答之后的导航（`PR` 起草一节的普查）。
- 应用挂的是数据路由：`WEB/app/entry.client.tsx:39-49` 的 `HydratedRouter`（SPA，`react-router.config.ts:6` 的 `ssr: false`），它以 `createBrowserHistory()` 与数据策略建 `createRouter`、画 `RouterProvider`（`RR/dom-export/hydrated-router.js:76-87`、`:149-153`）。每条路由都有 `loader`（`RR/dom/ssr/routes.js:134`），还没载入的另有 `lazy`（`:197`）；数据策略在，每次导航都先发 `navigation: loading`（`RR/router/router.js:713`）再完成（`:376`）；真有在途的一段只在载入模块的块或样式表时（`RR/dom/ssr/links.js:39-64`）。
- react-router 8.3.0：PUSH、REPLACE 在 `completeNavigation` 里先写窗口（`router.js:351-352`）再 `updateState`（`:376-391`）；POP 路由不写（`:351` 的空支）；新的导航中止在途的（`:490`）；`RouterProvider` 的状态更新在 `startTransition` 里（`components.js:143-150`）；`useNavigation()` 按 `state.navigation` 记住（`hooks.js:868-874`，`IDLE_NAVIGATION` 是一个常量），`unstable_useRouterState`（`hooks.js:1367`）同样读画出的状态；`<Router>` 按 8 个字段记住位置（`components.js:526-549`）。
- 两个洞：**M1**——链接到还在载入的路由时，导航在途的那段里窗口与画出的都还是旧地址，守卫照过，页面自己的 replace（选第一行、`leave`、删除之后回列表）开一个新的导航、中止用户的导航，用户落在第一行或列表上而不是他点的地方。**F1**——收集箱经 POP 到达、什么都没选、列表的读在外；用户 Back 到一个已载入的路由，画面在过渡里落后；列表在这段里答到、守卫拦下；用户在落后的那一页画出之前 Forward——收集箱以同一条目、同一动作再画，`useLocation()` 是同一个对象，`loading` 与完成若在同一批里画，`useNavigation()` 前后都是 idle（推断）：effect 不再跑，列表有行而无选中。
- P4 交来的修法“守卫另要 `useNavigation().state === "idle"`”不够：① 它读的是画出的状态，`updateState(loading)` 到 React 提交那个过渡之间答到的回答照过（推断）；② `leave` 与删除的后续是早先一次渲染的闭包，要读此刻的；③ 盖不住 F1。各信号在 POP → POP 时：`router.subscribe` 两次（`loading` 与完成，同步）、窗口的 `popstate` 一次（只在 POP）；`useNavigationType()`、`useLocation()` 与它的 `key` 都不变。

**设计**（§3 R8）：
1. 新 `C/lib/router-now.ts`：
   - `useRouterNow(): { state: RouterState; now: () => RouterState }`——取数据路由（`useContext(UNSAFE_DataRouterContext)?.router`；不在数据路由之下即抛，同 `useNavigation`）；`state` 经 `useSyncExternalStore(router.subscribe, () => router.state)`：路由每变一次（导航开始、完成、POP）即以同步的更新重画调用者（不在过渡里），依赖它的 effect 在提交之后再跑——不在订阅的回调里导航（那里 `navigate` 早于 `completeNavigation` 把 `pendingAction` 复位，`router.js:393`，会把 replace 弄丢；推断）；`now()` 读路由此刻的状态，给回答之后的闭包用。
   - `settledAt(state: RouterState, drawn: Pick<Location, "pathname" | "search">): boolean`（纯函数）：`state.navigation.state === "idle"` 且 `state.location` 的 `pathname`、`search` 等于画出的。读路由而不读窗口：数据路由之下路由的状态是来源（PUSH、REPLACE 完成时由它写窗口；POP 由它自己的 `popstate` 监听同步开始导航，那个监听在 `initialize` 时注册、早于任何页面，所以在途的 POP 是 `loading`；推断）；它看得见窗口看不见的在途 PUSH，也能在 `createMemoryRouter` 上测。
2. `inbox/root.tsx` 的选第一行：`if (!settledAt(state, location)) return;`，依赖加 `state`（订阅来的）——路由每变一次再判，盖住 F1；`address.ts` 的 `drawnIsTheWindows` 没有读者即删（`intakeAddress` 留着）。
3. `landing.ts` 的 `leave`：`if (!settledAt(now(), drawn) || selected !== from) return;`——`drawn` 仍是与它的 `setParams` 同一次渲染的位置（P4 的 Ruling ⑤），`now()` 是此刻的路由。
4. `delete-webhook-modal.tsx` 的成功：`now()` 的导航 idle，且 `matchPath({ path: \`${list}/${webhook.id}\`, caseSensitive: false, end: true }, now().location.pathname) !== null`（T2 的匹配，来源由窗口换成路由）；拒绝的提示照旧不看地址。
5. 四个文件的说明改实（“窗口领先画面”一段换成“路由此刻的状态”；“A memory router's address is never the window's: there it moves nothing”删去——数据路由的内存版照样会动）；代码注释引“M8 P5 spec §2.11”。
6. **测试挪到数据路由**（`useRouterNow` 在非数据路由里抛；“改已有测试”只改挂法，断言不改，回归表点名）：两个夹具 `inbox/fake-intake-page.tsx`（239 行）、`inbox/content/fake-detail-region.tsx`（178 行）改为 `createBrowserRouter(routes)` 加 `<RouterProvider>`（在 jsdom 的历史上，已有的 Back 与窗口的断言照旧；每格一个新的路由、格末 `dispose()`），随之的读者 `content/header/selection-port.test.tsx`、`content/header/triage.test.tsx`、`content/root.after-read.test.tsx`、`content/root.embed.test.tsx`、`content/root.notice.test.tsx`、`modals/accept.test.tsx`、`content/root.test.tsx` 只在它们自己另挂 `MemoryRouter` 的格里改；`inbox/root.test.tsx`（322 行，挂起的 `Loading` 元素 `:69-73` 照旧代表画面的落后）、`landing.test.tsx`、`web-hooks/delete-webhook-modal.test.tsx` 改 `createBrowserRouter`；`inbox/use-leaving-row.test.tsx`、`web-hooks/detail/webhook-detail.test.tsx`、`web-hooks/detail/takeover.test.tsx` 改 `createMemoryRouter`。先例：`C/components/browse/{detail-route,intake-redirect,route-visit}.test.tsx`。
7. **Step 0 实证**（先于改，T11 的 RED；确定性的格放新文件 `inbox/root.data-router.test.tsx` 与 `web-hooks/delete-webhook-modal.data-router.test.tsx`；在数据路由上：一条路由的 `lazy` 或 `loader` 是扣着的 Promise，代表在途；一条路由的元素以 `use()` 挂在扣着的 Promise 上，代表画面的落后；`FakeNerve` 扣着列表的读与写的回答；不睡）：
   - (a) 在途的 PUSH：收集箱什么都没选、列表的读扣着；用户的链接去一个 `lazy` 扣着的路由；列表答到 → 今天：replace、用户的导航被中止（RED）；期望：不动地址，放开 `lazy` 之后用户在他点的地方。
   - (b) 同 (a)，换成分诊确认之后的 `leave`。
   - (c) 同 (a)，换成删除 Webhook 的成功（今天：提示并回列表，RED）。
   - (d) F1：收集箱经 POP 到达、什么都没选、列表扣着；Back 到已载入、元素挂着的路由；列表答到（守卫拦下）；在那一页画出之前 Forward → 期望：收集箱以 replace 选了第一行；今天 RED。这一格另记（只记、不断言）画出的 `useNavigation().state` 在 Back 前后的值与 `router.subscribe` 的次数，作 F1“同一批里画”的证据，写进 `L/t11-signals.md`。
   - (e) 对照：没有导航时选第一行、`leave`、删除之后回列表照做（证 effect 与后续真的跑了）。
   - **判定**：(a)–(d) 在今天的代码上 RED、在上面的设计上 GREEN、(e) 两边都绿，设计即定；有一种情形做不出确定性的 RED，或设计盖不住其中之一，**停下报告主控**，不自行换信号（备选与它的残余在 §3 R8）。
- 页面：H20 (page) 的收集箱故事（`m7-pages`，`L/extra-pages.sh`）与 K12 (page) 的删除一条（`m8-pages`）照过；不加 e2e——本机与 CI 的块都从 `127.0.0.1` 立即载入，在途的一段在 e2e 里扣不住（写明）。
- 变异：`t11-mut-idle`（`settledAt` 不看 `navigation.state`）→ (a)(b)(c)；`t11-mut-no-rerun`（effect 改读 `now()`、依赖里没有路由的状态）→ (d)；`t11-mut-leave-render`（`leave` 读渲染时的 `state` 而不是 `now()`）→ (b) 里“链接在给出 `leave` 的那次渲染之后才点”的一句；`t11-mut-delete-window`（删除改回比窗口）→ (c)。依赖去掉 `state` 而 effect 仍读它的写法由 `make lint-web` 的 `exhaustive-deps` 守（`t11-mut-deps`，同 P4 的 `t2-mut-first-deps`）。

### 2.12 迟到的回答不盖用户此刻的输入：自动保存的两种竞态（M7-M8-19.1–.3；T12）

**现状**（`C/components/editor/use-confirmed-autosave.tsx`，311 行）：一个可变的 `owner`（`:32-53`）；`change`（`:173-192`）加 `revision`、`dirty = inFlight > 0 || !same(next, confirmed)`、报 `status(dirty ? "submitting" : "saved")`（页头的 “Saving” 由它来）、排 1.5 秒的定时；`send`（`:130-172`）在回答到时按 FIFO 的前提（`:153-156`：同一工作项的写按发出的次序答到，`IssueWrites.enqueueIssueChanges`）确认；规范的底的 layout effect（`:112-128`）在 `!owner.dirty || same(owner.value, initial)` 时记为干净（`:114-120`，不清定时、不报状态），否则在底变了而不是自己的写的回声时挂起为冲突（`:121-123`）；卸下时（`:89-111`）只在保留允许（`retention.canFlushOnUnmount`）时冲刷最后一次未试的输入，总是 `remember()`；再挂时从保留读出、脏即 `paused`（`:34`、`:47`），显示 `PreservedInput`（“Your unsaved input has been preserved…”）。离开的确认由调用方在 `isSubmitting` 是 `submitting` 或 `failed` 时挂上（`inbox/content/detail.tsx:63`、`issues/issue-detail/main-content.tsx:56`，`hooks/use-reload-confirmation.tsx:25-45`）。
- **19.1**：编辑器建视图时给没有 id 的块补 id，标 `uniqueIdOnlyChange`（`PKG/editor/src/extensions/unique-id/utils.ts:15-45`），描述框以 `change({…, isMigrationUpdate})`（`description-input/root.tsx:227-229`，252 行）交给 hook：输入成脏、报 “submitting”、排定时（存时带 `skip_activity`，`inbox/content/detail.tsx:119-125`；`issues/body-images.test.tsx:487` 钉着“一次迁移的写”）。这 1.5 秒之内一个评论的写（`comment.store.ts:104-120` → `refreshAuthoritative(…, { afterWrite: true })` `:46`）让工作项进入核准，`getIssueById` 在核准期间答 `undefined`（`store/issue/issue.store.ts:110-119`），详情的正文撤下（收集箱 `inbox/content/detail.tsx:68-81`、M4 详情 `issues/issue-detail/root.tsx:92`、浮层 `peek-overview/view.tsx:90`），描述的保留在核准期间不许冲刷（`issues/detail-input-state.ts:100-107`），于是迁移的值被当作用户的输入保留、再挂时挂起、显示“已保留输入”；状态在收集箱与浮层由正文之上的组件持有（`inbox/content/root.tsx:107`、`view.tsx:63`），再挂之后没有人报，页头一直 “Saving”、离开被确认挡住（M4 详情的状态在被撤下的 `main-content.tsx:49` 里，推断为复位）。
- **19.2**：第一笔在外，第二笔在外，用户改回第一笔的值（仍脏，因为有写在外）；第一笔的回答画进来，`:114` 见 `same(value, initial)` 记为干净；改回的定时到了，`send` 在 `!owner.dirty` 处返回；第二笔的回答画进来，值成第二笔，改回丢失（P6b 的 `fixi2-probe-two-out*` 修前修后同样败：期望存 `["first","second","first"]`、值 `"first"`，得 `["first","second"]`、`"second"`；日志在 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P6b-integration-20261128/payload/worktree/.superpowers/sdd/P6b-web-workspace-views/`）。
- **19.3**：产品里两个调用方——`description-input/root.tsx:142`（读者：收集箱 `inbox/content/detail.tsx:101-126`、M4 详情 `main-content.tsx:98-125`、浮层 `peek-overview/issue-detail.tsx:102-130`）与 `issues/title-input.tsx:64`（同三处）；它们的 `save` 与 `prepareSave` 都经 `issueOperations.update`/`prepareUpdate`（`issue-detail/use-issue-operations.ts:50-76`）→ `issue-details/root.store.ts:143-144` → `issue-details/issue.store.ts:149-154` → `helpers/base-issues.store.ts:73-74` → `IssueWrites.changeIssue`（`store/issue/issue-writes.ts:143-145`）→ `updateIssue`（`:102-136`）→ `enqueueIssueChanges`（`:47-90`、`:111`，每个工作项一条尾、按发出的次序）；评论的写同一个队列（`comment.store.ts:104`）。没有不排队的调用方。

**改什么**（M7-M8-19 要“改挂起的判断或重读期间保留正文，二选一并写明”：取前者的窄做法，§3 R10）：
1. **19.1，迁移不是用户的输入**：hook 加一个选项 `transient?: (value: T) => boolean`（“只由编辑器做出、再挂即再做的值”）；描述框传 `(value) => value.isMigrationUpdate === true`（用户在迁移之后再打字，值不再带它，照旧是输入）。卸下而不许冲刷时，脏的值若是 `transient` 的，不保留（保留里记干净的底）、并报 `status("saved")`（它不再有待存的）；再挂之后编辑器对重读的正文再迁移一次（一次新的 `skip_activity` 写）。许冲刷时（平常的离开）照旧冲刷。保持正文的做法不取：“核准期间撤下正文”是 store 一级、三个渲染者共用的规则，M5/P7b 的 `IssueDetailInputState`（`refocus`、提示与 `endNotice`）围着它建，属跨模块（§3 R10）。
2. **19.2，两笔在外时改回不丢**：规范的底的 layout effect 只在“值等于底、且没有一笔在外的写与底不同”时记为干净（候选：`same(owner.value, initial) && owner.writing.every((w) => same(w, initial))`，照 `send` 的 `inFlight === 1` 的道理；T12 以格定实写法，确保它不落进冲突的一支——第二笔答到时它可能已从 `writing` 拿掉，写明怎么判），否则留脏、定时照发，改回的值作为第三笔发出、最后答到。
3. **19.3**：普查进 `SR` §4.9（两个调用方、各自到队列的链）；`:155` 的前提注释末尾加“(callers: M8 P5 spec §2.12)”。
- **格**（hook 与 store 一起渲染，`issues/fake-body-images.tsx` 的 `FakeNerve` 与真的 store；`body-images.test.tsx` 已 504 行，新格放新文件 `issues/autosave-races.test.tsx`）：
  - 19.1：存着的正文有一个没有块 id 的图片（`body-images.test.tsx:487` 的摆法），开详情（收集箱与 M4 各一格）→ 迁移在去抖里 → 发一条评论、它的重读扣着再放 → 期望：没有 `content_files.input.preserved`、页头不是 “Saving”、离开不被确认挡住（`useReloadConfirmations` 没挂上），之后只发一次迁移的写。今天 RED。对照：同一窗口里用户打的字照旧保留并显示提示（`editor/autosave-retention.test.tsx:63`、`:79` 与 `body-images.test.tsx:272` 照过）。
  - 19.2：标题与描述各一格：第一笔、第二笔都扣着在外，改回第一笔的值，先放第一笔的回答、再放第二笔的 → 期望发出 `["first","second","first"]`、最后的值与 nerve 存的都是 `"first"`、没有冲突的提示。今天 RED。
- 变异：`t12-mut-transient-kept`（卸下时 `transient` 的值照样保留）→ 19.1 的提示一句；`t12-mut-transient-status`（不报 `saved`）→ 19.1 的页头一句；`t12-mut-clean-any`（干净的判断改回只看 `same(value, initial)`）→ 19.2 两格。

### 2.13 表外的分组不让版式抛错（M6-14）与退出不带 `next_path`（M3-09）（T13，两个提交）

**M6-14 现状**：`getGroupByColumns`（`WEB/core/components/issues/issue-layouts/group-columns.tsx:25-57`，326 行）在 `:56` 取表里的项 `columns[groupBy]` 就以 `scope` 调用，没有 `?.`；表是 `Record<GroupByColumnTypes, …>`（`:45-55`），`GroupByColumnTypes`（`PKG/types/src/issues.ts:20-29`）没有 `target_date`，`TIssueGroupByOptions`（`view-props.ts:15-26`）有；读者以 `as GroupByColumnTypes` 断言把差藏起来（`list/base-list-root.tsx:78`、`list/default.tsx:89-90`、`kanban/default.tsx:101-102` 与 `:114-115`、`kanban/swimlanes.tsx:287-288` 与 `:295-296`、`issue-detail-widgets/sub-issues/issues-list/root.tsx:63-64`）。经接口存下 `group_by: target_date`（服务端接受，`listvocab.go:49`）的项目页、迭代页、模块页，列表与看板一有工作项即 `TypeError`，版式的 `LayoutErrorBoundary` 只显示 “Something went wrong”。每个读者对 `undefined` 的列都已安然地什么都不画（`list/default.tsx:111`、`kanban/default.tsx:123`、`swimlanes.tsx:304`、子项的 `groups?.map` `:98`），别处没有以 `group_by` 索引的表（`issue_kanban_view.store.ts:46-53` 用 `includes`）。Plane 是 `groupByColumnMap[groupBy]?.(…)`（`plane/apps/web/core/components/issues/issue-layouts/utils.tsx:159`）。

**改什么**（`D:562` 的裁定：表外的分组不抛错、照 Plane 不渲染，其余维持——只能经接口存下、选任一分组即恢复）：`getGroupByColumns` 的参数改为 `TIssueGroupByOptions | undefined`，表改 `Partial<Record<NonNullable<TIssueGroupByOptions>, …>>`，以 `columns[groupBy]?.(scope)` 取；删去上面七处 `as GroupByColumnTypes`（类型不再要它，tsc 守住以后的表外分组）；`GroupByColumnTypes` 若因此没有读者即删（knip 报，删掉不用的）。`route-scope.test.tsx:8`、`:121` 的类型照改。

**验收**：`group-columns.test.ts`（175 行）加“`target_date` 答 `undefined`”一格；`group-consumers.test.tsx`（354 行）加列表、看板与泳道以 `group_by="target_date"`（与 `sub_group_by`）画出、不抛、正文为空三格（RED `t13-red-groups`：今天抛）；页面在 K18 (page)（§2.14：经接口存下 `target_date` 再开项目的列表与看板，没有 “Something went wrong”、控制台没有 “Issue layout crashed”，在分组面板选别的即恢复）。变异 `t13-mut-groups-call`（去掉 `?.`，加一个 `as` 让它编过）→ 三格。

**M3-09 现状**：每个退出都经 `useSignOut`（`WEB/core/hooks/use-sign-out.ts:15-30`）→ `UserStore.signOut` → `TokenManager.signOut`（`WEB/core/lib/auth/token-manager.ts:155-166`）→ `#end` → `#signedOut`，状态成 `{status: "signed-out"}`；受保护的页面上的包装层（`WEB/core/lib/wrappers/authentication-wrapper.tsx:73-76`）对已退出一律 `<Navigate to={signInPath(pathname + search + hash)} replace />`（`PKG/utils/src/url.ts:82`），登录页登录之后跟随合法的 `next_path`（`:53`、`:59`、`:87`；`use-landing.ts:38-52`）。于是在 `/beta` 退出、另一个不是 beta 成员的账户在同一个标签页登录，被带到 `/beta`（M3 收尾的浏览器核对）。同一个分支还管：别的标签页退出（`handleStorageChange` → `#switchTo(undefined)`）、续期 401、账户停用、未登录时开深链——这些是 M2 设计有意的“回到原处”（`M2-design.md:758-770` §3.18、`:1321` §7.1、A5），`a6-sign-out.spec.ts:168-171`、`i22-session-switch.spec.ts:84-87`（C12 的证据 B11）钉着别的标签页在另一个账户登录之后回到原处。

**改什么**（`D:562` 的裁定“退出时不带 `next_path`”，照字面：只管这个标签页自己的退出，§3 R9）：`TokenManager.signOut` 结束的状态带上来由（`{status: "signed-out", by: "sign-out"}`；别的结束不带），包装层对它导航到 `/`（不带 `next_path`），其余照 M2。别的标签页看到的退出、续期被拒、停用仍带 `next_path`（M2 的回到原处）；那里另一个账户登录之后可能被带到它进不去的工作区，看到“找不到”——不泄露内容，记进 §7 的告知与 v0 之后（“登录之后只在新账户进得去时跟随”）。
- 文件：`token-manager.ts`（378 行）、`authentication-wrapper.tsx`（93 行）、`token-manager.test.ts` 已 514 行——新格放新文件 `token-manager.sign-out.test.ts`（“自己的退出不带来由以外的状态”“别的结束不带 `by`”），包装层的新单测 `authentication-wrapper.test.tsx`（已退出且 `by: "sign-out"` → `/`；没有 `by` → `signInPath(当前)`）。
- 受影响的旧断言（回归表点名）：`a6-sign-out.spec.ts:97-100`（切换账户的 tabA 改 `/`，tabB 仍 `signInPath("/onboarding")`）、`:168-169`（退出的 tabB 改 `/`，tabA 不变）；`i22-session-switch.spec.ts:85`（退出的 `second` 改 `/`，`page` 不变，B11 的“回到原处”仍由 `page` 证）。
- 页面检查在 K18 (page)（§2.14）：A 在 `/beta` 经工作区切换菜单退出 → 地址恰是 `/`；不是 beta 成员的 B 在同一个标签页登录 → 落在 B 自己的工作区，从未到 `/beta`。
- 变异：`t13-mut-signout-next`（包装层不看 `by`）→ 包装层一格与 K18 那一句；`t13-mut-by-everywhere`（`#signedOut` 一律带 `by`）→ `token-manager.sign-out.test.ts` 的“别的结束不带”与 `a6` 的 tabA 一句（只在页面）。

### 2.14 K18 的故事（T14）

K18（`D:49`）要接口、数据库与页面三层证据。新文件三个（`m8-pages` 的 `testMatch` 认 `stories/<目录>/k<n>-…spec.ts`、`grep` 认 `K<n> (page)`，`E/playwright.m8-pages.config.ts`；默认配置在 chromium 里跑全部）；标题 `K18 (API): …`、`K18 (page): …`；页面故事照 P4 的收尾（`watchPage` 在第一次导航之前，`apiFailures` 恰是这条预期的失败，`oldApiRequests`、`pageErrors`、`requestsElsewhere(page, watch)`、`cspViolations` 为空，`expectQuietConsole` 按引擎写预期失败报的行）；每个性质一句 `expect.soft`；数据库断言经 `db` 夹具；时刻取运行的业务时钟的相对值（P1b spec §2.3），等待限时轮询、不睡；不改夹具（`watchPage`、`expectQuietConsole`、`requestsElsewhere` 不放宽）。
1. `E/stories/identity/k18-accounts.spec.ts`：
   - K18 (API)（邮箱）：以 `ab@bücher.de` 注册 422、字段 `email` 的 `invalid_format`，`users` 没有这一行；以 `ab@xn--bcher-kva.de` 201、`users` 恰一行；以 `cd@bücher.de` 邀请 422、`invitations[0].email` 的 `invalid_format`，没有邀请行；以 `o'brien@example.com` 邀请 201（网页与 nerve 一种规则，邀请框以前拒它）。
   - K18 (page)（邮箱）：注册页以 `ab@bücher.de` 提交——“Email is invalid”、没有 `POST`；邀请框同一句、没有 `POST`；`o'brien@example.com` 在邀请框里收、nerve 201。
   - K18 (page)（退出）：A 在 `/beta` 经工作区切换菜单退出——地址恰是 `/`；不是 beta 成员的 B 在同一个标签页登录——落在 B 自己的工作区（`/<B 的 slug>`），这一页的导航记录里没有 `/beta`（`page.on("framenavigated")` 记下的地址）。
2. `E/stories/collaboration/k18-notifications-pages.spec.ts`：
   - K18 (API)（通知与状态）：既归档又暂缓的通知在 `archived=true` 的列表里、不在 `archived=false` 的两种列表里；`archived=true&snoozed=true` 422 `not_allowed`；`archived=true` 的全部已读把它标上（数据库 `read_at`）；已归档项目的 `listStates` 对成员 200、答它的状态（与数据库的行相同）。
   - K18 (page)（已归档视图）：经接口造一条既归档又暂缓的通知，开“已归档”视图——卡在、带 “till …”；标已读之后仍在（数据库 `read_at` 不空）。
   - K18 (page)（收集箱的待处理数）：侧栏的数是 n；另一个凭据经接口新建一条收集箱的工作项；`page.clock` 推过 5 秒、发 `visibilitychange`（可见）→ 侧栏的数成 n + 1，多了恰一次 `GET …/intake-counts` 一类的读（照实写路径）。
   - K18 (page)（已归档项目的状态）：项目里一个有通知的工作项，归档项目；通知页的浮层里状态按钮是 “State: <状态名>”、停用；首页“最近”里这个工作项的行画出状态（数据库的 `state_id` 对的名）。
3. `E/stories/issue/k18-layouts-pages.spec.ts`：K18 (page)（表外的分组）：经接口存下项目列表的 `group_by: target_date`（`saveListPreferences`，`i3-list-groups.spec.ts:234-248` 的先例），开列表——没有 “Something went wrong”、控制台没有 “Issue layout crashed”；看板与 `sub_group_by: target_date` 同；在分组面板选 “State” 即恢复、数据库的偏好随之改。
- 默认套件 619 → 约 627（API 2、页面 6；T14 照实写进 `L/t14-default-total.txt`）；`m8-pages` 每个引擎 K10 2、K11 1、K12 6、K18 6（照实）。
- e2e 的变异（每条 `make build` 在命令里，跑完再 `make build` 回到入库的代码）：`t14-mut-web-unicode`（`checkEmailValidity` 收非 ASCII 的域名）→ 注册页那一句；`t14-mut-invite-pattern`（邀请框加回旧 `pattern`）→ `o'brien` 那一句；`t14-mut-signout-next`（包装层不看 `by`）→ 退出那一句；`t14-mut-matches`（`matches` 改回比暂缓）→ 已归档视图“标已读之后仍在”；`t14-mut-focus-off`（`use-intake-counts.ts` 不传选项）→ 待处理数那一句；`t14-mut-row-no-read`（“最近”的行不读）→ 首页那一句；`t14-mut-states-filter`（`states.sql` 加回过滤，重生成）→ 浮层与 API 的状态两句；`t14-mut-sql-and`（`inbox.sql` 改回相与，重生成）→ API 的列表一句；`t14-mut-groups-call`（去掉 `?.`）→ 版式一句。
- 不进 e2e 的（P6 的允许类别）：M6-18（任务：River 的周期任务，没有用户的写，Go 的单测与组合测试证）；M7-M8-19 的两种竞态与 §2.11 的在途导航（纯界面的时机：在 e2e 里扣不住在途的块与 1.5 秒去抖之内的重读，单测以 hook 与 store 一起渲染证，§2.11、§2.12）；M7-M8-07.4（锁序，组合测试）。

### 2.15 文档、检查点 1 与分支 CI 2（T15；Step 1–3 由实现代理做，Step 4–5 是主控的）

- `docs/v0/frontend-changes.md` §3.2 加 P5 的几条：通知已归档视图的过滤（`matches`）、状态 store 的回落守护与两份取新的（`:313` 的标签一行补状态）、首页“最近”读已归档项目的状态、两类计数的聚焦重取、自己的退出不带 `next_path`、表外分组不抛、收集箱与删除之后的守卫读路由、自动保存的迁移与改回。
- `docs/v0/plane-diff.md` 四·行为：列出状态（已归档的项目，T8 已加）；通知的 `archived` 与 `snoozed`（T7 已改 `:361`）；计数的聚焦（T10 已改 `:376`、`:443`）；邮箱的规则（Plane 的 Django `EmailValidator` 收国际化域名，nerve 只收 ASCII、国际化域名以 `xn--` 来，加一行）；退出之后的 `next_path`（Plane 的退出回到登录页的根，T15 读 `plane/` 核实之后写；与 Plane 同则不登记）。
- 三份交接的“处理结果（M8/P5）”：`H3` §2 的两条（M3-08、M3-09，关闭）、`H6` 的 M6-M8-14、-18（关闭）、`H7` 的 M7-M8-07.4、-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1（关闭；-24、-26 的“负责人的决定”写在条下：2026-12-03 §15 D 选 (1)、(1)、i）。
- `D:524` 照进度；`D` 的别处若与实施不符，照实行内改并写进 `SR` §8（行数照实，`L/t15-design-lines.txt`）。
- `SR` §1–§8（§6 写 server 三路、web 两片、e2e 两片的实测余量；§7 照 §5）。
- **检查点 1 与分支 CI 2**：照 §2.16。

### 2.16 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（本段动 Go、契约与生成物，九张收据都算数）；`L/final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K10、K11、K12、K18 的页面）；之后 `L/extra-pages.sh <前缀> <基>` 在本段改了它们的产品代码时补跑别的配置（收集箱 `m7-pages` 的 `h8`–`h11`、`h20` 的 `-intake`；通知 `m7-pages` 的 `h2-h4`、`h5`–`h7`、`h17`、`h20` 的 `-notification`；`m4-detail`；版式 `m4-list` 与 `m6-pages`；三个引擎，webkit 单独 `--workers=2`；检查点 1 时 `<基>` 是 `8308569d`，终检时是检查点 1 的 HEAD）。快核 `L/cp1-quick.sh`（基线 `8308569d`）十项，各名单都以 `git diff 8308569d..HEAD` 记、同一种写法比：
  - `<p>-default-list`：`L/t14-default-total.txt` 的数（T14 照实）。
  - `<p>-e2e-scope`：`e2e/` 的改动恰是 `L/t14-e2e-files.txt`（T14 提交之后记、主控核：回归表点名的已有故事 `M` 与 T14 的三个 `A`）。
  - `<p>-web-scope`：`web/` 恰是 `L/t13-web-files.txt`（T13 之后记）。
  - `<p>-server-scope`：`server/`、`api/` 恰是 `L/t8-server-files.txt`（T8 之后记：T4–T8 的文件与生成物）。
  - `<p>-ci-scope`：`.github`、`turbo.json`、`tools/go-test-shard.sh`、`Makefile` 不变。
  - `<p>-migrations`：`server/migrations` 不变。
  - `<p>-deps-scope`：各 `package.json`、`pnpm-workspace.yaml`、锁文件、两份 `go.mod` 与 `go.sum` 不变。
  - `<p>-keywords-scope`：`tools/keywords.json` 的差恰是 phase 一行。
  - `<p>-oxlint-scope`：根的 `.oxlintrc.json` 只有 `+` 行、恰是 `L/t9-oxlint-lines.txt`（T9 加的 `use-row-states.ts`）。
  - `<p>-design-lines`：`D` 的行数等于 `L/t15-design-lines.txt`。
- **检查点与 CI**：0（T3 之后）；mid（T8 之后，主控：`gates.sh mid`——后端改完、网页改之前，三路 bootstrap 的增量当场以 `L/p5-margin.py` 重算）；分支 CI 1（T14 之后）；1（T15）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **每个提交都绿**：后端的 Task（T4–T8）提交之前 `make gen-check`、`make lint-go` 与它们碰到的包的 `go test`（bootstrap 的新测试与改到的测试以 `-run` 限定，另跑它们所在的一路 `make test-shard SHARD=<k> SHARDS=3`），契约改了的 Task 另跑 `make lint-web`、`make test-web`（生成的类型）；网页的 Task（T2、T6、T7、T9–T13）提交之前 `make lint-web`、`make knip`、`make test-web`；改到已有 e2e 故事的 Task 跑那几个文件（默认配置 chromium 与所在的页面配置三个引擎）；碰到关键词的跑 `node tools/keywords.mjs`。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；web 的假时钟从配置的 2026-12-01T04Z 起；Go 用世界的时钟；e2e 的 `snoozed_till` 等取运行时钟的相对值。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN；本机 WebKit 单独 `--workers=2`；e2e 装浏览器慢照 C4（负责人 2026-12-10 维持）；别的红先查根因。
- **CI 的余量**（P4 spec §2.12 的方法；`L/p5-margin.py` 由 `p4-margin.py` 改写、加上 server 三路的作业与 bootstrap；起草时 `draft-margin-dry` 增量 0 的输出即下表的“底”）。样本是 P4 的五次 CI（`A/ci-ci1`、`ci-ci2`、`ci-fin`（红：e2e (1) 一条失败）、`ci-fin2`、`ci-main`，都在映像 20261129.29.1，没有慢映像的样本）；两种估法取较大的：最快的样本 × 慢 runner 的倍数 1.27–1.30（web 1.7）+ 增量 × 1.30（web 1.7）；最慢的样本 + 增量 × 同一倍数。期限的八成：server 作业 1200 秒（25 分钟）、bootstrap 960 秒（`go test -timeout 20m`）、web 1200 秒、e2e 1680 秒（35 分钟）。

| 作业 | 样本（秒） | 底（增量 0） | 本段的增量（估，依据） | 估计 |
|---|---|---|---|---|
| server (0) 作业 | 656–831（Test 519–651） | 853（56.9%） | 非 bootstrap 的包约 +5 秒（`shared` 的两个、`issue/app`、`notification/domain` 的单测） | 约 860（57.3%） |
| server (0) bootstrap | 307.204–343.318 | 399（33.3%） | 已有测试里加的格约 +2 秒（D2 的列表与全部已读，按名字的哈希落哪一路照实） | 约 402（33.5%） |
| server (1) 作业 | 648–849（Test 621–814） | 849（56.6%） | 同下一行 | 约 878（58.5%） |
| server (1) bootstrap | 597.705–781.344 | 781（65.1%） | 新顶层测试三个都落第 1 路（`L/shard-of.py`：桶 52、48、47）：规划 16 行约 8–12 秒、资产 4 行约 6–12 秒（CI 上 `TestEachIssueWriteLocksItsProjectFirst` 26 行 12.09 / 13.07 秒、`TestAssetContentLockOrder` 1.59–3.68、`TestAssetCopyProjectLockOrder` 4.09–8.87），纯单元的一格约 0；取上界 +24 秒 | 781 + 24 × 1.30 = 812（67.7%） |
| server (2) 作业 | 602–751 | 783（52.2%） | 已有测试里加的格约 +2 秒 | 约 786（52.4%） |
| server (2) bootstrap | 551.445–673.945 | 717（59.7%） | 同上 | 约 720（60.0%） |
| web (1) | 459–663（Unit 347–518） | 780（52.0%） | 新的单测文件 11 个（T9 2、T10 3、T11 3、T12 1、T13 2；T2、T6、T7 只在已有文件里加格）与挪到数据路由的 15 个（每个约多 0.1–0.3 秒的建路由），本机约 +30–60 秒，最坏全落一片 × 1.7 ≈ +100 | 880（58.7%） |
| web (2) | 429–617（Unit 401–596） | 729（48.6%） | 同上 | 829（55.3%） |
| e2e (1) | 857–1148（绿的最慢 1148） | 1148（54.7%） | 新故事 8 条（本机每条 4–8 秒），按文件分片、最坏全落一片：8 × 8 × 1.30 ≈ 83；改到的已有故事几乎不变（h7 的翻转多一次读） | 1231（58.6%） |
| e2e (2) | 893–1209 | 1209（57.6%） | 同上 | 1292（61.5%） |

  都在八成之下；最高是第 1 路的 bootstrap 约 67.7%。**停法**：mid（T8 之后）以 `cp0` 与 `mid` 的三路 bootstrap 之差、T13 之后以 `t3-test-web` 与 `t13-test-web` 之差、T14 之后以 `t3-e2e-json` 与 `t14-e2e-json` 每条之差，当场以 `L/p5-margin.py --server … --web … --e2e …` 重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像）。任一作业或 bootstrap 过八成（`p5-margin.py` exit 1）即停下、写成负责人的问题，不自行改分路、期限或作业结构，也不为挑路给测试改名。

- **受影响的旧测试与测试一侧的入口（总表）**（消息或行为变的已有测试逐个点名；别的断言要变，先停下报告）：

| 处 | 改法 | Task |
|---|---|---|
| `BS/project_write_locks_test.go`（426 行）的 `writesOnAProject` | 内联的三个标签换成读 `ownLockOrder` 的一行，净行不增；`TestWritesOnAProjectAreEachShape` 照过 | T4 |
| `SV/modules/planning/app/freeze_cycles.go` 的循环与 `failures` | 改调 `shared.EachProject`；`freeze_cycles_failures_test.go` 三个单测断言不改 | T5 |
| `SV/modules/issue/app/auto_archive_test.go` 的 `TestAutoArchivePropagatesEveryPortFailure`（`:211-222`） | `line("Event", bob)`、`line("Event", dave)` 两格照“越过失败”改期望（`acme` 提交）；别的七格不改 | T5 |
| `SV/modules/issue/app/trim_versions_test.go` | 若有“第一个失败即停”的期望，照新语义改（T5 读了照实记） | T5 |
| `SV/shared/email_test.go` 的 `TestValidEmail`（`:34`、`:42` 移到不合格）与 `TestNormalizeEmail`（`:13`） | 照规则 P | T6 |
| `SV/modules/workspace/domain/invitation_test.go:29` | `elodie@exämple.com` 换 ASCII 的地址 | T6 |
| `PKG/utils/src/string.test.ts` 的 `checkEmailValidity` 两格（`:42-69`） | 照 P 重核，不同的行写明（例如 `email@localhost` 由拒变收） | T6 |
| `E/stories/identity/a2-sign-up-refused.spec.ts:32-45` | 照 P 重核（P 收引号形式，预期不变；变了即停下报告） | T6 |
| 通知：`domain/filter_test.go:74-81`、`:157-158`；`adapter/postgres/inbox_test.go:182`、`:185-186`；`mark_read_test.go:66`；`app/mark_all_read_test.go:48-56`；`adapter/http/notifications_test.go:110`、`:198-199` | 照新语义（`archived=true` 含暂缓中的；两者同真 422） | T7 |
| `C/components/workspace-notifications/card/actions.test.tsx:15-18`、`C/store/notification/filters.test.ts:213-229`、`:243-250` 的说明 | 改实“nerve 不在任何视图里列出” | T7 |
| `BS/permission_matrix_states_test.go:41-43`、`:116-141` | 去掉“已归档答空”的特例 | T8 |
| `BS/project_visibility_test.go` 的 `TestListingWorkspaceStatesIsListingEachProjects`（`:67-96`） | 先核已归档的列得出，再从并里去掉它 | T8 |
| `SV/modules/project/adapter/postgres/states_test.go` 的 `TestListStates`（`:228-231`） | 已归档的 Ops 答它的五个状态 | T8 |
| `E/stories/project/p6-states.spec.ts:63`、`:198-212` | 已归档的 Ops 列出它的状态 | T8 |
| `C/components/home/widgets/recents/rows.test.tsx:120-123` | 改为“读这个项目与它的状态之后画出” | T9 |
| `E/stories/collaboration/h17-recent-visits-page.spec.ts`（384 行）`:246` 的标题与 `:278` | 已归档项目的行带状态；净行不增 | T9 |
| `C/lib/use-session-swr.test.ts`（只加格）、`C/lib/fake-session-swr.ts` 的 `HandedFetch`（加可选的第三项）、`use-intake-counts.test.ts` 与 `top-navigation-root.test.tsx`（加“交出了这个选项”） | 已有断言不改 | T10 |
| `E/stories/collaboration/h7-unread-counts-page.spec.ts:30-37`、`:49`、`:90-102` | 翻成“重新聚焦 → 重读、显示新的数”（`fastForward` 过 5 秒） | T10 |
| 数次数的故事（`h7` `:88`、`:169`，`h20-intake-late-pages.spec.ts:202-205`、`:265-267`，`h20-notification-late-pages.spec.ts:138`，`E/fixtures/mounts.ts` 的 S2 清单） | T10 跑它们；撞上即只对计数这一个键放宽次数，记“改已有测试” | T10 |
| 收集箱与 Webhook 的 13 个测试文件与 2 个夹具（§2.11 第 6 项） | 挂法改数据路由，断言不改 | T11 |
| `C/components/inbox/address.ts` 的 `drawnIsTheWindows` 的读者 | 随删 | T11 |
| `E/stories/identity/a6-sign-out.spec.ts:97-100`、`:168-169`；`E/stories/issue/i22-session-switch.spec.ts:85` | 自己退出的那个标签页改为 `/`；别的标签页仍 `signInPath(…)` | T13 |
| `C/components/issues/issue-layouts/` 的七处 `as GroupByColumnTypes` 与 `route-scope.test.tsx:8`、`:121` 的类型 | 删断言、改类型；断言不改 | T13 |
| Go 的契约与生成物 | `make gen` 重生成，`gen-check` 守 | T6–T8 |

## 3. 局部裁定

- **R1 设计的内联修订**（起草，已做）：`D:457` 的“在 `asset` 只盖复制与内容”的出处后补“`:18` 驱动的是读 `resolveAssetContent`，不是四个写之一，P5 spec §2.4”，行末加本 spec 与 plan 的链接（P4 一行的写法）；`D:524` 写“进行中（2026-12-10）：起草 spec 与 plan（15 个 Task，T1、T2 是 P4 交来的），待预检”；`D:609` 的“网页不用改。”改为“通知页的浮层不用改，首页“最近”的工作项行要读这个项目的状态（M7-M8-26.3 在 i 之下的验收，P5 spec §2.9；做不做是 P5 spec §7 的问题 1）。”。三处都是行内改，`D` 前后都是 771 行。§12 的“约 12”不改（实数 15 写在本 spec 末与 §14 的进度行）。
- **R2 两个目录驱动的锁序测试与一处名单**：`writesOnAProject` 的排除今天是内联的三个字符串，没有东西核被排除的写在别处有测试（`D:457`、`H7:153-154` 的缺口）。照 `issue` 的先例给 `planning`、`asset` 各一个目录（行即数据、完整性在碰数据库之前核），再把排除收成一处名单、名单的每个标签对一个目录，以一格纯单元的测试守“排除即有目录”——接线一级的性质有接线一级的守卫。不把三个标签的写并进 `writesOnAProject` 的断言：它们的第一把锁不是工作区的 `FOR SHARE`（规划只锁项目行，资产先锁调用者的 `users` 行），并进去就得改那个测试的契约。测试与产品代码的锁序不符时不改断言：停下报告（`D:5` 的高风险或跨模块）。
- **R3 三个周期任务共用 `shared.EachProject`**：冻结（M6/P8 修过）、自动归档（M6-18）、截断描述版本（读码见到、不在任何交接里）三份一样的循环；照 M6-18 只改自动归档会把 `failures` 复制成第二份。抽到 `internal/shared`（`archtest` 许 app 层导入），冻结的单测照过即证纯搬移；截断描述版本一并改是同一个缺陷（一个项目失败、后面的项目这一轮都不截），改法与证据同自动归档。跨模块（`shared`、`planning`、`issue`）但每处只改一个循环，P2a 抽清理分页器的先例（`D:557` 请主控确认）：**请主控确认**；主控若只许改自动归档，`each_project.go` 改为 `issue/app` 里的私有帮手、冻结与截断不动，截断进 v0 之后。
- **R4 邮箱的规则 P**：`D:549` 只说“只收 ASCII 的域名”；一个谓词要两种语言写得一样，规则就得两边都写得出、对得上。P 是服务端今天的规则去掉 Unicode：域名只 ASCII（国际化域名以 `xn--` 来）；本地部分本来就只 ASCII，`ı`、`ſ` 只是 Python 的 IGNORECASE 带进来的两个（`email.go:43-47`），一并不收，于是整个地址都是可打印的 ASCII，两边的大小写折叠也一样（Go 把 `İ` 折成 `i`、JS 折成 `i̇`）；修剪取 ASCII 空白（Go 的 `TrimSpace` 与 JS 的 `trim` 对 U+0085、U+FEFF 相反）。`localhost` 与 IP 字面量服务端今天收，留着（网页随之收，§7 的告知）。两边同不同由一份向量钉住（`api/testdata/` 的先例），不在契约里加 `pattern`（第三份规则）。
- **R5 `archived=true` 与 `snoozed=true` 同真 422**：负责人选“列出”：`archived=true` 列全部已归档的。`snoozed` 若在 `archived=true` 时照样收而不起作用，接口的调用者以为筛了、其实没筛；照 `tab=mentions` 给了 `type` 的先例拒（`not_allowed`）。`snoozed=false`（默认，网页照发）在 `archived=true` 时不起作用、不拒，于是静态的默认值与它的目录守卫不动。全部已读的同名两项是同一个 `Filter`，同义。
- **R6 D3 的“只读”、首页的行与证据的位置**：“只读地列出”= 列出、页面上不给写（浮层对已归档项目本来就停用属性）；状态的写在已归档项目上 M3 起就允许（3.19），i 没有要求服务端拒，本段不加拒。首页“最近”的行要读已归档项目的状态才满足 26.3 在 i 之下的验收（`H7:435` 的“读这个项目的状态列表，一格单测核”），这是网页的改动，与 `D:609` 的“网页不用改”不符：照实改设计（R1），并问负责人（§7 的问题 1；负责人选不做即删去 §2.9 第 3 项，26.3 写理由关闭）。26.1 的页面核对放 K18 (page)（默认套件与 `m8-pages`，CI 里跑），不放 `E/acceptance/`（只在 `m6-acceptance` 里跑、不进 CI）。
- **R7 状态与标签的两份取新的**（17.2）：`V` §7.7 的“一个实体有几份副本时显示 nerve 最后回答的那一份”是全应用的规则，视图、项目、迭代、模块的 store 都照做，状态与标签 store 是剩下的两个；`ReconciledByKey.answeredAt` 的计数器是模块级的、跨 store 可比，改动小。主控可撤（撤则 17.2 写“维持：目录与项目的列表多在同一次外壳的读之内答到，错开的窗口小”关闭）。
- **R8 守卫读路由此刻的状态**（§2.11）：P4 交来的 `useNavigation().state === "idle"` 读画出的状态，有提交之前的空当、给不了回答之后的闭包、盖不住 F1；窗口看不见在途的 PUSH。数据路由此刻的状态（`router.state`）三样都看得见，`router.subscribe` 在每一次变化时通知，测试能在 `createMemoryRouter` 上做。代价：拿路由要经 `UNSAFE_DataRouterContext`（react-router 8.3.0 导出，不在语义化版本的承诺里；`unstable_useRouterState` 读的也是画出的状态，不够）——只在 `C/lib/router-now.ts` 一处用，版本锁定，换版本时类型检查先报；**请预检特别看**。备选：(i) 窗口加画出的 `useNavigation()` 加 `popstate` 时再核——不用 `UNSAFE_`，残余是 `loading` 提交之前的空当（写进 §5 的已知限制）；(iv-b) 选第一行不写地址（选中取 `inboxIssueId ?? first`）——改 P5a spec 的 2.6、R5、R14 与 e2e 的期望，是产品的改动，要负责人。
- **R9 M3-09 照字面**：`D:562` 的裁定是“退出时不带 `next_path`”。只管这个标签页自己的退出：别的标签页看到的退出、续期被拒、停用仍带 `next_path`，是 M2 设计有意的“回到原处”（§3.18、§7.1、A5），`a6-sign-out.spec.ts:168-171` 与 `i22-session-switch.spec.ts:84-87`（C12 的证据 B11）钉着。那里另一个账户登录之后可能被带到它进不去的工作区，看到“找不到”，不泄露内容；“登录之后只在新账户进得去时才跟随”（`H3:34` 的另一种做法）进 v0 之后（§5、§7 的告知）。
- **R10 自动保存 19.1 取窄做法**：“重读期间保留正文”要改 store 一级的“核准期间不给工作项”（三个渲染者共用，`issue.store.ts:117`）与 M5/P7b 围着它建的 `IssueDetailInputState`，跨模块、动已钉住的设计；“改挂起的判断”全面地改会撞上 `autosave-retention.test.tsx:63`、`:79` 与 `body-images.test.tsx:272` 钉着的“核准期间保留用户的输入”。窄做法：只对编辑器自己做出、再挂即再做的迁移不挂起（`transient`），用户的输入照旧保留。

## 4. 验收标准

- [ ] A1 T1：`SR4` §9.3–9.5、F3、§5 三行与状态行，数与原件相符；`D:523`、`D:594` 的一句；`H7` 11.5 关闭；P4 spec 与 plan 照实、抬头完成；phase `M8/P5`；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：F2 两句；`onItsPage` 照路由的匹配（大小写、尾斜杠、子路由）；RED/GREEN、两个变异。
- [ ] A3 T3：619、web 的文件数与两片的名单、bootstrap 的名单与新测试的路、三份起草核对的复核、`t3-test-web`、`t3-e2e-json`、`t3-margin-dry`；检查点 0 全 0。
- [ ] A4 T4：两个目录驱动的锁序测试（20 行，完整性先于数据库）、`ownLockOrder` 与它的纯单元一格；`project_write_locks_test.go` 净行不增；五个变异；20 个写的锁序表写进 `SR` §4.3。
- [ ] A5 T5：`shared.EachProject` 与三格；冻结纯搬移、自动归档与截断越过失败；`TestAutoArchivePropagatesEveryPortFailure` 两格照改；四个变异。
- [ ] A6 T6：规则 P 两边、`api/testdata/email-address.json` 两边读、邀请框一种规则；契约四处的说明与生成物；M2 设计 4.2 一句；`TestUsersCommandErrors` 一行；四个变异。
- [ ] A7 T7：契约、`newFilter`、两条 SQL、网页的 `matches`；P1c、M7 设计与差异清单的一句；单元、组合与 store 的格；四个变异。
- [ ] A8 T8：契约、`states.sql`、三处注释；权限矩阵、可见、适配器与 p6 的改实；M3 设计与差异清单；两个变异。
- [ ] A9 T9：回落的守护、两份取新的（若主控不撤）、浮层的格、首页的行（若负责人不改）；`.oxlintrc.json` 一行；五个变异。
- [ ] A10 T10：`useSessionSWR` 的两层守卫、两个 hook、`V` §7.7 一句、差异清单两行；单元、类型、真 SWR 的两个文件；H7 (page) 翻转；三个变异。
- [ ] A11 T11：Step 0 的五种情形与 `L/t11-signals.md`；`router-now.ts`、三处守卫、`drawnIsTheWindows` 删去；15 个测试文件挪到数据路由（断言不改）；四个变异与 lint 一个；H20 (page)、K12 (page) 照过。
- [ ] A12 T12：`transient` 与报状态、干净的判断；`autosave-races.test.tsx` 的四格与对照；19.3 的普查；三个变异。
- [ ] A13 T13：`getGroupByColumns` 的类型与 `?.`、七处断言删去；`by: "sign-out"` 与包装层；新单测；a6、i22 三处；四个变异。
- [ ] A14 T14：K18 (API) 与 (page) 在默认配置（chromium）与 `m8-pages` 的三个引擎都过；数据库断言；`L/t14-default-total.txt`；九个 e2e 变异各失败在那一句；余量当场重算。
- [ ] A15 T15：前端改动清单、差异清单、三份交接 17 行的处理结果、`D:524`、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十项与 `extra-pages.sh`；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P4 §7 第 3 条（数据路由在途的导航，连同限定复审的 F1）→ §2.11；§9 的末句（9.3–9.5、C4 的决定）→ §2.1；限定复审的 F2、O1 → §2.2，F3 → §2.1；`A/extra-pages.sh:24` 只按路径列 `g15-module-list-page` → 本段的 `L/extra-pages.sh` 不列规划的页、`SR4` §9.5 记一句。
- **给 P6**（对等）：K18 两版都有（API 与 page，数据库断言在各自的文件里）；M6-18、M7-M8-19、§2.11 与 M7-M8-07.4 不进 e2e 的理由（任务、纯界面的时机、锁序）照 §2.14 末一条；H7 (page) 的聚焦一条由“不重读”翻成“重读”。
- **给 P7b**（部署文档）：邮箱的规则（ASCII、国际化域名以 `xn--` 来）进 README 的“安装”一段（建第一个账户时）。
- **给 P8**：`SR` §6 的余量实测作 P8 余量验收的对照；`UNSAFE_DataRouterContext` 在升级 react-router 时要重核（发布前清单一行）。
- **v0 之后**（`D:437` 的清单，T15 写进 `SR` §7）：别处同族的“回答之后导航”21 处（以挂载、会话或范围守着，在途的 PUSH 仍会被中止，`PR` 起草一节的名单）；别的标签页看到的退出、续期被拒与停用之后另一个账户跟随 `next_path`（“只在新账户进得去时跟随”）；自动保存在核准期间撤下又再挂之后，保留的用户输入的页头状态（再挂之后没有人报状态，M4 详情复位、收集箱与浮层停在 “Saving”）；R8 若取备选 (i)，`loading` 提交之前的空当。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T7、T8、T10、T15）：列出状态——Plane 对已归档项目不列（`plane/apps/api/plane/app/views/state/base.py:37`），nerve 对有效成员照列；通知的 `archived` 与 `snoozed`——T7 读 Plane 的通知视图核实之后写（Plane 相与则登记 nerve 的“`archived=true` 含暂缓中的”）；两类计数的聚焦重取——今天的差异行（`:376`、`:443`）删去或改为“同 Plane”；邮箱——Plane 的 Django `EmailValidator` 收国际化域名，nerve 只收 ASCII、国际化域名以 `xn--` 来；退出之后的 `next_path`——T15 读 Plane 的退出核实，与 Plane 不同才登记。`docs/v0/frontend-changes.md` 的几条见 §2.15。

## 7. 给负责人

**须负责人决定**（主控以 AskUserQuestion 问；T9 之前要有答案）：
1. **首页“最近”的工作项行对已归档项目画状态，要网页多读两次**。负责人 2026-12-03 选的 D3 i 写的是“改 `listStates` 的语义，网页不用改”；对通知页的浮层成立（网页本来就读项目的状态），对首页“最近”的行不成立：首页只读工作区的状态目录，目录不含已归档的项目，行要状态就得先读这个工作项的项目（看是不是成员）、再读它的状态（每个出现在“最近”里的已归档项目各两次读）。M7 交接 26.3 在 i 之下的验收要它画出来。选项：
   - (a) **画**：首页对 store 给不出状态的行读项目与它的状态（只对已归档项目的行多读，按权限取数）；`rows.test.tsx` 与 H17 (page) 各一句随之改（§2.9 第 3 项）。
   - (b) **不画**：首页的行对已归档项目照旧不画状态，26.3 写理由关闭（浮层照 i 画）；§2.9 第 3 项删去。
   - 起草人的倾向：(a)（i 的本意是已归档项目的状态读得到；多的读只在“最近”里有已归档项目时才发生）。

**告知负责人**（起草人的裁定，预检核过）：
- **邮箱的规则 P**（R4）：网页与 nerve 同一个谓词——除了 `D:549` 已告知的“Unicode 域名 422”，网页此后也收 nerve 本来就收的 `email@localhost`、`[IP]` 字面量、`xn--` 的顶级域与邀请里带撇号的地址（邀请框以前拒）；本地部分的 `ı`、`ſ` 两边都不收；首尾只修剪 ASCII 空白。
- **`archived=true&snoozed=true` 改为 422**（R5）：以前只列既归档又暂缓的，现在 `archived=true` 已含它们，这一组合拒掉免得调用者误以为筛了。
- **截断描述版本的任务一并越过失败的项目**（R3）：不在任何交接里，同一个缺陷；主控若只许改自动归档即不做。
- **M3-09 只管自己的退出**（R9）：别的标签页看到的退出之后，另一个账户登录仍可能被带到它进不去的工作区、看到“找不到”（M2 的“回到原处”）；进 v0 之后。
- **CI 的余量**：§2.16 的估计至多约 67.7%（第 1 路的 bootstrap），本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**（撞上才问，主控报）：任一作业或 bootstrap 在本段的 CI 上过八成；锁序测试查出某个写的产品锁序不对、要改产品的锁（跨模块）；T11 的 Step 0 有一种情形做不出确定性的 RED 或设计盖不住（R8 的备选要换）；要加依赖；e2e 因本段红。

**规模**：15 个 Task（T1–T15；T15 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要拆到 16 以上，照“P5a 后端与 P4 的回填（T1、T3–T8：回填、基线、锁序、逐项目提交、邮箱、通知的已归档、`listStates`）与 P5b 网页（T2、T9–T15）”拆：P5a 自成一段可合并（服务端与契约的改动各带网页一侧的生成类型与 `matches`、邀请框，契约的语义与网页同一个提交），P5b 以 P5a 的合并为基线。
