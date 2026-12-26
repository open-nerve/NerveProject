# S28 前端：项目与公共组件

## 1. 范围与读法

被审的树是 `6aa1afaa`。下文 `C/` 指 `web/apps/web/core/components/`。范围是 `C/` 之下的 `project/`、`projects/`、`project-states/`、`labels/`、`dropdowns/`、`core/`、`common/`、`ui/`、`empty-state/`、`modals/`、`breadcrumbs/`、`icons/`。

- **源码全读**：178 个文件、14353 行，逐个读完。其中只算数据、略看的两处：`icons/attachment/setting-icon.tsx` 的 SVG 路径，`ui/loader/` 14 个骨架文件的类名（结构读了，行按 200 列截断显示）。
- **测试**：58 个文件、7388 行，文件名与用例名全看；全读约 2600 行（三分之一强），共 18 份：
  - `project/`：`form.test.tsx`、`fake-cover-page.tsx`、`card.test.tsx`、`archive-restore-modal.test.tsx`、`project-roles.test.tsx`、`applied-filters/root.test.tsx`、`settings/use-feature-toggle.test.tsx`、`settings/use-project-membership-changes.test.ts`；`project-settings-member-defaults.test.tsx` 读了前 60 行。
  - `dropdowns/`：`basic-dropdowns.test.tsx`、`member/base.test.tsx`。
  - `labels/label-drag-n-drop-HOC.test.tsx`；`project-states/use-state-changes.test.ts`、`options/delete.test.tsx`。
  - `core/modals/existing-issues-list-modal.test.tsx`、`fake-issue-selection.tsx`；`modals/work-item-level.test.tsx`；`ui/shared-feedback.test.tsx`。
  - 其余 40 份只看了用例名（`dropdowns/date.test.tsx`、`cycle/dropdown.test.tsx`、`module/dropdown.test.tsx`、`projects/create/root.images.test.tsx` 等）。
- **走出切片看的**（只为核对本片的调用，发现记在代码所在处）：
  - `web/packages/ui/src/`：`dropdowns/custom-search-select.tsx`（按关键词读）、`modals/modal-core.tsx`、`modals/alert-modal.tsx`、`content-wrapper/content-wrapper.tsx`、`dropdowns/context-menu/root.tsx`（按关键词读）。
  - `web/packages/propel/src/`：`button/button.tsx`、`popover/root.tsx`、`emoji-icon-picker/emoji-picker.tsx:100-135`；它依赖的 Base UI 的 `useDismiss.js`（`node_modules`，核 Escape 的传播）；pragmatic-drag-and-drop 的 `element-adapter.js:228-235`。
  - `web/apps/web/core/`：`store/member/project/project-member.store.ts:92-145`、`project-member-filters.store.ts`、`store/member/utils.ts:150-171`、`store/state.store.ts:106-223`、`store/label.store.ts:175-205`、`store/project/project_filter.store.ts:137-160`、`store/user/permissions.store.ts:68-114`、`lib/in-session.ts`、`lib/place-between.ts`、`hooks/use-keypress.tsx`、`components/issues/issue-detail-widgets/directory-read.tsx:1-40`、三个设置页（`settings/projects/[projectId]/{page,members/page}.tsx`）。
  - `web/packages/utils/src/{project,filter,datetime}.ts` 的相关函数，`web/packages/constants/src/{filter,issue/common}.ts`，`web/packages/i18n/src/locales/{en,zh-CN}/project-settings.json`。
  - `server/internal/modules/project/adapter/postgres/queries/labels.sql:66-72`、`domain/project.go` 的标识规则；`e2e/stories/project/{p1-create-project-page,p7-labels-page}.spec.ts` 的相关段。
- **跑过的**：没有跑测试；本片的结论都由读代码得出，可疑的一处（Escape）靠读 Base UI 的源码排除。用 `git log -S`、`git show d3ef10f52` 查过一处行为的来历（S28-02）。
- **静态扫描**：`findings.tsv` 里本片 29 条：圈复杂度 13 条、函数过长 6 条、非空断言 8 条、`any` 2 条。非空断言逐条看过，都在前面判过空（`description-versions/root.tsx:109`、`existing-issues-list-modal.tsx:207`、`modals/work-item-level.tsx:125`，其余在测试替身里），是噪声；`any` 两条在 `common/empty-state.tsx:15,17`（图片与图标的类型），记进 S28-11；复杂度与过长并入 S28-05、S28-07。`clones.txt` 里本片 1 段（`dropdowns/priority.tsx:177-219 ~ :257`），见 S28-05；扫描没有报出的四对近乎逐行相同的筛选组件见 S28-06。

## 2. 结论

这一片分成明显的两层：M3 之后重写过的部分（项目的表单与对话框、成员角色规则、状态与标签的修改、“添加已有”的选择框、各下拉框的键盘与读屏名字）守卫严密、注释写明了出处，会话核对与“请求在路上时关不掉”的规则贯彻得很一致，没有找到会丢数据、越权或卡死的缺陷；从 Plane 原样留下的部分（筛选、排序、骨架、三个公共目录）则带着拷贝的代码与几处小的行为错误。最要紧的三件事：删除带子标签的标签时确认框不提示子标签一并删除（S28-01，不可恢复）；工作项属性的六个下拉框各自拷贝同一副骨架，已经漂移（S28-05）；公共组件没有分层规则，应用内四个公共目录加三套组件库里同一种东西有几份（S28-06）。在这一片上继续迭代是放心的，但每加一个下拉框、空状态或筛选项之前，值得先把 S28-05、S28-06 的规则定下来，否则份数还会增加。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S28-01 | 一般 | 缺陷 | 高 | 删除带子标签的标签时，确认框只说删这一个标签；子标签随之一起删除并从全部工作项摘下，没有提示，也不能恢复 |
| S28-02 | 一般 | 缺陷 | 中 | 成员页上“项目负责人”“默认负责人”两个选择器的候选，跟着下方成员列表的角色筛选与排序走 |
| S28-03 | 一般 | 缺陷 | 高 | 项目列表的筛选切换逻辑在桌面与手机两个页头各写一份，并原地改 store 的数组；手机版漏了“创建时间”的单选与自定义日期的互斥 |
| S28-04 | 一般 | 缺陷 | 中 | 项目卡片右键菜单的“在新标签页打开”只给非成员，成员没有；右键菜单又挡掉了浏览器自己的菜单 |
| S28-05 | 一般 | SOLID | 高 | 工作项属性的六个下拉框各自拷贝同一副骨架，已经漂移：`priority.tsx` 三个按钮逐行相同而文字来源不一，优先级与项目两个漏了“手机上不聚焦搜索”，一条没人读的 prop 链有 37 处 |
| S28-06 | 一般 | 架构 | 高 | 公共组件没有分层规则：应用内四个公共目录加三套组件库，同一种东西有几份（空状态 7 个、同名的 `ContentWrapper` 2 个、筛选组件 4 对近乎逐行相同） |
| S28-07 | 一般 | SOLID | 高 | 几个三百行上下的组件把几种职责写在一个函数里：`ProjectCard` 每张卡挂三个弹窗、同一操作的条件写两遍；`ProjectDetailsForm` 把权限复核、封面草稿、提交锁与表单写在 314 行里 |
| S28-08 | 轻微 | 架构 | 高 | 目录归属与依赖方向：`project/` 与 `projects/` 互相引用；通用的下拉框与筛选依赖 `issues/` 之下的文件；`project-states`、`labels` 经自己的桶文件自引用 |
| S28-09 | 轻微 | 缺陷 | 高 | 状态拖放的几处小问题：放回原处也发一次 PATCH；编辑之后能否再拖，靠 `move` 每次渲染都是新函数；遗留的 ref、重复的 DOM id、走不到的空组提示 |
| S28-10 | 一般 | 测试 | 高 | 测试有两代写法并存：旧一代在 node 里以替身收 props、把 hook 当普通函数调，两份文件自己模拟 React 的 hooks；`MemberSelect`、筛选切换、标签拖放的判定没有单测 |
| S28-11 | 轻微 | 清理 | 高 | 清理项合并：没人读的 props 与类型、误导的名字与注释、走不到的分支、骨架里每次渲染取随机数、多余的 memo |

### S28-01 删除带子标签的标签时，确认框不提示子标签一并删除

- **位置**：
  - `C/labels/delete-label-modal.tsx:46-61`（确认框的标题与正文）
  - `C/labels/project-setting-label-group.tsx:65-73`（标签组的菜单“删除标签”，交给同一个确认框）
  - `web/packages/i18n/src/locales/en/project-settings.json:73`、`zh-CN/project-settings.json:73`（正文的文案）
  - 服务端的行为：`server/internal/modules/project/adapter/postgres/queries/labels.sql:66-72`；前端 store 的说明 `web/apps/web/core/store/label.store.ts:198-205`
- **现状与证据**：
  - 服务端删除一个标签时把它与它之下未删除的标签一起软删除：`WHERE (id = sqlc.arg(id) OR parent_id = sqlc.arg(id)) AND deleted_at IS NULL`，返回的 id 用来从工作项上摘下它们（该语句上方的注释；M3 设计 3.16“删除父标签时子标签一起软删除”，M4/P1a spec `:185`“删除标签从工作项上摘下它和它的子标签”）。
  - 设置页上有子标签的标签显示为一组（`project-setting-label-list.tsx:126-139`），组的菜单里有“删除标签”，它与单个标签的删除共用 `DeleteLabelModal`，正文只有一句：“确定要删除 {name} 吗？这个标签将从全部工作项和按它筛选的视图中移除。”（英文同义）。`{name}` 是组的名字。
  - 页面上没有恢复已删除标签的入口。
- **触发条件与后果**：管理员在一个有 N 个子标签的组上点“删除标签”并确认，他读到的是删一个标签；实际 N+1 个标签全部删除，并从用到它们的全部工作项上摘下。之后只能逐个重建标签、逐个工作项重新贴。发生的机会不多（要有标签组、要去删组），但一旦发生就是不可恢复的、没有预告的损失，所以记“一般”而不是“轻微”。
- **建议**：`DeleteLabelModal` 收到的标签有子标签时（`getProjectLabelsTree` 里它的 `children.length`，或由 `ProjectSettingLabelGroup` 传一个数），正文换成带个数的一句（两种语言各加一个键，如“它之下的 {count} 个标签也会一起删除”）。工作量 小。
- **裁定核对**：M3 设计 3.16（`M3-design.md:520`）定了连带删除，这是服务端的规则，不是问题；P11 spec（`M3-workspace-project/specs/P11-web-states-labels-and-cleanup.md`）改过这个确认框的忙碌与关闭，没有提到正文要不要说明连带。没有找到“文案不必说明”的裁定。

### S28-02 负责人与默认负责人的候选跟着成员列表的筛选走

- **位置**：
  - `C/project/member-select.tsx:38-63`（候选取自 `getFilteredProjectMemberIds(projectId)`）
  - `web/apps/web/core/store/member/project/project-member.store.ts:134-143`、`store/member/utils.ts:150-171`（按 `filters.roles` 筛、按 `order_by` 排）
  - `C/project/member-list.tsx:61-73`（成员列表的角色筛选写进同一个 `filtersMap[projectId]`）
  - `web/apps/web/app/(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/members/page.tsx:58-59`（两者在同一页，上下相邻）
- **现状与证据**：项目设置的成员页，上半是 `ProjectSettingsMemberDefaults`（负责人、默认负责人两个 `MemberSelect`），下半是 `ProjectMemberList`（带“角色”筛选与列头排序）。`MemberSelect` 的候选是“成员页此刻列出的成员，去掉访客”：`getFilteredProjectMemberIds` 先按列表的角色筛选过滤，再按列表的排序排。筛选存在 store 里（按项目 id），离开页面再回来还在。
- **触发条件与后果**：管理员在成员列表上选了角色筛选“管理员”，再打开上方的“项目负责人”，候选里只有管理员，普通成员不见了；选了“访客”，候选只剩“无”。清掉筛选才恢复。不丢数据，但要选的人“找不到”，而页面上看不出两处有关联。
- **建议**：`MemberSelect` 改读 `getProjectMemberIds(projectId, false)`（不含访客、不受列表筛选，调用者在前、其余按显示名）。工作量 小。
- **裁定核对**：这是 M3/P10 有意保留的旧行为，不是疏漏：提交 `d3ef10f52` 的说明写“the select keeps its own guest filter, since getProjectMemberIds(projectId, false) orders the members otherwise and ignores the page's role filter”，即当时为了与改动前（Plane 的 `projectMemberIds`，本来就带着列表的筛选）逐项相同而没有换。M3 设计 7.6 只说“从项目中不是访客的成员里选”，没有说要跟随列表的筛选；`docs/v0` 里没有别的裁定。我认为保留的是 Plane 的一个缺陷而不是一条规则，所以照报；是否算有意，把握记“中”。

### S28-03 项目列表的筛选切换写了两份，并在组件里原地改 store 的数组

- **位置**：
  - `C/project/filters.tsx:38-59`（桌面页头的 `handleFilters`）
  - `C/projects/mobile-header.tsx:39-55`（手机页头的 `handleFilters`）
  - 两者都挂着：`web/apps/web/app/(all)/[workspaceSlug]/(projects)/projects/(list)/layout.tsx:17`、`(detail)/archives/layout.tsx:17`
- **现状与证据**：
  - 两个函数都以 `let newValues = filters?.[key] ?? []` 取到 store 里的 observable 数组，随后 `push`、`splice` 原地改它，再把同一个数组交给 `updateFilters`。改动发生在组件里、action 之外（开发模式下 MobX 会在控制台警告），store 的 `updateFilters`（`project_filter.store.ts:152-160`）拿到的已经是改过的值。
  - 两份并不相同。桌面版对 `created_at` 多两条规则：选一个预设时替换而不是追加（`:51` `newValues = [value]`），加入自定义日期时先清掉预设（`:43`）。手机版没有这两条（`:43-51`）。而“创建时间”一节的选项是单选的样子（`C/project/dropdowns/filters/created-at.tsx:72,79` 的 `multiple={false}`）。
- **触发条件与后果**：窄屏下（`md:hidden` 的手机页头）在“创建时间”里先点“今天”再点“最近 7 天”，两个都被选中，上方出现两个条件；`shouldFilterProject`（`web/packages/utils/src/project.ts:45-50`）对 `created_at` 的每一项取“且”，结果按最窄的一项筛，与桌面上“换成另一项”不同。预设与自定义日期也能同时存在。
- **代价**：下一次给项目筛选加一个键或改一条互斥规则，要改两处，漏一处就是上面这种不一致；规则写在组件里，store 的测试也测不到它。
- **建议**：把“切换一个筛选值”做成 `ProjectFilterStore` 的一个 action（如 `toggleFilter(workspaceSlug, key, value)`，在里面算出新数组，不改旧数组），两个页头只调它；顺带给它一份表驱动的测试（预设单选、自定义与预设互斥、数组的增删）。工作量 小到中。
- **裁定核对**：总体设计 7.7 说项目列表的筛选按工作区 id 存（`project_filter.store.ts` 照做了），没有说切换的规则放在哪里；M3 的 spec、plane-diff 里没有关于手机页头的裁定。

### S28-04 项目卡片的“在新标签页打开”只给非成员

- **位置**：`C/project/card.tsx:102-108`；右键菜单的挂载 `:164`；`web/packages/ui/src/dropdowns/context-menu/root.tsx:65-78`
- **现状与证据**：菜单项 `open-new-tab` 的条件是 `shouldRender: !isMemberOfProject && !isArchived`，与它上面的“加入”同一个条件。它打开的是 `/{slug}/projects/{id}/issues`（`:83-85`）。`ContextMenu` 在卡片上监听 `contextmenu` 并 `preventDefault`，所以在卡片上右键得到的是这个菜单，不是浏览器自己的。
- **触发条件与后果**：项目的成员在卡片上右键，没有“在新标签页打开”，也没有浏览器的“在新标签页中打开链接”；只剩按住 Ctrl/⌘ 点击。不是成员的人却有这一项，打开的是一个他进不去、只显示“加入项目”的页面。条件看起来写反了（应是成员才有）。影响小，一行可改。
- **建议**：条件改为 `isMemberOfProject && !isArchived`；`card.test.tsx` 的菜单断言加上这一项。工作量 小。
- **裁定核对**：M3 设计 7.6“项目列表”一条只说“加入”对非成员显示；plane-diff 与 M3 的 spec 里没有这一项的说明。这一行自分叉以来没有改过，估计是 Plane 的原样；没有去主检出核对 Plane 的源码（准则不许），所以“是否有意”把握记“中”。

### S28-05 工作项属性的六个下拉框各自拷贝同一副骨架，已经漂移

- **位置**：
  - 骨架（`CustomSearchSelect` 的同一组参数与“读屏前缀 + 按钮内容 + 读屏的值”三段）：`C/dropdowns/state/base.tsx:120-146`、`cycle/base.tsx:136-168`、`module/base.tsx:140-175`、`member/base.tsx:162-193`、`priority.tsx:343-379`、`project/base.tsx:143-162`
  - `C/dropdowns/priority.tsx:52-137`、`:139-221`、`:223-301`（三个按钮组件；`clones.txt` 报的 `177-219 ~ 257` 是其中一段）
  - 日期的两份：`C/dropdowns/date.tsx:90-107,128-158,175-187` 与 `date-range.tsx:115-132,188-215,232-244`
  - 没人读的 prop：`C/dropdowns/buttons.tsx:21,36`，`date.tsx:40,69,116`，`date-range.tsx:55,91,146`，`state/base.tsx:32,61,82`，`member/base.tsx:40,65,104`，`priority.tsx:35,49,324,368`，`member/dropdown.tsx:22`
- **现状与证据**：
  - 六个下拉框的结尾是同一段：`customButtonClassName`、`className="h-full shrink"`、`optionsClassName="w-48"`、`searchPlaceholder`、`noResultsMessage`、`loadingMessage`、`popperModifiers=[preventOverflow 12]`，四个还带 `options={isInitializing ? undefined : readStatus ? [] : options}`、`footerOption={readStatus}`。没有一个共用的壳，每份各写一遍。
  - 已经漂移的三处：
    1. **手机上不聚焦搜索**。`focusSearchOnOpen={!isMobile}` 在 state、cycle、module、member 四个里有（`state/base.tsx:144` 等），`priority.tsx` 与 `project/base.tsx` 没有；`CustomSearchSelect` 的缺省是 `true`（`web/packages/ui/src/dropdowns/custom-search-select.tsx:64`）。所以手机上打开优先级或项目的列表，搜索框取得焦点，软键盘弹出盖住列表——正是 `member/base.tsx:188` 的注释说要避免的情形。
    2. **文字的来源**。`priority.tsx` 的三个按钮里，提示一处读 `t(priorityDetails?.key ?? "none")`（`:166`，经翻译），两处读 `priorityDetails?.title`（`:80`、`:244`，常量表里的英文）；按钮上的字一处回落到 `placeholder`（`:128`），两处回落到 `t("common.priority") ?? placeholder`（`:212`、`:292`，`placeholder` 永远轮不到）。三个按钮只有外层的类名不同。成员用 `t("search")`、`t("loading")`，其余用 `t("common.search.label")`、`t("common.loading")`。
    3. **`renderByDefault` / `renderToolTipByDefault`**。这条 prop 从调用方一路传到 `DropdownButton`，在那里被丢弃（`buttons.tsx:36` 解构成 `_renderToolTipByDefault`）；`priority.tsx` 的三个按钮声明了也不读。全应用非测试代码里有 37 处在传或声明它（`issues/issue-layouts/properties/all-properties.tsx` 7 处、`workspace-draft/draft-issue-properties.tsx` 6 处等）。`DropdownButton` 的 7 个调用方全部传 `presentation`，它的另一支（`buttons.tsx:57-59`，真的 `<Button>`）与随之而来的 `ButtonHTMLAttributes`（`member/base.tsx:96,105` 传进去的 `disabled`、`tabIndex` 就这样被丢掉）已经走不到。
  - `date.tsx` 与 `date-range.tsx` 的触发按钮、`Popover` 的开关与焦点归还、清除按钮三段逐行相同（约 70 行）；`date-range.tsx` 的圈复杂度 44 主要来自 20 多个带缺省值的 props，逻辑本身不复杂。
- **代价**：下一次要改这些下拉框共有的行为（手机上的焦点、列表离窗口的边距、读失败时的显示、读屏的命名方式），要改 6 处，漏改的那一处就是一条像上面第 1 点那样只在某个下拉框上出现的差异；加第七个属性下拉框时又要拷一份。`priority.tsx` 要加一种按钮样式或改一处文字，要在三个函数里各改一次。
- **建议**：
  1. 在 `C/dropdowns/` 里加一个壳（比如 `PropertySelect`）：收 `label`（读屏前缀）、`content`、`spokenValue`、`options`、`read`（`isInitializing`、`readStatus`、`onOpen`）与 `TDropdownProps`，里面写那一段 `CustomSearchSelect`，`focusSearchOnOpen={!isMobile}` 只写一次。六个下拉框各自只剩“算出 options 与按钮内容”。
  2. `priority.tsx` 的三个按钮并成一个，外层类名按 `buttonVariant` 取；文字统一经 `t()`。
  3. 删掉 `renderByDefault` / `renderToolTipByDefault` 整条链与 `DropdownButton` 的非 `presentation` 一支。
  4. `date.tsx`、`date-range.tsx` 共用一个“触发按钮 + Popover + 清除”的壳。
  工作量 中（第 3 条单独做是 小）。
- **裁定核对**：M3/P10 spec 第 3 节第 3 条与 M4 设计 7.5 定了“一个原生触发按钮、内容只是呈现”的形状（已做到，`presentation` 就是它）；`focusSearchOnOpen` 在 P10 spec 里只为成员下拉框写了，没有说别的不要。常量表里优先级的英文 `title` 属于“翻译补全”，M8 设计 `:11` 与 `:651`（M1-6）已登记到 v0 之后，这里只把它当作三份拷贝不一致的证据，不另报。

### S28-06 公共组件没有分层规则，同一种东西有几份

- **位置**（按“同一种东西”分组）：
  - **空状态 7 个**：`C/common/empty-state.tsx`（`EmptyState`，7 个调用方）、`C/empty-state/detailed-empty-state-root.tsx`（`DetailedEmptyState`，3 个）、`simple-empty-state-root.tsx`（`SimpleEmptyState`，5 个）、`section-empty-state-root.tsx`（`SectionEmptyState`，1 个）、`C/ui/empty-space.tsx`（`EmptySpace`，1 个），加 `@nerve/propel/empty-state` 的 `EmptyStateDetailed`、`EmptyStateCompact`（应用里 23 个文件导入）。应用里的 `DetailedEmptyState` 与 propel 的 `EmptyStateDetailed` 只差词序。
  - **同名的 `ContentWrapper` 2 个**：`C/core/content-wrapper.tsx:16`（页面的滚动区，21 个文件导入）与 `web/packages/ui/src/content-wrapper/content-wrapper.tsx:20`（带内边距的 `Row`，7 处用，本片的 `project/card-list.tsx:12`、`ui/loader/layouts/kanban-layout-loader.tsx:10` 在内）。名字相同，行为不同。
  - **筛选组件 4 对**：`C/common/applied-filters/date.tsx` 与 `C/project/applied-filters/date.tsx`（63/62 行，差 15 行）、`common/applied-filters/members.tsx` 与 `project/applied-filters/members.tsx`（63/62 行，差的 9 行只是语句次序与一个 `aria-hidden`）、`common/filters/created-at.tsx` 与 `project/dropdowns/filters/created-at.tsx`（89/89 行）、`common/filters/created-by.tsx` 与 `project/dropdowns/filters/members.tsx`（118/121 行）。导出的名字也相同（`AppliedDateFilters`、`AppliedMembersFilters`、`FilterCreatedDate`）；切片之外还有第三份（`C/planning/applied-date-filters.tsx:28`、`C/modules/applied-filters/members.tsx:26`）。每一对的实质差别只是读哪张常量表、文字经不经 `t()`。
  - **取色的弹层 2 种写法**：`C/labels/create-update-label-inline.tsx:80-123` 直接用 Headless UI 的 `Popover` 加 `Transition`（44 行），`C/project-states/create-update/form.tsx:78-90` 用 `@nerve/ui` 的 `Popover`（13 行），里面是同一个 `ColorPicker`。
  - **组件库三套**：`@nerve/ui`（应用的非测试代码里 276 个文件导入）、`@nerve/propel/*`（Plane 的 propel 的本地副本）、`@makeplane/propel/*`（npm 上的 0.3.0），另有 29 个文件直接用 `@headlessui/react`。同一个组件在两套里各有一个的：`Tooltip`（`@makeplane/propel/components/tooltip` 57 个文件，`@nerve/propel/tooltip` 在应用的非测试代码里 0 个、只被 propel 自己与一份测试用）、`Pill`（`@makeplane/propel/components/pill` 6 个文件、`@nerve/propel/pill` 2 个，本片的 `dropdowns/member/base.tsx:15` 与 `project/applied-filters/root.tsx:8` 各用一边）。图标四个来源（按导入的文件数）：`@makeplane/propel/icons`（318）、`@nerve/propel/icons`（40）、`lucide-react`（27）、`C/icons/attachment/setting-icon.tsx`（1 个手写的 SVG，带自己的 `types.d.ts`）。
  - **三个公共目录的归属看不出规则**：`core/` 里有通用的（`app-header`、`page-title`、`render-if-visible-HOC`、`list/`），也有属于某个功能的（`description-versions/` 是工作项描述的版本、`modals/existing-issues-list-modal.tsx` 是工作项的选择框、`sidebar/` 是迭代与模块的进度）；`common/` 里同样两种都有（`quick-actions-helper.tsx` 认识迭代、模块、视图三种菜单，`applied-filters/`、`filters/` 只有视图在用）；`ui/` 里是 14 个按功能写的骨架（迭代、模块、收集箱、视图、API 令牌、Webhook）加两个零散组件。
- **代价**：下一次要加一个空状态、一个骨架或一个弹层时，没有地方说该用哪一个，于是多半再写一个或拷最近的一份（四对筛选组件、两种取色弹层就是这样来的）；要统一改一种东西的样子（比如空状态的插图大小）要找 7 处。同名的 `ContentWrapper` 容易导错，导错了类型检查不报、布局才看得出。把属于功能的代码放在 `core/`、`common/` 里，改迭代的进度时要到“公共”目录里去改，而真正公共的东西反而不好找。
- **建议**（都不必一次做完，先定规则）：
  1. 写一页约定（放 `docs/` 或 `C/README`）：新代码的基础控件用哪一套库（看现状应是 `@makeplane/propel` 的控件 + `@nerve/ui` 的选择与弹窗），哪一套只读不加；`core/`、`common/`、`ui/` 合成一个公共目录，属于功能的搬回功能目录（`description-versions/` → `issues/`，`core/sidebar/` → `planning/`，`ui/loader/` 的各份 → 各自的功能）。
  2. 顺手可做的合并：四对筛选组件各并成一个（常量表与标题作参数）；`common/empty-state.tsx`、`ui/empty-space.tsx` 换成 propel 的空状态；两个 `ContentWrapper` 改掉一个的名字（应用里的叫 `PageScrollArea` 之类）；标签表单的取色弹层改用 `@nerve/ui` 的 `Popover`。
  工作量：约定 小，合并 中，搬目录 中到大（多为移动文件）。
- **裁定核对**：`docs/v0/frontend-changes.md:17,20` 只记了三套库各自的来历（Plane 的 `ui`、`propel` 包照搬，`@makeplane/propel` 0.3.0 锁定版本），总体设计 `:654` 只说 `@nerve/ui` 不依赖 i18n；没有找到“哪一套用于什么”的裁定。M8 设计 `:11` 把“对用户无感的重构”划到 v0 之后，所以这一条是为下一轮迭代记的，不挡发布。包本身的评价属于 S31、S17，这里只记本片目录里看得到的部分。

### S28-07 几个三百行上下的组件把几种职责写在一个函数里

- **位置**：
  - `C/project/card.tsx:50-356`（`ProjectCard`，函数 291 行，复杂度 24）
  - `C/project/form.tsx:48-372`（`ProjectDetailsForm`，函数 314 行）
  - `C/project/add-project-members-modal.tsx:48-284`（218 行）、`C/core/modals/existing-issues-list-modal.tsx:71-318`（247 行，复杂度 27）、`C/core/description-versions/modal.tsx:46-256`（204 行，复杂度 28）
- **现状与证据**：
  - **`ProjectCard`**：一张卡片里有右键菜单的定义（`:87-130`）、三个弹窗（删除、加入、恢复，`:135-158`）、封面与名字、成员头像、收藏星、卡片底部的一排操作（`:284-351`）。两个后果：
    1. 每张卡片都挂着三个弹窗组件。`DeleteProjectModal` 不开也会跑 `useForm`、`useNavigate`、`useParams`（`delete-project-modal.tsx:46-59`）；列表里有 100 个项目就是 300 个弹窗实例。
    2. “设置”“加入”“恢复”“删除”四个操作各出现两次（菜单里一次、卡片上一次），条件各写一遍：设置在菜单里是 `!isArchived && (hasAdminRole || hasMemberRole)`（`:93`），在卡片上是 `isMemberOfProject && (hasAdminRole || hasMemberRole)` 且在 `!isArchived` 一支里（`:317-318`）。今天两处等价（`card.test.tsx` 把两处并排断言），但要靠读两段才能确认；S28-04 的那个条件就是只在菜单一处的。
  - **`ProjectDetailsForm`**：一个函数里有四套守卫（`canEdit` 的权限复核 `:52-62`、`pending` 的提交锁 `:65,96-114`、`life` 的挂载标记 `:66-73`、封面草稿 `draft` 的 `canSubmit`/`capture` `:63,100-110`），再加 240 行字段。另外：
    - 页面已经算好 `isAdmin` 传进来（`settings/projects/[projectId]/page.tsx:32,42`，`allowPermissions([ADMIN], PROJECT, …)`），表单里 `canEdit` 又用同一个函数重算一遍并与字面量 `20` 比较（`:59`）；`allowPermissions` 内部读的正是 `getProjectRoleByWorkspaceSlugAndProjectId`（`permissions.store.ts:107`），两者是同一个判断。
    - 表单直接从 `StoreContext` 取根 store，读 `root.issue.active`、`root.issue.permissionReads`（`:51,56,99,105`）：项目的设置表单依赖工作项的根 store。
  - 后三个文件各是“状态机 + 视图”写在一起：`existing-issues-list-modal.tsx` 的选择、证明、提交与确认（`:98-168`）与 150 行界面；`description-versions/modal.tsx` 的恢复、复制、重试三个异步动作（`:62-128`）与界面；`add-project-members-modal.tsx` 的候选项构造（`:112-140`）与表单。
- **代价**：下一次给项目卡片加一个操作（比如“归档”），要在菜单与卡片两处各加一次、各写一遍条件，并给每张卡片再加一个弹窗实例。下一次给 general 页加一个字段或改一条权限，要先读懂四套守卫各管什么；`canEdit` 与 `isAdmin` 改了一处忘了另一处，表单会出现“能看见按钮但提交被悄悄丢掉”（`:96` 的 `return` 没有任何提示）。
- **建议**（小而可行的）：
  1. `ProjectCard`：把操作做成一张表（键、标题、图标、条件、动作），菜单与卡片底部都从它渲染；三个弹窗提到 `ProjectCardList`，由“选中的项目 + 哪个弹窗”一个状态驱动。工作量 中。
  2. `ProjectDetailsForm`：`canEdit`、`pending`、`life` 与 `current()` 收进一个 `useProjectSettingsSubmit(project, workspaceSlug)`，表单只拿 `editable`、`submit`、`busy`；去掉 `isAdmin` prop 或去掉内部重算，二选一；`20` 换成 `EUserPermissions.ADMIN`。工作量 小到中。
  3. `existing-issues-list-modal.tsx` 的 `:98-168` 提成 `useIssueSelection`；其余两个不急。
- **裁定核对**：`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md:19` 的“文件约 400 行以内”这几个文件都没有超过；准则第 4 节把“组件三百行以上”列为单一职责的线索。M5 的封面（`M5-files/specs/P6-profile-upload.md` 一线）要求封面与表单同一次 PATCH，这解释了草稿为什么与表单在一起，但不要求四套守卫写在组件体里。没有找到相反的裁定。

### S28-08 目录归属与依赖方向

- **位置**：
  - `project/` 与 `projects/` 互相引用：`C/projects/create/root.tsx:11-13` 引 `project/create/{common-attributes,header,project-create-buttons}`；这三个文件又引 `projects/create/use-create-project` 的类型（`project/create/header.tsx:17`、`common-attributes.tsx:16`、`project-create-buttons.tsx:11`）；`C/project/create-project-modal.tsx:15` 引 `projects/create/root`；`projects/create/use-create-project.ts:11` 引 `project/project-refusal`；`C/project/member-list-item.tsx:13` 引 `projects/settings/useProjectColumns`，后者（`:11-18`）再引 `project/` 的三个文件。
  - 通用组件依赖功能目录：`C/dropdowns/{member,state}/dropdown.tsx:8`、`{cycle,module}/dropdown.tsx:4` 引 `@/components/issues/issue-detail-widgets/directory-read`（它又取 `useIssueDetail` 的根 store）；`C/modals/work-item-level.tsx:11` 引同目录的 `use-detail-scope`；`C/project/filters.tsx:16`、`project/dropdowns/filters/*.tsx`、`common/filters/*.tsx`、`projects/mobile-header.tsx:16` 引 `@/components/issues/issue-layouts/filters` 的 `FilterHeader`、`FilterOption`、`FiltersDropdown`。
  - 桶文件自引用：`C/project-states/` 的 `root.tsx:11`、`group-list.tsx:12`、`group-item.tsx:18`、`state-list.tsx:10`、`state-item.tsx:18`、`create-update/create.tsx:13`、`create-update/update.tsx:12` 都从 `@/components/project-states`（自己的 `index.ts`）导入兄弟文件；`C/labels/project-setting-label-list.tsx:21` 同样从 `@/components/labels` 导入。
- **现状与证据**：创建项目的表单一共 9 个文件，3 个在 `project/create/`、6 个在 `projects/create/`，是 Plane 的 `core/` 与 `ce/` 两套目录合并之后留下的形状，没有规则说新文件该放哪一边。`directory-read.tsx` 是“下拉框打开时读一次目录”的通用小工具，住在工作项详情的部件目录里；`FilterHeader` 等是通用的筛选部件，住在工作项布局的目录里。桶文件自引用构成模块环（`index.ts` → `create.tsx` → `index.ts`），今天不出错是因为被引的名字都只在渲染时才用。
- **代价**：改创建项目的表单要在两个目录里找文件；挪动或改名 `issues/issue-detail-widgets/`、`issues/issue-layouts/filters/` 会连带改到成员、状态、迭代、模块四个下拉框与项目、视图的筛选；桶文件的环在有人给其中一个模块加顶层副作用（或换打包方式）时会变成“导入的是 undefined”。仓库里没有前端的环检查（`.oxlintrc.json` 没有 `import/no-cycle`）。
- **建议**：`projects/` 并进 `project/`（纯移动）；`directory-read.tsx`、`use-detail-scope.ts` 移到 `core/lib/` 或 `dropdowns/`，筛选的三个部件移到公共目录；`project-states`、`labels` 内部改用相对路径导入，桶文件只给外面用。工作量 小到中。
- **裁定核对**：总体设计 `:27` 的“没有循环依赖”写的是后端；前端没有对应的裁定或守卫。环与包的边界整体归 S17，这里只列本片里的实例。

### S28-09 状态拖放的几处小问题

- **位置**：`C/project-states/state-item.tsx:47-92,95,106`；`C/project-states/group-item.tsx:33,40,43,86-94`；`web/apps/web/core/store/state.store.ts:175-181`
- **现状与证据**：
  1. **放回原处也发请求**。状态的一行既是可拖的元素又是放下的目标，`dropTargetForElements` 没有 `canDrop`（`:62-90`），放下时一律 `move(sourceData.id, group, destinationData.id, …)`（`:87`）。把一行拖起来又放回自己身上，`moveState` 照样算出一个新的 `sequence` 并发 PATCH（`state.store.ts:179-180`，`placeAt` 在“自己与相邻一项之间”取中点，次序不变而值变了）。标签一侧有这层保护（`labels/label-utils.ts:68` 的 `getCanDrop` 不许放在自己身上，`label.store.ts:183` 不变时不发）。后果只是多一次写与一条没有意义的更新记录。
  2. **重新登记靠巧合**。编辑一行时组件整个换成表单（`:95`），关闭后原来的元素是新的 DOM 节点，需要重新登记拖放。effect 的依赖里没有 `updateStateModal`（`:92`），它之所以会重跑，是因为 `useStateChanges()` 每次渲染都返回新对象、`move` 每次都是新函数（`use-state-changes.ts:36-50`）——于是每次渲染都注销再登记一遍。`:53` 的注释说了“每次运行重新登记”，没有说它依赖 `move` 不稳定。哪天有人给 `useStateChanges` 加上 `useMemo`，取消编辑之后那一行就拖不动、也接不住别的行。标签的 HOC 用“把手元素放进 state”解决了同一件事（`labels/label-drag-n-drop-HOC.tsx:65-66,159`，并有测试）。
  3. **遗留**：`group-item.tsx:33,43` 的 `dropElementRef` 只赋值不读；`:94` 的 `id="group-droppable-container"` 五个组各一个，DOM 里 id 重复、没有人读它；`:40,86-91` 的空组提示在服务端“每组至少一个状态”（M3 设计 3.17）之下走不到。`state-item.tsx:106` 对不能改的成员（`disabled`）仍显示 `cursor-grab`。
- **建议**：给放下的目标加 `canDrop: ({ source }) => source.data.id !== state.id`；effect 的依赖加上 `updateStateModal`（或照标签的做法以元素为依赖），把 `move` 从依赖里拿掉（用 ref 持最新的）；删去遗留的三处，`cursor-grab` 加上 `!disabled`。工作量 小。
- **裁定核对**：P11 spec 第 3 节第 19 条定了拖动只给指针用（把手不是 Tab 停留点），所以没有键盘排序不算发现；`:54` 说明了“拖动 `state-item.tsx` 经 `move`”，没有涉及上面三点。删除状态没有“替换为另一个状态”的流程是有裁定的：服务端答 409 `project.state_in_use`（M3 设计 3.17，M4/P1a 起），页面以提示说明原因。

### S28-10 测试的两代写法并存，旧的一代贴着实现

- **位置**：
  - 自己模拟 React：`C/labels/label-drag-n-drop-HOC.test.tsx:29-62,86-112`；`C/project/archive-restore-modal.test.tsx:26-39`
  - 断言传给替身的 props：`C/dropdowns/member/base.test.tsx:67-73,102-105`（以及用 `@/lib/fake-controls` 的 13 份）
  - 把 hook 当普通函数调：`C/project-states/use-state-changes.test.ts:41,48,55`、`C/project/settings/use-feature-toggle.test.tsx:52`、`C/project/settings/use-project-membership-changes.test.ts:42`、`C/labels/use-label-changes.test.ts`
  - 放错地方：`C/ui/shared-feedback.test.tsx`
- **现状与证据**：本片 58 份测试里，20 份是 jsdom 下的真实渲染（M4 之后写的：`basic-dropdowns.test.tsx`、`form.test.tsx`、`existing-issues-list-modal.test.tsx`、`work-item-level.test.tsx` 等），以真实的 store、真实的 `@nerve/ui` 组件、假的 nerve 应答来断言“发了什么请求、页面成了什么样、焦点在哪”，质量很好。另一代（M3 写的，21 份用 `renderToStaticMarkup`）当时没有 DOM，于是：
  1. 两份文件 `vi.mock("react")`。`label-drag-n-drop-HOC.test.tsx` 自己实现了 `useState`、`useRef`、`useEffect` 的语义（按调用次序记槽位、比较依赖、排队 effect），再手工模拟一次提交（`tree.props.ref.current = row`、调把手的 ref）。它测的是“这个 HOC 在我写的这个 React 模型下的行为”；React 的行为与模型不一致时（比如 ref 的调用时机）它不会红。`archive-restore-modal.test.tsx` 包了一层 `useState` 来记“忙”的每次取值。
  2. 以替身收下 props 再断言 props 的值。`member/base.test.tsx:102-105` 断言 `popperModifiers` 等于一个字面量，`:67-73` 断言 `focusSearchOnOpen` 这个 prop 的值；这是“把什么传给了子组件”，不是行为（同一件事 `existing-issues-list-modal.test.tsx:185-199` 是用真实的焦点断言的）。`:49-55` 与 `:57-65` 两个用例断言的是同一件事。
  3. hook 当普通函数调用（`useStateChanges().create(...)`），成立的前提是它内部用到的 hook 全被 mock 掉、自己不含任何 React 状态。给这些 hook 加一个 `useCallback` 或 `useRef`，测试就以 “Invalid hook call” 全红，而被测的行为并没有变。
  4. `ui/shared-feedback.test.tsx` 测的全是 `@nerve/propel` 的组件（`Toast`、`EmojiReactionGroup`、`Tooltip`），放在应用的 `components/ui/` 下，因为 propel 包没有配 vitest。
  - 缺口（本片关键路径上没有单测的）：`MemberSelect` 的候选（`project-settings-member-defaults.test.tsx` 把它整个 mock 掉了，所以 S28-02 没有测试看得见）；`project/filters.tsx` 与 `projects/mobile-header.tsx` 的 `handleFilters`（S28-03）；`labels/label-utils.ts` 的 `getInstructionFromPayload`、`getCanDrop`（两层规则在前端的全部判定，74 行纯函数，只有 e2e 的 P7 走到；同形的收藏夹判定 `workspace/sidebar/favorites/favorites.helpers.test.ts` 是有单测的）；`order-by.tsx`；优先级与项目两个下拉框在手机上的焦点（`basic-dropdowns.test.tsx:14` 把 `isMobile` 固定成 `false`）；带子标签的标签的删除（S28-01）。
- **代价**：旧一代的测试在重构组件内部（不改行为）时会红，在行为真的错了时又可能不红（第 1 点）；新人看到两种写法不知道照哪一种。今天 jsdom 已经可用（每份文件头一行 `// @vitest-environment jsdom`），旧写法存在的理由没有了。
- **建议**：不必成批重写。定一条规矩：再动到旧写法的测试时改成 jsdom 的写法；先改 `vi.mock("react")` 的两份（`label-drag-n-drop-HOC.test.tsx` 用真实的 React 渲染一个带把手的行、换一个把手，断言 `draggable` 的替身收到的把手，20 行以内）。补 `label-utils.ts` 的表驱动测试与 `handleFilters` 的测试（随 S28-03 的改法）。`shared-feedback.test.tsx` 随 propel 配上 vitest 时移过去。工作量 小到中。
- **裁定核对**：`label-drag-n-drop-HOC.test.tsx:10-16` 自己写明了原因（“The app's vitest runs in node, with no DOM”），这是 M3/P11 当时的环境，不是一条裁定；M4 起引入了 jsdom。测试设计的横切评价归第三批的测试切片，这里只记本片的实例。

### S28-11 清理项合并

- **位置与现状**（各条都读过，逐条可删可改）：
  - **没人读的 props、类型、参数**：`C/core/page-title.tsx:11` 的 `description`（没有调用方传）；`C/ui/labels-list.tsx:15-16` 的 `length`、`showLength`（`issues/select/base.tsx:208` 传了，组件不读）；`C/icons/types.d.ts:8` 的 `ImageIconPros`；`C/core/modals/issue-search-modal-empty-state.tsx:22-23` 的 `debouncedSearchTerm`、`isSearching`（`existing-issues-list-modal.tsx:284-287` 传的是同一个词与常量 `false`）；`C/project/member-header-column.tsx:41` 的 `_itemKey`；`C/project/dropdowns/order-by.tsx:37-47` 的 `isMobile` 两支逐字相同；`C/common/empty-state.tsx:15,17` 的两个 `any`。
  - **误导的名字与注释**：`C/project/member-list-item.tsx` 渲染的是整张成员表，不是一行；`C/project/settings/control-section.tsx:55,66` 的注释“Project Selector”“Format Selector”说的是别的东西（下面是归档与删除）；`C/dropdowns/state/base.tsx:38`、`cycle/base.tsx:45-46`、`module/base.tsx:59-60` 的注释说“The Popover owns the one native trigger; the Combobox is only the search…”，那是 `CustomSearchSelect` 内部的事，读的人会在本文件里找 Popover。
  - **走不到的分支**：`C/project/dropdowns/filters/members.tsx:73,110-116` 与 `C/common/filters/created-by.tsx:70,107-113` 的 `Loader` 一支（`sortedOptions` 永远是数组；成员还没取到时显示的是“没有匹配”而不是加载）；`C/breadcrumbs/project.tsx:53` 的 `.filter(option => option !== undefined)` 加类型断言（`map` 从不给 `undefined`）；`C/project/card.tsx:150` 的 `project &&`。
  - **依赖写漏而以注释压住的 `useMemo`**：`C/project/dropdowns/filters/members.tsx:44-55`（`eslint-disable-next-line react-hooks/exhaustive-deps`，只依赖 `searchQuery`；`memberIds` 晚到时列表不更新，要改一下搜索词才出来。它的另一份拷贝 `common/filters/created-by.tsx:42-52` 的依赖是全的）。
  - **骨架**：`C/ui/loader/layouts/list-layout-loader.tsx:40,51`、`spreadsheet-layout-loader.tsx:17`、`calendar-layout-loader.tsx:11` 在渲染里取随机数（每次重新渲染形状都变，列表的占位行会闪），其中两处用模板字符串拼类名（``w-${…}``）；Tailwind 扫不到拼出来的类名，今天能显示是因为 `w-32`、`w-52`、`w-72` 恰好在别处以整词出现过。改成一张固定的宽度表。`C/ui/loader/settings/web-hook.tsx:12` 的标题是写死的英文。
  - **多余的包装**：`C/common/breadcrumb-link.tsx:21-59` 四个 `React.memo` 的小组件加两个 `useMemo`，包的是三行 JSX；`C/project/settings/member-columns.tsx:48-49,82-83` 的 `Disclosure` 什么也没用到；`C/core/app-header.tsx:30-31` 的 `mobileHeader && mobileHeader` 与为它加的 lint 豁免；`C/core/render-if-visible-HOC.tsx:54-55` 的 `typeof window !== "undefined"` 与“DO no remove comments”（没有服务端渲染这条路径）；`C/dropdowns/priority.tsx:154-160` 五个值相同的类名表、`:175` 没有边框宽度的边框色。
  - **小的写法问题**：`C/project/cover-draft-modal.tsx:18` 在 JSX 里调用 `useTranslation()`（合法但不该这样写）；`C/project/card.tsx:83` 与 `:166` 同一个地址拼了两次；`C/dropdowns/member/base.tsx:101` 的缺省提示以 `value?.length` 算人数，单选时 `value` 是 id 字符串、会算成 36（今天三个单选的调用方都没有打开提示，走不到）；`C/project-states/options/delete.tsx:77-93` 把说明“为什么不能删”的 `Tooltip` 放在 `disabled` 的按钮里；禁用的按钮收不收得到悬停事件各浏览器不一，提示可能出不来（没有在浏览器里核过，`delete.test.tsx` 只断言了提示的文字）。
- **代价**：每一条都小；合起来是读这一片时反复停下来确认“这个有没有用”的时间。
- **建议**：逐条删改，可与 S28-05 的第 3 条同一轮做。工作量：各条 小，合计 中（半天以内）。
- **裁定核对**：M8 设计 `:650`（M1-4）把“oxlint 清零、删各包上限”登记到 v0 之后；这里的各条多数不是 oxlint 会报的，不重复。

## 4. 架构与 SOLID

**职责划分**。M3 之后形成的一个形状贯穿这一片的写路径，值得保留并推广：组件只管表单与显示；每一类修改有一个 `useXxxChanges` 的 hook（`project-states/use-state-changes.ts`、`labels/use-label-changes.ts`、`project/settings/use-project-membership-changes.ts`、`use-feature-toggle.ts`、`use-update-project-details.ts`、`projects/create/use-create-project.ts`），它经 `followInSession` 发出、只在发出它的会话里跟进，拒绝要么落到字段下（`useFormRefusal`）、要么进提示；请求体取决于 store 的值的修改交给 store 在轮到它时再算（`toggleProject`、`moveState`、`updateLabelPosition`）。这一层很薄、很一致，测试也围着它写。权限的显示规则抽成了纯函数（`project/project-roles.ts` 的 `addableRoles`、`roleChoices`、`canRemove`，`projects/create/lead-candidates.ts`），有逐行的表驱动测试，与服务端的规则对得上。`core/sidebar/distribution-rows.ts` 把“给行起名字、排次序”从组件里拿出来成纯函数，是同样的好做法。

**边界与依赖**。问题集中在两处。一是“公共”的边界：`core/`、`common/`、`ui/`、`empty-state/` 四个目录与三套组件库之间没有规则（S28-06），通用组件反过来依赖 `issues/` 之下的文件（S28-08）。二是下拉框：`dropdowns/` 把“取数的壳”（`dropdown.tsx`）与“显示的底”（`base.tsx`）分开是对的——底可以不带 store 单独渲染与测试（`projects/create/attributes.tsx` 就直接用 `MemberDropdownBase`）——但六个底之间没有共用的一层，同一段 `CustomSearchSelect` 的接线拷了六遍（S28-05）。

**开闭**。加一种工作项属性的下拉框要拷一份骨架；加一种带快捷菜单的实体要去 `common/quick-actions-helper.tsx` 加一个 `useXxxMenuItems`（现有迭代、模块、视图三个，各 30 行，形状相同）；加一个项目筛选键要改两个页头的 `handleFilters`、`ProjectFiltersSelection`、`ProjectAppliedFiltersList` 与 `shouldFilterProject` 五处，没有守卫在漏改时报红。这些都不到要立刻重做的程度，S28-03、S28-05 的改法能把前两类收成一处。

**接口隔离**。`TDropdownProps` 加各下拉框自己的 props，使每个下拉框有 15 到 25 个 props（`date-range.tsx` 24 个），其中有整条没人读的（`renderByDefault`）。`useCoverDraft` 返回 13 个成员，`CoverDraftModal` 以 `ReturnType<typeof useCoverDraft>` 整个收下（`cover-draft-modal.tsx:9`），调用方被迫依赖全部；它有 13 个用例的 jsdom 测试守着，暂时可以不动。

**过度设计**。不多。`common/breadcrumb-link.tsx` 的四层 memo、`common/quick-actions-factory.tsx` 这个只被同目录一个文件用的“工厂” hook、`common/modal/global.tsx` 只有一个弹窗的“全局弹窗”宿主，都偏多但无害，记在 S28-11 或不记。

**值得保留的做法**：对话框在请求路上时关不掉、被拒绝时留着（`handleClose={isSubmitting ? undefined : …}` 的统一写法）；宿主组件在卸载时关掉 store 里的弹窗开关（`modals/project-level.tsx:36-43`、`workspace-level.tsx:26`、`work-item-level.tsx:67-81`）；以身份与范围拼出的 key 整体重挂来丢弃旧状态（`existing-issues-list-modal.tsx:55`、`description-versions/root.tsx:39`）；每个图标按钮与下拉框都有读屏的名字，行内的控件在键盘到达时显形。

## 5. 测试

**有价值的**：
- `dropdowns/basic-dropdowns.test.tsx`、`date.test.tsx`、`cycle/dropdown.test.tsx`、`module/dropdown.test.tsx`：真实的 `@nerve/ui` 与 propel 组件在 jsdom 里，断言触发按钮只有一个、键盘的开合与焦点归还、输入法的 Escape、放在 `ModalCore` 里不破坏背景隔离。这是这一片里最能挡回归的一组。
- `project/form.test.tsx` 加 `fake-cover-page.tsx`、`projects/create/root.images.test.tsx`：真实的 store 与假的 nerve，封面草稿的每条竞态（权限丢失又恢复、迟到的应答、连按两次提交、取消替换）各有一例，断言的是发出的请求体与页面上的图。
- `core/modals/existing-issues-list-modal.test.tsx`、`modals/work-item-level.test.tsx`：范围变化、部分确认、ABA 都有用例。
- `project/project-roles.test.tsx` 后半、`core/sidebar/distribution-rows.test.ts`、`projects/create/lead-candidates.test.ts`：纯函数的表驱动测试，行名读得懂，与设计的表对得上。
- `use-state-changes.test.ts` 这一类：虽然写法旧（见下），但用例表把“发了什么、跟进了什么、拒绝落在哪、换账户之后什么都不做”列得很全，`describe.each` 用得干净。

**脆的、贴实现的**：见 S28-10 的三点（自己模拟 React、断言传给替身的 props、hook 当普通函数）。另外 `card.test.tsx` 用正则从静态标记里找链接与按钮（`:63-71`），结构一改就要改正则；`applied-filters/root.test.tsx:36,47-48` 以类名的正则取文字、以按钮的个数（9 与 10）断言，同样脆。

**重复**：`member/base.test.tsx:49-55` 与 `:57-65` 是同一件事；`member/base.test.tsx` 与 `basic-dropdowns.test.tsx:298-320` 对成员下拉框各测一遍“单个触发按钮”，前者可以随改写删去。

**命名**：绝大多数用例名是完整的句子，读得懂在保什么。`modals/work-item-level.test.tsx:77,89,103` 三个是驼峰的标识符（`closesOwnedModalsOnScopeChange…`），与同文件其余的不一致。

**夹具**：`@/lib/fake-controls`、`fake-toast`、`fake-i18n`、`fake-tab` 与 `store/*/fake-*` 被广泛共用，形状稳定；本片自己的 `fake-cover-page.tsx`、`fake-issue-selection.tsx` 小而清楚。`beforeEach` 里重复的 `ResizeObserver` 桩与 `getAnimations` 的 spy 在本片 jsdom 的测试里各抄了一遍（`basic-dropdowns.test.tsx:71-79`、`form.test.tsx:64-72`、`fake-issue-selection.tsx:14-22`、`shared-feedback.test.tsx:17-24`），可以收进一个 setup。

**缺的**：列在 S28-10 末尾（`MemberSelect`、`handleFilters`、`label-utils.ts`、`order-by.tsx`、手机上的焦点、带子标签的删除）。

## 6. 核过、没有问题的

- **创建项目的弹窗里，在表情选择器上按 Escape 会不会把整个弹窗关掉**。怀疑的理由：弹窗用 `useKeypress("Escape")` 在 `document` 上听（`projects/create/root.tsx:132-139`，不看 `defaultPrevented`），而选择器自己的 `onKeyDown` 对 Escape 没有 `stopPropagation`（`web/packages/propel/src/emoji-icon-picker/emoji-picker.tsx:123-128`）。排除：选择器的面板是 Base UI 的 `Popover.Popup`，Base UI 给它的 `onKeyDown`（`useDismiss.js:381`）在关闭之后对 Escape 调 `event.stopPropagation()`（`:103-104`，`escapeKeyBubbles` 缺省为假），React 的事件挂在根容器上，停在那里就到不了 `document`。`CustomSearchSelect` 也在捕获阶段挡住了 Escape（`custom-search-select.tsx:173-175`），`CustomSelect` 是 Headless UI 的 `Listbox`，同样不外传。
- **`await onSubmit(); setLoading(false)` 这种写法在拒绝时会不会卡在忙碌**（`confirm-project-member-remove.tsx:46-50`、`delete-label-modal.tsx:39-44`、`project-states/options/delete.tsx:42-47`、`archive-restore-modal.tsx:45-62`、`join-project-modal.tsx:39-46`）。不会：它们等的都是 `followInSession`，它从不 reject（`core/lib/in-session.ts:40-53`），失败交给 `failed`。
- **表单里的“取消”会不会被当成提交**。不会：propel 的 `Button` 缺省 `type="button"`（`web/packages/propel/src/button/button.tsx:17`）；`DateFilterModal` 的 `<form>` 里没有提交按钮。
- **标签的两层规则在前端有没有漏洞**。逐种情形推过 `label-drag-n-drop-HOC.tsx:126-156` 与 `label-utils.ts`：组不能放到子标签上（`getCanDrop`）、组变不成子标签（`make-child` 改成 `reorder-above`）、放在子标签上由外层的组来处理并取子标签为目标、不能放在自己或自己的子标签上。服务端另有检查与锁（M3 设计 3.16），被拒绝时页面说“只有两层”（`use-label-changes.ts:44-54`）。
- **删除状态时没有“把工作项换到另一个状态”**。有裁定：服务端对有工作项的状态答 409 `project.state_in_use`、对默认状态答 `project.state_default`、对组里唯一的状态答 `project.state_last_in_group`（M3 设计 3.17）；页面对后两种禁用按钮（`options/delete.tsx:38`），第一种以提示说明（文案在 `errors.json` 里，两种语言都有）。
- **“添加已有”的弹窗在请求路上时可以关掉，之后的失败不再提示**（`existing-issues-list-modal.tsx:143-168,176,308`）。有裁定：总体设计 7.7“M4详情资源与宿主”一条写“关闭/换范围的弹窗只结束自己的UI状态……旧宿主不能跟进”（`v0-design.md:647`）。与 M3 的确认框“请求在路上时关不掉”是两条不同的规则，各管各的。
- **项目 general 表单每次提交全部六个字段，会不会盖掉别人刚改的值**（`use-update-project-details.ts:57-66`）。会是“后写的赢”：表单的值是打开页面时的（`form.tsx:87`），两位管理员同时改同一个项目的不同字段时，后保存的把前一位的改动盖回旧值。要两个人同时在同一个项目的 general 页上才发生，没有记成发现；将来要收紧，只发改过的字段（`formState.dirtyFields`）即可。负责人、默认负责人与各个开关不在这个表单里，是各自的局部修改，不受影响。
- **标识与名称的前端规则和服务端是否一致**。一致：前端 `/^[ÇŞĞIİÖÜA-Z0-9]+$/` 与 `projectIdentifierSanitizer`（`web/packages/utils/src/project.ts:20-21`）对服务端 `^[A-Z0-9ÇŞĞİÖÜ]+$`（`server/internal/modules/project/domain/project.go:89`），1 到 10 个字符；名称 255。
- **general 页的归档、删除入口有没有权限判断**。有：页面以 `isAdmin &&` 才渲染 `GeneralProjectSettingsControlSection`（`settings/projects/[projectId]/page.tsx:44`）；卡片上的恢复、删除看 `hasAdminRole`（`card.tsx:121,128,285`），`card.test.tsx` 逐种角色断言。
- **添加成员时同一个人选两行**。服务端答 422（`domain/member.go:55` 的 `FieldDuplicate`），页面以提示显示、表单留着；候选里不去掉已选的人只是不方便。
- **拖放的登记每次渲染都重来，拖到一半会不会丢事件**。不会：pragmatic-drag-and-drop 在派发时按元素取最新的登记（`element-adapter.js:228-235`）。它带来的脆弱见 S28-09 第 2 点。
- **写死的英文**。属于 M8 设计 `:11`、`:651`（M1-6，v0 之后“zh-CN 界面没有未翻译的文字”）已登记的遗留，不另报。本片读到的位置列在这里供那一轮用：优先级的名字（`dropdowns/priority.tsx:80,128,212,244,292,332,371`，取常量表的 `title`，中文界面上每个工作项的优先级都是英文）；`dropdowns/member/base.tsx:150`“Suspended”；`dropdowns/project/base.tsx:97`“N projects”；`project/dropdowns/order-by.tsx:75,85`“Ascending”“Descending”；`project/applied-filters/date.tsx:36` 与 `common/applied-filters/date.tsx:30,37`（“After/Before”与预设的英文名）；`common/filters/created-at.tsx:33,71`；`ui/labels-list.tsx:26,30`；`common/avatar-group-overflow.tsx:46`、`common/cover-image.tsx:30`、`common/empty-state.tsx:29` 的 `alt`；`ui/loader/settings/web-hook.tsx:12`；删除与离开项目时要输入的确认词（`delete-project-modal.tsx:41`、`leave-project-modal.tsx:34`）。
- **键盘不能排序状态与标签**。有裁定：P11 spec 第 3 节第 19 条，拖动只给指针用。可访问性的其余打磨同样在 M8 设计 `:11` 划到 v0 之后。

## 7. 复核

复核者没有看过审查过程。这一片没有“阻塞”“重要”；“一般”八条都核了（四条缺陷类 S28-01 至 S28-04 逐条从代码重推，S28-05、S28-06、S28-07、S28-10 照它说的场景把数重数了一遍）；“轻微”三条（S28-08、S28-09、S28-11）没有核。

- **跑过的**：
  1. `cd web/apps/web && pnpm exec vitest run core/store/member/project/project-member.store.test.ts`，22 个用例通过。其中 `:99-105` 钉住了 S28-02 的 store 一半：`getFilteredProjectMemberIds` 跟成员页的排序走、`getFilteredProjectMemberDetails` 跟角色筛选走（“a project's, by the members page's order and filters”）。组件一半（`member-select.tsx:39` 读的就是它）是读出来的。
  2. `git show 48e1a6308:web/apps/web/core/components/project/card.tsx`（Plane 的导入提交）：`open-new-tab` 的条件在导入时就是 `!isMemberOfProject && !isArchived`，与今天逐字相同（S28-04）。
  3. 把两个页头的 `handleFilters` 抄进一条 `node -e` 走了两种点法（是抄的逻辑，不是原文件，只用来核对自己的推演）：先“今天”再“昨天”，桌面得 `["yesterday;custom;custom"]`，手机得两项并存；先“今天”再自定义日期，桌面只剩自定义，手机两项并存。
- 没有新增文件；除上面一份已有的测试外没有跑别的。结论主要靠读。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S28-01 | 成立 | 一般 | 读 | 确认框只拿标签的名字（`delete-label-modal.tsx:52-59`），组的菜单走同一个框（`project-setting-label-group.tsx:65-73`），两种语言的正文都只说“这个标签”（`project-settings.json:73`）；服务端一条语句删它和它之下的（`labels.sql:71`）；接口只有 list/create/update/deleteLabel，没有恢复（`api/modules/project.yaml:630-757`）。连带是裁定，文案没有裁定 |
| S28-02 | 成立 | 一般 | 读 + 跑（store 一半） | `member-select.tsx:39` 读 `getFilteredProjectMemberIds`，它按 `filtersMap[projectId].roles` 筛（`project-member.store.ts:134-143`、`store/member/utils.ts:150-159`），成员列表写的是同一张表（`member-list.tsx:61-73`）；设计写的是“从项目中不是访客的成员里选”（`M3-design.md:221`、`:1288`），没有说跟列表的筛选 |
| S28-03 | 成立（后果比原文写的重一点，见下） | 一般 | 读 | 两份 `handleFilters` 逐行比过，手机版缺 `filters.tsx:43` 与 `:51` 两条；两个页头按宽度二选一显示（`project/header.tsx:56` 的 `hidden md:flex`、`mobile-header.tsx:60` 的 `md:hidden`），所以窄屏只走手机版 |
| S28-04 | 成立但降级 | 轻微 | 读 + `git show` | 事实都对，但“条件写反了”立不住：是 Plane 的原样，而且对非成员有说得通的用意；成员一侧没有错误结果，只是少一个入口，另有两种办法开新标签页 |
| S28-05 | 成立 | 一般 | 读（逐处数过） | 六处接线、四处有 `focusSearchOnOpen`、两处没有，37 处的 prop 链、7 个调用方全传 `presentation`，数字都对 |
| S28-06 | 成立 | 一般 | 读（逐项数过） | 21/7 个文件的两个 `ContentWrapper`、四对筛选组件的行数与差异、`Tooltip` 57/0、`Pill` 6/2、propel 的空状态 23 个文件，都数得出来 |
| S28-07 | 成立（一处后果写重了，见下） | 一般 | 读 | 三个弹窗每卡各挂一个、四个操作的条件各写两遍、`canEdit` 与 `isAdmin` 并存、字面量 `20`，都在 |
| S28-10 | 成立 | 一般 | 读 | 两份 `vi.mock("react")`、断言替身收到的 props、缺口三处（`MemberSelect`、`handleFilters`、`label-utils.ts`）都核到了 |

### S28-01

试着推翻的三条路都没有走通。

- **上游有没有别的提示**：没有。组的“删除标签”只有菜单一个入口，`handleLabelDelete(label)` 把组的标签原样交给 `DeleteLabelModal`，后者只读 `data.name` 与 `data.id`，拿不到也不显示子标签的个数。
- **是不是能恢复**：不能。标签是软删除，但接口没有恢复的操作，页面也没有入口；工作项上的摘除同一事务完成（`M4-design.md:381`）。
- **有没有裁定**：连带删除有（M3 设计 3.16，`M4-design.md:381` 还注明“Plane 相同”），e2e 的 P7（`e2e/stories/project/p7-labels-page.spec.ts:68`，“Defect is deleted, its dialog held, with Feature under it”）也钉着这个行为；确认框只在 `M3-workspace-project/plans/P11-web-states-labels-and-cleanup.md:3030` 被定过“忙、关不掉、只在成功后关”，正文说不说连带没有人定过。

级别维持“一般”。往下压的理由是组在页面上缺省展开（`Disclosure defaultOpen`），删除的人看得见它下面有标签；压不下去是因为“看得见有子标签”不等于“知道它们会一起删”（另一种合理的预期是子标签回到顶层），而结果在页面上无法撤回。

### S28-02

`PROJECT_ROLE_OPTIONS` 的值是 `"20"`、`"15"`、`"5"`（`project/dropdowns/filters/member-list.tsx:32-36`），`filterProjectMembersByRole` 以 `String(member.role)` 比（`store/member/utils.ts:68-72`），对得上，所以筛选确实生效；只筛“访客”时 `MemberSelect` 自己再去掉访客（`:44-45`），候选只剩“无”，与原文一致。已选中的人不受影响：按钮上的名字读的是不带筛选的 `getProjectMemberDetails`（`:64`）。

提交 `d3ef10f52` 的说明确实表明这是有意保留的旧行为，但它是一次“保持逐项相同”的搬移里的取舍，不是规则；设计的两处写法都只有“不是访客的成员”。成立，级别不动。

### S28-03

原文说手机上两个预设并存时“按最窄的一项筛”，只对“今天 + 最近 7 天”这样互相包含的组合成立。先点“今天”再点“昨天”（想换一项的自然点法）时，`satisfiesDateFilter` 要求 `differenceInDays === 0` 且 `=== -1`（`web/packages/utils/src/filter.ts:42-43`），`shouldFilterProject` 逐项取“且”（`project.ts:45-50`），**列表变空**，而两项都显示为选中。要退出得再点一次其中一项（或清空筛选）。这比原文写的后果重一点，但仍只在窄屏、只在“创建时间”一节，不丢数据，级别不动。

没有找到“v0 不支持窄屏”的裁定（`M8-design.md:667` 只把手机与桌面的层叠核对放到 v0 之后），所以不能以“手机不在范围内”推翻。

### S28-04（降为轻微）

- 事实成立：`card.tsx:107` 的条件、`ContextMenu` 对 `contextmenu` 的 `preventDefault`（`context-menu/root.tsx:65-70`）、`card.test.tsx` 不断言这一项，都属实。
- “写反了”立不住：
  1. 这一行在 Plane 的导入提交 `48e1a6308` 里就是这样，审查者的估计对了，可以从“估计”改成“已核”。
  2. 对非成员，卡片的点击被拦下、改为打开“加入”的确认框（`card.tsx:170-175`），他从卡片上点不进项目页；菜单里的“在新标签页打开”是他到那一页（`ProjectAuthWrapper` 显示“加入项目”）的唯一入口。只给非成员，与“加入”同一个条件，是说得通的。
  3. 对成员，卡片本身是一个普通的 `<Link>`（`card.tsx:165`），`ContextMenu` 只拦 `contextmenu` 与菜单键，Ctrl/⌘ 加点击、鼠标中键都照常在新标签页打开。没有哪一步得到错的结果，少的是一个入口。
- 所以它是“可以更顺手”，不是“少见条件下的错误”，记“轻微”。改法也要随之改一下：照原文改成 `isMemberOfProject && !isArchived` 会把非成员的那一项拿掉；条件写成 `!isArchived`（两种人都有）更稳妥，仍是一行。

### S28-05

逐处数的结果：`CustomSearchSelect` 的接线在 `dropdowns/` 下六处（`state/base.tsx:121`、`cycle/base.tsx:137`、`module/base.tsx:141`、`member/base.tsx:163`、`priority.tsx:344`、`project/base.tsx:159-161`）；`focusSearchOnOpen={!isMobile}` 四处（`:144`、`:166`、`:173`、`:189`），`priority.tsx` 与 `project/base.tsx` 没有，缺省值是 `true`（`custom-search-select.tsx:64`）。`renderByDefault` / `renderToolTipByDefault` 在应用的非测试代码里 37 处（全仓 grep 是 39，另两处是 propel 的 `Tooltip` 自己的同名 prop，不相干）；`DropdownButton` 的 7 个调用方都带 `presentation`。另有一处原文没列的同类漂移：`popperModifiers`（列表离窗口 12 像素）`project/base.tsx:143-157` 也没有，其余五处都有。

“改共有行为要改 6 处”照数成立。手机上的后果（优先级只有五项、项目列表通常不长，搜索框取得焦点时软键盘弹出）是真的但很轻，这一条的分量在结构上，“一般”合适。

### S28-07

两处要改的说法，不影响结论：

1. “`canEdit` 与 `isAdmin` 改了一处忘了另一处，提交会被 `:96` 的 `return` 悄悄丢掉”写重了。`editable = canEdit()`（`form.tsx:62`）直接决定 `disabled`（`:116`，用在各字段与提交按钮上，`:152`–`:358` 共 8 处），所以两边不一致时看到的是**整个表单停用**，不是“按得下去却没有反应”；`:96` 的 `return` 只管 store 变了、组件还没重渲染的那一小段。
2. 建议里的“去掉 `isAdmin` prop 或去掉内部重算，二选一”只有前一种可行。`isAdmin` 是渲染时的值，被 `current()`（`:101-105`）的闭包抓住；`await` 之后要判断“还能不能跟进”，靠的正是内部那次对 store 的现读（`form.test.tsx:32` 固定传 `isAdmin = true`，`:202` 一例把角色降到 15 再升回，草稿被丢弃靠的就是这次现读）。去掉内部重算会削掉这道守卫。

卡片一侧照数成立：加一个操作要动菜单（`card.tsx:87-130`）与卡片底部（`:284-351`）两处，要弹窗的再加一个每卡一份的实例（`:135-158`）。“100 个项目 300 个弹窗实例”数得对，但关着的弹窗只是空转几个 hook，是结构上的理由，不是性能问题。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”。顺带看到的 `orderProjects` 的 `-created_at` 不排序（`web/packages/utils/src/project.ts:73`）已在 S31-02 记过，不重复。
