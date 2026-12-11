// What the owner asked for while editing on the laptop (2026-12-03):
//  - double-click an empty part of the Media list to import (in a folder: into that folder),
//  - zoom controls at the right of the timeline's tools (a laptop has no mouse wheel), and
//    zooming that keeps the playhead where it is,
//  - the gold "CC" at the left of the captions' row as the switch for the captions.
// TEST copy (port 3276). The words of the captions are written into the project by the test.
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'laptop']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/laptop`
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
const whole = () => get('/state')
const state = async () => (await whole()).project
const near = (a, b, by) => Math.abs(a - b) <= by
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 160 }])
const click = (x, y) => input([{ type: 'mouseMove', x, y }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, { wait: 160 }])
const doubleClick = (x, y) =>
  input([
    { type: 'mouseMove', x, y },
    { type: 'mouseDown', x, y, button: 'left', clickCount: 1 },
    { type: 'mouseUp', x, y, button: 'left', clickCount: 1 },
    { type: 'mouseDown', x, y, button: 'left', clickCount: 2 },
    { type: 'mouseUp', x, y, button: 'left', clickCount: 2 },
    { wait: 500 }
  ])
// the middle of an element on screen (page code that gives the element), and what is really there
const spot = (find, fx = 0.5, fy = 0.5) =>
  evaluate(`(() => { const el = ${find}; if (!el) return null; const r = el.getBoundingClientRect(); const x = Math.round(r.left + r.width * ${fx}), y = Math.round(r.top + r.height * ${fy}); const at = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom, hit: at === el, at: at ? at.className : '' } })()`)
const mediaTab = () => evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)
const asked = () => evaluate(`window.api.testImport()`) // how often the Import window was asked for
const choose = (paths) => evaluate(`window.api.testImport(${JSON.stringify(paths)})`) // what the next one "chooses"

// ---- files of this test's own ----
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
const extraA = `${OUT}/extra-a.mp4`
const extraB = `${OUT}/extra-b.wav`
const extraC = `${OUT}/extra-c.wav`
if (!fs.existsSync(extraA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', extraA])
for (const [f, hz] of [[extraB, 330], [extraC, 550]]) if (!fs.existsSync(f)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=48000:duration=2`, '-c:a', 'pcm_s16le', f])
const talk = `${OUT}/talk.mp4`
if (!fs.existsSync(talk)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x204060:size=640x360:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=48000:duration=12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', talk])
const say = (from, to, sentence) => {
  const ws = sentence.split(' ')
  const each = (to - from) / ws.length
  return ws.map((w, i) => ({ s: Math.round((from + i * each) * 1000) / 1000, e: Math.round((from + (i + 0.9) * each) * 1000) / 1000, w }))
}
const WORDS = [...say(0.5, 2.0, 'This is the Blue Jay.'), ...say(3.0, 6.6, 'It is a very rare camera from the eighties.'), ...say(8.0, 11.0, 'Only about fifteen hundred were ever made.')]

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

// ======================= double-click to import =======================
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await mediaTab()
await sleep(200)
let n0 = await asked()
let s = await spot(`document.querySelector('.bin .empty')`)
check('an empty project says that a double-click imports', !!s && /double-click/i.test(await evaluate(`document.querySelector('.bin .empty').textContent`)))
await choose([extraA])
await doubleClick(s.x, s.y)
let p = await state()
check('double-click on the empty Media list opens the Import window', (await asked()) === n0 + 1, `asked ${n0} -> ${await asked()}`)
check('and what is chosen there comes into the project', p.media.length === 1 && p.media[0].name === 'extra-a.mp4', p.media.map((m) => m.name).join(', '))

// with files in the list: the empty part under them
s = await spot(`document.querySelector('.bin-list')`, 0.5, 0.9)
check('(under the files the list itself is what the mouse is on)', !!s && s.hit, s ? s.at : 'no list')
n0 = await asked()
await choose([extraB])
await doubleClick(s.x, s.y)
p = await state()
check('double-click under the files imports too', (await asked()) === n0 + 1 && p.media.some((m) => m.name === 'extra-b.wav') && !p.media.find((m) => m.name === 'extra-b.wav').binId, p.media.map((m) => m.name).join(', '))
check('a single click there only clears the selection', await (async () => { const a = await asked(); await click(s.x, s.y); return (await asked()) === a })())

// a file keeps its own double-click: the source monitor
n0 = await asked()
s = await spot(`document.querySelector('.bin-list [data-media]')`, 0.5, 0.5)
await doubleClick(s.x, s.y)
check('double-click on a FILE still opens it in the source monitor, and asks for no Import window', (await asked()) === n0 && (await evaluate(`!!document.querySelector('.viewer.source')`)), `asked ${n0} -> ${await asked()}`)

// a folder: its empty part imports into it
await act('addBin', { name: 'B-roll' })
await sleep(200)
p = await state()
const folder = p.bins.find((b) => b.name === 'B-roll').id
s = await spot(`document.querySelector('.bin-folder-empty')`)
check('an empty folder says it too', !!s && /double-click/i.test(await evaluate(`document.querySelector('.bin-folder-empty').textContent`)))
n0 = await asked()
await choose([extraC])
await doubleClick(s.x, s.y)
p = await state()
check('double-click in the empty part of a folder imports INTO that folder', (await asked()) === n0 + 1 && p.media.find((m) => m.name === 'extra-c.wav')?.binId === folder, JSON.stringify(p.media.map((m) => [m.name, m.binId || ''])))
// the folder's name keeps its double-click: rename
n0 = await asked()
s = await spot(`document.querySelector('.bin-folder-name')`)
await doubleClick(s.x, s.y)
check("double-click on a folder's name still renames it", (await asked()) === n0 && (await evaluate(`!!document.querySelector('.bin-folder-head input')`)))
await key('Escape')
// closing the window without choosing changes nothing
const before = JSON.stringify((await state()).media.map((m) => m.id))
s = await spot(`document.querySelector('.bin-list')`, 0.5, 0.92)
n0 = await asked()
await doubleClick(s.x, s.y)
check('closing the Import window without choosing changes nothing', (await asked()) === n0 + 1 && JSON.stringify((await state()).media.map((m) => m.id)) === before)
await shot('laptop-media')

// ======================= zooming the timeline =======================
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [clip] })
p = await state()
const card = p.media[0].id
for (let i = 0; i < 3; i++) await act('insertFromSource', { mediaId: card, in: 0, out: 20, at: i * 20 }) // 60 seconds
await act('select', [])
const zoom = async () => (await whole()).timelineZoom
const view = () => evaluate(`(() => { const el = document.querySelector('.tl-scroll'); const cap = document.querySelector('.playhead-cap').getBoundingClientRect(); return { scroll: el.scrollLeft, w: el.clientWidth - 132, cap: cap.left } })()`)
const tools = await evaluate(`(() => { const t = document.querySelector('.tl-tools').getBoundingClientRect(); const z = document.querySelector('.tl-zoom'); if (!z) return null; const r = z.getBoundingClientRect(); return { toolsRight: t.right, toolsH: t.height, right: r.right, left: r.left, buttons: [...z.querySelectorAll('button')].map((b) => b.textContent.trim()), slider: !!z.querySelector('input[type=range]'), afterMixer: r.left > [...document.querySelectorAll('.tl-tools .tool')].find((b) => b.textContent.trim() === 'Mixer').getBoundingClientRect().right } })()`)
check('the zoom controls are at the far right of the row with Curves and Mixer', !!tools && tools.afterMixer && near(tools.right, tools.toolsRight, 12) && tools.slider && tools.buttons.join(' ') === '− + Fit', JSON.stringify(tools))
const hints = await evaluate(`[...document.querySelectorAll('.tl-zoom button')].map((b) => b.title)`)
check('each button says what it does and shows its key', /\(=\)|\(\+\)|= /.test(hints[1]) && /\(-\)/.test(hints[0]) && hints[2].includes('(\\)'), JSON.stringify(hints))

// Fit first, so the test starts from a known place
let b = await spot(`[...document.querySelectorAll('.tl-zoom button')].find((x) => x.textContent.trim() === 'Fit')`)
await click(b.x, b.y)
await sleep(200)
let z0 = await zoom()
let v = await view()
check('Fit shows the whole timeline from its start', near(z0, (v.w - 40) / 60, 0.01) && v.scroll === 0 && 60 * z0 <= v.w, `zoom ${z0}, view ${v.w} px`)

// + and -: one step each, and the playhead stays where it is on screen
await act('seek', 20)
await sleep(150)
v = await view()
const plus = await spot(`[...document.querySelectorAll('.tl-zoom button')].find((x) => x.textContent.trim() === '+')`)
const minus = await spot(`[...document.querySelectorAll('.tl-zoom button')].find((x) => x.textContent.trim() === '−')`)
for (let i = 0; i < 6; i++) await click(plus.x, plus.y)
await sleep(250)
let z1 = await zoom()
let v1 = await view()
check('+ zooms in, a step of 1.25 a click', near(z1 / z0, Math.pow(1.25, 6), 0.001), `${z0} -> ${z1}`)
check('and the playhead stays where it was on screen', near(v1.cap, v.cap, 1.5) && v1.scroll > 0, `${v.cap} -> ${v1.cap} px, scrolled ${v1.scroll}`)
for (let i = 0; i < 2; i++) await click(minus.x, minus.y)
await sleep(250)
let v2 = await view()
check('- zooms out again, and the playhead still has not moved', near((await zoom()) / z1, 1 / (1.25 * 1.25), 0.001) && near(v2.cap, v.cap, 1.5), `${v.cap} -> ${v2.cap} px`)
// the keys do the same thing
z1 = await zoom()
await evaluate(`(document.activeElement && document.activeElement.blur(), 1)`)
await key('=')
await sleep(200)
v2 = await view()
check('the = key is the same command: one step, the playhead stays', near((await zoom()) / z1, 1.25, 0.001) && near(v2.cap, v.cap, 1.5), `${z1} -> ${await zoom()}, ${v.cap} -> ${v2.cap} px`)
await key('-')
await sleep(200)
check('and the - key takes it back', near(await zoom(), z1, 0.001))

// the playhead out of view: the middle of what is shown stays
await act('seek', 1)
await evaluate(`(document.querySelector('.tl-scroll').scrollLeft = 30 * ${z1} , 1)`) // around 30 seconds and on
await sleep(150)
v = await view()
z1 = await zoom()
const midT = (v.scroll + v.w / 2) / z1
await click(plus.x, plus.y)
await sleep(250)
v1 = await view()
const midAfter = (v1.scroll + v1.w / 2) / (await zoom())
check('(the playhead is out of view for this one)', v.scroll > 1 * z1 + 10, `scrolled ${v.scroll} px, playhead at ${(1 * z1).toFixed(0)} px`)
check('with the playhead out of view, the middle of the view stays in the middle', near(midT, midAfter, 2.5 / z1), `${midT.toFixed(3)} s -> ${midAfter.toFixed(3)} s`)

// the slider: ratios, not straight numbers
const slide = (v) => evaluate(`(() => { const i = document.querySelector('.tl-zoom input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '${v}'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await slide(0) // (the knob out of the way of the click)
await sleep(200)
const sl = await spot(`document.querySelector('.tl-zoom input')`)
await click(Math.round(sl.left + sl.w / 2), sl.y)
await sleep(250)
let zm = await zoom()
check('the middle of the slider is the middle of the range for the eye (about 32 px a second), not 1000', zm > 22 && zm < 45, `zoom ${zm}`)
check('after the slider the keyboard is free again (the slider does not keep it)', (await evaluate(`document.activeElement.tagName`)) !== 'INPUT')
await click(Math.round(sl.left + sl.w / 2), sl.y) // on the knob itself, moving nothing
check('also after a press on the knob that moves nothing', (await evaluate(`document.activeElement.tagName`)) !== 'INPUT' && near(await zoom(), zm, zm * 0.06), `zoom ${await zoom()}`)
await evaluate(`(() => { const i = document.querySelector('.tl-zoom input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '1000'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(200)
check('all the way right is the closest look, and + is switched off there', (await zoom()) === 2000 && (await evaluate(`[...document.querySelectorAll('.tl-zoom button')].find((x) => x.textContent.trim() === '+').disabled`)))
await evaluate(`(() => { const i = document.querySelector('.tl-zoom input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '0'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(200)
check('all the way left is the widest, and - is switched off there', (await zoom()) === 0.5 && (await evaluate(`[...document.querySelectorAll('.tl-zoom button')].find((x) => x.textContent.trim() === '−').disabled`)))
await key('\\')
await sleep(200)
check('the \\ key fits the timeline, like the Fit button', near(await zoom(), z0, 0.01), `${await zoom()} / ${z0}`)
check('and the slider follows the zoom', near(Number(await evaluate(`document.querySelector('.tl-zoom input').value`)), (1000 * Math.log(z0 / 0.5)) / Math.log(4000), 1))

// Ctrl + wheel: a mouse notch is a step of 1.2 as before; a trackpad's small moves zoom by their own size
const wheel = (x, y, deltaY) => evaluate(`(() => { const s = document.querySelector('.tl-lanes') || document.querySelector('.timeline'); s.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y}, deltaY: ${deltaY}, ctrlKey: true })); return 1 })()`)
const lanes = await evaluate(`(() => { const r = (document.querySelector('.tl-lanes') || document.querySelector('.lane')).getBoundingClientRect(); return { left: r.left, top: r.top } })()`)
const mx = Math.round(lanes.left + 300)
const my = Math.round(lanes.top + 20)
const timeAt = async () => { const r = await evaluate(`(document.querySelector('.tl-lanes') || document.querySelector('.lane')).getBoundingClientRect().left`); return (mx - r) / (await zoom()) }
z1 = await zoom()
const tUnder = await timeAt()
await wheel(mx, my, -100)
await sleep(200)
check('Ctrl + one notch of a mouse wheel zooms by 1.2, as it always did', near((await zoom()) / z1, 1.2, 0.001), `${z1} -> ${await zoom()}`)
check('and the moment under the mouse stays under the mouse', near(await timeAt(), tUnder, 2.5 / z1), `${tUnder.toFixed(3)} s -> ${(await timeAt()).toFixed(3)} s`)
z1 = await zoom()
await wheel(mx, my, -4)
await sleep(120)
check('a small move (a trackpad, a pinch) zooms a little, not a whole step', near((await zoom()) / z1, Math.exp(0.04), 0.0005), `x ${((await zoom()) / z1).toFixed(4)}`)
z1 = await zoom()
for (let i = 0; i < 10; i++) await wheel(mx, my, 3)
await sleep(200)
check('ten small moves the other way zoom out smoothly', near((await zoom()) / z1, Math.exp(-0.3), 0.001), `x ${((await zoom()) / z1).toFixed(4)}`)

// a narrow window: the row stays one line, the hint gives way, the zoom stays in sight
const narrow = await evaluate(`(async () => { const tl = document.querySelector('.timeline'); const tools = document.querySelector('.tl-tools'); const h0 = tools.getBoundingClientRect().height; const old = tl.style.width; tl.style.width = '720px'; await new Promise((r) => setTimeout(r, 150)); const t = tools.getBoundingClientRect(); const z = document.querySelector('.tl-zoom').getBoundingClientRect(); const out = { h0, h: t.height, toolsRight: t.right, zoomRight: z.right, zoomLeft: z.left, hint: document.querySelector('.tl-hint').getBoundingClientRect().width }; tl.style.width = old; return out })()`)
check('on a narrow window the row stays one line and the zoom controls stay in sight', near(narrow.h, narrow.h0, 1) && narrow.zoomRight <= narrow.toolsRight + 1 && narrow.zoomLeft > 0, JSON.stringify(narrow))
await shot('laptop-zoom')

// ======================= the CC switch =======================
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [talk], placeAt: 0 })
const projectFile = `${OUT}/talk-${Date.now()}.vedit`
await act('saveTo', projectFile)
await act('newProject')
const saved = JSON.parse(fs.readFileSync(projectFile, 'utf8'))
saved.transcripts = { [saved.media[0].id]: { words: WORDS, model: 'test', created: new Date().toISOString() } }
delete saved.captions
fs.writeFileSync(projectFile, JSON.stringify(saved, null, 2) + '\n')
await act('open', projectFile)
await sleep(400)
const row = () => evaluate(`(() => { const r = document.querySelector('.tl-caprow'); if (!r) return null; const c = r.querySelector('.tl-corner.cap'); return { off: r.classList.contains('off'), cc: c.className, text: c.textContent.trim(), title: c.title, blocks: r.querySelectorAll('.cap-block').length, color: getComputedStyle(c).color, dim: r.querySelector('.cap-block') ? getComputedStyle(r.querySelector('.cap-block')).opacity : '' } })()`)
const frame = async (name) => {
  const f = await get(`/frame?time=1.2&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return fs.readFileSync(file)
}
let r = await row()
check('words but captions never switched on: the row is there, dimmed, so the CC can switch them on', !!r && r.off && /\boff\b/.test(r.cc) && r.blocks >= 3 && r.text === 'CC off', JSON.stringify(r))
const frameOff = await frame('cc-off')
const offColor = r.color
let cc = await spot(`document.querySelector('.tl-corner.cap')`)
await click(cc.x, cc.y)
await sleep(300)
p = await state()
r = await row()
check('a click on CC switches the captions on', p.captions?.on === true && !r.off && /\bon\b/.test(r.cc), JSON.stringify(r))
check('the CC shows its state: gold when on, grey when off', r.color !== offColor && Number(r.dim) === 1, `on ${r.color}, off ${offColor}`)
check('its hint says what a click does', /hide/i.test(r.title), r.title.split('\n')[0])
const frameOn = await frame('cc-on')
check('the captions are in the picture now', !frameOn.equals(frameOff))
await click(cc.x, cc.y)
await sleep(300)
p = await state()
r = await row()
check('another click hides them, and the row STAYS on the timeline', p.captions.on === false && !!r && r.off && r.blocks >= 3 && Number(r.dim) < 0.6, JSON.stringify(r))
check('when hidden the hint says how to get them back', /show them again/i.test(r.title), r.title)
check('they are out of the picture again', (await frame('cc-off-2')).equals(frameOff))
await act('undo')
check('one click is one undo step', (await state()).captions.on === true)
await act('redo')
check('(and redo hides them again)', (await state()).captions.on === false)
// the tick box in the Captions tab is the same switch
await evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Captions').click(), 1)`)
await sleep(250)
const box = () => evaluate(`(() => { const l = [...document.querySelectorAll('label')].find((x) => /Show captions/.test(x.textContent)); return l ? l.querySelector('input').checked : null })()`)
check('the "Show captions" tick box in the Captions tab is still there and shows the same', (await box()) === false)
cc = await spot(`document.querySelector('.tl-corner.cap')`)
await click(cc.x, cc.y)
await sleep(300)
check('a click on CC ticks it', (await box()) === true && (await state()).captions.on === true)
await evaluate(`(() => { const l = [...document.querySelectorAll('label')].find((x) => /Show captions/.test(x.textContent)); l.querySelector('input').click(); return 1 })()`)
await sleep(300)
r = await row()
check('and unticking the box dims the CC', (await state()).captions.on === false && r.off)
// an export follows the switch: hidden captions are not burned in
await act('setCaptions', { on: true })
await act('exportTo', { path: `${OUT}/cc-on.mp4`, range: { start: 1, end: 1.5 } })
await act('setCaptions', { on: false })
await act('exportTo', { path: `${OUT}/cc-off.mp4`, range: { start: 1, end: 1.5 } })
const grab = (file, out) => (execFileSync(FFMPEG, ['-y', '-v', 'error', '-ss', '0.2', '-i', file, '-frames:v', '1', out]), fs.readFileSync(out))
check('hidden captions are not in the export, shown ones are', !grab(`${OUT}/cc-on.mp4`, `${OUT}/x-on.png`).equals(grab(`${OUT}/cc-off.mp4`, `${OUT}/x-off.png`)))

// ======================= Save says that it saved =======================
// (the project of the CC part is open from its file, with Live sync on)
const saveBtn = () => evaluate(`(() => { const b = document.querySelector('.toolbar button.save'); return b ? { text: b.textContent.trim(), saved: b.classList.contains('saved'), title: b.title, w: b.getBoundingClientRect().width, color: getComputedStyle(b).color } : null })()`)
const bar = () => evaluate(`document.querySelector('.statusbar span').textContent`)
await sleep(2200)
let sb = await saveBtn()
check('the Save button is there and its hint says what Live sync does', !!sb && sb.text === 'Save' && /Live sync is on/.test(sb.title) && sb.title.includes('(Ctrl + S)'), sb ? sb.title : 'no button')
const restW = sb.w
const restColor = sb.color
await act('setCaptions', { on: true }) // an edit: Live sync writes it to the file by itself
await sleep(1100)
sb = await saveBtn()
check('the quiet save Live sync makes after an edit does not flash the button', sb.text === 'Save' && !sb.saved && !(await whole()).dirty)
check('but the hint knows when the file was last written', /Last saved at \d/.test(sb.title), sb.title)
const sv = await spot(`document.querySelector('.toolbar button.save')`)
await input([{ type: 'mouseMove', x: sv.x, y: sv.y }, { type: 'mouseDown', x: sv.x, y: sv.y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: sv.x, y: sv.y, button: 'left', clickCount: 1 }])
await sleep(350)
sb = await saveBtn()
check('a click on Save shows "Saved ✓" on the button, in green', sb.text === 'Saved ✓' && sb.saved && sb.color !== restColor, JSON.stringify({ text: sb.text, color: sb.color }))
check('the button keeps its width, so the row does not shift', near(sb.w, restW, 0.5), `${restW} -> ${sb.w}`)
check('the line at the bottom says the file and the time', /^Saved .*talk-\d+\.vedit at \d/.test(await bar()), await bar())
await sleep(2100)
sb = await saveBtn()
check('after a moment the button says Save again', sb.text === 'Save' && !sb.saved)
await evaluate(`(document.activeElement && document.activeElement.blur(), 1)`)
await key('S', ['control'])
await sleep(250)
sb = await saveBtn()
check('Ctrl+S shows it the same way', sb.text === 'Saved ✓' && sb.saved)
await sleep(2100)
await act('saveTo', projectFile)
await sleep(250)
check("and so does a save an AI asks for", (await saveBtn()).text === 'Saved ✓')
await shot('laptop-saved')
// a project with no words has no captions' row at all
await shot('laptop-cc')
await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(300)
check('a timeline without captions has no CC row', (await row()) === null)

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
