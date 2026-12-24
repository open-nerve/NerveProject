# S23 前端：工作项详情

## 1. 范围与读法

- **源码**：清单的 118 个文件、9144 行全读（`issue-detail/` 62 个、`issue-detail-widgets/` 37 个、`peek-overview/` 10 个、`preview-card/` 3 个、`relations/` 3 个、`select/` 3 个）。`peek-overview/loader.tsx`（骨架屏）与各 `index.ts` 只是数据与转出，略看。
- **测试**：清单的 19 个文件、3799 行，先看了全部测试名，读了约 1400 行（约 37%）：
  - 全读：`issue-detail/use-issue-operations.test.tsx`、`issue-detail-widgets/issue-detail-widget-modals.test.tsx`、`peek-overview/host-actions.test.tsx`。
  - 部分：`issue-detail/sidebar.test.tsx` 1–200、`peek-overview/properties.test.tsx` 1–60、`peek-overview/restore-menu.test.tsx` 1–135、`issue-detail/issue-activity/data.test.tsx` 40–136、`relations/data.test.tsx` 1–60、100–160、286–425、`issue-detail/links/form.test.tsx` 140–197、`issue-detail-widgets/attachments/host.test.tsx` 397–476。
  - 只看测试名：`description-versions.test.tsx`、`cycle.test.tsx`、`inbox.test.tsx`、`controls.test.tsx`、`reactions/issue.test.tsx`、`subscription-button.test.tsx`、`use-link-metadata-refresh.test.tsx`、`use-detail-scope.test.tsx`、`archived-state.test.tsx`。
- **走出切片看的**（为了追保存与撤下的路径）：
  - S24：`issues/detail-host.tsx`、`detail-input-state.ts`、`title-input.tsx`、`use-issue-save-status.ts`、`issue-update-status.tsx`、`parent-select-root.tsx`、`delete-issue-modal.tsx`、`issue-modal/base.tsx` 150–290、`issue-modal/update-command.tsx` 68–100、`browse/workItem-detail.tsx`；测试 `autosave.test.tsx` 14–60、`editor-lifecycle.test.tsx` 40–62、`delete-issue-modal.test.tsx` 60–131，以及 `components/issues/` 顶层十六个渲染本片组件的测试文件的测试名。
  - S29：`editor/use-confirmed-autosave.tsx`、`editor/rich-text/description-input/root.tsx` 全读。S30：`packages/editor/src/hooks/use-editor.ts` 25–135。
  - S20：`store/issue/issue.store.ts` 14–135、`issue-verification.ts` 20–75、130–280、`issue-write-confirm.ts` 55–185、`issue-writes.ts` 40–150、`issue-details/issue.store.ts`、`sub_issues.store.ts` 60–200、`comment.store.ts` 30–135、`reaction.store.ts` 55–75、`modals.ts`、`root.store.ts` 120–175。
  - S19、S22、S18：`hooks/use-reload-confirmation.tsx`、`lib/use-session-swr.ts`、`lib/in-session.ts`、`hooks/store/use-issue-detail.ts`；`issue-layouts/quick-action-dropdowns/issue-detail.tsx`；`components/relations/index.tsx`；`packages/ui/src/dropdowns/custom-menu.tsx` 95–140；路由页 `app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page.tsx`。
  - 后端（核对约定）：`server/internal/modules/issue/domain/activity.go`、`relation.go`、`link_activity.go`、`attachment_activity.go` 的 `Activity{…}` 各处，`server/internal/shared/link.go:22-52`，`api/modules/issue.yaml` 的 `IssueActivity`。
- **静态扫描**：`findings.tsv` 里本片 49 条：`no-cycle` 25 条（见 S23-07）、`complexity` 与 `max-lines-per-function` 12 条（`IssueView` 236 行、`SubIssuesListItemContent` 236 行等，并入 S23-06、S23-10）、`no-non-null-assertion` 4 条（S23-10）、测试的 `max-lines` 与 `max-params` 4 条。`clones.txt` 里本片只有两段，都是 `sidebar.test.tsx` 与 `properties.test.tsx` 之间（32 行、26 行，见 S23-06、S23-09）；源码的三份属性面板因为类名与属性名各差一点，没有被拷贝检测抓到。
- **跑过的**：三个已有的测试文件一次（`pnpm exec vitest run` `use-issue-operations.test.tsx`、`issue-detail-widget-modals.test.tsx`、`host-actions.test.tsx`），3 个文件 21 格全过。没有写探针（前端不许新增文件），所以下面凡是靠时序的发现都是读代码推出来的，把握记“中”。

## 2. 结论

这一片的两面差得很远。生命周期与竞态这一面做得比一般项目严得多：每个命令先取范围再跟进（`useDetailScope`、`useDetailCommand`）、弹窗状态属于各自的宿主而不是全局、界面只显示 nerve 确认过的值（没有乐观更新，也就没有回滚）、负责人与模块的修改按“加一个、去一个”在轮次里算，这些都有对着真 store 与假 nerve 的测试守着，迟到的回答、换宿主、权限 ABA 基本找不到洞。结构这一面则是 Plane 的原样加上几轮补丁：属性面板与标题描述块各有三份、动态行靠桶文件自引成环、通用的范围工具放在小组件目录里被约 40 个文件引用。

最要紧的两件事都落在“规范的底变了，界面怎么跟”上：一是底在原地被换掉时描述编辑器不跟着换（S23-01），页面显示旧描述、再打字就把新描述静默盖回去；二是任何附属的写（评论、表情、链接、关系、子项、订阅、附件）都让整个详情正文撤下再挂（S23-02），滚动回顶、局部状态复位，而且每个要活过这一下的控件都得自己写一套办法，没写的（删除成功的提示，S23-03）就悄悄丢了反馈。后者是已钉住的设计，我按“裁定有新的代价”来报。

能在上面继续迭代，但有两个前提要知道：加一个属性或改一次保存的接线要动三处；往详情正文里放任何带本地状态或写后反馈的控件，都要先想清楚它怎么活过正文的撤下。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S23-01 | 重要 | 缺陷 | 中 | 描述的底在原地被替换（自己的属性 PATCH 带回别人的描述、从页头“编辑”弹窗改描述）时编辑器不跟着换：显示旧描述，再打字把新描述静默盖回去（修在 S29，触发在本片） |
| S23-02 | 重要 | 架构 | 中 | 每一次附属的写都撤下并重挂整个详情正文：滚动回顶、显示 Loading、局部状态复位，每个控件各写一套“活过撤下”的逻辑（有裁定，提新的代价） |
| S23-03 | 一般 | 缺陷 | 中 | 删除成功的提示在详情页页头、速览页头、子工作项小组件三处被跳过 |
| S23-04 | 一般 | 缺陷 | 中 | 保存失败或输入被挂起时关闭速览、后退或经非链接的导航离开，没有确认，输入直接丢弃 |
| S23-05 | 一般 | 缺陷 | 中 | 子工作项行上，一笔修改在途时对同一子项的第二笔修改被静默丢弃 |
| S23-06 | 一般 | SOLID | 高 | 属性面板三份、标题与描述块三份、页头动作两份，已有几处漂移，测试也跟着整段拷贝 |
| S23-07 | 一般 | 架构 | 高 | 动态行：经桶文件自引成 19 个文件的环（另有两处小环）；17 个同形组件加四处并行登记；`showIssue` 与 `IssueLink` 是死代码 |
| S23-08 | 一般 | 架构 | 高 | `useDetailScope`、`useDirectoryRead` 是通用的范围与目录读取工具，却放在详情小组件目录里、被约 40 个文件引用 |
| S23-09 | 一般 | 测试 | 高 | 测试：几条关键路径没有格；两份属性面板测试整段拷贝；一个假编辑器的行为与真的相反；文件名与所测不符 |
| S23-10 | 轻微 | 清理 | 高 | 清理项：取反式的弹窗开关、空操作、重复的 hook 调用、过时注释、图标与类名的笔误等，合并一条 |

### S23-01 描述的底在原地被替换时编辑器不跟着换

- **位置**（跨切片，触发路径与三处调用方在本片，修在 S29）：
  - 调用方：`web/apps/web/core/components/issues/issue-detail/main-content.tsx:98-130`、`web/apps/web/core/components/issues/peek-overview/issue-detail.tsx:102-134`（都不传 `swrDescription`）；收集箱的 `components/inbox/content/detail.tsx:101-126` 同形（S26）。
  - `web/apps/web/core/components/editor/rich-text/description-input/root.tsx:224-225`（`initialValue={… localDescription.description_html}`、`value={swrDescription ?? null}`）
  - `web/apps/web/core/components/editor/use-confirmed-autosave.tsx:133-141`（干净时把 `owner.value`、`owner.confirmed` 换成新的底并 `setValue(initial)`）
  - `web/packages/editor/src/hooks/use-editor.ts:77`（`content: initialValue` 只在建编辑器时用）、`:90`（重建的依赖只有 `[editable, images?.signal]`）、`:100-120`（只有 `value` 不为空时才 `setContent`）
- **现状与证据**：hook 的说明把“新的底”分成两种：自己的写的回声，或别人的修改；用户没有待存的输入时走“干净”一支，把值换成新的底。标题是受控的 `TextArea`（`title-input.tsx:110`），跟着换。描述不是：`RichTextEditor` 只在建实例时读 `initialValue`，之后的同步只认 `value`，而三处调用方都没有传。恢复历史版本（`root.tsx:204`）与“用最新的”（`root.tsx:246`）都记得调 `setEditorValue`，唯独“干净时采纳新的底”这一支没有。
  底在原地被换、正文不撤下的路径至少两条：
  1. 工作项自己的 PATCH。`issue-write-confirm.ts:173` 的 `confirmChange` 经 `issue.store.ts:33-47` 的 `choose` 把回答整个收下，回答是 `IssueDetail`，带着 nerve 此刻的 `description_html`；`refreshAfterChange`（`issue-details/root.store.ts:149-154`）只重读动态与评论，不让工作项进入核准，正文不撤下（`sidebar.test.tsx:165-177` 钉着“PATCH 答到之后原地显示新值”）。
  2. 页头菜单的“编辑”。详情页（不是速览）的菜单有这一项（`quick-action-dropdowns/issue-detail.tsx:154-158`），弹窗保存走 `update-command.tsx:73-86`，同样是一笔普通的 PATCH。
- **触发条件与后果**：
  - 单人：详情页 → “⋯” → 编辑 → 在弹窗里改描述并保存。页面上的标题、属性都换了，描述还是旧的（store 里已是新的）。这时在页内描述里再打一个字，编辑器发出“旧描述加这个字”，hook 拿它与已是新值的 `confirmed` 比，记为脏、1.5 秒后保存，弹窗里刚存的描述被盖掉，没有任何提示。
  - 多人：甲开着详情，乙改了描述；甲改一下优先级，这笔 PATCH 的回答把乙的描述带进 store，甲的编辑器仍显示旧的；甲再编辑描述，乙的修改被静默盖回去。hook 的冲突提示只在“底变的那一刻甲有待存的输入”时才出，这里不出。
  - 即使不再打字，页面也一直显示旧描述，直到正文因别的写被撤下重挂或刷新。
- **建议**：在 `DescriptionInputContent` 里，值不是由编辑器自己的 `onChange` 带来时（干净时采纳新的底），调一次 `editorRef.current?.setEditorValue(base, false)`；记“上一次交给编辑器或由编辑器发出的 HTML”来判断，不要拿 `editor.getHTML()` 比（编辑器会规范化 HTML、补块 id）。加一格用真的 `editor-implementation`：一笔优先级的 PATCH 答回不同的描述，断言编辑器里是新描述、之后打字不出旧内容。同时把 `issues/autosave.test.tsx:19-20` 的假编辑器改成与 `editor-lifecycle.test.tsx:45` 一样的契约（见 S23-09）。工作量 小到中。
- **裁定核对**：总体设计 `v0-design.md:221`“v0 不做乐观锁……同一字段并发修改时以后写入的为准”管的是两个客户端各不知道对方的情形；这里是本标签页已经收到新值却显示旧值、并用旧值去盖，单人的弹窗路径更与并发无关。M8 P5 spec §2.12（`P5-correctness.md:266-279`）与 R10 只处理了“迁移不是输入”和“两笔在外改回”，没有提到干净时编辑器的显示。`frontend-changes.md`、M4 P11、P14 的 spec 与 review 里没有相关裁定。没有跑，把握“中”：复核时最快的验证是在浏览器里走一遍单人的那条路径。

### S23-02 每一次附属的写都撤下并重挂整个详情正文

- **位置**：
  - 本片：`issue-detail/root.tsx:92-103`（核准期间整块换成一行 `common.loading`）与 `:115-116`（滚动容器在被换掉的那一块里面）；`peek-overview/view.tsx:90`、`:184-186`、`:205`（速览同样，换成骨架屏）。
  - 为活过撤下各写的一套：`issue-detail/links/create-update-link-modal.tsx:113-116`（以宿主的 `epoch` 判断是否提示）、`issue-detail-widgets/attachments/content.tsx:31-36`（`confirm`、`takeFocus`、`beginCommand`）、`issue-detail/reactions/issue.tsx:34,70`（以 key 定宿主、忙碌状态属于它）。没有写的：`issue-detail-widgets/sub-issues/content.tsx:113-131`（S23-03）、`sub-issues/issues-list/list-group.tsx:49` 与 `relations/content.tsx:132-133` 的折叠状态。
  - 成因在 S20：`store/issue/issue.store.ts:110-119`（核准期间 `getIssueById` 答 `undefined`）、`issue-verification.ts:188-196`（显式重读即记 `pending`）；调用方 `comment.store.ts:46`、`reaction.store.ts:69`、`link.store.ts:67`、`relation.store.ts:113`、`sub_issues.store.ts:117`、`subscription.store.ts:61`、`store/asset/root.store.ts:115`。
- **现状与证据**：评论、表情、链接、关系、子工作项、订阅、附件，每写一次都以 `refreshAuthoritative(id, { afterWrite: true })` 重读工作项，重读在途时 `getIssueById` 不给实体，`IssueDetailRoot` 与 `IssueView` 把整个正文（标题、描述编辑器、小组件、属性、动态）卸下，答到之后重挂。`detail-host.test.tsx:179`、`:191` 钉着这个行为。
- **代价**：
  1. 用户看得到的：详情页的滚动容器（`root.tsx:116`）与速览的（`view.tsx:205`）都在被卸下的那一块里，重挂之后 `scrollTop` 是 0。在一个长工作项的底部发一条评论，页面先变成一行 “Loading”，再回到顶部，自己刚发的评论在屏幕之外；给工作项点一个表情、在页头点“订阅”同样让整页闪一下。归还焦点的只有附件一处（全仓 `takeFocus` 的调用方只有 `attachments/content.tsx` 与 `comments/attachments.tsx`）。
  2. 被卸下的不止一屏：动态由 store 一次读完全部页（`activity.store.ts:46-59`），在 `activity-comment-root.tsx:72-94` 不分页、不虚拟地全画出来，历史长的工作项每点一次表情都要把这几百行连同编辑器卸了再建。
  3. 维护上：正文里任何带本地状态或写后反馈的控件都要单独想“怎么活过撤下”。今天已有四种各不相同的做法（保留输入的 `IssueDetailInputState`、链接表单的宿主 `epoch`、附件的 `takeFocus`、迁移的 `transient`），M5 P8、M8 P5 各为它补过一轮；下一次往正文里加一个控件（比如工时、自定义字段的行内编辑），不写这一套就会错成“写成功了但提示没出、展开的折叠收回去、弹窗自己没了”，S23-03 就是现成的一例。子工作项行展开时也因此整行消失一下（`list-item.tsx:104` 对 `!issue` 返回空，而展开它的读正是让它自己进入核准，`sub_issues.store.ts:99`）。
- **建议**：
  - 发布前可做的小修：把滚动位置记在宿主上（`IssueDetailHost` 的 `owner` 或 `IssueDetailInputState`），正文重挂后的 layout effect 里放回；速览同样。工作量 小。它治标：闪一下与重建的成本还在。
  - 根上的改法（跨模块，需负责人定）：写后的重读期间，详情与速览继续显示已持有的实体并标为忙（`aria-busy`、控件只读），只有“读不到、无权、已删除”才撤下；列表侧照旧按核准处理。这样四套存活逻辑大半可以删。工作量 大，动 S20 的 `getIssueById` 语义与 `IssueDetailInputState`。
- **裁定核对**：这是已钉住的设计。M8 P5 spec R10（`P5-correctness.md:415`）写明“核准期间撤下正文是 store 一级、三个渲染者共用的规则，M5/P7b 的 `IssueDetailInputState` 围着它建，属跨模块”，所以 P5 取了窄做法；M5 P8 spec 第 5 条（`M5-files/specs/P8-final-acceptance.md:42`）为它修过链接表单的提示。这些裁定说的是“为什么当时不改”，没有评估滚动位置与整页重建这两项代价；`docs/v0` 里搜“滚动”“闪”“重挂”没有找到对它们的讨论或登记。所以按“裁定有新的理由”报，级别给“重要”是因为发评论是最常见的动作。滚动回顶是从 DOM 结构推出来的，没有在浏览器里看，把握“中”。

### S23-03 删除成功的提示在三处被跳过

- **位置**：`issue-detail/issue-detail-quick-actions.tsx:66-67`（工作项没了就返回空，连同里面的删除确认框）与 `:82-92`；`peek-overview/header.tsx:123-127`、`:194`；`issue-detail-widgets/sub-issues/content.tsx:113-131`。提示本身在 `issues/delete-issue-modal.tsx:48`、`:97-110`（S24）。
- **现状与证据**：`DeleteIssueModal` 用自己的 `useDetailScope` 判断要不要跟进：`done: () => { if (!current()) return; setToast(…成功…); finishClose(); }`。三处宿主都在删除被确认的那一刻把这个弹窗卸掉：
  - 详情页页头：store 确认删除后 `getIssueById` 答空，`IssueDetailQuickActions` 返回 `<></>`，弹窗卸下；
  - 速览页头：同理，`IssueView` 的正文连同页头一起不画了（`view.tsx:186`）；
  - 子工作项小组件：删除子项的确认会重读父项（`sub_issues.store.ts` 的 `confirmCore` → `refresh` → `refreshAuthoritative(parent, { afterWrite: true })`），父项的正文撤下，弹窗在其中。
  store 的修改是同步的，MobX 的观察者以同步优先级的微任务提交卸载，早于写的 Promise 回到 `followInSession`（这是 P5 spec §2.12 第 2 项自己写明的次序不变量），所以 `done` 执行时 `current()` 已是 `false`。
- **触发条件与后果**：在这三处删除一个工作项，成功之后没有“已删除”的提示；从列表的菜单删除则有（`issue-layouts/list-data.test.tsx` 钉着）。失败的提示不受影响（失败时没有东西被卸下）。影响小，但与同一个动作在列表里的反馈不一致，也正是 M5 P8 为链接表单修过的同一类问题。
- **建议**：成功的提示不该由会被自己的成功卸掉的组件来守。两种小改法任选：弹窗里对成功的提示只用会话的核对（`followInSession` 已有），`current()` 只守 `finishClose`；或像链接表单那样以宿主的 `epoch` 判断。各加一格（详情页页头、子工作项各一）。工作量 小。
- **裁定核对**：M5 P8 spec 第 5 条只说“链接表单的提示改由宿主判定”与“子项/关联经选择弹窗提交，只有失败提示，不新增成功提示”（指添加），没有提到删除。`delete-issue-modal.test.tsx:116-121` 只在弹窗单独渲染、宿主不卸的情形下测“确认后关闭一次”，没有断言提示。没有跑，把握“中”。

### S23-04 保存失败或输入被挂起时离开，没有确认，输入直接丢弃

- **位置**：`peek-overview/view.tsx:93-98`（`closePeek`）、`:108-120`（点外面即关）、`:122-137`（Escape）；`issue-detail/main-content.tsx:56-63` 与 `peek-overview/issue-detail.tsx:63-67`（只挂了 `useReloadConfirmations`）；相关的 `editor/use-confirmed-autosave.tsx:102-110`、`issues/detail-input-state.ts:150-159`、`hooks/use-reload-confirmation.tsx:15-45`、`:52`。
- **现状与证据**：卸下时只在“脏、没有挂起、最后一次还没试过”时冲刷（`:102-110`）。最后一次试过而失败（`attempted === revision`），或输入处于挂起（冲突、保留），卸下时什么也不发；宿主卸下时 `deactivate` 把保留的输入清掉。`useReloadConfirmations` 只拦浏览器的刷新与 `<a>` 的点击，后退与前进是它自己留的 TODO；速览的关闭不经过它。
- **触发条件与后果**：在速览里改描述，保存失败（断网、nerve 拒绝），页头显示“保存失败”与重试；这时误点一下速览之外的任何地方（或按 Escape、点关闭），速览关掉，这段输入没有了，再开是 nerve 的旧值。详情页上同样的状态下按浏览器的后退，或经命令面板等非链接的导航离开，也不问。标题同理。
- **建议**：`IssueView` 手里就有保存状态（`view.tsx:63`），`closePeek` 在 `failed` 或有挂起的输入时先确认（或不关、把焦点放到错误上）；页面一侧在 `useReloadConfirmations` 里加 react-router 的 `useBlocker`，把后退、前进与程序导航一起拦。工作量 小到中。
- **裁定核对**：v0 §7.7“M4 详情资源与宿主”一条写了“普通卸载时完成末次未尝试提交……旧宿主不能跟进”，管的是还没试过的那一次与它失败后不提示（见第 6 节），没有说已失败或挂起的输入可以不问就丢。P5 spec §2.12 只描述了现有的确认挂在哪里。没有找到相关裁定。

### S23-05 子工作项行上的第二笔修改被静默丢弃

- **位置**：`issue-detail-widgets/sub-issues/helper.ts:28-42`（`:31` 的 `owner.pending.has(key)`）、`:50-53`；调用方 `sub-issues/issues-list/properties.tsx:57,65,96,115,146,218`。
- **现状与证据**：`run` 以 `[父, 子]` 为键，同一子项有一笔在途时，后来的任何一笔直接 `return`，不发、不提示。`updateSubIssue` 与 `removeSubIssue` 共用这把锁。而写本来就由 `enqueueIssueChanges` 按工作项排成一条（`issue-writes.ts:47-90`），详情侧栏对连续两次选择的行为是“排队发两笔”（`sidebar.test.tsx:191-200` 钉着），关系行的 `update`（`relations/helper.tsx:32-40`）也没有这把锁。
- **触发条件与后果**：在子工作项的一行上改了状态，PATCH 还没答到时又改优先级（网络慢时一两秒的窗口很容易落进去）：第二次选择之后下拉合上，值不变，没有任何提示，用户以为没点中。日期已因此改成一笔发两个字段（`date-range-write.test.tsx`），其余属性仍会丢。
- **建议**：这把锁只留给“移出父项”这种重复点击没有意义的命令，`updateSubIssue` 去掉它，交给已有的队列；加一格照 `sidebar.test.tsx:191` 的样子（连续两次选择发两笔）。工作量 小。
- **裁定核对**：M4 P14 的 spec 与 review、`frontend-changes.md` 里没有提到这把锁的用意；`detail-commands.test.tsx:187` 只测了“移出子项被拒绝后放开”。把握“中”：代码是明白的，没有跑。

### S23-06 属性面板三份、标题与描述块三份、页头动作两份

- **位置**：
  - 属性面板：`issue-detail/sidebar.tsx`（219 行）、`peek-overview/properties.tsx`（208 行），第三份在 `components/inbox/content/issue-properties.tsx`（156 行，S26）。详情页自己两份都用：窄屏时 `main-content.tsx:160-168` 再画一份 `PeekOverviewProperties`。
  - 标题与描述块：`issue-detail/main-content.tsx:88-150`、`peek-overview/issue-detail.tsx:92-153`，第三份在 `inbox/content/detail.tsx:101-126`。`prepareSubmit` 与 `onSubmit` 两段逐字相同。
  - 页头动作：`issue-detail/issue-detail-quick-actions.tsx:80-104`、`peek-overview/header.tsx:117-131` 加 `view.tsx:139-143`。
  - 速览自己内部：`view.tsx:206-293` 的两支把同样三块各写一遍，只差外层的布局。
- **现状与证据**：`sidebar.tsx:75-216` 与 `properties.tsx:73-206` 去掉缩进后 `diff` 只出 62 行，差在类名（`text-body-xs-regular` 对 `medium`）与 `isEditable` 对 `disabled`。已经漂开的几处：
  - 空描述：速览把 `""` 换成 `"<p></p>"`（`issue-detail.tsx:75`），详情不换（`main-content.tsx:118`）。
  - 删除：详情先取范围、答到后核对（`issue-detail-quick-actions.tsx:83-90`），速览不核对（`header.tsx:123-127`）。
  - 恢复：详情走归档列表 store 的 `restoreIssue` 并自己提示（`:96-104`），速览走 `issueOperations.restore`（`use-issue-operations.ts:79-86`）；底下是同一个 `writes.unarchiveIssue`，两种写法。
  - 传给父项条与表情的 `projectId`：详情给路由的（`main-content.tsx:74,137`），速览给工作项的（`issue-detail.tsx:83,140`）。
  - 归档时的 `pointer-events-none` 只在速览的全屏布局里有（`view.tsx:280-282`）。
- **代价**：下一次给工作项加一个属性（工时、自定义字段）要改三个面板，改一次保存的接线要改三处调用（P5 spec §2.12 每次都要列“读者：收集箱、M4 详情、浮层”三处），容易只改一处，页面与速览显示不一致。测试也跟着翻倍：`sidebar.test.tsx`（346 行）与 `properties.test.tsx`（351 行）是同一套 `IssuePlanningProperties` 的格经两个外壳各跑一遍，`assignee-changes.test.tsx`、`intake-state.test.tsx` 也是每个外壳各画一遍。`view.tsx` 的两支还让“切到全屏”把编辑器卸了重建。
- **建议**：一个属性面板组件，以 `variant` 定类名与要不要某几行，三处共用；一个“标题、描述、表情、历史”的块，三处共用；页头动作抽成一个 `useIssueHostActions(workspaceSlug, projectId, issueId)`；`view.tsx` 的两支合成一棵树、只换外层的类。测试随之收成一套加每个宿主一格冒烟。工作量 中。
- **裁定核对**：总体设计第 1 节“站在 Plane 的肩膀上”要的是复用 Plane 的代码，没有要求保持它的重复；`plane-diff.md`、`frontend-changes.md` 里没有“详情与速览不合并”的裁定。负责人的质量要求里有“前端干净、没有上帝文件与环”。

### S23-07 动态行：桶文件自引成环，17 个同形组件，四处并行登记

- **位置**：
  - 环：`issue-detail/issue-activity/activity/actions/index.ts:7-29` 转出 17 个行组件与 3 个帮手；每个行组件又从 `"./"` 取帮手（`archived-at.tsx:12`、`assignee.tsx:13`、`attachment.tsx:12`、`cycle.tsx:12`、`default.tsx:13`、`description.tsx:12`、`inbox.tsx:15`、`label.tsx:13`、`link.tsx:12`、`module.tsx:12`、`name.tsx:12`、`parent.tsx:12`、`priority.tsx:12`、`relation.tsx:15`、`start_date.tsx:13`、`state.tsx:12`、`target_date.tsx:13`），`helpers/activity-block.tsx:15` 从 `"../"` 取 `IssueUser`。
  - 另两处小环：`issue-activity/filter-root.tsx:11` 从 `issue-activity` 的桶取 `ActivityFilter`，而桶的 `index.ts:7` 转出 `root.tsx`，`root.tsx:24` 引 `filter-root`；`label/root.tsx:18` 从 `"./"` 取 `LabelList`、`IssueLabelSelectRoot`，`label/index.ts:7` 转出 `root`。
  - 并行登记：`activity/activity-list.tsx:14-32`（导入）、`:52-89`（`switch`）、`actions/index.ts`。
  - 死代码：`actions/helpers/issue-link.tsx`（42 行）与 12 个行组件里的 `showIssue` 分支。
- **现状与证据**：环的成因只有一个：同目录的文件经桶文件互相取。今天能跑，是因为取到的名字都只在函数体里用。17 个行组件是同一个模板（取动态、包一层 `IssueActivityBlockComponent`、给图标与一句话），`cycle.tsx` 与 `module.tsx` 各自内部又把同一段链接写三遍。`showIssue` 的唯一调用方 `activity-list.tsx:56-82` 处处传 `false`（`link.tsx` 的默认值也是 `false`），全仓没有第二个调用方，所以 `IssueLink` 与这些分支走不到。
- **代价**：
  - 环：这个目录里只要有人在模块顶层用到同伴（比如把行组件收进一张 `const ROWS = { state: IssueStateActivity }` 的表，正是下面建议的改法），就会按导入次序拿到 `undefined`；`import/no-cycle` 因为这 25 条没法在这一片开成错误，新的环进来不会报红。
  - 登记：nerve 加一种动态的字段，前端要新建一个文件、在 `index.ts` 转出、在 `activity-list.tsx` 导入并加一个 `case`，共四处；漏了 `case` 走 `default: return null`，这一行动态静默不显示，没有守卫。
  - 死代码违反负责人“不用的删掉、不藏”的要求。
- **建议**：先做小的：行组件直接从 `./helpers/activity-block`、`./helpers/issue-user`、`./label-activity-chip` 取，`filter-root.tsx` 从 `./activity-filter` 取，`label/root.tsx` 从 `./label-list`、`./select/root` 取（约 20 处各改一行），删掉 `issue-link.tsx` 与 `showIssue`。工作量 小。再做表驱动：一张 `字段 → { 图标, 句子 }` 的表加一个行组件，未知字段画一句通用的“改了某字段”而不是空。工作量 中。子工作项列表的 `root.tsx` ↔ `list-group.tsx` ↔ `list-item.tsx` 是树的递归渲染，属正当的环，不必动（要消的话三个组件放进一个文件）。
- **裁定核对**：`docs/v0` 里没有对这些环的裁定或登记；M4 P16 的前端清理（`frontend-changes.md` §3.5）清的是告警数，没有碰这里。

### S23-08 通用的范围与目录读取工具放在详情小组件目录里

- **位置**：`issue-detail-widgets/use-detail-scope.ts:6-40`、`issue-detail-widgets/directory-read.tsx:11-43`。
- **现状与证据**：`useDetailScope(workspaceSlug, project, issue, member)` 做的是“取一个此刻的界面生命周期加权限身份的核对”，`issue` 参数只进了 `useMemo` 的依赖，不参与判断。它被约 40 个非测试文件引用，其中多数与详情无关：`hooks/` 7 个、`components/dropdowns/` 的成员、状态、迭代、模块下拉、`components/modals`、`power-k`、草稿、列表的快速添加与日历。调用方给 `issue` 传的是任意字符串：`"directory"`（`directory-read.tsx:19`）、`"label-create"`（`select/dropdown.tsx:36`）、`` `${issue?.id}:${isOpen}` ``（`delete-issue-modal.tsx:48`）。`useDirectoryRead` 同理，是下拉框“打开时读目录”的通用状态，却要经 `useIssueDetail()` 拿权限身份。
- **代价**：通用的下拉框依赖工作项详情的目录与 store，依赖方向反了；下一次整理或删掉详情小组件目录要牵动约 40 个文件；新来的人找“范围核对”找不到它，`issue` 参数的名字也在误导（它是个 key）。
- **建议**：搬到 `core/hooks/`（如 `use-permission-scope.ts`、`use-directory-read.tsx`），`issue` 改名为 `key`，权限身份直接向 `IssueRootStore`（或它该在的地方）要。纯机械的移动与改名。工作量 小到中。
- **裁定核对**：v0 §7.7 说权限水位归 `IssueRootStore`，没有规定这个 hook 放哪；没有相关裁定。

### S23-09 测试：缺的几格、拷贝、与真的相反的替身

- **位置**：`issue-detail/sidebar.test.tsx`、`peek-overview/properties.test.tsx`；`issues/autosave.test.tsx:19-20`（S24）对 `issues/editor-lifecycle.test.tsx:45`；`relations/data.test.tsx`；`issue-detail-widgets/attachments/host.test.tsx`；`issue-detail/issue-activity/data.test.tsx`。
- **现状与证据**：
  - 关键路径上没有格的：
    1. 底在原地被换、编辑器的显示（S23-01）。而且 `autosave.test.tsx:19-20` 的假编辑器写了 `useEffect(() => setValue(props.initialValue), [props.initialValue])`，会跟着 `initialValue` 换，与真编辑器、与 `editor-lifecycle.test.tsx:45` 那个注明“照编辑器的契约”的替身正相反，正好把这个缺陷盖住。
    2. 保存失败或挂起时关闭速览、离开页面（S23-04）。
    3. 详情页页头、速览页头、子工作项小组件删除成功后的提示（S23-03）；`host-actions.test.tsx:35-40` 把整个菜单替掉、直接调处理函数，测不到。
    4. 子工作项行连续两次修改（S23-05）。
    5. 动态行的句子：单测只有创建、归档、恢复、迭代、收集箱五种与四种字段的“空 id 不造链接”（`data.test.tsx:61-136`、`cycle.test.tsx`、`inbox.test.tsx`）；负责人、标签、关系靠 `old_value === ""` 判“加”还是“去”的约定（后端 `domain/activity.go:47,203-214`、`relation.go:127-136`，契约里 `old_value` 可空）没有一格钉住，状态、优先级、名称、父项、日期、链接、附件、描述也没有。
    6. 小组件弹窗的开与关：`issue-detail-widget-modals.test.tsx:34-41` 直接把 store 摆成“已打开”，按钮那一侧取反式的开关（S23-10）没有被测到。
  - 拷贝：两份属性面板测试整文件同形（`clones.txt` 标了 32 行与 26 行，实际从 mock 表到 `pick` 帮手都一样），是 S23-06 的直接后果。
  - 脆的选择器：`sidebar.test.tsx:105` 与 `properties.test.tsx:112` 用 `.text-tertiary > span` 取标签名，`attachments/host.test.tsx:348` 用 `[class*="bg-backdrop"]` 找遮罩，改一个 Tailwind 类名测试就红。
  - 名不副实：`relations/data.test.tsx`（425 行）有一半在测子工作项的小组件与 `IssueDetailRoot`；`attachments/host.test.tsx`（476 行）里有标题自动保存与速览 Escape 的格（`:397-465`）。找“子工作项的测试”的人找不到它们。
- **代价**：上面第 1 项使一个“重要”级的缺陷在全绿的测试下存在；其余几项使对应的发现没有回归保护。
- **建议**：随各发现的修复补格（S23-01、03、04、05 各一两格）；动态行加一张 `it.each` 表，对着后端 `Activity{…}` 的每一种各画一行、断言句子；统一一个假编辑器放进 `fake-*` 文件，两处共用；两份属性面板测试随 S23-06 合并；把走错文件的格搬到以所测为名的文件。工作量 中。
- **裁定核对**：不涉及裁定。另见第 5 节：清单里的“3799 行对 9144 行”低估了实际的覆盖。

### S23-10 清理项

- **位置与现状**（同类合并）：
  - 取反式的弹窗开关：`issue-detail-widgets/issue-detail-widget-modals.tsx:58-66`、`sub-issues/quick-action-button.tsx:40-48`、`sub-issues/content.tsx:67-79`（还用了旧闭包里的 state，`relations/content.tsx:76-85` 同一段却用的函数式更新）。打开一个弹窗要三个标志同时为真（`toggle`、`parentIssueId`、`isCreateIssueModalOpen` 或 `isSubIssuesModalOpen`），开与关都写成 `toggle: !toggle`：哪条路径多关一次，下一次点“添加”就什么也不开。今天没有找到多关一次的路径，但它经不起下一次改动。改成显式的 `open(parentId)`、`close()`。
  - 空操作：`sidebar.tsx:69-73`、`peek-overview/properties.tsx:67-71` 的 `minDate?.setDate(minDate.getDate())`。
  - 同一个 hook 连调两次：`issue-detail-quick-actions.tsx:58-63`、`label/root.tsx:44-47`、`relations/quick-action-button.tsx:31-32`、`parent-select.tsx:58-59`、`sub-issues/issues-list/list-item.tsx:70-78,83-84`；`list-item.tsx:79` 每一行为了一个 `fetchSubIssues` 再建一套 `useSubIssueOperations`，而它的 props 里已经有。
  - 过时或误导：`label/root.tsx:19` 的 “core should not import from ee” TODO；`root.tsx:30` 的 `fetch(…, loader?)` 第四个参数没有人用；`prepareUpdate?`、`restore?` 标成可选只为了测试里少写两行，换来四处非空断言（`main-content.tsx:104,147`、`peek-overview/issue-detail.tsx:108,150`）。
  - 笔误：`list-item.tsx:136` 用 `LinkOutline` 加 `animate-spin` 当加载图标；`relations/content.tsx:129` 的类名 `gap-`；`activity/actions/link.tsx:57` “更新了链接”指向的是旧地址 `old_value`。
  - 无效的传参与缓存：`issue-activity/root.tsx:66` 的 `useWorkItemCommentOperations` 每次渲染返回新对象，`:69-80` 的 `useMemo` 因此从不命中，每张评论卡片也跟着重画；`filter-root.tsx:16-17` 的 `projectId`、`isIntakeIssue` 没有用；`issue-detail-widgets/root.tsx:27`、`links/root.tsx:37`、`relations/root.tsx:37` 在 `!disabled` 的分支里再传 `disabled`。
  - 类型放错地方：`TIssueOperations` 在页面根组件 `root.tsx:29`，叶子组件回头引它；`TRelationObject` 定义在小组件 `relations/content.tsx:35-41`，被 `components/relations/index.tsx:8` 反向引用，其中的 `placeholder` 字段没有人读。
  - `peek-overview/error.tsx:47`：没有传 `retry` 时连错误本身也不画（今天唯一的调用方总是传）。
- **建议**：顺手改。工作量 小（开关一项约半天）。
- **裁定核对**：写死的英文（`parent/siblings.tsx:59,70`、`actions/helpers/issue-link.tsx:22`、`sub-issues/issues-list/properties.tsx:160`、`sub-issues/title.tsx:45`、除 `inbox.tsx` 之外全部动态行的句子与 `helpers/activity.ts:13-27`）已登记为 M1-6（`M8-design.md:651`，“v0 后”），不重复报，位置列在这里给那一项用。

## 4. 架构与 SOLID

**职责与边界。** 数据流是清楚的：路由页或速览的根（`IssueDetailRoot`、`PeekContent`）建 `useIssueOperations`，向下传给标题、描述、属性；小组件各自经 `useXxxOperations`（`links/helper.tsx`、`sub-issues/helper.ts`、`relations/helper.tsx`、`issue-activity/helper.tsx`）把 store 的命令包上范围核对与拒绝提示。组件不直接碰传输层，全部经 `useIssueDetail()` 的 store。问题在这层“操作 hook”各写各的：四个帮手里“取范围 → `followInSession` → 当前才提示”的十来行重复了四遍，行为却不一致（子工作项有丢弃重复的锁，关系没有；链接的成功提示看宿主，删除的看弹窗自己），S23-03、S23-05 都出在这种不一致上。值得收成 `useDetailCommand`（`use-issue-operations.ts:13-33`）的一个变体：它已经被七处用着（标签、父项、页头动作、列表的属性与命令宿主等），偏偏这四个小组件的帮手没有用。

**依赖方向。** 两处反了：通用下拉框依赖详情小组件目录（S23-08）；`components/relations` 的常量表依赖小组件里的类型（S23-10）。桶文件自引的环见 S23-07。

**开闭。** 动态的字段是最明显的一处（S23-07）：四处并行登记、漏了静默不显示。属性面板是另一处（S23-06）：加一个属性改三个文件。关系的种类由 `ISSUE_RELATION_OPTIONS` 一张表驱动，标题、内容、菜单、动态行都读它，这一处是好的。

**接口隔离。** `TSubIssueOperations`、`TLinkOperations` 都按使用方 `Pick`（`links/link-list.tsx:14`、`create-update-link-modal.tsx:31`），做得对。`TIssueOperations` 的两个可选方法是为测试留的口子（S23-10）。

**过度设计。** 没有看到。`IssuePeekOverview` 里以 `WeakMap` 管“谁拥有当前的速览选择”（`peek-overview/root.tsx:29-69`）读起来绕，但每一支都有 `detail-host.test.tsx:212-296` 的格对应着一个真实出过的问题，不算多余。

**值得保留的做法。**
- 弹窗与输入的状态属于各自的宿主（`IssueDetailModalContext`、`IssueDetailInputContext`），不是全局 store：详情页上再开一个速览，两边的“添加链接”互不相干。
- 界面只显示 nerve 确认过的值，命令在途时控件标忙：没有乐观更新，也就没有回滚的分支。
- 集合型的属性按“加、去”发、在轮次里对着当时持有的集合算（负责人 `assigneeSetChange`、模块 `modules: { add, remove }`），同一标签页里连点两次不互相盖。
- 读失败留在资源上、界面给只读的重试（`DetailResourceError`），不自动重发写。
- 链接元数据的轮询有界（30 次、30 秒，`use-link-metadata-refresh.ts:66-74`），折叠时不读，拒绝后停。

## 5. 测试

**总的评价。** 清单里的 3799 行只是放在这几个目录里的测试，低估了实际的覆盖：`components/issues/` 顶层另有二十来个测试文件直接渲染本片的组件（`detail-commands`、`detail-cache`、`detail-fields`、`detail-refusals`、`editor-lifecycle`、`autosave`、`autosave-races`、`body-images`、`parent-actions`、`assignee-changes`、`date-range-write`、`detail-copy`、`links/data`、`detail-entry`、`detail-host` 等，约 4400 行），评论、收集箱、通知的测试也经过 `IssueActivity`、`IssueReaction`、`useIssueOperations`，端到端还有 `e2e/stories/issue/` 的 i2、i8–i13 与 `detail-interactions`。

**有价值的。** 这些测试几乎都对着真的 store 与一个假的 nerve（`issueStoreTab`、`FakeNerve`），断言的是发出的 HTTP、提示与 store 里的值，不是实现细节。最强的一类是时序：迟到的回答不关新的速览（`host-actions.test.tsx:97-156`）、三种宿主的恢复各只提示一次（`restore-menu.test.tsx:114-133`）、正文撤下期间确认的链接由宿主报一次（`links/form.test.tsx:153-188`）、连续两次选择排队发两笔并各自从当时的集合算（`use-issue-operations.test.tsx:54-71`、`sidebar.test.tsx:272`）。这些是这一片敢改的底气。

**脆、重复、看不懂的。** 见 S23-09：两份属性面板测试整文件同形；按 CSS 类取元素的三处；`relations/data.test.tsx` 与 `attachments/host.test.tsx` 里混着别的主题；每个文件开头十几行 `vi.mock` 把兄弟组件逐个替成 `null`（`sidebar.test.tsx:22-42`、`relations/data.test.tsx:25-60` 连 `@nerve/ui` 的 `CustomMenu` 都替了），替掉的越多、测到的接线越少，`host-actions.test.tsx` 因此测不到 S23-03。每个文件各写一遍 `createRoot`、`act`、假时钟的开场白，可以收进已有的 `issueSelectionTab` 那样的夹具。

**关键路径上缺的。** S23-09 列了六项。最该先补的是第 1 项（底被原地替换时编辑器的显示），因为现在有一个替身在替它说“没问题”。

## 6. 核过、没有问题的

- **详情页上开着速览时两边的弹窗串不串。** 不串。`IssueDetailModals` 由 `IssueDetailHost` 按宿主新建并经 context 给出（`detail-host.tsx:42-60`、`hooks/store/use-issue-detail.ts:20-27`），详情与速览各有一个宿主；`isIssueLinkModalOpen` 虽是布尔值，只属于自己的宿主。共享的只有 `openWidgets`（哪几个小组件展开），是有意的。
- **链接与动态里的 `href` 能不能是 `javascript:`。** 不能。`shared.CheckLinkURL`（`server/internal/shared/link.go:22-52`）只收 http 与 https、拒绝凭证与控制字符，`javascript:alert(1)` 会被补成 `http://javascript:alert(1)` 再因端口不合法被拒；图标只画 `data:image/` 开头的内嵌图（`links/link-item.tsx:43`）。
- **动态行靠 `old_value === ""` 判“加”还是“去”，与后端对不对得上。** 对得上：负责人、标签、关系的添加都写 `OldValue: ptr("")`（`domain/activity.go:47,203`、`relation.go:127`），创建的 `field` 为空，迭代、模块、链接、附件用 `verb` 的 created、updated、deleted。只是没有测试钉住（S23-09）。
- **去抖的 1.5 秒里刷新页面会不会不问就丢。** 不会。`change` 一变脏就报 `submitting`（`use-confirmed-autosave.tsx:210`），`beforeunload` 的确认随之挂上；应用内的离开由卸下时的冲刷发出最后一次（`:102-114`，`editor-lifecycle.test.tsx:152` 钉着）。
- **卸下时那一次冲刷失败了没有提示。** 是有意的：v0 §7.7“旧宿主不能跟进”。冲刷用的是输入时取好的授权（`use-issue-operations.ts:51-77`），权限变了或会话换了就不发。
- **两个客户端同时改描述，后写的盖先写的。** 已有裁定（`v0-design.md:221`，v0 不做乐观锁）。S23-01 不是这个。
- **标签连点两次会不会丢一次。** 不会。一笔在途时标签的按钮与选择器都禁用（`label/root.tsx:54-62,77,85`、`select/base.tsx:170,197,259`）。标签发的是整个集合，跨客户端仍是后写为准，属上一条的裁定。
- **速览里迟到的删除、归档、恢复会不会关掉新开的速览或抢焦点。** 不会。`closePeek` 核对范围与选择的同一性（`view.tsx:93-98`），`host-actions.test.tsx` 逐种测了。
- **兄弟工作项的菜单会不会一挂载就读一次父项的子项。** 不会。`IssueParentSiblings` 在 `CustomMenu` 的 `Menu.Items` 里（非 `static`），菜单打开才挂载、才读。
- **子资源第一次读失败时小组件不显示，错误看不到。** 第一次读失败会让整个 `fetchIssue` 失败，由路由页或速览的错误视图显示并重试；写之后的重读失败由资源保留错误，`relations/data.test.tsx:182,286,314` 测了小组件内与宿主上的重试。
- **速览的所有权逻辑（模块级的 `WeakMap`）在 StrictMode、换路由、两个宿主并存时。** `detail-host.test.tsx:212-296` 九格逐一对应，读下来与代码一致。

## 7. 复核

复核者没有看过审查过程。两条“重要”逐条从代码重推；“一般”里三条缺陷（S23-03、04、05）全核，另对 S23-06、07、08 数了一遍代价，S23-09 只核了第 1 项；S23-10 不核。

跑过的都是已有的测试文件，全过：`issues/autosave-races.test.tsx`（6 格）、`issues/issue-detail/sidebar.test.tsx`（11 格）、`issues/detail-host.test.tsx`（15 格）。它们证的是前提（PATCH 之后正文不撤下；附属的写之后正文撤下）。五条缺陷的触发路径都没有已有的格，前端不许新增文件，所以缺陷本身是读出来的；S23-01 读到了 TipTap 的源码（`@tiptap/react` 2.26.1 的 `src/useEditor.ts`、`@tiptap/core` 2.26.3 的 `src/Editor.ts`）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S23-01 | 成立 | 重要 | 读；前提跑过 | 见下 |
| S23-02 | 成立，一处事实要改 | 重要 | 跑（正文撤下）加读（滚动） | 见下 |
| S23-03 | 成立 | 一般 | 读 | 见下 |
| S23-04 | 成立 | 一般 | 读 | 见下 |
| S23-05 | 成立 | 一般 | 读 | 见下 |
| S23-06 | 成立 | 一般 | 读，数过 | 三个面板都在（219、208、156 行）。前两份去缩进后 `diff` 输出 101 行（审查者记 62 行，口径不同，结论不变）。抽核三处漂移都对：空描述（`peek-overview/issue-detail.tsx:75` 对 `issue-detail/main-content.tsx:118`）、删除的范围核对（`issue-detail-quick-actions.tsx:83-90` 对 `peek-overview/header.tsx:123-127`）、`projectId` 的来源（`main-content.tsx:73` 对 `peek-overview/issue-detail.tsx:82`）。加一个属性确实要改三个文件 |
| S23-07 | 成立 | 一般 | 读，数过 | 行组件从 `"./"` 取帮手（如 `actions/link.tsx:12`），桶再转出它们；`activity-list.tsx:50-89` 漏了 `case` 走 `default: return null`；加一种字段是新文件、`index.ts`、导入、`case` 四处。`showIssue` 的唯一调用方处处传 `false`。小出入：带 `showIssue` 的行组件是 10 个，不是 12 个 |
| S23-08 | 成立 | 一般 | 读，数过 | `use-detail-scope` 的非测试引用方 42 个，其中 27 个在详情的三个目录之外（`hooks/`、草稿、列表、命令面板、收集箱、评论）；`directory-read` 9 个。`issue` 参数只进 `useMemo` 的依赖（`use-detail-scope.ts:13-16`） |
| S23-09 | 第 1 项成立，其余没核 | 一般 | 读 | `issues/autosave.test.tsx:19-20` 的假编辑器跟着 `initialValue` 换，与 `issues/editor-lifecycle.test.tsx:45-47` 注明的契约相反 |
| S23-10 | 不核 | 轻微 | — | — |

### S23-01 成立，重要

没有推翻。四个环节都对上：

1. **底在原地换。** 普通 PATCH 的回答经 `store/issue/issue-write-confirm.ts:173` 进 store，之后只重读动态与评论（`issue-details/root.store.ts:149-154`；`comment.store.ts:41-47` 这时 `verifyIssue` 为 false）。工作项不进核准，正文不撤下。`sidebar.test.tsx:165-177` 钉着，跑过。
2. **编辑器不跟。** `packages/editor/src/hooks/use-editor.ts:77` 的 `content` 只在建实例时用，`:90` 的依赖是 `[editable, images?.signal]`，这条路径上两个都不变：`editable` 只看归档、权限与恢复版本（`description-input/root.tsx:218`），图片的 view 只在工作项读不到时才换（`store/asset/content-view.ts:50-62`）。TipTap 在依赖不变时不重建（`useEditor.ts:255-268`），`setOptions` 也不重设内容（`Editor.ts:172-187`）。全仓调 `setEditorValue` 的只有恢复版本与“用最新的”两处（`description-input/root.tsx:204`、`:246`），没有第三条同步的路。
3. **再打字即盖回。** `use-confirmed-autosave.tsx:135-141` 在干净时把 `confirmed` 换成新的底；`:197-211` 拿编辑器发出的“旧描述加一个字”与它比，记脏，1.5 秒后发。
4. **单人路径存在。** “编辑”只在详情页（非速览）有（`quick-action-dropdowns/issue-detail.tsx:157`）；弹窗不重读（`:223` 的 `fetchIssueDetails={false}`）；保存时总带 `description_html`（`issue-modal/form-submission.ts:102`、`update-command.tsx:73-86`）。

查过的挡：没有随描述变的 key；`docs/v0` 里搜 `swrDescription`、`setEditorValue`、“新的底”没有相关裁定。

对审查者的两点补充：

- 分量在单人这条路径上。多人那条的结果（甲盖掉乙）在“v0 不做乐观锁”（`v0-design.md:221`）之下本来就会发生，缺陷只是让本该看到新值的甲没看到。
- 单人路径丢的描述多半找不回来。同一个人 600 秒内的保存并进同一个描述版本，版本的正文被换成后一次的（`server/internal/modules/issue/domain/description_version.go:16-19`、`app/description.go:98-101`）：弹窗保存后十分钟之内在页内打字，弹窗里存的那一版就被顶掉，历史里没有。多人路径上乙的版本还在。

没有跑出来，差一格：照 `autosave-races.test.tsx` 的摆法（真编辑器、真 store），渲染详情后以 `issueDetail.updateIssue` 换一次描述，断言编辑器里是新描述。

### S23-02 成立，重要；带头的例子要改

事实成立：

- 七种附属的写都在写后以 `afterWrite` 重读工作项：`comment.store.ts:46`、`reaction.store.ts:69`、`link.store.ts:67`、`relation.store.ts:113`、`sub_issues.store.ts:117`、`subscription.store.ts:61`、`store/asset/root.store.ts:115`。评论上的表情不重读（`comment.store.ts:205`、`:227` 传 `false`）。
- 重读在途时正文整块换掉（`issue-detail/root.tsx:92-103`、`peek-overview/view.tsx:90`、`:184-186`）。`autosave-races.test.tsx:110` 与 `detail-host.test.tsx:179` 钉着，跑过。
- 滚动容器在被换掉的分支里（`root.tsx:116`、`view.tsx:205`）。详情、速览、小组件、评论几个目录里没有任何 `scrollTop`、`scrollTo`、`scrollIntoView`。
- 裁定核过：`M5-files/M5-design.md:247` 与 M8 P5 的 R10（`P5-correctness.md:415`）钉的是“核准期间撤下正文”，没有谈滚动与整列重建。

要改的一处：审查者写“归还焦点的只有附件一处”，不对。新评论的表单另有一套：确认后记 `focusAfterRead`（`comments/use-comment-input.ts:44-53`），正文再挂时把焦点放回评论框（`comments/comment-create.tsx:95-101`；`comments/files.test.tsx:66` 以假编辑器钉着）。编辑器取回焦点时默认滚到可见处（TipTap 的 `focus` 命令）。所以“在底部发评论之后回到顶部、看不到自己的评论”这个例子不一定成立。它在真浏览器里是否生效，这里验证不了（评论框的编辑器随 `images?.signal` 还会重建一次，没有端到端的格断言这个焦点）。

表情、订阅、链接、关系、子工作项没有这一手，滚动回顶对它们成立。这一半是读出来的，没有在浏览器里看。

级别不变，理由要换：不是“发评论最常见”，而是每点一次表情、订阅或加一个链接都整页换成 Loading 再回顶；存活的做法是五种不是四种，M5/P8、M8/P5 已各为它补过一轮，S23-03 是又一例。把握中：用户看得到的那一半，请负责人冒烟时在长工作项上点一次表情确认。

### S23-03 成立，一般

三处都对上。弹窗以自己的 `useDetailScope` 守成功提示（`delete-issue-modal.tsx:48`、`:98-99`），卸下即 `owner.active = false`（`use-detail-scope.ts:17-23`）。

- 详情页页头：删除确认后 `issue-detail-quick-actions.tsx:66-67` 返回空，弹窗卸下。页头自己的 hook 还在，所以跳转照做（`:90-91`），只少了提示。
- 速览页头：`peek-overview/header.tsx:194` 与 `view.tsx:186`。
- 子工作项：删除子项后 `confirmCore` 以 `afterWrite` 重读父项（`sub_issues.store.ts:156-175` → `:117`），正文连同 `sub-issues/content.tsx:113` 的弹窗撤下。

卸载早于 `done`：store 同步改，React 在同一个微任务里提交，写的 Promise 还要过几层 await 才回到 `followInSession`。列表里删除有提示（`issue-layouts/list-data.test.tsx:175`），这三处没有格。没有裁定。后果只是少一句反馈，级别不变。

### S23-04 成立，一般

`use-confirmed-autosave.tsx:102-110`：最后一次已试过（`attempted === revision`）或挂起时，卸下不冲刷。宿主卸下时 `detail-input-state.ts:150-159` 清掉保留的输入。`closePeek`（`peek-overview/view.tsx:93-98`）、点外面（`:108-120`）、Escape（`:122-137`）都不看保存状态。`use-reload-confirmation.tsx:47-52` 只挂 `beforeunload` 与 `<a>` 的点击，后退是它自己留的 TODO。

v0 §7.7（`v0-design.md:647`）只说“末次未尝试提交”在卸载时完成，没有说失败或挂起的输入可以不问就丢；M8 的遗留里也没有登记。要先有保存失败或冲突才触发，级别不变。

### S23-05 成立，一般

`sub-issues/helper.ts:31` 在同一 [父, 子] 有一笔在途时直接返回，`updateSubIssue` 与 `removeSubIssue` 共用（`:50-53`）。行上的控件只按 `canEdit` 禁用（`issues-list/properties.tsx:100`、`:119`、`:158`、`:182`、`:205`、`:222`），在途时不标忙。写本来由 `enqueueIssueChanges` 排队（`store/issue/issue-writes.ts:47-90`）。

这把锁来自 `b27fd3d58`（M4/P11 整审的修复）。spec 只说“行内命令 pending 归各 UI 宿主”（`M4-issue-core/specs/P11-web-detail-data.md:78`），当时为它把日期范围改成一笔，没有裁定说其余的修改该丢。

比审查者写的更容易撞上的一种：负责人是多选（`properties.tsx:213-226`），回答到之前界面仍显示旧集合，连点两个人，第二个人被丢。级别不变。

### 补充发现

没有撞见审查者漏掉的“重要”或“阻塞”。

给主控归并用的两点，都不是新的发现：

- **S23-01 与 S24-01 共用一个入口，但不是一个根因。** S24-01 报的是编辑弹窗保存时总带没改过的 `description_html`（`issue-modal/form-submission.ts:102`）。照它的建议只在描述改过时才发，S23-01 的单人路径还在：在弹窗里真的改了描述，页内编辑器照样不跟。两条都要修。
- **S24-01 另有一个单人的触发。** 详情页的弹窗用的是点“编辑”那一刻的快照（`quick-action-dropdowns/issue-detail.tsx:220-223`）。在页内描述里打字后 1.5 秒之内打开弹窗、改别的字段保存，弹窗把刚自动保存的描述盖回去；页内因 S23-01 仍显示着已经丢掉的字，而且同一个人 600 秒内的保存并进同一个版本，历史里也找不回。时间窗窄，不单列。
