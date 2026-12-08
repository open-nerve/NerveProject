# M8 / P3a：接口调用日志（阶段记录）

> 状态：进行中（2026-12-08）。T1 做完 P2d 的回填：限定复审的次要 1、2 与观察 1、3、4（P2d 阶段记录 §5 的“映像”一条与 §7 第 5 条、§8 的修复轮、§9 第 2 条，P2d spec `:75`、`:84`、`:238`，webhook 模块两处说明里锁后读钟在多进程下的前提——只改注释），P2d 阶段记录的状态行、`:8`、§5 的两行（最终分支 CI 47925704004、main CI 47932396784）与 §9 的第 3–7 条（限定复审、终检与最终分支 CI、合并 `26db5650`、main CI、归档），P2d spec 的 §4 与 P2d plan 的抬头，设计 §14 的 P2d 一行（`:520`）；关键词的 phase 改为 `M8/P3`（P3a、P3b 共用，`D:444`）；建本记录的骨架。默认套件此时 608 条、200 个文件（`t1-default-list`）。
>
> - **文档**：[P3a spec](../specs/P3a-api-call-log.md)、[P3a plan](../plans/P3a-api-call-log.md)，预检 [re-109](../../../reviews/re-109-M8P3a预检.md)（修正后可执行，严重 0、重要 5、次要 11、观察 12，逐条见 re-109 §6）；负责人 2026-12-08 答 re-109 的 Q1：调用日志照记网页自己的写（`D` §15 H）。
> - **基线与分支**：基线 main `26db5650`（P2d 的合并，`26db5650ca12e11b4f079a63c567d79f7240b7b8`，父 `40e67537`、`f56248b9`，树与分支头 `f56248b9` 相同；main CI 47932396784 attempt 1 全绿），分支 `codex/m8-p3a`；设计的修订、spec 与 plan 的提交 `4b26d85c`（起草）、`2b31acdb`（re-109 的修正与负责人的决定）。
> - **台账**：`.superpowers/sdd/M8-P3a-api-call-log/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T9 只写台账；T10 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0 与 T8 之后的本机三路在内），分支 CI 1、检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2d 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRd` = P2d 阶段记录（[P2d-webhook-scheduling-review.md](P2d-webhook-scheduling-review.md)），`A` = P2d 的归档台账。

## 1. 方法与范围

（T10 写。）照 `D:454` 与 spec §1：把 K10（`D:41`）的服务端做全——会话与 PAT 的每个通过认证的写请求一行（网页自己发的写也照记，负责人 2026-12-08，`D` §15 H），不存体、不存 UA 与请求 id 之外的任何头、不存查询串，个人读自己的（`GET /me/api-calls`），30 天后清除（`audit.retention`）；`platform/httpserver` 只放挂点与端口 `CallRecorder`，挂在 rateLimit 与 bodyshape 之间，规则在新模块 `audit`；写入器进程内有界缓冲、每秒或满 500 条批量写，停机时 HTTP 排空之后、River 之前写完；看不到的请求照 `D:191` 逐类有负例；T1 做完 P2d 交来的回填。表、领域、存储、写入器、挂点、配置与接线（T4–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 608 → 609 条。

## 2. 设计条目 → Task

spec §1 的表：`D:454` 的条目 → 本段的做法、节与 Task、提交、验证（T10 写）。交接 2 行：M2-1（`H2` §1，中间件在限流之后、顺序测试）与 M7-M8-08.3*（`H7` -08.3，拆 `permission_matrix_test.go`）；交来的是 P2d 限定复审交的几处与 `SRd` §9 的第 3–7 条（T1）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T10 写），起草与预检的处置照 re-109 §6，负责人 2026-12-08 对 re-109 Q1 的答复。T1 先记三条：

- **T1**：
  - `SRd` 里四处“本记录所在的提交”改为 SHA（§1 与 §8、§9 的三处是 `f56248b9`，§2 的 T10 一行是 `80b0f3bc`），§1 的全 SHA 一段补 `f56248b9` 的——本段再提交一次那份记录之后，“本记录所在的提交”就指两个提交；P2d 的 T1 对 `SRc` 做过同样的改。
  - 观察 4 照 `A` 的原文写：主控的“偏离 1–3 接受”（`A/progress.md:453`）在台账里没有逐条编号，按次序即 `SRd` 的 ①–③（台账依次在 `:448`、`:434`、`:431`）；④、⑤ 那一行没有点名，`SRd` 不写成“已接受”，只写限定复审核过、站得住。
  - 最终分支 CI 的装浏览器以 `jobs.json` 的 25 / 44 秒为准（`SRd` §5 的表的定义）；spec §2.1 第 5 项与 `A/progress.md:456` 的 26 是作业日志时刻 25.6 秒的四舍五入，`SRd` §9 第 4 条注明。

## 4. 证据

（T10 照台账写。）

### 4.1 表与存储

（T4：`00059` 的 `api_activity_logs`（13 列、九个 CHECK、三个索引——读自己的一页、分批删、按令牌筛的部分索引；没有外键、工作区列与 `deleted_at`）；授权；`sqlc.yaml` 的 audit 一段；`actionlessModules` 加 `audit`；领域 `NewCall` 的规整（只收写、凭据种类、路由去方法、路径 2048 字节、UA 换坏字节之后截 512 个字符、请求 id 128 字节、IP）；存储的幂等批量写（`unnest`、`ON CONFLICT (id) DO NOTHING`）、读自己的一页（不筛与按令牌筛两条，`EXPLAIN` 一格）与分批删（`<` 的界、`MATERIALIZED` 的 CTE、`SKIP LOCKED`，一批 1000 行的时长）。T10 写。）

### 4.2 写入器

（T5：`Writer` 的有界缓冲（1 万条）、满 500 即写、每批至多 500、2 秒的超时与重试一次、两种丢弃的计数、每一拍都看的 WARN（至多每分钟一条，停时另一条）、停的语义（同一段锁里置停与取走最后一批、到期取消在途的写、返回时循环已结束、没写出的计入写失败、停后的 `Add` 计入缓冲满）与守恒一格；`RecordCall`（有没有执行者的规则只在这里）与 `ListCalls`。T10 写。）

### 4.3 挂点与顺序

（T6：`HS/calls.go` 的 `Call`、`CallRecorder` 与 `recordCall`，`inOrder` 里 rateLimit 之后、bodyshape 之前；认证处的 401 与平台的两种 429 不交、bodyshape 的 400 交；状态的规则与访问日志共用一个函数，耗时自挂点起，路径不含查询串，Flush 照旧；`Calls` 为空不包装（R10）。T10 写。）

### 4.4 接口与配置

（T7：契约 `api/modules/audit.yaml` 的 `listApiCalls` 与生成物、`AU` 的 HTTP 适配器与记录器（`apitest.Main(m, "audit")`）、`module.go`、`audit.retention`（`PF/config/audit.go`，`load_test.go` 净 0 行）、路由的接线、矩阵的豁免（`permission_matrix_exempt_test.go`）。T10 写。）

### 4.5 停机与保留

（T8：挂点接进 `APIConfig`；写入器在 `run` 里起停，HTTP 排空 → 写入器（至多 5 秒）→ River → `close`，最坏 41 秒；`cleanup.expire_logs` 加 audit、预算软的分份、不为算份另读钟；`writtenInTheBackground`（River 的表与恰好 `public.api_activity_logs`）与七个文件的读者；接线一级的变异；扫查与矩阵的格数和墙钟。T10 写。）

### 4.6 K10 的组合测试与 e2e

（T9：spec §2.9 的五个组合测试——会话与 PAT（含处理器一级的 429）、看不到的请求（按各自的请求 id）、敏感值不入库（照契约补全的名单）、契约里每个需要令牌的写恰一行、只读自己的——与 e2e 的 K10（API）故事。T10 写。）

### 4.7 写入基准与增长估计

（T2 之前两次，T10 之后与基线 `26db5650` 交替两对；增长估计：三条页面故事里每个动作几行、网页自己的写的份额、每行字节（含三个索引）、人的一小时的假设、10 / 100 / 1000 个活跃账户三档的 30 天表大小、上界与清理一次能删多少。T10 写。）

### 4.8 各 Task 的 RED、GREEN 与变异

T2–T9 的 RED、GREEN、变异（plan 的“性质与变异”，各带改的文件与失败处）与按领域的旧测试扫查（`t<N>-scan`）。（T10 写。）

## 5. 门禁、检查点与 CI

（检查点 0、T8 之后的本机三路（当场以 `t8-calls-json` 跑 `L/t12-margin.py`）、分支 CI 1、检查点 1 与分支 CI 2；照 `SRd` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRd` §5 的 P2d 最终分支 CI 47925704004 与 main CI 47932396784（同树）作本段的比较；以 `SRd` §5 的判别法分 runner 与代码；`TestPermissionMatrix` 的 CI 墙钟（`L/t12-matrix-wall.py`）；快核五项（609、e2e 恰新加 K10 一个、web 恰 `schema.gen.ts`、CI 四项不变、关键词恰只 phase 一行）。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T9 记新的顶层名、各自的桶与路（`tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`，`L/t9-buckets.md`；spec §2.11 拟的九个名字没有一个在第 1 路）与墙钟；T8 之后与 T9 量完当场重算三路的余量（`L/t12-margin.py`，P2d 的四次 CI 为样本，spec §2.11：过八成即停下报告）。T10 写。）

## 7. 交给 P3b–P8 与收尾

（T10 写，照 spec §5：给 P3b（`audit.yaml` 进契约的 lint 与 `openapi.json`）、P4（调用日志页）、P7a（`stop_grace_period` 不短于 45 秒）、P7b（README 的两条）、P8（写入基准与增长估计进发布前清单）与 v0 之后；两行交接（M2-1、M7-M8-08.3*）的处理结果。）

## 8. 文档

- **T1**：`WH/adapter/postgres/chains.go` 与 `WH/app/chain_ports.go` 的 `EndIfIdle` 说明各加锁后读钟在多进程下的前提，`tools/keywords.json:2` 的 phase `M8/P2` → `M8/P3`（`6df0eb66`，只改注释与 phase；`t1-build`、`t1-lint-go`、`t1-keywords-1`）；`SRd` 的状态行、`:8`、§1 修复轮一行与全 SHA、§2 的 T10 一行、§5 的两行、“出处”一句与“映像”一条（次要 1）、§7 第 5 条（次要 2）、§8 的修复轮（观察 4）、§9 的引言、第 2 条的两处（观察 3）与第 3–7 条；P2d spec 的状态行、`:75`、`:84`（观察 1）、`:238`（次要 2）与 §4 的 A1–A11 勾选、各带出处；P2d plan 的抬头（步骤不勾）；设计 `:520`（行内改，770 行不变）；本记录的骨架——这些在 T1 的第二个提交（SHA 由 T10 写进 §1）。数都由 `t1-pd-numbers-2` 从 P2d 的归档原件重算（13 张 `fin-*` 收据，三路与 e2e 的日志逐个文件读，`ci-fin/`、`ci-main/` 的 `jobs.json` 与作业日志，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），14 份作业日志没有 `FAIL`（`t1-pd-no-fail`），合并的事实 `t1-merge-facts`，档案 `t1-pd-verify`，P2d spec 的 A1–A11 引的 168 个收据标签与台账文件 `t1-pd-labels` 核过都在；与原件不符的只一处（装浏览器 26 → 25 秒，§3 的 T1），其余与 spec §2.1、`PR` 的“起草的核对”相同。
- 其余（T10：README 的调用日志一条与“停机”一条（41 秒），差异清单二、四各一处，`D:213`、`:313`、`:521`，`H2` 的处理结果与 `:35`，`H7` 的处理结果，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段的 T1 回填。）
