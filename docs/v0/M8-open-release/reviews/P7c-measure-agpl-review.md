# M8 / P7c：实测与 AGPL（阶段记录）

> 状态：进行中（2026-12-19）。T1–T12 做完，另有 mid 红之后的修复 A（`57af9c01`：apitest 手写的实例 JSON 补上 `source_url`，不另算 Task）与主控照负责人对 Q2 的回答回写 spec、plan 与设计的一个提交（`c46bd517`）；T13 的 Step 1–3 照台账写本记录 §1–§8、设计照实、spec 与 plan 改实、五行交接的处理结果与差异清单一行。检查点 0、mid（红一次，修根因之后 `mid2-` 过）全过；分支 CI 1（CI 50237307223 七个作业全绿，检查运行 50237307066 两个 `check` 绿、制品数 0）、分支 CI 2（CI 50390455593 七个作业全绿；检查运行 50390455521 两个 `check` 与新的 `runtime (amd64)` 绿、制品数 0——compose 的三条、演练与实测第一次在 Linux runner 上跑，K16 的 600 秒 `RssAnon` 15,096 KiB，在线下）（§5）；检查点 1 与分支 CI 3 由主控（T13 的 Step 4–5）回填 §5、§6 留着的格（〔主控回填〕）；整分支审查、修复轮、终检与最终分支 CI 写 §9。本机 Firefox 的页面故事（K13 (page) 与巡检的三条）由负责人 2026-12-18 延后，终检之前主控再问负责人（§5）。本段**不发布任何东西**（负责人 2026-12-12，spec §1）：没有标签、发布、推送的镜像与来源证明，`release.yml` 没有运行，没有 `gh workflow run`。
>
> - **文档**：[P7c spec](../specs/P7c-measure-agpl.md)、[P7c plan](../plans/P7c-measure-agpl.md)，预检 [re-123](../../../reviews/re-123-M8P7c预检.md)（修正后可执行，严重 0、重要 5、次要 11、观察 12，处置见它末节的“处理（主控）”）与限定复核 [re-124](../../../reviews/re-124-M8P7c预检复核.md)（修正后可执行，严重 0、重要 1、次要 6、观察 9，处置同上；没有第三轮复核）；负责人 2026-12-12 定发布的时机（不打标签、不建发布、不推镜像、不做来源证明、不改仓库设置、不请人建 Environment；设计 §12 的 P7c、P8 两行，§15 B4）、2026-12-13 的硬条件（P7b 的 Q1：compose 的三条与演练各在 Linux runner 上以发布物跑过至少一次，P8 要求）、2026-12-16 答 spec §7 的 Q1（(B)：`RB` 加 `runtime` 与 `runtime-release` 两个作业；接受两个条件——compose 的三条与演练先跑、各步独立，K16 超线即挡发布与 main 上的检查运行）、re-124 的重要 1（`RB` 的 `paths` 只列发布专用的文件，33 项）与 Q2（K16 以空闲 600 秒的 `RssAnon` 判，`VmRSS`、`RssFile` 照记）、2026-12-18 延后本机 Firefox 的页面故事；主控的 Ruling（re-123 的 I1–I5、m1–m11 与观察，re-124 的 m1–m6、o1–o9，各 Task 收时的裁定）都在 `PR`。
> - **基线与分支**：基线 main `6ec0a833`（P7b 的合并，`6ec0a8334128f01a6703a4e1c2da1af006d7928c`，父 `2c85c912`、`7037e451`，树与 `7037e451` 相同；main CI 49145891919 attempt 2 七个作业全绿，main 上的检查运行 49145891924 制品数 0），分支 `codex/m8-p7c`；W11 的测试修复已合入 main（`6743681c`），不是本分支的祖先（spec §2.1，re-123 o6）。设计的修订、spec 与 plan 的提交 `fc685eeb`（起草，`fc685eebbd4a6d2ccfe07aac67b11c5b596cdeec`）、`7a918072`（re-123 的修正与负责人对 Q1 的回答，`7a918072b6d0b9c1e85bdca619a6f62ad5e7bb3e`）、`44fae580`（re-124 的修正与负责人对 `paths` 的回答，`44fae580a6dc047cbb4c8d22d65b430c4a9da3a0`）、`c46bd517`（负责人对 Q2 的回答的回写，`c46bd517ed0fea32fa2a750d982f78195d970817`）。
> - **台账**：`.superpowers/sdd/M8-P7c-measure/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行；实测与演练的原件在台账的 `*-evidence/` 目录，runner 上的原件印在作业日志里（`L/ci-ci2rb/job-155466743876.log`，M2 的一份另存 `L/ci2-m2-raw.txt`）。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P7b 回填与 §8 的 T1；T2–T12 只写台账；T13 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、分支 CI 1、mid 与分支 CI 2 在内）；检查点 1 与分支 CI 3 由主控（T13 的 Step 4–5）回填 §5、§6 留着的格（〔主控回填〕）；整分支审查、修复轮与复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、main 上的检查运行——本段的完成标记——与归档）照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7c 一行。
> - **缩写**：同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`IN`、`PF`、`WEB`、`L`、`PR`、`TP`、`KW`、`RB`、`RL`、`WF`、`TN`、`DD`、`PS`、`TPP`，“检查运行”“演练”“compose 的三条”“实测”“巡检”）；`SR7b` = P7b 阶段记录 [P7b-deploy-review.md](P7b-deploy-review.md)，`SR7a` = P7a 阶段记录 [P7a-release-review.md](P7a-release-review.md)，`B` = P7b 的归档台账，`A` = P7a 的归档台账。**单位**：`/proc` 的 kB 是 KiB（1024 字节）；“MB”是 10⁶ 字节，“MiB”是 2²⁰ 字节；K16 的线是 50 × 10⁶ 字节（48,828 KiB）。

## 1. 方法与范围

照 `D:461` 与 spec §1：AGPL 的余下几件——`GET /instance` 的 `source_url` 与帮助菜单的“源代码”（K13 的源码一半，接口版与页面版）、12 个 `package.json` 的许可证字段、`@makeplane/propel` 0.3.0 的对应源码随仓库（`TPP` 与 `PS`）、全应用没有第三方请求与 CSP 违规（两条关键词与巡检）——与两类实测：§8.5 的内存（K16）与 M2 交接的六项；照负责人对 Q1 的回答 (B)，compose 的三条、演练与实测上 Linux runner（`RB` 的 `runtime` 与 `runtime-release`）；`RL` 的两道发布守卫与发布说明一步进 `WF`；声明工具补样本、拆、补四个缺口；另做 P7b 交来的 T1。

做法同 P7b：每个 Task 由主控派一个实现代理（简报 `L/implementer-brief.md`），照 plan 的步骤做，最后以明确的路径提交；台账只追加，每一条检查经 `L/run-check.py` 留收据（命令、秒数、exit、HEAD、输入前后的哈希），每一个变异经 `L/mutate.py`（旧串恰一处、跑完还原、`restored=yes`；命令一侧的变异——不给某个变量——经 `run-check.py`，没有文件可还原），作废的收据不删、以新标签重跑。主控在每个 Task 之后读台账与提交，写“T<n> 收”一行与它的 Ruling。T2 只出台账；检查点 0 在 T2 之后、分支 CI 1 在 T6 之后（分支第一次推送）、mid 在 T10 之后、分支 CI 2 在 T12 之后。几处与 plan 的流程不同：T2 的内存预览照规矩在 180 秒过了 45 MB 的早报线即停下报告，主控要先跑满 600 秒，再以 AskUserQuestion 问负责人 Q2（答“按堆内存判”），T11 之前主控把回答回写进 spec、plan 与设计（`c46bd517`）；T4 被断网切断一次，实现者重读自己没提交的改动之后续做；T8 起本机代理的 TUN 一直开着，负责人 2026-12-18 定本机 Firefox 的页面故事先不跑；mid 红在 Go 的第 0 路（T7 漏改的一处手写 JSON），修复 A 修根因之后 `mid2-` 过；T12 照主控在 T5 收时的裁定先把 `WF` 里 `RB` 的规则纯搬移地拆出，再加新的规则。起容器的检查一次一套，自己的容器、卷、网络与 `os.tmpdir()` 下的目录每套之后数到 0，T2、T10、T11、T12 前后以 `docker volume ls` 的名单逐字节比。本段没有加依赖、没有迁移；`ci.yml`、`RL`、`turbo.json`、`tools/go-test-shard.sh`、锁文件与 `go.mod`/`go.sum` 一行没改；`RB` 只照负责人的 (B) 与 `paths` 的回答改；对外没有任何请求（`gh` 只是主控取 CI 的只读调用）。

| Task | 做什么（spec 节） | 提交 | 文件，行 | 台账 |
|---|---|---|---|---|
| 起草 | spec 与 plan；预检 re-123 的修正与负责人的 Q1 (B)；限定复核 re-124 的修正与负责人对 `paths` 的回答 | `fc685eebbd4a6d2ccfe07aac67b11c5b596cdeec`、`7a918072b6d0b9c1e85bdca619a6f62ad5e7bb3e`、`44fae580a6dc047cbb4c8d22d65b430c4a9da3a0` | 3 +492 −7；4 +711 −161；4 +436 −81 | `PR:5–81` |
| T1 | P7b 的回填、本记录的骨架（§2.1） | `a6de29364432558f638adb8f13e6a9cbd77cdb8c` | 5 +129 −18 | `PR:85–122`、`:146` |
| T2 | 基线（只出台账，§2.2）；之后检查点 0（主控）与负责人的 Q2 | — | 0 | `PR:123–169` |
| T3 | 声明工具：先钉五个样本，再拆 `notices-read.mjs`（§2.3） | `f292c23b1e5e9c989a219844ca53cc885ae539ba`、`c023ab1fa0f2310194782608147969a45bac1d52` | 1 +40 −3；5 +255 −252 | `PR:170–199` |
| T4 | 声明工具的四个缺口（§2.4） | `2286ec7ef21fa58e35bcc09ead69ae6e2612d3a2` | 6 +174 −33 | `PR:200–223` |
| T5 | 样本拆出 `workflows-samples-rb.mjs`；G1–G3 与 `paths` 的名单（§2.5） | `95d5041f6c347e81b8df0ae3617549d5a8c23399`、`922e4cd447bd67a95b3a50e62969be4cde541c95` | 3 +127 −109；5 +173 −7 | `PR:225–251` |
| T6 | 许可证字段与两条关键词（§2.6）；之后分支 CI 1（主控） | `6b64297c4edd0ca676f3bfc127451e6b120eb962` | 13 +124 −12 | `PR:253–267`、`:336` |
| T7 | `load_test.go` 先拆；`instance.source_url`；`GET /instance` 的 `source_url`（§2.7） | `e5d1d4079ef414c60e859579ce939c8b2d1a4656`、`2cc293855ec7f2409c7e4e13f34202ab157eb61d`、`c4052ce464de71560aee51f242067233ada3c2a9` | 2 +122 −112；10 +175 −1；22 +209 −20 | `PR:269–304` |
| T8 | 帮助菜单的“源代码”与 K13 (page)（§2.8） | `ab117904cf1ec2407b9e0870dc7e6ce4e6f42e15` | 7 +122 −11 | `PR:306–338` |
| T9 | propel 的对应源码与 AGPL 的说明（§2.9） | `cb7616985a9e24ac1ee99c88ec0ea93f1ddebea1`、`a8278687454cadedaf42faaed5f0d9ba4f25a1e8` | 1622 +33372 −1；5 +29 −3 | `PR:339–368` |
| T10 | 巡检与 `C.UTF-8` 的排序（§2.10）；之后 mid（主控） | `152dd7ba85b77994dcb42f107661f40630aa03fc` | 5 +470 −12 | `PR:369–402` |
| 修复 A | （mid 红之后，主控派）apitest 的实例 JSON | `57af9c01db9f06e3f745af275aca8a77edde75ef` | 1 +2 −1 | `PR:403–416` |
| Q2 的回写 | （主控）spec、plan 与设计照负责人对 Q2 的回答 | `c46bd517ed0fea32fa2a750d982f78195d970817` | 3 +37 −32 | `PR:417–418` |
| T11 | 实测：K16 与 M2 的五项、三个基准（§2.11） | `142abe3fc0e9fb8569011cf2590b427dcb45e958` | 12 +781 −2 | `PR:419–468` |
| T12 | 上 Linux runner（§2.12）；之后分支 CI 2（主控） | `23daf86db5101c3a512224f04bf706cb799862a2`、`0788c0689dd3f6db9e3e9ec0bfca9eec190a4ce2` | 3 +71 −62；8 +456 −16 | `PR:469–512` |
| T13 | 本记录 §1–§8、设计照实、spec 与 plan 改实、五行交接、差异清单一行（§2.15） | 本记录所在的提交 | 9 个文件 | `PR:513` 起 |

起草至 T12（`6ec0a833..0788c068`，22 个提交，`git diff --shortstat`）：1714 个文件 +38199 −648（新 1647、改 67）。`third_party/` 1619 个 +32906（`TPP`：还原 1375、补写 1、原样 240、`LICENSE`、`package.json`、`README.md`，2,236,925 字节）；`docs/` 11 个 +1549 −32（新 5：re-123、re-124 的原文与处理，spec、plan、本记录的骨架；改 6：设计、P7b 的 spec、plan 与记录、`docs/v0/frontend-changes.md` 425 → 435、`docs/release-notes/v0.1.0.md` 76 → 77）；`tools/` 16 个 +1533 −444（新 7：`notices-spdx.mjs` 83、`notices-judge.mjs` 192、`workflows-samples-rb.mjs` 213、`release-build-paths.mjs` 52、`propel-source.mjs` 295、`propel-source-samples.mjs` 167、`workflows-rb.mjs` 123；改：`notices-read.mjs` 398 → 165、`notices.mjs` 297 → 323、`notices-samples.mjs` 269 → 356、`notices-world.mjs` 173 → 198、`notices.json` 339 → 340、`workflows.mjs` 305 → 306、`workflows-samples.mjs` 330 → 280、`keywords.json` 3856 → 3968、`parity.json` 305 → 300）；`e2e/` 15 个 +1291 −20（新 7：`EF/measure.ts` 296、`EF/whole-app-pages.ts` 218、`EA/instance.ts` 39、`ED/k16-memory.spec.ts` 366、`ES/release/k13-help-menu-source.spec.ts` 69、`ES/release/whole-app-requests.spec.ts` 231、`E/playwright.release-measure.config.ts` 21；改 8：`EF/compose.ts`、`compose-project.ts`、`drill.ts`、`route-modules.ts`、`E/package.json` 一行、`playwright.m8-pages.config.ts`、K13 (API) 与 S3 两个故事）；`server/` 24 个 +517 −127（新 8：`PF/config/instance.go` 80、`instance_test.go` 77、`load_fixture_test.go` 123、`IN/domain/source_url.go` 46、`source_url_test.go` 42、三个基准 18 / 40 / 28；改 16，含生成物 `server.gen.go`、`apidoc/openapi.json` 与修复 A 的 `apitest_test.go`）；`web/` 21 个 +72 −17（12 行许可证、帮助菜单与它的单测、两份 `common.json`、`schema.gen.ts`、四个测试字面量）；`api/` 2 个 +17 −1（`instance.yaml` 与 `dist/openapi.yaml`）；`deploy/` 1 个（新 `release-inputs.sh` 87）；`.github/` 1 个（`RB` 228 → 426，+202 −4）；根目录 4 个（`Makefile` 297 → 300、`NOTICE` 56 → 67、`README.md` 471 → 476、`knip.jsonc` 35 → 38）。`ci.yml`、`RL`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、两份 `go.mod`/`go.sum`、`deploy/compose.yaml`、`deploy/Dockerfile`、`deploy/smoke.sh` 都没动；`package.json` 只有 12 行许可证与 `e2e/package.json` 的一行脚本（`L/t11-package-lines.txt`）。

## 2. 设计条目 → Task

| 条目 | 做法 | spec 节 / Task | 提交 | 验证 |
|---|---|---|---|---|
| P7b 交来的回填 | `SR7b` 的状态、§9 的引言与 §9.4，`D:527`，P7b spec §4 的勾，P7b plan 的抬头；本记录的骨架 | §2.1 / T1 | `a6de2936` | `t1-p7b-numbers-2`、`t1-p7b-verify`、`t1-p7b-receipts`（787 张） |
| 基线 | 640 / 221、`m8-pages` 48 / 8、release 三张名单；Docker 与两个留着的镜像；12 行许可证、地址与 CDN 的普查；propel 的 source map 普查；本机内存的预览；余量的底；`RB` 的 `paths` 的预估 | §2.2 / T2 | — | `t2-*`；检查点 0 |
| `SR7a` §7 的声明工具缺口第 5、6 条（限定复核 R4） | 五个世界样本先钉住两处 `cover()` 与三个半条件，再把 398 行的 `notices-read.mjs` 纯搬移地拆成三份 | §2.3 / T3 | `f292c23b`、`c023ab1f` | 十个变异；两份声明与自检的输出拆前拆后逐字节相同 |
| `SR7a` §7 的缺口第 1–4 条（整审 M8） | `judge()` 三处与 `registryProblems` 的形状、`web.inputs` | §2.4 / T4 | `2286ec7e` | 11 个 RED 样本；六个变异；`make dist` 的声明不变 |
| `SR7a` §7 的两道发布守卫与发布说明一步（限定复核 R2）；re-124 重要 1 | 样本拆出 `workflows-samples-rb.mjs`；G1–G3；`RB` 的 `paths` 恰是 `tools/release-build-paths.mjs` 的名单 | §2.5 / T5 | `95d5041f`、`922e4cd4` | 八个变异 |
| M1-3；M4-06* 的静态一半 | 12 个 `license` 改 `AGPL-3.0-only`；`KW` 的 `package-license`、`web-absolute-urls` 与三条例外 | §2.6 / T6 | `6b64297c` | M1-3 的关闭条件为空；锁文件与声明不变；三个变异 |
| K13 的源码一半（接口）；§8.6 的源码入口；§15 E 第 13 条 | `load_test.go` 先拆；`instance.source_url` 与校验；契约先行；`IN/domain/source_url.go`；K13 (API)、S3；README 的表与“源码地址” | §2.7 / T7、修复 A | `e5d1d407`、`2cc29385`、`c4052ce4`、`57af9c01` | 八个变异与 `fixa-mut-json`；契约测试；S3、K13 (API) |
| K13 的页面一半；§7 `:296` | 帮助菜单在“API 文档”之后加“源代码”；K13 (page)；`TP` 的 K13 进 `pairs`（18） | §2.8 / T8 | `ab117904` | 单测三格；六个变异；K13 (page) 的 Chromium、WebKit（Firefox 延后） |
| B5-1；M1-5 的第 5(a)、5(d)、13 条；§15 E | `TPP` 1619 个文件；`PS` 在 `make lint-web`；前端改动清单、README、`NOTICE`、发布说明 | §2.9 / T9 | `cb761698`、`a8278687` | 九个变异；第一个提交上 `make knip` 过 |
| M4-06* 的页面一半；`SR7b` §7 的 o10 | 以构建的路由清单为准的巡检（46 个路由、51 站）；构建产物的主机普查；`C.UTF-8` 的排序看一眼 | §2.10 / T10 | `152dd7ba` | 三个变异；默认套件与 `m8-pages` |
| K16；M2-2；§8.5 | `test:release-measure` 的两条（K16 与 M2 的五项）；三个基准；`TP` 的 K16 归命令行类；README 的“内存” | §2.11 / T11 | `142abe3f` | 八个变异；本机预览 |
| §8.7 的作业 3；负责人 2026-12-13 的硬条件与 2026-12-16 的 (B)；`SR7b` §7 的 O3 | `RB` 的 `runtime` 与 `runtime-release`；`deploy/release-inputs.sh`；`paths` 33 项；夹具在 `CI` 上必给发布物 | §2.12 / T12 | `23daf86d`、`0788c068` | 七个变异；分支 CI 2 的 `runtime (amd64)` |
| 文档、检查点 1 | 本记录、`D` 照实、五行交接的处理结果、差异清单一行 | §2.15 / T13 | 本记录所在的提交 | §8 的检查；检查点 1 与分支 CI 3（主控） |

**段间交来、本段的去处**（spec §5）：`SR7b` §9、`D:527`、P7b spec §4 → T1（做完）。`SR7b` §7“给 P7c”：怎样上 Linux runner → 负责人的 (B)、T12（做完，分支 CI 2 的 `runtime`）；没有执行过的 Linux 分支（密钥的 `chmod 600` 与 `sudo -n chown`、备份的 `sudo -n cp -p`、第二个项目的密钥、收尾删 65532 属主的密钥）→ 分支 CI 2 的 compose 的三条第一次在 Linux 上走过、过（§4.10）；`instance.source_url` 与 T3 的两格和 README 的表 → T7（两格 103 → 104 个键，D1 照核）；内存的配置照 README → T11（照“安装（示例 compose）”起、`compose.override.yaml` 加 `GODEBUG`）；K13 (page) → T8；o10 → T10（两处按名字的列表，发布说明照实写）；O3（发布物的两个变量）→ T12（`CI` 上必给、`SHA256SUMS` 与镜像里的程序都核）；O4（演练失败时库的快照）→ 留给 P8（§7）。`SR7a` §7“给 P7c”：内存进发布工作流与 `needs` → T12（`runtime-release` 在上传路里 `needs: build`，`RL` 的 `publish`、`rehearse` 经 `build` 等它）；两道守卫与发布说明一步 → T5；声明工具的缺口 1–6 → T3、T4；K13 (page) 与成对 → T8；`instance.source_url` → T7；`license` → T6；propel → T9；文档页渲染器的许可证已在 `THIRD_PARTY_NOTICES`，不另做。五行交接的处理结果见 §8 的 T13：M2-2（六项的数字、测法与结论，关闭条件做完，发布候选上的数由 P8 补）、B5-1（对应源码做完，分享图仍开）、M1-3（关闭）、M1-5（关闭）、M4-06*（CSP 与第三方请求的全应用核验、许可证做完，余项照附录 A 进 v0 之后）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，起草与预检的处置照 re-123、re-124 末节的“处理（主控）”与 `PR` 里主控的 Ruling。

- **起草、预检与负责人**（`PR:27–81`、`:166–167`、`:338`）：预检 re-123 第一次由 Fable 跑时被用量上限切断，负责人 2026-12-14 定到 12-18 05:00 之前审查改用 Opus（`PR:31`）；负责人 2026-12-16 对 Q1 答 (B) 并接受两个条件、对 re-124 重要 1 答“只列发布专用的文件”、对 Q2 答“按堆内存判”（K16 以空闲 600 秒的 `RssAnon` < 50 × 10⁶ 字节判，`VmRSS`、`RssFile` 与 60、180 秒照记，README 写明常驻约 55 MB、其中约 35 MB 是程序文件页，不改产品）；2026-12-18 答本机 Firefox 的页面故事“先不测了，最后再说”。主控对 re-123 的 I1–I5、m1–m11 全收，对 re-124 的 m1–m6、o1–o9 照裁定（R16：`RB` 过 400 行不拆）。
- **T1**（P7b 的回填，spec §2.1）：
  - 数都以 `B` 与 W11 修复的原件重核（新台账脚本 `L/t1-p7b-numbers.py`，照 `B/t1-p7a-numbers.py` 改写），与 spec §2.1 起草核过的、主控派 T1 时给的逐个相同；W11 修复之后的 main CI 49159364622 由 `t1-w11-fetch`（`L/ci-fetch.sh`）取原件；档案 `t1-p7b-verify`（4590 个文件，清单的 sha256 同 spec）、`t1-w11-verify`（1483 个文件，清单的 sha256 同主控给的）。
  - **与 `B` 的台账不符的一处，以原件为准**：`B/progress.md:583` 说 main CI 的 attempt 2“GitHub 连同依赖一起重跑”七个作业；原件里只有 e2e (2) 真的重跑（994 秒），另六个作业的开始与结束时刻与 attempt 1 相同、日志逐字节相同，是 attempt 1 的结果带进 attempt 2 的。spec §2.1 只写“七个作业 success”，数不受影响；`SR7b` §9.4 照原件写。
  - **制品数**：`B` 里没有 main 那几次运行的 wait 日志（主控以 `ci-fetch.sh` 取，它不读制品），新台账脚本 `L/t1-artifacts.sh` 以只读的 `gh api` 读：main 上的检查运行 49145891924、W11 之后的 main CI 49159364622、最终分支 CI 49141813261 都 0；main CI 49145891919 有 1 个——attempt 1 红的 e2e (2) 照 `ci.yml` 上传的 `playwright-report-2`（主控据它解 trace 到 `B/main-w11/`），不是发布物。P7b spec A13 的“制品数 0”照它的 §2.13 读作 main 上的检查运行的，main CI 的那一个与 attempt 1 的红一起写进 A13 的出处（说明两句）。
  - 勾 P7b spec §4 之前，另以新台账脚本 `L/t1-p7b-receipts.py` 重读 `B` 里 A1–A13 各项那个 Task 的全部收据（A6 加 T6 的修复与分支 CI 1，A7 加 mid 与 `mid2`，A13 加检查点 1、分支 CI 2、修复轮 A/B/C 与它们的快核、终检、最终分支 CI、`sr2` 与 main 的取件），共 787 张，exit 都与 `SR7b` 和 `B` 的台账说的相同（`t1-p7b-receipts`）：检查与 GREEN 是 0，RED 与变异非 0、输入不变，变异的数与 `SR7b` §4.9 相同；台账记明的作废、有意的失败与 mid 的红各带自己的码（`mid-release-compose`、两张作废的 K15 RED、`t9-mut-cleanup-refs`、拆前拆后的出错与致命输出等）。A7 的“mid 全过”是红一次、修根因之后 `mid2-` 过（`SR7b` §5）；A13 带上面的两句说明。
  - 引文按所在文件自己的缩写写：`SR7b` 与 P7b spec 里 P7b 的台账是 `L`、台账的行是 `PR:<n>`，本段的脚本写“P7c 台账的 `t1-…`”；`SR7b` §9.4 的合并照 `B/progress.md:579` 写 `git merge --no-ff codex/m8-p7b`。
  - P7b 的 worktree 与远端分支已删，本地分支 `codex/m8-p7b`（`7037e451`，已在 main 里）还在（`t1-branches`）；`SR7b` §9.4 照实写，分支不归 T1 删，报主控（主控核过 `7037e451` 在 main 之后以 `-D` 删，`PR:146`）。
- **T2 与 Q2**（`PR:136–147`、`:164`、`:166–167`）：第一次的探针照规矩在 180 秒的 `VmRSS` 过 45 MB 的早报线即停（exit 3），主控裁定先跑满 600 秒再谈判法：脚本加 `--until-600` 与 `RssShmem`、cgroup 的 `anon`/`file`，以新标签 `t2-memory-probe-600` 重跑；之后负责人答 Q2（K16 判 `RssAnon`），T11 照它写断言与变异。`t2-urls` 是 11 个文件 17 处（spec §2.2 写的“12 个文件”是数错了，命中与起草的相同；T13 改 spec）。
- **T3**（`PR:180`、`:198`）：两个提交各自核了再提交（样本的一个先有 `t3-lint-web-samples`、`t3-knip-samples`，再拆）；plan 之外另加逐行证纯搬移的 `t3-move-proof` 与读者核 `t3-readers-before`/`-after`。
- **T4**（`PR:202`、`:206`、`:223`）：第 1 条的“为何不必印更深处的文件”没有结构化的位置——登记了 `web.covers` 即视作看过（主控：`covers` 按许可证分文件，ISC 的那 11 个就是理由，注册表的改动经审查），不另加理由字段；断网切断一次，续做之前以 `git diff` 重读未提交的改动；`t4-lint-web` 一次红在自己写的 `no-map-spread`，改两层循环之后自检、dist 与六个变异以 `-2` 在最终的树上重跑。
- **T5**（`PR:229`、`:236`、`:266`）：`SAMPLES` 的次序取“两组各自次序不变、`RB` 的 16 个整组在末尾”（`--self-check` 的输出逐字节相同，内容以 JSON 逐个相同）；G1 按 case 分支的行（以 `;;` 结尾）核“除 release not found 之外一律 exit 1”，多行的分支闭合地失败（R10）。主控裁定：`WF` 已 367 行，T12 加 `runtime` 的规则若会过 400，先纯搬移地拆。
- **T6**（`PR:254–255`）：`package-license` 的否定前瞻紧贴冒号（第一次的写法被自己的不命中样本挡住）；以定稿的 `files` 与 `content` 重做的普查 `t6-urls`：范围内 2090 个文件，14 行在 8 个文件，规则的命中恰是三条例外（`draft-urls2` 的另 3 行在现在不看的测试替身里），例外照 spec 不改。
- **T7**（`PR:275`、`:285`、`:297`、`:301–302`、`:304`）：`load_test.go` 先纯搬移地拆（`t7-move-proof`，40 个顶层、555 个连子测试前后相同）；`get_info_test.go` 已有的一格把提交由 7 位改为 40 位（那一格是“换上提交”，7 位会走回落、与新加的一格重复），另加 `unknown` 回落一格；`t7-mut-yaml`、`-fallback`、`-hex` 除了 spec 点名的那一处，同一性质的别的格也红（照实记）。spec §2.7 说“契约里一处 `example` 也没有”不实——`api/modules/instance.yaml` 本有 5 处 `examples`（`product`、`version` 与 `Timezone` 的三项）；不写的裁定照做（`api/redocly.yaml` 关掉 `scalar-property-missing-example` 的理由仍成立），T13 改 spec 的说法；生成的字段名是 `SourceURL`（spec 写的 `SourceUrl`），没有 `omitempty`，`t7-mut-handler` 的结论不变。`make test-web` 一次红在 `core/store/issue/profile/filter.store.test.ts` 的第一格（冷导入整棵 `root.store` 贴着 Vitest 5 秒的默认期限，单跑 1221 毫秒），与 T7 无关、重跑一次；主控裁定：记进 §7，本段之内再撞一次即修根因（把冷导入挪进 `beforeAll` 并给明确的期限），之后没有再撞。
- **T8**（`PR:308`、`:323`、`:327`、`:337–338`）：图标取 `@makeplane/propel/icons` 的 `GitCommitOutline`（链到的是运行的那个提交的源码；`CodeOutline` 已给“API 文档”，`Github`/`Gitlab` 是某一家的标志）；`root.test.tsx` 的 mock 改为 `vi.hoisted` 的可变对象，`source_url` 取部署者自己的、没有 `{commit}` 的地址（`https://git.example.com/acme/nerve`），否则 `t8-mut-open` 在单测里杀不死；**`t8-mut-key`（删 zh-CN 的键）红在 `@nerve/i18n` 的 `check:sync`，不是 spec 写的 `tools/i18n-keys.mjs`**（它只读 en，由来已久），另加 `t8-mut-key-en` 红在 `i18n-keys`——两道都在 `make lint-web`，T13 改 spec 的说法；两份 `common.json`（807 行）是语言包的数据，各加一行。负责人 2026-12-18 定 Firefox 的页面故事先不跑，主控：mid 的页面配置只跑 Chromium 与 WebKit（`--workers=2`），终检之前再问负责人。
- **T9**（`PR:340`、`:365–366`、`:368`）：`TPP` 照收还原出的 `src/icons/other-products/sentry.tsx`（对应源码必须完整；关键词 `unsplash-telemetry` 只扫 `web/**`，不冲突）；“69 个找不到的目录入口”是还原的源里 69 个解析不到的相对导入、合起来 **62 个不同的目录**（7 个目录 `./X` 与 `./X/index` 两种写法都有，62 个都有 `dist-unmapped/X/index.js` 与 `index.d.ts`；118 个入口里另 56 个只经包的 `exports`），T13 给 spec §2.9 补这半句；样本 17 个（spec 的十一种不过都在，另每条子句一个不过与一个过）；`--write` 只重写 `src/` 的还原部分与 `dist-unmapped/`，`LICENSE`、`package.json` 由人拷；`PS` 295 行，离 300 的上限只余 5 行（§7）。
- **T10**（`PR:374–377`、`:396`、`:398`、`:400`）：路由的覆盖只数 `index` 为真或 `path` 非空的路由，根路由（`root.tsx`，文档外壳）不算；② 的管理员先不 onboarded、`/onboarding` 是第一站，之后经接口标成 onboarded；`expectNothingElsewhere` 先判 CSP 违规、再判发往别处的请求（被 CSP 挡下的请求在 Chromium 还可能另报成一次请求）；表情选择器一站有界轮询“画出了表情或已有违规与请求”再判；`EF/browser.ts` 与造数据的夹具都没改（5 个文件）。排序的结论比 spec 写的“项目列表”窄：`ListProjects` 先按账户在侧栏的位置排他参加的项目，名字只决定他**没参加**的项目的次序——发布说明与 §4.8 照这个写（主控）。
- **mid 与修复 A**（`PR:402–416`）：根因是 `PF/httpserver/apitest/apitest_test.go:19-20` 手写的 `instanceJSON` 没有 `source_url`，T7 把它定为必有之后读它的三个测试红在契约检查；T7 的回归普查只找 `InstanceInfo` 的字面量与 `NewGetInfo` 的调用、只跑所动的包，漏了原样的 JSON 串。修复 A 补字段（放在 `commit` 之后，照这个常量自己的契约次序）、再普查原样的实例 JSON（别处没有坏的）、第 0 路全跑（90 个包 ok）。主控把教训记进 §7。
- **T11**（`PR:420–422`、`:428–429`、`:460`、`:465`、`:468`）：`EF/measure.ts` 导出夹具 `measureFixture` 与类型、故事自己 `extend`（不导出新的测试对象，免得改 `tools/parity-read.mjs` 的 `READ`；主控照收、T12 不改）；③ 的 429 回答的 `code` 两个桶都是 `rate_limited`，桶名（`auth_failure` 或 `authenticated`）只在 nerve 的 `rate limited` 日志里——每个请求带 `X-Request-Id: gate-<n>-<k>`，读 `docker compose logs nerve` 按请求号配上桶名（spec §2.11 的“`auth_failure` 或 `authenticated`”说的是桶）；`E/package.json` 的一行插在两条 release 脚本之间（恰 +1）；不跑 Go 的三路全量（三个新基准不在普通的 `go test` 里，检查点 1 的 `final.sh` 跑全量）。第一次运行红在“构建目录的每个文件都取过”（Vite 以反引号写地址，正则前导各加反引号）；第二次过了但作废（同一个文件里重复点名的块排了多次，取了 6,133 次、104,540,179 字节，改成逐个判 `seen`、原件另记 `requests`），第三次才是数。plan 的“Files（13 个）”实列 12 个，T13 改 plan。
- **T12**（`PR:470–472`、`:478`、`:482–483`、`:487`、`:504–505`）：照裁定先纯搬移地拆（`WF` 的草稿 416 行），两份共用的 YAML 助手随 `releaseBuild` 进 `tools/workflows-rb.mjs`、`WF` 从它导入（免循环，照 T5 的先例）；**改已有测试**：`workflows-samples-rb.mjs` 的 fix2 14、fix2 15 两个样本的锚 `if: ${{ !inputs.upload }}` 在 `runtime` 里也有了，锚改从 `check` 的名字一行起，编辑的内容与 `want` 一字不改（主控照收，spec §2.14 的 `WF` 一行）；探针查出脚本取 `/nerve` 不该依赖镜像的 CMD（改 `docker create --entrypoint /nerve`），探针也收紧到各认那一句、假镜像带真的 revision 标签（第一次的 `t12-inputs-probe` 作废）；`EF/measure.ts` 不改（它的镜像只经 `compose.ts` 的 `releaseImage()`，那里 `CI` 上已必给）；“删去 `runtime-release`”的样本以改名实现。
- **分支 CI 2 之后**（`PR:507–512`）：主控裁定 README 的内存一行（常驻约 55 MB、其中约 35 MB 程序文件页）不改：runner 的 `VmRSS` 52,804 KiB（54.07 MB）、`RssFile` 37,708 KiB（38.61 MB，36.8 MiB），本机 59 / 35.6 MB，都在“约”的范围、且随环境变；本段的检查运行以自己构建的发布物跑 compose 的三条与演练（自洽），以发布的制品跑仍在 P8 的 `runtime-release`（P7b 的硬条件）。
- **T13**（本 Task，`PR:513` 起）：
  - 照台账把 spec、plan 与设计里与实施不同的地方行内改实（行数都不变：spec 301、plan 223、设计 773）。**spec**：状态行加“实施（2026-12-19）”一句；§2.2 的“12 个文件 17 处”改 11 个文件；§2.7 的“契约里一处 `example` 也没有”改为 `instance.yaml` 本有 5 处、新字段照不写，`SourceUrl` 改 `SourceURL`；§2.8 的 `t8-mut-key` 改为红在 `check:sync`（另 `t8-mut-key-en` 红在 `i18n-keys`）；§2.9 的“69 个找不到的目录入口”补“69 个解析不到的导入、62 个不同的目录”。**plan**：抬头加“实施”一句；“性质与变异”表的 `t8-mut-key` 一格同 spec；T11 的“Files（13 个）”改 12 个、末尾“超限时的拆法”里 T11 的 13 改 12。**设计**：§8.5 `:333`、§8.6 `:339`、`:342`、`:343`、§8.7 `:350`、§12 `:461`、§14 `:528`（见 §8 的 T13）。
  - 余量另以台账脚本 `L/t13-ci-measured.py` 读本段两次分支 CI 的实测（`p7c-margin.py` 的样本写死是 P7b 的四次 CI），一张收据 `t13-ci-measured`；`t13-margin` 的 `--runtime` 取分支 CI 2 的实测 1361 秒。
  - spec §6 的核对（`git grep -n 'instance' docs/v0/plane-diff.md` 只有表的一行与接口的引言，没有 `/instance` 与 Plane 不同的登记）：在“四、行为差异”的表里、“备份与恢复（M8/P7b）”之后加“运行提交的源码（M8/P7c）”一行。

## 4. 证据

### 4.1 P7b 交来的

**P7b 的回填**（T1，spec §2.1 第 1–3 项）：见 §8 的 T1 与 §3 的 T1。`SR7b` §7“给 P7c”的各条的去处见 §2 的表末。

### 4.2 基线

T2（spec §2.2，`PR:123–165`）：`t2-default-list` “Total: 640 tests in 221 files”、`t2-m8pages-list` “Total: 48 tests in 8 files”、`t2-release-lists` release-compose 3 / 3、release-drill 3 / 3、`m5-slow` 2 / 1（写进 `L/t2-*`，之后各 Task 与快核照它比）；golangci-lint 2.13.2 已在 `L/bin`；本机 Docker 29.10.1（Docker Desktop 4.101.0，linux/arm64）、Compose v5.8.1、buildx v0.39.0（只读）；`t2-kept-images`：`64c8b0d31e4a` 与 `8ce6dd87e982` 的 Id 与 RepoDigests 恰是 compose `db` 一行与 `deploy/Dockerfile` 的 `FROM` 的摘要（本段不删、不拉）。`t2-licenses` `"license": "AGPL-3.0"` 恰 12 行（已是 `AGPL-3.0-only` 的三个：根、`e2e`、`api-client`）；`t2-urls` 与 `draft-urls2` 逐字节相同，17 处在 **11 个文件**；`t2-cdn` 为空；`t2-config-keys` 103 / 103、104 个名字。**propel 的普查**（新台账脚本 `L/t2-propel-map.py`）：锁定的 `@makeplane/propel` 0.3.0（`AGPL-3.0-only`）的 map 带全文的源 1375 个、1,821,742 字节、树哈希 `746339f0221207019a9beffb2662607af36277d76ffc8ee8b432e9cda9dda7bc`，缺 `src/internal/variant-props.ts`，锁文件的完整性哈希 `sha512-nGhiE42v…` 与前端改动清单 `:20` 的相同；`dist` 里没有 `.map` 的 `.js`/`.css` 121 个（118 个 `index.js`、3 份 CSS），源没有还原又不是补写的 `.d.ts` 119 个，合计 240 个、370,095 字节、没有绝对地址；`TPP` 合计 1619——与 spec 逐项相同。**本机内存的预览**（`L/t2-memory-probe.sh`，§4.9 的本机一表）：第一次在 180 秒停（`VmRSS` 72,784 KiB，过 45 MB 的早报线；`RssAnon` 37,620、`RssFile` 35,164），跑满 600 秒的一次 `VmRSS` 54,744、`RssAnon` 19,584、`RssFile` 35,160 KiB，`memory.current` 35,856,384 字节——负责人据此答 Q2。余量的底 `t2-margin-dry` 与 `draft2-margin-dry` 逐字节相同（§6）；`t2-lint-web` 5.50 秒、`t2-test-web` 108.42 秒；`t2-rb-paths`：今天的 16 项命中 plan 列的 102 个文件里的 10 个（T3、T4 的 `tools/notices*`，T9 的 `Makefile`、`NOTICE`，T11、T12 的 `RB`），定稿之后另合 7 个。检查点 0 见 §5。

### 4.3 声明工具

**样本先行与拆**（T3，spec §2.3、R9，`PR:170–199`）：`tools/notices-samples.mjs` 加五个世界样本（两个许可证的手登条目只印一个文本；标准库的两个标识只印一份；`go version -m` 没有 `GOOS`；Go 条目 `texts` 的标识在 `tools/notices-texts/` 没有文件；`covers` 把标识交给 `"fallback"` 而没有回落），自检 55 → 60 个；五个变异（手登与标准库的 `cover(`、`GOOS`、`!texts.has(id)`、`"fallback"` 一半）各只点名自己的样本。之后由台账里的 python 逐行切出三份：`notices-spdx.mjs`（83）、`notices-read.mjs`（164）、`notices-judge.mjs`（161），`notices.mjs` 297 → 290 只换导入；`t3-move-proof`：391 行里 389 行相同、2 行只多 `export `；拆前拆后 `make dist VERSION=0.0.0-local.1` 的两份 `THIRD_PARTY_NOTICES`（amd64 `3f27cc04…`、arm64 `1ad53bae…`）与 `--self-check` 的输出（`a762a2da…`）逐字节相同（`t3-self-diff`）；五个变异在新文件里各再红在自己的样本（`t3-mut2-*`）。

**四个缺口**（T4，spec §2.4、R9，`PR:200–223`）：RED 先行（`t4-red-self`：恰新的 11 个样本“got no problem”）；`judge()` 的三处——① 单一标识的网页包没有 `covers` 而印出的不全是根上的、不以 NOTICE 起头的文件（或更深处另有）即要 `web.covers` 写明；② 回落的文本 `<copyright>` 不恰一个、Go 条目的标准文本带 `<copyright>`；④ `web.inputs` 的每个名字是生产依赖或手登条目的 `host`——与 `notices.mjs` 拆出的纯函数 `registryProblems`（`web.inputs` 是名字的列表、`web.fallback` 的值非空、`web.bundled[].packages` 的每项有名字、版本与许可证）；`notices.json` 加 `"inputs": ["emojibase-data", "tailwindcss"]`。只读探针 `t4-probe-roots-2`：377 个包里第 1 条的三种形状各 0 个（`victory-vendor` 已登记），与“今天的树一个实例也没有”相符；`t4-dist-2` 的两份声明与 T3 的逐字节相同（`web.inputs` 不多印）。行数：judge 192、`notices.mjs` 323、样本 356、世界 198（都在 400 之下）。

### 4.4 工作流的守卫

**样本拆出与 G1–G3**（T5，spec §2.5、R10，`PR:225–251`）：16 个改 `RB` 的样本连同三组注释纯搬移进 `tools/workflows-samples-rb.mjs`（`t5-move-proof`：交错证与 JSON 逐个相同；自检的输出逐字节相同）；`WF` 的 `release()` 加 G1（`gh release view "v$VERSION"` 一步的 case 分支除 `*"release not found"*)` 都 `exit 1`、且在任何 `docker push`/`gh release create` 之前）、G2（推之前有 `docker buildx imagetools inspect --raw "$ref"`、与 `$id` 不符的一行之后 `exit 1`）、G3（`version` 有 `test -f "docs/release-notes/v$BASE.md"` 与 `exit 1`，`gate` 依赖 `version`）；`releaseBuild()` 加 `paths` 与 `RELEASE_BUILD_PATHS` 集合相等、每项一次；新 `tools/release-build-paths.mjs`（今天的 16 项，按组写明为何收它们）。RED `t5-red-self` 恰 12 个样本红；样本 52 → 64；`WF` 305 → 367。变异：`RL` 删去整步、`if false`、`true ||` 三处各让 G1、G2、G3 点名；规则恒过让样本点名；`RB` 的 `paths` 多 `README.md`、少 `deploy/smoke.sh`、重复一项各点名那一项。

**`RB` 的两个作业的规则**（T12，spec §2.12、R11，`PR:469–503`）：先纯搬移地拆（`23daf86d`：`WF` 367 → 308、新 `workflows-rb.mjs` 68，`t12-move-proof` 交错证、自检与真文件的输出逐字节相同），再在 `workflows-rb.mjs` 加：表里 `runtime`（`${{ !inputs.upload }}`）与 `runtime-release`（`${{ inputs.upload }}`，必 `needs: build`），两个作业各经 `runtimeSteps`——`run` 以 `sh deploy/release-inputs.sh` 起头的一步、`id: inputs`；`run` 含 `test:release-` 或 `go test … -bench` 的每一步在它之后、`if` 含 `!cancelled()` 与 `steps.inputs.outcome == 'success'`；`test:release-compose`、`test:release-drill` 在 `test:release-measure` 之前；读 `$NERVE_MEASURE_EVIDENCE` 的一步恰 `if: ${{ always() }}`。RED `t12-red-self` 恰十个样本；之后样本 74 个、3 个工作流；行数 `WF` 306、`workflows-rb.mjs` 123、`workflows-samples-rb.mjs` 213、`release-build-paths.mjs` 52（≤ 80）。

### 4.5 许可证字段与关键词

T6（spec §2.6、R14，`PR:253–265`）：12 个 `package.json` 的 `"license": "AGPL-3.0",` 改 `"AGPL-3.0-only",`；M1-3 的关闭条件 `git grep -n '"license": "AGPL-3.0"' -- '*package.json'` 没有输出（`t6-licenses`，`AGPL-3.0-only` 共 15 个）；`pnpm install --frozen-lockfile` 之后锁文件的 sha256 不变（`t6-lock`，工作区包的 `license` 不进锁文件）；`make dist` 的两份声明与 T4 的逐字节相同（`t6-dist`）。`KW`（3856 → 3968，+112 −0，`phase` 不变）：`package-license`（`files` `^(?!third_party/)(?:.*/)?package\.json$`，`"license"` 的值不是 `AGPL-3.0-only` 即命中；样本命中 `AGPL-3.0`、`MIT`、`AGPL-3.0-or-later`、`AGPL-3.0-only-x`、`UNLICENSED`，不命中 `AGPL-3.0-only` 与名字 `license-checker`）与 `web-absolute-urls`（网页源码，测试、替身与生成物之外；允许 `www.w3.org`、`example.com`、`.example`/`.test`/`.invalid`、`localhost`、`127.0.0.1` 与空主机；不分大小写）与三条例外（`metadata.ts` 的 `REPOSITORY_URL`、`utils/src/string.ts` 的 MDN 地址、`utils/src/url.ts` 的 `https://malicious.com`，各 `count` 1、带理由）。三个变异：把字段改回 `AGPL-3.0` → `package-license` 点名 `web/apps/web/package.json:5`；`REPOSITORY_URL` 的主机改 `cdn.jsdelivr.net` → 命中且例外“不再匹配”；`index.css` 首行之前加谷歌字体的 `@import url(…)` → 命中。

### 4.6 源码地址与帮助菜单

**配置**（T7 的提交 1、2，spec §2.7、R2，`PR:269–283`）：`load_test.go` 的 `testBase`、`embedded`、`writeFile` 纯搬移进新 `load_fixture_test.go`（461 → 349 与 122，`t7-move-proof`；`t7-split-cmp` 40 个顶层、555 个连子测试相同）。新 `PF/config/instance.go`（80 行）：`InstanceConfig.SourceURL`（`koanf:"source_url"`），载入时校验、只报第一个问题——空、`{commit}` 多于一次、不是 http(s)、没有主机、带用户信息（不回显）、`{commit}` 在权威部分/查询串/片段、不独占一段、之前不到两段——消息都以 `instance.source_url` 起头；`LogValue` 加 `instance` 一组（不是秘密）；`config.yaml` 加 `instance` 一节（四行中文注释）；README 配置参考的表加 `instance` 一行、“运维”加“源码地址（M8/P7c）”一条。`instance_test.go`（77 行）：默认、YAML、环境变量、环境变量盖过 YAML 各在 dev/test/prod，四种合与九种不合各逐字比。P7b 的两格由 103 变 104 个键、启动日志 105 个名字（`t7-config`）。§2.14 点名的已有测试照改：`load_fixture_test.go` 的 `testBase` 加一行、`load_test.go:83`（拆前 `:195`）同一行末尾加 `Instance`、`validConfig()` 与 `TestValidateReportsEveryInvalidKey`、`embed_test.go` 的 `want` 各加一行。

**接口**（T7 的提交 3，`PR:284–299`）：契约 `InstanceInfo` 的 `required` 与 `properties` 在 `commit` 之后加 `source_url`（`type: string`、`format: uri`，不写 `examples`——`instance.yaml` 本有 5 处 `examples`，spec 的“一处也没有”是错的、已改——形状写进说明）；`make gen` 写四份生成物，生成的字段 `SourceURL string \`json:"source_url"\``、没有 `omitempty`。`IN/domain/source_url.go`（46 行，只用标准库）：没有 `{commit}` → 原样；提交恰 40 个 `0-9a-f` → 换上；否则照写下的原文取 `scheme://host/<第一段>/<第二段>`（不经 `url.Parse` 重写转义）；`GetInfo` 经构造收模板、`Deps` 加 `SourceURL`、`app_serve.go` 传 `cfg.Instance.SourceURL`，没有新端口。`source_url_test.go` 十格；`get_info_test.go` 两格、`handler_test.go:69` 的调用与 `TestGetInstanceMatchesTheContract` 的期望照改；bootstrap 的测试以字面量建配置、回答 `"source_url": ""`（spec R2）。网页四个 `InstanceInfo` 字面量补字段（只为类型）；新 `EA/instance.ts`（39 行）的 `expectSourceOfTheRunningCommit(address)` 在函数里读 `config.yaml` 恰一行的 `source_url:`、要 `NERVE_COMMIT` 是 40 位小写十六进制；S3 的 `toEqual` 加 `source_url` 的正则；K13 (API) 调它、标题加“and the address of that commit's source”。`t7-k13-api-s3`、`-2` 7 passed；`t7-gen-check` 在提交上过。

**修复 A**（mid 之后，`PR:403–416`）：`fixa-apitest-red` 恰三个红（“missing property 'source_url'”）→ `apitest_test.go` 的 `instanceJSON` 在 `commit` 之后加 `"source_url":"https://github.com/open-nerve/NerveProject",`（提交是 `unknown`，取回落的值）→ `fixa-apitest` 35 个顶层过、`fixa-shard0` 90 个包 ok；`fixa-reasons` 核派生的格各只红在自己的理由上；普查（`file_size_limit`、`signup_enabled`、`"commit": "`、`instanceJSON` 等，Go、TS、mjs、sh、py）：坏的只有这一处。

**帮助菜单**（T8，spec §2.8、R3，`PR:306–338`）：`root.tsx`（66 → 77）在“API 文档”之后加一项（`GitCommitOutline`、`t("source_code")`、`window.open(config.source_url, "_blank", "noopener,noreferrer")`；`config` 未到时不显示），菜单别的不动；两份 `common.json` 加 `"source_code"`：“Source code”/“源代码”；单测三格（en、zh-CN 两格“紧跟在 API 文档之后、点它恰以三个参数调一次 `window.open`”，`config` 为空时没有这一项）RED 在先（`t8-unit-red` 恰两格红）。新 `ES/release/k13-help-menu-source.spec.ts`（69 行，`K13 (page): …`）：建工作区、开首页、打开帮助菜单，最后一行是“Nerve v<版本> (<提交前 7 位>)”；点之前 `context.route("https://github.com/**")` 答一张本地的 200 `text/html` 小页，新标签页的地址经 `expectSourceOfTheRunningCommit`、`window.opener === null`，原页面 `watchPage` 没有发往别处的请求与 CSP 违规（不 stub `window.open`）。RED `t8-k13-page-red` 红在找不到“Source code”；GREEN 默认配置（Chromium）0.5 秒过，`m8-pages` 的 Chromium（16.1 秒）与 WebKit（`--workers=2`，17.1 秒）各 1 passed；**Firefox 未跑**（`t8-tun-check` 9 条 198.18 路由，负责人 2026-12-18 延后）。`TP`：K13 进 `pairs`（`instance:expectSourceOfTheRunningCommit`，18 对；`t8-parity` 两版 110）。名单：默认 641 / 222、`m8-pages` 51 / 9。前端改动清单 §3.2 加一行（425 → 426）。

### 4.7 propel 的对应源码与 AGPL 的说明

T9（spec §2.9、R7，`PR:339–368`）：`TPP`（[`third_party/makeplane-propel-0.3.0/`](../../../../third_party/makeplane-propel-0.3.0/README.md)）1619 个文件、2,236,925 字节——`src/` 从 `dist/**/*.map` 的 `sourcesContent` 逐字节还原 1375 个（同一路径在几个 map 里全文相同，断言过）、补写 `src/internal/variant-props.ts`（26 行，只有类型、留着 `.d.ts` 的文档注释，sha256 `f2f621af3911b963840af125f98319bf93e8d1e929017906393a152b3a848cd3` 记在出处里）、`dist-unmapped/` 原样收包里没有 source map 的 240 个（118 个只做转出的 `index.js` 与它们的 `index.d.ts`、`components/menu/menu-footer.d.ts`、3 份 Tailwind 源 CSS），包的 `LICENSE` 与 `package.json` 原样，`README.md` 写出处（包与版本、锁文件的完整性哈希、npm 来源证明的仓库、目录、提交 `0a31b1529c0f249a058e59ade313d8b34ea8f964` 与工作流）、三类分开数与为什么原样、`src/X/index.ts` 对应 `dist-unmapped/X/index.js` 加 `index.d.ts`、包里没有的（构建脚本、`src/**/index.ts`）与重做的五步。`t9-census`（不经 `PS`，照 T2 的读法独立读包）与 T2 的普查逐项相同；`t9-entries-2`：还原的源里 69 个解析不到的相对导入是 62 个目录、都有 `dist-unmapped/` 的两样；`t9-propel-urls`：`src/` 只有 `www.w3.org`（命名空间），`dist-unmapped/` 没有绝对地址。`tools/propel-source.mjs`（295 行，Node 内置模块）的 ①–⑥：① 名字与版本、锁文件的完整性哈希、`TPP/LICENSE` 与 `TPP/package.json` 与包里逐字节相同；② 每个还原的源逐字节是 map 带的全文；③ `src/` 里不在任何 map 又不是补写的文件即红、补写的 sha256 是出处记的那一个；④ map 不带补写的那一个的全文；⑤ 包里没有 map 的文件恰是 `dist-unmapped/` 的、逐字节相同；⑥ `TPP` 根上恰五样；`--write` 重做 `src/` 的还原部分与 `dist-unmapped/`；`--self-check` 17 个样本（RED 时恰 16 个不过的样本“got none”）。**第一个提交**（`cb761698`）同时带 `TPP`、`PS` 与样本、`knip.jsonc` 的 `"ignore": ["third_party/**"]` 与 `entry`；提交之后工作区干净（`t9-tools-clean`：`git status --porcelain -- tools` 与整个 `git status --porcelain` 都空），`t9-knip-first` 在这个提交上过（没有配置提示，不必改用 `project`）；变异 `t9-mut-knip-ignore` 证 `ignore` 承重（没有它 knip 报 1613 个“未用的文件”）。**第二个提交**（`a8278687`）：`Makefile` 的 `lint-web` 加两行（`t9-mut-wire` 证它们是活的）、前端改动清单第一节的一行与新 1.7“AGPL 的三项义务（M8/P7c）”（5(a)、5(d)、13 条照 §15 E 的选定写）、README“版权”一段（473 → 475）、`NOTICE` 两节各一段（56 → 67；`make dist` 的两个 `tar.gz` 里的 `NOTICE` 与仓库的逐字节相同、两份声明不变，`t9-dist-notice-2`）、发布说明“许可证与第三方”一条（76 → 77）。

### 4.8 巡检

T10（spec §2.10、R8、R13，`PR:369–402`）：`EF/route-modules.ts` 导出 `manifestRoutes()`（`routeModule` 的行为不变，唯一的读者 `k18-pending-navigation-pages.spec.ts` 前后各 1 处）；新 `EF/whole-app-pages.ts`（218 行，巡检表与 `expectNothingElsewhere`）与 `ES/release/whole-app-requests.spec.ts`（231 行）。**路由的覆盖**（`whole app: …`）：构建的清单里带 `path` 或 `index` 的路由 46 个（含 `*`，根路由不算），表里恰是这 46 个；表 51 站：① 不登录 5 站（`/`、`/sign-up`、`/api-docs`、失效的邀请链接、`/no-such-page/here` → 404 页），② 登录的工作区管理员 26 站（`/onboarding` 是第一站；工作项列表一个路由两站：列表与看板；描述里有标注块、打开表情选择器），③ 设置 20 站（个人设置一个路由五站）；三站是重定向。**三条页面测试**（`whole app (page): …`）各 `test.setTimeout(180_000)`、各开一个新的 `watchPage`，每站一个 `test.step`，判“这一页没有 CSP 违规、没有发往别处的请求”；① 之前在登录页两步自检：插一个内联 `<script>` 必须抛错且点名 `script-src`，`fetch("http://127.0.0.2:9/")` 必须抛错且点名 `127.0.0.2`。本机：`t10-tour`（默认配置的 Chromium，9 passed）整条命令 36.78 秒、巡检自己 17.1 秒（① 2.3、② 7.7、③ 7.1）；`m8-pages` 的 Chromium 32.40 秒、WebKit 37.10 秒（各 3 passed）；Firefox 延后（负责人 2026-12-18）。名单：默认 645 / 223、`m8-pages` 60 / 10。变异：表里删 `api-docs` → 覆盖点名 `/api-docs`；`emoji.tsx` 删 `emojibaseUrl={EMOJIBASE_URL}`（之后 `make build`）→ ② 的表情选择器一站点名 `connect-src https://cdn.jsdelivr.net/npm/emojibase-data@latest/en/data.json` 与 `messages.json`；`expectNothingElsewhere` 删违规一句 → 红在自检一。

**构建产物的主机普查**（只进台账与本记录，不做守卫，R8；`L/t10-bundle-hosts.py`，`t10-bundle-hosts`）：`web/apps/web/build/client` 的 JS、CSS、HTML 462 个文件、273 个绝对地址、18 个主机，**判为“会发出”的 0 个**：`www.w3.org` 238（XML 命名空间）、`github.com` 7（`REPOSITORY_URL`——帮助菜单与 Power K 由用户点开的链接；几个库的错误与文档说明）、`localhost` 6（`new URL()` 的基址；RapiDoc 在来源不是 http 时的后备服务器，试调关着）、`reactrouter.com` 4、`example.com` 3、`react.dev` 2、`api.example.com` 2、`cdn.jsdelivr.net` 1（frimousse 默认的 `emojibaseUrl`，被 propel 的 `EMOJIBASE_URL` 覆盖，CSP 也挡）、`local.invalid` 1，另 `locize.com`、`www.i18next.com`、`prosemirror.net`、`www.ibm.com`、`html.spec.whatwg.org`、`radix-ui.com`、`fb.me`、`tailwindcss.com`、`base-ui.com` 各 1——都是错误或控制台的说明、命名空间、占位与基址、被覆盖的默认值；SVG 与 JSON 51 个文件里只有 `www.w3.org` 48。

**`C.UTF-8` 的排序**（只看、只记，R13）：`L/t10-order-audit.py`：`server/` 里迁移之外的 112 个 `.sql`、289 个 `ORDER BY`，`COLLATE "C"` 36 次在 27 行；没有 `COLLATE` 而按文本列排的恰两处——`SV/modules/project/adapter/postgres/queries/projects.sql:54`（`ListProjects`：`ORDER BY u.sort_order NULLS LAST, p.name`，账户参加的项目按他在侧栏的位置，名字只决定他**没参加**的项目的次序）与 `SV/modules/workspace/adapter/postgres/queries/workspaces.sql:17`（`ListWorkspaces`，工作区切换器）。`L/t10-order-probe.sh`（compose 的 Postgres 18.7，只起 `db`）：库是 `C.UTF-8, C.UTF-8, UTF8`；五个名字按库的默认（`C.UTF-8`）与 `COLLATE "C"` 都排成 Beta、acme、zeta、Ärger、中文，按 `en_US.utf8` 排成 acme、Ärger、Beta、zeta、中文。不改查询；发布说明“已知限制”那一条照实改写（77 → 77）——它写的“项目列表”只指账户**没参加**的项目（参加的排在前、按侧栏的位置，主控），工作项列表已写死 `COLLATE "C"`。

### 4.9 实测（本机与 runner 分开）

T11、T12（spec §2.11、§2.12、R4–R6，`PR:419–468`、`:506–512`）。**测法**：照 README 的“安装（示例 compose）”在一个 `nerve-p7b-compose-<hex>` 项目里起发布镜像（prod 配置），README 写过的 `compose.override.yaml` 加 `GODEBUG: gctrace=1` 之后 `up -d --wait nerve`；旁车 `nerve-p7c-measure-<8 hex>` 用 compose 的 `db` 那一行的镜像、`--pid=container:<nerve>`、`--cgroupns=host`、`/sys/fs/cgroup` 只读，读 `/proc/1/status` 的 `VmRSS`、`RssAnon`、`RssFile`、`VmHWM` 与 nerve 的 cgroup 的 `memory.current`、`cpu.stat`；预热是一次登录、八个读（工作区、最近访问、工作项列表与详情、动态、评论、通知与未读数）与构建目录里每个文件取一遍；空闲 60、180、600 秒以运行时钟从预热结束算；GC 一行取 gctrace 里 `@T ≥ A + 60` 的第一行（`A` 是预热结束时旁车读的进程年龄，`/proc/uptime` 减 starttime / `CLK_TCK`）；argon2 的峰值是四个账户同时登录、其间每 200 毫秒一读加 `VmHWM`，回落每 5 秒一读、到 600 秒的 `VmRSS` 加 2 MiB 之内、至多 180 秒；**判：600 秒的 `RssAnon` × 1024 < 50,000,000 字节**，别的照记。收尾先删旁车、再 `down -v`。**两个原件**：`k16-memory.json` 与 `m2-measurements.json`（`NERVE_MEASURE_EVIDENCE`）。**只有 runner 的数算数**；本机是 Docker Desktop 的 linux/arm64 虚拟机，只是预览。下面两张表不混（KiB）。

**runner**（分支 CI 2 的检查运行 50390455521 的 `runtime (amd64)`，`ubuntu-24.04` / 20261129.29.1：`Linux 7.0.0-1020-azure x86_64`、Docker 28.0.4、Compose 2.38.2、4 个 CPU、16,760,315,904 字节；镜像 `nerve:0.0.0-check.9-amd64` = `sha256:c80c90a85113…`，提交 `0788c068`，`release-inputs` 一步核过镜像里的 `/nerve` 与包里的程序逐字节相同；旁车 `nerve-p7c-measure-198193e2`；原件印在 `L/ci-ci2rb/job-155466743876.log:1656-1859`）：

| 时刻 | `VmRSS` | `RssAnon` | `RssFile` | `VmHWM` | `memory.current`（字节） |
|---|---|---|---|---|---|
| 预热之前 | 50,772 | 28,528 | 22,244 | 50,772 | 30,318,592 |
| 空闲 60 秒 | 87,236 | 49,524 | 37,712 | 87,236 | 52,043,776 |
| 空闲 180 秒 | 82,240 | 44,528 | 37,712 | 87,000 | 46,993,408 |
| **空闲 600 秒** | **52,804**（54,071,296 字节） | **15,096**（**15,458,304 字节**） | 37,708（38,612,992 字节） | 87,000 | 17,014,784 |
| argon2 四个并发的峰值 | 130,696 | — | — | 130,696 | — |

- **判（K16）**：15,458,304 < 50,000,000 → **线下**（判线的 30.9%）；`VmRSS`、`RssFile` 照记、不判。
- 预热 0.546 秒（登录 0.087 秒；578 个文件、581 次请求、14,944,201 字节、0.322 秒，3 个 404 是库代码里的 `/assets/manifest.json`、`runtime.js`、`workflow-runtime.js`；八个读都 200、8.5–38.9 毫秒）；`A` = 3.69 秒（uptime 919.25 − 91,556 / 100）≥ 预热的 0.546 秒。
- GC：gctrace 12 行，选 `gc 4 @123.029s … 38->38->5 MB, 45 MB goal, … 4 P`（预热之后 119.34 秒，在 600 秒那一读之前）：活的堆 5 MB、目标 45 MB。
- argon2 的峰值：四个登录各 118.7、134.3、118.4、120.9 毫秒，其间的读取到 1 次，`VmRSS` = `VmHWM` = 130,696 KiB，比 600 秒的 `VmRSS` 多 77,892 KiB（约 76 MiB ≈ 4 × 19 MiB 的 argon2 内存）；回落：180 秒内**没有**回到 54,852 KiB 之内（末一读 130,860）。

**本机预览**（`t11-release-measure-3`，HEAD `c46bd517`：Docker Desktop 的 linux/arm64 虚拟机，`Linux 7.0.14-linuxkit aarch64`、引擎 29.10.1、Compose 5.8.1、18 个 CPU、67,037,712,384 字节；镜像 `nerve:0.0.0-local.1-arm64` = `sha256:6556a813…`；旁车 `nerve-p7c-measure-9b14a50b`；原件 `L/t11-measure-evidence/`）：

| 时刻 | `VmRSS` | `RssAnon` | `RssFile` | `VmHWM` | `memory.current`（字节） |
|---|---|---|---|---|---|
| 预热之前 | 53,576 | 32,992 | 20,584 | 53,576 | 35,954,688 |
| 空闲 60 秒 | 89,740 | 54,124 | 35,616 | 89,740 | 57,954,304 |
| 空闲 180 秒 | 94,004 | 58,396 | 35,608 | 94,004 | 62,394,368 |
| **空闲 600 秒** | **59,132**（60,551,168 字节） | **23,528**（**24,092,672 字节**） | 35,604（36,458,496 字节） | 92,100 | 42,688,512 |
| argon2 四个并发的峰值 | 136,044 | — | — | 136,044 | — |

- 判（预览）：24,092,672 < 50,000,000 → 线下；另两次变异里的 600 秒 `RssAnon` 20,600 KiB（`t11-mut-gctrace`）、20,904 KiB（`t11-mut-limit`）；T2 的满 600 秒预览 `VmRSS` 54,744、`RssAnon` 19,584、`RssFile` 35,160 KiB。
- 预热 0.227 秒（同样 578 个文件、581 次请求、14,944,201 字节，与构建目录相同）；`A` = 3.41 秒；GC：11 行，选 `gc 4 @123.181s … 43->43->5 MB, 45 MB goal, … 18 P`（预热之后 119.77 秒）。
- argon2 的峰值：四个登录各 24.9–25.7 毫秒，`VmRSS` = `VmHWM` = 136,044 KiB，比 600 秒的多 76,912 KiB；180 秒内没回到 61,180 KiB 之内（136,044 → 132,308）。
- `VmHWM` 懒更新：600 秒读到 92,100，比 180 秒的 94,004 小（T2 也见过），不能单靠它取峰值；本机 cgroup 的 `memory.current` 不计程序的文件页（T2 读 `memory.stat` 的 `file` 一直是 4,096 字节），不宜作判据。

**README 的一行**（T11，负责人对 Q2 的回答）：“运维”的“内存（M8/P7c）”写常驻（`VmRSS`）约 55 MB、其中约 35 MB 是程序文件页（`RssFile`），K16 以空闲 600 秒的 `RssAnon` 判、须低于 50 MB（README 476 行）。主控裁定不改：runner 的 52,804 KiB（54.07 MB）/ 37,708 KiB（38.61 MB）与本机的 59,132 / 35,604 KiB（60.55 / 36.46 MB）都在“约”的范围内，随环境变（`RssFile` 是启动就碰到的程序页加预热取到的嵌入网页资源约 14.6 MB）。

**M2 交接的其余五项**（spec R6；argon2 的内存峰值见上两表）——**runner**（同一次运行；`L/ci2-m2-raw.txt`；基准是作业里 `go test -run '^$' -bench . -benchmem -count 5` 的四个包，linux/amd64、4 个 CPU，`job-155466743876.log:884-957`）：

| 项 | 测法 | 数 |
|---|---|---|
| ① argon2 的 CPU | 10 次登录（5 个账户各 2 次、间隔 ≥ 2 秒）与 3 次改密码，墙钟与 nerve 的 cgroup 的 `usage_usec` 之差；`BenchmarkHashDefaultParams`（argon2id m = 19456 KiB、t = 2、p = 1） | 登录墙钟 23.4–48.3 毫秒（第一次 48.3，余下 23.4–33.7，中位 24.6）、CPU 21.8–49.5（中位 24.8）；改密码（一次验证加一次哈希）45.4、47.2、47.5 毫秒，CPU 47.5、48.5、49.1；基准 19.71–20.49 ms/op、19,926,044–19,926,227 B/op、33–34 allocs |
| ② 常见密码名单的内存 | `BenchmarkNewPasswordRules`（`identity/domain`） | 500.2–521.8 µs/op、548,888–548,890 B/op、2 allocs |
| ③ 失败闸门的并发 | 同一个访问令牌的 `getMe` 同时发 30、60、90、120 个，轮间 10 秒；429 的 `code` 与日志里的桶 | 30 → 0 个 429、60 → 0、90 → 1、120 → 34；`code` 都 `rate_limited`，桶都 `auth_failure`；60 个及以内没有 429（断言） |
| ④ 请求体结构检查 | 两个模块自己的外部测试包的基准，表取各自的 `gen.BodyShapes()` | `createIssue`（4 KiB 描述）26.39–26.70 µs、6,317–6,319 B、42 allocs；`updateIssue` 3.72–3.90 µs、920–921 B、25 allocs；`createIssueComment`（2 KiB）10.71–10.82 µs、2,970–2,971 B、14 allocs；`createWebhook` 6.03–6.06 µs、1,121 B、34 allocs |
| ⑤ 带令牌请求的代价 | 每类之前停 15 秒，90 次一次一个：匿名的 `getInstance`、访问令牌与 PAT 的 `getMe`；两条查询的 `EXPLAIN (ANALYZE, BUFFERS)` | p50 / p95：`getInstance` 0.61 / 0.74 毫秒，`getMe`（访问令牌）1.75 / 1.97，`getMe`（PAT）1.66 / 2.38；每类 90 个都 200、429 为 0；`GetSessionCredential` 两张表的主键扫描、shared hit 4、执行 0.064 毫秒，`GetAPITokenByHash` 走 `api_tokens_token_hash_key`、shared hit 4、执行 0.077 毫秒 |

**本机预览**（`t11-release-measure-3` 与 `t11-bench`，darwin/arm64 的基准只是参照）：

| 项 | 数 |
|---|---|
| ① argon2 的 CPU | 登录墙钟 19.3–26.0 毫秒（中位 22.2）、CPU 17.5–25.0（中位 20.9）；改密码 33.8、34.6、36.2 毫秒，CPU 33.6、34.3、35.1；`BenchmarkHashDefaultParams` 14.37 ms/op（14.21–14.61）、19,928,215 B/op、33 allocs |
| ② 常见密码名单的内存 | 297 µs/op、548,889 B/op、2 allocs（33,9xx 个字符串头的切片；278,161 字节的名单在只读段） |
| ③ 失败闸门的并发 | 30 → 0、60 → 0、90 → 11、120 → 41 个 429，都 `auth_failure` |
| ④ 请求体结构检查 | `createIssue` 10.8 µs、6,330 B；`updateIssue` 1.25 µs、922 B；`createIssueComment` 4.6 µs、2,976 B；`createWebhook` 2.06 µs、1,123 B |
| ⑤ 带令牌请求的代价 | `getInstance` 0.684 / 1.220 毫秒，`getMe`（访问令牌）1.325 / 1.569，`getMe`（PAT）1.207 / 1.717；两条查询执行 0.036、0.035 毫秒 |

**结论**（写进 M2 交接 §2 的处理结果）：① 生产参数下一次登录的 argon2 约 20–25 毫秒（runner，冷的第一次 48 毫秒），改密码约 46 毫秒，注册在 prod 关着、一次哈希与登录的一次验证同参数；不调参。argon2 的内存：四个并发之后常驻多约 76 MiB、180 秒内不回落——不在 K16 的判线内（只判空闲），产品不改，可选的做法在设计 `:334`（镜像设 `GOMEMLIMIT`、哈希之后 `debug.FreeOSMemory()`），交负责人以后定（§6、§7）。② 名单加载一次约 0.5 MiB 的堆（字符串头），不改。③ 同一出口 IP 后 60 个并发认证内没有 429，90 起开始有（M2 设计 3.10 的“先预留、后退回”如此），不改，边界进 v0 之后（spec §5）。④ 常见请求体的结构检查是微秒级、几 KB，不改。⑤ 每个带令牌的请求多一次走唯一索引的查询，执行不到 0.1 毫秒，`getMe` 比匿名的 `getInstance` 多约 1 毫秒，不改。

### 4.10 上 Linux runner

**负责人的回答**（spec §7）：2026-12-16 对 Q1 答 (B)——`RB` 加 `runtime (amd64)`（检查运行里、与 `check` 并行、自己构建）与 `runtime-release (amd64)`（上传那条路、`needs: build`、下载制品），各 40 分钟；接受两个条件：① compose 的三条与演练先跑、各步独立（一条红不挡别的）；② 空闲 600 秒的 `RssAnon` 过 50 × 10⁶ 字节即挡发布（`runtime-release` 红 → `build` 红 → `publish`、`rehearse` 不走）与每段收尾的 main 上的检查运行。同日对 re-124 重要 1 答“`paths` 只列发布专用的文件”；同日对 Q2 答“按堆内存判”。**内存的闸可能落在之后某个加表的段上**（加表的段改 `deploy/runtime-grants.sql`，在 `paths` 里），而不是引入回归的那一段——`runtime` 的实测红时，先按提交找引入的那一段（spec R11）。

**定稿的名单**（`tools/release-build-paths.mjs`，`WF` 核 `RB` 的 `paths` 恰是它；T5 今天的 16 项，T11 加 2，T12 加 15，共 33 项）：`.github/workflows/release-build.yml`、`release.yml`、`deploy/Dockerfile`、`compose.yaml`、`smoke.sh`、`tools/notices*`、`tools/notices-texts/**`、`tools/pack-release.py`、`NOTICE`、`LICENSE`、`Makefile`、`.node-version`、`package.json`、`server/go.mod`、`server/go.sum`、`pnpm-lock.yaml`；`e2e/fixtures/measure.ts`、`e2e/drills/k16-memory.spec.ts`；`deploy/release-inputs.sh`、`deploy/runtime-grants.sql`、`e2e/playwright.config.ts`、`e2e/playwright.release-*.config.ts`、`e2e/stories/release/k14-*.spec.ts`、`compose-*.spec.ts`、`e2e/drills/k15-*.spec.ts`、`deployment-checks.spec.ts`、`e2e/fixtures/compose.ts`、`compose-project.ts`、`drill.ts`、`drill-postgres.ts`、`readme.ts`、`assert/deployment.ts`、`assert/backup.ts`——不含共用夹具、`README.md`、`e2e/package.json` 与 F1。`t12-paths-probe-2`（只取 `rb-expected.py` 的 `glob_re`）：33 项各不相同、每项至少命中一个文件、发布专用的 21 个文件都命中、re-124 §4.3 的 17 个共用夹具与 `README.md`、F1、K13、巡检、`m8-pages`/`m5-slow` 配置都不命中。40 次合并的回测见 §6。

**作业**（`RB` 230 → 426 行，R16 不拆）：两个作业的共同几步是 `Release inputs`（`id: inputs`，`sh deploy/release-inputs.sh dist amd64 "$VERSION"`）→ `Chromium`（`playwright install --with-deps --only-shell chromium`）→ `Compose` → `Drill` → `Measurement` → `Benchmarks`（四个包）→ `Evidence`（`if: ${{ always() }}`，只 `cat` 两个原件目录的 JSON），第 2–6 步各 `if: ${{ !cancelled() && steps.inputs.outcome == 'success' }}`，步骤名带作业的后缀；三次 Playwright 的报告经 `PLAYWRIGHT_HTML_OUTPUT_DIR` 各写一处；只有 `runtime-release` 末了上传 `runtime-evidence`（检查运行不上传，(A′)）。`check`、`build`、`smoke` 不动。**`deploy/release-inputs.sh`**（87 行，POSIX、`dash -n` 过）：`sha256sum --strict -c SHA256SUMS` → 解包 → `docker load` 的输出恰一行 `Loaded image: nerve:<v>-<arch>` → `docker create --pull never --entrypoint /nerve` 拷出 `/nerve` 与包里的程序 `cmp` → 写六个变量进 `$GITHUB_ENV`（各印 sha256、Id 或来源；`NERVE_COMMIT` 取镜像的 revision 标签、核 40 位）。夹具在 `CI` 为真时不给 `NERVE_RELEASE_IMAGE`（`NERVE_RELEASE_PROGRAM`）即抛，本机照旧走默认（`--list` 照旧，`t12-ci-local`、`t12-ci-list`）。本机探针 `L/t12-inputs-probe.sh`（`t12-inputs-probe-3`，`dist` 的副本、每个情形之前 `docker rmi`）：好情形写恰六个变量；改一个字节、arm64 的镜像档改名、真标签的假镜像三个坏情形各红在那一步那一句。

**第一次在 Linux 上**（分支 CI 2 的 `runtime (amd64)`，1361 秒）：`release-inputs` 一步 1 秒，“sums: ok”两个包、“image: ok … Loaded image: nerve:0.0.0-check.9-amd64”、“program: ok … byte for byte”、六个“env: ok”（Docker 28 的 `docker load` 恰一行、GNU `sha256sum --strict`、dash 与 `docker create --pull never` 都照预期）；compose 的三条 3 passed（1.0 分；K14 (API) 0.8 秒、K14 (page) 3.0 秒、compose 的备份与恢复），日志里没有夹具在不走 Linux 一支时印的 `compose: key: mode 0644 …` 一类偏离——README 的 `chmod 600` 与 `sudo chown 65532:65532`、备份的 `sudo cp -p` 以 `sudo -n` 照原文在 Linux 上第一次执行、过；演练 3 passed（2.1 分；部署核对里停库 20.2 秒、River 的领导重新当选，K15 的另一把密钥 6.1 秒、备份与恢复 1.4 分）；实测 2 passed（15.3 分）；四个基准 60 秒；印原件一步 0 秒、五份原件都印出。这一次跑的是检查运行自己构建的发布物（`make dist` 与 `make image` 在同一个作业里，三处核对只是自洽）；以发布的制品跑在 P8 的 `runtime-release`（§7）。

### 4.11 各 Task 的 RED、GREEN 与变异

变异共 69 个（T3 10、T4 6、T5 8、T6 3、T7 8、T8 6、T9 9、T10 3、修复 A 1、T11 8、T12 7），都失败在 plan 的“性质与变异”表与 spec 写的那一步、那一句（例外照实写在表里），`restored=yes`；没有存活、没有死在前一步的。命令一侧的两个（`t11-mut-evidence`、`t12-mut-ci-default`）不给某个变量、没有文件可还原。以 `-2` 重跑、不另计的：T4 的六个（`no-map-spread` 改写之后）、T5 的七个（`no-shadow` 改名之后）、`t7-mut-fallback-2`、`-hex-2`（第一次的输出丢了 `restored=` 一行）、`t12-mut-inputs-2`、`-if-2`、`-sums-2`、`-tag-2`、`-bin-2`（印原件一步补一行、探针收紧之后）。改产品代码的变异只在本机、跑完还原，之后 `make build`。

| Task | RED | GREEN | 变异 → 失败处 |
|---|---|---|---|
| T3 | 无：先补样本（今天去掉五处任一处 `--self-check` 照过，`A/probes/rr/notices/`） | `t3-self`（60）、`t3-move-proof`、`t3-self-diff` | `hand-cover`、`std-cover`、`goos`、`texts`、`fallback` 与拆后的 `t3-mut2-*` → 各只点名自己的样本 |
| T4 | `t4-red-self`（恰 11 个新样本） | `t4-self-2`（72）、`t4-dist-2` | `root`、`placeholder`、`go-placeholder`、`shape`、`inputs` → 各自的样本；`registry-input` → `make dist` 的声明一步点名 `left-pad-x` |
| T5 | `t5-red-self`（恰 12 个） | `t5-workflows-self-2`（64）、`t5-workflows-2` | `move-proof` → 证明“NOT AN INTERLEAVING”；`g1`、`g2`、`g3` → 点名 G1、G2、G3；`rule` → G1 的三个样本；`paths-extra` → `README.md`；`paths-missing` → `deploy/smoke.sh`；`paths-twice` → “Makefile twice” |
| T6 | `t6-red-keywords`（新样本全红） | `t6-keywords`、`t6-licenses`、`t6-lock`、`t6-dist` | `license` → `package-license` 点名那一行；`url` → 命中与例外“不再匹配”；`css` → 命中谷歌字体 |
| T7 | `t7-config-red`（默认三格与九种不合）、`t7-domain-red`（十格与两层） | `t7-config`、`t7-domain`、`t7-handler`、`t7-k13-api-s3`、`t7-gen-check` | `move-proof` → “NOT A PURE MOVE”；`validate-segments` → 那一格；`log` → `TestStartupLogNamesEveryKey`；`yaml` → `TestConfigYAMLListsEveryKey` 与 D1（另经 `Load` 的三个测试红在同一件事）；`fallback`、`hex` → `unknown` 一格（与同一性质的别的格）；`handler` → 只 `handler_test.go:78` 的逐字比（`t7-mut-handler-boot` exit 0 表明 bootstrap 不读它）；`wire` → K13 (API) 的 `expectSourceOfTheRunningCommit`（S3 也红） |
| 修复 A | `fixa-apitest-red`（恰三个） | `fixa-apitest`、`fixa-shard0` | `json` → 同样三处 |
| T8 | `t8-unit-red`（恰两格）、`t8-k13-page-red`（找不到“Source code”） | `t8-unit`、`t8-i18n`、`t8-k13-page`、`t8-pages-3-chromium`、`-webkit`、`t8-parity` | `open` → 单测两格与 K13 (page) 的地址一句；`noopener` → 单测两格与 `window.opener` 一句；`key`（zh-CN）→ `check:sync`（spec 原写 `i18n-keys`，已改）；`key-en` → `i18n-keys`；`page-import` → `tools/parity.mjs`；`config` → 单测第三格 |
| T9 | `t9-red-self`（恰 16 个）、`t9-propel-red`（目录不在） | `t9-propel`、`t9-propel-self`、`t9-census`、`t9-knip-first`、`t9-lint-web` | `byte` → ②点名 `menu.tsx`；`extra` → ③；`hand` → ③的 sha256；`version` → ①两条；`unmapped` → ⑤点名 `variables.css`；`license` → ①点名 `LICENSE`；`self` → ②的两个样本；`knip-ignore` → knip 1613 个；`wire` → `make lint-web` |
| T10 | 无：测已有的行为，以变异证每一句 | `t10-routes`、`t10-tour`、`t10-pages-3-chromium`、`-webkit` | `table` → 覆盖点名 `/api-docs`；`emoji` → ② 表情选择器一站的 CSP 违规（`connect-src cdn.jsdelivr.net`）；`assert` → 自检一 |
| T11 | `t11-release-measure`（构建目录的取法，已修）；`-2` 作废（重复取） | `t11-release-measure-3`（2 passed）、`t11-bench` | `sidecar` → 第一读“lacks RssFile”；`assets` → 构建目录的核对点名 543 个；`gc-zero` → “`A` 不小于预热的时长”；`gctrace` → GC 一句（0 行）；`limit` → 判线一句；`evidence` → 夹具开头；`gate`（突发 `"1"`）→ “no 429 among 30 concurrent”；`batch`（90 → 150）→ “every answer 200”点名第 101 个 |
| T12 | `t12-red-self`（恰十个）、`t12-inputs-red`（脚本不在） | `t12-workflows-2`、`t12-workflows-self-2`（74）、`t12-inputs-probe-3`、`t12-paths-probe-2`；分支 CI 2 的 `runtime` | `move-proof` → “NOT AN INTERLEAVING”；`inputs` → “no step whose run starts with sh deploy/release-inputs.sh”；`if` → “Drill (runtime) must run if …”；`ci-default` → 三条红在夹具那一句（另 `t12-ci-drill`、`t12-ci-measure` 同）；`sums`、`tag`、`bin` → 探针各只那一个情形 |

另记（spec §2.15，re-124 §6）：**`t9-knip-first` 跑时**工作区里没有未提交的 `tools/` 文件（`t9-tools-clean`：`git status --porcelain -- tools` 与整个 `git status --porcelain` 都空，knip 读到的文件系统即那个提交）。**`t11-mut-gate` 下各轮的 429 数**（override 加 `NERVE_RATELIMIT__AUTH_FAILURE__BURST: "1"`，原件 `L/t11-mut-gate-evidence/`）：30 → 28、60 → 57、90 → 87、120 → 116，都是 `auth_failure`，失败处点名 30 那一轮（`{"200":2,"429":28}`）。**分支 CI 2** 没有作业撞期限，印原件一步照常跑过（0 秒，五份原件都在日志里）。T1、T2、T13 不另加性质一级的守卫：T1 以 `B` 的原件重核，T2 只出台账，T13 是文档。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（主控，T2 之后） | `a6de2936` | `sh L/gates.sh cp0` 九张收据都 exit 0：`cp0-gen-check` 8.1 秒、`cp0-lint-go` 8.2、`-shard0` 424.7、`-shard1` 488.5、`-shard2` 538.1、`cp0-lint-web` 3.9、`cp0-knip` 3.4、`cp0-test-web` 116.4、`cp0-build-e2e` 294.6（默认整套 640 passed，4.8 分）；bootstrap 291.553 / 481.940 / 531.626 秒；`bash L/cp1-quick.sh cp0q` 只作底（5 项 0，其余等名单，`L/cp0q-summary.txt`；`PR:168–169`） | — |
| 分支 CI 1（主控，T6 之后） | `6b64297c` | — | 推送之前 `rb-expected 6ec0a833 → 6b64297c` 答 yes（分支第一次推送，7 个文件命中 `tools/notices*`）。CI 50237307223：attempt 1 七个作业 success，制品数 0；bootstrap 381.802 / 689.200 / 551.274 秒；e2e 327 + 318 passed（= 640 + `s3-fixture` 的依赖 5）。检查运行 50237307066：两个 `check` success、`build` 与 `smoke` 跳过、**制品数 0**（`PR:336`） |
| mid（主控，T10 之后） | `152dd7ba`（第一次）、`57af9c01`（`mid2-`） | 之前再核 TUN：198.18 的路由 9 条（开着），照负责人 2026-12-18 不再问，`L/final.sh` 加 `NERVE_SKIP_FIREFOX=1`。`NERVE_SKIP_FIREFOX=1 sh L/final.sh mid` @ `152dd7ba`：`mid-gen-check` 6.4、`mid-lint-go` 5.4 都 0，**`mid-test-shard0` exit 2**（433.6 秒：`platform/httpserver/apitest` 的三个测试“missing property 'source_url'”），门禁在第一处红即停。根因与修复 A 见 §3、§4.6。`mid2` @ `57af9c01` 全 0：`mid2-gen-check` 6.9、`mid2-lint-go` 2.1、`-shard0` 418.3、`-shard1` 489.4、`-shard2` 543.9、`mid2-lint-web` 5.8、`mid2-knip` 2.7、`mid2-test-web` 119.8、`mid2-build-e2e` 304.5（645 passed，5.0 分），bootstrap 282.261 / 483.075 / 537.264；`m8-pages` 的 Chromium 37.8（20 passed）、WebKit 58.5（20 passed，`--workers=2`；Firefox 延后）；`extra-release.sh`：`mid2-dist` 10.2、`mid2-image-arm64` 2.7、`mid2-release-compose` 45.1（3 passed）、`mid2-compose-left` 0.3、`mid2-release-drill` 124.2（3 passed），实测一步在 T11 之前自己跳过；快核 `mid2q` 12 项 0、11 项等 T11–T13 的名单（`PR:401–416`） | — |
| 分支 CI 2（主控，T12 之后） | `0788c068` | — | 推送之前 `rb-expected 6b64297c → 0788c068` 答 yes（1687 个文件、10 个命中：`RB`、`Makefile`、`NOTICE`、`deploy/release-inputs.sh` 与实测、compose、演练的夹具与故事）。CI 50390455593：attempt 1 七个作业 success、制品数 0；bootstrap 325.011 / 590.705 / 564.500 秒；e2e 327 + 323 passed（= 645 + 5）。检查运行 50390455521：`check (amd64)`、`check (arm64)` 与 **`runtime (amd64)`** success，`build`、`runtime-release`、`smoke` 跳过，**制品数 0**（`PR:506–512`） |
| 检查点 1（主控，T13 的 Step 4） | 〔主控回填〕 | 〔主控回填〕（`sh L/final.sh cp1`、`bash L/cp1-quick.sh cp1` 二十三张；本机 Firefox 一格照负责人的决定） | — |
| 分支 CI 3（主控，T13 的 Step 5） | 〔主控回填〕 | — | 〔主控回填〕 |

各次 CI 的作业（秒）与 bootstrap（秒）。每格末尾是该作业的映像（`ubuntu-24.04` 的版本号）；前两行是 P7b 的最终分支 CI（`e553db3d`）与合入后的 main CI（`6ec0a833`，本段的基线，attempt 2），数取 T1 的 `t1-p7b-numbers-2`，也是 `L/p7c-margin.py` 四个样本里的两个；本段的两行由 `t13-ci-measured` 从 `L/ci-ci1`、`L/ci-ci2` 读。

| 运行 | server (0) / bootstrap | server (1) / bootstrap | server (2) / bootstrap | web (1) | web (2) | e2e (1) | e2e (2) |
|---|---|---|---|---|---|---|---|
| 49141813261（P7b 的最终分支 CI，`e553db3d`） | 907 / 381.260，20261129.29.1 | 871 / 800.598，20261129.29.1 | 641 / 585.407，20261129.29.1 | 644，20261129.29.1 | 427，20261129.29.1 | 906，20261129.29.1 | 1251，20261129.29.1 |
| 49145891919 attempt 2（P7b 合入后的 main，`6ec0a833`，本段的基线） | 670 / 315.432，20261129.29.1 | 692 / 636.663，20261129.29.1 | 730 / 667.842，20261129.29.1 | 426，20261129.29.1 | 618，20261129.29.1 | 898，20261129.29.1 | 994，20261129.29.1 |
| 50237307223（分支 CI 1，T6 之后，`6b64297c`） | 907 / 381.802，20261129.29.1 | 748 / 689.200，20261129.29.1 | 607 / 551.274，20261129.29.1 | 448，20261129.29.1 | 533，20261129.29.1 | 1101，20261129.29.1 | 1168，20261129.29.1 |
| 50390455593（分支 CI 2，T12 之后，`0788c068`） | 683 / 325.011，20261129.29.1 | 641 / 590.705，20261129.29.1 | 616 / 564.500，20261129.29.1 | 470，20261129.29.1 | 647，20261129.29.1 | 1016，20261129.29.1 | 1078，20261129.29.1 |
| 分支 CI 3 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 |

- **两次分支 CI 的核**：七个作业都是 20261129.29.1、attempt 1 都绿、制品数 0；分支 CI 1 的 server (0) 的 Lint 108 秒、Test 714 秒，与 P7b 最终分支 CI 的 907 秒同一个量级（慢的 runner），本段在第 0 路只加毫秒级的格；分支 CI 2 的 web (1) 的 Lint 68 秒里有 `propel-source` 两行（读包里 5639 个文件与 `TPP` 1619 个）与关键词扫 `third_party/`；e2e 两片合计 645 → 650 是 T8、T10 加的 K13 (page) 与巡检（Chromium）。
- **占期限**：分支 CI 1 的最高是 server (0) 907 秒（60.5%）、e2e (2) 1168（55.6%）、bootstrap (1) 689.200（57.4%）；分支 CI 2 的最高是 bootstrap (1) 590.705（49.2%）、e2e (2) 1078（51.3%）、server (0) 683（45.5%）、web (2) 647（43.1%）——都在八成之下（§6）。

**检查运行**（`RB` 的运行；`check` 的期限 30 分钟，`runtime` 40 分钟）：

| 推送 | `rb-expected` | 运行 | 作业：runner / 映像，秒（分步） | 制品数 |
|---|---|---|---|---|
| 分支 CI 1，`6b64297c`（分支第一次推送） | yes（`tools/notices*`） | 50237307066，success | `check (amd64)`：`ubuntu-24.04` / 20261129.29.1，160 秒（Packages 102 / Image 6 / Smoke 18，8.9%）；`check (arm64)`：`ubuntu-24.04-arm` / 20261213.212.1，132 秒（86 / 4 / 14，7.3%）；`build`、`smoke` 跳过 | 0 |
| 分支 CI 2，`0788c068` | yes（10 个命中） | 50390455521，success | `check (amd64)` 187 秒（131 / 8 / 14，10.4%）；`check (arm64)` 142 秒（85 / 5 / 15，7.9%）；**`runtime (amd64)`**：`ubuntu-24.04` / 20261129.29.1，**1361 秒（56.7%）**——准备 32（检出 6、Go 9、缓存 6、安装 7 等）、Packages（`make dist`）130、Image 5、Release inputs 1、Chromium 19、Compose 63、Drill 130、Measurement 917、Benchmarks 60、Evidence 0；`build`、`runtime-release`、`smoke` 跳过 | 0 |
| 分支 CI 3 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 |

- 冒烟两种架构都走主机一路、`smoke: all: ok package, postgres, program (host), image`、cleanup 0 / 0，版本 `0.0.0-check.8`（CI 1）、`0.0.0-check.9`（CI 2）；`notices` 两行与 T4 的相同。
- **P7b 的硬条件**（负责人 2026-12-13）：分支 CI 2 的 `runtime` 已在 Linux runner 上跑了 compose 的三条与演练，用的是检查运行同一个作业里构建的发布物（`make dist`、`make image` 与 `release-inputs.sh` 的三处核对只是自洽）；**以发布的制品跑仍在 P8 的 `runtime-release`**（下载的制品就是要发布的那一份，§7）。
- **哪次推送起检查运行**：`paths` 的 33 项照 `rb-expected.py` 判；本段改 `tools/notices*`、`Makefile`、`NOTICE`、`RB` 与发布专用的夹具，T3、T4、T9、T11、T12 之后的推送都会起（`t2-rb-paths`）；T13 只改文档，分支 CI 3 的推送照 `rb-expected.py` 记（〔主控回填〕）。合并的推送差含 `RB`、`Makefile`、`NOTICE`、`tools/notices*`，main 上起检查运行（含 `runtime`）。
- **本机 Firefox**：K13 (page) 与巡检的三条页面测试在本机只跑了 Chromium 与 WebKit；Firefox 由负责人 2026-12-18 延后（代理的 TUN 开着：9 条 198.18 路由），**未验证、待定，不是通过**；终检之前主控再问负责人（关 TUN 补跑，或记“未验证（环境）”）。CI 的 e2e 只有 Chromium，不受影响。

## 6. 余量

- **server**：`PF/config` 与 `IN` 的新格都在第 0 路、毫秒级，按 3 秒；bootstrap 不加（不加 bootstrap 的测试）；三个基准不在 `go test` 里跑。
- **web**：关键词多扫 `TPP` 的 1619 个文件与两条规则、`PS`（`--self-check` 0.3 秒，读包与 `TPP` 0.45–0.8 秒）、`WF` 的新样本、帮助菜单的单测、e2e 新文件的类型与 lint；本机 `t12-lint-web-2` 4.4 秒、`t8-test-web` 109.4 秒对 T2 的 5.50 / 108.42 秒几乎不变，按 5 秒（不改）。
- **e2e**：K13 (page) 约 1 秒、巡检本机 17.1 秒（整条命令 36.78 秒，含 CI 本来就付的全局准备与 S3 夹具）；按每片 38 秒（全落一片，偏大），T10 重估。
- **余量**（`L/p7c-margin.py`，样本是 P7b 的四次绿的 CI——`B/ci-ci1`、`ci-ci2`、`ci-cifin`、`ci-main2`，都在映像 20261129.29.1；两种估法取较大的；八成为停线；本段两次分支 CI 的实测由 `L/t13-ci-measured.py` 读）：

| 何时 | 增量（server 三路 / web / e2e 两片，秒；`--runtime`） | 最高 | 收据 |
|---|---|---|---|
| T2 的底 | 0,0,0 / 0 / 0,0 | 第 1 路 bootstrap 809–828（67.4%–69.0%）；e2e (1) 1295（61.7%）、(2) 1251（59.6%）；server 作业至多 907（60.5%）；web (1) 724（48.3%） | `t2-margin-dry`（与 `draft2-margin-dry` 逐字节相同） |
| 起草的估计 | 3,0,0 / 5 / 100,100；1500–1740 | e2e (1) 1425（67.9%）、(2) 1381（65.8%）；server (0) 911（60.7%）；`runtime` 72.5% | `draft-margin-est` |
| T10 的重估 | 3,0,0 / 5 / 38,38；1740 | 第 1 路 bootstrap 828（69.0%，底）；e2e (1) 1344（64.0%）、(2) 1300（61.9%）；server (0) 911（60.7%）；web (1) 733（48.8%）、(2) 692（46.1%）；`runtime` 72.5% | `t10-margin-est` |
| T12 之后 | 同 T10；1677（本机的分段估） | 同 T10；`runtime` 1677（69.9%） | `t12-margin` |
| T13（本 Task） | 同 T10；1361（分支 CI 2 的实测） | 同 T10；`runtime` 1361（56.7%） | `t13-margin` |
| 分支 CI 1 的实测（50237307223） | （实测） | server (0) 907（60.5%）；第 1 路 bootstrap 689.200（57.4%）；e2e (2) 1168（55.6%）、(1) 1101（52.4%）；web 至多 533（35.5%）；`check` 至多 160（8.9%） | `t13-ci-measured`（`L/ci-ci1/summary.txt`） |
| 分支 CI 2 的实测（50390455593） | （实测） | e2e (2) 1078（51.3%）、(1) 1016（48.4%）；第 1 路 bootstrap 590.705（49.2%）；server (0) 683（45.5%）；web (2) 647（43.1%）；`runtime` 1361（56.7%）；`check` 至多 187（10.4%） | `t13-ci-measured`（`L/ci-ci2/summary.txt`、`L/ci-ci2rb/summary.txt`） |
| 分支 CI 3 的实测 | （实测） | 〔主控回填〕 | 〔主控回填〕 |

都在八成之下。估计的最高是第 1 路 bootstrap 的底 69.0%（P7b 样本里最快的 636.663 秒乘 1.3，本段不加）；实测最高是分支 CI 1 的 server (0) 907 秒（60.5%，与 P7b 最终分支 CI 的同一个数）与 e2e (2) 1168 秒（55.6%）。`runtime` 实测 1361 秒，比 T12 的估计（1677）少 316 秒：Chromium 只用 19 秒（apt 慢时这一步可到十几分钟，T12 的风险这次没现）、compose 的三条 63 与演练 130 秒、实测 917 秒（其中定长的等待——600 秒的空闲、180 秒的回落、⑤ 每类之前的 15 秒——约 14 分钟）；离八成（1920 秒）还有 559 秒。本段不动 `ci.yml` 的预算、期限与作业结构（spec §2.13）。

- **`RB` 的 `paths` 的回测**（`t13-paths-history`，`L/draft3-paths-history.py 40` 读定稿的 `tools/release-build-paths.mjs`，33 项与 FINAL 同一个集合）：`6ec0a833` 往前 40 次 first-parent 合并里，今天的 16 项起 7 次，**定稿的 33 项起 16 次**（多出的 9 次只因 `deploy/runtime-grants.sql`：M7 的 P1b、P2a、P3b、P3c、P3d 与 M8 的 P2b、P2c、P2d、P3a——都是加表的段），re-124 的 N 16 次，定稿加 `README.md` 19 次——与起草的 `draft3-paths-history` 相同。所以约 25 分钟的检查运行在约四成的合并上起，内存的闸可能落在一个加表的段上（§4.10）。
- **内存的余量与 argon2 的峰值**（K16，只判空闲）：runner 的 600 秒 `RssAnon` 15,458,304 字节，是线（50 × 10⁶）的 30.9%；本机预览 24,092,672 字节（48.2%）。另记 argon2 的结果：四个账户同时登录之后常驻多约 76 MiB（本机 `VmRSS` 136,044 KiB、多 76,912 KiB；runner 130,696 KiB、多 77,892 KiB；约 4 × 19 MiB 的 argon2 内存），180 秒内不回落——不在 K16 的判线内（只判空闲 600 秒），产品不改；若负责人在意峰值之后的常驻，可选的做法在设计 `:334`（镜像设 `GOMEMLIMIT`、哈希之后 `debug.FreeOSMemory()`），交负责人以后定（阶段报告里告诉负责人）。

## 7. 交给 P8 与收尾

- **给 P8**（spec §5）：
  - **硬条件**（负责人 2026-12-13）：compose 的三条与演练各在 Linux runner 上以发布物跑过至少一次。本段的检查运行（分支 CI 2 的 `runtime`）已以分支上构建出的发布物跑过、都过（同一条路、同一个脚本，§4.10）；P8 在发布候选上再核一次：候选提交的检查运行（推送差含 `paths` 时自动起），与预演里的 `runtime-release`（下载的制品就是要发布的那一份）。`runtime-release` 一次也没有跑过：`download-artifact` 解到 `dist/` 之后接 `release-inputs.sh`、末了上传 `runtime-evidence`（两份原件目录与三份报告）都等那一次。
  - **K16 是硬闸**（负责人 2026-12-16 接受）：`runtime-release` 的实测超线即 `build` 红、`publish` 与 `rehearse` 都不走，直到负责人照 Q2 的余下一问定；P8 的发布清单写“超线时停、问负责人”。发布的全路在 `publish` 之前多一个 `runtime-release`（分支 CI 2 的 `runtime` 是 1361 秒，约 23 分钟）。
  - **实测的数**在发布候选上照实回填 M2 交接与发布记录（本段的是分支 CI 2 的，§4.9）。
  - **演练失败时没有库的快照**（`SR7b` §7 的 O4）：上传路上传演练的原件，库的快照要夹具在失败时 `pg_dump`，P8 定。
  - **手动触发**：`RB` 已在 main 上，分支上手动触发只受“不 `gh workflow run`”的规矩所限，P8 要多一次 runner 上的运行时请负责人放行（re-123 I2）。
  - **`paths` 的维护**：只列发布专用的文件；之后新加发布专用的夹具或测试文件，照 spec §2.5 同一个提交加进 `RB` 的 `paths` 与 `tools/release-build-paths.mjs`；内存的闸可能落在之后某个加表的段上，红时先找引入的那一段；发布前 `runtime-release` 照跑全部。
  - **发布前清单**：`TP` 已没有 `until`（K13 在 `pairs`、K16 命令行类）；`test:release-measure` 进 M5-M8-05 的清单；本机 Firefox 的页面故事（K13 (page)、巡检）本段延后，P8 的“全部页面配置本机一次跑完”要含它们，或照负责人的决定记“未验证（环境）”。
- **只记、不改**（教训与观察）：
  - **契约加必有字段**（修复 A 的教训，主控）：回归普查除了类型的字面量与构造的调用，还要 `git grep` 字段名找手写的原样 JSON 串（`apitest_test.go` 的 `instanceJSON` 就是 T7 与预检、复核都漏掉的那一类），并且跑全部三路 Go 测试而不只是所动的包——mid 的第 0 路抓到了它。
  - **`tools/propel-source.mjs` 295 / 300 行**：以后再加判法要先拆读的部分（照 `notices-read.mjs` 的拆法）。
  - **`filter.store.test.ts` 的冷启动**（T7）：`core/store/issue/profile/filter.store.test.ts` 第一格冷导入整棵 `root.store`，贴着 Vitest 5 秒的默认期限，T7 的整套 `make test-web` 撞过一次、之后没再撞；再撞即修根因（把冷导入挪进 `beforeAll` 并给明确的期限），不重跑了事。
  - **实测的夹具不进 `parity-read.mjs` 的 `READ`**（T11）：`measureFixture` 由故事自己 `extend`，与 `composeTest`、`drillTest` 的写法不同；要统一是 `parity-read.mjs` 一行加两处的改动，主控定不改。
  - **`runtime` 的 Chromium 一步**：依赖 apt，M7 时 Playwright 的系统库一步慢过 738–762 秒；那样 `runtime` 会贴近 40 分钟，照 `ci.yml` 同一步的说法按环境原因重跑一次。
  - **检查运行的日志公开可读**：印着实测与演练的原件——程序的路径与校验和、版本、容器名、测试数据的 id 与测得的数，`EXPLAIN` 的字面量里有一次性安装的 PAT 的 SHA-256 与会话 id，没有口令与令牌（re-123 o1）。
- **给收尾**：`D` 附录 A 的 v0 之后各行照旧；`SR7b` §7“给收尾”的几条不变（`config.yaml:93` 的注释、compose 的两句注释、M4-03 的升级、D4 不核绝对地址）；`e2e/stories/release/k13-instance-build.spec.ts` 的文件头仍写“The help menu's page version is P7c's T8 (tools/parity.json's K13 entry)”，不算错，改到那个文件时顺手改成现在式。
- **v0 之后**：失败闸门在同一个出口 IP 后的并发边界（实测：60 个以内没有 429、90 起有，设计如此，改要产品决定）；`C.UTF-8` 下按名字的两处列表次序（R13）；propel 包里没有的构建脚本；GitLab 子组的源码地址回落到组的页面（R2）；argon2 峰值之后的常驻（`GOMEMLIMIT`、`FreeOSMemory`，负责人定）。
- **告知负责人**（spec §7；随本段的报告以大白话写）：运行的 Nerve 在帮助菜单多一项“源代码”，打开它运行的那个提交的源码，改了代码再部署的人把配置 `instance.source_url` 指向自己的源码，提交不明时回落到仓库首页；仓库多一个目录 `third_party/makeplane-propel-0.3.0/`（1619 个文件、约 2.2 MB：还原 1375、补写 1、原样 240），以后升级 propel 检查会红、直到照着重做；12 个 `package.json` 的许可证字段改为 `AGPL-3.0-only`，AGPL 第 5(a)、5(d)、13 条照您 12-03 的选定写进前端改动清单与 README；网页源码里新出现任何外部地址都要登记理由，默认测试里多一组全应用巡检（51 站，本机约 17 秒；分支 CI 2 的 e2e 两片 1016、1078 秒，余量见 §6）；示例 compose（`C.UTF-8`）上工作区切换器与项目列表里自己没参加的项目按字符编码排（大写在小写前），只记、写进发布说明；**内存**：GitHub 的 amd64 runner 上空闲 600 秒的堆内存（`RssAnon`）约 15 MB（14.7 MiB），远在 50 MB 线下，总占用约 54 MB、其中约 39 MB 是程序文件页，README 的“约 55 MB、其中约 35 MB”照留；**四个人同时登录之后常驻多约 76 MiB、三分钟内不回落**（argon2 的内存，Go 还给系统很慢）——不在判线内，产品不改，要不要设 `GOMEMLIMIT` 或在哈希之后 `FreeOSMemory` 由您以后定；检查运行的日志里印着实测与演练的原件，公开可读，没有口令与令牌；改到发布专用文件的推送多一个约 23 分钟的检查运行（按最近 40 次合并约 16 次，多出的都是加表的段，内存的闸因此可能挡在加表的段上，主控会先找引入的那一段）；发布的全路在 `publish` 之前多约 23 分钟；本机 Firefox 的两组页面故事照您 12-18 的决定还没跑，终检之前再问您；`release.yml` 一次也没有运行，没有任何对外的发布动作。
- **有条件才要负责人**（spec §7）：没有撞上——runner 的 600 秒 `RssAnon` 在线下（Q2 的余下一问不用问）；分支 CI 2 上 compose 的三条与演练在 Linux 上都过、没有 README 或 compose 的毛病；没有作业或 bootstrap 过八成，`runtime` 56.7%；没有拉镜像被限流；构建产物的普查没有页面会发出的第三方请求；`C.UTF-8` 的次序不改。本机代理的 TUN 关不掉一条已问过负责人（2026-12-18：先不测，最后再说）。

## 8. 文档

- **T1**：`SR7b`（289 → 302 行）的状态行、§9 的引言与新的 §9.4（合并、main CI 的两次 attempt 与 W11 (page) 的根因与处理、main 上的检查运行、W11 的测试修复与它之后的 main CI、归档）；P7b spec（344 行不变）的状态行、§4 的 A1–A13 勾上并带出处（条文一字不改；A13 带 main CI attempt 1 与制品数的说明）；P7b plan（205 行不变）的抬头；设计 `:527`（行内改，773 行不变，`t1-design-lines`）；本记录的骨架——这些在 T1 的提交 `a6de29364432558f638adb8f13e6a9cbd77cdb8c`。数都由 `t1-p7b-numbers-2` 从 `B` 与 W11 修复的原件重算（`ci-main`、`ci-main2`、`ci-mainrb`、`ci-cifin` 与 `L/ci-w11` 的 `summary.txt`、`jobs.json` 与作业日志，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读，attempt 2 的作业逐个与 attempt 1 比；`B/main-w11/`；`B/progress.md:577–584` 与 W11 修复台账的末四条；两份清单；两次合并的 git 事实与 `rb-expected.py`），制品数与同一提交上的运行 `t1-artifacts`，分支 `t1-branches`，档案 `t1-p7b-verify`（4590 个文件、4923 个成员）与 `t1-w11-verify`（1483、2353），勾之前的收据 `t1-p7b-receipts`（787 张），本地镜像 `t1-images`。检查：`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- **T2–T12 随各自的提交**：README——T7 的配置参考 `instance` 一行与“运维”的“源码地址”（`2cc29385`，471 → 473），T9 的“版权”一段（`a8278687`，475），T11 的“运维”的“内存”一条（`142abe3f`，476）；`NOTICE` 两节各一段（T9）；`docs/release-notes/v0.1.0.md`——T9 的“许可证与第三方”一条（77）、T10 的“已知限制”的排序一条照实改写（77）；`docs/v0/frontend-changes.md`——T8 的 §3.2 帮助菜单一行（426）、T9 的第一节“第三方依赖”一行与 1.7“AGPL 的三项义务”（435）；`TPP/README.md`（T9，出处）；代码里的说明——`knip.jsonc`（T3、T5、T9、T12 的注释与 `ignore`）、`Makefile`（T9 的 `lint-web` 注释与说明）、`server/configs/config.yaml` 的 `instance` 一节（T7）；spec、plan 与设计的 Q2 回写（`c46bd517`，主控）。
- **T13**（本记录所在的提交，9 个文件，恰是 plan 列的约 9 个——含“可能”的差异清单与 spec、plan 的状态行）：
  - 本记录 §1–§8（98 行的骨架 → 本记录）；
  - 设计（行内改，773 行不变，`t13-design-lines`）：§8.5 `:333`（测法照实：compose、旁车、KiB 与判线的单位、分支 CI 2 的数）、§8.6 `:339`（提交只认 40 位小写十六进制、载入时的校验）、`:342`（`TPP` 共 1619 个文件）、`:343`（三层的核验的数）、§8.7 `:350`（两个作业与分支 CI 2 的数）、§12 `:461`（链本记录）、§14 `:528`（本段的状态，链本记录）；
  - spec（301 行不变）：状态行、§2.2、§2.7（两处）、§2.8、§2.9；plan（223 行不变）：抬头、“性质与变异”表的 `t8-mut-key`、T11 的 Files、“超限时的拆法”（§3 的 T13）；
  - 交接（四份，五行，“处理结果（M8/P7c）”）：`handoffs/M2-closeout.md` §2（M2-2：六项的数字、测法与结论，runner 与本机分开；关闭条件做完，发布候选上的数由 P8 补）；`handoffs/M1-P5-brand.md` 的 propel 一节（B5-1：`TPP` 与 `PS`，关闭条件的第一条做完；分享图仍开，B5-3 进 v0 之后）；`handoffs/M1-closeout.md` 的 `license` 字段（M1-3：关闭）与 AGPL 一节（M1-5：三条逐项与负责人的解读、源码入口、jsDelivr 的两类与巡检，关闭）；`handoffs/M4-closeout.md` M8-06（M4-06*：CSP 与第三方请求的全应用核验、许可证做完，余项照附录 A 进 v0 之后）；
  - `docs/v0/plane-diff.md`（752 → 753）：“四、行为差异”的表加“运行提交的源码（M8/P7c）”一行（spec §6）；
  - 检查：`t13-margin`、`t13-ci-measured`、`t13-paths-history`、`t13-design-lines`、`t13-parity`、`t13-plane-diff`、`t13-doc-links`、`t13-tables`、`t13-lint-web`、`t13-deploy-docs`（`PR:513` 起）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与复核、终检与最终分支 CI 在本段写；合并、main CI、main 上的检查运行（完成标记，spec §2.13）与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P7c 一行。）
