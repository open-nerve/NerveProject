# M8 / P5：正确性、安全与负责人的取舍（阶段记录）

> 状态：已完成（2026-12-11）。合并 `8439bdcf`（`--no-ff`），main CI 48673620241 attempt 1 七个作业全绿（§9.5）；15 个 Task 照 plan，整分支审查之后另有修复轮四个提交与本记录的 `f8ccba41`（§1、§9.2）；检查点 1（`248161ae`）全过——快核两张 exit 1 是主控脚本的规则错，改规则之后 `cp1b-*` 十张都 exit 0——分支 CI 2（48652026858）七个作业全绿（§5）；整分支审查可以合并（Critical 0、Important 0、Minor 4），四条都在修复轮修（§9.1–9.2）；限定复核修复照实、可以合并（Critical 0、Important 0、Minor 0，两条 Nit，§9.3）；终检 `fin` @ `f8ccba41` 23 张收据都 exit 0，最终分支 CI 48667860607 七个作业全绿（§9.4）。检查点 1 与分支 CI 2（§5 的一行与作业表、§6 的实测）、§9 的引言与 §9.3–9.5 由 P6 的 T1 照归档台账回填（2026-12-12）；限定复核的 N1 由 P6 的 T1 改（spec `:108`、plan `:131` 之后各一行），N2 与观察 ③（`reactivate-member` 的 `--slug`）由 P6 的 T2 做。T1–T14 做完（§1 的表，分支 HEAD `bdc515b7`），T15 的 Step 1–3 照台账写 §1–§8（分支 CI 1：48635136147 在 `bdc515b7` 七个作业全绿）。T1 做完 P4 的回填：P4 阶段记录的状态行、§5 的作业表三行（最终分支 CI 第一次 48461827367 的红、第二次 48470089973、合入后的 main CI 48473953391）与它们的出处、核与占期限、§7 第 3 条的一句（限定复审 F1）、§9.2 末段（F3）、§9.3 限定复审、§9.4 终检与最终分支 CI（含红之后编辑器等待的两个提交 `41d18a6b`、`f939de55`）、§9.5 合并、main CI 与归档、§9 末负责人 2026-12-10 对 e2e 余量的决定；P4 spec 的状态行、§2.10 与 §2.12 的 `e2e-scope` 一句、回归表加一行、§4 的 A1–A11 勾上并带出处，P4 plan 的抬头；设计 §14 的 P4 一行（`D:523`）完成、§15 C4（`D:594`）加负责人维持的一句；`H7` 的 M7-M8-11.5 关闭；phase 改 `M8/P5`；建本记录的骨架（§8 的 T1）。
>
> - **文档**：[P5 spec](../specs/P5-correctness.md)、[P5 plan](../plans/P5-correctness.md)，预检 [re-115](../../../reviews/re-115-M8P5预检.md)（修正后可执行，严重 0、重要 6、次要 17、观察 10，逐条见 re-115 §6）与限定复核 [re-116](../../../reviews/re-116-M8P5预检复核.md)（修正后可执行，严重 0、重要 2、次要 4、观察 7，逐条见 re-116 §6）；负责人 2026-12-10 定 spec §7 的问题 1、2（都取 (c)）；主控确认 R3、R7，主控对 re-115 m4 ② 与 re-116 重要 1、2 的 Ruling 都在 `PR`。
> - **基线与分支**：基线 main `8308569d`（P4 的合并，`8308569d171e043eec91d1e7a3282aaba2399387`，父 `7ca1fae2`、`f939de55`，树与 `f939de55` 相同；main CI 48473953391 attempt 1 全绿），分支 `codex/m8-p5`；设计的修订、spec 与 plan 的提交 `2d49a685`（起草，`2d49a685fe9b08e1c7a2ec101c58621f9d1803af`）、`0dfaf05b`（re-115 的修正与负责人的问题 1、2，`0dfaf05b85dbf4203693dfea0ba030973b47743b`）、`f733b01c`（主控对 re-115 m4 ② 的 Ruling，`f733b01ca252203842006412886dda0bb3ece686`）、`166533eb`（re-116 的修正，`166533eb6df23da210e2dc424056298fd030c3e9`）。
> - **台账**：`.superpowers/sdd/M8-P5-correctness/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P4 回填与 §8 的 T1；T2–T14 只写台账；T15 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；整分支审查与修复轮写 §9.1–9.2（修复轮的实现者照台账写）；限定复核之后本段不再提交（主控的 Ruling，`PR:528`），检查点 1 与分支 CI 2（§5、§6）、§9 的引言与 §9.3–9.5（限定复核、终检与最终分支 CI、合并、main CI 与归档）由下一段（P6）的 T1 照归档台账回填（同 P4 由本段的 T1 补记）。
> - **缩写**：同 spec（`SR4` = P4 阶段记录 [P4-web-pages-review.md](P4-web-pages-review.md)，`A` = P4 的归档台账，`H3`、`H6`、`H7` = M3、M6、M7 的收尾交接，`RR` = react-router 8.3.0 的 `dist/development/lib/`）。

## 1. 方法与范围

照 `D:457` 与 spec §1：把 K18（`D:49`）做全——自动归档越过失败的项目、表外的分组不让版式抛错、邮箱一种规则、登录之后不跟随别人的 `next_path`、自动保存的两种竞态、§15 D 的三件；`planning`、`asset` 的每个写各有锁序测试；另做 P4 交来的 T1（回填、C4 的决定、phase）与 T2（限定复审的 F2、O1），和 P4 交给本段自己的一件（数据路由在途的导航与 POP → POP，限定复审 F1，T11）。

做法同 P4：每个 Task 由主控派一个实现代理（简报 `L/implementer-brief.md`），照 plan 的步骤先 RED、再 GREEN、再变异与门禁，最后以明确的路径提交；台账只追加，每一条检查经 `L/run-check.py` 留收据（命令、秒数、exit、HEAD、输入前后的哈希），每一个变异经 `L/mutate.py`（锚点恰一处、跑完还原、`restored=yes`），作废的收据不删、以新标签重跑。主控在每个 Task 之后读台账与提交，写“T<n> 收”一行与它的 Ruling。检查点 0 在 T3 之后、mid 在 T8 之后（`L/gates.sh`）、分支 CI 1 在 T14 之后；检查点 1 与分支 CI 2 是 T15 的 Step 4–5（主控）。本段没有加依赖、没有迁移，没有动 CI 的预算、期限与作业结构。

| Task | 做什么（spec 节） | 提交 | 文件，行 | 台账 |
|---|---|---|---|---|
| 起草 | spec 与 plan；预检 re-115 的修正与负责人的问题 1、2；主控对 re-115 m4 ② 的 Ruling；限定复核 re-116 的修正 | `2d49a685fe9b08e1c7a2ec101c58621f9d1803af`、`0dfaf05b85dbf4203693dfea0ba030973b47743b`、`f733b01ca252203842006412886dda0bb3ece686`、`166533eb6df23da210e2dc424056298fd030c3e9` | 3 +696 −3；4 +622 −231；3 +28 −22；3 +369 −50 | `PR:6–56` |
| T1 | P4 的回填、C4、phase、本记录的骨架（§2.1） | `8dbe43c56c18ea5af25e38e8cb76d4fbfed9ecd9` | 7 +160 −23 | `PR:60–74` |
| T2 | 限定复审的 F2、O1（§2.2） | `148f872ed1bd28b4022deabc5ba7e700fa5f13e0` | 3 +44 −15 | `PR:75–86` |
| T3 | 基线与起草核对的复核，只出台账（§2.3） | — | 0 | `PR:90–110` |
| T4 | `planning` 与 `asset` 每个写的锁序测试（§2.4） | `f4a003b21720c4e34a731f4e64c668215c7122d7` | 4 +722 −31 | `PR:112–135` |
| T5 | `shared.EachProject`，三个周期任务越过失败（§2.5） | `111f763e7e78e0988ff04756c191398650688da1` | 7 +408 −149 | `PR:136–154` |
| T6 | 邮箱一种规则（§2.6） | `d7549771fd3ccae9e9743cf988119b3067d5b1f2` | 19 +446 −111 | `PR:156–193` |
| T7 | `archived=true` 也列暂缓中的（§2.7） | `4577ed805c78e9c57b3c359ac90fff6b5d653857` | 24 +189 −97 | `PR:197–229` |
| T8 | `listStates` 对已归档项目的成员照列（§2.8） | `35610971ac815a35be96b941eed7b032901eb3c6` | 16 +105 −65 | `PR:233–262` |
| T9 | 状态 store 的回落守护、两份取新的、首页“最近”的 (c)（§2.9） | `fc6aadb20ba44b2beacb6801f5dfbb3963c029cc` | 19 +584 −61 | `PR:268–308` |
| T10 | 两类计数的聚焦重取（§2.10） | `2a84fb0a4384a71220aa6138d91ea944f795ec15` | 13 +353 −33 | `PR:313–338` |
| T11 | Step 1 挪到数据路由；实证与 `router-now.ts` 的守卫（§2.11） | `65c90e7128a6a299b2e00e0d571edef1ed87886a`、`43f40e5f4df948939ba53fe995e330196eb8e53b` | 9 +176 −145；9 +906 −77 | `PR:343–371` |
| T12 | 自动保存的迁移与改回（§2.12） | `96333276e9d441adac3dbc58127ed8d97f8d0390` | 4 +272 −8 | `PR:372–398` |
| T13 | 表外的分组（M6-14）；登录之后的 `next_path`（M3-09）与注册页的 `trimEmail`（§2.13） | `f5f4666202f41434cd26b5b28b54a173fdd4c9ed`、`1d3a760ed8436a0541067dd47fc07024727a5c0e` | 10 +61 −32；9 +252 −27 | `PR:399–440` |
| T14 | K18 (API) 与 (page)（§2.14） | `bdc515b71bad5633e0984ef6d76e8bc7fd11e023` | 5 +813 | `PR:444–479` |
| T15 | 本记录 §1–§8、17 行交接的处理结果、spec 与 plan 的改实、`D:524`、前端改动清单、差异清单、两处说明（§2.15） | 本记录所在的提交 | 11 个文件 | `PR:480` 起 |

起草与 T1–T14 合起来（`8308569d..bdc515b7`，`t15-diff-totals`）：148 个文件 +6883 −857。`web/` 77 个（新 14、改 63）+2797 −413，其中测试与夹具 39 个 +2211 −197、产品 37 个 +572 −205、生成的 `schema.gen.ts` +14 −11；`e2e/` 8 个 +840 −23（新的是夹具 `fixtures/route-modules.ts` 与 K18 的四个故事，改的是 H17、H7、P6 三个故事）；`server/` 39 个 +1468 −344（测试 20 个 +1163 −90；新的是 `shared/each_project.go` 与它的测试、`bootstrap` 的三个锁序测试文件）；`api/` 6 个 +186 −35（新 `api/testdata/email-address.json`）；`docs/` 16 个 +1589 −41；`tools/keywords.json` 一行（phase）、根的 `.oxlintrc.json` 两行。README、Makefile、`.github`、`turbo.json` 与锁文件都没动。

## 2. 设计条目 → Task

交接 17 行（M3-08、M3-09，`H3:33-34`；M6-14、M6-18，`H6`；M7-M8-07.4、-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1，`H7`）与 P4 交来的三件。每行的处理结果写在交接里（§7）。

| 条目 | 做法 | spec 节 / Task | 提交 | 验证 |
|---|---|---|---|---|
| P4 的回填、C4、phase（`SR4` §7 第 3 条、§9 的末句） | `SR4`、P4 spec 与 plan、`D:523`、`:594`、`H7` 11.5 的回填；C4 维持；phase `M8/P5` | §2.1 / T1 | `8dbe43c5` | `t1-p4-numbers` 等（§8 的 T1） |
| 限定复审 F2、O1 | landing 与删除框的说明；删除之后“在它的页上”照 `matchPath`，不分大小写、`end: true` | §2.2 / T2 | `148f872e` | RED `t2-red-o1-2`，两个变异 |
| 限定复审 F1 | 守卫读数据路由此刻的状态（`router-now.ts`） | §2.11 / T11 | `65c90e71`、`43f40e5f` | (a)–(f) 两种配置，K18 (page) 的在途导航 |
| M7-M8-07.4 | `planning` 16 个写、`asset` 4 个写的目录驱动锁序测试 | §2.4 / T4 | `f4a003b2` | 16 + 4 行与纯单元一格，五个变异 |
| M6-M8-18 | `shared.EachProject`，三个周期任务经它 | §2.5 / T5 | `111f763e` | 帮手三格、任务一级三格，七个变异 |
| M3-08 | 规则 P：Go 与网页一个谓词、一份向量 | §2.6 / T6、T13 | `d7549771`、`1d3a760e` | 向量两边、一致性探针、K18 |
| M7-M8-24.3（§15 D2） | `archived=true` 含暂缓中的，两者同真 422 | §2.7 / T7 | `4577ed80` | 组合测试、`matches`、K18 |
| M7-M8-26.1、.2、.4（§15 D3 的 i） | `listStates` 对已归档项目的有效成员照列 | §2.8 / T8 | `35610971` | adapter、矩阵、可见测试、K18 |
| M7-M8-26.3（负责人的 (c)） | 首页“最近”：一次已归档项目列表、每个成员项目一次状态 | §2.9 / T9 | `fc6aadb2` | `archived-rows.test.tsx`、H17、K18 |
| M7-M8-27.1、-17.2 | 状态 store 的回落守护；两个 store 取 `answeredAt` 较新的 | §2.9 / T9 | `fc6aadb2` | catalog 两个文件，三个变异 |
| M7-M8-24.1、.2（§15 D1） | `FOCUS_READS` 两个名字开聚焦重取 | §2.10 / T10 | `2a84fb0a` | focus 两个文件、类型、H7 的翻转、K18 |
| M7-M8-19.1、.2、.3 | `transient`；干净的判断计入在途的写；普查 | §2.12 / T12 | `96333276` | `autosave-races.test.tsx`、五个变异、`t12-census` |
| M6-M8-14 | `getGroupByColumns` 的 `?.`，删去七处断言 | §2.13 / T13 | `f5f46662` | 四格、K18 |
| M3-09（负责人的 (c)） | 登录之后 `followedNextPath`，退出照旧带 `next_path` | §2.13 / T13 | `1d3a760e` | 8 格 RED、三个变异、K18 |
| K18 的接口与页面 | 四个故事、一个夹具 | §2.14 / T14 | `bdc515b7` | 默认 628 条、`m8-pages` 三个引擎、13 个变异 |
| 文档 | 17 行的处理结果、spec 与 plan 改实、清单 | §2.15 / T15 | 本记录所在的提交 | §8 的检查 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定；起草与预检的处置照 re-115 §6、re-116 §6 与 `PR` 里主控的 Ruling（R3、R7 的确认，re-115 m4 ②，re-116 重要 1 的 (a) 与重要 2）。

- **T1**（P4 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p4-numbers.py`，照 `A/t1-pb-numbers.py` 与 `A/t1-merge-facts.py` 改写成一份档案；`summary.txt` 另以 `L/ci-summary.py` 重算，`t1-ci-summary-fin`、`-fin2`、`-main`），与 spec §2.1 的起草核对逐个相同。唯一不符是第 3 项的“P5 的 `L/extra-pages.sh` 不列规划的页”：它确实没有 P4 的 `g15-module` 一行，但版式一行在 T13 改 `issue-layouts/` 时按 `planning/` 目录跑 `m6-pages`，拆出的新文件在内（re-115 §3.10 已记）——`SR4` §9.5 照脚本写。
  - 引文按所在文件自己的缩写写：`SR4` 里 P4 的台账是 `L`、台账的行是 `PR:<n>`（`A` 在那里是 P3b 的归档），所以 F3 一句写 `L/fx-test-web.log` 与 `PR:467`，不照抄 spec 的 `A/progress.md:467`；P4 spec 里 P4 的阶段记录是 `SR`，§2.10 的一句写 `SR` §9.4。
  - P4 spec §2.10 加的一句照实写“五个故事文件里的七处”（`h20-intake-keys` 1、`h10-intake-accept` 3、`h10-intake-embed` 1、`h20-intake-pages` 1、`g15-module` 1，`A/progress.md:486`、`:500`），不写 spec §2.1 第 6 项的“五处”。
  - P4 spec §4 的出处照实写两处与条文不同的跑法：A1 的 K11 在 P4 的 T1 只跑了默认配置的 chromium（主控的派法），三个引擎在检查点 1；A2 的页面故事照 P4 主控的派法跑的是全部收集箱的页面故事、chromium 重复五次，不是“H20 与 chromium 重复十次”（`A/progress.md:93`）。条文一字不改。
  - `SR4` 另改两处，都在第 2、3 项的范围之内、留着即是新的不实：§9 的引言（原写“由下一段的 T1 回填”）与 §5 的作业表之后加“最终分支 CI 与合入后的 main CI”一条（出处、映像、核与三次的占期限，spec 的“占期限各补一句”）；§9.2 的 F3 一句另记最终分支 CI 的 web 两片 3856 + 3560 = 7416（与实现者看到的数相同，`A/ci-fin`）。
- **T2**（`PR:79`、`:86`）：landing 的说明里 “unseen by the guard” 挂在 push 与 replace 一边、“a pending Back is in the window already” 放在句末，引文写 “(M8 P5 spec §2.11)”——spec 的替换串原地换入会让 “unseen by the guard” 挂到 Back 上、意思反过来；主控接受这一语序。
- **T3**（`PR:92`、`:110`）：两片的名单以真跑的 `vitest run --shard=k/2` 的 JSON 取（`list` 不分片，同 P4 的 T3）。三件与起草不符，T3 只记、交主控，主控的 Ruling（`PR:110`）：
  - ① T11 另挪 `web-hooks/deliveries/deliveries-list.test.tsx`（它在 `MemoryRouter` 里画 Webhook 详情页，删除弹窗的 hook 无条件调用，加 `useRouterNow` 即抛）：T11 17 个文件、挪 9 个；
  - ② 同族的“回答之后导航”另有 4 处 push（`use-open-workspace.ts:23` 的 `done` 与 `failed`，`issue-detail-quick-actions.tsx:91`、`:103`、`:126`），照起草对另外 21 处的做法交 v0 之后（误落页面是体验、不是数据正确），共 25 处；`authentication-wrapper` 的 `<Navigate replace>`（照登录态在渲染时重定向）与换主题之后的整页重载不是这一族，写明理由、不列；
  - ③ spec §2.4 锁表两行的档与计数照实（archiveCycle 由无到部分、deleteCycle 由只串行到部分，1/6/5/8），T4 的 `planningTables` 加 `states`（转移在项目锁之后先读它），并照删除的订阅者同一事务另锁的表核。
  - 另记：plan T7、T8 的 `-run` 里 `TestMarkingAllRead`、`TestWorkspaceLabels` 不是完整的测试名，作为前缀照配（`PR:96`）。
- **T4**（`PR:115–120`、`:128`、`:135`）：规划的行把 plan 的 `target`/`body` 并成一个在扣表之前建好的 `request`；抓取的等待复用已有的 `waitModuleLinkCrawl`（spec 起草时以为没有）；“进不进写闸门”逐行核，不只核两个偏好；`waits`/`mode` 照代码（两个创建 `ACCESS EXCLUSIVE`，转移等 `states`）；`planningTables` 19 张（不含 `users`、`webhook_deliveries`）；`ownLockOrder` 照 spec 的类型，参数今天不读；每行的清理在放开扣表之后等这一行发出的写都答完（不等则失败的一行的写漏进下一行，变异的证据不在它自己的一行）。主控接受 `project_write_locks_test.go` 426 → 405 行（过 400 但净减）；`writesOnIssues` 与 `writesOn(ops, "issue")` 同义，交整分支审查（§7）。
- **T5**（`PR:152`、`:154`）：变异在 plan 的四个之外加三个（逐项目的事务、只计提交了的、`ctx` 的错误在最后）；“每个任务都经帮手”不另做变异——`t5-mut-stop` 一处落到三个任务各自的“越过”格即是接线的证据；archtest 接受帮手放在 `shared`（只导入标准库）。
- **T6**（`PR:166–172`、`:185`、`:193`）：
  - 规则 P 的“要求可打印的 ASCII”由结构的每个字符类都是可打印的 ASCII 实现，不另写一道循环（另写则 `t6-mut-unicode` 成了等价变异）；Go 的字符类保留 `A–Z`（`TestValidEmail` 里两行大写的 IP 字面量不在回归表里、不能翻），TS 先折后核；两边的谓词由 `t6-agree` 证同一。
  - `string.test.ts` 以包目录为基的相对路径读向量（utils 的测试跑在 jsdom 里，`import.meta.url` 不是 file 的）；`invite-modal.test.tsx` 改 jsdom 环境、bücher 一格真画（静态渲染画不出提交之后的错误），已有六格断言不改；`fields.tsx:42` 给删除按钮起名的 `trim()` 不改（不是发出的地址）；旧账户的 `set-email` 一段放 `TestUsersCommands` 末尾（`TestUsersCommandErrors` 末尾核账户名单恰三个）；`invitation_test.go` 的 Unicode 地址换同一个域名的 `xn--` 写法。
  - 变异在 plan 的六个之外加五个（钩子不修剪、`validate` 恒真、IPv6 的 `::` 可不代任何组、两边各一个打破一致的）。
  - 主控的 Ruling：注册页 `password.tsx:172` 的 `.trim()` 收头上的 U+00A0、U+FEFF 而邀请框拒，交 T13 改用 `trimEmail`（RED 一格、变异一个、T13 文件 +1）。
- **T7**（`PR:198–204`、`:225`、`:229`）：同真的拒是另一个函数 `archivedAndSnoozed`，排在布尔值本身的问题之后（错误次序 tab、type、read、archived、snoozed）；两条 SQL 照 spec 的式子；列表的新格放在 “snoozed” 一格之后（放在中间会改它已有的期望）；变异另加错误次序与“给了 `snoozed=false` 也拒”两个。`page-state.tsx`、`view-menu.test.tsx` 的两处旧理由不在 T7 的文件表上，交 T15（本段的两处说明）。
- **T8**（`PR:237`、`:260`、`:262`）：可见测试加“每个矩阵账户：已归档项目的状态恰在他是有效成员时列得出”一句与帮手 `isMember`（矩阵的已归档列没有访客，spec 不加列，re-115 o5）；M3 设计 `:913` 一并行内改；变异另加“不判授权”“访客不许读”两个。主控简报里“已归档项目的状态的写一律仍拒”是笔误：M3 设计 3.19 起已归档项目的管理员可写它的状态，spec §2.8 第 4 项、R6 本段不加拒，照 spec 做。
- **T9**（`PR:275–277`、`:296–300`、`:306`、`:308`）：hook 的签名收 `undefined`（在 `RecentsWidget` 的 early return 之前、每次渲染都调）；已归档、是成员的判断读 `getProjectById`；“最近”里的工作项行与项目行都算。实现者在 H17 (page) `:305-308` 停下报告：首页以项目页的键读了已归档列表，约 1 秒之后故事进项目页，SWR 两秒之内同键去重、不再发，那一步只剩时机。主控的 Ruling（`PR:296`）：① H17 去掉到项目页再回来的一趟，另加“首页恰一次 `GET …/projects?archived=true`”的正断言；② `state.store.test.ts:215-217` 两个读对调（它的假目录不列 web 的状态，nerve 对已加入的项目永不如此答，断言不变）；③ `recents/issue-row.tsx` 的 `IssueState` 说明改实。文件 19 个（`fake-project-lists.ts` 没用到）。
- **T10**（`PR:336`、`:338`）：变异另加三个（`Set` 一层、名单封闭、e2e 一条翻转 H7 的句子）；`t10-mut-focus-off` 以嵌套的 `mutate.py` 改两个 hook，外层 exit 0 是内层的退出码，判据看内层的收据（exit 1）；“撞上时”的故事一个都没撞上，文件 13 个。
- **T11**（`PR:351`、`:369`、`:371`）：(b) 的 `leave` 由详情的替身收下（测试取用户按下之前那次渲染给的 `leave`），真的分诊在数据路由上由 `triage.test.tsx` 证，`t11-mut-leave-render` 也杀它的 H20 两格；“像应用”的配置取先 `await` 一个微任务的 `dataStrategy`；`t11-mut-location` 在收集箱的格上死于无尽的 replace 循环（React 的 “Maximum update depth exceeded” 与 worker 的 OOM），第一次全量运行挂住、由实现者收掉，改为有界的两次（逐格的失败在 `router-now.test.ts`，台账工具 `L/t11-bounded.py`）；`root.test.tsx:176` 的 Back 一步改为不 `await`（Step 1，不是断言）；`landing.test.tsx` 两格的标题随新情形改写；(d) 的诊断经 vitest 的 `annotate` 记在 verbose 日志里、不断言。
- **T12**（`PR:376–379`、`:395`）：判“迁移”取“最后一个值带 `isMigrationUpdate`”（迁移只在建视图时）；丢掉 `transient` 的值只在“保留不许冲刷”时；19.2 取依赖次序的窄做法（react-dom 19.2.8 在 `act` 之内也以微任务处理同步的更新，store 同步收下回答、底在同一个微任务里画出），由 `t12-mut-order` 钉住；19.1 的页头一句在收集箱里以读扣着时离开的确认核（扣着时两个页头不画）。19.3 的普查不在 T12 的文件表上，交 T15（§4.9）。
- **T13**（`PR:402`、`:421`、`:438`、`:440`）：M6-14 的三格放进已有的 `group-consumers.test.tsx`（383 行，plan 的“过 400 即放新文件”没触发）；注册页在 `onChange` 里 `trimEmail`、`checkEmailValidity` 判字段的值（`a2-sign-up-refused.spec.ts:43-45` 钉着字段里即去掉空白，答案与“原样的输入”相同）；`followedNextPath` 的第三个参数不收 `undefined`（列表到了才调）；跟随时 `useLanding` 答 `none`、由包装层照 M2 跟随。“找不到”页的退出没有已有的故事，以台账之外的一次性探针在三个引擎核过并配一个变异，正式的一句由 T14 写。
- **T14**（`PR:448`、`:475–477`）：在途导航先在 WebKit 实跑，没有 H8 那样的警告（收尾之前多等 8 秒的探针 0 条），不跳；`next_path` 一条里 B 以 `moveWithinApp` 去 `/beta`（`page.goto` 会取消 B 落地之后还在外的读，firefox 抽到一次 `NS_BINDING_ABORTED`）；“全都跟随”的变异即 `t14-mut-follow-any`，“找不到”页退出那一句另配 `t14-mut-signout-next`；版式一条不经登录表单、每种分组各自新载入；通知页的浮层是 region “Preview”；walt 的一句照实写为他的“最近”为空；Webhook 删除之后库里核 `deleted_at IS NOT NULL`（软删）。

## 4. 证据

### 4.1 P4 交来的

**P4 的回填**（T1，spec §2.1）：见 §8 的 T1 与 §3 的 T1。

**限定复审的 F2 与 O1**（T2，spec §2.2）：`inbox/landing.ts` 与 `web-hooks/delete-webhook-modal.tsx` 的两句说明照实（在途的链接时窗口仍是原处）。删除之后“在不在它的页上”由比字符串改为 `matchPath({ path, caseSensitive: false, end: true }, …)`：照路由自己的规则，不分大小写、任意个尾斜杠、不含子路由（`delete-webhook-modal.tsx` 85 → 89 行）。`delete-webhook-modal.test.tsx` 5 → 7 格，`shown()` 的路由表加投递记录子路由一条（`PR:76`）；RED `t2-red-o1-2` 恰红大小写一格（`t2-red-o1` 是包没建的作废），子路由一格今天即过、钉 `end`；`t2-mut-o1-case`、`-o1-end` 各死在自己的格（`PR:78–84`）。

**F1**（数据路由在途的导航与 POP → POP）：见 §4.9 的 T11。

### 4.2 基线

- **数**（T3，`PR:91–108`）：默认套件 619 条（206 个文件，`t3-default-list`）；vitest 677 个文件（`t3-vitest-files`），两片以真跑取：339 个 / 3856 条与 338 个 / 3562 条，相交 0、并 677（`t3-vitest-shard-1`、`-2`、`t3-vitest-shard-lists`）；bootstrap 875 个顶层测试，三路 224 / 300 / 351，名单 cksum 与 P4 终检逐字相同（`t3-go-shards`）；三个新顶层测试 `TestEachPlanningWriteLocksItsProjectFirst`、`TestEachAssetWriteTakesTheAccessLockOrder`、`TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog` 落桶 52、48、47，都第 1 路（`t3-shards`），不与已有的重名；本机 `make test-web` 104.2 秒（`t3-test-web`）；默认配置整套 619 passed（4.8 分，`t3-e2e-json`，每条时长存在 `L/t3-e2e.json`）；余量的底与起草的干跑逐字节相同（`t3-margin-dry`）。
- **起草核对的复核**：锁序表逐写读测试（`t3-lock-census-2`，`L/t3-lock-census.md`）——四档 1/6/5/8，与起草的表、句子都不一（§3 的 T3 ③）；邮箱的分歧表逐条相同（`t3-email-census-2`，探针 `L/probes/t3-email/`）；`useConfirmedAutosave` 两处调用、8 + 7 个文件的挂法、21 处导航的行、以窗口地址守着的两处都与起草相同（`t3-callers`），另见的 `deliveries-list.test.tsx` 与 4 处 push 交主控（§3 的 T3 ① ②）。
- **检查点 0**（主控，`148f872e`）：九张收据都 exit 0（§5 的表），bootstrap 287.038 / 466.272 / 522.718 秒，`cp0-build-e2e` 619 passed（4.7 分）（`PR:111`）。

### 4.3 锁序

- **目录**（T4，`PR:114–120`）：`BS/planning_write_locks_test.go`（390 行：`planningWrites` 16 行，每行 `waits`、`mode`、`gate`；明表 `planningTables` 19 张；`ownLockOrder`、`writesOn`、`landsOnAProject`；纯单元 `TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog`），探针的接线拆到 `planning_write_locks_world_test.go`（107 行）；`BS/asset_write_locks_test.go`（215 行，`assetWrites` 4 行）。`waits`/`mode` 照代码：createCycle `cycles`、createModule `modules`、transferCycleIssues `states` 都 `ACCESS EXCLUSIVE`（锁下先读那张表），别的迭代、模块、链接的写扣各自的表 `SHARE`，两个偏好扣各自的偏好表 `SHARE`（项目锁 `FOR SHARE`、不经闸门）。
- **性质**（每行）：先核目录与契约里这个标签的写一一对应（在碰数据库之前，`t4-mut-planning-row-missing` 0.06 秒即停）；再扣住 `waits` 的表，核这一笔写等在 `projects` 上、所等的语句是项目锁、强度对、扣着时没写任何表（`requestWrittenTables` 为空）。规划另逐行核写闸门：经闸门的 14 行等在 `projects` 上时，同项目第二笔经闸门的写答 `server_busy`、它自己仍等着；两个偏好在那笔经闸门的写之后也等在 `projects` 上、不答 `server_busy`；放开之后都照答（`PR:117`）。资产的两个两事务的写：completeAsset 两个事务各五步，duplicateAsset 第一个事务五步、第二个六步（源与副本两条 `file_assets` 按 id，`PR:122`）。纯单元一格核 `writesOnAProject` 排除的标签恰是 `ownLockOrder` 的键、两个目录与契约对上；`writesOnAProject` 改读 `ownLockOrder` 的键（`project_write_locks_test.go` 426 → 405 行），`TestWritesOnAProjectAreEachShape` 照过。
- **结果**：今天的代码上全绿，没有一个写在项目锁之前写或锁别的，没有产品的发现（`t4-planning-locks-2`、`t4-asset-locks-2`、`t4-tag-catalog-2`；`-count=5` 的 `t4-repeat-2`）。秒数：单跑与 `-count=5` 规划 4.13–8.87、资产 1.74–4.27、纯单元 0.06–0.07；第 1 路里 4.84、5.02、0.06（`PR:129`、`:133`）。`t4-shard1` 的抬头是 878 个中的 303 个（875 + 3、300 + 3），本机第 1 路 bootstrap 466.272 → 493.127 秒（`PR:132`）。

### 4.4 逐项目提交

- **帮手**（T5，`PR:140–141`）：`server/internal/shared/each_project.go`（72 行）的 `EachProject`：一个项目一个事务，失败只回滚它的、接着做后面的；交回的错误至多五条、各带项目 id，其余只计个数；`ctx` 结束即停，交回此前的失败并把 `ctx` 的错误接在最后；数只计提交了的。`failures` 与它的上限由 `freeze_cycles.go` 原样搬来；冻结（173 → 123 行）是纯搬移（`t5-freeze-tests-unchanged`：两个测试文件字节不变），自动归档（110 → 111）、截断描述版本（68 → 64）都经它；`EachProject` 的读者恰三个任务（`PR:141`）。
- **格**：帮手一级 `each_project_test.go` 三格（越过、`ctx` 结束、上限）；任务一级的 RED（`t5-red`）在旧代码上五格失败：`TestAutoArchiveGoesOnPastAFailedProject`、`TestAutoArchiveStopsAtItsContextsEndWithTheFailuresBefore`、`TestTrimVersionsGoesOnPastAFailedProject` 与 `TestAutoArchivePropagatesEveryPortFailure` 的 Event 两格（改期望：`acme` 提交）；GREEN `t5-shared`、`t5-issue-app`、`t5-planning-app`、`t5-archtest`、`t5-lint-go`（`PR:139`、`:142`）。上限只在帮手一级证（re-115 m8 ②）。组合测试 `t5-bootstrap`（23 个顶层测试）与补跑的 `t5-bootstrap-jobs`（截断与周期任务六个，plan 的 `-run` 配不上它们，`PR:149–151`）照过。

### 4.5 邮箱

- **规则 P**（T6，`PR:157–176`）：在原始输入上只修剪首尾的 ASCII 空白、要求整个地址是可打印的 ASCII、只把 `A–Z` 折成小写；Go 的 `NormalizeEmail`、`ValidEmail`（`server/internal/shared/email.go`）与网页的 `checkEmailValidity`、新的 `trimEmail`（`web/packages/utils/src/string.ts`）。向量 `api/testdata/email-address.json`（133 行：38 收、72 拒、14 对规范化）两边逐行读（`TestEmailAddressVectors`；`string.test.ts` 的 “rule P on api/testdata/email-address.json” 两格）。契约（`identity.yaml`、`workspace.yaml`）的说明加一句；M2 设计 4.2 改实。
- **两边同一**：`t6-agree` 100207 个输入（向量、T3 的 33 行、re-116 的 16 个、种子 20261210 的随机地址与字面量）0 处不同；`t6-ascii-same` 281371 个 ASCII 输入上新旧 `NormalizeEmail` 与 `ValidEmail` 逐个相同——ASCII 的调用者不变。`NormalizeEmail` 的 13 个调用方逐个判过（`PR:176`）：非 ASCII 的注册、邀请与 `nerve users create` 422 `invalid_format`，登录当作找不到（401）。
- **邀请与注册页**：邀请框去掉自己的 `pattern`、改由 `validate` 经 `checkEmailValidity`，钩子发出之前逐行 `trimEmail`（`invite-modal.test.tsx` 两格：`o'brien@example.com` 照发且修掉首尾的 ASCII 空白；`ab@bücher.de` 不发、显示键）；注册页 `onChange` 的 `trim()` 换成 `trimEmail`（T13，`password.test.tsx` 两格）。
- **旧账户**：`t6-set-email`——直接插入的 `ab@bücher.de` 账户以 `set-email` 找得到、改到 `xn--` 写法、输出 “revoked 0 sessions”（`PR:177`）。
- **回归表点名的旧测试**照 P 改（spec §2.16 的 T6 各行）；`a2-sign-up-refused.spec.ts` 照过、没有改（`t6-a2`），W4、W1 照过（`t6-w4-w1`）。

### 4.6 通知的已归档

- **语义**（T7，`PR:208–210`）：`archived=true` 列全部已归档的（含暂缓中的），`snoozed` 只管未归档的；两者同真 422 `not_allowed`（在 `snoozed` 上），由新函数 `archivedAndSnoozed` 在布尔值的问题之后给出。列表与全部已读两条 SQL 同一条规则（`queries/inbox.sql:21`、`mark_read.sql:26`）。契约的说明与 422 清单、P1c 合同 `:48-51` 与 M7 设计 `:88` 行内改，差异清单 `:361` 照实。
- **网页**：`store/notification/filters.ts` 的 `matches` 在已归档视图不比暂缓；`viewOffers` 不改（页面仍不造这种通知）。产品代码里发这两个参数的只 `listQuery`、`markAllBody`，两个开关互斥、从不发同真；e2e 里没有一条发同真（`PR:224`）。
- **格**：RED 三个标签在旧代码上失败（`t7-red-go`、`t7-red-bootstrap`、`t7-red-web`）；GREEN `t7-go`、`t7-bootstrap`、`t7-web-2`、H5/H6 (page)、第 0 与第 1 路、`t7-gen-idem`、`t7-gen-check`（`PR:205–227`）。

### 4.7 已归档项目的状态与两个 store

- **服务端**（T8，`PR:240–262`）：`listStates` 去掉隐藏已归档项目的过滤（与 `listLabels` 同形），授权不变（`findAndDecide`、`state.list`）；工作区的状态列表仍不含已归档项目。RED：`TestListStates`（adapter）与矩阵的 `listStates, archived / archived_project_admin` 一格、可见测试的前提（`t8-red-adapter`、`t8-red-bootstrap`）。可见测试另核每个矩阵账户“已归档项目的状态恰在他是有效成员时列得出”。M3 设计 `:119`、`:538`、`:913`、`:1524` 行内改，差异清单 `:626` 加一行。已归档项目的状态的写照 M3 设计 3.19 不变（矩阵四行照过）。
- **状态 store**（T9，`PR:274`）：`getProjectStates` 只对已加入且未归档的项目回落到目录（`joinedAndUnarchived`），不是成员或已归档的给 `undefined`；两个 store 的私有 `listsOf` 按 `answeredAt` 取较新的一份，单个的 `stateMap`、`labelMap` 同理；`project.store.ts` 加 `unarchivedProjectIdsOf`（619 行，净行 0）。
- **首页“最近”**（负责人的 (c)）：`recents/use-archived-member-projects.ts`（41 行）等地址的工作区的未归档项目列表答到，之后对“最近”里不在那张列表的项目以项目页的键读一次已归档项目列表（`useArchivedProjectsFetch(slug, wanted)`），交出 `member_role` 不为空的；`recents/archived-project-states.tsx`（21 行）每个 id 恰一次 `useSessionSWR(["PROJECT_STATES", id])`——1 + N 次读，按键去重；两个新文件进 `.oxlintrc.json` 的 `swr` 限制。浮层不用改（`peek-overview/archived-state.test.tsx` 两格：状态名由那一个读决定）。
- **格**：RED `t9-red` 在旧代码上 11 格失败、27 格过（`PR:272`）；GREEN `t9-web` 22 个文件 272 格；H17 (page) 默认 chromium 与 `m7-pages` 三个引擎、H20 (page) 的请求集不变、S2 照过（`PR:291`、`:302`）。

### 4.8 聚焦重取

- **做法**（T10，`PR:318`）：`use-session-swr.ts`（47 → 81 行）的 `FOCUS_READS = ["NOTIFICATION_UNREAD_COUNT", "INTAKE_COUNTS"]`；两个重载——第一个只收这两个名字、`revalidateOnFocus: true`，第二个照旧（别的键的对象字面量 TS2769）；运行时在 `config?.revalidateOnFocus === true && FOCUS.has(fetch[0])` 时才铺。两个 hook 传字面量。`V` §7.7 `:642` 列出全部允许的选项；差异清单 `:376` 方向反过来、`:443` 聚焦的半句同 Plane。
- **格**：RED `t10-red` 5 格与 `t10-red-types`（TS2561 等）；GREEN `t10-web` 30 格、`t10-types`；H7 (page) 的翻转（`:90-105`，`fastForward("00:10")`）默认 chromium 与 `m7-pages` 三个引擎；`t10-counted` 计请求次数的故事三个引擎与 S2 都不用放宽（`PR:316–332`）。

### 4.9 导航与自动保存

- **挪到数据路由**（T11 Step 1，`65c90e71`，`PR:345–349`）：9 个文件（两个夹具与 7 个测试，`createBrowserRouter` 5 个、`createMemoryRouter` 4 个），断言不改；`t11-moved-2` 40 个文件 427 格全过（= 基线）。`root.test.tsx:176` 的一步改为不 `await`（§3）。
- **实证**（`PR:350–352`）：新 `inbox/root.data-router.test.tsx`、`web-hooks/delete-webhook-modal.data-router.test.tsx`，每格在两种配置（无 loader；像应用，先 `await` 一个微任务的 `dataStrategy`）上各跑一次，(f) 只在 `createMemoryRouter` 上：

| 情形 | 旧代码（`t11-red`，`-again` 逐行相同） | T11 之后（`t11-green`） |
|---|---|---|
| (a) 在途的 PUSH 时列表答到、选第一行 | 两种配置都失败：页面以 replace 写了 `inboxIssueId`，用户的导航被中止 | 不动地址，放开模块之后在用户点的地方 |
| (b) 同 (a)，分诊确认之后的 `leave` | 两种配置都失败 | 同上 |
| (c) 同 (a)，删除 Webhook 的成功 | 两种配置都失败：已提示并 replace 到列表 | 不提示、不动 |
| (d) F1：POP 到达、Back、守卫拦下、Forward | 两种配置都失败：停在 `?currentTab=open`、`POP` | 以 replace 选了第一行 |
| (e) 对照：没有导航时照做 | 六格都过 | 都过 |
| (f) 来源是路由而不是窗口（内存路由） | 失败：窗口在 `/elsewhere`，今天读窗口，不提示、不动 | 提示并以 replace 回列表 |

- **信号**（`L/t11-signals.md`，取自 `t11-red`）：两种配置里画出的 `useNavigation().state` 在 Back 前后、Forward 之后都只见 `idle`（像应用的 `loading` 与完成同批画出）——P4 交来的“守卫另要 `useNavigation().state === "idle"`”没有可依的变化，限定复审 F1 成立；`router.subscribe` 无 loader 每次通知 1 次、像应用 2 次；Forward 之后收集箱以同一条目、同一动作再画，`useLocation()` 是同一个对象，旧的 effect 不再跑。
- **守卫**（`43f40e5f`，`PR:354`）：新 `core/lib/router-now.ts`（今天 88 行，T13 加 `useRouteTable`）：`idle(state)`、`settledAt(state, drawn)`、不订阅的 `useRouterNow()`、订阅且快照收窄到 idle 的地址或在途的导航的 `useRouterChange()`；`UNSAFE_DataRouterContext` 只此一处读，不在数据路由之下即抛。`inbox/root.tsx` 的选第一行、`inbox/landing.ts` 的 `leave`、`delete-webhook-modal.tsx` 的回列表都先判 `settledAt` / `idle`；`inbox/address.ts` 的 `drawnIsTheWindows` 删去。GREEN `t11-web` 43 个文件 450 格（= 427 + 实证 15 + `router-now.test.ts` 8），`t11-green` 30 格；收集箱的页面故事（`m7-pages` 的 h8–h11、h20：chromium 与 firefox 82、WebKit 40 过 1 跳）与 K12 (page)（chromium 与 firefox 12、WebKit 6）照过（`PR:365`）。在真的应用上的一条在 §4.11。
- **自动保存**（T12，`96333276`，`PR:375`）：`use-confirmed-autosave.tsx` 的选项 `transient`（描述框传 `isMigrationUpdate`）；卸下而不许冲刷、值脏且 `transient` 时，值回到确认的、报 `saved`；规范的底的“干净”只在 `same(value, initial) && writing.every(same(_, initial))` 时成立，次序不变量写在说明里。RED `t12-red-2` 4 格（对照 2 格过）；GREEN `t12-web-2` 81 格；m4-detail 的 i2-description 与 editor-loading 三个引擎照过（`PR:374`、`:384`、`:391`）。
- **19.3 的普查**（`t12-census`，`PR:381`）：`useConfirmedAutosave` 的产品调用方恰两处——`C/components/editor/rich-text/description-input/root.tsx:142` 与 `C/components/issues/title-input.tsx:64`；读者各三：收集箱 `inbox/content/detail.tsx:92`、`:101`，M4 详情 `issue-detail/main-content.tsx:88`、`:98`，浮层 `peek-overview/issue-detail.tsx:92`、`:102`（`issue-modal/form.tsx:285` 的 `<IssueTitleInput` 是 `issue-modal/components/title-input.tsx:28` 的另一个组件，不接这个 hook）。三处的 `issueOperations` 都由 `useIssueOperations(…)` 来；`save` 与 `prepareSave` → `use-issue-operations.ts:50`、`:71` 的 `detail.updateIssue` → `issue-details/root.store.ts:143-144` → `issue-details/issue.store.ts:152` → `helpers/base-issues.store.ts:73-74` → `IssueWrites.changeIssue`（`issue-writes.ts:143-144`）→ `updateIssue` 的 `enqueueIssueChanges`（`:111`，定义 `:47`）；评论的写同一条队列（`comment.store.ts:104`）。没有不排队的调用方。

### 4.10 M6-14 与 M3-09

- **表外的分组**（T13 Step 1，`f5f46662`，`PR:403–410`）：`getGroupByColumns` 收 `TIssueGroupByOptions`、表 `Partial<Record<…>>`、`columns[groupBy]?.(scope)`；七处 `as GroupByColumnTypes` 删去（`base-list-root.tsx:78` 成 `displayFilters?.group_by || null`），`@nerve/types` 的 `GroupByColumnTypes` 删去。RED `t13-red-groups` 4 格都是 `TypeError: columns[groupBy] is not a function`；GREEN `t13-groups` 69 个文件 648 格。
- **登录之后的 `next_path`**（T13 Step 2，`1d3a760e`，`PR:412–415`）：`core/lib/landing.ts` 的 `workspaceSlugIn(routes)`（`matchRoutes` 末项的 `params.workspaceSlug`）与 `followedNextPath`；`use-landing.ts` 多一个参数 `workspaceSlugOf`，没有 `next_path` 或它是工作区的页时读 `["WORKSPACES"]`（在外 `loading`、失败 `unavailable`），跟随答 `none`、不跟随答 `go`；`router-now.ts` 的 `useRouteTable()` 交出路由表；退出一支不改。RED `t13-red-next` 8 格；GREEN `t13-next` 32 格。a3、a6、i19、i22、s2 与 a2、a5、a12 照过，a6、i22 的期望一句没改（`PR:429`）。M2 设计 §3.18 末加一条、§7.1 补一句。
- **注册页**：`password.tsx` 的 `onChange` 用 `trimEmail`；RED `t13-red-sign-up` 1 格（头上 U+00A0 今天被收下），GREEN `t13-sign-up-3` 2 格（`PR:420–428`）。

### 4.11 e2e

- **故事**（T14，`bdc515b7`，`PR:446–474`）：新夹具 `E/fixtures/route-modules.ts`（`holdRouteModule` 读构建的路由清单：83 条路由、45 条有 `path`、不重，两条目标路由各恰一条，`PR:445`）；`E/stories/identity/k18-accounts.spec.ts`（API 一条：`bücher.de` 在注册与邀请处 422、同一个域名的 `xn--` 写法注册得到、`o'brien@example.com` 被邀请；page 两条：注册页与邀请框，`next_path` 与“找不到”页的退出）；`E/stories/collaboration/k18-notifications-pages.spec.ts`（API 一条：同真 422、全部已读、`listStates`；page 三条：已归档视图、待处理数的聚焦重取、已归档项目的状态与 walt）；`E/stories/issue/k18-layouts-pages.spec.ts`（列表、看板、泳道按截止日期分组）；`E/stories/collaboration/k18-pending-navigation-pages.spec.ts`（收集箱的选第一行与 Webhook 的删除，各在一个在途的链接上）。已有的夹具与故事一个都没改。
- **数**：默认配置 619 → 628 条（210 个文件，`L/t14-default-total.txt`）；`m8-pages` 每个引擎 K10 2、K11 1、K12 6、K18 7，共 48（`L/t14-m8-pages-list.txt`）；整套 628 passed（5.0 分 / 302.5 秒，`t14-e2e-json`）。定稿的跑：默认 chromium 14 passed、`m8-pages` chromium 与 firefox 14、WebKit 单独 `--workers=2` 7（`t14-e2e-4`、`-m8-pages-cf-3`、`-webkit-3`）；重复：chromium 与 firefox 56/56、WebKit 21/21（`t14-cf-repeat-2`、`t14-webkit-repeat`）。本机每条 0.0–5.9 秒（`PR:470`）。
- **在途导航在真的应用上**：`holdRouteModule` 扣住目标路由的模块，收集箱的列表此间答到不选第一行、她落在 Web 的工作项页、历史多一条、地址里从没有带 `inboxIssueId` 的收集箱，Back 回到她离开时的收集箱；Webhook 的页上，她去 Members 的链接在途时删除成功不提示、不动，她落在 Members。WebKit 先实跑（`t14-pending-webkit-probe`、收尾之前多等 8 秒的探针 `-2`：0 条警告），不跳（`PR:448`）。(d) 的 POP → POP 留在单测一级（spec §2.11 的“页面”一条）。(b) 的 `leave`：spec §2.11 要 T14 照实试，T14 没有试（它的台账 `PR:444–479` 里没有这一试，故事里也没有 `leave` 的一句）。主控的 Ruling（`PR:488`）：留在单测一级——`leave` 与另两处守卫共用 `settledAt` 与 `idle`，真的应用上的机制（扣住路由模块、导航在途）已由这一条的两段证过；`leave` 自己由 (b) 在两种路由配置上、`triage.test.tsx` 的 H20 两格（真的分诊在数据路由上）证，`t11-mut-leave-render` 与 `t11-mut-landing-window` 都杀它（§4.12）。
- **e2e 的变异**（`PR:456–468`）：13 条（plan 的 12 条与 `t14-mut-signout-next`），每条在命令里 `make build`、SQL 的两条先 `make gen-go`，各死在所指的句子（§4.12），`-regen` 两条与 `-rebuild` 十三条都 exit 0。

### 4.12 各 Task 的 RED、GREEN 与变异

变异共 85 个（含 plan 之外、主控派单加的），除两处写明的都 exit ≠ 0、`restored=yes`。只能由 lint 杀死的写明。

| Task | RED（旧代码上） | GREEN | 变异 → 失败处 |
|---|---|---|---|
| T2 | `t2-red-o1-2`：大小写一格 | `t2-web` 7 格、`t2-lint-web`、`t2-knip`、`t2-test-web` | `o1-case` → 大小写一格；`o1-end` → 子路由一格 |
| T4 | 无：目录测试在今天的代码上即绿（钉住已有的锁序，plan 的“验证”一条），证明是变异 | `t4-planning-locks-2`、`t4-asset-locks-2`、`t4-tag-catalog-2`、`t4-repeat-2`、`t4-shard1` | `planning-row-missing`（-2）→ 完整性与纯单元 ②；`planning-share`（-2，偏好的项目锁改 `FOR NO KEY UPDATE`）→ 两个偏好行的 ③；`planning-late-lock`（-2，项目锁挪到写之后）→ 16 行各自的 ②；`asset-order`（工作区与项目两步对调）→ 资产四行；`tag-no-catalog`（名单去掉 `asset`）→ 纯单元 ① 与 `TestWritesOnAProjectAreEachShape` |
| T5 | `t5-red` 五格 | `t5-shared`、`t5-issue-app`、`t5-planning-app`、`t5-archtest`、`t5-bootstrap`、`-jobs` | `stop` → 帮手与三个任务的“越过”格；`unbounded` → 两个上限格；`drop-ctx` → `ctx` 结束各格；`no-id` → “含 id”一句；`outside-tx` → 调用记录的 outside tx；`count-rolled-back` → 计数；`ctx-first` → “ctx 的错误在最后” |
| T6 | `t6-red-go`、`t6-red-web-2`、`t6-red-bootstrap` | `t6-go`、`t6-bootstrap`、`t6-set-email`、`t6-web`、`t6-agree`、`t6-ascii-same`、`t6-a2`、`t6-w4-w1`、第 0 与第 2 路 | `unicode` → 向量的 Unicode 四行与 `TestValidEmail` 两行；`lower-first` → U+0130、U+212A 与 `:13`；`trim` → 非 ASCII 空白各行与 `:14`；`web-unicode` → TS 向量；`web-trim` → TS 向量与修剪格；`invite-pattern` → 撇号一格；`hook-trim`、`invite-validate`、`web-ipv6-expand` 各一处；`agree-go`、`agree-web` → 探针 229、372 处不同 |
| T7 | `t7-red-go`、`t7-red-bootstrap`、`t7-red-web` | `t7-go`、`t7-bootstrap`、`t7-web-2`、`t7-h6`、第 0 与第 1 路、`t7-gen-check` | `sql-and` → adapter 三格与组合两句；`mark-read-and` → archived 一步；`filter-both` → 422 各格；`matches`（-2）→ store 的新格与 filters 一格；`order` → 错误次序一格；`false-refused` → `snoozed=false` 的四处 |
| T8 | `t8-red-adapter`、`t8-red-bootstrap` | `t8-adapter`、`t8-bootstrap`、`-2`、第 0 与第 1 路、`t8-p6`、`gen-check` | `archived-filter` → adapter、矩阵一格、可见测试的前提；`workspace-includes` → 工作区的列表；`list-undecided`（-2）→ 矩阵 X、WM 与非成员各格；`list-no-guest` → 访客一格 |
| T9 | `t9-red` 11 格 | `t9-web` 272 格、`t9-h17-2`、`-m7-cf`、`-m7-webkit`、`t9-h20-notification` | `state-guard` → 两个不回落格；`state-newest`、`label-newest` → 各自“目录刚读”一格；`row-before-catalog` → ① ⑥；`row-current-workspace` → ⑥；`row-ungated` → ④；`row-all-projects` → ② 与 ① ③ ④ ⑥；`row-no-read` → ③ ⑤ 与 `rows.test.tsx` 一格；`raw-swr-row`、`raw-swr-hook` → `make lint-web`（`no-restricted-imports`，只能由 lint 杀） |
| T10 | `t10-red` 5 格、`t10-red-types` | `t10-web` 30 格、`t10-types`、`t10-h7`、`-h7-m7-cf`、`-webkit`、`t10-counted` | `focus-any` → 强转与变量两格；`focus-all` → `/me` 一句；`focus-off`（外层 exit 0，内层 `-intake` exit 1）→ 读第二次与交出选项各格；`focus-set-one` → 未读数两处；`focus-type`、`focus-list-third` → `make lint-web` 的 TS2578（只能由类型杀）；`focus-off-h7` → `h7-unread-counts-page.spec.ts:102` |
| T11 | `t11-red`（`-again` 相同）：(a)(b)(c)(d) 两种配置、(f) | `t11-moved-2` 427、`t11-web` 450、`t11-green` 30、收集箱与 K12 的页面故事 | `idle` → (a)(b)(c) 与 `landing.test.tsx` 两格等 12 格；`location`（作废，改有界的 `-unit`、`-root`）→ `router-now.test.ts` 四格、收集箱两格死于更新循环；`snapshot` → (d) 与一格；`no-rerun` → (d)；`leave-render` → (b)、landing 两格、`triage.test.tsx` 的 H20 两格；`delete-window` → (f)；`landing-window` → landing 两格与 (b) |
| T12 | `t12-red-2` 4 格 | `t12-web-2` 81 格、`t12-detail-pages-cf`、`-webkit` | `transient-kept`（-2）→ 19.1 两格；`transient-status`（-2）→ 收集箱的页头一句；`clean-any`（-2）→ 19.2 一格；`order`（-2）→ “第一笔答到时没有冲突”；`transient-any`（-2）→ 对照两格 |
| T13 | `t13-red-groups` 4、`t13-red-next` 8、`t13-red-sign-up` 1 | `t13-groups` 648、`t13-next` 32、`t13-sign-up-3` 2、`t13-a6-i22`、`t13-i22-detail-cf`、`-webkit`、`t13-a2-a5-a12` | `groups-call` → 四格；`follow-any` → 四格；`follow-none` → 两格；`route-any` → 一格；`sign-up-trim`、`sign-up-raw` → 各一格；`signout-next`（e2e）→ `a6-sign-out.spec.ts:100`、`:168`；`probe-mut-follow-any`（台账之外的探针） |
| T14 | 无：故事写在实现之后，证明是 e2e 的变异 | `t14-e2e-4`、`-m8-pages-cf-3`、`-webkit-3`、`t14-e2e-json` 628 | `web-unicode` → 注册页与邀请框各句；`invite-pattern` → `o'brien` 三句；`follow-any` → B 的落点两句；`follow-none` → A 回到 Beta；`signout-next` → 三句；`matches` → 标已读仍在；`focus-off` → 再显示的两句；`row-no-read` → Note 的行与 Old 的状态；`states-filter`（+regen）→ 接口一句、页面两句；`sql-and`（+regen）→ 接口一句、页面两句；`groups-call` → 三种各两句；`pending-idle` → 两段；`pending-delete-idle` → Webhook 一段 |

两处 exit 0 的写明：`t10-mut-focus-off` 的外层是嵌套的 `mutate.py` 的退出码（判据看内层 `t10-mut-focus-off-intake` 的 exit 1，`PR:323`）；`t14-mut-*-regen` 与 `-rebuild` 是还原的核对，不是变异。T1、T3、T15 不加守卫。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（plan：T3 之后、T4 之前） | `148f872e` | `sh L/gates.sh cp0` 九张收据都 exit 0、`inputs_unchanged`：`cp0-gen-check` 7.8 秒、`cp0-lint-go` 7.0、`cp0-test-shard0` 419.1、`-shard1` 471.6、`-shard2` 528.1、`cp0-lint-web` 3.2、`cp0-knip` 2.6、`cp0-test-web` 107.2、`cp0-build-e2e` 286.0（619 passed，4.7 分）；bootstrap 287.038 / 466.272 / 522.718 秒（`/usr/bin/grep -H` 逐个文件读，`PR:111`） | — |
| mid（主控，T8 之后、T9 之前） | `35610971` | `sh L/gates.sh mid` 九项都 exit 0：`mid-gen-check` 5.6、`mid-lint-go` 1.7、`-shard0` 418.3、`-shard1` 481.1、`-shard2` 543.3、`mid-lint-web` 3.3、`mid-knip` 2.4、`mid-test-web` 104.6、`mid-build-e2e` 291.1（619 passed，4.8 分）；bootstrap 287.577 / 475.616 / 537.950 秒（对检查点 0 +0.5 / +9.3 / +15.2）；`mid-margin` 都在八成之下（`PR:263`） | — |
| 分支 CI 1（主控，T14 之后） | `bdc515b7` | — | 48635136147 attempt 1，七个作业 success；bootstrap 317.896 / 702.557 / 635.381 秒；web 344 个文件 / 3877 条与 344 / 3611；e2e 321 passed（16.1 分）与 312 passed（13.0 分）（`PR:489`） |
| 检查点 1 与分支 CI 2（主控，T15 的 Step 4–5） | `248161ae` | `sh L/final.sh cp1` 七项门禁（test 分三路，九张收据）都 exit 0：`cp1-gen-check` 6.5 秒、`cp1-lint-go` 5.4、`cp1-test-shard0` 417.8、`-shard1` 483.1、`-shard2` 544.8、`cp1-lint-web` 3.6、`cp1-knip` 2.6、`cp1-test-web` 103.5、`cp1-build-e2e` 296.6（628 passed，4.8 分）；bootstrap 283.759 / 477.624 / 536.270 秒（`/usr/bin/grep -H` 逐个文件读；三路 878 个中的 224 / 303 / 351、名单 cksum 同分支 CI 1，没有 `--- FAIL`）；`m8-pages` chromium 与 firefox 32 passed（`cp1-m8-pages` 39.1 秒）、webkit 单独 `--workers=2` 16 passed（46.3 秒）；`sh L/extra-pages.sh cp1 8308569d` 五组各跑两次（chromium 与 firefox、webkit 单独），十次都 exit 0——收集箱 82 / 40 passed 1 skipped、通知 22 / 11、详情 82 / 41、列表的版式 28 / 14、规划的版式 90 / 45；`bash L/cp1-quick.sh cp1` 十张里两张 exit 1（`cp1-default-list`、`cp1-web-scope`），都是主控脚本的规则错、不是代码：default-list 的规则只取数而 `L/t14-default-total.txt` 记的是整行，web-scope 比的是 T13 的列表而 T15 照 Ruling 改了两个注释文件；Ruling（主控）：前者改为整行相等，后者的列表在 T15 之后重写为 `L/t15-web-files.txt`（79 行 = T13 的 77 + 这两个），重跑的 `cp1b-*` 十张都 exit 0；31 张 `cp1-*` 与 10 张 `cp1b-*` 收据都 `inputs_unchanged`、HEAD 都是 `248161ae`（`PR:494`、`:496`） | 分支 CI 2：48652026858 attempt 1，七个作业 success；bootstrap 319.912 / 659.382 / 558.614 秒；web 344 个文件 / 3877 条与 344 / 3611；e2e 321 passed（12.9 分）与 312 passed（15.6 分）（`PR:520–521`） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；前四行照 `SR4` §5（原件在 P4 的归档台账 `A/ci-ci1`、`ci-ci2`、`ci-fin2`、`ci-main`）——P4 的分支 CI 1、2，最终分支 CI 第二次（`f939de55`，与本段的基线 `8308569d` 同树）与合入后的 main CI，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 48441204242（P4 的分支 CI 1，`4809af5d`） | 831 / 51 / 101 / 651 / 343.318，20261129.29.1 | 849 / 814 / 781.344，20261129.29.1 | 727 / 694 / 661.325，20261129.29.1 | 539 / 4 / 78 / 413 / 4 / 13，20261129.29.1 | 472 / 448，20261129.29.1 | 1148 / 28 / 53 / 1016，20261129.29.1 | 964 / 48 / 33 / 831，20261129.29.1 |
| 48452522690（P4 的分支 CI 2，`77c6bbf8`） | 656 / 36 / 70 / 519 / 307.944，20261129.29.1 | 648 / 621 / 597.705，20261129.29.1 | 602 / 576 / 551.445，20261129.29.1 | 459 / 3 / 67 / 347 / 4 / 11，20261129.29.1 | 429 / 401，20261129.29.1 | 893 / 56 / 34 / 759，20261129.29.1 | 931 / 48 / 33 / 792，20261129.29.1 |
| 48470089973（P4 的最终分支 CI 第二次，`f939de55`） | 688 / 38 / 72 / 548 / 312.384，20261129.29.1 | 829 / 802 / 769.104，20261129.29.1 | 751 / 709 / 673.945，20261129.29.1 | 663 / 4 / 95 / 518 / 6 / 18，20261129.29.1 | 617 / 596，20261129.29.1 | 859 / 36 / 35 / 748，20261129.29.1 | 931 / 44 / 35 / 809，20261129.29.1 |
| 48473953391（P4 合入后的 main，`8308569d`，本段的基线） | 672 / 37 / 72 / 524 / 311.485，20261129.29.1 | 651 / 625 / 600.455，20261129.29.1 | 622 / 587 / 563.318，20261129.29.1 | 477 / 4 / 68 / 355 / 4 / 11，20261129.29.1 | 505 / 479，20261129.29.1 | 857 / 36 / 33 / 734，20261129.29.1 | 1209 / 23 / 53 / 1089，20261129.29.1 |
| 48635136147（分支 CI 1，T14 之后，`bdc515b7`） | 689 / 36 / 70 / 552 / 317.896，20261129.29.1 | 764 / 734 / 702.557，20261129.29.1 | 700 / 667 / 635.381，20261129.29.1 | 472 / 3 / 67 / 352 / 4 / 10，20261129.29.1 | 648 / 623，20261129.29.1 | 1099 / 27 / 50 / 970，20261129.29.1 | 911 / 42 / 34 / 780，20261129.29.1 |
| 48652026858（分支 CI 2，检查点 1 之后，`248161ae`） | 701 / 36 / 74 / 554 / 319.912，20261129.29.1 | 721 / 683 / 659.382，20261129.29.1 | 621 / 582 / 558.614，20261129.29.1 | 484 / 3 / 72 / 365 / 4 / 12，20261129.29.1 | 447 / 421，20261129.29.1 | 888 / 35 / 34 / 777，20261129.29.1 | 1056 / 26 / 43 / 938，20261129.29.1 |
| 48667860607（最终分支 CI，`f8ccba41`） | 722 / 41 / 83 / 566 / 323.983，20261129.29.1 | 832 / 797 / 762.782，20261129.29.1 | 656 / 625 / 598.449，20261129.29.1 | 709 / 5 / 99 / 554 / 7 / 19，20261129.29.1 | 630 / 608，20261129.29.1 | 863 / 38 / 34 / 741，20261129.29.1 | 1236 / 25 / 52 / 1109，20261129.29.1 |
| 48673620241（合入后的 main，`8439bdcf`） | 838 / 51 / 100 / 656 / 355.754，20261129.29.1 | 694 / 663 / 639.650，20261129.29.1 | 627 / 593 / 569.582，20261129.29.1 | 443 / 3 / 64 / 340 / 4 / 10，20261129.29.1 | 625 / 603，20261129.29.1 | 1203 / 259 / 35 / 861，20261129.29.1 | 958 / 37 / 34 / 836，20261129.29.1 |

- **出处**：分支 CI 1 是主控的 `ci1-fetch`（`L/ci-fetch.sh`，原件 `L/ci-ci1/` 的 `jobs.json`、七份作业日志与 `summary.txt`）：run 48635136147，七个作业 `head_sha` 都是 `bdc515b7…`、`run_attempt` 1、`conclusion` success；bootstrap 的三个数逐个从各自的作业日志读（server (0) 149469320450、(1) 149469321141、(2) 149469321131，`/usr/bin/grep -H`）。
- **映像**：七个作业都是 20261129.29.1（作业日志的 “Runner Image” 一节；provisioner 20261111.635），与上面四行和余量的五个样本相同。
- **核**：三路的抬头是 878 个中的 224、303、351，名单 cksum `1373432518 8668`、`620350697 11564`、`119073986 13489`——第 0、2 路与 P4 的相同（本段的三个新顶层测试都落第 1 路），第 1 路与本机 `t4-shard1` 的相同；三路的日志都是 `ok … bootstrap`，七份作业日志都没有 `--- FAIL`。web (1) 344 个文件 / 3877 条，web (2) 的 web 应用 344 个 / 3611 条（另有 api-client 2 / 12、constants 3 / 28、utils 9 / 112、ui 4 / 33、editor 15 / 147 五个包，只在第 2 片跑）；对 T3 的 339 / 3856 与 338 / 3562 是 +5 / +21 与 +6 / +49，两片合 688 = 677 + 11（新的 11 个测试文件，§1）。e2e 321 passed（16.1 分）+ 312 passed（13.0 分）= 633 = 628 + 5（s3 夹具两片都跑），与 `t14-shard-list` 的 321 / 312 相同；没有 flaky。
- **占期限**：server 作业 689 / 764 / 700 秒占 25 分钟的 45.9% / 50.9% / 46.7%，bootstrap 占 `go test` 1200 秒的 26.5% / 58.5% / 52.9%，web 472 / 648 秒占 31.5% / 43.2%，e2e 1099 / 911 秒占 35 分钟的 52.3% / 43.4%。都在八成之下；最高是第 1 路的 bootstrap 58.5%（`t14-margin` 估的至多 66.1% 之内）。
- **判别**（照 `SR4` §5 的判别法：同映像，对 P4 的四次；同树的 `f939de55` 与 `8308569d` 两次之差即 runner 的快慢）：
  - **server**：三路 bootstrap 317.896 / 702.557 / 635.381 秒都在 P4 四次的 307.944–343.318、597.705–781.344、551.445–673.945 之内；同树的两次第 1 路差 168.6 秒（769.104 对 600.455），本段第 1 路落在两者之间。本段的部分是第 1 路的三个新锁序测试：这次 Go 报的 `TestEachPlanningWriteLocksItsProjectFirst` 5.30、`TestEachAssetWriteTakesTheAccessLockOrder` 2.48、`TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog` 0.14 秒，共约 8 秒（本机约 10 秒，§6）；第 0、2 路本段只改已有的格（T6–T8），本机的增量 +0.5、+15.2 秒在 CI 的漂移里看不出。
  - **web**：web (1) 的 Unit 352 秒在 P4 四次的 347–518 之内、近快端；web (2) 的 Unit 623 秒比 P4 四次的最慢 596 多 27 秒。本段给第 2 片的是 6 个文件 49 条，本机整个 `make test-web` 只多 5.6 秒（余量照 × 1.7 计约 10 秒），解释不了 27 秒；同树的两次 web (2) 的 Unit 差 117 秒（596 对 479），27 秒在 runner 的快慢之内——判为 runner，不是代码。web (2) 作业 648 秒占 43.2%。
  - **e2e**：e2e (1) 作业 1099 秒、E2E 一步 970 秒在 P4 四次的 857–1148、734–1016 之内；e2e (2) 911、780 比 P4 四次的最快（931、792）还快（同树的两次 e2e (2) 差 278 秒）。本段的部分是 K18 的 9 条：第 1 片 8 条（本机 10.2 秒，× 1.3 约 13 秒）、第 2 片 1 条（4.3 秒），都淹在 runner 的快慢里。
- **分支 CI 2、最终分支 CI 与合入后的 main CI**（作业表的末三行；P6 的 T1 照归档回填，2026-12-12；原件 `L/ci-ci2/`、`ci-fin/`、`ci-main/` 的 `jobs.json`、七份作业日志与 `summary.txt`，由 P6 台账的 `t1-p5-numbers` 读出，bootstrap 逐个作业日志以 `/usr/bin/grep -H` 读，`t1-ci-summary-ci2`、`-fin`、`-main` 以 P6 台账的 `ci-summary.py` 重算三份 `summary.txt` 逐字相同）：三次的 21 个作业 `run_attempt` 都是 1、`conclusion` 都是 success、映像都是 20261129.29.1，作业日志都没有 `--- FAIL`；`head_sha` 依次是 `248161ae…`、`f8ccba41…`、`8439bdcf…`（main 的树与 `f8ccba41` 相同）。三路都是 878 个中的 224 + 303 + 351，名单 cksum 同分支 CI 1。e2e 三次都是 321 + 312 = 633 = 628 + 5（分支 CI 2 12.9、15.6 分，最终分支 CI 12.3、18.4 分，main 14.3、13.9 分）。web：分支 CI 2 与分支 CI 1 相同（344 个文件 / 3877 条、344 / 3611）；最终分支 CI 与 main 是 345 / 3887 与 344 / 3602，合 689 个文件 7489 条 = 688 / 7488 + 修复轮 M4 的 `project-copies.test.ts`（一个文件、一格）。占期限：分支 CI 2 server 作业 701 / 721 / 621 秒（46.7% / 48.1% / 41.4%），bootstrap 26.7% / 54.9% / 46.6%，web 484 / 447 秒（32.3% / 29.8%），e2e 888 / 1056 秒（42.3% / 50.3%）；最终分支 CI server 722 / 832 / 656 秒（48.1% / 55.5% / 43.7%），bootstrap 27.0% / 63.6% / 49.9%，web 709 / 630 秒（47.3% / 42.0%），e2e 863 / 1236 秒（41.1% / 58.9%）；main server 838 / 694 / 627 秒（55.9% / 46.3% / 41.8%），bootstrap 29.6% / 53.3% / 47.5%，web 443 / 625 秒（29.5% / 41.7%），e2e 1203 / 958 秒（57.3% / 45.6%；e2e (1) 的装浏览器一步 259 秒，C4 的在线安装，同一次 e2e (2) 37 秒）。都在八成之下；本段四次 CI 里作业最高是最终分支 CI 的 e2e (2) 1236 秒（58.9%，比 `t14-margin` 以最慢为底的估 1215 秒多 21 秒），bootstrap 最高是最终分支 CI 第 1 路的 762.782 秒（63.6%，在 `t15-margin` 的至多 66.1% 之内）。判别（同映像）：分支 CI 2 与分支 CI 1 之间代码只差 T15 的文档与两处说明，e2e 两片的快慢正反过来（1099 / 911 → 888 / 1056 秒，`PR:521`）；最终分支 CI 与 main 同树，两次之差 server (1) 138 秒、第 1 路 bootstrap 123.1 秒、web (1) 266 秒、e2e (2) 278 秒；修复轮没有新的 bootstrap 顶层测试，本机第 1 路的 bootstrap `cp1` 477.624 → `fin` 479.015 秒——这些差是 runner 的快慢，不是代码。

## 6. 新测试的落路与余量

- **server**：三个新顶层测试都落 bootstrap 第 1 路（桶 52、48、47，`t3-shards`、`L/shard-of.py`；分支 CI 1 的第 1 路抬头 878 个中的 303 个）；本机第 1 路里 4.84、5.02、0.06 秒（`PR:133`），分支 CI 1 里 Go 报 5.30、2.48、0.14 秒。T6–T8 改的顶层测试在第 0、1、2 路的已有名下，不换路（`PR:188`、`:220`）。mid 对检查点 0 的三路 bootstrap 增量 +0.5 / +9.3 / +15.2 秒（本机，余量照它估）。
- **web**：新的 11 个测试文件（§1）由 vitest 的 `--shard` 分在两片：分支 CI 1 的第 1 片 344 个文件 / 3877 条（T3 的 339 / 3856，+5 / +21），第 2 片的 web 应用 344 / 3611（338 / 3562，+6 / +49）。本机 `make test-web` `t3-test-web` 104.2 → `t13-test-web` 109.8 秒（+5.6）。
- **e2e**：K18 的 9 条按条数落片（`t14-shard-list`）：第 1 片 321 条含 K18 的 8 条（通知 4、在途导航 1、账户 3），第 2 片 312 条含版式 1 条；去掉 K18 是 313 / 311，别的测试一条都没换片（`t14-shard-list-base`）。本机增量第 1 片 10.2 秒、第 2 片 4.3 秒（`PR:471`）。e2e 维持 C4（负责人 2026-12-10）。
- **余量**（`L/p5-margin.py`，八成为停线）：

| 何时 | 增量（server 三路 / web / e2e 两片，秒） | 最高 | 收据 |
|---|---|---|---|
| T3 的底 | 0,0,0 / 0 / 0,0 | 第 1 路 bootstrap 781（65.1%） | `t3-margin-dry` |
| mid | 0.5,9.3,15.2 / 0 / 0,0 | 第 1 路 bootstrap 至多 66.1%；server 作业至多 57.4%，web 至多 52.0%，e2e 至多 57.6% | `mid-margin` |
| T14 之后 | 0.5,9.3,15.2 / 5.6 / 10.2,4.3 | 第 1 路 bootstrap 771–789 / 793 秒（至多 66.1%）；server 作业至多 57.4%；web (1) 790（52.7%）、(2) 739（49.3%）；e2e (1) 1102–1127 / 1161（至多 55.3%）、(2) 1140–1166 / 1215（至多 57.8%） | `t14-margin` |
| 分支 CI 1 的实测（48635136147） | （实测） | 第 1 路 bootstrap 702.557 秒（58.5%）；server 作业至多 764（50.9%）；web 至多 648（43.2%）；e2e 至多 1099（52.3%） | `L/ci-ci1/summary.txt` |
| 分支 CI 1 之后（主控） | 0.5,9.3,15.2 / 5.6 / 10.2,4.3 | 与 T14 之后逐字相同（样本仍是 P4 的五次）：至多 66.1% | `t15-margin` |
| 分支 CI 2 的实测（48652026858） | （实测） | 第 1 路 bootstrap 659.382 秒（54.9%）；server 作业至多 721（48.1%）；web 至多 484（32.3%）；e2e 至多 1056（50.3%） | `L/ci-ci2/summary.txt` |
| 最终分支 CI 的实测（48667860607） | （实测） | 第 1 路 bootstrap 762.782 秒（63.6%）；server 作业至多 832（55.5%）；web 至多 709（47.3%）；e2e 至多 1236（58.9%） | `L/ci-fin/summary.txt` |
| 合入后的 main CI 的实测（48673620241） | （实测） | 第 1 路 bootstrap 639.650 秒（53.3%）；server 作业至多 838（55.9%）；web 至多 625（41.7%）；e2e 至多 1203（57.3%，装浏览器 259 秒） | `L/ci-main/summary.txt` |

都在八成之下，本段不动 CI 的预算、期限与作业结构（spec §2.16）。

## 7. 交给 P6–P8 与收尾

- **17 行交接的处理结果**（T15，写进交接，都关闭）：

| 行 | 结论 | 写在 |
|---|---|---|
| M3-08 | 规则 P，网页与 nerve 一个谓词，K18 两版 | `H3:34` |
| M3-09 | 负责人的 (c)：登录之后不跟随新账户进不去的工作区，退出照旧带 `next_path` | `H3:36` |
| M6-14 | 维持只经接口存下，表外的分组不抛错 | `H6:333` |
| M6-18 | `shared.EachProject`，上限在帮手一级证 | `H6:402` |
| M7-M8-07.4 | 两个标签的每个写各有目录驱动的锁序测试 | `H7:155` |
| M7-M8-17.2 | 两个 store 都比 `answeredAt` | `H7:312` |
| M7-M8-19.1、.2、.3 | `transient`；干净的判断计入在途的写；普查两处、都排队 | `H7:336`、`:338`、`:340` |
| M7-M8-24.1、.2、.3 | 负责人 2026-12-03 的 (1)、(1) | `H7:398` 起 |
| M7-M8-26.1–.4 | 负责人 2026-12-03 的 i 与 2026-12-10 的 (c) | `H7:454` 起 |
| M7-M8-27.1 | 回落守护 | `H7:468` |

- **告知负责人**（spec §7；随本段的报告以大白话写）：
  - **邮箱的规则 P 看得见的变化**（R4，re-115 m9）：注册与登录页此后新收 `localhost`、IPv6 字面量、`xn--` 的顶级域与带连字符的顶级域，邀请框另收撇号、引号串与 IP 字面量（以前拒）；两边都拒 Unicode 域名与 `ı`、`ſ`、`İ`、`K`（开尔文符号）；首尾只修剪 ASCII 空白。保留 `localhost` 与 IP 字面量是起草人的取舍（v0 不发信）。
  - **存着非 ASCII 地址的既有账户此后登录不了**（401，当作找不到），恢复靠管理员 `nerve users set-email` 改到 `xn--` 写法（`t6-set-email` 照实跑过）；产品未发布。
  - **`archived=true&snoozed=true` 改为 422**（R5）：改变了 P1c 合同的语义，对接口的调用者是破坏性的；与 Plane 不同（Plane 相与、从不报错）。
  - **截断描述版本的顺带修**（R3，主控已确认）：截断任务原先在一个项目失败时即停，现在与另两个任务一样越过失败（`TestTrimVersionsGoesOnPastAFailedProject`）。
  - **首页“最近”(c) 的副作用**：已归档列表读进来之后，“最近”里这个已归档项目的项目行显示它的成员（之前不显示），记在前端改动清单。
  - **M3-09 取 (c)**：登录页（已完成新手引导或 `next_path` 是工作区的页时）多读一次工作区列表；“找不到”页的退出照旧回到原处。
  - **余量**：T14 之后本机估计至多 66.1%（第 1 路 bootstrap）；分支 CI 1 实测最高是第 1 路 bootstrap 702.557 秒（58.5%），作业至多 52.3%（e2e (1)），都在八成之下；web (2) 的 Unit 比 P4 最慢的一次多 27 秒，判为 runner 的快慢（§5）；本段不动 CI。
- **给整分支审查**：`issue_write_locks_test.go`（403 行，不在 T4 的文件表）里的 `writesOnIssues` 与 T4 新的 `writesOn(ops, "issue")` 同义（T4 交，`PR:134`）；`project_write_locks_test.go` 405 行（过 400、净减）。
- **给 P6**（对等）：K18 两版都有（`k18-accounts.spec.ts`、`k18-notifications-pages.spec.ts` 各有 API 与 page，数据库断言在各自的文件里；版式与在途导航只有 page）；在途导航的一条在三个引擎都跑（WebKit 实跑没有 H8 那样的警告，不跳）；§2.11 的 (b)、(d) 与来源之别（内存路由的 (f)）留在单测一级；M6-18（任务）、M7-M8-19（纯界面的时机）与 M7-M8-07.4（锁序，组合测试）不进 e2e；H7 (page) 的聚焦一条由“不重读”翻成“重读”。
- **给 P7b**（部署文档）：README 的“安装”一段（建第一个账户时）写邮箱的规则（ASCII，国际化域名以 `xn--` 来），与存着非 ASCII 地址的账户以 `nerve users set-email` 恢复。
- **给 P8**：§6 的余量实测作 P8 余量验收的对照；`UNSAFE_DataRouterContext`（只在 `C/lib/router-now.ts` 一处读）在升级 react-router 时要重核（发布前清单一行）。
- **v0 之后**（`D:437` 的清单）：
  - 别处同族的“回答之后导航”25 处（以挂载、会话或范围守着，在途的 PUSH 仍会被中止）：`PR` 起草一节的 21 处，与 T3 复核另见的 4 处 push（`core/hooks/use-open-workspace.ts:23` 的 `done` 与 `failed`，`issues/issue-detail/issue-detail-quick-actions.tsx:91`、`:103`、`:126`）。不在这一族、不列的两组：`lib/wrappers/authentication-wrapper.tsx` 的 `<Navigate replace>`（照登录态在渲染时重定向，不是某个回答之后把地址换走）与换主题之后的 `window.location.reload()`（有意的整页重载）（主控 `PR:110` ②）。
  - 自动保存在核准期间撤下又再挂之外的重挂之后，保留的用户输入的页头状态（再挂之后没有人报状态）。
  - 将来有发信的渠道时，定 `localhost` 与 IP 字面量的收件人怎么处理（re-115 m9）。
- **有条件才要负责人**（spec §7）：没有撞上——本机余量与分支 CI 1 都在八成之下（最高 58.5%）、锁序测试没有产品的发现、T11 的实证在两种配置上都确定、没有加依赖、e2e 没有因本段红（分支 CI 1 的 633 条全过）。

## 8. 文档

- **T1**：`SR4`（461 → 490 行）的状态行、§5 的作业表三行与“最终分支 CI 与合入后的 main CI”一条、§7 第 3 条（`:386`）的一句、§9 的引言、§9.2 末段（F3）、§9.3–9.5 与 §9 末负责人对 e2e 余量的决定；P4 spec（306 → 307 行）的状态行、§2.10 末一句、§2.12 的 `e2e-scope` 一句、回归表加一行、§4 的 A1–A11 勾上并带出处（条文一字不变）；P4 plan（274 行不变）的抬头；设计 `:523` 与 `:594`（行内改，771 行不变，`t1-design-lines`）；`H7`（445 → 447 行）M7-M8-11.5 之后的处理结果；`tools/keywords.json` 的 phase `M8/P4` → `M8/P5`；本记录的骨架——这些在 T1 的提交（SHA 由 T15 写进 §1）。数都由 `t1-p4-numbers` 从 `A` 的原件重算（22 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 619 passed、`fin-m8-pages` 与 `-webkit`、`fin-x-intake` 与 `-webkit`，`ci-fin`、`ci-fin2`、`ci-main` 的 `summary.txt`、`jobs.json` 与作业日志，限定复审的结论与 F1–F3、O1，`progress.md` 的末行，清单，合并与编辑器等待两个提交的 git 事实），`summary.txt` 以 `t1-ci-summary-fin`、`-fin2`、`-main` 重算逐字相同，档案 `t1-p4-verify`（3824 个文件、4764 个成员）。检查：`t1-keywords`、`t1-doc-links`、`t1-design-lines`、`t1-tables`、`t1-diff-check`、`t1-scope`。
- **T6–T13 随各自的提交**：M2 设计 4.2（规则 P，T6）、§3.18 与 §7.1（`next_path`，T13）；M3 设计 `:119`、`:538`、`:913`、`:1524`（`listStates`，T8）；M7 设计 `:88` 与 P1c spec `:48-51`（`archived`/`snoozed`，T7）；`V` §7.7 `:642`（聚焦重取，T10）；差异清单 `:361`（T7）、`:376`、`:443`（T10）、`:626`（T8）；契约 `identity.yaml`、`workspace.yaml`、`notification.yaml`、`project.yaml` 的说明。
- **T15**（本记录所在的提交，11 个文件）：
  - 本记录 §1–§8（105 → 297 行）；
  - spec：状态行、§1 的表一行（README 交 P7b）、§1“P5 不做”的 25 处、§2.4 的表与句子（四档 1/6/5/8、archiveCycle 与 unarchiveCycle 分行、T4 的 `waits`/`mode` 实值、`planningTables` 19 张、复用 `waitModuleLinkCrawl`、写闸门的核做得出、实测秒数）、§2.5（`t5-bootstrap` 的式子配不上截断，`t5-bootstrap-jobs` 补跑）、§2.6 第 4 项（注册页的 `trimEmail`）、§2.11 第 6 项（9 个、`deliveries-list.test.tsx`）、§2.14（软删、WebKit 不跳、628 条）、§2.16 的余量表一格与回归表照实施改实、§4 的 A11（9 个）、§5（25 处与不列的两组、给 P6 的三个引擎）、§6（`next_path` 核实不同、已登记）、§7 的开尔文符号；
  - plan：抬头、T4 的 Files（4 个文件、复用的等待）、T5 Step 3（`t5-bootstrap-jobs`）、T9 的 Files（19 个）、T11（17 个、挪 9 个）、T13 的 Files（19 个）、T15 的 Files（11 个）、“超限时的拆法”的实施数；plan 的“性质与变异”表不改，plan 之外的变异都在 §4.12；
  - `H3`、`H6`、`H7` 的 17 行处理结果（§7 的表）；
  - `D:524` 的 P5 一行（进行中，链到本 spec、plan 与本记录；771 行不变）；
  - `docs/v0/frontend-changes.md`：`:313` 工作区标签目录一行加状态 store 的同一守卫，M7 的行之后加 P5 的九行（邮箱、通知的已归档视图、状态 store 的回落与取新、已归档项目的状态与首页“最近”、聚焦重取、数据路由此刻的状态、自动保存、表外的分组、登录之后的 `next_path`）；
  - `docs/v0/plane-diff.md`：重置密码命令一行改实，加“邮箱的规则（M8/P5）”与“退出与登录之后的 `next_path`（M8/P5）”两行（读 Plane 核实：菜单的退出是表单 POST、服务端登出之后回到根、不带 `next_path`；受保护的页上没有账户时包装层推 `/?next_path=<pathname>`；登录之后照任何合法的相对 `next_path` 跟随，不看新账户进不进得去）；
  - 两处说明：`C/components/workspace-notifications/page-state.tsx` 与 `sidebar/view-menu.test.tsx` 的旧理由“nerve 把两者当等式”改为 T7 的规则（`make lint-web` 过）。
  - README 不改：邮箱的一句照 spec §5 交 P7b。
  - 检查：两处说明 `t15-lint-web`（`make lint-web`，50 个任务）；补齐分支 CI 1 之后重跑 `t15-doc-links-2`（0 断）、`t15-keywords-2`（无命中）、`t15-tables-2`（0 不齐）、`t15-design-lines-2`（771）、`t15-diff-check-2`，都 exit 0。

## 9. 审查与集成

整分支审查与修复轮（9.1、9.2）由本段写（修复轮的实现者照台账写）；限定复核之后本段不再提交（主控的 Ruling，`PR:528`），限定复核、终检与最终分支 CI、合并、main CI 与归档（9.3–9.5）由 P6 的 T1 照归档台账回填（2026-12-12），连同 §5 的检查点 1 一行与作业表的末三行、§6 的三次实测与设计 §14 的 P5 一行。数由 P6 台账的 `t1-p5-numbers` 从归档的原件读出（31 张 `cp1-*`、10 张 `cp1b-*` 与 23 张 `fin-*` 收据，`cp1-*.out`、`fin-*.out` 的汇总，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`cp1-*`、`fin-*` 的 e2e 日志，`L/ci-ci2/`、`ci-fin/`、`ci-main/` 的 `jobs.json`、作业日志与 `summary.txt`，`L/review-limited.md`，`PR:496–532`，归档的清单，合并的 git 事实）。

### 9.1 整分支审查

- **谁、什么**：Opus（2026-12-11 04:38 派、05:00 之前，负责人 2026-12-09），只读——git、`cat`、`sed`、`grep` 与 react-router 8.3.0 的 `dist` 源码，没有构建、测试与 lint；范围 `8308569d..248161ae`（检查点 1 的 HEAD），20 个提交、153 个文件；与检查点 1、分支 CI 2 并行。原文 `L/review-whole-branch.md`（PR:495）。
- **结论**：可以合并；Critical 0、Important 0、Minor 4。逐项“查过、没有缺陷”的：T11（`navigation` 只在 `completeNavigation` 里回到 idle、每次完成都换 `location` 对象，选第一行的 effect 不会漏掉一次落定；`UNSAFE_DataRouterContext` 只在 `router-now.ts`）、T13（每次登录换新的 `RootStore`、键带 `loginId`，读不到上一个账户的列表；跟随仍经 `isValidNextPath`）、T6（Go 与 TS 在 `email-address.json` 的每一行上相同，含 IPv6 的边界）、T7（两条 SQL 同一个条件、拒的次序照合同）、T8（只去掉过滤、授权不变）、T9（首页的 hook 读地址的工作区、只交 `member_role` 不为空的已归档项目）、T10（两个计数各只一个读者）、T4（扣着 `planningTables` 的 EXCLUSIVE 时项目锁之前的任何行锁都会等错地方）、T5（每个项目一个事务、错误上限、`ctx` 的错误在最后）、T12（迁移只出在 `createIdsForView`）；测试强度：删去的断言都是有意的语义翻转，e2e 夹具没有放宽。
- **四条 Minor 与主控的 Ruling**（PR:495：四条都在修复轮修；修复轮等检查点 1 完、分支 CI 2 推出之后在本地做，CI 2 在跑时不推）：

| 条 | 类 | 在哪 | 缺陷 | 主控的 Ruling |
|---|---|---|---|---|
| M1 | 代码质量 | `BS/issue_write_locks_test.go:194-203`，调用 `issue_deletion_window_cases_test.go:102`、`issue_draft_write_locks_test.go:84` | `writesOnIssues` 与 T4 的 `writesOn(ops, "issue")` 逐字同义；文件 403 行，过 400 | 删去，两处改 `writesOn(…, "issue")`，文件回到 400 以下 |
| M2 | 过度设计 | `BS/planning_write_locks_test.go:318-330`，`:375`、`:378` | `ownLockOrder` 的值收一个谁都不读的参数，纯单元一格对每个标签算两次；说明说四条都在核，③ 照 `writesOnAProject` 的写法即成立、④ 由 ② 推出 | 改 `map[string][]string`、每个标签算一次；说明照实：今天只有 ①② 能红，③④ 防以后的改动 |
| M3 | 管理命令的报错 | `shared/email.go:32-40`；`identity/app/activate.go:45`、`deactivate.go:80`、`reset_password.go:58`、`set_email.go:54`（`from`），`workspace/app/create_workspace.go:69`、`reactivate_member.go:61` | 规则 P 的逐字节折叠不再像 `strings.ToLower` 那样把不是 UTF-8 的字节换成 U+FFFD；这六处只规范化就按地址查，命令行的参数在 Latin-1 的终端里到 Postgres 即 SQLSTATE 22021，命令报数据库错误而不是“没有这个账户”（NUL 本分支之前就到得了） | `shared` 一个小助手（与 `login.go:131-139` 同一道），不是 UTF-8 或含 NUL 即当作没有这个账户；合法的非 ASCII 地址照旧找得到（spec §2.6 第 7 项）；带 RED 格与变异 |
| M4 | 重复与开销 | `WEB/core/store/state.store.ts:98-109`、`:134-146`，`label.store.ts:110-121`、`:142-154` | 两个 store 各一份“两份取新的”（`listsOf` 与 map 的建法），map 对每个实体做一次 `.flat().find(…)`，每个项目是平方的；R7 的取法以后要两处一起改 | 合成一个助手，返回最新的列表与一次建好的 id → 实体的映射 |

- **审查另记、不是发现**（主控没有另裁，照录）：`TIMEZONES_LIST`（公开的、裸的 `useSWR`）仍随 `WEB_SWR_CONFIG` 在聚焦时重取，早于本分支、不在 `V` §7.7 的会话规则之内；T12：纯迁移的值在 1.5 秒的防抖里遇到别人的改动时出冲突横幅，本分支没碰、在 19.1 之外；T4 抓不到项目锁之前对两张表之外的表（如 `users`）的 `FOR UPDATE` 行锁，窄、不值一条；K18 里 walt 一段碰不到客户端的成员守卫（`listRecentVisits` 已对他藏起这次访问），守卫只由单测 ④ 钉；`useRouteTable` 在数据路由之外抛错没有测试。

### 9.2 修复轮

四个提交（PR:498 起），16 个文件 +336 −119：server 12 个（都在 `server/internal/`，产品 4 个、测试 8 个，新 2 个），web 4 个（产品 3 个、测试 1 个，新 2 个）；`api/`、`e2e/`、`tools/`、`.oxlintrc.json`、生成物、迁移与锁文件都没碰，没有新的 bootstrap 顶层测试。

| 条 | 提交 | 改了什么 | RED（旧代码上） | 变异 |
|---|---|---|---|---|
| M1 | `53102492` | 删去 `writesOnIssues` 与不再用的 `slices` 导入；`checkIssueWriteDirectories` 与删除窗口的守卫改读 `writesOn(contract.Operations(), "issue")`；`issue_write_locks_test.go` 403 → 391 行 | —（只改测试；证据是两个守卫选中的写前后相同：收据测试只经 `go test -overlay`、不进工作树，`fx-m1-ids-before` 里两个函数各 28 个、逐个相同，`fx-m1-ids-after` 28 个，`fx-m1-ids-same` 的 `diff` 为空；三个调用测试都过） | — |
| M2 | `d716546d` | `ownLockOrder` 改 `map[string][]string`（目录的行的 op，包级初始化时建一次），纯单元一格直接读它；说明照实：只有 ①② 今天能红，③ 照 `writesOnAProject` 的写法即成立、④ 由 ② 推出，③④ 防以后改 `writesOnAProject`；`planning_write_locks_test.go` 390 → 388 行 | —（只改测试） | T4 的两条在新写法上重跑、各死在原处：`fx-m2-mut-planning-row-missing`（完整性 `:165`、纯单元 ② `:371`）、`fx-m2-mut-tag-no-catalog`（纯单元 ① `:368`）；另三条：`-issue-catalog-short` 只 ②，`-onaproject-own-exclusion`（`writesOnAProject` 另排除 `project`）只 ③，`-onaproject-keeps-tags`（不再排除 `planning`）只 ④ |
| M3 | `3fb3cc6a` | `shared.StorableEmail`（UTF-8 且无 NUL）；identity 的 `lockAccount`（activate、deactivate、reset-password、set-email 共用）与 workspace 新的私有 `shareAccountByEmail`（建工作区、重新启用成员共用）对它为假的地址答各自的 `account_not_found`、不查；新格 `TestStorableEmail`、两个 `lookup_email_test.go`、`TestUsersCommandErrors` 一行 | `fx-m3-red-app`：六个命令以 `ab@b\xfccher.de` 与 `alice@corp.com\x00` 把原字节交给仓库（12 处）；`fx-m3-red-pg`：`set-email --from ab@b\xfccher.de` 在 Postgres 上答 `invalid byte sequence for encoding "UTF8": 0xfc (SQLSTATE 22021)` | `fx-m3-mut-helper-passes`（恒真）：三个包的新格与 Postgres 的一行（`-pg`）都死；`fx-m3-mut-helper-is-rule-p`（加上 `ValidEmail`）：Unicode 地址两格与 `TestStorableEmail` 死 |
| M4 | `0b162278` | 新 `WEB/core/lib/project-copies.ts` 的 `ProjectCopies<T>`：`newest(projectId)` 与 `byId()`（每个项目的列表只读一次、建一个 id → 实体的 `Map`，由新到旧、先到者胜，键照持有的次序）；两个 store 经它，删去各自的 `listsOf`、`projectOf`（223、228 行）；新格 `project-copies.test.ts` | —（行为不变：六个 store 测试文件 71 格改前改后一字不改都过，`fx-m4-stores-before`、`-after`） | `fx-m4-mut-older-copy`（取旧的一份）与 `fx-m4-mut-byid-older`（只让 `byId` 取旧的）各让 T9 的取新四格、label 的“its copy of a label the catalog has too”与助手一格失败（6 格） |

- **偏离与裁定**（PR:509、:515）：M3 的守卫放在两处查找上，不放在六行 `NormalizeEmail` 上——六处都经这两个函数，各用例原有的次序（reset-password 先核口令、set-email 先核新地址、建工作区先核字段）不变，以后新的调用方也被盖住；助手是谓词 `StorableEmail(email) bool`，不是审查举例的 `LookupEmail(raw) (string, bool)`。登录的 `find` 先核 `ValidEmail`（规则 P 整条，蕴含 UTF-8 且无 NUL），比助手严，不能当它（旧的 Unicode 账户要经这六处找得到），也不必再加——没有第二份同样的判断。`git grep` 复核（`fx-m3-callers`）：`NormalizeEmail` 仍 13 处，按地址找账户的只有登录与这两处，与审查的六处相同。M4 的助手放新文件，不放 `reconciled.ts`（与项目无关的通用件）。
- **门禁**（PR:519、:522，HEAD `248161ae` 上的工作树，跑时不改文件）：`fx-lint-go`（server 与 tools 各 0 issues）、`fx-lint-web-2`（第一遍 `fx-lint-web` 只有新测试文件的一行格式不合，`oxfmt` 折行之后重跑）、`fx-oxlint`（12 个警告 = 上限）、`fx-knip-2`、`fx-keywords-2`（84 条规则、无命中）、`fx-test-web-2`（turbo 16 个任务；日志只有 turbo 的汇总，不另记数）、`fx-build-web-2` 都 exit 0；Go 三路 `fx-shard0`、`fx-shard1`、`fx-shard2` 都 exit 0，0 个 `--- FAIL`，bootstrap 224 / 303 / 351 个、名单 cksum 与分支 CI 1 相同（`1373432518 8668`、`620350697 11564`、`119073986 13489`），本机 bootstrap 299.6 / 487.6 / 532.6 秒（第 0 路含 identity、workspace 与 shared 三个包）。`gen-check` 不跑：没有碰生成的代码。提交 `53102492f493ebb3e85599154dabf0812d88108b`、`d716546d97b37e81493bffb96d6080f6da92df99`、`3fb3cc6a7b2d38a9767a31f72e0e28def8be4ae3`、`0b1622789abd9f83f6fdf85a7cc227946553b600`（`git rev-parse`），未推送。

### 9.3 限定复核

- **谁、什么**：`fable`（2026-12-11 05:00 之后，负责人 2026-12-09），只读——没有构建、测试与运行，只用 git 的读命令、`cat`、`sed`、`grep`、`ls`、`wc`、`diff`、`cksum`、`head`/`tail`/`cut` 与只读收据字段的 `python3`；范围 `248161ae..f8ccba41`，5 个提交（修复轮的 M1–M4 与本记录 §9.1–9.2 的 `f8ccba41`）、17 个文件 +366 −120；与终检并行（`PR:527`）。原文在台账的 `L/review-limited.md`。
- **结论**：修复照实、可以合并（以 `f8ccba41` 上的终检绿为条件）；Critical 0、Important 0、Minor 0，两条 Nit（N1、N2）与三条观察。逐项核过的六件：M1 删去之后两个守卫选中的写不变（`fx-m1-ids-before` 两个函数各 28 个、逐个相同，前后两份名单 cksum `2793656087 706`、`diff` 为空）；M2 的每条检查仍能失败、说明照实（五个变异各死在所称的行）；M3 盖住六处管理员按地址的查找、合法的非 ASCII 地址仍找得到、各命令错误的次序不变（独立数过 `NormalizeEmail` 的 13 个非测试调用方与按 `users.email` 比的三条 SQL）；M4 等价（取新的次序、先到者胜、键的次序与 MobX 的反应不变），逐个实体的查找已去；`f8ccba41` 的 §9.1–9.2 与审查、收据相符；范围只在四条之内（`api/`、`e2e/`、`tools/`、迁移、生成物与锁文件都没碰，没有删断言，没有新的 bootstrap 顶层测试，历史线性、`git diff --check` 干净）。
- **N1**（Nit，文档）：P5 spec `:108` 与 plan `:131` 仍写 `ownLockOrder map[string]func([]apitest.Operation) []string`，spec 另说与 `writesOnIssues` 同型；M1、M2 之后两者都不在了，§9.2 的“偏离与裁定”也没有列这一处与 spec 字面的不同。修法：两处各加一行修复轮的说明，指本记录 §9.2。
- **N2**（Nit，测试的写法）：`BS/project_write_locks_test.go:143` 与 `BS/planning_write_locks_test.go:383` 的 `ownLockOrder[tag] != nil`——值成了 `[]string` 之后，“这个标签在名单里”写成了“它的切片不是 nil”，还取决于目录的内容（全空的 `slices.Concat` 是 nil，推断）；今天没有察觉不到的失败（目录为空而契约仍有这个标签的写时 ② 先红）。修法（可选，合并不需要）：`_, own := ownLockOrder[tag]`。
- **观察**（不挡合并）：① 台账 `PR:519` 记 `fx-lint-web` exit 1，收据是 2（make 的码，里面的 format 任务是 1）；② 修复轮的门禁不含 e2e，M4 改了两个 web store 的产品代码，终检与最终分支 CI 是它之上的第一次 e2e；③ `reactivate-member` 的 `--slug` 不是 UTF-8 而地址合法、存在时仍到 Postgres（`reactivate_member.go:72`，推断、没有跑；分支之前就有，不是地址，在 M3 之外）。
- **主控**（`PR:528`）：限定复核之后不再提交；N1、N2 与观察 ③ 交 P6——N1 由 P6 的 T1 在 P5 spec `:108` 与 plan `:131` 之后各加一行（P6 spec §2.1 第 3 项），N2（照键判）与观察 ③（不像 slug 的参数在锁工作区之前即答“没有这个工作区”、不查）由 P6 的 T2 做（P6 spec §2.2）；观察 ① 照台账更正，作废的那张不入记录。

### 9.4 终检与最终分支 CI

- **终检**（主控，HEAD `f8ccba41`，2026-12-10T22:23:41Z 起，`PR:527`、`:529`）：`final.sh fin` 七项门禁（九张收据）——`fin-gen-check` 5.9 秒、`fin-lint-go` 2.0、`fin-test-shard0` 434.3（bootstrap 303.101）、`fin-test-shard1` 484.4（479.015）、`fin-test-shard2` 522.4（517.052；224 + 303 + 351 = 878，名单 cksum 同 §5，18 个 CPU，顶层 220 过 4 跳、302 过 1 跳、347 过 4 跳，三路没有 `--- FAIL`）、`fin-lint-web` 3.5、`fin-knip` 2.4、`fin-test-web` 103.0、`fin-build-e2e` 286.7（默认整套 628 passed，4.7 分）——与 `m8-pages` 的 `fin-m8-pages` 38.9（chromium 与 firefox 32 passed）、`fin-m8-pages-webkit` 49.8（webkit 单独 `--workers=2`，16 passed）；`extra-pages.sh fin 248161ae`：修复轮 M4 改的 `state.store.ts`、`label.store.ts` 在通知一组的路径里，`fin-x-notifications` 38.4（chromium 与 firefox 22 passed）、`fin-x-notifications-webkit` 52.3（11 passed）；收集箱、详情、列表的版式、规划的版式照脚本的路径判为“检查点 1 以来未变”、没跑——主控的 Ruling（`PR:529`）：M4 的 store 改动会喂到这些页，但默认整套（chromium，含布局、详情、规划的故事）在 `final.sh` 里过了，M4 由 71 格不变证行为相同、是纯数据结构、不分引擎，接受；`cp1-quick.sh fin` 十张（`fin-default-list`、`-e2e-scope`、`-web-scope`、`-server-scope`、`-ci-scope`、`-migrations`、`-deps-scope`、`-keywords-scope`、`-oxlint-scope`、`-design-lines`）都 exit 0，范围列表是修复轮之后的 `L/fx-web-files.txt`（81 行）与 `L/fx-server-files.txt`（53 行，`PR:525`、`:527`）。23 张收据都 exit 0、`inputs_unchanged`、HEAD `f8ccba41`；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读。
- **最终分支 CI**（48667860607 @ `f8ccba41` attempt 1，原件 `L/ci-fin/`，`PR:530`）：七个作业全绿（映像都是 20261129.29.1）：server (0) 722、(1) 832、(2) 656 秒，web (1) 709、(2) 630，e2e (1) 863、(2) 1236；bootstrap 323.983 / 762.782 / 598.449 秒；e2e 321 passed（12.3 分）与 312 passed（18.4 分）；web 345 个文件 / 3887 条与 344 / 3602；作业日志都没有 `--- FAIL`（各步与占期限见 §5）。

### 9.5 合并、main CI 与归档

- **合并**（主控，`PR:530–531`）：主目录 main 上 `git merge --no-ff codex/m8-p5`（`merge(M8/P5): 合入 P5 正确性——锁次序、每个项目一个事务、邮件规则 P、归档与暂缓、归档项目的状态、聚焦重取、路由此刻的守卫、自动保存的两个竞态、next_path 先核能进`）= `8439bdcf`（`8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`，父 `8308569d`、`f8ccba41`，树与 `f8ccba41` 相同 `f326bb11…`）；分支 `8308569d..f8ccba41` 共 25 个提交、163 个文件 +7405 −896（`--minimal`）；推送之后 `ls-remote` 核过，`origin/main` 即 `8439bdcf`。
- **main CI** 48673620241 @ `8439bdcf` attempt 1 七个作业全绿（原件 `L/ci-main/`，映像都是 20261129.29.1，`PR:532`）：server (0) 838、(1) 694、(2) 627 秒，web (1) 443、(2) 625，e2e (1) 1203、(2) 958；bootstrap 355.754 / 639.650 / 569.582 秒（第 1 路 53.3%）；e2e 321 passed（14.3 分）与 312 passed（13.9 分）；web 345 个文件 / 3887 条与 344 / 3602；作业日志都没有 `--- FAIL`。e2e (1) 1203 秒（57.3%）里装浏览器一步 259 秒（C4 的在线安装；同树的最终分支 CI 是 38 秒）。P5 完成。
- **归档**（主控，`PR:532`）：`.superpowers/sdd/M8-P5-integration-20261211`（清单的 `head` 是 `f8ccba41`、2932 个成员、`source_unchanged`）；P6 的 T1 再 `verify`（`t1-p5-verify`）：2889 个文件、2932 个成员，没有清单之外的路径（主控记的 2889 个文件相同）。P5 的 worktree 与本地分支已删（`git worktree list` 里只有主目录与 P6 的，`*m8-p5*` 的本地与远端跟踪分支都没有）。
