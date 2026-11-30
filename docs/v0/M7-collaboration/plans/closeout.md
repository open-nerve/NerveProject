# M7/closeout 回填、输入交接关闭、完成标记与两轮集成实施计划

> 状态：已写（2026-11-30），待预检（T0）。分支 `codex/m7-closeout`，基线 main `d7f0a840129d3019e21db7b2ed7ca1d6e4188bcf`（cifix 的 noff，main CI 46406483846 attempt 1 全绿；P8 的 noff `7b57d581`）。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans 逐 Task 实施；本阶段只有文档与集成，不做整分支审查（P8 已做，`SR` §9.1–§9.3）。实施者先读台账的 `implementer-brief.md`。

**Goal:** 回填 P8 与 cifix 的集成事实、关闭八份输入交接、为 §13 十四条给出最终证据、把收尾时的事实写进 M8 交接，经两轮 `--no-ff` 与准确的 main CI 把 M7 标为已完成，最后归档清理并向负责人报告。
**Architecture:** 只改文档与 `K:2` 的 phase；第二次 main CI、归档与清理写在仓库外的集成收据 `IR`。
**Tech Stack:** 台账的 `run-check.py`、`doc-links.py`、`wait-run.sh`、`archive.py`（取自 P8 的归档）与 P8 的 `t12-acceptance-count.py`、`t12-verbatim.py`；`gh`（只读）、`node tools/keywords.mjs`、`make lint-web`、GitHub CI。
**Spec:** [收尾合同](../specs/closeout.md)；缩写同 spec §1（`D`、`SR`、`V0`、`FC`、`K`、`HO`、`HO8`、`CR`、`L`、`AR`、`IR`）。

## Global Constraints

- 只改文档与 `K:2`；不改产品代码、测试、`.github/`、契约、迁移或依赖。发现要改它们的问题即停下：先提交已完成的部分，再报告主控。
- 每个数都来自记进台账的收据：GitHub 的接口只读（`gh api`，不 rerun、不 cancel）、`archive.py verify`、`git rev-parse`；与台账、阶段记录或本 plan 写的“应得”不符即停下报告，不挑一个写。
- 只做原地改或在被引的行之后追加（spec §3 的“被引的行不移动”）。`AR/` 下的归档只读（`cat`、`python3 -I` 读 JSON、`archive.py verify`），不写、不 create。
- 每次提交前从仓库根跑 `python3 .superpowers/sdd/M7-closeout/doc-links.py` 与 `node tools/keywords.mjs`，改 `K` 之后跑 `make lint-web`；检查都经 `run-check.py` 留收据，标签不重用，失败的日志不删。
- 提交：中文的详细说明，前缀 `docs(M7/closeout)`，以 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` 结尾；检查过了再提交、不与检查串在一条命令里；`git commit -F <msgfile> -- <path> …` 逐个写出路径。写完整 SHA 之前先 `git rev-parse`。
- 实施者不推送、不合并、不在主目录与 `plane/`、`refer/` 里运行 git。合并与推送是主控的（T5、T6）：合并一律 `git merge --no-ff -F <file>`，推送用 `/usr/bin/git push`，主目录始终在 main。
- CI 规则见 spec §5；等 CI 用 `sh .superpowers/sdd/M7-closeout/wait-run.sh <branch> <完整 SHA>`（有上限）。
- 运行证据放 worktree 的 `L/`，由 T6 归档；第二次 main CI、归档与清理的收据放 `IR`，在归档 payload 旁边。

## Task 0（主控）：预检

- [ ] Step 1：台账的 `doc-links.py` 把 `docs/reviews/re-1[0-9][0-9]*.md` 加进它查的文档，前后 sha256 记入台账（`t0-doc-links-sha`）。
- [ ] Step 2：spec 与 plan 先提交（`docs(M7/closeout): 收尾的 spec 与 plan`，M6 的 `0201c484`）；一次 fresh 只读预检，原文进台账，报告写 `docs/reviews/re-100-M7收尾预检.md`；接受的发现改入 spec 与 plan，跑 `t0-doc-links`、`t0-keywords`；提交 `docs(M7/closeout): 预检 re-100 与 spec、plan 的修正`（M6 的 `74486ef9`）。

## Task 1（T1）：回填 P8 与 cifix，phase 改 `M7/closeout`

- [ ] Step 1（工具）：把 `AR/M7-P8-integration-20261130/payload/worktree/.superpowers/sdd/P8-closeout-evidence/` 的 `t12-acceptance-count.py`、`t12-verbatim.py` 复制进 `L/`；`t1-tool-sha` 列出 `L/` 的七个工具与归档里同名文件的 sha256，并 `diff` `run-check.py`、`mutate.py`（应只差台账的路径）。
- [ ] Step 2（原件再核，应得的数取自两份 `cleanup.log` 与两份台账的末行；不符即停）：
  - `python3 .superpowers/sdd/M7-closeout/run-check.py t1-p8-archive-verify python3 .superpowers/sdd/M7-closeout/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P8-integration-20261130`——应得 5802 个文件、1,022,772,748 字节、7161 个成员、unknown 0、清单 sha256 `f5789374…eb55d`（1,737,128 字节）。
  - 同法 `t1-cifix-archive-verify`（`…/M7-P8-cifix-20261130`）——应得 620、370,093,210、927、0、`778e555c…7f78`（186,112 字节）。
  - `t1-merge-tree`：`git rev-parse` 依次取 `7b57d581^1`、`7b57d581^2`、`7b57d581^{tree}`、`586a25b1^{tree}`、`d7f0a840^1`、`d7f0a840^2`、`d7f0a840^{tree}`、`38b583d4^{tree}`（参数加引号）——应得父 `a8cb2c80`、`586a25b1`，树 `8fe91f0b` 两者相同；父 `7b57d581`、`38b583d4`，树 `892035cc` 两者相同。
  - `t1-p8-ci-jobs`：台账脚本 `t1-ci.sh` 以 `gh api repos/open-nerve/NerveProject/actions/runs/<id>/attempts/<n>/jobs` 读六次：46290506827/1、46294025580/1、46294025580/2、46394460959/1、46400611228/1、46406483846/1，另读各 run 的 `head_sha`、`run_attempt`、`conclusion`；每个作业的 id、结论、起止、秒数与 Lint、Unit tests、Test、E2E 各步的秒数，JSON 原件存进 `L/ci-p8/`。应得（P8 台账 `progress.md:235-239`、cifix 台账 `:31`、`:56`、`:60`）：46290506827（`586a25b1`）attempt 1 全绿，web 814（66 / 701）、server (0) 805（Test 677）、server (1) 979（Test 941）、e2e 1168 / 885（E2E 1037 / 756）；46294025580（`7b57d581`）attempt 1 server 837 / 794 绿、web 1200 秒被期限取消（96 / 1055）、e2e 跳过，attempt 2 web 1176（95 / 1035）过、e2e (2) 928 过、e2e (1) 1017 败（H17 (page)）；46394460959（`af0cd5e9`）server 两路绿、web 732 败于 Unit tests（`triage.test.tsx` 三格）；46400611228（`38b583d4`）全绿，web 957（80 / 831）、server 969 / 947（Test 800 / 917）、e2e 787 / 1013（E2E 692 / 903）；46406483846（`d7f0a840`）全绿，web 796（65 / 683）、server 808 / 794（Test 679 / 758）、e2e 819 / 970（E2E 688 / 863）。
  - `t1-p8-ci-logs`：同一批 server 作业的日志（`gh api repos/open-nerve/NerveProject/actions/jobs/<id>/logs`，暂存在 `L/`，不用 `/tmp`）里 `ok … internal/bootstrap` 一行与 runner 映像的 “Image:”“Version:” 两行——应得第 0 / 1 路 bootstrap：46290506827 494.2 / 915.4（76.3%）、46294025580 498.6 / 746.9（62.2%）、46394460959 515.0 / 756.4、46400611228 547.6 / 888.7（74.1%）、46406483846 491.5 / 736.9（61.4%）。
  - `t1-cifix-gates`：台账脚本 `t1-cifix-gates.py`（`python3 -I`，只读）列出 `AR/M7-P8-cifix-20261130/payload/worktree/.superpowers/sdd/P8-cifix/` 里 `cifix-g-*`、`cifix-g2-*`、`cifix-g3-*` 与 `cifix-g3-f11` 每个收据的 exit、秒数、HEAD 与 `inputs_unchanged`，另印 `cifix-g-test-shard1.log` 的末三行。应得：`cifix-g`（`af0cd5e9`）gen-check、lint-go、test-shard0 0，test-shard1 没有收据、日志止于 `Terminated: 15`（spec §3：原因由主控补）；`cifix-g2`（`38b583d4`）test-shard0 exit 2（82 个顶层 FAIL 都是 pgtest 起 postgres 容器失败，M6-M8-05，cifix 台账 `:55`）；`cifix-g3` 七项六项 0、build-e2e exit 2（593 过 1 败，F11 (page)，M6-M8-07）；`cifix-g3-f11` 0（7 过）。
- [ ] Step 3（写）：
  - `SR`：状态行（`:3`）改“已完成（2026-11-30）”，写 noff `7b57d581` 与 cifix 的 noff `d7f0a840`、main CI 46406483846，保留 T1–T14 与各裁定的概述；§2 限定复审之后一行（`:34`）的“文档提交”写成 `586a25b1`；A16（`:53`）改“达成”并指向 §9.6、§9.7；§4.3 第 12 条（`:215`）的“最终分支 CI 由 closeout 回填”改成实数并指向 §9.7（第 13、14 条照旧写“closeout”，它们的证据在 `CR`）；§5 末条（`:372`）、§9 的引言（`:417`）、§9.5 末句（`:489`）与 §9.6 第二段末句（`:495`）原地改为已回填、指向 §9.7。
  - `SR` 文末加 **§9.7 最终分支 CI、合并、main CI、修复分支与归档**：最终候选 `586a25b1` 的推送与 46290506827（作业 id、起止、秒数、bootstrap 与映像）；noff `7b57d581` 的双父与树；46294025580 两个 attempt 与停下报告；负责人 2026-11-30 的两项决定；cifix 的五个提交（`1f35fd8d`、`6f26acd8`、`af0cd5e9`、`0e03b1b2`、`38b583d4`）；46394460959（triageflake）；本机 `cifix-g`、`cifix-g2`、`cifix-g3`、`cifix-g3-f11`；46400611228；noff `d7f0a840` 的双父与树；46406483846；两份归档（数、清单的 sha256）与 `cleanup.log`（时刻、分支含于 main、worktree 与分支删除、远端删除之后 `ls-remote` 为空、清理之后的 verify），即 T1 的 `t1-*-archive-verify`。
  - [P8 spec](../specs/P8-closeout-evidence.md)：状态行（`:3`）改“已完成”，A16（`:348`）勾选并指向 `SR` §9.6、§9.7，都原地改。[P8 plan](P8-closeout-evidence.md)：状态行（`:3`）改“已完成”。
  - `D`：`:3` 改“设计已预检……；P1a–P8 已完成（P8 的 noff `7b57d581`；合入后 main CI 的两处红由修复分支处理——H17 (page) 按根因修了故事、web 作业的期限照负责人的决定改 25 分钟——noff `d7f0a840`，main CI 46406483846 attempt 1 全绿），收尾进行中（见 §14），M7 总体未完成”，`:5` 的“文档分支 `codex/m7-design`”改“当前文档分支为 `codex/m7-closeout`”（其余照旧）；§14 的 P8 一行（`:357`）改“已完成”（noff、最终分支 CI、main CI 两个 attempt、负责人的决定、cifix 的 noff 与 main CI、两份归档），链接列加 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md)；它之后加一行 `| closeout | 进行中：… | 本 spec / plan / re-100 |`（`CR` 不链）；§15 文末加 **G. 负责人 2026-11-30 的两个决定**。
  - `FC:206`：M7 一行的“P8……进行中”改为 P8 已合入（noff `7b57d581`、修复分支 `d7f0a840`），收尾进行中；`FC:331` 的状态列改“已完成”。
  - `K:2`：`"phase": "M7/P8"` → `"phase": "M7/closeout"`。
- [ ] Step 4：`t1-keywords`（应得 82 条规则、3 个例外、无命中，没有到期的例外）、`t1-install`（`pnpm install --frozen-lockfile`）、`t1-lint-web`（`make lint-web`）、`t1-doc-links`；提交 `docs(M7/closeout): 回填 P8 与修复分支的集成事实，phase 改 M7/closeout`。

## Task 2（T2）：关闭八份输入交接

- [ ] Step 1（再核）：
  - `t2-open-clauses`：台账脚本，只读。对 `HO/` 的八份，按 `##` 分节，列出含“关闭条件”或“何时验收”的节，判断同节有没有“处理结果（M7/”或“M7 结束时的事实”，并与每份末尾的 P8 总结段对照（`M1-P2-trim-content.md:28`、`M1-P3-trim-platform.md:23`、`M1-closeout.md:30`、`:35`、`:55`、`:60`、`M2-closeout.md:102`、`M3-closeout.md:177`、`M4-closeout.md:141`、`M5-closeout.md:94`、`M6-closeout.md:203`）；每节都有结论才 exit 0。有缺：照 spec §3 的“依据与不改原文”处理。
  - `t2-handoff-claims`：在 T1 的提交上以只读的 `git grep` 再核关闭段要用的事实，每条包成 `sh -c '! …'` 使 exit 0 即通过：`getTabIndex` 一族在 `web`、`e2e`、`tools` 里没有（同 P8 的 `t7-tabindex-gone`）；`projectMemberIds` 只剩 `sub-issues/title-actions.tsx`（同 `t7-member-ids-gone`）；`K` 里没有 `M7/closeout` 的例外；`api/` 里没有 `put:`；关闭段引的其余代码事实各一条。
  - `t2-anchors`：八份引到的每个 `M7-M8-nn`、`M6-M8-nn`、`M5-M8-nn`、`M8-nn` 在 `HO8/` 的目标文件里有 `<a id>`。
- [ ] Step 2（写）：八份的 `status: open` 原地改 `closed`；各在文末追加 `## 关闭（M7/closeout，<日期>）`：关闭条件逐条满足的结论与链接（指向上面的总结段与 `SR` 的节），转交只写去处（M5-04/M6-M7-08 → [M7-M8-03](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-03)、M6-M7-09 → [M7-M8-04](../../M8-open-release/handoffs/M7-closeout.md#M7-M8-04)，M3 §2 ③ → M7-M8-23，焦点轮廓 → M7-M8-15，M7-05 的全应用核验 → M7-M8-22，M3 §4 富筛选的英文 → M3 总结段写的 M6-M8-22），收尾的再核收据，末句“原文与各段的处理结果保留不改，`status` 改为 `closed`”。M1-P2 与 M1-P3 一起关闭（M6 的先例）；M3 的一份写明 §3 的逐项表在 `SR` §4.4（T13 以 F-25 的核对关闭），`CR` 的路径此时只写代码字样（T3 再改为链接）。`D:288` 的“保持 open 至收尾关闭”原地注明“八份已由收尾关闭，各加‘关闭（M7/closeout）’一段，<日期>”。`HO8/M7-closeout.md` 不动（T4）。
- [ ] Step 3：`t2-diff-shape`（台账脚本：八份对 HEAD 的 `git diff -U0` 只有第 2 行的替换与旧文件末尾之后的追加）、`t2-verbatim-08`（`python3 .superpowers/sdd/M7-closeout/t12-verbatim.py M6-M7-08 128 172 '``````'`）、`t2-verbatim-09`（`… M6-M7-09 177 199 '````'`，两者应 `RESULT PASS: byte-identical`）、`t2-doc-links`、`t2-keywords`；提交 `docs(M7/closeout): 关闭八份输入交接`。

## Task 3（T3）：收尾记录与 §13 的证据

- [ ] Step 1（收据）：
  - `t3-merges`：`git log --first-parent --merges --format='%H %P %s' d5b5134e..d7f0a840`——应得 22 个合并，都是双父：`8d17eed7`（设计）、`9a3a388a`（P1a）、`1a23f6f8`（P1b）、`31f38580`（P1c）、`670399c4`（P2a）、`057176e5`（M5 测试的根因修复）、`f25cccad`（P2b）、`7dfaa8a1`（P2c）、`33a19ee1`（分路段）、`2083c0b7`（M4 泳道）、`17e0b1ac`（P3a）、`1168fd25`（P3b）、`9d26b1c3`（P3c）、`3d9293bd`（P3d）、`89be91e5`（P4）、`ab86965f`（P5a）、`47bd860b`（P5b）、`6dead17d`（P6a）、`c9f26bc2`（P6b）、`a8cb2c80`（P7）、`7b57d581`（P8）、`d7f0a840`（cifix）。
  - `t3-main-ci`：台账脚本对每个合并以 `gh api 'repos/open-nerve/NerveProject/actions/runs?head_sha=<完整 SHA>&branch=main'` 取 run id、`run_attempt` 与结论，多 attempt 的另读每个 attempt 的结论与失败的作业。应得（取自 `D` §14、各段记录 §9 与 P1a 记录 `:53`）：44004492566、44034770817、44179902213、44337846563、44439978269（失败：M5 的 `TestLocalTransferDeadlines`）、44448217339、44488525189、44647295601、44720865989、44724861021、44743168952、44820762025、44947828240、44989539530、45051719903、45197451256、45375109166、45778376995、46146403651、46238411215（attempt 1 web 期限取消、attempt 2 全绿）、46294025580（两个 attempt 都未过）、46406483846。
  - `t3-archives`：台账脚本 `python3 -I` 只读每个归档根的 `manifest.json`，印 `head` 与 `roots` 的数：`M7-design-integration-20261117`、`M7-P1a-integration-20261117`、`M7-P1b-integration-20261118`、`M7-P1c-integration-20261118`、`M7-P2a-integration-20261119`、`M7-P2b-integration-20261119`、`M7-P2c-integration-20261120`、`M7-shard-hash-20261120`、`M7-swimlanes-20261120`、`M7-P3a-integration-20261120`、`M7-P3b-integration-20261121`、`M7-P3c-integration-20261122`、`M7-P3d-integration-20261122`、`M7-P4-integration-20261123`、`M7-P5a-integration-20261123`、`M7-P5b-integration-20261124`、`M7-P6a-integration-20261126`、`M7-P6b-integration-20261128`、`M7-P7-integration-20261129`、`M7-P8-integration-20261130`、`M7-P8-cifix-20261130`（21 个；`057176e5` 没有，spec §3）。
  - `t3-review-pointers`：`git grep -n` 打出写明下列条件的行：`HO/M1-closeout.md:22`（死成员 → `SR` §4.5）、`:47`（oxlint → 同文件 `:60` 与 `t7-oxlint-m7`）、`HO/M2-closeout.md:48`（下拉框）、`:90`（iframe 与 CSP）、`HO/M3-closeout.md:54`（17 行死成员）、`:100`（§3 → `SR` §4.4），各对到它的处理结果与阶段记录的行。
- [ ] Step 2（写 `CR`，M6 的 [收尾记录](../../M6-cycles-modules/reviews/closeout-integration.md) 的形状）：页首写收尾合同、本页各节、“写成时一条都没有勾”、数字取自哪些收据；§1 的表：阶段、main 上的 noff、合入后的 main CI（未过的照实，随后的修复写在同一行：P2a 与 `057176e5`，P7 的 attempt 2，P8 与 cifix）、阶段记录、预检 / 整分支审查（预检 re-81–re-99；整审在各记录 §9）、归档根（清单的 head）；表下写 P8 与 cifix 的归档由 T1 再核（`t1-*-archive-verify`）。§2 的表（#、§13 的一条与 `D` 的行、最终证据、范围）：在 `SR` §4.3 之上补——第 1 条 `SR` §4.2；第 6 条 `t2-handoff-claims` 的 `put:`；第 8 条“类型来自 OpenAPI、按会话分代”指向 M2 交接 §2 与 M6-M7-04 的处理结果，范围写别的领域（Webhook、接口日志，`FC` 的 M8 一行）属 M8；第 9 条 `SR` §4.4、§4.5、`t7-oxlint-m7`，范围写焦点轮廓转 M7-M8-15；第 10 条 `K` 的 3 个例外没有 M7 的（`t1-keywords`），`copy-hook` 余下的一条属 M8 的 Webhook；第 11 条 T2 的提交、`HO8/M7-closeout.md` 27 条与 `t2-verbatim-*`；第 12 条检查点 1、`fin`、整审与复审（`SR` §9.1–§9.4）、最终分支 CI 46290506827、46294025580 的两次红与 cifix、46406483846，历史失败照实（`t8-repeat-c12-firefox`、46276683145、46294025580、46394460959）；第 13 条 §1 的 22 个 noff 与收尾的两次（§5）；第 14 条 §1 的归档根与收尾的归档（`IR`）。§3 的表：条款 → 写明它的地方（不重抄 `SR` §4.4）。§4 预检 re-100 的结论与落点。§5.1 留给 T6、§5.2 写 `IR` 的路径与“由它签结”。
- [ ] Step 3：`D` §14 的 closeout 行补 T1–T3 并链接 `CR`；T2 的关闭段里 `CR` 的代码字样改为链接。
- [ ] Step 4：`t3-doc-links`、`t3-keywords`；提交 `docs(M7/closeout): 列出完成标准的最终证据`。

## Task 4（T4）：M8 交接的补记

- [ ] Step 1（写，数取自 T1 的 `t1-p8-ci-jobs`、`t1-p8-ci-logs`）：
  - M7-M8-11：在处理结果（`HO8/M7-closeout.md:196`）之后加一段“处理结果（M7/closeout，<日期>）”：25 分钟之下的头两个数——cifix 的分支 CI 46400611228 的 web 作业（秒数、Lint / Unit、期限的百分比）与 main CI 46406483846 的 web 作业（同上，“连续三次 main CI”的第一次）；收尾的两次 main CI 由 T6 与 `IR` 补；本条不关闭。
  - M7-M8-25：在末行（`:349`）之后加一段“处理结果（M7/closeout，<日期>）”：末行要的 P8 的最终分支 CI 46290506827、合入后的 main CI 46294025580 attempt 1、cifix 的分支 CI 46400611228 与 main CI 46406483846 的两路作业秒数、bootstrap 与百分比，与检查点 1 的 968.5 秒并列，映像照 `t1-p8-ci-logs`；截至收尾负责人未定 A ②（第 1 路的做法），M7 的最终报告再报告；本条不关闭。
  - M7-M8-24、-26：各在条目末尾加“处理结果（M7/closeout，<日期>）”：截至收尾负责人未定（`SR` §4.6 B.1 的第 1、2 件与第 3 件，2026-11-29 已报告），M7 的最终报告再报告；M8 照本条的“何时验收”，以负责人的决定为准；本条不关闭。
  - `:14`：“`M7-P8-integration-<日期>`”写成 `M7-P8-integration-20261130`，并补一句 cifix 台账 `P8-cifix/` 归档在 `M7-P8-cifix-20261130`（`:152`、`:308` 引它）。
  - T14 的整审与限定复审没有新的 M8 候选（它们的去处已写进 `SR` §9.2、§9.3 与本文件），不加条目；在 `CR` §2 第 11 条写明。
- [ ] Step 2：`t4-acceptance-count`（`python3 .superpowers/sdd/M7-closeout/t12-acceptance-count.py`，应得 `TOTAL entries=27 source-bullets=118 with-exactly-one-acceptance=118 loose-acceptances=0`）、`t4-doc-links`、`t4-keywords`；提交 `docs(M7/closeout): M8 交接补收尾时的事实与数`。

## Task 5（主控）：首次集成

- [ ] Step 1：串行的本地检查 `t5-doc-links`、`t5-keywords`、`t5-lint-web`；推送分支，`wait-run.sh codex/m7-closeout <完整 SHA>` 核准确 HEAD 的 server 两路、web、e2e 两片全绿（中途推送被取消的运行不计），原件存进 `L/ci-<run>/`。
- [ ] Step 2：核主目录 main 干净且等于 origin/main、worktree 干净、本地与远端分支都是该候选；`git merge --no-ff -F <file>`（标题 `docs(M7/closeout): 合入收尾的证据回填、输入交接关闭与 M8 交接的补记`），核双父与树一致，推送 main、`git ls-remote` 核过。
- [ ] Step 3：`wait-run.sh main <noff 的完整 SHA>` 核准确的 main CI 五个作业全绿，run、attempt 与 jobs 的原件存进台账；不过照 spec §5 处理。

## Task 6（主控；Step 1 的文档可交写手）：完成标记、第二次集成、归档与报告

- [ ] Step 1：分支快进到首次的 noff（`git merge --ff-only main`）。原地写：`D` §13 十四条 `[ ]` → `[x]`，每条行末加“证据：收尾记录 §2 第 n 条”与范围——第 8、9、10 条“（本领域）”，第 13 条“（第二次 main CI 由集成收据签结）”，第 14 条“（收尾的归档与清理由集成收据签结）”——不加引言句（spec §3）；`D:3` 改“……收尾已完成（<日期>，首次 noff `<sha>`，main CI <run> attempt <n> 全绿；§13 十四条已勾选；第二次 noff、归档与清理由集成收据签结，见收尾记录 §5），**M7 已完成**”；§14 的 closeout 行改“已完成”并补 T4–T6；`V0:772` 的 M7 改“已完成”，链接列改为 `M7-design.md` 与 [收尾记录]（M6 的先例）；`FC:206` 的开头“进行中”改“已完成（<日期>，M7 收尾的首次 noff `<sha>`）”；本 spec 与 plan 的状态行，本 spec §4 勾选前三项；`CR` 页首改为已勾选、§5.1 写首次集成（分支 CI、noff 的双父与树、main CI 的作业与秒数）；M7-M8-11 的收尾段补首次 main CI 的 web 作业（第二次）。phase 不改（留 `M7/closeout`）。
- [ ] Step 2：`t6-doc-links`、`t6-keywords`；提交 `docs(M7/closeout): 标记 M7 完成`；推送，核准确的分支 CI 全绿。
- [ ] Step 3：第二次 `--no-ff`（`docs(M7/closeout): 合入 M7 完成标记`），核双父与树，推送；核准确的 main CI 五个作业全绿，原件存进台账（第三个“25 分钟之下的 main”的 web 数也在其中）。
- [ ] Step 4：worktree 干净之后从 worktree 跑 `python3 .superpowers/sdd/M7-closeout/archive.py create /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-closeout-integration-<日期>`（unknown 0）；在 `IR` 写 `create-verify.json` 与 `receipt.md`（第二次 noff 的双父与树、两次 main CI 的 run、attempt 与作业、归档的数）。`origin/main..codex/m7-closeout` 与 `origin/main..origin/codex/m7-closeout` 都为 0 之后：删除远端分支、worktree 与本地分支（不 force），`git ls-remote` 为空；从归档副本再核（`after-cleanup-verify.json`），`cleanup.log` 照 P8 的格式写在 `IR`。
- [ ] Step 5：向负责人提交最终报告（大白话）：M7 完成（两次 main CI 的 run、attempt、作业秒数，归档的数）；负责人已定的（2026-11-30：web 作业 25 分钟、H17 查根因再修）；请负责人定的：`SR` §4.6 B.1 三件（聚焦重取、既归档又暂缓的通知、已归档项目的状态——各自的做法与代价），A ② 第 1 路的余量（三个做法；调分界今天给不出余量），turbo 的测试任务要不要缓存（M7-M8-07）；只报告的：A ③ e2e 的增长、web 作业 25 分钟之下的三个数；知悉：B.2 的 L! 列表、B.3、B.4、B.5 与 cifix 查明的两件（Playwright 与 Chromium 对后台标签页的事件、测试数据的日期到期）；交给 M8 的入口（`HO8/M7-closeout.md` 27 条与既有条目的补记）。
