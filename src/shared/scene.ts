// 3D shots: a clip that is a small 3D scene the editor draws itself (kind "scene"). It is for
// working a shot out BEFORE any footage exists: where the camera is, what lens, where the people and
// things are and how they move. The export of such a shot is the reference clip a video model is given.
//
// Everything about a shot is plain data on the clip (SceneProps): a camera, and "subjects", which are
// stand-ins made of a few blocks, each in one flat colour, so a prompt can say "the red person".
// What moves is ordinary keyframes in clip.keys, under names with a dot in them:
//   "cam.orbit", "cam.lens", ...      the camera (CAM_FIELDS)
//   "<subject id>.x", ".z", ".turn"   one subject (SUB_FIELDS)
// so trims, splits, the diamonds on the timeline and the Curves panel work on them unchanged.
//
// Lengths are metres (a person is 1.8 tall), angles are degrees. y is up; the ground is y = 0.
// A subject at turn 0 faces +z, which is towards the camera at orbit 0.
//
// THE CAMERA IS WORKED OUT HERE, in plain numbers (cameraPose), and the drawing (renderer/scene3d.ts,
// three.js) is handed the result. So a click in the picture, the labels over it, what an AI is told
// about where a subject is on screen, and the tests all use the very camera the picture was drawn with.
import type { Clip, Key } from './project'
import { cinematicCamera, activeMovement } from './camera'
import { valueAt } from './ease'

export type SubjectKind = 'person' | 'vehicle' | 'creature' | 'box' | 'ball' | 'tree' | 'wall' | 'building' | 'custom'
export interface SceneSubject {
  id: string // "s1", "s2" ...: letters and digits only (it is part of a keyframe's name)
  kind: SubjectKind
  name?: string // what the owner calls it ("Rider")
  color: string // "#rrggbb": the whole stand-in is this one colour
  x: number // metres to the right of the middle (seen from the camera at orbit 0)
  y: number // metres above the ground
  z: number // metres towards the camera at orbit 0
  turn: number // degrees, counter-clockwise seen from above; 0 = facing +z
  size: number // 1 = its real size
  tip?: number // degrees tipped forward (about its own left-right line): a ball rolling ahead, a lid opening back (negative). Missing = 0
  lean?: number // degrees leaned to its left (about its own front-back line): someone ducking aside, a thing falling over. Missing = 0
  hidden?: true
  keep?: true // in a grey box (SceneProps.grey) this one keeps its colour: the few things a prompt names by colour
  parts?: ScenePart[] // kind "custom": what it is built from (an object made for this shot: a chest, an arch, a cliff)
}
export interface SceneCamera {
  orbit: number // degrees around the point it looks at (0 = in front, 90 = from the right)
  rise: number // degrees above the horizon (0 = level with the point, 90 = straight down on it)
  dist: number // metres from the point
  pan: number // degrees turned to the right, on the spot
  tilt: number // degrees turned up, on the spot
  roll: number // degrees the horizon is tipped
  lens: number // millimetres, on a 36 mm wide picture (35 = a normal wide lens, 85 = a portrait lens)
  shake: number // degrees of hand-held wobble (0 = on a tripod)
  x: number // the point it orbits and looks at
  y: number
  z: number
}
export interface SceneProps {
  movement?: import('./camera-settings').Movement
  exposure?: import('./camera-settings').Movement // optics retained on a baked shot
  baked?: true
  name?: string
  camera: SceneCamera
  subjects: SceneSubject[]
  ground: string // "#rrggbb"
  sky: string
  grid: boolean // one-metre lines on the ground: they show how far and how fast things move
  shade: number // 0 = flat colours (what a video model reads best), 1 = lit by the sun, with shadows
  sunTurn: number // where the sun stands, degrees around
  sunRise: number // and how high, degrees
  // "Grey box": the shot as a video model should get it when the shot is only to say where things are, how big,
  // and how the camera moves. Everything is drawn in greys and lit, with no outlines and no metre lines, so
  // nothing in the picture can be taken for the look of the film; only subjects marked `keep` have their colour.
  grey?: true
}

export const CAM_FIELDS = ['orbit', 'rise', 'dist', 'pan', 'tilt', 'roll', 'lens', 'shake', 'x', 'y', 'z'] as const
export type CamField = (typeof CAM_FIELDS)[number]
export const SUB_FIELDS = ['x', 'y', 'z', 'turn', 'size', 'tip', 'lean'] as const
export type SubField = (typeof SUB_FIELDS)[number]
export const CAM_RANGE: Record<CamField, [number, number]> = { orbit: [-3600, 3600], rise: [-89, 89], dist: [0.2, 2000], pan: [-180, 180], tilt: [-89, 89], roll: [-180, 180], lens: [4, 800], shake: [0, 10], x: [-5000, 5000], y: [-1000, 1000], z: [-5000, 5000] }
export const SUB_RANGE: Record<SubField, [number, number]> = { x: [-5000, 5000], y: [-1000, 1000], z: [-5000, 5000], turn: [-36000, 36000], size: [0.05, 100], tip: [-36000, 36000], lean: [-36000, 36000] }
export const CAM_LABEL: Record<CamField, string> = { orbit: 'Camera orbit', rise: 'Camera height', dist: 'Camera distance', pan: 'Camera pan', tilt: 'Camera tilt', roll: 'Camera roll', lens: 'Lens', shake: 'Camera shake', x: 'Look at: left / right', y: 'Look at: up / down', z: 'Look at: near / far' }
export const SUB_LABEL: Record<SubField, string> = { x: 'left / right', y: 'height', z: 'near / far', turn: 'turn', size: 'size', tip: 'tip', lean: 'lean' }

export const DEFAULT_CAMERA: SceneCamera = { orbit: 25, rise: 12, dist: 8, pan: 0, tilt: 0, roll: 0, lens: 35, shake: 0, x: 0, y: 1, z: 0 }
export const DEFAULT_SCENE: SceneProps = { camera: DEFAULT_CAMERA, subjects: [], ground: '#5d6b5a', sky: '#aebfd0', grid: true, shade: 0, sunTurn: 40, sunRise: 50 }

// Ready-made angles: a quick way to try a shot from somewhere else. Each only sets what it names;
// what the camera looks at, its distance and its lens stay.
export const SHOT_ANGLES: { id: string; name: string; what: string; camera: Partial<SceneCamera> }[] = [
  { id: 'front', name: 'Front', what: 'Straight on, at eye level', camera: { orbit: 0, rise: 6, pan: 0, tilt: 0, roll: 0 } },
  { id: 'threequarter', name: '¾', what: 'From the front, a little to the side', camera: { orbit: 35, rise: 12, pan: 0, tilt: 0, roll: 0 } },
  { id: 'side', name: 'Side', what: 'From the right side', camera: { orbit: 90, rise: 6, pan: 0, tilt: 0, roll: 0 } },
  { id: 'behind', name: 'Behind', what: 'From behind, over the shoulder', camera: { orbit: 180, rise: 12, pan: 0, tilt: 0, roll: 0 } },
  { id: 'high', name: 'High', what: 'Looking down from high up', camera: { rise: 50, pan: 0, tilt: 0, roll: 0 } },
  { id: 'top', name: 'Top', what: 'Straight down, like a map', camera: { rise: 89, pan: 0, tilt: 0, roll: 0 } },
  { id: 'low', name: 'Low', what: 'From the ground, looking up', camera: { rise: -8, pan: 0, tilt: 0, roll: 0 } }
]
export const findAngle = (name: unknown) => SHOT_ANGLES.find((x) => x.id === String(name ?? '').trim().toLowerCase().replace(/[\s-]+/g, '') || x.name.toLowerCase() === String(name ?? '').trim().toLowerCase())

// ---- colours: clear ones that are easy to name in a prompt ----
export const SCENE_COLORS: { name: string; hex: string }[] = [
  { name: 'red', hex: '#e53935' },
  { name: 'blue', hex: '#1e6fe0' },
  { name: 'yellow', hex: '#f6c915' },
  { name: 'green', hex: '#2e9e4f' },
  { name: 'orange', hex: '#f57c00' },
  { name: 'purple', hex: '#8e3fc9' },
  { name: 'pink', hex: '#ec5fa4' },
  { name: 'teal', hex: '#12a5a5' },
  { name: 'white', hex: '#f2f2f2' },
  { name: 'black', hex: '#1c1c1c' },
  { name: 'grey', hex: '#8a8f94' },
  { name: 'brown', hex: '#7a4e2d' }
]
const HEX = /^#[0-9a-f]{6}$/i
export function sceneColor(v: unknown, fallback: string): string {
  const s = String(v ?? '').trim().toLowerCase()
  if (HEX.test(s)) return s
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`
  const named = SCENE_COLORS.find((c) => c.name === (s === 'gray' ? 'grey' : s))
  return named ? named.hex : fallback
}
export const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
// A colour as a grey box shows it: a grey as light as the colour was, held between a dark and a light grey
// (so a dark cliff and a pale floor still differ, and nothing is black or white).
export const GREY_FROM = 78
export const GREY_SPAN = 120
export function greyOf(hex: string): string {
  const [r, g, b] = rgbOf(hex)
  const h = Math.round(GREY_FROM + ((0.299 * r + 0.587 * g + 0.114 * b) / 255) * GREY_SPAN)
    .toString(16)
    .padStart(2, '0')
  return `#${h}${h}${h}`
}
// the name of the nearest clear colour ("red"), for sentences
export function colorName(hex: string): string {
  const [r, g, b] = rgbOf(HEX.test(hex) ? hex : '#888888')
  let best = SCENE_COLORS[0]
  let far = Infinity
  for (const c of SCENE_COLORS) {
    const [cr, cg, cb] = rgbOf(c.hex)
    const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
    if (d < far) {
      far = d
      best = c
    }
  }
  return best.name
}

// ---- the stand-ins ----
// Each is a few plain solids, given as the box each one fills: where its middle is and how big it is,
// in metres, on a stand-in that faces +z and stands on the ground. A new stand-in is a new entry here.
//
// AN OBJECT OF ITS OWN (kind "custom") carries its parts on the subject itself (`parts`), in the same form. That is
// how anything that is not in the list gets into a shot: a chest with a lid, an arch, a bridge, a slope. A part may
// then also be turned (`turn`) and have a colour of its own (`color`); without one it has the subject's colour.
export interface ScenePart {
  shape: 'box' | 'ball' | 'cyl' | 'cone'
  at: [number, number, number]
  size: [number, number, number]
  axis?: 'x' | 'z' // which way a cylinder or cone lies (missing = it stands up)
  tone?: number // a part a little darker or lighter than the rest (0.6 = darker), so the front can be told from the back
  turn?: [number, number, number] // degrees about x, then y, then z, around the part's own middle (missing = not turned)
  color?: string // "#rrggbb": this part alone in another colour
}
export const MAX_PARTS = 80 // in one object
export const SUBJECT_KINDS: { id: SubjectKind; name: string; what: string; parts: ScenePart[] }[] = [
  {
    id: 'person',
    name: 'Person',
    what: 'A standing person, 1.8 m tall.',
    parts: [
      { shape: 'box', at: [-0.12, 0.43, 0], size: [0.2, 0.86, 0.22] },
      { shape: 'box', at: [0.12, 0.43, 0], size: [0.2, 0.86, 0.22] },
      { shape: 'box', at: [0, 1.16, 0], size: [0.5, 0.6, 0.28] },
      { shape: 'box', at: [-0.32, 1.13, 0], size: [0.12, 0.62, 0.14] },
      { shape: 'box', at: [0.32, 1.13, 0], size: [0.12, 0.62, 0.14] },
      { shape: 'box', at: [0, 1.64, 0], size: [0.28, 0.3, 0.28] },
      { shape: 'box', at: [0, 1.66, 0.145], size: [0.2, 0.08, 0.02], tone: 0.45 }
    ]
  },
  {
    id: 'vehicle',
    name: 'Vehicle',
    what: 'A car-sized vehicle, 4.2 m long.',
    parts: [
      { shape: 'box', at: [0, 0.62, 0], size: [1.8, 0.6, 4.2] },
      { shape: 'box', at: [0, 1.17, -0.35], size: [1.6, 0.5, 2.1] },
      { shape: 'box', at: [0, 1.17, 0.71], size: [1.4, 0.36, 0.02], tone: 0.45 },
      { shape: 'cyl', at: [-0.92, 0.35, 1.35], size: [0.24, 0.7, 0.7], axis: 'x', tone: 0.45 },
      { shape: 'cyl', at: [0.92, 0.35, 1.35], size: [0.24, 0.7, 0.7], axis: 'x', tone: 0.45 },
      { shape: 'cyl', at: [-0.92, 0.35, -1.35], size: [0.24, 0.7, 0.7], axis: 'x', tone: 0.45 },
      { shape: 'cyl', at: [0.92, 0.35, -1.35], size: [0.24, 0.7, 0.7], axis: 'x', tone: 0.45 }
    ]
  },
  {
    id: 'creature',
    name: 'Creature',
    what: 'A four-legged creature or walker, 2.2 m at the back.',
    parts: [
      { shape: 'box', at: [0, 1.75, 0], size: [1.3, 0.9, 2.8] },
      { shape: 'box', at: [-0.5, 0.65, 1.05], size: [0.3, 1.3, 0.3] },
      { shape: 'box', at: [0.5, 0.65, 1.05], size: [0.3, 1.3, 0.3] },
      { shape: 'box', at: [-0.5, 0.65, -1.05], size: [0.3, 1.3, 0.3] },
      { shape: 'box', at: [0.5, 0.65, -1.05], size: [0.3, 1.3, 0.3] },
      { shape: 'box', at: [0, 2.1, 1.7], size: [0.7, 0.7, 0.8] },
      { shape: 'box', at: [0, 2.15, 2.11], size: [0.5, 0.16, 0.02], tone: 0.45 }
    ]
  },
  { id: 'box', name: 'Box', what: 'A one-metre box: a crate, a table, a prop.', parts: [{ shape: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] },
  { id: 'ball', name: 'Ball', what: 'A ball one metre across.', parts: [{ shape: 'ball', at: [0, 0.5, 0], size: [1, 1, 1] }] },
  {
    id: 'tree',
    name: 'Tree',
    what: 'A tree, 5 m tall.',
    parts: [
      { shape: 'cyl', at: [0, 1.1, 0], size: [0.4, 2.2, 0.4], tone: 0.6 },
      { shape: 'cone', at: [0, 3.5, 0], size: [2.6, 3, 2.6] }
    ]
  },
  { id: 'wall', name: 'Wall', what: 'A wall, 4 m wide and 2.5 m high.', parts: [{ shape: 'box', at: [0, 1.25, 0], size: [4, 2.5, 0.3] }] },
  { id: 'building', name: 'Building', what: 'A block, 6 m wide and 10 m high: a house, a tower, a rock face.', parts: [{ shape: 'box', at: [0, 5, 0], size: [6, 10, 6] }] },
  // (an object built for one shot: its parts are on the subject; these are only what it is before it has any)
  { id: 'custom', name: 'Object', what: 'Anything that is not in this list, built from parts: boxes, balls, cylinders and cones, each placed, sized and turned.', parts: [{ shape: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] }
]
// What a subject is drawn from: its own parts when it is an object of its own, else its kind's.
export const partsOf = (s: { kind: string; parts?: ScenePart[] }): ScenePart[] => (s.kind === 'custom' && s.parts?.length ? s.parts : kindOf(s.kind).parts)
// A part's turn, as the drawing does it (about x, then y, then z: three.js's own order), for a point around its middle.
export function turnPoint(q: [number, number, number], turn?: [number, number, number]): [number, number, number] {
  if (!turn) return q
  const [ax, ay, az] = turn.map((d) => (d * Math.PI) / 180)
  let [x, y, z] = q
  ;[x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)]
  ;[x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)]
  ;[y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)]
  return [x, y, z]
}
function boxAround(parts: ScenePart[]): [number, number, number, number, number, number] {
  const b: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (const p of parts)
    for (let corner = 0; corner < 8; corner++) {
      const q = turnPoint([((corner & 1 ? 1 : -1) * p.size[0]) / 2, ((corner & 2 ? 1 : -1) * p.size[1]) / 2, ((corner & 4 ? 1 : -1) * p.size[2]) / 2], p.turn)
      for (let i = 0; i < 3; i++) {
        b[i] = Math.min(b[i], p.at[i] + q[i])
        b[i + 3] = Math.max(b[i + 3], p.at[i] + q[i])
      }
    }
  return b
}
const ownBoxes = new WeakMap<ScenePart[], [number, number, number, number, number, number]>()
// The box a subject fills (before its own size): its kind's, or the box around its own parts.
export function subjectBox(s: { kind: string; parts?: ScenePart[] }): [number, number, number, number, number, number] {
  if (s.kind !== 'custom' || !s.parts?.length) return kindBox(s.kind)
  let b = ownBoxes.get(s.parts)
  if (!b) ownBoxes.set(s.parts, (b = boxAround(s.parts)))
  return b
}
export const kindOf = (kind: string) => SUBJECT_KINDS.find((k) => k.id === kind) || SUBJECT_KINDS[3]
// the box a stand-in fills (before its own size): [x0, y0, z0, x1, y1, z1]
const boxes = new Map<string, [number, number, number, number, number, number]>()
export function kindBox(kind: string): [number, number, number, number, number, number] {
  let b = boxes.get(kind)
  if (b) return b
  b = boxAround(kindOf(kind).parts)
  boxes.set(kind, b)
  return b
}
export const subjectName = (s: SceneSubject, list: SceneSubject[] = []): string => s.name || `${kindOf(s.kind).name} ${list.filter((x) => x.kind === s.kind).findIndex((x) => x.id === s.id) + 1 || 1}`

// ---- tidy numbers in, from a command or a file ----
const num = (v: unknown, lo: number, hi: number, fallback: number, places = 3): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  const k = 10 ** places
  return Math.round(Math.max(lo, Math.min(hi, n)) * k) / k
}
export function cleanCamera(raw: unknown, base: SceneCamera = DEFAULT_CAMERA): SceneCamera {
  const r = (raw || {}) as Record<string, unknown>
  const out = { ...base }
  // (the words people use for the same things)
  const also: Partial<Record<CamField, string[]>> = { dist: ['distance'], rise: ['height', 'elevation'], lens: ['mm', 'focal'] }
  for (const f of CAM_FIELDS) {
    const v = r[f] ?? also[f]?.map((k) => r[k]).find((x) => x !== undefined)
    if (v !== undefined) out[f] = num(v, CAM_RANGE[f][0], CAM_RANGE[f][1], base[f])
  }
  return out
}
// The parts of an object of its own, as they come in from a command or a file: what cannot be used is left out.
// A part: {shape: box | ball | cyl | cone, at: [x, y, z] (its middle, metres, on an object that faces +z and stands on
// the ground at y 0), size: [wide, high, deep], axis?, turn?: [x, y, z] degrees, tone?, color?}.
const SHAPE_NAMES: Record<string, ScenePart['shape']> = { box: 'box', cube: 'box', block: 'box', ball: 'ball', sphere: 'ball', cyl: 'cyl', cylinder: 'cyl', cone: 'cone' }
export function cleanParts(raw: unknown): ScenePart[] {
  if (!Array.isArray(raw)) return []
  const three = (v: unknown, lo: number, hi: number, fallback: number): [number, number, number] | null => {
    if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) v = [v, v, v]
    if (!Array.isArray(v) || v.length < 3) return null
    return [num(v[0], lo, hi, fallback), num(v[1], lo, hi, fallback), num(v[2], lo, hi, fallback)]
  }
  const out: ScenePart[] = []
  for (const one of raw) {
    if (out.length >= MAX_PARTS) break
    const o = (one || {}) as Record<string, unknown>
    const shape = SHAPE_NAMES[String(o.shape ?? 'box').toLowerCase()]
    const size = three(o.size, 0.01, 500, 1)
    if (!shape || !size) continue
    const part: ScenePart = { shape, at: three(o.at ?? o.pos ?? o.position ?? [0, size[1] / 2, 0], -500, 500, 0) || [0, size[1] / 2, 0], size }
    if ((shape === 'cyl' || shape === 'cone') && (o.axis === 'x' || o.axis === 'z')) part.axis = o.axis
    const turn = three(o.turn ?? o.rotation, -3600, 3600, 0)
    if (turn && turn.some((d) => d !== 0)) part.turn = turn
    if (o.tone !== undefined) {
      const tone = num(o.tone, 0.2, 1.8, 1, 2)
      if (tone !== 1) part.tone = tone
    }
    if (o.color !== undefined && o.color !== null && o.color !== '') part.color = sceneColor(o.color, '#808080')
    out.push(part)
  }
  return out
}
export function cleanSubject(raw: unknown, base: SceneSubject): SceneSubject {
  const r = (raw || {}) as Record<string, unknown>
  const out: SceneSubject = { ...base }
  if (r.kind !== undefined && SUBJECT_KINDS.some((k) => k.id === String(r.kind).toLowerCase())) out.kind = String(r.kind).toLowerCase() as SubjectKind
  if (r.name !== undefined) {
    const name = String(r.name ?? '').trim().slice(0, 40)
    if (name) out.name = name
    else delete out.name
  }
  if (r.color !== undefined) out.color = sceneColor(r.color, base.color)
  for (const f of SUB_FIELDS) if (r[f] !== undefined) out[f] = num(r[f], SUB_RANGE[f][0], SUB_RANGE[f][1], base[f] ?? 0)
  // (not tipped and not leaning is simply not written down)
  if (!out.tip) delete out.tip
  if (!out.lean) delete out.lean
  if (r.hidden !== undefined) {
    if (r.hidden) out.hidden = true
    else delete out.hidden
  }
  if (r.keep !== undefined) {
    if (r.keep) out.keep = true
    else delete out.keep
  }
  // (parts make it an object of its own; any other kind has its kind's parts and keeps none)
  if (r.parts !== undefined) {
    const parts = cleanParts(r.parts)
    if (parts.length) {
      out.parts = parts
      out.kind = 'custom'
    }
  }
  if (out.kind !== 'custom') delete out.parts
  return out
}
export const MAX_SUBJECTS = 60
// the next free id: "s1", "s2" ...
export function newSubjectId(list: SceneSubject[], reserved?: string): string {
  let n = list.length + 1
  while (reserved === `s${n}` || list.some((s) => s.id === `s${n}`)) n++
  return `s${n}`
}
export function cleanScene(raw: unknown, base: SceneProps = DEFAULT_SCENE): SceneProps {
  const r = (raw || {}) as Record<string, unknown>
  const out: SceneProps = { ...base, camera: r.camera !== undefined ? cleanCamera(r.camera, base.camera) : base.camera }
  if (r.name !== undefined) {
    const name = String(r.name ?? '').trim().slice(0, 60)
    if (name) out.name = name
    else delete out.name
  }
  if (r.ground !== undefined) out.ground = sceneColor(r.ground, base.ground)
  if (r.sky !== undefined) out.sky = sceneColor(r.sky, base.sky)
  if (r.grid !== undefined) out.grid = !!r.grid
  if (r.grey !== undefined) {
    if (r.grey) out.grey = true
    else delete out.grey
  }
  if (r.shade !== undefined) out.shade = num(Number(r.shade) > 1 ? Number(r.shade) / 100 : r.shade, 0, 1, base.shade, 2)
  if (r.sunTurn !== undefined) out.sunTurn = num(r.sunTurn, -360, 360, base.sunTurn, 1)
  if (r.sunRise !== undefined) out.sunRise = num(r.sunRise, 5, 90, base.sunRise, 1)
  if (Array.isArray(r.subjects)) {
    const list: SceneSubject[] = []
    for (const one of r.subjects.slice(0, MAX_SUBJECTS)) {
      const o = (one || {}) as Record<string, unknown>
      const asked = typeof o.id === 'string' && /^[a-z][a-z0-9]{0,11}$/i.test(o.id) && o.id !== 'cam' && !list.some((s) => s.id === o.id) ? o.id : ''
      list.push(cleanSubject(o, { id: asked || newSubjectId(list), kind: 'person', color: SCENE_COLORS[list.length % 8].hex, x: 0, y: 0, z: 0, turn: 0, size: 1 }))
    }
    out.subjects = list
  }
  return out
}

// ---- keyframes ----
export const isSceneKeyProp = (p: string): p is `${string}.${string}` => p.includes('.')
export const camProp = (f: CamField) => `cam.${f}` as const
export const subProp = (id: string, f: SubField) => `${id}.${f}` as const
// what a dotted keyframe name is about (null: nothing this scene has)
export function sceneKeyOf(sc: SceneProps | undefined, prop: string): { cam: CamField } | { subject: SceneSubject; field: SubField } | null {
  const i = prop.indexOf('.')
  if (!sc || i < 1) return null
  const who = prop.slice(0, i)
  const field = prop.slice(i + 1)
  if (who === 'cam') return (CAM_FIELDS as readonly string[]).includes(field) ? { cam: field as CamField } : null
  const subject = sc.subjects.find((s) => s.id === who)
  return subject && (SUB_FIELDS as readonly string[]).includes(field) ? { subject, field: field as SubField } : null
}
export function sceneKeyRange(prop: string): [number, number] {
  const i = prop.indexOf('.')
  const field = prop.slice(i + 1)
  if (prop.slice(0, i) === 'cam') return CAM_RANGE[field as CamField] || [-1e6, 1e6]
  return SUB_RANGE[field as SubField] || [-1e6, 1e6]
}
export function sceneKeyLabel(sc: SceneProps | undefined, prop: string): string {
  const k = sceneKeyOf(sc, prop)
  if (!k) return prop
  return 'cam' in k ? CAM_LABEL[k.cam] : `${subjectName(k.subject, sc!.subjects)}: ${SUB_LABEL[k.field]}`
}
export const sceneBase = (sc: SceneProps | undefined, prop: string): number => {
  const k = sceneKeyOf(sc, prop)
  return !k ? 0 : 'cam' in k ? sc!.camera[k.cam] : (k.subject[k.field] ?? 0)
}
// the dotted keyframe names a clip has
export const sceneKeyProps = (c: Clip): string[] => (c.keys ? Object.keys(c.keys).filter((p) => isSceneKeyProp(p) && (c.keys as Record<string, Key[] | undefined>)[p]?.length) : [])
export const hasSceneKeys = (c: Clip): boolean => sceneKeyProps(c).length > 0
// does anything in the shot change over time? (keyframes, or a camera that shakes)
export function continuousScene(c: Clip): boolean {
  if (c.scene?.exposure || c.scene?.camera.shake || c.keys?.['cam.shake']?.some(k => k.v > 0)) return true
  const m = activeMovement(c.scene)
  return !!m && !!(hasSceneKeys(c) || m.drift || m.travel || m.sweep || m.lift || m.dof || m.shutter)
}
export const sceneMoves = (c: Clip): boolean => hasSceneKeys(c) || continuousScene(c)
export function sceneAt(c: Clip, t: number, aspect = 16 / 9): SceneProps {
  const sc = authoredScene(c, t)
  const m = activeMovement(sc)
  if (!m) return sc
  return { ...sc, camera: cinematicCamera.evaluate(c, sc, m, t - c.start, aspect) }
}

// The shot as it is at timeline time t, keyframes included. Without keyframes this is the clip's own
// scene object, so nothing is worked out twice.
export function authoredScene(c: Clip, t: number): SceneProps {
  const sc = c.scene!
  if (!hasSceneKeys(c)) return sc
  const keys = c.keys as Record<string, Key[] | undefined>
  const local = t - c.start
  const camera = { ...sc.camera }
  for (const f of CAM_FIELDS) {
    const k = keys[`cam.${f}`]
    if (k?.length) camera[f] = Math.max(CAM_RANGE[f][0], Math.min(CAM_RANGE[f][1], valueAt(k, local, camera[f])))
  }
  const subjects = sc.subjects.map((s) => {
    let out = s
    for (const f of SUB_FIELDS) {
      const k = keys[`${s.id}.${f}`]
      if (!k?.length) continue
      if (out === s) out = { ...s }
      out[f] = Math.max(SUB_RANGE[f][0], Math.min(SUB_RANGE[f][1], valueAt(k, local, s[f] ?? 0)))
    }
    return out
  })
  return { ...sc, camera, subjects }
}

// ---- the camera, in plain numbers ----
export type V3 = [number, number, number]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const RAD = Math.PI / 180
export const GATE = 36 // millimetres: the width of the picture a lens is measured against
export const NEAR = 0.05

export interface CameraPose {
  pos: V3 // where the camera is
  f: V3 // the way it looks
  r: V3 // its right
  u: V3 // its up
  tanH: number // half the picture's width, one metre in front of it
  tanV: number // and half its height
}
// A hand-held wobble: the same at the same moment every time, so the preview and the export agree.
// Returns pan, tilt and roll in units of the camera's "shake" setting.
export function shakeAt(local: number): [number, number, number] {
  const w = (f: number, p: number) => Math.sin(2 * Math.PI * f * local + p)
  return [0.6 * w(0.83, 0.4) + 0.3 * w(2.3, 1.9) + 0.1 * w(6.1, 4.2), 0.6 * w(1.07, 2.6) + 0.3 * w(2.9, 0.3) + 0.1 * w(7.3, 1.1), 0.35 * w(0.61, 5.0) + 0.15 * w(1.9, 3.3)]
}
// aspect: the picture's width / height. local: seconds into the clip (only a shaking camera needs it).
export function cameraPose(cam: SceneCamera, aspect: number, local = 0): CameraPose {
  const o = cam.orbit * RAD
  const rise = cam.rise * RAD
  const target: V3 = [cam.x, cam.y, cam.z]
  const pos = add(target, mul([Math.sin(o) * Math.cos(rise), Math.sin(rise), Math.cos(o) * Math.cos(rise)], cam.dist))
  if (pos[1] < NEAR * 2) pos[1] = NEAR * 2 // the camera does not go under the ground
  const wob = cam.shake > 0 ? shakeAt(local) : [0, 0, 0]
  const yaw = (cam.orbit - cam.pan - wob[0] * cam.shake) * RAD
  const pitch = Math.max(-89.9, Math.min(89.9, -cam.rise + cam.tilt + wob[1] * cam.shake)) * RAD
  const f: V3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  const up0 = unit(sub([0, 1, 0], mul(f, f[1])))
  const r0 = cross(f, up0)
  const roll = (cam.roll + wob[2] * cam.shake) * RAD
  const u = unit(add(mul(up0, Math.cos(roll)), mul(r0, Math.sin(roll))))
  const r = cross(f, u)
  const tanH = GATE / 2 / Math.max(1, cam.lens)
  return { pos, f, r, u, tanH, tanV: tanH / Math.max(0.01, aspect) }
}
// Where a point of the scene lands in the picture: u, v as fractions (0, 0 = top left), and how far
// in front of the camera it is. null: it is behind the camera.
export function projectPoint(p: CameraPose, at: V3): { u: number; v: number; depth: number } | null {
  const d = sub(at, p.pos)
  const depth = dot(d, p.f)
  if (depth <= NEAR) return null
  return { u: 0.5 + dot(d, p.r) / (depth * p.tanH) / 2, v: 0.5 - dot(d, p.u) / (depth * p.tanV) / 2, depth }
}
// The line of sight through a point of the picture.
export function rayThrough(p: CameraPose, u: number, v: number): { from: V3; dir: V3 } {
  return { from: p.pos, dir: unit(add(add(p.f, mul(p.r, (u - 0.5) * 2 * p.tanH)), mul(p.u, (0.5 - v) * 2 * p.tanV))) }
}
// Where that line meets the level `height` (the ground: 0). null: it never does (it points at the sky).
export function groundUnder(p: CameraPose, u: number, v: number, height = 0): [number, number] | null {
  const { from, dir } = rayThrough(p, u, v)
  if (Math.abs(dir[1]) < 1e-6) return null
  const k = (height - from[1]) / dir[1]
  if (k <= 0 || k > 5000) return null
  return [from[0] + dir[0] * k, from[2] + dir[2] * k]
}
// The subject under a point of the picture: the nearest one whose box the line of sight goes through.
export function subjectUnder(sc: SceneProps, p: CameraPose, u: number, v: number): SceneSubject | null {
  const { from, dir } = rayThrough(p, u, v)
  let best: SceneSubject | null = null
  let near = Infinity
  for (const s of sc.subjects) {
    if (s.hidden) continue
    // the line, seen from the stand-in: moved, turned back and brought to its own size
    const a = -s.turn * RAD
    const turnBack = (q: V3): V3 => [q[0] * Math.cos(a) + q[2] * Math.sin(a), q[1], -q[0] * Math.sin(a) + q[2] * Math.cos(a)]
    const o = mul(turnBack(sub(from, [s.x, s.y, s.z])), 1 / s.size)
    const d = turnBack(dir)
    const b = subjectBox(s)
    let t0 = 0
    let t1 = Infinity
    for (let i = 0; i < 3 && t0 <= t1; i++) {
      // (a thin part still gets a few centimetres to click on)
      const lo = Math.min(b[i], (b[i] + b[i + 3]) / 2 - 0.06 / s.size)
      const hi = Math.max(b[i + 3], (b[i] + b[i + 3]) / 2 + 0.06 / s.size)
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < lo || o[i] > hi) t0 = Infinity
        continue
      }
      const x0 = (lo - o[i]) / d[i]
      const x1 = (hi - o[i]) / d[i]
      t0 = Math.max(t0, Math.min(x0, x1))
      t1 = Math.min(t1, Math.max(x0, x1))
    }
    if (t0 <= t1 && t0 * s.size < near) {
      near = t0 * s.size
      best = s
    }
  }
  return best
}
// The middle of a subject (half way up its box), where its label goes and what "look at it" means.
export function subjectMiddle(s: SceneSubject): V3 {
  const b = subjectBox(s)
  const a = s.turn * RAD
  const mx = ((b[0] + b[3]) / 2) * s.size
  const mz = ((b[2] + b[5]) / 2) * s.size
  return [s.x + mx * Math.cos(a) + mz * Math.sin(a), s.y + ((b[1] + b[4]) / 2) * s.size, s.z - mx * Math.sin(a) + mz * Math.cos(a)]
}
export function subjectTop(s: SceneSubject): V3 {
  const m = subjectMiddle(s)
  return [m[0], s.y + subjectBox(s)[4] * s.size, m[2]]
}

// How big a subject is as it stands in the shot: [wide, high, deep] in metres.
export function subjectSize(s: SceneSubject): V3 {
  const b = subjectBox(s)
  const r2 = (v: number) => Math.round(v * s.size * 100) / 100
  return [r2(b[3] - b[0]), r2(b[4] - b[1]), r2(b[5] - b[2])]
}
// Where the camera has to look, and from how far, for all of `list` to be in the picture (its angle and lens stay):
// the ball around everything, seen whole. null when there is nothing to look at.
export function fitCamera(cam: SceneCamera, aspect: number, list: SceneSubject[]): { x: number; y: number; z: number; dist: number } | null {
  const lo: V3 = [Infinity, Infinity, Infinity]
  const hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const s of list) {
    if (s.hidden) continue
    const b = subjectBox(s)
    const a = s.turn * RAD
    for (let corner = 0; corner < 8; corner++) {
      const q: V3 = [(corner & 1 ? b[3] : b[0]) * s.size, (corner & 2 ? b[4] : b[1]) * s.size, (corner & 4 ? b[5] : b[2]) * s.size]
      const w: V3 = [s.x + q[0] * Math.cos(a) + q[2] * Math.sin(a), s.y + q[1], s.z - q[0] * Math.sin(a) + q[2] * Math.cos(a)]
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], w[i])
        hi[i] = Math.max(hi[i], w[i])
      }
    }
  }
  if (!Number.isFinite(lo[0])) return null
  const radius = Math.max(0.5, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2)
  const tanH = GATE / 2 / cam.lens
  const half = Math.atan(Math.min(tanH, tanH / aspect))
  const r2 = (v: number) => Math.round(v * 100) / 100
  return { x: r2((lo[0] + hi[0]) / 2), y: r2((lo[1] + hi[1]) / 2), z: r2((lo[2] + hi[2]) / 2), dist: r2(Math.max(CAM_RANGE.dist[0], Math.min(CAM_RANGE.dist[1], (radius / Math.sin(half)) * 1.05))) }
}

// ---- in words, for the status line and for an AI ----
const r1 = (v: number) => Math.round(v * 10) / 10
export function cameraWords(cam: SceneCamera): string {
  const side = ((cam.orbit % 360) + 540) % 360 - 180
  const from = Math.abs(side) < 20 ? 'from the front' : Math.abs(side) > 160 ? 'from behind' : side > 0 ? (Math.abs(side - 90) < 25 ? 'from the right side' : side < 90 ? 'from the front right' : 'from behind on the right') : Math.abs(side + 90) < 25 ? 'from the left side' : side > -90 ? 'from the front left' : 'from behind on the left'
  const high = cam.rise > 60 ? 'looking straight down' : cam.rise > 25 ? 'from high up' : cam.rise < -3 ? 'from low down' : 'at eye level'
  return `${from}, ${high}, ${r1(cam.dist)} m away, ${Math.round(cam.lens)} mm lens${cam.shake > 0 ? ', hand-held' : ''}`
}
