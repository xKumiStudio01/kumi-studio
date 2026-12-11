// Masks that move over time: the preview against the export, frame for frame. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'maskmove']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/maskmove`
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
const psnr = (a, b, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]${vf},format=rgb24[x];[1:v]${vf},format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const sharpness = (file, vf = 'null') => Number((/YAVG=([\d.]+)/.exec(spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},format=gray,edgedetect=low=0.05:high=0.1,signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr) || [])[1])
const fps = 30
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
// frame number `n` of an exported file, at the size of a preview picture
const exportedFrame = (mp4, n, pv, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${n})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
// the preview against an export at several moments: the worst match. from: where the export begins.
const match = async (label, times, range) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', range ? { path: mp4, range } : { path: mp4 })
  let worst = 99
  const frames = []
  for (const T of times) {
    const pv = await previewAt(T, `${label}-pv-${T}`)
    frames.push(pv.file)
    worst = Math.min(worst, psnr(pv.file, exportedFrame(mp4, Math.round((pv.time - (range ? range.start : 0)) * fps), pv, `${label}-ex-${T}`)))
  }
  return { worst, frames, mp4 }
}
const region = (x, y, w, h) => `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)

const clipA = `${SCR}/trim/clip.mp4`
const clipB = `${SCR}/transitions/other.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA, clipB] })
let p = await state()
await act('insertFromSource', { mediaId: p.media.find((x) => x.name === 'other.mp4').id, in: 2, out: 6, at: 0 }) // under: 0-4
await act('insertFromSource', { mediaId: p.media.find((x) => x.name === 'clip.mp4').id, in: 2, out: 6, at: 0, video: 'V2', audio: null, mode: 'overwrite' }) // on top: 0-4
p = await state()
const top = on(p, 'V2')[0].id
const underOnly = await (async () => { await act('setClipsEnabled', { ids: [top], on: false }); const f = await previewAt(1, 'under'); await act('setClipsEnabled', { ids: [top], on: true }); return f.file })()
const topOnly = (await previewAt(1, 'top')).file
// what each layer looks like alone at the two moments the checks below look at (the test card changes over time)
const alone = {}
for (const T of [0.6, 3.4]) {
  await act('setClipsEnabled', { ids: [top], on: false })
  const under = (await previewAt(T, `under-${T}`)).file
  await act('setClipsEnabled', { ids: [top], on: true })
  alone[T] = { under, top: (await previewAt(T, `top-${T}`)).file }
}
void topOnly

// the yardstick: a mask that stands still
await act('setMask', { ids: [top], shape: 'rect', x: 0.25, y: 0.5, w: 0.3, h: 0.5 })
const still = await match('still', [1, 3])
const usual = still.worst
console.log(`     (a mask that stands still: preview and export match at ${usual.toFixed(1)} dB)`)

// ---- it moves ----
let r = await act('animate', { ids: [top], prop: 'maskX', from: 0.25, to: 0.75, start: 0.5, end: 3.5 })
p = await state()
check('a mask can be given keyframes like anything else', p.clips.find((c) => c.id === top).keys.maskX.length === 2, JSON.stringify(p.clips.find((c) => c.id === top).keys))
let m = await match('slide', [0.6, 2, 3.4])
// early on the clip shows on the left and not on the right; late it is the other way round
const side = (file, left, T) => psnr(file, alone[T].top, region(left ? 0.17 : 0.67, 0.35, 0.16, 0.3))
const bare = (file, left, T) => psnr(file, alone[T].under, region(left ? 0.17 : 0.67, 0.35, 0.16, 0.3))
check('the mask is where its keyframes put it: left at the start, right at the end', side(m.frames[0], true, 0.6) > 30 && bare(m.frames[0], false, 0.6) > 30 && side(m.frames[2], false, 3.4) > 30 && bare(m.frames[2], true, 3.4) > 30, `the clip shows on the left at the start (${side(m.frames[0], true, 0.6).toFixed(0)} dB) and on the right at the end (${side(m.frames[2], false, 3.4).toFixed(0)} dB)`)
check('the export matches the preview while it moves', m.worst > usual - 2.5, `${m.worst.toFixed(1)} dB`)
// a fast move: one frame out of step would show as a strip along the mask's edge
await act('clearKeyframes', { ids: [top], prop: 'maskX' })
await act('animate', { ids: [top], prop: 'maskX', from: 0.2, to: 0.8, start: 1, end: 1.5 })
m = await match('dash', [1.1, 1.2, 1.3, 1.4])
check('a fast move stays in step with the export, frame for frame', m.worst > usual - 2.5, `${m.worst.toFixed(1)} dB over four frames of a half-second dash`)
// the same when the export starts later (In to Out), and when the clip is faster
m = await match('dash-range', [1.1, 1.3, 1.4], { start: 0.9, end: 3 })
check('also when only a part of the timeline is exported', m.worst > usual - 2.5, `${m.worst.toFixed(1)} dB`)
await act('setSpeed', { ids: [top], speed: 2 })
p = await state()
const sped = p.clips.find((c) => c.id === top)
m = await match('dash-fast', [0.55, 0.65, 0.7])
check('and when the clip plays at double speed (the move is twice as fast too)', Math.abs(sped.keys.maskX[0].t - 0.5) < 0.01 && Math.abs(sped.keys.maskX[1].t - 0.75) < 0.01 && m.worst > usual - 3, `keyframes at ${sped.keys.maskX.map((k) => k.t).join(' and ')} s; ${m.worst.toFixed(1)} dB`)
await act('setSpeed', { ids: [top], speed: 1 })
await act('clearKeyframes', { ids: [top] })

// ---- several things at once, set in one go ----
r = await act('setMaskOverTime', { ids: [top], poses: [{ time: 0.5, x: 0.25, y: 0.3, w: 0.2, h: 0.3 }, { time: 2, x: 0.5, y: 0.6, w: 0.4, h: 0.5, feather: 4 }, { time: 3.5, x: 0.75, y: 0.4, w: 0.25, h: 0.6, rotation: 40 }] })
p = await state()
let k = p.clips.find((c) => c.id === top).keys
check('setMaskOverTime sets where the mask is at several moments', r.poses === 3 && k.maskX.length === 3 && k.maskY.length === 3 && k.maskW.length === 3 && k.maskSoft.length === 1 && k.maskTurn.length === 1, Object.entries(k).map(([q, v]) => `${q}:${v.length}`).join(' '))
m = await match('poses', [0.5, 1.25, 2, 2.75, 3.5])
check('place, size, turn and soft edge all changing: the export matches', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
// every frame of a stretch, one after the other: none may be a frame out of step
await act('setMaskOverTime', { ids: [top], replace: true, poses: [{ time: 0.5, x: 0.25, y: 0.3, w: 0.2, h: 0.3 }, { time: 2, x: 0.5, y: 0.6, w: 0.4, h: 0.5 }, { time: 3.5, x: 0.75, y: 0.4, w: 0.25, h: 0.6 }] })
const run = Array.from({ length: 14 }, (_, i) => (30 + i) / fps)
m = await match('every-frame', run)
check('fourteen frames in a row, hard-edged and moving: every one matches', m.worst > usual - 2.5, `the worst of them ${m.worst.toFixed(1)} dB`)
await act('setMaskOverTime', { ids: [top], poses: [{ time: 2, feather: 4 }, { time: 3.5, rotation: 40 }] })
// on a clip that is itself sized, turned and animated
await act('setTransform', { ids: [top], scale: 0.8, rotation: 15 })
await act('animate', { ids: [top], prop: 'x', from: 0.4, to: 0.6, start: 0.5, end: 3.5 })
m = await match('poses-placed', [1.25, 2.75])
check('on a clip that is sized, turned and moving itself', m.worst > usual - 5, `${m.worst.toFixed(1)} dB`)
await act('clearKeyframes', { ids: [top], prop: 'x' })
await act('setTransform', { ids: [top], reset: true })
// a split keeps the move going across the cut
const beforeCut = await previewAt(2.5, 'before-cut')
await act('select', [top])
await act('seek', 2)
await act('split')
p = await state()
const afterCut = await previewAt(2.5, 'after-cut')
check('a split leaves the move as it was on both halves', on(p, 'V2').length === 2 && psnr(beforeCut.file, afterCut.file) > 40, `${psnr(beforeCut.file, afterCut.file).toFixed(1)} dB at a frame after the cut`)
m = await match('poses-split', [1.25, 2.75])
check('and both halves export as they look', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('undo')
r = await act('setMaskOverTime', { ids: [top], replace: true, poses: [{ time: 1, x: 0.3 }, { time: 3, x: 0.7 }] })
p = await state()
k = p.clips.find((c) => c.id === top).keys
check('replace: true starts over', Object.keys(k).join() === 'maskX' && k.maskX.length === 2)
let msg = ''
try { await act('setKeyframe', { ids: [on(p, 'V1')[0].id], prop: 'maskX', value: 0.5 }) } catch (e) { msg = String(e.message) }
check('a clip without a mask cannot have mask keyframes, and says why', /give the clip a mask first/.test(msg), msg)
await act('clearKeyframes', { ids: [top] })

// ---- a drawn shape moves as a whole ----
await act('setMask', { ids: [top], points: [[0.15, 0.3], [0.35, 0.3], [0.25, 0.7]], smooth: false })
await act('setMaskOverTime', { ids: [top], poses: [{ time: 0.5, x: 0.25, y: 0.5 }, { time: 3.5, x: 0.75, y: 0.5, w: 0.4, h: 0.6 }] })
m = await match('drawn-moves', [0.6, 2, 3.4])
check('a drawn shape moves and grows as a whole', bare(m.frames[0], false, 0.6) > 30 && bare(m.frames[2], true, 3.4) > 30 && m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('clearKeyframes', { ids: [top] })
await act('setMask', { ids: [top], off: true })

// ---- the use it is for: a blur that follows something ----
await act('setClipsEnabled', { ids: [top], on: false })
const adj = await act('addAdjustment', { time: 0, duration: 4, blur: 3 })
await act('setMask', { ids: [adj], shape: 'ellipse', x: 0.25, y: 0.5, w: 0.3, h: 0.5, feather: 2 })
await act('setMaskOverTime', { ids: [adj], poses: [{ time: 0.5, x: 0.25, y: 0.5 }, { time: 3.5, x: 0.75, y: 0.5 }] })
m = await match('follow-blur', [0.6, 2, 3.4])
const sharpLeft = sharpness(underOnly, region(0.17, 0.35, 0.16, 0.3))
check('a blur on an adjustment layer follows its mask across the picture', sharpness(m.frames[0], region(0.17, 0.35, 0.16, 0.3)) < sharpLeft * 0.5 && psnr(m.frames[0], (await (async () => { await act('setClipsEnabled', { ids: [adj], on: false }); const f = await previewAt(0.6, 'bare-0.6'); await act('setClipsEnabled', { ids: [adj], on: true }); return f.file })()), region(0.6, 0, 0.4, 1)) > 36 && m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
m = await match('follow-blur-range', [2, 3], { start: 1.5, end: 3.5 })
check('also when only a part of the timeline is exported', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('select', [adj])
await act('delete')
await act('setClipsEnabled', { ids: [top], on: true })

// ---- by hand, in the window ----
await act('setMask', { ids: [top], shape: 'rect', x: 0.3, y: 0.5, w: 0.3, h: 0.4 })
await act('select', [top])
await act('seek', 1)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const press = (text) => evaluate(`(() => { let el = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Mask'); const found = []; for (el = el.nextElementSibling; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) found.push(...(el.tagName === 'BUTTON' ? [el] : el.querySelectorAll('button'))); const b = found.find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return 0; b.click(); return 1 })()`)
check('the Mask section has "Make it move over time"', !!(await press('Make it move over time')))
await sleep(250)
p = await state()
k = p.clips.find((c) => c.id === top).keys || {}
check('it remembers where the mask is now (place and size), at the playhead', ['maskX', 'maskY', 'maskW', 'maskH'].every((q) => k[q]?.length === 1 && Math.abs(k[q][0].t - 1) < 0.01) && k.maskX[0].v === 0.3, JSON.stringify(k))
const box = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
const at = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy]
const drag = ([x0, y0], [x1, y1]) => evaluate(`(() => { const o = document.querySelector('.viewer-overlay'); const ev = (type, x, y, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })); ev('mousedown', ${x0}, ${y0}, o); ev('mousemove', ${(x0 + x1) / 2}, ${(y0 + y1) / 2}, window); ev('mousemove', ${x1}, ${y1}, window); ev('mouseup', ${x1}, ${y1}, window); return 1 })()`)
check('and its dots are out, ready to be dragged', (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-handle').length`)) === 4)
await act('seek', 3)
await sleep(250)
await drag(at(0.3, 0.5), at(0.7, 0.6)) // move the mask to another place at another moment
await sleep(250)
p = await state()
const clipNow = p.clips.find((c) => c.id === top)
k = clipNow.keys
check('moving the mask at another moment remembers that place too, and leaves the first one alone', k.maskX.length === 2 && Math.abs(k.maskX[1].t - 3) < 0.01 && Math.abs(k.maskX[1].v - 0.7) < 0.012 && Math.abs(k.maskY[1].v - 0.6) < 0.012 && k.maskX[0].v === 0.3 && clipNow.mask.x === 0.3, JSON.stringify({ x: k.maskX, y: k.maskY, plain: clipNow.mask.x }))
await act('seek', 2)
await sleep(300)
const outline = await evaluate(`(() => { const o = document.querySelector('.viewer-overlay').getBoundingClientRect(); const b = document.querySelector('.viewer-overlay .mask-line').getBoundingClientRect(); return (b.left + b.width / 2 - o.left) / o.width })()`)
check('half way between the two moments the mask is half way between the two places', Math.abs(outline - 0.5) < 0.02, `outline centred at ${outline.toFixed(3)} of the picture`)
const info2 = await evaluate(`(() => { let el = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Mask'); const text = []; for (el = el.nextElementSibling; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) text.push(el.textContent); return text.join(' | ') })()`)
check('the Mask section says it moves, and at how many moments', /Moves over time · 2 moments/.test(info2) && /Stop moving/.test(info2), info2.slice(0, 160))
check('the moments show as diamonds on the clip', (await evaluate(`document.querySelectorAll('.timeline .clip .key-dot, .timeline .clip .keymark, .timeline .clip [class*="key"]').length`)) >= 2)
await shot('maskmove')
m = await match('by-hand', [1, 2, 3])
check('what was set by hand exports as it looks', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
// a slider while it moves sets a keyframe; ◇ on Soft edge animates that too
const slide = (label, value) => evaluate(`(() => { const rows = [...document.querySelectorAll('.side .inspector .slider')].filter((r) => r.querySelector('span').textContent === ${JSON.stringify(label)}); const el = rows[rows.length - 1].querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await act('seek', 2)
await sleep(200)
await slide('Width', 0.5)
await sleep(250)
p = await state()
k = p.clips.find((c) => c.id === top).keys
check('changing a slider while it moves sets a keyframe at the playhead', k.maskW.length === 2 && Math.abs(k.maskW[1].t - 2) < 0.01 && k.maskW[1].v === 0.5 && p.clips.find((c) => c.id === top).mask.w === 0.3, JSON.stringify(k.maskW))
await press('Stop moving')
await sleep(250)
p = await state()
const stopped = p.clips.find((c) => c.id === top)
check('"Stop moving" forgets the moments and leaves the mask as it is at the playhead', !stopped.keys && Math.abs(stopped.mask.x - 0.5) < 0.012 && stopped.mask.w === 0.5, JSON.stringify(stopped.mask))
await act('undo')
p = await state()
check('one undo brings the move back', p.clips.find((c) => c.id === top).keys?.maskX?.length === 2)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
