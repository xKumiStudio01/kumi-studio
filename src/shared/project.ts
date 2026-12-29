// The project file format (*.vedit). Plain JSON so a person, the editor UI,
// and an AI agent can all read and edit the same file.
//
// All times are in SECONDS (numbers). Clip times snap to frames of settings.fps.
// Media paths: absolute in memory; in the saved file a path is stored relative
// (forward slashes) when the media sits inside the project file's folder.

import { easeAt } from './ease'
export type MediaKind = 'video' | 'audio' | 'image'

export interface MediaItem {
  id: string
  name: string // file name, used for relinking
  path: string // absolute in memory; may be relative in the saved file
  kind: MediaKind
  duration: number // seconds (images: 0 = unlimited)
  width?: number
  height?: number
  fps?: number
  hasVideo: boolean
  hasAudio: boolean
  size?: number // bytes, helps relinking pick the right file
  binId?: string // the folder it sits in, in the Media panel (none = top level)
  markIn?: number // In / Out marked in the source monitor (seconds of the file): the piece that Insert and Overwrite use
  markOut?: number
  sequenceId?: string // this item stands for a sequence of the project (see sequences.ts): on a timeline it is that sequence as one clip
  proxy?: boolean // a heavy video file: the preview shows a lighter copy of it (see proxy.ts). The export always reads the original.
  // (only during an export, never saved) a sequence made into a temporary file with TWO pictures: its colours, already
  // weighted by how solid they are, and how solid each point is. See renderNests and buildExportArgs.
  matte?: boolean
}
// A folder in the Media panel, to keep related media together. It only organizes the list;
// nothing moves on disk.
export interface MediaBin {
  id: string
  name: string
}

export type TrackKind = 'video' | 'audio'

export interface Track {
  id: string
  kind: TrackKind
  name: string // V1, V2, A1 ...
  muted: boolean // audio tracks
  hidden: boolean // video tracks
  locked: boolean
  // The mixer (audio tracks; see mixer.ts). All optional: a track without them plays as it is.
  volume?: number // plain gain: 1 = unchanged, 2 = +6 dB
  pan?: number // -1 = all the way left, 0 = the middle, 1 = all the way right
  solo?: boolean // only the Solo tracks are heard while any is on
  eq?: import('./mixer').TrackEq
  comp?: import('./mixer').TrackComp
}

// Simple color correction on a clip. 1 = unchanged for every value.
// The preview (canvas filter) and the export (ffmpeg) use the same maths, so they match.
export interface ClipColor {
  brightness: number // 0..3
  contrast: number // 0..3
  saturation: number // 0..2 (0 = black and white)
  // the finer controls (all optional; see shared/fx.ts for the maths)
  temperature?: number // -1 cooler (blue) .. 1 warmer (orange)
  tint?: number // -1 greener .. 1 more magenta
  exposure?: number // stops: 1 = twice the light, -1 = half
  gamma?: number // midtones: above 1 lifts them, below 1 darkens them (1 = unchanged)
  blacks?: number // above 0 lifts the darkest parts (a faded look), below 0 crushes them
  // color wheels: a color pushed into the dark parts, the middle, or the bright parts (see shared/fx.ts)
  wheels?: ClipWheels
  // LUT files: ready-made looks, by their names in the library (see shared/lut.ts). The picture goes
  // through them in order, top to bottom, BEFORE the controls above.
  luts?: ClipLut[]
  // (how one LUT was written at first; still read, see lutsOf)
  lut?: string
  lutAmount?: number
}
// One color wheel: which color is pushed in, and how strongly.
//   hue: degrees around the color circle. 0 red, 30 orange, 60 yellow, 120 green, 180 teal (cyan),
//        240 blue, 300 magenta.
//   amount: 0 (nothing) .. 1 (as far as the wheel goes)
export interface ColorWheel {
  hue: number
  amount: number
}
export type WheelRange = 'shadows' | 'mids' | 'highlights'
export const WHEEL_RANGES: WheelRange[] = ['shadows', 'mids', 'highlights']
export type ClipWheels = Partial<Record<WheelRange, ColorWheel>>
// The wheels of a clip that do something, tidied (hue 0..360, amount 0..1); undefined when none does.
export function cleanWheels(w?: Partial<Record<WheelRange, Partial<ColorWheel> | null>> | null): ClipWheels | undefined {
  const out: ClipWheels = {}
  for (const k of WHEEL_RANGES) {
    const one = w?.[k]
    const amount = Number(one?.amount)
    const hue = Number(one?.hue)
    if (!one || !Number.isFinite(amount) || !Number.isFinite(hue) || amount < 0.005) continue
    out[k] = { hue: Math.round((((hue % 360) + 360) % 360) * 10) / 10, amount: Math.round(Math.min(1, amount) * 1000) / 1000 }
  }
  return Object.keys(out).length ? out : undefined
}
export interface ClipLut {
  name: string // its name in the library
  amount?: number // how strongly it shows, 0..1 (missing = fully)
  off?: boolean // on the clip, but switched off (to compare with and without)
}
// The LUTs on a clip, in the order they are applied.
export function lutsOf(c?: ClipColor | null): ClipLut[] {
  if (!c) return []
  if (Array.isArray(c.luts)) return c.luts.filter((l) => l && typeof l.name === 'string' && l.name)
  return c.lut ? [{ name: c.lut, ...(c.lutAmount !== undefined ? { amount: c.lutAmount } : {}) }] : []
}
// The ones that do something right now: switched on, with a strength above nothing.
export function activeLuts(c?: ClipColor | null): { name: string; amount: number }[] {
  return lutsOf(c)
    .filter((l) => !l.off)
    .map((l) => ({ name: l.name, amount: typeof l.amount === 'number' && isFinite(l.amount) ? Math.max(0, Math.min(1, l.amount)) : 1 }))
    .filter((l) => l.amount > 0)
}
// A colour object with this list of LUTs (an empty list takes them all off).
export function withLutList(c: ClipColor, list: ClipLut[]): ClipColor {
  const next: ClipColor = { ...c }
  delete next.lut
  delete next.lutAmount
  const tidy = list
    .filter((l) => l && l.name)
    .map((l) => {
      const amount = typeof l.amount === 'number' && isFinite(l.amount) ? Math.round(Math.max(0, Math.min(1, l.amount)) * 1000) / 1000 : 1
      return { name: l.name, ...(amount < 1 ? { amount } : {}), ...(l.off ? { off: true } : {}) }
    })
  if (tidy.length) next.luts = tidy
  else delete next.luts
  return next
}
// Whether the sliders and the color wheels (everything but the LUTs) leave the picture as it is.
export function slidersNeutral(c?: ClipColor | null): boolean {
  return !c || (c.brightness === 1 && c.contrast === 1 && c.saturation === 1 && !c.temperature && !c.tint && !c.exposure && (c.gamma ?? 1) === 1 && !c.blacks && !cleanWheels(c.wheels))
}
// Which of a clip's own color controls are in use, in words ('' = none), for a sentence that says
// what a look is made of.
export function colorControlsInUse(c?: ClipColor | null): string {
  if (!c) return ''
  const sliders = !slidersNeutral({ ...c, wheels: undefined })
  const wheels = !!cleanWheels(c.wheels)
  return sliders && wheels ? 'the Color sliders and wheels' : sliders ? 'the Color sliders' : wheels ? 'the color wheels' : ''
}
export const NEUTRAL_COLOR: ClipColor = { brightness: 1, contrast: 1, saturation: 1 }
// One-click looks. More can be added here; they are just starting values for the sliders.
export const COLOR_LOOKS: Record<string, ClipColor> = {
  None: { brightness: 1, contrast: 1, saturation: 1 },
  'High contrast': { brightness: 1, contrast: 1.35, saturation: 1.1 },
  Punchy: { brightness: 1.03, contrast: 1.18, saturation: 1.3 },
  Soft: { brightness: 1.04, contrast: 0.88, saturation: 0.92 },
  'Black & white': { brightness: 1, contrast: 1.15, saturation: 0 }
}
export function isNeutralColor(c?: ClipColor | null): boolean {
  return slidersNeutral(c) && !lutsOf(c).length
}
export function colorFilterCss(c?: ClipColor | null): string {
  return !c || slidersNeutral(c) ? '' : `brightness(${c.brightness}) contrast(${c.contrast}) saturate(${c.saturation})`
}

// A title / text clip. It sits on a video track like any clip, with no media file behind it.
export interface TextProps {
  text: string // line breaks allowed
  font: string // font family name, as installed on the computer
  size: number // letter height as a percent of the frame height (so it looks the same at any resolution)
  color: string // #rrggbb
  bold: boolean
  italic: boolean
  align: 'left' | 'center' | 'right'
  x: number // centre of the text block, 0..1 across the frame
  y: number // centre of the text block, 0..1 down the frame
  outline: number // outline thickness as a percent of the letter height (0 = none)
  outlineColor: string
  shadow: boolean
  box: boolean // background box behind the text
  boxColor: string
  boxOpacity: number // 0..1
  opacity?: number // 0..1, default 1
  maxWidth?: number // widest a line may be, 0..1 of the frame width (default 0.9); longer lines wrap
  rotation?: number // degrees, clockwise, around the middle of the text (default 0)
}
export const DEFAULT_TEXT: TextProps = {
  text: 'Your text',
  font: 'Arial',
  size: 7,
  color: '#ffffff',
  bold: true,
  italic: false,
  align: 'center',
  x: 0.5,
  y: 0.5,
  outline: 6,
  outlineColor: '#000000',
  shadow: false,
  box: false,
  boxColor: '#000000',
  boxOpacity: 0.7
}

// ---- saved looks ("styles") ----
// A title look you can reuse: everything about a text clip except its words, plus its fades.
export interface SavedTextStyle {
  name: string
  style: Omit<TextProps, 'text'>
  fadeIn?: number
  fadeOut?: number
  anim?: TextAnim
}
// Ready-made title looks. Saved ones (the user's own) are kept outside the project: see StyleLibrary.
export const BUILTIN_TEXT_STYLES: SavedTextStyle[] = [
  { name: 'Title', style: { font: 'Arial', size: 9, color: '#ffffff', bold: true, italic: false, align: 'center', x: 0.5, y: 0.45, outline: 6, outlineColor: '#000000', shadow: true, box: false, boxColor: '#000000', boxOpacity: 0.7 }, fadeIn: 0.4, fadeOut: 0.4 },
  { name: 'Lower third', style: { font: 'Segoe UI', size: 4.2, color: '#ffffff', bold: true, italic: false, align: 'center', x: 0.5, y: 0.82, outline: 0, outlineColor: '#000000', shadow: false, box: true, boxColor: '#000000', boxOpacity: 0.75 }, fadeIn: 0.3, fadeOut: 0.3 },
  { name: 'Big impact', style: { font: 'Impact', size: 13, color: '#ffe100', bold: false, italic: false, align: 'center', x: 0.5, y: 0.3, outline: 9, outlineColor: '#000000', shadow: false, box: false, boxColor: '#000000', boxOpacity: 0.7 } },
  { name: 'Label', style: { font: 'Segoe UI', size: 3.2, color: '#111111', bold: true, italic: false, align: 'center', x: 0.5, y: 0.12, outline: 0, outlineColor: '#000000', shadow: false, box: true, boxColor: '#ffffff', boxOpacity: 0.92 } }
]

// ---- captions ----
// One spoken word of a media file, with its time in that file (seconds).
export interface Word {
  s: number
  e: number
  w: string // '' = left out of the captions
  // caption adjustments made by hand:
  b?: 1 // a caption starts at this word
  j?: 1 // this word stays in the same caption as the word before it
  h?: 1 // the caption that ends with this word ends exactly at `e` (no lingering)
}
export interface Transcript {
  words: Word[]
  quiet?: [number, number][] // stretches of the file with no sound to speak of (seconds), for finding real pauses
  model: string // which speech model made it
  created: string
}
// How captions look. The font / color / outline / box fields mean the same as on a text clip.
export interface CaptionStyle {
  name: string // the preset it started from
  font: string
  size: number // percent of the frame height
  color: string
  bold: boolean
  italic: boolean
  outline: number
  outlineColor: string
  shadow: boolean
  box: boolean
  boxColor: string
  boxOpacity: number
  y: number // centre of the caption, 0..1 down the frame
  uppercase: boolean
  highlight: boolean // color the word being spoken
  highlightColor: string
  maxChars: number // about how many characters one caption may hold (1 = one word at a time)
}
const CAPTION_BASE: CaptionStyle = {
  name: 'Clean',
  font: 'Arial',
  size: 4.2,
  color: '#ffffff',
  bold: true,
  italic: false,
  outline: 8,
  outlineColor: '#000000',
  shadow: false,
  box: false,
  boxColor: '#000000',
  boxOpacity: 0.75,
  y: 0.8,
  uppercase: false,
  highlight: false,
  highlightColor: '#ffe600',
  maxChars: 30
}
export interface SavedCaptionStyle {
  name: string
  style: CaptionStyle
}
// The user's own saved looks. Kept in one file with the editor (not in a project), so every
// video can use them and they move to another PC with the editor folder.
export interface StyleLibrary {
  text: SavedTextStyle[]
  captions: SavedCaptionStyle[]
}
// Drag-on caption styles. Each is a full starting point; every value can be changed afterwards.
export const CAPTION_STYLES: CaptionStyle[] = [
  CAPTION_BASE,
  { ...CAPTION_BASE, name: 'Boxed', font: 'Segoe UI', size: 3.8, outline: 0, box: true, maxChars: 32 },
  { ...CAPTION_BASE, name: 'Pop', font: 'Impact', size: 6, bold: false, outline: 10, uppercase: true, highlight: true, y: 0.72, maxChars: 14 },
  { ...CAPTION_BASE, name: 'Karaoke', font: 'Arial Black', size: 4.4, bold: false, highlight: true, highlightColor: '#35e06f', maxChars: 22 },
  { ...CAPTION_BASE, name: 'One word', font: 'Impact', size: 8, bold: false, outline: 10, uppercase: true, y: 0.68, maxChars: 1 }
]
export interface Captions {
  on: boolean
  style: CaptionStyle
  vocab?: string // names and words the speech engine should get right
}

// ---- keyframes ----
// How a move leaves a keyframe on its way to the next one.
export type Ease = 'linear' | 'in' | 'out' | 'inout' | 'hold' | 'in3' | 'out3' | 'inout3'
export interface Key {
  t: number // seconds from the start of the clip
  v: number
  ease?: Ease // missing = linear (an even move)
}
// What can be animated: where the picture sits (x, y: its centre, 0..1 of the frame), its size
// (video: 1 = fits the frame; text: 1 = its own size), how solid it is (0..1), and a sound's volume.
// Shapes can also turn (rotation, degrees) and change width and height (w, h: 0..1 of the frame).
export type KeyProp = 'x' | 'y' | 'scale' | 'opacity' | 'volume' | 'rotation' | 'w' | 'h' | 'speed' | MaskKeyProp | SceneKeyProp
// a 3D shot: its camera ("cam.orbit", "cam.lens" ...) and each of its subjects ("s1.x", "s1.turn" ...) have
// keyframes under names with a dot in them (see shared/scene.ts). Go through keyPropsOf(clip) for the
// keyframe names a clip HAS: the plain list KEY_PROPS cannot hold these.
export type SceneKeyProp = `${string}.${string}`
// a mask that moves over time: its place, size, turn and soft edge can have keyframes like anything else
export type MaskKeyProp = 'maskX' | 'maskY' | 'maskW' | 'maskH' | 'maskTurn' | 'maskSoft'

// ---- shapes ----
// A shape clip: a rectangle, circle, triangle or line drawn by the editor, in a color or a gradient.
export interface ShapeProps {
  type: 'rect' | 'ellipse' | 'triangle' | 'line'
  x: number // where its anchor sits, 0..1 of the frame
  y: number
  w: number // width, 0..1 of the frame's width
  h: number // height, 0..1 of the frame's height (a line: its thickness)
  anchor: 'center' | 'left' | 'right' | 'top' | 'bottom' // which point x / y name; it grows and turns about that point
  rotation: number // degrees
  fill: string // "#rrggbb"
  fillAlpha: number // 0..1: how solid the color is
  noFill: boolean // outline only
  gradient: 'none' | 'linear' | 'radial'
  fill2: string // the gradient's second color (a linear one runs from fill to fill2; a radial one from the middle out)
  fill2Alpha: number
  angle: number // direction of a linear gradient, degrees (0 = left to right, 90 = top to bottom)
  stroke: string
  strokeWidth: number // outline thickness, percent of the frame height (0 = none)
  radius: number // rounded corners, 0..1 (1 = as round as it gets); for a line: round ends
  opacity: number
  name?: string // what the clip is called on the timeline
}
export const DEFAULT_SHAPE: ShapeProps = {
  type: 'rect',
  x: 0.5,
  y: 0.5,
  w: 0.5,
  h: 0.14,
  anchor: 'center',
  rotation: 0,
  fill: '#ffffff',
  fillAlpha: 1,
  noFill: false,
  gradient: 'none',
  fill2: '#000000',
  fill2Alpha: 1,
  angle: 0,
  stroke: '#000000',
  strokeWidth: 0,
  radius: 0,
  opacity: 1
}
// Clips the editor draws itself (they have no media file).
// (an adjustment layer has no media file either: its picture is everything on the tracks under it)
export const isDrawn = (c: { kind?: string }): boolean => c.kind === 'text' || c.kind === 'shape' || c.kind === 'adjust' || c.kind === 'scene'

// An animated title: one of the motion presets (see motion-text.ts), with its colors.
export interface TextAnim {
  preset: string // "Stomp", "Glitch", "Split Reveal", ...
  accent?: string // the preset's second color (missing = the preset's own)
  second?: string // a third color, for presets that use one (Stack Build)
  speed?: number // 2 = twice as fast, 0.5 = half speed (missing = as approved)
  delay?: number // seconds the title waits before it starts moving
  out?: boolean // also play it backwards at the end of the clip, so the title leaves the way it came
  set?: Record<string, number> // the preset's own settings that were changed (see MOTION_PRESETS[].knobs)
}

// Where a video or picture clip sits in the frame. Missing = it fits inside the frame, centred.
export interface Transform {
  x: number // centre of the picture, 0..1 of the frame width (0.5 = middle)
  y: number
  scale: number // 1 = the whole picture fits inside the frame
  cropL: number // part cut off each side, 0..1 of the picture
  cropT: number
  cropR: number
  cropB: number
  opacity: number // 0..1
  rotation?: number // degrees, clockwise, around the picture's centre (default 0)
  flipH?: boolean // mirrored left to right
  flipV?: boolean // upside down
}

export interface Clip {
  id: string
  mediaId: string
  trackId: string
  start: number // position on the timeline
  in: number // source in point
  duration: number // length on the timeline
  volume: number // 1 = 100% (audio clips)
  linkId?: string // a video clip and its own audio share a linkId
  name?: string
  color?: ClipColor // color correction (video clips); missing = untouched
  kind?: 'text' | 'shape' | 'adjust' | 'scene' // a clip without a media file: a title, a shape, an adjustment layer, or a 3D shot
  fx?: import('./fx').ClipFx // blur and sharpen (video, pictures and adjustment layers)
  adjust?: { amount: number } // an adjustment layer: its colour and effects go on everything under it; amount 0..1 = how strongly
  fromStyle?: string // an adjustment layer that is the color of a video style (its name); using another style takes its place (shared/video-styles.ts)
  text?: TextProps
  shape?: ShapeProps
  scene?: import('./scene').SceneProps // a 3D shot (kind "scene"): a camera and stand-ins, drawn by the editor (shared/scene.ts)
  anim?: TextAnim // text clips: animate with a motion preset
  transform?: Transform // position / size / crop / opacity (video and picture clips)
  fadeIn?: number // seconds: the picture fades in from nothing, the sound from silence
  fadeOut?: number
  denoise?: import('./audio').DenoiseLevel // a sound clip: noise reduction (missing = off); see main/clean.ts
  stabilize?: import('./stabilize').StabilizeLevel // a video clip: the shake taken out (missing = off); see shared/stabilize.ts
  channels?: import('./audio').ClipChannels // a sound clip: which side of the recording plays from both speakers (missing = as recorded)
  dissolve?: number // seconds: cross dissolve from the clip right before this one on the same track
  keys?: Partial<Record<KeyProp, Key[]>> // keyframes: a property with keyframes follows them instead of its plain setting
  speed?: number // 2 = twice as fast, 0.5 = slow motion (missing = normal). The sound keeps its pitch.
  transition?: import('./transitions').Transition // the kind of transition `dissolve` seconds long (missing = a plain cross dissolve)
  blend?: import('./blend').BlendMode // how its picture mixes with what is under it (missing = normal)
  mask?: import('./mask').ClipMask // the part of it that shows (missing = all of it)
  off?: true // turned off: it stays on the timeline but is not shown, not heard and not exported
  duck?: { amount: number; fade: number; gap: number; under?: string[] } // music that drops under talking: the settings its volume keyframes were made from (see audio.ts)
  freeze?: true // a freeze frame: the picture at `in` held for the whole clip (no sound)
  // plays backwards. Its `in` then counts in the file's MIRROR (the last frame first), so trims, splits and speed
  // work unchanged; see shared/reverse.ts. Footage and sound from a file only. Use setReverse, never set it by hand.
  reverse?: true
}

// How many seconds of the source go by per second of timeline (0 for a freeze frame).
// A clip that plays: not turned off.
export const isOn = (c: Clip): boolean => !c.off
// (for a clip whose speed changes over its length, this is its plain setting: use speedAt for the speed at a moment)
export const clipSpeed = (c: Clip): number => (c.freeze ? 0 : c.speed && c.speed > 0 ? c.speed : 1)

// ---- a speed that changes over the clip (a speed ramp) ----
// Keyframes on "speed" (clip.keys.speed: clip time -> speed, 1 = normal). The curve is taken as
// straight stretches ("pieces"): an even move between two keyframes is one piece, an eased one is
// cut into eight. The preview, the export and every trim work from these same pieces, so they
// agree on which moment of the file shows when.
export interface SpeedPiece {
  t0: number // clip time where the piece starts and ends
  t1: number
  v0: number // the speed at its start and at its end (straight in between)
  v1: number
  r0: number // seconds of the file gone by at t0, counted from the first keyframe
}
export const SPEED_LIMITS: [number, number] = [0.1, 16]
const speedCache = new WeakMap<Key[], SpeedPiece[]>()
export function speedPieces(c: Clip): SpeedPiece[] | null {
  const keys = c.keys?.speed
  if (c.freeze || !keys || !keys.length) return null
  let P = speedCache.get(keys)
  if (P) return P
  const fit = (v: number) => Math.max(SPEED_LIMITS[0], Math.min(SPEED_LIMITS[1], v))
  const out: SpeedPiece[] = []
  let r = 0
  const push = (t0: number, t1: number, v0: number, v1: number) => {
    if (t1 - t0 <= 1e-9) return
    out.push({ t0, t1, v0, v1, r0: r })
    r += ((v0 + v1) / 2) * (t1 - t0)
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (a.ease === 'hold') push(a.t, b.t, fit(a.v), fit(a.v))
    else if (!a.ease || a.ease === 'linear') push(a.t, b.t, fit(a.v), fit(b.v))
    else {
      const N = 8
      for (let j = 0; j < N; j++) {
        const u0 = j / N
        const u1 = (j + 1) / N
        push(a.t + (b.t - a.t) * u0, a.t + (b.t - a.t) * u1, fit(a.v + (b.v - a.v) * easeAt(a.ease, u0)), fit(a.v + (b.v - a.v) * easeAt(a.ease, u1)))
      }
    }
  }
  // (a single keyframe is an even speed: one piece of no length, so "before" and "after" below cover everything)
  if (!out.length) out.push({ t0: keys[0].t, t1: keys[0].t, v0: fit(keys[0].v), v1: fit(keys[0].v), r0: 0 })
  P = out
  speedCache.set(keys, P)
  return P
}
const pieceEnd = (q: SpeedPiece) => q.r0 + ((q.v0 + q.v1) / 2) * (q.t1 - q.t0)
// seconds of the file gone by at clip time t, counted from the first keyframe (negative before it)
function rawAt(P: SpeedPiece[], t: number): number {
  const first = P[0]
  if (t <= first.t0) return (t - first.t0) * first.v0
  for (const q of P) {
    if (t < q.t1) {
      const d = t - q.t0
      return q.r0 + q.v0 * d + (((q.v1 - q.v0) / (q.t1 - q.t0)) * d * d) / 2
    }
  }
  const last = P[P.length - 1]
  return pieceEnd(last) + (t - last.t1) * last.v1
}
function rawInverse(P: SpeedPiece[], r: number): number {
  const first = P[0]
  if (r <= 0) return first.t0 + r / first.v0
  for (const q of P) {
    const len = q.t1 - q.t0
    if (len > 1e-9 && r < pieceEnd(q)) {
      const k = (q.v1 - q.v0) / len
      const d = Math.abs(k) < 1e-9 ? (r - q.r0) / q.v0 : (Math.sqrt(Math.max(0, q.v0 * q.v0 + 2 * k * (r - q.r0))) - q.v0) / k
      return q.t0 + d
    }
  }
  const last = P[P.length - 1]
  return last.t1 + (r - pieceEnd(last)) / last.v1
}
export const hasSpeedRamp = (c: Clip): boolean => !c.freeze && !!c.keys?.speed?.length
// Seconds of the file gone by, from the clip's `in`, at clip time `local` (seconds from the clip's start).
export function sourceOffset(c: Clip, local: number): number {
  if (c.freeze) return 0
  const P = speedPieces(c)
  if (!P) return local * (c.speed && c.speed > 0 ? c.speed : 1)
  return rawAt(P, local) - rawAt(P, 0)
}
// The other way round: the clip time at which `s` seconds of the file (from `in`) have gone by.
export function localAtOffset(c: Clip, s: number): number {
  if (c.freeze) return 0
  const P = speedPieces(c)
  if (!P) return s / (c.speed && c.speed > 0 ? c.speed : 1)
  return rawInverse(P, s + rawAt(P, 0))
}
// The speed at clip time `local`.
export function speedAt(c: Clip, local: number): number {
  if (c.freeze) return 0
  const P = speedPieces(c)
  if (!P) return clipSpeed(c)
  if (local <= P[0].t0) return P[0].v0
  for (const q of P) if (local < q.t1) return q.v0 + ((q.v1 - q.v0) * (local - q.t0)) / (q.t1 - q.t0)
  return P[P.length - 1].v1
}
// localAtOffset written out for ffmpeg: the clip time as an expression of S, itself an expression
// for the seconds of the file gone by since `in`. null: the clip has an even speed.
export function localAtOffsetExpr(c: Clip, S: string): string | null {
  const P = speedPieces(c)
  if (!P) return null
  const f = (x: number) => (Math.round(x * 1e7) / 1e7).toString()
  const r = `(${S}+(${f(rawAt(P, 0))}))`
  const first = P[0]
  const last = P[P.length - 1]
  let out = `(${f(last.t1)}+(${r}-(${f(pieceEnd(last))}))/${f(last.v1)})`
  for (let i = P.length - 1; i >= 0; i--) {
    const q = P[i]
    const len = q.t1 - q.t0
    if (len <= 1e-9) continue
    const k = (q.v1 - q.v0) / len
    const seg = Math.abs(k) < 1e-9 ? `(${f(q.t0)}+(${r}-(${f(q.r0)}))/${f(q.v0)})` : `(${f(q.t0)}+(sqrt(max(0,${f(q.v0 * q.v0)}+(${f(2 * k)})*(${r}-(${f(q.r0)}))))-${f(q.v0)})/(${f(k)}))`
    out = `if(lt(${r},${f(pieceEnd(q))}),${seg},${out})`
  }
  return `if(lte(${r},0),(${f(first.t0)}+${r}/${f(first.v0)}),${out})`
}
// The moment of the source file that shows at timeline time t.
export const sourceAt = (c: Clip, t: number): number => c.in + sourceOffset(c, t - c.start)

// A note pinned to a frame: "this text is wrong", "cut earlier here".
// The user circles something in the viewer; the AI reads the note and answers it.
export interface NoteArea {
  x: number // left edge, 0..1 of the frame width
  y: number // top edge, 0..1 of the frame height
  w: number
  h: number
}

// A marker: a named point on the timeline (M adds one at the playhead). Lighter than a note:
// no picture, nothing for the AI to answer, just a place to jump to and snap to.
export interface Marker {
  id: string
  time: number // seconds on the timeline
  name?: string
  color?: string // "#rrggbb"
  end?: number // a marker stretched over a section: where the section ends (missing = a point)
  note?: string // notes about it, shown when the marker is opened
}
export const MARKER_COLORS = ['#f2c94c', '#eb5757', '#6fcf97', '#56ccf2', '#bb6bd9', '#f2994a']
export interface Note {
  id: string
  time: number // seconds on the timeline
  text: string
  author: 'user' | 'ai'
  area?: NoteArea // the circled part of the frame (an ellipse inside this box)
  image?: string // picture of the frame with the circle, relative to the project folder
  resolved: boolean
  reply?: string // the answer (usually from the AI)
  created: string // ISO date
  sent?: string // when it was handed to an AI (ISO date); missing = no AI has been given it yet
}
// The three things a note of the owner's can be for an AI, besides answered and done:
// waiting = written, not handed over yet (it goes with "Send notes");
// unanswered = handed over, and no reply came back.
const open = (n: Note): boolean => n.author !== 'ai' && !n.resolved && !n.reply
export const noteWaiting = (n: Note): boolean => open(n) && !n.sent
export const noteUnanswered = (n: Note): boolean => open(n) && !!n.sent

export interface ProjectSettings {
  width: number
  height: number
  fps: number
  master?: number // the mixer's master volume for this sequence (plain gain, 1 = unchanged)
}

export interface Project {
  format: 'vedit'
  version: 1
  name: string
  settings: ProjectSettings
  media: MediaItem[]
  tracks: Track[] // order: video tracks first (V1 = bottom), then audio tracks
  clips: Clip[]
  // In/Out range, like Premiere and Resolve. inPoint is the first frame's time,
  // outPoint is where the range ENDS (the frame at outPoint is not included).
  inPoint?: number | null
  outPoint?: number | null
  notes?: Note[]
  markers?: Marker[] // points on the timeline to find again and to snap to
  transcripts?: Record<string, Transcript> // by media id
  proxyOffer?: 'no' // the owner asked not to be offered lighter copies of heavy footage in this project
  bins?: MediaBin[]
  captions?: Captions
  // Several sequences (see sequences.ts): everything above about the timeline is the OPEN one;
  // the others wait here, and `sequence` says which one is open.
  sequences?: import('./sequences').Sequence[]
  sequence?: { id: string; name: string; at: number }
}

export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

export function emptyProject(name = 'Untitled'): Project {
  return {
    format: 'vedit',
    version: 1,
    name,
    settings: { width: 1920, height: 1080, fps: 30 },
    media: [],
    tracks: [
      { id: 'V1', kind: 'video', name: 'V1', muted: false, hidden: false, locked: false },
      { id: 'V2', kind: 'video', name: 'V2', muted: false, hidden: false, locked: false },
      { id: 'V3', kind: 'video', name: 'V3', muted: false, hidden: false, locked: false },
      { id: 'A1', kind: 'audio', name: 'A1', muted: false, hidden: false, locked: false },
      { id: 'A2', kind: 'audio', name: 'A2', muted: false, hidden: false, locked: false },
      { id: 'A3', kind: 'audio', name: 'A3', muted: false, hidden: false, locked: false }
    ],
    clips: []
  }
}

export function clipEnd(c: Clip): number {
  return c.start + c.duration
}

export function projectDuration(p: Project): number {
  let d = 0
  for (const c of p.clips) d = Math.max(d, clipEnd(c))
  return d
}

// The marked In/Out range, or null when nothing is marked. A missing In means
// "from the start", a missing Out means "to the end".
export function rangeOf(p: Project): { start: number; end: number } | null {
  if (p.inPoint == null && p.outPoint == null) return null
  const start = Math.max(0, p.inPoint ?? 0)
  const end = p.outPoint ?? projectDuration(p)
  return end > start ? { start, end } : null
}

// The part of the timeline between start and end, moved to begin at 0. Used to export a range.
export function sliceProject(p: Project, start: number, end: number): Project {
  const clips: Clip[] = []
  for (const c of p.clips) {
    const s = Math.max(c.start, start)
    const e = Math.min(clipEnd(c), end)
    if (e - s <= 1e-6) continue
    const piece: Clip = { ...c, start: s - start, in: sourceAt(c, s), duration: e - s }
    // a fade that belongs to an edge that was cut away does not start over at the new edge
    if (s > c.start + 1e-6) {
      delete piece.fadeIn
      delete piece.dissolve
    }
    if (e < clipEnd(c) - 1e-6) delete piece.fadeOut
    clips.push(piece)
  }
  return { ...p, clips, inPoint: null, outPoint: null }
}

// Folder layout used by "Package Project"
export const PACKAGE_FOLDERS: Record<MediaKind, string> = {
  video: 'Footage',
  audio: 'Audio',
  image: 'Graphics'
}

// The captions for an export, drawn by the editor as a strip of transparent pictures:
// each item is shown for `frames` frames, one after the other, starting at the first frame.
export interface CaptionLayer {
  top: number // where the strip sits in the frame, in pixels from the top
  blank: string // PNG data URL of an empty strip
  items: { png?: string; frames: number }[] // no png = nothing on screen
}

export interface ExportRange {
  start: number
  end: number
}

// A text clip for the export: one PNG (data URL) for a still title, or for an animated one the
// run of pictures it goes through, each shown for a number of frames, starting where the clip
// starts showing in the export.
export type TextPicture = string | { images: string[]; items: { image: number; frames: number }[] }

export interface ExportOptions {
  outputPath: string
  crf: number
  textImages?: Record<string, TextPicture> // clip id -> the picture(s) of each text clip, drawn by the editor
  captionLayer?: CaptionLayer | null
  range?: ExportRange | null // export only this part of the timeline
  loudness?: number | null // bring the whole mix to this loudness (LUFS, for example -14); missing = leave it as mixed
  output?: import('./export-presets').ExportOutput // the kind of file to make (size, format, quality); missing = MP4 at the sequence's own size
  workDir?: string // (set by the exporter) a folder for the small files a render needs
  luts?: Map<string, { files: string[]; deep: boolean }> // (set by the exporter) clip id -> its LUTs in order, written into workDir
  // (set by the exporter) clip id -> a stabilized clip: the stretch of its file to read (ffmpeg's -ss and -t, and where that starts) and the filter that steadies it
  stable?: Map<string, { ss: string; t: string; from: number; filter: string }>
  // (set by the exporter) media id -> a video file with see-through parts: the ffmpeg decoder that keeps them
  alpha?: Map<string, string>
  encoder?: import('./export-presets').EncodeWith // who makes the video file (main fills in the owner's setting when it is left out)
  // (set by the exporter) the graphics card makes the video file: its encoder with every setting, and the pixel layout it takes
  card?: { args: string[]; pix: string }
}

export interface RelinkCandidate {
  mediaId: string
  path: string
  sizeMatches: boolean
}
