# S24 前端：工作项表单、草稿与筛选

## 1. 范围与读法

被审的树是 `6aa1afaa`。路径都相对 `web/apps/web/core/components/`，出了这个目录的写全路径。

- **源码全读**：清单里的 79 个文件、7234 行，没有略读的。分五块：`issues/issue-modal/`（25 个文件、2794 行），`issues/` 顶层的弹窗、页头与详情宿主（17 个、1557 行）加 `browse/workItem-detail.tsx`（31 行），`issues/workspace-draft/`（8 个、733 行），`rich-filters/`（19 个、1456 行），`work-item-filters/`（9 个、663 行）。
- **测试**：69 个文件、13099 行（其中 7 个是放在源码目录里的 `fake-*.tsx` 支架，1270 行）。先看了全部文件名与 `issue-modal/`、`rich-filters/`、`work-item-filters/`、`workspace-draft/`、`browse/` 各文件的用例标题；读了约 4100 行（三成）：
  - 全文：`issue-modal/` 的 `close-policy.test.tsx`、`create-command.test.tsx`、`update-command.test.tsx`、`fake-form.tsx`、`fake-dialog.tsx`、`fake-draft-files.tsx`；`issues/fake-body-images.tsx`、`issues/body-images.test.tsx`（前 470 行）；`work-item-filters/filter-config.test.tsx`、`filters-hoc/base.test.tsx`、`filters-hoc/fake-view-saving.tsx`；`rich-filters/filters-row.test.tsx`、`rich-filters/select-inputs.test.tsx`（40 行以后）。
  - 一部分：`issue-modal/` 的 `draft.test.tsx`（前 330 行）、`content-copy.test.tsx`（100 行以后）、`base.loading.test.tsx`（150 行以后）、`draft-files.test.tsx`（100 行以后）、`migration.test.tsx`（20–78）、`base.clone.test.tsx`（176–206）；`filters-hoc/update-view.test.tsx`（前 80 行）；`rich-filters/filter-value-input/date/range.test.tsx`（60 行以后）、`select/use-filter-select-options.test.tsx`（28 行以后）；`workspace-draft/page.test.tsx`（60 行以后）；`browse/detail-route.test.tsx`（前 200 行与其余用例的标题）；`issues/fake-issue-properties.tsx`（前 60 行）。
  - 其余 40 来份（`issues/` 顶层的详情、自动保存、父项一组，`filters-hoc/` 的另外七份 update-view / save-as）只看了文件名。
- **出切片跟读**（只为判断本片的发现）：`web/packages/utils/src/work-item/modal.ts`、`web/packages/constants/src/issue/{modal,filter}.ts`、`web/packages/types/src/view-props.ts`、`web/packages/shared-state/src/store/rich-filters/{filter,config,config-manager,filter-helpers}.ts` 与 `work-item-filters/{adapter,filter.store}.ts`；`web/apps/web/core/` 的 `lib/issue-filters.ts`、`lib/form-refusal.ts`、`lib/in-session.ts`、`lib/use-session-swr.ts`、`services/issue/draft-input.ts`、`hooks/use-issues-actions.tsx`、`hooks/use-issue-layout-store.ts`、`hooks/work-item-filters/use-work-item-filters-config.tsx`、`store/issue/{issue.store,issue-writes,issue-write-fields,issue-verification}.ts`、`store/issue/issue-details/issue.store.ts`、`store/user/index.ts`；组件 `issues/select/{base,dropdown}.tsx`、`issues/issue-detail-widgets/use-detail-scope.ts`、`issues/issue-layouts/command-host.tsx`、`issues/issue-layouts/quick-action-dropdowns/{issue-detail,helper}.tsx`、`modals/work-item-level.tsx`、`inbox/modals/accept.tsx`、`dropdowns/state/base.tsx`；路由 `app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/{layout,header,work-item-header}.tsx`；`web/packages/ui/src/modals/modal-core.tsx`；`api/modules/issue.yaml`（`IssueUpdate`、`listIssues` 的筛选参数）、`api/modules/navigation.yaml`（`ViewFilters`）；`server/internal/modules/issue/app/{publish_draft,create_core}.go`；`node_modules/.pnpm/mobx@6.12.0` 的 `deepEnhancer` 与 `prepareNewValue_`。
- **文档**：`v0-design.md` §3 的并发一条（`:221`）；M4 的 `specs/P11-web-detail-data.md` §2.8、`specs/P14-web-issue-detail.md`（`:54`、`:60`、D7）、`specs/P15-web-collaboration-drafts-search.md` §2.5 与三份阶段记录里弹窗的几节；M6 的 `specs/P7a-work-item-planning.md` §2.6、§2.8 与 `:203`；`M8-open-release/handoffs/M6-closeout.md` 的 M6-M8-22；`M8-design.md:651`（M1-6）；`M8-open-release/handoffs/M3-closeout.md` 写死英文的几条。
- **扫描线索**：`findings.tsv` 里本片源码 15 条、测试与支架 56 条，`clones.txt` 1 组（4 行），逐条看过。圈复杂度的几条并进 S24-06，`console.error` 与克隆并进 S24-09；非空断言 50 来条都在测试支架里，不报。
- **跑过**：`web/apps/web` 下 `pnpm exec vitest run core/components/issues/issue-modal/update-command.test.tsx core/components/issues/issue-modal/migration.test.tsx`（一次调用两份已有的文件，9 条全过），为核对 S24-01 所引的请求体断言在这棵树上成立。没有新增文件、没有改代码，没有碰容器与 `127.0.0.1:8090`。其余结论都是读代码得出的，没有在浏览器里跑；凡是靠时序的发现把握都照此写。

## 2. 结论

这一片里网络一侧的事做得很细：重复提交只发一次，发布先存后发且失败不假装成功，带图片的复制对“结果未知”有明确的核对流程，筛选的线上写法与服务端逐项对得上，这些都有请求级的测试钉着，没有发现阻塞项。问题集中在表单自己的状态上。最要紧的一件是**编辑已有工作项的弹窗每次保存都把没改过的描述一起发回去**（S24-01，重要）：页面上的工作项不会自己刷新，别人或 agent 在这期间改的描述会被旧值悄悄盖掉，而详情页的描述编辑器对同一种冲突是要用户明确选择的。其次是弹窗本身的结构（S24-06，重要）：七种用法靠标志位在 14 个文件里分流，`isDraft` 出现 96 处，表单的整体取值有三处各写各的，本片另外三个行为缺陷（关闭时该问不问、草稿换项目后发布不了、连续新建把上一个项目的字段带回来）都出在这里。富筛选的组件层是 Plane 原样、边界干净，加一种筛选属性不用动它；耦合在它之外的 `lib/issue-filters.ts` 与配置 hook 里。可以在上面继续迭代，但动弹窗之前先把 S24-01 修掉、把 S24-06 里“模式”与“属于项目的字段”两件事收拢，否则每加一个字段都要再走一轮 M6/P7a 那样的修复轮。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S24-01 | 重要 | 缺陷 | 高 | 编辑已有工作项的弹窗每次保存都带上没改过的 `description_html`，把弹窗打开以来（详情页入口是页面读到以来）别人对描述的修改盖回旧值；`data` 里没有描述时还会当成空描述发出去 |
| S24-02 | 一般 | 性能 | 高 | 编辑与复制弹窗为了读一个 `description_html` 调详情页的整套读取（核心 + 回应、链接、父项、活动、评论、子项、关系、项目状态），其中任何一个失败弹窗就不能保存 |
| S24-03 | 一般 | 缺陷 | 中 | 新建弹窗“关闭时问不问存草稿”取自一份滞后的镜像：换过项目之后、或一次粘贴进标题之后直接关，已输入的内容不询问就丢；编辑已有工作项与草稿的未保存修改从不询问 |
| S24-04 | 一般 | 缺陷 | 中 | 新建弹窗默认选中路由上的项目，即使它不在可新建的项目里（访客所在的项目），提交被拒 |
| S24-05 | 一般 | 缺陷 | 中 | 草稿的表单换项目只清迭代与模块，旧项目的状态、标签、指派人、父项留在草稿里；标签在新项目的下拉里去不掉，发布一直被 422 拒绝且只有一条提示 |
| S24-06 | 重要 | SOLID | 中 | 工作项弹窗七种用法靠标志位分流（`isDraft` 96 处、14 个文件），两个主组件圈复杂度各 45；表单整体取值有三处写法互不一致，命令“没发”与“发成了”对表单不可区分 |
| S24-07 | 一般 | 性能 | 中 | 筛选的配置每次渲染都整份重新注册，每个条件的下拉随之重读选项、已选值短暂显示成“不可用” |
| S24-08 | 一般 | 测试 | 高 | 支架文件里带 `vi.mock`、要求先于被测模块导入；每份测试一两百行不受类型检查的替身与搭建；两份支架各写一遍资产的假服务端；本片四条真实路径没有测试 |
| S24-09 | 轻微 | 清理 | 高 | 清理项合并：没有调用者的选项与组件、只转发的层、无效语句、误导的命名、魔法数、M1-6 范围里还没点名的写死英文、已删功能留下的类型 |

### S24-01 编辑已有工作项的弹窗每次保存都带上没改过的描述

- **位置**：
  - `issues/issue-modal/form-submission.ts:95-104`（`:102` 无条件带 `description_html`）
  - `issues/issue-modal/update-command.tsx:73-86`（除 `project_id`、`module_ids` 外原样进 `IssueChange`）
  - `issues/issue-modal/description-read.ts:48-55`（`data?.description_html ?? "<p></p>"`）
  - 跨片：`web/apps/web/core/store/issue/issue-write-fields.ts:72-89`、`store/issue/issue-writes.ts:126-133`（不与持有的比较，原样进 PATCH）；`issues/issue-layouts/quick-action-dropdowns/issue-detail.tsx:213-224`（详情页的“编辑”，`fetchIssueDetails={false}`）；`web/apps/web/core/lib/use-session-swr.ts:27`（`revalidateOnFocus: false`）
- **现状与证据**：`submissionData` 对已有工作项只发改过的字段（`getChangedIssuefields`），唯独描述例外：`...(data?.id ? { id, description_html: formData.description_html ?? "<p></p>" } : {})`。这是 Plane 原样。后面两层都不拦：`changeBody` 把 `description_html` 原样放进请求体，`updateIssue` 直接 `root.api.update(id, …)`。`IssueUpdate` 没有版本前置条件（`api/modules/issue.yaml:3101-3113`）。弹窗里的描述从哪来分两种：列表行上的“编辑”在打开时读一次（`description-read.ts:50-54`）；详情页页头的“编辑”不读（`fetchIssueDetails={false}`），用的是点击那一刻 store 里的快照，而会话的读取在标签页重新获得焦点、网络重连时都不重读（`use-session-swr.ts:16-27`；浏览路由还关了 `revalidateOnReconnect`），所以这份快照是“本页上一次读或写这条工作项时”的样子。
- **触发条件与后果**：
  1. 甲 9:00 打开工作项 X 的页面，停在那里。乙（或一个经 API 写的 agent）9:30 改了 X 的描述。甲 10:00 从页头“…”里点“编辑”，在弹窗里只改了标题或优先级，保存。请求体是 `{ name, description_html: <9:00 的描述> }`，乙的修改被盖掉；甲的页面本来显示的就是旧描述，谁也看不出来。活动里记成甲改了描述。能从描述的历史版本里找回，但没有人知道要去找。
  2. 列表行入口同理，窗口是弹窗开着的那一段。
  3. 潜在的一条：`data` 有 `id`、没有 `description_html`、又传了 `fetchIssueDetails={false}` 时，`description-read.ts:48` 把“没有”当成空描述，状态记 ready，保存即把描述清成 `<p></p>`。现在三个这样传的调用方给的都是带描述的对象（详情页头的工作项来自本次路由查找的应答，`browse/[workItem]/layout.tsx:96-101`；收集箱的 `detail`；草稿），够不着；但 `IssueFormData` 的类型不拦（`Partial`），列表行就是没有 `description_html` 的 `Issue`。同一个文件对“读回来的应答里没有 HTML”是报错的（`:53`），对“给的数据里没有”却不报。
  
  详情页自己的描述编辑器对同一种情况是另一种态度：别处改了正文时保留本地输入、标出冲突、要用户明确选（`issues/body-images.test.tsx:139-158` 的用例）。弹窗这条路绕过了它。
- **建议**：已有工作项只在描述真的被编辑过（`dirtyFields.description_html`）或是一次显式保存的纯迁移时才带 `description_html`；`useDescriptionRead` 在有 `data.id`、不读详情、`data.description_html` 又不是字符串时落到 error 而不是空串。草稿是整份替换、个人所有，不受影响。跟着改两条断言（`migration.test.tsx:71` 一类断言里“改标题 + 迁移”的请求体仍应带描述；补一条“只改标题、描述没动，请求体没有 `description_html`”）。工作量：小。
- **裁定核对**：`v0-design.md:221`“v0 不做乐观锁：PATCH 只改传入的字段，同一字段并发修改时以后写入的为准”——这条说的是两个人改同一个字段；这里甲没有改描述，是页面替他把旧值发了回去，与“只改传入的字段”的本意相反。M4 的 P14 spec `:54`、P15 spec §2.5 与两份阶段记录只讨论了迁移不算修改、`skip_activity` 何时带，没有讨论未编辑的描述要不要发。没有相关裁定。

### S24-02 弹窗为了读一个描述调了详情页的整套读取

- **位置**：`issues/issue-modal/description-read.ts:36,52`；跨片 `web/apps/web/core/store/issue/issue-details/issue.store.ts:71-106`、`root.store.ts:139-140`
- **现状与证据**：`useDescriptionRead` 用的是 `useIssueDetail().fetchIssue`。它是详情页的读取：先读核心，再并发读回应、链接与父项，等它们都回来再并发读活动、评论、子项、关系与项目状态，两波都 `await`，任何一个出错都抛。于是从列表行点“编辑”或“复制”（`issue-layouts/command-host.tsx:277`，`fetchIssueDetails` 默认 true），弹窗要等八九个请求、两个来回之后才显示描述；回应或链接的读取被拒时弹窗落到“描述读取失败”，保存按钮禁用（`base.loading.test.tsx:216-248` 把 `/reactions`、`/links`、父项三种各钉了一条）。读回来的活动、评论、子项、关系写进了详情的各个 store，而那条工作项并没有打开。只读核心的 `fetchIssueCore` 已经在同一个接口上（`issue.store.ts:24,56`），收集箱的“重复于”就是用它（`inbox/content/duplicate-of.tsx:43`）。
- **代价**：每次从列表编辑或复制多出七八个请求（其中两个是分页的活动与评论）；附属资源的任何一次失败都挡住与它无关的编辑。
- **建议**：`useDescriptionRead` 改用 `issue.fetchIssueCore`；表单要显示父项标签的话，对 `parent_id` 再单独读一次父项的核心。`base.loading.test.tsx:216` 的三种改成只对核心读取失败。工作量：小。
- **裁定核对**：M4 P11 spec §2.6–§2.7 与阶段记录 `:74`（“附属读取受控 await”）说的是详情页自己；P14、P15 的弹窗几节没有提弹窗该读多少。没有相关裁定。

### S24-03 新建弹窗关闭时该问的不问

- **位置**：`issues/issue-modal/form.tsx:179-192`、`:212-220`、`:245-251`；`issues/issue-modal/draft-issue-layout.tsx:68-90`；`issues/issue-modal/base.tsx:66,260`；`issues/issue-modal/components/title-input.tsx:64-67`
- **现状与证据**：关闭要不要弹“存为草稿？”，看的是 `base.tsx` 里的 `changesMade`。它是表单取值的一份镜像，由各个控件在 `onChange` 之后调 `handleFormChange()`、以及一个只依赖 `isDirty` 的 effect 来更新；两处都读渲染闭包里的 `isDirty` 与 `condition`（标题或描述非空）。镜像在三种情况下与表单对不上：
  1. **换项目**。非草稿的新建表单换项目时 `reset(getUpdateFormDataForReset(…))`（`form.tsx:188-189`）把留下的标题、描述、优先级、日期变成新的默认值，`isDirty` 回到 false，`:245` 的 effect 随即 `onChange(null)`。状态下拉只是显示默认状态、不写表单（`dropdowns/state/base.tsx:71`），所以此后表单一直“不脏”。
  2. **一次变更翻转 `condition`**。`title-input.tsx:64-67` 先 `onChange(值)` 再 `handleFormChange()`，后者闭包里的 `condition` 还是上一次渲染的；如果此前表单已脏而标题与描述为空，这一次得到 `onChange(null)`，之后 `isDirty` 不变，effect 不再跑。
  3. **编辑已有的**。`draft-issue-layout.tsx:75-77` 对 `data.id` 直接关。
- **触发条件与后果**：
  1. 新建弹窗里写了标题与描述 → 换一个项目 → 按 Esc、点遮罩或点“放弃”：不询问，直接关，内容丢失。再输入任何东西之后恢复正常。
  2. 先选了优先级或指派人 → 往标题里粘贴一段文字（一次 change）→ 关：同样不询问。逐字输入从第二个字符起正常。
  3. 在编辑弹窗里改了一大段描述，误点遮罩或按 Esc：修改不询问就丢。已存草稿的编辑同样。
- **建议**：关闭的那一刻向表单要当前值与是否脏（给 `IssueFormRoot` 一个取值的回调或 ref，在 `requestClose` 里现算），去掉 `changesMade` 这份镜像与两处 `handleFormChange` 的闭包判断；换项目的 reset 用 `keepDirtyValues` 或在之后把“有内容”单独记一笔。第 3 种是不是该加“放弃修改？”由负责人定。工作量：小到中。
- **裁定核对**：P14 spec `:60`、D7 与阶段记录 `:130`：“只保留一个表单关闭决策：同步 busy 检查、编辑器 readiness、已有 draft-discard 逻辑”“沿用 DraftIssueLayout 管理 dirty 与草稿确认”——脏不脏的算法是沿用上游的，没有逐条审过；第 3 种是上游的原注释（“updating an existing work item, we don't need to show the discard modal”），算已知的沿用，列在这里只为同根。第 1、2 种没有裁定，单测与 e2e 里也没有找到新建表单换项目的用例。没有在浏览器里跑，把握记中。

### S24-04 新建弹窗默认选中不能新建的项目

- **位置**：`issues/issue-modal/base.tsx:92,124-126`；`issues/issue-modal/provider.tsx:28,34`；跨片 `web/apps/web/core/store/user/index.ts:186-194`
- **现状与证据**：`allowedProjectIds` 缺省是 `projectsWithCreatePermissions`：调用者已加入、未归档、角色是成员或管理员的项目。默认项目却是 `setActiveProjectId(projectId ?? allowedProjectIds[0])`，`projectId` 是路由上的项目，不看它在不在允许的列表里。项目下拉的 `renderCondition` 只过滤选项，不改已选的值（`components/project-select.tsx:53`）。
- **触发条件与后果**：工作区成员在一个自己只是访客的项目的页面上，点侧栏“新建工作项”（`workspace/sidebar/quick-actions.tsx:30-35` 只看工作区角色）或按快捷键：弹窗打开时选中的就是这个项目，`useCreateStart` 还去读它的迭代与模块列表；填完提交，nerve 拒绝，提示无权限。要自己想到去换项目。
- **建议**：`const start = projectId && allowedProjectIds.includes(projectId) ? projectId : allowedProjectIds[0]`。补一条 `base.clone.test.tsx` 旁的用例。工作量：小。
- **裁定核对**：M4 P12、P14、P15 的 spec 与 M3 交接里没有提默认项目的选法。没有在页面上跑，把握记中。

### S24-05 草稿换项目后，旧项目的标签留在草稿里去不掉

- **位置**：`issues/issue-modal/form.tsx:179-187`；`issues/issue-modal/form-submission.ts:26`；跨片 `issues/select/dropdown.tsx:35,54`、`issues/select/base.tsx:100-110,256-262`、`issues/use-issue-labels.ts:9-13`；`server/internal/modules/issue/app/create_core.go:243-253`、`publish_draft.go:35-46`
- **现状与证据**：草稿的表单换项目时只把迭代与模块清成改动（M6/P7a 加的），状态、标签、指派人、父项原样留着，保存时随 `draftInput(payload, held.payload)` 进草稿。发布走的是新建的校验：标签不属于项目就是 `UnknownLabel(i)`，422。表单里标签下拉的选项是当前项目的标签，值是 Headless UI 的多选数组，点一个选项只增减那一项，不在选项里的 id 一直留在数组里；按钮上还照全局的标签表显示着旧项目标签的名字。`FIELDS` 里只有名字、项目、日期、迭代、模块，状态与标签的拒绝落不到字段上，只是一条提示。
- **触发条件与后果**：草稿在项目 A 下选了标签 → 打开草稿的弹窗，项目换成 B → “添加到项目”：先 PATCH 成功，再 POST publish 被 422 拒绝。状态可以重选、父项可以移除；标签在 B 的下拉里看不到也取消不了，发布一直被拒。绕法是把项目清空（此时下拉列出工作区里已知的全部标签）去掉再选 B，或换回 A 去掉，没有任何提示指向它。指派人走的是成员下拉，没有核是否同样去不掉。
- **建议**：两条路选一条。照 P7a 对迭代与模块的做法，换项目时把 `state_id`、`label_ids`、`assignee_ids`、`parent_id` 也以改动清空、换回时 `resetField` 回到存下的值（与 `:181-186` 同一处，四行）；或者保留，但让下拉能去掉不属于本项目的已选值，并把这几个字段加进 `FIELDS`。工作量：小。
- **裁定核对**：M4 P11 spec §2.8、P15 spec §2.5：草稿“允许暂不满足发布条件的数据”“表单保存要保留它拥有但未编辑的合法字段”，`draft.test.tsx:209` 钉着不认识的状态、标签、成员原样保留——所以不清是有意的。M6 P7a spec §2.8（`:107`）又写：草稿的表单换项目时清空迭代与模块，“免得发布时以 422 `cycle_id`、`module_ids[i]` 被拒”。同一个理由对标签成立，两条裁定在这里相抵，没有一处说过换项目之后旧项目的标签怎么办。按“裁定没覆盖到”报。

### S24-06 工作项弹窗的七种用法靠标志位分流，表单的整体取值有三处各写各的

- **位置**：
  - `issues/issue-modal/base.tsx:41-313`（234 行，圈复杂度 45；`:202` 的 `executeFormSubmit` 30）、`form.tsx:88-380`（259 行，45）、`create-command.tsx:121`（39）、`update-command.tsx:54`（22）、`workspace-draft/draft-issue-properties.tsx:98`（35）
  - 三处写整份表单值：`form.tsx:139`、`form.tsx:188-189`、`form-submission.ts:123-131`
  - 早退：`base.tsx:207-208`、`create-command.tsx:126,141,146`、`update-command.tsx:55,70`、`publish-command.ts:52`
  - 忙碌：`base.tsx:64,69,241-254`、`form.tsx:145`、`form-submission.ts:67`、`confirm-issue-discard.tsx:25-26`、`draft-files.tsx:51`
- **现状与证据**：一个弹窗承担新建工作项、编辑工作项、复制工作项（`sourceIssueId`）、新建草稿、编辑已存草稿（可带 `moveToIssue`）、复制草稿（`draftSeed`）、收集箱的接受（`beforeFormSubmit` 加标题）七种用法。用法没有名字，每处自己从 `isDraft`、`data?.id`、`sourceIssueId`、`draftSeed`、`moveToIssue`、`withDraftIssueWrapper`、`fetchIssueDetails`、`storeType` 里推：`isDraft` / `is_draft_issue` 在 14 个文件里出现 96 处，`data?.id` 在 8 个文件里 25 处（都不算测试与支架）。M6/P7a 已经把命令拆成 `create-command`、`update-command`、`publish-command`、`form-submission`、`description-read`，方向是对的，但判断没有跟着收拢，`IssueFormProps` 涨到 27 个 prop。具体的后果有三类，都读得到：
  1. **整份表单值三处写、互不知道**。挂载时的 `defaultValues`、换项目的 `reset(getUpdateFormDataForReset)`（留标题、描述、优先级、日期）、提交成功后的 `reset({ …DEFAULT, …(createMore ? pick(data) : {}), project_id: 当前 })`。第三处不知道“哪些字段属于项目”：开着“连续新建”、从分组头的“+”带着预填（状态、迭代等）打开、中途换了项目，第一条建成之后表单回到“新项目 + 旧项目的状态与迭代”，下一条提交被 422 拒绝。草稿换项目只清两栏（S24-05）是同一类。连续新建成功之后的表单状态本片没有一条测试（`fake-form.tsx:276` 把开关写死为 false）。
  2. **“没发”与“发成了”不可区分**。命令里的保护性 `return`（缺项目、缺名字、`updateIssue` 不存在）让 promise 正常完成；`form-submission.ts:123-132` 的 `.then` 一律重置表单、清空编辑器，`base.tsx:232-235` 对已有的一律关窗；`update-command.tsx:70` 在 `updateIssue` 不存在时什么也不发却照样提示“已更新”（`use-issues-actions.tsx:50` 把它定成可选，归档列表的一组就没有）。现在表单校验挡在前面，都够不着，但这是靠别处的校验保证的。
  3. **忙碌有五处**：`submission` 的同步引用（真正的闸）、`isPending`、RHF 的 `isSubmitting`、`isMoving`、确认框自己的 `busy`，另有传输是否落定。每个按钮各自把其中三四个或起来（`form-footer.tsx:72,80,91,102,115`）。
- **代价**：下一次加一个表单字段（估算、自定义字段）要动：`types.ts` 的两处、`@nerve/constants` 的默认值、`getUpdateFormDataForReset`（留不留）、`default-properties.tsx`、`create-command.tsx:150-162` 的逐字段映射、`draft-form.ts`、`services/issue/draft-input.ts` 的键表、`form-submission.ts` 的 `FIELDS`、草稿行的属性、两处复制的取值，十处上下，其中“换项目留不留”“草稿键表”“提交后的 reset”漏了都不报红，错成字段跨项目带过去或从草稿里静默丢掉。加一种用法（从模板建、从评论建）要在这十来个文件里再穿一个标志位。P7a 在这个表单上走了三轮修复（`f113759f`、`72c39da1`、`16473c1b`，注释里的 re-72 F2/F7/F8、re-73 M1/M2），是这个代价已经在付的记录。
- **建议**：不必重写，三步够用。① 在 `base.tsx` 把用法算成一个判别联合（`{ kind: "create" | "edit" | "copy" | "draft-new" | "draft-edit" | "draft-copy", … }`），下游只读 `mode.kind`，`isDraft && data?.id` 这类组合不再各处重推。② 命令返回 `{ sent: true, response } | { sent: false }`，表单只在 `sent` 时重置，`update-command` 没有动作可调时抛错而不是提示成功。③ 把“属于项目的字段”列成一个常量，换项目的 reset、提交后的 reset、草稿换项目三处共用。忙碌收成 `base` 的一个值（`withPending` 已经是唯一的闸）可以顺手做。工作量：中。
- **裁定核对**：M6 P7a spec §2.9（D7，“到上限的文件先拆”）只要求按行数拆文件，已做；总体设计 §6.1、§6.3 的“不过度设计”不反对给已有的七种用法起名字。没有相关裁定。

### S24-07 筛选的配置每次渲染都整份重新注册

- **位置**：`work-item-filters/filters-hoc/base.tsx:111-115`；`rich-filters/filter-value-input/select/use-filter-select-options.ts:20-44`；`work-item-filters/filters-hoc/workspace-level.tsx:58-67`；跨片 `web/apps/web/core/hooks/work-item-filters/use-work-item-filters-config.tsx:347-365`、`web/packages/shared-state/src/store/rich-filters/config.ts:120-129`
- **现状与证据**：`useWorkItemFiltersConfig` 里每个配置各自 `useMemo` 了，但返回的 `configs: [ … ]` 是每次渲染新建的数组。`base.tsx:111` 的 effect 以它为依赖，于是 `WorkItemFilterRoot` 每渲染一次（它读 `allConditions`，每改一次条件就渲染；父组件给的 `children` 是函数，父组件渲染它也渲染）就 `registerAll` 一遍。`FilterConfig.mutate` 对每个键直接 `set`；`supportedOperatorConfigsMap` 是普通 `Map`（`web/packages/utils/src/work-item-filters/configs/filters/state.ts:66`），MobX 的 `deepEnhancer` 每次把它包成一个新的 observable map，里面每个操作符配置也成了新对象（`mobx@6.12.0` 的 `mobx.cjs.development.js:527-560,1407-1408`：不相等即视为变化）。`getOperatorConfig` 因此每次给出新身份的对象，`useFilterSelectOptions` 以 `config` 的身份判断选项是不是“自己的”（`:38`），不是就回到 loading、选项给空数组。工作区一级的 HOC 更进一步：`labelIds`、`stateIds`、`projectIds` 每次渲染都是新数组，连单个配置的 memo 也失效。
- **代价**：改一次筛选值，十几个配置全部重注册，每个带下拉的条件重读一次选项（成员、标签、迭代的整张表各映射一遍）；重读期间 `SelectedOptionsDisplay` 拿到空选项，已选值显示为“不可用”的字样，直到下一个微任务。由点击引起的更新里 React 会在绘制前把这一串做完，多半看不到；由 store 更新引起的那一次可能闪一帧。没有在浏览器里量过，所以把握记中；重复的工作是确定的。
- **建议**：hook 里把返回的数组 `useMemo` 起来（依赖就是那十几个已经各自 memo 的配置），`workspace-level.tsx` 的三个数组也 memo；或者 `registerAll` 对引用没变的配置跳过。工作量：小。
- **裁定核对**：M4 P12、M7 P6a/P6b 的 spec 与阶段记录里没有提配置的注册频率。`filters-hoc/base.test.tsx:10-12` 把这个 hook 换成了一个常量对象，这件事在测试里看不到。

### S24-08 测试支架与缺口

- **位置**：`issues/issue-modal/fake-form.tsx:31-127`、`issues/fake-issue-properties.tsx:1,16-33,55`；`issues/issue-modal/draft.test.tsx:28-124`（`:53`）；`issues/issue-modal/fake-draft-files.tsx:98-121,143-183` 与 `issues/fake-body-images.tsx:83-126`；`rich-filters/filters-row.test.tsx:80-84`、`rich-filters/select-inputs.test.tsx:31`
- **现状与证据**：先说好的：这一片的测试几乎都在“真实的 store、真实的组件、假的 nerve（按请求应答）”这一层上断言请求体与页面，重复点击、拒绝后保留输入、晚到的应答、先存后发这些都是行为断言，变异过（阶段记录里有红绿记录），是全片最可信的部分。问题有四类：
  1. **支架里带 `vi.mock` 与钩子**。`fake-form.tsx` 顶层有 22 处 `vi.mock`，`fake-issue-properties.tsx` 顶层直接注册 `beforeEach`，文件头还写着对非测试文件不起作用的 `// @vitest-environment jsdom`。这类支架必须先于被测模块导入，否则先加载的模块拿到的是真实现；P14 的阶段记录 `:136` 记过一次（“mock helper 必须先导入，否则先载入的 useDetailScope 指向真实默认空 store”），文件里没有任何一处写明这个顺序要求。
  2. **替身的形状不受类型检查**。带自己替身的六份弹窗测试，第一条用例之前有 107–216 行的 `vi.mock` 与搭建（各 15–26 处 `vi.mock`）。`draft.test.tsx:53` 给 `useIssuesActions` 的还是改名之前的 `createIssue`（生产代码取的是 `createIssueAsGiven`），`ui.create`、`ui.update` 全文没有一处断言——接口改了名，替身留在原地而测试照绿。
  3. **两份假服务端**。`fake-draft-files.tsx` 与 `fake-body-images.tsx` 各自实现了一遍资产的申请、确认、取地址（应答的形状、状态迁移一样），连同草稿的建、改、发布，是把服务端的规则在测试里又写了一份（发布的 `draft.project_required`、`asset.not_uploaded` 的码与次序）；服务端改规则时它们不会红。
  4. **测试替死代码续命**。`filters-row.test.tsx:80` 测的 `variant="modal"`、`select-inputs.test.tsx` 的 `single` 一半，生产里没有调用者（S24-09）。
  
  **缺的**：新建表单换项目（`form.tsx:188-189`）与换项目之后的关闭；连续新建成功之后的表单；默认项目不在可新建列表里；编辑时没改描述的请求体。前三条分别对应 S24-03、S24-06、S24-04，都是因为没有测试才留到现在。另外，`ISSUE_DISPLAY_FILTERS_BY_PAGE` 各页的筛选属性是否都能映射成线上的字段，没有一条遍历的断言（`filter-config.test.tsx` 钉的是每页“给出哪些”，不是“给出的都发得出去”），`lib/issue-filters.ts:164` 对不认识的属性是静默跳过。
- **代价**：支架的导入顺序被整理一次就是一批难懂的失败；替身漂移让“接口改了、测试没红”成为常态（S34 的横切主题在本片的实例）；长场景用例（`body-images.test.tsx:371-439` 一条七十行、五个阶段）红了之后要读完整条才知道哪一步。
- **建议**：带 `vi.mock` 的支架在文件头写明“必须是测试文件的第一个 import”，或改成显式调用的安装函数；`vi.mock` 的工厂加 `satisfies Partial<typeof import("…")>`，先把 `draft.test.tsx:53` 清掉；资产的假服务端收进 `@/store/asset/fake-assets` 一份；补上面四条用例与一条筛选属性的遍历断言。工作量：中。
- **裁定核对**：P15 spec `:155`：“复用 FakeNerve、issueStoreTab、原 API/assert/clock fixture，不复制服务世界”（P14 spec `:160` 是同一个意思：“单元使用既有 FakeNerve、heldChange、真实组件与资源”）——两份资产假服务端与这句话不合。`fake-*` 放在源码目录是全仓的既定做法（77 个），不在这里评它的去留，见交叉线索。

### S24-09 清理项

- **位置与内容**（同类合并）：
  - **没有调用者的选项与组件**：`work-item-filters/filters-hoc/base.tsx:56,67-70` 与 `shared.ts:15-17` 的 `isTemporary`（连同 `uuid` 的引入）；`base.tsx:60,89,101` 的 `showOnMount`（一旦有人传，`getOrCreateFilter` 会在这个 effect 每次重跑时把行的可见性改回去）；`rich-filters/filters-row.tsx:29,31,55,57,117,202` 的 `disabledAllOperations` 与 `variant="modal"`；`rich-filters/filter-value-input/select/single.tsx` 整个文件与 `root.tsx:34-43`（没有一个配置工厂产出 `SINGLE_SELECT`）；`rich-filters/filters-toggle.tsx:39-45` 没有 filter 时仍画一个只会 `console.error` 的按钮。
  - **已删功能留下的**：`delete-issue-modal.tsx:30,60` 与 `archive-issue-modal.tsx:23` 的 `TDeDupeIssue`（没有人构造它，`:60` 的分支走不到）。
  - **只转发的层**：`work-item-filters/filters-row.tsx`（21 行）、`browse/workItem-detail.tsx`（31 行，只算一个 `is_archived`）。
  - **无效语句**：`workspace-draft/draft-issue-properties.tsx:132-136` 的两句 `setDate(getDate())`。
  - **可直接导出的值存成了状态**：`issue-modal/provider.tsx:24` 的 `selectedParentIssue` 与 `form.tsx:237-242` 把它同步成 `getIssueById(parent_id)` 的 effect。
  - **误导的命名**：`confirm-issue-discard.tsx:32` 的 `handleDeletion` 与 `onConfirm` 实际是“存为草稿”；`workspace-draft/delete-modal.tsx:19` 的 `WorkspaceDraftIssueDeleteIssueModal`；`issue-modal/components/title-input.tsx` 与 `issues/title-input.tsx` 导出同名的 `IssueTitleInput`。
  - **魔法数**：`workspace-draft/root.tsx:30` 的 `workspace?.role === 5`。
  - **写死的英文**（M1-6 的范围，这几处还没有被点名，登记以免扫描时漏）：`issues/header.tsx:72,83`、`workspace-draft/draft-issue-properties.tsx:187,202,226`、`workspace-draft/draft-issue-block.tsx:58` 的 `" (copy)"`、`rich-filters/filter-value-input/root.tsx:84`。
  - **靠 DOM 约定的跨组件耦合**：`rich-filters/filters-row.tsx:42-43` 以 `[data-filters-toggle] button` 找另一个组件的按钮落焦点（`filters-toggle.tsx:72`）。
  - **克隆**：`workspace-draft/quick-action.tsx:33-62` 与三个 `quick-action-dropdowns` 的菜单项渲染相同（`clones.txt:49-51`）。
  - **零碎**：`create-command.tsx:170` 提示文字末尾多一个空格。
- **代价**：各自很小；合起来是读这一片时要先分辨“哪些是活的”。
- **建议**：照“删干净、不留开关”的既定做法逐项删；`single.tsx` 与 `variant="modal"` 删时连同只为它们存在的测试。工作量：中（逐项都小）。
- **裁定核对**：`close-button.tsx:35` 的 “Remove filter”、`invalid.tsx:29,35` 两处写死英文已登记在 `M8-open-release/handoffs/M6-closeout.md` 的 M6-M8-22，不重复报；其余写死英文归 `M8-design.md:651` 的 M1-6（v0 之后）。

## 4. 架构与 SOLID

**工作项弹窗**。分层是清楚的：`modal.tsx`（开关与 Provider）→ `base.tsx`（用法、命令、关闭）→ `draft-issue-layout.tsx`（对话框与关闭决策）→ `form.tsx`（RHF 与字段）→ `components/`（各字段），三个命令各一个 hook。值得保留的做法：

- `withPending` 用同步引用做唯一的提交闸（`base.tsx:241-254`），不靠按钮的 disabled；
- `formScope` 与 `sessionGuard` 让晚到的应答不动新的页面（每个命令发出前取、回来后查）；
- 草稿的保存是“在轮到时对所持的 payload 作用修改”（`(held) => draftInput(payload, held.payload)`），模块以增减而不是整集发出（`moduleSetChange`），这两处把“表单打开期间别处写了”处理对了——描述恰恰没有照这个思路走（S24-01）；
- `ContentCopy` 把“复制带图片的描述”做成一个有状态的小对象，结果未知时停下来等用户核对，不重发也不猜。

问题在 S24-06：单一职责上 `base.tsx` 同时决定用法、默认项目、描述读取、三个命令的编排、关闭与提示；开闭上“用法”与“属于项目的字段”都是散在各处的隐式枚举，漏改不报红。接口隔离上 `IssueFormProps` 27 个 prop、`IssueFormFooter` 16 个，其中一半是把 `base` 的状态原样往下递。依赖方向没有问题：组件不直接碰传输层，都经 store 与 `useIssuesActions`；唯一越界的是 `description-read.ts` 借用详情页的整套读取（S24-02）。

**草稿页**。`workspace-draft/` 很薄，行内属性的每次修改都在草稿自己的队列里对当时的 payload 作用，`useDetailScope` 管晚答。一行挂一个编辑/复制/发布共用的弹窗实例，靠 `issueToEdit`、`moveToIssue` 两个状态区分三种打开方式，是 S24-06 同一类写法的小号。

**富筛选**。三层：`@nerve/shared-state` 的 `FilterInstance`（条件树、可见性、保存/更新视图的选项）+ `FilterConfigManager`（每个属性的操作符与取值控件的配置）；本片的 `rich-filters/` 只按配置的字段类型画控件；`work-item-filters/filters-hoc/` 把页面的目录数据变成配置、把实例登记进 store 供页头的开关读。表达式有三种写法：内部的条件树、Plane 的外部写法 `{ and: [{ "state_id__in": "a,b" }] }`、nerve 的 `{ state_id: ["a","b"] }`；中间那种服务端从不见到，只在实例与 `lib/issue-filters.ts` 之间过一手（`adapter.ts` 272 行 + `toProjectFilters`/`toFilterExpression`）。它是 Plane 组件的原生接口，留着比改组件便宜，算既定的代价。

加一种筛选要动几处，按种类分：

- **加一个属性**（取值控件是已有的四种之一）：本片 0 处。之外 6 处：服务端与契约、`WORK_ITEM_FILTER_PROPERTY_KEYS`、`@nerve/utils` 的配置工厂、`use-work-item-filters-config.tsx` 的注册、`@nerve/constants` 各页的 `filters` 列表、`lib/issue-filters.ts` 的 `fields` 与 `validValue`，外加两种语言的字段名。其中最后一处漏了不报红：条件照常显示在筛选行里，`toProjectFilters` 静默跳过，列表不按它筛（见交叉线索）。
- **加一种取值控件**（数字、文本）：本片 `filter-value-input/root.tsx` 的分支链加一支、加一个组件；漏了会落到“Filter type not supported”一行字，看得见。
- **加一个操作符**（“不是”）：`filter-item/root.tsx:49-53` 的 `Record<TSupportedOperators, string>` 会被类型检查逼着补；适配器与 `toProjectFilters` 的 `["exact","in"]` 白名单要手改。

线上的写法与服务端一致，逐项对过（第 6 节）。但 `lib/issue-filters.ts:101-123` 是服务端取值规则的一份手抄，且不合规就清掉整个字段——对“视图可以由 API 写入”的产品来说，这份手抄落后的那天，页面会悄悄比 API 少一个条件；归 S18。

**保存与更新视图**。`use-view-update.ts` 把“更新视图”的请求体定为轮到时的整份草稿而不是点击时的表达式，应答回来之后才改基线，离开页面与换账号的晚答都不跟，注释把每条都写明了出处。`filters-row.tsx` 以 DOM 查询给另一个组件落焦点是这里唯一别扭的地方（S24-09）。

## 5. 测试

有价值的（建议保留并当作范本）：

- `issue-modal/close-policy.test.tsx`、`draft.test.tsx`、`content-copy.test.tsx`、`draft-files.test.tsx`：都是“点了什么 → 线上出去了什么 → 应答之后页面什么样”，双击、拒绝、应答丢失、晚答各有用例；`content-copy` 对“创建/发布结果未知”的四种走向逐条断言了请求次数。
- `rich-filters/filter-value-input/date/range.test.tsx`：把半截区间、反向、越界、开区间的保留、身份变化各钉一条，没有一条依赖实现细节。
- `work-item-filters/filter-config.test.tsx`：每页给出哪些筛选、哪些属性有 `me`/`none`，是契约层面的断言。
- `filters-hoc/base.test.tsx`：StrictMode 的装卸、换实体只释放自己的实例。

脆或重的：

- 第一条用例之前的替身与搭建（`draft.test.tsx` 208 行、`base.loading.test.tsx` 215 行、`draft-planning.test.tsx` 199 行；`fake-form.tsx` 的 `vi.mock` 段近百行），以及因此产生的导入顺序要求与漂移（S24-08）。
- `filters-hoc/` 的八份 update-view / save-as 测试经 `fake-view-saving.tsx`（项目视图的路由 layout 与 page）或 `fake-workspace-view-saving.tsx` 挂起页面一级的组件，测的主要是 `use-view-update.ts` 的 131 行；页头、列表、视图页任何一处的无关改动都可能让它们红。行为断言本身是好的，只是层级比被测的东西高了两层。
- 多阶段的长用例（`body-images.test.tsx:371-439`、`draft-files.test.tsx:231-283`）：一条里走五六步、十几个断言，标题是一整句话。它们各自证明了一条真实的故事，但红的时候定位慢；与 e2e 的分工值得 S34、S35 一起看。
- 用例标题里混着两种风格：驼峰的验收编号（`pendingCannotCloseOrResubmit`、`saveFailureNeverPublishes`）与整句的描述，有的两者拼在一起。

空转的：`draft.test.tsx:23-24,53` 的 `ui.create`、`ui.update`（定义、接进替身、从不断言，且键名已过期）。

关键路径上缺的：见 S24-08 的“缺的”一段。再加一条：编辑弹窗的“别人改了描述之后我只改标题”——详情页有 `body-images.test.tsx:139` 的并发正文用例，弹窗没有对应的。

## 6. 核过、没有问题的

- **重复提交**。表单提交、存为草稿、发布、关闭确认里的保存四个入口都经 `withPending`，同一时刻只有一个命令；第二次调用拿到的是第一次的 promise，不再发请求。`close-policy.test.tsx:95-115,130-185`、`draft.test.tsx:308-322`、`form-fields.test.tsx:72` 各钉了一种。发布按钮的 `isMoving` 是闭包里的旧值，但真正的闸不是它。
- **草稿转正**。先 PATCH 整份表单再 POST publish（无 body），PATCH 失败不发 POST，publish 被 403/409/422 拒绝时草稿、输入、错误都留着；传输没落定时不发（`assertSettled`）；发布与换项目之前先结束草稿内容的生命周期，失败再恢复（`draft.test.tsx:280-322`、`draft-files.test.tsx:165-229`）。
- **带图片的复制**。目标草稿只建一次、图片按文档顺序逐张复制、被拒之后重试从已完成的前缀继续；创建或发布的应答丢了不重发、不猜，关闭时的提示如实说草稿在哪（`content-copy.tsx:52-134`）。`check()` 只重读草稿的第一页，刚建的目标在第一页上，够用。
- **描述读取的竞态**。请求计数加 `active` 标志，关闭时 `retireDescription`；旧来源的成功与失败都到不了新的表单（`description-read.ts:39-41,88-90`；`base.loading.test.tsx:249-292`）。
- **描述没就绪时不会把空值写进草稿**。`draftPayload` 把 `undefined` 当成删键（`draft-input.ts:27-36`），而 `handleMoveToProjects`、`handleFormSubmit`、关闭确认里的保存都先查 `descriptionLoadState === "ready"`；ready 与表单取到值之间只隔一个 effect，中间进不来点击。
- **规划列表在途时的保存**。保存按钮禁用；标题里按回车是隐式提交，默认按钮禁用时浏览器不提交；编辑器里的回车是 `submitBtnRef.click()`，对禁用的按钮无效。“存为草稿”不禁用是有意的（草稿允许带未核过的值，P7a spec §2.6）。
- **模块的改动**。`moduleSetChange` 在没有变化时返回 `undefined`，不会在模块关着的项目上空发 `module_ids`。
- **详情页的“编辑”拿不到没有描述的行**（就现在的调用方而言）。浏览路由只在本次查找应答之后才把 `issueId` 交给页头（`browse/[workItem]/layout.tsx:96-101`），那时 store 里已经是 `IssueDetail`；之后列表行落在它上面会保留描述（`web/apps/web/core/store/issue/issue.store.ts:33-46`）。所以 S24-01 的第 3 种记为潜在。
- **筛选的线上写法与服务端一致**。`lib/issue-filters.ts:101-123` 的取值规则与 `api/modules/issue.yaml:569-670` 逐项对过：状态只认 UUID，状态组与优先级各五个词，标签/迭代/模块认 UUID 与 `none`，指派人多一个 `me`，创建者/提及/订阅认 UUID 与 `me`，日期认某一天、`a..b`、`..b`、`a..`、`none`；同一个非日期属性出现两次整个清掉（服务端对重复参数是 422），日期重复是 AND。开区间从视图读进来、显示、再发出去的往返是对的（`"2026-10-01,"` ↔ `"2026-10-01.."`）。界面只给 `exact`、`in`、`range` 三种操作符，没有服务端不支持的。`created_at`、`updated_at` 的配置虽然注册了，但没有一页把它们放进允许的列表，给不出来。
- **选项读取的新旧**。`useFilterSelectOptions` 以配置、读取函数、重试次数三者认主，旧配置的成功与失败都不覆盖新的，卸载之后不再写状态。
- **筛选实例的生命周期**。HOC 在提交阶段登记与释放，换实体只删自己登记的那个，同一实体换了 store 不显示上一个会话的实例（`filters-hoc/base.tsx:82-109`；`base.test.tsx`）。实例存在之后忽略新的 `initialExpression` 是有意的：挂载期间实例是写的来源，更新视图的应答经 `resetExpression` 进来。
- **更新视图**。按钮在请求期间禁用（点击是离散事件，状态在下一次点击之前已提交）；被拒时抛出、基线不动；离开页面之后的应答不提示、不采纳；换账号之后不跟（`followInSession`）。
- **详情输入的保留**（`detail-input-state.ts`）。`retire` 在 reaction 首次触发里发生时，`stopOwner` 还没赋值，`:133-136` 补了这一步；StrictMode 的二次激活从空开始，旧的槽位凭 `epoch` 写不进新的一轮。
- **删除与归档的确认框**。请求在路上时关不掉、不重发；作用域变了的晚答不提示。`delete-issue-modal.tsx:86-96` 的本地权限判断只是多一层提示，真正的判断在服务端。
- **富筛选里已登记的写死英文**：`close-button.tsx:35`、`invalid.tsx:29,35` 是 M6-M8-22，不重复报。

## 7. 复核

复核者没有看审查过程，先只看第 3 节各条的位置、从代码自己推了一遍，再对照审查者的说法。“重要”两条逐条核；“一般”六条里 S24-03、S24-04、S24-05 三条缺陷从头推过，S24-02、S24-07 把所引的链路读了一遍，S24-08 抽了五点；“轻微”一条没有核。跑过的：`web/apps/web` 下 `pnpm exec vitest run core/components/issues/issue-modal/migration.test.tsx`（已有的文件，8 条全过）；只读的 `grep` 计数与 `git log`、`git diff --stat`。没有新增文件、没有改代码、没有碰容器与 `127.0.0.1:8090`。其余结论都是读代码得出的，没有在浏览器里跑。路径的写法同第 1 节。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S24-01 | 成立 | 重要 | 跑（已有测试）+ 读 | 见下面“S24-01” |
| S24-02 | 成立 | 一般 | 读 | `issues/issue-modal/description-read.ts:36,52` 取的是 `useIssueDetail().fetchIssue`，经 `web/apps/web/core/store/issue/issue-details/root.store.ts:139-140` 到 `issue.store.ts:93-106`：核心之后 `loadIssueResources`（`:71-92`）两波 `Promise.all`（回应、链接、父项；活动、评论、子项、关系、项目状态），都 await，任一抛出即落到 `description-read.ts:60-61` 的 error，提交按钮禁用（`issue-modal/form-footer.tsx:91`）。只读核心的 `fetchIssueCore` 在 `issue.store.ts:56-70`。`base.loading.test.tsx:216-248` 钉着三种附属读取失败，但它要守的是“读失败不当成空描述发出去”（题目里的 blocking fake-empty submit），换成只读核心照样守得住；文档里没有要求弹窗读附属资源的裁定 |
| S24-03 | 成立 | 一般（把握中） | 读 | ① 写了标题后换项目：`issue-modal/form.tsx:188-189` 在 `isDirty` 时 `reset(getUpdateFormDataForReset(…))`，留下的值成了新默认值，`isDirty` 回 false，`:245-251` 的 effect 发 `onChange(null)`，`base.tsx:260` 把 `changesMade` 清掉，`draft-issue-layout.tsx:79-88` 见 null 直接关。描述编辑器不以项目为 key（`components/description-editor.tsx:75-97`），换项目不会再发一次“edit”把表单弄脏，这条挡不存在。② `components/title-input.tsx:64-67` 先 `onChange` 再调上一次渲染的 `handleFormChange`，闭包里的 `condition`（`form.tsx:212-213`）还是空标题时的 false；表单已脏时 effect 不再跑，镜像停在 null。两种都对；靠的是 RHF 的 `reset(values)` 把给的值同时当新默认值这一点，没有跑。③ 是上游的注释与 P14 D7 的沿用，它没有当缺陷报 |
| S24-04 | 成立 | 一般 | 读 | `issue-modal/base.tsx:92` 的 `projectId` 取路由的项目，`:125-126` 以 `projectId ?? allowedProjectIds[0]` 定默认，不看在不在 `allowedProjectIds` 里（`provider.tsx:34`，缺省是 `web/apps/web/core/store/user/index.ts:186-194` 的成员与管理员所在的项目）；`components/project-select.tsx:53` 只过滤选项。侧栏的按钮只看工作区角色（`workspace/sidebar/quick-actions.tsx:30-35`）。服务端 `issue.create` 只给项目的管理员与成员（`server/internal/modules/access/domain/rules.go:137`），访客提交必被拒。没有相关裁定 |
| S24-05 | 成立 | 一般 | 读 | `issue-modal/form.tsx:180-187` 草稿换项目只动 `cycle_id`、`module_ids`；`web/apps/web/core/services/issue/draft-input.ts:20-39` 把没改的 `label_ids` 原样留在 payload；`issues/select/dropdown.tsx:35,54` 的选项是新项目的标签，`select/base.tsx:256-262` 的多选只增减点到的那一项，不在选项里的 id 留在值里，`:208` 的按钮照全局标签表显示旧名字；发布走新建的校验（`issue-modal/publish-command.ts:60`；`server/internal/modules/issue/app/create_core.go:243-250` 的 `UnknownLabel`），`form-submission.ts:26` 的 `FIELDS` 没有标签，只是一条提示。两条裁定相抵的说法也对（P11 §2.8 留、P7a §2.8 清），没有一处管到标签 |
| S24-06 | 成立 | 重要（把握中） | 读 + 计数（`grep`、`git diff --stat`） | 见下面“S24-06” |
| S24-07 | 成立 | 一般 | 读 | `web/apps/web/core/hooks/work-item-filters/use-work-item-filters-config.tsx:347-365` 的 `configs` 是每次渲染的新数组，`work-item-filters/filters-hoc/base.tsx:111-115` 以它为依赖，每次渲染 `registerAll`；`web/packages/shared-state/src/store/rich-filters/config-manager.ts:135-144` 对已有的一律 `mutate`，`config.ts:120-129` 逐键 `set`；`supportedOperatorConfigsMap` 是普通 `Map`，`mobx@6.12.0` 的 `deepEnhancer`（`mobx.cjs.development.js:527-547`）每次包成新的 observable map，`getOperatorConfig`（`config.ts:97-99`）给出新身份，`rich-filters/filter-value-input/select/use-filter-select-options.ts:37-38` 认不出是自己的，回到 loading。重复的工作成立；看不看得见闪烁没有量过，与它写的一致 |
| S24-08 | 成立（抽核） | 一般 | 读 | 抽了五点，都对上：`issue-modal/fake-form.tsx` 顶层 22 处 `vi.mock`；`issue-modal/draft.test.tsx:53` 给的还是 `createIssue`（生产取 `createIssueAsGiven`，`base.tsx:86`），全文没有对 `ui.create`、`ui.update` 的断言；`variant="modal"` 与 `disabledAllOperations` 在生产里没有调用者；没有一个工厂产出 `SINGLE_SELECT`（只有 `rich-filters/filter-value-input/root.tsx:34` 在读）；`issue-modal/fake-draft-files.tsx:76-78,143` 与 `issues/fake-body-images.tsx:83,125` 各有一份 `/api/v0/assets` 的假应答。其余（导入顺序的那次事故、缺的四条用例）没有核 |
| S24-09 | 未核 | 轻微 | — | 轻微不核 |

### S24-01 成立，重要

没有推翻。各环节：

1. **请求体。** `issue-modal/form-submission.ts:95-104`：有 `data.id` 时 `changed(formData)` 只取 `dirtyFields`，`:102` 另外无条件放 `description_html`，`submissionData` 里没有按“迁移与否”的分支。`update-command.tsx:73-86` 只去掉 `project_id`、`module_ids`；`web/apps/web/core/store/issue/issue-write-fields.ts:72-89`（`changeBody`）与 `store/issue/issue-writes.ts:102-135`（`:130` 的 `root.api.update(id, updateBody(makeBody(held)))`）原样发出，不与所持的比较。跑过的 `migration.test.tsx`：`:24-35` 证明纯迁移不让表单变脏，`:64-77` 在“只改标题 + 纯迁移”下断言请求体是 `{ name, description_html }`——没有被编辑过的描述确实跟着别的字段发出去。纯粹“只改标题、没有迁移”那一格没有现成的用例，是照 `:102` 没有分支读出来的。什么都没改就点“更新”也会发 `{ description_html }`：RHF 的提交不要求表单脏，按钮（`form-footer.tsx:85-94`）也不看。
2. **上游没有挡。** `api/modules/issue.yaml:3101-3113` 的 `IssueUpdate` 没有版本或前置条件（`additionalProperties: false`）。前端没有实时或定时的重读：在 `web/apps/web/core`、`app` 里搜 `EventSource`、`WebSocket`、`refreshInterval`、`setInterval(`，只有时钟与图片两类；`web/apps/web/core/lib/use-session-swr.ts:27` 关了焦点重读，浏览路由 `web/apps/web/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout.tsx:66-69` 连挂载与重连的读也自己管，一次挂载读一次。
3. **旧描述从哪来。** 详情页头：`issue-layouts/quick-action-dropdowns/helper.tsx:116-123` 在点击时 `setIssueToEdit(issue)`，`issue-detail.tsx:220-223` 以它为 `data`、`fetchIssueDetails={false}`。store 里的实体是冻结后整个替换的（`web/apps/web/core/store/issue/issue.store.ts:33-49`），所以它是点击那一刻的快照，其中的描述是本页上一次读或写这条工作项时的；列表行落在详情上时留下的也是旧的 HTML（同处）。列表行入口在打开时读一次（`description-read.ts:50-54`），窗口是弹窗开着的那一段。与它说的一致。
4. **它没列的第三个入口，同一个根因。** 收集箱的接受弹窗 `inbox/modals/accept.tsx:46-52` 也是 `fetchIssueDetails={false}`、以页面所持的 `detail` 为 `data`。提交者在审核人读到这一条之后改了描述，审核人不改任何字段直接点“添加到项目”，接受之后的那次修改（`issue-modal/base.tsx:214-218`）照样带着旧描述发出去。这是两个人天然先后写同一条的流程，比详情页头的“编辑”更容易遇到。读出来的，没有跑；修的时候要一并覆盖。
5. **裁定。** `docs/v0/v0-design.md:221` 的“PATCH 只改传入的字段”以客户端只传改了的为前提；`docs/v0/plane-diff.md:541` 对这个弹窗写的正是“修改……只发改过的字段”，描述是文档没有提到的例外。M4 的 P14、P15 只谈迁移与 `skip_activity`。没有“未编辑的描述也要发”的裁定，也不在 P8 或 v0 之后的遗留里。
6. **级别。** 不升“阻塞”：被盖掉的内容留在描述的历史版本里（`api/modules/issue.yaml:2037`，详情页有入口 `issues/issue-detail/description-versions.tsx`），不是不可恢复。不降“一般”：三个入口里两个不重读，经 API 改描述的 agent 是这个产品的常态，被盖的一方没有任何提示，活动还记成盖的人改了描述。S23 的复核另记了一个单人的窄窗口（`S23-web-issue-detail.md:301-302`），同根。潜在的第 3 种（`description-read.ts:48`）现在确实够不着（三个不读详情的调用方给的都带描述），同意只记为潜在。

### S24-06 成立，重要（把握中）

事实推不翻，代价数出来是实数；有两处说法要改，一处说重了。

- **计数对上。** `issue-modal/` 下非测试、非支架的文件里 `isDraft` / `is_draft_issue` 正好 96 处、14 个文件（连 `workspace-draft/` 的两个文件是 100 处、16 个）；`data?.id` 25 处、8 个文件；圈复杂度在 `scan/findings.tsv:3128,3130,3132,3153,3155,3166`（45、30、39、45、22、35）；`IssueFormProps` 数出来 27 个（`issue-modal/form.tsx:47-86`）。
- **后果 ①（连续新建）照读成立。** `form-submission.ts:125-130` 的 reset 取 `pick(data, ISSUE_FORM_FIELDS)`；`data` 是 `base.tsx:279-282` 的 `start.data`，即调用者的预填（`create-command.tsx:95-97`，按弹窗打开时的项目算，`base.tsx:172`）。表单里换项目只动 RHF（`form.tsx:188-189`）；提交后的 reset 不改 `projectId`，`:179-192` 的 effect 不再跑。于是预填的 `state_id`、`cycle_id` 回到新项目之下，`create-command.tsx:153,160` 照发，服务端拒绝。入口是分组头的“+”（`issue-layouts/command-host.tsx:170-186`），项目只在迭代页、模块页上锁住（`:285`）。条件窄（连续新建、带预填、中途换项目三者同时），没有跑。
- **后果 ②（没发与发成了不可区分）现在都够不着，原因要改一处。** `create-command.tsx:126,141,146` 确是表单校验挡的（`components/title-input.tsx:39-45,51-54`、`components/project-select.tsx:39-41`）。`update-command.tsx:70` 不是校验挡的：缺 `updateIssue` 的只有归档的一组（`web/apps/web/core/hooks/use-issues-actions.tsx:297` 起，`:50` 定成可选），而没有入口带着它打开编辑——归档行的菜单没有编辑（`quick-action-dropdowns/helper.tsx:92-113`），详情页头写死 `EIssuesStoreType.PROJECT`（`issue-detail.tsx:222`）。结论（潜在、靠别处保证）不变。
- **代价数过。** 加迭代与模块两个字段的那一段（`git diff --stat 9225f6e1a 72c39da1b`，去掉测试与支架）在 `issue-modal/` 里动了 11 个文件（`types.ts`、`base.tsx`、`form.tsx`、`form-submission.ts`、`form-footer.tsx`、`create-command.tsx`、`update-command.tsx`、`publish-command.ts`、`draft-form.ts`、`components/default-properties.tsx`、新的 `components/planning-fields.tsx`），之外还有 `web/packages/constants/src/issue/modal.ts`、`web/apps/web/core/store/issue/issue-write-fields.ts`、`workspace-draft/draft-issue-properties.tsx`、`workspace-draft/draft-issue-block.tsx`、`issue-layouts/command-host.tsx`、`web/apps/web/core/lib/form-refusal.ts`。“十处上下”不是估的。漏了不报红的核了五处：`types.ts:22-35` 的 `ISSUE_FORM_FIELDS` 与 `IssueFormValues` 之间没有穷尽检查（漏了则 `form.tsx:139` 的初值与 `update-command.tsx:74-80` 的请求体都静默少这个字段）；`create-command.tsx:150-162` 的逐字段映射；`web/apps/web/core/services/issue/draft-input.ts:7-19` 的键表（表里没有的键在下一次保存时从草稿的 payload 里消失，`:20-39`）；`draft-form.ts:9-23`；两份复制的字段表（`command-host.tsx:88-102` 与 `quick-action-dropdowns/issue-detail.tsx:92-108`）。最后一处今天就已经漂了：后者没有 `cycle_id`、`module_ids`（S22-04 已报），是“漏了不报红”的现成实例；S24-05 是同一类的另一个。
- **一处说重了。** 所引的三轮修复里，只有 `72c39da1`（草稿换项目又换回）出在“属于项目的字段”这个根上；`f113759f` 与 `16473c1b` 修的是两份列表在途、被拒时的行为，是那个功能自己的难处，不能记在这个结构的账上。更实的证据是上一条的两个漏。
- **级别。** 保留“重要”，把握中：它是“下一个版本之前该修”的结构问题，不挡发布。带全部字段的新建与修改都经这一个弹窗（行内的快速新建只有标题），上一次加字段留下了两个漏；先做它建议的第 ③ 步（“属于项目的字段”收成一个常量，三处共用）与字段表的穷尽检查，代价最小、收益最直接。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”缺陷。S24-01 第 4 点的接受弹窗是同一条发现的另一个入口，不单列。
