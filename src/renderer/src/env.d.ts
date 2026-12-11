import type { Api } from '../../preload/index'

declare global {
  interface Window {
    api: Api
    __vedit: {
      getState: () => unknown
      soundKit: { TrackChain: typeof import('./mixer-audio').TrackChain; loadCompressor: typeof import('./mixer-audio').loadCompressor }
      motionMs: (id: string) => number | null
      run: (name: string, args?: unknown) => unknown
      safeRun: (name: string, args?: unknown) => Promise<{ ok: boolean; result?: unknown; error?: string }>
      activity: (kind: 'ai' | 'action' | 'note', text: string) => void
      agent: (a: import('../../preload/index').AgentState) => void
      ask: (q: { id: string; text: string; options: string[] }) => void
      status: (text: string) => void
      listening: (on: boolean) => void
      notesSent: (ids: string[]) => void
      notesBack: (ids: string[]) => void
      usage: (u: { calls: number; textTokens: number; imageTokens: number; images: number }) => void
      frame: (time: number | null, max: number) => Promise<{ time: number; dataUrl: string | null }>
    }
  }
}

export {}
