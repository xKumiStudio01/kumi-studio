// A sequence used inside another is SEE-THROUGH where it has no picture: what is under it in the
// outer sequence shows there. Preview against export, pixel by pixel: a picture with see-through
// parts inside a sequence, half-solid parts, the sequence sized, turned, faded, coloured, blurred
// and put through a LUT as a clip, blend modes and adjustment layers INSIDE it, a sequence inside a
// sequence inside a sequence. Also: a PNG with see-through parts keeps them through blur and LUTs
// in the export. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'seethrough']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/seethrough`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (name) => {
  const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
  fs.renameSync(r.path, `${SCR}/shots/${name}.png`)
  console.log('screenshot ->', `${SCR}/shots/${name}.png`)
}
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const state = async () => (await get('/state')).project

// ---------- test pictures (256 x 256) ----------
const SIZE = 256
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
const make = (file, filter) => {
  if (!fs.existsSync(file)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', filter, '-frames:v', '1', file])
  return file
}
// the background: red runs left to right, green top to bottom, blue is their average
const grad = make(`${OUT}/gradient.png`, `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`)
const white = make(`${OUT}/white.png`, `color=c=white:s=${SIZE}x${SIZE},format=rgb24`)
// the "dot": a solid square in the middle (96..159 both ways), a HALF-solid square left of it
// (32..95), and nothing anywhere else
const holes = `a='if(between(Y,96,159),if(between(X,96,159),255,if(between(X,32,95),128,0)),0)'`
const DOT = [200, 40, 160]
const dot = make(`${OUT}/dot.png`, `color=c=black@0:s=${SIZE}x${SIZE},format=rgba,geq=r=${DOT[0]}:g=${DOT[1]}:b=${DOT[2]}:${holes}`)
const whiteDot = make(`${OUT}/white-dot.png`, `color=c=black@0:s=${SIZE}x${SIZE},format=rgba,geq=r=255:g=255:b=255:${holes}`)
// the "bar": a solid band across the middle (rows 112..143, columns 32..223): over the solid
// square, over the half-solid one, and over nothing
const BAR = [60, 180, 220]
const bar = make(`${OUT}/bar.png`, `color=c=black@0:s=${SIZE}x${SIZE},format=rgba,geq=r=${BAR[0]}:g=${BAR[1]}:b=${BAR[2]}:a='if(between(Y,112,143)*between(X,32,223),255,0)'`)
const halfLut = `${dir}/Half red.cube`
fs.writeFileSync(halfLut, 'LUT_3D_SIZE 2\n0 0 0\n0.5 0 0\n0 1 0\n0.5 1 0\n0 0 1\n0.5 0 1\n0 1 1\n0.5 1 1\n')

const HALF = 128 / 255
const source = ([x, y]) => [x, y, Math.floor((x + y) / 2)]
const over = (a, top, under) => top.map((v, i) => Math.round(v * a + under[i] * (1 - a)))
// points: on the solid square, on the half-solid one, where there is nothing (all away from the bar)
const SOLID = [128, 104]
const SOFT = [64, 104]
const NONE = [[20, 20], [230, 200], [200, 104]]
// and on the bar: over the solid square, over the half-solid one, over nothing
const ON_SOLID = [128, 128]
const ON_SOFT = [64, 128]
const ON_NONE = [200, 128]

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const preview = async (pts, t = 0.5) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('.viewer.program .viewer-stage canvas'); const c = cv.getContext('2d'); return ${JSON.stringify(pts)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) })()`)
}
let exports = 0
const exported = async (pts, t = 0.5) => {
  const file = `${dir}/export-${exports++}.mov`
  const r = await act('exportTo', { path: file, preset: 'Master', loudness: null })
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', r.outputPath, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
  return pts.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
}
const worst = (got, want) => Math.max(...got.flatMap((p, i) => p.map((v, k) => Math.abs(v - want[i][k]))))
const both = async (label, pts, want, { pv = 3, ex = 7, t = 0.5 } = {}) => {
  const a = await preview(pts, t)
  const b = await exported(pts, t)
  const wa = want ? worst(a, want) : 0
  const wb = want ? worst(b, want) : worst(b, a)
  check(`${label} (preview)`, wa <= pv, want ? `off by ${wa}; ${JSON.stringify(a)}` : JSON.stringify(a))
  check(`${label} (export)`, wb <= ex, `off by ${wb}${want ? '' : ' from the preview'}; ${JSON.stringify(b)}`)
  return { a, b }
}
const put = async (file, track, from = 0, to = 2) => {
  let p = await state()
  let m = p.media.find((x) => x.path.replace(/\\/g, '/') === file)
  if (!m) {
    await act('importPaths', { paths: [file] })
    p = await state()
    m = p.media.find((x) => x.path.replace(/\\/g, '/') === file)
  }
  const r = await act('insertFromSource', { mediaId: m.id, in: 0, out: to - from, at: from, mode: 'overwrite', video: track, audio: null })
  return r.ids[0]
}
const drop = async (id) => {
  await act('select', [id])
  await act('delete')
}
const tracks = async (n) => {
  while ((await state()).tracks.filter((t) => t.kind === 'video').length < n) await act('addTrack', { kind: 'video' })
}
// A project with a see-through sequence "Badge" (the dot, and whatever `inside` adds) used on V2
// of "Main", over a background on V1. Returns the id of the clip that is the sequence.
const build = async (background = grad, inside = async () => {}) => {
  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  await act('renameSequence', { name: 'Badge' })
  await tracks(3)
  const inner = await put(dot, 'V1')
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  await inside(inner)
  await act('newSequence', { name: 'Main' })
  await tracks(3)
  await put(background, 'V1')
  const r = await act('nestSequence', { sequence: 'Badge', time: 0, track: 'V2' })
  const p = await state()
  return p.clips.find((c) => r.ids.includes(c.id) && c.trackId === 'V2').id
}

// ================= the basics =================
let nest = await build()
let p = await state()
check('(the sequence came in as a clip on V2, over the background on V1)', p.clips.some((c) => c.id === nest && c.trackId === 'V2') && p.clips.some((c) => c.trackId === 'V1'))
let want = [DOT, over(HALF, DOT, source(SOFT)), ...NONE.map(source)]
let pts = [SOLID, SOFT, ...NONE]
await both('where the sequence has no picture the background shows; its solid part covers it; its half-solid part half covers it', pts, want)
await act('seek', 0.5)
await sleep(300)
await shot('seethrough')

// opened by itself, the sequence is still shown and exported on black
await act('openSequence', { name: 'Badge' })
await both('opened by itself, the same sequence is on black (nothing else has changed)', pts, [DOT, over(HALF, DOT, [0, 0, 0]), ...NONE.map(() => [0, 0, 0])])
await act('openSequence', { name: 'Main' })

// ---- as a clip: opacity, fades ----
await act('setTransform', { ids: [nest], opacity: 0.5 })
await both('at 50% opacity the solid part half covers the background, the rest still shows it', pts, [over(0.5, DOT, source(SOLID)), over(HALF * 0.5, DOT, source(SOFT)), ...NONE.map(source)])
await act('setTransform', { ids: [nest], opacity: 1 })

// ---- as a clip: colour, a LUT, sharpen and blur. They change the picture, never the see-through parts ----
await act('setClipColor', { ids: [nest], color: { exposure: -1 } })
const dark = DOT.map((v) => Math.round(v / 2))
await both('darker (exposure -1): the solid and half-solid parts are darker, the background is untouched', pts, [dark, over(HALF, dark, source(SOFT)), ...NONE.map(source)])
await act('setClipColor', { ids: [nest], color: null })
await act('addLut', { path: halfLut })
await act('setLut', { ids: [nest], lut: 'Half red' })
const lutted = [Math.round(DOT[0] / 2), DOT[1], DOT[2]]
await both('a LUT on it: its colours change, the background still shows around it', pts, [lutted, over(HALF, lutted, source(SOFT)), ...NONE.map(source)])
await act('setLut', { ids: [nest], lut: null })
await act('setEffects', { ids: [nest], sharpen: 1 })
await both('sharpened: flat colour stays as it is, and so do the see-through parts', pts, want)
await act('setEffects', { ids: [nest], reset: true })
await act('setEffects', { ids: [nest], blur: 2 })
// (the square is 64 wide and the blur about 5: its middle is still solid, far away nothing has arrived)
let r = await both('blurred: the middle of the square is still solid, far from it the background is untouched', [[128, 128], NONE[0], NONE[1]], [DOT, source(NONE[0]), source(NONE[1])], { pv: 4, ex: 8 })
// across the blurred edge of the solid square (it ends at column 160): solid, then less and less
const ACROSS = [150, 156, 160, 164, 170, 180].map((x) => [x, 128])
let a = await preview(ACROSS)
let b = await exported(ACROSS)
const fades = (row) => row.every((q, i) => i === 0 || q[1] >= row[i - 1][1] - 2) && row[0][1] < 70 && row[row.length - 1][1] > 110
check('its edge is soft now: from the square to the background in steps (preview and export)', fades(a) && fades(b), `green across the edge, preview ${a.map((q) => q[1]).join(' ')}; export ${b.map((q) => q[1]).join(' ')}`)
check('and the export follows the preview across that edge', worst(b, a) <= 12, `off by ${worst(b, a)}`)
await act('setEffects', { ids: [nest], reset: true })

// ---- as a clip: sized and moved, on WHITE. A white square on white must stay white: no dark line along its edges ----
nest = await build(white, async (inner) => {
  await drop(inner)
  await put(whiteDot, 'V1')
})
const ROW = Array.from({ length: 80 }, (_, i) => [88 + i, 128])
const COL = Array.from({ length: 80 }, (_, i) => [128, 88 + i])
const least = (rows) => Math.min(...rows.flat())
await act('setTransform', { ids: [nest], scale: 0.5 })
a = await preview([...ROW, ...COL])
b = await exported([...ROW, ...COL])
check('made half the size: a white square on white stays white, with no dark line along its edges (preview)', least(a) >= 250, `darkest ${least(a)}`)
check('and in the export', least(b) >= 245, `darkest ${least(b)}`)
await act('setTransform', { ids: [nest], scale: 0.73, x: 0.42, y: 0.57 })
a = await preview([...ROW, ...COL])
b = await exported([...ROW, ...COL])
check('at an odd size and place too (preview)', least(a) >= 250, `darkest ${least(a)}`)
check('and in the export', least(b) >= 245, `darkest ${least(b)}`)
await act('setTransform', { ids: [nest], reset: true })
await act('setTransform', { ids: [nest], rotation: 20 })
a = await preview([...ROW, ...COL])
b = await exported([...ROW, ...COL])
check('turned 20 degrees: still white (preview)', least(a) >= 250, `darkest ${least(a)}`)
check('and in the export', least(b) >= 245, `darkest ${least(b)}`)
await act('setTransform', { ids: [nest], rotation: 0, flipH: true, scale: 0.8 })
a = await preview([...ROW, ...COL])
b = await exported([...ROW, ...COL])
check('mirrored and smaller: still white (preview)', least(a) >= 250, `darkest ${least(a)}`)
check('and in the export', least(b) >= 245, `darkest ${least(b)}`)
await act('setTransform', { ids: [nest], reset: true })
// growing over time (keyframes on its size) and moving: looked at part of the way
await act('setKeyframe', { ids: [nest], prop: 'scale', time: 0, value: 0.4 })
await act('setKeyframe', { ids: [nest], prop: 'scale', time: 1.5, value: 1.1 })
await act('setKeyframe', { ids: [nest], prop: 'x', time: 0, value: 0.44 })
await act('setKeyframe', { ids: [nest], prop: 'x', time: 1.5, value: 0.55 })
for (const t of [0.4, 0.9]) {
  a = await preview([...ROW, ...COL], t)
  b = await exported([...ROW, ...COL], t)
  check(`growing and moving over time, at ${t} s: still white (preview)`, least(a) >= 250, `darkest ${least(a)}`)
  check('and in the export', least(b) >= 245, `darkest ${least(b)}`)
}
// the same on the gradient: the square is where the preview has it, at the size the preview has it
await act('openSequence', { name: 'Badge' })
await act('select', [(await state()).clips.find((c) => c.trackId === 'V1').id])
await act('delete')
await put(dot, 'V1')
await act('openSequence', { name: 'Main' })
await act('select', [(await state()).clips.find((c) => c.trackId === 'V1').id])
await act('delete')
await put(grad, 'V1')
const GRID = []
for (let y = 40; y <= 216; y += 22) for (let x = 40; x <= 216; x += 22) GRID.push([x, y])
a = await preview(GRID, 0.9)
b = await exported(GRID, 0.9)
// (points right on an edge of the square can fall on either side of it: all but a few must agree closely)
const apart = b.map((q, i) => Math.max(...q.map((v, k) => Math.abs(v - a[i][k]))))
check('growing and moving over a picture: the export has it where and as the preview has it', apart.filter((d) => d > 8).length <= 4 && a.some((q) => worst([q], [DOT]) <= 3), `${apart.filter((d) => d > 8).length} of ${GRID.length} points differ by more than 8; worst ${Math.max(...apart)}`)

// ================= inside the sequence: blend modes =================
// The bar lies over the solid square, the half-solid one and nothing. A blend mode only has
// something to mix with where there is a picture under the clip; where there is none, the clip
// shows as it is (the rule the browser follows, and After Effects with a composition inside another).
const mul = (x, y) => x.map((v, i) => Math.round((v * y[i]) / 255))
const BPTS = [ON_SOLID, ON_SOFT, ON_NONE, SOLID, ...NONE.slice(0, 2)]
let barId = ''
nest = await build(grad, async () => {
  barId = await put(bar, 'V2')
  await act('setBlend', { ids: [barId], mode: 'multiply' })
})
const mixed = mul(DOT, BAR)
await both('Multiply inside: mixed with the square under it, itself where nothing is under it, half and half over the half-solid part', BPTS, [mixed, over(HALF, mixed, BAR), BAR, DOT, source(NONE[0]), source(NONE[1])])
for (const mode of ['screen', 'overlay', 'softlight', 'difference']) {
  await act('openSequence', { name: 'Badge' })
  await act('setBlend', { ids: [barId], mode })
  await act('openSequence', { name: 'Main' })
  const got = await both(`${mode} inside: the export follows the preview`, BPTS, null)
  check(`${mode}: where nothing is under the bar it shows as it is, and around it the background`, worst([got.a[2], got.a[4], got.a[5]], [BAR, source(NONE[0]), source(NONE[1])]) <= 3, JSON.stringify(got.a[2]))
}
await act('openSequence', { name: 'Badge' })
await act('setBlend', { ids: [barId], mode: 'add' })
await act('openSequence', { name: 'Main' })
const lit = (x, y, k = 1) => x.map((v, i) => Math.min(255, Math.round(v + y[i] * k)))
await both('Add inside: light is added where something is under it (half of it over the half-solid part), itself elsewhere', BPTS, [lit(BAR, DOT), lit(BAR, DOT, HALF), BAR, DOT, source(NONE[0]), source(NONE[1])])
// a half-solid Add clip: its light is halved; over nothing it is half see-through
await act('openSequence', { name: 'Badge' })
await act('setTransform', { ids: [barId], opacity: 0.5 })
await act('openSequence', { name: 'Main' })
await both('Add at 50% inside: half its light on the square, and half see-through over nothing', [ON_SOLID, ON_NONE, SOLID, NONE[0]], [lit(DOT, BAR, 0.5), over(0.5, BAR, source(ON_NONE)), DOT, source(NONE[0])])

// ================= inside the sequence: an adjustment layer =================
nest = await build(grad, async () => {
  await act('addAdjustment', { time: 0, duration: 2, track: 'V3', color: { exposure: -1 } })
})
r = await both('an adjustment layer inside changes the picture of the sequence and leaves its see-through parts see-through', [SOLID, ...NONE], [dark, ...NONE.map(source)])
r = await both('over the half-solid part, the export follows the preview', [SOFT], null, { ex: 8 })
nest = await build(grad, async () => {
  await act('addAdjustment', { time: 0, duration: 2, track: 'V3', look: 'Black & white', blur: 1 })
})
r = await both('an adjustment layer with a look and a blur inside: far from the picture the background is untouched', [NONE[0], NONE[1]], [source(NONE[0]), source(NONE[1])], { pv: 3, ex: 7 })
r = await both('and on the square, the export follows the preview', [[128, 128], [120, 110]], null, { ex: 8 })
check('(the look took the colour out of the square)', Math.max(...r.a[0]) - Math.min(...r.a[0]) <= 3, JSON.stringify(r.a[0]))

// ================= inside the sequence: a transition, a title =================
nest = await build(grad, async (inner) => {
  await drop(inner)
  await put(dot, 'V1', 0, 1)
  const second = await put(bar, 'V1', 1, 2)
  await act('setTransition', { ids: [second], kind: 'push', dir: 'left', duration: 0.6 })
  await act('addText', { text: 'SEE', time: 0, duration: 2, track: 'V2', style: { color: '#ffffff', size: 14, y: 0.85 } })
})
// half way through the push: both pictures are part of the way, and around them the background shows
r = await both('a push between two pictures inside it, half way: the export follows the preview', [[128, 128], [40, 128], [220, 128], [128, 104], [20, 20], [230, 60]], null, { ex: 10, t: 1 })
check('and where neither picture is, the background shows', worst([r.a[4], r.a[5]], [source([20, 20]), source([230, 60])]) <= 3, JSON.stringify([r.a[4], r.a[5]]))
// the title: white letters low in the picture, the background between and around them
const strip = async (rowsOf) => {
  const line = Array.from({ length: 200 }, (_, i) => [28 + i, 0])
  const out = []
  for (const y of [208, 214, 218, 222, 226]) out.push(...(await rowsOf(line.map(([x]) => [x, y]))))
  return out
}
const pa = await strip((q) => preview(q, 0.5))
const pb = await strip((q) => exported(q, 0.5))
const whiteIn = (rows) => rows.filter((q) => Math.min(...q) > 215).length
check('a title inside it: its letters are in the picture, in the preview and the export', whiteIn(pa) > 40 && whiteIn(pb) > 40 && Math.abs(whiteIn(pa) - whiteIn(pb)) < whiteIn(pa) * 0.35, `white points in the strip: preview ${whiteIn(pa)}, export ${whiteIn(pb)}`)
const plain = (rows) => rows.filter((q, i) => Math.abs(q[0] - (28 + (i % 200))) <= 6).length
check('and between the letters the background shows', plain(pa) > 300 && plain(pb) > 300, `points of plain background: preview ${plain(pa)}, export ${plain(pb)}`)

// ================= three deep =================
nest = await build()
await act('newSequence', { name: 'Middle' })
await tracks(3)
r = await act('nestSequence', { sequence: 'Badge', time: 0, track: 'V1' })
const midClip = (await state()).clips.find((c) => r.ids.includes(c.id) && c.trackId === 'V1').id
await act('setTransform', { ids: [midClip], x: 0.5 + 40 / SIZE }) // 40 to the right
await act('openSequence', { name: 'Main' })
await drop(nest)
r = await act('nestSequence', { sequence: 'Middle', time: 0, track: 'V2' })
await both('a see-through sequence inside a see-through sequence inside this one (moved 40 to the right)', [[168, 104], [104, 104], [20, 20], [230, 200], [80, 104]], [DOT, over(HALF, DOT, source([104, 104])), source([20, 20]), source([230, 200]), over(HALF, DOT, source([80, 104]))])

// ================= a PNG with see-through parts, straight on the timeline =================
await act('newProject')
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await tracks(2)
await put(grad, 'V1')
const png = await put(dot, 'V2')
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await both('(a PNG with see-through parts over a background, as before)', pts, want)
await act('setLut', { ids: [png], lut: 'Half red' })
await both('a LUT on such a PNG keeps its see-through parts in the export too', pts, [lutted, over(HALF, lutted, source(SOFT)), ...NONE.map(source)])
await act('setLut', { ids: [png], lut: null })
await act('setEffects', { ids: [png], sharpen: 1 })
await both('and so does sharpen', pts, want)
await act('setEffects', { ids: [png], reset: true })
await act('setEffects', { ids: [png], blur: 2 })
await both('and blur: far from the picture the background is untouched, the middle of the square still solid', [[128, 128], NONE[0], NONE[1]], [DOT, source(NONE[0]), source(NONE[1])], { pv: 4, ex: 8 })
a = await preview(ACROSS)
b = await exported(ACROSS)
check('with a soft edge that the export follows', fades(a) && fades(b) && worst(b, a) <= 12, `green across the edge, preview ${a.map((q) => q[1]).join(' ')}; export ${b.map((q) => q[1]).join(' ')}`)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
