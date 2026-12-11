// Sound: decibels, the volume line on audio clips, and ducking (music that drops while somebody
// speaks). Pure functions shared by the timeline, the Clip tab, the commands and the export.
//
// A clip's volume is stored as a plain gain (1 = unchanged, 2 = twice the signal = +6 dB), and a
// volume that changes over time is ordinary keyframes (clip.keys.volume). Ducking only WRITES
// those keyframes, so everything it does can be seen and changed by hand afterwards.
import { Clip, clipEnd, Key, localAtOffset, Project, sourceOffset } from './project'

export const MAX_GAIN = 4 // +12 dB
export const toDb = (gain: number): number => (gain > 0 ? 20 * Math.log10(gain) : -Infinity)
export const fromDb = (db: number): number => (db <= -100 ? 0 : Math.pow(10, db / 20))
// "+3.0 dB", "0.0 dB", "-12.5 dB", "silent"
export function dbLabel(gain: number): string {
  if (!(gain > 0.0011)) return 'silent'
  const d = Math.round(toDb(gain) * 10) / 10
  return `${d > 0 ? '+' : ''}${(d === 0 ? 0 : d).toFixed(1)} dB`
}

// ---- the volume line on a clip: 0 = the top of the clip, 1 = the bottom ----
export const LINE_TOP_DB = 12
export const LINE_BOTTOM_DB = -36 // the very bottom of the clip is silence
export function gainToY(gain: number): number {
  if (!(gain > 0.0011)) return 1
  const d = Math.max(LINE_BOTTOM_DB, Math.min(LINE_TOP_DB, toDb(gain)))
  return (LINE_TOP_DB - d) / (LINE_TOP_DB - LINE_BOTTOM_DB)
}
export function yToGain(y: number): number {
  const u = Math.max(0, Math.min(1, y))
  if (u >= 0.985) return 0
  return Math.min(MAX_GAIN, fromDb(LINE_TOP_DB - u * (LINE_TOP_DB - LINE_BOTTOM_DB)))
}

// ---- loudness ----
export interface Loudness {
  lufs: number | null // how loud it is overall (the number streaming services go by); null = silence
  peak: number | null // the highest peak, dB below full scale (0 = touching the ceiling)
  range?: number // how much the loudness moves about (LU)
  sides?: [number | null, number | null] // the average level of the left and the right side, in dB (null = silent)
}
// What the usual places ask for.
export const LOUDNESS_TARGETS: { lufs: number; name: string }[] = [
  { lufs: -14, name: '-14 (Reels, Shorts, TikTok, YouTube)' },
  { lufs: -16, name: '-16 (podcasts, phones)' },
  { lufs: -23, name: '-23 (TV broadcast)' }
]

// ---- ducking ----
export interface DuckSettings {
  amount: number // how far the music drops, in dB (-12 = to about a quarter)
  fade: number // seconds it takes to drop and to come back
  gap: number // pauses in the talking shorter than this stay ducked (seconds)
  under?: string[] // the tracks the voice is on; missing = worked out (see speechRanges)
}
export const DEFAULT_DUCK: DuckSettings = { amount: -12, fade: 0.4, gap: 1 }
export function cleanDuck(s: Partial<DuckSettings> | undefined): DuckSettings {
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)
  const out: DuckSettings = { amount: num(s?.amount, -60, 0, DEFAULT_DUCK.amount), fade: num(s?.fade, 0.02, 5, DEFAULT_DUCK.fade), gap: num(s?.gap, 0, 10, DEFAULT_DUCK.gap) }
  if (Array.isArray(s?.under) && s!.under.length) out.under = s!.under.map(String)
  return out
}

export interface TimeRange {
  start: number
  end: number
}
// Where somebody is talking on the timeline, for ducking the clips in `music` under it.
// The voice is every other audio clip that is not on a muted track (or only the tracks in `under`).
// A clip with a transcript counts only while its words are spoken; one without counts for its
// whole length. Left to work it out itself, it uses the transcribed clips alone when there are
// any, so sound effects without words do not push the music down.
export function speechRanges(p: Project, music: Set<string>, s: DuckSettings): { ranges: TimeRange[]; from: 'words' | 'clips' | 'none'; clips: number } {
  const audio = new Set(p.tracks.filter((t) => t.kind === 'audio' && !t.muted).map((t) => t.id))
  const musicTracks = new Set(p.clips.filter((c) => music.has(c.id)).map((c) => c.trackId))
  const picked = s.under?.length ? new Set(s.under) : null
  const voice = p.clips.filter((c) => audio.has(c.trackId) && !music.has(c.id) && !c.freeze && !c.off && (picked ? picked.has(c.trackId) : !musicTracks.has(c.trackId)))
  const transcripts = p.transcripts || {}
  // (a clip that plays backwards: its words are not where the transcript has them, so it counts as one stretch of sound)
  const spoken = voice.filter((c) => !c.reverse && transcripts[c.mediaId]?.words.length)
  const use = picked ? voice : spoken.length ? spoken : voice
  const spans: TimeRange[] = []
  const PAD = 0.12
  for (const c of use) {
    const words = c.reverse ? undefined : transcripts[c.mediaId]?.words
    if (!words?.length) {
      spans.push({ start: c.start, end: clipEnd(c) })
      continue
    }
    const to = c.in + sourceOffset(c, c.duration)
    for (const w of words) {
      if (w.e <= c.in || w.s >= to) continue
      spans.push({ start: Math.max(c.start, c.start + localAtOffset(c, w.s - c.in) - PAD), end: Math.min(clipEnd(c), c.start + localAtOffset(c, w.e - c.in) + PAD) })
    }
  }
  spans.sort((a, b) => a.start - b.start)
  // the music needs room to come up and go down again, so shorter pauses stay ducked
  const join = Math.max(s.gap, 2 * s.fade + 0.05)
  const ranges: TimeRange[] = []
  for (const r of spans) {
    const last = ranges[ranges.length - 1]
    if (last && r.start - last.end < join) last.end = Math.max(last.end, r.end)
    else ranges.push({ ...r })
  }
  return { ranges, from: !use.length ? 'none' : use.some((c) => transcripts[c.mediaId]?.words.length) ? 'words' : 'clips', clips: use.length }
}

// The volume keyframes that duck one clip under those stretches of talking: it is down by the
// time the talking starts and comes back up once it is over.
export function duckKeys(c: Clip, ranges: TimeRange[], s: DuckSettings): Key[] {
  const high = c.volume
  const low = Math.round(c.volume * fromDb(s.amount) * 10000) / 10000
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  const keys: Key[] = []
  const put = (t: number, v: number, ease?: Key['ease']) => {
    const at = r3(Math.max(0, Math.min(c.duration, t)))
    const same = keys.find((k) => Math.abs(k.t - at) < 0.002)
    if (same) {
      same.v = Math.min(same.v, v) // two things want this moment: the quieter one wins
      if (ease) same.ease = ease
    } else keys.push(ease ? { t: at, v, ease } : { t: at, v })
  }
  for (const r of ranges) {
    const a = r.start - c.start
    const b = r.end - c.start
    if (b <= 0 || a >= c.duration) continue
    if (a - s.fade > 0) put(a - s.fade, high, 'inout')
    put(Math.max(0, a), low)
    if (b < c.duration) {
      put(b, low, 'inout')
      if (b + s.fade <= c.duration) put(b + s.fade, high)
      else put(c.duration, low + (high - low) * ((c.duration - b) / s.fade))
    } else put(c.duration, low)
  }
  return keys.sort((x, y) => x.t - y.t)
}

// Duck these clips (settings), or take the ducking off again (null). Returns the new project and
// what the voice was taken from.
export function withDuck(p: Project, ids: Set<string>, settings: DuckSettings | null): { project: Project; ranges: TimeRange[]; from: 'words' | 'clips' | 'none'; keys: number } {
  if (!settings) {
    const clips = p.clips.map((c) => {
      if (!ids.has(c.id) || !c.duck) return c
      const next = { ...c }
      delete next.duck
      if (next.keys?.volume) {
        const keys = { ...next.keys }
        delete keys.volume
        if (Object.keys(keys).length) next.keys = keys
        else delete next.keys
      }
      return next
    })
    return { project: { ...p, clips }, ranges: [], from: 'none', keys: 0 }
  }
  const s = cleanDuck(settings)
  const found = speechRanges(p, ids, s)
  let count = 0
  const clips = p.clips.map((c) => {
    if (!ids.has(c.id)) return c
    const keys = duckKeys(c, found.ranges, s)
    count += keys.length
    const next: Clip = { ...c, duck: s }
    const all = { ...(c.keys || {}) }
    if (keys.length) all.volume = keys
    else delete all.volume
    if (Object.keys(all).length) next.keys = all
    else delete next.keys
    return next
  })
  return { project: { ...p, clips }, ranges: found.ranges, from: found.from, keys: count }
}

// ---- left and right: which side of a recording plays from which speaker ----
// For a recording with the microphone on one side only (it plays from one speaker), or with two
// microphones on the two sides. Stored on the sound clip as `channels` (missing = as recorded).
// The preview and the export use the same four numbers, so they sound the same.
export type ClipChannels = 'left' | 'right' | 'mix'
export const CHANNEL_CHOICES: { id: 'stereo' | ClipChannels; name: string; what: string }[] = [
  { id: 'stereo', name: 'As recorded', what: 'Left plays on the left, right on the right: the recording as it is.' },
  { id: 'left', name: 'Left on both', what: 'The left side of the recording plays from both speakers, and its right side is not used. For a microphone that was recorded on the left side only. (Premiere calls this "Fill Right with Left".)' },
  { id: 'right', name: 'Right on both', what: 'The right side of the recording plays from both speakers, and its left side is not used. For a microphone that was recorded on the right side only. (Premiere calls this "Fill Left with Right".)' },
  { id: 'mix', name: 'Both mixed', what: 'The two sides are mixed together and play from both speakers: everything sits in the middle.' }
]
// [left from left, left from right, right from left, right from right]
export function channelMatrix(ch?: ClipChannels | null): [number, number, number, number] {
  return ch === 'left' ? [1, 0, 1, 0] : ch === 'right' ? [0, 1, 0, 1] : ch === 'mix' ? [0.5, 0.5, 0.5, 0.5] : [1, 0, 0, 1]
}
// the same as an ffmpeg filter ('' = as recorded)
export function channelPan(ch?: ClipChannels | null): string {
  if (ch !== 'left' && ch !== 'right' && ch !== 'mix') return ''
  const [ll, rl, lr, rr] = channelMatrix(ch)
  const side = (a: number, b: number) => [a ? `${a === 1 ? '' : `${a}*`}c0` : '', b ? `${b === 1 ? '' : `${b}*`}c1` : ''].filter(Boolean).join('+')
  return `pan=stereo|c0=${side(ll, rl)}|c1=${side(lr, rr)}`
}
// A one-channel (mono) file plays from both speakers, each at this level: the export does it that
// way (it keeps the loudness the same), so the preview does too.
export const MONO_GAIN = Math.SQRT1_2
// From the levels of the two sides of a stretch of sound: is it on one side only?
export function oneSided(sides?: [number | null, number | null] | null): 'left' | 'right' | null {
  if (!sides) return null
  const l = sides[0] ?? -120
  const r = sides[1] ?? -120
  if (l > -55 && r < l - 30) return 'left'
  if (r > -55 && l < r - 30) return 'right'
  return null
}

// ---- noise reduction ----
// A steady noise under a recording (hiss, hum, an air conditioner, room tone) taken out. Stored on
// the sound clip as `denoise`. The editor makes a cleaned copy of the file's sound in the
// background (main/clean.ts); the preview plays that copy and the export reads the same copy.
export type DenoiseLevel = 'light' | 'medium' | 'strong'
export const DENOISE_CHOICES: { id: 'off' | DenoiseLevel; name: string; what: string; amount: number }[] = [
  { id: 'off', name: 'Off', what: 'The sound as recorded.', amount: 0 },
  { id: 'light', name: 'Light', what: 'Takes the edge off a steady hiss or hum (about 5 dB less noise). The safest: the voice stays as it is.', amount: 6 },
  { id: 'medium', name: 'Medium', what: 'Clearly less noise (about 9 dB). A good first try for a noisy recording.', amount: 12 },
  { id: 'strong', name: 'Strong', what: 'As much as it can take out (12 dB and more). Listen to the voice afterwards: pushed this far it can start to sound thin or watery.', amount: 24 }
]
export const isDenoise = (v: unknown): v is DenoiseLevel => v === 'light' || v === 'medium' || v === 'strong'
// how many dB the filter is asked to take the noise down
export const denoiseAmount = (level: DenoiseLevel): number => DENOISE_CHOICES.find((c) => c.id === level)?.amount || 12
