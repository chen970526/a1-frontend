# Git 提交规范

依据：Conventional Commits 1.0.0（message 格式）+ Linux 内核原子提交（粒度）。

## 格式
`<type>(<scope>): <中文说明>`，body 写为什么/取舍。
type：feat 新功能 / fix 修 bug / perf 性能 / refactor 重构 / docs 文档 / chore 杂务 / test 测试。
scope 写模块，如 v7、preview、share、firmware、worker、apk、fusion。

## 粒度
- 一个 commit = 一个逻辑变更，可独立构建、独立 revert。
- 大功能可拆数据层/UI/集成等原子 commit；独立 bug 修复不与功能混。
- 开发测试期的小修正用 fixup 折进原 commit，push 前整理；已 push 的不改写历史。
- 禁止 fix/update/wip 类碎片信息进入远程。

## 推送节奏
北京时间 08:00–16:00 只本地 commit，16:00 后统一 push 一次。
