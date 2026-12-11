// Shape clips: ready-made shapes, gradients, keyframes on them, the controls, preview vs export.
// Runs against the TEST copy (port 3276), which must already be running.
import { FFMPEG } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/shapes`
fs.rmSync(OUT, { recursive: true, force: true })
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
const psnrOf = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const frameAt = async (T, file) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return f
}
const clipOf = async (id) => (await get('/state')).project.clips.find((c) => c.id === id)

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('setLinkedSelection', true)
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
const presets = await act('listShapePresets')
check('the ready-made shapes are listed', presets.length === 10, presets.map((p) => p.name).join(', '))

// a mid-gray card under everything, so dark and light shapes both show
const SLOT = 3
const bg = await act('addShape', { style: { type: 'rect', w: 1, h: 1, fill: '#5a6a7a', name: 'Card' }, time: 0, duration: presets.length * SLOT, track: 'V1' })
const ids = {}
for (let i = 0; i < presets.length; i++) ids[presets[i].name] = await act('addShape', { preset: presets[i].name, time: i * SLOT, duration: 2.6 })
let s = await get('/state')
const made = presets.map((p) => s.project.clips.find((c) => c.id === ids[p.name]))
check('every one makes a shape clip above the card', made.every((c) => c?.kind === 'shape' && c.trackId !== 'V1'), made.map((c) => c?.trackId).join(' '))
const circle = made[1].shape
check('a circle is round whatever the frame\'s shape', Math.abs(circle.w * 1080 - circle.h * 1920) < 1, `${Math.round(circle.w * 1080)} x ${Math.round(circle.h * 1920)} px`)
const bar = made[4]
check('the lower-third bar comes with its wipe as ordinary keyframes', bar.keys?.w?.length === 2 && bar.keys.w[0].v === 0 && bar.shape.anchor === 'left' && bar.fadeOut === 0.3)

// ---- contact sheets ----
const moments = [0.1, 0.25, 0.6, 2]
for (let i = 0; i < presets.length; i++) {
  const files = []
  for (const m of moments) {
    const file = `${OUT}/p${i}-${m}.jpg`
    await frameAt(i * SLOT + m, file)
    files.push(file)
  }
  const args = ['-y', '-v', 'error']
  for (const f of files) args.push('-i', f)
  args.push('-filter_complex', `${files.map((_, k) => `[${k}:v]scale=162:288,pad=166:292:2:2:color=0x222222[t${k}]`).join(';')};${files.map((_, k) => `[t${k}]`).join('')}hstack=inputs=${files.length}`, `${OUT}/sheet-${String(i).padStart(2, '0')}.png`)
  execFileSync(FFMPEG, args)
}
const rows = presets.map((_, i) => `${OUT}/sheet-${String(i).padStart(2, '0')}.png`)
const half = Math.ceil(rows.length / 2)
const stack = (list, out) => execFileSync(FFMPEG, ['-y', '-v', 'error', ...list.flatMap((f) => ['-i', f]), '-filter_complex', `vstack=inputs=${list.length}`, out])
stack(rows.slice(0, half), `${OUT}/left.png`)
stack(rows.slice(half), `${OUT}/right.png`)
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', `${OUT}/left.png`, '-i', `${OUT}/right.png`, '-filter_complex', 'hstack', `${OUT}/sheets.png`])
console.log('contact sheet ->', `${OUT}/sheets.png`, `(rows: ${presets.map((p) => p.name).join(', ')}; columns: ${moments.join('s, ')}s)`)

// ---- every shape: the export matches the preview, mid-move and settled ----
const fps = 30
for (let i = 0; i < presets.length; i++) {
  const start = i * SLOT
  const mp4 = `${OUT}/exp-${i}.mp4`
  await act('exportTo', { path: mp4, range: { start, end: start + 2.5 } })
  let worst = 99
  for (const local of [0.2, 2.0]) {
    const pv = `${OUT}/pv-${i}-${local}.jpg`
    const f = await frameAt(start + local, pv)
    const ex = `${OUT}/ex-${i}-${local}.png`
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round((f.time - start) * fps)})',scale=${f.width}:${f.height}`, '-frames:v', '1', ex])
    worst = Math.min(worst, psnrOf(pv, ex))
  }
  check(`${presets[i].name}: the export matches the preview`, worst > 32, `${worst.toFixed(1)} dB`)
}

// ---- changing a shape ----
const rid = ids['Rectangle']
await act('setShape', { ids: [rid], gradient: 'linear', fill: '#ff0000', fill2: '#0000ff', angle: 0, radius: 0.5, strokeWidth: 0.6, stroke: '#ffffff' })
let c = await clipOf(rid)
check('setShape changes the color, gradient, corners and outline', c.shape.gradient === 'linear' && c.shape.fill2 === '#0000ff' && c.shape.radius === 0.5 && c.shape.strokeWidth === 0.6)
const gradFrame = `${OUT}/grad.jpg`
await frameAt(1, gradFrame)
const px = (file, x, y) => {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `crop=4:4:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
  return [...r.stdout.subarray(0, 3)]
}
const gf = await get('/state')
const wpx = 360 // the 640-high preview picture is 360 wide
const left = px(gradFrame, Math.round(wpx * 0.3), 320)
const right = px(gradFrame, Math.round(wpx * 0.7), 320)
check('a left-to-right gradient is red on the left and blue on the right', left[0] > left[2] + 40 && right[2] > right[0] + 40, `left ${left.join(',')}  right ${right.join(',')}`)
await act('animate', { ids: [rid], prop: 'rotation', from: 0, to: 90, start: 0, end: 2, ease: 'inout' })
await act('animate', { ids: [rid], prop: 'h', from: 0.05, to: 0.3, start: 0, end: 2 })
c = await clipOf(rid)
check('shapes take rotation and height keyframes', c.keys?.rotation?.length === 2 && c.keys?.h?.length === 2)
const mp4r = `${OUT}/rot.mp4`
await act('exportTo', { path: mp4r, range: { start: 0, end: 2.5 } })
const fr = await frameAt(1, `${OUT}/rot-pv.jpg`)
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4r, '-vf', `select='eq(n,${Math.round(fr.time * fps)})',scale=${fr.width}:${fr.height}`, '-frames:v', '1', `${OUT}/rot-ex.png`])
check('a turning, growing gradient box: the export matches the preview', psnrOf(`${OUT}/rot-pv.jpg`, `${OUT}/rot-ex.png`) > 32, `${psnrOf(`${OUT}/rot-pv.jpg`, `${OUT}/rot-ex.png`).toFixed(1)} dB`)
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', `${OUT}/rot-pv.jpg`, '-i', `${OUT}/rot-ex.png`, '-filter_complex', 'hstack', `${OUT}/rot-compare.png`])
let msg = ''
const tid = await act('addText', { text: 'HELLO', time: 31, duration: 2 })
try { await act('animate', { ids: [tid], prop: 'w', from: 0, to: 1 }) } catch (e) { msg = String(e.message) }
check('stretching something that is not a shape gives a clear message', /Only shapes can animate "w"/.test(msg), msg.slice(0, 90))
msg = ''
try { await act('addShape', { preset: 'Hexagon' }) } catch (e) { msg = String(e.message) }
check('an unknown shape gives a clear message', /No shape called "Hexagon"/.test(msg) && /Lower-third bar/.test(msg), msg.slice(0, 80))

// ---- cuts: a plain shape across a cut stays one clip ----
s = await get('/state')
await act('cutTime', { start: 17.7, end: 18.2 }) // between two of the small shapes: only the card runs through here
s = await get('/state')
const cards = s.project.clips.filter((x) => x.kind === 'shape' && x.shape.name === 'Card')
check('a plain shape across a cut stays one clip, just shorter', cards.length === 1 && Math.abs(cards[0].duration - (presets.length * SLOT - 0.5)) < 0.04, `${cards.length} card clip, ${cards[0]?.duration.toFixed(2)}s`)
await act('undo')

// ---- the controls ----
await evaluate(`(document.querySelector('.menu') || [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.startsWith('Shape')).click(), 1)`)
await sleep(200)
const menu = await evaluate(`[...document.querySelectorAll('.menu button')].map((b) => b.textContent)`)
// ten shapes, and the adjustment layer at the end of the same menu
check('the Shape button lists the shapes', menu.length === 11 && menu.some((t) => t.startsWith('Lower-third bar')) && menu[10] === 'Adjustment layer', menu.join(' | '))
await act('seek', 33)
await evaluate(`(document.querySelector('.menu') || [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.startsWith('Shape')).click(), 1)`)
await sleep(150)
const count0 = (await get('/state')).project.clips.length
await evaluate(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent.startsWith('Circle')).click()`)
await sleep(300)
s = await get('/state')
const added = s.project.clips.find((x) => s.selection.includes(x.id))
check('choosing one adds it at the playhead and selects it', s.project.clips.length === count0 + 1 && added?.kind === 'shape' && added.shape.type === 'ellipse' && Math.abs(added.start - 33) < 0.02)
await act('pause')
await sleep(200)
const rowsShown = await evaluate(`[...document.querySelectorAll('.inspector .slider span:first-child')].map((e) => e.textContent)`)
check('the Clip tab shows the shape\'s controls', ['Width', 'Height', 'Left / right', 'Up / down', 'Turn', 'Opacity'].every((r) => rowsShown.includes(r)), rowsShown.join(', '))
await shot('shapes-cliptab')
const label = await evaluate(`[...document.querySelectorAll('.clip.k-shape .clip-name')].map((e) => e.textContent.trim()).slice(-1)[0]`)
check('the timeline names the shape', /Circle/.test(label), label)
// drag it in the picture
await act('seek', 33.5)
await sleep(200)
const ov = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
const sx = Math.round(ov.x + ov.w * added.shape.x), sy = Math.round(ov.y + ov.h * added.shape.y)
await input([{ type: 'mouseMove', x: sx, y: sy }, { type: 'mouseDown', x: sx, y: sy, button: 'left', clickCount: 1 }, { type: 'mouseMove', x: sx + 15, y: sy + 20 }, { wait: 50 }, { type: 'mouseMove', x: sx + 30, y: sy + 40 }, { wait: 50 }, { type: 'mouseUp', x: sx + 30, y: sy + 40, button: 'left', clickCount: 1 }])
await sleep(250)
c = await clipOf(added.id)
check('dragging a shape in the picture moves it', Math.abs(c.shape.x - (added.shape.x + 30 / ov.w)) < 0.02 && Math.abs(c.shape.y - (added.shape.y + 40 / ov.h)) < 0.02, `x ${added.shape.x.toFixed(2)} -> ${c.shape.x.toFixed(2)}, y ${added.shape.y.toFixed(2)} -> ${c.shape.y.toFixed(2)}`)
// the big card is not picked up by a click in the picture
await act('select', [])
await act('seek', 20)
await sleep(200)
const mx = Math.round(ov.x + ov.w * 0.5), my = Math.round(ov.y + ov.h * 0.9)
await input([{ type: 'mouseMove', x: mx, y: my }, { type: 'mouseDown', x: mx, y: my, button: 'left', clickCount: 1 }, { type: 'mouseMove', x: mx + 20, y: my - 20 }, { wait: 50 }, { type: 'mouseUp', x: mx + 20, y: my - 20, button: 'left', clickCount: 1 }])
await sleep(200)
c = await clipOf(bg)
check('a full-frame shape is not dragged by a stray click in the picture', c.shape.x === 0.5 && c.shape.y === 0.5 && !(await get('/state')).selection.includes(bg))
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
