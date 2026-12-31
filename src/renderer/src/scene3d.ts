// Drawing a 3D shot (shared/scene.ts) with three.js. This is the ONLY file that knows three.js.
//
// One drawing for everything: the preview lays the picture made here on the program canvas, and the
// export gets pictures made by the same function (one, or one per frame while something moves), so
// what is seen is what exports. The camera is not worked out here: cameraPose (shared/scene.ts) gives
// where it is and which way it looks, and three.js is only handed that.
//
// Flat colours (shade 0) are drawn without any light, so a stand-in is exactly its colour in the
// picture: that is what a video model reads best, and what scene-test measures. With shade above 0
// the same stand-ins are lit by a sun and throw shadows.
//
// A grey box (scene.grey) is the other way to hand a shot to a video model: greys, lit, no outlines, no metre
// lines, and only the subjects marked `keep` in their colour. It says where, how big and how the camera moves,
// and leaves the look to the prompt and the reference pictures.
import {
  AmbientLight,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  WebGLRenderer
} from 'three'
import type { Clip } from '../../shared/project'
import { activeMovement, progress } from '../../shared/camera'
import { movement } from '../../shared/camera-settings'
import { sceneAt, subjectMiddle, cameraPose, greyOf, partsOf, NEAR, rgbOf, SceneProps } from '../../shared/scene'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any // (three.js is untyped here: see three.d.ts)

const RAD = Math.PI / 180
let renderer: Any = null
let failed = false
let sizeW = 0
let sizeH = 0

interface Built {
  sig: string
  scene: Any
  camera: Any
  groups: Map<string, Any>
  ambient: Any
  sun: Any
  grids: Any[]
  materials: Any[]
}
const built = new Map<string, Built>() // the few shots drawn lately, each kept ready
const KEEP = 6

// the solids every stand-in is made of, one metre big; a part scales them to its own size
let solids: { box: Any; ball: Any; cyl: Any; cone: Any; edges: Record<string, Any> } | null = null
function shapes() {
  if (solids) return solids
  const box = new BoxGeometry(1, 1, 1)
  const ball = new SphereGeometry(0.5, 28, 18)
  const cyl = new CylinderGeometry(0.5, 0.5, 1, 28)
  const cone = new ConeGeometry(0.5, 1, 24)
  solids = { box, ball, cyl, cone, edges: { box: new EdgesGeometry(box, 30), cyl: new EdgesGeometry(cyl, 30), cone: new EdgesGeometry(cone, 30) } }
  return solids
}

function gl(): Any {
  if (failed) return null
  if (renderer) return renderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(1)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
    // (the graphics card can take the picture away, say when the driver restarts: start afresh then)
    renderer.domElement.addEventListener('webglcontextlost', () => {
      renderer = null
      solids = null
      built.clear()
      sizeW = sizeH = 0
    })
  } catch {
    failed = true
    renderer = null
  }
  return renderer
}
// (a test can ask whether 3D is to be had on this computer at all)
export const canDraw3d = (): boolean => !!gl()

// (an object of its own is told apart by its list of parts: a changed object is a new list, so a number per list will do)
const listNo = new WeakMap<object, number>()
let lists = 0
const partsKey = (parts: object | undefined): number => {
  if (!parts) return 0
  let n = listNo.get(parts)
  if (!n) listNo.set(parts, (n = ++lists))
  return n
}
const signature = (sc: SceneProps): string =>
  `${sc.shade > 0 ? 1 : 0}|${sc.grey ? 1 : 0}|${sc.ground}|${sc.sky}|${sc.grid ? 1 : 0}|${sc.subjects.map((s) => `${s.id}:${s.kind}:${s.color}:${s.hidden ? 1 : 0}:${s.keep ? 1 : 0}:${s.kind === 'custom' ? partsKey(s.parts) : 0}`).join(',')}`

function build(sc: SceneProps, sig: string): Built {
  const grey = !!sc.grey
  const lit = sc.shade > 0 || grey
  // (in a grey box every colour is its grey, but for the subjects that keep theirs)
  const tint = (hex: string, keep = false) => (grey && !keep ? greyOf(hex) : hex)
  const S = shapes()
  const scene = new Scene()
  scene.background = new Color(tint(sc.sky))
  scene.fog = new Fog(tint(sc.sky), 70, 260) // (far away the ground goes over into the sky)
  const materials: Any[] = []
  const paint = (color: Any, extra: Record<string, unknown> = {}) => {
    const m = lit ? new MeshLambertMaterial({ color, ...extra }) : new MeshBasicMaterial({ color, ...extra })
    materials.push(m)
    return m
  }
  // the ground: pushed a hair back, so the lines on it are never half hidden by it
  const ground = new Mesh(new PlaneGeometry(6000, 6000), paint(new Color(tint(sc.ground)), { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = lit
  scene.add(ground)
  const grids: Any[] = []
  if (sc.grid && !grey) {
    const [r, g, b] = rgbOf(sc.ground)
    const line = 0.299 * r + 0.587 * g + 0.114 * b > 140 ? 0x000000 : 0xffffff
    // one-metre lines near the camera, ten-metre lines as far as the eye reaches
    for (const [size, steps, opacity] of [
      [100, 100, 0.14],
      [400, 40, 0.26]
    ]) {
      const grid = new GridHelper(size, steps, line, line)
      grid.material.transparent = true
      grid.material.opacity = opacity
      grid.material.depthWrite = false
      materials.push(grid.material)
      scene.add(grid)
      grids.push(grid)
    }
  }
  const groups = new Map<string, Any>()
  for (const s of sc.subjects) {
    if (s.hidden) continue
    const group = new Group()
    const base = new Color(tint(s.color, s.keep))
    // the outline of every block: darker than the colour, or lighter when the colour is nearly black
    const [r, g, b] = rgbOf(s.color)
    const edge = new LineBasicMaterial({ color: 0.299 * r + 0.587 * g + 0.114 * b < 50 ? base.clone().lerp(new Color(0xffffff), 0.4) : base.clone().multiplyScalar(0.42) })
    materials.push(edge)
    const tones = new Map<string, Any>()
    const edges = new Map<string, Any>([['', edge]])
    for (const part of partsOf(s)) {
      const tone = part.tone ?? 1
      const own = part.color || ''
      let mat = tones.get(`${own}|${tone}`)
      if (!mat) {
        const from = own ? new Color(tint(own, s.keep)) : base
        tones.set(`${own}|${tone}`, (mat = paint(tone === 1 ? from : from.clone().multiplyScalar(tone))))
      }
      const mesh = new Mesh(S[part.shape], mat)
      // a turned part sits in a holder that is turned about the part's own middle
      let holder: Any = mesh
      if (part.turn) {
        holder = new Group()
        holder.rotation.set(part.turn[0] * RAD, part.turn[1] * RAD, part.turn[2] * RAD)
        holder.add(mesh)
      }
      holder.position.set(part.at[0], part.at[1], part.at[2])
      const [w, h, d] = part.size
      if ((part.shape === 'cyl' || part.shape === 'cone') && part.axis === 'x') {
        mesh.rotation.z = -Math.PI / 2
        mesh.scale.set(h, w, d)
      } else if ((part.shape === 'cyl' || part.shape === 'cone') && part.axis === 'z') {
        mesh.rotation.x = Math.PI / 2
        mesh.scale.set(w, d, h)
      } else mesh.scale.set(w, h, d)
      mesh.castShadow = lit
      mesh.receiveShadow = lit
      const lines = S.edges[part.shape]
      if (lines && !grey) {
        let line = edges.get(own)
        if (!line) {
          const [pr, pg, pb] = rgbOf(own)
          const c = new Color(own)
          line = new LineBasicMaterial({ color: 0.299 * pr + 0.587 * pg + 0.114 * pb < 50 ? c.lerp(new Color(0xffffff), 0.4) : c.multiplyScalar(0.42) })
          materials.push(line)
          edges.set(own, line)
        }
        mesh.add(new LineSegments(lines, line))
      }
      group.add(holder)
    }
    scene.add(group)
    groups.set(s.id, group)
  }
  const ambient = new AmbientLight(0xffffff, Math.PI)
  scene.add(ambient)
  const sun = new DirectionalLight(0xffffff, 0)
  sun.castShadow = lit
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -36
  sun.shadow.camera.right = sun.shadow.camera.top = 36
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 220
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun)
  scene.add(sun.target)
  return { sig, scene, camera: new PerspectiveCamera(40, 16 / 9, NEAR, 3000), groups, ambient, sun, grids, materials }
}

function ready(sc: SceneProps): Built {
  const sig = signature(sc)
  let b = built.get(sig)
  if (b) {
    built.delete(sig) // (back to the end of the line: the one drawn longest ago goes first)
    built.set(sig, b)
    return b
  }
  b = build(sc, sig)
  built.set(sig, b)
  while (built.size > KEEP) {
    const [oldest, gone] = built.entries().next().value as [string, Built]
    for (const m of gone.materials) m.dispose()
    gone.sun.shadow.map?.dispose()
    built.delete(oldest)
  }
  return b
}

// The picture of a shot, W x H pixels, as it is `local` seconds into its clip (the scene handed in
// already has its keyframes worked in: sceneAt). The canvas returned is the drawing surface itself:
// lay it on the picture at once, or copy it (sceneFrame) before the next shot is drawn.
export function drawScene(W: number, H: number, sc: SceneProps, local = 0, dx = 0, dy = 0, focus = 1): HTMLCanvasElement {
  const r = gl()
  if (!r) return sorry(W, H)
  if (sizeW !== W || sizeH !== H) {
    r.setSize(W, H, false)
    sizeW = W
    sizeH = H
  }
  const b = ready(sc)
  for (const s of sc.subjects) {
    const g = b.groups.get(s.id)
    if (!g) continue
    g.position.set(s.x, s.y, s.z)
    // (turned to where it faces, then tipped forward and leaned aside about its own lines)
    g.rotation.set((s.tip || 0) * RAD, s.turn * RAD, -(s.lean || 0) * RAD, 'YXZ')
    g.scale.setScalar(s.size)
  }
  const pose = cameraPose(sc.camera, W / H, local)
  const cam = b.camera
  cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2])
  cam.up.set(pose.u[0], pose.u[1], pose.u[2])
  cam.lookAt(pose.pos[0] + pose.f[0], pose.pos[1] + pose.f[1], pose.pos[2] + pose.f[2])
  cam.fov = (2 * Math.atan(pose.tanV)) / RAD
  cam.aspect = W / H
  // Shift the lens in its plane without toe-in. Off-axis projection keeps the
  // plane of focus stationary. updateProjectionMatrix resets last sample's shift.
  cam.updateProjectionMatrix()
  if (dx || dy) {
    cam.position.x += dx*pose.r[0]+dy*pose.u[0]
    cam.position.y += dx*pose.r[1]+dy*pose.u[1]
    cam.position.z += dx*pose.r[2]+dy*pose.u[2]
    cam.projectionMatrix.elements[8] -= dx/(pose.tanH*focus)
    cam.projectionMatrix.elements[9] -= dy/(pose.tanV*focus)
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  }
  // the haze that takes the far ground into the sky starts further away when the camera stands far back,
  // so a large set seen whole is not lost in it
  b.scene.fog.near = Math.max(70, sc.camera.dist * 2.5)
  b.scene.fog.far = Math.max(260, sc.camera.dist * 9)
  // the lines on the ground go along with the camera in steps of ten metres, so they never run out
  for (const grid of b.grids) grid.position.set(Math.round(sc.camera.x / 10) * 10, 0, Math.round(sc.camera.z / 10) * 10)
  // (a grey box is always lit: without light a grey thing on grey ground has no shape)
  const shade = Math.max(sc.grey ? 0.8 : 0, Math.min(1, sc.shade))
  b.ambient.intensity = Math.PI * (1 - 0.5 * shade)
  b.sun.intensity = Math.PI * 0.65 * shade
  const st = sc.sunTurn * RAD
  const sr = sc.sunRise * RAD
  b.sun.target.position.set(sc.camera.x, 0, sc.camera.z)
  b.sun.position.set(sc.camera.x + Math.sin(st) * Math.cos(sr) * 90, Math.sin(sr) * 90, sc.camera.z + Math.cos(st) * Math.cos(sr) * 90)
  r.render(b.scene, cam)
  return r.domElement
}

// The same exposure in the viewer, still requests and export. The sharp path
// draws once. With optics on, accumulate subframes onto one reusable surface.
let exposure: HTMLCanvasElement | undefined
export function shotFrame(W: number, H: number, c: Clip, t: number, fps: number) {
  const sc = sceneAt(c,t,W/H)
  const m = activeMovement(sc) || (sc.exposure && movement(sc.exposure))
  if (!m || (!m.dof && !m.shutter)) return drawScene(W,H,sc,t-c.start)
  exposure ||= document.createElement('canvas')
  if (exposure.width !== W || exposure.height !== H) { exposure.width = W; exposure.height = H }
  const ctx = exposure.getContext('2d')!
  const n = m.samples
  const who = m.autofocus && sc.subjects.find(s => s.id === m.subject && !s.hidden)
  let focus = m.focus + (m.endFocus-m.focus)*progress(c,m,t-c.start)
  if (who) {
    const p = cameraPose(sc.camera,W/H,t-c.start)
    focus = Math.max(.1,subjectMiddle(who).reduce((z,v,j)=>z+(v-p.pos[j])*p.f[j],0))
  }
  for (let i=0;i<n;i++) {
    const u = (i+.5)/n
    const time = t+(u-.5)*m.shutter/(360*fps)
    const sample = m.shutter ? sceneAt(c,time,W/H) : sc
    const radius = m.dof ? Math.sqrt(u)*sample.camera.lens*m.sensor/(36*2000*m.aperture) : 0
    const angle = i*2.39996323
    ctx.globalAlpha = 1/(i+1)
    ctx.drawImage(drawScene(W,H,sample,time-c.start,radius*Math.cos(angle),radius*Math.sin(angle),focus),0,0)
  }
  ctx.globalAlpha = 1
  return exposure
}

// The same picture on a canvas of its own (for the export, which keeps it while the next one is drawn).
let sheet: HTMLCanvasElement | null = null
export function sceneFrame(W: number, H: number, sc: SceneProps, local = 0): HTMLCanvasElement {
  sheet ||= document.createElement('canvas')
  if (sheet.width !== W || sheet.height !== H) {
    sheet.width = W
    sheet.height = H
  }
  const ctx = sheet.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.drawImage(drawScene(W, H, sc, local), 0, 0, W, H)
  return sheet
}

// A computer whose graphics cannot draw 3D: the shot says so, in the picture, instead of staying black.
let note: HTMLCanvasElement | null = null
function sorry(W: number, H: number): HTMLCanvasElement {
  note ||= document.createElement('canvas')
  if (note.width !== W || note.height !== H) {
    note.width = W
    note.height = H
    const ctx = note.getContext('2d')!
    ctx.fillStyle = '#2a3340'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#fff'
    ctx.font = `${Math.round(H / 22)}px system-ui`
    ctx.textAlign = 'center'
    ctx.fillText('This computer cannot draw 3D shots (its graphics are switched off).', W / 2, H / 2)
  }
  return note
}
