# M7 / P8：收官证据——最终矩阵、规模重跑、遗留收敛、文档同步与交接（阶段记录）

> 状态：进行中（2026-11-29）：T1–T12 完成，§2–§4 由 T9 写（§5、§6 是写手照收据起的草稿，T13 核定），§1、§4.6、§7、§8 待 T13，§9 待 T14。spec 与 plan 见 [P8 spec](../specs/P8-closeout-evidence.md)、[P8 plan](../plans/P8-closeout-evidence.md)，预检 [re-99](../../../reviews/re-99-M7P8预检.md)（修正后通过，主控的处理在 re-99 §6）。基线 main `a8cb2c80`（P7 的 noff，`a8cb2c80794a63b29475c03e155904c9c3d94c1f`），分支 `codex/m7-p8`。台账 `.superpowers/sdd/P8-closeout-evidence/progress.md`（ignored，随阶段归档），主控裁定 `rulings.md`（F-1–F-24 与末条“另”；spec 的 R1–R22 对应 F-1–F-21 与“另”，F-22–F-24 是实施中的裁定，§3）。本记录随各 Task 填写：T9 写 §2–§4，T13 写 §1、§4.6、§5–§8，T14 写 §9 的审查与修复轮；终检、最终分支 CI、合并、main CI 与归档由 closeout 的 T1 回填（同 P7 由 P8 的 T1 补记的先例）。缩写同 spec；下文的收据都在台账，以标签称。

## 1. 方法与范围

（T13 写。）

## 2. 验收 → Task

| Task | 提交 | 内容 |
|---|---|---|
| T1 | `de64afaf` | spec、plan（经 re-99 修正）；P7 的终检与集成补记（P7 阶段记录 §9、spec A13、plan 与设计 §14、`FC` §3.1、`V0:758`）；`K:2` 的 phase 改为 `M7/P8`；本记录的骨架；收据 `t1-*`（P7 归档核对、默认套件 594 条 195 个文件、死成员基线 1706 行与 P7 终表逐行相同、文档链接） |
| T2 | 无 | M3 §2 三项：② 关（`t2-create-cell`、变异 `t2-mut-refetch-after-create` 杀），① 三处布局的探针都不复现、关、不转 M8，③ 读码确认、转 M8（M7-M8-23） |
| T3 | 无 | “State: State” 的根因是契约（F-22），网页无可修之处；转 M8（M7-M8-26），R32 另成 M7-M8-27 |
| T4 | `3581e1dc` | `PlanningReadFailure` → `ReadFailure`，移到 `C/components/common/read-failure.tsx`；18 个读者文件、`preferences-reread.test.tsx:8` 的注释、`K:2338` 的名单与 `K:2485` 的样例 |
| T5 | `3e5bdcf6` | 删除规模的夹具补上通知、视图、收藏、最近访问与收集箱条目（新 `BS/issue_scale_collaboration_test.go` 300 行，`issue_scale_test.go` 189 → 202），等 `notification.delete_rows` 与 `navigation.delete_rows` |
| T6 | 无 | 矩阵：五个写在 `callerGuestAll` 一列都是 403，不加变体行；三个要杀的变异与一个对照写明每一列守的规则 |
| T7 | `c79a6233` | 死成员、告警与删除核对的收据（没有可删的真死成员、没有代码改动）；F-24：`K` 的 `project-address-route` 删去 18 条没有文件的旧路径与 16 个死样例 |
| 检查点 1 | — | `final.sh cp1` @ `c79a6233` 全部 0；推送，分支 CI 46260573034 第一次全绿（§5） |
| T8 | 无 | 最终矩阵的 19 个运行（§4.1），18 个 exit 0；`t8-repeat-c12-firefox` exit 1 |
| c12ff | `8a932434` | `t8-repeat-c12-firefox` 的根因（M6-M8-13 的机制作用在点击上）；`e2e/stories/issue/review-boundaries.spec.ts` 两处点击先等描述的编辑器（+5 −1，§3） |
| T10 | `2f87b152` | 文档同步：`V0` §3.2、§3.4、§5.2、§5.5、§6.2、§6.3、§6.6、§6.7，`PD`，`FC`，README |
| T11 | `1d881445` | 八份输入交接的最终处理结果（含 R18 的四处缺口、M6-M7-03、-06、-08、-09）；P7 spec 的“M7/P8 更正” |
| T12 | `b9384cb5` | 新 `HO8/M7-closeout.md`（27 条、118 个来源各有验收，两条原文转交）；`HO8/M6-closeout.md` 的 M6-M8-01、-04、-05、-06、-07、-12、-13、-17、-22 与 `HO8/M5-closeout.md` 的 M5-04 的“处理结果（M7/P8）” |
| T9 | 本提交 | 本记录 §2–§4（§5、§6 的草稿） |

| 验收（spec §4） | Task | 状态 |
|---|---|---|
| A1 回填与 phase | T1 | 达成：P7 的记录、spec、plan、设计 §14、`FC:206`、`V0:758` 回填，phase `M7/P8`（`t1-keywords`），骨架；原件核对 `t1-p7-archive-verify`、`t1-merge-tree`、`t1-p7-fin3-counts`、`t1-p7-ci-jobs-r2`、`t1-p7-main-web-a1`、`t1-p7-commits` 都 exit 0；“其余六个配置”照收据改为七个、P7 的提交数改为 29（台账 `progress.md:16`） |
| A2 M3 §2 三项 | T2 | 达成：② 的格与变异（`index.test.ts:154` 超时，restored=yes）；① 三处布局的探针（`t2-probe-palette-profile`、`-workspace-r2`、`-workspace-held`）都不复现，不修（§3）；③ 的结论与 M7-M8-23 的验收 |
| A3 “State: State” | T3 | 达成：探针 `t3-probe-peek-r2`、`t3-probe-browse-r3`、`t3-probe-peek-answered`；根因是契约（`listStates` 对已归档项目不列），不修、不改契约（F-22）；M7-M8-26 与 P7 的 `RecentVisitIssue` 并成一件，R32 另成 M7-M8-27 |
| A4 `ReadFailure` | T4、T10、T12 | 达成：读者前后 18 个文件、18 行导入、19 处 JSX；旧名 `git grep` 为空（`t4-readers-after` exit 0）；`K:2338` 与 `K:2485`（样例改新路径、没有删）；`t4-knip`、`t4-lint`（oxlint 14/14）、`t4-test-web` 0；`HO8/M6-closeout.md` 的 M6-M8-12 与 `FC` 的 M7/P8 一处写明改名（`FC:251`、`:255` 照旧） |
| A5 删除规模 | T5、T8 | 达成：基线 `t5-scale-0` 过；每个任务的每一步 2 批；DELETE 答到之后立即找到两种任务、120 秒的规模版等待；五张表各写明由哪个任务删、被删工作区自己的行、邻域；四个变异各在所测的断言处失败；`t5-scale-1` 与 `t8-delete-scale` 都没有扰动 90 秒的等待与单次运行的断言（§4.1） |
| A6 矩阵 | T6 | 达成：五个写在 `callerGuestAll` 一列都是 403（`t6-matrix-before`，3703 格）；`t6-mut-triage-as-read` 杀 4 格、`t6-mut-delete-intake-as-read` 杀 3 格（都含 `callerGuestAll`），`t6-mut-view-update-as-read` 只杀两行的 `callerGuestOwn`，对照 `t6-ctl-update-intake-as-read` 存活；`TestPermissionMatrix` 墙钟 36.56 秒，没有加行 |
| A7 死成员 | T7 | 达成：`t1-dead-before` 与 `t7-dead-after` 逐字节相同（1706 行，`--rows M7` 115 行），读者表在 §4.5；没有真死成员 |
| A8 告警与删除核对 | T7 | 达成：`t7-oxlint-m7`（M7 全期改动的 696 个文件 oxlint 0，12 个包的上限等于实际）；`t7-tabindex-gone`、`t7-member-ids-gone`、`t7-member-ids-local` 都 exit 0 |
| A9 检查点 1 | T7 之后 | 达成：`final.sh cp1` 七项与八个配置两次都过；分支 CI 46260573034 全绿，第 1 路 bootstrap 80.7% 越过八成的报告线、只报告（§5） |
| A10 最终矩阵 | T8、T9、c12ff | 达成：19 个运行各有收据（§4.1），默认套件 594 条与 T1 相同；唯一的红 `t8-repeat-c12-firefox` 照 M7-M8-20 的“连续两次再查”查明根因、以 `8a932434` 修了故事（§3、§4.1“间歇项”）；逐例表 `t9-go-v-cases` |
| A11 证据表与对照 | T9 | 达成，一处待主控：H1–H21（§4.2）、§13 十四条（§4.3）、M3 §3 逐项表（§4.4）。今天的四个 `FiltersDropdown` 调用方里，项目视图列表页窄屏的 `mobile-header.tsx:63` 没有故事走到它的名字、`aria-expanded` 与 Escape 之后的焦点，照 spec §2.9 交主控定（补 `E/acceptance/` 的核对或写明理由，R15） |
| A12 文档同步 | T10 | 达成：spec §2.10 的 32 行，`t12-doc-links`、`t9-doc-links` 0 断链 |
| A13 输入交接 | T11 | 达成：八份的处理结果与四处缺口；M6-M7-03、-06、-08、-09；P7 spec 的更正；`status` 由 closeout 改 |
| A14 M8 交接 | T12 | 达成：27 条，`t12-acceptance-count`（118 个来源各恰有一个验收）；原文转交的标记、-04 的四个反引号、`t12-verbatim-08`、`t12-verbatim-09`；既有 M8 条目与 M5-04 的补记 |
| A15 报告 | T13 | 待 T13 |
| A16 收尾 | T14、closeout | 待 T14 与 closeout 的 T1 回填 |

## 3. 实施中的裁定

没有负责人的裁定；P8 没有 L!（T2 的 ① 没有就地修，c12ff 只改 M4 的一个回归故事、不动产品代码，照 M6/P7b 与 M7/P5b 改故事的先例）。起草之后与实施中的主控裁定在台账 `rulings.md`：

- **F-18–F-21**（起草之后，spec 的 R19–R22）：矩阵走“不加变体行”的一支，三个要杀的变异与一个对照（经 re-99 I1 把对照改为 `t6-ctl-update-intake-as-read`）；检查点 0 只跑 `gates.sh`；T8 不重跑默认套件与八个配置；T3 约半天、T5 每个任务的每一步至少两批。
- **T1，文字的不符**：P7 台账与 spec §2.1 写“其余六个配置两次都过”，fin3 的收据是七个（八个页面配置去掉 m7-pages），数都与收据相同；P7 阶段记录照收据写“七个”并列名，spec §2.1 改“七个”（台账 `progress.md:16`）。
- **T2 ①：不修、关、不转 M8**——个人设置页的路由没有工作区，“Open a workspace”根本不给（与 Plane 同，`workspace-commands.ts:46`、`:81-82`）；两处工作区布局的命令面板挂在包装层的列表读答到之后；没有可修的缺陷，修了是给走不到的菜单加读。潜在条件只写在结论里（日后若让这条命令在没有路由工作区时出现，菜单要自己读列表）。M7-M8-23 只含 ③。
- **T3：根因是契约（F-22）**——`listStates` 对已归档项目不列（`api/modules/project.yaml:451`、`states.sql:24`，与 Plane 的 `base.py:37`、M3 设计 `:1524` 同），工作项只带 `state_id`；(a) 状态 store 的回落与 (b) 项目 store 都排除（`t3-probe-peek-answered`：回答里有状态时现有的 store 画得出名字）。P8 不改契约；收官报告的产品取舍与 P7 的“最近访问里已归档项目的工作项没有状态”并成一件，附四个做法与验收；R32 与本根因无关，单独交 M8。T3 期间 `t3-probe-browse`、`-r2` 两次以 M6-M8-05 的签名失败，等 ryuk 回收之后 `-r3` 过（记进 M6-M8-05）。
- **T4：8 个读者的行数随 oxfmt 变短**（名字短了 8 个字符，原先超宽折行的 JSX 并回一行，共 −14 行，表达式一字不变），不守 plan 的“读者行数不变”，`make lint-web` 的格式检查要求如此；另见 `K:2338` 迭代组的两项旧残（F-23）。
- **T5 的三条**：新 Go 文件不加版权头（服务端没有任何 `.go` 文件带它）；邻域唯一的收集箱条目是 accepted（未接受的条目会让探针的 PATCH 答 409 `issue.in_triage`，扰动既有的探针）；“工作区自己的行”经 `gone[beta]` 标记（步骤结构体不改）。
- **T6：不加变体行、不提交**——五个写在 `callerGuestAll` 一列都是 403，R19 的 403 一支；三个要杀的变异都被杀、对照照预期存活，每一列守哪条规则见 §4.2 的 H19。
- **T7 → F-23 → F-24**：F-23 原定只删正则里迭代组的两项死路径、样例不动；照做 `keywords.mjs` exit 2（两条死路径同时是 `files.hit` 的样例，`t7-probe-keywords-regex-only`）。展开正则得 321 条路径、18 条没有文件（迭代组 4、别处 14，都是 M4/P10a 与 M6 期的旧名，各有活的继任文件与样例）。主控改为 F-24：18 条死路径连同 16 个死样例全删、`content` 不动（`t7-keywords-paths-after`、`t7-keywords-successors`、`t7-keywords-final` 都 exit 0），提交 `c79a6233`。
- **c12ff：只改故事，产品不改**——`t8-repeat-c12-firefox` 与 P6b `:201` 同一处、连续两次，照 M7-M8-20 的规矩限时查根因（主控派实施者，台账 `progress.md:132-146`）。根因是 M6-M8-13 的机制：描述的编辑器是懒加载的块（Suspense 的 fallback 为空），晚于标题与反应一行约 0.25–0.4 秒挂上、把下面推低约 28 像素；故事的点击恰在按下与抬起之间撞上挂载，按下与抬起落在不同元素上，click 派给共同的祖先，按钮的处理函数没有被调用（不是 `issue.tsx` 的 `react()` 守卫，也不是表情或 Tooltip 的接线）。firefox 的按下到抬起中位 12 毫秒、最大 39（chromium 3.2、5.8）。证据：`c12ff-repro`（firefox 70 条中 69 过，败的是同一文件子工作项的 “Filters”）、`c12ff-repro-chromium`（70 过）、`c12ff-probe-natural-firefox-r2`（40 次丢 2 次，编辑器在按下之后 32、35 毫秒挂上）、`c12ff-probe-natural-chromium`（40 次 0 次）、`c12ff-probe-held`（扣住编辑器的块，旧次序两种引擎 6/6 复现、先等编辑器 6/6 过）。照 M6/P7b（`4fe308ce`）与 M7/P5b 的先例，两处依赖位置的点击之前先等页面自己的信号 `descriptionEditorMounted`；代价是两格各多等编辑器挂载的时间。产品没有承诺编辑器挂上之前版面不动，M6-M8-13 保持 open（验收交 M8）。

## 4. 证据

### 4.1 最终矩阵

#### 运行

主控以台账的 `t8.sh` 串行运行（2026-11-29T12:58:02Z–13:39:53Z，一次一个容器套件、失败也接着跑），每次一个收据（`<label>-receipt.json`、`<label>.log`、运行前后的输入清单），原件都在台账。产品候选是检查点 1 的 HEAD `c79a6233896964edcd7c71aca4498fcf0894bf5e`（代码 Task 都已完成，分支 CI 46260573034 的 head）；19 个收据都记 `c79a6233`、`inputs_unchanged` 为真。七项、build+e2e 与八个页面配置不在 T8 重跑（R21），证据表指向同一 HEAD 上检查点 1 的 `cp1-*`（`final.sh cp1`，12:06:46Z–12:57:50Z）。T8 之后落下的 `8a932434`（c12ff）只改一个 M4 的回归故事，其余都是文档（T10–T12、本提交），产品代码与测试的其余部分自 `c79a6233` 未变；T14 的 `final.sh fin` 再跑全部。

| 收据 | 运行 | HEAD | exit | 秒 | 结果 |
|---|---|---|---|---|---|
| `cp1-gen-check` | `make gen-check` | `c79a6233` | 0 | 4.5 | 生成文件与树相同 |
| `cp1-lint-go` | `make lint-go`（server 与 tools） | `c79a6233` | 0 | 1.6 | 两处都 0 issues |
| `cp1-test-shard0` | `make test-shard SHARD=0 SHARDS=2` | `c79a6233` | 0 | 598.6 | 过；bootstrap 468.8 秒 |
| `cp1-test-shard1` | `make test-shard SHARD=1 SHARDS=2` | `c79a6233` | 0 | 653.0 | 过；bootstrap 647.9 秒（检查点 0 的 634.2 + 13.7，在 +30 之内） |
| `cp1-lint-web` | `make lint-web` | `c79a6233` | 0 | 3.3 | 50 个任务过 |
| `cp1-knip` | `make knip` | `c79a6233` | 0 | 2.5 | 过 |
| `cp1-test-web` | `make test-web` | `c79a6233` | 0 | 0.4 | 16 个任务过（turbo 全缓存，输入与先前一次相同） |
| `cp1-build-e2e` | `make build && make e2e`（默认配置，chromium） | `c79a6233` | 0 | 287.5 | 594 过（4.7 分钟），flaky 0 |
| `cp1-m7-pages`、`-webkit` | `playwright.m7-pages.config.ts`：chromium 与 firefox 一起，WebKit 单独 `--workers=2` | `c79a6233` | 0、0 | 137.6、240.0 | 202 过；WebKit 100 过 1 跳（H8 测试 A，写明的原因） |
| `cp1-m6-pages`、`-webkit` | `playwright.m6-pages.config.ts`，同上 | `c79a6233` | 0、0 | 101.2、161.0 | 90 过；45 过 |
| `cp1-m6-acceptance`、`-webkit` | `playwright.m6-acceptance.config.ts`，同上 | `c79a6233` | 0、0 | 33.3、34.6 | 22 过；11 过 |
| `cp1-m4-list`、`-webkit` | `playwright.m4-list.config.ts`，同上 | `c79a6233` | 0、0 | 64.1、57.1 | 28 过；14 过 |
| `cp1-m4-filters`、`-webkit` | `playwright.m4-filters.config.ts`，同上 | `c79a6233` | 0、0 | 45.4、48.6 | 44 过；22 过 |
| `cp1-m4-detail`、`-webkit` | `playwright.m4-detail.config.ts`，同上 | `c79a6233` | 0、0 | 58.5、78.3 | 88 过；44 过 |
| `cp1-m4-collaboration`、`-webkit` | `playwright.m4-collaboration.config.ts`，同上 | `c79a6233` | 0、0 | 120.7、117.8 | 86 过；43 过 |
| `cp1-m5-content`、`-webkit` | `playwright.m5-content.config.ts`，同上 | `c79a6233` | 0、0 | 99.6、110.0 | 42 过；21 过 |
| `t8-build` | `make build build-s3-fixture` | `c79a6233` | 0 | 1.2 | turbo 全缓存 |
| `t8-default-list` | 默认配置 `--list` | `c79a6233` | 0 | 1.4 | 594 条、195 个文件（与 `t1-default-list` 相同） |
| `t8-repeat-f11` | F11 (page)（默认配置），chromium，`--repeat-each=5` | `c79a6233` | 0 | 47.2 | 15 过（[local]、[s3] 各 5，连同 s3 夹具的自检 5） |
| `t8-repeat-h16-firefox` | H16 (page)（m7-pages），firefox，×5 | `c79a6233` | 0 | 36.9 | 20 过（4 条 × 5，含 `e9c0a7cb` 修过的 D） |
| `t8-repeat-c10-webkit` | C10 的文件 `editor-loading.spec.ts`（m4-detail），WebKit 单独 `--workers=2`，×5 | `c79a6233` | 0 | 101.0 | 55 过（C10 (page) 9 条与 C12 (page) 2 条 × 5） |
| `t8-repeat-h8a` | H8 测试 A（m7-pages），chromium 与 firefox，×5 | `c79a6233` | 0 | 26.9 | 10 过 |
| `t8-repeat-f16-firefox` | F16 (page, peek)（m5-content），firefox，×5 | `c79a6233` | 0 | 33.9 | 10 过（2 条 × 5） |
| `t8-repeat-c12-firefox` | C12 (review)（m4-cleanup），firefox，×5 | `c79a6233` | 1 | 50.6 | 35 条有 33 过、2 条失败（反应一格的 en、zh-CN 各一次；见“间歇项”） |
| `t8-repeat-c7` | C7 (keyboard theme)（默认配置），chromium，×5 | `c79a6233` | 0 | 19.9 | 10 过（C7 5，连同 s3 夹具的自检 5） |
| `t8-go-v-shard0` | `GOFLAGS='-p=1 -v' make test-shard SHARD=0 SHARDS=2` | `c79a6233` | 0 | 879.2 | 过；bootstrap 448.1 秒（364 个顶层测试） |
| `t8-go-v-shard1` | `GOFLAGS='-p=1 -v' make test-shard SHARD=1 SHARDS=2` | `c79a6233` | 0 | 647.7 | 过；bootstrap 642.2 秒（423 个） |
| `t8-matrix` | `go test -p=1 -count=1 -v ./internal/bootstrap`，`-run` 取矩阵、覆盖守卫与 `DecideMany`（spec §2.8） | `c79a6233` | 0 | 57.3 | 18 个顶层、3927 个子例 `--- PASS`，0 FAIL；`TestPermissionMatrix` 3703 格（另 `prepare` 一个子例），与 T6 的 `t6-matrix-before` 相同；包 56.05 秒 |
| `t8-purge-scale` | `NERVE_PURGE_SCALE=1`，`TestPurgeScale` | `c79a6233` | 0 | 39.2 | 过（下面“规模”） |
| `t8-delete-scale` | `NERVE_MEASURE_SCALE=1`，`TestTheDeletionsAtTheScaleTarget`（扩过的） | `c79a6233` | 0 | 101.6 | 过 |
| `t8-list-scale` | `NERVE_LIST_SCALE=1`，`TestIssueListScale` | `c79a6233` | 0 | 172.8 | 过 |
| `t8-fanout-scale` | `NERVE_MEASURE_SCALE=1`，`TestAFanoutToAThousandSubscribers` | `c79a6233` | 0 | 7.1 | 过 |
| `t8-auto-archive-scale` | 同上，`TestTheAutoArchiveRoundWithAndWithoutNotifications` | `c79a6233` | 0 | 20.9 | 过 |
| `t8-backlog-scale` | 同上，`TestRequestsWhileAFanoutBacklogDrains` | `c79a6233` | 0 | 215.2 | 过 |
| `t8-patch-benchmark` | 同上，`TestThePatchBenchmark` | `c79a6233` | 0 | 46.8 | 过 |
| `t9-go-v-cases` | 台账的 `t9-go-v-cases.py`：两份 `-v` 日志合成逐例表 `t8-go-v-cases.tsv` | `8a932434` | 0 | 0.3 | 下面“Go 的全量” |
| `t9-story-counts` | 台账的 `t9-story-counts.py`：`cp1-build-e2e.log` 与两份 m7-pages 的 JSON 按 H 与文件计数 | `8a932434` | 0 | 0.3 | §4.2 的故事一列 |
| `t9-greps` | 四个 `git grep`：`api/` 里的 `put:` 操作（应无）、`api/testdata/issue-order.json` 的读者、今天的 `<FiltersDropdown` 调用方、`e2e/` 里提到 `mobile-header` 的（应无） | `b9384cb5` | 0 | 0.4 | §4.3 的 4、6 条，§4.4 的调用方表 |

冻结的规模 `TestTheFreezeAtTheScaleTarget` M7 没有动、没有跑（R3）。19 个 T8 运行里 18 个 exit 0；17 个起容器的运行都没有撞上 M6-M8-05 的端口签名。

#### Go 的全量

`t9-go-v-cases` 把 `t8-go-v-shard0.log`、`t8-go-v-shard1.log` 合成逐例表（每个顶层测试一行：路、包、源文件、结果、子例的过、败、跳；台账 `t8-go-v-cases.tsv`，日志 `t9-go-v-cases.log` 另列每个包与 bootstrap 每个文件的计数）：

- 顶层 3132 个：PASS 3121、FAIL 0、SKIP 11；子例（各层合计）14790 个：PASS 14789、FAIL 0、SKIP 1。第 0 路顶层 2709 个（PASS 2703、SKIP 6）、子例 8605 个；第 1 路顶层 423 个（PASS 418、SKIP 5）、子例 6185 个。每个顶层测试都在它的包的 `*_test.go` 里找到了 `func`（0 个对不上）。
- bootstrap 包 787 个顶层测试，第 0 路 364、第 1 路 423，与 `tools/go-test-shard.sh` 打印的分法相同。
- SKIP 的 11 个顶层：两个子进程入口与演练（`TestS3RecoveryProcess`、`TestFilesCleanupDrill`）、`TestSearch100KPerformance`，与八个以环境变量打开的规模测试——七个各在自己的收据里跑过（上表），冻结的不跑。SKIP 的 1 个子例是 `TestFlatIssueListOrders/sub_issues_count`（“huge count keys are numeric probes; bounded counts tested separately”，有意的）。
- 两路带 `-p=1 -v`，与检查点的命令不同，只记时长、不套第 1 路的 +30 秒（re-99 m14）。

#### 规模

证据目录在台账 `t8-scale/{purge,deletion,list,fanout,auto-archive,backlog,patch}/`，数取自日志与其中的 JSON。

- **清理**（`t8-purge-scale`，测试 37.50 秒）：`cleanup.purge_deleted` 任务 41，attempt 1，1 次运行、0 snooze，运行 4.99 秒，扫描与删除 660,048 行，788 条语句、没有被预算截断的语句，运行角色 `test_1_server`；旧范围由自己的语句删掉，59 天与活的行不变。夹具已含 M7 的五张表（`BS/purge_scale_fixture_test.go:24-31`）。对照 M6/P8：5.52 秒、660,035 行、778 条语句。
- **删除**（`t8-delete-scale`，测试 99.94 秒；`t5-scale-1` 98.63、`t5-scale-0` 96.43，M6/P8 108.10）：
  - 播种：`seedAtScale` 54.52 秒 + ANALYZE 0.80，规划 4.39 + 0.048，M7 的五类 1.74 + 0.068。
  - 项目一步：`issue.delete_rows`（任务 28）一次运行、attempt 1、0 snooze、6.29 秒（`t5-scale-1` 6.46，M6/P8 8.22）；`planning.delete_rows` 0.19 秒；DELETE 答到到 issue 任务的 `finalized_at` 6.34 秒，离 90 秒的等待 ≥ 83.66 秒（同一量法 `t5-scale-1` 6.41、≥ 83.59）。
  - 工作区一步：五个 `issue.delete_rows` 15.12 / 15.02 × 4 秒（`t5-scale-1` 14.63 / 14.53 × 4，M6/P8 各 18.74），`workspace_drafts` 0.03 秒，五个 `planning.delete_rows` 0.28 × 4、0.18 秒；七个 issue 任务都一次运行、attempt 1、零错误零 snooze（`scaleSingleRun` 照过）；DELETE 答到到最后一个 issue 任务完成 14.98 秒，余量 ≥ 75.02 秒（`t5-scale-1` 14.56、≥ 75.44）。没有扰动既有的 90 秒等待与单次运行的断言。
  - M7 的两种任务（120 秒的窗，等待开始时都已完成，waited 0.0004 / 0.0003 秒）：项目一步的 `notification.delete_rows` 两次运行、snooze 一次、运行 0.242 秒、首跑到完成 1.19 秒，`navigation.delete_rows` 一次运行 0.193 秒；工作区一步五个 `notification.delete_rows` 各两次运行、snooze 一次、0.22–0.50 秒（首跑到完成 0.84–1.07 秒），五个项目范围的 `navigation.delete_rows` 0.22–0.36 秒、工作区范围的一个 0.27 秒，都一次运行。
  - 行：项目一步之后 Web 的五张表（`notifications` 1500、`issue_views` 1200、`user_favorites` 1239、`user_recent_visits` 1203、`intake_issues` 1200）各 2 批、带删除时刻与删除者的行数等于总数、活的 0，另 36 组全活；工作区一步之后被删的 33 组（六个项目 × 5 与 beta 自己的 3 类）各 2 批、全盖章、活的 0，邻域 5 组与 acme 3 组全活（`*-collaboration-final-counts.json`）。
  - 邻域的探针（毫秒，p50 / p95 / 最大）：项目一步基线 GET 1.68 / 4.88 / 5.77、PATCH 3.39 / 6.13 / 7.08，处理期 GET 1.76 / 1.91 / 1.94、PATCH 3.73 / 4.40 / 8.50；工作区一步基线 GET 1.67 / 2.50 / 2.69、PATCH 3.35 / 4.19 / 5.08，处理期 GET 1.51 / 26.12 / 34.65、PATCH 3.21 / 65.96 / 81.32（`t5-scale-1` 处理期 GET 1.49 / 24.64 / 38.88、PATCH 3.06 / 63.34 / 75.90，同量级；不在断言里）。
- **列表**（`t8-list-scale`，测试 171.00 秒；列表 SQL 中位，毫秒，配对的是同一次运行同一规模的项目列表）：20k 的工作区场景对配对的项目列表：默认 0.96、负责人（bob）1.01、关注者（bob）1.01、标签名排序 1.11、末页 1.01；十项目·默认 1.09、十项目·负责人（me）1.43、十项目·关注者（me）1.43、十项目·标签名排序 1.58（71.84 对 45.56）、十项目·末页 1.00。对照 P3a（[阶段记录](P3a-workspace-list-review.md) `:45-58` 的 T7 与 `:100-115` 的最终树）：十项目·标签名排序 T7 1.61、最终树 1.51（负责人 2026-11-20 接受 1.61 倍、交 M8，M7-M8-10），十项目·负责人 1.42、关注者 1.41 / 1.31；都在 M4 的 105.53 毫秒之内（20k 最慢的工作区场景是十项目·标签名排序 71.84）。泳道 10k / 20k / 100k 50.44 / 104.18 / 566.76（P3a 最终树 49.13 / 101.32 / 556.32），拥挤库 51.46 / 105.52 / 594.02，在泳道修复的线（[记录](M4fix-swimlanes-plan-review.md) `:25-27`：10k ≤ 66.7、20k ≤ 128.2）之内。10k 与 100k 的配对比见日志的 `pair` 行（100k 的十项目·标签名排序 1.46、负责人与关注者 1.43）。
- **通知与写入基准**（对照 [P1b 阶段记录](P1b-notification-core-review.md) `:71-105`）：
  - `t8-fanout-scale`（测试 5.09 秒）：1000 个关注者，第一次运行 49.8 毫秒、其中行锁持有 45.5 毫秒（P1b 40–44），第二次运行的持有 38.7 毫秒；持锁期间同一工作项的 PATCH 52.8 毫秒，在分发放开后 40.6 毫秒答 200（P1b 约 40）；River 的重跑没有多写。
  - `t8-auto-archive-scale`（测试 19.22 秒）：一轮 2 万个工作项，不带通知 3.538、3.163 秒，带通知 3.438、3.429 秒，比约 1.03（P1b 批量之后 1.05 两次），每个工作项多约 0.004 毫秒（P1b 约 0.009）。
  - `t8-backlog-scale`（测试 213.52 秒）：2 万个分发 2 万个完成（0 重试、0 错误），从第一次尝试到最后结束 202.5 秒排空（P1b 约 202–203）；2 万条通知、都给 bob；请求（毫秒，p50 / p95 / 最大）：别的项目 空闲 GET 1.99 / 2.63 / 2.93、排空中 2.04 / 2.96 / 3.94，空闲 PATCH 4.06 / 5.85 / 10.90、排空中 4.02 / 5.70 / 6.77；同一项目 空闲 GET 1.71 / 4.48 / 5.62、排空中 1.76 / 2.10 / 2.11，空闲 PATCH 3.51 / 5.26 / 6.72、排空中 3.53 / 4.74 / 5.87（失败的请求即停，都成功）；alice 的评论在答后 169.9 毫秒通知到 bob（它的分发优先级 1、这一轮的 4，排在积压之前；P1b 196 毫秒）。
  - `t8-patch-benchmark`（测试 45.06 秒；只记分支的数，R3）：(i) 每次之前等队列空 p50 / p95 / 最大 8.78 / 9.75 / 10.33 毫秒（每对相隔 2000–2002 毫秒），(ii) 连续 4.66 / 6.35 / 7.84 毫秒；P1b 的分支三次 (i) 的 p95 9.89、9.02、9.48，(ii) 6.29、5.35、6.20，同量级。

#### 间歇项

- **C12 (review) 在 firefox**（`t8-repeat-c12-firefox`，exit 1）：35 条有 2 条失败，反应一格的 en 与 zh-CN 各一次，都在 `e2e/stories/issue/review-boundaries.spec.ts:286` 等 `DELETE /reactions/128077` 10 秒超时；trace 里点击执行完毕、命中按钮（无遮挡），却没有发出 DELETE，页面停在 “👍 6” 按下、按钮有焦点。与 P6b 的那一次（[P6b 阶段记录](P6b-web-workspace-views-review.md) `:201`，`fixi2-m4-cleanup-c12`）同一处，连续两次，没有按已知签名重跑，查根因（§3 的 c12ff）：M6-M8-13 的机制作用在点击上，修在故事（`8a932434`），改后 `c12ff-repeat-after-firefox` 70 过、`c12ff-repeat-after-firefox-20` 140 过、`c12ff-repeat-after-chromium` 21 过、`c12ff-repeat-after-webkit` 21 过、`c12ff-default-file`（默认配置这一个文件）12 过，`c12ff-lint-web`、`c12ff-test-web`、提交后的 `c12ff-lint-web-head` 都 exit 0。改前反应一格合计 4/70 败、子工作项 “Filters” 一格 1/10 败，改后 0/60、0/30。数据进 [M6-M8-13](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-13)，M7-M8-20 的这一行关闭。
- **M6-M8-07（F11 的中止读取）**：`cp1-build-e2e` 与 `cp1-m5-content` 两次都过，`t8-repeat-f11` 两个变体各 5 过；没有再现，该条保持 open。
- **H16 (page) D 在 firefox**（P7 的 fin3 一红，`e9c0a7cb` 修过）：`cp1-m7-pages` 过，`t8-repeat-h16-firefox` 四条各 5 过；没有再现。
- **C10 的 WebKit 预载告警**（P5b `:173`、P6a `:192`）：`cp1-m4-detail-webkit` 过，`t8-repeat-c10-webkit` 55 过，没有 “preloaded … not used”；M7-M8-20 的两行照旧交 M8（做法未定）。
- **H8 测试 A**：在 WebKit 里以写明的原因跳过（`E/stories/collaboration/h8-intake-close-page.spec.ts:104-107`，re-99 m9），`t8-repeat-h8a` 只在 chromium 与 firefox 各 5 过。
- **F16 (page, peek) 在 firefox**（P5b `:178`）：`t8-repeat-f16-firefox` 10 过，没有再现；原因仍未查实，M7-M8-20 照旧。
- **M6-M8-01 的 C7**：`cp1-build-e2e` 过，`t8-repeat-c7` 5 过；没有再现，该条保持 open。
- **M6-M8-05（本机测试容器的端口）**：检查点 0、1 与 T8 都没有撞上；P8 期间只有 T3 的两次探针（台账 `progress.md:41`、`:47`），已记进该条。

### 4.2 H1–H21

接口与数据库的证据是 Go 用例（`BS` 的用例经真的 HTTP 与 Postgres），下表的名字都在 `t8-go-v-cases.tsv` 里逐个对过，都是 PASS；括号里是“顶层 / 子例”的通过数（子例各层合计），只写文件名的是这一 H 的帮手（`t.Run` 的子例与夹具，没有自己的顶层用例，其子例算在所属的用例里）。故事一列：“默认”是 `cp1-build-e2e`（chromium）按标题的代号计（`t9-story-counts`；共享夹具里定义的故事也按标题计），“m7-pages”是 `cp1-m7-pages`（chromium / firefox）与 `cp1-m7-pages-webkit`（WebKit 单独）按文件计，三者本次都通过。HEAD：都在 `c79a6233` 上（Go 的 T8 运行、检查点 1 的页面运行）。

| H | 接口与数据库（`t8-go-v-cases`，本次） | 故事（本次，`cp1-*`） | 另 |
|---|---|---|---|
| H1 | `issue_subscriptions_test.go` 的 `TestSubscribingAndUnsubscribingThroughTheAPI`、`TestWhoMayNotReadAWorkItemIsRefusedItsSubscription`、`TestAnAccessEndedWhileASubscriptionWaitsIsRefused`、`TestASubscriptionWaitingPastTheWriteLockTimeoutIsBusy`、`TestSubscribingAndDeletingTheWorkItemSerialize`、`TestALateSubscriptionIsDeletedWithItsProject`（6 / 4）；`TestEachDetailAnswerSaysWhetherTheCallerSubscribes`（1 / 0）；帮手 `issue_subscription_write_locks_test.go`；矩阵的行 `permission_matrix_subscriptions_test.go`（在 `TestPermissionMatrix` 里） | H1 (API) `h1-subscription` 默认 1；H1 (page) `h1-subscription-page` 默认 2、m7-pages 2 / 2 / 2 | — |
| H2 | `TestChangingANotificationThroughTheApp`（1 / 6）、`TestCollaborationWritesNotifyThroughTheApp`（1 / 5）、`TestWorkItemWritesNotifyThroughTheApp`（1 / 13）与 `TestWorkItemWritesThatNotifyNoOne`（1 / 6，转移一格 `the_transfer_of_its_cycle's` 在其中）、`TestFanoutSendsAWorkItemsNotificationsOnce`、`TestTheAppSendsAWritesNotificationsThroughItsFanoutJob`、`TestTheFanoutJobKeepsTheEventsPositionsWithoutItsHTML`（3 / 0）、`TestAFanoutRetriedOrRepeatedSendsEachNotificationOnce`（1 / 0）、`TestARolledBackWriteLeavesNoFanoutAndNoNotification`（1 / 6）、`TestAFanoutAndTheDeletionOfItsWorkItemOrProject`（1 / 3）、`TestAChangeOfANotificationAndTheDeletionOfItsWorkItem`（1 / 2） | H2–H4 (API) `h2-h4-notifications` 默认 1；H2–H4 (page) `h2-h4-notification-cards-page`、`h2-h4-auto-archive-page` 默认 2、m7-pages 各 1 / 1 / 1 | 三个通知的规模与写入基准（§4.1）都过 |
| H3 | `TestMentionsNotifyThroughTheApp`（1 / 10） | 同 H2 的 (API) | — |
| H4 | `TestTheFanoutDecidesItsReceiversWhenItRuns`（1 / 2）、`TestNotificationsShowWhatTheReaderReadsNow`（1 / 7）、`TestEveryRelationTypeIsAWorkItemField`、`TestNotificationsNameTheOtherEndsTheReaderReads`（2 / 1）、`TestNotificationIssueRefsNameWhatTheReaderSees`、`TestNotificationIssueRefsReadOnceEach`（2 / 0）；批量判定与 `Authorize` 的等价 `TestDecideManyIsAuthorizeOnTheMatrixSeed`、`TestAccessProjectsManyConvertsProjectsAnswer`（2 / 1），与 access/app 的 `TestDecideManyIsAuthorizeForEachAccount`、`TestReadableIsAuthorizeForEachAccount`；另 `TestTheSnapshotNamesItsOwnProjectAndState`、`TestIssueTellsTheNotificationModuleAboutAWorkItem` | 同 H2 | T3：已归档项目的工作项在通知页浮层里画 “State: State” 的根因是契约（`listStates` 对已归档项目不列），网页无可修之处，转 M8（M7-M8-26，§3） |
| H5 | `TestNotificationsListedThroughTheApp`（1 / 9）、`TestTheNotificationAPIThroughTheApp`（1 / 0）、`TestNotificationGuestRuleSQLIsHiddenFrom`（1 / 0） | H5 (API) 与 H5–H7 (API) `h5-h7-notification-inbox` 默认 2；H5 (page) `h5-notification-list-page` 默认 1、m7-pages 1 / 1 / 1 | 已知 R25（既归档又暂缓，收官报告） |
| H6 | `TestMarkingAllReadAndTheUnreadCountsThroughTheApp`（1 / 6）、`TestMarkAllReadPassesOverTheNotificationsAWorkItemsDeletionHolds`、`TestMarkAllReadAndAProjectsDeletionOfItsNotifications`（2 / 0） | H5–H7 (API)（`h5-h7-notification-inbox.spec.ts:72`）；H6 (page) `h6-notification-states-page` 默认 1、m7-pages 1 / 1 / 1 | — |
| H7 | `TestTheNotificationAPIThroughTheApp`（1 / 0） | H5–H7 (API)；H7 (page) `h7-unread-counts-page` 默认 1、m7-pages 1 / 1 / 1 | 已知 R6（聚焦重取，收官报告） |
| H8 | `TestSubmittingToTheIntakeThroughTheApp`、`TestTheDetailsIntakeThroughTheApp`（2 / 7）、`TestAWorkItemInTheIntakeThroughTheApp`（1 / 5）、`TestTheIntakeRowAndTheTriageStateGoTogether`（1 / 0） | H8 (API) `h8-intake-submit` 默认 1；H8 (page) 默认 4：`h8-intake-submit-page` m7-pages 2 / 2 / 2，`h8-intake-close-page` 2 / 2 / 1（WebKit 1 跳：测试 A，`:104-107`） | WebKit 的测试 A 交 M8（M7-M8-20） |
| H9 | `TestListingTheIntakeThroughTheApp`（1 / 7）、`TestCountingTheIntakesThroughTheApp`（1 / 2）、`TestIntakeProjectsConversion`（1 / 0） | H9 (API) `h9-intake-list` 默认 1；H9 (page) `h9-intake-list-page` 默认 4、m7-pages 4 / 4 / 4 | 已知 R8（待处理数不在聚焦时重取） |
| H10 | `TestTriagingThroughTheApp`（1 / 6）；`intake_interleaving_test.go` 的 `TestAnAcceptanceAndTheDefaultStateSerialize`、`TestATriageWaitingForItsProjectsDeletion`、`TestTwoTriagesOfAnIntakeItemSerialize`、`TestTheIntakeToggleAndItsWritesSerialize`（4 / 11） | H10 (API) `h10-intake-triage` 默认 1；H10 (page) 默认 8：`h10-intake-triage-page` 2、`h10-intake-accept-page` 2、`h10-intake-embed-page` 4（同文件另有 H20 (page) 一条），m7-pages 2 / 2 / 2、2 / 2 / 2、5 / 5 / 5 | — |
| H11 | `TestChangingAndDeletingIntakeItemsThroughTheApp`（1 / 8）、`TestIntakeEditsDeletionsAndCountsInterleave`（1 / 5）、`TestIntakeItemAssetsThroughTheApp`（1 / 6）、`TestEachDetailAnswerCarriesItsIntakeRow`（1 / 0） | H11 (API) `h11-intake-assets` 默认 1；H11 (page) 默认 14：`h11-intake-content-page` 4、`h11-intake-links-assignees-page` 2、`h11-intake-attachments-page` 4 与 `h11-intake-images-page` 4（`[local]`、`[s3]`，定义在共享夹具 `fixtures/file-story.ts`），m7-pages 各 4 / 4 / 4、2 / 2 / 2、4 / 4 / 4、4 / 4 / 4 | F16 类的隔离重复 `t8-repeat-f16-firefox` 10 过 |
| H12 | `TestProjectViewsThroughTheApp`（1 / 12）、`TestViewWritesInterleave`（1 / 23，帮手 `navigation_views_interleaving_groups_test.go`）、`TestMatrixViolationsCatchesAViewOfAnotherKind`（1 / 0）；矩阵的行 `permission_matrix_views_test.go` | H12 (API) `h12-project-views` 默认 1；H12 (page) 默认 12：`h12-project-views-list-page` 4、`h12-project-view-page` 3、`h12-project-view-saving-page` 3、`h12-project-view-layouts-page` 2，m7-pages 各 4 / 4 / 4、3 / 3 / 3、3 / 3 / 3、2 / 2 / 2 | — |
| H13 | `TestWorkspaceIssueList`（1 / 24，帮手 `issue_workspace_list_world_test.go`）、`TestListingWorkspaceLabelsListsEachProjects`、`TestWorkspaceLabelsKeepToTheirWorkspace`（2 / 1）；规模 `TestIssueListScale`（`t8-list-scale`） | H13 (API) `h13-workspace-list`、`h13-workspace-labels` 默认 2；H13 (page) 默认 8：`h13-workspace-list-page` 5、`h13-workspace-view-page` 3，m7-pages 5 / 5 / 5、3 / 3 / 3 | `t8-list-scale` 过（§4.1） |
| H14 | `TestWorkspaceViewsThroughTheApp`（1 / 132，含帮手 `navigation_views_round_trip_test.go` 的往返与 `navigation_views_world_test.go`） | H14 (API) `h14-workspace-views` 默认 1；H14 (page) `h14-workspace-views-list-page` 默认 3、m7-pages 3 / 3 / 3 | — |
| H15 | `TestFavoritesOfEveryKindThroughTheApp`（1 / 16）、`TestFavoriteWritesTakeTheirTargetsLocks`（1 / 16）、`TestFavoriteWritesInterleaveWithArchives`（1 / 54）；帮手 `navigation_favorites_{world,folders,sight,follow_projects,interleaving_again,interleaving_folders,interleaving_targets}_test.go` | H15 (API) `h15-favorites` 默认 1；H15 (page) 默认 7：`h15-favorite-stars-page` 4、`h15-favorites-sidebar-page` 3，m7-pages 4 / 4 / 4、3 / 3 / 3 | — |
| H16 | `TestFavoritesFollowTheirTargets`（1 / 10）；`navigation_favorites_deletion_window_test.go`（`TestFavoritesOfEveryKindThroughTheApp` 的 “deletion window” 子例） | H16 (API) `h16-favorite-cascades` 默认 1；H16 (page) `h16-favorite-cascades-page` 默认 4、m7-pages 4 / 4 / 4 | `t8-repeat-h16-firefox` 20 过 |
| H17 | `TestRecentVisitsThroughTheApp`（1 / 17）、`TestRecentVisitsFollowDeletedWorkItems`（1 / 4）、`TestRecentVisitWritesInterleave`（1 / 27）、`TestRecordingARecentVisitTakesItsLocks`（1 / 8）；帮手 `navigation_recent_visits_{cap,sight,world,interleaving_cap,interleaving_trim}_test.go` | H17 (API) `h17-recent-visits` 默认 1；H17 (page) `h17-recent-visits-page` 默认 4、m7-pages 4 / 4 / 4 | 已归档项目的工作项行没有状态（收官报告的产品取舍，与 T3 同根，M7-M8-26） |
| H18 | `TestNewAppNotificationJobCatalog`、`TestDeletingAWorkItemDeletesItsNotificationsInItsTransaction`、`TestAProjectDeletionDeletesItsNotificationsOnceItsWorkItemsAre`（3 / 0）；`TestNewAppNavigationJobCatalog`（1 / 0）；视图与收藏的删除窗口（`navigation_views_deletion_window_test.go` 在 `TestProjectViewsThroughTheApp` 里，`navigation_favorites_deletion_window_test.go` 见 H16，最近访问的在 `TestRecentVisitsThroughTheApp` 的 “deletion window”）；`TestPurgeCatalogCoversTablesAndIncomingKeys`、`TestPurgeCatalogRejectsEachGap`（2 / 3）；删除图的目录式断言 `TestDeletingAWorkItemLeavesNoUndeletedRowUnderIt`、`TestDeletingAProjectLeavesNoUndeletedRowUnderIt`、`TestDeletingAWorkspaceLeavesNoUndeletedRowUnderIt`；收集箱的删除守卫 `TestDeletionWindowCoversEveryIssueOperation`、`TestATriageWaitingForItsProjectsDeletion`；规模 `t8-purge-scale`、`t8-delete-scale` | 没有带编号的页面故事（不为凑编号写）：目录式的删除断言 `E/fixtures/assert/catalog.ts`（含五张 M7 的表）经默认套件的 `p4-archive` 2、`w2-landing` 2、`w3-workspace-settings` 2、`w3-workspace-settings-page` 2 条，清理 `i21-purge` 1 条，都过；页面一侧指向 H16、H17 (page) 里删除之后的断言 | 两个规模都过（§4.1） |
| H19 | `TestPermissionMatrix`（1 / 3704：3703 格与 `prepare`）；覆盖守卫 `TestThePermissionMatrixCoversEveryOperation`、`TestMatrixViolationsCatchesEachGap`、`TestSearchMatrixCoverageGuards`（3 / 2）、`TestEveryColumnCallsAsARegisteredAccount`、`TestEachMatrixTableIsOfOneLevel`、`TestMatrixViolationsCatchesEachColumnGap`（3 / 0）、`TestMatrixViolationsCatchesAnotherCasesWorkItem`、`TestMatrixViolationsCatchesAnotherCasesIdentifier`（2 / 0）、`TestEachPlanningWriteHasAGuestsSeeAllMatrixRow`（1 / 0）；M7 的行在 `permission_matrix_{subscriptions,notifications,intake,intake_items,views,favorites,recent_visits,collaboration,workspace}_test.go`；`t8-matrix` 18 个顶层与 3927 个子例全过、57.3 秒 | 没有带编号的故事：页面一侧是各页面故事里访客与只看自己的格（H8–H17 (page) 的 gus、walt、nia 等），本次都过 | T6 的结论（见下） |
| H20 | 无（网页） | H20 (page) 默认 26：九份 `h20-*-pages`（`favorites-home` 5、`intake` 4、`intake-keys` 3、`intake-late` 3、`notification` 1、`notification-late` 1、`view` 3、`views-palette` 2、`workspace-view` 3）与 `h10-intake-embed-page` 的一条，m7-pages 三种引擎各同数；复制失败在 H12、H14 (page) | m7-pages 三引擎（`cp1-m7-pages` 202、`-webkit` 100 + 1 跳） |
| H21 | 无（静态的门） | 无 | 关键词 82 条规则、3 个例外（`until` 为 `M8/closeout` 1、`M9` 2，没有 M7 的），`old-notification-urls`、`old-intake-urls`、`old-view-urls`、`old-favorite-urls` 无命中（`cp1-lint-web`、`t10-keywords`、`t9-keywords`）；T7 的四个收据（`t7-oxlint-m7`、`t7-tabindex-gone`、`t7-member-ids-gone`、`t7-member-ids-local`）；八个页面配置两次都过（检查点 1） |

**H19 的结论（T6，R19）**：五个写都在工作项表上（`issueColumns`），`callerGuestAll`、`callerGuestOwn`、`callerGuestOthers` 三列的回答以 `t6-matrix-before` 的 18 格为证——updateView 403 / 403 / 404 `navigation.view_not_found`，deleteView 403 / 403 / 404，triageIntakeIssue 403 / 403 / 404 `issue.intake_not_found`，updateIntakeIssue 403 / 200（他自己提交的）/ 404（“a field but its content” 变体 403 / 403 / 404），deleteIntakeIssue 403 / 403 / 404。每一列守的规则：
- `callerGuestAll` 一列以角色规则挡分诊与删除条目：`t6-mut-triage-as-read`（`triage_intake.go:71` 改判读）杀 triageIntakeIssue 一行 4 格（PM、建了它的成员、`callerGuestAll`、`callerGuestOwn`），`t6-mut-delete-intake-as-read`（`delete_intake.go:56`）杀 deleteIntakeIssue 一行 3 格（PM、`callerGuestAll`、`callerGuestOwn`）。
- 视图的两个写在 `callerGuestAll` 一列靠所有者规则挡（这一格名的是 acme 管理员的视图），角色规则由 `callerGuestOwn`（访客自己的视图 “Guest's”，`BS/permission_matrix_seed_views_test.go:38-41`）守：`t6-mut-view-update-as-read`（`navigation/domain/actions.go:63` 的 Update 与 Delete 都改判读）只杀两行的 `callerGuestOwn` 两格，`callerGuestAll` 照旧 403。
- 修改条目的角色规则与读相同（`intake.update` 与 `issue.read` 放行的角色相同），没有可降的级：对照 `t6-ctl-update-intake-as-read` 存活、3703 格全过；访客由提交者规则挡（`intakeEditor` → `refuseNonSubmitter`，`update_intake.go:91`、`:109-111`），只改内容之外的字段由访客的内容规则挡（`:94`）。
- 只看自己的访客对别人的目标在三个收集箱的写上答 404 `issue.intake_not_found`、在视图的两个写上答 404 `navigation.view_not_found`（`callerGuestOthers`），四个变异下都不变。
- 没有加变体行，`TestPermissionMatrix` 不变（3703 格，`t6-matrix-before-json` 的墙钟 36.56 秒），第 1 路没有增量。

### 4.3 设计 §13 的对照

[设计 §13](../M7-design.md#13-完成标准) 的 14 条（`M7-design.md:319-332`）只在收尾首次 main CI 成功后勾选（closeout）；下表把每条对到本次的收据，或写明属后续的哪一步。

| # | §13 的一条 | 本次的收据 | 勾选 |
|---|---|---|---|
| 1 | `:319` H1–H21 每条有与失败路径相区分的接口、数据库与页面证据 | §4.2 的表（`t8-go-v-shard0`、`-shard1` 与 `t9-go-v-cases`，`t8-matrix`，七个规模，`cp1-build-e2e`，`cp1-m7-pages`、`-webkit`，`t9-story-counts`）；H18、H19、H21 的页面一侧照 spec §2.9 写明 | closeout |
| 2 | `:320` 通知的触发、收件人、复核、类型、快照与另一端；状态、列表、未读与全部已读 | §4.2 的 H2–H7 行；三个通知的规模与写入基准（§4.1） | closeout |
| 3 | `:321` 收集箱的提交、迁移规则、接受、动态、删除；条目作为工作项的读写边界 | §4.2 的 H8–H11 行；收集箱条目由 `issue.delete_rows` 删（`t8-delete-scale`、T5 的变异 `t5-mut-issue-steps-no-intake`） | closeout |
| 4 | `:322` 视图与工作区跨项目列表走同一列表引擎，Go 与前端同 fixture；规模测试通过 | H12–H14 行；`api/testdata/issue-order.json` 的四个读者（`t9-greps`）：Go 的 `TestIssueOrderSamples`（issue/domain，1 / 13）、`TestFlatIssueListOrders`（issue/adapter/postgres，1 / 35，跳 1 个有意的子例）、`TestIssueListAllOrders`（bootstrap，1 / 115）在 `t8-go-v-cases` 里过，网页的 `C/lib/issue-order.test.ts` 在 `make test-web`（`cp1-test-web`）；`t8-list-scale` 过 | closeout |
| 5 | `:323` 收藏的校验、文件夹、连带；最近访问的记录、上限、排序、过滤 | H15–H17 行 | closeout |
| 6 | `:324` 权限矩阵与开关、访客与只看自己、私有项目、撤权；没有 Plane 的默认 PUT 与不鉴权的新建 | `t8-matrix`（3703 格与覆盖守卫）、§4.2 的 H19 与 T6 的结论；契约里没有 `put:` 操作（`t9-greps`），合同之外的方法答 404 problem（`TestUnknownAPIRequestsStillAnswerProblem404`，`t8-go-v-cases`）；每个操作都有矩阵的行（`TestThePermissionMatrixCoversEveryOperation`） | closeout |
| 7 | `:325` 删除图延伸、事件与清理任务、60 天有界清理，`TestPurgeScale` 与删除规模测试在 M7 代码上重跑 | H18 行；`t8-purge-scale`（夹具含 M7 的五张表）、`t8-delete-scale`（T5 扩过：M7 的五类数据与两种任务） | closeout |
| 8 | `:326` 前端只调 `/api/v0`，类型来自 OpenAPI，stores 按会话分代，旧 service、类型、地址删除并有关键词规则守着 | 关键词 `old-notification-urls`、`old-intake-urls`、`old-view-urls`、`old-favorite-urls` 连同其余规则无命中（`cp1-lint-web`、`t10-keywords`、`t9-keywords`）；H20 (page) 的故事核对页面只问 nerve 的接口；“类型来自 OpenAPI”“按会话分代”本段没有专门的收据，照 P4–P7 各段的记录 | closeout |
| 9 | `:327` 交接中的键盘、弹窗、下拉框、地址、复制逐项在浏览器核对；本领域死成员与改到文件的告警为零，清一类规则 | §4.4 的逐项表（一处待主控，见下）；死成员 `t1-dead-before`、`t7-dead-after`（§4.5，没有真死成员）；`t7-oxlint-m7`（M7 全期改动的文件 oxlint 0，上限等于实际）；清一类是 P4 的 `no-empty-pattern`（`HO/M1-closeout.md` 的 oxlint 一条） | closeout |
| 10 | `:328` `copy-hook` 的 M7 例外删除，`getTabIndex`、`projectMemberIds` 全套删除；差异清单与前端改动清单同步 | `K` 的 3 个例外里没有 M7 的（`copy-hook` 的 4 个 `M7/closeout` 例外已删，P5a 1、P6a 1、P6b 2）；`t7-tabindex-gone`、`t7-member-ids-gone`、`t7-member-ids-local`；`PD`、`FC`（T10 `2f87b152`），`t9-doc-links` 0 断链 | closeout |
| 11 | `:329` 所有输入交接 closed；M8 收到 M7-closeout，M5-04/M6-M7-08、M6-M7-09 原文未丢 | 八份输入交接的处理结果（T11 `1d881445`，`status: closed` 由收尾改）；`HO8/M7-closeout.md` 27 条（T12 `b9384cb5`，`t12-acceptance-count`），M7-M8-03、-04 逐字（`t12-verbatim-08`、`t12-verbatim-09`） | closeout |
| 12 | `:330` 最终本地七项、deep-review 与修复复审、精确分支 / main CI 通过；历史失败诚实保留 | 检查点 1（`final.sh cp1`）与分支 CI 46260573034（§5）；`t8-repeat-c12-firefox` 的 exit 1 与根因照实留着（§4.1）；最终候选、整分支审查与 CI 在 T14 | T14、closeout |
| 13 | `:331` 全阶段与收尾 noff 合入，完成标记第二次 noff 后 main 全绿，总体 §9.4 标完成 | — | closeout |
| 14 | `:332` 原始证据完整归档并核验，分支与 worktree 正常清理、未知文件为零 | — | T14、closeout |

### 4.4 M3 交接 §3 的逐项表

[M3 交接](../handoffs/M3-closeout.md) §3（今天 `:56-102`，行号在 T11 之后；下表故事的行号也是今天的，与各段处理结果写时的行号可能不同）的关闭条件是“M7 的评审写明上面每一项的浏览器核对”（`:100`）。下表每个条款一行：条款与行号、各段的处理结果、本次通过的故事与引擎。“三引擎”指检查点 1（`c79a6233`）的 `cp1-m7-pages`（chromium、firefox）与 `cp1-m7-pages-webkit`（WebKit 单独），同一批 (page) 故事也在默认套件 `cp1-build-e2e`（chromium）里过；条数取自 `t9-story-counts`。

| 条款 | 各段的处理结果 | 本次的故事与引擎 | 结论 |
|---|---|---|---|
| 弹窗（`:58`）与弹窗的名字（`:59`） | P4 自定义暂缓弹窗（`:60`）；P5a 四个分诊弹窗（`:61`）；P5b 新建弹窗（`:62`）；P6a 项目视图的新建、编辑与删除（`:63`）；P6b 工作区视图沿用 P6a 的弹窗（`:64`） | H20 (page) `h20-notification-pages` 1、`h20-intake-pages` 4、`h20-intake-keys-pages` 3、`h20-view-pages` 3（Tab 一圈 `:309-319`、图标选择器的 Escape `:320-330`）、`h20-workspace-view-pages` 3（`:299` 的一条）；H8 (page) `h8-intake-close-page` 2（WebKit 跑测试 B，测试 A 以写明的原因跳过）与 `h8-intake-submit-page` 2；H12 (page) `h12-project-views-list-page` 4（Add view 的弹窗 `:209` 的一条，删除的确认 `:309` 的一条、`:341-343`）；H14 (page) `h14-workspace-views-list-page` 3（`:129` 的一条）；三引擎都过 | 关闭 |
| 正的 `tabIndex`（`:65`） | P5b 收集箱的表单离开 `getTabIndex`（`:66`）；P6a 视图表单离开、删去 `getTabIndex` 全套（`:67`） | H8 (page) `h8-intake-close-page.spec.ts:228-248` 的 Tab 次序（测试 B，三引擎，WebKit 以 Option+Tab）；H20 (page) `h20-view-pages.spec.ts:309-319`；`t7-tabindex-gone` | 关闭 |
| 嵌套的按钮和看不到的轮廓（`:68`） | P4 通知的两个菜单与页头链接（`:69`）；P6a `views/quick-actions.tsx`（`:70`）；P6b 工作区视图的菜单（`:71`）；P7 收藏区与手柄（`:72`） | H20 (page) `h20-notification-pages`、`h20-view-pages.spec.ts:300-307`、`h20-workspace-view-pages.spec.ts:299` 的一条、`h20-favorites-home-pages` 的 A；三引擎都过 | 关闭 |
| 每一行的控件以那一行为名（`:73`） | P6a 视图一行（`:74`）；P6b 工作区视图列表页（`:75`）；P7 收藏的行、文件夹与星（`:76`） | H12 (page) `h12-project-views-list-page.spec.ts:55` 的一条（三种角色的行菜单）；H14 (page) `h14-workspace-views-list-page.spec.ts:48` 的一条；H15 (page) `h15-favorite-stars-page` 4、`h15-favorites-sidebar-page` 3；H20 (page)；三引擎都过 | 关闭 |
| 下拉框（`:77`，三件） | 收集箱两个负责人下拉框：P5a 单测（`:78`）、P5b 页面（`:79`）；右键菜单：P6a（`:80`）、P6b（`:81`）；焦点轮廓是否被 `overflow-hidden` 裁掉：P5b、P6a、P6b 都交 M8 | 负责人：H11 (page) `h11-intake-links-assignees-page.spec.ts:167`、H8 (page) `h8-intake-close-page.spec.ts:156`（测试 B）；右键：H12 (page) `h12-project-views-list-page.spec.ts:94-100`、H14 (page) `h14-workspace-views-list-page.spec.ts:48` 的一条；三引擎都过 | 前两件关闭；焦点轮廓转 M8（[M7-M8-15](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-15)） |
| 筛选的按钮（`:82`，“M7 的 7 个调用方”） | P4 不涉及（`:83`）；P5a 收集箱（`:84`）；P6a 项目视图的两个（`:85`）；P6b 工作区视图页的 Display（`:86`）；P8 的去向（`:102`） | 见下面的调用方表 | 三个对到故事、三个随旧层删去；窄屏的一个**待主控**（下） |
| 字段的提示、弹窗里的列表、列表里的控件（`:87`：`:88` 字段的提示、`:89` 查重的列表、`:90` AM/PM） | P4 暂缓弹窗的两条规则与时段（`:91`）；P5a 查重（`:92`）；P6a 视图的表单（`:93`）；P6b 工作区视图的表单（`:94`）；P7 收藏夹的新建（`:95`） | H20 (page) `h20-notification-pages`（必填的提示与描述、时段的选项）；H10 (page) `h10-intake-triage-page` 2 与 H20 (page) 的查重；H12 (page) `h12-project-views-list-page.spec.ts:251-263`；H14 (page) `h14-workspace-views-list-page.spec.ts:129` 的一条；H15 (page) `h15-favorites-sidebar-page`（空白、超长与 409 在字段下）与 H20 (page) 的 A；三引擎都过 | 关闭 |
| 收集箱新建的标题的长度提示（`:96`） | P5b 照 M4 的 `title-input.tsx` 改写（`:97`） | H8 (page) `h8-intake-submit-page.spec.ts:84`，三引擎 | 关闭 |
| 收集箱新建的弹窗自己的 Escape 监听（`:98`） | P5b 删去两个文档级的 Escape（`:99`，变异 `t2-mut-document-escape-r2` 14 格失败） | H8 (page) `h8-intake-close-page.spec.ts:156` 的嵌套 Escape（测试 B，三引擎） | 关闭 |

**“筛选的按钮”的调用方**（[M3 收尾 spec](../../M3-workspace-project/specs/closeout.md) 附录 A.4 的 M7 七个，与今天的 `git grep -n '<FiltersDropdown' -- web/apps/web`，`t9-greps`）：

| A.4 的调用方 | 今天 | 本次的故事与引擎 |
|---|---|---|
| `core/components/inbox/inbox-filter/root.tsx`（`menuButton`） | 随 P5a 的 `2ac1928c` 删去，继任 `C/components/inbox/filters/menu.tsx:260`（默认的按钮） | H20 (page) `h20-intake-keys-pages.spec.ts:103-131`：名字 “Filters”、`aria-expanded`、Escape 之后焦点回到它；H9 (page) `h9-intake-list-page` 4 条每次打开都断言 `aria-expanded` 与浮层在按钮旁；三引擎都过 |
| `core/components/views/view-list-header.tsx`（默认） | 照旧，`:125` | H12 (page) `h12-project-views-list-page.spec.ts:179-194`：名字、`aria-expanded` 由假到真、Escape 之后回到假且按钮有焦点；三引擎都过 |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx`（`menuButton`） | 照旧，`:63`（项目视图列表页的窄屏页头） | **没有故事走到**：列表页的故事都在 1280 宽（窄屏页头在 DOM 里但隐藏），窄屏的故事只走视图页（`h12-project-view-page.spec.ts:131`、`h20-view-pages.spec.ts:344`）；单测 `views/(list)/choices.test.tsx` 渲染了它，没有断言这个按钮。照 spec §2.9 交主控定：补一条 `E/acceptance/` 的核对（窄屏的列表页：名字 “Filters”、`aria-expanded`、Escape 之后焦点回到它），或写明理由（例如它传 `menuButton`，按钮本就是弹层的按钮，M3 收尾的改动没有动它，A.4 的表） |
| `app/(all)/[workspaceSlug]/(projects)/workspace-views/header.tsx`（默认） | M4/P10a 的 `5f05a715` 删去它的筛选；文件随 P6b 的 `6a5aae94` 删去，继任工作区视图页的 `app/(all)/[workspaceSlug]/(projects)/workspace-views/(detail)/[globalViewId]/header.tsx:140`（Display，默认的按钮） | H20 (page) `h20-workspace-view-pages.spec.ts:299`（名字 “Display”、`aria-expanded`、Escape 之后焦点回到它）与 `:368-379`（800 宽时同样可达）；三引擎都过 |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(detail)/[viewId]/header.tsx`（默认） | M4/P10a 的 `5f05a715` 删去这一处 `FiltersDropdown`；今天视图页的 Display 经 M4 共用的 `HeaderFilters`（`C/components/issues/filters.tsx:63`） | （旁证）H12 (page) `h12-project-view-page.spec.ts:81-88`：Display 的名字、`aria-expanded`、Escape 之后焦点回到它；三引擎都过 |
| `core/components/views/form.tsx`（默认） | P6a 的 `5a58db86` 删去（视图的弹窗只管名字、说明与图标） | — |
| `core/components/workspace/views/form.tsx`（默认） | 随 P6b 的 `b97e8915` 删去（工作区视图改用 P6a 的弹窗） | — |

今天 M7 的四个调用方里三个对到三引擎的故事；`mobile-header.tsx:63` 一个在 T9 停下报告主控（spec §2.9、R15），这一处有结论之后本节以这张表关闭（[M3 交接](../handoffs/M3-closeout.md) §3 的“处理结果（M7/P8）”同此）。

### 4.5 死成员的读者表

T1 在基线 `a8cb2c80` 跑 `t1-dead-before`，T7 在代码 Task 之后（`3e5bdcf6`）跑 `t7-dead-after`（之前先 `t7-typegen`）：两份 TSV 各 1706 行（prop 422、member 1280、export 4），整份 `diff` 逐字节相同，也与 P7 的终表 `dead-p7-final.tsv` 相同——T2–T6 没有新行、也没有消失的行（T4 的搬移不涉及死成员；T5、T6 只动 Go 或不动代码）。`--rows M7` 115 行（member 91、prop 24），读者如下（`git grep` 逐个核过，收据 `t7-readers-product`、`t7-readers-filter-members-r2`）：

| 行 | 数 | 读者 | 去留 |
|---|---|---|---|
| 测试文件（40 个 `*.test.*`） | 100 | 测试自己：`expectTypeOf` 的形状、`it.each` 表的行类型经解构读、`vi.mock` 的 props 形状、路由 props 的 `params`、`IntersectionObserver` 替身的 `observe`/`unobserve`/`disconnect` 等，工具看不到这种读 | 留（误报） |
| 测试替身（6 个 `fake-*.tsx`：两个 `fake-list-page`、`fake-intake-page`、`fake-view-pages`、`fake-favorites-sidebar`、`workspace/views/fake-view-page`） | 6 | 同上；`git grep` 核过它们只被测试或别的替身导入 | 留（误报） |
| `C/components/views/applied-filters/root.tsx:28` 的 `key`、`i18n_title` | 2 | `FILTERS` 是 `as const` 的表，`:28` 是 `satisfies` 的匿名类型；成员经数组读：`:40` 的 `FILTERS.filter(({ key }) …)`、`:49` 的 `applied.map(({ key, i18n_title }) …)`、`:51`、`:54`、`:56`、`:63` | 留（误报） |
| `web/packages/types/src/view-props.ts:147-150` `TSpreadsheetColumn` 的 `issue`、`onClose`、`onChange`、`disabled` | 4 | 类型的用者 `spreadsheet-columns.tsx:69`（值类型）、`issue-column.tsx:35` 取出 `Column`，`:53-57` 在 JSX 里写这四个 props（写，不是读；每个列组件经自己的 Props 读）；作为它的成员没有读者 | 不删：M4 的共用类型，交 M8（[M4 → M8 交接](../../M8-open-release/handoffs/M4-closeout.md) `:103-105`，re-99 m6） |
| `view-props.ts:82-84` `IIssueFilterOptions` 的 `mentions`、`created_by`、`labels` | 3 | 类型的用者 7 个文件（`sub-issues/filters.tsx`、`title-actions.tsx`、`issue-layouts/utils.tsx`、`base-issues-utils.ts`、`sub_issues_filter.store.ts`、`@nerve/constants` 的 `issue/common.ts` 与 `issue/filter.ts`），都经 `keyof` 或下标读；这三个成员没有点读（`t7-readers-filter-members-r2` exit 0；`t7-readers-filter-members` exit 1 是正则自己的错——命中 `"common.labels"` 一类的 i18n 键——作废，日志留着） | 不删：同上，交 M8 |

没有可删的真死成员，T7 没有 refactor 提交，也不另跑终表（`t7-dead-after` 即终表）。宽正则在 P5a 的 `IntakeFilters` 上命中 5 处（`inbox/filters/applied.tsx:108`、`menu.tsx:225`、`:232`、`store/issue/intake/filters.ts:81`、`:172`），不是 `IIssueFilterOptions`。

### 4.6 给负责人

（T13 写：CI 三项与可选做法；收官报告的草稿。）

## 5. 门禁、检查点与 CI

（写手照收据起的草稿，T13 核定。）

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，R20：不推送、不跑页面配置） | `de64afaf` | 七项全 0：`cp0-gen-check` 7.8 秒、`cp0-lint-go` 7.2、`cp0-test-shard0` 598.4（bootstrap 468.0）、`cp0-test-shard1` 638.9（bootstrap 634.2，P8 第 1 路的停查基线，+30 = 664.2）、`cp0-lint-web` 7.9、`cp0-knip` 3.1、`cp0-test-web` 0.4（turbo 全缓存）、`cp0-build-e2e` 283.9（594 过）；八个页面配置的底沿用 P7 的 fin3 与 fin3r（树相同，`t1-merge-tree`） | — |
| 检查点 1（`final.sh cp1`） | `c79a6233` | 七项与八个配置全 0（§4.1 的表）：bootstrap 第 0 路 468.8、第 1 路 647.9（+13.7），build+e2e 594；m7-pages 202 / WebKit 100 过 1 跳，其余七个配置两次都过，没有重试与 flaky | 推送 `c79a6233`（`git ls-remote` 核过），分支 CI 46260573034 attempt 1 全绿：web 742 秒（Lint 57 / Unit 651）；server (0) 1089（Test 905 / bootstrap 617.0）；server (1) 1028（Test 999 / bootstrap 968.5 = 1200 秒的 80.7%，越过八成的报告线、只报告：P8 的 Go 改动只有默认跳过的规模测试、矩阵没加行，同一份 Go 在 P7 的 main CI 是 760.1，判为 runner 慢约 1.27 倍，server (0) 的 bootstrap 533.3 → 617.0 同向）；e2e (1) 1121（E2E 1002）、e2e (2) 823（E2E 739） |
| c12ff 的门禁 | `c79a6233` 加工作树的改动；提交后 `8a932434` | `c12ff-lint-web` 0（关键词 82 条、50 个任务）、`c12ff-test-web` 0（16 个任务全缓存：只改了 e2e 的故事）、`c12ff-lint-web-head` 0（提交后的 HEAD） | 未推送；`8a932434` 之后的最终分支 CI 在 T14 |

## 6. 时长

（写手照收据起的草稿，T13 核定。）

- **删除规模**（T5 扩的夹具）：`t5-scale-0`（基线，不改的测试）测试 96.43 秒，`t5-scale-1` 98.63，`t8-delete-scale` 99.94；M7 的播种 1.74 秒加 ANALYZE 0.07，两种任务各在 1.2 秒之内完成；默认跳过（`t5-default-skip`），对两路与两片没有影响。
- **矩阵**：T6 没有加行，`TestPermissionMatrix` 3703 格不变（`t6-matrix-before-json` 的墙钟 36.56 秒）；`t8-matrix` 的聚焦运行 57.3 秒（`t6-matrix-before` 44.0 秒，同一命令，只记）。
- **第 1 路**：本机检查点 0 → 1 的 bootstrap 634.2 → 647.9 秒（+13.7，在 +30 之内）；`-p=1 -v` 的两路 448.1 / 642.2 秒只记时长。CI 上第 1 路 968.5 秒（80.7%）是 runner，见 §5。
- **e2e**：默认套件不加故事，594 条（`t1-default-list`、`t8-default-list`），本机 build+e2e 283.9 / 287.5 秒；c12ff 让 C12 (review) 的两格各多等描述编辑器挂载的时间（约 0.25–0.4 秒），都在 m4-cleanup 配置与默认套件的 `review-boundaries.spec.ts` 里（`c12ff-default-file` 12 条 34.7 秒）。
- **web 单测**：P8 只在 T4 改了 21 个文件的导入与名字，`t4-test-web` 97.2 秒；检查点的 `make test-web` 都取 turbo 的缓存。

## 7. 交给 closeout 与 M8

（T13 写。）

## 8. 文档

（T13 写。）

## 9. 审查与集成

（T14 写整分支审查、修复轮与限定复审；终检、最终分支 CI、合并、main CI 与归档由 closeout 的 T1 回填。）
