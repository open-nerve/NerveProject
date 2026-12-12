# M8 / P6：完整的对等验收

> 状态：起草（2026-12-11），经预检 [re-117](../../../reviews/re-117-M8P6预检.md)（修正后可执行：严重 0、重要 8、次要 17、观察 10）与负责人 2026-12-12 的两问（Q1、Q2 都取推荐）修订（2026-12-12），再经限定复核 [re-118](../../../reviews/re-118-M8P6预检复核.md)（重要 1、次要 10，不需负责人）修订（2026-12-12）：可执行；实施之后 T12 照台账里主控的 Ruling 与各 Task 的偏离把本 spec 与 plan 改实（2026-12-12，[阶段记录](../reviews/P6-parity-review.md) §8；条文的处置与验收的性质不变）。基线 main `8439bdcf`（`8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`，P5 的合并，父 `8308569d`、`f8ccba41`），main CI 48673620241 attempt 1 七个作业全绿（server 838 / 694 / 627 秒，bootstrap 355.754 / 639.650 / 569.582；web 443 / 625；e2e 1203 / 958，都在映像 20261129.29.1）。设计见 [M8 设计](../M8-design.md) §1.1 的“对等”（`:23`）、§2 的 K17（`:48`）、§9 的余量（`:362-378`，P4–P6 一行 `:372`）、§10 末行（`:398`）、§12 的 P6 一行（`:458`）与“P6 的分母与机械检查”（`:470`）、§14（`:525`）、§15 J（负责人 2026-12-12，本段加）；§13 的对等一格（`:496`）。交来的是 P5 的 T1（[P5 阶段记录](../reviews/P5-correctness-review.md) §9 的引言、`A/progress.md:528`、`:532` 的两行“交 P6”）。设计的内联修订见 §3 R1（`D` 771 → 772 行：§15 加 J 一行，其余行内改）。起草与修订的核对记在台账 `PR`，收据以 `draft-`、`fix-` 开头。整分支审查（fable，[阶段记录](../reviews/P6-parity-review.md) §9.1）与修复轮（两批，§9.2）之后照实再改（2026-12-12）：§2.2 的格（保留的 slug 照查）、§2.4 的 92 个登记处、§2.5 的工具与 `TP` 的形状（批 A）、§2.6 第 4 项与 R11（F4 点名 `expectBoundToComment`）、§2.7 的共同一段、第 4、5 项与变异（`assetCountOf` 按账户、F14 (page) 由所有者删别人的评论、`attachments()`）、§2.9 第 1、2 项与变异（G14 (page) 由管理员删、G18 (page) 加的一格）、§2.12 的表与 §2.13 的 `parity` 一项；条文的处置与验收的性质不变。

缩写：`D` = M8 设计；`V` = 总体设计 `docs/v0/v0-design.md`（§8.2 在 `:678-712`）；`E` = `e2e`；`ES` = `e2e/stories`；`EA` = `e2e/fixtures/assert`；`SV` = `server/internal`；`BS` = `SV/bootstrap`；`WEB` = `web/apps/web/core`；`L` = 本段台账 `.superpowers/sdd/M8-P6-parity/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P6-parity-review.md`（T1 建）；`SR5` = P5 阶段记录；`A` = P5 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P5-integration-20261211/payload/worktree/.superpowers/sdd/M8-P5-correctness/`；`TP` = `tools/parity.json`（本段新建的登记）。“版本”= 一条 Playwright 故事的页面版或接口版（§2.4 的定义）；“对”= 一个编号的两版；“表外”= 有 Playwright 标题、却不在分母里的编号。

## 1. 目标与边界

P6 是 M8 的第十一个实现段（`D:458`）。它把 K17（`D:48`）做全：分母（各 M 设计 §2 的故事表加 K1–K19）的每个编号要么有页面与接口两版、调同一个断言函数，要么写明理由；理由登记在一处，由一个机械检查守住，放进现有的 lint 步骤（`make lint-web`，CI 的 web (1) 的 Lint 一步）。另做 P5 交来的 T1（回填与限定复核的两条 Nit）与观察 ③（`nerve workspaces reactivate-member --slug` 不是 UTF-8 时仍到 Postgres）。

| 设计的条目（`D:458`、`:470`）与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P5 交来，必做）回填 | `SR5` 的状态、§5、§6、§9 的引言与新写的 §9.3–9.5；P5 spec 的 A1–A15 与抬头、plan 的抬头、N1 的两行；`D:524`；phase `M8/P6`；`SR` 骨架 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、`keywords` |
| （P5 交来，必做）N2 与观察 ③ | `_, own := ownLockOrder[tag]`；`reactivate-member` 的参数不像 slug 即“没有这个工作区”、不查 | §2.2 / T2 | RED/GREEN、变异 |
| 基线 | 默认套件 628、普查复核、各配置的 `--list`、本机三路、余量的底 | §2.3 / T3 | 台账；检查点 0 |
| 分母与逐号的去处 | 以今天的代码重数：分母 138 个，两版 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18；表外 17 个（预检以独立的词法器与裸正则逐号复核，相同） | §2.4 | `draft-census`、`t3-census` |
| 机械检查 | `tools/parity.mjs` 与 `tools/parity-read.mjs` 读分母、扫标题、核每个编号与新补的对；理由登记在 `TP`，五个类里两个是闭名单（负责人 2026-12-12）；进 `make lint-web` | §2.5 / T4 | 自检的样本、每条规则至少一个变异 |
| 改标签的对 | W9（接口版本就在、没有标签；页面一格移出）、G17（G5、G12 的两版）、H18（W3 的两版）、F4（F9 的两版，`[local]` 与 `[s3]`） | §2.6 / T5 | 各配置的 `--list` 对 `t3`；变异 |
| 补的版本：文件 | F1、F3 的页面版（T6），F2 的两版（T7），F13、F14 的页面版（T8），F18 的接口版（T9，`m5-demo`） | §2.7、§2.8 | 两版调 `EA/storage.ts` 里 `pairs` 点名的那个函数；变异 |
| 补的版本：规划 | G14、G18 的页面版 | §2.9 / T10 | 同上 |
| 补的版本：Webhook | K1、K6、K9 的接口版，K7 的页面版（K12 的投递记录一格标上 K7）；K12 归纯界面 | §2.10 / T11 | 两版调 `EA/webhook.ts` 里点名的函数；变异 |
| 文档、检查点 1 | `D` 的数照实、`SR` §1–§8 | §2.11 / T12 | 检查点 1 与分支 CI 2 |

**P6 之后 main 的样子**：`make lint-web` 跑 `node tools/parity.mjs`：它读 M2–M8 设计“## 2. 用户故事”一节的表（138 个编号）、扫 `E/{stories,acceptance,drills}` 的 Playwright 标题（包装函数、合并编号、模板字符串与三元式的标题），对每个编号判“两版”或“`TP` 里有理由”，对本段补的 16 对核两版的文件都导入并用到 `pairs` 点名的那个 `EA/` 函数；P6 之前已成对的 92 个不核，输出写明。分母的去处：两版 108（92 + 本段 16），命令行 5、任务 9、纯界面 7，收尾与发布 4（G20、H21、K17、K19，闭名单），横切的规则 1（H19，闭名单），之后的阶段 4（K13–K16，`until: "M8/P8"`）；表外 17 个登记了来处，其中只有页面版的 6 个带类。补的 11 条新故事在默认配置（chromium）里，页面版另在各自的页面配置里三个引擎跑；`F18 (API)` 一条在 `m5-demo`（三个引擎，本机，不进 CI）；默认套件 628 → 639 条、210 → 220 个文件。`nerve workspaces reactivate-member` 对不像 slug 的参数答“No workspace has this slug.”；`tools/keywords.json` 的 phase 是 `M8/P6`。

**P6 不做**：CI 的预算、期限与作业结构（e2e 维持 C4，负责人 2026-12-10）；新依赖（工具只用 Node 的内置模块）；迁移；网页与契约的改动（P6 只改 `e2e/`、`tools/`、`Makefile` 的一行、`knip.jsonc` 的一行、T2 的 Go 与文档）；已成对的 92 个的“同一组断言”（设计 §12 的 P6 只核新补的）；`e2e/acceptance/`、`e2e/drills/` 的故事（主控的验收与慢的演练，不算版本，§3 R3）。

## 2. 交付合同

### 2.1 P5 的回填、phase 与本段阶段记录的骨架（T1，只改文档，可派实现代理）

原件：`A/progress.md:496-532`（37 行，“检查点 1（主控）完”到末尾的“交 P6”），`A/review-limited.md`（0/0/0/2 Nit），`A/cp1-*`、`cp1b-*`、`fin-*` 的收据，`A/ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`，归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读）；与本节不符以原件为准、写台账。起草核过的（预检逐个复核）：分支 CI 2 48652026858 @ `248161ae` server 701 / 721 / 621 秒（bootstrap 319.912 / 659.382 / 558.614），web 484 / 447，e2e 888 / 1056；最终分支 CI 48667860607 @ `f8ccba41` 722 / 832 / 656（323.983 / 762.782 / 598.449），709 / 630，863 / 1236；main CI 48673620241 @ `8439bdcf` 838 / 694 / 627（355.754 / 639.650 / 569.582），443 / 625，1203 / 958（e2e (1) 装浏览器一步 259 秒，C4 的在线安装）；四次都在映像 20261129.29.1、七个作业 success。

1. **`SR5` 的状态行、`:3`、`:8` 与 §5、§6**：状态改“已完成（2026-12-11）”（合并、main CI、Task 数）；`:3`、`:8` 写的“检查点 1 与分支 CI 2 由主控回填 §5、§6”照实改为已回填；§5 的“检查点 1 与分支 CI 2”一行照 `A/progress.md` 的检查点 1（HEAD `248161ae`；`final.sh cp1` 全 exit 0；`extra-pages.sh cp1` 五组各跑两次（chromium 与 firefox、webkit 单独）、十次都 exit 0（起草照 `A/progress.md:496` 写的“十二个配置”是主控在 P5 台账里的笔误，收据是十次，`PR:48`、`:57`）；`cp1-quick.sh cp1` 两张 exit 1 是主控脚本的规则错——default-list 只取数而 `t14-default-total.txt` 是整行、web-scope 的列表早于 T15 改的两个注释文件——主控的 Ruling 之后 `cp1b-*` 十张都 exit 0）与分支 CI 2；作业表加三行（分支 CI 2、最终分支 CI、main CI），格式同表里已有的行；§6 的余量表加这三次的实测（停在分支 CI 1 的那一处照续）。
2. **`SR5` §9 的引言（`:297`）与新写的 §9.3–9.5**（今天止于 §9.2，这三节是新写的节，不是回填空位）：
   - §9.3 限定复核：fable，只读，`248161ae..f8ccba41`（修复轮的 5 个提交）；修复照实、可以合并；0 Critical、0 Important、0 Minor，两条 Nit（N1、N2，原文 `A/review-limited.md`）；主控：限定复核之后不再提交，N1、N2 与观察 ③ 交本段 T1、T2。
   - §9.4 终检与最终分支 CI：`final.sh fin` @ `f8ccba41` 全 exit 0（七项门禁、server 三路、默认整套、`m8-pages` 三个引擎）；`extra-pages.sh fin 248161ae` 只跑了 notifications 两条，intake、detail、list-layouts、planning-layouts 照脚本判“检查点 1 以来未变”没跑——主控的 Ruling 接受（理由照 `A/progress.md`：M4 的 store 改动由默认整套与 71 格不变证）；`cp1-quick.sh fin` 十张都 exit 0（范围列表是修复轮之后的 `fx-web-files.txt`、`fx-server-files.txt`）；最终分支 CI 48667860607 七个作业全绿。
   - §9.5 合并、main CI 与归档：`8439bdcf`（父 `8308569d`、`f8ccba41`），推送、`ls-remote` 核过；main CI 48673620241 全绿（数见本节开头）；归档 `M8-P5-integration-20261211`（主控记 2889 个文件，`archive.py verify` 由 T1 重跑）。
3. **P5 spec**：§4 的 15 个框（`P5-correctness.md:418-432`）逐个勾上、各带出处（照 P5 的 T1 对 P4 spec 的做法）；抬头写“已完成”；N1：`:108` 之后加一行“（修复轮 M2 之后：`ownLockOrder` 是 `map[string][]string`，`writesOnIssues` 已删，`writesOn(ops, "issue")` 代之；P5 SR §9.2）”。**P5 plan**：抬头写“已完成”；`:131` 之后加同样的一行。
4. **完成的标记**：`D:524`（§14 的 P5 一行）改“已完成（2026-12-11）”：合并 `8439bdcf`、main CI 48673620241；15 个 Task、修复轮四个提交（`53102492`、`d716546d`、`3fb3cc6a`、`0b162278`）与 SR 的 `f8ccba41`；默认套件 619 → 628；限定复核交来的由 P6 的 T1、T2 做。行内改。
5. **phase**：`tools/keywords.json:2` 的 `"M8/P5"` 改 `"M8/P6"`（`D:444`）。
6. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P5 交来的、4.2 基线与普查、4.3 检查的工具、4.4 改标签的对、4.5 文件的对、4.6 规划的对、4.7 Webhook 的对、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量、§7 交给 P7–P8 与收尾、§8 文档、§9 审查与集成。
- 台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P6-parity/bin`）、`t1-default-list`（“Total: 628 tests in 210 files”）、`t1-p5-verify`（`archive.py verify` P5 的归档）、`t1-p5-numbers`（台账脚本 `L/t1-p5-numbers.py`：上面各数由原件重算）。

### 2.2 限定复核的 N2 与 `reactivate-member` 的 `--slug`（T2，Go）

1. **N2**：`BS/project_write_locks_test.go:143` 与 `BS/planning_write_locks_test.go:383` 的 `func(tag string) bool { return ownLockOrder[tag] != nil }` 改为 `func(tag string) bool { _, own := ownLockOrder[tag]; return own }`（照键判，不照值；`project_write_locks_test.go` 405 行，只做净行不增的改）。变异 `t2-mut-empty-catalog`（`planning_write_locks_test.go:322` 的 `catalogOps(assetWrites, func(r assetWrite) string { return r.op })` 改为 `nil`，恰一处）：新写法下 `asset` 仍被排除，`TestWritesOnAProjectAreEachShape` 与 `TestEachWriteOnAProjectSharesItsWorkspaceFirst` 照过，失败只在纯单元一格的 ②（目录不等于标签的写）。对照 `t2-mut-empty-catalog-old`（同一变异，另把 `project_write_locks_test.go:143` 改回 `!= nil`；跨两个文件，`L/mutate.py` 嵌套调用，先例 `A/progress.md:323`、`:336`）：`createAsset` 一个写漏进 `writesOnAProject`（合成的操作里只有这一个资产的写，`project_write_locks_test.go:169`，期望在 `:181`），`TestWritesOnAProjectAreEachShape` 失败，`TestEachWriteOnAProjectSharesItsWorkspaceFirst` 在 `:281-283` 的 `t.Fatalf` 失败，② 也失败——两条的差即 N2 守住的性质。
2. **观察 ③**：`SV/modules/workspace/app/reactivate_member.go:72` 把命令行的 `--slug` 原样交给 `LockWorkspaceBySlug`；不是 UTF-8 的字节到 Postgres 答 `invalid byte sequence for encoding "UTF8"`（SQLSTATE 22021），命令报数据库错误而不是“No workspace has this slug.”，NUL 同。**本段修**（§3 R10）：在锁工作区之前，`domain.CheckSlug(slug) == domain.SlugInvalid`（不是 1–48 个 `a-z0-9-_`）即答 `domain.ErrSlugNotFound`、不查。对任何存着的行行为不变：列上的约束 `slug varchar(48) NOT NULL CHECK (slug ~ '^[a-z0-9_-]+$')`（`server/migrations/sql/00006_workspace_workspaces.sql:10`），查询是精确相等（`queries/workspaces.sql:64-66`）。与 P5 M3 的 `shared.StorableEmail` 不是同一个谓词：那里核“存不存得下”（UTF-8 且不含 NUL），这里核“像不像 slug”（`domain.CheckSlug`），更严；有上面的约束，两者对存着的行等价。次序照 P5 M3（先找账户、再找工作区，`reactivate_member.go:63-77`）；别的子命令的 `--slug`、`--email` 都已先校验，这是最后一处。
   - 格：`SV/modules/workspace/app/reactivate_member_test.go` 的 `TestReactivateMemberRefusals`（`:107`）加两行——`"acm\xe9"` 与 `"acme\x00"` 答 `ErrSlugNotFound`，调用只有 `ShareAccountByEmail`（今天多一笔 `LockWorkspaceBySlug`，RED `t2-red-app`）；`BS/reactivation_test.go` 的 `TestWorkspacesReactivateMemberErrors`（`:203`）加同样两行（`alice@corp.com`），答“No workspace has this slug.”（今天答 22021，RED `t2-red-pg`；测试在进程内调命令，NUL 传得进去）。`TestWorkspacesReactivateMemberErrors` 落第 1 路（`draft-shards`：桶 56），不是新的顶层测试；`workspace/app` 包只在第 0 路跑。修复轮 B（整审 M10）：`TestReactivateMemberRefusals` 另加 `"static"` 一行（保留而拼写合格：照查，调用多 `LockWorkspaceBySlug static`，答 `ErrSlugNotFound`）；`TestWorkspacesReactivateMemberErrors` 先以命令建 `kept`、以 SQL 把它的 slug 改为 `static`（保留之前建的工作区；建工作区的命令拒保留名），加 dave 对它答 “The account has never been a member of this workspace.” 一行——守卫只拒 `SlugInvalid`，两边都钉住（`fxb-mut-m10-reserved` 恰红这两行，`fxb-mut-m10-passes` 恰红上面的四行）。
   - 变异：`t2-mut-slug-passes`（守卫恒为假，即照旧去查）→ 两个包新加的两行（app 多一笔 `LockWorkspaceBySlug`、Postgres 答 22021）；`t2-mut-slug-refuses-all`（守卫恒为真）→ app 的表里十行里的八行（只有“no such account”“the account's lock failed”活着：账户先找），bootstrap 的“never a member”“the commit refused”两行——守卫不多拒存得下的 slug。
- 用时：两行约 0.2 秒（Postgres 的两次命令），在第 1 路；app 两行在第 0 路，毫秒级（§2.13）。

### 2.3 基线（T3，只出台账；检查点 0 在其后）

- **名单**：`t3-default-list`（628 / 210）；`t3-census`（`node L/census.mjs --json L/t3-census.json`：与 `draft-census` 的数逐个相同，不同即写台账、交主控）；`t3-configs-list`（每个会被本段碰到的配置的 `--list` 末行：默认、`m5-content`、`m5-demo`、`m6-pages`、`m8-pages`，写进 `L/t3-configs-list.txt`；T5 紧跟 T4，没有别的 Task 先改条数，T5 就与它比）；`t3-go-shards`（`python3 -I L/shard-of.py TestWorkspacesReactivateMemberErrors`：第 1 路；`TestReactivateMemberRefusals` 在 `workspace/app` 包，非 bootstrap 的包只在第 0 路跑，脚本不算它）。
- **门禁的前**：`t3-lint-web`（`make lint-web` 的本机秒数，T4 之后比）；`t3-e2e-json`（`make build` 之后整套 `--reporter=list,json`，一套容器，628 passed；之后的增量对它比；实施时第一次 global setup 的 S3 起不来、疑似环境，以 `t3-e2e-json-2` 重跑一次，`SR` §3 的 T3）。
- **余量的底**：`t3-margin-dry`（`python3 -I L/p6-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 `draft-margin-dry` 相同）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 628 passed。

### 2.4 分母与逐号的去处（起草的普查 `draft-census`，预检复核，T3 再核）

**读法**（§3 R2、R3，工具照同一个读法，§2.5）：分母是每份 `docs/v0/M<n>-*/M<n>-design.md` 里“## 2. 用户故事…”一节各表的首格（`[A-Z]\d+`）——M2 17、M3 21（W1–W12、P1–P9）、M4 22、M5 18、M6 20、M7 21、M8 19，共 138；138 行的首格都恰是 `| X12 |` 的原样。M0、M1 没有这一节（M0 的冒烟表在 §9，节名“用户故事（M0 冒烟）”，`M0-design:485-494`，`:496` 写明“不涉及 PAT 对等验收”；M2–M4 的 §2 里各有“冒烟故事的更新”的列表，不是表行）。标题：`test`、`s3Test`、`clockTest`、`deploymentTest` 与包装函数 `pageFileStory`、`fileStory` 的第一个参数里的字符串与模板字面量（三元式两个都读；故事文件里 `s3Test`、`clockTest`、`deploymentTest` 都以 `as test` 导入），形如 `<编号>[ (<标签>)]: …`，编号是 `X1` 或 `X1–X3` 以 “, ” 连起来；`S3 fixture: …` 不是故事标题（S3 存储夹具自己的生命周期测试，工具里写明的例外）。**版本**：`ES/` 下标签以 `page` 开头的是页面版、以 `API` 开头的是接口版；别的标签（`review`、`cleanup`、`catalog`、`detail`、`browser`、`acceptance`）与不带标签的不是版本；`E/acceptance/`、`E/drills/` 下的不是版本。数（`draft-census`，树 `8439bdcf`）：514 个故事标题（`ES/` 下 501；`test` 491、`pageFileStory` 16、`fileStory` 7），两版都有 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18；表外 17。

**与设计的数对**（`D:23` 是 2026-12-02 按标题普查的 127 个，`H2–H4` 算一个）：两版 87 → 92（`H2–H4` 拆成三个 +2，P3–P5 加的 K10、K11、K18 +3）；只有接口版 8 → 12（P2c 的 K2、K4、K5、K7）；只有页面版 14 → 分母里 9（W9、P9、I22、F16–F18、G19、H20 与 P4 的 K12）加表外 6（C4、C10、C12、S6–S8，§3 R2）；“命令行、任务或未标注”18 → 分母里 7（A13、A14、A16、A17、W10、W12、F4）加表外 11（C2、C3、C6–C9、S1–S5）；没有标题 5 → 18（设计列的 F2、G16、G17、H18、H19，设计漏了的 G20、H21 两行收尾，与 K1、K3、K6、K8、K9、K13–K17、K19 十一个）。F1 的 `e2e/drills/f1-slow-page-upload.spec.ts:12` 与 G18 的 `e2e/acceptance/g18-modules-switch.spec.ts:40` 不算版本（§3 R3）。

**两版都有的 92 个**（本段不核同名断言；修复轮 A 起逐个登记在 `TP` 的 `before`，只减不增，§2.5）：A1–A12、A15；W1–W8、W11；P1–P8；I1–I20；F5–F12；G1–G13、G15；H1–H17；K10、K11、K18。

**其余 46 个的去处**（“类”见 §3 R4；`TP` 的 `until` 见 §2.5）：

| 编号 | 今天 | 去处 | 依据 | Task |
|---|---|---|---|---|
| A13、A16、A17 | 不带标签的标题（`a13-reset-password.spec.ts:11`、`a16-set-email.spec.ts:10`、`a17-create-user.spec.ts:10`） | 命令行 | `nerve users reset-password`、`set-email`、`create`（`M2-design:78`：“命令行和后台任务的故事（A13、A14、A16、A17）没有页面版本”） | T4 |
| W10、W12 | 同上（`w10-…:12`、`w12-…:22`） | 命令行 | `nerve workspaces create`、`reactivate-member`（`M3-design:111`、`:113`） | T4 |
| A14 | 同上（`a14-session-cleanup.spec.ts:9`） | 任务 | 清理过期会话的周期任务 | T4 |
| I21 | 接口（`i21-purge.spec.ts:289`） | 任务 | `cleanup.purge_deleted`（`M4-design:132`：“只有任务一条路”） | T4 |
| F15 | 接口（`f15-cleanup.spec.ts:37`） | 任务 | 未完成的上传、未绑定的准备件、过期的墓碑由清理任务做（`M5-design:47`） | T4 |
| G16 | 没有 | 任务 | 自动归档的周期任务跳过未结束的迭代与模块里的工作项（`BS/issue_auto_archive_planning_test.go:34`） | T4 |
| K2、K4、K5 | 接口（`k2-webhook-delivery.spec.ts:169`、`:86`、`:225`） | 任务（告知负责人，§7） | 投递（`webhook.drain`）：核的是接收端收到的负载、头与签名、重试与停用；投递由用户的写触发，但用户的写不是它的主体（`D:470` 点了“投递”）；K5 的停用原因在页面上是 K12 的 `k12-webhook-detail-pages.spec.ts:245` | T4 |
| K3、K8 | 没有 | 任务（同上） | 连带事件的投递（`BS/webhook_cascades_test.go`、`webhook_external_types_test.go`、`webhook_relation_readings_test.go`）；删除之后不投与 60 天清理（`BS/webhook_retry_test.go:190`、`webhook_purge_test.go:21`） | T4 |
| P9 | 页面（`p9-guest-profile.spec.ts:11`） | 纯界面 | P9 自己的行为——卡片不发请求、写“没有权限”——只在页面上（`M3-design:122` 接口版本一格“—”）；它背后的拒，`I19 (API)` 与 `I19 (page)` 已核（`i19-member-issues.spec.ts:142-149`、`:497`：访客三种关系都答 403） | T4 |
| I22 | 页面（`i22-session-switch.spec.ts:20`、`:118`） | 纯界面 | 另一个标签页换账户、后退前进之后迟到的回答不写进新页面（`M4-design:133` 接口版本一格“—”） | T4 |
| F16、F17 | 页面（17 条、`f17-…:8`） | 纯界面 | 换宿主与迟到的回包（`M5-design:48`）；读屏、焦点、请求中不能重复提交（`:49`） | T4 |
| G19、H20、K12 | 页面（17 条、26 条、6 条） | 纯界面 | 三行都是“页面：…”的形状（`M6-design:46`、`M7-design:47`、`D:43`：键盘与焦点、换会话与迟到的回答）；K12 的页面三格另标上 K1/K9、K6、K7，作那三个编号的页面版（§2.10）；`k12-webhook-pages.spec.ts:27-28` 自己写 K12 是“the page versions of the API stories” | T4 |
| G20、H21、K19 | 没有 | 收尾与发布（闭名单，负责人 2026-12-12） | 各 M 的收尾：旧服务与地址、到期的关键词例外、死成员，由关键词守卫、knip 守 | T4 |
| K17 | 没有 | 收尾与发布（同上） | 对等本身：由本段的检查守 | T4 |
| H19 | 没有 | 横切的规则，由 Go 测试逐格核（闭名单，负责人 2026-12-12） | M7 的权限矩阵逐格由 Go 的 `TestPermissionMatrix` 核；H13 是读的故事，没有落库可共用 | T4 |
| K13–K16 | 没有 | 之后的阶段（`until: "M8/P8"`） | P7a、P7c 加 K13 的接口版（`GET /instance` 的版本与源码）与页面版（帮助菜单）；K14（发布物）、K16（内存实测）由 P7a、P7c 做成之后补版本或归类；P7b 定 K15 的演练（§5） | T4 |
| W9 | 页面（`w9-deactivation.spec.ts:268`）；不带标签的 `:30`（“by the API and by the command”） | 改标签 `W9 (API)`，页面一格移到新文件 | §2.6 | T5 |
| G17、H18 | 没有 | 改标签，以已有故事里调同一个断言的格成对（负责人 2026-12-12） | §2.6、§3 R5 | T5 |
| F4 | `F4 (browser)`（`f4-s3-storage.spec.ts:12`） | 以 F9 的两版成对（`F4, F9 (API)`、`F4, F9 (page)`，都跑 `[local]` 与 `[s3]`），`F4 (browser)` 不动 | §2.6、§3 R11 | T5 |
| F1、F3 | 接口 | 补页面版 | §2.7 | T6 |
| F2 | 没有 | 补两版（拒绝） | §2.7 | T7 |
| F13、F14 | 接口 | 补页面版 | §2.7 | T8 |
| F18 | 页面（`f18-default-deployment.spec.ts:39`，`m5-demo`） | 补接口版（`m5-demo`） | §2.8 | T9 |
| G14、G18 | 接口 | 补页面版 | §2.9 | T10 |
| K1、K6、K9 | 没有 | 补接口版，K12 的页面三格标上 K1/K9、K6 | §2.10 | T11 |
| K7 | 接口（`K4, K7 (API)`） | K12 的投递记录一格标 K7 | §2.10 | T11 |

**表外的 17 个**（登记来处，不计入分母，§3 R2）：S1–S4（`M0-design` §9“用户故事（M0 冒烟）”，`:485-494`；`:496` 写明“不涉及 PAT 对等验收”）；S5（M2/P5 收尾加的维护页，`618a6594`）、S6–S8（M3 收尾加的弹窗、中文、侧栏的键盘，`1852382`、`1c7ed38a`、`7661b0ac`；M2–M4 的 §2 列它们在“冒烟故事的更新”里，不是表行）；C2–C4、C6–C10、C12（`M4-design` §9.7“控制者的浏览器核对”，`:1833-1847`；M5 设计 `:29` 并称“M4 已完成的 `I` / `C` 编号”；M3 的 §9.7 同号的 C 没有标题）。设计 `:458` 要“只有页面版的 14 个”写明理由：其中表外的 C4、C10、C12、S6–S8 在 `outside` 里带 `class: "ui"`（键盘、焦点、编辑器块的晚到、浏览器兼容、中文、侧栏），工具核（§2.5 规则 4）。

**之后**：两版 108、命令行 5、任务 9、纯界面 7、收尾与发布 4、横切的规则 1、之后的阶段 4，共 138。

**发现差时**（`D:398` 的风险）：补的一版调同一个断言函数而它对另一版的落库不成立，即页面与接口的写不同：**停下报告**，不改断言、不放宽夹具凑配对。主控判根因：在本段的范围里（e2e 的写法、夹具）由那个 Task 修；要改产品（网页或 nerve）的，主控另插一个修根因的 Task（RED/GREEN、变异，`SR` §3 记），跨模块或改用户可见行为的报负责人（§7）。M6 定下、G15 (page) 已验的“迭代关着时迭代页不列工作项”不是这种差（§2.9）。

### 2.5 机械检查：`tools/parity.mjs`、`tools/parity-read.mjs` 与 `tools/parity.json`（T4）

**文件**：新 `tools/parity.mjs`（入口：读 `TP`、规则 4–7、输出）与 `tools/parity-read.mjs`（读设计与标题、导入，规则 1–3 与自检的样本）——工具要有样本、七条规则、登记的读写与导入的核，估 330–420 行，一开始就拆成两个文件，各在 400 之内（T4 时 `parity-read.mjs` 377、`parity.mjs` 220）；只用 Node 的内置模块。修复轮 A 之后四个文件（整审 M12、M4）：`parity.mjs` 296 行（规则 4–7 收成一个纯函数 `judge(registry, designs, specs, phase)`，先以 `JUDGED` 自检）、`parity-read.mjs` 331（读法与规则 1–3）、新 `tools/parity-samples.mjs` 219（`SAMPLES` 原样搬来再加修复轮的样本，与新的 `JUDGED`）、新 `tools/parity-lex.mjs` 88（手写的词法 `lex`、`lineOf`，原样搬来）；`knip.jsonc` 不改（新的两个由导入找到）。新 `tools/parity.json`（`TP`，§3 R6）。新 `tools/phase.mjs`：`PHASE_RE`、`CLOSEOUT`、`parsePhase`、`comparePhase` 从 `tools/keywords.mjs:23-37` 原样搬来（四个名字；`CLOSEOUT` 只由 `parsePhase` 读，不导出——knip 不许未用的导出，`SR` §3 的 T4），两个工具共用（§3 R9）；`tools/keywords.mjs` 改从它导入（`PHASE_RE` 在 `:61`、`:116` 还有读者），纯搬移，关键词守卫的样本照过。`Makefile` 的 `lint-web` 在 `node tools/i18n-keys.mjs` 之后加 `node tools/parity.mjs` 一行，它上面的说明与目标的帮助文字各加半句；`knip.jsonc` 根工作区的 `entry` 加 `tools/parity.mjs`（`:10`，与那两个工具同列；`parity-read.mjs` 由它导入，不另列），说明随之。用法 `node tools/parity.mjs`（在哪儿跑都行，同 `i18n-keys.mjs`）；读 `tools/keywords.json` 的 `phase`（phase 只有一处）。

**`TP` 的形状**：
```json
{
  "pairs": [{ "id": "F1", "assert": "storage:expectStoredAsset" }],
  "before": ["A1–A12", "A15", "W1–W8"],
  "reasons": [
    { "id": "A13", "class": "command", "lacks": ["API", "page"], "why": "…" },
    { "id": "F1", "lacks": ["page"], "until": "M8/P7", "why": "P6 T6 补页面版" }
  ],
  "outside": [{ "id": "C4", "class": "ui", "source": "M4 设计 §9.7", "why": "…" }]
}
```
- `pairs`：本段补成的对，每条点名两版共用的那一个函数（`<EA 下的模块>:<导出名>`，§3 R7）。`reasons`：每个没有两版的分母编号一条；`class` ∈ `command`（命令行）、`task`（任务）、`ui`（纯界面）、`closeout`（收尾与发布，只许 G20、H21、K17、K19）、`crosscut`（横切的规则，由 Go 测试逐格核，只许 H19）——后两个是负责人 2026-12-12 定的闭名单（`D` §15 J），名单写死在工具里；没有 `class` 的条目必须带 `until`（一个比 `keywords.json` 的 phase 晚的阶段：`comparePhase(until, phase) <= 0` 即到期，同 `keywords.json` 的例外）。`outside`：表外的编号、来处，有且只有一种版本的带 `class`；只许工具里写死的 `OUTSIDE` 17 个（S1–S8、C2–C4、C6–C10、C12，整审 M1）。`before`（修复轮 A，整审 I1）：P6 之前已成对的 92 个（§2.4 的写法：编号或 `A1–A12` 这样的范围），不核同名断言；工具里另有写死的上限 `BEFORE_P6`（同样的 92 个），`before` 只许它的、每个都要有两版——只减不增，汇总的“92 个不核”取它的个数。`until` 另不晚于 phase 所在 M 的收尾 `M<n>/closeout`（整审 M1）。

**规则**（每条至少一个让它失败的变异，plan 的“性质与变异”与 T4；失败时逐条写编号与原因，exit 1）：
1. **自检**（照 `i18n-keys.mjs` 的 `SAMPLES`）：工具先以文件里的样本核自己的读法——一段小的设计（“## 2. 用户故事”的表、另一节的表、一节写明的非分母的“用户故事”）、几段 spec 的源码与期望的结果：普通的 `test("X1 (page): …"`、标题在下一行的 `pageFileStory(`、`X2, X3 (API)`、`X4–X6 (page)`、`` `X7 (page, ${kind}): …` ``、三元式的两个模板、`test.describe("…")`（不带编号，不是标题）、`test.describe("X1 (page): …")`（像标题而不在被读的调用里 → 规则 3 失败）、`S3 fixture: …`（例外）、`test.skip("X9 (page): …"`（规则 3 失败）、测试体里的 `test.skip(条件, "…")`（第一个参数不是标题，不读；今天有一处，`h8-intake-close-page.spec.ts:104`）、被注释掉的测试（不读）、`test("X2-X4 (API): …"`（连字符，规则 3 (a) 失败）；四个不该报的反例（规则 3 (b) 不认，re-118 重要 1）：`w.item("W1", …)`、`page.keyboard.press("F6")`、`testInfo.attach("K11 (page)", …)`、`"S2 visible only with a grant"`；五段导入（规则 6 的读法，re-118 m6）：多行的导入（算）、`import type { X }`（不算）、`{ type X, Y }`（只算 Y）、`X as Y` 而文件里用 `Y`（算）、导入而没有用到（不算）。不符即 `parity: reads its samples wrongly` 退出。修复轮 A 加的样本（整审 I2、M2、I4）：测试对象的 `.only`（`test.only`、`test.describe.only`）、组的 `.skip`（`test.describe.skip`）、体内不认得的 `test.fixme(…)` 与 `testInfo.skip()`、`SKIPS` 里一条找不到的、一个首参里两种标签的三元式、读哪些文件（`.spec`、`.test` 与 `.ts`、`.tsx`、`.js`、`.mjs`、`.cjs`）、设计里 `| X3–X4 |` 的范围行与一份读不出编号的设计。规则 4–7 另有 `JUDGED`（整审 M4）：一个判得干净的小世界与 17 处改动，各带它必须给出的全部问题（两份闭名单的两边、`before` 的五种、`outside` 加宽、`until` 过了 M 的收尾与恰在收尾、到期、`class`、`until` 与 `assert` 写成数组或不是类名的名字）；判错即 `parity: judges its samples wrongly`。
2. **分母**：每份 M 设计至多一节“## 2. 用户故事”；有编号的设计不少于 7 份（M2–M8）——修复轮 A（整审 I4）改为：除了工具里写明的 `NO_STORIES`（M0、M1），每份 `M<n>-design.md` 都要读出编号，§2 的表里既不是表头（`| 编号 |`）、分隔行，也不是 `| X12 |` 故事行的一行即失败（如 `| K20–K21 |`、`| **K20** |`），不再静默略过；同一个编号出现在两份设计里即失败；名字含“用户故事”的二级标题不在 §2 的，除了工具里写明的 M0 §9，即失败（以后有人把故事表放在别的节，不会被静默略过）。
3. **标题**（`E/{stories,acceptance,drills}/**/*.spec.ts`——修复轮 A 起是这三个目录下 Playwright 默认的 `testMatch` 会跑的文件，`SPEC_FILE` = `/\.(?:spec|test)\.[cm]?[jt]sx?$/`，整审 M2——去掉注释之后；被读的调用是 `test`、`s3Test`、`clockTest`、`deploymentTest`、`pageFileStory`、`fileStory`，带或不带 `.only`、`.skip`、`.fixme`、`.fail`；主控照 re-118 重要 1 取两句）：**(a)** 被读的调用的第一个参数里，以 `[A-Z]\d+` 开头的字面量都要解析得出，除了 `S3 fixture: ` 开头的，否则“a story title it cannot parse”；**(b)** 别处的字面量，只有形如“标题的头”的——编号（`–`、`-`、`—` 的范围与 “, ” 的列表）、可有的 `(标签)`、再接 `: `——才算，否则不管；这样的即“a story title outside a test the tool reads”。不写成“以编号开头的字面量”：今天别处有 261 个以 `[A-Z]\d+` 开头的字面量（`"B01"`、`"W1"`、`"F6"`、口令等），都不是标题。两句在今天的树上都是 0 处：re-118 的探针 `L/probes/re118-titles/firstarg-out.txt`（538 个被读的调用，首参以编号开头而解析不出的 0 个）与 `narrow-out.txt`（别处 261 个里“标题的头”0 个）。带故事标题的 `.skip`、`.fixme`、`.only`、`.fail` 失败（不跑的测试不是版本）。修复轮 A（整审 I2、M2）另：测试对象的 `.only`（不带标题也算）与组的 `.skip`、`.fixme`（`test.describe.skip(…)`）即失败；别的不是带标题声明的 `.skip(`、`.fixme(`（体内的 `test.skip(条件, …)`、`test.fixme()`、`testInfo.skip()`）失败，除非工具里的 `SKIPS` 按文件与调用登记了理由，每条要恰找到一处（今天恰一条：`h8-intake-close-page.spec.ts` 的 `test.skip(browserName === "webkit"`）；一个首参里的标题种类不一（三元式的 `(page)` 与 `(API)`）即 “one test titled as two kinds of version”、两个都不算。读不下去的也响亮地失败（T4 加，今天 0 处）：裸调用的首参里没有字面量或首参不闭合即“a test whose title the tool cannot read”，字符串、模板、注释、正则不闭合即“the tool cannot read it”。`e2e/fixtures/*.ts` 里每个 `export const X = ….extend` 的 `X` 都在调用名单里（新的测试对象要教给工具）。
4. **每个标题里的编号**在分母里或在 `outside` 里；`outside` 的编号只许 `S\d+`、`C\d+`（修复轮 A 起只许 `OUTSIDE` 的 17 个，整审 M1），每个都有标题、不在分母里；有且只有一种版本的带 `class`（照规则 5 判那个类），没有版本的不带。
5. **每个分母编号**：两版都有，或 `reasons` 里恰一条；`reasons` 的每个编号都在分母里；条目的 `lacks` 等于实际缺的；有两版的不许有条目（过期的理由）；`ui` 要有页面版、没有接口版；`command`、`task` 没有页面版；`closeout` 恰是 G20、H21、K17、K19 这四个（别的编号用它、或这四个里有不用它的，都失败），`crosscut` 恰是 H19；`until` 到期即失败，晚于 phase 所在 M 的收尾也失败（修复轮 A，整审 M1）。
6. **新补的对**（`pairs`）：分母里两版都有的编号要在 `pairs` 或 `before` 里（修复轮 A，整审 I1：之前只核 `pairs`，漏登的一对不报、汇总却说它“P6 之前已成对”），`before` 只许 `BEFORE_P6` 的、每个都有两版；`pairs` 每个都在分母里、有两版；`assert` 点名的函数，有一个接口版的文件与一个页面版的文件（**不同的文件**）都以值导入（多行的导入、行内的 `type`、`import type`、`as` 都认；`type` 的不算）从 `e2e/fixtures/assert/<模块>` 取了它，且导入之外在文件里用到它（按导入后的本地名）。
7. **登记的整洁**：`pairs`、`reasons`、`outside`（修复轮 A 起连同 `before`）里每个编号至多一处；键只有上面这几个；`why`、`source` 非空，`assert` 形如 `<模块>:<名>`；`class` 是五个类名之一的字符串（`typeof` 与 `Object.hasOwn`，整审 I3：`in` 放过 `"constructor"` 与 `["closeout"]`），`until`、`assert` 也要是字符串。
- **输出**：成功时一段汇总——分母 138（逐份设计的数）、表外 17、两版 N、本段的对 M 个已核点名的断言、“P6 之前已成对的 92 个不核（M8 设计 §12 的 P6）”（修复轮 A 起 92 取 `before` 的个数）、各类理由的个数、带 `until` 的条目与到期的阶段。
- **用时**：本机约 0.3 秒（`draft-census` 读同样的文件 0.25 秒），在 web (1) 的 Lint 一步里。
- **T4 时的 `TP`**：`reasons` 照 §2.4 的表——命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1、K13–K16 `until: "M8/P8"`，本段要补或改标签的 16 个（W9、G17、H18、F4、F1、F3、F2、F13、F14、F18、G14、G18、K1、K6、K7、K9）`until: "M8/P7"`（P7a 把 phase 设为 `M8/P7` 时到期，本段之内必须清完）；`pairs` 空；`outside` 17。之后每补成一对，就在同一个提交里删它的 `until` 条目、把它连同点名的函数加进 `pairs`。

### 2.6 改标签的对（W9、G17、H18、F4：T5）

改标签只改标题里的编号与标签，断言不改。每个配置的 `--list` 前后条数相同（`t5-configs-list` 对 `t3-configs-list`；默认多一个文件，条数不变；`m6-pages` 的 `grep` 认的是“某编号 (page)”这一段，`G5, G17 (page)` 里有 `G17 (page)`，照样选中；`m5-content` 不认标签）。
1. **W9**（`pairs`：`workspace:expectMembership`）：`w9-deactivation.spec.ts:30` 的 `W9:` 改 `W9 (API):`（它就是接口版：“by the API and by the command”）；页面一格（`:268-331`）原样移到新文件 `ES/workspace/w9-deactivation-page.spec.ts`（两版要在不同的文件里，§3 R7；`w9-deactivation.spec.ts` 331 → 262 行，两个文件的文件头说明照 W3 两个文件互指的写法改），接口文件随之删去挪走之后没用的导入（`accountStateOf`、`signInPath`、`watchPage`、`expectQuietConsole`、`answerTo`、`holdAnswer` 等，照 tsc、oxlint、knip 判）。两版共用的是 `EA/workspace.ts` 的 `expectMembership`；“被拒时库不变”两版不同法（接口版是内联的六张表的快照，页面版是 `accountStateOf`），照实。
2. **G17**（M6 的权限矩阵；`pairs`：`progress:expectCountedInDatabase`）：`g5-cycle-progress.spec.ts:38`、`g5-cycle-progress-page.spec.ts:41`、`g12-module-progress.spec.ts:21`、`g12-module-progress-page.spec.ts:46` 改为 `G5, G17 (…)`、`G12, G17 (…)`——四条都核“walt，acme 的管理员兼 Web 只看自己的访客，计数只算他看得见的”（G5 的两版与 G12 (page) 是两个，G12 (API) 是一个，Plan，`g12-module-progress.spec.ts:114-124`；`g5-cycle-progress.spec.ts:138`、`g5-cycle-progress-page.spec.ts:190`、`g12-module-progress-page.spec.ts:205`），两版调 `expectCountedInDatabase(db, …, walts, walt.id)`，即 G17 行的“访客读到的计数只算他能看见的工作项”与“工作区管理员兼访客”两格。整个矩阵仍是 Go 的 `TestPermissionMatrix`。
3. **H18**（M7 的删除图；`pairs`：`workspace:expectWorkspaceDeleted`；这一对的范围只是**工作区**删除的盖章，`SR` §4.4）：`w3-workspace-settings.spec.ts:32` 与 `w3-workspace-settings-page.spec.ts:14` 改为 `W3, H18 (…)`。这一格照实是：删除**工作区**时，工作区之下每张表的行（`EA/catalog.ts` 的 `workspaceTables` 以目录读，`furnish` 给 M7 的通知、视图、收藏、最近访问、收集箱各造了行）与工作区同一时刻、同一人盖上删除（异步的表 15 秒内），两版删工作区之后都调 `expectWorkspaceDeleted`。它不是设计写的“立即不可见”的全部，也只是三种删除里的一种；项目与工作项的删除、60 天的清理（I21 的任务）由 Go 的删除组合测试与 I21 核。
4. **F4**（`pairs`：T5 时 `storage:assetRows`，修复轮 B 起 `storage:expectBoundToComment`；§3 R11）：`f9-comment-assets.spec.ts:14` 的 `F9 (API):` 改 `F4, F9 (API):`，`f9-comment-files-page.spec.ts:14` 的 `F9 (page):` 改 `F4, F9 (page):`。两者经 `fileStory`、`pageFileStory` 各注册 `[local]` 与 `[s3]` 两份、跑同一段断言，即 F4 行的前半句“local 和真实 S3 兼容服务通过同一契约”，T5 时两版都调 `EA/storage.ts` 的 `assetRows`——页面版只用它核一个删掉的文件、接口版核被拒与发出的一组，同名而不是同一件事（整审 I5）。修复轮 B 把页面版局部的 `bound()` 抽成 `expectBoundToComment(db, id, commentId | null)`（同一个查询 `SELECT comment_id FROM file_assets WHERE id=$1`），页面版六句改调它（期望不变），接口版在被拒的发之后（attachment 不绑）与发出之后（image、attachment 绑在这条评论上，spare 不绑）各加，两版经同一个函数核“评论的文件绑在哪条评论上”；变异 `fxb-mut-i5-unbound`（新评论不绑附件）恰红两版的这一句。`F4 (browser):`（`f4-s3-storage.spec.ts:12`，以 PAT 准备与确认、在登录页上以 `fetch` 发存储的请求：CORS、`File` 自带的长度与类型）标签不动，作这一行浏览器一半的补充，不算版本。
- `TP`：W9、G17、H18、F4 进 `pairs`（连同点名的函数）、删 `until` 条目。
- 变异（工具一级，命令 `node tools/parity.mjs`）：`t5-mut-w9-shared`（`w9-deactivation-page.spec.ts` 的 `expectMembership` 导入改名）→ W9；`t5-mut-g17-shared`（`g5-cycle-progress-page.spec.ts` 与 `g12-module-progress-page.spec.ts` 的导入都改名，嵌套 `mutate.py`；只改一个，另一对还在）→ G17；`t5-mut-h18-shared`（`w3-workspace-settings-page.spec.ts`）→ H18；`t5-mut-f4-label`（`f9-comment-files-page.spec.ts` 的标题改回 `F9 (page):`）→ “F4 缺页面版、没有理由”。改标签不改行为，没有性质一级的变异。

### 2.7 文件的补版（F1、F3：T6；F2：T7；F13、F14：T8）

共同：新的页面版只跑 local：`E/fixtures/profile-image-wire.ts` 的 `test` 与它的 `imageWorld`（`pageFileStory` 的 `[local]` 一半），登录与 `watchPage` 来自 `contentFilesPage(imageWorld, info, …)`（`E/fixtures/content-files-page.ts:112`）；修复轮 B（整审 M11）给它加 `attachments(issue)`——打开工作项页、展开附件小部件，给出 `widget` 与 `preparation()`（等下一次 `POST /api/v0/assets` 的回答）——F1、F2、F3、F13 的页面版共用，谓词与断言不变。收尾：`contentFilesPage` 的 `finish()` 今天只核 `oldApiRequests`、`pageErrors`、`cspViolations`、`apiFailures`，`ES/files` 里没有一处调 `requestsElsewhere` 或 `expectQuietConsole`；新故事在 `finish()` 之外加这两样，按引擎的预期行照 `E/fixtures/cycle-pages.ts:302` 的 `failedLoads`；若某个引擎的控制台不稳，停下报告，不放宽夹具（`watchPage`、`requestsElsewhere`、`cspViolations`、`expectQuietConsole`）。每个性质一句 `expect.soft`；数据库断言经 `db`；时刻取运行的业务时钟的相对值。新文件加进 `E/playwright.m5-content.config.ts` 的 `testMatch`（`:7-8` 的名单，内容的文件页在三个引擎里跑，`L/extra-pages.sh`）。新的断言进 `EA/storage.ts`（86 行，T6–T9 加完 180，修复轮 B 之后 198），抽的时候不改断言的意思；两版期望相同的写成 `expect…` 的断言函数、期望作参数（照 `M2-design:76` 的约定）。

1. **F1 (page)**（`ES/files/f1-upload-page.spec.ts`；`pairs`：`storage:expectStoredAsset`）：在工作项的页上以附件的选取器选一个附件（不用夹具的 `files.transfer`：它在拿到 id 之前会硬失败），id 取自准备的回答（`page.waitForResponse`）；页面说一次“File uploaded.”，附件区列出它一次；下载那一笔的回答（`page.waitForResponse` 读 `/static/local/` 的 GET，下载的文件上读不到）的 `Content-Disposition` 是 `attachment`，浏览器下载的文件（`files.downloaded`，F8 (page) 同法）的字节就是选的那些；`expectStoredAsset(db, id, { kind: "ISSUE_ATTACHMENT", name, size, uploaded: true, bound: true })`（新：取 `entity_type`、`attributes->>'name'`、`size::int`、`is_uploaded`、`bound_at IS NOT NULL`，`00034_asset_file_assets.sql:10-16`）。相对 F8 (page)（`f8-issue-attachments-page.spec.ts:56-70`、`:133`：准备、一笔 PUT、恰一笔确认、行已上传已绑定、下载的字节），新核的是 `Content-Disposition` 与库里的名字、大小、种类。重复的确认两版都不写。接口版 `f1-upload.spec.ts` 今天只取 `{ api }`：先加 `db`，13 个情形各加一句 `expectStoredAsset`（照情形的种类与宿主，只加断言，已有的不改）。
2. **F3 (page)**（`ES/files/f3-publication-page.spec.ts`；`pairs`：`storage:assetRows`）：页面上传一个附件，以 `page.on("request")` 记下它那一笔 PUT 的签名地址；确认之后，测试以同样长度的别的字节向 **nerve 自己的地址**（`nerve.baseURL`，不经录请求的代理：代理会记下每一笔 PUT，让后面的 `wirePuts()[ordinal]` 错位）重放——存储答 409 `asset.object_exists`，`assetRows(db, [id])` 前后相同，页面上下载的仍是第一份字节。409 说的是“这个暂存键上已有对象”（确认之前的第二笔 PUT 也得它），不专属“定稿之后”；这一版相对 F1 (page) 多核的是“重放之后页面下载的仍是第一份”。接口版 `f3-publication.spec.ts:37` 的 `rows()` 改调已有的 `assetRows`（同一个 `to_jsonb` 查询，F9–F12 的两版都在用；不另加 `assetRowOf`）。
3. **F2 (API)**（`ES/files/f2-refusals.spec.ts`）与 **F2 (page)**（`ES/files/f2-refusals-page.spec.ts`）（`pairs`：`storage:expectIssueAssets`）：上限是实例的 `file_size_limit`，两版都读 `GET /api/v0/instance` 的回报、不写死（网页拒的依据就是这个值，`upload-policy.ts:47`；今天 5242880 字节，`server/configs/config.yaml:185`，test 不覆盖），超限的文件多一个字节（今天 5 242 881），在 Playwright 50 MB 的上限之内。接口版只跑 local（签名与长度是本地存储的协议），照 `f1-upload.spec.ts` 的世界：准备超限的附件答 413 `asset.too_large`、`expectIssueAssets(db, issue, [])`；准备好之后以另一个长度 PUT，存储答 400 `asset.invalid_upload`，确认答 409 `asset.object_missing`（`complete_storage.go:85-86`），行未上传（`expectIssueAssets` 的 `uploaded: false`）；签名地址的查询串是 `payload=…&tag=…`（`local/token.go:40`），改 **`tag` 一段中间**的一个字符（改最后一个字符会让非规范的 base64 在验签之前被拒，`:75`、`:90-92`；改 `payload` 则验签之后还有 JSON、规范化与键的检查，拒不拒看改到哪个字段），存储答 403 `asset.invalid_signature`、什么也没存（以确认答 409 `asset.object_missing` 观察，`expectIssueAssets` 的那一行未上传）。页面版：在工作项的页上选一个超限的附件——网页在选文件时就拒（`upload-session.ts:81-95` 的 `"size"`），附件区画 `content_files.errors.size`（“Choose a non-empty file within this server’s upload size limit.”，`picker.tsx:204`、`common.json:43`），“Upload file” 是禁用的；观察到的事实：没有准备的请求、`expectIssueAssets(db, issue, [])`；再选一个合格的，照常上传（`chooseAttachment`），`expectIssueAssets` 列出它、已上传。不进这两版的：“类型伪造”由 F3 (API) 核（`f3-publication.spec.ts:64-84`，422 `asset.content_invalid`）；失效的签名要等签名过期，由 Go 的 `asset_transfer` 一类测试核；慢于 15 秒的上传是 `e2e/drills` 的演练与 `TestRawStorageDefaultSlowUpload`（`M5-design` 的 P8 记录 F2 一行）。
4. **F13 (page)**（`ES/files/f13-permissions-page.spec.ts`；`pairs`：`storage:assetCountOf`）：两版共用的是同一个性质“降为访客之后，他在工作项上的上传被拒、不写行”。接口版 `f13-permissions.spec.ts` 加一格：降为访客之后，访客准备一个新附件答 403 `forbidden`，前后各一句 `assetCountOf` 相等——排在 `:67` 之后、`:68` 之前，403 与两句 `assetCountOf` 都用 `expect.soft`（今天的断言都是硬的 `expect`，排在 `:68-80` 之后则变异下测试先停在 `:80`、新格跑不到；re-118 m4 ②）（只加不改；今天 `:45`、`:63` 的两处行数夹的是“管理员动不了别人的准备件”，改调 `assetCountOf`、期望不变）。页面版：成员在自己的工作项页上传一个附件（确认）；所有者经接口把他降为访客，**页面不重读角色**（上传的控件由存着的项目角色决定，不重读才留着；F16 (page) 是用 `learnRole` 逼它重读的）；他在同一页再传一个——403，写成两句：准备的回答 `[403, "forbidden"]` 与行内的话“Your role does not allow this.”（`errors.json:39`），`assetCountOf` 前后相等；所有者再经 `DELETE /api/v0/project-members/{id}` 把他移出项目——之前**不先下载**那个附件（否则读的是缓存的授权，照样下得到），他点下载，发 `GET /api/v0/assets/{id}` 答 404，行内说“The file does not exist, or you cannot access it.”（`errors.json:3`，`asset_not_found`）。`finish()` 只许这两笔失败，另以一句 soft 核 `watch.apiFailures` 恰是这两笔（P4 `expectEnded` 的写法）。修复轮 B（整审 M8）：`assetCountOf(db, accounts)` 只数 `user_id`（申请人）在故事自己的账户 `[owner, other]` 里的行——默认套件的 worker 并行写 `file_assets`，整表计数会被别的故事的一行改变（探针 `fxb-red-m8-page`、`-api` 在旧的计数上红、`fxb-green-m8-*` 在新的上过）；按申请人而不按工作项，因接口版的一对（管理员复制别人的准备件被拒）放行时那一行是 owner 的 `USER_AVATAR`、不在工作项下。两版同改，期望不变。
5. **F14 (page)**（`ES/files/f14-deletion-page.spec.ts`；`pairs`：`storage:expectCommentFileStamp`）：评论的作者（修复轮 B 起是所有者删另一个成员的评论，见本项末）在工作项的页上删掉带附件的评论（网页的评论删除没有确认框，点 “Delete” 即发，`WEB/components/comments/quick-actions.tsx:66-79` 的删除动作直接调 `removeComment`）——`expectCommentFileStamp(db, assetId, authorId, deleterId)`（作者与删除者同一人）：附件的行与评论同一时刻、同一人盖上删除；新的取内容的授权（`GET /api/v0/assets/{id}/content`）答 404 `asset.not_found`；工作项自己的附件的行不变（`assetRows`）。评论与两个附件由所有者经接口建（`fileWorld` 的评论），页面只删。修复轮 B（整审 M6）：作者与删除者同一人时，盖章写成作者的服务端照过（`fxb-red-m6-f14`）；网页对项目管理员在别人的评论上也给 “Delete”（`WEB/components/comments/quick-actions.tsx:42-45` 的 `canDelete`），所以改为另一个成员（other，加进工作区与项目）经接口建评论与它的附件、所有者在页上删，`expectCommentFileStamp(db, assetId, other, owner)`，同接口版；`fxb-mut-m6-f14`（以作者盖章）恰红两版的这一句。接口版 `f14-deletion.spec.ts:25-30` 的三参数查询搬进 `expectCommentFileStamp`（签名四个参数，第三列 `by_admin` 改名 `by_deleter`，接口版的期望照改名、值不变），`:20` 的 `snapshot()` 改调 `assetRows`。
- 变异（plan 的“性质与变异”逐条写锚与失败处；改产品的变异命令里先 `make build`，`restored=yes` 之后再 `make build` 回到入库的代码）：每一对一个**工具一级**的（页面版的点名函数的导入改名 → `node tools/parity.mjs` 失败在这个编号），每个新故事一个**性质一级**的（恰一处的锚）：`t6-mut-f1-no-complete`（`WEB/store/asset/upload-session.ts:178` 的 `this.service.complete(this.prepared!.asset.id, signal)` 换成准备时的资产，不发确认）→ 先是 F1 (page) 的“File uploaded.”一句，再是 `expectStoredAsset`；`t6-mut-f3-replay`（`SV/modules/asset/adapter/http/transfer.go:103` 的 `http.StatusConflict, "asset.object_exists"` 改为 204）→ 只有 F3 两版的 409 一句（行与字节不会动：定稿是另一个键上的副本）；`t7-mut-f2-limit-server`（`SV/modules/asset/domain/asset.go:65` 去掉 `a.Size > limit ||`）→ F2 (API) 的 413 一句（实施：变异下答 500——本地存储的签发 `ValidateUpload` 另有一道上限，准备的事务回滚、不留行，所以只红这一句）；`t7-mut-f2-limit-web`（`upload-session.ts:87` 的 `file.size < 1 || file.size > limit` 去掉后半）→ F2 (page) 的提示与禁用的按钮两句；`t7-mut-f2-signature`（`local/token.go:76` 去掉 `|| !mac.Verify(data, [16]byte(tag))`）→ F2 (API) 的 403 一句，之后确认与 `expectIssueAssets` 两句（变异真把字节存下了；之前的句子不红）；`t8-mut-f13-guest-write`（`SV/modules/issue/app/asset_access.go:166` 的 `action = domain.ActionUpdate` 改 `ActionRead`）→ F13 两版的 403 与 `assetCountOf`（页面版的 403 是两句：回答与行内的话；接口版另有原 `:80` 的确认的 403），都在之前的句子之后，页面版之后另红 `finish()`；`t8-mut-f14-stamp`（`SV/modules/asset/app/deletion_events.go:18` 的 `Types` 去掉 `"issue.comment_deleted"`）→ F14 两版的 `expectCommentFileStamp`。修复轮 B 另加：`fxb-mut-i5-unbound`（`SV/modules/asset/app/content_bindings.go` 跳过评论附件的绑定）→ F4、F9 两版的 `expectBoundToComment`；`fxb-mut-m6-f14`（`asset/adapter/postgres/gen/deletion.sql.go` 的 `deleteCommentAssets` 以 `coalesce(target.created_by_id,$2)` 盖章）→ F14 两版的 `expectCommentFileStamp`；`t8-mut-f13-guest-write` 在 `assetCountOf` 按账户之后重跑（`fxb-mut-m8-guest-write`），两版照旧红在 403 与 `assetCountOf`；T6–T8 的四条页面版的性质变异在 `attachments()` 之后重跑（`fxb-mut-m11-*`），各红在原来的句子。

### 2.8 F18 的接口版（T9）

**F18 (API)**（新 `ES/files/f18-default-deployment-api.spec.ts`；`pairs`：`storage:expectStoredFiles`）：同一个 `deploymentTest`（`E/fixtures/deployment.ts`），默认的 prod 部署（`loggedConfiguration` 同 F18 (page) 的 `:48-61`）；第一个账户登录之后建一个 PAT（`createPAT`，`E/fixtures/auth.ts:167`），以它经接口把每种文件走一遍——头像、工作区标志、项目封面、工作项描述里的图、工作项附件、评论附件（与页面版同样的六个）；`expectStoredFiles(db, root, files)`（新，从 F18 (page) `:204-221` 的 `stored()` 抽出：按 id 读定稿的键、sha256、已绑定、未删，与磁盘上的字节；经接口读回的字节留在测试里；页面版原来一句的 `sha`、`bound`、`deleted` 分成 `sha` 一句与 `bound`、`deleted` 一句，期望值不变）在 `deployment.restart()` 前后各一次、结果相等。F18 (page) 的 `stored()` 改调 `expectStoredFiles`（期望不变）。原先说“文件行为的接口一侧是 F1、F8 的接口版”不准：那两条跑在 test 配置，F18 核的是默认的 prod 部署。
- 配置：`E/playwright.config.ts:5` 的 `defaultDeployment` 改为认两个文件（`/files\/f18-default-deployment(?:-api)?\.spec\.ts$/`，默认配置与它的 chromium 项目都用这个常量排除），`E/playwright.m5-demo.config.ts:7` 的 `testMatch` 同。照 `m5-demo` 的现行做法，三个项目（chromium、firefox、webkit）都跑，本机，不进 CI（`L/extra-pages.sh`）。
- 变异：`t9-mut-f18-shared`（工具一级）；`t9-mut-f18-sha`（`SV/modules/asset/app/publication.go:19` 的 `verified.proof.SHA256` 换成 64 个 `0` 的串：合格而不对的哈希。不能“只记 ETag”：空的哈希过不了写库之前的 `Metadata.Validate`（`codec.go:32`、`metadata.go:94`），每一笔确认都会先失败，re-118 m1）→ F18 两版的 `expectStoredFiles` 的 `sha` 一句（跑 `m5-demo` 的 chromium；实施时核实它之前没有别处先失败，台账记）。

### 2.9 规划的补版（G14、G18：T10）

两个新文件进 `m6-pages`（`testMatch` 认 `planning/g\d+-…-page.spec.ts`、`grep` 认 `G\d+ \(page\)`，三个引擎）；收尾照 P4（`expectEnded` 一类：`apiFailures` 恰是预期的失败，`oldApiRequests`、`pageErrors`、`requestsElsewhere`、`cspViolations` 为空，`expectQuietConsole` 按引擎）。
1. **G14 (page)**（`ES/planning/g14-delete-planning-page.spec.ts`；`pairs`：`issue-planning:expectCycleRows`）：Web 的成员在迭代列表上以行的菜单删掉自己的 Sprint（修复轮 B 起由管理员删 mem 的 Sprint，见本项末）（页面上删 Sprint 的流程 G3 (page) 已核，`g3-change-cycle-page.spec.ts:69`、`:225-249`；这一版新加的是落库的后果）：Fix the login 仍在、在删除的那一刻被移出 Sprint、移出者是他、一条动态（`EA/issue-planning.ts` 的 `expectCycleRows`、`cycleLeft`、`expectPlanningActivity`，同接口版 `g14-delete-planning.spec.ts`）；Next 里的 Plan 不动。删模块的一半，页面一侧的归属不核（G13 (page) 删模块时只核模块的行）；接口一侧 G14 (API) 已核。修复轮 B（整审 M6）：加入者与删除者同一人时，以加入者写 `updated_by_id` 的服务端照过（`fxb-red-m6-g14`），所以改为 mem 建 Sprint 与其中的 Fix the login、管理员在自己的页上删：移出者、动态与最后一笔是管理员的，`adder` 仍是 mem，同接口版。
2. **G18 (page)**（`ES/planning/g18-cycles-switch-page.spec.ts`；`pairs`：`planning:expectCycles`）：管理员在项目的功能页关掉 Web 的迭代；成员**重新载入**迭代列表，说已关、不读（迭代列表页在开关关着时画 `PlanningDisabled`，`WEB/…/cycles/(list)/page.tsx:59`）；Sprint 的页按地址打开：标题与侧栏照出（`GET /cycles/{id}` 答 200，没有 `ReadFailure`），工作项的位置画“Cycles is not enabled for this project.”、不列工作项（`WEB/components/issues/issue-layouts/roots/planning-page-layout-root.tsx:86`、`:93`：开关关着时不读偏好与工作项，画 `PlanningDisabled`），不给任何改；管理员再打开，成员的 Sprint 页列出它的工作项，库里迭代都照旧（`expectCycles`，同接口版 `g18-cycles-switch.spec.ts:20` 的测试，调用在 `:87`、`:117`、`:126`、`:134`）。与 G15 (page) `:130-143` 的分工（re-118 m9 ②）：G15 核的是单个迭代的页（Now 的页，重新载入）在开关关着时说已关、没有布局按钮、不读偏好与工作项，`:133-134` 的“停着的页照旧列着”说的也是这一页；所以 G18 (page) 的“工作项的位置说已关”一句与 G15 重合，它新核的是：管理员在功能页上关与开、迭代本身照读（标题与侧栏）、不给改、再打开之后列出工作项与 `expectCycles`。“关着时迭代页不列工作项”是 M6 定下、G15 (page) 已验的画法，与 G18 行的“读取照常”不是页面与接口的差（接口版读的是迭代与目录，页面照读迭代）。`e2e/acceptance/g18-modules-switch.spec.ts` 不动（主控的验收）。实施（T10）：五个浏览器——管理员的功能页在他自己的浏览器，成员的三次载入（开着时的列表、关着时的列表、再打开之后的 Sprint 页）各在一个新浏览器（同一个浏览器里载入第二个文档，Firefox 约十秒后报根预载的字体未用），关着时的 Sprint 页在测试自己的页；Sprint 是管理员的草稿（接口版的已结束、草稿、归档目录不在页面版里），关之前不开它的页（否则页面闸的变异先红在那一格）；夹具不改。修复轮 B（整审 I6）加一格，写入被拒在页面一侧也核（之前只有接口版）：mem 的又一个浏览器在开着时载入迭代列表（列表，不是 Sprint 的页）、跨过管理员的关；关之后他在这页上以 Sprint 的菜单 Edit 改名——nerve 答 409 `planning.cycles_disabled`，页面以 toast 说 “Cycles are turned off in this project. Turn them on to change them.”、一秒内不说成功、对话框与写的名字留着，`expectCycles` 不变，Cancel 之后列表照旧是 Sprint；这页的失败恰是那一笔 409，控制台按引擎只有它。浏览器六个。页面的处理照实是对的（同网页单测 `modal.test.tsx:257` 与 G3 (page) 关着时的删除）。
- 变异：工具一级的各一（`t10-mut-g14-shared`、`t10-mut-g18-shared`）；性质一级的 `t10-mut-g14-keep-membership`（`SV/modules/issue/app/membership_events.go:39` 的 `Types: []string{"planning.cycle_deleted", "planning.module_deleted"}` 去掉前者）→ G14 两版的 `expectCycleRows`；`t10-mut-g18-page-gate`（`planning-page-layout-root.tsx:93` 的 `if (!listed) return <PlanningDisabled` 翻为 `if (listed)`，一处的翻转）→ G18 (page) 的“Cycles is not enabled for this project.”一句与再打开之后列出工作项的一句（G15 (page) 也会失败，不在这条变异里跑）。都 `make build`。修复轮 B 另加：`fxb-mut-i6-guard`（`SV/modules/planning/app/lock.go` 的 `turnedOff` 放行关着时的写）→ G18 (page) 新格的 409、toast、成功、对话框四句与它的 `expectCycles`（G18 (API) 红在它的 409 硬句）；`fxb-mut-m6-g14`（`issue/adapter/postgres/gen/memberships.sql.go` 的 `removeCycleMemberships` 以 `coalesce(t.created_by_id, $2::uuid)` 写 `updated_by_id`）→ G14 两版的 `expectCycleRows`。

### 2.10 Webhook 的对（K1、K6、K7、K9：T11）

1. **抽断言**：新 `EA/webhook.ts`：`webhookRowOf(db, id)`（`url`、`owner_id`、`updated_by_id`、五类开关、`is_active`、`disabled_reason`、是否软删）、`webhooksOf(db, slug)`（这个工作区未删的 Webhook 的 id 与地址，按地址：被拒的建没有 id，“没有行”经它核）、`secretSealedOf(db, id, secret)`（即 `k12-webhook-pages.spec.ts:79-90` 的 `sealedOnly`，搬过来）、`deliveryLogsOf(db, webhookId)`（`owner_id`、`response_status`，按时刻）。改调：`k12-webhook-pages.spec.ts` 的 `sealedOnly`（`:221`、`:289`）、`:206-210` 的行查询与 `:250-251` 的 `ownedBy`（取它们原先比的那几个字段再 `toEqual`，期望不变）；`k2-webhook-delivery.spec.ts:157-159` 改调 `deliveryLogsOf`（期望不变）；`k12-webhook-detail-pages.spec.ts:69-70` 的 `logged` 计数不动。四个函数都是读、回值，两版各以自己的期望比（两版比的字段不同，R7 的“期望相同处写成 `expect…`”不适用）。
2. **接口版**：新 `ES/webhook/k1-webhooks.spec.ts`（`m8-pages` 的 `testMatch` 认它、`grep` 只取页面版，所以它只在默认配置里跑；每条一个工作区，至多 5 个 Webhook，`config.test.yaml:65`；照 P2b 的 R16，组合测试不经真的 DNS）：
   - `K1 (API)`（`pairs`：`webhook:secretSealedOf`）：alice（管理员）以 PAT 建、列、取、改、换密钥、删一个 Webhook（会话一侧即页面版）：建与换密钥的回答带 `nrv_whs_` 的密钥、只此一次，列与取不带、带所有者与 `secret_available`；库里密钥只有密文（`secretSealedOf`）；bob（成员）每一步 403 `forbidden`；olga（不是成员）列与建答 404 `workspace.not_found`，取、改、删、换密钥答 404 `webhook.not_found`（契约 `webhook.yaml:32`、`:70`、`:102`、`:136`、`:166`、`:193`）；被拒的写之后库不变（`webhookRowOf`、`webhooksOf`）；同一工作区规范化之后重复的地址，建与改都 409 `webhook.url_taken`。“解析不出的 422”不进这一版：要经真的 DNS，本机代理的 TUN 会把任何名字答成 `198.18.0.0/15`（P2b R16，P2c R18 重申），由 Go 的 `BS/webhook_management_test.go` 核。
   - `K6 (API)`（`pairs`：`webhook:webhookRowOf`）：先以 SQL 把 alice 的 Webhook 设为停用、原因是 `failures`（照 `k12-webhook-detail-pages.spec.ts:264-272` 的做法，同时设 `consecutive_failures` 与 `failing_since`，守表的 CHECK；不用 `secret_unavailable`：换密钥会清掉它并重新启用，`domain/webhook.go:97-104` 的 `Regenerated`）；bob 升为管理员之后改它的一类开关——回答的所有者是 bob，`webhookRowOf` 的 `owner_id`、`updated_by_id` 是 bob、`disabled_reason` 照旧（契约：接管保留它）；之后 alice（此时不是所有者）换密钥——所有者与修改者回到 alice、原因照旧，即“换密钥也是接管”（主控照 re-118 m3 ②；`Apply` 与 `Regenerated` 都经 `changedBy`，`webhook.go:133-137`）。
   - `K9 (API)`（`pairs`：`webhook:webhooksOf`）：云元数据地址 `169.254.169.254`、只在固定拒绝表里的 `168.63.129.16`（`SV/platform/outbound/fixed_deny.go:23`）、test 配置的 `webhook.allow_cidrs`（`[127.0.0.1/32]`）之外的 `10.0.0.1` 与 `127.0.0.2`，在建与改时都答 422 `webhook.url_not_allowed`；建之后 `webhooksOf` 不多一行，改之后原来的行不变（`webhookRowOf`）。投递时的 DNS 改指与重定向是任务一侧（`BS/webhook_addresses_test.go`）。
3. **页面版**（改标签，§2.6 的规矩）：`k12-webhook-pages.spec.ts:109`（从空列表建一个、无 scheme 的地址照原样发、nerve 对元数据地址与别的 Webhook 的地址的拒都说出）改 `K1, K9, K12 (page):`，它的两处被拒之后各加一句 `webhooksOf` 不多一行（只加不改）；`:228`（第二个管理员的页说所有者是 alice、他改了即接管）改 `K6, K12 (page):`；`k12-webhook-detail-pages.spec.ts:50`（测试投递、投递记录子页只列自己的行）改 `K7, K12 (page):`，`:82` 的轮询之后加一句 `deliveryLogsOf` 是 alice 的一行、200（只加不改）。`m8-pages` 的 `grep` 照选中（`K12 (page)` 在标题里）；`t11-configs-list` 核 `m8-pages` 的 `--list` 末行与 `L/t3-configs-list.txt` 里的相同（新的 `k1-webhooks.spec.ts` 被 `grep` 排除，re-118 m8）。
4. **K7 的两版共用**（`pairs`：`webhook:deliveryLogsOf`）：测试投递写一行、记下所有者、200；“每行只给那一行的所有者”两版都核：接口版 `K4, K7 (API)` 加第二个管理员读同一个 Webhook 的投递记录得空（只加不改，标题不改），页面版今天就有（`:100-105`，bob 的记录页“No deliveries yet.”）。
- K6 页面版不设停用原因：`:228` 的格是开着的 Webhook（它的期望写着 `is_active: true`），先设原因会让它停用、改掉既有的断言；所以“接管保留原因”只在接口版核，两版共用的是 `webhookRowOf` 的所有者与修改者（页面版的原因前后都是空，照实）。
- `TP`：K1、K6、K7、K9 进 `pairs`（连同点名的函数）、删 `until` 条目。
- 变异：工具一级的 `t11-mut-k1-shared`、`-k6-shared`、`-k9-shared`（`k12-webhook-pages.spec.ts` 的对应导入各改名一次）、`-k7-shared`（`k12-webhook-detail-pages.spec.ts`）；性质一级的（都 `make build`）`t11-mut-k1-unsealed`（`SV/modules/webhook/app/views.go:48` 的 `d.Sealer.Seal([]byte(secret), id)` 改为 `[]byte(secret)`，密钥不封存就存）→ K1 两版的 `secretSealedOf`；`t11-mut-k6-no-takeover`（`SV/modules/webhook/domain/webhook.go:134` 删去 `w.OwnerID = by`）→ K6 两版的 `webhookRowOf`；`t11-mut-k9-admit`（`SV/modules/webhook/app/locks.go:92` 跳过 `d.Addresses.Admit`）→ K9 两版的拒（不用“固定表少元数据地址”：`169.254.0.0/16` 同在 `special_ranges.go:15`，那是等价变异）；`t11-mut-k7-log-owner`（`SV/modules/webhook/adapter/postgres/gen/logs.sql.go:99` 的 `WHERE webhook_id = $1 AND owner_id = $2` 改为 `WHERE webhook_id = $1 AND $2::uuid IS NOT NULL`：保留 `$2`、去掉筛；照字面去掉 `AND owner_id = $2` 时 `$2` 不在语句里，PostgreSQL 答 42P18，每一次读记录都先失败，re-118 m2）→ K7 两版“第二个管理员得空”的一句。

### 2.11 文档、检查点 1 与分支 CI 2（T12；Step 1–3 实现代理，Step 4–5 主控）

- `D:23` 的“对等”一条、`:458`、`:470` 照实（数以 `node tools/parity.mjs` 的输出为准）；`D:525` 照进度；别处与实施不符照实行内改（行数照实，`L/t12-design-lines.txt`）。
- `SR` §1–§8（§4.2 写 `t3-census` 与 T12 时的工具输出；§4.4 写 H18 这一格的范围（只核工作区删除的盖章，§2.6 第 3 项，R5）；§4.5、§4.7 各写一句：F3、K7 的性质变异红的是 409 与“第二个管理员得空”，点名的 `assetRows`、`deliveryLogsOf` 由工具一级的变异证两版都导入并用到，F3 的“不能替换已发布的字节”由 Go 核（`adapter/local/seal_test.go:82`、`object_test.go:152`）；§4.7 另写 K1 一行的“访客 403”由 Go 的 `BS/permission_matrix_webhook_test.go` 核（re-118 o1、o3）；§6 写各作业的实测余量；§7 照 §5，含投递读作“任务”的告知与 `/workspaces/%FF` 一条）。
- 检查点 1 与分支 CI 2：照 §2.13。

### 2.12 被碰到的已有测试与测试一侧的入口（总表）

逐个点名；别的断言要变，先停下报告。

| 处 | 改法 | Task |
|---|---|---|
| `BS/project_write_locks_test.go:143`、`BS/planning_write_locks_test.go:383` | `ownLockOrder[tag] != nil` → `_, own := ownLockOrder[tag]`（净行 0） | T2 |
| `SV/modules/workspace/app/reactivate_member_test.go` 的 `TestReactivateMemberRefusals`、`BS/reactivation_test.go` 的 `TestWorkspacesReactivateMemberErrors` | 各加两行（`"acm\xe9"`、`"acme\x00"`）；已有的行不改 | T2 |
| `tools/keywords.mjs` | 阶段的四个名字移到 `tools/phase.mjs`、改为导入；规则与样本不改 | T4 |
| `Makefile` 的 `lint-web`、`knip.jsonc:10` | 各加一行（与说明） | T4 |
| `ES/workspace/w9-deactivation.spec.ts` | `:30` 的标签；`:268-331` 移到 `w9-deactivation-page.spec.ts`（不改一字，除了文件头的导入）；删去没用的导入 | T5 |
| `ES/planning/g5-cycle-progress.spec.ts:38`、`-page.spec.ts:41`、`g12-module-progress.spec.ts:21`、`-page.spec.ts:46`；`ES/workspace/w3-workspace-settings.spec.ts:32`、`-page.spec.ts:14`；`ES/files/f9-comment-assets.spec.ts:14`、`f9-comment-files-page.spec.ts:14` | 只改标题 | T5 |
| `ES/files/f1-upload.spec.ts` | 取 `db`；13 个情形各加一句 `expectStoredAsset`；已有断言不改 | T6 |
| `ES/files/f3-publication.spec.ts:37` 的 `rows()`、`f14-deletion.spec.ts:20` 的 `snapshot()` | 改调已有的 `assetRows`（同一个查询；前后相等的比较不变） | T6、T8 |
| `ES/files/f13-permissions.spec.ts:45`、`:63` 的两处行数；降为访客之后的格 | 改调 `assetCountOf`（期望不变）；加“访客准备新附件 403、行数不变”一格 | T8 |
| `ES/files/f14-deletion.spec.ts:25-30` 的查询 | 搬进 `expectCommentFileStamp`；第三列 `by_admin` 改名 `by_deleter`（值不变） | T8 |
| `E/playwright.m5-content.config.ts:7-8` 的 `testMatch` | 加五个新的页面文件 | T6–T8 |
| `ES/files/f18-default-deployment.spec.ts:204-221` 的 `stored()`；`E/playwright.config.ts:5`、`E/playwright.m5-demo.config.ts:7` | 改调 `expectStoredFiles`（期望不变）；两个配置认 `-api` 的文件 | T9 |
| `ES/webhook/k12-webhook-pages.spec.ts:109`、`:228`，`k12-webhook-detail-pages.spec.ts:50` | 标题；`k12-webhook-pages` 的内联查询与 `sealedOnly` 改调 `EA/webhook.ts`（字段与期望不变），`:109` 的两处拒各加一句 `webhooksOf`；`k12-webhook-detail-pages` 加一句 `deliveryLogsOf` | T11 |
| `ES/webhook/k2-webhook-delivery.spec.ts:157-159`；`K4, K7 (API)` | 改调 `deliveryLogsOf`（期望不变）；加“第二个管理员读记录得空”一格 | T11 |
| `tools/parity.json`（整审 I1、M5、I5） | 加 `before`（92 个）；K2、K4、K5、K12 的过期行号；F4 改点名 `storage:expectBoundToComment` | 修复轮 A、B |
| `SV/modules/workspace/app/reactivate_member_test.go`、`BS/reactivation_test.go`（整审 M10） | 各加保留的 slug `static` 一行；bootstrap 先造“保留之前建的”工作区 `static`；已有的行不改 | 修复轮 B |
| `ES/files/f9-comment-files-page.spec.ts`、`f9-comment-assets.spec.ts`（整审 I5） | 页面版的 `bound()` 抽成 `EA/storage.ts` 的 `expectBoundToComment`，六句改调（期望不变）；接口版加四句 | 修复轮 B |
| `ES/files/f13-permissions.spec.ts`、`-page.spec.ts` 的 `assetCountOf`（整审 M8） | 带故事自己的账户（期望不变） | 修复轮 B |
| `E/fixtures/content-files-page.ts`；`ES/files/f1-upload-page`、`f2-refusals-page`、`f3-publication-page`、`f13-permissions-page.spec.ts`（整审 M11） | 加 `attachments()`、导出 `type Prepared`；四个故事改调它，断言不改 | 修复轮 B |
| `ES/files/f14-deletion-page.spec.ts`、`ES/planning/g14-delete-planning-page.spec.ts`（整审 M6） | 由另一个人删（所有者删 other 的评论、管理员删 mem 的 Sprint），“谁”的期望随之；标题照改 | 修复轮 B |
| `ES/planning/g18-cycles-switch-page.spec.ts`（整审 I6） | 加一格（开着时载入的列表上，关之后的改名被拒）；标题照改 | 修复轮 B |

### 2.13 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（T2 动 Go，九张收据都算数）；`L/final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K10、K11、K12、K18 的页面，K12 的三格改了标签、加了断言）；之后 `L/extra-pages.sh <前缀> <基>` 跑别的配置里本段新加或改了的文件（`m5-content` 的五个新的 F 页面文件、`m5-demo` 的 F18 两个文件、`m6-pages` 的 G14、G18 两个新文件；三个引擎，webkit 单独 `--workers=2`；检查点 1 时 `<基>` 是 `8439bdcf`，终检时是检查点 1 的 HEAD）。只改了标题的（G5、G12、W3、F9 的页面文件）不另在页面配置里跑：默认配置的 chromium 跑它们，`t5-configs-list` 证选中不变。快核 `L/cp1-quick.sh`（基线 `8439bdcf`）十二项，各名单都以 `git diff 8439bdcf..HEAD` 记、同一种写法比（P5 的教训：名单在之后任何改那一块的 Task 或修复轮之后都要重写，规则比的东西与记录的格式一致——整行对整行）：
  - `<p>-default-list`：默认套件 `--list` 的末行整行等于 `L/t11-default-total.txt`（T11 照实，估 “Total: 639 tests in 220 files”）。
  - `<p>-e2e-scope`：`git diff --name-status … -- e2e | sort` 等于 `L/t11-e2e-files.txt`（T11 提交之后记、主控核）。
  - `<p>-tools-scope`：`… -- tools | sort` 的 name-status 等于 `L/t11-tools-files.txt`（`keywords.json`、`keywords.mjs` 的 `M`，`parity.mjs`、`parity-read.mjs`、`parity.json`、`phase.mjs` 的 `A`）。
  - `<p>-keywords-scope`：`tools/keywords.json` 的差恰是 phase 一行（`M8/P5` → `M8/P6`）。
  - `<p>-server-scope`：`-- server api` 的名单等于 `L/t2-server-files.txt`（T2 的五个文件），`api/` 不变。
  - `<p>-web-scope`：`web/` 不变。
  - `<p>-ci-scope`：`.github`、`turbo.json`、`tools/go-test-shard.sh` 不变；`Makefile` 的差恰是 `L/t4-makefile-lines.txt`。
  - `<p>-knip-scope`：`knip.jsonc` 的差恰是 `L/t4-knip-lines.txt`。
  - `<p>-migrations`：`server/migrations` 不变。
  - `<p>-deps-scope`：各 `package.json`、`pnpm-workspace.yaml`、锁文件、两份 `go.mod` 与 `go.sum` 不变。
  - `<p>-parity`：`node tools/parity.mjs` exit 0；`TP` 里没有 `"until": "M8/P7"`，`until` 恰是 K13–K16 的 `M8/P8`；`pairs` 恰是 16 条、各点名的函数照 §2.6–§2.10（`F1 storage:expectStoredAsset`、`F13 storage:assetCountOf`、`F14 storage:expectCommentFileStamp`、`F18 storage:expectStoredFiles`、`F2 storage:expectIssueAssets`、`F3 storage:assetRows`、`F4 storage:expectBoundToComment`（T5 时 `storage:assetRows`，整审 I5）、`G14 issue-planning:expectCycleRows`、`G17 progress:expectCountedInDatabase`、`G18 planning:expectCycles`、`H18 workspace:expectWorkspaceDeleted`、`K1 webhook:secretSealedOf`、`K6 webhook:webhookRowOf`、`K7 webhook:deliveryLogsOf`、`K9 webhook:webhooksOf`、`W9 workspace:expectMembership`）。
  - `<p>-design-lines`：`D` 的行数等于 `L/t12-design-lines.txt`。
- **检查点与 CI**：0（T3 之后）；mid（T8 之后，主控：`gates.sh mid`，F 的新故事的增量当场以 `L/p6-margin.py` 重算）；分支 CI 1（T11 之后）；1（T12）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **每个提交都绿**：T2 提交之前 `make lint-go`、两个包的 `go test` 与第 1 路 `make test-shard SHARD=1 SHARDS=3`；T4 提交之前 `make lint-web`（含新工具）、`make knip`、`node tools/keywords.mjs`；e2e 的 Task（T5–T11）提交之前跑它新加与改到的文件（默认配置 chromium 与所在的页面配置三个引擎）、`make lint-web`（e2e 的类型、格式、oxlint 与 `parity.mjs`）。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；e2e 取运行时钟的相对值。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN；本机 WebKit 单独 `--workers=2`；e2e 装浏览器慢照 C4；别的红先查根因。
- **CI 的余量**（P5 spec §2.16 的方法；`L/p6-margin.py` 由 `p5-margin.py` 改写，样本换成 P5 的四次 CI：`A/ci-ci1`、`ci-ci2`、`ci-fin`、`ci-main`，都绿、都在映像 20261129.29.1，没有慢映像的样本）；两种估法取较大的：最快的样本 × 1.27–1.30（web 1.7）+ 增量 × 1.30（web 1.7）；最慢的样本 + 增量 × 同一倍数。期限的八成：server 作业 1200 秒、bootstrap 960 秒、web 1200 秒、e2e 1680 秒。

| 作业 | 样本（秒） | 底（增量 0，`draft-margin-dry`） | 本段的增量（估，依据） | 估计（`fix-margin-est`） |
|---|---|---|---|---|
| server (0) 作业 / bootstrap | 689–838 / 317.896–355.754 | 896（59.7%）/ 413（34.4%） | T2 的 app 两行，约 0.2 秒（`workspace/app` 只在第 0 路；脚本也把它记在第 0 路的 bootstrap 上，偏保守） | 896（59.7%）/ 414（34.5%） |
| server (1) 作业 / bootstrap | 694–832 / 639.650–762.782 | 902（60.1%）/ 832（69.3%） | `TestWorkspacesReactivateMemberErrors` 两行约 0.2 秒（第 1 路），N2 不加时间 | 902（60.2%）/ 832（69.3%） |
| server (2) 作业 / bootstrap | 621–700 / 558.614–635.381 | 807（53.8%）/ 726（60.5%） | 0 | 同底 |
| web (1) | 443–709 | 753（50.2%） | `parity.mjs` 约 0.3 秒、`keywords.mjs` 不变；按 2 秒 × 1.7 | 756（50.4%） |
| web (2) | 447–648 | 760（50.7%） | 0（本段不加单测；按 2 秒算） | 763（50.9%） |
| e2e (1) | 863–1203 | 1203（57.3%） | 新故事 11 条（本机估：F 的五个页面版各 6–12 秒、F2 (API) 约 3、G14、G18 的页面版各 8–12、K 的三条接口版各 2–4，合约 60–110 秒），F13 与 K7 的接口版各加一格约 1 秒，改标签与抽断言几乎不变；按“全落一片”算，115 秒 × 1.30 ≈ 150 | 1352（64.4%） |
| e2e (2) | 911–1236 | 1236（58.9%） | 同上 | 1386（66.0%） |

  都在八成之下；最高是第 1 路的 bootstrap 69.3%（底，本段不加）与 e2e (2) 约 66.0%。在估计之上，e2e (2) 离八成还剩约 225 秒的本机增量（(1680 − 1386) ÷ 1.3；从底算是 341 秒）。设计 §9 对 P4–P6 的估计是 e2e 第 2 片约 1213 + 70–100 秒（约 62.5%，`D:372`）；本段的估计略高，因为样本的最慢一片已是 1236 秒（P5 的最终分支 CI），且按“11 条全落一片”算（CI 的 `--shard` 以文件为单位、按条数平衡，默认配置没有 `fullyParallel`，`.github/workflows/ci.yml:123`，实际约一半）。同一个映像上 e2e (2) 的 E2E 一步四次是 780–1109 秒，差 1.42 倍，比 1.27–1.30 大；按“最慢的样本加增量”估、实测过八成即停，盖得住。CI 的 e2e 只跑默认配置（新故事都在 chromium 一个项目里；firefox 项目只取 A4 与静态资源的回归，`e2e/playwright.config.ts:35-40`）；页面配置与 `m5-demo` 只在本机跑（`L/final.sh`、`L/extra-pages.sh`）：本段的增量约 m5-content 五个文件 × 三个引擎 3–5 分钟、m5-demo 两个文件 × 三个引擎 5–8 分钟、m6-pages 两个文件 2–3 分钟，不进 CI 的期限。改产品的变异 14 条（T6 2、T7 3、T8 2、T9 1、T10 2、T11 4），每条前后各一次 `make build`（共 28 次）；其中改 `web/` 的三条（`t6-mut-f1-no-complete`、`t7-mut-f2-limit-web`、`t10-mut-g18-page-gate`）要重打前端，排期算进去。**停法**：mid 以 `t3-e2e-json` 与 `mid-e2e-json` 的每条之差、T11 之后以 `t11-e2e-json` 之差，当场以 `L/p6-margin.py --server … --web … --e2e …` 重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像）。任一作业或 bootstrap 过八成（`p6-margin.py` exit 1）即停下、写成负责人的问题，不自行改分路、期限或作业结构，也不为挑片给测试改名。实测（T11 之后，`t11-e2e-inc-2`、`t11-margin`）：新故事与改过的文件的增量第 1 片 10.0 秒、第 2 片 5.1 秒（估的 60–110 秒之下）；web 的增量照 mid 的主控 Ruling 取对等工具自身的 0.4 秒（`t4-lint-web − t3-lint-web` 是负数，turbo 缓存的波动）；最高仍是第 1 路的 bootstrap 69.3%（底）与 e2e (2) 1243 秒（59.2%）；分支 CI 的实测见 `SR` §5、§6。

## 3. 局部裁定

- **R1 设计的内联修订**（起草与修订，已做）：`D:23` 的“对等”一条末尾补本段以今天的代码重数的结果；`D:458` 加本 spec 与 plan 的链接、补 16 对；`D:470` 补分母、版本与表外的读法（R2、R3）与负责人 2026-12-12 的两问的结果；`D:525` 写“进行中”；§15 在 I 之后加 J 一行（负责人 2026-12-12 的两问）。`D` 771 → 772 行。§12 的“约 12”与实数 12 相符。
- **R2 分母与表外**：照 `D:470`“K17 的分母是各 M 设计 §2 的故事表加 K1–K19，不是标题的普查”，分母取“## 2. 用户故事”一节的表——M2–M8 都有、M8 的就是 K1–K19；M0 的冒烟表在 §9、自己写明“不涉及 PAT 对等验收”（`M0-design:496`），M3、M4 的 C 号是“控制者的浏览器核对”（各自 §9.7），S5–S8 是收尾时加的冒烟，都不是用户故事表的行：不计入分母，但有标题，就登记在 `TP` 的 `outside` 里（来处与一句话），工具要求每个有标题的编号要么在分母、要么登记，于是错写的编号与新加而未登记的都失败；`outside` 只许 S、C 两种编号，只有页面版的 6 个带 `ui` 的类（设计 `:458` 的“或写明理由”）。代价：表外的 17 个不受“两版或理由”的约束；它们本来就是页面一级的核对与冒烟。这偏离了起草简报第 3、4 条的字面（对 14 与 18 个都说“补或写理由”），告知负责人（§7）。
- **R3 版本只算 `ES/` 下标 `(page…)`、`(API…)` 的标题**：与设计 §1.1 的普查同一个口径（那时 G18 的 `acceptance` 不算页面版）；`E/acceptance/`（只在 `m6-acceptance` 里跑）、`E/drills/`（只在 `m5-slow` 里跑）不在默认配置、不进 CI，不能当一个故事的那一版。默认配置之外而在 `ES/` 的（`f18-default-deployment*` 只在 `m5-demo`，各页面配置）算：它们是故事，P8 的发布前清单把全部页面配置跑一次。
- **R4 理由的类**（`D:470` 与负责人 2026-12-12）：**命令行**——这个故事的行为就是一个 `nerve` 子命令，没有页面、它自己就是接口（两版都缺）；**任务**——核的是 River 的周期任务或投递的结果：投递由用户的写触发，但用户的写不是它的主体，投递本身没有页面或接口可调（页面版缺，接口一侧可以有等任务结果的“(API)”）；**纯界面**——只有页面上的行为（键盘、焦点、读屏、翻译、迟到的回答、换会话），没有接口可调（接口版缺，页面版必须在）；**收尾与发布**——G20、H21、K17、K19，永远不会有页面或接口的版本，由守卫、knip 与这个检查本身守（闭名单）；**横切的规则，由 Go 测试逐格核**——H19（闭名单）。
- **R5 G17、H18 以代表的格成对**（负责人 2026-12-12 的 Q2）：G17（权限矩阵）与 H18（删除图）是横切的性质，逐格由 Go 的 `TestPermissionMatrix` 与删除的组合测试核；今天已有两版、核着这一行的一格、而且两版调同一个数据库断言函数的故事（G5、G12 的 walt；W3 的删除），改标签即成对，不另写重复的故事；这一格的范围（H18 只核工作区删除的盖章）写在本 spec §2.6 第 3 项与之后的 `SR` §4.4，不写进 `TP`（`pairs` 只有 `id` 与 `assert`，不加 `why`；主控照 re-118 m7）。H19 不成对：H13 的两版今天不共用任何 `EA/` 的函数，H13 是读的故事、没有落库可核，加一句核 nerve 回答形状的 `expectIssuePage` 不是数据库断言——它归闭名单的“横切的规则”一类。
- **R6 理由登记在 `tools/parity.json`**：与它的守卫并排，照 `tools/keywords.json` 的先例（数据与工具在一处、JSON 由 oxfmt 定格式、`why` 用中文）；机器读得准（不解析 Markdown）；`lacks` 存着，以后有人补了一版，旧的理由即失败，不会留下过期的话。人读的总表在本 spec §2.4 与 `SR` §4。
- **R7 “调同一组断言”在文件一级、按点名的函数核**：设计写的是“两版都从 `e2e/fixtures/assert/` 导入同名的断言函数”；只要求“有一个共同的函数”时，两个文件共用两个以上函数的对，去掉一个仍过，而 `EA/` 里也有取值的帮手（`accountOf`、`tokensOf`、`imageHTML`）。所以 `pairs` 每条点名一个函数，规则 6 核的就是它；同一个文件里两版并存时导入一级的核是空的，所以要求两版在不同的文件（W9 为此把页面一格移出）；不解析测试体（手写的词法分析认不全正则字面量，读错会静默放过）。新抽的函数在两版期望相同处写成 `expect…`、期望作参数。代价：同一个文件里新补两版的写法以后不被接受；两版比的东西是否真是同一个性质，工具看不见，由 spec 逐对写明、审查核。
- **R8 工具先行、带到期的登记**：T4 就把工具与 `TP` 放进 lint，本段要补的 16 个以 `until: "M8/P7"` 登记，每补成一对在同一个提交里删它的条目；P7a 的第一个提交改 phase 时还没删的即失败——本段之内必须清完（`cp1-quick` 的 `parity` 一项另核）。K13–K16 是之后的阶段的事，`until: "M8/P8"`。
- **R9 共用阶段的解析**：`parity.mjs` 的 `until` 与 `keywords.mjs` 的例外是同一个阶段的比较；`PHASE_RE`、`CLOSEOUT`、`parsePhase`、`comparePhase` 抽到 `tools/phase.mjs`，不复制（keywords 的样本照过即证纯搬移）。
- **R10 `reactivate-member --slug` 本段修**：与 P5 M3 修的是同一类缺陷（命令行的原字节到 Postgres、报数据库错误而不是“没有”），同一个命令的 `--email` 已修，留着即一个命令两种行为；守卫是几行、带 RED 与变异；谓词比 `StorableEmail` 严，因列上的约束对存着的行等价（§2.2）；不改数据、不改用户可见的成功路径。不写进 v0 之后的清单。预检提的邻居（HTTP 的 `{slug}` 路径参数原样交到查询，`/workspaces/%FF` 可能是同一类）不在本段，T12 写进 `SR` §7 交 P7 或 v0 之后。
- **R11 F4 以 F9 的两版成对**（主控照预检 I6 (a)）：F4 一行的前半句“local 和真实 S3 兼容服务通过同一契约”，`fileStory` 与 `pageFileStory` 把同一段断言各注册 `[local]` 与 `[s3]` 两份，F9 的两版今天就共用 `assetRows`（修复轮 B 改点名两版都核绑定的 `expectBoundToComment`，§2.6 第 4 项）——与 R5 同一个口径，标 `F4, F9 (API)`、`F4, F9 (page)`。`F4 (browser)` 那条测试没有走应用的任何页面（以 PAT 准备与确认、在登录页上以 `fetch` 发存储的请求），不标 `page`、不改它的标签。
- **R12 发现差时**：见 §2.4 末段；不改断言凑配对（`D:398`）。

## 4. 验收标准

- [ ] A1 T1：`SR5` 的状态、`:3`、`:8`、§5 一行与作业表三行、§6 的三次实测、§9 的引言与 §9.3–9.5，数与原件相符；P5 spec 的 A1–A15 与抬头、plan 的抬头与 N1；`D:524`；phase `M8/P6`；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2：N2 两处与两条对照的变异；`reactivate-member` 的 slug 守卫、两个包各两行的 RED/GREEN、两个变异。
- [ ] A3 T3：628、`t3-census` 与 `draft-census` 相同、各配置的 `--list`、`t3-lint-web`、`t3-e2e-json`、`t3-margin-dry`；检查点 0 全 0。
- [ ] A4 T4：两个工具文件的七条规则与自检、`TP`（138 个编号各有去处、表外 17、`until: "M8/P7"` 16 个与 `until: "M8/P8"` 4 个、两个闭名单）、`phase.mjs`、`Makefile` 与 `knip.jsonc` 各一行；每条规则至少一个变异；`make lint-web` 过。
- [ ] A5 T5：四组改标签、W9 的页面一格移出；各配置的 `--list` 对 `t3`；四个变异。
- [ ] A6 T6–T9：F1、F2、F3、F13、F14、F18 的新故事与 `EA/storage.ts` 的五个新函数；每对一个工具一级的变异、每个新故事一个性质一级的变异；`m5-content`、`m5-demo` 三个引擎。
- [ ] A7 T10：G14、G18 的页面版；变异；`m6-pages` 三个引擎。
- [ ] A8 T11：`EA/webhook.ts`、`k1-webhooks.spec.ts` 三条、K12 三格改标签与加的句、`K4, K7 (API)` 加的格；变异；`m8-pages` 三个引擎。
- [ ] A9 T12：`D` 照实、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十二项与 `extra-pages.sh`；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P5 的 §9.3–9.5、§6 与状态、P5 spec 的 A1–A15 → §2.1；限定复核的 N1 → §2.1，N2 → §2.2；观察 ③ → §2.2（本段修，R10）。
- **给 P7a、P7b、P7c**：K13–K16 在 `TP` 里 `until: "M8/P8"`。P7a 加 K13 的 `GET /instance` 的版本、提交与源码的接口版，P7c 加帮助菜单的页面版（标题 `K13 (API)`、`K13 (page)`，两版在不同的文件、从 `EA/` 导入 `pairs` 点名的同一个函数），之后删条目、加进 `pairs`；K14（发布物）、K16（内存实测）由做它的那一段补版本或照命令行、任务、纯界面归类——“收尾与发布”是闭名单，不收它们，三类都不合时是给负责人的问题；P7b 定 K15 的演练（是 `nerve` 子命令与脚本即照“命令行”）。到期是 P8 的第一个提交（phase 改 `M8/P8`）。
- **给 P8**：K17 的证据是 `node tools/parity.mjs` 在最终候选上 exit 0 且没有 `until` 条目；发布前清单加一行“`TP` 没有 `until`”。以后新加的故事编号（含 v0 之后）照同一个工具：标题要么成对、要么登记理由；新的收尾行要进闭名单，须负责人同意。
- **`SR` §7 另写**：预检提的邻居，HTTP 的 `{slug}` 路径参数原样交到查询（`/workspaces/%FF`），本段不看，交 P7 或 v0 之后。
- **v0 之后**（`D:437` 的清单，T12 写进 `SR` §7）：已成对的 92 个的“同一组断言”：今天 23 个过得了规则 6（有共同的 `EA/` 函数，其中有 `storage:imageHTML`、`issue:byId` 这样不是断言的），40 个两版在同一个文件，29 个没有共用的导入（H2–H17 除 H1、F5–F8、K10、K11、K18 等）；照本段的文件一级、点名函数的规则逐个改写，验收：`pairs` 收进全部两版的编号、工具照过。

## 6. 与 Plane 的差异

没有：本段不改产品的行为（T2 只改管理命令的错误路径，Plane 没有这个命令）。`docs/v0/plane-diff.md` 与 `docs/v0/frontend-changes.md` 不改。

## 7. 给负责人

**负责人已定**（2026-12-12，主控以 AskUserQuestion 问，两问都取推荐；`D` §15 J）：
1. **Q1 收尾与发布**：G20、H21、K17、K19 归第四个理由类“收尾与发布”。它是闭名单，写死在工具里，恰许这四个：别的编号用它、或这四个里有不用它的，检查都失败；它的 `why` 写由谁守（关键词守卫与 knip、这个检查本身）。K14、K16 不在这一类，与 K13、K15 一样 `until: "M8/P8"`（主控）；F18 补 `F18 (API)`（主控，§2.8）。
2. **Q2 G17、H18、H19**：G17、H18 以已有故事里调同一个数据库断言的格成对（G17 经 G5、G12，H18 经 W3），标题照实；H18 只核工作区的删除盖章，不说过头（§2.6）。H19 不成对，理由“横切的规则，由 Go 测试逐格核”，归它自己的闭名单类、只许 H19；原计划给 H13 页面一格加的 `expectIssuePage` 删去。

**告知负责人**（预检 re-117 对起草的四条告知与它另加的两条的结论）：
- **分母与表外**：照设计取各 M 设计 §2 的故事表（138 个）；S1–S8 冒烟与 C 号的浏览器核对不在分母里，登记、不计（R2）；来处三句写进 `TP` 的 `source`（M0 §9 的节名是“用户故事（M0 冒烟）”，M2–M4 §2 的“冒烟故事的更新”是列表，M5 设计 `:29` 并称 I、C 编号）；只有页面版的 6 个表外编号带 `ui` 的类，工具核。设计 2026-12-02 的 87 / 8 / 14 / 18 + 5 是按标题普查、含 S 与 C 的数，今天按分母是 92 / 12 / 9 / 7 / 18（§2.4）。
- **G17、H18、H19**：预检认为不该只告知，已升为 Q2、负责人定了（上面）。
- **`reactivate-member --slug`**：本段修（R10）；谓词是 `domain.CheckSlug`，比 P5 的 `StorableEmail` 严，因 `workspaces.slug` 列上的约束，对存着的行等价。
- **余量**：§2.13 的估计至多约 69.3%（第 1 路的 bootstrap，今天的底，本段不加）与 e2e (2) 约 66.0%（在估计之上离八成还剩约 225 秒的本机增量）；本段不动 CI 的预算、期限与作业结构。
- **投递读作“任务”**（预检 m14 ①，主控定维持）：K2、K4、K5、K3、K8 归“任务”。设计 `:470` 的括号是“没有用户的写”，而这些投递都由用户的写触发；本段读作“用户的写不是它的主体”（触发的写是各自故事的，投递本身没有页面或接口可调），`D:470` 既然点了“投递”，这个读法可以；用户看得见的投递记录（K7）成对。
- **K12 归纯界面**（预检 I7 ②，主控定）：K12 一行与 G19、H20 同形（“页面：……键盘与焦点、换会话与迟到的回答”），照同一个理由归纯界面；新的接口测试只标 `K1 (API)`、`K6 (API)`、`K9 (API)`，K12 的页面三格标上 K1/K9、K6、K7，作那三个编号的页面版。

**有条件才要负责人**（撞上才问，主控报）：任一作业或 bootstrap 在本段的 CI 上过八成；补的一版暴露页面与接口落库的差、修根因要改用户可见的行为或跨模块（§2.4 末段；“迭代关着时迭代页不列工作项”不算，§2.9）；要加依赖；e2e 因本段红；P7 的某段发现 K14、K16 补不出版本、三类都不合。

**规模**：12 个 Task（T1–T12；T12 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要拆到 16 以上（例如补版暴露的差要另插修根因的 Task），照“P6a 工具与改标签（T1–T5：回填、slug、基线、工具、改标签）与 P6b 补的版本（T6–T12）”拆：P6a 的 `TP` 把 P6b 要补的仍以 `until: "M8/P7"` 登记、自成一段可合并，P6b 以 P6a 的合并为基线。
