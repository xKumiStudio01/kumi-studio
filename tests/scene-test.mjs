// 3D shots (2026-12-29): a clip that is a small 3D scene the editor draws, for working a shot out
// before it is filmed or generated: a camera, and stand-ins made of blocks in one flat colour each.
// Checked here:
//  - the picture is what the numbers say: each stand-in shows in its own colour exactly where the
//    camera's maths (shared/scene.ts) puts it, for several cameras (orbit, lens, pan, tilt, roll);
//  - camera and subjects move by ordinary keyframes: paths, animate, a cut and a trim keep them;
//  - the export shows the same frame as the preview at the same moment (a shot that does not
//    start where the export starts, and a camera that shakes);
//  - the Clip tab's controls and the dragging in the picture do what the commands do, one undo step each;
//  - what an AI is told, read the way a chat reads it.
// TEST copy (port 3276).
import { ROOT, FFMPEG } from './paths.mjs'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/scene`
fs.mkdirSync(OUT, { recursive: true })
const info = () => JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', 'bridge-3276.json'), 'utf8'))
const base = 'http://127.0.0.1:3276'
const hdr = () => ({ Authorization: `Bearer ${info().token}`, 'Content-Type': 'application/json' })
const get = async (r) => (await fetch(base + r, { headers: hdr() })).json()
const post = async (r, body) => {
  const res = await fetch(base + r, { method: 'POST', headers: hdr(), body: JSON.stringify(body) })
  const j = await res.json()
  if (!res.ok) throw new Error(`${r}: ${j.error}`)
  return j
}
const act = (name, args) => post('/action', { name, args }).then((r) => r.result)
const evaluate = (code) => post('/eval', { code }).then((r) => r.result)
const input = (events) => post('/input', { events })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const refused = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message || e).replace(/error/gi, 'refusal')
  }
}
const state = async () => (await get('/state')).project
const fps = 30
const W = 640
const H = 360
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const close = (a, b, tol) => !!a && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= tol)
const RED = '#e53935'
const BLUE = '#1e6fe0'
const YELLOW = '#f6c915'
const SKY = '#aebfd0'
const GROUND = '#5d6b5a'

// the preview's own pixels at a moment (from a copy of the program canvas, never the canvas itself)
const previewPixels = (T, pts) =>
  evaluate(`(async () => {
    await window.__vedit.frame(${T}, 32)
    const cv = document.querySelector('.viewer.program canvas')
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height
    const x = c.getContext('2d'); x.drawImage(cv, 0, 0)
    return ${JSON.stringify(pts)}.map(([u, v]) => [...x.getImageData(Math.min(cv.width - 1, Math.round(u * cv.width)), Math.min(cv.height - 1, Math.round(v * cv.height)), 1, 1).data].slice(0, 3))
  })()`)
// a pixel of frame number n of an exported file
const exportPixel = (file, n, u, v) => {
  const x = Math.min(W - 1, Math.round(u * W))
  const y = Math.min(H - 1, Math.round(v * H))
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `select='eq(n,${n})',format=rgb24,crop=1:1:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 })
  return [...r.stdout.subarray(0, 3)]
}
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const shotOf = async (name) => {
  const f = await get(`/screenshot?max=1600&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.png`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
}
const previewFile = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=${W}&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
const exportFile = (video, n, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', video, '-vf', `select='eq(n,${n})'`, '-frames:v', '1', to])
  return to
}
// where getScene says a subject shows, as fractions of the picture (null: not in it)
// is a subject's colour at its spot? An outline or a darker part (a visor, a wheel) may lie exactly on the middle,
// so the eight points four pixels around it count too: the colour must be there, exactly
const around = (uv) => [[0, 0], [-4, 0], [4, 0], [0, -4], [0, 4], [-4, -4], [4, 4], [-4, 4], [4, -4]].map(([dx, dy]) => [uv[0] + dx / W, uv[1] + dy / H])
const colourAt = async (T, uv, hex, tol = 2) => {
  const got = await previewPixels(T, around(uv))
  return { ok: got.some((g) => close(g, rgb(hex), tol)), got: got[0] }
}
const spot = (sc, id) => {
  const s = sc.subjects.find((x) => x.id === id)
  return s?.inPicture ? [s.inPicture.left / 100, s.inPicture.top / 100] : null
}

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: W, height: H, fps })

// ---- a shot: one clip, drawn by the editor ----
let r = await act('addScene', { time: 2, duration: 4, grid: false })
let p = await state()
let shot = p.clips.find((c) => c.id === r.id)
check('a 3D shot is one clip on a video track, with a person in it to start with', shot?.kind === 'scene' && shot.start === 2 && shot.duration === 4 && shot.scene.subjects.length === 1 && r.subjects[0].id === 's1' && /red person/.test(r.text), r.text)
let sc = await act('getScene', { time: 3 })
let px = await previewPixels(3, [[0.5, 0.03], [0.04, 0.96], spot(sc, 's1')])
check('flat colours are exact: the sky, the ground and the stand-in are their own colour', close(px[0], rgb(SKY), 1) && close(px[1], rgb(GROUND), 1) && close(px[2], rgb(RED), 1), JSON.stringify(px))

// ---- the picture is what the numbers say, from any camera ----
await act('addSubject', { kind: 'box', color: 'blue', x: 3, z: 0, name: 'Crate' })
const b = await act('addSubject', { kind: 'building', x: -7, z: -12 })
p = await state()
shot = p.clips.find((c) => c.id === r.id)
check('a new subject gets the next colour nothing has, and a name of its own or its kind', shot.scene.subjects[1].color === BLUE && shot.scene.subjects[2].color === YELLOW && b.name === 'Building 1' && b.subject === 's3', JSON.stringify(shot.scene.subjects.map((s) => [s.id, s.color, s.name])))
const cameras = [
  { orbit: 0, rise: 10, dist: 9, lens: 35, pan: 0, tilt: 0, roll: 0, x: 0, y: 1, z: 0 },
  { orbit: 70, rise: 32, dist: 13, lens: 35, pan: 0, tilt: 0, roll: 0, x: 0, y: 1, z: 0 },
  { orbit: -120, rise: 6, dist: 11, lens: 22, pan: 8, tilt: -4, roll: 15, x: 0, y: 1, z: 0 },
  { orbit: 200, rise: 62, dist: 22, lens: 50, pan: -3, tilt: 2, roll: -20, x: 1, y: 0.5, z: -2 }
]
const colours = { s1: RED, s2: BLUE, s3: YELLOW }
let seen = 0
let right = 0
const misses = []
for (const cam of cameras) {
  await act('setCamera', { id: r.id, ...cam })
  sc = await act('getScene', { id: r.id, time: 3 })
  const ids = sc.subjects.filter((s) => s.inPicture).map((s) => s.id)
  for (const one of ids) {
    const c = await colourAt(3, spot(sc, one), colours[one])
    seen++
    if (c.ok) right++
    else misses.push(`${one} at orbit ${cam.orbit}: ${JSON.stringify(c.got)}`)
  }
}
check('every subject shows in its own colour where the camera\'s maths says it is (orbit, height, lens, pan, tilt, roll)', seen >= 8 && right === seen, `${right} of ${seen}${misses.length ? ' ' + misses.join('; ') : ''}`)
await act('setCamera', { id: r.id, orbit: 0, rise: 10, dist: 9, lens: 35, pan: 120, tilt: 0, roll: 0, x: 0, y: 1, z: 0 })
sc = await act('getScene', { id: r.id, time: 3 })
check('a subject the camera does not see is said to be out of the picture', sc.subjects.every((s) => s.inPicture === null) && /NOT in the picture/.test(sc.text), sc.text.split('\n').slice(2, 4).join(' | '))
r = { ...r, ...(await act('setCamera', { id: r.id, angle: 'side', pan: 0 })) }
sc = await act('getScene', { id: shot.id, time: 3 })
check('a ready-made angle sets the camera and says where it looks from', sc.camera.orbit === 90 && sc.camera.dist === 9 && /from the right side/.test(sc.cameraInWords), sc.cameraInWords)
const id = shot.id

// ---- camera and subjects move by ordinary keyframes ----
await act('setCamera', { id, orbit: 0, rise: 12, dist: 10 })
let moved = await act('setSubjectPath', { id, subject: 'Crate', points: [{ time: 2, z: 4, turn: 0 }, { time: 4, z: -4, turn: 90 }] })
let keys = await act('getKeyframes', { id })
check('a subject\'s way is keyframes under its own name', moved.subject === 's2' && keys['s2.z']?.length === 2 && keys['s2.turn']?.length === 2 && keys['s2.z'][0].time === 2 && keys['s2.z'][1].time === 4, JSON.stringify(keys))
sc = await act('getScene', { id, time: 3 })
px = await previewPixels(3, [spot(sc, 's2')])
check('half way along, it is half way: in the numbers and in the picture', Math.abs(sc.subjects[1].z) < 0.01 && Math.abs(sc.subjects[1].turn - 45) < 0.01 && close(px[0], rgb(BLUE), 2), `z ${sc.subjects[1].z}, turn ${sc.subjects[1].turn}, pixel ${JSON.stringify(px[0])}`)
await act('setCameraPath', { id, points: [{ time: 2, orbit: 0 }, { time: 6, orbit: 90 }], ease: 'inout' })
await act('animate', { id, prop: 'cam.lens', from: 24, to: 70 })
keys = await act('getKeyframes', { id })
sc = await act('getScene', { id, time: 4 })
check('a camera move is keyframes too, and the usual keyframe commands take a shot\'s names', keys['cam.orbit']?.length === 2 && keys['cam.orbit'][0].ease === 'inout' && keys['cam.lens']?.length === 2 && Math.abs(sc.camera.orbit - 45) < 0.01 && Math.abs(sc.camera.lens - 47) < 0.01, `orbit ${sc.camera.orbit}, lens ${sc.camera.lens}`)
let said = await refused('setKeyframe', { id, prop: 'cam.nope', value: 1 })
const said2 = await refused('setKeyframe', { id, prop: 's9.x', value: 1 })
check('a name the shot does not have is refused in words', /nothing called "cam.nope"/.test(said) && /cam\.orbit/.test(said) && /nothing called "s9.x"/.test(said2), said.slice(0, 120))
said = await refused('setSubject', { id, subject: 'nobody', x: 1 })
check('so is a subject that is not there, and the answer lists who is', /No subject "nobody"/.test(said) && /s2 \(Crate, blue\)/.test(said), said.slice(0, 160))
const at3 = await act('getScene', { id, time: 3 })
const at5 = await act('getScene', { id, time: 5 })
await act('razor', { id, time: 4 })
p = await state()
const halves = p.clips.filter((c) => c.kind === 'scene').sort((x, y) => x.start - y.start)
const a3 = await act('getScene', { id: halves[0].id, time: 3 })
const a5 = await act('getScene', { id: halves[1].id, time: 5 })
check('a cut keeps the move: both halves show at each moment what the whole shot showed', halves.length === 2 && Math.abs(a3.camera.orbit - at3.camera.orbit) < 0.01 && Math.abs(a5.camera.orbit - at5.camera.orbit) < 0.01 && Math.abs(a5.camera.lens - at5.camera.lens) < 0.01 && Math.abs(a3.subjects[1].z - at3.subjects[1].z) < 0.01, `orbit ${a3.camera.orbit} / ${at3.camera.orbit}, ${a5.camera.orbit} / ${at5.camera.orbit}`)
await act('undo')
await act('trimClip', { id, edge: 'start', by: 1 })
const t5 = await act('getScene', { id, time: 5 })
check('so does a trim of its start', (await state()).clips.find((c) => c.id === id).start === 3 && Math.abs(t5.camera.orbit - at5.camera.orbit) < 0.01 && Math.abs(t5.camera.lens - at5.camera.lens) < 0.01, `orbit ${t5.camera.orbit} / ${at5.camera.orbit}`)
await act('undo')

// ---- the export shows what the preview shows, frame for frame ----
// (the shot starts at 2 s and the export at 1.5 s: a clip that only matched when it sat at the export's start would fail here)
const master = `${OUT}/shot.mov`
fs.rmSync(master, { force: true })
const t0 = Date.now()
await act('exportTo', { path: master, preset: 'Master', loudness: null, range: { start: 1.5, end: 5 } })
const took = Date.now() - t0
const frameOf = (T) => Math.round((T - 1.5) * fps)
check('before the shot starts, the export is black', close(exportPixel(master, 3, 0.5, 0.5), [0, 0, 0], 3), JSON.stringify(exportPixel(master, 3, 0.5, 0.5)))
let worst = 99
let inTime = true
const notes = []
for (const T of [2, 3.2, 4.6]) {
  const n = frameOf(T)
  const pv = await previewFile(T, `pv-${T}`)
  const same = psnr(pv, exportFile(master, n, `ex-${T}`))
  const before = n > frameOf(2) ? psnr(pv, exportFile(master, n - 1, `ex-${T}-before`)) : 0
  const after = psnr(pv, exportFile(master, n + 1, `ex-${T}-after`))
  worst = Math.min(worst, same)
  if (!(same > before + 1 && same > after + 1)) inTime = false
  notes.push(`${T}s: ${same.toFixed(1)} dB (the frame before ${before.toFixed(1)}, after ${after.toFixed(1)})`)
}
check('preview and export show the same picture at the same moment', worst > 30, notes.join('; '))
check('and it is that very frame: the one before and the one after match worse', inTime, `${Math.round(took / 100) / 10} s for ${frameOf(5)} frames`)
sc = await act('getScene', { id, time: 3.2 })
const where = spot(sc, 's2')
px = await previewPixels(3.2, [where, [0.5, 0.03]])
const ex = [exportPixel(master, frameOf(3.2), where[0], where[1]), exportPixel(master, frameOf(3.2), 0.5, 0.03)]
check('a subject\'s colour comes out of the export as it is in the preview', close(ex[0], px[0], 6) && close(ex[1], px[1], 4) && close(px[0], rgb(BLUE), 2), `preview ${JSON.stringify(px)}, export ${JSON.stringify(ex)}`)

// ---- a camera that shakes moves for the whole clip, with no keyframe anywhere ----
const hand = await act('addScene', { time: 7, duration: 2, grid: true, camera: { shake: 2, orbit: 30 }, subjects: [{ kind: 'person', color: 'green' }, { kind: 'vehicle', color: 'orange', x: 3, z: -3, turn: 40 }] })
const calm = await previewFile(7.5, 'shake-a')
const later = await previewFile(8.2, 'shake-b')
check('a hand-held camera moves though nothing is keyframed', psnr(calm, later) < 34, `${psnr(calm, later).toFixed(1)} dB between two moments`)
const handFile = `${OUT}/shake.mov`
fs.rmSync(handFile, { force: true })
await act('exportTo', { path: handFile, preset: 'Master', loudness: null, range: { start: 6.5, end: 9 } })
const hn = Math.round((7.5 - 6.5) * fps)
const hSame = psnr(calm, exportFile(handFile, hn, 'shake-ex'))
const hNext = psnr(calm, exportFile(handFile, hn + 3, 'shake-ex-later'))
check('its export wobbles the same way at the same moment', hSame > 30 && hSame > hNext + 1, `${hSame.toFixed(1)} dB (three frames later ${hNext.toFixed(1)})`)

// ---- light: the same stand-ins, lit ----
const flat = await previewFile(7.5, 'flat')
await act('setScene', { id: hand.id, shade: 1 })
const lit = await previewFile(7.5, 'lit')
sc = await act('getScene', { id: hand.id, time: 7.5 })
px = await previewPixels(7.5, [spot(sc, 's1')])
check('with light the shot is shaded, and a stand-in keeps its colour\'s hue', psnr(flat, lit) < 38 && px[0][1] > px[0][0] + 30 && px[0][1] > px[0][2] + 30, `${psnr(flat, lit).toFixed(1)} dB from flat, the green person is ${JSON.stringify(px[0])}`)
await act('setScene', { id: hand.id, shade: 0 })

// ---- a grey box: greys and light, for a model that is to take only place, size and camera from the shot ----
const isGrey = (c) => Math.abs(c[0] - c[1]) <= 6 && Math.abs(c[1] - c[2]) <= 6
const corners = [[0.5, 0.03], [0.04, 0.96], [0.96, 0.96]]
await act('setScene', { id: hand.id, grey: true })
sc = await act('getScene', { id: hand.id, time: 7.5 })
const greyShot = await previewFile(7.5, 'grey')
px = await previewPixels(7.5, [...around(spot(sc, 's1')), ...corners])
check('a grey box draws everything in greys: the stand-in, the sky and the ground', px.every(isGrey) && psnr(flat, greyShot) < 30 && sc.look.greyBox === true && /grey box/.test(sc.text), `${JSON.stringify(px[0])} ${JSON.stringify(px.slice(-3))}, ${psnr(flat, greyShot).toFixed(1)} dB from flat`)
await act('setSubject', { id: hand.id, subject: 's1', keep: true })
sc = await act('getScene', { id: hand.id, time: 7.5 })
px = await previewPixels(7.5, [...around(spot(sc, 's1')), ...corners])
check('a subject that keeps its colour is the one thing in colour, and getScene names it', px.slice(0, 9).some((c) => c[1] > c[0] + 30 && c[1] > c[2] + 30) && px.slice(-3).every(isGrey) && sc.subjects.find((x) => x.id === 's1').keepsColor === true && /In colour: .*green/.test(sc.text), `${JSON.stringify(px[0])}; ${sc.text.split('\n').pop()}`)
await act('setScene', { id: hand.id, grey: false })
await act('setSubject', { id: hand.id, subject: 's1', keep: false })
const sceneNow = (await state()).clips.find((c) => c.id === hand.id).scene
check('switched off again it is the flat shot it was, and neither setting is written down', !('grey' in sceneNow) && !sceneNow.subjects.some((x) => 'keep' in x) && psnr(flat, await previewFile(7.5, 'grey-off')) > 45, JSON.stringify(Object.keys(sceneNow)))

// ---- one undo step each, and a subject takes its keyframes with it ----
p = await state()
const count = () => state().then((q) => q.clips.find((c) => c.id === id).scene.subjects.length)
await act('addSubject', { id, kind: 'tree', x: -3 })
const more = await count()
await act('undo')
check('adding a subject is one undo step', more === 4 && (await count()) === 3)
await act('removeSubject', { id, subject: 'blue' })
keys = await act('getKeyframes', { id })
p = await state()
check('a subject that is taken out takes its keyframes with it (found by its colour)', (await count()) === 2 && !Object.keys(keys).some((k) => k.startsWith('s2.')) && !!keys['cam.orbit'], Object.keys(keys).join(', '))
await act('undo')
check('and one undo brings it back with them', (await count()) === 3 && !!(await act('getKeyframes', { id }))['s2.z'])

// ---- the Clip tab and the picture: what the commands do, by hand ----
await act('select', [id])
await act('seek', 3)
await act('clearKeyframes', { id })
await act('setCamera', { id, orbit: 20, rise: 15, dist: 10, lens: 35, pan: 0, tilt: 0, roll: 0, x: 0, y: 1, z: 0 })
await act('setSubject', { id, subject: 's2', x: 3, z: 0, turn: 0 })
// (the building stands behind most of the sky: out of the picture, so that a drag on the sky is a drag on nothing)
await act('setSubject', { id, subject: 's3', hidden: true })
await sleep(250)
const panel = await evaluate(`(() => ({ title: document.querySelector('.inspector .insp-title')?.textContent, sliders: [...document.querySelectorAll('.inspector [data-slider]')].map((x) => x.dataset.slider), subjects: [...document.querySelectorAll('.scene-subject')].map((x) => x.textContent.trim()), angles: document.querySelectorAll('.scene-angles button').length, names: [...document.querySelectorAll('.viewer-overlay .scene-name')].map((x) => x.textContent) }))()`)
check('the Clip tab shows the shot: camera sliders, angles, and who is in it', panel.title === '3D shot' && ['Orbit', 'Height', 'Distance', 'Lens', 'Pan', 'Tilt', 'Roll', 'Shake'].every((s) => panel.sliders.includes(s)) && panel.subjects.join() === 'Person 1,Crate,Building 1' && panel.angles === 7, JSON.stringify(panel))
await shotOf('scene-panel')
check('each subject\'s name is over it in the picture', panel.names.length >= 2 && panel.names.includes('Crate'), panel.names.join(', '))
const camNow = async () => (await act('getScene', { id, time: 3 })).camera
// a typed number
await evaluate(`(document.querySelector('.inspector [data-slider="Lens"] .val.can-type').click(), 1)`)
await sleep(150)
await evaluate(`(() => { const box = document.querySelector('.inspector [data-slider="Lens"] input.val-edit'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(box, '85'); box.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(80)
await evaluate(`(document.querySelector('.inspector [data-slider="Lens"] input.val-edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 1)`)
await sleep(200)
check('a number typed beside a slider sets the camera', (await camNow()).lens === 85, `lens ${(await camNow()).lens}`)
await act('undo')
check('and is one undo step', (await camNow()).lens === 35)
await evaluate(`([...document.querySelectorAll('.scene-angles button')].find((x) => x.textContent.trim() === 'Behind').click(), 1)`)
await sleep(150)
check('an angle button turns the camera', (await camNow()).orbit === 180, `orbit ${(await camNow()).orbit}`)
await act('undo')

// dragging in the picture
const ov = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, shot: document.querySelector('.viewer-overlay').dataset.shot || '' } })()`)
const at = (fx, fy) => ({ x: Math.round(ov.x + fx * ov.w), y: Math.round(ov.y + fy * ov.h) })
const drag = async (from, to, mods = []) => {
  const mid = { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) }
  const move = (q) => ({ type: 'mouseMove', x: q.x, y: q.y, button: 'left', modifiers: [...mods, 'leftButtonDown'] })
  // (the last move is sent twice: if the real mouse crosses the test window in between, the last word is still this spot)
  await input([{ type: 'mouseMove', x: from.x, y: from.y }, { type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 60 }, move(mid), { wait: 60 }, move(to), { wait: 80 }, move(to), { wait: 60 }, { type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 220 }])
}
check('the selected shot under the playhead is the one the picture works on', ov.shot === id, ov.shot)
let c0 = await camNow()
await drag(at(0.5, 0.06), at(0.3, 0.16))
let c1 = await camNow()
check('a drag on the picture takes the camera around and up', c1.orbit > c0.orbit + 10 && c1.rise > c0.rise + 3 && c1.dist === c0.dist, `orbit ${c0.orbit} -> ${c1.orbit}, height ${c0.rise} -> ${c1.rise}`)
await act('undo')
check('one undo puts it back', (await camNow()).orbit === c0.orbit && (await camNow()).rise === c0.rise)
await drag(at(0.5, 0.06), at(0.6, 0.06), ['shift'])
c1 = await camNow()
check('Shift + drag moves what the camera looks at, not where it looks from', c1.orbit === c0.orbit && c1.rise === c0.rise && Math.hypot(c1.x - c0.x, c1.z - c0.z) > 0.3, `looking at ${c1.x}, ${c1.y}, ${c1.z}`)
await act('undo')
sc = await act('getScene', { id, time: 3 })
const crate = spot(sc, 's2')
const from = at(crate[0], crate[1])
await drag(from, { x: from.x - Math.round(ov.w * 0.12), y: from.y + Math.round(ov.h * 0.1) })
let sc2 = await act('getScene', { id, time: 3 })
const picked = await evaluate(`(() => ({ on: document.querySelector('.scene-subject.on')?.textContent.trim() || '', one: document.querySelector('.scene-one')?.dataset.picked || '', sliders: [...document.querySelectorAll('.scene-one [data-slider]')].map((x) => x.dataset.slider) }))()`)
check('a drag on a subject moves it over the ground, and the camera stays', sc2.subjects[1].x < sc.subjects[1].x - 0.3 && sc2.subjects[1].z > sc.subjects[1].z + 0.3 && sc2.subjects[1].y === 0 && sc2.camera.orbit === sc.camera.orbit, `x ${sc.subjects[1].x} -> ${sc2.subjects[1].x}, z ${sc.subjects[1].z} -> ${sc2.subjects[1].z}`)
await shotOf('scene-picked')
check('it is then the one the Clip tab shows, with its own sliders', picked.on === 'Crate' && picked.one === 's2' && ['Left / right', 'Near / far', 'Turn', 'Size'].every((s) => picked.sliders.includes(s)), JSON.stringify(picked))
const dropped = await colourAt(3, spot(sc2, 's2'), BLUE)
check('and it is drawn where it was dropped', dropped.ok, JSON.stringify(dropped.got))
await act('undo')
sc2 = await act('getScene', { id, time: 3 })
check('one undo puts it back', sc2.subjects[1].x === sc.subjects[1].x && sc2.subjects[1].z === sc.subjects[1].z)
// the wheel
const mid = at(0.5, 0.5)
await evaluate(`(() => { const s = document.querySelector('.viewer-stage'); for (let i = 0; i < 3; i++) s.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: ${mid.x}, clientY: ${mid.y}, deltaY: -120 })); return 1 })()`)
await sleep(700)
c1 = await camNow()
check('the wheel over the picture brings the camera closer', c1.dist < c0.dist - 2 && c1.orbit === c0.orbit, `distance ${c0.dist} -> ${c1.dist}`)
await act('undo')
check('the whole turn of the wheel is one undo step', (await camNow()).dist === c0.dist, `distance ${(await camNow()).dist}`)
// the list and the button
await evaluate(`(() => { const s = document.querySelector('.scene-add'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'tree'); s.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
await sleep(200)
p = await state()
const tree = p.clips.find((c) => c.id === id).scene.subjects[3]
check('"Add" puts a stand-in into the shot, in a colour nothing else has', tree?.kind === 'tree' && tree.color === '#2e9e4f', JSON.stringify(tree))
await act('undo')
await act('seek', 0.5)
await evaluate(`(document.querySelector('.tl-tools .add-shot').click(), 1)`)
await sleep(250)
p = await state()
const fresh = p.clips.filter((c) => c.kind === 'scene').find((c) => c.start === 0.5)
check('the 3D shot button adds a shot at the playhead and selects it', !!fresh && fresh.duration === 5 && (await get('/state')).selection.join() === fresh.id, JSON.stringify(p.clips.filter((c) => c.kind === 'scene').map((c) => [c.start, c.duration])))
const bar = await evaluate(`(() => { const t = document.querySelector('.toolbar'), l = document.querySelector('.tl-tools'); return [t.scrollWidth, t.clientWidth, l.scrollWidth, l.clientWidth] })()`)
check('both rows of buttons still fit the window with the new one', bar[0] <= bar[1] && bar[2] <= bar[3], bar.join(' / '))
await act('undo')

// ---- an object of its own: built from parts, then one subject like any other ----
await act('select', [id])
await act('seek', 3)
await act('setCamera', { id, orbit: 0, rise: 10, dist: 12, lens: 35, pan: 0, tilt: 0, roll: 0, x: 0, y: 1, z: 0 })
const chest = await act('addSubject', {
  id,
  name: 'Chest',
  color: 'purple',
  x: -3,
  z: 1,
  parts: [
    { shape: 'box', at: [0, 0.5, 0], size: [1.6, 1, 1] },
    { shape: 'cyl', at: [0, 1, 0], size: [1.6, 1, 1], axis: 'x' },
    { shape: 'box', at: [0, 0.6, 0.52], size: [0.2, 0.3, 0.06], color: 'white' },
    { shape: 'box', at: [2.5, 1, 0], size: [3, 0.2, 1], turn: [0, 0, 30], tone: 0.7 }
  ]
})
p = await state()
const own = p.clips.find((c) => c.id === id).scene.subjects.find((x) => x.id === chest.subject)
check('an AI builds an object from parts, and it is one subject', own?.kind === 'custom' && own.parts.length === 4 && own.parts[3].turn?.[2] === 30 && own.parts[2].color === '#f2f2f2' && /object of 4 parts/.test(chest.text), `${chest.text} ${JSON.stringify(own?.parts?.[2])}`)
sc = await act('getScene', { id, time: 3 })
const mine = sc.subjects.find((x) => x.id === chest.subject)
// (the plank leans up to the right: the box around everything is wider and higher than the chest alone)
check('getScene says how big it is, the leaning plank included', mine.parts === 4 && mine.metres[0] > 4.5 && mine.metres[0] < 5.2 && mine.metres[1] > 1.6 && mine.metres[1] < 2.2 && /object of 4 parts, [\d.]+ m wide/.test(sc.text), `${JSON.stringify(mine.metres)}`)
const purple = '#8e3fc9'
const bodyAt = await colourAt(3, [mine.inPicture.left / 100 - 0.06, mine.inPicture.top / 100 + 0.02], purple)
check('it is drawn in its colour where it stands', bodyAt.ok, JSON.stringify(bodyAt.got))
const dragFrom = at(mine.inPicture.left / 100 - 0.06, mine.inPicture.top / 100 + 0.02)
await drag(dragFrom, { x: dragFrom.x + Math.round(ov.w * 0.1), y: dragFrom.y })
let after = (await act('getScene', { id, time: 3 })).subjects.find((x) => x.id === chest.subject)
check('it is picked and dragged like a ready-made one', after.x > mine.x + 0.5 && Math.abs(after.z - mine.z) < 0.6, `x ${mine.x} -> ${after.x}, z ${mine.z} -> ${after.z}`)
await act('undo')
await act('setSubject', { id, subject: 'Chest', parts: [{ shape: 'ball', at: [0, 1, 0], size: 2 }] })
after = (await act('getScene', { id, time: 3 })).subjects.find((x) => x.id === chest.subject)
const ballAt = await colourAt(3, [after.inPicture.left / 100, after.inPicture.top / 100], purple)
check('setSubject with parts rebuilds it, and the picture follows', after.parts === 1 && after.metres.join() === '2,2,2' && ballAt.ok, `${JSON.stringify(after.metres)} ${JSON.stringify(ballAt.got)}`)
await act('undo')
// ---- a camera move taken away ("Clear move"), and what Reset does to a move ----
{
  const made = await act('addScene', { time: 40, duration: 4, name: 'move' })
  await act('select', [made.id])
  await act('seek', 41)
  const greyed = await evaluate(`document.querySelector('.scene-still')?.disabled`)
  await act('setCameraPath', { id: made.id, points: [{ time: 40, orbit: 0, dist: 6 }, { time: 44, orbit: 90, dist: 12 }] })
  const before = (await act('getScene', { id: made.id, time: 41 })).camera
  const live = await evaluate(`document.querySelector('.scene-still') && !document.querySelector('.scene-still').disabled`)
  await evaluate(`(document.querySelector('.scene-still').click(), 1)`)
  let keysNow = await act('getKeyframes', { id: made.id })
  const at41 = (await act('getScene', { id: made.id, time: 41 })).camera
  const at43 = (await act('getScene', { id: made.id, time: 43 })).camera
  check('"Clear move" is greyed until the camera moves, then takes the whole move away', greyed === true && live === true && !Object.keys(keysNow).some((k) => k.startsWith('cam.')), `greyed ${greyed}, live ${live}, left: ${Object.keys(keysNow).join(' ') || 'no keyframes'}`)
  check('the camera stays as it was at the playhead, for the whole shot', Math.abs(at41.orbit - before.orbit) < 0.01 && Math.abs(at41.dist - before.dist) < 0.01 && at43.orbit === at41.orbit && before.orbit > 5, `orbit ${before.orbit.toFixed(2)} -> ${at41.orbit.toFixed(2)}, later ${at43.orbit.toFixed(2)}`)
  await act('undo')
  keysNow = await act('getKeyframes', { id: made.id })
  check('one undo brings the move back', keysNow['cam.orbit']?.length === 2 && keysNow['cam.dist']?.length === 2, Object.keys(keysNow).join(' '))
  await act('seek', 43)
  await evaluate(`(document.querySelector('.scene-reset').click(), 1)`)
  keysNow = await act('getKeyframes', { id: made.id })
  const r40 = (await act('getScene', { id: made.id, time: 40 })).camera
  check('"Reset camera" on a camera that moves takes the move away too', !Object.keys(keysNow).some((k) => k.startsWith('cam.')) && r40.orbit === 25 && r40.dist === 8, `orbit ${r40.orbit}, dist ${r40.dist}, left: ${Object.keys(keysNow).join(' ') || 'no keyframes'}`)
  const nothing = await act('setCamera', { id: made.id, still: true })
  check('with no move to take away it says so and changes nothing', nothing.stopped === 0 && /does not move/.test(nothing.text), nothing.text)
  await act('select', [made.id])
  await act('delete')
  await act('select', [id])
  await act('seek', 3)
}
// tip and lean: a lid that opens, a ball that rolls, someone ducking aside
const upright = await previewFile(3, 'tip-0')
await act('setSubject', { id, subject: 'Chest', tip: -60, lean: 20 })
after = (await act('getScene', { id, time: 3 })).subjects.find((x) => x.id === chest.subject)
const tipped = await previewFile(3, 'tip-60')
check('a subject can be tipped and leaned, and the picture shows it', after.tip === -60 && after.lean === 20 && psnr(upright, tipped) < 40, `tip ${after.tip}, lean ${after.lean}, ${psnr(upright, tipped).toFixed(1)} dB from upright`)
await act('setSubject', { id, subject: 'Chest', tip: 0, lean: 0 })
p = await state()
const flatAgain = p.clips.find((c) => c.id === id).scene.subjects.find((x) => x.id === chest.subject)
check('back at nothing, neither is written down any more', !('tip' in flatAgain) && !('lean' in flatAgain) && psnr(upright, await previewFile(3, 'tip-back')) > 45, JSON.stringify(Object.keys(flatAgain)))
await act('setSubjectPath', { id, subject: 'Chest', points: [{ time: 2, tip: 0 }, { time: 4, tip: 720 }] })
after = (await act('getScene', { id, time: 3 })).subjects.find((x) => x.id === chest.subject)
keys = await act('getKeyframes', { id })
check('rolling is keyframes on its tip, like any other move', keys[`${chest.subject}.tip`]?.length === 2 && Math.abs(after.tip - 360) < 0.01, `tip at half way ${after.tip}`)
await act('clearKeyframes', { id, prop: `${chest.subject}.tip` })
said = await refused('addSubject', { id, parts: [{ shape: 'box', size: [1, 1, 1] }, { shape: 'banana', size: [1, 1, 1] }] })
check('parts that cannot be used are refused in words', /1 of the 2 parts cannot be used/.test(said), said.slice(0, 140))
await evaluate(`(document.querySelector('.scene-subject[data-subject="${chest.subject}"]:not(.on)')?.click(), 1)`)
await sleep(200)
const ownPanel = await evaluate(`(() => ({ kinds: [...document.querySelectorAll('.scene-one select option')].map((x) => x.textContent), add: [...document.querySelectorAll('.scene-add option')].map((x) => x.textContent), says: document.querySelector('.scene-own')?.textContent || '' }))()`)
check('the Clip tab names it an object of its own, and "Add" does not offer one (there is nothing to build it with by hand)', ownPanel.kinds.some((k) => /Object of its own \(4 parts\)/.test(k)) && !ownPanel.add.includes('Object') && /4 parts/.test(ownPanel.says), JSON.stringify(ownPanel.kinds.slice(-2)))

// ---- See everything, and Reset camera ----
await act('setSubject', { id, subject: 's3', hidden: false })
await act('setCamera', { id, orbit: 40, rise: 20, dist: 3, lens: 50, pan: 12, x: 9, y: 4, z: 9 })
await evaluate(`(document.querySelector('.scene-fit').click(), 1)`)
await sleep(200)
sc = await act('getScene', { id, time: 3 })
check('"See everything" aims the camera and moves it back until all of the shot is in the picture, at the same angle and lens', sc.subjects.every((x) => x.hidden || x.inPicture) && sc.camera.orbit === 40 && sc.camera.rise === 20 && sc.camera.lens === 50 && sc.camera.pan === 0 && sc.camera.dist > 15, `distance ${sc.camera.dist}, looking at ${sc.camera.x}, ${sc.camera.y}, ${sc.camera.z}`)
const wide = await previewPixels(3, [[0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98]])
// (far away the ground goes over into the sky, so an edge may show any mix of the two: but nothing else)
const hazy = (g) => g.every((v, i) => v >= Math.min(rgb(SKY)[i], rgb(GROUND)[i]) - 3 && v <= Math.max(rgb(SKY)[i], rgb(GROUND)[i]) + 3)
check('and nothing touches the edge of the picture', wide.every(hazy), JSON.stringify(wide))
await act('undo')
check('it is one undo step', (await camNow()).dist === 3 && (await camNow()).pan === 12)
await evaluate(`(document.querySelector('.scene-reset').click(), 1)`)
await sleep(200)
c1 = await camNow()
check('"Reset camera" puts it back where a new shot has it', c1.orbit === 25 && c1.rise === 12 && c1.dist === 8 && c1.lens === 35 && c1.pan === 0 && c1.x === 0 && c1.y === 1 && c1.z === 0, JSON.stringify(c1))
await act('undo')
check('and is one undo step too', (await camNow()).dist === 3)
await act('setSubject', { id, subject: 's3', hidden: true })

// ---- going elsewhere ----
const clipFile = `${OUT}/bars.mp4`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=${fps}:d=2`, '-g', '15', '-pix_fmt', 'yuv420p', clipFile])
const brought = await act('importPaths', { paths: [clipFile] })
await act('place', { mediaId: brought[0].id, time: 20 })
const xml = await act('exportTimeline', { path: `${OUT}/cut.xml` })
check('a timeline for another editor says that 3D shots do not go along, and what to do', (xml.report?.left || xml.left || []).some((l) => /3D shots? (is|are) not in the file/.test(l) && /Export/.test(l)), JSON.stringify(xml.report?.left || xml.left))

// ---- what an AI is told, read the way a chat reads it ----
const server = spawn(process.execPath, [`${ROOT}/tools/vedit-mcp.mjs`], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, VEDIT_PORT: '3276' } })
let buf = ''
const waiting = new Map()
server.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i)
    buf = buf.slice(i + 1)
    if (line.trim()) {
      const msg = JSON.parse(line)
      waiting.get(msg.id)?.(msg)
    }
  }
})
let seq = 0
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const n = ++seq
    const timer = setTimeout(() => reject(new Error(`the AI tools did not answer "${method}"`)), 15000)
    waiting.set(n, (msg) => (clearTimeout(timer), resolve(msg)))
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n')
  })
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  check('the tools tell an AI at the start that the editor has 3D shots for previz', /3D shots/.test(init.result?.instructions || '') && /addScene/.test(init.result?.instructions || ''))
  const desc = (await rpc('tools/list', {})).result.tools.find((t) => t.name === 'run_action').description
  check('and how an object that is not in the list is built from parts', /parts\?/.test(desc) && /ANYTHING THAT IS NOT IN THE LIST OF KINDS YOU BUILD YOURSELF/.test(desc) && /A treasure chest/.test(desc) && /fit: true/.test(desc))
  check('the list of commands says how a shot is built, moved and handed on', /addScene \{/.test(desc) && /setCameraPath/.test(desc) && /setSubjectPath/.test(desc) && /ONE SHOT IS ONE CLIP/.test(desc) && /cam\.orbit/.test(desc) && /reference clip/.test(desc))
  const tl = (await rpc('tools/call', { name: 'get_timeline', arguments: {} })).result.content.map((x) => x.text || '').join('\n')
  check('the timeline an AI reads names a 3D shot and who is in it', /3D SHOT/.test(tl) && /s2 "Crate" box/.test(tl) && /getScene/.test(tl), (tl.split('\n').find((l) => /3D SHOT/.test(l)) || '').slice(0, 220))
  const made = (await rpc('tools/call', { name: 'run_action', arguments: { name: 'addScene', args: { time: 14, duration: 3, name: 'The chase', subjects: [{ kind: 'vehicle', name: 'Speeder', color: 'orange' }, { kind: 'creature', name: 'Walker', color: 'white', z: -8 }], camera: { angle: 'low', lens: 24 } } } })).result.content.map((x) => x.text || '').join('\n')
  check('an AI builds a shot in one call and is told the ids to go on with', /Speeder/.test(made) && /Walker/.test(made) && /"s1"/.test(made) && /"s2"/.test(made), made.slice(0, 260))
} finally {
  server.kill()
}

// ---- a long move at Full HD: every frame is a picture of its own, and the export still gets through ----
await act('newProject')
await act('setSettings', { width: 1920, height: 1080, fps })
const big = await act('addScene', { time: 1, duration: 8, shade: 0.6, subjects: [{ kind: 'person', color: 'red' }, { kind: 'vehicle', color: 'blue', x: 4, z: -3, turn: -30 }, { kind: 'tree', x: -5, z: -6 }, { kind: 'building', x: 8, z: -18 }] })
await act('setCameraPath', { id: big.id, points: [{ time: 1, orbit: -20, dist: 14, rise: 8 }, { time: 9, orbit: 110, dist: 6, rise: 25 }], ease: 'inout' })
await act('setSubjectPath', { id: big.id, subject: 's2', points: [{ time: 1, x: 4, z: -3 }, { time: 9, x: -3, z: 5 }] })
const bigFile = `${OUT}/long.mp4`
fs.rmSync(bigFile, { force: true })
const b0 = Date.now()
await act('exportTo', { path: bigFile, preset: 'YouTube 1080p', loudness: null, range: { start: 1, end: 9 } })
const bigTook = (Date.now() - b0) / 1000
const counted = spawnSync(FFMPEG, ['-hide_banner', '-i', bigFile, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
const frames = Number((/frame=\s*(\d+)/g.exec(counted.split(/[\r\n]+/).reverse().find((l) => /frame=/.test(l)) || '') || [])[1])
check('eight seconds at Full HD with the camera and a subject moving all the way: 240 pictures, exported', frames === 240 && bigTook < 240, `${frames} frames in ${bigTook.toFixed(1)} s`)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
