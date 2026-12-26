# S19 前端：路由页面与 hooks

被审的树：`6aa1afaa`。路径省去前缀时，`A/` 指 `web/apps/web/app/`，`R/` 指 `web/apps/web/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/`，`ST/` 指 `web/apps/web/app/(all)/[workspaceSlug]/(settings)/settings/`，`H/` 指 `web/apps/web/core/hooks/`，`C/` 指 `web/apps/web/core/`。

## 1. 范围与读法

- **源码 247 个文件、13648 行，全读。** 路由表与外壳（`A/routes.ts`、`A/routes/core.ts`、`root.tsx`、`layout.tsx`、`provider.tsx`、`entry.client.tsx`、`error/*`、`not-found.tsx`）、`(home)` 与 `(all)` 下全部 layout、page、header，`core/hooks` 全部。两处是“读一份、其余以 diff 核对”：13 个设置页的 `header.tsx`（读 `ST/projects/[projectId]/header.tsx`，其余 12 份 diff 只差组件名与一个键）、4 个功能开关页（读 cycles、views 两份，modules、intake 以 diff 核对）。`H/store/` 的 39 个文件（38 个 hook 与出口文件，加测试替身 `fake-store-hooks.ts`）里 16 个逐行读，其余滤掉 import 与空行后读了函数体。
- **跟出切片读的**（为了定论）：`C/lib/store-context.tsx`、`C/lib/use-session-swr.ts`、`C/lib/in-session.ts`、`C/layouts/auth-layout/{project-wrapper.tsx,use-project-fetch.ts,use-workspace-fetch.ts,workspace-wrapper.tsx}`、`C/components/issues/issue-layouts/roots/archived-issue-layout-root.tsx`、`C/components/work-item-filters/filters-hoc/project-level.tsx`、`C/components/issues/issue-layouts/properties/labels.tsx`、`C/components/issues/issue-detail/root.tsx`、`C/components/cycles/actions-host.tsx`、`C/components/modals/project-level.tsx`、`C/components/issues/issue-detail-widgets/{use-detail-scope.ts,resource-error.tsx}`、`C/store/theme.store.ts` 的相关段、label / state / project-member / cycle 四个 store 的取 id 的方法。
- **测试 85 个文件、13625 行**：全部看了用例标题，并数了每个文件的 `vi.mock`、用例与断言数；逐行读了约 3500 行（约四分之一，没有到三分之一）：`R/cycles/(detail)/[cycleId]/page.test.tsx`、`R/archives/modules/page.test.tsx`、`R/views/(detail)/[viewId]/page.test.tsx` 的前 200 行、`R/domain-pages.test.tsx`、`ST/projects/[projectId]/{admin-pages,states-labels}.test.tsx`、`A/routes/navigation.test.ts`、`…/notifications/page.test.tsx`、`…/workspace-views/(list)/{fake-list-page.tsx,page-stars.test.tsx}`、`…/(projects)/sidebar.test.tsx` 的前 82 行、`H/store/{fake-store-hooks.ts,use-issues.test.ts}`、`H/module-page-actions.integration.test.tsx` 的前 140 行、`H/use-issue-list-refresh.test.tsx` 的前 135 行、`H/use-group-dragndrop.test.tsx`、`H/editor/use-editor-assets.test.tsx`、`H/use-profile-image.test.tsx`、`H/use-invitation-preview.test.ts`、`H/work-item-filters/use-planning-filter-configs.test.tsx` 的前 170 行，以及 `use-issue-layout-store`、`use-issue-list-mount`（两份）、`use-local-storage`、`use-route-workspace`、`use-refusal-toast`、`use-peek-overview-outside-click` 的相关段。其余只看了标题与计数。
- **跑过**（在 `web/apps/web` 下 `pnpm exec vitest run <文件>`）：`app/routes/navigation.test.ts`（7 过）、`core/hooks/store/use-issues.test.ts`（4 过）、`R/cycles/(detail)/[cycleId]/page.test.tsx`（13 过）。没有新增文件。发现都是读代码得到的，没有一条靠运行复现。
- 静态扫描在本片的 13 条线索与 4 段拷贝都看过：圈复杂度与非空断言没有单独成条的代价；`use-issues-actions.tsx:130-163 ~ :237` 的拷贝并入 S19-03；`use-work-item-filters-config.tsx:74` 的 257 行函数并入 S19-08。

## 2. 结论

这一片的质量明显高于它的出身：页面只做路由参数到组件的接线（没有一个路由文件超过 180 行），读数一律经 `useSessionSWR`、按路由而不是 router store 认工作区与项目，会话切换、前进后退、迟到的回答都有成体系的处理（以 id 为 key 的布局、`followInSession`、`useDetailScope`），hooks 的依赖数组与清理没有查出真的缺陷。最要紧的一件是 Plane 留下的路由结构：项目归档的四组路由挂在项目布局之外，绕过了 `ProjectAuthWrapper`，从侧栏直接进归档或刷新时标签与筛选项缺失，找不到 / 不是成员 / 已归档的项目只有空白（S19-01）。第二件是窄屏上工作项详情页的属性侧栏被强制收起且没有开关（S19-02）。结构上值得在下一个版本之前收的是两处平行：`IssueActions` 的六份实现（S19-03）与迭代 / 模块的路由层（S19-04）。其余是清理。可以放心在上面继续迭代。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S19-01 | 重要 | 缺陷 | 高 | 项目归档的四组路由在项目布局之外：不读项目的标签与成员，找不到 / 不是成员 / 已归档只有空白，换项目不重挂 |
| S19-02 | 一般 | 缺陷 | 高 | 窄于 768px 时工作项详情页的属性侧栏被强制收起，全应用没有打开它的入口 |
| S19-03 | 一般 | SOLID | 中 | `IssueActions` 有六份实现，同样的写各抄一遍；“谁可以读列表”写在两层 |
| S19-04 | 一般 | 架构 | 中 | 迭代与模块的路由层近乎逐行平行（约 350 行，测试也平行），而 hooks 层已经合成一张表 |
| S19-05 | 一般 | 缺陷 | 高 | 无效的子路径参数不落到“找不到”：个人设置页无限转圈，个人主页正文空白 |
| S19-06 | 轻微 | 清理 | 高 | 路由层的拷贝与死分支：13 个只差一个键的设置页头、4 个只差一个键的功能开关页等 |
| S19-07 | 轻微 | 清理 | 高 | `core/hooks/store` 的 39 个文件：33 处永不成立的守卫，报错信息是假的，两处抄错名字 |
| S19-08 | 轻微 | 清理 | 中 | hooks 的零碎：没有读者的分支、每次渲染都变的回调、与代码相反的注释、257 行的配置函数等 |
| S19-09 | 一般 | 测试 | 中 | `useIssuesActions` 的测试散在七个文件且文件名对不上；同一道门三处断言；10 个测试把 hook 当普通函数调；归档页的三种状态没有用例 |

### S19-01 项目归档的四组路由在项目布局之外

- **位置**：`A/routes/core.ts:106-175`（项目布局，到 `:175` 收尾）与 `:177-208`（归档的四组路由，是它的兄弟）；`R/layout.tsx:37,58-61`（`key={projectId}`、`ProjectAuthWrapper`）；`R/archives/issues/(list)/layout.tsx:14-27`、`R/archives/cycles/layout.tsx:15-29`、`R/archives/modules/layout.tsx:15-33`（三个都没有 key）；`R/archives/issues/(detail)/[archivedIssueId]/page.tsx:42-55`；`C/components/issues/issue-layouts/roots/archived-issue-layout-root.tsx:43-50`。
- **现状与证据**：
  1. 项目自己的读只在 `ProjectAuthWrapper` 里发：`C/layouts/auth-layout/use-project-fetch.ts:65-66` 读 `PROJECT_LABELS` 与 `PROJECT_MEMBERS`。全应用调 `useProjectLabelsRead` 的只有三处（`use-project-fetch.ts:65`、`C/components/workspace-notifications/root.tsx:161`、`C/components/home/widgets/recents/home-peek.tsx:23`），`PROJECT_MEMBERS` 只有 `use-project-fetch.ts:66` 一处；工作区的标签目录（`useWorkspaceLabelCatalog`）只有工作区视图、个人主页、草稿三页读。归档页哪一个都不在其中。
  2. 行上的标签只画 store 里有的：`C/components/issues/issue-layouts/properties/labels.tsx:157-159`（`storeLabels ?? []`，再按 `value` 过滤），详情侧栏的 `label-list-item.tsx:27-29` 同。筛选项取 `getProjectLabelIds(projectId)`、`getProjectMemberIds(projectId, false)`（`C/components/work-item-filters/filters-hoc/project-level.tsx:63-64`），没读到就是 `undefined`，`H/work-item-filters/use-work-item-filters-config.tsx:187,203,227,248,267` 据此不给“标签”“负责人”“提及”“创建者”“关注者”五种筛选。
  3. 归档页各自写了一道门，门不过就 `return null`：`archived-issue-layout-root.tsx:50`、`[archivedIssueId]/page.tsx:55`，迭代与模块的归档页经 `usePlanningReads`。没有一处给出 `ProjectAuthWrapper` 的那几种界面（找不到、可加入、已归档、nerve 连不上）。
  4. 三个归档布局都没有 key，也不在以项目为 key 的 `R/layout.tsx` 之下。
- **触发条件与后果**：
  - 登录后在首页点侧栏项目菜单的 “Archives”（`C/components/workspace/sidebar/projects-list-item.tsx:354` 直接去 `/projects/{id}/archives/issues`），或在归档页刷新、打开别人发来的已归档工作项的链接：行上与详情侧栏里的标签不显示（不多于两个标签时整块不画），“添加筛选”里少五种。先进过这个项目的任何一页再来，就都正常，所以表现为“有时没有标签”。
  - 地址里的项目不存在、属于别的工作区、调用者不是成员：页头照画，正文空白；看得见而没加入的项目没有“加入”的入口。
  - 已归档的项目：项目的其余各页都换成 “This project is archived”（M7 P5a spec R27 写“项目的每一页都如此”），归档的工作项列表却照常列出，行菜单的恢复与删除发出去被 nerve 拒绝；归档的迭代、模块页是空白。
  - 同一种归档页在两个项目之间前进 / 后退（地址相邻时）：`CycleActionsHost`、`ModuleActionsHost` 与它开着的确认框不重挂，`pageMounted` 也一直为真，前一个项目的迟到回答照样被跟进。这正是 M3 收尾 spec §3.2 为项目布局加 key 时要堵的那一类，归档页漏在外面。
- **建议**：给四组归档路由一个共同的布局（`ProjectAuthWrapper` + `key={projectId}`），或把它们移进项目布局；归档页自己的门里与包装层重复的部分随之删去。注意两点：R11 要“归档目录不记最近访问”，`ProjectVisit` 不能跟着进来（现在靠“在布局之外”实现，`e2e/stories/collaboration/h17-recent-visits-page.spec.ts:129` 的注释也这么写）；访客不取归档列表的规则（`i15-archive-issue.spec.ts:504`）留在页面里。补三条用例：直达归档页时发出标签与成员的读、项目找不到时的界面、已归档项目的界面。工作量 中。
- **裁定核对**：`M7-collaboration/specs/P7-web-favorites-recents.md` §2.8 与 R11 把“归档目录在项目布局之外”当作既有事实用来不记访问，没有裁定它该在外面；`M4-design.md:1490` 只定了“已归档的列表只在管理员、成员时取”；`M7 P5b spec:166` 说收集箱的详情放到项目布局之外时“标签、成员、状态的下拉框都自己读目录”，通知页预览为此补了 `useProjectLabelsRead`，归档页没有补；`M3 specs/closeout.md:190` 是加 key 的出处。路由表从导入 Plane 的第一次提交（`48e1a630`）起就是这个结构，是继承来的，不是 nerve 的决定。P7c 评审 §7 与 M8 各交接里没有登记。

### S19-02 窄屏上工作项详情页的属性侧栏打不开

- **位置**：`A/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page.tsx:60-72`；`C/components/issues/issue-detail/root.tsx:126-129`；`C/store/theme.store.ts:36,119-126`。
- **现状与证据**：`page.tsx:60-72` 的 effect 在挂载、每次 resize、以及 `issueDetailSidebarCollapsed` 每次变化时执行：宽度小于 768 就 `toggleIssueDetailSidebar(true)`，否则在收起时放开。`issue-detail/root.tsx:128` 在收起时把侧栏（`fixed … md:relative`）以 `right: -innerWidth` 推出屏幕。全仓库（`web/apps`、`web/packages`）对 `toggleIssueDetailSidebar` 的调用只有这个 effect 的两处，没有任何按钮；即使有，effect 以该状态为依赖，一打开就会立刻再收起。`theme.store.ts:125` 把状态写进 `localStorage`，没有一处读回。
- **触发条件与后果**：视口窄于 768px（手机，或并排的窄窗口）打开 `/{slug}/browse/WEB-1`：状态、负责人、优先级、日期、标签、父项、迭代、模块这一栏看不到也改不了。手机上点列表的行不开预览而是进这一页（`H/use-issue-peek-overview-redirection.tsx:47-48`），所以手机上没有别的详情入口。已归档工作项的详情页（`R/archives/issues/(detail)/[archivedIssueId]/page.tsx:105`）用同一个 `IssueDetailRoot` 却不跑这个 effect：直达时状态是 `undefined`，侧栏在 640px 以下以 `fixed w-full` 盖住正文（这一半是按类名推的，把握中）。
- **建议**：页头加一个 `md:hidden` 的开关（迭代、模块页头的 `RightSidePaneOutline` 按钮是现成的样子），effect 改为只在跨过 768 的那一次改状态，不以状态为依赖；把这段移进 `IssueDetailRoot`，两个页面同一行为；`localStorage` 的那一行要么读回要么删。工作量 小。
- **裁定核对**：`M6-cycles-modules/specs/P7c-palette-mobile.md` §2.7 与 R9（主控裁定 H9）处理的是同一类：“迭代页在 `md` 以下藏起侧栏开关……关上之后再也打不开……不取照 Plane（同一缺陷）”，只覆盖迭代与模块页。`v0-design.md`、`plane-diff.md` 没有“不支持窄屏”的说法，M8 的交接里没有登记这一处。如果 v0 明确要支持手机，这条该升为重要。

### S19-03 `IssueActions` 的六份实现与两层的门

- **位置**：`H/use-issues-actions.tsx:30-65`（接口）、`:69-101`（分派）、`:103-211`（项目）、`:213-295`（个人主页）、`:297-357`（归档）；`H/use-global-issue-actions.ts:22-95`；`H/use-project-view-issue-actions.ts:24-128`；`H/use-planning-page-issue-actions.ts:24-186`；门的另一层 `H/use-issue-list-mount.ts:40-48`。
- **现状与证据**：
  - `createIssue`、`updateIssue`、`removeIssue`、`archiveIssue`、`dropIssue` 五个包装（“没有 slug 或项目就返回，否则转给 `issues.X(slug, project, …)`”）在 `use-issues-actions.tsx:130-164`、`:237-271`、`use-global-issue-actions.ts:43-70`、`use-project-view-issue-actions.ts:48-82` 各写一遍，归档的 `:324-337` 是其中两个，迭代 / 模块的 `use-planning-page-issue-actions.ts:86-113` 多一层 `followProgress`。`addIssuesToView` 在 `use-issues-actions.tsx:166-174` 与 `use-project-view-issue-actions.ts:84-92` 逐字相同。各 store 的这些方法签名本来就一致（`C/store/issue/helpers/base-issues.store.ts:70-159`）。
  - 接口里除 `fetchIssues`、`fetchNextIssues`、`removeIssue`、`updateFilters` 外全是可选成员，调用方一律 `?.`。
  - “谁可以读列表”写了两遍：`use-issue-list-mount.ts:45-48`（决定 SWR 的 key 有没有）与每个 action hook 的 `fetchIssues` / `fetchNextIssues` 开头（`use-issues-actions.tsx:117,124,224,231,311,318`，另三个文件各两处）。两处现在一致（归档与个人主页要管理员或成员，其余要有角色）。
  - `use-issues-actions.tsx:12` 整个文件关掉 `react-hooks/exhaustive-deps`，依赖写成 `issues.fetchIssues` 这样的成员；新写的三个文件不关规则，依赖写 `issues`。
  - `useIssuesActions` 不论要哪一种都把七个 hook 全调一遍（`:70-76`，hooks 规则所限）。调用方是各布局的根，不是每一行，开销可以不计；`C/components/issues/issue-layouts/list/base-list-root.tsx:68,81` 同一个组件里调了两次。
- **代价**：下一次给列表加一种写（批量改、复制、移到别的项目），要在接口加一项，再到四至六个 hook 里各写同样的三行；漏了某一种页 TypeScript 不报（可选成员），那一页静默地没有这个操作。下一次改“谁可以读归档列表”，要改两层共七处，漏一处的结果是 key 在而读被吞掉（列表一直空着）或反过来。
- **建议**：抽一个 `useListWrites(issues, workspaceSlug, wrap = identity)` 给出那五个写，六处展开它（迭代 / 模块传 `followProgress`）；把读的门收成一个纯函数（store 类型、角色 → 可读），`useIssueListMount` 与各 `fetchIssues` 共用；去掉文件级的 lint 豁免。现有的集成测试（`module-page-actions`、`add-existing-actions`、`global-dispatch`、`project-view-dispatch`）断言的是请求，重构时可以原样留着。工作量 中。
- **裁定核对**：`M6 specs/P6b-module-list.md` §2.2 把迭代页的 action hook 与偏好跟进改成“按域的一个 hook”，落成 `H/planning-page-domains.ts` 的一张表（它 `:14` 的注释写明共用的 hook 不按域分支），是同一方向的先例；没有裁定要求其余几页各写一份。

### S19-04 迭代与模块的路由层近乎逐行平行

- **位置**：`R/cycles/(detail)/{header.tsx,layout.tsx,[cycleId]/page.tsx}` 对 `R/modules/(detail)/{header.tsx,layout.tsx,[moduleId]/page.tsx}`；`R/cycles/(list)/*` 对 `R/modules/(list)/*`；`R/archives/cycles/*` 对 `R/archives/modules/*`；测试 `R/cycles/(detail)/header.test.tsx`（307 行）对 `R/modules/(detail)/header.test.tsx`（298 行）、两个 `page.test.tsx`（356 对 389 行）。
- **现状与证据**：把 cycle / module 的字样统一、去掉注释之后逐对 diff：详情页头 148 行里只差 11 行；详情布局 34 行一行不差；详情页 114 对 97 行，差 35 行（迭代多读一份列表或归档、多一个转移横幅与 `PeekOnEntry`，模块多读链接）；列表页头 59 行差 12 行；归档页 27 行差 4 行。合计约 350 行是成对的。再往下一层已经合了：`H/planning-page-domains.ts`、`usePlanningPageIssueActions(storeType)`、`usePlanningPageHeader`、`PlanningPageLayoutRoot`、`PlanningPageMobileHeader`、`usePlanningReads`。静态扫描只抓到测试里的 39 行（`clones.txt:80`），因为源码里名字不同。
- **代价**：下一次改详情页的页头或骨架（加一个按钮、换侧栏开关的样子、改“找不到”的界面），要改两个页头、两个页面、两份 300 行上下的测试；漏一边两页就分叉。这已经发生过一次：P7c 的 R9 修的就是“迭代页在窄屏藏起侧栏开关而模块页不藏”。
- **建议**：照 hooks 层的做法在路由层也放一行域的表（文字的键、图标、读哪个 store、快捷操作的组件、宿主、地址段、`localStorage` 的键），页头与详情布局各一个共用件，两个 `page.tsx` 只留各自不同的读。列表页（差 52 行）差别真实，可以不动。不要为此引入继承或更深的抽象。工作量 中。
- **裁定核对**：`M6 specs/P6b-module-list.md` §2.2（hooks 合并）、`P7c-palette-mobile.md` R9（分叉的实例）。迭代列表页头的搜索与筛选只给能写的人、模块的给所有人，是 `P5a-web-cycles.md:90` 与 `P6a-web-modules.md:115` 各自的规定，不是分叉，合并时要保留。

### S19-05 无效的子路径参数不落到“找不到”

- **位置**：`A/(all)/settings/profile/[profileTabId]/page.tsx:32-39`；`A/(all)/[workspaceSlug]/(projects)/profile/[userId]/[profileViewId]/page.tsx:21-22`。
- **现状与证据**：个人设置页把“没有当前用户”与“页签不在 `PROFILE_SETTINGS_TABS` 里”合成一个条件，两者都返回 `LogoSpinner`。个人主页的工作项页在 `parseProfileView` 认不出时返回 `null`。
- **触发条件与后果**：打开 `/settings/profile/activity`（Plane 的旧地址，或手误）：登录用户看到一个永不结束的转圈，没有回去的入口。打开 `/{slug}/profile/{id}/foo`：页头与页签都在，没有一个页签是选中的，正文空白。
- **建议**：页签无效时渲染 `not-found.tsx` 的内容，或重定向到 `general` / `assigned`；“用户还没到”的等待单独一个分支。工作量 小。
- **裁定核对**：`M1-design.md` §3.12、§4.2 只说旧地址的重定向删去、站内的地址都要落到页面上（`navigation.test.ts` 守着），没有说无效参数该怎么显示。

### S19-06 路由层的拷贝与死分支

- **位置与现状**（同一类，合并）：
  - 13 个 42 行的设置页头只差组件名与一个键：`ST/(workspace)/{header,members/header,webhooks/header,webhooks/[webhookId]/header}.tsx` 与 `ST/projects/[projectId]/{header,automations/header,features/cycles/header,features/intake/header,features/modules/header,features/views/header,labels/header,members/header,states/header}.tsx`，共 546 行；其中 webhooks 的两份除名字外完全相同。
  - 4 个功能开关页只差一个键：`ST/projects/[projectId]/features/{cycles,modules,intake,views}/page.tsx`（71、71、71、69 行）。
  - `…/projects/(list)/{layout,page}.tsx` 与 `…/projects/(detail)/archives/{layout,page}.tsx` 两对相同（layout 只差一行 import 的位置）。
  - “TABBED 导航的一行”在 `…/browse/[workItem]/header.tsx:43-65` 与 `R/layout.tsx:38-57` 各一份；前者 `:57` 给 `TabNavigationRoot` 的项目取自 store 里的工作项而不是传进来的、已经证实的 `projectId`，工作项被撤回重读的那一刻得到的是 `""`。
  - 提前返回之后的死分支：`ST/(workspace)/members/page.tsx:88-90`、`ST/projects/[projectId]/automations/page.tsx:49` 的 `opacity-60`。
  - `…/profile/[userId]/layout.tsx:40`：`isSmallerScreen = windowSize[0] >= 768`，名字与含义相反。
  - `ST/(workspace)/layout.tsx:33`：`isAuthorized: boolean | string`。
  - `ST/projects/layout.tsx:20-27`：重定向的目标取 `joinedProjectIds`，它按 router store 的工作区算（`C/store/project/project.store.ts:201-203`），而地址用的是路由的 `workspaceSlug`。现在没有站内链接到 `/{slug}/settings/projects`，只有整页加载能到，所以不触发；一旦加了跨工作区的站内链接，会跳到“另一个工作区的第一个项目”而显示找不到。
  - `…/(projects)/extended-project-sidebar.tsx:46`：名字按小写比，标识符按原样比，输入 `web` 搜不到标识符 `WEB`。
  - `…/(projects)/extended-sidebar-wrapper.tsx:43` 把 `excludedElementId` 当作自己的 `id`，与开关按钮（`C/components/workspace/sidebar/projects-list.tsx:213`）同一个 id，页面上有两个。
  - 已归档工作项的详情页，页头（`R/archives/issues/(detail)/header.tsx:41-45`）与正文（`[archivedIssueId]/page.tsx:45-48`）各读一遍同一个工作项。
- **代价**：加一个设置页要拷一份页头；改页头的样子要改 13 处。其余各是一处小的误导。
- **建议**：一个 `SettingsBreadcrumbHeader({ scope, settingKey })` 与一个 `FeatureTogglePage({ feature })`；其余逐处改。工作量 小。
- **裁定核对**：无相关裁定。页面里没有经过 `t()` 的英文（`not-found.tsx`、`error/prod.tsx`、`drafts/page.tsx:14`、`R/archives/header.tsx:36-44,76,94`、`…/work-item-header.tsx:51` 等）已由 `M8-open-release/handoffs/M1-closeout.md:69` 登记，不重复报。

### S19-07 `core/hooks/store` 的 39 个文件

- **位置**：`H/store/` 下全部；具体见下。
- **现状与证据**：每个文件是“取 `StoreContext`、返回它的一个成员”的四行。38 个 hook 与出口文件（第 39 个是测试替身 `fake-store-hooks.ts`）里有 33 个带 `if (context === undefined) throw new Error("useX must be used within StoreProvider")`（没有的 5 个是两个出口文件与 `use-work-item-filter-instance.ts`、`user/user-api-tokens.ts`、`user/use-api-calls.ts`）；`C/lib/store-context.tsx:66` 是 `createContext<RootStore>(rootStore)`，默认值就是模块级的 store，这个条件永不成立，报错的话也不是真的：没有 Provider 时 hook 照样返回，返回的是模块加载那一刻的 store，换过会话之后它是一个已经退役的 store。`use-calendar-view.ts:15`、`use-kanban-view.ts:15` 的信息抄成了 `useLabel`。`user/` 下四个文件叫 `user-user.ts`、`user-user-profile.ts`、`user-permissions.ts`、`user-api-tokens.ts`（`use-` 写成了 `user-`）。
- **这些文件有没有价值**：有，不建议合并。它们把返回值收窄成接口类型（`IThemeStore` 等），更要紧的是测试的替身就挂在这些模块路径上：`H/store/fake-store-hooks.ts` 被 18 个测试文件按路径 `vi.mock`，各页面的测试也按路径逐个替换。合成一个 `useStore()` 会让这些替身全部失效，换来的只是少三十几个文件。
- **代价**：样板里的守卫与信息会让读的人以为“Provider 之外用会报错”，实际是悄悄拿到旧 store。
- **建议**：删掉 33 处守卫（或把 `StoreContext` 的默认值改成 `undefined` 让守卫成真，后者要动测试里十几处对 `store-context` 的替身）；改正两处名字与四个文件名。工作量 小。
- **裁定核对**：无相关裁定。

### S19-08 hooks 的零碎

- **位置与现状**（同一类，合并）：
  - 没有读者的分支：`H/use-peek-overview-outside-click.tsx:45-54` 与 `H/use-extended-sidebar-overview-outside-click.tsx:34-41` 处理 `data-delay-outside-click`，全仓库没有一个元素带这个属性，只有 `use-peek-overview-outside-click.test.tsx` 自己造了一个；两个 hook 的其余三十来行也是同一段。
  - `H/use-intersection-observer.ts:36-39` 的注释说“把 callback 放进依赖会死循环”，依赖数组里就有 `callback`。
  - `H/use-refusal-toast.ts:18-34`、`H/use-copy-link.ts:18-58` 每次渲染返回新的函数，拿它们做依赖的回调与 effect 因此每次渲染都重算：`H/use-local-issue-filter-update.ts:41`、`H/use-issue-list-refresh.tsx:21-40,74`、`C/components/inbox/sidebar/list.tsx:81-88`（每次渲染重建一个 `IntersectionObserver`）；`H/use-page-preferences-follow.ts:22-24` 为此专门用 ref 绕开。同一文件里的 `useJoinRefusalWarning` 用了 `useCallback`。
  - `H/store/use-issues.ts:83-126` 用 lodash 的 `merge` 拼返回值：对类的实例是按引用放进去，对普通对象却是深拷贝，所以 `use-issues.test.ts` 只能用 `toEqual`；换成展开运算符即可。
  - `H/store/use-page-issue-filters.ts:31-48` 的 `switch` 没有 `never` 的兜底，`use-issues.ts:128` 与 `use-issues-actions.tsx:99` 有。
  - `H/work-item-filters/use-work-item-filters-config.tsx:74-366`：一个 257 行的函数，14 段 `useMemo`；成员头像的渲染三份相同（`:210-217`、`:231-238`、`:252-259`）；`:339` 的 `projects !== undefined` 恒真；`:118-138` 的四段 `useMemo` 以 id 数组为依赖、读的却是 store 里的实体，今天不出错只因为各 store 每次整表替换、id 数组随之换身份，这是一条没写下来的约定。
  - `H/editor/use-editor-mention.tsx:57-60`：每次（300ms 防抖后的）查询都重读工作区成员与项目成员两张全表，再在本地 `includes`；`:52` 的 `15`、`20` 是角色的字面量。
  - `H/use-reload-confirmation.tsx:11,52`：两个 TODO，其中“后退 / 前进不确认”意味着保存失败时按后退不提示。
  - `H/use-issue-list-mount.ts:1`、`H/use-issues-actions.tsx:1-3`：import 落在许可证头之上；`use-issues-actions.tsx` 没有 JSX 却是 `.tsx`。
- **代价**：各是一处小的误导或一点多余的工作；`use-work-item-filters-config` 的那条约定若被打破（某个 store 改成就地更新，或给取 id 的方法加上结构相等），筛选项的名字不再随改名刷新，没有测试会红。
- **建议**：逐处改；`useRefusalToast`、`useCopy` 加 `useCallback` 之前先看 S19-09 的第三点。工作量 小。
- **裁定核对**：两份 `useLocalStorage`（`H/use-local-storage.tsx` 与 `@nerve/hooks`）已由 `M8-open-release/handoffs/M6-closeout.md` 的 M6-M8-11 登记，不重复报。其余无相关裁定。

### S19-09 测试的归属、重复与形状

- **位置**：`H/use-issue-layout-store.test.tsx:127-315`；`H/use-issue-list-mount.test.ts:40-66`、`H/use-issue-list-mount.integration.test.tsx:78-96`、`H/use-issue-layout-store.test.tsx:231-252`；`H/store/use-issues.test.ts`；`H/use-refusal-toast.test.ts` 等 10 个文件；`R/archives/{cycles,modules}/page.test.tsx`。
- **现状与证据**：
  1. `use-issues-actions.tsx` 没有同名的测试。它的用例在 `use-issue-layout-store.test.tsx`（文件名说的是 `useIssueStoreType`，315 行里约 190 行在测 action）、`global-dispatch.test.tsx`、`project-view-dispatch.test.tsx`、`use-project-view-issue-actions.test.tsx`、`module-page-actions.integration.test.tsx`、`add-existing-actions.integration.test.tsx`、`cycle-*-follow.integration.test.tsx`。
  2. “访客不取归档与个人主页的列表、不认识的项目不取”在三个文件各断言一遍（上列三处），对应 S19-03 里写了两层的那道门。
  3. 10 个测试把被测的 hook 当普通函数直接调用（文件里自己写着 “runs as a plain function”），前提是被测 hook 不调任何真的 React hook。给 `useRefusalToast` 加一个 `useCallback` 就会让 `use-refusal-toast.test.ts` 整个红掉，这是测到了实现的形状。
  4. `use-issues.test.ts` 把 `react` 整个替换成 `{ useContext }`，store 的替身里没有 `projectViewIssues`、`globalIssues`，这两种的选择没有被测到；`use-group-dragndrop.test.tsx:38-49` 手写了一份 `useIssues` 的替身，不认识的类型回落到项目（与真的“抛错”相反）。
  5. 归档页的测试只断言“不是成员 / 项目已归档时不发读”（`R/archives/modules/page.test.tsx` 的 `reads nothing of the archive for $who`），不断言那时页面显示什么；直达归档页时标签与成员的读没有用例（S19-01 因此没有被发现）。
  6. 个别用例名是驼峰的标识符（`use-issue-list-refresh.test.tsx:137`、`use-issue-search.test.tsx:54`），其余是句子。
- **代价**：要找 `useIssuesActions` 某一种页的用例得全文搜；改那道门要动三个测试文件；第 3 点让一类无害的重构变成测试失败。
- **建议**：把 `use-issue-layout-store.test.tsx` 里测 action 的段移到 `use-issues-actions.test.tsx`；门的三处断言留请求层的一处（集成）与纯函数的一处；把 hook 当普通函数调的测试改为经一个最小的探针组件渲染（文件里已有的 `Probe` 写法）；补 S19-01 的三条用例。工作量 中。
- **裁定核对**：无相关裁定。`vi.mock` 的总量与写法归 S34。

## 4. 架构与 SOLID

**职责划分是清楚的。** 路由文件只做三件事：把路由参数交给组件、挂页面级的宿主（`CycleActionsHost`、`ModuleActionsHost`、`ViewActionsHost`、各页的 state provider）、给布局一个 key。读数的门（谁读、读什么）在页面里按路由参数写，不经 router store；`use-route-workspace.ts` 与两条关键词规则把这一点守住了。hooks 分成四类且互不混：取 store 的薄包装（`store/`）、一次读的唯一定义（`use-*-fetch`、`use-*-read`，同一个 SWR key 全应用只写一处）、写之后的跟进（`use-*-follow`，都经 `followInSession` 与 `useDetailScope`）、纯的界面行为。

**值得保留的做法：**
- `useSessionSWR` 的窄选项：调用方只能传四个选项，焦点重读用一张封闭的名单加类型重载管住（`C/lib/use-session-swr.ts`）。
- 以 id 为 key 的布局加“宿主在 key 之内”：换工作区、项目、迭代、模块、视图都重挂，注释写明了为什么，测试断言了重挂（S19-01 是唯一漏掉的一处）。
- `H/planning-page-domains.ts`：两个域的差别收成一张表，共用的 hook 不分支，加第三个域时 `Record<PlanningPageStoreType, …>` 会在漏填时报红。
- `…/browse/[workItem]/layout.tsx` 的“每次进入是一次自己的读”：不用 SWR 留下的旧答案，答到之前不挂任何可交互的东西。
- `A/routes/navigation.test.ts`：从真的路由表与源码里的地址字面量反查，站内的每个地址都要落到页面上，顶层的静态段要在后端的保留字表里。

**问题在三处**（除 S19-01、03、04 之外，都交给横切）：
- store 类型的分派点有五处（`use-issues.ts:81`、`use-page-issue-filters.ts:31`、`use-issues-actions.tsx:78`、`use-issue-layout-store.ts:19-35`、`use-issue-list-mount.ts:26-62`），其中两处有 `never` 的守卫。加一种列表页要动这五处再加一个 action hook。
- 权限身份是手工抄的：`root.permissionReads.identity(workspaceID, [projectId], member?)` 在全应用有 43 处，本片 8 处（四个路由文件、四个 hook）。每个按权限启用的读都要记得把它放进 key，第三个参数在各处取值不一，没有一个地方说明该传什么。路由文件为此要写 `root.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(…)` 这样四层的链。
- 整个应用只有 `root.tsx:115` 一个 `ErrorBoundary`：任何一个组件渲染时抛错，连同 `AppProvider` 一起换成错误页。`api-docs/page.tsx:47` 是有意用它，其余是被动的。
- `H/use-profile-image.ts:75-103` 每个头像自己挂三个全局监听与一个定时器；读已经合并（测试证了），监听没有。一页几百个头像时值得看一眼，现在不是问题。

**没有过度设计。** 接口都有不止一个实现或有测试替身的用处；没有只转发的层（`R/issues/(list)/header.tsx` 的 11 行是例外，可以直接用 `IssuesHeader`）。

## 5. 测试

**有价值的**（多数）：两种写法并存。一种是“真 store、真 SWR、假的 HTTP（`FakeNerve`）”，在请求这一层断言：`module-page-actions.integration`、`use-issue-list-mount.integration`、`use-issue-list-refresh`、`use-editor-assets`、`use-profile-image`、`use-invitation-preview`、`R/views/(detail)/[viewId]/page.test.tsx`、`workspace-views` 的几份。它们把会话切换、迟到的回答、权限丢了又回来、StrictMode 的重放都当作用例，重构 hook 的内部不会让它们红，是这一片最好的资产。另一种是“替换 store hook 的模块、留真的权限与项目 store”，按角色断言页面显示什么：`admin-pages`、`states-labels`、两个归档页、迭代与模块的页面。它们便宜，覆盖了每页的权限矩阵与“找不到 / 读失败 / 重试”三种状态，代价是和“页面 import 了哪几个 store hook”绑在一起（`sidebar.test.tsx` 有 14 行 `vi.mock` 指向同一个替身模块，页面多 import 一个 hook 就会悄悄用到真的）。

**脆、重复或看不懂的**：见 S19-09。另外迭代与模块的页面、页头测试成对平行（S19-04）；`states-labels.test.tsx` 与 `admin-pages.test.tsx` 对整页的文字做全等断言，页面多一个字就红，但写得短，可以接受。

**关键路径上缺的**：直达或刷新项目归档页时的读与三种状态（S19-01）；窄视口下工作项详情页的侧栏（S19-02）；无效的 `profileTabId`、`profileViewId`（S19-05）；`use-work-item-filters-config.tsx` 除迭代、模块之外的 12 种筛选在本片没有测试（可能在 S24 的组件测试里，没有去核）。

## 6. 核过、没有问题的

- **弹窗随路由的归属**：`…/[workspaceSlug]/layout.tsx:21` 以 slug 为 key；`R/layout.tsx:37` 以项目为 key；迭代、模块、视图的详情布局以各自的 id 为 key，宿主在 key 之内；`C/components/modals/project-level.tsx:35-42` 在卸载时关掉 command palette store 里的三个开关；`ProjectsAppPowerKProvider` 在路由身份变化时收起面板。除 S19-01 的三个归档布局外没有漏的。
- **会话切换**：每个会话一个 `RootStore`，SWR 的 key 带 `loginId`；`IssueRouteVisit`、`ViewVisit`、`DefaultViewVisit`、`SavedViewVisit` 以 `loginId` 为 key；写之后的跟进都经 `followInSession`。
- **`use-issues-actions.tsx` 关掉依赖检查之后有没有旧闭包**：没有。store 的方法都是箭头属性（`base-issues.store.ts:70-159`、各 `issue.store.ts`），`issues.fetchIssues` 的身份随实例变；会话切换时 `AuthenticationWrapper` 也会重挂子树。
- **`use-work-item-filters-config.tsx` 的 `useMemo` 会不会留旧值**：现在不会。`getProjectLabelIds`、`getProjectStateIds`、`getProjectMemberIds` 都从整表替换的副本算出，任何一项变化都给出新数组（见 S19-08 的那条约定）。
- **`useIntersectionObserver` 会不会循环加载**：不会。三个列表的调用方在翻页中把元素置空，回调是 `useCallback` 的；收集箱那一处每次渲染重建观察者，有 `reading` 的 ref 挡着。
- **一页多个头像会不会各读一遍成员表**：不会，`use-profile-image.test.tsx:104` 用真的 SWR 证了合并与只刷新一次。
- **静态路由与工作区地址的冲突**（`api-docs`、`sign-up` 等）：`navigation.test.ts:201-210` 要求每个顶层静态段都在后端的保留字表里。
- **迭代列表页头的搜索与筛选只给能写的人**：是 `M6 specs/P5a-web-cycles.md:90` 写的。
- **访客打开归档列表是空白**：`M4-design.md:1490` 与 `e2e/stories/issue/i15-archive-issue.spec.ts:504` 定的。
- **`api-docs` 直接用 `fetch`、失败时抛给错误边界**：`M8 specs` P3b §2.9。时区与邀请预览不带会话的 key：两个接口是公开的（M2 设计 5.3、M3 设计 7.1）。
- **`/{slug}/projects/{id}/issues/{issueId}` 的旧地址页**在读的函数里 `navigate`：有 `useDetailScope` 的检查挡住过期的那一次，且它在项目布局之内。
- **`useIssues` 的 `merge`**：对 store 实例是按引用，不拷贝（S19-08 只建议换掉）。
- **`toSorted`（`H/use-intake-counts.ts:37`）**：ES2023，没有 polyfill；浏览器的下限归 S18 判断，这里不展开。

## 7. 复核

复核者没有看审查过程，只看了第 3 节各条的位置，从代码重新推了一遍，再对照审查者的说法。“重要”一条逐条核；“一般”五条都核了（S19-02、S19-05 是缺陷，S19-03、S19-04、S19-09 照它说的场景把要动的地方数了一遍）；“轻微”三条按规矩不核，只顺手对了几个数。前端按准则不能新增测试文件，所以三条缺陷都是读代码推出来的，没有一条是我跑出来的。跑过的只有：两份已有的测试（`core/hooks/use-refusal-toast.test.ts` 4 过，`core/components/issues/issue-layouts/roots/archive-page.test.tsx` 9 过）、对迭代 / 模块两组路由文件的 `diff` 计数、几处 `grep` 计数。要 Docker 的 e2e 没有跑，只读了它们断言的内容。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S19-01 | 成立 | 重要 | 读 | 见下面“S19-01”。读的缺失属实，且有一份 CI 里在跑的 e2e 把它当作现状写死；后果比它写的重一处（按标签 / 负责人 / 创建者分组时整行不画，见“补充发现”），轻三处（筛选少的是三种不是五种；“已归档项目照常列出”只在少见的会话状态下成立；没有 key 那一点单看是轻微） |
| S19-02 | 成立 | 一般 | 读 | 见下面“S19-02” |
| S19-03 | 成立 | 一般 | 读（数过） | 见下面“S19-03” |
| S19-04 | 成立 | 一般 | 跑（`diff` 计数） | 见下面“S19-04” |
| S19-05 | 成立 | 一般 | 读 | 见下面“S19-05”。触发只有手敲或过期的地址，在这一档的下沿 |
| S19-06 | 未核 | 轻微 | — | 轻微不核。顺手对过的两个数属实：`ST/` 下 `header.tsx` 正好 13 个、抽看的三个都是 42 行，webhooks 的两份只差组件名一行 |
| S19-07 | 未核 | 轻微 | — | 轻微不核。顺手对过的属实：`core/hooks/store` 里带 `context === undefined` 的文件 33 个；`core/lib/store-context.tsx:66` 的默认值是模块级的 `rootStore`；`use-calendar-view.ts:15`、`use-kanban-view.ts:15` 的信息是 `useLabel`；`user/` 下四个 `user-*.ts` |
| S19-08 | 未核 | 轻微 | — | 轻微不核。顺手对过的属实：`data-delay-outside-click` 在 `web/apps`、`web/packages` 的源码里只出现在那两个 hook；`use-refusal-toast.ts:18-34` 两个 hook 每次返回新函数，同文件的 `useJoinRefusalWarning` 用了 `useCallback` |
| S19-09 | 成立 | 一般 | 读（另跑了一份已有测试） | 见下面“S19-09” |

### S19-01

- **从代码重推**：`A/routes/core.ts:106-175` 是项目布局，`:177-208` 的四组归档路由与它平级，上面只有工作区一层。项目自己的读全在 `C/layouts/auth-layout/use-project-fetch.ts:64-71`，只有 `ProjectAuthWrapper` 调它。`grep` 全部调用方：会读项目标签的另外只有通知页预览、首页预览、三个下拉框打开时（`label-dropdown.tsx:77-80`、`label-select.tsx:34`、`issues/select/dropdown.tsx:42`）、关联读到别的项目时（`relation.store.ts:72-83`，只读“别的项目”）、列表按标签名排序时（`issue-list-catalog.ts:95,113-119`）；会读项目成员的另外只有成员下拉框打开时、关联、提及。归档页上属性是只读的，下拉框打不开。工作区一层读的是工作区成员、项目目录、工作区的状态（`use-workspace-fetch.ts:44-51`），所以状态、头像不受影响，受影响的正是标签与“项目成员”这两张表。
- **上游有没有挡**：没有。`getProjectLabels` 没读到是 `undefined`（`label.store.ts:124-127`），`getProjectMemberIds` 没读到是 `null`（`project-member.store.ts:106-108`）。行上 `labels.tsx:159-166` 以空表过滤，一两个标签时什么也不画；详情侧栏 `label-list-item.tsx:29,38` 同。筛选 `filters-hoc/project-level.tsx:63-64` → `use-work-item-filters-config.tsx:187,203,248`。
- **已有测试的旁证**：`e2e/stories/smoke/s2-web-app.spec.ts:141-150` 的 `archivedIssuesVisit` 对整页加载归档列表时的请求做全等断言：`APP`、`WORKSPACE`、`FAVORITES` 加一条归档列表，没有 `PROJECT`（`GET /projects/{project}`）与 `PROJECT_MEMBER`（`e2e/fixtures/mounts.ts:37-43`：偏好、标签、成员、状态）；注释写着 “core.ts mounts archives outside ProjectLayout”，只解释了为什么没有项目偏好。它在 CI 里是绿的，等于把“直达归档页不读标签与成员”当作现状写死了（我没有跑它，要 Docker）。修的时候这份名单要跟着改。`i15-archive-issue.spec.ts` 两处直达归档页（`:284`、`:441`）都没有断言标签，其中 `:412-417` 的那一条工作项带着标签。
- **对审查者的三处更正**：
  1. 归档列表上少的筛选是三种，不是五种：这一页给的筛选是 `web/packages/constants/src/issue/filter.ts:160-172` 的十种，里面没有 `mention_id`、`subscriber_id`；缺的是标签、负责人、创建者。
  2. “已归档的项目照常列出”只在 store 里还持有这个项目时成立（同一会话里先开过归档项目列表，或项目在页面开着时被归档）。整页加载时 `PROJECTS` 只取 `archived=false`，store 里没有它，角色是 `undefined`，三种归档页都是空白，落在“空白”那一类。站内也没有通到已归档项目的归档页的链接。少见。
  3. 三个归档布局没有 key，属实；但站内从 A 项目到 B 项目的归档入口都去 `archives/issues`（侧栏、项目菜单、命令面板），同一种“迭代 / 模块归档页”要在历史里跳两格才相邻。这一点单看是轻微。
- **裁定**：没有挡它的。`M4 specs/P11-web-detail-data.md` §2.10 的“未取目录的标签不显示”说的是没有 `projectId` 的场合（工作区的标签目录后来由 M7 补上）；`M4 specs/P13-web-filters-archives-profile.md:52` 写“项目与归档候选来自当前项目目录”，没有说冷页面可以没有目录；`archived-cycles/root.tsx:43` 的注释写“nerve's read of the project decided both (ProjectAuthWrapper)”，而这一页并不在它之下，是注释与结构不符。
- **级别**：维持“重要”。触发不是少见的时序：整页加载（刷新、书签、别人发来的已归档工作项的链接），或登录后没进过这个项目就从侧栏的项目菜单进归档；S2 自己就把直达归档页当成一次正常的访问。后果不坏数据、进过项目的任何一页之后自愈，本来在这一档的下沿；加上“补充发现”里按分组丢行的那一种，放在“重要”是稳的。

### S19-02

- **从代码重推**：`toggleIssueDetailSidebar` 在 `web/apps`、`web/packages` 的非测试代码里只有 `A/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page.tsx:63,66` 两处调用，没有按钮；effect 以该状态为依赖（`:72`），宽度小于 768 时任何一次“打开”都会被它再收起。`C/components/issues/issue-detail/root.tsx:126-129` 在收起时把 `fixed` 的侧栏推到屏幕外。详情正文里没有 `md:hidden` 的属性块可以代替。
- **补两点**：这是从 Plane 原样继承的（`plane/apps/web/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page.tsx:48-86` 同样只有这一个调用方；本工作区里没有 `plane/`，这一处是对主检出里那份只读的 Plane 源码做的一次 `grep`，没有改动任何东西，照实记下），与 M6 P7c 的 R9（主控裁定 H9，“不取照 Plane（同一缺陷）”）是同一类，那一次只修了迭代与模块页。触发不只是手机：13 寸笔记本上把浏览器贴成半屏（720 或 640 宽）打开整页详情也会遇到；桌面上点列表行开的是预览（`use-issue-peek-overview-redirection.tsx:47-55` 只对移动端 UA 才进整页），预览里有属性，所以桌面上有绕路。
- **级别**：维持“一般”。`v0-design.md`、README 没有承诺手机可用，M8 设计把“手机与桌面的层叠核对”排在 v0 之后（`M8-design.md:667`）。已归档详情页在 640 以下被侧栏盖住那一半，我也只是按类名读的，没有更多证据。

### S19-03

- **数过**：`createIssue`、`updateIssue`、`archiveIssue` 各有四份逐字相同的包装（项目、个人主页、工作区视图、项目视图）加迭代 / 模块带 `followProgress` 的一份；`removeIssue` 是五份相同（多归档的一份）加一份；`dropIssue` 三份相同加一份；`addIssuesToView` 两份逐字相同（`use-issues-actions.tsx:166-174`、`use-project-view-issue-actions.ts:84-92`）。实现确是六份（迭代与模块共用一份）。接口里十二个成员有八个可选（`use-issues-actions.tsx:31-64`），其中有的是有意不给（归档没有新建，工作区视图没有拖动），所以“漏写一种页 TypeScript 不报”属实，也正因为可选是有意的，编译器分不出“有意不给”与“忘了”。
- **“读的门”那一半，位置比它写的还多**：以“谁可以读归档列表”为例，要动的是 `use-issue-list-mount.ts:46-47`、`use-issues-actions.tsx:307`，再加它没有列的两处组件 `archived-issue-layout-root.tsx:43`、`archived-issues-header.tsx:54`，共四处，外加三份测试；“七处”是把六个 hook 各算一处加上 mount 的总数，单改某一种页用不到七处。
- **一处小更正**：`use-issues-actions.tsx:324-337` 的两个里只有 `removeIssue` 属于它说的“五个包装”，另一个是 `restoreIssue`（同一个样子，归档独有）。
- **级别**：维持“一般”。是约 150 行的局部重复，改法小，现有的集成测试断言的是请求，重构时可以原样留着；没有查到要求各写一份的裁定。

### S19-04

- **`diff` 计数**（统一 cycle / module 的字样，不去注释与许可证头；差的行两边都算）：详情页头 177 对 169 行，差 34 行，其中 23 行是文件头的说明，代码上只差 import 的次序、类名的次序与一处图标的包法；详情布局 46 对 47 行，差的 11 行全是注释；详情页 144 对 124 行，差 56 行；列表页头 75 对 78 行，差 21 行；归档页 39 对 39 行，差 6 行；归档布局 29 对 33 行，差 8 行。测试的行数与它写的一致（307 / 298、356 / 389）。它去掉注释之后的数我没有重做，量级相符。
- **代价数过**：“给详情页的页头加一个按钮”要动两个页头加两份页头测试，共四个文件；动骨架是两个布局（加两个页面）。它写的“两个页头、两个页面、两份测试”是改动同时碰到页头与页面时的上界，常见的一次是四个文件。
- **对“已经分叉过一次”的说明**：P7c R9 修的分叉是从 Plane 带来的（`M6 specs/P7c-palette-mobile.md:69,139`），不是 nerve 自己维护时漏改；不过它仍然说明平行的两份会走样，而且现在就有一处小的：迭代页头的面包屑图标包在 `Breadcrumbs.Icon` 里、`size-4`，模块页头不包、`size-3.5`（两个 `header.tsx` 的面包屑一段）。
- **级别**：维持“一般”。hooks 层已经合成一张表（`H/planning-page-domains.ts`），路由层照做的改法是现成的。

### S19-05

- **从代码重推**：`A/(all)/settings/profile/[profileTabId]/page.tsx:32-39` 把“没有当前用户”与“页签不在 `PROFILE_SETTINGS_TABS`（`general`、`security`、`preferences`、`api-tokens`、`api-calls`）里”合成一个条件，都返回 `LogoSpinner`；上面的 `settings/profile/layout.tsx` 只有 `AuthenticationWrapper`，没有别的挡。`…/profile/[userId]/[profileViewId]/page.tsx:21-22` 在 `parseProfileView` 认不出时返回 `null`，布局（`layout.tsx:43-58`）照画页头与页签。
- **触发比它写的窄**：站内的链接都是合法的页签（`/settings/profile/general` 与 `PROFILE_SETTINGS_TABS` 里的值，`navigation.test.ts` 守着），所以只有手敲或过期的地址能到；“Plane 的旧地址”对一个不做导入的新产品说服力有限。
- **级别**：维持“一般”，在下沿：条件少见，但结果是一个没有出口的永久转圈，是错的行为，不是清理项。

### S19-09

- **逐点对过**：`core/hooks` 下没有 `use-issues-actions.test.*`，调 `useIssuesActions` 的测试文件是八个（它写七个，是把两份 `cycle-*-follow` 算成一项）。写着 “plain function” 的测试文件正好十个。`use-refusal-toast.test.ts` 在 node 环境里直接调 `useRefusalToast()`（跑了：4 过，没有 React 渲染），给被测 hook 加任何一个真的 React hook 它就会在渲染之外被调用而抛错，这一点成立。归档页的 `reads nothing of the archive for $who`（`R/archives/modules/page.test.tsx:192-198`）只断言没有读。
- **一处说明**：“同一道门三处断言”的三处并不全是重复：`use-issue-list-mount.test.ts:40-66` 测的是 SWR 的 key 那一层，`use-issue-layout-store.test.tsx:231-252` 测的是 action 的 `fetchIssues` 那一层，第三处是集成。门写在两层（S19-03），两层各测一遍是合理的结果；先收 S19-03，这里自然只剩两处。
- **与 S19-01 的关系**：缺的不只是用例。S2 的 `archivedIssuesVisit` 把“直达归档页不读标签与成员”写成了期望，所以 S19-01 不但没被发现，还被守住了。
- **级别**：维持“一般”。

### 补充发现

**S19-10（重要，缺陷，把握中；与 S19-01 同一根因，归并时并入 S19-01，不另立）：直达归档列表且显示设置是按标签、负责人或创建者分组时，有值的工作项整行不画。**

- **位置**：`C/components/issues/issue-layouts/group-columns.tsx:272-291`（标签的列）、`:293-301,327-332`（成员的列）；`C/components/issues/issue-layouts/list/default.tsx:88-95,122-124`；`web/packages/constants/src/issue/filter.ts:177`；`C/store/issue/archived/filter.store.ts:87-120,152-170`。
- **现状与证据**：归档列表的显示设置里可以选分组（`filter.ts:177`：状态、优先级、标签、负责人、创建者、迭代、模块），设置存在 `localStorage`、刷新后还在（`filter.store.ts:87-104,163-165`；`archive-page.test.tsx` 的 “restores local archive filters” 证了读回）。列表只画 `getGroupByColumns` 给出的列（`default.tsx:122-124`，每一列取 `groups.get(group.id)`），nerve 答回来而没有对应列的组不画。项目一级的页上，标签的列是 `getProjectLabels(projectId) ?? []` 加 “None”（`group-columns.tsx:281-286`：只有工作区一级才把答回来的组 id 并进来），成员的列是 `getProjectMemberIds(projectId, false) ?? []`（`:299`）。迭代、模块的列会把答回来而目录里没有的 id 补上（`:187-191`），标签与成员的不会。
- **触发条件与后果**：在归档列表把分组设成“负责人”（或“标签”“创建者”），之后任何一次直达这一页（刷新、书签、登录后没进过这个项目就从侧栏进归档）：项目的标签与成员没有读（S19-01），按负责人分组只剩 “None” 一组，有负责人的已归档工作项全部不显示；按标签分组同理，只剩没有标签的；按创建者分组一列也没有，列表整个是空的，而页头的数字（`R/archives/header.tsx:61,92-102`，取 `pageTotal`）照常显示总数。看上去像是归档的工作项丢了；数据没有坏，进过项目的任何一页再回来就恢复。默认不分组时不触发。
- **没有跑**：前端不能新增测试文件，这条是读出来的。旁证是 `core/components/profile/profile-catalog.test.tsx:127-148`：它证了组以标签 id 为键从 nerve 答回来、工作区一级靠“把答回来的 id 并进列”才把目录里没有的标签那一组画出来（“—”），项目一级没有这一步。
- **建议**：随 S19-01 一起修（归档路由进到读项目目录的布局之下）即可消除触发；另外值得在 `labelColumns`、`memberColumns` 的项目一级也把答回来而目录里没有的组 id 补成一列（像 `planningColumns` 那样），这样别处将来漏读目录时是“组没有名字”而不是“行不见了”。后一半的代码在 S22 的范围里，请归并时一并看。工作量 小（在 S19-01 之外）。
- **裁定核对**：`group-columns.tsx:24-27` 的注释写“宿主负责目录的读与错误”，归档页这个宿主没有读；`M7 specs/P6b-web-workspace-views.md` §2.12 的“‘—’只剩真的不认识的 id”定的是个人页（工作区一级）。没有查到接受“项目一级丢行”的裁定。

除此之外，核的过程中没有撞见别的“重要”或“阻塞”缺陷。
