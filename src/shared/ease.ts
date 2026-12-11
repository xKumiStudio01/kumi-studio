// The two smallest pieces of the keyframe maths, in a file of their own so that project.ts (the
// speed of a clip) and keys.ts (everything else) can both use them.
import type { Ease, Key } from './project'

// how far along (0..1) a move is after the fraction u of its time
export function easeAt(e: Ease | undefined, u: number): number {
  switch (e) {
    case 'in':
      return u * u
    case 'out':
      return 1 - (1 - u) * (1 - u)
    case 'inout':
      return u * u * (3 - 2 * u)
    case 'in3':
      return u * u * u
    case 'out3':
      return 1 - (1 - u) * (1 - u) * (1 - u)
    case 'inout3':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
    case 'hold':
      return 0
    default:
      return u
  }
}

// The value of a keyframed property at clip time t. Before the first keyframe it holds the
// first value, after the last it holds the last. The ease belongs to the keyframe a move starts from.
export function valueAt(keys: Key[] | undefined, t: number, fallback: number): number {
  if (!keys || !keys.length) return fallback
  if (t <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (t >= last.t) return last.v
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t < b.t) {
      const span = b.t - a.t
      return span <= 0 ? b.v : a.v + (b.v - a.v) * easeAt(a.ease, (t - a.t) / span)
    }
  }
  return last.v
}
