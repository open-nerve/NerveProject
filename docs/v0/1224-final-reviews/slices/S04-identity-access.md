# S04 身份与授权

被审的树：`6aa1afaa`。路径都相对仓库根；`identity/` 指 `server/internal/modules/identity/`，`access/` 指 `server/internal/modules/access/`。

## 1. 范围与读法

- **源码**：清单 73 个文件、39971 行。`identity/domain/common_passwords.txt`（33904 行，数据）没读；其余 72 个文件、6067 行全读，含六份 `.sql`。
- **跟出切片读的**（只为核对调用，不展开）：`server/internal/bootstrap/` 的 `app_modules.go:162-188`、`signup_policy.go`、`access_ports.go`、`asset_images.go`、`asset_references.go`、`settings.go:44-62`；`server/internal/platform/httpserver/api.go:190-270`；`server/internal/platform/config/validate.go:130-165`、`server/configs/config.yaml`；`server/internal/shared/` 的 `email.go`、`actor.go`、`authorize.go`、`error.go`；`server/migrations/sql/00001`、`00003`、`00004`、`00030`；`workspace/app/signup_invitations.go`、`list_workspaces.go:30-60`，`project/app/image_read_locks.go`，`asset/app/access.go:40-130`、`purge.go`。
- **测试**：清单 69 个文件、11700 行。文件名与测试函数名全部过了一遍；读了约 4100 行（35%）：
  - 全读（15 份，约 2650 行）：`identity/app/` 的 `fakes_test.go`、`fakes_sessions_test.go`、`fakes_images_test.go`、`refresh_test.go`、`login_test.go`、`authenticate_test.go`、`profile_images_test.go`；`identity/interleavings_test.go`；`identity/adapter/` 的 `signing/constant_time_test.go`、`argon2/hasher_test.go`、`http/limits_test.go`、`postgres/purge_scan_race_test.go`、`postgres/purge_pages_test.go`、`postgres/image_fields_test.go`；`access/domain/rules_test.go`、`access/app/readable_internal_test.go`。
  - 读了一部分（约 1450 行）：`access/domain/decide_test.go`（前 130 行）、`access/app/decider_test.go`（约 200 行）、`access/app/authorizer_test.go`（前 80 行）、`identity/adapter/http/handler_test.go`（前 200 行）、`identity/adapter/signing/signing_test.go`（117–250 行）、`identity/adapter/postgres/` 的 `accounts_test.go`（60–222 行）、`admin_test.go`（前 70 行）、`credentials_test.go`（130–202 行）、`purge_test.go`（前 60 行），`identity/app/` 的 `account_test.go`（前 130 行）、`deactivate_test.go`（前 140 行）。
  - 只看了函数名与文件头注释：`identity/keys_test.go`、`interleavings_reset_test.go`、`provide_test.go`，`adapter/signing/sealer_test.go`，`adapter/postgres/` 的 `store_test.go`、`api_tokens_test.go`、`refresh_test.go`、`cleanup_test.go`、`account_test.go`、`public_profiles_test.go`，`adapter/http/` 的 `auth_test.go`、`me_test.go`、`profile_test.go`、`api_tokens_test.go`，`app/` 其余各用例的测试，`domain/` 的测试。
- **静态扫描**：`findings.tsv` 里本片约 105 行，源码只有 8 条（`decideProject` 圈复杂度 17、几处整数转换、`recvcheck`、一处类型断言），逐条看过，都没有真实的代价；测试的多是 `bodyclose`、`noctx`、`G101`（测试里的假口令），不算问题。`clones.txt` 的四条见 S04-04、S04-05 与跨切片线索。
- **跑过的**：
  - `go test -short -p 2 -count=1 ./internal/modules/access/domain`：通过。
  - 一个探针（`.superpowers/sdd/final-reviews-1224/tmp/S04/probe_deactivate_test.go`，用 `-overlay` 放进 `identity/app`，`-run TestProbeS04`）：证实 S04-02。
  - 要 Docker 的测试（`adapter/postgres`、`interleavings*`）没有跑。

## 2. 结论

这一片是全仓库里设计得最细的部分之一：令牌轮换、重复使用检测、账户行锁协议、限流的键、时间侧信道、JWT 的算法与声明，每一处都有写下来的裁定和对着裁定写的测试，带着“它会怎么坏”去追，没有找到会挡发布的缺陷，也没有“重要”一级的问题。`access` 的规则表加决策函数很干净：默认拒绝，角色按集合比较，三个入口共用一个 `domain.Decide`，加一个动作要动的三处都有守卫。

最要紧的三件都是结构上的：一是账户行的排它锁被当作读路径的闸（`GET /me` 与别的模块的若干读），同一账户的并发读在数据库里排队并占着连接，这是 M5 有意的设计，但读与读互斥这一面当时没有讨论（S04-01）；二是 `Deactivate` 一个类型两个入口、依赖互不相交，两处组装各只接一半，调错入口是运行时 panic（S04-02）；三是 identity 实际成了另外三个模块的密钥派生服务（S04-03）。

可以放心在上面继续迭代。M5 之后加进 identity 的几份文件与测试，写法明显比模块其余部分粗，值得顺手收一下。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S04-01 | 一般 | 性能 | 中 | 读路径拿账户行的 `FOR NO KEY UPDATE`：同一账户的并发读排成一队，排队时各占一个连接（池默认 10） |
| S04-02 | 一般 | SOLID | 高 | `Deactivate` 两个入口的依赖互不相交，两处组装各接一半，调错入口是 nil panic |
| S04-03 | 一般 | 架构 | 中 | identity 兼做实例的密钥派生服务：给 workspace、asset、webhook 四种用途派生密钥，其中 `Sealer` 自己一处不用 |
| S04-04 | 轻微 | 测试 | 中 | 测试里的几处：钉语法形状的守卫偏重、位置对应的大矩阵难读、持锁脚手架写了五遍、夹具硬编码别的模块的表 |
| S04-05 | 轻微 | 清理 | 高 | 清理项：规则表一处注释挂错行；M5 之后加的文件没有注释、排版压缩；同形的结构体重复；文件名只差一个字母 |

### S04-01 读路径拿账户行的排它锁，同一账户的并发读排队并占着连接

- **位置**：
  - `identity/app/get_me.go:29-31`（`GET /me` 开事务、先取凭据锁）
  - `identity/app/credential_lock.go:29-30`，`identity/adapter/postgres/queries/users.sql:24-33`（`SELECT … FOR NO KEY UPDATE`）
  - `identity/provide.go:37-47`、`:80-87`（同一把锁以 `LockCaller` 交给别的模块）
  - 别的模块在读路径上的调用点（跨切片，只列出）：`workspace/app/get_workspace.go:44`、`list_workspaces.go:42`、`list_members.go:54`，`project/app/image_read_locks.go:33`，`asset/app/access.go:77`
  - `server/configs/config.yaml:27`（`database.max_conns: 10`）
- **现状与证据**：
  - `GetMe` 每次都开事务，先锁自己的 `users` 行，再读会话或 PAT、读账户、签头像与封面的地址；账户没有头像与封面时也一样。
  - `FOR NO KEY UPDATE` 与自身冲突：`identity/adapter/postgres/credentials_test.go:134-200` 的测试证明持锁期间第二把同样的锁要等。
  - 这把锁给了工作区、项目、文件模块的读。它们在持有账户锁之后还要等别的行锁：`list_workspaces.go:45` 取工作区行的共享锁，`image_read_locks.go:36` 取工作区与项目行的共享锁，`asset/app/access.go:80-92` 取工作区的共享锁与项目锁。
  - 排队的请求已经在事务里，各占一个池里的连接。
- **触发条件与后果**：
  1. 页面一次加载并发出 `/me`、工作区列表、工作区、成员、项目几条读，全是同一个账户：它们在数据库里一条接一条，耗时从其中最慢的一条变成各条之和。平时每条几毫秒，看不出来。
  2. 同一账户有一条事务持着账户锁在等别的锁时（例如工作区列表等某个工作区上的写提交，或文件访问等项目锁；等多久取决于持锁的那条写，最长到请求期限 15 秒，文件访问那条是 `write_lock_timeout` 5 秒），这个账户其余的读全部挂在账户行上，每条占一个连接。池只有 10 个：两三个这样的账户就能把池占满，别的用户的请求跟着等连接。
  3. 一个凭据的突发额度是 200（`ratelimit.authenticated`）：脚本对 `/me` 并发 200 次，这些请求串行执行，期间池被它占着；没有这把锁时它们按池的宽度并行。
  4. 每次读多写一条行锁的 WAL。
  
  第 2、3 条没有复现，是照代码推的；目标规模（几十人、一个进程）下多半只是偶发的慢。
- **建议**：读路径换一把共享锁（新端口方法，SQL 用 `FOR SHARE`）：它仍与停用、重置密码、改资料的 `FOR NO KEY UPDATE` 互斥，所以“签发时凭据仍有效”不变，读与读不再互斥；写路径不动。另给这些读设 `SET LOCAL lock_timeout`，到期答 503，免得占着连接干等。`GetMe` 也可以在账户没有图片引用时不进锁。工作量：中（一条 SQL、一个端口方法、五处调用点、几条交错测试）。要不要改锁型，连同 M5 的线性签发一起由负责人定。
- **裁定核对**：这是有意的。M5 `specs/P4-image-access.md` §4 写明“identity GetMe/UpdateMe｜自己账号 N + CredentialLock，User 读取和两图签发在同一事务”“所有签发读取都使用短写事务（只行锁、无 DML）”，M2 设计 6.4 有补记。裁定论证的是签发要与换图、停用线性，没有讨论读与读互斥、等待时占连接这两点；同一份 spec 对项目行写的是“读操作永不升级为 N”，账户行却是 N。`M8-open-release/reviews/P7c-measure-agpl-review.md` §7 的遗留里没有这一条。

### S04-02 `Deactivate` 一个类型两个入口，依赖互不相交，两处组装各只接一半

- **位置**：`identity/app/deactivate.go:13-27`（`DeactivateDeps`）、`:45-66`（`Execute`，用 `Lock`）、`:79-98`（`ExecuteByEmail`，用 `Accounts`）；`identity/module.go:130-133`（接口这边的组装，没有 `Accounts`）；`identity/admin.go:59-62`（命令行这边的组装，没有 `Lock`）。
- **现状与证据**：`DeactivateDeps` 的注释自己写着“a composition sets the one its entry uses”。探针照两处组装各建一个 `Deactivate`，调另一边的入口，两次都是 `runtime error: invalid memory address or nil pointer dereference`（`Lock` 的零值里 `Locker` 是 nil 接口；`Accounts` 是 nil 接口）。现在没有踩到，只因为 HTTP 的 `DeactivateUseCase` 接口只露 `Execute`，命令行只调 `ExecuteByEmail`。
- **代价**：下一次给接口加“按邮箱停用某个账户”，或让命令行复用 `Execute`，编译通过、进程起得来，第一个请求才 panic。也因为有一半依赖本来就该是 nil，`NewDeactivate` 没法在构造时检查依赖齐不齐。同一个模块里注册与 `nerve users create` 共用步骤的写法是对的：`create_user.go:12-46` 的 `accounts` 是一个未导出的共享步骤，两个用例各自成型、各有完整的依赖。
- **建议**：拆成 `Deactivate`（`Lock`）与 `DeactivateByEmail`（`Accounts`）两个用例，共用一个未导出的 `deactivation` 步骤（`Users`、`Profiles`、`Sessions`、`Memberships`，即现在的 `deactivate` 方法）。测试里本来就是两套夹具（`deactivate_test.go:35-51`），跟着拆即可。工作量：小。
- **裁定核对**：M2 设计 3.17 与 `admin.go:30-32` 的“deactivation is one use case with two entries”要的是两边写同样的东西；没有裁定要求它们是同一个类型。

### S04-03 identity 兼做实例的密钥派生服务

- **位置**：`identity/keys.go:49-95`（对外的 `MAC`、`Sealer`）；`identity/adapter/signing/mac.go:35-41`、`sealer.go:47-112`；使用处 `server/internal/bootstrap/settings.go:44-46`（workspace 的邀请）、`assets.go:80-85`（asset 的上传与读取两个 MAC）、`app.go:182`（webhook 的 `Sealer`）。
- **现状与证据**：实例的 Ed25519 私钥只在 `identity/adapter/signing` 里。它除了签 identity 自己的访问令牌、给刷新令牌打标签，还按用途给另外三个模块派生四把密钥、提供两种原语。`Sealer`（112 行，测试 238 行）在 identity 里没有任何调用（grep `Sealer(`，非测试代码只有定义与 `keys.go` 的转发）。
- **代价**：
  - 下一次动密钥的事，改的是 identity：M2 设计 3.7 预告的 `kid` 与“保留上一把 MAC 密钥”、webhook 密文出第二版、加第五种用途，都要改 `identity/adapter/signing` 与 339 行的 `identity/keys_test.go`，而账户与会话的行为一点没变。
  - bootstrap 里 asset 与 webhook 的组装要 import identity，只为拿密钥。
  - identity 对外的面已经有六份文件（`module.go`、`provide.go`、`keys.go`、`admin.go`、`images.go`、`image_references.go`），密钥这一块与“账户”没有关系。
- **建议**：把 `Keys`、`MAC`、`Sealer` 与 `signing` 里的 `keys.go`、`mac.go`、`sealer.go` 挪到一个平台包（例如 `platform/keys`），identity 只留 `jwt.go`，从它取签名与刷新令牌的 MAC；派生串与行为不变，“密钥字节不出包”的约定跟着走。工作量：中（搬文件、改 import 与 archtest 的规则，没有行为变化）。不改也不影响发布。
- **裁定核对**：M3 设计 11.1（负责人 2026-09-29 批准）定的是“邀请令牌由签名密钥按用途派生，不另设密钥文件”，其中写了“`identity` 为此对别的模块提供按用途派生的 MAC”；M8 设计 3.4 照同一条路加了 `Sealer`。裁定比较的是“派生”与“另一把密钥”，没有比较“放在 identity”与“放在平台”；当时外部用途只有一个，现在是三个模块、四种用途。

### S04-04 测试里的几处

- **位置与现状**：
  1. **钉语法形状的守卫偏重。** `identity/adapter/signing/constant_time_test.go`（185 行）解析 `mac.go` 的语法树，要求每个叫 `Verify` 的方法没有分支、没有比较、只有一个 `return hmac.Equal(…)`，另带 21 个反例；被守的 `(*MAC).Verify` 是两行（`mac.go:59-62`）。`identity/keys_test.go:163-339` 穷举 fmt 的动词、日志处理器与 JSON，证明持钥的类型印不出密钥；它依赖的约定（“fmt 经未导出字段不调方法、指针印成地址”）写在 `signing/keys.go:19-32`、`mac.go:22-28`、`sealer.go:41-46` 三段很长的注释里。
  2. **位置对应的大矩阵难读。** `access/domain/rules_test.go:17-212` 的 `tableCells`：四十来行项目级规则，每行 17 个按位置对应身份的结果，实际只有四种行型反复出现；列的含义在第 66–68 行的一段注释里，另一段图例（第 20 行）夹在头两行数据之后。
  3. **持锁脚手架写了五遍。** “在事务里取一把锁、留到放开”的一段在 `identity/adapter/postgres/` 里出现五次：`accounts_test.go:87-121`（内联）、`:169-209`（`hold`）、`admin_test.go:21-57`（`holdLock`）、`cleanup_test.go:100` 起、`credentials_test.go:139-173`（内联）；`SET LOCAL lock_timeout` 的包装三次（`accounts_test.go:123`、`admin_test.go:62`、`credentials_test.go:175`）。`clones.txt` 第 70 行是其中一对。
  4. **夹具硬编码别的模块的表。** `identity/adapter/postgres/image_fields_test.go:25-28` 直接往 `file_assets` 插行，写死了 asset 模块的列名、`entity_type` 的取值与 `storage_metadata` 的 JSON 形状。
- **代价**：
  1. 给 `Verify` 加一行无害的东西（例如空值检查）会红，红了要读懂一百多行语法树代码才知道为什么；再加一个持钥的类型，要照着复制“指针隔一层”的写法并扩这份穷举，否则保证悄悄不成立。
  2. 加一行规则时要数着位置填 17 格；填错一格测试会红，但从报错看不出是规则错了还是期望错了。
  3. 改等待的期限或清理的方式要改五处。
  4. asset 模块改 `file_assets` 的列或 CHECK，identity 的测试会红。
- **建议**：
  1. 常数时间那份由负责人定留不留；要留，至少把“守的是什么”写成一句话的失败信息。不泄密可以换一个直接的做法：一个 `secret` 封装类型自己实现 `fmt.Formatter`、`slog.LogValuer`、`json.Marshaler`、`GoString`，三个持钥类型都拿它装密钥，测试只测这一个类型。
  2. 给四种行型起名字（例如 `everyMember`、`adminsAndMembers`、`adminsOnly`、`whoeverSees`），每种只写一次 17 格，规则行引用名字；两张表各自成立的独立性不变。
  3. 五处收成 `hold` 一个，放进 `store_test.go`；这类脚手架别的模块也有，归 S33 一并看。
  4. 用 asset 模块（或 `pgtest`）提供的建行函数。
  
  工作量：2、3、4 各小；1 中。
- **裁定核对**：常数时间的检查来自 M2 设计 3.9、M3 设计 8.1（“没有测试能给它计时，所以读代码”）；不泄密的穷举来自 M8 P2b spec §2.5（re-105 m11）。两处都是有意加的守卫，这里说的只是它们的写法与维护的代价。

### S04-05 清理项

- **位置与现状**：
  1. `access/domain/rules.go:176-178` 的注释（“Every active member of the workspace: getIssueByIdentifier's decision…”）说的是第 181 行的 `issue.search`，却挂在第 179、180 行的 `issue_draft.write` 与 `member_issue.list` 上面；这两行只许管理员与成员，自己没有注释。照注释读会以为访客能写草稿。规则本身是对的（`rules_test.go:18-19` 与之一致）。
  2. M5 之后加进 identity 的文件没有导出标识符的注释，声明之间不留空行，与模块其余部分逐条引设计章节的写法差得明显：`identity/app/get_me.go`、`update_me.go`、`image_ports.go`、`image_reads.go`，`identity/images.go`、`image_references.go`，`identity/adapter/postgres/image_references.go`、`purge.go`。`ImageBindings` 的两步（`LockImageBindings` 返回的时间是什么、`ApplyImageBindings` 为什么要原样传回）只有 M5 的 spec 里讲。
  3. 同形的结构体各有两份，靠类型转换对齐：`identity.RateLimits`（`module.go:73-79`）与 `httpadapter.Limits`（`adapter/http/limits.go:24-30`）；`identity.PasswordHashing`（`module.go:63-69`）与 `argon2adapter.Params`（`adapter/argon2/hasher.go:24-30`）。前一对里外层已经直接用了 `httpadapter.RateLimiter`，没有隔开什么。
  4. 名字容易混：`identity/adapter/postgres/account_test.go`（调用者自己的资料与偏好）与 `accounts_test.go`（`Accounts` 端口的共享锁）只差一个字母；`identity/app/accounts.go` 放的是 `PublicProfile`、`AccountState`，而类型 `accounts`（注册的共享步骤）在 `create_user.go`。
- **建议**：各自顺手改；工作量都小。
- **裁定核对**：没有相关裁定。

## 4. 架构与 SOLID

**职责与边界。** identity 的分层是照着做的：`domain` 是纯函数（`JudgeRefresh`、`ParseRefreshToken`、`CheckAPIToken`、口令规则），`app` 每个用例一份文件、自己声明要的端口，`adapter` 五个各管一样（argon2、JWT 与密钥、Postgres、HTTP、River），根包只做组装与对外的类型。`access` 更简单：`domain` 是规则表与 `Decide`，`app` 是读事实的三个入口，没有表、没有接口操作。两个模块都没有反向依赖，`app` 不知道任何适配器的细节。

**接口隔离做得好。** `identity/app/ports.go` 有二十几个只有一两个方法的端口，一个 `Store` 全部实现，每个用例只拿自己用的（`Login` 四个、`Refresh` 一个）。测试替身因此都很小。这是值得保留的写法，不算过度拆分：每个端口都有使用者，没有只转发的层。

**值得保留的做法：**

- 账户行锁协议集中成一个步骤（`CredentialLock`），“快照、锁外算哈希、锁内核对快照”在登录与改密码里是同一个形状；`sessionInvalid`、`tokenInvalid` 两个判定函数被认证与锁内重验共用，所以两条路径对“有效”的定义不会分叉。
- 拒绝的原因是固定的文字（`signing/jwt.go:17-27`、`app/authenticate.go:45-57`），库的报错不进日志。
- `access` 的三个入口（`Authorize`、`DecideMany`、`Readable`）都调同一个 `domain.Decide`，各有一条“与 `Authorize` 逐个相等”的测试；`Readable` 与 `DecideMany` 对规则形状的前提在入口处检查，并有测试钉住 `issue.read` 满足它。
- `bootstrap/access_ports.go` 用结构体类型转换接 project 的事实：两边字段不一致编译不过。

**扩展要动几处。**

- **加一个动作**：三处——模块自己的动作常量与 `Actions()`、`access/domain/rules.go` 一行、`rules_test.go` 的 `tableCells` 一行（规则允许创建者时再加 `creatorCells` 一行）。头两处由 bootstrap 的完整性测试对齐，后两处由 `TestEveryRuleDecidesItsCells` 对齐，漏一处就红。规则集中在 access 一张表里，是 M3 设计 3.4 的裁定（一处就能核对整张权限矩阵），代价是每个模块加动作都要改 access；有守卫，可以接受。
- **加一个角色**：`shared.Role` 的常量、`decide.go` 的 `knownRoles`、`creatorRoles`、`sees`，规则表的每一行，测试的身份表与每一行期望。量大，但角色按集合比较，漏改的结果是“不允许”，方向是安全的。
- **加一个事实**（像 M4 加 `GuestViewAll`）：三个端口的结构体、三处组装 `Facts` 的地方（`authorizer.go:41-53`、`decider.go:65-70`、`readable.go:64-65`）、project 的三条查询。端口两边由类型转换对齐；`Facts` 的组装是手写的三份，漏一份不会编译失败，靠三条相等测试兜着。

**几处小的不顺**（没有到单列发现的程度）：

- `LockCaller(ctx, actor, now)` 的 `now` 由调用的模块传进来（`provide.go:45-47`），凭据是否过期按调用方的时钟判。现在各处接的都是业务时钟（核过 `bootstrap/app_modules.go:204`），没有问题；但“凭据在哪一刻算有效”本该由 identity 自己说了算。
- `access/app/readable.go:15` 把 `"issue.read"` 写死在 access 里，access 因此知道 issue 模块的一个动作名。有运行时的检查与测试，现在只有这一个使用者，不必改。
- 三处见上面的发现：读路径上的排它锁（S04-01）、`Deactivate` 的半接依赖（S04-02）、密钥派生的归属（S04-03）。

## 5. 测试

**总体评价：好。** 测试对着设计的条款写，名字读得懂（`TestRefreshRejectsWithoutRevoking`、`TestLoginRevealsDeactivationOnlyWithTheRightPassword`），每个用例的头上有一句话说明它钉住的是什么、引哪一节。本片的测试里没有一处 `time.Sleep`，没有跳过的用例。

**有价值的：**

- `identity/interleavings_test.go` 与 `interleavings_reset_test.go`：在真实数据库上确定性地交错。用会停住的假哈希器与会停住的写把一方卡在指定的位置，等 `pg_stat_activity` 显示另一方在等锁再放行，每一处等待都有期限。账户行锁协议靠它们才算被证明。
- `identity/app/refresh_test.go`：续期表的每一行一个用例，包括换签名密钥之后、并发续期抢先、撤销抢先、“连续两次没命中是故障不是答复”。
- `identity/adapter/signing/signing_test.go`：`alg none`、拿公钥当 HMAC 密钥的 HS256、篡改的载荷、带填充的 base64、缺 `exp`/`sub`/`sid`，以及“每一种拒绝恰好是固定原因之一、不引用发送方的文字”。
- `identity/adapter/http/` 的测试走真的 `httpserver.API`，每个回答都对着接口描述核（`apitest.CheckResponse`），`TestMain` 要求声明的每个 problem code 都有测试答出来。
- `access/app/decider_test.go:177-209`：比较完之后再核对“三种答案都出现过”，防止相等测试因为夹具单调而空转。

**偏弱或有代价的：**

- 一个 `if` 里并列四五个条件、配一句很长的格式串的断言很多（例如 `login_test.go:71-90`、`interleavings_test.go:219-220`）。失败时要从印出来的值反推是哪个条件不成立；不算错，读着累。
- 用“调用日志”断言端口被调的顺序（`deactivate_test.go:56-62`、`profile_images_test.go:98-105`）。锁的次序确实是要钉的行为，但日志里的每个字符串都是假对象自己起的，改一个假对象的措辞要跟着改期望。
- 日志的断言按 JSON 的子串比，连属性的先后一起钉住（`login_test.go:233-237`）。
- M5 之后加的测试（`profile_images_test.go`、`image_fields_test.go`、`purge*_test.go`）注释少、一行塞得很满（`t.Fatalf("protocol: calls=%v changes=%+v err=%v")`），与同目录里早先的测试两种风格。
- S04-04 的四处。

**关键路径上缺的：** 没有发现明显的缺口。`GetMe`、`UpdateMe` 在真实数据库上的并发（S04-01 说的排队）本片没有测试；bootstrap 里有没有，归 S32 看。

## 6. 核过、没有问题的

以下都是带着怀疑去查、最后排除的，写明原因免得以后重查。

1. **两个请求用同一个刷新令牌同时续期，后到的被判为重复使用、会话被撤销。** M2 设计 3.5 明文裁定为严格检测的固有代价，由前端跨标签页的协调避免；`bootstrap/sessions_test.go:108` 有测试。
2. **注册答 409 `identity.email_taken` 暴露账户是否存在。** M2 设计 3.9、8.2 裁定：没有邮件通道做不到不暴露，用按 IP 的注册限流压低速度。注册关闭时先答 403，不查邮箱。
3. **登录只按 IP 与 IP 加邮箱限流，没有按账户的锁定。** M2 设计 3.10 裁定：只按邮箱计数，任何人都能把别人锁在门外。
4. **改密码、停用、改邮箱不撤 PAT；创建 PAT 不要密码；PAT 能创建 PAT、能停用账户。** M2 设计 3.5、8.5、8.6 裁定，恢复手段是 `reset-password`（它撤全部会话与 PAT）。
5. **登录的时间侧信道。** 未知邮箱、不合法的邮箱、格式不认识的哈希，都按当前参数做一次完整的校验（`login.go:66-71`、`argon2/hasher.go:84-97`）；停用只在密码正确之后、锁内才说。调高参数之后旧哈希的耗时不同，M2 设计 §16 已登记。
6. **JWT。** 只认 EdDSA，`exp` 必有，严格解码，签名先于声明校验（过期但签名不对的不算“过期”），时间用业务时钟。没有 `iss`、`aud`：只有一个签发方、一个验证方，M2 设计 3.4 定的声明只有 `sub`、`sid`、`exp`。
7. **续期不查 `users.is_active`。** 停用与撤销全部会话在同一个事务里（`deactivate.go:107-119`），登录在账户行锁下查 `Active`，注册建的是新账户，所以停用的账户没有活着的会话；即使有，续出来的访问令牌也过不了每个请求都查的 `UserActive`（`authenticate.go:117`）。
8. **各条路径对“过期”“撤销”的边界一致。** 认证与锁内重验共用 `sessionInvalid`、`tokenInvalid`（`!now.Before(到期)`）；`JudgeRefresh` 同样；轮换、退出、批量撤销的 SQL 都是 `expires_at > now`；清理是 `expires_at < now`。认证的入口全仓库只有一处（`httpserver/api.go:220`），`shared.WithActor` 在非测试代码里也只有一处调用。
9. **argon2 的并发上限。** 槽位在 `defer` 里放回，等待有上限（503），请求取消时不再等；PHC 里的参数为 0 会被拒；参数取最大值时 PHC 串 113 个字符，放得进 `varchar(128)`；配置校验要求迭代、并行度、并发数至少为 1。按限流算，单个 IP 每分钟最多 40 次哈希，占不满 4 个槽位。
10. **账户行锁会不会成环。** `ShareAccount` 的调用点只锁调用者自己，或命令行按邮箱（全仓库 grep）；没有“持着自己的账户锁再去锁别人的账户”的事务。asset 清理的 `LockImageReferenceOwners` 先按 id 升序锁 `users` 再锁别的表，与 `UpdateMe`（账户在前、资产在后）同向。
11. **access 的默认拒绝。** 没有规则的动作、未知的级别都是 error；项目级的规则而目标没有项目是 `ErrNotVisible`；项目属于别的工作区算没有项目（`authorizer.go:50`）；三个角色之外的值什么都不许。规则表与 `rules_test.go` 的期望是两张独立的表，测试通过（本次跑过）。没有逐行对 M3 设计 9.2 的文档表格，这一层归 S14。
12. **工作区管理员在项目里只是访客时，`ProjectAdmin` 与 `OwnOnly` 同时为真。** M4 设计 3.4 裁定：`OwnOnly` 只看项目角色。
13. **访问令牌的 `exp` 可能晚于会话的绝对期限。** 每个请求都查会话的 `expires_at`，无害。
14. **`DELETE /api-tokens/{token_id}` 与 `/me/api-tokens` 不在同一个前缀下。** M2 设计 3.12 按总体设计 3.2 裁定（列表挂在父资源下，单个资源用短路径）。
15. **刷新令牌的代数溢出。** `ParseRefreshToken` 拒绝大于 `int32` 上限的代数；按 `anonymous` 的限流，30 天里到不了。
16. **`Refresh` 里先算好的 `tokens` 在第二轮判为重复使用或拒绝时会不会漏出去。** 不会：只有 `verdict == Rotate` 且没有错误时才返回（`refresh.go:89-98`）。

## 7. 复核

复核者没有看过审查过程，只拿到上面的记录与发现清单。本片没有“阻塞”“重要”；三条“一般”（S04-01、S04-02、S04-03）全部核了，两条“轻微”（S04-04、S04-05）照准则不核。每条先只看位置、从代码推一遍，再对照审查者的说法。

**跑过的：**

- 探针 `.superpowers/sdd/final-reviews-1224/tmp/S04/verify/probe_verify_deactivate_test.go`（`-overlay` 放进 `identity/app`）：`go test -short -p 2 -count=1 -overlay … -run TestVerifyS04 -v ./internal/modules/identity/app`，通过，输出见 S04-02 一行。
- `git log -- identity/keys.go identity/keys_test.go identity/adapter/signing/{keys,mac,sealer}.go`（只读），用来核 S04-03 的代价。
- 要 Docker 的测试没有跑，所以 S04-01 的排队只读代码、没有在数据库上复现。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S04-01 | 成立 | 一般 | 读 | 事实都对：`identity/app/get_me.go:29-31` 无条件开事务并取锁，`credential_lock.go:30` → `adapter/postgres/queries/users.sql:24-33` 是 `FOR NO KEY UPDATE`（与自身冲突，`credentials_test.go:134-200` 钉的就是这一点）；同一把锁经 `provide.go:84-87` 给了 `workspace/app/get_workspace.go:44`、`list_workspaces.go:42`、`list_members.go:54`，`project/app/image_read_locks.go:33`，`asset/app/access.go:77`（文件的读 `asset/app/read.go:69` 也走它）。identity 的事务是 `w.tx`（`bootstrap/app_modules.go:168`），没有 `lock_timeout`，等到 `server.request_timeout` 15s；`database.max_conns` 10、`ratelimit.authenticated` 的 burst 200 与 `configs/config.yaml:27,67,15` 一致。裁定核对也对：M5 `specs/P4-image-access.md:80,94` 只论证线性签发，在 `docs/v0/M5-files/` 与 M3 设计 17.4 里没有找到读与读互斥、等待占连接的讨论（17.4 说的是工作区行的 S 与 N）。级别不该更高，三点：(a) 持锁的时间都是毫秒级——登录与改密码的哈希在锁外（`login.go:78-87` 在 `:98` 的事务之前，`change_password.go:77-85` 在 `:107` 的事务之前），文件的外部 I/O 在两次事务之间（`asset/app/complete.go:63-81`、`duplicate.go:70-85`），没有找到持着账户锁做慢事的路径；(b) 第 2 条的“占满池”里，堆在工作区行或项目行上的读没有这把账户锁也照样在事务里等、照样占连接，那一部分是 S05-01、S06-01 的同一个根因，账户锁多出来的只是把本不碰那个工作区的读（`/me`、别的工作区）也拖进去；(c) 第 2、3 条没有复现。汇总时建议与 S05-01、S06-01 并成一个根因看。另记一点：审查者说“每次读多一条行锁的 WAL”偏轻，取行锁会分配事务号，提交时要写提交记录并刷盘，`GET /me` 实际是一次写事务的代价（照 PostgreSQL 的行为说的，没有在本库上量）。对建议的提醒：读路径换 `FOR SHARE` 之后，新来的 S 可以越过等待中的 N（M3 设计 17.4 记过的不对称），连续的读可能把停用、`nerve users reset-password`（没有请求期限）一直挡着；现在 N 对 N 是排队的，没有这个问题。改锁型时要连这一点一起裁定。 |
| S04-02 | 成立 | 一般 | 跑 | 两处组装各接一半属实：`identity/module.go:130-133` 没有 `Accounts`，`identity/admin.go:59-62` 没有 `Lock`；`Admin.Deactivate` 是导出的 `*app.Deactivate`（`admin.go:37`），两个入口都够得着。探针用包里现成的两套夹具（`deactivate_test.go:35-51`，与两处组装同形）各调另一边的入口：接口那套调 `ExecuteByEmail` → `nil pointer dereference`；命令行那套调 `Execute`，上下文里**没有** actor 时答 `Authentication is required.`（`deactivate.go:46-49` 的 `RequireActor` 先挡住，不 panic），放了 actor 才 panic。所以审查者说的两个方向里，“让命令行复用 `Execute`”实际先撞 401 而不是 panic（命令行没有 actor）；真正会 panic 的是“给接口加按邮箱停用”这一边。那一边编译通过、第一个请求在 `httpserver/middleware.go:107` 的 recover 里变成 500，只要有一条走真实组装的测试就会红。局部的结构问题、改法小，维持“一般”。审查者自己的探针（`tmp/S04/probe_deactivate_test.go`）两次调用用的是同一个什么都没接的对象，没有分别照两处组装建，结论碰巧一样。 |
| S04-03 | 成立但降级 | 轻微 | 读 | 事实对：`Sealer` 在 identity 的非测试代码里只有定义与 `identity/keys.go:89-95` 的转发；外部四种用途在 `bootstrap/settings.go:44-46`、`assets.go:80-85`、`app.go:182`。但照准则第 4 节那句话数“代价”，三个场景都数不出多改的地方：(1) **加一种用途不动 identity**：`Keys.MAC(purpose string)`、`Keys.Sealer(purpose string)` 收任意字符串，用途常量在消费方（`workspace.InvitationMACPurpose`、`asset.UploadMACPurpose`、`asset.ReadMACPurpose`、`webhook.SecretSealerPurpose`）。`git log` 可证：M5 加文件的两把 MAC（`bd149714d`，2026-11-02）没有碰 `identity/keys.go`、`keys_test.go` 与 `adapter/signing/` 任何一份，这几份文件在 2026-10-01 到 2026-12-06 之间没有提交。审查者写的“加第五种用途要改 identity 与 339 行的 keys_test”不成立；只有加一种新的原语才动它，M3 之后到现在只有 M8 的 `Sealer`（`a7e71e494`）这一次。(2) `kid` 与保留上一把密钥（M2 设计 3.7，`M2-design.md:356-359`）、(3) webhook 密文出第二版：改的文件数搬到 `platform/keys` 之后一样多；(2) 还会因为 `jwt.go` 留在 identity 而从改一个包变成改两个包。(4) “bootstrap 的组装要 import identity 只为拿密钥”没有代价：bootstrap 是组装根，13 份非测试文件本来就 import identity；asset、webhook、workspace 三个模块自己不 import identity（grep 无结果），各自声明端口。另外裁定比审查者说的更直接：M3 设计 11.1（`M3-design.md:1698-1700`，负责人 2026-09-29 批准）的“做法”原文就是“`identity` 为此对别的模块提供按用途派生的 MAC”，`:375` 写明正是因为这一点才列为架构问题；M8 设计 3.4（`M8-design.md:140`）照此加封存器。剩下的是内聚上的观察（identity 里放着自己不用的 `Sealer`，`identity/keys.go` 是一层只转发的包装、带一份 339 行的测试），属于清理项；等真要做 `kid` 时一并定归属即可。 |
| S04-04 | 未核 | 轻微 | — | 照准则，轻微不核。 |
| S04-05 | 未核 | 轻微 | — | 照准则，轻微不核。 |

**补充发现：** 无。核这三条时顺带读了账户行锁协议的各个使用者（`login.go`、`change_password.go`、`update_me.go`、`activate.go`、`authenticate.go`、`refresh.go`）与别的模块取账户锁的位置（全仓库 grep `LockCaller`、`ShareAccount`），没有撞见“重要”或“阻塞”一级的缺陷；第 6 节第 10 条“没有持着自己的账户锁再去锁别人的账户”照 grep 的结果成立（`ShareAccount` 的调用点只有 `workspace/app/respond_invitation.go:45`、`create_workspace.go:52`，都是调用者自己，`create_workspace.go:93` 是命令行按邮箱）。
