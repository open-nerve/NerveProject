# M8 / P1a：不稳测试与守卫（阶段记录）

> 状态：进行中（2026-12-03）。spec 与 plan 见 [P1a spec](../specs/P1a-flaky-tests-guards.md)、[P1a plan](../plans/P1a-flaky-tests-guards.md)，预检 [re-102](../../../reviews/re-102-M8P1a预检.md)（修正后通过，修正已改入；Task 重新编号为 T1–T15，与预检所用旧号的对照在 plan 的 Tasks 一节开头）。基线 main `21d0617a`（M8 设计与本段 spec、plan 的 noff，`21d0617aa5aa75245fde1934f3a4eb82f18547b0`，父 `1302cb43`、`e23fe237`），分支 `codex/m8-p1a`。台账 `.superpowers/sdd/M8-P1a-flaky-tests-guards/progress.md`（ignored，随阶段归档）。T1 已把关键词的 phase 改为 `M8/P1`（`217aac9f`），默认套件此时 594 条、195 个文件（`t1-default-list`）。本记录随各 Task 填写：T8 的 Step 7 与 T14 的 Step 5 写 §5，T13 的 Step 2 写 §3 的根因，T15 写 §1–§8，整分支审查与修复轮写 §9；终检、最终分支 CI、合并、main CI 与归档由 P1b 的 T1 回填（同 M7 各段由下一段的 T1 补记的先例）。缩写同 spec。

## 1. 方法与范围

（T15 写。）

## 2. 行 → Task

spec §1 的 20 行与 M7-M8-11.1 的回填 → Task（T15 写）。

## 3. 实施中的裁定

各 Task 的 `Ruling:`；T13 的根因与证据（T13 写）；其余由 T15 写。

## 4. 证据

启动任务的普查名单（T3 的台账，T15 抄入）、各 Task 的 RED/GREEN 与变异、偶发清单（证据、重跑规则、P8 的复核；T15 写）。

## 5. 门禁、检查点与 CI

（检查点 0、T8 之后的分支 CI 与检查点 1，照 M7-M8-11.2 按 runner 映像记 web 三步、server 两路的作业与 bootstrap、e2e 两片；T8 的 Step 7、T14 的 Step 5 与 T15 写。）

## 6. 时长

（本段给默认套件与 bootstrap 第 1 路加的时长、两片的增量估计；T15 写。）

## 7. 交给 P1b、P5、P6 与 P8

（T15 写，照 spec §5。）

## 8. 文档

（T15 写。）

## 9. 审查与集成

（整分支审查、修复轮与限定复审在本段写；终检、最终分支 CI、合并、main CI 与归档由 P1b 的 T1 回填。）
