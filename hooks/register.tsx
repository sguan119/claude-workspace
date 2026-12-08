import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Hud, Limit, Place, Quota } from '../types'

const quotaAtom = atom({ plugin: 'sguan-workspace', key: 'quota' } as const, null as Quota)
const hudAtom = atom({ plugin: 'sguan-workspace', key: 'hud' } as const, { model: '', effort: null } as Hud)
const nowAtom = atom({ plugin: 'sguan-workspace', key: 'now' } as const, 0)
const contextLeftAtom = atom({ plugin: 'sguan-workspace', key: 'contextLeft' } as const, null as number | null)
const placeAtom = atom({ plugin: 'sguan-workspace', key: 'place' } as const, null as Place)

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const MINUTE = 60_000

/** `claude-opus-5-5[1m]` → `Opus 5.5 1M`; anything else is shown as given. */
function prettyModel(raw: string): string {
  const m = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(raw)
  const name = m?.[1]
  if (!m || !name) return raw
  const family = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
  const version = m[3] ? `${m[2]}.${m[3]}` : m[2]
  return `${family} ${version}${/\[1m\]/i.test(raw) ? ' 1M' : ''}`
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

function effortColor(effort: string): string {
  switch (effort) {
    case 'low':
      return 'subtle'
    case 'medium':
      return 'suggestion'
    case 'high':
      return 'warning'
    default:
      return 'claude'
  }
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

async function setContextLeft($: EngineInterface, percentUsed: number | undefined): Promise<void> {
  const left = percentUsed === undefined ? null : Math.max(0, 100 - percentUsed)
  if ((await read($, contextLeftAtom)) !== left) await update($, contextLeftAtom, () => left)
}

async function pollContext($: EngineInterface): Promise<void> {
  const { context } = await $.session.usage()
  await setContextLeft($, context.percent)
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return norm(a) === norm(b)
}

async function pollPlace($: EngineInterface): Promise<void> {
  const copy = await $.vcs.detect({ path: '.' })
  const place: Place = copy
    ? {
        branch: copy.branch ?? copy.revision?.slice(0, 7) ?? 'detached',
        worktree:
          copy.mainRoot && !samePath(copy.root, copy.mainRoot)
            ? (copy.root.split(/[\\/]/).filter(Boolean).pop() ?? copy.root)
            : null,
      }
    : null
  const cur = await read($, placeAtom)
  if (cur?.branch === place?.branch && cur?.worktree === place?.worktree) return
  await update($, placeAtom, () => place)
}

export const register: Register = on => {
  lastSessionModel = ''

  on('session.start', async ($, e, next) => {
    const result = await next(e)

    await pollModel($)
    const hud = await read($, hudAtom)
    if (hud.effort === null) await setHud($, { effort: await configuredEffort($) })

    const usage = await $.session.usage()
    await setContextLeft($, usage.context.percent)
    await pollPlace($).catch(() => {})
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
      void pollPlace($).catch(() => {})
    })

    return result
  })

  on('turn.complete', async ($, e, next) => {
    await pollPlace($).catch(() => {})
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
    await setContextLeft($, e.context.percent)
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

  // Above the prompt: the quota windows.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const quota = await read($, quotaAtom)
    const now = await read($, nowAtom)
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.props.bodyColumns

    const barWidth = columns >= 70 ? 10 : 6
    const contextLeft = await read($, contextLeftAtom)
    const place = await read($, placeAtom)

    const contextColor = contextLeft === null ? 'subtle' : pctColor(100 - contextLeft)
    const contextItem = (
      <Text key="context" wrap="truncate-end">
        <Text dimColor>context </Text>
        <Text color={contextColor} bold>
          {contextLeft === null ? '--%' : `${contextLeft}%`}
        </Text>
        <Text dimColor> left</Text>
      </Text>
    )
    const placeItem = place ? (
      <Text key="place" wrap="truncate-end">
        <Text color="suggestion">⎇ {place.branch}</Text>
        {place.worktree ? <Text dimColor> · worktree {place.worktree}</Text> : null}
      </Text>
    ) : (
      <Text key="place" dimColor>
        no git
      </Text>
    )

    // No reading yet: an empty bar until the first reply reports one.
    if (quota === null) {
      return (
        <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
          {contextItem}
          {placeItem}
          <Text key="empty" dimColor>
            {'░'.repeat(barWidth)} --%
          </Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
        {contextItem}
        {placeItem}
        {quota.limits.map(limit => {
          const pct = Math.max(0, limit.percentUsed)
          const filled = Math.min(barWidth, Math.round((pct / 100) * barWidth))
          const color = quota.isStale ? 'subtle' : pctColor(pct)
          return (
            <Text key={limit.kind} wrap="truncate-end">
              <Text color={color}>{'█'.repeat(filled)}</Text>
              <Text dimColor>{'░'.repeat(barWidth - filled)} </Text>
              <Text color={color} bold>
                {formatPct(pct)}
              </Text>
              <Text dimColor>{untilLabel(limit.kind, limit.resetsAt, now)}</Text>
            </Text>
          )
        })}
      </Box>
    )
  })

  // Bottom right of the prompt: model · effort, after any mode labels.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const hud = await read($, hudAtom)
    if (!hud.model) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const beneath = await next(e)
    return (
      <Box flexDirection="row">
        {e.props.modes.length > 0 ? beneath : null}
        {e.props.modes.length > 0 ? <Text dimColor> · </Text> : null}
        <Text wrap="truncate-end">
          <Text color="claude">{hud.model}</Text>
          <Text dimColor> · effort </Text>
          {hud.effort ? (
            <Text color={effortColor(hud.effort)} bold>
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

function formatPct(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`
}
