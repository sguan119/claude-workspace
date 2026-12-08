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

function seed(on: Parameters<TestBody>[1]) {
  on('state.get', (_, e) => ({ value: { value: SEEDED[e.key], version: 1 } }))
}

test('above the prompt: each quota window with its percent and reset', async ($, on) => {
  seed(on)
  const ui = await $.ui.mount({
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
  })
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
  expect(await ui.find({ type: 'Text', text: /额度|5小时|7天/ })).toBeUndefined()
  await ui.unmount()
})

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

test('above the prompt: context left, branch and worktree', async ($, on) => {
  const state = { ...SEEDED, contextLeft: 72, place: { branch: 'feat/hud', worktree: 'wt-hud' } }
  on('state.get', (_, e) => ({ value: { value: state[e.key as keyof typeof state], version: 1 } }))
  const ui = await $.ui.mount(ABOVE_PROMPT)
  expect((await ui.find({ type: 'Text', text: /context/ }))?.text).toBe('context 72% left')
  expect((await ui.find({ type: 'Text', text: /⎇/ }))?.text).toBe('⎇ feat/hud · worktree wt-hud')
  await ui.unmount()
})

test('above the prompt: a plain branch, and no git outside a repository', async ($, on) => {
  let place: unknown = { branch: 'main', worktree: null }
  on('state.get', (_, e) => ({
    value: { value: e.key === 'place' ? place : e.key === 'contextLeft' ? 40 : SEEDED[e.key], version: 1 },
  }))
  const inRepo = await $.ui.mount(ABOVE_PROMPT)
  expect((await inRepo.find({ type: 'Text', text: /⎇/ }))?.text).toBe('⎇ main')
  await inRepo.unmount()

  place = null
  const outside = await $.ui.mount(ABOVE_PROMPT)
  expect((await outside.find({ type: 'Text', text: /no git/ }))?.text).toBe('no git')
  await outside.unmount()
})

test('bottom right: model and effort after the mode labels', async ($, on) => {
  seed(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>focus</Text>
  })
  const ui = await $.ui.mount({
    plugin: 'sguan-workspace',
    surface: 'terminal',
    component: 'SessionMode',
    props: { modes: ['focus'] },
  })
  expect((await ui.find({ type: 'Text', text: /^focus$/ }))?.text).toBe('focus')
  expect((await ui.find({ type: 'Text', text: /Opus/ }))?.text).toBe('Opus 5.5 · effort high')
  await ui.unmount()
})
