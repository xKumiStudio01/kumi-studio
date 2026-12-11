// Video styles: the look of a whole video as ONE package that goes on in one click (2026-12-08).
// The owner's wish, after seeing the other free "AI editors" lead with a library of styles: pick a
// style and the captions, the titles, how titles come in, the transitions and the color all change
// together; and the look of a finished video can be saved as a style for the next one.
//
// A style is plain data and adds NOTHING new to how a video is drawn. Each part only sets things the
// editor already has, so everything stays editable afterwards and one undo takes the whole style off:
//   captions    -> project.captions.style
//   titles      -> the look of every title (font, colors, outline, shadow, box). A title keeps its
//                  words, its size and its place.
//   motion      -> how short titles come in (a motion preset). Longer titles keep what they have.
//   transitions -> the kind of every transition that is already there. A plain cut stays a plain cut.
//   color       -> ONE adjustment layer over the whole video, above the footage and below the titles
//                  ("Style color"). Each clip's own color is not touched; deleting the layer takes
//                  the style's color off. A style's color has no LUT files (a LUT is a file that may
//                  not be on the next computer).
// Styles belong to the EDITOR (user/video-styles.json), like saved title looks and templates.
// Not in a style on purpose: the level of the music. The editor cannot yet tell a music clip from a
// voice recording, and turning the wrong one down would be a bad surprise.
import { CAPTION_STYLES, CaptionStyle, Clip, ClipColor, cleanWheels, clipEnd, COLOR_LOOKS, Project, slidersNeutral, TextProps } from './project'
import { cleanTransition, Transition, transitionLabel, TRANSITIONS } from './transitions'

export type StylePart = 'captions' | 'titles' | 'motion' | 'transitions' | 'color'
export const STYLE_PARTS: { id: StylePart; name: string }[] = [
  { id: 'captions', name: 'Captions' },
  { id: 'titles', name: 'Titles' },
  { id: 'motion', name: 'Title animation' },
  { id: 'transitions', name: 'Transitions' },
  { id: 'color', name: 'Color' }
]
// the part of a title's settings that is "its look" (not its words, size or place)
export type TitleLook = Pick<TextProps, 'font' | 'color' | 'bold' | 'italic' | 'outline' | 'outlineColor' | 'shadow' | 'box' | 'boxColor' | 'boxOpacity'>
const LOOK_KEYS: (keyof TitleLook)[] = ['font', 'color', 'bold', 'italic', 'outline', 'outlineColor', 'shadow', 'box', 'boxColor', 'boxOpacity']
export interface StyleMotion {
  preset: string // a motion preset by name ("Stomp")
  accent?: string
  second?: string
  out?: boolean
  words?: number // only titles with at most this many words get it (missing = 4)
}
export interface VideoStyle {
  name: string
  what?: string // one plain sentence
  captions?: CaptionStyle
  title?: TitleLook
  motion?: StyleMotion
  transition?: Transition
  color?: ClipColor // the sliders and wheels only, never LUTs
  builtin?: true
}
export const STYLE_NAME_LETTERS = 40
export const STYLE_COUNT = 40
export const MOTION_WORDS = 4
// the name the color layer of a style carries on the timeline
export const styleLayerName = (style: string) => `Style color (${style})`

const cap = (name: string, patch: Partial<CaptionStyle> = {}): CaptionStyle => ({ ...(CAPTION_STYLES.find((c) => c.name === name) || CAPTION_STYLES[0]), ...patch })
const look = (patch: Partial<TitleLook>): TitleLook => ({ font: 'Arial', color: '#ffffff', bold: true, italic: false, outline: 0, outlineColor: '#000000', shadow: true, box: false, boxColor: '#000000', boxOpacity: 0.75, ...patch })

// Ready-made styles. Each is a starting point: every value can be changed afterwards, and a changed
// video can be saved as a style of the owner's own.
export const BUILTIN_VIDEO_STYLES: VideoStyle[] = [
  {
    name: 'Clean talking head',
    what: 'Calm and easy to read: boxed captions, plain white titles, soft dissolves, a touch more contrast.',
    captions: cap('Boxed'),
    title: look({ font: 'Segoe UI' }),
    transition: { kind: 'dissolve' },
    color: { brightness: 1, contrast: 1.06, saturation: 1.05 },
    builtin: true
  },
  {
    name: 'Bold shorts',
    what: 'Loud and fast for Reels, TikTok and Shorts: big captions a few words at a time, yellow titles that stomp in, punchy color.',
    captions: cap('Pop'),
    title: look({ font: 'Impact', color: '#ffe100', bold: false, outline: 9, shadow: false }),
    motion: { preset: 'Stomp', words: 3 },
    transition: { kind: 'zoom' },
    color: { ...COLOR_LOOKS.Punchy },
    builtin: true
  },
  {
    name: 'Karaoke',
    what: 'The word being spoken lights up green. Heavy titles, a push between scenes, bright color.',
    captions: cap('Karaoke'),
    title: look({ font: 'Arial Black', bold: false, outline: 7, shadow: false }),
    transition: { kind: 'push', dir: 'left' },
    color: { brightness: 1, contrast: 1.1, saturation: 1.2 },
    builtin: true
  },
  {
    name: 'Documentary',
    what: 'Quiet and serious: small clean captions, serif titles, dips to black, slightly warm and muted color.',
    captions: cap('Clean', { size: 3.6, outline: 5 }),
    title: look({ font: 'Georgia', bold: false }),
    transition: { kind: 'dipBlack' },
    color: { brightness: 1, contrast: 1.08, saturation: 0.9, temperature: 0.08, blacks: 0.03 },
    builtin: true
  },
  {
    name: 'Soft vlog',
    what: 'Warm and friendly: soft captions, light titles, slow dissolves, gentle warm color.',
    captions: cap('Clean', { font: 'Segoe UI', outline: 4, shadow: true }),
    title: look({ font: 'Segoe UI', bold: false }),
    transition: { kind: 'dissolve' },
    color: { ...COLOR_LOOKS.Soft, temperature: 0.12 },
    builtin: true
  },
  {
    name: 'Black & white film',
    what: 'No color at all, strong contrast, serif titles and dips to black.',
    captions: cap('Clean'),
    title: look({ font: 'Georgia', bold: false, italic: true }),
    transition: { kind: 'dipBlack' },
    color: { ...COLOR_LOOKS['Black & white'] },
    builtin: true
  }
]

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const styleNameOf = (name: unknown): string => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, STYLE_NAME_LETTERS) : '')
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const num = (v: unknown, lo: number, hi: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def)

// A color for a style: the sliders and the wheels, never LUT files. undefined = changes nothing.
export function styleColor(c?: ClipColor | null): ClipColor | undefined {
  if (!c) return undefined
  const out: ClipColor = { brightness: num(c.brightness, 0, 3, 1), contrast: num(c.contrast, 0, 3, 1), saturation: num(c.saturation, 0, 2, 1) }
  if (c.temperature) out.temperature = num(c.temperature, -1, 1, 0)
  if (c.tint) out.tint = num(c.tint, -1, 1, 0)
  if (c.exposure) out.exposure = num(c.exposure, -4, 4, 0)
  if (c.gamma !== undefined && c.gamma !== 1) out.gamma = num(c.gamma, 0.2, 4, 1)
  if (c.blacks) out.blacks = num(c.blacks, -1, 1, 0)
  const wheels = cleanWheels(c.wheels)
  if (wheels) out.wheels = wheels
  return slidersNeutral(out) ? undefined : out
}
export const titleLookOf = (t: TextProps): TitleLook => Object.fromEntries(LOOK_KEYS.map((k) => [k, t[k]])) as unknown as TitleLook

// Make a style out of whatever was read from a file or handed over by a command: only real parts
// stay. null = not a style (no name, or nothing in it).
export function cleanVideoStyle(v: unknown): VideoStyle | null {
  const o = (v || {}) as Record<string, unknown>
  const name = styleNameOf(o.name)
  if (!name) return null
  const out: VideoStyle = { name }
  if (typeof o.what === 'string' && o.what.trim()) out.what = o.what.replace(/\s+/g, ' ').trim().slice(0, 200)
  const c = o.captions as Partial<CaptionStyle> | undefined
  if (c && typeof c === 'object' && typeof c.font === 'string') {
    const base = CAPTION_STYLES[0]
    out.captions = {
      name: styleNameOf(c.name) || base.name,
      font: c.font.slice(0, 80),
      size: num(c.size, 1, 30, base.size),
      color: isHex(c.color) ? c.color : base.color,
      bold: !!c.bold,
      italic: !!c.italic,
      outline: num(c.outline, 0, 40, base.outline),
      outlineColor: isHex(c.outlineColor) ? c.outlineColor : base.outlineColor,
      shadow: !!c.shadow,
      box: !!c.box,
      boxColor: isHex(c.boxColor) ? c.boxColor : base.boxColor,
      boxOpacity: num(c.boxOpacity, 0, 1, base.boxOpacity),
      y: num(c.y, 0, 1, base.y),
      uppercase: !!c.uppercase,
      highlight: !!c.highlight,
      highlightColor: isHex(c.highlightColor) ? c.highlightColor : base.highlightColor,
      maxChars: Math.round(num(c.maxChars, 1, 80, base.maxChars))
    }
  }
  const t = o.title as Partial<TitleLook> | undefined
  if (t && typeof t === 'object' && typeof t.font === 'string') {
    out.title = look({
      font: t.font.slice(0, 80),
      ...(isHex(t.color) ? { color: t.color } : {}),
      bold: !!t.bold,
      italic: !!t.italic,
      outline: num(t.outline, 0, 40, 0),
      ...(isHex(t.outlineColor) ? { outlineColor: t.outlineColor } : {}),
      shadow: !!t.shadow,
      box: !!t.box,
      ...(isHex(t.boxColor) ? { boxColor: t.boxColor } : {}),
      boxOpacity: num(t.boxOpacity, 0, 1, 0.75)
    })
  }
  const m = o.motion as Partial<StyleMotion> | undefined
  if (m && typeof m === 'object' && typeof m.preset === 'string' && m.preset.trim()) {
    out.motion = { preset: m.preset.trim().slice(0, 40) }
    if (isHex(m.accent)) out.motion.accent = m.accent
    if (isHex(m.second)) out.motion.second = m.second
    if (m.out) out.motion.out = true
    if (typeof m.words === 'number') out.motion.words = Math.round(num(m.words, 1, 40, MOTION_WORDS))
  }
  const tr = o.transition as Partial<Transition> | undefined
  if (tr && typeof tr === 'object' && TRANSITIONS.some((x) => x.id === tr.kind)) out.transition = cleanTransition(tr)
  const color = styleColor(o.color as ClipColor | undefined)
  if (color) out.color = color
  return out.captions || out.title || out.motion || out.transition || out.color ? out : null
}
export function cleanVideoStyles(list: unknown): VideoStyle[] {
  const out: VideoStyle[] = []
  for (const v of Array.isArray(list) ? list : []) {
    const s = cleanVideoStyle(v)
    if (s && !out.some((x) => sameName(x.name, s.name)) && out.length < STYLE_COUNT) out.push(s)
  }
  return out
}
// Every style there is: the owner's own first-class (one with the name of a ready-made style takes
// its place), then the ready-made ones.
export function allVideoStyles(own: VideoStyle[]): VideoStyle[] {
  return [...BUILTIN_VIDEO_STYLES.filter((b) => !own.some((x) => sameName(x.name, b.name))), ...own]
}
export const findVideoStyle = (own: VideoStyle[], name: string): VideoStyle | undefined => allVideoStyles(own).find((s) => sameName(s.name, String(name ?? '')))
export const partsOf = (s: VideoStyle): StylePart[] =>
  STYLE_PARTS.map((p) => p.id).filter((p) => (p === 'captions' ? !!s.captions : p === 'titles' ? !!s.title : p === 'motion' ? !!s.motion : p === 'transitions' ? !!s.transition : !!s.color))

// What a color does, in a few words.
export function colorWords(c?: ClipColor): string {
  if (!c) return ''
  const w: string[] = []
  if (c.saturation === 0) w.push('black and white')
  else if (c.saturation > 1.02) w.push('more color')
  else if (c.saturation < 0.98) w.push('less color')
  if (c.contrast > 1.02) w.push('more contrast')
  else if (c.contrast < 0.98) w.push('softer contrast')
  if (c.brightness > 1.02 || (c.exposure || 0) > 0.02) w.push('brighter')
  else if (c.brightness < 0.98 || (c.exposure || 0) < -0.02) w.push('darker')
  if ((c.temperature || 0) > 0.02) w.push('warmer')
  else if ((c.temperature || 0) < -0.02) w.push('cooler')
  if ((c.blacks || 0) > 0.01) w.push('faded darks')
  if (c.wheels) w.push('color wheels')
  if ((c.tint || 0) !== 0 || (c.gamma ?? 1) !== 1) w.push('fine color changes')
  return w.join(', ') || 'a small color change'
}
// What is in a style, part by part, in words (for the cards in the window and for an AI).
export function styleParts(s: VideoStyle): { part: StylePart; name: string; what: string }[] {
  const out: { part: StylePart; name: string; what: string }[] = []
  const nm = (p: StylePart) => STYLE_PARTS.find((x) => x.id === p)!.name
  if (s.captions) {
    const c = s.captions
    out.push({
      part: 'captions',
      name: nm('captions'),
      what: `${c.font}${c.uppercase ? ', capitals' : ''}${c.box ? ', in a box' : ''}${c.highlight ? ', the spoken word lights up' : ''}${c.maxChars <= 1 ? ', one word at a time' : c.maxChars <= 16 ? ', a few words at a time' : ''}`
    })
  }
  if (s.title) out.push({ part: 'titles', name: nm('titles'), what: `${s.title.font}${s.title.bold ? ' bold' : ''}${s.title.italic ? ' italic' : ''}${s.title.outline ? ', outlined' : ''}${s.title.box ? ', in a box' : ''}${s.title.shadow ? ', with a shadow' : ''}` })
  if (s.motion) out.push({ part: 'motion', name: nm('motion'), what: `${s.motion.preset}, on titles of up to ${s.motion.words ?? MOTION_WORDS} words` })
  if (s.transition) out.push({ part: 'transitions', name: nm('transitions'), what: transitionLabel(s.transition) })
  if (s.color) out.push({ part: 'color', name: nm('color'), what: colorWords(s.color) })
  return out
}

const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length
// the footage of the open sequence: clips with a file (or a sequence) behind them, on video tracks
export function footageClips(p: Project): Clip[] {
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  return p.clips.filter((c) => video.has(c.trackId) && !c.kind)
}
// What using a style on this video would change, counted, before anything is changed.
export interface StyleEffect {
  captions: boolean // the caption look would be set
  titles: number
  titlesLocked: number // titles on a locked track: left alone
  motion: number
  motionLong: number // titles with too many words for the animation
  transitions: number
  color: boolean // there is footage to lay the color over
}
export function styleEffect(p: Project, s: VideoStyle): StyleEffect {
  const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id))
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const titles = p.clips.filter((c) => c.kind === 'text' && c.text)
  const open = titles.filter((c) => !locked.has(c.trackId))
  const max = s.motion?.words ?? MOTION_WORDS
  return {
    captions: !!s.captions,
    titles: s.title ? open.length : 0,
    titlesLocked: s.title || s.motion ? titles.length - open.length : 0,
    motion: s.motion ? open.filter((c) => wordsIn(c.text!.text) <= max).length : 0,
    motionLong: s.motion ? open.filter((c) => wordsIn(c.text!.text) > max).length : 0,
    transitions: s.transition ? p.clips.filter((c) => video.has(c.trackId) && !locked.has(c.trackId) && (c.dissolve || 0) > 0).length : 0,
    color: !!s.color && footageClips(p).length > 0
  }
}

// The look of the open video as a style: what its captions, its titles, its transitions and its
// color are now. `from` says in words where each part was taken from. Parts the video does not
// have are left out of the style.
export function styleOfProject(p: Project, name: string, what?: string): { style: VideoStyle | null; from: Partial<Record<StylePart, string>> } {
  const from: Partial<Record<StylePart, string>> = {}
  const raw: Record<string, unknown> = { name, what }
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const byStart = [...p.clips].sort((a, b) => a.start - b.start)
  if (p.captions?.style) {
    raw.captions = p.captions.style
    from.captions = `the captions of this video (${p.captions.style.name})`
  }
  // the look most titles share; the first title when they all differ
  const titles = byStart.filter((c) => c.kind === 'text' && c.text)
  if (titles.length) {
    const key = (c: Clip) => JSON.stringify(titleLookOf(c.text!))
    const count = new Map<string, number>()
    for (const c of titles) count.set(key(c), (count.get(key(c)) || 0) + 1)
    const best = titles.reduce((a, b) => ((count.get(key(b)) || 0) > (count.get(key(a)) || 0) ? b : a))
    raw.title = titleLookOf(best.text!)
    from.titles = titles.length === 1 ? `the title "${best.text!.text.split('\n')[0].slice(0, 30)}"` : `the look ${count.get(key(best))} of the ${titles.length} titles have`
    const moving = titles.find((c) => c.anim?.preset)
    if (moving?.anim) {
      raw.motion = { preset: moving.anim.preset, accent: moving.anim.accent, second: moving.anim.second, out: moving.anim.out, words: Math.max(MOTION_WORDS, ...titles.filter((c) => c.anim?.preset === moving.anim!.preset).map((c) => wordsIn(c.text!.text))) }
      from.motion = `the title "${moving.text!.text.split('\n')[0].slice(0, 30)}"`
    }
  }
  const cut = byStart.find((c) => video.has(c.trackId) && (c.dissolve || 0) > 0)
  if (cut) {
    raw.transition = cut.transition || { kind: 'dissolve' }
    from.transitions = `the transition at ${cut.start.toFixed(1)} s`
  }
  // color: the style's own layer first, else the longest adjustment layer, else the color most clips share
  const layers = p.clips.filter((c) => c.kind === 'adjust' && styleColor(c.color))
  const layer = layers.find((c) => c.fromStyle) || layers.sort((a, b) => b.duration - a.duration)[0]
  if (layer) {
    raw.color = layer.color
    from.color = layer.fromStyle ? 'the style color layer' : 'the longest adjustment layer'
  } else {
    const graded = footageClips(p).filter((c) => styleColor(c.color))
    if (graded.length) {
      const key = (c: Clip) => JSON.stringify(styleColor(c.color))
      const time = new Map<string, number>()
      for (const c of graded) time.set(key(c), (time.get(key(c)) || 0) + c.duration)
      const best = graded.reduce((a, b) => ((time.get(key(b)) || 0) > (time.get(key(a)) || 0) ? b : a))
      raw.color = best.color
      from.color = 'the color most of the footage has'
    }
  }
  return { style: cleanVideoStyle(raw), from }
}
// where the footage of the open sequence ends (the style's color layer covers 0 .. here)
export const footageEnd = (p: Project): number => Math.max(0, ...p.clips.filter((c) => !c.fromStyle).map((c) => clipEnd(c)))
