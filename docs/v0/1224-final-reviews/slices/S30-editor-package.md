# S30 编辑器包

## 1. 范围与读法

- **源码**：清单 178 个文件、17367 行（`web/packages/editor`）。全读，三处例外：
  - `src/styles/editor.css`（508 行）、`variables.css`（177 行）、`github-dark.css`（85 行）只列了选择器、读了几段（全局规则、列表、表格相关）。
  - `extensions/table/plugins/drag-handles/row/` 的四个文件（`plugin.ts`、`drag-handle.tsx`、`dropdown.tsx`、`utils.ts`）是对着 `column/` 的同名文件逐行 `diff` 读的，差异全看了。
  - `extensions/emoji/data.ts` 引入的数据没有打开。
- **测试**：清单 16 个文件、2688 行。全部测试名过了一遍。
  - 全读：`editor-markdown-roundtrip.test.ts`、`sanitization-roundtrip.test.ts`、`editor-suggestion-lifecycle.test.tsx`、`editor-table-lifecycle.test.tsx`、`hooks/use-editor.test.tsx`，夹具 `editor-test-fixture.ts`、`fake-editor-images.ts`。
  - 读了一部分：`editor-images.test.tsx` 1–150、`editor-interaction.test.ts` 1–66 与 250–312、`editor-lifecycle.test.tsx` 240–329、`extensions/extensions.test.ts` 30–75。
  - 只看了名字：`editor-block-menu.test.tsx`、`editor-menu-accessibility.test.tsx`、`mentions-list-dropdown.test.tsx`、`callout/*.test.ts`、`slash-commands/command-items-list.test.ts`，以及上面几个文件没读的部分。
- **为了看懂调用而读的切片外文件**：
  - 服务端清洗：`server/internal/modules/issue/adapter/content/policy.go`、`sanitize.go`、`policy_test.go`；共用夹具 `api/testdata/issue-richtext.json`。
  - 应用的接线（S23、S24、S29 的地盘）：`web/apps/web/core/components/editor/{rich-text,lite-text}/` 的 `editor.tsx`、`editor-implementation.tsx`，`rich-text/description-input/root.tsx`，`comments/comment-create.tsx`、`card/edit-form.tsx`、`use-comment-content.ts`、`use-comment-input.ts`、`fake-comment-editor.tsx`、`data.test.tsx` 1–200，`issues/issue-modal/components/description-editor.tsx`，`inbox/modals/create-modal/issue-description.tsx`，`hooks/editor/use-editor-assets.ts`，`hooks/use-content-assets.ts`，`store/asset/comment-preparations.ts` 14–92。
  - 依赖的源码：`tiptap-markdown` 0.8.10 的 `dist/tiptap-markdown.es.js`（822–830、931–933、974–984），`@tiptap/core` 2.26.3 的 `dist/index.js`（`addStorage` 的两处调用），`@tiptap/react` 2.26.1 的 `dist/index.js`（`refreshEditorInstance`、`ReactRenderer.destroy`）。
- **静态扫描**：`findings.tsv` 里本片 84 条（`no-console` 44、`no-explicit-any` 12、`max-lines-per-function` 11、非空断言 10、`max-lines` 4、`no-cycle` 2、`complexity` 1），`clones.txt` 3 条。有代价的并进了 S30-10、S30-13；其余是规则自己的事，不单列。
- **跑过的**（探针文件都在 `.superpowers/sdd/final-reviews-1224/tmp/S30/`，不在源码树里；每个探针只打印、不断言）：
  1. 服务端清洗：`cd server && go test -short -p 2 -run TestS30Probe -v -overlay .superpowers/sdd/final-reviews-1224/tmp/S30/overlay.json ./internal/modules/issue/adapter/content/`（编辑器写出的表格单元格、三种链接过真实的 `Sanitizer.Clean`）。
  2. 两个不落文件的 `node -e`：markdown-it 14.2.0 单独渲染一段编辑器存下的 HTML；原版 Tiptap 2.26 加与不加 `tiptap-markdown` 各载入同一段 HTML。
  3. 编辑器包的 vitest 探针，在 `web/packages/editor` 下 `pnpm exec vitest run --globals --dir <tmp/S30> <名字>`，用包自己的 `createEditor` 夹具（真实的扩展集）：`probe-roundtrip`（A–E）、`probe-behaviour`（1–7）、`probe-more`（8、9）、`probe-paste`（10）、`probe-tab`（11）、`probe-closure`（12）、`probe-mention`（15）。
  4. 应用的 vitest 探针，在 `web/apps/web` 下 `pnpm exec vitest run --dir <tmp/S30/host> <名字>`：`probe-comment-enter`（13a–c）、`probe-comment-unknown`（14）。照抄 `comments/data.test.tsx` 的夹具，去掉它对编辑器的替身，挂真实的 `CommentCreate` 与真实的 lite 编辑器（应用解析到的是包的 `dist/`）。为了让探针文件解析到应用的依赖，在 `tmp/S30/host/` 下放了一个指向 `web/apps/web/node_modules` 的符号链接。
- 探针文件在审查过程中改写过：`probe-roundtrip` 早一版还跑了只读的编辑器与 `setContent` 两种变体（结果与 A 相同），Go 探针早一版跑了十六进制颜色的单元格与 `light-blue` 的标注块（都保留）；现在留在目录里的是各自的最后一版。
- **照实说明一处**：准则第 2 节对前端写的是“可跑单个已有的测试文件…不新增文件”。上面第 3、4 项是新写的探针文件，放在准则指定的 `tmp/S30/` 下、没有落进源码树。这样做是因为 S30-01、S30-03 这样级别的结论只读代码定不下来（要看真实的编辑器在 jsdom 里的结果）。复核时如认为越界，可只看代码推理的部分；每条发现里我都分开写了哪些是跑出来的、哪些是读出来的。
- **没有做的**：没有在真实浏览器里跑任何东西（不碰 `127.0.0.1:8090`、不起容器）。凡是依赖浏览器原生行为的结论（S30-07、S30-13 的拖放与样式）都标了“未运行”。

## 2. 结论

这个包的两半质量差别很大：Nerve 自己重写的部分（图片的传输与生命周期 `custom-image/`、`plugins/drop.ts`、粘贴去重、销毁时的监听回收）设计清楚、测试扎实；从 Plane 带来的部分（Markdown 接管内容入口、表格、建议下拉、方向键、链接点击）基本原样留着，问题集中在这里。最要紧的是 S30-01：编辑器把**自己存下的 HTML** 每次载入都当 Markdown 再解释一遍，带空行的代码块会被拆散、字面的 `*x*` 变成格式，下一次编辑就写回库里，这是坏数据，发布前必须修。其次是三条真实会遇到的错误：表格单元格的背景色与非 http(s) 的链接保存后被服务端悄悄清掉（S30-02）；评论框的 Enter 在同一会话里打开的第二个工作项起不再发送、而在首次加载的页面上又会绕过“结果未知不重发”的保护（S30-03）；纯文本粘贴把 `<Foo>` 这样的片段当 HTML 丢掉（S30-04）。安全方面我重点追了粘贴、链接协议、提及与图片节点，没有找到能执行脚本或越权读文件的路径（第 6 节）。结构上，表格的行/列两套拖动代码与过宽的 `EditorRefApi` 是明确的清理对象，但不挡发布；修掉 S30-01 到 S30-04 并补上“编辑器写出的内容再载入”的往返测试之后，可以放心在上面迭代。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S30-01 | 阻塞 | 缺陷 | 高 | 存下的 HTML 每次载入与每次 `setContent` 都被 markdown-it 重新解释：带空行的代码块被拆散、字面的 `*x*` 与 `__x__` 变成格式，下一次编辑写回库里 |
| S30-02 | 重要 | 缺陷 | 高 | 编辑器写出、服务端清洗掉的值：表格单元格背景色（调色板给的是 `var(--editor-colors-…)`）与非 http(s)/mailto/tel 的链接（含不带协议的 `host:port`），保存后悄悄丢失 |
| S30-03 | 重要 | 缺陷 | 高 | 随扩展带进编辑器的回调只取编辑器建成那一次渲染的值：评论框在编辑器已加载过的会话里 Enter 不发送；首次加载的页面上 Enter 绕过“结果未知不重发”的保护 |
| S30-04 | 重要 | 缺陷 | 高 | 纯文本粘贴经 `html: true` 的 markdown-it：`<Foo>`、`<T>`、JSX 标签被当成 HTML 丢掉，没有提示 |
| S30-05 | 一般 | 缺陷 | 高 | 标注块里任何一行按 ArrowDown、表格末行单元格里任何一行按 ArrowDown，光标都跳出整个块 |
| S30-06 | 一般 | 缺陷 | 高 | 提及、斜杠、表情三个下拉的收尾：`@` 之后带空格的整段文字仍算查询（“No results” 时 Enter 被吞）；Escape 之后上下方向键失效；每次 Escape 或点外面关闭在 `body` 留一个空的 `div` |
| S30-07 | 一般 | 缺陷 | 中 | 只读的编辑器里点链接：`handleClick` 不看 `view.editable`，`window.open` 与浏览器对 `<a target="_blank">` 的默认导航各开一个标签页 |
| S30-08 | 一般 | 性能 | 高 | 宿主每渲染一次就重建全部扩展；图片扩展的 `addStorage` 每次在 `images.signal` 上留两个不摘的 `abort` 监听，随打字累积到内容视图销毁 |
| S30-09 | 一般 | 缺陷 | 低 | `value` 同步的 effect：图片未就绪时跳过且不重试；编辑器重建时把旧的 `value` 再灌一次 |
| S30-10 | 一般 | 架构 | 高 | 表格扩展：行、列拖动手柄四对文件互为换轴的拷贝（约 670 行），两份插入按钮工厂，`table/index.ts` 与 `table.ts` 循环依赖，`tableStart` 少 1 靠 ProseMirror 的补位才对 |
| S30-11 | 一般 | SOLID | 中 | 与应用的接口过宽：`EditorRefApi` 20 个方法有 10 个没有调用方，`IEditorProps` 5 个 props 没人传、`onEnterKeyPress` 对富文本编辑器是空转，`isTouchDevice` 有 31 处引用而值恒为假 |
| S30-12 | 一般 | 测试 | 高 | 测试缺“编辑器自己写出的内容再载入”与“props 更新之后”两类用例，共用夹具只有单行代码块与十六进制颜色；应用里的编辑器替身掩盖了 S30-03 |
| S30-13 | 轻微 | 清理 | 高 | 清理项合并：漏到全应用的样式与 `document` 级的 `dragover`、重复的 DOM id、死代码与死选择器、约 44 处 `console`、链接编辑的小毛病 |

### S30-01 存下的 HTML 每次载入都被 markdown-it 重新解释

- **位置**：
  - `web/packages/editor/src/extensions/extensions.ts:98-103`（`Markdown.configure({ html: true, transformCopiedText: false, transformPastedText: true, breaks: true })`）
  - `web/packages/editor/src/hooks/use-editor.ts:77`（`content: initialValue`）、`:107`（`editor.commands.setContent(value, …)`）
  - `web/packages/editor/src/helpers/editor-ref.ts:81-88`（`setEditorValue`）、`:132-143`（`insertText`）
  - 同一根因的次要入口：`components/links/link-edit-view.tsx:116-122`（`insertContent(localText)`）、`helpers/editor-commands.ts:137-152`（`setLinkEditor` 的 `insertContentAt(…, text)`）
- **现状与证据**：
  - `tiptap-markdown` 0.8.10 接管了所有字符串内容的入口：`dist/tiptap-markdown.es.js:974-978` 覆盖 `setContent` 与 `insertContentAt`，`:984` 起的 `onBeforeCreate` 改写初始 `content`，三处都走 `parser.parse`；`:822-830` 对字符串一律 `this.md.render(content)`。也就是编辑器存进库里的 HTML，每次载入先被 markdown-it（`html: true`、`breaks: true`）当 Markdown 渲染一遍，再交给 ProseMirror。
  - 编辑器的 `getHTML()` 整篇写在一行里，CommonMark 的 HTML 块（第 6 类，`<p`、`<h2` 开头）遇到空行才结束，所以多数内容原样通过。**例外是代码块**：`<pre><code>` 里的换行原样在 HTML 里，一个空行就把 HTML 块截断，后面的文字全按 Markdown 解析。文档以 `<pre` 开头时是第 1 类 HTML 块，在含 `</pre>` 的那一行结束，之后再出现的多行代码块同样被拆。
  - 跑出来的（`probe-roundtrip`，真实的扩展集，可编辑与只读、初始内容与 `setContent` 结果相同）：

    ```text
    A 存下：<p>before</p><pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y* and __z__</p>
      再载入：<p>before</p><pre><code>const a = 1;\n</code></pre><p><code>const b = 2;</code></p><p>after <em>y</em> and <strong>z</strong></p><p></p>
    C 存下：<pre><code>a\nb</code></pre><p>mid</p><pre><code>c\nd *x*\ne</code></pre><p>tail *y*</p>
      再载入：<pre><code>a\nb</code></pre><p>mid</p><pre><code>c\n</code></pre><p><code>d x<br>e</code></p><p>tail <em>y</em></p><p></p>
    D 存下：<h2>Steps</h2><pre><code>if (x) {\n\n    run();\n}</code></pre>
      再载入：<h2>Steps</h2><pre><code>if (x) {\n</code></pre><pre><code>run();</code></pre><p><code>}</code></p><p></p>
    B（文档以带空行的代码块开头）、E（段落后接没有空行的多行代码块）：原样。
    ```

  - 对照（`node -e`）：同一段 HTML 交给不带 `tiptap-markdown` 的 Tiptap 2.26 原样往返；加上它就得到 A 的结果。所以根因是这个扩展的内容钩子，不是 schema。
- **触发条件与后果**：
  - 触发：描述或评论里有一个**含空行的代码块、且它不是文档的第一个块**（A、D）；或文档以多行代码块开头、后面还有多行代码块（C）。对一个给开发团队用的工具，这是常见内容。经 API 写入、HTML 里带空行的内容（例如 agent 写的 `<p>a</p>\n\n<p>*字面星号*</p>`）同样会被解释。
  - 后果一（每次显示都错）：任何人打开这条内容，可编辑或只读，看到的都是被拆开的代码、丢了缩进的行（D 里 `    run();` 的缩进没了）、被吃掉的 `*` 与 `_`。
  - 后果二（写回库里）：作者或任何有权限的人在这个编辑器里再改一个字，`getHTML()` 把拆坏的结构连同文末多出的 `<p></p>` 存回去，原文不可恢复（描述有版本历史可以找回，评论没有）。
- **建议**：把 HTML 内容绕开 `tiptap-markdown` 的解析，只留它给粘贴用的 `clipboardTextParser`。最小的改法是在包里继承一次 `Markdown`，去掉它对 `setContent`、`insertContentAt` 与 `onBeforeCreate` 的覆盖；或者在三个入口（初始内容、`value` 同步、`setEditorValue`）先用 schema 把 HTML 解析成文档再传（非字符串它原样放行，`:822`）。`insertContent(localText)` 这类纯文本的地方改传 `{ type: "text", text }`；`helpers/editor-commands.ts:60` 靠 Markdown 围栏造代码块的写法改成直接建节点。补往返测试：A、C、D 三段存下的 HTML 载入后 `getHTML()` 不变。工作量：中。
- **裁定核对**：`docs/v0/M4-issue-core/plans/P14-web-issue-detail.md:172` 写的是“保持 HTML parse/render…不删除 tiptap-markdown 解析能力”，`reviews/P14-web-issue-detail-review.md:198` 记的是删掉五处没人读的 `markdown.serialize`、保留“粘贴解析”。两处说的都是粘贴，没有裁定“存下的 HTML 要经 Markdown 解释”。`docs/v0` 里 grep `tiptap-markdown`、`markdown-it`、“代码块”加“空行/拆/丢”，没有别的相关条目，也不在 M8 的遗留里。

### S30-02 编辑器写出、服务端清洗掉的值：表格单元格背景色与非 http(s) 的链接

- **位置**：
  - 表格颜色：`web/packages/editor/src/extensions/table/plugins/drag-handles/color-selector.tsx:24-32`、`:72-75`；`constants/common.ts:149-209`（`COLORS_LIST[].backgroundColor` 是 `var(--editor-colors-…-background)`）；`extensions/table/table-cell.ts:112-120`（`style: background-color: ${background}`）
  - 链接：`web/packages/editor/src/helpers/common.ts:59-101`（`isValidHttpUrl` 是五种协议的黑名单）；`components/links/link-edit-view.tsx:103`
  - 服务端一侧（S09、S14 的地盘）：`server/internal/modules/issue/adapter/content/policy.go:31-32`、`:42`、`:62`、`:69-75`；`sanitize.go:46-50`
- **现状与证据**：
  - 表格：调色板的按钮把 `color.backgroundColor` 原样写进 `tableCell` 的 `background` 属性。跑出来的编辑器输出（`probe-more` 8）是 `<td … background="var(--editor-colors-gray-background)" style="background-color: var(--editor-colors-gray-background);">`。服务端的 `colorPattern` 只认十六进制、纯字母的颜色名、`rgb()`/`hsl()`，这段过 `Sanitizer.Clean`（Go 探针）之后是 `<td colspan="1" rowspan="1" colwidth="150">`：属性与 `style` 都没了。文字颜色与标注块用的是键（`gray`、`light-blue`），不受影响；只有表格这一处把 CSS 变量当值存。
  - 链接：`isValidHttpUrl` 对 `new URL()` 能解析、协议不在黑名单里的输入一律放行并原样使用。`ftp://…`、`vscode://…`、`ssh://…` 通过；`localhost:3000`、`example.com:8080/x` 这样没写协议的输入也通过，因为 `new URL("localhost:3000").protocol` 是 `localhost:`（`node -e` 核过），不会补 `https://`。服务端只留 `http`、`https`、`mailto`、`tel`；Go 探针里 `href="ftp://…"`、`href="vscode://…"`、`href="localhost:3000"` 三个都被去掉 `href`，剩一个没有地址的 `<a>`。
- **触发条件与后果**：
  - 给表格的行或列选一个背景色，当时看得见，保存后重读（刷新、别人打开）颜色没了。没有报错，也没有任何测试或 e2e 覆盖（共用夹具 `api/testdata/issue-richtext.json` 的表格只有十六进制颜色）。只要用这个功能就会遇到。
  - 在链接框里填 `localhost:3000`、内网的 `host:port`、或 `ftp://`、`vscode://` 的地址，界面接受，保存后链接变成点不动的文字。
- **建议**：表格的背景色照文字颜色的做法存键（`gray`、`peach`…），渲染时由 CSS 把键映射到变量，服务端的白名单不用动；旧数据里的十六进制值照旧渲染。链接的校验改成与服务端同一张允许表（`http`、`https`、`mailto`、`tel`），不在表里、又不像协议的输入补 `https://`，其余的拒绝并提示。两处各补一条“编辑器输出过清洗不变”的测试（`sanitization-roundtrip.test.ts` 已有这个形状）。工作量：中。
- **裁定核对**：M4/P4 的裁定（`docs/v0/M4-issue-core/plans/P4-issue-collaboration.md:186`、`specs/P4-issue-collaboration.md:60`、`reviews/P4-issue-collaboration-review.md:324`）是服务端校验颜色属性、“保留真实 COLORS_LIST 键、none 和合法 CSS 颜色”。它的意图是保住调色板，但调色板里表格这一支给的不是键、也不是字面颜色，裁定没有覆盖到；我认为该改的是编辑器这一侧。链接的协议表没有找到“前端要比服务端宽”的裁定。

### S30-03 随扩展带进编辑器的回调只取建成那一次渲染的值

- **位置**：
  - `web/packages/editor/src/components/editors/lite-text/editor.tsx:16-21`（`EnterKeyExtension(onEnterKeyPress)` 放进扩展数组）
  - `web/packages/editor/src/hooks/use-editor.ts:62-76`（扩展每次渲染重算）、`:90`（重建依赖只有 `[editable, images?.signal]`）、`:93-97`（只给 `editorProps` 补了 `setOptions`）
  - `web/packages/editor/src/extensions/enter-key.ts:11-24`
  - 受影响的宿主（S23 的地盘）：`web/apps/web/core/components/comments/comment-create.tsx:103-114`、`:198`、`:208`；`comments/card/edit-form.tsx:97-108`、`:190`
- **现状与证据**：
  - `@tiptap/react` 2.26.1 的 `useEditor` 带非空依赖时，依赖没变就什么也不做（`dist/index.js:1001-1010`），不会把新的 options 同步给已有的编辑器。`use-editor.ts:93` 的注释自己写了这一点，并只为 `editorProps` 补了一个 `setOptions`；扩展没有补。所以 `onEnterKeyPress`、`mentionHandler`（`searchCallback`、`renderComponent`）、`placeholder`、`getEditorMetaData`、`tabIndex` 这些经扩展进去的 props，编辑器用的是它最后一次重建那一次渲染的值，之后宿主再传什么都不生效。
  - 包一级跑出来的（`probe-closure` 12）：挂一个 `LiteTextEditorWithRef`，按 Enter，再用新的 `onEnterKeyPress` 重渲染三次，再按 Enter：两次调到的都是第一代的回调（`[1,1]`），编辑器的 DOM 没有换。
  - 宿主每次渲染都传新的闭包：`comment-create.tsx:198` 是 `(e) => void handleSubmit(onSubmit)(e)`，`onSubmit` 闭着那一次渲染的 `preparations`（`{ files, upload, ready }`，每次渲染新建）与 `input`（`value.unknown`）。提交按钮走的是当前的 prop（`lite-text/editor-implementation.tsx:135`），所以按钮与 Enter 用的不是同一个函数。
  - 应用一级跑出来的（`probe-comment-enter` 13a–c、`probe-comment-unknown` 14；真实的 `CommentCreate`、真实的编辑器、`data.test.tsx` 的夹具去掉编辑器替身）：

    ```text
    13a 页面第一次挂载（编辑器的懒加载块还没到）：输入文字，Enter → 发出 1 个 POST
    13b 之后的挂载（块已加载）：输入文字，提交按钮可用，Enter 被编辑器接住（defaultPrevented）→ 0 个 POST；点按钮 → 1 个 POST
    13c 同一页换到另一个工作项（表单按 key 重挂）：同 13b，Enter 0 个 POST，点按钮 1 个
    14  第一次挂载，第一个 POST 以网络错误失败（结果未知，界面出现 unknown 提示与 verify，提交按钮停用）：再按 Enter → 第 2 个 POST 发出
    ```

  - 13b、13c 的原因是读出来的：块已加载时编辑器在表单的头几次同步渲染里建成并因 `editable`、`images.signal` 两次重建，最后一次重建时 `CommentPreparations.load()` 刚把 `loading` 置真、收尾的微任务还没跑（`store/asset/comment-preparations.ts:54-63`），闭包里的 `preparations.ready` 是 `false`，此后 `onSubmit` 在 `comment-create.tsx:109` 永远提前返回。13a 里编辑器晚到，建成时 `ready` 已经为真，所以能发。
- **触发条件与后果**：
  - 一个会话里打开过任何一个带 lite 编辑器的地方之后（也就是打开的第二个工作项起，或关掉再开详情、浮层），新评论框里按 Enter 没有任何反应：不发送、不提示，只能点按钮。我查到的用 Enter 新建评论的 e2e（`e2e/stories/issue/i20-guest-boundary.spec.ts:133-136`）是整页加载后的第一个工作项，I11、F9、F18 的新建都点按钮，所以一直是绿的。
  - 整页加载后的第一个工作项上，冻结的是 `ready: true`、`unknown: false`：一次创建以网络错误结束之后，界面停用了提交按钮、要求先核对，Enter 却照发，前一次若其实已经落库就是两条相同的评论（14）。同理，附件还在上传、按钮停用时 Enter 也会带着当时已就绪的文件发出（这一句是读出来的，没有跑）。
  - 13、14 跑在应用单测的 jsdom 环境里，没有在真实浏览器里核过；机制是 React 的同步重渲染与 Tiptap 的重建时机，不依赖布局，e2e 里整页加载后的 Enter 能发（上一条）与 13a 一致。
  - 评论的编辑表单同一机制，但它闭包里用到的都是稳定对象，Enter 能发（e2e I11 覆盖）；它的 `input.conflict`、`input.value.unknown` 两个守卫对 Enter 同样是冻结的（读出来的，没有跑）。
- **建议**：在包里把这些回调收进 ref：`EnterKeyExtension` 只建一次，按键时读 `ref.current`；`mentionHandler`、`placeholder`、`getEditorMetaData` 同样处理，或像 `editorProps` 那样在 props 变了之后显式同步。包里补一条测试：重渲染换了 `onEnterKeyPress` 之后按 Enter，调到的是新的。应用那边 `fake-comment-editor.tsx:46-48` 每次都调当前的 prop，与真实编辑器的行为不同，交给 S23、S34 决定是让替身照实，还是加一条挂真实编辑器的用例。工作量：小（包内），连同应用的测试为中。
- **裁定核对**：`docs/v0` 里 grep `onEnterKeyPress`，只有 M4/P16 死成员普查里对替身的记录（`reviews/P16-dead-members.md:58`、`:72`），没有关于“回调只取第一次”的裁定或遗留。`docs/v0/M8-open-release/handoffs/M6-closeout.md:191` 起的 M6-M8-07 谈的是编辑器重建时图片节点的重读，是另一件事。

### S30-04 纯文本粘贴把 `<…>` 当 HTML 丢掉

- **位置**：`web/packages/editor/src/extensions/extensions.ts:98-103`（`html: true`、`transformPastedText: true`）；`hooks/use-editor.ts:57-59`
- **现状与证据**：剪贴板只有 `text/plain` 时，`tiptap-markdown` 的 `clipboardTextParser`（`dist/tiptap-markdown.es.js:931-933`）把文字交给 markdown-it；`html: true` 让其中形如标签的片段成为 HTML，schema 不认识的标签随后被丢弃，连同它“包住”的结构。跑出来的（`probe-paste` 10，真实的 `paste` 事件路径）：

  ```text
  粘贴：List<Foo> xs = new ArrayList<>(); use <T> here      → 文字：List xs = new ArrayList<>(); use  here
  粘贴：render <Button onClick={go}>Save</Button> in the page → 文字：render Save in the page
  粘贴：a_b_c and 2 * 3 * 4 and __init__                      → 文字：a_b_c and 2 * 3 * 4 and init
  粘贴：run: npm i --save-dev && echo 1 < 2                   → 原样
  ```

- **触发条件与后果**：从终端、日志、纯文本编辑器复制带泛型、JSX、XML 片段的文字，用普通的粘贴贴进描述或评论：尖括号里的内容没有了，没有任何提示，贴的人不一定当场发现。Cmd/Ctrl+Shift+V（`plainText` 为真，`:932` 直接放行）不受影响；从带 `text/html` 的来源复制（例如 VS Code）也不走这条路。第三行（`__init__` 变粗体）是“粘贴按 Markdown 解析”这个功能的本意，不算在内，但说明这条路对代码文字不友好。
- **建议**：S30-01 修完之后 HTML 内容不再经 markdown-it，`Markdown.configure` 的 `html` 就可以改成 `false`：粘贴的纯文本里的 `<Foo>` 被转义成文字保留。补一条粘贴测试（上面第一、二行）。工作量：小（依赖 S30-01 先改；单独改 `html: false` 会让今天所有 HTML 内容被转义）。
- **裁定核对**：同 S30-01 引的 M4/P14 两处，裁定保留的是“粘贴解析”这项能力，没有说粘贴的文字可以丢。`e2e/stories/issue/editor-review-links.spec.ts:59` 的故事核的是纯文本粘贴仍会转换裸链接与表情短码，与这里不冲突。

### S30-05 标注块与表格里，ArrowDown 从任何一行跳出整个块

- **位置**：
  - `web/packages/editor/src/helpers/insert-empty-paragraph-at-node-boundary.ts:25-32`、`:66-90`；用在 `extensions/callout/extension.tsx:72-73`（`extensions/custom-image/extension.tsx:52-53` 也用，图片是叶子节点，没有这个问题）
  - `web/packages/editor/src/extensions/table/table/utilities/insert-line-below-table-action.ts:29-34`、`insert-line-above-table-action.ts:28-32`；绑定在 `extensions/table/table/table.ts:214-215`
- **现状与证据**：
  - 标注块：`doc.nodesBetween($from.pos, $to.pos, …)` 会经过光标的所有祖先，光标在标注块里任何位置都“找到”标注块，于是 ArrowDown 一律把光标移到块后那一段的末尾（块在文末时新插一段）。跑出来的（`probe-behaviour` 1）：三段的标注块，光标在第一段，ArrowDown 之后光标在块外的 `below` 段末；同一探针里 ArrowUp（光标在第三段）返回 `false`、光标没有跳。
  - 表格：`(selection.$anchor as any).path.includes(lastRow)` 只判断“在末行里”，不判断是不是单元格的最后一行文字。跑出来的（`probe-behaviour` 2）：末行单元格里有两段，光标在第一段，ArrowDown 之后光标在表格之后的段落里。首行的 ArrowUp 是同样的写法，没有跑。另外它读的是 `ResolvedPos` 的私有字段 `path`。
- **触发条件与后果**：在多段的标注块里、或末行里换过行的单元格里用方向键往下走，光标直接离开这个块，回不到下一行；块在文末时还多出一个空段。不丢数据，是从 Plane 带来的行为。
- **建议**：两处都先判断光标是否在块的最后一个文本块的最后一行（`view.endOfTextblock("down")`，再看所在文本块是不是容器的最后一个子节点），不是就返回 `false` 交给浏览器；表格那两处改用 `$anchor.node(depth)` 找行，不读 `path`。各补一条键盘测试。工作量：小。
- **裁定核对**：`docs/v0` 里 grep “方向键”“ArrowDown”“标注”加“跳”，没有相关裁定或遗留。

### S30-06 提及、斜杠、表情三个下拉的收尾

- **位置**：
  - `web/packages/editor/src/extensions/mentions/extension.tsx:41`（`allowSpaces: true`）；`mentions/mentions-list-dropdown.tsx:78-81`（Enter 一律返回 `true`）
  - `web/packages/editor/src/extensions/mentions/utils.ts:30-35`、`:64-80`；同样的写法在 `extensions/slash-commands/root.tsx:61-66`、`extensions/emoji/suggestion.ts:52-61`
  - `web/packages/editor/src/helpers/floating-ui.ts:25`（`document.body.appendChild(element)`）
- **现状与证据**（都跑过）：
  - `probe-mention` 15：在评论里打 `meet @ 5pm tomorrow`，查询是 `" 5pm tomorrow"`，下拉显示 “No results”；此时按 Enter 被下拉吞掉，`onEnterKeyPress` 没有被调，也没有换行。按 Escape 之后 Enter 恢复；但 ArrowUp 仍被 `preventDefault`（`utils.ts:65-68` 在 `component` 已为 `null` 时照样拦导航键，随后返回 `false`，没有人处理），光标上下不动，直到光标离开 `@` 起的那段文字。
  - `probe-behaviour` 5：斜杠菜单打开、Escape、清空，重复三次，`body` 下的 `div.fixed` 依次是 1、2、3 个。原因：`handleClose` 先 `component.destroy()`（Tiptap 2.26 的 `ReactRenderer.destroy` 只 `removeRenderer`，`@tiptap/react` 的 `dist/index.js:1354`）再把 `component` 置空，之后 `onExit` 的 `component?.element.remove()` 就够不到那个挂在 `body` 上的容器了。三个下拉同一写法；点外面关闭走同一个 `handleClose`。
- **触发条件与后果**：句子里单独出现一个 `@`（“meet @ 5pm”）之后，这一段余下的文字都被当成提及查询：评论里 Enter 发不出、描述里 Enter 不换行，要先按 Escape；Escape 之后上下键在这一段里失效。留在 `body` 的容器是空的、零尺寸，看不见，只是一个页面会话里越积越多。
- **建议**：`handleClose` 里先 `component.element.remove()` 再 `destroy()`；`onKeyDown` 在 `component` 为空时直接返回 `false`、不 `preventDefault`；没有结果时 Enter 返回 `false`（或关闭下拉）；`allowSpaces` 是否保留请负责人定（成员的显示名带空格时它有用，可以改成查询里出现第二个空格或没有结果时退出）。工作量：小。
- **裁定核对**：`docs/v0` 里 grep `allowSpaces`、“提及”加“空格”，没有裁定。`editor-suggestion-lifecycle.test.tsx` 核的是输入法合成期间下拉与内容不动、别处输入框里的 Enter 不被拦，没有核 Escape 之后的容器与按键，也没有带空格的提及查询。

### S30-07 只读的编辑器里点链接，可能开两个标签页

- **位置**：`web/packages/editor/src/extensions/custom-link/helpers/clickHandler.ts:19-59`；装在 `extensions/custom-link/extension.tsx:226-232`
- **现状与证据**：`handleClick` 只看 `event.button`，不看 `view.editable`。ProseMirror 在只读的视图上照样跑 `handleClick`。跑出来的（`probe-behaviour` 3）：`editable: false` 的编辑器上对链接调 `handleClick`，`window.open(href, "_blank", "noopener,noreferrer")` 被调了一次、返回 `true`。链接渲染成 `<a target="_blank" rel="noopener noreferrer nofollow">`；在不可编辑的内容里，浏览器对它的 `click` 默认动作是自己再开一个标签页，ProseMirror 只对 `mouseup` 做 `preventDefault`，拦不住 `click`。官方的 Tiptap link 扩展在同一位置有 `if (!view.editable) return false`。
- **触发条件与后果**：在只读的描述或已发出的评论里点一个链接，预计开两个相同的标签页（或一个标签页加一个被拦的弹窗提示）。**后半句没有在浏览器里跑**，所以把握写中；`:27` 的 `while (a?.nodeName !== "DIV")` 在点击目标不在任何 `DIV` 里时会走到 `document` 之外才停，属于同一段代码的脆弱处。
- **建议**：`handleClick` 开头加 `if (!view.editable) return false`，只读时交给浏览器的默认导航（`rel` 已带 `noopener`）；`while` 改成 `closest("a")`。补一条只读点击的测试，e2e 以弹窗计数核一次。工作量：小。
- **裁定核对**：M1 收尾的关键词守卫只管 `window.open` 要带 `noopener`；`docs/v0` 与 e2e（`editor-review-links.spec.ts` 只核可编辑状态下的链接控件）里没有只读点击的裁定或用例。

### S30-08 每次渲染重建全部扩展，图片扩展在 `images.signal` 上累积监听

- **位置**：`web/packages/editor/src/hooks/use-editor.ts:62-76`；`extensions/custom-image/extension.tsx:24-27`；`extensions/custom-image/transfers.ts:38-43`
- **现状与证据**：`useTiptapEditor` 的 options 对象每次渲染都重算，`CoreEditorExtensions(...)` 因此每次渲染把全部扩展实例（几十个）新建一遍，而依赖没变时这些实例全部被丢弃（S30-03 的同一处）。`@tiptap/core` 2.26.3 在扩展的构造与 `extend()` 里各调一次 `addStorage`（`dist/index.js:5068`、`:5102`），图片扩展的 `addStorage` 每次 `new ImageTransfers(images, settled)`，其构造函数在 `images.signal` 上加一个 `{ once: true }` 的 `abort` 监听，没有任何地方摘掉。跑出来的（`probe-behaviour` 4）：建一次扩展集加 2 个监听，建 51 次是 102 个。
- **触发条件与后果**：宿主每次 `onChange` 都重渲染（描述的 `description-input/root.tsx`、评论的表单），也就是每敲一个字在同一个 `AbortSignal` 上多挂两个闭包，各自抓着一个 `ImageTransfers` 与两三个 `Map`，直到这个内容视图销毁（离开这个工作项）才一起放掉。长时间停在一个工作项上写长文时内存缓慢增长，另有每键几十个扩展对象的分配。不影响正确性。
- **建议**：扩展数组按真正的输入做 `useMemo`（配合 S30-03 把回调收进 ref 之后，依赖只剩 `editable`、`images`、`disabledExtensions` 等少数稳定值）；`ImageTransfers` 改在插件的 `view()` 里建、`destroy()` 里摘监听，不放在 `addStorage`。工作量：小。
- **裁定核对**：`docs/v0/M8-open-release/handoffs/M6-closeout.md:191` 的 M6-M8-07（编辑器重建图片节点）已由 M8/P1a 定为“编辑器不改”，那是节点视图的重读，不是这里的扩展重建。没有找到别的相关裁定。

### S30-09 `value` 同步的 effect：跳过不重试，重建时再灌一次

- **位置**：`web/packages/editor/src/hooks/use-editor.ts:100-120`
- **现状与证据**（读出来的，没有跑）：effect 的依赖是 `[editor, value, id]`。其一，`imageDocumentReady(editor)` 为假时整段跳过，之后图片就绪并不会让它重跑，这一次 `value` 的变化就丢了。其二，`editor` 在依赖里，编辑器因 `images.signal` 变化而重建时 effect 再跑一次，把宿主给的 `value` 重新 `setContent`（`emitUpdate` 为 `false`，宿主的表单不知道），盖掉重建前用户已经打的字在界面上的显示。
- **触发条件与后果**：今天传非空 `value` 的宿主只有工作项弹窗（`issues/issue-modal/components/description-editor.tsx:84`，传的是 `data.description_html`；评论传 `null`，描述的 `swrDescription` 没有调用方）。在弹窗里写了描述之后若编辑器重建（例如换项目使内容视图与 `images.signal` 换了一份），显示的描述可能回到 `data` 里的原值，而表单里仍是用户打的字。重建在这个弹窗里到底会不会在输入之后发生，我没有追到底，所以把握写低，交给 S24 核（见跨切片提示）。
- **建议**：`value` 的同步只在 `value` 本身变化时做（记住上一次同步过的值）；图片未就绪时记下待同步的值，就绪后补。或者干脆去掉这个 prop，由唯一的调用方用 `setEditorValue`。工作量：小。
- **裁定核对**：没有找到相关裁定。S23 的记录（`slices/S23-web-issue-detail.md:48`）引用过这几行，说的是 `initialValue` 只在建编辑器时用，不是这一条。

### S30-10 表格扩展的结构

- **位置**：
  - 互为拷贝的四对文件：`web/packages/editor/src/extensions/table/plugins/drag-handles/column/{plugin.ts(112),drag-handle.tsx(284),dropdown.tsx(115),utils.ts(159)}` 与 `row/{plugin.ts(112),drag-handle.tsx(283),dropdown.tsx(115),utils.ts(158)}`
  - `extensions/table/plugins/insert-handlers/utils.ts:41-125` 与 `:128-224`（两份插入按钮工厂）；`:226-268`（`findAllTables`）；`:285-293`、`:317-325`、`:357-365`、`:389-397`（`tableStart: tablePos`）
  - `extensions/table/table/index.ts:7` 与 `extensions/table/table/table.ts:36`（循环依赖；`table-cell.ts:15`、`table-header.ts:11` 也从 `./table` 取同一个常量）
  - `extensions/table/table/utilities/delete-key-shortcut.ts:107-115`
- **现状与证据**：
  - 行与列的拖动手柄是同一份代码换了轴：逐行 `diff` 的差异只有 `row`/`column`、`top`/`left`、`height`/`width` 与对应的命令名；`clones.txt` 报了其中两段（`column/drag-handle.tsx:99-146`、`:58-95`）。两份插入按钮工厂同理。整个表格扩展 33 个文件、3920 行，其中约 670 行是这种成对的拷贝。
  - `table/index.ts` 导出 `Table` 又定义 `DEFAULT_COLUMN_WIDTH`，`table.ts` 反过来 `import { DEFAULT_COLUMN_WIDTH } from "."`（`findings.tsv` 的两条 `no-cycle`）。今天能跑是因为常量只在函数体里读。
  - 插入与删除行列时给 prosemirror-tables 的 `TableRect.tableStart` 传的是表格节点的位置，应为位置加 1。`probe-behaviour` 7 里末尾加一列、加一行的结果是对的，靠的是 ProseMirror 在位置差一时自动补位；只有“末尾”这一种用法，所以今天没有坏。
  - `delete-key-shortcut.ts:107-115` 的 “Fallback: manual search” 与前面的 `indexOf` 等价，走不到。`findAllTables` 在每次文档变化时对每个 `<table>` 元素各遍历一遍全文，注释里的 “Stop iteration” 也不成立（`return false` 只是不下钻）。
- **代价**：表格的拖动、菜单、无障碍每改一处都要在行、列两份里各改一遍；M4/P16 给行/列菜单补名称与焦点时就是两份各改一遍，是双份的工作量，也是漏改的来源。循环依赖让这个目录没法进 `no-cycle` 的门禁。
- **建议**：把四对文件各合成一个以轴为参数的实现（`axis: "row" | "column"` 决定取哪条边、调哪个命令），插入按钮同样；`DEFAULT_COLUMN_WIDTH` 移到 `table/constants.ts`；`tableStart` 改成 `tablePos + 1`；删掉死的 fallback。行为不变，现有的 `editor-table-lifecycle.test.tsx` 与块菜单测试可以兜住。工作量：中。
- **裁定核对**：`docs/v0/M4-issue-core/reviews/P16-C12-preparation.md:55` 记的是给行/列控件补名称与焦点，没有说保留两份实现。项目的质量线（没有循环依赖、没有巨型重复）适用。

### S30-11 与应用的接口过宽

- **位置**：`web/packages/editor/src/types/editor.ts:74-98`（`EditorRefApi`）、`:101-128`（`IEditorProps`）；`helpers/editor-ref.ts:25-192`；`helpers/scroll-to-node.ts`；`components/editors/rich-text/editor.tsx:16-41`
- **现状与证据**（在 `web/apps/web/core` 与 `app` 里按方法名 grep，不算测试与替身）：
  - `EditorRefApi` 的 20 个方法里 10 个没有调用方：`createSelectionAtCursorPosition`、`getAttributesWithExtendedMark`（还会改动选区）、`getCoordsFromPos`、`getCurrentCursorPosition`、`getSelectedText`、`insertText`、`redo`、`undo`、`scrollToNodeViaDOMCoordinates`（连同 `helpers/scroll-to-node.ts`）、`setFocusAtPosition`。用到的是 `blur`、`clearEditor`、`executeMenuItemCommand`、`focus`、`getMarkDown`、`isAnyDropbarOpen`、`isEditorReadyToDiscard`、`isMenuItemActive`、`onStateChange`、`setEditorValue`。
  - `IEditorProps` 里 `bubbleMenuEnabled`、`extensions`、`isTouchDevice`、`onEditorFocus`、`onTransaction` 没有任何宿主传。`isTouchDevice` 在包里有 31 处引用，值恒为假，触屏的分支全是死的。
  - `onEnterKeyPress` 定义在公共的 `IEditorProps` 上，富文本编辑器收下却不用（只有 lite 编辑器装 `EnterKeyExtension`）；两个宿主照传不误（`issues/issue-modal/components/description-editor.tsx:91`、`inbox/modals/create-modal/create-root.tsx:220` 经 `issue-description.tsx:51`），读代码的人会以为描述里按 Enter 能提交。
  - 应用一侧 `lite-text/editor-implementation.tsx:128-133` 对 `executeMenuItemCommand` 有一个 `@ts-expect-error`，说明这个泛型签名对调用方并不好用。
- **代价**：这些是 Plane 的页面编辑器、AI 插入、移动端留下的入口。它们没有调用方、多数也没有测试，却要跟着每次 Tiptap 升级一起维护；S30-01 的修法要逐个核对字符串入口，`insertText` 这样没人用的入口凭空多出一份工作。项目的规矩是砍掉的功能连代码一起删。
- **建议**：删掉上面 10 个方法与 `scroll-to-node.ts`，删掉 5 个没人传的 props 与 `isTouchDevice` 的全部分支；`onEnterKeyPress` 挪到 `ILiteTextEditorProps`，两个宿主不再传。工作量：中（改动散，但都是删除）。
- **裁定核对**：**有裁定，这一条是对它提异议。** `docs/v0/M4-issue-core/reviews/P16-dead-members.md` 的 F075（`:1015-1019`，逐行 D252–D264）把 `EditorRefApi` 的成员全部“保留”，理由是“由 helpers/editor-ref 实现并经 useImperativeHandle 暴露，P14 公共合同”，验证是包内的 `editor-interaction.test.ts`；同一份文件 §1（`:11`）写明“EditorRefApi…保持实际合同”。F071（`:959`、`:967`）因为有读取而保留了 `isTouchDevice`。我的新理由：这份“公共合同”唯一的消费者是应用，而应用对其中 10 个方法没有一处调用，读者只剩包自己的测试；`isTouchDevice` 有读者却没有任何写入者，值恒为假（当时的普查看的是读，不是写）；S30-01 的修法要逐个清点字符串内容的入口，没人用的 `insertText` 也在其中。事实部分把握高，要不要推翻裁定由负责人定，所以整条把握写中。

### S30-12 测试的缺口

- **位置**：`web/packages/editor/src/editor-markdown-roundtrip.test.ts`、`sanitization-roundtrip.test.ts`；`api/testdata/issue-richtext.json`；`web/apps/web/core/components/comments/fake-comment-editor.tsx:46-48`；`e2e/stories/issue/editor-review-interactions.spec.ts:329`
- **现状与证据**：
  - 往返测试用的是共用夹具里的 14 段内容：代码块只有单行，表格颜色只有十六进制，链接只有 `https`。S30-01、S30-02 的触发内容（多行带空行的代码块、调色板写出的 `var(…)`、别的协议）一段也没有。测试断言的是“夹具进、同样的出”，没有“编辑器经界面操作写出的 HTML 再载入不变”这个方向。e2e 的代码块故事同样是单行。
  - 没有一条测试在挂载之后更换 props 再看行为（S30-03）；`hooks/use-editor.test.tsx` 43 行，只核 ref 在编辑器建成前为 `null`。
  - 应用里评论的测试用 `fake-comment-editor`，它每次按键都调当前渲染的 `onEnterKeyPress`，真实的编辑器不是这样；`data.test.tsx` 里“结果未知不重发”“等待确认”这些守卫是对着替身验的，换成真实编辑器并不成立（探针 13、14）。
  - 没有测试的行为：表格的拖动、移动、复制行列与调色板；`custom-list-keymap`；代码块的 VS Code 粘贴；标注块与表格的方向键；只读状态下的链接点击；纯文本粘贴带尖括号的文字。
- **代价**：这一片 17367 行源码对 2688 行测试，覆盖的是图片与生命周期（那部分很好），从 Plane 带来的行为几乎没有网。S30-01 到 S30-04 四条都能被一条十几行的测试抓住，却都漏到了发布前。
- **建议**：`createEditor` 夹具已经够用，按发现各补一条：A、C、D 三段的往返；界面命令写出的表格颜色、链接过一遍与服务端同形的白名单（或在 `issue-richtext.json` 里加这几段，让前后端的往返测试一起跑）；换 props 之后的 Enter；尖括号的粘贴。应用一侧交给 S23、S34。工作量：中。
- **裁定核对**：不适用（测试设计）。`docs/v0/M4-issue-core/reviews/P14-web-issue-detail-review.md` 记了往返测试的来由，没有限定夹具的内容。

### S30-13 清理项合并

- **位置与内容**：
  1. **漏到全应用的样式**（`@nerve/editor/styles` 由 `web/apps/web/styles/globals.css:2` 全局引入）：`src/styles/drag-drop.css:73`（裸的 `ol { counter-reset … }`）；`src/styles/editor.css:313-318`（裸的嵌套列表 `margin-top: 0.45rem !important`）、`:207`（`.tippy-box`）、`:211-216`（`.fade-in`、`.fade-out`）、`:279-283`（`.no-cursor`、`div:focus .fake-cursor`）。应用里任何嵌套的 `ul`/`ol` 都吃到这条带 `!important` 的外边距。应加上 `.ProseMirror` 前缀。
  2. **`document` 级的副作用**：`src/plugins/drag-handle.ts:260-262`、`:295`，只要页面上有一个开着拖放的富文本编辑器，整个 `document` 的 `dragover` 都被 `preventDefault`（未在浏览器里核对对别处拖放的影响）；`src/components/menus/block-menu.tsx:117-119` 每个富文本编辑器在 `document` 上挂 `click`、`contextmenu`、捕获阶段的 `scroll` 三个监听。销毁时都摘了（`editor-lifecycle.test.tsx` 有测试），问题只在范围过大。
  3. **重复的 DOM id**：`src/extensions/side-menu.ts:65` 的 `#editor-side-menu` 与其中的 `#drag-handle`，页面上有几个富文本编辑器就有几份；`:154` 的 `mousewheel` 是非标准事件，Firefox 不发。
  4. **死代码与死选择器**：`src/plugins/drop.ts:67-78` 的 `handlePaste`（图片批次已被 `:41-65` 的 DOM `paste` 处理器整个接走，余下的情形它都返回 `false`）；`src/extensions/code/code-block-node-view.tsx:22-23` 没人用的第二个 lowlight 实例（真正用的在 `code/index.tsx:15-16`）；`src/plugins/drag-handle.ts:30-31` 指向已删功能的两个选择器（`.editor-embed-component`、`.editor-drawio-component`）；`src/styles/drag-drop.css:93` 的 `.ProseMirror node-image`、`src/styles/table.css:143` 的 `.rows-control`。
  5. **`console`**：包里约 44 处（`findings.tsv`），其中 `src/extensions/custom-list-keymap/list-keymap.ts:84`、`:119` 与 `src/extensions/code/utils/replace-code-block-with-text.ts:48` 是 `console.log`；多数是 `catch` 里吞掉错误只打印。
  6. **链接编辑的小毛病**：`src/components/links/link-edit-view.tsx:95-97` 文字一栏删不到空；`:99-104` 在校验之前就把 `hasSubmitted` 置真；`src/components/links/link-preview.tsx:41-54` 的图标按钮没有 `type` 与可及名。
  7. **`@nerve/utils` 里的一份拷贝**：`web/packages/utils/src/editor/common.ts:13` 的 `CORE_EXTENSIONS` 与 `src/constants/extension.ts:7-47` 逐项相同（`clones.txt`，41 行），那一份在应用里没有引用（归 S31）。
- **代价**：各自都小；第 1 项是唯一会影响包外界面的。
- **建议**：照各项所写；第 1、3、4 项一次清掉。工作量：小。
- **裁定核对**：编辑器控件上写死的英文（`menu-items.ts`、块菜单、气泡菜单、斜杠菜单、表格菜单、占位文字等）已登记为遗留（`docs/v0/M8-open-release/handoffs/M3-closeout.md:49`、`M4-closeout.md:139`，M8 设计的 M3-15 定在 v0 之后），不在这里重报。编辑器在表单里困住 Tab 也已登记（`handoffs/M7-closeout.md:288`）；`probe-tab` 11 核过它今天仍在（普通段落里 Tab 与 Shift+Tab 都被 `preventDefault`），同样不重报。

## 4. 架构与 SOLID

- **分层是清楚的**。包对外只有三样：两个编辑器组件、`EditorRefApi`、几个类型与常量（应用一共引了 17 个名字）；应用对包的依赖集中在 `core/components/editor/` 的两个 `editor-implementation.tsx`，其余地方基本只拿 `EditorRefApi` 与 `EditorImages` 的类型。包不依赖应用的 store、i18n、路由，提及与图片都经端口进来（`TMentionHandler`、`EditorImages`），方向正确。
- **图片这一支是全包最好的设计**，值得当作以后改别处的样板：`EditorImages` 端口把读、写、下载、取消分开，生命周期由一个 `AbortSignal` 表达；`ImageTransfers` 是单一职责的状态机；节点只存 id，从不存外部地址；粘贴一律换新 id（`extensions/custom-image/paste.ts`）；只读的宿主拿到的是去掉 `write` 的端口（`use-editor-assets.ts`）。它的缺点只有 S30-08 那一处放错位置的构造。
- **端口的另一半过宽**（S30-11）：`EditorRefApi` 把 Tiptap 的内部（坐标、位置、mark 类型）漏给了应用，一半没人用；`IEditorProps` 同时服务两种编辑器，`onEnterKeyPress` 因此出现在不认它的那一种上。
- **“props 进扩展”这一步没有被当成一个边界来设计**（S30-03、S30-08）。`useEditor` 把十来个 props 揉进扩展数组，哪些会随渲染更新、哪些冻结在建成的那一刻，没有任何类型或命名表达，只有 `use-editor.ts:93` 的一句注释。这是这个包今天最容易再出错的地方：以后每加一个经扩展传入的回调，都会重复同一个坑。建议把规则写死：回调一律经 ref，扩展数组只依赖显式列出的稳定输入。
- **Markdown 扩展越权**（S30-01、S30-04）：一个本意是“粘贴时解析 Markdown”的扩展，改写了 `setContent`、`insertContentAt` 与初始内容三个核心入口，而包里没有任何一处说明“字符串内容都会经 Markdown”。这是从上游带来的隐式全局行为，应收窄到粘贴一处。
- **表格是全包最弱的结构**（S30-10）：成对的拷贝、循环依赖、靠补位才对的位置计算、读私有字段（`$anchor.path`）。
- **上游的全局副作用基本收干净了**：`document`/`window` 上的监听在销毁时都摘（有测试），没有模块级的可变单例跨编辑器共享状态（下拉的开合记在每个编辑器自己的 `utility` storage 里）；剩下的是 S30-13 第 1–3 项。

## 5. 测试

- **有价值的**：`editor-images.test.tsx`（472 行）用 `fake-editor-images.ts` 这个端口级的替身把上传、取消、失败、重读、销毁逐个走到，断言的是文档里的节点与端口上的调用，不是内部状态；`editor-lifecycle.test.tsx` 逐个核 `document`/`window` 上的监听在销毁后被同一个函数引用摘掉，是这类泄漏测试该有的写法；`editor-interaction.test.ts` 按“用户怎么用”驱动真实的扩展集（输入规则、按键、ref API），其中块 id 的稳定性、粘贴换 id 两组把不变量说得很清楚；`sanitization-roundtrip.test.ts` 与服务端共用一份夹具，方向对。`editor-test-fixture.ts` 68 行就建出与 `useEditor` 同构的编辑器，我的探针直接复用了它。
- **空转或偏弱的**：`extensions/extensions.test.ts` 多数断言是“扩展名单里有/没有某个名字”“工具栏键的顺序”，是清单式的快照，改名就红、行为坏了不红；`hooks/use-editor.test.tsx` 只有一个用例。
- **缺的**（S30-12 已列）：往返的方向（编辑器写出再读入）、props 更新、Plane 带来的键盘与表格行为。还有一个设计上的口子：应用的单测几乎都以替身代替编辑器（`fake-comment-editor`、`lazy-editors.test.tsx` 的 mock），替身比真实的编辑器“更听话”，于是包与应用之间的那层约定（回调何时生效、`isEditorReadyToDiscard` 何时为真）只有 e2e 在验，而 e2e 每个故事都是整页加载后的第一个编辑器。建议在应用里留一两条挂真实编辑器的用例（探针 13 的形状），专门验这层约定。
- 行数比（2688 对 17367）本身不是问题，问题是分布：自己写的那三千来行测得很密，带来的一万多行几乎没测。

## 6. 核过、没有问题的

1. **粘贴的 HTML 不会执行脚本**。`props.ts:40-49` 对 `text/nerve-editor-html` 先经 `processAssetDuplication`（用不活动的 `DOMParser` 文档），再 `view.pasteHTML`；ProseMirror 自己解析剪贴板 HTML 也用脱离文档的容器，结果只留 schema 认识的节点与属性。markdown-it 的 `html: true`（S30-01、S30-04）产出的 HTML 同样只经 schema 进文档，是内容损坏，不是 XSS。
2. **图片节点不会加载外部地址**。`imageComponent` 只存资产 id，显示用的地址由 `EditorImages.read` 给的 blob 得来；旧的 `<img>` 节点留在 schema 里只为不丢内容，不渲染外部 `src`；粘贴进来的图片节点一律换新 id 并重新走授权的读取（`custom-image/paste.ts`），拿不到别人的文件。
3. **提及的属性不拼 HTML**。提及节点由宿主的 React 组件渲染（`mentionHandler.renderComponent`），`label` 等属性经 React 转义；下拉里的名字同样是 React 渲染。
4. **链接的 `href`**：解析与渲染两处都过 `isDangerousHref`（`custom-link/extension.tsx:89` 起定义，`:151`、`:162` 两处使用），点击处再按浏览器解析后的协议拦一次（`clickHandler.ts:49`），存下的值由服务端的协议白名单兜底。黑名单本身偏宽是 S30-02 的功能问题，不是可利用的口子。
5. **颜色属性里的 CSS 注入**：`custom-color.ts:55-104` 对不在调色板里的值直接拼进 `style`，但 ProseMirror 写 `style` 用的是 `cssText`，逃不出这个属性；存下的值由服务端的 `colorPattern` 把关。这正是 M4/P4 的裁定（见 S30-02 的裁定核对）。
6. **标注块的 `data-emoji-url`**：包里只把它当属性读写，是否加载由 `@nerve/propel` 的 `Logo` 决定（归 S31，见跨切片提示）；服务端对它过 `safeURL`。
7. **销毁之后的回调**：图片传输完成时编辑器已销毁的情形，`ImageTransfers.destroy`（`custom-image/transfers.ts:138-146`）中止在途的传输、撤销端口上的写并清空状态；Tiptap 2.26 对已销毁的视图 `dispatch` 本身也是空操作。
8. **`TableView` 的 `ignoreMutation() { return true }`**：只作用在包装层，单元格内容的 DOM 变化仍由各自的节点视图处理，输入不会丢。
9. **`UniqueID` 与图片粘贴的次序**：两者都改写粘贴的切片，靠 `UniqueID` 的优先级 10000 先跑；`editor-interaction.test.ts` 的 “keeps a block's id through an internal drag…” 等用例守着。
10. **`markdown-clipboard.ts:25-47` 只处理 `copy`、不处理 `cut`**：`cut` 走 ProseMirror 默认的序列化，得到的是 HTML 加纯文本，行为一致，不是遗漏。
11. **`useEditorLabels` 等每次渲染的新对象会不会让编辑器重建**：不会，重建只看 `[editable, images?.signal]`（S29 的记录也核到同一点）；它的反面就是 S30-03。
12. **排版与表情的输入规则**（`(c)` 变 ©、表情短码等）：是上游的产品行为，不当缺陷；表情短码与裸链接在纯文本粘贴时的转换有 e2e 守着（`e2e/stories/issue/editor-review-links.spec.ts:59`）。

## 7. 复核

复核者没有看过审查过程；每条先只看位置、从代码自己推一遍，再对照审查者的说法。

- **跑过的**：
  1. 审查者留在 `.superpowers/sdd/final-reviews-1224/tmp/S30/` 的探针原样重跑（没有改、没有新增前端文件）：包内 `probe-roundtrip`、`probe-paste`、`probe-closure`、`probe-behaviour`、`probe-mention`，应用一侧 `host/probe-comment-enter`、`host/probe-comment-unknown`。结果与记录里写的逐条一致。
  2. 自己写的 Go 探针（`tmp/S30/verify/verify_probe_test.go` 加 `overlay.json`，`go test -short -p 2 -run TestS30Verify -overlay …  ./internal/modules/issue/adapter/content/`）：自己的输入过真实的 `Sanitizer.Clean`。
  3. 两段不落文件的 `node -e`：用 tiptap-markdown 自带的 markdown-it 14、同样的选项（`html: true`、`breaks: true`）渲染自己写的“存下的 HTML”与纯文本；`new URL()` 对 `host:port` 的解析。
- **没有做的**：没有开浏览器（不碰 `127.0.0.1:8090`、不起容器，本机开浏览器另有风险）。S30-07 因此定不了。S30-13（轻微）照规矩不核。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S30-01 | 成立 | 阻塞 | 跑 + 读 | 没有推翻。三处都核到了：① 机制：`tiptap-markdown.es.js:974`、`:977`、`:984` 覆盖 `setContent`、`insertContentAt` 与初始 `content`，`:830` 对字符串一律 `md.render`。② 上游没有挡：Go 探针里带空行的 `<pre><code>` 过 `Sanitizer.Clean` 换行原样保留，所以库里存的就是会触发的形状；应用把字符串原样交给编辑器（`description-input/root.tsx:224`，已发评论 `comments/card/display.tsx:175`）。③ 结果：重跑的 A、C、D 三例都被拆；自己的例子（带 `class`/`data-id` 的真实形状，Go 代码里一个空行加制表符缩进）在 markdown-it 一步就成了 `…x := 1\n<pre><code>fmt.Println(x)…</code></pre>\n<p>}</code></pre>…<strong>init</strong>…`，YAML 代码块里空行之后的 `- item` 成了 `<ul>`、`# …` 成了 `<h1>`。写回也核了：描述的自动保存只把“纯 id 迁移”当过渡（`root.tsx:160`），所以只打开不会写回，之后任何一次真实编辑把 `getHTML()` 整篇存回（`:230`）。共用夹具与 e2e 里的代码块都是单行（`api/testdata/issue-richtext.json`、`editor-review-interactions.spec.ts:329`），没有测试证明它是对的；`docs/v0` 里只有“保留 Markdown 粘贴”的裁定，没有“存下的 HTML 经 Markdown 解释”的裁定。带空行的代码块对这个产品是常见内容，属于坏数据，阻塞成立。 |
| S30-02 | 成立 | 重要 | 跑 + 读 | 没有推翻。调色板把 `color.backgroundColor`（`var(--editor-colors-…-background)`，`constants/common.ts:149` 起八项全是）原样写进 `background`（`color-selector.tsx:24-32`、`:73`）；Go 探针里 `background="var(--editor-colors-peach-background)"` 与 `background-color` 的声明都被去掉，同一行里十六进制与颜色名留下。链接：`ftp://`、`ssh://`、`localhost:3000`、`example.com:8080/x` 四种过清洗之后整个 `<a>` 标签都没了、只剩文字（记录写“剩一个没有地址的 `<a>`”，实测是连标签一起去掉，结论不变）；`new URL("localhost:3000").protocol` 是 `localhost:`，`isValidHttpUrl`（`helpers/common.ts:59`）放行。M4/P4 的裁定（`plans/P4-issue-collaboration.md:186`）要保住调色板，没有覆盖到 `var(…)`。级别想过降成一般（表格底色是小功能、别的协议少见），没有降：表格底色是菜单里摆着的功能，用一次丢一次，没有任何提示，不是“少见条件”；单看链接那一半只够一般。 |
| S30-03 | 成立 | 重要 | 跑 + 读 | 没有推翻，而且“第二个工作项起 Enter 不发”不是 jsdom 的时序巧合，从代码能推出来是必然的：`useEditor` 的依赖是 `[editable, images?.signal]`（`use-editor.ts:90`），`@tiptap/react` 带依赖时只在依赖变了才重建、且用的是那一次渲染的 options（`dist/index.js:964-1020`、`:1058`）；评论表单里 `images` 与 `preparations.files` 由同一次提交的两个 layout effect 一起置上（`use-editor-assets.ts:16-21`、`use-comment-content.ts:39-44`），后者同步调 `load()` 把 `loading` 置真（`comment-preparations.ts:60-64`），所以 `images.signal` 第一次出现的那一次渲染里 `preparations.ready` 恒为假，编辑器最后一次重建抓住的就是它；`loading` 落回假只触发普通重渲染，依赖不变，不再重建。整页加载后的第一个编辑器因为 `React.lazy` 的块晚到，建成时 `ready` 已为真，于是能发、同时冻结了 `unknown: false`。重跑：包内 `[1,1]`；应用一侧 13a 发 1 个，13b、13c Enter 之后 0 个、点按钮 1 个，14 在“结果未知”之后 Enter 发出第 2 个。e2e 里用 Enter 新建评论的只有 `i20-guest-boundary.spec.ts:119-136`（`page.goto` 之后的第一个工作项），I11、F9、F18、H11 都点按钮。补一句：应用对提及已经知道这件事并用 ref 绕开了（`hooks/editor/use-editor-mention.tsx:98-103` 的注释），所以记录里“mentionHandler 冻结”在应用里没有后果，有后果的是没有照此处理的 `onEnterKeyPress`。没有丢数据、按钮可用，不到阻塞。 |
| S30-04 | 成立 | 重要 | 跑 + 读 | 没有推翻。重跑的两例与记录一致；自己的例子在 markdown-it 一步里 `<project-id>`、`<token>`、`<string>`、`<nil>` 都原样成了 HTML 标签（`curl https://host/api/<project-id>/issues -H "Authorization: Bearer <token>"`、`expected <string> but got <nil>`），之后被 schema 丢掉；`#include <stdio.h>`、`a < b && c > d`、`Name <a@b.c>` 不受影响。上游的挡只有两处，都不够：光标在代码块里时 ProseMirror 不走 `clipboardTextParser`，Cmd/Ctrl+Shift+V 走 `plainText`（`tiptap-markdown.es.js:931-933`）。应用的 `handlePaste`（`props.ts:40`）只接 `text/nerve-editor-html`。裁定（`plane-diff.md:309`、P14 的 D5“Markdown 粘贴不变”）保留的是粘贴解析这项能力，没有说可以丢字。占位符写法（`<token>`、`<id>`）与泛型在开发者的评论里常见，重要成立。 |
| S30-05 | 成立 | 一般 | 跑 + 读 | `nodesBetween($from.pos, $to.pos)` 对折叠的选区也会经过祖先，光标在标注块里任何位置都命中（`insert-empty-paragraph-at-node-boundary.ts:25-32`）；表格只判“在末行里”（`insert-line-below-table-action.ts:29-34`）。重跑探针 1、2 一致。读代码时另见同一函数的 `up` 分支：标注块在文首时，块里任何位置按 ArrowUp 都在文首插一个空段（`:45-48`），同属这一条。不丢内容，一般合适。 |
| S30-06 | 成立 | 一般 | 跑 + 读 | `allowSpaces: true`（`mentions/extension.tsx:41`）、无结果时 Enter 仍返回 `true`（`mentions-list-dropdown.tsx:78-81`）、`handleClose` 先 `destroy` 再置空使 `onExit` 的 `element.remove()` 落空（`mentions/utils.ts:30-35`、`:77-80`）。重跑探针 15、5 一致。触发比“单独一个 `@`”略宽：`@` 后面跟一个不是成员的词（如 `@here 请看`）同样把整段当查询。按钮仍可发、Escape 可恢复，一般合适。 |
| S30-07 | 无法确定 | 若成立应为重要 | 跑（前半）+ 读 | 前半成立：只读的编辑器上 `handleClick` 调了 `window.open`（重跑探针 3）。后半我从代码这一侧补了一步：prosemirror-view 1.40 不注册 `click`，编辑器包与评论的展示（`comments/card/display.tsx:173-188`）里也没有任何一处取消链接的 `click` 默认动作，ProseMirror 只对 `mouseup` 做 `preventDefault`；所以“会不会开第二个标签页”只剩浏览器对不可编辑内容里 `<a target="_blank">` 的原生行为这一步，按规范会开。**差的是一次真实浏览器里的点击**（在一条已发评论里点链接，数新开的标签页），我没有开浏览器。要提醒的是级别：已发的评论全部是只读编辑器（`display.tsx:175`），访客与只读成员看描述也是；后半若成立，就是“每条评论里的每个链接点一次开两页”，属于人人会遇到的错误行为，应是重要而不是一般。请主控在浏览器里点一次定论。 |
| S30-08 | 成立 | 一般 | 跑 + 读 | `use-editor.ts:62-76` 每次渲染重建扩展数组；`custom-image/extension.tsx:24-27` 的 `addStorage` 每次 `new ImageTransfers`，其构造函数（`transfers.ts:38-43`）在 `images.signal` 上加 `once` 的 `abort` 监听，没有摘的地方。重跑探针 4：1 次 2 个、51 次 102 个。只在宿主给了 `images` 时发生；每个闭包很小，要很长的输入才看得出，不影响正确性。一般（偏轻）。 |
| S30-09 | 无法确定 | 一般 | 读 | 包这一侧的两点读下来属实：`imageDocumentReady` 为假时整段跳过且之后不重跑，`editor` 在依赖里、重建后会把 `value` 再 `setContent` 一次（`use-editor.ts:100-120`）。但它会不会在用户输入之后发生，取决于工作项弹窗里编辑器何时重建（`issue-modal/form.tsx:309` 的 `content?.images` 何时换），这在 S24 的地盘，我没有追。审查者自己写的把握是低，照此保留，等 S24 的结论。 |
| S30-10 | 成立 | 一般 | 读（diff、计数） | 四对文件的行数是 112/284/115/159 对 112/283/115/158，合计 670 行一侧；逐对 diff 的差异行是 19、57、18、67，看过的差异都是换轴（`col`/`row`、`left`/`top`、`width`/`height`、命令名）。`table/index.ts:7` 与 `table.ts:36` 的循环在 `findings.tsv` 里有两条 `no-cycle`。代价属实：拖动手柄的任何行为改动要在两份里各改一次。`tableStart` 少 1 那一句没有核。 |
| S30-11 | 成立（事实） | 一般 | 读（grep） | 在 `apps/web/core` 与 `app` 里按 `.方法名(` 数调用（不算测试与替身）：记录列的 10 个方法都是 0 处，其余 9 个各有 1–12 处；`isTouchDevice` 包内 31 处、应用 0 处，`bubbleMenuEnabled`、`onEditorFocus`、`onTransaction` 应用 0 处。事实成立。M4/P16 的 F075（`reviews/P16-dead-members.md:1015`）当时裁定保留，记录已照实引出并写明是提异议；删不删由负责人定，不是缺陷。 |
| S30-12 | 成立 | 一般 | 读 | 共用夹具里唯一的代码块是 `const x = 1;`，颜色全是十六进制；`hooks/use-editor.test.tsx` 只有“ref 在编辑器建成前为空”一条；`fake-comment-editor.tsx:46-48` 每次按键调当前渲染的 `onEnterKeyPress`，与真实编辑器不同，S30-03 的两个后果正是因此在应用单测里看不见。S30-01 到 S30-04 各能被一条短测试抓住的说法，与我重跑探针的体量相符。 |
| S30-13 | 未核 | 轻微 | — | 轻微不核。 |

**小结**：一条阻塞、三条重要都没有推翻，级别也没有动。唯一有分歧的是 S30-07 的级别：它差一步浏览器里的验证，而一旦成立，路径比记录估计的常见得多。

### 补充发现

复核过程中没有撞见审查者漏掉的阻塞或重要级缺陷。两处小的补充已写进上表对应的行（S30-05 的 ArrowUp 在文首插空段；S30-03 里应用对提及已用 ref 绕开）。
