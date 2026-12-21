# M8 / P7c plan：实测与 AGPL

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P7b 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-14），经预检 [re-123](../../../reviews/re-123-M8P7c预检.md) 修订（2026-12-16：重要 5、次要 11 全收，观察写进 spec 的相应处）；**负责人 2026-12-16 对 spec §7 Q1 答 (B)**，并接受两个条件（compose 的三条与演练先跑、各步独立；K16 超线即挡发布与 main 上的检查运行）；再经限定复核 [re-124](../../../reviews/re-124-M8P7c预检复核.md) 修订（2026-12-16：负责人答 `RB` 的 `paths` 只列发布专用的文件；次要 6、观察 9 照主控的裁定）。实施（2026-12-19）：T1–T12 与 T13 的 Step 1–3 做完，另有 mid 红之后的修复 A `57af9c01` 与主控的 Q2 回写 `c46bd517`（都不另算 Task）；文件数与变异的失败处与本文不同的照实改（T11 的 Files 12 个、`t8-mut-key` 红在 `check:sync`），见 [阶段记录](../reviews/P7c-measure-agpl-review.md) §1、§3。

**Goal：** 做完 AGPL 的余下几件与两类实测，**不发布任何东西**（负责人 2026-12-12）：运行的实例经 `GET /instance` 的 `source_url` 与帮助菜单的“源代码”链接它运行的提交的源码（K13 的源码一半，两版成对）；12 个 `package.json` 的许可证字段；`@makeplane/propel` 0.3.0 的对应源码随仓库（还原的、补写的一个与包里没有 source map 的 240 个原样）、由守卫核它与 npm 包一致；全应用没有第三方请求与 CSP 违规（两条关键词与一次以构建的路由清单为准的页面巡检）；照 README 在示例 compose 上测发布镜像的内存与 M2 交接的六项（K16）；照负责人对 Q1 的回答 (B) 让 compose 的三条、演练与实测上 Linux runner（`SR7b` §7，P8 的硬条件）；`RL` 的两道发布守卫与发布说明一步进 `WF`；声明工具补样本、拆、补四个缺口。另做 P7b 交来的 T1。

**Architecture：** Go：`PF/config/instance.go`（一节配置与校验；之前把 `load_test.go` 的共用基底拆到 `load_fixture_test.go`）、`IN/domain/source_url.go`（模板与回落的纯函数），`GetInfo` 多收一个模板、`GET /instance` 多回一个字段（契约先行，生成物由 `make gen` 写）；三个基准（`identity/domain`、`issue` 与 `webhook` 的 `adapter/http` 外部测试包）。网页：帮助菜单加一项，i18n 一个键，类型来自 OpenAPI。工具（Node 内置模块与根的开发依赖 `yaml`）：`tools/notices-read.mjs` 拆成 `notices-spdx.mjs`、`notices-read.mjs`、`notices-judge.mjs`；`tools/workflows-samples.mjs` 拆出 `workflows-samples-rb.mjs`；新 `tools/release-build-paths.mjs`（`RB` 的 `paths` 的名单，`WF` 核两者相等）；新 `tools/propel-source.mjs` 与样本进 `make lint-web`；`KW` 两条规则。仓库根的 `third_party/makeplane-propel-0.3.0/`（`src/` 的还原与补写、`dist-unmapped/` 的原样、出处）。e2e：`EA/instance.ts`（K13 两版的共同断言）、K13 (page)、巡检（`EF/whole-app-pages.ts` 与 `ES/release/whole-app-requests.spec.ts`）、实测（`EF/measure.ts`、`ED/k16-memory.spec.ts`、`E/playwright.release-measure.config.ts`）。CI：`RB` 加 `runtime`、`runtime-release` 两个作业与 `deploy/release-inputs.sh`，`paths` 照名单只列发布专用的文件（16 → 33 项）。

**Tech Stack：** Go 1.27（koanf、`net/url`、`testing.B`）；Node 24（`node:fs`、`node:path`、`node:crypto`）与 `yaml` 2.8.3；React 19、MobX、Vitest；Playwright 1.63、testcontainers 12.1；Docker 29 与 Compose v5.8.1（本机 linux/arm64 虚拟机；runner 上 Docker 28.0.4）；PostgreSQL 18.7（compose 按摘要的那一个）；`make dist`、`make image` 的本机镜像；GitHub Actions（只推送触发）。

**Spec：** [P7c spec](../specs/P7c-measure-agpl.md)（§2 是合同，§3 的 R1–R16 是裁定，§7 是负责人的回答、有条件的问题与告知）；预检 [re-123](../../../reviews/re-123-M8P7c预检.md) 与限定复核 [re-124](../../../reviews/re-124-M8P7c预检复核.md)（各自末节“处理（主控）”是主控的裁定与负责人的回答）；设计 [M8 设计](../M8-design.md) §2 的 K13、K16，§7（`:296`），§8.1（`:308`），§8.5–§8.7，§9，§11.1，§12 的 P7c、P8 两行，§13，§15 B、E、J、K，附录 A 的五行；P7b 记录 [§7、§9](../reviews/P7b-deploy-review.md)、P7a 记录 [§7](../reviews/P7a-release-review.md)；五行交接的原文（[M2](../handoffs/M2-closeout.md) §2、[M1-P5](../handoffs/M1-P5-brand.md)、[M1](../handoffs/M1-closeout.md)、[M4](../handoffs/M4-closeout.md) M8-06）。缩写同 spec 的抬头。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P7`（P7a–P7c 共用，不改）。
- 对外发布（`:5`）：“对外发布（打标签、GitHub 发布、推镜像）只在负责人当时放行之后做。”负责人 2026-12-12（`:462`、`:483`、`:485`，§15 B4）：不建、不请人建 Environment，不打标签、不建发布（含草稿）、不推镜像、不做来源证明。
- K13（`:44`）：“帮助菜单显示版本并链接运行提交的源码（提交不明时链接仓库首页）；各 `package.json` 的许可证字段”；K16（`:47`）：“§8.5 的测法下空闲 `RssAnon` 低于 50 MB（另分记 `VmRSS`、`RssFile`；负责人 2026-12-16 定以 `RssAnon` 判，§15），或数与可选做法交负责人；M2 交接的六项数字”。
- 目标（`:334`）：“以 600 秒（稳下来）的 `RssAnon` 判，低于 50 MB（负责人 2026-12-16 定）…… 超出时数与可选做法交负责人”；`VmRSS`、`RssFile` 照记、不判（spec §7 Q2，已答）。

**负责人的规矩**（主控的简报 `L/spec-brief.md`；负责人 2026-12-10、12-12、12-13、12-16）：不改 CI 的预算、超时或作业结构（`ci.yml` 不动，e2e 维持 C4）；**`RB` 照负责人 2026-12-16 对 Q1 的回答 (B) 加 `runtime` 与 `runtime-release` 两个作业**，并照负责人接受的两个条件写：compose 的三条与演练先跑、各步独立（一条红不挡别的）；K16 超线即挡发布与每段收尾的 main 上的检查运行（交负责人，Q2）；**`RB` 的 `paths` 只列发布专用的文件**（负责人 2026-12-16 对 re-124 重要 1 的回答：今天的 16 项加十七样，共 33 项，名单在 `tools/release-build-paths.mjs`、`WF` 核两者相等；新加发布专用的夹具或测试文件的 Task 同一个提交加进两处；内存的闸可能落在之后某个加表的段上，红时先找引入的那一段）；`RB` 别的不动；**P8 硬性要求 compose 的三条与演练各在 Linux runner 上以发布物（`NERVE_RELEASE_IMAGE`、`NERVE_RELEASE_PROGRAM`）跑过至少一次**；**不做对外的发布动作**：不打标签、不建发布（含草稿）、不推镜像、不做来源证明、不改仓库设置、不请负责人建 Environment，不运行 `release.yml`、不 `gh workflow run`；新的第三方依赖而设计没有预先许可的写成负责人的问题（本段没有：propel 的对应源码是已有依赖的源码）；会让用户看得见的行为改变写成负责人的问题（“源代码”一项是 §15 E 选定的；`C.UTF-8` 的次序只记不改，spec R13）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；合并用 `--no-ff`；**一次只跑一套起容器的检查**，不碰别的项目的容器（`agentforge-*`、`plane-app-*`、`opennerve-*`、`e2e-postgres`、`e2e-redis-app`、`nerve-s3-e2e-*`、`nervewiki-dev-db-1`），不起停 Docker Desktop，**本机的 `postgres:18.7`（ID `64c8b0d31e4a`）与 distroless（ID `8ce6dd87e982`）不删**；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；文件超过 400 行先拆再加（例外：README、`docs/v0/frontend-changes.md`、`docs/v0/plane-diff.md` 是文档清单、不拆，README 过 480 停，spec R15；`RB` 照 README 的例外不拆，spec R16；设计、`KW` 同 P7a；`TPP` 里的文件原样）；不过度设计、删掉不用的代码；后端端口与适配器、没有循环依赖、平台包不依赖业务模块（测试里也不）；前端没有兼容层、类型来自 OpenAPI；本机 WebKit 单独 `--workers=2`；代码与测试的注释引“M8 P7c spec §…”“M8 P7c spec R…”；`cp1-quick.sh` 的范围列表与规则里写死的期望值在之后任何改那一块的 Task 或修复轮之后都要重写、重核（P5–P7b 的教训）；结构性的守卫进仓库与 CI，不只在台账里（P7a 整审 I2）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：新行为 RED 在先（Go 的格、工具的样本以占位的判法全红、单测、K13 两版在实现之前红）；测已有行为的（巡检、实测、compose 的三条与演练）没有 RED，**以 spec 点名的变异证每一句断言会红**；产品代码的变异只在本机、跑完由 `mutate.py` 还原、再 `make build` 或重建镜像。**只有竞态才能杀死的变异不算**；变异写明的失败处要是它真正先红的那一句（死在前一步的不算）。每个提交都绿（spec §2.13；T7 的拆与 T9 的第一个提交同样）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`ci3-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…`、`draft2-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **跑页面故事的命令**（re-123 I3）：直接跑 Playwright 的一律带 `NERVE_VERSION=0.1.0-dev NERVE_COMMIT=$(git rev-parse HEAD)`（之前 `make build`，它写进 `bin/nerve` 的就是这个提交）；下文写作 `$NV`。
- **容器**：本段新起的容器、网络与 compose 项目带 `nerve-p7c-` 前缀（`nerve-p7c-measure-*` 旁车、`nerve-p7c-probe-*`）；compose 的夹具照旧用 `nerve-p7b-compose-`、演练照旧 `nerve-p7b-drill-`（不改已有夹具的前缀）；夹具与脚本只删自己的、删完数为 0（旁车先删、再 `down -v`）；每套之前 `python3 L/wait-containers.py`（compose 的项目另数为 0）；不 `docker pull` 别的镜像。
- **环境变量**：`NERVE_RELEASE_PROGRAM`、`NERVE_RELEASE_IMAGE` 本机走夹具的默认，`CI` 为真时必给（T12）；原件 `NERVE_DRILL_EVIDENCE`、`NERVE_MEASURE_EVIDENCE` 必给——“不给即失败”与默认值都在夹具里（`--list` 不要它们）。
- **对外的请求**：没有。K13 (page) 以 `context.route` 把 `https://github.com/**` 答成本地的一张 200 小页（spec R3）；巡检的自检只插内联脚本、只发往 `127.0.0.2`。
- **回归的边界**：既有断言不改，除了 spec §2.14 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。
- **范围**：只动各 Task 列的文件（`RB` 只在 T11 的两行 `paths` 与 T12）；`ci.yml`、`RL`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum`、`deploy/compose.yaml`、`deploy/Dockerfile`、`deploy/smoke.sh` 不动；`deploy/` 只有 T12 新建的 `release-inputs.sh`；`package.json` 只有 12 行许可证与 `e2e/package.json` 一行脚本。快核二十三项（spec §2.13）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；W11 (page)（修复在 main 的 `6743681c`、不在本分支）在分支 CI 上照 2026-11-08 的规则重跑一次失败的作业；本机的代理 TUN（e2e、演练与实测只用 `127.0.0.1`；T8 之前先核、mid 之前再核，见那两节）；Docker Hub 的限流报主控（§15 B6）；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/build/ci/docs(M8/P7)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并、不触发工作流。

## Review Focus

1. **源码地址是运行的提交的**（T7、T8；K13，§15 E 第 13 条）：配置的校验挡住回落不了的模板；提交只认 40 位小写十六进制，`unknown` 回落到前两段路径；接口与页面两版经同一个 `expectSourceOfTheRunningCommit`、读同一份 `config.yaml` 的默认值；新标签页 `noopener`。钉：`t7-mut-validate-segments`、`-fallback`、`-hex`、`-handler`、`-wire`，`t8-mut-open`、`-noopener`、`-page-import`。
2. **配置的三处与 README 的表照守，已有的测试只改点名的几处**（T7；re-123 m1 与起草者的自查）：`instance` 一节进结构体、`config.yaml`、启动日志与 README 的表；`load_test.go` 先纯搬移地拆，再在 `load_fixture_test.go` 的 `testBase` 加一行；`validConfig()`、`TestValidateReportsEveryInvalidKey`、`embed_test.go`、`get_info_test.go` 照 spec §2.14 改。钉：`t7-mut-log`、`-yaml`。
3. **对应源码与分发的编译物一致、不会悄悄落后、也不缺**（T9；B5-1，re-123 I1，re-124 m1、m5）：1375 个还原的逐字节相同、补写的只有一个且哈希记在出处里、包里没有 map 的 240 个恰是 `dist-unmapped/` 的且逐字节相同、`LICENSE` 与 `package.json` 与包里逐字节相同、`TPP` 根上恰五样、版本与锁文件的完整性哈希对得上；`PS` 在 `make lint-web`；第一个提交带 `PS`、样本与 knip 的 `ignore`、`entry`。钉：`t9-mut-byte`、`-extra`、`-hand`、`-version`、`-unmapped`、`-license`、`-self`。
4. **“全应用”由构建给出**（T10；M4-06*）：路由清单每个有路径的路由（含 `*`）都在巡检表里；逐页的两句断言都是活的（两步自检）；表情选择器真的会被抓到。钉：`t10-mut-table`、`-emoji`、`-assert`。
5. **静态的两道**（T6）：许可证字段不回退、不误改；网页源码里新的绝对地址不在允许表即红、例外逐条带理由。钉：`t6-mut-license`、`-url`、`-css`。
6. **实测的数是真的、判线是严的**（T11、T12；K16，M2-2；re-123 I5）：旁车读的是 nerve 的那个进程与它的 cgroup；预热取了构建里的每个资源；GC 一行以预热结束为零点；⑤ 不撞限流的桶、429 为 0；600 秒的 `RssAnon` 判以 50 × 10⁶ 字节（负责人对 Q2 的回答；`VmRSS`、`RssFile` 照记、不判）；runner 的数与本机的分开记、只有 runner 的算数；M2 的六项都有数、测法与结论。钉：`t11-mut-limit`、`-sidecar`、`-assets`、`-gctrace`、`-evidence`、`-gate`（突发 `"1"`）、`-batch`、`-gc-zero`。
7. **上 runner 的是发布物，作业里谁也不挡谁，发布的全路不能丢掉它，触发只在发布专用的文件**（T5、T11、T12；负责人的 (B)、两个条件与对 `paths` 的回答）：`CI` 上必给两个变量、包以 `SHA256SUMS` 核、镜像里的程序就是核过的那一个；compose 的三条 → 演练 → 实测 → 基准，各带 `if`，印原件 `always()`；`runtime` 只在检查运行、`runtime-release` 只在上传路且 `needs: build`；检查运行不上传；`paths` 恰是名单（33 项，不含共用夹具与 README）。钉：`t5-mut-paths-extra`、`-paths-missing`，`t12-mut-inputs`、`-if`、`-ci-default`、`-sums`、`-tag`、`-bin`。
8. **发布工作流的守卫与声明工具**（T3–T5；`SR7a` §7）：拆是纯搬移（输出与声明逐字节相同）；样本先钉住再拆；G1–G3 各红得了。钉：`t3-mut-*`、`t3-mut2-*`、`t4-mut-*`、`t5-mut-*`。
9. **对等与名单**（T7、T8、T11）：K13 在 T7 的提交上仍“缺页面版”、T8 进 `pairs`；K16 归命令行类；`TP` 没有 `until`。钉：`t8-mut-page-import`、快核 `parity`。
10. **没有任何对外的发布动作，`ci.yml` 不动**（全段）：快核 `ci-scope`；检查运行照 `rb-expected.py` 等、制品数 0。
11. **余量**（T2、mid、T12、CI）：e2e 最坏一片 +100 秒（T10 以本机秒数重估）、web +5 秒、第 0 路 +3 秒（911，60.7%），都在八成之下；`runtime` 约 25–29 分钟对 40 分钟（62.5%–72.5%）。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| 手登与标准库的两处 `cover()`、三个半条件各有样本 | `t3-self` | `t3-mut-hand-cover`、`-std-cover`、`-goos`、`-texts`、`-fallback`（拆前），`t3-mut2-*`（拆后）→ 各点名那个样本 | `notices-read.mjs` 的 `:389`、`:291`、`:110`、`:317`；`-fallback` 的旧串 `s === "fallback" ? !extra.includes(id) :`（`:275`，起草核过 1 处）换成 `s === "fallback" ? false :` | T3 |
| 拆是纯搬移 | `t3-dist-before`、`t3-dist-after`、`t3-self-diff` | —（两份 `THIRD_PARTY_NOTICES` 的 sha256 与 `--self-check` 的输出相同） | — | T3 |
| 单一标识的覆盖看根上的许可证文件；`<copyright>`；登记的形状；构建输入 | `t4-red-self`、`t4-self`、`t4-dist` | `t4-mut-root`、`-placeholder`、`-go-placeholder`、`-shape`、`-inputs` → 样本；`t4-mut-registry-input` → `make dist` 的声明一步 | `notices-judge.mjs` 新写的四处（T4 核） | T4 |
| `RL` 的已发布即停、推之前读远端、发布说明；`RB` 的 `paths` 恰是名单 | `t5-workflows`、`t5-workflows-self` | `t5-mut-g1`、`-g2`、`-g3` → 点名 G1–G3；`t5-mut-rule` → 样本；`t5-mut-paths-extra`（加 `README.md`）、`-paths-missing`（删 `deploy/smoke.sh`）→ 点名那一项 | `RL` 的 `      - name: Not yet released`、`if raw=$(docker buildx imagetools inspect --raw "$ref" 2>/dev/null); then`、`test -f "docs/release-notes/v$BASE.md" \|\|`（起草核过各 1 处）；`RB` 的 `      - pnpm-lock.yaml`、`      - deploy/smoke.sh`（各 1 处） | T5 |
| 许可证字段是 `AGPL-3.0-only` | `t6-keywords`、`t6-licenses` | `t6-mut-license` → `package-license` 点名那一行 | `web/apps/web/package.json` 的 `"license": "AGPL-3.0-only",`（T6 之后 1 处） | T6 |
| 网页源码没有新的第三方地址 | `t6-keywords`、`t6-urls` | `t6-mut-url` → `web-absolute-urls` 与例外“不再匹配”；`t6-mut-css` → 命中 | `export const REPOSITORY_URL = "https://github.com/open-nerve/NerveProject";`（起草核过 1 处）；`index.css` 的首行（T6 核） | T6 |
| 源码地址的配置与校验 | `t7-split-before`、`t7-split-after`、`t7-config` | `t7-mut-validate-segments` → `instance_test.go` 那一格；`t7-mut-log` → `TestStartupLogNamesEveryKey`；`t7-mut-yaml` → `TestConfigYAMLListsEveryKey` 与 D1 | `instance.go` 新写的（T7 核）；`config.yaml` 的 `source_url:` 一行 | T7 |
| 模板换提交、提交不明时回落 | `t7-domain`、`t7-handler`、`t7-k13-api`、`t7-s3` | `t7-mut-fallback`、`-hex` → `source_url_test.go` 的 `unknown` 格；`t7-mut-handler` → `handler_test.go` 的逐字比（不是契约测试，re-123 m4）；`t7-mut-wire` → K13 (API) | `source_url.go`、`handler.go`、`app_serve.go` 新写的（T7 核） | T7 |
| 帮助菜单的“源代码”打开运行提交的源码 | `t8-unit`、`t8-k13-page`、`t8-pages-3`、`t8-parity` | `t8-mut-open`、`-noopener` → 单测与 K13 (page)；`t8-mut-key`（zh-CN）→ `check:sync`（另 `t8-mut-key-en` → `i18n-keys`）；`t8-mut-page-import` → `parity.mjs` | `root.tsx` 新写的 `window.open(` 一行（T8 核） | T8 |
| propel 的对应源码与 npm 包一致、不缺 | `t9-propel`、`t9-propel-self`、`t9-knip-first`、`t9-lint-web` | `t9-mut-byte`、`-extra`、`-hand`、`-version`、`-unmapped`（⑤）、`-license`（①）、`-self` → `PS` 点名 | `TPP` 里 T9 当场选的一个文件；`TPP/package.json` 的 `"version": "0.3.0",`；`TPP/dist-unmapped/styles/variables.css` 与 `TPP/LICENSE` 的一行（T9 核） | T9 |
| 全应用没有发往别处的请求、没有 CSP 违规 | `t10-routes`、`t10-tour`、`t10-pages-3`、`t10-bundle-hosts` | `t10-mut-table` → 路由的覆盖；`t10-mut-emoji` → ②的 CSP 违规；`t10-mut-assert` → 自检一（只有 CSP 违规的那一步） | `emojibaseUrl={EMOJIBASE_URL}`（起草核过 1 处）；`whole-app-pages.ts` 的 `api-docs` 一项（T10 核） | T10 |
| 内存与 M2 的六项（本机预览） | `t11-release-measure`、`t11-bench` | `t11-mut-limit`、`-sidecar`、`-assets`、`-gctrace`、`-evidence` → 各那一句；`t11-mut-gate`（override 的 `NERVE_RATELIMIT__AUTH_FAILURE__BURST: "1"`）→ “60 个及以内没有 429”点名 30 那一轮；`t11-mut-batch`（⑤ 90 → 150）→ “每个回答 200”；`t11-mut-gc-zero`（`A` 取 0）→ “`A` 不小于预热的时长” | `EF/measure.ts`、`ED/k16-memory.spec.ts` 新写的（T11 核） | T11 |
| 上 runner 的是发布物；作业的分法与次序 | `t12-workflows`、`t12-inputs-probe`、`t12-paths-probe`、`ci2-rb` | `t12-mut-inputs`、`-if` → `WF` 点名；`t12-mut-ci-default` → 夹具；`t12-mut-sums`、`-tag`、`-bin` → 探针的那个情形（每个情形之前 `docker rmi`） | 多行旧串，从步骤名 `      - name: Release inputs (runtime)` 起到它的 `run`，与 `      - name: Drill (runtime)` 加下一行的 `if`（步骤名带作业的后缀，各恰一处，re-124 m6）；`release-inputs.sh` 的三处（T12 核） | T12 |

## Tasks

### T1 P7b 的回填与本段阶段记录的骨架（spec §2.1）

**Files**（5 个）：Modify：`SR7b`（`docs/v0/M8-open-release/reviews/P7b-deploy-review.md`）、`docs/v0/M8-open-release/specs/P7b-deploy.md`、`docs/v0/M8-open-release/plans/P7b-deploy.md`、`D`（`:527`）；Create：`SR`（`docs/v0/M8-open-release/reviews/P7c-measure-agpl-review.md`）。

- [ ] **Step 1 重核**：`git rev-parse HEAD 6ec0a833 6ec0a833^1 6ec0a833^2 7037e451 6743681c 6743681c^1 6743681c^2`、`git log --oneline -3 main`（W11 修复的合并 `6743681c` 在 main 上、不是本分支的祖先）；`t1-p7b-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7b-integration-20261214` 的文件数，对 4590 与 manifest 的 sha256 `47640a3c…`）；`t1-p7b-numbers`（台账脚本 `L/t1-p7b-numbers.py`：读 `B/ci-main`、`ci-main2`、`ci-mainrb` 的 `summary.txt` 与 `jobs.json`，以 `/usr/bin/grep -H` 逐个作业日志读 bootstrap 的秒数，对 spec §2.1 的每个数）；W11 修复之后的 main CI 以 `L/ci-fetch.sh w11 <run>` 取原件再核（主控给 run）。不符以原件为准、写台账。
- [ ] **Step 2 回填**：spec §2.1 第 1–3 项（`wc -l D` 前后相同）；P7b spec §4 逐条对 `SR7b` 核了再勾（每条带出处），核的过程一条一行写台账。
- [ ] **Step 3 骨架与检查**：第 4 项；`t1-doc-links`（`python3 L/doc-links.py`）、`t1-tables`（`python3 L/t12-tables.py` 改到的五份）、`t1-design-lines`；提交 `docs(M8/P7): P7b 的收尾回填——合并 6ec0a833、main CI 49145891919（attempt 1 只红在 W11 (page) 的测试竞态，attempt 2 七个作业全绿）、main 上的检查运行 49145891924（制品数 0）、W11 修复的合并 6743681c 与 main CI、归档；P7b spec 的验收逐条勾上；设计 §14 的 P7b 一行；P7c 阶段记录的骨架`。

### T2 基线（spec §2.2；只出台账，之后主控做检查点 0）

**Files**：无（台账；`L/t2-propel-map.py`、`L/t2-memory-probe.sh` 是台账脚本）。

- [ ] **Step 1**：`t2-default-list`、`t2-m8pages-list`、`t2-release-lists`（末行写进 `L/t2-default-total.txt`、`L/t2-m8pages-total.txt`、`L/t2-release-lists.txt`）、`t2-tools`、`t2-docker`、`t2-kept-images`、`t2-licenses`（12 行）、`t2-urls`（与 `draft-urls2` 的命中相同）、`t2-cdn`（空）、`t2-config-keys`。
- [ ] **Step 2 propel**：写 `L/t2-propel-map.py`（`-I` 跑；以起草的 `L/draft2-propel-unmapped.py` 为底：读 `web/packages/propel/node_modules/@makeplane/propel` 的 `realpath`、`package.json` 与 `dist/`；同一路径在几个 map 里全文必相同；印还原的个数与字节、缺的、树哈希、锁文件的完整性哈希、没有 `.map` 的 `.js`/`.css` 个数、源没有还原又不在补写名单里的 `.d.ts` 个数、合计与绝对地址）；`t2-propel-map`（1375、缺 `src/internal/variant-props.ts`、1,821,742 字节、`746339f0…`、`sha512-nGhiE42v…`、121、119、240 个 370,095 字节、没有绝对地址；与 spec §2.2 不同即停、报告）。
- [ ] **Step 3 内存的预览**：`t2-dist`、`t2-image`（`make dist VERSION=0.0.0-local.1`、`make image ARCH=arm64 VERSION=0.0.0-local.1`）；写 `L/t2-memory-probe.sh`（spec §2.2；`trap` 先删旁车、再删 `nerve-p7c-probe-<随机>` 的项目）；`wait-containers`；`t2-memory-probe`；之后数为 0（`t2-probe-left`）。**180 秒的 `VmRSS` 过 45 MB 即停、报告主控**，报告带 `RssAnon` 与 `RssFile`（spec §7 Q2）。（T2 照此停过、报过，之后跑满 600 秒；负责人 2026-12-16 答 Q2：K16 判 600 秒的 `RssAnon`。）
- [ ] **Step 4**：`t2-margin-dry`（与 `draft2-margin-dry` 逐字节相同）；`t2-lint-web`、`t2-test-web`（本机秒数）；`t2-rb-paths`（`RB` 的 `paths` 对本 plan 列的全部文件：T3/T4 的 `tools/notices*`、T9 的 `Makefile`、`NOTICE`，T11、T12 的 `RB`；T11、T12 之后 `paths` 多的十七样另记，spec §2.12）。写台账，不提交。

### 检查点 0（主控，T2 之后）

- [ ] `sh L/gates.sh cp0`；`bash L/cp1-quick.sh cp0q` 只作底（多数名单还没写，红是预期的，不算）。

### T3 声明工具：钉住样本，再拆 `notices-read.mjs`（spec §2.3）

**Files**（6 个，至多 7 个）：Create：`tools/notices-spdx.mjs`、`tools/notices-judge.mjs`；Modify：`tools/notices-read.mjs`、`tools/notices.mjs`（导入）、`tools/notices-samples.mjs`、`knip.jsonc`（注释里“由它导入”的名单）；可能：`tools/notices-world.mjs`（新样本要的小世界）。

- [ ] **Step 1 样本**：五个世界样本（spec §2.3 ①–⑤）；`t3-self`（`node tools/notices.mjs --self-check` 过）；`t3-mut-hand-cover`、`-std-cover`、`-goos`、`-texts`、`-fallback`（各点名那个样本；锚先以 `grep -cF` 核；`-fallback` 照“性质与变异”表的旧串与新串）。
- [ ] **Step 2 拆之前的底**：`t3-dist-before`（`make dist VERSION=0.0.0-local.1`，两份 `THIRD_PARTY_NOTICES` 与 `--self-check` 的输出存 sha256）。
- [ ] **Step 3 拆**：纯搬移（spec §2.3 的三份；函数体一字不改，只改导入与导出）；`t3-lines`（约 90、170、160 行，各 ≤ 260、`notices.mjs` ≤ 310）；`t3-dist-after`、`t3-self-diff`（与 Step 2 的 sha256 相同）；`t3-mut2-*`（五个变异在新文件里各重跑一次）。
- [ ] **Step 4**：`t3-lint-web`、`t3-knip`；提交两个：`test(M8/P7): 声明工具的样本钉住手登与标准库两处 cover() 与三个半条件（GOOS、texts 的有无、回落的标识）——去掉任一处 --self-check 即红（P7a 限定复核 R4）`；`refactor(M8/P7): notices-read.mjs 拆成 notices-spdx.mjs（文件名与 SPDX）、notices-read.mjs（读）、notices-judge.mjs（判），纯搬移，--self-check 与 make dist 的两份声明逐字节相同`。

### T4 声明工具：四个缺口（spec §2.4）

**Files**（4 个，至多 6 个）：Modify：`tools/notices-judge.mjs`、`tools/notices.mjs`（`registryProblems` 拆出与调用）、`tools/notices-samples.mjs`、`tools/notices.json`（`web.inputs`）；可能：`tools/notices-world.mjs`、`tools/notices-read.mjs`（网页包的“根上的许可证文件”要多读一项时）。

- [ ] **Step 1 RED**：四处的样本（spec §2.4 第 1–4 条，每条一过一不过；第 1 条三种）；判法的占位让新样本全红：`t4-red-self`。
- [ ] **Step 2 GREEN**：写判法；`t4-self`；`t4-dist`（今天的树应一个实例也没有；有即照实登记 `notices.json` 并写台账）；`t4-lines`。
- [ ] **Step 3 变异**：`t4-mut-root`、`-placeholder`、`-go-placeholder`、`-shape`、`-inputs`（`--self-check`）、`-registry-input`（`make dist`）。
- [ ] **Step 4**：`t4-lint-web`、`t4-knip`；提交 `fix(M8/P7): 声明工具补四个缺口——单一标识只在根上有许可证文件时自动覆盖（只有 NOTICE、只在深处、深处另有许可证文件都要 web.covers 写明）、回落的文本恰一个 <copyright> 而 Go 的 texts 不得有、登记的空值与缺名缺版本的项拒、构建的输入（emojibase-data、tailwindcss）以 web.inputs 核在印出的包里（P7a 整审 M8）`。

### T5 发布工作流的三条规则与 `RB` 的 `paths` 名单（spec §2.5）

**Files**（5 个）：Create：`tools/workflows-samples-rb.mjs`、`tools/release-build-paths.mjs`；Modify：`tools/workflows-samples.mjs`、`WF`、`knip.jsonc`（注释）。

- [ ] **Step 1 拆**：纯搬移（`SAMPLES` 次序与内容不变）；`t5-self-before`、`t5-self-after`（`node tools/workflows.mjs --self-check` 的输出相同）；提交 `refactor(M8/P7): workflows-samples.mjs 拆出 release-build.yml 的样本 workflows-samples-rb.mjs，纯搬移，--self-check 的输出相同`。
- [ ] **Step 2 RED → GREEN**：G1–G3 的样本（spec §2.5，每条至少两个不过）与 `paths` 一条的四个样本先红（`t5-red-self`），再写三条规则与 `paths` 一条（名单 `tools/release-build-paths.mjs` 此时是今天的 16 项，按组注明来由）：`t5-workflows-self`、`t5-workflows`（真文件过）。
- [ ] **Step 3 变异**：`t5-mut-g1`、`-g2`、`-g3`（改 `RL` 只在 `mutate.py` 里）、`-rule`、`-paths-extra`、`-paths-missing`（改 `RB` 只在 `mutate.py` 里）。
- [ ] **Step 4**：`t5-lint-web`、`t5-knip`、`t5-lines`；提交 `ci(M8/P7): tools/workflows.mjs 守 release.yml 的两道发布守卫与发布说明一步——publish 在任何推送与建发布之前查“未发布”且只放行 release not found、推每个引用之前读远端并比配置摘要、version 核 docs/release-notes/v$BASE.md 在（P7a 限定复核 R2）；release-build.yml 的 paths 恰是 tools/release-build-paths.mjs 的名单，新加发布专用文件的提交两处一起改（re-124 重要 1，负责人 2026-12-16）`。

### T6 许可证字段与两条关键词规则（spec §2.6）

**Files**（13 个）：Modify：12 个 `package.json`（`web/apps/web`、`web/packages/{constants,editor,hooks,i18n,propel,shared-state,tailwind-config,types,typescript-config,ui,utils}`）、`KW`。

- [ ] **Step 1 RED**：两条规则与样本、三条例外先进 `KW`；`t6-red-keywords`（`node tools/keywords.mjs` 点名 12 行许可证，exit 1）；`t6-urls`（以定稿的 `files` 重做普查，与 `draft-urls2` 对照）。
- [ ] **Step 2 GREEN**：12 个字段；`t6-keywords`、`t6-licenses`（M1-3 的关闭条件为空）、`t6-lock`（`pnpm install --frozen-lockfile` 之后锁文件不变）、`t6-dist`（与 `t4-dist` 的两份声明相同）。
- [ ] **Step 3 变异**：`t6-mut-license`、`-url`、`-css`。
- [ ] **Step 4**：`t6-lint-web`、`t6-knip`；`t6-keywords-lines`（`git diff -U0 6ec0a8334128f01a6703a4e1c2da1af006d7928c..HEAD -- tools/keywords.json` 的 +/- 行，提交之后写进 `L/t6-keywords-lines.txt`）；提交 `build(M8/P7): 来自 Plane 的 12 个 package.json 的许可证字段改为 AGPL-3.0-only（M1-3）；关键词守卫加 package-license（仓库自己的 package.json 只许 AGPL-3.0-only）与 web-absolute-urls（网页源码里的绝对地址只许命名空间、例子与本机，三条例外各写理由，M4-06* 的静态一半）`。

### 分支 CI 1（主控，T6 之后）

- [ ] 推送准确的 HEAD（分支第一次推送；`rb-expected.py 6ec0a8334128f01a6703a4e1c2da1af006d7928c <HEAD>` 必为 yes——T3、T4 的 `tools/notices*`），`sh L/wait-run.sh codex/m8-p7c <全 SHA>`、`sh L/wait-run.sh codex/m8-p7c <全 SHA> release-build.yml`；`ci1-fetch`、`ci1-rb-fetch`。核：七个作业全绿、e2e 640 条；两个 `check` 绿、制品数 0；以实测重算余量。

### T7 `instance.source_url` 与 `GET /instance`（spec §2.7）

**Files**（三个提交：拆 2 个；配置 10 个；契约与模块 22 个）：① Create：`PF/config/load_fixture_test.go`；Modify：`PF/config/load_test.go`。② Create：`PF/config/instance.go`、`PF/config/instance_test.go`；Modify：`PF/config/config.go`、`PF/config/validate.go`、`PF/config/validate_test.go`、`PF/config/load_fixture_test.go`、`PF/config/load_test.go`、`server/configs/config.yaml`、`server/configs/embed_test.go`、`README.md`。③ Create：`IN/domain/source_url.go`、`IN/domain/source_url_test.go`、`EA/instance.ts`；Modify：`api/modules/instance.yaml`、`api/dist/openapi.yaml`、`PF/apidoc/openapi.json`、`IN/adapter/http/gen/server.gen.go`、`web/packages/api-client/src/schema.gen.ts`、`IN/domain/info.go`、`IN/app/get_info.go`、`IN/app/get_info_test.go`、`IN/module.go`、`IN/adapter/http/handler.go`、`IN/adapter/http/handler_test.go`、`SV/bootstrap/app_serve.go`、`WEB/components/global/version-number.test.tsx`、`WEB/components/inbox/content/detail.images.test.tsx`、`WEB/components/inbox/content/widgets.test.tsx`、`WEB/store/asset/fake-assets.ts`、`ES/smoke/s3-instance-info.spec.ts`、`ES/release/k13-instance-build.spec.ts`、`TP`（K13 的 `why`）。

- [ ] **Step 1 拆**：`t7-split-before`（`cd server && go test -count=1 -v ./internal/platform/config/ 2>&1 | grep -c '^--- PASS'`）；`testBase`、`embedded`、`writeFile` 纯搬移到 `load_fixture_test.go`；`t7-split-after`（同一条，数相同）、`t7-split-lines`（`load_test.go` ≤ 400）；提交 `refactor(M8/P7): load_test.go 的共用基底 testBase 与 embedded、writeFile 两个助手纯搬移到 load_fixture_test.go（461 行先拆再加，M8 P7c spec §2.7）`。
- [ ] **Step 2 配置 RED → GREEN**：`instance_test.go` 的各格（spec §2.7）先红（`t7-config-red`），再写 `instance.go`、接进 `Config`、`LogValue`、`validate`，`config.yaml` 一节；照 spec §2.14 改已有测试（`testBase` 一行、`load_test.go:195` 同一行的 `Instance`、`validConfig()`、`TestValidateReportsEveryInvalidKey` 的 `want`、`embed_test.go:78` 那一个三行共用的 `want`，逐个写台账）；`t7-config`（`cd server && go test -count=1 ./internal/platform/config/ ./configs/`）；README 的表一行与“运维”的“源码地址”；`t7-deploy-docs`、`t7-doc-links`、`t7-readme-lines`；`t7-mut-validate-segments`、`-log`、`-yaml`。提交 `feat(M8/P7): 配置 instance.source_url——运行的构建的源码地址的模板，默认 https://github.com/open-nerve/NerveProject/tree/{commit}，{commit} 独占一段、之前至少两段，载入时校验；config.yaml、启动日志与 README 的配置参考同步（K13，§15 E 第 13 条）`。
- [ ] **Step 3 契约**：`instance.yaml` 的 `source_url`（不写 `examples`，形状写进说明，re-124 m3）；`make gen`；`t7-gen-check`、`t7-lint-api`。
- [ ] **Step 4 模块 RED → GREEN**：`source_url_test.go`、`get_info_test.go`（已有的一格改调用与 `want`，另加一格）、`handler_test.go` 的期望与 `:69` 的 `NewGetInfo` 调用（改已有测试）先红（`t7-domain-red`），再写 `source_url.go` 与一路；`t7-domain`、`t7-handler`（`go test -count=1 ./internal/modules/instance/...`）、`t7-bootstrap`（`./internal/bootstrap/ -run 'Instance'`）、`t7-lint-go`。
- [ ] **Step 5 网页的类型与 e2e**：四处字面量补 `source_url`（改已有测试）；`t7-web`（`pnpm --filter web exec react-router typegen` 之后 `tsc` 与相关的 Vitest）；`EA/instance.ts`、S3 与 K13 (API)（改已有测试）；`make build`；`t7-k13-api`、`t7-s3`（`cd e2e && $NV pnpm exec playwright test --project=chromium --grep 'K13 \(API\)|S3:'`）；`t7-parity`（K13 仍缺页面版）。
- [ ] **Step 6 变异**：`t7-mut-fallback`、`-hex`、`-handler`（失败处是 `handler_test.go` 的逐字比）、`-wire`（之后还原、`make build`）。
- [ ] **Step 7**：`t7-lint-web`、`t7-knip`；提交 `feat(M8/P7): GET /instance 回答 source_url——instance.source_url 换上运行的提交（40 位小写十六进制），提交不明时回落到地址的前两段路径；契约先行、生成物、instance 模块的纯函数与一路接线；S3 与 K13 (API) 核它（K13 的源码一半，接口版）`。

### T8 之前（主控）：核 TUN（re-124 o9）

- [ ] 看代理软件的状态，或 `netstat -rn | grep 198.18`（写台账）：T8 Step 2 的 `t8-pages-3` 是本段第一次在本机跑 Firefox 的页面故事；开着就请负责人在那一次关掉；关不掉，K13 (page) 的 Firefox 一格写“未验证（环境）”并告知负责人。

### T8 帮助菜单的“源代码”与 K13 的页面版（spec §2.8）

**Files**（7 个，至多 8 个）：Create：`ES/release/k13-help-menu-source.spec.ts`；Modify：`WEB/components/workspace/sidebar/help-section/root.tsx`、`root.test.tsx`、`web/packages/i18n/src/locales/en/common.json`、`web/packages/i18n/src/locales/zh-CN/common.json`、`docs/v0/frontend-changes.md`、`TP`；可能：`E/playwright.m8-pages.config.ts`（只在 K13 (page) 的标题不合 `grep` 时）。

- [ ] **Step 1 RED**：单测三格（mock 加 `source_url` 是改已有测试）与 K13 (page)；`t8-unit-red`、`t8-k13-page-red`（`make build` 之后，`cd e2e && $NV pnpm exec playwright test --project=chromium --grep 'K13 \(page\)'`）。
- [ ] **Step 2 GREEN**：菜单项、i18n 两个键；`t8-unit`、`t8-i18n`；`make build`；`t8-k13-page`（同上一条命令）、`t8-pages-3`（`cd e2e && $NV pnpm exec playwright test --config=playwright.m8-pages.config.ts --grep 'K13 \(page\)' --project=chromium --project=firefox`，WebKit 另一次 `--project=webkit --workers=2`；Firefox 红在启动页时照 T8 之前那一条处理）。
- [ ] **Step 3 成对**：`TP` 的 K13 进 `pairs`；`t8-parity`（18 对）；前端改动清单一行。
- [ ] **Step 4 变异**：`t8-mut-open`、`-noopener`、`-key`、`-page-import`。
- [ ] **Step 5**：`t8-lint-web`、`t8-knip`、`t8-test-web`、`t8-doc-links`；`t8-web-files`（`git diff --name-status 6ec0a8334128f01a6703a4e1c2da1af006d7928c..HEAD -- web | sort`，提交之后写进 `L/t8-web-files.txt`）；提交 `feat(M8/P7): 帮助菜单在“API 文档”之后加“源代码”，新标签页打开 GET /instance 的 source_url（noopener）；K13 (page) 与 K13 (API) 成对、调同一个 expectSourceOfTheRunningCommit（K13 的源码一半，页面版）`。

### T9 propel 的对应源码与 AGPL 的说明（spec §2.9）

**Files**（1627 个：`TPP` 1619 个——`src/` 的 1375 个还原与 1 个补写、`dist-unmapped/` 的 240 个原样、`LICENSE`、`package.json`、`README.md`；其余 8 个）：Create：`TPP/**`、`tools/propel-source.mjs`、`tools/propel-source-samples.mjs`；Modify：`knip.jsonc`（`ignore`、`entry` 与注释）、`Makefile`（`lint-web` 两行与说明）、`docs/v0/frontend-changes.md`、`README.md`（“版权”）、`NOTICE`、`docs/release-notes/v0.1.0.md`。

- [ ] **Step 1 样本先行**：`propel-source-samples.mjs`（spec §2.9 列的十一种不过与一过，含 ⑤ 的四种——包多一个没有 map 的入口、一份 CSS 差一个字节、`dist-unmapped/` 多一个文件、包里一个源没有还原的 `.d.ts` 而目录里没有——、①的 `LICENSE` 差一个字节、⑥的根上多一个文件）；占位的判法：`t9-red-self`。
- [ ] **Step 2 GREEN 与还原**：写 `PS`（①–⑥）；`t9-propel-red`（`TPP` 还不在：exit 1、点名）；`node tools/propel-source.mjs --write`（写 `src/` 的还原与 `dist-unmapped/`）；补写 `variant-props.ts`（照 `dist/internal/variant-props.d.ts`）、`LICENSE`、`package.json`（包里原样）、`README.md`（出处、三类分开数、`src/X/index.ts` 对应 `dist-unmapped/X/index.js` 加 `index.d.ts`、哈希）；`t9-propel`、`t9-propel-self`、`t9-count`（`find third_party -type f | wc -l` 为 1619）；`t9-keywords`（`TPP` 没有命中）、`t9-propel-urls`（`TPP` 里的绝对地址只有 `www.w3.org`，`dist-unmapped/` 里没有）。
- [ ] **Step 3 第一个提交**（re-123 I4、re-124 m1）：`TPP`、`PS` 与它的样本、`knip.jsonc` 的 `"ignore": ["third_party/**"]`、`entry` 加 `tools/propel-source.mjs` 与注释；`git status --porcelain -- tools` 为空（工作区里没有未提交的 `tools/` 文件，写台账）；`t9-knip-first`（`make knip`，在这棵树上）、`t9-lint-web-first`；knip 因 `ignore` 给出配置提示而红时改用 spec §2.9 的 `project` 写法、写台账；提交 `build(M8/P7): third_party/makeplane-propel-0.3.0——@makeplane/propel 0.3.0 的对应源码，从 npm 包的 source map 还原 1375 个文件、补写只有类型的 src/internal/variant-props.ts，包里没有 source map 的 240 个（118 个入口模块与类型声明、menu-footer.d.ts、3 份 Tailwind 源 CSS）原样收进 dist-unmapped/，与 LICENSE、package.json 与出处；tools/propel-source.mjs 核它与锁定的 npm 包一致（source map 的全文、dist-unmapped/、LICENSE 与 package.json 逐字节相同，根上恰五样，补写的哈希不变）；knip 忽略 third_party（B5-1，re-123 I1、I4，re-124 m1、m5）`。
- [ ] **Step 4 接线与文档**：`Makefile` 的两行与说明；前端改动清单、README、`NOTICE`、发布说明（spec §2.9）；`t9-lint-web`、`t9-knip`、`t9-doc-links`、`t9-deploy-docs`、`t9-dist`（`NOTICE` 进两个 `tar.gz`）。
- [ ] **Step 5 变异**：`t9-mut-byte`、`-extra`（台账脚本建、跑完删）、`-hand`、`-version`、`-unmapped`、`-license`、`-self`。
- [ ] **Step 6**：`t9-third-party-files`、`t9-makefile-lines`（提交之后写进 `L/t9-*.txt`）；提交 `build(M8/P7): make lint-web 跑 tools/propel-source.mjs 与它的 --self-check；前端改动清单、README、NOTICE 与发布说明写 AGPL 第 5(a)、5(d)、13 条的解读与对应源码的位置（M1-5，§15 E）`。

### T10 全应用的第三方请求与 CSP（spec §2.10）

**Files**（6 个，至多 7 个）：Create：`EF/whole-app-pages.ts`、`ES/release/whole-app-requests.spec.ts`；Modify：`EF/route-modules.ts`（导出 `manifestRoutes()`）、`E/playwright.m8-pages.config.ts`、`docs/release-notes/v0.1.0.md`（“已知限制”的排序一句）；可能：`EF/browser.ts`（`expectNothingElsewhere` 放这里时）、某个已有的 `EF` 造数据的助手（只加导出）。

- [ ] **Step 1 路由的覆盖**：`manifestRoutes()` 与表（含 `*` → 一个不存在的地址）；`make build`；`t10-routes`（纯检查过；表与清单逐个对上，写台账）。
- [ ] **Step 2 三条页面测试与两步自检**：各 `test.setTimeout(180_000)`；`t10-tour`（`cd e2e && $NV pnpm exec playwright test --project=chromium --grep 'whole app'`，本机秒数写台账、以它重估 e2e 的增量：`python3 -I L/p7c-margin.py … --e2e <它>,<它>`）；`t10-pages-3`（`cd e2e && $NV pnpm exec playwright test --config=playwright.m8-pages.config.ts --grep 'whole app \(page\)' --project=chromium --project=firefox`，WebKit 另一次 `--project=webkit --workers=2`）；`t10-default-list`、`t10-m8pages-list`（末行写进 `L/t10-default-total.txt`、`L/t10-m8pages-total.txt`）。
- [ ] **Step 3 普查与排序**：`t10-bundle-hosts`（台账脚本；判为“会发出”的有即停）；`t10-order-audit`（两处）；`wait-containers`；`t10-order-probe`（compose 的 Postgres，`nerve-p7c-probe-*`，之后数 0）；发布说明“已知限制”的那一句照实；`t10-deploy-docs`。
- [ ] **Step 4 变异**：`t10-mut-table`、`-emoji`（之后还原、`make build`）、`-assert`（失败处是自检一）。
- [ ] **Step 5**：`t10-lint-web`、`t10-knip`；提交 `test(M8/P7): 全应用的巡检——构建的路由清单里每个有路径的页面（含 404）都在巡检表里，不登录、登录的工作区与三类设置逐页核没有发往别处的请求、没有 CSP 违规（两步自检证两句断言都是活的）；默认套件与 m8-pages 三个引擎；C.UTF-8 下按名字的两处列表次序写进发布说明的已知限制（M4-06*，P7b o10）`。

### mid（主控，T10 之后；spec §2.13，re-123 m2）

- [ ] **再核 TUN**（re-123 m6；T8 之前核过一次，re-124 o9）：同法再看一次、写台账；开着就请负责人在 Firefox 那一次运行时关掉；关不掉，A8、A10 的 Firefox 一格写“未验证（环境）”并告知负责人，旧的故事照 `cp1-base-ff` 的做法对 main。
- [ ] `sh L/final.sh mid` 全跑（七项门禁、`m8-pages` 三个引擎——带 `NERVE_COMMIT`——、`extra-release.sh`：实测一步在 T11 之前自己跳过）；快核里已写好的几项；以本机的增量重算余量（`python3 -I L/p7c-margin.py …`）。

### T11 实测：内存（K16）与 M2 的六项（spec §2.11）

**Files**（12 个；起草写的 13 个是数错了，T11 核）：Create：`EF/measure.ts`、`ED/k16-memory.spec.ts`、`E/playwright.release-measure.config.ts`、`SV/modules/identity/domain/password_bench_test.go`、`SV/modules/issue/adapter/http/bodyshape_bench_test.go`、`SV/modules/webhook/adapter/http/bodyshape_bench_test.go`；Modify：`EF/compose.ts`（`Installed` 加 `project`）、`E/package.json`（一行脚本）、`TP`（K16）、`RB` 与 `tools/release-build-paths.mjs`（`paths` 与名单各加 `e2e/fixtures/measure.ts`、`e2e/drills/k16-memory.spec.ts`，同一个提交，spec §2.5）；`README.md`（“运维”加“内存”一条，负责人对 Q2 的回答；override 的写法要补一句时一并）。

- [ ] **Step 1 夹具与基准**：读 `EF/compose.ts`、`EF/compose-project.ts`、`EF/drill.ts`、`EF/api.ts`、`deploy/compose.yaml`、README 的“安装”与“运维”、`config.yaml` 的 `ratelimit`；写 `EF/measure.ts`（旁车、`A` 的换算、GC 一行的选法、资源的取法、⑤ 的批）、配置与脚本；三个新基准（`issue`、`webhook` 的放在各自的 `adapter/http` 外部测试包，表取 `gen.BodyShapes()`）；`t11-bench`（四个，本机：`cd server && go test -run '^$' -bench . -benchmem -count 5 ./internal/modules/identity/domain/ ./internal/modules/identity/adapter/argon2/ ./internal/modules/issue/adapter/http/ ./internal/modules/webhook/adapter/http/`）；`t11-measure-list`（2 条）。
- [ ] **Step 2 跑**：`t11-dist`、`t11-image`；`wait-containers`；`t11-release-measure`（`cd e2e && unset CI; NERVE_VERSION=0.0.0-local.1 NERVE_COMMIT=$(git rev-parse HEAD) NERVE_MEASURE_EVIDENCE=<L>/t11-measure-evidence pnpm exec playwright test --config=playwright.release-measure.config.ts`，约 17 分钟）；之后数为 0（`t11-left`）。本机的数写台账（预览：`VmRSS`、`RssAnon`、`RssFile` 都记）；判 600 秒的 `RssAnon`（负责人对 Q2 的回答），它过线即停、报告主控（spec §7 Q2 的余下一问）。
- [ ] **Step 3 变异**：`t11-mut-limit`、`-sidecar`、`-assets`、`-gctrace`、`-evidence`、`-gate`（override 加 `NERVE_RATELIMIT__AUTH_FAILURE__BURST: "1"`，失败处点名 30 那一轮；各轮的 429 数写台账，re-124 m2）、`-batch`（⑤ 90 → 150）、`-gc-zero`（`A` 取 0）（各一套容器；`-gctrace`、`-assets`、`-gc-zero` 可只跑第一条，`-gate`、`-batch` 只跑第二条，T11 写明）。
- [ ] **Step 4**：README“运维”的内存一句（spec §2.11：常驻约 55 MB、其中约 35 MB 是程序文件页，一行）、`t11-readme-lines`（≤ 480）、`t11-deploy-docs`；`t11-parity`（K16 命令行类、没有 `until`）、`t11-workflows`（`paths` 与名单同加两样，`node tools/workflows.mjs` 过）、`t11-lint-go`、`t11-lint-web`、`t11-knip`；`t11-server-files`、`t11-package-lines`、`t11-release-lists`（五行：release-compose、release-drill、release-measure、m5-slow、m8-pages 的末行；提交之后写进 `L/t11-*.txt`）；提交 `test(M8/P7): 内存实测 test:release-measure——照 README 在示例 compose 上起发布镜像，预热之后 60/180/600 秒以共用进程命名空间的旁车读 VmRSS、RssAnon、RssFile 与 memory.current，GC 一行以预热结束为零点，argon2 四个并发的峰值与回落，600 秒的 RssAnon 以 50×10⁶ 字节判（负责人对 Q2 的回答，VmRSS 与 RssFile 照记）；README 的运维写明常驻约 55 MB、其中约 35 MB 是程序文件页；M2 交接的其余五项（argon2 的 CPU、名单的内存、失败闸门的并发、请求体检查——基准在 issue 与 webhook 自己的测试包——与带令牌请求的代价，每类 90 次、429 为 0）；K16 归命令行类；release-build.yml 的 paths 与名单加实测的夹具与故事（K16，M2-2）`。

### T12 上 Linux runner（spec §2.12；负责人 2026-12-16 对 Q1 的回答 (B)）

**Files**（8 个，至多 9 个）：Create：`deploy/release-inputs.sh`；Modify：`RB`、`WF`、`tools/workflows-samples-rb.mjs`、`tools/release-build-paths.mjs`、`EF/compose-project.ts`、`EF/drill.ts`、`EF/measure.ts`；可能：`knip.jsonc`（只在 knip 要认 `deploy/release-inputs.sh` 时）。`RB` 过 400 行照 spec R16 不拆，行数写台账。

- [ ] **Step 1 RED**：`WF` 的样本（spec §2.12 的十种不过与一过，含“印原件一步是 `!cancelled()`”）先红（`t12-red-self`）；`L/t12-inputs-probe.sh`（三个坏情形，每个之前 `docker rmi` 那个标签）对还不存在的脚本红（`t12-inputs-red`）。
- [ ] **Step 2 GREEN**：`release-inputs.sh`、`RB` 的两个作业（共同几步：`id: inputs` → Chromium（`--only-shell`）→ compose 的三条 → 演练 → 实测 → 四个基准 → 印原件；第 2–6 步各带 `if: ${{ !cancelled() && steps.inputs.outcome == 'success' }}`，印原件 `if: ${{ always() }}`；步骤名带作业的后缀）、`paths` 与名单加其余十五样（共 33 项，spec §2.12）、`WF` 的规则、三个夹具的“`CI` 上必给”；`t12-workflows`、`t12-workflows-self`、`t12-rb-expected`（`python3 -I L/rb-expected.py <T11 的提交> <HEAD> --expect yes`：它读提交里的 `paths`，名单只用 `*` 与 `**`，读得了）；`t12-paths-probe`（台账脚本 `L/t12-paths-probe.py`，照 `L/draft2-rb-paths.py` 只取 `rb-expected.py` 的 `glob_re`：定稿的 33 项对今天的文件——re-124 §4.3 的 release 夹具里发布专用的八个都命中、共用夹具与 `README.md` 不命中、`e2e/drills/f1-slow-page-upload.spec.ts` 不命中，re-124 o6）；`t12-inputs-probe`（本机以 arm64 的 `dist` 跑脚本的好情形与三个坏情形）；`t12-ci-local`（本机不设 `CI` 时 `test:release-compose --list` 照旧）。
- [ ] **Step 3 变异**：`t12-mut-inputs`、`-if`、`-ci-default`、`-sums`、`-tag`、`-bin`。
- [ ] **Step 4**：`t12-lint-web`、`t12-knip`、`t12-margin`（`--runtime` 以本机的分段估）；`t12-e2e-files`、`t12-tools-files`、`t12-deploy-files`、`t12-root-files`、`t12-knip-lines`、`t12-rb-lines`（提交之后写进 `L/t12-*.txt`，同 `cp1-quick.sh` 的写法）；提交 `ci(M8/P7): release-build.yml 加 runtime（检查运行，自己构建）与 runtime-release（发布的全路，needs build、下载制品）两个作业——deploy/release-inputs.sh 以 SHA256SUMS 核包、镜像里的 /nerve 与核过的程序逐字节相同，给出 NERVE_RELEASE_PROGRAM 与 NERVE_RELEASE_IMAGE；compose 的三条与演练先跑、各步独立，再跑内存实测与四个基准；CI 上不给发布物即失败；印原件 always()；检查运行不上传；K16 超线即挡发布与 main 上的检查运行；paths 加其余十五样发布专用的文件，共 33 项，不含共用夹具与 README（负责人对 P7c Q1 的回答 (B) 与两个条件、对 re-124 重要 1 的回答，P7b O3）`。

### 分支 CI 2（主控，T12 之后）

- [ ] `rb-expected.py <推送之前的 origin/codex/m8-p7c> <HEAD>` 必为 yes；推送准确的 HEAD；`wait-run.sh`（`ci.yml` 与 `release-build.yml`）；`ci2-fetch`、`ci2-rb-fetch`（含 `runtime (amd64)` 每一步的秒数与日志里的两份原件）。核：七个作业全绿；两个 `check` 与 `runtime` 绿、制品数 0；runner 上 compose 的三条、演练、600 秒的 `RssAnon`（判）与 `VmRSS`、`RssFile`（照记）、M2 的六项、四个基准都有；以实测重算余量（含 `--runtime`）。红在只有 Linux 才走的路上：夹具的毛病另插一个修根因的 Task；README 或 compose 的、实测超线的报负责人（spec §7）。

### T13 文档、检查点 1 与分支 CI 3（spec §2.15；Step 1–3 实现代理，Step 4–5 主控）

**Files**（约 9 个）：Modify：`D`、`SR`、`handoffs/M2-closeout.md`、`handoffs/M1-P5-brand.md`、`handoffs/M1-closeout.md`、`handoffs/M4-closeout.md`；可能：`docs/v0/plane-diff.md`（spec §6）、spec 与本 plan 的状态行。

- [ ] **Step 1 余量与数**：`t13-margin`（以分支 CI 1、2 与本机的实测），写进 `SR` §6；`t13-paths-history`（`python3 -I L/draft3-paths-history.py 40`，照定稿的名单——它读 `tools/release-build-paths.mjs`——重算 40 次合并的回测，写进 `SR` §6，re-124 §6）；runner 与本机的实测分两张表写进 `SR` §4.9；`SR` §4.10 记负责人对 Q1 与 `paths` 的回答与“内存的闸可能落在之后某个加表的段上，红时先找引入的那一段”。
- [ ] **Step 2 文档**：spec §2.15 的各处；`SR` §1–§8；`t13-design-lines`（写进 `L/t13-design-lines.txt`）、`t13-parity`、`t13-plane-diff`。
- [ ] **Step 3 检查与提交**：`t13-doc-links`、`t13-tables`、`t13-lint-web`、`t13-deploy-docs`；提交 `docs(M8/P7): P7c 的阶段记录；设计照实；五行交接的处理结果（M2-2 的六项数字与测法、B5-1、M1-3、M1-5、M4-06*）`。
- [ ] **Step 4 检查点 1**（主控）：`sh L/final.sh cp1`（七项门禁、`m8-pages` 三个引擎、`extra-release.sh`：dist、arm64 镜像、compose 的三条、`compose-left`、演练三条、实测两条、`measure-left`）；`bash L/cp1-quick.sh cp1`（二十三张）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账。
- [ ] **Step 5 分支 CI 3**（主控）：先 `rb-expected.py <推送之前的 origin/codex/m8-p7c> <HEAD>` 记台账；推送准确的 HEAD，`wait-run.sh`（检查运行只在 yes 时等），`L/ci-fetch.sh ci3 <run>`；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着 `D` §8.5–§8.7、§15 E、负责人 2026-12-12 的安排与 2026-12-16 对 Q1 的回答 (B) 与两个条件核：源码地址的模板、校验与回落（含 GitLab 子组的说法）、K13 两版读的是同一个性质、`TPP` 的三类是不是 npm 包分发的那份编译物的全部对应源码、巡检的“全应用”是不是由构建给出、实测的旁车读的是不是 nerve 的进程与 cgroup、GC 一行的零点与 ⑤ 的批、runner 与本机的数有没有混、`RB` 的新作业在检查运行与上传路的分法与 (A′)、作业里的次序与 `if`、K16 的硬闸、`release.yml` 没有运行。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了哪一块，`cp1-quick.sh` 的范围列表与写死的期望值照改（新的 `fx-…` 列表、主控 Ruling）。修复轮的推送照 `rb-expected.py` 定等不等检查运行。
3. 终检：`final.sh fin`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T13 Step 5）；`git merge --no-ff codex/m8-p7c`（主目录在 main），推送后 `git ls-remote` 核；main CI 与 main 上的检查运行（合并的推送差含 `RB`、`Makefile`、`NOTICE`、`tools/notices*`，必起，含 `runtime`）照实核，各作业按映像、制品数 0 记进 `SR` §9。**P7c 的完成标记是这两者都绿**（`runtime` 的实测——600 秒的 `RssAnon`——超线即达不到，照 spec §7 Q2 的余下一问交负责人）。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P7c-integration-<日期>`（实测与演练的原件 `L/*-evidence` 随归档；`dist` 可重建）；删本段建的本地 `nerve:*` 镜像（留 `64c8b0d31e4a` 与 `8ce6dd87e982`）、worktree 与本地分支，远端分支核过已含于 main 之后删；`SR` §9 合并之后的几项与设计 §14 的 P7c 一行由下一段（P8）的 T1 回填。

**超限时的拆法**：现在 13 个 Task（文件数：T1 5、T2 0、T3 6–7、T4 4–6、T5 5、T6 13、T7 2 + 10 + 22、T8 7–8、T9 8 + `TPP` 的 1619 个、T10 6–7、T11 12、T12 8–9、T13 约 9；除 `TPP` 原样的文件外都在 50 个的停线之内）。分支 CI 2 或实测暴露要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec §7 末的拆法（P7c1 = T1–T10，P7c2 = T11–T13）。
