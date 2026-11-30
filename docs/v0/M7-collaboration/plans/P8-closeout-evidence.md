# M7 / P8 plan：收官证据——最终矩阵、规模重跑、遗留收敛、文档同步与交接

> spec：[P8 spec](../specs/P8-closeout-evidence.md)（§2 是合同；§3 的 R1–R22 是裁定：R1–R17 即台账 `rulings.md` 的 F-1–F-17，R18 是末条“另”，R19–R22 即 F-18–F-21；§3 末是起草时核出的八条补记与预检 re-99 的处理；§7 是给负责人的）。状态：已完成（2026-11-30：noff `7b57d581`，合入后 main CI 的两处红由修复分支 `d7f0a840` 处理，main CI 46406483846 attempt 1 全绿，见阶段记录 §9.6、§9.7）；实施完成于 2026-11-29（实施中的裁定 F-22–F-27 对 spec 的更正见 spec §3 末；之后的 F-28（`96aa9dad`，四个守卫样例与 v0 §6.7）与 h13ci（`3acb8e31`，H13 (page) 一个断言的期限）不改 spec 的正文，实施中的提交另有 c12ff `8a932434`、F-25 `62c07ad2`、F-27 `82f0ca2a`，见阶段记录 §2、§3；终检 `fin` @ `82f0ca2a` 全部 0，见阶段记录 §9.4）。草稿经预检 [re-99](../../../reviews/re-99-M7P8预检.md) 修正（I1–I3、m1–m15 都已改入，主控的处理在 re-99 §6）。基线 main `a8cb2c80`（`a8cb2c80794a63b29475c03e155904c9c3d94c1f`，P7 的 noff）。台账 `L` = `.superpowers/sdd/P8-closeout-evidence/`；阶段记录 `SR` = `docs/v0/M7-collaboration/reviews/P8-closeout-evidence-review.md`（T1 建）。缩写同 spec。

**Goal：**
- 回填 P7，phase 改 `M7/P8`，总体 §9.4 的 M7 一行改“进行中”；
- 小件：M3 交接 §2 三项的结论、“State: State” 的根因、`ReadFailure` 的改名与移位；
- 服务端的测试：删除规模的夹具补上 M7 的数据、权限矩阵的“访客看得到全部”先核；
- 死成员与告警的收据；检查点 1 与分支 CI；
- 最终矩阵与 H1–H21 的证据表、设计 §13 的对照、M3 交接 §3 的逐项表；
- 文档同步、八份输入交接的最终处理结果、`HO8/M7-closeout.md`、给负责人的报告；
- 整审、修复轮、终检、最终分支 CI、合并、main CI、归档。

**Architecture：** 不加接口、表、依赖；服务端只改测试（T5、T6）。网页只在 T2 的 ①、T3 的修（若有）与 T4 的搬移里动产品代码。默认套件不加故事；浏览器证据只能放 `e2e/acceptance/`（m6-acceptance 配置跑）。

**Tech Stack：** 既有 Go/River/pgx/testcontainers、React/MobX/SWR/vitest/Playwright，不加依赖。

**模板：** [M6 P8 plan](../../M6-cycles-modules/plans/P8-final-acceptance.md)（T8 的规模、T9 的死成员、T12 的最终矩阵）与它的[阶段记录](../../M6-cycles-modules/reviews/P8-final-acceptance-review.md) §4.3；M7 自己的格式照 [P7 plan](P7-web-favorites-recents.md)。

## Global Constraints

**范围**
- 不做裁定之外的产品范围（spec §1 的“不做”）：不改 `api/`、`deploy/`、迁移、依赖与服务端的产品代码；超出 spec 的契约或架构改动先停下报告。网页的产品代码只在 T2（① 就地修时）、T3（根因属 M7 的代码时）、T4 改。
- **不改 CI**（`.github/` 不动）：期限、路数、作业结构、缓存都是负责人的（R10）。
- 设计、总体设计、`PD`、`FC`、README、交接与阶段记录由主控或写手改（T1、T9–T13）；实现代理不碰设计。

**分支与提交**
- worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m7-p8`，分支 `codex/m7-p8`；主目录永远在 main。
- 提交用详细中文，前缀 `feat/fix/docs/test/refactor(M7/P8)`，结尾一行 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；本 Task 的 lint 过了之后再提交，不与它串在一条命令里；用显式路径 `git commit -F <msg> -- <paths>`。
- 实现代理不推送、不合并；检查点与集成由主控推送。关键词的 phase 在 T1 改 `M7/P8`（主控）；不延长任何 `until`。新写的代码注释写 “M7/P8 spec”。

**只读与禁区**：`plane/`、`refer/` 只读，不在其内跑 git（读主目录的 `/Users/xiaoruan/project/nerve-project/plane/`，用 `sed`、`grep`、`cat`）。不 stash、`git clean`、`reset --hard`、`git checkout`/`git restore` 还原、强推；还原变异只经 `mutate.py`。不动别的项目的容器。

**容器与引擎**
- **一次一个容器套件**：`make test`、`make test-shard`、`make e2e`、Playwright 的配置与每一个规模测试都不并发。
- **WebKit 单独跑、`--workers=2`**（负责人 2026-11-28）：凡带 WebKit 的本机运行都拆成 chromium 与 firefox 一起、WebKit 单独（标签加 `-webkit`），各自拷出 `e2e/test-results`；CI 不变。

**第 1 路的规则**：本机以检查点 0 的 bootstrap 第 1 路秒数为基线，超过 +30 秒先停下查；CI 的 bootstrap 过 1200 秒的八成只报告。+30 秒比的是检查点（`gates.sh`、`final.sh`）里同一个命令的第 1 路秒数，这一条是管事的；T6 若加行（`TestPermissionMatrix` 在第 1 路，桶 46），增量单独记、算作已知原因；T8 带 `-p=1 -v` 的两次与检查点的命令不同，只记时长、不套 +30 秒（re-99 m14）。本机 Go 两路因 M6-M8-05 失败且重跑一次仍不过时，以分支 CI 的服务端两路为准并记录（负责人的规则）。

**上限（行数，`wc -l` 于基线）**
- 手写文件约 400 行以内，新代码进新文件。新文件的版权头 `Copyright (c) 2026-present OpenNerve`，改写的 Plane 文件保留原头。
- `BS/issue_scale_test.go` 189（只加调用，不过 220）；新 `BS/issue_scale_collaboration_test.go` 不过 300；`issue_scale_fixture_test.go` 239、`issue_scale_planning_test.go` 219 不变长。
- `BS/permission_matrix_test.go` 452、`permission_matrix_seeded_test.go` 430 不变长；T6 加行时进新文件 `BS/permission_matrix_guests_see_all_collaboration_test.go`（不过 250）。
- `C/components/power-k/ui/pages/open-entity/workspaces-menu.tsx` 25（T2 ① 修时不过 35）；`C/components/workspace-notifications/root.tsx` 261（T3 修时不过 280）；`C/store/state.store.ts` 225 不改（共用 store，R6）。
- `C/components/common/read-failure.tsx`（自 `planning/` 移来，34 行，不变长）；T4 的读者只改导入与名字，行数不变。
- `E/acceptance/` 新文件（若有）不过 200；`E/playwright.m6-acceptance.config.ts` 17（只改头注释）。
- `HO8/M7-closeout.md` 不设硬上限（M6 的同类 322 行），每条的现状控制在一段到三段。

**e2e 的默认套件**（R15）：`e2e/stories/` 不加文件、不加例，条数照旧 594（T1 以 `--list` 定实数 `t1-default-list`，`t8-default-list` 复核；与 594 不符时照实写并改 spec 与本 plan 的数，re-99 I3）；默认配置不改。必要的浏览器证据只放 `e2e/acceptance/`。

**只改测试的 Task 遇扰动即停**（R2）：T5 先在基线上原样跑一次（`t5-scale-0`），它本身不过就是已在 main 的问题，先停下报告主控（负责人）；T5 不改既有的断言；加进来的行若扰动既有的 90 秒等待（`BS/issue_scale_test.go:103`）或单次运行的断言（`scaleSingleRun`）——与 `t5-scale-0` 比——停下报告主控、不放宽；暴露产品的删除缺陷，先提交证据，跨模块的上报。T6 若加行使 `TestPermissionMatrix` 增加超过 60 秒，停下报告。

**代码规则**（总体设计 §7.2、§7.7）
- 类型只来自 `@nerve/api-client`；SWR 只经 `useSessionSWR`；新代码不读 router store 的地址。Go：ports & adapters，测试的夹具不进产品包。
- 删掉不用的代码，不加开关、桩、只给测试用的钩子或兼容别名（T4 不留 `PlanningReadFailure` 的转出）。
- 不放宽 `K` 的规则、`lint-cap`、knip、`error-messages.test.ts`、i18n 的 `check:sync`、`expectQuietConsole`。
- 改了 `K` 跑 `node tools/keywords.mjs`；搬移文件时同步 `project-address-route` 与 `workspace-address-route` 的名单与样例。

**测试纪律**
- 有行为变化的 Task 先写会失败的测试，看它因所测性质失败（不是编译失败），留 RED 收据，再实现到绿。只改测试的 Task（T5）的 RED 由产品变异代：先写断言，以变异看它在所测处失败，再以干净的源跑通过。
- 每个性质至少一个能编译、能让测试失败的变异（下表）；只有竞态杀得死的不算。对照变异（预期存活）单列，存活的理由写台账。
- “应为空”的检查（`git grep`、`git ls-files | grep`）都包成 `sh -c` 并取反，使 exit 0 即通过（`run-check.py` 直接执行命令、以它的退出码退出，`git grep` 没有命中是 exit 1，re-99 m7）。
- 每个网页 Task 跑 `make lint-web`、聚焦的 vitest、`make test-web`，改了导出或删了文件时 `make knip`；每个 Go Task 跑 `make lint-go`（`GOLANGCI_LINT=/Users/xiaoruan/project/nerve-project/bin/golangci-lint`）与聚焦的 `go test`。都经 `run-check.py`。

**回归的边界**：M2–M6 与 M7 P1a–P7 的单测、Go 测试与 e2e 是回归，断言不改；只有下列例外：T4 的 18 个文件（18 行导入、19 处 JSX，编译跟随）、`preferences-reread.test.tsx:8` 的注释；T5 的 `issue_scale_test.go:69` 的基线查询加两种 kind（加强）；T3 若修，`workspace-notifications` 的既有单测只加例。别的断言要变：先停下报告。

**证据**
- 每次检查经 `run-check.py`（`python3 L/run-check.py <label> <command…>`，在 worktree 的根跑；同一标签不重用），变异经 `mutate.py`（每个旧串恰出现一次；工具还原并核 sha256，打印 `restored=yes`）。标签 `t<N>-…`、`cp<k>-…`。
- 七项经 `gates.sh <前缀>`；七项加八个页面配置经 `final.sh <前缀>`（m7-pages、m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content，每个 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次）；CI 的等待经 `wait-run.sh <branch> <full sha>`（排队 0 个作业约 20 分钟、或总计 70 分钟即停）；文档链接经 `doc-links.py`；归档经 `archive.py`。
- 台账的行：`Task N: Step k RED/GREEN — <label> exit <code>（…）`、`Task N: 基线 — …`、`Task N: 变异 — <label>（…）→ 失败（…），restored=yes`、`Task N: 对照 — <label>（…）→ 存活（理由）`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: 读者 — …`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- 实现代理先读 `L/implementer-brief.md`。

## 性质与变异

| 性质 | 变异（标签） | Task |
|---|---|---|
| `createWorkspace` 建成之后不再读列表（M3 §2 ②） | 建成之后再读一次列表（`t2-mut-refetch-after-create`，`C/store/workspace/index.test.ts:144` 的格失败） | T2 |
| （① 就地修时）打开工作区的菜单挂载时读一次工作区列表 | 去掉菜单里的 `useWorkspacesFetch()`（`t2-mut-menu-no-fetch`，“没有别的读者时菜单列出工作区”的格失败） | T2 |
| （T3 修在 M7 的代码时）已归档项目的工作项在浮层里画出状态的名字 | 去掉补上的读（`t3-mut-no-states-read`，新格失败）；另一个按根因定的变异，名字写台账 | T3 |
| 删除规模：最近访问随项目删除归零 | navigation 的删除少最近访问一步（`t5-mut-nav-no-recents`，`user_recent_visits` 的活行断言失败） | T5 |
| 删除规模：通知的删除任务被找到并完成 | 通知的删除订阅者不投任务（`t5-mut-no-notification-job`，“找到每个被删项目的一个任务”失败） | T5 |
| 删除规模：收集箱条目由 `issue.delete_rows` 删 | 从 `server/internal/modules/issue/app/delete_rows.go:120` 的步骤里去掉 `intake_issues`（`t5-mut-issue-steps-no-intake`，`intake_issues` 的活行断言失败） | T5 |
| 删除规模：邻域不动（检查之检查） | 测试把邻域项目算进被删的集合（`t5-mut-neighbour-counted`，邻域的活行断言失败） | T5 |
| 矩阵：分诊不能判读的动作 | `triage_intake.go:71` 的 `domain.ActionTriageIntake` → `domain.ActionRead`（`t6-mut-triage-as-read`，`callerGuestAll` 的格失败） | T6 |
| 矩阵：删除条目不能判读的动作 | `delete_intake.go:56` 的 `domain.ActionDeleteIntake` → `domain.ActionRead`（`t6-mut-delete-intake-as-read`，`callerGuestAll` 的格失败） | T6 |
| 矩阵：视图的修改不能判读的动作（角色规则由“访客·自己”一列守） | `navigation/domain/actions.go:63` 的 `Update: ActionViewUpdate` → `Update: ActionViewRead`（`t6-mut-view-update-as-read`，`callerGuestOwn` 的格失败，`callerGuestAll` 照旧 403；可同一行再加 `Delete: ActionViewDelete` → `Delete: ActionViewRead`，re-99 I1） | T6 |
| （对照）修改条目的角色规则与读相同 | `issue/app/update_intake.go:59` 的 `domain.ActionUpdateIntake` → `domain.ActionRead`（`t6-ctl-update-intake-as-read`，预期存活：`intake.update` 与 `issue.read` 放行的角色相同，访客由提交者规则挡；被杀照实写） | T6 |
| （T6 加行时）每个 M7 同形的写有变体行 | 守卫的名单漏一个（`t6-mut-guard-missing`）；变体行的期望改为 200（`t6-mut-variant-ok`） | T6 |
| `ReadFailure` 的搬移 | 没有行为变化，不设变异；回归是读者的既有单测与页面故事，`git grep` 无旧名 | T4 |

## Tasks

### T1 基线、回填与 phase（主控）

**Files**：`RV/P7-web-favorites-recents-review.md`（`:3`、`:51`、`:243`）、`specs/P7-web-favorites-recents.md`（`:3`、`:333`）、`plans/P7-web-favorites-recents.md`（`:3`）、`D`（§12 `:312`、§14 `:356` 与新的 P8 一行）、`V0:758`、`FC:206`、`K:2`、新 `SR`（骨架）。

- [ ] Step 1 核对（不符即停）：`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P7-integration-20261129`（`t1-p7-archive-verify`：7870 个文件、unknown 0）；`git rev-parse a8cb2c80^1 a8cb2c80^2 a8cb2c80^{tree} e9c0a7cb^{tree}`（`t1-merge-tree`：父 `c9f26bc2`、`e9c0a7cb`，两棵树相同；另 `git diff --stat 40dd08f1 e9c0a7cb` 只有 H16 (page) 一个故事文件，故八个页面配置的底沿用 P7 的 fin3 与 fin3r）；归档里 fin3 的 `build-e2e` 收据的条数（应为 594，台账 `progress.md:5`）；`gh` 只读取 46235593410 与 46238411215 各 attempt 的作业与步的时长（`t1-p7-ci-jobs`），与台账 `progress.md` 的“P7 的补记”逐数比对。
- [ ] Step 2 回填（spec §2.1）：P7 阶段记录的状态行、§2 的 A13、§9 末句；P7 spec 的 A13 勾选与状态行；P7 plan 的状态行；设计 §14 的 P7 一行“已完成”、加 P8 一行（进行中，链本 spec、plan 与 re-99），§12 的 P8 一行链本 spec；`FC:206`；`V0:758` 改“进行中”并链 `M7-design.md` 与 re-81（R17）。
- [ ] Step 3 `K:2` 改 `M7/P8`；`node tools/keywords.mjs`（`t1-keywords`）。
- [ ] Step 4 `SR` 的骨架：§1 方法与范围、§2 验收 → Task、§3 实施中的裁定、§4 证据（最终矩阵、H1–H21、§13 对照、M3 §3 逐项表、死成员读者表、给负责人）、§5 门禁、检查点与 CI、§6 时长、§7 交给 closeout 与 M8、§8 文档、§9 审查与集成。
- [ ] Step 5 依赖与死成员的基线：根目录 `pnpm install --frozen-lockfile`（`t1-install`）；`pnpm --filter web exec react-router typegen`（`t1-typegen`）；`node L/dead-members/deadsym.mjs --tsv > L/dead-members/dead-before.tsv` 与 `node L/dead-members/domains.mjs L/dead-members/dead-before.tsv --rows M7`（`t1-dead-before`；`lib/program.mjs` 已由主控补回，记 sha256）；与 P7 终表 `dead-p7-final.tsv` 逐行比对。默认套件的实数（`t1-default-list`：`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list'`，末行的总数；应为 594，与上面 fin3 的收据相同；不符时照实写，改 spec 与本 plan 的数，re-99 I3）。
- [ ] Step 6 文档链接（`t1-doc-links`）；提交 `docs(M7/P8): …`。
- [ ] Step 7 **检查点 0**：`sh L/gates.sh cp0`（七项，不推送）；台账记 bootstrap 第 0 路、第 1 路的秒数（第 1 路是 P8 的停查基线，+30 秒）。

### T2 M3 交接 §2 其余三项（spec §2.2，R4）

**Files**：只跑 `C/store/workspace/index.test.ts`；① 就地修时：`C/components/power-k/ui/pages/open-entity/workspaces-menu.tsx` 与新单测 `workspaces-menu.test.tsx`。

- [ ] Step 1 ②：跑 `index.test.ts:144` 的一格（`t2-create-cell`）；变异 `t2-mut-refetch-after-create`（在 `C/store/workspace/index.ts:131` 的确认之后加一次列表的读）→ 这格失败。台账写结论“已不复现”。
- [ ] Step 2 ①：先 `make build build-s3-fixture` 与 typegen；本机临时探针（Playwright 脚本放在台账、不入库；chromium 一次，有差异再看另两种引擎，WebKit 单独 2 个 worker），收据 `t2-probe-palette-profile`（直接载入 `/settings/profile/general`，页面答到之前与之后各按一次 ⌘K → 打开工作区）、`t2-probe-palette-workspace`（工作区的项目页与设置页各一次），记菜单里列出的工作区与请求。
- [ ] Step 3 ① 的去向（台账 `Ruling:`）：不复现 → 写探针的结论、关。复现、且改法只是菜单挂载时调一次 `useWorkspacesFetch()` → RED 先（`t2-red`：新单测“没有别的读者时，菜单列出调用者的工作区”，`vi.mock` 的读者照 `C/components/onboarding/root.test.tsx` 的写法），实现（`t2-green`），变异 `t2-mut-menu-no-fetch`；没有既有故事走到这个菜单（e2e 里的 “Open workspace switcher” 是侧栏的按钮，`E/fixtures/workspace-pages.ts:50` 等；命令叫 “Open a workspace”，`web/packages/i18n/src/locales/en/power-k.json:56`），浏览器一侧的证据是修后重跑同一个探针（`t2-probe-palette-profile-after`，菜单列出调用者的工作区），回归靠新单测，默认套件不加（R15，re-99 m8）；L!（M3 的命令面板），台账写明。复现而改法更大 → 不改，转 M8（T12 的 M7-M8-23 并入）。
- [ ] Step 4 ③：读代码确认推断（`use-workspace-fetch.ts:41`、`use-workspaces-fetch.ts:19`、`[workspaceSlug]/layout.tsx:17`、`:21`），台账写结论与给 M8 的验收（spec §2.2）。
- [ ] Step 5 `make lint-web`、`make test-web`（改了代码时）；提交 `fix(M7/P8)` 或不提交（只有结论时由 T11 写进交接）。

### T3 已归档项目的工作项在浮层里的状态（spec §2.3，R6，限时）

**Files**：视根因：`C/components/workspace-notifications/root.tsx` 与单测；或 `E/acceptance/h4-archived-state-peek.spec.ts` 与 `E/playwright.m6-acceptance.config.ts` 的头注释；或不改代码。

- [ ] Step 1 复现：本机临时探针（不入库，`t3-probe-peek`）——项目里的工作项有通知，归档项目，在通知页打开浮层：状态按钮的文字、`GET …/states` 一类的请求与回答、状态 store 与项目 store 里有没有这个项目与它的状态（探针经页面的 `window` 不可得时，以 vitest 的根 store 复现：`fake-root`、`fake-projects` 的已归档项目，`t3-probe-store`）。再看浏览页的详情（`t3-probe-browse`）。
- [ ] Step 2 定根因（台账 `Ruling:`，写明是候选 (a)、(b) 还是别的，证据是哪几个收据）。工作量到上限（约半天）还没定，停下报告主控。
- [ ] Step 3a 属 M7 的代码（回归面：通知页打开浮层多一个 `GET /api/v0/projects/{id}/states`，按请求集断言的 `E/stories/collaboration/h20-notification-late-pages.spec.ts` 若因此变红是回归，先停下报告，re-99 o7）：RED 先（`t3-red`，单测“已归档项目的工作项在通知页的浮层里，状态按钮是状态的名字”，以 `FakeNerve` 与真 store；单测证不了时写 `E/acceptance/h4-archived-state-peek.spec.ts` 的期望错误的版本，`t3-red-page`）；实现（`t3-green`）；变异 `t3-mut-no-states-read` 与按根因定的另一个；acceptance 文件三引擎各一次（chromium+firefox、WebKit 单独，`t3-acceptance`、`t3-acceptance-webkit`）；`make lint-web`、`make test-web`、`make knip`；提交 `fix(M7/P8)`。
- [ ] Step 3b 属 M3/M4 共用的 store：不改代码；台账写根因、复现的最小步骤与验收（给 T12 的 M7-M8-17，与 R32 并成一条）。
- [ ] Step 3c 要契约：停下报告主控。

### T4 `ReadFailure`（spec §2.4，R8）

**Files**：`git mv C/components/planning/read-failure.tsx C/components/common/read-failure.tsx`；18 个读者文件；`C/components/issues/issue-layouts/roots/preferences-reread.test.tsx:8`；`K:2338`（`project-address-route` 的文件名单，一条正则）与 `K:2485`（`samples.files.hit` 的样例）。

- [ ] Step 1 读者表（`t4-readers-before`：`git grep -n 'PlanningReadFailure\|planning/read-failure' -- web e2e tools`；基线上 18 个文件（18 行导入、19 处 JSX）与一处测试注释），写进台账。
- [ ] Step 2 搬移与改名：导出名 `ReadFailure`；doc 注释改为领域无关（spec §2.4）；读者的导入与 JSX 名同改；`K:2338` 的正则把 read-failure 从规划目录那一组拿掉、另加一项 `web/apps/web/core/components/common/read\\-failure\\.tsx`（迭代目录一组里的 read-failure 是旧残项，顺手拿掉、台账写一句），`K:2485` 的样例换成新路径、不删（re-99 m1）；规则的 `content` 不改；测试注释。
- [ ] Step 3 `t4-readers-after`（`sh -c '! git grep -n "PlanningReadFailure\|components/planning/read-failure" -- web e2e tools'`，exit 0 即通过）；`pnpm --filter web exec tsc --noEmit`（或 `make lint-web` 的类型一步，`t4-lint`）、`make knip`（`t4-knip`）、`make test-web`（`t4-test-web`）、`node tools/keywords.mjs`。
- [ ] Step 4 提交 `refactor(M7/P8): PlanningReadFailure 改名 ReadFailure、移到 components/common——规划、通知、收集箱与两种视图共用的读失败说明`。活文档里的旧名不在本 Task 改：`HO8/M6-closeout.md:203`（M6-M8-12）由 T12 补处理结果，`FC:251`、`:255` 由 T10 在 `FC` 的 M7/P8 一处写明改名（re-99 m2）。

### T5 删除规模的夹具（spec §2.5，R2，只改测试）

**Files**：新 `BS/issue_scale_collaboration_test.go`；改 `BS/issue_scale_test.go`（调用与 `:69` 的基线查询）。

- [ ] Step 0 **基线**（re-99 I2）：没改过的测试在基线上原样跑一次（`t5-scale-0`：`NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=<L>/t5-scale-0`，`go test -p=1 -count=1 -v -timeout=60m ./internal/bootstrap -run '^TestTheDeletionsAtTheScaleTarget$'`，在 `server/` 下），记总秒数、每个 `issue.delete_rows` 与 `planning.delete_rows` 的运行秒数、探针的分位数、离 90 秒等待的余量。它不过：已在 main 的问题，停下报告主控（负责人），T5 不往下做。
- [ ] Step 1 读 `issue_scale_test.go`、`issue_scale_planning_test.go`（`seedPlanningAtScale` `:44`、`awaitScalePlanningDeletions` `:191`）、`notification_fixture_test.go` 的 `notificationDeletionJob`、`navigation_fixture_test.go` 的 `waitNavigationDeletion`（`:133`）、两个模块的 `delete_rows_on_deletion` 与 `server/internal/modules/navigation/app/delete_rows.go:53-60` 的步骤；批的实数从测试应用的配置读（`BS/navigation_fixture_test.go:219` 的 `cfg.Navigation.DeleteBatch`、`BS/notification_fixture_test.go:151` 的 `cfg.Notification.DeleteBatch`）。台账按表写播种的数量与**每个任务的每一步**预计的批数（每一步至少两批，re-99 m5、R22）。
- [ ] Step 2 写播种与规模版的等待、断言（spec §2.5）：播种直接写库、有意绕过产品的上限（最近访问一人一工作区 20 条）与次序，各表的行满足约束；DELETE 答到之后**立即**断言两种任务都已入队（不轮询）；完成的等待放在既有的 90 秒等待（`issue_scale_test.go:103-112`）之后、`awaitScalePlanningDeletions` 一带，窗长 120 秒写进代码与证据；被删项目的五张表与被删工作区自己的三类行（`project_id` 为空）活的为 0、总行数不变，邻域项目与另一个工作区的同类行不动；`:69` 的基线加两种 kind。
- [ ] Step 3 RED 由变异代：`t5-mut-nav-no-recents`、`t5-mut-no-notification-job`、`t5-mut-issue-steps-no-intake`、`t5-mut-neighbour-counted`，每个都是一整次规模运行（`NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=<L>/t5-…`，`go test -p=1 -count=1 -v -timeout=60m ./internal/bootstrap -run '^TestTheDeletionsAtTheScaleTarget$'`，在 `server/` 下），各看它在所测的断言处失败（不是超时、不是别处）。
- [ ] Step 4 干净的源跑一次（`t5-scale-1`），记秒数、批数、snooze；既有的 90 秒等待与单次运行的断言照过，并与 `t5-scale-0` 比（总秒数、`issue.delete_rows` 的秒数、探针的分位数、余量）——加进来的行扰动了即停下报告（R2）。默认 `make test` 下照旧跳过（`t5-default-skip`：`go test ./internal/bootstrap -run '^TestTheDeletionsAtTheScaleTarget$'` 不设环境变量，SKIP）。
- [ ] Step 5 `make lint-go`；提交 `test(M7/P8): 删除规模的夹具补上通知、视图、收藏、最近访问与收集箱条目，等两个删除任务完成再断言`。

### T6 权限矩阵的“访客看得到全部”（spec §2.6，R7）

**Files**：只跑；或新 `BS/permission_matrix_guests_see_all_collaboration_test.go`。

- [ ] Step 1 聚焦运行（`t6-matrix-before`：`go test -p=1 -count=1 -v ./internal/bootstrap -run 'TestPermissionMatrix|Coverage|Matrix|EveryColumnCalls|DecideMany'`），记 `TestPermissionMatrix` 的秒数与格数；从日志读五个写在 `callerGuestAll`、`callerGuestOwn`、`callerGuestOthers` 三列的回答（台账逐行写）。
- [ ] Step 2a 是 403（R19，re-99 I1）：三个要杀的变异与一个对照，每个都在台账**逐格列出失败的列**（写明其中有没有 `callerGuestAll`）：
  - `t6-mut-triage-as-read`：预期失败的列 `callerGuestAll`（分诊一行）。
  - `t6-mut-delete-intake-as-read`：预期失败的列 `callerGuestAll`（删除条目一行）。
  - `t6-mut-view-update-as-read`（`actions.go:63` 的 `Update: ActionViewUpdate` → `Update: ActionViewRead`；可同一行再加 `Delete: ActionViewDelete` → `Delete: ActionViewRead`）：预期失败的列 `callerGuestOwn`（访客自己的视图，`BS/permission_matrix_seed_views_test.go:38-41`），`callerGuestAll` 照旧 403。
  - 对照 `t6-ctl-update-intake-as-read`（`update_intake.go:59` 的 `domain.ActionUpdateIntake` → `domain.ActionRead`）：预期存活，理由“`intake.update`（`server/internal/modules/access/domain/rules.go:171`）与 `issue.read`（`:144`）放行的角色相同，访客由提交者规则挡”；被杀照实写。
  - 台账 `Ruling:` 不加变体行；给 T9 的 H19 一句：`callerGuestAll` 一列靠角色规则挡的是分诊与删除条目；视图的两个写在这一列靠所有者规则，角色规则由 `callerGuestOwn` 守；修改条目的角色规则与读相同，没有可降的级。不提交。
- [ ] Step 2b 是 404：照 M6/P8 §2.7 在新文件加五行变体与守卫（守卫照 `BS/permission_matrix_guests_see_all_test.go:106` 的形状认这五个写；`TestEachPlanningWriteHasAGuestsSeeAllMatrixRow` 不改）；RED（`t6-red`：先只加守卫，看它因缺行失败）；`t6-matrix-after` 与改前比，增加超过 60 秒即停下报告（增量另记，检查点的第 1 路 +30 秒仍管事，见“第 1 路的规则”）；变异 `t6-mut-triage-as-read`、`t6-mut-delete-intake-as-read`、`t6-mut-guard-missing`、`t6-mut-variant-ok`；`make lint-go`；提交 `test(M7/P8)`。

### T7 死成员、告警与检查点 1（spec §2.7、§2.14，R9）

**Files**：真死成员所在的文件（若有）；`L/t7-oxlint-m7.py`（自 `L/t14-oxlint-files.py` 复制，基线 `d5b5134e`，上限表列全部包）。

- [ ] Step 1 typegen 之后 `t7-dead-after`（`--rows M7`），与 `t1-dead-before` 整份比对；产品文件的每一行写读者（`git grep`）；读者表写进台账（T9 抄进 `SR` §4）。
- [ ] Step 2 `web/packages/types/src/view-props.ts:82-84`、`:147-150` 的七行是 M4 共用的类型，P8 **不删**：读者表标“M4 的，交 M8（`HO8/M4-closeout.md:103-105`）”，`HO/M1-closeout.md:22` 以“写进审查”满足（re-99 m6）；`applied-filters/root.tsx:28` 的两行写误报。别的真死成员（没有读者、属 M7 的）删除，复扫没有新行（`t7-dead-final`）；没有的，台账写明（M6/P8 T9 的先例）。删了的提交 `refactor(M7/P8)`。
- [ ] Step 3 告警：`python3 L/t7-oxlint-m7.py`（`t7-oxlint-m7`：M7 全期改动的 `.ts`/`.tsx` oxlint 0，各包上限等于实际）；web 的 14 条以 `oxlint --format=json` 列出规则与位置（`t7-oxlint-web`），对照 spec §2.7 的领域。
- [ ] Step 4 删除核对（都包成 `sh -c` 取反，exit 0 即通过，re-99 m7）：`t7-tabindex-gone`（`sh -c "! git grep -n 'getTabIndex\|ETabIndices\|TAB_INDEX_MAP\|tab-indices' -- web e2e tools && ! git ls-files | grep tab-indices"`）；`t7-member-ids-gone`（`sh -c "! git grep -n 'projectMemberIds' -- web ':!web/apps/web/core/components/issues/issue-detail-widgets/sub-issues/title-actions.tsx'"`，另读 `title-actions.tsx` 里只剩局部变量）。
- [ ] Step 5 **检查点 1**（代码 Task 全部完成）：`sh L/final.sh cp1`；第 1 路照停查线；主控推送准确的 HEAD（`git rev-parse`）、`sh L/wait-run.sh codex/m7-p8 <sha>` 核分支 CI；台账记 web 作业（Lint、Unit、Build 三步）、服务端两路（作业、Test、bootstrap 与比例）、e2e 两片（作业、E2E 步）。本机若被注销（WebKit 的 corpse），同一 HEAD 以新前缀只补跑没到的配置。

### T8 最终矩阵（主控，spec §2.8，R3、R5）

在检查点 1 的 HEAD 上，串行（一次一个容器套件），台账的 `t8.sh` 照 M6 的 `t12.sh` 写（失败也接着跑、各留收据）：

- [ ] `t8-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list'`，与 `t1-default-list` 相同，应为 594）。
- [ ] `t8-go-v-shard0`、`t8-go-v-shard1`（`GOFLAGS='-p=1 -v' make test-shard SHARD=k SHARDS=2`；只记时长，不套第 1 路的 +30 秒）；`t8-go-v-cases`（两份日志合成逐例表：顶层 `--- PASS`/`FAIL`/`SKIP` 的计数与名单，入台账）。
- [ ] `t8-matrix`（spec §2.8 的聚焦运行）。
- [ ] 规模（在 `server/` 下，`go test -p=1 -count=1 -v -timeout=<上限> ./internal/bootstrap -run '^<名字>$'`，证据目录 `<L>/t8-<名字>/`）：`t8-purge-scale`（30m）、`t8-delete-scale`（60m）、`t8-list-scale`（60m）、`t8-fanout-scale`（30m）、`t8-auto-archive-scale`（30m）、`t8-backlog-scale`（30m）、`t8-patch-benchmark`（30m）。
- [ ] 间歇项的隔离重复（spec §2.8；`--repeat-each=5`，WebKit 单独 `--workers=2`）：`t8-repeat-f11`、`t8-repeat-h16-firefox`、`t8-repeat-c10-webkit`、`t8-repeat-h8a`（chromium 与 firefox；H8 测试 A 在 WebKit 里本就跳过，`E/stories/collaboration/h8-intake-close-page.spec.ts:104-107`，不在 WebKit 重复，re-99 m9）、`t8-repeat-f16-firefox`、`t8-repeat-c12-firefox`、`t8-repeat-c7`；撞上外因的写明外因。
- [ ] 失败的：已知签名照规则只重跑一次（M6-M8-05、-07）；别的先查根因，不重跑了事；跨模块的停下报告。

**墙钟估算**（估算，未测；依据：[M6 P8 阶段记录](../../M6-cycles-modules/reviews/P8-final-acceptance-review.md) §4.3 的收据秒数与 P7 的检查点）：

| 运行 | 估算 | 依据 |
|---|---|---|
| `-v` 两路 | 25–35 分钟 | P7 fin3 的 bootstrap 第 0 路 466.5、第 1 路 642.5 秒，加第 0 路的其余包 |
| 矩阵 | 1–2 分钟 | M6 的 `t12-matrix` 37.5 秒；M7 加了约 280 格 |
| 清理、删除 | 1 + 3–5 分钟 | M6 的 35.6 与 109.8 秒；M7 的两个任务与播种 |
| 列表 | 15–30 分钟 | 10k/20k/100k 的种子与十项目的场景（没有先前的总秒数，首跑照记） |
| 三个通知与写入基准 | 15–20 分钟 | P1b：积压排空约 202 秒，其余各数分钟 |
| 隔离重复 | 10–15 分钟 | M6 的四次 20–47 秒，M7 七项 |
| **合计** | **约 1.5 小时（上界约 2 小时）** | 另有检查点 1 的 `final.sh cp1` 约 2 小时，在 T7 |

- [ ] 收据与数字交 T9；`t8.sh` 本身入台账。不提交（T9 写 `SR`）。

### T9 H1–H21 证据表、§13 对照与 M3 §3 逐项表（主控或写手，spec §2.9，R11）

**Files**：`SR` §4。

- [ ] H1–H21 每行（spec §2.9 的表为底）：Go 用例名逐个对 `t8-go-v-cases`；故事对 `cp1-build-e2e.log`（默认套件 chromium）与 `cp1-m7-pages*.json`（三引擎）；规模对 `t8-*`；HEAD。H19 写 T6 的结论与每一列守的规则（`callerGuestAll` 守分诊与删除条目的角色规则；视图两个写的角色规则由 `callerGuestOwn` 守；修改条目由提交者规则挡）；H4 写 T3 的结论。
- [ ] 最终矩阵的运行表（照 M6 §4.3：收据、运行、HEAD、exit、秒、结果）与规模的数（与前次比：清理与 M6/P8、删除与 M6/P8、列表与 P3a、通知与 P1b）、间歇项的结论。
- [ ] 设计 §13 十四条的对照（spec §2.9），第 13、14 条写“closeout”。
- [ ] M3 交接 §3 的逐项表：`HO/M3-closeout.md:53-97` 的每一条一行（条款 → 阶段结果 → 本次的故事与引擎）；“筛选的按钮”的 7 个调用方逐个写去向（M3 收尾 spec 附录 A.4 与今天的 `git grep -n '<FiltersDropdown' -- web/apps/web`）：今天 M7 的四个（`C/components/inbox/filters/menu.tsx:260`、`C/components/views/view-list-header.tsx:125`、项目视图列表的 `mobile-header.tsx:63`、工作区视图的 `header.tsx:140`）逐个对到故事，另三个写随哪一段删了（re-99 o12）；没有故事走到的停下报告主控（补 `E/acceptance/` 的核对或写明理由，R15）。
- [ ] 死成员的读者表（T7）抄进 §4。
- [ ] 文档链接（`t9-doc-links`）；提交 `docs(M7/P8)`。

### T10 文档同步（主控或写手，spec §2.10，R17）

**Files**：`V0`、`PD`、`FC`、`README.md`。

- [ ] spec §2.10 的表逐行改（第 1–32 行，含预检核出的九处 24–32；行号以基线为准，改前再 `grep` 一次）；`PD` 的残句搜“随 M7”与“（M7）”两种写法；`FC` 的 M7/P8 一处写明 T4 的改名与新路径（`FC:251`、`:255` 不改，re-99 m2）；`PD` 里 Plane 的行号对照主目录的只读 `plane/`；T2/T3 若改了行为、与 Plane 不同，登记进 `PD` 的行为差异一节。
- [ ] README 的“M7 的验收运行”写命令与条数（m7-pages 的条数取 `cp1-m7-pages` 的 JSON）。
- [ ] `t10-doc-links`、`t10-keywords`；提交 `docs(M7/P8)`。

### T11 输入交接的最终处理结果（主控或写手，spec §2.11，R12、R13、R18）

**Files**：`HO/` 下八份；`specs/P7-web-favorites-recents.md`（§3 补记 1 追加“M7/P8 更正”一句）。

- [ ] spec §2.11 的表逐条写“处理结果（M7/P8）”：完成的指向证据（`SR` 的节、收据名、提交），转交的写 `HO8/M7-closeout.md` 的锚点（T12 定下编号之后回填锚点，或 T11、T12 合在一个提交）；`status` 不改。
- [ ] 四处缺口（R18）都补；M6-M7-03（R12）、-06、-08、-09（R13）。
- [ ] `t11-doc-links`；提交 `docs(M7/P8)`。

### T12 M8 交接（主控或写手，spec §2.12，R13、R14）

**Files**：新 `HO8/M7-closeout.md`；`HO8/M6-closeout.md`（M6-M8-04、-05、-07、-12、-13、-17、-22 的处理结果）；`HO8/M5-closeout.md`（M5-04 下一句）。

- [ ] 照 spec §2.12 的主题表写 25–30 条：每条 `<a id="M7-M8-xx"></a>`、标题、现状（来源的阶段记录行；T3、T8 的结论与数字照实）、**何时验收**；**每个来源行有它自己的验收**，来源没有验收的（约 40 行，spec §2.12 列出）由本 Task 逐条写出可核的验收，不许只抄观察（re-99 m12 ①）；`RV/P6b-web-workspace-views-review.md:198` 并进 19，`RV/P6a-web-project-views-review.md:201` 在 20（m12 ④）；文件开头一段指向 M6-M8-17 的“对等验收”（`D:288`，m12 ⑤）；T2 ③（与 ① 若转）进 23；T3 若属共用 store，进 17 与 R32 合一。收据 `t12-acceptance-count`（每条下的来源行数与验收行数，两者相等）。
- [ ] M7-M8-03、-04 的原文转交（spec §2.12 末条）：-03 的外层围栏六个反引号、-04 的外层四个反引号（原文里有三个的一层，`HO/M6-closeout.md:176`、`:190`）；照 `HO/M6-closeout.md:128`、`:164`、`:175`、`:191` 的先例加 `<!-- M6-M7-08-BEGIN -->`/`-END -->`、`<!-- M6-M7-09-BEGIN -->`/`-END -->`；嵌入的正文与原文 `HO/M6-closeout.md:124-168`、`:171-193` 逐字比对（`t12-verbatim-08`、`t12-verbatim-09`）；“M7 结束时的事实”“M7 未触发”（re-99 m12 ② ③）。
- [ ] 既有 M8 条目的“处理结果（M7/P8）”（不改原文；M6-M8-12 写 T4 的改名与新路径，re-99 m2）；M5-04 的一句。
- [ ] 回填 T11 里指向本文件的锚点；`t12-doc-links`（锚点逐个解析）；提交 `docs(M7/P8)`。

### T13 给负责人的报告与阶段记录（主控，spec §2.13，R10）

**Files**：`SR` §1–§8。

- [ ] §4 的“给负责人”：CI 三项（数字以各阶段记录与台账核对，加检查点 1 的分支 CI）与可选做法，第 ② 项含调第 1 路分界的做法与它现在给不出余量的依据（re-99 m13 ①）；收官报告的草稿（三件产品取舍、五段的 L! 列表（P4 没有）、告诉负责人的与 Plane 的不同、已做的决定；知悉另加 B3、嵌入的两整包读、本机环境，m13 ② ③ ④）。
- [ ] §1、§2（A1–A16 → Task）、§3（各 Task 的 `Ruling:` 与 L!）、§5（检查点 0、1 与 CI 的表）、§6（时长：新增测试的本机时间与对两路、两片的影响，`D:261`）、§7（交给 closeout 与 M8）、§8（文档）。
- [ ] `t13-doc-links`；提交 `docs(M7/P8)`。主控随后把 CI 的三项以大白话报告负责人（不等负责人的回答，继续 T14）。

### T14 整审、修复轮、终检与集成（主控）

1. **整分支审查**：一次 fresh 只读的 deep-review（`fable`），重点是下面的 Review Focus；原文在台账 `review-whole-branch.md`，结论写进 `SR` §9（R1）。同时跑 `gates.sh t14-gate`（可与审查并行：审查只读）。
2. **修复轮**：Critical/Important 一次修复，各有 RED/GREEN；Minor 记台账、主控裁定改否；之后一次限定复审（`review-limited.md`）。修复改了产品代码时，最终矩阵受影响的行在终检的候选上重跑（spec §2.8 末条）；只改文档或无关测试的行沿用 T8 的原件。
3. **终检**：`sh L/final.sh fin`（七项与八个页面配置；WebKit 单独 `--workers=2`）；本机被注销时同一 HEAD 以新前缀只补跑没到的配置。
4. **推送前的估算**：默认套件不变（594），e2e 两片与检查点 1 的分支 CI 同量级；超过 30 分钟的估算先报告负责人。
5. **最终分支 CI**：推送准确的 HEAD（`git rev-parse`），`wait-run.sh` 核；web 作业被期限取消时只重跑失败的作业一次并写进 `SR` §5、告诉负责人；别的红先查根因。
6. **合并**：`git merge --no-ff codex/m7-p8`（主目录在 main），推送后以 `git ls-remote` 核对；noff 的双父与树记台账。
7. **main CI**：核准确的 main CI（不以分支 CI 代替）。
8. **归档与清理**：`archive.py create` 归档 `.superpowers/sdd/M7-P8-integration-<日期>`、`verify`（unknown 0）；清理 worktree 与本地分支，远端分支核过已含于 main 之后删（`cleanup.log`）。
9. **回填**：`SR` §9 的终检、CI、合并、归档与 spec A16 由 closeout 的 T1 回填（P7 由 P8 的 T1 补记的先例）。

## Review Focus

1. **只改测试的边界（R2）**：T5 有基线 `t5-scale-0`；没改既有断言（只有 `:69` 的基线加强）；两种任务在 DELETE 之后立即断言；规模版的等待记 snooze 与批数而不禁止；五张表的断言、写明每张由哪个任务删；邻域；四个变异都在所测处失败；没有扰动 90 秒等待与单次运行的断言（或已停下报告）。
2. **矩阵的结论（R7、R19）**：五个写在 `callerGuestAll`、`callerGuestOwn` 的回答以日志为证；三个要杀的变异各杀在预期的列（逐格写了失败的列）、对照存活且理由成立；若加了行，守卫、时长与停止线。
3. **T2、T3 的去向（R4、R6）**：结论有探针或单测为据；修了的有 RED/GREEN 与变异，改法没有越出“一次 `useWorkspacesFetch()`”或 M7 的代码；转的写清根因与验收；没有动 `state.store.ts`。
4. **`ReadFailure`（R8）**：纯搬移与改名；旧名 `git grep` 为空；`K:2338` 的名单与 `K:2485` 的样例都跟随、样例没有删；没有转出。
5. **证据表（R3、R5、R11）**：每个 H 指向本次的收据与 HEAD；Go 用例名在 `t8-go-v-cases` 里逐个对过；§13 的对照；M3 §3 的“筛选的按钮”今天的四个调用方都对上故事、另三个写了去向。
6. **文档（R17）**：§2.10 的每一行；没有新的过时事实；链接零断。
7. **交接（R12–R14、R18）**：每个未结条款有处理结果或具名去处；四处缺口；原文转交没丢一层；M8 条目各有来源与何时验收，同类既有条目只补不新开。
8. **默认套件与 CI（R15、R10）**：`e2e/stories/` 没有新文件、条数 594；`.github/` 没动；CI 的报告附了可选做法。
