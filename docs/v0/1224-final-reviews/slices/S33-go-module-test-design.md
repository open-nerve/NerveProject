# S33 Go 模块测试的设计（横切）

## 1. 范围与读法

被审的树是 `6aa1afaa`。这一片没有自己的源码清单：看的是 `server/internal/modules/**/*_test.go`（794 个文件、124,020 行）与 `server/internal/platform/**/*_test.go`（104 个文件、15,259 行）的共同写法。`bootstrap` 的组合测试归 S32，这里只在对照时数过数。

- **先读的**：S01–S13 的第 3、5 节与测试类发现（S01-05、S02-07、S04-04、S05-03、S05-04、S06-03、S06-07、S07-07、S08-03、S09-04、S09-05、S10-02、S11-03、S11-05、S12-08、S13-05）连同各自的复核；`hints1.md` 里给 S33 的七条。
- **自己通读的**（约 3,400 行，都是各模块被依赖最多的夹具与有代表性的用例测试）：
  - `workspace/app`：`fakes_test.go`、`remove_member_test.go` 全文，`list_members_test.go:100-155`、`update_member_test.go:205-219`。
  - `issue/app`：`create_issue_test.go:1-290`、`update_issue_test.go:20-130,196-326`、`archive_issue_test.go:1-200`、`fakes_test.go:20-66`、`fakes_attachments_test.go`、`delete_issue_test.go:80-108`、`update_intake_refusals_test.go` 的拒绝表、`submit_intake_test.go:28-44`、`comment_writes_test.go:55-72`；源码 `lock.go:1-200`、`archive_issue.go:40-125`。
  - `project/app`：`update_project_test.go:85-228`、`lock_test.go`、`clock_test.go:1-40`、`write_events_test.go:76-125`；源码 `update_project.go`、`lock.go`。
  - `planning/app`：`lock_test.go:1-120,160-250`；源码 `lock.go:84-160`。
  - `navigation/app`：`create_favorite_test.go:20-75`、`favorites_fakes_test.go:140-205`、`views_fakes_test.go:262-280`；`identity/app/deactivate_test.go:30-110`；`notification/app/list_notifications_test.go:15-50`。
  - `adapter/http`：十个模块的 `handler_test.go` 的函数清单，`planning`、`navigation`、`project` 三份的台架部分全文。
  - `adapter/postgres`：`identity/accounts_test.go:160-200`、`workspace/locks_test.go:52-100`、`workspace/delete_workspace_test.go:50-84`，七份 `purge_test.go` 的函数清单。
  - `platform`：`purge/purge_test.go` 全文、`gate/gate_test.go:1-90`、`httpserver/api_test.go:20-80`；`archtest/rules_test.go:196-270` 与 `rules_cases_test.go:1-80`（共用夹具能放在哪里由它定）。
- **以脚本过了全部 898 个文件的**：整条调用日志相等的断言、数字前缀与下标、替身的类型与方法数、同名的辅助函数、并列条件的断言、不带实际值的失败信息、`t.Run` 的用量、测试函数的长度、没有断言的测试函数、按文件加入的里程碑分的风格指标。
- **没有读的**：其余测试文件的正文（约 13 万行）没有逐个读。它们的质量评价靠各纵切片的第 5 节（各片都读了本模块三分之一以上的测试）与上面的统计；本记录对没读到的文件只下统计上的结论。
- **跑过的**（都是 `-short -p 2`、一次一个包，不碰 Docker；探针经 `-overlay` 进入编译，源码树没有改动；文件与说明在 `.superpowers/sdd/final-reviews-1224/tmp/S33/`，`README.txt` 里有命令）：
  1. 十二个模块的 `app`、`domain` 各跑一次 `-cover`；再按模块跑 `./internal/modules/<m>/...` 并以 `-coverpkg` 只量本模块的 `app` 与 `domain`，看哪些函数没有被任何不依赖 Docker 的测试走到。
  2. 探针 P1–P3：在 `issue`、`project`、`planning` 的加锁之路里各多加一次不改变行为的读，数变红的测试；P1 接着把期望改到全绿，数改了几处。
  3. 变异 M1、M2：`project` 的 `UpdateProject` 两处，核对失败表里的行名与它实际测的是否一致。
  4. 样例：按名字断言次序的写法（`order_sample_test.go`），在原样、P1、两种违反合同的变异下各跑一次。
- **历史**（只读）：`git log`、`git show --numstat` 看了 `95f378d68`、`4f8b8d09d`、`2c54e0aad`、`7db590d83`、`0e2d4f079`、`8d619dc99`、`649b96335` 七个提交里已有测试的改动。
- **静态扫描**：范围内的命中以 `bodyclose`（431，`httptest` 的记录器，没有连接可漏）、`gocognit`（321，矩阵式的测试函数）、`usestdlibvars`、`prealloc` 为主，逐类看过，没有真实代价的不报；`clones.txt` 里范围内的 15 条用在 S33-03。

## 2. 结论

模块与平台的测试总体是按行为写的，质量高：没有一个不带断言的测试函数，范围内只有 12 处 `time.Sleep`，测试函数的中位长度 25 行，`app` 与 `domain` 的语句覆盖率除 `asset/app` 外都在 90.9%–100%（只算不依赖 Docker 的测试）。`adapter/postgres` 在真库上用等锁探针做确定性的交错、`adapter/http` 每个回答对着契约核、`domain` 的表驱动，这三层可以放心在上面继续迭代。

最要紧的一件事在 `app` 层（S33-01）：约 415 处断言拿整条端口调用日志做全等比较，其中 50 张表用“第几个调用”的数字写期望。实测在 `issue` 的加锁之路里多读一次（3 行，行为不变），286 个测试红 65 个，要改 13 个文件的 51 处才绿，其中 44 处是数字；M5 那几次改协议时走的是打补丁而不是重写，`project` 的失败表里已经有两行名不副实，其中一行对应的变异在模块内不被发现。次序本身是规格、也确实抓到过缺陷，所以建议不是删掉，而是把“合同性的次序”收成按名字的断言、整条全等只留在锁路径自己的测试里；样例与迁移次序见该条。

第二件是替身与台架的组织（S33-02、S33-03）：八套各写各的调用记录器、八个二十个方法以上的“世界”替身、HTTP 台架与真库夹具逐字拷贝。单看每处都不贵，但它们让 S33-01 的修法没有共同的落点。第三件是覆盖（S33-05）：系统性的缺口只有 `asset/app` 一处，其余是 M5 的图片路径用空替身走过、没有断言。

本次审查别的切片建议的几项修复（S06-01、S05-01、S09-03、S07-08、S08-02）都要动锁路径或读的次序，会直接撞上 S33-01；动哪个用例，先把那个用例的期望换成按名字的写法。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S33-01 | 一般 | 测试 | 高 | `app` 层约 415 处拿整条端口调用日志做全等，50 张表用数字前缀写期望：加锁之路多一次读，`issue` 要改 13 个文件 51 处；M5 已出现补丁化与名不副实的表 |
| S33-02 | 一般 | 测试 | 中 | 共享端口的替身与调用记录器每个模块各写一套（八套记录器、三种“在不在事务里”的记法），八个替身在二十个方法以上、方法分散在多个文件里；统一的次序断言没有共同的落点 |
| S33-03 | 轻微 | 测试 | 高 | 适配器测试的台架逐字拷贝：HTTP 的 `fakeAuth`/`newServer`/`do`/`request`/`sameJSON`、真库的 `newStore`/`exec`/`hold`、清理测试的模板、别的模块的表的造数语句 |
| S33-04 | 轻微 | 测试 | 高 | 断言与失败信息的卫生：683 处四个以上条件并在一个 `if`、486 处失败信息不带实际值、M4/P4 起到 M5 的 269 个文件与其余文件是两种风格、按用例名分支的表、不用 `t.Run` 的表 |
| S33-05 | 一般 | 测试 | 中 | 覆盖的横向核对：只有 `asset/app` 是系统性的缺口（45%，36 个函数不被任何不依赖 Docker 的测试走到）；M5 的图片路径靠空替身走过；`UpdateProject` 的两格失败在模块内没有用例 |

### S33-01 `app` 层以整条端口调用日志的全等作断言，期望里有大量数字前缀

- **位置**（跨模块，举代表处；逐模块的细节见 S05-03、S06-03、S07-07、S08-03、S09-04、S10-02、S11-03）：
  - 记录器与比较的帮手：`server/internal/modules/workspace/app/fakes_test.go:77-85`、`project/app/fakes_test.go:69-71`、`issue/app/fakes_test.go:27-45`、`identity/app/fakes_test.go:115-117`、`planning/app/lock_test.go:70-75`、`navigation/app/views_fakes_test.go:271-276`、`notification/app/list_notifications_test.go:36-41`、`webhook/app/fakes_test.go:320`、`webhook/app/drain_test.go:34`。
  - 用数字写期望的表：`issue/app/archive_issue_test.go:153-187`、`issue/app/delete_issue_test.go:90-106`、`issue/app/update_intake_refusals_test.go:45`、`issue/app/update_issue_test.go:208-222`、`:254-258`、`:312-321`、`issue/app/submit_intake_test.go:38-39`（`calls[1] = …`、`calls[4] = …`）、`project/app/update_project_test.go:179-200`、`project/app/clock_test.go:19`、`workspace/app/list_members_test.go:129-151`、`identity/app/deactivate_test.go:137-165`。
  - M5 留下的补丁：`workspace/app/accept_invitation_test.go:247-249`、`:261-263`，`workspace/app/update_member_test.go:166-168`、`:214-215`，`workspace/app/update_workspace_test.go:133`，`workspace/app/list_members_test.go:148-150`，`project/app/update_project_test.go:150-160`、`:196-198`、`:226-228`，`project/app/archive_project_test.go:160`，`project/app/join_project_test.go:189`，`issue/app/fakes_attachments_test.go:23-34`（`readCalls`，8 处调用）。
- **现状与证据**：
  1. **数量**（脚本 `tmp/S33/scripts/seq2.py`，数的是“对记录下来的调用日志做 `slices.Equal`/`reflect.DeepEqual`”，加上经 `wantCalls`、`wantRefusal`、`outcome.check` 这类帮手的调用）：

     | 包 | 有这种断言的测试文件 / 全部 | 处数 | `calls int` 的表 |
     |---|---|---|---|
     | `issue/app` | 56 / 100 | 约 131 | 21 |
     | `project/app` | 30 / 44 | 约 75 | 20 |
     | `planning/app` | 23 / 28 | 51 | 0 |
     | `workspace/app` | 20 / 33 | 47 | 6 |
     | `navigation/app` | 16 / 21 | 36 | 0 |
     | `webhook/app` | 14 / 18 | 33 | 0 |
     | `notification/app` | 5 / 9 | 17 | 0 |
     | `identity/app` | 8 / 26 | 17 | 3 |
     | `asset/app`、`access/app` | 3 / 22 | 8 | 0 |
     | 合计 | 175 / 289（六成） | 约 415 | 50 |

     其中落在锁路径自己的测试里（`lock*_test.go`、`clock_test.go`）的只有约 15 处，其余约 400 处在各用例的测试里。`adapter/http` 另有 103 处 `slices.Equal(x.calls, …)`，那是“处理器把哪个调用者、哪个 id 交给了用例”的单元素断言，不是这里说的写法，没有问题。
  2. **一次内部改动要改多少**（探针，行为都不变）：

     | 探针 | 改动 | 变红 | 改到全绿 |
     |---|---|---|---|
     | P1 `issue/app/lock.go` | `lockAndDecide` 在项目行找到之后多读一次 `projects.Find`（3 行） | 286 个顶层测试红 65 个（225 个子测试），23 个文件 | 13 个文件 51 处：7 处是拼序列的帮手（`lockedAs`、`created`、`creating`、`reaching` 等），44 处是数字（`calls int` 的值、`[:5]`、`calls[4]`） |
     | P2 `project/app/lock.go` | `Locks.lock` 末尾多读一次 `ProjectWorkspace` | 95 个里红 51 个（235 个子测试），18 个文件 | 没有量 |
     | P3 `planning/app/lock.go` | `Locks.run` 在锁下判定之后多读一次 `Facts` | 95 个里红 14 个，11 个文件 | 没有量（S10-02 复核数过：18 处字面量） |

     P1 里只改 7 处帮手之后还剩 12 个测试、49 个子测试是红的，全部是数字：表里每一行的 `5`、`6` 要逐个加一。`submit_intake_test.go:38-39` 的 `calls[4] = …` 在探针之后指到了新加的那一行，把它改写成了判定，报出来的差异与真正的原因对不上。失败信息本身是两行各约 1,400 个字符的 UUID 串（`update_issue_test.go:107`），要人肉对位；`planning` 与 `navigation` 的日志写的是名字（`"Authorize cycle.write"`、`"share workspace acme"`），同样的失败一眼能看出多了哪一步。
     放在一起看：成本与改动的范围成正比。改一个用例自己的步骤是 1–7 处（S05-03 复核的实测，本片的历史也对得上）；改共用的锁路径是几十处，因为二三十个用例都把它的前缀算进了自己的数字里。
  3. **真实的历史**（`git show --numstat --diff-filter=M`，只算已有的测试文件）：

     | 提交 | 内部改动 | 已有测试的改动 | 改的方式 |
     |---|---|---|---|
     | `95f378d68`（M5/P4，project） | 建立与修改项目加无锁预检、闸门、`LockCaller`（已有源码 2 个文件 +81/−24） | 3 个文件 +51/−31 | `TestUpdateProjectReturnsEachFailure` 的 8 个数字全部重排；拒绝表不重写，改成按用例名的 `switch` 与 `imageWriteCalls` 包装；`clock_test.go` 改成 `calls[2]`、`[3]`、`[4]`、`[8]`、`[9:]` |
     | `4f8b8d09d`（M5/P4，project） | 归档、加入、读取接上封面（4 个文件 +159/−67） | 5 个文件 +59/−23 | `withImageCaller` 包装与 `[:tt.calls+2]` |
     | `2c54e0aad`（M5/P4，workspace） | 接受邀请、改成员角色各加一步 `LockCaller`，成员列表进事务（7 个文件 +179/−46） | 7 个文件 +57/−24 | `slices.Insert(…, 1, …)` 两处、`tt.calls += 2`、往期望前面 `append` 两处 |
     | `0e2d4f079`（M5/P5，issue） | 三个读进只读快照，建立的时钟挪到排序之后（8 个文件 +193/−68） | 14 个文件 +62/−32 | 一半是构造函数多一个参数；期望一侧加了改写器 `readCalls`，8 处调用 |
     | `8d619dc99`（M8/P2，planning） | 四个写各加一行 `Publish`（7 个文件 +90/−45） | 7 个文件 +26/−21 | 序列字面量 4 处、表 4 行各多一项。这是行为增加，成本合理 |

     行数都不大，问题在改的方式：M5 的四次没有重写期望，而是在比较之前用代码改写期望。后果有三样是今天还在的：
     - **表名不副实，覆盖悄悄丢了。** `project/app/update_project_test.go:184` 的“the decision”一行现在失败的是事务之外的预检（数字 2），`:187` 的“the answer”一行失败的是修改之前的那次读（数字 12，小于“the change”的 14）。变异 M1（`update_project.go` 吞掉修改之后回读的错误）跑 `project/app` 全绿；变异 M2（锁下判定的基础设施错误答成 404）红 8 个测试，都是别的用例的，`UpdateProject` 自己没有一格走到。
     - **失败信息印的不是比较的东西。** `workspace/app/update_member_test.go:214-215` 比较的是 `append([]string{callerImageCall(alice)}, tt.calls...)`，红的时候印的“want”是 `tt.calls`，少第一项。
     - **表里的数不是实际的数。** `workspace/app/list_members_test.go:148-150` 的 `if tt.calls > 1 { tt.calls += 2 }`、`project/app/update_project_test.go:196-198` 的 `if tt.calls > 2 { append … "Leave" }`：成员列表的表里写着 `2`，实际期望是 4 次调用；项目的表里写着“前 14 个”，实际比较的是 15 个。
  4. **仓库里已经有另一种写法**，同样的保证、没有数字：`issue/app/create_issue_test.go:193-216` 的 `wantStoppedAt(port)`（“这个端口的第一次调用就是最后一个调用”，`TestUpdateIssueStopsAtAFailingPort` 用它按端口名循环）、`issue/app/comment_writes_test.go:61-70` 的 `noCommentResources`、`project/app/write_events_test.go:88-114` 的按前缀找发布点、`planning/app/lock_test.go:238-240` 的“预检的拒绝没有进闸门、没有开事务”。
- **代价**：下一次改共用的锁路径（S06-01 与 S05-01 要把读从锁里拿出来、S09-03 建议把归档检查挪进 `Locks`、S08-02 要拆 `Locks`），`issue` 要改约 50 处、`project` 是同一量级，其中八成是没法按名字搜的数字，容易错成“把数字加到绿为止”，而加到绿并不能证明行名还对得上（`project` 的两行就是这样丢的）。改单个用例的成本是可以接受的 1–7 处。
- **建议**（合起来 中；不必一次做完，按下面的次序）：
  - **保留什么。** 次序是规格的一部分，下面这些值得钉，但按名字钉：

    | 合同性的次序 | 出处 | 写法 |
    |---|---|---|
    | 预检（读与判定）在事务之外；预检拒绝时不进闸门、不开事务、不取锁、不读时钟 | M4 设计 3.5、11.11；M6 P1 spec R2 | `wantNone(calls, "Enter", "Begin", "Lock", "Now")` |
    | 闸门在事务之前进、事务结束之后出，每条退出路都出 | M4 设计 11.11 | 留在 `lock_test.go`，整条全等 |
    | 锁的先后，以及“这把锁之后没有再取别的锁” | M3 设计 3.6、M4 设计 3.5、M7 P1b plan `:62` | 留在锁路径自己的测试里，整条全等（“之后没有别的”只有全等证得了） |
    | 锁下再判定一次，动作名是这个用例的 | M3 设计 6.7；M6 P4 spec `:202`（“只有用例单测的调用序列钉住动作名”） | `wantOrder(calls, "Lock …", "Authorize … <动作>")`，步骤里带动作名 |
    | 时钟在最后一把锁与判定之后读 | M3/P2 评审 P15（`649b96335`）、M4 设计 3.5 | `wantOrder(…, "Authorize …", "Now", <第一个写>)` |
    | 写在时钟之后；事件在写之后、同一事务里发布；任务在行插入之后入队 | M8 P2a spec 2.5、2.6、R14 | `wantOrder(…, "UpdateX", "Publish …", "End")` |
    | 失败或拒绝之后什么都不跑 | 各用例的 spec | 按端口名的 `wantStoppedAt(port)`，加替身状态“什么都没写” |

    不值得钉的：互不相干的无锁读彼此的先后（`States` 与 `Labels`、`State` 与 `Identifier`）、同一事务里互不相干的写的先后（`InsertAssignees` 与 `InsertLabels`）、回读与计数各几次、日志的文字与全部实参、“一共调了几次端口”。数据依赖与短路造成的次序（S11-03 复核订正的那三处）不用单独钉：前者换不了，后者由“没有可见的人就不读评论”那一格的状态断言钉着。
  - **替代写法的样例**（`tmp/S33/sample/order_sample_test.go`，放进 `issue/app` 编过、跑过）：

    ```go
    // isStep tells whether call is the port call step: step itself, or step followed by more arguments.
    func isStep(call, step string) bool { return call == step || strings.HasPrefix(call, step+" ") }

    // wantOrder checks that steps happened in this relative order. Calls between them are not its business.
    func wantOrder(t *testing.T, calls []string, steps ...string) {
        t.Helper()
        at := 0
        for n, step := range steps {
            i := at
            for i < len(calls) && !isStep(calls[i], step) {
                i++
            }
            if i == len(calls) {
                t.Errorf("no %q after %q; the calls were\n  %s", step, steps[:n], strings.Join(calls, "\n  "))
                return
            }
            at = i + 1
        }
    }

    // wantNone checks that none of steps happened (same loop, omitted).

    // reach is how far a refused write got, by name.
    const (
        noPort     reach = iota // refused on its input: no port called
        noLock                  // refused by the precheck: no gate, no transaction, no lock, no clock
        underLocks              // refused under the project's lock: no clock, nothing written
    )

    // 正路：只钉合同。
    decision := line("Authorize", alice, domain.ActionArchive, acme, web)
    wantOrder(t, w.log.calls, decision+" outside tx", "Begin", line("Lock", web), decision, "Now",
        line("SetArchivedAt", id), line("InsertActivities", 1))

    // 拒绝表：一列名字，取代 `calls int` 的 6、7、2。
    {"an archived project", …, domain.ErrProjectArchived, underLocks},
    {"a work item in Backlog", …, domain.ErrNotArchivable, underLocks},
    {"a role that may not", …, shared.Forbidden(), noLock},
    ```

    实测：原样全绿；加上 P1 的那次读仍然全绿（同时现有的 `TestArchiveIssue*` 红 10 格）；把时钟挪到取锁之前、把时钟挪到锁下的拒绝之前，两种违反合同的变异都红，失败信息写的是“`Now` 之后没有 …”，调用一行一个。
  - **迁移的次序**：
    1. （小）定帮手与规矩：新写与被改到的用例测试用 `wantOrder`/`wantNone` 加替身状态；整条全等只许出现在锁路径自己的测试里；期望里不写数字。帮手先落在 `issue/app`，S33-02 做了之后挪到共用的位置。
    2. （小到中）每条锁路径留一份整条全等的合同测试，缺的先补：`planning` 有（`lock_test.go:175-204`）、`issue` 有（`lock_test.go`）；`project/app/lock_test.go` 现在一条整序的都没有（它的合同散在各用例经 `lockedDecision` 的期望里），`workspace` 的在 `clock_test.go` 的十三个闭包里。补上之后，用例测试才可以放松而不丢保证。
    3. （中）把 50 张 `calls int` 的表与 `[:N]`、`calls[N]` 换成名字：`issue` 21 张、`project` 20 张先做，`workspace` 6 张、`identity` 3 张随后。这一步去掉 P1 里 51 处中的 44 处。
    4. （中）撤掉 M5 的补丁（`readCalls`、`imageWriteCalls`、`withImageCaller`、`callerImageCall` 的下标插入、`tt.calls += 2`、按用例名的 `switch`），期望照实写；顺手补上 `UpdateProject` 被盖掉的两格（S33-05）并改正 `update_member_test.go:215` 印的 want。
    5. （随改随做）其余约 400 处整条全等，碰到哪个用例换哪个；`navigation` 先把“slug → authorize”的开头抽成共用帮手（S11-03 复核：字面量 49 行、12 个文件）。`notification`、`webhook`、`identity`、`asset`、`access` 不必动：序列短，或已由几个片段拼成，S13 与 S11 的复核实测改动面是 3–6 处。
    6. 与别的修复的先后：改哪个用例的锁路径，先对那个用例做完第 3、4 步，再改产品代码。
- **裁定核对**：断言调用次序是 spec 定下的做法，不是随手的习惯：`M3-workspace-project/specs/P1-platform.md:187`（“存储和锁的每次调用记下参数和是否在事务里……调用顺序和参数；一个事务”）、`M6-cycles-modules/specs/P3a-issue-membership.md:84`（R6：“加上‘发布’一步，断言随之改这一处”）、`M7-collaboration/plans/P1b-notification-core.md:62`、`M8-open-release/specs/P2a-events.md:115-119`；它有实绩，`M3-workspace-project/specs/P7b-labels.md:334` 的变异 `s25-create-greatest-unlocked` 就是在单元一层的调用次序上被发现的；`M6-cycles-modules/specs/P4-progress-transfer.md:202` 记着动作名只有这些序列钉着。所以本条不建议去掉次序断言，上面的写法保留次序与动作名。没有哪一处要求“整条全等”或用数字前缀表达期望；`v0-design.md` 8.1 对后端单元测试只写了“Go testing，表格驱动”。级别取“一般”而不是“重要”：没有错误行为，单个用例的改动成本可以接受，贵的是共用锁路径那一种改动。

### S33-02 共享端口的替身与调用记录器每个模块各写一套，几个“世界”替身过宽

- **位置**：
  - 记录器（八套）：`workspace/app/fakes_test.go:77`、`project/app/fakes_test.go:69`、`issue/app/fakes_test.go:27`、`identity/app/fakes_test.go:115`（四个都叫 `callLog`，签名三种）、`planning/app/lock_test.go:70`、`navigation/app/views_fakes_test.go:29`、`notification/app/inbox_fakes_test.go` 与 `fanout_fakes_test.go`、`webhook/app/fakes_test.go` 与 `drain_fakes_test.go`。
  - 过宽的替身（方法数、字段数、方法分在几个文件）：`planning/app/lock_test.go:17-66`（`lockWorld`，64、38、13）、`issue/app/fakes_test.go:239-265`（`fakeIssues`，55、25、7）、`workspace/app/fakes_workspaces_test.go:20`（`fakeWorkspaces`，32、22、5）、`webhook/app/drain_fakes_test.go:63`（`drainWorld`，30、30、1）、`navigation/app/favorites_fakes_test.go:32`（`shelf`，29、11、2）、`project/app/fakes_write_test.go:130`（`fakeStore`，27、11、5）、`webhook/app/fakes_test.go:41`（`world`，21、16、2）、`navigation/app/views_fakes_test.go:29`（`world`，21、14、1）。
  - 照着 SQL 再实现一遍规则的替身：`navigation/app/favorites_fakes_test.go:145-203`、`:262-300`，`notification/app/inbox_fakes_test.go:215-222`。
- **现状与证据**（脚本 `tmp/S33/scripts/fakes.py`）：
  - `app` 层的测试里手写了 240 个带方法的替身类型、914 个方法；18 个在十个方法以上，8 个在二十个以上。`adapter/http` 的 159 个替身几乎都是一个方法的用例替身，窄而清楚，没有问题。
  - 三个只有一个方法的共享端口，各模块反复手写：`shared.TxManager` 的 `WithinTx` 在 `app` 的测试里有 25 个实现（9 个包），`shared.Authorizer` 的 `Authorize` 11 个，时钟的 `Now` 23 个，`shared.EventPublisher` 的 `Publish` 5 个。`platform/clock/clocktest` 是现成的，但用例测试要把读时钟记进调用日志，所以各自又写了 `clockAt`（`workspace`、`project`、`issue` 三份同名）。
  - “在不在事务里”有三种记法：`" outside tx"` 后缀（`workspace`、`project`、`issue`、`identity`、`planning` 五个包，各有自己的 ctx 键，其中四个都叫 `inTxKey`）、`"begin <名字>"`/`"end <名字>"` 标记（`navigation`、`webhook`）、`" in <事务名>"` 后缀（`notification` 的 `callIn`，`inbox_fakes_test.go:46`）。注入失败有三种：按端口名（`issue` 的 `log.fail`，最省事）、每个替身一张 `errs map`（`workspace`、`project`）、专门的字段（`planning` 的 `refusal`、`busy`、`gateFail`）。日志的实参两种：UUID（`workspace`、`project`、`issue`、`identity`、`notification`）与名字或不带实参（`navigation`、`planning`）。
  - 这些接口本身很稳（`shared/tx.go`、`shared/authorize.go` 自 M4/P2 之后没有改过签名），所以重复的实现至今没有付过“改一处要改几十处”的代价。
- **代价**：下一次要做的事正是 S33-01 的迁移：一个按名字断言次序的帮手要配合记录器的格式，八套记录器就要写八份或先统一。再加一个模块，要把 `fakeTx`、`callLog`、`fakeAuthorizer`、`clockAt` 再抄一遍并再选一种格式。过宽的替身让任何测试都能碰到任何状态，读一个测试要跨五六个文件找它的方法与夹具（S08-03、S10-02、S11-03 的各自证据）；它们的宽度跟着端口的宽度走（`IssueProjects` 19 个方法、`app.Chains` 15 个），根子在 S16。
- **建议**（中，可分两步）：
  1. 立一个只被测试导入的 `internal/shared/sharedtest`：一个 `Trace`（记调用、按名字注入失败、把 id 映射成名字再印）、记进 `Trace` 的 `Tx`、`Authorizer`、`Clock`，以及 S33-01 的 `wantOrder`/`wantNone`/`wantStoppedAt`。位置受 archtest 约束：平台不许导入 `shared`（`archtest/rules_test.go:216-219`），所以它不能放在 `platform/` 下；放进 `shared` 的子包，并把它加进 `testHelpersOnlyInTests` 的清单（`archtest/rules_test.go:262-269`）。这是手写的替身，不引入 mock 框架。
  2. 各模块随 S33-01 的迁移换过去；过宽的“世界”按端口拆成内嵌的小结构（S10-02 的建议 3），每个包一个 `world_test.go` 放共用的 id 与夹具。照着 SQL 实现规则的那几个替身，给它与真实的 store 各跑同一张小表（总体设计 6.1 的里氏契约测试是为多实现的端口写的，这几个替身事实上是第二个实现），或者改成只回答预设值。
- **裁定核对**：`M3-design.md:1114` 与 `M4-design.md:1388` 定了“每个端口只有一种真实的实现；用例测试用手写的假实现”，本条不改变这一点。`v0-design.md` 6.1、6.3 不要过度设计：这里建议的是把已经写了八遍的东西收成一份，不是新加抽象。没有关于替身放在哪里的裁定。

### S33-03 适配器测试的台架与夹具逐字拷贝

- **位置**：
  - HTTP：`modules/{identity,issue,navigation,notification,planning,project,webhook,workspace}/adapter/http/handler_test.go` 的 `do`（八份逐字相同，如 `planning/adapter/http/handler_test.go:63-71`）、`request`（七份，两种签名，`:74-87`）、`newServer` 里构造 `httpserver.APIConfig` 的一段（12 个测试文件）、`fakeAuth`（九个模块，`:35-42`）、`sameJSON`（`audit`、`navigation`、`webhook` 三份，`planning/adapter/http/progress_test.go:75` 另一种签名）。`clones.txt` 第 63、65–67、72、75 行。
  - 真库：`func newStore(t)` 8 份、`func exec(t, pool, sql, args...)` 9 份、`purgeID`/`numberedID` 7 份、`purgeAll` 5 份（如 `navigation/adapter/postgres/purge_test.go:25-45`）；持锁的帮手 `hold` 两份逐字相同（`identity/adapter/postgres/accounts_test.go:169-213`、`workspace/adapter/postgres/locks_test.go:60-104`，各约 45 行），`identity/adapter/postgres/admin_test.go:21`、`credentials_test.go:146` 又各写一遍；“等它在 10 秒内结束”的 `select` 在 `identity`、`workspace`、`project`、`issue` 的真库测试里内联了约 40 处。
  - 清理：七个模块的 `purge_test.go` 同一个模板（S11-05）；四个模块的 `adapter/river/delete_rows_test.go` 同形（跟着 S11-02 的生产代码重复走）。
  - 别的模块的表的造数：`INSERT INTO users (id, email, password, display_name)` 26 处、8 个模块；`INSERT INTO projects (id, workspace_id, name, identifier)` 20 处、6 个模块；`INSERT INTO workspaces (id, name, slug)` 11 处、7 个模块。
- **现状与证据**：HTTP 的四样合起来约 430 行。查过历史：没有一次提交同时改过三份以上的 `handler_test.go`，说明 `APIConfig` 稳定，这份重复至今没有造成散弹式的修改。真库的 `hold` 是并发脚手架，最不该各写各的：几份之间对“10 秒没结束”的处理已经不一样（`accounts_test.go:196` 把它作为 `end()` 的错误交回，`admin_test.go:55` 直接 `t.Error`）。
- **代价**：`APIConfig` 加一个必填项时改 12 个文件；给 `users` 或 `projects` 加一个没有默认值的非空列时改 26 或 20 条造数语句、分在 6–8 个模块；`platform/purge` 的分页改一次，七份清理测试逐份改。都是小的、机械的改动。
- **建议**（小到中）：
  - HTTP 的 `do`、`request`、`sameJSON` 与“照 bootstrap 的样子搭一个 API”放进 `platform/httpserver/apitest`（各模块的测试已经在导入它）：`apitest.NewAPI(t, authenticator, maxBody)`、`apitest.Do`、`apitest.JSONRequest`、`apitest.SameJSON`。两条约束：`apitest` 不能导入 `ratelimit`（平台的包互不导入），所以限流用一个实现 `httpserver.Limiter` 的放行替身；`fakeAuth` 要用 `shared.WithActor`，平台不能导入 `shared`，它留在各模块或放进 S33-02 的 `sharedtest`。
  - 真库的 `NewPool(t)`、`Exec(t, pool, …)`、`Hold(t, tx, fn)`、`Await(t, done, what)` 放进 `platform/postgres/pgtest`（它已经导入 `platform/postgres` 与 `config`）。
  - 清理测试照 S11-05 在 `platform/purge` 旁放一个帮手。造数语句可以留着：把业务表的 SQL 放进平台的测试包不合“平台不含业务”的意思，三条一行的语句重复的代价小于为它新开一个包。
- **裁定核对**：`archtest` 的 `platformPackagesAreIndependent`、`platformIsBusinessFree`、`testHelpersOnlyInTests`（`archtest/rules_test.go:216-269`）决定了上面的落点；没有关于测试台架的裁定。S06-07、S10、S11、S13 各自提过本模块的一份，这里是合起来的一条。

### S33-04 断言与失败信息的卫生

- **位置与现状**（脚本 `tmp/S33/scripts/asserts.py`、`era.py`；范围内 2,573 个测试函数、8,413 处“`if … { t.Error/Fatal }`”）：
  1. **一个 `if` 并列多个条件**：四个以上的 683 处（8.1%），六个以上 160 处，八个以上 53 处。最宽的：`planning/app/module_links_test.go:101-103`（15 个）、`issue/adapter/postgres/list_parameters_test.go:98`（13）、`issue/adapter/postgres/intake_list_test.go:246`（13）、`planning/app/create_module_test.go:60-62`（12）、`issue/app/link_writes_test.go:79`（11）。多数是逐字段比一个结构，失败时印整个结构，要对着找是哪个字段。
  2. **失败信息不带实际值**：486 处是只有一个字符串字面量的 `t.Fatal`/`t.Error`，如 `platform/purge/purge_test.go:29`（`"first cursor"`）、`:34`、`:39`、`:62`，`issue/app/comments_test.go:52`（`"stamps"`）。
  3. **两种风格**。按文件加入时的里程碑分：

     | 加入的阶段 | 文件 | 行 | 注释行占比 | 不带实际值的失败信息 | 超过 200 字符的行（每千行） |
     |---|---|---|---|---|---|
     | M2、M3、M4/P1–P3、M6、M7、M8 | 600 | 101,483 | 7.4%–14.6% | 1.3%–3.7% | 0.2–1.4 |
     | M4/P4 起 | 152 | 19,533 | 2.0% | 11.6% | 12.3 |
     | M5 | 117 | 14,534 | 0.9% | 11.3% | 6.1 |

     （另有 29 个文件的加入提交没有带里程碑的前缀，没有归类。）这 269 个文件（三成）几乎没有“这条测试钉的是哪条规则、引哪一节”的说明，一行常塞下整条用例（`issue/app/link_writes_test.go:79` 一行 320 个字符）。S04、S06-07、S08-06、S12 各自提过本模块的一部分。
  4. **表格驱动的边角**：27 处在循环里按用例名分支（`project/app/update_project_test.go:151`、`issue/app/subscription_test.go:85`、`issue/app/comment_writes_test.go:92-95`、`platform/outbound/linkpreview/logging_test.go:48-96`、四份 `adapter/river/delete_rows_test.go` 的 `tt.name == "exhausted"` 等）：名字成了控制流，改名会悄悄改变被测的东西。几个包的表不用 `t.Run`：`workspace/app` 48 个表循环只有 5 处 `t.Run`，`planning/adapter/http` 30 对 0，`project/adapter/http` 38 对 1，`workspace/adapter/http` 25 对 1；不能用 `-run` 单跑一格，循环里的 `t.Fatal` 会吞掉后面的格子。
  5. **文件名**：18 个没有任何 `Test` 函数的 `_test.go` 文件名看不出是夹具（`issue/app/cascade_test.go`、`issue/app/events_test.go`、`navigation/app/favorite_rows_test.go`、`issue/adapter/postgres/store_test.go`、四份 `purge_pages_test.go` 等），与 S09-05 第 2 条同类。
- **代价**：不影响正确性；测试变红时定位慢，新人读第 3 项的那批文件要靠回查提交与 spec 才知道意图。
- **建议**（小，随改随做）：逐字段的比较改成先造期望的结构再 `reflect.DeepEqual` 一次，或拆成几个 `if`；失败信息带上实际值与期望值；按用例名分支的改成表里的一列；表循环用 `t.Run`；没有测试的夹具文件改名为 `fakes_*_test.go`、`fixture_*_test.go`。第 3 项不值得专门回头补注释，碰到时给每个测试补一句“钉的是什么、出处”。
- **裁定核对**：`v0-design.md:444`（文件约 400 行）范围内只有两个测试文件略超（426、403 行），没有问题。`server/.golangci.yml` 没有开行长或函数长度的检查，是有意只用标准集加 `depguard`；本条不建议为此加 linter（归 S36 判断）。没有相关裁定。

### S33-05 覆盖的横向核对：只有 `asset/app` 是系统性的缺口

- **位置**：`server/internal/modules/asset/app/`（`complete.go`、`complete_storage.go`、`duplicate.go`、`prepare.go`、`delete.go`、`read.go`、`cleanup*.go`、`delete_rows.go`、`attachment_publication.go`、`attachment_reads.go`、`deletion_events.go`）；`project/app/update_project_test.go:184`、`:187`；`workspace/app/fakes_images_test.go:16`、`project/app/fakes_images_test.go:16`、`issue/app/fakes_attachments_test.go:13`。
- **现状与证据**：
  - `-short` 下各包自己的语句覆盖率：`app` 层 `access` 95.4、`audit` 96.1、`identity` 96.9、`instance` 100、`issue` 94.5、`navigation` 92.3、`notification` 98.3、`planning` 91.0、`project` 96.5、`webhook` 93.2、`workspace` 97.1，**`asset` 45.4**；`domain` 层十二个包在 90.9–100 之间。
  - 按模块把所有不依赖 Docker 的测试合起来量 `app` 与 `domain`：`asset` 有 36 个函数是 0%（`Complete`、`Duplicate`、`Prepare`、`Delete`、`Get`、`Cleanup`、`DeleteScope` 的 `Execute` 及其帮手，`ListAttachments`、`Bind`、`DeletionSubscribers`）；`issue` 只有 `Cascade` 的三个只转发的函数（S09-06）；其余模块只剩各自的 `domain.Actions()` 这类清单函数。
  - `asset` 的这些用例在哪里被测：`NewCleanup`、`NewDeleteScope`、`NewDelete` 在 `asset/adapter/postgres` 的真库测试里被构造；`NewComplete`、`NewDuplicate`、`NewPrepare`、`NewGet` 只在 `asset/module.go:71-75` 被构造，也就是只有 `bootstrap` 的组合测试经 HTTP 走到它们。这与 S12-08 是同一件事，这里给出的是量化与“别的模块没有同样的缺口”。
  - 语句走到了、断言没有钉的：M5 给 `workspace`、`project`、`issue` 的用例加的图片与附件端口，在原有的用例测试里一律接空替身（`noWorkspaceImages` 约 16 处、`noProjectImages` 约 22 处、`noIssueAttachments` 约 26 处），真正带断言的只有 M5 新加的几个文件（S05-04、S06-07 第 3 条）。
  - `UpdateProject`：修改之后回读失败、锁下那一次判定失败，这两格在 `project/app` 里没有用例（变异 M1 存活；M2 只被别的用例的测试抓到），原因见 S33-01。`bootstrap` 里有没有，没有核（要 Docker）。
  - `domain` 没有“只靠组合测试”的规则：各包自己的测试没走到的导出函数（`issue` 的 `CheckNewIntakeIssue`、几种 `*Activity`，`planning` 的 `CheckNewCycle`、`NextSortOrder`，`project` 的 `LeadNotAllowed`、`Unassignable`）都是已测部件的组合，并由本模块 `app` 的测试走到。
- **代价**：`asset` 的确认、复制、申请三个用例的并发分支与拒绝次序改坏时，最早在要 Docker 的组合测试里才红，定位要从 HTTP 一层往下找；`UpdateProject` 那两格是静默的。
- **建议**：`asset` 照 S12-08（给四个用例补替身测试，把 `adapter/postgres` 的测试包收回到只测 SQL；中）。`UpdateProject` 的两格随 S33-01 的第 4 步补上（小）。图片路径照 S05-04、S06-07。
- **裁定核对**：`v0-design.md` 8.1 把“用例和 SQL”划给连真库的集成测试，所以“用例只在真库或组合测试里被测”本身不违反设计；`asset` 的问题在于它是唯一一个 `app` 层基本没有单元测试的模块，状态机的纯规则也因此没有直接的测试（S12-07）。把握取“中”：依赖 Docker 的测试没有跑，“只有组合测试走到”是按构造函数的引用推出来的。

## 4. 架构与 SOLID

把测试当作一套结构来看：

- **分层清楚，各层测各层的东西。** `domain` 是纯函数的表驱动；`app` 用手写替身测判定、次序与“失败之后什么都不跑”；`adapter/postgres` 在真库上测 SQL 的每一列、锁型与等锁；`adapter/http` 经真实的路由测映射并对着契约核回答；交错与接线在 `bootstrap`。同一条规则通常只在一层有它的主测试，重叠主要出在 `app` 的整条序列与 `adapter/postgres`、`bootstrap` 的锁序测试之间（S33-01）。
- **守卫放在对的地方。** `apitest.Main` 要求契约声明的每个 problem code 都有测试答出来，`main_callers_test.go` 再守住每个模块确实经它跑；archtest 的图里不含测试文件（`rules_test.go:263`），所以测试可以自由导入 `clocktest`、`pgtest`、`apitest`，而这些包自己仍受“平台互不导入、不含业务”的约束。这条约束决定了共用夹具的落点（S33-02、S33-03），也解释了为什么 `fakeAuth` 被抄了九遍：它要 `shared.Actor`，平台的测试包拿不到。
- **依赖方向没有被测试破坏。** `adapter/postgres` 的测试给别的模块的表造数用的是裸 SQL，不导入别的模块；代价是 S33-03 里那几十条造数语句，换来的是模块隔离在测试里也成立。`asset/adapter/postgres` 的测试包兼当集成台是例外（S12-08）。
- **开闭。** 加一个模块，测试一侧要新抄的有：`handler_test.go` 的台架约 60 行、`app` 的 `fakeTx`/`callLog`/`fakeAuthorizer`/`clockAt` 约 80 行、`adapter/postgres` 的 `newStore`/`exec`/造数约 40 行。S33-02、S33-03 做了之后是各几行。
- **接口隔离的回声。** 八个二十个方法以上的替身，对着的都是本来就宽的端口或一个包的全部端口（S06-02、S08-02、S10-04、S13-01）；端口收窄之前，替身拆不干净，拆替身的事不必先于拆端口。
- **值得保留的做法**：`pgtest.WaitForLockWait*` 一族代替睡眠；`issue/app` 的 `log.fail = <端口名>` 加 `wantStoppedAt`；`planning/app/lock_test.go` 的“每一格同时满足所有靠后的拒绝条件”；`planning` 与 `navigation` 把名字而不是 UUID 记进日志；`create_core_test.go` 的“内嵌空接口，没实现的方法一调就 panic”；`project/adapter/postgres/cascade_test.go:142-152` 用反射取端口的全部方法，加一步不用改测试；`access/app/decider_test.go:177-209` 比较完再核“三种答案都出现过”。

## 5. 测试

**有价值的**（横向看，哪一层最值钱）：

- `adapter/postgres`：各片的第 5 节一致认为这是最好的一层，本片的统计也对得上：范围内 12 处 `time.Sleep` 没有一处是拿睡眠当等锁，交错都靠 `pg_stat_activity`、`pg_locks` 的探针。
- `adapter/http`：一个方法的用例替身，断言“交给用例的是什么”与整段回答；每个回答过契约。
- `domain`：表驱动、子测试有名字，边界齐。
- `platform`：按行为命名，替身小；并发的性质有专门的格（S01、S02 的评价，本片抽读的 `gate`、`httpserver` 与之相符）。
- `app` 里“每个端口失败就停在那里、错误原样返回”的系统性表，以及用 `waited`/`meanwhile`/`onLock` 钩子模拟“等锁期间别人提交了”的格：这是用例层独有、别的层替代不了的。

**脆的**：S33-01。脆的不是“断言次序”，而是“全等”与“数字”。

**重复的**：S33-02、S33-03。Go 测试的拷贝率总体只有 0.9%（扫描），重复集中在台架与夹具，不在用例本身。

**空转的**：没有发现不带断言的测试函数（脚本筛出的 4 个都是只做 `t.Run` 分发的入口）。断言层面的空转，本片确认的有两类：各片已报的 `issue/app/delete_rows_on_deletion_test.go:27,57-61`（S09-05）、`notification/adapter/river/fanout_test.go:161`（S11 第 5 节）；以及 S33-01 里行名与实际不符的两行。没有做系统的变异测试，不能说没有别的。

**看不懂的**：S33-04 的第 1–3 项，加上 `issue`、`workspace`、`project`、`identity` 的调用日志印 UUID。

**表格驱动**：用得多、多数用得对（范围内约 1,150 个表循环、1,146 处 `t.Run`）。滥用的形态是三种：一列数字代表“走到哪一步”（S33-01）、循环里按用例名分支（S33-04 第 4 项）、一个函数里用编号与取模造夹具（S11-05）。

**关键路径上缺的**：S33-05；各片自己列的缺口（S02-01 的取消、S07-01 的访客读动态、S09-01 的周期任务超时、S10-01 的旧快照、S11-01 的读侧规模、S12-01 的默认限额）不在这里重复。

## 6. 核过、没有问题的

- **`adapter/http` 里 103 处 `slices.Equal(x.calls, …)`**：是“处理器调了哪个用例、带什么”的单元素断言，不是整条序列的写法，不该一起改。
- **次序断言本身**：查了五处 spec 与一条变异记录（S33-01 的裁定核对），它是定下的做法、抓到过“在锁之前读”的缺陷，并且是动作名唯一的单元级保护。所以不建议去掉，只建议换写法。
- **`webhook`、`notification`、`identity` 的序列**：序列短，或由几个共用片段拼成；S13 与 S11 的复核实测改动面是 3–6 处。不建议动。
- **共享端口的替身重复写**（`WithinTx` 25 个、`Authorize` 11 个）：接口都是一个方法，签名自 M4/P2 起没变过，重复本身没有付过代价；它只因为挡住统一的记录器才被报（S33-02）。
- **HTTP 台架的拷贝**：历史上没有一次提交同时改三份以上，定为“轻微”。
- **没有直接测试的 `domain` 导出函数**：都是已测部件的组合，由本模块 `app` 的测试走到（S33-05）。
- **照着 SQL 实现规则的替身**（`navigation` 的 `shelf`、`notification` 的 `HiddenFrom`）：每处都有注释写明照的是哪条语句，SQL 一侧有真库测试；风险是两边各自为对而彼此不同，S33-02 的建议 2 给了便宜的对照办法，不单列。
- **测试文件与函数的长度**：超过 400 行的测试文件只有两个；测试函数中位 25 行，100 行以上 42 个、150 行以上 13 个（最长 `asset/adapter/http/budget_test.go` 的 `TestLocalTransferDeadlines` 282 行）。不成问题。
- **四份 `adapter/river/delete_rows_test.go`**：形状相同，但不是逐字拷贝（两两 diff 110 行以上）；它们跟着生产代码的四份实现走，生产一侧收了（S11-02、S02-05）测试自然收，不另报。
- **`workspace/adapter/postgres/delete_workspace_test.go:58-81` 的 `deleteRows`**：在测试里把级联的四步又写了一遍、少项目一步（S05 的线索）。它只证明四条语句各自的效果，真正的级联由 `bootstrap` 核；同意 S05 不单列。

## 7. 复核

复核者没有看过审查过程。本片没有阻塞与重要；一般三条（S33-01、S33-02、S33-05）全核，轻微两条（S33-03、S33-04）照准则不核，下表不列。每条先只看位置、自己推或跑一遍，再对照原文；测试类的照原文说的场景把要动的地方数了一遍。跑的都是 `-short -p 2`、一次一个包、不碰 Docker；审查者的探针原样重跑，自己加的探针在 `.superpowers/sdd/final-reviews-1224/tmp/S33-verify/`（经 `-overlay` 进入编译，源码树没有改动；用到新包的那一份要加 `-vet=off`，因为目录只在 overlay 里）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S33-01 | 成立（两处说法要改，见下） | 一般 | 跑 + 读 | 探针与变异的数字逐个对上；但“别的切片的修复都要付这个量级”说重了，“名不副实的两行”里真丢了覆盖的只有一行 |
| S33-02 | 成立但降级 | 轻微 | 跑 + 读 | 数字都对；把它抬到一般的那条代价（按名字断言的帮手要写八份或先统一记录器）不成立：一份帮手原样用在三种记录器上都跑通 |
| S33-05 | 成立（与 S12-08 同一条，主报告里并入） | 一般 | 跑 + 读 | 覆盖率与 0% 的函数清单对上；“`UpdateProject` 两格”订正为一格；新增的内容单独看只有轻微 |

### S33-01

重跑与重数的结果，都与原文一致：

- P1（`server/internal/modules/issue/app/lock.go:190` 之后多读一次 `projects.Find`）：286 个顶层测试红 65 个、子测试红 225 个；换上审查者改过的 13 个文件后全绿，逐文件 diff 合计 51 行，其中 7 行是拼序列的帮手、44 行是数字。P2：`project/app` 95 个里红 51 个（子测试 235）。P3：`planning/app` 95 个里红 14 个。
- M1（`server/internal/modules/project/app/update_project.go:95` 吞掉修改之后回读的错误）：`project/app` 全绿。M2：红 8 个，都不是 `UpdateProject` 的。
- `git show 95f378d68` 里 `TestUpdateProjectReturnsEachFailure` 的表：“the decision” 从 5 变成 2，“the answer” 从 9 变成 12，而 “the change” 从 8 变成 14（现在的 `server/internal/modules/project/app/update_project_test.go:184`、`:187`、`:186`）；照 `updated()` 把序列排出来，第 12 个是修改之前的那次 `GetProject`。`server/internal/modules/workspace/app/update_member_test.go:214-215` 比较的与印的确实不是同一个值，`server/internal/modules/workspace/app/list_members_test.go:148-150` 确实在比较前把表里的数加 2。
- 处数：审查者的脚本给出 `app` 层 404 处直接比较加经帮手的调用；`calls int` 的表我按字段声明数是 50 张（`issue` 20、`project` 20、`workspace` 6、`identity` 3、`audit` 1），分布与原文差一张，量级相同。

两处要改的说法：

1. **“S06-01、S05-01、S09-03、S08-02 都要改锁路径，要付这个量级”说重了。** 代价只在共用路径的**端口调用次序真的变了**时出现，这四项里没有一项是那样的改动：
   - S09-03（把“归档的项目只读”收进 `Locks`）：探针 `s0903`，在 `lockAndDecide` 的末尾（`server/internal/modules/issue/app/lock.go:216` 之前）对所有写统一拒绝归档的项目，`issue/app` 286 个测试全绿，期望一处不用改；照 S09-03 原文放在 `w.check` 之后（`:211` 之前，探针 `s0903b`）只红一格 `TestCreateIssueRelationsRefusals/an_archived_project`，那是拒绝提前到跨项目的读之前，合理的次序变化。
   - S08-02 的三步都是不改调用次序的重构（读下来的，没有跑），要改的是测试里的构造，不是期望。
   - S06-01、S05-01 改的是 `project` 的列表与详情、`workspace` 的四个读各自的步骤，属于原文自己说“可以接受”的那一类，不是共用的写锁路径。
   - 真实的历史也是这样：M5 之后 `issue/app/lock.go` 又改过四次（`7f499a695`、`71061ba4d`、`2d8f75f0a`、`959a2c9fc`），已有测试的改动分别是 1 个文件 +3/−1、11 个文件 +28/−18、0、0。

   所以原文第 2 节末与迁移次序第 6 步的“动哪个用例，先把期望换成按名字的写法，再改产品代码”对 S09-03、S08-02 应当反过来：对保持次序的重构，整条全等正是它的安全网（上面的全绿就是它给的证明），先做重构、后放松断言。P1–P3 量出来的几十处，针对的是“在共用路径上加或挪一步端口调用”这一种改动，历史上 `issue` 两次、`project` 与 `workspace` 各一次。
2. **“两行名不副实、覆盖悄悄丢了”，真丢的只有一行。** M1 是真的存活：`update_project.go:93-96` 的回读失败在 `project/app` 没有一格走到，“the answer” 一行与测试的注释（`update_project_test.go:170-171`）说的已经不是它测的。M2 不算缺口：它改的是共用的 `server/internal/modules/project/app/lock.go:81`，同一个包里 8 个测试抓到；`UpdateProject` 自己对 `lockAndDecide` 的错误原样返回这一支（`update_project.go:65-68`）由 “the workspace's lock”“the lock” 两行（`update_project_test.go:182-183`）走到。按原文自己的方向（共用锁路径只在一处钉），`UpdateProject` 不必再有这一格；“the decision” 一行现在测的是预检的判定，名字不算错。

级别维持一般。不升：没有错误行为，历史上每次是几十行机械的改动。不降：3 行改动对 51 处是实测的比例，并且已经留下一个存活的变异、一条印错 want 的失败信息、几张“表里的数不是实际的数”的表。

对建议的一点提醒（不改结论）：`wantOrder` 是前缀匹配、只看相对次序，夹在中间多出来的读写它不管。“必须在锁下的读”要逐个点名钉进去（M3 P7b 的 `s25-create-greatest-unlocked` 抓的就是“在锁之前读”），否则迁移会丢掉整条全等白送的这一条。

### S33-02

事实都对：自己 `grep` 数的 `WithinTx` 25 个实现（9 个包）、`Authorize` 11 个、`Now` 23 个，`lockWorld` 64 个方法分在 13 个文件，`fakeIssues` 55 个方法分在 7 个文件，四个同名的 `inTxKey`；“在不在事务里”的三种记法照原文列的位置读过，属实。（`Publish` 我数到 7 个，原文 5 个，不影响结论。）

降级的理由是代价。原文把它定为一般，靠的是这一句：“S33-01 的按名字断言帮手要配合记录器格式，得写八份或先统一”。这一句不成立：

- 八套记录器存的都是 `calls []string`（`server/internal/modules/workspace/app/fakes_test.go:77`、`project/app/fakes_test.go:69`、`issue/app/fakes_test.go:28`、`identity/app/fakes_test.go:115`、`planning/app/lock_test.go:18`、`navigation/app/views_fakes_test.go:30`、`notification/app/inbox_fakes_test.go:85`、`webhook/app/fakes_test.go:42`），而审查者自己的 `wantOrder`、`wantNone` 收的就是 `[]string`、按前缀比。
- 探针：把那两个帮手原样放进一个只导入 `strings` 与 `testing` 的包（overlay 里的 `internal/platform/calltest`；不导入 `shared`，放在平台下不违反 archtest），由三个包各一条探针测试导入：`planning/app`（不带实参的名字加 `" outside tx"` 后缀）、`navigation/app`（名字加 `begin`/`end` 标记）、`workspace/app`（UUID 实参加后缀）。三条都通过；叠上 P3 之后 `planning` 的这一条仍然绿，而现有的 `TestTheLockPathsOrder` 红。一份帮手、零处统一。
- 原文的迁移范围本来也只有 `issue`、`project`、`workspace`、`identity` 四个包（S33-01 迁移次序第 3、5 步），它们的记法是同一种。

剩下的代价：再加一个模块要抄约 80 行（原文第 4 节自己的数），而原文也写了这些接口稳定、“重复至今没有付过散弹式修改的代价”；过宽的替身读起来要跨文件，这一点各片已经报过（S08-03、S10-02、S11-03），根子在端口的宽度（S16）；照着 SQL 实现规则的替身，原文第 6 节自己定了“不单列”。照准则第 4 节的那句话，说得出的只有“加一个模块时多抄 80 行”，这是清理项。建议里的 `sharedtest` 仍然可以做，但它不是 S33-01 的前置。

### S33-05

- `asset/app` 在 `-short` 下 45.4%；其余十一个模块的 `app` 逐包跑出来是 95.4、96.1、96.9、100、94.5、92.3、98.3、91.0、96.5、93.2、97.1，与原文一字不差。把 `asset` 模块里不依赖 Docker 的测试合起来、以 `-coverpkg` 只量 `app` 与 `domain`：`asset/app` 里 0% 的函数 35 个（原文 36 个），清单与原文列的一致。`NewComplete`、`NewDuplicate`、`NewPrepare`、`NewGet` 全仓只在 `server/internal/modules/asset/module.go:71-75` 被构造；`bootstrap` 里有 44 个测试文件走到确认、复制、申请的路由，所以是“只在要 Docker 的一层有”，不是没有测试。
- 这与 S12-08 是同一条（原文自己写了），S12 的复核已经按一般成立，并指出这是 M5 设计 §11 定的分层。主报告里并入 S12-08，不另计一条；本条新增的是“别的模块没有同样的缺口”，核过属实。
- “M5 的图片与附件端口接空替身”与 S05-04、S06-07 第 3 条重复；我按构造处数是 50 处（`noWorkspaceImages` 10、`noProjectImages` 16、`noIssueAttachments` 24），原文约 64 处，量级相同。
- “`UpdateProject` 有两格失败在模块内没有用例”订正为一格，理由见上面 S33-01 的第 2 点：回读失败那一格是真的（M1 存活），锁下判定那一格由同包的 8 个测试经共用的锁路径抓到。
- 级别：作为 S12-08 的同一条，一般成立；扣掉重复之后本条独有的只剩 M1 那一格，单独看是轻微。

### 补充发现

核的过程中没有撞见审查者漏掉的重要或阻塞级缺陷。
