# S20 前端：工作项 store

## 1. 范围与读法

- **源码**：清单里的 59 个文件、7479 行全部读完（`core/store/issue/` 下的根、canonical、核验、写入三件、列表绑定与读、各列表 store 与筛选 store、收集箱、详情资源十几个 store、草稿、日历与看板的界面 store）。
- **切片之外为弄清数据流而全读的**：`core/lib/reconciled.ts`、`one-at-a-time.ts`、`paged-groups.ts`、`paged-groups.evidence.ts`、`paged-groups.replay.ts`、`issue-membership.ts`、`issue-order.ts`（属 S18）；`core/hooks/use-issue-list-refresh.tsx`、`use-issue-list-mount.ts`、`hooks/store/use-issues.ts`、`use-page-issue-filters.ts`（属 S19）。只读了相关段落的：`hooks/use-issues-actions.tsx`（前 140 行）、`components/issues/issue-layouts/issue-layout-HOC.tsx`、`list/base-list-root.tsx`、`kanban/base-kanban-root.tsx`、`issue-detail/root.tsx`、`peek-overview/view.tsx`、`detail-host.tsx`、`detail-input-state.ts`（前 220 行）、`issue-activity/activity-comment-root.tsx`；后端只查了哪些写入会动 `issues.updated_at`（`MarkChanged` 的调用方）与删除是否连带子树（`delete_issue.sql`）。
- **测试**：67 个文件、14918 行。逐行读了约 3800 行（约四分之一，没有到准则要的三分之一）：`fake-issues.ts` 全文，`issue-changes.test.ts` 1–560，`helpers/base-issues.store.test.ts` 1–330、870–935、1440–1495，`issue.store.test.ts` 1–40、241–330、640–700，`issue-writes.test.ts` 全文，`issue-details/` 下的 `detail-collaboration`、`sub_issues.fetch` 全文与 `resource`、`comment.store`、`issue.fetch` 的前半，`intake/intake-writes` 与 `intake.store.confirm` 的前半，`root.store.planning.test.ts` 全文，`issue-drag`、`workspace-draft`、`page-preferences-filter` 的开头；另看了最大的五个文件的全部用例名。其余只看了文件名与行数。
- **跑过的**：
  - 已有用例一条：`pnpm exec vitest run core/store/issue/helpers/base-issues.store.test.ts -t "a verification from a lost permission identity does not keep the list loading"`，通过（它钉住了 S20-01 的行为）。
  - 八个探针（下文记作“探针 1–8”），用真实的 `RootStore` 与测试里的 `FakeNerve`，文件放在仓库之外的会话临时目录，用 `vitest run --dir <临时目录>` 跑，工作区没有新增文件（跑完 `git status` 只有别的切片的记录）。
  - 一个基准：用 esbuild 把 `core/lib/paged-groups.ts` 打包到同一个临时目录，在 Node 24.15 上量 `confirmGroups` 与 `structuredClone` 的单次耗时（S20-03 的数）。
- 静态扫描的线索逐条看过：圈复杂度五处（`write` 52、`readPage` 45、绑定的 `fetch` 28、核验的 `read` 27、`prepareListCatalog` 22）都是真的，见第 4 节；非空断言大多紧跟着判空；`base-issues-utils.ts` 的 `any` 与 `console` 进了 S20-10。

## 2. 结论

这一片是全仓库最精密的一段：没有乐观更新，每个写入等 nerve 确认后才落进唯一的 canonical 与每一份持有的列表；乱序回答、会话换代、权限失而复得、同一工作项的连续写入都有对应的机制与测试，我试着构造“旧读盖掉新写”“写入丢失”都没有成功，正确性的底子是可以信的。问题在代价与边角：**“待核验就不给值”这条规则被详情的每一种写入与每一次打开沿用之后，最常见的操作都会把身后的列表换成加载骨架、整表重读并丢掉已翻的页**（S20-01，已有裁定，这里报的是代价）；**删除任何一个工作项会让同项目所有打开着的详情资源失效而没有人重读**（S20-02，探针复现，父项详情页删子项即可触发）；**列表绑定只增不删，而每次确认、每次标 stale 都对全部覆盖的绑定整值深拷贝**（S20-03，泳道看板一次确认每个绑定 20–60 毫秒）。在这上面继续迭代是可以的，但下一个版本之前应先把这三件事收掉，否则每加一种写入、一种列表都在放大它们；这套机制现在有八种互相咬合的“新鲜度”，新人不读 P10b/P11 的 spec 看不懂，第 4 节给了收敛的方向。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S20-01 | 重要 | 架构 | 高 | 权威回读期间工作项对访问器不可见、覆盖它的列表回到 `init-loader` 并整表重读：打开 peek、评论、表情、链接、订阅都会卸载身后的列表与详情主体 |
| S20-02 | 重要 | 缺陷 | 高 | 删除项目内任一工作项，使该项目全部详情资源立即失效而无人重读；同时在外的评论等写入成功了却以 `SessionChangedError` 失败 |
| S20-03 | 重要 | 性能 | 中 | 列表绑定只增不删，每次写确认与每次标 stale 对所有覆盖的绑定整值 `structuredClone`，泳道看板一次确认每个绑定 20–60 毫秒 |
| S20-04 | 一般 | 性能 | 高 | 列表自己刚读回的新答案，会因为带回了别人的改动而把自己标成 stale，再多读一轮 |
| S20-05 | 一般 | 性能 | 高 | 删除一个没有子项的工作项，也把项目内每个列表的每个组标 stale，可见列表按组各发一个请求；局部重读不更新外层总数 |
| S20-06 | 一般 | 缺陷 | 中 | 删除父项时按本地可能过期的 `parent_id` 给“已知后代”立墓碑，会把一个仍然存在的工作项在本会话里永久藏掉 |
| S20-07 | 一般 | 并发 | 中 | 整表重读在外时发出的续页，会并到重读后的首页后面，中间的页悄悄缺失且不再有“更多” |
| S20-08 | 一般 | SOLID | 高 | 七个列表 store 各写一套签名不同的 `fetchIssues` / `fetchNextIssues` / `fetchIssuesWithExistingPagination`，归档与个人的筛选 store 八成五相同；加一种列表约动十处 |
| S20-09 | 一般 | 测试 | 中 | M4 段的测试绑着内部序号、调用次数与请求总数，名字是评审编号；本片几条关键的时序没有测试 |
| S20-10 | 轻微 | 清理 | 高 | 无人产生的 `"mutation"` 加载态与一路传递却没人读的 `loader` 参数、只转发的 `IssueDetail`、两张并行的显示词汇表等 |

### S20-01 权威回读期间实体不可见，列表回到加载骨架并整表重读

- **位置**：`core/store/issue/issue.store.ts:110-120`（`getIssueById` 对有核验记录的 id 一律给 `undefined`）；`issue-verification.ts:139-150`、`:185-197`（`refresh` 无条件立一条 `pending` 记录）、`:56-58`（`isVerifying` 用 `belongs`，同项目任何一个工作项在核验都算）、`:236`（核验开始即把它所在的组标 stale）、`:272-287`（核验成功后对每个可见列表整表重读）；`helpers/base-issues.store.ts:66-69`（`verifying` 时 `getIssueLoader()` 给 `"init-loader"`）；`helpers/issue-list-binding.ts:127`（任何整表读都设 `"init-loader"`，包括已有值的重读）、`:168-175`、`:228-230`。调用 `refreshAuthoritative` 的：`issue-details/sub_issues.store.ts:99`（**每次读子项都回读父项**，即每次打开详情、peek、展开行）、`:117`，`comment.store.ts:44-47`，`link.store.ts:65-70`，`reaction.store.ts:68-71`，`relation.store.ts:112-114`，`subscription.store.ts:61`，`issue-write-intake.ts:137`，以及 S21 的 `store/asset/root.store.ts:115`。
- **现状与证据**：
  - 探针 2：项目列表读了两页（`a b c d`），再调 `issues.refreshAuthoritative("a")`。`GET /issues/a` 在外时 `getIssueLoader()` 是 `"init-loader"`、`getIssueById("a")` 是 `undefined`；回答之后紧跟一个 `GET /projects/A/issues`（整表首页），期间仍是 `"init-loader"`；它回答之后列表只剩 `a b`，第二页被丢掉（`mergePages` 对整表答案只留首页，`lib/paged-groups.ts:308`）。
  - 已有测试钉着同一行为：`helpers/base-issues.store.test.ts:1481-1490`；`issue-changes.test.ts:28-48` 断言写后取证期间 `getIssueById("x")` 为 `undefined`。
  - 界面一侧：`components/issues/issue-layouts/issue-layout-HOC.tsx:52-57` 在 `"init-loader"` 时用骨架**替换**整个布局，滚动容器在被替换的子树里（`list/default.tsx:118-119`），重新挂载后回到顶部；`issue-detail/root.tsx:92-103` 与 `peek-overview/view.tsx:90` 在 `!issue && uncertain` 时把详情主体换成“加载中”。
  - 补偿层已经长出来：`components/issues/detail-input-state.ts:60-64`（“The control whose confirmed command the canonical re-read unmounted; its next mount takes the focus back once”）、`RowExpansionProvider`、看板自动滚动的重注册。
- **代价**：
  - 用户侧：在列表里往下翻几页，点开任何一个工作项的 peek，身后的列表闪成骨架、回到顶部、只剩首页，另多两个请求（回读该工作项、整表重读）；在详情里发一条评论、点一个表情、加一个链接、切换订阅，详情主体整个卸载再挂载。这些是最常走的路径。
  - 维护侧：详情里每加一个带本地状态的控件（输入、展开、滚动位置），都要记得登记到 `IssueDetailInputState` 或类似的补偿层，否则每次评论之后状态悄悄丢失；规则的代价摊在了每个新控件上。
  - 核验期间轮到的写入会因 `getIssueById` 为空而以 “Issue has not been read” 失败（`issue-writes.ts:118-119`）；现在被“主体已卸载、点不到”挡住了大半，但这是靠副作用挡的。
- **建议**（工作量 中到大，要动 P10b §2.6 的字面与一批钉着现状的测试）：
  1. `getIssueById` 只在记录是 `missing` / `error` / `unconfirmed` 时隐藏；`pending` 且持有的副本权限证明仍有效时照给持有值（“重新验证时显示旧值”）。
  2. `getIssueLoader()` 不把 `verifying` 与“已有值的整表重读”映射成 `"init-loader"`；`TLoader` 里现成的 `"mutation"` 正好没人产生（S20-10），布局根已经为它画了角上的小转圈。
  3. `fetchSubIssues` 只在读回的子项数与父项持有的 `sub_issues_count` 不一致时回读父项。
  4. 核验成功后的 `refreshScopes` 只在 membership 字段或本列表的排序键变了时才重读，且重读受影响的组而不是整表。
  5. 做 1、2 之前先修 S20-07：列表不再被骨架挡住之后，那条缺页的时序就能从界面触发。
- **裁定核对**：这是有裁定的行为。`docs/v0/M4-issue-core/specs/P10b-web-list-data.md` §2.6（“`getIssueById/getIssueDetailById` 对待核实/不可确认可见的 id 不给可靠活值”，“受影响范围至多安排一轮新 token 刷新”）；`specs/P11-web-detail-data.md` §2.4（“评论增改删和工作项表情……确认后经既有权威回读同步 canonical 与列表”）；`specs/P12-web-list-pages.md` D22（“完整 peek 的子项读取会按既有父项核验流程卸载列表……不为焦点修改数据核验或权限架构”）、D23（展开意图跨加载骨架保留），`reviews/P12-web-list-pages-review.md` §23。所以不当缺陷报。报它的新理由：P10b 定这条规则时，核验只发生在“确认时无法证明 membership”的少见路径上；P11 把 `refreshAuthoritative` 接到了每一种详情写入与每一次子项读取，少见路径成了主路径，而 D22、D23 只各补了一个症状（焦点、展开），滚动位置、已翻的页、多出的两个请求没有人裁定过。

### S20-02 删除任一工作项使同项目的详情资源全部失效而无人重读

- **位置**：`core/store/issue/root.store.ts:337-345`（`invalidateProjectReads` 对项目内每个 `DetailRegistration` 调 `invalidate()`）、`:277-289`（`isReadCurrent` 把删除水位之前取的令牌一律判为过期）；`issue-write-confirm.ts:158-166`（任何删除都走它）；`issue-details/resource.ts:57-63`、`:165-174`（`invalidate` 之后 `value` 立即是 `undefined`，错误也清掉）。用读令牌核对写入确认的：`issue-details/comment.store.ts:86-90`、`:111`、`:114`，`link.store.ts:27-30`、`:60`，`reaction.store.ts:65`，`relation.store.ts:50-54`，`sub_issues.store.ts:67-70`，`issue-details/issue.store.ts:149-154`，`description-versions.store.ts:72-75`，`workspace-draft/issue.store.ts:69-72`。
- **现状与证据**：
  - 探针 8（整条路）：`fetchIssue` 打开父项 P（动态、评论、链接、表情、关联、子项都读到），再 `deleteSubIssue` 删子项 S。之后发出的请求只有 `DELETE /issues/S`、`GET /issues/P`、`GET /issues/P/sub-issues`；`getActivitiesByIssueId`、`getCommentsByIssueId`、`getLinksByIssueId`、`getReactionsByIssueId`、`getRelationRows`、`getActivityAndCommentsByIssueId` 全部变成 `undefined`，只有子项列表被 `confirmCore` 重读回来。
  - 探针 6：打开 x 的评论与链接，删同项目的另一个工作项 y，x 的评论与链接变 `undefined`，此后一秒内没有任何请求。
  - 界面一侧没有重读的触发：详情与 peek 的读取键只带权限身份（`components/issues/peek-overview/use-peek-issue-read.ts:32-37`，`app/.../browse/[workItem]/layout.tsx:65-68`），删除水位不在其中；`issue-activity/activity-comment-root.tsx:63` 在值为 `undefined` 且没有错误时画 `IssueActivityLoader`，没有重试入口。
  - 探针 7：评论的 `POST` 在外时，同项目另一个工作项的删除先被确认；`POST` 回 201，`createComment` 却以 `SessionChangedError` 拒绝，`onConfirmed` 没有被调，评论没有进 store。
- **触发条件与后果**：
  - 在父项的详情页（或 peek）里从子项列表删除一个子工作项；或开着某个工作项的 peek，在身后的列表里删除另一个工作项。后果：这个详情的动态与评论区一直转圈，链接、表情、关联消失，直到离开再进来。数据没有丢，但页面看上去坏了，且没有重试按钮。
  - 少见的一支：一个删除刚发出，紧接着在同项目发评论 / 加链接 / 点表情 / 改标题 / 恢复版本 / 发布草稿。写入在 nerve 上成功了，本地不确认，调用方拿到的是按总体设计 §7.7 意为“操作确实没有做”的 `SessionChangedError`；评论框里的字还在，用户再发一次就是两条。草稿用的是工作区级的令牌（`projectIDs` 为空），工作区里任何项目的删除都算。
- **建议**（工作量 中）：
  1. 删除水位只管“可能带回未知后代的读”：列表与工作项自身的读。详情资源不必失效，被删的对象已经由墓碑与 canonical 挡住（`getRelationRows` 滤掉墓碑，`subIssuesByIssueId` 经 `getIssueById`）；最多取消它们在外的读（只进 `request`，不进 `lifetime`）。
  2. 写入确认之后的核对改用权限令牌（`permissionReads.current`），与 `IssueWriteConfirmation.write` 的做法一致；读令牌只用来判断读。七处手写的 `current()` 收成根上的一个方法。
  3. 加两条回归：“详情开着时删除同项目的另一个工作项，详情的资源仍在或被重读”“删除确认时在外的评论照常确认”。
- **裁定核对**：`specs/P11-web-detail-data.md` §2.3（“root 在权限改变、成功删除和退役时使相关读取失效……失效值立即不可见”）规定了失效；重读只为权限写了（“SessionSWR key……还带 root 的 permission identity”），删除之后谁重读没有写。`specs/P10b-web-list-data.md` §2.6 的删除水位讲的是列表与工作项的读。没有文档接受“删除之后详情一直转圈”或“成功的写入报会话变更”，按缺陷报。

### S20-03 列表绑定只增不删，每次确认与标 stale 对全部覆盖的绑定整值深拷贝

- **位置**：`helpers/base-issues.store.ts:27`、`:36-48`（每个不同的 scope + query 建一个绑定，`bindings` 没有删除）；`helpers/issue-list-binding.ts:52`（构造即登记）；`root.store.ts:159`、`:252-255`（`lists` 只有 `add`）；`issue-write-confirm.ts:69-74`、`:97`、`:120-136`、`:167-172`（每次写入遍历全部登记的列表）；`root.store.ts:332-336`（读到别人的改动时对**全部**列表调 `markMembershipStale`）；`issue-list-binding.ts:218-227`、`:231-248`、`:256-266`、`:267-281`（每一处都 `structuredClone` 整个值，即使这个工作项与本列表无关）；`:54-61`（每取一次 `context` 重建状态、标签、成员三张 `Map`）。同样只增不删的：`issue.store.ts:15`（canonical）、`issue-details/resources.ts:9` 与 `issue-details/issue.store.ts:29`（每个打开过的工作项的各资源）、`issue-verification.ts:26`（`affected`）。
- **现状与证据**：
  - 查询里的任何差别都是一个新绑定：筛选每改一次、排序、分组、布局（`limit` 不同）、日历每翻一个月（`target_date` 的范围在 query 里）。`cycle/priority-issues.store.ts:30-36` 的注释自己写着 “the root's lists only grow”。一代 `RootStore` 活到退出登录或刷新页面。
  - 保留下来的值并不拿来显示：回到一个读过的页面，`fetchFirst` 仍把加载态设成 `"init-loader"`，布局画骨架（S20-01）。保留只换来“确认要写进每一份”。
  - 基准（Node 24.15，临时目录，不在仓库里）：

    | 列表 | 行数 | 计数器 | 证据里的行对象 | 第一次确认 | 之后每次确认 | 之后每次整值拷贝 |
    |---|---|---|---|---|---|---|
    | 看板 8 组 × 30 | 240 | 9 | 2640 | 3.3 ms | 1.9 ms | 0.8 ms |
    | 看板 8 组 × 100 | 800 | 9 | 8800 | 8.9 ms | 5.7 ms | 2.5 ms |
    | 泳道 8×5 × 10 | 400 | 54 | 23200 | 32.2 ms | 19.8 ms | 8.4 ms |
    | 泳道 8×5 × 25 | 1000 | 54 | 58000 | 63.4 ms | 37.5 ms | 17.7 ms |

    放大来自 `lib/paged-groups.ts:271-279`、`:367-368`（S18）：每个计数器的证据各自深拷贝一份整次读的全部行，第一次确认之后它们留在值里，此后每次拷贝都带着。
- **代价**：一次拖动或行内修改的主线程耗时是“覆盖这个项目的绑定数 × 上表的单次”；一小时的正常使用（换几次筛选、三种布局、翻几个月日历）就有十到三十个绑定，泳道看板下一次拖动是几百毫秒的卡顿，而且只增不减。每次打开 peek（核验先把所在组标 stale）、每读到一个别人改过的工作项，再各付一遍“绑定数 × 整值拷贝”。内存上，一个确认过的泳道绑定带着两万到六万个行对象。量到的是单次成本，绑定数取决于用法，所以把握记中。
- **建议**（工作量 中）：
  1. 列表 store 换绑定时释放旧的：`root` 加 `unregisterList`，`BaseIssuesStore` 只留当前的一个（要“返回时秒开”再留最近一两个，并且真的拿来显示）。
  2. `markMembershipStale` / `markVerificationStale(id)` 先算受影响的 part，为空就不拷贝；`context` 的目录按根缓存。
  3. 交给 S18：`counterSource` 的读证据按来源共享引用或惰性建立，不要每个计数器拷一份。
- **裁定核对**：`docs/v0/M6-cycles-modules/specs/P5b-cycle-list.md` §2.7 把“根的列表只增不删”当作约束写下（所以优先工作项的 store 不能按组件建），没有文档评估或接受它的成本；`M4-issue-core/reviews/closeout-performance.md` 没有前端这一项；M8 的遗留里只有收集箱的 `fetched`（`handoffs/M7-closeout.md:265`）。

### S20-04 列表自己的新读把自己标成 stale

- **位置**：`root.store.ts:332-336`；`helpers/issue-list-binding.ts:256-266`；`core/lib/reconciled.ts:117-123`（S18，确认会记进正在外的读、在它的答案上重放）；触发重读的是 `core/hooks/use-issue-list-refresh.tsx:68-73`（S19）。
- **现状与证据**：`readPage` 在把答案交回之前调 `acceptListIssues`；某一行的 membership 字段与 canonical 里持有的不同（别人改过）时，`observeRead` 对**所有**列表标 stale，包括正在读的这一个；这个标记被 `Reconciled` 记进这次读的 `changes`，重放到刚合并的新答案上。探针 1：分组列表先读到 x 在 A 组，再整表读一次，答案里 x 已被别人移到 B 组；读完之后 A、B 两组的 `stale` 都是 `true`，而它们的计数与行已经是服务器的新值。已有的 `issue.store.test.ts:253-266` 只测了“别的读带回改动”的情形。
- **代价**：canonical 从不淘汰，持有的副本可能是几小时前的；协作中的工作区里，回到任何读过的列表，首读几乎必然带回至少一个改过的工作项，于是受影响的每个组（不分组时就是整张表）再读一次首页。自己会收敛，不出错，只是请求翻倍。
- **建议**（工作量 小）：`acceptListIssues` 带上正在读的绑定，`observeRead` 跳过它（或只标这次答案没有覆盖的 part）；补一条“列表自己的读不把自己标 stale”的测试。
- **裁定核对**：`specs/P10b-web-list-data.md` §2.5 列的 stale 来源有“读到第三方 membership 变化”，意思是别处的读使持有的列表过期；没有说带回变化的那次读自己也要重读。

### S20-05 删除一个工作项，每个组各重读一次；局部重读不更新外层总数

- **位置**：`root.store.ts:337-345`；`helpers/issue-list-binding.ts:231-248`（没有 id 时把每个组、每个格都标 stale）、`:204-217`（每个 stale 的 part 一个请求）。
- **现状与证据**：探针 4：四个组的看板，删除一个没有子项的工作项，四个组全部 `stale`，`refreshStale` 发出四个 `GET …?group_key=…`。可见的 part 在看板是每个非空的组（泳道是每个非空的格），在日历是当月每个有工作项的日子（`kanban/base-kanban-root.tsx:110-120`、`calendar/base-calendar-root.tsx:100-112`）。另外，按组的答案只重置那个组自己的计数（`lib/paged-groups.ts:95`、`:316`），外层 `total` 与泳道的行、列合计不动：`helpers/base-issues.store.test.ts:141-153` 里 B 组重读后由 5 变 2，`total` 仍断言为 10。
- **代价**：一次删除之后，日历发二三十个、泳道看板发几十个并行的列表请求；页头的总数与各组之和在下一次整表读之前对不上。
- **建议**（工作量 小到中）：被删的工作项的冻结快照里 `sub_issues_count` 为 0 时，不标 stale（它自己的行与计数已由确认处理，在外的旧读仍作废）；可见的 part 全部 stale 时发一次整表读。
- **裁定核对**：`specs/P10b-web-list-data.md` §2.5、§2.6 与 D5（“部分删除会多一次本项目重取”）接受了删除之后重读本项目，是为未知后代。实际是每个组一次而不是“一次”，没有子项时也照做；按性能报，不动裁定的方向。

### S20-06 按可能过期的 `parent_id` 给已知后代立墓碑

- **位置**：`issue.store.ts:95-109`（`knownDescendants` 读 canonical 里持有的 `parent_id`）；`issue-write-confirm.ts:160-165`；墓碑不可逆：`issue.store.ts:33-34`、`:62`；`helpers/issue-list-read.ts:166-171`（新读带回墓碑的 id 时把行摘掉并把计数减一）。
- **现状与证据**：探针 3：列表读到父 P 与子 C（`parent_id = P`）；设想别人此后把 C 从 P 下移走，本标签页没有再读到 C。删除 P 并得到 204 之后 `held("C")` 是 `null`。随后一次全新的列表读带回 C（`parent_id` 为空、版本更新，服务器说 `total` 是 1），结果 `getIssueById("C")` 仍是 `undefined`，列表里没有这一行，`total` 被减成 0。
- **触发条件与后果**：持有的子项副本是别人改父项之前的（canonical 不淘汰，页面开着不动就会这样），然后本人删除旧的父项。后果：一个仍然存在的工作项在本标签页里从所有列表与详情消失，计数少一，直到刷新页面；详情地址也打不开（`issue-details/resources.ts:20-22` 对墓碑抛 `SessionChangedError`）。nerve 上的数据没有问题。条件少见，机制确定，所以把握记中。
- **建议**（工作量 小）：对推断出来的后代不立墓碑，立一条核验记录（不可见、标 stale），让随后必然发生的本项目重读以新令牌把仍在的行带回来；墓碑只留给 nerve 明确回了 204 的那一个 id。
- **裁定核对**：`specs/P10b-web-list-data.md` §2.5（“树删除只给缓存中已知后代墓碑；未知后代不猜”）定了给已知后代墓碑，没有考虑缓存里的父子关系已经过期的情形；这是新的理由。

### S20-07 整表重读在外时发出的续页并到重读后的首页后面

- **位置**：`helpers/issue-list-binding.ts:168-175`（`refreshWhole` 先 `invalidate` 再以 part `"whole"` 读）、`:199-203`（`fetchNext` 只看自己这个 part 是否在读）、`:193-197`（重试失败的续页用的是旧游标）；`core/lib/reconciled.ts:85-107`（S18：整表完成时不作废在它之后发出的 part）；今天能走到的入口：`cycle/priority-issues.store.ts:74-75`。
- **现状与证据**：探针 5：不分组的列表读了两页（`a b c d`，下一页游标 `n2`）；发整表重读，未回答时再发 `fetchNext`（请求带 `cursor=n2`）；整表先答（`a b`，游标 `n1`），续页后答（`e f`，没有下一页）。结果行是 `a b e f`、`nextCursor` 为空、`total` 为 6：`c d` 缺失，而且不会再有“更多”。
- **触发条件与后果**：需要“整表重读在外”与“续页发出”重叠。主布局里整表读期间画的是骨架，触发不了；今天够得着的是进行中迭代卡片的“优先工作项”一栏（不在骨架之内，回到页面时旧值立即显示、同时重读）在已读过两页以上、重读未答时滚到底，以及续页失败后在整表重读期间点重试。后果是列表静静少一段。照 S20-01 的建议把骨架去掉之后，它会成为常见路径。
- **建议**（工作量 小）：`fetchNext` 与续页的重试在 `"whole"` 在读时不发；或整表答案写入时作废仍在外的 part（`Reconciled.fetchPart` 对 `"whole"` 完成时清 `parts`）。补探针 5 这条测试。
- **裁定核对**：`specs/P10b-web-list-data.md` §2.3（“整体 fetch 开始使旧 part 全部作废”）只说了之前发出的 part；之后发出的没有规定。

### S20-08 列表 store 的继承只共享了写，取数三件套各写一遍

- **位置**：`pageList` 三份逐字相同：`project/issue.store.ts:11-19`、`project-view/issue.store.ts:15-23`、`archived/issue.store.ts:11-19`，另有 `helpers/planning-page-issues.store.ts:29-40`、`workspace/issue.store.ts:30-33`、`profile/issue.store.ts:44-49` 三个变体；`fetchIssues` 的参数表五种（项目、视图、迭代与模块、个人、工作区各一种），`fetchNextIssues` 与 `fetchIssuesWithExistingPagination` 六处；`selectedPreferenceQuery` / `preferenceQuery` / `isPreferenceQueryCurrent` 在 `helpers/page-preferences-issues.store.ts:13-23` 与 `workspace/issue.store.ts:18-40` 各一套；`archived/filter.store.ts`（197 行）与 `profile/filter.store.ts`（202 行）把名字归一之后只有 53 行不同。
- **现状与证据**：`BaseIssuesStore` 的写方法（`createIssue`、`updateIssue`、`dropIssue`、`removeIssue`、`archiveIssue`、`restoreIssue`）其实是 `root.writes` 的门面，与“哪一种列表”无关，却由每个子类继承（归档与工作区的列表也带着 `createIssue`）；真正因列表而异的取数没有共同的签名，所以调用方不能把它们当同一种东西用，`hooks/use-issues-actions.tsx` 用七个适配 hook 把它们抹平。里氏替换在这里不是被违反，而是没有可替换的接口。
- **代价**：下一次加一种列表（比如“我关注的”或某个新实体的页面），要动：新的 store 子类（再抄一遍三件套与 `pageList`）、`root.store.ts` 的字段与构造、`EIssuesStoreType`、`hooks/store/use-issues.ts`、`use-issues-actions.tsx`（外加一个适配 hook）、`use-page-issue-filters.ts`、`use-issue-list-mount.ts`、`use-group-dragndrop.ts`、空状态、`use-page-display.ts`，约十处。只有前两个 `switch` 有 `satisfies never` 的守卫；`use-issue-list-mount.ts:26-48` 是条件链，漏改时新类型按“项目页”的规则取数而不报红。
- **建议**（工作量 中）：给页面一个值对象（项目、可选的实体 id、可选的用户与视图），基类实现一次 `pageList(page)`、`fetchNext(page, …)`、`refetch(page)`，子类只给 `scopeOf(page)` 与偏好的来源；归档与个人的筛选 store 合成一个带参数的“本地偏好” store；写的门面从列表 store 上拿掉，调用方直接用 `root.writes`。
- **裁定核对**：`docs/v0/M6-cycles-modules/specs/P7b-list-vocabulary.md` 把迭代与模块两页合成了 `PlanningPageIssues`（方向相同，只做了一半）；`M7-collaboration/specs/P6b-web-workspace-views.md` 写明工作区的列表“不是项目页的”所以另起一份。没有裁定说三件套应当各写。

### S20-09 M4 段的测试绑着内部实现，关键的几条时序没有测

- **位置**：`issue-changes.test.ts:493-542`（标题里就是 “serial7/8/9/10”，断言 `root.readSerial` 逐一等于 7、8、9、10）、`:145-163`（`acceptConfirmed`、`confirmChange` 恰好一次，`nerve.calls` 恰好 4 个）、`:229-287`（取 `confirmation.mock.calls[0][0].beforeSnapshot` 来断言）；`issue-details/issue.fetch.test.ts:94-106`（断言 `acceptRead` 第二次调用的令牌序号大于第一次）；`helpers/base-issues.store.test.ts`（1640 行，分页、目录、规划名、二十多条权限、日历混在一个文件里）；`issue-details/comment.store.test.ts:24`（把被测 store 自己的 `refreshAfterChange` 桩掉）；`issue-drag.test.ts:8-9`（store 的测试引 `components/` 下的拖放函数）。
- **现状与证据**：好的一面要先说：测试用真实的 `RootStore` 加 `FakeNerve`，把请求扣住、按任意次序放行（`fake-issues.ts:92-102` 的 `requestedIssue`），乱序、退役、权限失而复得测得很细，是这一片敢改的本钱。问题有三：
  - 一部分断言钉的是内部的序号、调用次数与请求总数；多取一次令牌、合并两个请求这样不改变行为的重构会让它们成片地红。
  - M4 段（P10b–P12）的用例名是驼峰长串加评审编号（`sixWriteCopies`、`W1 …`、`R06 …`、`R31 …`、`F01 …`、`fix1 …`），不翻评审记录不知道在测什么；M6、M7 段的用例名是完整的句子（如 `root.store.planning.test.ts`、`intake/intake.store.confirm.test.ts`），两种写法并存。
  - 每个文件开头重复同一段 `vi.stubGlobal("localStorage")` 加两个 `vi.mock`，`version`、`accept`、`list`、`load` 在三四个文件里各抄一份（扫描的克隆报告也指到 `base-issues.store.test.ts:25-60`）。
- **缺的**：探针 1、3、5、6、7、8 对应的六条时序都没有测试；有一条是反着钉的（`base-issues.store.test.ts:1481-1490` 断言核验时列表是 `init-loader`）。
- **建议**（工作量 中）：序号类断言改成可观察的结果（“较早发出的读不被接受”）；把 `base-issues.store.test.ts` 按主题拆开；共用的开头与小工具收进 `fake-issues.ts`；修 S20-02、-04、-06、-07 时各带上对应的测试。
- **裁定核对**：没有相关裁定。跨切片的测试设计归 S34，这里只记本片看到的。

### S20-10 清理项（合并）

- **位置与内容**：
  - 无人产生的加载态与无人读的参数：`helpers/issue-list-binding.ts:127` 只设 `"init-loader"` 与 `"pagination"`；各 store 的 `fetchIssues(…, _loader, …)` 不读这个参数，`fetchIssuesWithExistingPagination(…, loader = "mutation")` 却一路传；三个布局根里 `getIssueLoader() === "mutation"` 的分支永远不成立（`components/issues/issue-layouts/roots/project-layout-root.tsx:101`、`planning-page-layout-root.tsx:118`、`project-view-layout-root.tsx:96`，属 S22）。
  - `helpers/issue-filter-helper.store.ts:274-281`：`getShouldReFetchIssues` 里的表叫 `NON_SERVER_DISPLAY_FILTERS`，装的却是“要重新取数”的键，名字与意思相反。
  - 两张并行的显示词汇表：`helpers/issue-filter-helper.store.ts:30-66` 与 `helpers/page-preferences-filter.store.ts:68-108`（前一张没有 `cycle_name`、`module_name`）；加一种排序要记得两处。
  - `issue.store.ts:21-27` 的 `issuesMap`：每次任一工作项或核验记录变化都对全部持有的实体重算，只为列表布局一族的 props 服务；P10b spec §2.6 写明它是给旧读者的过渡视图，可以换成 `getIssueById`。
  - `issue-details/root.store.ts:139-253`：二十多个只转发到子 store 的方法，`IIssueDetail` 为此继承八个动作接口；`issue-details/issue.store.ts:149-158` 与 `sub_issues.store.ts:177-189` 为了写入绕到 `root.projectIssues`（一个具体的列表 store）而不是 `root.writes`。
  - `workspace-draft/issue.store.ts:186-189`：三个只返回 `undefined` / `"loaded"` 的桩方法，为的是长得像列表 store。
  - `helpers/base-issues-utils.ts:23`、`:56`、`:201-207`：`any`、`console.warn`、算了不用的 `_filters.filters`；这个文件只剩子工作项的筛选在用。
  - 跟不跟路由两种写法并存：`archived/filter.store.ts:66-71`、`profile/filter.store.ts:66-71`、`project/filter.store.ts:29-34` 的 `issueFilters` 仍读路由，`issue-verification.ts:223` 在未持有时也读路由的项目；其余的 store 都写明“不跟随路由”。
- **代价**：读代码的人要分辨哪些是活的；加一种排序或加载态时容易只改一半。
- **建议**：顺手清，每项一小时以内；`"mutation"` 留着给 S20-01 的建议 2 用。
- **裁定核对**：没有相关裁定；与准则第 4 节引的总体设计 §6.1、§6.3（不要过度设计）方向一致。`issuesMap` 一项见 P10b spec §2.6（“供旧读者的……派生只读视图”）。

## 4. 架构与 SOLID

**职责划分是清楚的，值得保留。** 一份 canonical（`issue.store.ts`）；一个写入口（`issue-writes.ts` 排队与七个命令，`issue-write-confirm.ts` 确认，`issue-write-intake.ts` 收集箱的旁路），请求体在轮到时才从持有的值算出；每个查询一个不可变的绑定（`issue-list-binding.ts`），读与目录准备是纯函数式的两个文件；详情的每种附属资源只存自己的 DTO 或 id，权限、失效、生命周期归根（`resource.ts`）。`WritesRoot` 用 `Pick` 把写入对根的依赖写成类型，避免了值上的循环引用。两个 `reaction`（`permission-reads.ts:25`、`issue_calendar_view.store.ts:72`）都在 `retire()` 里释放。收集箱与草稿没有硬套列表的机制，各用了够用的简单形状。

**复杂度与它解决的问题不相称，主要在“新鲜度”的维数上。** 现在同时在起作用的有八种：根的代（`active` / `owner`）；读序号与按项目的删除水位；权限序号、各事实的水位与由它们拼出的 identity 字符串；每个工作项的 `freshnessFloor`、核验轮次与请求身份；每个绑定的来源号、计数器证据与 `heldSources`；`Reconciled` 的整读代号与 part 序号；`DetailResource` 的 `lifetime` 与 `request`；实体自身的 `updated_at`（纳秒）。每一种单看都有来由，合在一起的后果是：

- 写一个新的附属写入要在四条确认路径里选一条（`confirmation.write`、收集箱旁路、`resource.receive` 加 `refreshAuthoritative`、`resource.confirm`），拿对三种令牌，并在每个 `await` 之后手写一遍“仍然有效否则抛 `SessionChangedError`”。这段样板现在有七份（S20-02 列的位置），其中用错令牌种类正是 S20-02 第二支的根因。
- 这些机制的目标是“少重读、计数精确”，但主路径上实际在大量重读：核验之后整表重读（S20-01），删除之后每组重读（S20-05），带回别人改动的读再读一轮（S20-04）。精确增量省下的请求，被保守的失效又花了出去，界面还为此付出卸载。
- 新人能不能看懂：`write()` 127 行、圈复杂度 52，`readPage` 三次重复同一组三个条件的检查；注释是成句的，但依赖 spec 里的编号（R34、re-94 S1、D12），不读 `P10b-web-list-data.md` §2.3–§2.6 与 `P11-web-detail-data.md` 看不懂为什么。这两份 spec 本身密度极高。

**收敛的方向**（给以后的迭代，不是本次要改的）：把“这次读 / 写的结果还能不能用”收成根上的两个问句（读是否仍然有效、写的确认是否仍然可落），各 store 不再自己拼令牌；失效一律走“标 stale，可见的重读，旧值照显示”，不再有“失效即不可见”的第二种语义（权限丢失除外）；计数的证据只在确实无法判断时建立。S20-01 到 S20-05 的建议都朝这个方向。

**SOLID 逐条**：单一职责上，`IssueRootStore`（346 行）同时是登记处、代的开关、令牌的铸造者、删除水位、scope 解析与二十来个子 store 的装配，是全片的枢纽但每块都小，可以接受；`BaseIssuesStore` 把“当前选中哪个绑定”与“写入门面”放在一起，后者应当拿走（S20-08）。开闭与里氏见 S20-08。接口隔离上，绑定与读拿着整个根并经 `root.rootStore.*` 伸到项目、状态、标签、成员、规划各 store，符合总体设计 §7.7“只经自己的 RootStore 找兄弟”的规矩，但 `prepareListCatalog` 因此知道了五个兄弟 store 的取数方法，目录应当收成一个端口。依赖倒置上没有发现 store 直接碰传输层。过度设计：`IssueDetail` 的转发层（S20-10）。

## 5. 测试

见 S20-09。补充几点：

- **有价值的**：`issue-changes.test.ts` 的 “sixWriteCopies” 一组（六种写入 × 三份列表 × 成功、拒绝、退役、迟到的旧读）是这一片最重要的保护；`issue-writes.test.ts` 的“轮到时才算请求体”（三个入口各测一遍，带断言消息）；`issue-details/detail-collaboration.test.ts` 的七种写入 × 补读成功与失败；`intake/intake.store.confirm.test.ts` 用整份持有的列表做前后对比，读起来就是规格；`resource.test.ts` 的权限失而复得。
- **脆的**：断言内部序号、调用次数、请求总数的（位置见 S20-09）。
- **空转或自我遮蔽的**：`comment.store.test.ts:24` 桩掉了 `refreshAfterChange`，于是评论写入之后的回读只在 `detail-collaboration.test.ts` 里被测到；`issue.fetch.test.ts:63-72` 把动态、评论、子项、关联与状态五个取数桩成空数组，名字叫“fill real resource caches”的用例其实只走了两个真实的资源。
- **缺的**：S20-09 列的六条时序；内存与绑定数没有任何测试（哪怕一条“换筛选之后旧绑定不再收到确认”）；`getIssueLoader` 在“已有值的重读”时该是什么没有正面的断言。

## 6. 核过、没有问题的

- **乐观更新的回滚**：这一片没有乐观更新（总体设计 §7.7，P11 spec 明写“消除……乐观回滚”）；确认之前列表与 canonical 不变（`issue-changes.test.ts:145-163` 在请求在外时对比快照），所以没有回滚路径可错。
- **同一工作项的并发写**：`enqueueIssueChanges`（`issue-writes.ts:47-90`）在让出之前同步占好每个 id 的队尾，多 id 的操作按排序后的 id 占位；排队的操作里没有再入队的（逐个看过 `confirmation.write`、`confirmCore`、各资源的 `write`、草稿的 `command`）；拖放先过全局的 `dragQueue` 再进工作项的队列，次序固定，没有反向持有。队尾在完成后从 `queues` 删除，不泄漏。
- **旧读盖掉新写**：`acceptRead` 与 `choose` 按 `updated_at`（纳秒）比较，较旧的读不写（`issue.store.ts:35`、`:62`）；写入在外时到达的读记进 `observed`，与答案不一致时把 before 降为 unknown（`issue-write-confirm.ts:140-153`）。后端的链接、评论、表情、关联都会动 `issues.updated_at`（`MarkChanged` 的调用方），所以计数字段也受版本比较保护。不动 `updated_at` 的只有订阅与收集箱的非接受分诊，由写后回读的 `freshnessFloor` 挡住；这道水位在第一次被接受的新读之后随记录一起撤掉，理论上一个更早发出、却晚于“写加回读”才到的详情读可以用相同的版本把 `is_subscribed` 写回旧值，要求一个读慢过两次往返，没有构造出现实的时序，不报。
- **退役之后迟到的回答**：`write`、`readPage`、绑定的 `fetch`、`DetailResource.fetch` 在每个 `await` 之后都核 `active`；测试里的 “retired” 各支覆盖。
- **权限变化**：`PermissionReads` 只在签名真的变了时推进水位（R06 的测试），列表 `invalidatePermission` 之后值不可见，读取键带 identity 所以会重读。这条路径是完整的，S20-02 缺的只是删除那一支。
- **reaction 的释放**：见第 4 节；`RootStore.dispose` 调 `issue.retire()`（`core/store/root.store.ts:116`）。
- **窗口聚焦不重读**：`use-session-swr.ts` 关了 `revalidateOnFocus`，所以 S20-01 的骨架不会在切回标签页时出现。
- **目录缺项时发送之前就拒绝写入**（`issue-write-confirm.ts:67-79`）：P10b spec §2.6 明写“仍缺或拒绝则交回”，有裁定。
- **拖放总是带 `sort_order`**，即使列表不是手动排序：P12 spec §2.4（“只发一次含 state_id/sort_order 的 PATCH”），有裁定。
- **收集箱的 store 不走权限代际、提交不排队**：`intake/intake.store.ts` 的类注释与 P5a spec §2.3 写明了理由；`fetched` 只增不减已登记给 M8（`handoffs/M7-closeout.md:265`），不重复报。
- **`regenerateCalendar` 第二次 `generateCalendarData` 的返回值没有接**（`issue_calendar_view.store.ts:205`）：该函数就地改传入的对象，不丢数据。
- **按负责人名排序时访客读不到成员目录**：访客可以列工作区成员（`access/domain/rules.go:57`），不成立。

## 7. 复核

复核者没有看过审查过程。三条“重要”逐条核，六条“一般”核了全部（S20-08、S20-09 只读未跑），“轻微”照准则不核。

**怎么核的**

- 读：`root.store.ts`、`issue.store.ts`、`issue-verification.ts`、`issue-write-confirm.ts`、`issue-writes.ts`、`helpers/issue-list-binding.ts`、`helpers/issue-list-read.ts`、`helpers/base-issues.store.ts`、`issue-details/` 下的 `resource.ts`、`resources.ts`、`issue.store.ts`、`comment.store.ts`、`sub_issues.store.ts`、`link.store.ts`、`reaction.store.ts`、`subscription.store.ts`、`activity.store.ts` 全文；切片之外读了 `core/lib/reconciled.ts`、`paged-groups.ts`、`paged-groups.evidence.ts`、`issue-membership.ts`，界面一侧的读取入口与加载门（下表各条引的位置），后端的 `delete_issue.sql`，以及 P10b、P11、P12 的 spec 与 P12 的 review。
- 跑：用真实的 `RootStore` 加测试里的 `FakeNerve` 重写了探针（不是拿审查者的来跑），五个文件放在仓库之外的会话临时目录，在 `web/apps/web` 下以 `pnpm exec vitest run --dir <临时目录>` 运行；另跑了已有的 `core/store/issue/helpers/base-issues.store.test.ts` 里两条钉着现状的用例（`staleReloadReplacesOnlyTargetFirstPage`、`a verification from a lost permission identity does not keep the list loading`），通过。准则第 2 节对前端只写了“跑单个已有的测试文件、不新增文件”；这些探针在工作区之外，照实记在这里。跑完 `git status` 只有各切片的记录。
- 基准：同一个临时目录里用 vitest 直接调 `decodePage`、`confirmGroups`（项目自己的代码），本机 Apple M5 Max、Node 24.15。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S20-01 | 成立 | 重要 | 跑（store）+ 读（界面与裁定） | 探针：可见的两页列表（`a b c d`），用 `issueDetail.fetchIssue` 打开 `c`。共 11 个请求，`GET /issues/c` 两次，末尾一次 `GET /projects/A/issues`；从子项读回到整表答回，`getIssueLoader()` 一直是 `"init-loader"`，答回后列表只剩 `a b`（被点开的 `c` 自己也不在列表里了）。接着 `createComment`：POST 之后又是 `GET /issues/c` 与 `GET /projects/A/issues`，同样一轮。同项目里不在这张列表里的工作项被核验也一样（`issue-verification.ts:56-58` 的 `belongs`）。列表不可见时只标 stale、不整表读，所以代价落在 peek 与行内展开上，不在详情整页上。界面一侧读到的都属实：`issue-layout-HOC.tsx:52-62` 用骨架替换整个布局；`useIssueListRefresh` 在这道门之外（`list/base-list-root.tsx:94-99`），所以列表一直算可见、整表重读必然发生；`issue-layouts/` 下没有恢复滚动位置的代码；`issue-detail/root.tsx:92-103` 在回读期间把正文换成“加载中”。裁定要说准一点：规则在 P10b spec §2.6（`P10b-web-list-data.md:187`、`:191`），每次读子项回读父项也是写明的（`:177` 的 R31）；P12 当时已经知道它会卸载列表并决定保留（`P12-web-list-pages.md:143` D22、`:145` D23，`reviews/P12-web-list-pages-review.md:255`、`:265`）。所以“卸载”是知情保留的，不是没人裁定过；没有裁定过的是已翻的页被丢、滚动位置、被点开的那一行从列表里消失，以及评论、表情、链接、订阅在 peek 里各触发一轮（在 `docs/v0` 里 grep 不到）。级别不动：这是最常走的路径，三处补偿（D22 的焦点、D23 的展开、P12 review `:141` 的自动滚动重注册）已经是维护的代价。与 S22-02、S23-02 同一根因，请主控归并；改它要动 P10b §2.6 的字面，需负责人裁定。 |
| S20-02 | 成立 | 重要 | 跑（store）+ 读（界面与裁定） | 探针一：`fetchIssue` 打开父项 P（动态、评论、链接、表情、关联、子项都读到），`deleteSubIssue` 删子项 S。之后只有 `DELETE /issues/S`、`GET /issues/P`、`GET /issues/P/sub-issues` 三个请求，P 的动态、评论、链接、表情、关联全是 `undefined`，各自的错误也是空。探针二：打开 X，删同项目的 Y，只有一个 DELETE，X 的五种资源全空。往上找过挡，没有：详情页的读取键只有 slug、编号与权限 identity，且 `revalidateOnMount: false`、只在本次访问开始时 `mutate()` 一次（`app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout.tsx:66-81`）；peek 的键同样只带 identity（`peek-overview/use-peek-issue-read.ts:32-37`）；正文重挂时没有组件自己读动态或评论；`issue-activity/activity-comment-root.tsx:63` 在值空且无错时画 loader，没有重试；e2e 里没有“在父项详情里删子项”的故事。P11 spec §2.3（`P11-web-detail-data.md:60`）只定了“成功删除使相关读取失效、失效值立即不可见”，权限那一支靠键里的 identity 重读，删除没有对应物，不是有意的。第二支在 store 一层属实（探针三：评论的 POST 在外时 Y 的删除被确认，POST 回 201，`createComment` 以 `SessionChangedError` 拒绝，`onConfirmed` 没有调，`comment.store.ts:109-111`），但“再发一次就是两条”说重了：评论框发出时已记 `unknown`（`components/comments/use-comment-input.ts:35`），`SessionChangedError` 不清它（`comment-create.tsx:150-156`），提交被禁用（`:208`），界面出“结果未知、先核对”（`input-feedback.tsx:41-52`），核对会重读评论并把那一条显示出来，之后还要再点一次“允许重发”。链接、表情、标题、草稿没有这层挡。这一支要两个写在一次往返之内重叠，少见；级别由第一支定。同一根因还有两个更窄的时序，探针都出得来，不另立编号：删除确认时另一个绑定的首读在外，它的值永远是 `undefined`、没有错误也没有人重发；删除确认时某个工作项的权威回读在外，它一直待核验（`getIssueById` 为空、无错误），要等一次带回它的列表读才恢复。 |
| S20-03 | 成立 | 重要（把握中） | 跑（基准）+ 读 | 机制读到的都属实：`helpers/base-issues.store.ts:36-48` 的 `bindings` 与 `root.store.ts:252-255` 的 `lists` 只增；`issue-write-confirm.ts:167-172` 对每个覆盖的绑定确认；`helpers/issue-list-binding.ts:231-266` 每次标 stale 整值 `structuredClone`；`root.store.ts:332-336` 不看 `covers`。基准重做，数与审查者的一致（见下表），证据里的行对象数一个不差。三点修正。一，贵的只是确认过至少一次的绑定：没确认过的整值拷贝只有 0.03–0.3 ms，所以“每次打开 peek、每读到别人改过的工作项再各付一遍”只对确认过的绑定成立；反过来，整读之后的第一次确认是稳态的约 1.7 倍。二，审查者漏了一条裁定：P10b spec §2.6（`P10b-web-list-data.md:147`）明写“门面保留曾取过的绑定……全部已取副本继续确认”，“只增不删”是有意的设计，不是疏漏。可以报的理由是它的代价没有被评估过，而且保留下来的值回到页面时并不显示（`issue-list-binding.ts:127` 任何整表读都设 `"init-loader"`，探针里已有值的重读期间 `getIssueLoader()` 是 `"init-loader"`）；改它需负责人裁定。三，“几百毫秒”只对泳道成立：稀疏的泳道 8×5×3（120 行）在本机也要 8.7–15 ms 一份，换过五到十次筛选的泳道看板一次拖动是 0.1–0.3 秒（普通机器更慢）且只增不减；普通看板与列表 10–30 份是 10–150 ms。单个绑定的代价就是 S18-01（那边复核定为“一般”），这里多出来的是不设上限的乘数，所以这一条定“重要”说得过去，但把握只能是中。两条同一根因的两半，请主控归并。 |
| S20-04 | 成立 | 一般 | 跑 + 读 | 探针：按状态分组的列表先读到 x 在 A 组，再整表读一次，答案里 x 在 B 组且版本更新；读完之后 A、B 两组 `stale` 都是 `true`，计数与行已是新值。触发面比“membership 变了”宽：`issue-write-fields.ts:95-115` 的 `membershipFields` 含 `name`、`sort_order` 与三个计数，别人改过任何一个都算。第二轮答案版本相同，不再标，自己收敛。只多请求，不出错，级别合适。 |
| S20-05 | 成立 | 一般 | 跑 + 读 | 探针：四个组的看板删一个没有子项的工作项，四个组全部 `stale`，`refreshStale` 发四个各带 `group_key` 的请求。总数那一半由已有用例钉着（`helpers/base-issues.store.test.ts:141-153`，本次跑过）。两点补充：总数对不上只在重读带回了本地不知道的变化时出现（未知后代被连带删除、别人的改动），删没有子项的工作项时各组读回来的数与本地已减的一致；建议里“`sub_issues_count` 为 0 就不标 stale”要小心，那个计数本身可能是过期的（与 S20-06 同一类问题）。 |
| S20-06 | 成立 | 一般 | 跑 + 读 | 探针：列表读到 P 与 C（`parent_id` 为 P），删 P 得 204 之后 `held("C")` 是 `null`；随后全新的列表读带回 C（`parent_id` 为空、版本更新、服务器 `total` 为 1），`getIssueById("C")` 仍是 `undefined`，行被摘掉，`total` 成了 0。后端确实连带删子树（`server/internal/modules/issue/adapter/postgres/queries/delete_issue.sql:6-11`），给已知后代立墓碑的前提成立，错只在本地的 `parent_id` 过期时。要“别人把 C 移出 P”与“本人删 P”之间本标签页没有再读到 C；打开 P 的详情整页不会更新 C（子项的答案里已经没有它，列表不可见所以不重读）。条件少见、机制确定，级别合适。 |
| S20-07 | 成立 | 一般 | 跑 + 读 | 探针：`a b c d`、游标 `n2`；整表重读在外时 `fetchNext`（请求带 `cursor=n2`）；整表先答、续页后答，结果是 `a b e f`、`nextCursor` 为空、`total` 6。今天够得着的入口比审查者写的还窄：优先工作项一栏每页 30（`cycle/priority-issues.store.ts:27`），要先读过两页（多于 60 个紧急或高），回到页面后在一次往返之内滚到末尾的哨兵（`components/cycles/active-cycle/priority-issues.tsx:71`、`:112-117`）。级别不动；它是照 S20-01 的建议去掉骨架之前必须先修的一条。 |
| S20-08 | 成立 | 一般 | 读（数过） | 按 `EIssuesStoreType` 分支、加一种列表必须动的文件数到八个：`hooks/store/use-issues.ts`、`hooks/use-issues-actions.tsx`、`hooks/store/use-page-issue-filters.ts`、`hooks/use-group-dragndrop.ts`、`hooks/use-issue-layout-store.ts`、`hooks/use-issue-list-mount.ts`、`components/issues/issue-layouts/empty-states/index.tsx`、`components/issues/use-page-display.ts`，加新子类与 `root.store.ts` 是十处，与“约十处”相符。`satisfies never` 只在 `use-issues.ts:128` 与 `use-issues-actions.tsx:99`。归档与个人的筛选 store 把名字归一之后 diff 是 93 行（两边合计，文件各约 200 行），约四分之三相同，“八成五”略高，不影响结论。 |
| S20-09 | 成立 | 一般 | 读 | `issue-changes.test.ts:493-542` 确实逐一断言 `readSerial` 等于 7、8、9、10；`issue-details/comment.store.test.ts:24` 确实桩掉了被测 store 的 `refreshAfterChange`；以评审编号开头的用例名本片有 13 处。“缺的”一项核了 S20-02 那条：store 与组件的测试里没有一条在删除之后断言别的工作项的详情资源。其余几条时序没有逐一去找。 |
| S20-10 | 未核 | 轻微 | — | 照准则，“轻微”不核。 |

S20-03 的基准（“稳态”是第一次之后每次确认一个不同的工作项，取 15 次的中位数）：

| 形状（组 × 泳道 × 每格行数） | 行数 | 计数个数 | 证据里的行对象 | 整读后第一次确认 | 稳态每次确认 | 确认过的整值拷贝 | 没确认过的整值拷贝 |
|---|---|---|---|---|---|---|---|
| 列表 5 组 × 20 | 100 | 6 | 800 | 1.6 ms | 0.6 ms | 0.25 ms | 0.03 ms |
| 看板 8 组 × 30 | 240 | 9 | 2640 | 2.7–3.6 ms | 1.5–1.6 ms | 0.75 ms | 0.07 ms |
| 看板 8 组 × 100 | 800 | 9 | 8800 | 7.8–8.2 ms | 4.5 ms | 2.2 ms | 0.19 ms |
| 泳道 8×5 × 3 | 120 | 54 | 6960 | 15 ms | 8.7 ms | 4.2 ms | 0.10 ms |
| 泳道 8×5 × 10 | 400 | 54 | 23200 | 28–30 ms | 16–17 ms | 8.1–8.5 ms | 0.17 ms |
| 泳道 8×5 × 25 | 1000 | 54 | 58000 | 57–60 ms | 34 ms | 17 ms | 0.29 ms |

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”。S20-02 之下写的两个更窄的时序与它同一根因（删除水位作废了在外的读，而没有人重发），并在那一条里，不另立编号。
