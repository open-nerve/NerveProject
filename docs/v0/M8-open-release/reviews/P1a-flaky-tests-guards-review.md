# M8 / P1a：不稳测试与守卫（阶段记录）

> 状态：已完成（2026-12-04）。合并 `8b82bb37`（`--no-ff`），main CI 47315205446 attempt 1 全绿；17 个 Task（T1–T15，与检查点 1 之后的 T16、T17）。检查点 1 查出的 H20 一例由主控的 T16 查到根因并修好，之后的分支 CI 47297253578 败在 F11，由 T17 查到根因并修好（§3）。整分支审查“可合并”、修复轮已做，限定复审“可合并”，终检 `final.sh fin` 与最终分支 CI 47307054481 全过（§9）。§9 与限定复审交来的几处由 P1b 的 T1 回填（2026-12-05）。
>
> - **文档**：[P1a spec](../specs/P1a-flaky-tests-guards.md)、[P1a plan](../plans/P1a-flaky-tests-guards.md)，预检 [re-102](../../../reviews/re-102-M8P1a预检.md)（修正后通过，修正已改入；Task 重新编号为 T1–T15，与预检所用旧号的对照在 plan 的 Tasks 一节开头）。
> - **基线与分支**：基线 main `21d0617a`（M8 设计与本段 spec、plan 的 noff，`21d0617aa5aa75245fde1934f3a4eb82f18547b0`，父 `1302cb43`、`e23fe237`），分支 `codex/m8-p1a`。
> - **台账**：`.superpowers/sdd/M8-P1a-flaky-tests-guards/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里。
> - **谁写哪一节**：§1–§8 由 T15 写。T8 的 Step 7、T13 的根因、T14 的余量原在台账，由 T15 抄入。§9（整审、修复轮、限定复审、终检、最终分支 CI、合并、main CI 与归档）连同限定复审交来的几处由 P1b 的 T1 照台账回填，同 M7 各段由下一段的 T1 补记的先例。
> - **缩写**：同 spec。

## 1. 方法与范围

- **范围**（spec §1）：P1a 处理设计 §12 `:447` 点名的 20 行交接，加上 M7-M8-11.1 第三个数的回填。这 20 行都是会让默认 CI 或发布候选运行失败的不稳测试与守卫，每一行都查根因，再修掉或守住。M7-M8-07.4 由主控 2026-12-03 移到 P5（re-102 I7），见 §2 的末行。
- **不做**：
  - CI 的结构与余量：第三路、web 作业拆分、`web#test` 的缓存、日期炸弹的扫查，都属 P1b；`.github/` 不动，由检查点 1 的 `t15-no-ci-change` 核。
  - 产品的版面修复，留在 v0 之后。
  - 依赖的升级与补丁。
  - 新的接口、表、迁移与依赖。
  - 产品代码一行未改：T13 查实根因不在编辑器，没有走 3a。所以 `docs/v0/frontend-changes.md` 不加行，spec §6 的“与 Plane 的差异”没有触发。
- **做法**：
  1. 每个间歇先以确定性的复现看它失败。复现的手段有探针、替身、外来 River 领导者、CDP 降速、扣住编辑器的块，以及扣住 React 渲染的杠杆。
  2. 再修，再以变异证明守卫生效；只有竞态杀得死的变异不算，预期存活的对照单列。
  3. 每次检查都经 `L/run-check.py` 留收据，含 exit、秒数、HEAD 与 `inputs_unchanged`；变异经 `L/mutate.py`，每个都打印 `restored=yes`。
  4. 探针放台账，拷进 worktree 跑、跑完删掉；每个 Task 提交之前核 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
  5. 逐 Task 的审查由主控读每个 Task 的收据与 diff，整分支的 fable 审查照做（T1 的主控裁定，§3）。
- **默认套件**：
  - T1：594 条、195 个文件（`t1-default-list`）；
  - T2 之后：598 条（`t2-default-list`）；
  - T8 之后：605 条、197 个文件（`t8-default-list`）；
  - T11、T14 拆文件之后：605 条、199 个文件（`t14-default-list`）。

  多出的 11 条是两个不开浏览器的纯检查：`lan-address` 四格、`host-port` 七格。
- **规模**：18 个提交，`217aac9f`..`b6516115`，47 个文件 +1497 −382（`git diff --shortstat 21d0617a..b6516115`）；本段的文档提交（T15）不计在内。整个分支（加上 T15、T16、修复轮、T17 与主控的文档）是 24 个提交、51 个文件 +2025 −390（`git diff --shortstat 21d0617a..86a4ded4`，P1b 的收据 `t1-p1a-shortstat`、`t1-p1a-commits`）。

| Task | 提交 | 内容 |
|---|---|---|
| T1 | `217aac9f`、`62a1e68c`；主控 `512972a9` | `K:2` 的 phase 改为 `M8/P1`（第一个实现提交）；M7-M8-11.1 第三个数的回填（`HO8/M7-closeout.md:208`）；本记录的骨架；设计 §12、§14 的 P1a 一行；设计抬头 `:5` 的分支名（主控） |
| T2 | `03e48a6f` | 新 `E/fixtures/lan-address.ts` 与纯检查 `E/stories/smoke/lan-address.spec.ts`；`issue-collaboration-page.ts` 改调它 |
| 检查点 0 | — | `gates.sh cp0` @ `03e48a6f`，七项全 0（§5） |
| T3 | 无 | 足迹、候选与普查只在台账（`L/t3-footprints.md`、`L/t3-census.md`，§4.1） |
| T5 | `980fa6f3` | 四处锁检查之前 `waitForFanouts` |
| T6 | `70f7136c` | `purgeLateDeletionNeeds` 的守卫与 `newRetentionWorldWith` |
| T4 | `a1f547fd`、`f29420a2` | `TestAssetParentLocksAndFacts` 与 m-2 的等待；日期炸弹（关系归属测试的墓碑改取业务时钟的相对时刻） |
| T7 | `55d7c671` | Go 两份 `hostport.go` 段内随机选口、被拒换口；`archtest` 的比对 |
| T8 | `d366d58a` | e2e 的 `host-port.ts` 与纯检查、Postgres/S3/回收器绑段内的口；README 的本机说明；Step 7 的分支 CI 47140847573（§5） |
| T9 | `6d4058ae` | `expandBelowDescription`；i10、i11 等编辑器；F16、F9、F18 的展开 |
| T10 | `ac188661` | `intakeDescription` 改为 `.ProseMirror`；H20 的四个窗口都留下（文件不改） |
| T11 | `15927d97`、`80626053` | I4 的表格排序四条另起文件（纯搬移）；先等新表再查表头 |
| T12 | `977e1862` | G2 (page) 拨 nerve 的时钟到上海正午 |
| T13 | `294fc307` | F11 的光标停在末尾图片之后，加“复制品仍在”的断言 |
| T14 | `18b6c8b3`、`b6516115` | C7 的两条主题故事另起文件（纯搬移）；慢退场从 `data-leave` 起就有过渡、重开等 `data-closed`；余量表 `L/t14-margin.md` |
| T15 | 本段的文档提交 | 二十行的处理结果（加 07.4 一行）、`navigation.yaml` 写明关闭、本记录 §1–§8、设计 §14 的 P1a 一行 |
| 检查点 1 | — | `final.sh cp1` @ `52626849`，注销之后以 `cp1b` 补齐；m7-pages 的 firefox 一例（H20）交 T16（§5） |
| T16（主控） | `36726e91` | `openCommands` 按键之前等上一个面板卸下（`E/fixtures/power-k.ts`）；本记录写检查点 1 与 T16 |
| 修复轮 | `ac79a28a`、`b224acfa` | 整分支审查的次要 1–4 与观察 3、5、6、7（§9） |
| T17 | `97c96e95` | F11 的光标不用 `Ctrl+End`：点击末尾的图片、`ArrowRight` 得间隙光标并当场断言；空正文只点击 |

## 2. 行 → Task

“处理结果”一栏是 T15 之后的行号，原交接的那一条在它上面。结论一栏：“关闭”即处理结果写“本段关闭”；`status` 不改，由收尾关。

| 行 | 处理结果（`HO8/`） | Task | 提交 | 结论 |
|---|---|---|---|---|
| M3-03 | `M3-closeout.md:18` | T1 | `217aac9f` | 继续（M8 各段改 `M8/P<k>`、收尾改 `M8/closeout`） |
| M5-06e | `M5-closeout.md:87` | T3、T4 | `a1f547fd`、`f29420a2` | 关闭；发布说明的一半是 M5-06a（P7b） |
| M7-M8-07.2 | `M7-closeout.md:149` | T3、T4 | `a1f547fd`、`f29420a2` | 关闭 |
| M7-M8-07.5 | `M7-closeout.md:155` | T4 | `a1f547fd` | 关闭（m-2 已修） |
| M7-M8-07.1 | `M7-closeout.md:147` | T5 | `980fa6f3` | 关闭 |
| M7-M8-07.3 | `M7-closeout.md:151` | T6 | `70f7136c` | 关闭 |
| M6-05 | `M6-closeout.md:136` | T7、T8 | `55d7c671`、`d366d58a` | 关闭；残余是 Go 回收器的端口（README，§7 的 P8） |
| M7-M8-20.12 | `M7-closeout.md:323` | T8 | `d366d58a` | 关闭 |
| M7-M8-20.13 | `M7-closeout.md:325` | T8 | `d366d58a` | 关闭 |
| M7-M8-20.8 | `M7-closeout.md:317` | T2 | `03e48a6f` | 关闭 |
| M7-M8-20.9 | `M7-closeout.md:319` | T2 | `03e48a6f` | 关闭 |
| M6-13* | `M6-closeout.md:278` | T9 | `6d4058ae` | 故事的一半关闭；产品的一半继续（v0 之后，设计 §11.3） |
| M5-06i | `M5-closeout.md:94` | T9 | `6d4058ae` | 关闭 |
| M7-M8-20.4 | `M7-closeout.md:311` | T10 | `ac188661` | 关闭 |
| M7-M8-20.5 | `M7-closeout.md:313` | T10 | `ac188661`（H20 文件不改） | 关闭（四窗都留） |
| M5-06h | `M5-closeout.md:92` | T11 | `15927d97`、`80626053` | 关闭 |
| M6-16 | `M6-closeout.md:333` | T12 | `977e1862` | 关闭 |
| M6-07 | `M6-closeout.md:184` | T13、T17 | `294fc307`、`97c96e95` | 关闭（根因在故事的光标；T17 改为不经平台原生移动的放法） |
| M6-01 | `M6-closeout.md:52` | T14 | `18b6c8b3`、`b6516115` | 继续（P8）：C7 已由根因修好，照设计 §12 的 P8 一行与附录 A，P8 的最终检查与最终分支 CI 不复现才算过 |
| M7-M8-08.5 | `M7-closeout.md:171` | T15 | 本段的文档提交 | 关闭（写明关闭，`V0:444`） |
| M7-M8-11.1 的第三个数 | `M7-closeout.md:208` | T1 | `62a1e68c` | 回填；由收尾以指针关闭（设计 `:430`） |
| M7-M8-07.4（不在 20 行内） | `M7-closeout.md:153` | — | — | 继续（P5）：逐写的锁序缺口（§7） |

M5-06h 与 M6-01 的交接原文里，点名的文件今天已经搬走，处理结果写了新位置：
- I4 的表格排序故事在 `E/stories/issue/i4-table-order-page.spec.ts`（T11 拆出）；
- C7 的两条主题故事在 `E/stories/issue/command-theme-interactions.spec.ts`（T14 拆出）。

## 3. 实施中的裁定

没有负责人的裁定。下面是各 Task 台账里的 `Ruling:`，以及主控的裁定，后者标“主控”。

- **T1**：
  - 设计抬头 `:5` 的“当前文档分支为 `codex/m8-design`”，写手没有改：plan 只点名 `:447` 与 `:513`。主控随后在同一行内改正，提交 `512972a9`。
  - 主控：逐 Task 的审查照 M7 的节奏，由主控读每个 Task 的收据与 diff；整分支的 fable 审查照做。这是把 plan 抬头的“每个 Task 之后一次新的审查”照 M7 先例收窄。代价是单个 Task 的问题要到整审才被独立的眼睛看到。
- **T2**：
  - 原代码今天在本机不自然复现：Node 的 `networkInterfaces()` 把 en0 排在 utun1024 之前。RED 改以 `mutate.py` 把网卡表倒序取得，倒序只动次序、不动规则，正是 P6b 当时 TUN 在前的次序。代价：RED 取自倒序的网卡表，不是自然次序。
  - 另加对照 `t2-ctl-tun-first`：同样的倒序下，新夹具照过。
- **T3**：
  - 普查取 A ∪ B 再减 W。A 是 spec 的文件级式子，得 113 个文件、196 个顶层测试；B 是 plan 字面的函数级式子，得 83 个、110 个。两式各漏一边，并集不漏两式任一选中的。代价：比 spec 的 196 多判 22 个只在 B 里的。经别的文件的帮手扣锁、或经 API 写墓碑的，两式都漏，照实写在 `L/t3-census.md` §3。
  - W 加上 `newIssueWorldOnRequests`：测试里调用它时全传 `&requestQueries{}`，这时它会等；收据以 `t3-candidates-2` 为准。
  - 主控：`issue_relation_ownership_test.go:97` 写死的 2026-10-28 墓碑是日期炸弹，2026-12-27 起落到清理期限之后，main CI 会红。T4 一并修，墓碑改取业务时钟的相对时刻，不等 P1b。另两处固定日期照交 P1b 的 C3（§7）。T4 排在 T6 之后，同一时刻只跑一套容器。
- **T5**：探针的次序改为：先 `holdFanouts`、建工作项（分发被扣着）、bob 建附件，再开事务 A，再 `releaseFanouts`。照 plan 字面的次序，排在 A 之后的是建工作项的请求本身（负责人 bob 是外键），不是分发（`t5-probe-literal-order`）。代价：A 与建工作项的先后与 plan 的字面相反，探针里多一个扣分发的触发器。
- **T6**：`purgeLateDeletionNeeds` 取 2 分钟。
  - 本机最长 5.54 秒，× 5 = 27.7 秒，取整得 1 分钟，再取下限两分钟。
  - CI 的日志不带 `-v`，读不到这个测试的用时。以整包换算：CI 第 1 路 909.1 秒对本机 654.4 秒，约 1.39 倍，估约 39 秒，仍在下限之下。
  - 之后本机最长到 8.11 秒（× 5 = 40.6 秒），结论不变。
  - 代价：CI 一侧是估的。估错的后果是窗口的余量变小，守卫不会因此失效。
- **T4**：
  - 外来领导者的探针照抄测试，另加一行“启动任务落在这里”。领导者把启动任务推到 6–12 秒，而测试 1–3 秒就结束；只插领导者，修前也过。补了等待时，这一行立即返回，不替测试等。代价：plan 的“包住真测试”做不到；变异改的是探针里同一行，`t4-probe-diff-*` 贴出了差异。
  - 墓碑类的替身是清除自己的语句，同步跑在墓碑之后，不用 `queuedRun`/`letGoOnceWaitedOn`：墓碑是自动提交的 UPDATE，没有可排的持有者，危害是删除而不是锁等待。
  - 日期改为相对之后，`TestLiveIssueDeletionLeavesRelationToEarlierProject` 不加等待，与主控派单写的两处等待不同。它“要等”的唯一理由是写死的日期；墓碑落在保留期内之后，等待不守任何在途的东西，去掉它的变异也杀不死（`t4-ctl-relation-no-wait` 10/10 过）。主控照收。
- **T7**：
  - 占用的地址用 `::`（IPv6 双栈、只 bind）：Docker Desktop 不带 HostIP 发布时，在 Mac 上 listen 的是双栈的 `[::]:p`，与 IPv4 的占用并存；占 0.0.0.0 复现不了（`t7-probe-refusal-text-2`、`-4`）。
  - 两份副本的移除超时统一为 30 秒，注释也统一。
  - pgtest 的 `5432/tcp` 照旧不带 HostIP、只加 HostPort；改成 `127.0.0.1` 会改连接地址。选口与起容器之间被别的进程以 IPv4 占去的口，由试绑挡住。
  - 主控的派单写“七个变异”，plan 是六个，于是补了 `t7-mut-allocated-not-refused`，守 Review Focus 2 点名的 “port is already allocated” 一格。
- **T8**：
  - 被拒的 Postgres 容器由夹具按建出的 id 删：`TrackedPostgreSqlContainer` 以 `containerCreated` 钩子记 id，被拒时容器已留在 created（`t8-probe-refusal`）。代价：`db.ts` 多一个小子类与 25 行。
  - 回收器被拒之后，`onHostPort` 给 `withReaperPort` 选的口换新口，给定的口不动；12.1.0 建回收器失败时不缓存、会重读变量（`t8-probe-reaper`）。
  - `host-port.ts` 多导出 `bindsNow`，供“跳过被占”一格以真的试绑核；先叫 `bindable` 时触发 oxlint 的 no-shadow，于是改名。
  - 改了 plan 的 Files 之外两个文件：`s3-process.ts`（start 消息由它发）与 `s3-lifecycle.spec.ts`（两处直接调用传口，断言一字未改）。
  - pick-zero 的变异先在全局准备里把整次运行打掉，到不了第 1 格。于是另以台账的无全局准备配置看它在所守的格失败；`t8-ctl-no-setup-clean` 证明这个配置本身不红。
  - 格式化与改名之后，在定稿的字节上重跑的是 `t8-green-final` 与六个变异。`t8-s3`、`t8-under-load` 跑在改名与格式化之前；真容器在定稿字节上的证据另有 `cp1-build-e2e`（605 passed）与分支 CI 47140847573。只有“占住 Docker 接下来的口时照过”（`t8-under-load`）没有在定稿上重跑，与定稿只差改名、格式与两处注释（整审观察 6）。
- **T9**：
  - i8 不加等待。它的第一次点击是 Headless UI 2.2.10 的 `Menu.Button`，`pointerdown` 时就开菜单，面板 `fixed` 定位；夹着挂载照样开（`t9-red-held` 12/12 过），`t9-mut-i8` 作为预期存活的对照。代价：spec §2.7 的表与 `HO8/M6-closeout.md:239` 说 i8“加”，这里没照做，理由写进 M6-13 的处理结果（主控照收）。
  - 加了 i11 `:283` 的等待：普查以文件为单位，漏了这一条（RED 12/12）。F18 `:136`、`:234` 也改用 `expandBelowDescription`，`:136` 与 F16 的 `openFiles` 同形。代价：Files 多 i11 一个文件，并多 `t9-mut-i11`。
  - `review-interactions.spec.ts:263` 从 Review Focus 1 拿掉：没有加等待。父项一栏在标题之上、按下即开；只读的描述之下没有点击。
  - F16 `:638-639` 的 “Sub-work items” 展开也只看一次 `aria-expanded` 就点、也在描述之下，没有改：前面 `:634` 的 `detail.composer.click()` 已等到懒加载的编辑器块（评论的编辑器与描述同在这一块），与判 i11 `:125` “已守”是同一条判据（整审观察 7）。
- **T10**：
  - `:111`、`:168`、`:206` 三个窗口留下：各自的产品变异在 6 倍下 3/3 在窗口被杀，最多 94、52、33 毫秒；1 倍下三种引擎也在窗口被杀。代价：每个测试每种引擎约 3 秒的等。
  - 主控：`:139` 照原样留。找不到在这个窗口里死的产品变异：三个候选都死在 `:148` 或 `:141`，即它守的东西已由那两处钉住；换成别的写法无从以变异核，原样留最稳。代价：`:139` 仍等一秒，没有毫秒数。
- **T11**：15 秒给“第一行是 `wanted[0]`”，不给 `aria-sort`。10 步的时间线里，每一步旧表都先带上新的 `aria-sort`，约 100（8 倍）到 170（12 倍）毫秒之后才换骨架；旧表的第一行要么是上一个次序的第一项，要么是占位。代价：多一个断言（plan 点名），`aria-sort` 退到计数之后，仍是 5 秒。
- **T12**：无 `Ruling:`。
- **T13，根因与证据**（plan 的 Step 2 要本节写）：
  - **哪一个事务**：撤销，即 history 对粘贴那个 `ReplaceStep` 19→20 的逆。它之前的粘贴把选中的复制品整个换成了待传的节点。
  - **为什么选中了图片**：F11 的 `caretAtEnd`（点击加 Ctrl+End）在正文以图片结尾时，点击就落在图片的节点视图上、选中了它，Ctrl+End 不动它；三种引擎相同（`t13-probe-undo-reads`、`t13-probe-caret`、`-webkit`）。
  - **为什么重读**：节点视图没有销毁重建（`t13-probe-view`，jsdom）。tiptap 2.26 的 `ReactNodeView.update` 对同类型的节点都返回 true，同一个视图先显示待传的节点、再显示放回的复制品。`useImageRead` 的读随之释放、重取；应用的 `ContentReads` 条目按租约计数，归零即 dispose，重取时新建，于是元数据与内容各读一次。
  - **中止从哪来**：第二次撤销之后选区仍是复制品，故事的纯文本粘贴把它换成 “plain.txt” 一段，卸下的视图 abort 在途的内容读。撤销到内容读约 15–20 毫秒，故事到粘贴约 15–30 毫秒；内容读没答到之前粘贴就到，就是 F11 的 `ERR_ABORTED`。扣读之后三种引擎 3/3 复现（`t13-probe-hold`、`-webkit`）。附带的事实：F11 每次都在这一步把复制品从目标的正文里删掉，故事没有断言它。
  - **写手的裁定**：属预期，撤销确实换了节点，不修编辑器，不走 3a；3b 也做不成，因为中止之后同一资产再没有读成、故事结束时图片已不在正文。根因在 F11 的光标手法，不在 T13 点名的改动范围之内，于是停下报告。
  - **主控（2026-12-03T18:14:53Z）**：取写手的做法 1，修 F11 的光标（Ctrl+End 之后 ArrowRight，得到间隙光标），另加一条断言“纯文本粘贴之后复制品仍在保存的正文里”，变异是去掉 ArrowRight。这是 plan 的修订（回归的边界：新增断言只此一条）。编辑器的单测不入库，留在 `L/probes/editor-image-undo.test.tsx`，因为按真实选区，它的前提不成立。另查 `caretAtEnd` 的其他调用者：`:85`、`:165` 的正文不以图片结尾，ArrowRight 不动光标（`t13-probe-caret`）。别处的 `ControlOrMeta+End` 之后粘贴的都是图片文件，插在 `selection.from`，不替换选区（`t13-probe-file-paste`），不改。
- **T14**：
  - 候选 1 证实：Headless UI 的退场在要 `data-closed` 之后的下一帧只查一次过渡，React 在那一帧之前没有提交 `data-closed` 时，它找不到过渡，立刻结束退场（`@headlessui/react` 2.2.10 的 `dist/hooks/use-transition.js`，上游的 `transition()` 同此）。证据：CI 第三次的 trace 快照；`t14-rate4` 的 r6；确定的杠杆 `t14-ctl-hold-2` 5/5、`t14-ctl-delay` 4/5。
  - 候选 2“反转之后的再次退场挡不住”证伪：形状在反转之前的第一次退场同样出现；React 按时提交时，反转之后的退场都被挡住。
  - 候选 3“30 秒的规则只跟着 `data-leave`”证伪：规则对面板恒生效（`t14-ctl-always`）时，同一杠杆下照败 5/5。
  - 根因在故事的技法，不在用户可感的产品行为。产品一侧只是主线程忙时跳过过渡（§7 的观察），于是修故事：注入的样式多一条规则，`reopenDuringExit` 多一个等待。
  - 与 plan 的出入：
    1. 修后的 80 次与变异，跑的是故事文件本身的拷贝（`L/probes/c7-harness.py` 生成在台账里），好让变异改入库的文件并直达运行。
    2. 降速一轮的 expect 是 10 秒、test 60 秒。
    3. 确定的杠杆（`T14_HOLD`）是 plan 之外加的对照。
    4. 余量写在 `L/t14-margin.md`，由本记录 §5 抄入。
- **T16（主控，检查点 1 的发现）**：
  - **现象**：`cp1-m7-pages` 里 firefox 的 `h20-views-palette-pages.spec.ts:32` 败在 `:77` 的 `openCommands`（`E/fixtures/power-k.ts:26`）：面板开着，搜索框 5 秒没有焦点。本段没有改这个故事与 `power-k.ts`；归档的台账里这个故事没有失败过，所以不当已知偶发，先查。
  - **线索**：失败时的输入框 `radix-_r_5p_` 与第一次打开时的是同一个元素。选中 OPS Triage 关掉面板约 250 毫秒之后故事就再开，第一次的面板还没卸下。
  - **根因**：ModalCore（`web/packages/ui/src/modals/modal-core.tsx`）的背景与面板是 Headless UI 2.2.10 的两个过渡子项，退场各 200 毫秒，谁先结束不定。
    1. 面板先结束时，Headless UI 给它 `hidden`，等背景结束。藏起的搜索框失焦（`relatedTarget` 为空），ModalCore 的 `keepFocusIn` 把焦点交给对话框元素。
    2. 此时再按 Cmd+K，过渡的根在原地反转退场。退场中它报给 Dialog 的状态是 Open|Closing，Dialog 一直“开着”，焦点陷阱的特性不变，初始焦点不重跑。面板没有重挂，搜索框的 `autoFocus` 也不再起作用。焦点于是留在对话框上。
    3. 检查点 1 两种引擎 9 路并行，firefox 的面板那一次先于背景结束。
  - **证据**（探针在 `L/probes/`，结果在 `L/cp1-h20-reopen.jsonl`、`L/cp1-h20-lever.jsonl`）：
    - 自然时机五种（照故事、立即、等卸下、150 与 300 毫秒）× 三种引擎 × 5 次，75 次全过。其中 25 次在退场中重开，焦点都在搜索框上；按键之前从未见面板先于背景藏起。
    - 杠杆：只把背景的退场拉到 1.5 秒（面板先结束），600 毫秒时重开 14/15 败，三种引擎都有，形状同上（焦点事件依次是面板 `hidden`、搜索框 `focusout`、`keepFocusIn` 的 `focus()` 给对话框）。过的那一次按键时面板已卸下。
    - 对照：同一杠杆下等卸下再开 15/15 过；反过来只拉长面板（背景先结束）15/15 过，其中 11 次在退场中重开、焦点在搜索框。
  - **修法**：在测试手法。`openCommands` 按键之前先等页面上没有模态对话框（`modalDialog` 计数 0）。退场中 `aria-modal` 仍为 true，藏起的面板也算在内，所以等到的是卸下。29 处调用、11 个文件一并受益：I18（`E/stories/issue/i18-search.spec.ts:426`）等的是 `combobox` 计数 0，面板一藏起就成立，落在同一个窗里。
  - **产品一侧**：恰在面板与背景结束之间重开，搜索框没有焦点，要点一下或按 Tab。自然时机 75 次未见，窗口小于一帧。照负责人的范围（a11y 与界面细节）记为观察，归 v0 之后（§7）。
  - 与 plan 的出入：T16 是 plan 之外由检查点 1 加的一件。“变异”一栏用修前的 RED 代替：修法只加一行等待，去掉它就是修前。
- **T17（检查点 1 之后的分支 CI）**：
  - **现象**：CI 47297253578（`36726e91`，Linux）的 e2e (2) 里，F11 (page) [s3]（chromium）败在 `E/stories/files/f11-editor-images-page.spec.ts:161`，T13 加的“纯文本粘贴之后复制品仍在”收到 `[]`。trace 的快照：点击之后图片被选中，`Ctrl+End` 之后不再选中，`ArrowRight` 之后又选中，全程没有间隙光标。
  - **根因**：T13 的 `caretAtEnd`（点击、`ControlOrMeta+End`、`ArrowRight`）在两个平台上不是同一件事。
    1. macOS 上是 `Meta+End`：Playwright 1.63.0 的 macOS 编辑命令表没有它，按了不动选区。点击已选中末尾的图片，`ArrowRight` 由 gapcursor 插件得图片之后的间隙光标。T13 的探针都在 macOS 上。
    2. Linux 上是 `Control+End`：浏览器原生把 DOM 光标移到图片之前那段文字的末尾。ProseMirror 读到这次移动之后，`ArrowRight` 从段末选中下一个块，即图片（`captureKeyDown` → `selectHorizontally` → `moveSelectionBlock`）。被拒的粘贴替换它，撤销放回 NodeSelection，纯文本粘贴把它删掉。
    3. ProseMirror 只在 `selectionchange` 时读这次原生的移动，Chromium 在后面的输入事件之后才派发它（本机 11–12 毫秒）。两键相隔 3 毫秒时 `ArrowRight` 仍看到图片被选中、照样得间隙光标；CI 的 trace 里相隔 38 毫秒，移动先被读到。所以这是一个竞态，不是每次：同一次运行里 F11 (page) [local] 在 e2e (1) 上过了。主控转述时写的“CI 上每次如此”不对，以此为准。
  - **证据**（探针在 `L/probes/f11-linux-end.spec.ts`，以 `Meta+ArrowDown` 即 macOS 的“移到文档末尾”代 Linux 的 `Control+End`）：
    - 只换键：`t17-red` 4/4、`-webkit` 2/2 过，竞态没有出现。
    - 等 ProseMirror 读到移动再按 `ArrowRight`（`t17-red-settle`）：chromium [local] 与 [s3] 都败在 `:161`、收到 `[]`，两次拒绝都是 text 18 → node 19，与 CI 的 trace 相同。firefox、WebKit 的 `Meta+ArrowDown` 不移选区，照过。
    - 页内的事件记录（`t17-red-events`）：`ArrowRight` 的 keydown 时 ProseMirror 仍在 node 19，DOM 已在段末，`selectionchange` 在其后。
    - 对照 `t17-ctl-story-key-settle`：故事原来的键加同样的等待，chromium 照过，ProseMirror 3 秒都停在 node 19。失败来自原生的移动，不来自等待。
  - **修法**：只改故事。
    - 以图片结尾的一处（`refuse`）用新的 `caretAfterImage`：点击图片本身（它的 `onMouseDown` 派发 NodeSelection），`ArrowRight` 由 gapcursor 插件得间隙光标，随即断言 `.ProseMirror-gapcursor` 计数 1。只用 ProseMirror 自己的选区，与平台的原生移动和事件的时机无关；光标放错就在放的地方失败。
    - 两处空正文（目标与归档的新工作项）只点击。
  - **其他用 `ControlOrMeta+End` 的四处**（`E/fixtures/intake-files.ts:149`、`E/stories/collaboration/h11-intake-images-page.spec.ts:107`、`E/stories/files/f18-default-deployment.spec.ts:152`、`E/stories/issue/editor-review-interactions.spec.ts:161`）：写手逐个核过，两种平台上测的是同一件事（空正文，或文件粘贴插在 `selection.from` 不替换选区，或断言与位置无关），都在 CI 上过，不改。`End`/`Home` 也有同样的平台之分（10 处），没有逐个核，交 v0 之后（§7）。
  - 与 plan 的出入：T17 是 plan 之外由检查点 1 的分支 CI 加的一件，P1a 因此是 17 个 Task，超过设计 `:443` 估计的 16 个。简报的 RED（只换键）没有失败，写手加了“等读到再按”的一种与对照，才得 RED 并证明它从哪来。

## 4. 证据

### 4.1 启动任务的普查（T3，`L/t3-census.md`）

- **基线**：HEAD `03e48a6f`，只读（`git grep`、读代码、只读的脚本）。足迹表 `L/t3-footprints.md` 有六个启动任务各一行（锁什么、读写什么、file:line），另列 `BS` 的 33 个 `new*World` 与 5 个别名的世界函数等不等。
- **会等的世界**只有 `newObservedIssueWorld*`、`newPoolWorld` 与带 `&requestQueries{}` 的 `newIssueWorldOnRequests`。plan 点名的 `newObservedEndingWorld`、`newObservedMemberWorld`、`newObservedPrivateWorld` 都不等。
- **候选的数**（`t3-candidates-2`）：A（spec 的文件级式子）113 个文件、196 个顶层测试，与 spec 相符；B（plan 的函数级式子）83 个、110 个；U = A ∪ B 是 109 个、218 个；W（U 中用会等的世界的）5 个。**普查的候选 C = U − W：104 个文件、213 个顶层测试。** 逐个读过的 46 个写在脚本的 `RULINGS` 里，其余 167 个按判据推出的规则判（`t3-census-rows-2`）。
- **按类、按处理**：

| 类 | 行数 | 处理 |
|---|---|---|
| 不相交 | 71 | 全部不需要 |
| 无应用 | 53 | 全部不需要 |
| 门控 | 37 | 全部不需要 |
| 项目锁 | 27 | 25 个不需要；1 个已等（`newTransferRace`）；1 个是 m-2，交 T4 Step 5 |
| 墓碑（清除），新分出的类 | 6 | 4 个不需要，**2 个要等** |
| 表锁 | 6 | 全部不需要 |
| 自动归档 | 5 | 全部不需要 |
| 资产行 | 4 | 全部不需要 |
| 单连接 | 2 | 全部不需要 |
| 会话 | 2 | 全部不需要 |

- **要等的合计 2 个**，远低于约 40，所以 T4 不拆。预想的项目锁、资产行、单连接三类都是 0：扣这些行的测试，探针几乎都认被测者自己。`requestBlocked` 经阻塞链认人；按语句名的探针不含启动任务的 `LockIssueProject`、`LockPlanningProject`、`LockAssets`。两个要等的：

| 测试 | 判据 | 处理 |
|---|---|---|
| `asset_parent_ports_test.go:23` `TestAssetParentLocksAndFacts` | 墓碑复原：`:74` 取 2020-03-04，把工作区、项目、工作项、评论、草稿各一行的墓碑写成它，早于清除界限（业务时钟此刻减 60 天）。还没跑的启动清除会把这些行物理删掉，`:90` 起读删除事实即缺行 | 第一把锁 `:49` 之前补 `waitForStartupRuns`（今天 `:36`，`a1f547fd`）。外来领导者：修前 5/5 败于 “facts lost”（`t4-red-tombstone`），修后 5/5 过（`t4-green-tombstone`），去掉等待 5/5 失败（`t4-mut-tombstone`） |
| `issue_relation_ownership_test.go:86` `TestLiveIssueDeletionLeavesRelationToEarlierProject` | 墓碑复原：`:97` 写死 2026-10-28，2026-12-27 00:00:00.123456 UTC 起早于清除界限 | 日期炸弹，主控裁定由 T4 修：墓碑改取 `business.Now()` 减保留期的一半（`f29420a2`）。修后不加等待（§3 的 T4）。业务时钟拨到 2026-12-28 时，修前败于 `relationDeletion` “no rows”（`t4-datebomb-red`），12-26 照过（`t4-ctl-datebomb-1226`），修后过（`t4-datebomb-green`） |

- **m-2**（`row_lock_fixture_acquisition_test.go:54`）另交 T4 Step 5：它的两处探针要求持有者直接出现在 `pg_blocking_pids` 里，不认阻塞链。替身与外来领导者都复现，已修（§4.2 的 T4）。
- **扣住三个连接的测试**（07.2 的“一并核”）：池的上限是 4，River 的 LISTEN 连接在池外，`periodic` 有 2 个 worker。以下三个都不需要等：
  - `TestDeletionInterleaving25`：三个删除任务停在屏障上，锁的是已删除项目下的行，启动任务都不碰。
  - `TestMarkAllReadPassesOverTheNotificationsAWorkItemsDeletionHolds`：修剪至多占第四个，恰好够。
  - `TestInvitationImageLockBoundary`：资产清理排在 logo 之后时，测试不再发新的请求。

  已在扣锁前等启动任务的四个另列在 `L/t3-census.md` §2。
- **两式都漏的缺口**：经别的文件的帮手扣锁、或经 API 写墓碑的测试，两个式子都选不中。按名字求传递闭包会涨到 894 个帮手、664 个测试，不可用；照实写在 `L/t3-census.md` §3，不补。
- **断言应用池连接数为 0 的 10 处**都是 `requestEventually` 式：启动任务借一个连接只让它多等一会儿，不判。

### 4.2 各 Task 的 RED、GREEN 与变异

“变异”一栏都 `restored=yes`；“对照”是预期存活或另作说明的运行。

| Task | 守的性质 | RED | GREEN | 变异 → 失败处 | 对照 |
|---|---|---|---|---|---|
| T2 | 局域网地址跳过 TUN、可覆盖、无合格地址即报错 | `t2-red-lan-tun-first`（24 败在 `/readyz`）；`t2-red-pure`（四格因性质失败） | `t2-green-pure`；`t2-green-lan` 48/48、`-webkit` 24/24 | `t2-mut-first-ipv4`、`-no-name-rule`、`-no-range-rule` → 第一格 | `t2-ctl-tun-first` 24/24 过（倒序下新规则跳过 TUN） |
| T5 | 前两处锁检查不被在途的分发误报 | `t5-red-nowait`（`55P03`，616µs） | `t5-green-nowait`；`t5-four` 4 × 10/10 | `t5-mut-nowait-no-wait` → `55P03` | `t5-probe-literal-order`（字面次序挡的是建工作项的请求） |
| T6 | 资产清理的间隔够这个测试用 | `t6-mut-cleanup-1m`（兼作 RED，守卫 `:34`） | `t6-purge`；`t6-retention` 12/12 | `t6-mut-cleanup-1m-final` → 守卫 `:34` | `t6-ctl-1m-no-guard`（守卫之前同一改动照过） |
| T4 | 墓碑类先等启动任务 | `t4-mech-tombstone`（替身）；`t4-red-tombstone` 5/5 | `t4-green-tombstone` 5/5；`t4-touched` 9/9 | `t4-mut-tombstone` 5/5；`t4-mut-order-late` → `t4-order` | `t4-probe-diff-tombstone`（只差两行） |
| T4 | m-2 先等启动任务再扣项目锁 | `t4-mech-m2`、`-isolated`；`t4-red-m2` 5/5 | `t4-green-m2` 5/5 | `t4-mut-m2-no-wait` 5/5 | `t4-probe-diff-m2` |
| T4 | 日期炸弹 | `t4-datebomb-red`（时钟 2026-12-28） | `t4-datebomb-green` | — | `t4-ctl-datebomb-1226` 过；`t4-ctl-relation-no-wait` 10/10 过 |
| T7 | Go 测试容器的端口在段内、不撞占用、重起换新口；两份不走样 | `t7-probe-vm-range`（Docker 挑口 20/20 败）；`t7-red`（新格因性质失败） | `t7-probe-band` 20/20；`t7-green`；`t7-under-load` 63/63；`t7-shard0`、`t7-shard1` | `t7-mut-pick-zero`、`-no-bind-check`、`-no-reservation`、`-same-port`、`-s3-pick-zero`、`-copies-drift`、`-allocated-not-refused` → 各自所守的格 | — |
| T8 | e2e 测试容器与回收器同上 | `t8-red`（七格因性质失败） | `t8-green-final` 12/12；`t8-s3` 6/6；`t8-under-load` 6/6 | `t8-mut-pick-zero-no-setup-final`、`-no-bind-check-final`、`-no-reservation-final`、`-same-port-final`、`-reaper-docker-picks-final`、`-allocated-not-refused-final` → 各自所守的格 | `t8-ctl-docker-picks-under-load`（Docker 挑口，三次败于绑定超时）；`t8-ctl-no-setup-clean` |
| T9 | 描述之下的点击等编辑器；F16 的展开等两种描述都有的 `.ProseMirror` | `t9-red-held-3`（i10、i11、F16 各 12/12 败） | `t9-green-held-3` 48/48；m4-detail、m4-cleanup、m5-content、m5-demo 三种引擎 | `t9-mut-i10`、`-i11`、`-f16` 各 12/12；`t9-mut-expand-editable` → F16 `:742` | `t9-mut-i8` 存活（按下即开的菜单） |
| T10 | 收集箱描述的定位唯一 | `t10-red-locator`（strict mode 两个元素） | `t10-green-locator`；`t10-intake-files`、`t10-m7-pages`、`-webkit` | `t10-mut-locator` → 探针 `:45` | — |
| T10 | H20 的窗口杀得死它守的变异 | — | `t10-ctl-h20-throttle`（无变异 3/3 过） | `t10-mut-h20-111` 94 毫秒、`-168` 52、`-206` 33（6 倍 3/3 与 1 倍三引擎都在窗口） | `:139` 的三个候选都死在 `:148`/`:141`（`t10-ctl-h20-late-seed`、`t10-mut-h20-139`、`-139-name`） |
| T11 | I4 先等新表再查表头 | `t11-red-8x-v2` 3/3（`aria-sort`） | `t11-green` 3/3；`t11-repeat` 12；m4-list 28 + 14 | `t11-mut-99-rows` → `:116`；`t11-mut-aria-sort` → `:117` | 拆分 `t11-pure-move`、`t11-list-compare` |
| T12 | G2 的日子由拨好的时钟定 | `t12-red-midnight`（“Active cycle”） | `t12-green` 3/3；`t12-m6-pages` 90、`-webkit` 45 | `t12-mut-next-midnight`、`t12-mut-real-clock` → 状态断言 `:85` | `t12-probe-at-once` 过（不跨日，不算复现） |
| T13 | F11 的光标不替换复制品 | `t13-red-copy-deleted`（Received `[]`）；`t13-probe-hold`、`-webkit`（三种引擎中止） | `t13-green`；m5-content 42 + 21；`t13-repeat` 15；`t13-green-hold`、`-webkit` | `t13-mut-no-arrowright` → 新断言 | `t13-observer-unchanged`（观察器一行不改） |
| T14 | C7 的慢退场挡得住 | `t14-rate4` 39/40（形状 1）；`t14-red-story-3` 5/5（杠杆） | `t14-green-hold-2` 15/15；`t14-green-natural` 40/40；`t14-green-rate4` 40/40；m4-collaboration 86 + 43 | `t14-mut-revert`、`t14-mut-revert-rule` 5/5 → `:52`/`:55` | `t14-ctl-always` 5/5 败（证伪候选 3）；拆分 `t14-pure-move`、`t14-list-compare` |
| T17 | F11 的光标在任何平台都落在图片之后 | `t17-red-settle`（chromium 两支都败在 `:161`，收到 `[]`）；`t17-red-events`（竞态） | `t17-green` 2、`-webkit` 1；`t17-repeat` chromium × 5；`t17-green-slow`、`-webkit`（CI 的慢节奏，12 次放光标都是间隙光标） | `t17-mut-no-arrowright` → 间隙光标的断言 `:28` | `t17-ctl-story-key-settle` 过（原键加等待，失败来自原生移动）；`t17-red`、`-webkit` 只换键 6/6 过 |
| T16 | 面板关完再开，搜索框得焦点 | `cp1-h20-lever-backdrop-600` 14/15；`cp1-h20-story-lever-red` 3/9、`-webkit`（故事的杠杆拷贝，败在 `:77`） | `t16-lever-green` 10/10、`-webkit` 5/5；`openCommands` 的调用者在五个页面配置三种引擎全过（`t16-m7-pages` 16 + 8、`t16-m4-collaboration` 56 + 28、`t16-m6-pages` 6 + 3、`t16-m5-content` 26 + 13、`t16-m6-acceptance` 6 + 3） | 修前即变异（只加一行等待） | 自然时机 75/75 过（`cp1-h20-probe-*`）；`cp1-h20-lever-backdrop-gone` 15/15、`-panel-600` 15/15 过 |
| 修复轮（整审次要 2） | 被拒而重起时每次打印原因（口、`start k of 3` 与原因）；纯检查自己不再往日志打与真拒绝同形的警告 | 修前没有测试钉住这一打印；改前的三份日志各有 5 行假警告（`fx-ctl-refused-lines-before`） | `fx-host-port` 12 过、日志没有 “refused on start”（`fx-host-port-no-refused-lines`） | `fx-mut-no-warn`（`E/fixtures/host-port.ts` 的 `console.warn(` → `void (`）→ 只败第 5、7 格的 `expectRestarts`（Expected length 2、1，Received 0） | — |

T7 的 Step 1 实录了 Docker Desktop 拒绝显式端口的两种文字（`t7-probe-refusal-text-4`），进了两份 `TestHostPortRefused`：

- 不带 HostIP：“ports are not available: exposing port TCP 0.0.0.0:p -> 127.0.0.1:0: listen tcp 0.0.0.0:p: bind: address already in use”；
- HostIP 127.0.0.1：“… listen tcp4 127.0.0.1:p: bind: address already in use”。

### 4.3 偶发清单

**空。** 进 P1a 时可能进清单的三件都查到根因并修好：

- C7（M6-01）：T14，§3。
- m-2（M7-M8-07.5）：T4，由“已核”改为“已修”。
- F11 的中止读（M6-07）：T13、T17，根因在故事的光标。

检查点 1 查出的 H20 一例（面板关完之前再开）也查到根因并修好：T16，§3。

M6-01 不因此由 P1a 关闭，照设计 §12 的 P8 一行由 P8 复核（§7）。

仍按环境处理、不算偶发的两种：

1. **Go 回收器的端口**：testcontainers-go v0.44.0 的 `RYUK_PORT` 是容器里的口，每次 `go test` 有一个由 Docker 挑的主机口。这一签名出在 Go 的回收器上，照 README（`README.md:33`）只重跑一次、记下；出在自己起的 Postgres、S3 容器上（Go 与 e2e），就是修法没管住，先查。
2. **Docker 守护进程超时**：照 README（`README.md:34`），同一 HEAD 以新前缀整套重跑一次，连续两次停下查资源。

P1a 期间本机没有因这两种重跑过，台账没有这样的记录。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `03e48a6f` | 七项全 0：`cp0-gen-check` 6.3 秒、`cp0-lint-go` 6.9、`cp0-test-shard0` 586.9（bootstrap 457.110）、`cp0-test-shard1` 654.4（bootstrap 649.236，第 1 路的停查基线，+30 = 679.2）、`cp0-lint-web` 3.2、`cp0-knip` 2.4、`cp0-test-web` 0.5（turbo 缓存）、`cp0-build-e2e` 286.1（598 passed，4.7m；TUN 开着，C8/C12 的 24 条照过） | 未推送 |
| T8 之后（主控，T8 的 Step 7） | `d366d58a` | — | 分支 CI 47140847573 attempt 1 全绿，见下表 |
| 检查点 1（`final.sh cp1`，T15 的 Step 4） | `52626849` | 七项全 0：`cp1-gen-check` 4.9 秒、`cp1-lint-go` 2.1、`cp1-test-shard0` 607.1（bootstrap 474.575）、`cp1-test-shard1` 652.7（bootstrap 645.232，在停线 679.2 之内）、`cp1-lint-web` 3.9、`cp1-knip` 2.6、`cp1-test-web` 0.5、`cp1-build-e2e` 284.1（605 passed）。页面配置：`cp1-m7-pages` 1 败 201 过（firefox 的 H20，T16），其余全过：`m7-pages-webkit` 100（1 跳过，H8 的 WebKit 跳过）、`m6-pages` 90 / 45、`m6-acceptance` 24 / 12、`m4-list` 28。跑到 `m4-list-webkit` 时本机注销（非重启），同一 HEAD 以前缀 `cp1b` 只补没到的九次，全过：`m4-list-webkit` 14、`m4-filters` 44 / 22、`m4-detail` 88 / 44、`m4-collaboration` 86 / 43、`m5-content` 42 / 21。`t15-default-list` 605、`t15-no-ci-change` 0（T16 改动之后） | 见下一行 |
| T16 之后（主控） | `36726e91` | `t16-e2e-checks` 0；`openCommands` 的调用者三种引擎全过（§4.2）；`rv-gate` 七项全 0（`rv-gate-test-shard1` 的 bootstrap 651.614） | 分支 CI 47297253578：e2e (2) 的 F11 一败，其余全过，见下表；交 T17 |

各次 CI 的作业（秒），映像都是 `ubuntu-24.04` 的版本号：

| 运行 | server (0) 作业 / Test / bootstrap | server (1) 作业 / Test / bootstrap | web 作业（Lint / Unit / Build） | e2e (1) 作业（E2E） | e2e (2) 作业（E2E） |
|---|---|---|---|---|---|
| 47140847573（T8 之后，`d366d58a`） | 865 / 725 / 514.5，映像 20261122.23.1 | 996 / 955 / 927.9（77.3%），20261122.23.1 | 1172（94 / 1020 / 15，Unused code 6），20261129.29.1 | 833（714），20261129.29.1 | 1115（971），20261129.29.1 |
| 47297253578（检查点 1 之后，`36726e91`） | 912 / 761 / 528.4，映像 20261129.29.1 | 800 / 774 / 751.9（62.7%），20261129.29.1 | 804（65 / 690 / 11，Unused code 4），20261129.29.1 | 1047（932），20261129.29.1 | 1052（922，F11 一败，T17），20261129.29.1 |
| 47307054481（最终分支 CI，`86a4ded4`） | 818 / 691 / 503.1，映像 20261129.29.1 | 830 / 796 / 774.5（64.5%），20261129.29.1 | 790（63 / 676 / 10，Unused code 4），20261129.29.1 | 1154（1012），20261129.29.1 | 899（787），20261129.29.1 |
| 47315205446（合并之后的 main CI，`8b82bb37`，与 `86a4ded4` 同树） | 1073 / 886 / 601.2，映像 20261129.29.1 | 801 / 767 / 746.2（62.2%），20261129.29.1 | 1256（104 / 1099 / 20，Unused code 6；1500 的 83.7%），20261129.29.1 | 806（679），20261129.29.1 | 972（852），20261129.29.1 |

- **出处**：47140847573 一行取自 `t15-ci-47140847573`（GitHub 的作业接口与作业日志，只读；原件在 `L/ci-t15/`）；47297253578 一行取自 `cp1-ci-47297253578`（原件 `L/ci-cp1/`），47307054481 一行取自 `fin-ci-47307054481`（`L/ci-fin/`），47315205446 一行取自 `main-ci-47315205446`（`L/ci-main/`）；后三次的各步由 P1b 的 `draft-ci-steps` 从这三份原件逐个作业读出。映像是日志里 “Image: ubuntu-24.04” 下一行的 `Version:`。台账 `progress.md:251` 把整次运行的映像记成 20261122.23.1，实际只有 server 两路是；web 与 e2e 两片在 20261129.29.1，与 `L/t14-margin.md` 相符。
- **比例与线**：括号里的百分比是 bootstrap 占 `go test` 期限 1200 秒的比例。显式主机端口第一次在 Linux 的并行包里跑，没有 M6-M8-05 的签名。
- **web 作业**：47140847573 上 1172 秒，是 25 分钟期限 1500 秒的 78.1%，在八成（1200 秒）之内。Lint、Unit、Build 三步对 main 46443794839 的 63 / 682 / 10 秒（`t1-ci-46443794839`，映像 20261122.23.1）都约 1.5 倍；本段没有改 `web/` 下的代码，只改了 e2e、Go 的测试与测试助手。同一映像 20261129.29.1 上是 1172 与 804 秒（47297253578，Lint 94 / 65 = 1.45、Unit 1020 / 690 = 1.48），同树同映像上是 1256 与 790 秒（47315205446 与 47307054481，Lint 104 / 63 = 1.65、Unit 1099 / 676 = 1.63），各步约同比例，是 runner，不是映像（M7-M8-11 的判别法“各步同比例是 runner”）。1256 秒是 1500 的 83.7%，越过八成的报告线，主控已报告负责人（§9）。

**e2e 每片的余量**（T14 的 Step 5，`L/t14-margin.md`，`t14-margin-ci`）：

| 运行 | 片 | 作业（秒） | E2E 一步（秒） | 映像 | Playwright |
|---|---|---|---|---|---|
| main 46406483846（`d7f0a840`） | e2e (1) | 819 | 688 | 20261122.23.1 | 302 passed (11.4m) |
| | e2e (2) | 970 | 863 | 20261122.23.1 | 297 passed (14.3m) |
| main 46429329789（`d7c08675`） | e2e (1) | 783 | 675 | 20261122.23.1 | 302 passed (11.2m) |
| | e2e (2) | 949 | 819 | 20261122.23.1 | 297 passed (13.6m) |
| main 46443794839（`1302cb43`） | e2e (1) | 1096 | 981 | 20261122.23.1 | 302 passed (16.3m) |
| | e2e (2) | 1213 | 1076 | 20261122.23.1 | 297 passed (17.9m) |
| 分支 47140847573（T8 之后，`d366d58a`） | e2e (1) | 833 | 714 | 20261129.29.1 | 308 passed (11.9m) |
| | e2e (2) | 1115 | 971 | 20261129.29.1 | 302 passed (16.1m) |
| 分支 47297253578（检查点 1 之后，`36726e91`） | e2e (1) | 1047 | 932 | 20261129.29.1 | 308 passed (15.5m) |
| | e2e (2) | 1052 | 922 | 20261129.29.1 | 1 failed、301 passed (15.3m)（F11，T17） |
| 分支 47307054481（最终分支 CI，`86a4ded4`） | e2e (1) | 1154 | 1012 | 20261129.29.1 | 308 passed (16.8m) |
| | e2e (2) | 899 | 787 | 20261129.29.1 | 302 passed (13.1m) |
| main 47315205446（`8b82bb37`，与 `86a4ded4` 同树） | e2e (1) | 806 | 679 | 20261129.29.1 | 308 passed (11.3m) |
| | e2e (2) | 972 | 852 | 20261129.29.1 | 302 passed (14.2m) |

- **映像的快慢**：同一映像 20261122.23.1 上，同一片相差约 1.4 倍（e2e (1) 783–1096、e2e (2) 949–1213 秒），三次 main 的树只差收尾的文档提交，所以这是 runner 的快慢。20261129.29.1 上也一样：同树的 47307054481 与 47315205446，e2e (1) 是 1154 与 806 秒（1.43 倍）。两个映像谁快谁慢，从这七次分不出来，照规则两边都按快映像 × 1.30 取大者。后三次的出处同上一张表。
- **比期限**（35 分钟 = 2100 秒；八成 1680 秒；30 分钟报告线 1800 秒，按每片的作业计）：

| 片 | 最坏值（秒） | × 1.30 | 加本段的增量之后 × 1.30 | 占 2100 |
|---|---|---|---|---|
| e2e (1) 作业 | 1096（20261122.23.1） | 1425 | 1425 + 29 × 1.30 ≈ 1462 | 69.6% |
| e2e (2) 作业 | 1213（20261122.23.1） | 1577 | (1213 + 29) × 1.30 ≈ 1615 | 76.9% |
| 20261129.29.1 的最坏（47307054481 的 e2e (1)） | 1154 | 1500 | (1154 + 29) × 1.30 ≈ 1538 | 73.2% |
| E2E 一步（最坏，e2e (2)） | 1076 | 1399 | (1076 + 29) × 1.30 ≈ 1437 | 68.4% |

- **结论**：最坏是 e2e (2)，约 1615 秒（76.9%），余量约 485 秒，在八成与 30 分钟的报告线之内。P1a 不需要报告负责人，也不改作业结构（P1b）。“本段的增量”的取法见 §6。

## 6. 时长

本段给各处加的时长（本机），按 Task：

| Task | 加的 | 本机的数 |
|---|---|---|
| T2 | `lan-address` 四格纯检查，不开浏览器 | spec §2.14 估不到 1 秒 |
| T4 | 两处 `waitForStartupRuns`，都在第 0 路（cksum 桶 0、38）；第 1 路只有改了日期、不加等待的一个（桶 96） | 每处至多多出启动任务跑完的 1–3 秒；第 1 路 `t4-shard1` 636.958 秒（检查点 0 649.236，−12.3） |
| T5 | 四处 `waitForFanouts` | 没有在途的分发时立即返回；`t5-four` 四个测试各 10 次都过 |
| T6 | 守卫只读配置 | 不加时长 |
| T7 | 显式端口（每次起容器先选口、试绑）；`archtest` 一格 | 第 0 路 `t7-shard0` 467.037 秒（检查点 0 457.110，+9.9，含 T4 的两处等待）；第 1 路 `t7-shard1` 664.494 秒（+15.3，低于 679.2 的停线） |
| T8 | `host-port` 七格纯检查；全局准备先选回收器的口 | 七格连同 s3 夹具的自检 5 条共 17.5 秒（`t8-green-final`，后者起容器） |
| T9 | 描述之下的点击先等编辑器挂上：i10、i11 各一处，F16、F9、F18 的展开 | 编辑器在标题之后约 0.25–0.4 秒挂上（spec §2.7）；T14 估默认套件里七处、每处约 0.3 秒，合计约 2 秒 |
| T10 | 无（H20 不改，定位不费时） | H20 第一个测试前后 6.6/7.4/7.4 → 6.5/7.6/7.1 秒（chromium/firefox/WebKit，噪声） |
| T11 | 15 秒只是期限，平时不多用 | 四条在 chromium 各 6.4–6.9 秒（`t11-repeat`） |
| T12 | G2 多起一个 nerve | chromium 550 → 822–823 毫秒（+0.27 秒，`t12-before`、`t12-green`）；m6-pages 里 chromium 974 毫秒、firefox 1.8 秒、WebKit 1.2 秒 |
| T13 | F11 多一次 ArrowRight 与一条断言 | F11 每条约 13 秒（改前 12–13 秒） |
| T14 | 重开之前等 `data-closed` | `data-closed` 在 +3–33 毫秒到；C7 本机 2.4–2.9 秒 |
| T16 | `openCommands` 按键之前先等页面上没有模态对话框（29 处调用） | 每次多一次计数检查，面板早已卸下时立即过；紧接着关面板再开的几处多等完退场，约 200 毫秒 |
| T17 | F11 的两次拒绝：点击图片、`ArrowRight` 与一次间隙光标的断言，代替点击、`Ctrl+End`、`ArrowRight`；空正文两处少两次按键 | 量级可忽略（每次放光标多一次计数检查） |

- **默认套件两片的增量**（`L/t14-margin.md`，照 M6、M7 的写法）：
  - T8 之后的分支 CI 已含 T1–T8，之后提交的增量里：G2 按 spec §2.14 的上界 3–5 秒算（本机实测只多 0.27 秒），T9 约 2 秒，I4 的 15 秒只是期限，F11、C7 是毫秒级。
  - 合计本机约 5–7 秒，以 M6/M7 上界所取的 CI 倍数 f = 3.6–4.1 算，CI 上约 18–29 秒。
  - 按最坏全落在较慢的一片，§5 的表取 29 秒。
- **bootstrap 第 1 路**：本机检查点 0 是 649.236 秒，T4 之后 636.958，T7 之后 664.494，没有越过 +30 秒的停线；检查点 1 是 645.232 秒（`cp1-test-shard1`），整审时的 `rv-gate-test-shard1` 是 651.614 秒，终检的 `fin-test-shard1` 是 653.148 秒，都在停线 679.2 之内。CI 上第 1 路在 47140847573 是 927.9 秒（77.3%），映像 20261122.23.1；之前三次 CI 是 909.1、868.7、734.4 秒（47097112202、47091793530、46443794839，`t6-ci-logs-2`，映像未记）。

## 7. 交给 P1b、P5、P6 与 P8

**给 P1b**（spec §5；照设计 `:448` 加第三路、拆 web 作业、日期炸弹的扫查）：

1. **日期炸弹的扫查（C3）**：普查列出了另两处写死的日期，它们不在候选里、本段没有判：
   - `server/internal/bootstrap/asset_content_test.go:43`，2026-11-03，store 级的适配器测试；
   - `server/internal/bootstrap/issue_trim_jobs_test.go:36`，2020 年的版本时刻。

   本段自己修了 `issue_relation_ownership_test.go` 的一处（`f29420a2`，§4.1）。

   这两处不是全集，C3 的扫查要自己全量扫，不以这两处为名单：`git grep -n 'time.Date(2026' -- server/internal/bootstrap` 今天命中 17 处、13 个文件，上面第一处之外还有 16 处（例如 `asset_mac_test.go:64`、`purge_test.go:34`）。整审看过的几处都是注入的时钟或假对象，不是炸弹（整审观察 5）。
2. **e2e 两片不均**：e2e (2) 比 e2e (1) 多 10–35%（§5 的表，到 47297253578 为止）。Playwright 按条数平分，页面故事多的一片慢。这是 P1b 调分片时的一个数据。之后的最终分支 CI 47307054481 上反过来，e2e (1) 1154、e2e (2) 899 秒；同树的 main 47315205446 是 806 与 972 秒（P1b 照这些数重写，交 P4）。
3. **web 作业**：47140847573 上 1172 秒，是 1500 秒的 78.1%；三步同比例约 1.5 倍，不是单测涨了。同一映像 20261129.29.1 上是 1172 与 804 秒、同树同映像上是 1256 与 790 秒，各步约同比例，是 runner（§5）。合并之后的 main CI 47315205446 是 1256 秒（83.7%），越过八成的报告线，主控已报告负责人；P1b 照 §15 C5 拆 web 作业。
4. **Go 第 1 路**：CI 上 bootstrap 927.9 秒，是 `go test` 期限 1200 秒的 77.3%（47140847573，映像 20261122.23.1）；之前三次 909.1、868.7、734.4 秒；之后三次 751.9（62.7%）、774.5（64.5%）、746.2 秒（62.2%）（47297253578、47307054481、47315205446，映像都是 20261129.29.1）。本机检查点 0 是 649.236 秒，T7 之后 664.494，终检 653.148。本段的两处启动等待都落在第 0 路。P1b 照 §15 C1 加第三路。
5. **映像**：本段 CI 上同时见到 20261122.23.1 与 20261129.29.1 两个映像（§5），各次的秒数照 M7-M8-11.2 按映像记。

**给 P5：M7-M8-07.4 的逐写缺口**（`HO8/M7-closeout.md:153`）。

- **缺口**：契约里 `planning` 有 16 个写、`asset` 有 4 个写，`writesOnAProject` 按标签排除它们。点名的自有锁序测试在 `planning` 只盖转移与页面偏好，在 `asset` 只盖复制与内容：
  - `BS/planning_transfer_lock_test.go:22`、`:83`；
  - `BS/planning_preferences_lock_test.go:55`；
  - `BS/assets_lock_order_test.go:18`、`:59`；
  - 加上 `issue` 的目录驱动测试 `BS/issue_write_locks_test.go:239`。
- **P5 要做的**：把这两个标签的每个写读测试对到锁序测试（路径或帮手 → 测试），不以 operationId 的 `git grep` 为据，因为锁序测试里一般不出现 operationId。没有的，照 `TestEachIssueWriteLocksItsProjectFirst` 补目录驱动的锁序测试。按标签的登记守不住“每个写”，目录驱动的测试就是这两个标签的守卫。

**给 P6：配对核对的允许类别**。

- `E/stories/smoke/` 下标题不带故事编号的文件是允许的类别，不进分母（主控）：
  - 本段的 `lan-address.spec.ts`，标题以 “LAN address” 开头；
  - 本段的 `host-port.spec.ts`，标题以 “host port:” 开头；
  - 已有的 `clock-lifecycle`、`image-reference-catalog`、`static-resources`。
- `s3-lifecycle.spec.ts` 的五条标题以 `S3 fixture:` 开头（`:14`、`:56`、`:80`、`:94`、`:106`）。按“编号开头”认的检查会把它当成故事 S3，P6 的机械检查要把它分开（re-102 o7）。

**给 P8**（spec §5；设计 §12 的 P8 一行）：

1. **偶发清单**：本段的偶发清单为空（§4.3），没有带重跑规则的项进发布前清单。
2. **C7（M6-01）的复核**：P8 的最终检查与最终分支 CI 都不复现，才算过；复现则 P8 修或报告负责人。M6-01 不由 P1a 关闭，永不挪到 v0 之后；收尾时仍未过，写进最终报告请负责人知悉。修法与根因见 §3 的 T14：故事今天在 `E/stories/issue/command-theme-interactions.spec.ts`。
3. **m-2 与 F11**：都已修、不在清单，spec §5 的“数再现”不适用。它们在 P8 的检查里再失败，就按新的问题查根因，不当已知偶发重跑。
4. **Go 回收器的端口与守护进程超时**：照 README 的本机说明记（`README.md:32-37`，§4.3）。

**观察（上游，只记）**：主线程忙到 React 一帧之内提交不了时，Headless UI 2.2.10 的过渡会被跳过（§3 的 T14）。退场少了 200 毫秒的淡出；`t14-rate4` 的 r6 里，进场也少了 300 毫秒的淡入。面板照常开、关，焦点与按键不受影响，用户无从察觉为缺陷。上游 `transition()` 同此，本仓的补丁只让 `waitForTransition` 跟住后来替换的过渡。

**v0 之后**（已在设计 §11.3）：M6-13 的产品一半，即预留编辑器的高度或下拉跟随，由收尾移入 `docs/v1/handoffs/M8-closeout.md`。

**v0 之后（本段加）**：ModalCore 的对话框，在面板退场结束、背景还没结束的那一刻再开，焦点留在对话框上，不在它的第一个字段（§3 的 T16）。修法候选是 Dialog 由关转开时，若面板没有卸下就重新放焦点。收尾时移入 `docs/v1/handoffs/M8-closeout.md`。

**v0 之后（本段加，T17）**：本机（macOS）与 CI（Linux）按键的语义不同的测试。`ControlOrMeta+End` 在 macOS 上是 `Meta+End`，Playwright 的编辑命令表没有它，不移光标；`End`、`Home` 在 macOS 上只滚动；在 Linux 上它们是原生的移到末尾、行首或行尾。都在 CI 上过，但本机验证时与 CI 测的不是同一件事。`ControlOrMeta+End` 的四处已由 T17 的写手核过（§3）；`End`/`Home` 的十处没有逐个核：`E/stories/collaboration/h11-intake-content-page.spec.ts:107`、`:308`，`E/stories/files/f16-content-lifetime-page.spec.ts:119`，`E/stories/issue/editor-loading.spec.ts:150`，`E/stories/issue/i1-create-issue.spec.ts:79`，`E/stories/issue/i2-description.spec.ts:81`，`E/stories/issue/list-interactions.spec.ts:128`、`:131`，`E/stories/project/p6-states-page.spec.ts:302`，`E/stories/workspace/w11-guest-bounds.spec.ts:259`。收尾时移入 `docs/v1/handoffs/M8-closeout.md`（设计 §11.3 已记）。

## 8. 文档

P1a 改的文档（产品行为没有变）：

- **T1 `62a1e68c`**：
  - `HO8/M7-closeout.md` 的 M7-M8-11.1 回填（今天 `:208`）；
  - 本记录的骨架；
  - 设计 §12 的 P1a 一行（`:447`）与 §14 的 P1a 一行（`:513`）。
- **主控 `512972a9`**：设计抬头 `:5` 的“当前文档分支”。
- **T8 `d366d58a`**：`README.md` 的“开发环境”加“本机的测试容器与 Docker”一条（`:32-37`）；“端到端测试”加一条指回去（`:102`）。
- **T15（本段的文档提交）**：
  - 二十行交接的“处理结果（M8/P1）”与 M7-M8-07.4 一行：`HO8/M3-closeout.md` 1 处、`M5-closeout.md` 3 处、`M6-closeout.md` 5 处、`M7-closeout.md` 12 处。M7-M8-08.5 写“处理结果（M8/P1，写明关闭）”。
  - 本记录的状态行与 §1–§8，§9 留作待填。
  - 设计 §14 的 P1a 一行：仍是“进行中”，加了“Task 全部完成，待检查点 1、整审与集成”。

  行号：交接里的处理结果都插在原条目之下，所以其后的行号后移。spec、plan、预检与台账引用的交接行号是基线 `21d0617a` 上的，不改；本记录 §2 给的是 T15 之后的行号。
- **修复轮 `b224acfa`**（整审的次要 4 与观察 3、5、6、7）：本记录的数与过时的句子（§3 的 T8、T9、T16，§6、§7）；`HO8/M7-closeout.md` 的 07.2 处理结果加半句；设计 §11.3 加 1 行，写在 `:436` 的行内，“共 126 行”改 127 行（`:436`、`:503`），设计的行号不动。
- **主控 `86a4ded4`**（T17 与检查点 1 之后的分支 CI）：本记录的状态行、§1、§3 的 T17、§4.2、§5（47297253578 一行）、§6、§7；设计 §11.3 加 T17 的一条，127 改 128 行（`:436`、`:503`）。
- **P1b 的 T1 回填**（2026-12-05，P1b 阶段记录 §8）：本记录的状态行、§1 的规模、§2 的 M6-07 一行、§4.2 的修复轮一行、§4.3、§5 的两张表（47307054481、47315205446）与其后的句子、§6、§7 的第 2–4 条、本节与 §9；`HO8/M6-closeout.md` 的 M6-M8-07 处理结果带上 T17；spec 的状态行与 §4 的勾选、plan 的抬头；设计 §14 的 P1a 一行。
- **没有改的**：
  - spec、plan 的正文；
  - `docs/v0/frontend-changes.md`：T13 没有改编辑器；
  - 设计 §12 的 P8 一行：C7 的判据已在。
- **检查**：`t15-doc-links`（`doc-links.py`）、`t15-keywords`（`node tools/keywords.mjs`），结果见台账。

## 9. 审查与集成

由 P1b 的 T1 照 P1a 的台账（`progress.md:418-480`）与两份审查的原文（台账的 `review-whole-branch.md`、`review-limited.md`）回填；P1a 的台账随归档保存。

1. **整分支审查**（`fable`，只读，2026-12-04；范围 `21d0617a..36726e91`，20 个提交、51 个文件 +1937 −382）：**可合并**，严重 0、重要 0、次要 4、观察 7。
   - 次要 1：四处 `waitForFanouts` 之前的注释是中文、引用只在 spec 里定义的缩写；次要 2：“每次重起打印原因”没有测试钉住，纯检查自己往日志打与真拒绝同形的警告；次要 3：Go 两份 `freshPorts` 从段首按序取口，两个包并行时取到同一串口；次要 4：本记录几处数与过时的句子。
   - 主控（`progress.md:421`）：次要 1–4 全收；观察 3（产品缺口进设计 §11.3）、5（07.2 的处理结果加半句、§7 的日期炸弹写明不是全集）、6（§3 的 T8 一句）、7（§3 的 T9 补 F16 `:638-639`）照做；观察 1（H20 `:139` 没有毫秒数）照 T10 的裁定不动，观察 2（八个页面配置没有在 `36726e91` 上整套跑过）由终检覆盖，观察 4（G2 毫秒级的时刻依赖，量级约 1e-7）不动。
   - 同时 `rv-gate` @ `36726e91` 七项全 0：test-shard0 589.5 秒（bootstrap 458.962）、test-shard1 656.7（bootstrap 651.614，停线 679.2 之内）、build-e2e 281.9（605 passed）。
2. **修复轮**（实现代理，起点 `36726e91`）：`ac79a28a`（代码与测试，7 个文件 +61 −11）与 `b224acfa`（文档，3 个文件 +10 −6）。F1 四处注释改英文、指 R10（`fx-no-cjk-comments` 0，对照 `fx-ctl-cjk-at-base-head` 证明式子有效）；F2 以记录器钉住重起的打印（§4.2 的修复轮一行）；F3 两份 `freshPorts` 从段内随机的口起、绕一圈（`fx-go-hostport` 55 个 PASS、`-count=50` 与 `archtest` 过，两份的 diff 行与改前逐字相同）；F4 文档（`fx-doc-links` 0 断链）。设计 §11.3 的新行写在 `:436` 的行内，免得其后的行号移位。
3. **检查点 1 之后的分支 CI 47297253578**（`36726e91`）：e2e (2) 的 F11 (page) [s3] 败在 `:161`（收到 `[]`），其余作业全过；不是已知偶发，不重跑，交 T17（§3）。T17 `97c96e95`；主控的文档 `86a4ded4`。
4. **限定复审**（另一位没有参与 P1a 的 `fable`，只读；范围 `36726e91..86a4ded4`，4 个提交、11 个文件 +113 −33）：**可合并**，严重 0、重要 0、次要 2、观察 4。审查者自报多跑了 `git status`、`git rev-parse`、`git ls-files`，没有改任何文件。
   - 次要 1（M6-M8-07 的处理结果、本记录 §2 与 §4.3 没有带上 T17）、次要 2（§5、§7 没有吸收 47297253578）与观察 4（§4.2、§8、§9）：主控交 P1b 的 T1 回填（`progress.md:472`：终检正在跑，此时改入库的文件会破坏收据，只为文档再跑一轮 CI 不值）；代价是合并到 main 的 M6-M8-07 处理结果有一处过时，直到 P1b 的 T1。现已回填（§8）。
   - 观察 1（T17 在 Linux 上的直接证据只有最终分支 CI）：由最终分支 CI 核过（下面第 6 条）。观察 2（按键语义一条的去处）：主控裁定归 v0 之后，不交 P6（`progress.md:473`；CI 的平台上都过）。观察 3（`t17-red`、`-steps`、`-events` 三个收据跑的是探针较早的字节）只记，RED 与对照都在定稿的探针上，结论不受影响。
5. **终检** `final.sh fin` @ `86a4ded4` exit 0（2026-12-04T09:29:59Z 起）：七项全 0——`fin-gen-check` 4.6 秒、`fin-lint-go` 1.9、`fin-test-shard0` 614.7（bootstrap 484.119）、`fin-test-shard1` 658.3（bootstrap 653.148，停线 679.2 之内）、`fin-lint-web` 5.8、`fin-knip` 2.5、`fin-test-web` 0.5（turbo 缓存的重放）、`fin-build-e2e` 283.4（605 passed）；八个页面配置三种引擎全过：m7-pages 202 / 100（1 跳过，H8 的 WebKit）、m6-pages 90 / 45、m6-acceptance 24 / 12、m4-list 28 / 14、m4-filters 44 / 22、m4-detail 88 / 44、m4-collaboration 86 / 43、m5-content 42 / 21（chromium 与 firefox 一起 / WebKit 单独）；`fin-t9-files` 0；工作区干净。
6. **最终分支 CI** 47307054481 @ `86a4ded4` attempt 1 全绿（`fin-ci-47307054481`，原件 `L/ci-fin/`，映像都是 20261129.29.1；数见 §5）。F11 (page) 的 [local] 与 [s3] 在 Linux 的 chromium 都过。
7. **合并**：主目录 main 上 `git merge --no-ff`（`merge(M8/P1): 合入 P1a 不稳测试与守卫`）= `8b82bb37`（`8b82bb374a0d1020c855a710113f618a33788add`，父 `21d0617a`、`86a4ded4`，树与 `86a4ded4` 相同，P1b 的收据 `t1-merge-tree-same`）；推送 `21d0617a..8b82bb37`，`git ls-remote` 相符。
8. **main CI** 47315205446 @ `8b82bb37` attempt 1 全绿（`main-ci-47315205446`，原件 `L/ci-main/`，映像都是 20261129.29.1；数见 §5）。web 1256 秒，是 1500 的 83.7%，越过八成的报告线。主控裁定（`progress.md:479`）：是慢 runner——同树同映像的两次分支 CI 是 804 与 790 秒，Lint 与 Unit 都约 1.6 倍（M7-M8-11 的判别法），P1a 没有改 `web/`；照规矩报告负责人，对策是 P1b 照已批准的 §15 C5 拆 web 作业，不另改期限；代价是 P1b 之前的 main 运行可能再到八成以上。
9. **归档**：`archive.py create` 到 `.superpowers/sdd/M8-P1a-integration-20261204`（清单的 `head` 是 `86a4ded4`），之后 `verify`；删 worktree 与本地分支，远端分支核过已含于 main 之后删除。P1a 结束于 2026-12-04T11:01:07Z。P1b 的 T1 再 `verify` 一次（`t1-p1a-archive-verify`）：9002 个文件、14635 个成员、没有清单之外的路径。
