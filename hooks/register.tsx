import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Hud, Limit, Quota, Workdir } from '../types'

const quotaAtom = atom({ plugin: 'sguan-workspace', key: 'quota' } as const, null as Quota)
const hudAtom = atom({ plugin: 'sguan-workspace', key: 'hud' } as const, { model: '', effort: null } as Hud)
const nowAtom = atom({ plugin: 'sguan-workspace', key: 'now' } as const, 0)
const contextAtom = atom(
  { plugin: 'sguan-workspace', key: 'context' } as const,
  null as { tokens: number; window: number } | null,
)
const workdirAtom = atom({ plugin: 'sguan-workspace', key: 'workdir' } as const, null as Workdir)

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const MINUTE = 60_000
/** The share of the model's context window the band counts as the budget: 100k → 40k, 1M → 400k. */
const CONTEXT_SHARE = 0.4

/** Cool to hot: the higher the model or the deeper the effort, the redder. */
const HEAT = ['#8fb573', '#d9b44a', '#ee8a3c', '#e8553a', '#ff2a2a']
const MODEL_HEAT: Record<string, number> = { haiku: 0, sonnet: 1, opus: 3, fable: 4 }

/** `claude-opus-5-5[1m]` → `Opus 5.5 1M`; anything else is shown as given. */
function prettyModel(raw: string): string {
  const m = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(raw)
  const name = m?.[1]
  if (!m || !name) return raw
  const family = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
  const version = m[3] ? `${m[2]}.${m[3]}` : m[2]
  return `${family} ${version}${/\[1m\]/i.test(raw) ? ' 1M' : ''}`
}

function modelHeat(model: string): number | undefined {
  const family = /^(opus|sonnet|haiku|fable)\b/i.exec(model)?.[1]?.toLowerCase()
  return family === undefined ? undefined : MODEL_HEAT[family]
}

function untilLabel(kind: string, resetsAt: string | undefined, now: number): string {
  if (!resetsAt || !now) return ''
  const ms = Date.parse(resetsAt) - now
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return ' reset'
  // The local clock time it resets at: `19:00` for the 5-hour window, and
  // `Mon 19:00` for a longer one resetting on another day.
  const at = new Date(Date.parse(resetsAt))
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  const isToday = at.toDateString() === new Date(now).toDateString()
  return kind === 'five_hour' || isToday ? ` ${time}` : ` ${WEEKDAYS[at.getDay()]} ${time}`
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function pctColor(pct: number): string {
  return pct >= 80 ? 'error' : pct >= 50 ? 'warning' : 'success'
}

/** `850` → `850`, `8240` → `8.2k`, `31500` → `32k`. */
function formatTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `${Math.round(n / 1000)}k`
}

function formatPct(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`
}

async function setHud($: EngineInterface, patch: Partial<Hud>): Promise<void> {
  const cur = await read($, hudAtom)
  const next = { ...cur, ...patch }
  if (next.model === cur.model && next.effort === cur.effort) return
  await update($, hudAtom, () => next)
}

async function tickNow($: EngineInterface): Promise<void> {
  const now = Math.floor((await $.clock.now()) / MINUTE) * MINUTE
  if ((await read($, nowAtom)) !== now) await update($, nowAtom, () => now)
}

// The raw model name the session last reported, to notice a /model switch.
let lastSessionModel = ''

/** Whether a `modelSettings` key names the session's model (`claude-opus-5-5` ~ `claude-opus-5-5[1m]`). */
function isSameModel(id: string, raw: string): boolean {
  const bare = (s: string) => s.replace(/\[1m\]/i, '').trim().toLowerCase()
  return bare(id) === bare(raw) || prettyModel(bare(id)) === prettyModel(bare(raw))
}

/**
 * The effort the environment or settings ask for, before a turn tells the
 * real one: the env var, then the model's own `modelSettings` entry, then
 * the top-level `effortLevel`.
 */
async function configuredEffort($: EngineInterface): Promise<string | null> {
  const env = (await $.env.get('CLAUDE_CODE_EFFORT_LEVEL'))?.trim().toLowerCase()
  if (env && LEVELS.includes(env)) return env

  const perModel = await $.settings.read({ key: 'modelSettings' })
  if (perModel && typeof perModel === 'object' && lastSessionModel) {
    for (const [id, cfg] of Object.entries(perModel as Record<string, unknown>)) {
      const level = (cfg as { effortLevel?: unknown } | null)?.effortLevel
      if (isSameModel(id, lastSessionModel) && typeof level === 'string' && LEVELS.includes(level)) {
        return level
      }
    }
  }

  const setting = await $.settings.read({ key: 'effortLevel' })
  if (typeof setting === 'string' && LEVELS.includes(setting)) return setting
  return null
}

async function pollModel($: EngineInterface): Promise<void> {
  const raw = await $.session.model()
  if (raw === lastSessionModel) return
  lastSessionModel = raw
  await setHud($, { model: prettyModel(raw) })
}

async function setContext($: EngineInterface, usage: { tokens?: number; window: number }): Promise<void> {
  const value = usage.tokens === undefined ? null : { tokens: usage.tokens, window: usage.window }
  const cur = await read($, contextAtom)
  if (cur?.tokens === value?.tokens && cur?.window === value?.window) return
  await update($, contextAtom, () => value)
}

async function pollContext($: EngineInterface): Promise<void> {
  const { context } = await $.session.usage()
  await setContext($, context)
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return norm(a) === norm(b)
}

function baseName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p
}

/**
 * Whether `root` is a linked worktree. `mainRoot` can be unknown or echo
 * `root`, so the `.git` file is the fallback: in a linked worktree it points
 * into `<main>/.git/worktrees/`.
 */
async function isLinkedWorktree($: EngineInterface, root: string, mainRoot: string | null): Promise<boolean> {
  if (mainRoot && !samePath(root, mainRoot)) return true
  const dotGit = await $.fs.read(`${root}/.git`).catch(() => '')
  return typeof dotGit === 'string' && /^gitdir:.*[\\/]worktrees[\\/]/m.test(dotGit)
}

async function pollWorkdir($: EngineInterface): Promise<void> {
  // The session's own folder: it moves with EnterWorktree and /cd.
  const cwd = await $.session.cwd()
  const copy = await $.vcs.detect({ path: cwd })
  const workdir: Workdir = copy
    ? {
        folder: baseName(copy.root),
        branch: copy.branch ?? copy.revision?.slice(0, 7) ?? 'detached',
        isWorktree: await isLinkedWorktree($, copy.root, copy.mainRoot),
      }
    : { folder: baseName(cwd), branch: null, isWorktree: false }
  const cur = await read($, workdirAtom)
  if (
    cur?.folder === workdir.folder &&
    cur?.branch === workdir.branch &&
    cur?.isWorktree === workdir.isWorktree
  ) {
    return
  }
  await update($, workdirAtom, () => workdir)
}

export const register: Register = on => {
  lastSessionModel = ''

  on('session.start', async ($, e, next) => {
    const result = await next(e)

    await pollModel($)
    const hud = await read($, hudAtom)
    if (hud.effort === null) await setHud($, { effort: await configuredEffort($) })

    const usage = await $.session.usage()
    await setContext($, usage.context)
    await pollWorkdir($).catch(() => {})
    if (usage.rateLimits.length > 0) {
      await update($, quotaAtom, () => ({ limits: usage.rateLimits.map(toLimit), isStale: false }))
    } else if ((await read($, quotaAtom)) === null) {
      const saved = await $.store.get('lastLimits')
      if (Array.isArray(saved) && saved.length > 0) {
        await update($, quotaAtom, () => ({ limits: saved as Limit[], isStale: true }))
      }
    }
    await tickNow($)

    $.clock.every(10_000, () => {
      void pollModel($).catch(() => {})
      void tickNow($).catch(() => {})
      // Polled too: /clear, /compact, a checkout or a worktree switch can land between turns.
      void pollContext($).catch(() => {})
      void pollWorkdir($).catch(() => {})
    })

    return result
  })

  on('turn.complete', async ($, e, next) => {
    await pollWorkdir($).catch(() => {})
    return next(e)
  })

  // Every main-loop request names the model and effort it actually goes out with.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      await setHud($, {
        model: prettyModel(e.model),
        effort: e.effort === undefined ? null : String(e.effort),
      })
    }
    return yield* next(e)
  })

  on('session.measure', async ($, e, next) => {
    const limits = e.rateLimits.map(toLimit)
    await setContext($, e.context)
    await update($, quotaAtom, prev =>
      limits.length === 0 && prev?.isStale ? prev : { limits, isStale: false },
    )
    if (limits.length > 0) await $.store.set('lastLimits', limits)
    await tickNow($)
    return next(e)
  })

  // After /effort or /model, show the new choice before the next turn confirms it.
  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const result = await next(e)
    const asked = e.args.trim().toLowerCase()
    const effort = LEVELS.includes(asked) ? asked : await configuredEffort($).catch(() => null)
    if (effort) await setHud($, { effort }).catch(() => {})
    return result
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'model' }, async ($, e, next) => {
    const result = await next(e)
    await pollModel($).catch(() => {})
    const effort = await configuredEffort($).catch(() => null)
    if (effort) await setHud($, { effort }).catch(() => {})
    return result
  }).catch(($, e, next) => next(e))

  // Under the prompt, on the status line's row: where the session works and
  // what is left of the context budget.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.props.maxRows < 1) return next(e)

    const context = await read($, contextAtom)
    const workdir = await read($, workdirAtom)
    const { Box, Text } = $.ui.resolve(e)
    const items = []

    if (workdir) {
      items.push(
        <Text key="workdir" wrap="truncate-end">
          {workdir.branch === null ? (
            <Text dimColor>{workdir.folder} · no git</Text>
          ) : workdir.isWorktree ? (
            [
              <Text key="branch" color="suggestion">
                ⎇ {workdir.branch}
              </Text>,
              <Text key="sep" dimColor>
                {' · '}
              </Text>,
              <Text key="wt" color="warning" bold>
                worktree {workdir.folder}
              </Text>,
            ]
          ) : (
            [
              <Text key="branch" color="suggestion">
                ⎇ {workdir.branch}
              </Text>,
              <Text key="folder" dimColor>
                {' · '}
                {workdir.folder}
              </Text>,
            ]
          )}
        </Text>,
      )
    }

    // What is left of the budget: a share of the model's window.
    const budget = context ? Math.round(context.window * CONTEXT_SHARE) : 0
    const left = context ? budget - context.tokens : 0
    const ctxColor = context ? pctColor((context.tokens / budget) * 100) : 'subtle'
    items.push(
      <Text key="context" wrap="truncate-end">
        <Text dimColor>context </Text>
        <Text color={ctxColor} bold>
          {context ? formatTokens(Math.abs(left)) : '--'}
        </Text>
        <Text dimColor>{left < 0 ? ' over' : ' left'}</Text>
      </Text>,
    )

    const row = (
      <Box key="hud" flexDirection="row" flexWrap="wrap" columnGap={3}>
        {items}
      </Box>
    )
    // A statusLine command or another mod keeps its rows, ours under them.
    if (e.props.maxRows < 2) return row
    return (
      <Box flexDirection="column">
        {await next(e)}
        {row}
      </Box>
    )
  })

  // Above the prompt: the quota windows, 5-hour on the left, 7-day on the right.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const quota = await read($, quotaAtom)
    const now = await read($, nowAtom)
    const { Box, Text } = $.ui.resolve(e)
    const barWidth = e.props.bodyColumns >= 100 ? 10 : 6

    const bar = (pct: number, color: string) => {
      const filled = Math.min(barWidth, Math.max(0, Math.round((pct / 100) * barWidth)))
      return [
        <Text key="on" color={color}>
          {'█'.repeat(filled)}
        </Text>,
        <Text key="off" dimColor>
          {'░'.repeat(barWidth - filled)}
        </Text>,
      ]
    }

    const items = []

    if (quota === null) {
      // No reading yet: an empty bar until the first reply reports one.
      items.push(
        <Text key="empty" dimColor>
          {'░'.repeat(barWidth)} --%
        </Text>,
      )
    } else {
      for (const limit of quota.limits) {
        const pct = Math.max(0, limit.percentUsed)
        const color = quota.isStale ? 'subtle' : pctColor(pct)
        items.push(
          <Text key={limit.kind} wrap="truncate-end">
            {bar(pct, color)}
            <Text color={color} bold>
              {' '}
              {formatPct(pct)}
            </Text>
            <Text dimColor>{untilLabel(limit.kind, limit.resetsAt, now)}</Text>
          </Text>,
        )
      }
    }

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
        {items}
      </Box>
    )
  })

  // Bottom right of the prompt: model · effort, after any mode labels; both
  // redder the higher the model and the deeper the effort.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const hud = await read($, hudAtom)
    if (!hud.model) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const beneath = await next(e)
    const modelLevel = modelHeat(hud.model)
    const effortLevel = hud.effort ? LEVELS.indexOf(hud.effort) : -1
    return (
      <Box flexDirection="row">
        {e.props.modes.length > 0 ? beneath : null}
        {e.props.modes.length > 0 ? <Text dimColor> · </Text> : null}
        <Text wrap="truncate-end">
          <Text color={modelLevel === undefined ? 'claude' : HEAT[modelLevel]} bold={(modelLevel ?? 0) >= 3}>
            {hud.model}
          </Text>
          <Text dimColor> · effort </Text>
          {hud.effort ? (
            <Text color={effortLevel < 0 ? 'claude' : HEAT[effortLevel]} bold={effortLevel >= 3}>
              {hud.effort}
            </Text>
          ) : (
            <Text dimColor>default</Text>
          )}
        </Text>
      </Box>
    )
  })
}

function toLimit(l: { kind: string; percentUsed: number; resetsAt?: string }): Limit {
  return l.resetsAt ? { kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt } : { kind: l.kind, percentUsed: l.percentUsed }
}
