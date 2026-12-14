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

### codex-call（skill）

像用 subagent 一样把任务交给 OpenAI Codex（codex CLI）：Codex 在干净的上下文里运行，只看得到你写的任务，做完返回报告。说"让 codex 做""问问 codex"时会触发。

需要本机装好并登录 Codex CLI（`npm i -g @openai/codex`）和 Python。注意：Codex 以 `danger-full-access` 运行，没有沙箱，能读写和执行任何东西。

### review-fix-loop（skill）

代码审查的修复循环：Claude 找根因、定一条修完后必须成立的规则，通过 `codex-call` 交给 Codex 去修，再自己读 diff、跑测试、做新上下文的复审；修完一轮请求复审，三轮还有 Important 问题就停下来跟你商量。不自己批准或合并。

依赖上面的 `codex-call` skill。

### quota-hud（界面 hooks）

输入框周围三处：

```
██████░░░░ 62% 19:00   ██░░░░░░░░ 23.5% Mon 19:00                 ← 输入框上方：订阅额度
╭──────────────────────────────────────────────────────────╮
│ >                                                        │
╰──────────────────────────────────────────────────────────╯
⎇ feat/hud · worktree wt-hud   context 28k left                    ← 输入框下方（状态栏行）
? for shortcuts                             Opus 5.5 · effort xhigh  ← 右下角
```

- 上方，订阅额度：左边 5 小时窗口、右边 7 天窗口，进度条、百分比和重置时间。
- 下方，所在位置：分支 + 所在 worktree。linked worktree 高亮显示 `worktree <名字>`，主检出显示仓库目录名，不在仓库里显示 `<目录> · no git`。自己配了 statusLine 命令的话，它照常显示，这一行在它下面。
- 下方，context：还剩多少 token。预算是模型 context 窗口的 40%（100k 窗口 → 40k，1M 窗口 → 400k，改 `hooks/register.tsx` 里的 `CONTEXT_SHARE`）；用过一半变黄，80% 以上变红，超出显示 `over`。
- 右下角：当前模型和 effort level，模型越高（Haiku → Sonnet → Opus → Fable）、effort 越深（low → max）颜色越红；`/model`、`/effort` 切换后立即更新。

## 结构

```
.claude-plugin/   plugin.json + marketplace.json
hooks/            quota-hud 的 hooks 模块和测试
types/            hooks 用到的 state 类型
skills/           lean-skill、codex-call、review-fix-loop
```
