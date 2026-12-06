# M8 / P2a：事件（阶段记录）

> 状态：已完成（2026-12-06）。合并 `43e2f6c1`（`--no-ff`），main CI 47592263330 attempt 1 全绿；10 个 Task，照 plan，不拆。T1–T9 做完：清理分页器只剩 `platform/purge` 一份（T3）；迭代、模块、项目的 created、updated、unarchived，迭代转移、分诊与接受、关联的一次发布（T4–T8）；订阅者的目录守卫、写入基准之后的两次与新测试的落路（T9）。T8 之后的本机三路与分支 CI 1（47573715338）全绿。T10 写了 4 行交接的处理结果与本记录的 §1–§8；检查点 1（`final.sh cp1` @ `72150352`，全合）与分支 CI 2（47580534540，全绿）已回填（§5）；整分支审查可合并（严重 0、重要 0、次要 3、观察 5），修复轮已做；限定复审可合并（严重 0、重要 0、次要 2、观察 3）；终检 `final.sh fin` @ `2faee4f0` 与最终分支 CI 47589451673 全过（§9）。§9 的第 3–8 条、§5 的最终分支 CI 与 main CI 两行与限定复审交来的几处由 P2b 的 T1 回填（2026-12-06）。默认套件 605 条、199 个文件（`t1-default-list`），本段不改。
>
> - **文档**：[P2a spec](../specs/P2a-events.md)、[P2a plan](../plans/P2a-events.md)，预检 [re-104](../../../reviews/re-104-M8P2a预检.md)（修正后可执行，修正已改入；T3 逐模块九个提交）。
> - **基线与分支**：基线 main `4cb84640`（P1b 的合并，`4cb84640df624effc753a2b7c49e795dc182812a`，父 `8b82bb37`、`0d1bedd4`；main CI 47542302914 attempt 1 全绿），分支 `codex/m8-p2a`；spec 与 plan 的提交 `e8ca54d5`、`888c1953`。
> - **台账**：`.superpowers/sdd/M8-P2a-events/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 R8 一条与 §8 的 T1；T2–T9 只写台账；T10（主控，Step 1–2 交写手）照台账写 §1–§8，检查点 1 与分支 CI 2 由主控回填 §5；整分支审查与修复轮写 §9 第 1、2 条；限定复审、终检、最终分支 CI、合并、main CI 与归档（§9 第 3–8 条）、§5 的最终分支 CI 与 main CI 两行，连同限定复审交来的几处（§3 的 T5、T7 各一处，§7 第 9 条），由 P2b 的 T1 照台账回填（同 P1b 由本段的 T1 补记）。
> - **缩写**：同 spec。

## 1. 方法与范围

- **范围**（spec §1，`D:449`）：先把七个模块逐字相同的清理分页器抽成一个（M6-M8-02、`D:238`），再照 `D` §6.1 加新的发布点，定下 `D:118` 交给本段的逐类型的变化清单（spec §2.2）；以测试钉住通知、导航、资产的订阅者不多做事；测写入基准前后。4 行交接各有“处理结果（M8/P2a）”（§2）；T1 回填了 P1b 留下的文档（§8）。
- **改了什么**：
  - 清理分页器（T3）：新包 `server/internal/platform/purge`（`Batch`、`Cursor`、`Page`、`Progress`、`Step`、`Purger`、`New`），是基线 issue 的 `app/purge.go` 的逐字搬移；七个模块（identity、issue、navigation、notification、planning、project、workspace）与 bootstrap 改用它，删了七份 `app/purge.go`、七份 `app/purge_test.go`、七份 `module_purge.go` 与 `bootstrap/purge_ports.go` 的七个转换器。asset 的清理另是一种，不并（§4.3）。
  - 迭代、模块（T4）：`planning.cycle_created`、`_updated`、`_unarchived` 与 `planning.module_created`、`_updated`、`_unarchived`；`domain.CycleChanges`、`domain.ModuleChanges`；建、改、归档、恢复共用一个造事件的帮手 `writeEvent`（原 `archiveEvent`，`app/archive_event.go` 改名为 `app/write_event.go`）。
  - 项目（T5）：`project.created`、`project.updated`、`project.unarchived`；`domain.ProjectChanges`（16 个字段）。
  - 迭代转移（T6）：一次 `PublishAll`，每个被移的工作项一个 `issue.updated`（变化 `cycles`）；转移端口由 issue 的 `New` 造（`Module.PlanningTransfer()`），`Provided` 不再有它；issue 的批发布者 `ArchiveEvents` 改名 `BatchEvents`；测试一侧造 issue 模块的入口拿合一接口 `issueEvents`、接上 `BatchEvents`。
  - 分诊与接受（T7）：接受之外的分诊发布一个 `issue.updated`（变化 `intake`）；接受经 `updateLocked` 的前置变化参数 `lead`，把 `intake` 放在更新核心那一个 `issue.updated` 的最前面。
  - 关联（T8）：一次请求的 N 个 `issue.relation_added` 由逐个 `Publish` 改为一次 `PublishAll`，每个事件不变；之前一个不改行为的提交把“一行动态转成一条变化”抽成 `activityChange`，更新、迭代转移、分诊三处共用（主控又把工作项归档的一处改用它）。
  - 订阅者（T9）：新的目录守卫 `TestTheAppsEventSubscribers`（`bootstrap/event_subscribers_test.go`），13 个订阅者逐格比，九个新类型不进任何一个。
  - 内部事件由 24 种到 33 种（planning 4 → 10，project 2 → 5）；订阅者仍是那 13 个。
- **不做**（spec §1）：
  - Webhook 的模块、表、契约、订阅者、外部目录与合并、投递（P2b、P2c）；本段不加订阅者。
  - 标签、工作区、成员的事件，迭代、模块删除时逐项的 `issue.updated`（`D:92` 的例外），迭代进度的冻结、模块链接、偏好、状态、标签、视图、收藏、成员的写与系统的连带，都不发布。
  - 接口、契约、迁移、依赖、`e2e/`、`web/`、CI 的预算、期限与作业结构：`4cb84640..0d11aca2` 在 `server/` 与 `docs/` 之外只改了 `tools/keywords.json:2` 的 phase（`t10-ci1-tree-outside-server`）。
  - 总体设计 `v0-design.md:437-438` 的事件一句（P8 的文档同步，§7）。产品没有用户看得见的变化，`docs/v0/frontend-changes.md` 与 spec §6 的差异清单都不动。
- **做法**：
  1. 事件的改动测试先行：单测与组合测试先 RED（没有这个函数、类型、字段，或没有事件），再改，再 GREEN。组合测试以探针订阅者在请求的事务里（`postgres.Tx(ctx)`）读这次写下的行；一格探针返回错误，请求失败、行不变。
  2. 分页器是纯搬移：以逐字等价（`t3-body-diff`）、测试集合不变（`t3-lists-compare`）、三项清理前后都过并逐项比（§4.3）代替测试先行。
  3. 每个守卫有能让它失败的变异（plan 的“性质与变异”）。“通知不多做事”的三个守卫另在基线上跑同一变异作对照（spec R9）：基线存活、改后被杀才算钉住（§4.2）。
  4. 旧测试的扫查：T4–T8 各按领域扫 bootstrap 的旧测试（spec §2.12 的词），T8 之后主控在本机跑一次三路（`mid-test-shard0`–`2`）；T4–T8 各以 `git grep -n -i` 找“publishes no”“publish none”“publishes nothing”“no event”，改写成了假话的说明。
  5. 每次检查经 `L/run-check.py` 留收据（exit、秒数、HEAD、`inputs_unchanged`）；变异经 `L/mutate.py`，都打印 `restored=yes`。探针放台账，拷进 worktree 跑、跑完删；每次提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
  6. 逐 Task 的审查由主控读每个 Task 的收据与 diff（P1a、P1b 的先例）；整分支的 fable 审查在 §9。
- **测试的数**：默认套件 605 条不变（`t1-default-list`、`cp0-build-e2e`；检查点 1 的 `cp1-default-list` 605）。bootstrap 的顶层测试 787 → 794，多 7 个、少 0 个（`t9-go-list`，§6）。单测多在 `planning`、`project` 的 domain 与 app、`issue/app`（§6）；七个 app 包里的 14 个分页器单测并成 `platform/purge` 的 2 个。
- **Task 数**：10 个，照 plan，不拆。T4 的新测试 450 行，在 re-104 o8 的 600 行之内（`PR:125`）。T3 是九个提交，主控另加一个（`5a135a8a`）；T8 是两个提交（帮手与关联），主控另加一个（`f781b795`）。
- **规模**：21 个提交（`e8ca54d5`..`0d11aca2`，含 spec、plan 与预检的修正、T1），`server/` 133 个文件 +2728 −2048，`docs/` 与 `tools/` 10 个文件 +771 −36（`t10-shortstat`，`--no-renames`）；其中 T3 的九个提交 65 个文件 +492 −1782。本段的这个文档提交（T10）不计在内。

| Task | 提交 | 内容 |
|---|---|---|
| 起草与预检 | `e8ca54d5`、`888c1953` | spec 与 plan；预检 re-104 与修正（10 个 Task，T3 逐模块九个提交） |
| T1 | `7632e449` | P1b 的回填；设计 `:265`、`:449`、`:451`、`:514`、`:515`；phase `M8/P2`；本记录的骨架 |
| T2 | 无 | 基线：787 个顶层名、54 个 Purge 测试、7 份副本、13 个订阅者、三项清理、写入基准两次、三个对照（`L/t2-*`） |
| 检查点 0（主控） | — | `gates.sh cp0` @ `7632e449`，九张收据全 0（§5） |
| T3 | `e9cddd59`、`c49a7962`、`8480dc35`、`b369ef33`、`f92888c7`、`7bfb47d2`、`3a7b8f73`、`02a2879a`、`5cb9cf1f`；主控 `5a135a8a` | `platform/purge`；七个模块逐个改用、删副本；bootstrap 删七个转换器；主控补回 navigation、notification 的 app 包的包注释 |
| T4 | `8d619dc9` | 迭代、模块的 created、updated、unarchived；`CycleChanges`、`ModuleChanges`；`writeEvent` |
| T5 | `ef0687f6` | 项目的 created、updated、unarchived；`ProjectChanges` |
| T6 | `1ab2e291` | 迭代转移一次 `PublishAll`；转移端口由 issue 的 `New` 造；`BatchEvents`；测试一侧的入口 |
| T7 | `62d0393a` | 分诊发布 `issue.updated`（`intake`）；接受的 `intake` 在状态之前 |
| T8 | `aaa32369`、`0c4ad486`；主控 `f781b795` | `activityChange`（行为不变）；关联的创建一次 `PublishAll`；主控把工作项归档的一处也改用 `activityChange` |
| 本机三路（主控） | — | `mid-test-shard0`–`2` @ `f781b795`，三张收据全 0（§5） |
| T9 | `0d11aca2` | 订阅者的目录守卫；写入基准之后两次；新测试的落路（`L/t9-bench.md`、`L/t9-buckets.md`） |
| 分支 CI 1（主控） | — | 47573715338 @ `0d11aca2` attempt 1，七个作业全绿（§5） |
| T10（主控，Step 1–2 交写手） | `72150352` | 4 行的处理结果；本记录 §1–§8；设计 `:515` |
| 检查点 1、分支 CI 2（主控） | 回填 `e9a75f83` | `final.sh cp1`、`cp1-default-list`、`cp1-e2e-scope`、`cp1-ci-scope`、`cp1-copies`；分支 CI 2（§5） |
| 整分支审查与修复轮（主控；修复轮交实现者） | `c170e087`、`e1e360db`、`08f7e514`；修复轮的文档提交 `2faee4f0` | 审查可合并；次要 1–3 全修，观察 1–5 照主控的 Ruling（§9） |

## 2. 行 → Task

“处理结果”一栏是 T10 之后的行号（原交接的条目在它上面）。`status` 不改，由收尾关。

| 行 | 处理结果（`HO8/`） | Task | 提交 | 结论 |
|---|---|---|---|---|
| M3-01* | `M3-closeout.md:15`（原条 `:14`，关闭条件今在 `:20`） | T5、T9、T10 | `ef0687f6`；`0d11aca2` | 继续（P2c）：项目一半的发布点本段完成；外部投递与“Webhook 的事件有接口版本的故事”在 P2c |
| M4-01* | `M4-closeout.md:35`（M8-01 的段末） | T4–T9、T10 | `8d619dc9`、`ef0687f6`、`1ab2e291`、`62d0393a`、`aaa32369`、`0c4ad486`、`f781b795`、`0d11aca2` | 继续（P2c）：在“第一个 Webhook producer/consumer 合入时”验收 |
| M6-02 | `M6-closeout.md:71`（M6-M8-02 的段末） | T2、T3、T10 | `e9cddd59`..`5cb9cf1f`、`5a135a8a` | 关闭 |
| M7-M8-09.1* | `M7-closeout.md:193`（第一条 `:192` 之下） | T3、T10 | `e9cddd59`..`5cb9cf1f` | 清理一半关闭；`deletedProjects` 一半已登记进 v0 之后（`D:436`、`:743`） |

- 四行的结论与 spec §1 表的“预期的结论”相同。M3-01*、M4-01* 写“继续（P2c）”（R11）：两行的验收都要投递，`D:449` 把它们记在 P2a 是因为发布点在这里；`D:451` 的 P2c 一行已由 T1 行内写明“另接 P2a 交来的 M3-01*、M4-01* 的验收”。
- M6-M8-02 的“何时验收”写的是三个模块，到本段副本已是七份，七个都改了；asset 另是一种，不并（spec R1）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，后者标“主控”，括号里是台账的行（`PR:`）。与 spec、plan 的出入逐个写在所在的 Task 下；spec、plan 是计划原文，不改。

- **起草与预检**（主控）：
  - 起草的裁定 R1–R12 写进 spec §3（`PR:27`），预检之后加 R13、R14（`PR:41`）。起草者照先例加的一项：T1 也把 P1b 的 spec 状态行、§4 与 plan 抬头改为已完成（`PR:28`）。
  - 预检 re-104 的处置（`PR:34`、`:39`）：I1 → `TestTwoTriagesOfAnIntakeItemSerialize` 列进 T7 与同改名单；I2 → 测试一侧造 issue 模块的入口与帮手列进 T6、T8，入口必须接上批发布者、有会失败的核；I3 → T3 的规模照实记 68 个文件，停线改为“多于 68 或出名单”，别的 Task 仍 50，能逐模块提交就逐模块；R8 维持（下一条）；次要全改（m1：各 Task 按领域扫旧测试、T8 之后本机三路），观察择廉者改、不改的写理由；T2 的对照 1 按子测试判。代价：spec、plan 多改几处。
  - 主控核过 re-104 §6 请核的三处（`PR:48`）：带 `events` 的 `newIssueRoute*` 恰三个；`bootstrap/purge_ports.go` 七个模块各有转换器，逐模块提交可行；T7 的领域扫查即 `t7-intake`。
- **R8 的 `change_seq` 0 → 1**（spec R8；预检 re-104 o1，主控 2026-12-06 维持，re-104 §6 第 4 条）：接受的那个 `issue.updated` 把 `intake` 的变化放在状态之前（`D:79`），状态那一条的位置由 0 变 1；通知写的行的 `change_seq` 随之由 0 变 1（`TestTriagingThroughTheApp` 的两处 `sending{…, 0, state}`，`BS/intake_triage_test.go:228`，T7 照改；探针 `t7-probe-events` 看到 bob 的 created、wanda 的 assigned 两条状态通知都是 1，`intake` 不出通知）。
  - 代价（re-104 o1 核过）：`change_seq` 在服务端只进写入与唯一索引（`MOD/notification/adapter/postgres/queries/notifications.sql:10-17`，`ON CONFLICT (event_id, change_seq, receiver_id)`）；收件箱按 `created_at`、`id` 排（`inbox.sql:22`）；`web/`、`api/` 不读它；e2e 只在 `e2e/fixtures/assert/intake.ts:62` 拿它排序，同一事件同一收件人只有一条。分发任务带着整个事件，升级之前排下的任务不受影响；订阅者做的事没有多：仍是一个任务、两条通知，任务参数多一条变化。
  - 不取的另一种：`intake` 放在末尾能保住 0、通知的行逐字不变，但违 `D:79` 的原话（“`intake` 的变化放在状态之前（与动态的次序一致）”），P2c 按事件顺序接起来的外部 `changes` 也会与动态的次序相反。
  - `D:265` 的总则“不改已有事件的形状”由 T1 行内加半句，指向这个例外（spec §2.1）。
- **T1**（`PR:54`、`:66`）：
  - spec §2.1 第 1 项写 main CI“最重的 web (1) 45.3%、e2e (1) 43.5%”；照各自的期限，七个作业里最重的是 server (0) 758 / 1500 = 50.5%，那两个是 web、e2e 里各自最重的。`SRb` §9 第 7 条照实列七个比例。
  - plan 引的 `SRb` 行号是基线的（§9 的待回填那时在 `:576-580`）。`:449` 的链照 `:447`、`:448` 的先例放在交付边界一格的末尾。
  - 另加的只读收据（`t1-pb-numbers-2`、`t1-pb-labels`、`t1-merge-tree-same` 等）；`t1-pb-numbers` exit 1 是台账脚本的语法错，没读任何原件。
- **T2**（`PR:85`）：
  - 另加两张只读收据给 T3 的“少 14”一个数：`t2-purge-guards-list` exit 1 是列名这一招的假象（只有 `-list` 时 http 适配器包的 `apitest.Main` 不算“收窄”，在什么都没跑之后核契约的问题码而失败），`-list-2` 加 `-run Purge`，选中 59 个。
  - 对照 1 的父测试末尾 `:388` 的总断言另报一条（re-104 m7 预言的那种），按子测试判不受影响。
  - 探针的 inserter 是 `jobInserter{}`；基准的证据目录照 Step 4 叫 `L/t2-bench-1/`、`-2/`。
- **T3**：
  - **实动 65 个文件**（写手，`PR:91`、`:107`、`:118`）：名单照 spec 的 68 个定（新 2、删 22、改 44），实动 65 个（改 41）。`asset_image_reference_races_test.go`、`asset_image_references_test.go`、`asset_image_retention_test.go` 只点名 asset 自己的类型与 `forAssetPurge`（名字与签名不变），是因名字进的名单，不必改；少于 68 不在停线里，不为凑数去改。`t3-files` 因此核“改的都在名单里、少的恰是这 3 个”。
  - bootstrap 测试里 7 处 `purge.Cursor{"issues", x}` 改为带键（类型从本包挪到别的包，`go vet` 的 composites 要键名），值不变，记为“改已有测试”（`PR:101-102`）。
  - 提交 7/9 的说明把受保护的两步写成“一步”，以 `--amend` 只改说明（树不变，未推送）：`032ce979` → `3a7b8f73`（`PR:98`）。
  - **包注释**（主控，`PR:121`）：navigation、notification 的 app 包唯一的包注释在被删的 `app/purge.go` 里。主控照别的模块的写法逐字放回各自 `app/ports.go` 的开头，另提交 `5a135a8a`（`t3-pkgdoc-build`、`t3-pkgdoc-lint` 0）。代价：越出 T3 的名单两个文件，各一行注释。
  - 四张 exit 1 的收据都是写手或台账脚本自己的错，改正后重跑过，不是清理的结果不同：`t3-navigation`（漏改三处 `navigation.PurgeCursor`）；`t3-files-list`（按行判类，漏掉 `app_serve.go:25`）；`t3-scale-compare`、`-2`（没遮住每次播种都新的令牌散列与按新 id 排的行）；`t3-drill-compare`（没遮住慢上传的随机字节）（`PR:90`、`:95`、`:111`、`:112`）。
- **T4**（`PR:158`；主控照收 `PR:161`）：
  - `t4-mut-noop` 照 plan 原样（`case !changed:` → `case false:`）编译不过（`declared and not used: changed`），收据留着、不计；以同义而能编译的 `case !changed && false:` 另跑 `t4-mut-noop-2`，被杀（`PR:147-148`）。
  - plan 写“与 `archive_event.go` 同处加造事件的帮手”：没有另加，把 `archiveEvent` 推广为 `writeEvent`（多一个可变的 `changes`），六个新发布点与两处归档共用，文件随之 `git mv` 为 `app/write_event.go`。读者：`archiveEvent` 2 → 0，`writeEvent` 的调用 6 处（`PR:155`、`:160` 的更正）。
  - 单测的事件测试放新文件 `app/write_events_test.go`（plan 许新文件）。
- **T5**：
  - **`project.updated` 在读回之后发布**（写手，`PR:173`；主控照收，`PR:195`）：spec §2.6 定变化为 `ProjectChanges(current, updated)`、点名 `update_project.go:68`、`:86` 两次读（同一事务），`:86` 就是读回；要在读回之前发布，只能另加一次读或在 domain 里重算封面绑定与规范化（都在库里），不取。发布仍在事务里、写之后、`Leave` 之前。spec R14 写 `updated()` “在写与绑定之后、读回之前多一行”，与此相抵，记为出入；`created()` 照字面。代价：无。
  - 造事件的帮手 `projectEvent` 放 `app/archive_project.go`（T5 的名单里没有新的 app 源文件），建、改、归档、恢复共用（写手，`PR:174`）；修复轮已挪到 `app/write_event.go`（§9 第 2 条）。
  - 假的 `fakeStore` 加 `columns` 与 `patched`（不这样，单测里两次读永远相同、测不到发布）；`TestArchiveProject` 的表加一列 `event`；`wantProjectArchive` 加 kind 参数；`TestIssueEventDirectory` 的 `t.Fatal` 文字随目录改（`PR:166-169`、`:193`）。
- **T6**（`PR:229`；主控照收 `PR:231`）：
  - `BatchEvents` 的说明只写 T6 时真接着它的两处（自动归档、迭代转移），关联的创建在 T8 接上时加（写手，`PR:207`）；T8 已加（`PR:282`），spec §2.7 的“注释写三处”从 T8 起成立。
  - 单测的假批发布者 `transferEvents` 不把 `PublishAll` 记进 `rows.calls`，另记发布时的写序列：旧的整条序列断言不改（写手，`PR:208`）。
  - 组合测试多一格“探针出错 → 500、三个工作项仍在 Sprint”（Review Focus 2；写手，`PR:209`）。
  - plan 引的 `MOD/issue/module.go` 行号是基线的（T3 之后各 +1）。
- **T7**：
  - **一行动态转成一条变化的帮手**（写手，`PR:262`；主控，`PR:269`）：写手在分诊里内联写，指出同一行已在 `updatedChanges` 与 `cycle_transfer.go`，那两个文件不在 T7 的名单。主控裁定 T8 先以一个不改行为的提交抽成一个帮手、三处都用（T8 的名单为此加三个文件）。代价：T8 多一个小提交。
  - `updateLocked` 的 `lead` 是末位的切片参数、不是可变参数：三个调用者都显式写出前置变化，更新与收集箱的编辑传 nil（写手，`PR:263`）。
  - 另加单测 `TestATriagePublishesAfterItsWrites`（拒绝与接受 × 发布者好、坏），钉“写之后、读回之前、出错即错”；“传 nil 时事件不变”由既有的 `TestIssueUpdatedEvent*` 等钉着（写手，`PR:264`）。
  - RED 跑两次：编译的 `t7-red-app` 与只加字段、不用它的行为 RED `t7-red-app-2`；改代码之后、改旧断言之前另跑 `t7-old-before-edit`，两个旧测试恰败在 plan 预计的三处（`PR:239`、`:241`）。另加变异 `t7-mut-ignore-error`（`PR:259`）。
  - **六个变异跑在改名之前的字节上**（写手 `PR:261`；整分支审查的观察 2）：`t7-mut-no-triage-event`、`-intake-last`、`-no-intake`、`-publish-first`、`-ignore-error`、`-notify-intake` 跑完之后，组合测试 `BS/intake_triage_events_test.go` 的探针里遮住内建 `new` 的局部变量 `old`、`new` 改名为 `from`、`to`，只改名、判据不变，之后重跑 `t7-events-2`、`t7-lint-go-2`、`t7-archtest`。输入快照里这个文件的 sha256 按收据的时刻从 `t7-red-app` 到 `t7-mut-ignore-error`（19 张）都是 `91fe2c5c6a…`，自 `t7-events-2` 起（3 张）是提交 `62d0393a` 的 `b3ff0d7a14…`；改名之前那一版的字节台账没有留，五份带组合测试的变异日志里的失败行（`:51`、`:84`、`:107`、`:120`）与提交的文件逐行对得上、报的话相同。不重跑。
- **T8**：
  - **帮手**（主控，`PR:272`）：先以 `aaa32369` 把“一行动态转成一条 `shared.Change`”抽成 `activityChange`，`updatedChanges`、迭代转移、分诊三处共用。写手另见 `archive_issue.go:115` 一处同形而不带 id 的（归档的动态本来没有 id），不在点名的三处，没动（`PR:275`）；主控收 T8 时把它也改用 `activityChange`，另提交 `f781b795`（`t8-archive-helper-app`、`-lint`、`-boot` 0，`PR:306`）。
  - 新单测放 `issue_hierarchy_events_test.go`：关联事件的单测与它的帮手都在那里，已有断言一个不动（写手，`PR:278`）。
  - **“四个旧测试”实为三个**（写手 `PR:298`；主控 `PR:306`）：re-104 I2 与 spec §2.7 说经模块路由建关联、钉住测试入口的旧测试有四个。`t8-mut-entry-nil-each` 逐个跑：只有 `TestTheWritesOnAWorkItemRunOnTheirTransactionsConnection`、`TestRelationEventsComposition`、`TestEachIssueWriteLocksItsProjectFirst` 三个 panic 在 `create_relations.go:104`（对空的 `Events` 调 `PublishAll`）。`issue_relation_locks_test.go` 的三个经世界的整个 app（生产的接线）建关联，或经入口的那一次在 `PublishAll` 之前被拒（422），钉不住入口。变异仍被杀。一次跑六个的 `t8-mut-entry-nil` 第一个 panic 即整个进程退出，所以另加逐个的 `-each`（`PR:297`）。
  - `t8-mut-fanout-first` 让 `TestNotificationsNameTheOtherEndsTheReaderReads` 败在 `:183`（Shelf 的 relates_to 没了），不是 spec 预计的 `:152`：Near 的 id 小，`sent[:1]` 留下的是它（`PR:295`）。
  - 组合测试比 plan 多两样：探针出错 → 500、From 没有关联一格；分发任务跑完之后 bob 的三条通知（`PR:304`）。
- **T9**：
  - 另加改方式的变异 `t9-mut-notify-mode`（通知的 `HandleAll` 改成 `Handle`）：主控的派工要求“改一个订阅者的方式”时守卫也失败，plan 只列了两个加类型的（写手，`PR:310`）。
  - **写入基准**（写手 `PR:317`；主控 `PR:326`）：照 spec §2.10 事先定的规则判——之后的两次都过三成才停。`t9-bench-1` 的 (i) p95 13.79 ms 过了 12.33 的线，`t9-bench-2` 是 10.21；(ii) 两次都在 7.92 之下；不停。主控派工写的“任一 p95 过线即停”比 spec 宽，以 spec 为准。旁证是噪声：13.79 来自 20 次里的两个离群（13.79、18.20，其次 10.10）；P2a 在 PATCH 的路上只加了 `slices.Concat(nil, …)`（T7），`issue.updated` 仍只有一个订阅者；P2a 没碰的 GET 也慢了。代价：不跑交替的基线对照；P2c 再测，P8 的发布前清单再量（§4.4、§7）。整分支审查的观察 1 之后，修复轮在合并之前与基线交替补跑了两对，两对都未过线（§4.4）。
  - `t9-go-list`、`t9-new-tests-json` 在提交之前跑（守卫文件未跟踪，收据的 HEAD 是 `f781b795`），树与提交后的相同（`PR:323`）。
- **T10**（写手）：
  - 写入基准的表放 §4.4（spec §2.10、§2.1 的骨架）；主控 `PR:326` 写的“SR §6 照录两次与离群”，§6 以一条指向 §4.4，不重抄。
  - 另加只读的 `t10-ci1-compare`（台账脚本 `L/t10-ci1-compare.py`，只读 `PB/ci-main`、`PB/ci-fin` 与 `L/ci-ci1` 的原件）、`t10-ci1-tree-outside-server`、`t10-shortstat`，给 §1 的规模、§5 的判别与 §6 的 CI 墙钟。
  - 台账 `PR:83`、`:87` 写检查点 0 “十张收据”，台账目录里 `cp0-*` 的收据是九张（`gates.sh` 的七项，Go 分三路），§5 照九张写。

## 4. 证据

### 4.1 逐类型的变化与各发布点

清单照 spec §2.2；下表的“探针所见”是组合测试与台账探针在请求的事务里拿到的事件。

| 事件 | 实体 | 变化（次序） | 发布点（都在写的事务里、写之后） | Task | 证据 |
|---|---|---|---|---|---|
| `planning.cycle_created`、`planning.module_created` | cycle、module | 无 | `CreateCycle` 之后；模块与成员写完之后 | T4 `8d619dc9` | `TestCycleWritesPublishTheirEvents`、`TestModuleWritesPublishTheirEvents`（`t4-events`） |
| `planning.cycle_updated` | cycle | `name`、`description`、`start_date`、`end_date`、`sort_order` 中改了的 | `UpdateCycle` 之后；不改的照旧在写之前返回 | T4 | 探针所见：Sprint → Sprint 2、`""` → Ship it、`start_date` nil → 30 天前、`end_date` nil → 20 天前；只改 `sort_order` 是 65535 → 12.5；`{}` 与 `{"name":"Sprint"}` 不发布 |
| `planning.module_updated` | module | `name`、`description`、`start_date`、`target_date`、`status`、`lead_id`、`member_ids`（先加后减，各按 id）、`sort_order` 中改了的 | 成员写完之后；不改的同上 | T4 | 探针所见：Auth → Auth 2、`""` → Sign in、两个日期、planned → completed、`lead_id` 只 id bob → alice、`member_ids` 加 alice、减 bob；只改 `sort_order` 一条 |
| `planning.cycle_unarchived`、`planning.module_unarchived` | cycle、module | 无 | 原来归档着、写了之后；没归档的照旧不写、不发布 | T4 | 归档、恢复、再恢复：一个 `_archived`、一个 `_unarchived`，再恢复没有事件 |
| `project.created` | project | 无 | `ApplyImageBindings` 之后、读回之前，时刻是这次写盖的 `at` | T5 `ef0687f6` | `TestProjectWritesPublishTheirEvents`（`t5-events`）；探针 `t5-probe-events`：project/Site、Acme、alice、时刻等于行的 `updated_at` |
| `project.updated` | project | 16 个可改字段中改了的，照 `Project` 读形状的次序 | 写与绑定、读回之后，`Leave` 之前（§3 的 T5）；变化为空不发布 | T5 | 探针：一次 PATCH 改 15 个字段，依次 `name`、`description`、`identifier` SITE → SITE2、`network` 2 → 0、`project_lead_id`、`default_assignee_id`（只 id）、五个开关 false → true、`archive_in` 0 → 3、`logo_props`（JSON 文本）、`timezone` UTC → Europe/Paris、`cover_builtin_id` nil → cover-03；`PATCH {}` 与改成原名都不发布，`updated_at` 照旧前进 |
| `project.unarchived` | project | 无 | 原来归档着才在写之后发布；没归档的照写、不发布 | T5 | 探针：归档、再归档（新时刻，照旧再发布 `project.archived`）、恢复（一个 `project.unarchived`）、再恢复（0 个，`updated_at` 前进） |
| `issue.updated`（迭代转移） | issue | 一条 `cycles`：Old/New 是离开、加入的迭代的名字，OldID/NewID 是它们的 id | `MarkChanged` 之后，一次 `PublishAll`，次序即移除答的次序；一个没移的不发布 | T6 `1ab2e291` | `TestATransferPublishesItsMovedWorkItemsAtOnce`（`t6-events`）；探针 `t6-probe-events`：批订阅者恰被调用一次、2 个事件、在事务里，各 `[cycles Sprint→Next id <sprint>→<next>]`、同一时刻；逐个的订阅者各 1 次；再转移答 0，两个订阅者都没被调用；冻结不发布 |
| `issue.updated`（分诊，接受之外） | issue | 一条 `intake`：Old/New 是生效的状态与新状态的名字，没有 id | `intake` 那一行动态写下之后、读回之前 | T7 `62d0393a` | `TestEachTriagePublishesItsIntakeChange`（`t7-events`）；探针 `t7-probe-events`：拒绝、暂缓、再次暂缓、取消暂缓、标重复各恰一个，`[intake pending→declined]`、`[pending→snoozed]`、`[snoozed→snoozed]`、`[snoozed→pending]`、`[pending→duplicate]`，不带 `snoozed_till`、不带重复的目标 |
| `issue.updated`（接受） | issue | 先一条 `intake`（`pending` 或 `snoozed` → `accepted`），再照更新核心 | 更新核心的 `InsertActivities` 之后、读回之前（同一个事件） | T7 | 探针：`[intake pending→accepted][state Triage→Backlog id <Triage>→<Backlog>]`，没有别的事件；两条状态通知的 `change_seq` 是 1（§3 的 R8） |
| `issue.relation_added`（创建） | issue_relation | 不变 | 一次请求先造 N 个、再一次 `PublishAll` | T8 `0c4ad486` | `TestRelatingThreeWorkItemsPublishesThemAtOnce`（`t8-events`）；探针前后 `t8-probe-before`、`-after`、`-compare`：三个事件遮去 id 与时刻逐行相同，批订阅者的调用由 `[1, 1, 1]` 个事件变为 `[3]`，逐个的订阅者 3 → 3 次，分发任务 3 → 3 个、各带它那一个事件，bob 的通知 5 → 5 条逐行相同 |

- **通用**：每个事件的工作区、项目是这个资源的，执行者是调用者，时刻是这次写盖的那一刻（探针在事务里读到的行的 `updated_at` 等于事件的时刻）。发布出错则写失败：每个发布点的组合测试有一格探针返回错误，请求 500、行不变；吞掉错误的变异（`t4`、`t5`、`t7-mut-ignore-error`）让这一格败。发布挪到写之前，探针读不到这次写下的行（`t4`、`t5`、`t7-mut-publish-first`）。
- **值的写法**照 spec §2.2：日期 `YYYY-MM-DD`，布尔 `true`、`false`，`network` 是 `0`、`2`，`sort_order` 照 `eventFloat`，`description` 存空串写指向空串的值，nil 只用于存的是 NULL 的；指向账户、资产的只填 OldID、NewID。字段名是读形状的键（R5）。
- **单测**：`TestCycleChanges`、`TestModuleChanges`（每个字段单改、几个一起、没有改动答 nil、日期清空为 nil、负责人设与清、成员加减的次序）、`TestProjectChanges`（23 格），各发布点的 use case 单测以假发布者核恰一个事件、形状、不改不发布、发布者出错则出错（§4.5）。
- **外部 `changes`** 由 P2c 照 spec §2.2 的八条从这些内部事件映射：迭代、模块的 `sort_order` 内部带着、外部不投（第 5 条，`D:118`）。

### 4.2 订阅者

**T2 的 13 个**（`t2-subscribers`，`L/t2-subscribers.txt`，注册次序；探针以 `Provide(nil…)` 的端口调用 `eventSubscribers(...)`）：

| # | 名字 | 方式 | 类型 |
|---|---|---|---|
| 1 | `issue_attachment_changes` | Handle | `asset.attachment_added`、`asset.attachment_deleted` |
| 2 | `crawl_on_link_change` | Handle | `issue.link_created`、`issue.link_updated` |
| 3 | `delete_rows_on_deletion` | Handle | `project.deleted`、`workspace.deleted` |
| 4 | `issue_membership_removals` | Handle | `planning.cycle_deleted`、`planning.module_deleted` |
| 5 | `planning_delete_rows_on_deletion` | Handle | `project.deleted`、`workspace.deleted` |
| 6 | `asset_rows_on_deletion` | Handle | `issue.deleted`、`issue.comment_deleted` |
| 7 | `asset_scope_on_deletion` | Handle | `project.deleted`、`workspace.deleted` |
| 8 | `forget_deleted_issue_notifications` | Handle | `issue.deleted` |
| 9 | `notification_delete_rows_on_deletion` | Handle | `project.deleted`、`workspace.deleted` |
| 10 | `notify_on_issue_events` | HandleAll | 14 种：`issue.created`、`.updated`、`.archived`、`.unarchived`、三种评论、三种链接、`issue.relation_added`、`_removed`、两种附件 |
| 11 | `navigation_delete_rows_on_deletion` | Handle | `project.deleted`、`workspace.deleted` |
| 12 | `navigation_favorite_cascades` | Handle | `planning.cycle_archived`、`_deleted`、`planning.module_archived`、`_deleted`、`project.archived` |
| 13 | `navigation_forget_deleted_issue_visits` | Handle | `issue.deleted` |

- **目录守卫**（T9，`0d11aca2`，`t9-catalog`、`t9-catalog-head`）：`TestTheAppsEventSubscribers` 两格——“the thirteen, in their order”照上表逐格比名字、方式与类型（连次序）；“none takes P2a's nine new types”核九个新类型都在 `eventTypes()` 里、不在任何订阅者的类型里。不起容器。三个变异都被杀：`t9-mut-nav-type`（导航的 `cascades` 加 `planning.cycle_updated`）→ 两格；`t9-mut-notify-type`（通知的 `EventTypes()` 加 `project.updated`）→ 两格；`t9-mut-notify-mode`（通知的 `HandleAll` 改 `Handle`）→ 表一格。
- **拿新事件的订阅者**：`issue.updated` 与 `issue.relation_added` 仍只有 `notify_on_issue_events` 拿；九个新类型没有订阅者。资产的两个订阅者只拿删除，不受本段影响。
- **“通知不多做事”的三个守卫**：同一变异在基线上存活、改后被杀（R9）：

| 守卫 | 变异（都改通知，经 `mutate.py`） | 基线的对照（T2） | 改后（T6–T8） |
|---|---|---|---|
| 转移不多发通知：`TestWorkItemWritesThatNotifyNoOne` 的 “the transfer of its cycle's” 一格 | `updatedFields` 加 `"cycles": true` | `t2-ctl-notify-cycles`：这一格 PASS（存活，转移不发布）；“its cycle” 一格 FAIL（变异是活的） | `t6-mut-notify-cycles`：这一格 FAIL（`:382` enqueued 1 fan-outs; want none，被杀） |
| 分诊不多发通知：`TestTriagingThroughTheApp` 的 “none of them notifies” 与接受一格 | `updatedFields` 加 `"intake": true` | `t2-ctl-notify-intake`：六格都 PASS（存活） | `t7-mut-notify-intake`：两格 FAIL（`:177` 5 个分发任务；`:227` 多一条 intake 的通知） |
| 关联的通知照旧：`TestNotificationsNameTheOtherEndsTheReaderReads` 与新的组合测试 | `fanout_events.go:35` 的 `sent` → `sent[:1]` | `t2-ctl-fanout-first`：PASS（存活，逐个发布时每次只有一个） | `t8-mut-fanout-first`：两者 FAIL（`:183`；新测试 `:148` 只排了 1 个分发任务） |

- 对照 1 照 spec §2.3 按 `-v` 的子测试判，父测试末尾 `:388` 的总断言不作判据。
- 通知的旧测试在改后照过：`t6-notify`（转移一格 PASS，`cycles` 不可通知）、`t7-triage`（六格 PASS，接受的两条 `Seq` 1）、`t8-notify`（断言没改）。

### 4.3 清理分页器

- **名单与提交**：`L/t3-files.txt` 68 行（新 2、删 22、改 44），与 spec §2.4 逐个对过（`t3-files-list-2`）；实动 65 个（新 2、删 22、改 41），都在名单里、状态相同，少的恰是 3 份只用 asset 类型的测试（`t3-files`、提交后的 `t3-files-head`；§3 的 T3）。九个提交照 spec §2.4 的切法：建包、七个模块各一、bootstrap，每一步编译、vet、它的测试都过（`t3-step1`、`t3-identity` … `t3-workspace`）。
- **逐字**：`t3-body-diff`（`L/t3-normalize.sh`）：基线 `4cb84640` 的七份 `app/purge.go`、`app/purge_test.go` 除包注释逐字相同；issue 的两份按整词改名之后与 `platform/purge` 的两份比，`purge.go` 只差包名与 7 行包注释，`purge_test.go` 只差包名一行；两个测试名两边各 1。`t3-archtest`、`t3-lint-go` 过；新包只引标准库。
- **读者**：之前（`t3-readers-before`）旧名命中 84 个文件，留下不动的四类 18 个；之后（`t3-readers-after`）旧名命中 26 个文件，都是留下的四类——asset 自己的、`postgres.PurgePage`（七个 adapter 以 `purge.Page(page)` 同形转换，re-104 o2）、配置的 `Cleanup.PurgeBatch` 与它的读者、名字含 `PurgeCursor` 的测试；`purgePageCursor`、`purgePageProgress`、七个 `for<模块>Purge` 与 `<模块>.PurgeCursor` 0 处。新名 238 处、37 个文件（之前 0）。
- **前后并列**（T2 在 `7632e449`，T3 在第 9 个提交之前的树，与 `5cb9cf1f` 相同）：

| 项 | T2 | T3 |
|---|---|---|
| `type PurgeStep struct` | `t2-copies` 7 处（exit 1，RED） | `t3-copies` 0 处 |
| bootstrap 的顶层名 | `t2-go-list` 787 | `t3-go-list` 787，逐行相同（`t3-lists-compare`） |
| 名字含 Purge 的测试 | 54（七个 app 包各 2） | 42 = 54 − 14 + `platform/purge` 的 2，app 包里一个不剩 |
| 守卫命令选中的顶层测试 | 59（`t2-purge-guards-list-2`） | 45（`t3-purge-guards-list`），少的 14 个在 `t3-purge-unit` |
| 清理守卫（`-run Purge` 的 bootstrap 与 `./internal/modules/...`） | `t2-purge-guards` 0，103.9 秒；bootstrap 75.431 s；有测试跑的 17 个包都 ok | `t3-purge-guards` 0，98.0 秒；bootstrap 68.773 s；10 个包都 ok（七个 app 包已无可跑） |
| `TestPurgeScale` | `t2-purge-scale` 0，35.9 秒（PASS 34.12s）；删 660048 行、运行 1 次、running 5.191 s、snoozes 0、errors 0 | `t3-purge-scale` 0，37.5 秒（PASS 35.61s）；660048 行、1 次、5.183 s；证据的 11 个 json 遮去随机值逐个相同，清理的表序 37 张相同（`t3-scale-compare-3`） |
| `TestFilesCleanupDrill` | `t2-files-drill` 0，77.8 秒；local 32.54s、s3 43.56s | `t3-files-drill` 0，80.3 秒；local 33.28s、s3 45.07s；两格的报告遮去随机值相同（`t3-drill-compare-2`）：day61 的 cleanup scanned 8、failed 1，purge 的一轮 scanned 41、deleted 39、blocked 2，pages 39 项 |

- `TestPurgeScale` 只一次运行，是因为 5.19 秒的删除碰不到 10 秒的预算（`run_budget` 10s、`PurgeBatch` 1000，`PR:84`）；前后同样。
- 变异：`t3-mut-no-advance` → `TestPurgeCursorResume`；`t3-mut-limit` → `TestPurgeCursorRejectsInvalidInput`；`t3-mut-drop-step`（issue 的 `Provide` 去掉 `issue_links` 一步）→ `TestPurgeCatalogCoversTablesAndIncomingKeys`（`:177` issue_links has 0 cleaners），另 `TestPurgeCatalogRejectsEachGap` 两格；搬移之后目录守卫仍看得见各模块的接线。

### 4.4 写入基准

`TestThePatchBenchmark`（`BS/issue_patch_benchmark_test.go:57`，`NERVE_MEASURE_SCALE=1`），本机，一次一个、没有别的容器套件（之前 testcontainers 为 0，再等 20 秒）。PATCH 的毫秒，p50 / p95 / 最大，每组 20 个（最近秩，p95 是第二大的）；(i) 每对之前等默认队列空、离上一个 PATCH 2 秒，(ii) M4 的连续两两一组。原表在 `L/t2-bench.md`、`L/t9-bench.md`，证据在 `L/t2-bench-1/` 等四个目录。

| 运行 | 树 | 收据（exit，秒） | (i) 安静 | (ii) 连续 | 安静的间隔（ms） |
|---|---|---|---|---|---|
| `t2-bench-1` | 之前 `7632e449` | 0，45.9（PASS 44.27s） | 7.21 / 8.82 / 11.56 | 4.24 / 5.08 / 7.65 | 2000–2001 |
| `t2-bench-2` | 之前 | 0，46.4（PASS 44.78s） | 8.49 / 9.48 / 9.73 | 4.16 / 6.09 / 8.48 | 2000–2001 |
| `t9-bench-1` | 之后 `f781b795` | 0，48.4（PASS 46.79s） | 9.36 / **13.79** / 18.20 | 4.92 / 6.28 / 8.23 | 2000–2002 |
| `t9-bench-2` | 之后 | 0，49.0（PASS 47.29s） | 9.25 / 10.21 / 10.37 | 4.11 / 7.14 / 8.56 | 2000–2002 |

- **线**（spec §2.10）：之前两次 p95 的较大者 (i) 9.48、(ii) 6.09，高三成是 12.33、7.92 毫秒；之后的两次在 (i) 或 (ii) 都越线才停。
- **判**：(i) 只有 `t9-bench-1` 越线（排序后末四个 9.81、10.10、13.79、18.20：两个离群），`t9-bench-2` 的 10.21 在线下、没有离群；(ii) 6.28、7.14 都在线下。条件不成立，不停（主控 `PR:326`，§3 的 T9）。
- **旁证**：同一次运行里 P2a 不碰的 GET，安静的 p50 / p95 之前 5.22 / 7.11、6.47 / 7.38，之后 6.12 / 7.48、6.53 / 7.49，也慢了一点。PATCH 的路上 P2a 只多 `updateLocked` 的 `lead`（更新传 nil，事件的变化成为 `slices.Concat(nil, …)`，T7）；`issue.updated` 的订阅者仍是那一个（§4.2）。R12：本段改的写（转移、分诊、关联、迭代、模块、项目）都不在这条路上，这一对数核的是本段没有碰到工作项的写的常路。
- 未取整的数与各次的关键行在两份原表里。P2c 再测一次（`D:451`），P8 的发布前清单再量（§7）。

**与基线交替的两对**（修复轮；整分支审查的观察 1：T2 与 T9 隔了三个小时，安静组的 p50 之后两次都高过之前两次，现有的数分不开噪声与代码。主控的 Ruling 照 spec §2.10 的“查”、re-104 o6）：基线是临时的分离 worktree（`4cb84640`，跑完即 `git worktree remove`），分支是 `08f7e514`（修复轮的代码提交之后，PATCH 的路与 `f781b795` 相同）；同一命令、同一机器，次序基线、分支、基线、分支，一个脚本依次跑，每次之前 testcontainers 为 0、再等 20 秒。四张收据都 exit 0、`inputs_unchanged`；基线两次的树由日志的关键行与 summary 的 `head`（`4cb84640`）为证（收据的 `head` 是 run-check 所在 worktree 的）。

| 运行 | 树 | 收据（exit，秒） | (i) 安静 | (ii) 连续 | 安静的间隔（ms） |
|---|---|---|---|---|---|
| `fx-bench-base-1` | 基线 `4cb84640` | 0，46.6（PASS 45.04s） | 8.67 / 9.71 / 13.01 | 4.70 / 6.28 / 8.13 | 2000–2002 |
| `fx-bench-branch-1` | 分支 `08f7e514` | 0，45.9（PASS 43.92s） | 9.13 / 9.90 / 10.84 | 4.35 / 7.55 / 8.44 | 2000–2002 |
| `fx-bench-base-2` | 基线 | 0，47.4（PASS 45.77s） | 8.83 / 9.92 / 10.90 | 4.38 / 6.68 / 7.82 | 2000–2002 |
| `fx-bench-branch-2` | 分支 | 0，46.8（PASS 45.04s） | 7.50 / 9.53 / 9.82 | 4.89 / 6.50 / 8.84 | 2000–2002 |

- **对内的比**（分支 / 同一对的基线，未取整的数）：p95 第 1 对 (i) 1.020、(ii) 1.202，第 2 对 (i) 0.961、(ii) 0.973；p50 第 1 对 (i) 1.053、(ii) 0.926，第 2 对 (i) 0.850、(ii) 1.115。
- **判**（主控的线：分支的 p95 两对都过同一对基线的三成即停）：(i) 两对都没过（+2.0%、−3.9%），(ii) 两对都没过（+20.2%、−2.7%），不停。
- **结论**：交替跑时，分支与基线的差在对与对之间正负都有，最大的一格是第 1 对 (ii) 的 p95 +20.2%，第 2 对同一格反是 −2.7%；安静组的 p50 第 1 对分支高 5.3%、第 2 对低 15.0%。基线自己两次之间 (i) 的最大值就差 13.01 对 10.90。T9 两次之后的安静 p50 都高过 T2 两次之前的，在同一时段交替跑时不再成立（分支一次高 5.3%、一次低 15.0%），归为时段的噪声。在这个精度上，P2a 在 PATCH 的常路上没有看得见的代价（R12）。

### 4.5 各 Task 的 RED、GREEN 与变异

“变异”一栏都 `restored=yes`；变异的命令多是“单测；组合”两段，日志末行 `unit=… composition=…` 分记退出码（T7 的五个以两者之和退出，故 exit 2）。“对照”是预期存活或另作说明的运行。

| Task | 守的性质 | RED | GREEN | 变异 → 失败处 | 对照 |
|---|---|---|---|---|---|
| T3 | 分页器只一份、逐字搬移、七个模块的清理照旧 | `t2-copies`（7 处） | `t3-step1`、七个模块各一（`t3-navigation-2` 等）、`t3-body-diff`、`t3-copies`、`t3-build`、`t3-purge-unit`、`t3-archtest`、`t3-lint-go`、`t3-lists-compare`、`t3-files`；`t3-purge-guards`、`-scale`、`-files-drill`（§4.3） | `t3-mut-no-advance` → `TestPurgeCursorResume`；`t3-mut-limit` → `TestPurgeCursorRejectsInvalidInput`；`t3-mut-drop-step` → `TestPurgeCatalogCoversTablesAndIncomingKeys` | — |
| T4 | 迭代、模块的六种事件与变化；不改、不恢复不发布；事务、回滚 | `t4-red-domain`（没有 `CycleChanges`）、`t4-red-app`（`Deps` 没有 `Events`）、`t4-red-events`（未声明的类型） | `t4-domain`、`-domain-all`、`-app`、`-app-named`（13）、`-events`、`-scan`（73）、`-route-helper`（7）、`-archtest`、`-events-final`、`-lint-go` | `t4-mut-no-publish` → `TestUpdateCycle`、`TestCycleAndModuleWritesPublish` 与组合；`-field` → `TestCycleChanges`；`-noop-2` → `TestAChangeOfNothingPublishesNothing`、`TestUpdateCycleChangesNothing` 与组合；`-publish-first` → 单测的序列与组合（`:47` 读到上一次写的行）；`-members` → `TestModuleChanges`；`-unarchive` → `TestUnarchiveCycle` 与组合；`-ignore-error` → 单测与组合的回滚格（200，want 500） | `t4-mut-noop`（照 plan 原样，编译不过，不计） |
| T5 | 项目的三种事件与变化；空改与恢复没归档的不发布；事务、回滚 | `t5-red-domain`、`-app`、`-events` | `t5-domain`（23 格）、`-domain-all`、`-app`、`-app-named`、`-events`、`-scan`（120：119 过、1 个照旧跳过）、`-events-wide`（43）、`-archtest`、`-lint-go`；探针 `t5-probe-events` | `t5-mut-field` → `TestProjectChanges` 与组合；`-noop-update` → `TestUpdateProject/nothing`、`TestAProjectWriteOfNothingPublishesNothing` 与组合；`-unarchive-noop` → `TestArchiveProject` 两格等与组合；`-ignore-error` → 单测与组合的回滚格；`-publish-first` → 单测的序列与组合（`:43`） | — |
| T6 | 转移一次发布、每个被移的一个；端口与入口 | `t6-red-app`（`NewCycleTransfers` 多一个参数）、`t6-red-events`（探针出错的一格 200，want 500） | `t6-app`、`-app-named`、`-events`、`-transfer`（11）、`-notify`（六格）、`-entry`（6）、`-scan`（52）、`-route-helper`（14）、`-entry-wide`（43）、`-lint-go`、`-archtest`；探针 `t6-probe-events`；读者 `t6-readers-before`、`-after`（`ArchiveEvents` 4 → 0） | `t6-mut-first-only` → 单测与组合（3 个里只交 1 个）；`-no-publish` → 单测与组合；`-notify-cycles` → 转移一格 | `t2-ctl-notify-cycles`：转移一格存活 |
| T7 | 分诊发布、接受的 `intake` 在前；通知只有位置变 | `t7-red-app`（`Deps` 没有 `Events`）、`t7-red-events`（200，want 500）、`t7-red-app-2`（行为：接受三格、九种情形、拒绝两格） | `t7-app`、`-events`、`-triage`（六格）、`-intake`（22）、`-triage-wide`（4）、`-events-2`、`-lint-go`、`-lint-go-2`、`-archtest`；探针 `t7-probe-events`；`t7-old-before-edit`（改旧断言之前恰败在预计的三处） | `t7-mut-no-triage-event`、`-intake-last`、`-no-intake`、`-publish-first`、`-ignore-error` → 单测与组合；`-notify-intake` → “none of them notifies”与接受一格 | `t2-ctl-notify-intake`：六格都过 |
| T8 | 关联一次发布、事件不变、通知照旧；测试入口接上批发布者 | `t8-red-app`（3 个事件在 0 次 `PublishAll` 里）、`t8-red-events`（探针被调用 3 次） | 帮手 `t8-helper-app`、`-boot`（38）、`-lint-go`；`t8-app`、`-app-named`（22）、`-events`、`-relations`（21）、`-entry`（6）、`-notify`、`-scan`（41 过、1 个照旧跳过）、`-lint-go`、`-archtest`；探针 `t8-probe-before`、`-after`、`-compare`；主控的 `t8-archive-helper-app`、`-lint`、`-boot` | `t8-mut-each`、`-first-only` → 单测与组合；`-fanout-first` → `TestNotificationsNameTheOtherEndsTheReaderReads`（`:183`）与组合（`:148`）；`-entry-nil` 与逐个的 `-each` → 三个旧测试 panic | `t2-ctl-fanout-first`：过 |
| T9 | 13 个订阅者与各自的类型；新类型不进已有的 | —（守卫一写就过，以变异代替 RED） | `t9-catalog`、`-catalog-head`、`-lint-go`、`-keywords` | `t9-mut-nav-type`、`-notify-type` → 两格；`-notify-mode` → 表一格 | — |

- **按领域的扫查**都过：`t4-scan` 73、`t5-scan` 120（119 过、1 跳）、`t6-scan` 52、`t7-intake` 22、`t8-scan` 41（1 跳）；跳过的都是 `NERVE_MEASURE_SCALE` 没设的 `TestTheAutoArchiveRoundWithAndWithoutNotifications`，与检查点 0 同。名字不含扫查词、却经同一条路由的另加了 `t4-route-helper`、`t6-route-helper`、`t6-entry-wide`、`t7-triage-wide`。
- **偶发与重跑**：本段本机没有因 README 的两种环境间歇（Go 回收器的端口、Docker 守护进程超时）重跑过。exit 非 0 而不是 RED、变异或对照的收据，都是写手的命令或台账脚本的错，改正后另起标签重跑（§3 的 T1、T2、T3）：`t1-pb-numbers`、`t2-purge-guards-list`、`t3-navigation`、`t3-files-list`、`t3-scale-compare`、`-2`、`t3-drill-compare`。T4、T6 各有一次开跑时 Docker 里还有自己上一套留下、回收器正在收的 2 个 testcontainers，之后每套之前都等到 0 再跑（`PR:151`、`:212`）。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `7632e449` | 九张收据全 0、`inputs_unchanged`：`cp0-gen-check` 6.1 秒、`cp0-lint-go` 2.8、`cp0-test-shard0` 378.3（bootstrap 247.209）、`cp0-test-shard1` 422.2（417.220）、`cp0-test-shard2` 455.1（450.061；200 + 272 + 315 = 787，三路没有 FAIL 行）、`cp0-lint-web` 5.4、`cp0-knip` 4.5、`cp0-test-web` 106.9（16 个任务，9 个缓存）、`cp0-build-e2e` 293.3（605 passed，4.8 分钟，无 flaky）。本段本机各路的比较基线 | 未推送 |
| 本机三路（主控，T8 之后、T9 之前，re-104 m1） | `f781b795` | 三张收据全 0、`inputs_unchanged`：`mid-test-shard0` 374.7 秒（bootstrap 244.599；200 个，196 过、4 跳）、`mid-test-shard1` 427.7（422.692；275 个，274 过、1 跳）、`mid-test-shard2` 464.0（458.547；318 个，314 过、4 跳）；共 793 = 787 + T4 2、T5 1、T6 1、T7 1、T8 1；没有 FAIL 行；跳过的都是要开关的规模与演练。以 `/usr/bin/grep -H` 逐个文件读 | — |
| T9 之后（主控） | `0d11aca2` | — | 分支 CI 1：47573715338 attempt 1，七个作业全绿，见下表 |
| 检查点 1（`final.sh cp1`，T10 的 Step 3） | `72150352` | 13 张收据全 0、`inputs_unchanged`：快核（`L/cp1-quick.sh`）`cp1-default-list` 605、`cp1-e2e-scope`、`cp1-ci-scope`、`cp1-copies`；门禁（`L/pages.txt` 为空，只跑门禁）`cp1-gen-check` 4.5 秒、`cp1-lint-go` 1.8、`cp1-test-shard0` 372.4（bootstrap 241.279）、`cp1-test-shard1` 429.1（423.858）、`cp1-test-shard2` 460.8（455.325；200 + 275 + 319 = 794，逐个文件读）、`cp1-lint-web` 3.2、`cp1-knip` 2.4、`cp1-test-web` 96.3（真跑）、`cp1-build-e2e` 276.1（605 passed） | 分支 CI 2：47580534540 attempt 1，七个作业全绿，见下表 |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是基线的同一棵树（`0d1bedd4` 与 `4cb84640` 同树），照抄 `SRb` §5，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47538861385（P1b 最终分支 CI，`0d1bedd4`） | 785 / 53 / 101 / 599 / 313.925，20261129.29.1 | 571 / 538 / 517.721，20261129.29.1 | 536 / 513 / 491.803，20261129.29.1 | 525 / 2 / 78 / 404 / 5 / 13，20261129.29.1 | 470 / 446，20261129.29.1 | 940 / 20 / 39 / 827，20261129.29.1 | 1216 / 23 / 49 / 1095，20261129.29.1 |
| 47542302914（P1b 合入后的 main，`4cb84640`，本段的基线） | 758 / 51 / 96 / 580 / 313.492，20261129.29.1 | 702 / 671 / 643.096，20261129.29.1 | 643 / 613 / 582.223，20261129.29.1 | 679 / 2 / 99 / 530 / 6 / 19，20261129.29.1 | 464 / 441，20261129.29.1 | 914 / 19 / 39 / 808，20261129.29.1 | 872 / 42 / 31 / 749，20261129.29.1 |
| 47573715338（本段分支 CI 1，T9 之后，`0d11aca2`） | 696 / 49 / 89 / 529 / 284.562，20261129.29.1 | 619 / 591 / 568.813，20261129.29.1 | 603 / 576 / 548.259，20261129.29.1 | 459 / 1 / 66 / 348 / 4 / 11，20261129.29.1 | 423 / 388，20261129.29.1 | 977 / 33 / 40 / 845，20261129.29.1 | 856 / 38 / 32 / 745，20261129.29.1 |
| 47580534540（本段分支 CI 2，检查点 1 之后，`72150352`） | 579 / 36 / 66 / 449 / 262.579，20261129.29.1 | 610 / 581 / 560.237，20261129.29.1 | 655 / 621 / 589.967，20261129.29.1 | 454 / 1 / 66 / 346 / 4 / 11，20261129.29.1 | 604 / 583，20261129.29.1 | 1141 / 22 / 52 / 1020，20261129.29.1 | 881 / 52 / 31 / 743，20261129.29.1 |
| 47589451673（本段最终分支 CI，修复轮之后，`2faee4f0`） | 602 / 37 / 69 / 458 / 266.246，20261129.29.1 | 574 / 548 / 525.686，20261129.29.1 | 535 / 498 / 477.059，20261129.29.1 | 462 / 1 / 67 / 353 / 4 / 11，20261129.29.1 | 485 / 461，20261129.29.1 | 894 / 46 / 33 / 761，20261129.29.1 | 1175 / 24 / 53 / 1056，20261129.29.1 |
| 47592263330（P2a 合入后的 main，`43e2f6c1`，与 `2faee4f0` 同树） | 602 / 36 / 68 / 459 / 266.586，20261129.29.1 | 731 / 702 / 672.205，20261129.29.1 | 609 / 576 / 545.562，20261129.29.1 | 461 / 2 / 66 / 352 / 4 / 11，20261129.29.1 | 425 / 391，20261129.29.1 | 860 / 44 / 33 / 744，20261129.29.1 | 1021 / 24 / 41 / 906，20261129.29.1 |

- **分支 CI 2**（主控，`ci2-fetch`）：三路 200 + 275 + 319 = 794，等于检查点 1；web 332 / 331；七个作业都在 20261129.29.1。占各自期限：server (0) 38.6%、(1) 40.7%（bootstrap 46.7%）、(2) 43.7%（49.2%）；web (1) 30.3%、(2) 40.3%；e2e (1) 54.3%、(2) 42.0%，都未过八成。web 两个作业的代码与基线相同（本段只改 server 与文档），web (2) 的 Unit 388 → 583 秒（分支 CI 1 → 2）只能是 runner；e2e (1) 977 → 1141 秒，两次之间只改了文档，E2E 845 → 1020、Build 40 → 52，同比例，也是 runner。

- **出处**：分支 CI 1 取自 `ci1-fetch`（`L/ci-fetch.sh`，`gh` 只读；原件 `L/ci-ci1/` 的 `jobs.json`、作业日志与 `summary.txt`），推送 2026-12-05T21:53:22Z（`PR:328`）；数由 `t10-ci1-compare` 从原件重算，与 `summary.txt` 相符。前两行是 `SRb` §5 的，`t10-ci1-compare` 照同一算法从 `PB/ci-fin/`、`PB/ci-main/` 的原件重算过。最终分支 CI 与 main CI 两行由 P2b 的 T1 回填，取自 `fin-ci-fetch`、`main-ci-fetch`（原件 `L/ci-fin/`、`L/ci-main/` 的 `jobs.json` 与作业日志），以 P2b 的 `t1-pa-numbers-2` 照同一算法重算；bootstrap 另以 `/usr/bin/grep -H` 逐个作业日志读过，作业与路以日志里的 `go-test-shard.sh "<k>"` 对应（P2b 的 `t1-pa-boot-ci-fin`、`t1-pa-boot-ci-main`）。秒数是作业与步骤起止之差的整秒；bootstrap 是日志里 `ok … internal/bootstrap` 一行；映像是日志里 “Image: ubuntu-24.04” 下一行的 `Version:`。
- **映像**：分支 CI 1 的七个作业都在 20261129.29.1，与基线的两次相同；之后的最终分支 CI 与 main CI 的 14 个作业也是。
- **核**（分支 CI 1，`ci1-fetch`、`ci1-matrix-wall`、`t10-ci1-compare`）：
  - 三路的“第 k 路（共 3 路，桶 …）”是 794 个中的 200 + 275 + 319，4 个 CPU，等于 `t9-go-list`；第 0 路的名单 cksum（`3772019140 7558`）与基线的相同，即第 0 路没有新测试；第 1、2 路的名单变了。顶层测试 196 过 4 跳、274 过 1 跳、315 过 4 跳，三路都没有 `--- FAIL`。
  - 7 个新测试都 PASS，墙钟与路见 §6（`t10-ci1-compare`：`=== RUN` 到 `--- PASS` 的时间戳差，与 Go 报的相同）。
  - 新的单测随 server 的其他包在第 0 路：`modules/planning/domain`、`planning/app`、`project/domain`、`project/app`、`issue/app`、`platform/purge` 各有 `ok` 行。
  - web (1) 332 个文件 / 3816 条；web (2) 331 / 3482，各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，与 P1b 的最终分支 CI 相同；web (2) 的四步 skipped。
  - lint 的档案缓存命中：没有下载一行，核对、解出两行在，不再存。
  - e2e 两片 308 passed（14.0 分钟）、302 passed（12.4 分钟），同 P1b 的条数。
  - `TestPermissionMatrix` 在 server (1)，墙钟 139.6 秒（Go 报告 1.60 秒，`ci1-matrix-wall`）；P1b 的三次是 105.2、107.0、183.2 秒。
- **比例与线**（分支 CI 1）：server (0) 46.4%（bootstrap 占 1200 秒的 23.7%）、server (1) 41.3%（47.4%）、server (2) 40.2%（45.7%）、web (1) 30.6%、web (2) 28.2%、e2e (1) 46.5%、e2e (2) 40.8%。最重的是 e2e (1)；没有一个作业过八成，也没有过七成五。

**判别法**（M7-M8-11.3，`SRb` §5；数取自 `t10-ci1-compare`）：

- **规则**：同一棵树、同一映像的两次，只比两次都不短于 30 秒的步；这些步的比相互之差（最大 / 最小 − 1）不到一成五，即是 runner；只有单测一步单独变长才是代码。短步只列不判；只有一个长步的作业判不了。
- **前提**：七个作业的映像都相同。树：`4cb84640..0d11aca2` 改了 `server/` 的代码与测试（§1 的规模）与文档，`server/` 与 `docs/` 之外只改 `tools/keywords.json:2` 的 phase（`t10-ci1-tree-outside-server`）。所以 web 两个作业跑的代码与基线相同，规则照用；server 与 e2e（构建并运行改过的 Go 服务）的树不同，算法照算，结论只写它能下的。
- **基线的 main CI → 分支 CI 1**（47542302914 → 47573715338）：

| 作业 | 作业秒（比） | 长步（比） | 短步（只列） | 算法的结果 |
|---|---|---|---|---|
| server (0) | 758 → 696（0.918） | Generated code 51 → 49（0.961）、Lint 96 → 89（0.927）、Test 580 → 529（0.912） | — | 相差 5.3%，同比例；bootstrap 313.492 → 284.562（0.908） |
| server (1) | 702 → 619（0.882） | Test 671 → 591（0.881） | — | 只一个长步，判不了；bootstrap 643.096 → 568.813（0.884） |
| server (2) | 643 → 603（0.938） | Test 613 → 576（0.940） | — | 只一个长步，判不了；bootstrap 582.223 → 548.259（0.942） |
| web (1) | 679 → 459（0.676） | Lint 99 → 66（0.667）、Unit 530 → 348（0.657） | Generated code 2 → 1、Unused code 6 → 4、Build 19 → 11 | 相差 1.5%，同比例：runner |
| web (2) | 464 → 423（0.912） | Unit 441 → 388（0.880） | — | 只一个长步；代码相同 |
| e2e (1) | 914 → 977（1.069） | Build 39 → 40（1.026）、E2E 808 → 845（1.046） | 装浏览器 19 → 33 | 相差 2.0%，同比例 |
| e2e (2) | 872 → 856（0.982） | Build 31 → 32（1.032）、E2E 749 → 745（0.995） | 装浏览器 42 → 38 | 相差 3.8%，同比例 |

- **P1b 的最终分支 CI → 分支 CI 1**（47538861385 → 47573715338，基线的另一次同树）：

| 作业 | 作业秒（比） | 长步（比） | 短步（只列） | 算法的结果 |
|---|---|---|---|---|
| server (0) | 785 → 696（0.887） | Generated code 53 → 49（0.925）、Lint 101 → 89（0.881）、Test 599 → 529（0.883） | — | 相差 4.9%，同比例；bootstrap 313.925 → 284.562（0.906） |
| server (1) | 571 → 619（1.084） | Test 538 → 591（1.099） | — | 只一个长步，判不了；bootstrap 517.721 → 568.813（1.099） |
| server (2) | 536 → 603（1.125） | Test 513 → 576（1.123） | — | 只一个长步，判不了；bootstrap 491.803 → 548.259（1.115） |
| web (1) | 525 → 459（0.874） | Lint 78 → 66（0.846）、Unit 404 → 348（0.861） | Generated code 2 → 1、Unused code 5 → 4、Build 13 → 11 | 相差 1.8%，同比例：runner |
| web (2) | 470 → 423（0.900） | Unit 446 → 388（0.870） | — | 只一个长步；代码相同 |
| e2e (1) | 940 → 977（1.039） | Build 39 → 40（1.026）、E2E 827 → 845（1.022） | 装浏览器 20 → 33 | 相差 0.4%，同比例 |
| e2e (2) | 1216 → 856（0.704） | Build 49 → 32（0.653）、E2E 1095 → 745（0.680） | 装浏览器 23 → 38 | 相差 4.2%，同比例 |

- **web**：代码相同，两对都同比例（相差 1.5%、1.8%），是 runner。基线 main CI 的 web (1) 679 秒落在慢的机器上（Lint 99 秒），分支 CI 1 是快的一端（66 秒）。
- **server (0)**：两对都同比例（相差 5.3%、4.9%），Test 没有单独变长；第 0 路没有新的 bootstrap 测试（名单 cksum 相同），新的单测都是毫秒级。算法能写的：本段的改动在第 0 路作业的这个精度上看不出来，作业快了约一成是 runner。
- **server (1)、(2)**：只有 Test 一个长步，判不了。能写的：基线同一棵树的两次之间，第 1 路 bootstrap 就差 24.2%（517.721 对 643.096），第 2 路差 18.4%（491.803 对 582.223），分支 CI 1 的 568.813、548.259 落在两者之间；本段 7 个新测试自己的 CI 墙钟是第 1 路 1.42 秒、第 2 路 1.01 秒（§6），不到 bootstrap 的 0.3%。改过的代码对旧测试的影响，这个算法分不出来。
- **e2e**：两对都同比例（相差 0.4–4.2%），E2E 没有单独变长。e2e (2) 1216 → 856 秒里 Build 0.653 与 E2E 0.680 同向同量，是 runner（P1b 最终分支 CI 那一片在慢的机器上）。e2e 的树含改过的 Go 服务，代码带来的增长若恰与 runner 同比例，算法看不出来；默认套件 605 条全过、条数不变。

## 6. 新测试的落路与余量

**新的顶层测试**（`t9-go-list` 对 `t2-go-list`：794 对 787，多 7、少 0；`L/t9-buckets.md`）。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；T4–T8 各报的桶由 T9 逐个重算，都相同。

| 测试（文件，Task） | 桶 | 路 | 本机：`t9-new-tests-json` | 本机：`mid-` 的 `-v` | 分支 CI 1 的 `-v` |
|---|---|---|---|---|---|
| `TestCycleWritesPublishTheirEvents`（`planning_events_test.go`，T4） | 89 | 2 | 0.17 | 0.15 | 0.29 |
| `TestModuleWritesPublishTheirEvents`（同上，T4） | 82 | 2 | 0.15 | 0.15 | 0.29 |
| `TestProjectWritesPublishTheirEvents`（`project_events_test.go`，T5） | 37 | 1 | 0.15 | 0.19 | 0.34 |
| `TestATransferPublishesItsMovedWorkItemsAtOnce`（`issue_transfer_events_test.go`，T6） | 91 | 2 | 0.32 | 0.21 | 0.43 |
| `TestEachTriagePublishesItsIntakeChange`（`intake_triage_events_test.go`，T7） | 55 | 1 | 1.34（含包内第一次起容器约 0.94） | 0.34 | 0.28 |
| `TestRelatingThreeWorkItemsPublishesThemAtOnce`（`issue_relation_publication_test.go`，T8） | 56 | 1 | 0.75 | 0.68 | 0.80 |
| `TestTheAppsEventSubscribers`（`event_subscribers_test.go`，T9） | 83 | 2 | 0.00（不起容器） | —（`mid-` 时还没写） | 0.00 |

（秒。）

- **每一路**：第 0 路没有新的 bootstrap 测试；第 1 路 3 个，CI 墙钟合计 1.42 秒；第 2 路 4 个，1.01 秒。三路的个数 200 / 275 / 319（`t9-go-list` 与分支 CI 1 的“中的 n 个”相同）。
- **单测**（不在 bootstrap，随 server 的其他包只在第 0 路）：`modules/planning/domain` 的 `TestCycleChanges`、`TestModuleChanges`；`planning/app` 的 `TestCycleAndModuleWritesPublish`、`TestAChangeOfNothingPublishesNothing`；`project/domain` 的 `TestProjectChanges`；`project/app` 的 `TestProjectWritesPublish`、`TestAProjectWriteOfNothingPublishesNothing`；`issue/app` 的 `TestATransferPublishesEachMovedWorkItemsUpdate`（T6）、`TestATriagePublishesAfterItsWrites`（T7）、`TestRelatingSeveralPublishesTheirEventsAtOnce`（T8）。`platform/purge` 的两个是搬来的，七份并成一份。分支 CI 1 上这六个包的 `ok` 行 0.002–0.435 秒（`platform/purge` 0.002，`issue/app` 0.435）。
- **本机三路**：`mid-` 对 `cp0` 的 bootstrap 是 244.599 对 247.209（−1.1%）、422.692 对 417.220（+1.3%）、458.547 对 450.061（+1.9%）；新测试在 `mid-` 的 `-v` 里第 1 路合计 1.21 秒、第 2 路 0.51 秒。
- **余量**：
  - 分支 CI 1 各作业都在各自期限的五成以下（最重 e2e (1) 46.5%），第 1 路 bootstrap 占 `go test` 期限的 47.4%（§5）。
  - 分支 CI 2 的 e2e (1) 是 1141 秒、35 分钟的 54.3%，是本段见过最重的一格，过了五成、未过八成；与分支 CI 1 之间只改了文档，E2E 845 → 1020、Build 40 → 52 同比例，是 runner（§5）。同一次第 2 路 bootstrap 589.967 秒，占 `go test` 期限的 49.2%。
  - `SRb` §6.1 估到 P8、慢 runner 的最大比值 68.5%（第 1 路 bootstrap）不重算：本段新的 bootstrap 测试在第 1、2 路各只加约 1.4、1.0 秒的 CI 墙钟。照 spec §2.10，估计在 P2c 之后照 `SRb` §6.1 的算法更新，本段只记（§7）。
  - 照 `SRb` §5 的判别，分支 CI 1 与基线两次的差都在 runner 的起伏里（§5）。
- **写入基准**（主控 `PR:326`）：之后的两次与离群照录在 §4.4：`t9-bench-1` 的 (i) p95 13.79 毫秒过线、来自两个离群，`t9-bench-2` 是 10.21；不停。修复轮与基线交替的两对也在 §4.4，两对都未过线。P2c 再测、P8 的发布前清单再量（§7）。

## 7. 交给 P2b–P8 与收尾

照 spec §5，加上台账里交出来的几件。每条写“去处”；标“建议”的由主控定。

**给 P2b**：

1. **Webhook 的 60 天清理用 `platform/purge`**（`purge.New`、`purge.Step`），不加第八份（`D:238`）；`TestPurgeCatalogCoversTablesAndIncomingKeys` 的表数 37 → 38 在 P2b（spec §5）。`postgres.PurgePage`（`PF/postgres/protected_purge.go:16`）与 `purge.Page` 同形而不并（platform 之间不互引，re-104 o2）：受保护的一步照七个 adapter 的写法以 `purge.Page(page)` 转。去处：P2b。
2. **本段合并之后的几项**：设计 §14 的 P2a 一行改“已完成”，本记录 §9 合并之后的几项（合并、main CI、归档）由 P2b 的 T1 回填（plan “之后”第 4 条）。去处：P2b 的 T1。

**给 P2c**：

3. **外部目录与映射**照 spec §2.2 的内部事件与外部 `changes` 的八条（§4.1）。同一份负载里，工作项的字段名是动态的词（`state`、`assignees`），迭代、模块、项目的是读形状的键（`lead_id`、`member_ids`，R5）；迭代、模块的 `sort_order` 内部事件带着、外部不投（第 5 条，`D:118`）。去处：P2c。
4. **Webhook 的订阅者**是批订阅者（`HandleAll`），在一次发布之内按受影响的工作项合并（`D:79`）；迭代转移与关联的一次 `PublishAll` 就是为它。加它时目录守卫 `bootstrap/event_subscribers_test.go` 的两格都要改：表里加一行（逐格比、少一行即失败，§4.2 的三个变异为证）；第二格“none takes P2a's nine new types”遍历全部订阅者，Webhook 的订阅者正要拿这九种，加上它这一格必红，届时照设计改写为“原有的 13 个不拿这九种”（整分支审查的观察 3）。去处：P2c。
5. **M4-01*、M3-01* 的验收**：M4 交接 M8-01 的“第一个 Webhook producer/consumer 合入时”与它列的覆盖面（kind/args 登记、提交/回滚、批量删除入口、系统 actor、权限信息泄漏边界、重试和重复投递），M3 交接 §1 的“Webhook 的事件有接口版本的故事”。两行的处理结果写“继续（P2c）”，由 P2c 关（R11，`D:451`）。去处：P2c。
6. **README 两件**（re-104 o4、o7）：同一份负载里字段名的两种来历（第 3 条）；接受之外的分诊不动工作项的 `updated_at`（只写收集箱的行与动态），`D` §3.2 教接收端“以 `data.updated_at` 比新旧”对这类事件不成立。去处：P2c。
7. **写入基准再测**（`D:451` 的 P2c 一行）：本段 `t9-bench-1` 的 (i) p95 13.79 毫秒过了 12.33 的线（两个离群），`t9-bench-2` 是 10.21，照 spec §2.10 不停（§4.4）。修复轮已在合并之前与基线交替跑了两对，两对都未过线，差在对与对之间正负都有（§4.4）。建议（主控定）：P2c 测时也与基线交替跑（re-104 o6 的做法），把噪声与代码分开；P8 的发布前清单再量一次（主控 `PR:326`）。去处：P2c、P8。
8. **server 三路的估计**：P2c 的投递全链与重试测试加完，照 `SRb` §6.1 的算法（`PB/t12-buckets.py` 的做法）以 CI 的 `-v` 墙钟更新估到 P8 的比值；本段只记（§6）。去处：P2c。

**给 P2–P8 各段**：

9. **记 CI**照 `SRb` §5 与本记录 §5：按作业、关键步骤与各自的映像，以判别法分 runner 与代码；新测试落哪一路由名字的桶与切点表定，不靠改名调路；新写的测试守 P1b spec §2.3 的日期规则（`SRb` §7 第 1–3 条，照旧）；代码里引本段的 spec 带 `M8`（M7 有同名的 P2b、P2c），一段说明里 M7、M8 的引文混排时，不带里程碑的条号也写全（限定复审次要 2，P2b 的 T1 补）。去处：各段。
10. **issue 的批发布者**：`issue.Deps.BatchEvents` 今天接自动归档、迭代转移、关联的创建三处（`MOD/issue/module.go` 的说明）；测试一侧造 issue 模块的入口拿合一接口 `issueEvents`（`BS/issue_events_test.go`），以后拿 `BatchEvents` 的 use case 经它造的路由自动接上。入口今天由三个旧测试与 `t8-mut-entry-nil` 钉住（§3 的 T8）。去处：各段（只记）。

**给 P8**：

11. **总体设计 `v0-design.md:437-438` 的事件一句**加上本段的九种（P8 的文档同步，`D:460` 的 P8 一行）。去处：P8。

**收尾**：

12. **四个交接文件的 `status`** 本段不改（各有别的条）。M6-M8-02 与 M7-M8-09 第一条的清理一半本段关闭，收尾以指针关；`deletedProjects` 一半随 `D:436` 的“拆出的余项”移入 `docs/v1/handoffs/M8-closeout.md`；M3-01*、M4-01* 在 P2c 关。去处：收尾。

## 8. 文档

- **T1**：P1b 阶段记录的状态行、`:8`、§1 的 Task 表加修复轮一行、§5 的作业表加最终分支 CI 与 main CI 两行（出处、映像两条各加一句）、§5 两处 12.4% 改 12.5%、§8（P2a 的 T1 回填一条、“没有改的”加缓存一句）、§9 的引言与第 3–8 条；`HO8/M7-closeout.md:234` 的 12.5% 与“分支 CI 1 → 2 照算”（行内，行数不变）；P1b spec 的状态行与 §4 的 A1–A14 勾选、各带出处，P1b plan 的抬头（步骤不勾）；设计 `:265`、`:449`、`:451`、`:514`、`:515`（行内改，766 行不变）；`tools/keywords.json:2` 的 phase 改为 `M8/P2`；本记录的骨架。数都由 `t1-pb-numbers-2` 从 P1b 的归档原件重算。
- **代码里的说明**（随各 Task 的提交）：T4 照四种说法改写 planning 的说明，`MOD/navigation/app/favorite_cascades.go:46` 只改 spec §2.5 许的一句（“它不订取消归档的事件，所以取消归档不带回收藏”）；T5–T8 同样改写各自变成假话的说明（转移、分诊、`BatchEvents` 的用途等）；主控 `5a135a8a` 补回 navigation、notification 的 app 包的包注释。
- **T10（本段的文档提交 `72150352`）**：
  - 4 行交接的“处理结果（M8/P2a）”：`HO8/M3-closeout.md:15`（`:14` 之下）、`M4-closeout.md:35`（M8-01 的段末）、`M6-closeout.md:71`（M6-M8-02 的段末）、`M7-closeout.md:193`（M7-M8-09 第一条之下）。`status` 不改。
  - 本记录的状态行与 §1–§8；§5 的检查点 1 与分支 CI 2 留作待回填。
  - 设计 §14 的 P2a 一行（`:515`）照进度改，仍是“进行中”；行内改，设计仍 766 行。
  - 行号：处理结果插在原条之下，其后的行号后移（`M3-closeout.md` 多 1 行、`M4-closeout.md` 多 7 行、`M6-closeout.md` 多 6 行、`M7-closeout.md` 多 1 行）。spec、plan、预检与台账引用的交接行号是基线 `4cb84640` 上的，P1b 记录引的是它那时的，都不改；本记录 §2 给的是 T10 之后的行号。
- **回填提交**（主控 `e9a75f83`，分支 CI 2 之后）：状态行、§1 的数与 Task 表、§5 的检查点 1 与分支 CI 2。
- **修复轮**（实现者，整分支审查之后；§9 第 2 条）：
  - 代码里的说明（`c170e087`）：`server/` 里本段新写的引文一律写“M8 P2a spec”（90 处、52 个文件，基线指 M7 的 112 行不动）；`activityChange` 的说明列出四种行。
  - 本记录：状态行；§1 的 Task 表写上 `72150352`、`e9a75f83`，加修复轮一行；§3 的 T7 加一条（观察 2）、T9 加一句；§4.4 加与基线交替的两对；§6 的余量加分支 CI 2、写入基准加一句；§7 第 4 条（观察 3）、第 7 条与第 8 条的路径（`PB/`）；本节 T10 之下的两条挪回原处，加回填提交与这一条；§9 的第 1、2 条。
  - 设计 §14 的 P2a 一行（`:515`）照进度改，仍是“进行中”；行内改，设计仍 766 行。
- **P2b 的 T1 回填**（2026-12-06，P2b 阶段记录 §8）：本记录的状态行、`:8`、§3 的 T5（`:104`，观察 1）与 T7（`:116`，观察 2，22 张 `t7-` 收据由 P2b 的 `t1-pa-t7` 重核）各一处、§5 的作业表加最终分支 CI 与 main CI 两行（出处与映像两条随之各加一句）、§7 第 9 条的半句（次要 2）、本节、§9 的引言与第 3–8 条；`MOD/issue/app/triage_intake.go:61` 的引文（次要 1，只动注释）；P2a spec 的状态行与 §4 的勾选、P2a plan 的抬头；设计 §14 的 P2a 一行（`:515`）。数都以 P2b 的 `t1-pa-numbers-2` 从归档的原件重算过，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pa-boot-*`）。
- **没有改的**：
  - spec、plan 的正文：§3 记下的出入（T3 的 65 个文件、T5 的读回之后、T8 的“四个”实为三个与 `:183`、T4 的 `t4-mut-noop` 等）照留，是计划原文；
  - `docs/v0/frontend-changes.md` 与 Plane 的差异清单：没有用户看得见的变化（spec §6）；
  - `v0-design.md:437-438`：P8 的文档同步（§7 第 11 条）。
- **检查**：`t10-doc-links`（`doc-links.py`）、`t10-keywords`（`node tools/keywords.mjs`），结果见台账。

## 9. 审查与集成

整分支审查与修复轮（第 1、2 条）在本段写；第 3–8 条由 P2b 的 T1 照 P2a 的台账（`progress.md:376-382`）、限定复审的原文（台账的 `review-limited.md`）、`fin-*` 的收据与日志、`L/ci-fin/`、`L/ci-main/` 的原件回填，数都由 P2b 的 `t1-pa-numbers-2` 从这些原件重算过，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读（`t1-pa-boot-fin`、`t1-pa-boot-ci-fin`、`t1-pa-boot-ci-main`）；P2a 的台账随归档保存（第 8 条）。

1. **整分支审查**（`fable`，只读，2026-12-06；范围 `4cb84640..e9a75f83`，23 个提交、144 个文件 +3661 −1922）：**可合并**，严重 0、重要 0、次要 3、观察 5。原文在台账的 `review-whole-branch.md`。
   - 次要 1：`server/` 里新注释引本段 spec 的 87 行写“P2a spec”，不带里程碑；基线上的 112 行“P2a spec”都指 M7 的 P2a，同号的节（§2.2、§2.5、§2.8、R7）会被读到另一份 spec 去。
   - 次要 2：`activityChange` 的说明只写 `issue.updated` 与三种行，`f781b795` 之后归档与取消归档也经它。
   - 次要 3：回填提交没有带到的几处：设计 `:515` 仍把检查点 1、分支 CI 2 列为待做；§8 的两条挂到了回填提交之下；§6 的余量只写分支 CI 1（分支 CI 2 的 e2e (1) 是 54.3%）；§7 第 8 条的 `t12-buckets.py` 在 `PB/`，不在 `L/`。
   - 观察 1：写入基准的判定站得住，但安静组的 p50 之后两次都高过之前两次，缺同一时段与基线交替的一对。观察 2：T7 的六个变异跑在组合测试改名之前的字节上。观察 3：目录守卫的第二格到 P2c 必然要改。观察 4：项目漏比一个字段时会静默不发布。观察 5：`projectEvent` 放在归档的文件里；`auto_archive.go:96` 照抄了一份“动态转成变化”的字面量。
   - 主控（台账的“Ruling（主控，修复轮）”）：次要全修；观察 1 在合并之前与基线交替跑两对，分支的 p95 两对都过基线三成即停下报告；观察 2、3 写进本记录；观察 4 加守卫，`Project` 与 `Cycle`、`Module` 同法；观察 5 两处都做（字面量与 `activityChange` 同义才换）。代价：一个修复轮与一轮限定复审。
   - 同时 `gates.sh rv-gate` @ `e9a75f83`：九张收据都 exit 0、`inputs_unchanged`——`rv-gate-gen-check` 4.4 秒、`-lint-go` 1.8、`-test-shard0` 381.3（bootstrap 248.810）、`-test-shard1` 434.7（429.660）、`-test-shard2` 464.2（458.857；200 + 275 + 319 = 794，三路都没有 `--- FAIL`；以 `/usr/bin/grep -H` 逐个文件读）、`-lint-web` 3.1、`-knip` 2.4、`-test-web` 96.8（16 个任务、9 个缓存）、`-build-e2e` 278.7（605 passed，4.6 分钟）。
2. **修复轮**（实现者，起点 `e9a75f83`；代码三个提交 `c170e087`、`e1e360db`、`08f7e514`，加修复轮的文档提交 `2faee4f0`；没有推送）：
   - 次要 1（`c170e087`）：名单只取 `4cb84640..e9a75f83` 在 `server/` 里新加的行——87 行写“P2a spec”，另 3 行把“(P2a”“; P2a”折在行末（`MOD/issue/app/cycle_transfer.go:59`、`MOD/issue/module.go:175`、`MOD/planning/app/update_cycle.go:44`），共 90 处、52 个文件，都改为“M8 P2a”；变宽而越过所在文件折行宽度（80 或 120 列，或文件里原有更宽的说明行）的，把末尾的词推到同段的下一行，“M8 P2a”不拆开（7 段重折）。核：改掉的 114 行都是本段新加的行；基线的 112 行仍在、逐字不变；其余 85 行都含“M8 P2a spec”，另 5 行以“M8 P2a”结尾、下一行接“spec”；去掉注释之后的代码前后相同。测试名“none takes P2a's nine new types”与说明里的“P2a adds nine event types”不是引 spec，不动。
   - 次要 2（同一提交）：`MOD/issue/app/issue_events.go:73-77` 的说明改为“its work item's event”，列出四种行（更新、迭代转移、分诊在 `issue.updated`，归档或取消归档在 `issue.archived`、`issue.unarchived`），各有 field。
   - 次要 3 与观察 2、3：本记录与设计 `:515`，见 §8 的修复轮一条。
   - 观察 4（`e1e360db`）：`MOD/project/domain/changes_fields_test.go`（`TestProjectChangesCoverEveryField`）与 `MOD/planning/domain/changes_fields_test.go`（`TestCycleChangesCoverEveryField`、`TestModuleChangesCoverEveryField`）以反射逐个取字段（本包的结构体字段如 `Cycle.Dates` 再取到 `Start`、`End`），单把它置成非零值：`*Changes(零值, 它)` 没有变化又不在排除表里、在排除表里却有变化、排除表点了不存在的字段，都失败；排除表每项一句理由。三个变异都被杀、`restored=yes`：`fx-mut-project-field`（`Project` 加一个字段，报 `Project.Dummy is neither compared nor excluded`；守卫说明改一句措辞之后在定稿的字节上重跑 `-2`，同样失败）、`fx-mut-cycle-drop-end`（`CycleChanges` 去掉 `end_date`，报 `Cycle.Dates.End`）、`fx-mut-module-field`（`Module` 加一个字段）。新测试在 domain 包里，随 server 的其他包在第 0 路。
   - 观察 5（`08f7e514`）：`projectEvent` 逐字搬到 `MOD/project/app/write_event.go`（读者：定义 1 处、调用 3 处，前后相同）；`MOD/issue/app/auto_archive.go:96` 的字面量与 `activityChange(domain.AutoArchiveActivity())` 逐字段相同（Old 与两个 id 都是 nil），改为 `activityChange(rows[i].Activity)`。
   - 观察 1：与基线交替的两对见 §4.4，两对都未过线，不停；临时 worktree 已删（`git worktree list` 只剩主目录与本 worktree）。
   - 检查（台账，标签都以 `fx-` 起头，都 exit 0、`inputs_unchanged`）：`fx-cite-build-vet`、`fx-cite-lint-go`；`fx-guard-domain`、`-domain-2`、`fx-guard-lint-go`、`-lint-go-2`、`fx-guard-keywords`；`fx-refactor-app`（project 与 issue 两模块的 vet 与全部测试）、`fx-refactor-boot`（bootstrap 名含 Archiv 或 Project 的 121 个：120 过、1 个要开关的规模测试照旧跳过）、`fx-refactor-lint-go`；`fx-bench-base-1`、`-branch-1`、`-base-2`、`-branch-2`；定稿上的 `fx-final-build-vet`、`fx-final-modules`（issue、planning、project 三模块的全部测试）、`fx-final-lint-go`、`fx-doc-links`、`fx-keywords`。
3. **限定复审**（没有参与修复轮的 `fable`，只读，2026-12-06；范围 `e9a75f83..2faee4f0`，4 个提交、58 个文件 +406 −139，P2b 的 `t1-limited-range`）：**可合并**，严重 0、重要 0、次要 2、观察 3。原文在台账的 `review-limited.md`。
   - 结论：修复轮照主控的 Ruling 做了，范围没有越出——90 处引注只动了本分支新加的行，基线上指 M7 的 112 行逐字未动，去掉注释之后 52 个文件的代码前后相同；字段守卫的三个变异都败在所守的那一句；`projectEvent` 是逐字搬移，`auto_archive.go` 改用 `activityChange` 与原字面量逐字段同义；交替的两对基准从样本重算相同，不停站得住，临时 worktree 已删；文档改到的数与收据、`L/ci-ci*/` 逐个相符。审查与 `final.sh fin` 并行，写作时只出了前四项。
   - 次要 1：`MOD/issue/app/triage_intake.go:60-61` 的 “(updateLocked, R6)” 夹在两处 “M8 P2a spec” 之间，照承前读成 M8 P2a 的 R6，它指的是 M7 P2a spec 的 R6。次要 2：Ruling 的 “P2b、P2c 照此”（代码里引本段的 spec 带 `M8`）没有落到入库的文档（§7 第 9 条）。观察 1：§3 的 T5 一条仍写 `projectEvent` 放在 `archive_project.go`（`:104`）。观察 2：§3 的 T7 一条，快照区间的终点写的不是时刻上最后的那一张（`:116`）。观察 3：字段守卫只看实体的字段、只展开一层同包的结构体，“比较了却在排除表里”与“排除表点了不存在的字段”两支没有变异；照 Ruling ④ 的设计，不算缺陷。
   - 主控（`progress.md:377`）：照 P1b 的先例本分支不再加提交，合并的 HEAD 即 `fin` 与最终分支 CI 的 HEAD `2faee4f0`；次要 1、2 与观察 1、2 交 P2b 的 T1；观察 3 照 Ruling ④ 不改。代价：P2b 的 T1 多几处回填。现已回填：`triage_intake.go:61` 改为 “M7 P2a spec R6)”（只动注释，这一段在原来的 80 列之内只改一行；`t1-comment-only`、`t1-build`、`t1-lint-go`），§7 第 9 条的半句，§3 的 T5、T7 各一处（22 张 `t7-` 收据由 `t1-pa-t7` 重核：前 19 张到 `t7-mut-ignore-error` 都是 `91fe2c5c6a…`，后 3 张是 `b3ff0d7a14…`），本节第 3–8 条（§8 的“P2b 的 T1 回填”）。
4. **终检** `final.sh fin` @ `2faee4f0` exit 0（2026-12-06T00:25:55Z 起，与限定复审并行；`L/pages.txt` 为空，只跑门禁）：九张收据都 exit 0、`inputs_unchanged`、HEAD `2faee4f0`——`fin-gen-check` 4.4 秒、`fin-lint-go` 1.7、`fin-test-shard0` 372.1（bootstrap 241.720）、`fin-test-shard1` 417.6（412.548）、`fin-test-shard2` 459.0（453.550；三路 200 + 275 + 319 = 794，顶层 196 过 4 跳、274 过 1 跳、315 过 4 跳，都没有 `--- FAIL`；以 `/usr/bin/grep -H` 逐个文件读）、`fin-lint-web` 3.1、`fin-knip` 2.4、`fin-test-web` 97.1（16 个任务、9 个缓存）、`fin-build-e2e` 277.8（605 passed，4.6 分钟）。
5. **最终分支 CI** 47589451673 @ `2faee4f0` attempt 1 全绿（推送 2026-12-06T00:45:21Z；`fin-ci-fetch`，原件 `L/ci-fin/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 602、(1) 574、(2) 535 秒，web (1) 462、(2) 485，e2e (1) 894、(2) 1175；占各自期限依次 40.1%、38.3%、35.7%，30.8%、32.3%，42.6%、56.0%，最重的是 e2e (2)，都在八成之下；三路的“中的 n 个”200 + 275 + 319 = 794、4 个 CPU，顶层同第 4 条、没有 `--- FAIL`；bootstrap 266.246 / 525.686 / 477.059 秒（第 1 路占 1200 秒的 43.8%；作业与路以各自日志里的 `go-test-shard.sh "<k>"` 对应）；web (1) 332 个文件 / 3816 条，web (2) 331 / 3482 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，与分支 CI 1 相同，web (2) 的四步 skipped；lint 的档案缓存命中（没有下载一行，核对、解出两行在）；e2e 两片 308 passed（12.6 分钟）、302 passed（17.5 分钟）。
6. **合并**：主目录 main 上 `git merge --no-ff`（`merge(M8/P2): 合入 P2a 事件`）= `43e2f6c1`（`43e2f6c11da50e2b29a5b35dd7e147ade1e7691f`，父 `4cb84640`、`2faee4f0`，树与 `2faee4f0` 相同 `388c5a2e…`，P2b 的 `t1-merge-tree-same`）；分支 `4cb84640..2faee4f0` 共 27 个提交、148 个文件 +3929 −1923（`t1-p2a-commits`、`t1-p2a-shortstat`）；2026-12-06T01:16:53Z 推送 main，远端 main 是 `43e2f6c1`（`t1-ls-remote-main`）。
7. **main CI** 47592263330 @ `43e2f6c1` attempt 1 全绿（`main-ci-fetch`，原件 `L/ci-main/`，七个作业的映像都是 20261129.29.1；各步见 §5 的表）：server (0) 602、(1) 731、(2) 609 秒，web (1) 461、(2) 425，e2e (1) 860、(2) 1021；占各自期限依次 40.1%、48.7%、40.6%，30.7%、28.3%，41.0%、48.6%，最重的是 server (1)，都在八成之下；三路 794、顶层同第 4 条、没有 `--- FAIL`；bootstrap 266.586 / 672.205 / 545.562 秒（第 1 路占 1200 秒的 56.0%）；web 332 / 3816 与 331 / 3482；lint 的档案缓存命中；e2e 两片 308 passed（12.4 分钟）、302 passed（15.1 分钟）。与最终分支 CI 同树（第 6 条），差的只能是 runner：server (0) 三个长步相差 3.0%、web (1) 1.2%、e2e (1) 4.5%、e2e (2) 10.9%，都同比例；第 1 路 Test 548 → 702 秒（1.281）、bootstrap 525.686 → 672.205（1.279），第 2 路 1.157、1.144，都只有一个长步、判别法判不了，树相同已排除代码。P2a 完成。
8. **归档**：`archive.py create` 到 `.superpowers/sdd/M8-P2a-integration-20261206`（清单的 `head` 是 `2faee4f0`，`source_unchanged`）；P2a 的 worktree 与本地分支已删，远端分支核过已含于 main 之后删除（P2b 的 `t1-p2a-cleanup`：`git worktree list` 里没有 P2a 的，本地与远端跟踪的 `codex/m8-p2a` 都没有，`2faee4f0` 是 main 的祖先；`t1-p2a-remote-gone`：远端没有 `codex/m8-p2a*`，同一写法认得出 `main`，`t1-ls-remote-glob`）。P2b 的 T1 再 `verify` 一次（`t1-pa-verify`）：2607 个文件、3471 个成员、没有清单之外的路径。
