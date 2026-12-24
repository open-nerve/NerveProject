# S17 前端架构与 SOLID（横切）

被审的树：`6aa1afaa`（`web/` 与工作区的 HEAD 没有差别）。本记录只读代码，没有改任何文件。

下文 `W/` 指 `web/apps/web/`，`C/` 指 `web/apps/web/core/`，`R/` 指 `web/apps/web/app/(all)/[workspaceSlug]/(projects)/`，`P/` 指 `web/packages/`。数字凡没有另外说明的，都不含测试（`*.test.*`、`fake-*`、`*.fixture.*`、`*.typecheck.*`）。

## 1. 范围与读法

这一片没有文件清单，按主题看整个前端：手写源码 2017 个文件（应用 1502、包 515），源码之间的导入 9745 条。一个上下文读不完，实际的读法如下，没读的照实写。

- **读的记录**：S18–S31 十四份记录的第 2 节、第 3 节的表、第 4 节与第 7 节的复核表；S18、S19、S20 的第 3 节读了全文，另读了 S22-05、S22-06、S29-08 的全文，其余各条只读了表里的一句话与第 4 节的归纳。`hints2.md` 158 行全读。
- **全读的源码**（约 3300 行，工作项列表与写确认这一条线）：`C/lib/` 的 `reconciled.ts`、`paged-groups.ts`、`paged-groups.evidence.ts`、`paged-groups.replay.ts`、`in-session.ts`；`C/store/issue/` 的 `root.store.ts`、`issue.store.ts`、`issue-writes.ts`、`issue-write-confirm.ts`、`issue-verification.ts`、`permission-reads.ts`、`helpers/issue-list-binding.ts`、`helpers/issue-list-read.ts`、`helpers/issue-list-catalog.ts`、`helpers/base-issues.store.ts`、`issue-details/resource.ts`；`C/components/issues/issue-detail-widgets/use-detail-scope.ts`、`C/components/common/layout-error-boundary.tsx`、`W/app/layout.tsx`、`R/layout.tsx`。
- **读了相关段的**：`C/store/root.store.ts:44-140`、`C/store/user/permissions.store.ts:20-130`、七个附属 store 的写入段（`comment`、`link`、`relation`、`sub_issues`、`reaction`、`subscription`、`description-versions`，与 `workspace-draft/issue.store.ts`）、`C/hooks/store/use-issues.ts`、`use-page-issue-filters.ts`、`C/hooks/use-issues-actions.tsx:66-101`、`use-issue-list-mount.ts`、`use-issue-layout-store.ts`、`use-issue-list-refresh.tsx:1-80`、`C/components/issues/issue-detail/use-issue-operations.ts:1-45`、`issue-layouts/issue-layout-HOC.tsx`、`empty-states/index.tsx`、`W/app/root.tsx:95-122`、`W/app/error/prod.tsx`、`server/internal/modules/access/domain/rules.go:1-80`、`W/tsconfig.json`、`.oxlintrc.json`、`tools/keywords.json` 的规则名与说明。
- **用脚本量、没有逐行读**：其余全部前端源码。脚本在 `.superpowers/sdd/final-reviews-1224/tmp/S17/`（不进版本库，源码树没有落文件），先跑 `python3 deps.py <仓库根>`，再跑别的：
  - `deps.py`、`matrix.py`、`viol.py`、`tgt.py`、`libs.py`：从 `import … from`、`export … from`、`import()` 取导入，认 `@/`、相对路径与包内的 `@/`（`editor`、`shared-state`）；`import type`、`export type` 与全是 `type` 的花括号算“只导类型”（基线开着 `verbatimModuleSyntax`，这个区分可靠）。没解析出来的 157 条是图片的 `?url`、路由生成的 `+types` 与 `schema.gen`。
  - `cycles.py`：在文件图上求强连通分量，分“值导入”与“连类型一起算”两种。
  - `props.py`（`observer` 与 Props 的大小）、`switches.py`（`switch` 的收尾方式）、`pairs.py`（把 cycle / module 归一之后逐对比行）、`sim.py`（指定两份文件的相同行数）。这几个是正则加行比对，数字是近似，量级可靠。
- **没读的**：除上面列的之外，前端的组件、hooks、其余 store、各个包的源码都没有逐行读；它们各自的问题以 S18–S31 的记录与复核为准，本片不重新判断。测试没有读，只按路径数了 `vi.mock`。
- **跑过的**：只有上面的脚本（只读）。没有跑项目的测试，没有起任何服务，没有在浏览器里看过页面。
- **静态扫描**：`findings.tsv` 取了前端的 `import/no-cycle`（30 个文件）、`complexity`、`max-lines`、`max-lines-per-function`。环的数与我量的不同，见 S17-02。

## 2. 结论

从横切看，前端的底子可以放心继续迭代：十个包之间单向无环，store 之间的值导入只有三条跨域的边，组件不碰传输层，“每个会话一代 store”“nerve 确认之后才落”“一个 store 的修改一个接一个发”在各区域贯彻得一致，Plane 的超大组件基本拆掉了（应用里超过 400 行的源码文件只剩 3 个）。十四个切片里反复出现的毛病归到三个根因上。第一，规则写在注释与 spec 里而没有守卫：分层与环（实测 17 个值导入的环、84 个文件，S17-02），四个扩展维度的分派（应用里 35 个 `switch` 只有 2 个带穷尽守卫，S17-01）。第二，同一个动作没有共同的骨架，各区域各写一遍：写的确认与跟进（store 一层 7 份、界面一层三套写法，S17-03），权限身份（43 处手抄，S17-04），客户端的授权判断（72 处角色列表，S17-05）。第三，协调机制里有两条规则的代价与收益不相称：不是 `Reconciled` 与队列，而是“待核验就不可见”与“每个计数自己的证据”（§4.2）。最要紧的仍然是各片已经报的 S20-01、S22-02、S23-02（同一条规则的三个面）；本片没有新增阻塞与重要，八条都是一般与轻微，价值在于给出统一的改法与先后（§4.6）。下一个版本开工之前，建议先做 §4.6 的前两项。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S17-01 | 一般 | SOLID | 高 | 列表种类、布局、工作项属性、命令四个扩展维度靠散落的 `switch` 与条件链展开，没有描述表；加一种列表 14 处、一种布局约 12 处、一个属性约 45 个文件，多数漏改不报红 |
| S17-02 | 一般 | 架构 | 高 | 前端没有可执行的分层规则与环检查：实测 17 个值导入的环（84 个文件，其中 13 个经桶文件自引），逆向的边散在 64 个文件 |
| S17-03 | 一般 | SOLID | 高 | “发出、等 nerve、核对还算不算数、落、跟进”没有共同的骨架：store 一层 7 份手写的核对与写模板，界面一层三套写法（`followInSession` 112 处、`useDetailScope` 44 处、`useDetailCommand` 8 处）外加 51 个各自的忙碌标记 |
| S17-04 | 一般 | 架构 | 高 | 页面认识 store 图的内部：权限身份 `permissionReads.identity(…)` 手抄 43 处、取工作区 id 的四层链 34 处；“这一代还活着”与权限水位挂在工作项根上，资产与工作区 store、三个组件经 `root.issue.*` 取 |
| S17-05 | 一般 | 架构 | 中 | 客户端的授权判断按角色散写：`allowPermissions([角色…])` 72 处、角色的数字字面量 10 个文件、四个 lib 判定，对面是服务端一张按动作命名的规则表；已有两处走偏 |
| S17-06 | 一般 | 架构 | 中 | 渲染期出错的隔离只有两层（根与列表布局）：别处任何一个组件渲染时抛错，连同侧栏与全部 Provider 一起换成整页的错误页 |
| S17-07 | 一般 | 架构 | 中 | 列表行的能力靠 props 一层层递：`displayProperties`、`quickActions`、`canEditProperties`、`updateIssue` 各出现在 20–26 个文件里，每种布局有 2–5 个只做转发的中间组件 |
| S17-08 | 轻微 | 清理 | 高 | 清理项合并：`RootStore` 的构造次序是隐性约束、hook 里 `new` store 的资源、lib 从 services 取类型、组件引布局 |

### S17-01 四个扩展维度没有描述表，分派点散落且多数没有穷尽守卫

- **位置**：
  - 列表种类：`web/packages/types/src/issues/issue.ts:14`（枚举）；`web/apps/web/core/hooks/store/use-issues.ts:81-128`、`web/apps/web/core/hooks/use-issues-actions.tsx:69-101`（这两处有 `satisfies never`）；`web/apps/web/core/hooks/store/use-page-issue-filters.ts:31-48`（没有 `default`）；`web/apps/web/core/hooks/use-issue-layout-store.ts:14-37`、`web/apps/web/core/hooks/use-issue-list-mount.ts:26-62`（条件链）；`web/apps/web/core/components/issues/issue-layouts/empty-states/index.tsx:23-40`（`default: return null`）；`web/packages/constants/src/issue/filter.ts:237-245`（`Partial<Record>`）。
  - 布局：`C/components/issues/issue-layouts/roots/project-layout-root.tsx:34-44`、`project-view-layout-root.tsx:26-36`、`planning-page-layout-root.tsx:35-45`、`issue-layout-HOC.tsx:25-35`、`layout-icon.tsx:21-31`（五处都以 `default` 静默收尾）；`C/lib/issue-filters.ts:290-295`（按字符串比布局）；`C/components/issues/filters.tsx:35-38`。
  - 属性：`C/components/issues/issue-detail/issue-activity/activity/activity-list.tsx:52`（17 个 `case`，`default` 静默）及 S22-06、S23-06、S23-07 列的位置。
  - 命令：S29-08 列的位置。
  - 让漏改不报红的开关：`web/apps/web/tsconfig.json:14`（`noImplicitReturns: false`，基线 `P/typescript-config/base.json` 是 `true`）。
- **现状与证据**：
  - 逐个维度数过，明细在 §4.5：加一种列表要动 14 处，漏改时编译不过的只有 4 处；加一种布局约 12 处，2 处有守卫；加一个可显示、可改、可筛、可排的工作项属性，以 `start_date` 实数是 45 个文件（62 个文件出现这个词，去掉迭代、模块自己的同名字段与 `dist`）；加一个带子页的命令 8–9 处，2 处有守卫（S29-08）。作对照：加一个工作区设置页 6 处，其中图标表是写全的 `Record`、路由有 `navigation.test.ts`、文案有 `check:sync`，三处都会报红，这是做得好的一例。
  - `switches.py`：应用（`core/` 与 `app/`）的源码里一共 35 个 `switch`，带 `never` 兜底的 2 个，`default` 静默返回 `null`、`undefined` 或 `break` 的 11 个，没有 `default` 的 14 个，其余 8 个。应用关掉了 `noImplicitReturns`，所以没有 `default` 的那 14 个在枚举多一个成员时静默返回 `undefined`（`use-page-issue-filters.ts:31-48` 的返回类型本来就含 `undefined`）。
  - 同一种做法在局部已经证明走得通：`C/hooks/planning-page-domains.ts`（两个域一张表，`Record<PlanningPageStoreType, …>`，共用的 hook 不分支）、`C/components/issues/issue-layouts/planning-page-layouts.ts`、`P/constants/src/issue/layout.ts:19-40`、`C/components/settings/workspace/sidebar/item-icon.tsx:13`。没有跟上的是项目页、视图页、个人页、归档页与属性。
  - 这类缺口已经出过事：`docs/v0/M8-open-release/handoffs/M6-closeout.md` 的 M6-M8-14（分组词 `target_date` 在类型里有、在列的表里没有，渲染时抛 `TypeError`）与 M6/P7c 的 R9（迭代页与模块页的页头分叉）都是“并行的表漏了一项”；S22-03、S22-04、S24-06 是本次审查里的同类。
- **代价**：下一次加一种列表（比如“我关注的”）、一种布局（Plane 有甘特图）、一个属性（比如预估值）时，要按上面的数去找分派点，其中多数漏改时不报红，后果是页面的某一块空白、偏好被静默丢掉或按“项目页”的规则取数；每一处单独看都小，合起来是每个新功能都要靠评审把十几处对齐。
- **建议**：一个维度一张写全的描述表，别的地方从表推出，分三步，各自独立。
  1. 小（一小时内）：应用打开 `noImplicitReturns`，把 11 个静默的 `default` 与 14 个没有 `default` 的 `switch` 里对着自己的枚举的那些改成 `satisfies never`。对着接口给的值的（存下的 `layout`、`group_by` 是字符串）保留兜底：M8 设计 §14 与 P5 spec §2.13 裁定过“表外的值不让版式抛错”，这一步不动它。
  2. 中：列表页一张 `Record<页面的 store 类型, 描述>`（路由参数、scope、筛选 store、写的包装、支持的布局与各自的组件、空状态、能否拖放），`use-issues`、`use-issues-actions`、`use-page-issue-filters`、`use-issue-list-mount`、`use-issue-layout-store`、空状态、`ISSUE_STORE_TO_FILTERS_MAP` 从它取。S19-03 的六份 action hook、S20-08 的三件套与 S22-05 的 12 个薄根都可以收进这张表。
  3. 中到大：属性一张表（显示名、图标、表格列、卡片上的渲染、面板里的编辑控件、动态行的渲染），先收 S22-06 的显示一半，再收 S23-06 的面板；命令照 S29-08 把页并进命令。
- **裁定核对**：`docs/v0/M6-cycles-modules/specs/P6b-module-list.md` §2.2 把迭代与模块合成“按域的一张表”，是同方向的先例；`docs/v0/M8-open-release/M8-design.md` §14 与 `specs/P5-correctness.md` §2.13 定的是表外的值不抛错，与编译期的穷尽不冲突；总体设计 §6.1、§6.3 的“不要过度设计”我核对过：四个维度今天分别有 7 种、4 种、十几个、几十个成员，不是为假想的将来建表。没有“保持各写一份”的裁定。本条是 S19-03、S20-08、S22-05、S22-06、S23-07、S29-08 的共同根因，不是新的症状；那几条的位置与数字以各片为准。

### S17-02 前端没有可执行的分层规则与环检查

- **位置**：
  - 没有守卫：`.oxlintrc.json:3`（启用了 `import` 插件，规则里没有 `import/no-cycle`，也没有按目录的方向限制；现有的两段 `overrides` 只管 `swr` 与非空断言）；`tools/keywords.json` 的 93 条规则里没有一条管分层。
  - 环（值导入）：`web/apps/web/core/lib/store-context.tsx:14` → `web/apps/web/core/store/root.store.ts:19` → `web/apps/web/core/store/command-palette.store.ts:14`；桶文件自引的例子 `web/apps/web/core/components/project-states/root.tsx:11`、`C/components/labels/project-setting-label-list.tsx:21`、`C/components/issues/issue-detail/issue-activity/activity/actions/assignee.tsx:13`（同目录另 17 个文件同形）、`C/components/issues/issue-layouts/filters/header/filters/assignee.tsx:15`、`C/components/issues/issue-layouts/quick-add/form/root.tsx:19-25`、`C/components/issues/issue-detail/label/root.tsx:18`、`C/components/automation/auto-archive-automation.tsx:18`、`C/components/issues/issue-detail/issue-activity/filter-root.tsx:11`；包里 `web/packages/editor/src/components/editors/editor-wrapper.tsx:9`、`P/editor/src/components/menus/bubble-menu/root.tsx:27`、`P/editor/src/components/links/link-view.tsx:11`、`P/editor/src/extensions/extensions.ts:33`、`P/editor/src/extensions/table/table/table.ts:36`、`P/utils/src/rich-filters/operations/transformation/core.ts:14`。
  - 逆向的边：`C/store/power-k.store.ts:9-11`（store → components）；`C/hooks/use-group-dragndrop.ts:11-14`、`C/hooks/use-planning-options.ts:2` 与另外 7 个 hook 的 `use-detail-scope` 导入（hooks → components）；`C/lib/wrappers/authentication-wrapper.tsx:13-18`、`C/lib/use-landing.ts:10-12`、`C/lib/form-refusal.ts:8`（lib → hooks、components）；`C/components/issues/issue-modal/create-command.tsx:22`（components → services）；`R/browse/[workItem]/layout.tsx:18`（app → store）。
- **现状与证据**：
  - 应用各层之间值导入的实数（“导入条数 / 发出导入的文件数”，`matrix.py`）：

    | 从 \ 到 | app | layouts | components | hooks | store | services | lib | 包 |
    |---|---|---|---|---|---|---|---|---|
    | app（131 个文件） | 48/40 | 7/7 | 374/107 | 149/67 | **2/2** | · | 44/29 | 240 |
    | layouts（5） | · | 2/2 | 7/2 | 17/3 | · | · | 4/2 | 6 |
    | components（1033） | · | 3/3 | 1779/717 | 1101/539 | **36/36** | **4/4** | 322/210 | 2032 |
    | hooks（116） | · | · | **19/15** | 122/54 | 8/8 | 2/2 | 87/75 | 46 |
    | store（122） | · | · | **1/1** | · | 165/72 | 39/24 | 131/73 | 32 |
    | services（38） | · | · | · | · | · | 1/1 | 40/37 | 0 |
    | lib（48） | · | · | **4/2** | **10/5** | **1/1** | · | 33/19 | 11 |

    主干是对的：页面 → 组件 → hooks → store → services → lib，没有 store → hooks、services → 任何上层的边。加粗的是与各文件自述的规矩不合的边，共 64 个文件：components → store 的 36 个文件取的是住在 store 目录里的 13 个模块的函数、常量与错误类（`issue/intake/status.ts` 8 个使用方、`notification/filters.ts` 7、`issue/intake/filters.ts` 5、`issue/workspace/page-id.ts` 4 等），只有 `issue/issue-details/modals.ts` 的 `IssueDetailModals` 一处是类，没有一处是在取 store 的实例；hooks → components 的 15 个文件里 9 个是为了 `use-detail-scope` 与 `directory-read`（S23-08）；lib 的 6 个文件是三个包装层、`store-context` 与两个带 hook 的文件（S18-04）。
  - 包之间（`libs.py`）是严格的下三角：`api-client` ← `types` ← `constants` ← `utils` ← `shared-state`、`propel` ← `ui` ← `editor`，没有一条向上的边，与 S31 的结论一致。
  - store 之间的值导入跨域的只有 `asset → issue` 2 条、`issue → views` 1 条；兄弟之间实际的依赖走 `rootStore.*`，按正则数，工作项域读 9 个兄弟约 63 处，资产域读工作项根 26 处（其中 18 处是为了“代”与权限水位，见 S17-04）。
  - 环（`cycles.py`，只算值导入）：17 个强连通分量、84 个文件。应用 11 个、65 个文件（19、16、9、4、3、3、3、2、2、2、2），包 6 个、19 个文件（`editor` 5 个、`utils` 1 个）。17 个里 13 个是“文件从自己所在目录的桶文件取兄弟，桶文件又转出它”；另 4 个是 `store-context` 那一条、`sub-issues/issues-list` 的三个文件、`views` 的两个文件（S25-06）、`utils` 的两个文件。连只导类型的边一起算是 29 个分量、302 个文件，其中 84 个 store 文件经 `import type { RootStore }` 连成一个，这不是运行期的环，不算问题。
  - 开工时的扫描报的是 30 个文件：那一次跑的 `import/no-cycle` 只认出了经相对路径（`./`、`../`）成的环，经 `@/` 别名的没有解析。我量到的另外 54 个文件（11 个分量）全是经别名成环的，两边加起来正好 84。
- **代价**：下一次有人在 store 里用一个 lib 的工具、在 hook 里复用组件目录里的工具、或在桶文件里加一个模块顶层就求值的导出时，没有任何东西告诉他这条边成了环；ESM 的环在“被导入的名字只在函数体里用”时能跑，一旦有一处在模块求值期用到（顶层的 `observer(X)`、常量表里放组件），就在某一种入口先加载时得到 `undefined` 或暂时性死区的错，而且只在那一种加载次序下出现。五个切片各报了一段（S18-04、S23-07、S23-08、S25-06、S28-08、S30-10），说明它在每个区域都在长；总体设计 §0.2 对后端明文要求“没有循环依赖”并由 `archtest` 在 CI 里守着，前端既没有这句话，也没有对应的检查。
- **建议**：先立守卫，再清存量，各步都不改行为。
  1. 小：在 `.oxlintrc.json` 照现成的 `swr` 那一段的写法加四段 `no-restricted-imports`：`core/store/**` 不得导入 `@/components/*`、`@/hooks/*`；`core/hooks/**` 不得导入 `@/components/*`；`core/services/**` 不得导入 `@/store/*`、`@/hooks/*`、`@/components/*`；`core/lib/**` 不得导入 `@/store/*`、`@/hooks/*`、`@/components/*`，白名单是 `store-context.tsx`、`wrappers/*`、`use-landing.ts`、`form-refusal.ts`。今天违反的文件先列进例外，只降不升。
  2. 中：清 17 个环。13 个桶自引的改成从兄弟文件直接导入，是机械的；`store-context` 那一条照 S18 的线索让 `CommandPaletteStore` 从构造函数收它要读的 `powerK`；`power-k.store.ts` 要的注册表类型与类搬到 store 或 lib。清完之后把 `cycles.py` 的做法收成 `tools/` 下的一个检查进 CI（强连通分量为零），或开 `import/no-cycle` 并把 tsconfig 交给它、先确认它认得 `@/` 别名（开工时的扫描没有认出来）。
  3. 中：`use-detail-scope.ts`、`directory-read.tsx` 搬到 `core/hooks/`（42 个与 9 个使用方，测试里没有按路径 mock 它们）；13 个纯函数模块与 `services/issue/draft-input.ts` 搬到 `core/lib/`。
  - 不要搬 `C/lib/store-context.tsx` 与 `C/hooks/store/*`：测试里有 310 个文件按路径 mock 前者、270 个文件 752 处 mock 后者，搬一次要改六百个测试文件，收益抵不上；用白名单认它们。
- **裁定核对**：总体设计 §7.7“store 只经自己的 `RootStore` 找兄弟 store”“`store-context.tsx` 导出的 `rootStore` 只给没有自己 `RootStore` 的代码做同步读取”是方向上的规定，没有成文的分层表；§6.3 的“依赖规则在持续集成中强制检查”只写了后端。`docs/v0/` 里没有“前端允许环”或“不设分层守卫”的裁定。

### S17-03 写的确认与跟进没有共同的骨架，store 与界面两层各写多遍

- **位置**：
  - store 一层手写的“仍然有效否则抛 `SessionChangedError`”：`web/apps/web/core/store/issue/issue-details/comment.store.ts:86-90`、`link.store.ts:27-30`、`relation.store.ts:50-54`、`sub_issues.store.ts:67-70`、`reaction.store.ts:65-66`、`description-versions.store.ts:72-75`、`web/apps/web/core/store/issue/workspace-draft/issue.store.ts:69-72`；写的模板 `comment.store.ts:94-120`、`link.store.ts:47-72`、`reaction.store.ts:60-72`、`relation.store.ts:123-140`、`sub_issues.store.ts:127-150`、`subscription.store.ts:51-68`。
  - 界面一层：`web/apps/web/core/lib/in-session.ts:40-53`（`followInSession`）、`web/apps/web/core/components/issues/issue-detail-widgets/use-detail-scope.ts:6-40`、`web/apps/web/core/components/issues/issue-detail/use-issue-operations.ts:13-33`（`useDetailCommand`）。
- **现状与证据**：
  - store 一层：七个 store 各有一个名叫 `current` 或 `assertCurrent` 的私有方法，内容都是 `isReadCurrent(token, …)` 不成立就抛、再 `assertProjectReadable`；写的模板都是“`enqueueIssueChanges` → `captureRead()` → 发 → 核 → `resource.receive` 或 `confirm` → `refreshAfterConfirmation(refreshAuthoritative + 重读)`”，差别只在落什么与重读什么。全部 store 里 `captureRead(` 22 处、15 个文件，`isReadCurrent(` 22 处、14 个文件，`assertActive()` 45 处、14 个文件，`throw new SessionChangedError` 96 处、24 个文件。写的确认一共有四条路（核心字段的 `IssueWriteConfirmation.write`、收集箱的旁路、`resource.receive` 加权威重读、`resource.confirm`），新写一种附属的写要自己选路、自己选令牌的种类；S20-02 的第二支（成功的写被报成会话变更）就是这里拿读令牌去核对写的结果。
  - 界面一层：发一条命令要自己拼三道闸——会话（`sessionGuard`、`followInSession`）、宿主与权限身份（`useDetailScope`）、拒绝的提示（`useRefusalToast`、`useFormRefusal`）——再加一个忙碌标记。三道闸合在一起的现成件是 `useDetailCommand`，只有 7 个文件在用；`followInSession(` 112 处、89 个文件，`useDetailScope(` 44 处、43 个文件，`useRefusalToast(` 88 处、87 个文件；按名字数（`busy`、`isSubmitting`、`pending` 等）各自的 `useState` 忙碌标记 51 个；组件、hooks 与路由里按字面数，`current()` 145 处、`mounted.current` 85 处、`owner.active` 38 处。各片看到的重复都在这上面：详情的四个帮手各写十来行且行为不一（S23 第 4 节，S23-03、S23-05 由此而来），迭代、模块、视图手写十五遍并已漂移（S25-02），评论与秘密对话框的提交流程与六份忙碌标记（S26-05）。
- **代价**：下一次加一种附属的写（比如工作项的投票、评论的置顶），store 里要再抄一份核对与模板并选对令牌，选错的结果是成功的写不落本地、用户重发成两条；界面上要再拼一遍三道闸与忙碌标记，漏一道的结果是迟到的回答把提示或跳转做到另一个宿主上，漏了同步的提交闸的结果是连点发两次。这两类错都只在特定时序下出现，评审与现有测试都要专门去摆。
- **建议**：
  1. store，中：在 `DetailResource`（或工作项根）上加一个方法，把“排队、取令牌、发、核对、落、权威重读”写一次，七个 store 只给 `send`、`apply`、`reread` 三个回调；核对用哪一种令牌在这一处定（连同 S20-02 的建议 2）。七个 `current` 收成根上的一个 `assertReadCurrent(token, scope)`。有 `issue-changes.test.ts` 与各附属 store 的时序测试守着。
  2. 界面，中：把 `useDetailScope`、`useDetailCommand` 搬到 `core/hooks/`（S17-02 第 3 步），给 `useDetailCommand` 加上同步的提交闸与忙碌标记（`C/components/issues/issue-modal/base.tsx:241-254` 的 `withPending` 是现成的写法），详情的四个帮手、三套宿主、评论的两个表单先用上。只需要会话一道闸的页面（设置、引导、工作区）继续用 `followInSession`，那 89 个文件不动。
- **裁定核对**：`docs/v0/M3-workspace-project/specs/P9-web-workspace-pages.md` 第 3 节第 2 条（裁定 P2）接受把会话核对收进 `followInSession`，条件是不经它自己跟进的组件由自己的测试证明；本条是同一方向再走一步，收得越多、要各自证明的组件越少。总体设计 §7.7 规定了“修改一个接一个发出”“取数和修改的应答对齐只有一份实现”，没有规定附属的写各写一份模板。`docs/v0/M4-issue-core/specs/P11-web-detail-data.md` §2.3、§2.4 定的是语义（失效、权威回读），不是写法。

### S17-04 页面认识 store 图的内部：权限身份手抄 43 处，“这一代还活着”挂在工作项根上

- **位置**：`web/apps/web/core/store/issue/permission-reads.ts:107-115`（`identity`，第三个参数没有任何说明）；手抄的例子 `web/apps/web/core/components/inbox/content/root.tsx:65-68`、`C/components/inbox/content/duplicate-of.tsx:37-40`、`C/components/core/modals/existing-issues-list-modal.tsx:51-54`、`:95-97`、`C/components/modals/work-item-level.tsx:60-61`、`C/hooks/use-issue-list-mount.ts:49-63`、`C/components/issues/issue-detail-widgets/use-detail-scope.ts:27-29`；拿工作项根当会话开关的 `web/apps/web/core/components/assets/project-cover.tsx:13`、`C/hooks/use-profile-upload.ts:12`、`C/components/project/form.tsx:56`、`web/apps/web/core/store/asset/scope-lifetime.ts:20-31`、`C/store/asset/root.store.ts:35`、`:44`、`:54`、`:63`、`:96`、`C/store/asset/content-view.ts:25-45`、`C/store/root.store.ts:90-92`。
- **现状与证据**：
  - `permissionReads.identity(` 在源码里 43 处：组件 30、hooks 5、路由 4、store 4。组件一侧的写法是同一段三行：`useIssueDetail()` 取出 `rootIssueStore`，`root.rootStore.workspaceRoot.getWorkspaceBySlug(slug)` 取工作区，再 `root.permissionReads.identity(workspace?.id, [projectId], true)`。第三个参数（是否把调用者在工作区里的角色变化算进去）各处取值不一：带 `true` 的二十来处，不带的十五处上下，还有按条件给的（`!projectId`、`profile`、`scope === "member"`）；该传什么只能读 `permission-reads.ts:92-115` 的实现推出来。
  - 非 store 的代码里有 48 个文件拿着 `rootIssueStore`，`.rootStore.` 的链 56 处，其中 34 处是为了从 slug 取工作区的 id。
  - “这一代 `RootStore` 还活着”写作 `root.issue.active`、`root.issue.assertActive()`：工作项根实际是整个会话的代与权限水位的持有者，上传头像、改工作区资料都要先问它。资产域读工作项根的 26 处里，18 处是为了这个（`assertActive` 6、`active` 3、`permissionReads.*` 7、`registerResource` 2），只有 8 处在读工作项的数据或当前用户。
- **代价**：下一次加一个按权限启用的读（照总体设计 §7.7，每个接上接口的页面都要），要抄这三行并自己决定第三个参数；传少了不报红，结果是调用者在工作区里的角色变了之后键不换、读不重发、范围的核对照样放行。读代码的人看到 `root.issue.active` 出现在封面与头像的代码里，会以为它与工作项有关（S21、S27 的审查者都为此绕了一圈）。以后要动水位的算法（比如把项目可见性与成员角色拆开）要改 43 处调用的理解。
- **建议**：
  1. 小到中：加一个 `usePermissionIdentity(workspaceSlug, projectIds, { member })`（放 `core/hooks/`），里面做那三行，注释写明 `member` 什么时候给；39 处组件、hooks、路由的调用换成它，`useDetailScope` 也用它。
  2. 中：把“代”（`active`、`assertActive`、`owner`）与 `PermissionReads` 的构造从 `IssueRootStore` 提到 `RootStore`（例如 `root.session`），工作项根与资产根都从那里拿同一个对象。是搬家与改名，不是第二份水位。
- **裁定核对**：`docs/v0/M5-files/M5-design.md` 的 PC1、PC2、PC3（负责人 2026-11-04 批准 A）定的是“复用 `IssueRootStore` 既有的 `PermissionReads`，不增观察器、不另造权限缓存”；建议 2 仍是那一个实例，只是换了持有它的地方与名字，与裁定的用意一致，但落点变了，要负责人点头。总体设计 §7.7“SWR 键包含会话与权限身份”规定了要带身份，没有规定怎么取。没有把它登记为遗留。

### S17-05 客户端的授权判断按角色散写，对面是服务端一张按动作命名的规则表

- **位置**：`web/apps/web/core/store/user/permissions.store.ts:87-123`（`allowPermissions`，不给 slug 时还会退回 router store，`:94-96`）、`:132-190`（已有的五个按动作命名的判定）；`server/internal/modules/access/domain/rules.go:51` 起（规则表）；数字字面量 `web/apps/web/core/store/asset/upload-policy.ts:34-35`、`C/store/asset/content-view.ts:78`、`C/store/asset/image-source.ts:59`、`C/store/issue/issue-details/resource.ts:45-48`、`C/store/issue/issue-details/description-versions.store.ts:24`、`C/store/issue/workspace-draft/issue.store.ts:36`、`C/hooks/editor/use-editor-mention.tsx:52`、`C/components/issues/workspace-draft/root.tsx:30`、`C/components/project/project-roles.ts:59`；lib 里的判定 `C/lib/favorites-gate.ts`、`views-entry.ts`、`intake-entry.ts`、`planning-switch.ts`。
- **现状与证据**：服务端的授权是一张表：`rules` 以动作名为键（`project.create`、`workspace_member.update` 等八十来行），每行是层级、允许的角色与“创建者也可以”。前端没有对应的东西：`allowPermissions(` 在 68 个文件里调了 72 次，调用处直接写角色列表（`[ADMIN, MEMBER]` 32 处、`[ADMIN]` 23 处），其中 `issue-layouts` 25 处；另有 10 个文件用 `5`、`15`、`20` 比角色；引用角色枚举的源码文件一共 95 个（组件 69）。已经有按动作命名的做法，只做了一小半：`canCreateProject`、`canWriteCycles`、`canDeleteCycle`、`canWriteModules`、`canDeleteModule`，注释里写着对的是 `rules.go` 的哪一行，S25 把它记为值得保留。
- **代价**：下一次服务端改一条规则（比如让成员能删自己建的工作项之外的东西、让访客能评论），前端要在 68 加 10 加 4 个文件里找出哪些调用说的是这一条，没有名字可搜，也没有守卫提醒；漏改的结果是按钮给了点不动的人，或该给的人看不到入口。这已经发生：S22-03（行菜单与拖到删除区把“删除”给了每个成员，接口只许管理员或创建者）、S24-04（默认选中访客所在的项目）。
- **建议**：
  1. 中：照已有的五个继续——在权限 store 里按动作加判定（先收两种占了 55 处的形状：项目里“管理员或成员”、工作区或项目的“管理员”，各按它们对的动作起名），调用处改用名字；加一条关键词规则，组件里不许新的 `allowPermissions(` 与角色的数字字面量。
  2. 中，要与 S14 一起定：把 `rules.go` 的表导出成 `api/testdata/` 下的一份夹具（Go 的测试断言与表相等），前端的判定读同一份来测，照 `issue-order.json` 的做法；或者接口直接下发能力位，那是契约的变化。
- **裁定核对**：`docs/v0/M3-workspace-project/M3-design.md` §7.3 定了权限 store“工作区角色取自 `Workspace.role`，项目角色取自 `Project.member_role`”“与 3.4 的服务端规则一致”，没有规定页面怎么表达一条规则；`docs/v0/` 里没有“不下发能力”的裁定，也没有把它登记为遗留。是否下发能力属 S14。

### S17-06 渲染期出错的隔离只有两层

- **位置**：`web/apps/web/app/root.tsx:115-122`（全应用唯一的路由级 `ErrorBoundary`）；`web/apps/web/app/layout.tsx:16-26`（`AppProvider` 在根的 `Outlet` 之下）；`web/apps/web/core/components/common/layout-error-boundary.tsx:38-60` 与它唯一的使用处 `web/apps/web/core/components/issues/issue-layouts/issue-layout-HOC.tsx:61`；`R/layout.tsx:24`（内容区的 `Outlet`，外面没有边界）。
- **现状与证据**：路由表里只有根导出了 `ErrorBoundary`；React 的错误边界组件在应用与各包里只有 `LayoutErrorBoundary` 一个，只包着四种列表布局的正文。所以列表正文之外的任何组件（侧栏的一行、详情的一个小组件、动态的一行、命令面板、设置页）在渲染时抛错，都由根接住：`AppShellLayout` 连同 `AppProvider`、侧栏、开着的弹窗全部卸下，换成整页的 “Looks like something went wrong!” 与一个回首页的按钮。store 是模块级的，数据还在，回首页之后能继续用；丢的是当时页面上没提交的输入。
- **触发条件与后果**：需要一处渲染期的异常。Nerve 的数据可以由接口写入（agent 与人同等），页面从不自己写出的形状迟早会遇到；M6-M8-14 就是一例（经接口存下的分组词让列表在渲染时抛 `TypeError`），当时的处理是给列表布局加了这一层边界。同样的事发生在详情或侧栏，就是整页的错误页。没有复现具体的一例，所以把握记中。
- **建议**：小。在 `R/layout.tsx:24` 的 `<Outlet />` 外套一层现成的 `LayoutErrorBoundary`（以 `pathname` 作 key，换页即复位），设置的布局同样；工作项详情与速览的宿主各套一层。根上的那一个留作最后一道。
- **裁定核对**：`docs/v0/M8-open-release/specs/P5-correctness.md` §2.13 与 M8 设计 §14 处理的是列表布局那一处；`docs/v0/M1-frontend-trim/specs/P5-brand.md:90` 只谈错误页的品牌。没有关于边界放在哪几层的裁定，也没有登记为遗留。错误页的英文属已登记的 M1-6。

### S17-07 列表行的能力靠 props 一层层递

- **位置**：看板 `web/apps/web/core/components/issues/issue-layouts/kanban/base-kanban-root.tsx:158-168`、`:252` → `kanban/default.tsx:60`、`:230`（开泳道时先经 `kanban/swimlanes.tsx:107`、`:214`、`:231`、`:339`）→ `kanban/kanban-group.tsx:66`、`:235` → `kanban/blocks-list.tsx:25`、`:71` → `kanban/block.tsx:52`、`:155`；列表 `list/base-list-root.tsx` → `default.tsx` → `list-group.tsx` → `blocks-list.tsx` → `block-root.tsx` → `block.tsx`；日历 `calendar/base-calendar-root.tsx` → `calendar.tsx` → `week-days.tsx` → `day-tile.tsx` → `issue-blocks.tsx` → `issue-block-root.tsx`；表格 `spreadsheet/base-spreadsheet-root.tsx` → `spreadsheet-view.tsx` → `spreadsheet-table.tsx` → `issue-row.tsx`。
- **现状与证据**：在 `issue-layouts` 下按词数源码文件：`displayProperties` 26 个、`quickActions` 23 个、`canEditProperties` 22 个、`updateIssue` 20 个、`loadMoreIssues` 15 个、`issuesMap` 12 个。以 `canEditProperties` 为例，它在基础根里算出来，在叶子（卡片、行）里用，中间的组件每个出现恰好三次（声明、解构、原样传下去）：列表 4 个、看板 3 个（开泳道 5 个）、日历 4 个、表格 2 个。这些组件多数已经是 `observer`，能经 hook 直接读 store（全应用 963 个 `.tsx` 里 649 个用了 `observer`），同一个目录里也已经有把作用域放进 Provider 的先例（`RowExpansionProvider`、`DraftBusyContext`、`IssueListCommandHost`）。Plane 的批量选择当初就是这样递的：`tools/keywords.json` 的 `bulk-operations` 一条记着删它时要清“逐层透传的 selectionHelpers”。
- **代价**：下一次给行加一种能力（行内的一个新动作、只读的原因、选择框），要在四种布局的 3–5 层 Props 上各加一个成员，约 20 个文件；中间层的成员是可选的时，漏传一层不报红，那种布局里静默没有这个能力。
- **建议**：中。四个基础根各提供一个行的 context（`displayProperties`、`canEditProperties`、`updateIssue`、`quickActions` 四样），叶子读 context，中间层的 Props 各减四个成员；`issuesMap` 这个 prop 换成叶子自己 `getIssueById`（S20-10 已指出它是过渡视图）。有 `list-data.test.tsx`、`kanban/drop.test.tsx` 等用真 store 的行为测试守着。
- **裁定核对**：总体设计 §7.6“和 Plane 现有的写法保持一致（MobX store、`observer` 组件）”没有要求逐层递 props；没有相关裁定。

### S17-08 清理项（合并）

- **位置与现状**：
  - `web/apps/web/core/store/root.store.ts:85-104`：构造次序是隐性约束。`web/apps/web/core/store/issue/root.store.ts:225`、`:228` 在构造函数里读 `rootStore.views.fetchView`，所以 `views`（`:96`）必须先于 `issue`（`:97`）；`CommandPaletteStore`（`:86`）不收根、读模块级的 `rootStore`（S18 的线索）。次序今天是对的，没有一句注释说明，调换这两行的结果是构造时对 `undefined` 取 `fetchView`。别的 store 我只核了这一对，没有逐个核。
  - `web/apps/web/core/hooks/use-issue-search.ts:5`、`:41`：hook 里 `new DetailResource(...)`，store 的资源类由一个 hook 来建、登记到工作项根；别处的资源都由 store 自己持有。
  - `web/apps/web/core/lib/paged-groups.ts:3`、`C/lib/issue-filters.ts:4`：lib 从 `@/services/issue/issue-list.service` 取三个查询类型，而它们只是生成类型的别名（`C/services/issue/issue-list.service.ts:5-11`）；直接从 `@nerve/api-client` 取，lib 就不必知道 services。
  - `C/components/account/session-unavailable.tsx`、`C/components/auth-screens/not-authorized-view.tsx`、`C/components/instance/maintenance-view.tsx` 引 `@/layouts/default-layout`：组件引布局，三处；`DefaultLayout` 是个纯外壳，放进 components 即可。
- **代价**：各自很小，合起来是读代码时多几处“为什么在这里”。
- **建议**：`RootStore` 的构造函数加一句注释写明次序的来由，或让工作项根在第一次用到时再取 `views.fetchView`；其余顺手改。工作量 小。
- **裁定核对**：总体设计 §7.7 规定 store 经自己的 `RootStore` 找兄弟，没有规定构造次序；无相关裁定。

## 4. 架构与 SOLID

### 4.1 分层：实际的依赖方向

矩阵与环的实数在 S17-02。归纳成三句话：

- **主干是单向的。** 页面只接线（131 个路由文件，对 store 的值导入只有 2 条）；组件拿 store 都经 `hooks/store` 的薄包装（组件对 hooks 的导入 1101 条、539 个文件），直接碰 `StoreContext` 的只有 9 个文件，直接导入模块级 `rootStore` 的只有 2 个（`C/components/issues/issue-layouts/group-columns.tsx:15`、`C/store/command-palette.store.ts:14`，S18、S22 已报）；组件对 services 的值导入只有 4 个文件，取的是一个纯函数，没有一个组件建 service 或直接发请求；services 只依赖 lib 与生成的客户端。总体设计 §7.2 的“services 只调接口、stores 只管状态、组件不直接调接口”在 import 上是成立的。
- **坏在两头。** `core/lib` 既是最底层又装着最上层的包装（`wrappers/`、`store-context`），`core/components` 里住着被 hooks 反向依赖的通用工具，`core/store` 里住着被组件直接取用的纯函数。三处都是“东西放错了目录”，不是设计上的反向依赖，搬家即可。
- **store 的耦合不在 import 上。** 兄弟 store 之间靠 `rootStore.*` 互相够，import 图看不见：工作项域够 9 个兄弟，资产域够工作项根。这是 §7.7 定的做法，本身没问题；要留意的是它让“谁依赖谁”只能靠 grep，`prepareListCatalog`（`C/store/issue/helpers/issue-list-catalog.ts:85-148`）一个函数知道五个兄弟 store 的取数方法，S20 建议把目录收成一个端口，我同意。

守卫怎么固定见 S17-02 的建议：方向用 `no-restricted-imports` 的四段，环用一个强连通分量为零的检查。

### 4.2 工作项列表与写确认的协调机制

**数据流**（读与写各一条，交在 canonical 与每个绑定的 `Reconciled` 上）：

```
读（列表）                                              写（行上的修改、拖放）
页面根 useIssueListMount                                 行上的控件 → useIssuesActions → BaseIssuesStore（门面）
  SWR 键 = 页面 + 权限 identity + 查询                           │
        │                                                        ▼
        ▼                                                IssueWrites.enqueueIssueChanges([id])
XIssues.fetchIssues → BaseIssuesStore.select              每个工作项一条队列（拖放另有一条）；轮到时核代与权限水位
  每个 scope+query 一个 IssueListBinding，只增不删                │
        │                                                        ▼
        ▼                                                IssueWriteConfirmation.write
IssueListBinding.fetch(整表 | 一个 part)                   ① 各覆盖的绑定 prepareCatalog；冻结 before 快照与各绑定的来源号
  verification.begin()                                    ② 发请求（请求体此刻才从所持的值算出）
  Reconciled.fetch / fetchPart ──► readPage               ③ 答到：代已退役 → 抛会话变更；权限水位动过 → 只交回回答，不落
     ① 角色与 scope；captureRead() 铸读令牌                 ④ 再 prepareCatalog；其间到达的读可把 before 降为 unknown
     ② GET 列表                                           ⑤ 删除：立删除水位、详情资源失效、列表标 stale、已知后代立墓碑
     ③ isReadCurrent（代、权限、删除水位）                   ⑥ 各覆盖的绑定 acceptConfirmed → Reconciled.confirm
     ④ 补读项目与目录（状态、标签、成员、迭代、模块）               直接确认：confirmGroups（按“每个计数自己的证据”定旧归属）
     ⑤ decodePage → 行（id、排序键、版本）、计数、来源号           在外的读答到时重放：replayGroups（之前 / 之后 / 不明 三相）
     ⑥ acceptListIssues → IssueStore.acceptRead               └► applyGroupChange：调计数、摘行放行、标 stale；证明不了 → verifyIds
          └ 归属字段与持有的不同 → 全部绑定标 stale          ⑦ IssueStore.confirmChange → canonical
     ⑦ 墓碑的行摘掉；待核验的行所在的组标 stale             ⑧ 子项资源 confirmCore；详情 refreshAfterChange
  值写入时重放在外期间确认的修改                                    │
  verification.drain()                                           ▼
        │                                                IssueVerification（⑥ 给出 verifyIds，或附属的写调 refreshAuthoritative）
        ▼                                                 立 pending 记录 → getIssueById(id) 立刻给 undefined
界面：groups / getIssueIds（逐行过 getIssueById）/ 计数      GET /issues/{id} → acceptRead
useIssueListRefresh：可见且 stale 的 part 各发一个请求       每个可见的绑定整表重读，其间 loader 是 init-loader → 布局换成骨架
```

附属资源（评论、链接、关系、子项、表情、版本、草稿）走第三条：`DetailResource` 持有带读令牌的值，写经同一条队列、落进资源、再对工作项做一次权威重读（S17-03 的模板）。

**哪些复杂度是相称的。** `Reconciled`（231 行）解决的是真问题，而且只有一份实现；每个工作项一条写队列、请求体轮到时才算，是“不乐观更新”必须付的；唯一的 canonical 加按版本接收，让同一个工作项在几份列表与详情里不会各说各的；权限水位防的 ABA（失去权限又恢复，旧答不能复活）有 M4 收尾的真实复现作依据。这四块合起来不到一千行，我没有找到能删的。

**哪些不相称。**

- **新鲜度的维数。** 同时起作用的有八种（S20 第 4 节列过）：代、读序号与删除水位、权限序号与水位、每个工作项的 `freshnessFloor` 与核验记录、每个绑定的来源号与计数证据、`Reconciled` 的代号与 part 序号、`DetailResource` 的 `lifetime`、实体的 `updated_at`。每一种都有来由，但它们由调用方在每个 `await` 之后手工组合（S17-03 的数：22 处铸令牌、22 处核对、96 处抛错），而不是由根回答“这次读还算不算数”“这次写的确认还能不能落”两个问题。
- **“每个计数自己的证据”。** `paged-groups.evidence.ts`（189 行）、`paged-groups.replay.ts` 与 `paged-groups.ts` 里围着证据转的部分合计三四百行，`applyGroupChange` 的圈复杂度 74，为的是确认之后不重读就把每个计数调对。但主路径上实际在大量重读：核验之后整表重读（S20-01），删除之后每组重读（S20-05），带回别人改动的读再读一轮（S20-04）。精确增量省下的请求被保守的失效花了回去，存证据还带来 S18-01、S20-03 的拷贝开销。
- **“待核验就不可见”。** 它把一条数据层的规则变成了界面的卸载（S20-01、S22-02、S23-02），再由界面长出补偿层（`detail-input-state`、`RowExpansionProvider`、焦点的找回）。这是三片各自的“重要”，根因是一个。
- **函数的形状。** lib 与 store 里圈复杂度超过 20 的函数一共 11 个，9 个在这条线上，最高的七个是 `applyGroupChange` 74、`write` 52、`issueMembership` 49、`readPage` 45、`fetch` 28、`verification.read` 27、`decodePage` 26。注释是成句的，但 `store/issue` 与 `lib` 的源码注释里引 spec 与评审编号的有一百五十来处，不翻 `P10b-web-list-data.md` 与 `P11-web-detail-data.md` 读不懂为什么。

**不改行为能拆成的几块**（都有现成的测试守着，约 1600 行的引擎测试与 1.5 万行的 store 测试）：

1. 引擎收进 `core/lib/issue-list/`：模型与键、解码、合并、归属、排序、证据、变更、重放各一个文件；`applyGroupChange` 照 S18-02 拆成“调计数、摆行、标泳道的父组”三段，四种模式的差别做成调用方传入的“旧归属怎么来”。
2. `IssueWriteConfirmation.write` 拆成四个有名字的步骤，`await` 的次序不变：冻结（①）、发送（②③）、准备各列表（④）、发布（⑤–⑧）。
3. `readPage` 里重复三次的三连核对（`issue-list-read.ts:107`、`:135`、`:140`）收成一个闭包，函数分成“授权与取数”“证明还算数”“解码与发布”三段。
4. 根上给两个问句：`assertReadCurrent(token, scope)` 与“写的确认还能不能落”，各 store 不再自己拼（S17-03 第 1 步）。
5. `store/issue` 按职责分四个子目录：新鲜度（根的令牌、`permission-reads`、`issue-verification`）、写、列表（`helpers/` 现在的内容）、详情。今天这四种职责混在根目录的 10 个文件与 `helpers/` 的 10 个文件里。

**要改行为的**（不属于“拆”，列在 §4.6 的第二项）：核验期间照显示持有的值、不把核验映射成 `init-loader`；失效一律“标 stale、可见的重读、旧值照显示”。做它之前先修 S20-07，S20-01 的建议里写了次序。计数的证据要不要保留，等这一步做完、量过请求数再定，不建议现在动。

### 4.3 平行的两套：哪些该合，边界在哪

| 一对 | 实测 | 该合的 | 不该合的 |
|---|---|---|---|
| 迭代与模块 | 把名字归一、去掉注释与 import 之后，44 对源码文件共 2546 行里 1765 行相同（69%）；测试 32 对，5939 行里 3434 行相同 | 路由层的页头与布局（S19-04）、归档确认框与快捷菜单（S25-02）、store 的 changes 与转发（S21-04）。做法是把 `PLANNING_PAGE_DOMAINS` 那张域的表推到路由层与组件层 | 表单（模块多状态、负责人、成员）、进度侧栏的头、迭代独有的转移与“进行中”卡片。不要引入继承或“泛型的规划实体”，差别是真实的 |
| 详情、速览、收集箱 | 属性面板 `issue-detail/sidebar.tsx` 对 `peek-overview/properties.tsx` 171 行里 127 行相同；正文 `main-content.tsx` 对 `peek-overview/issue-detail.tsx` 125 行里 84 行相同；收集箱的一份与前两份各有约 40 行相同 | 属性面板一份、标题与描述块一份（S23-06），以“紧凑与否、可编辑的集合”为参数 | 三个宿主（路由页、速览、收集箱的选中）各自的读、焦点与关闭逻辑。它们的生命周期确实不同，`IntakeSelectionPort` 这样的窄端口是对的 |
| 快捷菜单 | `project-issue.tsx` 对 `archived-issue.tsx` 130 行里 79 行相同；迭代与模块的 `quick-actions.tsx` 93 行里 91 行相同；按菜单项数组画菜单的 23 行在五处逐字相同（S27 的线索） | 画菜单项的那一段收成 `@nerve/ui` 的一个组件；“能不能删”“复制带什么”各收成一处规则（S22-03、S22-04） | 各菜单的条目集合。它们由各自的工厂给出，本来就不同 |
| 筛选 | 富筛选（`rich-filters/`、`work-item-filters/`）28 个文件 2119 行；下拉筛选一族分在 13 个目录约 4650 行 | 下拉一族里的已选筛选条、日期段、成员段（S28-06 的四对）；`FilterHeader`、`FilterOption`、`FiltersDropdown` 搬出 `issue-layouts/`（`issue-layouts/filters` 被 29 个别处的文件导入，当公共部件用） | 两套系统本身。富筛选是服务端的查询、能存进视图；下拉是小列表的本地筛选。边界是清楚的，不要统一 |
| ui 与 propel | 应用里 371 个文件用 `@makeplane/propel`（318 个只用图标）、298 个用 `@nerve/propel`、274 个用 `@nerve/ui` | 定一条规则：新组件只进 `@nerve/propel`；`@nerve/ui` 不再加新组件，几套里都有的逐个留一份（Card、菜单、右键菜单、浮层、转圈在 `ui` 与 `propel` 各有一份，提示与 Pill 在 `propel` 与 `@makeplane/propel` 各有一份；S31-04、S31-05、S28-06）；`@makeplane/propel` 只许应用里现在用到的 14 个子路径，用 `no-restricted-imports` 守 | 不要为了统一去改写 `@makeplane/propel` 的组件：它是锁定版本的第三方包，源码镜像在 `third_party/`，升级会让 AGPL 的检查变红 |

### 4.4 从 Plane 带来的结构，还有哪些在拖累

- **`observer` 加逐层 props。** 两种取数的办法并存：组件既是 `observer`、能经 hook 直接读 store，又从父组件收同样的东西。列表布局是最重的一处（S17-07）；工作项弹窗的 `IssueFormProps` 27 个成员是另一处（S24-06）。全应用能认出的 537 个 Props 类型里，10 个成员以上的 38 个、20 个以上的 3 个，所以不是普遍问题，集中在这两块。
- **超大组件：基本不是问题了。** 应用里超过 400 行的源码文件只有 3 个（`project.store.ts` 619、`paged-groups.ts` 446、`projects-list-item.tsx` 431）；超过 150 行的函数全前端 77 个，其中 13 个是插图与图标数据，应用的组件 50 个，各片逐个判断过，真正混了几种职责的是 S24-06、S27-04、S28-07 点名的那几个。
- **桶文件。** 组件目录里 88 个 `index.ts`，83 个只做转出；17 个环里 13 个经它们成环（S17-02）。它们的用处只剩少写一段路径，建议随清环逐步改成直接导入，不必一次删完。
- **`hooks/store` 的 38 个薄文件。** 带着永不成立的守卫（S19-07），但它们是 270 个测试文件挂替身的地方，留着。
- **常量与类型的散布。** `types` 里有运行时的枚举，`constants` 里有类型，四个角色枚举，两张显示词汇表（S31-04、S20-10），一个显示属性分在四张常量表里（S22-06）。根子是“同一个维度没有一张表”，随 S17-01 的第 3 步收。
- **router store。** 它是路由参数晚一次提交的副本，源码里提到它的 26 处注释几乎都在提醒别读它，仍有 6 个 store 文件的 13 处在读（`workspace-member.store.ts` 6 处、`issue/root.store.ts` 3 处，`workspace/index.ts`、`state.store.ts`、`user/index.ts`、`user/permissions.store.ts` 各 1 处），用到由它们派生的 getter（`currentWorkspace`、`joinedProjectIds`、`workspaceMemberIds` 等）的源码文件三十来个。已登记为 M6-M8-15（守卫只认变量名、getter 后面的读认不出），不重复报；根上的改法是让剩下的 getter 改收参数，然后把“`core/store` 不得读 router”作为守卫，比继续扩关键词的文件表可靠。
- **两个面板宿主、两份侧栏。** S29-05、S29-08 已报，属同一类“Plane 的结构原样留着”。

### 4.5 “加一个 X 要动几处”

| 加什么 | 要动的地方 | 漏改会报红的 | 明细 |
|---|---|---|---|
| 一种列表 | 14 处 | 4 处 | 枚举；新的 store（连筛选 store）；工作项根的字段与构造；`use-issues`（✓）；`use-issues-actions` 加一个 action hook（✓）；`use-page-issue-filters`；`use-issue-layout-store`；`use-issue-list-mount`；`use-group-dragndrop` 的类型联合（✓，用到时）；`use-page-display` 的类型联合（✓，用到时）；空状态；`ISSUE_STORE_TO_FILTERS_MAP`；页面根加每种布局一个薄根；路由页与页头 |
| 一种布局 | 约 12 处 | 2 处 | 枚举；`constants/issue/layout.ts`（✓）；`constants/issue/filter.ts` 各页的 `layoutOptions`；`lib/issue-filters.ts:290-295`；图标；骨架；三个页面根的 `switch`；`quick-add/form/root.tsx` 的 `Record`（✓）；页头的布局清单；新的基础根加 2–4 个薄根；两种语言 |
| 一个工作项属性 | 约 45 个文件 | 少数 | 以 `start_date` 为例：包里 6 个（类型、三张常量表、两个工具）；lib 3 个（筛选、归属、排序）；services 1 个；store 6 个；hooks 1 个（筛选的配置）；行上的显示 4 份共 6 个文件（卡片、表格列、子项行、草稿行）；面板 3 份（详情、速览、收集箱）；新建的表单 3 套共 8 个文件（弹窗、收集箱、行内快速新建）；动态 2 个；筛选 3 个；复制 2 个；日历 2 个；通知、预览卡各 1 个 |
| 一个带子页的命令 | 8–9 处 | 2 处 | S29-08 |
| 一个设置页 | 6 处 | 3 处 | 类型的键；常量的条目与分组；图标表（✓）；路由（✓，`navigation.test.ts`）；页面与页头（页头是 42 行的拷贝，S19-06）；两种语言（✓，`check:sync`） |

设置页是这张表里唯一“加一条记录、其余被守卫逼着补”的扩展点，别的四个照它的样子做就是 S17-01 的建议。

### 4.6 下一个版本之前最值得先做的五项，与不该动的

按收益与代价排，前两项建议在加新功能之前做。

1. **分层与环的守卫（S17-02 的第 1、2 步）。** 代价 小到中，不改行为。收益：以后每一次搬动与重构都有护栏，存量的 17 个环清掉；它是后面几项的前提（搬 `use-detail-scope`、收骨架都要动目录）。
2. **核验期间不卸载（S20-01、S22-02、S23-02，先修 S20-07）。** 代价 中到大，要改 P10b §2.6 的字面与一批钉着现状的测试，需要负责人对裁定点头。收益最大：三条“重要”一起收，最常走的路径（打开速览、评论、表情）不再闪骨架、丢滚动与已翻的页，`detail-input-state` 这类补偿层可以逐步删。
3. **写的确认与跟进的骨架（S17-03，连同 S20-02）。** 代价 中。收益：加一种附属的写从“抄一份模板并选对令牌”变成“给三个回调”，界面一侧的四个帮手、三套宿主、评论表单合到一个 hook 上，S23-03、S23-05、S25-02 的漂移一起收。
4. **列表页与布局的描述表（S17-01 的第 1、2 步，连同 S19-03、S20-08、S22-05）。** 代价 第 1 步小、第 2 步中到大。收益：加一种列表从 14 处降到三四处且漏改报红。下一个版本如果要加列表种类或布局，这一项提到第二位。
5. **权限的两个入口（S17-04 的第 1 步、S17-05 的第 1 步）。** 代价 中，机械。收益：按权限启用的读不再手抄三行，授权判断有名字可搜，服务端改规则时前端有处可查。

排在后面、值得做但不急的：迭代与模块的域表推到路由与组件层（S19-04、S25-02、S21-04）；属性的描述表（S22-06、S23-06）；三套组件库的取舍（S31-05）；行的 context（S17-07）；内容区的错误边界（S17-06，一小时的事，随手做）。

**不该动的：**

- `Reconciled` 与 `oneAtATime` 这两块积木，以及“nerve 确认之前什么都不写”。它们是全前端正确性的底，各片找“旧读盖新写”“写丢失”都没有找到。
- 会话分代（`store-context`、`apiFor(loginId)`、`useSessionSWR` 的窄选项与键的唯一写法）、地址只从路由读、以 id 为 key 的布局、弹窗归宿主。
- `C/lib/store-context.tsx` 与 `C/hooks/store/*` 的模块路径（六百个测试文件挂在上面）。
- 包之间的依赖次序；services 的薄封装；认证这一组（`TokenManager`、`RefreshLock`）；编辑器的图片这一支。
- 两套筛选系统的分工；详情、速览、收集箱三个宿主的分立。
- 列表引擎的语义（计数的证据、三相重放）在第 2 项做完之前不要动，只做 §4.2 的不改行为的拆分。
- MobX 与 `observer`：不换状态库，不引入第二种取数的办法。

### 值得保留的做法

`C/hooks/planning-page-domains.ts` 的域表；`P/api-client` 手抄的表配一个从契约推的测试；`issue-order.json`、`error-messages.test.ts`、`navigation.test.ts` 这类“手抄的规则配一个从源头推的守卫”；权限 store 里按动作命名、注释指到 `rules.go` 的五个判定；`WritesRoot` 用 `Pick` 把写对根的依赖写成类型；跨 store 的跟随经两个方法的小端口（`TargetFavorites`）。本片的建议大多是把这些已有的做法推到还没跟上的地方。

## 5. 测试

这一片没有自己的测试。从结构的角度看三点。

- **守卫型的测试是前端最有价值的一类，但只覆盖了一部分规则。** 已有的：路由表与站内地址的反查（`W/app/routes/navigation.test.ts`）、problem 码表对契约（`C/lib/error-messages.test.ts`）、排序对 Go 共用夹具（`C/lib/issue-order.test.ts`）、三个选择框的类型契约（`P/ui/src/dropdowns/select-contract.typecheck.tsx`）、生成客户端的两张表对契约。缺的正是本片几条发现要补的：分层与环（S17-02）、枚举的穷尽（S17-01）、筛选的归属对后端（S18-03）、授权规则对后端（S17-05）。
- **测试按模块路径挂替身，把目录结构钉住了。** 应用的 685 个测试文件里 `vi.mock(` 3766 处：310 个文件 mock `@/lib/store-context`，270 个文件 752 处 mock `@/hooks/store/*`，21 个文件 mock `@/lib/use-session-swr`。后果是这三处的路径不能动（S17-02 的建议因此留着它们），以及“页面多 import 一个 hook 就悄悄用到真的 store”（S19 的线索）。替身的用量与写法归 S34，这里只记它对重构的约束。`use-detail-scope`、`in-session` 没有被按路径 mock，搬动它们是安全的；生产代码没有一处导入 `fake-*`（脚本核过，0 条边）。
- **协调机制的安全网在，但脆在内部序号上。** 引擎的四份测试约 1600 行、`store/issue` 的测试约 1.5 万行，用真的 `RootStore` 加可扣住的假 nerve，§4.2 的不改行为的拆分可以放心做；要改行为的那一项（§4.6 第 2 项）会碰到断言 `readSerial` 具体值、调用次数与反着钉住现状的用例（S20-09），动之前先把它们改成可观察的结果。

## 6. 核过、没有问题的

- **包之间的依赖。** 按 import 实数排出来是严格的下三角，没有向上的边；`@nerve/ui` 没有导入 `@nerve/i18n`（总体设计 §7.7 的规定）。
- **store 之间的 import。** 跨域的值导入只有 3 条（`asset → issue` 2、`issue → views` 1），没有环；连类型一起算时 84 个 store 文件连成一个分量，是 `import type { RootStore }` 造成的，不是运行期的环。
- **组件直接碰传输层。** 没有。组件对 services 的 4 条值导入取的都是 `draft-input.ts` 的纯函数；hooks 对 services 的 2 条是 `publicClient` 的公开操作（时区、邀请查看），§7.7 明文允许。
- **模块级 `rootStore` 的直接读取。** 源码里只有 2 个文件（S18、S22 已各报一处），没有扩散。
- **生产代码导入测试夹具。** 75 个 `fake-*` 文件放在源码目录里，生产代码没有一处导入它们。
- **超大组件。** 不是系统性的问题，数字见 §4.4。
- **`observer` 的用量**（649 个文件）。是总体设计 §7.6 要求保持的写法，本身不报。
- **router store。** 已登记为 M6-M8-15，现状与登记时一致，级别不需要更高。
- **`IssueRootStore` 兼作权限水位的持有者。** 行为上是 M5 的 PC1–PC3 裁定的，我没有找到它造成的错误行为；S17-04 报的是名字与入口，不是这个决定。
- **两套筛选系统并存、详情与速览各有宿主。** 边界有道理，见 §4.3，不报。
- **“每个计数自己的证据”是不是过度设计。** 每一块都对着 P10b 评审里的一个反例（S18 核过），按“为假想的将来留的钩子”的标准不算；我在 §4.2 说的是它的收益被别处的重读抵掉了，结论是等“不卸载”做完再评估，不是现在删。

## 7. 复核

复核者没有看过审查过程，只从代码、文档与运行重新推。这一片没有“阻塞”与“重要”；七条“一般”全部核了（准则要求至少三条），S17-08 是“轻微”，照准则不逐项核，只抽读了它点名的几行。结论：八条都成立，级别都不动；没有推翻的，有四处说法要收窄，写在各条下面。

**怎么核的。** 审查者的脚本与 `graph.json` 没有用，另写了一套放在 `.superpowers/sdd/final-reviews-1224/tmp/S17-verify/`（被 git 排除，源码树没有新增文件）：

- `graph.py`：自己从 `import … from`、`export … from`、只有副作用的 `import "…"` 与 `import()` 取导入，认相对路径、应用的 `@/`（连 `@/app/`、`@/helpers/`、`@/styles/`）与 `editor`、`shared-state` 包内的 `@/`；`import type`、`export type` 与全是 `type` 的花括号算只导类型。得到 2016 个非测试的源码文件（审查者 2017）。
- `scc.py`（Tarjan 求强连通分量）、`matrix.py`（层与层之间的值导入）、`switches.py`（每个 `switch` 的收尾）。
- 在 `web/apps/web` 下 `tsc --noEmit --incremental false --composite false --noImplicitReturns true -p tsconfig.json`，输出写到会话的临时目录，不落任何文件。`TS7030` 一共 12 处（源码 10、测试 2）。同一次输出里另有 58 处 `TS2307`（`./+types/page` 等）与一个页面上的 9 处类型错，是这个工作区没有跑过路由的类型生成（`.react-router/types` 下只有 1 个文件）造成的，属环境，与本条无关。
- 一个 40 行的探针（放在会话的临时目录，不在仓库里）用仓库装着的 `tsc` 5.8.3 编：成员没写全的 `switch`，在返回类型含 `undefined`、返回类型靠推断、返回类型不含 `undefined`、语句式四种形状下，开与不开 `noImplicitReturns` 各报什么。
- 其余是 `grep` 计数与读代码。没有跑项目的测试，没有装依赖、联网、碰容器与 `127.0.0.1:8090`，没有开浏览器；`git status` 只有切片记录。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S17-01 | 成立 | 一般 | 跑（`switches.py`、`tsc` 开 `noImplicitReturns`、探针）；读（列表种类的七个分派点） | 应用源码里实有 36 个 `switch`（审查者 35），带 `never` 的 2 个（`core/hooks/store/use-issues.ts:81`、`core/hooks/use-issues-actions.tsx:78`）、`default` 静默的 11 个、没有 `default` 的 14 个，与原文一致；`web/apps/web/tsconfig.json:14` 关着 `noImplicitReturns`。“14 个都静默返回 `undefined`”要收窄，见下 |
| S17-02 | 成立 | 一般 | 跑（自己重建导入图）；读（`store-context` 一条环的三个文件、`.oxlintrc.json`、`tools/keywords.json`） | 值导入的强连通分量 17 个、84 个文件（应用 11 个 65 个文件，包 6 个 19 个文件），连类型 29 个、302 个文件；层间矩阵逐格对上，逆向的边 64 个文件。数字与原文完全一致。仓库里没有任何环或分层的守卫 |
| S17-03 | 成立 | 一般 | 读（七个附属 store 的核对与写模板、`in-session.ts`、`use-issue-operations.ts`）；`grep` 计数 | `core/store` 里 `captureRead(` 22 处 15 个文件、`isReadCurrent(` 22 处 14 个文件、`assertActive()` 45 处 14 个文件、`throw new SessionChangedError` 96 处 24 个文件；`followInSession(` 112 处 89 个文件、`useDetailScope(` 44 处 43 个文件、`useRefusalToast(` 88 处 87 个文件、提到 `useDetailCommand` 的 7 个文件（含定义它的那一个）。全部对上 |
| S17-04 | 成立 | 一般 | 读（`permission-reads.ts`、十来处调用、资产域的三个文件、M5 设计）；`grep` 计数 | `permissionReads.identity(` 43 处（组件 30、hooks 5、路由 4、store 4），四层链 34 处，拿着 `rootIssueStore` 的非 store 文件 48 个，资产域读工作项根 26 处，全部对上；`identity` 的第三个参数（`core/store/issue/permission-reads.ts:107`）确实没有一句说明。后半条碰着裁定，见下 |
| S17-05 | 成立 | 一般 | 读（`permissions.store.ts:87-190`、`rules.go:49-150`）；`grep` 计数 | `allowPermissions(` 72 处 68 个文件（`issue-layouts` 25 处），其中 65 处的第一个参数是写在调用处的角色列表，另 7 处取自配置（`item.access`、`setting.access`）；以 `5`、`15`、`20` 比角色的文件正好 10 个；服务端的表 83 行、以动作名为键。两处已走偏的例子在各自的切片里已经复核成立（S22-03、S24-04） |
| S17-06 | 成立 | 一般 | 读 | 整个 `web/` 的源码里错误边界只有两处：`web/apps/web/app/root.tsx:115` 与 `core/components/common/layout-error-boundary.tsx:38`（唯一的使用处 `issue-layout-HOC.tsx:61`）。`AppProvider` 在根的 `Outlet` 之下（`app/layout.tsx:16-26`），所以根接住时它连同侧栏一起卸下。没有复现具体的一例，级别与把握照原文 |
| S17-07 | 成立 | 一般 | 读（四种布局的 Props）；`grep` 计数 | `issue-layouts` 下 `displayProperties` 26 个文件、`quickActions` 23、`canEditProperties` 22、`updateIssue` 20、`loadMoreIssues` 15、`issuesMap` 12，对上；`canEditProperties` 在中间组件里确是“声明、解构、传下去”各一次。“漏传不报红”只对可选的成员成立，见下 |
| S17-08 | 成立（只抽读） | 轻微 | 读 | 轻微，照准则不逐项核。抽读的几行属实：`core/store/issue/root.store.ts:225`、`:228` 在构造函数里读 `rootStore.views.fetchView`，`core/store/root.store.ts:96-97` 的次序今天是对的且没有注释；`core/hooks/use-issue-search.ts:41` 的 `new DetailResource`；三个组件引 `@/layouts/default-layout`。一处要改：`WorkspaceIssueQuery` 不是纯别名，它在生成类型上交了 `group_by?: never` 等（`core/services/issue/issue-list.service.ts:11` 起），直接从 `@nerve/api-client` 取只适用于另外两个 |

### S17-01 成立，一句话要收窄

列表种类的分派点逐个读过：`use-issue-layout-store.ts:14-36` 与 `use-issue-list-mount.ts:26-62` 是条件链，新种类落进末尾的“项目页”一支（`target = projectId`、按项目角色放行、`projectIDs = [projectId]`），原文“按项目页的规则取数”属实；`empty-states/index.tsx:38-39` 是 `default: return null`；`ISSUE_STORE_TO_FILTERS_MAP` 是 `Partial<Record>`（`web/packages/constants/src/issue/filter.ts:237`）；对着列表种类写全的 `Record` 一处也没有（`planning-page-layouts.ts:49` 与 `planning-page-domains.ts:48` 只管迭代、模块两个域）；对着布局写全的是 `web/packages/constants/src/issue/layout.ts:9` 与 `quick-add/form/root.tsx:57` 两处，与原文“2 处有守卫”一致。`start_date` 出现在 59 个源码文件里，去掉迭代、模块、规划路径下的是 45 个，与原文的 45 一致。

**要收窄的是“没有 `default` 的那 14 个在枚举多一个成员时静默返回 `undefined`”。** 14 个里形状不一：

- 1 个今天就会报红：`core/services/attachment.service.ts:10` 所在的方法声明了 `Promise<AttachmentPage>`，少一支时是 `TS2366`，与 `noImplicitReturns` 无关（探针的第三种形状，开关都报）。
- 4 个是语句式的（`store/issue/archived/filter.store.ts:151`、`profile/filter.store.ts:162`、`helpers/page-preferences-filter.store.ts:257`、`helpers/base-issues-utils.ts:201`）：多一个成员时是什么都不做，不是返回 `undefined`；打开 `noImplicitReturns` 对它们没有用（探针的第四种形状，开关都不报），要靠 `satisfies never`。
- 2 个对的是 `string`，不是枚举（`home/widgets/empty-states/no-projects.tsx:110`、`workspace/sidebar/helper.tsx:19`），今天打开开关就报。
- 其余 7 个才是原文说的那种：对着封闭的联合、有返回值、返回类型含 `undefined` 或靠推断（`use-page-issue-filters.ts:31`、`use-favorite-item-details.tsx:42`、`onboarding/steps/root.tsx:34`、`workspace-invitations/page.tsx:80` 等）。探针证实：这两种形状关着开关时一个字不报，打开之后都是 `TS7030`。

所以结论不变（36 个里有守卫的只有 2 个加上述 1 个），建议的第 1 步也站得住：全应用打开开关今天只有 12 处 `TS7030`，“小”是对的；但它只管得住有返回值的那一半，语句式的 4 个与 11 个静默的 `default` 仍要逐个改。另外原文把 S22-03 列为“同类”略牵强：那是授权判断按角色写（S17-05 的事），不是并行的表漏项；M6-M8-14 与 S22-04 才是。

### S17-02 成立

17 个分量的构成也逐个看了：13 个是“文件从自己目录的桶文件取兄弟”，另 4 个是 `store-context` 一条（3 个文件）、`sub-issues/issues-list` 三个文件、`views` 的 `actions-host.tsx` 与 `delete-view-modal.tsx`、`utils` 的 `transformation/core.ts` 与 `shared.ts`，与原文一致。开工时的扫描报的 30 个文件确实都是相对路径成的环（`findings.tsv` 里 `no-cycle` 30 行，分在 7 个目录）。逆向的边里，组件对 store 的 36 条取的是 13 个模块（`issue/intake/status.ts` 8、`notification/filters.ts` 7、`issue/intake/filters.ts` 5、`issue/workspace/page-id.ts` 4……），hooks 对组件的 15 个文件里 9 个是为了 `use-detail-scope` 与 `directory-read`，都对上。

试着推翻“环有代价”：打包之后环照样能跑，是不是只是洁癖。推不翻，两点：

- `store-context` 那一条今天就对加载次序敏感：`core/lib/store-context.tsx:25` 在模块求值期 `new RootStore(…)`，而 `core/store/command-palette.store.ts:14` 以值导入它。入口先求值 `store-context` 时没事；哪个模块先以值导入 `root.store` 或 `command-palette.store`，`:25` 就在 `RootStore` 还没初始化时执行。S18-04 已按这一条复核成立。
- “没有值的循环导入”本来就是这个项目自己在阶段评审里用的标准（`docs/v0/M6-cycles-modules/specs/P6b-module-list.md:34` 的 re-70 F3，M6 的 P6b、P7a、P7b 三份阶段记录的“设计质量”一栏），只是一直靠人看。`.oxlintrc.json` 的规则与两段 `overrides` 里没有环与方向的限制，`tools/keywords.json` 的 93 条里没有一条管分层，`tools/` 与工作流里也没有 `madge`、`dependency-cruiser` 一类的检查。

没有“前端允许环”的裁定；总体设计 §0.2、§6.3 的原文也确如审查者所引，只写了后端。

### S17-03 成立

七份核对读过：`comment.store.ts:86-90`、`link.store.ts:27-30`、`relation.store.ts:50-54`、`sub_issues.store.ts:67-70` 是同形的私有方法 `current`，`reaction.store.ts:65-66` 写在行内，`description-versions.store.ts:72-75` 是闭包，`workspace-draft/issue.store.ts:69-72` 叫 `assertCurrent`；内容都是 `isReadCurrent` 不成立就抛，前五个再 `assertProjectReadable`。写的模板（评论、链接、表情）骨架相同、细节各异：评论核两次、链接在跟进里再核两次、表情只核一次，订阅完全不取令牌（`subscription.store.ts:51-68`）。这种“同一件事各写一遍、次数不一”正是原文说的代价。忙碌标记按变量名数到 48 个（原文 51），量级一致。级别照原文：没有一处是今天就错的，错在 S20-02 等各片已经另报。

### S17-04 成立，后半条要负责人点头

前半条（手抄 43 处、第三个参数没有说明、取值不一）属实：带 `true` 的、不带的、按条件给的（`profile`、`!projectId`、`member`、`this.scope.scope === "member"`）都有。试着推翻“传少了会出错”：对只涉及一个项目的读，工作区角色的变化多半会连带改变项目的有效角色，而项目一格的签名里含有效角色（`permission-reads.ts:42-56`），项目的水位照样会动，所以少传 `true` 在这类调用上通常没有后果；真正靠这个参数的是不落在某个项目上的读（草稿、工作区一级）。因此它今天不是缺陷，原文也只把它写成“下一次容易错”，级别“一般”合适。

后半条（“代”与权限水位挂在工作项根上）碰着裁定：`docs/v0/M5-files/M5-design.md:224`（PC3，“`IssueRootStore` 继续唯一管理权限代次”）、`:233`（PC1，“不得另建 Asset 权限观察”）、`:235`（PC2）。审查者引了出处、也写明建议 2 要负责人点头，报法合乎准则；复核只补一句：建议 2 改的是 PC3 的字面，不只是“落点”。

### S17-05 成立

`allowPermissions` 不给 slug 时退回 router store 属实（`permissions.store.ts:94-96`）；已有的按动作命名的判定是 `canCreateProject`（`:132` 起）与迭代、模块各两个，注释指到 `rules.go`。服务端 `issue.delete` 是“管理员，创建者也可以”（`server/internal/modules/access/domain/rules.go:150`），与 S22-03 说的行菜单把“删除”等同于“可编辑”对得上。没有“页面按角色写”或“不下发能力”的裁定（`docs/v0/` 里提到 `allowPermissions` 的都是“显式传 slug”一类的地址规则）。

### S17-06 成立

根的边界接住时渲染的是 `app/error/index.tsx` → `prod.tsx`：整页的 “Looks like something went wrong!” 与 “Go to home”，原文属实。机制在这个仓库里有过实例：M1 的 `docs/v0/M1-frontend-trim/plans/P5-brand.md:521` 就是让一个接口回答空对象、组件渲染时抛错来看这张错误页的。复核时想到一层原文没写的：抛错的若是每个工作区页面都有的部件（侧栏、顶栏），“Go to home” 去的页面同样有它，错误页会反复出现，直到数据变了为止；这与原文一样没有具体的一例，不据此抬级。`docs/v0/` 里没有关于边界放几层的裁定（M8 设计 §14 与 P5 spec §2.13 只管列表布局那一处）。

### S17-07 成立，“漏传不报红”只对可选成员成立

原文点名的四样（`displayProperties`、`quickActions`、`canEditProperties`、`updateIssue`）在每一层中间组件的 Props 里都是必填的（例如 `kanban/default.tsx:47-60`、`list/list-group.tsx:51-55`、`calendar/day-tile.tsx:38-48`、`spreadsheet/spreadsheet-table.tsx:25-31`；`updateIssue` 的类型含 `undefined` 但键必填），漏传一层是编译错。会静默的是声明成可选的那些，今天已经有四个这样一路递下去的：`disableIssueCreation`、`enableQuickIssueCreate`、`quickAddCallback`、`readOnly`。所以代价主要是“约 20 个文件各加一个成员”，由编译器领着改；“那种布局里静默没有这个能力”要以新成员被声明成可选为前提。级别照原文“一般”，把握“中”合适。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”。
