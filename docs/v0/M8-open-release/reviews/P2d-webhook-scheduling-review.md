# M8 / P2d：Webhook 投递的调度（阶段记录）

> 状态：进行中（2026-12-07）。T1 做完 P2c 的回填：限定复审的次要 1、2 与观察 2–4（P2c spec 两处半句、差异清单 `:338` 的一个词、P2c 阶段记录五处小事实与两处半句、`BS/app.go` 的 `wiring` 两个字段换位），P2c 阶段记录的状态行、§5 的三行（终检、最终分支 CI 47771573242、main CI 47775870642）与 §9 的第 4–8 条（限定复审、终检与最终分支 CI、合并 `40e67537`、main CI、归档），P2c spec 的 §4 与 P2c plan 的抬头，设计 §14 的 P2c 一行（`:519`）与本段一行（`:520`）；建本记录的骨架。phase 不改（P2a–P2d 共用 `M8/P2`）；默认套件此时 608 条、200 个文件（`t1-default-list`）。
>
> - **文档**：[P2d spec](../specs/P2d-webhook-scheduling.md)、[P2d plan](../plans/P2d-webhook-scheduling.md)，预检 [re-107](../../../reviews/re-107-M8P2d预检.md)（修正后可执行，严重 0、重要 8、次要 14、观察 10，逐条见 re-107 §6）与复核 [re-108](../../../reviews/re-108-M8P2d预检复核.md)（修正后可执行，严重 0、重要 3、次要 10、观察 8，逐条见 re-108 §6）；spec §7 的两问负责人 2026-12-07 已答（Q1 取 A、Q2 取 A′）。
> - **基线与分支**：基线 main `40e67537`（P2c 的合并，`40e675376a67966f876303b6b848e967f917fc56`，父 `d1db1682`、`28f4d190`，树与分支头 `28f4d190` 相同；main CI 47775870642 attempt 1 全绿），分支 `codex/m8-p2d`；设计的修订、spec 与 plan 的提交 `60141f61`（起草）、`bc88f4c7`（re-107 的修正）、`8943e1c3`（负责人的答复）、`16172948`（re-108 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2d-webhook-scheduling/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T9 只写台账；T10（主控）照台账写 §1–§8，检查点 0、T8 之后的本机三路、分支 CI 1、检查点 1 与分支 CI 2 写 §5；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2c 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRc` = P2c 阶段记录（[P2c-webhook-delivery-review.md](P2c-webhook-delivery-review.md)），`A` = P2c 的归档台账。

## 1. 方法与范围

（T10 写。）照 `D:453` 与 spec §1：把 P2c 的“每个投递一个 River 任务、进程内取不到位即 snooze”换成每个 Webhook 一条串行的链（`D` §15 G 选定的 C）——待投的投递落成 `webhook_deliveries` 的行，每个有链的 Webhook 一个带令牌的排干任务 `webhook.drain`（2 秒的时间片，只有 1 秒以上的尝试让出，没有到期的行即在行锁的栅栏下收尾），周期任务 `webhook.relink` 开到点的链、收回租约过期的链，进程内按工作区与慢链两层在途上限，一步的错记在行上，按经过的时间停用（只在一个投递的最后一次尝试判），ping 插队并合并；T1 做完 P2c 交来的回填。配置、存储、用例与 worker（T3–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 608 条不变。

## 2. 设计条目 → Task

spec §1 的表：`D:453` 的条目 → 本段的做法、节与 Task、提交、验证（T10 写）。交接 0 行（附录 A 没有去处为 P2d 的行）；交来的是 `SRc` §7 第 6 条的已知限制与 P2c 限定复审交的几处（T1）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T10 写），起草、预检与复核的处置照 re-107 §6、re-108 §6，负责人 2026-12-07 对 spec §7 两问的答复。T1 先记一条：

- **T1**：
  - 次要 1 的措辞照 spec §2.1 第 1 项（`A/progress.md` 末尾“限定复审”一行的旧措辞与之意思相同；`PR` 的 T1 Ruling）。
  - 第七个提交的全 SHA 写在 `SRc` §1 的全 SHA 一段（表里只写前 8 位）；`SRc` §9 的引言随第 4–8 条的回填改为“由 P2d 的 T1 回填”，不再写“待回填”。

## 4. 证据

（T10 照台账写。）

### 4.1 表与守卫

（T4：`00058` 的 `webhook_deliveries`（每个投递一行、头的索引、每个 Webhook 至多一个待投的 ping、`errors` 列）与 `webhooks` 的 `chain_id`、`chain_beat_at`、`wake_at`；授权；删除守卫的窄例外扩到恰好 `webhook_logs` 与 `webhook_deliveries` 两张表，与 T2 的清理守卫并列。T10 写。）

### 4.2 按时间停用

（T3：`WebhookConfig` 搬到 `platform/config/webhook.go`（纯搬移，单独一个提交）；`webhook.disable_after` 改为时长（默认 24 小时）与新键 `webhook.relink_interval`；`00057` 的 `failing_since` 与 CHECK；`RecordFailure` 的一条 UPDATE（每次失败都计、ping 不计，只在最后一次尝试或被挡时判窗口，业务时钟）；`Apply`、`Regenerated` 两处清零；契约的只读 `failing_since` 与停用原因 `backlog`。T10 写。）

### 4.3 链的存储与栅栏

（T2 的两个探针：River 的 `JobSnooze(0)` 轮转与行锁的栅栏。T5：`queries/chains.sql`，两条连接的三向栅栏与 m1 两格、接管三格，只开一次与写与写，令牌与换令牌，补链在重扫的计划下不越上限，ping 合并的再插，`EXPLAIN` 与 `EXPLAIN ANALYZE`。T10 写。）

### 4.4 补链与排干的一步

（T6：`webhook.relink` 与 `webhook.drain` 的参数，周期任务 7 → 8 行与三份启动名单。T7：`app.Drain.Work` 的答法、结束的各种、每一步必有进展、时间片（只有慢的尝试让出、每行之前看片）、事务③的令牌、落后从进程起来起算、行上的错、在途位的放还与报慢。T10 写。）

### 4.5 换上链

（T8：订阅者先插行后开链、ping 落成行与合并、worker 的四种答法与 `NextRetry`、两层在途上限与慢的标记、接线；删去的名字读者为 0；P2c 组合测试的改写；接线一级的五条变异重证；锁的扫查。T10 写。）

### 4.6 链的组合测试

（T9：spec §2.9 的组合测试——一个工作区与几个工作区的慢链两档下别的工作区在 3 秒之内、快而部分失败的接收端照它的吞吐、链只一条且不留行、令牌接上丢掉的任务且被接管的令牌不发、坏行不卡链、繁忙时按时间停用、等重试不挡、ping 插队与合并、落后太久即停用。T10 写。）

### 4.7 写入基准与 P2c 两个探针的重跑

（T2 之前两次，T10 之后与基线 `40e67537` 交替两对；P2c 的池的等待与自动停用两个探针在 P2d 上重跑，与 `SRc` §4.7 的两张表并列。T10 写。）

### 4.8 各 Task 的 RED、GREEN 与变异

T2–T9 的 RED、GREEN、变异（plan 的“性质与变异”，各带改的文件与失败处）与按领域的旧测试扫查（`t<N>-scan`）。（T10 写。）

## 5. 门禁、检查点与 CI

（检查点 0、T8 之后的本机三路（当场重算余量）、分支 CI 1、检查点 1 与分支 CI 2；照 `SRc` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRc` §5 的 P2c 最终分支 CI 47771573242 与 main CI 47775870642（同树）作本段的比较；以 `SRc` §5 的判别法分 runner 与代码；`TestPermissionMatrix` 的 CI 墙钟（`L/t12-matrix-wall.py`）。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T9 记新的顶层名、各自的桶与路（`tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`，`L/t9-buckets.md`）与墙钟；T8 之后与 T9 量完当场重算三路的余量（`L/t12-margin.py`，spec §2.11：过八成即停下报告）。T10 写。）

## 7. 交给 P3–P8 与收尾

（T10 写，照 spec §5：给 P3a、P4、P7b（README 照 P2d 之后的样子写）、P8 与 v0 之后；`SRc` §7 第 6 条交来的已知限制哪几条本段消掉、哪几条照实留下（spec §1、R5、R12）。）

## 8. 文档

- **T1**：`BS/app.go` 的 `wiring` 里 `proj` 与 `hooks` 两个字段照 `modules()` 的次序换位（`010858fb`，限定复审观察 4）；`SRc` 的状态行、§1 修复轮一行的第七个提交（6 个文件 +35 −24）与全 SHA、`:96`、`:147`、`:190`（次要 2 的 (a)、(e)、(b)）、§5 的三行、§7 第 9 条的半句与第 11 条（观察 3、1）、§9 的引言、第 1–3 条的几处（次要 2 的 (c)、(d)，观察 2，F7 的四张收据）与第 4–8 条；P2c spec 的状态行、`:202` 与 `:300` 各半句（次要 1）与 §4 的 A1–A15 勾选、各带出处；P2c plan 的抬头（步骤不勾）；`docs/v0/plane-diff.md:338` 的一个词（次要 1，744 行不变）；设计 `:519`、`:520`（行内改，769 行不变）；本记录的骨架。数都由 `t1-pc-numbers` 从 P2c 的归档原件重算（13 张 `fin-*` 收据，三路与 e2e 的日志逐个文件读，`ci-fin/`、`ci-main/` 的 `jobs.json` 与作业日志，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），合并的事实 `t1-merge-facts`，P2c spec 的 A1–A15 引的 157 个收据标签与台账文件 `t1-pc-labels-2` 核过都在；与 spec §2.1 第 4 项、`PR` 的“起草的核对”和原件没有不符。
- 其余（T10：差异清单二、四各一处，`D:520`，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段的 T1 回填。）
