// Saved by value in a shot. Ranges, defaults and names are also the inspector and bridge schema.
export const RIGS = {
  standard: 'Standard', tripod: 'Tripod', dolly: 'Dolly', steadicam: 'Steadicam',
  handheld: 'Handheld', shoulder: 'Shoulder camera', drone: 'Drone', fpv: 'FPV',
  crane: 'Crane / jib', vehicle: 'Vehicle mount', orbit: 'Orbit'
}
export type Rig = keyof typeof RIGS
export const FIELDS = {
  responseMs: ['Response', 0, 1500, 10, 0, 'ms', 'Time for the camera to catch up. Zero follows immediately.'],
  delay: ['Reaction', 0, 1000, 10, 0, 'ms', 'Wait before responding to movement.'],
  weight: ['Weight', 0, 1, .01, .5, '', 'A heavier camera takes longer to settle.'],
  smoothing: ['Smoothing', 0, 1, .01, 0, '', 'Soften sudden changes of direction.'],
  damping: ['Damping', 0, 1, .01, .7, '', 'Suppress overshoot as the rig settles.'],
  angular: ['Resistance', 0, 1, .01, 0, '', 'Extra damping for turns.'],
  lookAhead: ['Look ahead', 0, 2, .01, 0, 's', 'Anticipate motion using the recent velocity.'],
  drift: ['Operator drift', 0, 3, .01, 0, '°', 'Strength of the operator’s hand and body movement.'],
  frequency: ['Rhythm', .2, 4, .05, 1, 'Hz', 'Walking cadence or vibration rate.'],
  seed: ['Variation', 1, 999, 1, 1, '', 'Choose another repeatable performance.'],
  stabilisation: ['Stabilisation', 0, 1, .01, 0, '', 'Reduce operator vibration.'],
  bank: ['Bank limit', 0, 75, 1, 0, '°', 'Lean into a turn.'],
  radius: ['Turn radius', 0, 20, .1, 2, 'm', 'Wider turns at the same flying speed.'],
  maxSpeed: ['Rail limit', 0, 80, .1, 0, 'm/s', 'Limit travel along the XYZ rail, at constant speed. Zero uses the authored timing.'],
  maxTurn: ['Turn limit', 0, 360, 1, 0, '°/s', 'Limit each keyed rotation at an even rate. Zero keeps the authored easing.'],
  speed: ['Travel speed', .1, 3, .05, 1, '×', 'Rate along the authored flight path.'],
  bearing: ['Bearing', -180, 180, 1, 0, '°', 'Add to Orbit. Zero faces front, 180 follows behind.'],
  sweep: ['Sweep', -720, 720, 1, 0, '°', 'Signed arc over the original shot. Negative reverses it.'],
  lift: ['Elevation', -85, 85, 1, 0, '°', 'Change in elevation over the move.'],
  travel: ['Push in', -60, 60, .1, 0, 'm', 'Travel towards the pivot. Negative pulls back.'],
  ramp: ['Ease', 0, 1, .01, 1, '', 'Even travel to gentle starts and stops.'],
  offsetX: ['Across', -40, 40, .01, 0, 'm', 'Offset to the right.'],
  offsetY: ['Height offset', -10, 30, .01, 0, 'm', 'Height above the subject’s middle.'],
  offsetZ: ['Forward', -40, 40, .01, 0, 'm', 'Offset towards the front.'],
  frameX: ['Frame X', .05, .95, .001, .5, '', 'Subject position from the left, as a fraction of the frame.'],
  frameY: ['Frame Y', .05, .95, .001, .5, '', 'Subject position from the top. Increase for more headroom.'],
  clearance: ['Clearance', .05, 2, .05, .25, 'm', 'Space to leave in front of walls and solid objects.'],
  sensor: ['Film width', 8, 70, .1, 36, 'mm', 'Horizontal gate. 36 mm is the original lens scale.'],
  focus: ['Focus near', .1, 200, .1, 5, 'm', 'Focus distance at the start, measured along the lens axis.'],
  endFocus: ['Focus end', .1, 200, .1, 5, 'm', 'Focus distance at the end of the rack.'],
  breathing: ['Breathing', 0, 1, .01, 0, '', 'Extension of a thin lens as focus moves closer. Zero holds the field of view.'],
  aperture: ['Aperture', .7, 22, .1, 2, 'f', 'Lower f-numbers give a shallower field.'],
  shutter: ['Shutter', 0, 360, 1, 0, '°', 'Exposure as a fraction of one frame. Zero gives a sharp instant.'],
  samples: ['Samples', 2, 24, 1, 6, '', 'Draws per frame. More samples cost more time in preview and export.']
} as const
export type Setting = keyof typeof FIELDS
const switches = { follow: false, aim: true, relative: false, horizon: false, avoid: false, zoom: false, dof: false, autofocus: false, constant: false }
export const PATHS = { keys: 'Keyframe easing', linear: 'Straight segments', curve: 'Catmull–Rom' }
export type Movement = Record<Setting, number> & typeof switches & {
  rig: Rig
  path: keyof typeof PATHS
  subject: string
  origin: number
  span: number
  anchor: [number, number, number]
}
export type Recipe = Partial<Omit<Movement, 'origin' | 'span' | 'anchor' | 'subject'>>
export const defaults: Partial<Record<Rig, Recipe>> = {
  tripod: { angular: .2 },
  dolly: { responseMs: 70 },
  steadicam: { responseMs: 160, smoothing: .3, drift: .22, frequency: 1.6, stabilisation: .5 },
  handheld: { responseMs: 50, drift: .8, frequency: 1.3 },
  shoulder: { responseMs: 100, weight: .75, drift: .65, frequency: 1.8 },
  drone: { responseMs: 270, weight: .8, damping: .55, bank: 12 },
  fpv: { responseMs: 70, bank: 48, speed: 1.2, radius: .5 },
  crane: { sweep: 30, lift: 20 },
  vehicle: { responseMs: 90, drift: .23, frequency: 3, follow: true, bearing: 180, relative: true, horizon: true },
  orbit: { sweep: 90, follow: true }
}
export const PRESETS: Record<string, Recipe> = {
  'Locked tripod': { rig: 'tripod' },
  'Slow cinematic push-in': { rig: 'dolly', travel: 2 },
  'Slow pull-back': { rig: 'dolly', travel: -2 },
  'Smooth dolly': { rig: 'dolly', path: 'curve', travel: 1.25, smoothing: .4 },
  'Steadicam walk': { rig: 'steadicam', travel: 2 },
  'Steadicam run': { rig: 'steadicam', drift: .55, frequency: 2.8, travel: 4 },
  'Handheld documentary': { rig: 'handheld' },
  'Controlled action handheld': { rig: 'handheld', drift: 1.65, frequency: 2.3, stabilisation: .2 },
  'Shoulder camera': { rig: 'shoulder' },
  'Character follow': { rig: 'steadicam', follow: true, bearing: 180, relative: true, lookAhead: .1 },
  'Side tracking': { rig: 'dolly', bearing: 90, follow: true, relative: true, lookAhead: .2, frameX: .38 },
  'Low-angle tracking': { rig: 'steadicam', follow: true, offsetY: -1 },
  'Cinematic orbit': { rig: 'orbit', sweep: 120 },
  'Establishing crane': { rig: 'crane', sweep: -35, lift: 34 },
  'Drone reveal': { rig: 'drone', lift: 23, travel: 3 },
  'Drone pursuit': { rig: 'drone', bearing: 180, relative: true, follow: true, lookAhead: .35, offsetY: 3 },
  'FPV fly-through': { rig: 'fpv', travel: 9, aim: false },
  'Vehicle chase': { rig: 'vehicle', offsetY: .45, lookAhead: .14 },
  'Over-the-shoulder follow': { rig: 'shoulder', bearing: 180, relative: true, follow: true, offsetX: .65, offsetY: .5, frameX: .33 },
  'Dolly zoom': { rig: 'dolly', travel: 3, zoom: true }
}
export const has = (o: object, k: unknown): k is string => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k)
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

// Never spread arbitrary preset/project properties into a shot.
export function movement(input: Partial<Movement> | undefined, strict = false): Movement {
  const a = input || {}
  const bad = (key: string) => { if (strict) throw new Error('Invalid camera setting: ' + key) }
  if (a.rig !== undefined && !has(RIGS, a.rig)) bad('rig')
  if (a.path !== undefined && !has(PATHS, a.path)) bad('path')
  const rig = has(RIGS, a.rig) ? a.rig : 'standard'
  const d = defaults[rig] || {}
  const out = { ...switches, ...d, rig, path: has(PATHS, a.path) ? a.path : 'keys' } as Movement
  for (const k of Object.keys(FIELDS) as Setting[]) {
    const [,lo,hi,step,initial] = FIELDS[k]
    let v = a[k]
    if (v !== undefined && (!Number.isFinite(v) || v < lo || v > hi || (step === 1 && !Number.isInteger(v)))) {
      bad(k + ' (' + lo + ' to ' + hi + ')')
      v = undefined
    }
    out[k] = v ?? d[k] ?? initial
  }
  for (const k of Object.keys(switches) as (keyof typeof switches)[]) {
    if (typeof a[k] === 'boolean') out[k] = a[k]!
    else if (a[k] !== undefined) bad(k)
  }
  out.subject = typeof a.subject === 'string' && /^[a-z][a-z0-9]{0,11}$/i.test(a.subject) ? a.subject : ''
  out.origin = Number.isFinite(a.origin) ? clamp(a.origin!, 0, 1e7) : 0
  out.span = Number.isFinite(a.span) ? clamp(a.span!, .001, 1e7) : 5
  out.anchor = Array.isArray(a.anchor) && a.anchor.length === 3 && a.anchor.every(n => Number.isFinite(n) && Math.abs(n) <= 5000) ? a.anchor : [0, 1, 0]
  return out
}
export function recipeOf(m: Movement): Recipe {
  const { origin, span, anchor, subject, ...recipe } = m
  return recipe
}
