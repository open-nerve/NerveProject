# M8 / P7b：部署文档与演练

> 状态：起草（2026-12-13），经预检 [re-121](../../../reviews/re-121-M8P7b预检.md) 修订（重要 I1–I6、次要 m1–m15 全部照收，观察 o1–o10 照收；负责人对 Q1 的回答已并入），再经限定复核 [re-122](../../../reviews/re-122-M8P7b预检复核.md) 修订（重要 2、次要 m1–m8、观察 o1–o7 照收，主控 §7 的三处裁定已并入；没有第三轮复核）。基线 main `2c85c912`（`2c85c912b5d98fcb50f022f179e911fa879752f3`，P7a 的合并，父 `12fae1b1`、`c0255588`），main CI 49024631433 attempt 1 七个作业全绿（server 679 / 714 / 620 秒，bootstrap 312.015 / 655.753 / 567.211；web 453 / 429；e2e 988 / 1374，都在映像 20261129.29.1），main 上的检查运行 49024631417 success、制品数 0（P7a 的完成标记）。设计见 [M8 设计](../M8-design.md) §2 的 K14（`:45`，“照 README 从空库经示例 compose 起到登录、建工作区”一句）与 K15（`:46`）、§3.3 的总开关（`:125`）与已知限制（`:132`）、§3.4（`:139-141`）、§8.2 的示例部署（`:313-315`）、§8.3（`:317-323`）、§8.4（`:325-329`）、§8.7 的发布说明（`:355`）、§9 的余量（`:362-378`）、§10（`:388`、`:390`）、§11.1（`:410-415`）、§12 的 P7b、P7c、P8 三行（`:460-462`）、§13 的部署一格（`:499`）、§14（`:526-527`）、§15 B、F、K。交来的：七行交接（附录 A `:654` M2-3、`:689` M4-03、`:698` M5-01–03、`:701` M5-06a、`:736` M7-M8-01.1；原文在 [M2](../handoffs/M2-closeout.md) §3、[M4](../handoffs/M4-closeout.md) M8-03、[M5](../handoffs/M5-closeout.md) M5-M8-01–03 与 -06、[M7](../handoffs/M7-closeout.md) M7-M8-01），M4 M8-02 的“继续（P7b）”一句（`handoffs/M4-closeout.md:68`），P7a 交来的 T1 与“给 P7b”的各条（[P7a 记录](../reviews/P7a-release-review.md) §7、§9.4–9.5，`A/progress.md` 末尾）。**负责人的安排**约束本段（§1 末段）。设计的内联修订见 §3 R1（`D` 773 行不变）。起草与两次修订的核对记在台账 `PR`，收据以 `draft-`、`draft2-`、`draft3-` 开头。

缩写：`D` = M8 设计；`E` = `e2e`；`ES` = `e2e/stories`；`ED` = `e2e/drills`；`EF` = `e2e/fixtures`；`EA` = `e2e/fixtures/assert`；`SV` = `server/internal`；`WH` = `SV/modules/webhook`；`L` = 本段台账 `.superpowers/sdd/M8-P7b-deploy/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P7b-deploy-review.md`（T1 建）；`SR7a` = P7a 阶段记录；`A` = P7a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7a-integration-20261213/payload/worktree/.superpowers/sdd/M8-P7a-release/`；`TP` = `tools/parity.json`；`RB` = `.github/workflows/release-build.yml`；`DD` = 本段新建的 `tools/deploy-docs.mjs`；“compose” = `deploy/compose.yaml`；“检查运行”= `RB` 以推送触发的一次运行（同 P7a）；“演练”= `test:release-drill` 的三条（§2.8、§2.9、§2.11）；“compose 的三条”= `test:release-compose` 的 K14 两版与 compose 的备份与恢复（§2.6、§2.7、§2.10）。

## 1. 目标与边界

P7b 是 M8 的第十三个实现段（`D:460`）。它把部署写成照着做得通的步骤，并以真程序、真容器验证：README“部署”一节改为安装、升级、备份与恢复三段步骤与一张配置参考，原有的规则留作“运维”；配置参考、安装步骤与代码、compose 的一致由仓库里的两层守卫守；K14 的最后一句有了接口版与页面版（在示例 compose 上，共用一个库断言），README 里 compose 的备份与恢复命令另有一条照着跑；K15 由一个不进默认 CI 的演练逐句核；M2-3、M4-03 的部署核对在演练里留下原件；第一份发布说明。另做 P7a 交来的 T1。**本段不改产品的行为**（没有迁移、没有新依赖、`deploy/` 与 `.github/` 不动）。

| 设计的条目与交来的 | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P7a 交来，必做）`SR7a` §9.4 末与 §9.5、设计 §14 的 P7a 一行、P7a spec §4 的勾 | 照 `A/progress.md` 末尾回填；A14 带 Firefox 的环境例外 | §2.1 / T1 | 数以 `A` 的原件重核；`doc-links`、表格 |
| 基线 | 默认套件与 `m5-slow` 的名单、本机 Docker 与留着的两个镜像、两种 locale 下的行为探针、余量的底、`rb-expected` 的预估 | §2.2 / T2 | 台账；检查点 0 |
| M5-M8-02 的“配置参考与样例逐项一致、启动日志与文档一致” | Go 的守卫：`config.Config` 的键 = `config.yaml` 的键 = 启动日志的键（秘密记 `_set`）；M4-03 的连接参数加一格（库与角色级的设置盖不住，以 `pg_settings.source` 对照） | §2.3 / T3 | 今天 103 个键三处相同（`draft-config-keys`）；变异 |
| §8.3 安装、配置参考；M2-3 的镜像与宽限期、M4-03 的部署要求、M5-M8-01 的存储 | README 的“安装（示例 compose）”“安装（单个程序）”“配置参考”；`DD` 核 README 的表、安装步骤（依次）与 compose 注释里的 README 条目名 | §2.4 / T4 | `DD` 的样本自检与变异；进 `make lint-web`；原有 24 条逐行在 |
| §8.3 升级与运维；M4-02 的继续、M7-M8-01.1 的增长估计、§3.4 的密钥对 Webhook | README 的“升级”与“运维”的新几条；通知表每行字节照 P3a 的量法，比例与收件人数是明说的假设 | §2.5 / T5 | `doc-links`；探针的收据 |
| K14 的最后一句与两版（P7a R10） | `EF/compose.ts` 照 README 的步骤与安装之后的三样核对在 compose 上起到登录；接口版、页面版共用 `EA/deployment.ts` 的 `expectInstalled`；`TP` 的 K14 先改“缺页面版”、再进 `pairs` | §2.6、§2.7 / T6、T7 | `test:release-compose`（本机；P8 在 Linux runner 上以发布物）；变异；`tools/parity.mjs` |
| §8.4 的演练（M2-3、M4-03 的核对） | `EF/drill-postgres.ts`、`EF/drill.ts`（compose 的 Postgres、两个角色、备份与恢复的命令、程序经 `NERVE_RELEASE_PROGRAM`）；“部署核对”一条；`m5-slow` 只取它自己的演练 | §2.8 / T8 | `test:release-drill`；变异 |
| K15 第 1、2 句；§8.4 的 README 备份与恢复；M5-M8-03 | 演练的主条（恢复出的库在 nerve 起之前先核那一行在）；README“备份与恢复”照演练跑通的命令写 | §2.9 / T9 | 逐句的断言与能到的变异 |
| README 里 compose 的备份与恢复（re-121 I5）；“谁跑哪一条”（re-122 m7） | `test:release-compose` 的第三条：照 README 的 compose 块逐字（`--volumes-from`，不写卷名）在一个项目上备份、`down -v` 之后在第二个项目上恢复、读回、停了再起；`DD` 的 D5 核 compose 块、D6 核部署一节的每个代码块都有人跑或标明没人跑 | §2.10 / T10 | 断言与变异 |
| K15 第 3 句 | 演练的“换了密钥”一条；`TP` 的 K15 改为命令行类、去掉 `until` | §2.11 / T11 | 断言与变异；`tools/parity.mjs` |
| §8.7 发布说明、M5-06a | `docs/release-notes/v0.1.0.md`；`DD` 的发布说明一条（七节、没有相对链接） | §2.12 / T12 | `DD`；`release.yml` 的 `version` 作业读它 |
| 文档、检查点 1 | `SR` §1–§8、`D` 照实、交接的处理结果 | §2.15 / T13 | 检查点 1 与分支 CI 2 |

**负责人的安排**（2026-12-12，`D:462`、`:483`、`:485`，§15 B4）：这一版全部跑完之后负责人亲自仔细冒烟，另有后续的迭代计划。本段**不打标签、不建 GitHub 发布（含草稿）、不推镜像、不做来源证明、不改仓库设置、不请负责人建 Environment `release`**，不运行 `release.yml`、不 `gh workflow run`。不改 CI 的预算、超时或作业结构（负责人 2026-12-10：e2e 维持 C4 的两片）。本机跑 WebKit 时与另两种引擎分开、只用两个 worker（本段的页面故事只在 Chromium，§3 R4）。**负责人对 Q1 的回答**（2026-12-13，§7）：K14 与演练在 P7b 不上 GitHub、只在本机的检查点跑；**P8 硬性要求 compose 的三条（K14 的接口版与页面版、compose 的备份与恢复）与演练各在 Linux runner 上以发布物（linux 的程序与镜像，不是本机 darwin 的 `bin/nerve`）跑通至少一次**（覆盖三条是主控按 re-122 m6 定的），机制等 P7c 改 `RB` 时定、届时再问负责人（§3 R13、§5）。

**P7b 之后 main 的样子**：README“部署”是 安装（示例 compose）→ 安装（单个程序）→ 升级 → 备份与恢复 → 配置参考 → 运维 六个小节，安装步骤、单个程序与 compose 的备份与恢复命令、配置参考的表各在一对标记之间，`make lint-web` 以 `DD` 核它们对 `server/configs/config.yaml`、compose 与 `deploy/Dockerfile`，并核“部署”一节每个步骤代码块都有一个照着跑的测试或标明没人跑（D6）；`server/configs/reference_test.go` 核结构体、`config.yaml` 与启动日志的键三处相同。`e2e/` 多两个配置：`test:release-compose`（compose 的三条，要本机先 `make dist`、`make image`；镜像经 `NERVE_RELEASE_IMAGE`，默认 `nerve:<NERVE_VERSION>-<本机架构>`）与 `test:release-drill`（三条演练，程序经 `NERVE_RELEASE_PROGRAM`，默认 `bin/nerve`；写“演练的原件”到 `NERVE_DRILL_EVIDENCE`），都不在默认套件（仍 640 条）与 CI 里；`test:m5-slow` 只取 F1 的那一个演练，`test:m8-pages` 的名单不变。`TP`：K14 进 `pairs`（`deployment:expectInstalled`，17 对），K15 是命令行类，`until` 只剩 K13、K16。`docs/release-notes/v0.1.0.md` 在。

**P7b 不做**：任何对外的发布动作（上段）；改产品的代码、契约、迁移与依赖（`config.yaml` 只有守卫查出缺键时补默认值，今天不缺，§2.3；`config.yaml:93` 注释里“到点即结束”的旧话也不改，§5 交收尾）；改 `deploy/` 与 `.github/`（compose 与冒烟里“照 README”的前指由 README 写实，§5）；K13 (page)、内存实测、`instance.source_url`、许可证字段、K14 与演练上 runner 的机制（P7c）；发布的全路、预演与 Linux runner 上的那一次（P8）；版本到版本的真实升级（第一次在 v0.1.1，§3 R10）。

## 2. 交付合同

### 2.1 P7a 的回填（T1）

原件：`A/progress.md` 末尾“最终分支 CI（主控）”“合并（主控）”“P7a 完成标记”“main CI 的作业（主控）”四条与“SR 回填收”一条；`A/ci-cifin`、`ci-cifin-rb`、`ci-main`、`ci-main-rb` 的 `summary.txt` 与 `jobs.json`、作业日志；`A/cifin-wait.log`、`cifin-rb-wait.log`；`A/fin-*` 的收据；`A/cp1-base-ff.log`（主控补存的 main 上 Firefox 的原件）；归档的 `manifest.json`。数都以原件重核（bootstrap 的秒数以 `/usr/bin/grep -H` 逐个作业日志读）；与本节不符以原件为准、写台账。起草核过的：最终分支 CI 49021280240 @ `c0255588` success 1919 秒，server 722 / 850 / 628（bootstrap 314.087 / 786.864 / 573.174），web 527 / 439，e2e 896 / 1049；检查运行 49021280209 success 185 秒，两种 runner 都 `smoke: all: ok … program (host)`，修复轮 B 的新核（两步的 `page`、`labels`、`/licenses (0755)` 与三份 0644）第一次在 runner 上过；合并 `2c85c912`（父 `12fae1b1`、`c0255588`，树与 `c0255588` 相同，`rb-expected 12fae1b1 → 2c85c912` 答 yes：74 个文件、17 个合 `paths`）；main CI 49024631433 success 2104 秒（数见抬头；e2e (2) 1374 秒是 35 分钟的 65.4%，P7a 的最高）；main 上的检查运行 49024631417 success 186 秒（`check (arm64)` 2:12、`(amd64)` 2:20，`build`、`smoke` 跳过，`0.0.0-check.5`），制品数 0、同一提交只有 `CI` 与 `release-build`；归档 `.superpowers/sdd/M8-P7a-integration-20261213`（4222 个文件，manifest sha256 `96a7b081c6a021f56149c5244f1fee7dd2d56025579157c290e809d9c2755997`），worktree、本地与远端分支已删，本地的 nerve 镜像已删、留 postgres `64c8b0d31e4a` 与 distroless `8ce6dd87e982`。
1. **`SR7a`**：状态行（`:3`）改“已完成（2026-12-13）”并照 P6 记录的写法列合并与两次 CI；§9.4 末的“最终分支 CI”一格照上面与 `A/ci-cifin*` 写（作业、bootstrap、e2e 的 passed、占期限，检查运行的两个 `check`、runner、秒数、制品数、修复轮 B 的新核在 Docker 28 上的那几行），§9.4 的 Firefox 比较引 `A/cp1-base-ff.log`；§9.5 的合并、main CI、main 上的检查运行（完成标记）、归档四项照上面写；§9 的引言去掉“待回填”。
2. **P7a spec**：状态行写“已完成”；§4 的 A1–A14 逐条对 `SR7a` 核了再勾、各带出处（条文一字不改）；**A14** 的“检查点 1、终检与之后的分支 CI 全绿”带一个例外：`m8-pages` 的 Firefox 在本机红、main（`12fae1b1`）在本机同样红——本机环境（代理的 TUN 与回环上的慢），引 `SR7a` §9.4（主控 2026-12-13，`A/progress.md`“SR 回填收”一条）。**P7a plan**：抬头写“已完成”。
3. **设计**：`D:526`（§14 的 P7a 一行）改“已完成（2026-12-13）”，照 P6 那一行（`:525`）的写法：合并 `2c85c912`、main CI 49024631433 与 main 上的检查运行 49024631417（完成标记，制品数 0）、15 个 Task（14 加 T10a）、整审与修复轮 A/B、限定复核、终检、最终分支 CI 49021280240 与检查运行 49021280209、归档、交 P7b/P7c/P8 的在 `SR7a` §7。行内改，`wc -l D` 不变。
4. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P7a 交来的、4.2 基线、4.3 配置参考的守卫、4.4 README、4.5 compose 的三条、4.6 演练与部署核对、4.7 K15、4.8 发布说明、4.9 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 余量、§7 交给 P7c、P8 与收尾、§8 文档、§9 审查与集成。
- phase 不改（`tools/keywords.json:2` 已是 `M8/P7`，P7a–P7c 共用）。一个提交（只有文档）。

### 2.2 基线（T2，只出台账；检查点 0 在其后）

- **名单**：`t2-default-list`（默认配置的 `--list` 末行，估 “Total: 640 tests in 221 files”，写进 `L/t2-default-total.txt`，之后各段核它不变）；`t2-m5slow-list`（`playwright.m5-slow.config.ts` 的 `--list` 末行，今天 “Total: 2 tests in 1 file”，写进 `L/t2-m5slow-total.txt`；T8 之后仍是它，re-121 I4）；`t2-m8pages-list`（`playwright.m8-pages.config.ts` 的 `--list` 末行，今天 “Total: 48 tests in 8 files”，写进 `L/t2-m8pages-total.txt`；它的 `testMatch` 也匹配 K14 的两个文件、`grep` 收 K14 (page)，只靠继承默认配置顶层的 `testIgnore` 不捡，T6、T7 之后仍是它，re-122 m2；起草的探针 `draft3-m8pages-list`：放进三个同名的空文件，今天的配置在三个引擎里各列出 K14 (page)、“Total: 51 tests in 9 files”，顶层 `testIgnore` 加了 compose 三条的正则之后回到 48 条 8 个文件）；`t2-tools`（`make tools BIN_DIR=$PWD/L/bin`）。
- **本机 Docker**：`t2-docker`（`docker version`、`docker compose version`——起草时 v5.8.1——、`docker buildx version`；不起停 Docker Desktop）；`t2-kept-images`（`docker image inspect 64c8b0d31e4a 8ce6dd87e982`：P7a 留下的 Postgres 18.7 与 distroless 在、摘要与 compose、`Dockerfile` 的那两行相同；这两个本段不删，`make image` 与演练不再拉）。
- **locale 的探针**（M4-03 的早信号，§3 R6；re-121 m6）：`t2-locale-probe`（台账脚本 `L/t2-locale-probe.sh`：以 compose 的 `db` 那一行的镜像起两个临时容器 `nerve-p7b-probe-<随机>-{c,en}`，一个带 compose 的 `POSTGRES_INITDB_ARGS`（`--encoding=UTF8 --locale=C.UTF-8`）、一个照镜像默认（`en_US.utf8`）；各 `CREATE EXTENSION pg_trgm` 之后**比**行为的几项：`show_trgm('中文')`、`show_trgm('中文词')`、`show_trgm('Nerve deploy')`、`similarity('中文词', '中文')`、`'中文词' ILIKE '%中文%'`、`lower('Ä')`、`upper('ä')`、`'Ä' ILIKE 'ä'`；`datctype`、`datcollate`、`datlocprovider` **只记不比**（名字本来就不同）；脚本的 `trap` 删自己的两个）。行为的那几项不同即停下报告（§7 有条件的一问：compose 的 locale 是 P7a 的发布物，改它是部署者看得见的改动）。起草的探针 `draft2-pg-source-locale` 已在 `C.UTF-8` 上读到 `lower('Ä') = 'ä'`、`'Ä' ILIKE 'ä'` 为真。
- **余量的底**：`t2-margin-dry`（`python3 -I L/p7b-margin.py --server 0,0,0 --web 0 --e2e 0,0`，与 `draft-margin-dry` 逐字节相同）；`t2-lint-web`（本机秒数，`--web` 增量的底）。
- **检查运行的预估**：`t2-rb-paths`（`RB` 的 `paths` 与本 plan 各 Task 的文件逐个比：本段只有 `Makefile` 在内——T4 的 `lint-web` 两行——所以含 T4 的推送起检查运行，之后不改 `Makefile` 的推送不起，§2.13）。
- **README 的底**：`t2-readme`（`wc -l README.md`，起草时 265）；`t2-readme-moved`（`python3 -I L/readme-moved.py 2c85c912b5d98fcb50f022f179e911fa879752f3`：基线“部署”一节 `:151-243` 的 76 个非空行、24 条规则；起草的 `draft2-readme-moved` 已过、`-neg` 删一行即红）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`。

### 2.3 配置参考的守卫与连接参数的一格（T3；M5-M8-02，M4-03）

- **`server/configs/reference_test.go`**（新，`package configs_test`，第 0 路）：
  - `TestConfigYAMLListsEveryKey`：以 `reflect` 走 `config.Config` 的 `koanf` 标签（`-` 与空的不算；结构体往下走，`time.Duration`、切片、`netip.Prefix` 的切片与标量都是叶），得叶的全名（`server.addr`、`auth.jwt.private_key_file`、`ratelimit.anonymous.per_minute`）；以 `github.com/knadh/koanf/parsers/yaml`（已在 `server/go.mod`）读内嵌的 `config.yaml` 展平成同样的全名；两个集合相同，差的每个键在消息里点名（“在结构体、不在 config.yaml”“在 config.yaml、不在结构体”）。今天两边各 103 个、相同（`draft-config-keys`，起草的探针，`L/probes/draft_config_keys_test.go`；预检另以 `yaml` 数得 17 节、103 个叶、8 个恰是 `per_minute`、`burst` 的组）。`ErrorUnused` 只挡后一种；前一种今天没有守——P7c 加 `instance.source_url` 时即由它守“`config.yaml` 列出全部配置项与默认值”（`D:322`、总体设计 §6.8）。
  - `TestStartupLogNamesEveryKey`：以 test 配置载入，把 `cfg.LogValue()` 经 `slog.NewJSONHandler` 写成一行、展平；每个叶的全名 `k` 在日志里恰以 `k` 或 `k_set`（秘密与路径只记是否设了，`config.go:248-250`）出现，另有 `env`；日志里多出的键也点名。这是 M5-M8-02“`nerve serve` 启动时记录的有效配置（秘密已遮蔽）与文档一致”的机械一半（文档一半是 §2.4 的表）。
- **连接参数的一格**（M4-03：“Nerve 自己设置 `jit=off`、`plan_cache_mode=force_custom_plan`；M8 在两条真实连接读回，确认池/部署没有覆盖”；re-121 m5）：`SV/platform/postgres/pool_test.go` 加 `TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings`：在 `pgtest` 给本测试的库上以超级用户 `ALTER DATABASE <本测试的库> SET jit = on` 与 `ALTER ROLE <登录角色> IN DATABASE <本测试的库> SET plan_cache_mode = force_generic_plan`（部署者在库与角色上能设的两处；第二个是既非默认、也非 nerve 要的第三个值；`IN DATABASE` 让它只落在本测试的库上，不碰同一集群上别的测试）。**对照**：一条不经池的连接读 `pg_settings` 的 `setting` 与 `source`：`jit` 是 `on`、`database`，`plan_cache_mode` 是 `force_generic_plan`、`database user`（证两处确实设上了）；**断言**：以 `postgres.NewPool` 取两条连接各读同两列：`off`、`force_custom_plan`，`source` 都是 `client`（启动包里的参数，`RuntimeParams`，盖过库与角色的设置）。起草的探针 `draft2-pg-source-locale` 在 18.7 上读到的正是这三种 `source`。已有的 `TestPoolForcesListRuntimeParams`（地址里的参数）不改。
- 产品代码不改：任何一个测试今天红（键缺了或日志漏了），补的只是 `config.yaml` 的一行默认值或 `LogValue` 的一项，各写台账；要改别的即停下报告。
- **变异**：`t3-mut-yaml-key`（`config.yaml` 删 `  offset: 0s` 一行）→ “`clock.offset` 在结构体、不在 config.yaml”；`t3-mut-yaml-extra`（`config.yaml` 的 `log:` 下加 `  color: false`）→ “在 config.yaml、不在结构体”（这一条 `config.Load` 的 `ErrorUnused` 也会挡，测的是本测试自己的方向）；`t3-mut-log-key`（`LogValue` 去掉 `slog.Duration("offset", c.Clock.Offset)`）→ 日志那一格点名 `clock.offset`；`t3-mut-pool-jit`（`pool.go:35` 的 `RuntimeParams["jit"] = "off"` 删去）→ 新格的 `jit` 一句（`on`、`database`；已有的那一格也红）。

### 2.4 README 的安装与配置参考，与它们的守卫（T4；`D` §8.3 `:321-322`）

**README“部署”的结构**（§3 R2）：一段引言（支持的部署：一个 nerve 进程连一个库、PostgreSQL 18、linux 的 amd64 与 arm64；nerve 直连 PostgreSQL——事务级的连接池代理（例如 PgBouncer 的 transaction 模式）会丢掉或拒绝启动包里的 `jit`、`plan_cache_mode`，River 还要 `LISTEN`，不支持（re-121 o8）；本节六个小节的次序）；`### 安装（示例 compose）`、`### 安装（单个程序）`、`### 升级`、`### 备份与恢复`、`### 配置参考`、`### 运维`。原有的 **24 条**规则（`:151-243`，连同 `:157-171` 的 13 行表与“签名密钥”一条里的代码块，共 76 个非空行）一字不删、次序不变地移进“运维”，各条的粗体名不变（compose 与 `Dockerfile` 的注释以名字引它们，下面的 D3 守）；`t4-readme-moved`（`L/readme-moved.py`：基线的 76 行逐字、依次都在）。

**安装（示例 compose）**（K14 照它，`<!-- install:begin -->` 与 `<!-- install:end -->` 之间；命令都在代码块里，说明在正文里）：
1. 要求：Linux 上的 Docker Engine 与 Compose v2；“已在 Compose v5.8 上实测；更早的版本上 `--wait` 若因 `migrate` 退出而报错，改 `docker compose up -d` 再等 `/readyz`”（re-121 m12；Linux runner 上跑通之后照实写实测过的 2.x，§5）；镜像 `ghcr.io/open-nerve/nerve:<版本>` 是发布之后才有的（发布之前照 README“构建”一条 `make dist`、`make image` 本机建，`NERVE_IMAGE` 指它）；示例 compose 用 `C.UTF-8` 初始化库（re-121 m6，“运维”的“数据库的 locale”）。
2. 一个目录里放 `compose.yaml`（取 `deploy/compose.yaml`）；生成签名密钥：`openssl genpkey -algorithm ed25519 -out nerve-jwt.pem`、`chmod 600 nerve-jwt.pem`、`sudo chown 65532:65532 nerve-jwt.pem`——**先 600、后 `chown`**：照着做的人不是 root，`chown` 之后他已不是属主、再 `chmod` 得 `Operation not permitted`（re-122 重要 2）；之后读这个文件要 `sudo`（备份写 `sudo cp -p`）。镜像以 uid 65532 运行，挂入的文件保留主机上的属主。Docker Desktop 的挂载不保留属主：那里只用于本机试跑、改 `0644`——这一句只写在正文里，代码块里没有别的权限（D2 守，与 P7a R9 同）。
3. 口令：`printf 'NERVE_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env`、`chmod 600 .env`（只用字母与数字，compose 的注释写了为什么）；要换镜像时 `.env` 另写 `NERVE_IMAGE=…`（compose 里 `:-` 的名字）。
4. `docker compose up -d --wait`：库初始化、`migrate` 跑一次、`nerve` 健康之后才返回（P7a T9 本机核实：Compose 把退出 0 的 `migrate` 当作完成）。
5. 第一个账户：`docker compose run --rm nerve users create --email <邮箱>`（终端上不回显地提示两次口令）；脚本里用 `printf '%s\n' "$PASSWORD" | docker compose run --rm -T nerve users create --email <邮箱>`。口令策略照写：8–128 个字符，含大写与小写字母、数字与一个符号。`run` 不重跑已退出的 `migrate`。
6. 安装之后核对三样（M2-3、M4-03；re-121 I5）：`docker compose exec db psql -U nerve -d nerve -Atc "SELECT datcollate, datctype FROM pg_database WHERE datname = current_database()"`（`C.UTF-8` 两次；PostgreSQL 16 起没有 `SHOW lc_ctype`）、`curl -fsS http://127.0.0.1:8080/readyz`、`docker compose logs nerve` 第一条 `configuration loaded` 里 `env` 是 `prod`、`database.auto_migrate` 是 `false`。
7. 打开 `http://127.0.0.1:8080`（`NERVE_BIND`、`NERVE_PORT` 可改；前面放反向代理与 HTTPS，见“运维”的“反向代理”“HTTPS”），登录，照新手引导填资料、建工作区。
8. 停与起：`docker compose stop`（`stop_grace_period: 45s`，停机最坏约 41 秒，“运维”的“停机”）与 `docker compose up -d --wait` 写在同一个代码块里；`down -v` 会删掉库与文件的卷，写明。
- 要求一并写进引言或这一小节（`D:321`）：PostgreSQL 18（只写 18，P7a 实测 18.7）、UTF-8 locale（标签与搜索按它折叠与切词）、`pg_trgm` 是受信任扩展、迁移角色不要超级用户（M4-03；`:151` 那一条照旧在“运维”，引言另写一句指过去）、迁移与服务分用两个角色时照“运维”的“迁移”一条（M2-3）、存储只宣称本地与已实测的 SeaweedFS 4.52（M5-M8-01）、只支持一个 nerve 进程连一个库（§3.3 的在途上限、写闸门以它为前提）。

**安装（单个程序）**：发布页取 `nerve_<版本>_linux_<架构>.tar.gz` 与 `SHA256SUMS`，`sha256sum --strict -c --ignore-missing SHA256SUMS`，解出 `nerve`（静态、只要 PostgreSQL）；建库与角色（迁移的所有者有库的 `CREATE`；分用两个角色时的组角色与登录角色照“运维”的“迁移”）；`/etc/nerve/nerve.env`（`NERVE_ENV=prod`、`NERVE_DATABASE__URL`、`NERVE_AUTH__JWT__PRIVATE_KEY_FILE`、`NERVE_FILES__LOCAL__ROOT`，权限 600）；`nerve migrate up`；`nerve users create --email …`；一个 systemd 单元的样例（`Type=simple`、`EnvironmentFile=`、`ExecStart=/usr/local/bin/nerve serve`、`User=` 专用账户、`TimeoutStopSec=45`、`Restart=on-failure`；起草人，`D:314`）；健康检查 `nerve healthcheck`。M5 的 F18 演示（`test:m5-demo`）与本段的演练走的就是这条路（演练以 `NERVE_RELEASE_PROGRAM` 收发布的程序，§2.8）；systemd 单元只给样例、不测（发布说明的“本版没有运行过的”）。

**配置参考**（`D:322`，§3 R3；`<!-- config-reference:begin -->` 与 `<!-- config-reference:end -->` 之间）：先写四句——全部配置项与默认值在 `server/configs/config.yaml`（随程序内嵌、带注释，是唯一的清单；包与镜像里没有这个文件，README 给它在标签下的地址 `https://github.com/open-nerve/NerveProject/blob/v<版本>/server/configs/config.yaml`，re-121 m11），各环境的差在 `config.{dev,test,prod}.yaml`（prod 只改 `database.auto_migrate: false`；`auth.signup_enabled` 的基础值就是 `false`），prod 必填 `database.url` 与 `auth.jwt.private_key_file`；任一项以环境变量覆盖（`NERVE_` 加路径、层级之间双下划线、列表用逗号），或放一份 `config.yaml`、`config.prod.yaml` 在 `NERVE_CONFIG_DIR` 指的目录里（`load.go:42-50` 的五层次序）；生效的配置在启动日志的第一条 `configuration loaded`（秘密与路径只记是否设了），以它核；`cleanup.*` 是共用清理的批量与周期、它每次运行的预算却是 `files.cleanup_budget`（M5/P2 复用，不改名，M5-M8-02）。再一张表，一节一行：`| 节 | 键 | 管什么 | 运维里讲它的一条 |`，“键”一格列这一节的全部叶（相对于节，嵌套的写 `jwt.private_key_file`；恰是 `per_minute`、`burst` 两个键的组只写组名，表下一句说明），17 行（`server`、`database`、`auth`、`ratelimit`、`clock`、`outbound`、`webhook`、`audit`、`jobs`、`workspace`、`issue`、`planning`、`notification`、`navigation`、`cleanup`、`files`、`log`）。默认值与取值范围不抄进表（它们在 `config.yaml` 的注释里，两处写会走散）；原 `:157-171` 的 13 行表留在“运维”的那一条里不动。

**`DD`**（新，`tools/deploy-docs.mjs` ≤ 300 行，样本在 `tools/deploy-docs-samples.mjs` ≤ 300 行；只用 Node 的内置模块与根的开发依赖 `yaml`，P7a R14 已加，不是新依赖）。读 README、`server/configs/config.yaml`（`yaml` 的 `parse`）、compose（`yaml`，开 `merge: true` 读 `<<: *nerve`；注释按行读）与 `deploy/Dockerfile`（行）。规则（违反即 exit 1，每条点名文件与那一处；读不进、标记缺或重复即 exit 2）：
- **D1 配置参考**：标记之间恰一张表；它的“节”一列（反引号里的名字）恰是 `config.yaml` 的顶层键、各一次；每行“键”一格的反引号名字展开（组名 → `.per_minute`、`.burst`，只在 `config.yaml` 里那个组恰是这两个键时）之后，恰是 `config.yaml` 这一节的叶，多的、少的、重复的都点名。
- **D2 安装步骤**（re-121 m7、I5）：只读 `install` 标记之间的**代码块**；下面这些命令**依次**出现——“依次”取**每条命令第一处出现的位置**，按下列次序递增（`users create` 有终端与脚本两行、`docker compose up -d --wait` 有第 4 步与第 8 步两处，取各自的第一处；re-122 m1）；每一条点名缺的或次序错的：`openssl genpkey -algorithm ed25519 -out <F>`（`<F>` 等于 compose 的 `secrets.nerve-signing-key.file` 的文件名）；`chmod 600 <F>`；`chown <U>:<G> <F>`（`<U>:<G>` 等于 `Dockerfile` 的 `USER`；在 `chmod 600 <F>` 之后，re-122 重要 2）；写 `.env` 的那一行（必含 compose 里全部 `${<名>:?…}` 的名字——今天只有 `NERVE_DB_PASSWORD`——另写的名字只能是 compose 里 `${<名>:-…}` 的）；`chmod 600 .env`；`docker compose up -d --wait`；`docker compose run --rm` … `nerve users create --email`（`nerve` 是 compose 的服务名）；安装之后的三样核对（读 `pg_database` 的 `datctype` 的 `psql`、`curl` 的 `/readyz`、`docker compose logs nerve`）。另：代码块里每一处 `docker compose up` 都带 `-d --wait`；代码块里没有把 `<F>` 改成 600 以外权限的命令。
- **D3 compose 与 `Dockerfile` 注释里的 README 条目名**（re-121 m7 顺带的一条；re-122 o7）：compose 与 `deploy/Dockerfile` 注释里每一处 `README“<名>”` 的 `<名>` 是 README 里一个粗体条目（行首 `- **<名>**`，按整个名字比：“停机”不是“停机时 River 的日志”）或一个标题（`#… <名>`）的原文；今天 6 处：compose 的“维护”“反向代理”“HTTPS”“本地文件存储”“停机”与 `Dockerfile:5` 的“维护”。这样“粗体名不变”有了仓库里的守卫。
- （T12 加）**D4 发布说明**，见 §2.12；（T10 加）**D5 compose 的备份与恢复块**、**D6 谁跑哪一条**，见 §2.10。
- `--self-check` 只跑样本（每条规则至少一个过、一个不过的样本，各点名那一处；D2 的样本另含“次序错”“`chown` 在 `chmod 600` 之前”“`users create` 在 `up` 之前一处、之后又一处”“只在第 8 步有 `--wait`”“`.env` 多写一个 `:?`、`:-` 都不是的名字”“代码块里有 `chmod 644`”各一个；起草的探针 `draft3-d2-first` 以“第一处”的读法对这一块与四种改动核过：原样 ok，挪终端那一行 `users create`、`chown` 挪到 `chmod` 之前、第 4 步或第 8 步去掉 `--wait` 都红；样本是内存里的文本，不读真文件）；不带参数只核真文件。`Makefile` 的 `lint-web` 在 `node tools/workflows.mjs --self-check` 之后加 `node tools/deploy-docs.mjs --self-check` 与 `node tools/deploy-docs.mjs`（说明一句改为“……；部署文档对配置、compose 的一致”）；`knip.jsonc` 的 `entry` 加 `tools/deploy-docs.mjs`、注释加半句（`make lint-web` 调它，`tools/deploy-docs-samples.mjs` 由它导入）。
- **变异**：`t4-mut-d1-missing`（README 表里删 `server` 一行的 `` `addr_file` ``）→ D1 点名 `server.addr_file`；`t4-mut-d1-bucket`（`DD` 的组展开去掉“恰这两个键”的判断）→ 样本；`t4-mut-d2-uid`（README 的 `chown 65532:65532` 改 `1000:1000`）→ D2 点名 `USER 65532:65532`；`t4-mut-d2-wait`（第 4 步那一个代码块的 `--wait` 去掉；锚取那一块连同它前一行，恰一处）→ D2 的“每一处 `docker compose up` 都带 `-d --wait`”与次序；`t4-mut-d2-order`（第 5 步终端上的那一行 `docker compose run --rm nerve users create …` 挪到第 4 步的 `up` 之前，带 `-T` 的那一行留在原处）→ D2 的次序（第一处的读法下必红）；`t4-mut-d2-keyorder`（`chmod 600 nerve-jwt.pem` 与 `sudo chown …` 两行对调回旧的次序）→ D2 的次序；`t4-mut-d2-env`（compose 里加一个 `${NERVE_X:?x}`，以 mutate 改 compose、跑完还原）→ D2 点名 `NERVE_X`；`t4-mut-d2-check`（第 6 步的 `pg_database` 一行删去）→ D2；`t4-mut-d3-ref`（compose 注释的 `README“停机”` 改 `README“停止”`，跑完还原）→ D3 点名“停止”；`t4-mut-d3-dockerfile`（`Dockerfile:5` 的 `README“维护”` 改 `README“维修”`，跑完还原）→ D3；`t4-mut-self`（`DD` 的 D2 恒过）→ 样本。

### 2.5 README 的升级与运维（T5；`D` §8.3 `:321`、`:323`，M4-02 的继续，M7-M8-01.1，§3.4）

- **升级**：先备份（“备份与恢复”）→ 停（compose：`docker compose stop nerve`；单个程序：`systemctl stop nerve`）→ 换镜像（`.env` 的 `NERVE_IMAGE` 或 compose 里那一行）或程序 → `migrate up`（compose 的 `up -d --wait` 先跑 `migrate`；单个程序 `nerve migrate up`，分用两个角色时之后照“运维”的“迁移”执行 `deploy/runtime-grants.sql`）→ 起 → 让开着的网页刷新（旧页面的脚本块已不在新程序里，M5-06f 在 v0 之后）。**不支持降级**：goose 看不出库比程序新（`D:323`），回退靠恢复升级之前的备份（§3 R10）；`nerve migrate down` 在（`server/cmd/nerve/commands.go:97`），是开发用的、不是回退的路（re-121 m11）。读发布说明的“升级”一节。
- **运维**新加的几条（照原有条目的写法；**不改已有的任何一行**，`t5-readme-moved` 守）：
  1. **只支持一个 nerve 进程连一个库**：Webhook 的在途上限与慢链的标记、按项目的写闸门、调用日志的缓冲都在进程里（`D:127`、README“工作项的写闸门”）；多个进程连同一个库时这些上限各算各的。
  2. **Webhook 的出站**（M4-02 的继续，`handoffs/M4-closeout.md:68`；`D:149`、§15 F）：投递只发 http(s) 的 POST、不跟随重定向、10 秒、地址规则与链接预览同一套（私有、保留、本机、元数据地址都拒，含 DNS 改指，固定拒绝表任何白名单都越不过）；`webhook.allow_cidrs`（默认空，只收 CIDR）放行局域网的接收端——放行一段等于让**每个工作区管理员**能向那一段里任何主机与端口 POST，并经投递记录读回状态、错误类与回答的前 4 KiB；网络出口的端口与目标由部署层约束；经出口代理的投递不支持（出站不读代理的环境变量，v0 之后）。
  3. **签名密钥与 Webhook**（`D:140-141`）：在“签名密钥”一条的末尾**另加一段缩进的话**（那一条原有的行一行不改）：Webhook 的密钥以签名密钥派生的钥封存；只恢复库而没有同一把密钥，或换了签名密钥，全部 Webhook 显示“密钥不可用”、投递时停用为 `secret_unavailable`，各自换密钥即恢复；dev、test 的临时密钥让每次重启都如此。
  4. **通知表不设保留期**（M7-M8-01.1，照 Plane；`D:321`）：软删的照 60 天清理，没删的一直留；增长估计 =“活跃账户数 × 每人每天的可通知写 × 每个写的收件人数 × 每行字节 × 365”：**每行字节是量的**（`t5-growth`，照 P3a 的量法），每人每天的可通知写与收件人数是**明说的假设**、各给两三档（例如每人每天 20、80 个可通知的写；收件人 3、10 个），给 10、100、1000 个活跃账户一年的表大小；写明是估计、怎样在自己的部署上量（`SELECT count(*), pg_total_relation_size('notifications') …`），与调用日志的那一条并列（re-121 m10）。
- **`t5-growth`** 照 [P3a 记录](../reviews/P3a-api-call-log-review.md) §4.7 的量法（`:147`、`:151`：原样的表只有几百行，字节/行是页的零头，不用）：以 `L/mutate.py` 临时改 `EF/test.ts` 的 `nerve` 夹具的收尾，`nerve.stop()` 之后把 `notifications` 按收件人与 `entity_name` 分组计数，再建一张同列、同约束、同索引的表（`CREATE TABLE … (LIKE notifications INCLUDING ALL)`），把这些行以新 id 复制到 5 万行以上，量 `pg_relation_size`、`pg_indexes_size`、`pg_total_relation_size` 除以行数，删掉它，写进 `L/t5-growth/<worker>.json`，跑完复原（`restored=yes`）；以 `--workers=1 --project=chromium` 跑两条有关注者的故事：`collaboration/h2-h4-notifications.spec.ts`、`collaboration/h5-h7-notification-inbox.spec.ts`（换故事写理由）。故事里的收件人数只记作参考，不当作“人怎样用”。
- 文档的检查：`t5-doc-links`（`python3 L/doc-links.py`）、`t5-deploy-docs`、`t5-readme-moved`。

### 2.6 K14：照 README 在示例 compose 上安装的夹具与接口版（T6；`D:45`，P7a spec R10）

- **`EF/compose.ts`**（新，≤ 400 行，超了照职责拆一个 `EF/compose-project.ts`；T6 只导出 `composeTest`——一个 `base.extend<{ installed: Installed }>`；`Installed` 类型没有别的文件用就不导出，T10 要用的项目助手到 T10 再导出（knip 的未使用导出，re-122 m8 ①）；`tools/parity-read.mjs:25` 的 `READ` 加 `composeTest`：那里要求每个夹具导出的测试对象都在名单里；T6 之后那一行 117 列、照旧一行，T8 再加 `drillTest` 之后 oxfmt 把它拆成一项一行，见 §2.8）：
  - **镜像**（re-121 I6，负责人 Q1 的条件）：环境变量 `NERVE_RELEASE_IMAGE`，不给即 `nerve:<NERVE_VERSION>-<本机架构>`（`NERVE_VERSION` 是 `make e2e` 给故事的同一个变量；架构照 `process.arch`，`x64` → `amd64`）；两者都不在、或 `docker image inspect` 读不到即失败并说“先 `make dist` 与 `make image ARCH=<本机架构>`，或给 `NERVE_RELEASE_IMAGE`”——这一句在夹具里，不在模块顶层或配置里（`--list` 不要它，re-121 m15）。读它的 `org.opencontainers.image.version`、`.revision` 两个标签备 `/instance` 比。P8 在 Linux runner 上给候选的镜像（§5）。
  - **README 的约束**（re-121 I5、m7；re-122 重要 2、m1）：夹具先读 README 的 `install` 标记之间的代码块，核它要执行的命令**依次**（每条第一处出现的位置，同 D2）都在那里——`chmod 600 nerve-jwt.pem`、`chown 65532:65532 nerve-jwt.pem`、写 `.env` 的一行、`chmod 600 .env`、`docker compose up -d --wait`、`docker compose run --rm -T nerve users create --email`、安装之后的三样核对——不在或次序不对即失败并点名（`openssl genpkey` 由 `DD` 守：夹具以 Node 生成同格式的密钥）。README 改了步骤，K14 就改（`DD` 是 CI 上的一层，这是运行时的一层）。
  - **步骤**（照 §2.4 的 2–6）：项目名 `nerve-p7b-compose-<8 位十六进制>`；项目目录 `info.outputPath("compose")` 里放一份仓库的 compose（逐字节相同，照第 2 步“一个目录里放 `compose.yaml`”；`.env` 与 `./nerve-jwt.pem` 也在这里）；夹具的每一次 compose 调用只经一个包装：工作目录是项目目录、总带 `-p <项目名>`、并设 `COMPOSE_PROJECT_NAME=<项目名>`（照 README 原文逐字跑的命令行经 `sh -c` 在同一个工作目录与环境里执行，`$(docker compose ps -aq nerve)` 之类即落到自己的项目上，§2.10），`down -v` 之前断言项目名以 `nerve-p7b-compose-` 开头（compose 自己的 `name` 是 `nerve`，负责人冒烟多半就用它，re-121 m9）；密钥以 Node 的 `crypto` 生成 Ed25519 的 PKCS#8 PEM（与 `openssl genpkey` 同格式；本机的 LibreSSL 不保证有它，`EF/deployment.ts` 同法），夹具留着它的字节；**`uname -s` 是 Linux 且 `sudo -n true` 成功时**（照 `deploy/smoke.sh:357` 的两个条件）从 README 的 `install` 块取 `chmod 600 nerve-jwt.pem` 与 `sudo chown 65532:65532 nerve-jwt.pem` 两行、照 README 的次序执行（`sudo` 换 `sudo -n`；re-122 重要 2：P8 的那一次 Linux 运行由此真走 README 的次序），否则照 README 执行 `chmod 600` 一行、再改 `0644` 并在报告里附一句偏离（P7a R9）；`.env` 写随机的十六进制口令、`chmod 600`；`NERVE_IMAGE` 取镜像、`NERVE_PORT` 取一个空闲的端口、不设 `NERVE_BIND`；`docker compose up -d --wait --wait-timeout 180`；`docker compose run --rm -T nerve users create --email <本测试的邮箱>`，口令（合策略）经 stdin；再照 README 原文执行安装之后的三样核对（只把 `8080` 换成自己的端口）：`pg_database` 一行答 `C.UTF-8|C.UTF-8`、`/readyz` 200、日志的 `configuration loaded`。`baseURL` 是 `http://127.0.0.1:<端口>`。
  - **库**（re-121 m9）：`installed.db` 是 `Pick<Database, "query">`（`EF/db.ts` 的 `url` 给不出：compose 的库不对外），经 `docker compose exec -T db psql -U nerve -d nerve -X -A -t -v ON_ERROR_STOP=1 -f -`（compose 不加 override、不开库的端口：照 README 原样起，§3 R4）：SQL 包成 `SELECT coalesce(json_agg(r), '[]'::json) FROM (<sql>) r`，参数 `$n` 换成 psql 的 `:'pn'`、值经 `-v pn=<值>` 的参数传（psql 引用，不拼进 SQL，`execFile` 不经 shell）；`dump(file)` 是 `docker compose exec -T db pg_dump -U nerve nerve`。经 `json_agg` 读回的 bigint 与时间与 `pg` 驱动的类型不同：`expectInstalled` 的 SQL 把要比的列写成 `::text` 或 `::int`。
  - **收尾**：总是 `down -v --remove-orphans`，之后带这个项目标签的容器、卷、网络各 0，名字以项目名开头的卷也是 0（不是即失败）；失败时附 `docker compose logs` 与 `dump`。
- **`EA/deployment.ts`**（新）的 `expectInstalled(db: Pick<Database, "query">, { email, slug, name, locale })`：恰一个账户、邮箱是它、有效；`slug` 的工作区在、名字对、没删，`created_by_id` 是这个账户；这个工作区恰一个有效成员，是他、角色 20（管理员）；库的 `server_encoding` 是 `UTF8`、`datctype` 与 `datcollate` 是 `locale`（夹具从 compose 的 `POSTGRES_INITDB_ARGS` 读出的 `C.UTF-8`）、`datlocprovider` 是 `c`（libc）、`server_version_num` ≥ 180000；`goose_db_version` 已应用的最大版本等于 `server/migrations/sql/` 里编号最大的文件（读目录，不写死）。表与列照 `EA/workspace.ts`、`EA/identity.ts` 的已有读法。
- **`ES/release/k14-compose-install-api.spec.ts`**（新）：`K14 (API): following README, the example compose takes an empty database to a signed-in account and its first workspace`——`installed` → `POST /api/v0/auth/login` 200 → `POST /api/v0/workspaces` 201 → `GET /api/v0/workspaces/{slug}` 200、`role` 20 → `GET /api/v0/instance` 的 `version`、`commit` 等于镜像的两个标签 → `docker compose logs nerve` 的 `configuration loaded` 里 `env: prod`、`database.auto_migrate: false`、`auth.signup_enabled: false` → `expectInstalled`。
- **`TP`**（re-121 I3）：K14 的理由在同一个提交里改为 `lacks: ["page"]`，`why` 照实（接口版在 `e2e/stories/release/k14-compose-install-api.spec.ts`，页面版在 T7）——`tools/parity.mjs:199-201` 要登记的 `lacks` 与实际缺的相同；P7a 给 K13 加接口版时同法（`TP:193-197`）。
- **配置**：`E/playwright.release-compose.config.ts`（新）：`...base`，`testMatch: /release\/(?:k14-)?compose-[\w-]+\.spec\.ts$/`（取 K14 的两版与 T10 的 `compose-backup-restore`，不取已在默认套件的 `release/k13-instance-build.spec.ts`）、`testIgnore: []`，不跑默认的 `globalSetup`（不用 e2e 的 Postgres 与 S3），`workers: 1`（一次一套 compose），`projects` 只有 `chromium`，每条期限 240 秒；`E/package.json` 加 `"test:release-compose"`。**默认配置**（`E/playwright.config.ts`）的 `testIgnore` 与 `chromium` 项目的 `testIgnore` 加同一个正则（F18 的先例）：顶层那一处**不能省**——`playwright.m8-pages.config.ts` 经 `...base` 继承它，它的 `testMatch` 也匹配 K14 的两个文件（re-122 m2）；默认套件仍 640 条（`t6-default-list` 与 `L/t2-default-total.txt` 相同），`m8-pages` 仍 48 条（`t6-m8pages-list` 与 `L/t2-m8pages-total.txt` 相同）。
- 测的是已有的行为（P7a 的 compose 与镜像、本段的 README）：没有 RED；以变异证每一句会红：`t6-mut-readme`（与 `t4-mut-d2-wait` 同一个锚：README 第 4 步的 `--wait` 去掉）→ 夹具的 README 一步（次序：第 8 步的那一处在 `users create` 之后）；`t6-mut-compose-migrate`（compose 的 `migrate` 的 `command` 改 `["version"]`，跑完还原；要等健康检查用尽，约 3 分钟）→ `up --wait`（nerve 不就绪）或 `users create`；`t6-mut-assert-role`（`expectInstalled` 的角色 20 改 15）→ 断言；`t6-mut-assert-locale`（夹具读出的 locale 写死 `en_US.utf8`）→ 安装之后核对的 `pg_database` 一句。每条一套容器，之前 `wait-containers.py`，之后数 `nerve-p7b-compose-` 的容器为 0（`wait-containers.py` 只等 testcontainers 的标签，re-121 m15）。

### 2.7 K14 的页面版与成对（T7）

- **`ES/release/k14-compose-install-page.spec.ts`**（新）：`K14 (page): following README, a person signs in to the example compose's nerve and makes the first workspace in the browser`——`installed`、`watchPage` → 打开 `baseURL` → 登录页 `submitSignIn` 200 → 新手引导的资料一步（`EF/onboarding-pages.ts` 的 `saveProfileStep`）→ 建工作区一步（名字与地址，`POST /api/v0/workspaces` 201，以 `answerTo` 取回答）→ 到这个工作区的首页 → 页面没有失败的接口请求、没有 CSP 违规（prod 的 CSP，与默认套件的 test 配置不同）→ `expectInstalled`（同一个函数，`deployment:expectInstalled`）。
- **`TP`**：K14 的理由（T6 之后是 `lacks: ["page"]`）删去，`pairs` 加 `{"id": "K14", "assert": "deployment:expectInstalled"}`（两版在两个文件、都从 `EA/deployment` 导入并用它，P6 的规则 6；默认配置之外而在 `ES/` 的版本算数，P6 spec R3 `:253`，F18 是先例，re-121 o1；`t7-parity`：`pairs` 16 → 17，`until` 剩 K13 (page)、K15、K16——K15 在 T11 改）。
- **变异**：`t7-mut-page-import`（页面版不再调 `expectInstalled`，以本地的同名函数代）→ `tools/parity.mjs`：“no page version's file imports expectInstalled …”；`t7-mut-onboarding`（页面版跳过建工作区一步、直接断言）→ `expectInstalled` 的工作区一句。之后 `t7-release-compose`：`test:release-compose` 两条 exit 0（一套 compose 一条，串行）；`t7-m8pages-list` 仍与 `L/t2-m8pages-total.txt` 相同（页面版的标题合 `m8-pages` 的 `grep`，只靠顶层的 `testIgnore` 不被捡走）。
- **mid**（主控，T7 之后）：`sh L/gates.sh mid`、`sh L/extra-release.sh mid`（它只跑到 `release-compose`，演练还没有：`extra-release.sh` 见 `release-drill` 的配置不在即跳过那一步并印一句）。

### 2.8 演练的夹具与部署核对（T8；`D:329` 的 M2-3、M4-03，M2 交接 §3，M4 M8-03）

- **`EF/drill-postgres.ts`**（新，≤ 400 行）：`postgresLikeCompose(tag)` 读 compose 里 `db` 的 `image:` 一行（恰一个按摘要的写法，与 `deploy/smoke.sh` 读的同一行）与 `POSTGRES_INITDB_ARGS`，以 testcontainers 起一个容器（名字 `nerve-p7b-drill-<随机>-<tag>`，超级用户 `postgres`、随机口令，初始化参数照 compose，主机端口照 `EF/host-port.ts` 的 `onHostPort`；回收器的端口照 `global-setup.ts` 的 `withReaperPort`）；给出超级用户、所有者、服务角色三个地址，`psql(角色, SQL 或文件, { onErrorStop })`（`docker exec -i … psql`，默认 `-v ON_ERROR_STOP=1`）、`pgDumpall()`、`pgDump()`、`pgRestore(文件)`、`stop()`、`start()`（`docker stop`、`docker start` 同一个容器、同一主机端口——testcontainers 的 `stop()` 默认连容器带卷一起删，不能照名字去调，re-122 o4）、`remove()`；另自建一个合 `EF/db.ts` 的 `Database` 接口的对象（`name`、`url`、`query`、`dump`、`close`），供 `deliveryLogsOf`、`webhookRowOf` 用——`openDatabase` 绑在 e2e 的那个服务器上，`EF/db.ts` 不改（re-122 o5）。
- **`EF/drill.ts`**（新，≤ 400 行；导出 `drillTest`；`READ` 加 `drillTest`——那一行到 130 列、过了 `.oxfmtrc.json` 的 120，oxfmt 把它拆成一项一行，`tools/parity-read.mjs` 347 → 356 行（re-122 m3；起草的探针 `draft3-read-oxfmt` 经 stdin 格式化核过，T6 之后照旧一行）；本 spec 引的 `tools/parity-read.mjs` 的 `:28-29`、`:52`、`:128`、`:165` 都是 T8 之前的行号）：
  - **两个角色**（M2-3、M4-03 的“非 owner/runtime”）：超级用户照 README“运维”的“迁移”一条建 `nerve`（`LOGIN`，不是超级用户，库 `nerve` 的所有者）、`nerve_runtime`（`NOLOGIN`）、`nerve_app`（`LOGIN … IN ROLE nerve_runtime`）；`nerve migrate up` 以 `nerve` 跑（`pg_trgm` 由它装，不要超级用户）；之后以 `nerve` 执行 `deploy/runtime-grants.sql`；`nerve serve` 以 `nerve_app` 连。
  - **程序**（re-121 I6，负责人 Q1 的条件）：环境变量 `NERVE_RELEASE_PROGRAM`（发布包里 linux 的 `nerve`），不给即仓库的 `bin/nerve`（`make build`）；经 `EF/server.ts` 的 `runNerve`、`startNerve` 带 `{ deployment: true, program }`（两处取 `options.program ?? binary`）——`EF/server.ts` 的 `NerveOptions` 加一个可选的 `program`（不给仍是 `bin/nerve`，已有的调用一处不改，§2.14）；环境 `NERVE_ENV=prod`、签名密钥（Node 的 `crypto`，`0600`）、独占的 `NERVE_FILES__LOCAL__ROOT`、`NERVE_WEBHOOK__ALLOW_CIDRS=127.0.0.1/32`（接收端在本机回环；prod 可设，§15 F），各条另给自己要的。原件记 `nerve version` 的版本与提交、程序的路径与 sha256。
  - **备份**（README“备份与恢复”的命令，§2.9）：`pg_dumpall --globals-only`（角色）、`pg_dump -Fc`（库，在容器里写、`docker cp` 出来）、文件根目录（保留修改时刻）、签名密钥；次序是参数（默认先库后文件，变异用它），两步之间给调用者一个回调（§2.9 的附件 X 在那里上传）。**恢复**到另一个容器（新的服务器）：超级用户执行全局对象——**这一步不带 `ON_ERROR_STOP`**，收 stderr，断言恰一条 `ERROR` 且是 `role "postgres" already exists`（`pg_dumpall` 的 `CREATE ROLE postgres;` 在新服务器上必错）；紧跟的 `ALTER ROLE postgres … PASSWORD` 让 B 的超级用户口令变成 A 的，夹具此后以 A 的口令连 B 的超级用户（或只经容器里的套接字）（re-121 m3）——建库 `nerve` 归 `nerve`、以 `nerve` 执行 `pg_restore --exit-on-error`、`nerve migrate up`（已是最新，什么也不做；`migrate status` 全部已应用）、再执行一次 `runtime-grants.sql`；文件拷到新目录；恢复的命令与 README 逐条相同（T9 照演练跑通的写 README）。
  - **原件**：环境变量 `NERVE_DRILL_EVIDENCE`（目录）必给，不给即失败——这一句在夹具里，不在模块顶层或配置里（`--list` 不要它，re-121 m15）；每条写 `<条>.json`（版本、提交、程序的 sha256、镜像的摘要、库的设置、各步的时刻与秒数、行数、文件数、哈希、接收端收到的请求的类型与投递 id、River 任务的行），也附进 Playwright 的报告。
- **配置**：`E/playwright.release-drill.config.ts`（新）：`testDir: "drills"`、`testMatch: /drills\/(k15-[\w-]+|deployment-checks)\.spec\.ts$/`，不跑默认的 `globalSetup`，`workers: 1`，一个不开浏览器的项目，每条期限 300 秒；`E/package.json` 加 `"test:release-drill"`。**`E/playwright.m5-slow.config.ts`**（re-121 I4）加 `testMatch: /drills\/f1-[\w-]+\.spec\.ts$/`：它的 `testDir` 也是 `drills`、今天没有 `testMatch`，不加就把三条新演练一并捡走（起草的探针 `draft2-m5slow-list`：放进三个同名的空文件，今天的配置列出 4 个文件，加了这一行列出 1 个、“Total: 2 tests in 1 file”；演练的 `testMatch` 列出那 3 个、不含 F1）。`tools/parity-read.mjs:28-29`（T8 之前的行号）的注释“the drills … configs keep it”照实改（演练的两个配置都收窄了）。默认配置的 `testDir` 是 `stories`，不用改。
- **`ED/deployment-checks.spec.ts`**（新）：`deployment checks (drill): …`。**标题与字面量**（re-121 m15）：`tools/parity-read.mjs` 只把两类当作故事标题——`READ` 里的测试对象调用的第一个参数以 `[A-Z]\d+` 开头的（必须能解析成故事标题），与别处形如 `X1: `、`X1 (…): ` 的字符串字面量（`:52`、`:128`、`:165`）；所以本条的测试标题不以 `M2-3`、`M4-03` 开头（写在注释里），`test.step` 的名字不写成 `K15: …` 的样子；`UTF8`、`C.UTF-8` 之类的字面量不受影响。一个容器、两个角色：
  1. **服务角色**（M2-3）：`/readyz` 200；`auth.session_cleanup_interval=2s` 时 `river_job` 里 `identity.cleanup_expired_sessions` 有 `completed` 的行；以 `nerve_app` 执行 `REINDEX INDEX CONCURRENTLY river_job_pkey` 成功；nerve 的日志里没有 `permission denied`。
  2. **库重启**（M2-3；re-121 m4）：`stop()` 库 → `/readyz` 在 30 秒内答 503 → `start()` → 60 秒内 `/readyz` 200，且库起来之后 30 秒内**至少两行** `finalized_at` 晚于库起来的时刻的 `completed` 清理任务（周期回来了，不只是重新当选 leader 时的那一次；“相隔不短于间隔”按 `finalized_at` 量会抖、对杀死变异也没有贡献，删去，re-122 m4；时刻取库的钟）；nerve 一直没有退出。
  3. **locale、折叠与搜索**（M4-03；re-121 m6）：库的 `server_encoding`、`datctype`、`datcollate`、`datlocprovider` 是 compose 给的；经接口在同一个项目里先建标签 `Ä`、再建 `ä`，后一个答 409 `project.label_name_taken`（README“数据库的 locale”一条讲的折叠）；以服务角色经接口搜：`中文`（两个字）找到“中文”与“中文词”两项、`中文词`只找到后者、一个英文词找到它那一项（照 `ES/issue/i18-search.spec.ts:174-188` 的期望；`issue-search`）。
  4. 原件另记服务器的 `jit`、`plan_cache_mode` 的默认值（连接参数“盖不住”的证据是 §2.3 的那一格：从库外读不到 nerve 自己的会话）。
- **变异**（各一套容器）：`t8-mut-grants-maintain`（`deploy/runtime-grants.sql` 去掉 `river_job` 的 `MAINTAIN`，跑完还原）→ 第 1 步的 `REINDEX`；`t8-mut-grants-goose`（去掉 `goose_db_version` 的 `SELECT`）→ 第 1 步的 `/readyz`；`t8-mut-locale`（夹具读出的初始化参数换成 `--locale=C`）→ 第 3 步的 locale 一句（标签那一句在 `C` 下也必红：`C` 只折叠 ASCII；中文那两句红不红照实记）；`t8-mut-cleanup-interval`（夹具给的清理间隔改 `1h`）→ 第 2 步的“30 秒内至少两行”（`1h` 之下至多一行，不论 River 有没有重新当选）。

### 2.9 K15：备份与恢复（T9；`D:46` 第 1、2 句，`D:328-329`，M5-M8-03）

**`ED/k15-backup-restore.spec.ts`**（新）：`K15 (drill): the database, the files and the key backed up, restored to a new server with deliveries off, read back, and deliveries back on`。原 A、新 B 两个容器（都照 compose），两个角色。A 的容器在第 3 步删掉，所以同一时刻至多两个 Postgres 容器、只在备份与恢复交接的那一段（另加回收器），不违“一次一套”（re-121 o6）。各步比较的时刻都取库的钟（起 B 的 nerve 之前 `SELECT now()` 记作 `t_B`；`created_at`、`finalized_at` 是库与 nerve 的钟，Docker Desktop 的虚拟机与主机之间会有偏差，re-122 o3）。恢复出的 `river_job` 带着 A 的任务行、库里带着 A 的 `river_leader` 行，所以按“`t_B` 之后建的”过滤，第一次补链是 B **当选**时的那一次（re-122 o1、o2，记进 `SR`）。

| 步 | 做什么 | 断言 |
|---|---|---|
| 1 造数据 | A 上 `nerve users create`、登录、PAT；工作区、项目；工作项“中文词”与一个英文名的工作项；一个工作项带附件（PNG 与文本各一）、描述里一张图（`storedFile`）；接收端（`startWebhookReceiver`）与一个订阅 `issue` 的 Webhook（记下建时的密钥） | 建、上传都 2xx |
| 2 排着的重试 | 接收端 `answerNext(503)`；改一次工作项；等 `webhooks.chain_id IS NULL`（失败而快的那次尝试之后链即收尾） | 接收端收到 1 个 `issue.updated`；`webhook_deliveries` 里它的行 `attempts = 1`、`next_attempt_at` 在将来（prod 的第一个间隔 1 分钟）、`webhooks.wake_at` 非空 |
| 3 备份 | `pg_dumpall --globals-only`、`pg_dump -Fc`；**之后**在那个工作项上上传一个附件 X（库的备份里没有它的行）、等接收端收到它带起的 `issue.updated`（共 2 个）与 `chain_id IS NULL`；再拷文件根目录与密钥；停 A 的 nerve；读接收端的个数 `n` 与 A 上 `webhook_logs` 的行数记进原件；删 A 的 Postgres 容器、把 A 的文件根目录改名（re-121 m1：此后读得到的只能来自恢复） | 三样都在、非空；`n` 是 2（第 2 步的 503 与 X 的那一次，re-121 I2）；停下 A 时还没到第 2 步读到的 `next_attempt_at`（红了是前提不成立、不是产品的毛病，消息照此写，原件记这一段的秒数，re-121 o7、re-122 o6） |
| 4 恢复 | B：全局对象（§2.8 的那一条错误）、建库、`pg_restore`、`migrate up`（无事）、`migrate status`、grants；**nerve 起之前**以超级用户读恢复出的库：`pendingDeliveriesOf` 恰一行、`attempts = 1`，`webhooks.wake_at` 非空，记下它的 `next_attempt_at`、`webhook_logs` 的行数 `w` 与库的 `t_B`（re-121 I1）；文件拷到新目录，修改时刻拨回 25 小时（§3 R7）；nerve 以 `nerve_app`、同一把密钥、`NERVE_WEBHOOK__DELIVERY_ENABLED=false` 起 | 起之前的那几句；`/readyz` 200；启动日志 `webhook.delivery_enabled: false` |
| 5 排着的没有发出 | 等到 max(那个 `next_attempt_at`, B 上第一行完成的 `webhook.relink`（`completedJobsAfter(db, "webhook.relink", t_B)`，它的时刻记进原件）) 再加两个 `webhook.relink_interval`（20 秒；re-122 o1：B 当选之前补链不跑，不靠“B 就绪”的账） | `webhook_deliveries` 为 0 行，`webhook_logs` 仍是 `w` 行，接收端仍是 `n` 个 |
| 6 写不排 | 改一次工作项；`POST …/ping` | **先**断言 `river_job` 里 `t_B` 之后建的 `webhook.drain` 为 0（订阅者在写的事务里排它，接口答回来时任务行已在；River 默认把做完的任务留 24 小时，本项目没有改）；再 `webhook_deliveries` 里没有新行；ping 答 409 `webhook.delivery_disabled`；接收端仍是 `n` 个（次序照变异表，re-122 m5） |
| 7 清理 | 等 B 当选时跑的 `asset.cleanup` 完成（`completedJobsAfter(db, "asset.cleanup", t_B)`）；看新目录（`objectFilesOf`） | X 的对象删了（备份之后上传、恢复的库里没有行、已过 24 小时）；第 1 步的每个对象都在 |
| 8 读回 | 以 PAT：`GET /me` 200；`GET /webhooks/{id}` 的 `secret_available: true`；两个工作项；**列出**那个工作项的附件（`EF/storage.ts` 的 `issueAttachmentIds`），恰是第 1 步的那几个（X 不在），逐个读字节、与第 1 步的相同，图片同；库与磁盘的不变式：恢复出的库里每个定稿的 `file_assets` 行的对象文件都在新目录里；搜 `中文`、`中文词` 与英文词（照 §2.8 第 3 步） | 都对 |
| 9 打开 | 停 B，去掉那个变量（默认 `true`）再起 | `/readyz` 200（不另核日志，好让 `t9-mut-no-reopen` 红在第 10 步） |
| 10 照投 | 改一次工作项；`POST …/ping` | 接收端共 `n + 2` 个：新的 `issue.updated` 与 `webhook.ping`，都以第 1 步的密钥验签（`verifyWebhookSignature`）通过；`webhook_logs` 是 `w + 2` 行 |

- 断言放 `EA/backup.ts`（新）：`pendingDeliveriesOf(db, webhookId)`、`chainOf(db, webhookId)`（`chain_id`、`wake_at`）、`jobsCreatedAfter(db, kind, at)`、`completedJobsAfter(db, kind, at)`（`at` 是库的钟）、`objectFilesOf(root)`、`assetsWithoutObject(db, root)`；已有的 `deliveryLogsOf`、`webhookRowOf`（`EA/webhook.ts`）照用。
- **README“备份与恢复”**（本 Task 写通用的话与单个程序的命令，命令与演练跑通的逐条相同；compose 的命令在 T10 写、由它跑；`D:327-328`）：单个程序的命令放在 `<!-- single-backup:begin -->` 与 `<!-- single-backup:end -->` 之间的代码块里（与 compose 那一块同样的标记，re-122 m7 ②），演练的夹具照 §2.6 的办法核它执行的命令依次都在那里——`pg_dumpall --globals-only`、`pg_dump -Fc`、`pg_restore --exit-on-error`、`nerve migrate up`、`runtime-grants.sql`——不在或次序不对即失败并点名（`EF/drill.ts` 在本 Task 加这一步；D6 核这一块有它这个照着跑的测试）。备份三样与次序——库（`pg_dump -Fc`；分用两个角色时另存 `pg_dumpall --globals-only`）、文件根目录或 S3 前缀（保留修改时刻）、签名密钥（Linux 上它属 65532、600，拷要 `sudo cp -p nerve-jwt.pem …`；与 compose 的 `.env`）；**先库后文件**（对象只由行决定、确认之后不改写，库之后拷的文件盖住库里引用的全部对象；反过来会有引用而没有字节的附件）；S3 不能靠桶的版本（启动检查拒开过版本的桶，M5-M8-03）。恢复：新库、新目录或新前缀（**不能**指向生产的根目录或前缀：清理会删掉生产在备份之后上传的对象）、同一把密钥；全局对象的那一条 `role "postgres" already exists` 可以不管，同名角色（含 `postgres`）的口令会变成原服务器的（re-121 m3）；**先以 `webhook.delivery_enabled=false` 起**，核对数据；指向生产的 Webhook 没有服务器管理员的命令可改，要由各工作区的管理员在页面或接口上改掉或停用（re-121 m11）；预发与演练的实例一直关着，只有接替生产才打开；**以关着起来时，备份那一刻排着的投递在当选之后的第一次补链（通常几秒，至多二十来秒）全部丢弃、之后打开也不补投**（`WH/app/relink.go:69-72`；re-122 o1；接替生产的恢复照这个次序做，那些就没有了）；没有同一把密钥时照“运维”的“签名密钥”一条。
- **K15 的每一句 → 断言 → 变异**（让那一句红、且到得了的变异；只有竞态才杀得死的不算；§2.13 的“性质与变异”同列）：

| K15 的句 | 断言（步） | 变异（标签）→ 失败处 |
|---|---|---|
| 库、文件与密钥备份到新库新目录之后 nerve 以 `webhook.delivery_enabled=false` 起 | 4、8 | `t9-mut-restore-on`（第 4 步不给那个变量）→ 第 4 步的启动日志一句（它钉的是“以 `false` 起”那半句）；`t9-mut-order`（夹具的次序参数改“先文件后库”，X 在两步之间上传）→ 第 8 步：列出的附件多了 X、X 有行而没有对象文件 |
| 备份时排着的投递没有发出 | 4（起之前）、5 | `t9-mut-drain-on`（产品：`WH/module.go` 一个文件两处——`Enabled: d.DeliveryEnabled, RetryDelays` 与 `Enabled: d.DeliveryEnabled})` 都改 `Enabled: true`，`mutate.py` 一次收两对，跑完还原、重建：配置与启动日志仍是 `false`、订阅者与 ping 仍关着，排干与补链却当作开着）→ 第 5 步：接收端 `n + 1` 个、`webhook_logs` 多一行 |
| （总开关关着）写一次也不排任务 | 6 | `t9-mut-enqueue-off`（产品：`WH/app/enqueue_deliveries.go:38` 的 `if !enabled {` 改 `if false {`，订阅者不看总开关；跑完还原、重建）→ 第 6 步先断言的 `webhook.drain` 一句（排下的行约 0.2 秒内被排干删掉，“没有新行”只有竞态才红，River 的任务行却留 24 小时；所以这一句排在第 6 步的最前，re-122 m5） |
| 核对之后打开、新事件照投 | 9、10 | `t9-mut-no-reopen`（第 9 步仍给 `false`）→ 第 10 步 |
| 数据读得回（工作项、附件的字节、PAT、Webhook 的密钥与验签） | 8、10 | `t9-mut-other-key`（第 4 步的密钥换一把）→ 第 8 步的 `secret_available: true`（同一把密钥，密钥才可用；PAT 是 SHA-256、不依赖签名密钥，照过）；`t9-mut-verify-secret`（测试一侧：第 10 步以另一个 `nrv_whs_…` 串验签）→ 第 10 步的验签 |
| 清理不删仍被引用的对象 | 7 | `t9-mut-cleanup-refs`（产品：`SV/modules/asset/app/cleanup_inventory.go:46` 去掉 `&& !references[object.Key]`）→ 第 7 步的“第 1 步的每个对象都在”；`t9-mut-no-age`（夹具不拨修改时刻）→ 第 7 步的“X 删了”（证清理真跑了） |

### 2.10 compose 的备份与恢复与“谁跑哪一条”（T10；re-121 I5，re-122 重要 1、m6、m7，`D:327-328`）

- **README“备份与恢复”里 compose 的命令**（本 Task 写，`<!-- compose-backup:begin -->` 与 `<!-- compose-backup:end -->` 之间，代码块）。**命令里不写卷名**（主控按 re-122 重要 1 定）：文件以 `--volumes-from` 借 `nerve` 容器的挂载读写，项目名是什么都逐字可跑，不会因为卷名写错而悄悄新建一个空卷、打出空包（`docker run -v <不存在的卷>` 当场新建）；镜像用 compose 里 `db` 的那一行（README 里写出这个按摘要的全名，D5 核它与 compose 相同；不另拉）；`<compose 里 db 的镜像>` 只是本 spec 里的占位，README 里没有占位，整块可以逐字执行。候选的原文（re-122 §3 的 (d)，以本 Task 在本机跑通的为准）：
  ```bash
  # 备份（nerve 在跑或停着都可以：先库后文件），都写进 backup/
  mkdir -p backup
  docker compose exec -T db pg_dump -U nerve -Fc nerve > backup/nerve.dump
  docker run --rm --volumes-from "$(docker compose ps -aq nerve)" <compose 里 db 的镜像> tar -C /var/lib/nerve/files -cpf - . > backup/nerve-files.tar
  sudo cp -p nerve-jwt.pem .env backup/
  # 恢复：新目录里放 compose.yaml 与 backup/ 里的四个文件
  docker compose up -d --wait db
  docker compose exec -T db pg_restore -U nerve -d nerve --exit-on-error < nerve.dump
  docker compose create nerve
  docker run --rm -i --volumes-from "$(docker compose ps -aq nerve)" <compose 里 db 的镜像> tar -C /var/lib/nerve/files -xpf - < nerve-files.tar
  # 在 compose.yaml 的 x-nerve 的 environment 加 NERVE_WEBHOOK__DELIVERY_ENABLED: "false"，再
  docker compose up -d --wait
  # 核对之后去掉那一行，再 docker compose up -d --wait
  ```
  只起 `db` 再恢复（不让 `migrate` 先在空库上跑）；`docker compose create nerve` 建出带 Compose 标签的卷、不起它；`tar` 以 root 跑、`-p` 保留 65532 的属主与修改时刻。
- **`ES/release/compose-backup-restore.spec.ts`**（新，在 `test:release-compose` 里、不在默认套件；标题不带故事编号：`compose backup and restore (release): following README, the example compose's database and files are backed up, the project removed, and restored into a new project that starts with deliveries off`）：
  1. 以 `installed` 起原项目（同 §2.6）；经接口登录、建工作区、项目、一个工作项、一个附件（文本），记下字节与它的对象键。
  2. 夹具先读 README 的 `compose-backup` 标记之间的代码块，核它要执行的命令依次都在那里（同 §2.6 的读法，点名缺的）；**备份的命令逐字执行**——经 `sh -c`、工作目录是原项目的目录、环境里 `COMPOSE_PROJECT_NAME` 是原项目名（§2.6 的包装），`<compose 里 db 的镜像>` 本来就是 README 里写死的那一行、不用换；密钥那一行照 §2.6 的分支：Linux 上照 README 跑（`sudo` 换 `sudo -n`），否则夹具拷 `.env`、以留着的字节在 `backup/` 写一份密钥；之后断言 `backup/nerve-files.tar` 的成员里有第 1 步那个附件的对象（不是空包）；`docker compose stop`。
  3. 原项目 `down -v`（库与文件的卷都没了：此后读得到的只能来自备份；同一时刻只有一套 compose）。
  4. 第二个项目（`nerve-p7b-compose-<另 8 位>`，新的项目目录：拷一份仓库的 compose 并照 README 加那一行；密钥由夹具以留着的字节重写一份、照 §2.6 的分支 `chmod 600` 与 `sudo -n chown`，不去读第一份——Linux 上第一份属 65532、600，测试进程读不了（re-122 m6 ①）；`backup/` 里的 `.env`、`nerve.dump`、`nerve-files.tar` 拷过来）：**恢复的命令逐字执行**；`/readyz` 200；启动日志 `webhook.delivery_enabled: false`。
  5. 以原口令登录，读回那个工作项与附件的字节（与第 1 步的相同）；`expectInstalled`（同一个函数；一个账户、一个工作区）。
  6. 去掉那一行、`docker compose up -d --wait`；启动日志 `webhook.delivery_enabled: true`、`/readyz` 200；**再照 README 安装第 8 步 `docker compose stop`、`docker compose up -d --wait`**，登录、读回同一个工作项（第 8 步的两条依次有人跑，顺带证数据在卷里，re-122 m7 ①）。收尾 `down -v` 第二个项目，带它标签的与名字以它开头的容器、卷、网络都数 0。
- 夹具的项目助手（第二个项目、改过的 compose、逐字执行 README 命令行的 `sh -c`）在本 Task 才导出（`EF/compose.ts` 或 §2.6 拆出的 `EF/compose-project.ts`，≤ 400 行）。
- **`DD` 加两条**（本 Task；`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`，样本先行）：
  - **D5 compose 的备份与恢复块**（re-122 重要 1）：`compose-backup` 标记恰一对；块里的代码块中，`docker run` 用的镜像恰是 compose 的 `services.db.image`；文件的读写只经 `--volumes-from`，没有 `-v`、`--volume`、`--mount` 点名一个卷；每一处 `docker compose up` 带 `-d --wait`；`pg_restore` 之前有 `docker compose up -d --wait db`（只起 `db`）。
  - **D6 谁跑哪一条**（re-122 m7，主控定）：README“部署”一节四个步骤小节（两个安装、升级、备份与恢复）里的每个代码块，要么在 `install`、`compose-backup`、`single-backup` 三对标记之一之内，要么紧前一行是 `<!-- unrun: <名> -->`（没有测试照着跑、写明名字）；`DD` 里一张表定每对标记由哪个夹具照着跑（`install`、`compose-backup` → `e2e/fixtures/compose.ts`（或拆出的 `compose-project.ts`），`single-backup` → `e2e/fixtures/drill.ts`），并核那个文件里确有这个标记名（夹具读它）；三对标记各恰一对。这张表与 `unrun` 的名字就是“谁跑哪一条”的对照，在仓库里、进 `make lint-web`；`unrun` 的名字由 D4 核在发布说明的“本版没有运行过的”里（T12）。
  样本各一过一不过；`make lint-web` 照旧跑两种模式。
- **变异**：`t10-mut-readme`（README 的 compose 恢复块里删解回文件的那一行）→ 夹具的 README 一步；`t10-mut-skip-files`（夹具跳过解回文件的那一行）→ 第 5 步的附件字节；`t10-mut-restore-on`（夹具不加那一行）→ 第 4 步的启动日志；`t10-mut-db-first`（夹具恢复时直接 `up -d --wait` 全部，`migrate` 先在空库上跑）→ 第 4 步的 `pg_restore`（表已在）；`t10-mut-d5-volume`（README 解回那一行的 `--volumes-from …` 改 `-v nerve_files:/var/lib/nerve/files`）→ D5 点名；`t10-mut-d5-image`（README 那一行的镜像改 `postgres:18`）→ D5 点名；`t10-mut-d6-unrun`（README 删一行 `<!-- unrun: … -->`）→ D6 点名那个代码块；`t10-mut-d6-runner`（`EF/drill.ts` 里 `single-backup` 这个名字改掉）→ D6 点名。容器的变异每条一套 compose、之后数 0。

### 2.11 K15：换了密钥（T11；`D:46` 第 3 句，`D:140-141`）

- **`ED/k15-another-key.spec.ts`**（新）：`K15 (drill): restored with another signing key, the webhooks show their secret unavailable and stop delivering until each gets a new secret`。A 上一个工作区、一个工作项（**在建 Webhook 之前**建，免得 A 上先投一次 `issue.created`），再一个订阅 `issue` 的 Webhook、接收端；备份；停 A 时读接收端的个数作基数（应为 0，re-122 m8 ②）；B 照 §2.9 第 4 步恢复（A 的容器同样删掉、目录改名），但签名密钥是新生成的一把、总开关开着：
  1. `GET /workspaces/{slug}/webhooks` 与 `GET /webhooks/{id}` 的 `secret_available` 都是 `false`（PAT 不依赖签名密钥，仍可用）；
  2. 改一次工作项 → 那个投递一次也没发（接收端仍是基数），Webhook 停用、原因 `secret_unavailable`（`webhookRowOf` 与 `GET /webhooks/{id}`）；
  3. `POST /webhooks/{id}/regenerate-secret` 200、带新密钥 → `secret_available: true`、`is_active: true`（`secret_unavailable` 停用的，换密钥即重新启用，`regenerate_secret_test.go:76-79`）；
  4. 再改一次 → 接收端收到 `issue.updated`，以**新**密钥验签通过、以旧的不过。
- **`TP`**：K15 的理由改为 `{"id": "K15", "class": "command", "lacks": ["API", "page"], "why": "命令行：备份与恢复由 pg_dumpall、pg_dump、pg_restore、拷文件与密钥、以配置起 nerve 做，没有页面、不是一个接口；演练 e2e/drills/k15-backup-restore.spec.ts、k15-another-key.spec.ts（test:release-drill，不进默认套件；P8 在 Linux runner 上以发布的程序跑）逐句核 K15（M8 P7b spec §2.9、§2.11、R5）"}`，没有 `until`（`t11-parity`：`until` 恰 K13 (page)、K16）。
- **变异**：`t11-mut-available`（产品：`WH/app/views.go:36` 的 `w.SecretAvailable(d.Sealer.KeyID())` 改 `true`，列与取的 `secret_available` 恒真）→ 第 1 步；`t11-mut-no-disable`（产品：`drain_attempt.go:110` 解不开时不停用、只结束这一行）→ 第 2 步的停用一句；`t11-mut-reenable`（产品：换密钥不重新启用）→ 第 3 步（Go 的 `TestANewSecretAndAWebhookOff` 也红，合理）。之后 `t11-release-drill`：三条 exit 0、原件三份。

### 2.12 发布说明（T12；`D:355`、`D:132`，M5-06a，P7a spec §5）

- **`docs/release-notes/v0.1.0.md`**（新；`RB` 的 `paths` 不含它；`release.yml` 的 `version` 作业在构建之前核 `v$BASE.md` 在不在，`publish`、`rehearse` 以它为发布的正文——`release.yml:202`、`:235` 的 `--notes-file`）。**正文里没有相对链接**（到了发布页是断的，re-121 m11）：指 README、`plane-diff`、设计的地方写标签下的绝对地址 `https://github.com/open-nerve/NerveProject/blob/v0.1.0/<路径>`，或只写路径不加链接。结构（各一个二级标题，D4 核）：
  1. `## 这是什么`：Nerve v0.1.0 的一句话、仓库与许可证（AGPL-3.0-only），与 Plane 的关系与差异清单的入口（`docs/v0/plane-diff.md`）。
  2. `## 支持的部署`：一个 nerve 进程连一个库；PostgreSQL 18（UTF-8 locale），直连、不经事务级的连接池代理（re-121 o8）；linux/amd64、linux/arm64 的静态程序（`tar.gz`、`SHA256SUMS`）与镜像 `ghcr.io/open-nerve/nerve:0.1.0`（与 `-amd64`、`-arm64`，没有 `latest`）；存储：本地，或 S3 兼容（只实测 SeaweedFS 4.52）；示例 compose。
  3. `## 安装与升级`：指向 README 的两小节；第一个发布、没有可升的旧版；不支持降级（`nerve migrate down` 是开发用的）。
  4. `## 备份与恢复`：三样与次序、恢复先关投递；**以关着起来时备份那一刻排着的投递被丢弃、不补投**（re-121 m11），指向 README。
  5. `## 已知限制`：M5-M8-06 的前两条（复制为 Markdown 省略图片；删除附件的回答丢失时附件区标题的数字到下一次读之前是旧值，M5-06a）；调用日志看不到的请求（`D:191`、README 那一条）；Webhook（`D:132`、`:145`）：不经出口代理、不保证次序、“至少一次”、**停用或删除之后排着的投递丢失且没有重投**、**一步反复出错 10 次的投递被放弃、页面上没有记录、只有 ERROR 日志**（re-121 m11：这两条会丢而页面上看不到）、在途上限与慢的标记在进程里，其余见设计 §3.3（绝对地址）；换签名密钥对 Webhook 与会话、邀请、文件链接的后果；S3 只实测 SeaweedFS；只支持一个进程。
  6. `## 本版没有运行过的`：版本到版本的升级（§3 R10）、AWS 与别的 S3 兼容服务；README 里标了 `<!-- unrun: <名> -->` 的每个代码块（D6；例如 systemd 单元的样例），逐个写出它的名字。
  7. `## 许可证与第三方`：`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES`（随包与镜像的 `/licenses`）。
  内容的来源逐条写进 `SR` §4.8（设计的行、交接的行、README 的条）。
- **D4**（`DD` 加；re-121 m13）：`Makefile` 的 `VERSION ?=` 去掉预发布段（`0.1.0-dev` → `0.1.0`）的那一份 `docs/release-notes/v<它>.md` 在（开一版就开一份说明：这个绑定写进 README“维护”一句，§5 交收尾）；`v0.1.0.md` 恰有上面七个二级标题、各一次、次序如上；`v0.1.0.md` 的“本版没有运行过的”一节提到 README 里每一个 `unrun` 的名字（D6 的对照，re-122 m7）；`docs/release-notes/` 下的每一份都没有相对链接（目标不以 `http://`、`https://`、`#` 开头的 Markdown 链接，点名那一处）；别的版本只核这两样（七个标题对以后的版本不死）。样本加过与不过各几个。变异：`t12-mut-heading`（说明里删 `## 已知限制`）→ D4；`t12-mut-version`（以 mutate 把 `Makefile` 的默认改 `0.2.0-dev`，跑完还原）→ D4 点名 `docs/release-notes/v0.2.0.md`；`t12-mut-relative`（说明里加一个指向 `../../README.md` 的 Markdown 相对链接）→ D4 点名那一处；`t12-mut-unrun`（说明的第 6 节删去一个 `unrun` 的名字）→ D4 点名它。
- **README“维护”**加一句：改 `Makefile` 的默认版本时同一个提交加那一版的发布说明（D4 守）。
- **`release.yml` 的读法**由 P7a 守（`tools/workflows.mjs` 不守 `Release notes` 一步，`SR7a` §7 交 P7c）；本段只给文件。

### 2.13 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（T3 动 Go 的测试：第 0 路的 `server/configs`、`platform/postgres`）；`L/final.sh` 读 `L/pages.txt`——本段**空**（不改网页，页面故事在默认套件里照 chromium 跑；K14 (page) 在 `extra-release.sh` 里），之后 `L/extra-release.sh <前缀>`：`make dist VERSION=0.0.0-local.1`、`make image ARCH=arm64`、`release-compose`（不给 `NERVE_RELEASE_IMAGE`，走默认 `nerve:0.0.0-local.1-arm64`；compose 的三条）、`compose-left`（`nerve-p7b-compose-` 的容器、卷、网络为 0）、`release-drill`（不给 `NERVE_RELEASE_PROGRAM`，走默认 `bin/nerve`；`NERVE_DRILL_EVIDENCE=L/<前缀>-drill-evidence`，三条），各一张收据、一次一套容器、之前 `wait-containers.py`。amd64 的镜像、冒烟与 `L/compose-run.sh` 不跑（本段不改 `deploy/` 与发布物；K14 (API) 与 compose 的备份与恢复取代了 `compose-run.sh` 的那一路）。
- **快核**（`L/cp1-quick.sh`，基线 `2c85c912`，十九项；名单都以 `git diff 2c85c912..HEAD` 记、同一种写法比；P5–P7a 的教训：名单与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核）：`default-list`（`L/t2-default-total.txt`）；`release-lists`（四个配置的 `--list` 末行，`L/t11-release-lists.txt`：compose 3 条、演练 3 条、`m5-slow` 与 `L/t2-m5slow-total.txt` 相同、`m8-pages` 与 `L/t2-m8pages-total.txt` 相同，re-122 m2）；`e2e-scope`（`L/t11-e2e-files.txt`）；`tools-scope`（`L/t12-tools-files.txt`：`deploy-docs.mjs`、`deploy-docs-samples.mjs` 新，`parity-read.mjs`、`parity.json` 改）；`server-scope`（`L/t3-server-files.txt`：`server/configs/reference_test.go` 新、`pool_test.go` 改；`server api` 别的不动）；`web-scope`；`deploy-scope`；`root-scope`（`L/t12-root-files.txt`：`README.md`、`Makefile`、`knip.jsonc`）；`makefile-scope`（`L/t4-makefile-lines.txt`）；`knip-scope`（`L/t4-knip-lines.txt`）；`ci-scope`（`.github/`、`turbo.json`、`tools/go-test-shard.sh` 不变）；`keywords-scope`；`migrations`；`deps-scope`（锁文件、`pnpm-workspace.yaml`、两份 `go.mod`/`go.sum` 不变；`package.json` 只 `e2e/package.json` 恰加两行脚本，`L/t8-package-lines.txt`）；`parity`（工具过；`pairs` 17、含 `K14 deployment:expectInstalled`；`until` 恰 `K13 M8/P8 page,K16 M8/P8 API+page`；K15 `command`、`API+page`、没有 `until`）；`deploy-docs`（`node tools/deploy-docs.mjs` 与 `--self-check`，D1–D6）；`config-reference`（`cd server && go test -count=1 -run '^(TestConfigYAMLListsEveryKey|TestStartupLogNamesEveryKey)$' ./configs/`）；`readme-moved`（`L/readme-moved.py`）；`design-lines`（`L/t13-design-lines.txt`）。
- **检查点与 CI**：0（T2 之后）；分支 CI 1（**T5 之后**，主控：分支第一次推送，`rb-expected 2c85c912b5d98fcb50f022f179e911fa879752f3 <HEAD>` 答 yes——T4 改了 `Makefile`——等 `ci.yml` 与检查运行）；mid（T7 之后，§2.7）；1（T13）与分支 CI 2（`rb-expected` 照实：T5 之后不再改 `Makefile`，多半答 no）；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI；合并的推送差含 `Makefile`，main 上起检查运行，也照 P7a 核（制品数 0）。**本段的完成标记是合并之后的 main CI 与 main 上的检查运行都绿**。
- **哪些在本机、哪些要 GitHub**（负责人 Q1 = (A)）：本机——七项门禁、compose 的三条、演练、快核、探针（Docker 的容器都在本机；本机是 macOS，演练跑的是本机 darwin 的 `bin/nerve`，K14 跑的是本机建的 linux/arm64 镜像）；GitHub——`ci.yml` 的七个作业（含 `make lint-web` 的 `DD`、第 0 路的两个 Go 守卫、e2e 的类型检查与 lint），与含 `Makefile` 改动的推送上的检查运行（产物与 P7a 的相同：`make dist`、`make image`、冒烟）。compose 的三条与演练**不在** GitHub 上跑；Linux runner 上以发布物的那一次是 P8 的硬条件（§5）。
- **每个提交都绿**：动 Go 的（T3）`make lint-go` 与 `cd server && go test -count=1 ./configs/ ./internal/platform/postgres/`；动 `tools/` 的（T4、T6、T7、T8、T10、T11、T12）`make lint-web`、`make knip`（T6 只导出用得到的，re-122 m8 ①）；动 e2e 的（T6–T11）`make lint-web`（e2e 的类型与 lint）与新配置的 `--list`；跑容器的那些各一套；README（T4、T5、T9、T10、T12）`python3 L/doc-links.py`、`node tools/deploy-docs.mjs` 与 `L/readme-moved.py`。
- **日期规则**（P1b spec §2.3）：新写的测试不写与真实时钟比较的死日期（演练的“25 小时前”取运行时钟的相对值）。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（e2e 只用 `127.0.0.1` 的字面量，演练的接收端同）；Docker Hub 拉镜像的限流报主控（§15 B6）——本段要的两个镜像本机都在、不该拉；别的红先查根因。
- **CI 的余量**（`L/p7b-margin.py`，由 `p7a-margin.py` 改写，样本是 P7a 的五次绿的 CI：`A/ci-ci1`、`ci-ci1b`、`ci-ci2`、`ci-cifin`、`ci-main`，都在映像 20261129.29.1、没有慢映像的样本；两种估法取较大的；八成为停线；预检核过与原件相符，re-121 o4）：

| 作业 | 样本（秒） | 底（`draft-margin-dry`） | 本段的增量（估，依据） | 估计（`draft-margin-est`） |
|---|---|---|---|---|
| server (0) 作业 / bootstrap | 662–722 / 307.389–314.087 | 861（57.4%）/ 400（33.3%） | `server/configs` 两格毫秒级、`pool_test.go` 一格约 1–2 秒（`pgtest` 的空库）；按 3 秒 | 864（57.6%）/ 404（33.6%） |
| server (1) 作业 / bootstrap | 662–850 / 602.387–786.864 | 861（57.4%）/ 787（65.6%） | 0（本段不加 bootstrap 的测试） | 同底 |
| server (2) 作业 / bootstrap | 620–702 / 567.211–639.458 | 806（53.7%）/ 737（61.4%） | 0 | 同底 |
| web (1) | 453–687 | 770（51.3%） | `DD` 与自检约 0.3 秒、e2e 新文件的类型与 lint 约 1–2 秒；按 3 秒 × 1.7 | 775（51.7%） |
| web (2) | 424–637 | 721（48.1%） | 同上（最坏都落这一个） | 726（48.4%） |
| e2e (1) | 896–1281 | 1281（61.0%） | 0（默认套件不加故事，compose 的三条与演练在自己的配置） | 同底 |
| e2e (2) | 1049–1374 | 1374（65.4%） | 0 | 同底 |

  都在八成之下；最高是第 1 路的 bootstrap 65.6%（底，本段不加）与 e2e (2) 65.4%（main CI 49024631433 那一次，P7a 的最高）。**停法**：mid、T11 之后以本机的增量重算；分支 CI 1、2 与最终分支 CI 以实测重算（各作业、按映像）；任一作业或 bootstrap 过八成（`p7b-margin.py` exit 1）即停、写成负责人的问题，不自行改分路、期限或作业结构。检查运行有自己的期限（`check` 30 分钟），P7a 实测至多 175 秒，本段不改它的步骤。

### 2.14 被碰到的已有测试与入口（总表）

逐个点名；别的断言要变，先停下报告。

| 处 | 改法 | Task |
|---|---|---|
| `SR7a`、P7a spec 的状态行与 §4、P7a plan 的抬头、`D:526` | 回填与勾（条文不改） | T1 |
| `SV/platform/postgres/pool_test.go` | 加一个测试函数；已有的 `TestPoolForcesListRuntimeParams` 不改 | T3 |
| `server/configs/config.yaml`、`SV/platform/config/config.go` 的 `LogValue` | 只在 T3 的守卫今天红时补缺的那一项（起草：不缺） | T3 |
| `README.md`“部署”一节（`:149-243`） | 重排为六个小节，原有的 24 条（76 个非空行）逐行不改、依次进“运维”；加安装、升级、备份与恢复（单个程序与 compose 的两块各一对标记）、配置参考与“运维”的四条；“签名密钥”一条末尾另加一段；没人跑的代码块前一行 `<!-- unrun: <名> -->` | T4、T5、T9、T10 |
| `README.md`“维护” | 加一句：改默认版本时同一个提交加发布说明 | T12 |
| `Makefile` 的 `lint-web` 与它的说明 | 加 `DD` 的两行 | T4 |
| `knip.jsonc` | `entry` 加 `tools/deploy-docs.mjs`、注释半句 | T4 |
| `tools/parity-read.mjs` | `:25` 的 `READ` 加 `composeTest`（T6，仍一行）、`drillTest`（T8，oxfmt 拆成一项一行，347 → 356 行）；`:28-29` 的注释照实 | T6、T8 |
| `TP` 的 K14、K15 | K14 先改 `lacks: ["page"]`、再进 `pairs`；K15 改命令行类、去掉 `until` | T6、T7、T11 |
| `E/playwright.config.ts` | 顶层 `testIgnore`（`m8-pages` 继承它）与 `chromium` 的 `testIgnore` 加 compose 三条的正则；默认套件与 `m8-pages` 的名单不变 | T6 |
| `E/playwright.m5-slow.config.ts` | 加 `testMatch: /drills\/f1-[\w-]+\.spec\.ts$/`；它的名单不变（`L/t2-m5slow-total.txt`） | T8 |
| `E/package.json` | 加 `test:release-compose`、`test:release-drill` | T6、T8 |
| `EF/server.ts` | `NerveOptions` 加可选的 `program`（不给仍是 `bin/nerve`），`runNerve`、`startNerve` 用它；已有的调用不改 | T8 |
| `EA/webhook.ts`、`EF/webhook.ts`、`EF/db.ts`、`EF/host-port.ts`、`EF/storage.ts` | 只导入、不改 | T6–T11 |

### 2.15 文档、检查点 1 与分支 CI 2（T13；Step 1–3 实现代理，Step 4–5 主控）

- **设计**（行内改，`wc -l D` 不变，`L/t13-design-lines.txt`）：§8.2 `:313` 引的 `README.md:195-200` 与 §8.6 `:341` 引的 `:261`、`:265` 照 README 今天的行改；§8.3、§8.4 里实施与写法不同的照实（例如演练的 Postgres、两个容器、原件的目录、compose 的备份与恢复）；§12 `:460` 链本段的记录；§14 `:527` 写本段的状态。
- **交接**（各加“处理结果（M8/P7b）”，结果与证据，照前几段的写法；七行之外另两处）：`handoffs/M2-closeout.md` §3（M2-3：镜像的 `NERVE_ENV=prod` 与 compose 的 45 秒是 P7a 的；库重启与两个角色的核对是演练的 `deployment-checks`，原件在哪；本节关闭）；`handoffs/M4-closeout.md` M8-03（M4-03：非 owner/runtime、locale、中英文搜索、恢复之后的搜索、连接参数的 Go 一格都有原件；**回滚即恢复，演练证过；升级一项没有可升的旧版，转 v0.1.1 的发布清单，本条在那时关闭**（re-121 m14））与 M8-02 的“继续（P7b）”（README“运维”的 Webhook 出站一条；关闭）；`handoffs/M5-closeout.md` M5-M8-01、-02、-03（关闭）与 -06 的前两条（发布说明，M5-06a；这一条的其余照 `D` 附录 A 的去向）；`handoffs/M7-closeout.md` M7-M8-01 的保留期一行（`handoffs/M7-closeout.md:22`，即 M7-M8-01.1：维持不设保留期，增长估计在 README；这一条的其余在 P8）。
- `SR` §1–§8（§2 的表末写“段间交来、本段的去处”；§4.5 写 compose 的三条、§4.6、§4.7 写演练的三条各步的秒数与原件的文件名；§5 含检查运行；§6 余量；§7 照 §5）。
- 检查点 1 与分支 CI 2：照 §2.13。

## 3. 局部裁定

- **R1 设计的内联修订**（`D` 773 行不变；起草与修订的提交）：`:319` 的“由规则清单改为三段步骤”写成“由规则清单改为安装、升级、备份与恢复三段步骤与一张配置参考，现有的规则留作‘运维’”（与 §13 `:499` 的“安装、升级、备份三段”一致）；`:322` 的配置参考句末加 README 的键表与两层机械检查；`:329` 的演练加 P7b 的做法（compose 的 Postgres、两个服务器、两个角色、三条与原件、compose 的备份与恢复另一条、P8 在 Linux runner 上以发布物各跑一次）；`:460` 的 P7b 一行链本 spec 与 plan；`:461` 的 P7c 一行加“K14 与演练上 runner 的机制”；`:462` 的 P8 一行在“演练”处加负责人 2026-12-13 的硬条件；`:527` 写“进行中”。都是行内的句子，没有新行。
- **R2 README 的结构与长度**：六个小节，步骤在前、规则在后；原有的规则逐行不改（它们被 compose 的注释、各段的记录与交接以名字引用；`L/readme-moved.py` 与 D3 守）。README 是文档，不按 400 行拆（plan 的 Global Constraints 写明例外，与 P7a 的 `keywords.json`、设计同），目标 ≤ 460 行（起草 265；安装约 35、单个程序约 25、升级约 10、备份与恢复约 45——含 compose 的块、配置参考约 25、运维新四条约 15；预检 o3 认可这样的长度）；`t5-readme-lines`、`t9-readme-lines`、`t10-readme-lines` 记数，过 480 停下报告主控。不另开 `docs/deploy.md`：K14、compose 与冒烟的注释都以“README”为准（`D:45`、`deploy/compose.yaml:2`）。
- **R3 配置参考是 `config.yaml`，守卫分两层**：设计定 `config.yaml` 是全部配置项与默认值的清单（`D:322`、总体设计 §6.8），README 不抄默认值（两处写会走散），只给按节的键表、读法与它在标签下的地址。结构体只有 Go 读得到（反射），README 只有 Node 方便读（`make lint-web` 已有 `yaml`）：Go 守“结构体 = `config.yaml` = 启动日志”（`server/configs`，第 0 路），Node 守“README 的表 = `config.yaml`”“README 的安装步骤（依次）= compose、`Dockerfile`”“compose 注释里的 README 条目名在 README 里”“发布说明”（`DD`，`make lint-web`）。两层都进仓库与 CI（P7a 整审 I2 的教训）。没有新依赖。预检 o2 认可这满足 M5-M8-02。
- **R4 compose 的三条**：在 compose 上照 README 原样起（不加 override、不开库的端口），库经 `docker compose exec … psql` 读；要本机先建镜像，所以在自己的配置 `test:release-compose`、不进默认套件与 CI（负责人 Q1 = (A)）；进 `pairs` 有先例——P6 spec R3（`:253`）：“默认配置之外而在 `ES/` 的……算：它们是故事，P8 的发布前清单把全部页面配置跑一次”，F18 就在 `pairs` 里（re-121 o1）；只在 Chromium（页面版测的是登录与新手引导建工作区，三个引擎都由已有的故事盖着；每多一个引擎多起一套 compose）；本机 Docker Desktop 的挂载不保留属主，密钥改 `0644` 并在报告里写明（P7a R9），Linux 且 `sudo -n` 可用时从 README 取 `chmod 600` 与 `sudo chown` 两行、照 README 的次序（先 600 后 `chown`，re-122 重要 2）执行。夹具在运行时读 README 的标记核它执行的命令依次都在那里（每条第一处出现的位置），compose 的备份与恢复块逐字执行；CI 上由 `DD` 的 D2、D5、D6 再核一层。
- **R5 K15 归“命令行”**：备份与恢复是运维的命令，没有页面也不是一个接口；演练放 `e2e/drills/`（不算版本），K15 在 `TP` 以命令行类、`lacks` 两版登记，去掉 `until`（P6 的允许类别）。故事标题的读法照 `tools/parity-read.mjs` 的两类（§2.8），只避开那两类，不必避开别的字面量。
- **R6 演练用 compose 的 Postgres，不用 e2e 的 18.6**：部署要核的是发出去的那一个（`postgres:18.7` 按摘要、`--locale=C.UTF-8`），e2e 与 Go 的测试库是 `postgres:18.6` 的默认 `en_US.utf8`，中英文搜索在后者上已由 I18 等故事测着；`C.UTF-8` 上的搜索与折叠今天没有任何证据（M4-03 要的正是它）。恢复到第二个容器（新的服务器）而不是同一个服务器的新库：分用两个角色时全局对象要另存另恢复，只有新服务器才测得到。T2 的探针先比两种 locale 的行为（不比 locale 的名字），不同即停下报告（§7）。`C.UTF-8` 按码点排序：工作项列表已写死 `COLLATE "C"`，别处按库的默认排序的列表次序会与 e2e 里的不同，交 P7c 或 P8 的全应用核验看一眼（re-121 o10）。
- **R7 清理的一格以“恢复一天之后”模拟**：`asset.cleanup` 只删比运行时钟早 24 小时以上、没有行引用的对象（`cleanup_inventory.go:30`、`:46`，本地存储按文件的修改时刻），刚恢复的文件都“新”，清理什么也不做、那一句就是空的；把恢复出的文件的修改时刻拨回 25 小时（备份隔天才恢复的样子），诱饵是库的备份之后才上传的 X（README 讲的“库之后拷的文件”里没有行的那一种）。清理由 nerve 起时的那一次跑（`RunOnStart`），不另加触发的入口；第 7 步先核清理、第 8 步才读回，所以清理的变异红在第 7 步（re-121 m2）。
- **R8 “接收端暂不回答”以 503 造，基数取原实例停下那一刻**：`D:329` 要的是“留一个排着的重试”；答 503 立刻失败、排下一次（prod 的第一个间隔 1 分钟，给备份留出约 54 秒的窗口），不回答要等 10 秒的期限、结果相同。X 是工作项的附件（README 讲的正是这一种），它带起一次 `issue.updated`、原实例照投，所以接收端的基数 `n` 取停下 A 那一刻（应为 2），之后各步都比 `n`（re-121 I2 ①）。总开关关着时补链在启动时与此后每 10 秒把**全部**待投的行删掉、不看到期（`WH/app/relink.go:69-72`、`chains.sql:159-170`），所以第 5 步等的是“那一刻与 B 上第一次完成的补链的较晚者再加两个补链的间隔”（B 当选之后补链才跑，re-122 o1）；它的变异只让排干与补链当作开着（`WH/module.go` 两处），第 4 步照过（re-121 I1）。
- **R9 连接参数以 Go 的一格核**：从库外读不到 nerve 自己会话的设置；“部署没有覆盖”能被部署者改的只有库、角色与服务器的设置，PostgreSQL 先套它们、再套启动包的参数（`RuntimeParams`）；§2.3 的一格以 `pg_settings.source` 作对照（不经池的连接上 `database`、`database user`，池的连接上 `client`），起草的探针 `draft2-pg-source-locale` 在 18.7 上读到了这三种；演练记服务器的默认值作原件。
- **R10 升级与回退**：v0.1.0 是第一个发布，没有可升的旧版；本段的证据是恢复出的库上 `migrate up` 什么也不做、`migrate status` 全部已应用，与“不支持降级、回退靠恢复”的 README 一句（演练就是那一次恢复）；`nerve migrate down` 是开发用的，README 点名；M4-03 的“升级”一项转 v0.1.1 的发布清单、在那时关闭（re-121 m14）。告知负责人。
- **R11 通知表维持不设保留期**：`D` 附录 A `:736` 已定“照 Plane 不设保留期”，本段只把增长写实：每行字节照 P3a 的量法量（复制到 5 万行以上的同形表），每人每天的可通知写与收件人数是明说的假设、分档（re-121 m10）；估计若到“1000 个活跃账户一年超过 50 GB”量级，写进 §7 告知负责人，不自行改保留期（加保留期要迁移、清理任务与规模测试，是 v0 之后的事）。
- **R12 本段的 GitHub 验证**：`ci.yml` 不动；compose 的三条与演练不在 GitHub 上跑；`Makefile` 在 `RB` 的 `paths` 里，T4 之后的推送与合并起检查运行，检查的是没有变的发布物，照 P7a 核（两个 `check` 绿、制品数 0）。
- **R13 被测的程序与镜像经环境变量给**（负责人 Q1 的条件，re-121 I6）：本机是 macOS，`make build` 出的是 darwin 的构建，不是发布的 linux 静态程序；K14 用的是本机建的 linux/arm64 镜像（一种架构）。为了 P8 能在 Linux runner 上以发布物跑同样的测试，演练收 `NERVE_RELEASE_PROGRAM`（默认 `bin/nerve`）、compose 的三条收 `NERVE_RELEASE_IMAGE`（默认 `nerve:<NERVE_VERSION>-<本机架构>`）；本段的 `extra-release.sh` 走默认，P8 给候选。README 写给 Linux 部署者的那条路（先 600 后 `chown 65532` 的密钥经 compose 挂入、`sudo cp -p` 的密钥备份、`--volumes-from` 的 `tar` 保留 65532 的属主、Compose 2.x 的 `up -d --wait`）在 P8 的那一次第一次被执行——夹具在 Linux 上照 README 的原文与次序跑这几行，所以那一次真走 README 的路（re-122 重要 2）。**硬条件覆盖 compose 的三条与演练**（主控按 re-122 m6 定）。红在只有 Linux 才走的路上时分清两种：夹具自己的毛病（例如它的 Linux 分支）由主控修；README 或 compose 的毛病是发出去的部署的改动，报负责人（§7）。
- **R14 compose 的备份与恢复由第三条照 README 逐字跑，命令里不写卷名**（re-121 I5 ①；re-122 重要 1，主控定 `--volumes-from`）：示例 compose 是 README 的第一条安装路、也是负责人冒烟最可能照着走的，它的备份与恢复（卷名、只起 `db`、往已初始化的空库里恢复、`x-nerve` 的那一行）是这一节最容易写错的几条；演练跑的是“单个程序、两个角色”的一路，不盖它。第三条放在 `test:release-compose`（同一个夹具、同一个镜像），不进 `pairs`、不带故事编号；原项目在恢复之前 `down -v`，读回只能来自备份，同一时刻只有一套 compose。卷名随项目名变，写死的卷名在夹具的项目名下从不被执行、写错了是悄悄的空备份；`--volumes-from` 借 `nerve` 容器的挂载，与项目名无关，README 的块就能逐字执行（夹具只设工作目录与 `COMPOSE_PROJECT_NAME`）。“谁跑哪一条”的对照放进 `DD`（D6），不只在台账里。

## 4. 验收标准

- [ ] A1 T1：`SR7a` 的状态、§9.4 末与 §9.5，数与 `A` 的原件相符；P7a spec 的 A1–A14 勾上并带出处（A14 带 Firefox 的环境例外，引 `SR7a` §9.4），spec 与 plan 的抬头；`D:526`；`SR` 骨架；`doc-links`、表格过。
- [ ] A2 T2：基线各收据（默认 640 条、`m5-slow` 2 条、`m8-pages` 48 条、两个镜像在、两种 locale 的行为相同、余量的底、`rb-expected` 的预估、README 的 76 行）；检查点 0 全 0。
- [ ] A3 T3：`reference_test.go` 两格与连接参数一格（`pg_settings.source` 的对照）；今天 103 个键三处相同；四个变异各红在自己那一句。
- [ ] A4 T4：README 的安装两小节（密钥先 600 后 `chown`）与配置参考（17 行）；`DD` 的 D1、D2（每条第一处的依次、`--wait`、`.env`、三样核对）、D3（compose 与 `Dockerfile` 的 6 处）与样本自检；十一个变异；`make lint-web` 跑它；原有的 76 行逐字在。
- [ ] A5 T5：升级与运维的四条；`t5-growth` 的每行字节（同形表 5 万行以上）与假设分档的一年估计写进 README；`doc-links`；76 行仍在。
- [ ] A6 T6：`EF/compose.ts`（只导出 `composeTest`）、`EA/deployment.ts`、K14 (API)、`test:release-compose`、`TP` 的 K14 `lacks: ["page"]`；默认套件 640、`m8-pages` 48 不变；四个变异各红在自己那一步；提交上 `make lint-web` 绿。
- [ ] A7 T7：K14 (page)；`TP` 的 K14 进 `pairs`（17 对）；两个变异；两条在本机过；mid 全过。
- [ ] A8 T8：两个演练的夹具（`NERVE_RELEASE_PROGRAM`、`EF/server.ts` 的 `program`）、`test:release-drill`、`m5-slow` 的 `testMatch`（名单不变）、部署核对的四步（服务角色、库重启的“至少两行”、locale 与折叠与搜索、原件）；四个变异。
- [ ] A9 T9：K15 主条的十步与 README“备份与恢复”的通用与单个程序的部分（`single-backup` 标记，演练的夹具核它）；§2.9 表里的九个变异各红在自己那一句、没有只靠竞态的。
- [ ] A10 T10：compose 的备份与恢复一条（README 的 compose 块逐字执行、`--volumes-from`、停了再起）与 README 的 compose 块；`DD` 的 D5、D6；八个变异。
- [ ] A11 T11：K15 换了密钥的四步；`TP` 的 K15；三个变异；三条演练都过、三份原件。
- [ ] A12 T12：`docs/release-notes/v0.1.0.md` 的七节、没有相对链接、第 6 节含每个 `unrun` 的名字与来源；D4 与四个变异；README“维护”一句。
- [ ] A13 T13：`D` 照实、交接的处理结果（七行与 M4 M8-02 的继续；M4-03 的升级一项转 v0.1.1）、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核十九项与 `extra-release.sh`；合并之后 main CI 与 main 上的检查运行绿、制品数 0；`SR` §9 写全。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：`SR7a` §9.4 末、§9.5、`D:526`、P7a spec §4 → §2.1。`SR7a` §7“给 P7b”：K14 的两版 → §2.6、§2.7；`docs/release-notes/v<X.Y.Z>.md` → §2.12；README 引 `deploy/compose.yaml`、`make dist` 的包与 `nerve healthcheck` → §2.4；P6 记录的“给负责人一份本机运行与冒烟的指引”→ README“安装（示例 compose）”（本机试跑即这一条，Docker Desktop 的属主一句在内）；“前指的几句”（`deploy/compose.yaml:2`、`deploy/smoke.sh:22`、`:359`）→ README 写实，三处不改（改 `deploy/` 会起检查运行而没有收益）；T9 核实的三件（`up -d --wait`、`run --rm -T` 不重跑 `migrate`、口令策略）→ §2.4 第 4、5 步。
- **给 P7c**：**K14 与演练怎样上 Linux runner**（负责人 2026-12-13 对 Q1 的条件）：在改 `RB`（接内存实测的作业）时一并定——并进 `check`、或只在手动触发时跑——届时再问负责人；输入是发布物：`NERVE_RELEASE_IMAGE` 给 `make image` 的那一个、`NERVE_RELEASE_PROGRAM` 给包里 linux 的 `nerve`（§3 R13）；接口版、compose 的备份与恢复与演练不要浏览器、页面版要；testcontainers 的回收器镜像要从 Docker Hub 拉（§15 B6 的限流，预检 §5）。**本段一次也没有执行过的 Linux 分支**（re-122 m6）：K14 夹具照 README 的 `chmod 600` 与 `sudo -n chown 65532:65532` 两行；T10 的 `sudo -n cp -p` 密钥备份与第二个项目以字节重写、`chmod`、`chown` 的密钥；`--volumes-from` 的 `tar` 在 Linux 的卷上保留 65532 的属主。第一次在 runner 上跑时照实回填，夹具的毛病主控修，README 与 compose 的报负责人。`instance.source_url` 加进 `config.yaml` 与结构体时由 §2.3 的守卫守，README 的配置参考表（`instance` 一行或已有节的一格）由 `DD` 守——两处都要改；内存实测的配置照本段的 README 写（compose 或镜像）；K13 (page)；`C.UTF-8` 下按库的默认排序的列表（§3 R6）。
- **给 P8**：**硬条件（负责人 2026-12-13；覆盖三条是主控按 re-122 m6 定的）：compose 的三条（K14 的接口版与页面版、compose 的备份与恢复）与演练各在 Linux runner 上以发布候选的 linux 程序与镜像跑通至少一次**，原件进发布记录（M5-M8-05 的清单加这两行）；README 的 Linux 路（先 600 后 `chown` 的密钥、`sudo cp -p` 的备份、`--volumes-from` 的属主、Compose 2.x 的 `--wait`）在那里第一次被执行，跑通之后 README 的“已在 Compose v5.8 上实测”一句补上实测过的 2.x；红在只有 Linux 才走的路上报负责人（§7）。发布前清单的三行照 P7a（`TP` 没有 `until`——到 P8 时只剩 K13、K16）；`test:m5-slow` 照 M5-M8-05 跑（它只取 F1）。
- **给收尾**：v0.1.1 时照 README 的“升级”做第一次版本到版本的升级，记进那一版的发布记录，M4-03 的“升级”一项在那时关闭（R10）；发布之后 README 的“安装”第 1 步“发布之前本机建镜像”的半句可去；`server/configs/config.yaml:93` 注释的“已排的投递到点即结束”与实际（关着起来即全部丢弃）不符，改成“启动后即丢弃、不补投”（re-121 m11；本段不改产品文件）；“改默认版本时同一个提交加发布说明”（D4 的绑定，README“维护”已写）。
- **v0 之后**：systemd 单元的样例没有运行过（发布说明“本版没有运行过的”）；多个 nerve 进程（`D` §11.3）；经出口代理的投递。

## 6. 与 Plane 的差异

产品的行为不变。README 的备份与 Plane 的做法不同（Plane 拷活库的目录且不含密钥，D28、D29，`D:24`）：写在 README 与发布说明，`docs/v0/plane-diff.md` 已有这一类时不另加；T13 以 `git grep -n 'D28\|备份' docs/v0/plane-diff.md` 核，没有即在“部署”一节加一行。

## 7. 给负责人

**须负责人决定**：
1. **Q1 K14 的两版与演练进不进 GitHub 上的运行？——已答（负责人 2026-12-13）：(A)**。P7b 不上 GitHub，只在本机的检查点跑；**P8 硬性要求 compose 的三条（主控按 re-122 m6 定为全部三条）与演练各在 Linux runner 上以发布物（linux 的程序与镜像，不是本机 darwin 的 `bin/nerve`）跑通至少一次**；怎样上 runner 等 P7c 改 `RB` 时定、届时再问负责人。由此本段的演练与 compose 的三条经环境变量收程序与镜像（§3 R13），§5 交 P7c、P8 的各有这一条。当时写给负责人的三支：(A) 不进（本机检查点与 P8；代价是 compose 或 README 的步骤坏了要到下一次本机检查点或 P8 才看到，且 README 写给 Linux 部署者的那条路与 amd64 的镜像在打标签之前只有 P8 那一次机会走通——re-121 I6 补的一句）；(B) 进 `RB` 的 `check`（每次检查运行约多 5–9 分钟，两种 runner 都要 `pnpm install`，回收器镜像要从 Docker Hub 拉，检查运行会因演练的时机红）；(C) `ci.yml` 加一个作业（每次推送多一个约 10–12 分钟的并行作业，是负责人说了不动的作业结构）。

**告知负责人**（随本段的报告以大白话写）：
- README 的“部署”改成照着做的六段，变长（约 265 → 460 行）；原有的规则一行没改，挪到“运维”。
- K14 的页面版只在 Chromium 跑（每多一个浏览器多起一整套 compose；登录与建工作区在三个浏览器里已有别的故事测着）。
- 版本之间的升级这一版测不了（v0.1.0 之前没有发布）；回退就是恢复升级之前的备份，演练测的正是恢复；第一次真实的升级在 v0.1.1。
- 通知表照 Plane 不设保留期，README 写了增长的估计：每行多大是量的，每人每天多少条、几个收件人是假设、分了几档（数在 T5 之后报）。
- 通知表增长的数（T5，R11）：每行 786.7 字节（照 P3a 的量法，复制成 50014 行的同形表），每份换新工作项 id 的变体 814.2 字节；按 814 字节与明说的假设，中档（每人每天 80 个可通知的写 × 3 个收件人）一年 100 个活跃账户约 7 GB、1000 个约 71 GB，过了 R11 的“1000 个活跃账户一年超过 50 GB”那一线（低档 20 × 3：1000 个约 18 GB；高档 80 × 10：约 240 GB）。v0 照设计附录 A `:736` 维持不设保留期：加保留期要迁移、清理任务与它的规模测试，是 v0 之后的事。
- `Makefile` 的 `lint-web` 加了文档的检查，改 `Makefile` 的推送会起发布物的检查运行（几分钟，不在 CI 的预算里）。
- 恢复演练与 compose 上的安装、备份恢复只在本机跑；本机是 macOS，演练跑的是本机 darwin 的程序，K14 跑的是本机建的 arm64 镜像；Linux 上以发布物的那一次在 P8（您定的硬条件）。
- 从备份恢复、先关着投递起来时，备份那一刻排着的 Webhook 投递会被丢弃、之后打开也不补发；这是 P2d 的既有行为，README 与发布说明现在写明。
- README 里示例 compose 的备份与恢复命令有一条测试逐字照着跑（备份、删掉原来的、在新项目里恢复、读回、停了再起）；命令里不写卷名（`--volumes-from`），卷名写错悄悄备份出空包的那种错就没有了。
- 密钥的两步改成先 `chmod 600`、再 `sudo chown 65532:65532`：反过来不是 root 的人第二步会报错；备份密钥要 `sudo cp -p`。
- README“部署”里每个代码块要么有测试照着跑、要么标明没人跑（例如 systemd 单元的样例），没人跑的都列进发布说明的“本版没有运行过的”；这个对照由 `make lint-web` 核。
- nerve 要直连 PostgreSQL：事务级的连接池代理（例如 PgBouncer 的 transaction 模式）会丢掉 nerve 设的两个连接参数、River 也要 `LISTEN`，不支持；README“支持的部署”一句写明（re-121 o8）。

**有条件才要负责人**（撞上才问，主控报）：T2 的探针里 `C.UTF-8` 与 `en_US.utf8` 的行为那几项不同（改 compose 的 locale 是发出去的部署的改动）；演练或 compose 的三条查出产品的毛病（停下，照“架构级、跨模块或意外的高风险”报）；README 过 480 行；任一作业或 bootstrap 在本段的 CI 上过八成；Docker Hub 拉镜像被限流；（P7c 或 P8）第一次在 runner 上跑 compose 的三条与演练时红在只有 Linux 才走的路上（密钥的属主与次序、`sudo cp -p`、`--volumes-from` 的属主、Compose 2.x 的 `--wait`），且是 README 或 compose 的毛病（夹具自己的毛病主控修，re-122 m6 ②）。

**规模**：13 个 Task（T1–T13；T13 的 Step 4–5 是主控的），在 16 之内，不拆段（预检：照 I5 ① 至多 13）。若实施中过 16（例如演练暴露要另插修根因的 Task），照“P7b1 文档与守卫（T1–T5、T12：回填、基线、配置的守卫、README、发布说明）与 P7b2 演练（T6–T11、T13：compose 的三条、演练、文档）”拆：P7b1 自成一段可合并（没有起容器的新测试），P7b2 以它的合并为基线。
