# S27 前端：工作区、设置、引导与文件

## 1. 范围与读法

被审的树是 `6aa1afaa`。路径都相对 `web/apps/web/core/components/`，出了这个目录的写全路径。

- **源码全读**：清单里的 141 个文件、10859 行（`account/` 6、`appearance/` 2、`assets/` 13、`auth-screens/` 4、`instance/` 3、`onboarding/` 19、`settings/` 39、`workspace/` 55），没有略读的；只转出口的 `index.ts` 也看了。
- **测试**：45 个文件、5255 行（41 份测试、4 份夹具）。先看了全部文件名与 171 个用例的标题；全文读了 18 份、2014 行（38%）：`account/auth-forms/password.test`、`account/deactivate-account-modal.test`、`onboarding/root.test`、`onboarding/onboarding-place.test`、`onboarding/switch-account-modal.test`、`settings/helper.test`、`settings/profile/content/pages/security.test`、`assets/fake-image-picker`、`assets/fake-profile-page`、`assets/image-picker.test`、`assets/image-upload-modal.test`、`workspace/logo.test`、`workspace/delete-workspace-modal.test`、`workspace/members/invite-modal.test`、`workspace/settings/use-membership-changes.test`、`workspace/use-invitation-answer.test`、`workspace/sidebar/favorites/fake-favorites-sidebar`、`workspace/sidebar/favorites/favorites-drag.test`（最长的一份）。其余 27 份只看了标题与开头的替身清单。
- **出切片跟读**（只为判断本片的发现，发现仍记在代码所在处）：`web/apps/web/core/lib/` 的 `wrappers/authentication-wrapper.tsx`、`use-landing.ts`、`landing.ts`、`in-session.ts`、`invitation-link.ts`、`place-between.ts`、`fake-form.ts`；`core/hooks/` 的 `use-workspace-invitation.ts`、`use-open-workspace.ts`、`use-sign-out.ts`、`use-refusal-toast.ts`、`use-invitation-preview.ts`、`use-route-workspace.ts`、`use-profile-upload.ts`、`use-drop-highlight.ts`、`navigation-preferences.ts`；`core/store/` 的 `user/index.ts`、`user/profile.store.ts`、`workspace/index.ts`、`member/workspace/workspace-member.store.ts`、`project/project.store.ts`、`asset/upload-session.ts`、`theme.store.ts`、`command-palette.store.ts` 的相关段；`core/components/navigation/` 的 `use-navigation-items.ts`、`project-actions-menu.tsx`、`use-project-actions.ts`；`app/(all)/workspace-invitations/page.tsx`、两个设置布局、`extended-project-sidebar.tsx`、`sidebar.tsx`；`web/packages/utils/src/url.ts`、`validation.ts`，`web/packages/propel/src/button/button.tsx`，`web/packages/hooks/src/use-outside-click-detector.tsx`；`server/internal/modules/workspace/domain/workspace.go` 的 `checkName`、`server/internal/shared/url.go`；`tools/keywords.json` 的 `workspace-address-route`；e2e 只看了 `identity/`、`workspace/`、`smoke/` 的文件名与几处断言。
- **文档**：`v0-design.md`、`frontend-changes.md`、`plane-diff.md`、M2/M3 设计与 M3 的 P8a、P8b、P9、P11、closeout 几份 spec、M4 P15 spec、`M8-open-release/reviews/P7c-measure-agpl-review.md` §7，都是按关键词查的，没有通读。
- **扫描线索**：`findings.tsv` 里本片 29 条（复杂度 4、过长函数 10、文件过长 1、非空断言 12、另 2 条），`clones.txt` 8 行（4 组），逐条看过；成了发现的是 `projects-list-item.tsx`（S27-04）与两处拷贝（S27-04、S27-11）。
- **跑过**：只有一行 `node -e` 核对 `validateWorkspaceName` 的正则对几个名字的结果（S27-02），没有跑 vitest，没有碰容器与 `127.0.0.1:8090`。没有在浏览器里实测；凡是靠读代码推出的行为都照实写了把握。

## 2. 结论

这一片的质量是两层的。Nerve 自己重写过的部分（文件与图片上传、收藏夹、邀请、成员与工作区的改动、引导的落点）职责清楚：页面“发出改动、只在发出它的会话里跟进”的规则收在 `followInSession` 与几个小 hook 里，判定是纯函数，上传会话的归属与迟到的回答都有守卫，没有找到越权、开放重定向、丢数据或删错对象的路径，没有阻塞项，也没有够得上“重要”的。从 Plane 留下来、只做了接线的部分（侧栏的项目列表与项目行、工作区菜单、设置的窄屏导航、工作区名字的前端校验）是这一片毛病集中的地方：三处真实会遇到的小错（限量列表里拖到末行之下被排到全部项目的最后、工作区名字被前端用写死的英文挡住、窄屏设置菜单选了不收），以及一个 327 行、管七件事、拖放登记靠偶然才对的组件。测试上，文件类组件的测试很好（真 store、假网络、真 DOM）；表单类的单测把表单库整个换成替身，看不到字段规则与提交之后的界面，侧栏的项目行、工作区菜单、邀请页的图标重试没有任何单测。可以放心在上面继续迭代，动侧栏项目列表之前先把 S27-04、S27-05 收掉。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S27-01 | 一般 | 缺陷 | 高 | 侧栏只显示前 N 个项目（默认 N=10）时，把项目拖到最后一行的下半，被排到全部项目的最后而不是这一行之后；扩展侧栏搜索之后同样 |
| S27-02 | 一般 | 缺陷 | 高 | 工作区名字的前端规则比 nerve 严得多（不许句号、逗号、括号、`&`、`/` 等），提示是写死的英文；经接口建的这类工作区在设置页改不了时区与规模 |
| S27-03 | 一般 | 缺陷 | 中 | 窄屏下设置页的导航菜单选了条目不收起，盖在新页面上；项目设置的那一份还丢了外框与限高 |
| S27-04 | 一般 | SOLID | 中 | `SidebarProjectsListItem` 一个函数 327 行管七件事；拖放登记靠父组件每次渲染给新回调才跟得上 `key` 重挂的节点，菜单与页头的那份是拷贝 |
| S27-05 | 一般 | SOLID | 高 | 项目的五个导航项（地址、图标、角色、开关）在侧栏与页签栏各写一份，侧栏的项目行两份都算 |
| S27-06 | 一般 | SOLID | 中 | `ImagePicker` 与 `AttachmentPicker` 各自实现同一套“上传命令”的状态机与拖放判定，两份的判定次序已经不同 |
| S27-07 | 一般 | 缺陷 | 中 | 引导的邀请步骤在 `form` 上吞掉 Enter，“继续”“稍后再说”“再加一行”这些按钮按 Enter 没有反应，只能用空格 |
| S27-08 | 一般 | 测试 | 中 | 表单类单测把 react-hook-form 换成不渲染字段的替身、静态渲染看不到提交之后的界面；“换账户之后迟到的回答”在 12 份文件里各证一遍 |
| S27-09 | 一般 | 测试 | 高 | 没有任何单测的：侧栏项目行与项目列表（674 行）、工作区菜单、成员表的三个组件、邀请页图标的重试；S27-01、03、07 的路径单测与 e2e 都没有 |
| S27-10 | 轻微 | 架构 | 中 | 成员设置页一半按路由取工作区、一半经 store 里读 router store 的 getter；守卫只认两种写法，认不出这一类 |
| S27-11 | 轻微 | 清理 | 高 | 清理项合并：只写不读的 `localStorage`、对着不滚动的容器的两个 effect、渲染中 `setState`、多写者的全局布尔、空壳 `Disclosure`、没人管的定时器、原样的字节数等 |

### S27-01 限量的项目列表里拖到末行之下，被排到全部项目的最后

- **位置**：
  - `workspace/sidebar/projects-list.tsx:61-63`（`displayedProjects` 是前 N 个）、`:203`（`isLastChild` 按显示出来的最后一行算）
  - `workspace/sidebar/projects-list-item.tsx:182`、`:190-193`、`:202-212`（末行的 `reorder-below` 记作 `DRAG_BELOW`，交出 `shouldDropAtEnd = true`）
  - `workspace/sidebar/use-project-drop.ts:24-32`（原样交给 store）
  - 跨片：`web/apps/web/core/store/project/project.store.ts:400-404`（`dropAtEnd ? "end" : "before"`）、`web/apps/web/core/lib/place-between.ts:31`（`"end"` 取全部项目的末尾，不看 `droppedOnId`）、`web/apps/web/app/(all)/[workspaceSlug]/(projects)/extended-project-sidebar.tsx:43-47,125`（搜索筛过的列表同样按筛后的最后一行算 `isLastChild`）、`web/apps/web/core/hooks/navigation-preferences.ts:20,33-34`（默认 `navigation_project_limit: 10`，大于 0 即限量）
- **现状与证据**：“放在末行之下”在组件里的意思是“排到我这一份列表的最后”，在 store 里的意思是“排到调用者在这个工作区的全部项目的最后”。两份列表都可能只是全部项目的一段：主侧栏默认只显示前 10 个，扩展侧栏按搜索词筛。`placeAt` 本来就有 `"after"`（`place-between.ts:27,31`），只是这条路没有用它。
- **触发条件与后果**：调用者加入了 11 个以上的项目、没有改过默认的限量；在主侧栏把任一项目拖到第 10 行的下半（那里画着“放在其下”的指示线）。结果 `sort_order` 被算成“全部项目的最后一个再加一步”，这个项目从主侧栏消失，要到“更多项目”里才找得到；期望是成为第 10 个。扩展侧栏里搜 `api` 得到三行，把第一行拖到第三行之下，同样跑到全部项目的末尾。不丢数据，重排一次可以改回。
- **建议**：`useProjectDrop` 与 `updateProjectSortOrder` 把第三个参数从“是否在末尾”改成放下的位置（`"before" | "after"`），末行之下传 `"after"` 与末行的 id；`placeAt` 不用改。补一条 store 的用例（12 个项目、放在第 10 个之后）与 `use-project-drop.test.ts` 的一行。工作量：小。
- **裁定核对**：M3 设计 3.16–3.18、4.10，`specs/P8b-web-project-data.md:177`（`updateProjectSortOrder(project, droppedOnId, dropAtEnd)` 的由来，只说“从调用者的项目此刻的顺序算出”），`frontend-changes.md` 与 `plane-diff.md` 搜 `dropAtEnd`、`navigation_project_limit`，没有讨论过限量或筛选之后的末行。Plane 的行为相同，属于照搬过来的。e2e 的 P8 (page) 只拖“第三个到第一个”。

### S27-02 工作区名字的前端规则比 nerve 严，提示写死英文

- **位置**：
  - `workspace/settings/workspace-details.tsx:198-200`（设置页，`validate: validateWorkspaceName(value, true)`）
  - `workspace/use-create-workspace.ts:143-148`（`/create-workspace` 与引导的创建步骤共用的规则）
  - 跨片：`web/packages/utils/src/validation.ts:26`、`:48-70`（规则与五句英文），`server/internal/modules/workspace/domain/workspace.go:164-181`（nerve 的 `checkName`）
- **现状与证据**：nerve 只要求名字非空、至多 80 个字符、含一个字母或数字、不含 NUL 与网址。前端另用 Plane 留下的 `validateWorkspaceName`：`/^[\p{L}\p{N}\s_-]+$/u`，再加一张“注入风险字符”表。用 `node -e` 核过：`Acme Inc.`、`R&D`、`Acme, Inc`、`A/B`、`C++ 组`、`市场部（华东）` 都不过这条正则，`Tom's team` 落在风险字符表上。不过时 react-hook-form 把函数返回的字符串原样当作提示，五句都是英文字面量（`"Workspace name can only contain letters, numbers, spaces, hyphens, and underscores"` 等），不经 `t()`。个人资料的表单在同一批改造里已经写明“名字的规则是 nerve 的，页面只查必填”（`settings/profile/content/pages/general/form.tsx:43-46`），工作区这两处没有跟上。
- **触发条件与后果**：
  1. 在网页上建工作区或改名时，名字里带句号、逗号、括号（含全角）、`&`、`/`、`+` 的任何一个：字段下方出现一句英文，中文界面下也是；nerve 其实接受这个名字。
  2. 经接口或 `nerve workspaces create` 建了这样的工作区（例如 `Acme, Inc.`），管理员在设置页只想改时区或规模：提交时 `name` 先过不了前端规则，请求不发出，必须先把名字改成前端肯收的才能保存别的字段。
- **建议**：照个人资料表单的做法，前端只查必填与 80 个字符（文案走已有的 `common.errors.required`、`workspace_creation.errors.validation.name_length`），其余交给 nerve，它的拒绝已经由 `creationRefusal` 落到字段下；设置页同样让 nerve 的字段错误落到 `name` 下。`validateWorkspaceName` 随之没有调用方，删掉。工作量：小。
- **裁定核对**：M3 设计 3.10（“名称不能含网址”是 nerve 的规则）、`specs/P9-web-workspace-pages.md:78`（只定了 `creationRefusal` 与 slug 的文案）、M2 设计 4.2、`frontend-changes.md`，没有一处裁定保留 Plane 的前端名字规则；P7c 记录 §7 没有登记。若是有意保留，至少文案要进语言文件，设置页也不该因为没动过的名字挡住别的字段。

### S27-03 窄屏下设置页的导航菜单选了条目不收起

- **位置**：
  - `settings/mobile/nav.tsx:29-31`（只有点在菜单之外才收）、`:36-48`
  - `settings/sidebar/item.tsx:57-61`（`as: "link"` 的条目是一个没有 `onClick` 的 `Link`，类型上也给不了）
  - `settings/project/sidebar/root.tsx:13-31`（不收 `className`）
  - 跨片：`web/apps/web/core/store/theme.store.ts:37,132-134`（开合记在全局 store，离开设置页也不复位）、`web/apps/web/app/(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/layout.tsx:30`
- **现状与证据**：`md` 以下，设置页的侧栏换成一个汉堡按钮加一块绝对定位的下拉。收起它的只有两条路：再按一次按钮，或 `useOutsideClickDetector` 报告点在 `sidebarRef` 之外。下拉里的条目在 `sidebarRef` 之内，点它只是路由跳转；布局不随子路由重挂，`settingsSidebarCollapsed` 保持 `false`。另外 `SettingsMobileNav` 给下拉传 `className="max-h-100 rounded-lg border border-subtle pb-3"`，工作区的侧栏根收下了，项目设置的 `ProjectSettingsSidebarRoot` 的 props 只有 `projectId`，布局里又用行内箭头函数把它包成组件（每次渲染都是新的组件类型），外框、圆角与限高都没有落到它身上。
- **触发条件与后果**：窗口窄于 768px，打开工作区设置，点汉堡按钮，选“成员”。地址与下面的页面换了，菜单仍盖在页面左上（工作区设置的限高 25rem），要再点一次别处才看得到内容；带着打开的菜单离开设置页，下次回来它还开着。只影响窄屏，没有数据后果。没有在浏览器里实测。
- **建议**：`SettingsMobileNav` 在 `pathname` 变化时收起（一个 effect），或给 `SettingsSidebarItem` 的 `link` 形态加可选的 `onClick` 由下拉传入；`ProjectSettingsSidebarRoot` 收 `className`，布局里不再用行内组件。工作量：小。
- **裁定核对**：`plans/P8a-web-workspace-data.md:3570`（只把开合状态从设置 store 挪到 `ThemeStore`）、`frontend-changes.md`、M3 closeout 的键盘清单，都没有提到选中之后是否收起。e2e 没有窄屏设置页的故事。

### S27-04 `SidebarProjectsListItem` 管七件事，拖放登记靠偶然才对

- **位置**：
  - `workspace/sidebar/projects-list-item.tsx:65-431`（一个函数 327 行，12 个 store、路由与偏好的 hook）
  - 拖放：`:133-219`，依赖数组在 `:219`（带一条 `exhaustive-deps` 的豁免）；拖动预览用 `createRoot` 现画一棵树，`:150-168`
  - `:275`（`<Disclosure key={`${project.id}_${URLProjectId}`}>`）
  - 全局布尔：`:221-224`；滚动与自动展开：`:228-252`；默认页签的地址：`:101-114`；菜单：`:330-382`
  - `workspace/sidebar/projects-list.tsx:50,201,204`（每次渲染一个新的 `handleOnProjectDrop` 与 `handleCopyText`）
  - 拷贝：`:345-382` 与 `web/apps/web/core/components/navigation/project-actions-menu.tsx:48-85`（`clones.txt` 记了其中 24 行）
- **现状与证据**：这个组件同时负责（1）拖放的登记与预览，（2）手风琴的开合与路由命中时自动展开，（3）命中时滚到可见，（4）按导航模式与页签偏好决定点一行去哪，（5）复制、归档、设置、离开的菜单，（6）离开项目的弹窗，（7）维护“侧栏里有菜单开着”的全局布尔。其中两处是靠别处的偶然才对的：
  - `Disclosure` 的 `key` 带着路由的 `projectId`，每次在项目之间跳转，每一行的整棵子树（含 `projectRef` 指的那个 `div`）都重挂。登记拖放的 effect 的依赖里没有这个节点，它之所以会重跑，只因为父组件的 `useProjectDrop()` 每次渲染都返回一个新函数（`use-project-drop.ts:24`），而父组件恰好也订了路由。也就是每次父组件渲染，每一行都注销再登记一遍 `draggable` 与 `dropTargetForElements`。
  - `Disclosure` 自己的开合状态没有人用：没有 `Disclosure.Button`，面板的显隐由外面的 `Transition show={isProjectListOpen}` 决定；`key` 只为让 `defaultOpen` 重新取值，而这个值已经不起作用。
- **代价**：
  - 下一次有人把 `useProjectDrop` 的返回值用 `useCallback` 稳定下来（很自然的一步优化），跳转一次项目之后拖放就登记在已经卸下的节点上，侧栏的拖动无声地失效；现有的测试抓不到（没有这个组件的单测，e2e 的 P8 不在拖动之前换项目）。
  - 给项目行的菜单加一项或改一项的条件，要改 `projects-list-item.tsx` 与 `navigation/project-actions-menu.tsx` 两处。
  - `toggleAnySidebarDropdown` 由每个项目行、用户菜单、工作区菜单各自写同一个布尔，后写的赢：一行在别的菜单开着时挂上会把它写成 `false`，带着打开的菜单卸下会把它留在 `true`（收起的侧栏的窥视随之不再自动收）。
- **建议**：照同目录 `favorites/favorites.helpers.ts:76-130` 的写法抽一个 `useProjectRowDragAndDrop`：行与手柄用 `useState` 的回调 ref，回调经 `useLatest` 读最新值，effect 只依赖节点与 id；去掉 `Disclosure` 与它的 `key`，面板直接由 `isProjectListOpen` 决定；菜单改用 `ProjectActionsMenu`；默认页签的地址抽成一个小 hook 与页签栏共用。工作量：中。
- **裁定核对**：`frontend-changes.md:377`（只说手柄是指针专用）、M7 `plans/P5b-web-intake-files-embed.md:29`（“431（不碰）”，说明这份文件一直被绕开）、M4 `reviews/P16-web-cleanup-inventory.md:109,226`（只改了一个局部名）。没有裁定说这样的结构是有意的。

### S27-05 项目的导航项在侧栏与页签栏各写一份

- **位置**：
  - `workspace/sidebar/project-navigation.tsx:26-35`（`TNavigationItem` 的第二份定义，没有别处引用）、`:72-126`（五项的表）、`:129-132`
  - 跨片：`web/apps/web/core/components/navigation/use-navigation-items.ts:43-96`（同样的五项），`navigation/tab-navigation-root.tsx:32`（类型的第一份）
  - `workspace/sidebar/projects-list-item.tsx:101-107`（已经调了 `useNavigationItems`）、`:421`（又渲染 `ProjectNavigation`）
- **现状与证据**：工作项、迭代、模块、视图、收集箱五项，各自的 `key`、`href`、图标、`access`、`shouldRender`（`cycle_view`、`module_view`、`viewEntryOn`、`intakeEntryOn`）、`sortOrder`，两处逐项相同，只差 `?? false` 与 `!!` 的写法（所以扫描没有报成拷贝）。侧栏的项目行为了算默认页签已经用 `useNavigationItems` 得到过滤、排好的一份，展开之后 `ProjectNavigation` 再按自己的表算一遍。入口的规则当初特意收成 `intakeEntryOn`、`viewEntryOn` 两个共用的函数，表本身却没有收。
- **代价**：加一种项目页面，或改某一项对访客是否可见，要改这两张表（命令面板另有一处）；漏改一处时侧栏与页签栏不一致，没有守卫或测试会报红（两边的测试各测各的表）。
- **建议**：`ProjectNavigation` 直接用 `useNavigationItems` 的结果，只保留自己的渲染与待处理数；删掉 `project-navigation.tsx` 里的类型与表。工作量：小。
- **裁定核对**：`frontend-changes.md:301`（“三处入口共用 `intakeEntryOn`”，说的是规则函数，不是表）、M7 P5a spec §2.5、P6a spec R14。没有裁定要求两张表分开。

### S27-06 两个选择器各自实现同一套上传命令

- **位置**：
  - `assets/image-picker.tsx:29-39`、`:55-69`、`:70-101`、`:102-111`、`:112-120`、`:126-149`、`:240-244`
  - `assets/attachments/picker.tsx:29-39`、`:54-71`、`:72-100`、`:101-110`、`:111-121`、`:127-148`、`:203-207`
- **现状与证据**：`UploadSession`（store）已经把准备、上传、确认、恢复收成一个状态机，这是好的。两个组件在它上面各写了一遍同样的东西：`life`/`pending` 两个 ref 与 `alive()` 的写法、按 `recovery` 三选一的 `perform`、`cancel` 的五步复位、按 `readyAsset`/`recovery` 取按钮文案的三元链、把 `FileSelectionError`/`UploadFailure` 换成文案键的函数、拖放时对 `files`/`items` 的三条判定。差别只在图片多一步“绑定到归属者”与预览。两份已经开始走样：拖放的判定次序不同（图片先判“不是文件”再判目录，附件反过来），拖进一段带格式的文字（两个 `items`、零个文件）两边都说成“只能选一个文件”。
- **代价**：`UploadSession` 加一种恢复方式或阶段时，两个组件的 `perform` 与文案链各要改，共四处；改拖放的判定要改两处并各补一组用例（`image-picker.test.tsx:93-113` 与 `attachments/picker.test.tsx` 各有一组）。
- **建议**：抽一个 `useUploadCommand(upload, after)`（给出 `perform`、`cancel`、`working`、`failure`、`label`，`after` 是图片的绑定或附件的 `onUploaded`）与一个纯函数 `droppedFile(dataTransfer)`（给出文件或拒绝的种类），两个组件只留各自的排版。工作量：中。
- **裁定核对**：M5 设计、`specs/P7b-content-lifecycle.md`、M5 各阶段的 review 里搜 `AttachmentPicker`、`ImagePicker`，只有各自的行为要求，没有要求两份独立实现。

### S27-07 引导的邀请步骤吞掉 Enter，按钮只能用空格触发

- **位置**：`onboarding/steps/team/root.tsx:64-66`；受影响的按钮在 `:71-78`、`:81-86`，以及 `workspace/invite-modal/fields.tsx:122-129`（去掉一行）
- **现状与证据**：`<form onKeyDown={(e) => { if (e.code === "Enter") e.preventDefault(); }}>`，本意是地址框里按 Enter 不提交（Plane 留下的写法）。`keydown` 冒泡到 `form`，所以焦点在表单里任何原生按钮上时按 Enter，默认动作（合成一次点击）同样被取消。成员页的邀请弹窗用同一组字段，没有这一行，Enter 正常提交。
- **触发条件与后果**：只用键盘的人走到这一步，Tab 到“继续”或“稍后再说”按 Enter，没有反应，也没有提示；按空格可以。角色下拉不受影响（Headless UI 自己处理按键）。没有在浏览器里实测，按键的默认动作是按规范与两个引擎的通行行为推的，所以把握记中。
- **建议**：去掉 `form` 上的处理；若要保留“地址框里 Enter 不提交”，只在地址输入框上拦，或者干脆与成员页的弹窗一致、让 Enter 提交。工作量：小。
- **裁定核对**：M3 closeout 处理过表单里 Enter 的另外两种情形（`specs/closeout.md:265` 的 K11：`CustomSelect` 上按 Enter 提交表单；`:385` 起的“一种规则”：输入框自己的有效性），在它与 `frontend-changes.md` 里搜 `onKeyDown`、`preventDefault`，没有提到邀请步骤 `form` 上的这一行。没有裁定。

### S27-08 表单类单测的设计：替身太深，看不到提交之后

- **位置**：
  - 把 react-hook-form 整个换掉的：`settings/profile/content/pages/security.test.tsx:29`、`settings/profile/content/pages/general/form.test.tsx`、`onboarding/steps/profile/root.test.tsx`（替身在 `web/apps/web/core/lib/fake-form.ts:23-38`：`Controller` 不渲染，`watch` 恒为空串，`isValid` 恒真）
  - 静态渲染加控件替身的（共 9 份，用 `@/lib/fake-controls`）：`account/deactivate-account-modal.test.tsx:54`、`workspace/members/invite-modal.test.tsx:90`（两处注释写明“渲染之后设的东西这里看不到，交给 e2e”）、`workspace/delete-workspace-modal.test.tsx:36-39`（按 `shown.inputs` 的次序取输入框）
  - “另一个标签页换了账户之后才到的回答”：`onboarding/root.test.tsx:166-179` 等 12 份文件各有一组 `it.each(lateSettlings)`
- **现状与证据**：这一类测试用 `renderToStaticMarkup` 渲染一次，控件换成只记 props 的替身，测试直接调 `onChange`、`onClick` 或表单的提交回调。它们证明了“提交时向 store 发了什么、回答之后调了哪个跟进”，但看不到任何渲染之后的状态：拒绝的原因是否显示在字段下、对话框是否还开着、按钮是否禁用。换掉表单库的三份更进一步，字段的规则根本不在场，例如安全页的 `isButtonDisabled`（新旧相同、两次不一致、强度不够，`security.tsx:113-124`）与个人资料的必填，单测一条也碰不到。`lateSettlings` 的矩阵在每个调用方重证一遍 `followInSession` 的同一个性质。
- **代价**：改一个表单的字段规则或错误的显示方式，这些单测全绿；真正挡得住的只有 e2e（A7、W4、W9 等），反馈慢一个量级。反过来，重排两个输入框、换一个按钮的 `variant`，测试会红，行为却没有变。12 组迟到回答的用例每加一个调用方再多两条，证的仍是同一行 `if (!inSession()) return`。
- **建议**：新写的表单测试照 `assets/` 那一组的做法（jsdom、真表单库、真 store、只替网络与时间），`account/auth-forms/password.test.tsx` 就是一个不大的样子；迟到回答的性质留在 `in-session` 自己的测试里，调用方用一条“改动经 `followInSession` 发出”的守卫或各留一条代表用例。不必回头重写已有的。工作量：中（只管新的则小）。
- **裁定核对**：M3 设计 7.1 与各 spec 要求“每个改动只在发出它的会话里跟进”并要有测试，没有要求每个调用方各证一遍；替身的写法是 M3/P9 起沿用的惯例，没有成文的裁定。这是横切的问题，另见给 S34 的提示。

### S27-09 关键路径上缺的测试

- **位置**（都没有同名或间接的单测）：
  - `workspace/sidebar/projects-list-item.tsx`（431 行）、`workspace/sidebar/projects-list.tsx`（243 行）
  - `workspace/sidebar/workspace-menu-root.tsx`（207 行）、`workspace/sidebar/dropdown-item.tsx`
  - `workspace/settings/members-list.tsx`、`member-columns.tsx`、`invitations-list-item.tsx`、`useMemberColumns.tsx`
  - `account/auth-forms/invitation-logo.tsx`（95 行）、`account/auth-forms/auth-header.tsx`
  - `settings/mobile/nav.tsx`、`appearance/theme-switcher.tsx`
- **现状与证据**：收藏夹的测试挂的是真的 `AppSidebar`，却把 `projects-list` 换成了空组件（`favorites/favorites-drag.test.tsx:67`、`fake-favorites-sidebar.tsx:49`），所以项目列表与项目行在单测里一次也没有被渲染过；它们的行为只由 e2e 的 P8 (page)（拖第三个到第一个）与 S8（键盘语义）各碰一下。成员表、工作区菜单的主路径由 W4、W7、W11 等 e2e 覆盖。`InvitationLogo` 是一个带三个 ref 的小状态机（自动重读一次、之后只认手动重试、卸载后不再写状态），单测与 e2e 都没有：W5 的预览 `workspace_logo_url` 是 `null`，F16 测的“Retry image”是已登录的 `ProfileImageRetry`。登录表单的单测只有注册时地址去空白的两条，登录、拒绝落到字段或横幅、弱密码的横幅靠 A1–A3。
- **代价**：S27-01、S27-03、S27-04、S27-07 这四条都落在没有测试的地方，这不是巧合。动项目行（S27-04 的重构）之前没有任何可以先跑的安全网。
- **建议**：按价值排：（1）给项目行的拖放写一组照 `favorites-drag.test.tsx` 的测试（捕获 pragmatic-dnd 的登记、按它的次序回放），至少含“换项目之后仍登记在当前节点上”与“限量列表的末行之下”；（2）`InvitationLogo` 用 `workspace/logo.test.tsx` 的台子补三条（到期自动重读一次、再失败只留按钮、手动重试成功后恢复自动）；（3）`SettingsMobileNav` 一条选中即收起。工作量：中。
- **裁定核对**：M3、M7、M8 各阶段记录的“遗留”与 P7c 记录 §7，没有登记这些缺口。

### S27-10 成员设置页一半按路由、一半按 router store 取工作区

- **位置**：`workspace/settings/members-list.tsx:31-52`；`workspace/settings/invitations-list-item.tsx:41-47`；跨片 `web/apps/web/core/store/member/workspace/workspace-member.store.ts:156-167,193-235`、`tools/keywords.json:2853-2863`
- **现状与证据**：同一个组件里，`getFilteredWorkspaceMemberIds(workspaceSlug)` 用路由的 slug，而 `workspaceMemberIds`、`workspaceMemberInvitationIds`、`getSearchedWorkspaceMemberIds`、`getSearchedWorkspaceInvitationIds`、`getWorkspaceMemberDetails`、`getWorkspaceInvitationDetails` 都在 store 里读 `routerStore.workspaceSlug`。M3 收尾定过“工作区的页面从路由读工作区，router store 晚一次提交”（`workspace-address-route`），守卫只认 `currentWorkspace` 与不带 slug 的 `allowPermissions` 两种写法，并且只管列出的 20 个文件（`members-list.tsx` 不在其中），这一类经 getter 间接读的认不出。
- **代价**：现在的后果只是换工作区进入成员页的那一次提交里，列表按上一个工作区取详情（可能闪一下“没有匹配的成员”），下一次提交就对了。但下一次要在别的地方列某个工作区的成员（例如不在该工作区的路由下），这些 getter 会给出路由所在工作区的人，守卫不报红。
- **建议**：这几个 getter 收一个 `workspaceSlug` 参数（`getFilteredWorkspaceMemberIds` 已经是这样），组件传路由的；守卫的 `content` 加上这几个名字。工作量：小。
- **裁定核对**：`tools/keywords.json` 的 `workspace-address-route`（M3/closeout，K12）与 `use-route-workspace.ts` 的注释。规则本身支持这条发现；它没有被覆盖到。

### S27-11 清理项（合并）

- **位置与现状**：
  - `workspace/sidebar/projects-list.tsx:37,106-115`：`isAllProjectsListOpen` 写进 `localStorage`，全仓没有读它的地方（初值恒为 `true`），项目列表的折叠刷新后不保留，而旁边的“工作区”“收藏”两节是保留的。
  - `workspace/sidebar/projects-list.tsx:39,74-104`：`isScrolled` 的监听与 `autoScrollForElements` 都挂在 `containerRef` 的 `div` 上，它不是滚动容器（滚动在 `SidebarWrapper` 的 `ScrollArea`），所以顶上的分隔线从不出现，拖动时靠近边缘也不会自动滚。
  - `workspace/sidebar/workspace-menu-root.tsx:75-79`：在 `Menu` 的 render prop 里对父组件 `setState`（“Update local state directly”），React 在开发模式下会警告在渲染别的组件时更新状态。
  - `workspace/settings/member-columns.tsx:50-93`：`Disclosure` 没有按钮也没有面板，是空壳。
  - `workspace/settings/workspace-details.tsx:176-178,263-266`、`onboarding/steps/workspace/create.tsx:147`、`workspace/create-workspace-form.tsx:100`：`typeof window !== "undefined" && …` 与 `{window && window.location.host}` 是服务端渲染时代的遗留写法（前者不成立时会画出 `false/slug`）。
  - `settings/profile/modal.tsx:31-35`、`workspace/delete-workspace-modal.tsx:63-66`、`workspace/members/invite-modal.tsx:41-44`：关闭之后用没有人清的 `setTimeout` 复位；300–350 毫秒内重开，页签或刚填的内容会被这个定时器清掉。
  - `assets/attachments/item.tsx:54`、`assets/attachments/picker.tsx:171`、`assets/attachments/preparations.tsx:55`：文件大小原样显示字节数（`10485760 B`）。
  - `workspace/settings/invitations-list-item.tsx:75-83`：删除邀请借用移出成员的确认框，`userDetails.id` 里放的是邀请的 id，文案是“对方将不能再访问这个工作区”。
  - `workspace/settings/invitations-list-item.tsx:131-160`：按 `TContextMenuItem[]` 画菜单项的 23 行，与工作项的四个快捷菜单是同一段拷贝（`clones.txt`）。
  - 零碎：`workspace/sidebar/help-section/root.tsx:40` 注释掉的一行 prop；`workspace/sidebar/user-menu-root.tsx:11,15` 同一个模块两条 import；`onboarding/header.tsx:68` 在 `canGoBack &&` 里又写 `disabled={!canGoBack}`；`onboarding/steps/workspace/create.tsx:200-213` 表单里的按钮没写 `type`，靠 `preventDefault` 才不提交；`settings/helper.ts:9` 的 `any`。
- **代价**：各自很小；合起来是这一片里“从 Plane 接过来没有再看”的痕迹，读的人要逐个判断是不是有意的。
- **建议**：顺手清；`isAllProjectsListOpen` 改用另两节已经在用的 `useLocalStorage`，或者删掉那两次写。工作量：小。
- **裁定核对**：`frontend-changes.md`、M3 closeout、`M2-auth/plans/closeout.md:525`（登记的是 `projects-list.tsx` 复制链接的失败提示，现在走 `useCopyProjectLink`）里没有这些项。Plane 的 `isAllProjectsListOpen` 同样只写不读，属于照搬。

## 4. 架构与 SOLID

- **职责划分**：这一片是八个目录的合集，没有共同的抽象，各自的边界大体对。`assets/` 最清楚：`UploadSession` 与图片的租约在 store，组件只管一次操作的界面，会话由打开它的那一层持有并在关闭、换目标、卸载时释放（`image-upload-modal.tsx`、`use-profile-upload.ts`），忙的状态绑在会话对象的身份上，所以旧会话迟到的回答关不掉新的弹窗。`workspace/` 下把“页面拿 nerve 的回答做什么”收成不渲染的小 hook（`use-membership-changes`、`use-invitation-changes`、`use-invitation-answer`、`use-create-workspace`、`use-project-drop`），把判定收成纯函数（`invitationView`、`invitationRefusal`、`creationRefusal`、`resumedPlace`、`favoriteLink`、`instructionAt`/`getCanDrop`/`dropOf`），组件里几乎不剩业务分支。这两种做法值得保留并照着写新的。
- **依赖方向**：组件经 hook 读 store，没有直接碰传输层的。两处反向或越层的小耦合：`web/apps/web/core/hooks/use-workspace-invitation.ts:16` 从 `components/workspace/invite-modal/refusal` 取函数（hook 依赖组件目录）；`projects-list-item.tsx:47` 为一个 CSS 类名常量引 `issues/issue-layouts/utils`。`assets/project-cover.tsx:13` 用 `root.issue.active` 当“这一代 store 还活着”的开关，这个约定不看 `use-profile-upload.ts` 读不懂（给 S17/S21 的提示）。
- **开闭**：设置的三套侧栏（个人、工作区、项目）都由 `@nerve/constants` 的分组表加一张 `Record<页签, 图标>` 驱动，漏一个图标类型检查就红，加一页只动常量与图标表，这是好的。反例是 S27-05 的两张导航表。
- **单一职责**：超过 150 行的函数有 10 个。读下来真正混了不相干职责的只有 `SidebarProjectsListItem`（S27-04）；`AuthPasswordForm`（234 行，登录与注册靠 `mode` 分支合在一个组件里）、`WorkspaceDetails`、`GeneralProfileSettingsForm`、`SecurityProfileSettings`、`WorkspaceCreateStep` 长在逐字段重复的 JSX 上，职责是单一的，不值得为行数去拆。`ImagePicker` 与 `AttachmentPicker` 的问题是重复而不是混杂（S27-06）。
- **接口隔离**：`SettingsMobileNav` 要的 `hamburgerContent` 声明了 `className` 与 `isMobile` 两个 prop，`isMobile` 从不传，`className` 只有一个实现收（S27-03）。`ConfirmWorkspaceMemberRemove` 靠“`userDetails.id` 是否等于当前用户”在离开与移出之间分流，又被邀请的删除借去用（S27-11），三种用途一个组件，文案因此对不上。
- **没有过度设计**：没有只有一个实现的接口或只转发的层。`favorite-items/common/` 的五个小组件拆得偏细，但各有一份清楚的说明，不算问题。

## 5. 测试

- **有价值的**：`assets/` 的一组（`image-picker`、`image-upload-modal`、`attachments/list`、`attachments/picker`、`preparations`、`project-cover-picker`、`form.images`、`workspace-details.images`）用真的 store 与上传会话、假的网络边界、jsdom 里的原生控件，断言的是请求的次数与次序、焦点、预览的创建与释放、StrictMode 下不泄漏、卸载与迟到的回答不越界，是这一片里最能挡住回归的测试。`favorites-drag.test.tsx` 把 pragmatic-dnd 的登记截下来按库的次序回放，用表驱动列出每条落点规则与应发的 PATCH，可读性好。纯函数的几份（`onboarding-place`、`invitation-view`、`refusal`、`favorites.helpers`、`favorite-link`）短而准。
- **偏脆或偏弱的**：见 S27-08。另外 `favorites-drag.test.tsx` 与 `favorites-menu.test.tsx` 各有十几条几乎相同的 `vi.mock`（`clones.txt` 记了 27 行），落点的判断靠 `.bg-accent-primary` 与 `ring-2` 两个类名（`favorites-drag.test.tsx:161-166`），换样式会红。本片 41 份测试共约 200 处 `vi.mock`。
- **空转的断言**：没有找到恒真的断言。最接近的是换掉表单库之后的“拒绝落在字段下”：断言的是 `setError` 被调用，不是字段下出现了文字。
- **命名**：用例的标题是完整的句子，读得懂；偏长，但承担了说明。
- **缺的**：见 S27-09。e2e 对这一片的主路径覆盖是全的（A1–A3、A7–A10、A12、W1–W9、W12、P8、S8、F6、F16），所以缺口主要在边界与没有人碰的旧组件上。

## 6. 核过、没有问题的

- **`next_path` 与开放重定向**：校验在 `web/packages/utils/src/url.ts:26-73`（必须以单个 `/` 开头、不许反斜杠与控制字符、用假基址解析后主机不变），唯一的使用处是 `authentication-wrapper.tsx:56-62,91-93` 的 `<Navigate>`，是应用内的跳转；指向某个工作区的 `next_path` 还要过 `followedNextPath`（只跟进自己的工作区）。邀请链接经 `URLSearchParams` 编码后放进 `next_path`（`lib/invitation-link.ts:21-31`）。没有找到绕过的写法。代码属 S18、S31。
- **删除工作区的“取消”会不会提交表单**：`@nerve/propel` 的 `Button` 默认 `type="button"`（`web/packages/propel/src/button/button.tsx:16`），所以 `delete-workspace-modal.tsx:181` 的取消不提交；提交时还要过 `confirmed(values)`（名字与确认词都按提交的值比）。
- **停用、离开、删除之后去哪**：停用成功由 `tokenManager.endSession` 结束本标签页的会话，`AuthenticationWrapper` 送去登录页；离开与删除先等 nerve 成功，store 在同一次改动里把工作区从列表拿掉（`store/workspace/index.ts:175-190`），再 `navigate("/")`，落点按剩下的工作区算，不会回到刚离开的那个。被拒绝时对话框留着、原因在提示里。
- **邀请页的图标重读会不会打转**：`InvitationLogo` 每个邀请只自动重读一次（`life.current.automatic`），图片成功加载之后才恢复自动；到手就过期或再次失败只留下重试按钮。`PublicLogo` 的定时器在卸载、换地址时清掉。
- **图片上传的迟到回答**：`ImagePicker.perform` 的每一步之后都过 `alive()`（挂载、操作序号、会话仍是当前），取消与卸载递增序号；`ImageUploadModal` 的忙绑在会话对象上，会话失效时自己关。`image-upload-modal.test.tsx` 的四条证明了卸载、重开、绑定中的 Escape 与背板。
- **关闭了创建工作区时引导停在一句话上**：是 M2/M3 的既定做法（M3 设计 3.11、`M3-design.md:452`），文案说明去要邀请链接；邀请页是公开页，接受之后回到引导，`resumedPlace` 把他放在资料步骤，`afterProfile` 因为已有工作区直接结束。
- **换主题之后整页重载**：有裁定（M4 的 `specs/P15-web-collaboration-drafts-search.md:85` 与 `handoffs/M2-closeout.md:265` 的 §9）：只在本会话里 nerve 确认之后应用并重载。
- **侧栏项目菜单里“离开项目”只给访客**（`projects-list-item.tsx:374`）：管理员与成员在项目的成员页离开（`frontend-changes.md:370`），与 Plane 相同，不是漏。
- **成员页搜索时会不会丢掉筛选与排序**：`getSearchedWorkspaceMemberIds` 是在筛过、排过的 id 上再按词过滤（`workspace-member.store.ts:193-207`）。
- **邀请表单发出之后是否清空**：成功时由 `useWorkspaceInvitationActions` 自己 `reset`（`use-workspace-invitation.ts:83`），取消时弹窗另清；被拒绝时保留各行。
- **引导各步的进度写入**：`onboarding_step` 是按键合并的（`profile.store.ts:62-76`），分步只写一个键不会抹掉别的；资料的改动与结束串行发出。

## 7. 复核

复核者没有看过审查过程，只拿到上面的记录与发现清单。这一片没有“阻塞”与“重要”。九条“一般”都核了：缺陷类四条（S27-01、02、03、07）优先，结构类三条与测试类两条照它说的场景数了要动的处数。“轻微”的 S27-10、S27-11 按规矩不核。每条先只看位置、从代码推一遍，再对照审查者的说法与 `docs/v0` 里的裁定。

**跑过的**（都是一次性的 `node -e`，没有新增文件，没有跑 vitest，没有碰容器、浏览器与 `127.0.0.1:8090`）：

- S27-01：在 `web/apps/web` 下用真的 `placeAt`（`core/lib/place-between.ts`）与真的 `attachInstruction`、`extractInstruction`（`@atlaskit/pragmatic-drag-and-drop-hitbox` 1.1.0 的 `tree-item`）。12 个项目、显示前 10 个、行高 40、`mode: "last-in-group"`、`currentLevel` 与 `indentPerLevel` 都是 0，把第 3 个放到第 10 行的不同高度上：
  - y = 5、21、29：指令是 `reorder-above` 或 `make-child`，组件记作 `DRAG_OVER`，store 用 `"before"`，`sort_order` 得 150535，第 3 个成为第 9 个，仍在前 10。
  - y = 31、39：指令是 `reorder-below`，组件记作 `DRAG_BELOW`，store 用 `"end"`，`sort_order` 得 185535，成为 12 个里的第 12 个，不在前 10。
  - 同一处改用 `"after"` 得 160535，在第 10 与第 11 之间。
- S27-02：用真的 `validateWorkspaceName(name, true)`（`web/packages/utils/src/validation.ts`）跑了 9 个名字。`Acme Inc.`、`R&D`、`Acme, Inc`、`A/B`、`C++ 组`、`市场部（华东）` 得到 “…can only contain letters, numbers, spaces, hyphens, and underscores”，`Tom's team` 得到 “…cannot contain special characters like…”，`Acme Corp`、`研发一部` 通过。
- 没跑的：S27-03、S27-07 要真的浏览器（jsdom 没有布局，也不实现按键激活按钮），准则第 2 节没有允许的跑法。这两条仍然只是读出来的。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S27-01 | 成立 | 一般 | 跑 | 实测重现；触发区是末行的下四分之一，不是记录写的“下半”；没有裁定 |
| S27-02 | 成立 | 一般 | 跑 | 实测重现；提交时 `handleSubmit` 校验全部字段，没动过的名字也挡；没有裁定。触发不算少见，后果轻，级别不动 |
| S27-03 | 成立 | 一般 | 读 | `toggleSettingsSidebar` 全仓只有 `nav.tsx` 两处调用，条目是 `sidebarRef` 之内的 `Link`；没能在浏览器里看 |
| S27-04 | 成立 | 一般 | 读 | effect 的其余依赖都是稳定的，换项目之后重跑确实只靠 `handleOnProjectDrop` 的新身份；菜单两处、布尔三个写者都数到了 |
| S27-05 | 成立 | 一般 | 读 | 两张表逐项比过相同；`key` 的类型是 `string`，两份测试各测各的，漏改不报红 |
| S27-06 | 成立 | 一般 | 读 | 四处属实，切片之外还有第五处（`editor-assets.ts:96-101`）；三元链都落到默认分支，类型不报错 |
| S27-07 | 成立 | 一般 | 读 | `Button` 是原生 `button`，全仓只有这一处吞 Enter；e2e 只用 `click`；没能在浏览器里看 |
| S27-08 | 部分成立 | 一般 | 读 | 前半（替身太深、两处脆的取法）属实；后半（迟到的回答各证一遍）不成立，那是裁定 P2 的条件，审查者的裁定核对漏了它 |
| S27-09 | 成立 | 一般 | 读 | 逐个 grep 过测试的引用；`member-columns.tsx` 的 `NameColumn` 有一份间接的测试，记录写“没有”不全对，其余属实 |
| S27-10 | 未核 | 轻微 | — | 轻微不核 |
| S27-11 | 未核 | 轻微 | — | 轻微不核 |

### S27-01 成立，一般

- **事实都对上了。** `projects-list.tsx:61-63` 取前 N 个，`:203` 的 `isLastChild` 按显示出来的最后一行算；`projects-list-item.tsx:182` 给它 `"last-in-group"`，`:190-193` 与 `:202-212` 把末行的 `reorder-below` 记作 `DRAG_BELOW` 并交出 `true`；`use-project-drop.ts:30` 原样传给 store；`project.store.ts:404` 用 `"end"`；`place-between.ts:31` 的 `"end"` 取 `items.length`，不看 `droppedOnId`。`joinedIn`（`project.store.ts:607-610`）是调用者在这个工作区的全部项目。
- **一处不准：触发区是下四分之一，不是“下半”。** `tree-item` 的 `standardHitbox` 在 `client.y >= bottom - height/4` 时才给 `reorder-below`；`currentLevel` 与 `indentPerLevel` 都是 0 时 `"last-in-group"` 与 `"standard"` 的判定相同。手风琴模式下 `projectRef`（`projects-list-item.tsx:276-282`）包着展开的子导航，所以算的是整块的下四分之一。末行其余四分之三都是“放在它之前”。这不改变结论，只是触发面比记录写的小一半。
- **试着推翻的三处，都没推翻。**
  - 默认限量是不是真的 10：是数据库的默认值（`plane-diff.md:123`：`navigation_project_limit` 新加 `DEFAULT 10`），前端的 `NERVE_DEFAULTS`（`navigation-preferences.ts:18-21`）只是在设置到达之前照它显示。
  - 有没有测试证明现在的行为是要的：`project.store.changes.test.ts:215-222` 把 `true` 定义成“放在他的最后一个之后”，夹具只有两个项目，证的是没有限量时的情形；`use-project-drop.test.ts:43-46` 只证原样转交。
  - 有没有裁定：`specs/P8b-web-project-data.md` 第 3 节第 15 条只定了“轮到它发出时才从此刻的顺序算”；在 `docs/v0` 里搜 `dropAtEnd`、`shouldDropAtEnd`、`isLastChild`、`more_projects`，没有讨论过限量或筛选之后的末行。
- **级别**：不丢数据，项目还在“更多”里，重排一次可以改回；条件是加入的项目多于限量并且放在末行的下四分之一。一般合适。

### S27-02 成立，一般

- **事实都对上了。** 设置页（`workspace-details.tsx:198-200`）与创建表单（`use-create-workspace.ts:143-148`）都用 `validateWorkspaceName(value, true)`，全仓只有这两个调用方；函数返回的英文字面量由 `errors.name.message` 原样画出（`workspace-details.tsx:216-220`、`onboarding/steps/workspace/create.tsx:115-117`、`create-workspace-form.tsx:78-80`）。nerve 的 `checkName`（`server/internal/modules/workspace/domain/workspace.go:164-181`）只查非空、80 个字符、NUL、UTF-8、含字母或数字、不含网址；`Acme Inc.` 不算网址（`shared/url.go:20-27` 的主机名一支要求点后面还有 2–6 个字母）。
- **后果（2）成立。** 设置页的按钮走 `handleSubmit(onSubmit)`（`workspace-details.tsx:294-296`），react-hook-form 在提交时校验全部登记的字段，`name` 没动过也校验，不过就不调 `onSubmit`，`updateWorkspace` 不发出。
- **触发比记录写的常见一点。** 关闭了创建工作区的实例，工作区都由 `nerve workspaces create --name …` 建（`M3-design.md:452-453`），名字只过 nerve 的规则，所以后果（2）不限于“碰巧用接口建的”。后果（1）在引导的第一步就可能遇到（公司名带句号、`&`、括号很常见）。
- **裁定**：`specs/closeout.md:384-390` 的“一种规则”处理过两个相近的情形。邮箱：控制者裁定页面的规则可以比 nerve 严（只认 ASCII 的域名），但那一条的提示是走语言文件的。状态的名字：经 API 建的 120 个字符的名字过不了页面的 `maxLength`，改法是删掉页面的规则、交给 nerve。工作区的名字两处都没有提到，`validateWorkspaceName` 在 `docs/v0` 里只出现在各 plan 的 import 行。没有裁定挡住这条。
- **级别**：提示说得清楚，改个名字就能过，没有数据后果。虽然不少见，仍是一般。

### S27-03 成立，一般

- `toggleSettingsSidebar` 与 `settingsSidebarCollapsed` 在 `core`、`app` 里只有 `settings/mobile/nav.tsx:26-47` 与 `store/theme.store.ts:37,132-134` 用到，没有随路由收起的地方。
- `useOutsideClickDetector`（`web/packages/hooks/src/use-outside-click-detector.tsx:29-41`）只在 `mousedown` 落在 `ref` 之外时回调；工作区设置的条目是 `SettingsSidebarItem` 的 `as="link"`（`settings/workspace/sidebar/item-categories.tsx:55-62`、`settings/sidebar/item.tsx:57-61`），在 `sidebarRef` 之内。
- 工作区的布局（`settings/(workspace)/layout.tsx:40-43`）传的是稳定的组件，换子路由不重挂；项目的布局（`settings/projects/[projectId]/layout.tsx:29-32`）的行内箭头函数每次渲染让下拉的内容重挂，开合不变，传下去的 `className` 被 `ProjectSettingsSidebarRoot`（`settings/project/sidebar/root.tsx:13-31`）丢掉。
- 下拉里的页头有返回工作区的按钮（`settings/workspace/sidebar/header.tsx:36-42`），也在 `sidebarRef` 之内，所以“带着打开的菜单离开设置页，下次回来还开着”这一句有实际的路径。
- 没有窄屏设置页的 e2e，`docs/v0` 里只有 `specs/P8a-web-workspace-data.md:75` 把开合挪进 `ThemeStore`，没有提到选中之后是否收起。没能在浏览器里看，把握仍是中。

### S27-04 成立，一般

- **“靠偶然才对”核实了。** 登记拖放的 effect 的依赖是 `[projectId, isLastChild, projectListType, handleOnProjectDrop, highlightIssueOnDrop]`（`projects-list-item.tsx:219`）。`useDropHighlight` 返回的是 `useCallback(…, [owner])`，`owner` 按 `scope` 字符串记忆（`hooks/use-drop-highlight.ts:8,17-67`），是稳定的；前三个是原始值。所以 `Disclosure` 的 `key`（`:275`）在换项目时让 `projectRef` 指的 `div` 换成新节点之后，effect 之所以重跑，只因为 `useProjectDrop()` 每次渲染返回新函数（`use-project-drop.ts:24`）。把它稳定下来，拖放就留在已卸下的节点上。
- **`Disclosure` 自己的状态不起作用，也核实了。** Headless UI 2.2.10 的 `Disclosure.Panel` 先读 `useOpenClosed()`，有值就按它定显隐；面板在 `Transition show={isProjectListOpen}` 之内（`:408-424`），读到的是 `Transition` 的状态。
- **处数**：菜单是 2 处（`:345-382` 与 `navigation/project-actions-menu.tsx:48-85`，后者唯一的使用者是 `tab-navigation-root.tsx:139`）；`toggleAnySidebarDropdown` 是 3 个写者（`projects-list-item.tsx:221-224`、`user-menu-root.tsx:37-40`、`workspace-menu-root.tsx:65-67`），读者是 `resizable-sidebar.tsx:107`。
- 327 行是扫描的数（`findings.tsv`，不计空行与注释），函数在文件里占 `:65-431`。

### S27-05 成立，一般

- `project-navigation.tsx:72-126` 与 `navigation/use-navigation-items.ts:42-96` 的五项逐项比过：`i18n_key`、`key`、`name`、`href`、图标、`access`、`shouldRender`、`sortOrder` 都相同，只差 `?? false` 与 `!!`。`TNavigationItem` 定义了两份（`project-navigation.tsx:26-35` 只有本文件用，`tab-navigation-root.tsx:32` 被 9 个文件引用）。
- 漏改不报红：`key` 的类型是 `string`，没有按页签的联合类型兜底；`project-navigation.test.tsx` 与 `use-navigation-items.test.tsx` 各测自己的表。
- 处数：加一种项目页面要改这两张表，命令面板的 `power-k/config/navigation/project-commands.ts` 是另一种形状的第三处。N 是 2 到 3，代价是真的，不大。

### S27-06 成立，一般

- 两份逐段比过，重复的是：`life`/`pending` 与 `alive()`（`image-picker.tsx:29-30,74`，`attachments/picker.tsx:29-30,76`）、按 `recovery` 三选一（`:82-86`，`:83-87`）、`cancel` 的复位（`:102-111`，`:101-110`）、文案的三元链（`:112-120`，`:111-121`）、错误换文案键（`:240-244`，`:203-207`）、拖放的三条判定（`:133-148`，`:134-147`）。
- **处数比记录写的多一处。** 按 `recovery` 三选一在切片之外还有一份：`web/apps/web/core/hooks/editor/editor-assets.ts:96-101`。加一种恢复方式要动 5 处（两个 `perform`、两条文案链、编辑器这一处），三元链都落到默认分支（`upload.start()`、`"upload_save"`、`"upload"`），类型检查不报。建议因此可以更小：把“按 `recovery` 续上”收成 `UploadSession` 的一个方法，三处都用它。
- 走样的地方属实：文件数为 0 的目录项，图片在 `:134-138` 先答“不是文件”，附件在 `:139-141` 先答“目录”；带格式的文字（两个 `items`、零个文件）两边都答“只能选一个”。
- 在 `docs/v0` 的 spec 与 review 里（不算 plan）搜 `AttachmentPicker`，没有要求两份独立实现的裁定。

### S27-07 成立，一般

- `onboarding/steps/team/root.tsx:64-66` 在 `form` 上对 `e.code === "Enter"` 一律 `preventDefault`；受影响的三个按钮都是原生的 `button`：`:71-78` 直接写的，`:81-86` 的两个经 `@nerve/propel` 的 `Button`（`web/packages/propel/src/button/button.tsx:29-35`，没有自己的按键处理）。Enter 激活按钮是 `keydown`/`keypress` 的默认动作，在 `form` 上取消之后不再合成 `click`；空格的激活在 `keyup`，不受影响。
- 全仓只有这一处写 `code === "Enter"`。e2e 的 W1（`w1-create-workspace.spec.ts:239-394`）对这一步的按钮只用 `click()`，没有按键的断言。`specs/closeout.md` 与 `frontend-changes.md` 里的 `onKeyDown` 都与这一行无关。
- 顺带：`code` 是物理键，小键盘的 Enter 是 `NumpadEnter`，这一行不挡它，所以地址框里按小键盘的 Enter 仍会提交。这一行连本意也没有挡全，更支持“去掉它”的建议。
- 没能在浏览器里看，把握仍是中；不影响指针用户，空格可用，一般合适。

### S27-08 部分成立，一般

- **前半属实。** 换掉 react-hook-form 的是 3 份，用 `fake-controls` 的是 9 份，`renderToStaticMarkup` 的是 10 份；`fake-form.ts:23-38` 的 `Controller` 不渲染、`watch` 恒为空串、`isValid` 恒真。两处脆的取法都在：`delete-workspace-modal.test.tsx:36-39` 按 `shown.inputs` 的次序取输入框，`deactivate-account-modal.test.tsx:29` 按 `variant === "error-fill"` 找按钮。
- **代价比记录写的还重一点。** 安全页的 `isButtonDisabled`（`security.tsx:113-119`：新旧相同、两次不一致、强度不够）不只单测碰不到：e2e 的 A7 (page)（`a7-change-password.spec.ts:17-90`）断言了两条拒绝落在字段下与强度提示，文件里没有一处断言按钮的禁用。这条规则哪一层都没有测试。
- **后半不成立：迟到的回答各证一遍是裁定的条件，不是重复。** `specs/P9-web-workspace-pages.md` 第 3 节第 2 条（裁定 P2，`:192`）接受把会话核对收进 `followInSession`，条件是“每个组件不经它自己跟进时由它自己的 vitest 发现”；2.13 的表（`:143-159`）逐个组件列出“守着它的 vitest”；预检的 A-M1（`:226`）正是因为有三处缺这样的测试而补的；P11（`specs/P11-web-states-labels-and-cleanup.md:139`）与收尾的检查表第 13 行（`specs/closeout.md:333`）沿用。这些用例证的不是 `followInSession` 里的那一行，而是“这个调用方的跟进确实经过它”，去掉它们，调用方绕开 `followInSession` 就没有测试发现。审查者的裁定核对写“没有要求每个调用方各证一遍”，与这几处相反。本片里有 `lateSettlings` 的文件是 13 份，不是 12 份。
- **写法本身是成文的。** “组件的测试照 P8b 的写法：服务端渲染，控件换成 `fake-controls`”写在 `specs/P9-web-workspace-pages.md:38`，`fake-form.ts` 是裁定 T7-b 把三份替身合成一份的结果（`specs/P11-web-states-labels-and-cleanup.md:39,99`）。记录说“没有成文的裁定”不准；但那几处只定了怎么写，没有权衡过看不到字段规则的代价，审查者给了新的理由（M5 的 `assets/` 一组后来有了更好的样子），可以报。
- **结论**：留下前半（新的表单测试用真的表单库；补上安全页自己的规则；两处取法改成按名字取），级别一般；“迟到的回答”那一半与建议里“调用方各留一条代表用例”应当划掉。

### S27-09 成立，一般

- 在 `core` 与 `app` 的 `*.test.ts(x)` 与 `fake-*` 里搜这些组件的文件名与导出名：`projects-list` 只出现在三处把它换成替身的 `vi.mock`（`favorites-drag.test.tsx:67`、`favorites-menu.test.tsx:48`、`(projects)/sidebar.test.tsx:47`），`workspace-menu-root` 只出现在 `top-navigation-root.test.tsx:30` 的空替身，`projects-list-item`、`members-list`、`invitations-list-item`、`invitation-logo`、`settings/mobile/nav` 没有任何引用。
- **一处不准**：`member-columns.tsx` 的 `NameColumn` 被 `dropdowns/member/avatar.test.tsx:15,56-62` 渲染过（测的是成员头像），算一份间接的测试；记录写“都没有同名或间接的单测”对它不全对。
- e2e：侧栏项目的拖动由 `p8-project-preferences.spec.ts:294-297,361-373` 碰到（第三个到第一个、第二个到第一个之前），都不是末行之下，也不在拖动之前换项目；“Retry image” 只在 `f16-profile-upload-lifetime.spec.ts`。登录表单的单测确实只有两条（`password.test.tsx:61,69`）。
- “动项目行之前没有任何可以先跑的安全网”说重了一点：P8 (page) 与 S8 是有的，只是慢，并且碰不到 S27-01、S27-04 说的两个情形。

### 补充发现

没有撞见审查者漏掉的“重要”或“阻塞”。核的过程中多看到的三点都不到“重要”，已经并在上面，不另编号：

- 安全页自己的字段规则哪一层都没有测试（并入 S27-08、S27-09）。
- 邀请步骤的那一行不挡小键盘的 Enter（并入 S27-07）。
- 按 `recovery` 三选一还有第三份在 `core/hooks/editor/editor-assets.ts`，属 S19（并入 S27-06）。
