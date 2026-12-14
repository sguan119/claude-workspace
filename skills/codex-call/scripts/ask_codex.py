"""Run one task with Codex CLI in a clean context and print its final message.

Usage:
    python ask_codex.py "TASK"
    python ask_codex.py < task.txt                 # task from stdin
    python ask_codex.py --cd PROJECT_DIR "TASK"    # let Codex work in that folder
    python ask_codex.py --show-prompt "TASK"       # print what Codex sees, no call

Clean context: Codex sees only its built-in instructions plus TASK. It does not
load config.toml, AGENTS.md, skills, plugins, apps, MCP servers, memories, rules,
project .codex/config.toml, or past sessions, and nothing is saved afterwards.
Without --cd it runs in a new empty temp folder.

No sandbox: Codex's commands always run with full disk and network access and the
user's installed packages, so the task text is the only limit on what it touches.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

DEFAULT_MODEL = "gpt-6.2-sol"
DEFAULT_EFFORT = "medium"

# Features that add instructions or tools to the prompt.
DISABLED_FEATURES = [
    "apps", "plugins", "remote_plugin", "tool_suggest", "skill_search",
    "memories", "multi_agent", "goals", "hooks", "image_generation",
    "browser_use", "browser_use_external", "in_app_browser", "computer_use",
]

# Values have no quotes on purpose: Codex treats a value that isn't valid TOML
# as a plain string, which avoids quoting trouble in the Windows npm .cmd shim.
CLEAN_OVERRIDES = [
    "project_doc_max_bytes=0",                  # no AGENTS.md
    "skills.bundled.enabled=false",             # no built-in skill list
    "skills.include_instructions=false",        # no skill list at all
    "include_environment_context=false",
    "include_permissions_instructions=false",
    "include_apps_instructions=false",
    "include_collaboration_mode_instructions=false",
    "history.persistence=none",
]
# Not removable: Codex's own system prompt, and for gpt-5.6-sol a short
# built-in multi-agent block (it comes from the model catalog; patching the
# catalog breaks sol's shell tool, so it stays).


def find_codex() -> str:
    exe = shutil.which("codex")
    if not exe:
        sys.exit("codex CLI not found on PATH. Install it: npm i -g @openai/codex")
    return exe


def warn_global_agents_md() -> None:
    home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
    for name in ("AGENTS.override.md", "AGENTS.md"):
        f = home / name
        if f.is_file() and f.stat().st_size:
            print(f"[warn] {f} exists and may be loaded; check with --show-prompt",
                  file=sys.stderr)


def build_flags(model: str, effort: str) -> list[str]:
    flags = ["-c", f"model={model}", "-c", f"model_reasoning_effort={effort}"]
    for kv in CLEAN_OVERRIDES:
        flags += ["-c", kv]
    for f in DISABLED_FEATURES:
        flags += ["--disable", f]
    return flags


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("task", nargs="?", help="task text; read from stdin if omitted")
    ap.add_argument("--cd", metavar="DIR", help="folder Codex works in (default: empty temp folder)")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--effort", default=DEFAULT_EFFORT, help="low | medium | high | xhigh")
    ap.add_argument("--timeout", type=int, default=1800, help="seconds (default 1800)")
    ap.add_argument("--show-prompt", action="store_true",
                    help="print the prompt Codex would see, without calling it")
    args = ap.parse_args()

    if args.task is None:
        sys.stdin.reconfigure(encoding="utf-8")
        task = sys.stdin.read()
    else:
        task = args.task
    task = task.strip()
    if not task:
        sys.exit("empty task")

    codex = find_codex()
    warn_global_agents_md()
    tmp = Path(tempfile.mkdtemp(prefix="codex-call-"))
    try:
        if args.cd:
            cwd = Path(args.cd).resolve()
            if not cwd.is_dir():
                sys.exit(f"not a folder: {cwd}")
        else:
            cwd = tmp / "cwd"
            cwd.mkdir()
        flags = build_flags(args.model, args.effort)

        if args.show_prompt:
            # Note: debug prompt-input still reads config.toml; exec below does not.
            r = subprocess.run([codex, "debug", "prompt-input", *flags, task],
                               cwd=cwd, capture_output=True, text=True, encoding="utf-8")
            if r.returncode:
                sys.exit(r.stderr)
            sys.stdout.reconfigure(encoding="utf-8")
            for item in json.loads(r.stdout):
                for c in item.get("content") or []:
                    print(f"--- {item.get('role')} ({len(c.get('text', ''))} chars)")
                    print(c.get("text", ""))
            return

        out_file = tmp / "answer.md"
        cmd = [codex, "exec", "--ephemeral", "--ignore-user-config", "--ignore-rules",
               "--skip-git-repo-check", "--sandbox", "danger-full-access", "--color", "never",
               "-C", str(cwd), *flags, "-o", str(out_file), "-"]
        try:
            r = subprocess.run(cmd, cwd=cwd, input=task, capture_output=True,
                               text=True, encoding="utf-8", timeout=args.timeout)
        except subprocess.TimeoutExpired:
            sys.exit(f"codex timed out after {args.timeout}s")
        answer = out_file.read_text(encoding="utf-8").strip() if out_file.exists() else ""
        if r.returncode or not answer:
            tail = "\n".join((r.stderr or "").splitlines()[-25:])
            sys.exit(f"codex failed (exit {r.returncode}):\n{tail}")
        sys.stdout.reconfigure(encoding="utf-8")
        print(answer)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
