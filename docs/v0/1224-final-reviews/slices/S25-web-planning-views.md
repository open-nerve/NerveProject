# S25 前端：迭代、模块、视图

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `web/apps/web/core/components/` 下的 `archives/`、`automation/`、`cycles/`、`modules/`、`planning/`、`views/`。下文 `C/` 指 `web/apps/web/core/components/`，`W/` 指 `web/apps/web/`。

- **源码全读**：清单里的 108 个文件、9548 行，一行不落（其中 10 个是只做转出口的 `index` 文件）。
- **测试**：65 个文件、11916 行。
  - 全读 10 个文件 2268 行：`cycles/transfer-issues.test.tsx`、`cycles/actions-host.test.tsx`、`cycles/progress-sidebar/sidebar-header.test.tsx`、`modules/modal.test.tsx`、`modules/links/use-metadata-refresh.test.tsx`、`views/use-view-page-read.test.tsx`、`views/view-list-order.test.ts`，夹具 `cycles/fake-cycle-pages.tsx`、`cycles/fake-transfer-pages.tsx`、`views/fake-view-pages.tsx`。
  - 读了一部分的 11 个文件约 1550 行：`cycles/modal.test.tsx`（150–383）、`modules/progress-sidebar/sidebar-changes.test.tsx`（100–334）、`views/modal.test.tsx`（1–130、190–300）、`views/actions-host.test.tsx`（70–224）、`cycles/active-cycle/root.test.tsx`（20–150、185–232）、`cycles/cycles-view.test.tsx`（1–120）、`modules/actions-host.changes.test.tsx`（75–180）、`modules/module-peek-overview-another.test.tsx`（1–75）、`cycles/quick-actions.test.tsx`（75–176）、`cycles/progress-sidebar/fake-sidebar.tsx`、`views/view-paths.test.ts`。
  - 合计约三分之一。其余 44 个文件只看了文件名、用例名与 `vi.mock` 的清单（全片约 390 条用例声明、400 处 `vi.mock`）。
- **跟出切片读过的**（为了确认本片的路径，发现记在代码所在处或交给对应切片）：
  - store 与 lib：`W/core/store/planning/` 的 `cycle.store.ts`、`cycle-changes.ts`、`module-changes.ts`（60–242）、两个筛选 store；`W/core/lib/in-session.ts`、`use-session-swr.ts`、`reconciled.ts`（`fetch`、`confirm`）、`form-refusal.ts`；`W/core/store/issue/root.store.ts`（315–350）、`helpers/issue-list-binding.ts`（225–285）。
  - hooks：`use-planning-reads.ts`、`use-refusal-toast.ts`、`use-planning-page-progress-follow.ts`、`use-issue-list-refresh.tsx`（1–50）。
  - 组件：`C/core/sidebar/burndown-chart.tsx`、`use-page-row-choices.ts`、`C/dropdowns/date-range.tsx`、`merged-date.tsx`、`C/common/quick-actions-helper.tsx`、`C/issues/issue-layouts/roots/planning-page-layout-root.tsx`、`list/base-list-root.tsx`（55–110）。
  - 包：`web/packages/utils/src/planning.ts`、`filter.ts`、`datetime.ts` 的 `getDate` 与几个格式化函数、`web/packages/propel/src/calendar/root.tsx`。
  - 路由：迭代的 `(list)/page.tsx`、`(detail)/layout.tsx`、`(detail)/[cycleId]/page.tsx`；视图的两个 `(detail)/layout.tsx` 与 `[viewId]/page.tsx`（70–110）。
  - 后端与契约：`server/internal/shared/link.go`（链接地址的校验）、`api/modules/planning.yaml` 的 `Burndown`、`CycleProgress`、`CycleUpdate`。
  - e2e：`e2e/stories/planning/g7-cycle-transfer-page.spec.ts`（196–240）、`e2e/fixtures/cycle-pages.ts` 的 `pickDays`。
- **文档**：P5a spec（§2.2、§2.5 的各行、R8–R12）、P5b spec R10、P6a spec §2.5，M8 的 `handoffs/M6-closeout.md` 与 `M7-closeout.md` 的条目清单及 M7-M8-14、15、16、18、21 全文，M8 设计 §14 的去向表，P7c 阶段记录 §7。另按关键词在 `docs/v0` 里查了“转移”“燃尽”“重取进度”“`isFiltersApplied`”“`actions-host`”“`DATE_AFTER_FILTER_OPTIONS`”“`archive-tabs-list`”“`view-list-header`”。
- **跑过的**：没有跑测试。这个工作区没有装前端依赖（`web/node_modules` 不存在），准则不许装。所以本片的缺陷都是读代码推出来的，把握栏照此写。另外写了两个临时脚本（在会话的临时目录，不在源码树）：把 `cycle`/`module` 字样归一、去掉注释之后对平行文件做 `diff`，数字用在 S25-02。
- **静态扫描**：`findings.tsv` 里本片 23 条。视图的循环依赖 2 条见 S25-06；`CycleForm` 154 行、`ModuleForm` 221 行是平铺的表单 JSX，没有混进别的职责，不报；`modules/modal.test.tsx` 443 行并入 S25-02 的测试重复；`fake-*` 里 17 处非空断言与 `use-view-page-read.test.tsx` 的 2 处 `no-console`（是被监视的 `console.error`，不是输出）都在测试支撑里，不报。`clones.txt` 里本片 16 条：快捷菜单三份、筛选面板的搜索框、两个表单的 50 行归 S25-02；测试的挂载样板交给 S34。

## 2. 结论

这一片的行为质量是好的：每个写都等 nerve 回答之后才提示成功，被拒绝时弹窗留着并说明原因，迟到的回答与换了账号之后的回答不再跟进；进度只有 `progressPercent` 与 `cycleCounts` 一个口径，迭代与模块的日期全程按日历日处理、不随时区偏移；测试写的是行为，名字读得懂。没有阻塞项。

最要紧的是两处“写确认之后没有重读受它影响的读”：在迭代自己的页上转移之后，页上的工作项列表不变（S25-01，提示说转走了 N 个，这 N 个还在下面的列表里）；改了迭代或模块的日期之后进度不重读，燃尽图停在旧的跨度上（S25-03）。两处都是显示过期、重新载入即恢复，不坏数据，修法都小。

结构上最该收的是三套平行的代码（S25-02）：迭代与模块的归档确认框、快捷菜单把名词归一之后逐行相同，“等回答再跟进”的骨架在本片手写了十五遍，并且已经出现漂移。它今天不造成错误；但下一次要在这三处加功能之前，建议先把骨架与这几个确认框收成一份，否则每个改动都要写三遍、测三遍。

在这一片上继续迭代是放心的，前提是别再照抄第四套。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S25-01 | 重要 | 缺陷 | 中 | 在迭代自己的页上从横幅转移之后，页上的工作项列表不重读：提示“已转移 N 个”，这 N 个仍留在下面的列表里 |
| S25-02 | 一般 | 架构 | 高 | 迭代、模块、视图三套平行的宿主、确认框与快捷菜单；“等 nerve 回答再跟进”的骨架手写了十五遍，已经漂移 |
| S25-03 | 一般 | 缺陷 | 高 | 改了迭代或模块的日期之后不重读进度，燃尽图（或“暂无数据”）停在旧的跨度上 |
| S25-04 | 一般 | 缺陷 | 高 | 视图列表的“创建日期”筛选把时间戳的前十个字符当成浏览器本地的日历日，时区偏移的那几个小时里差一天 |
| S25-05 | 一般 | 测试 | 中 | 13 个测试文件把日期范围选择换成替身；“只选一天”“等另一天”没有一处经真实日历走过，空范围的第一次点击很可能与注释写的不同 |
| S25-06 | 轻微 | 架构 | 高 | `views/actions-host.tsx` 与 `delete-view-modal.tsx` 互相导入：上下文与渲染它的消费者的宿主放在同一个文件里 |
| S25-07 | 轻微 | 清理 | 高 | 零散清理项：只做转出口的 `index` 文件与自引用、名字规则两种、预览不核对所属项目等 |

### S25-01 在迭代自己的页上转移之后，页上的工作项列表不重读

- **位置**：
  - `web/apps/web/core/components/cycles/transfer-issues-modal.tsx:67-90`（`submit`，成功后只提示与关闭）
  - `web/apps/web/core/components/cycles/transfer-issues.tsx:69-97`（迭代页的横幅）
  - `web/apps/web/core/store/planning/cycle-changes.ts:147-156`（`transfer`：只重取两个迭代的进度与项目的迭代列表；属 S21）
  - `web/apps/web/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(detail)/[cycleId]/page.tsx:118-122`（横幅与工作项列表在同一页）
- **现状与证据**：
  1. 迭代页把转移横幅放在工作项列表的正上方（`page.tsx:118-122`，`PlanningPageLayoutRoot` 画的是这个迭代的工作项）。
  2. 转移成功之后，store 做的事只有三个读：源与目标的 `/progress`、项目的未归档迭代列表（`cycle-changes.ts:150-154`）。弹窗的 `done` 只提示、关闭（`transfer-issues-modal.tsx:72-83`）。
  3. 工作项列表这一侧没有任何东西知道发生了转移：`W/core/store/issue` 与 `W/core/hooks` 里搜不到 `transfer`；列表只在挂载时读（`base-list-root.tsx:85-92` 的 `useIssueListMount`），此后靠分组的 `stale` 标记重读（`use-issue-list-refresh.tsx:17`），而把整个项目的列表标成过期的入口 `markScopeListsStale`（`root.store.ts:329-331`）只有子工作项的批量加入在调（`sub_issues.store.ts:140`）。session 的读不在标签页回到前台时重读（`use-session-swr.ts:27`）。
  4. 来历：P5a 写转移时详情页还没有工作项列表（P5a spec `:99`“正文在 P5a 是转移横幅与进度侧栏”），规定的是“之后重取源与目标的进度和本项目的未归档列表”（`:61`）；P5b 把列表接上时只补了“本页列表确认一个写之后重取进度”（R10），没有反过来的这一条。
  5. e2e 的 G7 在横幅转移之后断言了提示、横幅消失与数据库（`g7-cycle-transfer-page.spec.ts:211-218`），没有看页上的列表。
- **触发条件与后果**：成员打开一个已结束、还有未完成工作项的迭代的页面，点横幅的“转移工作项”，选目标。nerve 把 N 个工作项移走，页面提示“N 个工作项已转移到 X”，横幅消失；下面的列表里这 N 个工作项原样留着，分组的计数也不变，直到重新载入、换筛选或布局。提示与页面互相矛盾，人会以为没转成。已持有的这些工作项的 `cycle_id` 也还是旧值。从列表页的行上转移没有这个问题（那一页没有工作项列表）。
- **建议**（工作量 小）：转移确认之后把这个项目的工作项列表标成过期，用现成的 `markScopeListsStale`（子工作项批量加入已有同样的注释：“批量的回答不含旧归属，不猜它的列表投影”），可见的分组随后由 `useIssueListRefresh` 重读。放在 store 的 `transfer` 里（与另外三个重取在一处）比放在弹窗里好。补一个页面级的用例（迭代页带列表，横幅转移之后被转走的行不在）与 G7 (page) 的一句断言。
- **裁定核对**：P5a spec §2.2（`:61`）、§2.5 的“转移”一行（`:101`）、R9、R12；P5b spec §2.6、R10；M8 的 `handoffs/M6-closeout.md`、`M7-closeout.md`；M7 的 `handoffs/M6-closeout.md` M6-M7-06（转移不发事件，与此无关）。没有“转移之后本页列表不重读”的裁定。没有在浏览器里跑过，把握写中。

### S25-02 三套平行的宿主、确认框与快捷菜单，跟进的骨架手写了十五遍

- **位置**：
  - 逐行相同或几乎相同的成对文件：`cycles/archived-cycles/modal.tsx` ↔ `modules/archived-modules/modal.tsx`；`cycles/quick-actions.tsx` ↔ `modules/quick-actions.tsx`；`cycles/delete-modal.tsx` ↔ `modules/delete-module-modal.tsx`；`cycles/archived-cycles/root.tsx` ↔ `modules/archived-modules/root.tsx`；`cycles/actions-host.tsx` ↔ `modules/actions-host.tsx`（都在 `web/apps/web/core/components/` 下）
  - 第三份：`views/actions-host.tsx:60-106`、`views/delete-view-modal.tsx:62-115`、`views/quick-actions.tsx:75-105`
  - 跟进的骨架（`busy` + `out` + `mounted` + `followInSession`）：`cycles/modal.tsx:80-121`、`cycles/delete-modal.tsx:50-82`、`cycles/archived-cycles/modal.tsx:47-78`、`cycles/transfer-issues-modal.tsx:57-90`、`cycles/progress-sidebar/sidebar-header.tsx:97-125`、`cycles/quick-actions.tsx:68-99`、`modules/modal.tsx:96-139`、`modules/delete-module-modal.tsx:50-82`、`modules/archived-modules/modal.tsx:47-78`、`modules/links/create-update-modal.tsx:63-91`、`modules/progress-sidebar/sidebar-links.tsx:47-77`、`modules/use-module-change.ts:27-55`、`modules/quick-actions.tsx:68-99`、`views/modal.tsx:98-138`、`views/delete-view-modal.tsx:74-101`
  - 小块的拷贝：筛选面板的搜索框 `cycles/dropdowns/filters/root.tsx:45-67`、`modules/dropdowns/filters/root.tsx:83-105`、`views/filters/filter-selection.tsx:83-107`；列表页头的搜索 `views/view-list-header.tsx:37-116` 对 `planning/list-search.tsx`；表单的名字与说明两栏 `cycles/form.tsx:110-164` 对 `modules/form.tsx:137-191`
- **现状与证据**：
  1. 把 `cycle`/`module` 字样归一、去掉注释之后逐行比较：归档确认框 83 行对 83 行，差 0 行；快捷菜单 116 对 116，差 0 行；删除确认框 80 对 80，差 2 行（预览的地址参数名）；归档目录的根 59 对 59，差 2 行；宿主 76 对 73，差 15 行（迭代多一个转移弹窗）。视图是结构相同、内容不同的第三份。
  2. 全应用有 19 个文件写着同一段“`mounted` 的 `useLayoutEffect`”，15 个在本片；“一次只发一个、发出期间不许关、回答后在本会话且页面还在时才提示”的骨架，本片有上面列的 15 处。
  3. 测试跟着三份：夹具 `cycles/fake-cycle-pages.tsx` 与 `modules/fake-module-pages.tsx` 归一之后 125 行全同；`actions-host` 的测试 351、354+175、224+164 行，`quick-actions` 的测试 176、230、164+140 行，`modal` 的测试 383、443、300 行，测的是同一组行为（发出期间关不掉、被拒时留着、离开页面与换账号之后不跟进）。
  4. 已经漂移：
     - 模块为“点一下就发”的控件抽了 `useModuleChange`，迭代侧栏的 `CycleDates`（`sidebar-header.tsx:91-125`）仍是手写的同一段。
     - 迭代与模块的列表搜索换成了 `PlanningListSearch`（点开才有输入框），视图列表页头（`view-list-header.tsx:84-115`）还是旧写法：输入框一直在 DOM 里、宽度为 0、不透明度为 0，键盘 Tab 会落到一个看不见的输入框上。
     - 视图的删除框靠宿主的 `pageMounted`（`delete-view-modal.tsx:72`），迭代与模块的删除框各自记 `mounted`；同一件事两种依据。
     - 模块的预览先过 `usePlanningReads` 的 `readable`（`module-peek-overview.tsx:58-59`），迭代的预览不过（`cycle-peek-overview.tsx:57-58`）。
- **代价**：
  - 下一次要改“确认之后怎么跟进”的规则时（例如修 S25-01、S25-03 这类“确认之后重读”，或决定换了账号之后关掉开着的确认框，M8 交接 M7-M8-13 第 4 项已有这一条），要改 15 处，漏一处不会有测试提醒。
  - 下一次给归档、删除、恢复加一步时（例如归档前提示还有几个未完成、恢复之后去向改成详情页），迭代与模块各改一遍、测试各改一遍；只改一边的后果就是上面“已经漂移”的那几条。
  - 再加一个同形的对象（工作区级的迭代、里程碑之类），照现在的写法是第四套约 15 个文件。
- **建议**（工作量 中；分三步，每步都以现有测试不改断言为底）：
  1. 先抽骨架：一个 hook（比如 `useFollowedChange`，放 `W/core/lib` 或 `hooks`），收 `mounted`、`out`、`busy` 与 `followInSession`，回 `{ busy, send }`；`useModuleChange` 就是它加一句成功提示。15 处改用它。这一步最值，也最小。
  2. 再收迭代与模块逐行相同的四件：归档确认框、删除确认框、快捷菜单的渲染、归档目录的根，放进已有的 `C/planning/`，按域取一张小表（文案键、store 的操作、列表与归档的地址、预览的参数名）。仓库里已经有这种表（`planning/disabled.tsx` 的 `TURNED_OFF`、`PLANNING_PAGE_DOMAINS`、`canWritePlanning(domain)`），照它写即可。三个宿主是同一个泛型（“哪个弹窗、哪个对象、开着没有”加一个上下文），抽成一个工厂，视图也能用，S25-06 的环随之消失。
  3. 小块：筛选面板的搜索框一份；视图列表页头改用 `PlanningListSearch`；三个快捷菜单的 `CustomMenu` 渲染一份。
  - **不建议抽的**：两个表单（字段不同，归一之后差 96 行）、筛选面板的主体（差 61 行）、进度侧栏（内容不同）、列表的行与卡片、转移（只有迭代有）。这些是“长得像”，不是同一条规则。
- **裁定核对**：P6a spec §2.5 列了当时抽成共用的件（读失败、停用空态、分布的行、进度页签、燃尽图），没有说其余的不抽；`actions-host` 三处的注释写的是“as CycleActionsHost for cycles”，即照抄。M8 交接 M7-M8-18 的十项结构整理里没有这一条。其中两件已登记为 v0 之后的，不重复报：快捷菜单无条件画 `ContextMenu`（M7-M8-18 第 7 项）、视图列表的已应用筛选读 `common/applied-filters` 的那两份（M7-M8-18 第 3 项）。

### S25-03 改了迭代或模块的日期之后不重读进度

- **位置**：
  - `web/apps/web/core/components/cycles/progress-sidebar/sidebar-header.tsx:107-125`（侧栏改迭代的日期）
  - `web/apps/web/core/components/modules/module-dates.tsx:44-46`（侧栏、行、卡片改模块的日期）
  - `web/apps/web/core/components/cycles/modal.tsx:93-121`、`web/apps/web/core/components/modules/modal.tsx:109-139`（修改弹窗）
  - 显示处：`web/apps/web/core/components/cycles/progress-sidebar/issue-progress.tsx:49-67`、`web/apps/web/core/components/modules/progress-sidebar/issue-progress.tsx:64-78`
  - store（属 S21）：`web/apps/web/core/store/planning/cycle-changes.ts:104-114`、`:183-186`；`module-changes.ts:128-129`、`:221-229`
- **现状与证据**：
  1. 燃尽是 nerve 按对象的起止日算好给的：`Burndown` 有 `start_date`、`end_date`，`points` 是这段日子每天一个（`api/modules/planning.yaml:1815-1840`）；没有日期就是 `null`。它在 `/progress` 的回答里，store 放在 `progress` 这一格。
  2. `update` 确认之后只把 nerve 回答的对象写进列表行与单读，迭代再把进度里的 `status` 改掉（`cycle-changes.ts:107-112`、`:183-186`；`module-changes.ts:221-229`），不重读进度。
  3. 读进度的地方只有五处的 `useSessionSWR`（迭代页、模块页、两个预览、进行中卡片）、转移之后、以及本页列表写之后的 `usePlanningPageProgressFollow`。改日期不在其中。SWR 的键不变所以不重读，标签页回到前台也不重读（`use-session-swr.ts:27`）。
- **触发条件与后果**：
  - 模块没有日期时，侧栏的进度一节写“暂无数据”（`modules/progress-sidebar/issue-progress.tsx:74-78`）。在同一个侧栏里选好起止日，提示“已更新”，日期变了，进度一节仍是“暂无数据”，重新载入才出现燃尽图。
  - 迭代 12 月 1–14 日，在侧栏改成 1–21 日：图仍是 14 个点，理想线仍在 14 日归零。
  - 草稿迭代在预览侧栏里定了日期：状态徽标变成“即将开始”，进度一节从“暂无数据”变成只有三个页签、没有图（`cycles/progress-sidebar/issue-progress.tsx:49-63`：不再是草稿，而 `burndown` 还是旧的 `null`）。
  - 从修改弹窗改日期同样。
- **建议**（工作量 小）：`update` 的请求体带了日期时，确认之后顺手 `fetchProgress(id)`（与转移之后的做法相同，失败不影响这次写）；或者在两个日期控件与两个弹窗的 `done` 里读。放在 store 里只改两处。补两个用例：改日期之后进度被重读；侧栏在重读回来之后画新的图。
- **裁定核对**：P5a spec 进度侧栏一行（`:100`：“等 nerve 确认后才提示成功并显示新日期”）、§2.4；P6a spec 侧栏一行（`:124`）、R8；P5b R10、P6b R13（写后重读进度，说的是本页列表的写）。没有“改日期不重读进度”的裁定。

### S25-04 视图列表的“创建日期”筛选把时间戳当成本地日历日

- **位置**：
  - `web/apps/web/core/components/views/view-list-order.ts:57-63`（`passes`）
  - 用到的两个函数（属 S31）：`web/packages/utils/src/datetime.ts:187-207`（`getDate` 只取前十个字符）、`web/packages/utils/src/filter.ts:35-68`（`satisfiesDateFilter`）
- **现状与证据**：
  1. `View.created_at` 是时刻（例如 `2026-12-23T17:30:00Z`；服务端的钟是 UTC，`server/internal/platform/clock/clock.go:14`）。`passes` 用 `getDate(view.created_at)` 取它的日子，而 `getDate` 的做法是 `date.substring(0, 10)` 再按本地午夜造一个 `Date`，也就是把 UTC 的日期数字当成浏览器本地的那一天。
  2. 同一个文件里排序是对的：`ORDER_OF.created_at` 用 `Date.parse`（`:52`）。`planning.ts:126-128` 的注释也写明“nerve 写的时刻按时刻读”。
  3. 现有测试的时间戳都是 `09:00:00Z`、没有固定时区、没有自定义日子的用例（`view-list-order.test.ts:23-29`、`:58-66`），碰不到边界。迭代列表的测试是固定了时区的（`cycles-view.test.tsx` 里 `vi.stubEnv("TZ", "America/Los_Angeles")`），视图这边没有照做。
- **触发条件与后果**：东八区的人在 12 月 24 日 01:30 建了一个视图（`created_at` 是 `2026-12-23T17:30:00Z`）。在视图列表筛“创建日期：2026-12-24 之后”，这个视图被排除；筛“2026-12-23 之前”，它反而在。每天本地 0 点到 8 点之间建的视图都这样。西八区反过来：本地 16 点之后建的算到第二天。“一周前”这类选项在边界那一天同样差一天。
- **建议**（工作量 小）：`passes` 里用 `new Date(view.created_at)` 得到时刻再交给 `satisfiesDateFilter`（它用 `differenceInCalendarDays`，按本地日子比，正合适）；自定义日子的“之后/之前”要把时刻先截到本地当天。补带时区的用例。更彻底的是让 `getDate` 遇到带时间的字符串就不再静默截断，这归 S31。
- **裁定核对**：P6a（视图）spec §2.3、R21；M7 的 P2b spec `:42` 给服务端的日期筛选定了“换成 UTC 的半开时刻区间”，说的是接口，不是这里的本地筛选。没有相关裁定。Plane 的原实现同样如此，属继承下来的问题。

### S25-05 日期范围选择只对替身测过，空范围的第一次点击很可能与注释不同

- **位置**：
  - 被测的假定：`web/apps/web/core/components/cycles/progress-sidebar/sidebar-header.tsx:83-89`（注释“a day picked alone waits for the other”）、`:127-138`；`web/apps/web/core/components/modules/module-dates.tsx:29-35`、`:48-59`
  - 替身：`cycles/progress-sidebar/sidebar-header.test.tsx:46-51`、`:158-168`；`modules/progress-sidebar/sidebar-changes.test.tsx:257-267`；`modules/modal.test.tsx:245-251`；另有 10 个测试文件同样把 `@/components/dropdowns/date-range` 换掉
  - 真实的控件（属 S28、S31）：`web/apps/web/core/components/dropdowns/date-range.tsx:105-107`、`:216-227`；`web/packages/propel/src/calendar/root.tsx:21-40`；`pnpm-workspace.yaml:82`（`react-day-picker` 9.5.0）
- **现状与证据**：
  1. 本片 13 个测试文件把 `DateRangeDropdown` 换成一个记下 props 的按钮，由测试直接调 `onSelect({ from, to })`。“先选一天、等另一天”的用例调的是 `onSelect({ from: 11 月 16 日 })`，“只有开始日的模块”调的是 `pick(11 月 20 日, undefined)`。
  2. 真实日历是 `react-day-picker` 的范围模式，`Calendar` 与 `DateRangeDropdown` 都没有传 `min`。据我对 9.x 的 `addToRange` 的记忆，空范围上的第一次点击给的是 `{ from: 那天, to: 那天 }`，不是 `{ from: 那天 }`（只有 `min > 0` 时 `to` 才留空）。这个工作区没有依赖，我没法打开那份源码核对，所以这一点是没有验证的。
  3. e2e 只在已有完整范围的迭代与模块上点一天（`g3-change-cycle-page.spec.ts:192`、`:202`，`g9-create-module-page.spec.ts:351`、`:380`），或者在新建表单里连点两天（`g1-create-cycle-page.spec.ts:172`、`g9:171`）；没有一处在侧栏或行里从空范围开始选。`dropdowns/date-range.tsx` 自己没有带真实日历点击的范围测试。
- **代价**：两种可能都有问题，而现有测试分不出是哪一种。
  - 如果第一次点击给的是 `from = to`：草稿迭代或没有日期的模块，在侧栏、行、卡片上点第一天，起止都有值，立刻发出“一天的范围”（`sidebar-header.tsx:135`、`module-dates.tsx:56`），控件随即停用，日历自己关上（`date-range.tsx:105-107`）；人要再打开点结束日，一共两次写。新建表单里也选不出“只有开始日”的模块（P6a R13 说两个日子可以各自留空）。注释与用例写的“等另一天”在真实页面上不发生。
  - 如果给的是 `{ from }`：`picked` 留着半个范围，日历关掉之后控件一直显示这半个范围而不是 nerve 的日期，没有任何“未保存”的标记；模块本来就允许只有开始日，行上看起来像已经存下，重新载入才发现没有。`DateRangeDropdown` 没有关闭的回调，控件无从复位。
- **建议**（工作量 小到中）：先在浏览器里对一个草稿迭代的侧栏点一次，确定是哪一种。然后给 `DateRangeDropdown` 补一组不换替身的测试（空范围点一天、再点一天；完整范围点起点；清空），把它对调用方的约定钉住；本片的替身照这组约定调。是第一种就给范围模式传 `min={1}`（或在两个控件里把 `from` 与 `to` 同一天当作“还差一天”）；是第二种就在日历关闭时复位 `picked`。e2e 补一步“从空范围选两天”。
- **裁定核对**：P5a spec 进度侧栏一行、R6；P6a spec R13；M8 交接 M7-M8-15（共用控件的可及名与焦点，不含这一条）。没有相关裁定。测试缺口是确定的；实际行为是哪一种没有验证，所以把握写中，其中“会立刻发出一天的范围”这一句的把握是低。

### S25-06 `views/actions-host.tsx` 与 `delete-view-modal.tsx` 互相导入

- **位置**：`web/apps/web/core/components/views/actions-host.tsx:12`、`:34-41`；`web/apps/web/core/components/views/delete-view-modal.tsx:22`、`:72`
- **现状与证据**：宿主文件既定义上下文（`ViewsPageContext`、`useViewsPage`），又导入并渲染 `DeleteViewModal`；`DeleteViewModal` 反过来从宿主文件导入 `useViewsPage`，取 `pageMounted` 与 `pageLeaving`。今天运行时没有问题：两边在模块顶层都只用到对方的函数声明，真正的调用在渲染时。迭代与模块没有这个环，因为它们的弹窗不读宿主的上下文、各自记 `mounted`（见 S25-02）。
- **代价**：下一次有人在其中一个文件的顶层用到对方的导出（例如把 `DeleteViewModal` 改成 `export const … = observer(…)`，或者在宿主里建一张“弹窗表”常量），从 `delete-view-modal` 先进入的那条路径（它的测试、别的宿主直接用它）会在初始化时读到未赋值的绑定。另外 `CreateUpdateViewModal` 能在宿主之外用（`ProjectLevelModals`、筛选的 HOC），`DeleteViewModal` 不能，这个差别只写在运行时的 `throw` 里。
- **建议**（工作量 小）：把上下文、`useViewsPage` 与 `ViewsPage` 类型移到单独的文件（例如 `views/views-page.ts`），宿主与弹窗都从它导入；或者随 S25-02 的宿主工厂一起解决。
- **裁定核对**：P6a（视图）spec 与它的 review、M8 设计 §14、M7-M8-18。没有相关裁定；扫描的 `import/no-cycle` 两条就是它。

### S25-07 零散清理项

- **位置与现状**（都在 `web/apps/web/core/components/` 下）：
  1. 10 个只做转出口的 `index` 文件（`archives`、`automation`、`cycles` 下 6 个、`modules/progress-sidebar`、`views/applied-filters`）。用法不一：有的经它导入，有的直接导文件；`cycles/dropdowns/index.ts` 再转一层到 `filters/index.ts`，两层只为 `cycles-view-header.tsx` 的一处导入。`automation/auto-archive-automation.tsx:18` 经自己所在的 barrel 导入同目录的 `SelectMonthModal`，成了自引用的环。
  2. `automation/select-month-modal.tsx:53`：`if (!workspaceSlug && !projectId) return;` 应是 `||`，而且这两个路由参数在这个组件里没有别的用处（真正的判断在调用方的 `send` 里）。`auto-archive-automation.tsx:27`、`:77`：自定义范围的弹窗总以 1 个月开场，不是当前的值。
  3. 名字的规则两种：迭代与模块的表单是 `maxLength: 255`（按 UTF-16 单位数、不去空白，`cycles/form.tsx:116-122`、`modules/form.tsx:143-149`），视图的表单按码点、先去空白（`views/form.tsx:74-79`）。nerve 的规则是后一种；255 个表情的名字在前两个表单里被挡，只有空白的名字要等 nerve 拒绝。
  4. 预览不核对所属项目：`cycles/cycle-peek-overview.tsx:57-58`、`modules/module-peek-overview.tsx:59-62` 按地址里的 id 读，侧栏的可编辑性与成员下拉按地址上的项目判（`cycles/progress-sidebar/sidebar-header.tsx:44-45`、`modules/progress-sidebar/root.tsx:55`）。手改 `?peekCycle=` 可以在甲项目的页上预览乙项目的迭代，控件按甲项目的权限亮着（nerve 仍会拒绝写）。详情页有 `held?.project_id === projectId` 的判断，预览没有。
  5. 两个排序下拉两种写法：`modules/dropdowns/order-by.tsx` 的按钮有名字（`ariaLabel`），`views/filters/order-by.tsx:37-48` 没有。视图列表按名字排序用 `toLowerCase()`（`views/view-list-order.ts:51`），模块用带数字的 collator（`planning.ts:123`）：“View 10”排在“View 9”前面。
  6. `useFormRefusal` 的第二个参数在四个弹窗里都是空表加一句解释（`cycles/modal.tsx:25`、`modules/modal.tsx:27`、`modules/links/create-update-modal.tsx:35`、`views/modal.tsx:31`），给个默认值即可。
- **代价**：各自很小；合在一起是读这一片时要多记的例外。
- **建议**：顺手改；工作量 小。第 3、4 两项有行为上的差别，优先。
- **裁定核对**：英文字面量（归档目录的三个标签、`DATE_AFTER_FILTER_OPTIONS` 的名字、“After/Before”）已登记为 M1-6（v0 之后），不在此列；`isFiltersApplied={false}`（M7-M8-16）、归档模块页的筛选判断（M7-M8-21）、两份 `useLocalStorage`（M6-M8-11）同样已登记，不重复报。

## 4. 架构与 SOLID

**分层是清楚的。** 组件只经 `useCycles`、`useModules`、`useViews` 这些 hook 拿 store，没有一处直接碰传输层；纯逻辑（列表的次序、筛选、进度的口径）在 `@nerve/utils` 的 `planning.ts` 与 `views/view-list-order.ts` 里，是可以单独测的函数；页面状态分得明白：筛选与搜索在会话的 store（会带成员 id，不落浏览器），布局与次序在 `localStorage`，视图列表的选择在页面自己的 context（离开即丢）。每一处都有注释写明为什么放在那里。

**值得保留的做法：**

- “弹窗属于页面、不属于行”的宿主：归档、删除、恢复会先把行拿走，宿主留着，所以确认之后的提示与去向有地方执行。三份宿主都按路由的对象做 key，旧对象的回答进不了新页面。
- `followInSession` 把“只在发出时的会话里跟进”收在一处，组件不再各自比较账号。
- 写的入口与 nerve 的规则同源：`canWriteCycles`、`canDeleteCycle`、`canWriteModules` 在权限 store 里一处实现，按域取参数；菜单的条件在 `quick-actions-helper.tsx` 一处。
- 已经按域抽成表的几件：`planning/disabled.tsx`、`PlanningListSearch`、`FilterDate`、`AppliedDateFilters`、`PLANNING_PAGE_DOMAINS`。S25-02 的建议就是照它们的样子继续。
- `use-view-page-read.ts` 把“每次挂载自己读一次、不认 SWR 里别的挂载的回答、卸载时丢草稿”讲清楚并钉了测试，这是全片最绕的一段，写得最仔细。

**单一职责**：没有超大的组件。最大的是 `modules/form.tsx`（296 行）与 `cycles/form.tsx`（216 行），都是平铺的表单；其余都在 200 行以内。组件里没有混进解析或持久化。

**开闭**：加一种视图容器（项目、工作区）是一张 `SAYS` 表加 `view-paths.ts` 的两个分支，守得住。加一个同形的规划对象则要抄一套（S25-02）。

**接口隔离**：`useCycles()` 回的是整个 store 接口，组件各取所需；测试的替身因此只实现用到的几个方法，没有被迫实现无关的。可以接受。

**依赖方向**：组件依赖 store 的接口，store 不反过来依赖组件。本片唯一的环是 S25-06；`automation` 的自引用见 S25-07。

**过度设计**：没有发现。`TAKEN` 的空表（S25-07 第 6 项）是唯一“为将来留的”痕迹。

**一个跨文件的隐性约定**：`DateRangeDropdown` 的 `onSelect` 何时给半个范围、何时给完整范围，调用方（两个日期控件、两个表单）各有假定，控件自己没有写明也没有测试（S25-05）。

## 5. 测试

**总体评价是好的。** 用例的名字是完整的行为句子；断言看的是人能看到的东西（提示、弹窗在不在、地址、按钮可不可用）与发出的请求体，不是内部状态；每个写都覆盖了“发出期间关不掉、被拒时留着并说明、再发一次成功、离开页面之后不跟进、换账号之后不跟进”这一组。几个特别有价值的：

- `modules/links/use-metadata-refresh.test.tsx`：假时钟加真的 SWR，把“每秒一次、一次一个、最多三十次、三十秒后不再开始、被拒即停、换会话即停”逐条钉住。
- `views/use-view-page-read.test.tsx`：真的 store、真的 SWR、假的 HTTP，测的是两次挂载的回答乱序到达。
- `cycles/transfer-issues.test.tsx`：七种角色对入口的可见性一张表，八种拒绝一张表。
- `cycles/cycles-view.test.tsx`：固定时区为洛杉矶，证明日历日不偏移。

**问题：**

1. **三套平行**（并入 S25-02）：同一组跟进行为，迭代、模块、视图各测一遍，夹具也各一份。骨架收成一份之后，这组行为测一次即可，各域只测自己的差别。
2. **日期范围的替身**（S25-05）：13 个文件靠同一种替身，替身的行为没有对照真实控件。
3. **替身 store 与真 store 两种风格**：迭代与模块用手写的替身 store（`standInCycles`、`transferCycles`、`sidebarCycles` 等），视图用真的 store 加假的 HTTP。前一种快，但替身只做 store 今天做的事：`sidebarCycles.update` 只写迭代、不动进度，`transferCycles` 根本没有工作项列表，所以 S25-01、S25-03 这类“store 少做了一步”的问题，它们在结构上测不出来。不要求全改；建议关键的写（转移、改日期）各补一条用真 store 的用例。
4. **每个文件手写挂载样板**：`createRoot`、`act`、`ResizeObserver` 的桩、`getAnimations` 的桩、假时钟，约 25 行，在本片几十个文件里重复；`fill`、`submit`、`escape`、`clickOutside` 在三个 `modal` 测试里各有一份。交给 S34 统一看。
5. **一处测实现**：`views/actions-host.test.tsx` 里直接断言 `hostPage.current.pageLeaving.current` 的取值。它想保护的行为（视图页在自己删除自己的途中不闪“不存在”）应当在页面一级断言；这一条可以留着当说明，但不该是唯一的保护（没有去核路由页的测试是否已有，那是 S19 的范围）。

**关键路径上缺的：**

- 迭代页横幅转移之后，本页的工作项列表（S25-01）；e2e 的 G7 同缺。
- 改日期之后的燃尽图（S25-03）。
- 视图“创建日期”筛选的时区边界与自定义日子（S25-04）。
- 侧栏与行上从空范围开始选日期（S25-05）。

## 6. 核过、没有问题的

- **进度的口径**：列表行、进行中卡片、侧栏、模块的行与卡片、按进度排序，全部经 `progressPercent`；冻结与实时的取舍只有 `cycleCounts` 一处，且只在状态为已结束时取冻结的。转移入口看的是实时的未完成数而不是冻结的数，这是有意的（P5a spec `:101`、M6 设计 §3.5），不是不一致。
- **日历日不随时区偏移**：迭代与模块的日期进出都经 `getDate`（按本地午夜解析 `YYYY-MM-DD`）与 `renderFormattedPayloadDate`（按本地日子格式化），没有一处 `new Date("YYYY-MM-DD")`。燃尽图横轴同样。筛选的“从现在起几周”按浏览器的今天算、不是项目日历的今天，文档写明如此（`planning.ts:14-17`）。唯一出错的是视图那一处时刻（S25-04）。
- **归档、恢复、删除、转移被拒绝时**：弹窗留着、提示 nerve 的原因、可以再发；恢复没有确认框，用 ref 挡住同一轮里两个菜单各点一次。逐个读过，也有测试。转移之后三个重取的失败被吞掉（`cycle-changes.ts:150`），后果只是计数晚一步更新，交给 S21。
- **模块链接的安全**：地址只可能是 http 或 https（`server/internal/shared/link.go:22-58`，`javascript:` 会被拒绝）；图标只用 `data:image/` 开头的内联值、放在 `<img>` 里，不会向第三方发请求；新标签页带 `noopener noreferrer`。
- **元数据的轮询**：有上限（三十次、三十秒）、一次一个、被拒即停、卸载即停；`mutate()` 不带数据时不会抛出未处理的拒绝。
- **视图页的 `pageLeaving`**：它是渲染时读的 ref，乍看会留下脏值。核过：列表页与详情页是两个布局、各有宿主，详情页的宿主按视图 id 做 key（两个 `(detail)/layout.tsx`），删除成功即离开这个宿主，失败时复位；不会带到下一个视图。
- **`useViewPageRead` 的 `answered`**：换视图时它会不会沿用上一个视图的 `true`？不会，页面按视图 id 重挂。
- **修改弹窗的初值**：表单用 `useState` 记打开时的值，会不会在再次打开时沿用旧对象？不会：`ModalCore` 是 Headless UI 的 `Dialog`，关闭即卸载子树，每次打开重新取 store 里的对象。链接的表单另按链接 id 做 key。
- **没有改动就提交**：修改弹窗会发一个空的 `PATCH {}`。契约允许（`CycleUpdate`、`ModuleUpdate` 没有 `minProperties`），结果是一次无害的写与一条“已更新”。
- **进行中卡片不受列表筛选影响**，而筛选得一行不剩时整页（含卡片）换成“没有匹配”：与 P5a spec `:91` 及 Plane 一致，不报。
- **读失败时收起已有的列表**（归档目录的两个根，`archived-cycles/root.tsx:52`、`archived-modules/root.tsx:51`）：与视图列表页同形，已登记为 M7-M8-14 第 4 项（v0 之后）。
- **自动归档的开关**：`useMemo` 只依赖 `project`，而 `project` 是可观察对象。核过：项目 store 是整体替换对象、不原地改，引用会变。连点两次开关的结果由 store 按“nerve 最后回答的值”在轮到时取反，回到原处，是有意的。
- **`views/actions-host` 的环**：今天不会在运行时出错（S25-06 写的是以后的风险）。

## 7. 复核

复核者没有看过审查过程，只从代码、文档与运行重新推。范围：S25-01（重要）逐条核；“一般”四条全核（S25-03、S25-04 是缺陷，S25-05 是测试，S25-02 是架构）；S25-06、S25-07 是“轻微”，照准则不核，下表不给结论。

**能跑了。** 第 1 节写“这个工作区没有装前端依赖”；复核时依赖已经在（`web/apps/web/node_modules`，当天 15:48 装好，不是复核者装的），所以四条缺陷与测试类的发现都跑了出来。探针放在 `.superpowers/sdd/final-reviews-1224/tmp/S25-verify/`（被 git 排除，先例 `tmp/S30`、`tmp/S12-verify`），源码树没有新增文件，`git status` 只有切片记录。没有联网、没有装依赖、没有碰容器与 `127.0.0.1:8090`、没有开浏览器。

跑过的：

- 已有的文件：`web/apps/web` 下 `pnpm exec vitest run core/components/cycles/progress-sidebar/sidebar-header.test.tsx`，20 过（其中“等另一天”那条靠替身通过）。
- `host/probe-transfer-list.test.ts`（`pnpm exec vitest run --dir ../../../.superpowers/sdd/final-reviews-1224/tmp/S25-verify/host`）：真的 `RootStore`（迭代 store 加工作项 store）与测试用的 `FakeNerve`。
- `host/probe-dates-progress.test.ts`：同上，改迭代与模块的日期。
- `host/probe-dates.test.tsx`：迭代侧栏与 `ModuleDates`，照 `sidebar-header.test.tsx` 的支架，但 `DateRangeDropdown` 与日历是真的。
- `probe-s25-04.mjs`：`node` 直接调 `@nerve/utils` 构建产物里的 `getDate` 与 `satisfiesDateFilter`，换三个 `TZ`。
- `probe-s25-05.mjs`、`probe-s25-05-daypicker.mjs`：装着的 `react-day-picker` 9.5.0 的 `addToRange`，以及在 jsdom 里点真的 `DayPicker`。
- `norm.py`：把 `cycle`/`module` 字样归一、去掉注释之后对成对文件做 `diff`。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S25-01 | 成立 | 重要 | 跑（store 一级的探针）；读（组件一级的重读入口、裁定） | 转移确认之后 store 只发三个读，迭代页的列表不过期、不重读；没有裁定。见下 |
| S25-02 | 成立 | 一般 | 跑（归一后的 `diff`、`grep` 计数）；读（四处漂移） | 数字对得上，代价属实。见下 |
| S25-03 | 成立 | 一般 | 跑（store 一级的探针）；读 | 改日期之后只有一个 `PATCH`，持有的燃尽还是旧跨度。见下 |
| S25-04 | 成立 | 一般 | 跑（`node`，三个时区） | 东八区原样重现。见下 |
| S25-05 | 成立 | 一般 | 跑（真日历）；读 | 测试缺口属实；两种可能里是第一种，行为缺陷另列为 S25-08。见下 |
| S25-06 | 未核 | — | — | 轻微，照准则不核 |
| S25-07 | 未核 | — | — | 轻微，照准则不核 |

### S25-01 成立，维持“重要”

**跑出来的**（`probe-transfer-list.test.ts`）：先读项目的迭代列表（已结束的源迭代有 1 个未完成）与源迭代页的工作项列表（a、b 两项），再调 `cycles.transfer`，回答 `{"transferred_issues":1}` 并答完随后的读。

- 发出转移之后的请求一共四个：`POST …/transfer-issues`、两个 `GET …/progress`、一个 `GET /api/v0/projects/A/cycles`。没有 `GET /api/v0/projects/A/issues`。
- 之后：迭代页的列表仍是 `["a","b"]`，分组的 `stale` 是 `false`，持有的两个工作项的 `cycle_id` 仍是源迭代；同一时刻列表行的未完成数已经是 0（横幅据此消失，`transfer-issues.tsx:33-34`、`:79`）。
- 对照：调一次 `markScopeListsStale`（`store/issue/root.store.ts:329-331`），同一个分组的 `stale` 变成 `true`。原文建议的修法走得通。

**读出来的**（组件一级没有别的重读入口）：

- 迭代页的列表只在两种时候读：挂载的键变了（`hooks/use-issue-list-mount.ts:64-78`，键里是会话、项目、迭代 id、分组方式、权限身份与分页，转移一个都不动）；可见分组 `stale`（`hooks/use-issue-list-refresh.tsx:17`、`:68-73`）。
- 把分组标成 `stale` 的入口：工作项自己的写、工作项被重读时归属变了（`root.store.ts:332-336`）、`markScopeListsStale`（只有 `issue-details/sub_issues.store.ts:140` 在调）、权限失效。`store/planning/cycle-changes.ts:147-156` 与 `cycle.store.ts` 都不碰工作项 store。
- `core/store`、`core/hooks`、`core/lib` 里提到 transfer 的非测试文件只有迭代 store、权限 store 与两个不相干的（附件、错误文案）。
- 服务端确实把归属移走了（`server/internal/modules/issue/adapter/postgres/cycle_transfer.go:14-33`：源迭代的归属软删、目标的插入），所以重读会少掉这 N 个；e2e 的 G7 在横幅转移之后只看提示、横幅与数据库（`e2e/stories/planning/g7-cycle-transfer-page.spec.ts:211-218`）。

**裁定**：没有。P5a spec `:61` 只规定重取进度与未归档列表，那时详情页没有列表（`:99`）；P5b spec R10（`:105`）补的是反方向；M7 的 `handoffs/M6-closeout.md:107-114`（转移不发事件）与此无关；M8 的两份交接里没有这一条。

**两处小的出入，不改结论。**

- “直到重新载入或换筛选”偏窄：离开这一页再回来也会重读（列表的读 `dedupingInterval: 0`，应用的 `revalidateOnMount: true`，`packages/constants/src/swr.ts:7-13`）；点开一个被转走的工作项的预览，它被重读时归属变了，所在的分组会被标成过期并重读（`root.store.ts:332-336`，`cycle_id` 在 `issue-write-fields.ts:95-109` 的归属字段里；这一句是读代码，没有跑）。
- 已结束迭代的列表是只读的（P5b R5），过期的行上发不出会写错的操作。

**级别**：只是显示过期，不坏数据，在“重要”里偏轻。不降，因为触发不需要任何少见的条件：横幅只在这一页上，用它转移每一次都会这样，而且提示（“N 个已转移”）与眼前的列表直接矛盾。

### S25-03 成立，维持“一般”

**跑出来的**（`probe-dates-progress.test.ts`）：

- 迭代 12/1–12/14、持有 14 个点的燃尽，`update` 成 12/1–12/21 并得到回答：之后的请求只有 `PATCH /api/v0/cycles/<id>`；持有的 `end_date` 是 `2026-12-21`，持有的燃尽仍是 `2026-12-01..2026-12-14`、14 个点。
- 没有日期的模块、燃尽为 `null`，`update` 成 12/1–12/14：只有一个 `PATCH`；日期变了，燃尽仍是 `null`（侧栏据此写“暂无数据”，`modules/progress-sidebar/issue-progress.tsx:70-78`）。

位置与机制照原文（`store/planning/cycle-changes.ts:104-114`、`:183-186`，`module-changes.ts:128-129`、`:221-229`）；读进度的七处也数过，没有一处由改日期触发。没有相关裁定（P5a spec `:100`、P6a spec `:124` 只说等 nerve 确认后显示新日期）。

一处出入：“重新载入才有图”偏重。关掉预览再打开、离开详情页再回来都会重读进度（SWR 的键从 `null` 回到原键或重新挂载）。所以是“停在这一页时过期”，“一般”合适。

### S25-04 成立，维持“一般”

**跑出来的**（`probe-s25-04.mjs`，`created_at` 为 `2026-12-23T17:30:00Z`）：

| `TZ` | 本地时刻 | `getDate` 给的 | `2026-12-24;after` | `2026-12-23;before` |
|---|---|---|---|---|
| `Asia/Shanghai` | 12 月 24 日 01:30 | 12 月 23 日 00:00（本地） | `false` | `true` |
| `UTC` | 12 月 23 日 17:30 | 12 月 23 日 00:00 | `false` | `true` |

东八区的两格都是错的（视图是本地 24 日建的），与原文一字不差。位置对：`views/view-list-order.ts:57-63`、`packages/utils/src/datetime.ts:187-207`、`filter.ts:35-68`；同文件的排序用 `Date.parse`（`:52-53`）。现有测试的时间戳都是 `09:00:00Z`（`view-list-order.test.ts:23-29`）。只影响这一个本地筛选，不坏数据，“一般”合适。

### S25-05 成立（一般，测试）；两种可能里是第一种

**测试缺口属实。** 本片把 `@/components/dropdowns/date-range` 换成替身的测试文件是 13 个（`grep` 数过）；带真日历的两处测试（`dropdowns/basic-dropdowns.test.tsx:192-226`、`dropdowns/date.test.tsx:163-202`）都没有在空范围上点过一天，前一处也只断言 `onSelect` 被调了一次、不看参数。

**原文没能核对的那一点，核出来了。** 装着的就是 9.5.0，`Calendar` 与 `DateRangeDropdown` 都没有传 `min`（`packages/propel/src/calendar/root.tsx:21-40`、`dropdowns/date-range.tsx:216-228`）：

- `addToRange.js:22`：空范围上加一天是 `{ from: date, to: min > 0 ? undefined : date }`。`probe-s25-05.mjs` 的输出：空范围点 12/28 得 `{from: 12/28, to: 12/28}`。
- `probe-s25-05-daypicker.mjs`（jsdom 里点真的 `DayPicker`，`mode="range"`、受控的 `selected`、不传 `min`）：`onSelect` 收到的同样是 `{from: 12/28, to: 12/28}`。

所以 `sidebar-header.test.tsx:158-168`、`sidebar-changes.test.tsx:257-267` 里替身给出的 `{ from }` 这种半个范围，真日历在这套参数下从不给；两条“等另一天”的用例钉住的是一个不会发生的输入。这一条作为测试发现留在“一般”；它背后的行为缺陷是确定的、常见路径上的，另列为下面的 S25-08，两条应一起修、不重复计数。

### S25-02 成立，维持“一般”

- **成对文件**（`norm.py`，只归一 `cycle`/`module` 字样与注释，没有归一文案键的前缀）：归档确认框 78 行对 78 行，差的 4 行全是文案键（`project_cycles.` 对 `project_module.`）；快捷菜单 110 对 110，差 2 行，同样只是文案键；删除确认框 75 对 75，差 5 行（组件名与文案键）；归档目录的根 52 对 52，差 1 行（一个导入路径）；宿主 67 对 64，多出来的是转移弹窗；两份 `fake-*-pages.tsx` 118 行全同。行数与原文略有出入（去空行的办法不同），结论一样：除了名词与文案键，是同一份代码。
- **计数**：写着 `mounted.current = true` 的非测试文件全应用 19 个，15 个在本片；带 `followInSession` 的跟进骨架，原文列的 15 处逐个对得上。
- **漂移**四处都在：`sidebar-header.tsx:91-125` 手写了 `use-module-change.ts:22-58` 的同一段；`views/view-list-header.tsx:84-115` 的输入框常在 DOM 里、宽度与不透明度为 0；`views/delete-view-modal.tsx:72` 用宿主的 `pageMounted`；`modules/module-peek-overview.tsx:58-59` 过 `readable` 而 `cycles/cycle-peek-overview.tsx:57-58` 不过。
- **代价**照原文的场景：改“确认之后怎么跟进”的规则确实是 15 处；给归档、删除、恢复加一步是迭代与模块各一遍。但要说准：修 S25-01、S25-03 放在 store 里只动 2–3 处，不是 15 处，原文拿它们当例子偏重。今天不造成错误，“一般”合适。

### 补充发现

#### S25-08（重要，缺陷，把握高）侧栏、行与卡片上的日期：真日历下点一天就立刻发出“一天的范围”，“两天都选了才发”没有实现

- **位置**：
  - `web/apps/web/core/components/dropdowns/date-range.tsx:216-228`（范围模式的日历不传 `min`）、`:105-107`（控件停用时关上日历）
  - `web/apps/web/core/components/cycles/progress-sidebar/sidebar-header.tsx:127-136`（`select`；注释 `:83-89`）
  - `web/apps/web/core/components/modules/module-dates.tsx:48-57`（`select`；注释 `:29-35`；用在 `modules/progress-sidebar/sidebar-details.tsx:43`、`module-list-item-action.tsx:67`、`module-card-item.tsx:107`）
  - `node_modules/.pnpm/react-day-picker@9.5.0_react@19.2.8/node_modules/react-day-picker/dist/esm/utils/addToRange.js:22`、`:57`、`:61`
- **现状与证据**：两个 `select` 都假定“只选了一天”时日历给的是 `{ from }`，于是“两天都有值”就发。真日历不传 `min` 时从不给半个范围：空范围上点一天给 `from = to`，在完整范围上点它自己的起点或终点也给 `from = to`（S25-05 的两个探针）。`probe-dates.test.tsx` 用真的 `DateRangeDropdown` 跑出来的：
  - 草稿迭代（没有日期）的侧栏，点 11/16 **一次**：`update(id, {"start_date":"2026-11-16","end_date":"2026-11-16"})` 已经发出，日历关上，按钮停用；nerve 回答后提示“已更新”。再打开点 11/20，才有第二次 `update(id, {"start_date":"2026-11-16","end_date":"2026-11-20"})`。
  - 11/16–11/22 的迭代，点它已有的结束日 11/22：`update(id, {"start_date":"2026-11-22","end_date":"2026-11-22"})`，开始日被一并改掉。
  - 没有日期的模块（`ModuleDates`），点 11/16 一次：`update(id, {"start_date":"2026-11-16","target_date":"2026-11-16"})`，日历关上。
  - 服务端接受同一天的范围（`server/internal/modules/planning/domain/dates.go:9-12`、`:39`，`module.go:149`），所以这些都是真的写。
- **触发条件与后果**：能写的人第一次在侧栏、列表行或卡片上给草稿迭代或没有日期的模块定日期，每一次都这样：点开始日的那一下就存成一天的范围，日历自己关上，提示成功；要再打开一次点结束日，一共两次写，中间那一次是没有人要的。在已有日期的对象上点它自己的起点或终点（想从那一天重新选）同样立刻把范围收成一天。每个中间状态都合法、可以再改回来；改不回来的边角是迭代：留下的一天迭代过了那一天就是已结束，此后只能改排序（`server/internal/modules/planning/domain/errors.go:24-26`，M6 设计 `:82`）。读代码还看到一处没有跑的：模块的新建/修改表单同一个控件、没有清除按钮（`modules/form.tsx:202-214`），所以 P6a R13 说的“弹窗里可以只选一天”在页面上选不出来，`modules/modal.test.tsx:245-251` 的那条用例同样靠替身。
- **为什么是“重要”**：不是少见条件，是定日期的头一下；结果是一次没人要的写，而不只是显示过期；并且与三处记下来的行为相反：P5a 评审的 T8 裁定“两天都选了才发”（`docs/v0/M6-cycles-modules/reviews/P5a-web-cycles-review.md:38`）、P6a spec R13（`specs/P6a-web-modules.md:214`）、`docs/v0/plane-diff.md:523`（“两天都选了或清除时发一次…侧栏与行内不能只设一天”）。13 个测试文件与变异 `t8-mut-one-day-sends` 都是对着替身绿的，e2e 只在已有完整范围的对象上点另一天（`g3-change-cycle-page.spec.ts:192`、`:202`，`g9-create-module-page.spec.ts:351`、`:380`），所以一直没人看见。不到“阻塞”：不丢数据，再点一次就到想要的结果。
- **建议**（工作量 中）：先定“半个范围”由谁给。较小的做法是 `DateRangeDropdown` 给范围日历传 `min={1}`（9.5.0 里空范围点一天就是 `{ from }`，点完整范围的端点也是从那一天重新开始），两个 `select` 的假定随之成立；同时要在日历关上时把没选完的 `picked` 复位（控件今天没有关闭的回调，否则就是原文说的第二种问题），并说明一天的迭代只能经表单（或接受选不出）。然后照 S25-05 给 `DateRangeDropdown` 补一组不换替身的测试，13 处替身照它调；e2e 补“从空范围选两天只发一次”。
- **裁定核对**：上面三处就是裁定，实现与它们相反；在 `docs/v0` 里按“一天的范围”“同一天”“`min`”“`react-day-picker`”查过，没有接受现状的记录。
- **与 S25-05 的关系**：这是 S25-05 里以“把握低”提到的第一种可能，复核时跑实了；原审查者没有把它立为缺陷，所以单列。

除此之外，复核中没有撞见审查者漏掉的“阻塞”或“重要”级缺陷。
