// A mask that limits a clip's EFFECTS instead of cutting it: the whole clip shows, and its blur,
// color and LUTs apply only inside the shape (or outside it, inverted). Blur the edges, darken
// them, hide one spot, with one clip. Preview against export, pixel by pixel. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'area']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/area`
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
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}

// ---------- test pictures ----------
const SIZE = 256
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
// red runs left to right, green top to bottom, blue is their average
const grad = `${OUT}/gradient.png`
if (!fs.existsSync(grad)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`, '-frames:v', '1', grad])
// black and white stripes 8 pixels wide: sharp, so a blur shows as grey
const stripes = `${OUT}/stripes.png`
if (!fs.existsSync(stripes)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='255*mod(floor(X/8),2)':g='255*mod(floor(X/8),2)':b='255*mod(floor(X/8),2)'`, '-frames:v', '1', stripes])
const halfLut = `${dir}/Half red.cube`
fs.writeFileSync(halfLut, 'LUT_3D_SIZE 2\n0 0 0\n0.5 0 0\n0 1 0\n0.5 1 0\n0 0 1\n0.5 0 1\n0 1 1\n0.5 1 1\n')

// the mask used most here: a rectangle over the middle half of the picture (64..192 both ways)
const INSIDE = [[100, 100], [128, 128], [160, 150], [80, 170]]
const OUTSIDE = [[20, 20], [230, 128], [128, 230], [40, 215]]
const POINTS = [...INSIDE, ...OUTSIDE]
const source = ([x, y]) => [x, y, Math.floor((x + y) / 2)]
const dark = (c) => c.map((v) => Math.round(v * 0.5)) // exposure -1: half the light

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// the picture in the program monitor at these points
const preview = async (pts = POINTS, t = 0.5) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('.viewer.program .viewer-stage canvas'); const c = cv.getContext('2d'); return ${JSON.stringify(pts)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) })()`)
}
// the same points of an exported file (a ProRes master)
let exports = 0
const exported = async (pts = POINTS, t = 0.5) => {
  const file = `${dir}/export-${exports++}.mov`
  const r = await act('exportTo', { path: file, preset: 'Master', loudness: null })
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', r.outputPath, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
  return pts.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
}
const worst = (got, want) => Math.max(...got.flatMap((p, i) => p.map((v, k) => Math.abs(v - want[i][k]))))
const fresh = async (file) => {
  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  await act('importPaths', { paths: [file] })
  const p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0 })
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  return (await state()).clips.find((c) => c.trackId === 'V1').id
}
const want = (inside, outside) => [...INSIDE.map(inside), ...OUTSIDE.map(outside)]
const plainAt = (p) => source(p)

// ================= the mask limits a color change =================
let clip = await fresh(grad)
let px = await preview()
check('(the test picture shows as it was made)', worst(px, POINTS.map(source)) <= 1, `off by ${worst(px, POINTS.map(source))}`)
let ex = await exported()
const usual = worst(ex, POINTS.map(source))
check('(and exports that way, to a few steps)', usual <= 5, `off by ${usual}`)

let r = await act('setMask', { ids: [clip], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5, scope: 'effects' })
let p = await state()
check('setMask scope "effects": the mask is on the clip as one that limits its effects', r.mask.scope === 'effects' && p.clips[0].mask.scope === 'effects', JSON.stringify(r.mask))
px = await preview()
check('with no effect on the clip yet, nothing changes: the whole clip shows', worst(px, POINTS.map(source)) <= 1, `off by ${worst(px, POINTS.map(source))}`)
ex = await exported()
check('nor in the export', worst(ex, POINTS.map(source)) <= usual + 1, `off by ${worst(ex, POINTS.map(source))}`)

await act('setClipColor', { ids: [clip], color: { exposure: -1 } })
let expect = want((q) => dark(source(q)), plainAt)
px = await preview()
check('darker (exposure -1) only INSIDE the shape; the rest of the clip is untouched (preview)', worst(px, expect) <= 2, `off by ${worst(px, expect)}; inside ${INSIDE[1]}: ${px[1]}, outside ${OUTSIDE[1]}: ${px[5]}`)
ex = await exported()
check('and in the export', worst(ex, expect) <= usual + 3, `off by ${worst(ex, expect)}; inside: ${ex[1]}, outside: ${ex[5]}`)

await act('setMask', { ids: [clip], invert: true })
expect = want(plainAt, (q) => dark(source(q)))
px = await preview()
check('Invert: darker only OUTSIDE the shape, which is how the edges are darkened (preview)', worst(px, expect) <= 2, `off by ${worst(px, expect)}`)
ex = await exported()
check('and in the export', worst(ex, expect) <= usual + 3, `off by ${worst(ex, expect)}`)
await act('setMask', { ids: [clip], invert: false })

// the other thing a mask can do, as before: cut the clip to the shape
await act('setMask', { ids: [clip], scope: 'cut' })
p = await state()
expect = want((q) => dark(source(q)), () => [0, 0, 0])
px = await preview()
check('scope "cut" is the mask as it always was: only the shape shows (darkened), nothing around it', p.clips[0].mask.scope === undefined && worst(px, expect) <= 2, `off by ${worst(px, expect)}`)
ex = await exported()
check('in the export too', worst(ex, expect) <= usual + 3, `off by ${worst(ex, expect)}`)
await act('setMask', { ids: [clip], scope: 'effects' })
check('an unknown scope says what the two are', /scope is "cut".*or "effects"/.test(await failsWith('setMask', { ids: [clip], scope: 'sideways' })))

// ---- with the clip half see-through: the two parts are put together first, then faded as one ----
await act('setTransform', { ids: [clip], opacity: 0.5 })
expect = want((q) => dark(source(q)).map((v) => Math.round(v / 2)), (q) => source(q).map((v) => Math.round(v / 2)))
px = await preview()
check('at 50% opacity both parts are half as bright, with no seam (preview)', worst(px, expect) <= 2, `off by ${worst(px, expect)}`)
ex = await exported()
check('and in the export', worst(ex, expect) <= usual + 3, `off by ${worst(ex, expect)}`)
await act('setTransform', { ids: [clip], opacity: 1 })

// ---- a soft edge blends from the changed part to the untouched part ----
await act('setMask', { ids: [clip], feather: 8 })
const ACROSS = [20, 36, 48, 56, 64, 72, 84, 100, 128].map((x) => [x, 128])
px = await preview(ACROSS)
ex = await exported(ACROSS)
const share = (got) => got.map((c, i) => c[1] / source(ACROSS[i])[1]) // green is 128 along this line: 1 = untouched, 0.5 = fully darkened
const s1 = share(px)
check('a soft edge: untouched far outside, fully darkened well inside, and in between on the way (preview)', s1[0] > 0.97 && s1[s1.length - 1] < 0.53 && s1.every((v, i) => i === 0 || v <= s1[i - 1] + 0.02) && s1[4] > 0.6 && s1[4] < 0.9, s1.map((v) => v.toFixed(2)).join(' '))
check('the export blends the same way', worst(ex, px) <= usual + 4, `off by ${worst(ex, px)}: ${share(ex).map((v) => v.toFixed(2)).join(' ')}`)
await act('setMask', { ids: [clip], feather: 0 })

// ---- a LUT, inside the shape only ----
for (const l of (await act('listLuts')).luts.filter((x) => /editor/.test(x.where))) await act('removeLut', { name: l.name })
await act('addLut', { path: halfLut })
await act('setClipColor', { ids: [clip], color: null })
await act('setMask', { ids: [clip], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5, scope: 'effects' })
await act('setLut', { ids: [clip], lut: 'Half red' })
expect = want((q) => [Math.floor(source(q)[0] / 2), source(q)[1], source(q)[2]], plainAt)
for (let i = 0; i < 20 && worst(await preview(), expect) > 1; i++) await sleep(150)
px = await preview()
check('a LUT on the clip also stays inside the shape (preview)', worst(px, expect) <= 1, `off by ${worst(px, expect)}`)
ex = await exported()
check('and in the export', worst(ex, expect) <= usual + 2, `off by ${worst(ex, expect)}`)
await act('setLut', { ids: [clip], lut: null })

// ---- the mask moves over time: the changed part moves with it ----
await act('setClipColor', { ids: [clip], color: { exposure: -1 } })
await act('setMask', { ids: [clip], shape: 'rect', x: 0.3, y: 0.5, w: 0.4, h: 0.6, scope: 'effects' })
await act('setMaskOverTime', { id: clip, poses: [{ time: 0, x: 0.3 }, { time: 1.9, x: 0.7 }] })
const LEFT = [50, 128]
const RIGHT = [205, 128]
for (const [t, where] of [[0.1, 'left'], [1.8, 'right']]) {
  px = await preview([LEFT, RIGHT], t)
  ex = await exported([LEFT, RIGHT], t)
  const expectNow = where === 'left' ? [dark(source(LEFT)), source(RIGHT)] : [source(LEFT), dark(source(RIGHT))]
  check(`a mask that moves over time: at ${t}s the darker part is on the ${where}, in the preview and in the export`, worst(px, expectNow) <= 2 && worst(ex, expectNow) <= usual + 3, `preview off by ${worst(px, expectNow)}, export by ${worst(ex, expectNow)}`)
}
for (const prop of ['maskX', 'maskY', 'maskW', 'maskH']) await act('clearKeyframes', { ids: [clip], prop }).catch(() => {})

// ---- a clip that is mirrored: the mask is part of the clip, so it is mirrored with it ----
await act('setMask', { ids: [clip], shape: 'rect', x: 0.25, y: 0.5, w: 0.3, h: 0.6, scope: 'effects' })
await act('setTransform', { ids: [clip], flipH: true })
px = await preview([LEFT, RIGHT])
ex = await exported([LEFT, RIGHT])
// (mirrored: the picture's left is on the right, and so is the mask; red now runs right to left)
const mirrored = ([x, y]) => source([SIZE - 1 - x, y])
check('mirrored clip: the darker part is on the right now, and preview and export agree', worst(px, [mirrored(LEFT), dark(mirrored(RIGHT))]) <= 3 && worst(ex, px) <= usual + 4, `preview ${JSON.stringify(px)}, export off by ${worst(ex, px)}`)
await act('setTransform', { ids: [clip], flipH: false })

// ================= the mask limits a blur =================
clip = await fresh(stripes)
// how strong the stripes still are at a height: black and white = 255, blurred to grey = near 0
const CONTRAST = (y) => [[100, y], [108, y], [116, y], [124, y]]
const contrast = (got) => (Math.abs(got[0][0] - got[1][0]) + Math.abs(got[2][0] - got[3][0])) / 2
await act('setMask', { ids: [clip], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5, scope: 'effects' })
await act('setEffects', { ids: [clip], blur: 3 })
let inP = contrast(await preview(CONTRAST(128)))
let outP = contrast(await preview(CONTRAST(20)))
check('blur only INSIDE the shape: the stripes there go grey, the stripes around stay sharp (preview)', inP < 40 && outP > 230, `stripes inside ${inP.toFixed(0)} of 255, outside ${outP.toFixed(0)}`)
let inE = contrast(await exported(CONTRAST(128)))
let outE = contrast(await exported(CONTRAST(20)))
check('and in the export', inE < 45 && outE > 215, `inside ${inE.toFixed(0)}, outside ${outE.toFixed(0)}`)
await act('setMask', { ids: [clip], invert: true })
inP = contrast(await preview(CONTRAST(128)))
outP = contrast(await preview(CONTRAST(20)))
check('Invert: the middle stays sharp and everything around it is blurred (preview)', inP > 230 && outP < 40, `inside ${inP.toFixed(0)}, outside ${outP.toFixed(0)}`)
inE = contrast(await exported(CONTRAST(128)))
outE = contrast(await exported(CONTRAST(20)))
check('and in the export', inE > 215 && outE < 45, `inside ${inE.toFixed(0)}, outside ${outE.toFixed(0)}`)

// ================= one click =================
clip = await fresh(stripes)
r = await act('areaEffect', { ids: [clip], kind: 'blurEdges' })
p = await state()
check('"Blur the edges": an oval mask that limits the effects, inverted and soft, plus a blur', r.clips === 1 && p.clips[0].mask.shape === 'ellipse' && p.clips[0].mask.scope === 'effects' && p.clips[0].mask.invert === true && p.clips[0].mask.feather > 0 && p.clips[0].fx.blur >= 1.2, JSON.stringify({ mask: p.clips[0].mask, fx: p.clips[0].fx }))
inP = contrast(await preview(CONTRAST(128)))
const cornerP = contrast(await preview([[4, 6], [12, 6], [20, 6], [28, 6]]))
check('the middle of the picture stays sharp and the corners are blurred', inP > 230 && cornerP < 190, `middle ${inP.toFixed(0)}, corner ${cornerP.toFixed(0)}`)
check('the shape can be dragged in the picture straight away, and the status line says how', (await evaluate(`!!document.querySelector('.viewer.program .mask-line.editing')`)) && /Drag the dashed oval/.test(await evaluate(`document.querySelector('.statusbar span').textContent`)))
await shot('area-edges')
await act('undo')
p = await state()
check('it is one undo step', !p.clips[0].mask && !p.clips[0].fx)
await act('redo')
const shapeBefore = JSON.stringify((await state()).clips[0].mask)
await act('setMask', { ids: [clip], w: 0.6 })
r = await act('areaEffect', { ids: [clip], kind: 'Darken the edges' })
p = await state()
check('"Darken the edges" on the same clip keeps the shape as you left it and adds the darkening', p.clips[0].mask.w === 0.6 && p.clips[0].color.exposure === -0.8 && p.clips[0].fx.blur >= 1.2 && shapeBefore !== JSON.stringify(p.clips[0].mask))
clip = await fresh(stripes)
r = await act('areaEffect', { ids: [clip], kind: 'blurSpot' })
p = await state()
check('"Blur one spot": a small oval, not inverted, with a strong blur inside', p.clips[0].mask.scope === 'effects' && !p.clips[0].mask.invert && p.clips[0].mask.w <= 0.35 && p.clips[0].fx.blur >= 4, JSON.stringify(p.clips[0].mask))
inP = contrast(await preview(CONTRAST(128)))
outP = contrast(await preview(CONTRAST(20)))
check('the spot is blurred and the rest is sharp', inP < 40 && outP > 230, `spot ${inP.toFixed(0)}, elsewhere ${outP.toFixed(0)}`)
// a clip whose mask cuts it keeps that mask
await act('setMask', { ids: [clip], scope: 'cut' })
check('a clip whose mask cuts it to a shape is not changed behind your back: it says what to do', /already has a mask that cuts it/.test(await failsWith('areaEffect', { ids: [clip], kind: 'blurEdges' })) && (await state()).clips[0].mask.scope === undefined)
const title = await act('addText', { text: 'Title', time: 0, duration: 1 })
check('a title has no footage to blur', /Select a video clip or a picture/.test(await failsWith('areaEffect', { ids: [title], kind: 'blurEdges' })))
check('an unknown kind lists the three', /"blurEdges", "darkenEdges", "blurSpot"/.test(await failsWith('areaEffect', { ids: [clip], kind: 'sparkle' })))

// ================= in the window =================
clip = await fresh(grad)
await act('select', [clip])
await act('seek', 0.5)
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Clip').click(), 1)`)
await sleep(300)
const buttons = await evaluate(`[...document.querySelectorAll('.area-effects button')].map((b) => b.textContent.trim())`)
check('the Clip tab has "Only part of the picture" with the three buttons', buttons.join(' | ') === 'Blur the edges | Darken the edges | Blur one spot' && (await evaluate(`[...document.querySelectorAll('.insp-section')].some((e) => e.textContent === 'Only part of the picture')`)), buttons.join(' | '))
await evaluate(`([...document.querySelectorAll('.area-effects button')].find((b) => b.textContent.trim() === 'Darken the edges').click(), 1)`)
await sleep(300)
p = await state()
check('clicking one sets it up on the selected clip', p.clips[0].mask?.scope === 'effects' && p.clips[0].color?.exposure === -0.8)
await evaluate(`(document.querySelector('.mask-scope')?.scrollIntoView({ block: 'center' }), 1)`)
await sleep(200)
let scope = await evaluate(`[...document.querySelectorAll('.mask-scope button')].map((b) => ({ name: b.textContent.trim(), on: b.classList.contains('on') }))`)
check('the Mask section shows what the mask does, with "Change only this part" lit', scope.map((b) => b.name).join(' | ') === 'Show only this part | Change only this part' && scope[1].on && !scope[0].on, JSON.stringify(scope))
check('and says in words where the effects apply', /apply only OUTSIDE the shape/.test(await evaluate(`document.querySelector('.mask-scope-note')?.textContent || ''`)))
await shot('area-mask')
await evaluate(`([...document.querySelectorAll('.mask-scope button')].find((b) => b.textContent.trim() === 'Show only this part').click(), 1)`)
await sleep(250)
check('"Show only this part" makes it a mask that cuts the clip', (await state()).clips[0].mask.scope === undefined)
await evaluate(`([...document.querySelectorAll('.mask-scope button')].find((b) => b.textContent.trim() === 'Change only this part').click(), 1)`)
await sleep(250)
check('and "Change only this part" puts it back', (await state()).clips[0].mask.scope === 'effects')
await act('setClipColor', { ids: [clip], color: null })
await sleep(250)
check('with nothing to limit, it says what to add', /Nothing to limit yet/.test(await evaluate(`document.querySelector('.mask-scope-note')?.textContent || ''`)))
// a title's mask has no such choice (a title has no effects of its own)
const t2 = await act('addText', { text: 'Title', time: 0, duration: 1 })
await act('setMask', { ids: [t2], shape: 'rect' })
await act('select', [t2])
await sleep(300)
check('a title\'s mask only cuts: the choice is not offered there', !(await evaluate(`!!document.querySelector('.mask-scope')`)) && (await evaluate(`[...document.querySelectorAll('.insp-section')].some((e) => e.textContent === 'Mask')`)))
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)

for (const l of (await act('listLuts')).luts.filter((x) => /editor/.test(x.where))) await act('removeLut', { name: l.name })
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
