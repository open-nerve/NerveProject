# M8 / P7a：版本、构建与发布工作流（阶段记录）

> 状态：进行中（2026-12-12）。T1 做完 P6 的回填：P6 阶段记录的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行（分支 CI 2 48915777145、最终分支 CI 48927982588、合入后的 main CI 48931050239）与其后一条、§6 的三次实测、§9 的引言、§9.2 里限定复核的 R2、R4、N3、新写的 §9.3 限定复核、§9.4 终检与最终分支 CI、§9.5 合并、main CI 与归档；P6 spec 的状态行、§4 的 A1–A9 勾上并带出处、限定复核 N1 的三处行号，P6 plan 的抬头；设计 §14 的 P6 一行（`D:525`）完成；phase 改 `M8/P7`；建本记录的骨架（§8 的 T1）；限定复核的 R1、R3、N2 在 T1 的第二个提交（工具与 `knip.jsonc`）。本段**不发布任何东西**（负责人 2026-12-12，spec §1）。
>
> - **文档**：[P7a spec](../specs/P7a-release.md)、[P7a plan](../plans/P7a-release.md)，预检 [re-119](../../../reviews/re-119-M8P7a预检.md)（修正后可执行，严重 0、重要 5、次要 20、观察 12，逐条见 re-119 §6）与预检复核 [re-120](../../../reviews/re-120-M8P7a预检复核.md)（修正后可执行，严重 0、重要 2、次要 11、观察 9，逐条见 re-120 §6）；负责人 2026-12-12 定 spec §7 的两问（Q1 取 (A′)、Q2 取 `ghcr.io/open-nerve/nerve` 每版三个标签，设计 §15 K）与发布的时机（不建、不请人建 Environment，不打标签、不建发布、不推镜像、不做来源证明、不改仓库设置；设计 §12 的 P7a 一行、§15 B4）；主控的 Ruling（re-119 的 I1–I5、m17 (b)、m10，re-120 的重要 1 (b)、重要 2、m3、m5、m6、m9 与 o3）都在 `PR`。
> - **基线与分支**：基线 main `12fae1b1`（P6 的合并，`12fae1b164ea1166ac4f295324b9e5c40ab109f3`，父 `8439bdcf`、`f69677e9`，树与 `f69677e9` 相同；main CI 48931050239 attempt 1 全绿），分支 `codex/m8-p7a`；设计的修订、spec 与 plan 的提交 `1857cf90`（起草，`1857cf902578bafca20da14f07b8584d13986c94`）、`d0d8d565`（re-119 的修正与负责人的两问，`d0d8d565adf307f65971c3b3f51bf6c1a8838c14`）、`b4139755`（re-120 的修正，`b41397557a80ff670fb16dd951d389ace4be64fe`）。
> - **台账**：`.superpowers/sdd/M8-P7a-release/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P6 回填与 §8 的 T1；T2–T13 只写台账；T14 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid、分支 CI 1 与 T13 之后的推送在内）；检查点 1 与分支 CI 2 由主控（T14 的 Step 4–5）回填 §5、§6；整分支审查、修复轮与复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、main 上的检查运行——本段的完成标记——与归档）照前几段的做法由下一段的 T1 回填。
> - **缩写**：同 spec（`D`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`TP` = `tools/parity.json`、`TN` = `tools/notices.json`、`RB` = `.github/workflows/release-build.yml`、`RL` = `.github/workflows/release.yml`、“检查运行”与“发布的全路”；`SR6` = P6 阶段记录 [P6-parity-review.md](P6-parity-review.md)，`A` = P6 的归档台账）。

## 1. 方法与范围

（T14 写。）照 `D:459` 与 spec §1：版本只有一个来源、提交注入、静态 `-trimpath` 构建（P6-1、P6-2）；帮助菜单读 `/instance` 的版本与提交、12 个 `package.json` 的版本 `0.0.0`（B5-2）；`nerve healthcheck`；`THIRD_PARTY_NOTICES` 与 `NOTICE`；两种架构的 `tar.gz` 与 `SHA256SUMS`；distroless 镜像；示例 compose；冒烟脚本；Actions 按 SHA 固定与工作流的六条关键词守卫（M0 K1）；`RB`（检查运行不上传）与 `RL`（闸在构建之前，本段不运行）；另做 P6 交来的 T1。14 个 Task；Task 与提交的表、全 SHA 与各目录的合计由 T14 写。

## 2. 设计条目 → Task

spec §1 的表：`D:459` 的条目与交来的 → 本段的做法、节与 Task、提交、验证（T14 写）。交来的（spec §5）：P6 的 §9.3–9.5、§5、§6 与状态、P6 spec 的 A1–A9 与限定复核的 R1–R4、N1–N3（T1）；P3b 记录 `:282` 的 RapiDoc 捆的 12 个包（T6）；P1b 记录 `:521` 的 lint 档案缓存（README“维护”，T11）；P6 记录 `:244`、`:245`（交 P7b 与 v0 之后）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T14 写），起草与预检的处置照 re-119 §6、re-120 §6 与 `PR` 里主控的 Ruling（负责人的 Q1、Q2 与发布的时机，主控对 re-119 I1–I5、re-120 重要 1–2 与次要的裁定）。T1 先记：

- **T1**（P6 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p6-numbers.py`，照 `A/t1-p5-numbers.py` 改写），与 spec §2.1 的起草核对逐个相同；限定复核的范围 +988 −471 是默认的 diff（`--minimal` 是 +986 −469），照复核的原文写。
  - spec §2.1 第 1 项没有点名 `SR6` §5 的检查点 1 一行——那一行仍是 T12 留给主控的“〔主控回填〕”，作业表也没有分支 CI 2 之后的三次；`SR6` 写成“已完成”就不能留空位，照 P6 的 T1 给 P5 的回填（`SR5` §5、§6）一并补：检查点 1 一行、作业表末三行与其后一条（出处、核、占期限）、§6 余量表的三行实测，数也由 `t1-p6-numbers` 读出（`cp1-*` 30 张、`ci-ci2`）。
  - 引文按所在文件自己的缩写写：`SR6` 里 P6 的台账是 `L`、台账的行是 `PR:<n>`（`A` 在那里是 P5 的归档），所以写 `PR:428`、`L/ci-fin/`，P7a 台账的脚本写“P7a 台账的 `t1-p6-numbers`”。
  - R4 引的 `parity-read.mjs:227`、`:286` 与 `parity.mjs:128` 是 `f69677e9` 的行号（`SR6` 照写明）；T1 的 R1 之后 `parity-read.mjs` 的行会移。

## 4. 证据

（T14 照台账写；§4.1 的 P6 回填由 T1 写。）

### 4.1 P6 交来的

**P6 的回填**（T1，spec §2.1 第 1–3、7、8 项与 R2、R4、N1、N3）：见 §8 的 T1 与 §3 的 T1。

**限定复核的 R1、R3、N2**（T1，spec §2.1 第 4–6 项：`tools/parity-read.mjs` 的“有标题的声明”改为首个参数恰是一个字面量、其后还有参数，`.fail(` 同 `.skip(`、`.fixme(`，五段样本与两段反例、`t1-red-r1`、`t1-mut-r1-first-token`；`JUDGED` 补样本、`L/t1-r3-probe.mjs` 证 18 处关掉各红；`knip.jsonc:9` 的注释）。T14 写。

### 4.2 基线

（T2，spec §2.2：默认套件 639 / 220、冷缓存的构建、Go 与网页的第三方普查（含嵌套与捆绑的许可证文件）、摘要与 Actions 的提交（`L/t2-pins.txt`）、余量的底；检查点 0。T14 写。）

### 4.3 版本与构建

（T3，spec §2.3：唯一的默认、解析时的 `$` 一道、`check-version` 与带哨兵的坏值表、`buildinfo` 的 RED/GREEN、`-trimpath` 与 `CGO_ENABLED=0`、契约两句、K13 (API)；GNU Make 4.x 没有跑坏值（re-120 o1）。T14 写。）

### 4.4 帮助菜单

（T4，spec §2.4：三种文字 × 两种语言、12 个 `package.json`、关键词 `web-package-json-import`。T14 写。）

### 4.5 健康检查

（T5，spec §2.5、R8：`bootstrap.Healthcheck` 与 `nerve healthcheck`、archtest 一行。T14 写。）

### 4.6 第三方声明

（T6，spec §2.6、R5：`tools/notices.mjs` 与 `TN`、两份 `THIRD_PARTY_NOTICES`、自检的样本与变异。T14 写。）

### 4.7 发布物与镜像

（T7、T8，spec §2.7–§2.9：`NOTICE`、`make dist` 的包与 `SHA256SUMS`、distroless 镜像。T14 写。）

### 4.8 compose 与冒烟

（T9、T10，spec §2.10–§2.11、R9：`deploy/compose.yaml`、`deploy/smoke.sh` 与它的变异。T14 写。）

### 4.9 工作流、固定与守卫

（T11–T13，spec §2.12、§2.13、§2.15：Actions 按 SHA、六条工作流的关键词、`RB`、`RL` 与闸、`L/rl-triggers.rb`；检查运行的证据（制品数 0）。T14 写。）

### 4.10 各 Task 的 RED、GREEN 与变异

（plan 的“性质与变异”，各带改的文件与失败处；T2、T7、T8、T9、T12、T14 不另加性质一级的守卫。T14 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T2 之后）、mid（T10 之后）、分支 CI 1（T12 之后，`ci.yml` 的七个作业与第一次检查运行）、T13 之后的推送（照 `L/rb-expected.py`）、检查点 1 与分支 CI 2；照 `SR6` §5 的表按作业与各自的映像记，前几行取 `SR6` §5 的 P6 分支 CI 2、最终分支 CI 48927982588 与合入后的 main CI 48931050239（`f69677e9` 与本段的基线 `12fae1b1` 同树）；检查运行的各作业、runner、架构、秒数与制品数，哪次推送照 `rb-expected.py` 没有检查运行；快核十六项（`L/cp1-quick.sh`）与 `L/extra-release.sh`。T14 与主控写。）

## 6. 余量

（T2 的底、mid 与 T13 之后当场以 `L/p7a-margin.py` 重算，分支 CI 1、2 与最终分支 CI 的实测（各作业、按映像）；e2e 的 Build 一步的实测对 R6 的估计（P6 的 32–49 秒）；`RB`、`RL` 各作业对自己的期限。T14 写。）

## 7. 交给 P7b、P7c、P8 与收尾

（T14 写，照 spec §5：K14 的两版、`docs/release-notes/v0.1.0.md`、README 的安装与升级（P7b）；内存实测接进发布工作流、K13 (page)、`source_url`、`license` 字段与 propel 的源码（P7c）；交负责人的清单（Environment 的审批人与能部署的分支与标签、`v*` 标签的规则集、Prevent self-review、制品保留不低于 35 天）与 `RL` 的预演（P8）；GHCR 的包设公开（收尾）；v0 之后的两件；spec §7 告知负责人的各项。）

## 8. 文档

- **T1**：`SR6`（342 → 373 行）的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行及其后一条、§6 余量表的三行实测与其后的一句、§9 的引言、§9.2 的 R2（M7 的列表与偏离 ④）、R4（“只记、不修”加一条）、N3（M3 的记录）与“门禁之外的文档”的提交、新写的 §9.3–9.5；P6 spec（304 行不变）的状态行、N1 的三处行号（`:141`、`:147`、`:199`）、§4 的 A1–A9 勾上并带出处（条文一字不改）；P6 plan（236 行不变）的抬头；设计 `:525`（行内改，773 行不变，`t1-design-lines`）；`tools/keywords.json` 的 phase `M8/P6` → `M8/P7`；本记录的骨架——这些在 T1 的第一个提交（SHA 由 T14 写进 §1）。数都由 `t1-p6-numbers` 从 `A` 的原件重算（30 张 `cp1-*`、30 张 `fin-*` 与 12 张 `finb-*` 收据及 `cp1-*.out`、`fin-*.out`，`cp1`、`fin` 三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`cp1-*`、`fin-*` 的 e2e 日志，`ci-ci2`、`ci-fin`、`ci-main` 的 `jobs.json` 与作业日志，限定复核的结论与七条，`progress.md:428-433`，清单，合并的 git 事实），档案 `t1-p6-verify`（2684 个文件、2724 个成员）。检查：`t1-keywords`、`t1-parity`、`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- 其余（T14：`D` 照实、`TP` 的 K14 `why`、交接的处理结果、`docs/v0/frontend-changes.md` 一行，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与复核、终检与最终分支 CI 在本段写；合并、main CI、main 上的检查运行（完成标记，spec §2.12）与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7a 一行。）
