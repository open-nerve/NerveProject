# M7 / P8：收官证据——最终矩阵、规模重跑、遗留收敛、文档同步与交接（阶段记录）

> 状态：已完成（2026-11-30）：最终候选 `586a25b1` 的分支 CI 46290506827 attempt 1 全绿，以 `--no-ff` 合入 main 为 `7b57d581`；合入后的 main CI 46294025580 两个 attempt 都没过（web 作业的 20 分钟期限、H17 (page)），负责人 2026-11-30 定了两项之后由修复分支 `codex/m7-p8-cifix` 处理，noff `d7f0a840`，main CI 46406483846 attempt 1 五个作业全绿；两份归档 `M7-P8-integration-20261130`、`M7-P8-cifix-20261130` 与清理见 §9.7（这些由 closeout 的 T1 回填）。T1–T13 完成（另有实施中的 c12ff `8a932434`、F-25 `62c07ad2`、F-27 `82f0ca2a`、h13ci `3acb8e31` 与 F-28 `96aa9dad` 的提交），§1–§8 已写（T9 写 §2–§4，T13 写 §1、§4.6、§5–§8 并核定 §5、§6）；T14 的整分支审查与修复轮、限定复审（都是修正后可合并）、终检 `fin` 与最终分支 CI 之前的两次 CI 失败写在 §9.1–§9.5，合入之后的 main CI 与修复分支在 §9.6。spec 与 plan 见 [P8 spec](../specs/P8-closeout-evidence.md)、[P8 plan](../plans/P8-closeout-evidence.md)，预检 [re-99](../../../reviews/re-99-M7P8预检.md)（修正后通过，主控的处理在 re-99 §6）。基线 main `a8cb2c80`（P7 的 noff，`a8cb2c80794a63b29475c03e155904c9c3d94c1f`），分支 `codex/m7-p8`。台账 `.superpowers/sdd/P8-closeout-evidence/progress.md`（ignored，随阶段归档），主控裁定 `rulings.md`（F-1–F-28 与末条“另”；spec 的 R1–R22 对应 F-1–F-21 与“另”，F-22–F-28 是实施中的裁定，F-26 作废 F-24，§3）。本记录随各 Task 填写：T9 写 §2–§4，T13 写 §1、§4.6、§5–§8，T14 写 §9 的审查、修复轮、限定复审与终检；最终分支 CI、合并、main CI 与归档由 closeout 的 T1 回填（同 P7 由 P8 的 T1 补记的先例；已回填，§9.7）。缩写同 spec；下文的收据都在台账，以标签称。

## 1. 方法与范围

- **范围**（spec §1）：P8 是 M7 最后一个编号阶段（`D:312`）。回填 P7 的终检与集成、`K:2` 的 phase 改 `M7/P8`、总体 §9.4 的 M7 一行改“进行中”（T1，R17）；M3 交接 §2 其余三项的结论（T2，R4）；已归档项目的工作项在通知页浮层里的 “State: State” 限时查根因（T3，R6）；`PlanningReadFailure` 改名 `ReadFailure`、移到 `C/components/common/`（T4，R8）；删除规模的夹具补上 M7 的五类数据并等两个删除任务（T5，R2、R22，只改测试）；权限矩阵的“访客看得到全部”先核（T6，R7、R19）；死成员、告警与两个删除核对的收据（T7，R9），连同 `K` 里已删文件的路径（F-23 → F-24，F-24 删后由 F-26 撤回）；检查点 1；最终矩阵（T8，R3、R5）与 H1–H21 的证据表、设计 §13 的对照、M3 交接 §3 的逐项表（T9，R11），其中窄屏筛选按钮的核对（F-25）；文档同步（T10，R17）；八份输入交接的最终处理结果（T11，R12、R13、R18）；`HO8/M7-closeout.md`（T12，R13、R14）；给负责人的报告与本记录（T13，R10）；整审、修复轮、终检与集成（T14）。不改 `api/`、`deploy/`、`.github/`、迁移与服务端的产品代码；没有负责人的裁定。
- **不做**（spec §1）：新的接口、表、迁移、依赖与权限事实来源；CI 的期限、路数、作业结构与缓存（R10，只报告并附可选做法，§4.6 A）；默认套件（`E/stories/`）的故事（R15，594 条不变，`t1-default-list`、`t8-default-list`、`f25-default-list`）；M3 交接 §2 ③ 的修（转 M8，M7-M8-23）；状态 store 的改动（R32 单独转 M8，M7-M8-27）；再清一类告警（R9）；三件产品取舍的改动（§4.6 B）；设计 §13 的勾选、八份输入交接的 `status: closed`、总体 §9.4 的“已完成”与设计抬头（closeout，`D:313`）。
- **做法**：只读调研（台账 `research/scope.md` 369 行、`questions.md` 124 行：19 项工作、八份输入交接都 open、14 项要 P8 定、117 条阶段记录的条目）→ 主控裁定 F-1–F-17 与“另”→ 起草者写 spec（R1–R22）、14 个 Task 的 plan 与实施者简报 → 预检 re-99（修正后通过：严重 0、重要 3、次要 15、观察 12，主控全部采纳；起草之后的 F-18–F-21）。T2–T7 由实施者逐个做、主控逐个收（台账每个 Task 之后的“T<n> 收”一行）；T8 由主控以台账的 `t8.sh` 串行运行（一次一个容器套件、失败也接着跑）；T8 唯一的红由实施者限时查根因（c12ff）；T9–T12 由写手起草（台账 `drafts/`、`drafts12/`，起草时的基线 sha 核过原件未变），主控核后落地；F-25 由实施者做；T13 由写手写。每条命令经 `run-check.py` 留收据（命令、起始、秒数、exit、结束时的 HEAD、运行前后的输入是否相同），变异经 `mutate.py`（还原后核 sha256，`restored=yes`；动构建的变异在命令里 `make build`，之后核构建的 sha256 回到原样，如 F-25 的 `f25-dist-sha-before`、`-after`）。检查点 0 在 T1 之后只跑 `gates.sh`（R20：基线树与 P7 终检的树相同，页面配置的底沿用 fin3、fin3r）；检查点 1 在代码 Task 之后（`final.sh cp1`：七项与八个页面配置，chromium 与 firefox 一起、WebKit 单独 `--workers=2`），推送并核分支 CI。停下与上报四处：T3 的根因是契约（Step 3c，F-22）；T7 照 F-23 原样做不到（`keywords.mjs` exit 2，改为 F-24；整分支审查之后 F-26 撤回 F-24，§3）；T8 的 `t8-repeat-c12-firefox` 与 P6b 的同一处连续两次红，照 M7-M8-20 的规矩查根因而不重跑（c12ff）；T9 查到项目视图列表页窄屏的筛选按钮没有故事走到（F-25）。
- **规模**（至 `62c07ad2`，T13 之前）：10 个提交（T1 `de64afaf`；T4 `3581e1dc`；T5 `3e5bdcf6`；F-24 `c79a6233`（修复轮以 `34bcc534` 撤回，F-26）；c12ff `8a932434`；T10 `2f87b152`；T11 `1d881445`；T12 `b9384cb5`；T9 `45db4a6d`；F-25 `62c07ad2`；T2、T3、T6、T7 的核对与 T8 没有提交），49 个文件 +2120 −171（`git diff --shortstat a8cb2c80..62c07ad2`）；新增 7、修改 41、改名 1（`C/components/planning/read-failure.tsx` → `common/read-failure.tsx`，git 按 69% 的相似认作改名）。其中网页的产品代码 19 个文件 +41 −55（T4 的搬移与 18 个读者的导入与名字），网页单测 1 个 +1 −1（`preferences-reread.test.tsx:8` 的注释），Go 测试 2 个 +314 −1（T5），e2e 3 个 +78 −3（c12ff 的故事、F-25 的核对与 m6-acceptance 配置的头注释），`K` +3 −19（T1 的 phase +1 −1、T4 +2 −2、F-24 +1 −17；F-24 撤回之后 `K` 对基线是 +3 −3），文档 23 个 +1683 −92。

## 2. 验收 → Task

| Task | 提交 | 内容 |
|---|---|---|
| T1 | `de64afaf` | spec、plan（经 re-99 修正）；P7 的终检与集成补记（P7 阶段记录 §9、spec A13、plan 与设计 §14、`FC` §3.1、`V0:758`）；`K:2` 的 phase 改为 `M7/P8`；本记录的骨架；收据 `t1-*`（P7 归档核对、默认套件 594 条 195 个文件、死成员基线 1706 行与 P7 终表逐行相同、文档链接） |
| T2 | 无 | M3 §2 三项：② 关（`t2-create-cell`、变异 `t2-mut-refetch-after-create` 杀），① 三处布局的探针都不复现、关、不转 M8，③ 读码确认、转 M8（M7-M8-23） |
| T3 | 无 | “State: State” 的根因是契约（F-22），网页无可修之处；转 M8（M7-M8-26），R32 另成 M7-M8-27 |
| T4 | `3581e1dc` | `PlanningReadFailure` → `ReadFailure`，移到 `C/components/common/read-failure.tsx`；18 个读者文件、`preferences-reread.test.tsx:8` 的注释、`K:2338` 的名单与 `K:2485` 的样例 |
| T5 | `3e5bdcf6` | 删除规模的夹具补上通知、视图、收藏、最近访问与收集箱条目（新 `BS/issue_scale_collaboration_test.go` 300 行，`issue_scale_test.go` 189 → 202），等 `notification.delete_rows` 与 `navigation.delete_rows` |
| T6 | 无 | 矩阵：五个写在 `callerGuestAll` 一列都是 403，不加变体行；三个要杀的变异与一个对照写明每一列守的规则 |
| T7 | `c79a6233` | 死成员、告警与删除核对的收据（没有可删的真死成员、没有代码改动）；F-24：`K` 的 `project-address-route` 删去 18 条没有文件的旧路径与 16 个样例——它们是防复活的守卫，修复轮以 `34bcc534` 撤回（F-26，§3） |
| 检查点 1 | — | `final.sh cp1` @ `c79a6233` 全部 0；推送，分支 CI 46260573034 第一次全绿（§5） |
| T8 | 无 | 最终矩阵的 19 个运行（§4.1），18 个 exit 0；`t8-repeat-c12-firefox` exit 1 |
| c12ff | `8a932434` | `t8-repeat-c12-firefox` 的根因（M6-M8-13 的机制作用在点击上）；`e2e/stories/issue/review-boundaries.spec.ts` 两处点击先等描述的编辑器（+5 −1，§3） |
| T10 | `2f87b152` | 文档同步：`V0` §3.2、§3.4、§5.2、§5.5、§6.2、§6.3、§6.6、§6.7，`PD`，`FC`，README |
| T11 | `1d881445` | 八份输入交接的最终处理结果（含 R18 的四处缺口、M6-M7-03、-06、-08、-09）；P7 spec 的“M7/P8 更正” |
| T12 | `b9384cb5` | 新 `HO8/M7-closeout.md`（27 条、118 个来源各有验收，两条原文转交）；`HO8/M6-closeout.md` 的 M6-M8-01、-04、-05、-06、-07、-12、-13、-17、-22 与 `HO8/M5-closeout.md` 的 M5-04 的“处理结果（M7/P8）” |
| T9 | `45db4a6d` | 本记录 §2–§4（§5、§6 的草稿） |
| F-25 | `62c07ad2` | 项目视图列表页窄屏的筛选按钮补一格 `E/acceptance/` 的核对（新 `e2e/acceptance/h12-narrow-view-filters.spec.ts` 71 行，m6-acceptance 配置的头注释），产品不改（§3） |
| T13 | `1a8ed948` | 本记录 §1、§4.6、§5–§8，§2–§4 里 F-25 关闭的各处；`HO/M3-closeout.md` §3 的 P8 结果；README 与 `HO8/M6-closeout.md` 的 M6-M8-17 里 m6-acceptance 的条数（§8） |
| T14 修复轮 | `34bcc534`、`7cf8c028`、`82f0ca2a` | 整分支审查（修正后可合并：重要 1、次要 14、观察 16）的修复：I1 撤回 F-24（F-26，`34bcc534`）；m1–m14 与采纳的观察（`7cf8c028`，§9.2）；写手另查出 T4 拿掉的两项守卫，主控放回（F-27，`82f0ca2a`，§3） |
| h13ci | `3acb8e31` | 分支 CI 46276683145 attempt 2 的 e2e (1) 在 H13 (page) 一百行故事失败的根因（一百条刚建成的行第一次绘制是一个长任务，慢 runner 上越过 5 秒）；`e2e/stories/collaboration/h13-workspace-list-page.spec.ts` 只给“第一百行”一个断言 15 秒并在注释写量到的数（+5 −1，§3、§9.5） |
| T14 限定复审之后 | `96aa9dad`、`586a25b1` | 限定复审（修正后可合并：次要 6、观察 5）的修复：F-28 的四个守卫样例（`96aa9dad`，只动 `K`）；文档提交 `586a25b1`（最终候选；标题 “docs(M7/P8): 限定复审的修复（n1–n6）、c12ff 与 h13ci 的记录、web 作业第二次被期限取消、§9 的复审与终检”）写 n1–n6、F-28 的 `V0` §6.7、h13ci 与 c12ff 的记录、§9.3–§9.5 |

| 验收（spec §4） | Task | 状态 |
|---|---|---|
| A1 回填与 phase | T1 | 达成：P7 的记录、spec、plan、设计 §14、`FC:206`、`V0:758` 回填，phase `M7/P8`（`t1-keywords`），骨架；原件核对 `t1-p7-archive-verify`、`t1-merge-tree`、`t1-p7-fin3-counts`、`t1-p7-ci-jobs-r2`、`t1-p7-main-web-a1`、`t1-p7-commits` 都 exit 0；“其余六个配置”照收据改为七个、P7 的提交数改为 29（台账 `progress.md:16`） |
| A2 M3 §2 三项 | T2 | 达成：② 的格与变异（`index.test.ts:154` 超时，restored=yes）；① 三处布局的探针（`t2-probe-palette-profile`、`-workspace-r2`、`-workspace-held`）都不复现，不修（§3）；③ 的结论与 M7-M8-23 的验收 |
| A3 “State: State” | T3 | 达成：探针 `t3-probe-peek-r2`、`t3-probe-browse-r3`、`t3-probe-peek-answered`；根因是契约（`listStates` 对已归档项目不列），不修、不改契约（F-22）；M7-M8-26 与 P7 的 `RecentVisitIssue` 并成一件，R32 另成 M7-M8-27 |
| A4 `ReadFailure` | T4、T10、T12 | 达成：读者前后 18 个文件、18 行导入、19 处 JSX；旧名 `git grep` 为空（`t4-readers-after` exit 0）；`K:2338` 与 `K:2485`（样例改新路径、没有删）；`t4-knip`、`t4-lint`（oxlint 14/14）、`t4-test-web` 0；`HO8/M6-closeout.md` 的 M6-M8-12 与 `FC` 的 M7/P8 一处写明改名（`FC:251`、`:255` 照旧） |
| A5 删除规模 | T5、T8 | 达成：基线 `t5-scale-0` 过；每个任务的每一步 2 批；DELETE 答到之后立即找到两种任务、120 秒的规模版等待；五张表各写明由哪个任务删、被删工作区自己的行、邻域；三个变异在所测的断言处失败，`t5-mut-neighbour-counted` 改的是测试自己（把邻域算进被删的集合），败在被删一支的“活的 0”（`BS/issue_scale_collaboration_test.go:167-168`），证的是邻域的行活着——邻域一支（`:171-172`）没有产品侧的变异打到（整分支审查 o1）；`t5-scale-1` 与 `t8-delete-scale` 都没有扰动 90 秒的等待与单次运行的断言（§4.1） |
| A6 矩阵 | T6 | 达成：五个写在 `callerGuestAll` 一列都是 403（`t6-matrix-before`，3703 格）；`t6-mut-triage-as-read` 杀 4 格、`t6-mut-delete-intake-as-read` 杀 3 格（都含 `callerGuestAll`），`t6-mut-view-update-as-read` 只杀两行的 `callerGuestOwn`，对照 `t6-ctl-update-intake-as-read` 存活；`TestPermissionMatrix` 墙钟 36.56 秒，没有加行 |
| A7 死成员 | T7 | 达成：`t1-dead-before` 与 `t7-dead-after` 逐字节相同（1706 行，`--rows M7` 115 行），读者表在 §4.5；没有真死成员 |
| A8 告警与删除核对 | T7 | 达成：`t7-oxlint-m7`（HEAD `3e5bdcf6`：M7 全期改动的 696 个文件 oxlint 0，12 个包的上限等于实际；其后改到的 `.ts`/`.tsx` 只有三个 e2e 文件——c12ff 的 `review-boundaries.spec.ts`、F-25 的 `h12-narrow-view-filters.spec.ts` 与 m6-acceptance 配置——各有提交后的 lint 收据 `c12ff-lint-web-head`、`f25-e2e-lint-head` exit 0（e2e 的 oxlint 上限 0），M7 全期在 HEAD 是 699 个）；`t7-tabindex-gone`、`t7-member-ids-gone`、`t7-member-ids-local` 都 exit 0 |
| A9 检查点 1 | T7 之后 | 达成：`final.sh cp1` 七项与八个配置两次都过；分支 CI 46260573034 全绿，第 1 路 bootstrap 80.7% 越过八成的报告线、只报告（§5） |
| A10 最终矩阵 | T8、T9、c12ff | 达成：19 个运行各有收据（§4.1），默认套件 594 条与 T1 相同；唯一的红 `t8-repeat-c12-firefox` 照 M7-M8-20 的“连续两次再查”查明根因、以 `8a932434` 修了故事（§3、§4.1“间歇项”）；逐例表 `t9-go-v-cases` |
| A11 证据表与对照 | T9、F-25、T13 | 达成：H1–H21（§4.2）、§13 十四条（§4.3）、M3 §3 逐项表（§4.4）。今天的四个 `FiltersDropdown` 调用方都有了三引擎的浏览器核对：三个是 (page) 故事；项目视图列表页窄屏的 `mobile-header.tsx:63`，T9 照 spec §2.9 停下报告，主控裁定 F-25 补一格 `E/acceptance/` 的核对（`62c07ad2`，R15）：`e2e/acceptance/h12-narrow-view-filters.spec.ts` 的名字 `:36-37`、`aria-expanded` `:49`、`:58`、`:66`（Enter 在 `:51`，开着由 `openPanel` 的 `:41` 断言）、Escape 之后的焦点 `:59`、`:67`，`f25-check`、`f25-check-webkit` 都 exit 0 |
| A12 文档同步 | T10 | 达成：spec §2.10 的 32 行，`t12-doc-links`、`t9-doc-links` 0 断链 |
| A13 输入交接 | T11 | 达成：八份的处理结果与四处缺口；M6-M7-03、-06、-08、-09；P7 spec 的更正；`status` 由 closeout 改（已改，收尾 T2） |
| A14 M8 交接 | T12 | 达成：27 条，`t12-acceptance-count`（118 个来源各恰有一个验收）；原文转交的标记、-04 的四个反引号、`t12-verbatim-08`、`t12-verbatim-09`；既有 M8 条目与 M5-04 的补记 |
| A15 报告 | T13 | 达成：§4.6 的 A（CI 三项，各附可选做法与代价；数以各阶段记录、台账与 GitHub 的作业接口核过）与 B（收官报告的草稿：三件产品取舍、L! 列表、告诉负责人的与 Plane 的不同、已做的决定、知悉）；主控随后把 A 与 B.1 的第 3 件（F-22，契约的情形）以大白话报告负责人，不等回答，继续 T14；2026-11-29 在同一会话里说了 A 的三项与可选做法、web 作业第二次被期限取消与 B.1 的三件（§4.6） |
| A16 收尾 | T14、closeout | 达成。T14 的部分已写进 §9：整分支审查与修复轮（§9.1、§9.2）、限定复审（§9.3）、终检 `fin` @ `82f0ca2a` 全部 0（§9.4）、最终分支 CI 之前的两次 CI 失败与根因（§9.5）；最终分支 CI 46290506827 全绿、noff `7b57d581`、main CI 46294025580 的两次未过与负责人 2026-11-30 的两项决定、修复分支的 noff `d7f0a840` 与 main CI 46406483846 全绿（§9.6），两份归档的再核与清理（§9.7），由 closeout 的 T1 回填（`t1-p8-ci-jobs`、`t1-p8-ci-logs-r2`、`t1-merge-tree`、`t1-cifix-gates`、`t1-p8-archive-verify`、`t1-cifix-archive-verify`） |

## 3. 实施中的裁定

没有负责人的裁定。P8 没有 L!——照 spec §3 的定义（动到别的 M 已合进 main 的共用代码）只算产品代码：T2 的 ① 没有就地修，T3 没有修，T4 是纯搬移与改名。测试一侧改到别的 M 的既有文件有四个，照 P6b（改 P6a 的回归格记作局部 L!，[记录](P6b-web-workspace-views-review.md) `:105`）与 P7（L! 含共用的测试与故事，[记录](P7-web-favorites-recents-review.md) `:56`）的口径列出（§4.6 B.2；`git diff --name-status a8cb2c80..HEAD` 里测试一侧改到既有文件的五个，除去 M7 自己的一个）。实施中裁定的两处：c12ff 改 M4 的回归故事 `e2e/stories/issue/review-boundaries.spec.ts`（只加等待、断言不变，照 M6/P7b 与 M7/P5b 改故事的先例）；F-25 在 M6 的 m6-acceptance 配置下加一格 `E/acceptance/` 的核对、改它的头注释（`e2e/playwright.m6-acceptance.config.ts`，M6/P8 建）。spec 定的两处：T5 扩 M4/P1 建的 `BS/issue_scale_test.go`（R2，+14 −1：加 M7 的播种、等待与核对，`:75` 的在途任务基线加两种 kind，既有断言不改）；T4 改 M6/P6b 的 `preferences-reread.test.tsx:8` 的一处注释（旧名）。h13ci 改的 `e2e/stories/collaboration/h13-workspace-list-page.spec.ts` 是 M7 自己的故事（P6b `717feaff` 建），不算；F-25 的 `e2e/acceptance/h12-narrow-view-filters.spec.ts` 与 T5 的 `BS/issue_scale_collaboration_test.go` 是新文件。起草之后与实施中的主控裁定在台账 `rulings.md`：

- **F-18–F-21**（起草之后，spec 的 R19–R22）：矩阵走“不加变体行”的一支，三个要杀的变异与一个对照（经 re-99 I1 把对照改为 `t6-ctl-update-intake-as-read`）；检查点 0 只跑 `gates.sh`；T8 不重跑默认套件与八个配置；T3 约半天、T5 每个任务的每一步至少两批。
- **T1，文字的不符**：P7 台账与 spec §2.1 写“其余六个配置两次都过”，fin3 的收据是七个（八个页面配置去掉 m7-pages），数都与收据相同；P7 阶段记录照收据写“七个”并列名，spec §2.1 改“七个”（台账 `progress.md:16`）。
- **T2 ①：不修、关、不转 M8**——个人设置页的路由没有工作区，“Open a workspace”根本不给（与 Plane 同，`workspace-commands.ts:46`、`:81-82`）；两处工作区布局的命令面板挂在包装层的列表读答到之后；没有可修的缺陷，修了是给走不到的菜单加读。潜在条件只写在结论里（日后若让这条命令在没有路由工作区时出现，菜单要自己读列表）。M7-M8-23 只含 ③。
- **T3：根因是契约（F-22）**——`listStates` 对已归档项目不列（`api/modules/project.yaml:451`、`states.sql:24`，与 Plane 的 `base.py:37`、M3 设计 `:1524` 同），工作项只带 `state_id`；(a) 状态 store 的回落与 (b) 项目 store 都排除（`t3-probe-peek-answered`：回答里有状态时现有的 store 画得出名字）。P8 不改契约；收官报告的产品取舍与 P7 的“最近访问里已归档项目的工作项没有状态”并成一件，附四个做法与验收；R32 与本根因无关，单独交 M8。T3 期间 `t3-probe-browse`、`-r2` 两次以 M6-M8-05 的签名失败，等 ryuk 回收之后 `-r3` 过（记进 M6-M8-05）。
- **T4：8 个读者的行数随 oxfmt 变短**（名字短了 8 个字符，原先超宽折行的 JSX 并回一行，共 −14 行，表达式一字不变），不守 plan 的“读者行数不变”，`make lint-web` 的格式检查要求如此；另见 `K:2338` 迭代组的两项已删路径（F-23；后知是防复活的守卫，F-26）。
- **T5 的三条**：新 Go 文件不加版权头（服务端没有任何 `.go` 文件带它）；邻域唯一的收集箱条目是 accepted（未接受的条目会让探针的 PATCH 答 409 `issue.in_triage`，扰动既有的探针）；“工作区自己的行”经 `gone[beta]` 标记（步骤结构体不改）。
- **T6：不加变体行、不提交**——五个写在 `callerGuestAll` 一列都是 403，R19 的 403 一支；三个要杀的变异都被杀、对照照预期存活，每一列守哪条规则见 §4.2 的 H19。
- **T7 → F-23 → F-24 → F-26**：F-23 原定只删正则里迭代组的两项死路径、样例不动；照做 `keywords.mjs` exit 2（两条死路径同时是 `files.hit` 的样例，`t7-probe-keywords-regex-only`）。展开正则得 321 条路径、18 条没有文件（迭代组 4、别处 14，都是 M4/P10a 与 M6 期的旧名，各有活的继任文件与样例）。主控改为 F-24：18 条死路径连同 16 个死样例全删、`content` 不动（`t7-keywords-paths-after`、`t7-keywords-successors`、`t7-keywords-final` 都 exit 0），提交 `c79a6233`。**F-26（整分支审查 I1）撤回 F-24**：这 18 条是有意留的防复活守卫，不是死项——规则自己的 `why` 写着“M4/P12 扩至原22列表路径（已删除路径仍阻止复活）”（`K:2336`），另有三处写明的规定（[M4 P12 spec](../../M4-issue-core/specs/P12-web-list-pages.md) `:116`、[M4 → M3 交接](../../M4-issue-core/handoffs/M3-closeout.md) `:247`、[M6 P6b 模块列表记录](../../M6-cycles-modules/reviews/P6b-module-list-review.md) `:35`）；F-23、F-24 只看了“文件在不在”，没有先读规则的用意与来历，删后 `why` 成了假话，改前的状态本来就过 `keywords.mjs`。修复轮 `git revert c79a6233` 为 `34bcc534`（18 条路径与 16 个样例恢复，T4 在 `3581e1dc` 加的 `common/read-failure` 一项与样例不受影响；`fr-keywords` exit 0：82 条规则、3 个例外、无命中）。`K` 对基线的改动只剩 T1 的 phase 与 T4 的名单、样例（F-27 之后名单对基线只多 `common/` 一项，F-28 另加四个守卫的样例，见下两条）。
- **F-27：T4 拿掉的两项守卫放回**（修复轮写手查出、主控核过）——T4 照 spec §2.4 把 `K:2338` 迭代组的 `cycles/read\-failure`（M6/P5a `b6a0b7df` 建、P6a `3f46edea` 移到 `planning/` 时有意留下）与规划组的 `planning/read\-failure`（T4 自己挪走的旧位置）从正则拿掉；两者都是规则 why 所说“已删除路径仍阻止复活”的守卫，与 F-26 同理。修复轮放回两项（`82f0ca2a`，`K` +1 −1，连同本记录与 spec 各一句），`common/read\-failure` 一项与 `K:2485` 的样例保留；当时不加样例（理由是迭代组两项 date 路径同样没有样例），限定复审的 n3 指出没有样例正是 T4 能悄悄拿掉它们的原因，由 F-28 补上（下一条）。node 实测三条路径都匹配，`fr2-keywords`、`fr2-format` exit 0。
- **F-28：四项守卫各补一个样例，`V0` §6.7 补三种任务**（限定复审的 n3、n6，主控 2026-11-30）——n3：`project-address-route` 名单里 20 条没有文件的守卫，16 条有 `samples.files.hit` 的样例，没有的四条是迭代组的 `cycles/read-failure`、`cycles/applied-filters/date`、`cycles/dropdowns/filters/date` 与规划组的 `planning/read-failure`；样例正是 F-23 被 `keywords.mjs` 拦下、T4 却没有任何门禁响的差别（[M4 P12 spec](../../M4-issue-core/specs/P12-web-list-pages.md) `:116` 要已删路径有样本以防复活）。取做法 A：四条各补一个 hit 样例（`96aa9dad`，`K` +4；三条迭代组的照正则的次序放在已有的守卫样例 `cycles/distribution-stats.tsx` 之前，`planning/read-failure.tsx` 放回它在基线的位置、紧挨继任的 `common/read-failure.tsx`；四个文件当时都是 `.tsx`、今天都不存在）。自此 `common/read-failure` 的样例在 `K:2489`，本记录别处的 `K:2485` 是 T4 至 `82f0ca2a` 的行号。收据（台账 `progress.md:222`）：`wrap-guard-samples`（台账的 `wrap-guard-samples.mjs` 照 `t7-keywords-paths.mjs` 展开正则：323 条路径都命中，20 条没有文件、20 条都有样例；hit 283 → 287 全命中、无重复，miss 182 条都不命中）、`wrap-keywords`、`wrap-format`、`wrap-lint-web` 都 exit 0。它在终检 `fin` 之后提交，只影响关键词一步（§9.4）。n6：`V0` §6.7（`:531-532`）的任务表漏列代码里有的 `asset.delete_scope`、`asset.cleanup`（M5/P2）与 `planning.freeze_cycles`（M6/P4），先核代码（`asset/adapter/river/inserter.go:15`、`workers.go:15`、`jobs.go:12-16`，`asset/app/deletion_events.go` 在项目、工作区删除时入队；`planning/adapter/river/freeze_cycles.go:14`、`planning/module_jobs.go:18`）再照表的写法补上；`:532` 的“未完成上传文件……仍由所属后续阶段接入”核过已过时（`asset.cleanup` 把 7 天前建而没有绑定的资产软删，`asset/app/cleanup_rows.go:93`，M5 设计 §10），照实改为只剩接口与 Webhook 日志的清理（台账 `:223`）。这是 M7 之前的漂移，P8 就地补、不交 M8（同 T10 补 `instance/` 的做法）。F-28 不改 spec 的正文：spec §2.10 第 10 行只管 M7 的任务种类，F-27 那一条也没有写样例。
- **c12ff：只改故事，产品不改**——`t8-repeat-c12-firefox` 与 P6b `:201` 同一处、连续两次，照 M7-M8-20 的规矩限时查根因（主控派实施者，台账 `progress.md:132-146`）。根因是 M6-M8-13 的机制：描述的编辑器是懒加载的块（Suspense 的 fallback 为空），晚于标题与反应一行约 0.25–0.4 秒挂上、把下面推低约 28 像素；故事的点击恰在按下与抬起之间撞上挂载，按下与抬起落在不同元素上，click 派给共同的祖先，按钮的处理函数没有被调用（不是 `issue.tsx` 的 `react()` 守卫，也不是表情或 Tooltip 的接线）。firefox 的按下到抬起中位 12 毫秒、最大 39（chromium 3.2、5.8）。证据：`c12ff-repro`（firefox 70 条中 69 过，败的是同一文件子工作项的 “Filters”）、`c12ff-repro-chromium`（70 过）、`c12ff-probe-natural-firefox-r2`（40 次丢 2 次，编辑器在按下之后 32、35 毫秒挂上）、`c12ff-probe-natural-chromium`（40 次 0 次）、`c12ff-probe-held`（扣住编辑器的块，旧次序两种引擎 6/6 复现、先等编辑器 6/6 过）。照 M6/P7b（`4fe308ce`）与 M7/P5b 的先例，两处依赖位置的点击之前先等页面自己的信号 `descriptionEditorMounted`；代价是两格各多等编辑器挂载的时间。产品没有承诺编辑器挂上之前版面不动，M6-M8-13 保持 open（验收交 M8）。
- **h13ci：只给一个断言有依据的期限，产品不改**——分支 CI 46276683145（`1a8ed948`）attempt 2 的 e2e (1) 里，H13 (page) 的一百行故事（`E/stories/collaboration/h13-workspace-list-page.spec.ts:314`，bob 的 All work items）在“第一百行”的 `toHaveCount(100)` 5 秒内收到 0（当时 `:338`）；这个故事 P6b 起没改、之前从没失败，不是已知的间歇，照规矩查根因而不重跑了事（主控派实施者，限时约半天，台账 `progress.md:201`、`:203-220`）。CI 的 trace：列表的回答在 197.2–197.5 秒都到了（16 毫秒），录屏到 201.5 秒一直是整表的骨架，`toHaveCount` 的轮询在页面的主线程里求值、196.98 秒之后一次也没有回来——主线程被一个长任务占住，不是数据没到。根因：故事开页前几秒才建好 101 个工作项，`isIssueNew`（建成不到 30 秒，`IL/utils.tsx:42`，Plane 原样）让 `spreadsheet/issue-row.tsx:96`（与 `list/block-root.tsx:127`）的行整行绘制，一百行连同每格的下拉在一次提交里画完；骨架与表格在同一次提交里交换，页面在回答与第一百行之间没有可等的信号。CPU 降速的探针（台账 `h13ci-probe/`，`h13ci-probe-new-noprof`、`-aged-noprof`、`-new`）：回答 → 第一百行 1× 0.47 秒、4× 2.0、6× 3.1、8× 4.3 秒（goto 结束 → 第一百行 0.8、3.2、4.9、6.8 秒）；同一个世界等工作项过了 30 秒再开页，先画占位，约快 10 倍；长任务里最大的一项是 Headless UI 2.2.10 的 `MainTreeProvider`——每个 Popover 挂载时 `querySelectorAll` 整份文档，合计 O(行²)，约占 22–24%——其次是 react-i18next 的 `useTranslation` 每次挂载克隆 i18n 实例（6× 时约 225 毫秒），其余是 React 的协调与提交。原样故事在 8× 降速下 3/3 以 CI 的形状失败（`h13ci-story-red-8x`），6× 贴线（`h13ci-story-red-6x` 三次都过，其中第三次降速的 sidecar 崩溃、那次没有降速）。裁定：产品照设计——整行先画是 Plane 的规则、M4 的共用布局，热点在第三方库，改它们是共用布局的取舍或依赖改动，都不在 P8；只给这一个断言 15 秒（8× 的 6.8 秒约两倍）并在注释写量到的数，不加 sleep（`3acb8e31`，+5 −1，断言今天在 `:342`）。之后 `h13ci-story-green-8x` 3/3、`h13ci-story-green-6x` 5/5、`h13ci-story-chromium`（默认配置）、`h13ci-m7pages` 与 `h13ci-m7pages-webkit` 都过，默认套件仍 594（`h13ci-default-list`），`h13ci-e2e-lint` 与提交后的 `h13ci-e2e-lint-head` exit 0；变异 `h13ci-mut-limit-99`（列表只取 99 行，`make build` 在跑内）在 `:342` 15 秒后照败、构建的 sha256 复原（`h13ci-dist-sha-before`、`-after`）——显式的期限没有让断言失去作用。代价：这一个断言最坏多等 10 秒。根因与数并进 [M5-M8-06](../../M8-open-release/handoffs/M5-closeout.md#M5-M8-06) 的“处理结果（M7/P8）”：产品的冻结（6× 时回答之后 3.1 秒）留给 M8，I4 (page) `:357`、`:361` 同一根因（已在该条）；H5 (page) `:204` 在 8× 下的一次超时是另一个原因（一百个归档按钮逐条发送、整条故事的时限，`h13ci-cand-notifications-8x`），只记。故事是 M7 自己的（P6b），不算 L!。
- **F-25：窄屏筛选按钮的核对**（T9 停下报告之后，台账 `progress.md:148-166`）——项目视图列表页的窄屏页头 `W/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx:63` 是今天 `FiltersDropdown` 的第四个调用方、传 `menuButton`，没有故事走到它的名字、`aria-expanded` 与 Escape 之后的焦点（列表页的故事都在 1280 宽，窄屏的只走视图页）。主控裁定补一格 `E/acceptance/` 的核对（m6-acceptance 配置的 `testDir` 收它，本机三引擎，不进 CI 的默认套件，R15）；暴露产品缺陷就照根因修。结果（`62c07ad2`）：新 `e2e/acceptance/h12-narrow-view-filters.spec.ts`（71 行，标题 `H12 (acceptance)`，700×720 的视图列表页，世界经接口造）与 `e2e/playwright.m6-acceptance.config.ts` 的头注释（“M6's and M7's acceptance checks of their pages”）。先以错的期望 `f25-red`（Escape 之后 `not.toBeFocused`）在 `:59` 失败，之前各步都过；`f25-check`（chromium 与 firefox 2 过）、`f25-check-webkit`（WebKit 单独 1 过）。变异：`f25-mut-caller-title`（调用方的 `title` 换成 “Display” 的键）与 `f25-mut-nameless`（共用组件 `menuButton` 一支去掉 `aria-label` 并把按钮包进 `aria-hidden`，名字的两个来源都去掉）都在 `:36` 失败（名为 Filters 的可见按钮没有了——宽页头的那个仍名为 Filters 但隐藏，同时证明核对找到的是窄屏页头的按钮）；`f25-mut-wrapped-button`（`Popover.Button` 的 `as={React.Fragment}` 改 `as="span"`，即 Plane 原来默认分支的形状）在 `:49` 失败（`aria-expanded` 为 null）；对照 `f25-ctl-no-aria-label`（只去掉 `aria-label`）存活——这个调用方的按钮里有可见的文字 “Filters”，名字有两层来源，与 `f25-mut-nameless` 成对。动构建的变异之后 `f25-build-restored` 全命中缓存，构建的 sha256 与变异前逐字节相同（`f25-dist-sha-before`、`-after`）。m6-acceptance 整套 `f25-acceptance-all` 24 过（检查点 1 的 22 加新的 2）、`f25-acceptance-all-webkit` 12 过，默认套件仍 594（`f25-default-list`），`f25-e2e-lint`、`f25-keywords` 与提交后的 `f25-e2e-lint-head` 都 exit 0。产品没有缺陷，共用的 `FiltersDropdown` 与 `mobile-header.tsx` 不动，没有 L!；新文件而不并进 g19（g19 是 M6 的页面与 M3 → M6 的交接，世界是迭代与模块）。代价：m6-acceptance 每种引擎多约 2 秒。M3 交接 §3 与 §4.4、A11 由 T13 照此关闭。

## 4. 证据

### 4.1 最终矩阵

#### 运行

主控以台账的 `t8.sh` 串行运行（2026-11-29T12:58:02Z–13:39:53Z，一次一个容器套件、失败也接着跑），每次一个收据（`<label>-receipt.json`、`<label>.log`、运行前后的输入清单），原件都在台账。产品候选是检查点 1 的 HEAD `c79a6233896964edcd7c71aca4498fcf0894bf5e`（代码 Task 都已完成，分支 CI 46260573034 的 head）；19 个收据都记 `c79a6233`、`inputs_unchanged` 为真。七项、build+e2e 与八个页面配置不在 T8 重跑（R21），证据表指向同一 HEAD 上检查点 1 的 `cp1-*`（`final.sh cp1`，12:06:46Z–12:57:50Z）。T8 之后落下的 `8a932434`（c12ff）只改一个 M4 的回归故事，`62c07ad2`（F-25）只加一份 `E/acceptance/` 的核对与 m6-acceptance 配置的头注释（m6-acceptance 照它重跑，`f25-acceptance-all` 24 过、`-webkit` 12 过），其余都是文档（T9–T13），产品代码与测试的其余部分自 `c79a6233` 未变；T14 的 `final.sh fin` 再跑全部。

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
| `t9-story-counts` | 台账的 `t9-story-counts.py`：`cp1-build-e2e.log` 与两份 m7-pages 的 JSON 按 H 与文件计数 | `8a932434` | 0 | 0.2 | §4.2 的故事一列 |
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
  - 项目一步：`issue.delete_rows`（任务 28）一次运行、attempt 1、0 snooze、6.29 秒（`t5-scale-1` 6.45，M6/P8 8.22）；`planning.delete_rows` 0.19 秒；DELETE 答到到 issue 任务的 `finalized_at` 6.34 秒，离 90 秒的等待 ≥ 83.66 秒（同一量法 `t5-scale-1` 6.41、≥ 83.59）。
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

接口与数据库的证据是 Go 用例（`BS` 的用例经真的 HTTP 与 Postgres），下表的名字都在 `t8-go-v-cases.tsv` 里逐个对过，都是 PASS（`TestIssueListScale` 例外：逐例表里它默认 SKIP，它的 PASS 在 `t8-list-scale`）；括号里是“顶层 / 子例”的通过数（子例各层合计），只写文件名的是这一 H 的帮手（`t.Run` 的子例与夹具，没有自己的顶层用例，其子例算在所属的用例里）。故事一列：“默认”是 `cp1-build-e2e`（chromium）按标题的代号计（`t9-story-counts`；共享夹具里定义的故事也按标题计），“m7-pages”是 `cp1-m7-pages`（chromium / firefox）与 `cp1-m7-pages-webkit`（WebKit 单独）按文件计，三者本次都通过。HEAD：都在 `c79a6233` 上（Go 的 T8 运行、检查点 1 的页面运行）。本表是本次运行的证据；各 H 与失败路径相区分的 RED 与变异在 P1a–P7 各段的阶段记录里，P8 自己的变异只覆盖 H18（T5）、H19（T6）与 H12 的窄屏筛选按钮（F-25）。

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
| H12 | `TestProjectViewsThroughTheApp`（1 / 12）、`TestViewWritesInterleave`（1 / 23，帮手 `navigation_views_interleaving_groups_test.go`）、`TestMatrixViolationsCatchesAViewOfAnotherKind`（1 / 0）；矩阵的行 `permission_matrix_views_test.go` | H12 (API) `h12-project-views` 默认 1；H12 (page) 默认 12：`h12-project-views-list-page` 4、`h12-project-view-page` 3、`h12-project-view-saving-page` 3、`h12-project-view-layouts-page` 2，m7-pages 各 4 / 4 / 4、3 / 3 / 3、3 / 3 / 3、2 / 2 / 2 | 窄屏列表页的筛选按钮：`H12 (acceptance)`（F-25，`f25-check` 2 过、`f25-check-webkit` 1 过，§4.4） |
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
| 9 | `:327` 交接中的键盘、弹窗、下拉框、地址、复制逐项在浏览器核对；本领域死成员与改到文件的告警为零，清一类规则 | §4.4 的逐项表（窄屏的筛选按钮由 F-25 的 `E/acceptance/` 核对补上）；死成员 `t1-dead-before`、`t7-dead-after`（§4.5，没有真死成员）；`t7-oxlint-m7`（M7 全期改动的文件 oxlint 0，上限等于实际）；清一类是 P4 的 `no-empty-pattern`（`HO/M1-closeout.md` 的 oxlint 一条） | closeout |
| 10 | `:328` `copy-hook` 的 M7 例外删除，`getTabIndex`、`projectMemberIds` 全套删除；差异清单与前端改动清单同步 | `K` 的 3 个例外里没有 M7 的（`copy-hook` 的 4 个 `M7/closeout` 例外已删，P5a 1、P6a 1、P6b 2）；`t7-tabindex-gone`、`t7-member-ids-gone`、`t7-member-ids-local`；`PD`、`FC`（T10 `2f87b152`），`t9-doc-links` 0 断链 | closeout |
| 11 | `:329` 所有输入交接 closed；M8 收到 M7-closeout，M5-04/M6-M7-08、M6-M7-09 原文未丢 | 八份输入交接的处理结果（T11 `1d881445`，`status: closed` 由收尾改）；`HO8/M7-closeout.md` 27 条（T12 `b9384cb5`，`t12-acceptance-count`），M7-M8-03、-04 逐字（`t12-verbatim-08`、`t12-verbatim-09`） | closeout |
| 12 | `:330` 最终本地七项、deep-review 与修复复审、精确分支 / main CI 通过；历史失败诚实保留 | 检查点 1（`final.sh cp1`）与分支 CI 46260573034（§5）；`t8-repeat-c12-firefox` 的 exit 1 与根因照实留着（§4.1）；整分支审查、修复轮、限定复审与终检 `fin` 见 §9.1–§9.4，分支 CI 46276683145 的两次红与根因照实留着（§9.5）；最终分支 CI 46290506827 attempt 1 全绿（`586a25b1`），合入后的 main CI 46294025580 两个 attempt 都没过（web 期限、H17 (page)），修复分支 `d7f0a840` 的 main CI 46406483846 attempt 1 全绿（closeout 回填，§9.6、§9.7） | T14、closeout |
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
| 筛选的按钮（`:82`，“M7 的 7 个调用方”） | P4 不涉及（`:83`）；P5a 收集箱（`:84`）；P6a 项目视图的两个（`:85`）；P6b 工作区视图页的 Display（`:86`）；P8 的去向（`:102`） | 见下面的调用方表 | 今天的四个都有三引擎的核对（三个 (page) 故事、窄屏的一个是 F-25 的 `E/acceptance/` 核对），另三个随旧层删去；关闭 |
| 字段的提示、弹窗里的列表、列表里的控件（`:87`：`:88` 字段的提示、`:89` 查重的列表、`:90` AM/PM） | P4 暂缓弹窗的两条规则与时段（`:91`）；P5a 查重（`:92`）；P6a 视图的表单（`:93`）；P6b 工作区视图的表单（`:94`）；P7 收藏夹的新建（`:95`） | H20 (page) `h20-notification-pages`（必填的提示与描述、时段的选项）；H10 (page) `h10-intake-triage-page` 2 与 H20 (page) 的查重；H12 (page) `h12-project-views-list-page.spec.ts:251-263`；H14 (page) `h14-workspace-views-list-page.spec.ts:129` 的一条；H15 (page) `h15-favorites-sidebar-page`（空白、超长与 409 在字段下）与 H20 (page) 的 A；三引擎都过 | 关闭 |
| 收集箱新建的标题的长度提示（`:96`） | P5b 照 M4 的 `title-input.tsx` 改写（`:97`） | H8 (page) `h8-intake-submit-page.spec.ts:84`，三引擎 | 关闭 |
| 收集箱新建的弹窗自己的 Escape 监听（`:98`） | P5b 删去两个文档级的 Escape（`:99`，变异 `t2-mut-document-escape-r2` 14 格失败） | H8 (page) `h8-intake-close-page.spec.ts:156` 的嵌套 Escape（测试 B，三引擎） | 关闭 |

**“筛选的按钮”的调用方**（[M3 收尾 spec](../../M3-workspace-project/specs/closeout.md) 附录 A.4 的 M7 七个，与今天的 `git grep -n '<FiltersDropdown' -- web/apps/web`，`t9-greps`）：

| A.4 的调用方 | 今天 | 本次的故事与引擎 |
|---|---|---|
| `core/components/inbox/inbox-filter/root.tsx`（`menuButton`） | 随 P5a 的 `2ac1928c` 删去，继任 `C/components/inbox/filters/menu.tsx:260`（默认的按钮） | H20 (page) `h20-intake-keys-pages.spec.ts:103-131`：名字 “Filters”、`aria-expanded`、Escape 之后焦点回到它；H9 (page) `h9-intake-list-page` 4 条每次打开都断言 `aria-expanded` 与浮层在按钮旁；三引擎都过 |
| `core/components/views/view-list-header.tsx`（默认） | 照旧，`:125` | H12 (page) `h12-project-views-list-page.spec.ts:179-194`：名字、`aria-expanded` 由假到真、Escape 之后回到假且按钮有焦点；三引擎都过 |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx`（`menuButton`） | 照旧，`:63`（项目视图列表页的窄屏页头） | 故事没有走到（列表页的故事都在 1280 宽、窄屏页头在 DOM 里但隐藏，窄屏的故事只走视图页 `h12-project-view-page.spec.ts:131`、`h20-view-pages.spec.ts:344`；单测 `views/(list)/choices.test.tsx` 渲染了它、没有断言这个按钮），T9 照 spec §2.9 停下报告，主控裁定 F-25（§3）：H12 (acceptance) `e2e/acceptance/h12-narrow-view-filters.spec.ts`（`62c07ad2`，700 宽的列表页）——名字 “Filters” `:36-37`；`aria-expanded` 关着 `:49`，Enter（`:51`）之后开着由 `openPanel` 的 `:41` 断言（`:52` 调用，指针点开之后 `:63` 再调），Escape 之后关着 `:58`、`:66`；Escape 之后焦点回到它 `:59`、`:67`。`f25-check`（chromium、firefox）与 `f25-check-webkit`（WebKit 单独）都过；变异 `f25-mut-caller-title`、`f25-mut-nameless`（`:36`）、`f25-mut-wrapped-button`（`:49`）各杀，对照 `f25-ctl-no-aria-label` 存活（按钮里有可见的 “Filters”）。这一格在 m6-acceptance 配置里，本机三引擎跑，CI 不跑（R15） |
| `app/(all)/[workspaceSlug]/(projects)/workspace-views/header.tsx`（默认） | M4/P10a 的 `5f05a715` 删去它的筛选；文件随 P6b 的 `6a5aae94` 删去，继任工作区视图页的 `app/(all)/[workspaceSlug]/(projects)/workspace-views/(detail)/[globalViewId]/header.tsx:140`（Display，默认的按钮） | H20 (page) `h20-workspace-view-pages.spec.ts:299`（名字 “Display”、`aria-expanded`、Escape 之后焦点回到它）与 `:368-379`（800 宽时同样可达）；三引擎都过 |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(detail)/[viewId]/header.tsx`（默认） | M4/P10a 的 `5f05a715` 删去这一处 `FiltersDropdown`；今天视图页的 Display 经 M4 共用的 `HeaderFilters`（`C/components/issues/filters.tsx:63`） | （旁证）H12 (page) `h12-project-view-page.spec.ts:81-88`：Display 的名字、`aria-expanded`、Escape 之后焦点回到它；三引擎都过 |
| `core/components/views/form.tsx`（默认） | P6a 的 `5a58db86` 删去（视图的弹窗只管名字、说明与图标） | — |
| `core/components/workspace/views/form.tsx`（默认） | 随 P6b 的 `b97e8915` 删去（工作区视图改用 P6a 的弹窗） | — |

今天 M7 的四个调用方都对到三引擎的浏览器核对：三个是 (page) 故事（检查点 1 的 `cp1-m7-pages`、`-webkit`），`mobile-header.tsx:63` 是 F-25 补的 `E/acceptance/` 核对（`f25-check`、`f25-check-webkit`）；另三个随旧层删去。本节以这张表关闭 M3 交接 §3（就 P8 而言；[M3 交接](../handoffs/M3-closeout.md) §3 的“处理结果（M7/P8）”同此，交接的 `status` 由 closeout 改——已改，收尾 T2）；焦点轮廓是否被 `overflow-hidden` 裁掉一件转 M8（[M7-M8-15](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-15)）。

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

两部分（spec §2.13、§7，R10）。**A** 是 CI 的三项：P8 的阶段报告正式写给负责人，① ② 请负责人现在定，③ 只报告；P8 不改 CI（`.github/` 没动），负责人定之前照规矩，web 作业再被期限取消只重跑失败的作业一次并报告。**B** 是收官报告的草稿：closeout 结束时随最终报告交负责人，其中 B.1 的三件请负责人定，其余只列、知悉。B.1 的第 3 件（已归档项目的状态，F-22）是 spec §7 写明的“T3 的根因要求契约改动就停下报告”的情形，与 A 一起现在报告负责人（决定仍可在 closeout 给，P8 不等它）。**已报告**：2026-11-29，主控在同一会话里以大白话告诉了负责人 A 的 ① ② ③ 与各自的可选做法、web 作业第二次被期限取消（分支 CI 46276683145 attempt 1，见 A ①），以及 B.1 的三件产品取舍（第 3 件即 F-22）（台账 `progress.md:200`）；负责人的决定写进 M7-M8-11、-24、-25、-26（§7 第 5、6 条）。数取自各阶段记录（下文逐处引行）与台账：P7 的 CI 在 `progress.md:5`、`:13-14`（P8 的 T1 以 GitHub 的作业接口核过，`t1-p7-ci-jobs-r2`、`t1-p7-main-web-a1`），检查点 1 的分支 CI 在 `:127`；T13 以 GitHub 的作业接口与作业日志只读再核检查点 1 五个作业与步的起止（`t13-ci-jobs`）、两路的 bootstrap 与 runner 映像（`t13-ci-bootstrap`），以及 P7 的 main CI attempt 1 三个作业的映像与时长（`t13-p7-main-images`），逐数相符；修复轮另取两次运行全部八个作业日志的映像行（`fr-cp1-images`、`fr-p7-main-images`，见 §5）。

#### A. CI（① ② 请负责人定，③ 只报告）

**① web 作业的 20 分钟期限**（负责人 2026-11-17 定的；2026-11-30 负责人改为 25 分钟，H17 (page) 查根因再修，见 §9.6、§9.7——本节是 2026-11-29 的草稿，closeout 原地注）

- **发生了什么**：P7 合入的 main CI 46238411215 attempt 1，web 作业在 20 分钟处被取消（作业 1206 秒：Lint 95 秒，Unit 一步 1063 秒——turbo 自报 16 个任务都成功、17m42s——之后的构建一步刚完成，同一秒被取消）；照规矩只重跑失败的作业一次，attempt 2 全绿（web 804 秒：Lint 67 / Unit 695）（[P7 阶段记录](P7-web-favorites-recents-review.md) `:249`）。这是 web 作业第一次在 main 上被期限取消。
- **趋势**：main CI 的 web 作业 P1a 544 → P4 604 → P5a 959 → P6b 749 → P7 attempt 2 804 秒（[P1a](P1a-subscriptions-events-review.md) `:69`、[P4](P4-web-notifications-review.md) `:97`、[P5a](P5a-web-intake-review.md) `:183`、[P7](P7-web-favorites-recents-review.md) `:179` 的 P6b 基线）；分支 CI 的峰值是 P6a 检查点 2 的 1098 秒（期限的 91.5%，[P6a](P6a-web-project-views-review.md) `:117`）；Unit 一步 P1c 的 main 497 秒（[P1c](P1c-notification-api-review.md) `:85`）→ P7 最终分支 795 秒（[P7](P7-web-favorites-recents-review.md) `:247`），每段加几千行单测。
- **P8 的数**：检查点 1 的分支 CI 46260573034 web 742 秒（期限的 61.8%；Lint 57 / Unit 651）。P8 只在 T4 改了 20 个网页文件（18 个读者的导入与名字、搬走的件本身与一个单测的注释），单测与 P7 合入时几乎相同；P7 的 main attempt 1 与 P8 检查点 1 的 web 作业在同一个 runner 映像上（作业日志的 “Image: ubuntu-24.04” 与其下的 “Version: 20261122.23.1”，P7 的 141269510423 见 `fr-p7-main-images`、检查点 1 的 141339062496 见 `fr-cp1-images`），Lint 95 / 57、Unit 1063 / 651，两步同比约 1.65 倍——照 P5b 的判别法（三步同比例是 runner，Unit 单独变长才是代码，[P5b](P5b-web-intake-files-embed-review.md) `:120`），被取消的那一次是碰上了慢的机器，不是单测一下子涨了。**P8 又碰上一次**：T13 的 `1a8ed948` 推送之后，分支 CI 46276683145 attempt 1 的 web 作业在 1216 秒被期限取消（Lint 98 / Unit 1088，Unit 一步还没跑完就被取消；P7 的那一次是 Unit 跑完之后），这是 web 作业第二次被期限取消（第一次是 P7 的 main）。自检查点 1 以来 P8 没有改网页的代码（只有文档与 e2e），同一份单测在检查点 1 是 Lint 57 / Unit 651，两步同比约 1.7 倍，又是慢 runner，映像仍是 `ubuntu-24.04`、`20261122.23.1`（`wrap-ci-logs`）。照规矩只重跑失败的作业一次，attempt 2 的 web 1050 秒（Lint 86 / Unit 921，turbo 自报 16 个任务都成功、15m21s）过，越过 960 秒的报告线（`wrap-ci-a1`、`wrap-ci-a2`；台账 `progress.md:173`、`:199`）。同一份代码三次：742、1216（取消）、1050 秒。大白话：同一份单测，快慢两台机器差 1.6–1.7 倍，慢的一台已经两次顶到 20 分钟；Unit 一步本身还在随每段的单测上涨。
- **可选做法**（可以合用）：
  - **(a) 把 Unit 一步拆成两个作业或按包分片**：每个作业都远离期限，以后加单测也有余量。代价：每次 CI 多一个 web 作业（多一次检出、安装与准备），改作业结构。
  - **(b) 为 turbo 的测试结果加 CI 缓存**：输入没变的包回放上一次的结果（本机检查点的 `make test-web` 就是这样，`cp1-test-web` 0.4 秒）。代价：缓存的存放与失效规则。局限：页面阶段几乎每次都改 `web/apps/web`，它的单测照样整份跑，省下的主要是只改服务端或文档的提交。
  - **(c) 期限提到 25 分钟**：只改一个数；被取消的那一次照 25 分钟算余量约 290 秒。代价：卡住的作业多等 5 分钟；Unit 一步 M7 全期从 497 涨到 795 秒（不同 runner 上的数，只看量级），余量会被之后的单测慢慢吃掉，届时仍要 (a) 或 (b)。

**② 第 1 路（server (1)）bootstrap 的最坏余量**（第 1 路受 bootstrap 包的 `go test` 20 分钟 = 1200 秒约束，八成是报告线）

- **趋势**：main CI 的 P4 970.9 秒（80.9%，第一次越过八成，[P4](P4-web-notifications-review.md) `:97`）、P7 760.1 秒（63.3%）；分支 CI 的 P5a 最终 968.9 秒（80.7%，[P5a](P5a-web-intake-review.md) `:182`）、P5b 最终 990.9 秒（82.6%，[P5b](P5b-web-intake-files-embed-review.md) `:231`）；慢 runner 上 870–990 秒、快的约 730–760。哈希分路解决了换路，没有改善最坏的余量（[分路记录](shard-hash-review.md) `:32`）。
- **P8 的数**：检查点 1 的分支 CI 上第 1 路 bootstrap 968.5 秒（80.7%，越过报告线，只报告）。P8 的 Go 改动只有默认跳过的规模测试（T5，`t5-default-skip`）、矩阵没加行（T6），同一份 Go 在 P7 的 main CI 是 760.1 秒：这台 runner 慢约 1.27 倍，第 0 路的 bootstrap 533.3 → 617.0 同向。两次的 server 两路都在 runner 映像 `ubuntu-24.04`、`20261122.23.1` 上（`fr-cp1-images`、`fr-p7-main-images`；T13 的 `t13-ci-bootstrap`、`t13-p7-main-images` 取了其中的 “Version:” 行）——这次的快慢是同一映像上机器的差，不能像 P5a 那样按 `.133`、`.376` 分开。本机检查点 1 的第 1 路 647.9 秒（检查点 0 的 634.2 + 13.7，在 +30 之内）。大白话：代码没变，碰上慢机器第 1 路就到八成；再慢约 1.24 倍就超时。
- **可选做法**：
  - **(a) 调第 1 路的分界**（只改 `tools/go-test-shard.sh` 的 `p0`，不加作业、不改期限；P5a、P5b、P6a、P6b 四份阶段记录都把它点名进收官报告：[P5a](P5a-web-intake-review.md) `:109`、[P5b](P5b-web-intake-files-embed-review.md) `:232`、[P6a](P6a-web-project-views-review.md) `:250`、[P6b](P6b-web-workspace-views-review.md) `:113`）。**它现在给不出余量**：两路已经持平——P7 的 main 第 0 路作业 915 / 1500 秒 = 61.0%、第 1 路 bootstrap 760.1 / 1200 = 63.3%，检查点 1 上 1089 / 1500 = 72.6%、80.7%；分界只能整桶地挪，`TestPermissionMatrix` 一个桶约 85 秒分不开（[分路记录](shard-hash-review.md) `:31-32`）；把桶 46（约 117 秒）挪回第 0 路就是分路段试过的 `p0=47`，那时第 0 路作业 906 / 1214 / 1035 秒（最慢 81%，`:31`），只是把最紧的一路换个位置。按检查点 1 的慢机器估，挪回之后第 0 路约 1240 / 1500（83%）、第 1 路约 820 / 1200（68%）。
  - **(b) 第三路**：bootstrap 的测试分三份，按检查点 1 的慢机器（两路 bootstrap 合计 617.0 + 968.5 秒）估每路约 530 秒（44%）。代价：每次 CI 多一个 server 作业（多起一个 Postgres、多编一次），改 `tools/go-test-shard.sh` 与 CI 的矩阵。
  - **(c) 缩短 `TestPermissionMatrix` 在 2 核 runner 上的并行格**（格数与断言不变，减它在 2 核上的代价）：它在第 1 路（桶 46），CI 上一个桶约 85 秒（P8 本机以 `-json` 量的墙钟 36.56 秒、3703 格，`t6-matrix-before-json`）；最多省下约第 1 路的一成，不改作业结构。代价：改测试的并行方式，要证格数与断言都不变。
  - [M7-M8-25](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-25) 另列了放宽期限，同 ① 的 (c)，只改数。

**③ e2e 的增长**（只报告）

- 默认套件 M6 末 480 条 → 594 条（P7 的最终；P8 没有加故事，R15，`t1-default-list`、`t8-default-list`、`f25-default-list` 都是 594）。
- 两片（35 分钟期限、30 分钟报告线）：P7 的 main 1095 / 1020 秒（E2E 一步 965 / 912）；P8 检查点 1 的分支 CI 1121 / 823 秒（E2E 1002 / 739），最长的一片 18.7 分钟、报告线的 62%。分支上更长的几次是装浏览器的下载慢（如 P5b 检查点 2 的 1471 / 1554 秒，M6-M8-06）。
- 离 30 分钟仍远，不用现在定；要做时可选：维持两片，或 M6-M8-06 的浏览器安装缓存（M8 的复核在 [M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11) 末行与 M6-M8-01、-06）。

#### B. 收官报告的草稿（closeout 结束时随最终报告交负责人）

**B.1 三件产品取舍（请负责人定）**——都要改契约或横切的规则，不在 M7 改；负责人定了之后由 M8 落地（[M7-M8-24](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-24)、[M7-M8-26](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-26)）。

1. **未读点与待处理数不在窗口重新聚焦时更新**（P4 R6、P5a R8）：v0 §7.7 的会话取数只有一份 SWR 配置、聚焦时不重取，所以顶栏的未读点、侧栏收集箱的待处理数只在进入工作区、进页面、刷新、网络重连与自己的写之后更新，别人造成的变化要等这些时刻；Plane 的未读在窗口聚焦时重取、侧栏的待处理数以项目的 `intake_count` 在本地加减（plane-diff 已登记）。做法：(c) 为这类计数的键开聚焦重取的例外（改 v0 §7.7 一句与 `useSessionSWR` 的允许选项），或维持并写明理由（[P4](P4-web-notifications-review.md) `:79`、[P5a](P5a-web-intake-review.md) `:77`）。
2. **既归档又在暂缓中的通知在网页上看不到**（P4 R25）：服务端的 `archived`、`snoozed` 两个筛选是相与的等式，页面发不出两者都为真的列表；网页自己不造出这种通知，但经接口造出的那一条在网页的每个视图里都看不到，直到暂缓到期（之后出现在“已归档”里）。做法：让 `archived=true` 也列暂缓中的（改 P1c 已合入的合同语义：契约与服务端），或维持并写明理由（[P4](P4-web-notifications-review.md) `:80`）。
3. **已归档项目的状态，网页读不到**（P7 的“最近”与 T3 的 “State: State” 合成一件，F-22）：
   - **现象**：已归档项目的工作项在通知页的浮层里，状态按钮是停用的占位 “State: State”；首页“最近”里已归档项目的工作项行没有状态（P7 R19）。浏览页与“最近”的链接打开的是 “This project is archived”，只有通知页的浮层会画已归档项目的工作项（`t3-probe-browse-r3`）。
   - **根因是契约，不是网页**：`listStates` 对已归档项目 “lists none”（`api/modules/project.yaml:451`；`server/internal/modules/project/adapter/postgres/queries/states.sql:24` 的 `p.archived_at IS NULL`，与 Plane 的 `views/state/base.py:37` 同；[M3 设计](../../M3-workspace-project/M3-design.md) `:1524` 的有意规定），工作区的状态列表也不含它（`project.yaml:606`）；工作项的回答与 `RecentVisitIssue` 只带 `state_id`，没有按 id 读状态的接口。网页的读都做了、读回来是空的：浮层自己读过项目的状态，状态 store 里这个项目的列表是已读的 `[]`、不走回落，项目 store 给出已归档的项目（`t3-probe-peek-r2`）；反事实的探针把那次读答成归档前的五个状态，按钮立刻画出 “State: Backlog”（`t3-probe-peek-answered`）。
   - **四个做法**：**i** 已归档项目的状态对它的成员只读地列出（改 `listStates` 的语义，与 Plane、M3 设计不同；网页不用改，反事实的探针即证）；**ii** 工作项的回答（与 `RecentVisitIssue`）带状态的名、组与颜色（契约与服务端）；**iii** 不改契约：通知页不为已归档项目的工作项开浮层（像浏览页那样说 “This project is archived”，改 P4 的通知预览），或浮层在已归档项目上省去状态一行（改 M4 共用的 `peek-overview/properties.tsx`）；**iv** 维持并写明理由。
   - **验收**（任一做法）：一格单测（`FakeNerve` 加真的 store，由 `GET /api/v0/projects/{id}/states` 或工作项的回答决定）与一格 `E/acceptance/` 的页面核对钉住，`E/stories/collaboration/h20-notification-late-pages.spec.ts` 的请求集不变；选 i 或 ii 时 M3 设计 `:1524` 一带与 plane-diff 随之更新（[M7-M8-26](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-26)）。
   - **说明白一件事**：spec §7 的“视情况”写着 T3 的根因若要求契约改动就停下报告。这个情形发生了：T3 停在 Step 3c 报告主控；主控没有让 P8 停下等负责人，而是裁定 M7 不改契约（契约是负责人的）、P8 照常做完，这一件放进收官报告请负责人定（F-22）。网页侧没有改任何代码。P6b 的 R32（状态 store 的回落没有归档守护）与本根因无关（这里走不到回落），单独交 M8（[M7-M8-27](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-27)）。spec §7 另几种“视情况”没有发生：T5 的基线 `t5-scale-0` 过，扩过的夹具没有扰动既有的断言、没有暴露删除的缺陷；T6 没有加行。

**B.2 高风险的局部裁定（L!，动了别的 M 或 M7 前段已合进 main 的网页共用代码）**，缓解与证据在各段阶段记录的 §3：

| 段 | L! | 动到的共用代码（要点） |
|---|---|---|
| P4 | 没有 | — |
| P5a | R3、R4、R33、R34（[记录](P5a-web-intake-review.md) `:55`） | M4 的逐工作项写队列 `IssueWrites`：收集箱条目的内容修改、版本恢复、分诊与删除走它（R3）；接受之后把重读的回答确认进项目列表（R4）；`issue.store.ts` 的 `choose` 在列表的行落在未接受的详情上时取已接受（R33）；每次分诊在轮次里重读（R34） |
| P5b | R9、R20（[记录](P5b-web-intake-files-embed-review.md) `:53-55`）；另 R26 与 T11 改了 P4 的页面行为（`:56`、`:100`） | M5 的 `ContentView.canWrite`，收集箱里的宿主按 `intakeEditableBy` 判（R9）；M4 共用的写层，负责人下拉的增删在轮到时并到所持的集合上（R20）；R26 通知页上浮层关闭之后焦点回到卡片；T11 让 P4 读项目时的加载界面多一个关闭 |
| P6a | R1、R7、R8、R9、R10、R13、R14、R16、R21、R29（[记录](P6a-web-project-views-review.md) `:56-66`） | M4 列表 hook 的 `PROJECT_VIEW`（R1）；M4/M6 的布局根给另存（R7）；`PagePreferencesFilter.confirmed`（R8）；“更新视图”等回答的 HOC（R9）；视图页的筛选不推进基线（R10）；M6 的命令面板加视图（R13）；入口的门 `viewEntryOn`（R14）；`projectMemberIds` 删除（R16）；筛选行与 HOC 的英文经 `t()`（R21）；M4/M6 共用的页头五个控件在“更新视图”在途时停用（R29） |
| P6b | R1、R2、R5、R7、R9、R10、R14、R15、R17、R18、R20 与 I2 的修复 `2ad3b13e`（[记录](P6b-web-workspace-views-review.md) `:54-65`、`:91`），修复轮的局部 L! `e86d1aff`（`:105`） | M4 列表 hook 的 `GLOBAL`（R1）；`PagePreferencesFilter` 的类型放宽（R2）；`@nerve/constants` 的 11 个词（R5）；M4 的表格根按行判可编辑（R7）；P6a 的视图数据层、“更新视图”（含改 P6a 项目视图的请求体来源）、弹窗、宿主与行菜单按容器（R9、R10、R14、R15）；M3 的标签 store 收工作区目录（R17）；M4 的个人页读目录（R18）；旧层全删（R20）；M4 共用的自动保存 hook（I2）；P6a 的回归格改点视图自己的快捷操作、P6a 页头去掉哑引用（`e86d1aff`，记录自己标“局部 L!：P6a 回归格的小改”，它的收官清单 `:193` 与 P8 spec `:248` 漏了） |
| P7 | R2、R7、R9、R10、R11、R12、R13、R14、R16、R17 与 fix1 `b9586496`（[记录](P7-web-favorites-recents-review.md) `:56-66`） | M3 侧栏的读与门（R2）；M3、M6、P6a 各 store 的 `answeredAtOf`（R7）；M3 的项目卡片与 M6 的行、卡片、命令表上的星（R9）；P6a/P6b 共用的视图行给星（R10）；M3 的项目布局与 M4/P5b 的工作项页记最近访问（R11）；M3、M6、P6a 的删除、归档、离开连带收藏（R12）；M3 的首页与首页的预览（R13、R14）；e2e 的共用夹具与九份故事的跟随（R16）；M6 的模块筛选 store 加“收藏”（R17）；M3 项目页的门在读被超过时自己再读一次（fix1） |
| P8 | 没有（只算产品代码；测试一侧照 P6b、P7 的口径列四个文件） | 产品代码：P8 没有改，T4 是纯搬移与改名（动到 M6 的 11 个文件只是导入的路径与名字，spec §3 定不算 L!），T5 只改测试、T6 只跑（`git diff --stat a8cb2c80..62c07ad2 -- web/` 只有 T4 的 20 个文件，之后的提交没有改 `web/`）。测试一侧改到别的 M 的既有文件（P6b 把改 P6a 的回归格记作局部 L!，P7 的 L! 含共用的测试与故事，同口径列出）有四个——实施中裁定的两处：c12ff 改 M4 的回归故事 `e2e/stories/issue/review-boundaries.spec.ts`，两处点击先等编辑器（+5 −1，只加等待、断言不变，`8a932434`）；F-25 在 M6 的 m6-acceptance 配置下加一格 `E/acceptance/` 的核对、改它的头注释（`62c07ad2`）；spec 定的两处：T5 扩 M4/P1 的 `BS/issue_scale_test.go`（R2，+14 −1，既有断言不改，`3e5bdcf6`），T4 改 M6/P6b 的 `preferences-reread.test.tsx:8` 的一处注释（`3581e1dc`）。h13ci 改的是 M7 自己的 H13 (page) 故事（P6b，`3acb8e31`），不列。`K` 的 F-24 已由 F-26 撤回（`c79a6233` 删、`34bcc534` 恢复），不留改动；F-27、F-28 只是放回守卫、补样例（台账 T2–T7、c12ff、F-25、h13ci 各行，§3） |

**B.3 与 Plane 的不同里告诉过负责人的**（plane-diff 都已登记；spec §2.13 的名单从 P2b 起，P1c 阶段记录 §4 也向负责人说过两件，一并列）：

- P1c（[记录](P1c-notification-api-review.md) `:50-51`）：关联到看不到的工作项的通知照列（另一端的 id 与名为 `null`）；未读数 `{total, mentions}` 改名 `{all, mentions}`（行为照 Plane）。
- P2b（[记录](P2b-intake-list-edit-delete-review.md) `:54`）：不给 `status` 时列全部状态（Plane 只列待处理）；访客提交者改别的字段答 403（Plane 静默丢弃）；访客提交者不能删（Plane 的创建者不分角色）；关闭的条目不能改内容；待处理数含到期的暂缓、按只看自己数、归档的项目不列。
- P2c（[记录](P2c-intake-assets-review.md) `:41-42`）：收集箱里的工作项的资产四条收窄（访客提交者能给自己的条目加图片与附件；不是提交者的成员 403；拒绝、重复的条目 409 `issue.intake_closed`；收集箱关着 409 `issue.intake_disabled`）；Plane 的服务端只按项目角色、不看条目状态与创建者。
- P5a G1–G3（[记录](P5a-web-intake-review.md) `:79`）：“重复于”多一次读；选择器不给已归档的目标；带修改的接受是两个请求，修改可在接受之后被拒。
- P5b R14（[记录](P5b-web-intake-files-embed-review.md) `:101`）：收集箱关着时，未被接受的条目只剩通知的嵌入能看见；到期之前的暂缓条目被送到“未处理”页签，选中了、列表里却没有它那一行。
- P6a R28、R29（[记录](P6a-web-project-views-review.md) `:115-116`）：视图的弹窗只管名字、说明与图标，布局与显示在视图页改、以“更新视图”存；“更新视图”在途时停用改草稿的入口。
- P7 的四件（[记录](P7-web-favorites-recents-review.md) `:192-197`）：预览不记最近访问；星按工作区角色给、项目卡片只给项目成员的未归档项目；工作区视图也给星；e2e 跟随的面（另有 fix2 在共用观察器里的一个窄例外）。

**B.4 M7 期间负责人已做的决定**（只列，不再问）：

- 2026-11-17：M7 设计 §15 的 A–D 都按推荐（A 收集箱放进 `issue` 模块、不建 `intakes`；B 只有项目管理员能分诊；C 通知的规则；D 四项跨模块与范围的取舍），其余取舍 E 照设计推进；CI 的 web 作业期限 20 分钟、e2e 分两片。
- 2026-11-18：自动归档的通知批量投递（P1b R12）；服务端以分支 CI 为准（本机测试容器的端口失败时，M6-M8-05）。
- 2026-11-20：bootstrap 测试按名字的哈希分路（`p0=46`）；M4 泳道查询的计划翻转在 M7 里单独修；工作区列表的标签名排序 1.61 倍接受（交 M8，M7-M8-10）。
- 2026-11-27：§15 F——工作区标签目录加接口 `GET /workspaces/{slug}/labels`；工作区视图的合同默认布局仍是 `list`、不改（P6b R16、R8）。
- 2026-11-28：本机带 WebKit 的运行拆成 chromium 与 firefox 一起、WebKit 单独 `--workers=2`（CI 不变）。（closeout 原地注：2026-11-30 的两项——web 作业的期限由 20 改 25 分钟；H17 (page) 查根因再修，修复分支合入、重跑 main CI，期间暂停归档、清理与收官——见 §9.6 与设计 §15 G；本节是 2026-11-29 的草稿。）

**B.5 知悉**：

- **B3：规模种子没有附件**（[M4 泳道记录](M4fix-swimlanes-plan-review.md) `:53` 的“收尾报告向负责人提一句”）：按 `attachment_count` 排序时附件数组的连接与泳道的悬崖同一形状类，规模种子没有附件，这种排序在规模上没测过；建议 M8 的规模种子加附件（M7-M8-10）。
- **嵌入的两整包读**（[P5b 记录](P5b-web-intake-files-embed-review.md) `:99`、`:170`）：通知页嵌入收集箱条目时，判定的读就是浮层的那次取数，落定之后嵌入以自己的读再读一整包：收集箱条目的通知是 4 个 `GET /api/v0/issues/{id}`，普通浮层 2 个（一次取数本身是两个，子工作项的读核对父项），每点一张卡片另多一个项目标签目录的读。这是“判定即浮层的读”与“每次挂载读自己的”两条规则合起来的代价，不改。
- **本机的环境**（都不是产品的缺陷，会让本机的门禁中断，CI 不受影响）：WebKit 的 GPU 进程大量崩溃耗尽内核的 corpse 额度、WindowServer 被杀、登录会话注销（[P6a](P6a-web-project-views-review.md) `:118`；负责人 2026-11-28 定 WebKit 单独 `--workers=2` 之后，P7、P8 没有再注销）；代理的 TUN 网卡（`utun`、198.18.0.1）被 C8/C12 的 LAN 夹具当成本机地址，本机全败（[P6b](P6b-web-workspace-views-review.md) `:115`）；testcontainers 的端口绑定超时（M6-M8-05）——P8 只在 T3 的探针撞上两次（`t3-probe-browse`、`-r2`），等 ryuk 收尸之后 `-r3` 过，检查点 0、1 与 T8 都没有；Docker 守护进程超时（P7 `cp1r` 的 “context deadline exceeded”，[P7](P7-web-favorites-recents-review.md) `:201`）。
- **已归档项目的标签照列、状态不列**（F-22 的末句）：M3 设计 `:1524` 同一行写着已归档的项目 `listStates` 是空列表、`listLabels` 与状态、标签的写入照常——同一个已归档项目，标签读得到，状态写得了却读不到。这是设计上的不对称；B.1 第 3 件选 i 时一并消除。
- **懒加载的描述编辑器挂上时版面下移，点击会丢**（c12ff；[M6-M8-13](../../M8-open-release/handoffs/M6-closeout.md#M6-M8-13)，仍 open、交 M8）：工作项页的描述编辑器是懒加载的块（Suspense 的 fallback 为空），晚于标题与反应一行约 0.25–0.4 秒挂上，把下面的内容推低约 28 像素；按下时在按钮上、抬起时按钮已经移走，click 落到共同的祖先，按钮的处理函数不被调用——点击丢了。Firefox 的按下到抬起中位 12 毫秒、最大 39（Chromium 3.2、5.8），所以先在 Firefox 的故事里露出来；P8 只让故事先等编辑器挂上（`8a932434`）。这不只是测试的问题：真人的点按（按下到抬起）一般比这更长，页面打开后不到半秒就点描述下面的反应、筛选等控件的人会遇到同样的丢失。M6-M8-13 的验收（预留高度或下拉跟随，改 M4 的共用编辑器，会改所有用编辑器的页面的版面）在 M8。

## 5. 门禁、检查点与 CI

T13 以收据核过下表（每个收据的 exit、秒数、HEAD 与 `inputs_unchanged`；两路的 bootstrap 取自日志里 `ok … internal/bootstrap` 一行：`cp0` 467.969 / 634.157 秒、`cp1` 468.794 / 647.872 秒），分支 CI 的作业与步以 GitHub 的作业接口只读再核（`t13-ci-jobs`、`t13-ci-bootstrap`），都与台账 `progress.md:24`、`:127-128` 相符。T14 的写手以同样的接口与作业日志再核 T13 之后的分支 CI 46276683145 两次 attempt（`wrap-ci-a1`、`wrap-ci-a2`、`wrap-ci-logs`，都 exit 0），与台账 `:173`、`:199`、`:201` 逐数相符；终检 `fin` 的数取自它的 24 个收据（§9.4）。

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，R20：不推送、不跑页面配置） | `de64afaf` | 七项全 0：`cp0-gen-check` 7.8 秒、`cp0-lint-go` 7.2、`cp0-test-shard0` 598.4（bootstrap 468.0）、`cp0-test-shard1` 638.9（bootstrap 634.2，P8 第 1 路的停查基线，+30 = 664.2）、`cp0-lint-web` 7.9、`cp0-knip` 3.1、`cp0-test-web` 0.4（turbo 全缓存）、`cp0-build-e2e` 283.9（594 过）；八个页面配置的底沿用 P7 的 fin3 与 fin3r（树相同，`t1-merge-tree`） | — |
| 检查点 1（`final.sh cp1`） | `c79a6233` | 七项与八个配置全 0（§4.1 的表）：bootstrap 第 0 路 468.8、第 1 路 647.9（+13.7），build+e2e 594；m7-pages 202 / WebKit 100 过 1 跳，其余七个配置两次都过，没有重试与 flaky | 推送 `c79a6233`（`git ls-remote` 核过），分支 CI 46260573034 attempt 1 全绿：web 742 秒（Lint 57 / Unit 651）；server (0) 1089（Test 905 / bootstrap 617.0）；server (1) 1028（Test 999 / bootstrap 968.5 = 1200 秒的 80.7%，越过八成的报告线、只报告：P8 的 Go 改动只有默认跳过的规模测试、矩阵没加行，同一份 Go 在 P7 的 main CI 是 760.1，判为 runner 慢约 1.27 倍，server (0) 的 bootstrap 533.3 → 617.0 同向）；e2e (1) 1121（E2E 1002）、e2e (2) 823（E2E 739） |
| c12ff 的门禁 | `c79a6233` 加工作树的改动；提交后 `8a932434` | `c12ff-lint-web` 0（关键词 82 条、50 个任务）、`c12ff-test-web` 0（16 个任务全缓存：只改了 e2e 的故事）、`c12ff-lint-web-head` 0（提交后的 HEAD） | 未推送 |
| F-25 的门禁 | `45db4a6d` 加工作树的改动；提交后 `62c07ad2` | `f25-e2e-lint` 0（tsc、lint-cap 0 = 上限 0、oxfmt 323 个文件）、`f25-keywords` 0（82 条无命中）；m6-acceptance 整套 `f25-acceptance-all` 24 过、`-webkit` 12 过，`f25-default-list` 594；提交后 `f25-e2e-lint-head` 0 | 未推送 |
| T13（`1a8ed948`，只改文档） | `62c07ad2` 加工作树的改动 | `t13-doc-links`、`t13-keywords`（§8） | T13 之后主控推送 `1a8ed948`，分支 CI 46276683145：attempt 1 的 web 1216 秒被期限取消（Lint 98 / Unit 1088），server 两路绿，e2e 跳过；只重跑失败的作业，attempt 2 的 web 1050 秒过、e2e (1) 失败于 H13 (page)、e2e (2) 过（下表，§4.6 A ①，§9.5） |
| 修复轮（`34bcc534`、`7cf8c028`）与 F-27（`82f0ca2a`） | 各自提交之前的工作树 | `fr-keywords`、`fr-format`、`fr-doc-links-final-r2`、`fr-keywords-final-r2`、`fr2-keywords`、`fr2-format`、`fr2-keywords-docs`、`fr2-doc-links` 都 0（§9.2） | 未推送 |
| 终检 `fin`（`final.sh fin`） | `82f0ca2a` | 七项与八个配置的 24 个收据全 0（§9.4）：bootstrap 第 0 路 465.0、第 1 路 644.7（检查点 0 的 634.2 + 10.5）；build+e2e 594；m7-pages 202 / WebKit 100 过 1 跳、m6-acceptance 24 / 12，其余六个配置同检查点 1；没有重试与 flaky | 未推送 |
| h13ci 的门禁 | `82f0ca2a` 加工作树的改动；提交后 `3acb8e31` | `h13ci-e2e-lint` 0（tsc、lint-cap 0 = 上限 0、oxfmt 323 个文件）、`h13ci-story-green-8x`、`-green-6x`、`h13ci-story-chromium`、`h13ci-m7pages`、`-webkit`、`h13ci-default-list` 594 都 0，注释的措辞改过之后 `h13ci-e2e-lint-r2`、`h13ci-story-chromium-r2` 0；提交后 `h13ci-e2e-lint-head` 0（§3） | 未推送 |
| F-28 与限定复审之后的文档 | `3acb8e31` 加工作树的改动；提交后 `96aa9dad` 与文档提交 | `wrap-guard-samples`、`wrap-keywords`、`wrap-format`、`wrap-lint-web` 都 0（`K`）；文档改完之后 `wrap-doc-links`、`wrap-keywords-final`（§8） | 未推送 |

| 运行 | server (0) 作业 / Test / bootstrap | server (1) 作业 / Test / bootstrap | web 作业（Lint / Unit） | e2e (1) 作业（E2E） | e2e (2) 作业（E2E） |
|---|---|---|---|---:|---:|
| main 46238411215 attempt 1（基线，P7 合入） | 915 / 765 / 533.3 | 809 / 781 / 760.1（63.3%） | 1206 被期限取消（95 / 1063） | 跳过 | 跳过 |
| main 46238411215 attempt 2（只重跑失败的作业） | 同 attempt 1 | 同 attempt 1 | 804（67 / 695） | 1095（965） | 1020（912） |
| 检查点 1（46260573034 attempt 1，`c79a6233`） | 1089 / 905 / 617.0 | 1028 / 999 / 968.5（80.7%） | 742（57 / 651） | 1121（1002） | 823（739） |
| T13 之后（46276683145 attempt 1，`1a8ed948`） | 838 / 698 / 507.8 | 804 / 778 / 756.7（63.1%） | 1216 被期限取消（98 / 1088） | 跳过 | 跳过 |
| 46276683145 attempt 2（只重跑失败的作业） | 同 attempt 1 | 同 attempt 1 | 1050（86 / 921） | 1131（1010）失败：H13 (page)（h13ci） | 1237（1107） |

- 括号里的百分比是 bootstrap 占 `go test` 期限 1200 秒的比例；P7 的两行取自台账 `progress.md:13`（`t1-p7-ci-jobs-r2`）。P7 main attempt 1 的三个作业与检查点 1 的五个作业都在 runner 映像 `ubuntu-24.04`、`20261122.23.1` 上：修复轮取了这八个作业日志里 “Image: ubuntu” 一行与其下的 “Version:” 一行（`fr-p7-main-images`：web 141269510423、server 两路 141269510625、141269510657；`fr-cp1-images`：web 141339062496、server 两路 141339062642、141339062726、e2e 两片 141344031858、141344031869；都 exit 0）。T13 的 `t13-p7-main-images`、`t13-ci-bootstrap` 只取了 “Version:” 行，检查点 1 只取了 server 两路；P7 main attempt 2 的没有核。46276683145 的六个作业（attempt 1 的 server 两路 141389396797、141389397007 与被取消的 web 141389397238，attempt 2 的 web 141395733901 与 e2e 两片 141400831865、141400831937）同一映像同一版本，bootstrap 507.785 / 756.658 秒（`wrap-ci-logs`）；server 两路在 attempt 2 沿用 attempt 1 的作业（同一时刻）。
- **线**：web 作业（20 分钟期限、960 秒报告线）检查点 1 的 742 秒线内；46276683145 attempt 1 的 1216 秒被期限取消（Unit 一步里，同一份代码，慢 runner），attempt 2 的 1050 秒越过报告线（§4.6 A ①）。server 两路（25 分钟作业、20 分钟 `go test`、八成只报告）：检查点 1 的第 0 路作业 1089 / 1500 秒 = 72.6%，第 1 路 bootstrap 80.7% 越过报告线、只报告（§4.6 A ②）；46276683145 的 838 / 1500 = 55.9%、63.1%。e2e 两片（35 分钟期限、30 分钟报告线）：检查点 1 都在 19 分钟之内，46276683145 attempt 2 的 1131 / 1237 秒在 21 分钟之内（e2e (1) 1 败 301 过、e2e (2) 297 过）。检查点 1 的 CI 一次全绿，没有重跑；46276683145 照规矩只重跑失败的作业一次，attempt 2 的红照规矩查根因（§9.5）。两次都没有排队停滞。
- 检查点 1 之后的提交（c12ff `8a932434`、T10 `2f87b152`、T11 `1d881445`、T12 `b9384cb5`、T9 `45db4a6d`、F-25 `62c07ad2` 与 T13 `1a8ed948`）在写本节时（T13）都没有推送，远端分支仍在 `c79a6233`（`git ls-remote`）；T13 之后主控推送 `1a8ed948`（分支 CI 46276683145，上表）。之后的修复轮 `34bcc534`、`7cf8c028`，F-27 `82f0ca2a`，h13ci `3acb8e31`，F-28 `96aa9dad` 与限定复审之后的文档提交，写 §9 时都没有推送（本地的远端跟踪引用仍在 `1a8ed948`）。终检 `fin` 在 `82f0ca2a`（§9.4）；最终候选 `586a25b1` 的推送、最终分支 CI 46290506827、合并 `7b57d581` 与 main CI 46294025580 已由 closeout 回填（§9.6、§9.7）。

## 6. 时长

（D:261：新增测试的本机时间与对两路、两片的影响。）

- **删除规模**（T5 扩的夹具）：`t5-scale-0`（基线，不改的测试）测试 96.43 秒，`t5-scale-1` 98.63，`t8-delete-scale` 99.94（收据 101.91、100.60、101.62 秒）；M7 的播种 1.74 秒加 ANALYZE 0.07，M7 的两种任务各在首跑之后 1.2 秒之内完成；项目一步、工作区一步离 90 秒的等待都还有 ≥ 75 秒（§4.1）。它默认跳过（`t5-default-skip`：`--- SKIP … (0.00s)`），对 CI 的两路没有影响。
- **矩阵**：T6 没有加行，`TestPermissionMatrix` 3703 格不变（`t6-matrix-before-json` 的墙钟 36.56 秒），第 1 路没有增量；`t8-matrix` 的聚焦运行 57.3 秒、`t6-matrix-before` 44.0 秒（同一个 `-run`，后者另带 `-timeout=30m`；两者之间 Go 没有改，只记）。
- **第 1 路**：本机检查点 0 → 1 的 bootstrap 634.2 → 647.9 秒（+13.7，在 +30 之内）；`-p=1 -v` 的两路 448.1 / 642.2 秒只记时长。CI 上第 1 路 968.5 秒（80.7%）是 runner 的差（同一份 Go 在 P7 的 main 是 760.1），见 §5 与 §4.6 A ②。
- **e2e**：默认套件不加故事，594 条（`t1-default-list`、`t8-default-list`、`f25-default-list`），本机 build+e2e 283.9 / 287.5 秒；c12ff 让 C12 (review) 的两格各多等描述编辑器挂载的时间（约 0.25–0.4 秒），都在默认套件与 m4-cleanup 配置的 `review-boundaries.spec.ts` 里（`c12ff-default-file` 12 条 34.7 秒），对 CI 的两片可以忽略。F-25 的一格在 m6-acceptance（本机三引擎，CI 不跑）：整套 22 / 11 → 24 / 12 条，`f25-acceptance-all` 34.0 秒、`-webkit` 34.5 秒（检查点 1 的 `cp1-m6-acceptance` 33.3、`-webkit` 34.6），这一格每种引擎约 1.5 秒。h13ci 只给 H13 (page) 的“第一百行”一个断言 15 秒（默认 5 秒）：本机 1× 不到 1 秒就过，只在慢 runner 上多等，最坏多 10 秒。
- **web 单测**：P8 只在 T4 改了 20 个网页文件与 `K`（18 个读者的导入与名字、搬走的件本身与一个单测的注释；单测没有加格），`t4-test-web` 97.2 秒；检查点的 `make test-web` 都取 turbo 的缓存。CI 的 Unit 一步 651 秒（检查点 1）、46276683145 的 1088（被取消）/ 921 秒，与 P7 的 main 的 695 / 1063 秒之差都是 runner（同一份单测，§4.6 A ①）。

## 7. 交给 closeout 与 M8

**P8 合入之后 main 的样子**（spec §1）：M7 的五个领域照旧接通，产品行为与 P7 合入时相同（P8 没有改产品代码，§4.6 B.2）。`ReadFailure` 在 `C/components/common/read-failure.tsx`，规划、通知、收集箱与两种视图共用；删除规模的测试连同 M7 的五张表与两种删除任务一起量；H1–H21 每条有本次的接口、数据库与页面证据（§4.2），M3 交接 §3 以 §4.4 的表关闭；总体设计、plane-diff、前端改动清单与 README 没有 M7 之前的过时事实；八份输入交接的每个未结条款都有“处理结果（M7/P8）”；M8 有 `HO8/M7-closeout.md`。

**closeout 要做的**（`D:313`、spec §5 的“后续”；照 M6 收尾与 P7 由 P8 的 T1 补记的先例）：

1. **回填**（它的第一个 Task）：本记录的状态行与 §9（整审、修复轮、限定复审、终检 `fin` 与之前的两次 CI 失败已由 T14 写进 §9.1–§9.5；closeout 补最终分支 CI、noff、main CI、归档与 `cleanup.log`，以 GitHub 的作业接口与 `archive.py verify` 再核，同 P8 T1 的 `t1-p7-*`）；§2 里限定复审之后的文档提交的 sha；spec 的 A16 与状态行、plan 的状态行；设计 §14 的 P8 一行改“已完成”、链本记录；`FC` §3.1 的 M7 一行写 P8 的合入；`K:2` 的 phase 改 `M7/closeout`。
2. **八份输入交接的 `status: open` 改 `closed`**：`HO/M1-closeout.md`、`M2-closeout.md`、`M3-closeout.md`、`M4-closeout.md`、`M5-closeout.md`、`M6-closeout.md`、`M1-P2-trim-content.md`、`M1-P3-trim-platform.md`。每份的每个未结条款已有“处理结果（M7/P8）”（T11 `1d881445`；M3 §3 由 T13 `1a8ed948` 以 F-25 的核对关闭），转 M8 的写了 `HO8/M7-closeout.md` 的锚点；关闭之前逐份再 `grep` 一次有没有没写结果的条款（设计 §13 第 11 条）。
3. **设计 §13 十四条**：首次 noff 与 main CI 全绿之后逐条勾选，证据照 §4.3 的对照（“勾选”一列写 closeout 的各条）；第 12 条用 T14 的终检、整审与 CI，第 13、14 条用 closeout 自己的两次 noff 与归档。
4. **总体 §9.4 的 M7 一行**（`V0:758`，T10 之前的行号；今天在 `V0:772`，closeout 注）改“已完成”、设计抬头（`D:3-5`）改写；第二次 noff 与 main CI 全绿之后归档、清理。
5. **给负责人的最终报告**：带上 §4.6 的 B（收官报告的草稿），照 closeout 时的事实更新——负责人对 A 的决定若已给出，写进 [M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11)、[-25](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-25)，对 B.1 三件的决定写进 [M7-M8-24](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-24)、[-26](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-26)；连同 P8 与 closeout 的 CI 数一起报告。A（连同 web 作业第二次被期限取消）与 B.1 的三件（第 3 件即 F-22）主控已于 2026-11-29 在同一会话里以大白话报告负责人（§4.6），不等回答。
6. **M8 的 `HO8/M7-closeout.md`**（`status: open`，是 M8 的，closeout 不关）：负责人的决定写在 M7-M8-11、-24、-25、-26 下（-25、-26 写着“负责人的决定写在本条下”，-11、-24 的验收写着负责人定了之后照做、维持时在本条写明理由）；M7-M8-25 末行要的 P8 最终分支 CI 与合入后 main CI 的数补进去；T14 的整审若交出新的 M8 候选，并进同主题的条目（每个来源一行、各有验收），`t12-acceptance-count` 照样核。

**交给 M8**：[`HO8/M7-closeout.md`](../../M8-open-release/handoffs/M7-closeout.md) 的 27 条（118 个来源各有“何时验收”，M7-M8-03、-04 是原文转交）；[`HO8/M6-closeout.md`](../../M8-open-release/handoffs/M6-closeout.md) 的 M6-M8-01、-04、-05、-06、-07、-12、-13、-17、-22 与 [`HO8/M5-closeout.md`](../../M8-open-release/handoffs/M5-closeout.md) 的 M5-04、[M5-M8-06](../../M8-open-release/handoffs/M5-closeout.md#M5-M8-06) 的“处理结果（M7/P8）”（T12 `b9384cb5`；M5-M8-06 的一条是 h13ci 的根因，限定复审之后补；M6-M8-17 里 `test:m6-acceptance` 的一句由 T13 `1a8ed948` 照 F-25 更新）；[`HO8/M4-closeout.md`](../../M8-open-release/handoffs/M4-closeout.md#M8-06) 的 M8-06 第四条下 `web/packages/types/src/view-props.ts` 的七行死成员（§4.5）的“处理结果（M7/P8）”（修复轮补）。其中要负责人先定的是 M7-M8-11（web 作业的期限）、-24（两件产品取舍）、-25（第 1 路）、-26（已归档项目的状态）；M8 照负责人的决定落地。

## 8. 文档

P8 改的文档（产品行为没有变，plane-diff 没有新的行为差异，spec §6）：

- **T1 `de64afaf`**：P8 的 spec、plan 与预检 re-99；P7 阶段记录的状态行、§2 的 A13 与 §9 的补记（终检 fin3、fin3r，最终分支 CI，合并，main CI 两次 attempt，归档），P7 spec 的状态行与 A13，P7 plan 的状态行；设计 §12 的 P8 一行链 spec，§14 的 P7 一行改已完成、加 P8 一行（进行中）；`FC:206`（P7 的合入、P8 进行中）；`V0:758`（§9.4 的 M7 改“进行中”）；`K:2` 的 phase；本记录的骨架。
- **T10 `2f87b152`**（spec §2.10 的 32 行）：`V0` §3.2（`mark-all-read` 的真路径）、§3.4（工作项列表三者）、§5.2（43 张、`intakes` 不建、54 张）、§5.5（收藏的连带）、§6.2、§6.3、§6.6、§6.7；`PD`（42 / 54 / 43、`intakes` 一行、六行“随 M7”的残句（`PD:459`、`:466`、`:494`、`:507`、`:513`、`:533`）与 `verb` 一行（`PD:188`））；`FC`（视图的列表、分诊状态不加回、工作区标签目录、§3 末段、P5a–P7 的 44 行“已完成”、M7/P8 一处写明 T4 的改名与新路径，`FC:251`、`:255` 是当时的事实、不改）；README（协作（M7）一条、末句、M4/P16 一条、M7 的验收运行、删除规模的说明）。**第 6 行**：`V0` §6.2 的模块目录删去从没存在过的 `intake/`（收集箱在 `issue` 里，`D:167`），照实补上 `instance/`——这个模块自 M0 就有（实例的信息与时区列表，`6b81b0d6` 起，M2/P3a 扩），v0 §6.2 在 M7 之前一直漏列它；这是更早的漂移、不属 M7，P8 照 spec §2.10 第 6 行顺手补上。
- **T11 `1d881445`**：八份输入交接的“处理结果（M7/P8）”与四处缺口（R18）、M6-M7-03、-06、-08、-09；P7 spec §3 补记 1 的“M7/P8 更正”。
- **T12 `b9384cb5`**：新 `HO8/M7-closeout.md`（27 条）；`HO8/M6-closeout.md` 九条与 `HO8/M5-closeout.md` 的 M5-04 的处理结果。
- **T9 `45db4a6d`**：本记录 §2–§4。
- **代码里的注释与工具配置**（不是文档，列出备查）：T4 的 `K:2338` 的名单与 `K:2485` 的样例，F-24 的 `K`（`c79a6233` 删、`34bcc534` 撤回，F-26），F-27 的 `K:2338`（`82f0ca2a` 放回 T4 拿掉的 `cycles/read\-failure`、`planning/read\-failure` 两项守卫），F-28 的 `K` 四个守卫样例（`96aa9dad`，`common/read-failure` 的样例自此在 `K:2489`），F-25 的 `e2e/playwright.m6-acceptance.config.ts` 头注释，h13ci 在 `h13-workspace-list-page.spec.ts:338-341` 写量到的数的注释（`3acb8e31`）。
- **T13 `1a8ed948`**：本记录的状态行、§1、§2 的三行与 A11、A15、§3 的 F-25、§4.1 的一句、§4.2 的 H12、§4.3 的第 9 条、§4.4（筛选按钮一条、调用方表的窄屏一行与末段）、§4.6、§5–§8；`HO/M3-closeout.md` §3 的“处理结果（M7/P8）”与文末的汇总（窄屏筛选按钮以 F-25 的核对关闭，§3 就 P8 而言关闭，`status` 照旧 open 到 closeout）；README 的“M7 的验收运行”加一句 `test:m6-acceptance` 另跑 M7 的 `H12 (acceptance)`（每种引擎 12 条）；`HO8/M6-closeout.md` 的 M6-M8-17 里“M7 没有加核对……仍是六个文件 11 条”改为 F-25 之后的七个文件 12 条。后两处是 F-25 留下的过时事实：spec §2.10 第 31 行为 T3 若加验收文件预先写了“条数与标题跟上”，F-25 是同一种情形。
- **修复轮 `7cf8c028`**（与 F-27 的 `82f0ca2a` 在本记录与 spec 各一句）：11 个文件，逐条见 §9.2。
- **限定复审之后的文档提交**（§9.3）：本记录的状态行、§2（T14 修复轮一行的三个提交、h13ci 与限定复审之后两行、A15、A16）、§3（开头的四个测试文件、F-27 的提交、F-28、h13ci）、§4.3 的第 12 条、§4.6（已报告负责人、A ① 的第二次取消、A ② 的映像写法、B.2 的 P8 一行）、§5、§6、§7、本节与 §9.2–§9.5；plan 的状态行（F-22–F-27 与之后的提交）；`FC:331` 的内容与来源列（F-27、F-28）；`V0` §6.7 的任务表（F-28 的 n6）；`HO8/M7-closeout.md` 的 M7-M8-11（第二次取消与 46276683145 的数）、M7-M8-20（h13ci 的交叉引用）与 M7-M8-24 引 spec §7 的行号（n1：`:377` → `:378`）；`HO8/M5-closeout.md` 的 M5-M8-06 的“处理结果（M7/P8）”（h13ci 的根因与数，不关闭）。
- **没有改的**：设计抬头、§13 的勾选与总体 §9.4 的“已完成”（closeout）；spec 与 plan 的 §4 勾选（closeout 的回填）；spec 的正文与状态行（F-28、h13ci 不改 spec 的写法，§3；spec `:327` 末句“`K` 的改动只剩 §2.1 的 phase 与 §2.4 的名单、样例”写在 F-27 之前，顺着读到下一条 F-27 不矛盾，限定复审 ob 说可加半句，没有加）。
- **检查**：`t13-doc-links`（`doc-links.py`）0 断链；`t13-keywords`（`node tools/keywords.mjs`）82 条规则、3 个例外、无命中。限定复审之后的文档改完：`wrap-doc-links`、`wrap-keywords-final`（在文档提交之前的工作树上跑，结果见台账，§9.3 末）。

## 9. 审查与集成

（T14 写整分支审查、修复轮、限定复审、终检 `fin` 与最终分支 CI 之前的 CI 失败；合入之后的 main CI 与修复分支由修复分支写进 §9.6；最终分支 CI、合并、main CI、修复分支的门禁与 CI、归档与清理已由 closeout 的 T1 回填，§9.7。）

### 9.1 整分支审查

2026-11-29，没有参与 P8 的新会话只读审查 `a8cb2c80..1a8ed948`（15 个提交；T14 的 `final.sh fin` 与最终分支 CI 之前），原文在台账 `review-whole-branch.md`（R1）。结论 **修正后可合并**：严重 0、重要 1、次要 14、观察 16。代码与测试（T4、T5、c12ff、F-25）没有发现缺陷；文档与交接抽查 160 余条事实，错的是行号差一行、数差一位一类；八份输入交接没有漏结的条款，M8 交接 27 条、118 个来源各有验收，两条原文转交逐字节相同。唯一的重要是 I1：F-24 删去的 18 条路径是 `project-address-route` 有意留的防复活守卫。

### 9.2 修复轮

主控对 I1 取做法 A（恢复，裁定 F-26），次要 14 条照审查的修法全改，观察里一句话能改实的照收。三个提交：`34bcc534`（`git revert c79a6233`，只动 `K`）、`7cf8c028`（文档，11 个文件）与 `82f0ca2a`（F-27：`K` 一行，连同本记录与 spec 各一句）。

| 发现 | 修法 |
|---|---|
| I1 F-24 删了防复活的守卫 | F-26：`34bcc534` 撤回 `c79a6233`（18 条路径与 16 个样例恢复，T4 的 `common/read-failure` 一项仍在）；§1、§2、§3、§4.6 B.2、§8 与 `FC` 两处改为“`c79a6233` 删、`34bcc534` 撤回” |
| m1 “21 个网页文件” | §4.6 A ① 与 §6 改为 20 个网页文件（§6 另写 `K`） |
| m2 映像只核了 server 两路 | 新收据 `fr-cp1-images`（检查点 1 五个作业）与 `fr-p7-main-images`（P7 main attempt 1 三个作业），都是 `ubuntu-24.04`、`20261122.23.1`；§4.6 A ①、§5 写明核了哪几行 |
| m3 分路记录的行号 | §4.6 A ② 的 `:33` → `:32`、`:32` → `:31` |
| m4 B.2 的 P6b 少 `e86d1aff` | P6b 一行加修复轮的局部 L!（`P6b-web-workspace-views-review.md:105`） |
| m5 “P8 没有 L!” 的口径 | §3 开头与 B.2 的 P8 一行写明只算产品代码，照 P6b、P7 的口径列出测试一侧的 c12ff（M4 的故事）与 F-25（M6 的 m6-acceptance 配置） |
| m6 F-22 的告知时间 | §4.6 的引言、A15 与 §7 第 5 条：B.1 第 3 件与 A 一起现在报告负责人（决定仍可在 closeout 给）；主控报告之后在台账记一行（T14） |
| m7 别的故事里同一隐患 | `HO8/M6-closeout.md` 的 M6-M8-13 末尾点名 `i8-sub-issues.spec.ts:110-113`、`i10-links.spec.ts:48-51` 与 `git grep` 得到的另四个候选，注明各在哪些配置与引擎里跑；不修。写手对审查的一处更正：审查说默认配置在 firefox 里也跑这六个故事，不准——`e2e/playwright.config.ts:36-38` 的 firefox 只跑 A4 (page) 与静态资源守卫，照实写进 M6-M8-13（台账 `progress.md:183`；限定复审 oc 核过属实） |
| m8 `PD:543` | “工作区范围的搜索属 M7” → “v0 不做：M7 设计 §1、§15 D4” |
| m9 `V0:184` | 加“`listWorkspaceIssues` 只答平面页（分组参数 422，M7 设计 §3.7）” |
| m10 `HO8/M7-closeout.md:10` 的名单 | 加 M6-M8-01、-06，共九条 |
| m11 `HO/M3-closeout.md:185` | “一条” → “三处”并各给链接（M7-M8-23、M7-M8-15、M6-M8-22）；第 4 节小结指向 M6-M8-22 |
| m12 七行死成员在 M8 一侧没有落字 | `HO8/M4-closeout.md` 的 M8-06 下加“处理结果（M7/P8，第四条）”，点名七行与验收；§7 的“交给 M8”列上 |
| m13 “其后只改 `K` 与文档” | `HO/M1-closeout.md` 的 oxlint 一条与 §2 的 A8：之后改到的三个 e2e 文件与两份提交后的 lint 收据，HEAD 上 699 个 |
| m14 spec 没有跟上 F-22–F-25 | spec §3 末加“实施中的更正”（F-22：第 17 条分成 M7-M8-26、-27，27 条；F-23 → F-24 → F-26；F-25），A1–A15 勾上，spec 与 plan 的状态行改“实施完成，待终检与集成”；`HO8/M7-closeout.md:10` 改引 §3 |
| （审查之外）T4 拿掉的两项守卫 | 写手的探针 `fr-probe-t4-guards`（正则的迭代组与规划组各加回 `read\-failure`，`keywords.mjs` exit 0，restored=yes）报告主控；主控裁定 F-27、放回两项（`82f0ca2a`，§3），spec `:329` 加一条更正，收据 `fr2-keywords`、`fr2-format` |

照收的观察：o1（§2 的 A5 写明邻域那一支没有产品侧的变异）、o3（`t5-scale-1` 6.45、`t9-story-counts` 0.2 秒）、o4 与 o5（§4.2 的引言：`TestIssueListScale` 在逐例表里是 SKIP；失败路径的变异在各段的阶段记录）、o8（§8 写六行“随 M7”的残句；`K:2485` 在撤回之后又是样例的行号——F-28 之后移到 `K:2489`，§3）、o11 的前半（spec `:167` 的 P5a → P2a）、o12（`HO8/M7-closeout.md` 三处只引台账的来源加 §3、§4.6、§5 作入库的出处）、o13（§7 第 6 条的措辞照 -11、-24、-25、-26 的原文）、o14（`state.store.ts:114-121`，`HO8/M7-closeout.md` 两处与 spec 两处）、o15（B.1 第 1 件与 B.3 的 P2b 照原话）。不改的：o2（F-25 的 RED 是测试自己反写的、三个产品侧变异打的是名字与 `aria-expanded`，§3 的 F-25 一条已照实写）、o6（远端与 §5、§9 的更新随 T14 的推送）、o7（设计 §14 的 P8 一行由 closeout 回填）、o9（总体 §6.7 任务表的漏列是 M7 之前的漂移，不在 spec §2.10 内，`asset.cleanup` 是不是“未完成上传的清理”没有核——限定复审的 n6 指出它没有去处，F-28 就地补上，§3、§9.3）、o10（审查者自己写“可不改”）、o11 的后半（`rulings.md` 是主控的台账，F-24 已由 F-26 作废）、o16（审查者自己的命令）。

检查：`fr-keywords`（撤回之后的 `node tools/keywords.mjs`）exit 0；`fr-format`（根的 `check:format`，覆盖 `tools/`）exit 0；`fr-cp1-images`、`fr-p7-main-images` exit 0；文档改完之后 `fr-doc-links-final`（`doc-links.py`）与 `fr-keywords-final` 在 `7cf8c028` 之前的工作树上跑，A3 的一处括注改在它们之后，照规矩换标签重跑 `fr-doc-links-final-r2`、`fr-keywords-final-r2`，都 exit 0（台账 `progress.md:196`）。F-27 的 `fr2-keywords`、`fr2-format`、`fr2-keywords-docs` 与 `fr2-doc-links`（254 份文档、2899 个相对链接、610 个带锚点、0 断链）都 exit 0；限定复审核过它们跑的 `K` 与文档就是 `82f0ca2a` 的。

### 9.3 限定复审

2026-11-30，没有参与 P8 与修复轮的新会话只读复审修复轮的三个提交（`1a8ed948..82f0ca2a`：`34bcc534`、`7cf8c028`、`82f0ca2a`，12 个文件 +126 −70，非文档的只有 `K`），原文在台账 `review-limited.md`；复审期间 `final.sh fin` 在同一工作树里跑，复审没有动受控文件。结论 **修正后可合并**：严重 0、重要 0、次要 6、观察 5。I1 修好了，F-27 也对：复审把 `K` 的正则在各版本上完全展开，基线管的 322 条路径（303 个活文件、19 条守卫）在 `82f0ca2a` 全部仍管，另多管 `common/read-failure` 一条；m1–m14 的文字逐条对过 HEAD 与收据，例外是 m5 的数（n4）与 m6 的“已报告”没有记录（n5）；修复轮自己带进来的错两处（n1、n2）。主控的处理（台账 `progress.md:200`，F-28 在 `rulings.md`）：

| 发现 | 处理 |
|---|---|
| n1 `HO8/M7-closeout.md:327` 引 spec §7 的 `:377` | `82f0ca2a` 在 spec `:329` 加了 F-27 一条，“三件产品取舍”落到 `:378`；改为 `:378`（本轮不改 spec，行号不再移） |
| n2 F-27 与 `82f0ca2a` 没有传到各处 | 状态行改 F-1–F-28、F-22–F-28；§2 的修复轮一行列 `34bcc534`、`7cf8c028`、`82f0ca2a` 并写 F-27，另加 h13ci 与限定复审之后两行；§8 加 F-27、F-28 的 `K` 与 h13ci 的注释；§9.2 改“三个提交”、加 F-27 一行与四个 `fr2-*` 收据，三处“本提交”改为 `7cf8c028`；plan `:3` 改 F-22–F-27 并写明之后的 F-28、h13ci 不改 spec 的正文；`FC:331` 的内容与来源列加 F-27、F-28。c12ff（`8a932434`）与 h13ci（`3acb8e31`）同样写进状态行、§2、§3（h13ci 一条照 c12ff 的写法引台账的行） |
| n3 放回的两项守卫没有样例 | F-28 取做法 A：四项没有样例的守卫各补一个 hit 样例（`96aa9dad`，§3）；`wrap-guard-samples`、`wrap-keywords`、`wrap-format`、`wrap-lint-web` 都 exit 0 |
| n4 “测试一侧两处”数错 | §3 开头与 §4.6 B.2 的 P8 一行列四个文件：实施中裁定的 c12ff（M4 的 `review-boundaries.spec.ts`）、F-25（M6/P8 的 m6-acceptance 配置），spec 定的 T5（M4/P1 的 `issue_scale_test.go`，R2）、T4（M6/P6b 的 `preferences-reread.test.tsx:8` 的注释）；c12ff 与 h13ci 之后重数，h13ci 改的 H13 (page) 是 M7 自己的（P6b），仍是四个 |
| n5 “已报告负责人”没有记录，第二次取消的数没有写 | 主控 2026-11-29 在同一会话里告诉了负责人 A 的 ① ② ③ 与可选做法、web 作业第二次被期限取消与 B.1 的三件（第 3 件即 F-22）（台账 `:200`）；§4.6 的引言与 A ①、§5、A15、§7 第 5 条与 `HO8/M7-closeout.md` 的 M7-M8-11 写进 46276683145 两次 attempt 的数，以 GitHub 的作业接口与作业日志再核（`wrap-ci-a1`、`wrap-ci-a2`、`wrap-ci-logs`） |
| n6 o9 没有去处 | F-28：不交 M8、就地补——先核代码，`V0` §6.7 补 `asset.delete_scope`、`asset.cleanup`（M5/P2）与 `planning.freeze_cycles`（M6/P4），`:532` 的“未完成上传文件……仍由所属后续阶段接入”核实已过时、照实改（§3） |

观察：oa 照收（§4.6 A ② 的映像改写成 `ubuntu-24.04`、`20261122.23.1` 并写明出处）；ob 照收一半（§3 的 F-23 → F-26 一条末句加半句，spec `:327` 不改，§8）；oc 照收（§9.2 的 m7 一行写上写手对整分支审查的一处更正）；od 即本轮的回填（§5 的 46276683145、§9.4 的 `fin`、本节与 §9.5）；oe 是复审者自己的命令与一次误写，无事可做。不需要再复审（复审 §1）。

检查：本轮的文档改完之后，`wrap-doc-links`（`doc-links.py`）与 `wrap-keywords-final`（`node tools/keywords.mjs`）在文档提交之前的工作树上跑，结果见台账（`progress.md` 的 wrap 一节）。

### 9.4 终检 `fin`

主控在 `82f0ca2a`（F-27 之后、h13ci 之前）跑 `final.sh fin`（2026-11-29T15:50:02Z 起，约 51 分钟），与限定复审并行（台账 `progress.md:202`）。24 个收据都 exit 0、HEAD 都是 `82f0ca2a`、`inputs_unchanged` 都为真：

- 七项：`fin-gen-check` 4.5 秒、`fin-lint-go` 1.9、`fin-test-shard0` 594.5（bootstrap 465.0）、`fin-test-shard1` 650.3（bootstrap 644.7，检查点 0 的 634.2 + 10.5，在 +30 之内）、`fin-lint-web` 5.8、`fin-knip` 2.7、`fin-test-web` 0.5（turbo 全缓存）、`fin-build-e2e` 294.6（594 过）。
- 八个页面配置，chromium 与 firefox 一起、WebKit 单独 `--workers=2`：m7-pages 202 过、WebKit 100 过 1 跳（H8 测试 A，写明的原因）；m6-acceptance 24 / 12（F-25 之后）；m6-pages 90 / 45、m4-list 28 / 14、m4-filters 44 / 22、m4-detail 88 / 44、m4-collaboration 86 / 43、m5-content 42 / 21，与检查点 1 相同；没有重试与 flaky。

**`fin` 之后改了什么**（`git diff --stat 82f0ca2a..` 在文档之外只有两个文件）：

- h13ci `3acb8e31`：H13 (page) 的一个断言给 15 秒（`toHaveCount(100)` → `toHaveCount(100, { timeout: 15_000 })`）与 4 行注释，断言本身不变；
- F-28 `96aa9dad`：`K` 的四个守卫样例；
- 文档：限定复审之后的文档提交（只改 `docs/`）。

产品代码、Go 与其余的测试自 `82f0ca2a` 没有变。覆盖这些改动的收据：h13ci 的运行（`h13ci-e2e-lint`、`-r2`，`h13ci-story-green-8x`、`-green-6x`，`h13ci-story-chromium`、`-r2`，`h13ci-m7pages`、`-webkit`，`h13ci-default-list`，变异 `h13ci-mut-limit-99`，提交后的 `h13ci-e2e-lint-head`；§3）；`wrap-*`（`wrap-guard-samples`、`wrap-keywords`、`wrap-format`、`wrap-lint-web`——`make lint-web` 含关键词与各包的 tsc、lint、format——与文档改完之后的 `wrap-doc-links`、`wrap-keywords-final`）；最终分支 CI 在最终候选上跑全部（server 两路、web、e2e 两片）：46290506827 attempt 1 五个作业全绿（closeout 回填，§9.7）。`fin` 不重跑：Go 与页面配置不读 `K` 的样例，h13ci 只放宽一个故事的一个期限，这个文件已在默认配置与 m7-pages 三引擎上跑过。

### 9.5 最终分支 CI 之前的 CI 失败

T13 之后、最终候选之前，分支 CI 46276683145（`1a8ed948`）红了两次，都照 CI 的规矩先定根因（台账 `progress.md:173`、`:199`、`:201`；GitHub 上的数以 `wrap-ci-a1`、`wrap-ci-a2`、`wrap-ci-logs` 再核）：

1. **attempt 1 的 web 作业在 20 分钟期限被取消**（1216 秒：Lint 98 秒，Unit tests 一步在 1088 秒时被取消、没有跑完）。根因是 runner 慢：自检查点 1（`c79a6233`，同一份网页代码：Lint 57 / Unit 651）以来 P8 没有改网页的代码，两步同比约 1.7 倍，映像同为 `ubuntu-24.04`、`20261122.23.1`——照 P5b 的判别法，两步同比例是 runner，不是单测涨了。这是 web 作业第二次被期限取消（第一次是 P7 的 main 46238411215）。负责人定期限之前的规矩（M7-M8-11 的第一行）是只重跑失败的作业一次并报告负责人：attempt 2 的 web 1050 秒（Lint 86 / Unit 921）过，越过 960 秒的报告线；负责人 2026-11-29 已知悉（§4.6）。期限与拆分仍是负责人的（§4.6 A ①，M7-M8-11）。
2. **attempt 2 的 e2e (1) 在 H13 (page) 失败**（作业 1131 秒，1 败 301 过；e2e (2) 297 过）：一百行故事的“第一百行” `toHaveCount(100)` 5 秒内收到 0。故事 P6b 起没改、之前从没失败，不按间歇重跑；主控读 CI 的 trace 之后派实施者限时查根因（h13ci，§3）：一百条刚建成的行由 `isIssueNew` 整行先画，第一次绘制是一个长任务（Headless UI 的整文档扫描、`useTranslation` 的克隆在其中），慢 runner 上越过了默认的 5 秒；产品照设计（M4 的共用布局与第三方库，冻结并进 [M5-M8-06](../../M8-open-release/handoffs/M5-closeout.md#M5-M8-06)），`3acb8e31` 只给这一个断言有依据的 15 秒，8× 降速 3/3、6× 5/5 与三引擎都过。

包含 h13ci 与 F-28 的最终候选 `586a25b1` 的推送、最终分支 CI（46290506827 全绿）、合并与 main CI 见 §9.6，作业与步的数已由 closeout 回填在 §9.7。

### 9.6 合入之后的 main CI 与修复分支

P8 以 `--no-ff` 合入 main 为 `7b57d581`（父 `a8cb2c80`、`586a25b1`；最终分支 CI 46290506827 第一次全绿：web 814，server (1) bootstrap 915.4 秒 = 76.3%）。main CI 46294025580 两次都红：attempt 1 的 web 作业在 1200 秒被 20 分钟期限取消（Lint 96 / Unit tests 1055 秒，约 1.5 倍的慢 runner，M7 期间第三次）；重跑失败的作业一次，attempt 2 的 web 1176 秒过、e2e (2) 过，e2e (1) 在 H17 (page) `:247` 的 Ctrl/⌘ 点击失败（30 秒内没有 `page` 事件）。合并的 CI 失败、重跑也不过——照负责人的规矩停下报告。负责人 2026-11-30 定：① H17 查根因再修，在修复分支 `codex/m7-p8-cifix` 上修好、合入 main、重跑 main CI，期间暂停归档、清理与收官；② web 作业的期限由 20 改为 25 分钟（只改 `ci.yml` 的 `timeout-minutes`）。

修复分支（基线 `7b57d581`，台账 `P8-cifix`）：`1f35fd8d` 期限改 25 分钟；`6f26acd8`（h17ci）——根因是 Playwright 1.63 要等新页面的非初始 `Page.frameNavigated` 才报告 `page` 事件，Chromium 153 在 renderer 慢时偶尔不给 Ctrl/⌘ 打开的后台标签页发这个事件（CI 的 trace 里新标签页其实开了、270 个请求；本机 6× 降速 80 次缺 7 次，正是缺这一事件的 7 个），点击没有丢、产品照 P7 spec 2.9；故事改看页面自己的信号（`clickPrevented`），4× 降速改前 3/6 败、改后 10/10，6× 6/6，m7-pages 三引擎过，变异 `h17ci-mut-modifier-peeks-r2` 在 `:335` 杀；交 M8 的见 [M7-M8-20](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-20) 的最后一条，期限的处理结果见 [M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11)。修复分支的门禁、分支 CI、合并与 main CI 已由 closeout 回填，见 §9.7。

修复分支的分支 CI 46394460959（`af0cd5e9`）：server 两路绿，web 的 Unit tests 在分诊的 `triage.test.tsx` 三格失败（`fake-intake-page.tsx:207` 菜单里没有“取消暂缓”）。根因是测试数据的日期到期，不是计时或渲染的竞态（主控先推断的 rAF 经控制变异否定）：fixture 的假时钟从机器的真实日期起走，测试的 `snoozed` 暂缓到 2026-11-30，这一天起按产品规则算待处理；main CI 46294025580 attempt 2 的单测在 11-29 跑、过，修复分支的在 11-30 跑、败。修复 `0e03b1b2` 把 fixture 的假时钟固定在 2026-11-25 15:10（收据 `tf-red-head` 3/14 败 → `tf-green-head` 14/14，`tf-mut-clock-before`/`-at` 在暂缓到期的那一刻翻转，`tf-stress-50` 50/50，日期移到 2025–2031 全 web 应用 662 个文件都过）；交 M8 的见 [M7-M8-07](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-07) 的最后一条（含 turbo 只按输入缓存测试、看不见日期炸弹）。

### 9.7 最终分支 CI、合并、main CI、修复分支与归档

（closeout 的 T1 回填，2026-11-30。数取自收尾台账 `.superpowers/sdd/M7-closeout/` 的收据，都 exit 0：GitHub 的作业接口与作业日志只读（`t1-p8-ci-jobs`，原件在台账 `ci-p8/`；`t1-p8-ci-logs-r2`——第一次的 `t1-p8-ci-logs` 因 `gh` 拒绝输出带终端转义的日志 exit 1、没有取到数，换标签加 `--allow-escape-sequences` 重跑），`git rev-parse`（`t1-merge-tree`）与 `git log`（`t1-commits`），cifix 台账的门禁收据（`t1-cifix-gates`），两份归档的 `archive.py verify`（`t1-p8-archive-verify`、`t1-cifix-archive-verify`）与 `cleanup.log`、清单（`t1-cleanup-logs`）；与 P8 台账 `progress.md:235-239`、cifix 台账 `:29-31`、`:53-60` 逐数相符。作业的秒数是起止之差；括号里的百分比是 bootstrap 占 `go test` 期限 1200 秒的比例。）

**最终候选与最终分支 CI**。最终候选是限定复审之后的文档提交 `586a25b1`（§2；终检 `fin` 之后只改了 h13ci 的一个断言、`K` 的样例与文档，§9.4）。推送之后的分支 CI 46290506827（2026-11-29T17:36Z 起）attempt 1 五个作业第一次全绿（下表第一行），没有重跑：server (0) 141432803524、server (1) 141432803318、web 141432803589（17:36:06Z–17:52:25Z），e2e (1) 141437498808、e2e (2) 141437498817（17:52:27Z–18:11:55Z）。

**合并**。`7b57d581`（`7b57d5815ac4efbdf2e7e08122e7e9356ff05f21`）：双父 `a8cb2c80`（P7 的 noff）、`586a25b1`，树 `8fe91f0b` 与 `586a25b1` 的相同（`t1-merge-tree`）；提交于 2026-11-29T18:13:37Z。

**合入后的 main CI 46294025580**。attempt 1（18:13:49Z 起）：server 两路绿（141443808130、141443808091）；web 141443807910 在 1200 秒被 20 分钟期限取消（18:13:51Z–18:33:51Z，Lint 96 / Unit tests 1055——同一份网页代码在最终分支 CI 是 66 / 701，约 1.5 倍的慢 runner；web 作业在 M7 期间第三次被期限取消）；e2e 跳过。照规矩只重跑失败的作业一次：attempt 2 的 web 141450299194 1176 秒过（Lint 95 / Unit 1035，期限的 98%），e2e (2) 141455963556 928 秒过，e2e (1) 141455963604 1017 秒失败于 H17 (page)（`h17-recent-visits-page.spec.ts:247`：Ctrl 点首页“最近”里的一项，30 秒内没有新标签页的 `page` 事件）；server 两路沿用 attempt 1 的作业。合并的 CI 失败、重跑也不过——照负责人的规矩停下报告（P8 台账 `progress.md:238`），归档、清理与收官都暂停。

**负责人 2026-11-30 的两项决定**（§9.6、设计 §15 G）：① H17 查根因再修，在修复分支上修好、合入 main、重跑 main CI，期间暂停归档、清理与收官；② web 作业的期限由 20 改为 25 分钟（只改 `ci.yml` 的 `timeout-minutes`）。

**修复分支 `codex/m7-p8-cifix`**（基线 `7b57d581`，台账 `P8-cifix`）的五个提交（`t1-commits`；`7b57d581..38b583d4` 8 个文件 +54 −42，没有产品代码）：

- `1f35fd8d` ci：web 作业的 `timeout-minutes` 20 → 25（注释写明三次取消与负责人的批准）；
- `6f26acd8` test（h17ci）：`e2e/fixtures/home-pages.ts` 与 `h17-recent-visits-page.spec.ts`，Ctrl/⌘ 点击改看页面自己的信号（§9.6）；
- `af0cd5e9` docs：M7-M8-11 的处理结果、M7-M8-20 的一条与 §9.6；
- `0e03b1b2` test（triageflake）：`fake-intake-page.tsx`、`triage.test.tsx`、`root.embed.test.tsx`，fixture 的假时钟固定在 2026-11-25 15:10（§9.6）；
- `38b583d4` docs：§9.6 与 M7-M8-07 的 triageflake。

**修复分支的 CI 与本机门禁**（cifix 台账 `progress.md:30-31`、`:53-58`；门禁收据 `t1-cifix-gates`）：

- 推送 `af0cd5e9`：分支 CI 46394460959（09:51Z 起）attempt 1 的 server 两路绿（141764802966 902 秒、141764802981 803 秒），web 141764802354 732 秒失败于 Unit tests（Lint 63 / Unit 646）——分诊的 `triage.test.tsx` 三格，根因是测试数据的日期到期（triageflake，§9.6）；e2e 跳过。与它并行的本机门禁 `cifix-g`（HEAD `af0cd5e9`）：gen-check 6.3 秒、lint-go 6.4、test-shard0 588.5 都 exit 0；test-shard1 只有日志、末行 `make: *** [test-shard] Terminated: 15`、没有收据——46394460959 的 Unit tests 失败、要改代码之后，主控“停掉在跑的 gates.sh cifix-g（结果作废）”（cifix 台账 `:31`）。这一轮作废，不作证据。
- 推送 `38b583d4`：分支 CI 46400611228（10:30Z 起）attempt 1 五个作业第一次全绿（下表），web 957 秒是 25 分钟期限的 63.8%。本机：`cifix-g2`（`38b583d4`）gen-check、lint-go 0，test-shard0 exit 2（613.3 秒；82 个顶层 FAIL 都是 pgtest 起 postgres 容器失败，testcontainers 的 “invalid port”，M6-M8-05 的签名，cifix 台账 `:55`），照负责人 2026-11-18 的规矩换前缀重跑一次；`cifix-g3`（`38b583d4`）8 个收据 7 个 exit 0——gen-check 4.3 秒、lint-go 1.6、test-shard0 601.2（bootstrap 470.8）、test-shard1 650.1（bootstrap 645.0，P8 检查点 0 的 634.2 + 10.8，在 +30 之内）、lint-web 3.3、knip 3.5、test-web 0.5（turbo 的缓存重放；网页单测的实跑是 triageflake 的 `tf-test-web`——web#test 116.9 秒，cifix 台账 `:53`——与 46400611228 的 Unit 831 秒）——build-e2e exit 2（298.4 秒，593 过 1 败：F11 (page) 的 `ERR_ABORTED GET /api/v0/assets/…/content`，M6-M8-07 的签名），只重跑该文件一次，`cifix-g3-f11` exit 0（7 过）。

**合并与 main CI**。`d7f0a840`（`d7f0a840129d3019e21db7b2ed7ca1d6e4188bcf`）：双父 `7b57d581`、`38b583d4`，树 `892035cc` 与 `38b583d4` 的相同（`t1-merge-tree`）；提交于 2026-11-30T11:08:10Z。main CI 46406483846（11:08:22Z 起）attempt 1 五个作业第一次全绿，没有重跑：server (0) 141806055004、server (1) 141806055367、web 141806055289（11:08:24Z–11:21:52Z），e2e (1) 141813402068、e2e (2) 141813401942（11:21:54Z–11:38:04Z）；web 796 秒是 25 分钟期限的 53.1%，是 25 分钟之下 main 的第一个数（[M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11)）。

| 运行 | server (0) 作业 / Test / bootstrap | server (1) 作业 / Test / bootstrap | web 作业（Lint / Unit） | e2e (1) 作业（E2E） | e2e (2) 作业（E2E） |
|---|---|---|---|---:|---:|
| 分支 46290506827 attempt 1（`586a25b1`，最终候选） | 805 / 677 / 494.2 | 979 / 941 / 915.4（76.3%） | 814（66 / 701） | 1168（1037） | 885（756） |
| main 46294025580 attempt 1（`7b57d581`） | 837 / 695 / 498.6 | 794 / 768 / 746.9（62.2%） | 1200 被 20 分钟期限取消（96 / 1055） | 跳过 | 跳过 |
| main 46294025580 attempt 2（只重跑失败的作业） | 同 attempt 1 | 同 attempt 1 | 1176（95 / 1035） | 1017（900）失败：H17 (page) | 928（829） |
| 分支 46394460959 attempt 1（修复分支，`af0cd5e9`） | 902 / 749 / 515.0 | 803 / 778 / 756.4（63.0%） | 732 失败于 Unit tests（63 / 646） | 跳过 | 跳过 |
| 分支 46400611228 attempt 1（修复分支，`38b583d4`） | 969 / 800 / 547.6 | 947 / 917 / 888.7（74.1%） | 957（80 / 831） | 787（692） | 1013（903） |
| main 46406483846 attempt 1（`d7f0a840`） | 808 / 679 / 491.5 | 794 / 758 / 736.9（61.4%） | 796（65 / 683） | 819（688） | 970（863） |

- 十个 server 作业（每个运行的两路，46294025580 取 attempt 1）都在 runner 映像 `ubuntu-24.04`、`20261122.23.1` 上（作业日志里 `Image:` 一行与紧随其下的 `Version:` 一行，`t1-p8-ci-logs-r2`）；bootstrap 取自日志的 `ok … internal/bootstrap` 一行：494.193 / 915.353、498.565 / 746.861、514.969 / 756.442、547.582 / 888.660、491.546 / 736.904 秒。
- **线**：第 1 路的 bootstrap 在这五次里是 62.2%–76.3%，都没有越过八成的报告线（检查点 1 的 80.7% 见 §5、§4.6 A ②）；web 作业在 20 分钟之下 814、1200（取消）、1176 秒，在 25 分钟之下 957、796 秒；e2e 两片都在 20 分钟之内。五次运行都没有排队停滞。

**归档与清理**（`t1-cleanup-logs`；再核 `t1-p8-archive-verify`、`t1-cifix-archive-verify`）：

- `M7-P8-integration-20261130`（主目录的 `.superpowers/sdd/` 下，git 排除；P8 的 worktree 里 ignored 的证据 18 个根，台账 `P8-closeout-evidence/` 在其中，清单的 head `586a25b1`）：5802 个文件、1,022,772,748 字节、7161 个成员、unknown 0，清单 sha256 `f5789374…eb55d`（1,737,128 字节）。
- `M7-P8-cifix-20261130`（修复分支的 worktree，18 个根，台账 `P8-cifix/`，清单的 head `38b583d4`）：620 个文件、370,093,210 字节、927 个成员、unknown 0，清单 sha256 `778e555c…7f78`（186,112 字节）。
- `cleanup.log`：P8 于 2026-11-30T11:39:54Z——分支 head `586a25b1` 含于 main 与 origin/main（都是 `d7f0a840`），远端分支也含于 origin/main；worktree 干净之后删除，本地分支 `codex/m7-p8` 删除，远端分支删除之后 `ls-remote` 为空；清理之后的 verify 与上面的数相同。修复分支于 11:40:12Z 同样清理（`codex/m7-p8-cifix`，head `38b583d4`），之后只剩主目录在 main。
- 收尾以 `archive.py verify` 再核两份，数与各自 `cleanup.log` 的末行逐字相同——这就是清理之后的再核（M6 收尾的 T1 对 P8 的做法）。

P8 与修复分支到此完成；设计 §13 的勾选、八份输入交接的关闭与总体 §9.4 由 M7 的收尾做（[收尾 spec](../specs/closeout.md)）。
