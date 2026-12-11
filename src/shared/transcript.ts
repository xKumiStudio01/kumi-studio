// Editing by transcript. The spoken words on the timeline are laid out as a row of tokens
// (words, and the pauses between them). Every token stands for a stretch of the timeline, so
// "delete these words" becomes "remove these stretches and close the gap". Pure functions.
import { clipEnd, Project, sourceAt } from './project'
import { timelineWords } from './captions'

export const PAUSE_MIN = 0.5 // a gap between words this long (seconds) shows up as a pause
export const DEFAULT_FILLERS = ['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'ah', 'hmm', 'mm']

export interface Token {
  kind: 'word' | 'pause'
  start: number // the stretch of the timeline this token stands for: removing the token removes [start, end)
  end: number
  at: number // where the word itself begins (for jumping to it)
  w: string // the word; '' for a pause
  clip: string
  mediaId?: string
  index?: number // the word's place in its media file's transcript
  quiet?: boolean // pause only: true = silence, false = there is sound but no words (music, action)
}
export interface Range {
  start: number
  end: number
}

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']+/g, '')

export function scriptTokens(p: Project): Token[] {
  const words = timelineWords(p)
  const clips = new Map(p.clips.map((c) => [c.id, c]))
  const tokens: Token[] = []
  // words clip by clip, in timeline order
  let i = 0
  while (i < words.length) {
    const clip = clips.get(words[i].clip)!
    let j = i
    while (j < words.length && words[j].clip === clip.id) j++
    const ws = words.slice(i, j)
    i = j
    const cs = clip.start
    const ce = clipEnd(clip)
    const quietRuns = p.transcripts?.[clip.mediaId]?.quiet
    const pause = (start: number, end: number) => {
      let quiet = true
      if (quietRuns) {
        const a = sourceAt(clip, start)
        const b = sourceAt(clip, end)
        let overlap = 0
        for (const [qa, qb] of quietRuns) overlap += Math.max(0, Math.min(b, qb) - Math.max(a, qa))
        quiet = overlap >= (b - a) * 0.6
      }
      tokens.push({ kind: 'pause', start, end, at: start, w: '', clip: clip.id, quiet })
    }
    let wordStart = cs
    ws.forEach((w, k) => {
      // the gap before this word
      const prevEnd = k === 0 ? cs : ws[k - 1].te
      const gap = Math.max(0, w.ts - prevEnd)
      if (gap >= PAUSE_MIN) {
        const pad = Math.min(0.12, gap / 4)
        const from = k === 0 ? cs : prevEnd + pad
        if (k > 0) tokens[tokens.length - 1].end = from
        pause(from, w.ts - pad)
        wordStart = w.ts - pad
      } else {
        wordStart = w.ts - Math.min(0.04, gap / 2)
        if (k > 0) tokens[tokens.length - 1].end = wordStart
      }
      tokens.push({ kind: 'word', start: wordStart, end: w.te, at: w.ts, w: w.w, clip: clip.id, mediaId: w.mediaId, index: w.index })
    })
    // after the last word of the clip
    const last = tokens[tokens.length - 1]
    const tail = Math.max(0, ce - ws[ws.length - 1].te)
    if (tail >= PAUSE_MIN) {
      const pad = Math.min(0.12, tail / 4)
      last.end = ws[ws.length - 1].te + pad
      pause(last.end, ce)
    } else last.end = Math.min(ce, ws[ws.length - 1].te + Math.min(0.04, tail / 2))
  }
  return tokens
}

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start)
  const out: Range[] = []
  for (const r of sorted) {
    const prev = out[out.length - 1]
    if (prev && r.start <= prev.end + 1e-6) prev.end = Math.max(prev.end, r.end)
    else out.push({ ...r })
  }
  return out
}

// The stretch of timeline that tokens from..to (inclusive) stand for.
export function tokenRange(tokens: Token[], from: number, to: number): Range | null {
  const a = Math.max(0, Math.min(from, to))
  const b = Math.min(tokens.length - 1, Math.max(from, to))
  if (!tokens[a] || !tokens[b]) return null
  return { start: tokens[a].start, end: tokens[b].end }
}

export function isFiller(word: string, list: string[] = DEFAULT_FILLERS): boolean {
  const w = norm(word)
  return !!w && list.some((f) => norm(f) === w)
}

// Filler words ("um", "uh" ...) as stretches to remove. A list entry of several words ("you know") matches the phrase.
export function fillerRanges(tokens: Token[], list: string[] = DEFAULT_FILLERS): { ranges: Range[]; found: string[] } {
  const phrases = list.map((f) => f.trim().split(/\s+/).map(norm).filter(Boolean)).filter((f) => f.length)
  const words = tokens.map((t, i) => ({ t, i })).filter((x) => x.t.kind === 'word')
  const ranges: Range[] = []
  const found: string[] = []
  for (let k = 0; k < words.length; k++) {
    const hit = phrases.find((ph) => ph.every((token, j) => words[k + j] && norm(words[k + j].t.w) === token && words[k + j].t.clip === words[k].t.clip))
    if (!hit) continue
    const lastWord = words[k + hit.length - 1]
    ranges.push({ start: words[k].t.start, end: lastWord.t.end })
    found.push(words.slice(k, k + hit.length).map((x) => x.t.w).join(' '))
    k += hit.length - 1
  }
  return { ranges: mergeRanges(ranges), found }
}

// Silent pauses longer than `longerThan` seconds, as the stretches to remove so that about `leave` seconds stay.
export function pauseRanges(tokens: Token[], longerThan = 0.75, leave = 0.35): { ranges: Range[]; saved: number } {
  const ranges: Range[] = []
  tokens.forEach((t, i) => {
    if (t.kind !== 'pause' || !t.quiet) return
    // the whole silence, including the breathing room that belongs to the words on either side
    const before = tokens[i - 1]?.clip === t.clip ? Math.min(0.12, (t.end - t.start) / 2) : 0
    const after = tokens[i + 1]?.clip === t.clip ? Math.min(0.12, (t.end - t.start) / 2) : 0
    const whole = t.end - t.start + before + after
    if (whole <= longerThan) return
    const cut = Math.min(whole - leave, t.end - t.start)
    if (cut <= 0.04) return
    // at the very start or end of a clip, take it from the outside edge; otherwise from the middle
    const start = !before ? t.start : !after ? t.end - cut : (t.start + t.end) / 2 - cut / 2
    ranges.push({ start, end: start + cut })
  })
  const merged = mergeRanges(ranges)
  return { ranges: merged, saved: merged.reduce((n, r) => n + r.end - r.start, 0) }
}

// Find a phrase in the transcript (ignores capitals and punctuation). Returns the token spans that say it.
export function findPhrase(tokens: Token[], text: string): { from: number; to: number }[] {
  const want = text.trim().split(/\s+/).map(norm).filter(Boolean)
  if (!want.length) return []
  const words = tokens.map((t, i) => ({ t, i })).filter((x) => x.t.kind === 'word')
  const out: { from: number; to: number }[] = []
  for (let k = 0; k + want.length <= words.length; k++) {
    if (!want.every((token, j) => norm(words[k + j].t.w) === token)) continue
    out.push({ from: words[k].i, to: words[k + want.length - 1].i })
    k += want.length - 1
  }
  return out
}
