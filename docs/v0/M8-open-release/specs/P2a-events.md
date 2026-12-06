# M8 / P2a：事件

> 状态：已完成（2026-12-06）：合并 `43e2f6c1`（`--no-ff`），main CI 47592263330 attempt 1 全绿；10 个 Task，照 plan，不拆；§4 的 A1–A11 已勾、各带出处；整审、修复轮、限定复审、终检与集成见[阶段记录](../reviews/P2a-events-review.md) §9（第 3–8 条由 P2b 的 T1 回填）。起草（2026-12-06）；预检 [re-104](../../../reviews/re-104-M8P2a预检.md) 结论“修正后可执行”（重要 3、次要 10、观察 10），修正已改入（2026-12-06，逐条见 re-104 §6）。基线 main `4cb84640`（P1b 的合并，`4cb84640df624effc753a2b7c49e795dc182812a`，父 `8b82bb37`、`0d1bedd4`），main CI 47542302914 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §3.1（`:54-95`）、§3.2（`:118` 把逐类型的变化清单交给本 spec）、§4.3（`:238`）、§6.1（`:260-265`）、§9（`:369`）、§12（`:443` 的段规、`:449` 的 P2a 一行、`:476`、`:486`）、§14（`:515`）、起草人的裁定（`:554`）与附录 A 去处为 P2a 的 4 行（`:656`、`:680`、`:708`、`:743`）。P1b 交来的在它的阶段记录 [SRb](../reviews/P1b-ci-structure-review.md) §7（`:491-537`）与归档台账 `PB`；起草时核过的事实与命令在 `PR` 的开头一节。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`PF` = `server/internal/platform`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P2a-events/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P2a-events-review.md`（T1 建）；`SRb` = P1b 阶段记录；`PB` = P1b 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1b-integration-20261206/payload/worktree/.superpowers/sdd/M8-P1b-ci-structure/`；“事件”指内部的 `shared.Event`，“外部事件”指 Webhook 的（`D` §3.1）。行号都是基线上的。

## 1. 目标与边界

P2a 是 M8 的第三个实现段、P2 的第一段（`D:449`）：先把七个模块逐字相同的清理分页器抽成一个（M6-M8-02、`D:238`），再照 `D` §6.1 加新的发布点——迭代、模块、项目的 created、updated、unarchived，迭代转移，分诊，接受带 `intake`，关联的一次发布——并定下 `D:118` 交给本 spec 的逐类型的变化清单（§2.2）。只加事件与变化；已有事件的形状除 §2.2 点名的不变；通知、导航、资产现有的订阅者不因此多做事。P2b 的 Webhook 清理用本段的分页器，P2c 的映射与投递照 §2.2 的清单。4 行交接（`D:449`）与它们的去处：

| 行 | 交接（`HO8/`） | 本段的做法 | 节 / Task | 预期的结论 |
|---|---|---|---|---|
| M3-01* | `M3-closeout.md:14`、`:19` | 项目的事件：`project.created`、`.updated`、`.unarchived`（已有 `.archived`、`.deleted`）；工作区、成员事件进 v0 之后（`D:436` 已登记） | §2.6 / T5、T10 | 继续：外部投递与“Webhook 的事件有接口版本的故事”（`:19` 的关闭条件）在 P2c；项目一半的发布点本段完成 |
| M4-01* | `M4-closeout.md:14-33` | 外部事件要的内部发布点（`D` §6.1）与逐类型的变化清单（§2.2）；`:31` 的“无变化不造事件”、空执行者照旧；标签事件进 v0 之后（`D:436`） | §2.2、§2.5–§2.9 / T4–T9、T10 | 继续：M8-01 的验收在“第一个 Webhook producer/consumer 合入时”（`:33`），即 P2c |
| M6-02 | `M6-closeout.md:64-69` | 共用的分页器 `PF/purge`，七个模块与 bootstrap 改用它，行为不变；`TestPurgeScale`、清理守卫与清理演练在前后都过 | §2.3、§2.4 / T2、T3 | 关闭 |
| M7-M8-09.1* | `M7-closeout.md:192` | 清理一半同上（七份 `app/purge.go` 一份不留；asset 另是一种，不并）；`deletedProjects` 的四份进 v0 之后（`D:436`） | §2.4 / T3、T10 | 清理一半关闭；另一半已在 v0 之后的清单 |

另：P1b 留下的文档由 T1 回填（§2.1，P1b 限定复审的观察 1、3、4 与主控的 Ruling，`PB/progress.md:461`）。M4-01* 与 M3-01* 的验收落在 P2c，`D:449` 却把两行记在 P2a：本段写“处理结果（M8/P2a）”与“继续（P2c）”，由 P2c 关（R11）。

**P2a 不做**：
- Webhook 的模块、表、契约、订阅者、外部目录与合并、投递（P2b、P2c）；本段不加订阅者。
- 标签、工作区、成员的事件；迭代/模块删除时逐项的 `issue.updated`（`D:92` 的例外，订阅者照旧不发布）；迭代进度的冻结、模块链接、偏好、状态、标签、视图、收藏、成员的写（`D:262-263`）；系统的连带——资产清理时摘下项目封面（`MOD/project/adapter/postgres/queries/images.sql:6-9`）、工作项编号的计数器——都不发布（`HO8/M4-closeout.md:31` 的“不因后台更新造事件”）。
- 已有事件的形状：除 §2.2 的接受一条，类型、实体、变化都不动；关联的创建只把 N 次发布并成一次，每个事件不变。
- 接口、契约、迁移、依赖、`e2e/`、`web/`；CI 的预算、期限与作业结构（要动的写成 §7 的问题）；总体设计 `v0-design.md:437-438` 的事件一句与差异清单（P8 的文档同步，§5）。

**P2a 之前 main 的样子**（起草时照代码核过，`PR` 的开头一节）：
- 事件 24 种（`BS/events.go:161-163` 合五个模块的目录）：issue 15 种（`MOD/issue/module_events.go:11-20`），planning 4 种（迭代、模块的 deleted、archived，`MOD/planning/module_events.go:12-14`），project 2 种（`project.archived`、`.deleted`，`MOD/project/module_events.go:7`），workspace 1 种，asset 2 种。
- 订阅者 13 个（`BS/events.go:171-175` 的次序：issue 4、planning 1、asset 2、notification 3、navigation 3），只有 `notify_on_issue_events` 是批订阅者（`MOD/notification/app/fanout_events.go:19-36`）。拿 `issue.updated`、`issue.relation_added` 的只有它；拿 planning、project 事件的是 issue 的 `issue_membership_removals`（两种 deleted）、各模块的 `*_delete_rows_on_deletion` 与 asset 的 `asset_scope_on_deletion`（`project.deleted`、`workspace.deleted`）与导航的 `navigation_favorite_cascades`（五种：迭代、模块的 deleted、archived 与 `project.archived`，`MOD/navigation/app/favorite_cascades.go:29-35`）。
- 迭代转移写动态、不发布（`MOD/issue/app/cycle_transfer.go:73-75`，“precedent NewMembershipRemovals”；planning 一侧的端口说明同，`MOD/planning/app/issue_transfer.go:20-23`）；转移端口在 issue 的 `Provide` 里造（`MOD/issue/module.go:100`），那时还没有 dispatcher。
- 分诊（接受之外）写 `intake` 一行动态、不发布（`MOD/issue/app/triage_intake.go:59-61`、`:94`）；接受经更新核心发布一个 `issue.updated`，只带状态的变化（`:97-99` → `MOD/issue/app/update_core.go:141-145`）。
- 关联的创建在循环里逐个 `Publish`（`MOD/issue/app/create_relations.go:98-103`），`CreateIssueRelationsDeps.Events` 是 `shared.EventPublisher`（`:27`）；issue 的 `Deps` 另有一个批发布者 `ArchiveEvents`，只给自动归档（`MOD/issue/module.go:173-176`、`:251`）。
- 迭代、模块、项目的创建与修改不发布；恢复（unarchive）不发布（`MOD/planning/app/archive_cycle.go:77-82`、`archive_module.go:73-78`、`MOD/project/app/archive_project.go:68-73`，说明见 `MOD/planning/domain/events.go:11-12`、`MOD/project/domain/events.go:6`）。
- 清理分页器：`MOD/{identity,issue,navigation,notification,planning,project,workspace}/app/purge.go` 七份除包注释外逐字相同（97–98 行），七份 `app/purge_test.go` 逐字相同（99 行，`TestPurgeCursorResume`、`TestPurgeCursorRejectsInvalidInput`），七份 `module_purge.go` 只做类型别名；`BS/purge_ports.go:16-91` 七个逐字同形的转换器；asset 的 `MOD/asset/app/purge.go` 另是一种（候选、事务、摘引用），经 `BS/asset_deletions.go:31` 转换；接线在 `BS/app_serve.go:25`。

**P2a 之后 main 的样子**：事件 33 种（planning 10、project 5）；订阅者仍是那 13 个，`BS` 有一格目录守卫钉住它们与各自的类型；迭代、模块、项目的创建、修改（真有改动时）与恢复（真恢复时）各在写的事务里发布一个事件，变化照 §2.2；迭代转移以一次 `PublishAll` 为每个被移的工作项发布一个 `issue.updated`（变化 `cycles`）；分诊发布 `issue.updated`（变化 `intake`），接受的那一个在状态之前多一条 `intake`；关联的创建一次 `PublishAll`；转移端口由 issue 的 `New` 造，issue 的批发布者改名 `BatchEvents`；清理分页器只有 `PF/purge` 一份；通知、导航、资产的订阅者没有多做事；写入基准前后的数在 `SR`；关键词的 phase 是 `M8/P2`；4 行各有“处理结果（M8/P2a）”；P1b 的文档回填完。

## 2. 交付合同

### 2.1 P1b 的回填、phase、阶段记录的骨架与台账（T1，主控，可派实现代理）

- **回填**（`PB/progress.md:459-468` 与 `PB/review-limited.md` 是原件；数都以 `PB` 的收据、`ci-fin/`、`ci-main/` 与 `archive.py verify` 重核，不照抄简报）：
  1. `SRb` §9（`:562-578`）的待回填：第 3 条限定复审（`fable`，范围 `58cf199c..0d1bedd4`，一个提交、9 个文件 +54 −35；可合并，严重 0、重要 0、次要 0、观察 4；主控的 Ruling：观察 1、3、4 交本段 T1，观察 2 是排版、不改）；第 4 条 `final.sh fin` @ `0d1bedd4`（17 张收据都 exit 0、`inputs_unchanged`；bootstrap 第 0/1/2 路 255.951 / 420.761 / 446.495 秒；`fin-build-e2e` 605 passed；m4-cleanup 340 / 170、m4-detail 88 / 44、m4-filters 44 / 22、m6-pages 90 / 45 全过，无 flaky）；第 5 条最终分支 CI 47538861385 @ `0d1bedd4` attempt 1 全绿（七个作业的秒数、映像都在 20261129.29.1、三路 200 + 272 + 315 = 787、bootstrap 313.925 / 517.721 / 491.803、web 两路的 vitest 数、lint 命中；合并之前再核分支保护：规则集为空，照 `SRb` §7 第 10 条转 P8，P6-3 不关）；第 6 条合并 `4cb84640`（`--no-ff`，父 `8b82bb37`、`0d1bedd4`，树与分支头相同）；第 7 条 main CI 47542302914 @ `4cb84640` attempt 1 全绿（七个作业的秒数，最重的 web (1) 45.3%、e2e (1) 43.5%，bootstrap 313.492 / 643.096 / 582.223 秒、第 1 路 53.6%；main 的 lint 档案缓存第一次未命中，下载、核对、解出三行，作业末存下）；加第 8 条归档 `.superpowers/sdd/M8-P1b-integration-20261206`（4733 个文件，T1 以 `archive.py verify` 重核，收据 `t1-pb-verify`）。§9 的引言、状态行（`:3`）与“谁写哪一节”（`:8`）随之改为“已完成”。
  2. `SRb` §1 的 Task 表（`:42-62`）加修复轮一行（`0d1bedd4`）；§5 的“各次 CI 的作业”表加最终分支 CI 与 main CI 两行（P1a 的先例：P1b spec §2.1 第 6 项），映像逐个写。
  3. 12.4% 改 12.5%：`HO8/M7-closeout.md:234`、`SRb:348`、`:356`（分支 CI 2 → 3 的 server (0) 三个长步 52 → 38、100 → 74、601 → 494 秒，比 0.7308、0.7400、0.8220，最大 / 最小 − 1 = 12.48%，以 `PB/ci-ci2/jobs.json`、`PB/ci-ci3/jobs.json` 重算；限定复审观察 1，`PB/review-limited.md:39-44`）；同一行的“本段两次分支 CI 照算”可顺手写成“分支 CI 1 → 2 照算”。行内改。
  4. `SRb` §8 的“没有改的”（`:555-557`）加一句：P1b spec `:138`、plan `:175` 的“缓存按分支隔离”与事实不符（运行读得到本分支与默认分支的缓存，修复轮已改 `ci.yml:48-49`、`HO8/M6-closeout.md:119` 与 §7 第 8 条），spec、plan 是计划原文，不改（观察 3）。
  5. `D:514`（§14 的 P1b 一行）改“已完成”：合并 `4cb84640`、main CI 47542302914、15 个 Task，链 `SRb`；P1b spec 的状态行与 §4 的 A1–A14 勾上并各带出处、P1b plan 抬头写已完成（P1a 的先例，P1b spec §2.1 第 7 项；简报没有点名这一项，起草者照先例加，预检可删）。
- **设计**：`D:449`（§12 的 P2a 一行）行末链本 spec、plan 与预检；`D:451`（P2c 一行）行内加半句“另接 P2a 交来的 M3-01*、M4-01* 的验收（P2a spec R11）”，§11 的行数（P2a 4、P2c 4）不改（re-104 m10）；`D:265` 的“不改已有事件的形状”之后行内加半句“接受的一条照 §3.1：`intake` 在前，状态的位置后移一位”（R8，re-104 o1）；`D:515` 照进度改。都是行内改，`D` 的行数不变（766）。
- **phase**：`tools/keywords.json:2` 由 `M8/P1` 改为 `M8/P2`（`D:443`：P2a–P2c 共用 `M8/P2`；三个例外的 `until` 是 `M9`、`M9`、`M8/closeout`，不到期）。前后各跑 `node tools/keywords.mjs`（`t1-keywords-before`、`t1-keywords`）。
- **`SR` 骨架**：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（4.1 逐类型的变化与各发布点、4.2 订阅者、4.3 清理分页器、4.4 写入基准、4.5 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI（`SRb` §5 的表与判别法）、§6 新测试的落路与余量、§7 交给 P2b–P8 与收尾、§8 文档、§9 审查与集成。
- **台账**：`L/implementer-brief.md` 起草者已改写为 P2a 的，T1 照预检的处置补改；`L/final.sh` 的抬头已改为 P2a 的（`L/pages.txt` 为空，只跑门禁，§2.12）；`pnpm install --frozen-lockfile`（`t1-install`）、`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2a-events/bin`（`t1-tools`，`L/gates.sh` 读这个目录）；默认套件 `--list` 为 605（`t1-default-list`）。

### 2.2 逐类型的变化清单（`D:118`；T4–T7 实现内部的一半，P2c 照它映射）

**内部事件**（本段加或改的；实体、工作区、项目、执行者与时刻照各自的写，见 §2.5–§2.9）：

| 事件 | 实体 | 变化（次序） |
|---|---|---|
| `planning.cycle_created`、`planning.module_created`、`project.created` | cycle、module、project | 无（Plane 建的外部事件也不带字段，`plane/apps/api/plane/bgtasks/webhook_task.py:481-494`） |
| `planning.cycle_unarchived`、`planning.module_unarchived`、`project.unarchived` | 同上 | 无（与已有的 archived 同形，`MOD/planning/app/archive_event.go:10-15`） |
| `planning.cycle_updated` | cycle | 改了的字段各一条，照 `Cycle` 读形状的次序：`name`、`description`、`start_date`、`end_date`、`sort_order` |
| `planning.module_updated` | module | 照 `Module` 读形状：`name`、`description`、`start_date`、`target_date`、`status`、`lead_id`、`member_ids`（加的每个账户一条，再减的每个一条，各按 id 次序，`domain.DiffMembers`）、`sort_order` |
| `project.updated` | project | 照 `Project` 读形状，只看 `ProjectUpdate` 的 16 个字段：`name`、`description`、`identifier`、`network`、`project_lead_id`、`default_assignee_id`、`cycle_view`、`module_view`、`issue_views_view`、`intake_view`、`guest_view_all_features`、`archive_in`、`logo_props`、`timezone`、`cover_image_asset_id`、`cover_builtin_id` |
| `issue.updated`（迭代转移） | issue | 一条 `cycles`：Old/New 是离开、加入的迭代的名字，OldID/NewID 是它们的 id——即 `domain.CycleMoved` 那一行动态，照 `updatedChanges` 把动态变成变化的写法（`MOD/issue/app/issue_events.go:62-66`） |
| `issue.updated`（分诊，接受之外） | issue | 一条 `intake`：Old/New 是生效的状态与新状态的名字（`domain.TriageActivity` 那一行，`MOD/issue/domain/intake.go:199-205`）；不带 `snoozed_till`、不带重复的目标（动态不写它，M7 P2a R7；它们在资源里）；再次暂缓（`snoozed` → `snoozed`，换一个时刻）时新旧相同，变的是资源里的 `snoozed_till`，照动态来，不是错 |
| `issue.updated`（接受） | issue | 先一条 `intake`（同上，`pending` 或 `snoozed` → `accepted`），再照更新核心（状态及其余），与动态的次序一致（`D:79`） |
| `issue.relation_added`（创建） | issue_relation | 不变（`issue_events.go:102-119`）；只是一次请求的 N 个在一次 `PublishAll` 里 |

值的写法：一行文本的值照存的写（日期 `YYYY-MM-DD`；布尔 `true`、`false`；整数十进制，`network` 是 `0`、`2`；`sort_order` 照 `eventFloat`，`issue_events.go:93`；`status` 是模块状态的名字；`logo_props` 是它的 JSON 文本）；nil 只用于存的是 NULL 的（日期、负责人、封面），`description` 存空串就写指向空串的值，不写 nil；工作项的事件照动态的写法、不在此列（动态的“没有值”多是空串，`MOD/issue/domain/activity.go:103`、`:203`）；指向账户、资产的字段（`lead_id`、`member_ids`、`project_lead_id`、`default_assignee_id`、`cover_image_asset_id`）只填 OldID、NewID。字段名就是这个资源读形状里的键（`api/modules/planning.yaml` 的 `Cycle`、`Module`，`api/modules/project.yaml` 的 `Project`），也就是改它的请求体的字段名（R5）。一次写没有改动就不发布（`HO8/M4-closeout.md:31`）。

**外部 `changes`**（P2c 照此从内部事件映射；`D` §3.2 的原则在这里落到每一类）：

1. 一条变化对应这次写对这个资源的一处改动：工作项是这次写下的一行动态，字段名即动态的 `field`；迭代、模块、项目没有动态，是改了的一个字段，字段名即上表。
2. 资源自己的一行文本的标量给 `old_value`、`new_value`：工作项的 `name`、`priority`、`start_date`、`target_date`、`intake`；链接的地址；迭代的 `name`、日期；模块的 `name`、日期、`status`；项目的 `name`、`identifier`、`network`、五个开关、`archive_in`、`timezone`、`cover_builtin_id`。
3. 指向别的资源的只给 `old_id`、`new_id`：工作项的 `state`、`parent`、`labels`、`assignees`、`cycles`、`modules`、关联的另一端、附件；模块的 `lead_id`、`member_ids`；项目的 `project_lead_id`、`default_assignee_id`、`cover_image_asset_id`。
4. 长文本与对象只给字段名：`description`（五类资源一律；工作项的是 HTML）、项目的 `logo_props`、评论的 `comment_html`；全文在 `data` 里。
5. 没有动态的不投：工作项的 `sort_order`、`mention`；迭代、模块的 `sort_order` 同此（`D:118`：“只改了 `sort_order` 的写不投”）。
6. created、deleted、archived、unarchived 不带变化：`data` 就是那一刻的资源或 `{id, project_id}`，类型就是那个变化（工作项的 archived、unarchived 的内部事件带 `archived_at` 那一行，值是 Plane 的 `manual_archive`、`archive`、`restore`，`MOD/issue/domain/activity.go:232-246`，外部不投它）。
7. 映射成 `issue.updated` 的连带：关联（`issue.relation_*`）在两端各一个，字段名是这一端读到的类型（`blocking`、`blocked_by`、`relates_to`、`duplicate`，动态第 20–23 行，`MOD/issue/domain/relation.go:122-136`），`new_id`（加）或 `old_id`（删）是另一端；链接（`issue.link_*`）是 `link`，值是地址（建只有新、删只有旧），只改标题的没有动态、不投；附件（`asset.attachment_*`）是 `attachment`，`new_id`（加）或 `old_id`（删）是附件的 id（`MOD/issue/domain/attachment_activity.go:6-10`）。
8. 一次写过了这些规则没有剩下的变化，就不投（`D` §3.3 的订阅者“没有要投的变化就什么都不做”）。

### 2.3 基线与检查点 0（T2，只出台账）

- **测试集合**：`t2-go-list`（`go test -list . ./internal/bootstrap` 的顶层名，应为 787）；`t2-purge-tests`（七个模块的 `app` 与 `adapter/postgres`、`BS` 里名字含 `Purge` 的测试，`L/t2-purge-tests.txt`）；`t2-copies`（`sh -c '! git grep -n "type PurgeStep struct" -- server/internal/modules'`，今天 7 处、exit 1，是 T3 的 RED）。
- **订阅者的目录**：台账的探针 `L/probes/zz_probe_subscribers_test.go` 拷进 `BS`，打印 `eventSubscribers(...)`（以零值或 `Provide(nil…)` 的端口，`BS/events_test.go:262` 的写法）每个订阅者的名字、`Handle` 或 `HandleAll`、类型，进 `L/t2-subscribers.txt`（`t2-subscribers`，应为 13 个）；跑完删。T9 的守卫照它写表。
- **清理**（都是一套容器，逐个跑）：`t2-purge-guards`（`cd server && go test -p=1 -count=1 -timeout=30m -run Purge ./internal/bootstrap ./internal/modules/...`：`BS` 的清理目录、编码、周期、迟删、续跑、运行角色、任务各格与各模块的清理测试，`TestPurgeScale` 在默认下跳过）；`t2-purge-scale`（`NERVE_PURGE_SCALE=1 NERVE_PURGE_SCALE_EVIDENCE=<L/t2-purge-scale-evidence> go test -p=1 -count=1 -timeout=30m -v -run '^TestPurgeScale$' ./internal/bootstrap`，`README.md:108` 的写法）；`t2-files-drill`（`NERVE_FILES_DRILL=1`，`-run '^TestFilesCleanupDrill$'`，local 与 s3 两格，每个模块的清理都走多页，`cleanup.purge_batch=2`）。记各自的秒数与关键行。
- **写入基准**（`D:265`，M7/P1b 的先例：M7 P1b spec R9、它的阶段记录 `:71-81`）：`TestThePatchBenchmark`（`BS/issue_patch_benchmark_test.go:57`，`NERVE_MEASURE_SCALE=1`、`NERVE_SCALE_EVIDENCE=<L/t2-bench-n>`）在基线的树上跑两次（`t2-bench-1`、`-2`），记 (i) 每次之前等队列空、(ii) 连续两组的 p50 / p95 / 最大，进 `L/t2-bench.md`。本段的树在 T3 之前与 main 相同（只多文档），不另建 worktree。
- **对照**（守卫在基线上是空转的，留作比较；都经 `mutate.py`，跑完还原）：`t2-ctl-notify-cycles`（`MOD/notification/domain/changes.go:170` 的 `updatedFields` 加 `"cycles": true`，跑 `-v -run '^TestWorkItemWritesThatNotifyNoOne$'`）→ 按子测试判：`-v` 的输出里 “the transfer of its cycle's” 一格 PASS（今天转移不发布）、“its cycle” 一格 FAIL；父测试末尾的总断言不作判据（那一格排进的分发任务是异步的，`sentNotifications` 连已软删的行一起读，`BS/notification_fanout_test.go:53-56`，末尾可能多报一条；re-104 m7）；`t2-ctl-notify-intake`（加 `"intake": true`，跑 `TestTriagingThroughTheApp`）→ 过（今天分诊不发布，接受的事件不带 `intake`）；`t2-ctl-fanout-first`（`MOD/notification/app/fanout_events.go:35` 的 `fanouts.Enqueue(ctx, sent)` 改为 `sent[:1]`，跑 `TestNotificationsNameTheOtherEndsTheReaderReads`）→ 过（今天每次发布一个关联事件）。T6–T8 的同一变异在改后都要失败。
- **检查点 0**（主控，T2 之后、T3 之前）：`sh L/gates.sh cp0`；记三路 bootstrap 的秒数与默认套件 605 passed，作本段本机各路的比较基线。

### 2.4 共用的清理分页器（M6-M8-02、M7-M8-09.1 的清理一半；T3）

- **规模与停线**（re-104 I3 的实数）：68 个文件——新 2（`PF/purge` 的两份）；删 22（七份 `app/purge.go`、七份 `app/purge_test.go`、七份 `module_purge.go`、`BS/purge_ports.go`）；改 44：七个模块 28（七份 `adapter/postgres/purge.go`、七个模块根、14 份清理测试，含 `MOD/identity/adapter/postgres/purge_scan_race_test.go`、`MOD/navigation/adapter/postgres/recent_visit_cap_test.go`、`MOD/planning/adapter/postgres/module_rows_test.go`、`store_test.go`），`BS` 的非测试 3（`purge.go`、`app_serve.go`、`asset_deletions.go`），`BS` 的测试 13（`asset_image_purge_child`、`asset_image_reference_races`、`asset_image_references`、`asset_image_retention_fixture`、`asset_image_retention`、`asset_purge`、`issue_delete_jobs`、`issue_delete_late_purge`、`issue_retention_sets`、`purge_integration`、`purge_resume`、`purge`、`purge_worker`，各为 `_test.go`）。T3 先以 `git grep -lw` 定下名单 `L/t3-files.txt`、与这 68 个逐个对过再动手；**停线**：动到的文件多于 68 个，或动到名单之外的文件，或某个模块要改行为才能过，即停下报告。别的 Task 照旧以 50 个文件为线。
- **提交的切法**（R1）：逐模块提交，每一步都能编译、它的测试都过——① 建 `PF/purge`（此时没有人用它）；② 七个模块各一步（identity、issue、navigation、notification、planning、project、workspace）：模块根与 adapter 改用 `purge`，删它的三份副本，`BS/purge_ports.go` 里它那一个转换器改为从 `purge` 的类型转，`BS` 测试里点名它的类型的随之改；③ bootstrap：`purgePageCursor`、`purgePageProgress` 换成 `purge` 的类型，删 `BS/purge_ports.go`，改 `app_serve.go`、`asset_deletions.go` 与余下的 `BS` 测试。共九个提交。中途停下时，当前这一步不提交，照实报告工作区的状态（已提交的各步留着）。
- **做法**（纯搬移，行为不变；R1）：
  - 新包 `PF/purge`：`purge.go` 是 `MOD/issue/app/purge.go` 的逐字搬移，类型去掉 `Purge` 前缀（`Batch`、`Cursor`、`Page`、`Progress`、`Step`、`Purger`、`New`，方法 `Tables`、`ProtectedTables`、`Page` 照旧），加包注释写来历（M6-M8-02、M7-M8-09.1，七个模块的单语句分页清理共用，asset 不用）；`purge_test.go` 是 `app/purge_test.go` 的逐字搬移（同名的两个测试，只改类型名）。只引标准库（`archtest` 的“platform 不引 modules、bootstrap、shared，platform 之间不互引”）。
  - 七个模块：删 `app/purge.go`、`app/purge_test.go`、`module_purge.go`；`adapter/postgres/purge.go` 与它们的测试（含四份 `purge_pages_test.go` 的 `purgeAll` 助手）改用 `purge.Batch`、`purge.Page`、`purge.Cursor`、`*purge.Purger`；模块根的 `Provide` 以 `purge.New([]purge.Step{…})` 造，`Provided.Purger` 是 `*purge.Purger`。各模块的步骤表、次序、`Protected` 一个不改。
  - bootstrap：`purgePageCursor`、`purgePageProgress` 换成 `purge.Cursor`、`purge.Progress`，`Purger` 接口照旧一个方法；删 `BS/purge_ports.go` 的七个转换器（整个文件）；`BS/app_serve.go:25` 直接交七个模块的 `Purger`；asset 的转换器（`BS/asset_deletions.go:31`）改为转成 `purge` 的类型，asset 自己的 `app/purge.go` 不动（它的 app 层不能引 platform，且协议不同）。
  - 名字的读者：搬移前后各 `git grep -nw` 一次旧名与新名（`PurgeCursor`、`PurgeProgress`、`PurgeStep`、`PurgeBatch`、`PurgePage`、`NewPurger`、`purgePageCursor`、`purgePageProgress`、`for*Purge`），写台账。之后留下的是四类，都不是副本：asset 自己的；`PF/postgres/protected_purge.go:16` 的 `postgres.PurgePage`（七个 adapter 仍用它；platform 之间不许互引，它与 `purge.Page` 同形而不并，属已知，re-104 o2）；配置的 `Cleanup.PurgeBatch`（`PF/config/config.go:171` 与它的读者）；`BS` 里名字含 `PurgeCursor` 的五个测试（`TestPurgeCursorOutputCodec` 等）。
  - `purge` 这个包名与三处局部变量同名（`BS/app_serve.go:25`、`BS/issue_retention_sets_test.go:99`、`MOD/navigation/adapter/postgres/recent_visit_cap_test.go:262`）：照作用域都能编译，局部变量不改名；编译不过才给引入起别名。
- **证明**：
  - **等价**：`t3-body-diff`：`L/t3-normalize.sh` 把基线的 `MOD/issue/app/purge.go`、`purge_test.go` 照改名的表**按整词**替换之后（只换独立成词的 `PurgeCursor` 等；脚本断言 `TestPurgeCursorResume`、`TestPurgeCursorRejectsInvalidInput` 两个名字不变），与 `PF/purge/purge.go`、`purge_test.go` 比，只差包名、包注释与引入；同一脚本核七份旧文件今天逐字相同（除包注释）。
  - **测试集合**：`t3-purge-tests` 与 `t2-purge-tests` 比：两个分页器测试在 `PF/purge` 恰出现一次、七个 `app` 包里没有了，其余名字一个不少；`t3-go-list` 与 `t2-go-list` 相同（787）。`t3-purge-guards` 与 `t2-purge-guards` 同命令，测试数少 14（七个 `app` 包各两个，已不在它扫的包里），那 2 个在 `t3-purge-unit`。
  - **RED/GREEN**：`t2-copies` exit 1（7 处）→ `t3-copies` exit 0。`t3-purge-unit`（`go test ./internal/platform/purge`）、`t3-archtest`（`go test ./internal/archtest`）、`t3-purge-guards`（同 `t2-purge-guards` 的命令）、`t3-purge-scale`、`t3-files-drill` 都过，与 T2 的收据并列（秒数、`TestPurgeScale` 的删除行数与运行次数）；`t3-lint-go`。前后任一项结果不同即停下查，不重跑了事。
  - **变异**：`t3-mut-no-advance`（`PF/purge/purge.go` 的 `if page.Scanned == 0 {` 改为 `if page.Scanned < 0 {`）→ `TestPurgeCursorResume` 失败；`t3-mut-limit`（`limit < 1 ||` 改为 `limit < 0 ||`）→ `TestPurgeCursorRejectsInvalidInput` 失败；`t3-mut-drop-step`（`MOD/issue/module.go` 的 `Provide` 去掉 `issue_links` 一步）→ `TestPurgeCatalogCoversTablesAndIncomingKeys` 失败（搬移之后目录守卫仍看得见各模块的接线；若它不败，台账写明，换一个能让目录守卫失败的、去掉一步的变异）。

### 2.5 迭代、模块的事件（`D:262`；T4）

- **类型**：`MOD/planning/domain/events.go` 加 `EventCycleCreated`、`EventCycleUpdated`、`EventCycleUnarchived`、`EventModuleCreated`、`EventModuleUpdated`、`EventModuleUnarchived`（`planning.cycle_created` 等）；`EventTypes()` 先是今天的四个、次序不变，再是这六个（迭代在模块之前，照 created、updated、unarchived）；包注释照新的发布点改写（“an unarchive … publish none” 不再成立）。
- **变化**：`domain.CycleChanges(before, after Cycle) []shared.Change`、`domain.ModuleChanges(before, after Module) []shared.Change`，纯函数，照 §2.2 的字段、次序与值；没有改动答 nil。放 `MOD/planning/domain`（总体设计的“纯规则在 domain”，`D` §9 的单元覆盖）。
- **发布点**（都在 `Locks.run` 的事务里、写之后，时刻是这次写盖的那一刻、执行者是调用者；照 `archive_event.go`、`deletion_event.go` 的写法加一个造事件的帮手）：
  - `CreateCycle`：`CreateCycle` 之后发布 `planning.cycle_created`（时刻 `now`，`MOD/planning/app/create_cycle.go:68`）；`CreateModule`：写完模块与成员之后发布 `planning.module_created`。
  - `UpdateCycle`：`UpdateCycle` 之后发布 `planning.cycle_updated`，变化 `CycleChanges(h.cycle, next)`；“改了等于没改”照旧在写之前返回（`update_cycle.go:66-68`），不发布。`UpdateModule`：成员写完之后发布 `planning.module_updated`，变化 `ModuleChanges(h.module, next)`；不改同上（`update_module.go:79-81`）。
  - `UnarchiveCycle`、`UnarchiveModule`：真的恢复（原来归档着、写了）之后发布 `planning.*_unarchived`，不带变化；本来没归档的照旧不写、不发布（R3 的“已是所求的不写”）。
  - 四个 use case 的 `Deps` 加 `Events shared.EventPublisher`，`MOD/planning/module.go:221-232` 接 `d.Events`；发布的错误让写失败（照 archive）。
  - 单测的假发布者照归档的先例把 “Publish <类型>” 记进调用序列（`MOD/planning/app/archive_cycle_test.go:55`），所以断言整条序列的旧单测在写之后、`End` 之前多一行发布（R14）。
- **证明**：
  - 单测：`CycleChanges`、`ModuleChanges` 表驱动（每个字段单改、几个一起、没有改动答 nil、日期清空为 nil、负责人设与清、成员加减的次序、`sort_order` 的写法）；use case 以假的发布者核：恰一个事件、实体、工作区、项目、执行者、时刻等于写下的 `updated_at`（或 `created_at`），不改的写与不恢复的恢复不发布，发布者出错则 use case 出错。
  - 组合（新文件 `BS/planning_events_test.go`）：现成的 `newPlanningRouteObserved`、`newPlanningRouteWith`（`BS/planning_cycles_test.go:191-222`）的观察者是 `func(shared.Event)`——没有 `ctx`、不能返回错误、逐个交付——做不了这里的探针；T4 在 `planning_cycles_test.go` 加一个收 `...shared.EventSubscriber` 的帮手，`newPlanningRouteWith` 改为调它（签名不变，调用处不动），T4、T6 的探针都经它（re-104 m2）。经这条路由与探针订阅者，按 HTTP 建、改、归档、恢复迭代与模块，核每个事件的形状与 §2.2 的变化；探针核它在请求的事务里（`postgres.Tx(ctx)`，`BS/issue_event_writes_test.go:61-64` 的写法）、读得到这次写下的行；一格探针返回错误：请求失败、行没有变。日期一律相对业务时钟（§2.12 的日期规则）。
  - 同改的已有测试（只改事件的一半，逐个记台账）：`BS/events_test.go:252-259`（`TestPlanningEventDirectory` 的 `want`）、`MOD/planning/app/archive_cycle_test.go:104-120`（`TestUnarchiveCycle` 由“不发布”改为发布恢复）、`archive_module_test.go:108` 起的 `TestUnarchiveModule`；断言整条调用序列的 `MOD/planning/app/update_cycle_test.go:53-54`、`update_module_test.go:81-82`、`create_module_test.go:73-74`、`:117-118`（多一行发布，R14）；别的含这些调用名的序列断言（如 `update_module_test.go:123-129`、`:168`）实施时以 `git grep -n` 找 `"UpdateModule"`、`"CreateModule"`、`"UpdateCycle"`、`"CreateCycle"` 列全，记台账。
  - 会变成假话的说明：`git grep -n -i` 找 “publishes no”“publish none”“publishes nothing”“no event” 四种说法，范围 `MOD/planning` 与 `BS`，照新的发布点改写；`MOD/navigation/app/favorite_cascades.go:46` 的 “An unarchive publishes nothing” 许 T4 只改这一句说明（改成“它不订取消归档的事件，所以取消归档不带回收藏”），navigation 别处不动（re-104 m4）。
  - 变异见 plan 的“性质与变异”（不发布、字段名错、不改也发布、成员少减、恢复不发布、吞掉发布的错误、发布挪到写之前）。

### 2.6 项目的事件（`D:263`，M3-01 的项目一半；T5）

- **类型**：`MOD/project/domain/events.go` 加 `EventCreated`（`project.created`）、`EventUpdated`、`EventUnarchived`；`EventTypes()` 为 `archived`、`deleted`、`created`、`updated`、`unarchived`（已有两个的次序不变）；`EventArchived` 的注释里“an unarchive publishes none”改写。
- **变化**：`domain.ProjectChanges(before, after Project) []shared.Change`，照 §2.2 只比 16 个可改的字段（`MemberRole`、`SortOrder`、`MemberIDs` 是读者的，不比）；`logo_props` 比 JSON 文本。
- **发布点**（都在 `WithinTx` 里、写之后）：
  - `CreateProject`：`ApplyImageBindings` 之后、读回之前发布 `project.created`，时刻是这次写盖的 `at`（`MOD/project/app/create_project.go:92`），执行者是调用者，工作区是 `ws.ID`。
  - `UpdateProject`：写与绑定之后，变化 `ProjectChanges(current, updated)`（`update_project.go:68`、`:86` 两次读，同一事务）；非空才发布 `project.updated`，时刻 `at`（`:76`）。今天“改了等于没改”的 PATCH 照样写 `updated_at`（不改它，R4），但不发布。
  - `UnarchiveProject`：项目原来归档着（`h.project.Archived`）才在写之后发布 `project.unarchived`，时刻 `now`；本来没归档的照旧写、不发布（R4）。归档照旧（再归档换新时刻、再发布）。
  - `CreateProjectDeps`、`UpdateProjectDeps` 加 `Events`，`MOD/project/module.go:328-334` 接 `d.Events`。单测的假发布者用现成的 `fakeProjectEvents`（`MOD/project/app/delete_project_test.go:118-122`，把 “Publish …” 记进同一条序列），所以序列帮手 `created()`（`create_project_test.go:57`）与 `updated()`（`update_project_test.go:27`）在写与绑定之后、读回之前多一行发布（R14）。
- **证明**：单测（`ProjectChanges` 表驱动：16 个字段各单改、几个一起、没有改动、id 只填 OldID/NewID、`network`、`archive_in`、布尔与 `logo_props` 的写法；use case 以假发布者核形状、空改不发布、恢复没归档的不发布）；组合（新文件 `BS/project_events_test.go`，经 `newProjectRouteWithPublisher`（`BS/project_connection_test.go:86`）与探针，建、改、空改、归档、恢复、再恢复；事务与一格探针出错同 §2.5）。同改的已有测试：`BS/events_test.go:227`（`TestIssueEventDirectory` 里 project 的目录）、`MOD/project/app/archive_project_test.go:45-80`（`TestArchiveProject` 的 “unarchive ops” 由不发布改为发布，“unarchive web, not archived” 仍不发布）、`created()`、`updated()` 两个序列帮手（多一行发布）。会变成假话的说明照 §2.5 的四种说法在 `MOD/project` 与 `BS` 里找、改写。

### 2.7 迭代转移（`D:87`、`D:264`；T6）

- **端口与接线**（R2、R6）：`app.CycleTransfers` 多一个批发布者，`NewCycleTransfers(rows, events shared.EventBatchPublisher)`；它由 issue 的 `New` 造（要发布者，`Provide` 时还没有 dispatcher），`Module` 加 `PlanningTransfer() PlanningTransfer`，`Provided` 去掉 `PlanningTransfer`；`BS/app_modules.go:71` 改为 `planningTransfer{transfer: w.issues.PlanningTransfer()}`，`modules()` 的注释（`:17-22`）加“planning 在 issue 之后：它拿 issue 的转移端口”（今天的次序已是 issue、planning）。issue 的 `Deps.ArchiveEvents` 改名 `BatchEvents`（同类型，注释写自动归档、关联的创建、迭代转移三处），`:51` 与 `MOD/issue/module.go:251` 随之改。以 `issue.Provide(...).PlanningTransfer` 造 planning 路由的三处测试写定为 `issue.New(issue.Deps{Pool: pool, BatchEvents: <这条路由的发布者>}).PlanningTransfer()`（只给部分 `Deps` 的先例：`BS/app_test.go:270`、`BS/asset_host_matrix_test.go:31`）：`BS/planning_cycles_test.go:221` 给它自己的 dispatcher，`planning_list_rows_test.go:281`、`planning_progress_snapshot_test.go:112` 没有发布者，给 `discardIssueEvents{}`（re-104 m2）。读者前后 `git grep` 记台账。
- **测试一侧造 issue 模块的入口**（R13，re-104 I2）：`newIssueModuleWithConfig`（`BS/issue_writes_test.go:113-116`）今天只传 `Events`；T6 之后转移、T8 之后关联的创建都走 `d.BatchEvents`，经它造的路由会对空接口调 `PublishAll`。T6 在 `BS/issue_events_test.go` 加一个测试用的小接口（`shared.EventPublisher` 与 `shared.EventBatchPublisher` 合一），`newIssueModuleWithConfig` 与带 `events` 参数的 `newIssueRouteWithPublisher`、`newIssueRouteWithGate`、`newIssueRouteWithConfig`（`:96-106`）的 `events` 换成它，入口里加 `BatchEvents: events`，不用类型断言；`triages`（`BS/intake_interleaving_test.go:30`）、`editsIntake`（`BS/intake_edit_interleaving_test.go:30`）的参数与 `projectDeletionPublisher`（`BS/issue_project_deletion_jobs_test.go:250`）的返回类型随之换成它；别的调用处实参不动（实参的动态类型都已有两个方法：`*dispatcher`、`discardIssueEvents`、`*archiveRaceEvents`）。这些属回归边界里“只跟着签名改的帮手”。钉住它的有两样：类型——入口的参数是合一的接口，少 `PublishAll` 的发布者编译不过；变异——T8 的 `t8-mut-entry-nil` 删去入口的 `BatchEvents: events`，经模块路由建关联的四个旧测试（`TestTheWritesOnAWorkItemRunOnTheirTransactionsConnection`，`BS/issue_writes_test.go:154`；`TestRelationEventsComposition`，`BS/issue_hierarchy_events_test.go:113`；`BS/issue_relation_locks_test.go` 经帮手 `relates` 的各测试；`TestEachIssueWriteLocksItsProjectFirst`，`BS/issue_write_locks_test.go:239`，建关联的一格在 `:128`）对空接口调用而失败。
- **发布**：`TransferCycleIssues` 写完迁移、动态与 `MarkChanged` 之后，一次 `PublishAll`，每个被移的工作项一个 `issue.updated`（次序即移除答的 id 次序），实体 issue、工作区与项目是转移的、执行者 `t.By`、时刻 `t.At`，变化即 §2.2 的一条 `cycles`；一个没移的不发布、不写别的（照旧）。`cycle_transfer.go:68-75`、`MOD/planning/app/issue_transfer.go:20-23` 与 `MOD/issue/module_planning_transfer.go:14`（“issue.Provide builds it over the pool”）、`:22`（“It publishes no event”）照实改写；另照 §2.5 的四种说法在 `MOD/issue`、`MOD/planning` 与 `BS` 里找。
- **证明**：单测（`MOD/issue/app/cycle_transfer_test.go`：假的批发布者恰被调用一次、N 个事件、次序、形状；没移的不调用；发布者出错则答错，`:71` 的“no event”改写）；组合（新文件 `BS/issue_transfer_events_test.go`：经 planning 的转移接口移三个工作项，以批的探针订阅者核恰一次交付、三个事件、变化；探针在事务里；不移的转移没有交付）；通知不多做事：`TestWorkItemWritesThatNotifyNoOne` 的转移一格（`BS/notification_issue_writes_test.go:369-374`）从今天起才真有事件可看，`t6-mut-notify-cycles` 让它败在转移一格（照 §2.3 按子测试判；对照 `t2-ctl-notify-cycles` 只败在 “its cycle”）。入口接上之后，上面四个经模块路由建关联的旧测试照过（T6 的 GREEN 点名跑）。

### 2.8 分诊与接受（`D:88-89`、`D:264`；T7）

- **分诊（接受之外）**：`TriageIntakeIssue` 写完 `intake` 那一行动态之后（`triage_intake.go:94`；探针要在事务里读得到这一行，变异 `t7-mut-publish-first` 把发布挪到 `InsertActivities` 之前），在读回之前发布一个 `issue.updated`，变化即 §2.2 的一条 `intake`，时刻 `now`、执行者调用者。`TriageIntakeIssueDeps` 加 `Events shared.EventPublisher`。`:59-61` 的说明改写。
- **接受**：`updateLocked` 加一个参数——调用者这次写在它之前写下的变化（`lead []shared.Change`），放进更新核心发布的那个 `issue.updated` 的最前面；更新与收集箱的编辑传 nil（`update_issue.go:49`、`update_intake.go:68`），接受传那一条 `intake`（R7）。接受的补丁恒改状态（`acceptance` 已拒同一状态，`triage_intake.go:197-198`），所以事件恒在。
- **证明**：单测（`MOD/issue/app/triage_intake_test.go`：`TestTriageIntakeIssueMovesItsRow` 的“no event is published”改为恰一个 `issue.updated`，九种情形各核 Old/New；接受的 `wantIssueEvent`（`:144-145`）前面加 `intake`；更新核心的调用者传 nil 时事件不变）；组合（新文件 `BS/intake_triage_events_test.go`，以探针核拒绝、暂缓、取消暂缓、标重复、接受的事件）；通知：`TestTriagingThroughTheApp` 的“none of them notifies”（`BS/intake_triage_test.go:175-183`）从今天起才有事件可看，接受的通知只有状态那一条的位置由 0 变 1（`:228` 的两处 `sending{…, 0, state}`——bob 的与 wanda 的——都改 1，R8）；`t7-mut-notify-intake` 让它失败（对照 `t2-ctl-notify-intake` 过）。
- **同改的旧测试还有一个**（re-104 I1）：`TestTwoTriagesOfAnIntakeItemSerialize`（`BS/intake_interleaving_test.go:133-165`）数这个工作项的 `issue.updated`，“two declines”“a decline, then an accept”两格写死 0（`:141`、`:144`，断言 `:163-165`）：今天拒绝不发布，本段之后 alice 的拒绝发一个，两格改 1；`:128-132` 的说明照改（“只有接受才有 `issue.updated`”不再成立），`:109-112` 的“在锁下被拒的那一个不发布”仍成立、不改。同文件 `:291` 与 `BS/intake_edit_interleaving_test.go:112`、`:139`、`:175` 不受影响。T7 自己的检查要跑它（`t7-intake`：`BS` 里名字含 Intake、Triag 或 Accept 的既有测试）。会变成假话的说明照 §2.5 的四种说法在 `MOD/issue` 与 `BS` 里找。

### 2.9 关联的一次发布（`D:79`、`D:264`；T8）

- **做法**：`CreateIssueRelationsDeps.Events` 改为 `shared.EventBatchPublisher`，`create_relations.go:98-103` 的循环改为先造 N 个事件、再一次 `PublishAll`；每个事件与今天的逐个发布完全相同（`s.relationEvent`）；`MOD/issue/module.go:302` 接 `d.BatchEvents`。测试的假发布者（`MOD/issue/app/events_test.go:13` 的 `discardEvents`、`issue_events_test.go:24` 的 `recordedEvents`）加 `PublishAll`；`recordedEvents.PublishAll` 逐个走 `Publish` 的记法（核事务、`before`、记下），遇错即停，另数批次（R14）——这样 `TestRelationEventsFailures`（`MOD/issue/app/issue_hierarchy_events_test.go:160`，一次关联两个、发布者出错，恰记下 1 个，`:183-186`）的断言不变，列入“不改”。
- **证明**：单测（假的批发布者恰一次、N 个事件、次序与形状同今天的逐个发布；`issue_hierarchy_events_test.go:94` 起的 `TestRelationEvents`、`relation_requested_on_test.go` 的断言不变）；组合（新文件 `BS/issue_relation_publication_test.go`：一次关联三个工作项，批的探针订阅者恰一次交付三个事件；通知的分发任务恰三个、各一个事件，参数与逐个发布时相同的字段）；通知照旧：`TestNotificationsNameTheOtherEndsTheReaderReads`（一次关联两个，`BS/notification_other_ends_test.go:120`）不改；`t8-mut-fanout-first` 让它（`:152` 的 `len(pointed) != 1`）与新的组合测试失败（对照 `t2-ctl-fanout-first` 过）。入口的检查见 §2.7（`t8-mut-entry-nil`）。

### 2.10 订阅者的目录、写入基准与新测试的落路（T9）

- **目录守卫**（新文件 `BS/event_subscribers_test.go`）：照 `L/t2-subscribers.txt` 写一张表——13 个订阅者的名字、`Handle` 或 `HandleAll`、类型——与 `eventSubscribers(...)`（零值端口）逐格相等；另核本段的 9 个新类型不在任何一个订阅者的类型里。P2c 加 Webhook 的订阅者时加一行（§5）。变异：`t9-mut-nav-type`（导航的 `cascades` 加 `"planning.cycle_updated"`）、`t9-mut-notify-type`（通知的 `EventTypes()` 加 `"project.updated"`）→ 都失败。
- **写入基准之后**：`t9-bench-1`、`-2`（同 T2 的命令），与 `t2-bench` 并列进 `SR` §4.4。PATCH 的路径本段不改，期望在运行之间的噪声里；之后的两次 (i) 或 (ii) 的 p95 都比之前两次的较大者高过三成，先查、报告主控；“查”是主控在基线上建一个临时 worktree（用完删），与分支交替各跑一次再判——T2 与 T9 隔着几天，M7/P1b 的两对是同一时段交替跑的（re-104 o6）。
- **新测试的落路**（`SRb` §7 第 2 条）：`t9-go-list` 与 `t2-go-list` 比，列出新的顶层名；每个照 `printf %s <名字> | cksum` 的第一个数对 100 取余得桶、照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)` 得路；以一次 `-json` 的运行（`t9-new-tests-json`）取各自本机的墙钟，进 `L/t9-buckets.md`（`SR` §6）。估计照 `SRb` §6.1 的算法在 P2c 之后更新，本段只记。

### 2.11 处理结果、阶段记录、检查点 1 与分支 CI（T10，主控）

- **处理结果**：4 行各在原条之下加“**处理结果（M8/P2a）：**”（R11），写做法、证据（`SR` 的节、收据、提交）与“关闭”或“继续（去处）”；`status` 不改。M6-M8-02 关闭；M7-M8-09 第一条写清理一半关闭、`deletedProjects` 一半已在 `D:436`；M3 §1 的“事件”一条与 M4 的 M8-01 写本段的发布点与 §2.2，继续（P2c）。
- **`SR` §1–§8**；`D:515` 照进度改。
- **检查点 1**：`sh L/final.sh cp1`（`L/pages.txt` 为空，只跑门禁）；`cp1-default-list` 605；`cp1-e2e-scope`（`git diff --quiet 4cb84640.. -- e2e web`）；`cp1-ci-scope`（`git diff --quiet 4cb84640.. -- .github Makefile turbo.json tools/go-test-shard.sh`）；`cp1-copies`（同 `t3-copies`）。
- **分支 CI**：分支 CI 1 在 T9 之后（主控，代码全部上 CI），分支 CI 2 在检查点 1 之后；`sh L/wait-run.sh codex/m8-p2a <全 SHA>`、`L/ci-fetch.sh <标签>`，照 `SRb` §5 的表与判别法记各作业、关键步骤与各自的映像，新测试在 `-v` 日志里的墙钟与落在哪一路。任一作业越过期限的八成先报告主控。

### 2.12 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（gen-check、lint-go 经台账的 `BIN_DIR`、三路 `test-shard`、lint-web、knip、test-web、build+e2e）。`L/pages.txt` 为空（R10）：本段只改服务端的事件与清理，接口、契约与页面都不变；受影响的故事（H10 的分诊与接受、关联、转移的页面版）在默认配置的 chromium 里随 build+e2e 跑，事件与引擎无关。e2e 若因本段红了，停下报告（那说明页面看得见的东西变了）。
- **旧测试的扫查**（re-104 m1）：T4–T8 的 GREEN 各加一项按领域扫 `BS` 的旧测试，`-run` 取名字里的词——T4 Cycle、Module、Planning、Favorite；T5 Project、Favorite、Archive；T6 Transfer、Cycle、Planning；T7 Intake、Triag、Accept；T8 Relation、Hierarchy、Notification。按名字扫不全，所以 T8 之后、T9 之前主控在本机跑一次三路（`make test-shard SHARD=k SHARDS=3`，`mid-test-shard0`–`2`）。
- **检查点与 CI**：0（T2 之后）；本机三路（T8 之后）；分支 CI 1（T9 之后）；1（T10）与分支 CI 2；终检同检查点 1（`fin-…`，含 `fin-e2e-scope`、`fin-ci-scope`、`fin-copies`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **默认套件**：605 条不变；Go 多出 §2.5–§2.10 的新测试，少了七份重复的分页器单测（并成 `PF/purge` 的一份）。
- **日期规则**（P1b spec §2.3，`SRb` §7 第 3 条）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；迭代的日期照 `BS/notification_issue_writes_test.go:348-351` 的 `shanghaiDay` 相对今天给；只作输入、回显或只与别的字面量比的（如分页器单测的 `cutoff`）不在此列。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因。

## 3. 局部裁定

- **R1** 分页器放 `PF/purge`，不放 `shared`（§2.4）：它是“按表、按 id 游标的单语句分页”这一机制，不是业务规则；用它的是模块根的 `Provide`、adapter 与 bootstrap，没有 domain、app；`archtest` 不许 app 引 platform（`server/internal/archtest/rules_test.go:38`），而七个 app 层里除了这份副本本来就不碰清理。M6-M8-02 的建议即“例如 `platform/purge`”（`HO8/M6-closeout.md:67`）。asset 的清理不并（协议不同，app 层也引不到）；四份测试里的 `purgeAll` 助手留在各自的包（只换类型）。代价：68 个文件（新 2、删 22、改 44，re-104 I3 的实数，§2.4），都是改名与删副本；`postgres.PurgePage` 与 `purge.Page` 同形而不并（platform 之间不互引，re-104 o2）。逐模块提交（§2.4 的九步）：每一步只动一个模块与 bootstrap 里它的那一个转换器，都能编译、测试都过，中途停下也有可提交的边界。
- **R2** 转移端口由 issue 的 `New` 造（§2.7）：发布 `issue.updated` 是 issue 的事，要 dispatcher，而 `Provide` 在 dispatcher 之前（M3 设计 6.6 的两步，`BS/app.go:192-202`）。先例：workspace 拿 project 的 `Cascade()`（`MOD/project/module.go:366`）。代价：planning 的构造依赖 issue 的模块（今天的次序已满足），测试里以 `Provide` 造转移端口的三处要改（写法见 §2.7）。另一个可选的先例是 asset 的 `NewDraftAssetTransfer(p Provided, clock, events)`（模块根的函数、bootstrap 第二步调，不经 `New`，re-104 o3）；不取：现在的写法贴 `V0:442`（`Provide` 只给只依赖连接池的适配器）的字面，测试的写法已写定，换过去没有别的好处。
- **R3** created、unarchived 不带变化，archived 照旧不带（§2.2）：`data` 是那一刻的资源；Plane 建的外部事件也不带字段（`webhook_task.py:481-494`）。工作项的 `issue.created` 带全部初始值是 M4 的既有形状，不改。
- **R4** 没有改动就不发布：迭代、模块照旧在写之前返回；项目的空改 PATCH 今天也写 `updated_at`，本段不改它的写（行为变化不属本段），只按 `ProjectChanges` 为空不发布；恢复一个没归档的项目同理（照旧写、不发布）。依据 `HO8/M4-closeout.md:31` 的“无变化……不因后台更新造事件”。
- **R5** 迭代、模块、项目的变化的字段名用读形状的键（即请求体的字段名），不另起 Plane 动态式的名字（`lead`、`members`）：这三类没有动态；接收端可以直接拿 `field` 去找 `data` 里的键。工作项沿用动态的字段名（`D:118`）。
- **R6** issue 的批发布者改名 `BatchEvents`，关联与转移的 use case 只拿批发布者：`Publish(e)` 就是 `PublishAll([e])`（`BS/events.go:80-82`），三处都是一次写发布一批；`ArchiveEvents` 这个名字在关联、转移上会误导。不把 `Events` 换成两者合一的接口：改动面大，二十来个 use case 不需要。
- **R7** 接受经 `updateLocked` 的一个前置变化参数把 `intake` 放进同一个事件（§2.8），不另发第二个（`D:79`），也不让更新核心改为“答事件、由调用者发布”（那要改它的全部调用者）。
- **R8** 接受的通知只有位置变了（§2.8）：`intake` 不可通知（`MOD/notification/domain/changes.go:168-171`），状态那一条由第 0 条变第 1 条；`change_seq` 只是幂等键的一部分（`ON CONFLICT (event_id, change_seq, receiver_id)`，`MOD/notification/adapter/postgres/gen/notifications.sql.go:24`），接口与页面都不读它，e2e 只拿它排序（`e2e/fixtures/assert/intake.ts:62`，同一事件同一收件人只有一条）。re-104 o1 核过代价：`change_seq` 在服务端只进写入与唯一索引（`MOD/notification/adapter/postgres/queries/notifications.sql:10-17`），收件箱按 `created_at`、`id` 排（`inbox.sql:22`），`web/`、`api/` 没有它；分发任务带着整个事件，升级前排下的任务不受影响。放在末尾能保住 0，但违 `D:79` 的原话（“`intake` 的变化放在状态之前（与动态的次序一致）”），P2c 接起来的外部 `changes` 也会与动态相反，所以照 `D:79` 放前面（主控 2026-12-06 维持）。`D:265` 的总则“不改已有事件的形状”由 T1 行内加半句指向这个例外（§2.1）；`SR` §3 记下这个数。`TestTriagingThroughTheApp` 的两个数照改，属“事件形状的测试同改”。
- **R9** 守卫在基线上先跑一次作对照（§2.3）：转移、分诊、关联的“通知不多做事”今天是空转的（没有事件可看），同一变异在基线上存活、在改后被杀，才说明测试真钉住了新的事件。
- **R10** `L/pages.txt` 为空（§2.12）：P1b R11 的做法——页面配置只在页面或 e2e 有改动时跑；默认套件在门禁里照跑。
- **R11** 处理结果标“（M8/P2a）”（P1b R12 的先例）；M4-01*、M3-01* 写“继续（P2c）”：两行的验收都要投递（`HO8/M4-closeout.md:33`、`HO8/M3-closeout.md:19`），`D:449` 把它们记在 P2a 是因为发布点在这里。设计的分配表只把这两行记在 P2a，P2c 的起草者照表数行时看不到它们的验收归 P2c，所以 T1 在 `D:451`（P2c 一行）行内加半句（§2.1，re-104 m10）。
- **R12** 写入基准照 M7/P1b 的先例只测 PATCH（`TestThePatchBenchmark`）：`D:265` 点名的就是它；本段改的写（转移、分诊、关联、迭代、模块、项目）都不在它的路上，这一对数核的是本段没有碰到工作项的写的常路。
- **R13** 测试一侧造 issue 模块的入口拿一个测试用的合一接口（§2.7，re-104 I2）：生产的 dispatcher 两个方法都有，测试的实参也都有；入口只拿 `shared.EventPublisher` 时，批发布者无从接上。不用类型断言（断言失败时退回 nil，正是要防的）；不把 `issue.Deps` 的 `Events`、`BatchEvents` 并成一个（R6）。放在 T6（改名 `BatchEvents` 的那个 Task），T8 只用。
- **R14** 单测的假发布者照现成的写法记（re-104 m5）：planning、project 的把 “Publish …” 记进调用序列，断言整条序列的旧单测多一行发布——这顺带钉住“发布在写之后、读回之前”；issue 的 `recordedEvents.PublishAll` 逐个走 `Publish` 的记法、遇错即停，保住 `TestRelationEventsFailures` 的“恰记下 1 个”。另一种（旧测试换不记序列的假发布者、新测试另核次序）改动更多，不取。

## 4. 验收标准

- [x] A1 P1b 的回填照 §2.1（`SRb` §9、§1、§5、§8，12.5% 三处，`D:514`，P1b spec 与 plan 的抬头）；`D:449`、`:515`；phase `M8/P2`；`SR` 骨架；`doc-links`、`keywords` 过。（出处：`7632e449`（P2a 的 T1）；`SR` §8 的 T1、§3 的 T1；数由 `t1-pb-numbers-2` 从 P1b 的归档原件重算，`t1-pb-labels` 146 个标签 0 缺，`t1-doc-links` 0 断、`t1-keywords` 无命中；P1b 的归档 `t1-pb-verify`；与本条的出入：main CI 最重的是 server (0) 50.5%（§3 的 T1））
- [x] A2 T2 的基线在台账：测试集合、订阅者的目录（13 个）、清理三项、写入基准两次、三个对照；检查点 0 全 0。（出处：T2 无提交，台账 `L/t2-*`：测试集合 `t2-go-list` 787、`t2-purge-tests`、`t2-purge-guards-list-2`、`t2-copies`（7 份副本，exit 1 即 RED）；订阅者 `t2-subscribers` 13 个（`SR` §4.2 的表）；清理三项 `t2-purge-guards`、`t2-purge-scale`、`t2-files-drill`（`SR` §4.3）；写入基准 `t2-bench-1`、`t2-bench-2`（`SR` §4.4）；三个对照 `t2-ctl-notify-cycles`、`t2-ctl-notify-intake`、`t2-ctl-fanout-first`（`SR` §4.2）；检查点 0 `gates.sh cp0` @ `7632e449` 九张收据全 0（`SR` §5 第一行））
- [x] A3 分页器只有 `PF/purge` 一份（`t3-copies`），搬移逐字等价（`t3-body-diff`），测试集合不变；动到的文件不出 `L/t3-files.txt`（68 个），逐模块九个提交；`TestPurgeScale`、清理守卫、清理演练前后都过；三个变异各被抓住；`archtest` 与 lint 过。（出处：九个提交 `e9cddd59`..`5cb9cf1f` 与主控 `5a135a8a`；`SR` §4.3、§3 的 T3：`t3-copies` 0 处、`t3-body-diff`、`t3-lists-compare`（787 逐行相同）、`t3-files`、`t3-files-head`（实动 65 个都在 68 个的名单里，少的 3 个只用 asset 的类型），`t3-purge-guards`、`t3-purge-scale`（`t3-scale-compare-3`）、`t3-files-drill`（`t3-drill-compare-2`）都过；变异 `t3-mut-no-advance`、`t3-mut-limit`、`t3-mut-drop-step` 各被抓住；`t3-archtest`、`t3-lint-go`）
- [x] A4 迭代、模块：六种新事件，`CycleChanges`、`ModuleChanges` 照 §2.2；不改的写与不恢复的恢复不发布；事务里、写之后，探针出错则写回滚；已有测试只改事件的一半；变异各被抓住。（出处：`8d619dc9`；`SR` §4.1 的迭代、模块四行，§4.5 的 T4 一行：RED `t4-red-domain`、`t4-red-app`、`t4-red-events`，GREEN `t4-domain`、`t4-app`、`t4-events`、`t4-scan`（73）；变异 `t4-mut-no-publish`、`t4-mut-field`、`t4-mut-noop-2`、`t4-mut-publish-first`、`t4-mut-members`、`t4-mut-unarchive`、`t4-mut-ignore-error`（回滚格）各被抓住；照 plan 原样的 `t4-mut-noop` 编译不过、不计（`SR` §3 的 T4））
- [x] A5 项目：三种新事件，`ProjectChanges` 照 §2.2；空改与恢复没归档的不发布；同 A4 的事务与回滚；变异各被抓住。（出处：`ef0687f6`；`SR` §4.1 的项目三行，§4.5 的 T5 一行：RED `t5-red-domain`、`t5-red-app`、`t5-red-events`，GREEN `t5-domain`（23 格）、`t5-app`、`t5-events`、`t5-scan`（120），探针 `t5-probe-events`；变异 `t5-mut-field`、`t5-mut-noop-update`、`t5-mut-unarchive-noop`、`t5-mut-ignore-error`、`t5-mut-publish-first` 各被抓住；与本条的出入：`project.updated` 在读回之后发布（`SR` §3 的 T5））
- [x] A6 转移：一次 `PublishAll`、每个被移的工作项一个 `issue.updated`（`cycles`）；端口由 `New` 造、`BatchEvents`；测试一侧的入口拿合一接口、接上 `BatchEvents`（`t8-mut-entry-nil` 杀得死）；通知不多做事（改后的变异杀得死、对照在基线存活）。（出处：`1ab2e291`；`SR` §4.1 的转移一行、§4.2 的对照表、§4.5 的 T6 一行：RED `t6-red-app`、`t6-red-events`，GREEN `t6-events`、`t6-transfer`、`t6-entry`、`t6-entry-wide`，探针 `t6-probe-events`（批订阅者恰一次、2 个事件），读者 `t6-readers-before`、`t6-readers-after`（`ArchiveEvents` 4 → 0）；变异 `t6-mut-first-only`、`t6-mut-no-publish` 被杀；测试一侧的入口由 T8 的 `t8-mut-entry-nil`、`t8-mut-entry-nil-each` 杀得死（三个旧测试 panic，`SR` §3 的 T8）；通知不多做事：`t6-mut-notify-cycles` 被杀，对照 `t2-ctl-notify-cycles` 在基线存活）
- [x] A7 分诊：接受之外各发一个 `issue.updated`（`intake`），接受的那一个 `intake` 在前；通知只有接受的位置由 0 变 1；`TestTwoTriagesOfAnIntakeItemSerialize` 两格 0 → 1；变异与对照同 A6。（出处：`62d0393a`；`SR` §4.1 的分诊两行、§3 的 R8、§4.2 的对照表、§4.5 的 T7 一行：RED `t7-red-app`、`t7-red-events`、`t7-red-app-2`，GREEN `t7-events`、`t7-triage`（六格，接受的两条通知 `change_seq` 1）、`t7-intake`（22，含 `TestTwoTriagesOfAnIntakeItemSerialize` 的两格 0 → 1，台账 `PR:243`），`t7-old-before-edit` 恰败在预计的三处，探针 `t7-probe-events`；变异 `t7-mut-no-triage-event`、`t7-mut-intake-last`、`t7-mut-no-intake`、`t7-mut-publish-first`、`t7-mut-ignore-error`、`t7-mut-notify-intake` 被杀，对照 `t2-ctl-notify-intake` 在基线存活）
- [x] A8 关联：一次请求一次 `PublishAll`，事件不变；通知的分发任务与通知照旧；变异与对照同 A6。（出处：`aaa32369`、`0c4ad486`，主控 `f781b795`；`SR` §4.1 的关联一行、§4.2 的对照表、§4.5 的 T8 一行：RED `t8-red-app`、`t8-red-events`，GREEN `t8-events`、`t8-relations`、`t8-notify`，探针 `t8-probe-before`、`t8-probe-after`、`t8-probe-compare`（三个事件逐行相同，批订阅者 `[1, 1, 1]` → `[3]`，分发任务 3 → 3、通知 5 → 5 逐行相同）；变异 `t8-mut-each`、`t8-mut-first-only`、`t8-mut-fanout-first` 被杀，对照 `t2-ctl-fanout-first` 在基线存活）
- [x] A9 订阅者的目录守卫与两个变异；新类型不进任何已有订阅者。（出处：`0d11aca2`；`SR` §4.2：`TestTheAppsEventSubscribers` 两格（`t9-catalog`、`t9-catalog-head`），变异 `t9-mut-nav-type`、`t9-mut-notify-type` 各败两格，另加的 `t9-mut-notify-mode` 败表一格（`SR` §3 的 T9）；九个新类型没有订阅者）
- [x] A10 写入基准前后各两次在 `SR` §4.4；新测试的桶与路在 `SR` §6。（出处：`SR` §4.4：之前 `t2-bench-1`、`t2-bench-2`，之后 `t9-bench-1`、`t9-bench-2`，未过 spec §2.10 的线；修复轮与基线交替的 `fx-bench-base-1`、`fx-bench-branch-1`、`fx-bench-base-2`、`fx-bench-branch-2` 两对也未过；`SR` §6：7 个新测试的桶与路，`t9-go-list` 794、`t9-new-tests-json`）
- [x] A11 4 行都有“处理结果（M8/P2a）”；T4–T8 各有按领域的旧测试扫查，T8 之后本机三路全过；检查点 1、终检与之后的分支 CI 全绿；`e2e`、`web`、CI 的配置没有改动；默认套件 605；`SR` §1–§9 写全。（出处：`72150352`（4 行的处理结果，`SR` §2）；扫查 `t4-scan`、`t5-scan`、`t6-scan`、`t7-intake`、`t8-scan`，本机三路 `mid-test-shard0`、`mid-test-shard1`、`mid-test-shard2` 全过（`SR` §4.5、§5）；检查点 1 `final.sh cp1` @ `72150352`、终检 `final.sh fin` @ `2faee4f0` 全合，分支 CI 1 47573715338、分支 CI 2 47580534540、最终分支 CI 47589451673 与 main CI 47592263330 全绿（`SR` §5、§9 第 4、5、7 条；`fin-ci-fetch`、`main-ci-fetch`）；`e2e`、`web`、CI 的配置不动（`cp1-e2e-scope`、`cp1-ci-scope`、`t10-ci1-tree-outside-server`，合并的全程 `4cb84640..2faee4f0` 在 `server/`、`docs/` 之外只改 `tools/keywords.json`，由 P2b 的 `t1-pa-scope-2` 核）；默认套件 605（`t1-default-list`、`cp1-default-list`、`fin-build-e2e`）；`SR` §1–§9 写全，§9 第 3–8 条由 P2b 的 T1 回填）

## 5. 交接与后续责任

- **给 P2b**：Webhook 的 60 天清理用 `PF/purge`（`purge.New` 与 `purge.Step`），不加第八份（`D:238`）；`TestPurgeCatalogCoversTablesAndIncomingKeys` 的 37 → 38 在 P2b。
- **给 P2c**：外部目录与映射照 §2.2 的内部事件与外部 `changes` 的八条；Webhook 的订阅者是批订阅者，在一次发布之内按受影响的工作项合并（`D:79`），转移与关联的一次 `PublishAll` 就是为它；加订阅者时在 `BS/event_subscribers_test.go` 的表里加一行；M4-01*、M3-01* 由 P2c 关。写入基准在 P2c 再测一次（`D:451` 的 P2c 一行）。README 要写两件（re-104 o4、o7）：同一份负载里，工作项的字段名是动态的词（`state`、`assignees`），迭代、模块、项目的是读形状的键（`lead_id`、`member_ids`）；接受之外的分诊不动工作项的 `updated_at`（只写收集箱的行与动态），`D` §3.2 教接收端“以 `data.updated_at` 比新旧”对这类事件不成立。
- **给 P2–P8 各段**：照 `SRb` §5 记 CI；新测试落哪一路由名字的桶与切点表定；新测试照 P1b spec §2.3 的日期规则（`SRb` §7 第 1–3 条，照旧）。
- **给 P8**：总体设计 `v0-design.md:437-438` 的事件一句加上本段的九种（P8 的文档同步，`D:460` 的 P8 一行）。

## 6. 与 Plane 的差异

没有用户看得见的变化：事件是内部的，外部负载在 P2c（它的差异照 `D` §3.2 登记）。§2.2 的外部 `changes` 与 Plane 一个字段一次投递（D6）不同，`D` §3.2 已定，P2c 登记。

## 7. 给负责人

**须负责人决定**：无。本段不动 CI 的预算、期限与作业结构；`D` §15 A (1)、F (1)（`D:476`）本段用不到。

**告知负责人**：无。

**有条件才要负责人**：
- **清理**：`TestPurgeScale`、清理守卫或演练在 T3 之后与 T2 的结果不同，停下查；若要改清理的行为才能过，报告（不属纯搬移）。
- **写入基准**：§2.10 的线越过，先查、报告。
- **e2e**：默认套件因本段红了，停下报告（§2.12）。
- **本段的 CI**：任一作业越过各自期限的八成，主控照 M7-M8-11.2、.4 报告。
