# 检查与守卫

`make lint` 是 `make lint-go`（golangci-lint，配置在 `server/.golangci.yml`）与 `make lint-web`（类型检查、oxlint、格式检查，和 `tools/` 下的守卫）；`make knip` 另跑。持续集成都跑。红了先看它点名的那一处，本页写各守卫管什么、怎样改。端到端测试偶尔红、样子是“点了没反应”时，用 `make e2e-held`（见 [README](../README.md) 的“端到端测试”）。

## make lint-web 里有什么

- `tools/*.test.mjs`：守卫自己的测试。每个守卫的规则都有样本：好的一份不报，改坏一处报那一条。改守卫的规则时，连同它的样本一起改。
  样本只在这里判：`make dist`（`tools/notices.mjs`）、`make audit`（`tools/audit-pnpm.mjs`）与发布的 `gate` 作业（`tools/release-gate.mjs`）真跑时不先判一遍。发布因此靠打标签的提交在 main 上已经过了 `make lint-web`：先看它的持续集成是绿的，再打标签。
- `tools/keywords.mjs`：关键词，见下。
- `tools/workflows.mjs`：工作流的结构，见下。
- `tools/browsers.mjs`：每条页面故事都在某一份三浏览器配置里，或在这个文件里写明理由。
- `tools/oxlint-files.mjs`：`.oxlintrc.json` 按文件生效的规则，列的每一项都还对得上文件；按名字放过的文件与处数不多不少，见“web 的导入”；行上的例外写了理由。
- `tools/web-layers.mjs`：web 应用每一层只从下面的层导入，见下。
- `tools/import-rules.mjs`：放过导入规则的每一处都有登记，`import("…")` 没有绕过它，见下。
- `tools/i18n-keys.mjs`：代码里读的文案键，英文的文案里都有。
- `tools/deploy-docs.mjs`：README“部署”与示例 compose、配置、发布说明对得上。
- `tools/parity.mjs`：设计里的每条用户故事都有页面与接口两种版本的测试，缺的在 `tools/parity.json` 写明理由。
- `tools/propel-source.mjs`：`third_party/` 里还原的 propel 源码与安装的那个包对得上。
- 各包的类型检查、oxlint、格式、中英两份文案的键一致，由 turbo 跑。
- `tools/` 与根目录的配置：oxlint 看 `tools/`（根目录 `package.json` 的 `check:lint`）；oxfmt 检查它们和根目录的工具链配置的格式，文件列表只写在根目录 `package.json` 的 `fix:format` 里，`check:format` 就是带 `--check` 运行它。

## 工作流

关键词守卫（`tools/keywords.json` 的 `pinned-actions` 与五条 `workflow-*`）只许以提交的 SHA 加行尾的版本写 GitHub 自己的 `actions/…`，本仓库的调用只许 `release.yml` 调 `./.github/workflows/release-build.yml` 那一处；`release.yml` 之外的工作流只许 checkout、setup-go、setup-node、cache（含 `cache/restore`）、upload-artifact、download-artifact，不许 `environment`、写权限与登录、推送、发布的命令；每个工作流 `run:` 里的 `${{ }}` 都只许 `github.sha`、`matrix.*` 这类几个值（别的经 `env:` 进来）。关键词只看一行一行的写法；工作流的结构由 `tools/workflows.mjs`（以 `yaml` 读）守：触发只许 push、pull_request、workflow_dispatch、workflow_call，顶层只读，矩阵写死在文件里，两个发布工作流的作业怎样连、各有什么权限与 `environment`。改工作流时它红了，照它点名的那一条改；要改的是规则，连同 `tools/workflows.test.mjs`、`tools/workflows-rb.test.mjs` 里的样本一起改。

## 关键词

`node tools/keywords.mjs`，规则在 `tools/keywords.json`（[M1 设计](v0/M1-frontend-trim/M1-design.md) 7.4）。它检查 git 列出的文件（包括还没 `git add` 的新文件），命中规则、又没有登记例外就失败，并列出规则、文件、行号和命中的原文；规则或文件读取有问题时以 2 退出。删掉一个功能时，在同一个提交里加上它的规则：认它自己的名字（确切的符号、包名、文案的键、路径），不认普通词，每条带理由和命中、不命中的样本；它的旧地址不用另写，`/api/` 之后不是 `v0` 的都由 `plane-api-urls` 拦。确实要保留的命中登记为例外：规则、文件、命中的原文、理由，和到期的 M 或 Phase（一直留着的写 `never`），一条例外只覆盖一处；例外不再命中任何内容时守卫会提醒删掉它。

## oxlint 没有警告这一级

`.oxlintrc.json` 的三类规则（`correctness`、`suspicious`、`perf`）都是错误，违反一条，那个包的 `check:lint` 就失败，没有上限可调。各包的 `check:lint` 都是同一条命令 `oxlint --deny-warnings --tsconfig=tsconfig.json .`：前一个参数让写成 `warn` 的规则也照样拦；后一个是默认的名字也要写出来，不写它不认 `@/`，循环导入就漏过去。`tools/lint.test.mjs` 看住这几件：命令不一样、哪一类降回警告、别的目录里另放一份 oxlint 的配置（oxlint 只认最近的那一份，根目录的就不管用了），它就红。规则在某一处说得不对，在那一行上写 `oxlint-disable-next-line <规则> -- <理由>`；`make lint-web` 只打印失败任务的输出，单看一个包执行 `pnpm --filter <包名> run check:lint`。

## web 的导入

`.oxlintrc.json` 的 `no-restricted-imports` 对全部文件生效，只放过测试（`*.test.*`、`fake-*`、`*.fixture.ts`）与 `vitest.config.ts`。从 `swr` 只许导入类型：会话的取数经 `useSessionSWR`；与会话无关的，在那一行上写 `oxlint-disable-next-line no-restricted-imports -- <理由>`。测试的替身（`fake-*`）与 `vitest` 只有测试能导入；动态的 `import()` 它看不到，由关键词规则 `stand-in-import` 管。站内存储只经 `@nerve/hooks` 的 `siteStorage`（关键词规则 `site-storage`）。

非空断言（`!`）在生产代码里一律不许，测试不算。开这条之前就有的文件按名字列在 `.oxlintrc.json` 末尾，名单有几个文件、里面一共几处断言，记在 `tools/oxlint-files.mjs` 的 `LEFT` 里，与实际不等 `make lint-web` 就红：加一个文件、在名单里的文件再写一处都不行；去掉一处或一个文件，在同一个提交里把数改小。它也不许拿目录或通配关掉一条规则，测试的几种除外。行上的例外（`oxlint-disable-next-line` 等）不算在里面，但要在 `--` 之后写理由：它也数没有写的，开这条之前就有的那些，记在 `UNEXPLAINED` 里，同样只减不增；理由对不对由审查看。

## web 的分层

`web/apps/web` 的目录分层（`lib`、`services`、`store`、`hooks`、`components`、`layouts`、`app`，下面的不认识上面的），规则在 [v0 设计 7.8](v0/v0-design.md)，由 `tools/web-layers.mjs` 看住；循环导入由 oxlint 的 `import/no-cycle` 拦，全部包都是；只为类型的导入写 `import type { A }`，`import { type A }` 会红：它在运行时仍载入那个文件。都没有例外名单：红了就把那一段搬到该在的层，或直接从兄弟文件导入。单独运行 `pnpm exec oxlint .` 看循环时加 `--tsconfig=tsconfig.json`，不加它不认 `@/`。

## 界面组件用哪一份

三套组件库（`@nerve/ui`、`@nerve/propel/*`、npm 的 `@makeplane/propel`）各管一类，空状态、筛选的部件、属性下拉框也各只有一份，规则在 [v0 设计 7.9](v0/v0-design.md)；不许的由根目录 `.oxlintrc.json` 的 `no-restricted-imports` 拦。

## 多语言

只有 `en` 和 `zh-CN`（`web/packages/i18n/src/locales/`）。两种语言的命名空间文件和键必须完全一致，同一个键不能出现在两个命名空间里，`make lint-web` 检查（i18n 包的 `check:sync`）；加、删文案时两种语言一起改。本地存储或用户资料中的其他语言按英文处理。

## 未使用的代码

`make knip` 先生成 web 的路由类型，再用 knip 检查未使用的文件、导出和依赖，配置在 `knip.jsonc`。它是门禁（M1/P3 清零之后）：有任何未使用的代码，或配置本身过时，都会失败。持续集成的 `web` 任务执行它。
