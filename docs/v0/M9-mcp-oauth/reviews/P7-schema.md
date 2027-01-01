# P7 工具参数与响应的独立校验

[分支测试](../../../../tools/mcp-branches.mjs)在真实调度路径检查 `q.Match`。另用仓库已有的独立 JSON Schema 校验器 `github.com/santhosh-tekuri/jsonschema/v6` 编译本次授权下实际生成的工具卡。候选 `3e362f2ee` 运行两轮，第一轮检验响应和下一步，第二轮增加全部非错误返回对应的原始请求参数。只有进入业务调度且渲染成功的请求计入统计。拒绝的错误输入另由参数与权限反例核对。

| 范围 | 有正向证据的分支 | 正向响应 | 其他状态 | 含可执行 next |
| --- | --- | --- | --- | --- |
| 输出和下一步 | 136 | 773 | 214 | 308 |
| 再核原始输入 | 136 | 773 | 213 | 308 |

两轮均无校验失败。编译时核对命中 Schema 中的顶层示例。每次返回均额外伪造调用主体字段，应在匹配阶段被拒绝。`next` 只验证同一裁剪目录内可调用和参数完整，不执行建议、不代人批准。正向计 `ok`、`unchanged`、`prepared`、`previewed`、`approval_required`，后两类也不代表写入成功。其他状态含等待及预期拒绝。并发测试的实际返回次数可浮动，用缺少正向的分支数判定遗漏。

## 复验

在候选根目录使用 Python 3 运行下段。沿用 Go、Node 和本机隔离数据库测试条件。脚本仅在临时目录编译 Go 测试覆盖层。原始测试输出不落盘。新版本调整插桩位置时先核对替换断言。

```python
from pathlib import Path
import subprocess, tempfile
src=Path("tools/mcp-branches.mjs").read_text()
src=src.replace('import { ROOT } from "./repo.mjs";','const ROOT=process.cwd();')
src=src.replace('    const source = readFileSync(file, "utf8");', '''    const source = readFileSync(file, "utf8").replace('import (','import (\\n "sync"\\n js "github.com/santhosh-tekuri/jsonschema/v6"') + \x60
var observed sync.Map

func validateCard(q mcp.Query, name, field string, value any) {
 for _,tool:=range q.Catalog {
  if tool.Name!=name { continue }
  q.Catalog=mcp.Catalog{tool}
  page,_,ok:=q.Cards("",1)
  if !ok || len(page)!=1 {panic("no card")}
  data,err:=json.Marshal(page[0][field])
  if err!=nil {panic("cannot marshal card")}
  v,ok:=observed.Load(string(data))
  if !ok {
   var schema any
   if json.Unmarshal(data,&schema)!=nil {panic("cannot decode card")}
   c:=js.NewCompiler()
   const key="urn:nerve:test:card"
   if c.AddResource(key,schema)!=nil {panic("invalid card")}
   compiled,err:=c.Compile(key)
   if err!=nil{ panic("cannot compile "+name) }
   obj:=schema.(map[string]any)
   if examples,ok:=obj["examples"].([]any);ok{
    for _,a:=range examples {if compiled.Validate(a)!=nil {panic("invalid example "+name)}}
   }
   v,_=observed.LoadOrStore(string(data),compiled)
  }
  if v.(*js.Schema).Validate(value)!=nil {panic("invalid "+name+" "+field)}
  return
 }
 panic("unknown card")
}
\x60;''')
src=src.replace("    next := false",'    validateCard(q,q.Tool,"outputSchema",reply.Structured)\n    if !reply.IsError {\n      input:=map[string]any{}\n      if len(req.Arguments)>0 && json.Unmarshal(req.Arguments,&input)!=nil { panic("bad input") }\n      validateCard(q,q.Tool,"inputSchema",input)\n    }\n    next := false')
src=src.replace("      next = true",'      validateCard(q,tool,"inputSchema",args)\n      next = true')
src=src.replace('    if (result.status !== 0) {','''    if (result.status !== 0) {
      for (const hit of result.stdout.matchAll(/^panic: (?:invalid |cannot compile )[a-z_ ]+/gm)) console.error(hit[0]);''')
assert "func validateCard" in src
assert 'validateCard(q,q.Tool,"outputSchema",' in src
assert 'validateCard(q,q.Tool,"inputSchema",' in src
assert 'validateCard(q,tool,"inputSchema",' in src
with tempfile.TemporaryDirectory() as d:
    runner=Path(d)/"cross-check.mjs"
    runner.write_text(src)
    result=subprocess.run(["node",str(runner)])
    raise SystemExit(result.returncode)
```
