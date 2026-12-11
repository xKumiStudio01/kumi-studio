// Transitions between two clips that touch on a track. A transition is data on the LATER clip:
// how long it is (clip.dissolve, seconds) and what kind (clip.transition; missing = a plain cross
// dissolve). The preview draws them (renderer/transitions.ts) with the same maths the export uses
// (ffmpeg's xfade), so what you see is what exports. A new kind is a new entry in TRANSITIONS, a
// case in the preview's drawTransition, and its xfade name here.
export type TransitionKind = 'dissolve' | 'dipBlack' | 'dipWhite' | 'wipe' | 'push' | 'circle' | 'zoom'
export type TransitionDir = 'left' | 'right' | 'up' | 'down' | 'open' | 'close'
export interface Transition {
  kind: TransitionKind
  dir?: TransitionDir // which way it travels (wipe, push), or opening / closing (circle)
  soft?: boolean // wipe: a soft edge instead of a hard line
}

export const TRANSITIONS: { id: TransitionKind; name: string; what: string; dirs?: { id: TransitionDir; name: string }[]; soft?: boolean }[] = [
  { id: 'dissolve', name: 'Cross dissolve', what: 'One picture melts into the next.' },
  { id: 'dipBlack', name: 'Dip to black', what: 'Fades down to black, then up into the next clip.' },
  { id: 'dipWhite', name: 'Dip to white', what: 'Flashes up to white, then down into the next clip.' },
  {
    id: 'wipe',
    name: 'Wipe',
    what: 'A line travels across and uncovers the next clip.',
    dirs: [
      { id: 'left', name: 'To the left' },
      { id: 'right', name: 'To the right' },
      { id: 'up', name: 'Upwards' },
      { id: 'down', name: 'Downwards' }
    ],
    soft: true
  },
  {
    id: 'push',
    name: 'Push',
    what: 'The next clip slides in and pushes the old one out.',
    dirs: [
      { id: 'left', name: 'To the left' },
      { id: 'right', name: 'To the right' },
      { id: 'up', name: 'Upwards' },
      { id: 'down', name: 'Downwards' }
    ]
  },
  {
    id: 'circle',
    name: 'Circle',
    what: 'The next clip opens from the middle in a soft circle, or closes in from the edges.',
    dirs: [
      { id: 'open', name: 'Opens from the middle' },
      { id: 'close', name: 'Closes in from the edges' }
    ]
  },
  { id: 'zoom', name: 'Zoom', what: 'The old clip rushes towards you, then gives way to the next one.' }
]
export const findTransition = (ref: string) => {
  const r = String(ref || '').trim().toLowerCase()
  return TRANSITIONS.find((t) => t.id.toLowerCase() === r) || TRANSITIONS.find((t) => t.name.toLowerCase() === r) || TRANSITIONS.find((t) => t.name.toLowerCase().includes(r) && r.length > 2)
}
// A transition made safe: a known kind, and a direction that kind really has.
export function cleanTransition(t: Partial<Transition> | undefined | null): Transition {
  const def = TRANSITIONS.find((x) => x.id === t?.kind) || TRANSITIONS[0]
  const out: Transition = { kind: def.id }
  if (def.dirs) out.dir = def.dirs.some((d) => d.id === t?.dir) ? t!.dir : def.dirs[0].id
  if (def.soft && t?.soft) out.soft = true
  return out
}
export const isPlainDissolve = (t?: Transition | null): boolean => !t || t.kind === 'dissolve'
// The name of this transition in ffmpeg's xfade filter.
export function xfadeName(t: Transition): string {
  const c = cleanTransition(t)
  switch (c.kind) {
    case 'dipBlack':
      return 'fadeblack'
    case 'dipWhite':
      return 'fadewhite'
    case 'wipe':
      return `${c.soft ? 'smooth' : 'wipe'}${c.dir}`
    case 'push':
      return `slide${c.dir}`
    case 'circle':
      return `circle${c.dir}`
    case 'zoom':
      return 'zoomin'
    default:
      return 'fade'
  }
}
// "Wipe to the left (soft)", for lists and messages.
export function transitionLabel(t?: Transition | null): string {
  const c = cleanTransition(t)
  const def = TRANSITIONS.find((x) => x.id === c.kind)!
  const dir = def.dirs?.find((d) => d.id === c.dir)?.name
  return `${def.name}${dir ? `: ${dir.toLowerCase()}` : ''}${c.soft ? ', soft edge' : ''}`
}
