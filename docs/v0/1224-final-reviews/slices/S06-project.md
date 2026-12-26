# S06 项目

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `server/internal/modules/project/`。

- **源码全读**：122 个文件、8771 行。模块根 8 个（`module.go`、5 个 `module_*.go`、`images.go`、`image_references.go`）、`app/` 48 个、`domain/` 15 个、`adapter/http/` 9 个、`adapter/postgres/` 的 23 个 `.go` 与 19 个 `.sql`。生成代码（`gen/`）不在清单里，只在核对类型时翻过。
- **测试**：115 个文件、16907 行，清单与命名全看；读了约 5600 行（三分之一）。
  - `app/`：`fakes_test.go`、`fakes_write_test.go`、`fakes_images_test.go`、`fakes_create_test.go`、`update_project_test.go`、`clock_test.go`、`project_image_reads_test.go`、`delete_state_test.go`、`join_project_test.go`、`add_members_test.go`、`write_events_test.go`、`lock_test.go` 全读；`fakes_state_test.go`、`fakes_member_test.go`、`create_project_test.go`、`list_projects_test.go`、`cascade_test.go` 读了前一半。
  - `adapter/http/`：`handler_test.go`、`state_writes_test.go`、`members_test.go` 全读；`projects_test.go`、`labels_test.go` 各读一段。
  - `adapter/postgres/`：`store_test.go`、`rows_test.go`、`lock_issue_projects_test.go`、`list_test.go` 全读；`failures_test.go`、`end_test.go`、`states_test.go`、`cascade_test.go`、`purge_test.go`、`preferences_test.go` 读了前 110–200 行。
  - `domain/`：`project_test.go`、`patch_test.go`、`changes_fields_test.go` 全读，`membership_test.go` 读了前 110 行。
  - 其余测试文件只看了文件名与测试函数名。后一半读的文件，过长的行按 130 到 200 列截断显示，行尾没有看全。
- **走出切片看的**：`bootstrap/app_modules.go`、`gate.go`、`project_images.go`、`ports.go`、`asset_ports.go`（接线与闸门），`platform/gate/gate.go`，`platform/postgres/protected_purge.go`，`access/domain/rules.go`，`issue/app/create_core.go`、`auto_archive.go`、`activities.go`，`migrations/sql/00010`–`00014`、`00032`、`00037`，`configs/config.yaml`。
- **跑过的**：一个探针，核 S06-01 的机制，不落进源码树。文件在 `.superpowers/sdd/final-reviews-1224/tmp/S06/`（`probe_list_gate_test.go` 与 `overlay.json`），命令：
  `cd server && go test -short -p 2 -count=1 -v -run TestProbeS06 -overlay <overlay.json 的绝对路径> ./internal/modules/project/app`，通过，输出见 S06-01。没有跑要 Docker 的测试。
- **静态扫描**：`findings.tsv` 里本片 206 条，189 条在测试文件里（`bodyclose` 68 条，其余以 `gocognit`、`contextcheck`、`prealloc`、`containedctx` 为主），逐类看过，是噪声。非测试的 17 条里，`gosec` G115 八条的值都先校验过范围，`gocognit` 四条是四个写用例的 `Execute`（23 到 33，顺序的取锁、判定、写，不值得拆），`exhaustive`（`domain/visibility.go:19`）的缺省分支就是访客的答案；有内容的只有 `module.go:135` 的 `interfacebloat`（见 S06-02）。`clones.txt` 里本片 11 段，逐段判断见 S06-04 与第 5 节。

## 2. 结论

这一片的规则部分（成员与角色、唯一管理员、状态与标签的不变式、加锁次序）质量很高：实现与 M3 设计 3.5–3.7、3.16–3.19 的表逐行对得上，守卫的写与部分唯一索引兜底齐全，没有找到会丢数据、越权或破坏不变式的缺陷。最要紧的一件事在 M5 接入封面图之后的读路径：项目列表与项目详情为了在锁下签发封面地址，每次请求都取账户、工作区、全部候选项目的行锁，并进入每个候选项目的工作项写闸门（默认每项目 2 个位置），于是一个项目的闸门占满或行锁被长时间持有时，整个工作区的项目列表会 503，等待还会传到别的项目的写上；这是有裁定的设计，但裁定时没有算这一笔。其次是结构上的两件：对外端口按消费方逐条生长（`IssueProjects` 19 个方法，同一行的锁语句 12 条），以及 app 层测试把整条调用序列逐字钉死，M5 之后已经在靠下标和用例名特判修补。在这上面继续迭代是放心的，但再加"带签名地址的读"或再加一个消费方之前，应先处理 S06-01 与 S06-02。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S06-01 | 重要 | 性能 | 中 | 项目列表与详情的读在事务里取账户、工作区、全部候选项目的行锁，并占用每个候选项目的工作项写闸门；一个项目堵住，全工作区的项目列表 503，等待还传到别的项目的写 |
| S06-02 | 一般 | SOLID | 高 | 对外端口按消费方逐条长出：`IssueProjects` 19 个方法；同一行 `projects` 的锁写了 12 条、按 id 的事实读取写了 6 条近似的 SQL |
| S06-03 | 一般 | 测试 | 高 | app 层用例测试以整条调用日志逐字相等为断言，M5 之后靠下标、切片偏移和按用例名特判修补，表里写的已不是实际走的路 |
| S06-04 | 轻微 | 架构 | 高 | 与 workspace、navigation、identity 逐字相同的三处该抽（图片引用摘除、图标转换、资产宿主协议的类型），其余相似只是平行结构 |
| S06-05 | 轻微 | 性能 | 中 | `LowestSortOrder` 没有可用的索引，建项目与添加成员时在项目锁下逐人扫一遍工作区的个人设置 |
| S06-06 | 轻微 | 清理 | 高 | 清理项合并：事件名字面量、挂错位置或过时的注释、误导的错误文字、不一致的错误包装与构造写法 |
| S06-07 | 轻微 | 测试 | 高 | 测试夹具的样板与缺口：`newServer` 的 26 段判空、手工维护的失败清单、封面的正路只在组合测试里 |

### S06-01 项目列表与详情的读取占用全部候选项目的写闸门并取行锁

- **位置**：
  - `server/internal/modules/project/app/list_projects.go:31-70`、`get_project.go:31-71`、`image_read_locks.go:32-46`
  - `server/internal/modules/project/adapter/postgres/image_reads.go:10-12`、`queries/issue_ports.sql:80-86`（`FOR SHARE`）
  - 接线：`server/internal/bootstrap/app_modules.go:136`（`ImageGate: projectImageGate{gate: w.projectWrites}`，与 issue（`:67`）、planning（`:81`）的 `WriteGate`、资产写的 `Gate`（`:204`）是同一个实例）、`bootstrap/gate.go:42-48`、`bootstrap/app.go:226`（project 用的事务没有 `lock_timeout`）
  - 配置与文档：`server/configs/config.yaml:156-163`、`docs/v0/v0-design.md:253`
- **现状与证据**：
  - `GET /workspaces/{slug}/projects` 一次请求做的事：无锁预读（工作区、判定、列表）→ 按 id 升序进入**每一个**候选项目的闸门（`list_projects.go:39-44`）→ 开事务：调用者的账户行 `FOR NO KEY UPDATE`（`CallerLock`）→ 工作区行 `FOR SHARE` → 全部候选项目行 `FOR SHARE` → 再读一遍工作区、再判定一遍、再列一遍（`:51-58`）→ 锁资产行并签发。`GET /projects/{id}` 同形（一个项目）。也就是每个读请求都把查询跑两遍，并写 N+2 行的锁标记。
  - 这个闸门就是工作项写的闸门：默认每项目 2 个位置、排队 64 个、最多等 2 秒（`config.yaml:158-161`），超出答 503 `server_busy`（`gate.go:44-46`）。`config.yaml:156` 与总体设计 `:253` 都只说它管"工作项的写"。
  - 前端在工作区布局载入时就取项目列表（`web/apps/web/core/layouts/auth-layout/use-workspace-fetch.ts:48`），它是进入应用的第一批请求。
  - 探针（真实的 `app.ListProjects` 与 `platform/gate`，`PerKey 2`、`MaxWait 600ms`）：项目 P 的闸门被两个写占满时，两个候选为 [A, P] 的列表读排在 P 的闸门上，各自占着 A 的一个位置；此时 A 上一个无关的写在 A 的闸门上等了 450 ms，两个列表读都以闸门超时结束。输出：`write on A: err=<nil>, waited 450ms at A's gate behind the two list reads queued at P`、`list read 1: gate: waited too long (ErrTimeout=true)`、`list read 2: gate: waited too long (ErrTimeout=true)`。探针证明的是机制（替身的库、真实的用例与闸门），不是生产里出现的频率。
- **触发条件与后果**：
  1. **一个项目堵住，全工作区的项目列表失败。** 项目 P 的行锁被长时间持有、P 上又有两个以上的写在等时，P 的闸门持续占满。之后每一个看得到 P 的人的项目列表请求都排在 P 的闸门上，2 秒后 503。长时间持有 P 的行锁的路径是有的：自动归档在一个事务里锁住项目行、归档这个项目全部到期的工作项、逐条插动态并发事件（`issue/app/auto_archive.go:59-104`，没有分批）；第一次给一个积压几千条已完成工作项的项目打开 `archive_in` 就是这种情形。
  2. **等待传到别的项目。** 排在 P 上的列表读占着 id 比 P 小的每个项目的一个闸门位置；两个这样的读就占满它们，那些项目上的工作项写也开始排队、2 秒后 503。总体设计 `:253` 给闸门定的目的是一个热的项目上的写至多占 K 个连接、不拖累别的项目（它引的 M4/P1b 交错 20：同样的突发之下别的项目的读不到 50 毫秒）；列表读进入全部闸门之后，一个项目的堵塞会经列表读传给别的项目。
  3. **即使闸门没满**，列表读在 `FOR SHARE` 上等 P 的行锁时没有 `lock_timeout`，一直等到请求期限（15 秒），期间占着调用者的账户行锁（他别的带图片的请求跟着等）、工作区的 `FOR SHARE` 和一个连接。
  4. **容量上限。** 只要有一个大家都看得到的项目（比如一个公开项目），同一工作区的项目列表在一个进程里至多 2 个同时在库里；同时到达超过 66 个时第 67 个起立即 503（闸门的排队上限按项目算，`platform/gate/gate.go:104-111`）。重启后大量打开的页面同时重取时会碰到。运维把 `per_project` 调成 1（校验允许）时，项目列表也变成串行。
  - 频率我没有实测：平时每次读只有几毫秒，上面第 1、2 条要有长时间持锁的写才出现。机制是读代码加探针确认的，出现的频率是推断，所以把握记"中"。
- **建议**：
  - **小（在现有裁定之内）**：只有带上传封面的项目才需要签发。`imageProjectIDs` 只收 `CoverImageAssetID != nil` 的候选；一个都没有时不进闸门、不开事务，直接答预读的列表。只用内置封面或没有封面的工作区（默认情形）就完全不付这个代价。同时给这条读事务设 `lock_timeout`，并改 `config.yaml:156` 与总体设计 `:253` 的说明。工作量 小到中。
  - **中（要负责人定）**：重新看"签发的读必须持行锁"这条裁定。签出的地址是不记名的，有效期到下一个整点、最长 65 分钟（`asset/domain/storage.go:21`、`asset/app/read.go:88-90`），撤权之后照样能用到过期；行锁只把"判定与签发之间"的几毫秒窗口收为零。改用已有的只读快照事务（`bootstrap/app_ports.go:97` 的 `readTx`）签发，读路径就回到 M3 的样子。
  - **退一步**：至少给图片的读单独一个闸门，不与工作项的写共用。
- **裁定核对**：这是有裁定的设计。`docs/v0/M5-files/specs/P4-image-access.md` §4（`:87` "project Get/List：原可见性预检收齐候选 → 无连接进入相同项目gate → Tx内CallerLock → W(S) → P(S)全部UUID升序"，`:94` "所有签发读取都使用短写事务……不能把readonly snapshot当成可线性签发的替代"）与 `M5-files/reviews/P4-profile-images-review.md` §16（T9）。总体设计 `:253` 也写了"等后一个闸门时只占着前面闸门的位置"，但那一句说的是 M4/P3 的跨项目的写（约定七），一次涉及两三个项目、不常发生；P4 把同一个做法用到了最频繁的读上，涉及的是调用者看得到的全部项目。裁定时验过的是 1000 个引用的单次请求（review §19，T12）与锁的交错（§17，T10），没有看到"列表读占全部写闸门"对闸门隔离目的的影响，也没有与长持锁的写放在一起算。我报它的新理由就是上面第 1、2 条与探针。在 `docs/v0` 里没有找到把这一点记为已知遗留的文字（搜过 `ImageGate`，以及"列表"与"闸门"同现的行）。

### S06-02 对外端口按消费方逐条生长

- **位置**：
  - `server/internal/modules/project/module.go:135-191`（`IssueProjects`，19 个方法）、`:205-215`（`PlanningProjects` 把 `ActiveRoles`、`IssueStates` 又声明一遍）、`:254-269`（`Provided`，14 个端口）
  - 锁 `projects` 行的 12 条语句：`queries/projects.sql:56-63`、`:107-114`，`queries/cascade.sql:38-49`、`:59-71`、`:94-105`，`queries/issue_ports.sql:1-22`、`:80-86`，`queries/planning_ports.sql:8-26`，`queries/navigation_ports.sql:8-16`，`queries/images.sql:1-4`
  - 按 id 读一行事实的 6 条：`projects.sql:65-70`、`access.sql:1-8`、`planning_ports.sql:1-6`、`navigation_ports.sql:1-6`、`assets.sql:1-2`、`notification_names.sql:9-14`
  - 使用方：`server/internal/bootstrap/asset_ports.go:27-30`、`bootstrap/ports_test.go:234` 起的 `fakeIssueProjects`
- **现状与证据**：
  - `IssueProjects` 的注释自己列了五种角色（闸、取号、状态与标签目录、成员、目录与保留）。asset 的 `assetProjectLocks` 只用 `LockIssueProjects` 一个方法，却依赖整个 19 个方法的接口。
  - 它在 bootstrap 的替身 `fakeIssueProjects` 的方法散在五个测试文件里（`ports_test.go`、`issue_ports_test.go`、`issue_list_directories_test.go`、`issue_intake_projects_test.go` 等），接口每加一个方法都要回去补。
  - 按 id 锁一个项目的语句有 6 条（`LockProject`、`ShareProject`、`LockIssueProject`、`LockPlanningProject`、`SharePlanningProject`、`ShareNavigationProject`），只差锁的强度与取回的列；每条的注释里各抄了一遍"等锁之后重新求值 `deleted_at IS NULL`"。
  - 查询按第一个消费方起名，被别的消费方借用：项目自己的图片读走 `ShareIssueProjects`（`adapter/postgres/image_reads.go:10-12`），失败时日志写的是"share N projects for drafts"（`issue_ports.go:191`）。
  - `Store` 的九十多个方法里三分之一以上是给别的模块的投影（`issue_ports.go` 16 个，planning、navigation、notification、access 各 3 个，另有资产、归档策略、历史成员几处）。
- **代价**：下一个模块（或已有模块的下一个功能开关）要在项目锁下读一个字段时，要加无锁、`FOR NO KEY UPDATE`、`FOR SHARE` 两到三条 SQL，加 store 方法、app 的值类型、`module.go` 的接口与别名、bootstrap 的转换，约 6 处、100 行，并且又多一份锁语义的注释要保持一致。`IssueProjects` 再加方法时，asset 的适配器与散在五个文件里的替身跟着动。
- **建议**：
  1. 把 `IssueProjects` 按角色拆成四五个小接口（闸与锁、取号、目录、成员与可见性、保留用的目录），`Store` 不动，`Provided` 多几个字段；asset 只拿"按 id 锁多个项目"那一个。纯接口重组。工作量 小。
  2. 按 id 的锁与事实读取收成一组按能力命名的查询（读、`N` 锁、`S` 锁，各有单个与多个），一次取回各消费方要的列（工作区、是否归档、时区、五个开关、标识、默认负责人、归档月数），由 bootstrap 的转换各取所需。12 条锁语句可以收到 6 条左右。工作量 中。
- **裁定核对**：M3 设计 6.5、M4 设计 6.5、M6 P1 spec 2.1、M7 P3b spec 2.1 各自定了自己那一个端口，都没有错；没有哪份文档看过合起来的样子。扫描的 `interfacebloat`（`module.go:135`）指的是同一件事。跨模块的总体评价归 S16。

### S06-03 app 层用例测试把整条调用日志逐字钉死

- **位置**：
  - `server/internal/modules/project/app/update_project_test.go:150-160`（按用例名 `switch` 改写期望）、`:176-189`（`calls int` 的 1、8、9、2、11、14、12、16）
  - `app/clock_test.go:19`（`calls[2]`、`[3]`、`[4]`、`[8]`、`[9:]`）
  - `app/join_project_test.go:118-122`（`[:8]`）、`:189`（`[:tt.calls+2]`），`app/archive_project_test.go:160`（同样的 `+2`），`app/add_members_test.go:102-103`（`[:6]`）
  - `app/fakes_member_test.go:162-192`（`outcome.check`：`want` 为 `nil` 表示"期望一个内部错误"）
  - `app/create_project_test.go:102`（注释仍写"时刻在事务之前读一次"）
  - `app/project_image_reads_test.go:129-131`、`:193-195`（一个 `if` 里并四五个条件，失败只打印一句"candidate/order boundary"）
  - 替身：`app/fakes_*_test.go` 十个文件共 1558 行
- **现状与证据**：
  - 每个写用例三到四个测试：正路断言 `f.log.calls` 与期望的字符串序列完全相等；`Refuses` 表每行给错误与调用前缀；`ReturnsEachFailure` 每行给"跑了前几个调用"的数字。16 个测试文件用这种数字。
  - M5 给 update、archive、join、create 加了 `CallerLock`、闸门和无锁预检之后，没有重写这些表，而是加了 `imageWriteCalls`、`withImageCaller` 两个包装、`+2` 的偏移和按用例名的 `switch`。结果是表里写的与实际不符：`TestUpdateProjectRefuses` 的"not seen""a project member"两行在表里写的是取完锁再判定，实际期望被 `switch` 改成两个事务之外的调用。
  - `TestUpdateProjectReturnsEachFailure` 的"the decision"一行现在失败的是事务之外的预检（数字是 2），锁下那一次判定的失败在这个包里没有用例。
  - `write_events_test.go` 用的是另一种写法（按前缀找到发布的那一个调用，断言它前后各是什么），同样的保证，脆得多的部分没有。
- **代价**：下一次给某个写用例加一次端口调用（比如给状态或成员的写加事件），要改这个用例的序列函数、`Refuses` 表每行的前缀、`ReturnsEachFailure` 的每个数字，还有 `clock_test.go` 的期望；M5 的经历说明实际发生的是加包装与偏移，表逐渐不可信。`want: nil` 表示"要一个 500"，读的人很容易看成"不出错"。
- **建议**：加锁次序是规格，值得测，但只测相对次序：每个用例一个测试断言"工作区 S 在项目 N 之前、判定在两把锁之后、时钟在判定之后、写在时钟之后"，按名字找下标比较，不比整条日志。失败注入已经按端口名（`errs[method]`），断言改成"错误原样返回、失败的调用之后没有写"，去掉数字。`outcome` 加一个显式的"期望内部错误"字段。不必一次改完，碰到哪个用例改哪个。工作量 中（全部 16 个文件是 大）。
- **裁定核对**：M3 设计 9.1 列了后端单元测试要覆盖的规则，3.6 定了取锁次序；没有哪一处要求整条调用日志相等。M5 P4 review §14–§16 记了 M3 的几个并发夹具因为账户首锁与无锁预检而改写（§16 一处就是三个），说明这类按序列写死的测试在协议变动时的代价是已经付过的。跨模块的共同写法归 S33。

### S06-04 与别的模块逐字相同的三处

- **位置**：
  - `server/internal/modules/project/adapter/postgres/image_references.go:4-24`，与 `workspace/adapter/postgres/image_references.go:4-24`、`identity/adapter/postgres/image_references.go:4-24` 相同
  - `server/internal/modules/project/adapter/http/projects.go:196-225`（`logoIn`、`logoOut`），与 `navigation/adapter/http/convert.go:90-118` 相同
  - `server/internal/modules/project/app/asset_access.go:12-27`、`module_assets.go:10-33`，与 `workspace/app/asset_access.go`、`workspace/module_assets.go:10-33` 同形
- **现状与证据**：
  - `DetachAssetReferences` 三份：必须在事务里、至多 1000 个、先锁拥有者再摘除，只有两条查询的名字不同。
  - `logoIn`、`logoOut` 两份：`apigen.LogoProps` 与 `shared.LogoProps` 互转，两边的类型都是公共的。
  - 资产宿主协议（`AssetIntent` 与三个常量、`AssetRequest`、`AssetHost`、`ErrAssetScopeChanged`、`Inspect`/`Check`）在 project、workspace、issue 各声明一遍，bootstrap 逐值转换。
- **代价**：给 `LogoProps` 加一个字段时要改两个转换，漏一个编译不报错，项目图标与收藏夹图标就不一致。批量上限或"必须在事务里"的规则要改三处。给资产意图加一种时要改四个模块的枚举与范围检查（`q.Intent > AssetRemove`），漏改的宿主会把新意图当成非法请求答 500。
- **建议**：`logoIn`、`logoOut` 放到 `platform/httpserver/apigen` 旁边一处；`DetachAssetReferences` 的守卫收成 `platform/postgres` 的一个函数，各模块传入自己的两条查询；资产宿主协议的值类型放进 `shared`（webhook 的 `shared.Rendering` 已是这个做法）。各 小。
- **其余是平行结构，不必抽**：`module_assets.go` 的别名、`lock.go` 里的 `decide`、`ImageReadLocks` 与 workspace 的读锁、`withProjectImages` 与 `withWorkspaceImages`，形状相像，但各自的锁、判定的层级与返回的 404 都不同，抽出来会多一层参数而省不了规则。
- **裁定核对**：M5 P4 spec §1 定了"owner 各自在自己的 app 定义自己使用的值和接口，bootstrap 逐值转换；owner 不能 import 资产模块"，没有禁止放进 `shared`。跨模块的归 S16。

### S06-05 `LowestSortOrder` 没有可用的索引

- **位置**：`server/internal/modules/project/adapter/postgres/queries/preferences.sql:8-15`；调用在 `app/add_members.go:75-79`、`app/create_project.go:151`；索引见 `server/migrations/sql/00012_project_project_user_properties.sql:31-35`
- **现状与证据**：查询是 `WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL ORDER BY sort_order LIMIT 1`。`project_user_properties` 上只有 `(project_id, user_id)` 的部分唯一索引、`workspace_id`、`project_id` 与清理用的 `deleted_at`，没有以 `user_id` 打头的，所以它按 `workspace_id` 扫这个工作区全部成员在全部项目的个人设置行。添加成员时每个目标调用一次，一次请求至多 100 次，都在项目的 `FOR NO KEY UPDATE` 之下。
- **触发条件与后果**：行数是成员数乘项目数。500 人、200 个项目约十万行，一次添加 100 人就是一千万行的扫描，持着项目行锁与工作区的 `FOR SHARE`；这段时间同一项目的写都在等，按 S06-01 项目列表也跟着等。小实例上看不出来。数字是估算，没有实测。
- **建议**：加部分索引 `(user_id, workspace_id) WHERE deleted_at IS NULL`；或在 `AddProjectMembers` 里用一条语句取回全部目标的最小值。工作量 小。
- **裁定核对**：M3 设计 3.18、4.8 定了取值规则（照 Plane 的 `ProjectMember.save`）与索引清单，没有提这条查询的代价。

### S06-06 清理项

- **位置与现状**：
  1. `app/delete_project.go:43-46`、`module_events.go:9`：`"project.deleted"` 是字面量，事件是手工拼的；另外四种事件用 `domain` 的常量与 `projectEvent`（`app/write_event.go:15-18`）。这个字符串在另外五个模块里也是字面量。
  2. 注释挂在 `Deps` 上而不在用例类型上：`app/archive_project.go:11-14`、`update_project.go:11-14`、`join_project.go:11-13`。
  3. `app/lock.go:26-28` 写"写用例自己不持 Authorizer，只在这些锁下判定"，而 `app/update_project.go:52` 伸进 `Locks` 的私有字段（`u.d.Locks.projects`、`u.d.Locks.auth`）做无锁预检。注释已不成立，封装也被绕过。
  4. `adapter/postgres/issue_ports.go:191`：图片读失败时的错误文字是"for drafts"（同 S06-02）。
  5. 错误没有包上下文：`adapter/postgres/issue_ports.go:140`、`:154`、`:168`、`:217`，`historical_issue_projects.go:17`；同文件别的方法都包了。
  6. `adapter/postgres/queries/images.sql:6-9`：`WHERE` 已经限定，`CASE` 多余。
  7. 构造写法两种并存：9 个构造函数收 `Deps` 结构体（8 个用例与 webhook 渲染），其余用位置参数且次序不一（`module.go:341-360`）。
  8. 同一个进程里建了三个 `Store`（`module.go:75`、`:273`、`:327`），无状态所以无害。
  9. 对外的接口有 9 个声明在 `module.go` 里，另 6 个在四个 `module_*.go` 里，放法不一。
  10. `app/asset_access.go` 导出的类型与函数没有一行注释，与同包其余文件的写法差别很大。
- **代价**：都不影响行为；第 1 条改事件名时要改六个模块，第 3、4 条会误导读代码和看日志的人。
- **建议**：加 `domain.EventDeleted` 并让删除走 `projectEvent`；`Locks` 加一个 `precheck` 方法，或把 `ProjectFinder` 与 `Authorizer` 显式给 `UpdateProjectDeps`；其余顺手改。合计 小。
- **裁定核对**：没有相关裁定。第 1 条跨模块的部分归 S16。

### S06-07 测试夹具的样板与缺口

- **位置与现状**：
  1. `adapter/http/handler_test.go:201-278`：`newServer` 里 26 段 `if f.x == nil { f.x = &fake{} }`。加一个操作要加结构体字段、判空一段、`Register` 一项。`fakeAuth`、`caller`、`do`、`request`（`:34-65`、`:286-313`）与 `workspace/adapter/http/handler_test.go:34`、`:281` 起的两段相同。
  2. `adapter/postgres/failures_test.go:54` 起：一个函数逐个调用 `Store` 的读方法，断言"失败是错误、不是一个像样的答案"。它是手工清单，没有按 `Store` 的方法集核对的守卫；M4 之后新增的读有不少不在清单里。
  3. `app/fakes_images_test.go:14-40`：`noProjectImages` 遇到任何封面就报错，所以本模块的单元测试不走"有上传封面"的正路（`withProjectImages` 的映射、`UpdateProject` 换封面）；这条路只在 `bootstrap/project_cover_images_test.go` 等组合测试里。
  4. `domain/changes_fields_test.go:32-99` 的 `coversEvery` 与 `differing` 和 `planning/domain/changes_fields_test.go` 相同（54 行）。
  5. 两种写法并存：M3 时期的测试是长注释、具名用例、逐项报错；M5 之后的（`project_image_reads_test.go`、`purge_test.go`）是很长的行、合并的条件、一句话的失败信息。
- **代价**：第 1 条每加一个操作多三处样板。第 3 条：封面的映射坏了时，最先红的是要 Docker 的组合测试，定位慢。第 5 条：后一种测试失败时要重跑加打印才知道是哪个条件。
- **建议**：`newServer` 改成先用空替身填满 `UseCases`、再覆盖传入的；公共的四个助手放进 `apitest`。给 `withProjectImages` 加一个不需要库的单元测试（有封面、没签到、没有封面三种）。`coversEvery` 放进一个共用的测试包。各 小。
- **裁定核对**：M5 P4 review §18（T11）记了四类图片的真实绑定、读取、替换、移除由组合层的 `TestImageStorageContract` 在两种存储上跑，这个分工是有意的；这里只指出本模块层没有一格正路。跨模块的重复归 S33，组合测试归 S32。

## 4. 架构与 SOLID

**职责与边界。** 分层是干净的：`domain` 只有纯函数与值，`app` 每个用例一个文件、各自声明自己的小端口，适配器只做翻译。`domain` 与 `app` 都不认识 pgx 或 HTTP；模块不 import 别的模块，跨模块的值都在 bootstrap 转换。

**值得保留的做法。**

- `Locks`（`app/lock.go`）把"读出工作区 → 工作区 S → 目标的工作区成员 S → 项目 N 或 S → 重读 → 判定"收在一处，`lockRowAndDecide` 用泛型覆盖按资源寻址的三种行。全部写用例都经过它，M3 设计 3.6 的表可以对着这一个文件核。
- 规则按集合写而不按数字比较（`roleOrder`、`addable`、`assignable`、`joiners`），每条规则旁边写了 Plane 的出处。
- 守卫的写加部分唯一索引：删除默认状态、设为默认、每组至少一个状态，都不依赖"检查与写之间没有别人"。
- `deleteProjects`（`app/deletion.go`）让删除项目与删除工作区走同一个步骤表，漏不掉表。
- `domain/changes_fields_test.go` 用反射核"`Project` 的每个字段要么参与比较、要么写明为什么不参与"，加字段漏改会红。这是加字段时唯一的开闭守卫，值得别的事件照做。
- `gen.GetProjectRow(r)` 这类行类型转换让"两条查询取同样的列"由编译器保证。

**问题所在。**

- **接口隔离**：`app/ports.go` 里给用例用的端口都很窄（单个接口最宽的 `ProjectsDeleter` 5 个方法，`MemberAdder` 由三个小接口拼成、合计 5 个），381 行里多数是注释，不算过宽。过宽的是对外的那一面，见 S06-02。
- **单一职责**：`Store` 一个类型九十多个方法，按文件分了组，本身可以接受；但其中三分之一以上在服务别的模块（只 `issue_ports.go` 就有 16 个），project 实际上是全系统的事实中心。`module.go` 389 行里装配不到 40 行（`New`），其余主要是 9 个对外接口的声明与注释，放法不一（S06-06 第 9 条）。
- **读用例承担了写的协议**：`GetProject` 76 行、`ListProjects` 75 行，各自要管预读、闸门、三把锁、重读、重判、签发，比多数写用例还长，而且每个查询跑两遍。这是 S06-01 的结构面：以后每加一个带签名地址的字段，读路径都要再抄一遍这套流程。
- **依赖倒置的小破口**：`UpdateProject` 伸进 `Locks` 的私有字段（S06-06 第 3 条）。
- **开闭**：加一个项目字段要改迁移、两条 `SELECT`、`UpdateProject` 的 SQL、`domain.Project`、`ProjectPatch`、`ProjectChanges`、http 的 `project()` 与 `webhookProject()`、契约，约 9 处；其中只有 `ProjectChanges` 有守卫。这是显式映射的固有代价，不单独报。
- **防自己适配器的断言**：`created.ID != row.ID` 一类"端口答了另一行"的检查有 9 处（`app/lock.go:162`、`:181`，`create_state.go:58`，`create_label.go:62`，`update_state.go:60`，`update_label.go:62`，`update_member.go:68`，`label_parent.go:25`，`image_read_locks.go:43`），替身为此带 `answersAs`、`changedAs`、`passOver` 三个旋钮。它是 P5b review §6 定下的（`app/lock_test.go:11-21` 写明"真实的 store 不会答另一个键"），所以不当问题报；建议不再扩到新的用例。

**与工作区角色的关系。** 工作区管理员在项目里的权力经 access 的规则表给（要先是项目成员），项目模块自己只在三处读工作区角色：添加时的可加角色、改角色时访客的上限、加入时的角色取小。三处都在锁下读，来源一致（`h.roles` 或 `h.grant`）。

## 5. 测试

**总体。** 四层齐全，量很大（测试行数是源码的 1.9 倍），绝大多数测的是行为。

- **`domain`（39 个测试）**：表驱动，用例有名字，逐条对应设计的规则，边界（角色在三个之外、标识的土耳其字母、255 与 256 个字符）都有。断言里比了错误的英文文字，改措辞要动测试，但这些文字是接口的一部分，可以接受。
- **`adapter/postgres`（116 个）**：这一层价值最高。在真实的库上断言写入的每一列、别的行一个字节没变（`tableRows`、`rowsBut`），断言锁确实被持有（`pgtest.RowWaits` 分别试 `FOR SHARE` 与 `FOR KEY SHARE`），用 `WaitForLockWaitOn` 确定性地制造"等锁期间被删除"的交错。本片只有 `planning_ports_test.go:121` 一处 `time.Sleep`。`cascade_test.go:142-152` 用反射取 `ProjectsDeleter` 的全部方法，端口加一步不用改测试。
- **`adapter/http`（52 个）**：每个操作测请求体到用例入参的映射、响应的整段 JSON、每个声明的问题码（`apitest.Main` 有守卫保证每个码都被答过）。整段 JSON 的字符串比较在加字段时要改常量，但只有一处。
- **`app`（95 个）**：覆盖很全（每个用例的每种拒绝、每个端口的失败、提交的失败），问题在写法，见 S06-03。

**脆或看不懂的。** S06-03 列的下标、偏移与用例名特判；`outcome` 里 `nil` 的含义；M5 之后那批合并条件的断言（S06-07 第 5 条）。

**重复。** 与 workspace 的 http 夹具（`handler_test.go` 两段，共 41 行）、与 planning 的 `changes_fields_test.go`（54 行）、与 issue 和 workspace 的 `store_test.go`、`purge_test.go` 夹具（21 与 29 行）。前两处值得收（S06-07），后两处是各模块自己的建库夹具，留着无妨。本片内部的 `access_many_test.go` 与 `access_test.go`、`preferences_test.go` 与 `update_test.go` 各有二十来行相同的建数据，是巧合。

**没有空转的断言。** 抽读的范围里没有看到只调用不断言、或断言恒真的测试。

**关键路径上缺的。**

- "有上传封面"的正路在本模块层没有一格（S06-07 第 3 条）。
- `UpdateProject` 锁下那一次判定的失败与"预检通过、等锁期间被降级"在 `app` 层没有用例（S06-03）；`bootstrap/project_write_locks_test.go`、`project_row_races_test.go` 应当有，没有去核，留给 S32。
- 没有任何测试把"项目列表的读"与"某个项目的写闸门占满"放在一起（S06-01）。

## 6. 核过、没有问题的

1. **偏好的 `group_by` 省略会不会 panic**：`adapter/http/issue_preferences.go:25-31` 的 `grouping` 对"未给出"的值调 `MustGet` 会 panic。但 `api/common.yaml:170` 把 `group_by`、`sub_group_by` 列为必有，`bodyshape` 在解码之前挡缺失的必有字段（`platform/httpserver/bodyshape/bodyshape.go:243-246`），到不了这里。
2. **成员离开、被移出或被降为访客之后，项目的负责人与默认负责人不清空**：建工作项时会按当前角色重新核默认负责人，不合规就不指派（`issue/app/create_core.go:231-241`、`issue/domain/issue.go:220-226`）。所以只是设置页上显示一个已不是成员的人，与 Plane 相同；M3 设计 3.19 只规定修改时的检查。
3. **唯一的项目管理员被工作区管理员改成成员，或被连带降为访客，项目没有管理员**：M3 设计 3.7 明写"改角色不需要检查……这时项目由工作区管理员管理，与 Plane 相同"；工作区管理员看得到并能以管理员加入任何项目。
4. **物理清理状态时 `issues.state_id` 的 `ON DELETE CASCADE` 会不会删掉活的工作项**：状态只有在没有未删除的工作项引用时才能删（`StateInUse` 在项目锁下、工作项的写也持这把锁）；全仓库没有把 `deleted_at` 改回 `NULL` 的语句，软删除的工作项不会复活；引用它的工作项都删得比它早，到期也比它早。带 `NO ACTION` 的资产外键由 `PurgeProtected` 接住（`module.go:280-281`）。标签的子标签、`issue_labels` 同理。
5. **默认状态会不会丢、分诊状态会不会被动**：删除的守卫 `NOT "default" AND "group" <> 'triage'`，设为默认是两条语句、第二条写 0 行时整个事务失败，`StateByID` 与 `UpdateState` 都排除分诊，另有两个部分唯一索引。
6. **标识的检查与库的 CHECK 会不会不一致而出 500**：Go 侧先转大写再按 `^[A-Z0-9ÇŞĞİÖÜ]+$` 与 10 个字符查，库里是同一个字符集的 `{1,10}`；名称的禁用字符两边是同一串。唯一性靠 `(workspace_id, identifier)` 与 `(workspace_id, name)` 的部分唯一索引，冲突被翻成 409。
7. **按资源寻址的写在判定之前就取锁**（任何登录的人知道一个状态的 id 就能让服务器锁一次项目行）：M3 设计 3.6 约定二明确"锁住之后才调用 Authorize"，并说明了为什么（spike S1a）；锁只持几毫秒。
8. **并发改次序**：状态的 `sequence`、标签与侧边栏的 `sort_order` 由客户端给任意数，服务端不保证不重复；并列时按 id，列表稳定。同一项目的状态与标签的写都在项目的 `FOR NO KEY UPDATE` 之下串行，没有会被破坏的不变式。浮点中点耗尽是 Plane 原有的性质。
9. **同一个人并发改自己的显示设置**：只持项目的 `FOR SHARE`，两次写互不阻塞，但语句是按部分唯一索引的 `ON CONFLICT DO UPDATE`，五个 `set_*` 标志各管各的列，不会互相覆盖，也不会多出一行。
10. **`errors.Is(err, shared.Forbidden())` 会不会把 `project.role_too_high` 也吞掉**：`shared.Error.Is` 比的是种类加码，两者的码不同。
11. **空补丁也盖时间戳、重复归档再发一次事件、取消归档一个没归档的项目照写不发事件**：M8 P2a spec R4 与 M3 设计 3.19 都有裁定。
12. **`HistoricalIssueProjects` 不带 `deleted_at` 条件会不会一人多行**：成员行只随项目一起软删除，删除之后不会再有新行，每个项目每人至多一行。它的另一面（已删除项目的成员关系不再被结束或降级）不在本片，见交给别的切片的线索。
13. **各写用例的取锁次序**：逐个对过 M3 设计 3.6 的表（建项目、修改、归档、删除、添加、加入、改角色、移出、离开、显示设置、状态四种、标签三种），代码与表一致；M5 加的账户锁都在最前，不违反全局顺序。

## 7. 复核

复核者没有看过审查过程。S06-01（重要）逐条核；“一般”只有两条（S06-02、S06-03），都核了，另加核一条缺陷类的“轻微”（S06-05）凑足三条；其余“轻微”没有核。

- **跑过的**：
  1. 重跑审查者的探针（`tmp/S06/probe_list_gate_test.go`），输出与记录相同：`write on A: err=<nil>, waited 450ms …`，两个列表读 `gate: waited too long`。
  2. 自己另写一个探针 `.superpowers/sdd/final-reviews-1224/tmp/S06/verify_row_wait_test.go`（overlay 是同目录的 `verify_overlay.json`），命令 `cd server && go test -short -p 2 -count=1 -v -run TestVerifyS06 -overlay <verify_overlay.json 的绝对路径> ./internal/modules/project/app`，通过。真实的 `app.ListProjects` 与 `platform/gate`（`PerKey 2`、`MaxWait 400ms`），替身的库让 `ShareImageProjects` 一直等（代表 P 的行被 `FOR NO KEY UPDATE` 持着），P 的闸门上**没有任何写**，候选为 [A, P, Z]。输出：`write on A: err=gate: waited too long after 400ms`、`write on Z: err=gate: waited too long after 400ms`、`third list read: err=gate: waited too long after 400ms`；放开之后两个列表读正常返回。
- 没有跑要 Docker 的测试；行锁之间的等待是照 SQL 与 PostgreSQL 的锁相容表读出来的，没有在真实的库上跑。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S06-01 | 成立（两处说法要改，见下） | 重要 | 跑 + 读 | 机制推不翻；裁定没有算这一笔；触发少见，级别靠的是波及面而不是频率 |
| S06-02 | 成立 | 一般 | 读（逐项数过） | 19 个方法、12 条锁语句、6 条事实读取、替身散在 5 个文件，数字都对；代价照 navigation 的先例数是 6 处、约 90 行 |
| S06-03 | 成立 | 一般 | 读 | 引的每一处都在；按用例名改写期望、`+2` 偏移、过时的注释都属实 |
| S06-05 | 成立 | 轻微 | 读 | 查询与索引清单属实；只在大实例上有代价 |

### S06-01

**先从代码自己推的结果，与审查者一致的部分。**

- `list_projects.go:39-44` 把预读到的**全部**候选项目的 id 交给 `Gate.Enter`（`image_read_locks.go:48-55` 不看有没有封面）；`:46-47` 开事务后依次取账户行（`identity/provide.go:38`，`FOR NO KEY UPDATE`）、工作区行、全部候选项目行（`queries/issue_ports.sql:83-86`，`ORDER BY id FOR SHARE`）；`:51`、`:58` 把工作区、判定、列表各再跑一遍。`get_project.go:31-71` 同形。
- 这个闸门与工作项、规划、资产的写是同一个实例：`bootstrap/app_modules.go:136` 的 `projectImageGate{gate: w.projectWrites}` 与 `:67`、`:81`、`:204`，`bootstrap/app_ports.go:94` 只建一个。
- 项目模块的事务是 `bootstrap/app.go:226` 的 `postgres.NewTxManager(pool, cfg.Database.CommitTimeout)`，没有 `postgres.LockTimeout`（对照 `bootstrap/gate.go:59`）；等行锁只受 `server.request_timeout`（15 秒）限制。
- 工作项一侧每个写都以 `FOR NO KEY UPDATE` 锁项目行（`queries/issue_ports.sql:8-11`），与列表读的 `FOR SHARE` 互斥，所以列表读要等它看得到的每个项目上正在进行的写。
- 仓库里已有的组合测试钉住了同一件事：`bootstrap/asset_image_auth_test.go:72-104`（`TestImageAuthSharedGateAndCancel`）让 `list` 一格的读在库里等一把锁，这时同项目的工作项 `PATCH` 答 503 `server_busy`。也就是“卡在库里的项目列表读挡住工作项的写”是真实组合下已经验证过的行为，只是当时把它当作要保证的性质。

**裁定核对。** 审查者引的出处都对：`M5-files/specs/P4-image-access.md:87`（Get/List 进“相同项目 gate”）、`:94`（签发的读不许用只读快照）、`:96`（写门失败统一 503）；`M5-files/reviews/P4-profile-images-review.md:16` 记的代价是“短事务持锁”，§16、§17 验的是单次请求与锁的交错。另查了 `docs/reviews/re-38-M5P4预检.md:21`、`re-39-M5P4整体审核.md:34`、`M3-design.md:206`、`M8-open-release/handoffs/M4-closeout.md` 的 M8-04、`M5-closeout.md`、`P7c-measure-agpl-review.md` §7：没有一处算过“列表读占着别的项目的闸门”或“项目行被长时间持有时的列表读”，也没有登记为遗留。新理由成立。

还有一条审查者没有引、但把“长时间持锁”从推断变成实测的出处：`M7-collaboration/specs/P1b-notification-core.md:127`（R12，负责人 2026-11-18）记着自动归档一轮 2 万个工作项、一个事务、持着项目行：不带通知 3.2 秒，逐个投通知任务时 7.1 秒，改成批量投递之后是不带的 1.05 倍（`M8-open-release/handoffs/M7-closeout.md:19`；M8 加了 Webhook 的订阅者之后的数，在 `docs/v0/M8-open-release` 里没有搜到）。当时只算了“这一轮期间该项目的写答 503”。M5 P4 的裁定以“短事务”为前提，M7 R12 的裁定以“只影响本项目的写”为前提，两边合起来的情形谁也没有算。

**要改的两处说法。**

1. “两个这样的读就让那些无关项目的工作项写也**排队到 503**”说重了。排在 P 的闸门上的列表读各自的期限都早于后到的写（`platform/gate/gate.go:80` 在进入时定期限），它们到期就让出前面项目的位置，后到的写在自己到期之前拿得到；审查者自己的探针里那一次写也是等了 450 ms（上限 600 ms）之后**成功**的。这条路上无关项目的写是被拖至多接近 `max_wait`，不是 503（两者几乎同时到达的边界除外）。
2. 但 503 确实会出现，走的是审查者第 3 点里没有写全的另一条路，而且**不需要 P 上有写在等**：P 的行被长时间持有时，头两个列表读会通过全部闸门、进到库里等 P 的行，期间各占着**每一个**候选项目闸门的一个位置（不只是 id 更小的），直到 P 的行放开或请求到期（15 秒）。这时它们看得到的每个项目上的工作项写都在闸门上等满 `max_wait` 后 503，之后的列表读也是。上面的第二个探针跑出来的就是这个。再加一层（读出来的，没有跑）：`ORDER BY id FOR SHARE` 按 id 逐行上锁，等在 P 上的读已经持着 id 更小的项目行的 `FOR SHARE`，那些项目上的写即使进了闸门也要在行锁上等到 `write_lock_timeout`（5 秒）后 503。

**级别。** 试过降为“一般”，没有降，理由如下，供主控裁量：

- 降级的理由：出错要有条件。要么某个项目的行被持有超过 `max_wait`（2 秒）——照 R12 的实测折算，自动归档一轮要归档一万两千个以上才到；更小的一轮只是让列表读慢一下。要么某个项目的闸门排满——同一进程里同一项目上同时有 66 个以上的写（M4 T9 的 200 并发那种突发，或用接口并发导入）。小团队的实例平时碰不到。频率没有人实测过。
- 不降的理由：两种条件都是项目自己设计并量过的场景（闸门就是为热项目设的，2 万个工作项是 v0 的规模目标）；一旦出现是确定性的、波及整个工作区（项目列表是进入应用的第一批请求，`web/apps/web/core/layouts/auth-layout/use-workspace-fetch.ts:48`），并把等待传给无关项目的写，与 `v0-design.md:253` 和 `config.yaml:156` 写的闸门目的相反；平时每次读也要付两遍查询与 N+2 把行锁。网页不会替用户重试：会话取数的统一配置是 `shouldRetryOnError: false`（`web/apps/web/core/lib/use-session-swr.ts:27`），`core/lib/settle-each.ts:5` 写明网页不重试 503，`use-workspace-fetch.ts:48` 这一次取数的 error 也没有人读；所以项目列表的一次 503 不是“慢一下”，而是这次载入拿不到项目列表（页面上具体显示成什么没有追）。小改法（没有上传封面的候选不进闸门、不取行锁，读事务加 `lock_timeout`）在现有裁定之内。
- 结论：**重要，把握中**，与审查者相同。它站得住靠的是波及面与设计目的被破坏，不是出现的频率；主控若按频率排，可以放在“重要”的末尾。

### S06-02

- `module.go:135-191` 逐个数是 19 个方法；`asset_ports.go:27-30` 的 `assetProjectLocks` 持 `project.IssueProjects`、只调 `LockIssueProjects`；`fakeIssueProjects` 的 19 个方法分在 `ports_test.go`（13）、`issue_list_directories_test.go`（3）、`issue_ports_test.go`、`issue_intake_projects_test.go`、`asset_parent_ports_test.go`（各 1）。
- `queries/*.sql` 里对 `projects` 的行锁语句用脚本列出来正好 12 条（cascade 3、images 1、issue_ports 3、navigation_ports 1、planning_ports 2、projects 2）；按 id 锁一个项目的 6 条只差强度与列，`planning_ports.sql` 的三条取的列完全相同。
- `issue_ports.go:191` 的错误文字确是 `share %d projects for drafts`，而 `image_reads.go:10-12` 的项目封面读借的就是它。
- 代价照最近一个消费方（navigation）数：SQL 两条（16 行）、store 两个方法加转换（约 25 行）、`app/navigation_ports.go` 的值类型、`module.go` 的接口与别名与 `Provided` 字段与 `Provide` 一处、`bootstrap/navigation_ports.go` 的适配、`app_modules.go` 的接线，手写 6 处、约 90 行，不算生成代码与测试。“约 6 处 100 行”属实。
- 各端口按消费方各立一个是 M3 设计 6.5 起的既定做法，单看哪一个都没有错；这一条说的是合起来的样子，定“一般”合适。

### S06-03

- `update_project_test.go:150-160` 确是按用例名 `switch` 改写期望：“not seen”“a project member”两行在表里给的是 `lockedDecision`（先取锁再判定），实际比的是 `tt.calls[1]` 与最后一项各加 ` outside tx`。
- `:181-188` 的数字是 1、8、9、2、11、14、12、16；“the decision”一行是 2，因为替身的 `Authorizer` 按（人、工作区）报错、不分事务内外，失败落在 `update_project.go:52` 的无锁预检上；`UpdateProject` 锁下那一次判定的失败在这个包里确实没有用例。
- `clock_test.go:19` 的下标、`join_project_test.go:118-122` 的 `[:8]` 与 `:189` 的 `[:tt.calls+2]`、`archive_project_test.go:160` 的 `+2`、`add_members_test.go:102-103` 的 `[:6]`、`create_project_test.go:102` 仍写“read once before the transaction”（`clock_test.go:12-13` 说的是 BEGIN 之后）都在。
- 用“跑了前几个调用”的数字或切片偏移的文件，按 `calls int`、`[:tt.calls` 搜是 20 个，比记录写的 16 个还多。`outcome` 里 `want` 为 `nil` 表示 500 这一点，`fakes_member_test.go:158-161` 的注释写明了，算提醒，不算误导。
- 定“一般”合适：断言本身没有错，代价在下一次改调用序列时。

### S06-05（加核）

- `queries/preferences.sql:8-15` 按 `workspace_id` 与 `user_id` 过滤；`project_user_properties` 的索引只有 `(project_id, user_id)` 的部分唯一、`workspace_id`、`project_id`（`migrations/sql/00012:31-35`）与清理用的 `deleted_at`（`00032:2`），没有以 `user_id` 打头的。`add_members.go:75-79` 在项目的锁下对每个目标各调一次。属实。
- 行数是成员数乘项目数，v0 的小实例上是几千行，定“轻微”合适。大实例上它是又一个“长时间持有项目行”的来源，与 S06-01 相关。

### 补充发现

没有撞见审查者漏掉的“阻塞”或“重要”。S06-01 的两点补充（等行锁的列表读占着全部候选项目的闸门、并持着 id 更小的项目行的 `FOR SHARE`；M7 P1b R12 的实测）属于同一根因，并入 S06-01，不另编号。
