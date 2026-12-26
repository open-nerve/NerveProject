# S18 前端：lib、服务与构建配置

被审的树 `6aa1afaa`。路径都相对仓库根；`W/` 指 `web/apps/web/`，`C/` 指 `web/apps/web/core/`。

## 1. 范围与读法

- **源码 112 个文件、7314 行。**
  - 全读（108 个文件）：`C/lib/` 下全部 `.ts`、`.tsx`（含 `auth/`、`wrappers/`、`b-progress/`、`polyfills/`），`C/layouts/` 的 6 个文件，`C/components/relations/index.tsx`，`C/services/` 的 38 个文件，`W/` 下的 `vite.config.ts`、`transfer-proxy.ts`、`local-transfer.ts`、`emojibase.ts`、`react-router.config.ts`、`vitest.config.ts`、`vitest.setup.ts`、`tsconfig.json`、`package.json`、`postcss.config.js`、`public/site.webmanifest.json`、`scripts/filter-browser/` 的 3 个文件、`helpers/` 的 `authentication.helper.ts`、`cover-image.helper.ts`。其中 `C/services/` 里 25 个文件（`issue_activity` 起到 `workspaces`）读的是去掉文档注释的代码，代码行全读，注释没读。
  - 略看（4 个文件、约 320 行）：`W/styles/` 的 3 个 CSS（只查了 `@import` 与外部地址）、`W/helpers/project-covers.ts`（29 行导入加一张常量表）。
- **测试 78 个文件、11421 行。** 看了全部清单；20 个文件的全部用例名；细读约 3600 行（约三成，略不足三分之一）：`auth/` 的 `token-manager.test.ts`（1–400）、`token-manager.session-change.test.ts`（全）、`token-manager.tabs.test.ts`（1–120）、`auth-middleware.test.ts`（186–260）、`refresh-lock.test.ts`（30–160）、三个替身 `fake-nerve.ts`、`fake-browser.ts`、`fake-tab.ts`（全）；`C/lib/` 的 7 个 `fake-*.ts`（全）、`store-context.test.ts`（1–330）、`reconciled.test.ts`（1–130）、`paged-groups.changes.test.ts`（1–118）、`paged-groups.replay.test.ts`（1–135）、`paged-groups.sources.test.ts`（全）、`issue-membership.test.ts`（全）、`issue-filters.test.ts`（1–210）、`issue-order.test.ts`（1–45）、`use-session-swr.test.ts`（全）、`in-session.test.ts`（20–139）、`asset-download.test.ts`（1–150）、`settle-each.test.ts`（全）、`local-storage.test.ts`（全）；`C/layouts/auth-layout/` 的 `use-project-fetch.test.ts`（1–120）、`project-wrapper.test.tsx`（全）；`C/services/issue/issue-list.service.test.ts`（1–80）。没读：`fake-controls.ts`、其余 service 测试的正文、`transfer-proxy.test.ts` 与 `local-transfer.test.ts` 的正文（只看了用例名）。
- **跟出切片读的**：`web/packages/api-client/src/index.ts`（`createClient`）、`web/packages/utils/src/url.ts`（`isValidNextPath`）、`server/internal/modules/issue/adapter/postgres/queries/list_issues.sql`、`server/internal/modules/issue/domain/list_order.go`、`server/internal/modules/issue/app/listing.go:225-257`、`C/store/issue/issue-write-intake.ts`、`C/store/issue/helpers/issue-list-binding.ts:30-75`、`C/store/command-palette.store.ts`、`api/dist/openapi.yaml`（脚本解析）。
- **跑过的**：没有跑任何项目测试，没有新增文件。两件只读的事：用 python 解析 `api/dist/openapi.yaml`，核 22 个集合接口有没有分页、三个列表接口的查询词；用 `node -e` 按 `PagedGroups` 的数据形状造数，量 `structuredClone` 的耗时（不运行项目代码，见 S18-01）。
- **裁定核对读的文档**：`docs/v0/v0-design.md` §7.7，`docs/v0/M2-auth/M2-design.md` §7.1，`docs/v0/M2-auth/specs/P4-web-auth.md:163`，`docs/v0/M0-foundation/M0-design.md` §5.1，`docs/v0/M4-issue-core/specs/P10b-web-list-data.md`，`docs/v0/M5-files/specs/P7b-content-lifecycle.md:89`，`docs/v0/M7-collaboration/specs/P6b-web-workspace-views.md:79`，`docs/v0/M8-open-release/reviews/P7c-measure-agpl-review.md` §7。

## 2. 结论

这一片的质量是整个前端里靠前的：令牌管理器、认证中间件、跨标签页的锁、`Reconciled`、会话分代都照总体设计 §4.3、§7.7 与 M2 设计 §7.1 做了，依赖全从构造函数进，测试用可控的假服务端与假浏览器把时序一格一格摆出来；我重点怀疑的“旧会话的请求带着新会话的令牌发出去”“丢会话”“续期撞车”都没有找到能成立的路径，没有阻塞与重要级的发现。最要紧的两件事都在工作项列表的引擎上：`applyGroupChange` 一个函数担四种模式、圈复杂度 74，文件已被别的规格标成“只动两处、别的不碰”（S18-02）；每确认一次修改都把整份模型连同“每个计数各存一份”的读证据深拷贝两遍，泳道看板上是几十到几百毫秒（S18-01）。第三件是结构上的：`core/lib` 没有成文、也没有守卫的依赖方向，纯函数、React 包装层、组装根、测试替身混在 45 个顶层文件里，已经有一处经它成环（S18-04）。services 确实只是薄封装。在这上面继续迭代是放心的，但动列表引擎之前应先做 S18-02 的拆分。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S18-01 | 一般 | 性能 | 中 | 列表每确认一次修改，整份模型与“每个计数一份”的读证据被深拷贝两遍，量级是 计数个数 × 行数 |
| S18-02 | 一般 | SOLID | 高 | `applyGroupChange` 一个函数担直接确认与三种重放，圈复杂度 74，内有三处走不到的分支与两处重复的键函数 |
| S18-03 | 一般 | 架构 | 中 | `issueMembership` 是后端筛选 SQL 的前端镜像，排序有共用夹具守着，筛选没有任何守卫 |
| S18-04 | 一般 | 架构 | 中 | `core/lib` 没有可执行的依赖方向：纯模块、React 包装层、组装根、测试替身同在一层，已有一处成环 |
| S18-05 | 一般 | 测试 | 中 | 列表引擎的 1600 行测试靠评审编号与 8 元组表达用例，红了读不出是哪条规则 |
| S18-06 | 轻微 | 架构 | 高 | 开发服务器的后端地址 `http://127.0.0.1:8080` 在 `vite.config.ts` 写死两处，换端口要改受管文件 |
| S18-07 | 轻微 | 缺陷 | 中 | `localStorage` 不可用时 `api-client.ts` 在模块求值期抛错，整个应用白屏 |
| S18-08 | 轻微 | 缺陷 | 中 | 同是断网，令牌未到期时报“出了点问题”，令牌要续期时报“连不上服务器” |
| S18-09 | 轻微 | 并发 | 低 | 租约回读只核 `owner` 不核 `expires`，回读被推迟超过 10 秒时拿到的是一张已过期的租约 |
| S18-10 | 轻微 | 清理 | 高 | 清理项合并：没人读的字段、误导的注释、会吞掉 `false` 的存储助手、命名不一、重复的小函数 |

### S18-01 列表每确认一次修改，整份模型与“每个计数一份”的读证据被深拷贝两遍

- **位置**：`web/apps/web/core/lib/paged-groups.ts:271-279`（`counterSource`）、`:283`、`:293`、`:297`（`mergePages`）、`:338`、`:367-368`（`applyGroupChange`）；`web/apps/web/core/lib/paged-groups.evidence.ts:168-177`（`pageEvidence`）。
- **现状与证据**：
  - `counterSource` 为**每一个**计数（outer、每个组、每个格、每个泳道合计）造一份证据：`held` 是这个计数名下的全部行，`read` 是来源那次读取的**全部**部分与行（`pageEvidence` 把 `rowParts` 逐个带上 `rows`），最后 `structuredClone`。整读之后的第一次确认，`applyGroupChange` 对 `counters(result)` 里的每个计数都走到 `:367`，于是 `counterEvidence` 里有 C 份各含 R 行的 `read`（C 是计数个数，R 是那次读取的行数）。
  - 之后每一次确认：`:338` `structuredClone(value)` 把这 C×R 行整个拷一遍；循环里 `:368` 又对每个计数 `structuredClone(evidence)` 一遍。第二遍是多余的：`value.counterEvidence` 有这个键时，`result` 里已经是它的深拷贝；没有时 `counterSource` 返回的本来就是刚拷出来的新对象。
  - `mergePages`（每次“加载更多”）同样先整份 `structuredClone`，再为缺证据的计数各造一份。
  - 量级：看板开泳道时 C = 1 + 组 + 组×泳道 + 泳道。6 个状态 × 10 个负责人 = 77 个计数，每格 10 行（`C/components/issues/issue-layouts/kanban/base-kanban-root.tsx:94` 的 `limit: sub_group_by ? 10 : 30`）就是约 4.6 万个行对象拷两遍。按这个形状用 `node -e` 造数、只量这两步拷贝（本机，不是项目代码）：6×10×10 行 36.5 ms；6×10×30 行 93.7 ms；8×20×30 行 646.8 ms；不开泳道的 5 组 × 50 行 1.4 ms、10 组 × 100 行 7.2 ms。按标签或负责人分组的列表（`limit: 50`）组多时落在中间。
  - 确认还会分发给覆盖这个项目的每一个已登记列表（`C/store/issue/issue-write-confirm.ts:163-169`），代价再乘以列表数。
- **触发条件与后果**：在开了泳道的看板、或按标签 / 负责人分组且组多的列表里改一个字段或拖一张卡。每次 nerve 应答之后主线程被拷贝占住几十到几百毫秒，连续拖拽时掉帧；每个绑定的列表常驻约 (C+4)×R 个行对象。普通看板与表格不受影响。没有在真实页面上测过，数字只说明量级。
- **建议**：三步，前两步小。① 删掉 `:368` 的第二次 `structuredClone`（`result.counterEvidence` 没有这个键时才 `set`）。② 读证据按来源只存一份：`PagedGroups` 上放 `Map<sourceID, ReadEvidence>`，`CounterEvidence` 只留 `sourceID`、`held`、`confirmed`，C×R 降到 R。③ 既然输入一律不改（测试都断言 `expect(value).toEqual(original)`），把整份 `structuredClone` 换成只复制被改到的组与 Map 的结构共享。①② 合计 中（一天内，测试现成）；③ 随 S18-02 的拆分做。
- **裁定核对**：`docs/v0/M4-issue-core/specs/P10b-web-list-data.md:129-131` 定了“每个计数保留自身来源”的语义（R12、R13），没有定存法，也没有性能的预算或测量；P7c 的遗留（§7）没有这一条。语义不动，只改存法。

### S18-02 `applyGroupChange` 一个函数担直接确认与三种重放，圈复杂度 74

- **位置**：`web/apps/web/core/lib/paged-groups.ts:321-438`；走不到的分支 `:378`、`:389`、`:390`；重复的键函数 `:98` 对 `web/apps/web/core/lib/paged-groups.evidence.ts:25`，`paged-groups.ts:61` 对 `paged-groups.evidence.ts:174`。
- **现状与证据**：
  - 一个 118 行的函数，靠可选的 `options`（有无、`phase` 是 `before`、`after`、`unknown`）在两个循环里用三层嵌套的三元式分出四种模式：直接确认、重放之前、重放之后、重放不明。计数的循环（`:364-394`）与行的循环（`:395-430`）各自重新算一遍 `old`，算法还不一样（计数走 `priorCounterMembership` 的证据，行走 `priorRowMembership` 的持有行），差别只能从两处三元式里对出来。
  - 三处走不到：`:369` 在没有 `options` 时 `proven` 恒为对象，所以 `:376-378` 的最后一支 `priorRowMembership(counterRows(value, ref), …)` 不可达；`:350` 已经 `result.counterEvidence ??= new Map()`，所以 `:389` 的 `if (result.counterEvidence)` 恒真；`:368` 刚 `set` 过同一个键，所以 `:390` 的 `?? counterSource(value, ref)` 不会求值。写的人自己也没能把模式理清，才留下这些。
  - 计数的键与部分的键各写了两遍（为了躲开 `paged-groups.ts` 与 `paged-groups.evidence.ts` 之间的运行期环），`CounterRef` 的四种 `kind` 散在 `counterKey`、`matches`、`counterParts`、`counterValue`、`setCounter`、`partCounter` 六个 if 链里，没有穷尽检查。
  - 文件 446 行；`docs/v0/M7-collaboration/specs/P6b-web-workspace-views.md:79` 写的是“`paged-groups.ts`（445，已过 400，只动两处、别的不碰）”——后来的规格已经在绕着它走。
- **代价**：下一次要改计数或摆放的规则（加一种 `CounterRef`、加一种列表范围、改 `stale` 的判定），四种模式的差别要在两个循环的嵌套三元里逐个推一遍，改直接确认时很容易连带改了重放；加一种 `kind` 要动六处 if 链与两份键函数，漏一处不报红。它是四种布局共用的唯一路径，错了是全部列表的计数与行。
- **建议**：行为不变的拆分，测试现成（1600 行）。① 把“旧归属怎么来”做成调用方传入的两个函数（计数的、行的），`confirmGroups` 传证据版，`replayGroups` 按 `phase` 传三种，`applyGroupChange` 里不再出现 `options?.phase`；② 拆成 `adjustCounters`、`placeRows`、`markLaneParents` 三段；③ 删三处死分支；④ 键函数收到一个不依赖两边的小文件（例如 `paged-groups.keys.ts`），`CounterRef` 的分支改成带 `never` 兜底的 `switch`。工作量 中（一天内）。
- **裁定核对**：`P10b-web-list-data.md` 定了每种模式的语义（R3、I1、I2、R12–R17），没有定必须在一个函数里；`P6b-web-workspace-views.md:79` 只是当段不扩大改动面。没有“不拆”的裁定。

### S18-03 `issueMembership` 是后端筛选 SQL 的前端镜像，筛选没有守卫

- **位置**：`web/apps/web/core/lib/issue-membership.ts:59-123`；对面是 `server/internal/modules/issue/adapter/postgres/queries/list_issues.sql:18-52`（另有 `list_issue_groups.sql`、`list_issue_subgroups.sql`）；对照：`web/apps/web/core/lib/issue-order.test.ts:24` 读 `api/testdata/issue-order.json`。
- **现状与证据**：前端为了在确认之后不重读就摆对行、算对数，把服务端的 WHERE 重写了一遍（状态、状态组、优先级、标签、负责人、创建人、迭代、模块、两种日期的 AND、子工作项、归档、成员关系）。我逐项对过，今天三个列表接口的全部筛选词（项目 14 个、成员 7 个、工作区 11 个）都有对应，语义一致（见 §6）。排序那一半有 Go 与 TS 共用的夹具 `api/testdata/issue-order.json` 守着；筛选这一半什么都没有：`issueMembership` 读 `q.priority`、`q.label_id` 这些键，生成的查询类型多出一个键时，类型检查与测试都不会红。
- **代价**：下一次给 `listIssues` 加一个筛选词（比如父工作项、更新时间的范围），除了三条 SQL 与 `issue-filters.ts` 的 `fields`、`validValue`，还必须改 `issueMembership`；漏了的后果是确认之后的行留在它已不属于的列表与组里、计数不减，直到下一次整读，而且只在用了新筛选的页面上出现，评审与现有测试都抓不到。
- **建议**：① 小：在 `issue-membership.ts` 放一张 `satisfies Record<keyof ProjectIssueQuery | keyof MemberIssueQuery | keyof WorkspaceIssueQuery, "filter" | "group" | "order" | "page">` 的表，接口多一个查询词时 `tsc` 先红，逼着在这里表态。② 中：照 `issue-order.json` 的做法加一份 `api/testdata/issue-membership.json`（查询、工作项、是否属于），Go 的列表测试与 `issue-membership.test.ts` 都读它。
- **裁定核对**：`P10b-web-list-data.md:26`、`:244` 定了三态成员与“不知道不等于不属”；`C/store/issue/issue-write-intake.ts` 的注释说明收集箱的工作项不走项目列表的确认（“issueMembership does not read intake”）。没有关于两边对齐怎么守的裁定。

### S18-04 `core/lib` 没有可执行的依赖方向，已有一处成环

- **位置**：规矩的出处 `web/apps/web/core/lib/planning-switch.ts:20-21`（“a store-free module of lib … a store depends on lib, not on hooks”），同样的自述在 `favorites-gate.ts:14`、`intake-entry.ts:15`、`views-entry.ts:16`；反向依赖 `web/apps/web/core/lib/store-context.tsx:14`（`@/store/root.store`）、`use-landing.ts:10-12`、`form-refusal.ts:8`（`@/hooks/…`）、`wrappers/authentication-wrapper.tsx:13-25`、`wrappers/store-wrapper.tsx:15-18`、`wrappers/instance-wrapper.tsx:11-14`（`@/components/…`、`@/hooks/…`、`@/store/…`）；测试替身 `web/apps/web/core/lib/fake-*.ts`（8 个）。
- **现状与证据**：
  - `core/lib` 顶层 45 个非测试文件加 34 个测试，共 79 个文件平铺。里面是六类互不相干的东西：会话与取数（`in-session`、`session-key`、`use-session-swr`、`store-context`）、错误与表单（`api-error`、`error-messages`、`form-refusal`、`refused-focus`）、同步原语（`reconciled`、`one-at-a-time`、`settle-each`、`project-copies`）、工作项列表的引擎（`paged-groups` 三份、`issue-membership`、`issue-order`、`issue-filters`，约 1300 行）、文件传输（`asset-*` 三份）、权限与领域的小判定（`favorites-gate`、`intake-entry`、`views-entry`、`planning-*`、`project-scope`、`assignee-set`、`place-between`、`landing`、`invitation-link`、`profile-view`），外加 Plane 留下的 `local-storage`、`idle-task`、`stale-asset-error`，和 8 个只给测试用的 `fake-*.ts`。
  - 注释里写着“store 依赖 lib，lib 不依赖 store 与 hooks”，但 lib 自己有 7 个文件依赖 store、hooks、components（上面“反向依赖”列的）。没有 lint 规则或关键词守卫区分这两种文件。
  - 结果已经有一处环：`lib/store-context.tsx:14` → `store/root.store.ts:19` → `store/command-palette.store.ts:14` → `lib/store-context.tsx`（见跨切片线索）。今天能跑是因为入口先求值 `store-context`；哪个模块先导入 `command-palette.store`，`new RootStore()` 就在 `CommandPaletteStore` 初始化之前执行。
- **代价**：下一次有人照“store 可以依赖 lib”的规矩在 store 里导入一个 lib 文件时，分不清它是纯的还是反过来依赖 store 的，导入即成环，而且只在某种导入次序下才炸；找一个东西要在 79 个文件里按名字猜。
- **建议**：不改行为的搬家加一条守卫。① `wrappers/`、`store-context.tsx`、`use-landing.ts`、`use-session-swr.ts`、`form-refusal.ts` 的 hook 部分搬出去（例如 `core/session/` 与 `core/hooks/`），`fake-*.ts` 搬到 `core/testing/`；② 列表引擎收进 `core/lib/issue-list/`；③ 给 `tools/keywords.json` 加一条：`core/lib/**` 不得导入 `@/store/`、`@/hooks/`、`@/components/`。工作量 中（机械改导入，`store-context` 有 62 处、`use-session-swr` 有 64 处、`in-session` 有 100 处导入）。
- **裁定核对**：`docs/v0/v0-design.md` §7.7 末行列出这些文件现在的位置，是记录，不是“lib 可以依赖 store”的裁定；§7.7 另有“store 只经自己的 `RootStore` 找兄弟 store”，`command-palette.store.ts` 那一处与它不合。没有关于 `core/lib` 分层的成文规则。

### S18-05 列表引擎的测试靠评审编号与 8 元组表达用例

- **位置**：`web/apps/web/core/lib/paged-groups.changes.test.ts:19-41`（`G01`–`G16` 的 8 元组表，列名只在 `:38` 的解构里出现一次）、`:77`、`:208`、`:257`、`:272`、`:290`（`I2-8`、`I2-1`、`I2-9`、`I2-4`、`D-204` 开头的名字）；`web/apps/web/core/lib/paged-groups.replay.test.ts:43`、`:62`、`:73`、`:81`、`:94`（`R3-1 I2-3 M3-1 …`）；`web/apps/web/core/lib/paged-groups.sources.test.ts:22-78`（`W1 …`）；四份测试的夹具都来自 `@/store/issue/fake-issues`。
- **现状与证据**：这 1600 行是 `applyGroupChange` 唯一的安全网，覆盖得很全（直接确认 16×2 格、重放三相、部分读、来源身份、泳道），断言都是具体的值，也都核了输入没被改。但名字是 `G07 complete=true`、`R3-1 I2-3 M3-1 rawBeforeAnswerOverridesAlreadyMergedAfterRowEvidence` 这样的：编号要到 `docs/v0/M4-issue-core/reviews/P10b-web-list-data-review.md` 去查，`G` 表的一行是 `["G07", true, false, false, true, 4, 5, false]`，七个位置各是什么只能回到解构那一行数。同一个目录里另一半测试是整句的名字（`token-manager.test.ts`、`in-session.test.ts`），两种写法并存；`store-context.test.ts:131`、`:201` 也混着两种。三份文件过 400 行（728、472、495）。lib 的测试反过来依赖 store 目录里的夹具。
- **代价**：做 S18-02 的拆分、或下一次改规则时，红的是“G07 complete=true”，要先解码七个布尔与数字、再去翻 384 行的评审记录才知道破了哪条规则；看不懂的测试最容易被“照新结果改期望值”放过去。
- **建议**：`G` 表改成带字段名的对象行，用例名写成规则的一句话、编号挪到末尾当标签；`listContext`、`listIssue`、`listRow`、`listGroup`、`pageMeta` 这几个纯夹具搬到 `core/lib/issue-list/` 旁边。工作量 小到中。
- **裁定核对**：`P10b-web-list-data.md` 的验收用这些编号对用例，是当时追溯用的；没有裁定测试名必须是编号。

### S18-06 开发服务器的后端地址写死两处

- **位置**：`web/apps/web/vite.config.ts:10`（`localTransfer("http://127.0.0.1:8080")`）、`:19`（`"/api": "http://127.0.0.1:8080"`）；`README.md:97`。
- **现状与证据**：后端的地址可配（`server.addr`、`NERVE_PORT`，`README.md:188`），开发代理的两处目标是字面量，没有环境变量或命令行可以盖。本次审查期间负责人就在 `127.0.0.1:8090` 上跑着另一份。
- **代价**：本机 8080 被占、或同时起两份后端时，`make web-dev` 用不了，只能改受版本管理的 `vite.config.ts` 两处（漏一处是接口通、本地文件的上传下载 502），还容易把改动带进提交。
- **建议**：`const backend = process.env.NERVE_DEV_BACKEND ?? "http://127.0.0.1:8080"`，两处都用它，README 的“开发”加半句。工作量 小。
- **裁定核对**：`docs/v0/M0-foundation/M0-design.md:301` 定的是 M0 的最小改动“Vite 把 `/api` 转发到 `http://127.0.0.1:8080`”，没有说不许可配。

### S18-07 `localStorage` 不可用时整个应用白屏

- **位置**：`web/apps/web/core/lib/auth/api-client.ts:39`、`:42-48`、`:56`；同类 `web/packages/i18n/src/core/instance.ts:29`（S31）。
- **现状与证据**：`api-client.ts` 在模块顶层求值 `localStorage`（构造 `TokenManager`、租约、随后 `tokenManager.start()` 立刻 `getItem`）。浏览器禁止这个站点存数据时（Firefox 或 Safari“阻止所有 Cookie”、Chrome 把站点加进“不允许保存数据”、企业策略），读 `window.localStorage` 本身就抛 `SecurityError`。
- **触发条件与后果**：上述设置下打开任何页面，入口模块的导入链在求值期抛错，React 还没挂载，错误边界接不到，用户看到空白页，没有任何说明。没有实跑验证，依据是浏览器对 `localStorage` 取值器的既有行为。
- **建议**：`api-client.ts` 里取存储的地方包一层 `try`，取不到时用内存里的替身（会话只活在这个标签页）并让页面说一句“浏览器禁止了本站存储”；i18n 那一处同样处理。工作量 小。
- **裁定核对**：M2 设计 §7.1、§8.5 讨论的是刷新令牌放 `localStorage` 的风险，没有提存储不可用的情形；README 没有写浏览器要求。

### S18-08 同是断网，两种文案

- **位置**：`web/apps/web/core/lib/error-messages.ts:136-139`；`web/apps/web/core/lib/error-messages.test.ts:109`、`:114`。
- **现状与证据**：`errorMessageKey` 只把 `SessionUnavailableError`（续期失败）对到 `errors.unreachable`（“Cannot reach the server for now.”）；请求自己的 `fetch` 失败是 `TypeError`，落到 `errors.unknown`（“Something went wrong.”），测试 `:109` 把这一点钉住了。反向代理在 nerve 停机时给的不带 problem 的 502、503 也是 `errors.unknown`。
- **触发条件与后果**：断网或 nerve 停机时点保存：访问令牌还有 30 秒以上就是“出了点问题”，恰好要续期就是“连不上服务器”。同一个原因两种说法，前一种让人以为是程序的错。
- **建议**：`errorMessageKey` 里 `TypeError`（`fetch` 的网络失败）与没有 problem 的 502、503、504 也给 `errors.unreachable`，改测试 `:108-109`。工作量 小。
- **裁定核对**：`docs/v0/M2-auth/plans/P4-web-auth.md:5846-5849`、`:5949` 是当时的实现计划，照抄到了今天；设计 §7.1 只规定续期失败“把这一次的错误交给调用方，页面按已有的错误提示显示”，没有规定网络失败用哪条文案。

### S18-09 租约回读只核 `owner` 不核 `expires`

- **位置**：`web/apps/web/core/lib/auth/refresh-lock.ts:104-110`。
- **现状与证据**：`take` 写下 `{owner, expires: now + 10 s}`，`sleep(100)` 之后 `return readLease(deps)?.owner === deps.tabId`。回读时不看这张租约是否已经过期。
- **触发条件与后果**：只在没有 `navigator.locks` 的部署（局域网里直接用 HTTP）上、并且写租约与回读之间被推迟超过 10 秒时（合盖休眠、标签页被冻结或定时器被重度节流，期间没有别的标签页来抢）：这个标签页带着一张已过期的租约进临界区，别的标签页随时可以再拿一张，两边用同一个刷新令牌续期，服务端判为重复使用，两个标签页都被登出。概率很低，没有复现。
- **建议**：回读成功之后若 `expires <= now()` 就当没拿到、重新 `take`（或回读成功时重写一次到期时刻）。两行，`refresh-lock.test.ts` 加一格。工作量 小。
- **裁定核对**：M2 设计 §7.1“局限”“剩下的情况”与 §16 已经接受租约非原子、以及“持有租约的标签页发出续期后被冻结或节流超过租期”，代价与响应丢失相同、只观察。这一条属于同一类已接受的风险，不当缺陷报；单列出来只因为这一种（冻结发生在拿到之前）不需要原子操作就能挡掉，而文档列的那种挡不掉。

### S18-10 清理项

- **位置与现状**（各自都小，合并一条）：
  - 没人读的字段：`web/apps/web/core/lib/paged-groups.ts:57` 的 `ListContext.pendingIDs`，全仓库只有 `C/store/issue/helpers/issue-list-binding.ts:58` 往里放、没有任何代码读它，每份测试夹具却都得给；`web/apps/web/core/components/relations/index.tsx:17`、`:24`、`:31`、`:38` 的 `placeholder`（写死的英文 “Add related work items”“None”），没有读者。knip 不查对象字段，所以留了下来。
  - 误导的注释与死分支：`web/apps/web/core/lib/b-progress/AppProgressBar.tsx:31`、`:53`、`:76-79`、`:104-107` 写着“生产构建里禁用”，`isDisabled` 从没被赋值，进度条在生产里一直开着。
  - 会吞值的助手：`web/apps/web/core/lib/local-storage.ts:11` 的 `!value` 让 `storage.set(key, false)` 与空串静默什么都不写（测试 `local-storage.test.ts:11-21` 只测了 `true`）；`:11`、`:24`、`:30` 的 `typeof window === "undefined"` 在 `ssr: false` 下走不到。今天的两个调用方只存 JSON 串，没有踩到。
  - 命名不一：`C/services/issue/` 里 `issue_activity.service.ts`、`issue_comment.service.ts`、`issue_reaction.service.ts`、`work_item_version.service.ts`、`workspace_draft.service.ts` 是下划线，其余 33 个 service 是连字符；方法名一半是 `getIssueComments`、`createIssueReaction`，一半是 `list`、`create`。
  - 重复的小函数：`web/apps/web/core/lib/assignee-set.ts:13-31` 与 `web/apps/web/core/lib/planning-directory.ts:67-84` 是同一对集合运算（`xxxAfter`、`xxxSetChange`）各写一遍，注释还互相指着对方。
  - 会话取数的名字是散落的字符串：`useSessionSWR` 的第一个参数（`"PROJECT_CYCLES"`、`"CYCLE"`、`"MODULE"` 等 40 多个）在各调用处手写，同名同参数的两个读取会被 SWR 当成一个；只有 `web/apps/web/core/lib/use-session-swr.ts:36` 的两个聚焦读取有闭合的类型。
- **代价**：各自很小；合起来是读代码时要多判断“这个还在用吗”“这句注释是真的吗”。`local-storage.ts` 那一条是个等着人踩的坑。
- **建议**：字段与死分支直接删；`storage.set` 改成 `value === undefined` 才跳过，或干脆删掉这个助手、两个调用方直接用 `localStorage`；service 文件统一成连字符；两对集合函数并成一对泛型的；会话取数的名字收成一个联合类型。工作量 各自 小。
- **裁定核对**：总体设计 §7.6“不保留死代码、兼容代码、没有用处的开关”；没有相反的裁定。

## 4. 架构与 SOLID

**职责与边界。** 认证这一组是这一片里最好的结构：`TokenManager` 只管记录与访问令牌，五个依赖（存储、锁、不带中间件的客户端、时钟、随机数）全从构造函数进；`authMiddleware` 只依赖 `Pick<TokenManager, "state" | "accessToken" | "renew" | "endSession">`；跨标签页的协调是一个 `RefreshLock` 接口两个实现（`webLock`、`leaseLock`），两种实现在 `token-manager.tabs.test.ts` 与 `session-change.test.ts` 里用 `describe.each` 跑同一组用例，行为一致有测试作证。`api-client.ts` 是唯一的组装点，`apiFor(loginId)` 把客户端绑到会话上，“请求属于哪个会话”是客户端的属性而不是调用方的纪律。这些都该保留。

**services 是薄封装。** 38 个文件除两处外只做三件事：拼路径参数、调生成的客户端、`unwrap`；客户端从构造函数进，类型全来自 OpenAPI，没有本地实体转换。两处带一点规则：`AttachmentService.list` 按目标种类分三条路径（合理），`WorkspaceDraftService.create`、`update` 过一遍 `draftPayload` 去掉空值（表单的“清空”换成“不带这个键”，放在 service 里可以接受）。我核了 22 个取 `.data` 的集合接口在 `api/dist/openapi.yaml` 里都没有分页，不存在只取第一页的截断。

**契约是否清楚、误用会怎样。**
- `reconciled.ts`：契约在注释里写得清楚（只有最新的取数写入、在外期间的确认按序重放、修改必须幂等）。三种误用都不会报错：传一个不幂等的 `Change`（重放时翻倍）；`Change` 抛错时，读成功了的 `fetch` 也跟着失败；被超过的 `fetch` 给 `undefined` 而不是抛错，调用方要自己认得“没有数据、也不在取”这个状态——今天只有 `use-project-fetch.ts:91-92` 认得并重读，别的页面靠读 store 的值躲开了。
- `one-at-a-time.ts`：注释直说了“不落定的任务会卡住队列”，靠的是 nerve 的 `server.request_timeout`。但 `createClient`（`web/packages/api-client/src/index.ts:14`）没有给请求设超时，网络黑洞时要等浏览器自己放弃，这期间同一个 store 的后续修改都排着不发；任务里再往同一个队列投任务并等它会死锁，类型上拦不住。照 §7.7“每个 store 一个队列”是已定的做法，不当发现报，记在跨切片线索。
- `use-session-swr.ts`：窄选项由类型与运行时两层守住，聚焦读取的名单是闭合的，做得好；弱点是取数的名字是自由字符串（S18-10 末项）。
- `error-messages.ts`：码表由 `error-messages.test.ts` 对着 `api/dist/openapi.yaml` 与 `api/storage-local.json` 核，不缺不多，两种语言都有文案，是这一片里最好的“漏改报红”；问题只有 S18-08。

**开闭。** 加一个 problem 码：一张表加测试守卫，好。加一种排序：`issueSortKey` 的 `default` 抛错加共用夹具，好。加一个筛选词：四处，其中一处没有守卫（S18-03）。加一种 `CounterRef` 或列表范围：六处 if 链（S18-02）。加一种客户端的权限判定：`favorites-gate.ts`、`views-entry.ts`、`intake-entry.ts`、`planning-switch.ts` 各自按角色手写了一遍服务端的授权规则，服务端改规则时这四个文件没有任何东西提醒（见跨切片线索）。

**依赖方向。** 见 S18-04。另外 `in-session.ts:6`、`use-session.ts:7`、`store-context.tsx:12` 直接导入模块级的 `tokenManager` 单例，`api-client.ts` 一被导入就读存储、挂监听、发起第一次续期；测试因此要 `vi.doMock("@/lib/auth/api-client")` 换掉整个模块（`store-context.test.ts:67-93`）。这是有意的取舍（会话在 stores 存在之前就定下来，M2 设计 §7.1），代价可以接受。

**过度设计。** 没有看到只为假想的将来留的钩子。`workspaceViewsOn`、`workspaceViewsCreatableBy`、`favoritesOn` 三个谓词今天完全相同，注释说明了分开的理由（谁能写变了只改一处），可以留。列表引擎的“每个计数自己的证据”很重，但每一块都对着 P10b 评审里的一个具体反例，不是过度设计，问题在存法与函数的形状（S18-01、S18-02）。

**构建配置。** `local-transfer.ts` 在构建期拒绝任何落到 `/static` 的产物，`emojibase.ts` 把表情数据收进自己的资产以满足 CSP，`vitest.config.ts` 的每个偏离默认的选项都写了原因，都是好做法。`package.json` 里 `@react-router/node` 与 `isbot` 没有任何源码导入，但 `ssr: false` 时 React Router 的默认 `entry.server.node.tsx` 要用，不是死依赖。

## 5. 测试

**有价值、该当样板的：**
- `auth/` 的六份测试（约 1900 行）加三个替身。`FakeNerve` 让每个请求停住、由测试决定何时怎么答；`SharedStorage` 模拟一个浏览器的多个标签页，`hold()`、`deliver()` 能摆出“storage 事件晚于锁”的次序；时间全是假的。用例名是完整的句子，断言的是可观察的行为（发了几个请求、带哪个刷新令牌、记录里是什么、状态变化的序列），还顺带核了“每次写记录都在锁里”。两种锁用 `describe.each` 跑同一组。
- `store-context.test.ts`：真的 `RootStore`、真的令牌管理器与中间件对着假服务端，核“退役的一代发不出请求、迟到的应答写不进新一代”。
- `issue-order.test.ts` 读 Go 与 TS 共用的夹具；`error-messages.test.ts` 读 OpenAPI。两处都是把跨语言的约定变成会红的测试。
- 这一片的测试里 `vi.mock` 一共 58 处（全前端 3702 处），lib 的纯模块几乎不用替身。

**脆或难读的：**
- 列表引擎的四份，见 S18-05。
- `use-project-fetch.test.ts:96`、`:120` 用 `handed[5]`、`handed[6]` 按 hook 的调用次序取“迭代的读取”“模块的读取”，hook 里挪一行或加一个读取，一串不相干的用例跟着红；同一份文件 9 处 `vi.mock` 把每个 store hook 的文件路径钉进了测试。
- `project-wrapper.test.tsx` 用 `renderToStaticMarkup` 加替身组件收 props 再手动调 `onClick`，effect 不跑（所以“被超过之后重读”另开了一份 `project-wrapper-overtaken.test.tsx`）。断言的是“给了哪个子组件哪些 props”，偏实现。
- service 的 13 份测试里，“按 id 调、请求体照传、应答照给”“把拒绝交给调用方”这类用例对每个方法重复一遍，测的是 `unwrap` 与生成客户端的类型已经保证的事。有价值的是查询串的序列化（数组并成 CSV、日期条件重复出现，`issue-list.service.test.ts:22-80`）、取消与会话退役的传递，各留一份表驱动的就够。

**关键路径上缺的：**
- 筛选语义与服务端的对齐（S18-03）。
- 列表引擎在大数据形状下的耗时没有任何测试或测量（S18-01）。
- `AuthenticationWrapper`（圈复杂度 24 的页面判定）没有自己的单测；`useLanding` 抽出去的部分有，其余分支靠 e2e 的 A3–A12。能接受，但“账户取不到时显示重试而不是跳走”“PUBLIC 页在登出后保持挂载”这两条只有 e2e 兜着。
- 租约回读时已过期的那一格（S18-09）；`storage.set(key, false)`（S18-10）。

## 6. 核过、没有问题的

- **旧会话的请求带新会话的令牌发出去**：`auth-middleware.ts:37` 在取令牌的同一个同步段里核 `state.loginId`，`accessToken()` 的快路径同步返回；慢路径 `#refresh()` 按调用那一刻的 `loginId` 去重（`token-manager.ts:226-235`），锁内发现记录不是这个会话就 `#follow` 抛 `SessionChangedError`（`:244-245`），请求回来之后再读一次（`:248-249`）。401 之后的 `renew` 同样先核会话（`auth-middleware.ts:48`）。`auth-middleware.test.ts:192-262`、`token-manager.session-change.test.ts:99-124` 把“事件晚到”“事件先到”“令牌在路上时换会话”三种次序都摆过。
- **续期后重发仍 401 就结束会话，会不会被业务上的 401 误触发**：带令牌的操作里，改密码时当前密码不对是 422（`server/internal/modules/identity/domain/errors.go:27` 的 `KindInvalid`），`invalid_credentials` 只在不带中间件的 `publicClient` 上出现。没有会误触发的操作。
- **两个标签页同时续期**：`navigator.locks` 下串行，锁晚一个任务释放（`refresh-lock.ts:27-38`，M3 收尾 F-A4）；租约的非原子是 M2 设计 §7.1、§16 接受的风险。两个标签页先后各续一次（各自的访问令牌只在自己内存里）是设计如此，`token-manager.tabs.test.ts:84-118` 有断言。
- **`start()` 之前有人取令牌或收到 storage 事件**：`api-client.ts:56` 在模块加载时同步调用 `start()`，状态在任何 store 或组件存在之前就带上了 `loginId`；`sessionKey` 在 `signed-in` 之前给 `null`，`starting`、`unavailable` 期间没有业务请求。
- **集合接口只取 `.data` 会不会截断**：22 个接口（迭代、模块、模块链接、标签、状态、项目、成员、视图、webhook、邀请、收藏、最近访问、时区、子工作项、关系、链接、反应）在 `api/dist/openapi.yaml` 里的 200 应答都只有 `data`，没有游标参数。
- **`issue-order.ts` 与服务端的排序一致**：优先级的秩（`list_issues.sql` 的 `urgent=4 … none=0` 对 `issue-order.ts:81`）、NULL 在两个方向都排最后（`ORDER BY k_null` 对 `:109-110`）、id 的次序随方向（`:121`）、名字键的 ASCII 小写折叠加按码点比较（`list_order.go:5-13` 加 `COLLATE "C"` 对 `:18-29`）、多值取最小（`min(… COLLATE "C")` 对 `minimumName`）、时间到微秒。另有共用夹具守着。
- **`issueMembership` 今天与服务端的筛选一致**：三个接口的全部筛选词逐个对过；日期条件两边都是 AND（`NOT EXISTS … WHERE NOT` 对 `filter.every`）；`none` 的语义、空创建人不匹配 `me`、`sub_issue=false`、归档、成员关系三种都对。访客的“只看自己创建的”（`own_only`）前端没有镜像，但访客只能改到自己看得见的工作项，不影响确认。
- **收集箱的工作项会不会被确认进项目列表**：不会，`C/store/issue/issue-write-intake.ts` 走单独的一条路，不确认任何项目列表，注释写明了原因。
- **下载时 `click()` 之后立刻 `revokeObjectURL`**（`asset-download.ts:50-51`、`:91-95`）：三种引擎的 e2e 都真下载并比对字节（`e2e/fixtures/content-files-page.ts:98-103`，`playwright.m5-demo.config.ts`、`playwright.m5-content.config.ts`、`playwright.m7-pages.config.ts` 都含 WebKit 与 Firefox）。整份读进内存、上限 104857600 与服务端的 `MaxObjectSize` 相同，是 `docs/v0/M5-files/specs/P7b-content-lifecycle.md:89` 定的。
- **`next_path` 的开放重定向**：`isValidNextPath`（`web/packages/utils/src/url.ts:26-54`）拒绝 `//`、反斜杠、控制字符，并用 `URL` 复核主机没变；工作区的页另由 `followedNextPath` 按账户的工作区过滤。
- **换会话时语言回到英文**（`store-context.tsx:52`）：`docs/v0/M2-auth/specs/P4-web-auth.md:163` 定的。
- **`intersectTargetDates` 在 `window` 是空数组时会丢掉已存的筛选**（`issue-filters.ts:372`）：唯一的调用方 `C/store/issue/helpers/page-preferences-issues.store.ts:39` 传进来的要么没有、要么是日历的一个区间，走不到。
- **`use-project-fetch` 被超过之后的重读会不会停住**：`reread` 在“取数中”那一帧是 `undefined`，effect 的依赖在 `undefined` 与 `mutate` 之间来回变，每次被超过都会再读一次，直到自己是最新的。
- **`@react-router/node`、`isbot` 没有被导入**：React Router 的默认 `entry.server.node.tsx` 导入它们，`ssr: false` 的构建仍要用。

## 7. 复核

复核者没有看过审查过程。这一片没有“阻塞”“重要”；五条“一般”全部核了，五条“轻微”照准则不核。

**怎么核的。** 每条先只看位置、从代码自己推，再对照审查者的说法。跑过三样：

1. 计时探针：用仓库里已装的 esbuild 0.28.1 把 `web/apps/web/core/lib/paged-groups.ts`、`paged-groups.evidence.ts`、`paged-groups.replay.ts` 在内存里打成一个包（`write: false`），按服务端应答的形状造一页，走真的 `decodePage` → `confirmGroups`，量每次确认的耗时。
2. 对照探针：同一个包，7 种查询（不分组、按状态、按负责人、泳道两种，带与不带优先级筛选）× 每页 100 与 3 行 × 三种路径（直接确认；整读在写之前作答、在外期间写被确认后重放；整读在写之后作答再重放），随机做创建、删除、改状态、改负责人（多值）、改优先级、改次序，每一步拿模型与“按筛选、分组、排序重算一遍”的结果比计数与行。
3. 已有的测试文件：`pnpm exec vitest run core/lib/paged-groups.changes.test.ts`，75 条通过。

两个探针的脚本放在会话的临时目录，工作区里没有新增或改动任何文件（`git status` 只有各切片记录）。准则第 2 节对前端只写了“跑单个已有的测试文件、不新增文件”；这两个探针是在 vitest 之外运行了项目代码，照实记在这里。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S18-01 | 成立 | 一般 | 跑 | 用项目自己的代码量到的数与审查者造数量的一致，见下表。`(C+4)×R` 也对上：6×10×10 时 77 个计数、600 行，`counterEvidence` 里实有 48600 个行对象。`paged-groups.ts:338` 与 `:368` 各占一半（17–20 ms 与 16–18 ms），`:368` 那一遍确实恒多余：`result` 已是 `value` 的深拷贝，`counterSource`（`:278`）给的也已是新拷贝。审查者少说了两点，都让它更重而不是更轻：① 整读之后的**第一次**确认是稳态的 1.6–2 倍（6×10×10 时 62–81 ms），因为 `value.counterEvidence` 还没有，`superseded`（`:336`，在 `:365` 与 `:398` 各调一次）与 `:367` 每个计数各调一次 `counterSource`，各拷一份全部行；② “乘以列表数”里的列表不只是屏幕上的：`web/apps/web/core/store/issue/helpers/base-issues.store.ts:28-41` 按查询留住每一个取过的绑定，`web/apps/web/core/store/issue/root.store.ts:159`、`:252` 只登记不注销，这是 `docs/v0/M4-issue-core/specs/P10b-web-list-data.md:147` 定的（“门面保留曾取过的绑定……全部已取副本继续确认”），所以在泳道看板上换过几次筛选或显示设置，每次确认就要对这几份各做一遍（属 S20，不另报）。级别不动：要开泳道且已取到几百行才到几十毫秒，格子稀的 6×10×3 是 17 ms，普通看板与表格 1–7 ms；结果始终是对的，只是慢。 |
| S18-02 | 成立 | 一般 | 读 | 三处走不到都推得出来：没有 `options` 时 `:369` 的 `proven` 恒是对象，`:378` 不可达；`:350` 已 `??=`，`:389` 恒真；`:368` 刚 `set` 过，`:390` 的 `??` 右边不求值。两份重复的键也在：`:98` 手写了一遍 `counterKey`（同一个文件 `:9` 已经导入了它），`paged-groups.evidence.ts:174` 手写了一遍 `pagePartKey`（`paged-groups.ts:61`）。调用方只有 `confirmGroups`（`:445`）与 `replayGroups`（`paged-groups.replay.ts:22`，三相），四种模式属实；`P6b-web-workspace-views.md:79` 的原话属实。一处说重了：“加一种 `kind` 漏一处不报红”只对一半。按 `ref.kind` 分支的六处是 `decodePage`（`:184-189`）、`counterValue`（`:241`）、`setCounter`（`:249`）、`counterParts`（`:257-262`）、`matches`（`paged-groups.evidence.ts:29`）、`issueMembership`（`issue-membership.ts:112`、`:117`）；新 `kind` 若没有 `group` 字段，前四处因为把 `ref` 当 `PagePart` 传而被 `tsc` 挡住，不报红的是 `matches`、`issueMembership` 与两份键函数。不影响级别。对照探针 38722 步里没有一步“结果错而没有标 stale”，所以这一条是维护的代价，不是今天的缺陷。 |
| S18-03 | 成立 | 一般 | 读 | 查询类型直接取自生成的 `operations`（`web/apps/web/core/services/issue/issue-list.service.ts:5-14`），`issueMembership` 读的是写死的键（`issue-membership.ts:71-104`），全仓库没有 `satisfies`、穷尽检查或共用夹具把两边拴住（`api/testdata/` 只有 `issue-order.json` 等四份；`server/internal/bootstrap/issue_membership_answers_test.go` 名字像、其实测的是应答里的迭代与模块）。照它说的场景数：加一个筛选词要动三条 SQL（筛选在 `list_issues.sql:23-52`、`list_issue_groups.sql`、`list_issue_subgroups.sql` 各写一遍）、`issue-filters.ts` 的 `fields` 与 `validValue`、`issue-membership.ts`，只有最后一处漏了什么都不红。今天的一致性我按 `api/dist/openapi.yaml` 重对了一遍，没有出入；审查者的词数各少数了一个（成员 8 个含 `relation`、工作区 12 个），无关结论。 |
| S18-04 | 成立 | 一般 | 读 | 环是真的，且三条边都是值导入：`store-context.tsx:14`、`store/root.store.ts:19`、`store/command-palette.store.ts:14`（`:94` 在取值器里用）；`store-context.tsx:25` 在模块求值期 `new RootStore(…)`，所以次序一变就是 TDZ。今天不炸是因为别处对 `command-palette.store` 只有类型导入（`components/modals/work-item-level.tsx:10`、`hooks/store/use-command-palette.ts:11`），`root.store` 的值导入只有 `store-context` 与两个测试替身。测试里早已认了这个环：`store/root.store.test.ts:30-31`。守卫确实没有：`.oxlintrc.json` 没开 `import/no-cycle`，唯一的 `no-restricted-imports`（`:235`）管的是 `swr`；`tools/keywords.json` 的 93 条里没有管 `core/lib` 导入方向的。数目：45 加 34 加 8 个替身属实；反向依赖的是 6 个不是 7 个（三个 wrapper、`form-refusal.ts`、`use-landing.ts`、`store-context.tsx`）。“分不清它是纯的还是反向依赖的”说重了一点，这 6 个从名字（`use-*`、`wrappers/`、`store-context`）大体认得出；但已有一个环加求值期副作用、又没有任何守卫，代价成立。它的代价其实已经在付：310 个测试文件 `vi.mock("@/lib/store-context")`，其中 114 个给的是空壳（`{ rootStore: {} }` 或 `undefined`），只为不让这个模块在导入时建整棵 store（归 S34 一并看）。 |
| S18-05 | 成立但降级 | 轻微 | 读，另跑了该测试文件 | 写法属实，代价说重了。① `G` 表上方有两行注释写明各维是什么（`paged-groups.changes.test.ts:18-19`），表、解构与用例体在一屏之内；`G01`–`G16` 在 `P10b-web-list-data-review.md` 与规格里一次也没出现（grep 为 0），是测试自己的行号，没有“要去评审记录查”这回事。② 除 `G` 表外，每条用例名在编号之后都跟着一句驼峰写的规则（`:208` `alreadyAnsweredVersionOnlyPlacesAndDoesNotDoubleCount`、`paged-groups.replay.test.ts:43` `rawBeforeAnswerOverridesAlreadyMergedAfterRowEvidence`），四份测试的 63 处用例声明里 34 处根本不带编号；红了能读出是哪条规则，编号只是追溯用的前缀。③ “三份过 400 行”是本次扫描另加的规则，项目的 lint 不查。余下的是命名风格不一与夹具放在 `store/` 下，属清理项；断言具体、每条都核输入未被改，测试设计本身没有问题。 |
| S18-06 至 S18-10 | 未核 | 轻微 | — | 照准则，“轻微”不核。 |

S18-01 的实测（本机，Node 24.15；“稳态”是第 2–6 次确认，每次把一张卡拖到相邻的状态列）：

| 形状（组 × 泳道 × 每格行数） | 计数个数 | 行数 | 证据里的行对象 | 整读后第一次确认 | 稳态每次确认 |
|---|---|---|---|---|---|
| 泳道 6×10×3 | 77 | 180 | 14580 | 31 ms | 17 ms |
| 泳道 6×10×10 | 77 | 600 | 48600 | 62–81 ms | 35–41 ms |
| 泳道 6×10×30 | 77 | 1800 | 145800 | 145 ms | 87–101 ms |
| 泳道 8×20×30 | 189 | 4800 | 926400 | 992 ms | 620–670 ms |
| 不开泳道 5 组 × 30 行 | 6 | 150 | 1200 | 1.2 ms | 0.7 ms |
| 不开泳道 5 组 × 50 行 | 6 | 250 | 2000 | 2.0 ms | 1.0 ms |
| 不开泳道 10 组 × 100 行 | 11 | 1000 | 13000 | 13 ms | 6.6 ms |

### 补充发现

没有撞见审查者漏掉的“阻塞”或“重要”。

对照探针的结果可以当作 §6 的一条补充：6300 轮、38722 步，没有一步出现“计数或行与重算的不符而模型没有标 stale”（标了 stale 或要求核实的有 2386 步，那是引擎自己声明拿不准、由页面重读）。它覆盖的是项目范围、按 `sort_order` 排、优先级筛选、按状态与负责人分组及泳道、直接确认与整读重放；**没有**覆盖“加载更多”的部分重放、成员与工作区范围、其余排序键、`before` 不明的确认。探针第一版曾把“窗口内应显示的行”按显示边界 `boundary` 算，报了一批不符；核下来是探针的预期错了：整读之后 `mergePages` 有意保留更远的显示边界（`paged-groups.ts:311`，P10b 的 I2-9、R-DROP），改成“显示的行是服务端次序的子序列，且游标之内不缺行”之后归零。
