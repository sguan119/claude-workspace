/** One rate-limit window as last reported. */
export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

/**
 * The quota band's data: `null` before any reading this session;
 * `isStale` when the windows come from an earlier session's last reading.
 */
export type Quota = { limits: Limit[]; isStale: boolean } | null

/** What the prompt footer's right side shows. */
export type Hud = { model: string; effort: string | null }

/** The working copy: its branch (or short revision), and its name when it is a linked worktree. */
export type Place = { branch: string; worktree: string | null } | null

declare module 'claude-code' {
  interface PluginState {
    'sguan-workspace': {
      quota: Quota
      hud: Hud
      /** Percent of the context window still free; `null` before the first reading. */
      contextLeft: number | null
      /** `null` outside a repository. */
      place: Place
      /** Wall clock, in ms, rounded to the minute: drives the reset countdown. */
      now: number
    }
  }
}
