# S21 前端：其余 store

## 1. 范围与读法

被审的树：`6aa1afaa`。清单 `.superpowers/sdd/final-reviews-1224/slices/S21.txt`：源码 63 个文件、8506 行，测试 74 个文件、15026 行。路径都在 `web/apps/web/core/store/` 之下（不含 `issue/`，那是 S20）。

- **源码：63 个文件全读**（asset 18、favorites 5、member 6、notification 3、planning 7、project 4、user 5、views 4、workspace 3，以及 `root.store.ts`、`state.store.ts`、`label.store.ts`、`command-palette.store.ts`、`power-k.store.ts`、`router.store.ts`、`theme.store.ts`、`instance.store.ts`、`recent-visits/recent-visit.store.ts`）。
- **跟出切片读的**（只为看清数据流，发现记在本片的代码上或放进跨片提示）：`core/lib/reconciled.ts`、`one-at-a-time.ts`、`project-copies.ts`、`place-between.ts`、`store-context.tsx`、`use-session-swr.ts`、`wrappers/store-wrapper.tsx`、`asset-upload.ts`；`core/hooks/use-profile-image.ts`、`use-current-user-fetch.ts`、`use-workspace-members-fetch.ts`、`use-workspaces-fetch.ts`、`use-project-read.ts`；`core/components/assets/profile-image.tsx`、`web-hooks/use-route-webhook.ts`、`project/member-list.tsx`；`packages/constants/src/swr.ts`；`node_modules/swr/dist/index/index.mjs`（挂载重取与去重的三段）；`api/dist/openapi.yaml` 的 `MemberUser`、`Profile`、`WorkspaceRole`；服务端 `asset/app/read.go:88`（签名地址按小时取整）、`workspace/domain/errors.go:22`。
- **测试**：全读或读了大半的 19 个文件、约 3900 行（26%）：夹具 `fake-root.ts`、`fake-queue.ts`、`fake-project-lists.ts`、`asset/fake-assets.ts`、`project/fake-projects.ts`（前 146 行）；`user/profile.store.test.ts`、`workspace/write-lifetime.test.ts`、`asset/profile-images.test.ts`、`asset/content-reads.test.ts`、`asset/upload-session.test.ts`（前 160 行）、`asset/upload-session.races.test.ts`、`project/project.store.visibility.test.ts`（前 125 行）、`project/project.store.changes.test.ts`（约 230 行）、`planning/cycle.store.changes.test.ts`（60–175 行）、`notification/notification.store.changes.test.ts`、`favorites/favorite-changes.test.ts`、`state.store.test.ts`、`root.store.test.ts`（前 200 行）、`workspace/webhooks.store.test.ts`（夹具段）。另有 21 个文件只看了用例标题（`project/project.store.test.ts`、`user/index.test.ts`、`member/project/project-member.store.test.ts`、`answered-at-of.test.ts`，asset 其余 7 个，notification 其余 2 个，favorites 其余 3 个，views 的 5 个）；其余 34 个夹具与测试文件只看了文件名与行数。没到准则说的三分之一，照实写在这里。
- **静态扫描**：`findings.tsv` 里本片 6 条（`project.store.ts` 超 400 行；`attachment-resource.ts:15`、`member/utils.ts:100` 六个参数；`paged-content.ts:117`、`upload-session.ts:160,178` 三处非空断言），`clones.txt` 里只有夹具 `project/fake-projects.ts:74` 与三份 e2e 夹具的 23 行相同。非空断言三处都核过有前置条件挡着（见第 6 节）。
- **跑过的**（都是已有的单个测试文件，在 `web/apps/web` 下 `pnpm exec vitest run`）：`core/store/asset/profile-images.test.ts` 14 通过；`core/store/user/profile.store.test.ts` 3 通过；`core/store/project/project.store.visibility.test.ts` 49 通过。没有新增文件、没有在浏览器里实测。

## 2. 结论

这一片的总体质量高：除了 `ProfileStore` 一处，接上新接口的 store 都用同一份 `Reconciled` 与 `oneAtATime`，按工作区或项目的 id 存、经自己的 `RootStore` 找兄弟；测试几乎都是真 store 对假的 HTTP 边界，测的是行为。没有发现阻塞或重要级别的缺陷。最要紧的三件事：一是 `ProfileStore.data` 是唯一没有经 `Reconciled` 的会话值，迟到的取数能盖掉已确认的修改（S21-01）；二是资料图片的“读取证明”在每一次宿主读取开始时都被撤下，而每个新挂载的图片又各自触发一次宿主读取，带头像的实例上会表现为头像成片闪回占位、宿主接口被反复读（S21-02，没有在浏览器里实测）；三是 `project.store.ts` 把目录、详情、来源判定、成员写、侧栏排序放在一个 619 行的类里，六种写法各走各的确认路径（S21-03）。在这一片上继续迭代是放心的，但项目 store 与 asset store 的改动成本明显高于其余 store，改之前要先读懂它们的时序测试。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S21-01 | 一般 | 并发 | 中 | `ProfileStore.data` 不经 `Reconciled`，迟到的资料取数会盖掉 nerve 已确认的修改（界面语言退回旧值） |
| S21-02 | 一般 | 缺陷 | 中 | 任何一次宿主读取开始都撤下同组全部已证明图片的地址，而每个新挂载的图片又触发一次宿主读取：头像成片闪回占位、宿主接口反复读 |
| S21-03 | 一般 | SOLID | 高 | `project.store.ts` 一个类担三种职责、六种写法各走各的确认路径；“目录缺席否定旧详情”的来源判定只此一份 |
| S21-04 | 一般 | 架构 | 高 | 各 store 的重复样板：迭代与模块两对孪生文件、五份“取最后回答的一份”、三份游标日志两种做法、28 个转发方法 |
| S21-05 | 一般 | 架构 | 中 | asset store 的偶然复杂度：五份手写的代际守卫、`PagedContent` 两套后端、按 kind 的 if 链以放行收尾、权限规则用魔数内嵌 |
| S21-06 | 轻微 | 清理 | 高 | 死成员、没人读的 `localStorage` 写入、Plane 留下的 TODO 与误导的注释等清理项 |
| S21-07 | 一般 | 测试 | 高 | 七个测试文件 112 处直接断言 store 的内部容器；死成员有测试而两条关键时序没有 |

### S21-01 `ProfileStore.data` 不经 `Reconciled`，迟到的资料取数会盖掉已确认的修改

- **位置**：`web/apps/web/core/store/user/profile.store.ts:27,54-60,69-76`；触发它的读取 `core/store/user/index.ts:117-125`；读它的页面状态 `core/lib/wrappers/store-wrapper.tsx:70-72`。
- **现状与证据**：`fetchUserProfile` 取到就直接 `this.data = profile`（:54-60），`updateUserProfile` 在队列里发、应答后也直接赋值（:69-76）。没有“只有最新的取数写入”，也没有“取数在外时确认的修改重放到它的回答上”。同一个文件夹里的 `UserStore.account` 是 `Reconciled<User>`（`index.ts:61,121,136`），其余按键的值也都是；v0 设计 §7.7“取数和修改的应答对齐”写的是“store 保存的每个值都有这样的性质”。`fetchCurrentUser` 每次都连带取一次资料（`index.ts:122`），而它不只在登录时跑：`useCurrentUserFetch` 的每次挂载都会取（`packages/constants/src/swr.ts:11` 的 `revalidateOnMount: true`），调用者自己的头像每挂载一个新的也会取（`core/hooks/use-profile-image.ts:54`，见 S21-02）。
- **触发条件与后果**：① `GET /me/profile` 在途，nerve 已读到旧值（`language: "en"`）；② 用户在设置里改语言，`PATCH /me/profile` 应答先到，`data.language = "zh-CN"`，`StoreWrapper` 把界面切成中文；③ ①的应答后到，`data` 被整份换回旧值，`store-wrapper.tsx:71` 把界面切回英文，主题选择器显示的也是旧值。nerve 存的是新值，页面显示旧值，直到下一次资料取数或刷新。条件是一个取数与一个修改的应答交叉，窗口是一次请求的往返，少见；但这类交叉正是 `Reconciled` 要挡的，其余 store 都挡住了。`profile.store.test.ts` 的三条用例只测队列，没有取数与修改交错的用例。
- **建议**：把 `data` 换成 `Reconciled<Profile>`：`fetchUserProfile` 走 `fetch`，`updateUserProfile` 应答后 `receive`（与 `UserStore.updateCurrentUser` 同一写法，`index.ts:136`）；补一条“取数在外时确认的修改不被它的回答盖掉”的用例。工作量 小。
- **裁定核对**：查了 `docs/v0/v0-design.md` §7.7、`docs/v0/M2-auth/plans/codex-fixes.md`（:105、:1955、:2873 只裁定了修改经队列发出）、M5 P6 的 `specs/P6-image-lifecycle.md:102`（只说 `UserStore.data` 改为 `Reconciled<User>` 的投影）。没有把 `ProfileStore` 排除在 §7.7 之外的裁定。

### S21-02 任何一次宿主读取开始都撤下同组全部已证明图片的地址，而每个新挂载的图片又触发一次宿主读取

- **位置**：`web/apps/web/core/store/asset/profile-images.ts:31-39,145-174,175-184,185-196`。hook 与组件一侧（S19、S27 的文件，这里只作证据）：`core/hooks/use-profile-image.ts:54-59`、`core/components/assets/profile-image.tsx:14-22,44-54`。
- **现状与证据**：
  1. `ProfileImages.observe` 包住四种宿主读取（`fetchCurrentUser`、`fetchWorkspaces`、`fetchProject`、`fetchWorkspaceMembers`）。读取一开始，它对这一组里**所有**在场的条目调 `begin`（:171-172），`begin` 无条件 `entry.proof = false`（:181）。
  2. `ProfileImageLease.url` 要 `entry.proof` 为真才给地址（:31-39）。于是读取在途的这段时间，同组的图片全部没有地址；`ProfileImage`、`ProfileAvatar` 在没有地址时卸掉 `<img>`、露出占位或姓名缩写（`profile-image.tsx:14-22,44-54`）。读取答到，`finish` 才把 `proof` 置回（:192）。一个工作区的全部成员头像共用一个条目（`image-source.ts:29-36`，条目键是组加工作区 id），所以是整片一起没。
  3. 每个图片组件自己挂着宿主的 SWR hook（`use-profile-image.ts:54-59`，有地址的图片 `wanted` 为真，键不为空）。应用的 SWR 配置是 `revalidateOnMount: true`、`revalidateIfStale: true`（`packages/constants/src/swr.ts:7-13`）；SWR 2.4.2 在每个 hook 挂载或换键时都重取，只在上一次请求完成后的 `dedupingInterval`（默认 2 秒）之内合并（`node_modules/swr/dist/index/index.mjs:315-330,415,577-589`）。所以距上一次读取完成超过 2 秒之后，**每挂载一批新的图片就发一次宿主读取**：成员头像是 `GET /workspaces/{slug}/members`，调用者自己的头像（`image-source.ts:23-27` 把自己的成员头像并进 `self` 组）是 `GET /me` 加 `GET /me/profile`。页面自己的宿主 hook 挂载也一样触发。
  4. 读取失败时 `finish` 把同组全部条目记成 `error`、`proof = false`（:188-194），不分这次读取是图片发起的还是别的页面发起的；之后只有显式重试或下一次成功的宿主读取能恢复，而 SWR 在键有错误且已有挂载者时不再因新挂载重取（`index.mjs:320`）。
- **触发条件与后果**：实例里有人上传了头像、工作区图标或项目封面（没有图片的账户 `canRead` 为假，不触发）。在工作项列表上打开一个浮出的工作项、展开成员下拉框、滚动出新的一批行，只要其中有带头像的成员、且距上次成员读取完成超过 2 秒：发一次成员列表读取，页面上该工作区的全部成员头像在这次往返里退回姓名缩写再回来；调用者自己的头像同理，并且每次多一对 `/me`、`/me/profile`。成员列表读取恰好失败一次（5xx、断网）时，全部成员头像停在占位，直到有人点重试或下一次读取成功。没有在浏览器里实测，以上是从代码与 SWR 的源码推出来的；`profile-images.test.ts` 与 `core/hooks/profile-image-owner-reads.test.tsx` 的用例都只覆盖“还没有证明的图片等读取”，没有“已证明的图片在别人发起的下一次读取期间”这一格。
- **建议**：`begin` 只对还没有证明的条目清 `proof`；已有证明的条目保留到 `finish`，成功就换版本，失败时只有这次读取是它自己要的（`requested` 或 `!attempted`）才记错误。这样到期、图片加载失败、显式重试三条既定路径不变。另请 S19 看图片组件各自挂宿主 SWR hook 这件事（见跨片提示）。工作量 中（要补两格时序测试，并重跑 M5 P6 的变异）。
- **裁定核对**：`docs/v0/M5-files/reviews/P6-directory-read-decision.md:61`（负责人批准的方案 A 之下的局部决定）写了“短暂重新授权期间允许安全占位”，`specs/P6-image-lifecycle.md` PC3 写了“新视图须有当前有效的读取完成”“同宿主较新的读取取代旧完成”“页面挂载仍读取”。所以“新挂载的图片在自己的证明到来之前是占位”是裁定过的，不当缺陷报。这里报的是裁定没有说到的一格：已经有证明、正在显示的图片，被别的挂载引发的读取撤下；以及由此把“每个新头像一次占位”放大成“每批新头像，全组一次占位加一次宿主读取”。`specs/P6-image-lifecycle.md:98` 的“不能导致每头像一次目录请求”现在只靠 2 秒的去重窗口守着。

### S21-03 `project.store.ts` 一个类担三种职责、六种写法各走各的确认路径

- **位置**：`web/apps/web/core/store/project/project.store.ts`（619 行；扫描 `max-lines`）。来源判定 :103-114,218-242,447-549；六种写 :298-303、:437-445 与 :579-597、:337-379、:385-392、:330-334、:400-413 与 :420-434；页面投影 :184-199；成员 store 借用 :556-577（`member/project/project-member.store.ts:158-207`）。
- **现状与证据**：这个类同时是 ① 三份数据的持有者（两份目录、一份详情，`ReconciledByKey` ×3）；② 一套手写的来源判定（`directoryWorkspaces`、`latestPresence`、`captureFacts`、`afterFacts`、`untilFact`、`inDirectory`、`notePresence`、`newest`，约 200 行），决定“哪一份回答算数、目录缺席能不能否定旧详情”；③ 业务写（创建、改、开关、归档、恢复、加入、离开、删除、侧栏排序）与项目页的筛选排序投影（`filteredProjectIds` 读筛选 store）。写有六种确认形状：`createProject` 只对未归档目录做 `inDirectory(prepended)`，不写详情、不记 presence；`send` 走 `changeProject`（`withCurrentProject` + `afterFacts` 判空 + 目录 + `details.receive` + `notePresence`）；归档、恢复、加入是 `changeProject` 加两份目录；`leaveProject` 是 `withCurrentProject` 加 `forget`；`deleteProject` 是裸的 `forget`；排序是 `withCurrentProject` 加 `confirmProject`。`fetchDirectory`（:465-494）靠“`source.fetch` 同步登记了 `changesDuringFetch` 之后立刻 `source.confirm` 一个只在重放时生效的函数”把后处理挂进取数的重放，这个技巧只有注释两行说明。另外 `currentLists`（:155-158）、`unarchivedProjectIdsOf`、`knownProjectIds` 不是 `computed`，每个读者各算一遍；`visibleDirectory` 对目录的每一行调一次 `getProjectById`，后者再扫调用者全部工作区的两份目录。
- **代价**：下一次给项目加一种写（转移负责人、复制、改可见性），要在六种确认形状里选对一种；选成 `createProject` 那种，旧答就能盖过之后的目录事实，这正是 M4 收尾 R06 修过的那一类（决策记录列了 12 轮红转绿）。下一次有人要改“哪一份算数”，要同时读懂五个私有方法和 `Reconciled` 的重放时序。来源判定只此一份：形状相同的 `cycle.store.ts:154-163`、`module.store.ts:161-170`、`view.store.ts:137-146`、`workspace/webhooks.store.ts:105-114` 没有它，旧详情在更新的目录不再列出之后仍被给出（那几处没有权限后果，只是陈旧，不单独报）。
- **建议**：把 ② 提成同目录下一个不依赖业务的类（例如 `project-facts.ts`：三份 `ReconciledByKey` 与 `latestPresence` 归它，对外只有 `newest(id)`、`readDirectory`、`readDetail`、`confirmFull(project)`、`confirmPartial(ref, change)`、`forget(ref)`、`whileCurrent(id, send, confirm)`），`ProjectStore` 只剩取数、九个写各一两行、与投影；六种确认收成“整份回答”“部分修改”“不再给出”三种。HTTP 边界上的测试不用改，正好作回归。顺手把 `currentLists` 做成 `computed`。工作量 中。
- **裁定核对**：`docs/v0/M4-issue-core/reviews/closeout-permission-decision.md` §4、§6（方案 A：由 `ProjectStore` 统一裁定完整目录的缺席；`withCurrentProject` 在事实变化后不确认旧答；归档与恢复时可能暂时隐藏是预期代价）、`docs/v0/M5-files/M5-design.md` §9 PC1。行为都有裁定，这里不动行为，只报职责与写法的分散。

### S21-04 各 store 的重复样板

- **位置**（同一根因，列全）：
  - 迭代与模块两对孪生：`planning/cycle.store.ts:79-117,147-173` 对 `planning/module.store.ts:82-117,154-180`；`planning/cycle-changes.ts:46-73,159-186` 对 `planning/module-changes.ts:51-82,196-241`（`newRow`、`written`、`landed`、`moved`、`inTurn`、“已删除的保持删除”）。
  - “几份副本取最后回答的一份”五份：`project/project.store.ts:218-242`、`planning/cycle.store.ts:154-173`、`planning/module.store.ts:161-180`、`views/view.store.ts:137-167`、`workspace/webhooks.store.ts:105-114`（状态与标签已经共用 `core/lib/project-copies.ts`）。
  - 游标分页的日志三份、两种做法：`user/api-call.store.ts:77-85` 与 `workspace/webhooks.store.ts:204-212` 经 `olderPages` 队列，`notification/notification.store.ts:104-113` 不经队列（同一游标连发两次会多发一个请求，结果不错）。
  - “在途计数”与“按键取队列”各两份：`views/view-changes.ts:122-148`、`favorites/favorite-changes.ts:183-212`。
  - store 拆成“读”与“changes”之后的转发方法 28 个：`cycle.store.ts:140-145`、`module.store.ts:144-152`、`view.store.ts:131-134`、`favorite.store.ts:106-114`、`notification.store.ts:132-134`。
  - `type WorkspaceRef = Pick<Workspace, "id" | "slug">` 定义了 7 次（`project.store.ts:34`、`state.store.ts:26`、`label.store.ts:23`、`view.store.ts:23`、`notification-changes.ts:28`、`favorite-changes.ts:23`、`recent-visit.store.ts:16`），另有四处内联。
- **现状与证据**：孪生文件只差标识符与两处真实差别（迭代有 `progress.status` 与 `transfer`，模块有成员与链接）；已经长出一处不对称：`cycle-changes.ts:176` 的 `moved` 写 `answered`（连带进度的状态），`module-changes.ts:237` 的写 `reread`。静态扫描没有报（标识符改了名）。
- **代价**：下一次给迭代与模块都加一种写（复制、排序）或修一处调和的错，要改两处、测两处；给“副本选最新”加一条规则（例如 S21-03 说的目录缺席）要改五处。转发方法每加一个写要多写一行、漏了由类型检查报红，代价小。
- **建议**：分三步，各自独立：① 把两种 `olderPage` 收成 `reconciled.ts` 旁的一个函数（给 `ReconciledByKey`、键、读法），三处共用并统一经队列；② 把“两份列表加自己的读”提成一个泛型的小类（行类型、实体类型、`projectOf`），迭代与模块、视图各实例化一次，孪生的 `written`、`landed`、`moved` 随之只剩一份；③ `WorkspaceRef` 放到 `core/lib` 或 `@nerve/types` 一处。转发方法不必动。工作量 ①③ 小，② 中。
- **裁定核对**：v0 设计 §7.7 末尾要求“之后的 M 用 `reconciled.ts`，不另写一份；形状不同就扩展这份实现，不复制它”——各 store 确实都用它，重复的是它之上的一层。M6 的 P5a、P6a spec 没有要求迭代与模块分开写。没有相关裁定。

### S21-05 asset store 的偶然复杂度

- **位置**：`web/apps/web/core/store/asset/`（18 个文件、1959 行）。代际守卫五份：`upload-session.ts:127-195`（`revision`、`alive`，十处检查）、`paged-content.ts:60-103`（`request`、`current`）、`comment-preparations.ts:54-91`、`content-read-entry.ts:72-115`（`version`）、`content-deletion.ts:33-69`（按 id 的 `pending`）。两套后端：`paged-content.ts:11-12,25-27,35,85-86,107-108,113-119`。按 kind 的 if 链：`image-source.ts:23-45,53-63,64-90,91-99`、`image-owner-read.ts:9-14`、`content-target.ts:5-17`、`content-view.ts:54-79`。魔数：`upload-policy.ts:34,35,40`、`content-view.ts:78,93`、`image-source.ts:59`。
- **现状与证据**：这 2000 行里大部分复杂度是规格要的，并且逐条有测试钉着：三步上传与“结果不明先确认”、签名地址到期、视图退役后迟到的应答一律作废（`upload-session.races.test.ts`、`content-reads.test.ts`）。偶然的部分是四件：① 每个资源类各自手写一遍“请求序号 + `AbortController` + `current()` 闭包 + try/catch/finally 里改 `loading`、`error`”，五份写法略有不同；② `PagedContent` 对工作项与评论走 issue 的 `DetailResource`、对草稿走 `Reconciled`，五个方法里各有一个 `this.detail ? … : …`；③ 图片来源与内容宿主的种类靠 if 链分流，链尾是没写出名字的那一种，其中 `ImageSource.allowed` 的链尾是 `return true`（:62，工作区图标），TypeScript 不会在加一种来源而漏改时报红；④ 谁能写附件、谁能传图标的规则直接写在 `ContentView.canWrite`、`canRemoveAttachment`、`profileUploadPolicy`、`ImageSource.allowed` 里，角色用 `15`、`20` 字面量，而 `core/store/user/permissions.store.ts` 用的是 `EUserPermissions`、`EUserWorkspaceRoles`。
- **代价**：下一次加一种内容资源（例如已发布评论的另一种文件列表）要再抄一份 40–60 行的守卫，漏一处 `if (!current()) return` 就是迟到的应答写进新视图；加一种图片来源要改四个文件里约十处 if 链，漏了 `allowed` 得到的是“放行”；改一条附件权限要同时改 asset store、`UserPermissionStore` 与服务端三处，前两处之间没有测试互相对照。
- **建议**：都小：① 魔数换成已有的枚举；② if 链改成 `switch` 加 `default: source satisfies never`（或等价的穷尽检查），让漏改编不过；③ 抽一个十来行的 `latest()`（给出 `signal` 与 `current()`，下一次调用自动作废上一次），先用在 `PagedContent`、`CommentPreparations` 两处，`UploadSession` 与 `ContentReadEntry` 的时序测试多，留着不动；④ `PagedContent` 的两套后端先不动，只把分支收进两个私有方法。工作量 ①② 小，③ 中。
- **裁定核对**：`docs/v0/M5-files/M5-design.md` §9（复用 `IssueRootStore` 的权限失效入口、不另造权限缓存；PC1、PC2、PC3）、`specs/P6-image-lifecycle.md:63,98`（`UploadSession` 的阶段与恢复；“精确内部 lease API 由实施者选择”）、`specs/P7b-content-lifecycle.md:51,57,67`。asset 依赖 issue 的权限代次、上传的恢复次序、删除按 id 串行都是裁定过的，这里不报；报的四件裁定没有涉及。

### S21-06 清理项（合并）

- **位置与现状**（逐项核过没有读者或没有效果）：
  - 没有读者的成员：`router.store.ts:76-94` 的 `cycleId`、`viewId`、`globalViewId`；`state.store.ts:35,74,82,93,102-104` 的 `projectStates` 与只为它留着的 `router`（唯一的读者是测试 `state.store.test.ts:61`）；`user/permissions.store.ts:32,92,115-119` 的第五个参数 `onPermissionAllowed`（72 处调用没有一处传）与 :19、:110-112 的 `ETempUserRole`、字符串角色的 `parseInt`（接口的角色是整数枚举）。
  - 只写不读的 `localStorage`：`theme.store.ts:103,116,125` 的 `extended_project_sidebar_collapsed`、`profile_sidebar_collapsed`、`issue_detail_sidebar_collapsed`（全仓只有这三行提到这三个键；`app_sidebar_collapsed` 有读者，`store-wrapper.tsx:46`）。
  - Plane 留下的 TODO：`project/project_filter.store.ts:98`、`user/permissions.store.ts:19`。
  - `project/project_filter.store.ts:99-107`：`currentWorkspaceAppliedDisplayFilters` 对可能还没初始化的 `displayFilters[workspaceId]` 直接 `Object.keys`，同文件的 `currentWorkspaceDisplayFilters` 却容忍 `undefined`；现在靠构造函数里的 `reaction` 先于渲染跑才不抛，把握低，加一个 `?? {}` 即可。
  - `member/workspace/workspace-member-filters.store.ts:30`：成员页的筛选是会话里唯一一份，不分工作区（项目成员、迭代、模块的筛选都按 id 存）；在 A 工作区选的角色筛选带到 B。
  - `power-k.store.ts:9-11`：本片唯一从 `@/components/` 导入的 store（命令注册表的类放在组件目录下）。
  - `member/utils.ts:17-24`（`parseOrderKey` 的缺省分支到不了，`sortMembers:108` 先返回了）、:53,:57（注释说“排在最后”，升序时 `new Date(0)` 排在最前）。
  - `root.store.ts:1`：一行 `import type` 写在版权头之上。
  - 该是私有的公开字段：`workspace-member.store.ts:99-103`、`user/index.ts:71-72`、`user/profile.store.ts:32`、`instance.store.ts:24`、`workspace/index.ts:63`；`permissions.store.ts:48` 的 `protected` 没有子类。
- **代价**：每一项都小；合起来是读代码的人要多判断一次“这还有没有用”。knip 不查类的成员，所以这些留了下来。
- **建议**：一次提交删掉；`projectStates` 连同它的断言一起删。工作量 小。
- **裁定核对**：`docs/v0/frontend-changes.md:380` 与 `M3-workspace-project/plans/P11-web-states-labels-and-cleanup.md:105` 登记过一轮死成员的删除，上面这些不在其中；v0 设计 §7.6“不保留死代码”。`command-palette.store.ts:94` 读模块级 `rootStore` 是裁定过的例外，不在此列（见第 6 节）。

### S21-07 测试断言 store 的内部容器；死成员有测试而两条关键时序没有

- **位置**：断言内部容器（`store.unarchived.get(…)`、`store.details.get(…)`、`store.lists.get(…)` 等）112 处：`favorites/favorite-changes.test.ts` 26、`favorites/favorite.store.test.ts` 20、`planning/module.store.changes.test.ts` 20、`planning/cycle.store.changes.test.ts` 18、`views/view-changes.test.ts` 13、`views/view.store.workspace.test.ts` 11、`views/view.store.test.ts` 4。被断言的字段：`planning/cycle.store.ts:50-56`、`planning/module.store.ts:51-59`、`views/view.store.ts:54-56`、`favorites/favorite.store.ts:48`。其余：`state.store.test.ts:61`；`root.store.test.ts:106`。
- **现状与证据**：这四个 store 为了把容器交给各自的 changes 类，把 `ReconciledByKey` 做成了 `readonly` 的公开字段；接口（`ICycleStore` 等）里没有它们，组件拿不到，测试却直接读。通知与项目的测试只经公开的 getter 断言（`notification.store.changes.test.ts` 的 `held()`），是同一批人写的更好的样子。缺的格：① `ProfileStore` 取数与修改交错（S21-01）；② 已有证明的图片在后续宿主读取期间与那次读取失败之后（S21-02）；③ `member/utils.ts` 的工作区成员排序与“已停用”筛选（`filterWorkspaceMembersByRole`、按邮箱与加入日期排序）没有一条 store 层的用例，项目成员那一半只有 `project-member.store.test.ts:100-103` 两行。`root.store.test.ts:106` 的 `expect(stores).toHaveLength(20)` 是有意的守卫（加一个 store 就得来这里分“页面的”还是“账户的”），留着。全片 331 处 `nerve.calls[N]` 按序号取请求，是队列测试的本性，脚本长的几条（`root.store.test.ts:116-190`）改请求次序时要整段重排。
- **代价**：S21-04 建议的把孪生收成一个泛型类，会让这 112 处断言里的大部分改写；内部容器换个形状，行为没变测试也红。
- **建议**：新写与顺手改到的用例只经公开 getter 断言（迭代、模块已有 `getProjectCycleIds`、`getCycleRow`；收藏可加一个给出整份列表的只读 getter）；把容器的可见性收到 changes 类需要的那个窄类型上（`HeldCycles` 等已经是这个形状，字段可以改成经构造函数传给 changes、store 自己留私有）。补上面三格。工作量 中（不必一次做完）。
- **裁定核对**：v0 设计 §8.1；`docs/v0/M6-cycles-modules/specs/P5a-web-cycles.md`、`P6a-web-modules.md` 没有要求测试读内部容器。没有相关裁定。

## 4. 架构与 SOLID

**职责划分。** 接上新接口之后重写的 store 形状一致、边界清楚：一个 store 持有若干 `Reconciled` 值，取数直接进 `fetch`，写经 `oneAtATime` 发出、应答后 `confirm`；跨 store 的读取用构造函数里收下的窄函数（`projectOf`、`workspaceOf`、`TargetFavorites` 的 `forget`、`rename`），不是整个兄弟 store。通知与收藏拆得最好：纯函数（`notification/filters.ts`、`favorites/favorite-place.ts`、`favorite-tree.ts`）、changes 类、store 三层，各自有测试。职责混在一起的只有三处：`project.store.ts`（S21-03）；`member/workspace/workspace-member.store.ts`（成员、邀请两种资源加页面的搜索与筛选投影，364 行，尚可）；asset 里把权限规则写进视图类（S21-05）。Plane 留下的纯界面 store（`theme`、`command-palette`、`power-k`、`router`）是开关的集合，没有业务。

**总体设计 §7.7 的遵循情况**（逐个 store 核过）：

| 规则 | 照做的 | 例外 |
|---|---|---|
| 每个会话一个 `RootStore`，service 从构造函数拿这一代的客户端 | 全部带令牌的 store | `InstanceService`、`AuthService` 是公开操作，不带令牌，合规 |
| 只经自己的 `RootStore` 找兄弟 | 其余全部 | `command-palette.store.ts:94` 读模块级 `rootStore`：裁定过的三处同步读取之一 |
| 按工作区存的按 id 存、读时经调用者的工作区列表 | 项目目录、成员、邀请、两种显示设置、webhook 列表、通知、状态与标签的目录、工作区视图、项目筛选 | `favorites`、`recent-visits` 的 getter 直接收工作区 id（调用方先经列表找到 id）；`webhookById` 的“自己的读”不看工作区，由页面比对（`use-route-webhook.ts:50`）；`memberRoot.memberMap` 是会话级的姓名表，M5 P6 spec 已明示头像不得用它；成员页筛选不分工作区（S21-06） |
| 修改一个接一个发出 | 16 个 store 各一条写队列；视图按视图、收藏按工作区各建队列（类注释写明出处）；API 调用与 webhook 投递的旧页读取另有两条读队列 | `changePassword`、`deactivateAccount` 不经队列（不改 store 持有的值）；asset 的上传按会话、删除按 id 串行（`P7b-content-lifecycle.md:67`） |
| 请求体取决于所持的值时轮到它才算 | 项目开关与排序、成员改角色与移出、状态与标签的移动、模块成员、收藏的每一种、视图的 `body()`、两种显示设置 | 无 |
| 取数与修改的应答对齐（`Reconciled`） | 其余全部 | `ProfileStore.data`（S21-01） |
| 一代退役时释放反应 | `RootStore.dispose` 释放项目筛选的反应、issue 根、asset 根（视图、上传、图片、窗口监听、定时器） | 无 |

**依赖方向。** asset 依赖 issue：`root.issue.assertActive()`、`permissionReads`、`registerResource`、`DetailResource`、`intake/status`；`RootStore` 还把 `issue.captureWorkspaceWrite` 接给工作区 store（`root.store.ts:90-92`）。也就是说 `IssueRootStore` 实际上是整个会话的权限代次与生命期的持有者，传用户头像也要先问它在不在。这是 M5 设计 §9 与 PC1–PC3 裁定的（“不另造平行权限缓存”），行为上对；名字与位置会误导后来的人，放进跨片提示给 S17。store 在构造函数里抓兄弟的引用（`this.userStore = _rootStore.user`），所以 `RootStore` 构造函数里的次序是隐性约束；现在的次序是对的，测试夹具 `fakeRoot` 的 Proxy 会在读到没给的兄弟时报错，真 `RootStore` 上读到的却只是 `undefined`。

**开闭。** 加一种收藏的目标、一种通知的筛选，都只动一张表或一个纯函数。加一种图片来源、一种内容宿主要改多处 if 链（S21-05）。加一种事件的 webhook 开关不涉及 store。

**接口。** 每个 store 一个 `IXxxStore` 加一个实现，是 Plane 的写法、v0 设计 §7.6 要求保持一致；它的实际用处是让 hook 只给出接口、把内部容器挡在组件之外，可以留。客户端的权限判断散在 `user/permissions.store.ts`、asset 的三处、`lib/views-entry.ts`、`issue/intake/status.ts`，每一处都在注释里指着服务端的规则；这是没有“能力”接口时的常规代价，放进跨片提示。

**值得保留的做法。** `Reconciled` 与 `oneAtATime` 作为唯一的两块积木；changes 类只收窄类型（`HeldCycles`、`HeldNotifications`）；跨 store 的跟随经 `TargetFavorites` 这样两个方法的小端口；“nerve 没确认之前什么都不写”；注释把每条规则指到 spec 的条号。

## 5. 测试

**总体。** 这一片的测试是全仓里设计得最好的一类：真的 store、真的生成客户端与中间件，只在 HTTP 边界由 `FakeNerve` 逐个应答；`vi.mock` 只用来挡掉模块级的令牌管理器与 `store-context`（每个文件一两处）。`fakeRoot`（`fake-root.ts`）让被测 store 读到没给的兄弟时直接失败。断言的是用户看得见的结果加“发了什么请求、发了几个”，没有发现空转的断言。时序类用例（“取数在外时确认的修改”“较旧的取数后答到”“会话换了之后不发请求”）每个 store 都有一组，写法一致。

**有价值的。** `project.store.visibility.test.ts`（R06 的 49 条）、`workspace/write-lifetime.test.ts`、`asset/upload-session.races.test.ts`、`asset/content-reads.test.ts`、`notification/notification.store.changes.test.ts`、`favorites/favorite-changes.test.ts`：每条对应一条规格或一次真实的缺陷，改实现时是可靠的回归。

**脆或难读的。** ① 断言内部容器的 112 处（S21-07）。② 参数化用字符串或布尔分流、用例体里再 `if`（`write-lifetime.test.ts:37-64` 六种转变共用一个函数体；`project.store.visibility.test.ts` 多处 `it.each([false, true])`），紧凑但读的时候要在脑子里展开。③ 标题带规格条号（R8、W4、re-93 m6、PC3），离开文档读不懂“为什么”，好处是能反查。④ 按序号取请求的长脚本（S21-07）。⑤ `profile.store.test.ts:20` 用 `as Profile` 造了一个只有两个字段的资料。都不到要改的程度。

**重复。** `project/fake-projects.ts:74` 的默认显示设置与三份 e2e 夹具各有 23 行相同（`clones.txt`），源码里 `views/view-content.ts:16-45` 也有同一张表；单测与 e2e 各自独立是合理的，记一笔。`asset/fake-assets.ts:180-210` 的 `contentAssetOf` 重写了一遍 `content-target.ts` 的映射，是有意让测试不依赖被测的映射。

**缺的。** 见 S21-07 的三格。另外 `theme`、`command-palette`、`power-k`、`router`、`instance` 五个界面 store 没有自己的测试，都是开关，不必补。

## 6. 核过、没有问题的

1. **`command-palette.store.ts:94` 读模块级 `rootStore`**，并且与 `store-context.tsx` 互相导入：M2 P4 spec 2.8（`docs/v0/M2-auth/specs/P4-web-auth.md:166`）与 M4 设计（`M4-design.md:1486`）裁定的三处“只同步读、不发请求”之一。
2. **store 里还有读 router store 的 getter**（`joinedProjectIds`、`workspaceProjectIds`、`workspaceMemberIds`、`getWorkspaceMemberDetails`、`projectsWithCreatePermissions`、`allowPermissions` 的缺省）：M3 收尾 spec F16（`M3-workspace-project/specs/closeout.md:133`）裁定“不做”。组件已不直接读 `currentWorkspace`（全仓 0 处，改用 `useRouteWorkspace` 44 处）。
3. **`withCurrentProject` 在项目事实变化后不确认写的应答**，连带成员 store 的 `members.confirm` 也不做（`project-member.store.ts:158-207`）：M4 收尾 R06 §6 明写“在途项目写入与成员角色/增删调用同一个 `withCurrentProject`，事实消失或改变后不把旧答覆回新事实”。核过它不会被无关的读取误触发：反应用 `comparer.structural`，签名地址按整点取整（`server/internal/modules/asset/app/read.go:88`），同一小时里重读项目得到的是相同的对象。
4. **`afterFacts` 用旧的归档类别判缺席**（`project.store.ts:524-527`），已归档的项目在特定交错下暂时读不到：R06 §4 的“预期代价”。
5. **`fetchDirectory` 里先 `fetch` 后 `confirm` 的挂钩**（`project.store.ts:469-488`）：`Reconciled.fetch` 在第一个 `await` 之前已同步登记 `changesDuringFetch`（`lib/reconciled.ts:59-64`），`confirm` 对现值是恒等、只在重放时生效；同键的第二次取数会先 `invalidate`。成立。
6. **`placeAt` 的列表里含被拖的那一项**（项目侧栏、状态、标签）：逐种情况算过（拖到自己前后、首尾、相邻），结果都对；收藏的 `placeAmong` 则显式去掉被拖的，也对。
7. **`UploadSession` 在 PUT 失败后先重试 complete 再重传**：`specs/P6-profile-upload.md:35`、`P7b-content-lifecycle.md:57` 裁定。:160、:178 的两处非空断言前面都有 `alive(revision)` 与 `recovery` 的前置条件；`paged-content.ts:117` 在 `if (this.detail)` 之内。
8. **`UploadSession` 每个 `runInAction` 之后都再查一次 `alive`**：不是多余，`upload-session.races.test.ts:32-62` 钉着“同步观察者在阶段变化里退役”这一格。
9. **`memberRoot.memberMap` 跨工作区**：`MemberUser.email` 对访客是 `null`，按理不该跨工作区带；核过没有组件经 `getUserDetails` 读 `email` 或 `avatar_url`（81 处调用只用姓名），头像经各工作区自己的成员表取（`image-source.ts:86-89`，`profile-images.test.ts:241`）。
10. **`WebhooksStore.webhookById` 给出别的工作区的 webhook**：页面在 `use-route-webhook.ts:50` 比对 `workspace_id`，不属于地址的工作区一律“未找到”。
11. **工作区成员 store 改角色后不更新调用者自己的 `Workspace.role`**：nerve 不许任何人改自己的角色（`server/internal/modules/workspace/domain/errors.go:22`），项目成员 store 则处理了改自己角色的情形（`project-member.store.ts:182-184`）。
12. **`ProjectFilterStore` 的反应里直接赋值**（`project_filter.store.ts:67-71`）：MobX 的 `reaction` 把 effect 包成 action；反应注册在跨代的 router 上，由 `RootStore.dispose` 释放。
13. **`NotificationStore` 构造函数里把 `this.fetchUnreadCount` 交给 changes**：类字段先于构造函数体初始化，不是 `undefined`。
14. **`RootStore` 构造函数的次序**：每个在构造函数里抓兄弟引用的 store 都排在被抓者之后；`favorites` 排在最后，迭代、模块、视图经闭包在调用时才读它。
15. **通知的 `fetchMore` 不经队列**：同一游标的两次读用同一个 part 键，后一次作废前一次，不会重复加页（`lib/reconciled.ts:85-107`）。

### 跨片提示（属于别的切片，本片不展开）

- S19：`web/apps/web/core/hooks/use-profile-image.ts:54-59` 每个图片实例挂四个 `useSessionSWR`（三个键为空）、:94-96 三个窗口监听、一个定时器；有地址的图片每次挂载都按 `revalidateOnMount` 触发宿主读取（S21-02 的另一半）。
- S19：`web/apps/web/core/hooks/use-current-user-fetch.ts:5-9` 的每次挂载都连带 `GET /me/profile`（`core/store/user/index.ts:122`）。
- S17：`IssueRootStore` 充当全会话的权限代次与生命期持有者：`web/apps/web/core/store/root.store.ts:90-92`、`core/store/asset/scope-lifetime.ts:20-21`、`core/store/asset/content-view.ts:25-28`、`core/store/asset/profile-images.ts:122,147`、`core/store/asset/root.store.ts:35,44,54,63,96`。
- S17、S14：客户端的权限判断散在 `web/apps/web/core/store/user/permissions.store.ts:132-223`、`core/store/asset/content-view.ts:63-95`、`core/store/asset/upload-policy.ts:30-42`、`core/store/asset/image-source.ts:53-63`，与服务端规则靠注释对应。
- S20：`web/apps/web/core/store/asset/root.store.ts:105-119` 在 asset 根里编排工作项的权威重读（`refreshAuthoritative`、`issueDetail.refreshAfterChange`）；`core/store/asset/paged-content.ts:26,85,107,114` 用 issue 的 `DetailResource`。
- S23、S27：`web/apps/web/core/store/asset/content-deletion.ts:53-60` 删除得到 404（别处已删）时既不算成功也不进“不确定”，行留在列表里，要看附件区的组件有没有让用户走出来的路。
- S29：`web/apps/web/core/store/power-k.store.ts:9-11` 从 `@/components/power-k/core/` 导入注册表的类，:20-21 持有 React 的 ref。
- S28：`web/apps/web/core/components/project/root.tsx:33` 读 `currentWorkspaceAppliedDisplayFilters`，后者在筛选还没初始化时会抛（`core/store/project/project_filter.store.ts:99-107`）。

## 7. 复核

复核者没有看审查过程，只看了第 3 节各条的位置，从代码重新推了一遍，再对照审查者的说法。这一片没有“阻塞”“重要”；“一般”六条都核了（两条缺陷类细核，四条结构与测试类核了它说的数与代价），“轻微”一条（S21-06）没有核。跑过的都是已有的单个测试文件（在 `web/apps/web` 下 `pnpm exec vitest run`）：`core/hooks/use-profile-image.test.tsx` 9 通过、`core/hooks/profile-image-owner-reads.test.tsx` 34 通过、`core/store/asset/profile-images.test.ts` 14 通过、`core/store/user/profile.store.test.ts` 3 通过、`core/layouts/auth-layout/use-workspace-fetch.test.ts` 9 通过。准则不许前端新增文件，所以两条缺陷都没有写探针去复现，结论来自读代码与 SWR 2.4.2 的源码，已有的测试只作旁证；也没有在浏览器里实测。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S21-01 | 成立 | 一般 | 读 | 代码如它所说；但“没有相关裁定”不准确，后果里主题那一句说多了。见下面“S21-01” |
| S21-02 | 成立 | 一般 | 读（已有测试作旁证） | 两半都推得出来，触发比它列的还多；裁定的两句话可以两读，级别要负责人定。见下面“S21-02” |
| S21-03 | 成立 | 一般 | 读 | 六种确认形状逐个对上（`project.store.ts:298-303`、`:437-445`、`:337-379`、`:385-392`、`:330-334`、`:400-413`）。“选成 `createProject` 那种，旧答盖过之后的目录事实”推得出来：`inDirectory` 的 `captureFacts` 在应答之后才取（`:536`），发出到应答之间变了的目录事实它看不见，只有 `changeProject` 在发出时取（`:584`）。要补一句：它举的三种新写里“改可见性”是 `ProjectUpdate` 的字段，走现成的 `updateProject`，不用选；要选形状的是新接口（转移、复制）。来源判定的行数我数到约 170 行（`:218-242`、`:447-549`、`:556-597`），它写约 200 行，不影响结论 |
| S21-04 | 成立 | 一般 | 读 | 数过：转发方法 6 + 9 + 4 + 7 + 2 = 28；“取最后回答的一份”正好五处；`WorkspaceRef` 本片 7 处（另有 `issue/intake/intake.store.ts:27` 一处在 S20）；`newRow`、`written`、`landed`、`moved`、`inTurn`、`newest`、`rowsOf`、`listed` 两边只差标识符。一处更正：它说“已经长出一处不对称”，`cycle-changes.ts:183-186` 的 `answered` 就是 `reread` 加进度的 `status`，是它自己列的“真实差别”带来的，不是走样 |
| S21-05 | 成立 | 一般 | 读 | `image-source.ts:59`、`upload-policy.ts:34-35,40`、`content-view.ts:78,93` 的 `15`、`20` 与 `:62` 的 `return true` 都在；`paged-content.ts` 的两套后端五处分支在。两处更正：asset 的源码是 17 个文件、1850 行（`wc`），不是 18 个、1959 行；加一种图片来源时 `ImageSource` 的 `group`、`fact`、`currentAt` 三处会被 TypeScript 报红（各自的末支读了新种类没有的字段），所以漏改 `allowed` 时人已经在这个文件里，“静悄悄放行”的可能比它写的小，改成穷尽检查仍然对。第五份“守卫”（`content-deletion.ts:33-41`）是按 id 的在途表，与另外四份不是一个形状 |
| S21-07 | 成立 | 一般 | 跑（`grep` 计数） | 按它列的七个文件数对六个容器（`unarchived`、`archived`、`details`、`lists`、`progress`、`links`）的 `.get(`、`.answeredAt(`、`.values(`：26、20、20、18、13、11、4，合计 112，与它一致（另有三个 `*.favorites.test.ts` 各 1 处它没算）。`member/utils.ts` 的两个排序函数与筛选在测试里只有 `project-member.store.test.ts:100` 一处用到，属实。要补一句：“S21-04 的合并会让大部分改写”是有条件的，泛型类若照旧叫 `unarchived`、`archived`、`details`，这些断言不用动；`cycle.store.changes.test.ts:91-96` 已经有一个 `held()` 把四个容器收在一处 |
| S21-06 | 未核 | 轻微 | — | 轻微不核 |

### S21-01

- **代码**：`profile.store.ts:54-60` 与 `:69-76` 都是直接赋值，没有“最新的取数才写”，也没有重放；`fetchCurrentUser` 把它包在 `account.fetch` 里（`user/index.ts:121-124`），但那只管 `account`，被更新的取数盖过的那一次照样写 `ProfileStore.data`。`store-wrapper.tsx:70-72` 跟着 `language` 设界面语言。交错成立。
- **裁定，审查者写漏了**：它引了 `M2-auth/plans/codex-fixes.md:2873`，说“只裁定了修改经队列发出”。同一句的括号里就是这一格：`docs/v0/M2-auth/specs/codex-fixes.md:173`（预检 L8）“会话开始时取资料（GET）的应答晚于一个修改的应答到来时，store 显示取数时的值，与以前相同”，`M2-design.md:1441` 记了同一句。所以这个交错在 M2 是知道并接受的，不是没有裁定。
- **为什么仍然成立**：那条裁定的前提是“会话开始时”取一次。M5/P6 之后资料不只在会话开始时取：自己的头像每挂载一个新的就走一次 `fetchCurrentUser`（`core/hooks/use-profile-image.ts:54`）。M5/P6 的主控决定 4（`docs/v0/M5-files/specs/P6-profile-upload.md:19`）正是为这批“新增并发读取”把 `UserStore` 接上了 `Reconciled<User>`，“阻止刷新旧读覆盖已确认的换图”，同一次读取带回来的资料没有一起收。加上总体设计 §7.7（`v0-design.md:653`）写的是“store 保存的每个值”。这是引了出处、有新理由的重报，可以留。
- **对后果的更正**：“主题选择器也显示旧值”说多了。只改语言的交错里，新旧两份资料的主题相同；改主题的两条路在应答之后都整页重载（`theme-switcher.tsx:71`、`power-k/config/preferences-commands.ts:47`），迟到的取数随页面一起没了。真正看得见的只有语言退回去；并且它自己会好：下一次资料取数（下一个自己的头像挂载）就换回来。
- **触发面**：窄。要 nerve 先读到旧值、而取数的应答又晚于修改的应答到。改语言之后没有什么会紧跟着发资料取数（页面不重挂）；先发的取数通常也先答到。
- **级别**：维持“一般”，把握“中”。没有降到“轻微”，是因为 M5/P6 自己把这一类当成必须收的；改法也确实小。

### S21-02

- **store 一半（读）**：`observe` 对同组每个在场的条目调 `begin`（`profile-images.ts:171-172`），`begin` 无条件 `proof = false`（`:181`），`url` 要 `proof`（`:31-33`）。成员头像的条目键是“组加工作区”（`image-source.ts:29-36`），一个工作区一份。失败时 `finish` 对同组全部条目记错误（`:188-194`）。没有找到挡住它的东西。
- **hook 一半（读 SWR 源码）**：图片第一次渲染时键是空的，`initialMountedRef` 只在键不空的那次副作用里才置真（`node_modules/swr/dist/index/index.mjs:540`、`:571`），所以拿到 lease、键变成非空的那次渲染仍算初次挂载，`revalidateOnMount: true` 直接生效（`:322`）；`FETCH[key]` 在请求完成后 `dedupingInterval`（2 秒）才清（`:415`），清掉之后的挂载就发新请求（`:347`、`:580`）。它引的行号与说法都对。
- **已有测试的旁证（跑）**：`use-profile-image.test.tsx:213-230` 这条通过的用例里，宿主读取先成功答到一次，图片的键随后变成非空，立刻又发了第二次读取（`:220` 的“new nonnull capability read”）；第二次答 403 之后图片是占位加“failed”。`profile-image-owner-reads.test.tsx:298` 证的是 2 秒窗口之内不重发。没有一条用例断言“已有证明的图片在后一次读取在途时还在”，这一格确实没有测试。
- **它没列的触发，比 SWR 的那条更直接**：工作区一级的成员下拉每打开一次就直接调一次 `fetchWorkspaceMembers`（`components/dropdowns/member/dropdown.tsx:40,48`，经 `useDirectoryRead` 的 `load`，不经 SWR，没有 2 秒窗口）；编辑器里 `@` 提及每换一次查询词也直接调一次（`hooks/editor/use-editor-mention.tsx:58`），提及列表自己的头像就在被撤的那一组里。
- **裁定**：它说 M5/P6 只裁定了“新挂载的图片在证明到来前是占位”。原文有两句可以两读：`P6-directory-read-decision.md:61` 的“短暂重新授权期间允许安全占位”，与 `P6-image-lifecycle.md:120` 的“同宿主较新的读取取代旧完成”。按字面，“重新授权”可以包括“别人引发的宿主读取期间”，那样闪回占位就是批准过的代价；按上下文，这两句讲的是图片自己的到期、出错、重试，与迟到的旧应答。我没有找到把这一格说死的文字，所以不能说它有裁定，也不能说它肯定没有；`P6-image-lifecycle.md:98` 的“不能导致每头像一次目录请求”现在确实只靠 2 秒窗口守着。请负责人定。
- **失败那一半要补一句（跨片，一般）**：它写“头像停在占位直到显式重试或下一次读取成功”，这对成员头像对；对自己的头像、工作区图标、项目封面不全。这三种与页面外壳共用同一个 SWR 键，图片引发的那次读取失败，键上的 `error` 外壳也读得到：`lib/wrappers/authentication-wrapper.tsx:82` 把整个应用换成“连不上 nerve”一页（手动重试），`layouts/auth-layout/use-workspace-fetch.ts:52` 把工作区的页面换掉，`use-project-fetch.ts:89` 把项目的页面换掉，子树卸载。外壳“再读失败也算连不上”是 M2、M3 定的（`use-workspace-fetch.test.ts:66` 钉着），M5/P6 让图片共用这些键也是定的（“错误传播保持”，`P6-image-lifecycle.md:116`）；两条合在一起的效果是：M5 之前 `/me` 只在外壳挂载时读，现在每批新出现的自己的头像读一次，其中任何一次失败（断网的一瞬、5xx）都把整页换掉。限流到不了这里（`authenticated` 桶默认每分钟 1200、突发 200，`server/configs/config.yaml:67`；这些读取至多约每两秒一轮），所以要一次真的失败才触发，我定“一般”，记给 S18、S19。只读了代码，没有跑。
- **级别**：维持“一般”，把握“中”。要说明的是它的触发不是“少见条件”：有人传过头像的实例上，滚列表、开成员下拉、打 `@` 都会走到。没有升到“重要”有两个原因：看得见的后果（一次往返的闪回）没有人在浏览器里量过；上面那两句裁定可以读成已经接受。负责人冒烟时传一张头像、滚一下带负责人的列表就能看出来；看得见、且不认它是批准过的代价，就该按“重要”排。

### 补充发现

核的过程中没有撞见审查者漏掉的“重要”或“阻塞”缺陷。一处“一般”级别的跨片补充已写在上面 S21-02 的“失败那一半”里（图片引发的读取失败会经共用的 SWR 键换掉整页），不另编号。
