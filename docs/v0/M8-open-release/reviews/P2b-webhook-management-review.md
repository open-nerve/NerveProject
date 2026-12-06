# M8 / P2b：Webhook 的管理（阶段记录）

> 状态：进行中（2026-12-06）。T1 已回填 P2a 的文档（P2a 阶段记录的状态行、`:8`、§3 的 T5 与 T7 各一处、§5 的最终分支 CI 与 main CI 两行、§7 第 9 条的半句、§8、§9 的引言与第 3–8 条，`triage_intake.go:61` 的引文写明 M7，P2a spec 的 §4、P2a plan 的抬头，设计 §14 的 P2a 一行），设计 `:450`、`:516` 照 spec §2.1 行内改，建本记录的骨架；phase 不改（P2a–P2c 共用 `M8/P2`）；默认套件此时 605 条、199 个文件（`t1-default-list`）。
>
> - **文档**：[P2b spec](../specs/P2b-webhook-management.md)、[P2b plan](../plans/P2b-webhook-management.md)，预检 [re-105](../../../reviews/re-105-M8P2b预检.md)（修正后可执行；重要 5 条、次要 13 条照主控的裁定改入，观察择廉者改，逐条见 re-105 §6）。
> - **基线与分支**：基线 main `43e2f6c1`（P2a 的合并，`43e2f6c11da50e2b29a5b35dd7e147ade1e7691f`，父 `4cb84640`、`2faee4f0`，树与分支头 `2faee4f0` 相同；main CI 47592263330 attempt 1 全绿），分支 `codex/m8-p2b`；spec 与 plan 的提交 `70a32f07`、`56be979b`（re-105 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2b-webhook-management/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T11 只写台账；T12（主控）照台账写 §1–§8，检查点 0、T10 之后的本机三路、分支 CI 1、检查点 1 与分支 CI 2 写 §5；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由 P2c 的 T1 回填（同 P2a 由本段的 T1 补记）。
> - **缩写**：同 spec。

## 1. 方法与范围

（T12 写。）照 `D:450` 与 spec §1：建 `webhook` 模块的管理一半——`webhooks` 表与运行角色的授权、六个管理接口、identity 的封存器与换密钥、`secret_available`、地址的规则与规范化、`outbound` 的固定拒绝表与 Webhook 实例的本机规则、配置 `webhook.allow_cidrs`、所有者与接管、权限矩阵、删工作区的连带与 60 天清理；第一个技术 Task（T2）在台账的契约副本上试 `webhooks:` 根。纯规则、存储与用例的测试先行（T3–T9 先 RED，再改，再 GREEN）；契约与接线（T10）以未接线的一次运行为 RED；组合测试（T11）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:363`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 605 条不变。

## 2. 设计条目 → Task

spec §1 的表：`D:450` 的条目 → 本段的做法、节与 Task、提交、验证（T12 写）。交接行 0 行（附录 A 去处为 P2b 的，`D:430`）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T12 写），起草与预检的一条照 re-105 §6（I1–I5、m1 与 o9、m3 的处置，主控核过的两处读法）。T1 先记一条：

- **T1**（`PR:59-74`）：
  - `MOD/issue/app/triage_intake.go` 的 `Execute` 说明按原宽度重折：文件的说明折在 80 列（P2a 修复轮的规矩），只 `:61` 由 64 列变为 76 列，没有越界，别的行不动（`t1-comment-only`、`t1-build`、`t1-lint-go`）。
  - P2a 的数都由 `t1-pa-numbers-2` 从 `PA` 的原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pa-boot-fin`、`t1-pa-boot-ci-fin`、`t1-pa-boot-ci-main`），与 spec §2.1 第 3 项、`PR` 起草时核过的值逐个相同，没有出入。
  - P2a spec 的 A1–A11 所引的收据由 `t1-pa-labels-2` 核过都在 `PA`（引 P2b 的一个在 `L`）。

## 4. 证据

（T12 照台账写。）

### 4.1 `webhooks:` 根的试验

T2 在 `L/probes/webhooks-root/` 的契约副本上（入库的文件不变，`t2-root-clean`、`-clean-after`）试五个工具：oapi-codegen 与 bodyshapegen（与仓库的生成物比）、redocly 的打包与 lint（前后命中的条目）、openapi-typescript 与 `tsc`、kin-openapi（`apitest` 的载入、`Validate`、`Operations()` 的个数）；别的六处读契约的各自结果；不过时 `D:200` 的退路（`t2-fallback-*`）。结论（用不用 `webhooks:` 根，模块文件与根各自要不要放）交 P2c、P3b（spec §5）。

### 4.2 出站与配置

T3：固定拒绝表八项（链路本地两段、阿里云、AWS 两项、GCP、Azure、`::/96`）先于白名单、嵌入的也查；与它重叠的白名单两个实例都构造即错；Webhook 实例的 `ExactLocal`；`Admit` 查每个候选、分出解析不出、尊重调用者的 `ctx`、不拨号；`zone_is_never_allowed` 的白名单 `::/0` → `2000::/3`。T4：`webhook.allow_cidrs` 的校验与三个 profile 的值。T2 的出站与配置测试名单（`t2-outbound`、`t2-config`）与 T3、T4 之后的并列。

### 4.3 封存器

T5：AES-256-GCM、HKDF 的 info 按 purpose、12 字节随机 nonce、附加数据是 Webhook 的 id、版本字节、`KeyID` 指纹；`Open` 在 identity 里做与测（P2c 用）；封存器与派生的 AEAD 密钥进 `TestKeysAndTheirMACsShowNoKey`。

### 4.4 表、清理与删除图

T7：`00055_webhook_webhooks.sql`、约束与索引的名字、运行角色的授权、sqlc；订阅者 13 → 14；`deleted_at` 的业务表两处 37 → 38、迁移 54 → 55；删除守卫、两个回滚（含 `TestWorkspaceDeletionSubscriberRollsBackFullCatalog` 经 `projectDeletionPublisher`）、清理目录、`TestPurgeScale`、清理守卫与清理演练，与 T2 的并列；e2e 的红窗口（R17，四条）由 T10 关上。

### 4.5 接口、权限与接管

T8–T11：六个用例的次序（判定 → 请求体 → `Admit` 在事务之外 → 工作区 `FOR SHARE`、Webhook `FOR UPDATE`、锁下再判定）与 `Store` 的两个写（`UpdateWebhook` 不碰密文与指纹）；契约、路由与 `apitest.Main` 的四个码；权限矩阵 9 行 54 格（与 T2 的格数差）；K1（密文、指纹、只此一次、PATCH 前后两列逐字节不变、日志里没有密钥）、K8 的管理一半（60 天）、K9 的建与改；接管的负例；链接预览在配置了 `webhook.allow_cidrs` 时仍拒那一段（接线一级）；e2e 的 `furnishWorkspace` 与 W3（API）的 `furnish` 各建一个 Webhook。

### 4.6 各 Task 的 RED、GREEN 与变异

T3–T11 的 RED、GREEN、变异（plan 的“性质与变异”，各带改的文件与失败处）与按领域的旧测试扫查（`t<N>-scan`）。

## 5. 门禁、检查点与 CI

（检查点 0、T10 之后的本机三路、分支 CI 1、检查点 1 与分支 CI 2；照 `SRa` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRa` §5 的 P2a 最终分支 CI 47589451673 与 main CI 47592263330（同树）作本段的比较；以 `SRa` §5 的判别法分 runner 与代码；`TestPermissionMatrix` 的 CI 墙钟（`L/t12-matrix-wall.py`）。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T11 记新的顶层名、各自的桶与路（`tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`）与墙钟；余量照 `SRa` §6 只记，估计在 P2c 之后照 `SRb` §6.1 的算法更新。T12 写。）

## 7. 交给 P2c–P8 与收尾

（T12 写，照 spec §5：给 P2c、P3a、P3b、P4、P7b、P8。）

## 8. 文档

- **T1**：P2a 阶段记录的状态行、`:8`、§3 的 T5（`:104`）与 T7（`:116`）各一处、§5 的作业表加最终分支 CI 与 main CI 两行（出处、映像两条各加一句）、§7 第 9 条的半句、§8（P2b 的 T1 回填一条）、§9 的引言与第 3–8 条；`MOD/issue/app/triage_intake.go:61` 的 “M7 P2a spec R6”（只动注释）；P2a spec 的状态行与 §4 的 A1–A11 勾选、各带出处，P2a plan 的抬头（步骤不勾）；设计 `:450`、`:515`、`:516`（行内改，766 行不变）；本记录的骨架。数都由 `t1-pa-numbers-2` 从 P2a 的归档原件重算，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读。
- 其余（T7 的 `docs/v0/plane-diff.md` 二·按表一行；T12 的三、四各一行、`D:256`、`D:516` 与本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（`fable`）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由 P2c 的 T1 回填。）
