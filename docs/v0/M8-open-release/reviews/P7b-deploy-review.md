# M8 / P7b：部署文档与演练（阶段记录）

> 状态：待合并（2026-12-14）。T1–T12 做完，另有主控在 mid 红之后要的 K14 夹具修复（`694b8840`）与 T10 之前拆出的读的模块（`9ec7c00c`），都不另算 Task（§1 的表）；T13 的 Step 1–3 照台账写本记录 §1–§8、设计照实、spec 与 plan 改实、四份交接的处理结果、差异清单一行与 README 一句。检查点 0、mid（红一次，修根因之后 `mid2-` 过）全过；分支 CI 1（CI 49097480263 七个作业全绿，检查运行 49097480268 两个 `check` 绿、制品数 0）（§5）；检查点 1、分支 CI 2（49124942564）全绿；整分支审查（2 条重要）与修复轮 A、B、C、限定复审（可合并）、终检与最终分支 CI（49141813261）全绿（§9）；合并之后的几项由 P7c 的 T1 回填。T1 做完 P7a 的回填：P7a 阶段记录的状态行、§9 的引言、§9.4 的 Firefox 比较引 `cp1-base-ff.log` 与末尾的最终分支 CI（49021280240，检查运行 49021280209）、§9.5 的合并（`2c85c912`）、main CI（49024631433）、main 上的检查运行（49024631417，完成标记，制品数 0）与归档；P7a spec 的状态行、§4 的 A1–A14 勾上并带出处（A14 带本机 Firefox 的环境例外），P7a plan 的抬头；设计 §14 的 P7a 一行（`D:526`）完成；建本记录的骨架（§8 的 T1）。本段**不发布任何东西**、不改产品的行为（负责人 2026-12-12，spec §1）：没有标签、发布、推送的镜像与来源证明，`release.yml` 没有运行，`deploy/`、`.github/`、`web/` 与产品代码一行没改。
>
> - **文档**：[P7b spec](../specs/P7b-deploy.md)、[P7b plan](../plans/P7b-deploy.md)，预检 [re-121](../../../reviews/re-121-M8P7b预检.md)（修正后可执行，严重 0、重要 6、次要 15、观察 10，逐条见 re-121 §6）与限定复核 [re-122](../../../reviews/re-122-M8P7b预检复核.md)（修正后可执行，严重 0、重要 2、次要 8、观察 7，逐条见 re-122 §7；没有第三轮复核）；负责人 2026-12-12 定发布的时机（不打标签、不建发布、不推镜像、不做来源证明、不改仓库设置、不请人建 Environment；设计 §12 的 P7b、P8 两行，§15 B4）、2026-12-13 答 spec §7 的 Q1（(A)：compose 的三条与演练在 P7b 只在本机跑，P8 硬性要求各在 Linux runner 上以发布物跑通至少一次，机制等 P7c）；主控的 Ruling（re-121 的 I1–I6、m1–m15 与 o1–o10，re-122 的重要 1——`--volumes-from`、重要 2——先 `chmod 600` 再 `sudo chown`、m6——P8 的硬条件覆盖三条、m7——单个程序的块加标记与 D6，与其余的次要、观察）都在 `PR`。
> - **基线与分支**：基线 main `2c85c912`（P7a 的合并，`2c85c912b5d98fcb50f022f179e911fa879752f3`，父 `12fae1b1`、`c0255588`，树与 `c0255588` 相同；main CI 49024631433 attempt 1 全绿，main 上的检查运行 49024631417 制品数 0），分支 `codex/m8-p7b`；设计的修订、spec 与 plan 的提交 `2912f69e`（起草，`2912f69e6044038054699f4fcd7a6205fc6b8a75`）、`d5b682d1`（re-121 的修正与负责人的 Q1，`d5b682d1999732e5b962a2ae2f4b646c594d2908`）、`670eb3ba`（re-122 的修正，`670eb3baf996f88b1176aa02897e72bccbbd706b`）。
> - **台账**：`.superpowers/sdd/M8-P7b-deploy/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行；演练的原件在台账的 `*-evidence/` 目录。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P7a 回填与 §8 的 T1；T2–T12 只写台账；T13 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、分支 CI 1 与 mid 在内）；检查点 1 与分支 CI 2 由主控（T13 的 Step 4–5）回填 §5、§6 留着的格（〔主控回填〕）；整分支审查、修复轮与复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、main 上的检查运行——本段的完成标记——与归档）照前几段的做法由下一段（P7c）的 T1 回填，连同设计 §14 的 P7b 一行。
> - **缩写**：同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`WH`、`L`、`PR`、`TP` = `tools/parity.json`、`RB` = `.github/workflows/release-build.yml`、`DD` = `tools/deploy-docs.mjs`、“compose” = `deploy/compose.yaml`、“检查运行”“演练”与“compose 的三条”）；`SR7a` = P7a 阶段记录 [P7a-release-review.md](P7a-release-review.md)，`A` = P7a 的归档台账。

## 1. 方法与范围

照 `D:460` 与 spec §1：README“部署”改为安装（示例 compose）→ 安装（单个程序）→ 升级 → 备份与恢复 → 配置参考 → 运维，原有的 24 条规则逐行进“运维”；配置参考的两层守卫（Go 的 `server/configs/reference_test.go`，`DD` 的 D1–D6 在 `make lint-web`）与连接参数的一格；K14 的接口版与页面版、compose 的备份与恢复（`test:release-compose`）；演练（`test:release-drill`：部署核对、K15 的备份与恢复、换了密钥）；第一份发布说明；另做 P7a 交来的 T1。

做法同 P7a：每个 Task 由主控派一个实现代理（简报 `L/implementer-brief.md`），照 plan 的步骤做，最后以明确的路径提交；台账只追加，每一条检查经 `L/run-check.py` 留收据（命令、秒数、exit、HEAD、输入前后的哈希），每一个变异经 `L/mutate.py`（旧串恰一处、跑完还原、`restored=yes`），作废的收据不删、以新标签重跑。主控在每个 Task 之后读台账与提交，写“T<n> 收”一行与它的 Ruling。T2 只出台账；检查点 0 在 T2 之后、分支 CI 1 在 T5 之后（分支第一次推送）、mid 在 T7 之后；mid 的 `release-compose` 红，主控查出根因（Docker Desktop 的文件共享，§5）、要 T6 的实现者以单独一个提交修夹具，之后 `mid2-` 过；T10 之前照 T4 收的裁定把 `DD` 读文件的部分单独拆出一个提交。T5 撞上一次“停下报告”（通知表的增长过了 R11 的线），主控照 R11 裁定续做（§3）。起容器的检查一次一套，自己的容器、卷、网络与 `os.tmpdir()` 下的目录每套之后数到 0，`docker volume ls` 的名单在 T3 起每个起容器的 Task 前后逐字节相同（T2 的探针留过匿名卷，§3）。本段没有加依赖、没有迁移、`deploy/` 与 `.github/` 一行没改、没有动 CI 的预算、期限与作业结构；对外没有任何请求（`gh` 只是主控取 CI 的只读调用）。

| Task | 做什么（spec 节） | 提交 | 文件，行 | 台账 |
|---|---|---|---|---|
| 起草 | spec 与 plan；预检 re-121 的修正与负责人的 Q1；限定复核 re-122 的修正 | `2912f69e6044038054699f4fcd7a6205fc6b8a75`、`d5b682d1999732e5b962a2ae2f4b646c594d2908`、`670eb3baf996f88b1176aa02897e72bccbbd706b` | 3 +492 −5；4 +555 −242；4 +392 −104 | `PR:9–76` |
| T1 | P7a 的回填、本记录的骨架（§2.1） | `232b4b72261a7e52fec89a3c8e3721a3e1bf867c` | 5 +114 −26 | `PR:80–111` |
| T2 | 基线（只出台账，§2.2）；之后检查点 0（主控） | — | 0 | `PR:112–129` |
| T3 | 配置参考的 Go 守卫与连接参数的一格（§2.3） | `7f344b59412e59f4610fc0801b0a32e6e3fc9c16` | 2 +231 | `PR:133–157` |
| T4 | README 的安装与配置参考、`DD` 的 D1–D3（§2.4） | `faa6652092c1ab5fa0a652da726d94bc3bdbe429` | 5 +656 −4 | `PR:161–190` |
| T5 | README 的升级与运维四条、通知表的增长（§2.5）；之后分支 CI 1（主控） | `1110ee31233c872084686e0049f300b7fc7e0cf4` | 2 +36 −3 | `PR:194–217`、`:275` |
| T6 | K14 的夹具与接口版（§2.6） | `cff6e51df5175379659519f5897b47e3271ee73d` | 8 +447 −6 | `PR:221–249` |
| T7 | K14 的页面版与成对（§2.7）；之后 mid（主控） | `ed7608ea8d8459f570c6618241d313708abaa096` | 2 +62 −7 | `PR:253–278` |
| T6 的修复 | （mid 红之后，主控的裁定）K14 夹具的项目目录挪到 `os.tmpdir()` | `694b8840fdfecbfda8fe911a9c89bb0c95c4123d` | 1 +13 −3 | `PR:282–298` |
| T8 | 演练的夹具与部署核对（§2.8） | `25d5540b25a53c917a14849cdf163cef2692c02d` | 8 +765 −6 | `PR:302–331` |
| T9 | K15 的备份与恢复、README 的“备份与恢复”（§2.9） | `ef4f5c00d9cf79e6fe972d7bd55653fe6d15311e` | 4 +507 −5 | `PR:332–366` |
| T10 | 拆出读的模块；compose 的备份与恢复与 D5、D6（§2.10） | `9ec7c00c36c0b04f7039e9f99e85f68484040065`、`a6bd7b891a4b8b8cab22d5b35208ab1b80563ef6` | 2 +88 −70；7 +756 −248 | `PR:370–409` |
| T11 | K15 换了密钥、`TP` 的 K15（§2.11） | `5457c82244098f47b1780db66f4c5e9b2b8c9175` | 2 +167 −2 | `PR:413–437` |
| T12 | 发布说明与 D4、README“维护”一句（§2.12） | `160db074097cf5287406d253d964901f7a104a90` | 7 +280 −28 | `PR:441–466` |
| T13 | 本记录 §1–§8、设计照实、spec 与 plan 改实、四份交接、差异清单一行、README 一句（§2.15） | 本记录所在的提交 | 10 个文件 | `PR:470` 起 |

起草与 T1–T12（`2c85c912..160db074`，16 个提交，`t13-diff-totals`）：39 个文件 +4857 −55（新 25、改 14）。`docs/` 10 个 +1284 −33（新 6：re-121、re-122 的原文与 §6、§7，spec、plan、本记录的骨架、`docs/release-notes/v0.1.0.md`；改 4：设计、P7a 的 spec、plan 与记录）；`tools/` 6 个 +905 −11（新 4：`deploy-docs.mjs` 300、`deploy-docs-read.mjs` 131、`deploy-docs-notes.mjs` 115、`deploy-docs-samples.mjs` 344 行；改 2：`parity-read.mjs` 347 → 356、`parity.json` 310 → 305）；`e2e/` 18 个 +2233 −6（新 14：三个夹具 `compose.ts` 283、`compose-project.ts` 254、`drill.ts` 392、`drill-postgres.ts` 249，两个断言 `assert/deployment.ts` 76、`assert/backup.ts` 95，compose 的三条 44、60、93，演练三条 147、315、165，两个配置 18、21；改 4：`fixtures/server.ts`、`package.json`、`playwright.config.ts`、`playwright.m5-slow.config.ts`）；`server/` 2 个 +231（新 `configs/reference_test.go` 136；`platform/postgres/pool_test.go` 111 → 206）；根目录 3 个 +204 −5（`README.md` 265 → 460、`Makefile` 294 → 297、`knip.jsonc` 34 → 35）。`deploy/`、`.github/`、`web/`、`api/`、`server/migrations`、产品的 Go、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json`、锁文件、`pnpm-workspace.yaml`、两份 `go.mod`/`go.sum` 都没动；`package.json` 只有 `e2e/package.json` 加两行脚本（`L/t8-package-lines.txt`）。

## 2. 设计条目 → Task

| 条目 | 做法 | spec 节 / Task | 提交 | 验证 |
|---|---|---|---|---|
| P7a 交来的回填 | `SR7a` §9.4 末与 §9.5、`D:526`、P7a spec §4 的勾（A14 带本机 Firefox 的例外）；本记录的骨架 | §2.1 / T1 | `232b4b72` | `t1-p7a-numbers`、`t1-p7a-verify`、`t1-p7a-receipts`（278 张） |
| 基线 | 默认 640 / 221、`m5-slow` 2 / 1、`m8-pages` 48 / 8；Docker 与 Compose v5.8.1；两个留着的镜像；两种 locale 的行为；余量的底；`RB` 的 `paths` | §2.2 / T2 | — | `t2-*`；检查点 0 |
| M5-M8-02（配置参考与启动日志），M4-03（连接参数） | `reference_test.go` 两格（结构体 = `config.yaml` = 启动日志，103 个键）；`pool_test.go` 一格（`pg_settings.source` 对照） | §2.3 / T3 | `7f344b59` | 四个变异；CI 第 0 路 |
| §8.3 安装与配置参考；M2-3、M4-03、M5-M8-01 的部署要求 | README 的“安装（示例 compose）”“安装（单个程序）”“配置参考”；`DD` 的 D1–D3 | §2.4 / T4 | `faa66520` | 32 个样本、十一个变异；`make lint-web` |
| §8.3 升级与运维；M4-02 的继续、M7-M8-01.1、§3.4 的密钥对 Webhook | README 的“升级”与“运维”的四条；`t5-growth` 的每行字节与分档的假设 | §2.5 / T5 | `1110ee31` | `t5-growth`、`-2`；`readme-moved` |
| K14 的最后一句与两版（P7a R10） | `EF/compose.ts`（与拆出的 `compose-project.ts`）、`EA/deployment.ts` 的 `expectInstalled`；接口版、页面版；`TP` 的 K14 进 `pairs` | §2.6、§2.7 / T6、T7、T6 的修复 | `cff6e51d`、`ed7608ea`、`694b8840` | `test:release-compose`；六个变异；`tools/parity.mjs` |
| §8.4 的演练，M2-3、M4-03 的核对 | `EF/drill-postgres.ts`、`EF/drill.ts`；“部署核对”一条；`m5-slow` 只取 F1 | §2.8 / T8 | `25d5540b` | `test:release-drill`；四个变异 |
| K15 第 1、2 句；§8.4 的 README；M5-M8-03 | K15 的十步；README“备份与恢复”（`single-backup`） | §2.9 / T9 | `ef4f5c00` | 九个变异 |
| README 里 compose 的备份与恢复（re-121 I5），“谁跑哪一条”（re-122 m7） | 第三条 compose 测试逐字执行 README 的 `compose-backup` 块；D5、D6 | §2.10 / T10 | `9ec7c00c`、`a6bd7b89` | 八个变异 |
| K15 第 3 句 | 演练的“换了密钥”；`TP` 的 K15 归命令行 | §2.11 / T11 | `5457c822` | 三个变异 |
| §8.7 发布说明、M5-06a | `docs/release-notes/v0.1.0.md`；D4 | §2.12 / T12 | `160db074` | 63 个样本、四个变异 |
| 文档、检查点 1 | 本记录、`D` 照实、交接的处理结果 | §2.15 / T13 | 本记录所在的提交 | §8 的检查；检查点 1 与分支 CI 2（主控） |

**段间交来、本段的去处**（spec §5）：`SR7a` §9.4 末、§9.5、`D:526`、P7a spec §4 → T1（做完）。`SR7a` §7“给 P7b”：K14 的两版 → T6、T7（做完，K14 进 `pairs`）；`docs/release-notes/v<X.Y.Z>.md` → T12（`v0.1.0.md`）；README 引 `deploy/compose.yaml`、`make dist` 的包与 `nerve healthcheck` → T4（安装两小节）；P6 记录的“本机运行与冒烟的指引”→ README“安装（示例 compose）”（Docker Desktop 的属主一句在第 2 步）；前指的几句（`deploy/compose.yaml:2`、`deploy/smoke.sh:22`、`:359`）→ README 写实、三处不改，compose 的两句注释与 README 的措辞小有不同，交收尾（§7）；T9 核实的三件（`up -d --wait`、`run --rm -T` 不重跑 `migrate`、口令策略）→ 安装第 4、5 步。七行交接与 M4 M8-02 的继续 → §8 的 T13（M2-3、M4-02 的继续、M5-M8-01–03、M7-M8-01.1 关闭；M5-06a 的发布说明一半关闭；M4-03 的升级一项转 v0.1.1 的发布清单，本条在那时关闭）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T13 写），起草与预检的处置照 re-121 §6、re-122 §7 与 `PR` 里主控的 Ruling（负责人对 Q1 的回答与 P8 的硬条件，re-122 的三处主控裁定）。

- **起草、预检与负责人**（`PR:22–25`、`:57`、`:76`）：负责人 2026-12-13 的 Q1 (A)（compose 的三条与演练只在本机，P8 硬性要求各在 Linux runner 上以发布物跑通至少一次；程序与镜像经 `NERVE_RELEASE_PROGRAM`、`NERVE_RELEASE_IMAGE`）；主控对 re-121 的 I1–I6、m1–m15 全收、o1–o10 照收（o8 的直连 PostgreSQL 写进 README 与告知）；对 re-122 的：重要 1 取 `--volumes-from`（命令里不写卷名，D5 守）、重要 2 先 `chmod 600` 再 `sudo chown`（README、D2 与 K14 的夹具三处同序）、m6 P8 的硬条件覆盖 compose 的三条与演练、m7 单个程序的块加标记并以 D6 核“谁跑哪一条”。
- **T1**（P7a 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p7a-numbers.py`，照 `A/t1-p6-numbers.py` 改写），与 spec §2.1 起草核过的逐个相同，没有不符；档案 `t1-p7a-verify`（4222 个文件，清单的 sha256 同 spec）。spec §2.1 说 `A/progress.md` 末尾是“四条与 SR 回填收一条”，实为六行（“最终分支 CI（主控）”分推送之前与收两行），数相同。
  - 勾 P7a spec §4 之前，另以新台账脚本 `L/t1-p7a-receipts.py` 重读 `SR7a` 为 A1–A14 各项引的 278 张收据，exit 都与 `SR7a` 说的相同（`t1-p7a-receipts`）：检查与 GREEN 是 0，RED 与变异非 0、输入不变；`SR7a` 写明的例外照它——`t7-mut-sums` 存活、`t1-r3-before` 是 R3 之前的 18 处都过、`t6-diff-t6` 是比较的差（末一条 `diff` 两种架构只差第一行即 exit 1）、`cp1-m8-pages`、`cp1-ff-repro`、`fin-m8-pages` 是本机 Firefox（`SR7a` §9.4）。A14 的“检查点 1、终检全绿”照主控 2026-12-13 的 Ruling（`A/progress.md:659`）带本机 Firefox 的例外、引 `SR7a` §9.4。
  - 引文按所在文件自己的缩写写：`SR7a` 与 P7a spec 里 P7a 的台账是 `L`、台账的行是 `PR:<n>`、P7a 的记录在 spec 里是 `SR`，所以写 `PR:659`、`L/cp1-base-ff.log`，本段的脚本写“P7b 台账的 `t1-p7a-numbers`”。`SR7a` §9.5 的合并照台账写 `git merge --no-ff c0255588`（占位写的是 `codex/m8-p7a`，同一个提交）。
  - `SR7a` §9 的引言去掉“留着〔回填〕”的半句，“§5、§6 的〔主控回填〕”改写为“留给主控的几格”；`SR7a` §3 的 T1 引 `SR6` 那一处“〔主控回填〕”是 P6 的历史，不动。
- **T2 与检查点 0**（`PR:121–123`、`:128`）：locale 探针第一次的清理是 `docker rm -f`，postgres 镜像声明了 `VOLUME`，留下两个匿名卷——改 `docker rm -f -v` 重跑、核过是这一次的两个再删；起草者的探针也留了一个，主控删。主控裁定：此后凡起 postgres 镜像的探针与夹具一律连卷删或用具名卷，收尾核“本段的卷 0”（T3–T11 每个起容器的 Task 前后以 `docker volume ls` 的名单逐字节比）。
- **T3**（`PR:135–138`、`:147`、`:157`）：`structKeys` 只往 config 包自己的结构体里走（外来的结构体是一个键，免得没有 koanf 标签的键悄悄消失）；失败消息用英文（同这两个包的惯例）；连接参数一格在 `t.Cleanup` 里先 `RESET` 角色与库的设置；对照不符 `Fatalf`、断言不符 `Errorf`；`go test` 的变异不写 `bin/nerve`，之后不必 `make build`。两格今天都绿（103 / 103 / 104），`config.yaml`、`config.go` 没补。主控接受：连接参数一格跑在 pgtest 的 `postgres:18.6`，三种 `source` 与起草者在 18.7 上的探针相同。
- **T4**（`PR:184–185`、`:190`）：README 的“构建”一条不讲 `dist`、`image`，安装第 1 步直接写 `make dist`、`make image`；升级、备份两小节先各写一句今天成立的话；单个程序的三个代码块当时就带 `unrun`；样本不带文件前缀比较。主控裁定：① `DD` 已 297 行，T10、T12 加规则之前先拆（读文件与标记进 `tools/deploy-docs-read.mjs`，单独一个提交）；② compose 的两句注释与 README 的措辞小有不同，只是注释，交收尾（§7）。
- **T5**（`PR:197`、`:200`、`:205`、`:207`）：`notifications` 没有 `entity_name`（迁移 00049 删了它），改按收件人与 `sender` 分组；另一跑每份换新的工作项 id（814.2 字节，`(workspace_id, issue_id)` 一格不再被去重压低）。中档的估计过了 R11 的“1000 个活跃账户一年 50 GB”线，实现者照简报停下；主控照 R11 裁定 (a)：设计附录 A `:736` 已定不设保留期，写数、告知负责人（spec §7 加一条），不自行改保留期；升级的两块标 `unrun`。
- **T6**（`PR:222`、`:226–231`、`:249`）：派工写的 `e2e/actions/` 不存在，断言照 spec 写在 `EA/deployment.ts`；README 写 `.env` 的那一行也经 `sh -c` 照原文执行；给 compose 的环境去掉全部 `NERVE_*`、`COMPOSE_*`、只设 `COMPOSE_PROJECT_NAME`（compose 的变量只从 `.env` 来）；compose 三条的正则在默认配置里定义一次、导出 `composeStories`；密钥的 Linux 一支是 `process.platform === "linux"` 且 `sudo -n true`，否则 README 的 `chmod 600` 再 0644 并印偏离；夹具自己的期限 360 秒。
- **T7**（`PR:257–259`、`:274`）：建工作区选 “Just myself”（创建即结束新手引导）；照 F18 只核 `watchPage` 的四个数组（失败的接口请求、旧接口、CSP 违规、未处理的异常），不加 `expectQuietConsole`（主控：spec §2.7 只要前两样，F18 是生产部署的先例）；到首页以切换按钮写着工作区的名字与 `networkidle` 为准。
- **mid 与 T6 的修复**（`PR:276–278`、`:287`、`:293`、`:297`）：根因见 §5 的 mid 一行。主控裁定：K14 夹具的项目目录改为 `os.tmpdir()` 下 `mkdtemp`，收尾删掉，附件仍写 `info.outputPath`；此后凡要绑定挂载进容器的文件都放那里（T8–T10 照做）。修复的实现者另记：Linux 上删 65532 属主的密钥只要对目录有写权限（POSIX 的 unlink），不另加 `sudo -n rm`——没有实跑，P8 的 Linux 运行证；`up` 自己失败时收尾的 `pg_dump` 也报错、合成 `AggregateError`，主控裁定照现状（`up` 的错排第一）。
- **T8**（`PR:305–311`、`:321`、`:331`）：备份与恢复的步骤在本 Task 就写进 `EF/drill.ts`，以台账探针 `t8-probe-restore` 跑一次（恢复到原密钥与 `newKey` 两个服务器都通）；第 1 步在 `drill.step` 之内起 nerve（`t8-mut-grants-goose` 才红在第 1 步的 `/readyz`）；第 3 步三句用 `expect.soft`（标签一句在 `C` 下必红、中文两句照实记），原件的每步结局以 `info.errors` 的增减判（改后 `-2` 重跑）；“库起来的时刻”取 `pg_postmaster_start_time()`，30 秒的窗在 SQL 里以库的钟算；演练自建的 `Database` 每次查询开一条 `pg` 连接；`nerve users create` 以 `nerve_app` 跑。主控裁定：停库不到一秒、River 没有丢掉 leader——spec 只要“停了再起之后周期回来”，两次清理在重启之后完成即证；更长的停机（租约过期之后重新当选）不在本段，交 §7；`--locale=C` 之下 `中文` 两项的次序反了是 `C` 与 `C.UTF-8` 之别，记作观察。
- **T9**（`PR:334–337`、`:364`、`:366`）：
  - **“修改时刻拨回 25 小时”改为改每个对象 `meta.json` 的 `stored_at`**：本地存储给清理的 `ModifiedAt` 是上传时写入的 `stored_at`（`local/object.go:27`、`upload.go:77`），文件系统的修改时刻只有 `tmp/` 的清扫读；照 spec R7 拨文件的时刻，清理什么也不删。README 因此写“原样拷贝（`cp -a`）”而不写“保留修改时刻”。主控裁定 ①：接受，spec R7、§2.8、§2.9 第 4 步与设计里的说法由 T13 照实改（做了，见本节末）。
  - **第 1 步先等 A 当选时排的 `asset.cleanup` 完成**：第一次运行备份拍到它 `running`，恢复出的那一行按状态去重挡住 B 当选时的那一次（re-122 o2 的前提在演练里不自动成立）。主控裁定 ②：这是要写进文档的运维事实——备份时在跑的 River 任务恢复出来仍是 `running`，同名唯一的周期任务至多晚约一小时才再排、清理只会少删；README 的恢复一条加一句（T13 做了）、发布说明写明（T12），要不要在恢复步骤里改回 `available` 或缩短救援时间是 v0 之后的产品决定（§7）。
  - 夹具核 README `single-backup` 块的六条库命令依次在（spec 点名的五条加 `CREATE DATABASE nerve OWNER nerve`），拷文件、`chown`、`systemctl` 不逐字执行（主控 ③：D6 的表照此写“drill.ts 核次序”）；十步以 `drill.step` 命名、不像 `K15: …`；第 5、6 步的后几句并成一个 `toEqual`。两张作废的 RED（o2 的前提、我的期望把描述里的图算进附件）照记。
- **T10**（`PR:371–376`、`:385`、`:402`、`:405`、`:409`）：先拆（`9ec7c00c`：两种模式与出错、致命的输出与拆之前逐字节相同，`t10-split-same`）；`EF/compose.ts` 加第二个项目之后约 440 行，项目助手照职责搬进新 `EF/compose-project.ts`（`readmeSteps(name, steps)` 通用）；`restore` 夹具一个测试只许一次（`no-await-in-loop` 之后的改法，一次一套 compose）；D6 的表 `RUNNERS`：`install` 与 `compose-backup` → `e2e/fixtures/compose.ts`、`single-backup` → `e2e/fixtures/drill.ts`（核次序）。文件 7 个（plan 写 4–6）是两条裁定的结果。主控裁定：① D4 不塞进已 300 行的 `deploy-docs.mjs`，另成 `tools/deploy-docs-notes.mjs`；样本许到项目的 400 行上限（spec 写的 ≤ 300 是起草的目标）；② `knip.jsonc` 的注释补新模块（T12 做）；③ README 460、之后各加一句：过目标、离 480 远，接受。
- **T11**（`PR:415–416`、`:434`、`:437`）：故事七步（三步铺垫、四步照 spec 编号），铺垫一步另核两句前提（B 的密钥与备份的不同、总开关开着）；第 2 步先轮询到排干判过那一行，再断言接收端仍是基数、最后才是停用一句，三个变异因此只红在自己那一句。
- **T12**（`PR:442–443`、`:449–451`、`:460`、`:463–464`、`:466`）：D4 在 `tools/deploy-docs-notes.mjs`，`deploy-docs.mjs` 只多几行接线、守住 300 行（D6 的 `UNRUN` 正则挪进读的模块，大纲的每一行带它）；D4 的判法：缺说明报在 `Makefile` 那一行、七个二级标题只对 `v0.1.0.md`、第 6 节以整词提到每个 `unrun` 名、每份说明没有相对链接（只认 `http(s)://` 与 `#`）；说明的第三节下另加 `### 升级`（README `:235` 那一句有着落）；README“维护”的一句接在引言段里（460 不变）；`cp1-quick.sh` 的 knip 一项改读新的 `L/t12-knip-lines.txt`。文件 7 个、样本 344 行，主控接受；D4 不核绝对地址里的锚，主控交 T13：改 README 或设计的标题时照核说明里的十个锚（本段没有改标题）。
- **T13**（本 Task，`PR:470` 起）：
  - 照台账把 spec、plan 与设计里与实施不同的地方行内改实（行数都不变：spec 342、plan 205、设计 773）。**spec**：状态行一句；§2.4 的 `DD` 实施为三个模块（读的、规则、发布说明）与样本 344 行（许到 400）；§2.5 的分组是收件人与 `sender`（没有 `entity_name`）；§2.6 的项目目录在 `os.tmpdir()`（mid 的红与 `694b8840`）、`t6-mut-compose-migrate` 实测 125 秒；§2.8 的“保留修改时刻”、§2.9 第 4 步与 `t9-mut-no-age` 的“修改时刻”、README 一句的“保留修改时刻”、R7 的“本地存储按文件的修改时刻”都改为每个对象 `meta.json` 的 `stored_at`；§2.9 第 1 步加“先等 A 的 `asset.cleanup` 完成”；§2.12 的 D4 在 `deploy-docs-notes.mjs`；§2.13 的 `tools-scope` 加两个新模块、`knip-scope` 读 `L/t12-knip-lines.txt`；§2.15 引的 `handoffs/M7-closeout.md:22` 实为 `:21`（`:22` 是 `D:255` 的一行）。**plan**：抬头一句；Architecture 的两个新模块；mid 的一句（红与修复）；T10 的文件 7 个、T12 的 7 个、T13 的 10 个。**设计**：`:313` 引的 `README.md:195-200` 改为今天的 `:378-387`，并写 README 安装第 2 步（`:161-166`）先 `chmod 600` 再 `sudo chown` 与理由；`:328` 加两件恢复时的事实（排着的投递丢弃不补投、`running` 的任务至多晚约一小时）；`:329` 的 P7b 括注加“暂不回答”以 503 造、清理的一格拨的是 `stored_at`、停库不到一秒没有测租约过期；`:341` 的 `README.md:265`、`:261` 改为今天的 `:460`、`:456`；`:460` 的 P7b 一行与 `:527` 加本记录的链接，`:527` 写今天的状态。设计里原本没有写“文件的修改时刻”，没有要改的结构。
  - README“备份与恢复”的恢复一条末尾加一句（T9 收的 ②，措辞同发布说明的“至多晚约一小时…只会少删”），在原行内，460 行不变；没有改任何标题，发布说明的十个绝对锚不受影响。
  - spec §6 的核对（`git grep -n 'D28\|备份' docs/v0/plane-diff.md` 为空）要在“部署”一节加一行，差异清单没有“部署”一节：加在“四、行为差异”的表里、“Webhook 与调用日志的页面（M8/P4）”之后（Plane 的 `install.sh:588-605` 以 `docker cp` 拷活库的数据目录、不含 `plane.env` 的密钥）。
  - 交接文件里超过 400 行的 `handoffs/M7-closeout.md`（468 → 469）与 `docs/v0/plane-diff.md`（751 → 752）各多一行：前几段都在交接与差异清单里加过行，处理结果照各文件的写法（M7 的是缩进的子项），不塞进别的行。

## 4. 证据

### 4.1 P7a 交来的

**P7a 的回填**（T1，spec §2.1 第 1–3 项）：见 §8 的 T1 与 §3 的 T1。

### 4.2 基线

T2（spec §2.2，`PR:113–127`）：`t2-default-list` “Total: 640 tests in 221 files”、`t2-m5slow-list` “Total: 2 tests in 1 file”、`t2-m8pages-list` “Total: 48 tests in 8 files”（三个都只 `--list`，写进 `L/t2-*-total.txt`，之后各 Task 与快核照它比）；golangci-lint 2.13.2 已在 `L/bin`；本机 Docker 29.10.1（Docker Desktop 4.101.0，linux/arm64）、**Compose v5.8.1**、buildx v0.39.0（只读）；`t2-kept-images`：`64c8b0d31e4a` 与 `8ce6dd87e982` 的 Id 与 RepoDigests 恰是 compose `db` 一行与 `deploy/Dockerfile:7` 的摘要（本段不删、不拉）；README 265 行、`t2-readme-moved` 76 行 24 条；`t2-lint-web` 5.0 秒（`--web` 增量的底）。**locale 的探针**（`L/t2-locale-probe.sh`，`t2-locale-probe-2`）：compose 的 `--encoding=UTF8 --locale=C.UTF-8` 与镜像默认的 `en_US.utf8` 两个容器（都是 PostgreSQL 18.7），只记的 `datcollate`、`datctype`、`datlocprovider` 是 `C.UTF-8`/`C.UTF-8`/`c` 与 `en_US.utf8`/`en_US.utf8`/`c`；比的八项（`show_trgm` 三个、`similarity('中文词', '中文')` 0.4、`'中文词' ILIKE '%中文%'`、`lower('Ä')`、`upper('ä')`、`'Ä' ILIKE 'ä'`）两边逐字相同——不停。余量的底 `t2-margin-dry` 与 `draft-margin-dry` 逐字节相同（§6）；`t2-rb-paths`：`RB` 的 `paths` 16 项，plan 列的 42 个文件里恰 `Makefile` 合（T4 的推送起检查运行，之后不改它的不起）。检查点 0 见 §5。

### 4.3 配置参考的守卫

T3（spec §2.3、R3、R9，`PR:133–156`）：`server/configs/reference_test.go`（136 行，`package configs_test`）——`TestConfigYAMLListsEveryKey` 以 `reflect` 走 `config.Config` 的 `koanf` 标签、以 koanf 的 yaml 解析展平内嵌的 `config.yaml`，“103 keys in the Config struct, 103 in config.yaml”；`TestStartupLogNamesEveryKey` 把 `LogValue` 经 `slog.NewJSONHandler` 写一行展平，每个键恰以 `k` 或 `k_set` 出现，“103 keys in the Config struct, 104 names in the startup log (env included)”（`t3-go`，与起草的 `draft-config-keys` 相同）。`pool_test.go` 加 `TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings`（111 → 206 行）：`ALTER DATABASE <本测试的库> SET jit = on`、`ALTER ROLE <登录角色> IN DATABASE <本测试的库> SET plan_cache_mode = force_generic_plan`；对照的不经池连接读 `on`/`database`、`force_generic_plan`/`database user`，池的两条连接读 `off`/`client`、`force_custom_plan`/`client`（`t3-pool`）：**池守得住**，不是产品的毛病。两个包都在第 0 路（`t3-shard`）；分支 CI 1 的 server (0) 日志里 `ok … server/configs 0.016s`、`ok … platform/postgres 3.835s`。四个变异见 §4.9。

### 4.4 README

**结构与长度**（T4、T5、T9、T10、T12、T13；spec §2.4、§2.5、§2.9、§2.10、R2）：`## 部署` 是引言（支持的部署：一个进程连一个库、PostgreSQL 18 实测 18.7、UTF-8 的 locale、`pg_trgm` 与迁移的角色、两个角色、linux 的两种架构、本地或只实测 SeaweedFS 4.52 的 S3；nerve 直连 PostgreSQL、不支持事务级的连接池代理，re-121 o8）与六个小节：`### 安装（示例 compose）`（`install` 标记之间八步，`:159-193`）、`### 安装（单个程序）`（三个 `unrun` 块）、`### 升级`（两个 `unrun` 块，不支持降级、`nerve migrate down` 是开发用的）、`### 备份与恢复`（三条与 `single-backup`、`compose-backup` 两块）、`### 配置参考`（`config-reference` 标记之间 17 行、103 个键、8 个 `per_minute`/`burst` 的组）、`### 运维`（原有 24 条的 76 个非空行逐字、依次在，`readme-moved` 在 T4、T5、T9、T10、T12 各核一次；新加“只支持一个 nerve 进程连一个库”“通知表不设保留期”“Webhook 的出站”三条与“签名密钥”一条末尾另加的一段）。行数 265 → 387（T4）→ 419（T5）→ 442（T9）→ 460（T10）→ 460（T12，“维护”一句接在原行）→ 460（T13，恢复一条加一句，原行内）→ 465 → 469（修复轮 B：“端到端测试”加 M8 的发布验收运行一条，`## 部署` 里此后的行号各后移一行起；恢复的同机一段、两块的 `umask 077`、compose 恢复的关投递三行与注释），目标 460、停线 480。没人跑的五块：`single-database` `:200`、`single-install` `:209`、`systemd-unit` `:220`、`upgrade-compose` `:238`、`upgrade-single` `:245`（`t10-unrun-names`）。

**事实**（re-121、re-122 照收）：读 `pg_database` 的 `datcollate, datctype`（PostgreSQL 16 起没有 `SHOW lc_ctype`）；“已在 Compose v5.8 上实测”；密钥 `openssl genpkey` → `chmod 600` → `sudo chown 65532:65532` 与理由、之后备份要 `sudo cp -p`；Docker Desktop 的 `0644` 只在正文；`config.yaml` 不在发布物里、给标签下的地址；关着起来时排着的投递在当选之后的第一次补链（通常几秒，至多二十来秒）全部丢弃、不补投；全局对象的那一条 `role "postgres" already exists` 可以不管；指向生产的 Webhook 由各工作区的管理员改；备份时 `running` 的任务恢复之后至多晚约一小时（T13）。

**通知表的增长**（T5，R11，`PR:196–202`）：`t5-growth` 以 `mutate.py` 临时改 `EF/test.ts` 的收尾，跑 `h2-h4-notifications`、`h5-h7-notification-inbox` 两个文件（8 passed）后把留下的 17 行复制成 50014 行的同形表（`LIKE notifications INCLUDING ALL`）：786.7 字节/行（堆 522.2、九个索引 263.9；`data` 均 303.9）；`t5-growth-2` 每份另给新的工作项 id：814.2（只 `(workspace_id, issue_id)` 一格 7.4 → 34.9）。取 814，假设分三档（`t5-growth-table`）：20 × 3 一年 1000 个活跃账户约 18 GB；80 × 3 时 100 个约 7.1 GB、1000 个约 71 GB；80 × 10 时 1000 个约 238 GB。README 写取整的表、公式、明说的假设与自量的 SQL；spec §7 告知负责人一条。

**`DD`**（T4、T10、T12，`PR:162–188`、`:371–408`、`:442–458`）：`tools/deploy-docs.mjs`（规则 D1–D3、D5、D6 与入口，297 → 233 → 300 → 300 行）、`tools/deploy-docs-read.mjs`（读四份文件、标记、大纲、夹具与 `docker run`，82 → 124 → 131；修复轮 B 加 D5 的读法 `composeBackupOf`，154）、`tools/deploy-docs-notes.mjs`（D4，115）、`tools/deploy-docs-samples.mjs`（内存里的世界与样本，229 → 288 → 344 → 354；样本 32 → 46 → 63 → 66，修复轮 B 的三个是 D5 的关投递）；`make lint-web` 跑 `--self-check` 与真文件两种模式（`Makefile` 三行、`knip.jsonc` 的 `entry` 与注释）。真文件今天（`t13-deploy-docs`）：“config reference: 17 sections, 103 keys; install: 10 of 10 commands; 6 README names in comments; release notes: 1 in docs/release-notes, v0.1.0 for 0.1.0-dev, 5 unrun names; compose backup: 2 docker run on db's image; who runs: 3 runners, 5 unrun code blocks”，样本 63 个。

### 4.5 compose 的三条

**夹具**（T6、T10 与 T6 的修复，spec §2.6、§2.10、R4、R13、R14，`PR:221–248`、`:282–296`、`:370–407`）：`EF/compose.ts`（283 行，修复轮 B 之后 286；只导出 `composeTest`；`installed` 与 `restore` 两个夹具）与 `EF/compose-project.ts`（254 行，项目助手；修复轮 A 把读 README 标记块的一份挪进 `EF/readme.ts` 之后 204）。镜像取 `NERVE_RELEASE_IMAGE`，不给即 `nerve:<NERVE_VERSION>-<本机架构>`（默认与“不给即失败”都在夹具里，`--list` 不要它们）；本段的是 `make dist VERSION=0.0.0-local.1` 与 `make image ARCH=arm64` 建的本机镜像。项目 `nerve-p7b-compose-<8 位十六进制>`，项目目录是 `os.tmpdir()` 下 `mkdtemp` 的一个（mid 之后；放一份逐字节相同的 compose、`.env`、密钥），每次 compose 调用经一个包装（工作目录、`-p`、`COMPOSE_PROJECT_NAME`，环境里去掉别的 `NERVE_*`、`COMPOSE_*`），`down -v` 之前核前缀、之后数容器、卷、网络为 0。夹具运行时先读 README 的 `install`（与 `compose-backup`）块、核它执行的命令依次在（每条第一处），README 原文的命令行经 `sh -c` 执行（写 `.env` 的一行、`chmod 600 .env`、`up -d --wait`、`run --rm -T … users create`、安装之后三样核对只换端口、备份与恢复的块）。库经 `docker compose exec -T db psql`（参数是 psql 变量，比的列写 `::text`/`::int`）。**本机的偏离**（R4、P7a R9）：macOS 上密钥走 README 的 `chmod 600` 再 0644，每个项目印一句；备份一步的 `sudo cp -p` 不执行，夹具拷 `.env` 并以留着的字节写密钥——Linux 一支（README 两行照次序以 `sudo -n` 执行、第二个项目的密钥——修复轮 B 起照 README 的注释以 `sudo -n cp -p` 从备份拷，此前是 `chmod`/`sudo -n chown`、`--volumes-from` 的 `tar -p` 在 65532 属主的卷上）本机一次也没有走（§7）；修复轮 B 起本机恢复一步另印一句“the key written from its kept bytes, not by sudo cp -p from backup/”。

**三条**（`t10-release-compose-3`，提交的字节，“3 passed (41.9s)”，一个 worker 依次三套 compose）：
- **K14 (API)**（`ES/release/k14-compose-install-api.spec.ts`，44 行）：登录 200、建工作区 201、读回 `role` 20、`/instance` 的 `version`、`commit` 等于镜像的两个标签、日志的 `configuration loaded` 里 `env: prod`、`database.auto_migrate: false`、`auth.signup_enabled: false`，`expectInstalled`（一个有效账户、工作区与它的创建者、恰一个有效成员角色 20、`UTF8`/`C.UTF-8`/`c`、`server_version_num` ≥ 180000、已应用的最大迁移等于 `server/migrations/sql/` 里编号最大的）；测试体约 0.4 秒。
- **K14 (page)**（`k14-compose-install-page.spec.ts`，60 行）：生产镜像（prod 的 CSP）上登录、`/onboarding` 的资料一步 200、建工作区（Just myself）201、落到 `/installed`、切换按钮写着 Installed，F18 的四个数组都空，再 `expectInstalled`；约 1.5 秒。`TP` 的 K14 在 T6 的提交里是 `lacks: ["page"]`，T7 进 `pairs`（`deployment:expectInstalled`，17 对，`t7-parity`）。
- **compose 的备份与恢复**（`compose-backup-restore.spec.ts`，93 行，标题不带编号）：原项目登录、建工作区、项目、工作项与文本附件 → README 的 `compose-backup` 块逐字执行备份（`tar -tf` 的成员里有那个附件的 `./objects/<键>/data`）→ 原项目 `stop` 再 `down -v`（一次一套）→ 第二个项目只起 `db`、`pg_restore`、`docker compose create nerve`、解回、照 README 的注释在 `x-nerve` 加 `NERVE_WEBHOOK__DELIVERY_ENABLED: "false"` 再 `up -d --wait`（修复轮 B 起是 README 的命令：写同目录的 `compose.override.yaml` 再 `up -d --wait`，整审 M4；`/readyz` 200、日志 `delivery_enabled: false`）→ 读回工作项与附件的字节、`expectInstalled` → 去掉那一行、`up -d --wait`（修复轮 B 起 `rm compose.override.yaml && docker compose up -d --wait`；`true`）→ 安装第 8 步的 `stop`、`up -d --wait` → 再读回；约 18 秒。README 的块照原文全部走通，没有要报负责人的 README 或 compose 的毛病。修复轮 B（整审 I1、M3、M4、M5、O7）之后：备份的每一行接在 README 的 `umask 077` 之后、在同一个 sh 里执行，备份一行的 `--volumes-from "…:ro"` 在 Docker Desktop 上照收（`fxb-g1-release-compose`）；夹具的调用都不带 `-f`、环境里只有 `COMPOSE_PROJECT_NAME`，Compose 以默认的读法合并 `compose.override.yaml`（探针 `fxb-probe-override`：`nerve` 的 `environment` 逐键合并、`migrate` 不变）；`fxb-release-compose` 3 passed (41.7s)，变异 `fxb-mut-restore-off`（夹具不执行写那个文件的一行）→ 第 4 步的启动日志一句。修复轮 C（限定复审 N1、O1）：打开投递的一行单独成块、同机恢复改为在新目录的 `.env` 里另写项目名与端口（§7），`fxc-release-compose` 3 passed (41.7s)。

**D5、D6**（T10）：D5——`compose-backup` 标记恰一对，块里每个 `docker run` 的镜像等于 compose 的 `services.db.image`、只经 `--volumes-from`、不带点名卷的 `-v`/`--volume`/`--mount`，每处 `up` 带 `-d --wait`，`pg_restore` 之前只有 `docker compose up -d --wait db`，（修复轮 B）`pg_restore` 之后第一处起 nerve 的 `up` 之前有一行把 `NERVE_WEBHOOK__DELIVERY_ENABLED` 的 `false` 写进 `compose.override.yaml`（`fxb-red-self` → `fxb-deploy-docs-self`，`fxb-mut-d5-off`）；D6——四个步骤小节里每个代码块在三对标记之一之内或紧前一行是 `<!-- unrun: <名> -->`，表里每对标记的跑者以代码（不是注释）点名它。`extra-release.sh` 的 `release-compose` 一步今天约 43 秒。

### 4.6 演练与部署核对

**夹具**（T8，spec §2.8，`PR:302–330`）：`EF/drill-postgres.ts`（249 行）照 compose 的 `db` 一行（`postgres:18.7` 按摘要）与 `POSTGRES_INITDB_ARGS` 起 `nerve-p7b-drill-<随机>-<tag>`，`stop()`/`start()` 是 `docker stop`/`docker start` 同一个容器（testcontainers 的 `stop()` 连卷删，re-122 o4），自建合 `Database` 的对象（`EF/db.ts` 不改）；`EF/drill.ts`（392 行，导出 `drillTest`；修复轮 A 之后 369 行：读 README 标记块的通用读法挪进 `EF/readme.ts`，`compose-project.ts` 与它同用，整审 M7；`serve` 可带一个与起动并行的 `meanwhile(log)`）建 `nerve`（库的所有者，不是超级用户）、`nerve_runtime`、`nerve_app` 三个角色，`migrate up` 以 `nerve`、之后以它执行 `deploy/runtime-grants.sql`、`serve` 以 `nerve_app`；程序取 `NERVE_RELEASE_PROGRAM`，不给即 `bin/nerve`（`EF/server.ts` 的 `NerveOptions` 加可选的 `program`，已有的调用一处不改，`t8-server-readers-after-3`）；原件目录 `NERVE_DRILL_EVIDENCE` 必给。配置 `E/playwright.release-drill.config.ts`（21 行，`workers: 1`）、`test:release-drill`；`playwright.m5-slow.config.ts` 加 `testMatch: /drills\/f1-[\w-]+\.spec\.ts$/`，名单仍 “Total: 2 tests in 1 file”。

**部署核对**（`ED/deployment-checks.spec.ts`，147 行，修复轮 A 之后 214 行；`t8-release-drill-checks-2`、`t11-release-drill`、`fxa-release-drill`）：
1. **服务角色**（M2-3）：`/readyz` 200、完成的清理、`REINDEX INDEX CONCURRENTLY river_job_pkey` 以 `nerve_app` done、日志没有 `permission denied`。
2. **库重启**（M2-3）：`docker stop` → `/readyz` 503 → `docker start` → 200，nerve 没有退出。T8 时停库不到一秒、River 没有丢掉 leader（§3 的 T8）；修复轮 A（整审 I2）把它改为停 20 秒、过 River 的领导租约（15 秒：选举间隔 5 秒加 10 秒，River v0.47.0），库起来之后以库的钟核“停了 ≥ 20 秒”与“领导在库起来之后重新当选”（`river_leader.elected_at` 晚于 `pg_postmaster_start_time()`），原有的“30 秒内至少两行完成的清理”不变。`fxa-release-drill` 的原件：停之前库的钟 15:40:50.374，库起于 15:41:10.506（停 20.13 秒）；nerve 的日志（本机钟，换成 UTC）：52.3 起五次 `Error attempting reelection`，01.309 `Current leader stepping down because the reelection deadline elapsed`（停后约 11 秒），三次 `Error attempting to resign`，08.69、09.70 两次 `Error attempting to elect`，之后的一次在库起来之后当选（成功不记日志）；库起来之后完成的清理 id 9（建于 12.729、完成于 13.775）、id 17（14.729、14.782）——重新当选时的那一次与 2 秒的周期。
3. **locale、折叠与搜索**（M4-03）：`UTF8`、`C.UTF-8`、`C.UTF-8`、`c`；标签 `Ä` 201、`ä` 409 `project.label_name_taken`；搜 `中文` = [中文, 中文词]、`中文词` = [中文词]、`checklist` = [Deployment checklist]。
4. 原件另记服务器的 `jit on`、`plan_cache_mode auto`、PostgreSQL 18.7。
5. **库停着时起 nerve**（M2-3，M2 只读过代码的那一条，M2/P3b spec 附录 A 的 E1；修复轮 A，整审 I2）：停掉第 1 步的 nerve 与库，以 `serve(env, meanwhile)` 起新的 nerve、不等就绪：日志出现 `jobs did not start; trying again` 之后 `docker start` 库 → `/readyz` 200 → 库起来之后建的清理有一行完成 → 日志在重试之后有 `jobs started` → nerve 没有退出。`fxa-release-drill` 的原件：重试一行在 15:41:15.818（本机钟，`retry_in` 1 秒），库起于 15.984（库的钟），`jobs started` 在 16.828，清理 id 21 建于 18.069、完成于 18.077——River 的 `Start` 失败之后再 `Start` 成功，以真实的客户端走通。

原件 `deployment-checks.json`（修复轮 A 在 `L/fxa-evidence/`：五步 3.103、25.146、0.105、0.005、3.313 秒；最后一次是修复轮 B 的 `L/fxb-evidence/`：4.120、28.223、0.119、0.004、4.317 秒；检查点 1 的在 `L/cp1-drill-evidence/`；T8 至 T11 时四步，最后一次在 `L/t11-evidence/`：1.078、4.340、0.118、0.005 秒）。修复轮 A 的变异：`fxa-mut-retry-once`（`jobs.go` 的重试改成只试一次，只在本机、之后 `make build`）→ 第 5 步“库起来之后建的清理有一行完成”（0）；`fxa-mut-cleanup-interval`（重跑 `t8-mut-cleanup-interval`）→ 第 2 步的“至少两行”，如今是 1（重新当选时 `RunOnStart` 的那一次）。修复轮 C（限定复审 N3）补了第 2 步新一句的变异：`fxc-mut-short-outage`（`ED/deployment-checks.spec.ts` 的停库 20 秒改 3 秒）→ 第 2 步“the database down past River's lease, and River's leader elected after it came up”（`:126-129`；`electedAnew` 实为 false——3 秒没有过 15 秒的租约、领导一直是原来那个；`pastTheLease` 与同一个常量比、照过；之前的“至少两行”已过），restored=yes。**没有产品的毛病**。演练跑的是本机 darwin 的 `bin/nerve`（`0.1.0-dev`，原件记路径、sha256 与提交），Linux 与发布的程序在 P8。

### 4.7 K15

**备份与恢复**（T9，spec §2.9、R7、R8，`PR:332–365`；`ED/k15-backup-restore.spec.ts` 315 行（修复轮 A 之后 320）、`EA/backup.ts` 95 行）：十步照 spec 的表，时刻都取库的钟（`t_B` 是起 B 的 nerve 之前的 `SELECT now()`）。第 1 步先等 A 当选时排的 `asset.cleanup` 完成（§3 的 T9）；第 3 步备份之后上传 X、等它带起的 `issue.updated`（接收端共 2）与链收尾，停 A（离第 2 步的到期还有 58.5 秒）、删 A 的容器、A 的目录改名；第 4 步起之前读恢复出的库：恰一行待投、`attempts = 1`、`wake_at` 非空，`w` 1；文件拷到新目录、每个对象 `meta.json` 的 `stored_at` 减 25 小时；起 nerve 之前 X 的 `o-`、`u-` 两个对象在新目录里（修复轮 A，整审 M6：第 7 步“X 删了”的前提，与第 7 步同一个过滤，`fxa-red-m6-filter` 红在这一句；`t9-mut-order` 此后也红在这一句）；以 `NERVE_WEBHOOK__DELIVERY_ENABLED=false` 起（日志 `false`）。**恢复出的 River 行**（`t9-release-drill-all-2` 的原件，re-122 o1、o2）：`river_leader` 恰一行、是 A 的（选于 12:49:10.025、15 秒之后过期）；`river_job` 是 A 的 14 行（八种周期任务各 1 行 `completed`，`notification.fanout` 4 行 `completed`、1 行 `available`，`webhook.drain` 1 行 `completed`）；`t_B` 12:49:15.471，B 的第一行完成的 `webhook.relink` 完成于 30.487（`t_B` 之后 15.0 秒、A 的领导行过期之后 5.2 秒），B 的 `asset.cleanup` 同一刻排、30.498 完成；第 5 步等到 max(`next_attempt_at` 12:50:12.303, 那一次补链) + 20 秒。第 5–10 步：排着的没有发出（`webhook_deliveries` 0、`webhook_logs` 仍 `w`、接收端仍 `n` = 2）；`t_B` 之后建的 `webhook.drain` 0、写不排、ping 409；X 的 `o-`、`u-` 两个对象删了、第 1 步的六个都在；读回两个工作项、恰第 1 步的两个附件与三份字节、`secret_available: true`、每个定稿的 `file_assets` 行的对象都在、中英文搜索；打开之后接收端共 `n + 2`（`issue.updated`、`webhook.ping`）、以原密钥验签、`webhook_logs` `w + 2`。原件的数：全局对象 1440 字节、`nerve.dump` 302571、密钥 119、文件 8 个对象。第一次运行恢复出的是 `running` 的 `asset.cleanup`、`cleanup.expire_logs`、`cleanup.purge_deleted`、`webhook.relink` 与一行 `running` 的 `webhook.drain`（都是 A 的）——即 §3 T9 的 ②。

**换了密钥**（T11，spec §2.11，`PR:413–436`；`ED/k15-another-key.spec.ts` 165 行）：工作项在建 Webhook 之前建，基数取停 A 那一刻（0）；B 以新的一把密钥、总开关开着：列与取的 `secret_available` 都 `false`（PAT 照用）；改工作项之后 `t_B` 之后的一行 `webhook.drain` 完成、接收端 0、Webhook `false`/`secret_unavailable`（库与读同）；`regenerate-secret` 200、新的密钥、`true`/`true`/`null`；再改一次接收端恰一个 `issue.updated`，新密钥验签过、旧的不过。`TP` 的 K15 改为 `class: "command"`、`lacks: ["API", "page"]`、没有 `until`（`until` 恰 K13、K16，`t11-parity`）。

**三条一起**（`t11-release-drill`，98.9 秒，“3 passed (1.6m)”，原件 `L/t11-evidence/` 三份都 `passed`；此后检查点 1 的 `cp1-release-drill` 在 `L/cp1-drill-evidence/`，修复轮 A 的 `fxa-release-drill` 在 `L/fxa-evidence/`，修复轮 B 的 `fxb-release-drill`（127.3 秒，“3 passed (2.1m)”）在 `L/fxb-evidence/`，都三份 `passed`）：部署核对 6.9 秒；换了密钥 4.0 秒（七步 0.170、0.389、1.626、0.007、0.449、0.012、0.018）；备份与恢复 1.4 分（十步 3.286、0.144、0.669、1.646、78.858、0.032、0.016、0.056、0.111、0.060——第 5 步是等到期加两个补链间隔）。`extra-release.sh` 的 `release-drill` 一步今天约 100 秒。

### 4.8 发布说明

T12（spec §2.12，`PR:441–465`）：`docs/release-notes/v0.1.0.md`（74 行；修复轮 B、C 之后 76）七个二级标题依次是 这是什么、支持的部署、安装与升级（下有 `### 升级`）、备份与恢复、已知限制、本版没有运行过的、许可证与第三方；**没有相对链接**——指 README、`plane-diff`、设计、`compose.yaml`、`config.yaml`、`LICENSE`、`NOTICE` 的十个链接都是 `https://github.com/open-nerve/NerveProject/blob/v0.1.0/<路径>`，锚 `#安装示例-compose`、`#安装单个程序`、`#升级`、`#备份与恢复`、`#33-投递重试与停用` 当时对今天的文件核过都在（D4 不核绝对地址，§7）。**来源**（逐节，`PR:448`；行号是 T12 时的，交接文件的行此后随 T13 的处理结果后移）：① README `:3-7`、`:109`，`docs/v0/plane-diff.md:3`，`NOTICE:3`；② README `:151` 与“只支持一个 nerve 进程连一个库”、`release.yml` 的 `IMAGE` 与三个标签与两个 `tar.gz`、uid 65532、“S3 存储”、compose；③ README 的两个安装小节、“升级”、“配置参考”，spec R10；④ README“备份与恢复”、设计 `:125`、`WH/app/relink.go:69-72`、T9 收的 ②、“停机”；⑤ `handoffs/M5-closeout.md:88-89`（M5-06a）、设计 `:191` 与 README 的调用日志、设计 `:132`、`:133`、`:145` 与 `WH/app/drain.go:192-214`（十次出错后放弃、只有 ERROR，re-121 m11 点名的两条加粗）、设计 `:139-141` 与 README 的“签名密钥”“邀请链接”“本地文件存储”、S3、单进程、通知表（spec §7 的 T5 一条、设计附录 A `:736`）；⑥ R10、AWS 与别的 S3、README 的五个 `unrun`；⑦ README“版权”、`NOTICE`、`Makefile` 的 `dist`、`deploy/Dockerfile` 的 `/licenses`。**D4**（`tools/deploy-docs-notes.mjs`）：`Makefile` 的 `VERSION ?=` 去掉预发布段那一版的说明在；七个标题只对 `v0.1.0.md`；第 6 节以整词提到 README 的每个 `unrun` 名；每份说明没有相对链接。README“维护”的引言段写“开一版就开一份说明”。修复轮 B（整审 I1、M1、O9）加了三处：“备份与恢复”第二条的同机恢复半句（示例 compose 的项目名写死为 `nerve`、换目录不换项目；修复轮 C 起写成在新目录的 `.env` 里另写 `COMPOSE_PROJECT_NAME` 与 `NERVE_PORT`）；“已知限制”的一条：示例 compose 以 `C.UTF-8` 初始化、按码点排序，工作项列表写死 `COLLATE "C"`、不受影响；第 6 节的引言照实（“照着跑，或（单个程序的备份与恢复）按次序核对其中的库命令”）与单个程序的备份与恢复一条（库的几步以等价的命令做、核六条的次序，`umask`、拷文件与密钥、`chown`、读 `nerve.env`、关投递与 `systemctl` 几行没有照着运行过）。

### 4.9 各 Task 的 RED、GREEN 与变异

变异共 49 个（T3 4、T4 11、T6 4、T7 2、T8 4、T9 9、T10 8、T11 3、T12 4），都失败在 plan 的“性质与变异”表与 spec 写的那一步、那一句，`restored=yes`；没有存活、没有死在前一步的。以 `-2` 重跑、不另计的：`t8-mut-locale-2`（`drill.step` 改记 soft 的红之后）、`t9-mut-cleanup-refs-2`（第一次编不过、exit 2、作废）、`t10-mut-skip-files-2`（收尾改过之后再核失败的一路）、T12 的四个 `-2`（说明改了措辞之后）。改产品代码与 `deploy/`、`Makefile` 的变异只在本机、跑完还原，产品的之后都 `make build`（`git diff --quiet -- server deploy` 过）。另有 T6 的修复的 RED/GREEN（`t6fix-red` 改测试标题让 Playwright 删了重建 `e2e/test-results`：旧夹具红在 “bind source path does not exist”，新夹具同一条件过）。

| Task | RED | GREEN | 变异 → 失败处 |
|---|---|---|---|
| T3 | 无：今天就绿（三处 103 个键），以变异证 | `t3-go`、`t3-pool`、`t3-pkgs` | `yaml-key` → “clock.offset: in the Config struct, not in config.yaml”；`yaml-extra` → “log.color: in config.yaml, not in the Config struct”；`log-key` → “clock.offset: not in the startup log”；`pool-jit` → 池的两条连接 `jit = "on" from "database"` |
| T4 | `t4-red-self`（28 个不过的样本全红）、`t4-red-real`（exit 2：没有标记） | `t4-deploy-docs-self`（32）、`t4-deploy-docs`、`t4-readme-moved` | `d1-missing` → D1 点名 `server.addr_file`；`d1-bucket`、`self` → 样本；`d2-uid`、`-wait`、`-order`、`-keyorder`、`-env`、`-check` → D2 各点名那一处；`d3-ref`、`-dockerfile` → D3 点名“停止”“维修” |
| T6 | 无：测已有的行为 | `t6-k14-api` | `readme` → 夹具的 README 一步（次序，没起容器）；`compose-migrate` → `up --wait` 的 nerve unhealthy（125 秒）；`assert-role` → `expectInstalled` 的成员一句；`assert-locale` → 安装之后核对的 `pg_database` 一句 |
| T6 的修复 | `t6fix-red`（旧夹具：bind source path does not exist） | `t6fix-green`、`t6fix-release-compose` | — |
| T7 | 无 | `t7-release-compose`（2 passed） | `page-import` → `tools/parity.mjs` 的规则 6；`onboarding` → `expectInstalled` 的工作区一句 |
| T8 | 无 | `t8-release-drill-checks`、`-2` | `grants-maintain` → 第 1 步的 `REINDEX`（permission denied）；`grants-goose` → 第 1 步的 `/readyz`；`locale`（`-2`）→ 第 3 步的 locale 与标签两句；`cleanup-interval` → 第 2 步的“至少两行”（0；修复轮 A 之后 received 1：重新当选时启动的那一次清理，`fxa-mut-cleanup-interval`） |
| T9 | 两张作废（o2 的前提；把描述里的图算进附件） | `t9-release-drill-k15-3`、`-4`、`t9-release-drill-all-2` | `restore-on` → 第 4 步的日志；`order` → 第 8 步多了 X（修复轮 A 加了第 4 步的前提“X 的对象在 B 的目录里”之后红在第 4 步那一句，`fxa-mut-order`，主控照收）；`drain-on` → 第 5 步（接收端 n + 1、日志多一行）；`enqueue-off` → 第 6 步的 `webhook.drain` 一句；`no-reopen` → 第 10 步的 ping 409；`other-key` → 第 8 步的 `secret_available`；`verify-secret` → 第 10 步的验签；`cleanup-refs-2` → 第 7 步“第 1 步的每个对象都在”；`no-age` → 第 7 步“X 删了” |
| T10 | `t10-red-self`（12 个新样本判错） | `t10-split-same`、`t10-deploy-docs-self`（46）、`t10-release-compose-3`（3 passed） | `d5-volume`、`d5-image` → D5；`d6-unrun`、`d6-runner` → D6；`readme` → 夹具的 README 一步；`skip-files` → 第 5 步的附件字节（404）；`restore-on` → 第 4 步的日志；`db-first` → 第 4 步的 `pg_restore`（类型已在） |
| T11 | 无 | `t11-release-drill-key`、`t11-release-drill`（3 passed） | `available` → 第 1 步；`no-disable` → 第 2 步的停用一句；`reenable` → 第 3 步 |
| T12 | `t12-red-self`（15 个判错）、`t12-red-real`（D4 点名 `v0.1.0.md`） | `t12-deploy-docs-self-3`（63）、`t12-deploy-docs-2` | `heading` → 缺 `## 已知限制`；`version` → 点名 `v0.2.0.md`；`relative` → `:19` 的相对链接；`unrun` → 第 6 节缺 `systemd-unit`（README `:220`） |

T1、T2、T5、T13 不另加性质一级的守卫：T1 以 `A` 的原件重核，T2 只出台账，T5 的 README 由 D1、`doc-links` 与 `readme-moved` 守、每行字节是实测，T13 是文档。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（主控，T2 之后） | `232b4b72` | `sh L/gates.sh cp0` 九张收据都 exit 0、`inputs_unchanged`：`cp0-gen-check` 8.3 秒、`cp0-lint-go` 8.4、`cp0-test-shard0` 411.9、`-shard1` 495.6、`-shard2` 550.1、`cp0-lint-web` 3.8、`cp0-knip` 4.7、`cp0-test-web` 111.8、`cp0-build-e2e` 293.4（默认整套 640 passed，4.8 分）；bootstrap 278.428 / 489.436 / 543.895 秒（`/usr/bin/grep -H` 逐个文件读；879 个中的 224 / 303 / 352，名单 cksum 同 CI，18 个 CPU；`PR:129`） | — |
| 分支 CI 1（主控，T5 之后） | `1110ee31` | — | 推送之前 `rb-expected 2c85c912 → 1110ee31` 答 yes（`Makefile`，分支第一次推送）。CI 49097480263：attempt 1 七个作业 success，制品数 0；bootstrap 305.597 / 704.424 / 618.711 秒；web 345 个文件 / 3887 条与 345 / 3609；e2e 327 passed（18.6 分）与 318 passed（16.2 分）。检查运行 49097480268：两个 `check` success、`build` 与 `smoke` 跳过、**制品数 0**（`PR:275`） |
| mid（主控，T7 之后；T6 的修复在其中） | `ed7608ea`（门禁与第一次 `extra-release.sh`）、`694b8840`（`mid2-`） | `sh L/gates.sh mid` @ `ed7608ea` 九张都 exit 0：`mid-gen-check` 6.9、`mid-lint-go` 2.1、`-shard0` 428.8、`-shard1` 484.2、`-shard2` 545.9、`mid-lint-web` 3.9、`mid-knip` 2.5、`mid-test-web` 111.4、`mid-build-e2e` 291.4（640 passed，4.8 分）；bootstrap 294.933 / 478.393 / 539.436 秒。`sh L/extra-release.sh mid`：`mid-dist` 8.6、`mid-image-arm64` 2.5 都 exit 0，**`mid-release-compose` exit 1**（10.4 秒：K14 (API) 红、K14 (page) 过；演练的配置还没有，跳过）。**根因**（主控，systematic-debugging；`PR:277`）：`up -d --wait` 建 `migrate` 容器时 daemon 答 “invalid mount config for type "bind": bind source path does not exist: /host_mnt/…/e2e/test-results/…/compose/nerve-jwt.pem”，主机上那个文件在。Docker Desktop（4.101.0）的文件共享里，daemon 看过的目录被删了再建之后，它下面**新**的名字 daemon 看不见（10 秒之后仍看不见）；Playwright 每次运行开头删了重建 `e2e/test-results`，夹具把要绑定挂载的密钥放在 `info.outputPath("compose")` 之下，撞不撞看那个路径 daemon 先前见过没有。复现 `mid-vfs-probe`（`L/probes/vfs/stale-parent.sh`，六种情形：见过的名字与同名的再建 rc=0，被删了重建的父目录下新的名字 rc=1、10 秒之后仍 1，脚本开头删过的 `stable` 下新建的目录也 rc=1，`TMPDIR` 下 `mktemp -d` 的 rc=0）。不是产品与 README 的毛病，Linux 没有这层文件共享。**修**：T6 的修复 `694b8840`（RED `t6fix-red` → GREEN `t6fix-green`，§4.9）；之后 `sh L/extra-release.sh mid2` @ `694b8840`：`mid2-dist` 7.6、`mid2-image-arm64` 2.4、`mid2-release-compose` 16.7（2 passed，16.1 秒）、`mid2-compose-left` 0.3 都 exit 0；`mid-margin` exit 0（§6；`PR:276–298`）。mid 的失败原件留在 `L/mid-test-results-kept/` | — |
| 检查点 1（主控，T13 的 Step 4） | `3ca6cdb4` | `sh L/final.sh cp1` 九张门禁都 exit 0：`cp1-gen-check` 6.8、`cp1-lint-go` 2.1、`-shard0` 429.2、`-shard1` 486.3、`-shard2` 539.2、`cp1-lint-web` 4.0、`cp1-knip` 2.5、`cp1-test-web` 110.9、`cp1-build-e2e` 291.5（640 passed 4.8m；`L/pages.txt` 空，没有页面配置）；`extra-release.sh`：`cp1-dist` 8.5、`cp1-image-arm64` 2.3、`cp1-release-compose` 45.1（三条）、`cp1-compose-left`、`cp1-release-drill` 100.1（三条，原件 `L/cp1-drill-evidence/`）都 0；`bash L/cp1-quick.sh cp1` 十九张都 0 | — |
| 分支 CI 2（主控，T13 的 Step 5） | `3ca6cdb4` | — | 推送之前 `rb-expected 1110ee31 → 3ca6cdb4` 答 no（36 个文件、0 个合 `paths`），没有检查运行。CI 49124942564：attempt 1 七个作业 success、制品数 0、1859 秒；bootstrap 368.499 / 700.530 / 652.762 秒；e2e 327 + 318 passed（`L/ci-ci2/`，收据 `ci2-fetch`）。server (0) 898 秒：与 CI 1 比每一步都慢（Generated code 35 → 56、Lint 72 → 109、Test 538 → 703，包的耗时普遍 1.2–2 倍），本段的两格不在其中——慢的 runner |
| 终检（主控，修复轮 A、B、C 之后） | `e553db3d` | `sh L/final.sh fin` 九张门禁都 exit 0：`fin-gen-check` 6.0、`fin-lint-go` 2.1、`-shard0` 426.0、`-shard1` 484.1、`-shard2` 544.8、`fin-lint-web` 4.0、`fin-knip` 2.5、`fin-test-web` 111.1、`fin-build-e2e` 292.3（640 passed 4.8m）；`extra-release.sh`：`fin-dist` 9.2、`fin-image-arm64` 2.5、`fin-release-compose` 46.7、`fin-compose-left`、`fin-release-drill` 131.9 都 0；`bash L/cp1-quick.sh fin` 十九张都 0（e2e 的范围读 `L/fx-e2e-files.txt`） | 推送之前 `rb-expected 3ca6cdb4 → e553db3d` 答 no（15 个文件、0 个合），没有检查运行。最终分支 CI 49141813261：attempt 1 七个作业 success、制品数 0、2168 秒；bootstrap 381.260 / 800.598 / 585.407 秒；e2e 327 + 318 passed（`L/ci-cifin/`，收据 `cifin-fetch`） |

各次 CI 的作业（秒）与 bootstrap（秒）。每格末尾是该作业的映像（`ubuntu-24.04` 的版本号）；前两行是 P7a 的最终分支 CI（`c0255588`，与本段的基线同树）与合入后的 main CI（`2c85c912`，本段的基线），数取 T1 的 `t1-p7a-numbers`（`PR:84`、`:87`），也是 `L/p7b-margin.py` 五个样本里的两个。

| 运行 | server (0) / bootstrap | server (1) / bootstrap | server (2) / bootstrap | web (1) | web (2) | e2e (1) | e2e (2) |
|---|---|---|---|---|---|---|---|
| 49021280240（P7a 的最终分支 CI，`c0255588`） | 722 / 314.087，20261129.29.1 | 850 / 786.864，20261129.29.1 | 628 / 573.174，20261129.29.1 | 527，20261129.29.1 | 439，20261129.29.1 | 896，20261129.29.1 | 1049，20261129.29.1 |
| 49024631433（P7a 合入后的 main，`2c85c912`，本段的基线） | 679 / 312.015，20261129.29.1 | 714 / 655.753，20261129.29.1 | 620 / 567.211，20261129.29.1 | 453，20261129.29.1 | 429，20261129.29.1 | 988，20261129.29.1 | 1374，20261129.29.1 |
| 49097480263（分支 CI 1，T5 之后，`1110ee31`） | 671 / 305.597，20261129.29.1 | 770 / 704.424，20261129.29.1 | 678 / 618.711，20261129.29.1 | 537，20261129.29.1 | 402，20261129.29.1 | 1295，20261129.29.1 | 1133，20261129.29.1 |
| 49124942564（分支 CI 2，T13 之后，`3ca6cdb4`） | 898 / 368.499，20261129.29.1 | 760 / 700.530，20261129.29.1 | 716 / 652.762，20261129.29.1 | 525，20261129.29.1 | 549，20261129.29.1 | 925，20261129.29.1 | 949，20261129.29.1 |
| 49141813261（最终分支 CI，修复轮之后，`e553db3d`） | 907 / 381.260，20261129.29.1 | 871 / 800.598，20261129.29.1 | 641 / 585.407，20261129.29.1 | 644，20261129.29.1 | 427，20261129.29.1 | 906，20261129.29.1 | 1251，20261129.29.1 |

- **分支 CI 1 的出处**：`L/ci-ci1/` 的 `jobs.json`、七份作业日志与 `summary.txt`（`bash L/ci-fetch.sh ci1 49097480263`，主控取，收据 `ci1-fetch`）；bootstrap 的三个数逐个从各自的作业日志读（server (0) 151027718631、(1) 151027718550、(2) 151027718658）。各步：server (0) Generated code 35 / Lint 72 / Test 538；(1) Test 731；(2) Test 650；web (1) Generated code 4 / Lint 79 / Unit 410 / Unused code 5 / Build 14；web (2) Unit 380；e2e (1) 装浏览器 24 / Build 83 / E2E 1141；e2e (2) 25 / 65 / 992。
- **核**：七个作业都是 20261129.29.1；三路的抬头是 879 个中的 224、303、352，名单 cksum `1373432518 8668`、`620350697 11564`、`2361046255 13505`（4 个 CPU，同 P7a）；七份日志都没有 `--- FAIL`；server (0) 有 `ok … server/configs 0.016s` 与 `ok … platform/postgres 3.835s`（T3 的两格与一格）；web (1) 的 Lint 有 `deploy-docs` 两行（“the samples' world and 32 samples judged as expected”“config reference: 17 sections, 103 keys; install: 10 of 10 commands; 6 README names in comments”）；e2e 327 + 318 = 645 passed = 640 + 每片 `s3-fixture` 的依赖 5（同 P7a 的口径），没有 failed、flaky。
- **占期限**：server 671 / 770 / 678 秒占 25 分钟的 44.7% / 51.3% / 45.2%，bootstrap 占 1200 秒的 25.5% / 58.7% / 51.6%，web 537 / 402 秒占 25 分钟的 35.8% / 26.8%，e2e 1295 / 1133 秒占 35 分钟的 61.7% / 54.0%。都在八成之下；最高是 e2e (1) 61.7%（E2E 一步 1141 秒；P7a 五个样本的 e2e (1) 是 896–1281 秒），本段在默认套件里没有加故事、只在第 0 路加约 3 秒、web 加约 1.5 秒，其余是 runner 的快慢。

**检查运行**（`RB` 的运行；`check` 的期限 30 分钟）：

| 推送 | `rb-expected` | 运行 | 作业：runner / 映像，秒（Packages / Image / Smoke） | 制品数 |
|---|---|---|---|---|
| 分支 CI 1，`1110ee31`（分支第一次推送） | yes（`Makefile`，T4 的 `lint-web` 两行） | 49097480268，success | `check (amd64)`：`ubuntu-24.04` / 20261129.29.1，123 秒（76 / 6 / 14，占 30 分钟的 6.8%）；`check (arm64)`：`ubuntu-24.04-arm` / 20261207.207.1，136 秒（81 / 4 / 14，7.6%）；`build`、`smoke` 因 `if` 跳过 | 0 |
| 分支 CI 2，`3ca6cdb4` | no（`1110ee31..3ca6cdb4`，36 个文件、0 个合） | 没有 | — | — |
| 最终分支 CI，`e553db3d` | no（`3ca6cdb4..e553db3d`，15 个文件、0 个合） | 没有 | — | — |

- **两种 runner 的工具**（Tool versions 一步，`L/ci-ci1-rb/job-151027718683.log:334-337`、`job-151027718384.log:337-340`）：`Linux x86_64` / `Linux aarch64`，GNU Make 4.3，`go1.27.1 linux/amd64` / `linux/arm64`，`docker 28.0.4`；Version 一步 `release-build: version 0.0.0-check.6, commit 1110ee31233c872084686e0049f300b7fc7e0cf4`；Packages 一步两行 `notices:` 都是 55 个 Go 模块（60 份许可证文件）。冒烟两种都走主机一路、`program: ok page: GET / -> 200`、`image: ok labels: … version 0.0.0-check.6, revision 1110ee31…`、`licenses: /licenses (0755) … root's, 0644`、`key: chown 65532:65532, mode 600, mounted read-only`、`healthy: after 2 s`、`smoke: all: ok package, postgres, program (host), image`、cleanup 0 / 0——发布物与 P7a 的相同（本段不改它们），`Makefile` 只多 `lint-web` 的两行。
- **哪次推送没有检查运行**：本段只有 T4 改 `Makefile`（`t2-rb-paths`），之后的推送照 `rb-expected.py` 多半答 no；分支 CI 2 与最终分支 CI 的推送之前主控记的答案都是 no（上表）。合并的推送差含 `Makefile`，main 上起检查运行。

## 6. 余量

- **server**：T3 的两格（`server/configs`，毫秒级）与一格（`platform/postgres`，本机约 3 秒、CI 3.8 秒）都在第 0 路、不在 bootstrap；按 3 秒。第 1、2 路与三路的 bootstrap 不加。
- **web**：`make lint-web` 多 `DD` 的两种模式（约 0.5 秒）与 e2e 新文件的类型与 lint；本机 `t11-lint-web` 6.51 − `t2-lint-web` 5.01 = 1.5 秒，取 2（`make test-web` 不变）。
- **e2e**：0——compose 的三条与演练在自己的配置，默认套件仍 640 条（各 Task 的 `-default-list` 与快核）。
- **余量**（`L/p7b-margin.py`，样本是 P7a 的五次绿的 CI——`A/ci-ci1`、`ci-ci1b`、`ci-ci2`、`ci-cifin`、`ci-main`，都在映像 20261129.29.1；两种估法取较大的；八成为停线）：

| 何时 | 增量（server 三路 / web / e2e 两片，秒） | 最高 | 收据 |
|---|---|---|---|
| T2 的底 | 0,0,0 / 0 / 0,0 | 第 1 路 bootstrap 787（65.6%）；e2e (2) 1374（65.4%）、(1) 1281（61.0%）；server 作业至多 861（57.4%）；web 至多 770（51.3%） | `t2-margin-dry`（与 `draft-margin-dry` 逐字节相同） |
| 起草的估计 | 3,0,0 / 3 / 0,0 | 同底；server (0) 864（57.6%）、bootstrap (0) 404（33.6%）；web (1) 775（51.7%） | `draft-margin-est` |
| mid（主控） | 3,0,0 / 2 / 0,0 | 第 1 路 bootstrap 787（65.6%）；e2e (2) 1374（65.4%）、(1) 1281（61.0%）；server (0) 864（57.6%）；web (1) 774（51.6%）、(2) 724（48.3%） | `mid-margin` |
| T11 之后 | 同 mid | 与 `mid-margin` 逐字节相同 | `t11-margin` |
| T13（本 Task） | 同 mid | 与 `mid-margin`、`t11-margin` 逐字节相同（sha256 `35e17874…`；样本与增量都不变） | `t13-margin` |
| 分支 CI 1 的实测（49097480263） | （实测） | 第 1 路 bootstrap 704.424 秒（58.7%）；server 作业至多 770（51.3%）；web 至多 537（35.8%）；e2e (1) 1295（61.7%）、(2) 1133（54.0%） | `L/ci-ci1/summary.txt` |
| 分支 CI 2 的实测（49124942564） | （实测） | server (0) 898（59.9%，慢的 runner，见 §5）；第 1 路 bootstrap 700.530 秒（58.4%）；web 至多 549（36.6%）；e2e (2) 949（45.2%） | `L/ci-ci2/summary.txt` |
| 最终分支 CI 的实测（49141813261） | （实测） | 第 1 路 bootstrap 800.598 秒（66.7%）；server 作业至多 907（60.5%）；web 至多 644（42.9%）；e2e (2) 1251（59.6%） | `L/ci-cifin/summary.txt` |

都在八成之下。估计的最高是第 1 路的 bootstrap 65.6%（P7a 样本里最慢的 786.864 秒，本段不加）与 e2e (2) 65.4%（main CI 49024631433 的 1374 秒）；实测最高是分支 CI 1 的 e2e (1) 1295 秒（61.7%），比“取最慢样本”的估计 1281 秒多 14 秒（本段不加 e2e 的故事，是 runner 的快慢），离八成（1680 秒）还有 385 秒。检查运行的 `check` 至多 136 秒（arm64），占 30 分钟的 7.6%。本段不动 CI 的预算、期限与作业结构（spec §2.13）。

## 7. 交给 P7c、P8 与收尾

- **给 P7c**（spec §5）：
  - **compose 的三条与演练怎样上 Linux runner**（负责人 2026-12-13 对 Q1 的条件）：改 `RB`（接内存实测的作业）时一并定——并进 `check`、或只在手动触发时跑——届时再问负责人。输入是发布物：`NERVE_RELEASE_IMAGE` 给 `make image` 的那一个、`NERVE_RELEASE_PROGRAM` 给包里 linux 的 `nerve`（R13）；接口版、compose 的备份与恢复与演练不要浏览器，页面版要；testcontainers 的回收器镜像要从 Docker Hub 拉（§15 B6 的限流）。
  - **本段一次也没有执行过的 Linux 分支**（re-122 m6；本机是 macOS）：K14 夹具照 README 的 `chmod 600` 与 `sudo -n chown 65532:65532` 两行（`EF/compose-project.ts` 的密钥 Linux 一支）；compose 的备份一步 README 的 `sudo cp -p nerve-jwt.pem .env backup/`（以 `sudo -n`）；第二个项目的密钥（修复轮 B 起照 README 恢复的注释以 `sudo -n cp -p` 从备份拷进新目录，整审 M5；此前是以留着的字节重写、`chmod 600`、`sudo -n chown`）；收尾以 `rmSync` 删 65532 属主的密钥（按 POSIX 推的，T6 的修复）。`--volumes-from` 的 `tar -p` 保留 65532 的属主不在此列（整审 O8）：Docker Desktop 的卷在它的 Linux 虚拟机里，本地存储的目录建成 0700、文件 0600（`server/internal/modules/asset/adapter/local/store.go:48`、`:63`，`upload.go:45`、`:51`、`:116`），以 65532 运行的 nerve 读得回解回的附件，只能是属主保住了——compose 的备份与恢复每次都核（最近 `fxb-release-compose`；恢复之后再上传没有测）。第一次在 runner 上跑时照实回填：夹具的毛病主控修，README 与 compose 的报负责人（R13）。
  - `instance.source_url` 加进 `config.yaml` 与结构体时，T3 的两格与 README 的配置参考表（D1）两处都要改；内存实测的配置照 README 写；K13 (page)。
  - **o10**（re-121，R6）：示例 compose 的 `C.UTF-8` 按码点排序：工作项列表已写死 `COLLATE "C"`，别处按库的默认排序的列表次序会与 e2e（`en_US.utf8`）里的不同，P7c 的全应用核验或 P8 看一眼；部署核对在 `--locale=C` 的变异下见过 `中文` 两项的次序反了（`C` 与 `C.UTF-8` 之别，示例 compose 定的是 `C.UTF-8`）。发布说明的“已知限制”已写这一条（修复轮 B，整审 O9），看过之后照实补或删。
  - **发布物的两个变量不给时悄悄走默认**（整审 O3）：`NERVE_RELEASE_PROGRAM`、`NERVE_RELEASE_IMAGE` 不给时，演练跑 `bin/nerve`、compose 的三条装本机建的镜像，照样过；K14 (API) 比的是“镜像的标签 = `/instance`”，不是“这是发布候选”。定 runner 的作业时：在作业里强制给出这两个变量，或把原件里程序与镜像的 sha256 对 `SHA256SUMS`。
- **给 P8**（spec §5）：
  - **硬条件**（负责人 2026-12-13；覆盖三条是主控按 re-122 m6 定的）：compose 的三条（K14 的接口版与页面版、compose 的备份与恢复）与演练（部署核对、K15 的两条）**各在 Linux runner 上以发布候选的 linux 程序与镜像跑通至少一次**，原件（`NERVE_DRILL_EVIDENCE` 的三份、Playwright 的报告）进发布记录（M5-M8-05 的清单加这两行）。README 写给 Linux 部署者的路（先 600 后 `chown` 的密钥、`sudo cp -p` 的备份、`--volumes-from` 的属主、Compose 2.x 的 `--wait`）在那里第一次被执行；跑通之后 README“已在 Compose v5.8 上实测”一句补上实测过的 2.x。红在只有 Linux 才走的路上时报负责人（spec §7）。
  - **演练失败时没有库的快照**（整审 O4，交 P7c/P8）：失败时只附 nerve 的日志与原件；`EF/drill-postgres.ts:218` 的 `dump` 是为合 `Database` 的接口写的、没有人调。runner 上红时不好查：定作业时考虑失败时 `pg_dump` 一份附上。
  - 发布前清单：`TP` 没有 `until`——今天只剩 K13 (page)、K16；`test:m5-slow` 照 M5-M8-05 跑（它只取 F1）；`test:release-compose` 要先 `make dist`、`make image`。
- **只记、不改**（整审 O2、O5、O6，限定复审的 O1–O5 与 D5 新一句的边）：
  - **D 规则在 CI 一层的空**（整审 O2；都有本机的夹具兜着，改 README 的人在 CI 上看不到）：D5 不核 `tar -C` 的路径对 compose 的挂载点、不认 `docker compose run` 或 `docker container run` 写法的挂载；D2 不含第 8 步的 `docker compose stop`（只有夹具核）；D4 不核绝对地址的锚（见“给收尾”）；D6 只认围栏代码块、不看 `## 部署` 引言里的块。修复轮 B 的 D5 新一句也只核“起 nerve 的 `up` 之前有一行把 `false` 写进 `compose.override.yaml`”：限定复审的探针（`probes/rereview/d5-edges.mjs`，修复轮 C 以 `fxc-probe-d5-edges` 重跑）里，那一行写给别的服务（`migrate`）、挪到备份那一半、写了之后又 `rm` 掉，D5 都照过；本机由 compose 的备份与恢复第 4 步的启动日志一句兜着（`fxb-mut-restore-off`）。
  - **同名与近似的助手**（整审 O5）：两个 `loggedConfiguration`（`EF/deployment.ts:37` 读日志文件、`EF/compose-project.ts:132` 读 `docker compose logs`），两个几乎相同的子进程包装（`EF/compose-project.ts:33` 的 `run`、`EF/drill-postgres.ts:63` 的 `docker`）。
  - **失败路径的交错**（整审 O6）：测试到期时在途的 `sh -c docker compose up …` 会活到它自己的 200 秒，可能与收尾的 `down -v` 交错；`run` 超时杀的是 `sh`，`docker` 子进程留着；`docker run --rm` 被杀时 postgres 镜像的匿名卷没有标签，`expectNothingLeft` 数不到（台账前后比卷的名单才看得见）。正常路径都干净（各 `-left`、`-vols-` 收据）。
  - **项目名放在 `.env` 里**（限定复审 O1）：修复轮 C 的探针 `fxc-probe-envname`（`docker compose config`，Compose v5.8.1，不起容器）：项目目录的 `.env` 里写 `COMPOSE_PROJECT_NAME` 压过 `compose.yaml` 的 `name: nerve`，又输给 `-p` 与 shell 里的 `COMPOSE_PROJECT_NAME`；`.env` 的 `NERVE_PORT` 同样生效。README 的同机恢复因此改为在新目录的 `.env` 里另写这两项（随目录，不靠每个 shell 的 `export`），发布说明同改。
  - **第 2 步两个钟之间的余量**（限定复审 O3）：`pastTheLease` 比的是 `outage / 1000`（20 秒整），停多久以本进程的钟睡、以库的钟量（三次实测 20.127、20.132、20.141 秒），余量只是 `docker start` 的约 0.1 秒；它只会假红、不会假过。
  - **`:ro` 只在 Docker Desktop 上跑过**（限定复审 O5）：备份一行 `--volumes-from "…:ro"` 与恢复一步的 `sudo -n cp -p` 一样，在 Linux 的 Docker Engine 上要等 P8 的那一次运行。
  - **T10 的两个 compose 变异不重跑**（限定复审 O4）：`t10-mut-skip-files`、`t10-mut-db-first` 的锚与失败处修复轮 B 的夹具改动都没有碰，B 之后的 `fxb-release-compose` 与 C 的 `fxc-release-compose` 走过同一条路。
  - **打开投递单独成块**（限定复审 N1）：修复轮 C 把恢复里的 `rm compose.override.yaml && docker compose up -d --wait` 挪进同一对标记里单独的一个代码块，前一句正文写“核对之后、要接手生产时才执行”——整段粘贴前一块不会在约两秒之后就打开投递；D5、D6 与 `EF/readme.ts` 照读（多个代码块），`fxc-release-compose` 3 passed，`fxc-mut-d6-on-outside`（把这一块挪到标记之外）→ D6 点名它。
- **给收尾**：
  - `server/configs/config.yaml:93` 注释的“已排的投递到点即结束：不发、不记、不计失败”与实际（关着起来时在当选之后的第一次补链全部丢弃）不符，改成“启动后即丢弃、不补投”（re-121 m11；本段不改产品文件，README 与发布说明已照实写）。
  - compose 的两句注释与 README 的措辞小有不同（T4 收的 ②，只是注释、compose 照 README 起得来）：`deploy/compose.yaml:2` 写“在那里 docker compose up -d”（README 是 `up -d --wait`），`:4-5` 写“挂入之前 chown 65532:65532 nerve-jwt.pem，并保持 chmod 600”（README 是先 `chmod 600` 再 `sudo chown`，re-122 重要 2）。改 `deploy/` 会起检查运行，收尾时一并改。
  - M4-03 的“升级”一项：v0.1.1 时照 README 的“升级”做第一次版本到版本的升级，记进那一版的发布记录，M4-03 在那时关闭（R10，re-121 m14）；README 的安装第 1 步“发布之前本机建镜像”的半句发布之后可去；“改默认版本时同一个提交加发布说明”（D4 的绑定，README“维护”已写）。
  - **D4 不核绝对地址**：发布说明里十个 `https://github.com/open-nerve/NerveProject/blob/v0.1.0/…` 的链接与五个锚（`#安装示例-compose`、`#安装单个程序`、`#升级`、`#备份与恢复`、`#33-投递重试与停用`）今天都在，改了 README 或设计的这几个标题，说明里的锚会悄悄断；打标签之前照核（`v0.1.0` 的标签在 P8 之后才有，地址今天不可点）。
- **v0 之后**：
  - **恢复出的 `running` 任务**（T9 收的 ②）：备份那一刻在跑的 River 任务恢复出来仍是 `running`，同名唯一的周期任务（`asset.cleanup` 等）要等 River 的救援（开始运行一小时之后）才再排——清理最多晚约一小时、只会少删不会多删（README 与发布说明写明）。要不要在恢复步骤里把它们改回 `available`、或缩短救援的时间，是 v0 之后的产品决定。
  - **更长的停库**：修复轮 A 已覆盖（整审 I2）——部署核对的第 2 步停库 20 秒、过了 River 的领导租约，库起来之后领导重新当选、周期回来；第 5 步库停着时起 nerve，runner 的重试在库起来之后把 River 起起来（§4.6）。不再交下去。
  - **通知表的保留期**：照设计附录 A `:736` 维持不设（同 Plane），中档的估计过了 R11 的线、已告知负责人；加保留期要迁移、清理任务与它的规模测试。
  - systemd 单元的样例没有运行过（发布说明的“本版没有运行过的”）；多个 nerve 进程（`D` §11.3）；经出口代理的投递。
- **告知负责人**（spec §7；随本段的报告以大白话写）：README 的“部署”变长（README 265 → 471 行，修复轮 B、C 之后），原有的规则一行没改、挪到“运维”；K14 的页面版只在 Chromium；版本之间的升级这一版测不了，回退就是恢复，第一次真实的升级在 v0.1.1；通知表不设保留期，中档一年 100 个活跃账户约 7 GB、1000 个约 71 GB（每行是量的，后两个数是假设）；`Makefile` 的 `lint-web` 加了文档的检查，改 `Makefile` 的推送起检查运行；恢复演练与 compose 上的安装、备份恢复只在本机跑（darwin 的程序、arm64 的镜像），Linux 上以发布物的那一次在 P8；关着投递起来时排着的投递被丢弃、不补发；备份时在跑的后台任务恢复之后至多晚约一小时（清理只会少删）；README 里 compose 的备份与恢复有测试逐字照跑、不写卷名；密钥先 `chmod 600` 再 `sudo chown`；部署一节每个代码块有测试照跑或标明没人跑；nerve 要直连 PostgreSQL。
- **有条件才要负责人**（spec §7）：没有撞上——T2 的探针两种 locale 的行为相同；演练与 compose 的三条没有查出产品的毛病；README 471 行（没过 480；修复轮 C 之后）；没有作业或 bootstrap 在本段的 CI 上过八成；没有拉镜像。mid 的红是本机 Docker Desktop 的文件共享与夹具的放法，主控修了夹具，不是 README 或 compose 的毛病。

## 8. 文档

- **T1**：`SR7a`（389 行不变）的状态行、§9 的引言、§9.4 的 Firefox 比较引 `L/cp1-base-ff.log` 与末尾的最终分支 CI、§9.5 的合并、main CI、main 上的检查运行与归档；P7a spec（316 行不变）的状态行、§4 的 A1–A14 勾上并带出处（条文一字不改；A14 带本机 Firefox 的环境例外，引 `SR7a` §9.4）；P7a plan（218 行不变）的抬头；设计 `:526`（行内改，773 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交 `232b4b72261a7e52fec89a3c8e3721a3e1bf867c`。数都由 `t1-p7a-numbers` 从 `A` 的原件重算（`ci-cifin`、`ci-cifin-rb`、`ci-main`、`ci-main-rb` 的 `summary.txt`、`jobs.json` 与作业日志，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读；四个 wait 日志的制品数与同一提交上的运行；`progress.md:659-664`；`cp1-base-ff.log`、`fin-base-ff.log`；清单；合并的 git 事实与 `rb-expected.py`），档案 `t1-p7a-verify`（4222 个文件、4434 个成员），勾之前的收据 `t1-p7a-receipts`（278 张），本地镜像 `t1-images`。检查：`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- **T2–T12 随各自的提交**：README——T4 的引言、两个安装小节、配置参考与“运维”的标题（`faa66520`），T5 的“升级”与“运维”的三条与“签名密钥”末尾一段、配置参考两格（`1110ee31`），T9 的“备份与恢复”三条与 `single-backup` 块（`ef4f5c00`），T10 的 `compose-backup` 块（`a6bd7b89`），T12 的“维护”一句（`160db074`）；spec——T5 的 §7 告知一条（341 → 342）；`docs/release-notes/v0.1.0.md`（T12）；代码里的说明——`Makefile`（T4 的 `lint-web` 注释与说明）、`knip.jsonc`（T4、T12 的注释）、`tools/parity-read.mjs` 的 `:37-38` 注释（T8）。
- **T13**（本记录所在的提交，10 个文件；plan 列约 9 个，多 README 的一句）：
  - 本记录 §1–§8（88 行的骨架 → 本记录）；
  - 设计（行内改，773 行不变，`t13-design-lines`）：§8.2 `:313`、§8.4 `:328`、`:329`、§8.6 `:341`、§12 `:460`、§14 `:527`（§3 的 T13）；
  - spec（342 行不变）：状态行、§2.4、§2.5、§2.6（两处）、§2.8、§2.9（第 1、4 步、README 一句、变异表一格）、§2.12、§2.13（两处）、§2.15、R7；plan（205 行不变）：抬头、Architecture、mid、T10、T12、T13 的 Files；
  - 交接（四份，七行与 M4 M8-02 的继续，“处理结果（M8/P7b）”）：`handoffs/M2-closeout.md` §3（59 → 60；M2-3 关闭）；`handoffs/M4-closeout.md` M8-02 的继续（关闭）与 M8-03（133 → 144；回滚、locale、搜索、非 owner、连接参数有证据，升级一项转 v0.1.1 的发布清单，本条在那时关闭）；`handoffs/M5-closeout.md` M5-M8-01、-02、-03（关闭）与 -06 的前两项（M5-06a，发布说明一半关闭，150 → 158）；`handoffs/M7-closeout.md` M7-M8-01 的 `D:92` 一行（M7-M8-01.1，维持不设保留期、增长估计在 README，本行关闭；468 → 469）；
  - `docs/v0/plane-diff.md`（751 → 752）：“四、行为差异”的表加“备份与恢复（M8/P7b）”一行（spec §6）；
  - README（460 → 460）：“备份与恢复”的恢复一条末尾加 `running` 的任务一句；
  - 检查：`t13-margin`、`t13-diff-totals`、`t13-design-lines`、`t13-parity`、`t13-plane-diff`、`t13-doc-links`、`t13-tables`、`t13-lint-web`、`t13-deploy-docs`、`t13-readme-moved`、`t13-readme-lines`、`t13-diff-check`、`t13-keywords`，快核 `t13-cp1-quick`（`PR:470` 起）。

## 9. 审查与集成

（合并、main CI、main 上的检查运行（完成标记，spec §2.13）与归档照前几段的做法由下一段（P7c）的 T1 回填，连同设计 §14 的 P7b 一行。）

### 9.1 整分支审查

一次只读的整分支 deep-review（`fable`，`L/review-brief.md`，原文 `L/review-whole-branch.md`）@ `3ca6cdb4`：**修复后可合并**，严重 0、重要 2、次要 8、观察 10。
- **I1**：README 的 compose 恢复写“新目录”，而 `deploy/compose.yaml` 写死 `name: nerve`——同一台机器上换目录不换项目，恢复落在原部署上，顺手的 `down -v` 删的是原部署。
- **I2**：M2-3 关了，演练却只停了一个已起好的 River 下面的库不到一秒，runner 的启动重试（`jobs.go:117-155`）一次也没进。
- 次要 M1–M8 与观察的处理见原文的“处理（主控）”：分两轮修（A：I2、M6、M7；B：I1、M1–M5、M8、O7、O8、O9），其余观察记 §7。

### 9.2 修复轮 A、B 与限定复审

- **修复轮 A**（`a11d6c7c` M7：读 README 标记块的通用读法进 `e2e/fixtures/readme.ts`；`6c800942` I2：部署核对第 2 步停库 20 秒、过 River 15 秒的租约，库的钟实测 20.13 秒，领导交出、库回来之后重新当选、两次清理；新第 5 步库停着起 nerve → `jobs did not start; trying again` → 起库 → `/readyz` 200、库起之后建的清理完成、`jobs started` 在重试之后，`fxa-mut-retry-once` 红在那一句；`daa26f20` M6：第 4 步起之前 X 的对象在 B 的目录里——`t9-mut-order` 因此红在第 4 步，主控裁定收）。没有产品的毛病。
- **修复轮 B**（`f8d25661` README 与发布说明；`bdb72257` 夹具与 D5：恢复以 `compose.override.yaml` 关投递、夹具逐字执行；`1ded4b23` 回写）。`fxb-release-compose` 第 4 步日志 `delivery_enabled: false`、第 6 步删了 override 之后 `true`；`--volumes-from …:ro` 在 Docker Desktop 上可用。
- **限定复审**（`fable`，原文 `L/review-limited.md`）@ `1ded4b23`：**可合并**，严重 0、重要 0、次要 3（N1 整段粘贴约 2 秒后就打开投递；N2 几处没回写；N3 第 2 步新一句没有变异）、观察 5；I1、I2 已落实。主控写它的“处理（主控）”时，脚本按第一处“处理（主控）”截断（那几个字在依据一行里），删了复审的正文；复审者照原文重写（102 行），主控的处理接在文末。
- **修复轮 C**（`36f5396f`：O1 的探针 `fxc-probe-envname`——项目目录的 `.env` 里的 `COMPOSE_PROJECT_NAME` 压过 compose 的 `name:`，同机恢复改为在新目录的 `.env` 里另写它与 `NERVE_PORT`；N1 打开投递单独一块；`ee912ef2` 回写 N2 与 N3 的 `fxc-mut-short-outage`；`e553db3d` 主控补 §7 的限定复审 O3、O5）。

### 9.3 终检与最终分支 CI

终检 @ `e553db3d`（§5 的“终检”一行）：九张门禁、`extra-release.sh` 的五步与快核十九张都 exit 0。最终分支 CI 49141813261 七个作业 success、制品数 0（§5、§6）；`rb-expected` 答 no，没有检查运行。本记录的这一次回填（§5、§6、§9）是之后的一个只改文档的提交，随合并进 main、由 main CI 覆盖。
