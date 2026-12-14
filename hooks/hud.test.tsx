import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const SEEDED: Record<string, unknown> = {
  quota: {
    limits: [
      { kind: 'five_hour', percentUsed: 62, resetsAt: '2026-11-21T12:00:00Z' },
      { kind: 'seven_day', percentUsed: 23.5, resetsAt: '2026-11-23T12:00:00Z' },
    ],
    isStale: false,
  },
  hud: { model: 'Opus 5.5', effort: 'high' },
  now: Date.parse('2026-11-20T09:47:00Z'),
}

function seed(on: Parameters<TestBody>[1], extra: Record<string, unknown> = {}) {
  const state = { ...SEEDED, ...extra }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
}

const ABOVE_PROMPT = {
  plugin: 'sguan-workspace',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const STATUS_LINE = {
  plugin: 'sguan-workspace',
  surface: 'terminal',
  component: 'StatusLine',
  props: { text: null, isManaged: false, isWorking: false, maxRows: 5, columns: 120 },
} as const

const SESSION_MODE = {
  plugin: 'sguan-workspace',
  surface: 'terminal',
  component: 'SessionMode',
  props: { modes: [] },
} as const

test('above the prompt: each quota window with its percent and reset', async ($, on) => {
  seed(on)
  const ui = await $.ui.mount(ABOVE_PROMPT)
  const hhmm = (iso: string) => {
    const at = new Date(iso)
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  }
  // The 5-hour window shows the time alone, even on another day.
  expect((await ui.find({ type: 'Text', text: /62%/ }))?.text).toBe(
    `██████░░░░ 62% ${hhmm('2026-11-21T12:00:00Z')}`,
  )
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date('2026-11-23T12:00:00Z').getDay()]
  expect((await ui.find({ type: 'Text', text: /23\.5%/ }))?.text).toBe(
    `██░░░░░░░░ 23.5% ${day} ${hhmm('2026-11-23T12:00:00Z')}`,
  )
  await ui.unmount()
})

test('under the prompt: context left of a budget that is 40% of the window', async ($, on) => {
  seed(on, { context: { tokens: 12_300, window: 100_000 } })
  const small = await $.ui.mount(STATUS_LINE)
  expect((await small.find({ type: 'Text', text: /^context/ }))?.text).toBe('context 28k left')
  await small.unmount()
})

test('under the prompt: a 1M window gives a 400k budget', async ($, on) => {
  seed(on, { context: { tokens: 30_000, window: 1_000_000 } })
  const ui = await $.ui.mount(STATUS_LINE)
  expect((await ui.find({ type: 'Text', text: /^context/ }))?.text).toBe('context 370k left')
  await ui.unmount()
})

test('under the prompt: over the budget says how far, in red', async ($, on) => {
  seed(on, { context: { tokens: 52_000, window: 100_000 } })
  const ui = await $.ui.mount(STATUS_LINE)
  expect((await ui.find({ type: 'Text', text: /^context/ }))?.text).toBe('context 12k over')
  expect((await ui.find({ type: 'Text', text: /^12k$/ }))?.props.color).toBe('error')
  await ui.unmount()
})

test('under the prompt: a linked worktree names itself', async ($, on) => {
  seed(on, { workdir: { folder: 'wt-hud', branch: 'feat/hud', isWorktree: true } })
  const ui = await $.ui.mount(STATUS_LINE)
  expect((await ui.find({ type: 'Text', text: /⎇/ }))?.text).toBe('⎇ feat/hud · worktree wt-hud')
  await ui.unmount()
})

test('under the prompt: the main checkout names its folder, and no git outside a repository', async ($, on) => {
  let workdir: unknown = { folder: 'claude-workspace', branch: 'main', isWorktree: false }
  on('state.get', (_, e) => ({ value: { value: e.key === 'workdir' ? workdir : SEEDED[e.key], version: 1 } }))
  const inRepo = await $.ui.mount(STATUS_LINE)
  expect((await inRepo.find({ type: 'Text', text: /⎇/ }))?.text).toBe('⎇ main · claude-workspace')
  await inRepo.unmount()

  workdir = { folder: 'cursor_project', branch: null, isWorktree: false }
  const outside = await $.ui.mount(STATUS_LINE)
  expect((await outside.find({ type: 'Text', text: /no git/ }))?.text).toBe('cursor_project · no git')
  await outside.unmount()
})

test('under the prompt: what is drawn beneath keeps its row, ours under it', async ($, on) => {
  seed(on, { context: { tokens: 12_300, window: 100_000 } })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>my line</Text>
  })
  const ui = await $.ui.mount(STATUS_LINE)
  expect((await ui.find({ type: 'Text', text: /^my line$/ }))?.text).toBe('my line')
  expect((await ui.find({ type: 'Text', text: /^context/ }))?.text).toBe('context 28k left')
  await ui.unmount()
})

test('above the prompt: only the quota windows', async ($, on) => {
  seed(on, {
    context: { tokens: 12_300, window: 100_000 },
    workdir: { folder: 'wt-hud', branch: 'feat/hud', isWorktree: true },
  })
  const ui = await $.ui.mount(ABOVE_PROMPT)
  expect(await ui.find({ type: 'Text', text: /context|⎇/ })).toBeUndefined()
  expect(await ui.findAll({ type: 'Text', text: /%/ })).not.toHaveLength(0)
  await ui.unmount()
})

test('bottom right: model and effort after the mode labels', async ($, on) => {
  seed(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>focus</Text>
  })
  const ui = await $.ui.mount({ ...SESSION_MODE, props: { modes: ['focus'] } })
  expect((await ui.find({ type: 'Text', text: /^focus$/ }))?.text).toBe('focus')
  expect((await ui.find({ type: 'Text', text: /Opus/ }))?.text).toBe('Opus 5.5 · effort high')
  await ui.unmount()
})

test('bottom right: the higher the model and the deeper the effort, the redder', async ($, on) => {
  let hud = { model: 'Haiku 4.5', effort: 'low' }
  on('state.get', (_, e) => ({ value: { value: e.key === 'hud' ? hud : SEEDED[e.key], version: 1 } }))

  const cool = await $.ui.mount(SESSION_MODE)
  const coolModel = (await cool.find({ type: 'Text', text: /^Haiku 4\.5$/ }))?.props.color
  const coolEffort = (await cool.find({ type: 'Text', text: /^low$/ }))?.props.color
  await cool.unmount()

  hud = { model: 'Fable 5.2', effort: 'max' }
  const hot = await $.ui.mount(SESSION_MODE)
  const hotModel = (await hot.find({ type: 'Text', text: /^Fable 5\.2$/ }))?.props.color
  const hotEffort = (await hot.find({ type: 'Text', text: /^max$/ }))?.props.color
  await hot.unmount()

  expect(coolModel).toBe('#8fb573')
  expect(coolEffort).toBe('#8fb573')
  expect(hotModel).toBe('#ff2a2a')
  expect(hotEffort).toBe('#ff2a2a')
})
