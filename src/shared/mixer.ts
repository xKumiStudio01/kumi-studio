// The sound mixer: what each audio track does to everything on it. A track has a volume, a place
// between left and right (pan), Solo, an equalizer (EQ) and a compressor; the sequence has one
// master volume after all of them. Everything here is plain data on the track (see Track in
// project.ts), and the maths is shared: the preview builds Web Audio nodes from it
// (renderer/mixer-audio.ts) and the export builds ffmpeg filters from the very same numbers
// (trackFilters below), so the two sound the same. tests/mixer-test checks that sample by sample.
//
// Order on a track: its clips mixed together -> EQ -> compressor -> volume -> pan -> the master.
import type { ProjectSettings, Track } from './project'

export const MAX_TRACK_GAIN = 4 // +12 dB
export const MIX_RATE = 48000 // the preview and the export both work at this rate

// ---- equalizer: four simple bands ----
export interface TrackEq {
  off?: boolean // set up, but switched off for now
  lowCut?: number // Hz: everything below is taken out (rumble, wind, handling noise). 0 / missing = off
  low?: number // dB: the bass, below lowFreq
  lowFreq?: number // Hz
  mid?: number // dB: a bell around midFreq
  midFreq?: number // Hz
  midQ?: number // how narrow the bell is (higher = narrower)
  high?: number // dB: the treble, above highFreq
  highFreq?: number // Hz
}
export const EQ_DEFAULT = { lowFreq: 120, midFreq: 1000, midQ: 1, highFreq: 8000 }
export const EQ_LIMITS = {
  gain: [-18, 18],
  lowCut: [20, 500],
  lowFreq: [40, 500],
  midFreq: [150, 9000],
  midQ: [0.3, 8],
  highFreq: [2000, 16000]
} as const

// ---- compressor: turns down what is louder than the threshold, so loud and quiet come closer ----
export interface TrackComp {
  off?: boolean
  threshold: number // dB: sound louder than this is turned down
  ratio: number // by how much: 4 = what goes over comes out four times smaller
  attack: number // ms: how fast it reacts
  release: number // ms: how fast it lets go again
  makeup: number // dB added afterwards, to bring the level back up
}
export const COMP_DEFAULT: TrackComp = { threshold: -18, ratio: 3, attack: 10, release: 150, makeup: 0 }
export const COMP_LIMITS = {
  threshold: [-60, 0],
  ratio: [1, 20],
  attack: [0.1, 200],
  release: [10, 2000],
  makeup: [0, 24]
} as const
export const COMP_KNEE = 2.82843 // how gently it starts (ffmpeg's own default, about 9 dB wide)

const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)
const r2 = (v: number) => Math.round(v * 100) / 100

// A tidy EQ from a change on top of what was there. Returns undefined when nothing is left of it.
export function cleanEq(patch: Partial<TrackEq> | null | undefined, base?: TrackEq): TrackEq | undefined {
  if (patch === null) return undefined
  const m = { ...(base || {}), ...(patch || {}) }
  const g = (v: unknown) => r2(num(v, EQ_LIMITS.gain[0], EQ_LIMITS.gain[1], 0))
  const out: TrackEq = {}
  const cut = typeof m.lowCut === 'number' && m.lowCut > 0 ? Math.round(num(m.lowCut, EQ_LIMITS.lowCut[0], EQ_LIMITS.lowCut[1], 0)) : 0
  if (cut) out.lowCut = cut
  if (g(m.low)) out.low = g(m.low)
  if (g(m.mid)) out.mid = g(m.mid)
  if (g(m.high)) out.high = g(m.high)
  const f = (key: 'lowFreq' | 'midFreq' | 'highFreq') => {
    const v = Math.round(num(m[key], EQ_LIMITS[key][0], EQ_LIMITS[key][1], EQ_DEFAULT[key]))
    if (v !== EQ_DEFAULT[key]) out[key] = v
  }
  f('lowFreq')
  f('midFreq')
  f('highFreq')
  const q = r2(num(m.midQ, EQ_LIMITS.midQ[0], EQ_LIMITS.midQ[1], EQ_DEFAULT.midQ))
  if (q !== EQ_DEFAULT.midQ) out.midQ = q
  if (!out.lowCut && !out.low && !out.mid && !out.high) return undefined // nothing it would change
  if (m.off) out.off = true
  return out
}
export function cleanComp(patch: Partial<TrackComp> | null | undefined, base?: TrackComp): TrackComp | undefined {
  if (patch === null) return undefined
  const m = { ...COMP_DEFAULT, ...(base || {}), ...(patch || {}) }
  const L = COMP_LIMITS
  const out: TrackComp = {
    threshold: r2(num(m.threshold, L.threshold[0], L.threshold[1], COMP_DEFAULT.threshold)),
    ratio: r2(num(m.ratio, L.ratio[0], L.ratio[1], COMP_DEFAULT.ratio)),
    attack: r2(num(m.attack, L.attack[0], L.attack[1], COMP_DEFAULT.attack)),
    release: r2(num(m.release, L.release[0], L.release[1], COMP_DEFAULT.release)),
    makeup: r2(num(m.makeup, L.makeup[0], L.makeup[1], COMP_DEFAULT.makeup))
  }
  if (m.off) out.off = true
  return out
}

// ---- which tracks are heard ----
// A muted track is silent. While any track is on Solo, every track that is not on Solo is silent
// too (and a Solo track that is also muted stays silent: Mute wins). The export follows the same
// rule, so it sounds like the preview.
export function audibleTracks(tracks: Track[]): Set<string> {
  const audio = tracks.filter((t) => t.kind === 'audio')
  const solo = audio.some((t) => t.solo)
  return new Set(audio.filter((t) => !t.muted && (!solo || t.solo)).map((t) => t.id))
}
export const soloTracks = (tracks: Track[]): Track[] => tracks.filter((t) => t.kind === 'audio' && t.solo)
export const trackGain = (t: Track): number => num(t.volume, 0, MAX_TRACK_GAIN, 1)
export const trackPan = (t: Track): number => num(t.pan, -1, 1, 0)
export const masterGain = (s: ProjectSettings): number => num(s.master, 0, MAX_TRACK_GAIN, 1)
export const eqOn = (eq?: TrackEq): boolean => !!eq && !eq.off && eqBands(eq).length > 0
export const compOn = (c?: TrackComp): boolean => !!c && !c.off
// true when the track changes its sound at all (a track that does not is left out of the graph)
export const hasTrackMix = (t: Track): boolean => trackGain(t) !== 1 || trackPan(t) !== 0 || eqOn(t.eq) || compOn(t.comp)

// ---- pan ----
// How loud the left and the right side play. In the middle both are untouched; towards one side
// the other fades out along a quarter of a cosine (so it is silent only at the very end).
export function panGains(pan: number): [number, number] {
  const p = Math.max(-1, Math.min(1, pan || 0))
  const side = Math.round(Math.cos((Math.abs(p) * Math.PI) / 2) * 1e6) / 1e6
  return p < 0 ? [1, side] : p > 0 ? [side, 1] : [1, 1]
}
export function panLabel(pan: number): string {
  const p = Math.round((pan || 0) * 100)
  return p === 0 ? 'middle' : p < 0 ? `${-p}% left` : `${p}% right`
}

// ---- the EQ as filters ----
// Each band is one standard two-pole filter (the "Audio EQ Cookbook" ones, which both Web Audio and
// ffmpeg use), so the same four numbers give the same sound in the preview and in the export.
export interface EqBand {
  type: 'highpass' | 'lowshelf' | 'peaking' | 'highshelf'
  f: number // Hz
  g: number // dB (not used by highpass)
  q: number // (peaking and highpass)
}
export function eqBands(eq?: TrackEq): EqBand[] {
  if (!eq || eq.off) return []
  const out: EqBand[] = []
  if (eq.lowCut && eq.lowCut > 0) out.push({ type: 'highpass', f: eq.lowCut, g: 0, q: Math.SQRT1_2 })
  if (eq.low) out.push({ type: 'lowshelf', f: eq.lowFreq ?? EQ_DEFAULT.lowFreq, g: eq.low, q: 1 })
  if (eq.mid) out.push({ type: 'peaking', f: eq.midFreq ?? EQ_DEFAULT.midFreq, g: eq.mid, q: eq.midQ ?? EQ_DEFAULT.midQ })
  if (eq.high) out.push({ type: 'highshelf', f: eq.highFreq ?? EQ_DEFAULT.highFreq, g: eq.high, q: 1 })
  return out
}
// the filter's six numbers (b0 b1 b2 over a0 a1 a2)
export function biquad(b: EqBand, rate = MIX_RATE): [number, number, number, number, number, number] {
  const w0 = (2 * Math.PI * b.f) / rate
  const cs = Math.cos(w0)
  const sn = Math.sin(w0)
  if (b.type === 'highpass') {
    const alpha = sn / (2 * b.q)
    return [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + alpha, -2 * cs, 1 - alpha]
  }
  const A = Math.pow(10, b.g / 40)
  if (b.type === 'peaking') {
    const alpha = sn / (2 * b.q)
    return [1 + alpha * A, -2 * cs, 1 - alpha * A, 1 + alpha / A, -2 * cs, 1 - alpha / A]
  }
  const k = 2 * Math.sqrt(A) * ((sn / 2) * Math.SQRT2) // (a shelf with slope 1)
  if (b.type === 'lowshelf') return [A * (A + 1 - (A - 1) * cs + k), 2 * A * (A - 1 - (A + 1) * cs), A * (A + 1 - (A - 1) * cs - k), A + 1 + (A - 1) * cs + k, -2 * (A - 1 + (A + 1) * cs), A + 1 + (A - 1) * cs - k]
  return [A * (A + 1 + (A - 1) * cs + k), -2 * A * (A - 1 + (A + 1) * cs), A * (A + 1 + (A - 1) * cs - k), A + 1 - (A - 1) * cs + k, 2 * (A - 1 - (A + 1) * cs), A + 1 - (A - 1) * cs - k]
}
// how much the EQ lifts or cuts one frequency, in dB (for the curve in the mixer, and for the tests)
export function eqDb(bands: EqBand[], f: number, rate = MIX_RATE): number {
  const w = (2 * Math.PI * f) / rate
  let db = 0
  for (const band of bands) {
    const [b0, b1, b2, a0, a1, a2] = biquad(band, rate)
    const re = (x0: number, x1: number, x2: number) => x0 + x1 * Math.cos(w) + x2 * Math.cos(2 * w)
    const im = (x1: number, x2: number) => -(x1 * Math.sin(w) + x2 * Math.sin(2 * w))
    const top = re(b0, b1, b2) ** 2 + im(b1, b2) ** 2
    const bottom = re(a0, a1, a2) ** 2 + im(a1, a2) ** 2
    db += 10 * Math.log10(Math.max(1e-30, top / bottom))
  }
  return db
}

// ---- the compressor's numbers as ffmpeg and the preview's own compressor want them ----
export interface CompNumbers {
  threshold: number // plain level (1 = full scale)
  ratio: number
  attack: number // ms
  release: number // ms
  makeup: number // plain gain
  knee: number
}
export function compNumbers(c: TrackComp): CompNumbers {
  const lin = (db: number) => Math.round(Math.pow(10, db / 20) * 1e6) / 1e6
  return { threshold: Math.max(0.000977, lin(c.threshold)), ratio: c.ratio, attack: c.attack, release: c.release, makeup: Math.max(1, lin(c.makeup)), knee: COMP_KNEE }
}
// How much the compressor turns a steady sound of this level down, in dB (0 = not at all).
// The same curve as the compressor itself: for the little picture in the mixer.
export function compCurveDb(c: TrackComp, levelDb: number): number {
  const n = compNumbers(c)
  const thres = Math.log(n.threshold)
  const kneeStart = Math.log(n.threshold / Math.sqrt(n.knee))
  const kneeStop = Math.log(n.threshold * Math.sqrt(n.knee))
  const slope = Math.log(Math.pow(10, levelDb / 20))
  if (slope <= kneeStart) return 0
  let gain = (slope - thres) / n.ratio + thres
  if (slope < kneeStop) {
    const stop = (kneeStop - thres) / n.ratio + thres
    const width = kneeStop - kneeStart
    const t = (slope - kneeStart) / width
    const m0 = width
    const m1 = width / n.ratio
    gain = (2 * kneeStart + m0 - 2 * stop + m1) * t * t * t + (-3 * kneeStart - 2 * m0 + 3 * stop - m1) * t * t + m0 * t + kneeStart
  }
  return (20 * (gain - slope)) / Math.LN10
}

// ---- the track as ffmpeg filters ----
// What comes after the track's clips have been mixed together. '' = the track changes nothing.
export function trackFilters(t: Track): string {
  if (!hasTrackMix(t)) return ''
  const n = (v: number) => String(Math.round(v * 1e6) / 1e6)
  const parts: string[] = ['aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo']
  for (const b of eqBands(t.eq)) {
    if (b.type === 'highpass') parts.push(`highpass=f=${n(b.f)}:p=2:t=q:w=${n(b.q)}`)
    else if (b.type === 'peaking') parts.push(`equalizer=f=${n(b.f)}:t=q:w=${n(b.q)}:g=${n(b.g)}`)
    else parts.push(`${b.type}=f=${n(b.f)}:g=${n(b.g)}:t=s:w=1:p=2`)
  }
  if (compOn(t.comp)) {
    const c = compNumbers(t.comp!)
    parts.push(`acompressor=level_in=1:mode=downward:threshold=${n(c.threshold)}:ratio=${n(c.ratio)}:attack=${n(c.attack)}:release=${n(c.release)}:makeup=${n(c.makeup)}:knee=${n(c.knee)}:link=average:detection=rms:mix=1`)
  }
  const g = trackGain(t)
  if (g !== 1) parts.push(`volume=${n(g)}`)
  const [l, r] = panGains(trackPan(t))
  if (l !== 1 || r !== 1) parts.push(`pan=stereo|c0=${n(l)}*c0|c1=${n(r)}*c1`)
  return parts.join(',')
}

// ---- ready-made settings, in plain words ----
export const EQ_PRESETS: { name: string; what: string; eq: TrackEq }[] = [
  { name: 'Voice: clearer', what: 'Takes out rumble and a little boxiness, and brings the words forward.', eq: { lowCut: 80, low: -2, lowFreq: 200, mid: 3, midFreq: 3500, high: 1.5, highFreq: 9000 } },
  { name: 'Voice: warmer', what: 'A fuller, closer voice.', eq: { lowCut: 70, low: 2.5, lowFreq: 180, mid: -1.5, midFreq: 3000 } },
  { name: 'Music under a voice', what: 'Dips the music where speech sits, so the words stay clear without turning the music down as far.', eq: { mid: -4, midFreq: 2500, midQ: 0.8 } },
  { name: 'Less harsh', what: 'Softens sharp, tiring highs.', eq: { mid: -3, midFreq: 4500, midQ: 1.5, high: -1.5 } },
  { name: 'Rumble off', what: 'Only takes out the very low rumble: wind, traffic, bumps on the microphone.', eq: { lowCut: 100 } },
  { name: 'Phone / old radio', what: 'A small, thin sound, as if through a phone.', eq: { lowCut: 400, mid: 5, midFreq: 1800, midQ: 0.8, high: -18, highFreq: 3500 } }
]
export const COMP_PRESETS: { name: string; what: string; comp: TrackComp }[] = [
  { name: 'Voice: gentle', what: 'Evens a voice out a little, so quiet words are easier to hear.', comp: { threshold: -20, ratio: 2.5, attack: 10, release: 150, makeup: 3 } },
  { name: 'Voice: strong', what: 'The podcast sound: quiet words come up, loud ones come down.', comp: { threshold: -26, ratio: 4, attack: 5, release: 120, makeup: 7 } },
  { name: 'Music: hold it together', what: 'A light squeeze that keeps music at a steadier level.', comp: { threshold: -18, ratio: 2, attack: 30, release: 250, makeup: 2 } },
  { name: 'Catch the peaks', what: 'Leaves the sound alone and only tames its loudest moments.', comp: { threshold: -10, ratio: 8, attack: 1, release: 80, makeup: 0 } }
]
export const findPreset = <T extends { name: string }>(list: T[], name?: string | null): T | undefined => (name ? list.find((p) => p.name.toLowerCase() === String(name).toLowerCase()) : undefined)

// ---- changing it ----
export interface TrackMixPatch {
  volume?: number // plain gain
  pan?: number
  muted?: boolean
  solo?: boolean
  eq?: Partial<TrackEq> | null // on top of what is there; null takes the EQ off
  comp?: Partial<TrackComp> | null
  reset?: boolean // volume, pan, EQ and compressor back to nothing (mute and Solo stay)
}
// The tracks in `ids` with the change made. Settings that are back at "nothing" are taken off the
// track again, so a project that does not use the mixer stays exactly as it was.
export function withTrackMix<P extends { tracks: Track[] }>(p: P, ids: Set<string>, patch: TrackMixPatch): P {
  const tracks = p.tracks.map((t) => {
    if (!ids.has(t.id) || t.kind !== 'audio') return t
    const next: Track = { ...t }
    if (patch.reset) {
      delete next.volume
      delete next.pan
      delete next.eq
      delete next.comp
    }
    if (patch.volume !== undefined) {
      const v = Math.round(num(patch.volume, 0, MAX_TRACK_GAIN, 1) * 10000) / 10000
      if (v === 1) delete next.volume
      else next.volume = v
    }
    if (patch.pan !== undefined) {
      const v = r2(num(patch.pan, -1, 1, 0))
      if (v === 0) delete next.pan
      else next.pan = v
    }
    if (patch.muted !== undefined) next.muted = !!patch.muted
    if (patch.solo !== undefined) {
      if (patch.solo) next.solo = true
      else delete next.solo
    }
    if (patch.eq !== undefined) {
      const eq = cleanEq(patch.eq, next.eq)
      if (eq) next.eq = eq
      else delete next.eq
    }
    if (patch.comp !== undefined) {
      const comp = cleanComp(patch.comp, next.comp)
      if (comp) next.comp = comp
      else delete next.comp
    }
    return next
  })
  return { ...p, tracks }
}
export function withMaster<P extends { settings: ProjectSettings }>(p: P, gain: number): P {
  const settings = { ...p.settings }
  const v = Math.round(num(gain, 0, MAX_TRACK_GAIN, 1) * 10000) / 10000
  if (v === 1) delete settings.master
  else settings.master = v
  return { ...p, settings }
}

// ---- which preset is this? ----
const sorted = (o: object | undefined): string => JSON.stringify(Object.fromEntries(Object.entries(o || {}).filter(([k]) => k !== 'off').sort(([a], [b]) => a.localeCompare(b))))
// what a preset comes to on a track (a preset replaces what was there)
export const eqFromPreset = (eq: TrackEq): Partial<TrackEq> => ({ lowCut: 0, low: 0, mid: 0, high: 0, ...EQ_DEFAULT, off: false, ...eq })
// The name of the preset these settings are, or null when they are somebody's own (On / Off does not count).
export function eqPresetOf(eq?: TrackEq): string | null {
  if (!eq) return null
  const now = sorted(cleanEq(eq))
  return EQ_PRESETS.find((p) => sorted(cleanEq(eqFromPreset(p.eq))) === now)?.name || null
}
export function compPresetOf(c?: TrackComp): string | null {
  if (!c) return null
  const now = sorted(cleanComp(c))
  return COMP_PRESETS.find((p) => sorted(cleanComp(p.comp)) === now)?.name || null
}
