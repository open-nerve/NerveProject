# M5/P8：最终验收矩阵、清理演练与交接收敛

> 2026-11-06：已集成。noff main`d8ec845750e61b4d1970aec58cb57cb72e3685ab`，分支CI 42188195625 attempt 3与main CI 42212370678 attempt 2三项全绿，归档与正常清理完成；A1–A8全部满足，见[阶段记录](../reviews/P8-final-acceptance-review.md)。预检时一次fresh builder的6项局部问题已按§3补实，见[re-51](../../../reviews/re-51-M5P8预检.md)；基线main`2b2c6f33e3a93536742d5f28b74eb959ba73d6d1`（P7b noff）。

## 1. 目标与边界

P8 是 M5 最后一个编号阶段：在最终代码上为 F1–F18 各给一条与失败路径相区分的最终证据，做一次全链路清理/容量演练和默认部署演示，修掉 P7b 整审交下的 Minor 与已知遗留，收敛死成员、告警和死素材，同步文档，写出给 M6/M7/M8 的 `M5-closeout` 交接及七份输入交接的最终处理结果。

不新增产品能力、API、表、依赖、存储协议或权限观察器；不改资产授权、事务、能力 TTL 与 M4/M3 的唯一权限事实来源。修复只在已交付功能的根因处进行；若必须改变上述合同，按纪律先提交再上报。两轮 noff/main、§14 完成勾选、交接 `status: closed` 与总体 §9.4 属于 closeout，不在 P8 提前写。

输入：[M5 设计 §2、§10–§15](../M5-design.md)、七份[输入交接](../handoffs/)、[re-50 §5](../../../reviews/re-50-M5P7b整体审核.md#5-minor交p8未在本阶段修改)、[P7b 阶段记录 §9–§10](../reviews/P7b-content-assets-review.md)、[re-37 P3-M1](../../../reviews/re-37-M5P3整体审核.md#3-minor与未发现项)、[re-39 P4-M1](../../../reviews/re-39-M5P4整体审核.md#p4-m1维护minor递交p8)。

## 2. 交付物与 Task 落点

`core/` 相对 `web/apps/web/`，其余相对仓库根。

| Task | 交付 | 验证重点 |
|---|---|---|
| T1 | 阶段记录：F1–F18 证据目录、七份输入交接逐条目录、P8 承接项映射 | 每条有现有证据或本阶段落点；无“已完成”空话 |
| T2 | 编辑器粘贴只在接受或拒绝图片批时消费事件（re-50 F4），P7b 编辑器子合同两处措辞改写 | 纯非图片批交回 ProseMirror；被拒图片批拦下事件、不插入；不再“已处理却未拦下” |
| T3 | 图片传输跨节点视图重建存活（F2） | 拖动、包裹块等节点仍在文档中的视图重建期间，上传与复制继续并写回同一节点；节点离开文档（含 Undo 撤掉插入）才取消，Redo 恢复的节点显示可见的已取消状态、不自动重发 |
| T4 | “保存保留的输入”不重建编辑器（F6） | 恢复后新开始的上传不被核验取消 |
| T5 | 删除核验404的出口与收据寿命（F5、F7a） | 不伪造204；不可见文件只剩关闭；收据不在宿主寿命内常驻 |
| T6 | 副本未知发布的关闭提示（F3）；链接表单在写后重读时的成功提示（M4 遗留） | 已成为工作项时不提示“草稿已保留”；链接创建/更新的成功提示随宿主而不随表单寿命；子项/关联本无成功提示，不新增 |
| T7 | 删除无读者代码与素材：`copyMarkdownToClipboard`、`app/assets/attachment/`、`WorkspacePatch.Logo`；M1 附录 A `--rows M5` 逐行闭环 | 删除后类型/knip/测试通过；每行消失或写明读者 |
| T8 | `valid-typeof` 与 `no-constant-binary-expression` 全仓清零并设为 error，cap 随之下调；M5 全期改动文件零 warning | 行为不变；`lint-cap` 等于实际 |
| T9 | S3 测试夹具保留启动与清理两个错误及子进程原错误（P3-M1） | 注入的启动/清理双失败都可见；用例不启动容器、毫秒级 |
| T10 | 全链路清理与慢流演练（真实组合服务，local 与 S3） | 精确行/对象/字节；邻域不受影响；>1 MiB 且 >15 秒传输成功 |
| T11 | 默认部署演示（F18）：按 README 的 prod 步骤构建、迁移、建首个账户并以默认配置启动的实例 | 无外部存储配置可用；重启后字节仍在；无旧路由请求 |
| T12 | 最终 F1–F18 矩阵：在最终产品候选上重跑全部 M5 故事与 Go 全量（local 三浏览器；S3 页面变体按 P6/P7b 在 Chromium；S3 传输 F4 三浏览器） | 每条 F 指向本次运行原件；间歇项有重复运行结论 |
| T13 | README/配置样例/plane-diff/frontend-changes/SOURCES 同步；七份输入交接写最终处理结果；M6/M7/M8 的 `M5-closeout` 交接 | 文档链接零断；每条输入条款有结果或具名转交 |
| T14 | 七门禁与准确检查点 CI | 真实 exit、原件、cache 如实 |
| T15 | 一次整分支 deep-review 与修复 | Critical/Important 一次修复、RED/GREEN；Minor 入台账 |
| T16 | 集成、归档与 closeout 预检 | noff/准确 main CI、全量归档、closeout spec/plan 与一次 builder 预检 |

## 3. 局部裁定与合同补充

1. **粘贴（T2）**：剪贴板文件分三类：全是非图片文件为“普通”，通过校验的图片为“接受”，其余为“拒绝”（超数、超限、空 MIME、SVG 等不支持的类型、目录、图片与普通文件混合）。接受：`preventDefault` 并插入图片（不变）。拒绝：出一次 `role=alert`、`preventDefault` 并返回 true，不插入任何内容。普通：返回 false，由 ProseMirror 的粘贴管线处理其中的文字/HTML，不出提示（M5 设计 §6“编辑器不再接收自己无法插入的非图片 MIME”）。有图片能力时任何分支都不再“返回 true 却不拦下”，浏览器原生粘贴不会绕过 ProseMirror 把文件名或外部 `<img>` 写进文档；无图片能力（只读、无 write、能力已结束或禁用图片）的路径不变。拖放（`handleDrop`）不变：被拒与普通文件的拖放仍不拦下（设计“不吞掉文件拖放”）。P7b 编辑器子合同 §3 的“混合普通文件整批拒绝并保持事件未处理”与 §5 的“普通PDF、混合PNG+PDF…均不吞”按此改写（粘贴的混合批改为拦下，拖放不变），`editor-images.test.tsx` 中对被拒批断言 `defaultPrevented=false` 的原用例随合同改写。
2. **传输寿命（T3）**：图片传输属于“编辑器中带此 `id` 且 `src` 为空的节点”，不属于某个节点视图。传输记录（控制器、阶段、结果）放在扩展存储，节点视图只订阅。视图销毁时，若同一编辑器文档在当前任务结束时仍有该节点（拖动是一次删除加插入的事务，包裹/解除包裹块同理），传输继续，新视图接上原阶段与结果；节点离开文档（删除、换 `id`、Undo 撤掉插入）、编辑器销毁、`images.signal` 结束或用户取消时才取消。完成时按 `id` 与 `src` 为空在当前文档中定位节点写回 `src`（沿 `paste.ts` 按 `completed` 写回的做法）；找不到则丢弃结果并按既有规则释放。Redo 恢复的已取消节点显示可见的“传输已取消，请重新选择”状态，不显示无提示的空选择框，也不自动重发；未知复制结果仍不自动重发。
3. **核验不重建（T4）**：核验保留输入期间编辑器实例不变：输入被宿主以 `inert` 阻止并可读出忙状态，核验结果只用于它核验的那份 HTML（`live()`），不切换 `editable`。核验时仍在传输的图片按既有“未完成”规则报告，不取消、不丢 File；传输完成后可再次保存。
4. **删除核验（T5）**：未知 DELETE 经核验得 404 时，该 ID 离开 `uncertain`，对话框只说明“文件已不可见、无需删除”并只留关闭；不生成删除收据、不伪造 204、不触发权威重读之外的写入。`ConfirmedContentNotice` 只描述最近一次已确认结果：同一宿主开始新命令，或正文重挂载且焦点已归还后清除。（2026-12-25 起改由右下角的提示说，过一会儿自己消失。）
5. **提示（T6）**：普通副本未知发布经核验已不在草稿中时，关闭弹窗提示核对工作项，不提示“草稿已保留”。链接创建/更新表单的成功提示今天由表单自身 scope 守卫，写后规范重读撤下正文时（2026-12-25 起只在重读失败时）表单卸载，提示被跳过；改为以宿主保留的输入状态 scope（`IssueDetailInputState.current`，正文撤回期间仍存活）判定，宿主 scope 已结束则不提示，写入与列表结果不变。子项/关联经选择弹窗提交，M4 起就只有失败提示，不新增成功提示；P7b 记录中“子项/关联提示被跳过”的说法随之更正。这是 M4 代码的本地修复，单独提交、可回退，在阶段记录、`frontend-changes` 与 M4 交接登记。
6. **删除而非转交（T7）**：`EditorRefApi.copyMarkdownToClipboard` 没有产品调用方（只有一个断言它未被调用的测试），按“删除不用的代码”删除方法、类型与该测试绑定；M4 交接的具名风险以“方法已删除”结束，后续复制一律走 `getMarkDown` + `useCopyText`，不写成“已修复”。`app/assets/attachment/` 的 17 个 PNG（含 4 个第三方标志）没有任何引用，整目录删除即满足 M1 交接条件；附件控件已用图标库的中性图标。`WorkspacePatch.Logo` 无赋值者，删除字段。
7. **告警（T8）**：选 `eslint(valid-typeof)`（4）与 `eslint(no-constant-binary-expression)`（5）全仓清零：现有命中都是 `typeof window === undefined ||` 这类恒假分支及恒真 `|| ""`，删除死分支不改变浏览器行为。两条规则在 oxlint 配置设为 error 防止回流；web cap 67→58，其余包不变。
8. **演练（T10）**：在真实组合服务上用现有夹具组合一次全链路演练，不为演练加产品开关或只供测试的 API；已由阶段测试证明的性质只重跑原测试，不重写同一断言。
9. **演示（T11）**：演示照 README“部署”节的 prod 步骤：`NERVE_ENV=prod`，基础配置的默认 `files`（`driver: local`、默认限速与期限），只经环境变量给数据库地址、`NERVE_AUTH__JWT__PRIVATE_KEY_FILE`（用 Node `crypto` 生成的 Ed25519 PKCS#8，不加依赖）与实例独占的 `NERVE_FILES__LOCAL__ROOT`；先 `nerve migrate up`，再 `nerve users create` 建第一个账户（基础配置关闭注册）后登录。e2e 的 `startNerve` 默认注入 test 环境与放宽的限速，演示必须经新增的显式选项不注入这些测试覆盖；阶段记录列出全部环境变量。
10. **S3 页面变体（T12）**：沿 P6/P7b，`[s3]` 页面变体在基础配置的 Chromium 运行；S3 的浏览器差异（CORS、自动 Content-Length、签名头）由 F4 在三浏览器证明（`m5-s3`）。矩阵按此标注，不写不存在的三浏览器 S3 页面原件。
11. **夹具用例（T9）**：用例追加到 `e2e/stories/smoke/s3-lifecycle.spec.ts`：子进程原错误经 `startS3Process(name, "")` 走启动校验失败得到，不启动容器；双失败在 `s3.ts` 层以可注入的清理函数（默认现有 `removeS3Container`）注入，断言 `AggregateError` 同时含启动原 cause 与清理错误。默认套件因此只增加毫秒级用例。

## 4. 验收标准

- [x] A1 re-50 的 F2–F6、F7a 与 M4 成功提示遗留各有有区分度的 RED/GREEN（必要时有效变异）和受影响页面回归；跨 M 修复单独提交。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T2–T6。
- [x] A2 `copyMarkdownToClipboard`、`app/assets/attachment/`、`WorkspacePatch.Logo` 删除；M1 附录 A `--rows M5` 每行消失或在阶段记录写明文件、名称与读者；knip/类型/测试通过。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T7。
- [x] A3 两条规则全仓为零且为 error，各包 cap 等于实际；M5 全期改动文件 oxlint 零 warning；关键词守卫无 M5 到期例外。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T8。
- [x] A4 S3 夹具双失败与子进程原错误可见（P3-M1）。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T9。
- [x] A5 全链路清理与慢流演练在 local 与 S3 通过，精确行/对象/字节与邻域证据保存（F2、F14、F15 最终证据）。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T10。
- [x] A6 默认部署演示在三浏览器中通过（F18），重启后字节一致，无旧路由、CSP 违规或未处理异常。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T11。
- [x] A7 F1–F18 最终矩阵在最终产品候选上全部有本次运行证据；间歇项有重复运行结论。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T12与T14。
- [x] A8 文档同步、七份输入交接最终处理结果与 M6/M7/M8 `M5-closeout` 交接完成；七门禁、一次整分支 deep-review 修复闭环、准确分支 CI、noff 后准确 main CI、全量归档与 closeout 预检完成。证据：[阶段记录§7](../reviews/P8-final-acceptance-review.md#7-实施记录) T13–T16，closeout预检见[re-53](../../../reviews/re-53-M5收尾预检.md)。

每项证据入口为[阶段记录](../reviews/P8-final-acceptance-review.md)。

## 5. 不在范围内与移交

不实现 M6/M7/M8 领域的图片或附件（迭代/模块描述、收集箱、通知等），只在 `M5-closeout` 交接写明它们接入时须遵守的资产端口、用途、宿主权限、生命周期和清理责任。M5-04 首个投递任务的 CLI 若 P8 仍未出现，原文转交（M2 原第 1 节整段）。CI 依赖安装缓存、E2E 套件时长与作业预算余量（候选 CI 21.2 分钟/25 分钟）只记录与观察；调整预算或拆分作业须负责人批准。testcontainers 收割器竞态与 Docker 停顿属环境，按既有“同输入重跑并记录”处理，不改测试预算。

## 6. 风险与退路

- T3 改变传输归属，可能让旧传输写到错误节点：完成写回只按 `id` 与 `src === null` 定位，节点被删除或换成另一 `id` 时结果丢弃；变异“视图销毁即取消”“完成按旧 getPos 写回”必须被杀死。
- T12 在默认套件外运行三浏览器矩阵，默认 `make e2e`/CI 的时长不因矩阵增加；新增默认故事前先核 CI 余量。
- T10/T11 需要本机 Docker 与长时间运行：一次一个容器套件，只清理本阶段确切拥有的资源；环境停顿按同输入重跑并保留原件。
- T13 的交接若发现输入条款既未完成又无法转交，按纪律先提交证据再上报，不以摘要关闭。

## 7. 已知限制与关闭条件

P8 预检只核合同与实际入口的衔接，不运行新的产品测试；页面与演练证据在实施中产生。输入交接在 P8 只写最终处理结果，closeout 才改 `status: closed`。M5 总体完成以 closeout 两轮准确 main CI 为准。
