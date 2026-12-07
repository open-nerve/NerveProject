# M8 / P2d：Webhook 投递的调度（阶段记录）

> 状态：进行中（2026-12-08）。T1–T9 做完（§1），检查点 0 与 T8 之后的本机三路全合（第 1 路先红一个测试的两格，根因、修与复跑见 §5）；T10 的 Step 1–3 做完：写入基准之后与基线交替两对、未过线，P2c 的池的等待与自动停用两个探针在 P2d 上重跑（§4.7：对 P2c 归档的表池的等待字面上过线，同一时段交替两对不过；三档都按时间停用），差异清单两处、设计的链一节与 `:520`、spec 的 R3、R5、R17 与 §2.8 照实改，本记录 §1–§8 照台账写（§8）。分支 CI 1 红在名单外的一个旧测试（M5 起的竞态，没有重跑，`eef5f05e` 修测试的同步，§5、§8），检查点 1 全合，分支 CI 2 全绿（e2e (2) 占期限的 91.6% 是装浏览器时 apt 的镜像慢，§5、§7 第 10 条）；整分支审查可合并（0/0/3/2），修复轮做完三条次要与两条观察（§9 第 1–2 条）；限定复审、终检与最终分支 CI 待回填（主控，§9）。此时默认 e2e 608 条，bootstrap 包 856 个顶层测试，矩阵 3794 格，迁移 58 个，订阅者 15 个，周期任务 8 个。
>
> - **文档**：[P2d spec](../specs/P2d-webhook-scheduling.md)、[P2d plan](../plans/P2d-webhook-scheduling.md)，预检 [re-107](../../../reviews/re-107-M8P2d预检.md)（修正后可执行，严重 0、重要 8、次要 14、观察 10，逐条见 re-107 §6）与复核 [re-108](../../../reviews/re-108-M8P2d预检复核.md)（修正后可执行，严重 0、重要 3、次要 10、观察 8，逐条见 re-108 §6）；spec §7 的两问负责人 2026-12-07 已答（Q1 取 A、Q2 取 A′）。
> - **基线与分支**：基线 main `40e67537`（P2c 的合并，`40e675376a67966f876303b6b848e967f917fc56`，父 `d1db1682`、`28f4d190`，树与分支头 `28f4d190` 相同；main CI 47775870642 attempt 1 全绿），分支 `codex/m8-p2d`；设计的修订、spec 与 plan 的提交 `60141f61`（起草）、`bc88f4c7`（re-107 的修正）、`8943e1c3`（负责人的答复）、`16172948`（re-108 的修正）。
> - **台账**：`.superpowers/sdd/M8-P2d-webhook-scheduling/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1 与 §8 的 T1；T2–T9 只写台账；T10 的 Step 1–3（派单交实现代理，台账 PR:389 写的是 Step 1–2）照台账写 §1–§8，§5 的检查点 0 与 T8 之后的本机三路在内；分支 CI 1、检查点 1 与分支 CI 2 由修复轮照主控的派单回填 §5、§6（PR:426），§8 的两条与 §9 的整分支审查与修复轮（第 1–2 条）也由修复轮写；限定复审、终检与最终分支 CI 由主控写 §9 第 3–4 条；合并之后的几项（合并、main CI、归档）由下一段的 T1 回填（同 P2c 由本段的 T1 补记）。
> - **缩写**：同 spec；另 `SRc` = P2c 阶段记录（[P2c-webhook-delivery-review.md](P2c-webhook-delivery-review.md)），`A` = P2c 的归档台账。

## 1. 方法与范围

照 `D:453` 与 spec §1：把 P2c 的“每个投递一个 River 任务、进程内取不到位即 snooze”换成每个 Webhook 一条串行的链（`D` §15 G 选定的 C）——待投的投递落成 `webhook_deliveries` 的行，每个有链的 Webhook 一个带令牌的排干任务 `webhook.drain`（2 秒的时间片，只有 1 秒以上的尝试让出，没有到期的行即在行锁的栅栏下收尾），周期任务 `webhook.relink` 开到点的链、收回租约过期的链，进程内按工作区与慢链两层在途上限，一步的错记在行上，按经过的时间停用（只在一个投递的最后一次尝试判），ping 插队并合并；T1 做完 P2c 交来的回填。配置、存储、用例与 worker（T3–T8）先写测试、留 RED，再改、GREEN；组合测试（T9）写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。不加依赖，页面与 CI 的配置不动；默认 e2e 608 条不变。实施中照主控的裁定多了两件 plan 之外的事：webhook 队列单设 200 毫秒的轮询（T2 量到的节奏，T6 落地，§3）；T8 的锁的扫查找到一个环，改为在写事务提交之前一次开链（`platform/postgres` 的提交前钩子，§3 的 T8、§4.5）。

**Task 与提交**（全 SHA 由 `git rev-parse` 取，表里是前 8 位；增删照 `git diff --shortstat --minimal <父> <提交>`）：

| Task | 做了什么 | 提交 | 文件 | 增 / 删 | 台账 |
|---|---|---|---|---|---|
| 起草 | 设计的修订、spec 与 plan | `60141f61` | 3 | +530 −28 | PR:9–21 |
| 预检 re-107 的修正 | re-107 与它的修正改入设计、spec 与 plan | `bc88f4c7` | 4 | +631 −240 | PR:22–26 |
| 负责人的答复 | spec §7 两问写定 | `8943e1c3` | 4 | +65 −60 | PR:27 |
| 复核 re-108 的修正 | re-108 与它的修正改入设计、spec 与 plan | `16172948` | 4 | +353 −90 | PR:28–31 |
| T1 | `wiring` 两个字段换位；P2c 的回填与本记录的骨架 | `010858fb`、`f19f51c2` | 1、6 | +1 −1、+129 −42 | PR:35–47 |
| T2 | 两个探针与基线、写入基准之前两次；只出台账 | — | — | — | PR:51–66 |
| T3 | `WebhookConfig` 挪进 `PF/config/webhook.go`（纯搬移）；按经过的时间停用 | `b2ea1f3f`、`2ad245d9` | 3、47 | +71 −65、+916 −466 | PR:68–109 |
| T4 | `00058`：待投表与链的三列、授权、删除守卫的两张表 | `4bda7380` | 9 | +378 −60 | PR:110–144 |
| T5 | 链的存储；第二个提交是主控要的纯搬移拆分 | `e5d0434a`、`a3940165` | 7、5 | +2231 −2、+722 −665 | PR:145–194 |
| T6 | 补链与 `webhook.drain` 的参数，webhook 队列 200 毫秒的轮询 | `0489fd75` | 17 | +671 −41 | PR:195–226 |
| T7 | 排干的一步（用例，先不接线） | `3df4739a` | 7 | +1580 −1 | PR:230–286 |
| T8 | 换上链。`514c52be` 是锁的环的第一个修（一次 `PublishAll`），改了 M7 的取锁次序，由 `ddefa329` 撤回；定稿是提交前的钩子 `48f45db4` 与订阅者在提交之前一次开链 `fe326092` | `514c52be`、`f7ffa9be`、`ddefa329`、`48f45db4`、`fe326092` | 5、40、5、2、7 | +72 −25、+1268 −2380、+25 −72、+231 −3、+233 −55 | PR:290–340 |
| T9 | 链的组合测试 | `98bbd30d` | 4 | +907 −0 | PR:344–389 |
| T10 Step 1–3 | 写入基准之后、P2c 两个探针在 P2d 上、文档与本记录 §1–§8；Step 4–5（检查点 1、分支 CI 2）是主控的 | `80b0f3bc` | 4 | +221 −34 | PR:391–410 |
| 修间歇（分支 CI 1 的红） | `BS/asset_lifecycle_test.go` 的一格在停之前等 jobs 起来（名单外的旧测试，§5、§8） | `eef5f05e` | 1 | +8 −0 | PR:403、411–424 |
| 修复轮（整审之后） | 收尾在拿到栅栏的锁之后读运行时钟（次要 1）、提交前钩子 panic 的一格（次要 2）；设计 `:559`（次要 3）与 `:520`，本记录的状态行、`:8`、§1、§3、§4.3、§4.8、§5–§9（观察 1–2 与回填） | `b7493907`、`e071962b`、本记录所在的提交 | 10、1、2 | +96 −23、+52 −0、+74 −35 | PR:426 起 |

全 SHA：起草 `60141f617a11bfc47ba005fee2528ecbb7f6afa4`；re-107 的修正 `bc88f4c7a5e136cb061a219207886ffe06ce94d9`；负责人的答复 `8943e1c3eec6a95a36278646a2564fd5f7c5b042`；re-108 的修正 `16172948e438bd3b405ca2278884b205e2b935cb`；T1 `010858fb71c94e06a550984c498ef2a65bbcaa99`、`f19f51c28716ec6eae5e14eaca6e2602bea0f053`；T3 `b2ea1f3fdce020ab49154e8c3a70753ab26f4136`、`2ad245d9451bb3d5e053c8feff35b88c4feb963b`；T4 `4bda7380686fb57561c33f261ae734e614fbdf88`；T5 `e5d0434aae853700a537362411d230294e3396fe`、`a39401658c67957fcf8db65fb6643f004940e0ae`；T6 `0489fd753a7b77c7adf3117500fc85b52ff8098f`；T7 `3df4739a2c4a0e893e1647a29a074ab070c4e4cf`；T8 `514c52be034039c6de3f8fbe3fe545320586a958`、`f7ffa9be5f266c3194174105cdcf232498cebe94`、`ddefa329e0b930d004388fc4d3c68e58d7acdf82`、`48f45db4ab6a765830438ae464afc9d30c9e7ae7`、`fe3260927e05ff7689f8b6b09ea6f736dedab928`；T9 `98bbd30d7d46b75a1038668f9fbe31467cd22a39`；T10 `80b0f3bc6f812c7f8496c5d756d9ee8a57ffc670`；修间歇 `eef5f05e996bed935486299bd8359b40e373dacd`；修复轮 `b74939077db7ce6d3ffb074725ce899651fe1c45`、`e071962bf8500ba6524b4ad591c38f7f4f56c231`。

`40e67537..98bbd30d` 合计（`--minimal`）127 个文件 +9692 −2974：`server/` 112 个（+8298 −2872，其中测试文件 62 个）、`api/` 2 个（+58 −24）、`web/` 1 个（+14 −7，`schema.gen.ts`）、`e2e/` 1 个（+4 −2，两处说明）、`deploy/` 1 个（+1）、`docs/` 10 个（+1317 −69）；`tools/`、`.github/`、`Makefile`、`turbo.json` 0 个。`server/` 在 webhook 模块、bootstrap、迁移与配置之外只动了 `PF/jobs/jobs.go`、`queues_test.go`（队列的轮询间隔）、`PF/postgres/tx.go`、`tx_hooks_test.go`（提交前的钩子）与 `server/sqlc.yaml`；issue 模块的两处（`514c52be`）随撤回净 0。到 `eef5f05e`（检查点 1、分支 CI 2 与整分支审查的树）合计 128 个文件 +9887 −2974，多的一个文件是 `BS/asset_lifecycle_test.go`；修复轮的代码与测试（`eef5f05e..e071962b`）11 个文件 +148 −23，都在这 128 个里。

## 2. 设计条目 → Task

spec §1 的表：`D:453` 的条目 → 本段的做法、节与 Task、提交、验证。交接 0 行（附录 A 没有去处为 P2d 的行）；交来的是 `SRc` §7 第 6 条的已知限制与 P2c 限定复审交的几处（T1），前者本段消掉四条（§4.7、§7 第 6 条）。

| 设计的条目（`D:453`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P2c 交来，必做）P2c 的收尾回填 | §2.1 / T1 | `010858fb`、`f19f51c2` | §8 的 T1：回填的数逐个对原件，没有不符 |
| 基线与探针 | §2.2 / T2 | — | §4.3：栅栏六项都成立（`-count=20`）、轮转次序合设计，节奏与 R3 ② 不符 → 200 毫秒的轮询（§3）；基线 845、3794、15、7 行、清理三项 |
| 按时间停用 | §2.3 / T3 | `b2ea1f3f`、`2ad245d9` | §4.2：16 个变异，都红 |
| 待投表与链的列 | §2.4 / T4 | `4bda7380` | §4.1：8 个变异，都红；清理守卫与 T2 同形、入向外键 102 → 103 |
| 链的存储 | §2.5 / T5 | `e5d0434a`、`a3940165` | §4.3：两条连接的栅栏与接管各格 `-count=20`，`EXPLAIN ANALYZE`，26 个变异（plan 22、另 4），都红 |
| 补链 | §2.6 / T6 | `0489fd75` | §4.4：周期任务 8 行，12 个变异，都红 |
| 排干的一步 | §2.7 / T7 | `3df4739a` | §4.4：32 个变异（plan 29、另 3），都红 |
| 换上链 | §2.8 / T8 | `f7ffa9be`、`48f45db4`、`fe326092`（另 `514c52be`，`ddefa329` 撤回） | §4.5：矩阵 3794 格、删去的名字读者 0、接线一级五条重证、锁的扫查找到环并修；变异见 §4.5 |
| 链的组合测试 | §2.9 / T9 | `98bbd30d` | §4.6：12 个组合测试，`-count=5` 全过，18 个变异，都红 |
| 写入基准之后、两个探针、文档 | §2.10 / T10 | 本记录所在的提交 | §4.7、§8 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，照台账逐条（写手的偏离与主控的收在各 Task 的末尾）；起草、预检与复核的处置照 re-107 §6、re-108 §6，负责人 2026-12-07 对 spec §7 两问的答复。

- **起草与预检**（PR:16、21–31）：起草的八条裁定（栅栏靠插行时外键的 `KEY SHARE`、`ActiveHooks` 不加锁；`StartChains` 按 id 次序取锁；`00057` 与改计数的代码同一个提交、`00058` 一个迁移；`testConfig` 的补链一小时；ping 插队并合并；不再分优先级；`Enqueueing{Enabled, RuntimeNow}`；e2e 只改两处说明，PR:16）。主控先派预检、预检之后一次问负责人（PR:21）。re-107 修正后可执行（0/8/14/10）。Ruling（主控，PR:22）：I1 取时间片、I2 每一步必有进展、I3 行上的错、I5 只在最后一次判窗口、I6–I8 照改；I4/Q3 取慢链的全局上限（B）；Q4 取链的令牌与租约。负责人 2026-12-07 答 Q1 = A（24 小时、只读的 `failing_since`、连续失败的请求数）、Q2 = A′（头一行落后过 `disable_after` 即以 `backlog` 停用，PR:26–27）。re-108 修正后可执行（0/3/10/8）。Ruling（主控，PR:29）：I1 慢只按耗时判并留 10 分钟、话照实改；I2 快的失败不让出、不算慢；I3 补三处守卫；m1 事务①与③都核令牌、投递是至少一次；m2 记为已知限制；m9 落后不算 nerve 停着的时间；m3–m8、m10 照改；m6 告知负责人。收（PR:31）：行上的错 5 → 10 次（取 re-108 的提议，告知负责人的数随之更正）；H 让死链约每 10 分钟有一次不受上限的尝试（约 N/60 个工位），准。
- **T1**：
  - 次要 1 的措辞照 spec §2.1 第 1 项（`A/progress.md` 末尾“限定复审”一行的旧措辞与之意思相同；PR:38）。
  - 第七个提交的全 SHA 写在 `SRc` §1 的全 SHA 一段（表里只写前 8 位）；`SRc` §9 的引言随第 4–8 条的回填改为“由 P2d 的 T1 回填”，不再写“待回填”（PR:41）。
  - 主控收（PR:47）：偏离 1–5 接受（远端的 `codex/m8-p2c` 已以 `ls-remote` 核过删除）。
- **T2**（PR:62–66）：清理三项照 P2a plan T2 Step 3 的三条命令都跑（PR:62）；栅栏探针的表建成测试库里的普通表、父表 `LIKE webhooks INCLUDING ALL`（`TEMP` 表别的连接看不见，PR:63）；轮转探针另量 W 与 W + 1 条做满 2 秒的链，栅栏探针 (3)、(5) 两种写法都量、`-count=20` 重跑（PR:64）。主控收（PR:66）：栅栏六项成立；节奏与 R3 ② 不符——恰 W 条链时每片之后仍等约 1.15 秒的轮询。**Ruling（主控）**：webhook 队列单设 River 的 `FetchPollInterval` 200 毫秒（`QueueConfig` 按队列设，`RV/client.go:654-660`），让出之后约 0.2 秒再取，代价是每个实例每秒约 5 次轻的取任务查询；落在 T6（一格单测钉 webhook 队列的配置、去掉的变异必红），T9 在组合一级实测再取的间隔、去掉的变异必红；R3 ②、R5 的“健康的链约 3 秒”与时长由 T9 重算、T10 改实（spec R3、R5 已照 T9 的数改，§8）。
- **检查点 0**（PR:67）：全合，见 §5。
- **T3**：`t3-boot` 照 plan 的正则跑，`WebhookManagement` 在 bootstrap 里没有同名的测试，`:221`、`:269` 两格由 `t3-scan` 的 `Webhook` 选中（PR:83）；存储的窗口在适配器里化成 `cutoff = at − after` 再比 `coalesce(failing_since, at) <= cutoff`，与 spec 的写法等价，`t3-mut-window` 因此改 `<=` → `<`（PR:84）；契约在 spec 点名的几处之外，`updateWebhook` 与 `regenerateWebhookSecret` 的说明里“清失败”处加 `failing_since`（PR:85）；“未写”以带 `xmin` 的 `row()` 比（PR:86）。主控收（PR:109）：`RecordFailure` 的一条 UPDATE 读过；偏离 1–5 接受；记重试的组合测试 +4.4 秒（spec 估 +3）。
- **T4**：`webhooks` 只加 spec §2.4 的三列，不加派单里写的 `draining`（re-107 Q4 已换成令牌，PR:112；主控收：派单之误）；`webhooks_active_reason_check` 不改（它不列原因的值，PR:113）；表与 T2 探针的表一致，名字照仓库惯例（PR:114）；`00058` 的 Down 先把 `backlog` 改记 `failures` 再换回三值的 CHECK，另写 `TestWebhookDeliveriesMigration`（`00051` 的先例，PR:123）。主控收（PR:144）：偏离 2–6 接受。
- **T5**：`HeadRow` 带行上存的事实、`Changes` 是原样的 JSON，由 T7 读回（PR:149）；`HeadRow` 不带 `errors`（PR:150，T7 改了，见下）；`InsertDeliveries` 的执行者数组里 nerve 自己的写记成零 UUID、语句里 `nullif` 存空（PR:151）；`EndIfIdle` 不在事务里即答错，另加变异 `t5-mut-end-tx`（PR:152）；`StartChains` 不 `SKIP LOCKED`，另加变异 `t5-mut-start-skip`（PR:153）；`t5-mut-wake-chained` 的那一格在测试自己的库里先拿掉 `webhooks_wake_at_check`（否则这条变异被 CHECK 蕴含而杀不死，PR:154）；`chain_fence_test.go` 是包内测试（要驱动包内函数 `enqueuePing`，PR:155）。偏差（PR:184）：`t5-mut-fence-lock` 杀不了“ping 先”一格——ping 持 `FOR UPDATE`，与 `FOR NO KEY UPDATE` 本就冲突，那一格由 `t5-mut-fence-order` 与 `-head-ping` 杀；主控接受。偏差 2（两个测试文件 589、556 行）主控不接受（PR:190）：**Ruling（主控）**新文件守 400 行，照关注点纯搬移拆开；`a3940165` 拆成五个文件（最长 327 行，53 个顶层声明逐字节相同，`-count=20` 照过，PR:191–194）。
- **T6**：轮询间隔的形状取 `jobs.Config` 另一张表 `PollIntervals map[string]time.Duration`，`Queues map[string]int` 不动（13 个旧测试文件以 `map[string]int` 建，PR:197）；200 毫秒是 bootstrap 装配队列处的常量 `webhookPollInterval`，`jobQueues` 换成装配整个配置的 `jobsConfig`，两层各一格、各一个变异，文件 13 → 17（PR:198）。主控收（PR:226）：偏离 1–6 接受；记 `TestAllPeriodicJobsRun` +5.5 秒（spec 估 +2.5）。
- **T7**：方法名照 spec 叫 `Drain.Work`（PR:231）；测试的假件与帮手只依赖 `fakes_test.go`、自己的名字都带 drain（T8 删 P2c 的假件时不动 T7 的测试，PR:232）；`HeadRow` 加 `Errors`，`stepFailed` 以 `stepBackoff(head.Errors + 1)` 算 `RecordStepError` 的到期时刻（T5 的 Ruling 漏了这一点；适配器那一半不在 T7 的文件单上，交主控，PR:235）；重试的抖动由用例以 `math/rand/v2` 抽（PR:236）；读不到的资源在 `ReadTx` 之后以池上的一条 `Finish` 结束、不核令牌（PR:237）；每次记在行上的步骤错另记一行 WARN、第 10 次 ERROR（PR:238）；`readEvent` 另把“类型与资源的类不符”与 `changes` 里不认得的字段（`DisallowUnknownFields`）算解不出，另加三条变异（PR:239）；一次慢的 POST 之后事务③出错，放还照样报慢（PR:240）；“停用而是 ping”读作两格（PR:241）；测试分四个文件，文件 5 → 7（PR:242）。主控收（PR:286）：偏离 2–4 接受；`readEvent` 的严格解码（滚动升级时新写旧读会让行以“读不了”结束）交整审看（§7 第 7 条）。**Ruling（主控）**：适配器的 `pending()` 要带上 `Errors`、加一格一个变异，并进 T8。
- **T8**：
  - 偏离（PR:318）：`chains.go`、`chains_test.go` 在 plan 的 T8 文件表之外（T7 的 Ruling 并进）；`webhook.Deps` 多一个 `Logger`；`drain_args_test.go` 假件的 `InsertTx` 随接口成了死代码；`retryWorld` 去掉 `jobs.webhook_workers` 1、加 `relink_interval` 1 秒，另两个世界也加 1 秒；矩阵的 ping 一格改数“待投的 ping ∪ ping 的记录”，净 0 行；`TestWebhookDeliveriesOffEndQueuedOnesUnread` 分两段锁表；`limiter_test.go` 改成包内测试；`ping_test.go` 删两格（T7 的格接过）；两条变异的第一形不照 plan 的意思、以第二形为准。
  - 锁的扫查找到一个环，停下报告（PR:315–317）：每次发布当场开链时，一个在循环里多次发布的事务（`issue/app/delete_core.go:60-65`、`sub_issues.go:152-159`）持着第一次开的链 W，两次发布之间管理员打开或订上一个 id 更小的 W′，另一个项目的写开 W′、等 W，前者的下一次发布等 W′——PostgreSQL 约 1 秒后以 40P01 中止其一、那个写答 500；`t8-probe-cycle` 在存储一级复现（999.9 毫秒后 40P01）。
  - **Ruling（主控，PR:321）**：取 (b)——两处循环收齐事件、一次 `PublishAll`；偏离 3 删去死代码，偏离 1、2、4–8 接受。T8 照做（`514c52be`，组合一级的探针 `t8-probe-cycle-3` 无环、逐个 `Publish` 的变异下 998 毫秒后 500，PR:322–329）。
  - 本机三路的第 1 路红（PR:330，§5）：根因是 `514c52be`——派发器按登记的次序走订阅者，`HandleAll` 的 `notify_on_issue_events` 把 `Handle` 的订阅者分成两段，一次 `PublishAll` 让前一段先收齐全部事件，改了 M7 的交错测试钉住的跨模块取锁次序。**Ruling（主控，PR:330）**：撤回 (b)；以 `git revert` 撤 `514c52be`；`PF/postgres` 的 `TxManager` 加一个窄的提交前钩子（最外层 `WithinTx` 在 COMMIT 之前按登记次序跑、按键去重、出错即回滚、嵌套挂最外层、只读事务不提供，文档写明用途只限“一个事务里要按固定次序一次取锁的事”）；订阅者每次发布照旧当场插行（外键的 `KEY SHARE`，栅栏不变），把要开链的 Webhook 记进这个事务的集合，提交之前一次 `StartChains` 再排 drain；经端口，实现在 postgres 适配器；格与变异；探针两个方向；R17 的锁等待说法在 T10 改实（spec R17、§2.8 与设计已改，§8），告知负责人。T8 照做（`ddefa329`、`48f45db4`、`fe326092`，PR:331–339）。
  - 主控收（PR:340）：撤回、钩子（主控读过）、订阅者三个提交；T8 净改 44 个文件（含撤回的 49 个），停线之内。
- **T9**：再取的一格单开一个测试 `TestWebhookAYieldedChainWaitsOnlyTheWebhookQueuesPoll`（以 1.1 秒的慢尝试让出，2 个间隔各不过 600 毫秒；以一个快片量不确定，PR:348）；`TestWebhookAFastReceiverKeepsItsPaceThroughSomeFailures` 留 spec 的 10 秒线、另加一条结构格（失败之后的停顿次数不过跨过的片数）——10 秒线写于 1 秒轮询之时，200 毫秒之下 `t9-mut-fail-yields` 只慢到 7.64 秒、杀不死（PR:349）；`t9-mut-poison` 改 `drain_attempt.go`（解不出的 `Finish` 在 `judge` 里，PR:350）；`TestWebhookAStuckChainIsReclaimed` ② 的“换了新令牌”用 `Errorf`，让 ③ 照跑照红（PR:351）；ping 一格先扣住积压的第一个请求（PR:352）；20 个写是“1 个单独、再 19 个并发”（PR:353）；积压一格另断言 acme 的黑洞恰持 4 个请求（PR:354）；“写成阵”取 3 阵、每阵 4 个、阵间 1.3 秒（PR:355）；坏行一格的断言次序调成先等好行的记录（`t9-mut-poison` 原先红在 `awaitCompleted`，PR:376）；余量另按两种增量取大者重算（`t2-webhook-json` 的 `TestAllPeriodicJobsRun` 偏高，吃掉了 T6 的 +5.5 秒，PR:383）。主控收（PR:389）：偏离 1–6 接受；T10 的 Step 1–2 派实现代理（本次派单为 Step 1–3）。
- **T10 之后**：Ruling（主控，PR:403）：分支 CI 1 的红不重跑，修测试的同步（一个独立的 test 提交，名单外的旧测试，§8），并量 P2d 是否让 River 的 Start 变慢（没有，§5）；收（PR:410）：池的等待不算 spec §7 的过线（同一时段的对照不过），偏离 1–6 接受；Ruling（PR:426）：整审之后的修复轮（§9 第 2 条）；Ruling（PR:430）：分支 CI 2 的 e2e (2) 占 91.6% 是环境，预算与作业不动（§5、§7 第 10 条）。修复轮（PR:431、442）：收尾在拿到锁之后读运行时钟、不用库的 `now()`（§9 第 2 条）；观察 2 的线照主控 600 毫秒不动（两次 CI 最大 378.8 毫秒）。

## 4. 证据

### 4.1 表与守卫

- **`00058`**（`MIG/sql/00058_webhook_webhook_deliveries.sql`，T4）：`webhook_deliveries` 13 列（`attempts integer DEFAULT 0`、`errors smallint DEFAULT 0`，别的没有默认值），三个 CHECK（`attempts`、`errors` 非负，资源：ping 两者都空，别的 `resource_id`、`resource_kind` 都非空且是五类之一——先写 `IS NOT NULL`，免得 `NULL IN (…)` 被 CHECK 放行），外键 `ON DELETE CASCADE`，选头的索引 `(webhook_id, ping DESC, next_attempt_at, id)`，部分唯一 `(webhook_id) WHERE ping`；`webhooks` 加 `chain_id`、`chain_beat_at`、`wake_at`，CHECK `webhooks_chain_check`（令牌与报到同有同无）、`webhooks_wake_at_check`（有链则 `wake_at` 空），停用原因认四值（加 `backlog`），部分索引 `webhooks_wake_at_idx`、`webhooks_chain_id_idx`；Down 先把 `backlog` 改记 `failures` 再换回三值的 CHECK（`TestWebhookDeliveriesMigration` 钉住）。授权 `deploy/runtime-grants.sql` 一行。删除守卫的窄例外由只认 `webhook_logs` 扩到对 `webhook_logs`、`webhook_deliveries` 两张表各核一遍端点，`TestKeysRequireExactWebhookLogEndpoints` 两张表各六格。
- **测试与变异**：RED `t4-red-schema`（6 格）、`t4-red-boot`（四格）→ GREEN `t4-migrations`（206 个 PASS 行）、`t4-boot`（51 个顶层）、`t4-archtest`、`t4-scan`（94 个顶层过、1 跳）；清理守卫 `t4-purge-guards` 与 T2 两份日志的包与 ok/FAIL 逐行相同，入向外键 102 → 103（多的恰是 `webhook_deliveries.webhook_id → webhooks`，`c`），表仍 38；8 个变异都红（`t4-mut-ping-unique`、`-cascade`、`-resource-check`、`-wake-check`、`-chain-check`、`-keys-one-table`、`-keys-loose`、`-grant`，PR:131–138）。

### 4.2 按时间停用

- **配置**（T3 提交 1 纯搬移：`WebhookConfig` 与它的校验挪进 `PF/config/webhook.go`，`config.go` 400 → 383，`t3-move` 名单逐行相同；提交 2：`config.go` 384）：`webhook.disable_after` 改为时长（默认 24h，test 1m，1s–720h），新键 `webhook.relink_interval`（默认 10s，test 1s，1s–1h）；`testConfig` 的 `DisableAfter` 1 分钟、`RelinkInterval` 一小时。
- **`00057`**：`webhooks.failing_since` 与 CHECK `(consecutive_failures = 0) = (failing_since IS NULL)`，迁移先给已有失败的行补 `now()`（`TestWebhooksFailingSinceMigration`）。
- **`RecordFailure(ctx, id, at, after, final)`** 一条 UPDATE：每次失败加一、`failing_since = coalesce(failing_since, at)`，只在 `final` 且 `coalesce(failing_since, at) <= at − after` 时停用为 `failures`、已停用的不改原因；`ClearFailures` 清两列、只在不为零时写；`DisableForOwner`、`DisableForSecret` 改 `:execrows`，`Disable` 答写没写成（re-108 m3）；`Apply`（PATCH 打开）与 `Regenerated`（新密钥）两处同清 `failing_since`。契约：`consecutive_failures` 与 `failures` 的说明、`Webhook` 与 `WebhookWithSecret` 加必有可空的 `failing_since`、枚举加 `backlog`、`pingWebhook` 与 202 各一句（合并、执行者是先点的那位）。
- **测试与变异**：RED `t3-red-config`、`-schema`、`-adapter`、`-app` → GREEN `t3-config`（540 名）、`t3-migrations`、`t3-domain`、`t3-app`、`t3-adapter`（451 名）、`t3-boot`（12 个顶层）、`t3-scan`（61 个顶层）、`t3-archtest`、`t3-e2e-comment-only`、`t3-gen-check`、`t3-lint-web`；16 个变异都红（`t3-mut-window-any` 与 `-disable-rows` 的第一形是编译与参数类型之错、不算，以 `-2` 为准，PR:88–103）。

### 4.3 链的存储与栅栏

- **T2 的两个探针**（`L/t2-probes.md`）：① 轮转：一个 worker 取到的恰是按 `scheduled_at` 的四轮（snooze(0) 的排到比它早到期的之后），新任务落在它的 `scheduled_at` 处；节奏（1 秒的轮询）：1、2、W、W + 1 条链相邻两次被取的中位 1.066、1.032、0.973、1.000 秒，一条做满 2 秒的链周期 3.120 秒（64% 在投），恰 W 条时每片之后都等约 1.15 秒的轮询（工位 28.7% 的时间空着而链在等），与 R3 ② 不符（§3 的 T2）。② 栅栏六项都成立（`t2-probe-fence`，`-count=20` 复跑 120 个 HOLDS、220 次以 `pg_blocking_pids` 判到的锁等待）：插行的 `KEY SHARE` 挡 `FOR UPDATE`、不挡 `FOR NO KEY UPDATE`；收尾先持锁时插入等它；开链的 EvalPlanQual 落空与正例；夹一次非键更新之后 `FOR UPDATE` 仍等；带令牌条件的 `SELECT … FOR UPDATE` 与 `UPDATE` 等过换令牌之后落空。
- **T5 的存储**（`queries/chains.sql` 18 条，`chains.go` 15 个方法与包内的 `enqueuePing`）：一条批量插入；开链、补链的开链、收回三条是 `MATERIALIZED` 的 CTE，开链 `ORDER BY h.id FOR NO KEY UPDATE`、补链与收回 `SKIP LOCKED`、收回换 `gen_random_uuid()`；`Beat` `:execrows`；`HoldsChain` 一次不加锁的 `EXISTS`；选头两支（`HeadPing`、`HeadDue`）各带索引条件；`EndIfIdle`：`LockChain … AND chain_id = $ FOR UPDATE`，拿到锁之后才读运行时钟（修复轮，整审次要 1），再一条语句看行，`EndChain` 以选头的索引取 `wake_at`；ping 的合并读不到即再插，至多两轮；`DisableForBacklog` 带 `is_active AND deleted_at IS NULL`。
- **测试**：RED `t5-red`（编译）→ GREEN `t5-adapter`（顶层 41）、`t5-fence`（`-count=20`：顶层 160、子测试 140、锁等待 200 次都是 `transactionid`，三向栅栏、m1 两格、接管三格、只开一次、写与写）、`t5-explain`（选头与收尾第 ③ 步走选头的索引、`Index Cond` 里有 `next_attempt_at`、没有 `Rows Removed by Filter`；补链与收回各走自己的部分索引；开链的 `LockRows` 之下 `Sort Key: [h.id]` 升序）、`t5-scan`（47 个顶层）；拆分之后 `t5-adapter-split`、`t5-fence-split`（同上）与 `t5-names-split`、`t5-move-split`。26 个变异都红（plan 22、另 `t5-mut-start-skip`、`-end-tx`、`-batch`、`-ping-rounds`；`t5-mut-fence-lock` 不红在“ping 先”一格，§3 的 T5；`t5-mut-start-order` 以 `-3` 为准，PR:160–186）。

### 4.4 补链与排干的一步

- **T6 的补链**（`WH/app/relink.go`，`WH/adapter/river/relink.go`、`drain_args.go`）：一个事务里先 `ReclaimChains`（截止 = 运行时刻 − 租约 2 分钟）、开着时再 `WakeChains`，为两者答到的链同事务排 `webhook.drain`；总开关关着时不开链、在事务外按 10 秒的预算分批 `DropDeliveries`；`webhook.relink` 在 `periodic` 队列、随启动跑；`webhook.drain` 的参数是 Webhook、工作区与令牌，River 默认的 `MaxAttempts` 25。webhook 队列 200 毫秒的轮询（§3 的 T2、T6）：`TestAQueuesPollIntervalIsItsOwn`（`PF/jobs`）与 `TestTheJobsConfigPollsTheWebhookQueueAlone`（`BS/app_serve_test.go`）。周期任务 7 → 8 行，三份启动名单加 `webhook.relink`。RED `t6-red`、`-red-jobs`、`-red-boot`、`-red-boot-2`（八行都红在 `webhook.relink:0`）→ GREEN `t6-app`、`t6-river`、`t6-unit`（顶层 173）、`t6-jobs`、`t6-boot`（19 个顶层，`TestAllPeriodicJobsRun` 八行 24.29 秒）、`t6-scan`（62 个顶层）、`t6-archtest`；12 个变异都红（plan 6、主控的轮询 3、另 3，PR:207–218）。
- **T7 的排干**（`WH/app/drain.go` 226 行、`drain_attempt.go` 282 行）：`Beat`（令牌不符即 `DrainDone`，调用序列只有 `Beat`）→ 开关 → 在途位（两种拒）→ 2 秒的片里一行接一行：事务①复核、选头、判（已删、停用而非 ping、类关掉、所有者、密钥、落后 max(`occurred_at`, `StartedAt`)、解不出），每一步必有进展（停用没写成才重读）→ `ReadTx` 里渲染 → 事务外签名与 POST → 事务③先 `HoldsChain`（不符只写记录）、记录、结束或改期、计与清；只有 1 秒以上的尝试让出，快的失败接着做下一行，每回到下一行之前看片；一步的错记在行上（2^n 秒，封顶 60）、第 10 次结束加 ERROR，记行也失败才还给 River；`defer` 放还在途位，慢的片报慢。RED `t7-red`（编译）→ GREEN `t7-app-2`（305 个 PASS）、`t7-unit-2`（顶层 198 = 173 + 新 25）、`t7-build`、`t7-archtest`、`t7-lint-go`；32 个变异在提交的代码上（`-final`）都红在点名的格上（PR:248–280）。

### 4.5 换上链

- **订阅者**（`fe326092`，spec §2.8 与 R17 照它改）：每次发布一次 `InsertDeliveries`，再以 `ChainsAtCommit.StartAtCommit` 把这些 Webhook 并进写事务的集合；提交之前（`PF/postgres` 的 `BeforeCommit`：最外层 `WithinTx` 的 fn 答 nil 之后、COMMIT 之前，按登记次序，一个键一次，嵌套挂最外层，出错或 panic 回滚，只读快照与没有事务答 `ErrNoCommitHooks`）按 id 一次 `StartChains`、为答到的链一次 `Drains.Enqueue`。ping 照旧在锁下先 `EnqueuePing` 后开链。**worker**（`drain_worker.go`）：`DrainMore` → `JobSnooze(0)`、按工作区被拒 → snooze 约 1 秒、慢链被拒 → 约 30 秒、出错原样返回，`NextRetry` 2^(attempt−1) 秒封顶 10 秒、`Timeout` 30 秒。**限流器**（`limiter.go` 86 行）：每个工作区 c、慢链全实例与每个工作区两层，慢先判，标记按运行时钟留 `SlowHold` 10 分钟、取位时清过期的项，`release(slow)` 只放一次。**删去**（`t8-dead`、`-deliver`、`-ping` 都 exit 0）：十个文件、`SnoozeDelay`、`nervePriority`、`app.Delivery`、`Deliveries`、`Pings`、`Attempt`、`Enqueueing.MaxAttempts`；读者前 280 行 → 后 124 行（`L/t8-readers-before.txt`、`-after.txt`）。
- **P2c 组合测试的改写**（九个文件，各记“改已有测试”，PR:297–302）：`…OneJobPer…` 改名 `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction`；黑洞留 ①、删 ②③（T9 接过），`seedPending` 换掉 `issueUpdate`、`enqueueDirectly`；`awaitCompleted` 等“没有待投行、没有链”；读 `river_job` 的几处改读待投行与记录；矩阵的 ping 一格净 0 行。
- **测试**：RED `t8-red`、`-red-boot`、`-red-head-errors`，提交前开链一轮另 `t8-red-hooks`、`-red-at-commit` → GREEN `t8-app`、`t8-river`（`-race`）、`t8-unit`、`t8-boot`（49 个顶层）、`t8-matrix`（3794 格 = T2）、`t8-scan`（217 个顶层）；提交前开链之后 `t8-hooks`、`t8-at-commit-app`、`-adapter`、`t8-fence-20`（T5 的栅栏与两个新格 `-count=20`）、`t8-boot-2`（49 个顶层）、`t8-shard1`（第 1 路 292 个，§5）、`t8-scan-3`（217 个顶层）、`t8-final-unit-3`、`t8-gen-check-2`、`t8-lint-go-4`。
- **变异**：plan 的 26 条加 `t8-mut-head-errors`，全红；`start-always` 与 `slow-forever` 以第二形为准（第一形一个换掉了答到的链、一个编译不过，PR:308–310）。接线一级 P2c 的五条在新代码上重证：`t8-mut-render-readtx-wiring`、`-module` → `TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot`；`t8-mut-poster-instance` → `TestWebhookDeliveriesGoThroughTheWebhookInstance`；`t8-mut-delivery-id` → `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`；`t8-mut-rollback` → `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction` 的回滚一段与 `TestWebhookDeliveryOfEachExternalTypeOnce`。提交前开链之后另 9 条新的都红（`t8-mut-start-before-insert-2`、`-start-at-publication`、`-at-commit-order`、`-at-commit-once` 与钩子的五条 `-hooks-order`、`-dedupe`、`-error`、`-nested`、`-outside`），4 条在新代码上重跑（`-start-always-2-3`、`-switch-3`、`-query-empty-3`、`-rollback-3`）都红；作废的四条（当场开链的 `start-before-insert`、`start-always` 第一形，撤回的 `delete-publish-each`、`subitems-publish-each`）日志留着（PR:335）。
- **锁的扫查**（PR:313–317、323、334）：13 个 `Handle` 订阅者各写的行逐个列出；一个事务里多次发布的只有 `delete_core.go:60-65` 与 `sub_issues.go:152-159`；按 id 次序只管一次 `StartChains`，所以每次发布当场开链时成环（§3 的 T8、spec R17）。探针：`t8-probe-cycle`（存储一级，999.9 毫秒后 40P01）；`t8-probe-cycle-3`（组合一级，`514c52be` 之下无环，逐个 `Publish` 的变异下 998 毫秒后 500）；定稿 `t8-probe-cycle-4`：新代码上另一个项目的 PATCH 不等删除、当场 200，删除放开后 2 毫秒答，`t8-mut-start-at-publication` 之下 1.002 秒后 500（40P01）。`TestRecentVisitWritesInterleave` 回绿（`t8-revert-visits`、`t8-shard1`）。

### 4.6 链的组合测试

- **四个新文件、12 个测试**（`BS/webhook_backlog_test.go`、`webhook_chain_test.go`、`webhook_disable_test.go`、`webhook_due_test.go`，249 / 374 / 87 / 197 行）：spec §2.9 的 11 个与主控 T2/T6 Ruling 的再取一格 `TestWebhookAYieldedChainWaitsOnlyTheWebhookQueuesPoll`。接收端都在 `127.0.0.1`，拨时刻都取测试进程的 `time.Now()`，轮询带时限；只在写答了之后读链（开链在提交之前）。`t9-boot-2` exit 0（12 个顶层）、`t9-repeat-2`（`-count=5`，60 过、0 失败）。
- **量到的**（PR:378–380）：让出之后的再取中位 310 毫秒（32 对 131–396 毫秒；1 秒的轮询之下 885–1003 毫秒）；一条链独自排干一片约 2.05 秒、片间中位 236 毫秒、100 个首次尝试 2.91–3.20 秒；队列忙（6 条链对 5 个工位，探针 `t9-probe-busy-cadence`）片中位 2.013 秒、同一条链两片之间中位 293 毫秒、工位忙 94.3%；另一个工作区的写在 acme 占满与六条慢链被认定之后 26–96 毫秒送到（12 次运行的 36 行）。spec R3、R5 已照这些数改（§8）。
- **变异**（`L/t9-mutations.py`，18 条都 `restored=yes`，没有编译失败或 SQL 错）：`t9-mut-workspace-cap` → beta 9.88 秒、黑洞持 8 个；`-slow-cap` → 在途 5（acme 3、gamma 2），beta 7.69 秒；`-fail-yields` → 结构格（16 次失败之后停顿，10 秒线照过）；`-start-guard` → 20 个 drain；`-wake-lost` → 24 个记录只到 20；`-reclaim-none` → ② 0 个请求；`-token-ignored` → ① 旧令牌的任务发了请求；`-reclaim-same-token` → ③ 被接管的令牌再发一次；`-poison` → 好行送到时坏行还在；`-window-any` → 停在第 2 次；`-count-exhausted` → `failing_since` 不是第一次失败；`-by-count` → 停得太早；`-head-due` → 一小时后的行被提前再试；`-relink-none` → 第二段没送到；`-ping-last` → 4 个请求里 0 个 ping；`-ping-dup` → 答了新 id；`-backlog` → 没停用；`-poll` → 再取 931、1003 毫秒。`webhook_chain_test.go` 的六条在定稿上以 `-2` 重跑，都红（PR:358–377）。

### 4.7 写入基准与 P2c 两个探针的重跑

**写入基准**（`TestThePatchBenchmark`，spec §2.10；`L/t10-bench.md`）：基线 `40e67537` 在临时 detached worktree 里（`<草稿区>/p2d-bench-base`，用完删，`t10-worktree-remove`、`t10-worktree-list`），分支 `98bbd30d`；两边的两个基准文件逐字节相同。次序 base-1、branch-1、base-2、branch-2（驱动 `L/t10-bench.sh`），每次之前 testcontainers 0 再 20 秒（`t10-wait-bench-*`）；命令同 T2。它的世界里没有 Webhook，量的是“这个工作区没有启用的 Webhook 时只一次索引探查”这条最常见的路（spec §2.2）：订阅者映射一次、以 `webhooks_workspace_id_active_idx` 读一次、什么也不插，也不登记提交前的钩子。PATCH 的 p50 / p95 / 最大（毫秒），各 20 个样本（最近秩，p95 = 排序后第 19 个）：

| 运行 | 树 | 收据（exit、秒） | (i) 安静 | (ii) 连续 |
|---|---|---|---|---|
| `t2-bench-1`（T2，之前） | `f19f51c2` | 0、46.7 | 9.31 / 11.08 / 11.23 | 4.44 / 5.63 / 6.03 |
| `t2-bench-2`（T2，之前） | `f19f51c2` | 0、45.1 | 9.33 / 10.10 / 12.67 | 4.16 / 5.38 / 5.38 |
| `t10-bench-base-1` | `40e67537` | 0、56.7（新 worktree 第一次编译） | 9.15 / 10.23 / 10.29 | 4.12 / 6.05 / 6.70 |
| `t10-bench-branch-1` | `98bbd30d` | 0、47.9 | 9.90 / 10.71 / 10.71 | 4.19 / 6.16 / 6.53 |
| `t10-bench-base-2` | `40e67537` | 0、46.4 | 10.10 / 11.57 / 12.37 | 4.55 / 6.97 / 10.25 |
| `t10-bench-branch-2` | `98bbd30d` | 0、47.5 | 10.46 / 11.97 / 12.35 | 4.42 / 7.14 / 22.17 |

分支对同一对的基线（`t10-bench-compare`）：p95 第 1 对 (i) 1.047、(ii) 1.018，第 2 对 (i) 1.035、(ii) 1.024；线是两对都过 1.3 倍，没有一项过，不停。第 2 对分支连续一组的最大 22.17 毫秒是单独的一个最高值（次高 7.14；同一对基线的 10.25 也是）。安静的间隔四次都 2000–2002 毫秒，每个样本 200。

**池的等待**（spec §2.10、re-107 m9；有 Webhook 的那条写的路，p95 过 P2c 的 1.3 倍即停下查）：P2c 的探针（`A/probes/zz_probe_pool_wait_test.go`）照 spec 拷来、场景不动，改的只是读 `river_job` 的 `webhook.deliver` 任务的几处——改读待投行、链（`webhooks.chain_id`）与链的 `webhook.drain`——和世界的补链间隔取 test 配置的 1 秒（`testConfig` 是一小时；改期的行一秒之后再被取，同 P2c 由 River 的重试一秒之后再取）；源在 `L/probes/t10/zz_probe_pool_wait_test.go`，拷进 `BS` 跑、跑完删。基准的世界（app 的池 4 条，`webhook` 队列 5 个 worker），基准的三组跑两段——对照（无 Webhook）；再加 acme 的 6 个订阅 issue、各指一个黑洞的 Webhook（每个 PATCH 在它的事务里插 6 行待投，60 个 PATCH 共 360 行）与另一个工作区 Beta 的一个答 200 的 Webhook；每组前后读 app 池的 `pgxpool.Stat`，每 100 毫秒采样 running 的 drain、链与待投行；最后写一次 Beta 的工作项，量它的投递多久到。`t10-probe-pool-wait` exit 0（91.9 秒），与 P2c 的 `t15-pool-wait-2`（`SRc` §4.7）并列：

| 组 | P2c PATCH p50 / p95 / 最大 | P2d PATCH p50 / p95 / 最大 | P2d ÷ P2c 的 p95 | P2d 取连接 / 遇空（每次等，毫秒）/ 取连接的总时长（毫秒） | P2c 同左 |
|---|---|---|---|---|---|
| 对照 预热 | 3.47 / 5.07 / 5.61 | 3.56 / 3.75 / 5.16 | 0.741 | 168 / 14（4.99）/ 69.90 | 167 / 15（4.55）/ 68.30 |
| 对照 安静 | 6.88 / 7.88 / 10.90 | 9.99 / 10.90 / 12.79 | 1.383 | 638 / 0 / 0.54 | 334 / 0 / 0.16 |
| 对照 连续 | 3.72 / 5.39 / 6.72 | 4.74 / 6.62 / 8.15 | 1.228 | 169 / 10（3.78）/ 37.79 | 166 / 12（3.67）/ 44.04 |
| 6 个黑洞 预热 | 3.96 / 4.54 / 8.77 | 4.80 / 6.10 / 9.70 | 1.342 | 190 / 23（2.17）/ 49.87 | 181 / 18（2.09）/ 37.58 |
| 6 个黑洞 安静 | 7.40 / 8.02 / 8.39 | 11.15 / 11.98 / 12.38 | 1.493 | 745 / 0 / 0.71 | 878 / 2（0.88）/ 2.29 |
| 6 个黑洞 连续 | 3.85 / 4.18 / 4.55 | 5.06 / 7.71 / 11.96 | 1.845 | 185 / 12（4.54）/ 54.46 | 168 / 13（3.63）/ 47.25 |

- **对 P2c 归档的表过线，查明是机器的时段，不是代码**：有 Webhook 的三组 p95 是 P2c 的 1.342、1.493、1.845 倍，过 1.3 倍，停下查。同一次运行里没有 Webhook 的对照也过（安静 1.383），而 Step 1 的基线（即 P2c 的代码）今天的安静 p95 是 10.23、11.57 毫秒（P2c 的 T15 基线 7.71、10.37）。查法照写入基准：另建临时 detached worktree @ `40e67537`（`<草稿区>/p2d-pool-base`，用完删，`t10-pool-worktree-remove`、`t10-pool-worktree-list`），P2c 的原探针（一字不改）在基线上、P2d 的探针在分支上，同一时段交替两对（`L/t10-pool-wait-pairs.sh`，每次之前 testcontainers 0 再 20 秒；`t10-pool-wait-base-1` 117.8 秒、`-branch-1` 88.7、`-base-2` 114.3、`-branch-2` 88.4，都 exit 0），`t10-pool-wait-compare`：

| 运行 | 树 | 6 个黑洞 预热 | 安静 | 连续 | 对照 安静 | 另一个工作区的投递 |
|---|---|---|---|---|---|---|
| `t10-pool-wait-base-1` | `40e67537`（P2c） | 4.45 / 5.95 / 7.06 | 10.20 / 12.06 / 12.09 | 4.73 / 6.91 / 10.80 | 9.53 / 10.71 / 11.01 | 25.84 秒 |
| `t10-pool-wait-branch-1` | `98bbd30d` | 4.44 / 6.56 / 7.96 | 10.95 / 11.69 / 12.61 | 5.03 / 6.78 / 9.67 | 9.96 / 17.38 / 18.52 | 17.82 毫秒 |
| `t10-pool-wait-base-2` | `40e67537`（P2c） | 4.35 / 6.42 / 8.94 | 10.88 / 12.05 / 12.55 | 4.52 / 7.71 / 9.78 | 9.91 / 15.70 / 17.52 | 26.13 秒 |
| `t10-pool-wait-branch-2` | `98bbd30d` | 4.44 / 9.48 / 10.18 | 9.10 / 11.39 / 12.18 | 4.49 / 4.93 / 8.33 | 9.59 / 10.85 / 12.29 | 14.23 毫秒 |

  分支 ÷ 同一时段的基线，有 Webhook 的 p95：第 1 对 预热 1.103、安静 0.969、连续 0.981，第 2 对 1.477、0.946、0.639——没有一组两对都过 1.3 倍（第 2 对预热的 1.477 是单独的一个，p50 1.021；对照组同样起伏，安静第 1 对 1.622、第 2 对 0.692）。P2c 自己的代码今天在同一台机器上，有 Webhook 的安静 p95 是 12.06、12.05 毫秒，即它归档的 8.02 的 1.50 倍，与 P2d 对归档的 1.49 倍相同。结论：有 Webhook 的写的路上，P2d 的批量插入、外键的 `KEY SHARE` 与提交前的开链没有让 PATCH 变慢；不去掉 `webhooks_chain_id_idx`（R12 写的退路）。对 P2c 归档的表字面上过线，作 spec §7 的“池的等待过线”告知负责人与否，交主控定（§7 第 9 条）。
- **另一个工作区的投递等了 21.86 毫秒**（P2c 26.28 秒；两对里 P2d 17.82、14.23 毫秒，P2c 的代码今天 25.84、26.13 秒）。Beta 的链的 drain 第 1 次被取、snooze 0 次，从提交时插入到被取 0.496 毫秒。那一刻：acme 待投 360 行（到期 357、试过 15）、链 6 条、drain running 3 / scheduled 3——6 个黑洞各有过一次 10 秒的尝试之后都被认成慢（头一次按健康的链取位，按工作区至多 4 条在途），慢链每个工作区至多 c − 1 = 3 条，于是 3 条在途、另 3 条被慢链的上限拒、snooze 30 秒（超过 5 秒的 snooze 是 `scheduled`），空着的 2 个工位里 Beta 的链即刻取到（读法）。100 毫秒的采样：running 的 drain p50 4、p95 5、至多 6（River 的完成器分批写回，同 P2c 的读法）；池借出至多 4（对照至多 1）；取消 0。黑洞收了 18 个请求、记录 16 行（P2c 28、25：慢链的上限让 acme 至多 3 条在途）；末了待投 360 行、链 6 条、未结束的 drain 7 个。`SRc` §7 第 6 条的“到期的积压拖住之后的投递”在这个场景里消掉。

**自动停用**（spec §2.10；只记录、不设线）：P2c 修复轮的探针（`A/probes/zz_probe_auto_disable_test.go`）照拷，场景不动——acme 一个订阅工作项的 Webhook 指一个黑洞（只收不答，每次尝试占到 `Post` 的 10 秒期限），alice 以定速改一个工作项的名字（每次写一个投递），每次至多 11 分钟，停用之后再看 30 秒；改的只是读的几处：每秒读 `consecutive_failures`、`failing_since`、`is_active`、`disabled_reason`、链（`chain_id`、`wake_at`）、这个 Webhook 的 drain 按状态、待投行（行数、到期、试过、最多几次、最老的）与记录（行数、最后一次尝试的行数）。源 `L/probes/t10/zz_probe_auto_disable_test.go`，拷进 `BS` 跑三次、跑完删（驱动 `L/t10-probe-disable.sh`）；时间线 `L/t10-probe-<节奏>/timeline.json`，读法 `L/t10-disable-summary.py`（`t10-disable-summary`）。**配置**：test 配置原样——`webhook.disable_after` 1 分钟、`webhook.retry_delays` 五个 1 秒（一个投递 6 次尝试）、`jobs.webhook_workers` 5——只把 `webhook.relink_interval` 设 1 秒（同 T9 的停用测试；`testConfig` 是一小时，链收尾之后一小时内不会再开）。spec §2.10 写的是“`disable_after` 改为 30 秒”，派单要取 test 配置的 1 分钟或 T9 的配置，本段取 test 配置的 1 分钟（§8 的 T10）。

| 节奏（收据） | P2d 停用 | 连续失败（`failing_since`） | 写 / 待投行 / 停用时 | 请求 | drain | P2c（`SRc` §4.7） |
|---|---|---|---|---|---|---|
| 每 60 秒一次（`t10-probe-disable-60s`，184.5 秒） | 147.6 秒，`failures`，第 3 个写之后 | 约 10 秒起；69.3 秒第 1 个投递用尽时 6 次、失败 59.24 秒，不到 1 分钟不停；147.6 秒第 2 个投递用尽时 13 次、失败 137.6 秒，停 | 3 / 至多 2 行（第 3 个写在第 2 个等重试时先试了一次）/ 余下 1 行在下一步结束 | 13 | 10 个（每次只有一行在等重试即收尾，补链 1 秒内再开） | 260.1 秒停用（`failures`，第 5 个写之后），22 个请求 |
| 每 10 秒一次（`t10-probe-disable-10s`，167.0 秒） | 133.7 秒，`backlog`，第 14 个写之后 | 约 10 秒起，每个请求加一，停用时 13 | 14 / 每 10 秒多 1 行，停用前 13 行（试过 7、最多 3 次，没有一个投递走到第 6 次）/ 停用的那一步结束全部 | 13 | 1 个 | 660.6 秒之内不停用；等着的 66 个，每 10 秒多一个 |
| 每 2 秒一次（`t10-probe-disable-2s`，116.5 秒） | 83.0 秒，`backlog`，第 42 个写之后 | 约 10 秒起，停用时 8 | 42 / 每 2 秒多 1 行，停用前 41 行（试过 7、最多 2 次）/ 停用的那一步结束全部 | 8 | 1 个 | 660.5 秒之内不停用；等着的 331 个，每分钟多 30 个 |

- 读法：链每约 10–12 秒做完一次尝试（黑洞的 10 秒期限，再加只剩一行等重试时收尾、补链再开的 1–2 秒）。到达比它慢时（每 60 秒），一个投递的 6 次尝试一个接一个用完，第一次用尽时若失败已满 1 分钟即以 `failures` 停（第 1 个差 0.76 秒，所以是第 2 个）；等重试的行不挡后面已到期的行（第 3 个写——120 秒——在第 2 个等重试时、137.6 秒之前试了一次）。到达比它快时，尝试先给到期早的没试过的行，没有一个投递走到最后一次尝试，`failures` 停不了（P2c 的形状），而链走到一个没试过、事件已过 1 分钟的头一行时以 `backlog` 停（`drain_attempt.go:111`、`:149-154`：只判没试过的行，从事件的时刻起算，或从本进程开始排干的时刻，取晚的）——每 2 秒一档 83.0 秒，每 10 秒一档因为一部分尝试给了重试、头一行落后得慢，133.7 秒。待投行在停用之前随写线性增长（每 10 秒 1 行、每 2 秒 1 行），停用的那一步全部结束，链收尾、之后不再有请求（停用之后的 30 秒里请求数不动）。`SRc` §7 第 6 条的“自动停用在繁忙时封不住”消掉：三档都在约 1.4–2.5 分钟里停，越繁忙停得越早。
- 默认配置（`disable_after` 24 小时、重试间隔合计约 8.6 小时）下形状相同、时间按 24 小时算：慢的接收端在第一次失败之后的 24 小时之后、下一个投递用尽时以 `failures` 停；繁忙的在头一个没试过的行落后 24 小时时以 `backlog` 停，那之前待投行随写增长（每秒一个写约 8.6 万行）。本段没有实测这一档；P4、P7b 照 R7、R9 写。

### 4.8 各 Task 的 RED、GREEN 与变异

| Task | RED | GREEN | 变异 | 扫查与旧名单 |
|---|---|---|---|---|
| T1 | — | `t1-fields`、`t1-lint-go` | — | `t1-pc-numbers`、`t1-ci-summary-fin`、`-main`、`t1-merge-facts`、`t1-pc-labels-2` |
| T2 | — | — | — | 基线：845 = 217 + 292 + 336、矩阵 3794、订阅者 15、周期 7 行、清理三项、webhook 单测 449 名、config 525、jobs 48、`t2-webhook-json` 49 个顶层 |
| T3 | `t3-red-config`、`-schema`、`-adapter`、`-app` | `t3-config`、`t3-migrations`、`t3-domain`、`t3-app`、`t3-adapter`、`t3-boot`、`t3-gen-check` | 16 个，都红（两个以 `-2` 为准） | `t3-scan` 61 个顶层；config 525 名缺 3（改名）、webhook 449 名缺 2（`failures_test.go` 接过） |
| T4 | `t4-red-schema`、`t4-red-boot` | `t4-migrations`、`t4-boot`、`t4-archtest`、`t4-purge-guards`、`t4-gen-check` | 8 个，都红 | `t4-scan` 94 过 1 跳；清理守卫与 T2 同形 |
| T5 | `t5-red`（编译） | `t5-adapter`、`t5-fence`、`t5-explain`、拆分后 `-split` 四张、`t5-gen-check` | 26 个（plan 22、另 4），都红 | `t5-scan` 47 个顶层；拆分前后 55 个名字、300 次运行逐名同 |
| T6 | `t6-red`、`-red-jobs`、`-red-boot`、`-red-boot-2` | `t6-app`、`t6-river`、`t6-unit`、`t6-jobs`、`t6-boot`、`t6-boot-poll`、`t6-archtest` | 12 个（plan 6、主控 3、另 3），都红 | `t6-scan` 62 个顶层；jobs 48 名缺 0 |
| T7 | `t7-red`（编译） | `t7-app-2`、`t7-unit-2`、`t7-build`、`t7-archtest` | 32 个（plan 29、另 3），`-final` 一轮都红 | webhook 模块顶层 173 → 198 |
| T8 | `t8-red`、`-red-boot`、`-red-head-errors`、`-red-hooks`、`-red-at-commit` | `t8-app`、`t8-river`、`t8-unit`、`t8-boot`、`t8-matrix`、`t8-hooks`、`t8-at-commit-*`、`t8-fence-20`、`t8-boot-2`、`t8-final-unit-3`、`t8-gen-check-2` | 26 + 1 + 9 个，都红；4 个重跑、4 个作废（§4.5） | `t8-scan`、`t8-final-scan`、`t8-scan-3` 各 217 个顶层；`t8-shard1` 292 个；`t8-dead` 三项 |
| T9 | 实现之后写，以变异为证 | `t9-boot-2`、`t9-repeat-2`（`-count=5`） | 18 个，都红；6 个以 `-2` 重跑 | `t9-go-list` 856 个 = 220 + 295 + 341；`t9-webhook-json`、`t9-margin`、`t9-margin-floor` |
| 修复轮 | `fx-red`（两格，在保持行为的一步之上） | `fx-green`、`fx-pf-postgres`、`fx-fence-20`、`fx-scan`、`fx-lint-go` | 3 个，都红 | 整审的探针 `fx-probe-stale-now` 在 `eef5f05e` 上复现次要 1；`fx-scan` 58 个顶层 |

每个变异都由各 Task 的驱动（`L/t<N>-mutations.py`）以旧串恰现一次改入、跑完 `restored=yes`；失败处与改的文件逐个在台账各 Task 的“变异”行。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（`gates.sh cp0`，T2 之后、T3 之前） | `f19f51c2` | 九张收据全 0、`inputs_unchanged`（2026-12-07T12:49:53Z 起）：`cp0-gen-check` 6.7 秒、`cp0-lint-go` 1.9、`cp0-test-shard0` 398.8（bootstrap 269.531）、`cp0-test-shard1` 442.6（437.020）、`cp0-test-shard2` 514.9（508.852；217 + 292 + 336 = 845，名单 cksum `2617825917 8361`、`51263682 11108`、`144715494 12879`，18 个 CPU，顶层 213 过 4 跳、291 过 1 跳、332 过 4 跳，三路没有 `--- FAIL`）、`cp0-lint-web` 4.9、`cp0-knip` 5.0、`cp0-test-web` 102.6（16 个任务，9 个缓存）、`cp0-build-e2e` 291.1（608 passed，4.8 分钟）。bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读 | — |
| 本机三路（主控，T8 之后、T9 之前） | `f7ffa9be` | `mid-test-shard0` exit 0（403.3 秒，bootstrap 272.597；217 个，213 过 4 跳）、`mid-test-shard2` exit 0（482.6 秒，476.855；335 个，331 过 4 跳）；`mid-test-shard1` exit 2（464.3 秒，bootstrap 458.802 FAIL；292 个，290 过、1 跳、1 红）：`TestRecentVisitWritesInterleave/the_trim_and_a_subtree's_deletion` 的 `one_past_the_cap` 与 `two_past_the_cap` 两格（`navigation_recent_visits_interleaving_trim_test.go:97`：“alice's deletion holds erin's visit … no lock while it waits; want FOR NO KEY UPDATE”）；共 844 = 217 + 292 + 335（T8 删两个、改名一对），名单 cksum `2617825917 8361`、`3674110518 11093`、`3479092658 12826`。**根因**：`514c52be`（T8 锁的环的第一个修）把删子树的逐个 `Publish` 改成一次 `PublishAll`，派发器按登记的次序走订阅者，`notify_on_issue_events`（`HandleAll`，第 10 个）把 `Handle` 的订阅者分成两段，前一段（含通知的删除）先收齐全部事件，删除于是在等子项的通知时还没取父项的访问记录的锁——M7 钉住的跨模块取锁次序变了（§3 的 T8）。**修**：撤回 `ddefa329`、提交前的钩子 `48f45db4`、订阅者在提交之前一次开链 `fe326092`。**复跑**：`t8-revert-visits` exit 0（撤回之后 `TestRecentVisitWritesInterleave` 全过）；`t8-shard1` exit 0（460.3 秒，bootstrap 455.041；第 1 路 292 个，291 过、1 跳，名单 cksum `3674110518 11093`，`one_past_the_cap` 0.38 秒、`two_past_the_cap` 0.26 秒）；`t8-scan-3` exit 0（398.4 秒，bootstrap 397.239，217 个顶层过）。两张复跑的收据 HEAD 是 `ddefa329`：钩子与订阅者的改动未提交时跑、之后原样提交（`inputs_unchanged`）。第 0、2 路在定稿上的整路由检查点 1 跑。台账先只记了 `one_past_the_cap` 一格（PR:330），以日志的两格为准。plan 的 `mid-webhook-json` 与 `mid-margin` 没有单独的收据，余量由 T9 当场重算（§6） | — |
| T9 之后（主控） | `98bbd30d` | — | 分支 CI 1（47904767432，attempt 1）**红**：server (1) 一格 `TestAssetS3Lifecycle/app_shutdown_and_constructor_failure/normal_shutdown_and_repeated_close`（`BS/asset_lifecycle_test.go:70` “storage closed before HTTP then jobs stopped”），e2e 两片因之跳过；server (0)、(2) 与 web 两路绿。名单外的旧测试、M5 起的竞态，没有重跑，由 `eef5f05e` 修测试的同步（下文“分支 CI 1 的红”，§8） |
| 检查点 1（`final.sh cp1` 与 `cp1-quick.sh cp1`，主控） | `eef5f05e` | 13 张收据全 0、`inputs_unchanged`、HEAD `eef5f05e`（2026-12-07T20:40:37Z 起，与整分支审查、分支 CI 2 同时开始）：`cp1-gen-check` 5.0 秒、`cp1-lint-go` 1.7、`cp1-test-shard0` 413.8（bootstrap 284.512）、`cp1-test-shard1` 469.6（464.287）、`cp1-test-shard2` 510.6（505.236；220 + 295 + 341 = 856，名单 cksum `2278374111 8499`、`3313279867 11217`、`3606040198 13083`，18 个 CPU，顶层 216 过 4 跳、294 过 1 跳、337 过 4 跳，三路没有 `--- FAIL`）、`cp1-lint-web` 3.4、`cp1-knip` 2.8、`cp1-test-web` 101.6、`cp1-build-e2e` 289.3（608 passed，4.7 分钟），`cp1-quick.sh` 的四张（`cp1-default-list`、`-e2e-scope`、`-web-scope`、`-ci-scope`）。bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读 | — |
| 检查点 1 之后（主控） | `eef5f05e` | — | 分支 CI 2（47914043698，attempt 1）全绿：bootstrap 292.209 / 581.533 / 521.660 秒，e2e 308 + 305 passed；e2e (2) 占 35 分钟的 91.6%（装浏览器 736 秒，apt 的镜像慢，下文） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；— 是没有这一步或这一步 skipped。前两行是本段基线的同一棵树（`28f4d190` 与 `40e67537` 同树），照抄 `SRc` §5，作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 47771573242（P2c 最终分支 CI，`28f4d190`） | 652 / 38 / 71 / 515 / 297.850，20261129.29.1 | 601 / 575 / 552.574，20261129.29.1 | 595 / 569 / 545.652，20261129.29.1 | 462 / 2 / 68 / 349 / 4 / 10，20261129.29.1 | 633 / 609，20261129.29.1 | 848 / 38 / 35 / 734，20261129.29.1 | 862 / 36 / 31 / 748，20261129.29.1 |
| 47775870642（P2c 合入后的 main，`40e67537`，与 `28f4d190` 同树） | 651 / 36 / 69 / 505 / 289.159，20261129.29.1 | 817 / 787 / 753.953，20261129.29.1 | 587 / 550 / 528.083，20261129.29.1 | 677 / 3 / 98 / 526 / 6 / 19，20261129.29.1 | 352 / 334，20261129.29.1 | 1165 / 26 / 53 / 1036，20261129.29.1 | 1191 / 35 / 52 / 1051，20261129.29.1 |
| 47904767432（分支 CI 1，T9 之后，`98bbd30d`） | 884 / 54 / 106 / 695 / 368.322，20261129.29.1 | 770 / 733（红）/ 706.952（FAIL），20261129.29.1 | 701 / 670 / 636.960，20261129.29.1 | 520 / 2 / 74 / 399 / 4 / 13，20261129.29.1 | 614 / 587，20261129.29.1 | 跳过（server 红，没有日志） | 跳过 |
| 47914043698（分支 CI 2，检查点 1 之后，`eef5f05e`） | 650 / 36 / 69 / 501 / 292.209，20261129.29.1 | 641 / 604 / 581.533，20261129.29.1 | 581 / 544 / 521.660，20261129.29.1 | 470 / 2 / 67 / 347 / 4 / 11，20261129.29.1 | 466 / 440，20261129.29.1 | 1056 / 84 / 41 / 877，20261129.29.1 | 1923 / 736 / 52 / 1079，20261129.29.1 |

- **出处**：分支 CI 1 取自 `ci1-fetch`（2026-12-07T20:08:37Z，`L/ci-fetch.sh`，`gh` 只读；原件 `L/ci-ci1/` 的 `jobs.json` 与作业日志）——它 exit 1：跳过的 e2e 作业没有日志（`gh` 答 404，`job-146936819923.log` 是 BlobNotFound 的正文），脚本在写 `summary.txt` 之前就退出了；修复轮以 `L/ci-summary.py` 从在的日志重生成（`fx-ci1-summary`）。分支 CI 2 取自 `ci2-fetch`（21:23:21Z，exit 0，原件 `L/ci-ci2/`）。两行的数由修复轮的 `fx-ci-numbers`（`L/fx-ci-numbers.py`，P2c 的同名脚本换上本段的 14 个新测试，失败的一路读它的 `FAIL` 行）从原件重算，与两份 `summary.txt` 相符；分支 CI 1 server (1) 的 Test 一步是红的，733 秒照 `jobs.json`。秒数、bootstrap、映像与顶层的过与跳照 `SRb` §5 的定义。
- **映像**：分支 CI 1 跑了的六个作业与分支 CI 2 的七个都在 20261129.29.1，与基线的两次相同。
- **核**：三路的“第 k 路（共 3 路，桶 …）”两次都是 856 个中的 220 + 295 + 341（4 个 CPU），等于 `t9-go-list` 与检查点 1，名单 cksum 同上；顶层：分支 CI 1 216 过 4 跳、293 过 1 跳 1 红、337 过 4 跳，分支 CI 2 216 / 4、294 / 1、337 / 4（同检查点 1）；分支 CI 2 七个作业的日志都没有 `--- FAIL` 与 `FAIL` 行，分支 CI 1 只有 server (1) 那一格的三行 `--- FAIL` 与三行 `FAIL`。14 个新的 bootstrap 测试两次都 PASS、在各自的路（§6）。web (1) 332 个文件 / 3816 条，web (2) 331 / 3482、各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147，与基线相同。lint 的档案缓存命中（核对、解出两行，没有下载）。e2e：分支 CI 2 308、305 passed（14.6、17.9 分钟），合计 613 = 默认 608 + 两片的 `s3-fixture` 依赖 5 条，同 P2c。`TestPermissionMatrix` 在 server (1)：Go 报 2.08s、1.81s，`=== RUN` 到 `--- PASS` 的墙钟 180.5、116.3 秒（`fx-matrix-wall`）。`TestWebhookAYieldedChainWaitsOnlyTheWebhookQueuesPoll`（第 0 路）量到的再取间隔：分支 CI 1 246.6 / 365.4 毫秒（`L/ci-ci1/job-146926396253.log:2601`），分支 CI 2 272.9 / 378.8 毫秒（`L/ci-ci2/job-146958962863.log:2601`），都在 600 毫秒的线之内，最大 378.8 毫秒，没有过整审观察 2 的 500 毫秒，线不动（§9 第 2 条）。
- **占期限**（server、web 25 分钟，e2e 35 分钟；bootstrap 占 `go test` 的 1200 秒）：分支 CI 1 server (0) 58.9%（bootstrap 30.7%）、(1) 51.3%（58.9%）、(2) 46.7%（53.1%），web (1) 34.7%、(2) 40.9%，e2e 跳过；分支 CI 2 server (0) 43.3%（24.4%）、(1) 42.7%（48.5%）、(2) 38.7%（43.5%），web (1) 31.3%、(2) 31.1%，e2e (1) 50.3%、(2) **91.6%**——只有它过八成（下文）。
- **判别**（与基线的 main 47775870642 比，与彼此比）：
  - 分支 CI 1 对基线 main（`40e67537`）：server 跑的代码不同（本段的 server 改动与 14 个新测试）；bootstrap 第 0 路 289.159 → 368.322 秒（+27.4%，3 个新测试 `-v` 之和 14.41 秒），第 1 路 753.953 → 706.952（−6.2%，4 个新测试 9.29 秒，改过的 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff` 10.13 秒、`TestAllPeriodicJobsRun` 26.94 秒），第 2 路 528.083 → 636.960（+20.6%，7 个新测试 21.00 秒）；第 0、2 路多出的远大于新测试之和，同一次里不跑测试的步也慢（server (0) 的 Generated code 36 → 54、Lint 69 → 106 秒，web (2) 334 → 587 秒）——是 runner。
  - 分支 CI 2 对分支 CI 1：两次之间只改了 `BS/asset_lifecycle_test.go` 的 +8 行与 T10 的文档，server 的产品代码相同；bootstrap 368.322 → 292.209（−20.7%）、706.952 → 581.533（−17.7%）、636.960 → 521.660（−18.1%），web (2) 614 → 466——只能是 runner。对基线 main：第 0 路 +1.1%、第 1 路 −22.9%、第 2 路 −1.2%。
- **分支 CI 1 的红**（server (1)；没有重跑——根因在先，负责人的 CI 规矩；主控的 Ruling，PR:403）：`TestAssetS3Lifecycle/app_shutdown_and_constructor_failure/normal_shutdown_and_repeated_close`（`BS/asset_lifecycle_test.go:70` “storage closed before HTTP then jobs stopped”），日志里只有 http listening .724 → shutting down .745 → http stopped，没有 jobs started 也没有 jobs stopped。根因：`runBuiltAppWithStop` 只等 `/healthz`（`BS/app_test.go:145-180`），`jobs.Runner.Start` 在 goroutine 里起 River（`PF/jobs/jobs.go:118-150`），River 起来之前就停时 `Stop` 不写 “jobs stopped”（`:163-167`）；这一格起来约 20 毫秒就停，却断言日志里有 “jobs stopped”——M5 起就有的竞态，之前归档的 CI 里从没红过，River 慢过 `/healthz` 的那一刻才红。P2d 没有让 River 的 Start 变慢：基线 `40e67537` 的临时 worktree 与 HEAD 交替两对、各 60 次起停，“http server listening → jobs started” 的 p50 8.94 / 8.83 毫秒、p95 9.92 / 9.61 毫秒（`fl-start-summary`），本机 River 都在 `/healthz` 之前约 12 毫秒起来；未改的测试 `-count=50` 两边都 0 败（`fl-count50-base`、`-head`）。修（`eef5f05e`，测试一侧 +8 行）：`runBuiltAppWithStop` 之后、`stop` 之前有界（10 秒）等日志出现 `msg="jobs started"`，断言不变（存储在 HTTP 停、jobs 停之后才关）；变异——去掉等待、测试一侧借走池的全部连接 2 秒造一次慢起——五次全红、日志与 CI 的一字不差（`fl-mut-no-wait-slow-start`），同样慢起而保留等待的对照五次全绿（`fl-ctl-wait-slow-start`）；改后 `-count=50` 0 败（`fl-count50-fixed-2`；`fl-count50-fixed` exit 1 是 Go reaper 的 “invalid port”、测试体没跑，简报的已知签名，等过之后在同一棵树上重跑一次），S3 的整个测试一次过（`fl-s3-lifecycle`）。名单外的旧测试，照负责人 M8 的范围（让 CI 红的间歇），§8。
- **e2e (2) 的 91.6%**（分支 CI 2，1923 秒；主控查明，PR:430）：装浏览器一步（`playwright install --with-deps`）736 秒——apt 从 azure.archive.ubuntu.com 下 49.2 MB 用了 11 分 54 秒（68.9 kB/s，`L/ci-ci2/job-146966372854.log:475`；最慢的 libcodec2 9 MB 133 秒、fonts-wqy-zenhei 7.5 MB 108 秒），同一次的 e2e (1) 下同样的 49.2 MB 用 60 秒（`job-146966372636.log:469`，这一步 84 秒），P2c 的分支 CI 2、最终分支 CI、main 三次的这一步 25、36、35 秒；测试本身 17.9 分钟，P2c 同一路 12.4–17.5 分钟（main 17.5）。**Ruling（主控）**：环境（镜像慢），不是 P2d；预算与作业结构都不动；作为负责人 e2e 余量那次决定（2026-12-05 定在 P4 之后）的证据（§7 第 10 条）。

## 6. 新测试的落路与余量

**新的顶层测试**（`t2-go-list` 845 → `t9-go-list` 856：T6 多 1、T8 删 2 与改名一对、T9 多 12，没有重名；`L/t9-buckets.md`）。桶 = `printf %s <名字> | cksum` 的第一个数对 100 取余，路照 `tools/go-test-shard.sh:20` 的 `cuts=(0 24 60 100)`；三路按名单 220 + 295 + 341（T2 时 217 + 292 + 336）。spec §2.11 拟的 11 个名字都落在拟的桶与路。本机一列：`t9-boot-2`（一次）与 `t9-repeat-2`（五次），都在定稿的代码上；`t9-webhook-json` 是余量所用的那一次；T6、T8 的两个取 `t9-webhook-json`。分支 CI 一列是 Go 在各作业日志里报的 `--- PASS` 的秒数（`fx-ci-numbers`，修复轮回填）；分支 CI 1 的第 1 路红在一个旧测试上，这一路的新测试照样跑完、都过。

| 测试（文件，Task） | 桶 | 路 | `t9-boot-2` | `t9-repeat-2` ×5 | `t9-webhook-json` | spec 估 | 分支 CI 1 / 2 |
|---|---|---|---|---|---|---|---|
| `TestWebhookSlowChainsAcrossWorkspacesLeaveAWorker`（`webhook_backlog_test.go`，T9） | 8 | 0 | 4.46 | 4.43–4.45 | 4.46 | 约 8 | 4.62 / 4.48 |
| `TestWebhookAYieldedChainWaitsOnlyTheWebhookQueuesPoll`（`webhook_due_test.go`，T9，主控的再取一格） | 19 | 0 | 4.56 | 4.04–4.57 | 4.63 | — | 4.47 / 4.61（再取 246.6、365.4 / 272.9、378.8 毫秒） |
| `TestWebhookChainLeavesNoRowBehind`（`webhook_chain_test.go`，T9） | 20 | 0 | 4.71 | 4.51–4.90 | 4.21 | 约 7 | 5.32 / 4.28 |
| `TestWebhookABacklogDelaysOnlyItsOwnWebhook`（`webhook_backlog_test.go`，T9） | 32 | 1 | 2.81 | 1.53–2.82 | 1.52 | 约 6 | 2.40 / 1.67 |
| `TestTheJobsConfigPollsTheWebhookQueueAlone`（`app_serve_test.go`，T6） | 33 | 1 | — | — | 0.00 | — | 0.00 / 0.00 |
| `TestWebhookAStuckChainIsReclaimed`（`webhook_chain_test.go`，T9） | 35 | 1 | 1.21 | 2.71–4.44 | 3.48 | 约 5 | 3.53 / 4.33 |
| `TestWebhookARetryWaitsWithoutHoldingTheDueOnes`（`webhook_due_test.go`，T9） | 42 | 1 | 1.51 | 0.55–3.63 | 4.07 | 约 4 | 3.36 / 1.58 |
| `TestWebhookBacklogFallingBehindTurnsItOff`（`webhook_backlog_test.go`，T9） | 61 | 2 | 3.20 | 3.20–3.25 | 3.20 | 约 5 | 3.36 / 3.24 |
| `TestWebhookAPoisonRowLetsTheChainMoveOn`（`webhook_chain_test.go`，T9） | 75 | 2 | 0.24 | 0.23 | 0.23 | 约 2 | 0.51 / 0.36 |
| `TestWebhookChainIsOneDrainPerWebhook`（`webhook_chain_test.go`，T9） | 76 | 2 | 5.18 | 4.93–5.45 | 4.93 | 约 6 | 5.43 / 4.95 |
| `TestWebhookPingGoesFirstAndOnce`（`webhook_due_test.go`，T9） | 81 | 2 | 1.55 | 1.55–1.56 | 1.55 | 约 3 | 1.72 / 1.54 |
| `TestWebhookAFastReceiverKeepsItsPaceThroughSomeFailures`（`webhook_due_test.go`，T9） | 81 | 2 | 3.15 | 3.15–3.39 | 3.20 | 约 4 | 3.36 / 2.99 |
| `TestWebhookFailingForTheWindowTurnsItOffWhileBusy`（`webhook_disable_test.go`，T9） | 88 | 2 | 5.80 | 5.78–6.54 | 5.82 | 约 8 | 6.12 / 5.86 |
| `TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction`（`webhook_enqueue_test.go`，T8 改名） | 98 | 2 | — | — | 0.45 | 0.5 | 0.50 / 0.47 |

删去的三个（`t2-webhook-json` 的秒数）：`TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction`（桶 25，第 1 路，0.21 秒，改名为上表末行）、`TestWebhookABlackHolesBacklogLeavesTheQueueToTheOthers`（76，第 2 路，10.39 秒）、`TestWebhookAWorkspacesBlackHolesLeaveAWorkerToTheOthers`（89，第 2 路，0.44 秒）。`t9-boot-2` 的和：第 0 路 3 个 13.73 秒、第 1 路 3 个 5.53 秒、第 2 路 6 个 19.12 秒。改过的旧测试里涨得最多的是 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（桶 33，第 1 路）：T2 4.66 秒，T3 之后 8–10 秒，T8 之后 11–14 秒（`t9-webhook-json` 14.31 秒，§7 第 7 条）；`TestAllPeriodicJobsRun`（桶 51，第 1 路）7 → 8 行，T2 的 18.80 秒（`t2-periodic`）→ T6 的 24.29 秒（`t6-boot`）。分支 CI 1 / 2 的和：第 0 路 3 个 14.41 / 13.37 秒、第 1 路 4 个 9.29 / 7.58 秒、第 2 路 7 个 21.00 / 19.41 秒；`TestWebhookRetriesAFailureThenCountsAndTurnsItOff` 10.13 / 11.90 秒，`TestAllPeriodicJobsRun` 26.94 / 24.94 秒（`fx-ci-numbers`）。

**余量**（spec §2.11 的算法：P2c 四次 CI 里 bootstrap 最快的样本 × 1.27–1.30 加本机增量 × 1.30；另以最慢的样本为底、增量乘“最慢的 CI ÷ 本机”；go test 的期限 20 分钟、作业 25 分钟，八成即停下报告）：

- T9 当场重算（`t9-margin`，`L/t12-margin.py t2-webhook-json.log t9-webhook-json.log`）：第 0 路 +10.92 秒 → bootstrap 381–390 秒（31.8–32.5%）、作业 875–894 秒（58.3–59.6%）；第 1 路 +17.86 秒 → 725–742 秒（60.4–61.8%）、作业 786–805 秒（52.4–53.6%），以最慢的样本（main CI 47775870642 的 753.953 秒，× 1.692）784 秒（65.3%）；第 2 路 +12.73 秒 → 678–694 秒（56.5–57.8%）、作业 751–768 秒（50.0–51.2%）。
- 两种增量取大者（`t9-margin-floor`，§3 的 T9）：(a) `t9-margin` 的增量、第 1 路把 `TestAllPeriodicJobsRun` 换成 T6 的 +5.5 秒；(b) 整路的本地，`cp0-test-shard<k>` 对 T8 最后一次整路（`mid-test-shard0`、`-2` 在 `f7ffa9be`，`t8-shard1` 的树）加 T9 新测试四次里最慢的。第 0 路取 (b) +17.17 秒 → 390–398 秒（32.5–33.2%）、作业 883–902 秒（58.9–60.2%）；第 1 路取 (b) +29.00 秒 → 739–756 秒（61.6–63.0%）、作业 801–819 秒（53.4–54.6%），最慢的样本 × 1.692 → 803 秒（66.9%）、作业 866 秒（57.7%）；第 2 路取 (a) +12.73 秒 → 678–694 秒（56.5–57.8%）、作业 751–768 秒（50.0–51.2%）。三路都在八成（bootstrap 960 秒、作业 1200 秒）之下，最紧的是第 1 路以最慢样本的一档 803 秒（离 960 秒 157 秒）；与 spec §2.11 的预估（第 1 路约 741–758 秒、805 秒）相合。不改切点与时限。
- 以分支 CI 的实测再算（`fx-margin-ci2`，`L/fx-margin-ci2.py` 读 `fx-ci-numbers` 的两次）：分支 CI 2 的 bootstrap 292.209 / 581.533 / 521.660 秒（24.4 / 48.5 / 43.5%），作业 650 / 641 / 581 秒（43.3 / 42.7 / 38.7%）；乘慢 runner 的 1.27–1.30：bootstrap 371–380 / 739–756 / 663–678 秒（30.9–31.7 / 61.5–63.0 / 55.2–56.5%），作业 826–845 / 814–833 / 738–755 秒（55.0–56.3 / 54.3–55.6 / 49.2–50.4%），与 T9 的预估（上一条，第 1 路 739–756 秒）相合。本段各次 CI 里最慢的是分支 CI 1 的第 1 路 706.952 秒（58.9%，红的那一次，整路跑完），低于基线 main 的 753.953 秒。三路都在八成之下，不改切点与时限。

## 7. 交给 P3–P8 与收尾

1. **给 P3a**：`PF/config/config.go` 拆过之后 384 行（T3：400 → 383 → 384），调用日志的配置可加；`BS/permission_matrix_webhook_test.go` 仍 400 行（本段净 0）；`cleanup.expire_logs` 不变。近 400 的：`WH/app/fakes_test.go` 397 行（本段净 0）。
2. **给 P4**：`failing_since`（“自 … 起没有成功过，已失败 n 次”，不写倒计时：停用发生在窗口之后的那个投递用尽重试时）与 `consecutive_failures` 的新语义（连续失败的请求数）；停用原因 `failures` 的新说法、`backlog`（“投递落后超过 …”）；ping 合并时回答的是已在的那个投递 id、执行者是先点的那位；停用之后待投的投递在链下一次走到时结束，重新启用之前要说明；一个投递因一步反复出错 10 次被结束时页面上没有它的记录，只有服务端的 ERROR 日志（R12，re-108 m6）。
3. **给 P7b（README）**：spec §5 的那一条全部，数照 T9 的实测（spec R3、R5 已改）：每个 Webhook 一条串行的链与它的吞吐（webhook 队列 200 毫秒的轮询之下，一条链独自排干时周期约 2.3 秒、约 89% 的时间在投，接收端每次 20 毫秒约每秒 32 个、200 毫秒约每秒 4 个）；两层在途上限与 R5 的上界（默认值下一阵至多约 1.1、3.8、9.8 秒）；慢只按耗时判（1 秒以上的尝试，标记留 10 分钟），快而部分失败的接收端的吞吐照它自己的；R5 照实写的四条限制（下面第 6 条）与许多忙而健康的链时的限制（每条约 2.3 秒 ÷ 空着的工位），调大 `jobs.webhook_workers` 是运维的手段；投递是至少一次（进程停顿过租约时一次尝试可能发两次），按 `X-Nerve-Delivery` 去重；到期的链多到约 300 条以上同时忙时轮转不再公平；单进程的前提；按时间停用与 `webhook.disable_after`、`webhook.relink_interval` 的含义，投递落后的停用（不算 nerve 自己停着的时间）；停用之后待投的投递结束；崩溃或排干任务丢了之后一条链约两分钟内由补链接上；一行反复出错 10 次被结束；开链在写的提交之前一次，写与写在开链处只等对方提交前的那一小段（R17）；时钟同步；怎么认积压（`webhook_deliveries` 按 `webhook_id` 数）、怎么止（停用那个 Webhook，或总开关）；总开关与恢复的次序。
4. **给 P8**：写入基准与 P2c 两个探针在 P2d 上的数（§4.7）进发布前清单。
5. **v0 之后**（`D:437` 的清单）：多个 nerve 进程时按工作区的在途上限——按 Webhook 的串行在库里，多进程也成立；两层在途上限与慢的标记在进程内，一个只慢不失败的接收端在每个进程里各有一次不受限的尝试；租约的两头若在不同的机器上，钟差要小于租约的余量（约 45 秒，re-108 o4）。
6. **已知限制**（`D:132`、spec R5、R12；照实，不加机制）：
   - **头一次慢的那一阵**（R5 ①）：一个接收端头一次慢的尝试仍按健康的链取位，许多接收端同一时刻变慢时，别的工作区会一次性地等——re-108 的模型（W = 5）在 River 1 秒的轮询之下是两个工作区各 3 个约 10 秒、各 20 个约 19 秒、五个各 20 个约 41 秒、二十个各 5 个约 5 分钟；webhook 队列 200 毫秒的轮询各少至多约 0.9 秒（约 9、18、40 秒与约 5 分钟），主体是那一次 10 秒的尝试，没有重测。标记过期的死链每 10 分钟各再试一次；慢链之间不排队、等多久随条数增长；W = 1 时没有可留的工位。
   - **约 300 条以上同时忙的链，轮转变成抽签**（re-108 m2，R12）：一轮超过租约（W = 5、每片约 2 秒时约 300 条以上）时活着的任务也被收回，新任务排到队尾、丢了位次（re-108 的模型：400 条时相邻两片的间隔 p95 约 250 秒，个别半小时没轮到）；v0 的规模离它远。
   - **一行反复出错 10 次即放弃一个投递、页面上没有记录**（re-108 m6，R12）：错记在行上、退避合计约 5 分钟，第 10 次结束这一行、记一行 ERROR 日志，不留投递记录；错出在 POST 之后时接收端至多收到 10 次同一个投递。
   - 许多忙而健康的链排在前面时，别的工作区每条多等约 2.3 秒 ÷ 空着的工位（R5）。
   - `SRc` §7 第 6 条交来的四条，本段消掉（§4.7 的探针在 P2d 上重测）：到期的积压拖住别的投递（另一个工作区的投递 26.28 秒 → 21.86 毫秒，两对复测 17.82、14.23 毫秒）；系统事件被饿住（不再分优先级，R6）；ping 不受约束（每个 Webhook 至多一个待投、合并，R10）；自动停用在繁忙时封不住（按经过的时间，§4.7 的三档 147.6、133.7、83.0 秒都停用，P2c 后两档 660 秒之内不停）。
7. **整分支审查（`fable`）的清单**（整审逐条答了：严格解码不放宽、交接写进第 8 条；重试的组合测试不必拆；其余同意，§9 第 1 条）：
   - T7 的严格解码：`readEvent` 以 `DisallowUnknownFields` 读 `changes`，并把“类型与资源的类不符”算解不出（PR:239、286）——新版本写进一个旧版本不认得的字段，旧版本的排干会让这一行以“读不了”结束（ERROR，不留记录）；v0 单进程、不滚动升级，主控交整审看取舍。
   - 重试的组合测试 `TestWebhookRetriesAFailureThenCountsAndTurnsItOff`（桶 33，第 1 路）由 T2 的 4.66 秒涨到约 14 秒（T3 加按时间停用的一段另起世界、T8 之后每次重试要等补链的 1 秒，`t9-webhook-json` 14.31 秒，PR:384）；已计入 §6 的余量，整审看它要不要拆。
   - T5 的 `t5-mut-fence-lock` 不杀“ping 先”一格（锁矩阵如此，由 `-fence-order`、`-head-ping` 杀，PR:184）；T7 读不到的资源以池上的一条 `Finish` 结束、不核令牌（PR:237）。
   - R2、R3、R5、R12 所依的 River 行为与 PostgreSQL 的行锁语义，请对着 `RV`、`RVD` 的源重核（plan 的“之后”第 1 条）；提交前的钩子（`PF/postgres/tx.go`）是平台的新能力，用途写窄了，请看它的守卫与说明。
8. **给 P3 之后动事件的段**：派发器按登记的次序走订阅者，`HandleAll` 的订阅者把 `Handle` 的分段，一个事务里逐个 `Publish` 还是一次 `PublishAll` 决定跨模块的取锁次序，M7 的 `TestRecentVisitWritesInterleave` 钉着它（§5 的本机三路）；改发布的写法之前先跑它。要在一个事务里、在它做完别的之后按固定次序一次取锁的工作，用 `postgres.BeforeCommit`（webhook 的开链是第一个用者），不要在每次发布时当场取（T8 的环）。`webhook_deliveries.changes` 是存储格式（整审观察 1）：排干以 `readEvent` 严格解码（`DisallowUnknownFields`，类型与资源的类不符也算解不出，T7），所以改 `domain.Change` 的 JSON 形状就是改待投行的存储格式——改名或删字段，升级那一刻还在待投的旧行会被新版本当成读不了、以一行 ERROR 结束、不留记录（接收端正在失败重试时一行可以留 8 个多小时）；加字段则在退回旧版本时同样。要么只加可选字段并接受退回旧版本时丢行，要么带迁移，要么让读的一侧认两种形状；v0 单进程、不滚动升级，T7 的严格解码不放宽。
9. **交主控定的（T10）**：池的等待对 P2c 归档的表字面上过 1.3 倍（有 Webhook 的三组 1.342、1.493、1.845），同一时段与 P2c 的代码交替两对不过（§4.7），实现代理判为机器的时段、没有停；要不要作 spec §7 的“池的等待过线”告知负责人，由主控定。自动停用的探针取 test 配置的 1 分钟、不是 spec §2.10 写的 30 秒（§8 的 T10）。主控已定（PR:410）：池的等待不算 spec §7 的过线（同一时段的对照不过），不作待决事项、白话里一句带过；停用探针的 1 分钟与 T10 的其余偏离接受。
10. **给负责人 e2e 余量的那次决定（2026-12-05 定在 P4 之后）**：分支 CI 2 的 e2e (2) 1923 秒，占 35 分钟的 91.6%（§5）——装浏览器一步 736 秒（apt 的 azure 镜像 68.9 kB/s；同一次的 e2e (1) 84 秒，P2c 三次 25–36 秒），测试本身 17.9 分钟（P2c 同一路 12.4–17.5 分钟）。主控判为环境、不是 P2d，预算与作业不动（PR:430）；可选的办法（如缓存浏览器的系统依赖）属作业结构，归那次决定。

## 8. 文档

- **T1**：`BS/app.go` 的 `wiring` 里 `proj` 与 `hooks` 两个字段照 `modules()` 的次序换位（`010858fb`，限定复审观察 4）；`SRc` 的状态行、§1 修复轮一行的第七个提交（6 个文件 +35 −24）与全 SHA、`:96`、`:147`、`:190`（次要 2 的 (a)、(e)、(b)）、§5 的三行、§7 第 9 条的半句与第 11 条（观察 3、1）、§9 的引言、第 1–3 条的几处（次要 2 的 (c)、(d)，观察 2，F7 的四张收据）与第 4–8 条；P2c spec 的状态行、`:202` 与 `:300` 各半句（次要 1）与 §4 的 A1–A15 勾选、各带出处；P2c plan 的抬头（步骤不勾）；`docs/v0/plane-diff.md:338` 的一个词（次要 1，744 行不变）；设计 `:519`、`:520`（行内改，769 行不变）；本记录的骨架。数都由 `t1-pc-numbers` 从 P2c 的归档原件重算（13 张 `fin-*` 收据，三路与 e2e 的日志逐个文件读，`ci-fin/`、`ci-main/` 的 `jobs.json` 与作业日志，归档的清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-fin`、`t1-ci-summary-main`），合并的事实 `t1-merge-facts`，P2c spec 的 A1–A15 引的 157 个收据标签与台账文件 `t1-pc-labels-2` 核过都在；与 spec §2.1 第 4 项、`PR` 的“起草的核对”和原件没有不符。
- **T10（Step 1–3）**：4 个文件（plan 的名单 3 个：差异清单、`D:520`、本记录；另 spec，与设计的链一节同在设计里，照主控在 T2、T8、T9 之后的裁定：R3、R5 的数由 T9 重算、T10 改实，R17 的锁等待在 T10 改实）：
  - `docs/v0/plane-diff.md`（744 → 745 行）：二·按表加 `webhook_deliveries`（M8/P2d）一行（`:254`）；四·行为的“Webhook 的投递与负载（M8/P2c）”一行（`:339`，原 `:338`）里停用与调度的半句改为按经过的时间停用、`backlog`、每个 Webhook 一条串行的链、两层在途上限、ping 排在最前且每个 Webhook 至多一个待投，末尾的出处加 P2d spec。Plane 一侧照 `plane/apps/api/plane/bgtasks/webhook_task.py` 的原文核过行号（`:235-241` 的 Celery 重试、`:433-451` 每个 Webhook 一个任务）。
  - 设计（行内改，769 行不变）：`:124`（订阅者把 Webhook 记进写事务的集合、提交之前一次开链）；`:127`（webhook 队列 200 毫秒的轮询、T9 量到的周期与吞吐，开链在写的提交之前一次，上界的“约 2.3 秒”与默认值下三档至多约 1.1、3.8、9.8 秒）；`:132`（写与写的等待改实，提一句 T8 的环）；`:520`（本段的进度）。
  - spec（行内改，273 行不变）：§2.8 的订阅者（`:126`：`ChainsAtCommit` 与提交前的钩子）与锁的扫查的结果（`:139`）；R3（`:201`：T9 量到的周期、吞吐与队列忙时的数，T2 量到的不符与主控的 200 毫秒的轮询）；R5（`:203`：头一次慢的那一阵的模型数注明 1 秒的轮询之下、各少至多约 0.9 秒；上界的轮询项 ≤ 0.22 秒、健康的链约 2.3 秒、三档约 1.1、3.8、9.8 秒，T9 量到的 26–96 毫秒）；R17（`:215`：提交之前一次开链、T8 找到的环、撤回的 `PublishAll` 与撤回的理由、探针两个方向，写与写的等待改实，插行的 `KEY SHARE` 栅栏不变）；§5 给 P7b（`:236`：吞吐与写与写的等待）；§7 主控已定的慢链上限（`:258`）与告知的“忙而健康的链”（`:268`）。
  - 本记录：状态行、`:8`、§1–§8（§5 的分支 CI 1、检查点 1、分支 CI 2 与 §6 的分支 CI 一列待回填）。
  - 数都取自收据与日志：写入基准由 `L/t10-bench-compare.py` 从四次的 `summary.json` 与样本重算；池的等待由 `L/t10-pool-wait-compare.py` 从五次的 `pool-wait-summary.json`（加 P2c 归档的一次）重算；自动停用由 `L/t10-disable-summary.py` 从三份 `timeline.json`（加 P2c 归档的三份）读；检查点 0 与本机三路的 bootstrap 秒数以 `/usr/bin/grep -H` 逐个文件读；T9 的数取台账 PR:378–383、`L/t9-buckets.md` 与 `t9-margin`、`t9-margin-floor` 的日志，另一个工作区的 26–96 毫秒从 `t9-boot`、`t9-repeat`、`-2` 的日志重数（12 次运行、36 行）。
  - 偏离：① 自动停用的探针取 test 配置的 `disable_after` 1 分钟，不是 spec §2.10 写的 30 秒（派单要取 test 配置或 T9 的配置），另把 `webhook.relink_interval` 设 1 秒（同 T9 的停用测试），池的等待的探针同设 1 秒；② 池的等待对 P2c 归档的表过线之后，照写入基准的判法另建一个临时 worktree、同一时段交替两对（多 8 张收据与 `t10-pool-wait-compare`），判为机器的时段、没有停，交主控（§7 第 9 条）；③ plan 的 T10 文件单是 3 个，另改 spec 与设计的链一节（照主控在 T2、T8、T9 之后的裁定，见上）；④ 台账 PR:330 只记了 `one_past_the_cap` 一格，`mid-test-shard1.log` 是两格，本记录照日志。
  - 检查：`t10-doc-links`、`t10-keywords`、`t10-diff-check`（见台账）。
- **分支 CI 1 之后：名单外的两处旧测试**：
  - `BS/asset_lifecycle_test.go`（`eef5f05e`，+8 行，183 → 191）：`assetLifetimeFollowsApp` 在 `stop()` 之前有界地等 `msg="jobs started"`；M5 起的竞态，分支 CI 1 红在它（§5）。不在 spec §2.11 的表里，照负责人 M8 的范围（让 CI 红的间歇）改，断言不动；主控的 Ruling（PR:403）；`runBuiltAppWithStop` 的另六个调用者不断言 “jobs stopped”，不动（PR:415）。
  - `TestRecentVisitWritesInterleave`（M7 钉住的跨模块取锁次序）：没有改它。T8 的 `514c52be`（删子树改为一次 `PublishAll`）让它红在第 1 路的 `one_past_the_cap`、`two_past_the_cap` 两格，`ddefa329` 撤回之后回绿（`t8-revert-visits`、`t8-shard1`），检查点 1 的第 1 路与分支 CI 1、2 的第 1 路都绿（§3 的 T8、§5 的本机三路）。
- **修复轮**（整审之后，§9 第 2 条）：代码与测试——`WH/adapter/postgres/chains.go`、`WH/app/chain_ports.go`、`drain.go`、`drain_attempt.go` 与六个测试文件（`b7493907`），`PF/postgres/tx_hooks_test.go`（`e071962b`）；文档——设计 `:559`（次要 3）与 `:520`（本段的进度），行内改、769 行不变；本记录的状态行、`:8`、§1、§3、§4.3、§4.8、§5–§9（本记录所在的提交）。
  - 偏离：① 设计 `:520` 的进度不在派单里，照 P2c 修复轮的先例一并改实（它原写“分支 CI 1、检查点 1 与分支 CI 2 待回填”）；② 次要 1 的 RED 先在一步保持行为的改动（签名改成函数、仍在锁之前读钟）上跑，两格红在点名的断言上，再改为锁之后读——比编译失败的 RED 多证一层；③ 总开关关着时的 `drop` 同样改传钟，没有格也没有变异（关着时没有写者插行，整审说无害）；④ 钩子 panic 的一格自建一条连接的池、只在连接还回时 Close，不用 `newNotes`——变异之下留着的事务占着那条连接，`Close` 会永远等，变异就成了挂住而不是红；⑤ 分支 CI 1 的 `summary.txt` 由修复轮从在的日志重生成（§5 的出处）。
  - 检查：`fx-doc-links`、`fx-keywords`、`fx-diff-check`（见台账）。

## 9. 审查与集成

整分支审查与修复轮（第 1–2 条）由修复轮写；限定复审、终检与最终分支 CI（第 3–4 条）由主控回填；合并、main CI 与归档（第 5–7 条）由下一段的 T1 回填。

1. **整分支审查**（没有参与 P2d 的 `fable`，只读，2026-12-08；范围 `40e67537..eef5f05e`，21 个提交、128 个文件 +9887 −2974（`--minimal`））：**可合并**，严重 0、重要 0、次要 3、观察 2。原文在台账的 `review-whole-branch.md`，次要 1 的探针源在 `L/probes/review-wb/`。
   - 次要 1：收尾的栅栏用拿锁之前读的时刻判“到期”（`WH/app/drain_attempt.go:63-72`、`WH/adapter/postgres/chains.go:240-247`）——等锁期间提交的写者的行看得见却算不到期，链照样收尾，那一行等下一次写或补链（默认至多 10 秒，`testConfig` 一小时）；不丢不重、不变式仍成立，但与 spec R2 的“看得见它的行而不收尾”不符 → 修复轮修：锁之后读运行时钟（第 2 条）。
   - 次要 2：提交前钩子的“panic 即回滚”没有格，把 `returned = true` 挪到 `hooks.run` 之前的变异杀不死 → 修复轮加格与这条变异。
   - 次要 3：设计 `:559` 的默认数还写“连续 10 次停用（test 3）” → 修复轮改为按时间。
   - 观察 1：T7 的严格解码，整审判 v0 不放宽，缺一句给之后的交接 → §7 第 8 条。
   - 观察 2：再取的 600 毫秒线同意，CI 一侧只有一次样本 → 修复轮记分支 CI 1、2 的间隔（§5），都不过 500 毫秒，线不动。
   - 核过而没有问题的（原文 §3）：链的三条不变式（至多一个有效令牌、链不断、不留行）对着代码、PostgreSQL 的行锁语义与 River v0.47.0 的源逐条推过；T8 的环由提交前的钩子消掉，撤回 `PublishAll` 干净；可见性与安全的各条在新的排干里原样保留，接线一级的五条在新代码上重证；全部变异日志过了脚本，每条真的变异红在所守的性质上；名单外的两处旧测试（§8）站得住；简报点名的各 Ruling（严格解码、池的等待、200 毫秒的轮询、`PollIntervals`、拆文件、`ChainsAtCommit`、T9 的变异、600 毫秒的线）都同意，`TestWebhookRetriesAFailureThenCountsAndTurnsItOff` 不必拆。
   - 主控（PR:426）：修复轮做次要 1–3、观察 1 的交接、观察 2 记数与 §5、§6、§8、§9 的回填，之后限定复审。门禁：检查点 1 已在同一 HEAD `eef5f05e` 全合（§5），即审查的门禁。
2. **修复轮**（实现者，起点 `eef5f05e`；代码两个提交，加文档提交（本记录所在的提交）；没有推送）：
   - 次要 1（`b7493907`）：端口 `Chains.EndIfIdle` 的 `now` 改为运行时钟本身（`func() time.Time`），postgres 适配器在 `LockChain` 之后才读它、以它跑选头的两条探查；排干的 recheck 与 `drop` 都传 `RuntimeNow`，`Head` 仍用事务①读的那一刻。取运行时钟、不取库的 `now()`：R13 把 `next_attempt_at`、`wake_at` 与租约放在运行时钟上，库的钟本机在 Docker 的虚拟机里会漂（re-107 m13）；单进程下窗口完全闭合（锁之前插了行的写都已提交，它的 `Due` 早于它的提交、早于锁后读的钟；锁之后的写等收尾提交，它的提交前钩子见没有链即开）。整审的探针先在 `eef5f05e` 上确定地复现（`fx-probe-stale-now`）。两个新格——存储一级 `TestChainFenceJudgesTheRowsDueByAMomentReadOnceItsLockIsHeld`（两条连接：写者以提交前钩子不开链，收尾的一侧先 `Head` 再 `EndIfIdle`，以 `pg_stat_activity` 与 `pg_blocking_pids` 判到等待；测试的钟在写者提交之前读 `fenceAt`、之后读写者的时刻）与用例一级 `TestARowDueAtItsWritersMomentAtTheFenceKeepsTheChain`——先在保持行为的一步上 RED（`fx-red`），改后 GREEN（`fx-green`，webhook 模块顶层 186 个），栅栏各格 `-count=20`（`fx-fence-20`，11 个测试 220 次、锁等待 220 次）；已有的测试只随签名改，断言不动。spec R2 那一句改完即真，不动。
   - 次要 2（`e071962b`）：`TestACommitHooksPanicRollsTheTransactionBack`——钩子 panic 原样传到调用者，fn 与钩子写的行都不在，那一条连接还回池里（`fx-pf-postgres`）。
   - 次要 3：设计 `:559`。观察 1：§7 第 8 条的交接。观察 2：§5 的两次间隔，600 毫秒不动。回填：§5 的分支 CI 1、检查点 1、分支 CI 2，§6 的 CI 一列与以分支 CI 2 再算的余量，§8 的两条。
   - 变异 3 个都红、`restored=yes`（`L/fx-mutations.py`）：`fx-mut-end-early-now`（适配器改回锁之前读钟）→ 存储一格；`fx-mut-end-early-now-app`（recheck 传早先那一刻）→ 用例一格；`fx-mut-hook-panic-returned`（`returned = true` 挪到 `hooks.run` 之前）→ panic 一格（`TestWithinTxRollsBackOnPanic` 照过）。
   - 检查（台账，标签都以 `fx-` 起头）：`fx-red` exit 1 是 RED；三个 `fx-mut-*` exit 1、`restored=yes`；其余都 exit 0：`fx-probe-stale-now`（探针照整审写的断言过，即复现）、`fx-green`、`fx-pf-postgres`、`fx-fence-20`、`fx-lint-go`、`fx-scan`（bootstrap 的 `Webhook` 58 个顶层）、`fx-ci1-summary`、`fx-ci-numbers`、`fx-margin-ci2`、`fx-matrix-wall`、`fx-doc-links`、`fx-keywords`、`fx-diff-check`，以及各之前的 `fx-wait-*`。
3. **限定复审**：待回填（主控）。
4. **终检与最终分支 CI**：待回填（主控）。
5. **合并**：待回填（下一段的 T1）。
6. **main CI**：待回填（下一段的 T1）。
7. **归档**：待回填（下一段的 T1）。
