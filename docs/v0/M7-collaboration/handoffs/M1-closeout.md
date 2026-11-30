---
status: closed
from: M1/closeout
to: M7
created: 2026-09-25
---

# M1 收尾留下的清理：死成员和死 prop、oxlint

M1 收尾把 knip、tsc 看得见的死代码和包导出都删完了（[收尾 spec](../../M1-frontend-trim/specs/closeout.md)）。下面几项留给后续各 M，做法都是"谁改谁清"：本 M 重写或修改到的代码，在本 M 结束时不再带着它们。

## 死成员和死 prop

类型检查器能找出两类 knip 和 tsc 都不报的死代码：没有代码读取的对象成员（store、service 的方法和属性，接口和类型的字段），和没有调用方传入的组件 prop。M1 收尾结束时，web 里一共 1350 个（成员 898、prop 452），属于本 M 领域（通知、收集箱、视图、收藏、最近访问、首页）的有 **88 个**（成员 63、prop 25）。

M1 没有删它们（[收尾 spec](../../M1-frontend-trim/specs/closeout.md) 第 4 节）：
- 本 M 按总体设计 7.2 重写这一领域的 types、services、stores 和相关组件，大部分会随重写消失，M1 先删一遍等于做两遍；
- 每一处都要判断：对象经展开传入、按另一个类型写入、交给第三方库回调的成员，脚本也会列出（例如 `ui` 表格的列对象 `thRender`、`tdRender`，由 `useProjectColumns` 写入）；删掉一个 prop 还要收掉读它的分支。

- **怎样列出**：在仓库根目录先 `pnpm --filter web exec react-router typegen`，再 `node deadsym.mjs --tsv > dead.tsv`、`node domains.mjs dead.tsv --rows M7`。三个脚本的全文在 [M1 收尾计划](../../M1-frontend-trim/plans/closeout.md)的附录 A（`lib/program.mjs` 放在 `deadsym.mjs` 旁边的 `lib/` 下）。每行是 `member` 或 `prop`、文件和行号、名称；领域按文件路径划分（附录 A 中 `domains.mjs` 的 `DOMAINS`，取第一个匹配）。
- **怎样处理**：本 M 改到一个文件时，删掉其中列出的死成员和死 prop，连同只为它们存在的代码；确认是误报的不删。
- **关闭条件**：本 M 合并时，`domains.mjs … --rows M7` 列出的每一行都已消失，或者写进本 M 的 review（文件、名称、谁在读或传它）。

**处理结果（M7/P4，死成员）：** P4 是 M7 的第一个页面阶段：T2 跑基线（1618 行：成员 1224、prop 390、导出 4；`--rows M7` 95 行），T5 删除旧代码之后整份比对，T15 再跑一次（1611 行：成员 1214、prop 393、导出 4；`--rows M7` 98 行）。通知的行（旧 store 的 `updateNotification` 两行与 `mutateNotifications`、旧卡片的两个 prop、`@nerve/types` 的 `workspace-notifications.ts` 的 17 行、旧筛选菜单的 `label`）都随旧代码删除，P4 改到的文件里列出的行删去（`sidebar-item.tsx` 的两个 `className`）；新出现、留下的行逐条写进 [P4 阶段记录](../reviews/P4-web-notifications-review.md) §5（收集箱组件上通知的两个 prop 随 P5，`enableSaveView` 等四个随 P6a/P6b，其余是测试自己的替身与字面量）。M7 其余领域的行随 P5–P7，保持 open。

**处理结果（M7/P5a，死成员）：** T2 跑基线（1614 行：成员 1217、prop 393、导出 4；`--rows M7` 98 行，与 P4 的终表逐行相同），T14 再跑一次（`t14-dead-final`，1598 行：成员 1204、prop 390、导出 4；`--rows M7` 88 行）。P5 的 39 行各有去处：33 行随旧代码删除（`intake-description-version.ts` 15、旧收集箱 store 9 与 `fetchIssueActivity` 1、`@nerve/types` 的 `inbox.ts` 3、`inbox-issue-status.tsx` 的 `showDescription`、`create-root.files.test.tsx:148` 的两个字面量），收集箱组件上通知的两个 prop 在 T6a 不再收（R32，P5b 随读者加回）；留下 6 行是两份新建弹窗测试里 `ResizeObserver` 替身的 `observe`、`unobserve`、`disconnect`（读者是 `create-root.tsx` 经全局构造的 `ResizeObserver`，新建弹窗随 P5b）。新出现、留下的 23 行都是 P5a 自己的测试与夹具里的字面量成员，读者是测试本身；逐条写进 [P5a 阶段记录](../reviews/P5a-web-intake-review.md) §5。M7 其余领域的行（视图 30、收藏与首页 14 等）随 P6–P7，保持 open。

**处理结果（M7/P7，死成员）：** T1 跑基线（`t1-dead-before`，1652 行：成员 1242、prop 406、导出 4；`--rows M7` 98 行，与 P6b 的终表逐字相同），T14 再跑一次（`t14-dead-final`，1706 行：成员 1280、prop 422、导出 4；`--rows M7` 116 行，与 T9 之后的表逐字相同）。按（种类、文件、名字）比：消失 10 行——P6a 交给 P7 的收藏 7 行（`new-fav-folder.tsx` 4、旧 `favorite.store.ts` 2、`@nerve/types` 的 `favorite.ts` 1）在 T3 随旧代码删去，迭代、模块、视图 store 的 `Copy.answeredAt` 3 行由 `newest()?.answeredAt` 读走；新出现的 64 行都在 P7 新写的测试、替身与夹具里（测试表的字段、替身的 props），读者是测试本身或经 `vi.mock`、`Object.assign` 传入，产品代码没有新行；T2 的“成员先于读者”窗口在 T7 的整份比对为零（[P7 阶段记录](../reviews/P7-web-favorites-recents-review.md) §4）。收藏、最近访问与首页的一半关闭。

**处理结果（M7/P5b、P6a、P6b，死成员；M7/P8 补记）：** 这三段的结果当时只写进各自的阶段记录，没有写进本交接，P8 照阶段记录补上：
- **P5b**（[阶段记录](../reviews/P5b-web-intake-files-embed-review.md#5-门禁与-ci) §5）：T1 基线 1598 行（`--rows M7` 88 行），T10 终表 1597 行（`--rows M7` 84 行）。消失 11 行：P5 留下的两份新建弹窗测试里 `ResizeObserver` 的替身 `NoResize` 的 6 行随替身删去，P5 的死成员归零，另有 `alert-modal.tsx:33` 的 `variant` 与表格负责人列的四个 prop 有了读者；新出现、留下的 10 行是测试替身与类型字面量，加上 `issue-change.ts:26` 互斥联合按设计不读的 `assignee_ids?: never`。没有新的产品死成员。
- **P6a**（[阶段记录](../reviews/P6a-web-project-views-review.md#5-门禁与-ci) §5）：T1 基线 1597 行（`--rows M7` 84 行），T13 终表 1637 行（`--rows M7` 99 行），T14 终表 1638 行（`--rows M7` 100 行）。消失 9 行（随 `views.helper.ts`、`FavoriteStar`、旧测试删去或有了读者）；新出现、留下的 49 行是测试的替身与字面量，以及扫描跟不到的读（`views/applied-filters/root.tsx:28` 的 `key`、`i18n_title` 等，误报）。旧视图 store 与 `IProjectView` 的成员在 T10 随文件删去；没有新的产品死成员。
- **P6b**（[阶段记录](../reviews/P6b-web-workspace-views-review.md#5-门禁与-ci) §5）：T1 基线 1638 行（`--rows M7` 101 行），T15 终表 1652 行（`--rows M7` 98 行）。消失 33 行，P6a 留给 P6b 的 19 行全部清零（`@nerve/types` 的 `workspace-views.ts` 12 行、`view-props.ts` 的 `IWorkspaceViewProps` 3 行等随文件与接口删去）；新出现、留下的 47 行里 44 行是移来的与测试的替身、字面量，产品文件 3 行是 `never` 守卫与写进上下文不读的 `workspaceSlug`，各有去处。

**处理结果（M7/P8，死成员）：** T1 在基线 `a8cb2c80` 跑（`t1-dead-before`），T7 在代码 Task 之后再跑（`t7-dead-after`，HEAD `3e5bdcf6`）：都是 1706 行（成员 1280、prop 422、导出 4），`--rows M7` 115 行（成员 91、prop 24；P7 记的 116 是连着脚本首行合计的输出行数），两份 TSV 逐字节相同，也与 P7 的终表相同——P8 的 Task 没有新出现也没有消失的行。115 行的读者逐行写进 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md#45-死成员的读者表) §4.5：
- 测试 100 行（40 个测试文件）与替身 6 行（6 个 `fake-*.tsx`，只被测试或别的替身导入）：读者是测试本身（`expectTypeOf` 的形状、`it.each` 表的行类型经解构读、`vi.mock` 的 props、路由 props 的 `params`、`IntersectionObserver` 替身的方法），扫描看不到这种读，不删。
- 产品文件 9 行：`web/apps/web/core/components/views/applied-filters/root.tsx:28` 的 `key`、`i18n_title` 是误报（`as const` 的表经数组读，`:40`、`:49`、`:51`、`:54`、`:56`、`:63`）；`web/packages/types/src/view-props.ts:82-84`（`IIssueFilterOptions` 的 `mentions`、`created_by`、`labels`）与 `:147-150`（`TSpreadsheetColumn` 的 `issue`、`onClose`、`onChange`、`disabled`）没有读者，但路径含 “view” 被归到 M7、实是 M4 共用的类型，P8 不删，交 M8 的全应用死成员清账（[M8 的 M4-closeout](../../M8-open-release/handoffs/M4-closeout.md#M8-06) M8-06 第四条）。

没有真死成员、没有删除，所以不另跑终表（收据 `t7-readers-product`、`t7-readers-filter-members-r2`）。关闭条件“每一行已消失，或写进 review（文件、名称、谁在读或传它）”以阶段记录的读者表满足，本节关闭。

## oxlint 的清理（M1 设计 7.3）

M1 结束时 oxlint 警告共 694 个（web 565、editor 65、ui 25、utils 18、propel 16、hooks 3、constants 1、i18n 1），按包、按规则的表在 [收尾 spec](../../M1-frontend-trim/specs/closeout.md) 3.3 和 [收尾 review](../../M1-frontend-trim/reviews/closeout-review.md)。
- **谁改谁清**：本 M 改到的文件，在本 M 结束时没有 oxlint 警告；
- **按规则清一类**：另外按规则集中清掉至少一类，优先能机械修复的（`eslint(no-shadow)`；`eslint(no-unneeded-ternary)` 已由 M2/P5 全仓清零，见 [M2/P5 评审](../../M2-auth/reviews/P5-web-account-review.md)第 2 节；`eslint-plugin-promise(always-return)` 已由 M3/P11 全仓清零，见 [M3/P11 spec](../../M3-workspace-project/specs/P11-web-states-labels-and-cleanup.md) 2.9）；
- 上限随之调低（`tools/lint-cap.mjs` 要求警告数等于上限）。
- **关闭条件**：本 M 的 review 写明改到的文件的警告数（为 0）、清掉的规则和各包上限的变化。

**处理结果（M7/P4，oxlint）：** P4 改到与新建的文件 oxlint 警告为零（T15 的只读核对 `t15-oxlint-p4-files`：web 应用 85 个、`@nerve/constants` 1 个、`@nerve/i18n` 1 个、`@nerve/types` 2 个、`@nerve/utils` 4 个、e2e 14 个可检查的文件，都是 0）；通知的旧代码在 web 里的 9 条警告全在 T5 删除的三个文件里（暂缓弹窗 5、暂缓根 1、菜单项 3），web 的上限随同一提交 40 → 31，其余各包的上限不变（`@nerve/utils` 2、`@nerve/constants`、`@nerve/i18n`、`@nerve/types` 与 e2e 0）；按规则清一类：`no-empty-pattern` 升为 error，全仓唯一的一条警告（旧暂缓根）随文件删除，产品代码里被行内 disable 压住的一处（`activity-list.tsx` 的 `comment: {}`）同一提交删掉（[P4 spec](../specs/P4-web-notifications.md) §2.10，[P4 阶段记录](../reviews/P4-web-notifications-review.md) §5）。M7 其余页面阶段照此，保持 open。

**处理结果（M7/P5a，oxlint）：** P5a 改到与新建的 124 个 `.ts`/`.tsx` 文件 oxlint 警告为零（T14 的只读核对 `t14-oxlint-files`：web 应用 106 个、`@nerve/constants` 1 个、`@nerve/types` 3 个、`@nerve/utils` 1 个、e2e 13 个）；收集箱的旧代码在 web 里的 13 条警告全在 T6b 删除与改写的旧文件里（旧的已选筛选 10、`filter-selection.tsx` 1、旧侧栏 2），web 的上限随同一提交 31 → 18，其余各包的上限不变（`@nerve/utils` 2，`@nerve/constants`、`@nerve/i18n`、`@nerve/types` 与 e2e 0）。P5a 没有按规则清一类（M7 的“按规则清一类”P4 已做）。M7 其余阶段改到的文件随各自的阶段，保持 open。

**处理结果（M7/P7，oxlint）：** P7 改到与新建的 160 个 `.ts`/`.tsx` 文件 oxlint 警告为零（T14 的只读核对 `t14-oxlint-files`：web 应用 131 个、`@nerve/constants` 1 个、`@nerve/types` 1 个、e2e 27 个）；收藏的旧代码里没有警告（`favorite-folder.tsx` 基线已是 0），web 的上限 14 不变，`@nerve/constants`、`@nerve/types`、`@nerve/i18n` 与 e2e 0；没有按规则清一类（M7 的那一项 P4 已做）。各 Task 第一次 lint 时新出的告警都在同一 Task 改掉（[P7 阶段记录](../reviews/P7-web-favorites-recents-review.md) §4）。

**处理结果（M7/P5b、P6a、P6b，oxlint；M7/P8 补记）：** 这三段的结果当时只写进各自的阶段记录 §5，P8 照它补上：
- **P5b**：新建与改到的 81 个 `.ts`/`.tsx` 文件（web 应用 64、`@nerve/constants` 1、`@nerve/types` 1、e2e 15）告警为零（`t10-oxlint-files`）；web 18 = 上限 18，上限不变（T2 删去的两条文件级 `oxlint-disable` 管的写法一并删去，计数不动）。
- **P6a**：新建、改到与改名的 156 个文件（web 应用 136、`@nerve/constants` 5、`@nerve/types` 2、`@nerve/ui` 2、`@nerve/utils` 2、e2e 9）告警为零（`t13-oxlint-files`）；web 的上限 **18 → 14**（T4，`e2a8ba42`）：去掉的四条是改写的 `views/applied-filters/root.tsx` 里旧的三个筛选键数组的 `unicorn(prefer-set-has)` 与删去的 `views.helper.ts` 的 `oxc(no-map-spread)`（[P6a 阶段记录](../reviews/P6a-web-project-views-review.md#3-实施中的裁定) §3 的 T4）；`@nerve/utils` 2、`@nerve/ui` 4 不变。
- **P6b**：新建、改到与改名的 155 个文件（web 应用 137、`@nerve/api-client` 1、`@nerve/constants` 4、`@nerve/types` 4、e2e 9）告警为零（`t15-oxlint-files`）；web 14 = 上限 14，上限不变（删去的文件都不带告警）。

**处理结果（M7/P8，oxlint）：** M7 全期改动的文件一次核：`git diff --diff-filter=AMR --name-only d5b5134e..HEAD`（`d5b5134e` 是 M7 的起点）里的 696 个 `.ts`/`.tsx`（web 应用 573、e2e 98、`@nerve/constants` 9、`@nerve/types` 7、`@nerve/utils` 4、`@nerve/api-client` 2、`@nerve/ui` 2、`@nerve/i18n` 1）oxlint 告警与错误为零；12 个包的 `check:lint` 上限都等于实际——web 14、`@nerve/hooks` 3、`@nerve/propel` 6、`@nerve/ui` 4、`@nerve/utils` 2，其余 0（收据 `t7-oxlint-m7`，HEAD `3e5bdcf6`）。其后改到的 `.ts`/`.tsx` 只有三个 e2e 文件——`e2e/stories/issue/review-boundaries.spec.ts`（`8a932434`）、`e2e/acceptance/h12-narrow-view-filters.spec.ts` 与 `e2e/playwright.m6-acceptance.config.ts`（`62c07ad2`）——各有提交后的 lint 收据（`c12ff-lint-web-head`、`f25-e2e-lint-head`，exit 0；e2e 的 oxlint 上限 0），M7 全期的 `.ts`/`.tsx` 在 HEAD 是 699 个；另有 `tools/keywords.json` 与文档。web 余下的 14 条没有一条在 M7 的领域：命令面板 6、外壳 5、M3 的项目排序 1、M8 的 Webhook 2（`t7-oxlint-web`，逐条写进 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md) §4）。M7 期间 web 的上限 40 → 31（P4）→ 18（P5a）→ 14（P6a），别的包不变；按规则清掉的一类是 P4 的 `no-empty-pattern`（升为 error）。关闭条件“改到的文件的警告数（0）、清掉的规则和各包上限的变化”满足，本节关闭。两节都已关闭，本交接由收尾改为 `closed`。

来源：[M1 收尾 spec](../../M1-frontend-trim/specs/closeout.md)第 4 节、第 8 节。

## 关闭（M7/closeout，2026-11-30）

两节都已关闭，见上面各段的处理结果与 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md)；两节的条件都是“写进本 M 的 review”，写明它们的地方由收尾记录 `docs/v0/M7-collaboration/reviews/closeout-integration.md` §3 逐条指出（T3 写出）：

- **死成员和死 prop**：`--rows M7` 的 115 行各有结论，没有真死成员——测试 100 行与替身 6 行的读者是测试本身；产品文件 9 行里 `views/applied-filters/root.tsx:28` 的 2 行是误报，`web/packages/types/src/view-props.ts` 的 7 行是 M4 共用的类型、没有读者，转 M8：[M8 的 M4-closeout](../../M8-open-release/handoffs/M4-closeout.md#M8-06) 的 M8-06 第四条（[P8 阶段记录 §4.5 的读者表](../reviews/P8-closeout-evidence-review.md#45-死成员的读者表)）。
- **oxlint**：M7 全期改动的 696 个 `.ts`/`.tsx` 告警为零，12 个包的上限等于实际（`t7-oxlint-m7`，HEAD `3e5bdcf6`）；之后改到的 9 个——P8 的 c12ff、F-25、h13ci 的四个 e2e 文件与修复分支的五个测试文件与夹具（`e2e/fixtures/home-pages.ts`、`h17-recent-visits-page.spec.ts`、`fake-intake-page.tsx`、`triage.test.tsx`、`root.embed.test.tsx`）——各有提交后的 lint 收据，合进 main 的最终代码 `38b583d4` 上 `make lint-web`（含 oxlint 与 `tools/lint-cap.mjs` 的上限核对）exit 0（`cifix-g3-lint-web`；收尾的 `t2-lint-coverage` 列出这些文件与收据，phase 改为 `M7/closeout` 之后 `t1-lint-web` 也过）。web 的上限 40 → 31 → 18 → 14，别的包不变；按规则清掉的一类是 P4 的 `no-empty-pattern`。

转交只有一处：`view-props.ts` 的 7 行 → [M8-06](../../M8-open-release/handoffs/M4-closeout.md#M8-06)。原文与各段的处理结果保留不改，`status` 改为 `closed`。
