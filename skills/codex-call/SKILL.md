---
name: codex-call
description: Hand a task to OpenAI Codex (codex CLI, gpt-6.2-sol, medium reasoning) the way you'd hand one to a subagent, in a clean context — Codex loads no config, AGENTS.md, skills, plugins, MCP servers, memories, or past sessions, only the task you write — and get its final report back. It can work inside a project folder, with no sandbox (it can read, run, and edit anything). Use whenever the user wants Codex involved, e.g. /codex-call, "codex调用", "调用 codex", "让 codex 做", "交给 codex", "问问 codex", "让 codex 看看/查一下/改一下", or asks to delegate something to Codex or GPT.
---

# Codex 调用 — use Codex like a subagent

`scripts/ask_codex.py` sends one task to `codex exec` and prints Codex's final message. Treat it like the Agent tool: you write a brief, Codex does the work, and you get its report back.

## Clean context

Codex starts with nothing but its own built-in instructions and your task. It loads no `~/.codex/config.toml`, AGENTS.md (global or in the project), skills, plugins, apps, MCP servers, memories, rules, project `.codex/config.toml`, or past sessions, and nothing is saved afterwards. Without `--cd` it runs in a new empty temp folder.

So, as with a fresh subagent, **Codex knows only what you write in the task.**

(Codex's own system prompt can't be removed. With sol it also includes a short built-in block about sub-agents that says not to spawn any unless asked.)

## No sandbox

Codex always runs with `--sandbox danger-full-access`: its commands have full disk and network access and see the user's installed packages, so it can run test suites, launch browsers, and edit files. Nothing but the task text limits what it touches, so the brief must say what it may and may not change or run.

## Writing the task

Brief it the way you'd brief a subagent with no context:
- the goal, and what to return (format, length, what to leave out)
- the facts it needs: relevant code, error text, decisions already made. Paste these in, or give file paths if it's working in a folder.
- with `--cd`: which files or folders matter, and what it may and may not change or run

Any language works. Pick whichever fits the task.

## Running it

Use the skill's base directory from the system reminder. Pass the task on stdin through a heredoc, so quotes and newlines survive:

```bash
python "<SKILL_BASE_DIR>/scripts/ask_codex.py" [options] <<'EOF'
TASK HERE
EOF
```

| Option | Use |
|---|---|
| *(none)* | Pure thinking task. Codex runs in an empty temp folder. |
| `--cd DIR` | Codex works in `DIR`. Say in the task whether it should only read or may change files. |
| `--effort low\|medium\|high\|xhigh` | Default `medium`. Change only if the user asks or the task clearly needs it. |
| `--model NAME` | Default `gpt-6.2-sol`. |
| `--timeout SEC` | Default 1800. |
| `--show-prompt` | Prints what Codex would see, without calling it. Note: this debug view still reads `config.toml`, so it can show project config that the real call skips. |

Quick questions take 10–60 s. Tasks in a folder can take minutes. Set the Bash timeout to 600000 ms, or use `run_in_background` for long tasks and keep working meanwhile.

Several independent tasks can run in parallel: start each in the background.

## After it returns

The output is Codex's report, not something the user has seen. As with a subagent:
- Check claims that matter before relying on them. When it was allowed to edit, look at what changed (`git diff` or read the files).
- Tell the user the result in your own words, saying what came from Codex. Quote Codex's text only where its exact wording matters.

## If it fails

The script exits non-zero and prints the end of Codex's error output.
- `codex` not on PATH → `npm i -g @openai/codex`
- not logged in → ask the user to run `! codex login`
- model unavailable → retry with `--model gpt-5.6-terra` and tell the user
- timed out → retry with a narrower task or a larger `--timeout`

If Codex can't be reached, tell the user. Don't present your own answer as Codex's.
