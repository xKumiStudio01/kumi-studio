// All inputs are immutable shot data and time. No playback clock, renderer or previous frame.
import type { Clip, Key } from './project'
import { valueAt } from './ease'
import { clamp, movement, type Movement } from './camera-settings'
import { CAM_FIELDS, CAM_RANGE, SUB_FIELDS, subjectMiddle, subjectSize, shakeAt, type SceneProps, type SceneCamera, type V3, type SceneSubject } from './scene'

export interface CameraBackend {
  evaluate(clip: Clip, scene: SceneProps, settings: Movement, local: number, aspect: number): SceneCamera
}
const D = Math.PI / 180
const wrap = (a: number) => a - 360 * Math.floor((a + 180) / 360)
const mix = (x: number, y: number, t: number) => x + (y - x) * t
const xyz = ['x', 'y', 'z'] as const
const delta = (a: V3, b: V3): V3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
const plus = (a: V3, b: V3, k = 1): V3 => [a[0]+k*b[0], a[1]+k*b[1], a[2]+k*b[2]]
const smooth = (v: number) => v*v*(3-2*v)
const arm = (yaw: number, rise: number, length: number): V3 => [
  Math.sin(yaw*D)*Math.cos(rise*D)*length, Math.sin(rise*D)*length, Math.cos(yaw*D)*Math.cos(rise*D)*length
]
const norm = new WeakMap<Movement, Movement>()
export function activeMovement(sc?: SceneProps) {
  const raw = sc?.movement
  if (!raw || typeof raw !== 'object') return
  let m = norm.get(raw)
  if (!m) { m = movement(raw); norm.set(raw, m) }
  return m.rig === 'standard' ? undefined : m
}
export function cameraWarning(sc: SceneProps, m = activeMovement(sc)) {
  if (m?.subject && !sc.subjects.some(s => s.id === m.subject && !s.hidden))
    return 'Target ' + m.subject + ' is missing or hidden. Select a visible subject to resume tracking.'
  if (m?.rig === 'vehicle' && !m.subject) return 'Select a vehicle or another subject for the mount.'
  return ''
}
export const progress = (c: Clip, m: Movement, local: number) => {
  const f = clamp((local + c.in - m.origin) / m.span, 0, 1)
  return mix(f, smooth(f), m.ramp)
}

function segment(k: Key[], t: number) {
  let i = 0, j = k.length - 1
  while (j - i > 1) {
    const mid = (i + j) >>> 1
    if (k[mid].t <= t) i = mid
    else j = mid
  }
  return i
}
function pathValue(k: Key[], t: number, curve: boolean) {
  if (k.length < 2 || t <= k[0].t || t >= k[k.length - 1].t) return valueAt(k, t, 0)
  const i = segment(k,t), a = k[i], b = k[i+1]
  const u = (t-a.t)/Math.max(1e-9,b.t-a.t)
  if (!curve) return mix(a.v,b.v,u)
  const prev = k[i-1] || a, next = k[i+2] || b
  const m0 = (b.v-prev.v)*(b.t-a.t)/(b.t-prev.t)
  const m1 = (next.v-a.v)*(b.t-a.t)/(next.t-a.t)
  return mix(a.v,b.v,smooth(u)) + u*(1-u)*((1-u)*m0-u*m1)
}
// Pan and roll have a seam. Orbit is deliberately unwrapped for authored multi-turn moves.
const angles = new WeakMap<Key[], Key[]>()
function unwrapped(k: Key[]) {
  let keys = angles.get(k)
  if (!keys) {
    let v = k[0].v
    keys = k.map(q => ({ ...q, v: v += wrap(q.v-v) }))
    angles.set(k,keys)
  }
  return keys
}
const arcs = new WeakMap<object, Map<string, Key[]>>()
// Reparameterise the XYZ rail by measured arc length. Only the immutable position tracks
// determine this table. A trim, edit or undo selects the corresponding key object.
function railTime(c: Clip, m: Movement, t: number) {
  if ((!m.constant && !m.maxSpeed) || !c.keys) return t
  let tables = arcs.get(c.keys)
  if (!tables) { tables = new Map(); arcs.set(c.keys, tables) }
  let table = tables.get(m.path)
  if (!table) {
    const tracks = xyz.map(f => c.keys?.[('cam.'+f) as 'cam.x']).filter((k): k is Key[] => !!k?.length)
    const times = [...new Set(tracks.flatMap(k => k.map(q => q.t)))].sort((a,b) => a-b)
    const at = (x: number) => tracks.map(k => m.path === 'keys' ? valueAt(k,x,0) : pathValue(k,x,m.path === 'curve'))
    let prev = at(times[0] || 0), dist = 0
    table = [{t: 0, v: times[0] || 0}]
    const steps = Math.max(1, Math.min(32, Math.ceil(16000 / times.length)))
    for (let i=1;i<times.length;i++) for (let j=1;j<=steps;j++) {
      const x = mix(times[i-1], times[i], j/steps), p = at(x)
      dist += Math.hypot(...p.map((v,l) => v-prev[l]))
      if (dist > table[table.length-1].t) table.push({ t: dist, v: x })
      prev = p
    }
    tables.set(m.path,table)
  }
  if (table.length < 2) return t
  const last = table[table.length-1]
  const duration = Math.max(last.v-table[0].v, m.maxSpeed ? last.t/m.maxSpeed : 0)
  return valueAt(table, last.t*clamp((t-table[0].v)/duration,0,1),t)
}
// Stretch over-fast turns without changing the project keys. The result is
// keyed by both immutable animation and rig, and can be discarded with either.
const turns = new WeakMap<Key[],WeakMap<Movement,Key[]>>()
function capped(k: Key[], m: Movement) {
  if (!m.maxTurn) return k
  let cache = turns.get(k)
  if (!cache) { cache = new WeakMap(); turns.set(k,cache) }
  let out = cache.get(m)
  if (!out) {
    let time = k[0].t
    out = k.map((q,i)=>{
      if (i) time = Math.max(q.t,time+Math.abs(q.v-k[i-1].v)/m.maxTurn)
      return {t:time,v:q.v}
    })
    cache.set(m,out)
  }
  return out
}
function controls(c: Clip, m: Movement, t: number): SceneCamera {
  const cam = { ...c.scene!.camera }
  const rail = railTime(c,m,t)
  for (const f of CAM_FIELDS) {
    const k = c.keys?.[`cam.${f}`]
    if (!k?.length) continue
    if (f === 'x' || f === 'y' || f === 'z')
      cam[f] = m.path === 'keys' ? valueAt(k,rail,cam[f]) : pathValue(k,rail,m.path === 'curve')
    else if (f === 'lens' || f === 'dist' || f === 'shake') cam[f] = valueAt(k,t,cam[f])
    else cam[f] = valueAt(capped(f === 'pan' || f === 'roll' ? unwrapped(k) : k,m),t,cam[f])
  }
  return cam
}
function subjectAt(c: Clip, s: SceneSubject, t: number) {
  const out = { ...s }
  for (const f of SUB_FIELDS) {
    const k = c.keys?.[`${s.id}.${f}`]
    if (k?.length) out[f] = valueAt(k,t,0)
  }
  return out
}
// Closed finite response kernel. Sample at fixed fractions of the response time rather
// than replaying a simulation since frame zero. The tail at low damping allows overshoot.
function filter(c: Clip, m: Movement, who: SceneSubject | undefined, local: number) {
  const start = m.origin - c.in
  const flight = m.rig === 'drone' || m.rig === 'fpv'
  const tau = ((m.rig === 'tripod' ? .3*m.angular : 0) + m.responseMs/1000 + m.smoothing*.35 + (flight ? m.radius*.014 : 0))*(.5+m.weight)
  const turn = tau + .45*m.angular
  const t = local - m.delay/1000
  const cameraTime = (x: number) => start + Math.max(0,x-start)*(flight ? m.speed : 1)
  const at = (x: number) => controls(c,m,cameraTime(x))
  const cam = at(t)
  const centre = (x: number) => subjectMiddle(subjectAt(c,who!, Math.max(start,x)))
  const target: V3 = [0,0,0]
  let heading = 0
  const steps = turn > 0 ? 18 : 1
  let sum = 0
  const accum = { ...cam }
  for (const f of CAM_FIELDS) accum[f] = 0
  for (let i=0;i<steps;i++) {
    const u = i/3
    const w = Math.exp(-u)*(1 - Math.max(0,.65-m.damping)*Math.max(0,u-2)*2)
    sum += w
    const x = t-u*tau
    const pos = i && tau ? at(x) : cam
    const rot = turn === tau ? pos : at(t-u*turn)
    for (const f of CAM_FIELDS) accum[f] += w*(f === 'pan' || f === 'tilt' || f === 'roll' || f === 'orbit' || f === 'rise' ? rot : pos)[f]
    if (who) {
      const subject = subjectAt(c,who,Math.max(start,x))
      heading += w*subject.turn
      const p = subjectMiddle(subject)
      const ahead = m.lookAhead ? plus(p,delta(p,centre(x-.12)),m.lookAhead/.12) : p
      for (let j=0;j<3;j++) target[j] += w*ahead[j]
    }
  }
  for (const f of CAM_FIELDS) accum[f] /= sum
  // Leave independently timed optics and existing shake alone.
  accum.lens = cam.lens
  accum.shake = cam.shake
  return { cam: accum, target: target.map(n=>n/sum) as V3, heading: heading/sum, at, centre }
}

// Segment vs expanded oriented boxes. Stop on the near side of the first obstruction.
// A second, wider envelope eases the approach to silhouettes without frame history.
function avoid(sc: SceneProps, m: Movement, from: V3, desired: V3): V3 {
  const ray = delta(desired,from)
  let limit = 1
  for (const s of sc.subjects) {
    if (s.hidden || s.id === m.subject || !['building','wall','box','custom','vehicle'].includes(s.kind)) continue
    const a = s.turn*D, cs = Math.cos(a), sn = Math.sin(a)
    const local = ([x,y,z]: V3): V3 => [cs*x-sn*z,y,sn*x+cs*z]
    const p = local(delta(from,subjectMiddle(s))), v = local(ray), size = subjectSize(s)
    if (s.tip || s.lean) size.fill(Math.hypot(...size))
    // A pivot can itself be within a box. In that case keep an outside
    // camera outside, or move an inside camera out through its nearest face.
    if (p.every((n,i)=>Math.abs(n)<size[i]/2+m.clearance)) {
      const end = plus(p,v)
      const gaps = end.map((n,i)=>size[i]/2+m.clearance-Math.abs(n))
      if (gaps.every(g=>g>0)) {
        const axis = gaps.indexOf(Math.min(...gaps))
        const push: V3 = [0,0,0]
        push[axis] = gaps[axis]*(Math.sign(end[axis])||1)
        const [x,y,z] = push
        return plus(desired,[x*cs+z*sn,y,z*cs-x*sn])
      }
      continue
    }
    const hit = (pad: number) => {
      let near = 0, far = 1
      for (let i=0;i<3;i++) {
        const extent = size[i]*.5+pad
        if (Math.abs(v[i]) < 1e-9) { if (Math.abs(p[i])>extent) return 1; continue }
        const l = (-extent-p[i])/v[i], h = (extent-p[i])/v[i]
        near = Math.max(near, Math.min(l,h))
        far = Math.min(far, Math.max(l,h))
        if (near > far) return 1
      }
      return near
    }
    for (let j=0;j<6;j++) {
      const h = hit(m.clearance+j*.08)
      limit = Math.min(limit, mix(h,1,smooth(j/6)))
    }
  }
  const pos = plus(from,ray,limit)
  pos[1] = Math.max(pos[1],m.clearance)
  return pos
}

export const cinematicCamera: CameraBackend = {
  evaluate(c, sc, m, local, aspect) {
    const who = sc.subjects.find(s => s.id === m.subject && !s.hidden)
    const start = m.origin-c.in
    const elapsed = local-start
    const f = progress(c,m,local)
    const { cam, target, heading, at, centre } = filter(c,m,who,local)
    const pivot: V3 = [cam.x,cam.y,cam.z]
    const relative = who && m.relative ? heading : 0
    const tracking = who && m.follow && m.rig !== 'tripod'
    const base = tracking ? plus(target,delta(pivot,m.anchor)) : pivot
    const side = arm(relative+90,0,m.offsetX)
    const offset = plus(plus(side,arm(relative,0,m.offsetZ)),[0,m.offsetY,0])
    let yaw = cam.orbit + m.bearing + relative + f*m.sweep
    let rise = clamp(cam.rise + f*m.lift,-89,89)
    const distance = cam.dist-m.travel*f
    if (m.zoom) cam.lens *= Math.max(.2,distance)/cam.dist
    if (m.dof && m.breathing) {
      const focus = who && m.autofocus ? cam.dist : mix(m.focus,m.endFocus,f)
      const focal = cam.lens/1000
      cam.lens *= 1 + m.breathing*focal/Math.max(.05,focus-focal)
    }
    cam.lens = clamp(cam.lens*36/m.sensor,4,800)
    cam.dist = clamp(Math.abs(distance),.2,2000)
    let pos = plus(plus(base,offset),arm(yaw,rise,distance))
    if (m.rig === 'tripod') {
      const initial = at(start)
      pos = plus([initial.x,initial.y,initial.z],arm(initial.orbit,initial.rise,initial.dist))
    }
    // Local acceleration, in the direction of travel and across it.
    if (m.rig === 'drone' || m.rig === 'fpv' || m.rig === 'vehicle') {
      const location = (t: number): V3 => {
        if (tracking) return centre(t)
        const a = at(t)
        return plus([a.x,a.y,a.z],arm(a.orbit,a.rise,a.dist))
      }
      const d = .18+m.radius*.012
      const now = location(local)
      const v = delta(now,location(local-d))
      const accel = delta(delta(location(local+d),now),v)
      const lateral = (accel[0]*Math.cos(yaw*D)-accel[2]*Math.sin(yaw*D))/(d*d)
      cam.roll -= m.bank*Math.tanh(lateral/8)
      if (m.rig === 'fpv') cam.tilt += 12*Math.tanh(v[1]/d/4)
      if (m.rig === 'vehicle') {
        pos[1] += .045*Math.tanh(accel[1]/(d*d))
        cam.tilt += 1.4*Math.tanh((accel[2]*Math.cos(yaw*D)+accel[0]*Math.sin(yaw*D))/(d*d*5))
      }
    }
    // A following body has inertia, while the lens can keep the live subject in frame.
    // A stationary head responds with its own damping.
    const aimAt = tracking && who ? subjectMiddle(who) : target
    if (m.avoid && m.rig !== 'tripod') pos = avoid(sc,m,who ? aimAt : base,pos)
    pos[1] = Math.max(.1,pos[1])
    if (who && m.aim) {
      const [x,y,z] = delta(pos,aimAt)
      const len = Math.hypot(x,y,z)
      if (len > .001) {
        const angle = Math.atan2(x,z)/D
        cam.pan += wrap(yaw-angle)
        // Invert projection for the requested screen point, including portrait frames.
        const sx = (m.frameX-.5)*36/cam.lens, sy = (.5-m.frameY)*36/(cam.lens*aspect)
        const roll = (m.horizon ? 0 : cam.roll)*D
        const right = sx*Math.cos(roll)+sy*Math.sin(roll)
        const up = sy*Math.cos(roll)-sx*Math.sin(roll)
        const pitch = Math.asin(clamp(-y/len*Math.sqrt(1+right*right/(1+up*up)),-1,1))-Math.atan(up)
        cam.pan -= Math.atan2(right,Math.cos(pitch)-up*Math.sin(pitch))/D
        cam.tilt += pitch/D+rise
        if (Math.abs(cam.tilt)>89) { rise = clamp(rise-cam.tilt,-89,89); cam.tilt = 0 }
      }
    }
    if (m.drift && m.rig !== 'tripod') {
      const phase = elapsed*m.frequency*2*Math.PI
      const noise = (j: number) => .55*Math.sin(phase*(.41+j*.07)+m.seed*j)+.3*Math.sin(phase*(1.29+j*.21)+m.seed*7)+.15*Math.sin(phase*(2.57+j*.08)+j)
      const scale = m.drift*(1-m.stabilisation)
      const step = m.rig === 'shoulder' || m.rig === 'steadicam' ? Math.sin(phase) : 0
      cam.pan += scale*noise(1)
      cam.tilt += scale*(noise(2)+.42*step)
      cam.roll += scale*(noise(3)*.55+.35*Math.sin(phase/2))
      pos = plus(pos,arm(yaw+90,0,scale*.04*noise(4)))
      pos[1] += scale*(.03*noise(5)+step*.047)
    }
    // Fold the original shake into the pose exactly once. Splitting a shot keeps its phase.
    if (cam.shake) {
      const w = shakeAt(elapsed)
      cam.pan += w[0]*cam.shake
      cam.tilt += w[1]*cam.shake
      cam.roll += w[2]*cam.shake
      cam.shake = 0
    }
    if (m.horizon) cam.roll = 0
    cam.roll = wrap(cam.roll)
    cam.pan = wrap(cam.pan)
    cam.orbit = Math.abs(yaw) > 3600 ? wrap(yaw) : yaw
    cam.rise = clamp(rise,-89,89)
    const point = delta(pos,arm(cam.orbit,cam.rise,cam.dist))
    ;[cam.x,cam.y,cam.z] = point
    for (const k of CAM_FIELDS) cam[k] = Number.isFinite(cam[k]) ? clamp(cam[k],...CAM_RANGE[k]) : sc.camera[k]
    return cam
  }
}
