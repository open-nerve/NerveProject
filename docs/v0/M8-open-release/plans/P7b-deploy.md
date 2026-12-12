# M8 / P7b plan：部署文档与演练

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P7a 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-13），待预检。

**Goal：** 把部署写成照着做得通的步骤并以真程序、真容器验证，**不发布任何东西**（负责人 2026-12-12）：README“部署”改为安装（示例 compose、单个程序）、升级、备份与恢复三段步骤与一张配置参考，原有的规则留作“运维”（`D` §8.3、§8.4）；配置的三处（结构体、`config.yaml`、启动日志）与 README 的表、安装步骤对 compose 由两层守卫守（M5-M8-02）；K14 的最后一句有接口版与页面版（compose 上，共用 `expectInstalled`）；K15 由演练逐句核，M2-3、M4-03 的部署核对在演练里留原件；第一份发布说明（M5-06a）。另做 P7a 交来的 T1。

**Architecture：** Go：`server/configs/reference_test.go`（反射与 koanf 的 yaml 解析）、`SV/platform/postgres/pool_test.go` 一格。工具（Node 内置模块与根的开发依赖 `yaml`）：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`，进 `make lint-web`。e2e：`EF/compose.ts`（README 的安装步骤在 compose 上、psql 经 `docker compose exec` 的 `Database`）、`EF/drill-postgres.ts`（照 compose 的 Postgres 容器）、`EF/drill.ts`（两个角色、备份与恢复、原件）、`EA/deployment.ts`、`EA/backup.ts`；故事 `ES/release/k14-compose-install-{api,page}.spec.ts`；演练 `ED/deployment-checks.spec.ts`、`ED/k15-backup-restore.spec.ts`、`ED/k15-another-key.spec.ts`；配置 `E/playwright.release-compose.config.ts`、`playwright.release-drill.config.ts`。文档：`README.md`、`docs/release-notes/v0.1.0.md`、`TP` 的 K14、K15。没有产品代码、迁移、依赖、`deploy/` 与 `.github/` 的改动。

**Tech Stack：** Go 1.27（`reflect`、`log/slog`、koanf 的 yaml 解析、pgx）；Node 24（`node:fs`、`node:path`、`node:crypto`、`node:child_process`）与 `yaml` 2.8.3；Playwright 1.63、testcontainers 12.1、`pg`；Docker 29 与 Compose v5（本机 arm64）；PostgreSQL 18.7（compose 按摘要的那一个）；`bin/nerve` 与 `make dist`、`make image` 的本机镜像。

**Spec：** [P7b spec](../specs/P7b-deploy.md)（§2 是合同，§3 的 R1–R12 是裁定，§7 是负责人的问题与告知）；设计 [M8 设计](../M8-design.md) §2 的 K14、K15，§8.2–§8.4、§8.7，§9，§11.1，§12 的 P7b 一行，§13，§14，§15 B、F、K。缩写同 spec（`D`、`E`、`ES`、`ED`、`EF`、`EA`、`SV`、`L`、`PR`、`SR`、`SR7a`、`A`、`TP`、`RB`、`DD`、compose、检查运行、演练、K14 的两版）。台账 `L` = `.superpowers/sdd/M8-P7b-deploy/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P7`（P7a–P7c 共用，不改）。
- 对外发布（`:5`）：“对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。”负责人 2026-12-12（`:462`、`:483`、`:485`，§15 B4）：不建、不请人建 Environment，不打标签、不建发布（含草稿）、不推镜像、不做来源证明。
- 演练（`:329`）：“一个 e2e 配置 `test:release-drill` …… 不进默认 CI”；恢复（`:328`）：“**先以 `webhook.delivery_enabled=false` 起** …… 核对数据、需要时改掉或停用指向生产的 Webhook，再打开。”
- 配置参考（`:322`）：“`server/configs/config.yaml` 就是全部配置项与默认值的清单。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构（`ci.yml` 不动，e2e 维持 C4），要动就写成负责人的问题；**不做对外的发布动作**：不打标签、不建发布（含草稿）、不推镜像、不做来源证明、不改仓库设置，不运行 `release.yml`、不 `gh workflow run`；新的第三方依赖而设计没有预先许可的写成负责人的问题（本段没有，spec R3）；会让用户看得见的行为改变写成负责人的问题（本段没有：文档、测试与工具）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；合并用 `--no-ff`；**一次只跑一套起容器的检查**，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`），不起停 Docker Desktop，**本机的 `postgres:18.7`（ID `64c8b0d31e4a`）与 distroless（ID `8ce6dd87e982`）不删**；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；文件超过 400 行先拆再加（例外：README 是文档、不拆，目标 ≤ 430 行、过 450 停，spec R2；设计、`tools/keywords.json` 同 P7a）；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`（本段没有 WebKit 的配置）；代码与测试的注释引“M8 P7b spec §…”“M8 P7b spec R…”；`cp1-quick.sh` 的范围列表与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核（P5–P7a 的教训）；结构性的守卫进仓库与 CI，不只在台账里（P7a 整审 I2）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：Go（T3）的守卫今天是绿的（`draft-config-keys`：103 个键三处相同），以变异证它们会红；工具（T4、T11）样本先行、留 RED（占位的判法让样本全红），再写判法、GREEN，真文件在 README 写好之前 RED；K14 与演练（T6–T10）测的是已有的行为（P7a 的 compose 与镜像、P2c/P2d 的投递、M5 的清理、README），没有 RED，**以 spec 点名的变异证每一句断言会红**，每条一套容器；产品代码的变异只在本机、跑完由 `mutate.py` 还原、再 `make build` 或重建镜像。只有竞态才能杀死的变异不算。每个提交都绿（spec §2.12）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **容器**：本段自己的容器、网络与 compose 项目一律带 `nerve-p7b-` 前缀（`nerve-p7b-k14-*`、`nerve-p7b-drill-*`、`nerve-p7b-probe-*`），夹具与脚本只删自己的、删完数为 0；每套之前 `python3 L/wait-containers.py`；不 `docker pull` 别的镜像（compose 的 Postgres 与 distroless 本机都在）。
- **对外的请求**：没有（不登录登记处、不调 GitHub 的写接口）。
- **回归的边界**：既有断言不改，除了 spec §2.13 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。产品代码不改；T3 的守卫今天若红，只补 `config.yaml` 一行或 `LogValue` 一项，要改别的即停。
- **范围**：只动各 Task 列的文件；`deploy/`、`.github/`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum`、`tools/keywords.json`、`web/` 不动；`package.json` 只有 `e2e/package.json` 加两行脚本。快核十八项（spec §2.12）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（e2e 与演练只用 `127.0.0.1`）；Docker Hub 的限流报主控（§15 B6）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/build/ci/docs(M8/P7)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并、不触发工作流。

## Review Focus

1. **照 README 真的走得通**（T4、T6、T7、T9）：README 的安装与备份恢复的命令就是 K14 与演练跑的那些（夹具在运行时核 README 的安装标记，`DD` 在 CI 上核 README 对 compose、`Dockerfile`）；`chown 65532:65532` 与 `600` 的密钥、`.env` 的口令、`up -d --wait`、`run --rm -T … users create`；本机 Docker Desktop 的属主偏离只在报告里、README 写的是 Linux 的做法。钉：`DD` 的 D2 与 `t4-mut-d2-*`、`t6-mut-readme`、K14 两条。
2. **配置参考不走散**（T3、T4）：结构体 = `config.yaml` = 启动日志（Go）、README 的表 = `config.yaml`（Node），两层都在 CI。钉：`t3-mut-yaml-key`、`-yaml-extra`、`-log-key`、`t4-mut-d1-*`。
3. **恢复出的实例不向生产投递**（T9，re-101 I9）：备份时排着的那一个不发、关着时写不排、ping 409；打开之后新事件照投、以原密钥验签。钉：`t9-mut-restore-on`、`-enqueue-off`、`-no-reopen`。
4. **备份的次序与清理**（T9，M5-M8-03）：先库后文件、清理不删仍被引用的对象、清理真跑了。钉：`t9-mut-order`、`-cleanup-refs`、`-no-age`。
5. **换了密钥**（T10）：`secret_available` 在列与取里就显示、投递停用为 `secret_unavailable`、换密钥即恢复。钉：`t10-mut-available`、`-no-disable`、`-reenable`。
6. **部署的核对是真的**（T8，M2-3、M4-03）：服务角色的权限、库重启之后 River 回来、compose 的 locale 上中英文搜索、连接参数（T3 的一格）。钉：`t8-mut-*`、`t3-mut-pool-jit`。
7. **对等**（T7、T10）：K14 进 `pairs`、两版在两个文件调同一个 `expectInstalled`；K15 归命令行、没有 `until`；演练的标题与字面量不像故事编号。钉：`t7-mut-page-import`、快核 `parity`。
8. **没有任何对外的发布动作，CI 不动**（全段）：`.github/`、`deploy/` 不变（快核 `ci-scope`、`deploy-scope`）；检查运行照 `rb-expected.py` 等、制品数 0。
9. **余量**（T2、mid、T10、CI）：本段只在第 0 路与 web 各加几秒；e2e 0。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| `config.yaml` 列出结构体的每个键、不多 | `t3-go` | `t3-mut-yaml-key`（删 `  offset: 0s`）→ “`clock.offset` … not in config.yaml”；`t3-mut-yaml-extra`（`log:` 下加 `  color: false`）→ 另一个方向 | `server/configs/config.yaml` 的 `  offset: 0s`（起草核过 1 处）与 `  format: json   # text | json`（T3 当场核） | T3 |
| 启动日志记下每个键（秘密记 `_set`） | `t3-go` | `t3-mut-log-key`（删 `slog.Duration("offset", c.Clock.Offset)`）→ 日志那一格点名 `clock.offset` | `config.go` 的那一项（起草核过 1 处） | T3 |
| 库与角色级的设置盖不住连接参数 | `t3-go` | `t3-mut-pool-jit`（删 `pc.ConnConfig.RuntimeParams["jit"] = "off"`）→ 新格的 `jit` | `pool.go:35`（起草核过 1 处） | T3 |
| README 的配置参考表 = `config.yaml` | `t4-deploy-docs`、`t4-deploy-docs-self` | `t4-mut-d1-missing`（README 表删 `` `addr_file` ``）→ D1 点名 `server.addr_file`；`t4-mut-d1-bucket`（桶展开不判“恰两个键”）→ 样本 | README 的那一格；`DD` 的判断（T4 当场核） | T4 |
| README 的安装步骤 = compose、`Dockerfile` | 同上 | `t4-mut-d2-uid`（`chown 65532:65532` 改 `1000:1000`）、`-wait`（去 `--wait`）、`-env`（compose 加 `${NERVE_X:?x}`）→ D2 各点名；`t4-mut-self`（D2 恒过）→ 样本 | README 与 compose 的那一处（T4 当场核） | T4 |
| 照 README 在 compose 上从空库到登录、建工作区（两版、同一个断言） | `t7-release-compose`、`t7-parity` | `t6-mut-readme`（README 去 `--wait`）→ 夹具的 README 一步；`t6-mut-compose-migrate`（`migrate` 的 `command` 改 `["version"]`）→ `up --wait` 或 `users create`；`t6-mut-assert-role`（20 改 15）、`t6-mut-assert-locale`（locale 写死 `en_US.utf8`）→ 断言；`t7-mut-page-import` → `tools/parity.mjs`；`t7-mut-onboarding`（页面版跳过建工作区）→ 断言的工作区一句 | 各自那一行（T6、T7 当场核） | T6、T7 |
| 服务角色的权限、库重启之后 River 回来、compose 的 locale 与中英文搜索 | `t8-release-drill-checks` | `t8-mut-grants-maintain` → `REINDEX`；`-grants-goose` → `/readyz`；`-locale`（`--locale=C`）→ locale 一句；`-cleanup-interval`（`1h`）→ 库起来之后的完成的清理 | `deploy/runtime-grants.sql` 的两处、夹具的两处（T8 当场核） | T8 |
| K15 第 1、2 句（spec §2.9 的表） | `t9-release-drill-k15` | `t9-mut-order`、`-restore-on`、`-no-reopen`、`-enqueue-off`（`enqueue_deliveries.go:38` 的 `if !enabled {`）、`-other-key`、`-cleanup-refs`（`cleanup_inventory.go:46` 的 `&& !references[object.Key]`）、`-no-age` → 表里各自那一步 | 两处产品锚起草核过各 1 处；夹具的五处 T9 当场核 | T9 |
| K15 第 3 句 | `t10-release-drill` | `t10-mut-available`（`views.go:36` 的 `w.SecretAvailable(d.Sealer.KeyID())` 改 `true`）→ 第 1 步；`-no-disable`（`drain_attempt.go:110` 不停用）→ 第 2 步；`-reenable`（换密钥不重新启用）→ 第 3 步 | 前两处起草核过各 1 处；第三处 T10 当场核 | T10 |
| 发布说明在、七节齐 | `t11-deploy-docs` | `t11-mut-heading`（删 `## 已知限制`）、`-version`（`Makefile` 的默认改 `0.2.0-dev`）→ D3 | 说明与 `Makefile` 的那一行 | T11 |

T1、T2、T5、T12 不另加性质一级的守卫：T5 的 README 由 `DD` 的 D1（表）与 `doc-links` 守、增长的数是实测；T12 是文档。变异的命令：Go `cd server && go test -count=1 -run '<名>' <包>`；工具 `node tools/deploy-docs.mjs`（期望 exit 1、输出里那一条；自检的变异加 `--self-check`）；对等 `node tools/parity.mjs`；K14 `sh -c 'cd e2e && NERVE_RELEASE_IMAGE=nerve:0.0.0-local.1-arm64 pnpm exec playwright test --config=playwright.release-compose.config.ts <文件>'`（之前 `make dist VERSION=0.0.0-local.1 && make image ARCH=arm64 VERSION=0.0.0-local.1`；改 compose 的变异不必重建镜像）；演练 `sh -c 'make build && cd e2e && NERVE_DRILL_EVIDENCE=$PWD/../.superpowers/sdd/M8-P7b-deploy/<标签>-evidence pnpm exec playwright test --config=playwright.release-drill.config.ts <文件>'`（产品代码的变异之后 `make build` 还原）。表里多数的锚在本段新写的代码里，由实现代理在写完之后当场以 `/usr/bin/grep -cF` 核为恰一处、写台账；已有文件的锚起草已核（`draft-anchors`）；实施时锚不再恰一处即停下报告。

## Tasks

12 个 Task（设计估约 10 个，`D:460`；T1 是 P7a 交来的）。检查点 0、分支 CI 1、mid 由主控做，不另算 Task；T12 的 Step 4–5 是主控的。须负责人决定的 Q1（spec §7）在 T6 之前要答案；没有答之前照推荐 (A) 写。

### T1 P7a 的回填与本段阶段记录的骨架（spec §2.1）

**Files**（5 个）：Modify：`SR7a`（`docs/v0/M8-open-release/reviews/P7a-release-review.md`）、`docs/v0/M8-open-release/specs/P7a-release.md`、`docs/v0/M8-open-release/plans/P7a-release.md`、`D`（`:526`）；Create：`SR`（`docs/v0/M8-open-release/reviews/P7b-deploy-review.md`）。

- [ ] **Step 1 重核**：`git rev-parse HEAD 2c85c912 2c85c912^1 2c85c912^2 c0255588 42277942`；`t1-p7a-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7a-integration-20261213` 的文件数，对 4222 与 manifest 的 sha256）；`t1-p7a-numbers`（台账脚本 `L/t1-p7a-numbers.py`：`A/ci-cifin`、`ci-cifin-rb`、`ci-main`、`ci-main-rb` 的 `summary.txt` 与 `jobs.json`——各作业的结论、HEAD、映像、秒数，bootstrap 逐个日志以 `/usr/bin/grep -H` 读，e2e 的 passed，检查运行的两个 `check` 与冒烟的 `all: ok`、`page`、`labels`、`licenses` 几行；`A/cifin-wait.log`、`cifin-rb-wait.log` 的制品数与同一提交上的运行；`A/progress.md` 末尾四条）。与 spec §2.1 不符以原件为准、写台账。
- [ ] **Step 2 回填**：spec §2.1 第 1–3 项（`wc -l D` 前后相同）；P7a spec §4 逐条对 `SR7a` 核了再勾（每条带出处；A14 的例外引 `SR7a` §9.4），核的过程一条一行写台账。
- [ ] **Step 3 骨架与检查**：第 4 项；`t1-doc-links`（`python3 L/doc-links.py`）、`t1-tables`（`python3 L/t12-tables.py` 改到的五份）、`t1-design-lines`；提交 `docs(M8/P7): P7a 的收尾回填——最终分支 CI 与检查运行（9.4 末）、合并 2c85c912、main CI 49024631433 与 main 上的检查运行 49024631417（完成标记，制品数 0）、归档（9.5）；P7a spec 的 A1–A14 勾上（A14 带本机 Firefox 的环境例外）、spec 与 plan 完成；设计 §14 的 P7a 一行完成；P7b 阶段记录的骨架`。

### T2 基线（spec §2.2；只出台账，之后主控做检查点 0）

**Files**：无（台账；`L/t2-locale-probe.sh` 是台账脚本）。

- [ ] **Step 1**：`t2-default-list`（末行写进 `L/t2-default-total.txt`）、`t2-tools`、`t2-docker`、`t2-kept-images`、`t2-readme`（与 `L/t2-readme-bullets.txt`：“部署”一节 25 条的粗体名与行号）、`t2-lint-web`。
- [ ] **Step 2 locale 的探针**：写 `L/t2-locale-probe.sh`（spec §2.2；`trap` 只删 `nerve-p7b-probe-<随机>-*`）；`wait-containers`；`t2-locale-probe`。两种 locale 不同即停、报告（spec §7 有条件的一问）。
- [ ] **Step 3**：`t2-margin-dry`（与 `draft-margin-dry` 逐字节相同）；`t2-rb-paths`（`RB` 的 `paths` 对本 plan 列的全部文件：恰 `Makefile` 在内）。写台账，不提交。

### 检查点 0（主控，T2 之后）

- [ ] `sh L/gates.sh cp0`；`bash L/cp1-quick.sh cp0q` 只作底（多数名单还没写，红是预期的，不算）。

### T3 配置参考的守卫与连接参数的一格（spec §2.3）

**Files**（2 个，至多 4 个）：Create：`server/configs/reference_test.go`；Modify：`SV/platform/postgres/pool_test.go`；只在守卫今天红时：`server/configs/config.yaml`、`SV/platform/config/config.go`（各一项，写台账）。

- [ ] **Step 1**：两格（spec §2.3）；`t3-go`（`cd server && go test -count=1 -run '^(TestConfigYAMLListsEveryKey|TestStartupLogNamesEveryKey)$' -v ./configs/`：今天应过，与 `draft-config-keys` 的 103 个相同；红即照 spec 补并写台账）。
- [ ] **Step 2**：连接参数一格；`t3-pool`（`cd server && go test -count=1 -run '^TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings$' -v ./internal/platform/postgres/`，一套容器）；`t3-lint-go`；`t3-shard`（两个包都在第 0 路，`tools/go-test-shard.sh` 的分法；写台账）；`t3-server-files`（`git diff --name-status 2c85c912b5d98fcb50f022f179e911fa879752f3..HEAD -- server api | sort` 提交之后写进 `L/t3-server-files.txt`）。
- [ ] **Step 3 变异**：`t3-mut-yaml-key`、`-yaml-extra`、`-log-key`、`-pool-jit`。
- [ ] **Step 4**：提交 `test(M8/P7): 配置参考的守卫——结构体、config.yaml 与启动日志的键三处相同（秘密记 _set），P7c 加键时缺哪一处即红（M5-M8-02）；连接参数在库与角色级的设置之下仍是 jit=off、plan_cache_mode=force_custom_plan（两条连接读回，M4-03）`。

### T4 README 的安装与配置参考、`tools/deploy-docs.mjs`（spec §2.4）

**Files**（5 个）：Create：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`；Modify：`README.md`、`Makefile`（`lint-web` 两行与说明）、`knip.jsonc`（`entry` 与注释）。

- [ ] **Step 1 样本先行**：`deploy-docs-samples.mjs`（D1、D2 每条至少一过一不过，消息点名）与判法的占位；`t4-red-self`（`--self-check` 全红）；写判法；`t4-deploy-docs-self`。
- [ ] **Step 2 真文件**：`t4-red-real`（今天的 README 没有标记：exit 2、点名）；README 重排（spec §2.4：六个小节、原有 25 条一字不删进“运维”、安装两小节、配置参考 17 行）；`t4-deploy-docs`；`t4-readme-bullets`（`L/t2-readme-bullets.txt` 的 25 条都在）；`t4-readme-lines`。
- [ ] **Step 3 接线**：`Makefile`、`knip.jsonc`；`t4-lint-web`、`t4-knip`、`t4-doc-links`；`t4-makefile-lines`、`t4-knip-lines`（`git diff -U0 2c85c912b5d98fcb50f022f179e911fa879752f3..HEAD -- Makefile` 与 `-- knip.jsonc` 的 +/- 行，提交之后写进 `L/t4-makefile-lines.txt`、`L/t4-knip-lines.txt`）。
- [ ] **Step 4 变异**：`t4-mut-d1-missing`、`-d1-bucket`、`-d2-uid`、`-d2-wait`、`-d2-env`（改 compose 的变异只在本机、`mutate.py` 还原；不提交 compose）、`-self`。
- [ ] **Step 5**：提交 `docs(M8/P7): README 的“部署”改为照着做的步骤——安装（示例 compose：密钥 chown 65532 与 600、.env 的口令、up -d --wait、run --rm -T users create；单个程序与 systemd 单元的样例）与一张按节的配置参考，原有的规则留作“运维”；tools/deploy-docs.mjs 在 make lint-web 里核配置参考的表对 config.yaml、安装步骤对 compose 与 Dockerfile`。

### T5 README 的升级与运维（spec §2.5）

**Files**（1 个）：Modify：`README.md`。探针 `t5-growth` 经 `mutate.py` 临时改 `EF/test.ts`、跑完还原，不提交。

- [ ] **Step 1 探针**：`wait-containers`；`t5-growth`（spec §2.5，`--workers=1 --project=chromium` 两条故事；之前 `make build`）；算每行字节、收件人数与三档一年，写台账。
- [ ] **Step 2 文档**：“升级”与“运维”的四条（单进程、Webhook 的出站、签名密钥与 Webhook、通知表）；`t5-doc-links`、`t5-deploy-docs`、`t5-readme-bullets`、`t5-readme-lines`（过 450 停）。
- [ ] **Step 3**：提交 `docs(M8/P7): README 的升级（先备份、换镜像或程序、migrate up、刷新网页，不支持降级）与运维的四条——只支持一个进程、Webhook 的出站与 allow_cidrs 放行的后果（M4-02）、签名密钥对 Webhook 的后果、通知表不设保留期与增长的估计（M7-M8-01.1，实测每行字节）`。

### 分支 CI 1（主控，T5 之后）

- [ ] 推送准确的 HEAD（分支第一次推送；`rb-expected.py 2c85c912b5d98fcb50f022f179e911fa879752f3 <HEAD>` 必为 yes——T4 的 `Makefile`），`sh L/wait-run.sh codex/m8-p7b <全 SHA>`、`sh L/wait-run.sh codex/m8-p7b <全 SHA> release-build.yml`；`ci1-fetch`、`ci1-rb-fetch`。核：七个作业全绿、e2e 640 条、web (1) 的 Lint 里 `deploy-docs` 两行、server (0) 里 `server/configs` 与 `platform/postgres` 的新格；检查运行两个 `check` 绿、制品数 0。`SR` §5 记；`p7b-margin.py` 以实测重算；红了先查根因。

### T6 K14 的夹具与接口版（spec §2.6）

**Files**（7 个）：Create：`EF/compose.ts`、`EA/deployment.ts`、`ES/release/k14-compose-install-api.spec.ts`、`E/playwright.release-compose.config.ts`；Modify：`E/playwright.config.ts`、`E/package.json`、`tools/parity-read.mjs`（`:25` 的 `READ` 同一行加 `composeTest`）。

- [ ] **Step 1**：读 `EF/deployment.ts`、`EF/db.ts`、`EA/workspace.ts`、`EA/identity.ts`、`EF/auth.ts`、`EF/api.ts` 与 `deploy/compose.yaml`；写夹具、断言、故事与配置；`t6-types`（`pnpm --filter @nerve/e2e run check:types`）、`t6-list`（新配置 `--list`：1 条）、`t6-default-list`（与 `L/t2-default-total.txt` 相同）、`t6-parity`。
- [ ] **Step 2 跑**：`t6-dist`、`t6-image`（`make dist VERSION=0.0.0-local.1`、`make image ARCH=arm64 VERSION=0.0.0-local.1`）；`wait-containers`；`t6-k14-api`；之后数这个项目留下的容器、卷、网络为 0（`t6-left`）。
- [ ] **Step 3 变异**：`t6-mut-readme`、`-compose-migrate`、`-assert-role`、`-assert-locale`（各一套容器）。
- [ ] **Step 4**：`t6-lint-web`、`t6-knip`；提交 `test(M8/P7): K14 (API)——照 README 的安装步骤在示例 compose 上从空库起（本机建的镜像、.env 的口令、up -d --wait、run --rm -T users create），经接口登录、建工作区；compose 不加 override，库经 docker compose exec 的 psql 读；expectInstalled 核账户、工作区、成员、locale 与迁移；新配置 test:release-compose，不进默认套件`。

### T7 K14 的页面版与成对（spec §2.7）

**Files**（2 个）：Create：`ES/release/k14-compose-install-page.spec.ts`；Modify：`TP`。

- [ ] **Step 1**：页面版；`TP` 的 K14；`t7-types`、`t7-list`（2 条）、`t7-parity`。
- [ ] **Step 2**：`wait-containers`；`t7-release-compose`（两条，chromium）；`t7-mut-page-import`、`-onboarding`。
- [ ] **Step 3**：`t7-lint-web`；提交 `test(M8/P7): K14 (page)——照 README 起的 compose 上，人在浏览器里登录、走新手引导建第一个工作区，没有失败的请求与 CSP 违规；与接口版共用 expectInstalled，K14 进 pairs（17 对）`。

### mid（主控，T7 之后）

- [ ] `sh L/gates.sh mid`、`sh L/extra-release.sh mid`（`release-drill` 的配置还没有，那一步跳过）；`python3 -I L/p7b-margin.py` 以本机的增量重算。

### T8 演练的夹具与部署核对（spec §2.8）

**Files**（6 个）：Create：`EF/drill-postgres.ts`、`EF/drill.ts`、`ED/deployment-checks.spec.ts`、`E/playwright.release-drill.config.ts`；Modify：`E/package.json`、`tools/parity-read.mjs`（`READ` 同一行加 `drillTest`）。

- [ ] **Step 1**：读 `deploy/runtime-grants.sql`、README“运维”的“迁移”一条、`server/internal/bootstrap/runtime_role_test.go`、`EF/server.ts`、`EF/host-port.ts`、`global-setup.ts`；写两个夹具（各 ≤ 400 行）与配置；`t8-types`、`t8-list`（1 条）、`t8-default-list`、`t8-parity`（`drillTest` 进 `READ` 之后过；标题不被当成编号）。
- [ ] **Step 2 跑**：`make build`；`wait-containers`；`t8-release-drill-checks`（`NERVE_DRILL_EVIDENCE=L/t8-evidence`）；`t8-left`（`nerve-p7b-drill-*` 为 0）。
- [ ] **Step 3 变异**：`t8-mut-grants-maintain`、`-grants-goose`、`-locale`、`-cleanup-interval`（各一套容器）；`t8-package-lines`（`e2e/package.json` 的 +/- 行，写进 `L/t8-package-lines.txt`）。
- [ ] **Step 4**：`t8-lint-web`、`t8-knip`；提交 `test(M8/P7): 演练的夹具与部署核对——照 compose 的 Postgres（按摘要、C.UTF-8），README 的两个角色（迁移的所有者不是超级用户、服务角色照 runtime-grants.sql）；服务角色下 /readyz、完成的清理任务与 REINDEX CONCURRENTLY river_job_pkey，库停了再起之后 River 回来（M2-3），locale 与中英文搜索（M4-03）；新配置 test:release-drill，原件写进 NERVE_DRILL_EVIDENCE`。

### T9 K15：备份与恢复（spec §2.9）

**Files**（3 个）：Create：`ED/k15-backup-restore.spec.ts`、`EA/backup.ts`；Modify：`README.md`（“备份与恢复”）。可改：`EF/drill.ts`（备份与恢复的步骤照跑通的实情，写台账）。

- [ ] **Step 1**：故事的十步（spec §2.9 的表）；`t9-types`、`t9-list`（2 条）、`t9-parity`；`make build`、`wait-containers`；`t9-release-drill-k15`（`NERVE_DRILL_EVIDENCE=L/t9-evidence`）。
- [ ] **Step 2 README**：“备份与恢复”照演练跑通的命令逐条写（compose 与单个程序各一份，spec §2.9）；`t9-doc-links`、`t9-deploy-docs`、`t9-readme-lines`；台账写一张“README 的命令 ↔ 演练的步”对照。
- [ ] **Step 3 变异**：spec §2.9 表里的七个（`t9-mut-order`、`-restore-on`、`-no-reopen`、`-enqueue-off`、`-other-key`、`-cleanup-refs`、`-no-age`），各一套容器；产品的两个之后 `make build`。
- [ ] **Step 4**：`t9-lint-web`；提交 `test(M8/P7): K15 的备份与恢复——库（全局对象与 pg_dump -Fc）、文件与密钥备份到新的服务器、新目录，以 webhook.delivery_enabled=false 起：排着的重试没有发出、写不排、ping 409；PAT、工作项、附件与图片的字节、中英文搜索读得回；清理删掉备份之后上传的对象、不删仍被引用的；打开之后新事件与 ping 以原密钥验签；README 的“备份与恢复”照演练跑通的命令写`。

### T10 K15：换了密钥（spec §2.10）

**Files**（2 个）：Create：`ED/k15-another-key.spec.ts`；Modify：`TP`（K15）。

- [ ] **Step 1**：四步；`TP` 的 K15；`t10-types`、`t10-list`（3 条）、`t10-parity`（`until` 恰 K13、K16）；`make build`、`wait-containers`；`t10-release-drill`（三条，`NERVE_DRILL_EVIDENCE=L/t10-evidence`，三份原件）；`t10-release-lists`、`t10-e2e-files`（提交之后写进 `L/t10-release-lists.txt`、`L/t10-e2e-files.txt`）。
- [ ] **Step 2 变异**：`t10-mut-available`、`-no-disable`、`-reenable`（之后 `make build`）。
- [ ] **Step 3**：`t10-margin`（以本机的增量重算）；`t10-lint-web`；提交 `test(M8/P7): K15 换了签名密钥——列与取即显示密钥不可用，投递停用为 secret_unavailable，换密钥即恢复、以新密钥验签；K15 在对等登记里归命令行（演练逐句核），不再有 until`。

### T11 发布说明（spec §2.11）

**Files**（3 个）：Create：`docs/release-notes/v0.1.0.md`；Modify：`tools/deploy-docs.mjs`、`tools/deploy-docs-samples.mjs`（D3）。

- [ ] **Step 1**：D3 的样本先行（`t11-red-self`）、判法（`t11-deploy-docs-self`）；`t11-red-real`（说明还没有：D3 点名 `docs/release-notes/v0.1.0.md`）。
- [ ] **Step 2**：说明的七节与来源（逐条写台账，`SR` §4.8 用）；`t11-deploy-docs`、`t11-doc-links`；`t11-mut-heading`、`-version`。
- [ ] **Step 3**：`t11-lint-web`、`t11-knip`；`t11-tools-files`、`t11-root-files`（提交之后写进 `L/t11-tools-files.txt`、`L/t11-root-files.txt`）；提交 `docs(M8/P7): v0.1.0 的发布说明——支持的部署、安装与升级、备份与恢复、已知限制（M5-M8-06 的前两条、看不到的调用、Webhook 的代理、次序与至少一次、密钥的后果、S3 只实测 SeaweedFS、单进程）、本版没有运行过的、许可证与第三方；tools/deploy-docs.mjs 核它在、七节齐（D3）`。

### T12 文档、检查点 1 与分支 CI 2（spec §2.14；Step 1–3 实现代理，Step 4–5 主控）

**Files**（约 9 个）：Modify：`D`、`SR`、`handoffs/M2-closeout.md`、`handoffs/M4-closeout.md`、`handoffs/M5-closeout.md`、`handoffs/M7-closeout.md`；可能：`docs/v0/plane-diff.md`（spec §6）；spec 与本 plan（照台账改实，主控的派单点名）。

- [ ] **Step 1 余量**：`t12-margin`（以分支 CI 1 与本机的实测），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.14 的各处；`SR` §1–§8；`t12-design-lines`（写进 `L/t12-design-lines.txt`）、`t12-parity`。
- [ ] **Step 3 检查与提交**：`t12-doc-links`、`t12-tables`、`t12-lint-web`、`t12-deploy-docs`；提交 `docs(M8/P7): P7b 的阶段记录；设计照实；七行交接与 M4 M8-02 的继续的处理结果（M2-3、M4-03、M5-M8-01–03、M5-06a、M7-M8-01.1）`。
- [ ] **Step 4 检查点 1**（主控）：`sh L/final.sh cp1`（七项门禁、`extra-release.sh`：dist、arm64 镜像、K14 两条、演练三条）；`bash L/cp1-quick.sh cp1`（十八张）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账。
- [ ] **Step 5 分支 CI 2**（主控）：先 `rb-expected.py <推送之前的 origin/codex/m8-p7b> <HEAD>` 记台账；推送准确的 HEAD，`wait-run.sh`（`ci.yml`；检查运行只在 yes 时等），`L/ci-fetch.sh ci2 <run>`；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `D` §8.2–§8.4、§8.7 与负责人 2026-12-12 的安排核：README 的命令与 K14、演练跑的逐条相同（含本机的属主偏离只在报告里）、恢复的次序（关着起、核对、打开）、备份的次序与清理、配置参考的两层守卫与 `config.yaml` 是唯一的清单、发布说明的每一条对得上设计与交接、`TP` 的 K14 与 K15、没有任何对外的发布动作与 `deploy/`、`.github/` 的改动；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了哪一块，`cp1-quick.sh` 的范围列表与写死的期望值照改（新的 `fx-…` 列表、主控 Ruling）。修复轮的推送照 `rb-expected.py` 定等不等检查运行。
3. 终检：`final.sh fin`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T12 Step 5）；`git merge --no-ff codex/m8-p7b`（主目录在 main），推送后 `git ls-remote` 核；main CI 与 main 上的检查运行（合并的推送差含 `Makefile`，必起；`sh L/wait-run.sh main <全 SHA> release-build.yml`）照实核，各作业按映像、制品数 0 记进 `SR` §9。**P7b 的完成标记是合并之后 main CI 与 main 上的检查运行都绿**；红了修在新分支、再合并。任何一步都不运行 `release.yml`。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7b-integration-<日期>`（演练的原件 `L/*-evidence` 随归档；`dist` 可重建）；删本段建的本地 `nerve:*` 镜像（留 `64c8b0d31e4a` 与 `8ce6dd87e982`）、worktree 与本地分支，远端分支核过已含于 main 之后删；`SR` §9 合并之后的几项与设计 §14 的 P7b 一行由下一段（P7c）的 T1 回填。

**超限时的拆法**：现在 12 个 Task（文件数：T1 5、T2 0、T3 2–4、T4 5、T5 1、T6 7、T7 2、T8 6、T9 3–4、T10 2、T11 3、T12 约 9，都在 50 个的停线之内）。K14 或演练暴露要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec §7 末的“P7b1（T1–T5、T11）、P7b2（T6–T10、T12）”拆。
