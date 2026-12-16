# M8 / P7c：实测与 AGPL（阶段记录）

> 状态：进行中（2026-12-16）。T1 做完 P7b 的回填：P7b 阶段记录的状态行、§9 的引言与新的 §9.4（合并 `6ec0a833`、main CI 49145891919 的两次 attempt——attempt 1 只红在 W11 (page) 的测试竞态——与 main 上的检查运行 49145891924（完成标记，制品数 0）、W11 修复的合并 `6743681c` 与它之后的 main CI 49159364622、归档）；P7b spec 的状态行、§4 的 A1–A13 勾上并带出处（A13 带 main CI attempt 1 与制品数的说明），P7b plan 的抬头；设计 §14 的 P7b 一行（`D:527`）完成；建本记录的骨架（§8 的 T1）。本段**不发布任何东西**（负责人 2026-12-12，spec §1）。
>
> - **文档**：[P7c spec](../specs/P7c-measure-agpl.md)、[P7c plan](../plans/P7c-measure-agpl.md)，预检 [re-123](../../../reviews/re-123-M8P7c预检.md)（修正后可执行，严重 0、重要 5、次要 11、观察 12，处置见它末节的“处理（主控）”）与限定复核 [re-124](../../../reviews/re-124-M8P7c预检复核.md)（修正后可执行，严重 0、重要 1、次要 6、观察 9，处置同上；没有第三轮复核）；负责人 2026-12-12 定发布的时机（不打标签、不建发布、不推镜像、不做来源证明、不改仓库设置、不请人建 Environment；设计 §12 的 P7c、P8 两行，§15 B4）、2026-12-13 的硬条件（P7b 的 Q1：compose 的三条与演练各在 Linux runner 上以发布物跑过至少一次，P8 要求）、2026-12-16 答 spec §7 的 Q1（(B)：`RB` 加 `runtime` 与 `runtime-release` 两个作业；接受两个条件——compose 的三条与演练先跑、各步独立，K16 超线即挡发布与 main 上的检查运行）与 re-124 的重要 1（`RB` 的 `paths` 只列发布专用的文件，33 项）；主控的 Ruling（re-123 的 I1–I5、m1–m11 与观察，re-124 的 m1–m6、o1–o9）都在 `PR`。
> - **基线与分支**：基线 main `6ec0a833`（P7b 的合并，`6ec0a8334128f01a6703a4e1c2da1af006d7928c`，父 `2c85c912`、`7037e451`，树与 `7037e451` 相同；main CI 49145891919 attempt 2 七个作业全绿，main 上的检查运行 49145891924 制品数 0），分支 `codex/m8-p7c`；W11 的测试修复已合入 main（`6743681c`），不是本分支的祖先（spec §2.1，re-123 o6）。设计的修订、spec 与 plan 的提交 `fc685eeb`（起草，`fc685eebbd4a6d2ccfe07aac67b11c5b596cdeec`）、`7a918072`（re-123 的修正与负责人对 Q1 的回答，`7a918072b6d0b9c1e85bdca619a6f62ad5e7bb3e`）、`44fae580`（re-124 的修正与负责人对 `paths` 的回答，`44fae580a6dc047cbb4c8d22d65b430c4a9da3a0`）。
> - **台账**：`.superpowers/sdd/M8-P7c-measure/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行；实测与演练的原件在台账的 `*-evidence/` 目录。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P7b 回填与 §8 的 T1；T2–T12 只写台账；T13 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、分支 CI 1、mid 与分支 CI 2 在内）；检查点 1 与分支 CI 3 由主控（T13 的 Step 4–5）回填 §5、§6；整分支审查、修复轮与复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、main 上的检查运行——本段的完成标记——与归档）照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7c 一行。
> - **缩写**：同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`IN`、`PF`、`WEB`、`L`、`PR`、`TP`、`KW`、`RB`、`RL`、`WF`、`TN`、`DD`、`PS`、`TPP`，“检查运行”“演练”“compose 的三条”“实测”“巡检”）；`SR7b` = P7b 阶段记录 [P7b-deploy-review.md](P7b-deploy-review.md)，`SR7a` = P7a 阶段记录 [P7a-release-review.md](P7a-release-review.md)，`B` = P7b 的归档台账，`A` = P7a 的归档台账。

## 1. 方法与范围

（T13 写。）照 `D:461` 与 spec §1：AGPL 的余下几件——`GET /instance` 的 `source_url` 与帮助菜单的“源代码”（K13 的源码一半，接口版与页面版）、12 个 `package.json` 的许可证字段、`@makeplane/propel` 0.3.0 的对应源码随仓库（`TPP` 与 `PS`）、全应用没有第三方请求与 CSP 违规（两条关键词与巡检）——与两类实测：§8.5 的内存（K16）与 M2 交接的六项；照负责人对 Q1 的回答 (B)，compose 的三条、演练与实测上 Linux runner（`RB` 的 `runtime` 与 `runtime-release`）；`RL` 的两道发布守卫与发布说明一步进 `WF`；声明工具补样本、拆、补四个缺口；另做 P7b 交来的 T1。13 个 Task；检查点 0（T2 之后）、分支 CI 1（T6 之后）、mid（T10 之后）、分支 CI 2（T12 之后）、检查点 1 与分支 CI 3（T13）。Task 与提交的表、全 SHA 与各目录的合计由 T13 写。

## 2. 设计条目 → Task

spec §1 的表：`D:461` 的条目与五行交接（M2-2、B5-1、M1-3、M1-5、M4-06*）→ 本段的做法、节与 Task、提交、验证（T13 写）。交来的（spec §1、§5）：`SR7b` §9 合并之后的几项、`D:527`、P7b spec §4 的勾（T1）；`SR7b` §7“给 P7c”的各条（怎样上 Linux runner、没有执行过的 Linux 分支、`instance.source_url` 与 T3 的两格和 README 的表、内存的配置照 README、K13 (page)、o10、发布物的两个变量）；`SR7a` §7“给 P7c”的各条（内存进发布工作流与 `needs`、两道守卫与发布说明一步、声明工具的缺口 1–6、K13 (page) 与成对、`instance.source_url`、`license`、propel）。表末写“段间交来、本段的去处”（spec §2.15）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T13 写），起草与预检的处置照 re-123、re-124 末节的“处理（主控）”与 `PR` 里主控的 Ruling（负责人对 Q1 的回答 (B) 与两个条件、对 `paths` 的回答、审查者的模型）。T1 先记：

- **T1**（P7b 的回填，spec §2.1）：
  - 数都以 `B` 与 W11 修复的原件重核（新台账脚本 `L/t1-p7b-numbers.py`，照 `B/t1-p7a-numbers.py` 改写），与 spec §2.1 起草核过的、主控派 T1 时给的逐个相同；W11 修复之后的 main CI 49159364622 由 `t1-w11-fetch`（`L/ci-fetch.sh`）取原件；档案 `t1-p7b-verify`（4590 个文件，清单的 sha256 同 spec）、`t1-w11-verify`（1483 个文件，清单的 sha256 同主控给的）。
  - **与 `B` 的台账不符的一处，以原件为准**：`B/progress.md:583` 说 main CI 的 attempt 2“GitHub 连同依赖一起重跑”七个作业；原件里只有 e2e (2) 真的重跑（994 秒），另六个作业的开始与结束时刻与 attempt 1 相同、日志逐字节相同，是 attempt 1 的结果带进 attempt 2 的。spec §2.1 只写“七个作业 success”，数不受影响；`SR7b` §9.4 照原件写。
  - **制品数**：`B` 里没有 main 那几次运行的 wait 日志（主控以 `ci-fetch.sh` 取，它不读制品），新台账脚本 `L/t1-artifacts.sh` 以只读的 `gh api` 读：main 上的检查运行 49145891924、W11 之后的 main CI 49159364622、最终分支 CI 49141813261 都 0；main CI 49145891919 有 1 个——attempt 1 红的 e2e (2) 照 `ci.yml` 上传的 `playwright-report-2`（主控据它解 trace 到 `B/main-w11/`），不是发布物。P7b spec A13 的“制品数 0”照它的 §2.13 读作 main 上的检查运行的，main CI 的那一个与 attempt 1 的红一起写进 A13 的出处（说明两句）。
  - 勾 P7b spec §4 之前，另以新台账脚本 `L/t1-p7b-receipts.py` 重读 `B` 里 A1–A13 各项那个 Task 的全部收据（A6 加 T6 的修复与分支 CI 1，A7 加 mid 与 `mid2`，A13 加检查点 1、分支 CI 2、修复轮 A/B/C 与它们的快核、终检、最终分支 CI、`sr2` 与 main 的取件），共 787 张，exit 都与 `SR7b` 和 `B` 的台账说的相同（`t1-p7b-receipts`）：检查与 GREEN 是 0，RED 与变异非 0、输入不变，变异的数与 `SR7b` §4.9 相同；台账记明的作废、有意的失败与 mid 的红各带自己的码（`mid-release-compose`、两张作废的 K15 RED、`t9-mut-cleanup-refs`、拆前拆后的出错与致命输出等）。A7 的“mid 全过”是红一次、修根因之后 `mid2-` 过（`SR7b` §5）；A13 带上面的两句说明。
  - 引文按所在文件自己的缩写写：`SR7b` 与 P7b spec 里 P7b 的台账是 `L`、台账的行是 `PR:<n>`，本段的脚本写“P7c 台账的 `t1-…`”；`SR7b` §9.4 的合并照 `B/progress.md:579` 写 `git merge --no-ff codex/m8-p7b`。
  - P7b 的 worktree 与远端分支已删，本地分支 `codex/m8-p7b`（`7037e451`，已在 main 里）还在（`t1-branches`）；`SR7b` §9.4 照实写，分支不归 T1 删，报主控。

## 4. 证据

（T13 照台账写；§4.1 的 P7b 回填由 T1 写。）

### 4.1 P7b 交来的

**P7b 的回填**（T1，spec §2.1 第 1–3 项）：见 §8 的 T1 与 §3 的 T1。`SR7b` §7“给 P7c”的各条的去处见 §2 的表末。

### 4.2 基线

（T2，spec §2.2：默认 640 / 221、`m8-pages` 48 / 8、release 三张名单；本机 Docker 与留着的两个镜像；12 行许可证、网页源码里绝对地址的普查、CDN 为空；propel 的 source map 普查（1375 个、1,821,742 字节、缺的一个、树哈希、锁文件的完整性哈希；没有 map 的 121 个与 119 个、240 个 370,095 字节）；本机内存的预览（180 秒的 `VmRSS`、`RssAnon`、`RssFile`）；余量的底；`RB` 的 `paths` 的预估；检查点 0。T13 写。）

### 4.3 声明工具

（T3、T4，spec §2.3、§2.4、R9：先钉五个样本、再把 `tools/notices-read.mjs` 拆成三份（纯搬移：`--self-check` 的输出与两份 `THIRD_PARTY_NOTICES` 逐字节相同）；四个缺口与 `web.inputs`；样本与变异拆前拆后各红在自己那一个。T13 写。）

### 4.4 工作流的守卫

（T5、T12，spec §2.5、§2.12、R10：`WF` 的样本拆出 `workflows-samples-rb.mjs`（纯搬移）；`RL` 的 G1–G3 与样本、变异；`RB` 的 `paths` 恰是 `tools/release-build-paths.mjs` 的名单（今天的 16 项，T11 加 2、T12 加 15）与四个样本、两个变异；T12 的两个作业的规则。T13 写。）

### 4.5 许可证字段与关键词

（T6，spec §2.6、R14：12 个 `license` 改 `AGPL-3.0-only`，M1-3 的关闭条件为空、锁文件与声明不变；`KW` 的 `package-license`、`web-absolute-urls` 与三条例外（`t6-urls` 照最终的范围重做的普查）；三个变异。T13 写。）

### 4.6 源码地址与帮助菜单

（T7、T8，spec §2.7、§2.8、R2、R3：`load_test.go` 先拆（纯搬移、通过数相同）；`instance.source_url` 的配置与九种不合、README 的表与“源码地址”；契约先行与四份生成物；`IN/domain/source_url.go` 的纯函数；§2.14 点名的已有测试；K13 (API)、`EA/instance.ts`；帮助菜单的“源代码”、i18n、单测三格；K13 (page) 三个引擎（Firefox 一格在 TUN 关不掉时写“未验证（环境）”）；`TP` 的 K13 进 `pairs`（18 对）；变异。T13 写。）

### 4.7 propel 的对应源码与 AGPL 的说明

（T9，spec §2.9、R7：`TPP` 的三类（还原 1375、补写 1、`dist-unmapped/` 原样 240）、`LICENSE`、`package.json`、出处与补写文件的 sha256，共 1619 个文件；第一个提交带 `TPP`、`PS` 与样本、knip 的 `ignore` 与 `entry`，`t9-knip-first` 在那个提交上过；`PS` 的 ①–⑥ 与十一种不过、一种过的样本、进 `make lint-web`；前端改动清单、README、`NOTICE`、发布说明的 AGPL 说明；七个变异。T13 写。）

### 4.8 巡检

（T10，spec §2.10、R8、R13：构建的路由清单与巡检表互相覆盖（含 `*`）；三条页面测试各 180 秒的期限、逐页两句断言与两步自检，默认套件与 `m8-pages`；本机秒数与 e2e 增量的重估；构建产物的主机普查（只进台账与本记录，不做守卫）；`C.UTF-8` 的排序看一眼与发布说明的一句；三个变异。T13 写。）

### 4.9 实测（本机与 runner 分开）

（T11、T12，spec §2.11、R4–R6：照 README 在示例 compose 上起发布镜像，旁车读 `/proc/1/status` 与 cgroup；预热、60 / 180 / 600 秒的 `VmRSS`、`RssAnon`、`RssFile`、`memory.current`；GC 一行以预热结束为零点（`A`、预热的时长、那一行与它的 `@T`）；argon2 四个并发的峰值与回落；M2 的其余五项（⑤ 每类 90 次、每个回答 200、429 为 0）与四个基准；判线 50 × 10⁶ 字节。**本机的预览与 runner 的数分两张表**，只有 runner 的算数。T13 写。）

### 4.10 上 Linux runner

（T12，spec §2.12、R11：负责人 2026-12-16 对 Q1 的回答 (B) 与接受的两个条件、对 `paths` 的回答（re-124 重要 1）与定稿的 33 项名单；`runtime` 与 `runtime-release` 的共同几步与各步的 `if`、印原件 `always()`；`deploy/release-inputs.sh` 的三处核对与 `L/t12-inputs-probe.sh` 的三个坏情形；`L/t12-paths-probe.py`；T12 之后照定稿以台账探针重算的 40 次合并回测（数写进 §6，T13 的 `t13-paths-history`）；并写明“内存的闸可能落在之后某个加表的段上，红时先找引入的那一段”。T13 写。）

### 4.11 各 Task 的 RED、GREEN 与变异

（plan 的“性质与变异”，各带改的文件与失败处；另记 `t9-knip-first` 跑时工作区里没有未提交的 `tools/` 文件、`t11-mut-gate` 下各轮的 429 数，分支 CI 2 若遇作业超时、印原件一步跑没跑（re-124 §6）。T1、T2、T13 不另加性质一级的守卫。T13 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T2 之后）、分支 CI 1（T6 之后）、mid（T10 之后，`sh L/final.sh mid` 全跑）、分支 CI 2（T12 之后）、检查点 1 与分支 CI 3（T13 的 Step 4–5）；照 `SR7b` §5 的表按作业与各自的映像记，前几行取 P7b 的最终分支 CI 49141813261（`e553db3d`）与合入后的 main CI 49145891919（`6ec0a833`，本段的基线，attempt 2）；检查运行的各作业、runner、秒数与制品数，T12 之后还有 `runtime` 的每一步秒数；哪次推送照 `rb-expected.py` 没有检查运行；快核二十三项（`L/cp1-quick.sh`）与 `L/extra-release.sh`（dist、arm64 镜像、compose 的三条、`compose-left`、演练三条、实测两条、`measure-left`）。T13 与主控写。）

## 6. 余量

（T2 的底、mid 与 T12 之后以本机的增量重算（`L/p7c-margin.py`，样本是 P7b 的四次 CI，e2e 的增量以 T10 的本机秒数重估），分支 CI 1–3 与最终分支 CI 的实测（各作业、按映像）；检查运行的 `check` 与 `runtime` 对各自的期限（`runtime` 约 25–29 分钟对 40 分钟）；`RB` 的 `paths` 的 40 次合并回测。T13 写。）

## 7. 交给 P8 与收尾

（T13 写，照 spec §5：给 P8——硬条件（compose 的三条与演练各在 Linux runner 上以发布物跑过至少一次：本段的检查运行已以分支上构建出的发布物跑过，P8 在发布候选上再核一次）、K16 是发布的硬闸与“超线时停、问负责人”、实测的数在发布候选上回填 M2 交接与发布记录、演练失败时库的快照（`SR7b` §7 的 O4）、分支上手动触发 `RB` 要负责人放行、`paths` 的维护、发布前清单；给收尾——`D` 附录 A 的 v0 之后各行、`SR7b` §7“给收尾”的几条；v0 之后——失败闸门在同一出口 IP 后的并发边界、`C.UTF-8` 下的列表次序、propel 包里没有的构建脚本、GitLab 子组的回落；spec §7 告知负责人的各项。）

## 8. 文档

- **T1**：`SR7b`（289 → 302 行）的状态行、§9 的引言与新的 §9.4（合并、main CI 的两次 attempt 与 W11 (page) 的根因与处理、main 上的检查运行、W11 的测试修复与它之后的 main CI、归档）；P7b spec（344 行不变）的状态行、§4 的 A1–A13 勾上并带出处（条文一字不改；A13 带 main CI attempt 1 与制品数的说明）；P7b plan（205 行不变）的抬头；设计 `:527`（行内改，773 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交（SHA 由 T13 写进 §1）。数都由 `t1-p7b-numbers-2` 从 `B` 与 W11 修复的原件重算（`ci-main`、`ci-main2`、`ci-mainrb`、`ci-cifin` 与 `L/ci-w11` 的 `summary.txt`、`jobs.json` 与作业日志，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读，attempt 2 的作业逐个与 attempt 1 比；`B/main-w11/`；`B/progress.md:577–584` 与 W11 修复台账的末四条；两份清单；两次合并的 git 事实与 `rb-expected.py`），制品数与同一提交上的运行 `t1-artifacts`，分支 `t1-branches`，档案 `t1-p7b-verify`（4590 个文件、4923 个成员）与 `t1-w11-verify`（1483、2353），勾之前的收据 `t1-p7b-receipts`（787 张），本地镜像 `t1-images`。检查：`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- 其余（T13：`D` 照实（`:333`、`:339-343`、`:350`、`:461`、`:528`）、五行交接的处理结果、本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与复核、终检与最终分支 CI 在本段写；合并、main CI、main 上的检查运行（完成标记，spec §2.13）与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7c 一行。）
