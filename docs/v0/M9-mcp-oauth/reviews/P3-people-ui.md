# M9 P3 连接页面、项目词典与人员候选

## T2 连接与授权页

[授权选项](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)取目标所有可达动作的并集，再按返回的 daily、write、elevated 和 C/R 键逐项筛选。首次选择仅预选普通只读。选择日常后，增删项目时仍保留日常预设，任何写权限都要显式重选。每次改变范围、预设或勾选时清空当前密码。后续引入日常写操作时需单独呈现和验证。

[连接详情](../../../../web/apps/web/core/components/settings/profile/connections/connection-details.tsx)区分初次授权上限、当前有效工作区和项目权限、工具名、说明和允许的动作。原授权保留上限信息，失效、服务关闭、当前权限不足均可断开。有效目录由服务端根据同一份当前权限生成。成员角色变更可能不改变连接版本，[复核视图](../../../../web/apps/web/core/components/settings/profile/connections/connections.tsx)与来源行绑定，刷新返回新行后不再显示旧复核结果。

- 第一轮补两条测试，原实现缺工具说明、停用原因，17 过 2 败。修复后 19 过。新增日常预设测试，原页没有入口，修复后 20 过。
- `pnpm --filter web check:types`、`pnpm --filter @nerve/i18n check:sync`、`node tools/i18n-keys.mjs`、`node tools/keywords.mjs` 和定向 oxlint 通过。
- Web 全量单测 18/18 个任务通过。目录复核的三个反例也已修复。仅开放 blocked 时不再推荐其余简报，只授成员主页时不再教模型使用 assignee。外层 Schema 保留各合法分支的嵌套字段并集，避免 R.list 去掉 open 后错误禁止 R.profile 的 open。示例按实际剩余条件生成，版本示例落在 versions 分支。工具标题、用途说明和相邻推荐经[自动校验](../../../../server/internal/modules/mcp/app/cards_test.go)。

## T4 原业务复用与授权

[组合层](../../../../server/internal/bootstrap/mcp_people.go)要求调用者处于授权后的受限读事务内。工具先核对账号和 grant，再按目标与动作给原生授权器加上限。普通会话和 PAT 仍通过原有凭据复查及签名流程。最终应答的权限变化由共享资源层在事务外复核。

| 入口 | 原生读取与限制 |
|---|---|
| `get_project` 的设置与开关 | 与 [GetProject](../../../../server/internal/modules/project/app/get_project.go) 复用同一个实例和 project.read 判定，不签发封面地址。仅概览不展示自动归档、负责人、默认指派或内部词典。实际项目成员还需获准 R.member 才能补充仍然活跃的负责人和默认指派显示名。 |
| 状态与标签 | 复用 ListStates、ListLabels，按原顺序返回可见词条。默认状态标出 default，完成组可有多个状态。标签给所属父标签名称。项目、状态、标签引用分开，绑定真实项目。 |
| `find_people` | 先用 ListProjectMembers 取项目有效关系。指派沿用 issue.CanAssign，提及用 IssueMentionMembers，订阅可见性不改变提及资格。existing_member 使用关系 ID 生成引用，指派和提及分别按用途封装账户引用。 |
| 公开姓名 | [工作区用例](../../../../server/internal/modules/workspace/app/list_members.go)仅对符合条件的账户批量取 PublicProfiles，窄投影没有地址和头像。查询姓名和 me 都须过用途校验。结果最多列五人，同名时不设默认选择，逐项返回可直接复核的 next。令牌式引用不可跨项目、用途或连接代用。 |

**词典续页约定。** 为覆盖长词典，仅 states 和 labels 新增可选 cursor。继续时直接使用 next 所给的 `project + include + cursor`。游标受原权限范围、项目和词典类型约束，从上次实际交付的末项之后开始。末项消失时要求重新读取。原生项目词典仍读取该项目整份列表，在受限快照内按显示顺序和 UTF-8 预算截取。父标签名称过长时用 parent_ref，省去异常颜色，保留当前词条原名。人员过多时提示缩小姓名范围。

### 红绿与自审

1. 先写候选、用途、词典和续页测试，原无对应端口，编译失败。实现后，测试用上次选择后的 ID 列表比对另一人，修正为冻结首批 ID 后交叉核对，两人均能通过自己的 next 独立复核。
2. 长中文姓名样本导致超出 4 KiB。改为完整匹配、按编码字节限制输出姓名长度，保留引用。仅概览样本还暴露自动归档月份，收紧至项目成员。两条测试均复验通过。
3. PostgreSQL 18.6 的原生加人入口拒绝直接添加工作区管理员为项目访客，响应 422。改用普通工作区成员先加入项目为访客、再提升工作区角色。校验其 me 不能指派、可提及，也校验已离开本项目但仍在另一项目的同名账户不会入选。
4. [双协议测试](../../../../server/internal/bootstrap/mcp_people_protocol_test.go)通过真实测试授权、换码和 HTTP 调用，逐个比对 JSON 文本与结构化对象。两版工具正文的 UTF-8 字节数一致，设置 303、六状态 1,372、单标签 291、开关 398、两名候选 1,008、各自选择后 340 与 343。统计口径为工具正文，不含重复承载的传输外壳。
5. 255 个需 JSON 转义的特殊字符曾令单个父子词条超限。改为计入转义后的摘要字节数，优先缩短重复呈现的名称，精确名称与续页均保留。MCP app 与 domain 单测通过，app 定向 lint 无命中。

[隔离单连接探针](../../../../server/internal/bootstrap/mcp_people_test.go)仅累计语句和返回行数。含业务读快照的 BEGIN 与 COMMIT，不含外层协议鉴权、出站复核和审计。

| 样本 | SQL 语句 | 有效项目成员行 | 公开资料行 |
|---|---:|---:|---:|
| assign 同名 | 7 | 3 | 2 |
| assign 访客本人 | 6 | 3 | 0 |
| assign 工作区访客查同名 | 7 | 4 | 2 |
| mention 访客本人 | 8 | 3 | 1 |
| existing_member 同名 | 7 | 3 | 3 |
| states、labels 各一轮 | 6 | 0 | 0 |
| features、非成员概览各一轮 | 5 | 0 | 0 |

## T9 独立复验

[协议客户端](../../../../e2e/fixtures/mcp-reads.ts)以普通构建的 nerve 启动本地私有服务，注册合成公开客户端并经 S256 换码。主档走发现和逐请求元数据，兼容档走初始化和完成通知。两版核对非缓存头、发现、文本和结构化一致性、错误分类、写入标记与 UTF-8 体积。L1–L4 仍由原探针服务承担。未配置任何外部 Agent。

用内存响应独立比对[已核准报文样本](../../../../server/internal/platform/mcp/testdata/rpc.json)的 7 组请求头和参数，涵盖主档发现、列表、调用与兼容档初始化、完成通知、列表、调用。允许主档省略客户端信息、兼容档使用合成客户端名和无参方法传空对象。仅在内存中为样本补上工具注解、说明和一致的合成回答，验证客户端解包，未发网络请求。

| 故事 | 页面、API 与第三份协议副本 |
|---|---|
| L5 | 同一账号 WEB 全读、OPS 日常只读。管理页与本人会话核对有效范围和目录，对照数据库实际落盘的项目上限。协议验证目录与上下文的账号、时区、范围和说明一致，跨连接重用旧工具、项目引用均被拒绝。 |
| L6 | 项目设置页用真实默认指派下拉框、状态和标签，对照 PAT 的有效关系和词典。协议复核两个完成状态、两位同名候选、离开者、管理员兼项目访客、跨用途引用和未开放用途。 |
| L7 | Assigned 原生页面包含完成项，从可见清单中移除已知完成项。PAT 逐页读本人未完成项，对照数据库顺序。协议验证两个时区和至少三页结果、隐藏项目新增、跨连接续页拒绝、显式阻塞、逾期和本人简报。 |

[共用断言](../../../../e2e/fixtures/assert/mcp-reads.ts)由每对页面与 API 文件显式调用。11 个相关文件经 oxfmt、oxlint 和 e2e TypeScript 校验通过。keywords 无命中，parity 分母 165，配对 118。本节的报文和自动化测试仅为实现证据，小模型体验另候 P7 后用户切换。

### 私有测试复验

Chromium 首轮 L5–L7 的三个页面均通过，四项 API 或协议副本失败。新短期连接误沿用了持续授权必有刷新令牌的断言。[客户端](../../../../e2e/fixtures/connections.ts)现在双向检查，短期授权必须无刷新令牌，持续授权必须有。重跑时只有 L6 的协议副本失败，两个账号共用了同一批准会话。给[项目访客](../../../../e2e/stories/mcp/l6-project-directory-api.spec.ts)单独分配客户端后，两版协议均验证该访客不可指派、可以提及。服务端校验保持不变。

| 故事 | 页面断言 | 原生 API 断言 | 双协议断言 |
|---|---:|---:|---:|
| L5 | 44 | 55 | 312 |
| L6 | 51 | 48 | 338 |
| L7 | 46 | 50 | 420 |

表内各列取修复后的 Chromium 隔离报告，仅记录断言数。L5 页面两条授权各补一条刷新令牌断言，首轮为 42，复验为 44。两种协议共享同一测试中的合成业务样本。随后 Chromium、Firefox、WebKit 隔离矩阵 36/36 通过，其中 L5–L7 的页面和协议共 18/18。每种浏览器各跑一次页面和独立客户端，协议报文由 Node 客户端发出。

## 复验命令

```bash
export PATH="$PWD/bin/local/node24/bin:$PATH"
pnpm --filter web exec vitest run --maxWorkers=1 core/components/settings/profile/connections
(cd server && go test -count=1 -run 'Test(People|GetProject|ListWorkspaceMembers)' ./internal/modules/{mcp,project,workspace}/app)
(cd server && go test -count=1 -v -run '^TestMCPPeople' ./internal/bootstrap)
(cd server && go test -count=1 ./internal/modules/mcp/{app,domain})
pnpm --filter @nerve/e2e check:types
node tools/parity.mjs
```
