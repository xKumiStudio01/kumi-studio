// What the owner asked for on 2026-12-08: "we need to have in the properties section that we can
// click on the numbers and change if we want too. example the sizing. I cant click 100% and change
// it to 150% and then move the selected footage around in the composition".
//  - the number beside every slider can be clicked and typed (Enter or a click elsewhere takes it,
//    Esc leaves it), in the unit it shows, also past the slider's own ends where the setting allows,
//  - the SELECTED video / picture clip under the playhead can be dragged in the program picture
//    (and resized by a corner) without asking for a box first.
// TEST copy (port 3276).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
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
const typeText = (text) => input([...text].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 150 }]))
const click = (x, y) => input([{ type: 'mouseMove', x, y }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, { wait: 200 }])

// ---- a slider's number, by the slider's name ----
const row = (label, where = '.inspector') => `document.querySelector('${where} [data-slider="${label}"]')`
const shown = (label, where) => evaluate(`(${row(label, where)}?.querySelector('.val')?.textContent ?? null)`)
const numberAt = async (label, where) => {
  const r = await evaluate(`(() => { const v = ${row(label, where)}?.querySelector('.val'); if (!v) return null; v.scrollIntoView({ block: 'center' }); const r = v.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
  if (!r) throw new Error(`no number beside a slider called "${label}" in ${where || '.inspector'}`)
  return r
}
const box = () => evaluate(`(() => { const a = document.activeElement; return a && a.classList.contains('val-edit') ? { text: a.value, from: a.selectionStart, to: a.selectionEnd } : null })()`)
const openNumber = async (label, where) => {
  const at = await numberAt(label, where)
  await click(at.x, at.y)
  // (the test copy is a real window on a computer in use: give the box a moment when the PC is busy)
  for (let i = 0; i < 10 && !(await box()); i++) await sleep(150)
  return box()
}
// click the number, type, Enter
const typeNumber = async (label, text, where) => {
  const b = await openNumber(label, where)
  if (!b) console.log(`(the box beside "${label}" did not open)`)
  await typeText(text)
  // (letters sent while the window was busy can get lost: say so and type again, once)
  const got = await box()
  if (got && got.text !== text) {
    console.log(`(typed "${text}" beside "${label}", the box holds "${got.text}": typing it again)`)
    await evaluate(`document.activeElement.select()`)
    await typeText(text)
  }
  await key('Enter')
  for (let i = 0; i < 10 && (await box()); i++) await sleep(100)
}

// ---- a file of this test's own ----
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(300)
await act('setSettings', { width: 640, height: 360, fps: 30 })
let p = await state()
const videoTracks = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
const V = p.clips.find((c) => videoTracks.has(c.trackId))
const A = p.clips.find((c) => !videoTracks.has(c.trackId))
const pic = async () => (await state()).clips.find((c) => c.id === V.id)
await act('seek', 2)
await act('select', [V.id])
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)

// ======================= the number can be clicked and typed =======================
check('the number beside Size reads 100% and says it can be clicked', (await shown('Size')) === '100%' && (await evaluate(`${row('Size')}.querySelector('.val').classList.contains('can-type')`)) === true, await shown('Size'))
let b = await openNumber('Size')
check('a click on it opens a box with the number in it, all of it selected, ready to type over', !!b && b.text === '100' && b.from === 0 && b.to === 3, JSON.stringify(b))
await shot('numbers-box')
await typeText('150')
await key('Enter')
let c = await pic()
check('typing 150 and Enter makes the clip one and a half times as large', near(c.transform?.scale ?? 1, 1.5, 1e-6) && (await shown('Size')) === '150%', `scale ${c.transform?.scale}, reads ${await shown('Size')}`)
check('the box is gone and the keyboard is back with the timeline', (await box()) === null && (await evaluate(`document.activeElement === document.body`)) === true)
await act('undo')
c = await pic()
check('it was one step: one undo brings back 100%', !c.transform && (await shown('Size')) === '100%', JSON.stringify(c.transform || null))
await act('redo')

// the unit may be typed along, a comma works as a decimal point
await typeNumber('Size', '250 %')
c = await pic()
check('"250 %" is read as 250, past the end of the slider (which stops at 400% only for the knob)', near(c.transform.scale, 2.5, 1e-6), `scale ${c.transform.scale}`)
await typeNumber('Size', '650')
c = await pic()
check('650% is taken though the slider ends at 400%: the knob stays at its end', near(c.transform.scale, 6.5, 1e-6) && (await shown('Size')) === '650%' && (await evaluate(`${row('Size')}.querySelector('input[type=range]').value`)) === '4', `scale ${c.transform.scale}`)
await typeNumber('Size', '5000')
c = await pic()
check('a number that is far too large stops at the largest the setting allows (1000%)', near(c.transform.scale, 10, 1e-6), `scale ${c.transform.scale}`)
await typeNumber('Size', '1')
c = await pic()
check('and one that is too small at the smallest (5%)', near(c.transform.scale, 0.05, 1e-6), `scale ${c.transform.scale}`)
await typeNumber('Opacity', '62,5')
c = await pic()
check('"62,5" with a comma is 62.5%', near(c.transform.opacity, 0.625, 1e-6), `opacity ${c.transform.opacity}`)
await typeNumber('Left / right', '75')
await typeNumber('Up / down', '-20')
c = await pic()
check('Left / right 75 and Up / down -20 (off the top: the slider itself stops at -50)', near(c.transform.x, 0.75, 1e-6) && near(c.transform.y, -0.2, 1e-6), `x ${c.transform.x}, y ${c.transform.y}`)
await typeNumber('Turn', '-45')
c = await pic()
check('a number that is not a percent is taken as it reads: Turn -45', near(c.transform.rotation, -45, 1e-6), `rotation ${c.transform.rotation}`)

// Esc, words, and the keys of the timeline while typing
let before = JSON.stringify(await pic())
await openNumber('Size')
await typeText('300')
await key('Escape')
check('Esc leaves the number as it was', JSON.stringify(await pic()) === before && (await box()) === null)
await openNumber('Size')
await typeText('abc')
await key('Enter')
check('words instead of a number change nothing', JSON.stringify(await pic()) === before)
await openNumber('Size')
await typeText('8')
await key('Delete')
await typeText(' ')
let st = await whole()
check('while typing, Delete and Space are letters for the box: the clip is still there and nothing plays', st.project.clips.some((x) => x.id === V.id) && st.playing === false && (await box()) !== null, `playing ${st.playing}`)
await key('Escape')

// a click somewhere else takes the number, like Enter
await act('setTransform', { ids: [V.id], reset: true })
await openNumber('Opacity')
await typeText('40')
const bar = await evaluate(`(() => { const r = document.querySelector('.statusbar').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
await click(bar.x, bar.y)
c = await pic()
check('a click somewhere else takes the typed number too', near(c.transform?.opacity ?? 1, 0.4, 1e-6) && (await box()) === null, `opacity ${c.transform?.opacity}`)
await act('undo')
c = await pic()
check('(one step again)', !c.transform, JSON.stringify(c.transform || null))

// the same number box in the other panels: colour (a number shown without a sign of its unit) and sound (decibels)
const hasTemp = await evaluate(`!!${row('Temperature')}`)
if (!hasTemp) check('the Temperature slider is in the Clip tab', false, 'not found')
else {
  await typeNumber('Temperature', '25')
  c = await pic()
  check('Temperature 25 is a quarter of the way to warm, as the number beside it counts', near(c.color?.temperature ?? 0, 0.25, 1e-6) && (await shown('Temperature')) === '+25', `temperature ${c.color?.temperature}, reads ${await shown('Temperature')}`)
  await act('undo')
}
await act('select', [A.id])
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => (b.title || '').startsWith('Volume')).click()`)
await sleep(300)
await typeNumber('Volume', '-6', '.sound-panel')
const snd = (await state()).clips.find((x) => x.id === A.id)
check('in the Sound tab: Volume -6 is -6 dB', near(snd.volume, Math.pow(10, -6 / 20), 0.002), `volume ${snd.volume}`)
await act('undo')
// (back to the AI side: the suites after this one read what the AI panel says)
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => (b.title || '').startsWith('What the AI')).click()`)
await sleep(200)

// ======================= the selected clip is dragged in the picture =======================
await act('select', [V.id])
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(250)
await typeNumber('Size', '50')
await sleep(250)
const ov = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
const at = (fx, fy) => ({ x: Math.round(ov.x + fx * ov.w), y: Math.round(ov.y + fy * ov.h) })
const frac = (pt) => ({ x: (pt.x - ov.x) / ov.w, y: (pt.y - ov.y) / ov.h })
const boxDrawn = () => evaluate(`(() => { const r = document.querySelector('.viewer-overlay .text-box'); return r ? { w: r.getAttribute('width'), h: r.getAttribute('height') } : null })()`)
const drag = async (from, to) => {
  const mid = { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) }
  const move = (q) => ({ type: 'mouseMove', x: q.x, y: q.y, button: 'left', modifiers: ['leftButtonDown'] })
  // (the last move is sent twice: if the real mouse crosses the test window in between, the last word is still this spot)
  await input([{ type: 'mouseMove', x: from.x, y: from.y }, { type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1 }, { wait: 60 }, move(mid), { wait: 60 }, move(to), { wait: 80 }, move(to), { wait: 60 }, { type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1 }, { wait: 250 }])
}
let bx = await boxDrawn()
check('a selected clip under the playhead has its box in the picture without asking for it', !!bx && near(parseFloat(bx.w), 50, 0.01) && near(parseFloat(bx.h), 50, 0.01), JSON.stringify(bx))
await shot('numbers-move')
const a0 = at(0.5, 0.5)
const a1 = at(0.7, 0.65)
await drag(a0, a1)
c = await pic()
const want = { x: 0.5 + frac(a1).x - frac(a0).x, y: 0.5 + frac(a1).y - frac(a0).y }
check('dragging inside the box moves the clip by as much as the mouse went', near(c.transform.x, want.x, 0.002) && near(c.transform.y, want.y, 0.002) && near(c.transform.scale, 0.5, 1e-6), `x ${c.transform.x} (want ${want.x.toFixed(3)}), y ${c.transform.y} (want ${want.y.toFixed(3)})`)
check('and the numbers in the Clip tab follow', (await shown('Left / right')) === `${Math.round(c.transform.x * 100)}%` && (await shown('Up / down')) === `${Math.round(c.transform.y * 100)}%`, `${await shown('Left / right')} / ${await shown('Up / down')}`)
// a click that only wobbles
before = JSON.stringify(await pic())
const w0 = at(c.transform.x, c.transform.y)
await drag(w0, { x: w0.x + 2, y: w0.y + 1 })
check('a click that wobbles by two pixels moves nothing', JSON.stringify(await pic()) === before)
await act('undo')
c = await pic()
check('one undo takes the drag back (the wobble was no step of its own)', near(c.transform.x ?? 0.5, 0.5, 1e-6) && near(c.transform.y ?? 0.5, 0.5, 1e-6) && near(c.transform.scale, 0.5, 1e-6), JSON.stringify(c.transform))
// a corner makes it larger
await drag(at(0.75, 0.75), at(0.875, 0.875))
c = await pic()
check('dragging a corner outwards makes the clip larger (half as far again from the middle: 75%)', near(c.transform.scale, 0.75, 0.02), `scale ${c.transform.scale}`)
await act('undo')
// nothing selected: no box, and a drag moves nothing
await act('select', [])
await sleep(200)
before = JSON.stringify(await pic())
bx = await boxDrawn()
await drag(a0, a1)
check('with nothing selected there is no box and a drag in the picture moves nothing', bx === null && JSON.stringify(await pic()) === before, JSON.stringify(bx))
// a title lying over the selected clip is still picked by a click on it
await act('setTransform', { ids: [V.id], reset: true })
const T = await act('addText', { text: 'TITLE', time: 0, duration: 5 })
await act('select', [V.id])
await sleep(250)
p = await state()
const title = p.clips.find((x) => x.id === T)
before = JSON.stringify(await pic())
const tp = at(title.text.x, title.text.y)
await click(tp.x, tp.y)
st = await whole()
check('a title over the selected clip is still picked by a click on it', st.selection.length === 1 && st.selection[0] === T && JSON.stringify(await pic()) === before, JSON.stringify(st.selection))
await act('select', [V.id])
await sleep(200)
await drag(at(0.2, 0.2), at(0.3, 0.32))
c = await pic()
check('and beside the title the clip under it is dragged', near(c.transform?.x ?? 0.5, 0.5 + frac(at(0.3, 0.32)).x - frac(at(0.2, 0.2)).x, 0.002), JSON.stringify(c.transform || null))

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
