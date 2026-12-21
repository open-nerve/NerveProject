---
status: open
from: M1/P5
to: M8
created: 2026-09-24
---

# 公开发布之前：propel 的对应源码、版本号和分享图的地址

## `@makeplane/propel` 的对应源码

前端依赖 `@makeplane/propel` 0.3.0（Plane 发布在 npm 上的组件库，AGPL-3.0-only），以编译后的形式随 Nerve 分发。它的上游仓库 `github.com/makeplane/propel` 不公开（2026-09 访问为 404），所以 AGPL 要求的"对应源码"现在拿不到公开的出处。

已知的线索（M1/P5 核对，记在 [前端改动清单](../../frontend-changes.md)第一节的"第三方依赖"一行）：

- npm 上这个版本的 SLSA 来源证明记录了仓库 `github.com/makeplane/propel`、目录 `packages/propel`、提交 `0a31b1529c0f249a058e59ade313d8b34ea8f964` 和工作流 `.github/workflows/release.yml`；
- 包里的 source map 列出 1376 个源文件，带着其中 1375 个的全文，缺 `src/internal/variant-props.ts`。

公开发布之前二选一：取得这个提交的源码（向 Plane 索取或等仓库公开），或者从 source map 还原源码并补上缺的那个文件，随 Nerve 的源码一起提供。

**处理结果（M8/P7c，B5-1）：** 取第二支（负责人 2026-12-03，[M8 设计](../M8-design.md) §15 E）：[`third_party/makeplane-propel-0.3.0/`](../../../../third_party/makeplane-propel-0.3.0/README.md)（M8/P7c 的 T9，`cb761698`、`a8278687`）随仓库提供 1619 个文件——从锁定的包的 `dist/**/*.map` 逐字节还原的 1375 个源、补写的 `src/internal/variant-props.ts`（只有类型，sha256 记在目录的 `README.md`）、包里没有 source map 的 240 个文件原样放在 `dist-unmapped/`（118 个只做转出的入口模块与它们的类型声明、1 个类型声明、3 份 Tailwind 源 CSS；预检 re-123 查出网页恰经过它们，“补上缺的那一个就全了”的前提不成立），连同包的 `LICENSE`、`package.json` 与出处（npm 来源证明的仓库、目录、提交 `0a31b152…` 与工作流，锁文件的完整性哈希）。`tools/propel-source.mjs` 在 `make lint-web` 里核三类与锁定的 npm 包逐字节相同、名字、版本与完整性哈希对得上，以后升级 propel 即红、直到照目录的 `README.md` 重做；[前端改动清单](../../frontend-changes.md)第一节的“第三方依赖”一行写明位置与核法。关闭条件的第一条做完；分享图的地址仍开（B5-3，进 v0 之后）。证据：[P7c 阶段记录](../reviews/P7c-measure-agpl-review.md) §4.7。

## 版本号

12 个工作区包和 web 应用的 `version` 仍是 Plane 的 1.4.2，帮助菜单显示 "Version: v1.4.2"。Nerve 的版本号随首次发布定，届时一起改，与 [M0/P6 的版本号交接](M0-P6-release-notes.md)（`Makefile` 的 `VERSION`、`buildinfo` 的默认值）用同一个来源。

`web/apps/web/core/components/global/version-number.tsx` 导入整个 `package.json`，客户端包因此带着 web 应用的全部依赖和版本；改为只取 `version`（具名的 JSON 导入，Vite 会摇掉其余字段；或构建时注入）。

**处理结果（M8/P7a，B5-2）：**
- **12 个 `package.json`**（`web/apps/web` 与 `web/packages/` 的 constants、editor、hooks、i18n、propel、shared-state、tailwind-config、types、typescript-config、ui、utils）的 `version` 由 `1.4.2` 改为 `0.0.0`：私有、从不发布，网页不再读它；锁文件不变。`license` 字段是 M1-3，P7c 改。
- **帮助菜单的版本**：`version-number.tsx` 不再导入 `package.json`，改读 `GET /api/v0/instance` 的 `version` 与 `commit`（`useInstance().config`），即 `Makefile` 的 `VERSION` 与注入的提交（[M0/P6 的版本号交接](M0-P6-release-notes.md)的处理结果）。显示 “Nerve v0.1.0 (abc1234)”（提交取前 7 位），提交未知时 “Nerve v0.1.0”，版本未知时 “Nerve (version unknown)”，中英文各一；客户端包不再带 `package.json`。关键词 `web-package-json-import` 挡网页的 `app/`、`core/` 再导入它，`web/apps/web/tsconfig.json` 的 `"package.json"` 路径别名删去（`6acbb1a6`，[P7a spec](../specs/P7a-release.md) §2.4）。
- 关闭条件里“版本号与 `Makefile` 的 `VERSION` 同源，`version-number.tsx` 只取 `version`”一条由此做完（不取 `package.json`，改读 `/instance`）；propel 的对应源码（P7c）与分享图的地址照旧开着。证据：[P7a 阶段记录](../reviews/P7a-release-review.md) §4.4。

## 分享图的地址

`app/root.tsx` 的 `og:image`、`twitter:image` 是相对地址（基线如此），抓取分享预览的一方不会解析相对地址。有了公开地址（或实例配置的站点地址）之后写成绝对地址。

## 关闭条件

M8 发布之前：

- propel 的对应源码随 Nerve 的源码一起提供（取得那个提交的源码，或者从 source map 还原并补上缺的文件），前端改动清单第一节写明出处；
- 版本号与 `Makefile` 的 `VERSION` 同源，`version-number.tsx` 只取 `version`；
- `og:image`、`twitter:image` 是绝对地址。

逐项的结论写进该 M 的 review，然后 `status` 改为 `closed`。

来源：[M1/P5 评审记录](../../M1-frontend-trim/reviews/P5-brand-review.md)第 7 节，[P5 spec](../../M1-frontend-trim/specs/P5-brand.md) 7.1。
