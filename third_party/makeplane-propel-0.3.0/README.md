# @makeplane/propel 0.3.0 的对应源码

Nerve 的网页应用编进了 npm 包 `@makeplane/propel` 0.3.0（Plane Software, Inc. 的组件库，AGPL-3.0-only，许可证全文是本目录的 `LICENSE`）的编译产物。AGPL-3.0 要求随分发提供对应源码；这个包的源码仓库不公开，本目录收的是从 npm 包本身能得到的、最接近源码的形式（M8 设计 §15 E，B5-1；M8 P7c spec §2.9、R7）。本目录里的文件都不格式化、不做检查、不加文件头。

## 出处

- 包：npm 的 `@makeplane/propel`，版本 `0.3.0`；`pnpm-lock.yaml` 锁定的完整性哈希 `sha512-nGhiE42vLQVvv7NZOcQYKARJiTXyKDSSTcHOzPdtFpa+WkSz9B91jw6i+3Ikz5cpkv/aEKjOTJF+cByw2zv5ZQ==`。
- npm 上这个版本带 SLSA 来源证明：它由仓库 `github.com/makeplane/propel` 的目录 `packages/propel`、提交 `0a31b1529c0f249a058e59ade313d8b34ea8f964`，经工作流 `.github/workflows/release.yml` 构建。这个仓库不公开（M1/P5 时访问为 404）。
- `LICENSE`、`package.json`：包里的原样，逐字节相同。

## 三类文件

共 1619 个：本文件、`LICENSE`、`package.json`，与下面三类。

1. **从 source map 还原的 1375 个**（`src/` 下，`.tsx` 1285 个、`.ts` 90 个）：包的 `dist/**/*.map` 里每个带全文（`sourcesContent`）的源，照它在 `sources` 里的路径原样写出；同一个源出现在几个 map 里时，全文都相同。
2. **补写的 1 个**：`src/internal/variant-props.ts`。包里的 `dist/internal/variant-props.d.ts.map` 点名这个源、不带全文。它只有类型、没有运行时的代码，`dist/internal/variant-props.d.ts` 就是它的全部内容：照 `.d.ts` 的类型与文档注释写回 TypeScript，排版照 `.d.ts.map` 给的原文行列（原文第 4–6 行是 `NonNullableVariants`，第 23–27 行是 `StrictVariantProps`）；原文第 4 行之前有三行，`.d.ts` 只留下其中 `VariantProps` 的导入，补写的写成这个导入与一个空行，比原文少一行。
   - `src/internal/variant-props.ts` 的 sha256：`f2f621af3911b963840af125f98319bf93e8d1e929017906393a152b3a848cd3`
3. **原样收的 240 个**（`dist-unmapped/` 下，路径同包里 `dist/` 之下的）：包里没有 source map 的文件。
   - 121 个没有 `.map` 的 `.js`、`.css`：118 个入口模块 `**/index.js`，与 `dist/styles/` 的 `propel.css`、`variables.css`、`animations.css`。
   - 119 个源（`src/` 下同一路径的 `.ts` 或 `.tsx`）既没有还原、也不是补写的 `.d.ts`：那 118 个入口的 `index.d.ts`，与 `components/menu/menu-footer.d.ts`（只有类型的转出，没有 `.js`）。
   - 为什么原样：入口模块只做转出（`"use client"`、`import` 与 `export { … }`，没有别的代码），它们的类型就是 `.d.ts`；三份 CSS 是 Tailwind v4 的源 CSS（`propel.css` 的文件头写明），本身就是源。包的 `exports` 把 `./base/*`、`./elements/*`、`./components/*`、`./hooks/*`、`./icons` 映到这些入口、`./styles` 映到 `propel.css`，Nerve 的导入恰经过它们（`web/packages/tailwind-config/index.css` 导入 `@makeplane/propel/styles`）。

## 入口模块与 `src/X/index.ts`

包里没有任何 `src/**/index.ts`：入口模块的源不在任何 source map 里。还原的源里有 69 个相对导入的目标在 `src/` 里没有对应的文件（补写的 `src/internal/variant-props` 之外；预检 re-123 说的“69 个找不到的目录入口”）。它们写作 `./X` 或 `./X/index`，指的都是目录 `src/X` 的 `index.ts`，合起来是 62 个目录（7 个目录两种写法都有）。**`src/X/index.ts` 对应 `dist-unmapped/X/index.js` 加 `dist-unmapped/X/index.d.ts`**：这 62 个目录都有这一对。118 个入口里另外 56 个没有被还原的源导入，只经包的 `exports` 用到。

## 包里没有的

- 构建脚本与配置（`tsdown` 的配置、`tsconfig`）：包里没有，拿不到，本目录不提供。
- 入口的 `src/**/index.ts`：见上一节。

## 核对与重做

`node tools/propel-source.mjs`（`make lint-web` 里跑，CI 也跑）核本目录与锁定的包一致：包的名字与版本是本目录 `package.json` 的，`LICENSE`、`package.json` 逐字节相同，本文件记着锁文件的完整性哈希；每个 map 带全文的源在 `src/` 下逐字节相同，`src/` 里别的只有补写的那一个、它的 sha256 是上面记的，map 里没有它的全文；`dist-unmapped/` 恰是包里没有 source map 的那些文件、逐字节相同；根上恰是 `LICENSE`、`package.json`、`README.md`、`src/`、`dist-unmapped/`。`node tools/propel-source.mjs --self-check` 跑它的样本。

锁定的版本一变（升级 propel），它就红，直到照下面重做一遍：

1. 本目录名与 `tools/propel-source.mjs` 里的 `TPP` 改成新的版本。
2. `node tools/propel-source.mjs --write`：照包重写 `src/` 里还原的文件与 `dist-unmapped/`（补写的不动）。
3. 包里的 `LICENSE`、`package.json` 原样拷来。
4. 本文件的版本、完整性哈希与各个数照新包改；补写的文件照新的 `.d.ts` 核一遍（新的 map 带了它的全文，就把它从 `tools/propel-source.mjs` 的 `HAND` 里删去，由第 2 步还原），sha256 照改。
5. `node tools/propel-source.mjs` 与 `node tools/propel-source.mjs --self-check` 都过。
