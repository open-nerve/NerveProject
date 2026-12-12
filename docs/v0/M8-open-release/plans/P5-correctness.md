# M8 / P5 plan：正确性、安全与负责人的取舍

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P4 的做法；全部 Task 之后一次只读的整分支审查，审查者 2026-12-11 05:00 之前用 Opus、之后用 `fable`（负责人 2026-12-09））；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-11：合并 `8439bdcf`（`--no-ff`），main CI 48673620241 attempt 1 七个作业全绿；15 个 Task 照本 plan，整审之后另有修复轮四个提交（`53102492`、`d716546d`、`3fb3cc6a`、`0b162278`）与阶段记录的 `f8ccba41`，见阶段记录 §9.1–9.2；检查点 1、分支 CI 2、终检与最终分支 CI 48667860607 全过或全绿，阶段记录 §5、§9.4；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P5-correctness-review.md)；限定复核交来的由 P6 做——N1 由 P6 的 T1 在 `:131` 之后加一行，N2 与 `reactivate-member --slug` 由 P6 的 T2，阶段记录 §9.3）。起草（2026-12-10）；预检 [re-115](../../../reviews/re-115-M8P5预检.md)（修正后可执行，0/6/17/10）之后修正（2026-12-10）；负责人定问题 1、2（都取 (c)）；限定复核 [re-116](../../../reviews/re-116-M8P5预检复核.md)（修正后可执行，0/2/4/7）之后修正（2026-12-10）；实施之后 T15 照台账里主控的 Ruling 改实（2026-12-11，[阶段记录](../reviews/P5-correctness-review.md) §8；步骤不勾）。

**Goal：** 把 K18（`D:49`）做全并关掉 17 行交接：`planning`、`asset` 的每个写各有目录驱动的锁序测试（M7-M8-07.4）；三个周期任务逐项目提交、越过失败、错误有上限（M6-18）；邮箱一种规则（M3-08）；`archived=true` 也列暂缓中的通知（§15 D2，M7-M8-24.3）；`listStates` 对已归档项目的成员照列与网页的两个 store（§15 D3，M7-M8-26、-27.1、-17.2）；两类计数的聚焦重取（§15 D1，M7-M8-24.1、.2）；数据路由在途的导航（P4 交来）与自动保存的两种竞态（M7-M8-19）；表外分组不抛错（M6-14）；登录之后 `next_path` 指向新账户进不去的工作区时不跟随（M3-09，负责人 2026-12-10 的 (c)）；K18 的接口与页面故事；另做 P4 交来的 T1（回填、C4 的决定、phase）与 T2（限定复审的 F2、O1）。

**Architecture：** 服务端：`SV/bootstrap/planning_write_locks_test.go`、`asset_write_locks_test.go`（目录驱动、`ownLockOrder`）；`SV/shared/each_project.go`（冻结、自动归档、截断描述版本共用）；`SV/shared/email.go` 的规则 P 与 `api/testdata/email-address.json`；通知的 `domain/filter.go` 与两条 SQL；项目的 `queries/states.sql`；契约 `api/modules/{identity,workspace,notification,project}.yaml` 与生成物。网页：`PKG/utils/src/string.ts` 的 `checkEmailValidity`、邀请框；`C/store/notification/filters.ts` 的 `matches`；`C/store/state.store.ts`、`label.store.ts`、首页“最近”的 `use-archived-member-projects.ts`（列表一级，复用 `useArchivedProjectsFetch`）与每个项目一个的 `archived-project-states.tsx`；`C/lib/use-session-swr.ts` 的 `FOCUS_READS`；`C/lib/router-now.ts`（`idle`、`settledAt`、`useRouterNow`、`useRouterChange`）给收集箱的选第一行、`leave` 与 Webhook 的删除；`C/components/editor/use-confirmed-autosave.tsx` 的 `transient` 与干净的判断；`issue-layouts/group-columns.tsx` 的类型与 `?.`；`C/lib/landing.ts` 的 `followedNextPath` 与 `useLanding`（由应用的路由判工作区的页）；e2e 三个 K18 文件。CI 与依赖不动、没有迁移。

**Tech Stack：** Go 1.27（pgx、sqlc、River、kin-openapi 的契约测试）、PostgreSQL 18（`pg_locks`、`pg_blocking_pids` 的锁探针）；React 19.2、React Router 8.3（数据路由：`HydratedRouter`、`createBrowserRouter`、`createMemoryRouter`、`RouterProvider`、`UNSAFE_DataRouterContext`、`matchPath`）、MobX、SWR 2.4.2（经 `useSessionSWR`）、`openapi-fetch` 的生成客户端、vitest 与 jsdom（假时钟、`FakeNerve`）、oxlint、knip、Playwright 三个引擎。

**Spec：** [P5 spec](../specs/P5-correctness.md)（§2 是合同，§3 的 R1–R10 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §2 的 K18、§9、§12 的 P5 一行、§14、§15 D 与 C4、附录 A 的 17 行。缩写同 spec（`D`、`V`、`WEB`、`C`、`PKG`、`SV`、`BS`、`API`、`E`、`L`、`PR`、`SR`、`SR4`、`A`、`H3`、`H6`、`H7`、`RR`）。台账 `L` = `.superpowers/sdd/M8-P5-correctness/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P5`（T1 改）。
- K18（`:49`）：“正确性与安全（P5）：自动归档越过失败的项目、表外分组不让版式抛错、邮箱域名一种规则、退出后不跟随别人的 `next_path`、自动保存的两种竞态、§15 D 的三件”。
- §15 D（`:601`、`:605`、`:609`）：“只给这两类计数的键开聚焦重取的例外，改总体设计 §7.7 一句与 `useSessionSWR` 的允许选项”；“列出：`archived=true` 也列暂缓中的，改 P1c 合同的这一语义”；“对项目成员只读地列出已归档项目的状态：改 `listStates` 的语义……同改 M3 设计 `:1524` 一带与差异清单；状态 store 的回落守护（M7-M8-27）与标签 store 的 `answeredAt`（M7-M8-17.2）一起核”。
- M3-08（`:549`）：“页面与 nerve 一种规则，只收 ASCII 的域名，服务端也拒收 Unicode 域名（422 字段错误）”。M3-09、M6-14（`:562`）：“退出照旧带 `next_path`，登录之后它指向新账户进不去的工作区时不跟随（负责人 2026-12-10 在 P5 预检 re-115 之后取 M3 交接的第二种做法，P5 spec §2.13）”；“表外的分组不抛错、照 Plane 不渲染，其余维持”。
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题（e2e 维持 C4，负责人 2026-12-10）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；安全与数据正确性按设计做全，每个守卫有让它失败的变异，接线一级的性质有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的检查；不碰别的项目的容器；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读；每段至多 16 个 Task；新测试守 P1b spec §2.3 的日期规则；文件超过 400 行先拆再加；后端模块的端口与适配器、无循环依赖、不过度设计、删掉不用的代码；前端无兼容层、类型来自 OpenAPI；本机 WebKit 单独 `--workers=2`；代码注释引“M8 P5 spec §…”“M8 P5 spec R…”；处理结果标“（M8/P5）”。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：T2、T4–T13 先写测试、留 RED，再改、GREEN（T4 的两个目录测试在今天的代码上即绿——它们钉住已有的锁序——证明是变异；T11 的 RED 是实证（Step 2）的五种情形，两种路由配置）；T14（e2e）写在实现之后，证明是变异；T1、T3、T15 不加守卫。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。每个提交都绿（spec §2.16 的“每个提交都绿”）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `grep -c` 核、写台账；打印 `restored=yes`）。产品代码的变异若要重生成（`sqlc`、`make gen`），命令里先生成、跑、再在 `restored=yes` 之后重生成一次核回到入库的生成物（`git diff --quiet`），台账写明。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`（本机 Apple git 2.50.1 的 `-E` 里 `\b` 永不匹配），新文件先 `git add` 再核（`git grep` 跳过未入库的）。
- **回归的边界**：既有断言不改，除了 spec §2.16 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；超过 400 行的代码与测试文件只做不加净行的改动（`BS/project_write_locks_test.go` 426、`issue_write_locks_test.go` 403、`C/lib/auth/token-manager.test.ts` 514、`C/components/issues/body-images.test.tsx` 504、`E/stories/collaboration/h9-intake-list-page.spec.ts` 408 不加行；`h17-recent-visits-page.spec.ts` 384 只做净行不增的改）。契约的 YAML、翻译的 JSON、`tools/keywords.json` 与设计文档不按 400 行拆，只改 spec 点名的。
- **范围**：只动各 Task 列的文件；`.github/`、`turbo.json`、`tools/`（`tools/keywords.json` 的 phase 一行除外）、`Makefile`、`server/migrations`、各 `package.json`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum` 不动；根的 `.oxlintrc.json` 只 T9 往 `swr` 的文件表里加一行。快核十项（spec §2.16）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下（之前 `python3 L/wait-containers.py`）；本机的代理 TUN（e2e 只用 `127.0.0.1`）；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P5)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`，删的文件写在路径里）。实现代理不推送、不合并。

## Review Focus

1. **锁序的目录是全的、断言是实的**（T4，R2）：两个目录的完整性先于数据库、等于契约里带标签的每个非 GET；规划的每行带 `waits`、`mode`，在请求已持有项目行、等在 `waits` 上时读项目行的强度，核没写、工作区 “no lock”；扣表集合是明表；被拒的是 walt、wanda、olga；资产的链五步，两事务的写各扣一次（`controlledAssetSeal` 的缝）；`ownLockOrder` 的值是目录的行，纯单元一格核四件；查出不符即停。钉：`t4-*` 与五个变异。
2. **越过失败的项目**（T5，R3）：一个项目失败只回滚它自己；错误链完整（`errors.Is`、`errors.As` 穿得过）、至多五条带 id、`ctx` 的错误接在最后；冻结是纯搬移；自动归档与截断的“中间失败”、自动归档的 `ctx`。钉：帮手三格、任务一级三格与四个变异。
3. **一种邮箱规则**（T6，R4）：原始输入上的同一个谓词——ASCII 修剪、要求 ASCII、只折 `A–Z`（Go 不用 `strings.ToLower`、TS 不用 `toLowerCase`）；`NormalizeEmail` 的 13 个调用方对 ASCII 的地址结果不变；向量一份两边读（含 U+0130、U+212A、大写、首尾两类空白、IP 字面量的边界）；邀请框不再有自己的 `pattern`、发出前用同一个修剪；契约只写说明。钉：两边的向量格与六个变异、K18 的接口与页面。
4. **通知的已归档**（T7，R5）：两条 SQL 的同一条规则（带类型转换）、拒的函数保住错误次序、网页的 `matches` 与说明；默认值的目录守卫不动；全部已读同义；契约的 422 清单。钉：单元（含次序一格）、组合与 store 的格、四个变异与 K18。
5. **已归档项目的状态**（T8、T9，R6、R7）：`listStates` 只去掉过滤，授权不变；工作区的列表仍不含；回落只给已加入且未归档的；两份取新的；首页的 (c)：列表一级的 hook 等地址的工作区（不是 router store 的当前工作区）的项目列表、一次已归档列表（复用项目页的键与取数，`wanted` 让键为 `null`，hook 每次都调），每个是成员的已归档项目一个子组件、恰一次 `useSessionSWR(["PROJECT_STATES", id])`，1 + N。钉：矩阵、可见、适配器、p6、两个 store 的格、浮层与首页的格、八个变异与 K18。
6. **聚焦重取只给两个名字**（T10）：类型一层（对象字面量，`@ts-expect-error` 紧贴调用处）与运行时一层（`Set`）；两个 hook 传字面量；`V` §7.7 列全允许的选项与 `["PROJECT", id]` 的例外；别的读者不受影响（focus 文件里 `/me` 不多读）。钉：四个变异、真 SWR 的两个文件、H7 (page) 翻转。
7. **路由此刻的状态**（T11，R8）：挪测试先提交；实证的五种情形在两种路由配置上先 RED 再 GREEN、判定照 spec §2.11 第 7 项；`useRouterNow` 不订阅、`useRouterChange` 订阅且快照收窄；不在订阅的回调里导航；选第一行依赖 `change`、`leave` 与删除读 `now()`；挪到数据路由的测试断言不改，`landing.test.tsx` 两格例外。请审查者对着 `RR` 的 `router.js`、`components.js`、`hooks.js` 核 `settledAt` 在 PUSH、REPLACE、POP 与“完成而未画”四种时刻的值，与 `UNSAFE_DataRouterContext` 的取用是否只此一处。 真的应用上的证据在 T14：扣住路由模块的那一条 K18 (page) 两句（收集箱选第一行、Webhook 删除之后）——请审查者核夹具确从路由清单按 `path` 找模块、确在模块请求被扣住之后才放开别的回答、断言的是“落在点的地方、`history.length` 多一、没有 replace”，与 WebKit 跳过的理由。
8. **自动保存的两种竞态**（T12，R10）：迁移不挂起、用户的输入照旧保留；干净的判断与它的次序不变量（第一笔答到时不出假的冲突）；19.3 的普查。钉：`autosave-races.test.tsx` 的格、对照与三个变异。
9. **表外分组与 `next_path`**（T13，R9）：`getGroupByColumns` 不再需要断言、表外答 `undefined`；退出照旧带 `next_path`，登录之后它是新账户进不去的工作区的页时不跟随，“是不是工作区的页”由应用的路由判；a6、i22 照过。钉：四个变异与 K18。
10. **页面故事三层断言与余量**（T14、T15）：K18 的每条照 P4 的收尾、数据库断言、相对时钟；在途导航的一条在真的应用上（`HydratedRouter`、懒加载的路由模块）扣住模块、确定性地在途；十二个 e2e 变异；余量按作业、按映像（至多约 68%–70%；e2e 至多约 62.5%）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 删除之后照路由的匹配判“在它的页上” | `t2-web`（RED `t2-red-o1`） | `t2-mut-o1-case` → 大小写一格；`t2-mut-o1-end` → 子路由一格 | `C/components/web-hooks/delete-webhook-modal.tsx` | T2 |
| `planning` 的每个写在目录里 | `t4-planning-locks` | `t4-mut-planning-row-missing`（目录删去 `updateModuleLink` 一行）→ 完整性一格与名单的 ② | `BS/planning_write_locks_test.go` | T4 |
| 规划的写先锁项目、强度对 | `t4-planning-locks` | `t4-mut-planning-share`（`planning_ports.sql` 里偏好的 `FOR SHARE` 改 `FOR NO KEY UPDATE`，重生成）→ 两个偏好行的 ③；`t4-mut-planning-late-lock`（`lock.go` 的 `run` 把项目锁挪到复读之后，照实挑一处）→ ②③ | `SV/modules/project/adapter/postgres/queries/planning_ports.sql`、`SV/modules/planning/app/lock.go` | T4 |
| 资产的写的链 | `t4-asset-locks` | `t4-mut-asset-order`（`access.go` 把 `workspaces` 与 `projects` 两步对调）→ 四行 | `SV/modules/asset/app/access.go` | T4 |
| 排除即有目录、目录即那个标签的写（接线一级） | `t4-tag-catalog` | `t4-mut-tag-no-catalog`（名单少 `asset` 一个键）→ 纯单元的 ① | `BS/planning_write_locks_test.go`（名单所在） | T4 |
| 越过失败、有上限、`ctx` | `t5-shared`、`t5-issue-app`（RED `t5-red`） | `t5-mut-stop` → 帮手与两个任务的“中间失败”；`t5-mut-unbounded` → 上限一格；`t5-mut-drop-ctx` → 帮手与自动归档的 `ctx` 两格；`t5-mut-no-id` → “含 id”一句 | `SV/shared/each_project.go` | T5 |
| 邮箱一种规则（服务端） | `t6-go`（RED `t6-red-go`：向量格在今天的代码上失败） | `t6-mut-unicode`（标签字符类加回 `\x{00a1}-\x{ffff}`）→ 向量格；`t6-mut-lower-first`（改回先 `strings.ToLower` 后核 ASCII）→ U+0130 一行；`t6-mut-trim`（改回 `TrimSpace`）→ U+0085 一行 | `SV/shared/email.go` | T6 |
| 邮箱一种规则（网页） | `t6-web`（RED `t6-red-web`） | `t6-mut-web-unicode`（域名许非 ASCII）→ TS 的向量格；`t6-mut-web-trim`（改用 `trim()`）→ U+00A0 一行；`t6-mut-invite-pattern`（邀请框加回旧 `pattern`）→ `invite-modal.test.tsx` 的 `o'brien` 一格 | `PKG/utils/src/string.ts`、`C/components/workspace/invite-modal/fields.tsx` | T6 |
| `archived=true` 含暂缓中的、两者同真 422、错误次序 | `t7-go`、`t7-bootstrap`（RED `t7-red`） | `t7-mut-sql-and`（`inbox.sql` 改回相与，重生成）→ 组合格；`t7-mut-mark-read-and`（`mark_read.sql`）→ 全部已读一格；`t7-mut-filter-both`（拒的函数不再被调）→ `filter_test.go` 与组合的 422 | `SV/modules/notification/adapter/postgres/queries/{inbox,mark_read}.sql`、`domain/filter.go` | T7 |
| 网页的已归档视图不丢暂缓中的卡 | `t7-web` | `t7-mut-matches`（`matches` 改回比暂缓）→ `notification.store.changes.test.ts` 的新格 | `C/store/notification/filters.ts` | T7 |
| 已归档项目的状态照列、工作区的仍不含 | `t8-bootstrap`（RED `t8-red`） | `t8-mut-archived-filter`（加回 `archived_at IS NULL`，重生成）→ 矩阵、可见的前提、`TestListStates`；`t8-mut-workspace-includes`（`ListWorkspaceStates` 去掉它的过滤）→ 可见的那一句 | `SV/modules/project/adapter/postgres/queries/states.sql` | T8 |
| 回落只给已加入且未归档的 | `t9-web`（RED `t9-red`） | `t9-mut-state-guard`（去掉 `joinedAndUnarchived`）→ 两格 | `C/store/state.store.ts` | T9 |
| 两份取新的（R7） | `t9-web` | `t9-mut-state-newest`、`t9-mut-label-newest`（改回一律取项目的）→ “目录刚读”一格 | `C/store/state.store.ts`、`label.store.ts` | T9 |
| 首页按权限、等地址的工作区的目录读已归档项目的状态（负责人的 (c)） | `t9-web` | `t9-mut-row-before-catalog` → ①；`t9-mut-row-current-workspace`（目录改读 `workspaceProjectIds`）→ ⑥；`t9-mut-row-ungated` → ④；`t9-mut-row-no-read`（`index.tsx` 不画子组件）→ ③；`t9-mut-row-all-projects`（对每个项目都交出 id）→ ② 多出状态的读 | `C/components/home/widgets/recents/use-archived-member-projects.ts`、`recents/index.tsx` | T9 |
| 首页的取数文件不裸用 `swr` | `t9-lint-web` | `t9-mut-raw-swr-row`（子组件从 `swr` 导入并用）→ `make lint-web` 的 `no-restricted-imports` 指着它 | `C/components/home/widgets/recents/archived-project-states.tsx` | T9 |
| 聚焦重取只给两个名字 | `t10-web`、`t10-lint-web`（RED `t10-red`） | `t10-mut-focus-any`（运行时去掉名单）→ 强转与变量两格；`t10-mut-focus-type`（第二个重载也收）→ `make lint-web`（TS2578）；`t10-mut-focus-off`（两个 hook 不传）→ 两个 focus 文件；`t10-mut-focus-all`（运行时对任何名字都铺）→ focus 文件的 `/me` 一句 | `C/lib/use-session-swr.ts`、两个 hook | T10 |
| 在途的导航不被页面自己的 replace 打断 | `t11-web`（RED `t11-red`：实证的 (a)–(d) 两种配置与 (f)） | `t11-mut-idle`（`idle` 恒真）→ (a)(b)(c)；`t11-mut-location`（`settledAt` 不比地址）→ `root.test.tsx` 的 “Back”、“a link”；`t11-mut-delete-window`（删除的成功只把来源换回窗口、`idle(now())` 保留）→ (f) | `C/lib/router-now.ts`、`C/components/web-hooks/delete-webhook-modal.tsx` | T11 |
| 守卫拦下之后路由每变一次再判（F1） | `t11-web` | `t11-mut-snapshot`（快照返回常量）→ (d)；`t11-mut-no-rerun`（effect 的依赖去掉 `change`）→ (d) | `C/lib/router-now.ts`、`C/components/inbox/root.tsx` | T11 |
| `leave` 读此刻的路由 | `t11-web` | `t11-mut-leave-render`（`now()` 挪到 hook 体）→ (b) 的“链接在那次渲染之后才点” | `C/components/inbox/landing.ts` | T11 |
| 迁移不是用户的输入 | `t12-web`（RED `t12-red`） | `t12-mut-transient-kept` → 19.1 的提示一句；`t12-mut-transient-status` → 页头一句 | `C/components/editor/use-confirmed-autosave.tsx` | T12 |
| 两笔在外时改回不丢 | `t12-web` | `t12-mut-clean-any`（干净的判断改回只看 `same(value, initial)`）→ 19.2 两格 | 同上 | T12 |
| 表外分组不抛 | `t13-web`（RED `t13-red-groups`） | `t13-mut-groups-call`（去掉 `?.`，加一个 `as` 编过）→ 三格 | `C/components/issues/issue-layouts/group-columns.tsx` | T13 |
| 登录之后不跟随进不去的工作区的 `next_path`（负责人的 (c)） | `t13-web`（RED `t13-red-next`） | `t13-mut-follow-any` → “不在列表里”两格；`t13-mut-follow-none` → “在列表里”一格；`t13-mut-route-any`（任何第一段都当作工作区）→ `/settings/profile/general` 一格 | `C/lib/landing.ts` | T13 |
| 真的应用上，在途的 PUSH 不被收集箱的选第一行与 Webhook 删除之后的 replace 中止（主控对 re-115 m4 ② 的 Ruling） | `t14-e2e`、`t14-m8-pages-cf`（WebKit 先实跑、有 H8 那样的警告才跳过） | `t14-mut-pending-idle`（`idle` 恒真，re-116 重要 1 的 (a)）→ 两段（“地址恰是工作项列表页”“地址恰是成员页”）；`t14-mut-pending-delete-idle`（删除的成功去掉 `idle(now())`）→ Webhook 那一段 | `C/lib/router-now.ts`、`C/components/web-hooks/delete-webhook-modal.tsx` | T14 |
| K18 是活的 | `t14-e2e`、`t14-m8-pages-*` | `t14-mut-web-unicode`、`-invite-pattern`、`-follow-any`、`-follow-none`、`-matches`、`-focus-off`、`-row-no-read`、`-states-filter`、`-sql-and`、`-groups-call` → 各自那一句（spec §2.14） | 同 T6–T13 的对应文件 | T14 |

T1、T3、T15 不加守卫，没有变异。变异的命令：Go `cd server && go test -count=1 -run '<名>' <包>`（bootstrap 的另以 `-run` 限到那几个顶层测试）；web 单测 `pnpm --filter <包> exec vitest run <文件…>`；lint 一级 `make lint-web`（期望 exit ≠ 0，输出里那条规则指着变异的文件）；e2e `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test <文件> --project=chromium'`，每条之后 `make build` 回到入库的代码，确认 `restored=yes` 再下一条。

## Tasks

15 个 Task（设计估约 12 个，`D:457`；T1、T2 是 P4 交来的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T15 的 Step 4–5 是主控的。负责人 2026-12-10 已答 spec §7 的问题 1、2（都取 (c)）。

### T1 P4 的回填、C4 的决定、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（7 个）：
- Modify（6）：`SR4`（`docs/v0/M8-open-release/reviews/P4-web-pages-review.md`：状态行、§5 的作业表三行与“占期限”、§9.2 末段（F3）、§9.3–9.5、§9 末段）；`docs/v0/M8-open-release/specs/P4-web-pages.md`（状态行、§2.10 `:176`、§2.12 `:192` 与回归表、§4）；`docs/v0/M8-open-release/plans/P4-web-pages.md`（`:3`）；`D`（`:523`、`:594`）；`H7`（`docs/v0/M8-open-release/handoffs/M7-closeout.md`，`:241` 之后）；`tools/keywords.json`（`:2`）
- Create（1）：`docs/v0/M8-open-release/reviews/P5-correctness-review.md`（`SR` 骨架）

**Interfaces：** 无。

- [ ] **Step 1 基线**：`git rev-parse HEAD 8308569d^1 8308569d^2 60c41699 41d18a6b f939de55 77c6bbf8`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P5-correctness/bin`）；`t1-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list | tail -1'`，619）；`t1-p4-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P4-integration-20261210` 的文件数）。
- [ ] **Step 2 重核**：`t1-p4-numbers`（台账脚本 `L/t1-p4-numbers.py`，照 `A/t1-pb-numbers.py` 改写：读 `A/fin-*-receipt.json` 22 张的 `exit_code`、`inputs_unchanged`、`head`；以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读 `A/fin-test-shard0/1/2.log`；`fin-build-e2e.log` 的 “619 passed”；`A/ci-fin`、`ci-fin2`、`ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数，bootstrap 逐个作业日志读；`A/review-limited.md` 的结论；`A/progress.md` 末三十行）。与 spec §2.1 或 `PR` 不符，以原件为准、写台账。
- [ ] **Step 3 回填**（spec §2.1 第 1–7 项）：`SR4` 各处（含 `:386` 的一句，re-115 m16）、P4 spec 与 plan、`D:523`、`D:594`、`H7`（`wc -l D` 前后都 771）。
- [ ] **Step 4 phase 与 `SR` 骨架**（第 8、9 项）；`t1-keywords`（`node tools/keywords.mjs`）。
- [ ] **Step 5 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-design-lines`（771）；提交 `docs(M8/P5): P4 的收尾回填（限定复审 9.3、终检与最终分支 CI 的红与编辑器等待的补 9.4、合并与 main CI 9.5、F3 的计数无收据；作业表三行；P4 spec 与 plan 照实、抬头完成；设计 §14 的 P4 一行完成）；负责人 2026-12-10 维持 C4（设计 §15、M7-M8-11.5 关闭）；phase 改 M8/P5；P5 阶段记录的骨架`。

### T2 限定复审的 F2 与 O1（spec §2.2）

**Files**（3 个）：Modify：`C/components/inbox/landing.ts`（说明）、`C/components/web-hooks/delete-webhook-modal.tsx`（说明与 `onItsPage`）、`C/components/web-hooks/delete-webhook-modal.test.tsx`（两格）

**Interfaces：** 无（`onItsPage` 是组件内的闭包）。

- [ ] **Step 1 RED**：两格（大小写、子路由）；`t2-red-o1`（`pnpm --filter web exec vitest run core/components/web-hooks/delete-webhook-modal.test.tsx`：大小写一格失败、子路由一格过）。
- [ ] **Step 2 改**：`matchPath({ path, caseSensitive: false, end: true }, window.location.pathname)`；两句说明（F2）。
- [ ] **Step 3 GREEN 与变异**：`t2-web`；`t2-mut-o1-case`、`t2-mut-o1-end`；`t2-lint-web`、`t2-knip`、`t2-test-web`。
- [ ] **Step 4**：提交 `fix(M8/P5): Webhook 删除之后“在不在它的页上”照路由的匹配（不分大小写、任意个尾斜杠、不含子路由；限定复审 O1）；收集箱 landing 与删除框的两句说明改对（在途的只有 push 与 replace，F2）`。

### T3 基线（spec §2.3；只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/t3-*`

**Interfaces：**
- Produces：T4–T14 的“前”：619、web 的文件数与两片名单、bootstrap 的名单与新测试的路、三份起草核对的复核、`t3-test-web` 的本机秒数、`t3-e2e-json` 的每条时长、余量的底。

- [ ] **Step 1 名单**：`t3-default-list`（619）；`t3-vitest-files`（`sh -c 'pnpm --filter web exec vitest list --filesOnly | wc -l'`）；`t3-vitest-shards`（`--shard=1/2`、`2/2`）；`t3-go-list`（`sh -c 'cd server && go test -list . ./internal/bootstrap | grep -E "^[^[:space:]]+$" | wc -l'`）；`t3-shards`（`python3 -I L/shard-of.py TestEachPlanningWriteLocksItsProjectFirst TestEachAssetWriteTakesTheAccessLockOrder TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog`：第 1 路，桶 52、48、47）。
- [ ] **Step 2 起草核对的复核**（只读）：`t3-lock-census`（spec §2.4 的表：20 个写逐个读测试，写成 `L/t3-lock-census.md`，与表不符即写台账、交主控）；`t3-email-census`（spec §2.6 的分歧表：`go test ./internal/shared -run TestValidEmail -v` 与一个只读的 `node -e` 对表里每个地址各算一次，不改代码）；`t3-callers`（`git grep -n useConfirmedAutosave -- web`；spec §2.11 第 6 项的 8 个要挪的与 7 个不改的文件以 `/usr/bin/grep -l -E "MemoryRouter|BrowserRouter|createBrowserRouter|createMemoryRouter"` 逐个核挂法，`git grep -n` 核 `InboxIssueRoot`、`useIntakeLanding`、`DeleteWebhookModal` 的读者；`PR` 起草一节的 21 处同族导航）。
- [ ] **Step 3 门禁与余量的前**：`t3-test-web`（`make test-web`，本机秒数）；`t3-e2e-json`（`sh -c 'make build && cd e2e && PLAYWRIGHT_JSON_OUTPUT_NAME=$PWD/../.superpowers/sdd/M8-P5-correctness/t3-e2e.json NERVE_VERSION=0.1.0-dev pnpm exec playwright test --reporter=list,json'`；一套容器，619 passed）；`t3-margin-dry`（`python3 -I L/p5-margin.py --server 0,0,0 --web 0 --e2e 0,0`）。
- [ ] **Step 4**：`Task 3: complete (no commits; L/t3-*)`。

### 检查点 0（主控，T3 之后、T4 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（`/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 619 passed。

### T4 `planning` 与 `asset` 的每个写各有锁序测试（spec §2.4）

**Files**（3–4 个）：
- Create：`BS/planning_write_locks_test.go`（目录、`planningTables`、`ownLockOrder`、`writesOn`、纯单元一格；过 400 行即把规划的探针接线拆到 `BS/planning_write_locks_world_test.go`——实施拆了，4 个文件；抓取的等待复用已有的 `waitModuleLinkCrawl`，`planning_module_link_crawls_test.go:49`，不另写，T4 的 Ruling `PR:116`）、`BS/asset_write_locks_test.go`
- Modify：`BS/project_write_locks_test.go`（`:162-163` 的三个 `slices.Contains` 换成读 `ownLockOrder` 的键的一行，净行不增）

**Interfaces：**
- Produces：`ownLockOrder map[string]func([]apitest.Operation) []string`（测试包内；值是测试目录的行的 op：`issue` → 四张表的并集，`planning`、`asset` → 新的两个目录）；`writesOn(ops []apitest.Operation, tag string) []string`（带这个标签的每个非 GET 的 id，排好）；规划目录的行带 `waits`、`mode`（照 `issueWrite`）。
  - （修复轮的 M1、M2 之后：`ownLockOrder` 是 `map[string][]string`，`writesOnIssues` 已删，`writesOn(ops, "issue")` 代之；`SR` §9.2，限定复核 N1。）
- Consumes：写闸门的配法 `{PerProject: 1, MaxQueue: 0, MaxWait: time.Second}`（经 `newIssueWorldOnRequests` 的 `configure`；先例 `asset_content_races_test.go:20`、`asset_image_auth_test.go:75`、`asset_s3_recovery_test.go:76`；核“偏好不进写闸门”：`projects` 扣着时同项目的第二笔经闸门的写答 `server_busy`、偏好的写进到数据库等在 `projects` 上，做不出即退回 `TestAPagePreferencesChangeSharesItsProject` 并写明）；从 `writesOnAProject` 拆出的 `landsOnAProject(op, rows)`（新文件里，`project_write_locks_test.go` 的净行减少）；`apitest.Load`（`*Contract`，`Operations()`）、`pathOf`、`requestTableBlocked`、`requestRowLock`、`requestWrittenTables`、`lockOn`、`holding`、`waitForFanouts`、`lockedTables`；整个应用的请求探针 `newIssueWorldOnRequests(…, &requestQueries{})`（`issue_world_test.go:66`、`request_app_test.go:28-85`）；资产的 `newAssetCompleteWorld`、`controlledAssetSeal`（`asset_complete_fixture_test.go:21-90`）、`prepareAssetHTTP`、`putAssetHTTP`（`asset_complete_test.go:22`、`:28`）、`uploadedAssetHTTP`（`asset_duplicate_test.go:16`）、`waitForStartupRuns`（`issue_world_test.go:106`）；`waitUniqueLinkCrawl`（`issue_crawl_jobs_test.go:61`）作抓取等待的先例（已有照它写的 `waitModuleLinkCrawl`，实施复用它）。

- [ ] **Step 1 写目录与测试**：两个目录（规划 16 行，带 `waits`、`mode`；资产 4 行，宿主是项目里的草稿，两事务的写照它的链各声明一次）与它们的完整性（先于数据库）；`planningTables` 明表；规划的每行照 spec §2.4 的四条（被拒的 walt、wanda、olga），资产的每行照 `TestAssetContentLockOrder` 的链；`ownLockOrder` 与 `TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog`（四件）；`project_write_locks_test.go` 改读名单。`wc -l` 新文件。
- [ ] **Step 2 照过**（它们钉住已有的锁序，应在今天的代码上绿；不绿即停下报告，spec R2——含照 `waits`、`mode` 扣着时 `requestWrittenTables` 非空）：`t4-planning-locks`、`t4-asset-locks`、`t4-tag-catalog`（`cd server && go test -count=1 -run '^(TestEachPlanningWriteLocksItsProjectFirst|TestEachAssetWriteTakesTheAccessLockOrder|TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog|TestWritesOnAProjectAreEachShape|TestEachWriteOnAProjectSharesItsWorkspaceFirst)$' ./internal/bootstrap`）；`-count=5` 一次（`t4-repeat`）；每个顶层测试的秒数进台账（余量：资产的上界按 30 秒估）。
- [ ] **Step 3 变异**：`t4-mut-planning-row-missing`、`-planning-share`、`-planning-late-lock`、`-asset-order`、`-tag-no-catalog`（性质与变异的表；`sqlc` 的变异在命令里先 `make gen-go`）。
- [ ] **Step 4 门禁**：`t4-lint-go`（`make lint-go BIN_DIR=…`）；`t4-shard1`（`make test-shard SHARD=1 SHARDS=3`，三个新测试所在的一路）。
- [ ] **Step 5**：`SR` §4.3 不写（T15 写）；提交 `test(M8/P5): planning 的 16 个写与 asset 的 4 个写各在一个目录驱动的锁序测试里（规划的行带 waits、mode：等在项目锁之后的第一张表上时核项目行的强度、什么都没写、不锁工作区；资产的 users → workspaces → projects → drafts → file_assets 一条链，两事务的写各核一次）；writesOnAProject 排除的标签收成一处名单 ownLockOrder，值是目录的行，纯单元一格核键集与每个目录恰是那个标签的写（M7-M8-07.4）`。

### T5 周期任务逐项目提交、越过失败、错误有上限（spec §2.5）

**Files**（7 个）：
- Create：`SV/shared/each_project.go`、`SV/shared/each_project_test.go`
- Modify：`SV/modules/planning/app/freeze_cycles.go`、`SV/modules/issue/app/auto_archive.go`、`auto_archive_test.go`、`SV/modules/issue/app/trim_versions.go`、`trim_versions_test.go`

**Interfaces：**
- Produces：`shared.EachProject(ctx context.Context, tx TxManager, ids []uuid.UUID, fn func(ctx context.Context, id uuid.UUID) (int, error)) (int, error)`。

- [ ] **Step 1 RED**（R3 主控 2026-12-10 已确认）：`auto_archive_test.go` 与 `trim_versions_test.go` 的“三个候选、中间的失败”与自动归档的 `ctx` 一格；`t5-red`（`cd server && go test -count=1 -run 'MiddleFails|PastAFailed' ./internal/modules/issue/app`，名照实）。记“改已有测试”：`TestAutoArchivePropagatesEveryPortFailure` 的两格。
- [ ] **Step 2 改**：帮手与三格；冻结纯搬移（`freeze_cycles_failures_test.go` 不改、照过）；自动归档、截断改调；说明。
- [ ] **Step 3 GREEN 与变异**：`t5-shared`（`go test ./internal/shared`）、`t5-issue-app`、`t5-planning-app`；`t5-bootstrap`（`go test -count=1 -run 'AutoArchive|Retention|Freeze|FullAppRequestProbe' ./internal/bootstrap`：自动归档、冻结的组合测试与驱动真的截断任务的 `TestFullAppRequestProbe` 照过，re-115 m8）与 `t5-bootstrap-jobs`（`-run 'TrimVersions|TrimAndPurge|AllPeriodicJobs|TheAutoArchiveRound|TheFreezeAtTheScale|DescriptionVersionPageProtection'`：前一个式子配不上截断的 `issue_retention_interleaving_test.go`、`issue_retention_sets_test.go`，实施补跑，`PR:150–151`）；`t5-mut-stop`、`-unbounded`、`-drop-ctx`、`-no-id`；`t5-lint-go`（含 `archtest`）。
- [ ] **Step 4**：提交 `fix(M8/P5): 冻结、自动归档与截断描述版本三个周期任务共用 shared.EachProject——一个项目失败只回滚它自己、接着做后面的，错误至多五条各带项目 id、ctx 结束即停并交回此前的失败（M6-18；截断描述版本是读码见到的同一缺陷）`。

### T6 邮箱一种规则（spec §2.6）

**Files**（约 18 个）：
- Create：`api/testdata/email-address.json`
- Modify：`SV/shared/email.go`、`email_test.go`；`SV/modules/identity/domain/user_test.go`；`SV/modules/workspace/domain/invitation_test.go`；`BS/users_test.go`；`API/identity.yaml`（三个邮箱字段的说明）、`API/workspace.yaml`（`InvitationCreate.email`）与生成物（`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`PKG/api-client/src/schema.gen.ts`，`make gen` 照实）；`PKG/utils/src/string.ts`、`string.test.ts`；`C/components/workspace/invite-modal/fields.tsx`、`C/hooks/use-workspace-invitation.tsx`（发出前的 ASCII 修剪）、`C/components/workspace/members/invite-modal.test.tsx`（95 行，加两格：`o'brien@example.com` 照发、`ab@bücher.de` 不发并显示错误——断言键 `workspace_settings.settings.members.modal.errors.invalid`）；`docs/v0/M2-auth/M2-design.md`（4.2 `:861` 一句、`:863` 改实）

- [ ] **Step 1 向量与 RED**：写 `email-address.json`（spec §2.6 第 5 项的各类）；Go 与 TS 各一个读它的格；`t6-red-go`、`t6-red-web`（今天两边都在向量上失败，记失败的行）。记“改已有测试”：`email_test.go:13`、`:14`、`:34`、`:42`、`:43`，`invitation_test.go:30`、`:34`，`string.test.ts:49` 与 `:42-69` 照 P 重核的行。
- [ ] **Step 2 改**：`NormalizeEmail`（ASCII 修剪、只折 `A–Z`）与 `ValidEmail`（要求 ASCII 与结构）；读者前后：`NormalizeEmail` 的 13 个调用方（spec §2.6 现状）照过；`checkEmailValidity(raw)`（自己做修剪与折叠；IPv6 的小解析与 `netip.ParseAddr` 同）；邀请框的 `validate` 与钩子的修剪；契约的说明与 `make gen`；M2 设计两处。
- [ ] **Step 3 GREEN 与变异**：`t6-go`（`go test ./internal/shared ./internal/modules/identity/... ./internal/modules/workspace/...`）、`t6-bootstrap`（`-run 'TestUsersCommandErrors'`）、`t6-web`（`pnpm --filter @nerve/utils exec vitest run src/string.test.ts` 与 `pnpm --filter web exec vitest run core/components/workspace/members/invite-modal.test.tsx`）；`t6-mut-unicode`、`-lower-first`、`-trim`、`-web-unicode`、`-web-trim`、`-invite-pattern`；`t6-gen-check`、`t6-lint-api`、`t6-lint-go`、`t6-lint-web`、`t6-knip`、`t6-test-web`；`t6-a2`（`E/stories/identity/a2-sign-up-refused.spec.ts` 默认配置 chromium，含 `:48` 的大写；变了即停下报告）；`t6-set-email`（`nerve users set-email` 对存着 Unicode 地址的账户的 `from` 照找得到：`BS/users_test.go` 里加一行或照实核，找不到即停下报告）。
- [ ] **Step 4**：提交 `fix(M8/P5): 邮箱一种规则——nerve 与网页同一个谓词：整个地址可打印的 ASCII，国际化域名只以 xn-- 来（Unicode 域名 422 invalid_format），首尾只修剪 ASCII 空白；一份 api/testdata/email-address.json 两边读；邀请框不再有自己的 pattern，只折 A–Z（M3-08）`。

### T7 `archived=true` 也列暂缓中的通知（spec §2.7）

**Files**（约 25 个）：`API/notification.yaml`（说明、两项与 422 清单）与生成物（`api/dist/openapi.yaml`、`SV/modules/notification/adapter/http/gen/server.gen.go`、`SV/platform/apidoc/openapi.json`、`PKG/api-client/src/schema.gen.ts`）；`SV/modules/notification/domain/filter.go`、`filter_test.go`；`adapter/postgres/queries/inbox.sql`、`mark_read.sql` 与 `gen/inbox.sql.go`、`gen/mark_read.sql.go`；`adapter/postgres/inbox_test.go`、`mark_read_test.go`；`BS/notification_list_test.go`、`BS/notification_mark_all_read_test.go`；`C/store/notification/filters.ts`、`filters.test.ts`、`notification.store.changes.test.ts`（331 行，加一格）；`C/components/workspace-notifications/card/actions.tsx`、`actions.test.tsx`、`view-menu.tsx`（说明）；`docs/v0/M7-collaboration/specs/P1c-notification-api.md`、`docs/v0/M7-collaboration/M7-design.md`、`docs/v0/plane-diff.md`（`:361`）

- [ ] **Step 1 RED**：`filter_test.go` 的 422 一格与次序一格、组合的两格（列表与全部已读）、store 的“标已读之后仍在”；`t7-red`。记“改已有测试”：spec §2.16 表里通知的各处。
- [ ] **Step 2 改**：契约与 `make gen`；拒的函数（`NewFilter` 与 `ParseListFilter` 各在已有的问题之后调）；两条 SQL（带 `::boolean`、`::timestamptz`）与 `sqlc`；`matches` 与它的说明；说明；P1c、M7 设计与差异清单（Plane 相与、从不报错，`plane/apps/api/plane/app/views/notification/base.py:80-93`、`:249-259`）。
- [ ] **Step 3 GREEN 与变异**：`t7-go`、`t7-bootstrap`（`-run 'TestNotificationsListedThroughTheApp|TestMarkingAllRead|TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults|TestEveryContractDefaultHasAServerCase'`，名照实）、`t7-web`；`t7-mut-sql-and`、`-mark-read-and`、`-filter-both`、`-matches`；`t7-gen-check`、`t7-lint-api`、`t7-lint-go`、`t7-lint-web`、`t7-knip`、`t7-test-web`；`t7-h6`（`h6-notification-states-page.spec.ts`、`h5-notification-list-page.spec.ts` 默认配置 chromium）。
- [ ] **Step 4**：提交 `feat(M8/P5): archived=true 列全部已归档的通知，暂缓中的也列；snoozed 只管未归档的，两者同真 422 not_allowed；全部已读同义；网页的已归档视图不再在标读之后丢掉暂缓中的卡（§15 D2，M7-M8-24.3；P1c 合同的这一语义改）`。

### T8 已归档项目的状态对成员照列（spec §2.8）

**Files**（约 17 个）：`API/project.yaml` 与生成物（`api/dist/openapi.yaml`、`SV/platform/apidoc/openapi.json`、`PKG/api-client/src/schema.gen.ts`）；`SV/modules/project/adapter/postgres/queries/states.sql`、`gen/states.sql.go`、`states.go`（注释）、`states_test.go`；`SV/modules/project/app/state_ports.go`、`list_states.go`（注释）；`BS/permission_matrix_states_test.go`、`BS/project_visibility_test.go`、`BS/workspace_labels_visibility_test.go`（注释）；`E/stories/project/p6-states.spec.ts`；`docs/v0/M3-workspace-project/M3-design.md`（`:119`、`:538`、`:1524`）、`docs/v0/plane-diff.md`

- [ ] **Step 1 RED**：矩阵与可见的两处、`TestListStates` 的 Ops 先改期望（记“改已有测试”）；`t8-red`（今天它们失败在“已归档答空”）。
- [ ] **Step 2 改**：契约与 `make gen`；`states.sql` 与 `sqlc`；注释；M3 设计与差异清单。
- [ ] **Step 3 GREEN 与变异**：`t8-adapter`、`t8-bootstrap`（`-run 'TestPermissionMatrix$|TestListingWorkspaceStatesIsListingEachProjects|TestWorkspaceLabels'`，名照实）；`t8-mut-archived-filter`、`-workspace-includes`；`t8-gen-check`、`t8-lint-api`、`t8-lint-go`；`t8-p6`（`p6-states.spec.ts` 默认配置 chromium）。
- [ ] **Step 4**：提交 `feat(M8/P5): listStates 对已归档项目的有效成员照列它的状态（工作区的状态列表仍不含；写照旧）；M3 设计 3.17 与 9.2 的已归档小表、差异清单（§15 D3 i，M7-M8-26）`；之后 `t8-server-files`（`sh -c 'git diff --name-only 8308569d171e043eec91d1e7a3282aaba2399387..HEAD -- server api | sort > .superpowers/sdd/M8-P5-correctness/t8-server-files.txt'`，核恰是 T4–T8 列的，快核的 `server-scope` 以它为准）。

### mid（主控，T8 之后、T9 之前）

- [ ] `sh L/gates.sh mid`；三路 bootstrap 对 `cp0` 的增量，`mid-margin`（`python3 -I L/p5-margin.py --server <三路的增量> --web 0 --e2e 0,0`），过八成即报告。红了先查根因。

### T9 状态与标签的两份、已归档项目的状态在网页上（spec §2.9）

**Files**（约 18 个）：`C/store/state.store.ts`、`C/store/label.store.ts`、`C/lib/project-scope.ts`（说明）、`C/services/project/states.service.ts`（说明）；`C/store/project/project.store.ts`（按工作区 id 的未归档项目列表的读法，如 `unarchivedProjectIdsOf`）；新 `C/store/state.store.catalog.test.ts`；`C/store/label.store.catalog.test.ts`；`C/store/fake-project-lists.ts`（若新的格要它）；新 `C/components/issues/peek-overview/archived-state.test.tsx`；新 `C/components/home/widgets/recents/use-archived-member-projects.ts`、新 `archived-project-states.tsx`、新 `archived-rows.test.tsx`、`recents/index.tsx`（列表一级调 hook、对每个 id 画子组件）、`rows.test.tsx`（`:120-123` 一格）；`C/components/projects/use-archived-projects-fetch.ts`（加 `wanted`）与 `use-archived-projects-fetch.test.ts`（加格）；根的 `.oxlintrc.json`（两行）；`E/stories/collaboration/h17-recent-visits-page.spec.ts`（净行不增）。实施 19 个：`fake-project-lists.ts` 没有用到；主控 `PR:296` 的 Ruling 加 `C/store/state.store.test.ts`（`:215-217` 两个读换序）与 `recents/issue-row.tsx`（`IssueState` 的说明），h17 另改 `:305-310`（同一 Ruling ①）

**Interfaces：**
- Produces：`useArchivedMemberProjects(workspaceSlug: string, visits: readonly RecentVisit[]): string[]`（照实；列表一级、每次渲染都调同样的 hook）：以 `getWorkspaceBySlug(workspaceSlug)` 的 id 读项目 store 里这个工作区的未归档项目列表，答到之前 `wanted` 为假；`useArchivedProjectsFetch(workspaceSlug, wanted)` 每次都调；交出“最近”里出现的、已归档、`member_role !== null` 的项目 id。`<ArchivedProjectStates projectId>`（`archived-project-states.tsx`）：恰一次 `useSessionSWR(["PROJECT_STATES", projectId], (id) => fetchProjectStates(id))`，画 `null`。`unarchivedProjectIdsOf(workspaceId)`（项目 store，照实取名）。
- 改：`useArchivedProjectsFetch(workspaceSlug, wanted = true)`（项目页照旧）。

- [ ] **Step 1 RED**：两个 store 的格（回落两格、两份取新的两格各 store）、浮层的格、首页的六格（spec §2.9 验收的 ①–⑥）；`t9-red`。记“改已有测试”：`rows.test.tsx:120-123`、h17 `:246`、`:278`。
- [ ] **Step 2 改**：守护；取新的（R7，主控已确认）；`use-archived-member-projects.ts`、`archived-project-states.tsx`、项目 store 的读法、`index.tsx`、`useArchivedProjectsFetch` 的 `wanted`、`.oxlintrc.json`；说明。
- [ ] **Step 3 GREEN 与变异**：`t9-web`；`t9-mut-state-guard`、`-state-newest`、`-label-newest`、`-row-before-catalog`、`-row-ungated`、`-row-no-read`、`-row-current-workspace`、`-row-all-projects`、`-raw-swr-row`；`t9-lint-web`、`t9-knip`、`t9-test-web`；`t9-h17`（`h17-recent-visits-page.spec.ts` 默认配置 chromium 与 `m7-pages` 三个引擎）；`t9-h20-notification`（`h20-notification-late-pages.spec.ts`，请求集不变）；`t9-projects-page`（项目页的已归档读照旧：`use-archived-projects-fetch.test.ts` 与项目页所在的 e2e 配置照实挑一个文件）。
- [ ] **Step 4**：提交 `fix(M8/P5): 状态 store 的回落只给已加入且未归档的项目（M7-M8-27）；状态与标签 store 两份都有时显示 nerve 最后回答的那一份（M7-M8-17.2）；首页“最近”等工作区的项目列表答到之后，读一次已归档项目列表、只对是成员的已归档项目读状态再画（负责人 2026-12-10 的 (c)，M7-M8-26.3）；浮层在已归档项目上画状态名的格（26.1、26.2）`；之后 `t9-oxlint-lines`（`sh -c 'git diff -U0 8308569d171e043eec91d1e7a3282aaba2399387..HEAD -- .oxlintrc.json | grep -E "^[+]" | grep -v -E "^\+\+\+ " > .superpowers/sdd/M8-P5-correctness/t9-oxlint-lines.txt'`）。

### T10 两类计数在窗口重新聚焦时重取（spec §2.10）

**Files**（约 15 个）：`C/lib/use-session-swr.ts`、`use-session-swr.test.ts`、新 `use-session-swr.types.test.ts`、`C/lib/fake-session-swr.ts`；`C/hooks/use-unread-notification-count.ts`、`C/hooks/use-intake-counts.ts`、`use-intake-counts.test.ts`；`C/components/navigation/top-navigation-root.test.tsx`（路径照实）；新 `C/hooks/use-unread-notification-count.focus.test.tsx`、`use-intake-counts.focus.test.tsx`；`docs/v0/v0-design.md`（`:642`）、`docs/v0/plane-diff.md`（`:376`、`:443`）；`E/stories/collaboration/h7-unread-counts-page.spec.ts`；（撞上时）计请求次数、同时发焦点事件或开关第二个页面的故事

- [ ] **Step 1 RED**：单元与类型的格、两个 focus 文件；`t10-red`。记“改已有测试”：h7 的翻转。
- [ ] **Step 2 改**：`FOCUS_READS`、`FocusRead`、运行时的 `Set` 与两个重载；两个 hook 传字面量；`V` §7.7（含 `["PROJECT", id]` 的例外）与差异清单（`:376` 方向反过来、`:443` 只改聚焦半句）；说明。
- [ ] **Step 3 GREEN 与变异**：`t10-web`；`t10-mut-focus-any`、`-focus-type`、`-focus-off`、`-focus-all`；`t10-lint-web`、`t10-knip`、`t10-test-web`；`t10-h7`（默认配置 chromium 与 `m7-pages` 三个引擎）；`t10-counted`（照判据：三个引擎跑 `anotherTabSignsIn` 的故事，`m7-pages` 的 `h20-intake-late`、`h20-notification-late`；再读一遍发焦点事件的 f16、k11）。
- [ ] **Step 4**：提交 `feat(M8/P5): 未读数与收集箱待处理数在窗口重新聚焦时重取——useSessionSWR 的 revalidateOnFocus: true 只许 FOCUS_READS 两个名字（类型的重载与运行时两层），别的读照旧不取；总体设计 §7.7 列全允许的选项（§15 D1，M7-M8-24.1、.2）`。

### T11 迟到的回答不盖用户此刻的地址（spec §2.11）

**Files**（17 个；起草时 16 个，主控 `PR:110` ① 加 `deliveries-list.test.tsx`）：新 `C/lib/router-now.ts`、`router-now.test.ts`；`C/components/inbox/address.ts`、`root.tsx`、`landing.ts`；`C/components/web-hooks/delete-webhook-modal.tsx`；新 `C/components/inbox/root.data-router.test.tsx`、`C/components/web-hooks/delete-webhook-modal.data-router.test.tsx`；挪到数据路由的 9 个（spec §2.11 第 6 项：`inbox/fake-intake-page.tsx`、`inbox/content/fake-detail-region.tsx`、`inbox/root.test.tsx`、`inbox/landing.test.tsx`、`inbox/use-leaving-row.test.tsx`、`web-hooks/delete-webhook-modal.test.tsx`、`web-hooks/detail/webhook-detail.test.tsx`、`web-hooks/detail/takeover.test.tsx`、`web-hooks/deliveries/deliveries-list.test.tsx`）

**Interfaces：**
- Produces（`C/lib/router-now.ts`）：`idle(state: RouterState): boolean`（`settledAt` 与删除的成功共用，re-116 重要 1 的 (a)）；`useRouterNow(): () => RouterState`（不订阅）；`useRouterChange(): Location | Navigation`（订阅，快照收窄）；`settledAt(state: RouterState, drawn: Pick<Location, "pathname" | "search">): boolean`。T13 在这个文件里再加一个导出路由表的 hook。
- 删：`drawnIsTheWindows`（`inbox/address.ts`），读者前 2 后 0。

- [ ] **Step 1 挪测试**（re-115 m2：先于实证的 RED 文件）：两个夹具与 7 个测试文件挪到数据路由（断言不改；`fake-intake-page.tsx` 在模块顶层注册 `afterEach` 收掉它建的路由、下一次 `opened()` 时先收上一个，`fake-detail-region.tsx` 在已有的 `afterEach` 里收）；`t11-moved`（在今天的代码上照过，含 `landing.test.tsx:142-157` 的两格——今天的守卫比窗口；记“改已有测试”：挂法）；`t11-lint-web-moved`、`t11-knip-moved`、`t11-test-web-moved`（工作区里还没有实证的文件）。单独一个提交 `test(M8/P5): 收集箱与 Webhook 详情的测试挂到数据路由上（createBrowserRouter 在 jsdom 的历史上、或 createMemoryRouter；断言不改；T11 的守卫要读路由此刻的状态）`。
- [ ] **Step 2 实证**：在今天的代码上写 (a)–(e) 五种情形的格与内存路由的 (f)（spec §2.11 第 7 项），每一格在两种路由配置上各跑（无 loader；像应用：每条路由 `loader: async () => null` 或先 `await` 一个微任务的 `dataStrategy`）；扣着的导航不 `await`；`t11-red`（两种配置下 (a)–(d) RED、(e) 绿；(f) 只在 `createMemoryRouter` 上，RED）；(d) 的诊断（两种配置各记画出的 `useNavigation().state` 与 `router.subscribe` 的次数）写进 `L/t11-signals.md`。照判定：都成立即往下；否则停下报告。
- [ ] **Step 3 改**：`router-now.ts` 与它的单测（`idle` 与 `settledAt` 在 PUSH、REPLACE、POP 与“完成而未画”四种时刻；`useRouterChange` 的快照只在要紧的变化时换引用）；三处守卫；`landing.test.tsx:142-157` 两格改为经路由的在途导航（开关打开之后才扣的 `loader`，或只扣那一次的 `dataStrategy`，加不 `await` 的 `router.navigate`；期望照实改：在途时窗口与 `history.length`、`held.where`、焦点不变，放开之后窗口是 `address`、`history.length` 多一、动作 `PUSH`；删去 “the router does not hear”；记“改已有测试（期望的值变，性质不变）”，回归表点名）；删 `drawnIsTheWindows`；四个文件的说明（含 basename 一句）。
- [ ] **Step 4 GREEN 与变异**：`t11-web`（`pnpm --filter web exec vitest run core/components/inbox core/components/web-hooks core/lib/router-now.test.ts`）；`t11-mut-idle`、`-location`、`-snapshot`、`-no-rerun`、`-leave-render`、`-delete-window`；`t11-lint-web`、`t11-knip`、`t11-test-web`；`t11-h20-pages-cf`、`t11-h20-pages-webkit`（`m7-pages` 的 `collaboration/h8-intake`…`h20-intake`）；`t11-k12`（`m8-pages` 的 K12 三个引擎）。
- [ ] **Step 5**：提交 `fix(M8/P5): 收集箱的选第一行与 leave、Webhook 删除之后的回列表只在路由此刻停在页面画出的地址、没有导航在途时才动地址（router-now.ts：useRouterNow 读数据路由此刻的状态，useRouterChange 在要紧的变化时让选第一行再判）；在途的链接不再被页面自己的 replace 中止，守卫拦下之后 POP 回到同一条目也再选第一行（P4 整审 M1、M2 的余下与限定复审 F1）`。

### T12 迟到的回答不盖用户此刻的输入（spec §2.12）

**Files**（3–4 个）：`C/components/editor/use-confirmed-autosave.tsx`、`C/components/editor/rich-text/description-input/root.tsx`、新 `C/components/issues/autosave-races.test.tsx`；`C/components/issues/fake-body-images.tsx`（284 行，新格要的帮手）

- [ ] **Step 1 RED**：19.1 两格（收集箱、M4 详情）与对照、19.2 两格（标题、描述）；`t12-red`。
- [ ] **Step 2 改**：`transient` 与卸下时的处理、报状态；干净的判断（写明为什么不落进冲突的一支）；`:155` 的注释；描述框传 `transient`。
- [ ] **Step 3 GREEN 与变异**：`t12-web`（`autosave-races.test.tsx`、`editor/autosave-retention.test.tsx`、`issues/autosave.test.tsx`、`issues/body-images.test.tsx`、`issue-detail-widgets/attachments/host.test.tsx`）；`t12-mut-transient-kept`、`-transient-status`、`-clean-any`；`t12-lint-web`、`t12-knip`、`t12-test-web`；`t12-detail-pages`（`m4-detail` 的 `issue/i2-description`、`editor-loading` 三个引擎）。
- [ ] **Step 4**：提交 `fix(M8/P5): 自动保存不把编辑器的块 id 迁移当作用户的输入挂起（核准期间撤下正文再挂时不再出“已保留输入”、页头不再停在 Saving）；两笔在外时改回第一笔的值不再被第二笔的回答盖掉（M7-M8-19.1、.2；19.3 的普查：两个调用方都经 IssueWrites 的队列）`。

### T13 表外分组不抛错与登录之后不跟随进不去的工作区的 `next_path`（spec §2.13，两个提交）

**Files**（约 18 个）：`C/components/issues/issue-layouts/group-columns.tsx`、`group-columns.test.ts`、`group-consumers.test.tsx`（`:8`、`:115` 的类型；新格过 400 即放新 `group-consumers.outside.test.tsx`）、`list/base-list-root.tsx`、`list/default.tsx`、`kanban/default.tsx`、`kanban/swimlanes.tsx`、`C/components/issues/issue-detail-widgets/sub-issues/issues-list/root.tsx`、`route-scope.test.tsx`（路径照实）、`PKG/types/src/issues.ts`（`GroupByColumnTypes` 没有读者即删）；`C/lib/landing.ts`、`landing.test.ts`、`C/lib/use-landing.ts`、`use-landing.test.ts`、`C/lib/wrappers/authentication-wrapper.tsx`、`C/lib/router-now.ts`（导出路由表的一个 hook）；`docs/v0/M2-auth/M2-design.md`（§3.18 末一条、§7.1 一句）。实施 19 个：表上的 17 个（`group-consumers.outside.test.tsx` 没建，新格放进 383 行的 `group-consumers.test.tsx`）与主控在 T6 之后的 Ruling（`PR:193`）加的注册页 `C/components/account/auth-forms/password.tsx`（`onChange` 改用 `trimEmail`）与新 `password.test.tsx`

**Interfaces：**
- Produces：`followedNextPath(nextPath: string, workspaceSlugOf: (path: string) => string | undefined, workspaces: readonly Workspace[] | undefined): string | undefined`（照实；`core/lib/landing.ts`）；`useLanding` 多一个参数 `workspaceSlugOf`；`router-now.ts` 导出路由表的 hook（`matchRoutes(routes, path)` 末项的 `params.workspaceSlug`）。

- [ ] **Step 1 M6-14**：RED `t13-red-groups`；改；`t13-groups`；`t13-mut-groups-call`；`t13-lint-web`（tsc 在删了断言之后照过）、`t13-knip`；提交 `fix(M8/P5): 表外的分组（经接口存下的 target_date）不让版式抛错——getGroupByColumns 收 TIssueGroupByOptions、表外答 undefined，删去七处 as GroupByColumnTypes（M6-14）`。
- [ ] **Step 2 M3-09**（负责人 2026-12-10 的 (c)）：RED `t13-red-next`（`use-landing.test.ts` 与 `landing.test.ts` 的新格，今天“不在列表里”的跟随到 `/beta`）；改（`followedNextPath`、`useLanding` 的读与判、包装层传 `workspaceSlugOf`、`router-now.ts` 的路由表；退出与 `TokenManager` 不改）；`t13-next`；`t13-mut-follow-any`、`-follow-none`、`-route-any`；`t13-a6-i22`（`a6-sign-out.spec.ts`、`i22-session-switch.spec.ts` 默认配置 chromium；`i22` 另在 `m4-detail` 三个引擎；期望不变）；`t13-test-web`；M2 设计两处；提交 `fix(M8/P5): 登录之后 next_path 指向新账户进不去的工作区的页时不跟随，照没有 next_path 落地（由应用的路由判是不是工作区的页、读一次工作区列表）；退出照旧带 next_path，“找不到”页的退出照旧回到原处（M3-09，负责人 2026-12-10 取交接的第二种做法）`。
- [ ] **Step 3**：`t13-web-files`（`sh -c 'git diff --name-only 8308569d171e043eec91d1e7a3282aaba2399387..HEAD -- web | sort > .superpowers/sdd/M8-P5-correctness/t13-web-files.txt'`，核恰是 T2、T6、T7、T9–T13 列的）。

### T14 K18 的故事（spec §2.14）

**Files**（5 个）：Create：`E/stories/collaboration/k18-pending-navigation-pages.spec.ts`、`E/fixtures/route-modules.ts`（`holdRouteModule`，读构建的路由清单，照 `editor-chunks.ts`）、`E/stories/identity/k18-accounts.spec.ts`、`E/stories/collaboration/k18-notifications-pages.spec.ts`、`E/stories/issue/k18-layouts-pages.spec.ts`

- [ ] **Step 1 写**：spec §2.14 的各条（在途导航的一条照第 4 项，恰一个测试、两段；先在 WebKit 实跑一次 `t14-pending-webkit-probe`、有 H8 那样的警告才跳过；导航记录在每段落地之后当即取快照；放在 T14 而不在 T11——它要 T11 的守卫已在、`make build` 出的真应用，变异与别的 e2e 变异同一种做法、同一组 `make build`；T11 已 16 个文件、只做单测一级）（`watchPage` 在第一次导航之前，收尾照 P4，数据库断言，相对时钟，`127.0.0.1` 的字面量）；`t14-build`；`t14-e2e`（三个文件默认配置 chromium）；`t14-m8-pages-cf`、`t14-m8-pages-webkit`（`--config=playwright.m8-pages.config.ts`，webkit 单独 `--workers=2`）；`t14-lint-web`。
- [ ] **Step 2 变异**：十二条（spec §2.14；`-pending-idle` 改 `idle`、`-pending-delete-idle` 去掉删除成功里的 `idle(now())`；台账写明每条失败在哪一句）。
- [ ] **Step 3 数与余量**：`t14-default-list`（末行，写进 `L/t14-default-total.txt`）；`t14-m8-pages-list`（每个引擎 K10 2、K11 1、K12 6、K18 照实）；`t14-e2e-json`（整套，同 `t3-e2e-json` 的式子）；`t14-margin`（`python3 -I L/p5-margin.py --server <mid 的> --web <t13 的> --e2e <按文件落片的两片增量>`），过八成即停、报告。
- [ ] **Step 4**：提交 `test(M8/P5): K18 (API) 与 (page)——邮箱一种规则（注册与邀请）、登录之后不跟随新账户进不去的工作区的 next_path、已归档视图里暂缓中的通知、收集箱待处理数的聚焦重取、已归档项目的状态（浮层与首页最近）、表外的分组；页面、数据库两层断言，m8-pages 三个引擎`；之后 `t14-e2e-files`（`sh -c 'git diff --name-status 8308569d171e043eec91d1e7a3282aaba2399387..HEAD -- e2e | sort > .superpowers/sdd/M8-P5-correctness/t14-e2e-files.txt'`，主控核）。

### 分支 CI 1（主控，T14 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p5 <全 SHA>`；`ci1-fetch`（`bash L/ci-fetch.sh ci1 <run>`）。核：七个作业全绿；e2e 的条数；新测试在哪一路、哪一片与各自的墙钟；server 三路、web 两片与 e2e 两片按映像记；`python3 -I L/p5-margin.py` 以实测重算。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T15 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（7 个）：Modify：`docs/v0/frontend-changes.md`；`docs/v0/plane-diff.md`（邮箱一行与退出一行，照实）；`H3`、`H6`、`H7`（`docs/v0/M8-open-release/handoffs/M3-closeout.md`、`M6-closeout.md`、`M7-closeout.md` 的处理结果）；`D`（`:524`，与实施不符的别处照实行内改）；`SR` §1–§8。实施另加主控派的 4 个：本 spec 与 plan 的改实（台账里交 T15 的各条），`C/components/workspace-notifications/page-state.tsx` 与 `sidebar/view-menu.test.tsx` 的各一处说明（T7 交来，`PR:225`、`:229`）——11 个

- [ ] **Step 1 余量**：`t15-margin`（以分支 CI 1 与本机的实测跑 `L/p5-margin.py`），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.15 的各处；`SR` §1–§8（§4.3 写 20 个写的锁序表、§4.9 写 19.3 的普查与 T11 实证的五种情形）；`t15-design-lines`（`sh -c 'wc -l < docs/v0/M8-open-release/M8-design.md | tr -d " " > .superpowers/sdd/M8-P5-correctness/t15-design-lines.txt'`）。
- [ ] **Step 3 检查与提交**：`t15-doc-links`、`t15-keywords`；提交 `docs(M8/P5): P5 的阶段记录、前端改动清单与差异清单；M3-08、M3-09、M6-14、M6-18 与 M7-M8-07.4、-17.2、-19.1–.3、-24.1–.3、-26.1–.4、-27.1 的处理结果；设计 §14 的 P5 一行`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁，再 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`）；`sh L/extra-pages.sh cp1 8308569d171e043eec91d1e7a3282aaba2399387`；`bash L/cp1-quick.sh cp1`（十张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账（终检的基）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2 <run>`；与 `cp1-…` 的数相符；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（2026-12-11 05:00 之前 Opus，之后 `fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `RR` 核 `settledAt`、`useRouterNow` 与 `useRouterChange`（Review Focus 第 7 条），对着契约核两个锁序目录的完整性与每行声明的强度，对着 `V` §7.7 核状态与标签 store 的回落与取新、首页的 (c) 按权限、等目录取数，对着 M2 §3.18 核登录之后的 `next_path`，对着 P1c 核 `archived`/`snoozed` 的新语义在列表与全部已读两处一致；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`、`sh L/extra-pages.sh fin <检查点 1 的 HEAD>`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T15 Step 5）；`git merge --no-ff codex/m8-p5`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核，各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P5-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P5 一行与 `SR` §9 合并之后的几项由下一段（P6）的 T1 回填。

**超限时的拆法**：现在 15 个 Task（T1 7、T2 3、T3 0、T4 3–4、T5 7、T6 约 18、T7 约 25、T8 约 17、T9 约 18、T10 约 15、T11 16、T12 3–4、T13 约 18、T14 5、T15 7，都在 50 个的停线之内；实施：T1 7、T2 3、T3 0、T4 4、T5 7、T6 19、T7 24、T8 16、T9 19、T10 13、T11 17、T12 4、T13 19、T14 5、T15 11）。T7、T11 若一次做不完：T7 拆为服务端与契约（含生成的类型）、网页的 `matches` 与说明两个，前者的提交里网页的生成类型照编、行为不变；T11 的 Step 1（挪测试）已是单独的提交，必要时作 T11a、Step 2–5 作 T11b——都到 16。再多停下报告主控，届时照 spec 末的“P5a 后端与回填、P5b 网页”拆。
