// Markers that cover a section and carry notes, and masks drawn by hand. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'marks']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/marks`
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
const fps = 30
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
const match = async (label, T = 1) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  const pv = await previewAt(T, `${label}-pv`)
  return { db: psnr(pv.file, exportedAt(mp4, pv, `${label}-ex`)), frame: pv.file }
}
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const near = (a, b, tol = 2 / fps) => Math.abs(a - b) <= tol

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
const soft = p.media.find((m) => m.name === 'other.mp4').id
await act('insertFromSource', { mediaId: soft, in: 2, out: 6, at: 0 }) // V1: 0-4
await act('insertFromSource', { mediaId: soft, in: 8, out: 12, at: 4 }) // 4-8
await act('select', [])
await act('seek', 0)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
const firstClip = `[...document.querySelectorAll('.timeline .clip.t-video')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]`
const geo = await evaluate(`(() => { const c = ${firstClip}.getBoundingClientRect(); return { left: c.left, z: c.width / 4 } })()`)

// ================= markers that cover a section =================
check('with no markers there is no marker row', (await evaluate(`document.querySelectorAll('.timeline .tl-markrow').length`)) === 0)
let r = await act('addMarker', { time: 5, end: 7, name: 'Product shots', note: 'Needs the close-up of the slide.\nMusic comes in here.' })
let list = await act('listMarkers')
check('a marker can cover a section and carry notes', r.end === 7 && list.length === 1 && list[0].time === 5 && list[0].end === 7 && list[0].duration === 2 && list[0].name === 'Product shots' && /close-up/.test(list[0].note), JSON.stringify(list[0]))
let msg = ''
try { await act('addMarker', { time: 3, end: 2 }) } catch (e) { msg = String(e.message) }
check('a section that ends before it starts is refused', /must end after it starts/.test(msg))
await act('updateMarker', { id: r.id, time: 4.5 })
list = await act('listMarkers')
check('moving it keeps its length', list[0].time === 4.5 && list[0].end === 6.5)
await act('updateMarker', { id: r.id, time: 5 })
// it follows the edit: a cut before it moves it, a cut inside it shortens it
await act('cutTime', { start: 0, end: 4 })
list = await act('listMarkers')
check('when the timeline before it is cut out, the whole section moves', near(list[0].time, 1) && near(list[0].end, 3), JSON.stringify(list[0]))
await act('cutTime', { start: 1.5, end: 2.5 })
list = await act('listMarkers')
check('a cut inside it makes it shorter', near(list[0].time, 1) && near(list[0].end, 2), JSON.stringify(list[0]))
await act('undo')
await act('undo')
await act('updateMarker', { id: r.id, end: null })
list = await act('listMarkers')
check('end: null makes it a point again, and the notes stay', list[0].end === undefined && /close-up/.test(list[0].note))
// ---- on the timeline ----
const dragOn = (find, dx, alt = false) =>
  evaluate(`(() => { const el = ${find}; if (!el) return 0; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const ev = (type, X, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: X, clientY: y, button: 0, altKey: ${alt} })); ev('mousedown', x, el); ev('mousemove', x + ${dx} / 2, window); ev('mousemove', x + ${dx}, window); ev('mouseup', x + ${dx}, window); return 1 })()`)
const clickOn = (find) => evaluate(`(() => { const el = ${find}; if (!el) return 0; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y, button: 0 })); window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: x, clientY: y, button: 0 })); return 1 })()`)
await dragOn(`document.querySelector('.timeline .marker')`, geo.z * 2, true) // Alt+drag: two seconds to the right
await sleep(250)
list = await act('listMarkers')
check('Alt+dragging a marker stretches it over a section', near(list[0].time, 5) && near(list[0].end, 7), JSON.stringify(list[0]))
check('the section shows as a bar on the ruler and a tint over the tracks', (await evaluate(`document.querySelectorAll('.timeline .marker-span').length`)) === 1 && (await evaluate(`document.querySelectorAll('.timeline .marker-line.zone').length`)) === 1 && (await evaluate(`document.querySelector('.timeline .marker-span span').textContent`)) === 'Product shots')
// the markers have a row of their own, lined up with the ruler; the ruler itself is free for the playhead
const row = await evaluate(`(() => { const lane = document.querySelector('.timeline .tl-marklane'); const ruler = document.querySelector('.timeline .tl-ruler'); if (!lane || !ruler) return null; const l = lane.getBoundingClientRect(), r = ruler.getBoundingClientRect(), m = lane.querySelector('.marker').getBoundingClientRect(), sp = lane.querySelector('.marker-span').getBoundingClientRect(); return { above: l.bottom <= r.top + 1, sameLeft: Math.abs(l.left - r.left) < 1, marker: m.left + m.width / 2, spanLeft: sp.left, spanRight: sp.right, inRuler: ruler.querySelectorAll('.marker, .marker-span, .marker-end').length, rulerY: r.top + r.height / 2, laneY: l.top + l.height / 2 } })()`)
check('the markers sit in a row of their own above the ruler, lined up with it', !!row && row.above && row.sameLeft && Math.abs(row.marker - (geo.left + 5 * geo.z)) < 2 && Math.abs(row.spanLeft - (geo.left + 5 * geo.z)) < 2 && Math.abs(row.spanRight - (geo.left + 7 * geo.z)) < 2 && row.inRuler === 0, JSON.stringify(row))
const onRuler = (t0, t1) => evaluate(`(() => { const ruler = document.querySelector('.timeline .tl-ruler'); const ev = (type, x, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: ${row.rulerY}, button: 0 })); ev('mousedown', ${geo.left + t0 * geo.z}, ruler); ev('mousemove', ${geo.left + ((t0 + t1) / 2) * geo.z}, window); ev('mousemove', ${geo.left + t1 * geo.z}, window); ev('mouseup', ${geo.left + t1 * geo.z}, window); return 1 })()`)
await act('seek', 5.5) // the playhead is inside the section
await onRuler(6, 6)
await sleep(200)
list = await act('listMarkers')
let ph = (await act('getPlayers')).playhead
check('with the playhead inside a section, a click on the ruler there moves the playhead and leaves the section alone', Math.abs(ph - 6) < 2 / fps && near(list[0].time, 5) && near(list[0].end, 7), `playhead at ${ph}`)
await onRuler(5.2, 6.8)
await sleep(200)
list = await act('listMarkers')
ph = (await act('getPlayers')).playhead
check('and dragging along the ruler through the section scrubs', Math.abs(ph - 6.8) < 2 / fps && near(list[0].time, 5) && near(list[0].end, 7), `playhead at ${ph}`)
await evaluate(`(() => { const lane = document.querySelector('.timeline .tl-marklane'); lane.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${geo.left + 2 * geo.z}, clientY: ${row.laneY}, button: 0 })); return 1 })()`)
await sleep(200)
list = await act('listMarkers')
check('a double-click on an empty spot of the marker row adds a marker there', list.length === 2 && near(list[0].time, 2), JSON.stringify(list.map((x) => x.time)))
await act('removeMarker', { id: list[0].id })
await dragOn(`document.querySelector('.timeline .marker-end')`, -geo.z * 0.5)
await sleep(250)
list = await act('listMarkers')
check('dragging its end makes it shorter', near(list[0].time, 5) && near(list[0].end, 6.5, 0.1), JSON.stringify(list[0]))
await dragOn(`document.querySelector('.timeline .marker-span')`, -geo.z * 1)
await sleep(250)
list = await act('listMarkers')
check('dragging the bar moves the whole section', near(list[0].time, 4) && near(list[0].end, 5.5, 0.1), JSON.stringify(list[0]))
await dragOn(`document.querySelector('.timeline .marker')`, geo.z * 0.5)
await sleep(250)
list = await act('listMarkers')
check('dragging the marker itself moves it too, keeping its length', near(list[0].time, 4.5) && near(list[0].end, 6, 0.1), JSON.stringify(list[0]))
// the notes are not on show: they are in the window that opens on a click
const tips = await evaluate(`[...document.querySelectorAll('.timeline .marker, .timeline .marker-span')].map((e) => e.title).join(' ## ')`)
check('the notes do not show until the marker is opened (a white dot says there are some)', !/close-up/.test(tips) && /has notes/.test(tips) && (await evaluate(`document.querySelectorAll('.timeline .marker.noted').length`)) === 1)
await clickOn(`document.querySelector('.timeline .marker-span')`)
await sleep(250)
let win = await evaluate(`(() => { const w = document.querySelector('.marker-edit'); if (!w) return null; const b = w.getBoundingClientRect(); return { when: w.querySelector('.marker-when').textContent, name: w.querySelector('input').value, note: w.querySelector('textarea').value, buttons: [...w.querySelectorAll('button')].map((x) => x.textContent.trim()).filter(Boolean), inside: b.left >= 0 && b.top >= 0 && b.right <= window.innerWidth && b.bottom <= window.innerHeight } })()`)
check('clicking it opens its window: when it is, its name, its notes', !!win && /^Section · /.test(win.when) && win.name === 'Product shots' && /Music comes in here/.test(win.note) && win.buttons.includes('Point') && win.inside, JSON.stringify(win))
await evaluate(`(() => { const t = document.querySelector('.marker-edit textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'Swap this for the drone footage.'); t.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(200)
list = await act('listMarkers')
check('notes typed there are kept on the marker', list[0].note === 'Swap this for the drone footage.')
await shot('marks-section')
await evaluate(`[...document.querySelectorAll('.marker-edit button')].find((b) => b.textContent.trim() === 'Point').click()`)
await sleep(200)
list = await act('listMarkers')
win = await evaluate(`document.querySelector('.marker-edit .marker-when')?.textContent || ''`)
check('"Point" turns it back into a single marker; "Section" is offered again', list[0].end === undefined && /^Marker · /.test(win) && (await evaluate(`[...document.querySelectorAll('.marker-edit button')].some((b) => b.textContent.trim() === 'Section')`)))
await evaluate(`[...document.querySelectorAll('.marker-edit button')].find((b) => b.textContent.trim() === 'Done').click()`)
await act('removeMarker', { id: list[0].id })
// from a clip's right-click menu
await evaluate(`(() => { const el = ${firstClip}; const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })); return 1 })()`)
await sleep(200)
const labels = await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-label')].map((e) => e.textContent)`)
await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-item')].find((b) => b.querySelector('.ctx-label').textContent === 'Mark these clips as a section').click()`)
await sleep(300)
list = await act('listMarkers')
check('"Mark these clips as a section" on a clip makes a section exactly as long as the clip, and opens it', labels.includes('Mark these clips as a section') && list.length === 1 && list[0].time === 0 && list[0].end === 4 && (await evaluate(`!!document.querySelector('.marker-edit textarea')`)), JSON.stringify(list))
await evaluate(`[...document.querySelectorAll('.marker-edit button')].find((b) => b.textContent.trim() === 'Done').click()`)
await evaluate(`(() => { const l = document.querySelectorAll('.lane')[0]; const b = l.getBoundingClientRect(); l.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + 300, clientY: b.top + b.height / 2 })); return 1 })()`)
await sleep(200)
const laneLabels = await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-label')].map((e) => e.textContent)`)
check('the insert paste has a name that says what it does', laneLabels.includes('Paste here and make room for it') && !laneLabels.some((l) => /push the rest later/.test(l)), laneLabels.join(' | '))
await evaluate(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`)

// ================= masks drawn by hand =================
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA, clipB] })
p = await state() // (a new project: the files have new ids)
await act('insertFromSource', { mediaId: p.media.find((x) => x.name === 'other.mp4').id, in: 2, out: 6, at: 0 })
await act('insertFromSource', { mediaId: p.media.find((x) => x.name === 'clip.mp4').id, in: 2, out: 6, at: 0, video: 'V2', audio: null, mode: 'overwrite' })
p = await state()
const top = on(p, 'V2')[0].id
const underOnly = await (async () => { await act('setClipsEnabled', { ids: [top], on: false }); const f = await previewAt(1, 'under'); await act('setClipsEnabled', { ids: [top], on: true }); return f.file })()
const topOnly = (await previewAt(1, 'top')).file
await act('setTransform', { ids: [top], opacity: 0.5 })
const usual = (await match('usual')).db
await act('setTransform', { ids: [top], opacity: 1 })
r = await act('setMask', { ids: [top], points: [[0.2, 0.15], [0.8, 0.15], [0.5, 0.85]] })
check('a mask can be a shape given by its corners', r.mask.shape === 'path' && r.mask.points.length === 3 && near(r.mask.x, 0.5, 0.001) && near(r.mask.w, 0.6, 0.001) && near(r.mask.h, 0.7, 0.001), JSON.stringify(r.mask))
let m = await match('tri')
const region = (x, y, w, h) => `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`
check('the clip shows inside the triangle and the track under it outside; the export matches', psnr(m.frame, topOnly, region(0.42, 0.25, 0.16, 0.2)) > 32 && psnr(m.frame, underOnly, region(0, 0.6, 0.2, 0.4)) > 32 && m.db > usual - 3, `${m.db.toFixed(1)} dB (two plain clips: ${usual.toFixed(1)})`)
await act('setMask', { ids: [top], smooth: true, feather: 3 })
m = await match('tri-smooth')
check('with its corners rounded off and a soft edge', m.db > usual - 3, `${m.db.toFixed(1)} dB`)
await act('setMask', { ids: [top], invert: true })
m = await match('tri-invert')
check('and inverted', m.db > usual - 3 && psnr(m.frame, underOnly, region(0.45, 0.3, 0.1, 0.1)) > 30, `${m.db.toFixed(1)} dB`)
await act('setTransform', { ids: [top], scale: 0.7, x: 0.55, rotation: 15 })
m = await match('tri-placed')
check('on a clip that is sized, moved and turned', m.db > usual - 4, `${m.db.toFixed(1)} dB`)
await act('setTransform', { ids: [top], reset: true })
msg = ''
try { await act('setMask', { ids: [top], points: [[0.1, 0.1], [0.5, 0.5]] }) } catch (e) { msg = String(e.message) }
check('fewer than three corners is refused', /at least three corners/.test(msg))
r = await act('setMask', { ids: [top], shape: 'rect' })
check('going back to a rectangle starts from where the drawn shape was', r.mask.shape === 'rect' && r.mask.points === undefined && near(r.mask.w, 0.6, 0.001) && near(r.mask.h, 0.7, 0.001))
r = await act('setMask', { ids: [top], shape: 'path' })
check('and "path" without corners starts from the rectangle', r.mask.points.length === 4 && near(r.mask.points[0][0], 0.2, 0.001) && near(r.mask.points[2][1], 0.85, 0.001), JSON.stringify(r.mask.points))
await act('setMask', { ids: [top], off: true })

// ---- drawing it in the picture ----
await act('select', [top])
await act('seek', 1)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const press = (text) => evaluate(`(() => { let el = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Mask'); const found = []; for (el = el.nextElementSibling; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) found.push(...(el.tagName === 'BUTTON' ? [el] : el.querySelectorAll('button'))); const b = found.find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return 0; b.click(); return 1 })()`)
const box = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
const at = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy]
const click = ([x, y], alt = false) => evaluate(`(() => { const o = document.querySelector('.viewer-overlay'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: ${x}, clientY: ${y}, button: 0, altKey: ${alt} })); window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: ${x}, clientY: ${y}, button: 0 })); return 1 })()`)
const drag = ([x0, y0], [x1, y1]) => evaluate(`(() => { const o = document.querySelector('.viewer-overlay'); const ev = (type, x, y, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })); ev('mousedown', ${x0}, ${y0}, o); ev('mousemove', ${(x0 + x1) / 2}, ${(y0 + y1) / 2}, window); ev('mousemove', ${x1}, ${y1}, window); ev('mouseup', ${x1}, ${y1}, window); return 1 })()`)
const key = (k) => evaluate(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true })), 1)`)
const dots = () => evaluate(`document.querySelectorAll('.viewer-overlay .mask-handle').length`)
check('the Mask section has a Draw… button', !!(await press('Draw…')))
await sleep(200)
await click(at(0.2, 0.2))
await click(at(0.8, 0.2))
await click(at(0.8, 0.8))
await sleep(150)
check('each click in the picture places a corner; the first one is marked', (await dots()) === 3 && (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-handle.first').length`)) === 1 && !(await state()).clips.find((c) => c.id === top).mask)
await key('Backspace')
await sleep(150)
check('Backspace takes the last corner back', (await dots()) === 2)
await key('Escape')
await sleep(150)
p = await state()
check('Esc cancels the drawing and changes nothing', (await dots()) === 0 && !p.clips.find((c) => c.id === top).mask)
await press('Draw…')
await sleep(200)
for (const pt of [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]) await click(at(...pt))
await click(at(0.2, 0.2)) // on the first corner again: closes the shape
await sleep(250)
p = await state()
let mk = p.clips.find((c) => c.id === top).mask
const pts = (x) => (x?.points || []).map((q) => q.map((v) => v.toFixed(2)).join(',')).join(' ')
check('clicking the first corner again finishes the shape, where the clicks were', mk?.shape === 'path' && mk.points.length === 4 && near(mk.points[1][0], 0.8, 0.01) && near(mk.points[2][1], 0.8, 0.01) && near(mk.points[3][0], 0.2, 0.01), pts(mk))
check('and its dots are ready to be dragged', (await dots()) === 4)
const sliders = await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)
check('a drawn shape has Soft edge and Smooth, not the Width and Height of a rectangle', sliders.includes('Soft edge') && sliders.filter((l) => l === 'Width' || l === 'Height' || l === 'Round corners').length === 0 && !!(await press('Smooth')), sliders.slice(-6).join(', '))
await sleep(200)
p = await state()
check('Smooth rounds its corners off', p.clips.find((c) => c.id === top).mask.smooth === true)
await press('Smooth')
await drag(at(0.8, 0.8), at(0.9, 0.9))
await sleep(250)
p = await state()
mk = p.clips.find((c) => c.id === top).mask
check('dragging a dot moves that corner only', near(mk.points[2][0], 0.9, 0.012) && near(mk.points[2][1], 0.9, 0.012) && near(mk.points[0][0], 0.2, 0.012) && near(mk.points[1][0], 0.8, 0.012), pts(mk))
await drag(at(0.5, 0.5), at(0.55, 0.45))
await sleep(250)
p = await state()
mk = p.clips.find((c) => c.id === top).mask
check('dragging inside the shape moves all of it', near(mk.points[0][0], 0.25, 0.012) && near(mk.points[0][1], 0.15, 0.012) && near(mk.points[2][0], 0.95, 0.012), pts(mk))
await act('seek', 1)
await sleep(300)
await shot('marks-drawn')
await click(at(0.85, 0.15), true) // Alt+click the second corner
await sleep(250)
p = await state()
mk = p.clips.find((c) => c.id === top).mask
check('Alt+clicking a dot takes that corner away', mk.points.length === 3, pts(mk))
await click(at(0.25, 0.15), true)
await sleep(250)
p = await state()
check('but never below three', p.clips.find((c) => c.id === top).mask.points.length === 3)
m = await match('drawn')
check('what was drawn exports as it looks', m.db > usual - 3, `${m.db.toFixed(1)} dB`)
// ---- the pen: one stroke around the part to keep ----
const stroke = (pts) => evaluate(`(() => { const o = document.querySelector('.viewer-overlay'); const P = ${JSON.stringify(pts)}; const ev = (type, q, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: q[0], clientY: q[1], button: 0 })); ev('mousedown', P[0], o); for (const q of P.slice(1)) ev('mousemove', q, window); ev('mouseup', P[P.length - 1], window); return 1 })()`)
check('the Mask section has a Pen… button as well', !!(await press('Pen…')))
await sleep(200)
const maskWas = JSON.stringify((await state()).clips.find((c) => c.id === top).mask)
await stroke([at(0.5, 0.5), at(0.505, 0.5), at(0.51, 0.5)])
await sleep(200)
check('a click or a tiny stroke is not a shape: nothing changes and the pen stays ready', JSON.stringify((await state()).clips.find((c) => c.id === top).mask) === maskWas && !!(await evaluate(`[...document.querySelectorAll('.side .inspector button')].some((b) => b.textContent.trim() === 'Cancel drawing')`)))
const ring = Array.from({ length: 91 }, (_, i) => { const a = (i / 90) * Math.PI * 2; return at(0.5 + 0.3 * (box.h / box.w) * Math.cos(a), 0.5 + 0.3 * Math.sin(a)) })
await stroke(ring)
await sleep(300)
p = await state()
mk = p.clips.find((c) => c.id === top).mask
check('one stroke around something makes a smooth shape of it, with far fewer corners than the hand drew', mk.shape === 'path' && mk.smooth === true && mk.points.length >= 6 && mk.points.length <= 48 && near(mk.w, 0.6 * (box.h / box.w), 0.03) && near(mk.h, 0.6, 0.03) && near(mk.x, 0.5, 0.02) && near(mk.y, 0.5, 0.02), `${mk.points.length} corners from a stroke of ${ring.length} points; ${mk.w.toFixed(2)} wide, ${mk.h.toFixed(2)} tall`)
check('and its dots are there to adjust it', (await dots()) === mk.points.length)
m = await match('pen')
check('the clip shows inside the stroke and the track under it outside; the export matches', psnr(m.frame, topOnly, region(0.45, 0.4, 0.1, 0.2)) > 32 && psnr(m.frame, underOnly, region(0, 0, 0.15, 1)) > 32 && m.db > usual - 3, `${m.db.toFixed(1)} dB`)
await act('seek', 1)
await sleep(300)
await shot('marks-pen')
// on an adjustment layer: blur only inside the drawn shape
await act('setMask', { ids: [top], off: true })
await act('setClipsEnabled', { ids: [top], on: false })
const adj = await act('addAdjustment', { time: 0, duration: 4, blur: 3 })
await act('setMask', { ids: [adj], points: [[0.05, 0.1], [0.45, 0.1], [0.45, 0.9], [0.05, 0.9]], feather: 2 })
m = await match('drawn-adjust')
check('a drawn mask on an adjustment layer keeps the change inside the shape', psnr(m.frame, underOnly, region(0.6, 0, 0.4, 1)) > 36 && psnr(m.frame, underOnly, region(0.1, 0.2, 0.3, 0.6)) < 30 && m.db > usual - 4, `${m.db.toFixed(1)} dB`)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
