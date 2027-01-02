# M9 P2 会话页面和本人同意

2027-01-01 · [任务 T7 与 T8](../plans/P2-oauth-connections.md#L91) · [P2-A2 与 A5](../specs/P2-oauth-connections.md#L81)

## 交互约束

- [两条独立路由](../../../../web/apps/web/app/routes/core.ts) 共用 [本人会话布局](../../../../web/apps/web/app/%28all%29/settings/connections/layout.tsx)。[身份守卫](../../../../web/apps/web/core/layouts/wrappers/authentication-wrapper.tsx) 依然等待会话、账号和资料，只对 `SESSION` 取消已完成引导与已选工作区的前提。现有登录、注册继续核对站内 `next_path`。普通设置继续受原规则控制。P4 与 P6 如需零工作区的本人确认，复用这层布局条件。
- [入口](../../../../web/apps/web/app/entry.client.tsx) 先移除地址片段再启动认证。[标签页内定位](../../../../web/apps/web/core/lib/connection-request.ts) 只保存短期句柄、过期时刻和绑定的会话标识。无有效句柄、存储被禁用、过期或换号时不能授权。完成决定立即删除句柄。校验成功才跳转到服务器选定的同来源回调。
- [本人会话服务](../../../../web/apps/web/core/services/connection.service.ts) 复用生成契约及当前登录的 API 客户端。[列表](../../../../web/apps/web/core/hooks/use-connections.ts) 才能进入按登录隔离的缓存。核验、单次提交值、密码和证明只在当次页面或调用中使用，禁止缓存或自动跟随跳转。
- [选择范围](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx) 与业务层按所选项目合并允许项，整区才包含区级动作。切换范围后重新预选只读。仅本人事项与未来项目单独提示。旧连接为一个时预选替换，多个时要求显式选择。应用声明可以隔离多凭证才显示保留并新增，还要填写不同名称。显示旧授权与动作增减，提交时传具体动作键、快照和选定的版本。即使没有任何项目或工具，也可拒绝。
- [同意页](../../../../web/apps/web/core/components/settings/profile/connections/consent.tsx) 在高风险选项上先验证密码再提交。每次变更清除输入，验证后再次检查标签页、账号和请求。未确认的决定必须重新查看，不能自动重发。[管理页](../../../../web/apps/web/core/components/settings/profile/connections/connections.tsx) 只能通过点选目标后读取最新版本，再显式确认断开。换号后丢弃迟到结果。

## 验证记录

首次路由红测确认未引导账号被送往引导页。组件红测还发现原生禁用正在聚焦的按钮会丢失键盘焦点，改为忙碌期间用 `aria-disabled` 配合重复提交保护。断开确认默认聚焦取消，错误使用可聚焦警示区。验证同时覆盖 320 像素窗口、刷新、跨会话迟到响应、失效和只读回退。


本轮复审再补三项回归。最初三项都能复现，授权页的密码曾被渲染到输入框属性，历史页恢复后仍可看到旧确认步骤，连接清单也无法区分已授予的范围和降权后的有效范围。改为只在输入框接收密码、提交时立即清空，并在浏览器冻结文档前同步卸载两页的临时状态。恢复时重新核对。已绑定登录的短期请求会在跨标签退出或换号时删除。管理和替换都分别显示原授权上限与当前有效的工作区、项目、动作和本人可见限制。没有有效范围仍可断开。复核回调边界后另加 IPv6 回环完整写法、空用户信息和 IPv4 非标准简写三个用例，修正前两个。更改后共 4 文件 55 项定向测试通过。

[Vite](../../../../web/apps/web/vite.config.ts) 在开发模式代理两个发现路径和 API。用独立的本机临时上游和真实 Vite 实例逐路径请求，3 条代理路径完整到达，两个 HTML 文档均返回 200，具有 no-store、no-referrer、DENY 及禁止嵌框的 CSP。嵌入版安全头由服务端测试独立验收。

## L2 配对

[页面](../../../../e2e/stories/mcp/l2-consent-page.spec.ts) 与 [API](../../../../e2e/stories/mcp/l2-consent-api.spec.ts) 都使用 [expectConsentOutcome](../../../../e2e/fixtures/assert/connections.ts)，按独立合成用户统计全部授权与码，包括已失效记录，检查唯一版本、目标、具体读取动作及无持续刷新。校验时不读取凭据摘要或用户正文。

- 页面从 320 像素视口进入，测试注册、登录、未完成引导、零工作区、关闭、拒绝、刷新、键盘同意和管理页复核，最后跨标签换号。首次暴露登录与注册表单的邮箱框同名且路由过渡未完成，改为等到注册路由和确认密码框均可用。Chromium、Firefox 各通过 81 项断言。
- API 测试未登录发起和注册后拒绝、过期、无效与已轮换的提交值、PAT 代批、缺少必要读取能力、换号前的本人证明、不同浏览器以及双提交。成功与拒绝均核对签发者和原状态，使用独立 S256 客户端换码，验证有效项目和实际只读，重放失败。首轮 82 项断言通过，后续复测把另一浏览器的请求提前到换号前，覆盖两个请求同时存在。
- WebKit 在本机 HTTP 回环地址不接收安全 Cookie。仅私有项目 mcp-webkit 开启[临时 TLS 代理](../../../../e2e/fixtures/mcp-https.ts)。每个故事独立生成仅用于回环 IP 的临时证书，保留原 Host、Origin 和多值响应头。测试进程临时信任该证书后恢复，结束关闭端口并清理目录。自签名例外只用于该项目的浏览器上下文。普通浏览器、产品和生产校验不变。独立的无凭据回环探针已用 WebKit 验证双 Secure Cookie、原请求头以及 Node 证书集合恢复。

## 本机复验

```bash
export PATH="$PWD/bin/local/node24/bin:$PATH"
pnpm --filter web exec vitest run --maxWorkers=1 core/store/root.store.test.ts core/lib/landing.test.ts core/lib/connection-request.test.ts core/layouts/wrappers/authentication-wrapper.test.tsx core/components/settings/profile/connections
make lint-web TURBO_QUIET="--output-logs=errors-only --concurrency=1"
make knip
VITEST_MAX_WORKERS=5 make test-web TURBO_QUIET="--output-logs=full --concurrency=1 --env-mode=loose"
```

- 完整 `lint-web` 的 50 项任务和 `knip` 均通过。新 CLI 复用仓库对旧版本 Node 的报错检查。关键词 90 组无命中，中英文翻译读取 2,061 键，分层检查 1,564 个源文件。页面分母 636 项，其中 534 项在三个浏览器各执行一次，102 项为原有例外。L1–L4 都有页面和 API 配对。
- 前端套件与其他大型回归同时执行时编辑器旧有表格键盘用例发生 5 秒超时。单独运行该文件 65 项通过，降低并行度后编辑器 2,274 项通过，未放宽用例阈值。
- 全站旧巡检首次比对真实路由清单，构建 48 条、巡检 46 条，缺两条本人页面。[路线表](../../../../e2e/fixtures/whole-app-pages.ts) 已在完成引导的设置巡检追加真实空列表和不带交互请求的地址。核对标题、重试与零授权决断请求，复用全站 CSP、站外请求、控件名称、唯一主地标检查。补齐后直接读取构建清单和巡检表，双向比对 48/48 通过。
- 开启回环 TLS 后，使用新构建在三浏览器配置的 `mcp-webkit` 项目复测，L2 页面实际通过（25.1 秒）。已验证同一请求注册回跳、窄屏、键盘拒绝与同意、本人复核和跨标签换号。配合前述 Chromium 与 Firefox 页面结果，三个引擎均已完成 L2。
- 收紧浏览器绑定后，新构建复测 L2 API 通过（455 毫秒），新建另一浏览器请求后才执行换号，证明同时存在的两个浏览器请求相互独立。同轮 Firefox 的 L2 页面通过（16.1 秒）。
- 首次完整运行 web 应用暴露 5 个失败文件。一个是 [RootStore 会话边界](../../../../web/apps/web/core/store/root.store.test.ts) 新增的服务未同步进入 21 项旧计数，已更新为 22 项，并增加显式换号断言。旧服务调用列表、决定、断开均返回会话切换错误且不发送请求，新服务使用新会话读取。其余 4 个旧页面文件出现共享构建包解析错误或归档渲染失败。停止交错构建后，5 个文件共 45 项复测通过，未修改旧页面或旧断言。
- 收紧浏览器绑定后的默认私有项目 L1–L4 共 8/8 通过，L2 页面 5.2 秒、API 379 毫秒，产物检查通过。全站巡检在同一轮的独立重跑中，清单、未登录、工作区和设置四项全部通过，覆盖实际页面加载的站外请求、CSP、主地标与可访问名称。
- 最后一轮复审增加多连接改名回归。已有 Office 和 Travel，替换 Office 时输入含两端空格的 travel 曾能继续。新增和替换现在共用重名校验，去掉首尾空格并忽略大小写，只排除正在替换的这一条。保留自己的名称可以继续。提交按钮与输入框提示、服务端均校验。重名测试从失败转为通过，连同 RootStore、身份守卫、回跳及组件共 5 文件 62 项定向通过。
- 最终完整前端复测按上述 5 个 worker 命令执行，18/18 任务通过，用时 10 分 3 秒。8 个测试包合计 978 个文件、13,615 项通过，其中 web 应用 876 文件、10,897 项。重名修订与本轮全量运行有重叠，因此另按最终文件单独执行前述 62 项，并复验 TypeScript、oxlint、格式、中英文同步、关键词、翻译引用与分层，全部通过。
