# M8 / P6：完整的对等验收

> 状态：起草（2026-12-11），待预检。基线 main `8439bdcf`（`8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`，P5 的合并，父 `8308569d`、`f8ccba41`），main CI 48673620241 attempt 1 七个作业全绿（server 838 / 694 / 627 秒，bootstrap 355.754 / 639.650 / 569.582；web 443 / 625；e2e 1203 / 958，都在映像 20261129.29.1）。设计见 [M8 设计](../M8-design.md) §1.1 的“对等”（`:23`）、§2 的 K17（`:48`）、§9 的余量（`:362-378`，P4–P6 一行 `:372`）、§10 末行（`:398`）、§12 的 P6 一行（`:458`）与“P6 的分母与机械检查”（`:470`）、§14（`:525`；起草时改为“进行中”）；§13 的对等一格（`:496`）；§15 没有约束本段的决定（C4 维持，负责人 2026-12-10）。交来的是 P5 的 T1（[P5 阶段记录](../reviews/P5-correctness-review.md) §9 的引言、`A/progress.md` 末三行“交 P6 T1”与限定复核一行）。设计的内联修订见 §3 R1（都是行内改，`D` 前后都是 771 行）。起草的核对记在台账 `PR` 的“起草”一节，起草的收据以 `draft-` 开头（`draft-census`、`draft-margin-dry`、`draft-margin-est`、`draft-shards`）。

缩写：`D` = M8 设计；`V` = 总体设计 `docs/v0/v0-design.md`（§8.2 在 `:678-712`）；`E` = `e2e`；`ES` = `e2e/stories`；`EA` = `e2e/fixtures/assert`；`SV` = `server/internal`；`BS` = `SV/bootstrap`；`L` = 本段台账 `.superpowers/sdd/M8-P6-parity/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P6-parity-review.md`（T1 建）；`SR5` = P5 阶段记录；`A` = P5 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P5-integration-20261211/payload/worktree/.superpowers/sdd/M8-P5-correctness/`；`TP` = `tools/parity.json`（本段新建的登记）。“版本”= 一条 Playwright 故事的页面版或接口版（§2.4 的定义）；“对”= 一个编号的两版；“表外”= 有 Playwright 标题、却不在分母里的编号。

## 1. 目标与边界

P6 是 M8 的第十一个实现段（`D:458`）。它把 K17（`D:48`）做全：分母（各 M 设计 §2 的故事表加 K1–K19）的每个编号要么有页面与接口两版、调同一组断言，要么写明理由；理由登记在一处，由一个机械检查守住，放进现有的 lint 步骤（`make lint-web`，CI 的 web (1) 的 Lint 一步）。另做 P5 交来的 T1（回填与限定复核的两条 Nit）与观察 ③（`nerve workspaces reactivate-member --slug` 不是 UTF-8 时仍到 Postgres）。

| 设计的条目（`D:458`、`:470`）与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P5 交来，必做）回填 | `SR5` §5 的检查点 1 与分支 CI 2 一行、作业表三行，§9.3–9.5；P5 spec 与 plan 抬头完成与 N1 的两行；`D:524` 完成；phase `M8/P6`；`SR` 骨架 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| （P5 交来，必做）N2 与观察 ③ | `_, own := ownLockOrder[tag]`；`reactivate-member` 的 slug 不像 slug 即“没有这个工作区”、不查 | §2.2 / T2 | RED/GREEN、变异 |
| 基线 | 默认套件 628、本段的普查复核、本机三路、余量的底 | §2.3 / T3 | 台账；检查点 0 |
| 分母与逐号的去处 | 以今天的代码重数：分母 138 个，两版 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18；表外 17 个 | §2.4 | `draft-census`、`t3-census` |
| 机械检查 | `tools/parity.mjs` 读分母、扫标题、核每个编号与新补的对；理由登记在 `TP`；进 `make lint-web` | §2.5 / T4 | 自检的样本、每条规则一个变异 |
| 补的版本：文件 | F1、F3 的页面版（T5），F2 的两版（T6），F13、F14 的页面版（T7） | §2.6 | 断言抽进 `EA/storage.ts`、两版同名；变异 |
| 补的版本：规划 | G14、G18 的页面版 | §2.7 / T8 | 同上 |
| 改标签的对 | W9（接口版本就在、没有标签）、G17（G5、G12 的两版）、H18（W3 的两版）、H19（H13 的两版）、F4（标为 `(page, browser)`） | §2.8 / T9 | 配置的 `--list` 前后相同；变异 |
| 补的版本：Webhook | K1、K6、K9 的接口版（K12 的接口一侧）、K7 的页面版（K12 的投递记录一格） | §2.9 / T10 | 断言抽进 `EA/webhook.ts`；变异 |
| 文档、检查点 1 | `D` 的数照实、`SR` §1–§8 | §2.10 / T11 | 检查点 1 与分支 CI 2 |

**P6 之后 main 的样子**：`make lint-web` 跑 `node tools/parity.mjs`：它读 M2–M8 设计“## 2. 用户故事”一节的表（138 个编号）、扫 `E/{stories,acceptance,drills}` 的 Playwright 标题（包装函数、合并编号、模板字符串与三元式的标题），对每个编号判“两版”或“`TP` 里有理由”，对本段补的 16 对核两版的文件从 `EA/` 导入了同名的断言；P6 之前已成对的 92 个不核，输出写明。分母的去处：两版 108（92 + 本段 16），命令行 5、任务 9、纯界面 7，收尾与发布 7（§7 Q1，负责人定类别），之后的阶段 2（K13、K15，`until: "M8/P8"`）；表外 17 个登记了来处。补的 11 条新故事都在默认配置（chromium）里，页面版另在它们的页面配置里三个引擎跑；默认套件约 628 → 639 条。`nerve workspaces reactivate-member` 对不像 slug 的参数答“No workspace has this slug.”；`tools/keywords.json` 的 phase 是 `M8/P6`。

**P6 不做**：CI 的预算、期限与作业结构（e2e 维持 C4，负责人 2026-12-10）；新依赖（工具只用 Node 的内置模块）；迁移；网页与契约的改动（P6 只改 `e2e/`、`tools/`、`Makefile` 的一行、`knip.jsonc` 的一行、T2 的 Go 与文档）；已成对的 92 个的“同一组断言”（设计 §12 的 P6 只核新补的）；`e2e/acceptance/`、`e2e/drills/` 的故事（主控的验收与慢的演练，不在默认配置，不算版本，§3 R3）。

## 2. 交付合同

### 2.1 P5 的回填、phase 与本段阶段记录的骨架（T1，只改文档，可派实现代理）

原件：`A/progress.md` 末十五行（“检查点 1（主控）完”到“交 P6 T1”），`A/review-limited.md`（0/0/0/2 Nit），`A/cp1-*`、`cp1b-*`、`fin-*` 的收据，`A/ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`，归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读）；与本节不符以原件为准、写台账。起草核过的（`draft-margin-dry` 读的就是这三份 `summary.txt`）：分支 CI 2 48652026858 @ `248161ae` server 701 / 721 / 621 秒（bootstrap 319.912 / 659.382 / 558.614），web 484 / 447，e2e 888 / 1056；最终分支 CI 48667860607 @ `f8ccba41` 722 / 832 / 656（323.983 / 762.782 / 598.449），709 / 630，863 / 1236；main CI 48673620241 @ `8439bdcf` 838 / 694 / 627（355.754 / 639.650 / 569.582），443 / 625，1203 / 958（e2e (1) 装浏览器一步 259 秒，C4 的在线安装）；四次都在映像 20261129.29.1、七个作业 success。

1. **`SR5` 的状态行与 §5**：状态改“已完成（2026-12-11）”（合并、main CI、Task 数）；§5 的“检查点 1 与分支 CI 2”一行照 `A/progress.md` 的检查点 1（HEAD `248161ae`；`final.sh cp1` 全 exit 0；`extra-pages.sh cp1` 十二个配置都 exit 0；`cp1-quick.sh cp1` 两张 exit 1 是主控脚本的规则错——default-list 只取数而 `t14-default-total.txt` 是整行、web-scope 的列表早于 T15 改的两个注释文件——主控的 Ruling 之后 `cp1b-*` 十张都 exit 0）与分支 CI 2；作业表加三行（分支 CI 2、最终分支 CI、main CI），格式同表里已有的行，“占期限”各补一句。
2. **`SR5` §9.3 限定复核**：fable，只读，`248161ae..f8ccba41`（修复轮的 5 个提交）；修复照实、可以合并；0 Critical、0 Important、0 Minor，两条 Nit（N1、N2，原文 `A/review-limited.md`）；主控：限定复核之后不再提交，N1、N2 与观察 ③ 交本段 T1、T2。
3. **`SR5` §9.4 终检与最终分支 CI**：`final.sh fin` @ `f8ccba41` 全 exit 0（七项门禁、server 三路、默认整套、`m8-pages` 三个引擎）；`extra-pages.sh fin 248161ae` 只跑了 notifications 两条，intake、detail、list-layouts、planning-layouts 照脚本判“检查点 1 以来未变”没跑——主控的 Ruling 接受（理由照 `A/progress.md`：M4 的 store 改动由默认整套与 71 格不变证）；`cp1-quick.sh fin` 十张都 exit 0（范围列表是修复轮之后的 `fx-web-files.txt`、`fx-server-files.txt`）；最终分支 CI 48667860607 七个作业全绿。
4. **`SR5` §9.5 合并、main CI 与归档**：`8439bdcf`（父 `8308569d`、`f8ccba41`），推送、`ls-remote` 核过；main CI 48673620241 全绿（数见本节开头）；归档 `M8-P5-integration-20261211`（主控记 2889 个文件，`archive.py verify` 由 T1 重跑）。
5. **N1**：P5 spec `:108` 与 plan `:131` 之后各加一行：“（修复轮 M2 之后：`ownLockOrder` 是 `map[string][]string`，`writesOnIssues` 已删，`writesOn(ops, "issue")` 代之；P5 SR §9.2）”。P5 的 spec 与 plan 抬头写“已完成”。
6. **完成的标记**：`D:524`（§14 的 P5 一行）改“已完成（2026-12-11）”：合并 `8439bdcf`、main CI 48673620241；15 个 Task、修复轮四个提交（`53102492`、`d716546d`、`3fb3cc6a`、`0b162278`）与 SR 的 `f8ccba41`；默认套件 619 → 628；限定复核交来的由 P6 的 T1、T2 做。行内改。
7. **phase**：`tools/keywords.json:2` 的 `"M8/P5"` 改 `"M8/P6"`（`D:444`）。
8. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P5 交来的、4.2 基线与普查、4.3 检查的工具、4.4 文件的对、4.5 规划的对、4.6 改标签的对、4.7 Webhook 的对、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P7–P8 与收尾、§8 文档、§9 审查与集成。
- 台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P6-parity/bin`）、`t1-default-list`（“Total: 628 tests in 210 files”）、`t1-p5-verify`（`archive.py verify` P5 的归档）、`t1-p5-numbers`（台账脚本 `L/t1-p5-numbers.py`：上面各数由原件重算）。

### 2.2 限定复核的 N2 与 `reactivate-member` 的 `--slug`（T2，Go）

1. **N2**：`BS/project_write_locks_test.go:143` 与 `BS/planning_write_locks_test.go:383` 的 `func(tag string) bool { return ownLockOrder[tag] != nil }` 改为 `func(tag string) bool { _, own := ownLockOrder[tag]; return own }`（照键判，不照值；`project_write_locks_test.go` 405 行，只做净行不增的改）。变异 `t2-mut-empty-catalog`（`ownLockOrder` 里 `asset` 的值改为 `nil`）：新写法下 `TestWritesOnAProjectAreEachShape` 照过（`asset` 仍被排除），失败只在纯单元一格的 ②（目录不等于标签的写）；对照 `t2-mut-empty-catalog-old`（同一变异加回 `!= nil`）：`TestWritesOnAProjectAreEachShape` 也失败（`asset` 的四个写漏进 `writesOnAProject`）——两条的差即 N2 守住的性质。
2. **观察 ③**：`SV/modules/workspace/app/reactivate_member.go:72` 把命令行的 `--slug` 原样交给 `LockWorkspaceBySlug`；不是 UTF-8 的字节到 Postgres 答 `invalid byte sequence for encoding "UTF8"`（SQLSTATE 22021），命令报数据库错误而不是“No workspace has this slug.”，NUL 同。**本段修**（§3 R10）：在锁工作区之前，`domain.CheckSlug(slug) == domain.SlugInvalid`（不是 1–48 个 `a-z0-9-_`）即答 `domain.ErrSlugNotFound`、不查——存着的 slug 都过了这个拼法（M3 起建工作区先核字段，`domain/workspace.go:93-108`），查询是精确相等（`queries/workspaces.sql:64-66`），所以对任何存得下的 slug 行为不变；次序照 P5 M3 的做法（先找账户、再找工作区，`reactivate_member.go:63-77`）。
   - 格：`SV/modules/workspace/app/reactivate_member_test.go` 的 `TestReactivateMemberRefusals`（`:107`）加两行——`"acm\xe9"` 与 `"acme\x00"` 答 `ErrSlugNotFound`，调用只有 `ShareAccountByEmail`（今天多一笔 `LockWorkspaceBySlug`，RED `t2-red-app`）；`BS/reactivation_test.go` 的 `TestWorkspacesReactivateMemberErrors`（`:203`）加同样两行（`alice@corp.com`），答 “No workspace has this slug.”（今天答 22021，RED `t2-red-pg`）。`TestWorkspacesReactivateMemberErrors` 落第 1 路（`draft-shards`：桶 56），不是新的顶层测试。
   - 变异：`t2-mut-slug-passes`（守卫恒为假，即照旧去查）→ 两个包新加的两行（app 多一笔 `LockWorkspaceBySlug`、Postgres 答 22021）；`t2-mut-slug-refuses-all`（守卫恒为真）→ 已有的行（app 的“never a member”“the commit failed”，bootstrap 的“never a member”“the commit refused”）答成“没有这个工作区”——守卫不多拒存得下的 slug。
- 用时：两行约 0.2 秒（Postgres 的两次命令），在第 1 路（§2.12）。

### 2.3 基线（T3，只出台账；检查点 0 在其后）

- **名单**：`t3-default-list`（628 / 210）；`t3-census`（`node L/census.mjs --json L/t3-census.json`：与 `draft-census` 的数逐个相同，不同即写台账、交主控）；`t3-configs-list`（每个会被本段碰到的配置的 `--list` 末行：默认、`m5-content`、`m5-s3`、`m6-pages`、`m7-pages`、`m8-pages`，T5–T10 之后比）；`t3-go-shards`（`python3 -I L/shard-of.py TestWorkspacesReactivateMemberErrors TestReactivateMemberRefusals`）。
- **门禁的前**：`t3-lint-web`（`make lint-web` 的本机秒数，T4 之后比）；`t3-e2e-json`（`make build` 之后整套 `--reporter=list,json`，一套容器，628 passed；T5–T10 的增量对它比）。
- **余量的底**：`t3-margin-dry`（`python3 -I L/p6-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 `draft-margin-dry` 相同）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 628 passed。

### 2.4 分母与逐号的去处（起草的普查 `draft-census`，T3 复核）

**读法**（§3 R2、R3，工具照同一个读法，§2.5）：分母是每份 `docs/v0/M<n>-*/M<n>-design.md` 里“## 2. 用户故事…”一节各表的首格（`[A-Z]\d+`）——M2 17、M3 21（W1–W12、P1–P9）、M4 22、M5 18、M6 20、M7 21、M8 19，共 138；M0、M1 没有这一节（M0 的冒烟表在 §9，`M0-design:485-494`，`:496` 写明“不涉及 PAT 对等验收”）。标题：`test`、`s3Test`、`clockTest`、`deploymentTest`、`pageTest` 与包装函数 `pageFileStory`、`fileStory` 的第一个参数里的字符串与模板字面量（三元式两个都读），形如 `<编号>[ (<标签>)]: …`，编号是 `X1` 或 `X1–X3` 以 “, ” 连起来；`S3 fixture: …` 这种不是故事标题（编号后不是标签也不是冒号）。**版本**：`ES/` 下标签以 `page` 开头的是页面版、以 `API` 开头的是接口版；别的标签（`review`、`cleanup`、`catalog`、`detail`、`browser`、`acceptance`）与不带标签的不是版本；`E/acceptance/`、`E/drills/` 下的不是版本（不在默认配置）。起草时的数（`draft-census`，2026-12-11 的树 `8439bdcf`）：514 个故事标题（`ES/` 下 501），两版都有 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18；表外 17。

**与设计的数对**（`D:23` 是 2026-12-02 按标题普查的 127 个，`H2–H4` 算一个）：两版 87 → 92（`H2–H4` 拆成三个 +2，P3–P5 加的 K10、K11、K18 +3）；只有接口版 8 → 12（P2c 的 K2、K4、K5、K7）；只有页面版 14 → 分母里 9（W9、P9、I22、F16–F18、G19、H20 与 P4 的 K12）加表外 6（C4、C10、C12、S6–S8，不在分母，§3 R2）；“命令行、任务或未标注”18 → 分母里 7（A13、A14、A16、A17、W10、W12、F4）加表外 11（C2、C3、C6–C9、S1–S5）；没有标题 5 → 18（设计列的 F2、G16、G17、H18、H19，设计漏了的 G20、H21 两行收尾，与 K1、K3、K6、K8、K9、K13–K17、K19 十一个）。F1 的 `e2e/drills/f1-slow-page-upload.spec.ts:12` 与 G18 的 `e2e/acceptance/g18-modules-switch.spec.ts:40` 不算版本（§3 R3）。

**两版都有的 92 个**（本段不核同名断言）：A1–A12、A15；W1–W8、W11；P1–P8；I1–I20；F5–F12；G1–G13、G15；H1–H17；K10、K11、K18。

**其余 46 个的去处**（“类”是 §3 R4 的读法；“改标签”见 §2.8；`TP` 的 `until` 见 §2.5）：

| 编号 | 今天 | 去处 | 依据 | Task |
|---|---|---|---|---|
| A13、A16、A17 | 不带标签的标题（`a13-reset-password.spec.ts:11`、`a16-set-email.spec.ts:10`、`a17-create-user.spec.ts:10`） | 命令行 | `nerve users reset-password`、`set-email`、`create`（`M2-design:78`：“命令行和后台任务的故事（A13、A14、A16、A17）没有页面版本”） | T4 |
| W10、W12 | 同上（`w10-…:12`、`w12-…:22`） | 命令行 | `nerve workspaces create`、`reactivate-member`（`M3-design:111`、`:113`） | T4 |
| A14 | 同上（`a14-session-cleanup.spec.ts:9`） | 任务 | 清理过期会话的周期任务 | T4 |
| I21 | 接口（`i21-purge.spec.ts:289`） | 任务 | `cleanup.purge_deleted`（`M4-design:132`：“只有任务一条路”） | T4 |
| F15 | 接口（`f15-cleanup.spec.ts:37`） | 任务 | 未完成的上传、未绑定的准备件、过期的墓碑由清理任务做（`M5-design:47`） | T4 |
| G16 | 没有 | 任务 | 自动归档的周期任务跳过未结束的迭代与模块里的工作项（`BS/issue_auto_archive_planning_test.go:34`） | T4 |
| K2、K4、K5 | 接口（`k2-webhook-delivery.spec.ts:162`、`:85`、`:218`） | 任务 | 投递（`webhook.drain`）：核的是接收端收到的负载、头与签名、重试与停用；触发它的写是各自故事的（K5 的停用原因在页面上是 K12 的 `k12-webhook-detail-pages.spec.ts:240`） | T4 |
| K3、K8 | 没有 | 任务 | 连带事件的投递（`BS/webhook_cascades_test.go`、`webhook_external_types_test.go`、`webhook_relation_readings_test.go`）；删除之后不投与 60 天清理（`BS/webhook_retry_test.go:190`、`webhook_purge_test.go:21`） | T4 |
| P9 | 页面（`p9-guest-profile.spec.ts:11`） | 纯界面 | 卡片的数据是成员列表的读（W11 (API)），工作项列表的拒是 M4 的矩阵格（`M3-design:122`）；P9 自己的行为——不发请求、写“没有权限”——只在页面上 | T4 |
| I22 | 页面（`i22-session-switch.spec.ts:20`、`:118`） | 纯界面 | 另一个标签页换账户、后退前进之后迟到的回答不写进新页面（`M4-design:133` 接口版本一格“—”） | T4 |
| F16、F17 | 页面（17 条、`f17-…:8`） | 纯界面 | 换宿主与迟到的回包（`M5-design:48`）；读屏、焦点、请求中不能重复提交（`:49`） | T4 |
| G19、H20 | 页面（17 条、26 条） | 纯界面 | 两行都写“页面：…”（`M6-design:46`、`M7-design:47`） | T4 |
| F4 | `F4 (browser)`（`f4-s3-storage.spec.ts:12`） | 改标签 `F4 (page, browser)`，纯界面 | 浏览器自己发往 S3 的请求（CORS 的拒、按 `File` 自带的长度与类型）只在浏览器里有；“local 与 S3 同一契约”的接口一侧是各文件故事 `fileStory` 的 `[local]`/`[s3]` 两份（§3 R11） | T9 |
| F18 | 页面（`f18-default-deployment.spec.ts:39`，`m5-demo`） | 收尾与发布（§7 Q1） | 演示部署的冒烟与收尾（旧路由、死包、到期例外，`M5-design:50`）；文件行为的接口一侧是 F1、F8 的接口版 | T4 |
| G20、H21、K19 | 没有 | 收尾与发布（Q1） | 收尾：旧服务与地址、到期的关键词例外、死成员（关键词守卫、knip） | T4 |
| K14、K16、K17 | 没有 | 收尾与发布（Q1） | 发布物（P7a 的工作流与冒烟）、内存实测（P7c）、本段的检查本身 | T4 |
| K13、K15 | 没有 | 之后的阶段（`until: "M8/P8"`） | P7a、P7c 加 K13 的接口版（`GET /instance` 的版本与源码）与页面版（帮助菜单）；P7b 定 K15 的演练（§5） | T4 |
| F1、F3 | 接口 | 补页面版 | §2.6 | T5 |
| F2 | 没有 | 补两版（拒绝） | §2.6 | T6 |
| F13、F14 | 接口 | 补页面版 | §2.6 | T7 |
| G14、G18 | 接口 | 补页面版 | §2.7 | T8 |
| W9 | 页面（`w9-deactivation.spec.ts:268`）；不带标签的 `:30`（“by the API and by the command”） | 改标签 `W9 (API)`，页面一格移到新文件 | §2.8 | T9 |
| G17、H18、H19 | 没有 | 改标签（代表的格） | §2.8、§3 R5 | T9 |
| K1、K6、K9、K12 | K12 页面 6 条；别的没有 | 补接口版，K12 的页面三格标上 K1、K6、K9 | §2.9 | T10 |
| K7 | 接口（`K4, K7 (API)`） | K12 的投递记录一格标 K7 | §2.9 | T10 |

**表外的 17 个**（登记来处，不计入分母，§3 R2）：S1–S4（`M0-design` §9 的冒烟表，`:485-494`；`:496` 写明“不涉及 PAT 对等验收”）；S5（M2/P5 收尾加的维护页，`618a6594`）、S6–S8（M3 收尾加的弹窗、中文、侧栏的键盘，`1852382`、`1c7ed38a`、`7661b0ac`）；C2–C4、C6–C10、C12（`M4-design` §9.7“控制者的浏览器核对”，`:1833-1847`；M3 的 §9.7 同号的 C 没有标题）。设计 §12 要“只有页面版的 14 个”写明理由：其中表外的 C4、C10、C12、S6–S8 在 `TP` 的表外一节也写理由（都是纯界面：键盘、焦点、编辑器块的晚到、浏览器兼容、中文、侧栏）。

**之后**：两版 108、命令行 5、任务 9、纯界面 7、收尾与发布 7、之后的阶段 2，共 138。

**发现差时**（`D:398` 的风险）：补的一版调同一个断言函数而它对另一版的落库不成立，即页面与接口的写不同：**停下报告**，不改断言、不放宽夹具凑配对。主控判根因：在本段的范围里（e2e 的写法、夹具）由那个 Task 修；要改产品（网页或 nerve）的，主控另插一个修根因的 Task（RED/GREEN、变异，`SR` §3 记），跨模块或改用户可见行为的报负责人（§7）。

### 2.5 机械检查：`tools/parity.mjs` 与 `tools/parity.json`（T4）

**文件**：新 `tools/parity.mjs`（Node，只用内置模块，约 300 行、400 之内）；新 `tools/parity.json`（`TP`，§3 R6）；新 `tools/phase.mjs`（`PHASE_RE`、`parsePhase`、`comparePhase` 从 `tools/keywords.mjs:23-37` 原样搬来，两个工具共用，§3 R9）；`tools/keywords.mjs` 改从它导入（纯搬移，关键词守卫的样本照过）；`Makefile` 的 `lint-web` 在 `node tools/i18n-keys.mjs` 之后加 `node tools/parity.mjs` 一行，它上面的说明与目标的帮助文字各加半句；`knip.jsonc` 根工作区的 `entry` 加 `tools/parity.mjs`（`:10`，与那两个工具同列），说明随之。用法 `node tools/parity.mjs`（在哪儿跑都行，同 `i18n-keys.mjs`）；读 `tools/keywords.json` 的 `phase`（phase 只有一处）。

**`TP` 的形状**：
```json
{
  "pairs": ["F1"],
  "reasons": [
    { "id": "A13", "class": "command", "lacks": ["API", "page"], "why": "…" },
    { "id": "F1", "lacks": ["page"], "until": "M8/P7", "why": "P6 T5 补页面版" }
  ],
  "outside": [{ "id": "C4", "source": "M4 设计 §9.7", "why": "…" }]
}
```
- `pairs`：本段补成的对（核同名断言）。`reasons`：每个没有两版的分母编号一条；`class` ∈ `command`、`task`、`ui`（§3 R4）与 §7 Q1 定下的那一类；没有 `class` 的条目必须带 `until`（一个比 `keywords.json` 的 phase 晚的阶段，到期即失败，同 `keywords.json` 的例外）。`outside`：表外的编号与来处。

**规则**（每条一个让它失败的变异，§2.12 的“性质与变异”表与 plan 的 T4）：
1. **自检**（照 `i18n-keys.mjs` 的 `SAMPLES`）：工具先以文件里的样本核自己的读法——一段小的设计（“## 2. 用户故事”的表与另一节的表）、几段 spec 的源码（普通的 `test("X1 (page): …"`、标题在下一行的 `pageFileStory(`、`X2, X3 (API)`、`X4–X6 (page)`、`` `X7 (page, ${kind}): …` ``、三元式的两个模板、`test.describe("…")`、`X8 fixture: …`、`test.skip("X9 (page): …"` ）与期望的结果；不符即 `parity: reads its samples wrongly` 退出。
2. **分母**：每份 M 设计至多一节“## 2. 用户故事”，至少一个编号的设计不少于 7 份（M2–M8）；同一个编号出现在两份设计里即失败。
3. **标题**：`E/{stories,acceptance,drills}/**/*.spec.ts` 里形如故事标题的字面量都要是上面那几种调用的第一个参数（否则“a story title outside a test the tool reads”：有新的包装函数就要教给工具）；带故事标题的 `.skip`、`.fixme`、`.only`、`.fail` 失败（不跑的测试不是版本）；`e2e/fixtures/*.ts` 里每个 `export const X = ….extend` 的 `X` 都在工具的调用名单里（新的测试对象要教给工具）。
4. **每个标题里的编号**在分母里或在 `outside` 里；`outside` 的每个都有标题、不在分母里。
5. **每个分母编号**：两版都有，或 `reasons` 里恰一条；条目的 `lacks` 等于实际缺的；有两版的不许有条目（过期的理由）；`ui` 要有页面版、没有接口版；`command`、`task` 没有页面版；Q1 的那一类只许工具里写死的七个编号（F18、G20、H21、K14、K16、K17、K19）；`until` 不早于、不等于当前的 phase。
6. **新补的对**（`pairs`）：每个都在分母里、有两版；有一个接口版的文件与一个页面版的文件是**不同的文件**，两者都以具名导入从 `e2e/fixtures/assert/<模块>` 取了同一个函数（模块与名字都同），且导入之外在文件里用到它（§3 R7）。
7. **登记的整洁**：`pairs`、`reasons`、`outside` 里每个编号至多一处；键只有上面这几个；`why`、`source` 非空。
- **输出**：成功时一段汇总——分母 138（逐份设计的数）、表外 17、两版 N、本段的对 M 个已核同名断言、“P6 之前已成对的 92 个不核（M8 设计 §12 的 P6）”、各类理由的个数、带 `until` 的条目与到期的阶段；失败时逐条写编号与原因，exit 1。
- **用时**：本机约 0.3 秒（`draft-census` 读同样的文件 0.25 秒），在 web (1) 的 Lint 一步里。
- **T4 时的 `TP`**：`reasons` 照 §2.4 的表——命令行 5、任务 9、纯界面 6（F4 在 T9 改标签之前没有页面版，先算下一种）、Q1 的七个照负责人的答（§7；未答时也以 `until: "M8/P7"` 登记）、K13 与 K15 `until: "M8/P8"`，本段要补或改标签的 17 个（F1、F2、F3、F13、F14、G14、G18、W9、G17、H18、H19、F4、K1、K6、K7、K9、K12）`until: "M8/P7"`（P7a 的第一个提交改 phase 时到期，本段之内必须清完）；`pairs` 空；`outside` 17。T5–T10 每补成一对，就在同一个提交里删它的 `until` 条目、把它加进 `pairs`。

### 2.6 文件的补版（F1、F3：T5；F2：T6；F13、F14：T7）

共同：新的页面版用 `pageFileStory` 的 `[local]` 那一半的夹具（`E/fixtures/profile-image-wire.ts` 的 `test` 与它的 `imageWorld`，只跑 local；接口版也只跑 local），收尾照 P4（`watchPage` 在第一次导航之前，`apiFailures` 恰是预期的失败，`oldApiRequests`、`pageErrors`、`requestsElsewhere`、`cspViolations` 为空，`expectQuietConsole` 按引擎写预期失败报的行）；每个性质一句 `expect.soft`；数据库断言经 `db`；时刻取运行的业务时钟的相对值；不放宽夹具（`watchPage`、`requestsElsewhere`、`cspViolations`、`expectQuietConsole`）。新文件加进 `E/playwright.m5-content.config.ts` 的 `testMatch` 名单（内容的文件页在三个引擎里跑，`L/extra-pages.sh`）。抽出的断言进 `EA/storage.ts`（86 行，加完约 150），抽的时候不改断言的意思（同样的查询、同样的期望值）。

1. **F1 (page)**（`ES/files/f1-upload-page.spec.ts`）：在工作项的页上选一个附件——经接口准备、发到存储、确认，附件区列出它一次；下载的字节就是选的那些、`Content-Disposition` 是 `attachment`；数据库里这一行已上传、已绑定、名字与大小照选的（新的 `storedAssetOf(db, id)`：`purpose`、`name`、`size`、`is_uploaded`、`is_bound`）；同一个确认再经接口发一次不多绑、不多一条动态。接口版 `f1-upload.spec.ts` 的每个情形加一句 `storedAssetOf`（只加断言，已有的不改）。
2. **F3 (page)**（`ES/files/f3-publication-page.spec.ts`）：页面确认了的附件，以页面自己发过的那一笔 PUT（`page.on("request")` 记下的签名地址）换同样长度的别的字节重放——存储答 409，行不变（新的 `assetRowOf(db, id)`：`SELECT to_jsonb(a) … FROM file_assets a WHERE id = $1`，即接口版 `f3-publication.spec.ts:37` 的 `rows()`，那里改调它），页面上下载的仍是第一份字节；页面不提示失败（重放不是页面发的）。
3. **F2 (API)**（`ES/files/f2-refusals.spec.ts`）与 **F2 (page)**（`ES/files/f2-refusals-page.spec.ts`）：接口版——准备一个超过实例 `file_size_limit` 的附件答 413 `asset.too_large`、没有行；准备好之后以另一个长度 PUT，存储拒、确认答“没有上传”、行未上传；签名地址的签名改一个字符，存储答 403、什么也没存。页面版——在工作项的页上选一个超过上限的附件（上限读 `GET /instance` 的 `file_size_limit`），页面就地说太大（`errors.asset_too_large` 的英文）、不发准备的请求、没有行；再选一个合格的，照常上传（页面没有被卡住）。两版都调新的 `issueAssetsOf(db, issueId)`（这个工作项的 `file_assets` 的名字、大小、是否上传）。“失效的签名”与慢于 15 秒的上传不进这两版：前者要等签名过期（Go 的 `asset_transfer` 一类测试核），后者是 `e2e/drills` 的演练与 `TestRawStorageDefaultSlowUpload`（`M5-design` 的 P8 记录 F2 一行）。
4. **F13 (page)**（`ES/files/f13-permissions-page.spec.ts`）：成员在自己的工作项页上传一个附件（确认）；管理员把他降为访客之后，他在同一页再传的一个被拒（403，页面说没有权限），`file_assets` 的行数不变（新的 `assetCountOf(db)`，即接口版 `f13-permissions.spec.ts` 里 `SELECT count(*)::int AS n FROM file_assets` 的两处，那里改调它）；他离开项目之后，页面上那个附件的下载答“找不到”、页面照实说。
5. **F14 (page)**（`ES/files/f14-deletion-page.spec.ts`）：评论的作者在工作项的页上删掉带附件的评论——附件的行与评论同一时刻、同一人盖上删除（新的 `commentFileStampOf(db, assetId)`，即接口版 `f14-deletion.spec.ts:25-29` 的第一个查询，那里改调它），新的取内容的授权答 404；工作项自己的附件的行不变（`assetRowOf`，接口版的 `snapshot()` 改调它）。
- 变异（plan 的“性质与变异”逐条写改哪个文件、哪一句失败）：每一对一个**工具一级**的（页面版不再导入那个同名的断言、改用内联的查询 → `node tools/parity.mjs` 失败在这个编号的同名一条），每个新故事一个**性质一级**的（改产品的一处，照实挑恰出现一次的锚点：`t5-mut-f1-no-complete` 网页的附件上传不发确认 → F1 (page) 的 `storedAssetOf` 一句；`t5-mut-f3-replay` 本地存储在对象已定稿之后照收 PUT → F3 两版的 409 与 `assetRowOf` 一句；`t6-mut-f2-limit-server` 准备不核上限 → F2 (API) 的 413 一句；`t6-mut-f2-limit-web` 网页的上传策略不核上限 → F2 (page) 的“不发准备”一句；`t6-mut-f2-signature` 本地存储不核签名 → F2 (API) 的 403 一句；`t7-mut-f13-guest-write` 资产的写不复核宿主上的权 → F13 两版的 403 与 `assetCountOf` 一句；`t7-mut-f14-stamp` 删评论不给它的文件盖删除 → F14 两版的 `commentFileStampOf` 一句）。改产品的变异照 P5 T14 的做法：命令里先 `make build`，`restored=yes` 之后再 `make build` 回到入库的代码。

### 2.7 规划的补版（G14、G18：T8）

两个新文件进 `m6-pages`（`testMatch` 认 `planning/g\d+-…-page.spec.ts`、`grep` 认 `G\d+ \(page\)`，三个引擎）；收尾照 P4。
1. **G14 (page)**（`ES/planning/g14-delete-planning-page.spec.ts`）：Web 的成员在迭代列表上以行的菜单删掉自己的 Sprint（确认框，等 nerve 的回答）：Fix the login 仍在、在删除的那一刻被移出 Sprint、移出者是他、一条动态（`EA/issue-planning.ts` 的 `expectCycleRows`、`cycleLeft`、`expectPlanningActivity`，同接口版 `g14-delete-planning.spec.ts`）；Next 里的 Plan 不动。删模块的一半由 G13 (page) 的删除与 G14 (API) 已核，不重复。
2. **G18 (page)**（`ES/planning/g18-cycles-switch-page.spec.ts`）：管理员在项目的功能页关掉 Web 的迭代；成员的迭代列表说已关、不读；Sprint 的页按地址照开、列出它的工作项、不给任何改；管理员再打开，Sprint 与它的工作项都照旧（`EA/planning.ts` 的 `expectCycles`，同接口版 `g18-cycles-switch.spec.ts:10`）。`e2e/acceptance/g18-modules-switch.spec.ts` 不动（主控的验收）。
- 变异：工具一级的各一（页面版不导入那个同名的断言）；性质一级的 `t8-mut-g14-keep-membership`（删迭代不摘下成员关系，照实挑 `planning` 删除的那一步）→ G14 两版的 `expectCycleRows` 一句；`t8-mut-g18-read-off`（迭代关着时读也拒，照实挑开关的判断）→ G18 两版的“照读”一句。都 `make build`。

### 2.8 改标签的对（W9、G17、H18、H19、F4：T9）

改标签只改标题里的编号与标签，断言不改（H19 的页面一格加一句，下面第 4 项）。每个配置的 `--list` 前后条数相同（`t9-configs-list` 对 `t3-configs-list`；`m6-pages`、`m7-pages`、`m8-pages` 的 `grep` 认的是“某编号 (page)”这一段，`G5, G17 (page)` 里有 `G17 (page)`，照样选中）。
1. **W9**：`w9-deactivation.spec.ts:30` 的 `W9:` 改 `W9 (API):`（它就是接口版：“by the API and by the command”）；页面一格（`:268-331`）原样移到新文件 `ES/workspace/w9-deactivation-page.spec.ts`（两版要在不同的文件里，§3 R7；`w9-deactivation.spec.ts` 331 → 约 265 行）。两版都导入 `EA/identity.ts` 的 `accountStateOf` 与 `EA/workspace.ts` 的 `expectMembership`。
2. **G17**（M6 的权限矩阵；§3 R5）：`g5-cycle-progress.spec.ts:38`、`g5-cycle-progress-page.spec.ts:41`、`g12-module-progress.spec.ts:21`、`g12-module-progress-page.spec.ts:46` 改为 `G5, G17 (…)`、`G12, G17 (…)`——四条都核“walt，acme 的管理员兼 Web 只看自己的访客，计数只算他看得见的两个”（`g5-cycle-progress.spec.ts:138`、`-page.spec.ts:190`；`g12-…:114`、`-page.spec.ts:205`），即 G17 行的“访客读到的计数只算他能看见的工作项”与“工作区管理员兼访客”两格；两版都调 `EA/progress.ts` 的 `expectCountedInDatabase`。整个矩阵仍是 Go 的 `TestPermissionMatrix`。
3. **H18**（M7 的删除图）：`w3-workspace-settings.spec.ts:32` 与 `w3-workspace-settings-page.spec.ts:14` 改为 `W3, H18 (…)`——两版删工作区之后都调 `EA/workspace.ts` 的 `expectWorkspaceDeleted`，它以目录读工作区之下的每张表（`EA/catalog.ts` 的 `workspaceTables`，M7 的通知、视图、收藏、最近的表都在内）、核它们与工作区同一时刻同一人盖上删除，即“删除…工作区时 M7 的行立即不可见”；60 天的清理是 I21 的任务。
4. **H19**（M7 的权限矩阵）：`h13-workspace-list.spec.ts:101`（walt：Alpha 的成员、Web 只看自己的访客；Open 公开、Shelf 归档、Former 已离开都不添）与 `h13-workspace-list-page.spec.ts:250`（gus：Web 只看自己、Ops 看全部）改为 `H13, H19 (…)`；页面一格加一句：首次读工作区列表的回答（`answerTo` 记下的那一笔）过 `EA/issue.ts` 的 `expectIssuePage`（Deploy、Note 的 id，nerve 的次序），与接口版同一个函数（359 → 约 365 行）。
5. **F4**：`f4-s3-storage.spec.ts:12` 的 `F4 (browser):` 改 `F4 (page, browser):`，`TP` 里 F4 改为纯界面（§3 R11）。
- `TP`：W9、G17、H18、H19 进 `pairs`、删 `until` 条目；F4 的 `until` 条目换成 `ui`。
- 变异：`t9-mut-g17-title`（`g5-cycle-progress-page.spec.ts` 的标题去掉 G17）→ 工具失败在“G17 缺页面版、没有理由”；`t9-mut-w9-page-import`（`w9-deactivation-page.spec.ts` 不导入 `accountStateOf`、`expectMembership`，改用内联的查询）→ 工具失败在 W9 的同名一条；`t9-mut-h19-shared`（`h13-workspace-list-page.spec.ts` 去掉 `expectIssuePage` 的导入与那一句）→ 工具失败在 H19；`t9-mut-h19-own-only`（工作区列表对只看自己的访客也列别人的工作项，照实挑 `issue` 的列表查询，`make build`）→ H13、H19 两版的 `expectIssuePage` 一句；`t9-mut-f4-label`（F4 的标签改回 `(browser)`）→ 工具失败在“F4 是纯界面却没有页面版”。

### 2.9 Webhook 的对（K1、K6、K7、K9、K12：T10）

1. **抽断言**：新 `EA/webhook.ts`：`webhookRowOf(db, id)`（`url`、`owner_id`、`updated_by_id`、五类开关、`is_active`、是否软删）、`secretSealedOf(db, id, secret)`（即 `k12-webhook-pages.spec.ts:79-90` 的 `sealedOnly`，搬过来）、`deliveryLogsOf(db, webhookId)`（`owner_id`、`response_status`，按时刻）。`k12-webhook-pages.spec.ts:206-210`、`:251` 与 `k12-webhook-detail-pages.spec.ts:69-70`、`k2-webhook-delivery.spec.ts:157` 的内联查询改调它们，各自比的字段与期望值不变（取它们原先比的那几个字段再 `toEqual`）。
2. **接口版**：新 `ES/webhook/k1-webhooks.spec.ts`（`m8-pages` 的 `testMatch` 认它、`grep` 只取页面版，所以它只在默认配置里跑）：
   - `K1, K12 (API)`：alice（管理员）以 PAT 建、列、取、改、换密钥、删一个 Webhook（会话一侧即页面版）：建与换密钥的回答带 `nrv_whs_` 的密钥、只此一次，列与取不带、带所有者与 `secret_available`；库里密钥只有密文（`secretSealedOf`）；bob（成员）每一步 `forbidden`、olga（不是成员）`workspace.not_found`、库不变（`webhookRowOf`）；同一工作区规范化之后重复的地址建与改都 `webhook.url_taken`，解析不出的 `webhook.url_unresolvable`（码与状态照契约 `createWebhook` 的 `x-problem-codes`）。
   - `K6, K12 (API)`：bob 升为管理员之后改 alice 的 Webhook 的一类开关——回答的所有者是 bob，库里 `owner_id`、`updated_by_id` 是 bob、停用的原因照旧（契约：接管保留它）；他换密钥同样接管（`webhookRowOf`）。
   - `K9, K12 (API)`：云元数据地址（`169.254.169.254`）、固定拒绝表里的一个、test 配置的 `webhook.allow_cidrs` 之外的私有地址在建与改时都答 `webhook.url_not_allowed`，没有行、原来的行不变（`webhookRowOf`）；投递时的 DNS 改指与重定向是任务一侧（`BS/webhook_addresses_test.go`），不进这一版。
3. **页面版**（改标签，§2.8 的规矩）：`k12-webhook-pages.spec.ts:109`（从空列表建一个、无 scheme 的地址照原样发、nerve 对元数据地址与别的 Webhook 的地址的拒都说出）改 `K1, K9, K12 (page):`；`:228`（第二个管理员的页说所有者是 alice、他改了即接管）改 `K6, K12 (page):`；`k12-webhook-detail-pages.spec.ts:50`（测试投递、投递记录子页列出它）改 `K7, K12 (page):`。`m8-pages` 的 `grep` 照选中（`K12 (page)` 在标题里）。
- `TP`：K1、K6、K7、K9、K12 进 `pairs`、删 `until` 条目。
- 变异：工具一级的 `t10-mut-k12-import`（`k12-webhook-pages.spec.ts` 不导入 `webhookRowOf`）→ 工具失败在 K1、K6、K9、K12 的同名一条；性质一级的（照实挑锚点，`make build`）`t10-mut-k1-secret-listed`（列与取的回答也带密钥）→ K1 (API) 的“只此一次”一句；`t10-mut-k6-no-takeover`（非所有者的改不换所有者）→ K6 两版的 `webhookRowOf` 一句；`t10-mut-k9-metadata`（固定拒绝表少了元数据地址）→ K9 两版的拒一句；`t10-mut-k7-log-owner`（投递记录的读不按行的所有者筛）→ K7 两版的 `deliveryLogsOf` 或列出的一句。

### 2.10 文档、检查点 1 与分支 CI 2（T11；Step 1–3 实现代理，Step 4–5 主控）

- `D:23` 的“对等”一条、`:458`、`:470` 照实（数以 `node tools/parity.mjs` 的输出为准）；`D:525` 照进度；别处与实施不符照实行内改（行数照实，`L/t11-design-lines.txt`）。
- `SR` §1–§8（§4.2 写 `t3-census` 与 T11 时的工具输出；§6 写各作业的实测余量；§7 照 §5）。
- 检查点 1 与分支 CI 2：照 §2.12。

### 2.11 被碰到的已有测试与测试一侧的入口（总表）

逐个点名；别的断言要变，先停下报告。

| 处 | 改法 | Task |
|---|---|---|
| `BS/project_write_locks_test.go:143`、`BS/planning_write_locks_test.go:383` | `ownLockOrder[tag] != nil` → `_, own := ownLockOrder[tag]`（净行 0） | T2 |
| `SV/modules/workspace/app/reactivate_member_test.go` 的 `TestReactivateMemberRefusals`、`BS/reactivation_test.go` 的 `TestWorkspacesReactivateMemberErrors` | 各加两行（`"acm\xe9"`、`"acme\x00"`）；已有的行不改 | T2 |
| `tools/keywords.mjs` | 阶段的三个帮手移到 `tools/phase.mjs`、改为导入；规则与样本不改 | T4 |
| `Makefile` 的 `lint-web`、`knip.jsonc:10` | 各加一行（与说明） | T4 |
| `ES/files/f1-upload.spec.ts` | 每个情形加一句 `storedAssetOf`；已有断言不改 | T5 |
| `ES/files/f3-publication.spec.ts:37` 的 `rows()`、`f13-permissions.spec.ts` 的两处行数、`f14-deletion.spec.ts:20` 的 `snapshot()` 与 `:25-29` 的查询 | 改调 `assetRowOf`、`assetCountOf`、`commentFileStampOf`（同样的查询、同样的期望） | T5、T7 |
| `E/playwright.m5-content.config.ts` 的 `testMatch` | 加五个新的页面文件 | T5–T7 |
| `ES/workspace/w9-deactivation.spec.ts` | `:30` 的标签；`:268-331` 移到 `w9-deactivation-page.spec.ts`（不改一字，除了文件头的导入） | T9 |
| `ES/planning/g5-cycle-progress.spec.ts:38`、`-page.spec.ts:41`、`g12-module-progress.spec.ts:21`、`-page.spec.ts:46`；`ES/workspace/w3-workspace-settings.spec.ts:32`、`-page.spec.ts:14`；`ES/collaboration/h13-workspace-list.spec.ts:101`；`ES/files/f4-s3-storage.spec.ts:12` | 只改标题 | T9 |
| `ES/collaboration/h13-workspace-list-page.spec.ts:250` | 标题；加一句 `expectIssuePage` | T9 |
| `ES/webhook/k12-webhook-pages.spec.ts:109`、`:228`，`k12-webhook-detail-pages.spec.ts:50` | 标题；内联查询改调 `EA/webhook.ts`（字段与期望不变）；`sealedOnly` 搬走 | T10 |
| `ES/webhook/k2-webhook-delivery.spec.ts:157` | 改调 `deliveryLogsOf`（期望不变） | T10 |

### 2.12 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（T2 动 Go，九张收据都算数）；`L/final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K10、K11、K12、K18 的页面，K12 的三格改了标签）；之后 `L/extra-pages.sh <前缀> <基>` 跑别的页面配置里本段新加或改了的页面文件（`m5-content` 的五个新文件、`m6-pages` 的 G14、G18 两个新文件与 G5、G12 的两个页面文件、`m7-pages` 的 `h13-workspace-list-page`；三个引擎，webkit 单独 `--workers=2`；检查点 1 时 `<基>` 是 `8439bdcf`，终检时是检查点 1 的 HEAD）。`f4-s3-storage` 只改了标题，`m5-s3` 不另跑（默认配置的 chromium 跑它）。快核 `L/cp1-quick.sh`（基线 `8439bdcf`）十二项，各名单都以 `git diff 8439bdcf..HEAD` 记、同一种写法比（P5 的教训：名单在之后任何改那一块的 Task 或修复轮之后都要重写，规则比的东西与记录的格式一致——整行对整行）：
  - `<p>-default-list`：默认套件 `--list` 的末行整行等于 `L/t10-default-total.txt`（T10 照实，估 “Total: 639 tests in 220 files”）。
  - `<p>-e2e-scope`：`git diff --name-status … -- e2e | sort` 等于 `L/t10-e2e-files.txt`（T10 提交之后记、主控核）。
  - `<p>-tools-scope`：`… -- tools | sort` 的 name-status 等于 `L/t10-tools-files.txt`（`keywords.json`、`keywords.mjs` 的 `M`，`parity.mjs`、`parity.json`、`phase.mjs` 的 `A`）。
  - `<p>-keywords-scope`：`tools/keywords.json` 的差恰是 phase 一行（`M8/P5` → `M8/P6`）。
  - `<p>-server-scope`：`-- server api` 的名单等于 `L/t2-server-files.txt`（T2 的五个文件），`api/` 不变。
  - `<p>-web-scope`：`web/` 不变。
  - `<p>-ci-scope`：`.github`、`turbo.json`、`tools/go-test-shard.sh` 不变；`Makefile` 的差恰是 `L/t4-makefile-lines.txt`。
  - `<p>-knip-scope`：`knip.jsonc` 的差恰是 `L/t4-knip-lines.txt`。
  - `<p>-migrations`：`server/migrations` 不变。
  - `<p>-deps-scope`：各 `package.json`、`pnpm-workspace.yaml`、锁文件、两份 `go.mod` 与 `go.sum` 不变。
  - `<p>-parity`：`node tools/parity.mjs` exit 0，`TP` 里没有 `"until": "M8/P7"`，`pairs` 恰是 16 个（W9、F1、F2、F3、F13、F14、G14、G17、G18、H18、H19、K1、K6、K7、K9、K12）。
  - `<p>-design-lines`：`D` 的行数等于 `L/t11-design-lines.txt`。
- **检查点与 CI**：0（T3 之后）；mid（T7 之后，主控：`gates.sh mid`，F 的五个新故事的增量当场以 `L/p6-margin.py` 重算）；分支 CI 1（T10 之后）；1（T11）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **每个提交都绿**：T2 提交之前 `make lint-go`、两个包的 `go test` 与第 1 路 `make test-shard SHARD=1 SHARDS=3`；T4 提交之前 `make lint-web`（含新工具）、`make knip`、`node tools/keywords.mjs`；e2e 的 Task（T5–T10）提交之前跑它新加与改到的文件（默认配置 chromium 与所在的页面配置三个引擎）、`make lint-web`（e2e 的类型、格式、oxlint 与 `parity.mjs`）。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；e2e 取运行时钟的相对值。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN；本机 WebKit 单独 `--workers=2`；e2e 装浏览器慢照 C4；别的红先查根因。
- **CI 的余量**（P5 spec §2.16 的方法；`L/p6-margin.py` 由 `p5-margin.py` 改写，样本换成 P5 的四次 CI：`A/ci-ci1`、`ci-ci2`、`ci-fin`、`ci-main`，都绿、都在映像 20261129.29.1，没有慢映像的样本）；两种估法取较大的：最快的样本 × 1.27–1.30（web 1.7）+ 增量 × 1.30（web 1.7）；最慢的样本 + 增量 × 同一倍数。期限的八成：server 作业 1200 秒、bootstrap 960 秒、web 1200 秒、e2e 1680 秒。

| 作业 | 样本（秒） | 底（增量 0，`draft-margin-dry`） | 本段的增量（估，依据） | 估计（`draft-margin-est`） |
|---|---|---|---|---|
| server (0) 作业 / bootstrap | 689–838 / 317.896–355.754 | 896（59.7%）/ 413（34.4%） | T2 的 app 一格约 0.2 秒（`workspace/app` 在第 0 路） | 896（59.7%）/ 414（34.5%） |
| server (1) 作业 / bootstrap | 694–832 / 639.650–762.782 | 902（60.1%）/ 832（69.3%） | `TestWorkspacesReactivateMemberErrors` 两行约 0.2 秒（第 1 路），N2 不加时间 | 902（60.1%）/ 832（69.3%） |
| server (2) 作业 / bootstrap | 621–700 / 558.614–635.381 | 807（53.8%）/ 726（60.5%） | 0 | 同底 |
| web (1) | 443–709 | 753（50.2%） | `parity.mjs` 约 0.3 秒、`keywords.mjs` 不变；按 2 秒 × 1.7 | 756（50.4%） |
| web (2) | 447–648 | 760（50.7%） | 0（本段不加单测；按 2 秒算） | 763（50.9%） |
| e2e (1) | 863–1203 | 1203（57.3%） | 新故事 11 条（本机估：F 的五个页面版各 6–12 秒、F2 (API) 约 3、G14、G18 的页面版各 8–12、K 的三条接口版各 2–4，合约 60–110 秒），改标签与抽断言几乎不变；按文件分片、最坏全落一片：110 × 1.30 ≈ 143 | 1346（64.1%） |
| e2e (2) | 911–1236 | 1236（58.9%） | 同上 | 1379（65.7%） |

  都在八成之下；最高是第 1 路的 bootstrap 69.3%（底，本段不加）与 e2e (2) 约 65.7%（离八成还有约 341 秒的本机增量）。设计 §9 对 P4–P6 的估计是 e2e 第 2 片约 1213 + 70–100 秒（约 62.5%，`D:372`）；本段的估计略高，因为样本的最慢一片已是 1236 秒（P5 的最终分支 CI），且按“11 条全落一片”算（CI 的 `--shard` 以文件为单位、按条数平衡，`.github/workflows/ci.yml:123`，实际约一半）。CI 的 e2e 只跑默认配置（新故事都在 chromium 一个项目里；firefox 项目只取 A4 与静态资源的回归，`e2e/playwright.config.ts:35-40`）；页面配置只在本机跑（`L/final.sh`、`L/extra-pages.sh`）：本段的增量约 m5-content 五个文件 × 三个引擎 3–5 分钟、m6-pages 四个文件 3–5 分钟、m7-pages 一个文件约 1 分钟、m8-pages 不变（改标签），不进 CI 的期限。**停法**：mid 以 `t3-e2e-json` 与 `mid-e2e-json` 的每条之差、T10 之后以 `t10-e2e-json` 之差，当场以 `L/p6-margin.py --server … --web … --e2e …` 重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像）。任一作业或 bootstrap 过八成（`p6-margin.py` exit 1）即停下、写成负责人的问题，不自行改分路、期限或作业结构，也不为挑片给测试改名。

## 3. 局部裁定

- **R1 设计的内联修订**（起草，已做）：`D:23` 的“对等”一条末尾补本段以今天的代码重数的结果与“漏了 G20、H21”的一句；`D:458` 加本 spec 与 plan 的链接、补的实数指 §2.4；`D:470` 补分母、版本与表外的读法（R2、R3）与 Q1 待定的一句；`D:525` 写“进行中”。都是行内改，`D` 前后都是 771 行。§12 的“约 12”不改（实数 11 写在本 spec 末与 §14 的进度行）。
- **R2 分母与表外**：照 `D:470`“K17 的分母是各 M 设计 §2 的故事表加 K1–K19，不是标题的普查”，分母取“## 2. 用户故事”一节的表——M2–M8 都有、M8 的就是 K1–K19；M0 的冒烟表在 §9、自己写明“不涉及 PAT 对等验收”（`M0-design:496`），M3、M4 的 C 号是“控制者的浏览器核对”（各自 §9.7），S5–S8 是收尾时加的冒烟，都不是用户故事表的行：不计入分母，但有标题，就登记在 `TP` 的 `outside` 里（来处与一句话），工具要求每个有标题的编号要么在分母、要么登记，于是错写的编号与新加而未登记的都失败。设计 §1.1 与 §12 列的“只有页面版 14 个”里的 C4、C10、C12、S6–S8 照写理由（都是纯界面），放在 `outside` 的 `why` 里。代价：表外的 17 个不受“两版或理由”的约束；它们本来就是页面一级的核对与冒烟。
- **R3 版本只算 `ES/` 下标 `(page…)`、`(API…)` 的标题**：与设计 §1.1 的普查同一个口径（那时 G18 的 `acceptance` 不算页面版）；`E/acceptance/`（只在 `m6-acceptance` 里跑）、`E/drills/`（只在 `m5-slow` 里跑）不在默认配置、不进 CI，不能当一个故事的那一版。默认配置之外而在 `ES/` 的（`f18-default-deployment` 只在 `m5-demo`，各页面配置）算：它们是故事，P8 的发布前清单把全部页面配置跑一次。
- **R4 三类理由的读法**（`D:470`）：**命令行**——这个故事的行为就是一个 `nerve` 子命令，没有页面、它自己就是接口（两版都缺）；**任务**——核的是 River 的周期任务或投递的结果，没有用户的写是它的主体（触发投递的写是各自故事的，投递本身没有页面或接口可调；页面版缺，接口一侧可以有等任务结果的“(API)”）；**纯界面**——只有页面上的行为（键盘、焦点、读屏、翻译、迟到的回答、浏览器自己的请求），没有接口可调（接口版缺，页面版必须在）。三类之外、又没有用户行为可补的（收尾、发布物、实测、这个检查本身与 F18 的部署冒烟）是 §7 Q1。
- **R5 矩阵与删除图的行以代表的格成对**：G17、H19（权限矩阵）与 H18（删除图）是横切的性质，逐格由 Go 的 `TestPermissionMatrix` 与删除的组合测试核；一个 Playwright 故事只能核其中的格。今天已有两版、核着这一行的格、而且两版调同一个断言函数的故事（G5、G12 的 walt；W3 的删除；H13 的只看自己的访客），改标签即成对，不另写重复的故事；标题照实写这一格（不改故事的文字）。替代（未用）：每行另写一对专门的故事——多 6 条 e2e、与已有的重复。
- **R6 理由登记在 `tools/parity.json`**：与它的守卫并排，照 `tools/keywords.json` 的先例（数据与工具在一处、JSON 由 oxfmt 定格式、`why` 用中文）；机器读得准（不解析 Markdown）；`lacks` 存着，以后有人补了一版，旧的理由即失败，不会留下过期的话。人读的总表在本 spec §2.4 与 `SR` §4。
- **R7 “调同一组断言”在文件一级核**：设计写的是“两版都从 `e2e/fixtures/assert/` 导入同名的断言函数”；同一个文件里两版并存时导入一级的核是空的，所以本段补的对要求两版在不同的文件（W9 为此把页面一格移出，§2.8）；不解析测试体（手写的词法分析认不全正则字面量，读错会静默放过）。代价：同一个文件里新补两版的写法以后不被接受。
- **R8 工具先行、带到期的登记**：T4 就把工具与 `TP` 放进 lint，本段要补的 17 个以 `until: "M8/P7"` 登记，每补成一对在同一个提交里删它的条目；P7a 的第一个提交改 phase 时还没删的即失败——本段之内必须清完（`cp1-quick` 的 `parity` 一项另核）。K13、K15 是之后的阶段的行为，`until: "M8/P8"`。
- **R9 共用阶段的解析**：`parity.mjs` 的 `until` 与 `keywords.mjs` 的例外是同一个阶段的比较；抽到 `tools/phase.mjs`，不复制（keywords 的样本照过即证纯搬移）。
- **R10 `reactivate-member --slug` 本段修**：与 P5 M3 修的是同一个缺陷（命令行的原字节到 Postgres、报数据库错误而不是“没有”），同一个命令的 `--email` 已修，留着即一个命令两种行为；守卫是几行、带 RED 与变异；不改数据、不改用户可见的成功路径。不写进 v0 之后的清单。
- **R11 F4 标为 `(page, browser)`**：F4 的那条测试从应用的来源（`page.goto` 登录页）在浏览器里发出存储的请求——CORS 的拒、浏览器按 `File` 自带的 `Content-Length` 与类型——这是页面上传时浏览器做的事，没有接口可调；它不是 `ES/` 里任何别的故事的一版。接口一侧（local 与 S3 同一契约）由 `fileStory` 的 `[s3]` 份证。请预检看这一条。
- **R12 发现差时**：见 §2.4 末段；不改断言凑配对（`D:398`）。

## 4. 验收标准

- [ ] A1 T1：`SR5` §5 一行与作业表三行、§9.3–9.5、状态行，数与原件相符；P5 spec 与 plan 抬头与 N1；`D:524`；phase `M8/P6`；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：N2 两处与两条对照的变异；`reactivate-member` 的 slug 守卫、两个包各两行的 RED/GREEN、两个变异。
- [ ] A3 T3：628、`t3-census` 与 `draft-census` 相同、各配置的 `--list`、`t3-lint-web`、`t3-e2e-json`、`t3-margin-dry`；检查点 0 全 0。
- [ ] A4 T4：`parity.mjs` 的七条规则与自检、`TP`（138 个编号各有去处、表外 17、`until: "M8/P7"` 17 个——Q1 未答时 24 个——与 `until: "M8/P8"` 2 个）、`phase.mjs`、`Makefile` 与 `knip.jsonc` 各一行；每条规则一个变异；`make lint-web` 过。
- [ ] A5 T5–T7：F1、F2、F3、F13、F14 的新故事与抽出的四个断言；每对一个工具一级的变异、每个新故事一个性质一级的变异；`m5-content` 三个引擎。
- [ ] A6 T8：G14、G18 的页面版；变异；`m6-pages` 三个引擎。
- [ ] A7 T9：五组改标签、W9 的页面一格移出、H13 页面一格加的一句；各配置的 `--list` 前后相同；变异。
- [ ] A8 T10：`EA/webhook.ts`、`k1-webhooks.spec.ts` 三条、K12 三格改标签与改调；变异；`m8-pages` 三个引擎。
- [ ] A9 T11：`D` 照实、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十二项与 `extra-pages.sh`；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P5 的 §9.3–9.5 与状态 → §2.1；限定复核的 N1 → §2.1，N2 → §2.2；观察 ③ → §2.2（本段修，R10）。
- **给 P7a、P7c**：K13 在 `TP` 里 `until: "M8/P8"`——P7a 加 `GET /instance` 的版本、提交与源码的接口版，P7c 加帮助菜单的页面版（标题 `K13 (API)`、`K13 (page)`，两版从 `EA/` 导入同名的断言、在不同的文件），之后删条目、加进 `pairs`；K14、K16 照 Q1 的答登记。**给 P7b**：K15 的演练——若是 `nerve` 子命令与脚本，照“命令行”登记；若有接口与页面的两版，照上面。到期是 P8 的第一个提交（phase 改 `M8/P8`）。
- **给 P8**：K17 的证据是 `node tools/parity.mjs` 在最终候选上 exit 0 且没有 `until` 条目；发布前清单加一行“`TP` 没有 `until`”；K19 照 Q1 登记。以后新加的故事编号（含 v0 之后）照同一个工具：标题要么成对、要么登记理由。
- **v0 之后**（`D:437` 的清单，T11 写进 `SR` §7）：已成对的 92 个的“同一组断言”的普查（多数在同一个文件里、或不用 `EA/`，例如 K10、K18 与 F5–F12 的文件故事），照本段的文件一级规则逐个改写，验收：`pairs` 收进全部两版的编号、工具照过。

## 6. 与 Plane 的差异

没有：本段不改产品的行为（T2 只改管理命令的错误路径，Plane 没有这个命令）。`docs/v0/plane-diff.md` 与 `docs/v0/frontend-changes.md` 不改。

## 7. 给负责人

**须负责人决定**：
1. **Q1 收尾与发布的七个编号放在哪一类**（偏离设计 `D:470` 的“允许的理由只有三类”）。分母里有七个编号不是可以补页面或接口版的用户行为：G20、H21、K19（各 M 的收尾：没有旧服务与地址、到期的关键词例外与死成员——由关键词守卫、knip 守）、K14（发布物：两种架构的程序、镜像与冒烟——由 P7a 的发布工作流守）、K16（空闲内存的实测）、K17（对等本身——就是本段的检查）、F18（默认部署的冒烟与收尾——页面版在 `m5-demo`，文件行为的接口一侧是 F1、F8 的接口版）。三类（命令行、任务、纯界面）都不贴切。
   - (a) **【推荐】** 加第四类“收尾与发布”：只许这七个（名单写死在工具里，别的编号用它即失败），`why` 写由谁守（守卫、工作流、实测、检查本身）。K17 的一句与 `D:470` 改为“允许的理由四类”。理由：照实、可见、不扩散；这七个的证据本来就在别处。
   - (b) 从分母里去掉这七个：K17 与 `D:470` 改为“分母只算有用户行为的故事”，工具里写死一个排除名单。代价：分母不再等于“各 M 设计 §2 的故事表”。
   - (c) 硬套“命令行”（K14 的冒烟、K16 的实测都跑 `nerve`）——不推荐：G20、H21、K17、K19 不是命令。
   不等负责人：答之前 T4 把这七个也以 `until: "M8/P7"` 登记（本段之内必须照答改掉），答了之后由当时的 Task（至迟 T11）照答改 `TP`、工具里写死的名单与设计的一句；三种答案的差只在这几处，Task 不变。

**告知负责人**（起草人的裁定，预检核过）：
- 分母照设计取各 M 设计 §2 的故事表（138 个）；S1–S8 冒烟与 C 号的浏览器核对不在分母里，登记、不计（R2）。设计 2026-12-02 的 87 / 8 / 14 / 18 + 5 是按标题普查、含 S 与 C 的数，今天按分母是 92 / 12 / 9 / 7 / 18（§2.4）。
- G17、H18、H19 以已有故事里核着这一行的格成对（R5）；整张权限矩阵与删除图仍由 Go 核。
- `reactivate-member --slug` 的数据库错误本段修（R10）。
- CI 的余量：§2.12 的估计至多约 69.3%（第 1 路的 bootstrap，本段不加）与 e2e (2) 约 65.7%；本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**（撞上才问，主控报）：任一作业或 bootstrap 在本段的 CI 上过八成；补的一版暴露页面与接口落库的差、修根因要改用户可见的行为或跨模块（§2.4 末段）；要加依赖；e2e 因本段红。

**规模**：11 个 Task（T1–T11；T11 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要拆到 16 以上（例如补版暴露的差要另插修根因的 Task），照“P6a 工具与改标签（T1–T4、T9：回填、slug、基线、工具、改标签）与 P6b 补的版本（T5–T8、T10、T11）”拆：P6a 的 `TP` 把 P6b 要补的仍以 `until: "M8/P7"` 登记、自成一段可合并，P6b 以 P6a 的合并为基线。
