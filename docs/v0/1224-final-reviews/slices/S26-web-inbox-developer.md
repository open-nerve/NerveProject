# S26 前端：收集箱、通知、评论与开发者页

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `web/apps/web/core/components/` 下的九个目录：`inbox`（项目的收集箱页）、`workspace-notifications`（通知页）、`comments`、`web-hooks`、`api-token`、`api-call`、`home`、`profile`、`recent-visits`。下文的路径都相对 `web/apps/web/core/`。

- **源码全读**：清单里的 132 个文件、11337 行。`inbox` 44 个约 4100 行，`workspace-notifications` 26 个约 2000 行，`web-hooks` 20 个约 1590 行，`comments` 13 个约 1370 行，`home` 17 个约 900 行（其中 4 个是只有再导出的 `index.ts`），`api-token` 7 个，`profile` 5 个，`api-call` 3 个，`recent-visits` 2 个。
- **测试**：94 个文件、17430 行。**没有读到三分之一**：读了约 2800 行（约 16%），其余只看了文件名与每个用例的标题。
  - 全读的夹具：`inbox/fake-intake-page.tsx`、`workspace-notifications/fake-notification-list.tsx`、`comments/fake-comment-editor.tsx`。
  - 读了大部分或关键段：`inbox/content/header/triage.test.tsx`（1–200）、`inbox/sidebar/sidebar.test.tsx`（30–165、250–284）、`inbox/root.test.tsx`（1–60、216–328）、`inbox/root.data-router.test.tsx`（14–60、150–299）、`comments/data.test.tsx`（1–190、320–355）、`comments/lifetimes.test.tsx`（60–127）、`workspace-notifications/root.embed.test.tsx`（196–400）、`workspace-notifications/card/actions.test.tsx`（1–110）、`workspace-notifications/sidebar/leaving-focus.test.tsx`（150–215）、`web-hooks/create-webhook-modal.test.tsx`（190–262）、`api-token/modal/create-token-modal.test.tsx`（全）、`home/user-greetings.test.tsx`（全）、`inbox/modals/create-modal/create-root.files.test.tsx`（1–60）、`recent-visits/peek-visit.test.tsx`（1–40）。
  - 其余约 75 个测试文件：只用 grep 列出了全部 `describe` / `it` 的标题（本片共 517 个用例），并按关键词查过（`vi.mock`、`renderToStaticMarkup`、`common.cancel`、`PreservedInput`、`focusAfterRead`、`activeElement`）。
- **跟出切片读过的**（只为确认本片的路径）：`store/issue/intake/intake.store.ts`、`status.ts`；`store/notification/notification.store.ts`、`notification-changes.ts`、`filters.ts`；`store/issue/issue-details/comment.store.ts`（36–175）；`store/issue/issue.store.ts`（110–132）、`issue-verification.ts`（40–215）；`store/asset/root.store.ts`（95–125）；`components/issues/detail-host.tsx`、`detail-input-state.ts`（1–200）、`peek-overview/root.tsx`、`issue-detail-widgets/use-detail-scope.ts`、`issue-detail/issue-activity/helper.tsx`（63–106）；`components/views/use-view-page-read.ts`；`lib/use-session-swr.ts`、`in-session.ts`、`router-now.ts`、`form-refusal.ts`、`refused-focus.ts`；`hooks/use-refusal-toast.ts`、`use-copy-link.ts`、`use-keypress.ts`、`use-intersection-observer.ts`、`use-issue-search.ts`、`use-content-assets.ts`、`use-project-read.ts`；`web/packages/ui/src/modals/{modal-core,alert-modal}.tsx`、`web/packages/propel/src/button/button.tsx`、`web/packages/utils/src/file.ts`、`string.ts`（211–217）、`datetime.ts`（152–161）、`web/packages/editor/src/hooks/use-editor.ts`（55–135）、`helpers/editor-ref.ts`；`@tiptap/react` 2.26.1 的 `dist/index.js`（回调取最新一份的那一段）；收集箱的路由页与布局。
- **文档**：`M8-open-release/handoffs/M7-closeout.md` 的 M7-M8-12 至 -18；`M8-design.md` §15 的遗留表（M1-6、M3-05、M3-10、M7-M8-12 至 -18 各行）；`M8-open-release/reviews/P4-web-pages-review.md` §7；`M2-auth/specs/P5-web-account.md`（令牌原文、CSV）；`M2-auth/M2-design.md` 里纯 HTTP 部署的两段；`M5-files/M5-design.md` §9；`M7-collaboration/specs/P4-web-notifications.md` 的 R16；`plane-diff.md` 里评论的各行。
- **跑过的**：`pnpm exec vitest run core/components/comments/data.test.tsx core/components/inbox/use-leaving-row.test.tsx`（2 个文件、17 个用例通过，1.9 秒）；一段 `node -e` 看 `Intl.DateTimeFormat("en-US", { hour12: false })` 在午夜给 `00` 还是 `24`（Node 24 给 `00`）。**没有为任何发现新写测试**（准则不许前端新增文件），所以下面的缺陷都是从代码推出的，把握照此标。
- **静态扫描**：本片的线索是六个超过 150 行或复杂度超过 20 的组件（并入 S26-05、S26-07）、测试夹具里的非空断言（不算问题）、源码里五处非空断言（逐处看过，前面都有条件挡着）、`issue-description.tsx:29` 的 `any`（并入 S26-07）、三份 40 行相同的测试开头（并入 S26-06）、`profile-issues-filter.tsx` 与路由里 `mobile-header.tsx` 的 27 行重复（另一半在 S19，放进跨片线索）。

## 2. 结论

这一片的行为质量高，**没有阻塞与重要级的发现**。任务点名的几条路径逐条追过：收集箱的选中项只存在地址里，列表、详情、动作模型各读各的，分诊结束后的 replace 有“路由此刻停在本页画出的地址上”一道闸；通知的已读、未读、归档、暂缓都经 store 的一条队列逐个发，应答写回每一份持有的列表；Webhook 的密钥与令牌的原文只放在对话框自己的状态里，按“这一次打开”与“这个会话”两道闸跟随应答；评论的未发正文与编辑中的正文在详情宿主里留着，重读卸载正文之后能回来。这些都没有找到错的行为。

找到的缺陷是三条少见条件下的，都在收尾的细节上：评论再次进入编辑时可能拿到旧正文（S26-01），评论的删除一按即删没有确认（S26-02），触屏上通知卡片右上角叠着看不见但按得到的动作按钮（S26-03）。

结构上要紧的是重复：同一条“这次挂载自己的读”与“工作项终局不可见”的规则在本片和工作项详情里各写一份（S26-04）；“只显示一次的秘密”的对话框三份、评论的新建与编辑两份提交流程逐段相同（S26-05）。它们今天行为一致，但都是出过竞态、修过几轮的地方，下一次修只会修到其中一份。

测试比源码多一半，绝大部分值得：它们用真的 store、SWR、路由和假的 HTTP 走行为，钉住的正是难的地方（路由竞态、焦点落点、晚到的应答、秘密只显示一次）。代价在每个文件重复的 `vi.mock` 开头与几处重叠（S26-06）。

在这上面继续迭代是放心的。要留意的是焦点与选中这套机制已经很稠密（一个 hook 配四五十行的注释才能读懂），再往上加功能之前先收掉 S26-04、S26-05 的重复更稳。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S26-01 | 一般 | 缺陷 | 中 | 评论再次进入编辑时，表单从详情宿主里上一次编辑留下的正文开始，不看评论现在的内容；不改字直接保存会把别处的改动盖回去 |
| S26-02 | 一般 | 缺陷 | 中 | 评论菜单的“删除”一按即删，没有确认也不能撤回，项目管理员删别人的评论也是；本应用别的删除都有确认框 |
| S26-03 | 一般 | 缺陷 | 中 | 通知卡片的动作按钮平时只是透明（`opacity-0`），仍叠在主按钮右上角接指针：触屏上点卡片右上角会按到看不见的“标已读、归档、暂缓” |
| S26-04 | 一般 | 架构 | 高 | “这次挂载自己的读”写了四份（本片三份），“工作项终局不可见”的三个条件写了三份（本片一份），加一种终局或改读的规则要逐处改 |
| S26-05 | 一般 | SOLID | 高 | 同一套交互各写一份：只显示一次的秘密的对话框三份，评论新建与编辑的提交流程两份，“一次只发一个”的忙碌标记六份，离开列表时的焦点两份 |
| S26-06 | 一般 | 测试 | 中 | 测试值得，但每个文件重复十来行到四十行的 `vi.mock` 开头（本片 631 处），收集箱的路由竞态在三个文件里重叠，评论的取消与冲突两条路没有测试 |
| S26-07 | 轻微 | 清理 | 高 | 清理项：`inbox` 目录其实是 intake 而通知页才叫 Inbox；新建弹窗里 Plane 留下的写法；几处死代码与过期注释；`comments` 目录保留着通用外形 |

### S26-01 评论再次进入编辑时用宿主里留下的旧正文

- **位置**：`components/comments/card/root.tsx:35-49`；`components/comments/use-comment-input.ts:8-11`、`:54`；`components/comments/card/edit-form.tsx:57`、`:79`、`:89-108`
- **现状与证据**：
  - 编辑中的正文存在详情宿主的 `form("edit:<评论 id>")` 里（`card/root.tsx:35`）。保存成功与取消都调 `input.confirmed(html)`，它把这一格写成 `{ html, baseHTML: html, editing: false }`（`use-comment-input.ts:44-52`），**不清掉**；这一格活到详情宿主结束。
  - 再点“编辑”时，`setIsEditing(true)` 取 `retained.read()`，只有它是 `undefined` 才用评论现在的 `comment_html` 起头（`card/root.tsx:38-47`）。所以第二次进入编辑，表单的 `html` 与 `baseHTML` 都是上一次留下的那份。
  - 编辑表单以 `input.value.html` 为编辑器的初值（`edit-form.tsx:79`、`:183`）。冲突的判断是 `value.html !== value.baseHTML && baseHTML !== value.baseHTML && value.html !== baseHTML`（`use-comment-input.ts:54`）：用户还没打字时第一项为假，不算冲突，保存的按钮与 Enter 都可用（`edit-form.tsx:89-108`）。
- **触发条件与后果**：同一个详情（或浮层）没有关过，用户先编辑过或取消过评论 C 的一次编辑；之后 C 在别处被改成 B（只有作者能改，所以是他自己的另一个标签页，或用他的令牌的程序），本页因为任何一次评论、表情、链接、附件的写而重取了评论列表（`comment.store.ts:41-49`），卡片显示 B。他再点“编辑”：编辑器里是旧的正文，不是卡片上刚才显示的 B。不改字按保存或 Enter，旧正文发给 nerve，B 被盖掉，没有任何提示。只要他打一个字，冲突的提示就出来，这一半是对的。
  - 自己试着推翻过：评论 HTML 里的图片是资产 id，不是带期限的地址，所以两次读的 HTML 不会无故不同；第一次进入编辑没有这个问题；换一个详情宿主（关了再开）也没有。条件确实少见，所以是“一般”。
- **建议**：进入编辑而上一格不在编辑中（`editing !== true`）时，总是从评论现在的 `comment_html` 起头，不沿用上一格；或在保存成功与取消时清掉这一格（`LocalInput.clear`）。再补一格“编辑并保存 → 评论在别处变了 → 再编辑，编辑器里是新的正文”。工作量 小。
- **裁定核对**：查过 `M5-design.md` §9 的 P7b 一段（宿主保留“本地标题/正文/评论、编辑基准”，说的是重读期间的保留，没有说一次编辑结束之后还留着）、`M8-open-release/handoffs/M4-closeout.md`、`M5-closeout.md`、`M7-closeout.md` 里“评论”的各条，没有相关裁定或登记。

### S26-02 评论的删除一按即删，没有确认

- **位置**：`components/comments/quick-actions.tsx:66-83`；`components/issues/issue-detail/issue-activity/helper.tsx:71-75`（S23 的）
- **现状与证据**：菜单的“删除”直接调 `activityOperations.removeComment(comment.id)`，后者直接发 `DELETE`，成功后提示一句。没有确认框，没有撤回。`canDelete` 对作者与项目管理员都为真（`quick-actions.tsx:42-45`，M4 决策点 8 的裁定 B），所以管理员对别人的评论也是一按即删。菜单里它紧挨在“复制链接”下面。
  - 本应用其余的删除都先问：收集箱的工作项（`inbox/modals/delete-issue-modal.tsx`）、令牌（`api-token/delete-token-modal.tsx`）、Webhook（`web-hooks/delete-webhook-modal.tsx`）、收集箱新建弹窗丢弃已填的内容（`create-root.tsx:247-260`）。
- **触发条件与后果**：在菜单里点错一项，或键盘在菜单里多按一次方向键再回车。评论连同它的附件对页面永久消失（服务端是软删，只有动数据库才找得回）。
- **建议**：用 `AlertModalCore` 加一步确认，写明附件一并删除；删除在途时的忙碌已经有（`pending`）。或者由负责人裁定维持 Plane 的行为并写进 `plane-diff.md`。工作量 小。
- **裁定核对**：查过 `M4-design.md` 决策点 8（只定了谁能删）、`plane-diff.md:570`（只写了权限的差别）、`M4-issue-core/specs/P15-web-collaboration-drafts-search.md`、M8 的各份交接。没有“删除评论不确认”的裁定；这是 Plane 原有的行为，沿用下来没有被讨论过。

### S26-03 触屏上通知卡片右上角是看不见但按得到的动作按钮

- **位置**：`components/workspace-notifications/card/actions.tsx:73`；`components/workspace-notifications/card/item.tsx:70-118`
- **现状与证据**：卡片是一个 `group relative` 的容器，里面一个占满宽度的主按钮，之后是动作的容器：`absolute top-3 right-4 … opacity-0 … group-focus-within:opacity-100 group-hover:opacity-100`。平时它只是透明，没有 `pointer-events-none`，也没有 `hidden`，所以三个按钮（标已读或未读、归档、暂缓的菜单）一直叠在主按钮的右上角接指针。R16 要的是“悬停与 focus-within 时显示、键盘够得着”，透明是为了键盘；指针这一面没有处理。
- **触发条件与后果**：触屏没有悬停。手指点在卡片右上角约 80×24 像素的范围里，点中的是透明的动作按钮：`mouseover` 与 `click` 在同一次点按里发出，按钮在被按下的同时才显出来。结果不是打开通知，而是把它标成已读或未读、归档（卡片从列表消失，要到“已归档”的视图里恢复），或弹出暂缓的菜单。鼠标没有这个问题：指针一到卡片上按钮就显示了。
  - 没有在真的触屏上试，把握写中；`opacity: 0` 的元素照样接指针事件，这一点是确定的。
- **建议**：在不支持悬停的设备上让动作一直显示（`@media (hover: none)`），或透明时不接指针（`pointer-events-none`，悬停与 focus-within 时恢复；键盘的焦点不受它影响）。配一格触屏视口的页面故事。工作量 小。
- **裁定核对**：`M7-collaboration/specs/P4-web-notifications.md:373-378` 的 R16 只写了“悬停与 focus-within 时显示”；`M8-design.md` 的 M3-05“全应用层叠顺序核对，手机与桌面”排在 v0 后，说的是层叠，不是这一条。全应用另有九个文件用同一种写法（见跨片线索），只有这里是叠在一个主点击目标上面。

### S26-04 “这次挂载自己的读”与“工作项终局不可见”的规则各写了几份

- **位置**：
  - 自己的读：`components/inbox/content/root.tsx:108-125`、`:130-131`；`components/workspace-notifications/root.tsx:106-123`、`:204-222`；切片外 `components/views/use-view-page-read.ts:53-71`
  - 终局不可见：`components/inbox/content/root.tsx:54`、`:132-144`；切片外 `components/issues/detail-host.tsx:28-33`、`components/issues/detail-input-state.ts:86-96`
- **现状与证据**：
  - 四处都是同一段：`useSessionSWR(key, fetcher, { revalidateOnMount: false, revalidateOnReconnect: false })`，一个 `answered` 状态，一个 effect 里 `void mutate().finally(() => { if (还挂着) setAnswered(true) })`，再算 `settled = answered && !read.isValidating`。注释也几乎逐字相同。其后对 `SessionChangedError` 的处理各写各的：收集箱的选中与通知的判定把它当“不算失败”（`inbox/content/root.tsx:131`、`workspace-notifications/root.tsx:222`），通知预览对项目的读没有这一句（`workspace-notifications/root.tsx:122-123`、`:130`）。
  - “工作项对调用者终局不可见”是三个条件的或：`verification.isMissing(id)`；`verification.getError(id)` 是 401、403、404；store 里没有它且 `!verification.isUncertain(id)`。`detail-host.tsx:30-33` 一份（决定换一个空的宿主），`detail-input-state.ts:86-96` 一份（决定清掉留着的输入，第三项多一个 `seen`），`inbox/content/root.tsx:138-144` 一份（决定清掉选中并提示）。`[401, 403, 404]` 这组数也写了三遍。
- **代价**：下一次加一种终局（比如一个新的拒绝码，或“已归档且不可见”）时，要改三处；漏掉收集箱那一处，结果是宿主已经清空了输入、页面却还停在这个选中上显示加载。下一次改“自己的读”（比如处理 React 严格模式下的两次读，或给被超过的读一个说法，M7-M8-13 登记的正是这一类）要改四处。
- **建议**：`lib/` 里加一个 `useOwnRead(read)`，给出 `{ settled, error }`，`SessionChangedError` 的规则放在里面一处；`IssueRootStore`（或 `verification`）上加一个 `isUnavailable(id)`，三处都读它。两件都是纯搬移，现有的测试原样能判。工作量 中。
- **裁定核对**：M7-M8-12、-13 登记的是这些读被超过时的行为与缺的测试（排在 v0 后），M7-M8-18 的“网页结构整理十项”里没有这两条重复。没有“各写一份”的裁定。

### S26-05 同一套交互各写一份

- **位置**：
  - 只显示一次的秘密：`components/web-hooks/create-webhook-modal.tsx:61-114`、`components/web-hooks/regenerate-secret-modal.tsx:55-108`、`components/api-token/modal/create-token-modal.tsx:32-104`
  - 评论的提交：`components/comments/comment-create.tsx:103-160` 与 `components/comments/card/edit-form.tsx:97-151`
  - “一次只发一个”：`web-hooks/detail/active-switch.tsx:44-60`、`detail/ping-button.tsx:39-63`、`detail/webhook-edit-form.tsx:81-102`、`delete-webhook-modal.tsx:50-83`，以及上面两个 Webhook 的对话框
  - 离开列表时的焦点：`components/inbox/use-leaving-row.ts:17`、`:35-54` 与 `components/workspace-notifications/sidebar/use-leaving-focus.ts:26`、`:57-96`；`controlOf` 在 `inbox/content/header/detail-focus.ts:16-19` 与 `use-leaving-focus.ts:33-36` 逐字相同
  - 另两处较小：“更早的记录”的翻页（`api-call/call-list.tsx:55-62` 与 `web-hooks/deliveries/deliveries-list.tsx:56-67`）、带计数的页签（`inbox/sidebar/tabs.tsx:40-82` 与 `workspace-notifications/sidebar/tabs.tsx:37-77`）
- **现状与证据**：
  - 两个 Webhook 的对话框主体是同一段：`busy` 状态、`out` ref、`secret` 状态、`phase` ref、卸载时 `phase += 1` 的 layout effect、`close()`、`useKeypress("Escape", …)`、`followInSession` 里按 `phase` 判要不要画。令牌的对话框是同一条规则的另一种写法（`phase` 在渲染时与关闭时加，外加 350 毫秒后清）。规则本身（秘密只属于这一次打开与这个会话，晚到的应答什么都不画）是安全上要紧的一条，现在分在三处。
  - 评论的新建与编辑：两份提交函数从守卫（`current()`、`sending.current`、空评论、编辑器未就绪）、`verifyEditorImages` 与它的三种结局、`input.begin()`、`followInSession` 的 `failed`，到收尾的 `sending.current = false`，逐段相同；不同的只有附件与成功后的回调。两个组件 185 行与 213 行（扫描的线索），各自的 JSX 里输入法的 Enter 守卫、编辑器的 aria 属性、`CommentInputFeedback` 也是两份。
  - `busy` + `out` 这一对在 Webhook 目录里出现六次，形状相同。
- **代价**：下一次改“秘密只显示一次”的规则（比如加一步“我已保存”，或再修一个晚到应答的口子）要改三处，其中两处逐行相同；下一次改评论提交的守卫（比如图片核验多一种结局）要改两处，漏一处就是新建与编辑行为不同。加第四种一次性的秘密要再抄一份。
- **建议**：抽一个 `useSecretOnce()`（给出 `phase` 的闸、`secret`、`show`、`close`），三个对话框用它；评论抽一个 `useCommentSubmit(input, view, images, send)`，两个表单只留各自的收尾；`busy`/`out` 收成一个 `useOneAtATime()`；`controlOf` 与 `nowhere` 放进 `lib/` 一处。不必为了统一去动页签与翻页，那两处够小。工作量 中。
- **裁定核对**：`P4-web-pages-review.md` §7 第 9 条把“所有者的判断三处”“`followed` 两份”交给整审并已收成一处（`ownedBy`、`followedPage`），没有提到对话框。`M7-closeout.md` 的 M7-M8-18 没有这几条。准则 §4 说过度设计同样是问题：这里每一条都已有两到六个真实的使用者，不是为将来留的。

### S26-06 测试：值得，但开头重复、几处重叠、缺两条路

- **位置**：
  - 重复的开头：`workspace-notifications/card/actions.test.tsx:24-73`、`card/snooze-menu.test.tsx:21-70`、`sidebar/leaving-focus.test.tsx:23-72`（扫描：三份各 40 行相同）；`inbox/` 下各测试文件开头的十来行 `vi.mock`（例 `inbox/content/header/triage.test.tsx:46-82`、`inbox/sidebar/sidebar.test.tsx:37-51`、`inbox/root.test.tsx:38-49`）
  - 重叠：`inbox/root.test.tsx:220-328` 与 `inbox/root.data-router.test.tsx:201-299`
  - 没有测试的路：`comments/card/edit-form.tsx:207-219`（冲突）、`:244-259`（取消）、`comments/card/root.tsx:35-49`（进入与退出编辑）、`comments/comment-create.tsx:96-101`（`focusAfterRead`）
- **现状与证据**：
  - 量：本片 517 个用例、631 处 `vi.mock`。`inbox` 源码约 4100 行、测试约 7270 行；`workspace-notifications` 2000 对 4090；`recent-visits` 43 行源码对 388 行测试。
  - 值得的一面：读过的测试都走行为。真的 store、真的 SWR 与路由、假的 nerve（`fake-nerve`），断言的是地址、焦点、发出的请求与提示。标题是完整的句子，读标题就知道规则。路由竞态（`root.data-router.test.tsx` 在两种路由上各跑一遍）、秘密只显示一次、晚到的应答（`lateSettlingsAnswering`）这些正是出过事的地方，有测试挡着。
  - 代价一：每个文件自己把 `@/hooks/store/*`、会话、i18n、toast 一一 `vi.mock` 掉再接到夹具的 store 上。有一处还指到很深的路径（`triage.test.tsx:59` 的 `@/hooks/store/user/user-user-profile`）。挪一个 hook 的文件就要改几十个测试的开头。
  - 代价二：收集箱“守卫拦下之后回到本页再选第一行”在 `root.test.tsx:271-301` 与 `root.data-router.test.tsx:244-275` 各有一格，“没有在途的导航时选第一行”在 `root.test.tsx:156` 与 `root.data-router.test.tsx:278` 各有一格；两个文件现在都用 `createBrowserRouter`，前者是后者的子集。
  - 代价三：写法不齐。`comments/` 的用例标题混着代码式的名字（`data.test.tsx:178` 的 `refusalKeepsInputAndOldSuccessDoesNotClearNewHost`，`reaction.test.tsx:129`、`:148`、`:169`），与其余目录的整句不同。`api-token/` 的两个测试文件与 `home/root.test.tsx`、`home/user-greetings.test.tsx` 还是 M2 时的办法（`renderToStaticMarkup` 加替身控件，`create-token-modal.test.tsx:44-50`），对话框“关了再开不显示上一个令牌”只有 e2e 的 A11 在核。
  - 缺的：评论编辑的取消、冲突提示（`PreservedInput` 在全部单测里没有出现）、`CommentCard` 进入与退出编辑（S26-01 正在这里）都没有格。新建评论之后焦点回到编辑器（`focusAfterRead`）只在假编辑器上断言过（`comments/files.test.tsx:66`）：假编辑器的 ref 在第一次提交时就有，真的编辑器是懒加载、且在首次提交后的 effect 里才建，这条路在真编辑器上成不成立没有任何测试说得出（e2e 的 I11 在评论发出后没有断言焦点）。
- **代价**：见上三条。最实在的是第一条：`hooks/store` 下任何一次改名，本片要动约 150 处 `vi.mock`。
- **建议**：给每个页面夹具一个 `mockSessionStores(tab)`（或让被测组件经 `StoreContext` 取 store，测试只给 context，不再逐个 mock hook；`fake-intake-page.tsx` 已经走了一半）；删掉 `root.test.tsx` 的第二个 `describe` 里与 data-router 文件重合的两格；评论补三格（取消、冲突、再次编辑）；`focusAfterRead` 在 e2e 的 I11 加一句焦点断言。工作量 中。
- **裁定核对**：`M7-closeout.md` 的 M7-M8-12 登记了 `SessionChangedError` 三处没有测试（v0 后），不重复报。夹具与 `vi.mock` 的总体办法是 S34 的题目，这里只记本片的数。

### S26-07 清理项

- **位置与现状**（同类合并，逐条都小）：
  - **名字**。`components/inbox/` 是项目的收集箱（intake），里面的组件一半叫 `Inbox…`（`InboxIssueRoot`、`InboxContentRoot`、`InboxIssueCreateRoot`、`DeleteInboxIssueModal`）一半叫 `Intake…`；而界面上叫 Inbox 的是通知页（`workspace-notifications/sidebar/header.tsx:28-29` 的图标与 `workspace_empty_state.inbox_sidebar_*`）。找“inbox”的人会走错目录。`home/widgets/empty-states/no-projects.tsx` 的 `NoProjectsEmptyState` 其实是“快速上手”清单，有项目时也显示（`:122`）。
  - **新建弹窗里 Plane 留下的写法**（`inbox/modals/create-modal/`）：表单类型借用整个 `Partial<IssueDetail>`，`handleData` 的值类型是所有字段的并（`issue-title.tsx:17-20`）；`defaultIssueData.start_date` 在模块加载时取今天（`create-root.tsx:51`），只用来给截止日期定下限，页面开过夜下限就是昨天；`issue-properties.tsx:34` 的 `minDate?.setDate(minDate.getDate())` 什么都不做；`handleFormData` 用闭包里的 `formData` 而不是函数式更新（`create-root.tsx:108-118`）；`issue-description.tsx:29` 的 `any`；`decline-issue-modal.tsx`、`delete-issue-modal.tsx` 收一个恒为真的 `isOpen` 与 `Partial<IssueDetail>`。
  - **死代码**：`comments/card/display.tsx:165` 把 `readOnlyEditorRef.current` 传给编辑表单，而只读编辑器与编辑表单二选一地画，表单拿到的是一个即将销毁的编辑器，`edit-form.tsx:132` 的 `readOnlyEditorRef?.setEditorValue` 是空转；`comments/quick-actions.tsx:103-123` 读菜单项上从不设置的 `disabled`、`className`、`description`、`iconClassName`。
  - **过期的注释**：三处写着“left to M8”（`inbox/content/root.tsx:97-98`、`inbox/content/header/embed-close.tsx:17-18`、`workspace-notifications/root.tsx:251-252`），而 M8 把它排到了 v0 后（M7-M8-18）；`home/root.tsx:31` 的 `TODO: refactor loader implementation`。
  - **`comments/` 的通用外形**：属性叫 `entityId`、`projectId` 标成可选、操作的类型在 `@nerve/types` 的 `TCommentsOperations`，实现却只认工作项（`use-comment-content.ts:14-28`；`edit-form.tsx:224` 的 `projectId!`），并反过来依赖 `components/issues/` 的 `detail-input-state`、`use-detail-scope`。
  - **渲染时读 ref**：`comments/card/edit-form.tsx:87` 在渲染里读 `editorRef.current?.isEditorReadyToDiscard()`，第一次渲染恒为假，保存的按钮要等下一次重画才可用（Enter 不受影响）。
  - **每次渲染都重建的订阅**：`useRefusalToast` 每次渲染给一个新函数，`inbox/sidebar/list.tsx:81-88` 的 `readMore` 因此每次都是新的，`IntersectionObserver` 每次渲染重建；`inbox/content/header/navigation.tsx:27-44`、`:85-99` 的 `step` 同理，`document` 上的 `keydown` 监听每次渲染重挂。功能不受影响。
- **代价**：读的人被名字与死分支带偏；`inbox` / `intake` 的混用在搜索时最费事。
- **建议**：目录与组件统一成 `intake`；新建弹窗给一个自己的表单类型并用函数式更新；删掉死的 prop 与分支；注释改成指向 M7-M8-18；`comments/` 要么挪到 `components/issues/comments/`，要么把类型收紧。逐条都在一小时内，合起来 中。
- **裁定核对**：界面上没有翻译的英文（`comments/card/display.tsx:125-134` 的 “commented”“(edited)”“at”，`home/user-greetings.tsx:26` 固定用 `en-US` 出星期与日期）已登记为 M1-6（v0 后）；“几分钟前”是英文已登记为 M3-10（v0 后）。这两类不在本条里。

## 4. 架构与 SOLID

**职责划分是清楚的，值得保留的做法有这几条：**

- **状态各有其所。** 收集箱的页签与选中在地址里（Back、Forward 走得通），筛选在布局的 context 里并按页签作键（`inbox/page-state.tsx`），列表在 store 里，读的状态与错误在 SWR 里。通知页同理（`workspace-notifications/page-state.tsx`）。组件显示的总是 store 持有的那份，SWR 只给“为什么读不到”，所以被超过的读不会被当成空列表。
- **选中的端口。** 收集箱的详情区不读页面的状态，只经 `IntakeSelectionPort`（`inbox/content/selection-port.ts`）拿“离开到哪、区域的元素、导航或关闭”。通知页的预览因此能原样嵌入同一个详情（`workspace-notifications/root.tsx:166-174`）。按 `kind` 的分支有八处左右（`use-intake-actions.ts:86-98`、`intake-actions.ts:111`、两个页头、`content/root.tsx:190`）；只有两种宿主时这是合适的，出现第三种宿主时再把分支换成端口上的行为，现在不必动。
- **页面自己的 replace 都过一道闸。** 选第一行、分诊后离开、删除 Webhook 后回列表，都先问路由“此刻是否停在我画出的地址上”（`lib/router-now.ts` 的 `settledAt`、`idle`），不抢用户在途的导航。
- **跟随应答都限在会话里。** 每个写的后续都经 `followInSession`，对话框再加“这一次打开”的闸；秘密不进 store（`store/workspace/webhooks.store.ts:142-145`）。
- **动作模型与画法分开。** `offeredOn`（`inbox/content/header/intake-actions.ts:101-126`）是纯函数，宽、窄两个页头读同一个模型。

**不那么好的：**

- **重复**，见 S26-04、S26-05。
- **几个组件偏大。** `IntakeSelection`（`inbox/content/root.tsx:100-203`，复杂度 21）一个组件里有读、五个来源的终局判断、提示、清选中、画三种状态与弹窗；`CommentCardEditForm`（213 行，复杂度 22）与 `CommentCreateForm`（185 行）见 S26-05。`CreateApiTokenForm`（183 行）、`InboxIssueCreateRoot`（162 行）、`NoProjectsEmptyState`（163 行）是长，但都是一件事，不急。
- **焦点的机制很稠密。** `useIntakeLanding`、`useLeavingRow`、`useDetailFocus`、`useLeavingFocus`、`useNotificationLanding` 五个 hook 各管一段“动作结束后焦点落在哪”，每个都靠几十行注释说明时序（微任务晚于 Headless UI 的归还、被禁用的控件失焦到 body 等）。规则本身是对的、有测试；但它们散在两个目录、彼此按约定的 DOM 标记找对方（`data-intake-row`、`data-intake-primary`、`data-notification-id`、`data-notification-list`），是字符串上的隐性耦合。再加一种“会让行离开列表”的动作时，要读懂全部五个才敢动。
- **依赖方向。** `comments/` 依赖 `components/issues/` 的两个文件，`issues/issue-detail/issue-activity` 又依赖 `comments/`：目录层面是双向的（文件层面没有环）。见 S26-07。

## 5. 测试

总体评价与数字在 S26-06。补几点：

- **有价值的**：`inbox/root.data-router.test.tsx`（两种路由策略下页面的 replace 不抢在途的导航）；`inbox/content/header/triage.test.tsx`（分诊后选中与焦点的去处，按键盘与按指针两种按法）；`workspace-notifications/root.embed.test.tsx`（预览只按自己的读判一次、判后不再读）；`workspace-notifications/sidebar/leaving-focus.test.tsx`（卡片离开列表时焦点的去处，连浏览器把禁用的控件失焦到 body 都模拟了）；`web-hooks/create-webhook-modal.test.tsx` 与 `regenerate-secret-modal.test.tsx`（秘密只显示一次、提示里不带秘密、晚到的应答不画）；`comments/lifetimes.test.tsx`（重读卸载正文后未发的评论与失败的编辑都还在）。
- **夹具**：`fake-intake-page.tsx`、`fake-notification-list.tsx`、`fake-create-modal.tsx`、`fake-detail-region.tsx` 把“开页面、等读、答读”收成几个动词，测试正文读起来像步骤，这是好的。夹具结束时断言“没有任何 `console.error`”（`fake-intake-page.tsx:113-117`）值得推广。
- **替身与真实的差**：`inbox/sidebar/sidebar.test.tsx:78-94` 的 `IntersectionObserver` 替身在 `observe()` 时不回调，真浏览器会立刻回一次当前是否相交；“空页带游标继续读”靠的正是这一次回调，所以这条规则在单测里其实是手动触发的。评论的假编辑器的 ref 时序与真编辑器不同，见 S26-06。
- **放错目录的**：`recent-visits/peek-visit.test.tsx` 测的是 `issues/peek-overview` 不记访问，`profile/profile-page.test.tsx` 与 `profile-route.test.tsx` 测的主要是路由页与工作项布局。不影响价值，找起来绕。
- **没有单测、靠 e2e 的**：`api-token/modal/form.tsx`（有效期的规则只有 `expiry.test.ts` 与 A11）、`api-token/token-list*.tsx`、`profile/sidebar.tsx`、`home/widgets/empty-states/no-projects.tsx`（只在 `home-body.test.tsx` 里作为陪衬）。都是简单的画法，不必补。

## 6. 核过、没有问题的

- **令牌创建后自动下载含原文的 CSV**（`api-token/modal/create-token-modal.tsx:76-100`）：是 `M2-auth/specs/P5-web-account.md:100` 写明的裁定（沿用 Plane），`csvText` 按 RFC 4180 加引号。原文只在对话框的状态里，关闭 350 毫秒后清，重开在渲染时就重置。
- **纯 HTTP 部署下复制秘密**：`copyTextToClipboard` 在没有 `navigator.clipboard` 时走 `execCommand` 的退路（`web/packages/utils/src/string.ts:211-217`，M2 设计写明），复制失败有提示（`hooks/use-copy-link.ts:29-36`）。
- **表单里的“取消”会不会提交表单**：`Button` 的 `type` 缺省是 `button`（`web/packages/propel/src/button/button.tsx:17`），两个暂缓弹窗与令牌表单的取消都不触发提交。
- **编辑器拿到的是不是旧的 `onChange`**：`useEditor` 带了依赖数组，但 `@tiptap/react` 2.26 的回调一律转到最新一份（`dist/index.js:895-903`），所以收集箱新建弹窗里 `handleFormData` 的闭包不会把名字冲掉。`clearEditor()` 缺省不发更新。
- **通知页换选中时浮层会不会停在上一个工作项**：`IssuePeekOverview` 卸载后一个微任务里清掉自己设的 `peekIssue`（`issues/peek-overview/root.tsx:60-68`），新的选中判定之后才再设。
- **SWR 绑定的 `mutate` 会不会写到别的筛选的键上**：`header-options.tsx:62-66` 先比“页面现在显示的筛选”再调，且绑定的 `mutate` 用的是当前的键。
- **已读与未读的竞争**：卡片打开时排一个 `read: true`，动作按钮再排别的，都在 `NotificationChanges` 的一条队列里逐个发（`store/notification/notification-changes.ts:78-104`），应答写进每份持有的列表；“全部已读”也在同一条队列里，之后的第一页重读由 `Reconciled` 把在途的确认补上。读过的不因已读而离开“只看未读”的列表是 R8 的裁定。
- **分诊在途时用户换了选中**：详情按选中、权限代次与登录作键重挂（`inbox/content/root.tsx:77`），旧的动作模型的后续因 `useDetailScope` 失效而不做；`leave` 再比一次“地址选中的还是它”。
- **详情读被拒之后会不会反复选回同一行**：先 `drop` 出所有列表再清选中（`inbox/content/root.tsx:158-159`），页面选的是新的第一行。
- **评论发出后表单被重读卸载、应答晚到**：旧表单的回调因 `current()` 为假不清输入，新表单带着 `unknown` 显示“结果未知、先核对”，不会自动重发。这是 `M5-design.md` §9 P7b 一段写明的“未知写不重发”，不是缺陷；体验上的代价（要点“核对”再“允许重发”才能继续）记在这里。
- **收集箱下一页读失败后没有专门的重试入口**、**嵌入的详情在写后的重读在途或失败时没有 Close**、**通知预览的项目读被超过时停在加载**：三条都已登记（M7-M8-14、-18、-12，v0 后），严重度不必更高，不重复报。
- **Webhook 列表上的开关对非所有者先确认**、**调用日志按令牌筛**：`P4-web-pages-review.md` §7 第 10 条的裁定。
- **上下方向键每按一次是一次 push**：`inbox/content/header/navigation.tsx:21-26` 写明“用户自己的移动是 push”，与点一行一致，是 P5a 的规定。
- **首页的问候在午夜会不会显示 24 点**：Node 24（V8）给 `00`；别的浏览器没有试。

## 7. 复核

复核者没有看过审查过程。三条缺陷类的“一般”（S26-01 至 -03）逐条先只看位置、从代码重新推一遍，再对照记录的说法；三条结构与测试类的（S26-04 至 -06）照它说的场景数了要动几处；S26-07（轻微）不核。路径沿用上文的约定（相对 `web/apps/web/core/`），切片外的写全。

- **跑过的**：`node -e` 用装着的 tailwindcss 4.1.17 把 `opacity-0`、`group-hover:opacity-100`、`group-focus-within:opacity-100` 三个类编成 CSS，并在已有的构建产物 `web/apps/web/build/client/assets/globals-*.css` 里找到同一条规则外面的 at-rule（S26-03）；按清单数了测试一侧 94 个文件里的 `vi.mock`，`diff` 了两份通知测试的开头（S26-06）；`diff` 了两个 Webhook 对话框的主体（S26-05）。
- **没有跑出来的**：S26-01、S26-02 与 S26-03 的“点到透明按钮”这一步。准则 §2 不许前端新增测试文件，已有的测试没有一格走“再次进入编辑”，也没有在触屏上点过；这三条的结论来自读代码。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S26-01 | 成立 | 一般 | 读 | 推不翻。保留格只在宿主结束时清（`components/issues/detail-input-state.ts:138-159`），宿主的 scope 里没有评论的内容，写后的权威重读期间（`isUncertain`）也不换宿主（`components/issues/detail-host.tsx:30-39`）。保存与取消都经 `confirmed` 留下 `{html, baseHTML: html, editing: false}`（`comments/use-comment-input.ts:44-52`，`comments/card/edit-form.tsx:130`、`:253`）；再点“编辑”时 `comments/card/root.tsx:38-47` 只在这一格为空时才取评论现在的 `comment_html`；表单的初值与发出的 `formData` 都是这一格的 `html`（`use-comment-input.ts:9-11`，`edit-form.tsx:79`、`:128`、`:183`）；`html === baseHTML` 时 `conflict` 的第一项为假（`use-comment-input.ts:54`），`edit-form.tsx:89-108` 的守卫全部放行；PATCH 只带 `comment_html`、没有版本前提（`store/issue/issue-details/comment.store.ts:159`），服务端不挡。它还违反一条写明的规则，记录没有引到：`docs/v0/M5-files/specs/P7b-content-lifecycle.md:73`、`:79` 说宿主保留的是“未发送或正在编辑的评论”，且“基准已变化时……不能自动覆盖新正文，该边界也覆盖评论编辑”。触发条件比记录写的还窄一层：写后的重取是增量的，从末页的 cursor 起（`comment.store.ts:47`、`:58`），别端改过的评论要落在这一页里（评论不满一页时是整份），否则本页读不到 B，就只是普通的旧页面覆盖（`docs/v0/plane-diff.md:577` 写明的限制）。只有作者能改，要他自己在别处改过；少见、但无提示地盖掉一次改动，“一般”合适。 |
| S26-02 | 成立 | 一般 | 读 | 事实成立：`comments/quick-actions.tsx:66-83` 的动作直接调 `removeComment`，`components/issues/issue-detail/issue-activity/helper.tsx:71-75` 直接发 DELETE，`canDelete` 对项目管理员为真（`quick-actions.tsx:42-45`）。两处更正。一、“沿用下来没有被讨论过”不对：`docs/v0/M8-open-release/specs/P6-parity.md:153` 与 `docs/v0/M8-open-release/plans/P6-parity.md:172` 明写“网页的评论删除没有确认框，点 Delete 即发”，F14 的页面版是照这个现状写的；`docs/v0/M4-issue-core/M4-design.md:1558`（决策点 8，裁定 B）给管理员加这一项时也没有要确认。这几处记的是现状，不是“不要确认”的裁定，所以仍可报；但它的性质是要负责人定的产品取舍，不是代码走错了路，类别写“缺陷”偏重。二、工作量不止“小”：加确认框要一并改两个点了即删的故事（`e2e/stories/files/f14-deletion-page.spec.ts:58`、`e2e/stories/issue/i11-comments-reactions.spec.ts:242`）。级别维持：误点一次，评论与附件对用户不可找回，改法小。 |
| S26-03 | 成立 | 一般 | 读；编出的 CSS 是跑出来的 | 推不翻。动作容器是 `absolute` 加 `opacity-0`，没有 `pointer-events-none`（`workspace-notifications/card/actions.tsx:73`），在 `group relative` 的卡片里排在不定位的主按钮之后（`workspace-notifications/card/item.tsx:70-80`、`:118`），所以画在主按钮之上并接指针；编出的三条规则里只有 `opacity`，web 的源码里没有任何 `hover: none`、`pointer: coarse` 的处理。跑出来的一处更正：Tailwind 4.1.17 把 `group-hover:opacity-100` 编在 `@media (hover: hover)` 里（`node -e` 编出的与构建产物一致），纯触屏设备上悬停这条规则根本不生效，按钮只在 `focus-within` 时显示；记录写的“按钮在被按下的同时才显出来”只对带悬停的设备成立。后果不变，并且重一点：纯触屏上这三个动作平时看不到，点按不给按钮焦点的浏览器上一直看不到。另：`IconButton` 的 `sm` 是 `size-5`（`web/packages/propel/src/icon-button/helper.tsx:30`，暂缓的按钮同，`workspace-notifications/card/snooze-menu.tsx:42`），区域约 68×20 像素，不是 80×24。已有的测试只断言类名（`workspace-notifications/card/actions.test.tsx:120-123`），挡不住。窄屏是 P4 spec 写明的布局（`docs/v0/M7-collaboration/specs/P4-web-notifications.md:146`），触屏不是 v0 点名的目标，`M8-design.md:667` 的 M3-05 说的是层叠；“一般”合适。 |
| S26-04 | 成立 | 一般 | 读，数了位置 | “自己的读”逐段相同的有五处，不是四处：记录列的四处（`inbox/content/root.tsx:108-125`，`workspace-notifications/root.tsx:106-120`、`:204-219`，`components/views/use-view-page-read.ts:53-71`）之外，`web/apps/web/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout.tsx:66-81` 还有一份（S19 的）。终局的三个条件确是三处（`components/issues/detail-host.tsx:30-33`、`components/issues/detail-input-state.ts:86-96`、`inbox/content/root.tsx:138-144`），`[401, 403, 404]` 写了三遍，三处已有出入（`detail-input-state.ts:94-95` 多了归属与 `seen`）。加一种终局改三处、改读的规则改五处，代价属实；今天行为一致、局部，一般。 |
| S26-05 | 成立 | 一般 | 跑（`diff`）与读 | `diff` `web-hooks/create-webhook-modal.tsx:55-120` 与 `web-hooks/regenerate-secret-modal.tsx:49-114`：不同的只有调的命令、拒绝的去处与文案，`busy`、`out`、`secret`、`phase`、卸载、`close`、Escape 逐行相同。评论的两份提交（`comments/comment-create.tsx:103-160` 对 `comments/card/edit-form.tsx:97-151`）从守卫、图片核验的三种结局到收尾逐段相同，差在附件与成功后的回调。`out` 在 `web-hooks/` 下六处，其中五处带 `busy`（`web-hooks/detail/webhook-edit-form.tsx:81` 只有 `out`）；`controlOf`、`nowhere` 各两份逐字相同（`inbox/content/header/detail-focus.ts:16`、`inbox/use-leaving-row.ts:17`，`workspace-notifications/sidebar/use-leaving-focus.ts:26`、`:33`）。改秘密的规则三处、改评论提交的守卫两处，代价属实。记录里“两个组件 185 与 213 行”是组件函数的长度，文件是 244 与 263 行。 |
| S26-06 | 成立 | 一般 | 跑（计数、`diff`）与读标题 | 测试一侧 94 个文件里 `vi.mock` 正好 631 处，其中对 `@/hooks/store` 的 150 处；`workspace-notifications/card/actions.test.tsx:24-63` 与 `card/snooze-menu.test.tsx:21-60` 逐行相同；`inbox/root.test.tsx:156`、`:271` 与 `inbox/root.data-router.test.tsx:278`、`:244` 是同两条规则。缺口属实：`comments/` 的五个测试文件里没有 `common.cancel`、`PreservedInput`，也没有再次进入编辑的格，`comments/card/` 下没有测试文件；e2e 的 I11、F16 在编辑之后只点保存（`e2e/stories/issue/i11-comments-reactions.spec.ts:190-202`、`e2e/stories/files/f16-content-lifetime-page.spec.ts:201-205`）。只核了数与缺口，没有重读测试正文；“真编辑器上 `focusAfterRead` 成不成立”一句没有核。 |

### 补充发现

没有。核的过程中没有撞见阻塞或重要级的缺陷。
