# M8 / P3a：接口调用日志（阶段记录）

> 状态：已完成（2026-12-08）。合并 `18466e08`（`--no-ff`），main CI 48055433532 attempt 1 全绿；10 个 Task，照 plan，不拆。T1–T9 做完（§1）：T1 做完 P2d 的回填（限定复审的次要 1、2 与观察 1、3、4，P2d 阶段记录的状态行、`:8`、§5 的两行与 §9 的第 3–7 条，P2d spec 的 §4 与 plan 的抬头，设计 §14 的 P2d 一行，webhook 模块两处说明里锁后读钟在多进程下的前提——只改注释）、关键词的 phase 改为 `M8/P3` 与本记录的骨架；T2 只出台账；T3 先拆 `permission_matrix_test.go`；T4–T8 表、领域与存储、写入器、平台的挂点、`GET /me/api-calls` 与配置、接线与停机；T9 K10 的组合测试与一条 e2e 的 API 故事。检查点 0 与 T8 之后的本机三路全合（§5）。T10 的 Step 1–3 做完：增长估计（两跑，每个动作的行数、每行字节、三档与上界，§4.7）、写入基准之后与基线交替两对（未过线，§4.7）、README 的调用日志一条与停机一条（最坏 41 秒）、差异清单、设计 `:213`、`:313`、`:521`、两份交接的处理结果与本记录 §1–§8。分支 CI 1（T9 之后，48036279237）、检查点 1 与分支 CI 2（T10 的 Step 4–5，48041990185）都全绿或全合，修复轮回填在 §5、§6。整分支审查可合并（0/0/5/4），修复轮照主控的 Ruling F1–F7 做完（§9 第 1–2 条）；限定复审可合并（严重 0、重要 0、次要 4、观察 2），本分支不再加提交；终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `e36306cd` 全合，最终分支 CI 48050231347 attempt 1 全绿（§9 第 3、4 条）。§9 的第 3–7 条、§5 的两行与限定复审交来的文档几处（次要 4 除 README 的一处、观察 1）由 P3b 的 T1 回填（2026-12-09）；次要 1–3 与 README `:207` 交 P3b 的 T2（P3b spec §2.2）。默认套件 608 → 609 条（K10 (API) 一条）；此时 bootstrap 包 868 个顶层测试。
>
> - **文档**：[P3a spec](../specs/P3a-api-call-log.md)、[P3a plan](../plans/P3a-api-call-log.md)，预检 [re-109](../../../reviews/re-109-M8P3a预检.md)（修正后可执行，严重 0、重要 5、次要 11、观察 12，逐条见 re-109 §6）与复核 [re-110](../../../reviews/re-110-M8P3a预检复核.md)（可执行，严重 0、重要 0、次要 7、观察 8，逐条见 re-110 §6）；负责人 2026-12-08 答 re-109 的 Q1：调用日志照记网页自己的写（`D` §15 H）。
> - **基线与分支**：基线 main `26db5650`（P2d 的合并，`26db5650ca12e11b4f079a63c567d79f7240b7b8`，父 `40e67537`、`f56248b9`，树与分支头 `f56248b9` 相同；main CI 47932396784 attempt 1 全绿），分支 `codex/m8-p3a`；设计的修订、spec 与 plan 的提交 `4b26d85c`（起草）、`2b31acdb`（re-109 的修正与负责人的决定）、`f090a99b`（re-110 的修正）。
> - **台账**：`.superpowers/sdd/M8-P3a-api-call-log/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T9 只写台账；T10 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0 与 T8 之后的本机三路在内），分支 CI 1、检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查与修复轮写 §9 第 1–2 条（修复轮另回填了 §1、§2 的 T10 提交与 §5、§6 的分支 CI 1、检查点 1、分支 CI 2）；限定复审之后本分支不再提交（主控的 Ruling，PR:279），§9 第 3–7 条（限定复审、终检与最终分支 CI、合并、main CI、归档）、状态行、§5 的最终分支 CI 与 main 两行、§6 与 §7 第 10 条留下的两处待回填与限定复审交来的几处由 P3b 的 T1 回填（2026-12-09；同 P2d 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRd` = P2d 阶段记录（[P2d-webhook-scheduling-review.md](P2d-webhook-scheduling-review.md)），`A` = P2d 的归档台账。

## 1. 方法与范围

照 `D:454` 与 spec §1：把 K10（`D:41`）的服务端做全——会话与 PAT 的每个通过认证的写请求一行（网页自己发的写也照记，负责人 2026-12-08，`D` §15 H），不存体、不存 UA 与请求 id 之外的任何头、不存查询串，个人读自己的（`GET /me/api-calls`），30 天后清除（`audit.retention`）；`platform/httpserver` 只放挂点与端口 `CallRecorder`，挂在 rateLimit 与 bodyshape 之间，规则在新模块 `audit`；写入器进程内有界缓冲、每秒或满 500 条批量写，停机时 HTTP 排空之后、River 之前写完；看不到的请求照 `D:191` 逐类有负例；T1 做完 P2d 交来的回填。表、领域、存储、写入器、挂点、配置与接线（T4–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 608 → 609 条。

**Task 与提交**（全 SHA 由 `git rev-parse` 取，表里是前 8 位；增删照 `git diff --shortstat --minimal <父> <提交>`）：

| Task | 做了什么 | 提交 | 文件 | 增 / 删 | 台账 |
|---|---|---|---|---|---|
| 起草 | 设计的内联修订四处、spec 与 plan | `4b26d85c` | 3 | +467 −4 | PR:4–13 |
| 预检 re-109 的修正 | re-109 入库与它的修正、负责人 2026-12-08 的决定（设计 769 → 770 行，加 §15 H） | `2b31acdb` | 4 | +360 −154 | PR:14–24 |
| T1（一） | webhook 模块两处说明（锁后读钟在多进程下的前提，只改注释）；phase `M8/P2` → `M8/P3` | `6df0eb66` | 3 | +10 −4 | PR:25–27 |
| T1（二） | P2d 的回填；本记录的骨架 | `5913cddb` | 5 | +124 −35 | PR:28–41 |
| T2 | 基线、写入基准之前两次、余量脚本换 P2d 的样本；只出台账 | — | — | — | PR:42–60 |
| 复核 re-110 的修正 | re-110 入库与它的修正（spec、plan） | `f090a99b` | 3 | +181 −39 | PR:46、61–69 |
| T3 | `permission_matrix_test.go` 按职责拆成三份（纯搬移） | `ca872fd6` | 3 | +224 −212 | PR:71–86 |
| T4 | 迁移 `00059`、授权、sqlc、`actionlessModules`、`audit` 的领域与存储 | `a937aba4` | 17 | +1312 −8 | PR:87–108 |
| T5 | 写入器、记录与读的用例 | `3641413b` | 8 | +1287 −1 | PR:109–129 |
| T6 | 平台的挂点 `httpserver.CallRecorder` | `c6f30f22` | 4 | +381 −11 | PR:130–146 |
| T7 | 契约 `listApiCalls`、`audit` 的 HTTP 适配器与模块、`audit.retention`、路由与矩阵的豁免 | `3bd9118d` | 27 | +1519 −19 | PR:147–171 |
| T8 | 挂点接进 `APIConfig`、写入器的起停、保留的名单与分份、后台写的表 | `56d14a55` | 12 | +383 −45 | PR:172–201 |
| T9 | K10 的组合测试与 e2e 的 K10 (API) | `7e48f354` | 5 | +899 −0 | PR:202–229 |
| T10 Step 1–3 | 增长估计、写入基准之后、文档与本记录 §1–§8；Step 4–5（检查点 1、分支 CI 2）是主控的 | `8ee0527e` | 6 | +203 −28 | PR:230–245 |
| 修复轮（代码） | 整审的 F1、F2、F4、F6：写入器的 WARN 带最后一次写失败的原因（库的错只有消息与 SQLSTATE）、`Stop` 不经 `Start` 也安全、`callLogStopTimeout` 成字段并有接线一级的格、清理一个模块出错不再整次返回；各自的格 | `bceb5054` | 11 | +333 −48 | PR:250 起 |
| 修复轮（测试） | 整审的 F3：接线一级按别人的令牌读空页的一格给 bob 的令牌真的行 | `0fe0ca5a` | 1 | +10 −5 | 同上 |
| 修复轮（文档） | 整审的 F5、F7 与观察 1、2：README、设计 `:187`、`:454` 与本记录 | `728efaa5` | 3 | +85 −39 | 同上 |
| 主控的措辞 | 修复轮之外的三处措辞：README `:207`（缺授权时）、plane-diff `:255` 与 spec R7（`:183`）的“按令牌筛走部分索引”只对占比小的令牌成立 | `e36306cd` | 3 | +3 −3 | PR:277–278 |

全 SHA：起草 `4b26d85cc938487d3090cf904635afb0515d66d3`；re-109 的修正 `2b31acdb0b4a459264e50ffdbe619fd087f3e4f3`；T1 `6df0eb665c3db3f7ba5881379b91dbcaed899f90`、`5913cddbbb2377ad4d8e406ad84402f11c5014c3`；re-110 的修正 `f090a99bbb3900e4b7c792dbc24ce1b44cfc6f3e`；T3 `ca872fd64872e6d3f3634974714168e0e6125c02`；T4 `a937aba48ff78637c93c43e488a66a20e57eede6`；T5 `3641413bac48381d0f3c9efa99aab480f124ea74`；T6 `c6f30f227e386f3243f2aea94753672efa5d7847`；T7 `3bd9118d75045b6c16d25b8187c7a892ccb59457`；T8 `56d14a5554782da1a2393aa3d5414e822c4eca95`；T9 `7e48f354f21fccb2d90cbbc6c49b078e0065cb06`；T10 `8ee0527ecaccad3916a1222d9ab278fa79047776`；修复轮 `bceb5054546f1b36ced13ae0489e81afded36dc4`（代码）、`0fe0ca5a3b65edb7328c36cc65f322c020363f17`（测试）、`728efaa5ed3473496bd9604ffdfa5616a13a50b8`（文档）；主控的措辞 `e36306cd60ddc30d052fe5df1011e060ae68f65b`（终检、最终分支 CI 与合并的 HEAD）。

`26db5650..7e48f354` 合计（`--minimal`）83 个文件 +6957 −342：`server/` 67 个（+5481 −298，其中测试文件 34 个：bootstrap 23、`MOD/audit` 24、`PF/config` 7、`HS` 4、`MIG` 4、`server/configs` 2、`server/sqlc.yaml` 1、webhook 的两处注释 2）、`api/` 3 个（+295，`modules/audit.yaml` 新、`openapi.yaml`、`dist/openapi.yaml`）、`web/` 1 个（+94，`schema.gen.ts`）、`e2e/` 1 个（+142，`stories/audit/k10-api-calls.spec.ts`）、`deploy/` 1 个（+1，授权一行）、`tools/` 1 个（+1 −1，phase）、`docs/` 9 个（+943 −43，含入库的 re-109、re-110）；`.github/`、`Makefile`、`turbo.json` 0 个。加上 T10，`26db5650..8ee0527e` 13 个提交、87 个文件 +7137 −347（整审核过）。修复轮的代码与测试两个提交 12 个文件 +343 −53（`--minimal`），只在 `server/`。到合并的 HEAD，`26db5650..e36306cd` 17 个提交、88 个文件 +7482 −356（`--minimal`，P3b 的 `t1-merge-facts`）。`server/` 在 `audit` 模块、bootstrap、迁移、`HS`、`PF/config` 与 `server/configs` 之外只动了 `server/sqlc.yaml` 与 webhook 的两处注释（T1）。

## 2. 设计条目 → Task

spec §1 的表：`D:454` 的条目 → 本段的做法、节与 Task、提交、验证。交接 2 行：M2-1（`H2` §1，中间件在限流之后、顺序测试）与 M7-M8-08.3*（`H7` -08.3，拆 `permission_matrix_test.go`），处理结果见 §7 第 1 条；交来的是 P2d 限定复审交的几处与 `SRd` §9 的第 3–7 条（T1）。

| 设计的条目（`D:454`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P2d 交来，必做）P2d 的收尾回填与 phase | §2.1 / T1 | `6df0eb66`、`5913cddb` | §8 的 T1：数逐个对原件，不符一处（装浏览器 26 → 25 秒，以 `jobs.json` 为准） |
| 基线 | §2.2 / T2 | — | 856 个顶层名（220 / 295 / 341）、3794 格与墙钟 42.3 秒、周期任务 8 行、清理三项（38 张）、两份名单（382、540）、`t2-calls-json`、写入基准之前两次；检查点 0 全合（§5） |
| 先拆 `permission_matrix_test.go` | §2.3 / T3 | `ca872fd6` | §4.8：名单、三段文本按序、3794 格逐名前后相同 |
| 表与存储 | §2.4 / T4 | `a937aba4` | §4.1：28 个变异，都红；`EXPLAIN` 一格 |
| 写入器 | §2.5 / T5 | `3641413b` | §4.2：`-race -count=20` 三遍全过，20 个变异（plan 19、另 1），都红 |
| 中间件与顺序测试 | §2.6 / T6 | `c6f30f22` | §4.3：10 个变异（plan 8、另 2），都红 |
| `GET /me/api-calls` 与配置 | §2.7 / T7 | `3bd9118d` | §4.4：9 个变异（plan 4、另 5），都红；`gen-check`、`archtest`、`apitest` 过 |
| 停机与保留 | §2.8 / T8 | `56d14a55` | §4.5：14 个变异（plan 11、另 3），都红；矩阵 3794 格、墙钟 41.7 秒；本机三路全合 |
| K10 的组合测试与 e2e | §2.9 / T9 | `7e48f354` | §4.6：六个顶层测试 `-count=5` 全过，15 个变异（plan 13、另 2），都红；默认套件 609 |
| 增长估计、写入基准之后、文档 | §2.10 / T10 | `8ee0527e` | §4.7、§8 |
| （整分支审查交来）F1–F7 | §9 / 修复轮 | `bceb5054`、`0fe0ca5a`、`728efaa5` | §9 第 2 条：13 个变异，都红 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，照台账逐条（实现代理的偏离与主控的收在各 Task 的末尾）；起草、预检与复核的处置照 re-109 §6、re-110 §6，负责人 2026-12-08 对 re-109 Q1 的答复。

- **起草、预检与复核**（PR:4–24、46、61–69）：起草留给预检看的七件（`Calls` 可选、停时多一条 WARN、写入器在 River 之前停、分预算、T7 的 27 个文件、契约的写各一行的做法、R9 的人的一小时，PR:11）。re-109 修正后可执行（0/5/11/12）。负责人 2026-12-08（AskUserQuestion，取推荐）：I4——调用日志记每一个通过认证的写，网页自己的写照记，README 写明量与上界，T10 的实测只把数写实。Ruling（主控，PR:14）：I1 照修（`actionlessModules` 的一条与变异移到 T4、正则改对）；I2 取“改文档”——停机次序照旧（HTTP → 写入器 → River → 池），compose 的 `stop_grace_period` 与 README 改为不短于 45 秒（最坏 41 秒），`D:313`、`README.md:205`、`H2:35` 随之，告知负责人；I3 照修（R2、契约的说明、README 改准，负例按 `X-Request-Id`，加正的 429 一格与变异）；I5 规则只在 `RecordCall`；m1–m9、m11 照修法；m10 取部分索引、T4 以 `EXPLAIN` 实证；o8、o12 照办。re-110 可执行（0/0/7/8）。Ruling（主控，PR:46）：m1 不筛的一半只断言不是顺序扫描、按令牌筛的一半钉部分索引；m2 照修；m3 分份的第三段取确定的写法（假钟、按 `ctx.Deadline()` 判）；m4 加停的那一刻的 `Add` 一格与变异；m5 T10 一并改 `README.md:205` 的两句；m6 加按契约的路径参数名的守卫；m7 两处 429 的世界设 `PerMinute: 1`。
- **T1**：
  - `SRd` 里四处“本记录所在的提交”改为 SHA（§1 与 §8、§9 的三处是 `f56248b9`，§2 的 T10 一行是 `80b0f3bc`），§1 的全 SHA 一段补 `f56248b9` 的——本段再提交一次那份记录之后，“本记录所在的提交”就指两个提交；P2d 的 T1 对 `SRc` 做过同样的改。
  - 观察 4 照 `A` 的原文写：主控的“偏离 1–3 接受”（`A/progress.md:453`）在台账里没有逐条编号，按次序即 `SRd` 的 ①–③（台账依次在 `:448`、`:434`、`:431`）；④、⑤ 那一行没有点名，`SRd` 不写成“已接受”，只写限定复审核过、站得住。
  - 最终分支 CI 的装浏览器以 `jobs.json` 的 25 / 44 秒为准（`SRd` §5 的表的定义）；spec §2.1 第 5 项与 `A/progress.md:456` 的 26 是作业日志时刻 25.6 秒的四舍五入，`SRd` §9 第 4 条注明。
  - 主控收（PR:41）：两处注释对；回填的数逐个对 `A` 的原件；Ruling 1–3 接受。
- **T2**（PR:45、50、56、57）：`t2-matrix` 外套 `L/t2-stamp.py`（每行加 Actions 日志式的时刻，好以 `L/t12-matrix-wall.py` 量本机墙钟；T3、T8 照用）；不因并行的复核 re-110 写它自己的报告文件而重跑（三张收据的 `inputs_unchanged` 因它为 false，`t2-inputs-diff` 核过只有那个文件）；清理三项照 P2a plan T2 Step 3 的三条命令都跑；另做几张不起容器的收据。主控收（PR:60）：偏离 1–4 接受；`t2-lists-config` 退 1 是 P2d 自己的改名，T7 以 `L/t2-config.txt` 为准。
- **检查点 0**（PR:70）：全合，见 §5。
- **T3**（PR:81、82）：plan 之外另加的收据（gofmt、vet、格名前后相同、读者前后、范围）与 `t3-moved-order-probe`（以 `mutate.py` 对调两句，证 `t3-moved.py` 比的是次序）；`t3-matrix` 照 T2 外套 `t2-stamp.py`。主控收（PR:86）：额外的检查接受。
- **T4**（PR:101–105）：路径（2048 字节）与请求 id（128 字节）也截在字符的边界上（与 UA 同用一个 `cut`；两者平时都是 ASCII，非 ASCII 时按字节截会造出坏的 UTF-8、让整批写失败）；`t4-mut-write-only` 写成 `writes` 另收 GET 与 HEAD（`if false` 会让 import 没人用、编译失败）；plan 之外另加的收据（`t4-red-actionless` 等）；存储测试的连接池照 webhook 的 `newTracedStore`、不加 `plan_cache_mode`；不筛的读实际取 `api_activity_logs_created_at_idx`（re-110 o7 属实，§7 第 6 条）。主控收（PR:108）：00059 与四条查询读过，偏离 1–4 接受。
- **T5**（PR:120–125）：四个测试文件都在包内（守恒一格要读停之后的计数，导出一个只给测试读的方法就是测试钩子）；一拍在开头读运行时钟、写完以它判 WARN（“缓冲空着而有计数”一格因此确定）；`Stop` 另以 `context.AfterFunc(ctx, w.cancel)` 让到期也取消一拍在途的写，加一格与 plan 之外的变异 `t5-mut-stop-inflight`（没有它，库挂住时一拍的 1 万条能让 `Stop` 拖 80 秒）；`ports.go` 只改说明；变异不带 `-race`（让每条死于断言或界）；另加的收据。主控收（PR:129）：偏离 1–6 接受；**交 T8**：`Writer.Stop` 在没有 `Start` 时会永远等——T8 要么保证每个 `Stop` 之前都有 `Start`，要么让 `Stop` 在未 `Start` 时安全。
- **T6**（PR:134、140–142）：plan 的 GREEN 命令带 `-race` 跑 `httpserver/...` 时 `bodyshape` 的 `TestCheckCostsAboutTheBody` 恒红（竞态检测让分配翻倍，14450 KiB 对界 5562 KiB），`-race` 只跑挂点所在的 `httpserver` 与 `apitest`，名单照 T2 的命令不带 `-race`；plan 之外两条变异（`t6-mut-ctx`、`t6-mut-implicit-200`）与几张收据；顺序一格的负例照“以标记为界、按请求 id 断言”；字段一格的路径取 `/api/v0/things/a%2Fb?q=secret`（一格同时钉“转义的”与“不含查询串”）。主控收（PR:146），**Ruling（主控）**：`bodyshape` 那一格先于 T6、CI 不跑 `-race`，P3a 不改它；之后各 Task 的 `-race` 只跑 `httpserver` 与 `apitest` 两个包；T10 记 §7（测试的整洁，去处照设计 §11.3 的路由，§7 第 7 条）；偏离 2、3 接受。
- **T7**（PR:163–167）：plan 之外五条变异（记录器的 ctx 与字段、页的两个 null、`LogValue` 一行）；`x-problem-codes` 只列 `validation_failed`（`bad_request` 是顶层码，三处 400 仍各有一格经 `CheckResponse` 答出）；契约的说明另写“行约在调用之后一秒写，崩溃至多丢最后一秒，跟不上时丢弃并计数”，`path`、`user_agent`、`request_id` 写与表的 CHECK 同界的 `maxLength`；`audit` 在 `modules` 的末尾建；`permission_matrix_test.go` 头注释整段重排（16 行不变）。主控收（PR:171）：偏离 1–5 接受。
- **T8**（PR:183–185、195、196）：T5 交来的 `Stop` 无 `Start` 取“保证每个 `Stop` 之前都有 `Start`”——起停都只在 `run` 里、两者之间没有会返回的一步，`close` 从不停写入器，各条路（监听失败、迁移失败、构造失败、建了不 `run` 的应用、`httptest.NewServer(app.router)`）以 `t8-scan-paths` 的 17 格走过；另一条路要改写入器或模块的文件，不在 T8 的名单（§7 第 8 条）；`stopCallLog` 取 `context.WithTimeout(context.WithoutCancel(ctx), callLogStopTimeout)`（照 `jobs.Stop`）；`TestRunWritesTheCallLogAfterHTTP` 另核 `callFlushEvery` 是 1 秒、照先例睡 1 秒看“不在 HTTP 排空之前停”；plan 之外三条变异（`-stop-after-jobs`、`-stop-run-ctx`、`-flush-every`）。交整审：`callLogStopTimeout` 的值（5 秒）没有一格钉住（§7 第 8 条）。主控收（PR:200）：`run`、`stopCallLog` 与分份读过，对；Stop 无 Start 一条取“保证有 Start”。
- **T8 之后的本机三路**（主控，PR:201）：全过，见 §5。
- **T9**（PR:203、223–225）：T9 不留 RED（简报与 plan：证明是变异）；秘密的名单之外另核“每个带令牌的写各一行”与“表里至少这么多行”（否则整个不记也会让“没有一行含秘密”空过）；e2e 与 Go 的秘密断言只报秘密的名字、不报值；plan 之外两条变异（`t9-mut-business-clock`、e2e 一级的 `t9-mut-e2e-ua-auth`）与几张收据。主控收（PR:229）：偏离 1–6 接受。
- **整分支审查与修复轮**（PR:248、250 起）：主控的 Ruling（PR:248）——修复轮做次要 1–5（F1–F5）、观察 3 升格（F6）、观察 4（F7），观察 1、2 记 §7 交 P8。修复轮里实现者定的：① F1 的“库的错只记消息与 SQLSTATE”放在 `audit` 的 postgres 适配器（`reason`，`errors.As` 到 `*pgconn.PgError`），写入器只记错的文字——用例层不得 import 驱动，`app.CallStore` 的说明写明；pgx 自己的 `PgError.Error()` 本来不带 Detail（`fx-red-adapter` 实见），但带级别前缀，规则由适配器自己定、不靠 pgx 的格式；② F2 未起时与循环的收尾共用 `finish`，各批照样取 `Stop` 的 ctx（另一子格与变异 `fx-mut-stop-unstarted-base` 钉住）；③ F4 的格等启动时的 `cleanup.expire_logs` 完成之后再锁表——它也删这张表，锁住时会拖住 River 的停；RED 只能是缺字段（`fx-red-boot`，build failed），行为本来有界，证明在变异；④ F1 另加“一分钟之后只计缓冲满的 WARN 不再说前一条的错”一段与变异 `fx-mut-warn-reason-kept`，F3 的变异在存储与接线两级各跑一次；⑤ 新顶层名两个都落第 1 路（桶 34、31，本段原来第 1 路没有新名字）；⑥ 照派单，分支 CI 2 的 `fetch` 行在修复轮写 §5 之前已到，一并回填。
- **T10**（Step 1–3，PR:230 起；Ruling 在 PR:232）：增长估计另加一跑 `t10-growth-2`，故事换成 I2 (page)、W8 (page)、H12 (page)、G4 (page)——plan 的三条从浏览器只发了最近访问与一次换工作区（detail-interactions 不改描述，list-interactions 的偏好写是夹具经接口发的），R9 要的自动保存、偏好与人明确做的写三类缺；spec §2.10 允许换故事、写理由（§4.7、§8）。

## 4. 证据

### 4.1 表与存储

T4（`a937aba4`）：`MIG/sql/00059_audit_api_activity_logs.sql`（46 行）建 `api_activity_logs`——13 列（`id`、`actor_id`、`credential_kind`、`api_token_id`、`method`、`route`、`path`、`status`、`duration_ms`、`ip inet`、`user_agent`、`request_id`、`created_at`，`created_at` 不设默认，业务时钟由写入的一方给）、九个具名 CHECK、三个索引（`(actor_id, created_at DESC, id DESC)` 读自己的一页、`(created_at)` 分批删、`(actor_id, api_token_id, created_at DESC, id DESC) WHERE api_token_id IS NOT NULL` 按令牌筛），没有外键、工作区列与 `deleted_at`；`deploy/runtime-grants.sql` 加四项一行；`server/sqlc.yaml` 加 audit 一段；`BS/actions_test.go` 的 `actionlessModules` 加 `audit`（目录一建 `TestEveryModuleDeclaresItsActionsOrHasNone` 即红，`t4-red-actionless`，re-109 I1 的实证）。领域 `AU/domain/call.go` 的 `NewCall`：只收写、种类由 `APITokenID` 定、路由去方法、路径 2048 字节与请求 id 128 字节（都截在字符边界，§3 的 T4）、UA `ToValidUTF8` 后去 NUL 再截 512 个字符、耗时取整毫秒不小于 0、不判执行者（R1、re-109 I5）。存储：`InsertCalls` 一条 `ROWS FROM (unnest…)`，`nullif` 两处，`ON CONFLICT (id) DO NOTHING`（再试幂等，re-109 m5）；`ListCalls` 与另一条 `ListTokenCalls`（`api_token_id = $2`，不写 `IS NOT NULL`，由 `=` 的严格推得部分索引的谓词，re-110 o1）；`ExpireLogs` 是 `MATERIALIZED` 的 CTE 加 `SKIP LOCKED`。

- RED：`t4-red-domain`、`t4-red-adapter`、`t4-red-actionless`、`t4-red-schema` 都 exit 1（PR:89）；GREEN：`t4-domain`、`t4-migrations`、`t4-adapter`、`t4-boot`（54 过、1 跳——要 `NERVE_MEASURE_SCALE` 的那一格）、`t4-archtest`（整包）、`t4-purge-guards`（名单与 T2 相同、清理目录仍 38 张）、`t4-scan`（35 个）都 exit 0（PR:91）；提交之后 `t4-gen-check` exit 0（PR:100）。
- **`EXPLAIN`**（re-110 m1、o7；`TestListCallsReadByAnIndex`：一个账户 2 万行按时间递增、每百行一行是令牌的、`ANALYZE` 之后，以 `EXPLAIN (FORMAT JSON)` 看存储实际发出的语句与参数，limit 51）：按令牌筛的一页读 `Index Scan api_activity_logs_actor_id_api_token_id_created_at_idx`（部分索引，钉住）；不筛的一页读 `Index Scan api_activity_logs_created_at_idx`（倒扫加过滤，不是三列索引），没有 `Seq Scan`（PR:92；已知的特性，§7 第 6 条）。
- 分批删一批 1000 行（`TestExpireLogsDeletesABatchOfTheCallsBeforeTheBound` 的末段，5000 行到期）：本机 1.716709 毫秒，同一格在 8 次变异运行里 1.4–1.7 毫秒（新表、全在缓存里，PR:93、105）——README 的清理一句用它。
- 28 个变异都红、`restored=yes`（PR:94–98；改的文件与失败处见 §4.8）。

### 4.2 写入器

T5（`3641413b`）：`AU/app/writer.go`（221 行）——一把锁、一个切片、一个写的 goroutine；`Add` 只在锁里追加或计“缓冲满”（已停或满 1 万），满 500 不阻塞地踢；一拍先读运行时钟、整个取走缓冲（不留数组）、每 500 条一次 `insert`（与请求和 `run` 无关的 `base` 派生的 2 秒）、失败且 ctx 未完即刻再试一次、再失败计“写失败”，ctx 已完则在途的一批与其后的都计“写失败”；每一拍都看 WARN（有计数且距上一条满一分钟，注入的运行时钟），WARN `api call log dropped` 带两种计数并清零；`Stop(ctx)` 在同一段锁里置已停并取走最后的缓冲，`context.AfterFunc(ctx, w.cancel)` 让到期也取消一拍在途的写，以 ctx 写最后的各批、不论分钟另写 WARN、再 INFO `api call log stopped`，等循环退出才返回，不答错。`record_call.go`：`shared.RequireActor` 不过即返回——执行者的规则只在这里；`domain.NewCall` 不是写即返回；补 v7 的 id 与业务时钟的 `created_at`，交 `Add`。`list_calls.go`：先执行者、再游标（400）、再页大小（422）、读 `size + 1` 行。（修复轮：WARN 带最后一次写失败的原因、`Stop` 不经 `Start` 也安全，§9 第 2 条。）

- RED `t5-red` exit 1（build failed）；GREEN：`t5-app`（`-race`）、`t5-app-v`（17 个顶层、7 个子格）、`t5-repeat`（`-race -count=20`）三遍、`t5-archtest`、`t5-scan` 都 exit 0（PR:110–112）。
- **守恒**（RV9 m4，`TestEveryCallAddedIsWrittenOrCounted`）：N 个 goroutine 各自一直 `Add` 到 `Stop` 返回，一次运行里 4379 次 `Add` = 写下 3463 + WARN 报 850 + 停之后 66（含末尾 3 次，`t5-app-v2`）——停的那一刻之后确有 `Add`。**停的那一刻的 `Add`**（re-110 m4，`TestACallAddedAsStopWritesIsCounted`）：假存储在最后一次 `InsertCalls` 里 `Add`，那一次按停后计、守恒，`Stop` 在界内返回；`t5-mut-stop-flag-late` 在这一格红（PR:118）。
- 20 个变异（plan 19、另 `t5-mut-stop-inflight`）都红、`restored=yes`（PR:113–119）。

### 4.3 挂点与顺序

T6（`c6f30f22`）：`HS/calls.go`（75 行）的 `Call`（方法、路由模式、转义的路径、状态、耗时、IP、UA、请求 id——没有放体与头的字段）、`CallRecorder`、`(*API).recordCall`（`Calls` 为空即原样返回 `next`；否则包一层 `statusRecorder`，`defer` 里交 `Record`，不 `recover`）；`HS/api.go` 的 `inOrder` 在 `a.rateLimit` 与 bodyshape 之间加 `a.recordCall`，`Middlewares` 的次序图加 “call log”；`HS/middleware.go` 抽出 `finalStatus(written, completed)`，`withAccessLog` 改用它（行为不变）。

- `HS/calls_test.go`（七个顶层、九个子格）：顺序一格 `TestTheCallLogSeesWhatPassesTheRateLimit`——没有令牌的 401、失败闸门的 429、平台限流的 429 都不交，bodyshape 的 400 交且状态 400，每个子格之后一个公开的标记请求要交一次（负例不是空的）；字段一格（`POST /api/v0/things/a%2Fb?q=secret` 经受信代理：交出的 `Call` 整个相等，路径是转义的 `a%2Fb`、不含查询串，IP 是 `X-Forwarded-For` 的，耗时不短于处理器睡的 20 毫秒，ctx 带认证放进的值）；状态一格（什么也没写 200、panic 500 且 `withRecover` 照旧答 500、客户端已走 499）；`ResponseController` 的 Flush；公开的操作也交；解析不了的客户端地址交零值；没有记录器时不包装（R10）。
- RED `t6-red`、`t6-red-hook` exit 1（后者只差 `inOrder` 的一行：要挂点的 15 格都红）；GREEN：`t6-httpserver-race`（`httpserver` 与 `apitest`，`-race`）、`t6-httpserver-list`（398 名 = T2 的 382 + 新 16，缺 0）、`t6-archtest`、`t6-scan`（14 个，`Calls` 为空、行为不变）exit 0；plan 的原命令 `t6-httpserver` exit 1 只因 `bodyshape` 的 `-race` 分配格（§3 的 T6）（PR:131–133）。
- 10 个变异（plan 8、另 2）都红、`restored=yes`（PR:135–139）。

### 4.4 接口与配置

T7（`3bd9118d`）：契约 `api/modules/audit.yaml`（`GET /api/v0/me/api-calls`，`listApiCalls`，`tags: [audit]`，`Limit`、`Cursor`、`api_token_id`，`ApiCallPage`、`ApiCall` 十二项全必有；说明写看不到的与照记的 401、429，499、200 与 500，除 UA 与 `X-Request-Id` 之外不记任何头，约一秒之后写）与生成物（`AU/adapter/http/gen/` 三个、`api/dist/openapi.yaml`、`schema.gen.ts`）；`AU/adapter/http/handler.go`、`recorder.go`（把 `httpserver.Call` 原样搬成 `app.CallInput`，不加规则）、`handler_test.go`（`TestMain` = `apitest.Main(m, "audit")`）；`AU/module.go`；`PF/config/audit.go`（`audit.retention` 至少 1h，默认 720h）、`server/configs/config.yaml` 的 `audit:` 一段；bootstrap 的 `wiring`、`provide`、`modules`、`route`，`testConfig`，`matrixExempt` 加 `audit`，`permission_matrix_test.go` 头注释的两处方位词。

- RED：`t7-red-config`、`t7-red-boot`（路由没接、豁免没加）、`t7-red-apitest`（写 `handler_test.go` 之前，re-110 o4 的次序）、`t7-red-http` 都 exit 1（PR:149–152）；GREEN：`t7-config`（560 名 = T2 的 540 + `audit_test.go` 的 20，缺 0）、`t7-apitest`、`t7-archtest`、`t7-http`（四个包，`apitest.Main` 没有未答的码）、`t7-boot`、`t7-contract`（26 个，新操作自动进 401 与参数绑定的格）、`t7-scan`（19 个）、`t7-load-lines`（`load_test.go` 仍 461）exit 0；提交之后 `t7-gen-check`、`t7-lint-web` exit 0（PR:157、168）。
- 9 个变异（plan 4、另 5）都红、`restored=yes`（PR:158–161）。

### 4.5 停机与保留

T8（`56d14a55`）：`BS/app_serve.go` 的 `APIConfig` 加 `Calls: w.calls.Calls()`；`BS/app.go` 的 `app` 加 `callLog`、`callFlushEvery`（`newAppWithFactories` 在 `w.wire` 之后赋值）、常量 `callLogStopTimeout = 5 * time.Second`，`run` 在 `a.jobs.Start` 之前起写入器、`ListenAndServe` 返回之后先 `stopCallLog`、再 `jobs.Stop`（R6：HTTP 排空 → 写入器（至多 5 秒）→ River → `close`，最坏 41 秒）；`newExpireLogs` 的名单在 webhook 之后加 `{"audit", w.auditPorts.Logs, w.cfg.Audit.Retention}`；`BS/expire_logs.go` 的 `Execute` 分份（份 = 最近一次读数 + 剩下的 ÷ 连自己在内还没做完的模块数；每批之前照旧读一次钟，不为算份另读；份是软的，硬的界仍只有整个预算的 `context.WithTimeout`；注释写“加第三个模块时重看这条约定”，re-110 o3）；`riversOwn` 改名 `writtenInTheBackground`、另报恰好 `public.api_activity_logs`（R11），六个读者只改名。（修复轮：`callLogStopTimeout` 成 `app` 的字段并有接线一级的格，一个模块出错不再整次返回，§9 第 2 条。）

- 读者（PR:173、193）：`riversOwn` 22 行 / 7 个文件 → 0；`writtenInTheBackground` 0 → 23 / 7；`newExpireLogs` 4 / 3 → 5 / 4、`expiringLogs` 6 / 3 → 7 / 4；`jobs.Stop`、`jobs.Start` 各 1 / 1 不变。
- RED `t8-red`（build failed）与 `t8-red-2`（行为上：四个新顶层都红，`the_first_done_early` 照旧的代码就过——它只杀 `share-fixed`）exit 1（PR:175）；GREEN：`t8-boot`（五个顶层，含既有的 `TestExpireLogsDeleteInBatchesWithinTheBudget`，不改、照过）、`t8-scan`（71 个）、`t8-scan-paths`（17 个，写入器起停的每一条路）、`t8-matrix`（3794 格、格名与 T2 相同，本机墙钟 41.7 秒，T2 42.3、T3 41.3）、`t8-periodic`（8 行）、`t8-calls-json`、`t8-margin` exit 0（PR:177–182）。
- `TestRunWritesTheCallLogAfterHTTP`：会话的 `PATCH /me` 被测试持着的 `users` 行锁挡在凭据锁上，停机开始之后 1 秒日志里还没有 `api call log stopped`，放锁之后表里有那一行（以请求 id 找、状态照实），日志的次序 `http server stopped` < `api call log stopped` < `jobs stopped` < `database pool closed`。
- 14 个变异（plan 11、另 3）都红、`restored=yes`（PR:186–191）。

### 4.6 K10 的组合测试与 e2e

T9（`7e48f354`）：`BS/call_log_test.go`（帮手 `awaitCall`、`expectNoCall` 等；`TestAPICallsOfSessionsAndTokensAreLogged`、`TestTheCallLogSkipsWhatItCannotSee`）、`call_log_contract_test.go`（`TestEveryAuthenticatedWriteHasOneCallLogRow`）、`call_log_list_test.go`（`TestListApiCallsReadsOnlyTheCallersOwn`）、`call_log_secrets_test.go`（`TestNoSecretReachesTheCallLog`、`TestNoWritePathParameterIsASecret`）；`e2e/stories/audit/k10-api-calls.spec.ts`（“K10 (API): …”）。

- 会话与 PAT 各成行（种类、令牌 id、IP `127.0.0.1`、`X-Request-Id` 照存，`created_at` 在两次业务时钟的读数之间），bodyshape 的 400 照记，查询串不入库，600 个汉字的 UA 存 512 个、坏 UTF-8 换成 U+FFFD，改密码的第二次是模块限流的 429、照记（RV9 I3）；看不到的请求——没有令牌与坏令牌的 401、路径参数格式错的 400、未知的 `/api/v0/…`、直接向原始传输发的 `PUT`、四个公开写、平台限流的 429——按各自的请求 id 都没有行，429 之前的几个照记；契约里 99 个需要令牌的写由一个新账户各发一次，99 行、`(method, route)` 的集合恰等于契约的；13 个带秘密的写、`createAsset` 的上传地址与 Webhook 的地址、PAT 与访问令牌作 bearer、体里、查询串与自定义头里的标记都不入表；22 个写的路径参数名都合“不是秘密”的规则；`GET /me/api-calls` 只答自己的、次序与翻页不重不漏、按令牌筛、错的游标 400、`limit=0` 422、`api_token_id=x` 400。
- `t9-boot`、`-2`、`-3` 六个都过（包 7.251 秒）；`t9-repeat`、`-2`（`-count=5`）各 30 个 PASS；`t9-e2e`、`-2` 过（K10 1.4 秒）；`t9-default-list` “Total: 609 tests in 201 files”；`t9-go-list` 866 = 856 + 10；`t9-scan` 48 个过；`t9-lint-go-2`、`t9-lint-web-2` exit 0（各先红一次，改了之后过）（PR:206–222）。
- 15 个变异（plan 13、另 2）都红、`restored=yes`（PR:210–221）。

### 4.7 写入基准与增长估计

**写入基准**（`TestThePatchBenchmark`，`NERVE_MEASURE_SCALE=1`，T2 的命令；PATCH 的毫秒，p50 / p95 / 最大，各 20 个样本，全 200）。T2 之前两次（树 `5913cddb`，与 main `26db5650` 的 PATCH 的路相同，`L/t2-bench.md`）：安静 8.80 / 10.83 / 11.85 与 9.27 / 12.11 / 12.16，繁忙 3.99 / 4.73 / 6.24 与 4.50 / 7.28 / 8.29。T10 之后在基线 `26db5650` 的临时 detached worktree（`<草稿区>/p3a-bench-base`，基准的六个文件与分支逐字节相同，用完删掉）与分支交替各跑两次（`L/t10-bench.sh`、`L/t10-bench-compare.py`，`L/t10-bench.md`）：

| 跑 | 树 | 收据（exit，秒） | (i) 安静 | (ii) 繁忙 |
|---|---|---|---|---|
| `t10-bench-base-1` | `26db5650` | 0，56.2（新 worktree 第一次编译） | 8.00 / 9.63 / 10.22 | 4.18 / 7.12 / 8.42 |
| `t10-bench-branch-1` | `7e48f354` | 0，48.7 | 9.12 / 10.54 / 12.04 | 4.61 / 6.52 / 7.83 |
| `t10-bench-base-2` | `26db5650` | 0，46.8 | 8.23 / 9.87 / 10.09 | 4.22 / 7.08 / 10.85 |
| `t10-bench-branch-2` | `7e48f354` | 0，45.4 | 9.36 / 10.89 / 11.11 | 4.37 / 7.36 / 9.30 |

分支 ÷ 同一对的基线的 p95（`t10-bench-compare`）：第 1 对安静 1.095（线 12.51 毫秒）、繁忙 0.915（线 9.26），第 2 对安静 1.104（线 12.83）、繁忙 1.040（线 9.20）——**两对都没有过 1.3 倍，不停**。安静的 p50 两对都高约 14%（8.00 → 9.12、8.23 → 9.36 毫秒，约 +1.1 毫秒），两对一致，但不能算作本段的代价：同一条 PATCH 的路在 T2 之前两次的基线是 8.80 与 9.27 毫秒，分支的 9.12 在其间、9.36 比 9.27 高 0.09 毫秒；四次基线（T2 之前两次与上表的两次）的安静 p50 是 8.00–9.27 毫秒、摆幅 1.27 毫秒，分支的两次在基线自己的波动之内（限定复审次要 4 改的措辞，结论不变）；挂点在请求的路上只多一次包装、一把锁与一次 `append`（微秒的量级），批量写在请求之后一秒以内，安静的一组每 2001 毫秒一对，碰不上下一个请求。没有分开量，归因不明（整审观察 4，修复轮 F7）；要定案需一对 A/B（`Calls` 为空对接上）。分支的安静 p95 与 T2 之前两次同一范围。四张收据与四张 `t10-wait-bench-…` 都 exit 0、`inputs_unchanged`；安静的间隔都 2001 毫秒；临时 worktree 用完删掉（`t10-worktree-remove`、`t10-worktree-list`）。

**增长估计**（spec §2.10、R9；负责人已定照记，只把数写实；`L/t10-growth.md`）。探针只经 `mutate.py` 临时改 `e2e/fixtures/test.ts` 的 `nerve` 夹具的收尾（nerve 停了、写入器写完之后），按执行者、方法、路由、状态与 UA 的类分组计数、逐行列出，量每行的字节（本次的表原样；把浏览器的行复制许多份进同列、同约束、同四个索引的表、按时间与 v7 的 id 插入，量完删掉），两次都 `restored=yes`。

- `t10-growth`（plan 的三条故事，chromium 19 条，连随项目依赖跑的 s3-fixture 5 条共 24 passed）249 行：夹具经接口的准备（UA `node`）220、浏览器 29——最近访问 28、换工作区的 `PATCH /me/profile` 1，都是网页自己的写，人明确做的写 0。`t10-growth-2`（I2、W8、H12、G4 的四个文件，chromium 10 条，连 s3-fixture 共 15 passed，§3 的 T10）137 行：夹具 110、浏览器 27——网页自己的 17（最近访问 6、偏好 8（含 nerve 拒的 422 一个）、`PATCH /me/profile` 1、自动保存 2）、人明确做的 10（存视图 4、更新视图 1、改迭代 3、建工作项 1、Retry 1）。合计浏览器 56 行、网页自己的 46（82%，这七条故事的机器节奏下的份额，不是人的一小时）。
- **每个动作几行**：打开一个工作项或进一个项目（项目内各页之间只算一次）1 行；改一次偏好 1 行（被拒的也 1 行）；编辑描述停手一次（1.5 秒之内的几次键入合成一次）1 行，打开时块 id 的迁移另 1 行；人的一次写 1 行；换工作区 1 行。
- **每行字节**（含主键与三个索引）：复制之后 473 字节（`t10-growth` 的浏览器行 × 1725，50025 行：堆 315、主键 32、`(actor_id, created_at …)` 103、`(created_at)` 23、令牌的部分索引 0——会话的行不进它）与 **506 字节**（`t10-growth-2` × 1852，50004 行：堆 347、索引 159；路径带 id、均 47 字节）；浏览器的 UA 115 字节、请求 id 36 字节。原样的表只有 249、137 行，757、1136 字节 / 行是页的零头，不用。
- **人的一小时**（R9 的假设，量到的每个动作都是 1 行，起草的数不改）：打开约 30 个工作项或页 30 行、约 6 次描述的编辑各约 3 次停手 18 行、约 10 次明确的写 10 行、约 5 次偏好 5 行，共 **63 行 / 小时**，网页自己的 53 行（84%）；每天 8 小时 **504 行 / 人 / 天**，按 506 字节约 255 KB（249 KiB）。
- **30 天的表**（活跃账户数 × 30 天 × 504 行 × 506 字节，每天都有人用的上沿）：10 个 151200 行、76.5 MB；100 个 1512000 行、765 MB；1000 个 15120000 行、7.65 GB。
- **每个凭据一天的上界**：`ratelimit.authenticated` 默认每分钟 1200、攒满 200：1200 × 1440 + 200 = 1728200 行（约 173 万，约 0.87 GB）；30 天约 5185 万行、约 26 GB；一个账户可有几个会话与令牌，各有各的桶。
- **清理的能力**：每小时一次、预算 30 秒、每批 1000，先 `webhook_logs` 后 `api_activity_logs`、分份（投递记录也满时调用日志约一半，约 15 秒）；本机一批 1000 行约 1.4–1.7 毫秒（§4.1）：15 秒约 8800 批、约 880 万行；慢到 100 倍（170 毫秒）也约 8.8 万行，多于一个凭据在限流上限一小时写的 7.2 万行与 1000 个活跃账户一小时约 6.3 万行。

### 4.8 各 Task 的 RED、GREEN 与变异

每条变异都经 `L/mutate.py`（旧串恰出现一次，跑完复原、`restored=yes`），驱动 `L/t<N>-mutations.py`，输出 `L/t<N>-mutations-*.out`；不带 `-race`（让每条死于断言或界，§3 的 T5）。起容器的每条之前一张 `t<N>-wait-…`（testcontainers 为 0 再 20 秒）。

| Task | RED | GREEN 与扫查 | 变异（改的文件 → 失败处） |
|---|---|---|---|
| T3 | —（纯搬移） | `t3-list-same`（856 名前后相同）、`t3-moved-2` 与 `t3-moved-committed`（三段去空行 204 / 46 / 151 行按序相同）、`t3-matrix`（3794 格，`t3-matrix-cells-same` 格名相同，墙钟 41.3 秒）、`t3-coverage`、`t3-lint-go` | 没有守卫的变异；`t3-moved-order-probe`（对调两句）→ 脚本报“in order equal: False”，证它比的是次序 |
| T4 | 4 张（PR:89） | PR:91 的 11 张 | `AU/domain/call.go` 6 条（write-only、kind、route、path-cap、ua-bytes、ua-utf8 → 领域各格）；`MIG/sql/00059_…sql` 10 条（九个 CHECK 各一 → `TestAPIActivityLogsSchema` 的反例与 `TestConstraintAndIndexNames`；token-index → 索引定义与 `EXPLAIN` 一格按令牌的一半）；`deploy/runtime-grants.sql` 1（grant → `TestTheGrantsFileCoversEveryRelationAndFunction`）；`BS/actions_test.go` 1（actionless → `TestEveryModuleDeclaresItsActionsOrHasNone`）；`AU/adapter/postgres/gen/calls.sql.go` 与 `calls.go` 10 条（token-null、ip-null、insert-conflict、list-actor、list-token、list-order、list-cursor、expire-bound、expire-cte、expire-skip → 存储各格） |
| T5 | `t5-red` | `t5-app`、`t5-repeat`（`-race -count=20`）三遍、`t5-archtest`、`t5-scan` | `AU/app/writer.go` 17 条（cap、kick、chunk、retry-none、retry-forever、drop-uncounted、warn-every、warn-clock、warn-idle、stop-noflush（第一次 build failed、以 -2 重跑）、stop-unbounded、stop-uncounted、add-after-stop、after-stop-uncounted、stop-flag-late、stop-warn、另 stop-inflight）；`record_call.go` 2（record-clock、record-public）；`list_calls.go` 1（list-next）→ 各自的格（PR:114–119） |
| T6 | `t6-red`、`t6-red-hook` | `t6-httpserver-race`、`-list`（398 名）、`t6-archtest`、`t6-scan` | `HS/api.go` 3（before-auth → 401 与两种 429 的子格；before-ratelimit → 只限流的 429；after-bodyshape → 只 400）；`HS/calls.go` 与 `middleware.go` 7（query、panic（-2）、duration、unwrap、nil-wraps、另 ctx、implicit-200）（PR:136–139） |
| T7 | 4 张（PR:149–152） | PR:157 | `PF/config/audit.go`（retention-min → `TestAuditRetentionValidates/…=0s`）、`AU/adapter/http/handler.go`（filter-dropped）、`BS/app_serve.go`（register → `TestAPIRoutesAreTheContractsOperations`）、`BS/permission_matrix_exempt_test.go`（exempt → `TestThePermissionMatrixCoversEveryOperation`）；另 5 条（recorder-ctx、recorder-field、token-null、ip-null、log-field）（PR:159–161） |
| T8 | `t8-red`、`t8-red-2` | `t8-boot`、`-2`、`t8-scan`、`t8-scan-paths`、`t8-matrix`、`t8-periodic` | `BS/app_serve.go` 与 `app.go`（calls-wiring、stop-missing、stop-after-close、stop-first、另 stop-after-jobs、stop-run-ctx、flush-every → `TestRunWritesTheCallLogAfterHTTP`）；`app_serve.go` 与 `expire_logs.go`（expire-list、retention-key → audit 的保留一格；share-none、share-fixed、share-hard → 分份三段各一；share-extra-read → 既有的 `TestExpireLogsDeleteInBatchesWithinTheBudget` 三次运行各删 0 行）；`table_rows_test.go`（skip-loose → 报出 `public.api_tokens`）（PR:187–191） |
| T9 | 不留（证明是变异） | `t9-boot`、`-2`、`-3`、`t9-repeat`、`-2`、`t9-e2e`、`-2`、`t9-scan` | start-missing、kind、ua-bytes、after-bodyshape、skip-429 → `TestAPICallsOfSessionsAndTokensAreLogged`；before-ratelimit、public → `TestTheCallLogSkipsWhatItCannotSee`；query、ua-auth → `TestNoSecretReachesTheCallLog`；path-param → `TestNoWritePathParameterIsASecret`；skip-delete、skip-4xx → `TestEveryAuthenticatedWriteHasOneCallLogRow`；list-actor（与 -2）→ `TestListApiCallsReadsOnlyTheCallersOwn`；另 business-clock、e2e 一级的 e2e-ua-auth（PR:211–221） |
| 修复轮 | `fx-red-writer`、`fx-red-adapter`、`fx-red-boot`（build failed）、`fx-red-boot-2`（F6 行为上） | `fx-audit-app-race`（`-race -count=20`，与 `-v` 的一张：19 × 20 个顶层 PASS）、`fx-audit`、`fx-scan`（18 个）、`fx-budget` | `AU/app/writer.go` 5 条（warn-reason、warn-first-reason、warn-reason-kept → `TestTheWarnTellsTheLastWriteFailure`；stop-unstarted-waits、stop-unstarted-base → `TestStopWithoutStartWritesTheBufferItself`）；`AU/adapter/postgres/calls.go` 1（reason-detail → `TestInsertCallsTellAViolationWithoutTheRow`）；`gen/calls.sql.go` 2（list-token-actor 存储与接线 → `TestListCallsReadsTheActorsOwnAPageAtATime`、`TestListApiCallsReadsOnlyTheCallersOwn`）；`BS/app.go` 3（stop-unbounded、stop-timeout-value → `TestRunStopsTheCallLogWithinItsBound`；start-missing——在接线一级重做 t9 的那一条，不再挂起 → `TestAPICallsOfSessionsAndTokensAreLogged`）；`BS/expire_logs.go` 2（expire-error-ends、expire-error-lost → `TestExpireLogsGoOnPastAModulesError`）；共 13 条 = 5 + 1 + 2 + 3 + 2（§9 第 2 条） |

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `f090a99b` | 九张收据全 0、`inputs_unchanged`（2026-12-08T06:10:48Z 起）：`cp0-gen-check` 7.1 秒、`cp0-lint-go` 2.1、`cp0-test-shard0` 414.6（bootstrap 281.606）、`cp0-test-shard1` 482.9（477.671）、`cp0-test-shard2` 531.4（526.190；220 + 295 + 341 = 856，名单 cksum `2278374111 8499`、`3313279867 11217`、`3606040198 13083`，18 个 CPU，三路没有 `--- FAIL`）、`cp0-lint-web` 5.5、`cp0-knip` 4.7、`cp0-test-web` 102.4、`cp0-build-e2e` 281.9（608 passed，4.6 分钟）；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（PR:70） | — |
| 本机三路（主控，T8 之后、T9 之前） | `56d14a55` | 三张收据 exit 0、`inputs_unchanged`：`mid-test-shard0` 431.8 秒（bootstrap 298.507；860 个中的 221 个，cksum `4224158405 8532`）、`mid-test-shard1` 462.4（456.544；295 个，cksum `3313279867 11217`，与 cp0 同）、`mid-test-shard2` 528.9（522.501；344 个，cksum `3798129279 13220`）；对检查点 0 的 281.606 / 477.671 / 526.190 是 +16.9 / −21.1 / −3.7 秒（后两路在噪声之内）；860 = 856 + T8 的 4 个；三路没有 `--- FAIL`。`mid-margin`（主控手算 spec §2.11）：第 0 路以最慢的样本 382.097 + 16.9 × 1.7 ≈ 411 秒（34%），第 1、2 路增量不为正、仍以 771.597（64.3%）、636.960 为上，都在八成之下（PR:201） | — |
| T9 之后（主控） | `7e48f354` | — | 分支 CI 1 48036279237 attempt 1 七个作业全绿（`ci1-fetch`）：bootstrap 333.691 / 579.841 / 629.350 秒；e2e 309 + 305 = 614 = 609 + 5 passed（16.8、13.1 分钟）（PR:246–247） |
| 检查点 1（`final.sh cp1` 与 `cp1-quick.sh cp1`，主控） | `8ee0527e` | 14 张收据全 0、`inputs_unchanged`（2026-12-08T10:30:01Z 起；`L/pages.txt` 为空，只跑门禁）：`cp1-gen-check` 5.2 秒、`cp1-lint-go` 2.0、`cp1-test-shard0` 424.7（bootstrap 293.453；866 个中的 223 个，cksum `306081738 8606`）、`cp1-test-shard1` 451.7（446.412；295 个，`3313279867 11217`，与 cp0 同）、`cp1-test-shard2` 533.8（528.429；348 个，`2682423532 13369`；18 个 CPU，三路没有 `--- FAIL`）、`cp1-lint-web` 3.3、`cp1-knip` 2.7、`cp1-test-web` 108.3、`cp1-build-e2e` 284.2（609 passed，4.7 分钟）；快核五项 `cp1-default-list`（Total 609）、`cp1-e2e-scope`（恰新加 K10 一个）、`cp1-web-scope`（恰 `schema.gen.ts`）、`cp1-ci-scope`（`.github`、`Makefile`、`turbo.json`、分路脚本不变）、`cp1-keywords-scope`（恰 phase 一行）；对检查点 0 是 +11.8 / −31.3 / +2.2 秒；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（PR:249） | — |
| 检查点 1 之后（主控） | `8ee0527e` | — | 分支 CI 2 48041990185 attempt 1 七个作业全绿（`ci2-fetch`）：bootstrap 329.776 / 690.712 / 552.249 秒；e2e 309 + 305 passed（11.8、12.5 分钟）（PR:253） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是本段基线的同一棵树（`f56248b9` 与 `26db5650` 同树），照抄 `SRd` §5，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47925704004（P2d 最终分支 CI，`f56248b9`） | 758 / 44 / 82 / 592 / 326.718，20261129.29.1 | 828 / 799 / 765.989，20261129.29.1 | 615 / 578 / 554.122，20261129.29.1 | 461 / 2 / 67 / 344 / 4 / 10，20261129.29.1 | 424 / 387，20261129.29.1 | 1192 / 25 / 54 / 1064，20261129.29.1 | 896 / 44 / 34 / 774，20261129.29.1 |
| 47932396784（P2d 合入后的 main，`26db5650`，与 `f56248b9` 同树） | 933 / 56 / 115 / 726 / 382.097，20261129.29.1 | 839 / 803 / 771.597，20261129.29.1 | 600 / 561 / 539.650，20261129.29.1 | 682 / 3 / 96 / 533 / 6 / 18，20261129.29.1 | 430 / 384，20261129.29.1 | 879 / 45 / 35 / 759，20261129.29.1 | 1205 / 31 / 52 / 1069，20261129.29.1 |
| 48036279237（分支 CI 1，T9 之后，`7e48f354`） | 763 / 42 / 82 / 599 / 333.691，20261129.29.1 | 640 / 602 / 579.841，20261129.29.1 | 696 / 662 / 629.350，20261129.29.1 | 473 / 2 / 66 / 353 / 4 / 10，20261129.29.1 | 416 / 384，20261129.29.1 | 1132 / 23 / 50 / 1010，20261129.29.1 | 932 / 59 / 33 / 787，20261129.29.1 |
| 48041990185（分支 CI 2，检查点 1 之后，`8ee0527e`） | 762 / 43 / 82 / 600 / 329.776，20261129.29.1 | 746 / 718 / 690.712，20261129.29.1 | 615 / 577 / 552.249，20261129.29.1 | 464 / 2 / 70 / 353 / 4 / 12，20261129.29.1 | 426 / 389，20261129.29.1 | 848 / 48 / 32 / 713，20261129.29.1 | 856 / 30 / 32 / 753，20261129.29.1 |
| 48050231347（最终分支 CI，限定复审之后，`e36306cd`） | 760 / 41 / 82 / 603 / 338.773，20261129.29.1 | 755 / 726 / 697.630，20261129.29.1 | 598 / 572 / 549.610，20261129.29.1 | 467 / 1 / 65 / 351 / 5 / 10，20261129.29.1 | 419 / 384，20261129.29.1 | 1031 / 40 / 41 / 896，20261129.29.1 | 932 / 25 / 35 / 825，20261129.29.1 |
| 48055433532（P3a 合入后的 main，`18466e08`，与 `e36306cd` 同树） | 883 / 54 / 107 / 691 / 358.279，20261129.29.1 | 643 / 615 / 592.649，20261129.29.1 | 615 / 581 / 558.542，20261129.29.1 | 553 / 2 / 80 / 426 / 5 / 14，20261129.29.1 | 427 / 393，20261129.29.1 | 854 / 43 / 33 / 735，20261129.29.1 | 1009 / 23 / 39 / 890，20261129.29.1 |

- **出处**：分支 CI 1 是 `ci1-fetch`、分支 CI 2 是 `ci2-fetch`（`L/ci-fetch.sh`，原件 `L/ci-ci1/`、`L/ci-ci2/` 的 `jobs.json` 与七份作业日志，`summary.txt` 由 `L/ci-summary.py` 生成；等待的记录 `L/ci1-wait.out`、`L/ci2-wait.out`）；作业表的秒数照 `summary.txt`。最终分支 CI 与 main 两行取自 `cifin-fetch`（2026-12-08T12:00:28Z）、`cimain-fetch`（12:33:56Z，都 exit 0，原件 `L/ci-fin/`、`L/ci-main/`，等待的记录 `L/cifin-wait.out`、`L/cimain-wait.out`），由 P3b 的 T1 从原件重算（P3b 台账的 `t1-pa-numbers`，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读），`summary.txt` 以 `L/ci-summary.py` 重生成逐字相同（`t1-ci-summary-fin`、`-main`）；文字见 §9 第 4、6 条。
- **映像**：两次的七个作业都是 20261129.29.1，与基线的两次相同；最终分支 CI 与 main 的各七个也是。
- **核**：两次的三路都是 866 个中的 223 + 295 + 348（`t9-go-list` 的 866），名单 cksum `306081738 8606`、`3313279867 11217`、`2682423532 13369`，与检查点 1 逐个相同，4 个 CPU；十个新测试都在 `-v` 日志里、所在的路与 §6 相同（§6 的一列）；e2e 两次都是 309 + 305 = 614 = 609 + 5（s3 夹具的依赖项目两片各计，同 P2d 的 613 = 608 + 5），没有 failed、flaky；十四份作业日志都没有 `--- FAIL`；web 两次都是 3816 与 3482 加五个小包。
- **占期限**：分支 CI 1——server 作业 763 / 640 / 696 秒占 25 分钟的 50.9% / 42.7% / 46.4%，bootstrap 占 `go test` 1200 秒的 27.8% / 48.3% / 52.4%，web 473 / 416 秒占 31.5% / 27.7%，e2e 1132 / 932 秒占 35 分钟的 53.9% / 44.4%；分支 CI 2——server 762 / 746 / 615 秒占 50.8% / 49.7% / 41.0%，bootstrap 27.5% / 57.6% / 46.0%，web 464 / 426 秒占 30.9% / 28.4%，e2e 848 / 856 秒占 40.4% / 40.8%；最终分支 CI——server 760 / 755 / 598 秒占 50.7% / 50.3% / 39.9%，bootstrap 28.2% / 58.1% / 45.8%，web 467 / 419 秒占 31.1% / 27.9%，e2e 1031 / 932 秒占 49.1% / 44.4%；main——server 883 / 643 / 615 秒占 58.9% / 42.9% / 41.0%，bootstrap 29.9% / 49.4% / 46.5%，web 553 / 427 秒占 36.9% / 28.5%，e2e 854 / 1009 秒占 40.7% / 48.0%。都在八成之下；分支 CI 1、2 里最高是分支 CI 2 第 1 路的 bootstrap 57.6% 与分支 CI 1 e2e (1) 的作业 53.9%，四次里最高是最终分支 CI 第 1 路的 bootstrap 58.1% 与 main server (0) 的作业 58.9%。
- **判别**：对基线 main 47932396784（同映像）的 bootstrap 382.097 / 771.597 / 539.650 秒，分支 CI 1 是 −48.4 / −191.8 / +89.7 秒，分支 CI 2 是 −52.3 / −80.9 / +12.6 秒；两次之间只差文档（`7e48f354` → `8ee0527e`，测试相同），第 1 路 +110.9、第 2 路 −77.1 秒，即 runner 之间的差，远大于本段新测试的本机增量（第 0 路约 4.5、第 2 路约 6.7 秒，§6）；分支 CI 1 第 2 路的 629.350 在 P2d 四次 CI 的 521.660–636.960 之内。e2e 作业 1132 / 932 → 848 / 856 秒，同一棵测试树，差在 runner。
- **`TestPermissionMatrix` 的 CI 墙钟**（`L/t12-matrix-wall.py`，`fx-matrix-wall-ci`）：两次都在 server (1)，Go 报 1.78s、2.04s，墙钟 114.1、170.4 秒。
- **快核五项**：检查点 1 的一行（`cp1-quick.sh cp1`）。

## 6. 新测试的落路与余量

**新的顶层测试**（`t2-go-list` 856 → `t9-go-list` 866：T8 多 4、T9 多 6，没有重名，`t9-go-list-new-2`；`L/t9-buckets.md`；修复轮再加 2 个，866 → 868，`fx-go-list`）。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；三路按名单 220 + 295 + 341 → 223 + 295 + 348（T8、T9 的新名字不在第 1 路）→ 修复轮之后 223 + 297 + 348（F4、F6 两个都在第 1 路）。spec §2.11 拟的十个名字都落在拟的桶与路。本机一列取 `t9-calls-json`（`-json` 的 `Elapsed`，@ `56d14a55` 加 T9 的四个文件；`TestNoWritePathParameterIsASecret` 不在它的正则里，取 `t9-boot-3`）。

| 测试（文件，Task） | 桶 | 路 | 本机秒 | spec 估 | 分支 CI 1 / 2 |
|---|---|---|---|---|---|
| `TestEveryAuthenticatedWriteHasOneCallLogRow`（`call_log_contract_test.go`，T9） | 0 | 0 | 2.22 | 约 3 | 1.17 / 1.07 |
| `TestRunWritesTheCallLogAfterHTTP`（`call_log_run_test.go`，T8） | 3 | 0 | 1.18 | 约 2.5 | 1.27 / 1.27 |
| `TestNoSecretReachesTheCallLog`（`call_log_secrets_test.go`，T9） | 5 | 0 | 1.06 | 约 3.5 | 1.08 / 1.08 |
| `TestListApiCallsReadsOnlyTheCallersOwn`（`call_log_list_test.go`，T9） | 66 | 2 | 1.06 | 约 2 | 1.10 / 1.17 |
| `TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock`（`expire_logs_share_test.go`，T8） | 71 | 2 | 3.34 | 约 2.5 | 0.86 / 2.58 |
| `TestTheBackgroundTablesAreRiversAndTheCallLog`（`table_rows_test.go`，T8） | 74 | 2 | 0.05 | 约 0.5 | 0.10 / 0.06 |
| `TestTheCallLogSkipsWhatItCannotSee`（`call_log_test.go`，T9） | 75 | 2 | 1.07 | 约 3 | 1.18 / 1.04 |
| `TestExpireLogsGiveEachModuleItsShare`（`expire_logs_share_test.go`，T8） | 79 | 2 | 0.00 | 约 0.1 | 0.00 / 0.00 |
| `TestNoWritePathParameterIsASecret`（`call_log_secrets_test.go`，T9） | 90 | 2 | 0.07 | 约 0 | 0.15 / 0.10 |
| `TestAPICallsOfSessionsAndTokensAreLogged`（`call_log_test.go`，T9） | 92 | 2 | 1.06 | 约 2.7 | 1.18 / 1.04 |
| `TestExpireLogsGoOnPastAModulesError`（`expire_logs_share_test.go`，修复轮 F6） | 31 | 1 | 0.00 | — | —（在两次之后） |
| `TestRunStopsTheCallLogWithinItsBound`（`call_log_run_test.go`，修复轮 F4） | 34 | 1 | 3.18 | — | —（在两次之后） |

第 0 路新加 4.46 秒、第 2 路 6.65 秒，修复轮第 1 路约 3.2 秒（`fx-scan`；F4 一格起应用、锁表、停机约 0.3 秒，在第 1 路以最慢样本的 1.707 倍约 5.4 秒，占 1200 秒的 0.5%）；分支 CI 1 / 2 一列是 `-v` 日志里 Go 报的秒数（`L/ci-ci1/`、`L/ci-ci2/` 的作业日志逐个读；本机一列是 `-json` 的 `Elapsed`）；改了时长的两个旧名（`t9-margin`）：`TestBodiesThatBreakTheStructureAnswer400`（桶 81，第 2 路）1.49 → 0.36 秒（T2 里它排第一个、含起容器）、`TestTheRowChecksSeeEveryTable`（85，第 2 路）0.13 → 0.24 秒。各应用停时多的一次写与矩阵的写格（第 1 路）量不出：`t8-matrix` 41.7 秒对 T2 的 42.3，本机三路的第 1 路 −21.1 秒。

**余量**（spec §2.11 的算法：P2d 四次 CI 里 bootstrap 最快的样本 292.209 / 581.533 / 521.660 秒 × 1.27–1.30 加本机增量 × 1.30；另以最慢的样本 382.097 / 771.597 / 636.960 秒为底、增量乘“最慢的 CI ÷ 本机” 1.379 / 1.707 / 1.30；go test 的期限 20 分钟、作业 25 分钟，八成即停下报告）：

- T8 当场（`t8-margin`，`L/t12-margin.py t2-calls-json.log t8-calls-json.log`）：第 0 路 +2.36 秒 → bootstrap 374–383 秒（31.2–31.9%）、作业 855–874 秒（57.0–58.3%），以最慢为底 385 秒（32.1%）、作业 964 秒（64.3%）；第 1 路 +0.01 → 739–756 秒（61.5–63.0%）、作业 814–833 秒（54.3–55.6%），以最慢为底 772 秒（64.3%）、作业 839 秒（55.9%）；第 2 路 +1.48 → 664–680 秒（55.4–56.7%）、作业 740–757 秒（49.3–50.5%），以最慢为底 639 秒（53.2%）、作业 703 秒（46.9%）（PR:182）。
- 本机三路（`mid-margin`，主控手算）：第 0 路 +16.9 秒以最慢为底约 411 秒（34%）；第 1、2 路增量不为正（§5）。
- T9 当场（`t9-margin`，`t2-calls-json.log` 对 `t9-calls-json.log`）：第 0 路 +4.47 秒 → bootstrap 377–386 秒（31.4–32.1%）、作业 857–877 秒（57.2–58.5%），以最慢为底 388 秒（32.4%）、作业 967 秒（64.4%）；第 1 路 +0.01 → 739–756 秒（61.5–63.0%）、作业 814–833 秒（54.3–55.6%），以最慢为底 772 秒（64.3%）、作业 839 秒（55.9%）；第 2 路 +5.54 → 670–685 秒（55.8–57.1%）、作业 745–763 秒（49.7–50.8%），以最慢为底 644 秒（53.7%）、作业 708 秒（47.2%）；`TestNoWritePathParameterIsASecret` 不在 calls-json 的正则里，第 2 路多 0.09 秒，不改结论（PR:218）。都在八成之下，最高是第 0 路作业以最慢为底的 64.4% 与第 1 路 bootstrap 以最慢为底的 64.3%；e2e 多 K10 (API) 一条（本机 1.4 秒）。
- 以分支 CI 的实测再算（限定复审 §3.7，加修复轮第 1 路的两个新名字：本机约 3.2 秒，乘 1.707 约 5.4 秒）：第 1 路照 spec §2.11 的算法以 P2d 最快的样本 581.533 × 1.27–1.30 加 3.2 × 1.30 → bootstrap 743–760 秒（61.9–63.3%）；以最慢的样本 771.597（作业 839）为底加 5.4 → 777 秒（64.8%）、作业 844 秒（56.3%）；以分支 CI 2 的 690.712（作业 746）为底加 5.4 → 696 秒（58.0%）、作业 751 秒（50.1%）。第 0、2 路修复轮没有加名字，以分支 CI 1、2 的实测 bootstrap 至多 333.691 秒（27.8%）与 629.350 秒（52.4%），作业至多 763 秒（50.9%）与 696 秒（46.4%）。都在八成之下。实测（§5）：最终分支 CI 的 bootstrap 338.773 / 697.630 / 549.610 秒（28.2% / 58.1% / 45.8%）、作业 760 / 755 / 598 秒（50.7% / 50.3% / 39.9%），main 358.279 / 592.649 / 558.542 秒（29.9% / 49.4% / 46.5%）、作业 883 / 643 / 615 秒（58.9% / 42.9% / 41.0%）——第 1 路两次都在上面的估计之下，三路都在八成之下（P3b 以最终分支 CI 第 1 路的 697.630 秒为估余量的最慢样本）。

## 7. 交给 P3b–P8 与收尾

1. **两行交接的处理结果**：M2-1（`H2` §1）——中间件在限流之后、请求体结构检查之前，顺序以行为核对（`HS/calls_test.go` 与三个位置的变异，接线一级 `BS/call_log_test.go` 与三条变异），看不到的请求照 R2 的准确说法，与差异清单四·行为的“接口调用日志”一行对上，本条关闭（`H2` §1 的“处理结果（M8/P3a）”）；`H2:35` 的停机最坏改为 41 秒（HTTP 20、调用日志 5、任务 10+1、连接池 5），§3 的关闭条件（`:38`）照 41 秒由 P7a 核。M7-M8-08.3*（`H7` -08.3）——`permission_matrix_test.go` 拆成三份（T3，§4.8），矩阵一件关闭；`permission_matrix_seeded_test.go`（430）、`project_write_locks_test.go`（426）与 `w3-workspace-settings.spec.ts`（今天 403）照 `D` §11.3 进 v0 之后（`H7` -08.3 的“处理结果（M8/P3a，矩阵一件）”）。
2. **给 P3b**：`api/modules/audit.yaml` 是新的模块文件，契约的 lint 与 `openapi.json` 照它一并处理；`listApiCalls` 的说明写了看不到的请求（R2 的说法）、499 与 200、500，`path`、`user_agent`、`request_id` 带与表的 CHECK 同界的 `maxLength`。
3. **给 P4**（调用日志页，个人设置“开发者”下、API 令牌旁）：读 `GET /me/api-calls`（游标、`api_token_id` 筛、字段与枚举照契约）；页面要说明看不到的请求（在认证或平台限流处结束的不在，处理器一级的 401、429 在）与 30 天；网页自己的写照记（负责人 2026-12-08），列表里大半是它们（`t10-growth`、`-2` 的浏览器行 82% 是网页自己的，R9 的人的一小时 84%）——要“只看令牌的写”得给接口加一个按凭据种类的筛，由 P4 定；页面本身的写（偏好、最近访问）也会成行；`ip` 与 `api_token_id` 可为 null；状态可能是 499（客户端中途断开）。
4. **给 P7a**（示例 compose 与部署）：`stop_grace_period` 不短于 45 秒（停机最坏 41 秒，`D:313` 本段已改）；`H2` §3 的关闭条件（`:38`）照 41 秒核。
5. **给 P7b**（README 的重排）：P3a 加的调用日志一条（存什么、看不到的请求、`audit.retention`、量与上界、清理的能力）与“停机”一条的 41 秒照留。
6. **给 P8**（发布前清单）：
   - 写入基准两对与增长估计的数（§4.7）；安静的 p50 约 +1 毫秒在基线自己的波动之内，不当作挂点的代价引（整审观察 4）。
   - **已知的特性**（re-110 o7，T4 的 `EXPLAIN` 属实）：不筛的 `GET /me/api-calls` 一页走 `api_activity_logs_created_at_idx` 倒扫加过滤，而不是三列索引 `(actor_id, created_at DESC, id DESC)`——表里只有一个账户时规划器取它（PR:92）；行按时间插入时，占全表几个百分点以上的账户多半也取它，平时一样快，只有“占比大而近期没有写”的账户读第一页要越过别人这段时间的行（上界是全表 30 天的行）。这是 PostgreSQL 对“排序加 `LIMIT`”的估法，v0 不为它改设计（spec R7）。按令牌筛的读只在令牌约占这个账户 1% 的行时钉在部分索引上（T4 的 `EXPLAIN` 一格的种法：每百行一行是令牌的）；令牌占一半时 re-110 m1 的手算里规划器同样取 `(created_at)` 倒扫（10.5 对 13.7），跑自动化的账户恰是一个令牌占大半，所以“占比大而近期没有写”对按令牌筛的一页同样成立（整审次要 5、观察 1）。
   - **要量的**（整审观察 1）：一次真的 `EXPLAIN (ANALYZE)`——多个账户、其中一个（或它的一个令牌）占一两成而只在最旧的三分之一里有行，量不筛与按令牌筛的第一页。整审的估算（没有跑）：README 的 1000 个活跃账户时别人每天约 50 万行、约 170 MB 的堆，停了 10 天的账户读第一页即约 500 万次回表、约 1.7 GB，缓存冷时可能逼近 `server.request_timeout` 的 15 秒；10、100 个账户的库（全表约 77 MB、770 MB）不成问题。量出来确实难看时的一个候选（未验证）：到期索引改成 `(created_at, actor_id)`，让过滤在索引里做、不回表。
   - **倒序索引半满**（整审观察 2，P8 或 v0 之后）：`(actor_id, created_at DESC, id DESC)` 实测每行 103–104 字节（`L/t10-growth.md`），一个索引项约 52 字节、九成满应约 58 字节——每个账户的新行总插在它那一段的最前面，叶页只能对半分裂，按令牌筛的部分索引同理；`(created_at)` 的 23 字节是满的。同样的查询可由升序的 `(actor_id, created_at, id)` 倒着扫来答，PostgreSQL 12 起的“在新项之后分裂”生效时叶页接近填满，每行至多约省 45 字节（约一成，1000 个账户 30 天至多约 0.7 GB），生效到什么程度没有实测；`webhook_logs` 用同一种倒序的写法，是全项目的惯例，本段不动。
   - “公开写不记”照 `D:192` 同步总体设计 §6.6。
   - **WARN 的 `error` 里可能带值的两种错**（限定复审观察 1，主控的 Ruling 记在这里，PR:279）：`AU/adapter/postgres/calls.go` 的 `reason` 只改写库的错（`*pgconn.PgError` → 消息与 SQLSTATE），别的错原样带出；pgx v5.11 在客户端编码参数失败时以 `%#v` 带出整个参数（对 `InsertCalls` 即一整列，含 UA）——今天 13 个参数的类型对着语句里写死的数组类型走不到，要撞上得有人改了参数的类型，那时每一批都失败、测试当场红；另外库的消息自己在 22P02 下会引那一个 IP 的文字（`nullif(c.ip, '')::inet`，有适配器的 `IsValid()` 与平台去掉 zone 挡着，IP 也不是秘密）。访问日志不记 UA 与 IP，所以真出现时是 WARN 里多出平时没有的东西。不为到不了的路改代码；以后改 `InsertCalls` 的参数类型时看一眼这一条。
7. **测试的整洁**（T6，主控的 Ruling，PR:146）：`PF/httpserver/bodyshape` 的 `TestCheckCostsAboutTheBody` 在 `-race` 下恒红（竞态检测器放大分配：`names twice under 9,990 names of 90 bytes` 14450 KiB 对界 5562 KiB，`t6-bodyshape-race`），不加 `-race` 过（`t6-bodyshape-norace`）；先于 P3a（bodyshape 本身与它依赖的都没改，`t6-bodyshape-deps`），CI 与 Makefile 都不带 `-race`。修法是在 race 构建下跳过分配的断言；去处照设计 §11.3 的路由（测试的整洁一类，进 v0 之后的清单或由收尾定），本段不改。之后照 `…/...` 加 `-race` 跑 `httpserver` 的会撞到它。
8. **整分支审查的清单**：
   - **写入器的约定**（T8 的 Ruling，PR:183；修复轮 F2 之后）：`Writer.Stop` 不再要求之前有过 `Start`——没起过时它在调用者的 goroutine 里照同样的语义写最后一批（各批取 `Stop` 的 ctx、每批至多 2 秒）、记 WARN 与 INFO、返回，不等不存在的循环（`TestStopWithoutStartWritesTheBufferItself`，变异 `fx-mut-stop-unstarted-waits`、`-base`）。起停仍只在 `run` 里：`run` 里 `a.callLog.Start` 与停之间没有会返回的一步，`close` 从不停写入器，不经 `run` 的应用（迁移失败、构造失败、建了不 `run` 的、`httptest.NewServer(app.router)`）不起不停、写只进缓冲（至多 1 万条）。以后谁把停写入器挪进 `close`，这些应用的 `close` 会写一次缓冲（至多 5 秒）而不是卡住；`t8-mut-stop-after-close` 照旧红在 `TestRunWritesTheCallLogAfterHTTP`（池已关）。`t9-mut-start-missing` 不再要 2 分钟的特例（`fx-mut-start-missing` 以 10 分钟的常规期限跑，收据 16.5 秒（包 12.073 秒））。
   - **`callLogStopTimeout`（5 秒）**（PR:196；修复轮 F4 之后）：照 `poolCloseTimeout` 成 `app` 的字段；`TestRunStopsTheCallLogWithinItsBound` 核它是 5 秒，再以 300 毫秒与锁住的表量到停写入器按界返回（本机 0.30–0.31 秒，`write_failed=1` 的 WARN 在 `api call log stopped` 之前、`jobs stopped` 在其后；不带期限 4.01 秒）——变异 `fx-mut-stop-unbounded`、`-timeout-value`。到期的行为另由 T5 的 `TestStopKeepsToItsContext` 钉在写入器一级。
   - “置停止与取走最后一批在同一段锁里”只有竞态能破，由守恒一格在 `t5-repeat`（`-race -count=20`）里跑，请整审对着 `writer.go` 看（plan 的“之后”第 1 条）；R2 的“看不到的请求”（生成的包装先绑定路径参数、再套应用的中间件）与 R3 的包装（`Unwrap`、`responseStarted`）请对着 `net/http` 与 oapi-codegen 生成的包装重核。
   - 分份的读钟约定（re-110 o3）：两个模块时与“上一个因一批不满而结束时才另读一次”等价；三个起不等价（第一个的一批不满而又慢时，第二个可能一批也得不到）——加第三个模块时重看（`BS/expire_logs.go` 的注释已写）。
9. **v0 之后**（`D:437` 的清单）：处理器在登录、退出成功之后补执行者再记公开写（`D:192`）；工作区管理员看的视图（`D:193`）；账户的删除或匿名化要连带这张表（删行或清 `actor_id`、`ip`、`user_agent`，R12）；多个 nerve 进程时每个进程各有一个写入器，各自至多丢一秒，不需要协调。
10. **告知负责人**（spec §7 的起草人与主控的裁定，预检核过；负责人 2026-12-08 已定的是网页自己的写照记，`D` §15 H）：
    - **停机最坏由 36 秒变为 41 秒**（R6，RV9 I2，主控取“改文档”）：HTTP 排空（20 秒）→ 写完调用日志（至多 5 秒）→ 停后台任务（10 + 1 秒）→ 关连接池（5 秒）；部署的停止宽限期要比 41 秒长，设计给示例 compose 定的 `stop_grace_period` 由 40 秒改为 45 秒，README 的“停机”一条随之（本段已改，§8）。平常停机只多一次批量写。
    - **有些 401 与 429 会出现在日志里**（R2，RV9 I3）：已经通过认证、在处理器里才答的——请求进行中会话或令牌被撤销、账户被停用的 401，改密码被每账户的限流挡住的 429——照记；在认证或平台限流处就结束的仍看不到。对外的说明（契约、README、差异清单）照此写。
    - **处理器 panic 的请求记为 500**（R3），与访问日志一致；客户端中途断开记 499。
    - **路径存转义后的形式、不含查询串**（R4）；UA 的坏字节换成 U+FFFD 再按字符截到 512；除 UA 与 `X-Request-Id` 之外不记任何请求头。
    - **耗时只算处理器与请求体检查**（R3），不含认证与限流。
    - **停机时有丢弃另写一条 WARN**（R5），平时至多每分钟一条；WARN 带最后一次写失败的原因（库的错只有消息与 SQLSTATE，不带会含整行的 detail；修复轮 F1）——迁移之后忘了执行 `deploy/runtime-grants.sql` 时，WARN 里即是 42501。
    - **停用的账户的调用记录照常保留到期**（R12）；删掉的工作区，成员日志里带它的 slug 与资源 id 的路径同样留到 30 天到期。
    - **清理任务的预算在两个模块间分份**（R8）：调用日志不会被积压的投递记录饿住；一个模块的删除出错也不再拖住另一个——错记下、下一个模块照做、末尾合起来返回，任务照样失败、照样记（整审观察 3，修复轮 F6）。
    - **量与上界**（T10 的实测，§4.7）：约每人每天 504 行、每行约 500 字节；30 天 10 / 100 / 1000 个活跃账户约 77 MB / 765 MB / 7.65 GB；每个凭据一天至多约 173 万行。
    - **CI 的余量**：T8、T9 当场重算都在八成之下（最高约 64.4%，§6）；分支 CI 1、2 实测各作业至多占期限的 53.9%（e2e (1)），bootstrap 至多 57.6%（第 1 路，§5）；以分支 CI 再算的余量（限定复审 §3.7，§6）第 1 路 bootstrap 至多 777 秒（64.8%，以最慢的样本为底）、作业至多 844 秒（56.3%），第 0、2 路 bootstrap 至多 27.8% 与 52.4%；最终分支 CI 与 main 实测各作业至多占期限的 58.9%（main 的 server (0)），bootstrap 至多 58.1%（最终分支 CI 的第 1 路，§5）。本段不动 CI 的预算、期限与作业结构。
    - **有条件才要负责人**（spec §7）：写入基准两对过线（未过：T10 两对的 p95 比 1.095 / 0.915 与 1.104 / 1.040，§4.7）；本段的 CI 任一作业越过各自期限的八成（分支 CI 1、2 都没有，至多 53.9%；最终分支 CI 与 main 也没有，至多 50.7% 与 58.9%）；e2e 因本段红（检查点 0、本机 e2e 都没有）。

## 8. 文档

- **T1**：`WH/adapter/postgres/chains.go` 与 `WH/app/chain_ports.go` 的 `EndIfIdle` 说明各加锁后读钟在多进程下的前提，`tools/keywords.json:2` 的 phase `M8/P2` → `M8/P3`（`6df0eb66`，只改注释与 phase；`t1-build`、`t1-lint-go`、`t1-keywords-1`）；`SRd` 的状态行、`:8`、§1 修复轮一行与全 SHA、§2 的 T10 一行、§5 的两行、“出处”一句与“映像”一条（次要 1）、§7 第 5 条（次要 2）、§8 的修复轮（观察 4）、§9 的引言、第 2 条的两处（观察 3）与第 3–7 条；P2d spec 的状态行、`:75`、`:84`（观察 1）、`:238`（次要 2）与 §4 的 A1–A11 勾选、各带出处；P2d plan 的抬头（步骤不勾）；设计 `:520`（行内改，770 行不变）；本记录的骨架——这些在 T1 的第二个提交 `5913cddb`。数都由 `t1-pd-numbers-2` 从 P2d 的归档原件重算（13 张 `fin-*` 收据，三路与 e2e 的日志逐个文件读，`ci-fin/`、`ci-main/` 的 `jobs.json` 与作业日志，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），14 份作业日志没有 `FAIL`（`t1-pd-no-fail`），合并的事实 `t1-merge-facts`，档案 `t1-pd-verify`，P2d spec 的 A1–A11 引的 168 个收据标签与台账文件 `t1-pd-labels` 核过都在；与原件不符的只一处（装浏览器 26 → 25 秒，§3 的 T1），其余与 spec §2.1、`PR` 的“起草的核对”相同。
- **T10**（`8ee0527e`，6 个文件）：`README.md` 的“部署”加“接口调用日志（M8/P3a）”一条与四个子条（`:199-203`：记什么、不记什么、读自己的、约一秒之后写与两种丢弃、`audit.retention`；看不到的请求与照记的 401、429（RV9 I3），命令行的改动不在日志里（RV9 o12 ⑤）；量；每个凭据一天的上界；清理的能力，RV9 m9 ②），“停机”一条（`:210`，原 `:205`：HTTP 之后加写完调用日志、至多 5 秒；HTTP 与后台任务两步到期记 ERROR、调用日志一步只记 WARN 并按丢弃计；最坏 36 → 41 秒，宽限期要比 41 秒长（示例 compose 设 45 秒）；宽限期不够时缓冲里还没写完的调用日志丢失——RV9 I2、re-110 m5），228 → 233 行；`docs/v0/plane-diff.md` 二·按表加 `api_activity_logs`（M8/P3a）一行（`:255`）、四·行为的“接口调用日志”一行照 spec §6 改写（`:341`，原 `:340`），745 → 746 行；设计 `:213`（矩阵的豁免改指 `permission_matrix_exempt_test.go` 的 `matrixExempt`）、`:313`（`stop_grace_period` 不短于 45 秒、最坏约 41 秒）、`:521`（本段的进度），都是行内改，770 行不变（`t10-design-lines`）；`H2` §1 加“处理结果（M8/P3a）”（`:18`），§3 的停机一条（`:36`，原 `:35`）改 41 秒、加“调用日志 5，M8/P3a”，56 → 57 行；`H7` -08.3 加“处理结果（M8/P3a，矩阵一件）”（`:185`），440 → 441 行；本记录的状态行、抬头的基线一条与 §1–§8（83 → 250 行，§9 照旧）。增长估计与写入基准的数（§4.7）出自 `t10-growth`、`t10-growth-2`、`t10-growth-table`、`t10-bench-*` 与 `t10-bench-compare`（`L/t10-growth.md`、`L/t10-bench.md`）。检查：`t10-doc-links`、`t10-keywords`、`t10-design-lines`、`t10-diff-check`、`t10-scope`。
- **修复轮**（`728efaa5`，3 个文件；整审次要 5、观察 1、2、4）：README `:203` 清理一句的算术（约 2 毫秒、约 9 万行 → 约 1.7 毫秒、调用日志的那一份约 15 秒、约 8.8 万行，与 §4.7、`L/t10-growth.md` 一致）；设计 `:187` 的行锚 `api.go:122-129` → `api.go:129-137`（`inOrder`，T6 加了一格之后）、`:454` 的“预检待做”改为链 re-109 与 re-110（都是行内改，770 行不变，`fx-design-lines`）；本记录的状态行、`:8`、§1、§2、§3、§4.2、§4.5、§4.7、§4.8、§5、§6、§7、§8、§9。`L/t10-bench.md` 的同一句一并改（台账，不入库）。代码一侧的说明（写入器、端口、适配器、模块与 `run` 的注释）在修复轮的代码提交里。检查：`fx-doc-links`、`fx-keywords`、`fx-design-lines`、`fx-diff-check`。
- **主控的措辞**（`e36306cd`，3 个文件各一行，+3 −3；修复轮收时主控当场改的、Ruling 之外的三处，PR:277–278）：README `:207`（只少了 `api_activity_logs` 的权限时：请求照常成功、调用日志整批丢弃、WARN 带上 permission denied）；plane-diff `:255` 与 spec R7（`:183`）的“按令牌筛走部分索引”限定为令牌只占这个账户少数的行时（T4 的 `EXPLAIN` 以约 1% 的令牌钉住），占比大的实测交 P8。检查：`rv-doc-links`、`rv-keywords`。它是终检、最终分支 CI 与合并的 HEAD；本记录在它之前写完，没有记它（限定复审次要 4），由 P3b 的 T1 补在这里与 §1。README `:207` 的“请求照常成功”只对被记的写请求成立（读日志的 `GET /me/api-calls` 自己答 500，限定复审次要 4），由 P3b 的 T2 改。

## 9. 审查与集成

整分支审查与修复轮（第 1–2 条）由修复轮写；限定复审、终检与最终分支 CI、合并、main CI 与归档（第 3–7 条）照主控的 Ruling（PR:279，复审之后本分支不再提交）由 P3b 的 T1 回填（同 P2d）。

1. **整分支审查**（没有参与 P3a 的 `fable`，只读，2026-12-08；范围 `26db5650..8ee0527e`，13 个提交、87 个文件 +7137 −347（`--minimal`））：**可合并**，严重 0、重要 0、次要 5、观察 4。原文在台账的 `review-whole-branch.md`，探针源在 `L/probes/review-wb/main.go`（纯探针：进程内的 `httptest` 服务器与领域的三个截法）。
   - 次要 1：写入器的 WARN 只有两个计数，写失败的原因哪里都不记——迁移与服务分用两个角色、`migrate up` 之后忘了执行 `deploy/runtime-grants.sql` 时，写请求照常成功、调用日志整批地丢，运维只见计数（`AU/app/writer.go:170-186`、`:209-220`）→ F1，修复轮修（第 2 条）。
   - 次要 2：`Writer.Stop` 没有 `Start` 时永远等、不受它的 ctx 的界（`writer.go:126` 往无缓冲的 `w.stop` 发）；T8 的约定今天站得住（整审逐条路核过），仍建议让 `Stop` 自己安全，免得一行接线的错变成无界的挂起（`t9-mut-start-missing` 就要了 2 分钟的特例）→ F2，修复轮修。
   - 次要 3：接线一级“别人的令牌答空页”的一格是空的（bob 的令牌一行也没有），`ListTokenCalls` 的 `actor_id` 谓词没有变异；产品代码是对的，存储一级有真的格 → F3，修复轮补行与变异（存储与接线两级）。
   - 次要 4：`callLogStopTimeout` 的值与“停写入器这一步有界”在接线一级没有格，文档的 41 秒依它 → F4，修复轮照整审的写法加格（锁表挡住 INSERT）与两条变异。
   - 次要 5：文档三处不实——README `:203` 的算术（2 毫秒的 100 倍是 200 毫秒，9 万行是照 1.7 毫秒算的）、§7 第 6 条“按令牌筛的读钉在部分索引上”（只钉了约占 1% 的令牌）、设计 `:187` 的行锚 `api.go:122-129`；另设计 `:454` 的“预检待做”→ F5，修复轮改（spec R7 与差异清单 `:255` 的同一说法不在 Ruling 之内，修复轮没有改；主控随后在 `e36306cd` 改了这两处与 README `:207`，§8）。
   - 观察 1：不筛与按令牌筛的一页在“占比大而近期没有写”时要越过别人的行、逐行回表，量级是估的，缺一次实测 → §7 第 6 条交 P8。
   - 观察 2：两个倒序索引在按时间递增的插入下只有半满（每行 103–104 字节对满时约 58 字节）→ §7 第 6 条交 P8 或 v0 之后。
   - 观察 3：`cleanup.expire_logs` 前一个模块出错即整次返回，后一个模块这一轮不删，R8 只防了预算的饿、没有防错的饿 → 主控升格为 F6，修复轮修。
   - 观察 4：写入基准“约 1 毫秒是挂点与写入器之和”没有证据（分支的安静 p50 落在 T2 两次基线之间）→ F7，§4.7 与 `L/t10-bench.md` 改为照实的说法。
   - 核过而没有问题的（原文 §3）：敏感值结构上到不了表——平台交出的 `Call` 没有放体与头的地方，交给记录器的 ctx 里也没有请求；路径是唯一由请求自己定内容的一列，探针核了它恒是不含 NUL 的 ASCII、不带查询串，截到 2048 字节仍是合法的 UTF-8；22 个写的路径参数名都不是秘密，契约里 13 个带秘密的写与秘密一格的名单相同；挂点的位置与看不到的请求、`finalStatus` 与包装（`Unwrap`、`responseStarted`）、写入器的守恒、期限与钟、停机次序与 41 秒、`00059` 与三条查询、保留与分份、只读自己的都对着代码推过；97 条变异记录都 exit 1、`restored=yes`，十张收据里八张测过的文件与提交的 blob 相同、另两张其后有最终文本上的收据；各 Task 的 Ruling 都同意（T8 的一条另有次要 2、4）；新文件都在 400 行内，注释逐条对过行为。
   - 主控（PR:248）：修复轮做 F1–F7，观察 1、2 记 §7 交 P8，回填 §5、§6 与本节；修复轮等检查点 1 跑完再动入库的文件；之后限定复审。门禁：检查点 1 已在同一 HEAD `8ee0527e` 全合（§5，PR:249），分支 CI 2 在同一 HEAD 全绿（§5，PR:253）。
2. **修复轮**（实现者，起点 `8ee0527e`；代码 `bceb5054`、测试 `0fe0ca5a` 与文档 `728efaa5`；没有推送）：
   - F1（`bceb5054`）：写入器把最后一次写失败的错与两个计数放在同一把锁下，WARN 有它时多一项 `error`（错的文字），与计数一并清零；`audit` 的 postgres 适配器的 `reason` 把库的错（`*pgconn.PgError`）改写成“消息 (SQLSTATE 码)”，不带 Detail（CHECK 违反的 Detail 带整行）、也不带级别，别的错原样；用例层不得 import 驱动，`app.CallStore` 的说明写明 WARN 说的即错的文字。新格 `TestTheWarnTellsTheLastWriteFailure`（同一拍两批各以不同的错失败：WARN 计 1000、说第二批的；一分钟之后一拍的写停在假存储的闸门上、其间缓冲多出 1 条：只计缓冲满的 WARN 不再说前一条的错）与 `TestInsertCallsTellAViolationWithoutTheRow`（会话的行带令牌 id 撞 `api_activity_logs_api_token_id_check`：整批不写，错恰为前缀、消息与 SQLSTATE）。RED 时后一格红在 pgx 自己的级别前缀 “ERROR: ”——pgx v5.11 的 `PgError.Error()` 本来就不带 Detail（`fx-red-adapter` 实见），规则由适配器自己定、不靠 pgx 的格式，Detail 一侧由变异证。
   - F2（`bceb5054`）：`Start` 在锁里置 `started`；`Stop` 在置已停、取最后一批的同一段锁里读它，没起过即在调用者的 goroutine 里 `finish(ctx, last)`——与循环的收尾同一个函数：各批取 `Stop` 的 ctx、每批至多 2 秒，再 WARN、INFO——不等不存在的循环；`AU/module.go`、`BS/app.go` 的说明随之，本记录 §7 第 8 条。新格 `TestStopWithoutStartWritesTheBufferItself`（两子格：活的 ctx 下 500 条写下、失败的 1 条计入 WARN；已结束的 ctx 下一条不写、501 条计入）。`t9-mut-start-missing` 不再挂起：以常规的 10 分钟期限重做（`fx-mut-start-missing`）红在 `call_log_test.go:179`、收据 16.5 秒（包 12.073 秒），没有 `panic: test timed out`。
   - F3（`0fe0ca5a`）：`TestListApiCallsReadsOnlyTheCallersOwn` 的写里加 bob 以自己的令牌发的 `PATCH /me`（`list-bob-pat-1`），按它读之前先核表里那个令牌恰一行，ann 按它读的空页才是“有行而读不到”；ann 的 5 行与其余断言不变。
   - F4（`bceb5054`）：`callLogStopTimeout` 照 `poolCloseTimeout` 成 `app` 的字段（“the package's, but for tests”）。新格 `TestRunStopsTheCallLogWithinItsBound`：核字段是 5 秒，改 300 毫秒、`callFlushEvery` 一小时；会话的 `PATCH /me` 进缓冲；等启动时的 `cleanup.expire_logs` 完成（它也删这张表，锁住时会拖住 River 的停）之后，测试的事务 `LOCK TABLE api_activity_logs IN ACCESS EXCLUSIVE MODE` 挡住写入器最后的 INSERT；从取消到 `api call log stopped` 本机 0.30–0.31 秒（不带期限 4.01 秒，线 2 秒），之前有 `buffer_full=0 write_failed=1` 的 WARN、之后才是 `jobs stopped`。RED 只能是缺字段（`fx-red-boot`，build failed）：行为本来有界，证明在变异。
   - F5（`728efaa5`）：README `:203`（约 1.7 毫秒、调用日志的那一份约 15 秒、约 8.8 万行）、本记录 §7 第 6 条、设计 `:187`（`api.go:129-137`）与 `:454`（链 re-109、re-110），设计仍 770 行。
   - F6（`bceb5054`）：`cleanup.expire_logs` 一个模块的批出错即这个模块这一轮结束、错记下，下一个模块照做，预算到头与末尾都以 `errors.Join` 返回——任务照样失败、River 照样记；份与读钟不变，既有的 `TestExpireLogsDeleteInBatchesWithinTheBudget` 不改照过（`fx-budget`）。新格 `TestExpireLogsGoOnPastAModulesError`（两子格：第一个出错、第二个照删 500 行，错照返回；两个都错、两个错都在）。
   - F7（`728efaa5`）：§4.7 与 `L/t10-bench.md` 的那一句改为“在 T2 两次基线之间、归因不明”。另：观察 1、2 写进 §7 第 6 条；回填 §1、§2 的 T10 提交，§5 的分支 CI 1、检查点 1、分支 CI 2、作业表两行与出处、映像、核、占期限、判别、矩阵的墙钟，§6 的分支 CI 1 / 2 一列与两个新名字。
   - 新顶层名 2 个：F6 桶 31、F4 桶 34，都在第 1 路（本段原来第 1 路没有新名字）；866 → 868（`fx-go-list`，恰这两个）；本机 0.00 与 3.18 秒（§6）。
   - 变异 13 条都红、`restored=yes`（`L/fx-mutations.py`，输出 `L/fx-mutations-1.out`，没有编译失败）：`fx-mut-warn-reason`（WARN 的 `error` 取空串）、`-warn-first-reason`（只记第一次的错）→ `writer_reason_test.go:62`；`-warn-reason-kept`（WARN 之后不清）→ 同一格 `:72`；`-reason-detail`（适配器的文字加 Detail）→ `calls_test.go:173`（“Failing row contains (…”）；`-stop-unstarted-waits`（未起时仍等循环）→ `writer_test.go:314` 两子格 2 秒未返回；`-stop-unstarted-base`（未起时以 `w.base` 写）→ 只“its context done”一格 `:316`；`-list-token-actor-store`、`-boot`（`ListTokenCalls` 去掉 `actor_id` 的谓词）→ `calls_test.go:216` 的两格（另 `TestListCallsReadByAnIndex` 不再走部分索引）与 `call_log_list_test.go:125`（ann 按 bob 的令牌读到一行）；`-stop-unbounded`（停写入器不带期限）→ `call_log_run_test.go:184`（4.01 秒）；`-stop-timeout-value`（常量 50 秒）→ 同一格只 `:130`；`-expire-error-ends`（出错即整次返回）、`-expire-error-lost`（末尾不返回错）→ `expire_logs_share_test.go:134` 两子格；`-start-missing`（同 t9 的那一条）→ `call_log_test.go:179`。
   - 检查（台账，标签都以 `fx-` 起头）：`fx-red-writer`、`fx-red-adapter`、`fx-red-boot`、`fx-red-boot-2` exit 1 是 RED；十三个 `fx-mut-*` exit 1、`restored=yes`；其余都 exit 0：`fx-audit-app-race`（`-race -count=20`）与 `-v` 的一张（顶层 380 个 PASS = 19 × 20）、`fx-audit`（四个包，33 个顶层）、`fx-scan`（bootstrap 的调用日志、清理与停机 18 个顶层）、`fx-budget`、`fx-gofmt`、`fx-lint-go`、`fx-go-list`、`fx-matrix-wall-ci`、`fx-doc-links`、`fx-keywords`、`fx-design-lines`、`fx-diff-check`，以及各之前的 `fx-wait-*`。代码与测试的收据 HEAD 是 `8ee0527e`：改动未提交时跑、之后原样提交，八张 GREEN 与检查的收据的 `inputs-after.json` 对提交的 12 个文件逐个比过 sha256，都相同。
3. **限定复审**（没有参与修复轮的审查者，只读，2026-12-08；范围 `8ee0527e..e36306cd`，4 个提交、17 个文件 +431 −95（`--minimal`，P3b 的 `t1-merge-facts`））：**可合并**，严重 0、重要 0、次要 4、观察 2。原文在台账的 `review-limited.md`，三个纯探针在 `L/probes/review-limited/`（`expire/`、`stop/`、`reason/`，不起库）。
   - 次要 1：起过的写入器第二次 `Stop` 仍旧无界地挂、不看它的 ctx（`AU/app/writer.go:142` 往无缓冲的 `w.stop` 发，循环已在第一次之后退出）；`Stop` 之后的 `Start` 留下一个没人停的循环与它的 ticker，停之后的 `Add` 每分钟一条 WARN——约定（`NewWriter` 的说明）写了，后果没写；今天 `run` 里起停各一次，到不了。
   - 次要 2：F6 的三处返回里预算到头的 `BS/expire_logs.go:93` 与预算的期限切断一批的 `:102` 没有格，探针里把它们改成 `return deleted, nil` 的两条变异对现有的格都活。
   - 次要 3：F6 的说法过强：一个模块一直出错时任务失败，River v0.47 按第 n 次失败之后 n⁴ 秒退避、默认 25 次，整点的周期投递被 `retryable` 的唯一键挡住——没出错的那个模块的清理由每小时一次疏到最长约 3.84 天一次，25 次用完约 20.4 天才丢弃、整点再投（`expire_logs.go:59-62` 的注释、本记录 §7 第 10 条）。
   - 次要 4：文档五处——README `:207` 的“请求照常成功”（读日志的 `GET /me/api-calls` 自己答 500）、§4.8 的“6 条”（实为 5 条、总 13）、§4.7 的“落在其间”（9.36 比 9.27 高 0.09 毫秒）、本记录没有记 `e36306cd`（与 §9 第 1 条的括号）、§6 与 §7 第 10 条两处不在本节清单里的待回填（原文 §3.7 照 §5 的数与修复轮的增量算好了）。
   - 观察 1：适配器的 `reason` 对非 PostgreSQL 的错原样放行，pgx 客户端编码参数失败时以 `%#v` 带出整列，今天的参数类型走不到 → §7 第 6 条。观察 2：plane-diff `:255` 的“少数”钉住的只有约 1%、按账户还是按全表算没有定 → 已在 §7 第 6 条交 P8 的 `EXPLAIN (ANALYZE)`，量时一并定。
   - 核过而没有问题的（原文 §1、§3）：F1 没有一条路把 Detail、Hint、Where 带进日志（探针对带四个记号的 `PgError` 走了五种包法）；F2 的守恒那一段锁没有拆、起过的一路与改之前逐句等价；F3 的变异在存储与接线两级都打在所守的断言上；F4 的格是确定性的、线两侧约 1.7 与 2 秒；F6 的份与读钟不变；§5、§6 的数对原件逐个核过（分支 CI 1、2 的 54 个数与 14 个映像、检查点 1 的 14 张收据、20 个百分数与 8 个差、§6 的 20 个秒数），47 张 `fx-*`、`rv-*` 收据与 13 条变异都对，RED 的次序对；两个新名字都在第 1 路（桶 34、31），以分支 CI 再算的余量至多 64.8%（§6）；17 个文件都在 Ruling F1–F7 与主控的措辞之内，没有越界。
   - 主控（PR:279）：本分支不再提交，合并的 HEAD 即终检与最终分支 CI 的 HEAD `e36306cd`；次要 1–4、观察 1、本节第 3–7 条、设计 §14 的 P3a 一行与 P3a spec、plan 的抬头交 P3b。P3b 的 spec 把它们分成两件：T1（文档，2026-12-09，P3b spec §2.1）——次要 4 的 §4.8、§4.7、§1 与 §8 的 `e36306cd` 与 `728efaa5`、本节第 1 条的括号、§6 与 §7 第 10 条的待回填，观察 1 进 §7 第 6 条，本节第 3–7 条、§5 的两行、状态行与 `:8`；T2（代码与一格，P3b spec §2.2）——次要 1–3 与 README `:207`。观察 2 不改。
4. **终检与最终分支 CI**：终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `e36306cd` 全合（2026-12-08T11:29:51Z 起，与限定复审并行；`L/pages.txt` 为空，只跑门禁）：14 张收据都 exit 0、`inputs_unchanged`、HEAD `e36306cd`——`fin-gen-check` 5.2 秒、`fin-lint-go` 1.7、`fin-test-shard0` 417.9（bootstrap 287.617）、`fin-test-shard1` 482.2（476.914）、`fin-test-shard2` 542.9（537.536；223 + 297 + 348 = 868，名单 cksum `306081738 8606`、`1959867027 11290`、`2682423532 13369`，18 个 CPU，顶层 219 过 4 跳、296 过 1 跳、344 过 4 跳，三路没有 `--- FAIL`）、`fin-lint-web` 3.3、`fin-knip` 2.7、`fin-test-web` 100.5、`fin-build-e2e` 283.1（609 passed，4.7 分钟），`cp1-quick.sh` 的五张（`fin-default-list`、`-e2e-scope`、`-web-scope`、`-ci-scope`、`-keywords-scope`）；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；第 1 路比检查点 1 多修复轮的两个名字（295 → 297，cksum 随之变）。最终分支 CI 48050231347 @ `e36306cd` attempt 1 全绿（`cifin-fetch`，原件 `L/ci-fin/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 760、(1) 755、(2) 598 秒，web (1) 467、(2) 419，e2e (1) 1031、(2) 932；占各自期限依次 50.7%、50.3%、39.9%，31.1%、27.9%，49.1%、44.4%，最重的是 server (0)，都在八成之下；三路的“中的 n 个”223 + 297 + 348 = 868、4 个 CPU，名单 cksum 同终检，顶层 219 过 4 跳、296 过 1 跳、344 过 4 跳，七个作业的日志都没有 `--- FAIL`；bootstrap 338.773 / 697.630 / 549.610 秒（第 1 路占 1200 秒的 58.1%，在限定复审以最慢样本预计的 64.8% 之内，§6）；web (1) 332 个文件 / 3816 条，web (2) 331 / 3482 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，web (2) 的四步 skipped；lint 的档案缓存命中（核对、解出两行，没有下载）；e2e 两片 309 passed（14.9 分钟）、305 passed（13.7 分钟），合计 614 = 609 + 5（s3 夹具的依赖项目两片各计），装浏览器 40 / 25 秒。数由 P3b 的 `t1-pa-numbers` 从收据、日志与 `jobs.json` 读出（bootstrap 以作业号对名字、逐个日志以 `/usr/bin/grep -H` 读），`summary.txt` 以 `L/ci-summary.py` 重算逐字相同（`t1-ci-summary-fin`），14 份作业日志没有 `--- FAIL` 与 `FAIL` 行（`t1-pa-no-fail`），与 P3b spec §2.1 的起草核对逐个相同。
5. **合并**：主目录 main 上 `git merge --no-ff`（`merge(M8/P3): 合入 P3a 接口调用日志（K10）`）= `18466e08`（`18466e0828ec1d4d3a533d00831917d95d1c4c22`，父 `26db5650`、`e36306cd`，树与 `e36306cd` 相同 `abc13781…`，P3b 的 `t1-merge-facts`）；分支 `26db5650..e36306cd` 共 17 个提交、88 个文件 +7482 −356（`--minimal`，同一张收据）；推送之后 `ls-remote` 核过（PR:282）；P3b 的 T1 时 `origin/main` 是 `18466e08`。
6. **main CI** 48055433532 @ `18466e08` attempt 1 全绿（`cimain-fetch`，原件 `L/ci-main/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 883、(1) 643、(2) 615 秒，web (1) 553、(2) 427，e2e (1) 854、(2) 1009；占各自期限依次 58.9%、42.9%、41.0%，36.9%、28.5%，40.7%、48.0%，最重的是 server (0)，都在八成之下；三路 868、顶层同第 4 条、七个作业的日志都没有 `--- FAIL`；bootstrap 358.279 / 592.649 / 558.542 秒（29.9% / 49.4% / 46.5%）；web 332 / 3816 与 331 / 3482；lint 的档案缓存命中；e2e 两片 309 passed（12.2 分钟）、305 passed（14.8 分钟），装浏览器 43 / 23 秒。与最终分支 CI 同树（第 5 条），差的只能是 runner：server (0) 的 Test 603 → 691（1.15）、bootstrap 338.773 → 358.279（1.06），server (1) 726 → 615（0.85）、697.630 → 592.649（0.85），server (2) 572 → 581（1.02）、549.610 → 558.542（1.02），web (1) Unit 351 → 426（1.21），web (2) Unit 384 → 393（1.02），e2e 的 E2E 896 → 735（0.82）、825 → 890（1.08），两个方向都有。P3b 以最终分支 CI 第 1 路的 697.630 秒（58.1%）为估余量的最慢样本（P3b spec 的抬头）。数由 `t1-pa-numbers` 与 `t1-ci-summary-main` 读出。P3a 完成。
7. **归档**：`archive.py create` 到 `.superpowers/sdd/M8-P3a-integration-20261208`（清单的 `head` 是 `e36306cd`、成员 4328、`source_unchanged`）；P3a 的 worktree 与本地分支已删（P3b 的 `t1-merge-facts`：`git worktree list` 里没有 P3a 的，本地与远端跟踪的 `codex/m8-p3a` 都没有）。P3b 的 T1 再 `verify` 一次（`t1-pa-verify`）：3452 个文件、4328 个成员、没有清单之外的路径。
