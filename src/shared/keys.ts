// Keyframes: a property of a clip changing over time. A property with keyframes takes its value
// from them; without, from the clip's plain setting. Times are seconds from the clip's start.
//
// The same maths runs in the preview (valueAt) and in the export (exprFor writes the identical
// curve as an ffmpeg expression), so what you see is what exports.
import { Clip, clipEnd, Ease, Key, KeyProp, MaskKeyProp, ShapeProps, TextProps, Transform } from './project'
import { NEUTRAL_TRANSFORM } from './motion'
import type { ClipMask } from './mask'
import { valueAt } from './ease'
import { isSceneKeyProp, sceneBase, sceneKeyProps } from './scene'

export const EASES: { id: Ease; name: string }[] = [
  { id: 'linear', name: 'Even' },
  { id: 'inout', name: 'Ease in and out' },
  { id: 'out', name: 'Ease out (arrive gently)' },
  { id: 'in', name: 'Ease in (start gently)' },
  { id: 'inout3', name: 'Strong ease in and out' },
  { id: 'out3', name: 'Strong ease out (rush, then settle)' },
  { id: 'in3', name: 'Strong ease in (wait, then rush)' },
  { id: 'hold', name: 'Hold (jump at the next keyframe)' }
]
export { easeAt, valueAt } from './ease'

// The same curve as an ffmpeg expression of the time variable T (seconds from the clip's start).
export function exprFor(keys: Key[], T: string): string {
  const num = (x: number) => (Math.round(x * 1e6) / 1e6).toString()
  if (!keys.length) return '0'
  let out = num(keys[keys.length - 1].v)
  for (let i = keys.length - 2; i >= 0; i--) {
    const a = keys[i]
    const b = keys[i + 1]
    const span = b.t - a.t
    let seg = num(b.v)
    if (span > 0) {
      const u = `((${T}-${num(a.t)})/${num(span)})`
      const e =
        a.ease === 'in'
          ? `(${u}*${u})`
          : a.ease === 'out'
            ? `(1-(1-${u})*(1-${u}))`
            : a.ease === 'inout'
              ? `(${u}*${u}*(3-2*${u}))`
              : a.ease === 'in3'
                ? `(${u}*${u}*${u})`
                : a.ease === 'out3'
                  ? `(1-(1-${u})*(1-${u})*(1-${u}))`
                  : a.ease === 'inout3'
                    ? `if(lt(${u},0.5),4*${u}*${u}*${u},1-pow(2-2*${u},3)/2)`
                    : a.ease === 'hold'
                      ? '0'
                      : u
      seg = `(${num(a.v)}+(${num(b.v - a.v)})*${e})`
    }
    out = `if(lt(${T},${num(b.t)}),${seg},${out})`
  }
  return `if(lt(${T},${num(keys[0].t)}),${num(keys[0].v)},${out})`
}

// which setting of the mask each mask keyframe property drives
export const MASK_KEY_FIELD: Record<MaskKeyProp, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'feather'> = { maskX: 'x', maskY: 'y', maskW: 'w', maskH: 'h', maskTurn: 'rotation', maskSoft: 'feather' }
export const MASK_KEY_PROPS = Object.keys(MASK_KEY_FIELD) as MaskKeyProp[]
export const isMaskKeyProp = (p: string): p is MaskKeyProp => p in MASK_KEY_FIELD
export const KEY_PROPS: KeyProp[] = ['x', 'y', 'scale', 'opacity', 'volume', 'rotation', 'w', 'h', 'speed', ...MASK_KEY_PROPS]
// a mask that moves, grows, turns or softens over time
export const hasMaskKeys = (c: Clip): boolean => !!c.keys && MASK_KEY_PROPS.some((p) => c.keys![p]?.length)
// Every keyframe name a clip has: the plain ones in their usual order, then a 3D shot's own
// (its camera first). USE THIS, not KEY_PROPS, to walk a clip's keyframes.
export function keyPropsOf(c: { keys?: Clip['keys']; kind?: string }): KeyProp[] {
  if (!c.keys) return []
  const plain = KEY_PROPS.filter((p) => c.keys![p]?.length)
  const dotted = sceneKeyProps(c as Clip).sort((a, b) => Number(b.startsWith('cam.')) - Number(a.startsWith('cam.')) || a.localeCompare(b)) as KeyProp[]
  return dotted.length ? [...plain, ...dotted] : plain
}
// can this name have keyframes at all? (a plain one, or a 3D shot's dotted one)
export const isKeyProp = (p: string): p is KeyProp => KEY_PROPS.includes(p as KeyProp) || isSceneKeyProp(p)
export const hasKeys = (c: Clip, prop?: KeyProp): boolean => (prop ? !!c.keys?.[prop]?.length : keyPropsOf(c).length > 0)
// keyframes that change the picture (as opposed to the sound)
export const hasPictureKeys = (c: Clip): boolean => (['x', 'y', 'scale', 'opacity', 'rotation', 'w', 'h'] as KeyProp[]).some((p) => c.keys?.[p]?.length)

// The plain (not animated) value of a property.
export function baseValue(c: Clip, prop: KeyProp): number {
  if (isSceneKeyProp(prop)) return sceneBase(c.scene, prop)
  if (isMaskKeyProp(prop)) {
    const f = MASK_KEY_FIELD[prop]
    return c.mask?.[f] ?? (f === 'rotation' || f === 'feather' ? 0 : 0.5)
  }
  if (prop === 'volume') return c.volume
  if (prop === 'speed') return c.freeze ? 1 : c.speed && c.speed > 0 ? c.speed : 1
  if (c.kind === 'shape') {
    const sh = c.shape
    if (!sh) return prop === 'scale' ? 1 : 0
    if (prop === 'scale') return 1 // a multiplier on its width and height
    return sh[prop]
  }
  if (prop === 'w' || prop === 'h') return 0 // only shapes stretch
  if (c.kind === 'text') {
    if (prop === 'rotation') return c.text?.rotation ?? 0
    if (prop === 'x') return c.text?.x ?? 0.5
    if (prop === 'y') return c.text?.y ?? 0.5
    if (prop === 'opacity') return c.text?.opacity ?? 1
    return 1 // scale: a multiplier on the text size
  }
  const tr = { ...NEUTRAL_TRANSFORM, ...(c.transform || {}) }
  return tr[prop] ?? 0
}
// The value of a property at timeline time t.
export const propAt = (c: Clip, prop: KeyProp, t: number): number => valueAt(c.keys?.[prop], t - c.start, baseValue(c, prop))

// Where a video / picture clip sits at timeline time t, keyframes included.
export function transformAt(c: Clip, t: number): Transform {
  const tr = { ...NEUTRAL_TRANSFORM, ...(c.transform || {}) }
  if (!c.keys) return tr
  const local = t - c.start
  return {
    ...tr,
    x: valueAt(c.keys.x, local, tr.x),
    y: valueAt(c.keys.y, local, tr.y),
    scale: Math.max(0.01, valueAt(c.keys.scale, local, tr.scale)),
    opacity: Math.max(0, Math.min(1, valueAt(c.keys.opacity, local, tr.opacity))),
    rotation: valueAt(c.keys.rotation, local, tr.rotation || 0)
  }
}
// The clip's mask at timeline time t, keyframes included (undefined: it has none). A drawn shape
// moves and grows as a whole: its corners follow the keyframed middle and size.
// Without mask keyframes this is the clip's own mask object, so nothing is worked out twice.
export function maskAt(c: Clip, t: number): ClipMask | undefined {
  const m = c.mask
  if (!m || !hasMaskKeys(c)) return m
  const k = c.keys!
  const local = t - c.start
  const r4 = (x: number) => Math.round(x * 10000) / 10000
  const x = r4(valueAt(k.maskX, local, m.x))
  const y = r4(valueAt(k.maskY, local, m.y))
  const w = r4(Math.max(0.01, valueAt(k.maskW, local, m.w)))
  const h = r4(Math.max(0.01, valueAt(k.maskH, local, m.h)))
  const out: ClipMask = { ...m, x, y, w, h }
  if (k.maskTurn?.length) out.rotation = Math.round(valueAt(k.maskTurn, local, m.rotation || 0) * 10) / 10
  if (k.maskSoft?.length) out.feather = Math.round(Math.max(0, valueAt(k.maskSoft, local, m.feather || 0)) * 100) / 100
  if (m.shape === 'path' && m.points) {
    const sx = w / Math.max(0.0001, m.w)
    const sy = h / Math.max(0.0001, m.h)
    out.points = m.points.map(([px, py]) => [r4(x + (px - m.x) * sx), r4(y + (py - m.y) * sy)] as [number, number])
  }
  return out
}
// A corner of a drawn mask as it shows at time t, turned back into where it is stored (for dragging one).
export function maskPointToBase(c: Clip, t: number, u: number, v: number): [number, number] {
  const m = c.mask
  const pose = maskAt(c, t)
  if (!m || !pose || pose === m) return [u, v]
  const sx = pose.w / Math.max(0.0001, m.w)
  const sy = pose.h / Math.max(0.0001, m.h)
  return [m.x + (u - pose.x) / sx, m.y + (v - pose.y) / sy]
}

// How a text clip looks at timeline time t, keyframes included.
export function textAt(c: Clip, t: number): TextProps {
  const text = c.text!
  if (!c.keys) return text
  const local = t - c.start
  return {
    ...text,
    x: valueAt(c.keys.x, local, text.x),
    y: valueAt(c.keys.y, local, text.y),
    size: text.size * Math.max(0.01, valueAt(c.keys.scale, local, 1)),
    opacity: Math.max(0, Math.min(1, valueAt(c.keys.opacity, local, text.opacity ?? 1))),
    rotation: valueAt(c.keys.rotation, local, text.rotation || 0)
  }
}

// How a shape clip looks at timeline time t, keyframes included ("scale" multiplies its width and height).
export function shapeAt(c: Clip, t: number): ShapeProps {
  const sh = c.shape!
  if (!c.keys) return sh
  const local = t - c.start
  const grow = Math.max(0, valueAt(c.keys.scale, local, 1))
  return {
    ...sh,
    x: valueAt(c.keys.x, local, sh.x),
    y: valueAt(c.keys.y, local, sh.y),
    w: Math.max(0, valueAt(c.keys.w, local, sh.w)) * grow,
    h: Math.max(0, valueAt(c.keys.h, local, sh.h)) * grow,
    rotation: valueAt(c.keys.rotation, local, sh.rotation),
    opacity: Math.max(0, Math.min(1, valueAt(c.keys.opacity, local, sh.opacity)))
  }
}

// ---- editing keyframe lists ----
const NEAR = 0.012 // two keyframes closer than this are the same one (about a third of a frame)
// Add a keyframe, or change the one already at that time.
export function withKey(keys: Key[] | undefined, key: Key): Key[] {
  const out = (keys || []).filter((k) => Math.abs(k.t - key.t) > NEAR)
  const old = (keys || []).find((k) => Math.abs(k.t - key.t) <= NEAR)
  const next: Key = { t: Math.round(key.t * 1000) / 1000, v: key.v }
  const ease = key.ease ?? old?.ease
  if (ease && ease !== 'linear') next.ease = ease
  out.push(next)
  return out.sort((a, b) => a.t - b.t)
}
export const withoutKey = (keys: Key[] | undefined, t: number): Key[] => (keys || []).filter((k) => Math.abs(k.t - t) > NEAR)
export const keyNear = (keys: Key[] | undefined, t: number): Key | undefined => (keys || []).find((k) => Math.abs(k.t - t) <= NEAR)

type Keys = NonNullable<Clip['keys']>
function mapKeys(keys: Clip['keys'], fn: (k: Key, prop: KeyProp) => Key): Clip['keys'] {
  if (!keys) return keys
  const out: Keys = {}
  for (const p of keyPropsOf({ keys })) out[p] = keys[p]!.map(k => fn(k, p))
  return Object.keys(out).length ? out : undefined
}
// The clip's start moved by dt seconds of its own time (a trim of its left edge, or a split):
// the keyframes stay on the same footage.
export const shiftKeys = (keys: Clip['keys'], dt: number): Clip['keys'] => mapKeys(keys, (k, p) => ({ ...k, t: isSceneKeyProp(p) ? k.t - dt : Math.round((k.t - dt) * 1000) / 1000 }))
// The clip plays `factor` times as long (a speed change): the keyframes stretch with it.
export const stretchKeys = (keys: Clip['keys'], factor: number): Clip['keys'] => mapKeys(keys, (k) => ({ ...k, t: Math.round(k.t * factor * 1000) / 1000 }))

// Every keyframe time of a clip that falls inside it (for drawing them and for jumping between them).
export function keyTimes(c: Clip): number[] {
  const set = new Set<number>()
  for (const p of keyPropsOf(c)) for (const k of c.keys?.[p] || []) if (k.t >= -NEAR && k.t <= c.duration + NEAR) set.add(Math.round(k.t * 1000) / 1000)
  return [...set].sort((a, b) => a - b)
}
// The last moment (clip time) at which anything is still changing.
export function lastKeyTime(c: Clip): number {
  let last = 0
  for (const p of keyPropsOf(c)) for (const k of c.keys?.[p] || []) last = Math.max(last, k.t)
  return last
}
export const insideClip = (c: Clip, t: number): boolean => t >= c.start - 1e-6 && t <= clipEnd(c) + 1e-6
