# S29 前端：命令面板、导航与编辑器接线

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `web/apps/web/core/components/` 下的 `editor/`、`favorites/`、`global/`、`navigation/`、`power-k/`、`sidebar/`。下文路径省去 `web/apps/web/core/components/` 的前缀时以 `C/` 代替。

- **源码全读**：清单里的 133 个文件、9249 行，一行不落。`editor` 19、`favorites` 2、`global` 3、`navigation` 16、`power-k` 87、`sidebar` 6。
- **测试**：39 个文件、5901 行。全读 11 个约 1590 行，另读 4 个的一部分约 440 行，合计约 2030 行（34%）。
  - 全读：`editor/autosave-retention.test.tsx`、`power-k/ui/modal/wrapper.test.tsx`、`power-k/config/navigation/commands.test.tsx`、`power-k/ui/pages/context-based/work-item/commands.test.tsx`、`power-k/core/shortcut-handler.test.ts`、`power-k/ui/modal/command-item.test.tsx`、`power-k/ui/renderer/shortcut.test.tsx`、`power-k/menus/search.test.tsx`、`favorites/favorite-star.test.tsx`（20 行起）、`navigation/use-tab-preferences.test.ts`、`sidebar/sidebar-item.test.tsx`。
  - 读了一部分：`power-k/ui/modal/search-menu.test.tsx`（1–200）、`navigation/top-nav-power-k.test.tsx`（1–112、152–172）、`work-item/cycle-command.test.tsx`（183–227）、`editor/lazy-editors.test.tsx`（1–60）。
  - 其余 24 个只看了文件名、测试名与 `vi.mock` 的数目。
- **跟出切片读过的**（只为判断本片的路径）：`core/store/power-k.store.ts`、`core/store/issue/issue-writes.ts` 40–150、`issue-write-confirm.ts` 全、`issue.store.ts` 72–90、`issue-details/root.store.ts` 149–154；`core/components/issues/` 的 `detail-host.tsx`、`detail-input-state.ts` 1–140、`title-input.tsx` 38–117、`issue-detail/main-content.tsx` 60–150、`autosave-races.test.tsx`、`fake-body-images.tsx`；`core/hooks/` 的 `use-expandable-search.ts`、`use-favorites-offered.ts`、`use-window-size.tsx`、`editor/use-editor-mention.tsx`；`core/components/workspace/sidebar/projects-list-item.tsx` 60–135、330–400；`app/(all)/[workspaceSlug]/(projects)/_sidebar.tsx`、`app/routes/core.ts` 的路由行；`packages/editor/src/hooks/use-editor.ts` 28–135、`packages/hooks/src/use-local-storage.tsx`、`use-outside-click-detector.tsx`；后端 `server/internal/modules/issue/adapter/content/` 的 `sanitize.go`、`policy.go`、`projection.go` 与 `app/update_core.go` 90–112、`:296`；依赖 `cmdk@1.1.1` 的 `dist/index.mjs`（选中与取值的几段）。
- **没读的**：任务提示里的“收藏的拖放与文件夹”在 `C/workspace/sidebar/favorites/`，归 S27 的清单，本片只读了星与它的开关（`favorites/` 两个文件），拖放与文件夹没有读。
- **文档**：`v0-design.md` §3.1（`:221` 不做乐观锁）、§7.7；`plane-diff.md` 的命令面板几行（`:408`、`:554`、`:696`）；`frontend-changes.md` 的 `:278-289`、`:335`、`:372`、`:383-387`；M8 P5 spec §2.12 与 §3 R10；M8 设计附录 A 的 M3-05、M3-11/12、M3-15、M3-20、M3-21；`M8-open-release/handoffs/` 的 M3（`:46-61`）、M6（M6-M8-19、-21）、M7（`:293`）；P7c 阶段记录 §7。
- **跑过的**（都没有往仓库里写文件，探针放在会话的临时目录，结束后 `git status` 里没有本片的东西）：
  1. 已有的 `pnpm exec vitest run core/components/issues/autosave-races.test.tsx`（6 例过，作基线）。
  2. Go 的 overlay 探针（准则 §2 的做法）：`go test -short -p 2 -overlay … -run TestS29Probe ./internal/modules/issue/adapter/content/`，看 `Sanitizer.Clean` 对编辑器常见输出的回答（S29-01 的证据）。
  3. 前端的探针：准则写“前端可跑单个已有的测试文件，不新增文件”。S29-01 的后果只读代码定不了级，我在仓库之外放了一份 vitest 配置（`root` 指向 `web/apps/web`、`include` 指向临时目录）与三个探针文件，用仓库里已有的夹具（`fake-body-images.tsx` 的 `bodyImagesTab`）跑真的 store、真的 hook。源码树没有新增文件，但这超出了准则字面的许可，照实记在这里；探针的要点抄在各条发现里，复核者可以照着重做。
  4. 两段 `node -e`：MobX 对注册表里命令对象的处理（S29-09），快捷键标记的格式化（S29-03）。
- **静态扫描**：本片 20 条。过长的函数 6 个（`useConfirmedAutosave` 254 行并入 S29-01 与第 4 节，`top-nav-power-k` 233 行并入 S29-08，两个导航命令表各约 205 行是数据表，`useWorkItemMutationCommands` 156 行是命令表，`ResizableSidebar` 188 行并入 S29-05、S29-11）；复杂度 4 个（`formatShortcutForDisplay` 29 是一个 `switch`，见 S29-03）；非空断言 4 处都在 `use-confirmed-autosave.tsx:43-54`，被上一行的 `dirty` 保住，不算问题；`no-console` 2 处与数组下标作 key 2 处并入 S29-11。克隆 1 组（`project-actions-menu` 与 `projects-list-item`），S27-04 已报，本片不重复。

## 2. 结论

这一片里新写的部分（工作项命令的写、收藏的星、页签栏的偏好、搜索的几个 hook）质量高：写经工作项的队列、范围与会话各有核对、拒绝如实说、测试用真的 store 加假的传输层，读得懂也能失败。从 Plane 留下来的部分（快捷键处理器、标记、两份侧栏、页签栏的宽度计算）有几处确定的小错。

最要紧的是 **S29-01**：自动保存把“自己这一笔写的回声”与“别人改了”靠字符串全等来分，而 nerve 存下的值常常与发出去的不同（描述里的 `'` 与 `"` 被转义、带对齐或颜色的样式去掉分号、标题去掉首尾空格）。于是每一次这样的保存之后，页面都会闪一下“内容已被别人修改”的冲突提示；用户在那一小段时间里接着打字，自动保存就停在冲突上不再发，直到他点“保存我的修改”。已用后端的 sanitizer 与前端真的 store 各跑过一遍证实。英文正文几乎必然触发，建议发布之前修。

其次是命令面板的几个确定的小错（S29-02 到 S29-04、S29-07）与窄窗口下侧栏收不起来（S29-05）。结构上，加一个带子页的命令要动八九处、只有两处有编译期的守卫，两个面板宿主各抄一份选择与键盘逻辑（S29-08）；注册表每次渲染清空重灌、被 MobX 深拷贝（S29-09）。

能不能在上面继续迭代：命令面板与导航可以，先把 S29-08 的页与命令合到一处会省很多事；自动保存的 hook 在修 S29-01 时值得把状态机从 React 里拆出来（第 4 节），否则下一个竞态还得靠“谁先于谁的微任务”来论证。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S29-01 | 重要 | 并发 | 高 | 自动保存以字符串全等认“自己的写的回声”，而 nerve 会改写存下的值（引号转义、样式分号、标题去空格）：每次保存闪一次假的冲突提示，其间接着打字则自动保存停住 |
| S29-02 | 一般 | 缺陷 | 高 | 成员菜单的行没有 cmdk `value`：两个成员显示名相同时方向键卡在第一个、后面的人都选不到，Enter 选中的是第一个 |
| S29-03 | 一般 | 缺陷 | 高 | 快捷键标记把 “Ctrl”“Shift” 拆成单个字母：非 Mac 上 `Ctrl+B` 显示成 C T R L B 五个键帽 |
| S29-04 | 一般 | 缺陷 | 中 | 快捷键按 `e.key` 比对，带 Shift 的标点（`cmd+shift+,`、`cmd+shift+'`）按下时 `key` 是 `<`、`"`，三类“复制链接”与“复制标题”的快捷键按不出来 |
| S29-05 | 一般 | 缺陷 | 高 | 侧栏挂两份，`SidebarWrapper` 的“窄于 768 自动收起”与“点外面收起”各触发两次、互相抵消，窄窗口下侧栏收不起来 |
| S29-06 | 一般 | 缺陷 | 高 | 页头的项目切换器用“当前项目”的默认页签与可用页签去开“目标项目”，会落到目标项目没开的功能页 |
| S29-07 | 一般 | 缺陷 | 中 | 全局单键快捷键只避开输入框，不看有没有弹窗或菜单开着：确认框开着、焦点在按钮上时按 `i` 会把工作项指派给自己 |
| S29-08 | 一般 | 架构 | 高 | 加一个带子页的命令要动八九处、只有两处有编译期守卫，页与命令之间以 `unknown` 传值；两个面板宿主各抄一份选择与键盘逻辑 |
| S29-09 | 一般 | 架构 | 中 | 命令注册表每次渲染清空重灌，MobX 把每个命令深拷贝、把图标组件包成 action，读它的默认页又不是 observer，记忆化与响应式两头都落空 |
| S29-10 | 一般 | 测试 | 高 | 关键路径缺格：假 nerve 原样回写所以回声不同的情形测不到；快捷键的序列、单键、输入框守卫与标记的格式没有单测；页签栏的宽度计算、项目切换器、两份侧栏没有测试 |
| S29-11 | 一般 | 缺陷 | 中 | 页签栏的宽度计算按原始下标数“剩余项”，用户藏过页签时不为总在的“更多”按钮留位，约 44px 的宽度带里按钮被裁掉 |
| S29-12 | 轻微 | 缺陷 | 中 | `ShortcutHandler` 的三个小毛病：任意无关按键之后 1 秒内单键快捷键失灵；`e.key` 缺失时抛错；可编辑区域只认 `contenteditable="true"` |
| S29-13 | 轻微 | 清理 | 高 | 清理项：死字段与死 prop、死分支、重复的过滤、成对拷贝的菜单、未登记的英文字面量、空转的加载态等，合并一条 |

### S29-01 自动保存以字符串全等认回声，nerve 改写存下的值时出假的冲突并停住

- **位置**：
  - `C/editor/use-confirmed-autosave.tsx:133-149`（规范的底的 layout effect；`:142-144` 冲突的一支）、`:178-183`（`send` 的确认）、`:208-211`（冲突时编辑不解除挂起、不排定时）、`:102-110`（卸下时挂起的输入不冲刷）、`:230`（有写在外时 `discard` 静默不做）
  - `C/editor/rich-text/description-input/root.tsx:100-101`（`sameDescription` 是 `===`）、`:239-250`（冲突提示）
  - 同一个 hook 的另一个调用方（S24 的清单）：`core/components/issues/title-input.tsx:38`（`sameTitle` 是 `===`）
  - nerve 一侧（S09/S07）：`server/internal/modules/issue/adapter/content/sanitize.go:27-58`（`:56` 以 `token.String()` 重写）、`app/update_core.go:296`（存下的是 `clean.HTML`）、`domain/patch.go:53`（标题 `TrimSpace`）
  - 回声怎么到 hook：`core/store/issue/issue-write-confirm.ts:173`（`confirmChange` 同步收下回答）、`:175`（之后才 `await refreshAfterChange`，重读动态与评论）
- **现状与证据**：hook 的说明（`:125-132`）把新的底分成“自己的写的回声”与“别人的修改”，判法是 `owner.writing.some((input) => same(input, initial))`：在外的写里有一笔与新的底相等，就是回声。`same` 在两个调用方都是字符串全等。但 nerve 存下并答回的值常与发出的不同：
  - 后端探针（`Sanitizer.Clean` 的输入与输出）：
    ```
    in : <p class="editor-paragraph-block" data-id="a">don't say "hi" &amp; go</p>
    out: <p class="editor-paragraph-block" data-id="a">don&#39;t say &#34;hi&#34; &amp; go</p>
    in : <h1 class="editor-heading-block" data-id="b" style="text-align: center;">T</h1>
    out: <h1 class="editor-heading-block" data-id="b" style="text-align: center">T</h1>
    in : …>a&nbsp;b</p>      out: …>a b</p>（成了裸的 U+00A0）
    in : …>plain text</p>    out: 相同
    ```
    即正文里有 `'` 或 `"`、有对齐或颜色的样式、有不换行空格时，回声与发出的不等。`api/testdata/issue-richtext.json` 的 14 个用例里没有普通的带引号的正文（唯一正文里有引号的是一个注入用例 `callout-icon-injection`），“再序列化等于再净化”在其中 4 个上本来就不成立。
  - 标题：`title-input.tsx:116-117` 只在失焦时去空格，停手 1.5 秒时值是 `"Fix the "`，nerve 存 `"Fix the"`。
  - 回声答到时（`issue-write-confirm.ts:173`），hook 的 effect 先于 `send` 的后半段运行（说明里的次序不变量），此时 `dirty` 为真、`same(value, initial)` 为假、`confirmed`（旧的底）与新的底不等、`writing` 里没有与它相等的，落进 `:142-144`：`pause(true, true)`，显示 `content_files.input.conflict`（“保留输入期间，已保存内容发生了变化，请选择要保留的内容。”）。要等 `refreshAfterChange` 的两个 GET 回来，`send` 才走到 `:178-183` 把冲突清掉。
  - 前端探针（真的 store、真的编辑器、`bodyImagesTab`；把夹具的 PATCH 回答改成 `'`→`&#39;`，并把 PATCH 之后的 GET 扣住）：
    ```
    B window: held follow-ups= [ '/api/v0/issues/issue-1/comments' ] conflict= true saving= true
    B typed in window: conflict= true
    B released: conflict= true saving= true
    B after two debounces: sent= [ "…>don't</p>" ] stored= …>don&#39;t</p> conflict= true editor= don't stop
    C（对照，回声与发出的相同）: conflict= false，patches= 2
    D（标题）window: conflict= true stored= "Fix the"
    D end: sent= [{"name":"Fix the "}] stored= "Fix the" field= "Fix the bug" conflict= true
    ```
- **触发条件与后果**：
  1. 描述里有一个 `'` 或 `"`（英文正文几乎必有），或用了居中、颜色；或标题停手时末尾是空格。每一次自动保存答到，编辑器下方闪一次冲突提示与两个按钮，持续到动态与评论重读回来（局域网几十毫秒，远端几百毫秒），页面跟着跳一下。
  2. 用户在这段时间里接着打字（停顿 1.5 秒以上再续写，恰好落在窗口里）：`change` 见 `owner.conflict` 为真，不解除挂起、不排定时（`:208-211`）；`send` 回来时版本已变，不确认。自此自动保存停住，页头一直是 “Saving”，冲突提示常驻；之后打的字都不再发。提示画在编辑器之后，正文长时在视口之外。
  3. 停住之后：点“保存我的修改”能发出去（读代码：`resume` → `send`，回声答到时照样再闪一次）；点“使用最新保存的内容”丢掉停住以来打的字；应用内离开时卸下的冲刷因 `owner.paused` 不做（`:104`），只有 `beforeunload` 与离开确认挡一下。
  4. 同一根因的另一面：正文被撤下重挂（`detail-input-state.ts`）时，保留里记着“脏”的值若其实已存下，再挂时 `same(kept.value, initial)` 因改写而不等（`:40`、`:54`），被当成冲突，而不是 `autosave-retention.test.tsx:136` 钉着的“已存下，不再问”。这一点是读代码所得，没有单独跑。
  没有标“阻塞”的理由：不是静默丢数据，输入留在编辑器里、有提示、点一下可以恢复。但它在最常用的路径上，建议发布之前修；负责人若把“自动保存停住”算作卡死，可以升一级。
- **建议**：不要拿发出的值与回声比字符串。两种小的改法，取其一：
  - （推荐）`save` 返回 nerve 存下的值（`issueOperations.update` 的回答里就有）；effect 在有写在外、新的底不等于任何一笔时先不判冲突，只记下“未定的底”；`send` 回来时拿返回值与它比：相等即回声，记 `confirmed` 为存下的值并另记“这一版输入已确认”，不等才是冲突。这样也不再依赖 `:125-132` 那条跨模块的次序不变量。
  - 或在两个调用方把 `same` 换成规范化之后的比较（标题比 `trim()`；描述比较经同一次解析再序列化的结果）。样式分号一类要靠编辑器的 schema 才能规范，容易漏，不如前一种。
  - 测试：给 `fake-body-images.tsx:44-47` 的 `control.patch` 加一个“像 nerve 那样改写”的开关，加两格（描述带 `'`、标题带尾空格；PATCH 之后的 GET 扣住时没有冲突提示，接着打的字在下一次去抖发出）。
  - 工作量 中（一天内）。
- **裁定核对**：M8 P5 spec §2.12（`P5-correctness.md:266-279`）与 §3 R10、预检 re-115 的 m5 只论证了“回声先于 `finally`”的次序，前提都是回声等于发出的值；`v0-design.md:221`（不做乐观锁）不涉及；`frontend-changes.md`、`plane-diff.md`、M4 P14 与 M5 P7b 的 spec 里搜“回声”“净化”“sanitiz”没有相关裁定；P7c 阶段记录 §7 与 M8 设计附录 A 没有登记。S23-01 报的是同一个 hook 的另一支（干净时采纳新的底、编辑器不跟着换），两条不重合，可以一起修。

### S29-02 成员菜单的行没有 cmdk value，同名的两个成员键盘选不到第二个

- **位置**：`C/power-k/menus/members.tsx:36-49`（`PowerKModalCommandItem` 不给 `value`）；两个用它的页：`C/power-k/ui/pages/context-based/work-item/root.tsx:56-62`（负责人）、`module/root.tsx:44-50`（模块成员）
- **现状与证据**：cmdk 以行的 `value` 记选中；不给时取行的文字（`cmdk@1.1.1`：`useValue` 读 `textContent`，`getSelectedItem` 是 `querySelector('[cmdk-item][aria-selected="true"]')`，取第一个）。显示名在库里不唯一（`server/migrations/sql/00001_identity_users.sql:13` 只有非空的 CHECK）。M6/P8 已经为迭代、视图、工作区三个菜单修过同一个问题（`frontend-changes.md:288`：“同名的两项对 cmdk 是一项，第二项选不到”），那一行列了“项目、标签、模块、设置四个菜单照旧（名字在各自的范围里唯一）”，没有提成员菜单。探针（三行 Sam、Sam、Zed，都不给 `value`）：
  ```
  initial selected: [ 'true', 'true', 'false' ]
  after 3 ArrowDown: [ 'true', 'true', 'false' ]
  Enter picked: [ 'u1' ]
  ```
- **触发条件与后果**：项目里两个成员显示名相同（Nerve 不分人与 agent，重名更容易）。在工作项页按 `a` 或模块页按 `m` 打开成员页：两行同时高亮，方向键停在第一个 Sam，第二个 Sam 与排在它后面的所有成员都到不了；Enter 改的是第一个 Sam。鼠标点选不受影响。
- **建议**：`members.tsx` 给每行 `value={memberId}`、`keywords={[display_name]}`（与 `menus/cycles.tsx:26-27` 同一写法），`menus/search.test.tsx` 的 `menus` 表加一行。工作量 小。
- **裁定核对**：`frontend-changes.md:288`、M6 P8 spec §2.2、re-77 M1 只涉及七个经 `PowerKMenuBuilder` 的菜单；成员菜单不经它，没有裁定。状态、优先级、主题等不给 `value` 的菜单，名字在各自范围里唯一（状态有 `states_project_id_name_key`），不算。

### S29-03 快捷键标记在非 Mac 上把修饰键拆成单个字母

- **位置**：`C/power-k/ui/modal/command-item-shortcut-badge.tsx:67`（各段 `join("")`）、`:77`（再 `split("")` 逐字符画键帽）
- **现状与证据**：`formatShortcutForDisplay` 把 `cmd+b` 映成 `["⌘","B"]`（Mac）或 `["Ctrl","B"]`（其他），拼成一个字符串；`ShortcutBadge` 再按字符拆。Mac 上每段恰好一个字符所以对，别的平台不对。照抄这两段逻辑的运行结果：
  ```
  cmd+b        mac: ["⌘","B"]      other: ["C","T","R","L","B"]
  cmd+shift+c  mac: ["⌘","⇧","C"]  other: ["C","T","R","L","S","H","I","F","T","C"]
  shift+f      mac: ["⇧","F"]      other: ["S","H","I","F","T","F"]
  ```
- **触发条件与后果**：Windows 或 Linux 上打开命令面板或快捷键帮助：带修饰键的十五条命令（侧栏开合、复制页面地址、聚焦搜索、快捷键帮助；迭代与模块两页的收藏；工作项的订阅、改迭代、改模块、删除、复制编号、复制标题；三种页的复制链接）的标记是一串单字母键帽，读不出是哪个组合。自托管的用户多数在这两个平台上。
- **建议**：`formatShortcutForDisplay` 返回数组，`ShortcutBadge` 逐段画一个 `kbd`；加一格在 `navigator.platform` 不是 Mac 时断言 `Ctrl`、`B` 两个键帽。工作量 小。
- **裁定核对**：`plane-diff.md`、`frontend-changes.md`、M3 交接 `:46`（只登记了 “then” 是英文）里没有这一条。Plane 同，属继承下来的缺陷。

### S29-04 快捷键按 e.key 比对，带 Shift 的标点按不出来

- **位置**：`C/power-k/core/shortcut-handler.ts:15-26`（`formatModifierShortcut` 取 `e.key.toLowerCase()`）；登记了这类快捷键的命令：`C/power-k/ui/pages/context-based/work-item/copy-commands.ts:43`（`cmd+shift+'`）、`:61`、`cycle/commands.ts:46`、`module/commands.tsx:110`（都是 `cmd+shift+,`）
- **现状与证据**：按下 Shift 时 `KeyboardEvent.key` 是移位之后的字符：美式键盘上 Shift+`,` 的 `key` 是 `<`，Shift+`'` 是 `"`。处理器拼出 `cmd+shift+<`，登记的是 `cmd+shift+,`，查不到。字母不受影响（`C` 被 `toLowerCase` 拉回 `c`，`shift+f`、`shift+s`、`cmd+shift+c` 都有 e2e 或单测在按）。e2e 里按过的修饰组合只有 `ControlOrMeta+/`、`Shift+S`、`Shift+F`，没有这两条。
- **触发条件与后果**：在工作项、迭代或模块页按面板上标着的 “复制 URL”（⌘⇧,）或 “复制标题”（⌘⇧'）：没有反应。Windows、Linux 上按 UI Events 的规定必然如此；macOS 上 Cmd 按下时标点是否仍取移位字符我没有实测，所以把握记“中”。同一个写法在非美式布局上还有一例：德语键盘的 `/` 要 Shift+7，`cmd+/`（快捷键帮助）成了 `cmd+shift+/`，同样查不到。
- **建议**：标点与数字用 `e.code` 比（`Comma`、`Quote`、`Slash`），字母照旧用 `key`；或把这两条改成不带 Shift 的组合。加一格按 `{ key: "<", code: "Comma", shiftKey: true, ctrlKey: true }`。工作量 小。
- **裁定核对**：`frontend-changes.md:249`、`:261`、`:282` 只定了 `shift+f`、`shift+c`、`shift+m`；没有关于标点的裁定。另记一件不算缺陷的：`cmd+f` 被登记为“聚焦页头搜索”（`config/miscellaneous-commands.ts:67`），焦点不在输入框时它盖掉浏览器自己的查找，Plane 同，文档里没有裁定，提请负责人知道。

### S29-05 侧栏挂两份，窄窗口下的自动收起与点外面收起互相抵消

- **位置**：`C/sidebar/sidebar-wrapper.tsx:38-42`（点外面）、`:44-47`（窗口变窄）；`C/sidebar/resizable-sidebar.tsx:184`、`:228`（`children` 画两遍：主栏与浮出栏）；`app/(all)/[workspaceSlug]/(projects)/_sidebar.tsx:50`
- **现状与证据**：`ResizableSidebar` 把同一个 `<AppSidebar />` 画两份（M7 P7 spec `:307` 记着“侧栏挂两份”），于是 `SidebarWrapper` 有两个实例，各有一个 `useOutsideClickDetector` 与一个看窗口宽度的 effect。两处都调不带参数的 `toggleSidebar()`（`core/store/theme.store.ts:72-79`，取反），判断用的是各自渲染时的 `sidebarCollapsed`。同一次事件里两份都看到“没收起”，各取反一次。探针（真的 `ResizableSidebar` 与 `SidebarWrapper`，主题 store 以一个可观察对象代替）：
  ```
  copies of the wrapper: 2
  narrowed to 700: toggles: 2 collapsed: false
  outside press at 700: toggles added: 2 collapsed: false
  ```
- **触发条件与后果**：窗口窄于 768px（半屏的浏览器窗口就是），侧栏开着：本该自动收起，实际收起又弹回；点页面空白处同样。侧栏一直占着约 250px，只能用开合按钮或 `Ctrl+B` 收。手机上侧栏是绝对定位盖在正文上，点正文收不掉。
- **建议**：两处都改成给定值的 `toggleSidebar(true)`（幂等）；更干净的是把这两个副作用提到只挂一份的 `ProjectAppSidebar`（`_sidebar.tsx`）。加一格渲染真的 `ResizableSidebar` 断言收起。工作量 小。
- **裁定核对**：M7 P7 spec `:307` 只说“读是一个请求，DOM 是两份”；M3 交接 `:29`（层叠顺序，手机与桌面）与 M3-05 进了 v0 之后，说的是层叠不是这件事；没有相关裁定。Plane 同。

### S29-06 页头的项目切换器用当前项目的默认页签去开目标项目

- **位置**：`C/navigation/project-header.tsx:43-61`（`navigationItems`、`useTabPreferences(projectId)` 都取当前项目）、`:89-95`（`getTabUrl(workspaceSlug, value, validatedDefaultTabKey)`，`value` 是目标项目）
- **现状与证据**：`default_tab` 是“每人每项目”的偏好（`plane-diff.md:151`，M3 设计 `:121`）。侧栏的项目行用目标项目自己的偏好与可用页签算去处（`C/workspace/sidebar/projects-list-item.tsx:101-114`）；页头的切换器却拿当前项目的偏好、并用当前项目开着哪些功能来“验证”它。
- **触发条件与后果**：项目 A 的默认页签设为“迭代”，项目 B 没开迭代。在 A 的任何页面用页头的下拉换到 B：去了 `/…/projects/B/cycles`，看到的是“迭代未启用”的页，而不是 B 的工作项；B 自己设的默认页签也不起作用。从侧栏点 B 则是对的，两个入口不一致。
- **建议**：切换器对目标项目取 `getNavigation(value)` 与它的功能开关算去处（没取到偏好时落工作项，与侧栏同一个函数）；把“某项目该开在哪个页签”抽成一个纯函数，两处共用。工作量 小。
- **裁定核对**：M3 设计 3.18、7.6 与 `frontend-changes.md:372` 只定了“取到之前不提供修改”；没有关于切换器去处的裁定。另见跨片线索：侧栏的去处也只在目标项目的偏好已在本次会话里取过时才是它的默认页签（偏好随项目的包装层逐个取）。

### S29-07 全局单键快捷键不看弹窗与菜单

- **位置**：`C/power-k/core/shortcut-handler.ts:31-42`（只认输入框与可编辑区域）、`:65-92`；可用而没用上的 `core/store/command-palette.store.ts:87`（`isAnyModalOpen`）
- **现状与证据**：处理器挂在 `document` 上，放行条件只有“目标不是 `input`、`textarea`、ProseMirror、`contenteditable`”与 `e.defaultPrevented`。弹窗（Headless UI 的 `Dialog`）打开时后面的页面是 `inert`，但焦点在弹窗里的按钮上时，按键照样冒到 `document`。e2e 的 C12 (review) 就是先聚焦一个按钮再按 `c` 来开新建弹窗（`e2e/stories/issue/editor-review-interactions.spec.ts:290-291`），说明“焦点在按钮上即生效”是现状；弹窗开着时走的是同一条路，没有别的判断。这一条我没有在浏览器里跑，把握记“中”。
- **触发条件与后果**：工作项页上打开删除确认框（或任何初始焦点落在按钮上的弹窗），按 `i`：`assign_work_item_to_me` 直接发 PATCH 把工作项指派给自己（`work-item/mutation-commands.ts:95-99`），发生在弹窗后面；按 `g` `h` 整页跳走；按 `c` 再叠一个新建弹窗。带键入查找的下拉菜单开着时，键入的字母若没有被菜单 `preventDefault`，也会被当成快捷键（推断，没有逐个菜单核）。
- **建议**：处理器在目标位于 `[role="dialog"]`、`[role="menu"]`、`[role="listbox"]` 之内时不处理单键与序列（`Cmd+K` 照旧）；或由宿主给一个“此刻不收快捷键”的谓词。加两格（弹窗里的按钮上按 `i` 不发写）。工作量 小。
- **裁定核对**：`frontend-changes.md:383`（弹窗改用 Headless UI v2）与 M3 交接没有提快捷键；M7 交接 `:293`（面板晚到的命令）与 M6-M8-21 是别的事；没有相关裁定。Plane 的新面板同。

### S29-08 加一个带子页的命令要动八九处，页与命令之间以 unknown 传值，两个宿主各抄一份

- **位置**：
  - 命令的定义：`C/power-k/config/**`、`C/power-k/ui/pages/context-based/**/commands.ts(x)`（各自的键联合类型与记录）；次序表 `config/navigation/root.ts:18-50`、`config/creation/root.ts:15-22`
  - 页的并行登记：`C/power-k/core/types.ts:28-51`（`TPowerKPageType`）、`ui/modal/constants.ts:14-72`（占位，`Record` 有守卫）、`ui/pages/open-entity/root.tsx:22-38`、`ui/pages/preferences/root.tsx:27-30`、`ui/pages/context-based/work-item/root.tsx:47-82`、`module/root.tsx:43-54`（四处 `activePage === "…" &&`，没有穷尽检查）
  - 无类型的交接：`core/types.ts:95`（`onSelect: (data: unknown, …)`），消费处的断言 `config/navigation/project-commands.ts:103`、`:138`、`:173`、`:233`，`workspace-commands.ts:78`、`:141`、`:239`，`config/preferences-commands.ts:107`、`:122`、`:137`
  - 两个宿主：`C/power-k/ui/modal/wrapper.tsx:38-114` 与 `C/navigation/top-nav-power-k.tsx:113-208`（选命令、选页内项、Cmd+K、Escape、Backspace 各一份）；`activePage` 在 store 里两边共用，`activeCommand` 与 `shouldShowContextBasedActions` 两边各持一份（`projects-app-provider.tsx:33-34`、`top-nav-power-k.tsx:33-34`）
- **代价**：下一次加“打开某个 X”的命令，要改：命令的键类型与记录、次序表、`TPowerKPageType`、占位表、页的根组件里加一支、菜单组件、两种语言的两个键，另加特征测试的表——八九处，只有占位表与命令记录两处漏了会编译不过；页的根组件漏一支时面板打开是空的，次序表漏一行时命令定义了却永远不出现。页交给 `onSelect` 的东西与命令期待的东西只靠约定对上（“打开迭代”期待一个 `Cycle`，“改迭代”期待 `string | null`），配错了类型不报。改面板的键盘行为（例如 S29-07）要在两个宿主各改一次，两份已有出入（`shouldFilter` 的条件、Backspace 是否 `preventDefault`、Escape 是否先清查询）。
- **建议**：把页并进命令：`{ type: "change-page", placeholderKey, renderPage: (props: { onPick: (item: T) => void }) => ReactNode, onSelect: (item: T, ctx) => … }`，以泛型把两头连起来；`TPowerKPageType`、占位表与四个根组件随之删除，store 只记“当前命令的 id”。两个宿主共用一个 `usePaletteHost(context)`（选择与键盘），各自只管外壳。次序用命令上的一个序号或分组内的数组次序，不另立表。工作量 大（可分两步：先抽宿主的 hook，中；再并页，中到大）。
- **裁定核对**：`frontend-changes.md:278`（M6/P7c 把导航命令按层级拆成两个文件，“只搬不改”）、`plane-diff.md:698`（T16 复审过“顶部与弹窗两个真实宿主”）说明两个宿主与这套登记是已知的现状，但没有“维持不合”的裁定；总体设计 §6.1、§6.3 不要过度设计，这里是反过来——并行的表太多。

### S29-09 命令注册表每次渲染清空重灌并被深拷贝，读它的页又不是 observer

- **位置**：`C/power-k/config/commands.ts:17-35`（每次渲染返回新数组）、`C/power-k/global-shortcuts.tsx:47-50`（依赖里有 `commands`，于是每次渲染 `clear()` 再 `registerMultiple`）、`C/power-k/core/registry.ts:39-49`（`commands: observable`，深）、`:77-132`（七个 `computedFn`，以 `ctx` 对象为键）、`C/power-k/ui/pages/default.tsx:19-27`（读注册表的组件不是 `observer`）、`ui/modal/shortcuts-root.tsx:33`（同）
- **现状与证据**：`node -e` 的结果（同一个 `makeObservable(this, { commands: observable })` 的 Map）：
  ```
  same object: false | observable: true
  icon same fn: false | isAction: true
  forwardRef same: false | observable: true | render same: false
  iconNode same: false | observable: true | type same: false
  icon identity stable across re-register: false
  ```
  即每次登记，五十多个命令对象各被 MobX 拷成一个可观察对象，函数（`action`、`isVisible`、函数组件 `icon`）被包成 action，`forwardRef` 的图标与 `iconNode` 的 React 元素（`module/commands.tsx:84`）也被拷贝、`type` 换了身份。而这发生在提供者的每一次渲染之后。读的一头：`computedFn` 的键是每次都新的 `ctx`，记忆化从不命中；快捷键处理器在响应式环境之外调它，本来就不记忆；默认页与快捷键帮助不是 `observer`，注册表变了也不重画。
- **代价**：（1）每次渲染白做五十多次深拷贝，图标组件的身份每次都变，面板重画时全部重挂；（2）面板开着时，权限或项目数据晚到不会让默认页的命令更新，除非 `context` 恰好也变（工作项页上因为 `projectId` 会变而没事，项目页上要关了再开）；（3）以后有人往命令里放一个不是普通对象的值、或依赖组件身份的图标，会被悄悄改写，很难查。这一条的事实部分把握高，后果的大小把握中。
- **建议**：命令是不变的配置，不需要 MobX：提供者 `useMemo` 出列表、经 React context 交给两个宿主与处理器，注册表退化成几个纯函数（`visible(commands, ctx)`、`byShortcut(…)`）。最小的改法是 `commands: observable.shallow` 加上只在命令的 id 与快捷键变了才重灌。工作量 中；与 S29-08 一起做更省。
- **裁定核对**：`v0-design.md` §7.7（store 的规矩）没有涉及；M7 交接 `:293`（面板晚到的命令）说的是晚到之后的选中行，与这里的“不重画”是同一片地方的不同现象，登记给 M8 定而未改；没有关于注册表形态的裁定。另记给 S21：store 反过来从组件目录导入注册表（`core/store/power-k.store.ts:9-11`）。

### S29-10 测试：关键路径缺格

- **位置**：`core/components/issues/fake-body-images.tsx:44-47`（假 nerve 原样回写）；`C/power-k/core/shortcut-handler.test.ts`（57 行，只有 Cmd+K）；`C/power-k/ui/renderer/shortcut.test.tsx`（18 行，只有“没有匹配”的一句）；没有测试的源文件：`C/power-k/core/registry.ts`、`C/power-k/ui/modal/command-item-shortcut-badge.tsx`、`C/navigation/use-responsive-tab-layout.ts`、`C/navigation/project-header.tsx`、`C/navigation/tab-navigation-root.tsx`、`C/sidebar/resizable-sidebar.tsx`、`C/sidebar/sidebar-wrapper.tsx`、`C/power-k/menus/members.tsx`
- **现状与证据**：这一片测试的写法是好的（第 5 节），缺的是几条恰好出错的路径：
  - 自动保存的三份测试（`autosave-retention.test.tsx`、`issues/autosave.test.tsx`、`autosave-races.test.tsx`）里，nerve 的回答永远等于发出的值，S29-01 因此看不见。这是夹具的假设与真的后端不符，不只影响这一个 hook。
  - `ShortcutHandler` 的序列、单键、修饰键的拼法、输入框的守卫没有直接的格；只有 `cycle-command.test.tsx:197-227` 与 `use-favorite-command.test.tsx` 顺带按过 `Shift+C`、`Shift+F`。S29-04、S29-07、S29-12 都落在没测的部分。
  - 标记的格式（S29-03）、成员菜单（S29-02，`menus/search.test.tsx` 的表里没有它）、页签栏的宽度计算（S29-11）、项目切换器（S29-06）、两份侧栏（S29-05）没有测试。
  - 没有一格断言“同一页上可见的命令之间快捷键不重复”。现在 `gs`、`os`、`gr` 各有两条命令，靠 `isVisible` 里的 `!baseProjectConditions` 互斥（`workspace-commands.ts:225-255`）；注册表对重复是后者静默覆盖（`registry.ts:99-107`）。`commands.test.tsx` 的表已经有每页的可见性，加三行就能断言；工作项命令内部有这一格（`cycle-command.test.tsx:202-203`）。
- **代价**：下一次改这些地方没有会红的测试；S29-01 这一类“后端会改写”的问题在别的字段上还会再出现。
- **建议**：先补夹具的改写开关与 S29-01 的两格；`shortcut-handler.test.ts` 补一张表（单键、序列、`shift+字母`、标点、输入框里不触发、弹窗里不触发）；`commands.test.tsx` 加“每页可见命令的快捷键唯一”。工作量 中。
- **裁定核对**：M8 P5 spec `:324` 写明两种竞态“不进 e2e，以 hook 与 store 一起渲染证”，没有涉及夹具是否改写；无其他裁定。

### S29-11 页签栏的宽度计算在藏过页签时不给“更多”按钮留位

- **位置**：`C/navigation/use-responsive-tab-layout.ts:97-114`（`remainingItems = visibleNavigationItems.length - (i + 1)`）、`:153-158`（有用户藏起的页签时 `hasOverflow` 恒真）；`C/navigation/tab-navigation-root.tsx:151`（容器 `overflow-hidden`）、`:156`、`:187`（`itemRefs` 以全部页签里的下标存）
- **现状与证据**：循环的 `i` 是页签在“全部页签”里的下标，`visibleNavigationItems.length` 是“没被藏起的页签”的个数，两者相减得到的“后面还剩几个”在藏过页签时不对；而且只要用户藏过一个页签，“更多”按钮就一定要画，循环却只在“后面还有没藏的页签”时才留它的 40px。没有跑，靠读代码，把握“中”。
- **触发条件与后果**：用户把一个页签收进“更多”之后，容器宽度落在“刚好放下全部可见页签、放不下再加 44px”的一段里：“更多”按钮被 `overflow-hidden` 裁掉，被藏的页签没有入口（“显示”只在这个菜单里）。常见的桌面宽度下容器很宽，碰不到；窄窗口或项目名很长时会。
- **建议**：`reservedSpace` 改为“后面还有可见页签，或有用户藏起的页签”时都留；循环改为直接遍历 `visibleNavigationItems` 并按 key 取元素，不再混用两种下标。工作量 小。
- **裁定核对**：`frontend-changes.md:372`、M3 设计 3.18 只涉及偏好的读写；没有相关裁定。Plane 同。

### S29-12 ShortcutHandler 的三个小毛病

- **位置**：`C/power-k/core/shortcut-handler.ts:110-136`、`:69`、`:38-39`
- **现状与证据**：
  1. `:112` 对任何没有修饰键的按键都 `this.sequence += key`（方向键是 `"arrowdown"`，Tab 是 `"tab"`），`:124` 只在长度为 1 时查单键；不匹配的序列要等 1 秒才清，期间每按一键又重新计时。按过任意一个无关的键之后 1 秒内，`c`、`s`、`p` 这些单键不生效；`g` 之后按错一键，再按 `g` `h` 也无效。
  2. `:69` 的 `e.key.toLowerCase()` 没有判空：浏览器的自动填充会在输入框上派发没有 `key` 的 `keydown`（个人设置页挂着这个提供者），这时抛 `TypeError`，只是控制台多一条错误。把握低。
  3. `:39` 只认 `contenteditable="true"`，`""` 与 `"plaintext-only"` 不认；用 `isContentEditable` 更稳。
- **建议**：序列只在“当前串是某个已登记序列的前缀”时保留，否则清空并把这一键当作新的开头；`key` 判空；用 `isContentEditable`。工作量 小。
- **裁定核对**：无。

### S29-13 清理项

- **位置与内容**（都小，可顺手改；工作量合计 小到中）：
  - **死字段与死 prop**：`TNavigationItem` 的 `name`、`icon`（`C/navigation/tab-navigation-root.tsx:32-41`，`use-navigation-items.ts:47-89` 逐项填了英文名与图标，没有读者）；`ResizableSidebar` 的 `defaultWidth`、`defaultCollapsed`（`C/sidebar/resizable-sidebar.tsx:20`、`:23`，调用方还在传）；`onCollapsedChange={toggleSidebar}` 让 effect 每次把同一个值再写一遍 store 与 localStorage（`:156-158`）。
  - **死分支**：`C/power-k/config/miscellaneous-commands.ts:27-28` 的 `topNavSearchInputRef` 没有任何地方赋值（store 里的字段与 setter 一并是死的，S21）；`C/navigation/top-nav-power-k.tsx:184-190` 给 cmdk 的行调 `focus()`，行不可聚焦，是空操作。
  - **重复**：`C/navigation/tab-navigation-root.tsx:94-96` 把 `useNavigationItems` 已经过滤、排序过的结果再过滤、排序一遍；`C/power-k/ui/pages/open-entity/project-cycles-menu.tsx` 与 `project-modules-menu.tsx` 逐行相同只差域名，两份测试（178 与 180 行）也是，`work-item/cycle-command.test.tsx` 与 `module-command.test.tsx`（387 与 393 行）同；`project-actions-menu.tsx` 与侧栏项目行的菜单见 S27-04。
  - **没登记过的英文字面量**（M3 交接 `:46` 登记了面板里的 “then” 与 “Clear context (Backspace)”，这里是另外的）：`C/editor/embeds/mentions/user.tsx:43` 的 “@suspended user”（成员目录里没有这个人时显示，未必是停用）；`C/power-k/ui/pages/context-based/work-item/priorities-menu.tsx:32` 的 `priority.title`（常量本身只有英文，见跨片线索）；`C/power-k/ui/modal/header.tsx:53-58` 的清除按钮没有名字也没有 `type="button"`；`C/power-k/ui/modal/shortcuts-root.tsx:60` 的 `id="search"` 过于通用。
  - **空转的状态**：`work-item/states-menu.tsx:33`、`labels-menu.tsx:33` 在目录没读到时一直转圈，读失败也不说（迭代、模块、视图的菜单在 M6/P7c 已各有交代）；成员菜单（`menus/members.tsx`）没有空与加载的文案；`discard`、`resume`、`retry` 在有写在外时静默不做（`use-confirmed-autosave.tsx:216`、`:221`、`:230`），按钮却可点。
  - **其他**：`C/power-k/utils/navigation.ts:16`、`:21` 的 `console.warn`；`C/editor/lite-text/editor-implementation.tsx:128-129` 与 `toolbar.tsx:54-55` 的 `@ts-expect-error` 加 “TODO: toolbar homogenization”（Plane 留下）；每颗星各起一个 `useLocalStorage`（`C/favorites/use-favorite-toggle.ts:51`，读一次存储、挂一个监听），其实只用它的写；拖动侧栏宽度时每次 `mousemove` 写一次 localStorage（`resizable-sidebar.tsx:152-154` 经 `_sidebar.tsx:30`）。
- **裁定核对**：M3 交接 `:46-61` 与 M8 设计附录 A 的 M3-11/12、M3-15、M3-20、M3-21 已登记的（面板三处文字、编辑器文字的翻译方式、打开 200 毫秒内的输入、弹窗的可及名）不在上面；M6-M8-19（访客看到项目设置的命令）、M6-M8-21（子页没有选中的行）、M7 交接 `:293`（晚到的命令）同样不重复报。

## 4. 架构与 SOLID

- **职责划分**：`power-k` 分 `config`（命令表）、`core`（类型、注册表、快捷键）、`ui`（两层：`modal` 的外壳与 `pages` 的子页）、`menus`（纯展示的列表），方向是对的。工作项命令拆成 `context`（读与范围）、`writes`（经队列的写与守卫）、三组命令，是这一片里最干净的一块：命令只描述“做什么”，写的守卫（范围、会话、轮到时再核一次 `canEdit`）集中在 `writes.ts:19-39`，测试也因此好写。`favorites/use-favorite-toggle.ts` 让星与面板命令共用一半逻辑，同理。入口规则（`intakeEntryOn`、`viewEntryOn`、`planningEntryOn`）由侧栏、页签栏、面板三处共用一个纯函数，值得保留。
- **开闭**：命令这个扩展点名义上是“加一条记录”，实际被并行的表拖住（S29-08）。`TPowerKCommandGroup` 里的 `general`、`settings` 没有命令在用。`POWER_K_GROUP_PRIORITY`、`CONTEXT_ENTITY_MAP` 用 `Record` 是对的，漏改会编译不过。
- **依赖方向**：两处反向：store 从组件目录导入注册表（`core/store/power-k.store.ts:9-11`）；`ui/renderer/command.tsx:14` 与 `ui/modal/context-indicator.tsx:13` 从 `pages/context-based` 的桶文件取常量，而桶文件同时导出整棵上下文页（`pages/context-based/index.ts:7`），外壳因此依赖了全部子页。组件直接碰传输层的没有；`search-menu.tsx:25-30` 经 `useIssueDetail().rootIssueStore.rootStore.…` 取工作区与项目目录，是拿根 store 当服务定位器用，别处都经各自的 hook。
- **`useConfirmedAutosave`**（254 行的一个函数，另带两个展示组件，同文件 333 行）：一个可变的 `owner` 有 16 个字段，混着去抖、在途的写的账、保留的快照、冲突的判断、恢复历史版本的替换、卸下时的冲刷与状态的上报；正确性靠一段八行的说明里的次序不变量（`:125-132`：store 同步收下回答、React 在同一个微任务里画、写的 Promise 要经过后续的读才回来），这是跨了三个模块的时序假设。S29-01 与 S23-01 都出在“新的底来了怎么办”这一个 effect 上。建议修 S29-01 时把它拆成一个不依赖 React 的状态机（事件：编辑、定时到、写答到（带存下的值）、写被拒、底变了、卸下、再挂），hook 只做接线；这样竞态可以用纯函数的表来测，不必再靠扣住请求去凑时序。
- **接口隔离**：`IPowerKCommandRegistry` 15 个成员，读者各用两三个；`TPowerKContext` 把路由参数、界面开关与四个 setter 揉在一起，命令的 `action` 多数只用 `params` 与 `navigate`。`DescriptionInput` 16 个 prop，其中 `swrDescription` 三个调用方都不传（S23-01 的成因之一）。
- **重复的机制**：两个面板宿主（S29-08）；两份侧栏（S29-05 的根源，M7 已知）；项目的导航项在侧栏与页签栏各一份（S27-05）。
- **过度设计**：没有发现为假想的将来留的钩子。`use-project-actions.ts` 的两个只转发的回调、`sidebar-item.tsx` 里只为分节的注释横幅属于轻的那种。

## 5. 测试

- **好的**：这一片的测试大多测行为，不测实现。典型的三种写法都值得保留：
  - 真的 store 加假的传输层（`fake-nerve`、`issueStoreTab`、`favoritesTab`），请求由测试自己放行，于是“写在外时又来一笔”“答到之前换了路由或账户”这类次序可以确定地摆出来（`work-item/commands.test.tsx:146-164`、`:193-211`、`:260-278`；`favorite-star.test.tsx` 全篇）。
  - 表驱动的特征测试：`config/navigation/commands.test.tsx` 一张表钉住 26 条命令的次序、形状、去处与五种页面上的可见性，M6/P7c 的“只搬不改”就是靠它证的。
  - 钉住第三方库的行为：`command-item.test.tsx`、`menus/search.test.tsx` 用真的 cmdk 证“同名两行各能选到”“改名之后按新名找到”。
- **脆或难读的**：
  - `navigation/use-tab-preferences.test.ts` 把 hook 当普通函数调（文件头自己写了 “The hook runs as a plain function, outside React”）；hook 里一旦加一个 `useCallback` 就整份报 “Invalid hook call”。S28-10 报过同一代写法。
  - 位置参数的布尔矩阵：`work-item/commands.test.tsx:166-175` 的 `[15, 15, true, false, true, true, true]` 七列、`setup` 五个位置参数，读的人要数列；扫描的 `max-params` 三条都在这类。
  - 测试名两种风格混着：成句的（“is pressed alone: its row's link is not followed…”）与驼峰标识符加补充说明的（`scopeSwitchOmitsProjectAndDropsOldResultsImmediately`、`ownOnlyAdminAndArchiveUseReturnedGrant: …`）。
  - 每个 jsdom 的文件各抄一遍同样的搭台（`ResizeObserver` 的桩、`scrollIntoView` 的桩与恢复、`IS_REACT_ACT_ENVIRONMENT`、`createRoot` 与卸下），本片 39 个测试文件里有 23 个各有一份；属 S34 的横切，这里只记数。
  - 成对拷贝的测试（迭代与模块的菜单、命令）见 S29-13。
- **缺的**：见 S29-10。最要紧的一条是夹具的 nerve 不改写它收到的值。
- **空转的断言**：没有发现。`sidebar-item.test.tsx:85-90` 的最后一格其实是类型检查（`@ts-expect-error`），运行时的断言只是陪衬，写明了也无妨。

## 6. 核过、没有问题的

- **命令面板有查询时不列命令**（`commands-list.tsx:35`、`:52`，`wrapper.tsx:137`）：是裁定，`plane-diff.md:696`“命令根页空查询保留命令，非空改经原生工作项搜索和显式项目目录本地过滤”。
- **改主题之后整页重载**（`config/preferences-commands.ts:35-53`）：同一行裁定“主题确认后才应用/重载”。
- **快捷键的重复**：`gs`、`os`、`gr` 各两条，由 `!baseProjectConditions` 互斥（`workspace-commands.ts:224-255`），`commands.test.tsx` 的表里每页都只亮一条；`s` 在工作项与模块两个上下文各一条，按上下文互斥；`cmd+shift+,` 三条同理。单键（`c`、`s`、`p`、`a`、`i`、`l`、`m`）没有一个是序列（`n?`、`g?`、`o?`）的开头，序列先于单键查，`n` `c` 不会误触 `c`。只是没有守卫（S29-10）。
- **两个面板共用 `activePage` 会不会串**：顶栏的面板只在自己开着时才处理“点外面”（`use-expandable-search.ts:39-43`），弹窗面板的复位只在自己关上时跑（`wrapper.tsx:117-123`）；路由一变两边都收（`projects-app-provider.tsx:39-45`、`top-nav-power-k.tsx:60`）。没有找到串的路径。
- **`Cmd+K` 关面板时不会又被 document 上的处理器打开**：React 的根就在 `document` 上，`stopPropagation` 挡不住同节点的监听，所以处理器看 `e.defaultPrevented`（`shortcut-handler.ts:67`）；两个宿主都先 `preventDefault`。`shortcut-handler.test.ts` 与 `wrapper.test.tsx:139-184` 钉着。
- **工作项命令用旧的闭包去改新的工作项**：`capture()` 取的是界面生命周期加权限身份，写在队列轮到时再核一次（`writes.ts:28-31`）；`commands.test.tsx:193-219` 证了 A→B→A 与换工作区两种。
- **导航命令的去处都有路由**：逐条对过 `app/routes/core.ts`（`drafts`、`notifications`、`profile/:userId`、`workspace-views/:id`、`projects/archives`、`settings/profile/:tab` 都在）。
- **去抖的 1.5 秒里离开会不会不问就丢**：不会。一变脏就报 `submitting`，离开的确认随之挂上；应用内的离开由卸下时的冲刷发出（`use-confirmed-autosave.tsx:102-114`）。冲刷失败是静默的（`.catch(() => undefined)`），这是 Plane 原有的“离开时存最后一次”的做法，M8 P5 spec `:268` 写明沿用。S23 的第 6 节有同一条。
- **两笔在外时改回第一笔的值**（M7-M8-19.2）：`:135` 的 `writing.every` 与 `:178` 的 `inFlight === 1` 是对的，`autosave-races.test.tsx:177-198` 证了；前提是回声等于发出的值（S29-01）。
- **恢复历史版本时正在途的自动保存**：`replaceWith` 先把版本加一、清定时（`:247-250`），在途的那一笔回来时版本不等、值不等，不确认；恢复经同一个队列排在它后面，最后的值是恢复的值。
- **编辑器在 `editable` 变化时重建会不会丢本地输入**：不会，重建时的 `initialValue` 取的是 hook 的本地值（`description-input/root.tsx:224`）；验证图片时用 `inert` 而不是切 `editable`，就是为了不重建（`:214-215`）。
- **`useEditorLabels` 每次渲染返回新对象会不会让编辑器重建**：不会，`use-editor.ts:91` 的重建依赖只有 `[editable, images?.signal]`。
- **“离开项目”只给不是管理员、成员的人**（`project-actions-menu.tsx:77`）：与 Plane、与侧栏相同，管理员与成员在成员页离开（`frontend-changes.md:370`；S27 第 6 节同）。
- **星只在侧栏读到收藏之后才出现**（`use-favorites-offered.ts:27-29`）：M7 P7 spec 2.2、R9 的裁定；通知页没有侧栏所以没有星，是设计。
- **`ShortcutBadge`、`KeySequenceBadge` 用数组下标作 key**：列表不重排，没有后果。
- **`use-confirmed-autosave.tsx:43-54` 的四处非空断言**：都在 `dirty` 为真（`kept?.dirty` 为真）之后，`kept` 必有。

## 7. 复核

复核者没有看审查过程，先只看各条的位置、从代码重新推一遍，再对照审查者的说法。“重要”一条逐条核；“一般”十条都看了（缺陷类七条逐条推过，架构两条数过代价，测试一条对过清单）；“轻微”两条（S29-12、S29-13）按规定没有核。

- **跑过的**：
  1. Go 的 overlay 探针（准则 §2）：`cd server && go test -short -p 2 -overlay <overlay.json> -run TestS29VerifyProbe -v ./internal/modules/issue/adapter/content/`，文件在 `.superpowers/sdd/final-reviews-1224/tmp/S29-verify/`（`probe_test.go`、`overlay.json`），看 `Sanitizer.Clean` 对十种编辑器输出的回答。
  2. 已有的 `pnpm exec vitest run core/components/issues/autosave-races.test.tsx`（6 例过）。
  3. 一段 `node -e`（真的 `mobx`，不落文件）核 S29-09 的深拷贝。
- **没有跑的**：审查者用的“仓库之外的 vitest 配置加探针文件”超出准则 §2 的字面（“不新增文件”），复核没有重做。所以 S29-01 的前端一半、S29-02 到 S29-07、S29-11 都是读代码推出的，审查者贴的探针输出我没有独立重现，只核了它与代码推出的结果一致。
- 源码树与已有文档没有改动；`git status` 里除各切片记录外没有新东西。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S29-01 | 成立 | 重要 | 跑（后端的改写）＋读（前端的后果） | 见下面“S29-01”。触发的窗口比审查者写的还宽 |
| S29-02 | 成立 | 一般 | 读 | `C/power-k/menus/members.tsx:36-49` 不给 `value`。cmdk 1.1.1 的 `dist/index.mjs`：没有 `value` 时取行的 `textContent`，选中按值全等，取“选中的行”用 `querySelector('[cmdk-item][aria-selected="true"]')`（第一个），方向键以它为起点找下一行再把值设过去，值相同就不动。`ProfileAvatar` 不论有没有头像图片都画同一个字母（`core/components/assets/profile-image.tsx:36-56`），所以同名即同值。`C/power-k/menus/search.test.tsx:3-8` 的说明与 `frontend-changes.md:288` 写的是同一机制，那张表（`:48-67`）里确实没有成员菜单；`display_name` 只有非空约束（`server/migrations/sql/00001_identity_users.sql:13`）。鼠标可选，一般合适 |
| S29-03 | 成立 | 一般 | 读 | `C/power-k/ui/modal/command-item-shortcut-badge.tsx:67` 是 `parts.join("")`，`:77` 是 `split("")`，`:80` 再 `toUpperCase()`：非 Mac 上 `cmd+b` → `"CtrlB"` → C、T、R、L、B 五个 `kbd`。两处使用（`command-item.tsx:70`、`ui/renderer/shortcut.tsx:95`）都经它，没有别的格式化。带修饰键的命令数过，正好十五条。只是显示，快捷键本身照常，一般合适 |
| S29-04 | 成立 | 一般 | 读 | `C/power-k/core/shortcut-handler.ts:22` 取 `e.key.toLowerCase()`，`registry.ts:109-132` 查表只做 `toLowerCase`，没有把移位后的标点映回去；登记的四处如其所列。Shift 按下时 `key` 取移位后的字符是 UI Events 的规定，Windows、Linux 成立；macOS 上 Cmd 按下时的取值我同样没有实测，把握保持“中”。面板里点选仍可用，一般合适 |
| S29-05 | 成立 | 一般 | 读 | `C/sidebar/resizable-sidebar.tsx:184`、`:228` 两处 `{children}`，`SidebarWrapper`（`(projects)/sidebar.tsx:28`）于是两份；`sidebar-wrapper.tsx:40`、`:45` 都是不带参数的 `toggleSidebar()`（`core/store/theme.store.ts:72-79` 取反），判断用各自渲染时闭包里的 `sidebarCollapsed`。窗口变窄：两份的 `useSize` 在同一个 resize 里更新，同一次提交里两个 effect 先后跑，第二个看到的仍是旧值。点外面：`document` 上两个 `mousedown` 监听同步先后跑（`packages/hooks/src/use-outside-click-detector.tsx:29-45`），第二个的回调还没换。都是取反两次。上游的挡只有一处：点在主栏里面时第二份因 `#main-sidebar` 的 `data-prevent-outside-click` 不触发，所以出错的只是点正文。手机上仍可经栏内的开合按钮与点导航项（`C/workspace/sidebar/sidebar-item.tsx:35`，只有被点的那一份调一次）收起，一般合适 |
| S29-06 | 成立 | 一般 | 读 | `C/navigation/project-header.tsx:43-61` 的 `navigationItems` 与 `useTabPreferences(projectId)` 都是当前项目的，`:92` 的 `getTabUrl(workspaceSlug, value, validatedDefaultTabKey)` 里 `value` 是目标项目；`tab-navigation-utils.ts:39-49` 只拼地址不验证。目标项目没开迭代时落在迭代列表页的 `PlanningDisabled`。侧栏的行用目标项目自己的（`C/workspace/sidebar/projects-list-item.tsx:101-114`） |
| S29-07 | 成立 | 一般 | 读 | `shortcut-handler.ts:31-42` 只认 `input`、`textarea`、`.ProseMirror`、`contenteditable="true"`，`:67` 只看 `defaultPrevented`。`isAnyModalOpen` 的读者只有浮层（`C/issues/peek-overview/view.tsx:113`、`:127`），power-k 里没有。`assign_work_item_to_me`（`work-item/mutation-commands.ts:87-99`）与 `writes.ts:19-39` 只核可编辑、范围与会话。没有在浏览器里跑：弹窗里按键冒到 `document` 是按 DOM 的规则推的；带键入查找的菜单若自己 `preventDefault` 就不受影响（没有逐个核）。把握保持“中”。要在确认框开着时按字母键，少见，一般合适 |
| S29-08 | 成立 | 一般 | 读（数过） | 照“加一个打开某个 X”数：键联合与记录（`config/navigation/project-commands.ts:30-51`，`Record`，漏了不过编译）、次序表（`navigation/root.ts:18-50`，漏了不报、命令不出现）、`TPowerKPageType`（`core/types.ts:28-51`，命令里写了新的 `page` 就必须加，等于有守卫）、占位表（`ui/modal/constants.ts:14`，`Record`）、根组件的一支（`open-entity/root.tsx:22-38`，漏了不报、面板是空的）、菜单组件、两种语言、特征测试的表：八到九处，数目属实。要补一句：其中命令记录、菜单组件、文案、测试是这件事本来的工作量，多出来的并行登记是四处，两处漏了不报；结论不变，量比“八九处”听上去的小。`onSelect(data: unknown)` 的十处断言如所列。两个宿主的出入对过两处：Escape（`ui/modal/wrapper.tsx:89-97` 有查询时只清不关，`C/navigation/top-nav-power-k.tsx:149-156` 清了也关）、Backspace（`wrapper.tsx:101` 总 `preventDefault`，`top-nav-power-k.tsx:158-167` 只在有子页时） |
| S29-09 | 成立 | 一般 | 跑（`node -e`）＋读 | `config/commands.ts:26-34` 每次渲染返回新数组，`global-shortcuts.tsx:47-50` 以它为依赖 `clear()` 再 `registerMultiple`，`registry.ts:44` 是深的 `observable`。以真的 mobx、同样的 `makeObservable` 跑：`same object: false \| observable: true`，`icon same fn: false \| isAction: true`，重灌之后 `icon` 的身份又变。事实成立；后果是白做的拷贝与隐患，没有看到用户可见的错误，一般合适。“默认页不是 observer、晚到的数据不重画”一句没有另核 |
| S29-10 | 成立 | 一般 | 读 | `C/issues/fake-body-images.tsx:44-47` 的 `patch` 把请求体原样并回去作回答；`shortcut-handler.test.ts` 全文只有 Cmd+K 一格；它列的八个源文件没有直接的测试（在 `web/apps/web` 的测试里搜过：`tab-navigation-root` 只被三份测试取类型，`sidebar-wrapper` 在两份收藏的测试里被替身换掉，`registry` 只在四份测试里作设施）；`registry.ts:89-117` 三张表都是 `Map.set`，重复时后者覆盖。“夹具不改写”是 S29-01 一直看不见的直接原因，随 S29-01 一起补 |
| S29-11 | 成立 | 一般 | 读 | 按 `C/navigation/use-responsive-tab-layout.ts:97-114` 推：全部页签 A–E、藏了 B，`itemRefs` 的下标是 0、2、3、4（`tab-navigation-root.tsx:156`、`:166` 取 `allNavigationItems.indexOf`），`visibleNavigationItems.length` 是 4；到 D（`i = 3`）时 `remainingItems = 4 - 4 = 0`，不留 44px，而后面还有 E；`:153-158` 只要有藏起的就画按钮。容器是 `overflow-hidden`（`tab-navigation-root.tsx:151`），列表是不换行的 flex（`packages/propel/src/tab-navigation/tab-navigation-list.tsx:14`）。计算的错成立；“按钮被裁掉”是按样式推的，没有在浏览器里量，把握保持“中” |
| S29-12、S29-13 | 没有核 | 轻微 | — | 按规定不核 |

### S29-01 的复核

先试着推翻，四个可能的挡逐个查过，都没有：

1. **nerve 是不是原样存。** 不是。`server/internal/modules/issue/app/update_core.go:98` 对收到的描述先 `Sanitizer.Clean`，`:296` 存 `clean.HTML`；标题在 `domain/patch.go:53` `TrimSpace`。探针的输出（节选）：
   ```
   in : <p class="editor-paragraph-block" data-id="a">don't say "hi" &amp; go</p>
   out: <p class="editor-paragraph-block" data-id="a">don&#39;t say &#34;hi&#34; &amp; go</p>      same: false
   in : …<code class="x" spellcheck="false">it's</code>…      out: …it&#39;s…                    same: false
   in : …style="text-align: center;">T</h1>                   out: …style="text-align: center">T</h1>  same: false
   in : …<span style="color: rgb(255, 0, 0);">red</span>…     out: …rgb(255, 0, 0)">red…           same: false
   in : …>a&nbsp;b</p>                                        out: …>a b</p>（裸的 U+00A0）        same: false
   in : …>plain text 中文“引号”</p>                            out: 相同                            same: true
   in : …>a &lt; b &gt; c</p>、带 `&amp;` 的链接、空段落、列表   out: 相同                            same: true
   ```
   所以：正文里有 ASCII 的 `'` 或 `"`（含代码）、有对齐或颜色时回声不等于发出的值；只有中文与中文引号、不带样式的正文不触发。
2. **前端发出之前或收下之后有没有规范化。** 没有。编辑器交出的是 `getHTML()`（`web/packages/editor/src/hooks/use-editor.ts:85`），tiptap 2.26.3 的 `getHTMLFromFragment` 取 `innerHTML`，文本节点里不转义引号；`core/store/issue/issue-write-fields.ts:31` 原样带出；`core/store/issue/issue.store.ts:33-48` 的 `choose` 把回答原样摊开。`web/` 里搜 `&#39;`、`&#34;` 没有相关的处理。
3. **冲突的一支走不走得到。** 走得到。它以 `retention` 为条件（`C/editor/use-confirmed-autosave.tsx:142`），三个产品宿主（详情 `C/issues/issue-detail/root.tsx:90`、浮层 `peek-overview/root.tsx:101`、收集箱 `C/inbox/content/root.tsx:165`）都经 `IssueDetailHost` 给了保留（`C/issues/detail-host.tsx:59`）。
4. **有没有裁定。** 没有。`docs/v0/M8-open-release/specs/P5-correctness.md:266-279`（§2.12）的现状与改法都以“回声等于发出的值”为前提（原文“与 `:121` 已有的回声检查同源”），没有提 nerve 会改写；`docs/v0` 里搜“回声”“转义”“&#39;”没有别的出处。

**前端的后果（读代码）。** 回声经 `core/store/issue/issue-write-confirm.ts:173` 同步进 store，之后 `:174-175` 才等后续的读；`send` 要等这些读回来才往下走。回声画进来时 effect（`use-confirmed-autosave.tsx:133-149`）看到：`dirty` 为真，`same(value, initial)` 为假（`C/editor/rich-text/description-input/root.tsx:100-101` 与 `C/issues/title-input.tsx:38` 都是 `===`），`confirmed` 是旧的底、不等于新的底，`writing` 里那一笔是没转义的、也不等于新的底——落进 `:142-144`，`pause(true, true)`。没有再打字时，`send` 回来在 `:178-181` 把它清掉：这就是“闪一次”。这个次序（effect 先于 `send` 的后半段）是 hook 自己写明的不变量（`:125-132`），`autosave-races.test.tsx:172-198` 的一格在这个次序上才过得了，那份测试跑过是绿的。

**补充：停住的窗口比审查者写的宽。** 审查者写的是“回声答到之后、重读回来之前”接着打字。从 `:143` 看，写还在路上、回声未到时打的字同样停住：`change` 排了 1.5 秒的定时（`:211`）；回声到时走进冲突一支，`:143` 的 `clearTimeout(owner.timer)` 把这个定时清掉并挂起；`send` 回来时版本已变（`:178`）不确认；之后再打字，`:208` 见 `owner.conflict` 为真不解除挂起，`:211` 不排定时。所以窗口是整笔写在外的时间：从去抖到点发出 PATCH 起，到 PATCH 与随后的读都回来止。局域网几十毫秒，远端或慢的 nerve 上可以到几百毫秒以上；“停 1.5 秒多一点再接着打”正是写作时常见的节奏。这使触发更容易，性质不变，属同一条，不另编号。

**级别。** 保持“重要”。不降：它在最常用的路径上（英文或带代码的描述，每次自动保存），停住之后页头一直 “Saving”，“使用最新保存的内容”会丢掉其间的输入，挂起的输入在卸下时不冲刷（`:104`）。不升“阻塞”：输入留在编辑器里，有提示，点“保存我的修改”可以恢复（`resume`，`:220-228`），不是静默丢数据。审查者“建议发布之前修”的意见我同意；是否算“常见路径上卡死”由负责人定。前端一半是读代码推出的，没有独立跑出来；要在修之前再钉一次，照审查者建议给 `fake-body-images.tsx:44-47` 加改写开关后加的那一格就是它的 RED。

### 补充发现

没有撞见审查者漏掉的“重要”或“阻塞”级缺陷。唯一的补充是 S29-01 的窗口更宽，已记在上面。
