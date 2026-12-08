---
name: lean-skill
description: Write or revise a skill so it stays short and principle-level, without step-by-step detail, templates, or rules for imaginary cases. Use whenever creating, rewriting, or trimming a skill or SKILL.md, for example "write a skill", "this skill is too detailed", "写个 skill", "改一下这个 skill", "skill 写得太细了", "精简 skill".
---

# Lean skill

A skill is read by a capable model. It only needs what that model would get wrong or miss without it. Say what to achieve, what order matters, and where the limits are, and leave the how to the model's judgment. Too much detail buries the points that matter, and the model follows the written steps mechanically instead of adapting when a case isn't covered.

## Keep

- **The goal**, and what a good result looks like.
- **The order**, when it matters. Put the step that decides the outcome first.
- **Judgment calls** the model wouldn't make on its own, with a short reason, so it can handle cases the skill doesn't name.
- **Hard limits**: irreversible or outward-facing actions, permissions, and who decides what.
- **Exact details** only where they must be exact: a command, a file path, a required format.

## Cut

- Anything the model already does by default.
- Rules for cases that haven't happened and probably won't.
- Lists of examples when one principle covers them.
- Substeps, field lists, tables, and templates, unless the output format truly has to be fixed.
- Backstory about why the skill exists. One clause of reason is enough.
- History: who said what, how the discussion went, rejected alternatives. The skill records only the current practice; old options read as live ones and pull the model back toward them.
- The same rule stated twice.

## How to write it

1. **Start from the real need.** Read the source first: the user's request, the article, or the failure behind it. If there is a source, cover everything it asks for within the skill's scope, one line each, and don't credit it with your own ideas.
2. **Write the shortest version that works.** Aim for one page and a handful of steps. Add a reference file or script only for lookup material or code that shouldn't be rewritten each time.
3. **Write a short description.** One or two sentences on what it does and when to use it, with the words the user would actually say. This is what makes the skill trigger.
4. **Do a cut pass.** For each sentence, ask what the model would do wrong without it. If the answer is nothing, delete it. Then check that the goal, the order, and the hard limits survived.

When revising, treat the user's own edits as current intent, and back up the old version before a large rewrite. Run evals or benchmarks only if the user asks.
