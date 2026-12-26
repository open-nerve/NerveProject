# S34 前端单元测试的设计（横切）

路径缩写：`W` = `web/apps/web`，`C` = `web/apps/web/core`。

## 1. 范围与读法

**范围**（这一片没有清单文件）：`web/` 下全部单元测试与它们的支架。

- 测试文件 724 个：`*.test.ts(x)` 723 个、130443 行，另有 `web/packages/api-client/test/client.test.mjs`。
- 支架：`fake-*` 75 个、8656 行（`W` 74 个，`web/packages/editor` 1 个），`W/transfer-proxy.fixture.ts`，`web/packages/editor/src/editor-test-fixture.ts`；两份 `vitest.config.ts` 与 `vitest.setup.ts`。

**读法分三层，照实写：**

1. **全量靠脚本统计**（724 个测试文件与 75 个支架逐个解析，脚本只在临时目录，不入库）：每处 `vi.mock` 的目标与工厂的写法；每个文件的环境（`@vitest-environment jsdom`）、渲染方式（`createRoot`、`renderToStaticMarkup`、不渲染）、是否经由真的 `RootStore` 或 `FakeNerve`（沿 `fake-*` 的导入闭包按路径解析）；用例声明、名字、选择器与断言的写法；拷贝段（`clones.py` 的口径只取测试与支架重跑一遍，并把重复的行分了类）。
2. **人工读**：两份 vitest 配置与 setup 全读；支架全读 21 个（`C/lib` 的 8 个、`C/lib/auth` 的 `fake-nerve`、`fake-tab`、`fake-time`，`C/store` 的 `fake-root`、`fake-queue`、`issue/fake-issues`、`user/fake-permissions`，`C/hooks/store/fake-store-hooks`，`cycles/fake-cycle-pages`、`kanban/fake-kanban`、`comments/fake-comment-editor`、`issue-modal/fake-dialog`、`common/fake-quick-actions`），另读了 4 个的一部分（`fake-body-images`、`fake-planning-page`、`fake-issue-properties`、`issue-modal/fake-form`）。测试文件全读 5 个（`issues/assignee-changes`、`workspace/delete-workspace-modal`、`hooks/use-refusal-toast`、`hooks/store/use-issues`、`labels/label-drag-n-drop-HOC` 的前 125 行即全部搭建），读了开头 60–140 行与全部用例名的 16 个（`base-issues.store`、`inbox/…/triage`、`(projects)/sidebar`、`cycles/actions-host`、`issue-modal/draft`、`issue-layouts/list-data`、`kanban/drop`、`use-project-fetch`、`notification.store.changes`、`issue-list.service`、`settings/…/security`、`ui/modal-core`、`autosave`、`editor-lifecycle`、`api-call/call-list`、`inbox/sidebar/sidebar`）。为追根因读了生产侧的 `C/lib/store-context.tsx`、`C/lib/auth/api-client.ts`、`use-session.ts`、`C/lib/in-session.ts`、几个 store hook、`use-platform-os.tsx`、`W/app/routes.ts`、`vite.config.ts`、各包的 `tsdown.config.ts`。
3. **借前两批的记录**：S18–S31 十四份记录的第 5 节、15 条测试类发现与它们的复核全读；凡引用都注明出处，其中我自己重核过的写“核过”。

没有读的：其余约 700 个测试文件只经脚本与各片的记录。这一片的结论是“整体怎样、根因在哪”，单个文件的毛病以各片为准。

**跑过**（都是已有的单个文件，`W` 下 `pnpm exec vitest run <文件>`，全部通过）：`assignee-changes.test.tsx`（2 条声明，实际 14 条）、`cycle.store.test.ts`、`inbox/…/triage.test.tsx`、`delete-workspace-modal.test.tsx`、`use-refusal-toast.test.ts`、`base-issues.store.test.ts`（83 条）、`cycles/modal.test.tsx`、`list-data.test.tsx`、`issue-modal/draft.test.tsx`。另对本工作区里已有的构建产物（`W/build`、各包的 `dist`）做了字符串搜索。

## 2. 结论

前端单测的主体是好的：约八成用例要么不渲染、直接对着真的 store 与一个逐请求应答的假 HTTP（`FakeNerve`），要么在 jsdom 里挂真的组件树加真的 store，断言发出的请求、页面、焦点与提示；没有快照、没有跳过的用例、没有真实等待，空转的断言只有个位数。“3700 处 `vi.mock`”听起来像在测替身，实际上一半以上是同样几行“环境缝”，以替身为主的测试约占文件的 17%、用例的 13%。

最要紧的三件事：第一，**边界上的替身没有与真实件对照**——编辑器有九种互相矛盾的替身，日期范围、假 nerve 的回声、手写的 store 也各写各的；本次审查里六个“重要”缺陷正好各藏在一个替身背后（S34-01）。第二，**两个导入即有副作用的单例模块逼出了一半的 `vi.mock`**，又没有共用的挂载工具与全局 setup，于是每个新测试先抄几十行（S34-02、S34-03）。第三，**三代写法并存而没有一份常设的约定**，总体设计 §8.1 仍写前端单测只管 store 与工具函数（S34-04）。

在这套测试上继续迭代是放心的；先把 S34-01 随那六个缺陷的修复一起做掉，其余按第 5 节末尾的先后顺手做。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S34-01 | 重要 | 测试 | 中 | 边界上的替身没有与真实件对照（行为没有契约、形状不受类型检查）：编辑器有 9 种互相矛盾的替身，日期范围 18 个文件各替一遍；本次审查 6 个“重要”缺陷各藏在一个替身背后 |
| S34-02 | 一般 | 架构 | 高 | `api-client.ts` 与 `store-context.tsx` 导入即有副作用，`StoreContext` 又与单例同在一个模块：约 1900 处“环境缝”与 739 处逐个替 store hook 的 `vi.mock` 由此而来，同一个缝有 25 种写法 |
| S34-03 | 一般 | 测试 | 高 | 没有共用的挂载与查询工具、全局 setup 只有一行：`createRoot` 的搭台 258 个文件各写一遍，`button()` 定义了 54 次（至少 8 种语义），拷贝行里 44% 是前言与搭台 |
| S34-04 | 一般 | 测试 | 高 | 三代写法并存而没有常设的约定：静态渲染加收 props 的替身 53 个文件、把 hook 当普通函数调 23 个、`vi.mock("react")` 4 个；总体设计 §8.1 还写前端单测只管 store、令牌管理器与工具函数 |
| S34-05 | 一般 | 测试 | 中 | `fake-*` 一个前缀装四种东西、与源码同目录，没有“生产代码不得导入”的守卫：8 个模块替身与真模块导出同名且不依赖 vitest，导错了类型检查与该组件的单测都照过 |
| S34-06 | 一般 | 测试 | 中 | 单测与 e2e 的分工没有成文：应答的状态机两边各测一遍，而“真实的第三方控件 × 边角”“表单的字段规则”“`isMobile` 分支”两边都没有 |
| S34-07 | 轻微 | 清理 | 高 | 可读性与脆点的合并项：约 200 个用例名是驼峰标识符或评审编号；41 个文件用 Tailwind 类名当选择器；6 份类型测试的运行期断言是空的；3 处过期的说明与 3 处无效的环境注释 |

### S34-01 边界上的替身没有与真实件对照

- **位置**：
  - 编辑器（`@/components/editor/*` 在 33 个测试文件里被替 35 处，支架里另有 1 处）：`C/components/issues/autosave.test.tsx:17-20`（`useEffect` 跟着 `initialValue` 换）；`C/components/issues/editor-lifecycle.test.tsx:42-45`（注释写“照编辑器的契约”，不跟）；`C/components/issues/issue-modal/draft.test.tsx:79-90`、`base.loading.test.tsx:108`（`value={props.initialValue}`，完全受控）；`C/components/inbox/modals/accept.test.tsx:85-91`（只取第一次）；`C/components/issues/issue-modal/fake-form.tsx:90-103`（跟 `props.value`）；`C/components/issues/issue-modal/fake-dialog.tsx:17-22`（恒可丢弃的空文本框，7 个文件用）；`C/components/comments/fake-comment-editor.tsx:30-48`；`C/components/issues/editor-status.test.tsx:29`；`C/components/core/description-versions/modal.test.tsx:18`。
  - 日期范围：`@/components/dropdowns/date-range` 在 18 个测试文件里被替，例 `C/components/cycles/progress-sidebar/sidebar-header.test.tsx:44-49`。
  - 假 nerve：`C/components/issues/fake-body-images.tsx:44-47`（PATCH 原样回写）；`C/lib/auth/fake-nerve.ts:111`（`json(status, body: unknown)`）。
  - 手写的 store：`C/components/cycles/fake-cycle-pages.tsx:25`、`fake-transfer-pages.tsx:26`、`progress-sidebar/fake-sidebar.tsx:19`；`C/components/modules/fake-module-pages.tsx:25`、`progress-sidebar/fake-sidebar.tsx:22`。
  - 被替掉的纯函数：`C/components/api-call/call-list.test.tsx:34-39`、`C/components/web-hooks/deliveries/deliveries-list.test.tsx:43`。
  - 浏览器对象：`C/components/inbox/sidebar/sidebar.test.tsx:78-94`（`IntersectionObserver` 从不回调）对 `C/components/issues/issue-layouts/list-data.test.tsx:31-41`（一 `observe` 就回调“可见”）。
  - 形状：`C/components/issues/issue-modal/draft.test.tsx:52-54`；`C/components/issues/assignee-changes.test.tsx:42-47`。
- **现状与证据**：
  1. **同一件东西有多份互相矛盾的替身。** 带行为的编辑器替身数得出 9 份，对“`initialValue` 变了之后显示什么”有三种回答（跟、不跟、完全受控），对“何时可丢弃”有两种（恒真、由测试给）。它们没有一份对照过真的 `@nerve/editor`，而真的编辑器在 jsdom 里是挂得起来的：`autosave-races`、`body-images`、`content-copy`、`draft-files`、`create-root.files` 五份测试直接把懒加载换成 `editor-implementation`。`fake-dialog.tsx:2-3` 写的“jsdom has no … editor”已经不成立。
  2. **替身给出真实件从不给的输入。** S25-05 的复核用真的 `react-day-picker` 证了：空范围上点一天，真日历给的是 `{from, to}` 同一天；替身只是一个记下 props 的按钮，由测试直接调 `onSelect({ from })`（`sidebar-header.test.tsx:88,158-168`、`C/components/modules/progress-sidebar/sidebar-changes.test.tsx:257-267`），两条“等另一天”的用例钉住的是不会发生的输入。
  3. **替身比真实件听话。** 假 nerve 把 PATCH 的请求体原样回写，真的 nerve 会净化与修剪（S29-10）；假评论编辑器每次按键调当前渲染的 `onEnterKeyPress`，真的只取建成那一次的（S30-12）；手写的迭代 store 只做真 store 今天做的事，没有工作项列表（S25 第 5 节）。
  4. **本次审查里藏在替身背后的缺陷**（都已由各片的复核确认）：S23-01（`autosave.test.tsx` 的假编辑器）、S25-08（日期范围的替身）、S25-01（手写的迭代 store）、S29-01（假 nerve 的回声）、S30-03（假评论编辑器）、S31-01（`renderFormattedDate` 被替成 `date(${at})`）——六个都是“重要”；另有 S23-03、S25-03、S28-02 三个“一般”同理。它们所在的测试文件全绿。
  5. **形状也没有人管。** 3700 处 `vi.mock` 全是 `vi.mock("路径", 工厂)`，工厂的返回值不对照真模块；没有一处用 `vi.mock(import("…"), 工厂)`（本仓库的 vitest 4.1 对这一种把返回值约束为 `Partial<模块>`）。`draft.test.tsx:53` 给 `useIssuesActions` 的还是改名之前的 `createIssue`（生产取 `createIssueAsGiven`，`C/hooks/use-issues-actions.tsx:49,191`），测试照绿（S24-08，核过）。组件替身的 props 有的取自真组件（`ComponentProps<typeof …>` 113 处），有的手写（如 `assignee-changes.test.tsx:43`）。假 nerve 的 2xx 应答里约 850 处是内联的对象字面量，类型是 `unknown`，契约加字段时不会红。
- **代价**：下一次改编辑器对外的约定（回调何时生效、`initialValue` 的语义、可丢弃的时机），要逐个判断 9 份替身各自该不该跟着改，而任何一份不改测试都不红；下一次再出一个“真实件与替身不同”的缺陷，仍然只有 e2e 或人能看见。后端对同一类问题有成文的办法（总体设计 §8.1 的“端口契约测试：同一个端口的每种实现都跑同一套测试”），前端的替身没有对应的东西。
- **建议**（工作量 中；前两步随那六个缺陷的修复做，各是小）：
  1. 每个边界留**一份**替身，放在被替的东西旁边：编辑器一份（`C/components/editor/` 下，语义写在文件头），日期范围一份，其余测试改用它。
  2. 给这两份各写一个**对照测试**：同一张小表（挂载、换 `initialValue`、按 Enter、清空；空范围点一天、再点一天、完整范围点起点）分别对真实件与替身跑，回调的参数与次序要相同。真编辑器按上面五份测试的办法挂。
  3. `FakeNerve` 的夹具给会被服务端改写的字段一个改写钩子（`fake-body-images.tsx` 的 `control.patch` 已经是可换的），自动保存的测试至少各有一条“回答不等于请求”的用例。
  4. 不替纯函数：`renderFormattedDate` 这类用真的，测试自己钉时区（`vi.stubEnv("TZ", …)`，已有 12 个文件这样做）。
  5. 手写 store 的那十来份测试不必重写；关键的写（转移、改日期）各补一条真 store 的用例（S25 已建议）。
  6. 新写的工厂优先用 `vi.mock(import("…"), …)`；先把 `draft.test.tsx:53` 清掉。
- **裁定核对**：总体设计 §8.1 的契约测试只列了后端端口。M4 P15 spec `:155` 写“复用 FakeNerve、issueStoreTab……不复制服务世界”，M8 P5 spec `:324` 写两种竞态“以 hook 与 store 一起渲染证”，都没有允许各测试自写编辑器或日期控件的替身，也没有规定替身要对照。M3 P9 spec `:38` 定的是控件替身 `fake-controls`（见 S34-04），不是这里说的这些。把握写“中”：事实与数字是数出来的、六个缺陷各有复核；“有了对照就拦得住”是推断。

### S34-02 两个导入即有副作用的单例模块逼出一半的 `vi.mock`

- **位置**：`C/lib/auth/api-client.ts:42-56`（模块顶层建 `TokenManager`、读 `localStorage` 与 `navigator`、挂 `storage` 监听、`void tokenManager.start()`）；`C/lib/store-context.tsx:19-25`（顶层 `new RootStore(apiFor(loginId))`）、`:62-66`（顶层订阅；`StoreContext` 的默认值就是那个单例）；经它们进来的：`C/lib/in-session.ts:6`（生产里 100 个文件导入）、`C/store/user/index.ts:20`、`C/lib/auth/use-session.ts:7`；直接取单例的：`C/components/issues/issue-layouts/group-columns.tsx:15`、`C/store/command-palette.store.ts:14`。测试一侧的样子：`C/components/issues/issue-layouts/list-data.test.tsx:55-83`、`C/components/issues/fake-issue-properties.tsx:16-33`、`W/app/(all)/[workspaceSlug]/(projects)/sidebar.test.tsx:28-53`、`C/components/issues/issue-layouts/kanban/fake-kanban.tsx:30-39,228`。
- **现状与证据**：测试文件里的 `vi.mock` 按目标分（脚本逐处解析，共约 3700 处、356 个不同的目标）：

  | 类 | 处数 | 占比 | 是什么 |
  |---|---|---|---|
  | 环境缝 | 1904 | 51% | `@/lib/auth/api-client` 417（415 个文件）、`@nerve/i18n` 398、`@/lib/store-context` 306、`@nerve/propel/toast` 275、`@/lib/auth/use-session` 183、`react-router` 142、拖拽库 69、`render-if-visible-HOC` 63、`use-platform-os` 45 |
  | store hook | 739 | 20% | `@/hooks/store/*` 27 个模块，266 个文件；最多的是 `user` 145、`use-project` 103、`use-member` 91 |
  | 兄弟组件与相对路径的模块 | 752 | 20% | 约 400 处替成 `() => null`，约 250 处替成简化的 DOM，约 60 处收 props |
  | 其余 | 约 310 | 9% | 应用内别的 hook 与 lib 150、UI 包 146、第三方 12 |

  - 任何导入图里碰到 `in-session.ts`、`use-session.ts` 或真的 `RootStore` 的测试都得先替掉 `api-client`，否则 node 环境里一导入就读 `localStorage`。`api-client` 的替身有 25 种写法（182 处是 `{ tokenManager: { state: { loginId } }, publicClient: {} }`，96 处导入 `fake-tab`，84 处是空的 `tokenManager`）；其中 23 处带着 `subscribe` 或 `start`：导入图里有模块在导入期多读一个成员，替身就得逐个文件补。
  - store hook 都只是 `useContext(StoreContext)` 取一个字段（`C/hooks/store/use-project.ts:13-17`），本可以用一个 Provider 把真的 `RootStore` 给下去。但 `StoreContext` 住在有副作用的模块里，测试只好连模块一起替：有 70 个测试与支架文件在替身里自己 `createContext` 再包 Provider（`fake-kanban.tsx:30-35,228`），266 个文件逐个替 hook 模块（有的文件两种都用）。739 处里约三分之一只是把 hook 自己那一行映射再抄一遍（`useProject: () => tab.app.projectRoot.project` 35 处，对 `use-project.ts:16`），约三分之一是内联的字面量替身，其余指向测试自己持有的对象或共用的支架。
- **代价**：新写一个页面级的测试，第一条用例之前先抄 6–15 行缝（`list-data.test.tsx` 是 110 行前言）；`in-session.ts` 或 `store/user` 在导入期多读 `tokenManager` 的一个成员，要去补最多 266 个内联替身；挪一个 store hook 的文件最多动 145 个测试（S26-06 在一片里数出 150 处）；组件多用一个 hook，测试以一条与本意无关的报错失败，再加一行 `vi.mock`。提交历史里还没有一次改到 25 个以上测试文件的提交，所以这是每个新测试都在付的小额成本，不是已经发生的大返工。
- **建议**（工作量 中；属 S17 的题目，这里只量它在测试上的代价）：
  1. 把 `StoreContext` 挪进一个没有副作用的小模块，默认值 `undefined`（33 个 hook 已经在判 `context === undefined`）；`store-context.tsx` 只留单例与 `StoreProvider`。真 store 的测试从此包一层 Provider 即可，不再替 `store-context`，也不再逐个替 hook。动手之前先确认没有组件在 `StoreProvider` 之外读 store（`W/app/root.tsx` 的 `ErrorBoundary`、`HydrateFallback` 与两处拖拽预览的独立 `createRoot` 读下来都不读）。
  2. `tokenManager` 改成由入口显式启动（`entry.client.tsx` 调一次），`in-session.ts` 经一个可在测试里设定的取值读会话；规则“会话在应用加载时定一次、先于 stores”不变。
  3. `group-columns.tsx:15` 改为从调用者接 store（S22-09 已建议）。
  做完第 1 步，新测试可以立刻用；旧的随手迁，不必成批改。
- **裁定核对**：M2 设计 7.1（`M2-design.md:1260-1266`）把令牌管理器与 `apiFor` 放在 `api-client.ts`，总体设计 7.7 列了这几处代码的位置；规定的是会话与 store 的关系，没有规定要在模块顶层执行。S19-07、S22-09 记过同一处的局部表现。

### S34-03 没有共用的挂载与查询工具，全局 setup 只有一行

- **位置**：`W/vitest.config.ts:22-23`、`W/vitest.setup.ts:1-7`（只补 `HTMLCanvasElement.getContext`）；搭台的典型 `C/components/cycles/actions-host.test.tsx:46-71`；各写各的查询 `C/components/common/fake-quick-actions.tsx:11,59-63`、`C/components/issues/issue-layouts/roots/fake-planning-page.tsx:224-323`；多余的替身 `C/hooks/use-platform-os.tsx:12-38`；大文件 `C/store/issue/helpers/base-issues.store.test.ts`（1640 行）。
- **现状与证据**：
  - 没有用 Testing Library，也没有自己的一份：`createRoot(` 出现在 258 个测试文件与 14 个支架里，`IS_REACT_ACT_ENVIRONMENT` 297 个文件，`ResizeObserver` 的桩 113 个，`getAnimations` 的桩 93 个，`IntersectionObserver` 的桩约 20 个（三种行为）。
  - 查询与操作的小函数逐文件重写：`render` 125 个文件、`button` 54 个（按 `textContent` 全等、去空白、`aria-label ?? 文字`、`aria-label || 文字` 等至少 8 种语义）、`settle` 50 个（`advanceTimersByTimeAsync` 的 50 与 100 两种）、`press` 31、`submit` 21、`escape` 20、`click` 20、`dialog` 18、`fill` 与 `type` 各 15。
  - 逐字相同的一行：`vi.mock("@nerve/i18n", () => import(…))` 394 处，`vi.mock("@nerve/propel/toast", () => import(…))` 273 处。
  - `use-platform-os` 的替身（连支架共 47 处）里 42 处是 `{ isMobile: false }`，与真模块在 node 与 jsdom 下的结果相同（`use-platform-os.tsx:12-19`：没有 `window` 或 UA 不含移动设备的名字时就是 `false`），是跟着前言抄来的（读代码推出，没有去掉实跑）。
  - 拷贝：以 14 行窗口，测试与支架 98120 行里重复 4113 行（162 个文件），其中 `vi.mock` 行 793、搭台与收尾 999，合计 44%；窗口缩到 8 行，重复 9762 行（10%）、406 个文件。余下的是成对的套件（迭代与模块、项目视图与工作区视图、详情与速览的属性面板），各片已报（S19-04、S23-09、S25-02、S29-13）。
  - “超大测试文件”不是普遍问题：800 行以上只有 3 个（`base-issues.store.test.ts` 1640、`issue-changes.test.ts` 990、`issue.store.test.ts` 802），500–799 行 6 个，中位数 156 行。反过来单个文件的固定开销不小：跑过的 9 个文件里，除一份不经 store 的 hook 测试外，导入用 0.7–2.9 秒、用例本身 0.02–1.1 秒（`base-issues.store.test.ts` 83 条用例只用 0.14 秒，导入 1.05 秒）。
- **代价**：换一个公共依赖（例如 i18n 替身换路径、给 jsdom 再补一个桩）要动几百个文件；同名的 `button()` 在不同文件里语义不同，把一条用例从一个文件搬到另一个可能悄悄换了含义；新测试的作者抄漏一行，得到的是不相干的报错。
- **建议**（工作量 中，可分步）：
  1. 一份 DOM 工具（建议 `W/testing/dom.ts`，不在 `core/` 下，免得“生产范围”的守卫扫到）：`mount`/`unmount`、`settle`、按可及名取 `button`/`dialog`/`menuitem`、`press`/`type`/`escape`/`clickOutside`，连同 jsdom 缺的那几个桩。要不要直接引入 `@testing-library/react` 是加依赖的事，请负责人定；不引入就照 `fake-quick-actions.tsx` 与 `fake-intake-page.tsx` 已有的词汇收成一份。
  2. `setupFiles` 里放 i18n 与 toast 两条替身；个别要真模块或要 `fake-i18n-values` 的文件自己再写一条（先在两三个文件上试过覆盖的次序再铺开）。
  3. `fake-intake-page.tsx:76-117` 那种“显式安装、结束时断言没有 `console.error`”的夹具是该推广的样子。
  4. 大文件只拆那三个，按主题各拆成三四份并共用一个本地的辅助文件（`base-issues.store.test.ts:25-80` 的 `load`、`accept`、`whole` 与 `issue-list-catalog.test.ts:18` 已是同一段）；不要拆得更碎，每多一个文件就多一次整棵 `RootStore` 的导入。
- **裁定核对**：没有文档规定不用 Testing Library 或规定各文件自写搭台。`P7c-measure-agpl-review.md` §7 已登记 `filter.store.test.ts` 的冷导入贴近 5 秒期限，这里不重复报，只指出同一个固定开销是拆文件时要算的账。S22-09、S25 第 5 节、S26-06、S28 第 5 节、S29 第 5 节各在本片数过，这一条是它们的合并。

### S34-04 三代写法并存而没有常设的约定

- **位置**：`docs/v0/v0-design.md:673`；第一代的支架 `C/lib/fake-controls.ts:6-11`、`C/lib/fake-form.ts:23-38`、`C/lib/fake-session-swr.ts:6-9`、`C/hooks/store/fake-store-hooks.ts:6-10`；`C/components/labels/label-drag-n-drop-HOC.test.tsx:10-16,29-62`、`C/components/project/archive-restore-modal.test.tsx:26`、`C/hooks/store/use-issues.test.ts:22`、`C/hooks/store/use-page-issue-filters.test.ts:19`；`C/hooks/use-refusal-toast.test.ts:11,36` 对 `C/hooks/use-refusal-toast.ts:28-34,40-47`；`C/components/settings/profile/content/pages/security.test.tsx:29,38-42`。
- **现状与证据**：按写法分（脚本分类，各行略有重叠）：

  | 写法 | 文件 | 用例声明 | 说明 |
  |---|---|---|---|
  | A 不渲染：store、lib、services、纯函数 | 241（33%） | 1757（40%） | 148 个文件一处 `vi.mock` 也没有；其余只挡 `api-client` 与 `store-context` |
  | B jsdom 里挂真的组件树，且有真的 `RootStore` 或 `FakeNerve` | 323（45%） | 1961（44%） | 其中 54 个文件替了 5 个以上兄弟组件，13 个的主数据是手写的 store |
  | C jsdom 里挂真的组件树，没有真 store 与 HTTP | 82（11%） | 402（9%） | 以纯界面组件为主；33 个带 store hook 的替身 |
  | D `renderToStaticMarkup` | 53（7%） | 183（4%） | 27 个配 `fake-controls`（控件只记 props、不渲染） |
  | E 把 hook 当普通函数调 | 23（3%） | 119（3%） | 文件头自己写着 “runs as a plain function” |
  | F `vi.mock("react")` | 4 | 12 | 两份自己实现 `useState`/`useEffect` 的语义，两份把 `useContext` 换成常量 |

  以替身为主的（D、E、F，加 C 与 B 里靠 store 替身的）约 120 个文件（17%）、约 580 条声明（13%）。
  - 第一代（M3）是成文的：`M3 P9 spec :38`“组件的测试照 P8b 的写法：服务端渲染，控件换成 `fake-controls`”。当时应用的 vitest 没有 DOM（`label-drag-n-drop-HOC.test.tsx:11` 还这样写）。M4 起逐文件用 `// @vitest-environment jsdom`（现在 410 个文件），原因已经不在。
  - 第一代的代价各片报过，这里只各举一例并核过：静态渲染看不到提交之后的界面，`security.test.tsx` 把 react-hook-form 换掉后直接把三个密码交给提交回调，`security.tsx:113-119` 的按钮禁用规则不在场（S27-08）；`useRefusalToast` 的测试直接调 `useRefusalToast()(error)`，它因此不能含任何真的 React hook，同文件里用了 `useCallback` 的 `useJoinRefusalWarning` 就没有这样的测试（S19-09、S28-10）；`label-drag-n-drop-HOC.test.tsx` 测的是“这个 HOC 在测试自己写的 React 模型下的行为”（S28-10）。
  - 新一代内部也有两种接 store 的办法（Provider 对逐个替 hook，见 S34-02）与两种数据来源（真 store 对手写 store）。
  - 总体设计 §8.1 的那一行仍是“前端单元测试：store 的状态逻辑、令牌管理器、工具函数”；组件与页面这一层（B、C、D 共 458 个文件）是各阶段的 spec 各自约定出来的，找不到一份现行的、跨阶段的写法说明。
- **代价**：新写测试的人照哪一份抄，取决于他先打开了哪个文件；第一代的测试在不改行为的重构下会红（给 hook 加一个 `useCallback`、调换两个输入框），在行为真错时又可能不红。
- **建议**（工作量 小，迁移随手）：写一页现行的约定并把 §8.1 那一行改成实际的样子。内容建议：默认是 jsdom、真的 `RootStore`、`FakeNerve`、Provider；替身只用在列明的边界（编辑器、日历、拖拽的落点、布局与可见性）；hook 经一个探针组件渲染；支架的命名与位置（S34-05）。旧写法不成批重写，再动到时改；先改 4 份 `vi.mock("react")`。
- **裁定核对**：`M3 P9 spec :38`、`P11 spec :39,99`（`fake-form` 是裁定 T7-b 把三份替身合成一份的结果）定了第一代的写法，没有权衡过 jsdom 可用之后的去留。“换账户之后迟到的回答”在 41 个文件里各证一遍（`lateSettlings`）是 `P9 spec` 第 3 节裁定 P2 的条件，不算重复，不报。

### S34-05 `fake-*` 混在源码目录，没有“生产代码不得导入”的守卫

- **位置**：与真模块导出同名、且自己不导入 vitest 的模块替身：`C/lib/fake-i18n.ts:10`、`C/lib/fake-i18n-values.ts:10`（`useTranslation`），`C/lib/fake-toast.ts:16-20`（`setToast`、`TOAST_TYPE`），`C/lib/fake-profile-image.ts:5`，`C/lib/fake-session-swr.ts:26`，`C/lib/auth/fake-tab.ts:15`（`tokenManager`），`C/lib/fake-controls.ts:90-161`（`Input`、`Button`、`Tooltip`、`ModalCore` 等），`C/hooks/store/fake-store-hooks.ts:56-130`（`useWorkspace`、`useProject` 等九个）。导入时就注册东西的支架：`C/components/issues/issue-modal/fake-form.tsx:31-127`（22 处 `vi.mock`）、`C/components/issues/fake-issue-properties.tsx:1,16-33,55,83`、`C/components/issues/issue-layouts/calendar/fake-calendar.tsx:1,74,87`、`C/components/issues/issue-layouts/kanban/fake-kanban.tsx:1,30-60,73,107`、`C/components/inbox/modals/create-modal/fake-create-modal.tsx`、`C/components/inbox/content/fake-detail-region.tsx:117,150`、`C/components/inbox/fake-intake-page.tsx:58`。工具的口径：`tools/keywords.json:2197`、`:3877`，`tools/i18n-keys.mjs:155`；`.oxlintrc.json:235`（`no-restricted-imports` 只管 `swr`）。
- **现状与证据**：
  - **会不会进生产包：不会。** 路由是显式列的（`W/app/routes.ts`，不是按文件约定）；生产文件里没有一处导入 `fake-*` 或 `vitest`（全量 grep）；本工作区已有的 `W/build` 与各包的 `dist` 里搜不到支架里的字符串（`nerve.test`、`the store under test read`、`timed out waiting for`、`opaque-next` 等 13 个）；各包只从 `src/index.ts` 打包；knip 是门禁，没有测试用到的支架会被报出来（现在 75 个都有测试在用）。
  - **但没有东西拦着它进去。** `.oxlintrc.json` 的 `no-restricted-imports` 只有管 `swr` 的一条（`:235-253`），`tools/keywords.json` 的 93 条规则里没有一条管“非测试文件导入 `fake-*`”。75 个支架里 37 个不导入 vitest，被生产代码导入也能编译、能打包。上面八个还与它们替的真模块导出同名：编辑器的自动导入给 `useTranslation`、`setToast`、`useProject` 时会把它们列出来。
  - `fake-` 一个前缀装了四种东西：替掉一个模块的替身（`fake-i18n`、`fake-controls`）、数据的造法与装载（`store/**/fake-*.ts` 的 `projectOf`、`loadProjects`）、边界的假实现（`fake-nerve`、`fake-browser`、`fake-time`）、页面一级的夹具（`fake-kanban`、`fake-intake-page`）。被 544 个测试用到的 `fake-nerve.ts` 与 `fake-time.ts` 住在 `C/lib/auth/`，文件头还写着“for the auth tests”；`C/lib` 的测试反过来依赖 `C/store` 下的造法（S18-05）。
  - 5 个支架在被导入时注册 `vi.mock`（共 55 处），5 个在顶层注册 `beforeEach`/`afterEach`；它们必须先于被测模块导入。现在的使用方都把它们放在被测模块之前（脚本按导入次序核过，测试也都通过），但没有任何地方写明，格式化工具也不管导入的次序（S22-09、S24-08 已报，P14 的阶段记录里出过一次）。3 个支架的第一行是 `// @vitest-environment jsdom`，这个注释只对测试文件有效。
  - 工具把支架当不当源码，三处三种口径：`keywords.json:3877` 只排 `/fake-*.ts`（不排 `.tsx`），`i18n-keys.mjs:155` 排所有 `fake-` 前缀，`keywords.json:2197` 等“生产范围”的规则只排 `.test.`，支架照样被扫。
- **触发条件与后果**：有人（或自动补全）在一个组件里从 `@/lib/fake-toast` 导入了 `setToast`。类型检查通过（形状相容时）；这个组件的单测把 `@nerve/propel/toast` 换成同一个 `fake-toast` 再读 `toasts`，照样绿；生产里这条提示不显示，只有断言了这条提示的 e2e 能发现。现在没有一例，属于少见条件。
- **建议**（工作量 小）：加一条守卫——非 `*.test.*`、非 `fake-*` 的文件不得导入路径里带 `/fake-` 的模块、不得导入 `vitest`（`keywords.json` 加一条，或 oxlint 的 `no-restricted-imports` 配 `overrides`）；去掉三处无效的环境注释；带 `vi.mock` 的支架在文件头写明“必须是第一个 import”，新写的改成显式的安装函数。命名按角色分开、通用的那几份搬到 `W/testing/` 可以放进 S34-03 的那一步一起做，不急。
- **裁定核对**：`fake-*` 与源码同目录是 M2 起的惯例，没有文档规定；S22-09、S24-08 各记了本片的实例，工具口径的一半交给 S36。

### S34-06 单测与 e2e 的分工没有成文

- **位置**：两边各测一遍的例：`e2e/stories/files/f16-content-lifetime-page.spec.ts:360,795` 对 `C/store/asset/content-reads.test.ts:160,178`；`e2e/stories/planning/g3-change-cycle-page.spec.ts:69`（“a deletion refused leaves its dialog open, one under way cannot be dismissed”）对 `C/components/cycles/actions-host.test.tsx`。两边都没有的例：`C/components/settings/profile/content/pages/security.tsx:113-119` 对 `security.test.tsx:38-42` 与 `e2e/stories/identity/a7-change-password.spec.ts`；`C/hooks/use-platform-os.tsx:19` 对 `e2e/playwright.config.ts:31,41`；以类名代替布局的 `C/components/inbox/content/header/selection-port.test.tsx:195,213-219`、`W/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(detail)/header.test.tsx:301`。
- **现状与证据**：
  - 实际的分工是清楚的，只是没有写下来：store 的对账与次序在不渲染的单测里；对话框的状态、轮次、迟到的回答、换账户、权限矩阵在 jsdom 的组件测试里；e2e（253 个文件、540 条，其中页面版 304、接口版 120）一个故事一条主线，加数据库断言。
  - **重叠在“应答的状态机”上。** e2e 里约 34 处 `route.fulfill`、10 处 `route.abort` 与约 180 处扣住应答（S35 第 5 节）核的是“应答丢了、被拒、晚到时页面怎样”，这正是 `FakeNerve` 让每个请求停住所要测的东西；抽看的三组（F16 的续期与重发、G3 的删除被拒、I14 的发布被拒与列表读失败对 `C/components/issues/issue-modal/draft.test.tsx:308,326` 与 `workspace-draft/page.test.tsx:101`）单测里都有同一条规则的用例，而且更细。同一条规则于是有三到四处：store、组件、页面故事，有的再加接口故事。这不算错（页面故事证的是接线），但真浏览器里的那一遍贵，S35 也指出了。
  - **两边都没有的集中在三类**，都是单测换成了替身、e2e 只走主线的地方：
    1. 真实的第三方控件乘以边角：空范围上选第一天（S25-05，复核确认两边都没有）；拖放落在目标的上半还是下半（单测直接调 `onDrop` 并给假的矩形，`fake-kanban.tsx:186-189,216-223`）；`IntersectionObserver` 的第一次回调（S26 第 5 节）；编辑器在同一页第二次挂载（S30-12：e2e 每个故事都是整页加载后的第一个编辑器）；评论发出后焦点回到真的编辑器（S26-06，I11 没有断言焦点）。
    2. 表单的字段规则：静态渲染加换掉表单库的那几份测不到，e2e 只断言了拒绝落在字段下；安全页的按钮禁用规则核过，A7 的故事里没有一处 `disabled` 的断言（S27-08 的复核同此）。
    3. `isMobile` 为真的分支：生产里 56 个文件读它，单测只有 2 个文件设过 `true`（`existing-issues-list-modal.test.tsx:191`、`member/base.test.tsx:70`），e2e 的全部配置都是桌面设备（另有 20 个文件设了窄视口，窄视口不等于 `isMobile`）。影响面主要是提示气泡与打开时的焦点。
  - jsdom 没有布局，单测要判断“这是窄屏的那一个页头”时只能看 `.lg\:hidden`、`.hidden.md\:flex` 这样的类名（至少 4 个文件）；这类断言该归 e2e 的窄视口故事。
- **代价**：下一次有人问“这条竞态该写在哪一层”，没有答案，于是两层都写；而真正只有浏览器能证的那几类，两层都以为对方管着。
- **建议**（工作量 小到中）：在 S34-04 的那页约定里加一段分工——应答的丢失、被拒、晚到、换账户归单测，e2e 每个故事至多留一条代表；真实控件的手势、布局与可见性、焦点在真编辑器上的去处归 e2e 或“挂真实件”的单测。按上面三类各补一两条（随 S25-08、S30-03、S27-08 的修复）。已有的重叠不必删，新写的故事照分工来。
- **裁定核对**：总体设计 §8.2 规定每个故事在页面、数据库、异步三层断言并有接口版，没有说伪造应答的故事归哪一层；M8 P5 spec `:324` 就那一段写过“不进 e2e，以 hook 与 store 一起渲染证”，是同一个方向的先例。各条缺口的出处已注明，其中 S25-01（转移后的列表，G7 同缺）等已在各片单独报，这里不重复计数。把握“中”：重叠只抽看了三组，没有逐条对。

### S34-07 可读性与脆点的合并项

- **位置**：用例名 `C/store/issue/helpers/base-issues.store.test.ts:81,101,116`、`C/lib/paged-groups.changes.test.ts:19-41`；类名当选择器 `C/components/cycles/cycles-view.test.tsx:160,167`、`C/components/issues/issue-detail/sidebar.test.tsx:105`、`C/components/inbox/filters/menu.test.tsx:159`；类型测试 `C/components/issues/issue-layouts/quick-action-dropdowns/archived-issue.types.test.ts:32`、`C/lib/use-session-swr.types.test.ts:33`、`C/store/issue/helpers/drop-issue.types.test.ts:29`、`C/store/issue/helpers/page-preferences-filter.types.test.ts:50`、`C/components/power-k/menus/builder.test.tsx:99`、`C/components/power-k/ui/pages/context-based/work-item/module-command.test.tsx:392`；过期的说明 `C/components/labels/label-drag-n-drop-HOC.test.tsx:11`、`C/components/issues/issue-modal/fake-dialog.tsx:2-3`、`C/lib/auth/fake-nerve.ts:6`。
- **现状与证据**：
  - 3411 个直接写名字的用例里，109 个是纯驼峰标识符、44 个是驼峰标识符加说明、50 个以评审编号开头（`W1`、`R06`、`F01`、`PC3`），集中在 `store/issue`、`components/issues` 与 `lib/paged-groups*`，即 M4 那一段；其余是整句，中位 83 个字符。S18-05、S20-09 已报，数字是全仓的。
  - 用 Tailwind 的类名取元素或断言：约 80 行、41 个文件（`.truncate.text-13`、`.py-2`、`.flex-grow`、`.text-tertiary > span`）。按 `data-testid` 取的只有 4 个文件，按角色与可及名取的是多数（256 个文件）。
  - 6 份类型测试的运行期断言是 `expect(x).toBeTypeOf("function")`，恒真；它们的价值在 `@ts-expect-error`，由 `tsc` 管（`W/tsconfig.json` 把测试也包进去了）。
  - 断言内部的容器、序号与调用次数（S20-09、S21-07），位置参数的布尔表（S18-05、S29 第 5 节），测别的目录的组件的文件（S26 第 5 节），各片已列。
- **建议**：改到时顺手：名字写成规则的一句话、编号放到末尾；选择器改按角色与名字；类型测试改用 `expectTypeOf` 或去掉运行期的那一行；三处说明照现状改。工作量 小。
- **裁定核对**：没有裁定要求用例名用评审编号（S18-05 查过 P10b 的验收）。

## 4. 架构与 SOLID

这里说的是测试自己的结构。

- **替换的层次选得对。** 主力的缝在 HTTP：`FakeNerve`（`C/lib/auth/fake-nerve.ts`，144 行）接在生成的客户端的 `fetch` 上，中间件、序列化、`unwrap` 都是真的；每个请求停住等测试应答，所以次序由测试摆，不靠时间。544 个测试文件经它，这是整套测试能测竞态的原因。相比之下，替在 store hook 这一层的测试（S34-02）测不到 store 少做一步，替在组件这一层的测不到接线。
- **依赖方向大体干净，有两处倒着。** `C/lib` 的测试依赖 `C/store/issue/fake-issues.ts` 的造法；全仓的测试底座（`fake-nerve`、`fake-time`、`fake-tab`、`fake-browser`）住在 `C/lib/auth/` 这个业务目录里。都不碍事，S34-03 搬家时一并理顺。
- **单一职责。** `store/**/fake-*.ts` 一个文件既是数据的造法、又是装载的步骤、又是断言的小工具（`fake-issues.ts` 221 行里三样都有），页面夹具既挂页面又定义查询词汇又注册 mock。按 S34-05 的四种角色分开命名即可，不必再加层。
- **接口隔离的反面例子**：`fake-store-hooks.ts` 一个模块同时替九个 hook 模块，`fake-favorites-sidebar.tsx` 被同一个测试当作 14 个模块的替身导入（`sidebar.test.tsx:28-53`）；替身模块于是与“被测组件用到哪些模块”绑在一起。
- **值得保留的做法**：`fakeRoot`（`C/store/fake-root.ts:11-20`）让被测 store 读到没给的兄弟时直接失败；`until`/`settle` 每次等待都带假时间里的期限（`fake-time.ts:12-17`），挂住的测试会失败而不是超时；`vitest.config.ts:27` 把假时钟的起点钉死；`issue-order.test.ts`、`error-messages.test.ts`、`sanitization-roundtrip.test.ts` 读与 Go 共用的夹具或 OpenAPI；`callerInWeb` 与 `its`（`fake-permissions.ts:59-113`）把角色写成有名字的表；`useIntakePageFixture` 的显式安装与“结束时没有 `console.error`”。

## 5. 测试

**总量。** 724 个测试文件；用例声明 4517 处（`it(`/`test(` 3411、`it.each` 1106），`expect(` 15373 处；`skip`/`only`/`todo` 0 处，快照 0 处。规划里“3702 处 `vi.mock` 对 2802 条用例”的用例数偏低：按声明算是 0.82 处一条，按实际运行的条数更低（`assignee-changes.test.tsx` 2 条声明跑出 14 条，`base-issues.store.test.ts` 约 60 条声明跑出 83 条）。534 个文件用了 `vi.mock`，190 个一处也没有。

**按模块**（`vi.mock` 从多到少；用例声明这一列没有计入带泛型的 `it.each<…>(`，合计比上面少约 90）：

| 模块 | 文件 | 用例声明 | vi.mock | 每文件 | 环境缝 | store hook | 兄弟组件 | UI 包 | 真 DOM | 静态渲染 | 不渲染 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| components/issues | 132 | 687 | 1206 | 9.1 | 692 | 143 | 294 | 38 | 128 | 1 | 3 |
| components/ 其余 27 个目录 | 96 | 440 | 458 | 4.8 | 248 | 80 | 71 | 37 | 58 | 25 | 13 |
| app（路由页） | 31 | 184 | 311 | 10.0 | 125 | 71 | 104 | 5 | 28 | 2 | 1 |
| components/inbox | 32 | 206 | 280 | 8.8 | 105 | 60 | 82 | 14 | 31 | 0 | 1 |
| components/modules | 20 | 144 | 179 | 8.9 | 53 | 55 | 54 | 2 | 20 | 0 | 0 |
| hooks | 51 | 240 | 176 | 3.5 | 121 | 37 | 5 | 1 | 30 | 0 | 21 |
| components/cycles | 16 | 121 | 135 | 8.4 | 49 | 36 | 43 | 1 | 16 | 0 | 0 |
| components/project | 21 | 74 | 131 | 6.2 | 53 | 29 | 20 | 22 | 3 | 13 | 5 |
| components/power-k | 26 | 141 | 128 | 4.9 | 62 | 50 | 13 | 3 | 16 | 8 | 2 |
| components/workspace | 23 | 99 | 123 | 5.3 | 61 | 36 | 13 | 11 | 11 | 2 | 10 |
| components/workspace-notifications | 20 | 151 | 115 | 5.8 | 47 | 41 | 9 | 4 | 18 | 0 | 2 |
| store/issue | 65 | 548 | 104 | 1.6 | 104 | 0 | 0 | 0 | 0 | 0 | 65 |
| components/work-item-filters | 11 | 42 | 103 | 9.4 | 68 | 10 | 23 | 0 | 11 | 0 | 0 |
| components/web-hooks | 10 | 62 | 80 | 8.0 | 33 | 24 | 13 | 4 | 10 | 0 | 0 |
| components/views | 12 | 61 | 69 | 5.8 | 30 | 20 | 12 | 2 | 9 | 0 | 3 |
| layouts | 6 | 19 | 50 | 8.3 | 11 | 30 | 3 | 2 | 1 | 2 | 3 |
| store/ 其余 | 59 | 541 | 45 | 0.8 | 30 | 15 | 0 | 0 | 0 | 0 | 59 |
| lib | 41 | 351 | 11 | 0.3 | 7 | 2 | 0 | 0 | 2 | 0 | 39 |
| packages/* | 34 | 238 | 1 | 0.0 | 0 | 0 | 0 | 0 | 13 | 0 | 21 |
| services | 13 | 59 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 13 |
| W 根上的五份 | 5 | 17 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 |

读法：`store`、`lib`、`services` 与各包四成的用例几乎不用替身；`vi.mock` 集中在组件与路由页，每文件 5–10 处，其中一半以上是环境缝。`components/project` 的静态渲染最多（13 个），是第一代写法留得最多的地方。

**几个典型。**

- 全是缝的前言：`C/components/issues/issue-layouts/list-data.test.tsx:1-135`，第一条用例之前 110 行，但被测的布局、store、SWR、路由都是真的。
- 把 hook 的映射抄一遍：`C/components/issues/fake-issue-properties.tsx:26-29`。
- 把兄弟逐个静音：`C/components/issues/assignee-changes.test.tsx:42-58`，12 处；它证的是七个调用方交给写入的增减集合，替身收下拉框的 props 再手调 `onChange`，是一条有意的接线测试，代价是下拉框真正给出什么不在场。
- 静态渲染加收 props：`C/components/workspace/delete-workspace-modal.test.tsx:33-41`，按 `shown.inputs` 的次序“打字”，靠表单库把值存在 React 之外才成立。
- 自己实现 React：`C/components/labels/label-drag-n-drop-HOC.test.tsx:29-62`。
- 该当样板的：`C/store/notification/notification.store.changes.test.ts`（真 store、假 HTTP、整句的名字）；`C/components/inbox/content/header/triage.test.tsx`（断言地址、焦点、对话框，夹具的动词读起来像步骤）；`C/services/issue/issue-list.service.test.ts:14-20`（用 `expectTypeOf` 把查询类型钉在生成的契约上）。

**有价值的**：A、B 两类，即约八成的用例。它们断言的是发出的请求、store 里可见的值、页面、焦点、提示，改实现不会无故变红；竞态、迟到的回答、换账户、权限失而复得都是确定地摆出来的。跑过的 9 个文件没有一行 React 警告或 `console.error`。

**脆、重复、空转的**：脆的是第一代写法（S34-04）与类名选择器、内部序号（S34-07）；重复的是前言与搭台（S34-03）、成对的套件、e2e 与单测在应答状态机上的重叠（S34-06）；空转的只有 6 份类型测试的运行期一行与各片点到的两三处（`draft.test.tsx` 的 `ui.create`）。

**缺的**：见 S34-06 的三类；各片列的逐条缺口不在这里重复。另有三个包没有测试脚本（`hooks`、`propel`、`shared-state`，S31-08），`propel` 的组件由应用里的 `ui/shared-feedback.test.tsx` 代测（S28-10）。

**改进的先后。**

1. **随缺陷修复**（各是小）：修 S23-01、S25-08、S29-01、S30-03、S31-01 时，同时改掉盖住它的那个替身并补一条对真实件的用例（S34-01 的 1–4）；加“生产不得导入 `fake-*`”的守卫（S34-05）。
2. **一次小的结构改动**（中）：`StoreContext` 独立成无副作用的模块、`tokenManager` 由入口启动（S34-02）；`W/testing/dom.ts` 与 `setupFiles`（S34-03）；编辑器与日期范围各留一份替身并配对照测试（S34-01）。做完之后新测试的前言从几十行降到几行。
3. **写下来**（小）：一页现行的约定，含写法、替身的边界、与 e2e 的分工，并改总体设计 §8.1 的那一行（S34-04、S34-06）。
4. **顺手**：旧写法遇到即改，先改 4 份 `vi.mock("react")`；三个大文件按主题拆；名字与选择器（S34-07）。

## 6. 核过、没有问题的

- **支架没有进生产包**：见 S34-05 的第一点（路由显式、没有生产导入、构建产物里搜不到、各包从 `index.ts` 打包）。
- **“多数测试在测替身”不成立**：以替身为主的约 17% 的文件、13% 的用例；约 3700 处 `vi.mock` 里 51% 是九种环境缝，20% 是把 hook 接到（多半是真的）store 上。
- **漏替一个 hook 不会悄悄用到真 store**：`store-context` 被替成不含 `StoreContext` 或含 `createContext(undefined)` 的对象时，未替的 hook 会在取导出或判 `undefined` 时抛错；`store-context` 没被替而 `api-client` 被替时，真的 `store-context.tsx:25` 一求值就取不到 `apiFor`。几种写法下都是响亮的失败（读代码与 vitest 对缺失导出的处理推出，没有实跑）；S19 第 5 节“会悄悄用到真的”这一句在读到的写法下不成立，代价只是一条不相干的报错。
- **没有真实等待**：390 个文件用假时钟，没有一处带延时的 `setTimeout` 等待；`vi.waitFor` 只有 21 个文件。时钟的起点钉在配置里；时区跟机器走，日期敏感的 12 个文件自己 `vi.stubEnv("TZ", …)`，e2e 有 7 个文件设了 `timezoneId`。
- **没有跳过的、只跑的、快照的用例**；逐块扫过 4422 个用例体，没有断言的只有 3 个疑似，都是表驱动的写法。
- **“每个调用方各证一遍迟到的回答”**（41 个文件用 `lateSettlings`）是裁定的条件，不是重复（`M3 P9 spec` 第 3 节裁定 P2）。
- **假 nerve 用的 problem 码**：568 处里绝大多数是契约里有的码（`forbidden` 156、`server_busy` 115 等）；十来处用了契约里没有的占位码（`resource-refused`、`permission_denied`），是在测“任意拒绝”，不算问题。
- **`i18n` 的替身只给键**：文案是否存在由 `tools/i18n-keys.mjs` 与 `error-messages.test.ts` 管，分工合理。
- **测试受类型检查**：`W/tsconfig.json` 的 `include` 是 `**/*`，`check:types` 跑 `tsc --noEmit`，支架与测试都在里面；不受检查的只是 `vi.mock` 工厂对真模块的形状（S34-01 的第 5 点）。

## 7. 复核

复核者没有看过审查过程，先只看各条的位置、从代码重新推一遍，再对照审查者的说法。S34-01（重要）逐条核；“一般”五条都看了：S34-05、S34-02、S34-06 细核，S34-03、S34-04 重数了数字并各对了一两处例子；S34-07 是“轻微”，照准则不核。

- **跑过的**（都是已有的文件，`W` 下 `pnpm exec vitest run <文件>`，8 个文件 133 例全过）：`issues/autosave-races.test.tsx`、`issues/issue-modal/draft.test.tsx`、`issues/autosave.test.tsx`、`cycles/progress-sidebar/sidebar-header.test.tsx`、`cycles/transfer-issues.test.tsx`、`comments/data.test.tsx`、`api-call/call-list.test.tsx`、`C/store/planning/cycle.store.changes.test.ts`。
- **重数的**：自己写的两段脚本（只在临时目录）逐文件解析 `vi.mock` 的目标与工厂、生产文件的导入；其余用 `grep` 计文件数。
- **没有跑的**：没有新增探针文件。日期范围“空范围点一天给什么”是读 `react-day-picker` 9.5.0 的源码定的，没有重跑 S25 的探针；S34-05 的触发场景是读类型与导入闭包推的。
- 源码树与已有文档没有改动。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S34-01 | 成立 | 重要 | 跑（8 个已有文件）＋读＋重数 | 事实都对上；“六个重要各藏在一个替身背后”要改成四个贴得紧、两个不贴。见下 |
| S34-02 | 成立 | 一般 | 读＋重数 | 数字对上（测试文件里 `api-client` 416 处、415 个文件，`store-context` 305，store hook 27 个模块 739 处、266 个文件）；代价是每个新测试的小额成本，不是已发生的返工。见下 |
| S34-03 | 成立 | 一般 | 读＋重数 | `createRoot(` 258、`IS_REACT_ACT_ENVIRONMENT` 297、`getAnimations` 93、jsdom 410 个文件，没有 Testing Library，`vitest.setup.ts` 只有一个桩。见下 |
| S34-04 | 成立 | 一般 | 读＋重数 | “plain function” 23 个文件、`vi.mock("react")` 4 个、`renderToStaticMarkup` 55 个文件（原文 53）；`v0-design.md:673` 如所引。见下 |
| S34-05 | 成立 | 一般 | 读＋脚本 | 生产文件没有一处导入 `fake-*`；也确实没有任何守卫拦它。见下 |
| S34-06 | 成立 | 一般 | 读 | 抽的几处都对上；重叠只抽看、缺口各有出处。见下 |
| S34-07 | 未核 | 轻微 | — | 照准则不核 |

### S34-01 成立，维持“重要”

**事实逐项对上：**

- 编辑器：`@/components/editor/*` 被替 36 处，33 个测试文件加 `fake-form.tsx:90`。真编辑器只在建实例时读 `initialValue`（`web/packages/editor/src/hooks/use-editor.ts:77`），重建的依赖只有 `[editable, images?.signal]`（`:90`），之后的同步只认 `value`（`:100-120`）。所以“不跟”是真实件的行为，`autosave.test.tsx:20`（`useEffect` 跟着换）与 `draft.test.tsx:85`、`base.loading.test.tsx:114`（`value={props.initialValue}`）给的是真编辑器没有的行为，`editor-lifecycle.test.tsx:44-46`、`editor-status.test.tsx:31`、`accept.test.tsx:87` 才与它一致。带行为的替身原文在“位置”里列了 10 处、正文说 9 份，差在逐字相同的 `draft.test.tsx:79` 与 `base.loading.test.tsx:108` 算一份还是两份，不影响结论。
- 真编辑器在 jsdom 里挂得起来：跑了 `autosave-races.test.tsx`。这样做的测试是 6 份，原文漏了 `issue-modal/draft-planning.test.tsx:40`。
- 日期范围：18 个测试文件各写一个工厂。`react-day-picker` 9.5.0 的 `dist/esm/utils/addToRange.js:20-23` 在空范围上给 `{ from: date, to: min > 0 ? undefined : date }`，`C/components/dropdowns/date-range.tsx:216-228` 不传 `min`，所以真日历给的是同一天的 `{from, to}`；替身由测试调 `onSelect({ from, to })`（`sidebar-header.test.tsx:88`）。真的 `DateRangeDropdown` 在 jsdom 里也挂得起来（`dropdowns/basic-dropdowns.test.tsx:192`、`date.test.tsx:170`），但没有一条钉住第一次点击时 `onSelect` 的参数。
- 假 nerve 的回声：`fake-body-images.tsx:44-47` 把请求体并进 `issue` 原样答回。假评论编辑器：`fake-comment-editor.tsx:46-48` 每次按键取当前渲染的 `onEnterKeyPress`。
- 形状：3770 处 `vi.mock`（含支架）没有一处是 `vi.mock(import(…))`；`draft.test.tsx:53` 给的是 `createIssue`，生产读的是 `createIssueAsGiven`（`issue-modal/base.tsx:178`），这份测试跑过、全过；`json(2xx, {…}` 或 `[…` 的内联字面量正好 850 处，`fake-nerve.ts:111` 的 `body` 是 `unknown`。

**试着推翻的三处：**

1. **“六个重要各藏在一个替身背后”说多了。** 贴得紧的是四个：S23-01、S25-08、S29-01、S30-03，替身在出错的那一维上正好与真实件相反，四个都已由主控在真实实例与 Chromium 上复现（`reproductions.md:8-14`；S23-01 只有多人一条成立）。另两个不贴：
   - **S25-01 不是手写的 store 盖住的。** 真 store 加 `FakeNerve` 的 `C/store/planning/cycle.store.changes.test.ts:226-243` 就在测 `transfer`，它断言转移之后恰好是三个读（`k + 4`，两个 `/progress` 与项目的迭代列表）。“不重读工作项列表”是被真 store 的测试当作规定钉住的，根因是 S25-01 自己第 4 点写的 spec 缺口；把 `transferCycles` 换成真 store 也看不见它，修的时候这条真 store 的用例反而要改。
   - **S31-01 只算半个。** `call-list.test.tsx:34-39`、`deliveries-list.test.tsx:41-45`、`webhook-detail.test.tsx:46` 确实把 `renderFormattedDate` 换掉了；但换回真的、时区跟机器走，在 UTC 的机器上照样绿。`project/card.test.tsx:105` 用的就是真函数，拿它自己的输出当期望值；`web/packages/utils/src/datetime.test.ts` 没有带时刻的串。缺的是函数自己的用例与钉时区，原文建议的第 4 点已经带上了“钉时区”，说法该是“替身加没钉时区”。
2. **有没有裁定许可各写各的替身。** 没有，查到的两处都与这条同向：`M6-cycles-modules/plans/P7a-work-item-planning.md:43`（弹窗与编辑器的替身从 `issue-modal/fake-dialog.tsx` 导入，不复制）、`M1-frontend-trim/reviews/M1-codex-adversarial-review.md:302`（描述保存的竞态“须用真编辑器回归”）。
3. **级别压不压得下去。** 压的理由：四个缺陷各自已计过；“有了对照就拦得住”是推断，S29-01 靠的还是另一种办法（让假 nerve 改写）。压不下去的理由：四个互不相干的切片各有一个真浏览器里复现的“重要”缺陷，盖着那一处的单测文件全绿（`autosave.test.tsx`、`sidebar-header.test.tsx`、`comments/data.test.tsx`、`autosave-races.test.tsx` 都跑过），e2e 也没有拦住；范围不是局部的（36 加 18 处工厂）；建议的前两步本来就要随那四个缺陷的修复做。主报告里它是这四个缺陷的共同原因，不要与它们重复计数。

**代价重数**：改编辑器对外的约定，要逐个判断的是 10 个文件里的带行为的替身；改日期范围的 `onSelect`，是 18 个工厂。与原文的量级一致。

### S34-02 成立，一般

- 顶层的副作用如所引：`api-client.ts:42-48`（建 `TokenManager`，读 `localStorage` 与 `navigator`）、`:51-53`、`:56`；`store-context.tsx:25`（`new RootStore`）、`:62-64`（订阅）、`:66`（`createContext<RootStore>(rootStore)`）。`in-session.ts` 的生产导入方正好 100 个文件。
- `api-client` 的工厂：96 处导入 `fake-tab`，84 处是空的 `tokenManager`，约 180 处是 `{ tokenManager: { state: … }, publicClient: {} }` 的各种写法，22 处带 `subscribe` 或 `start`。按字面不同的工厂有 91 种，原文的“25 种”是归并了取值之后的数，两个口径都说明没有一份共用的。
- 代价核过：`git log` 里碰过测试文件最多的一次提交是 24 个（`2a1e86471`），所以“最多 266 个”“最多 145 个”是没有付过的上限；实际在付的是每个新测试抄几行缝。原文自己写明了这一点，级别“一般”合适，不该更高。

### S34-03 成立，一般

数字对上（`button` 的定义按我较窄的写法数到 51 个文件，原文 54）。`use-platform-os.tsx:13-19`：没有 `window` 时与 jsdom 的 UA（`Mozilla/5.0 (<平台>) … jsdom/<版本>`）下 `isMobile` 都是 `false`，与 42 处替身给的相同。同 S34-02：“换一个公共依赖要动几百个文件”在历史上没有发生过，成立的代价是新测试的前言与同名小函数的语义不一；“一般”合适。

### S34-04 成立，一般

`security.test.tsx:29` 把 `react-hook-form` 换成 `fake-form.ts:23-38`（`watch: () => ""`、`Controller: () => null`），`:38-42` 直接把三个密码交给提交回调，`security.tsx:113-119` 的 `isButtonDisabled` 不在场；`use-refusal-toast.test.ts:36` 直接调 `useRefusalToast()(error)`，同文件用了 `useCallback` 的 `useJoinRefusalWarning`（`use-refusal-toast.ts:40-47`）不能这样测；`label-drag-n-drop-HOC.test.tsx:29-62` 自己实现 `useState`、`useRef`、`useEffect`。都如所引。

### S34-05 成立，一般

- 现状没有问题：2026 个非测试、非支架的源文件里，导入路径带 `fake-` 或导入 `vitest` 的只有两份 `vitest.config.ts`（`vitest/config`）。
- 确实没有东西拦：`.oxlintrc.json:235-253` 只管 `swr`；`tools/keywords.json` 的 93 条规则里提到 `fake-` 的只有 `:2197` 与 `:3877` 两条，都是在文件范围里排除支架，不是管导入；knip 把测试当入口，支架被生产导入不会报。
- 八个同名的模块替身，导入闭包里都没有 vitest（`fake-tab.ts:11` 只导入 `fake-browser`，它也不导入 vitest），被生产代码导入能编译、能打包。举的例子类型上走得通：`fake-toast.ts:11,18` 的 `Toast` 是 `{ type: string; title: string; message: string }`，组件传给真 `setToast` 的实参都合。
- 其余数字对上：不导入 vitest 的支架 37 个；导入时注册 `vi.mock` 的 5 个共 55 处（11、7、22、8、7）；顶层注册 `beforeEach`/`afterEach` 的 5 个；无效的环境注释 3 个。
- 试过压到“轻微”（现在没有一例，是防患）：留在“一般”，因为同一条里还有 5 个支架“必须先于被测模块导入”这个没有写明的约束，而守卫只是一条规则的事。

### S34-06 成立，一般

`e2e/stories/identity/a7-change-password.spec.ts` 里搜不到 `disabled`；`e2e/playwright.config.ts:31-45` 只有 `Desktop Chrome` 与 `Desktop Firefox`；单测里把 `isMobile` 设成 `true` 的正是那两个文件（生产里读它的文件我数到 67 个，原文 56，口径不同，不影响结论）；`route.abort` 10 处，`route.fulfill` 我数到 45 处（原文约 34）。重叠那一半原文自己写了“不算错”，成立的是三类两边都没有的缺口与分工没有成文；把握“中”如实。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”级的缺陷。
