# S22 前端：工作项布局

被审的树：`6aa1afaa`。本记录只读代码，没有改任何文件。

下文的 `L/` 指 `web/apps/web/core/components/issues/issue-layouts/`；各条“位置”里写全路径。

## 1. 范围与读法

- **源码：全读。** 清单里的 143 个文件、13,429 行都读了：根下的共用件（`utils.tsx`、`issue-layout-HOC.tsx`、`group-columns.tsx`、`group-drop.ts`、`command-host.tsx`、`row-expansion.tsx` 等 16 个）、`roots/`、`list/`、`kanban/`、`calendar/`、`spreadsheet/`（含 14 个列）、`properties/`、`quick-action-dropdowns/`、`quick-add/`、`filters/`、`empty-states/`。这一片没有甘特图：只有列表、看板（含泳道）、日历、表格四种布局。
- **跟出切片读的**（为了弄清调用，不算本片的发现）：`core/hooks/` 的 `use-group-dragndrop.ts`、`use-issue-list-mount.ts`、`use-issue-list-refresh.tsx`、`use-drop-highlight.ts`、`use-issue-peek-overview-redirection.tsx`、`use-project-preferences-follow.ts`；`core/store/issue/` 的 `issue-writes.ts`、`issue-verification.ts`、`issue.store.ts`、`helpers/base-issues.store.ts`、`helpers/issue-list-binding.ts`、`helpers/issue-list-catalog.ts`、`helpers/issue-filter-helper.store.ts`、`issue-details/` 的 `sub_issues`、`link`、`reaction`、`subscription`、`comment` 几个 store 的相关段；`core/store/member/` 的两个成员 store；`core/components/core/render-if-visible-HOC.tsx`、`core/components/issues/delete-issue-modal.tsx`；`packages/ui` 的 `control-link.tsx`、`packages/constants/src/issue/common.ts` 与 `filter.ts`、`packages/types/src/view-props.ts`；契约 `api/modules/issue.yaml:1238-1262`；服务端 `server/internal/modules/access/domain/rules.go:150` 与 `server/internal/modules/issue/adapter/postgres/queries/list_issue_groups.sql:95`、`:101`。
- **测试：抽读，没有到三分之一。** 72 个文件、14,723 行里读进内容的约 2,500 行（约 17%）：三个夹具 `roots/fake-planning-page.tsx`（全）、`kanban/fake-kanban.tsx`（全）、`calendar/fake-calendar.tsx`（前半）；`kanban/drop.test.tsx`、`quick-action-dropdowns/helper.test.tsx`、`archived-issue.types.test.ts`、`roots/fake-planning-page.test.tsx`（全）；`planning-drag.test.tsx`（除前置的 mock 段外全读）、`list-data.test.tsx:1-260`、`roots/project-lifecycle.test.tsx:130-378`、`group-columns.test.ts:60-183`、`read-only.test.tsx:100-232`、`group-consumers.test.tsx:196-300`、`roots/group-create.test.tsx:150-200`、`menus.test.tsx:26-60`、`roots/module-layout-access.test.tsx:112-130`。其余约 55 个文件只看了测试标题、`vi.mock` 的个数与对象，以及按关键词 `grep` 的命中处。
- **静态扫描**：`findings.tsv` 里本片 51 条。源码一侧是复杂度与长度（`IssueProperties` 复杂度 41、274 行，`KanbanGroup` 34，`DisplayFiltersSelection` 28，`BaseKanBanRoot` 27，`ListGroup` 27 等）、一处 `any`（`L/calendar/dropdowns/options-dropdown.tsx:56`）、两处非空断言（`L/filters/header/filters/project.tsx:32`、`L/group-columns.tsx:209`）、两处参数过多（`L/group-drop.ts:120` 的 8 个、`L/calendar/utils.ts:11` 的 6 个）；测试一侧 26 处非空断言等。逐条看过：复杂度的几条并入 S22-05、S22-06 的结构问题，其余没有单独的代价。`clones.txt` 第 38–40 行（三个菜单的渲染段）并入 S22-07。
- **跑过的**（在 `web/apps/web` 下，都是已有的文件）：`pnpm exec vitest run core/components/issues/issue-layouts/group-columns.test.ts core/components/issues/issue-layouts/kanban/drop.test.tsx`，2 个文件 15 条通过；`pnpm exec vitest run core/components/issues/issue-layouts/roots/project-lifecycle.test.tsx`，18 条通过（为 S22-02 取证）。没有跑别的，没有在真浏览器里看过任何页面。

## 2. 结论

这一片的写路径做得扎实：拖放不乐观、在写的那一轮里才算请求体、由 store 的队列排成一次一个，被拒时页面不动；弹窗归列表的命令宿主，不随行卸下；这些都有用真 store、假 HTTP 的行为测试钉着，我带着“它会怎么坏”推了拖放的目标判定、并发、拒绝与跨组改属性，没有找到会写错数据的缺陷（第 6 节）。问题在显示与结构上。最要紧的两条：一是在项目的页面按负责人或创建者分组时，不是项目现任成员的人名下的工作项整组不画，页面上找不到它们（S22-01）；二是列表一进入核验就整个卸成骨架，而展开一行的子项、在预览里加链接或点关注都会触发核验，长列表因此回到顶部（S22-02，行为有裁定，丢滚动位置是裁定没有谈到的后果）。其次是快捷菜单这一小块里“能不能删”“复制带什么”各有两份定义、已经走偏（S22-03、S22-04、S22-07），以及布局 × 页面、显示属性这两张“表”散在多处、没有编译期的挡（S22-05、S22-06）。测试夹具放在源码目录、同一段 mock 前言抄了约六十遍，是可以收拾的（S22-09）。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S22-01 | 重要 | 缺陷 | 高 | 项目级页面按负责人或创建者分组时，不是项目现任非访客成员的人的组整组不画，名下的工作项在页面上消失 |
| S22-02 | 重要 | 缺陷 | 中 | 列表核验时整个布局卸成骨架、滚动位置丢失；展开子项与预览里的几种写都会触发 |
| S22-03 | 一般 | 缺陷 | 高 | 行菜单与看板的拖到删除区把“删除”给了每个成员，而接口与另外两个菜单只许管理员或创建者 |
| S22-04 | 一般 | 缺陷 | 中 | 详情页与预览的“复制一份”不带迭代与模块，行菜单的复制带：两份“复制”的定义走偏了 |
| S22-05 | 一般 | 架构 | 高 | 布局 × 页面的分派散在 5 张 `switch` 表与十来个薄的根里，都以 `default: null` 收尾，加一种布局没有编译期的挡 |
| S22-06 | 一般 | 架构 | 高 | 加一个显示属性或表格列要改约 9 处、7 个文件，漏一处的结果是空列或偏好被静默丢掉 |
| S22-07 | 一般 | 清理 | 高 | 快捷菜单：同一段渲染抄了三遍，详情菜单里留着走不到的分支与没有效果的 prop，一条走不到的路径靠测试活着 |
| S22-08 | 一般 | 缺陷 | 中 | 键盘与读屏的缺口：没有名字的图标按钮、链接里套按钮、排序与改日期只有拖拽一条路 |
| S22-09 | 轻微 | 测试 | 高 | `fake-*.tsx` 夹具混在源码目录并在导入时注册 mock；同一段 `vi.mock` 前言抄在约 60 个测试文件里；一条类型测试的运行期断言是空的 |
| S22-10 | 轻微 | 清理 | 高 | 一组清理项：走不到的 `"mutation"` 转圈、许可头之上的 import、没有用的 prop、过期的依赖数组等 |

### S22-01 项目级页面按负责人或创建者分组时，不是项目现任非访客成员的人的组整组不画

- **位置**：`web/apps/web/core/components/issues/issue-layouts/group-columns.tsx:293-301`、`:302-326`、`:327-332`；消费处 `web/apps/web/core/components/issues/issue-layouts/list/default.tsx:88-95`、`:122-145`，`web/apps/web/core/components/issues/issue-layouts/kanban/default.tsx:100-107`、`:154-166`，`web/apps/web/core/components/issues/issue-layouts/kanban/swimlanes.tsx:286-301`；`web/apps/web/core/store/member/project/project-member.store.ts:106-116`；服务端 `server/internal/modules/issue/adapter/postgres/queries/list_issue_groups.sql:95`、`:101`
- **现状与证据**：
  - 负责人与创建者的列只从成员表投出来：项目级（项目页、迭代页、模块页、项目视图页、归档页）取 `getProjectMemberIds(projectId, false)`（`group-columns.tsx:299`），它是项目**现有**的成员关系里去掉访客的那些（`project-member.store.ts:106-111`）；`assigneeColumns` 再加一个 `none`，`creatorColumns` 什么也不加（`:327-332`）。
  - 三个布局只画 `columns.map(...)`，不看答案里还有哪些组键。服务端却给每个负责人、每个创建者各回一组，不问他现在是不是成员（`list_issue_groups.sql:95` 的 `unnest(assignee_ids)`、`:101` 的 `created_by_id`）。
  - 同一个文件里另外两种分组已经处理了“答案里有、目录里没有”的键：标签在工作区级把 `groupIds` 并进来、没有名字的写 `—`（`group-columns.tsx:285-288`），迭代与模块把答案里已归档或认不出的键排在后面（`group-columns.test.ts:66-85` 钉着）。成员这一支没有。
  - 工作区级（个人页）取的是工作区成员表，含已结束的成员关系（`api/modules/workspace.yaml:141-155`），没有这个缺口。
- **触发条件与后果**：项目里有一个工作项的负责人后来离开或被移出项目（或工作区）、被停用，或者被降为访客；在项目页的列表或看板按负责人分组（或作为泳道）。服务端的那一组没有对应的列，这些行哪里也不画；一个工作项的负责人全是这样的人时，它在这个页面上整个消失。按创建者分组更直接：创建者离开之后，他建的所有工作项都不见了。页面没有任何提示，服务端的 `total` 仍把它们算在内。归档页最容易撞上（归档的工作项多半是早先的人建的）。数据没有丢，换一种分组就能看到；但用户看到的是“我的工作项没了”。
- **建议**：项目级也把答案的 `groupIds` 里不在现任成员表中的键补成列：名字从 `memberRoot.getUserDetails` 取（工作区成员表含已结束的关系），取不到写 `—`，排在现任成员之后、`none` 之前；这样的列不给新建的 payload。补一条“负责人已不是项目成员”的测试（`group-consumers.test.tsx` 现在只用现任成员）。工作量 小。
- **裁定核对**：`docs/v0/M4-issue-core/M4-design.md:382` 写明离开、被移出、被停用的人仍留作负责人，“页面从工作区成员列表（含已结束的成员关系）取他的显示名”；没有找到“这些人的组可以不画”的裁定。`group-columns.test.ts:179-183` 的“nerve 留着、网页没有列的分组一组也不画”（M8 P5 spec §2.13，M6-14）说的是 `target_date` 这种分组方式，不是这里的情形。

### S22-02 列表核验时整个布局卸成骨架、滚动位置丢失；展开子项与预览里的几种写都会触发

- **位置**：`web/apps/web/core/components/issues/issue-layouts/issue-layout-HOC.tsx:52-62`；滚动容器 `web/apps/web/core/components/issues/issue-layouts/list/default.tsx:118-119`、`web/apps/web/core/components/issues/issue-layouts/kanban/base-kanban-root.tsx:231`、`web/apps/web/core/components/issues/issue-layouts/spreadsheet/spreadsheet-view.tsx:72`；本片里的触发处 `web/apps/web/core/components/issues/issue-layouts/list/block.tsx:142-143`、`web/apps/web/core/components/issues/issue-layouts/spreadsheet/issue-row.tsx:197-200`
- **现状与证据**：
  - HOC 在 `getIssueLoader() === "init-loader"` 时只渲染骨架，`props.children`（整个布局）卸下（`issue-layout-HOC.tsx:52`、`:56-62`）。store 在列表“核验中”时就给 `"init-loader"`（`core/store/issue/helpers/base-issues.store.ts:66-69`）；“核验中”指有一个在途的核验读、它的工作项属于这张列表覆盖的项目（`core/store/issue/issue-verification.ts:56-58`、`:81-91`）。
  - 三种布局的滚动容器都在被卸下的子树里（见位置）。全片没有保存或恢复滚动位置的代码（`scrollTop`、`scrollTo(` 没有命中，只有表格为首列阴影读 `scrollLeft`）。
  - 触发不是异常路径。（a）列表与表格每展开一行的子项都调 `fetchSubIssues`，它读完子项之后总要对父项做一次权威核验（`core/store/issue/issue-details/sub_issues.store.ts:88-99`，`verifyParent` 恒为 `true`）。（b）预览开在列表旁边时，加或删链接（`issue-details/link.store.ts:67`）、表情（`reaction.store.ts:69`）、关注与取消关注（`subscription.store.ts:61`）、附件（`core/store/asset/root.store.ts:115`）在写确认之后都调 `refreshAuthoritative`。预览在 HOC 之外（`L/roots/project-layout-root.tsx:109`），留着；它旁边的列表换成骨架再重挂。
  - 已有测试钉住了“卸下再挂上”：`L/roots/project-lifecycle.test.tsx:137-160`（`refreshAuthoritative("parent")` 之后原容器的自动滚动注册被释放，重挂的容器不是原来那个节点，`:150`、`:156`）与 `:209-231`（标题就是“展开活过它必需的父项核验”）。这个文件在本树上 18 条通过。
- **触发条件与后果**：一个超过一屏的列表或表格，滚到下面，点某一行的子项展开箭头：子项读回来之后整个列表换成骨架（一次 `GET /issues/{id}` 的往返那么久），重挂时滚动回到顶部，刚展开的那一行不在视野里了。看板开着预览点“关注”或加一个链接：看板闪成骨架，横向滚动回到最左。数据没有错，展开的意图由 `RowExpansionProvider` 保住了；丢的是位置，而且每次都丢。把握写“中”：卸载是测试钉住的，滚动归零是由“容器是新节点”推出来的，没有在真浏览器里看。
- **建议**：核验期间不卸载布局。HOC 把布局留在树里、置为 `inert` 并盖上骨架（核验中的组照旧不给人看、不能操作，也不绕过核验），只有首读用纯骨架；或者照 `RowExpansionProvider` 的做法，把滚动位置当作 UI 意图存在布局之外、重挂后恢复。工作量 中。store 一侧把“核验中”与“首读”合成一个 `"init-loader"`、以及展开子项是否每次都要核验父项，属 S20，见交接的疑点。
- **裁定核对**：有相关裁定，这里报的是它没有覆盖到的后果，不是推翻它。M4 P12 spec D23（`docs/v0/M4-issue-core/specs/P12-web-list-pages.md:145`）：展开键“跨同范围加载骨架保留……只保留 UI 意图，不保留旧实体或绕过父项核验”；P12 评审的修复表（`docs/v0/M4-issue-core/reviews/P12-web-list-pages-review.md:265`、`:270`）；M6 P7a spec R16（`docs/v0/M6-cycles-modules/specs/P7a-work-item-planning.md:169`）：“不取改 M4 的加载（核验中的组不是可信的证据）”。它们定的是核验时不展示旧的组，以及展开意图、弹窗怎样活过骨架；滚动位置没有被讨论过（在 `docs/v0` 里查“滚动位置”“回到顶”“scrollTop”没有相关条目）。`docs/v0/M4-issue-core/M4-design.md:780` 反而把“已载入的页和滚动的位置都留着”写作拖拽那一步的目标。建议的两种改法都不展示核验中的行，与上面的理由不冲突。

### S22-03 行菜单与看板的拖到删除区把“删除”给了每个成员

- **位置**：`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/project-issue.tsx:72-81`；`web/apps/web/core/components/issues/issue-layouts/kanban/kanban-delete-drop-zone.tsx:39-45`、`web/apps/web/core/components/issues/issue-layouts/kanban/base-kanban-root.tsx:151-156`、`:194-198`、`:222-228`；对照 `web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/archived-issue.tsx:52-55`、`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/issue-detail.tsx:86-90`、`web/apps/web/core/components/issues/delete-issue-modal.tsx:60-70`、`:86-96`
- **现状与证据**：接口只许项目管理员或是创建者的成员删除（`api/modules/issue.yaml:1242-1244`；`server/internal/modules/access/domain/rules.go:150` 的 `"issue.delete": {Roles: Admin, AllowCreator: true}`）。归档行的菜单、详情的菜单、删除确认框各自实现了这条（`created_by_id === currentUser?.id || 管理员`）。项目行的菜单却是 `const isDeletingAllowed = isEditingAllowed`（`project-issue.tsx:81`），即管理员或成员；迭代页、模块页的行经它复用。看板的删除区只看能不能拖。同一条规则写了三份，第四处没有写。
- **触发条件与后果**：一个不是创建者的普通成员在列表、看板、表格、日历任一处打开行菜单：有“删除”；点开确认框、确认，确认框自己的检查拦下，弹“没有权限”的提示，不发请求。看板上他拖任意一张卡，底部出现“拖到这里删除”，放上去同样到这一步。没有越权（服务端与确认框都挡着），是给了一个必然失败的入口。
- **建议**：把“能不能删这个工作项”收成一个函数（如 `canDeleteIssue(issue)`：管理员或创建者的成员），四处都用它；看板的删除区按被拖的那张卡判断。`roots/module-layout-access.test.tsx:119-126` 现在断言成员看得到“删除”，要随之改成“创建者看得到”。工作量 小。
- **裁定核对**：查了 `docs/v0/v0-design.md`、`M4-design.md`、`plane-diff.md`、`frontend-changes.md` 里“删除”“issue.delete”的条目，没有“行菜单对成员一律显示删除”的裁定；上面那条测试记的是现状，不是裁定。

### S22-04 详情页与预览的“复制一份”不带迭代与模块

- **位置**：`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/issue-detail.tsx:92-109`、`:220-222`；对照 `web/apps/web/core/components/issues/issue-layouts/command-host.tsx:88-102`；调用处 `web/apps/web/core/components/issues/issue-detail/issue-detail-quick-actions.tsx:121`、`web/apps/web/core/components/issues/peek-overview/header.tsx:195`
- **现状与证据**：行的复制由命令宿主的 `copyOf` 起草，挑 12 个字段，含 `cycle_id`、`module_ids`（`command-host.tsx:88-102`）。详情菜单自己又写了一份 `duplicateIssuePayload`，挑 10 个字段，没有这两个（`issue-detail.tsx:92-109`），并固定 `storeType={EIssuesStoreType.PROJECT}`（`:222`）。新建弹窗的迭代、模块初值只从调用者给的 `data` 与本页来（P7a spec §2.6）。
- **触发条件与后果**：一个在迭代 C、模块 M1 里的工作项，从详情页或预览的页头点“复制一份”：表单里迭代、模块是空的；从列表那一行的菜单复制同一个工作项：表单带着 C 与 M1。同一个命令名，两个结果；用户以为复制了一份一样的，新的那份不在迭代里。
- **建议**：导出 `copyOf`，详情菜单用它，删掉 `duplicateIssuePayload`。工作量 小。
- **裁定核对**：M6 P7a spec R15（`docs/v0/M6-cycles-modules/specs/P7a-work-item-planning.md:168`）：“复制带源的可加入的迭代与模块”，正文（`:101`）只点了命令宿主的 `copyOf`；没有找到“详情的复制不带”的裁定。把握写“中”，是因为不能排除这是有意留的差别而没有写下来。

### S22-05 布局 × 页面的分派散在 5 张 `switch` 表与十来个薄的根里

- **位置**：`web/apps/web/core/components/issues/issue-layouts/roots/project-layout-root.tsx:33-46`、`web/apps/web/core/components/issues/issue-layouts/roots/project-view-layout-root.tsx:25-38`、`web/apps/web/core/components/issues/issue-layouts/roots/planning-page-layout-root.tsx:31-47`、`web/apps/web/core/components/issues/issue-layouts/issue-layout-HOC.tsx:23-37`、`web/apps/web/core/components/issues/issue-layouts/layout-icon.tsx:21-32`；四个基础根 `web/apps/web/core/components/issues/issue-layouts/list/base-list-root.tsx`、`kanban/base-kanban-root.tsx`、`calendar/base-calendar-root.tsx`、`spreadsheet/base-spreadsheet-root.tsx`
- **现状与证据**：
  - “这一页的这种布局用哪个组件”有三张 `switch`（项目页与项目视图页的两张逐字相同），骨架一张，图标一张，全都 `default: return null`；只有 `L/quick-add/form/root.tsx:57-62` 是按 `EIssueLayoutTypes` 写全的 `Record`。
  - 每种布局各有 2–3 个“页面根”（`list/roots/` 三个、`kanban/roots/` 三个、`calendar/roots/` 两个、`spreadsheet/roots/` 三个），内容几乎只是同一个权限闭包 `canEditPropertiesBasedOnProject` 加一个菜单组件；“管理员或成员才可编辑”的判断在本片出现 25 处。
  - 四个基础根重复同一套接线：`useIssues`、`useIssuesActions`、`usePageIssueFilters`、`useIssueListMount`、`useIssueListRefresh`、`isEditingAllowed`、`canEditProperties`、`renderQuickActions`；`handleCollapsedGroups` 在列表与看板里各抄一份（`list/base-list-root.tsx:151-166`、`kanban/base-kanban-root.tsx:200-215`）。
- **代价**：下一次加一种布局（Plane 有甘特图，是最可能的下一个）时，要改 5 张表、加 1 个基础根与 3–4 个页面根，没有一处在漏掉时编译失败：漏了分派表的结果是页面主体空白，漏了骨架的结果是加载时空白。加一种页面要给四种布局各补一个薄根。迭代页、模块页已经收成一张表（`L/planning-page-layouts.ts` 的 `PLANNING_PAGE_LAYOUTS`），说明这条路走得通，只是项目页、视图页、个人页、归档页没有跟上。
- **建议**：每种页面一张 `Record<EIssueLayoutTypes, …>`（缺一项编译不过），骨架与图标同理；权限闭包与基础根的公共接线各收成一个 hook。工作量 中。
- **裁定核对**：`docs/v0/frontend-changes.md`、M4 P12 与 M6 P6b 的 spec 记了“迭代页、模块页共用一张表，不按域分支”；没有找到对其余页面保持 `switch` 的裁定。

### S22-06 加一个显示属性或表格列要改约 9 处、7 个文件

- **位置**：`web/packages/types/src/view-props.ts:105`；`web/packages/constants/src/issue/common.ts:101`、`:148`、`:167`、`:253`；`web/apps/web/core/components/issues/issue-layouts/spreadsheet/spreadsheet-columns.tsx:54-67`、`:69-83`；`web/apps/web/core/components/issues/issue-layouts/spreadsheet/issue-column.tsx:35-37`、`:42`；`web/apps/web/core/components/issues/issue-layouts/properties/all-properties.tsx`；`web/apps/web/core/components/issues/issue-layouts/utils.tsx:68-75`；`web/apps/web/core/store/issue/helpers/issue-filter-helper.store.ts:67-82`
- **现状与证据**：一个显示属性的事实分在：类型 `IIssueDisplayProperties`；常量里的键表、显示名表、表格列的顺序表、表格列的明细表（图标是字符串名）；`spreadsheet-columns.tsx` 的“字符串 → 图标”表与 `SPREADSHEET_COLUMNS`（键全是可选的映射）；新的列组件与 `columns/index.ts`；卡片上的 `all-properties.tsx`（346 行，逐个属性一段，复杂度 41）；卡片高度的忽略表；store 里偏好的白名单。`issue-column.tsx:35-37` 在映射里找不到列组件时静默返回 `null`，`:42` 还单独认了 `"labels"`。
- **代价**：下一次加一列（例如预估值）时要改约 9 处、7 个文件，都没有编译期的挡：漏了 `SPREADSHEET_COLUMNS` 是有表头、整列空白；漏了 store 的白名单是偏好存了又被丢掉、刷新后开关复位；漏了图标表是表头没有图标。`all-properties.tsx` 每加一个属性长三十来行。
- **建议**：一张以属性键为键、写全的 `Record` 描述表（显示名、图标组件、表格列组件、卡片上的渲染、是否计入卡片高度），其余几处从它推出；`SPREADSHEET_COLUMNS` 改成对 `SPREADSHEET_PROPERTY_LIST` 的全映射。工作量 中。
- **裁定核对**：没有相关裁定。常量与类型两处属 S32/S33，这里只报本片这一半与跨包的总代价。

### S22-07 快捷菜单：同一段渲染抄了三遍，留着走不到的分支

- **位置**：`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/project-issue.tsx:121-170`、`archived-issue.tsx:81-128`、`issue-detail.tsx:226-274`（`clones.txt` 第 38–40 行）；`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/issue-detail.tsx:64`、`:140`、`:147`、`:153-172`、`:217`、`:220-221`；`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/helper.tsx:36-66`、`:260-271`、`:277-286`、`:292-299`；`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/index.ts:11`
- **现状与证据**：
  - 三个菜单各有一段约 45 行的 `ContextMenu` + `CustomMenu` 渲染，逐字相近；`workspace-draft/quick-action.tsx` 里还有第四份。
  - 详情菜单改写 `edit`、`copy-link` 两个键（`issue-detail.tsx:153-172`），而 `useWorkItemDetailMenuItems` 只产出 `copy`、`open-in-new-tab`、`archive`、`restore`、`delete`（`helper.tsx:274-287`）：这两段走不到，`isPeekMode` 这个 prop 因此没有任何效果；`issueToEdit` 从来没有被设置过（`:64`、`:140`、`:217`、`:220-221`）；`:147` 是一行注释掉的旧代码。
  - `helper.tsx` 的 `handleOptionalAction` 与它的“不可用”提示在产品里走不到（恢复、归档两处的调用者都保证了回调存在），却有 `helper.test.tsx` 专门测它、M6 P8 为它配了译文。三个 `useMemo(..., [factory, props])` 的 `props` 每次渲染都是新对象，从不命中。
  - `quick-action-dropdowns/index.ts:11` 把 `../../workspace-draft/quick-action` 再导出，目录的边界反了。
- **代价**：下一次给行菜单加一项或改一处样式要改三到四个文件；S22-03、S22-04 两处走偏就是在这种“各写一份”里长出来的。读详情菜单的人会以为预览模式下少两项，实际上没有区别。
- **建议**：一个 `<QuickActionsMenu items parentRef …>` 组件承接渲染；删掉走不到的分支、`isPeekMode`、`issueToEdit`、`handleOptionalAction` 与对应的测试和不起作用的 `useMemo`；草稿的菜单留在自己的目录导出。工作量 小到中。
- **裁定核对**：M6 P8 的终验记了给“不可用”提示换成译文的键（`docs/v0/M6-cycles-modules/reviews/P8-final-acceptance-review.md:70`、`:193`），没有说这条路径要保留；没有其他相关裁定。

### S22-08 键盘与读屏的缺口

- **位置**：`web/apps/web/core/components/issues/issue-layouts/calendar/dropdowns/months-dropdown.tsx:105-125`；`web/apps/web/core/components/issues/issue-layouts/calendar/dropdowns/options-dropdown.tsx:80-96`、`:126-140`；`web/apps/web/core/components/issues/issue-layouts/list/block.tsx:158-254`、`web/apps/web/core/components/issues/issue-layouts/kanban/block.tsx:241-270`、`web/apps/web/core/components/issues/issue-layouts/calendar/issue-block.tsx:99-152`、`web/apps/web/core/components/issues/issue-layouts/spreadsheet/issue-row.tsx:226-312`
- **现状与证据**：
  - 没有可读名字的图标按钮：日历月份选择器里上一年、下一年两个按钮只有一个箭头图标（`months-dropdown.tsx:105-125`）；日历“选项”的触发按钮在窄屏上文字是 `hidden md:flex`，只剩一个图标（`options-dropdown.tsx:80-96`）。
  - 交互元素套交互元素：“显示周末”是一个 `<button>` 里放一个 `Switch`（`options-dropdown.tsx:126-140`），一个开关两个焦点停靠；四种布局的行与卡片都是一个 `<a>`（`ControlLink`）包着属性按钮、下拉与菜单。
  - 手动排序（`sort_order`）、跨组改属性、日历改日期只有拖拽一条路，拖拽是指针专用的；改属性可以经行内的下拉或详情做到，手动排序与日历上的改日期在布局里没有键盘的等价物。
  - 触屏设备上日历的块是 `ControlLink disabled`（`calendar/issue-block.tsx:104`），渲染成没有 `href` 与点击处理的 `<a>`，点它只出预览浮层；要进详情得走“⋯”菜单。
- **触发条件与后果**：只用键盘或读屏的人：月份选择器里读到两个没有名字的“按钮”；列表的行被读成一个很长的链接，里面的按钮在不同读屏上行为不一；没有办法调整手动顺序。不影响指针用户。把握写“中”：这些是读代码得出的，没有用读屏或键盘实测。
- **建议**：两处图标按钮补 `aria-label`（小）；“显示周末”改成一个带标签的 `Switch`（小）；行与卡片的“链接包控件”是从 Plane 带来的结构，改动大，建议登记为 v0 后的事项，先给手动排序补一个菜单项（“上移”“下移”或“移到顶部”）作键盘的等价物（中）。
- **裁定核对**：键盘可达在这一片是被当作要求做过的：M4 P12 把泳道头“改为可键盘折叠的按钮”（`docs/v0/M4-issue-core/reviews/P12-web-list-pages-review.md:111`），分组头的折叠与新建是有名字的原生按钮（`roots/project-lifecycle.test.tsx` 里 R10 的两条钉着），P12 spec D21 定了弹层的焦点归还。已登记的无障碍遗留说的是别处：M8 设计 §15 的 M3-22–M3-24（`docs/v0/M8-open-release/M8-design.md:680`：设置页嵌套的 `main`、表情选择器无名的图标等）与 M7 交接里链接折叠栏的加号按钮（`docs/v0/M8-open-release/handoffs/M7-closeout.md:291`）；没有找到包含上面几处的条目。

### S22-09 测试夹具混在源码目录；mock 前言大量复制；一条空的断言

- **位置**：`web/apps/web/core/components/issues/issue-layouts/roots/fake-planning-page.tsx`、`web/apps/web/core/components/issues/issue-layouts/kanban/fake-kanban.tsx`、`web/apps/web/core/components/issues/issue-layouts/calendar/fake-calendar.tsx`、`web/apps/web/core/components/issues/issue-layouts/roots/fake-planning-page.test.tsx`；`web/apps/web/core/components/issues/issue-layouts/quick-action-dropdowns/archived-issue.types.test.ts:31-33`；`web/apps/web/core/components/issues/issue-layouts/group-columns.tsx:15`
- **现状与证据**：
  - 三个 `fake-*.tsx`（共 746 行）与源码同目录、同后缀，靠文件名前缀区分。`fake-kanban.tsx`、`fake-calendar.tsx` 在被导入时就注册 `vi.mock` 与 `beforeEach`/`afterEach`，用它的测试靠“先导入夹具”这个顺序成立；`fake-planning-page.tsx` 有模块级的状态，大到需要给夹具自己写一个测试（`fake-planning-page.test.tsx`）。
  - 本片测试里约 556 处 `vi.mock`，是同一段 6–8 行的前言：`@nerve/i18n` 62 个文件、`@/lib/auth/api-client` 60、`@/lib/store-context` 59、`react-router` 55、toast 54、`use-session` 47、`render-if-visible` 41、拖拽自动滚动 40。其中 `store-context` 那一条有一部分是被 `group-columns.tsx:15` 直接导入全局 `rootStore` 单例逼出来的。
  - `archived-issue.types.test.ts:31-33` 的运行期断言是 `expect(inputs).toBeTypeOf("function")`，永远成立；这个文件的价值全在 `@ts-expect-error`，而它只在类型检查时生效（要靠 `tsc` 把它算进去，vitest 不会让它红）。
  - 测试名三种风格并存：驼峰的标识符（`mountedProjectListUsesGeneratedRequest …`）、`R09`/`R10` 编号开头、整句。
- **代价**：下一次给布局测试换一个公共依赖（例如 i18n 的假实现改路径）要改约 60 个文件；新写一个布局测试的人要先抄对这八行，抄漏一行的表现是不相干的报错。夹具在源码目录里，工具的守卫只能按文件名逐个排除（见交接的疑点）。
- **建议**：前言收进一个共享的 setup 模块（或 vitest 的 `setupFiles`）；夹具搬到 `__fixtures__/` 或统一的测试支持目录，显式导出 `install()` 而不是在导入时注册；`getGroupByColumns` 改为从调用者接 store（或经 hook 取），去掉对单例的依赖；类型测试去掉空断言或改用 `expectTypeOf`。工作量 中。
- **裁定核对**：`fake-*` 是全仓的约定（`web/apps/web` 下 76 个），没有找到规定它必须与源码同目录的文档；跨切片的部分交给 S34。

### S22-10 一组清理项

- **位置**：见各条。
- **现状与证据**（都不影响行为，除非另说）：
  - 走不到的转圈：三个根判断 `getIssueLoader() === "mutation"`（`L/roots/project-layout-root.tsx:101`、`L/roots/project-view-layout-root.tsx:96`、`L/roots/planning-page-layout-root.tsx:118`），而列表的 `loaders` 只在一处被写，值只有 `"init-loader"` 或 `"pagination"`（`core/store/issue/helpers/issue-list-binding.ts:127`）；调用者传的 `"mutation"` 到 store 就被丢掉了（例如 `core/store/issue/project/issue.store.ts:32` 的 `_loader`）。
  - import 写在许可头之上：`L/list/default.tsx:1-3`、`L/list/base-list-root.tsx:1-2`、`L/kanban/default.tsx:1-4`、`L/kanban/swimlanes.tsx:1-4`、`L/kanban/base-kanban-root.tsx:1`，`L/calendar/` 里也有几处。
  - `getIssueBlockId` 的注释说的是另一个函数（`L/utils.tsx:27-35`）。
  - `IssueProperties` 的 `activeLayout` 是必填的 prop，但从不读（`L/properties/all-properties.tsx:43`、`:47`）。
  - `sub_group_by` 的类型是 `TIssueGroupByOptions | undefined`，`L/kanban/default.tsx:177` 与 `L/kanban/headers/group-by-card.tsx:90` 却用 `=== null` 判断，`L/kanban/base-kanban-root.tsx:124` 用真值判断；现在的 store 都归一成 `null`，所以没有事，换一个来源就是埋着的坑。
  - `L/filters/header/filters/state.tsx:34-39`、`assignee.tsx:39-50`、`project.tsx:35-44` 的 `useMemo` 只依赖 `searchQuery` 并关了 lint，目录晚到时选项是旧的；`sortedOptions` 永远是数组，所以其后的 `<Loader>` 分支走不到。这七个文件（616 行）在本片没有直接的测试，唯一的使用者在子工作项的筛选里（S23）。
  - `handleCollapsedGroups` 直接 `push` 进 store 里的那个数组再交回去（`L/list/base-list-root.tsx:154-158`，看板同）。
  - `BaseCalendarRoot` 每次渲染都新建 `quickActions`、`handleDragAndDrop`、`updateCalendar`（`L/calendar/base-calendar-root.tsx:128-153`、`:173-177`、`:204-218`），每个日格的拖放目标随之重新注册（`L/calendar/day-tile.tsx:78-118`）；量很小，只是白做。
  - 同一个工作项出现在多个组时 DOM `id` 重复（`L/list/block.tsx:159`、`L/kanban/block.tsx:225`、`L/calendar/issue-block.tsx:100` 的 `issue-<id>`）。
  - 列表的行自己又写了一遍打开预览的逻辑（`L/list/block.tsx:83-99`），没有用 `useIssuePeekOverviewRedirection`。
  - 子工作项的行拖不动时提示的理由不对（`L/list/block.tsx:176-186`：说的是“当前分组不能拖”）。
  - 过期的 TODO：`L/empty-states/profile-view.tsx:13`。
- **建议**：随手清掉；每条都在一小时内。工作量 小。
- **裁定核对**：这几处写死的英文提示属已登记的遗留（M8 设计 §15 的 M1-6“zh-CN 界面没有未翻译的文字”，v0 后），不在这里报。

## 4. 架构与 SOLID

**值得保留的做法：**

- **弹窗归命令宿主。** `IssueListCommandHost`（`L/command-host.tsx`）持有删除、归档、修改、复制、新建、添加已有这几种对话，行与分组头只“请求”。对话因此活过行的卸载与核验，持有者按路由的项目或权限身份结束。这是把生命周期放在对的层上。
- **请求体在写的那一轮才算。** `handleGroupDragDrop`（`L/group-drop.ts`）交出的是 `makeChange(held)`，由 store 在轮到这一次写时用当时持有的工作项来算（模块集合的增减因此不会被前一次写冲掉，`planning-drag.test.tsx` 的“works the modules out when the drag's turn comes”钉着）。拖放由 store 的队列一次一个、不乐观。
- **列的投影与拒绝在一处。** `getGroupByColumns` 给出列、列的 payload 与 `refusal`（已结束的迭代、已归档的模块、项目关了开关）；`dropRefusal` 在发请求之前就按它拦下并说出 nerve 的那句话。
- **迭代页与模块页共用一张表**（`L/planning-page-layouts.ts`、`PLANNING_PAGE_DOMAINS`），不写 `if (domain === …)`。
- **作用域放在 Provider 里**：`RowExpansionProvider`、`DraftBusyContext`、标识符宽度的作用域，各自有明确的清空时机。

**问题：**

- **开闭原则**：加布局、加页面、加显示属性都要去改既有的多张表，而且漏改不报错（S22-05、S22-06）。
- **单一出处**：“能不能删”“复制带什么”“管理员或成员可编辑”都有多份实现（S22-03、S22-04、S22-05），前两条已经走偏。
- **依赖方向**：`group-columns.tsx:15` 这个纯投影函数直接导入全局 `rootStore` 单例，是本片源码里唯一一处绕过 hook/context 取 store 的地方；本片 59 个测试文件 mock `@/lib/store-context`，它是原因之一。
- **HOC 的职责**：`IssueLayoutHOC` 把“首读”“核验中”合成同一个加载分支，用卸载来表达“暂时不可信”（S22-02）。
- **体量**：`all-properties.tsx`（346 行、复杂度 41）、`kanban/kanban-group.tsx`、`list/list-group.tsx`、`base-kanban-root.tsx` 是本片最难读的四个；前一个随 S22-06 的表可以拆开，后三个的复杂度主要来自拖放目标的注册与分页的触发写在同一个组件里。
- **“虚拟化”的实情**：行用 `RenderIfVisible`（每行一个 `IntersectionObserver`，屏外换成占位）而不是窗口化；每行还各挂一个拖放目标与一个 `document` 上的点击监听。服务端一页 100 行（看板每列 30），在这个量级上没有问题；它不是能撑住几千行的结构，这一点应该写在明处。

## 5. 测试

- **有价值的**：`kanban/drop.test.tsx`、`planning-drag.test.tsx`、`list-data.test.tsx`、`roots/project-lifecycle.test.tsx`、`read-only.test.tsx`、`roots/group-create.test.tsx` 用真的 store、真的布局与假的 HTTP，断言发出的请求（方法、路径、请求体）与 nerve 确认前后页面的样子；拒绝、晚到的应答、卸载之后的应答、权限变化都有覆盖。这是行为测试，改实现不会无故变红。`read-only.test.tsx` 把四种布局写成一张 `Record` 逐格断言，是 S22-05 想要的那种“表”。
- **脆或重复的**：约 60 个文件各自抄同一段 mock 前言，夹具在导入时注册 mock（S22-09）；拖放的测试把 `pragmatic-drag-and-drop` 的适配器换成登记表、直接调 `onDrop`，所以“落点是哪一个目标”“上半还是下半”这一步靠的是 e2e，单测里测的是落下之后的事。
- **空转的**：`archived-issue.types.test.ts` 的运行期断言（S22-09）；`helper.test.tsx` 测的是产品里走不到的路径（S22-07）。
- **缺的**（按要紧排）：
  1. 负责人或创建者已不是项目成员时的分组（S22-01）；`group-consumers.test.tsx` 只用现任成员。
  2. 不是创建者的成员看不到“删除”（S22-03）；现有的断言是反的。
  3. 详情与预览的复制带不带迭代、模块（S22-04）；`roots/planning-copy.test.tsx` 只测行的复制。
  4. `filters/header/` 下的选项组件在本片没有直接的测试。
  5. 核验前后滚动位置（S22-02）在 jsdom 里测不了，适合放进一条 e2e。

## 6. 核过、没有问题的

- **拖放的并发与回滚**：同一会话的拖放经 `IssueWrites` 的队列一次一个；请求体在轮到时才算；页面不乐观，nerve 拒绝时行留在原组、只出提示（`kanban/drop.test.tsx`、`planning-drag.test.tsx:374-385`）。落点的前后邻居在放下的那一刻按显示的顺序取，页面不乐观，所以显示的顺序就是 nerve 确认过的顺序。
- **跨组改属性**：按分组算出的改动（状态、优先级、负责人的“离开来源、加入目标”、标签、迭代的单值、模块的集合增减）与泳道的两维一起发，是一次 `PATCH`；被拒的列（已结束的迭代、已归档、关了开关）在发之前拦下，同列内只改顺序的拖放照常放行。
- **拖到删除区**：被拒之后确认框留着、只出一条错误，重试成功才关；宿主卸载之后晚到的应答不出提示（`roots/project-lifecycle.test.tsx:161-180`、`:257-267`）。
- **标签列空白的猜想**：推翻。标签由项目的包装层与列表的目录读入，行渲染时已在。
- **每次打开预览都触发列表核验的猜想**：推翻。详情只在 `acceptRead` 之后仍没有持有时才走核验（`core/store/issue/issue-details/issue.store.ts:52`）。
- **窗口重新聚焦就重读列表的猜想**：推翻。`useSessionSWR` 关了 `revalidateOnFocus`。
- **筛选下拉关着时 rAF 循环空转的猜想**：推翻。面板由 `Transition` 卸载，循环只在开着时跑。
- **看板在 `sub_group_by` 为 `undefined` 时少表头的猜想**：现在的 store 都归一成 `null`，不发生（留作 S22-10 里的一条隐患）。
- **个人页分组头的“+”**：个人页的 store 在“关注的”之外允许新建（`core/store/issue/profile/issue.store.ts:19`），对话由分组的项目或工作区的权限身份持有；与 P7a spec §2.7（R16）一致，`roots/group-create.test.tsx:188`、`:197` 两条钉着。
- **`getGroupByColumns` 对 `target_date` 返回 `undefined`、布局一组不画**：有裁定（M8 P5 spec §2.13，M6-14），`group-columns.test.ts:177-183` 钉着。
- **写死的英文**：拖拽的提示、“None”“All work items”、“(copy)”、日历的月份与星期名、表格列的占位词等，属已登记的遗留（M8 设计 §15 的 M1-6，v0 后），没有报。
- **每行的监听与观察者**：O(N)，在一页 100 行的量级上可以忽略（见第 4 节末）。
- **空态里“自动化”的链接**：路由存在（`web/apps/web/app/routes/core.ts:286-289`）。
- **看板底部固定定位的删除区会不会挡住点击**：读代码定不了；它平时不可见，e2e 里看板页的点击没有被它拦过。没有当发现报。

## 7. 复核

复核者没有看过审查过程。“重要”两条（S22-01、S22-02）逐条从代码重推；“一般”六条里缺陷类三条（S22-03、S22-04、S22-08）逐条核，结构与清理类三条（S22-05、S22-06、S22-07）照它说的场景把数重数了一遍；“轻微”两条（S22-09、S22-10）没有核。

- **跑过的**：`cd web/apps/web && pnpm exec vitest run core/components/issues/issue-layouts/roots/project-lifecycle.test.tsx`，18 个用例通过。其中 `:137-160` 在 `refreshAuthoritative("parent")` 之后断言原滚动容器的注册被释放、重挂的容器不是原来的节点（`expect(replacement).not.toBe(container)`），`:209-231` 走的正是“展开子项 → 父项核验 → 列表重读”这一条路（替身要答 `/api/v0/issues/parent` 与 `/api/v0/projects/A/issues` 两个读）。S22-02 的“卸下再挂上”由它钉着。
- 没有新增文件，没有改任何文件，没有碰 `127.0.0.1:8090`。准则只许跑已有的前端测试，S22-01 没有现成的用例能跑出来（`group-columns.test.ts`、`group-consumers.test.tsx` 里成员一支只有现任成员），结论靠读；S22-02 的“滚动归零”同样没有在真浏览器里看。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S22-01 | 成立（触发比原文写的更常见，见下） | 重要 | 读 | 列只从 `getProjectMemberIds(projectId, false)` 投（`group-columns.tsx:293-301`），它是现任成员去掉访客（`project-member.store.ts:106-111`；接口只列 `is_active` 的，`members.sql:13-21`）；三个布局只画 `columns.map`（`list/default.tsx:122`、`kanban/default.tsx:154-156`、`swimlanes.tsx:286-301`）；服务端按负责人行、创建者各回一组，不问成员关系（`list_issue_groups.sql:95`、`:101`）；离开与降级都不动负责人行（`members.sql:53-58`、`cascade.sql:51-57`，`M4-design.md:382`、`:189`）。没有找到“可以不画”的裁定 |
| S22-02 | 成立 | 重要（把握中） | 跑（卸载与重挂）+ 读（触发与滚动） | 核验中 → `"init-loader"`（`base-issues.store.ts:66-69`）→ HOC 只渲染骨架（`issue-layout-HOC.tsx:52-62`）；三个滚动容器都在 HOC 的 children 里（`list/base-list-root.tsx:171-193`、`kanban/base-kanban-root.tsx:229-260`、`spreadsheet/base-spreadsheet-root.tsx:130-147`）；片内没有存取滚动位置的代码。有裁定（M6 P7a spec R16、M4 P12 spec D23），都没有谈滚动；后果比原文写的略重，见下 |
| S22-03 | 成立 | 一般 | 读 | `project-issue.tsx:81` 的 `isDeletingAllowed = isEditingAllowed`；确认框 `delete-issue-modal.tsx:70`、`:86-96` 在不是创建者也不是管理员时弹权限提示、不发请求；`kanban-delete-drop-zone.tsx:39-44` 不看是谁的卡。没有越权。这一行是 Plane 的原样，文档里没有裁定 |
| S22-04 | 成立 | 一般（把握中） | 读 | `issue-detail.tsx:92-109` 的 10 个字段没有 `cycle_id`、`module_ids`，表单的初值只读 `data`（`issue-modal/form.tsx:207-208`），`sourceIssueId` 只用来读描述与复制内容（`description-read.ts:49`、`base.tsx:78`）；`command-host.tsx:88-102` 带这两个。R15 的规则写的是“复制带……”，没有把详情除外 |
| S22-05 | 成立 | 一般 | 读（逐处数过） | 分派 3 张（两张逐字相同）、骨架 1 张、图标 1 张，全是 `default: return null`，数得出 5 张；页面根实数是 12 个（原文写 11，含 14 行的 `archived-issue-root.tsx`）。另有一处原文没列：store 的白名单 `issue-filter-helper.store.ts:87` 还写着四个布局名的字面量 |
| S22-06 | 成立 | 一般 | 读（逐处数过） | 类型、四张常量表、图标名表、`SPREADSHEET_COLUMNS`（键可选）、`issue-column.tsx:35-37` 的静默 `null`、卡片高度的忽略表、store 的 `displayPropertyNames` 都在原文说的位置 |
| S22-07 | 成立 | 一般 | 读 | 详情菜单的工厂只出 `make-a-copy`、`open-in-new-tab`、`archive`、`restore`、`delete`（`helper.tsx:274-287`），`issue-detail.tsx:154`、`:167` 改写的 `edit`、`copy-link` 两个键不存在，`isPeekMode` 无效果；`setIssueToEdit` 只在 `kind === "edit"` 时调用（`helper.tsx:121`），详情菜单没有这一项；`project-issue.tsx:121-173` 与 `issue-detail.tsx:226-273` 的渲染 `diff` 只差两行 |
| S22-08 | 成立（一处说重了，见下） | 一般（把握中） | 读 | `months-dropdown.tsx:105-125` 两个按钮只有图标；`options-dropdown.tsx:80-96` 窄屏下文字 `hidden`、只剩图标；`:126-140` 是 `button` 里放 `Switch`；`ControlLink` 是包着整行的 `<a>`（`control-link.tsx:45-57`）；日历块在手机上 `disabled`，成了没有 `href` 的 `<a>`（`calendar/issue-block.tsx:104`、`control-link.tsx:35-40`） |

### S22-01

试着推翻的四条路都没有走通，反而多出两个触发。

- **上游有没有把这些组并进来**：没有。成员 store 只持有现任的成员关系，列表的 store 不改组键；`getGroupByColumns` 的 `groupIds` 在成员一支根本没有读（`memberIds`、`memberColumns` 都不取它）。
- **服务端会不会不回这一组**：会回。分组键直接取 `issue_assignees` 的行与 `issues.created_by_id`，没有与成员关系相交。
- **负责人行会不会随离开而清掉**：不会。`EndMember` 只把成员关系置为不活跃，`DemoteMemberships` 只改角色；设计写明他们“仍是已有工作项的负责人”。
- **有没有裁定或已登记的遗留**：没有。`group-columns.tsx:24-28` 的注释与 M8 P5 spec §2.13 说的是 `target_date` 这种**分组方式**没有列；`P7c-measure-agpl-review.md` §7 里没有相关条目。
- **触发比原文写的更常见**：按创建者分组不需要任何人离开。访客可以向收集箱提交（`rules.go:157` 的 `intake.submit` 含访客），提交者就是工作项的创建者（`submit_intake.go:64`），接受之后它进入项目的列表；`creatorColumns` 去掉访客，所以**访客提交、已被接受的工作项在“按创建者分组”下全部不画**。访客自己打开这一页按创建者分组，自己建的也看不到。这是收集箱的设计用法，不是边角。
- **同一根因的另一类触发（把握低，没有逐条走到底）**：项目级的状态列与标签列同样只从目录投（`group-columns.tsx:234-251`；`:285` 只在工作区级并入 `groupIds`），成员、状态、标签的目录在项目布局挂载时各读一次（`use-project-fetch.ts:65-67`，`revalidateOnFocus` 关着）。别人在另一个会话里新建状态、标签或加入成员并用到工作项上之后，本会话的列表重读回来的新组没有列，行同样不画，直到目录被重读（打开对应的下拉、进详情、换项目或刷新）。少见、会自己恢复，不另立一条；但修的时候应一并处理：**任何分组下，答案里有而目录里没有的键都补成一列**（名字取不到写 `—`），不只补成员一支。

级别维持“重要”：数据没有丢，所以不是“阻塞”；但它是常见用法上的错误结果，页面没有任何提示，`total` 还把看不见的行算在内。

### S22-02

机制成立，裁定核对也成立；两处要补正，一处是我没能核到的。

- **骨架持续的时间比原文写的长**：原文说“一次 `GET /issues/{id}` 的往返那么久”。`inFlight` 是在整个 `read()` 结束之后才清的（`issue-verification.ts:199-203`），而 `read()` 在拿到工作项之后还要等 `refreshScopes` 把每张可见的列表重读一遍（`:272`、`:275-287` → `issue-list-binding.ts:228-230`）；`useIssueListRefresh` 在 HOC 之外的基础根里调用（`list/base-list-root.tsx:94`、`kanban/base-kanban-root.tsx:110`），骨架期间列表仍算“可见”。所以是**工作项的读加上列表的重读**两次往返，上面那份测试的替身也要答这两个读。
- **触发处多一个**：`verification.require`（`issue-list-binding.ts:224`，写确认后无法从实体判断成员关系的行，如带提及、关注筛选的列表）同样进 `inFlight`，同样把列表换成骨架。
- **裁定**：R16 写的是“核验时布局整个换成加载……这是构造上的，不是偶然……不取改 M4 的加载（核验中的组不是可信的证据）”。它接受的是“核验中不给人看旧的组”，并逐项处理了展开意图（D23）、弹窗（R16）、看板自动滚动的注册（P12 评审 `:270`）；滚动位置不在其列，`M4-design.md:780` 还把“滚动的位置都留着”写作目标。原文的两种改法（留在树里置 `inert` 并盖上骨架，或把滚动位置存在布局之外）都不展示核验中的行，与裁定不冲突。按“裁定没覆盖到的后果”报是对的。
- **没有核到的**：滚动归零本身。重挂的容器是新节点由测试钉着，新节点的 `scrollTop` 为 0 是 DOM 的事实，片内又没有恢复的代码，推断是稳的；但没有在真浏览器里看过，所以把握仍记“中”。

级别维持“重要”：每次展开子项、在预览里点表情/关注/加链接/传附件都会发生，在超过一屏的列表里表现为整页闪一下并跳回顶部；不丢数据、不出错的结果，所以到不了“阻塞”。

### S22-08

事实逐处属实，“一般”合适。一处说重了：**“日历上改日期只有拖拽一条路”**。在日历的块上按回车能打开预览（`calendar/issue-block.tsx:102`），预览与详情里的日期字段可以用键盘改；真正没有键盘等价物的只有**手动排序**（`sort_order` 只经拖放写）。另外，“链接里套按钮”是 Plane 的原结构，M4 处理过的“嵌套按钮”（P12 spec A9、P14）是 `button` 里套 `button`，不是这里的 `<a>` 包着控件，所以确实不在已登记的遗留里。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”。S22-01 之下写的两类触发（访客提交者、目录过期）与它同一根因，并在那一条里，不另立编号。
