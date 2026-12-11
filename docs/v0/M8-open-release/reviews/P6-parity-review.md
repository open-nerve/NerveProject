# M8 / P6：完整的对等验收（阶段记录）

> 状态：进行中（2026-12-12）。T1 做完 P5 的回填：P5 阶段记录的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行（分支 CI 2 48652026858、最终分支 CI 48667860607、合入后的 main CI 48673620241）与它们的出处、核、占期限与判别、§6 的三次实测、§9 的引言、新写的 §9.3 限定复核、§9.4 终检与最终分支 CI、§9.5 合并、main CI 与归档；P5 spec 的状态行、§2.4 第 3 项之后的一行（限定复核 N1）、§4 的 A1–A15 勾上并带出处，P5 plan 的抬头与 `:131` 之后的一行（N1）；设计 §14 的 P5 一行（`D:524`）完成；phase 改 `M8/P6`；建本记录的骨架（§8 的 T1）。
>
> - **文档**：[P6 spec](../specs/P6-parity.md)、[P6 plan](../plans/P6-parity.md)，预检 [re-117](../../../reviews/re-117-M8P6预检.md)（修正后可执行，严重 0、重要 8、次要 17、观察 10，逐条见 re-117 §6）与限定复核 [re-118](../../../reviews/re-118-M8P6预检复核.md)（修正后可执行，严重 0、重要 1、次要 10、观察 5，不需负责人，逐条见 re-118 §6）；负责人 2026-12-12 定 spec §7 的两问（Q1、Q2 都取推荐，设计 §15 J）；主控的 Ruling（K14、K16 的 `until`、`F18 (API)`、F4 经 F9、K12 归纯界面、G18 的改写、投递读作“任务”、re-118 的规则 3 两句）都在 `PR`。
> - **基线与分支**：基线 main `8439bdcf`（P5 的合并，`8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`，父 `8308569d`、`f8ccba41`，树与 `f8ccba41` 相同；main CI 48673620241 attempt 1 全绿），分支 `codex/m8-p6`；设计的修订、spec 与 plan 的提交 `bca4577c`（起草，`bca4577ca4666eca89a6a6b2d1eff769fa32096c`）、`f6225391`（re-117 的修正与负责人的两问，`f6225391da86731f4d0ed77842782da324a32e4f`）、`d7a0de7a`（re-118 的修正，`d7a0de7a7a79eb5a6937558d8c96598f94bdc14d`）。
> - **台账**：`.superpowers/sdd/M8-P6-parity/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P5 回填与 §8 的 T1；T2–T11 只写台账；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控（T12 的 Step 4–5）回填 §5、§6；整分支审查、修复轮与限定复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）照前几段的做法由下一段的 T1 回填（同 P5 由本段的 T1 补记）。
> - **缩写**：同 spec（`D`、`V`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`TP` = `tools/parity.json`；`SR5` = P5 阶段记录 [P5-correctness-review.md](P5-correctness-review.md)，`A` = P5 的归档台账）。

## 1. 方法与范围

（T12 写。）照 `D:458`、`:470` 与 spec §1：把 K17（`D:48`）做全——分母（M2–M8 设计“## 2. 用户故事”一节的表，138 个编号）的每个编号要么有页面与接口两版、调 `pairs` 点名的同一个断言函数，要么在 `TP` 里写明理由（命令行、任务、纯界面，与负责人 2026-12-12 定的两个闭名单类：收尾与发布、横切的规则）；`tools/parity.mjs` 守住，放进 `make lint-web`；另做 P5 交来的 T1（回填、限定复核的 N1、phase）与 T2（N2 与 `reactivate-member --slug`）。12 个 Task；Task 与提交的表、全 SHA 与各目录的合计由 T12 写。

## 2. 设计条目 → Task

spec §1 的表：`D:458`、`:470` 的条目与交来的 → 本段的做法、节与 Task、提交、验证（T12 写）。交来的（spec §5）：P5 的 §9.3–9.5、§5、§6 与状态、P5 spec 的 A1–A15 与限定复核的 N1（T1）；N2 与观察 ③（T2）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T12 写），起草与预检的处置照 re-117 §6、re-118 §6 与 `PR` 里主控的 Ruling（负责人的 Q1、Q2，主控的局部裁定，re-118 重要 1 的两句）。T1 先记：

- **T1**（P5 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p5-numbers.py`，照 `A/t1-p4-numbers.py` 改写；`summary.txt` 另以 `L/ci-summary.py` 重算，`t1-ci-summary-ci2`、`-fin`、`-main` 逐字相同），与 spec §2.1 的起草核对逐个相同。唯一不符是第 1 项照 `A/progress.md:496` 写的“`extra-pages.sh cp1` 十二个配置”：原件 `A/cp1-extra.out` 与 `cp1-x-*` 的收据是五组 × 两次 = 十次，都 exit 0（P5 的 `extra-pages.sh` 五行；P4 的六行才是十二次）——`SR5` §5 照原件写。
  - 引文按所在文件自己的缩写写：`SR5` 里 P5 的台账是 `L`、台账的行是 `PR:<n>`（`A` 在那里是 P4 的归档），所以写 `PR:528`、`L/ci-ci2/`，不照抄 spec 的 `A/progress.md:528`，P6 台账的脚本写“P6 台账的 `t1-p5-numbers`”；N1 的两行在 P5 spec 与 plan 里引 `SR` §9.2（那里 `SR` 即 P5 的阶段记录），并写“修复轮的 M1、M2 之后”——`writesOnIssues` 是 M1 删的。
  - `SR5` 里本段新写的几处用“限定复核”（P5 台账与本 spec 的叫法）；`SR5` 已有的“限定复审”指 P4 的那一次，不改。
  - P5 spec §4 的出处照实写几处与条文不同的：A4 的“20 个写的锁序表”在 `SR5` §4.3 按 `waits`/`mode` 分组写，逐行的 20 行表在 P5 台账的 `t3-lock-census.md`；A13 条文写“四个变异”，台账里是六个计划内、一个另加与一个台账之外的探针；A14 的 (b) `leave` T14 没有试，主控留在单测一级。条文一字不改。
  - `SR5` §5 的作业表之后另加“分支 CI 2、最终分支 CI 与合入后的 main CI”一条（出处、映像、核、三次的占期限与判别，同 P5 的 T1 在 `SR4` §5 的做法），在第 1 项的范围之内；其中照实写：最终分支 CI 的 e2e (2) 1236 秒（58.9%）比 `t14-margin` 以最慢为底的估 1215 秒多 21 秒，仍在八成之下，同树的 main 958 秒。

## 4. 证据

（T12 照台账写；§4.1 的 P5 回填由 T1 写。）

### 4.1 P5 交来的

**P5 的回填**（T1，spec §2.1）：见 §8 的 T1 与 §3 的 T1。

**限定复核的 N2 与观察 ③**（T2，spec §2.2、R10：`_, own := ownLockOrder[tag]` 两处，`t2-mut-empty-catalog` 与对照 `-old` 证差；`reactivate-member` 不像 slug 的参数在锁工作区之前答 `ErrSlugNotFound`、不查，账户仍先找，RED `t2-red-app`、`t2-red-pg`，变异 `t2-mut-slug-passes`、`-refuses-all`）。T12 写。

### 4.2 基线与普查

（T3，spec §2.3、§2.4：默认套件 628 / 210、各配置的 `--list`（`L/t3-configs-list.txt`）、新格的路、`t3-lint-web`、`t3-e2e-json`、余量的底（`t3-margin-dry`）；普查 `t3-census` 对 `draft-census`（分母 138：两版 92、只有接口版 12、只有页面版 9、只有不带标签的标题 7、没有标题 18；表外 17），与 T12 时工具的输出；检查点 0。T12 写。）

### 4.3 检查的工具

（T4，spec §2.5、R2–R4、R7：`tools/parity-read.mjs`（读设计、标题与导入，规则 1–3 与样本）与 `tools/parity.mjs`（登记、规则 4–7、输出）、`TP`（五个类，`closeout`、`crosscut` 两个闭名单两边都核，`until` 照 `tools/phase.mjs` 的 `comparePhase`）、`tools/phase.mjs`、`Makefile` 与 `knip.jsonc` 各一行；自检的样本（含规则 3 的四个反例与导入的五种读法）与每条规则的变异、各自的输出行；成功时的汇总与“P6 之前已成对的 92 个不核”。T12 写。）

### 4.4 改标签的对

（T5，spec §2.6、R5、R11：W9（页面一格移进 `w9-deactivation-page.spec.ts`）、G17（G5、G12 的两版，walt 一句）、H18（W3 的两版，只核工作区删除的盖章）、F4（F9 的 `[local]` 与 `[s3]`，`F4 (browser)` 不动）；各配置的 `--list` 对 `t3`（`t5-configs-list`）；台账里每个改标签的测试核那一格的句子；工具一级的变异。T12 写。）

### 4.5 文件的对

（T6–T9，spec §2.7、§2.8：F1、F3 的页面版，F2 的两版，F13、F14 的页面版，`F18 (API)`（`m5-demo`，本机）；`EA/storage.ts` 的五个函数与 `pairs` 点名的函数；F13 的访客上传被拒一格；`m5-content`、`m5-demo` 的 `testMatch`；每个新故事在默认配置与页面配置三个引擎的秒数；性质一级与工具一级的变异；F3 的性质变异红的是 409、“不能替换已发布的字节”由 Go 核。T12 写。）

### 4.6 规划的对

（T10，spec §2.9：G14、G18 的页面版（G18 照 M6 的选择：迭代关着时迭代页写 “Cycles is not enabled for this project.”、不列工作项）；`m6-pages` 照文件名选到；变异。T12 写。）

### 4.7 Webhook 的对

（T11，spec §2.10、R11：`EA/webhook.ts`、`k1-webhooks.spec.ts`（`K1 (API)`、`K6 (API)`、`K9 (API)`）、K12 的页面三格标上 K1/K9、K6、K7；K6 (API) 的接管保留原因、K7 的“只给所有者”一格；K1 一行的访客 403 由 Go 的 `BS/permission_matrix_webhook_test.go` 核；默认套件的数（`L/t11-default-total.txt`）与当场重算的余量；变异。T12 写。）

### 4.8 各 Task 的 RED、GREEN 与变异

T2 的 RED、GREEN 与变异，T4 的样本与变异，T5–T11 的工具一级与性质一级的变异（plan 的“性质与变异”，各带改的文件与失败处；产品变异的锚各 `grep -c` 为 1、`restored=yes` 之后 `make build`）；T1、T3、T12 不加守卫。（T12 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T3 之后）、mid（T8 之后）、分支 CI 1（T11 之后）、检查点 1 与分支 CI 2；照 `SR5` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前几行取 `SR5` §5 的 P5 分支 CI 2、最终分支 CI 48667860607 与合入后的 main CI 48673620241（`f8ccba41` 与本段的基线 `8439bdcf` 同树）作本段的比较；以 `SR4` §5 的判别法分 runner 与代码；快核十二项（`L/cp1-quick.sh`）与 `L/extra-pages.sh`。T12 与主控写。）

## 6. 新测试的落路与余量

（T3 的底、mid 与 T11 之后当场以 `L/p6-margin.py` 重算，分支 CI 1、2 与最终分支 CI 的实测（各作业、按映像）；T2 的两行落 bootstrap 第 1 路（`TestWorkspacesReactivateMemberErrors`，`L/shard-of.py`）、`workspace/app` 在第 0 路；`make lint-web` 加工具之后的秒数（对 `t3-lint-web`）；e2e 两片（新的 11 条故事落在哪一片）；`F18 (API)` 本机、不进 CI。e2e 维持 C4（负责人 2026-12-10）。T12 写。）

## 7. 交给 P7–P8 与收尾

（T12 写，照 spec §5：K13–K16 的 `until: "M8/P8"` 交 P7a、P7b、P7c，到期是 P8 的第一个提交；给 P8 的 K17 证据与发布前清单一行；HTTP 的 `{slug}` 路径参数原样交到查询（`/workspaces/%FF`）交 P7 或 v0 之后；v0 之后：已成对的 92 个的“同一组断言”；spec §7 告知负责人的各项（分母与表外、`reactivate-member --slug`、余量、投递读作“任务”、K12 归纯界面）与有条件才要负责人的情形。）

## 8. 文档

- **T1**：`SR5`（326 → 353 行）的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行及其后一条、§6 余量表的三行实测、§9 的引言、新写的 §9.3–9.5；P5 spec（461 → 462 行）的状态行、§2.4 第 3 项之后一行（N1）、§4 的 A1–A15 勾上并带出处（条文一字不改）；P5 plan（273 → 274 行）的抬头与 `:131` 之后一行（N1）；设计 `:524`（行内改，772 行不变，`t1-design-lines`）；`tools/keywords.json` 的 phase `M8/P5` → `M8/P6`；本记录的骨架——这些在 T1 的提交（SHA 由 T12 写进 §1）。数都由 `t1-p5-numbers` 从 `A` 的原件重算（31 张 `cp1-*`、10 张 `cp1b-*` 与 23 张 `fin-*` 收据及 `cp1-*.out`、`fin-*.out`，`cp1`、`fin` 三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`cp1-*`、`fin-*` 的 e2e 日志，`ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt`、`jobs.json` 与作业日志，限定复核的结论、N1、N2 与三条观察，`progress.md:496-532`，清单，合并的 git 事实），`summary.txt` 以 `t1-ci-summary-ci2`、`-fin`、`-main` 重算逐字相同，档案 `t1-p5-verify`（2889 个文件、2932 个成员）。检查：`t1-keywords`、`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- 其余（T12：`D:23` 的“对等”一条、`:458`、`:470`、`:525` 与实施不符的别处，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`，负责人 2026-12-09）、修复轮与限定复核、终检与最终分支 CI 在本段写；合并、main CI 与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P6 一行。）
