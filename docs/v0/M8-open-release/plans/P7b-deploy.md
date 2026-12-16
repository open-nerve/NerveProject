# M8 / P7b plan：部署文档与演练

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P7a 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-14：合并 `6ec0a833`（`--no-ff`），main CI 49145891919 attempt 1 只红在 W11 (page) 的测试竞态、照 2026-11-08 的规则重跑一次失败的作业之后 attempt 2 七个作业全绿，main 上的检查运行 49145891924 两个 `check` 绿、制品数 0；13 个 Task 照本 plan（另有 `694b8840`、`9ec7c00c`，都不另算 Task），整审之后另有修复轮 A、B、C 与主控补的 §7 共 9 个提交与阶段记录的回填 `7037e451`，见阶段记录 §9.1–9.3；检查点 1、分支 CI 2、终检与最终分支 CI 49141813261 全过或全绿；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P7b-deploy-review.md)；阶段记录 §9.4 由 P7c 的 T1 回填）。起草（2026-12-13），经预检 [re-121](../../../reviews/re-121-M8P7b预检.md) 修订（I1–I6、m1–m15 照收；负责人对 Q1 答 (A)），再照限定复核 [re-122](../../../reviews/re-122-M8P7b预检复核.md) 修订（重要 2、m1–m8、o1–o7 照收，主控 §7 的三处裁定；没有第三轮复核）。实施（2026-12-13）：T1–T12 与 T13 的 Step 1–3 做完，另有 mid 红之后 K14 夹具的修复 `694b8840` 与 T10 之前拆读的模块 `9ec7c00c`（都不另算 Task）；文件数与本文不同的照实写在各 Task 的 Files，见 [阶段记录](../reviews/P7b-deploy-review.md) §1、§3。

**Goal：** 把部署写成照着做得通的步骤并以真程序、真容器验证，**不发布任何东西**（负责人 2026-12-12）：README“部署”改为安装（示例 compose、单个程序）、升级、备份与恢复三段步骤与一张配置参考，原有的规则留作“运维”（`D` §8.3、§8.4）；配置的三处（结构体、`config.yaml`、启动日志）与 README 的表、安装步骤对 compose 由两层守卫守（M5-M8-02）；K14 的最后一句有接口版与页面版（compose 上，共用 `expectInstalled`），README 里 compose 的备份与恢复另有一条照着跑；K15 由演练逐句核，M2-3、M4-03 的部署核对在演练里留原件；第一份发布说明（M5-06a）。被测的程序与镜像经环境变量给，好让 P8 在 Linux runner 上以发布物跑同样的测试（负责人 Q1 的条件）。另做 P7a 交来的 T1。

**Architecture：** Go：`server/configs/reference_test.go`（反射与 koanf 的 yaml 解析）、`SV/platform/postgres/pool_test.go` 一格。工具（Node 内置模块与根的开发依赖 `yaml`）：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`（实施另有读的模块 `tools/deploy-docs-read.mjs` 与 D4 的 `tools/deploy-docs-notes.mjs`），进 `make lint-web`。e2e：`EF/compose.ts`（README 的步骤在 compose 上、经一个总带 `-p` 的包装、psql 经 `docker compose exec` 的 `query`）、`EF/drill-postgres.ts`（照 compose 的 Postgres 容器）、`EF/drill.ts`（两个角色、备份与恢复、原件、`NERVE_RELEASE_PROGRAM`）、`EA/deployment.ts`、`EA/backup.ts`；故事 `ES/release/k14-compose-install-{api,page}.spec.ts` 与 `ES/release/compose-backup-restore.spec.ts`；演练 `ED/deployment-checks.spec.ts`、`ED/k15-backup-restore.spec.ts`、`ED/k15-another-key.spec.ts`；配置 `E/playwright.release-compose.config.ts`、`playwright.release-drill.config.ts`，`playwright.m5-slow.config.ts` 收窄。`EF/server.ts` 加一个可选的 `program`。文档：`README.md`、`docs/release-notes/v0.1.0.md`、`TP` 的 K14、K15。没有产品代码、迁移、依赖、`deploy/` 与 `.github/` 的改动。

**Tech Stack：** Go 1.27（`reflect`、`log/slog`、koanf 的 yaml 解析、pgx）；Node 24（`node:fs`、`node:path`、`node:crypto`、`node:child_process`）与 `yaml` 2.8.3；Playwright 1.63、testcontainers 12.1、`pg`；Docker 29 与 Compose v5.8.1（本机 arm64）；PostgreSQL 18.7（compose 按摘要的那一个）；`bin/nerve` 与 `make dist`、`make image` 的本机镜像。

**Spec：** [P7b spec](../specs/P7b-deploy.md)（§2 是合同，§3 的 R1–R14 是裁定，§7 是负责人的问题（Q1 已答）与告知）；设计 [M8 设计](../M8-design.md) §2 的 K14、K15，§3.3、§3.4，§8.2–§8.4、§8.7，§9，§11.1，§12 的 P7b、P7c、P8 三行，§13，§14，§15 B、F、K。缩写同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`WH`、`L`、`PR`、`SR`、`SR7a`、`A`、`TP`、`RB`、`DD`、compose、检查运行、演练、compose 的三条）。台账 `L` = `.superpowers/sdd/M8-P7b-deploy/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P7`（P7a–P7c 共用，不改）。
- 对外发布（`:5`）：“对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。”负责人 2026-12-12（`:462`、`:483`、`:485`，§15 B4）：不建、不请人建 Environment，不打标签、不建发布（含草稿）、不推镜像、不做来源证明。
- 演练（`:329`）：“一个 e2e 配置 `test:release-drill` …… 不进默认 CI”；恢复（`:328`）：“**先以 `webhook.delivery_enabled=false` 起** …… 核对数据、需要时改掉或停用指向生产的 Webhook，再打开。”
- 配置参考（`:322`）：“`server/configs/config.yaml` 就是全部配置项与默认值的清单。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`；负责人 2026-12-13 对 Q1）：不改 CI 的预算、超时或作业结构（`ci.yml` 不动，e2e 维持 C4），要动就写成负责人的问题；**compose 的三条与演练在 P7b 不上 GitHub，只在本机的检查点跑；P8 硬性要求 compose 的三条（K14 两版、compose 的备份与恢复）与演练各在 Linux runner 上以发布物跑通至少一次，机制等 P7c 定（三条都要是主控按 re-122 m6 定的）**；**不做对外的发布动作**：不打标签、不建发布（含草稿）、不推镜像、不做来源证明、不改仓库设置，不运行 `release.yml`、不 `gh workflow run`；新的第三方依赖而设计没有预先许可的写成负责人的问题（本段没有，spec R3）；会让用户看得见的行为改变写成负责人的问题（本段没有：文档、测试与工具）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；合并用 `--no-ff`；**一次只跑一套起容器的检查**，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`），不起停 Docker Desktop，**本机的 `postgres:18.7`（ID `64c8b0d31e4a`）与 distroless（ID `8ce6dd87e982`）不删**；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；文件超过 400 行先拆再加（例外：README 是文档、不拆，目标 ≤ 460 行、过 480 停，spec R2；设计、`tools/keywords.json` 同 P7a）；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`（本段没有 WebKit 的配置）；代码与测试的注释引“M8 P7b spec §…”“M8 P7b spec R…”；`cp1-quick.sh` 的范围列表与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核（P5–P7a 的教训）；结构性的守卫进仓库与 CI，不只在台账里（P7a 整审 I2）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：Go（T3）的守卫今天是绿的（`draft-config-keys`：103 个键三处相同），以变异证它们会红；工具（T4、T12）样本先行、留 RED（占位的判法让样本全红），再写判法、GREEN，真文件在 README 写好之前 RED；compose 的三条与演练（T6–T11）测的是已有的行为（P7a 的 compose 与镜像、P2c/P2d 的投递、M5 的清理、README），没有 RED，**以 spec 点名的变异证每一句断言会红**，每条一套容器；产品代码的变异只在本机、跑完由 `mutate.py` 还原、再 `make build` 或重建镜像。**只有竞态才能杀死的变异不算**；变异写明的失败处要是它真正先红的那一句（死在前一步的不算，re-121 I1、m2）。每个提交都绿（spec §2.13）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…`、`draft2-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **容器**：本段自己的容器、网络与 compose 项目一律带 `nerve-p7b-` 前缀（`nerve-p7b-compose-*`、`nerve-p7b-drill-*`、`nerve-p7b-probe-*`），夹具与脚本只删自己的、删完数为 0；每套之前 `python3 L/wait-containers.py`（它只等 testcontainers 的标签：compose 的项目另数 `nerve-p7b-compose-` 为 0）；不 `docker pull` 别的镜像（compose 的 Postgres 与 distroless 本机都在）。
- **环境变量**：被测的程序 `NERVE_RELEASE_PROGRAM`（默认 `bin/nerve`）、镜像 `NERVE_RELEASE_IMAGE`（默认 `nerve:<NERVE_VERSION>-<本机架构>`）、原件 `NERVE_DRILL_EVIDENCE`（必给）——“不给即失败”与默认值都在夹具里，不在模块顶层或配置里（`--list` 不要它们）。
- **对外的请求**：没有（不登录登记处、不调 GitHub 的写接口）。
- **回归的边界**：既有断言不改，除了 spec §2.14 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。产品代码不改；T3 的守卫今天若红，只补 `config.yaml` 一行或 `LogValue` 一项，要改别的即停。
- **范围**：只动各 Task 列的文件；`deploy/`、`.github/`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum`、`tools/keywords.json`、`web/` 不动；`package.json` 只有 `e2e/package.json` 加两行脚本。快核十九项（spec §2.13）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（e2e 与演练只用 `127.0.0.1`）；Docker Hub 的限流报主控（§15 B6）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/build/ci/docs(M8/P7)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并、不触发工作流。

## Review Focus

1. **照 README 真的走得通，且说得清谁跑了哪一条**（T4、T6、T7、T9、T10；re-121 I5，re-122 重要 1、重要 2、m7）：README 安装小节的命令与安装之后的三样核对由 K14 的夹具依次核、照着执行（密钥先 `chmod 600` 再 `sudo chown`，Linux 上照 README 的两行与次序跑；`openssl genpkey` 由 `DD` 守、夹具以 Node 生成同格式的密钥）；单个程序与两个角色的备份与恢复（`single-backup` 块）由演练依次核；compose 的备份与恢复（`compose-backup` 块，`--volumes-from`、不写卷名）由 `compose-backup-restore` **逐字**执行；没人跑的代码块标 `unrun` 并列进发布说明。这份对照在仓库里：`DD` 的 D6 与它的表。钉：`t4-mut-d2-*`、`t6-mut-readme`、`t10-mut-readme`、`t10-mut-d5-*`、`t10-mut-d6-*`、`t12-mut-unrun`、compose 的三条。
2. **配置参考不走散**（T3、T4）：结构体 = `config.yaml` = 启动日志（Go）、README 的表 = `config.yaml`（Node）、compose 注释里的 README 条目名在 README 里（D3），都在 CI。钉：`t3-mut-yaml-key`、`-yaml-extra`、`-log-key`、`t4-mut-d1-*`、`t4-mut-d3-ref`。
3. **恢复出的实例不向生产投递**（T9，re-101 I9、re-121 I1）：起之前恢复出的库里那一行在；以 `false` 起；排着的那一个不发；关着时写不排（River 里没有新的 `webhook.drain`）、ping 409；打开之后新事件照投、以原密钥验签。钉：`t9-mut-restore-on`（第 4 步）、`-drain-on`（第 5 步）、`-enqueue-off`（第 6 步）、`-no-reopen`（第 10 步）。
4. **备份的次序、清理与基数**（T9、T10，M5-M8-03、re-121 I2、m1）：先库后文件、清理不删仍被引用的对象、清理真跑了；X 带起的那一次投递计入 `n`；读回之前原服务器与原目录已不在。钉：`t9-mut-order`（第 8 步）、`-cleanup-refs`、`-no-age`（第 7 步）、`t10-mut-skip-files`。
5. **换了密钥**（T11）：`secret_available` 在列与取里就显示、投递停用为 `secret_unavailable`、换密钥即恢复。钉：`t11-mut-available`、`-no-disable`、`-reenable`。
6. **部署的核对是真的**（T3、T8，M2-3、M4-03）：服务角色的权限、库重启之后 River 的周期回来（至少两行）、compose 的 locale 上的折叠与中英文搜索、连接参数（`pg_settings.source` 的对照）。钉：`t8-mut-*`、`t3-mut-pool-jit`。
7. **对等与名单**（T6、T7、T8、T11）：T6 的提交上 K14 是“缺页面版”、T7 进 `pairs`、两版在两个文件调同一个 `expectInstalled`；K15 归命令行、没有 `until`；`m5-slow` 只取 F1。钉：`t7-mut-page-import`、快核 `parity`、`release-lists`。
8. **P8 能以发布物跑**（T6、T8；负责人 Q1 的条件）：程序与镜像经环境变量、默认值在夹具里；本段的 `extra-release.sh` 走默认。
9. **没有任何对外的发布动作，CI 不动**（全段）：`.github/`、`deploy/` 不变（快核 `ci-scope`、`deploy-scope`）；检查运行照 `rb-expected.py` 等、制品数 0。
10. **余量**（T2、mid、T11、CI）：本段只在第 0 路与 web 各加几秒；e2e 0。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| `config.yaml` 列出结构体的每个键、不多 | `t3-go` | `t3-mut-yaml-key`（删 `  offset: 0s`）→ “`clock.offset` … not in config.yaml”；`t3-mut-yaml-extra`（`log:` 下加 `  color: false`）→ 另一个方向 | `server/configs/config.yaml` 的 `  offset: 0s`（起草核过 1 处）与 `log:` 下一行（T3 当场核） | T3 |
| 启动日志记下每个键（秘密记 `_set`） | `t3-go` | `t3-mut-log-key`（删 `slog.Duration("offset", c.Clock.Offset)`）→ 日志那一格点名 `clock.offset` | `config.go` 的那一项（起草核过 1 处） | T3 |
| 库与角色级的设置盖不住连接参数 | `t3-pool` | `t3-mut-pool-jit`（删 `pc.ConnConfig.RuntimeParams["jit"] = "off"`）→ 新格的 `jit`（`on`、`database`） | `pool.go:35`（起草核过 1 处） | T3 |
| README 的配置参考表 = `config.yaml` | `t4-deploy-docs`、`t4-deploy-docs-self` | `t4-mut-d1-missing`（README 表删 `` `addr_file` ``）→ D1 点名 `server.addr_file`；`t4-mut-d1-bucket`（组展开不判“恰两个键”）→ 样本 | README 的那一格；`DD` 的判断（T4 当场核） | T4 |
| README 的安装步骤依次（每条第一处）= compose、`Dockerfile`；密钥先 600 后 `chown`；每处 `up` 带 `-d --wait` | 同上 | `t4-mut-d2-uid`（`1000:1000`）、`-wait`（第 4 步那一块的 `--wait`）、`-order`（终端那一行 `users create` 挪到 `up` 之前）、`-keyorder`（`chmod 600` 与 `sudo chown` 对调）、`-env`（compose 加 `${NERVE_X:?x}`）、`-check`（删 `pg_database` 一行）→ D2 各点名；`t4-mut-self`（D2 恒过）→ 样本 | README 与 compose 的那一处（T4 当场核；`-wait` 的锚取第 4 步那一块连同前一行） | T4 |
| compose 与 `Dockerfile` 注释里的 README 条目名在 README 里 | 同上 | `t4-mut-d3-ref`（compose 的 `README“停机”` 改 `README“停止”`）、`-d3-dockerfile`（`Dockerfile:5` 的 `README“维护”` 改 `README“维修”`）→ D3 点名 | compose 的那一行（起草核过 `README“` 5 处，`draft2-anchors`）、`Dockerfile:5`（1 处） | T4 |
| 原有的 24 条逐行未改 | `t4-readme-moved`、`t5-readme-moved` | 起草的 `draft2-readme-moved-neg`（删一行即红） | — | T4、T5 |
| 照 README 在 compose 上从空库到登录、建工作区（两版、同一个断言） | `t7-release-compose`、`t7-parity` | `t6-mut-readme`（同 `t4-mut-d2-wait` 的锚）→ 夹具的 README 一步；`t6-mut-compose-migrate`（`migrate` 的 `command` 改 `["version"]`）→ `up --wait` 或 `users create`；`t6-mut-assert-role`（20 改 15）→ 断言；`t6-mut-assert-locale`（locale 写死 `en_US.utf8`）→ 安装之后核对的 `pg_database` 一句；`t7-mut-page-import` → `tools/parity.mjs`；`t7-mut-onboarding`（页面版跳过建工作区）→ 断言的工作区一句 | 各自那一行（T6、T7 当场核） | T6、T7 |
| 服务角色的权限、库重启之后 River 的周期回来、compose 的 locale 与折叠、中英文搜索；（修复轮 A，整审 I2）停库过 River 的领导租约之后领导重新当选、库停着时起 nerve 而 River 在库起来之后起来 | `t8-release-drill-checks`；修复轮 A `fxa-release-drill` | `t8-mut-grants-maintain` → `REINDEX`；`-grants-goose` → `/readyz`；`-locale`（`--locale=C`）→ locale 一句（标签一句也必红）；`-cleanup-interval`（`1h`）→ “至少两行”（修复轮 A 之后 received 1：重新当选时启动的那一次，`fxa-mut-cleanup-interval`）；`fxa-mut-retry-once`（`server/internal/platform/jobs/jobs.go` 的重试只试一次）→ 第 5 步“库起来之后建的清理有一行完成”；`fxc-mut-short-outage`（停库 20 秒改 3 秒，限定复审 N3）→ 第 2 步“过了租约、领导重新当选” | `deploy/runtime-grants.sql` 的两处、夹具的两处（T8 当场核）；`jobs.go` 的 `case <-time.After(wait):`（修复轮 A 核过 1 处） | T8 |
| K15 第 1、2 句（spec §2.9 的表） | `t9-release-drill-k15` | `t9-mut-restore-on` → 第 4 步的日志；`-order` → 第 4 步起之前“X 的对象在新目录里”一句（修复轮 A 加的前提，整审 M6；T9 时红在第 8 步，`fxa-mut-order`）；`-drain-on`（`WH/module.go` 的 `Enabled: d.DeliveryEnabled, RetryDelays` 与 `Enabled: d.DeliveryEnabled})` 都改 `Enabled: true`）→ 第 5 步；`-enqueue-off`（`enqueue_deliveries.go:38` 的 `if !enabled {`）→ 第 6 步的 `webhook.drain` 一句；`-no-reopen` → 第 10 步；`-other-key` → 第 8 步的 `secret_available`；`-verify-secret`（测试一侧）→ 第 10 步的验签；`-cleanup-refs`（`cleanup_inventory.go:46` 的 `&& !references[object.Key]`）、`-no-age` → 第 7 步 | 四处产品锚起草核过各 1 处（`draft-anchors`、`draft2-anchors`）；夹具与测试的六处 T9 当场核 | T9 |
| README 里 compose 的备份与恢复逐字做得通；块里不写卷名、镜像是 compose 的；部署一节每个代码块有人跑或标 `unrun` | `t10-release-compose`、`t10-deploy-docs` | `t10-mut-readme`（README 删解回文件的一行）→ 夹具的 README 一步；`-skip-files` → 第 5 步的附件字节；`-restore-on` → 第 4 步的日志；`-db-first` → 第 4 步的 `pg_restore`；`-d5-volume`（`--volumes-from` 改 `-v nerve_files:…`）、`-d5-image`（镜像改 `postgres:18`）→ D5；`-d6-unrun`（删一行 `unrun`）、`-d6-runner`（`EF/drill.ts` 里 `single-backup` 改名）→ D6；修复轮 B（整审 M4：关投递是 README 写 `compose.override.yaml` 的一行，夹具逐字执行）：`fxb-mut-restore-off`（夹具不执行那一行，接替 `-restore-on`）→ 第 4 步的日志、`fxb-mut-d5-off`（README 删那一行）→ D5 | README 的几行、夹具的三处、`EF/drill.ts` 的那一处（T10 当场核） | T10 |
| K15 第 3 句 | `t11-release-drill` | `t11-mut-available`（`views.go:36` 的 `w.SecretAvailable(d.Sealer.KeyID())` 改 `true`）→ 第 1 步；`-no-disable`（`drain_attempt.go:110` 不停用）→ 第 2 步；`-reenable`（换密钥不重新启用）→ 第 3 步 | 前两处起草核过各 1 处；第三处 T11 当场核 | T11 |
| 发布说明在、七节齐、没有相对链接、第 6 节含每个 `unrun` | `t12-deploy-docs` | `t12-mut-heading`（删 `## 已知限制`）、`-version`（`Makefile` 的默认改 `0.2.0-dev`）、`-relative`（加一个指向 `../../README.md` 的相对链接）、`-unrun`（第 6 节删一个 `unrun` 的名字）→ D4 | 说明与 `Makefile` 的那一行 | T12 |

T1、T2、T5、T13 不另加性质一级的守卫：T5 的 README 由 `DD` 的 D1（表）、`doc-links` 与 `readme-moved` 守、每行字节是实测；T13 是文档。变异的命令：Go `cd server && go test -count=1 -run '<名>' <包>`；工具 `node tools/deploy-docs.mjs`（期望 exit 1、输出里那一条；自检的变异加 `--self-check`）；对等 `node tools/parity.mjs`；compose 的三条 `sh -c 'cd e2e && NERVE_VERSION=0.0.0-local.1 pnpm exec playwright test --config=playwright.release-compose.config.ts <文件>'`（之前 `make dist VERSION=0.0.0-local.1 && make image ARCH=arm64 VERSION=0.0.0-local.1`；镜像走默认 `nerve:0.0.0-local.1-arm64`；改 compose 的变异不必重建镜像）；演练 `sh -c 'make build && cd e2e && NERVE_DRILL_EVIDENCE=$PWD/../.superpowers/sdd/M8-P7b-deploy/<标签>-evidence pnpm exec playwright test --config=playwright.release-drill.config.ts <文件>'`（程序走默认 `bin/nerve`；产品代码的变异之后 `make build` 还原）。表里多数的锚在本段新写的代码里，由实现代理在写完之后当场以 `/usr/bin/grep -cF` 核为恰一处、写台账；已有文件的锚起草已核（`draft-anchors`、`draft2-anchors`；`Dockerfile:5` 的 `README“维护”` 恰一处；README 的 `chmod 600 nerve-jwt.pem` 在 T4 之后不再恰一处，那个锚作废）；实施时锚不再恰一处即停下报告。

## Tasks

13 个 Task（设计估约 10 个，`D:460`；T1 是 P7a 交来的，T10 是预检 re-121 I5 加的）。检查点 0、分支 CI 1、mid 由主控做，不另算 Task；T13 的 Step 4–5 是主控的。

### T1 P7a 的回填与本段阶段记录的骨架（spec §2.1）

**Files**（5 个）：Modify：`SR7a`（`docs/v0/M8-open-release/reviews/P7a-release-review.md`）、`docs/v0/M8-open-release/specs/P7a-release.md`、`docs/v0/M8-open-release/plans/P7a-release.md`、`D`（`:526`）；Create：`SR`（`docs/v0/M8-open-release/reviews/P7b-deploy-review.md`）。

- [ ] **Step 1 重核**：`git rev-parse HEAD 2c85c912 2c85c912^1 2c85c912^2 c0255588 42277942`；`t1-p7a-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7a-integration-20261213` 的文件数，对 4222 与 manifest 的 sha256）；`t1-p7a-numbers`（台账脚本 `L/t1-p7a-numbers.py`：`A/ci-cifin`、`ci-cifin-rb`、`ci-main`、`ci-main-rb` 的 `summary.txt` 与 `jobs.json`——各作业的结论、HEAD、映像、秒数，bootstrap 逐个日志以 `/usr/bin/grep -H` 读，e2e 的 passed，检查运行的两个 `check` 与冒烟的 `all: ok`、`page`、`labels`、`licenses` 几行；`A/cifin-wait.log`、`cifin-rb-wait.log` 的制品数与同一提交上的运行；`A/progress.md` 末尾五条；`A/cp1-base-ff.log` 在）。与 spec §2.1 不符以原件为准、写台账。
- [ ] **Step 2 回填**：spec §2.1 第 1–3 项（`wc -l D` 前后相同）；P7a spec §4 逐条对 `SR7a` 核了再勾（每条带出处；A14 的例外引 `SR7a` §9.4），核的过程一条一行写台账。
- [ ] **Step 3 骨架与检查**：第 4 项；`t1-doc-links`（`python3 L/doc-links.py`）、`t1-tables`（`python3 L/t12-tables.py` 改到的五份）、`t1-design-lines`；提交 `docs(M8/P7): P7a 的收尾回填——最终分支 CI 与检查运行（9.4 末，Firefox 比较引 cp1-base-ff.log）、合并 2c85c912、main CI 49024631433 与 main 上的检查运行 49024631417（完成标记，制品数 0）、归档（9.5）；P7a spec 的 A1–A14 勾上（A14 带本机 Firefox 的环境例外）、spec 与 plan 完成；设计 §14 的 P7a 一行完成；P7b 阶段记录的骨架`。

### T2 基线（spec §2.2；只出台账，之后主控做检查点 0）

**Files**：无（台账；`L/t2-locale-probe.sh` 是台账脚本）。

- [ ] **Step 1**：`t2-default-list`（末行写进 `L/t2-default-total.txt`）、`t2-m5slow-list`（末行写进 `L/t2-m5slow-total.txt`，应为 “Total: 2 tests in 1 file”）、`t2-m8pages-list`（末行写进 `L/t2-m8pages-total.txt`，应为 “Total: 48 tests in 8 files”，re-122 m2）、`t2-tools`、`t2-docker`、`t2-kept-images`、`t2-readme`、`t2-readme-moved`（76 行、24 条）、`t2-lint-web`。
- [ ] **Step 2 locale 的探针**：写 `L/t2-locale-probe.sh`（spec §2.2：比行为的几项，`datctype` 等只记；`trap` 只删 `nerve-p7b-probe-<随机>-*`）；`wait-containers`；`t2-locale-probe`。行为的几项不同即停、报告（spec §7 有条件的一问）。
- [ ] **Step 3**：`t2-margin-dry`（与 `draft-margin-dry` 逐字节相同）；`t2-rb-paths`（`RB` 的 `paths` 对本 plan 列的全部文件：恰 `Makefile` 在内）。写台账，不提交。

### 检查点 0（主控，T2 之后）

- [ ] `sh L/gates.sh cp0`；`bash L/cp1-quick.sh cp0q` 只作底（多数名单还没写，红是预期的，不算）。

### T3 配置参考的守卫与连接参数的一格（spec §2.3）

**Files**（2 个，至多 4 个）：Create：`server/configs/reference_test.go`；Modify：`SV/platform/postgres/pool_test.go`；只在守卫今天红时：`server/configs/config.yaml`、`SV/platform/config/config.go`（各一项，写台账）。

- [ ] **Step 1**：两格（spec §2.3）；`t3-go`（`cd server && go test -count=1 -run '^(TestConfigYAMLListsEveryKey|TestStartupLogNamesEveryKey)$' -v ./configs/`：今天应过，与 `draft-config-keys` 的 103 个相同；红即照 spec 补并写台账）。
- [ ] **Step 2**：连接参数一格（`ALTER DATABASE <本测试的库> SET jit = on`、`ALTER ROLE <登录角色> IN DATABASE <本测试的库> SET plan_cache_mode = force_generic_plan`；对照读不经池的连接的 `setting` 与 `source`：`on`/`database`、`force_generic_plan`/`database user`；断言池的两条：`off`、`force_custom_plan`、`client`）；`t3-pool`（`cd server && go test -count=1 -run '^TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings$' -v ./internal/platform/postgres/`，一套容器）；`t3-lint-go`；`t3-shard`（两个包都在第 0 路，`tools/go-test-shard.sh` 的分法；写台账）；`t3-server-files`（`git diff --name-status 2c85c912b5d98fcb50f022f179e911fa879752f3..HEAD -- server api | sort` 提交之后写进 `L/t3-server-files.txt`）。
- [ ] **Step 3 变异**：`t3-mut-yaml-key`、`-yaml-extra`、`-log-key`、`-pool-jit`。
- [ ] **Step 4**：提交 `test(M8/P7): 配置参考的守卫——结构体、config.yaml 与启动日志的键三处相同（秘密记 _set），P7c 加键时缺哪一处即红（M5-M8-02）；连接参数在库与角色级的设置之下仍是 jit=off、plan_cache_mode=force_custom_plan，以 pg_settings.source 对照（database、database user 对 client，两条连接读回，M4-03）`。

### T4 README 的安装与配置参考、`tools/deploy-docs.mjs`（spec §2.4）

**Files**（5 个）：Create：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`；Modify：`README.md`、`Makefile`（`lint-web` 两行与说明）、`knip.jsonc`（`entry` 与注释）。

- [ ] **Step 1 样本先行**：`deploy-docs-samples.mjs`（D1、D2、D3 每条至少一过一不过，D2 另含 spec §2.4 列的六种不过——含“`chown` 在 `chmod 600` 之前”与“`users create` 在 `up` 之前一处、之后又一处”；“依次”取每条第一处出现的位置，起草的探针 `draft3-d2-first` 是这个读法的参照；消息点名）与判法的占位；`t4-red-self`（`--self-check` 全红）；写判法；`t4-deploy-docs-self`。
- [ ] **Step 2 真文件**：`t4-red-real`（今天的 README 没有标记：exit 2、点名）；README 重排（spec §2.4：引言含支持的部署与连接池代理一句、六个小节、原有 24 条逐行不改进“运维”、安装两小节含三样核对、密钥先 `chmod 600` 再 `sudo chown`、配置参考 17 行与 `config.yaml` 的标签地址）；`t4-deploy-docs`；`t4-readme-moved`（`python3 -I L/readme-moved.py 2c85c912b5d98fcb50f022f179e911fa879752f3`）；`t4-readme-lines`。
- [ ] **Step 3 接线**：`Makefile`、`knip.jsonc`；`t4-lint-web`、`t4-knip`、`t4-doc-links`；`t4-makefile-lines`、`t4-knip-lines`（`git diff -U0 2c85c912b5d98fcb50f022f179e911fa879752f3..HEAD -- Makefile` 与 `-- knip.jsonc` 的 +/- 行，提交之后写进 `L/t4-makefile-lines.txt`、`L/t4-knip-lines.txt`）。
- [ ] **Step 4 变异**：`t4-mut-d1-missing`、`-d1-bucket`、`-d2-uid`、`-d2-wait`、`-d2-order`（挪的是终端那一行，带 `-T` 的留着）、`-d2-keyorder`、`-d2-env`、`-d2-check`、`-d3-ref`、`-d3-dockerfile`（改 compose 与 `Dockerfile` 的三个只在本机、`mutate.py` 还原；不提交它们）、`-self`。
- [ ] **Step 5**：提交 `docs(M8/P7): README 的“部署”改为照着做的步骤——安装（示例 compose：密钥先 chmod 600 再 sudo chown 65532、.env 的口令、up -d --wait、run --rm -T users create、安装之后读 pg_database 等三样核对；单个程序与 systemd 单元的样例）与一张按节的配置参考，原有的 24 条规则逐行不改留作“运维”；tools/deploy-docs.mjs 在 make lint-web 里依次（每条第一处）核安装步骤对 compose 与 Dockerfile、配置参考的表对 config.yaml、compose 与 Dockerfile 注释里的 README 条目名`。

### T5 README 的升级与运维（spec §2.5）

**Files**（1 个）：Modify：`README.md`。探针 `t5-growth` 经 `mutate.py` 临时改 `EF/test.ts`、跑完还原，不提交。

- [ ] **Step 1 探针**：`wait-containers`；`t5-growth`（spec §2.5：分组计数，复制进同形表到 5 万行以上量每行字节、删表；`--workers=1 --project=chromium` 两条故事；之前 `make build`）；每行字节与假设分档的一年三档写台账。
- [ ] **Step 2 文档**：“升级”（含 `nerve migrate down` 一句）与“运维”的四条（单进程、Webhook 的出站、签名密钥与 Webhook——在那一条末尾另加一段、原有的行不改、通知表）；`t5-doc-links`、`t5-deploy-docs`、`t5-readme-moved`、`t5-readme-lines`（过 480 停）。
- [ ] **Step 3**：提交 `docs(M8/P7): README 的升级（先备份、换镜像或程序、migrate up、刷新网页，不支持降级，migrate down 是开发用的）与运维的四条——只支持一个进程、Webhook 的出站与 allow_cidrs 放行的后果（M4-02）、签名密钥对 Webhook 的后果、通知表不设保留期与增长的估计（M7-M8-01.1：每行字节照 P3a 的量法实测，可通知的写与收件人数是分档的假设）`。

### 分支 CI 1（主控，T5 之后）

- [ ] 推送准确的 HEAD（分支第一次推送；`rb-expected.py 2c85c912b5d98fcb50f022f179e911fa879752f3 <HEAD>` 必为 yes——T4 的 `Makefile`），`sh L/wait-run.sh codex/m8-p7b <全 SHA>`、`sh L/wait-run.sh codex/m8-p7b <全 SHA> release-build.yml`；`ci1-fetch`、`ci1-rb-fetch`。核：七个作业全绿、e2e 640 条、web (1) 的 Lint 里 `deploy-docs` 两行、server (0) 里 `server/configs` 与 `platform/postgres` 的新格；检查运行两个 `check` 绿、制品数 0。`SR` §5 记；`p7b-margin.py` 以实测重算；红了先查根因。

### T6 K14 的夹具与接口版（spec §2.6）

**Files**（8 个，至多 9 个）：Create：`EF/compose.ts`（只导出 `composeTest`，T10 要的助手到 T10 再导出，re-122 m8 ①；超 400 行时另拆 `EF/compose-project.ts`）、`EA/deployment.ts`、`ES/release/k14-compose-install-api.spec.ts`、`E/playwright.release-compose.config.ts`；Modify：`E/playwright.config.ts`、`E/package.json`、`tools/parity-read.mjs`（`:25` 的 `READ` 加 `composeTest`，117 列、仍一行）、`TP`（K14 改 `lacks: ["page"]`、`why` 照实，re-121 I3）。

- [ ] **Step 1**：读 `EF/deployment.ts`、`EF/db.ts`、`EA/workspace.ts`、`EA/identity.ts`、`EF/auth.ts`、`EF/api.ts`、`deploy/compose.yaml` 与 `deploy/smoke.sh:350-365`；写夹具（镜像的默认与“不给即失败”在夹具里；项目目录里放一份仓库的 compose，compose 调用只经一个包装：工作目录是项目目录、总带 `-p nerve-p7b-compose-…`、设 `COMPOSE_PROJECT_NAME`，`down -v` 之前核前缀；README 约束按每条第一处的依次；Linux 且 `sudo -n true` 时从 README 取 `chmod 600` 与 `sudo chown` 两行照次序跑，否则 `chmod 600` 再 0644；`installed.db` 是 `Pick<Database, "query">`、比的列写成文本或整数）、断言、故事、配置与 `TP` 的 K14；`t6-types`（`pnpm --filter @nerve/e2e run check:types`）、`t6-list`（新配置 `--list`，不带任何 `NERVE_RELEASE_*`：1 条）、`t6-default-list`（与 `L/t2-default-total.txt` 相同）、`t6-m8pages-list`（与 `L/t2-m8pages-total.txt` 相同；顶层 `testIgnore` 那一处不能省）、`t6-parity`（K14 `lacks: ["page"]` 与实际相符）。
- [ ] **Step 2 跑**：`t6-dist`、`t6-image`（`make dist VERSION=0.0.0-local.1`、`make image ARCH=arm64 VERSION=0.0.0-local.1`）；`wait-containers`；`t6-k14-api`（`NERVE_VERSION=0.0.0-local.1`，镜像走默认）；之后数这个项目留下的容器、卷、网络为 0（`t6-left`）。
- [ ] **Step 3 变异**：`t6-mut-readme`、`-compose-migrate`、`-assert-role`、`-assert-locale`（各一套容器，之后各数 0）。
- [ ] **Step 4**：`t6-lint-web`、`t6-knip`；提交 `test(M8/P7): K14 (API)——照 README 的安装步骤与安装之后的三样核对在示例 compose 上从空库起（本机建的镜像经 NERVE_RELEASE_IMAGE，默认 nerve:<NERVE_VERSION>-<架构>；Linux 上照 README 先 chmod 600 再 sudo -n chown；.env 的口令、up -d --wait、run --rm -T users create），经接口登录、建工作区；compose 不加 override、每次调用都带 -p nerve-p7b-compose-…，库经 docker compose exec 的 psql 读；expectInstalled 核账户、工作区、成员、locale 与迁移；新配置 test:release-compose，不进默认套件；登记里 K14 改为只缺页面版`。

### T7 K14 的页面版与成对（spec §2.7）

**Files**（2 个）：Create：`ES/release/k14-compose-install-page.spec.ts`；Modify：`TP`。

- [ ] **Step 1**：页面版；`TP` 的 K14 进 `pairs`；`t7-types`、`t7-list`（2 条）、`t7-m8pages-list`（仍与 `L/t2-m8pages-total.txt` 相同）、`t7-parity`。
- [ ] **Step 2**：`wait-containers`；`t7-release-compose`（两条，chromium）；`t7-mut-page-import`、`-onboarding`。
- [ ] **Step 3**：`t7-lint-web`；提交 `test(M8/P7): K14 (page)——照 README 起的 compose 上，人在浏览器里登录、走新手引导建第一个工作区，没有失败的请求与 CSP 违规；与接口版共用 expectInstalled，K14 进 pairs（17 对）`。

### mid（主控，T7 之后）

- [ ] `sh L/gates.sh mid`、`sh L/extra-release.sh mid`（`release-drill` 的配置还没有，那一步跳过）；`python3 -I L/p7b-margin.py` 以本机的增量重算。（实施：`mid-release-compose` 红在 K14 夹具的项目目录——Docker Desktop 的文件共享看不见被删了重建的 `e2e/test-results` 下新的名字；T6 的修复 `694b8840` 把它挪到 `os.tmpdir()`，之后 `mid2-` 过。）

### T8 演练的夹具与部署核对（spec §2.8）

**Files**（8 个）：Create：`EF/drill-postgres.ts`、`EF/drill.ts`、`ED/deployment-checks.spec.ts`、`E/playwright.release-drill.config.ts`；Modify：`E/package.json`、`E/playwright.m5-slow.config.ts`（`testMatch`，re-121 I4）、`EF/server.ts`（`NerveOptions.program`）、`tools/parity-read.mjs`（`READ` 加 `drillTest`：那一行到 130 列，oxfmt 拆成一项一行，347 → 356 行，`draft3-read-oxfmt`；`:28-29` 的注释照实，re-122 m3）。

- [ ] **Step 1**：读 `deploy/runtime-grants.sql`、README“运维”的“迁移”与“数据库的 locale”两条、`server/internal/bootstrap/runtime_role_test.go`、`EF/server.ts`、`EF/host-port.ts`、`global-setup.ts`；`t8-server-readers`（`git grep -n 'runNerve\|startNerve' -- e2e` 改前改后，写台账：已有的调用一处不改）；写两个夹具（各 ≤ 400 行；程序 `NERVE_RELEASE_PROGRAM` 的默认与原件目录的“不给即失败”在夹具里；`stop()`、`start()` 用 `docker stop`、`docker start`；自建一个合 `Database` 接口的对象、不改 `EF/db.ts`；全局对象的恢复不带 `ON_ERROR_STOP`、恰一条 `role "postgres" already exists`）与配置；部署核对第 2 步是“库起来之后 30 秒内至少两行”，不量相隔（re-122 m4）；`t8-types`、`t8-list`（不带 `NERVE_DRILL_EVIDENCE`：1 条）、`t8-m5slow-list`（与 `L/t2-m5slow-total.txt` 相同）、`t8-default-list`、`t8-parity`（`drillTest` 进 `READ` 之后过）。
- [ ] **Step 2 跑**：`make build`；`wait-containers`；`t8-release-drill-checks`（`NERVE_DRILL_EVIDENCE=L/t8-evidence`，程序走默认）；`t8-left`（`nerve-p7b-drill-*` 为 0）。
- [ ] **Step 3 变异**：`t8-mut-grants-maintain`、`-grants-goose`、`-locale`、`-cleanup-interval`（各一套容器）；`t8-package-lines`（`e2e/package.json` 的 +/- 行，写进 `L/t8-package-lines.txt`）。
- [ ] **Step 4**：`t8-lint-web`、`t8-knip`；提交 `test(M8/P7): 演练的夹具与部署核对——照 compose 的 Postgres（按摘要、C.UTF-8），README 的两个角色（迁移的所有者不是超级用户、服务角色照 runtime-grants.sql）；程序经 NERVE_RELEASE_PROGRAM（默认 bin/nerve，P8 给发布的 linux 程序）；服务角色下 /readyz、完成的清理任务与 REINDEX CONCURRENTLY river_job_pkey，库停了再起之后 River 的周期回来（M2-3），locale、标签的折叠与中英文搜索（M4-03）；新配置 test:release-drill，原件写进 NERVE_DRILL_EVIDENCE；m5-slow 只取 F1`。

### T9 K15：备份与恢复（spec §2.9）

**Files**（4 个）：Create：`ED/k15-backup-restore.spec.ts`、`EA/backup.ts`；Modify：`README.md`（“备份与恢复”的通用与单个程序的部分，`single-backup` 标记）、`EF/drill.ts`（核 `single-backup` 块）。可改：`EF/drill-postgres.ts`（备份与恢复的步骤照跑通的实情，写台账）。

- [ ] **Step 1**：故事的十步（spec §2.9 的表：时刻取库的钟 `t_B`；第 2 步等链收尾；第 3 步的 X、`n`、删 A 的容器与改名 A 的目录、“停 A 时还没到 `next_attempt_at`”；第 4 步起之前核那一行；第 5 步等到 B 上第一行完成的 `webhook.relink` 与到期的较晚者再加 20 秒；第 6 步先断言 `webhook.drain` 一句；第 7 步清理在读回之前；第 8 步列出附件与不变式、`secret_available`）；恢复出的 `river_leader`、`river_job` 行记进台账（`SR` 用，re-122 o1、o2）；`t9-types`、`t9-list`（2 条）、`t9-parity`；`make build`、`wait-containers`；`t9-release-drill-k15`（`NERVE_DRILL_EVIDENCE=L/t9-evidence`）。
- [ ] **Step 2 README**：“备份与恢复”照演练跑通的命令逐条写（spec §2.9：单个程序的命令在 `single-backup` 标记之间；密钥 `sudo cp -p`；全局对象的那一条错误与口令、关着起来时排着的投递在当选之后的第一次补链丢弃、不补投、谁能改指向生产的 Webhook）；`EF/drill.ts` 加一步：核 `single-backup` 块里它执行的命令依次都在（re-122 m7 ②）；`t9-doc-links`、`t9-deploy-docs`、`t9-readme-moved`、`t9-readme-lines`。
- [ ] **Step 3 变异**：spec §2.9 表里的九个（`t9-mut-restore-on`、`-order`、`-drain-on`、`-enqueue-off`、`-no-reopen`、`-other-key`、`-verify-secret`、`-cleanup-refs`、`-no-age`），各一套容器；产品的三个之后 `make build`；每个写明它红在哪一步的哪一句，与表不同即停下报告。
- [ ] **Step 4**：`t9-lint-web`；提交 `test(M8/P7): K15 的备份与恢复——库（全局对象与 pg_dump -Fc）、文件与密钥备份，原服务器与原目录拿走之后恢复到新的服务器、新目录；起之前恢复出的库里排着的那一行在，以 webhook.delivery_enabled=false 起：它没有发出、写不排（River 里没有新的 webhook.drain）、ping 409；清理删掉备份之后上传的对象、不删仍被引用的；PAT、工作项、列出的附件与字节、中英文搜索读得回；打开之后新事件与 ping 以原密钥验签；README 的“备份与恢复”照演练跑通的命令写`。

### T10 compose 的备份与恢复与“谁跑哪一条”（spec §2.10；re-121 I5，re-122 重要 1、m6、m7）

**Files**（4 个，至多 6 个；实施 7 个、两个提交：拆读的模块 `9ec7c00c` 新建 `tools/deploy-docs-read.mjs`（T4 之后主控的裁定），T10 本身另拆 `EF/compose-project.ts`（spec §2.6 的“超了照职责拆”），主控接受）：Create：`ES/release/compose-backup-restore.spec.ts`；Modify：`README.md`（`compose-backup` 标记与块、没人跑的代码块前的 `unrun` 行）、`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`（D5、D6）。可改：`EF/compose.ts` 或 `EF/compose-project.ts`（第二个项目、改过的 compose、逐字执行 README 命令行的 `sh -c`，本 Task 才导出；≤ 400 行）。

- [ ] **Step 1**：照 spec §2.10 写 README 的 compose 块（`--volumes-from`，不写卷名；镜像写 compose 里 `db` 的那一行；写进 `backup/`）与那一条（备份与恢复的命令逐字经 `sh -c` 执行；`tar` 的成员里有那个附件的对象；第二个项目的密钥以字节重写；第 6 步停了再起、读回）；`t10-types`、`t10-list`（`release-compose` 3 条）、`t10-default-list`（仍 640）、`t10-m8pages-list`（仍 48）、`t10-parity`（标题不带编号、不进分母）；`wait-containers`；`t10-release-compose`（三条，串行；镜像走默认）；`t10-left`（`nerve-p7b-compose-` 为 0）。
- [ ] **Step 2 D5、D6 与对照**：D5、D6 的样本先行（`t10-red-self`）、判法（`t10-deploy-docs-self`）；README 里没人跑的代码块（例如 systemd 单元、单个程序的安装与升级里没有测试照跑的）前加 `<!-- unrun: <名> -->`，名字写台账（T12 写进发布说明）；`t10-deploy-docs`、`t10-doc-links`、`t10-readme-moved`、`t10-readme-lines`。
- [ ] **Step 3 变异**：`t10-mut-readme`、`-skip-files`、`-restore-on`、`-db-first`（各一套 compose，之后各数 0）；`-d5-volume`、`-d5-image`、`-d6-unrun`、`-d6-runner`（工具）。
- [ ] **Step 4**：`t10-lint-web`、`t10-knip`；提交 `test(M8/P7): README 里示例 compose 的备份与恢复逐字照着跑——pg_dump、以 --volumes-from 借 nerve 容器的挂载 tar 文件（不写卷名）、sudo cp -p 密钥与 .env；原项目 down -v 之后在新项目里只起 db、pg_restore、docker compose create nerve、解回文件、以 x-nerve 的 NERVE_WEBHOOK__DELIVERY_ENABLED=false 起，读回工作项与附件的字节，再打开、停了再起；tools/deploy-docs.mjs 加 D5（compose 块不写卷名、镜像与 compose 相同）与 D6（部署一节每个代码块有夹具照跑或标 unrun）`。

### T11 K15：换了密钥（spec §2.11）

**Files**（2 个）：Create：`ED/k15-another-key.spec.ts`；Modify：`TP`（K15）。

- [ ] **Step 1**：四步（工作项在建 Webhook 之前建，接收端的基数取停 A 那一刻，re-122 m8 ②）；`TP` 的 K15；`t11-types`、`t11-list`（3 条）、`t11-parity`（`until` 恰 K13、K16）；`make build`、`wait-containers`；`t11-release-drill`（三条，`NERVE_DRILL_EVIDENCE=L/t11-evidence`，三份原件）；`t11-release-lists`、`t11-e2e-files`（提交之后写进 `L/t11-release-lists.txt`——四个配置各一行：compose、演练、`m5-slow`、`m8-pages`——与 `L/t11-e2e-files.txt`）。
- [ ] **Step 2 变异**：`t11-mut-available`、`-no-disable`、`-reenable`（之后 `make build`）。
- [ ] **Step 3**：`t11-margin`（以本机的增量重算）；`t11-lint-web`；提交 `test(M8/P7): K15 换了签名密钥——列与取即显示密钥不可用，投递停用为 secret_unavailable，换密钥即恢复、以新密钥验签；K15 在对等登记里归命令行（演练逐句核），不再有 until`。

### T12 发布说明（spec §2.12）

**Files**（4 个；实施 7 个：D4 另成 `tools/deploy-docs-notes.mjs` 与 `knip.jsonc` 的注释是 T10 之后主控的裁定，`tools/deploy-docs-read.mjs` 为 `deploy-docs.mjs` 守住 300 行，主控接受）：Create：`docs/release-notes/v0.1.0.md`；Modify：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`（D4）、`README.md`（“维护”一句）。

- [ ] **Step 1**：D4 的样本先行（`t12-red-self`）、判法（`t12-deploy-docs-self`）；`t12-red-real`（说明还没有：D4 点名 `docs/release-notes/v0.1.0.md`）。
- [ ] **Step 2**：说明的七节与来源（逐条写台账，`SR` §4.8 用；没有相对链接，地址写标签下的绝对地址；README 里每个 `unrun` 的名字写进第 6 节）；README“维护”一句；`t12-deploy-docs`、`t12-doc-links`、`t12-readme-moved`；`t12-mut-heading`、`-version`、`-relative`、`-unrun`。
- [ ] **Step 3**：`t12-lint-web`、`t12-knip`；`t12-tools-files`、`t12-root-files`（提交之后写进 `L/t12-tools-files.txt`、`L/t12-root-files.txt`）；提交 `docs(M8/P7): v0.1.0 的发布说明——支持的部署（直连 PostgreSQL）、安装与升级、备份与恢复（关着起来时排着的投递丢弃不补投）、已知限制（M5-M8-06 的前两条、看不到的调用、Webhook 的代理、次序、至少一次、停用后丢失与十次出错后放弃、密钥的后果、S3 只实测 SeaweedFS、单进程）、本版没有运行过的、许可证与第三方，没有相对链接；tools/deploy-docs.mjs 核它在、七节齐、没有相对链接、第 6 节含每个 unrun（D4）；README“维护”写明开一版就开一份说明`。

### T13 文档、检查点 1 与分支 CI 2（spec §2.15；Step 1–3 实现代理，Step 4–5 主控）

**Files**（约 9 个；实施 10 个：另有 README“备份与恢复”的恢复一条加一句——备份时 `running` 的任务恢复之后至多晚约一小时，T9 之后主控的裁定）：Modify：`D`、`SR`、`handoffs/M2-closeout.md`、`handoffs/M4-closeout.md`、`handoffs/M5-closeout.md`、`handoffs/M7-closeout.md`；可能：`docs/v0/plane-diff.md`（spec §6）；spec 与本 plan（照台账改实，主控的派单点名）。

- [ ] **Step 1 余量**：`t13-margin`（以分支 CI 1 与本机的实测），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.15 的各处（M4-03 的“升级”一项转 v0.1.1 的发布清单）；`SR` §1–§8；`t13-design-lines`（写进 `L/t13-design-lines.txt`）、`t13-parity`。
- [ ] **Step 3 检查与提交**：`t13-doc-links`、`t13-tables`、`t13-lint-web`、`t13-deploy-docs`；提交 `docs(M8/P7): P7b 的阶段记录；设计照实；七行交接与 M4 M8-02 的继续的处理结果（M2-3、M4-03——升级一项转 v0.1.1、M5-M8-01–03、M5-06a、M7-M8-01.1）`。
- [ ] **Step 4 检查点 1**（主控）：`sh L/final.sh cp1`（七项门禁、`extra-release.sh`：dist、arm64 镜像、compose 的三条、`compose-left`、演练三条）；`bash L/cp1-quick.sh cp1`（十九张）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账。
- [ ] **Step 5 分支 CI 2**（主控）：先 `rb-expected.py <推送之前的 origin/codex/m8-p7b> <HEAD>` 记台账；推送准确的 HEAD，`wait-run.sh`（`ci.yml`；检查运行只在 yes 时等），`L/ci-fetch.sh ci2 <run>`；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `D` §8.2–§8.4、§8.7、负责人 2026-12-12 的安排与 2026-12-13 对 Q1 的回答核：README 的命令与谁跑的对照（含本机的属主偏离只在报告里）、恢复的次序（关着起、核对、打开）与它的变异都到得了、备份的次序与清理与基数、配置参考的两层守卫与 `config.yaml` 是唯一的清单、发布说明的每一条对得上设计与交接且没有相对链接、`TP` 的 K14 与 K15、程序与镜像的环境变量、没有任何对外的发布动作与 `deploy/`、`.github/` 的改动；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了哪一块，`cp1-quick.sh` 的范围列表与写死的期望值照改（新的 `fx-…` 列表、主控 Ruling）。修复轮的推送照 `rb-expected.py` 定等不等检查运行。
3. 终检：`final.sh fin`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T13 Step 5）；`git merge --no-ff codex/m8-p7b`（主目录在 main），推送后 `git ls-remote` 核；main CI 与 main 上的检查运行（合并的推送差含 `Makefile`，必起；`sh L/wait-run.sh main <全 SHA> release-build.yml`）照实核，各作业按映像、制品数 0 记进 `SR` §9。**P7b 的完成标记是合并之后 main CI 与 main 上的检查运行都绿**；红了修在新分支、再合并。任何一步都不运行 `release.yml`。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7b-integration-<日期>`（演练的原件 `L/*-evidence` 随归档；`dist` 可重建）；删本段建的本地 `nerve:*` 镜像（留 `64c8b0d31e4a` 与 `8ce6dd87e982`）、worktree 与本地分支，远端分支核过已含于 main 之后删；`SR` §9 合并之后的几项与设计 §14 的 P7b 一行由下一段（P7c）的 T1 回填。

**超限时的拆法**：现在 13 个 Task（文件数：T1 5、T2 0、T3 2–4、T4 5、T5 1、T6 8–9、T7 2、T8 8、T9 4–5、T10 4–6、T11 2、T12 4、T13 约 9，都在 50 个的停线之内）。compose 的三条或演练暴露要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec §7 末的“P7b1（T1–T5、T12）、P7b2（T6–T11、T13）”拆。
