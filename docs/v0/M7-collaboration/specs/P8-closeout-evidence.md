# M7 / P8：收官证据——最终矩阵、规模重跑、遗留收敛、文档同步与交接

> 状态：已完成（2026-11-30：P8 的 noff `7b57d581`，合入后 main CI 的两处红由修复分支 `d7f0a840` 处理，main CI 46406483846 attempt 1 全绿，见阶段记录 §9.6、§9.7；实施完成于 2026-11-29，实施中的更正见 §3 末）。草稿经预检 [re-99](../../../reviews/re-99-M7P8预检.md) 修正（结论“修正后通过”：严重 0、重要 3、次要 15、观察 12；主控的处理在 re-99 §6，I1–I3、m1–m15 都已改入，见 §3 末“预检 re-99 的处理”）；F-1：整分支审查写进阶段记录 §9、原文在台账。基线 main `a8cb2c80`（P7 的 noff，`a8cb2c80794a63b29475c03e155904c9c3d94c1f`；main CI 46238411215 attempt 2 全绿）。设计见 [M7 设计](../M7-design.md) §2（H1–H21 `:26-48`）、§11（`:288`）、§12（P8 一行 `:312`、closeout 一行 `:313`）、§13（`:319-332`）、§14。调研与裁定在台账 `.superpowers/sdd/P8-closeout-evidence/`（不入库）：`research/scope.md`（工作项、八份输入交接的未结项、H1–H21 的现有证据、过时的文档事实、各阶段交出的条目，于 `a8cb2c80`）、`research/questions.md`（Q1–Q17）、`rulings.md`（F-1–F-17、末条“另”的四处交接缺口与起草之后的 F-18–F-21；本 spec 的 R1–R22 逐条对应：R1–R17 即 F-1–F-17，R18 是末条“另”，R19–R22 即 F-18–F-21）。P8 不改契约、服务端的产品代码、部署与 CI；要负责人定的只有 CI 的期限与作业结构和三件产品取舍（§7），P8 不等它们。新写的代码注释写 “M7/P8 spec”。阶段记录将是 `docs/v0/M7-collaboration/reviews/P8-closeout-evidence-review.md`（T1 建骨架）。

缩写：`C` = `web/apps/web/core`；`W` = `web/apps/web`；`BS` = `server/internal/bootstrap`；`E` = `e2e`；`K` = `tools/keywords.json`；`D` = M7 设计；`V0` = `docs/v0/v0-design.md`；`PD` = `docs/v0/plane-diff.md`；`FC` = `docs/v0/frontend-changes.md`；`HO` = `docs/v0/M7-collaboration/handoffs`；`HO8` = `docs/v0/M8-open-release/handoffs`；`RV` = `docs/v0/M7-collaboration/reviews`；`L` = 台账目录；`SR` = P8 的阶段记录。

## 1. 目标与边界

P8 是 M7 最后一个编号阶段（`D:312`）：在最终代码上给 H1–H21 各一条与失败路径相区分的最终证据，重跑清理与删除的规模测试并补上 M7 自己的删除数据，收掉 P1a–P7 交下、裁定给 P8 的几件小事，收敛死成员与告警，同步文档，写出八份输入交接的最终处理结果与给 M8 的 `M7-closeout`，并把 CI 的结构问题正式报告负责人。

- **回填与 phase**（§2.1，T1）：P7 的终检、最终分支 CI、合并、main CI 与归档；`K:2` 的 phase 改 `M7/P8`；总体 §9.4 的 M7 一行改“进行中”（R17）。
- **小件的结论或修**（§2.2–§2.4）：M3 交接 §2 其余三项（R4）；已归档项目的工作项在浮层里的 “State: State”（R6，限时查根因）；`PlanningReadFailure` 改名 `ReadFailure` 并移到 `core/components/common/`（R8）。
- **服务端的测试**（§2.5、§2.6）：删除规模先在基线上原样跑一次，再给夹具补上 M7 的五类数据并等两个删除任务（R2、R22，只改测试）；权限矩阵的“访客看得到全部”先核、按核的结果加或不加（R7、R19）。
- **收敛**（§2.7）：死成员 `--rows M7` 前后与读者表；告警只交收据（R9）。
- **验收**（§2.8、§2.9）：最终矩阵（R3、R5）与 H1–H21 的证据表、设计 §13 十四条的对照、M3 交接 §3 的逐项表（R11）。
- **文档与交接**（§2.10–§2.13）：文档同步（调研的 23 处，加起草时核出的两处与预检核出的九处）；八份输入交接的最终处理结果与四处缺口（R12、R13、R18）；`HO8/M7-closeout.md`（R13、R14）；给负责人的报告（R10）。

**P8 不做**：
- 新的接口、表、迁移、依赖与权限事实来源；服务端的产品代码（T5、T6 只改测试；T6 的变异只在 `mutate.py` 里临时改）。
- CI 的期限、路数、作业结构与缓存（负责人的，R10；P8 只报告、附可选做法）。
- 默认套件（`E/stories/`）的故事：不加文件、不加例，条数照旧 594（R15）；必要的浏览器证据只在 T3 的修落在 M7 的代码、又只能在浏览器里证时，放进 `E/acceptance/`（由 m6-acceptance 配置跑，CI 不跑）。
- M3 交接 §2 ③（`useWorkspaceFetch` 换 slug 不重取）的修：转 M8（R4）。
- 已归档项目的状态目录若属 M3/M4 共用的 store：不在 P8 改，写清根因并与 P6b 的 R32 并成一条交 M8（R6）。
- 再清一类告警（R9）；三件产品取舍的改动（§7，收官报告里请负责人定）。
- 设计 §13 的勾选、八份输入交接的 `status: closed`、总体 §9.4 的“已完成”、设计抬头的改写：都属 closeout（`D:313`；M6 先例 [M6 P8 spec](../../M6-cycles-modules/specs/P8-final-acceptance.md) §1 末句）。

**P8 之前 main 的样子**：M7 的五个领域在接口与页面上都已接通（P1a–P7）；设计 §14 的 P7 一行写“实施完成，待整分支审查与集成”（`D:356`），P7 的 spec A13 未勾；总体 §9.4 的 M7 一行是“未开始”（`V0:758`）；删除规模的夹具不播种 M7 的行、不等 `notification.delete_rows` 与 `navigation.delete_rows`；M7 的规模测试（列表、三个通知、写入基准）自 P1b、P3a 之后没再跑；八份输入交接都 `status: open`，其中若干条款还写着“M7 收官时定去向”；M8 没有 M7 的交接。

**P8 之后 main 的样子**：H1–H21 每条在阶段记录里有本次的接口、数据库与页面证据（各指向收据与 HEAD），设计 §13 十四条逐条对到收据或写“closeout”；删除规模在 M7 的数据上有本次的秒数与批数；M3 §2 三项、“State: State”、`ReadFailure` 都有了结论或修；文档里没有 M7 之前的过时事实；八份输入交接每个未结条款都有“处理结果（M7/P8）”；`HO8/M7-closeout.md` 约 25–30 条，各有来源与何时验收；负责人收到 CI 的三项与可选做法。

## 2. 交付合同

### 2.1 回填与 phase（T1，主控）

- **P7 的回填**（数字取自台账 `progress.md` 的“P7 的补记”一段，主控以归档 `M7-P7-integration-20261129` 的 `ci-evidence/` 与 GitHub 的作业接口只读再核，M6 P8 T1 的做法；不符即停）：[P7 阶段记录](../reviews/P7-web-favorites-recents-review.md)的状态行（`:3`）、§2 的 A13 一行（`:51`）与 §9 末句（`:243`）写：终检 fin3（`40dd08f1`）七项全 0（bootstrap 第 0 路 466.5、第 1 路 642.5 秒）、build+e2e 594、m7-pages 两引擎 201 过 1 败（H16 (page) D 的 firefox 在 `:335` 见未删：库查与项目删除的分批作业竞争）、WebKit 100 过 1 跳、其余七个配置两次都过（m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content；台账与 P7 台账原写“六个”，T1 以 fin3 的收据核正）；修 `e9c0a7cb` 之后 fin3r：m7-pages 两引擎 202、WebKit 100 过 1 跳、e2e lint 过；最终分支 CI 46235593410 attempt 1 全绿（web 913 / Unit 795；server (0) 1054 / bootstrap 588.5；server (1) 837 / bootstrap 786.8 = 65.6%；e2e (1) 849 / E2E 717；e2e (2) 1050 / E2E 940）；合并 `a8cb2c80`（父 `c9f26bc2`、`e9c0a7cb`）；main CI 46238411215 attempt 1 的 web 作业在 20 分钟期限被取消（Unit 16/16 个 turbo 任务过、该步 17m42s，慢 runner），只重跑失败的作业一次，attempt 2 全绿（web 804 / Unit 695；server (0) 915 / bootstrap 533.3；server (1) 809 / bootstrap 760.1 = 63.3%；e2e (1) 1095 / E2E 965；e2e (2) 1020 / E2E 912）；归档 `M7-P7-integration-20261129`（7870 个文件，unknown 0，清理之后核过）。[P7 spec](P7-web-favorites-recents.md) 的 A13（`:333`）照实勾选，状态行与 [P7 plan](../plans/P7-web-favorites-recents.md) 的状态行改“已完成”。
- **设计与清单**：设计 §14 的 P7 一行（`D:356`）改“已完成”，加 P8 一行（进行中，链本 spec、plan 与预检 re-99）；§12 的 P8 一行（`D:312`）链本 spec。`FC:206`（§3.1 的 M7 一行）补 P7 的合并与“P8 进行中”。
- **总体 §9.4**（R17）：`V0:758` 的 M7 一行改“进行中”，链接 `M7-design.md` 与 [re-81](../../../reviews/re-81-M7设计预检.md)（M6 的先例是设计合入时改，M7 漏了）；“已完成”留给 closeout。
- **phase**：`K:2` 由 `M7/P7` 改 `M7/P8`；`node tools/keywords.mjs` 无到期的例外（今天 82 条规则、3 个例外：两个 `until: M9`，`copy-hook` 一个 `until: M8/closeout`）；closeout 再改 `M7/closeout`。
- **阶段记录的骨架**：`SR` 建 §1–§9 的标题，照 plan T1 Step 4 的九节（§1 方法与范围、§2 验收 → Task、§3 实施中的裁定、§4 证据、§5 门禁、检查点与 CI、§6 时长、§7 交给 closeout 与 M8、§8 文档、§9 审查与集成；与 P7 阶段记录的九节不同，本 spec 的 §2.9、§2.13 用这套编号，re-99 m15），之后各 Task 往里写。
- **默认套件的条数**（re-99 I3）：T1 以 `--list` 定实数（`t1-default-list`）；基线上应为 594（P7 的 fin3 `build-e2e` 594；P7 各检查点的 574 早于 T10–T13 的五份页面故事），之后 `t8-default-list` 以它为准；不是 594 时照实写，并改本 spec 与 plan 里的数。

### 2.2 M3 交接 §2 其余三项（R4，T2）

`HO/M3-closeout.md:35`、`:36` 的三项（来源 M3/P9，`D:249` 要求 P8 逐项核对现状并写结论）。三项都是 M3 的代码、不在 M7 的页面上。

| 项 | 基线上的代码 | P8 做什么 | 结论的去处 |
|---|---|---|---|
| ② `createWorkspace` 建成之后再取列表被拒、重试遇到“slug 已占用”（`:35` 后半） | `C/store/workspace/index.ts:128-133`：建成之后 `this.list.confirm(upserted(workspace))`、直接返回，不再取列表（M3/P8a `ae8b24c1`）；单测 `C/store/workspace/index.test.ts:144` 的一格只见一次 `POST`、列表里加上新的一项 | 以这格为证（`t2-create-cell`）加一个变异：建成之后再读一次列表（`t2-mut-refetch-after-create`，这格失败） | 关：处理结果写证据 |
| ① power-K 在工作区页外打开工作区的菜单只读 store（`:35` 前半） | `C/components/power-k/ui/pages/open-entity/workspaces-menu.tsx:22-24` 只读 `workspaces ?? []`；命令面板挂在三处布局（`W/app/(all)/[workspaceSlug]/(projects)/layout.tsx:17`、`(settings)/layout.tsx:15`、`W/app/(all)/settings/profile/layout.tsx:16`），前两处在工作区的包装层之下（`use-workspace-fetch.ts:41` 经 `useWorkspacesFetch()`），个人设置一处靠侧栏的 `workspace-options.tsx:23`（`[profileTabId]/page.tsx:46` 在页面答到之前画加载圈、不挂侧栏） | 本机临时探针（不入库，收据 `t2-probe-palette-*`）：直接打开 `/settings/profile/general` 等个人设置页（含页面答到之前就按 ⌘K）与另两处布局，选“打开工作区”，看列表是否列出调用者的工作区 | 不复现：关，写探针的结论。复现、且改法只是菜单挂载时调一次 `useWorkspacesFetch()`：就地修（RED 先，新单测为回归；没有既有故事走到这个菜单——e2e 里的 “Open workspace switcher” 是侧栏的按钮，命令叫 “Open a workspace”，`web/packages/i18n/src/locales/en/power-k.json:56`——浏览器一侧的证据是修后重跑同一个探针 `t2-probe-palette-profile-after`，默认套件不加，R15，re-99 m8；§3 R4，**L!**：M3 的命令面板）。复现而改法更大：转 M8 |
| ③ 已挂载的工作区包装层换 slug 时不重取列表（`:36`） | `use-workspace-fetch.ts:41` 经 `useWorkspacesFetch()`，键恒为 `["WORKSPACES"]`（`C/hooks/use-workspaces-fetch.ts:19`）；`WorkspaceAuthWrapper` 不以 slug 为 key（`W/app/(all)/[workspaceSlug]/layout.tsx:17`，只有内层 `WorkspaceContentWrapper` 以 slug 为 key，`:21`）；`useSessionSWR` 不在聚焦时重取 | 不改；读代码确认推断仍成立 | 转 M8（§2.12 的 M7-M8 条目），验收：在别的标签页加入一个工作区，本页经应用内的链接换到它的 slug 时显示它而不是“找不到”，以单测或故事钉住；或写明维持的理由 |

### 2.3 已归档项目的工作项在浮层里的状态（R6，T3）

[P5b 阶段记录](../reviews/P5b-web-intake-files-embed-review.md) `:176`：已归档项目的工作项在通知页的浮层里，状态按钮显示 “State: State”（停用），状态的读答 200，根因未查，“M7 收官或 M8 查明原因”。

- **限时一个 Task**（T3，约半天的工作量为上限，超了停下报告主控）：先以本机临时探针（不入库，`t3-probe-*`）复现，再读代码定根因。起草时读代码得到两个候选，都要以探针证实或排除：(a) 状态 store 对没读过自己列表的项目回落到外壳读的工作区目录（`C/store/state.store.ts:114-121` 的 `getProjectStates`），工作区目录不含已归档的项目；通知页的浮层宿主读了项目的标签（`C/components/workspace-notifications/root.tsx:161` 的 `useProjectLabelsRead`，P5b T9 为同一类缺口加的），没有读项目的状态；(b) 项目 store 不给已归档的项目（`state.store.ts:90` 的 `projectOf` 是项目 store 的 `getProjectById`），`stateMap` 只留 `projectOf` 给得出的项目的状态（`:97`），即使读了状态也画不出。另核浮层之外的两处是否同样（浏览页的详情、首页“最近”在已归档项目上走链接之后的页）。
- **回归面**（re-99 o7）：就地补读状态时，通知页打开浮层多一个 `GET /api/v0/projects/{id}/states`；通知页的故事里按请求集断言的（`E/stories/collaboration/h20-notification-late-pages.spec.ts`）若因此变红，是回归，先停下报告主控，不改故事凑过。
- **按根因分去处**：
  - 属 M7 的代码（例如只是通知页的浮层宿主没有读项目的状态，照 `:161` 读标签的写法补读状态）：就地修，RED 先；单测能证就只加单测；只能在浏览器里证（浮层里状态的名字）时，加一份 `E/acceptance/h4-archived-state-peek.spec.ts`（标题 `H4 (acceptance)`，三引擎，m6-acceptance 配置跑，`E/playwright.m6-acceptance.config.ts` 的头注释改为 M6 与 M7 的验收核对）；默认套件不加（R15）。
  - 属 M3/M4 共用的 store（候选 (b)，或 (a) 的修要改状态 store 的回落规则）：不在 P8 改（跨模块即上报），把根因、复现的步骤与验收写进 M8 的一条，与 P6b 的 R32（[P6b 阶段记录](../reviews/P6b-web-workspace-views-review.md) `:196`，状态 store 的回落没有归档守护）并成一条（§2.12 的 M7-M8 条目）。
  - 根因要求契约改动（例如浮层要的状态目录要新接口）：停下报告主控（负责人）。

### 2.4 `ReadFailure`（R8，T4）

`C/components/planning/read-failure.tsx` 的 `PlanningReadFailure`（`:23`）已是规划、通知、收集箱与两种视图共用的件（[P4 spec](P4-web-notifications.md) `:485` 留给 P8：“名字的去留随最终的收敛”）。改为 `C/components/common/read-failure.tsx` 的 `ReadFailure`：纯搬移与改名，行为、类名与文案不变；doc 注释改为领域无关的说法（“一个页面或浮层读不到它要显示的东西时的说明与重试”，列出今天的读者领域）。

- **读者**（基线上 18 个文件（18 行导入、19 处 JSX）与一处测试注释，`git grep -n 'PlanningReadFailure\|planning/read-failure' -- web e2e tools`；调研的“20 个读者”另算，re-99 m3）：迭代 6（列表、详情、归档、进行中的两处——`priority-issues.tsx` 一个文件两处——与浮层）、模块 4（列表、详情、归档、浮层）、规划页的布局根 1（`C/components/issues/issue-layouts/roots/planning-page-layout-root.tsx:96`，偏好读失败时）、通知 1、收集箱 2、项目视图 2、工作区视图 2——以 `git grep` 的实数为准；测试里的一处注释（`C/components/issues/issue-layouts/roots/preferences-reread.test.tsx:8`）照实改名。
- **守卫**（re-99 m1）：`project-address-route` 的文件名单是 `K:2338` 的一条正则，其中规划目录的一组（read-failure、disabled、filter-date、applied-date-filters、list-search）含这个文件；`K:2485` 是 `samples.files.hit` 里的样例。两处都改：`K:2338` 把 read-failure 从规划那一组里拿掉、另加一项 `web/apps/web/core/components/common/read\\-failure\\.tsx`；`K:2485` 的样例换成新路径、不删（`tools/keywords.mjs` 要求样例合名单；删样例会让这条规则悄悄不再看这个文件）；规则的 `content` 不改。同一条正则里迭代目录一组的 read-failure 是旧的残项（`C/components/cycles/` 下早已没有这个文件，re-99 o6），顺手拿掉、台账写一句。`node tools/keywords.mjs`。
- **核对**：之后 `git grep -n 'PlanningReadFailure\|components/planning/read-failure' -- web e2e tools` 为空（`t4-readers-after`，包成 `sh -c` 取反、exit 0 即通过，re-99 m7）；knip 与 tsc 过；读者的既有单测与故事不改（纯搬移，没有行为可变异；回归即证据）。
- **活文档里的旧名**（re-99 m2）：`HO8/M6-closeout.md:203`（M6-M8-12，M8 未做的条目，点名 `PlanningReadFailure` 与 `planning/read-failure.tsx`）由 T12 补“处理结果（M7/P8）”写改名与新路径，原文不改；`FC:251`、`:255` 是当时的事实、不改，T10 在 `FC` 的 M7/P8 一处写明改名。

### 2.5 删除规模的夹具（R2，T5，只改测试）

`TestTheDeletionsAtTheScaleTarget`（`BS/issue_scale_test.go:19`）的夹具（`issue_scale_fixture_test.go`、`issue_scale_planning_test.go`）不播种通知、视图、收藏、最近访问与收集箱条目，也不等 `notification.delete_rows`、`navigation.delete_rows`：在 M7 的代码上“重跑”只证明 M7 没把 issue 与规划的删除变慢（`D:190`、§13 第 7 条）。照 M6/P8 T8 的做法（[M6 P8 spec](../../M6-cycles-modules/specs/P8-final-acceptance.md) §2.8）扩：

- **先跑基线**（re-99 I2，T5 Step 0）：没改过的测试在基线上原样跑一次（`t5-scale-0`，同样的环境变量与证据目录），记总秒数、每个 `issue.delete_rows` 与 `planning.delete_rows` 的运行秒数、探针的分位数、离 90 秒等待的余量。这条测试最近一次的数是 M6/P8 的（108.10 秒）；M7 的产品代码在基线上已给每次项目、工作区删除多投两种任务、给探针的每次 PATCH 多投一个分发任务，而 M7 期间它没有跑过、也没有提交动过它。`t5-scale-0` 本身不过，就是已在 main 上的问题：先停下报告主控（负责人，§7），T5 不往下做。
- **播种**（新文件 `BS/issue_scale_collaboration_test.go`，不过 300 行；`issue_scale_test.go` 只加调用，不过 220 行）：每个被删项目与邻域项目各播种若干通知（收件人与执行者是工作区的成员，挂在本项目的工作项上）、项目视图、收藏（项目、迭代、模块、视图，含一个文件夹与其中的项）、最近访问（工作项与项目）、收集箱条目（`intake_issues`，挂在本项目的工作项上）；工作区一步另有工作区视图与工作区级的收藏文件夹；数量与写法照 `seedPlanningAtScale`（`issue_scale_planning_test.go:44`：排序后的物化输入、交错插入、之后 `ANALYZE` 这些表）。数量按表写进台账，取能让**每个任务的每一步**至少两批的量（re-99 m5；R22 即 F-21：项目范围的导航任务是三步——视图、收藏、最近访问，`server/internal/modules/navigation/app/delete_rows.go:53-60`；工作区范围的是视图、收藏文件夹、收藏项三步）；批的实数从测试应用的配置读（`BS/navigation_fixture_test.go:219` 的 `cfg.Navigation.DeleteBatch`、`BS/notification_fixture_test.go:151` 的 `cfg.Notification.DeleteBatch`）。播种直接写库、有意绕过产品的上限与规则（最近访问一人一工作区 20 条，`server/internal/modules/navigation/domain/recent_visit.go:25`；收藏的次序）：规模只量删除；各表的行要满足表的约束（如 `server/migrations/sql/00054_navigation_user_recent_visits.sql:27-29`、`00049_notification_notifications.sql` 的 `data`）。
- **基线**：`issue_scale_test.go:69` 的“没有在跑的删除任务”加上 `notification.delete_rows`、`navigation.delete_rows` 两种 kind（加强，不放宽）。
- **等待与断言**：DELETE 答到之后**立即**断言两种任务都已入队（同一事务投的，不轮询；否则 `t5-mut-no-notification-job` 只会变成超时，re-99 I2 ③）——项目一步与工作区一步各找到每个被删项目的一个 `notification.delete_rows`、一个 project 范围的 `navigation.delete_rows`，工作区一步另找 workspace 范围的那一个（`server/internal/modules/notification/app/deletion_events.go` 与 `navigation/app/delete_rows_on_deletion.go`：工作区的删除为每个项目各投一个，另投工作区自己的）。完成的等待放在既有的 90 秒等待（`issue_scale_test.go:103-112`）之后、`awaitScalePlanningDeletions` 一带，窗长 120 秒，写明在代码与证据里；照 `awaitScalePlanningDeletions`（`issue_scale_planning_test.go:191`）写规模版的等待：完成、没有错误，**snooze 与批数记下而不禁止**（通知的删除按 P1b 的设计等工作项删完再删，`notification_deletion_test.go` 的 `TestAProjectDeletionDeletesItsNotificationsOnceItsWorkItemsAre`；工作项没删完就每 500 毫秒 snooze 一次，`server/internal/modules/notification/adapter/river/delete_rows.go:22`、`:68-71`；既有的 `waitNotificationDeletion`、`waitNavigationDeletion` 是小测试的 15 秒窗与“第一次尝试即完成”的断言，不套在规模上）；记运行秒数。然后断言五张表（`notifications`、`issue_views`、`user_favorites`、`user_recent_visits`、`intake_issues`）：被删项目的活的行为 0、总行数不变（软删除；物理删除属 `TestPurgeScale`），并写明每张表由哪一个任务删（`intake_issues` 由 `issue.delete_rows`，`server/internal/modules/issue/app/delete_rows.go:120`）；邻域项目的行不受影响。被删工作区自己的行（工作区视图、收藏文件夹、收藏项，`project_id` 为空）另断言：活的为 0、总行数不变；另一个工作区（`acme`）的同类行不动（re-99 m5 ②）。证据（秒数、批数、snooze 数）写进 `NERVE_SCALE_EVIDENCE` 的目录。
- **停止线**：既有的断言一行不改；加进来的行若扰动了既有的 90 秒等待（`issue_scale_test.go:103`）或单次运行的断言（`scaleSingleRun`）——与 `t5-scale-0` 比，不与 M6 的 108.10 秒比——停下报告主控，不放宽；若暴露产品的删除缺陷，先提交证据，属 M7 本地的在根因处修，跨模块的上报。
- **变异**（只计能让断言在所测处失败的）：navigation 的删除少一步（最近访问，`t5-mut-nav-no-recents`）；通知的删除不投任务（`t5-mut-no-notification-job`）；issue 的删除步骤里去掉 `intake_issues`（`t5-mut-issue-steps-no-intake`）；把邻域项目算进被删的集合（测试一侧的检查之检查，`t5-mut-neighbour-counted`）。每次是一整次规模运行，一次一个容器套件。

### 2.6 权限矩阵的“访客看得到全部”（R7，T6）

M6/P8 为规划的 13 个写加了变体行（`BS/permission_matrix_guests_see_all_test.go`，守卫 `TestEachPlanningWriteHasAGuestsSeeAllMatrixRow` `:106`），理由是规划的行用的 `cycleColumns` 里，只看自己的访客对别人的目标答 404，把写误改成读级时矩阵抓不到。M7 同形的写是 `updateView`、`deleteView`、`triageIntakeIssue`、`updateIntakeIssue`、`deleteIntakeIssue`。

- **先核**（R7 的第一步）：这五个写在矩阵里的默认访客列答 403 还是 404。起草时读代码所得（T6 以聚焦运行与变异证实）：五个写的行都在工作项表上（`issueColumns`，`BS/permission_matrix_issue_columns_test.go:39`），这张表本来就有“访客·全部”一列（`callerGuestAll`，`:26`：私有项目里看得到全部工作项的访客），五行在这一列都是 403（`updateView`、`deleteView` 经 `onAView` 的第四个参数，`BS/permission_matrix_views_test.go:63`、`:98`、`:101`；`triageIntakeIssue` 经 `onAnIntakeItem`，`permission_matrix_intake_test.go:63`；`updateIntakeIssue`、`deleteIntakeIssue` 经 `bySubmitter` 把这一列设为 `other`，`permission_matrix_intake_items_test.go:79-82`、`:40`、`:56`）；只看自己的访客对别人的目标答 404 的是另一列（`callerGuestOthers`）。
- **核的结果是 403**（R19 即 F-18，经 re-99 I1 改正）：不加变体行，以变异写明每一列守的是哪一条规则。三个要杀的变异：分诊改判读的动作（`server/internal/modules/issue/app/triage_intake.go:71` 的 `action: domain.ActionTriageIntake` → `action: domain.ActionRead`，`t6-mut-triage-as-read`）、删除条目改判读的动作（`delete_intake.go:56` 的 `domain.ActionDeleteIntake` → `domain.ActionRead`，`t6-mut-delete-intake-as-read`），预期都杀在 `callerGuestAll` 一格；项目视图的修改改判读的动作（`server/internal/modules/navigation/domain/actions.go:63` 的 `Update: ActionViewUpdate` → `Update: ActionViewRead`，`t6-mut-view-update-as-read`），预期杀在 `callerGuestOwn` 一格、`callerGuestAll` 一格照旧 403——矩阵给访客播了他自己的视图（`BS/permission_matrix_seed_views_test.go:38-41`），服务端先按动作判角色、再判所有者，`view.read` 放行访客（`server/internal/modules/access/domain/rules.go:227`）而 `view.update` 只放管理员与成员（`:233`），动作改判读之后访客改自己的视图两道都过；可在同一行再加 `Delete: ActionViewDelete` → `Delete: ActionViewRead`。一个照预期存活的对照：修改条目改判读的动作（`server/internal/modules/issue/app/update_intake.go:59` 的 `domain.ActionUpdateIntake` → `domain.ActionRead`，文件里恰一次，`t6-ctl-update-intake-as-read`），理由是 `intake.update`（`rules.go:171`）与 `issue.read`（`:144`）放行的角色相同，访客的 403 出自提交者规则（同一行的 `check: intakeEditor(...)`）；这是读代码所得，被杀就照实写。每个变异在台账逐格列出失败的列，写明其中有没有 `callerGuestAll`。H19 的证据表写：`callerGuestAll` 一列靠角色规则挡的是分诊与删除条目（两个变异杀在这一列）；视图的两个写在这一列靠所有者规则挡，它们的角色规则由“访客·自己”一列（`callerGuestOwn`）守；修改条目的角色规则与读相同，没有可降的级，访客由提交者规则挡。
- **核的结果是 404**（与起草时的阅读不符）：照 M6/P8 §2.7 加五行变体与守卫（新文件，守卫照 `:106` 的形状认 `issue`、`navigation` 标签下这五个写），两个变异各杀对应的格；记 `TestPermissionMatrix` 改前改后的时长，增加超过 60 秒即停下报告（第 1 路的余量是负责人的开放问题）。
- `TestPermissionMatrix` 在第 1 路（桶 46，`tools/go-test-shard.sh:15-18`）：加行带来的增量单独记、算作已知原因，检查点的 +30 秒照旧是管事的那一条（re-99 m14）。两种结果都记 `TestPermissionMatrix` 的聚焦运行（`-run 'TestPermissionMatrix|Coverage|Matrix|EveryColumnCalls|DecideMany'`）的格数与秒数（`t6-matrix-before`，加行时另有 `t6-matrix-after`）。

### 2.7 死成员与告警（R9，T7）

- **死成员**（`HO/M1-closeout.md:22` 的关闭条件：`--rows M7` 的每一行消失或写进审查）：T1 在基线跑一次（`t1-dead-before`），T7 在代码 Task 之后再跑（`t7-dead-after`，先 `react-router typegen`），整份 tsv 比对、入台账。基线（P7 终表 `L/dead-members/dead-p7-final.tsv`，1706 行）的 `--rows M7` 约 115–116 行，其中约 106 行在测试、替身与夹具里（读者是测试本身），产品文件约 9 行：`web/packages/types/src/view-props.ts:82-84`（`IIssueFilterOptions` 的 `mentions`、`created_by`、`labels`）与 `:147-150`（`TSpreadsheetColumn` 的四个），路径含 “view” 被归到 M7、实属 M4（P6a 已判“随 M4 的整理（M8）”）；`C/components/views/applied-filters/root.tsx:28` 的 `key`、`i18n_title`（`as const satisfies` 的表，经数组读，误报）。以 node 的实数为准。读者表逐行写进 `SR` §4。`view-props.ts` 的七行在 P7 终表里没有读者，但它们是 M4 共用的类型，**P8 不删**（re-99 m6）：读者表标“M4 的，交 M8（`HO8/M4-closeout.md:103-105`）”，`HO/M1-closeout.md:22` 的关闭条件以“写进审查”满足；`applied-filters/root.tsx:28` 的两行写误报。别的真死成员（没有读者、属 M7 的）删除并复扫没有新行；有读者的写明读者。
- **告警**（`HO/M1-closeout.md:36` 的关闭条件）：只交收据，不另清一类（R9）。M7 全期改动的文件——`git diff --diff-filter=AMR --name-only d5b5134e..HEAD` 的 `.ts`/`.tsx`（`d5b5134e` 是 M7 的起点，[M7 设计](../M7-design.md)抬头：M6 收尾之后 CI 的两项改动合入）——oxlint 0 的收据（`t7-oxlint-m7`，照 `L/t14-oxlint-files.py` 的写法另存 `L/t7-oxlint-m7.py`，基线换成 `d5b5134e`）；各包 `check:lint` 的上限等于实际（web 14、`@nerve/hooks` 3、`@nerve/propel` 6、`@nerve/ui` 4、`@nerve/utils` 2，其余 0；`t7-lint-caps`）。web 的 14 条没有一条在 M7 的领域（命令面板 6、外壳 5、M3 1、M8 2，调研的推断清单，T7 以 `oxlint --format=json` 核实写进 `SR`）。M7 期间上限的变化 40 → 31（P4）→ 18（P5a）→ 14（P6a `e2a8ba42`），清的一类是 P4 的 `no-empty-pattern`。
- **`getTabIndex` 与 `projectMemberIds` 的删除核对**（`D:312`、H21）：`git grep -n 'getTabIndex\|ETabIndices\|TAB_INDEX_MAP\|tab-indices' -- web e2e tools` 为空、`git ls-files | grep tab-indices` 为空（`t7-tabindex-gone`；“应为空”的检查都包成 `sh -c` 取反，exit 0 即通过，re-99 m7）；`projectMemberIds` 只剩 `C/components/issues/issue-detail-widgets/sub-issues/title-actions.tsx` 的局部变量（来自显式的 `getProjectMemberIds(projectId, false)`，M4/P16 已说明不算读者），store 上的 getter、注解与接口声明都不在（`t7-member-ids-gone`：排除 `title-actions.tsx` 之后取反）；`IDropdownProps.tabIndex?`（`web/packages/ui/src/dropdowns/helper.tsx:25`）是非正索引的共用属性，P6a 已独立核过保留。

### 2.8 最终矩阵（R3、R5，T8）

在最终产品候选上运行，每条一个收据（`run-check.py`，原件入台账），一次一个容器套件：

- **本机七项、build+e2e 与八个页面配置**：T7 末的检查点 1（`final.sh cp1`，§2.14）在产品候选上；T8 不重跑，证据表指向 `cp1-*`。默认套件的条数（`t8-default-list`：`--list`，与 T1 的 `t1-default-list` 相同，基线上应为 594，re-99 I3）。
- **Go 的 `-v` 全量**（R5）：`GOFLAGS='-p=1 -v' make test-shard SHARD=0 SHARDS=2`、`SHARD=1` 各一次（`t8-go-v-shard0`、`t8-go-v-shard1`），两份日志合成逐例的 `--- PASS` 表（`t8-go-v-cases`，顶层与子例分开计数、SKIP 列出），对 H1–H21 的表。与 CI 同一分法，不撞 20 分钟的整包期限（不分路的 bootstrap 本机约 17 分钟，P1b T9 的裁定）。这两次带 `-p=1 -v`、与检查点的命令不同，只记时长，不套第 1 路的 +30 秒（re-99 m14）。
- **矩阵的聚焦运行**（`t8-matrix`）：`go test -p=1 -count=1 -v ./internal/bootstrap -run 'TestPermissionMatrix|Coverage|Matrix|EveryColumnCalls|DecideMany'`，记格数（`--- PASS` 行）与秒数。
- **规模**（R3；冻结不跑：M7 没动它）：在 `server/` 下以 `go test -p=1 -count=1 -v -timeout=<上限> ./internal/bootstrap -run '^<名字>$'` 各跑一次，证据目录在台账：
  - `TestPurgeScale`（`NERVE_PURGE_SCALE=1`；夹具已含 M7 的五张表，`BS/purge_scale_fixture_test.go:24-31`）：`t8-purge-scale`；对照 M6/P8 的 5.52 秒、660,035 行。
  - `TestTheDeletionsAtTheScaleTarget`（扩过的，`NERVE_MEASURE_SCALE=1`）：`t8-delete-scale`；对照 M6/P8 的 108.10 秒，M7 的两个任务各自的秒数、批数与 snooze 另列。
  - `TestIssueListScale`（`NERVE_LIST_SCALE=1`，含 P3a 的工作区场景与 M4 插入段的拥挤库）：`t8-list-scale`；对照 P3a 的表（[P3a 阶段记录](../reviews/P3a-workspace-list-review.md) `:45-58`；十项目·标签名排序 1.61× 是负责人 2026-11-20 接受的，照记）。
  - `TestAFanoutToAThousandSubscribers`、`TestTheAutoArchiveRoundWithAndWithoutNotifications`、`TestRequestsWhileAFanoutBacklogDrains`、`TestThePatchBenchmark`（`NERVE_MEASURE_SCALE=1` 与 `NERVE_SCALE_EVIDENCE`，`BS/issue_patch_benchmark_test.go:23-33` 的 `measuredScale`）：`t8-fanout-scale`、`t8-auto-archive-scale`、`t8-backlog-scale`、`t8-patch-benchmark`；对照 P1b 的数（[P1b 阶段记录](../reviews/P1b-notification-core-review.md) `:71-105`）。写入基准只记分支的数、与 P1b 的分支数比（不建临时 worktree 跑基线）。
- **间歇项的隔离重复**（各 `--repeat-each=5`，在它出过的引擎；带 WebKit 的单独 `--workers=2`）：M6-M8-07（F11 (page) 的中止读取，chromium）；H16 (page) D（firefox，`e9c0a7cb` 修过）；C10 的 WebKit 预载（WebKit）；H8 测试 A（`E/stories/collaboration/h8-intake-close-page.spec.ts:97`）在 WebKit 里本就跳过（`:104-107`），只在 chromium 与 firefox 重复（re-99 m9）；F16 (page, peek)（firefox）；C12（firefox）；M6-M8-01 的 C7（chromium）。会撞上外因的写明外因（M6-M8-05 的端口、代理 TUN 的 C8/C12：以分支 CI 判）。收据 `t8-repeat-*`。
- **修复轮之后**：自 T8 以来只改了文档或无关测试的行沿用 T8 的原件；改了产品代码时，受影响的行在最终候选上重跑（`final.sh fin` 覆盖七项与八个配置；规模、隔离重复与 `-v` 的全量不在 `final.sh` 里，受影响时单独重跑）。

### 2.9 H1–H21 最终证据表、设计 §13 的对照与 M3 交接 §3 的逐项表（R11，T9）

- **证据表**（`SR` §4，每个 H 一行，照 [M6 P8 阶段记录](../../M6-cycles-modules/reviews/P8-final-acceptance-review.md) §4.3 的 G1–G20 表）：接口与数据库（Go 用例名、本次在 `t8-go-v-cases` 里的通过数，规模用例指向各自的收据）；接口故事与页面故事（默认套件 chromium 的 `cp1-build-e2e`、m7-pages 三引擎的 `cp1-m7-pages` 与 `cp1-m7-pages-webkit`，本次的结果）；HEAD。没有带编号页面故事的 H（H18 删除图、H19 权限矩阵、H21 收尾）写明证据所在，不为凑编号写故事。各 H 的来源（调研 `scope.md` (c)，T9 照实核对）：

| H | 接口与数据库（`BS/`） | 故事（`E/stories/collaboration/`） | P8 另要 |
|---|---|---|---|
| H1 | `issue_subscriptions`、`issue_subscribed_answers`、`issue_subscription_write_locks`、`permission_matrix_subscriptions` | `h1-subscription`、`h1-subscription-page` | — |
| H2 | `notification_changes`、`notification_collaboration_writes`、`notification_issue_writes`（含 `TestWorkItemWritesThatNotifyNoOne` 的转移一格 `:369`）、`notification_fanout*`、`notification_retry`、`notification_rollback`、`notification_interleaving`、`notification_change_interleaving` | `h2-h4-notifications`、`h2-h4-notification-cards-page`、`h2-h4-auto-archive-page` | 三个通知的规模 |
| H3 | `notification_mentions` | `h2-h4-notifications` | — |
| H4 | `notification_recheck`、`notification_visibility`、`notification_other_ends`、`notification_refs`、`access_decide_many`（批量判定与 `Authorize` 的等价，单列一行） | 同 H2 | T3 的结论 |
| H5 | `notification_list`、`notification_api`、`notification_guest_rule_sql` | `h5-h7-notification-inbox`、`h5-notification-list-page` | 已知缺口 R25（§7） |
| H6 | `notification_mark_all_read`、`notification_mark_all_read_interleaving` | `h5-h7-notification-inbox`（标题 “H5–H7 (API)”，`:72`）、`h6-notification-states-page` | — |
| H7 | `notification_api` | `h5-h7-notification-inbox`、`h7-unread-counts-page` | 已知 R6（§7） |
| H8 | `intake_submit`、`intake_boundary`、`intake_invariant` | `h8-intake-submit`、`h8-intake-submit-page`、`h8-intake-close-page`（测试 A 在 WebKit 以写明的原因跳过） | WebKit 一格交 M8 |
| H9 | `intake_list`、`intake_counts`、`issue_intake_projects` | `h9-intake-list`、`h9-intake-list-page` | 已知 R8（§7） |
| H10 | `intake_triage`、`intake_interleaving` | `h10-intake-triage`、`h10-intake-triage-page`、`h10-intake-accept-page`、`h10-intake-embed-page` | — |
| H11 | `intake_edit`、`intake_edit_interleaving`、`intake_assets`、`issue_intake_answers` | `h11-intake-assets`、`h11-intake-content-page`、`h11-intake-links-assignees-page`、`h11-intake-attachments-page`、`h11-intake-images-page`（`[local]`、`[s3]`） | F16 类的隔离重复 |
| H12 | `navigation_project_views`、`navigation_views_round_trip`、`navigation_views_interleaving*`、`permission_matrix_views` | `h12-project-views` 与四份 `h12-*-page` | — |
| H13 | `issue_workspace_list`、`issue_workspace_list_world`、`workspace_labels_visibility` | `h13-workspace-list`、`h13-workspace-labels`、`h13-workspace-list-page`、`h13-workspace-view-page` | `t8-list-scale` |
| H14 | `navigation_workspace_views`、`navigation_views_world` | `h14-workspace-views`、`h14-workspace-views-list-page` | — |
| H15 | `navigation_favorites*`（world、folders、sight、follow、follow_projects、interleaving 四份） | `h15-favorites`、`h15-favorite-stars-page`、`h15-favorites-sidebar-page` | — |
| H16 | `navigation_favorites_follow*`、`navigation_favorites_deletion_window` | `h16-favorite-cascades`、`h16-favorite-cascades-page` | H16 (page) D 的隔离重复 |
| H17 | `navigation_recent_visits*`（cap、follow、sight、interleaving 三份、world）、`navigation_recent_visit_locks` | `h17-recent-visits`、`h17-recent-visits-page` | 已归档项目的工作项行没有状态（§7） |
| H18 | `notification_deletion`、`navigation_views_deletion_window`、`navigation_favorites_deletion_window`、`purge_catalog`（37 张表）、`TestNewAppNotificationJobCatalog`、`TestNewAppNavigationJobCatalog`、收集箱的删除守卫 | 目录式的删除断言 `E/fixtures/assert/catalog.ts`（含五张 M7 的表）经 `E/stories/project/p4-archive.spec.ts`、`E/stories/workspace/w2-landing.spec.ts`、`w3-workspace-settings*.spec.ts`，清理 `E/stories/issue/i21-purge.spec.ts`；页面一侧指向 H16、H17 页面故事里删除之后的断言 | `t8-purge-scale`、`t8-delete-scale` |
| H19 | `permission_matrix_test.go` 的 `TestPermissionMatrix` 与覆盖守卫；M7 的行在 `permission_matrix_{subscriptions,notifications,intake,intake_items,views,favorites,recent_visits,collaboration,workspace}_test.go` | 页面一侧指向各页面故事里访客与只看自己的格 | `t8-matrix` 的格数；§2.6 的结论（`callerGuestAll` 以角色规则挡分诊与删除条目；视图的两个写在这一列靠所有者规则，角色规则由 `callerGuestOwn` 守；修改条目由提交者规则挡） |
| H20 | — | 九份 `h20-*-pages`（favorites-home、intake、intake-keys、intake-late、notification、notification-late、view、views-palette、workspace-view）；复制失败在 H12、H14 的页面故事 | m7-pages 三引擎 |
| H21 | `K` 的 `old-notification-urls`、`old-intake-urls`、`old-view-urls`、`old-favorite-urls`；无 M7 的到期例外 | — | §2.7 的四个收据、八个页面配置 |

- **设计 §13 的对照**（`D:319-332` 十四条）：第 1 条 = 上表；第 2–5 条 = 对应 H 行与 `api/testdata/issue-order.json` 的四个读者（Go 三处与 `C/lib/issue-order.test.ts`）；第 6 条 = 矩阵、契约里没有 `put:`、每个操作有矩阵行（覆盖守卫）；第 7 条 = H18 与两个规模；第 8 条 = 四条 `old-*-urls`、`@nerve/api-client` 的类型、`useSessionSWR`；第 9 条 = M3 §3 的逐项表、死成员、告警；第 10 条 = `copy-hook` 没有 M7 的例外、`getTabIndex`/`projectMemberIds` 的收据、`PD`、`FC`；第 11 条 = §2.11、§2.12；第 12 条 = 终检、整分支审查、分支与 main CI（T14）；第 13、14 条写“closeout”。不勾选（closeout 勾）。
- **M3 交接 §3 的逐项表**（R11，`SR` 的一节；关闭条件 `HO/M3-closeout.md:97`“M7 的评审写明上面每一项的浏览器核对”）：每个条款一行——条款与行号、各阶段的处理结果（P4–P7）、本次通过的故事与引擎（指向 `cp1-*`）。“筛选的按钮”（`:79`）的“M7 的 7 个调用方”逐个写去向：以 [M3 收尾 spec](../../M3-workspace-project/specs/closeout.md) 附录 A.4 的表与今天的 `git grep -n '<FiltersDropdown' -- web/apps/web` 为底；今天 M7 的调用方是四个（re-99 o12：`C/components/inbox/filters/menu.tsx:260`、`C/components/views/view-list-header.tsx:125`、`W/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx:63`、`W/app/(all)/[workspaceSlug]/(projects)/workspace-views/(detail)/[globalViewId]/header.tsx:140`），另三个随旧层删了（T9 写明随哪一段删）；四个今天的调用方逐个对到故事，哪一个没有故事走到名字、`aria-expanded` 与 Escape 之后的焦点，在 T9 停下报告主控（补一条 `E/acceptance/` 的核对或写明理由，R15）。M6 的同一张表放在收尾记录（[M6 收尾记录](../../M6-cycles-modules/reviews/closeout-integration.md) §3），M7 放在 P8（R11）。

### 2.10 文档同步（R17，T10）

调研的 23 处过时事实（`scope.md` (d)），行号以基线为准（起草时核过，与调研有出入的已改），加起草时核出的两处（第 15 行）与预检核出的九处（re-99 m11，表末 24–32 行）：

| # | 位置 | 过时的 | 改为 |
|---|---|---|---|
| 1 | `V0:171`（§3.2） | `POST /notifications/mark-all-read` | `POST /api/v0/workspaces/{slug}/notifications/mark-all-read`（`api/modules/notification.yaml:114`；请求体是列表的筛选，回答标了几条） |
| 2 | `V0:280`（§5.2 标题） | 共 44 张：43 张来自 Plane，1 张新增 | 共 43 张：42 张来自 Plane，1 张新增（`intakes` 不建，M7 §15 A） |
| 3 | `V0:296`（§5.2 表） | `intakes`、`intake_issues` | `intake_issues`（条目挂在项目上，开关 `intake_view`） |
| 4 | `V0:303`（§5.2 末） | 未保留的 53 张 | 54 张 |
| 5 | `V0:390-396`（§6.2 issue） | 以工作项为根的 15 张表；职责不含收集箱、关注、工作区列表 | 16 张（加 `intake_issues`，M7 设计 §4.1、§15 A）；职责加收集箱（提交、分诊、列表、待处理数）、关注、工作区跨项目列表 |
| 6 | `V0:398` | `intake/ 需求收集箱` | 删去（`D:167`）；实际模块另有 `instance/`，是更早的漂移，不属 M7：照实补一行并在 `SR` §8 写明 |
| 7 | `V0:399-400` | navigation、notification 只一句 | navigation 三张（`issue_views`、`user_favorites`、`user_recent_visits`），notification 一张（`notifications`），只经端口 |
| 8 | `V0:431`、`:433`（§6.3 第 3 条） | 通知/Webhook 仍按后续阶段接入 | 通知已接入（M7/P1b）；planning、project 新增三种归档事件（M7 §6.1、§15 D1）；删除另投 `notification.delete_rows`、`navigation.delete_rows` |
| 9 | `V0:489-500`（§6.6 的代码块） | 自动关注：创建人、负责人、评论人；notification 投递 notify 任务；notify 为关注者和被提及的人生成 | 自动关注另含能读的被提及者（M4 3.12）；评论的提及由 issue 算、不存；订阅者只投 `notification.fanout`（一事件一任务，自动归档批量投，nerve 自己的写最低优先级）；任务以 `FOR SHARE` 锁工作项行、发送时按读权限复核、一条 `INSERT … ON CONFLICT DO NOTHING`；`issue.deleted` 同事务软删通知；项目、工作区删除经 `notification.delete_rows`（`D:225-229`、P1b spec） |
| 10 | `V0:517`（§6.7 表） | 后续：通知分发、Webhook 投递 | 已接入：通知分发（`notification.fanout`）、通知与导航的分批删除；后续：Webhook 投递 |
| 11 | `V0:338`（§5.5） | 迭代归档时，同时移除指向它的收藏 | 迭代、模块的删除与归档、视图的删除、项目的删除与归档都移除所有人的相关收藏，恢复不加回（M7 §3.8） |
| 12 | `V0:758`（§9.4） | M7 未开始 | T1 已改“进行中”（§2.1）；closeout 改“已完成” |
| 13 | `PD:12`（§一） | 保留 43 张、不保留 53 张、共 44 张 | 42、54、43 |
| 14 | `PD:26`（§一 B） | 被新架构替代（7 张），没有 `intakes` | 加一行 `intakes`：收集箱就是项目的开关 `intake_view`，条目直接挂项目（M7 §15 A），计数 8 |
| 15 | `PD` 的 M7 行 | 核对没有残句：搜“随 M7”与“（M7）”两种写法（re-99 m11） | 照实；起草时核出两处：`PD:493`（迭代的收藏与日期检查）与 `:512`（模块的收藏）的 Nerve 一栏仍写“M7 随收藏加回”，改为 M7/P7 已加回（星、命令、连带） |
| 16 | `FC:206`（§3.1 的 M7 行） | 进行中：…P7 实施完成，待整分支审查与集成 | T1 补 P7 的合并；T10 写 P8 的一句；closeout 改“已完成” |
| 17 | `FC:214` | 视图仍待 M7 | 视图的列表由 M7/P6a（`PROJECT_VIEW`）、P6b（`GLOBAL`）在新引擎恢复 |
| 18 | `FC:334`（收集箱的分诊状态） | M7 随收集箱的接口加回 | 不加回：条目的状态就是收集箱的状态（M7 §3.6、P2a、P5a R24，`HO/M3-closeout.md` §1 的 P2a 结果） |
| 19 | `D:3-5`（设计抬头） | 只写设计阶段 | P8 不动；closeout 改 |
| 20 | `D:356`（§14 的 P7 行） | 实施完成，待整分支审查与集成 | T1 已改（§2.1） |
| 21 | `README.md:74` | 保留 M6/M7 仍活的焦点索引与成员 getter | 已在 M7/P6a 全套删除 |
| 22 | `README.md:69`、`:73` 一带（能用的页面） | 没有 M7 的页面 | 加“协作（M7）”一条：通知、收集箱、视图与工作区跨项目列表、收藏、最近访问 |
| 23 | `README.md:100` 之后（验收运行） | 没有 M7 的 | 加“M7 的验收运行”：`test:m7-pages` 三引擎与条数（P8 时的数）、本机 WebKit 单独 `--workers=2`，M7 的规模测试的命令（§2.8 的七个，照 M6 的 `:100` 一条） |
| 24 | `PD:458`（迭代的归档、恢复） | 归档时移除收藏随 M7 | M7 已做：归档移除所有人的相关收藏（M7/P3c 服务端、P7 网页） |
| 25 | `PD:465`（模块的归档、恢复） | 同上 | 同上 |
| 26 | `PD:532`（跨项目的行的迭代与模块） | nerve 没有工作区级的迭代、模块列表（M7） | M7 也没有加（[P6b spec](P6b-web-workspace-views.md) R5：工作区页的 11 个筛选词不含 `cycle_id`、`module_id`）：去掉“（M7）”，写明 v0 不加 |
| 27 | `PD:187`（`issue_activities` 的 `verb`） | M7 的收集箱随它的迁移放宽 | 已放宽（M7/P2a，见 `PD:190`），改为指向那一行 |
| 28 | `FC:383`（§3 的末段） | M6…P8 最终验收进行中，M7 的领域接口仍未完成 | M6 已完成；M7 的五个领域已接通（P1a–P7），P8 收官进行中 |
| 29 | `FC:335`（工作区级的标签） | 标签筛选没有选项……M7 的视图决定 | M7/P6b 已加工作区标签目录（`workspace_labels_visibility`，H13），写明现状 |
| 30 | `README.md:69` 的末句 | 视图、收藏、通知、Webhook 等领域由 M7–M8 继续对接……不能把保留的领域页面当成已可用 | 视图、收藏、通知、收集箱与最近访问已由 M7 接通；Webhook 等仍由 M8 |
| 31 | `README.md:100`（删除规模的说明） | 含迭代、模块与两张归属表 | 按 T5 的结果补 M7 的五张表与两种任务；T3 若加了验收文件，“11 条”与标题 `G<n> (acceptance)` 的说法按 T3 的结果跟上 |
| 32 | `V0:184`（工作项列表） | 两者的 `IssueListPage` | 三者：加 M7/P3a 的 `listWorkspaceIssues`（`api/modules/issue.yaml:388`） |
| — | `HO8/M6-closeout.md:90`（M6-M8-04 的“轮流分”） | — | 不改原文，在 §2.12 补处理结果（shard-hash 整审 m-4，[分路记录](../reviews/shard-hash-review.md) `:49`） |
| — | `FC:251`、`:255`（`PlanningReadFailure` 与 `planning/read-failure.tsx`） | — | 当时的事实、不改；T10 在 `FC` 的 M7/P8 一处写明 T4 的改名与新路径（re-99 m2） |

文档链接零断（`doc-links.py`）；改 `PD` 中 Plane 的行号时对照主目录的只读 `plane/` 核过。

### 2.11 输入交接的最终处理结果（R12、R13、R18，T11）

八份输入交接（`HO/`）每个未结条款写“处理结果（M7/P8）”：完成的指向证据，转交的写去处（`HO8/M7-closeout.md` 的锚点）；`status` 不改（closeout 改 `closed`）。

| 交接 | 条款 | P8 写什么 |
|---|---|---|
| `M1-P2-trim-content`、`M1-P3-trim-platform` | 已有 P3c–P7 的结论 | 一句总结，可关（closeout 关） |
| `M1-closeout` | 死成员（`:22`）、oxlint（`:36`） | 最终 `--rows M7` 与读者表（§2.7）；**补 P5b、P6a、P6b 的死成员结果**（各自阶段记录 §5，交接漏写，R18）与 P6a 的上限 18 → 14（`e2a8ba42`，R18）；M7 全期改动文件 0 的收据；清一类 = P4 的 `no-empty-pattern` |
| `M2-closeout` | §1、§2、§3、§4、§6 已关；§5（`:69-79`） | **补 §5 的两张表**（R18）：`notifications`（`receiver_id` `CASCADE`、`triggered_by_id` `SET NULL`、`issue_id` 不是外键）与 `intake_issues`（`issue_id` `CASCADE`、`duplicate_to_id` 不是外键，§15 D2）的去处，指向 M7 设计 §4.2（`D:176`、`:178`）、§4.3 与 P1b、P2a 的 spec |
| `M3-closeout` | §2 `:35`、`:36` | §2.2 的结论（②关、①按 T2、③转 M8） |
| | §2 `:37` 的收藏 `console.error` | **补 P7 的结果**（R18）：`favorite-items/common/helper.tsx` 随 P7 T3 的 `4b2ba865` 删去，侧栏收藏没有 `console.*`，失败经 `useRefusalToast`（[P7 spec](P7-web-favorites-recents.md) §2.3）；同时更正 [P7 spec](P7-web-favorites-recents.md) §3 补记 1（`:297`）的说法（M3 交接 `:37` 的末句确实点名了收藏的 `console.error`），以“M7/P8 更正”一句追加，不改原文 |
| | §3（`:53-97`） | 指向 `SR` 的逐项表（§2.9） |
| | §4 守卫的阶段（`:123-125`） | `copy-hook` 的 4 个 `M7/closeout` 例外都已删（P5a 1、P6a 1、P6b 2），关闭条件满足；closeout 改 phase 时最后核一次 |
| `M4-closeout` | M7-04 第三条（`:112`，迭代的命令面板结果） | 迭代、模块的搜索结果已由 M6/P7c 在项目范围按真实接口恢复（[M6 P7c spec](../../M6-cycles-modules/specs/P7c-palette-mobile.md) §2.4），视图由 P6a、收集箱按 P5a R24 不给；关 |
| | M7-05 的“M8 只做全应用最后核验”（`:127`） | 转 M8 |
| `M5-closeout` | M5-04（原文转交） | “M7 结束时的事实”：M7 没有加投递任务的命令；原文经 M6-M7-08 转 M8 |
| `M6-closeout` | M6-M7-03（`:51`） | “v0 不做（§15 D4）”，关，指向 `PD` 的“命令面板的搜索：迭代、模块（M6/P7c）”一行（R12） |
| | M6-M7-06（`:104-110`） | **补**（R18）：回答“不要”——Plane 跳过迭代、模块的变化（`D:73`）；[P1b spec](P1b-notification-core.md) `:57` 定转移不通知；组合测试 `TestWorkItemWritesThatNotifyNoOne`（`BS/notification_issue_writes_test.go:344`，转移一格 `:369`）钉住；关 |
| | M6-M7-08（`:123-168`） | “M7 结束时的事实”：`server/cmd/nerve` 与 `BS/users.go`、`workspaces.go`、`commands.go` 仍不构造 River 客户端；M7 新增的投递都在服务里（`notification.fanout`、`notification.delete_rows`、`navigation.delete_rows`）；原文转 M8（R13） |
| | M6-M7-09（`:170-193`） | “未触发”（M7 没让迭代、模块带文件，视图的 `description` 是纯文本，P3b），关并照原文转 M8（`:193` 的原要求，R13） |

### 2.12 M8 交接（R13、R14，T12）

- **新建 `HO8/M7-closeout.md`**：头部照 `HO8/M6-closeout.md:1-10`（`status: open`、`from: M7/P8`、`to: M8`、`created`、标题列出各条、一段“这是接收方尚待完成的工作……”），开头一段另写明 `D:288` 的“对等验收”落在 [M6-M8-17](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-17) 的补记（re-99 m12 ⑤）；每条 `<a id="M7-M8-xx"></a>`、`## M7-M8-xx 标题`、现状（观察或事实，带来源的阶段记录行）、**何时验收**；按主题并成约 25–30 条（R14），每条下逐个列原条目的来源行，**每个来源行有它自己的验收**（re-99 m12 ①）：来源里约 40 行自己没有“何时验收”（P1c `:72-73`、P2a `:86-88`、P2b `:77-79`、P2c `:64-68`、P3a `:83-85`、P3b `:91`、M4fix `:52-56`、分路记录 `:54-55`、P4 `:143-147`、P5a `:149-154` 全部，P5b、P6a、P6b、P7 各有几行），由 T12 逐条写出可核的验收，不许只抄观察；收据 `t12-acceptance-count` 数每条下的来源行与验收行，两者相等。主题的草案（T12 照阶段记录核对来源、可并可拆，总数在 25–30）：

| 条 | 主题 | 主要来源 |
|---|---|---|
| 01 | 通知表的增长与分发耗时（通知不设保留期） | `D:92`、`D:255`、`D:288`；P1b 的规模（`RV/P1b-notification-core-review.md:71-105`）与 T8 的数 |
| 02 | 通知的行为观察：快照在任务运行时读；被拒的迟到回答在同一会话的新页面提示；夏令时结束那天重复的半点 | `RV/P4-web-notifications-review.md:143`、`:144`、`:146` |
| 03 | 首个投递任务的 CLI（原文转交，嵌 M6-M7-08，再加一层围栏） | `HO/M6-closeout.md:123-168` |
| 04 | 迭代与模块成为资产宿主的条件（原文转交，M7 未触发，嵌 M6-M7-09） | `HO/M6-closeout.md:170-193` |
| 05 | 分批锁的写法 `IN (SELECT … LIMIT … FOR UPDATE)` 23 处 | `RV/P1c-notification-api-review.md:72` |
| 06 | 契约测试不设 `SkipSettingDefaults` | `RV/P1c-notification-api-review.md:73` |
| 07 | 测试的隔离与前提：锁检查的 R10 缺口、启动任务的隔离、`purge_late_deletion_test.go` 的一小时前提、`writesOnAProject` 按标签排除、`TestRowFixtureAcquisitionWaitsBeforeMemberRecheck` 的偶发 | `RV/P2a-intake-submit-triage-review.md:86-88`、`RV/P2c-intake-assets-review.md:68`、`RV/shard-hash-review.md:47` |
| 08 | 测试与契约文件的行数与拆分 | `RV/P2b-intake-list-edit-delete-review.md:77`、`RV/P2c-intake-assets-review.md:64`、`RV/P3b-views-review.md:55`、`RV/P3c-favorites-review.md:59`、`RV/P3d-recents-review.md:62` |
| 09 | 服务端重复的帮手与登记：`deletedProjects` 四份、`app/purge.go` 七份、新 CSV 列表要登记、非接受的删除两次检查归档 | `RV/P3b-views-review.md:91`、`RV/P2b-intake-list-edit-delete-review.md:78-79` |
| 10 | 列表规模的已知余量 B1–B5 与规模种子加附件 | `RV/P3a-workspace-list-review.md:55`、`:58`、`:83-85`；`RV/M4fix-swimlanes-plan-review.md:52-56` |
| 11 | web 作业的时长与 20 分钟期限（负责人定之后照做） | `RV/P7-web-favorites-recents-review.md:217`、`RV/P6b-web-workspace-views-review.md:113`、`RV/P6a-web-project-views-review.md:117` |
| 12 | 被超过的读与 `SessionChangedError`（P7 的普查 ①–⑤、规则没有测试、通知预览三态） | `RV/P7-web-favorites-recents-review.md:207-213`、`RV/P5b-web-intake-files-embed-review.md:177` |
| 13 | 列表挂载与读的去重（M4 列表每次挂载同一 GET 两次、挂载不选回、以视图 id 为 key 的宿主不随会话重挂、收集箱提交之后重取每一份筛选、列表先于项目答到） | `RV/P5a-web-intake-review.md:149`、`:152`；`RV/P6a-web-project-views-review.md:198`、`:199`、`:202`；`RV/P6b-web-workspace-views-review.md:203`、`:208` |
| 14 | 读失败与拒绝之后的入口（下一页没有重试、目录的读失败没有人说、列表页读失败收起已存行、“不在收集箱”的提示次数、资产写被拒后不重读） | `RV/P5a-web-intake-review.md:153`、`:154`；`RV/P6b-web-workspace-views-review.md:211`、`:212`；`RV/P5b-web-intake-files-embed-review.md:183` |
| 15 | 共用控件的可及名与焦点（`DateDropdown` 的名字、编辑器困住 Tab、描述没有可及名、链接写之后的焦点与提示、焦点轮廓被裁、“更新视图”被拒之后、命令面板晚到的命令） | `RV/P4-web-notifications-review.md:147`；`RV/P5b-web-intake-files-embed-review.md:172`、`:174`、`:183`；`RV/P6a-web-project-views-review.md:200`；`RV/P7-web-favorites-recents-review.md:224` |
| 16 | 视图的合同默认值与显示（默认值的第三四份、没有条件的视图存不了只改显示、内存副本盖过浏览器、`order_by` 只验字符串、“更新视图”自己出现、页头只开“收藏”不亮、看板 Load more 被盖住） | `RV/P6a-web-project-views-review.md:191`、`:194`、`:197`；`RV/P6b-web-workspace-views-review.md:202`、`:210`、`:219`；`RV/P7-web-favorites-recents-review.md:218` |
| 17 | 状态与标签的目录（R31 同名状态、R32 回落没有归档守护与 T3 的根因、标签 store 两份时取项目的） | `RV/P6b-web-workspace-views-review.md:195`、`:196`、`:209`；`RV/P5b-web-intake-files-embed-review.md:176`；§2.3 |
| 18 | 网页代码的结构整理（store 从 components 引常量、`useIssuesActions` 无条件调七个 hook、两份 applied-filters、`joinedAndUnarchived` 的格、同一判断另三份、永不画的 loader、哑 `parentRef`、集合帮手两份、嵌入的关闭收成一处、`make build` 清掉路由类型） | `RV/P6b-web-workspace-views-review.md:205-207`、`:213-216`；`RV/P5b-web-intake-files-embed-review.md:181`、`:182`；`RV/P6a-web-project-views-review.md:195` |
| 19 | 自动保存与写的竞态（描述自动保存窗口里的重读、两笔保存同时在途时改回丢失、I2 的竞态的来历） | `RV/P5a-web-intake-review.md:150`、`RV/P6b-web-workspace-views-review.md:197`、`:198`（re-99 m12 ④） |
| 20 | e2e 的引擎与环境（WebKit 在路由下重取预载、Firefox 的 scroll-linked 警告、F16 在 Firefox、firefox 的 C12、`intakeDescription` 不唯一、本机 WebKit 与 WindowServer、代理 TUN 与 LAN 夹具、Docker 守护进程超时） | `RV/P5b-web-intake-files-embed-review.md:173`、`:178`、`:180`；`RV/P6a-web-project-views-review.md:192`、`:196`；`RV/P6b-web-workspace-views-review.md:115`、`:201`、`:204`；`RV/P6a-web-project-views-review.md:201`（H20 的一秒窗口与 Firefox 的增长，自 08 移来，re-99 m12 ④）；`RV/P7-web-favorites-recents-review.md:214`、`:220` |
| 21 | 页面行为的观察（归档模块页的 `calculateTotalFilters`、首页“最近”不跟随预览里的删除与改名，整审 O1–O4、O7） | `RV/P7-web-favorites-recents-review.md:215`、`:223` |
| 22 | M7-05 的全应用最后核验（新页面的 `ModalTitle`、`FieldError`、两级 Escape、带行名的控件） | `HO/M4-closeout.md:127` |
| 23 | 已挂载的工作区包装层换 slug 不重取（M3 §2 ③；T2 若转 ①，并入这一条） | §2.2 |
| 24 | 三件产品取舍的落地（负责人定之后：聚焦重取、既归档又暂缓、最近访问的工作项行的状态） | §7；`RV/P4-web-notifications-review.md:79`、`:80`；`RV/P5a-web-intake-review.md:77`；`RV/P7-web-favorites-recents-review.md:219` |
| 25 | 第 1 路的最坏余量与 `TestPermissionMatrix` 在 2 核上的并行格、分界的调整（负责人定 CI 之后的技术部分） | `RV/shard-hash-review.md:31-32`、`:54`；`RV/P3d-recents-review.md:59`；`RV/P5b-web-intake-files-embed-review.md:232`、`RV/P6a-web-project-views-review.md:250`、`RV/P6b-web-workspace-views-review.md:113` |

- **既有的 M8 条目补“处理结果（M7/P8）”、不新开**（R14）：[M6-M8-04](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-04)（分路已改为按名字的哈希，`:90` 的“轮流分”是历史，[分路记录](../reviews/shard-hash-review.md)）；[M6-M8-05](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-05)、[M6-M8-07](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-07)（P8 的再现与隔离重复的数据）；[M6-M8-13](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-13)（P8 若再现）；[M6-M8-17](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-17)（加 `test:m7-pages` 与 M7 的七个规模测试的发布前运行，这是 `D:288` 的“对等验收”）；[M6-M8-22](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-22)（并入 `invalid.tsx:29`、`:35`）；[M6-M8-12](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-12)（`:203` 点名的 `PlanningReadFailure` 与 `planning/read-failure.tsx` 已由 T4 改为 `common/read-failure.tsx` 的 `ReadFailure`，原文不改，re-99 m2）。`HO8/M5-closeout.md:128` 的 M5-04 下加一句 M7 的事实（R13）。
- **原文转交的写法**（R13）：照 `HO/M6-closeout.md:123-168` 的形状，M7-M8-03 整段嵌 M6-M7-08（它已嵌 M5-04、M4-M5-04 与 M2 原第 1 节，围栏已有 ``` 、```` 、````` 三种，再加一层 ``````），加“M7 结束时的事实”；M7-M8-04 嵌 M6-M7-09 并写“M7 未触发”，原文里有三个反引号的一层（`HO/M6-closeout.md:176`、`:190`），外层用四个反引号（re-99 m12 ②）。两段都照 `HO/M6-closeout.md:128`、`:164`、`:175`、`:191` 的先例加注释标记 `<!-- M6-M7-08-BEGIN -->`/`<!-- M6-M7-08-END -->` 与 `<!-- M6-M7-09-BEGIN -->`/`<!-- M6-M7-09-END -->`；嵌入的正文与原文 `HO/M6-closeout.md:124-168`、`:171-193` 逐字比对，各留一个收据（`t12-verbatim-08`、`t12-verbatim-09`，re-99 m12 ③）。`doc-links.py` 不认嵌套的围栏：-03 里 M6-M7-08 自己的三个链接会被当正文检查，从 `HO8/` 也解析得到，零断是凑巧，照“相对链接按原出处解释”可接受（re-99 o5）。

### 2.13 给负责人的报告（R10，T13）

`SR` §4 两部分：

- **CI（阶段报告里正式写给负责人，附可选做法）**：① web 作业在 P7 的 main CI 碰到 20 分钟期限（46238411215 attempt 1，Unit 一步 17m42s），趋势（main：P1a 544 → P4 604 → P5a 959 → P6b 749 → P7 attempt 2 804；分支峰值 P6a 1098 = 91.5%；Unit 一步 P1c 497 → P7 最终分支 795），可选：把 Unit 一步拆成两个作业或按包分片、为 turbo 的测试结果加 CI 缓存、期限提到 25 分钟；② 第 1 路 bootstrap 占 1200 秒的比例（P4 main 80.9% 第一次越线，P5a、P5b 最终分支 80.7%、82.6%，P7 main 63.3%；慢 runner 870–990 秒），哈希分路解决换路、没有改善最坏余量，可选：调第 1 路的分界（只改 `tools/go-test-shard.sh` 的分界，不加作业、不改期限；P5a、P5b、P6a、P6b 四份阶段记录都把它点名进收官报告：`RV/P5a-web-intake-review.md:109`、`RV/P5b-web-intake-files-embed-review.md:232`、`RV/P6a-web-project-views-review.md:250`、`RV/P6b-web-workspace-views-review.md:113`），但它现在给不出余量——P7 的 main 两路已经持平（第 0 路作业 915 / 1500 秒 = 61.0%，第 1 路 bootstrap 760.1 / 1200 秒 = 63.3%），`TestPermissionMatrix` 一个桶约 85 秒分不开（[分路记录](../reviews/shard-hash-review.md) `:31-32`）、第三路、或缩短 `TestPermissionMatrix` 在 2 核上的并行格（re-99 m13 ①）；③ e2e 条数 480 → 594、单片作业 P7 main 1095 秒，离 30 分钟仍远，只报告，可选：维持两片、M6-M8-06 的浏览器安装缓存。P8 的数（cp1 与最终分支 CI、noff 之后的 main CI）照实补进去；P8 的 web 作业再被期限取消时照规矩只重跑失败的作业一次并写进来。数字的来源在调研 `scope.md` e.1，T13 以各阶段记录核对。
- **收官报告的草稿**（closeout 结束时随最终报告交负责人）：三件产品取舍——P4 R6 与 P5a R8（未读点与待处理数不在聚焦时重取；可选 (c) 为这类键开聚焦重取的例外，改 v0 §7.7 与 `useSessionSWR`）、P4 R25（既归档又暂缓的通知在网页里看不到，是否让 `archived=true` 也列暂缓中的，P1c 合同的语义）、最近访问的工作项行对已归档项目没有状态（要显示是契约改动，`RecentVisitIssue` 加状态的名与组）；五段的 L! 列表（P4 没有 L!，re-99 m13 ④）——P5a R3、R4、R33、R34；P5b R9、R20（另 R26、T11）；P6a R1、R7、R8、R9、R10、R13、R14、R16、R21、R29；P6b R1、R2、R5、R7、R9、R10、R14、R15、R17、R18、R20 与 I2 的修复；P7 R2、R7、R9、R10、R11、R12、R13、R14、R16、R17 与 fix1；P8 自己的 L!（§3）；与 Plane 的不同里告诉负责人的各件（P2b、P2c、P5a G1–G3、P5b R14、P6a R28/R29、P7 的四件）；M7 期间负责人已做的决定（2026-11-17 §15 A–D/E、web 20 分钟与 e2e 两片；11-18 R12 批量投递、服务端以分支 CI 为准；11-20 哈希分路、泳道在 M7 修、标签名排序 1.61× 接受；11-27 §15 F；11-28 本机 WebKit 单独 `--workers=2`），只列、不再问；知悉另加三件（re-99 m13 ② ③）：B3（[M4fix 记录](../reviews/M4fix-swimlanes-plan-review.md) `:53` 的“收尾报告向负责人提一句”：规模种子没有附件，按附件数排序没测）；嵌入的两整包读（[P5b 阶段记录](../reviews/P5b-web-intake-files-embed-review.md) `:170`、§4）；本机环境（WebKit 与 WindowServer、代理 TUN、testcontainers 的端口、Docker 守护进程超时，[P6a 阶段记录](../reviews/P6a-web-project-views-review.md) `:189`、[P6b 阶段记录](../reviews/P6b-web-workspace-views-review.md) `:193`、[P7 阶段记录](../reviews/P7-web-favorites-recents-review.md) `:201`）。

### 2.14 门禁、检查点与 CI（R15、R16）

- **检查点 0**（T1 之后，`gates.sh cp0`，不推送）：本机七项在 P8 的机器与时刻上的基线；第 1 路 bootstrap 的秒数是 P8 的停查基线（+30 秒停下查）。八个页面配置的底沿用 P7 的终检：fin3（`40dd08f1`，七个配置两次都过）与 fin3r（`e9c0a7cb`，m7-pages 两引擎 202、WebKit 100 过 1 跳）——`a8cb2c80` 的树与 `e9c0a7cb` 相同，`40dd08f1..e9c0a7cb` 只改了 `h16-favorite-cascades-page.spec.ts` 一处（台账核 `git rev-parse a8cb2c80^{tree} e9c0a7cb^{tree}` 与 `git diff --stat 40dd08f1 e9c0a7cb`）。
- **检查点 1**（T7 之后，代码 Task 全部完成，`final.sh cp1`）：七项与八个页面配置（chromium 与 firefox 一起，WebKit 单独 `--workers=2`）；主控推送、核分支 CI（`wait-run.sh`）。这是 T8 的产品候选。
- **终检**（T14，`final.sh fin`）、最终分支 CI、noff、main CI。
- **CI 的规则**：web 作业（20 分钟期限、960 秒报告线）、服务端两路（25 分钟作业、20 分钟 `go test`；八成只报告）、e2e 两片（35 分钟期限、30 分钟报告线）每次记时长；web 作业被期限取消时只重跑失败的作业一次并告诉负责人；已知的间歇（M6-M8-05、-07）照既有规则至多一次只重跑失败的文件或作业并记录；别的红先查根因（记忆：CI 失败查根因、不重跑了事）。排队 0 个作业约 20 分钟即停下报告。
- **默认套件**：不加故事（R15），条数 594（`t1-default-list` 定、`t8-default-list` 复核，re-99 I3）；e2e 的时长随之不变。
- **第 1 路的 +30 秒**（re-99 m14）：检查点之间比的是 `gates.sh`、`final.sh` 里同一个命令的第 1 路秒数，这一条是管事的；T6 若加行，增量单独记、算作已知原因；T8 带 `-p=1 -v` 的两次与检查点的命令不同，只记时长。

### 2.15 文件与职责

| 文件 | 职责 | Task |
|---|---|---|
| `RV/P7-web-favorites-recents-review.md`、`P7-web-favorites-recents.md`（spec、plan）、`D`（§12、§14）、`V0:758`、`FC:206`、`K:2`、`SR`（骨架） | 回填、phase、状态 | T1 |
| `C/store/workspace/index.test.ts`（只跑）；按 T2 的结论：`C/components/power-k/ui/pages/open-entity/workspaces-menu.tsx` 与新单测 | M3 §2 三项 | T2 |
| 按 T3 的结论：`C/components/workspace-notifications/root.tsx` 与单测，或 `E/acceptance/h4-archived-state-peek.spec.ts` 与 `E/playwright.m6-acceptance.config.ts` 的头注释 | “State: State” | T3 |
| `C/components/common/read-failure.tsx`（自 `planning/` 移来）、18 个读者文件（19 处 JSX）、`preferences-reread.test.tsx:8`、`K:2338` 与 `K:2485` | `ReadFailure` | T4 |
| `BS/issue_scale_collaboration_test.go`（新）、`BS/issue_scale_test.go` | 删除规模 | T5 |
| 只跑（结果是 403 时）；或 `BS/permission_matrix_guests_see_all_collaboration_test.go`（新） | 矩阵 | T6 |
| 真死成员所在的文件（若有）；台账的脚本 | 死成员与告警 | T7 |
| `SR` §4 | 最终矩阵与证据表 | T8、T9 |
| `V0`、`PD`、`FC`、`README.md` | 文档同步 | T10 |
| `HO/*.md`（八份）、`P7-web-favorites-recents.md`（§3 补记 1 的更正） | 输入交接 | T11 |
| `HO8/M7-closeout.md`（新）、`HO8/M6-closeout.md`、`HO8/M5-closeout.md` | M8 交接 | T12 |
| `SR` §1–§8 | 报告与阶段记录 | T13 |

## 3. 局部裁定

主控的裁定在台账 `rulings.md`（F-1–F-17、末条“另”与起草之后的 F-18–F-21），本节写成 R1–R22：R1–R17 即 F-1–F-17，R18 即末条“另”，R19–R22 即 F-18–F-21（F-18 经 re-99 I1 改正）。没有负责人的裁定；要负责人定的在 §7。**L!**（高风险的局部裁定：动到别的 M 已合进 main 的共用代码）只在 T2 的 ① 若就地修时出现一条（M3 的命令面板），T3 若修在 M7 的代码里不算 L!；T4 动 M6 的 11 个文件（迭代 6、模块 4、规划页的布局根 1），只是导入的路径与名字，不算 L!。

| F | R | F | R | F | R | F | R |
|---|---|---|---|---|---|---|---|
| F-1 | R1 | F-6 | R6 | F-11 | R11 | F-16 | R16 |
| F-2 | R2 | F-7 | R7 | F-12 | R12 | F-17 | R17 |
| F-3 | R3 | F-8 | R8 | F-13 | R13 | 另 | R18 |
| F-4 | R4（① 若修为 L!） | F-9 | R9 | F-14 | R14 | F-18 | R19 |
| F-5 | R5 | F-10 | R10 | F-15 | R15 | F-19 | R20 |
| | | | | | | F-20 | R21 |
| | | | | | | F-21 | R22 |

- **R1 预检 re-99，整分支审查写进 `SR` §9、原文在台账**（F-1）：照 M7 各段的写法；不单立 `docs/reviews/` 的审查文件。
- **R2 扩删除规模的夹具**（F-2）：§2.5。只改测试；扰动既有的单次运行断言或 90 秒等待即停、不放宽；暴露产品缺陷先提交证据，跨模块上报。代价：一个新测试文件约 250 行；规模运行多约 1–3 分钟（估算）。
- **R3 最终矩阵重跑清理、删除与 M7 自己的五项，冻结不跑**（F-3）：§2.8。写入基准只记分支的数，不建临时 worktree。
- **R4 M3 交接 §2 三项**（F-4）：§2.2。② 关；③ 转 M8 附验收；① 实测，复现且改法只是一次 `useWorkspacesFetch()` 就地修（新单测为回归，修后重跑同一个探针；没有既有故事走到这个菜单），否则转 M8。
- **R5 Go 的 `-v` 全量两路各跑**（F-5）：§2.8。
- **R6 “State: State” 限时一个 Task 查根因**（F-6）：§2.3。M7 的代码就修并配格；M3/M4 共用的 store 就写清根因与验收，与 R32 并成一条交 M8。
- **R7 矩阵的访客看得到全部：先核 403 还是 404**（F-7）：§2.6。404 就加五行变体与守卫、+60 秒即停；403 就不加，写明覆盖到哪一步（起草时的阅读是 403，见 §3 补记 1）。
- **R8 `PlanningReadFailure` → `ReadFailure`，移到 `core/components/common/`**（F-8）：§2.4。纯搬移与改名。
- **R9 告警只交收据**（F-9）：§2.7。
- **R10 CI 在 P8 的阶段报告里正式写给负责人，三件产品取舍随收官报告**（F-10）：§2.13。P8 遇 web 作业被期限取消照规矩只重跑失败的作业一次。
- **R11 M3 交接 §3 的逐项表放 P8 阶段记录，“筛选的按钮”的 7 个调用方查齐**（F-11）：§2.9（今天四个，另三个随旧层删了，逐个写去向）。
- **R12 M6-M7-03 写“v0 不做（§15 D4）”、关**（F-12）：§2.11。
- **R13 原文转交照 M6 的形状**（F-13）：§2.11、§2.12。
- **R14 M8 交接按主题并成约 25–30 条，既有的同类 M8 条目补处理结果、不新开**（F-14）：§2.12。
- **R15 默认套件不加故事；必要的浏览器证据放 `E/acceptance/`**（F-15）：§1、§2.3、§2.14。
- **R16 一个分支，16 个 Task 以内**（F-16）：plan 是 14 个。
- **R17 总体 §9.4 的 M7 一行 P8 改“进行中”，closeout 改“已完成”**（F-17）：§2.1。
- **R18 四处交接缺口 P8 都补写**（末条“另”）：M6-M7-06 的处理结果、M3 §2 `:37` 的收藏 `console.error` 与 P7 spec `:297` 的错述、M2 §5 的外键去处、M1-closeout 缺的 P5b、P6a、P6b 的结果（§2.11）。
- **R19 矩阵的“访客·全部”：五个写不加变体行，以三个要杀的变异与一个照预期存活的对照写明每一列守的规则**（F-18，经 re-99 I1 改正）：§2.6。`t6-mut-triage-as-read`、`t6-mut-delete-intake-as-read` 杀在 `callerGuestAll`；`t6-mut-view-update-as-read` 杀在 `callerGuestOwn`（访客自己的视图）、`callerGuestAll` 照旧 403；对照 `t6-ctl-update-intake-as-read`（`intake.update` 与 `issue.read` 放行的角色相同）。原来的对照 `t6-ctl-view-update-as-read` 会被杀，不是对照。
- **R20 检查点 0 只跑 `gates.sh`、不推送、不跑页面配置**（F-19）：§2.14。基线树与 P7 终检的树相同，页面配置的底以 fin3、fin3r 为据。
- **R21 T8 不重跑默认套件与八个配置**（F-20）：§2.8。证据表指向检查点 1 在同一 HEAD 的收据；之后只改文档，T14 的 `final.sh fin` 再跑全部。
- **R22 T3 约半天；T5 的播种以“每个任务的每一步至少两批”为准、数记台账；起草者改正的行号与补的两处照收；lint 收据的基线 `d5b5134e`**（F-21，“每一步”经 re-99 m5 细化）：§2.3、§2.5、§2.7、§2.10。

**起草时的补记**（起草者核出的与调研的出入，各自的定法）：
1. **矩阵的“访客·全部”一列已在工作项表上**（R7）：调研说“M7 的矩阵文件里没有一行用 `guestsSeeAll`”，属实；但五个写的行都在 `issueColumns` 上，这张表本身有 `callerGuestAll` 一列且五行在它上面是 403（§2.6）。M6 的规划行用 `cycleColumns`，没有这一列，所以要变体行。预计 T6 走“不加”的一支（R19）：分诊与删除条目各一个杀在 `callerGuestAll` 的变异；视图的修改改判读杀在 `callerGuestOwn`（矩阵播了访客自己的视图，`view.read` 放行访客）；条目的修改改判读是照预期存活的对照（`intake.update` 与 `issue.read` 放行的角色相同，访客由提交者规则挡）。起草时把视图的修改当对照，re-99 I1 指出它会被杀，已改（§2.6）。
2. **行号与调研的出入**：总体 §9.4 的 M7 一行在 `V0:758`（不是 `:760`）；§5.2 末的“53 张”在 `V0:303`（不是 `:304`）；§6.6 的代码块是 `V0:489-500`；状态 store 的 `getProjectStates` 是 `:114-121`。
3. **`PD:493`、`:512` 的残句**：Nerve 一栏仍写“M7 随收藏加回”，加进文档同步（§2.10 第 15 行）。
4. **M7 全期的起点是 `d5b5134e`**：设计抬头的起点（M6 收尾的第二次 noff `eabc9451` 之后 CI 的一个提交，它只改 `.github/`、`Makefile`、`README.md` 与一份 M8 交接，没有可 lint 的文件），作告警收据的基线。
5. **命令面板挂在三处布局，各有一个 `useWorkspacesFetch` 的读者**（R4 ①）：两处在工作区的包装层之下，个人设置靠侧栏；个人设置页在页面答到之前不挂侧栏，是探针要看的窗口（§2.2）。
6. **`read-failure.tsx` 在 `project-address-route` 的文件名单里**（`K:2338` 的正则；`K:2485` 是样例）：搬移时名单与样例都改（§2.4，re-99 m1）。
7. **既有的两个删除等待不能直接套在规模上**：`waitNotificationDeletion`、`waitNavigationDeletion` 是 15 秒窗、要求第一次尝试即完成；规模版照 `awaitScalePlanningDeletions` 另写（§2.5）。
8. **`E/acceptance/` 由 m6-acceptance 配置跑**（`testDir: "acceptance"`）：T3 若要浏览器证据，不新建配置，八个页面配置照旧覆盖它（§2.3）。

**预检 re-99 的处理**（主控全部采纳，re-99 §6；本 spec、plan 与简报照它的修法改）：I1 → §2.6、R19、补记 1；I2 → §2.5 的基线与等待、§7；I3 → 594 与 `t1-default-list`（§1、§2.1、§2.8、§2.13、§2.14）；m1 → §2.4、补记 6；m2 → §2.4、§2.10、§2.12；m3 → §2.4、§2.15；m4 → R19–R22；m5 → §2.5；m6 → §2.7；m7 → §2.4、§2.7；m8 → §2.2、R4；m9 → §2.8；m10 → §2.9；m11 → §2.10 第 24–32 行；m12 → §2.12；m13 → §2.13、§7；m14 → §2.6、§2.8、§2.14；m15 → §2.1。观察照收的：o5（§2.12）、o6（§2.4）、o7（§2.3）、o12（§2.9）。

**实施中的更正**（实施中的主控裁定 F-22–F-27，台账 `rulings.md`；事实与收据见 `SR` §3。正文保持起草时的写法，与下列不同处以这里为准）：
- **F-22（T3 的根因是契约）**：已归档项目的状态 `listStates` 规定为不列（`api/modules/project.yaml:451`），工作项只带 `state_id`，网页侧无可修之处，P8 不改契约。§2.3 的“与 R32 并成一条”和 §2.12 第 17 条（R32 与 T3 的根因）因此不成立：T3 的根因与第 24 条的第三件取舍（最近访问的工作项行对已归档项目的状态）同根，并成 M7-M8-26（请负责人在四个做法里定）；R32 与本根因无关，单列 M7-M8-27；第 17 条余下的是 M7-M8-17，第 24 条余下两件是 M7-M8-24。§2.12 的表实际是 **27 条**，不是 25 条；§7 第二项的“落地交 M8（M7-M8-24）”对第三件改为 M7-M8-26。§2.3 末的“根因要求契约改动：停下报告主控（负责人）”发生了：T3 停下报告主控，主控没有让 P8 停下，裁定不改契约，这一件与 CI 一起报告负责人（`SR` §4.6）。
- **F-23 → F-24 → F-26（T7，`K` 的已删路径）**：F-23 让 T7 删去 `K:2338` 迭代组的两项已删路径，照做 `keywords.mjs` exit 2（两项同时是 hit 样例）；F-24 改为删去 18 条已删文件的路径与 16 个样例（`c79a6233`）；整分支审查的 I1 指出它们是规则写明的防复活守卫（`K:2336` 的 `why`、[M4 P12 spec](../../M4-issue-core/specs/P12-web-list-pages.md) `:116`、[M6 P6b 模块列表记录](../../M6-cycles-modules/reviews/P6b-module-list-review.md) `:35`），F-26 作废 F-24，`34bcc534` 撤回 `c79a6233`。`K` 的改动只剩 §2.1 的 phase 与 §2.4 的名单、样例。
- **F-25（T9 之后，窄屏的筛选按钮）**：§2.9 要“筛选的按钮”今天的调用方都有浏览器核对，项目视图列表页窄屏页头的 `W/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx:63` 没有故事走到；补一格 `E/acceptance/h12-narrow-view-filters.spec.ts`（标题 `H12 (acceptance)`，m6-acceptance 配置跑，三引擎，不进默认套件，R15），`E/playwright.m6-acceptance.config.ts` 的头注释改为 M6 与 M7 的验收核对（§2.3 为 T3 预备的同一改法），README 与 M6-M8-17 的条数随之更新（§2.10 第 31 行为 T3 预写的同一种跟随）；产品不改。A11 以它满足。
- **F-27（修复轮，T4 的两项守卫）**：§2.4 让 T4 把 `K:2338` 迭代组的 read-failure 当“旧残项”拿掉、规划组的 read-failure 换成 `common/` 的新路径——两项都是“阻止复活”的守卫（前者 M6/P5a `b6a0b7df` 建、P6a `3f46edea` 移走时有意留下，后者是 T4 自己挪走的旧位置），与 F-26 同理；修复轮放回两项（`common/` 一项与 `K:2485` 的样例保留），收据 `fr2-keywords`。

## 4. 验收标准

- [x] **A1 回填与 phase**：P7 记录 §2 的 A13、§9 与状态行，P7 spec A13 与状态行，P7 plan 的状态行；设计 §14 的 P7 行“已完成”、P8 行；`FC:206`；`V0:758` 进行中；phase `M7/P8`；`SR` 骨架；原件核对（§2.1）。
- [x] **A2 M3 §2 三项**：② 的格与变异；① 的探针与结论（修则 RED/GREEN、变异）；③ 的结论与 M8 的条目（§2.2）。
- [x] **A3 “State: State”**：探针、根因、去处；修则 RED/GREEN 与变异，转则 M8 条目与 R32 合一（§2.3；F-22 之后 R32 单列，见 §3 末）。
- [x] **A4 `ReadFailure`**：新位置与名字、读者全改、`K:2338` 与 `K:2485`、旧名 `git grep` 为空（exit 0 的收据）、knip 与 tsc；`HO8/M6-closeout.md:203` 与 `FC` 的去处（§2.4）。
- [x] **A5 删除规模**：基线 `t5-scale-0`；M7 五类数据（每个任务的每一步至少两批）、两种任务的立即断言与规模版等待、断言（含被删工作区自己的行）、邻域、证据；四个变异；停止线没有触发或已报告（§2.5）。
- [x] **A6 矩阵**：核的结果与依据；403 则三个要杀的变异（逐格写失败的列）与一个对照，404 则变体行、守卫、变异与时长（§2.6）。
- [x] **A7 死成员**：`--rows M7` 前后、整份比对、读者表；真死成员删除或写明没有（§2.7）。
- [x] **A8 告警与删除核对**：M7 全期改动文件 oxlint 0、上限等于实际；`getTabIndex`、`projectMemberIds` 的两个收据（§2.7）。
- [x] **A9 检查点 1**：`final.sh cp1` 与分支 CI，时长按 §2.14 的规则记（§2.14）。
- [x] **A10 最终矩阵**：`-v` 两路与逐例表、矩阵、七个规模、间歇项的隔离重复、默认套件的条数（与 `t1-default-list` 相同），各有收据（§2.8）。
- [x] **A11 证据表与对照**：H1–H21 每行指向收据与 HEAD；§13 十四条的对照；M3 §3 的逐项表与“筛选的按钮”调用方的去向（今天四个，§2.9）。
- [x] **A12 文档同步**：§2.10 的每一行；文档链接零断（§2.10）。
- [x] **A13 输入交接**：八份的处理结果与四处缺口；M6-M7-03、-06、-08、-09；P7 spec 的更正（§2.11）。
- [x] **A14 M8 交接**：`HO8/M7-closeout.md` 25–30 条，每个来源行有自己的验收（`t12-acceptance-count`）；两份原文转交（标记、-04 的四个反引号、两个逐字收据）；既有 M8 条目（含 M6-M8-12）与 M5-04 的补记（§2.12）。
- [x] **A15 报告**：CI 三项与可选做法（阶段报告）；收官报告的草稿（§2.13）。
- [x] **A16 收尾**：整分支审查与修复复审、终检、最终分支 CI、noff、main CI、归档；`SR` §9 与本项由 closeout 的 T1 回填（同 P7 由 P8 的 T1 补记）——已回填：[阶段记录 §9.6](../reviews/P8-closeout-evidence-review.md#96-合入之后的-main-ci-与修复分支)、[§9.7](../reviews/P8-closeout-evidence-review.md#97-最终分支-ci合并main-ci修复分支与归档)。

## 5. 交接与后续责任

**本段处理的输入交接**：都写“处理结果（M7/P8）”；`status` 不改（closeout 关）。

| 交接 | 条款 | 本段 | Task |
|---|---|---|---|
| `D:288`（§11） | 后续交接由 P8 写给 M8：对等验收、通知表的增长与分发耗时、M5-04/M6-M7-08 与 M6-M7-09 原文 | `HO8/M7-closeout.md`（01、03、04）与 M6-M8-17 的补记 | T12 |
| `D:312`（§12 P8） | 最终矩阵、清理规模、死成员与告警、两个删除核对、M3 §2 三项、文档同步、M8 交接 | §2 全部 | T1–T13 |
| `D:249` | M3 交接 §2 其余三项的结论 | §2.2 | T2 |
| `D:190`、§13 第 7 条 | 清理与删除规模在 M7 代码上重跑 | §2.5、§2.8 | T5、T8 |
| [P4 spec](P4-web-notifications.md) `:485` | `PlanningReadFailure` 名字的去留 | §2.4 | T4 |
| [P5b 阶段记录](../reviews/P5b-web-intake-files-embed-review.md) `:176` | “State: State” 的根因 | §2.3 | T3 |
| [P7 阶段记录](../reviews/P7-web-favorites-recents-review.md) `:243` | 终检、CI、合并与归档由 P8 的 T1 补记 | §2.1 | T1 |
| [分路记录](../reviews/shard-hash-review.md) `:49` | m-4：M8 的交接补一行 | §2.12（M6-M8-04） | T12 |
| `HO/M1-closeout.md`、`M2-closeout.md`、`M3-closeout.md`、`M4-closeout.md`、`M5-closeout.md`、`M6-closeout.md`、`M1-P2-trim-content.md`、`M1-P3-trim-platform.md` | §2.11 的表 | 最终处理结果 | T11 |

**后续**：
- **closeout**（`D:313`）：首次 noff 与 main 绿 → 设计 §13 逐条勾选、总体 §9.4“已完成”、设计抬头 → 第二次 noff 与 main 绿 → 归档清理；八份输入交接改 `status: closed`；phase `M7/closeout`；它的第一个 Task 回填本段 `SR` §9 与 A16。
- **M8**：`HO8/M7-closeout.md` 与既有条目的补记（§2.12）。
- **负责人**：§7。

## 6. 与 Plane 的差异

P8 不改产品行为，没有新的差异。T2 的 ① 或 T3 若就地修了产品代码，照实判断与 Plane 是否不同；不同则登记进 `PD` 的行为差异一节（T10），并在 `SR` §8 写明。

## 7. 给负责人

- **CI（P8 的阶段报告里正式提出，请负责人定）**：web 作业的 20 分钟期限（P7 的 main CI 已被取消一次）、第 1 路的最坏余量、e2e 的增长，各附可选做法（§2.13）。P8 不改 CI；在负责人定之前，web 作业再被期限取消时只重跑失败的作业一次并报告。
- **三件产品取舍（收官报告里请负责人定）**：聚焦重取（P4 R6、P5a R8）、既归档又暂缓的通知（P4 R25）、最近访问的工作项行对已归档项目的状态（P7）。都不在 M7 的范围内改（契约或横切规则）；负责人定之后的落地交 M8（M7-M8-24）。
- **CI 第 ② 项另一个可选做法**：调第 1 路的分界（四份阶段记录点名进收官报告），附它现在给不出余量的依据（§2.13）。
- **知悉**：五段的 L! 列表（P4 没有）、与 Plane 的不同里告诉负责人的各件、M7 期间负责人已做的决定、B3（规模种子没有附件）、嵌入的两整包读、本机环境（§2.13 的收官报告草稿）。
- **视情况**：T3 的根因若要求契约改动，T5 的基线 `t5-scale-0` 不过（已在 main 的问题）或 T5 暴露跨模块的删除缺陷，T6 若加行使矩阵增加超过 60 秒——都停下报告。
