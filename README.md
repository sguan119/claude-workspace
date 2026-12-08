# claude-workspace

我的 Claude Code 工作空间：自己写的 skill 和 mod。

## Mods

### quota-hud

输入框上方显示 context 剩余、当前分支/worktree 和订阅额度（5 小时 / 7 天窗口及重置时间），输入框右下角显示当前模型和 effort level。

安装：

```
/plugin install quota-hud --marketplace sguan119/claude-workspace
```

## Skills

### lean-skill

写或修改 skill 时，让它保持简短、只讲原则，不写步骤细节、模板和假想情况的规则。

安装：把 `skills/lean-skill` 复制到 `~/.claude/skills/`。

```
git clone https://github.com/sguan119/claude-workspace
cp -r claude-workspace/skills/lean-skill ~/.claude/skills/
```
