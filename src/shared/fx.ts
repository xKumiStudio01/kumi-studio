// Effects on a clip's picture: the extra colour controls (temperature, tint, exposure, midtones,
// blacks), blur and sharpen. One set of numbers is worked out here and used twice: by the
// preview (renderer/fx.ts, as browser filters) and by the export (as ffmpeg filters), so the two
// agree. Everything is plain data on the clip (clip.color, clip.fx) and can be changed at any time.
//
// Order, the same in both places:
//   1. sharpen, then blur, on the clip's own picture before it is sized (so they do not change
//      when the clip is made bigger or smaller)
//   2. temperature / tint / exposure, then blacks and midtones
//   3. brightness, contrast, saturation (the older controls)
import type { ClipColor, ColorWheel, WheelRange } from './project'

export interface ClipFx {
  blur?: number // how soft: the blur's spread as a percent of the picture's height (0 = none)
  sharpen?: number // 0 = none, 1 = clearly sharper, 2 = a lot
}
export const FX_LIMITS = { blur: [0, 12] as [number, number], sharpen: [0, 2] as [number, number] }
export const isNeutralFx = (f?: ClipFx | null): boolean => !f || (!(f.blur && f.blur > 0) && !(f.sharpen && f.sharpen > 0))
export function cleanFx(f: Partial<ClipFx> | undefined | null): ClipFx {
  const out: ClipFx = {}
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0)
  const blur = num(f?.blur, ...FX_LIMITS.blur)
  const sharpen = num(f?.sharpen, ...FX_LIMITS.sharpen)
  if (blur > 0) out.blur = Math.round(blur * 100) / 100
  if (sharpen > 0) out.sharpen = Math.round(sharpen * 100) / 100
  return out
}

// ---- colour ----
export const GRADE_LIMITS: Record<'temperature' | 'tint' | 'exposure' | 'gamma' | 'blacks', [number, number, number]> = {
  temperature: [-1, 1, 0], // cooler (blue) .. warmer (orange)
  tint: [-1, 1, 0], // greener .. more magenta
  exposure: [-2, 2, 0], // stops: +1 = twice the light
  gamma: [0.4, 2.5, 1], // midtones: above 1 lifts them, below 1 darkens them
  blacks: [-0.2, 0.3, 0] // lifts (washed, "faded film") or crushes the darkest parts
}
const clamp = (v: number | undefined, [lo, hi, dflt]: [number, number, number]) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt)

// ---- color wheels: a color pushed into the dark parts, the middle, or the bright parts ----
// This is the "three-way color corrector" of every grading program (lift / gamma / gain), and what
// most film looks are made of: teal in the shadows under warm highlights, and so on.
// A wheel is a direction around the color circle (hue) and a strength (amount). It becomes three
// numbers, one each for red, green and blue, that add up to nothing: what one color gains the
// others give up, so a wheel colors a part of the picture without making it brighter or darker.
//   shadows:    moves where black sits for each color (strongest in the darkest parts, nothing at white)
//   mids:       bends the middle for each color (pure black and pure white stay where they are)
//   highlights: scales each color (strongest in the brightest parts, nothing at black)
// They are part of step 2 (the numbers of gradeOf below), so the preview, the export and a saved
// LUT (shared/bake.ts) all get them from the one place.
export const WHEEL_STRENGTH: Record<WheelRange, number> = { shadows: 0.15, mids: 0.5, highlights: 0.25 }
export function wheelPush(w?: ColorWheel | null): [number, number, number] {
  const a = w && isFinite(w.amount) ? Math.max(0, Math.min(1, w.amount)) : 0
  if (!(a > 0) || !isFinite(w!.hue)) return [0, 0, 0]
  const h = (w!.hue * Math.PI) / 180
  const third = (2 * Math.PI) / 3
  return [a * Math.cos(h), a * Math.cos(h - third), a * Math.cos(h - 2 * third)]
}
// What a hue is called, for the person reading it (twelve names around the circle).
export const HUE_NAMES = ['Red', 'Orange', 'Yellow', 'Lime', 'Green', 'Mint', 'Teal', 'Sky blue', 'Blue', 'Purple', 'Magenta', 'Pink']
export const hueName = (hue: number): string => HUE_NAMES[Math.round(((((hue % 360) + 360) % 360) / 30)) % 12]
// A wheel in words: "Teal 40%", or "off".
export const wheelText = (w?: ColorWheel | null): string => (w && w.amount >= 0.005 ? `${hueName(w.hue)} ${Math.round(w.amount * 100)}%` : 'off')
// Where a wheel's dot sits on a round control whose rim is `radius` from its middle, and back.
// Laid out like a vectorscope (the scope every grading program shows): red up and a little to the
// left, then yellow, green, teal, blue and magenta going round counter-clockwise.
// x to the right, y DOWN (screen pixels from the middle).
export const WHEEL_RED_AT = 105 // degrees counter-clockwise from "3 o'clock"
export function wheelSpot(w: ColorWheel | null | undefined, radius: number): { x: number; y: number } {
  if (!w || !(w.amount > 0)) return { x: 0, y: 0 }
  const a = ((WHEEL_RED_AT + w.hue) * Math.PI) / 180
  const r = Math.min(1, w.amount) * radius
  return { x: r * Math.cos(a), y: -r * Math.sin(a) }
}
export function wheelAt(x: number, y: number, radius: number): ColorWheel {
  const amount = Math.min(1, Math.hypot(x, y) / radius)
  const hue = (((Math.atan2(-y, x) * 180) / Math.PI - WHEEL_RED_AT) % 360 + 360) % 360
  return { hue: Math.round(hue * 10) / 10, amount: Math.round(amount * 1000) / 1000 }
}
// A hue given as a number of degrees, or as a word ("teal", "orange" ...). null = not understood.
const HUE_WORDS: Record<string, number> = { ...Object.fromEntries(HUE_NAMES.map((n, i) => [n.toLowerCase(), i * 30])), cyan: 180, aqua: 180, amber: 35, gold: 45, warm: 35, cool: 215, skyblue: 210, sky: 210, violet: 270, rose: 330 }
export function hueOf(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null
  if (typeof v !== 'string' || !v.trim()) return null
  const key = v.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
  const word = HUE_WORDS[key] ?? HUE_WORDS[key.replace(/ /g, '')]
  if (word !== undefined) return word
  const m = /^(-?\d+(?:\.\d+)?) ?(?:°|deg|degrees)?$/.exec(key) // "180", "180°", "180 deg"
  return m ? Number(m[1]) : null
}

// The numbers of step 2: each channel becomes  lift + (1 - lift) * min(1, gain * v) ^ exponent   (v = 0..1),
// with its own lift, gain and exponent (they differ between red, green and blue only through
// temperature, tint and the color wheels).
export interface Grade {
  gain: [number, number, number]
  lift: [number, number, number]
  exponent: [number, number, number]
  plain: boolean // nothing to do
}
export function gradeOf(c?: ClipColor | null): Grade {
  const t = clamp(c?.temperature, GRADE_LIMITS.temperature)
  const n = clamp(c?.tint, GRADE_LIMITS.tint)
  const k = Math.pow(2, clamp(c?.exposure, GRADE_LIMITS.exposure))
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6
  const lo = wheelPush(c?.wheels?.shadows)
  const mid = wheelPush(c?.wheels?.mids)
  const hi = wheelPush(c?.wheels?.highlights)
  const white = [k * (1 + 0.25 * t) * (1 + 0.08 * n), k * (1 - 0.2 * n), k * (1 - 0.25 * t) * (1 + 0.08 * n)]
  const black = clamp(c?.blacks, GRADE_LIMITS.blacks)
  const bend = 1 / clamp(c?.gamma, GRADE_LIMITS.gamma)
  const three = (f: (i: number) => number) => [r6(f(0)), r6(f(1)), r6(f(2))] as [number, number, number]
  const gain = three((i) => white[i] * (1 + WHEEL_STRENGTH.highlights * hi[i]))
  const lift = three((i) => black + WHEEL_STRENGTH.shadows * lo[i])
  const exponent = three((i) => bend * Math.pow(2, -WHEEL_STRENGTH.mids * mid[i]))
  return { gain, lift, exponent, plain: gain.every((g) => g === 1) && lift.every((l) => l === 0) && exponent.every((e) => e === 1) }
}
// Step 2 as an ffmpeg filter (with a leading comma), or '' when there is nothing to do.
// suffix: extra options for the filter, such as a timeline enable.
export function gradeFfmpeg(c?: ClipColor | null, suffix = ''): string {
  const g = gradeOf(c)
  if (g.plain) return ''
  const one = (i: number) => `'clip(255*(${g.lift[i]}+${r9(1 - g.lift[i])}*pow(min(1,${g.gain[i]}*val/255),${g.exponent[i]})),0,255)'`
  return `,lutrgb=r=${one(0)}:g=${one(1)}:b=${one(2)}${suffix}`
}
const r9 = (x: number) => Math.round(x * 1e9) / 1e9

// ---- sharpen: a 3 x 3 kernel, the same numbers for the browser and for ffmpeg ----
// centre 1 + 4a, the four neighbours -a each (whole hundredths, so both sides use identical values)
export function sharpenKernel(amount: number): { ints: number[]; divisor: number } {
  const a = Math.round(Math.max(0, Math.min(FX_LIMITS.sharpen[1], amount)) * 100)
  return { ints: [0, -a, 0, -a, 100 + 4 * a, -a, 0, -a, 0], divisor: 100 }
}
// Step 1 as ffmpeg filters on a picture `srcH` pixels tall (each with a leading comma). The picture
// must be planar RGB (gbrp) when it gets here. The blur repeats the edge pixels outwards first, so
// the edges of the picture do not go dark.
// holes: the picture may have see-through parts (it is gbrap then). Sharpen leaves how solid each
// point is alone; blur works on colours weighted by how solid they are, and softens the edges of
// the solid parts too. Both as the browser does it.
export function fxFfmpeg(f: ClipFx | undefined | null, srcH: number, suffix = '', holes = false): string {
  if (isNeutralFx(f)) return ''
  let out = ''
  if (f!.sharpen) {
    const k = sharpenKernel(f!.sharpen)
    const m = k.ints.join(' ')
    out += `,convolution='${m}:${m}:${m}:0 0 0 0 1 0 0 0 0':0rdiv=${1 / k.divisor}:1rdiv=${1 / k.divisor}:2rdiv=${1 / k.divisor}:3rdiv=1${suffix}`
  }
  if (f!.blur) {
    const sigma = blurSigma(f!.blur, srcH)
    const m = blurMargin(sigma)
    out += `${holes ? ',premultiply=inplace=1' : ''},pad=iw+${2 * m}:ih+${2 * m}:${m}:${m},fillborders=left=${m}:right=${m}:top=${m}:bottom=${m}:mode=smear,gblur=sigma=${sigma}:steps=6${suffix},crop=iw-${2 * m}:ih-${2 * m}:${m}:${m}${holes ? ',unpremultiply=inplace=1' : ''}`
  }
  return out
}
export const blurSigma = (blur: number, srcH: number) => Math.round(Math.max(0.3, (blur / 100) * srcH) * 100) / 100
export const blurMargin = (sigma: number) => Math.ceil(sigma * 3) + 2
