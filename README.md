# sguan-workspace

我的 Claude Code 工作空间，打包成一个插件：装一次就同时得到下面的 skill 和 HUD。

## 安装

```
/plugin marketplace add sguan119/claude-workspace
/plugin install sguan-workspace@sguan-workspace
```

## 包含什么

### lean-skill（skill）

写或修改 skill 时，让它保持简短、只讲原则：保留目标、顺序、判断点和硬性限制，删掉模型默认就会做的事、假想情况的规则、模板和重复。说"写个 skill""精简 skill""skill 写得太细了"时会触发。

### review-fix-loop（skill）

代码审查的修复循环：Claude 找根因、定一条修完后必须成立的规则，通过 `codex-call` 交给 Codex 去修，再自己读 diff、跑测试、做新上下文的复审；修完一轮请求复审，三轮还有 Important 问题就停下来跟你商量。不自己批准或合并。

依赖 `codex-call` skill 和本机装好的 Codex CLI。

### quota-hud（界面 hooks）

- 输入框上方：context 剩余百分比、当前分支 / worktree、订阅额度（5 小时 / 7 天窗口的进度条和重置时间）。
- 输入框右下角：当前模型和 effort level，`/model`、`/effort` 切换后立即更新。

## 结构

```
.claude-plugin/   plugin.json + marketplace.json
hooks/            quota-hud 的 hooks 模块和测试
types/            hooks 用到的 state 类型
skills/           lean-skill、review-fix-loop
```
