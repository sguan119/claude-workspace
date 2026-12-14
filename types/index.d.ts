/** One rate-limit window as last reported. */
export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

/**
 * The quota band's data: `null` before any reading this session;
 * `isStale` when the windows come from an earlier session's last reading.
 */
export type Quota = { limits: Limit[]; isStale: boolean } | null

/** What the prompt footer's right side shows. */
export type Hud = { model: string; effort: string | null }

/**
 * Where the session works: the working copy's folder name (the session
 * folder's outside a repository), its branch or short revision (`null`
 * outside a repository), and whether it is a linked worktree.
 */
export type Workdir = { folder: string; branch: string | null; isWorktree: boolean } | null

declare module 'claude-code' {
  interface PluginState {
    'sguan-workspace': {
      quota: Quota
      hud: Hud
      /**
       * Input tokens the last response was answered over, and the model's
       * context window; `null` before the first reading.
       */
      context: { tokens: number; window: number } | null
      workdir: Workdir
      /** Wall clock, in ms, rounded to the minute: drives the reset countdown. */
      now: number
    }
  }
}
