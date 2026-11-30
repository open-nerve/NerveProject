# M7/closeout：回填、输入交接关闭、完成标记与两轮集成

> 状态：已实施（2026-11-30）：经预检 [re-100](../../../reviews/re-100-M7收尾预检.md) 修正后实施（重要 I1–I4、次要 m1–m15 全部改入，观察 o1–o7 照收；主控的处理在 re-100 §2 的“处理”一列与 §5）；首次 noff `d7c08675`（分支 CI 46423130019 与 main CI 46429329789 都是 attempt 1 全绿），§4 的前三项已勾选，后两项由集成收据签结（[收尾记录](../reviews/closeout-integration.md) §5.2）。基线 main `d7f0a840129d3019e21db7b2ed7ca1d6e4188bcf`（P8 的 main CI 修复分支的 noff，双父 `7b57d581`、`38b583d4`；main CI 46406483846 attempt 1 五个作业全绿）；P8 自己的 noff 是 `7b57d581`（双父 `a8cb2c80`、`586a25b1`）。分支 `codex/m7-closeout`；台账 `.superpowers/sdd/M7-closeout/`（git 排除，由 T6 归档），实施者先读其中的 `implementer-brief.md`。

## 1. 目标与边界

按 [M7 设计 §12](../M7-design.md#12-分阶段推进) 的 closeout 一行（`D:313`）、[§13](../M7-design.md#13-完成标准) 的十四条与 [P8 阶段记录 §7](../reviews/P8-closeout-evidence-review.md#7-交给-closeout-与-m8) 的“closeout 要做的”1–6（`SR:388-395`）收尾：

1. 回填 P8 与它的 main CI 修复分支 `codex/m7-p8-cifix`（下称 cifix）的集成事实——最终分支 CI、两次 noff、两次 main CI、cifix 的本机门禁与分支 CI、两份归档与清理——补完 P8 自身的勾选与状态，`K:2` 的 phase 改 `M7/closeout`；
2. 八份输入交接改 `status: closed`；
3. §13 每条给出可复核的最终证据，首次 noff 的 main CI 全绿之后才勾选；
4. 总体 [§9.4](../../v0-design.md#94-里程碑进度表) 的 M7 改“已完成”、设计抬头改写，第二次 noff 与 main CI 全绿之后归档、清理；
5. 向负责人做最终报告（主控）；
6. M8 交接 [`HO8/M7-closeout.md`](../../M8-open-release/handoffs/M7-closeout.md) 写到收尾时负责人的决定与 M7-M8-25 要的数（文件保持 open，是 M8 的）。

先例是 [M6 的收尾](../../M6-cycles-modules/specs/closeout.md)：两次 `--no-ff`，第一次带回填、交接关闭、§13 的证据与收尾记录，第二次在第一次的 main CI 全绿之后带完成标记。

只改文档与 `tools/keywords.json` 的 phase；不改产品代码、测试、`.github/`、契约、迁移或依赖。P8 已做最终矩阵、整分支审查、修复轮、限定复审与终检（`SR` §4、§9.1–§9.4），cifix 已照负责人 2026-11-30 的两项决定处理了 P8 合入后 main CI 的两处红（H17 (page) 按根因修了故事，web 作业的期限改 25 分钟），并按根因修了它自己分支 CI 上分诊单测的日期到期（`SR` §9.6），本阶段都不重做。负责人还没回答的——`SR` §4.6 B.1 的三件产品取舍（`SR:297-306`）与 A ② 第 1 路的余量——收尾照现状写、不等回答，最终报告以大白话再说一次；A ① 的 web 作业期限负责人 2026-11-30 已定为 25 分钟（`.github/workflows/ci.yml:59`，[M7-M8-11](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-11) 的处理结果）。

缩写：`D` = M7 设计；`SR` = [P8 阶段记录](../reviews/P8-closeout-evidence-review.md)；`V0` = `docs/v0/v0-design.md`；`FC` = `docs/v0/frontend-changes.md`；`K` = `tools/keywords.json`；`HO` = `docs/v0/M7-collaboration/handoffs`；`HO8` = `docs/v0/M8-open-release/handoffs`；`CR` = 收尾记录 `docs/v0/M7-collaboration/reviews/closeout-integration.md`（T3 建）；`L` = 台账；`AR` = 主目录的 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/`（git 排除的归档根）；`IR` = 集成收据 `AR/M7-closeout-integration-<日期>/`（T6 建）。

## 2. 交付物与 Task

| Task | 交付 | 验证重点 |
|---|---|---|
| T0 | 预检（主控，M6 的先例是 re-80）：一次 fresh 只读预检，报告 `docs/reviews/re-100-M7收尾预检.md`；接受的发现改入本 spec 与 plan。台账的 `doc-links.py` 今天只查到 `re-99`（glob `re-[4-9][0-9]*`），先加上 `docs/reviews/re-1[0-9][0-9]*.md`，改前改后的 sha256 记入台账（`t0-doc-links-sha`，改前即 P8 归档里的那一份）；修正之后的检查换标签 `t0-doc-links-r2`、`t0-keywords-r2`（re-100 m5） | 每条发现有落点；没有要改产品或测试的 |
| T1 | **P8 与 cifix 的回填**（第 1 条）。先以收据再核原件、数不符即停：改任何文件之前记 `HO8/M7-closeout.md` 的来源数基线（`t1-acceptance-count`，应得 27 条、120 个来源、120 个各恰一个验收、0 游离——P8 时 118，cifix 的 `af0cd5e9`、`38b583d4` 各加一条，re-100 I1）；两份归档的 `archive.py verify`（`t1-p8-archive-verify`、`t1-cifix-archive-verify`，应与各自 `cleanup.log` 的末行相同——这就是清理之后的再核，M6 的 T1 对 P8 的做法）；两个 noff 的双父与树（`t1-merge-tree`）；GitHub 的作业接口只读核五次运行的六个 attempt（最终分支 CI 46290506827、main CI 46294025580 的两个 attempt、cifix 的分支 CI 46394460959 与 46400611228、main CI 46406483846：作业的 id、起止、秒数与各步，`t1-p8-ci-jobs`），作业日志里 bootstrap 的一行与 runner 映像（`t1-p8-ci-logs`）；cifix 的本机门禁收据（`cifix-g`、`cifix-g2`、`cifix-g3`、`cifix-g3-f11`，`t1-cifix-gates`）。然后写：`SR` 的状态行（`:3`）改“已完成”，§2 限定复审之后一行（`:34`）补文档提交 `586a25b1`，A16（`:53`）改“达成”，§4.3 第 12 条（`:215`）、§5 末条（`:372`）、§9 的引言（`:417`）、§9.4 末段（`:480`，re-100 m1）、§9.5 末句（`:489`）与 §9.6 的“由 closeout 回填”（`:495`）原地改为已回填并指向新的 §9.7；§4.6 是 2026-11-29 的草稿、不改写，只在 A ① 的标题行（`:269`）与 B.4 的末条（`:336`）行末原地注 2026-11-30 的两项决定（re-100 m2），§7 第 4 条（`:393`）的 `V0:758` 原地注今天在 `V0:772`（o2）；文末加 **§9.7 最终分支 CI、合并、main CI、修复分支与归档**（上述收据的事实，历史失败照实）。[P8 spec](P8-closeout-evidence.md) 的状态行（`:3`）改“已完成”、A16（`:348`）勾选并指向 `SR` §9.6、§9.7；[P8 plan](../plans/P8-closeout-evidence.md) 的状态行（`:3`）改“已完成”。`D` 的抬头：`:3` 改“P1a–P8 已完成……收尾进行中（见 §14），M7 总体未完成”，`:5` 的文档分支改 `codex/m7-closeout`（`:4` 的起点不动，照 M6 的 T1）；§14 的 P8 一行（`:357`）改“已完成”并链 `SR`；它之后加 closeout 一行（进行中，链本 spec、plan 与 re-100；`CR` 到 T3 才建，此时不链）；§15 文末加 G：负责人 2026-11-30 的两个决定（cifix 台账 `progress.md:5`；入库的出处引 `SR` §9.6 的 `:493` 与 M7-M8-11 的处理结果，re-100 o6）。`FC:206` 的 M7 一行写 P8 与 cifix 的合入、“收尾进行中”；`FC:331` 的状态列由“已实现，待最终分支 CI 与集成”改“已完成”；`FC:384`（§3 的末段）的“P8 收官进行中”原地改“P8 已合入（见 3.1），收尾进行中”（re-100 I4）。`K:2` 由 `M7/P8` 改 `M7/closeout` | 数字只来自收据与 CI 原件；46294025580 的两次红、46394460959、`cifix-g2` 的 M6-M8-05、`cifix-g3` 的 F11 与作废的 `cifix-g` 照实留着；只做原地改与追加（§3）；不提前写 M7 完成 |
| T2 | **八份输入交接关闭**（第 2 条）：`HO/` 的 M1-P2、M1-P3、M1、M2、M3、M4、M5、M6 的收尾交接 `status: open` 改 `closed`，各在文末加“关闭（M7/closeout，<日期>）”一段——结论、链接与收尾的再核收据，原文与各段的处理结果不改。依据是 P8 的 T11（`1d881445`）与 T13（`1a8ed948`，M3 §3）写的最终处理结果；关闭之前逐份再核每个带关闭条件或“何时验收”的节都有 M7 的结论（`t2-open-clauses`），结论所依的事实在 T1 的提交上以只读的 `git grep` 再核（`t2-handoff-claims`），转 M8 的锚点逐个核存在（`t2-anchors`）。转交只写去处：M5-04/M6-M7-08 与 M6-M7-09 的原文在 M7-M8-03、-04（P8 的逐字比对重跑，`t2-verbatim-08`、`-09`），M3 §2 ③ → M7-M8-23，焦点轮廓 → M7-M8-15，M7-05 的全应用核验 → M7-M8-22，M1 死成员的 7 行 → `HO8/M4-closeout.md` 的 M8-06（re-100 m9）。原文点了收尾之名的两处在关闭段写明：M6 的一份写 M5-04/M6-M7-08 与 M6-M7-09 以“未触发”关闭（`HO/M6-closeout.md:199`），`t2-handoff-claims` 加一条在 T1 的提交上再核 `git diff 586a25b1..HEAD -- api/modules/asset.yaml server/internal/modules/asset` 为空；M3 的一份引 `t1-keywords`（82 条、3 个例外、没有到期的，`HO/M3-closeout.md:130`）（re-100 m14）。`D:288` 的“保持 open 至收尾关闭”原地注明已关闭；`SR:50`（A13）与 `:247` 的“`status` 由 closeout 改”原地补“（已改，收尾 T2）”（re-100 m1）。`HO8/M7-closeout.md` 保持 open，不改称已实现 | 每个条款都有结论；`status` 一行原地改、关闭段只追加在文末（`t2-diff-shape`），`HO8` 按行引的 `HO/` 与两份原文的逐字比对都不受影响 |
| T3 | **收尾记录 `CR`**（第 3 条）：§1 各阶段的合入、main CI 与归档（`d5b5134e..d7f0a840` 的 22 个合并，`t3-merges`；合入后的 main CI 以作业接口只读核结论与 attempt，`t3-main-ci`；21 个归档根与清单的 head，`t3-archives`；“整分支审查”一列逐段写实际的节——多在 §9，P1a §7、分路段 §6、泳道 §5，re-100 m11）；§2 设计 §13 十四条逐条的最终证据——在 `SR` §4.3（`:198-217`）的对照之上补 P8 合入之后的事实与收尾的再核，此时不勾选；第 8、9、10 条写明只对本领域（通知、收集箱、视图、收藏、最近访问）成立的范围——第 9 条写 `--rows M7` 115 行的三类与转 M8-06 的 7 行，第 10 条写明余下的 `projectMemberIds` 是局部变量（re-100 m9）；第 2、5 条的范围各注相关的取舍截至收尾负责人未定、去处 M7-M8-24、-26（o7）；第 11 条的来源数写 120（I1），“原文未丢”引 `t2-verbatim-*` 与 `t4-verbatim-*`（m15）；第 12 条写 cifix 的本机门禁（`cifix-g3`、`cifix-g3-f11`、`cifix-g2`、作废的 `cifix-g`）与 P8 自己的 noff 的 main CI 两次未过（m10）；第 14 条的范围写 `057176e5` 的原件没有归档（m8）；`CR` 引 `HO8` 只按锚（`#M7-M8-nn`），不按行（m12）；§3 输入交接里条件为“M7 的评审 / review 写明”的各条：条款 → 写明它的地方（M3 §3 指向 `SR` §4.4，不重抄，`t3-review-pointers`）；§4 预检；§5 集成（§5.1 由 T6 写，§5.2 写明第二次 main CI、归档与清理由 `IR` 签结）。`D` §14 的 closeout 行此时链接 `CR`；T2 关闭段里 `CR` 的路径改为链接 | 每条指向具体的收据或记录的行；未过的 main CI 与重跑照实列出 |
| T4 | **M8 交接的补记**（第 6 条）：M7-M8-11 的处理结果（`HO8/M7-closeout.md:196`）之后补 25 分钟之下的两个数（cifix 的分支 CI 46400611228、main CI 46406483846 的 web 作业与各步）；M7-M8-25 的末行（`:349`）之后补它要的数（P8 的最终分支 CI、合入后两次 main CI、cifix 的分支 CI 的两路与 bootstrap）；M7-M8-24、-25、-26 各加“处理结果（M7/closeout）”：截至收尾负责人未定（日期），随 M7 的最终报告再报告，M8 照各条的“何时验收”；M7-M8-07 的末行之后加“处理结果（M7/closeout）”：turbo 的测试任务要不要缓存是 2026-11-30 才出现的一件，收尾时首次报告——M7 的最终报告第一次请负责人定，M8 照决定（re-100 m3）；`:14` 的 `M7-P8-integration-<日期>` 写成实名并补 cifix 台账的归档 `M7-P8-cifix-20261130`（`:152`、`:308` 引它的台账）。数取自 T1 的收据，不另造；按条目的锚定位、自下而上改（re-100 m12），段落里写“何时验收”不带加粗的字面（o5） | 只加段落、不加“- **来源**”行：`t4-acceptance-count` 与 T1 的基线 `t1-acceptance-count` 相同（27 条、120 个来源——P8 时 118，cifix 加两条——各恰一个验收、0 游离，re-100 I1）；`t4-verbatim-08`、`-09` 仍逐字节相同（m15）；不写负责人没有做的决定 |
| T5 | **首次集成**（主控）：本机检查，推送分支并核准确 HEAD 的分支 CI 五个作业全绿，`--no-ff` 合入 main 并核准确的 main CI 五个作业全绿 | 双父与树一致；不以分支 CI 代替 main CI |
| T6 | **完成标记与第二次集成**（主控；文档部分可交写手）：分支快进到首次的 noff（`git merge --ff-only main`，M5、M6 的先例），§13 十四条原地勾选，每条行末写“证据：收尾记录 §2 第 n 条”与范围（第 8–10 条“本领域”，第 13、14 条“由集成收据签结”，第 14 条另注 `057176e5` 的原件没有归档，re-100 m8；第 1 条行末的“收尾记录”写成链接，o1）；`D` 抬头与 §14 的 closeout 行改“已完成”；`V0:772` 的 M7 改“已完成”并链设计与 `CR`；`FC:206` 改“已完成”、`FC:384` 原地改为 M7 与 M4–M6 并列的“已完成（日期）”（re-100 I4）；本 spec 与 plan 的状态行，本 spec §4 勾选前三项；`CR` §5.1 首次集成的事实；M7-M8-11 补首次 main CI 的 web 作业（25 分钟之下 main 的第二个数），并写明第三个数（收尾的第二次 main CI）在 `IR` 与最终报告、由 M8 的第一个阶段回填进本条，任何一次越过八成即照实写、计数重来并告诉负责人（re-100 m13）。phase 不改（§3）。第二次 `--no-ff` 与 main CI 五个作业全绿；归档收尾的全部 ignored 原件到 `IR`、核 unknown 为 0；`origin/main..branch` 为 0 之后正常删除远端与本地分支和 worktree，清理之后归档再核；向负责人报告 | 勾选只在首次 main CI 全绿之后；第二次 main CI 的结果不写进被它验证的提交；不用 force、stash、clean、`reset --hard` |

## 3. 局部裁定

- **两次 noff，最终事实在仓库外**（M6 的先例）：第一次 noff 带 T1–T4；第二次带 T6 的完成标记。第二次 main CI、收尾的归档与清理发生在被它们验证的提交之后，写在 `IR`（与归档的 payload 并列，不在其中），设计 §13 第 13、14 条与本 spec §4 的后两项由它签结。设计 §13 十四条照 M6 的 `ea755722` 都勾选，第 13、14 条在行末写明由 `IR` 签结（勾选时它们字面上还不成立：第二次 noff 与归档都在这个提交之后）；在仓库内保持未勾选的只有本 spec §4 的后两项（re-100 I3）。
- **依据与不改原文**：输入交接以 P8 的 T11、T13 写的最终处理结果为逐条依据（整分支审查核过八份没有漏结的条款，`SR` §9.1），不另建索引；关闭段只写结论、链接与收尾的再核收据。再核时若有条款没有结论：能以已有事实指明落点的在关闭段写明（M6 预检 re-80 I3 的做法），要改代码或要新决定的即停下报告主控。
- **负责人的未决照现状写**：不替负责人决定，不写“维持”；`HO8` 的 M7-M8-24、-25、-26 各记“截至收尾负责人未定”与再报告的时刻；A ① 已决，收尾只给 M7-M8-11 补 25 分钟之下的数（它的验收要连续三次 main CI 的 web 作业在新期限的八成之内：46406483846 是第一次，收尾的首次 main CI 是第二次、写进 T6，第二次 main CI 是第三次、写进 `IR` 与最终报告，由 M8 的第一个阶段回填进 M7-M8-11；任何一次越过八成即照实写、计数重来并告诉负责人，re-100 m13）。M7-M8-07 末句的“turbo 的测试任务要不要缓存由负责人定”是 2026-11-30 才出现的，还没有报告过负责人，不写“未定”：T4 在 M7-M8-07 记“收尾时首次报告”，最终报告第一次请负责人定（re-100 m3）。
- **被引的行不移动**：只做原地改（同一行）或在被引的行之后追加。`D` 被别的文档按行引到 `:357`（`:288`、`:312`、`:313`、`:319-332`、`:351-357` 等），所以 closeout 行插在 `:357` 之后，§15 的 G 追加在文末，§13 的勾选、证据与范围都写在各条自己那一行——不像 M6 在列表之前加一句引言（那会移动 `:319-332`，`SR` §4.3 按行引它们）；P8 spec 被 `HO8/M7-closeout.md` 引 `:247`、`:378`，只原地改 `:3`、`:348`；`HO/` 被 `HO8/M7-closeout.md` 与 `SR` §4.4 按行引，关闭段追加在文末；`SR` 在别处按锚引，§9.7 追加在文末；`HO8/M7-closeout.md` 被按行引的只有 `:10`（与 `SR` §9.3 里写时的 `:327`），补记插在各条之内。`CR` 引 `HO8/M7-closeout.md` 只按锚（`#M7-M8-nn`），不按行；T4 在 `HO8` 里按条目的锚定位、自下而上改，免得先加的段移动后面要找的行（re-100 m12）。
- **phase**：T1 把 `K:2` 改 `M7/closeout`（`tools/keywords.mjs` 认它、排在全部编号阶段之后）；3 个例外（`until` 为 `M9` ×2、`M8/closeout` ×1）都不到期。完成之后不再改：M6 的 `M6/closeout` 一直留到 M7/P1a 的 `223e70a1`，`M7/closeout` 同样留给 M8 的第一个阶段去改。
- **设计 §15 加 G**：负责人 2026-11-30 的两个决定（H17 查根因再修，修复分支合入、重跑 main CI，期间暂停归档、清理与收官；web 作业的期限由 20 改 25 分钟）照 F 的写法记进决定记录；2026-11-18、-20、-28 的几项已在 §14 的各行与 `SR` §4.6 B.4，不补。
- **§1 表的范围**：`d5b5134e..d7f0a840` 的 22 个合并（设计的 noff `8d17eed7` 到 cifix 的 noff），都应是双父；`d5b5134e` 是设计抬头写的起点（M6 完成之后的 CI 改动），不列。`057176e5`（P2a 合入后 main CI 44439978269 暴露的 M5 测试竞态的修复）没有自己的归档：原件随 worktree 删除而失去，照 [P2a 记录](../reviews/P2a-intake-submit-triage-review.md) `:103` 写。整分支审查在各段阶段记录里（多在 §9，P1a §7、分路段 §6、泳道 §5；M7 没有单独的整审报告，re-100 m11），预检是 re-81–re-99。
- **cifix 的第一次本机门禁**：`cifix-g`（HEAD `af0cd5e9`，与分支 CI 46394460959 并行，cifix 台账 `progress.md:30`）的 gen-check、lint-go、test-shard0 三个收据 exit 0，test-shard1 的日志止于 `make: *** [test-shard] Terminated: 15`、没有收据。cifix 台账 `progress.md:31` 记了它的去向：46394460959 的 Unit tests 失败、要改代码，主控“停掉在跑的 gates.sh cifix-g（结果作废）”。T1 照原件写三个 exit 0 的收据与没有收据的 test-shard1，写明这一轮作废、不作证据（re-100 I2）。
- **本地检查**：每次提交前从仓库根跑 `python3 .superpowers/sdd/M7-closeout/doc-links.py`（P8 台账的副本）与 `node tools/keywords.mjs`；改 `K` 之后跑 `make lint-web`（worktree 先 `pnpm install --frozen-lockfile`，收据 `t1-install`）。Go、单测与 e2e 由准确的分支、main CI 覆盖。
- **证据与工具**：运行证据放 worktree 的 `L/`（台账 `progress.md`、`run-check.py` 的收据、预检原文、CI 的原件、有上限的 CI 等待 `wait-run.sh`），由 T6 归档。工具取自 P8 的归档（`archive.py`、`wait-run.sh` 逐字节相同，`doc-links.py` 只差 T0 加的一个 glob，`run-check.py`、`mutate.py` 只差台账的路径，re-100 m6）；`t12-acceptance-count.py`、`t12-verbatim.py` 由 T1 从同一归档复制；sha256 都记入台账（`t1-tool-sha`）。主目录 `AR/` 下的归档只读。
- **不做整分支审查**（P8 已做，`SR` §9.1–§9.3）；预检一次（T0）。

## 4. 验收标准

- [x] P8 与 cifix 的集成事实回填（含全部失败与重跑、两份归档的再核），P8 自身的勾选与状态补完，phase `M7/closeout`；数字与收据一致。
- [x] 八份输入交接 closed，每个条款有结论或落点；`HO8/M7-closeout.md` open 且未改称已实现，M7-M8-11、-24、-25、-26 写到收尾时的事实与 -25 要的数，`t4-acceptance-count` 不变。
- [x] §13 十四条各有证据；首次 main CI 全绿之后才勾选。
- [ ] 总体 §9.4 的 M7 为“已完成”；两次 `--no-ff` 的准确 main CI 五个作业全绿（第二次由集成收据签结）。
- [ ] 归档核验 unknown 为 0，分支与 worktree 正常清理，清理之后归档再核一致（由集成收据签结）。

## 5. 风险与 CI 规则

文档链接与锚点在关闭段与新节中断：每次提交前跑 `doc-links.py`。行号漂移：照 §3 只原地改或追加，T3 写 `CR` 时引的行以写时的 HEAD 为准。

CI 规则照负责人的规定（spec 不改它们）：
- 作业：server 两路（作业 25 分钟，bootstrap 的 `go test` 20 分钟、八成 960 秒只报告）、web（25 分钟，`ci.yml:59`；八成 1200 秒只报告）、e2e 两片（35 分钟，30 分钟的报告线）。本阶段不改测试与产品，e2e 照 P8 与 cifix 的 13–21 分钟。
- 已知的间歇（M6-M8-01 的 C7、M6-M8-07 的 F11 (page)、runner 上的 Docker 端口占用）只重跑失败的作业一次并记录；web 作业在 25 分钟的期限处被取消，同样只重跑失败的作业一次并在报告里告诉负责人（再改期限或结构须负责人同意，M7-M8-11）；作业因别的环境原因（依赖安装停滞、runner 故障）失败，同一输入重跑一次并保留原件。
- 测试本身的红先看原件、按根因处理，不重跑了事（负责人的 CI 规则；P8 的 c12ff、h13ci 与 cifix 的 h17ci、triageflake 都是这样查明的）；日历走过测试数据里的日期（triageflake 的形状，M7-M8-07）同样是根因、不是间歇。重跑仍失败、或根因要改测试与产品，即停下报告——本阶段不改它们。
- `timeout-minutes`、预算与作业结构不动。非 main 分支的 CI 有 `cancel-in-progress`，推送新提交取消旧运行不算失败、也不计为重跑。等 CI 用台账的 `wait-run.sh <branch> <完整 SHA>`：排队 0 个作业约 20 分钟或总计约 70 分钟即停下报告。

负责人的开放问题（B.1 三件、A ② 第 1 路、turbo 的测试缓存）与 CI 的余量写进最终报告（主控）。
