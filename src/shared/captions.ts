// Captions are not stored as fixed lines. Each media file has a transcript (every spoken word
// with its time in the SOURCE file), and the captions on the timeline are worked out from the
// clips: cut or move a clip and its captions follow. Pure functions, used by preview and export.
// Hand adjustments live on the words too (see Word in project.ts): b = a caption starts here,
// j = stays with the word before, h = the caption ends exactly where this word ends.
import { clipEnd, localAtOffset, Project, sourceOffset } from './project'

export interface CueWord {
  ts: number // start on the timeline
  te: number // end on the timeline
  w: string
  mediaId: string // where the word lives in the project (for editing it)
  index: number
}
export interface Cue {
  start: number
  end: number
  words: CueWord[]
  clip: string // the clip these words are spoken in
}

const SENTENCE_END = /[.!?]["')\]]?$/
// Words a caption should not end on ("…is actually a" / "very rare bird" reads badly): they start the next one instead.
const WEAK_END = new Set(
  'a an the of to and or but so in on at by for with from is are was were be it its this that these those my our your his her their very not no as if than then when which who'.split(' ')
)

export type TimelineWord = CueWord & { clip: string; b?: 1; j?: 1; h?: 1 }

// Every spoken word that is on the timeline (on audio tracks that are not muted), in order, with the clip it came from.
export function timelineWords(p: Project): TimelineWord[] {
  const transcripts = p.transcripts || {}
  const audio = new Set(p.tracks.filter((t) => t.kind === 'audio' && !t.muted).map((t) => t.id))
  const all: TimelineWord[] = []
  for (const c of p.clips) {
    // (a clip that plays backwards says nothing that can be read: it has no captions)
    if (!audio.has(c.trackId) || c.off || c.reverse) continue
    const tr = transcripts[c.mediaId]
    if (!tr) continue
    // (a sped-up or slowed clip: its words come closer together or further apart, also when the speed changes on the way)
    const from = c.in
    const to = c.in + sourceOffset(c, c.duration)
    tr.words.forEach((word, index) => {
      if (!word.w) return // removed from the captions
      const mid = (word.s + word.e) / 2
      if (mid < from || mid >= to) return
      const out: TimelineWord = {
        ts: Math.max(c.start, c.start + localAtOffset(c, word.s - c.in)),
        te: Math.min(clipEnd(c), c.start + localAtOffset(c, word.e - c.in)),
        w: word.w,
        mediaId: c.mediaId,
        index,
        clip: c.id
      }
      if (word.b) out.b = 1
      if (word.j) out.j = 1
      if (word.h) out.h = 1
      all.push(out)
    })
  }
  all.sort((a, b) => a.ts - b.ts)
  return all
}

export function captionCues(p: Project): Cue[] {
  const style = p.captions?.style
  const maxChars = Math.max(1, style?.maxChars ?? 30)
  const all = timelineWords(p)

  const cues: Cue[] = []
  const fixedEnd: boolean[] = []
  let cur: TimelineWord[] = []
  let chars = 0
  const flush = () => {
    if (!cur.length) return
    cues.push({ start: cur[0].ts, end: cur[cur.length - 1].te, clip: cur[0].clip, words: cur.map(({ clip: _c, b: _b, j: _j, h: _h, ...w }) => w) })
    fixedEnd.push(!!cur[cur.length - 1].h)
    cur = []
    chars = 0
  }
  for (const w of all) {
    const prev = cur[cur.length - 1]
    if (prev) {
      const tooLong = chars + 1 + w.w.length > maxChars
      const pause = w.ts - prev.te > 0.7
      const cut = w.clip !== prev.clip
      if (cut || w.b) flush()
      else if (w.j) {
        /* joined by hand: stays in this caption */
      } else if (pause || SENTENCE_END.test(prev.w)) flush()
      else if (tooLong) {
        // don't leave a small joining word dangling at the end of the caption
        const carry = cur.length > 1 && !prev.b && !prev.j && WEAK_END.has(prev.w.toLowerCase().replace(/[^a-z']/g, '')) ? cur.pop()! : null
        if (carry) chars -= carry.w.length + 1
        flush()
        if (carry) {
          cur.push(carry)
          chars = carry.w.length
        }
      }
    }
    cur.push(w)
    chars += (chars ? 1 : 0) + w.w.length
  }
  flush()

  // keep a caption up through short gaps so it does not flicker, but never into the next one.
  // A caption whose end was set by hand ends exactly there.
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1]
    if (fixedEnd[i]) {
      if (next) cues[i].end = Math.min(cues[i].end, next.start)
      continue
    }
    const linger = cues[i].end + 0.35
    cues[i].end = next ? Math.min(Math.max(cues[i].end, Math.min(linger, next.start)), next.start) : linger
    if (next && next.start - cues[i].end < 0.25) cues[i].end = next.start
  }
  return cues
}

export function cueAt(cues: Cue[], t: number): Cue | undefined {
  return cues.find((c) => t >= c.start && t < c.end)
}

// Which word is being spoken at time t (the last one that has started).
export function activeWord(cue: Cue, t: number): number {
  let active = 0
  cue.words.forEach((w, i) => {
    if (t >= w.ts) active = i
  })
  return active
}
