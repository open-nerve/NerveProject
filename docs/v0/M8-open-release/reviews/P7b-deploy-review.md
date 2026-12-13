# M8 / P7b：部署文档与演练（阶段记录）

> 状态：进行中（2026-12-13）。T1 做完 P7a 的回填：P7a 阶段记录的状态行、§9 的引言、§9.4 的 Firefox 比较引 `cp1-base-ff.log` 与末尾的最终分支 CI（49021280240，检查运行 49021280209）、§9.5 的合并（`2c85c912`）、main CI（49024631433）、main 上的检查运行（49024631417，完成标记，制品数 0）与归档；P7a spec 的状态行、§4 的 A1–A14 勾上并带出处（A14 带本机 Firefox 的环境例外），P7a plan 的抬头；设计 §14 的 P7a 一行（`D:526`）完成；建本记录的骨架（§8 的 T1）。本段**不发布任何东西**、不改产品的行为（负责人 2026-12-12，spec §1）。
>
> - **文档**：[P7b spec](../specs/P7b-deploy.md)、[P7b plan](../plans/P7b-deploy.md)，预检 [re-121](../../../reviews/re-121-M8P7b预检.md)（修正后可执行，严重 0、重要 6、次要 15、观察 10，逐条见 re-121 §6）与限定复核 [re-122](../../../reviews/re-122-M8P7b预检复核.md)（修正后可执行，严重 0、重要 2、次要 8、观察 7，逐条见 re-122 §7；没有第三轮复核）；负责人 2026-12-12 定发布的时机（不打标签、不建发布、不推镜像、不做来源证明、不改仓库设置、不请人建 Environment；设计 §12 的 P7b、P8 两行，§15 B4）、2026-12-13 答 spec §7 的 Q1（(A)：compose 的三条与演练在 P7b 只在本机跑，P8 硬性要求各在 Linux runner 上以发布物跑通至少一次，机制等 P7c）；主控的 Ruling（re-121 的 I1–I6、m1–m15 与 o1–o10，re-122 的重要 1——`--volumes-from`、重要 2——先 `chmod 600` 再 `sudo chown`、m6——P8 的硬条件覆盖三条、m7——单个程序的块加标记与 D6，与其余的次要、观察）都在 `PR`。
> - **基线与分支**：基线 main `2c85c912`（P7a 的合并，`2c85c912b5d98fcb50f022f179e911fa879752f3`，父 `12fae1b1`、`c0255588`，树与 `c0255588` 相同；main CI 49024631433 attempt 1 全绿，main 上的检查运行 49024631417 制品数 0），分支 `codex/m8-p7b`；设计的修订、spec 与 plan 的提交 `2912f69e`（起草，`2912f69e6044038054699f4fcd7a6205fc6b8a75`）、`d5b682d1`（re-121 的修正与负责人的 Q1，`d5b682d1999732e5b962a2ae2f4b646c594d2908`）、`670eb3ba`（re-122 的修正，`670eb3baf996f88b1176aa02897e72bccbbd706b`）。
> - **台账**：`.superpowers/sdd/M8-P7b-deploy/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行；演练的原件在台账的 `*-evidence/` 目录。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P7a 回填与 §8 的 T1；T2–T12 只写台账；T13 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、分支 CI 1 与 mid 在内）；检查点 1 与分支 CI 2 由主控（T13 的 Step 4–5）回填 §5、§6；整分支审查、修复轮与复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、main 上的检查运行——本段的完成标记——与归档）照前几段的做法由下一段（P7c）的 T1 回填，连同设计 §14 的 P7b 一行。
> - **缩写**：同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`WH`、`L`、`PR`、`TP` = `tools/parity.json`、`RB` = `.github/workflows/release-build.yml`、`DD` = `tools/deploy-docs.mjs`、“compose” = `deploy/compose.yaml`、“检查运行”“演练”与“compose 的三条”）；`SR7a` = P7a 阶段记录 [P7a-release-review.md](P7a-release-review.md)，`A` = P7a 的归档台账。

## 1. 方法与范围

（T13 写。）照 `D:460` 与 spec §1：README“部署”改为安装（示例 compose）→ 安装（单个程序）→ 升级 → 备份与恢复 → 配置参考 → 运维，原有的 24 条规则逐行进“运维”；配置参考的两层守卫（Go 的 `server/configs/reference_test.go`，`DD` 的 D1–D6 在 `make lint-web`）与连接参数的一格；K14 的接口版与页面版、compose 的备份与恢复（`test:release-compose`）；演练（`test:release-drill`：部署核对、K15 的备份与恢复、换了密钥）；第一份发布说明；另做 P7a 交来的 T1。13 个 Task；Task 与提交的表、全 SHA 与各目录的合计由 T13 写。

## 2. 设计条目 → Task

spec §1 的表：`D:460` 的条目与七行交接 → 本段的做法、节与 Task、提交、验证（T13 写）。交来的（spec §1、§5）：P7a 的 §9.4 末与 §9.5、`D:526`、P7a spec §4 的勾（T1）；`SR7a` §7 给 P7b 的各条（K14 的两版、`docs/release-notes/v0.1.0.md`、README 的安装与升级、前指的几句、T9 本机核实的）；七行交接（M2-3、M4-03、M5-M8-01–03、M5-06a、M7-M8-01.1）与 M4 M8-02 的“继续（P7b）”。表末写“段间交来、本段的去处”（spec §2.15）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T13 写），起草与预检的处置照 re-121 §6、re-122 §7 与 `PR` 里主控的 Ruling（负责人对 Q1 的回答与 P8 的硬条件，re-122 的三处主控裁定）。T1 先记：

- **T1**（P7a 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p7a-numbers.py`，照 `A/t1-p6-numbers.py` 改写），与 spec §2.1 起草核过的逐个相同，没有不符；档案 `t1-p7a-verify`（4222 个文件，清单的 sha256 同 spec）。spec §2.1 说 `A/progress.md` 末尾是“四条与 SR 回填收一条”，实为六行（“最终分支 CI（主控）”分推送之前与收两行），数相同。
  - 勾 P7a spec §4 之前，另以新台账脚本 `L/t1-p7a-receipts.py` 重读 `SR7a` 为 A1–A14 各项引的 278 张收据，exit 都与 `SR7a` 说的相同（`t1-p7a-receipts`）：检查与 GREEN 是 0，RED 与变异非 0、输入不变；`SR7a` 写明的例外照它——`t7-mut-sums` 存活、`t1-r3-before` 是 R3 之前的 18 处都过、`t6-diff-t6` 是比较的差（末一条 `diff` 两种架构只差第一行即 exit 1）、`cp1-m8-pages`、`cp1-ff-repro`、`fin-m8-pages` 是本机 Firefox（`SR7a` §9.4）。A14 的“检查点 1、终检全绿”照主控 2026-12-13 的 Ruling（`A/progress.md:659`）带本机 Firefox 的例外、引 `SR7a` §9.4。
  - 引文按所在文件自己的缩写写：`SR7a` 与 P7a spec 里 P7a 的台账是 `L`、台账的行是 `PR:<n>`、P7a 的记录在 spec 里是 `SR`，所以写 `PR:659`、`L/cp1-base-ff.log`，本段的脚本写“P7b 台账的 `t1-p7a-numbers`”。`SR7a` §9.5 的合并照台账写 `git merge --no-ff c0255588`（占位写的是 `codex/m8-p7a`，同一个提交）。
  - `SR7a` §9 的引言去掉“留着〔回填〕”的半句，“§5、§6 的〔主控回填〕”改写为“留给主控的几格”；`SR7a` §3 的 T1 引 `SR6` 那一处“〔主控回填〕”是 P6 的历史，不动。

## 4. 证据

（T13 照台账写；§4.1 的 P7a 回填由 T1 写。）

### 4.1 P7a 交来的

**P7a 的回填**（T1，spec §2.1 第 1–3 项）：见 §8 的 T1 与 §3 的 T1。

### 4.2 基线

（T2，spec §2.2：默认套件 640 / 221、`m5-slow` 与 `m8-pages` 的名单、本机 Docker 与留着的两个镜像、两种 locale 的行为探针、余量的底、`rb-expected` 的预估、README 的底；检查点 0。T13 写。）

### 4.3 配置参考的守卫

（T3，spec §2.3、R3、R9：结构体 = `config.yaml` = 启动日志（103 个键，秘密与路径记 `_set`）、连接参数的一格（库与角色级的设置盖不住，以 `pg_settings.source` 对照）。T13 写。）

### 4.4 README

（T4、T5、T9、T10、T12，spec §2.4、§2.5、R2：六个小节、原有 24 条逐行进“运维”（`L/readme-moved.py`）、安装与配置参考、升级与运维的四条、标记与 `DD` 的 D1–D3、长度。T13 写。）

### 4.5 compose 的三条

（T6、T7、T10，spec §2.6、§2.7、§2.10、R4、R13、R14：K14 的接口版与页面版共用 `expectInstalled`，compose 的备份与恢复照 README 逐字跑，`DD` 的 D5、D6；各步的秒数与项目名、本机密钥的偏离。T13 写。）

### 4.6 演练与部署核对

（T8，spec §2.8：compose 的 Postgres、两个角色、M2-3 与 M4-03 的核对、原件的文件名、`m5-slow` 只取 F1。T13 写。）

### 4.7 K15

（T9、T11，spec §2.9、§2.11、R7、R8：十步与各步的秒数、时刻取库的钟、恢复出的 `river_leader` 与 `river_job`（re-122 o1、o2）、换了密钥；原件。T13 写。）

### 4.8 发布说明

（T12，spec §2.12：七节与来源、没有相对链接、第 6 节的 `unrun`、D4。T13 写。）

### 4.9 各 Task 的 RED、GREEN 与变异

（plan 的“性质与变异”，各带改的文件与失败处；T1、T2、T5、T13 不另加性质一级的守卫。T13 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T2 之后）、分支 CI 1（T5 之后，`ci.yml` 的七个作业与检查运行——T4 改了 `Makefile`）、mid（T7 之后）、检查点 1 与分支 CI 2（T13 的 Step 4–5）；照 `SR7a` §5 的表按作业与各自的映像记，前几行取 P7a 的最终分支 CI 49021280240 与合入后的 main CI 49024631433（`c0255588` 与本段的基线 `2c85c912` 同树）；检查运行的各作业、runner、秒数与制品数，哪次推送照 `rb-expected.py` 没有检查运行；快核十九项（`L/cp1-quick.sh`）与 `L/extra-release.sh`（dist、arm64 镜像、compose 的三条、`compose-left`、演练三条）。T13 与主控写。）

## 6. 余量

（T2 的底、mid 与 T11 之后以本机的增量重算（`L/p7b-margin.py`，样本是 P7a 的五次 CI），分支 CI 1、2 与最终分支 CI 的实测（各作业、按映像）；检查运行的 `check` 对自己的期限。T13 写。）

## 7. 交给 P7c、P8 与收尾

（T13 写，照 spec §5：给 P7c——K14 与演练上 Linux runner 的机制（届时问负责人）、本段没有执行过的 Linux 分支；给 P8——compose 的三条与演练各在 Linux runner 上以发布物跑通至少一次与原件、README 的 Compose 2.x 一句、M4-03 的升级一项转 v0.1.1 的发布清单；给收尾——`config.yaml:93` 的旧注释、版本与发布说明的绑定；spec §7 告知负责人的各项。）

## 8. 文档

- **T1**：`SR7a`（389 行不变）的状态行、§9 的引言、§9.4 的 Firefox 比较引 `L/cp1-base-ff.log` 与末尾的最终分支 CI、§9.5 的合并、main CI、main 上的检查运行与归档；P7a spec（316 行不变）的状态行、§4 的 A1–A14 勾上并带出处（条文一字不改；A14 带本机 Firefox 的环境例外，引 `SR7a` §9.4）；P7a plan（218 行不变）的抬头；设计 `:526`（行内改，773 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交（SHA 由 T13 写进 §1）。数都由 `t1-p7a-numbers` 从 `A` 的原件重算（`ci-cifin`、`ci-cifin-rb`、`ci-main`、`ci-main-rb` 的 `summary.txt`、`jobs.json` 与作业日志，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读；四个 wait 日志的制品数与同一提交上的运行；`progress.md:659-664`；`cp1-base-ff.log`、`fin-base-ff.log`；清单；合并的 git 事实与 `rb-expected.py`），档案 `t1-p7a-verify`（4222 个文件、4434 个成员），勾之前的收据 `t1-p7a-receipts`（278 张），本地镜像 `t1-images`。检查：`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- 其余（T13：`D` 照实、七行交接与 M4 M8-02 的继续的处理结果，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与复核、终检与最终分支 CI 在本段写；合并、main CI、main 上的检查运行（完成标记，spec §2.13）与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7b 一行。）
