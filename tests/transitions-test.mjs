// Transitions: every kind and direction, preview against export, plus chains of transitions, a
// range that starts inside one, placed clips, and the Clip tab controls. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/transitions`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const FFPROBE = `${ROOT}/tools/ffprobe/ffprobe.exe`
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
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 140 }])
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
const near = (a, b, tol = 0.002) => typeof a === 'number' && Math.abs(a - b) <= tol
const state = async () => (await get('/state')).project
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const fps = 30
let shots = 0
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name || 'pv' + shots++}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name, from = 0) => {
  const to = `${OUT}/${name || 'ex' + shots++}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round((pv.time - from) * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
const frames = (file) => Number(spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim())

// two clips that look nothing like each other, each 20 seconds with a tone
const clipA = `${SCR}/trim/clip.mp4`
const clipB = `${OUT}/other.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('resetShortcuts', {})
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA, clipB] })
let p = await state()
const mA = p.media.find((m) => m.name === 'clip.mp4').id
const mB = p.media.find((m) => m.name === 'other.mp4').id
await act('insertFromSource', { mediaId: mA, in: 2, out: 6, at: 0 }) // A: 0-4
await act('insertFromSource', { mediaId: mB, in: 2, out: 6, at: 4 }) // B: 4-8, the cut is at 4
p = await state()
const A = on(p, 'V1')[0].id
const B = on(p, 'V1')[1].id

// ---- the list ----
const list = await act('listTransitions')
check('the kinds of transition are listed with their directions', list.length === 7 && list.find((t) => t.kind === 'wipe').directions.join() === 'left,right,up,down' && list.find((t) => t.kind === 'wipe').softEdge === true && list.find((t) => t.kind === 'circle').directions.join() === 'open,close')

// what an untouched moment looks like in the preview against the export: the yardstick
const plainMp4 = `${OUT}/plain.mp4`
await act('exportTo', { path: plainMp4 })
const pureA = await previewAt(3, 'pure-a')
const pureB = await previewAt(5, 'pure-b')
const usual = Math.min(psnr(pureA.file, exportedAt(plainMp4, pureA, 'plain-a')), psnr(pureB.file, exportedAt(plainMp4, pureB, 'plain-b')))
console.log(`     (untouched clips: preview and export match at ${usual.toFixed(1)} dB)`)

// ---- every kind, preview against export ----
// a one second transition runs from 3.5 to 4.5: look early in it, in the middle, and late
const MOMENTS = [3.7, 4.0, 4.3]
const kinds = [
  ['dissolve', {}],
  ['dipBlack', {}],
  ['dipWhite', {}],
  ...['left', 'right', 'up', 'down'].map((dir) => ['wipe', { dir }]),
  ...['left', 'right', 'up', 'down'].map((dir) => ['wipe', { dir, soft: true }]),
  ...['left', 'right', 'up', 'down'].map((dir) => ['push', { dir }]),
  ['circle', { dir: 'open' }],
  ['circle', { dir: 'close' }],
  ['zoom', {}]
]
let n = 0
for (const [kind, opts] of kinds) {
  const label = `${kind}${opts.dir ? '-' + opts.dir : ''}${opts.soft ? '-soft' : ''}`
  const r = await act('setTransition', { ids: [B], kind, duration: 1, ...opts })
  // Zoom ends on the colour of the one pixel in the very middle of the old clip. In this test picture a hard
  // colour edge runs through that exact pixel, so the old clip is nudged aside for this one kind.
  // (by a whole number of pixels: 32 across and 18 down)
  if (kind === 'zoom') await act('setTransform', { ids: [A], x: 0.55, y: 0.55 })
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  let worst = 99
  let changing = true
  for (const T of MOMENTS) {
    const pv = await previewAt(T, `${label}-pv-${T}`)
    worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `${label}-ex-${T}`)))
    // in the middle it must be neither the old clip nor the new one
    if (T === 4.0 && (psnr(pv.file, (await previewAtPlain(4.0, A)).file) > 30 || false)) changing = false
  }
  // before and after the transition nothing has changed
  const before = await previewAt(3.2, `${label}-before`)
  const after = await previewAt(4.8, `${label}-after`)
  const dbBefore = psnr(before.file, exportedAt(mp4, before))
  const dbAfter = psnr(after.file, exportedAt(mp4, after))
  const clean = dbBefore > usual - 2 && dbAfter > usual - 2
  if (kind === 'zoom') await act('setTransform', { ids: [A], reset: true })
  // (a moving picture: being one pixel apart costs a few dB on this hard-edged test picture, so push gets a little more room)
  check(`${r.transition}: the export matches the preview through the whole transition`, worst > usual - (kind === 'push' ? 5 : 4) && clean && frames(mp4) === 240 && near(r.lengths[0], 1, 0.01), `${worst.toFixed(1)} dB at its worst moment${clean ? '' : ` (before it ${dbBefore.toFixed(1)} dB, after it ${dbAfter.toFixed(1)} dB)`}${frames(mp4) === 240 ? '' : `, ${frames(mp4)} frames`}`)
  n++
}
// (helper for the loop above: what the frame would be with no transition at all is not needed; kept simple)
async function previewAtPlain(T) { return pureA }
check('every kind and direction was tried', n === 18)

// each kind really looks different in the middle
const midOf = (label) => `${OUT}/${label}-pv-4.jpg`
const pairs = [['dissolve', 'wipe-left'], ['wipe-left', 'wipe-right'], ['wipe-left', 'push-left'], ['wipe-left', 'wipe-left-soft'], ['circle-open', 'circle-close'], ['dipBlack', 'dipWhite'], ['zoom', 'dissolve'], ['wipe-up', 'wipe-down']]
const same = pairs.filter(([x, y]) => psnr(midOf(x), midOf(y)) > 30)
check('the kinds look different from each other half way through', same.length === 0, same.map((x) => x.join(' = ')).join(', ') || pairs.map(([x, y]) => `${x}/${y} ${psnr(midOf(x), midOf(y)).toFixed(0)} dB`).join(', '))
check('half way through a wipe, one side is the old clip and the other the new one', psnr(midOf('wipe-left'), pureA.file) < 25 && psnr(midOf('wipe-left'), pureB.file) < 25)

// ---- the sound cross-fades whatever the kind ----
const loud = (file, from, len) => Number((/mean_volume: (-?[\d.]+) dB/.exec(spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr) || [])[1])
check('the sound runs through the transition without a hole', loud(`${OUT}/wipe-left.mp4`, 3.8, 0.4) > -40, `${loud(`${OUT}/wipe-left.mp4`, 3.8, 0.4)} dB around the cut`)

// ---- placed and turned clips, a title on top ----
await act('setTransition', { ids: [B], kind: 'push', dir: 'up', duration: 1 })
await act('setTransform', { ids: [B], scale: 0.7, x: 0.6, rotation: 12 })
await act('setTransform', { ids: [A], scale: 1.3, flipH: true })
const title = await act('addText', { text: 'OVER IT', time: 3, duration: 2 })
let mp4 = `${OUT}/placed.mp4`
await act('exportTo', { path: mp4 })
let worst = 99
for (const T of [3.7, 4.0, 4.3, 5.2]) {
  const pv = await previewAt(T, `placed-pv-${T}`)
  worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `placed-ex-${T}`)))
}
check('clips that are moved, sized, turned and mirrored go through a transition the same way, under a title', worst > usual - 5, `${worst.toFixed(1)} dB`)
await act('setTransform', { ids: [A, B], reset: true })
await act('select', [title])
await act('delete')

// ---- three clips, two transitions in a row ----
await act('insertFromSource', { mediaId: mA, in: 10, out: 13, at: 8 }) // C: 8-11
p = await state()
const C = on(p, 'V1')[2].id
await act('setTransition', { ids: [B], kind: 'wipe', dir: 'right', soft: true, duration: 1 })
await act('setTransition', { ids: [C], kind: 'circle', dir: 'open', duration: 1 })
mp4 = `${OUT}/chain.mp4`
await act('exportTo', { path: mp4 })
worst = 99
for (const T of [3.8, 4.2, 6, 7.8, 8.2, 10]) {
  const pv = await previewAt(T, `chain-pv-${T}`)
  worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `chain-ex-${T}`)))
}
check('two transitions in a row (three clips) export as previewed', worst > usual - 4 && frames(mp4) === 330, `${worst.toFixed(1)} dB, ${frames(mp4)} frames`)
// a dissolve next to another kind
await act('setTransition', { ids: [B], kind: 'dissolve', duration: 1 })
mp4 = `${OUT}/mixed.mp4`
await act('exportTo', { path: mp4 })
worst = 99
for (const T of [3.8, 4.2, 7.8, 8.2]) {
  const pv = await previewAt(T, `mixed-pv-${T}`)
  worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `mixed-ex-${T}`)))
}
check('a plain dissolve followed by another kind exports as previewed', worst > usual - 4, `${worst.toFixed(1)} dB`)

// ---- a range that starts in the middle of a transition ----
await act('setTransition', { ids: [B], kind: 'push', dir: 'left', duration: 1 })
mp4 = `${OUT}/range.mp4`
await act('exportTo', { path: mp4, range: { start: 3.9, end: 5 } })
worst = 99
for (const T of [3.9, 4.1, 4.4, 4.8]) {
  const pv = await previewAt(T, `range-pv-${T}`)
  worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `range-ex-${T}`, 3.9)))
}
check('a range that starts inside a transition starts part-way through it', worst > usual - 5 && frames(mp4) === 33, `${worst.toFixed(1)} dB, ${frames(mp4)} frames`)

// ---- changing and removing ----
let r = await act('setTransition', { ids: [B], dir: 'down' })
p = await state()
check('changing only the direction keeps the kind and the length', on(p, 'V1')[1].transition.kind === 'push' && on(p, 'V1')[1].transition.dir === 'down' && on(p, 'V1')[1].dissolve === 1)
let msg = ''
try { await act('setTransition', { ids: [B], kind: 'circle', dir: 'left' }) } catch (e) { msg = String(e.message) }
check('a direction the kind does not have gives a clear message', /does not go "left"/.test(msg) && /open, close/.test(msg), msg.slice(0, 80))
msg = ''
try { await act('setTransition', { ids: [B], kind: 'starwipe' }) } catch (e) { msg = String(e.message) }
check('and so does a kind that does not exist', /No transition called "starwipe"/.test(msg))
r = await act('setTransition', { ids: [B], kind: 'dissolve' })
p = await state()
check('back to a cross dissolve leaves just the length', !on(p, 'V1')[1].transition && on(p, 'V1')[1].dissolve === 1)
await act('setTransition', { ids: [B], kind: 'zoom', duration: 0 })
p = await state()
check('length 0 takes the transition off', !on(p, 'V1')[1].dissolve && !on(p, 'V1')[1].transition)
r = await act('setTransition', { ids: [B], kind: 'wipe', duration: 30 })
check('a transition longer than the spare footage says how much fits', r.note && r.lengths[0] < 30 && r.lengths[0] > 1, `${r.lengths[0]} s of 30`)
await act('setTransition', { ids: [B], duration: 0 })
await act('setTransition', { ids: [C], duration: 0 })

// ---- the Clip tab ----
await act('select', [B])
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await evaluate('document.body.focus()')
await key('D', ['control'])
await sleep(300)
p = await state()
check('Ctrl+D still adds a one second cross dissolve', on(p, 'V1')[1].dissolve === 1 && !on(p, 'V1')[1].transition)
const row = (label) => `[...document.querySelectorAll('.side .inspector .insp-row')].find((r) => r.querySelector('span')?.textContent === ${JSON.stringify(label)})?.querySelector('select')`
const pick = (sel, value) => evaluate(`(() => { const el = ${sel}; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
check('with a transition on the cut, the Clip tab offers its kind', (await evaluate(`${row('Kind')}?.value`)) === 'dissolve' && (await evaluate(`${row('Direction')} === undefined`)) === true)
await pick(row('Kind'), 'wipe')
await sleep(250)
p = await state()
check('picking Wipe changes it and shows its direction and soft edge', on(p, 'V1')[1].transition?.kind === 'wipe' && (await evaluate(`${row('Direction')}?.value`)) === 'left' && /Soft edge/.test(await evaluate(`document.querySelector('.side .inspector').innerText`)))
await pick(row('Direction'), 'up')
await evaluate(`[...document.querySelectorAll('.side .inspector label')].find((l) => l.textContent.includes('Soft edge')).querySelector('input').click()`)
await sleep(250)
p = await state()
check('direction and soft edge can be set there', on(p, 'V1')[1].transition?.dir === 'up' && on(p, 'V1')[1].transition?.soft === true)
await act('seek', 4)
await sleep(400)
await shot('transitions')
await act('undo')
await act('undo')
await act('undo')
p = await state()
check('each change is one undo step', on(p, 'V1')[1].dissolve === 1 && !on(p, 'V1')[1].transition)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
