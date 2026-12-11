// What the owner asked for while editing on 2026-12-05:
//  - holding Shift while the playhead is dragged makes it click onto the cuts (and the markers,
//    In and Out), as in Premiere; without Shift it goes exactly where the mouse is,
//  - one key, "/", that puts In and Out around what is selected (nothing selected: the clip
//    under the playhead), also in a clip's right-click menu and as an action for an AI.
// TEST copy (port 3276).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'playhead']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/playhead`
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
const playhead = async () => (await whole()).playhead
const range = async () => {
  const p = await state()
  return [p.inPoint ?? null, p.outPoint ?? null]
}
const statusLine = () => evaluate(`(document.querySelector('.statusbar span') || document.querySelector('.statusbar')).textContent`)

// ---- where a moment of the timeline is on screen, in the ruler ----
const ruler = () => evaluate(`(() => { const r = document.querySelector('.tl-ruler').getBoundingClientRect(); const sc = document.querySelector('.tl-scroll').getBoundingClientRect(); return { left: r.left, y: Math.round(r.top + r.height / 2), from: sc.left + 132, to: sc.right } })()`)
let zoom = 40
const xOf = async (t) => {
  const r = await ruler()
  const x = r.left + t * zoom
  if (x < r.from + 2 || x > r.to - 2) throw new Error(`${t}s is not in view (x ${x.toFixed(0)}, view ${r.from.toFixed(0)}..${r.to.toFixed(0)})`)
  return { x: Math.round(x * 100) / 100, y: r.y }
}
const SHIFT = ['shift']
const clickAt = async (t, mods = []) => {
  const { x, y } = await xOf(t)
  await input([{ type: 'mouseMove', x, y, modifiers: mods }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1, modifiers: mods }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 160 }])
}
const down = async (t, mods = []) => {
  const { x, y } = await xOf(t)
  await input([{ type: 'mouseMove', x, y, modifiers: mods }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 120 }])
}
const dragTo = async (t, mods = []) => {
  const { x, y } = await xOf(t)
  // (sent twice: if the real mouse moves over the test window in between, the last word is still this spot)
  const move = { type: 'mouseMove', x, y, button: 'left', modifiers: [...mods, 'leftButtonDown'] }
  await input([move, { wait: 90 }, move, { wait: 60 }])
}
const up = async (t, mods = []) => {
  const { x, y } = await xOf(t)
  await input([{ type: 'mouseUp', x, y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 160 }])
}
const snapLine = () => evaluate(`(() => { const l = document.querySelector('.snap-line'); return l ? parseFloat(l.style.left) : null })()`)

// ---- files of this test's own ----
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
const over = `${OUT}/over.mp4`
if (!fs.existsSync(over)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', over])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

// ======================= the timeline of this test =======================
// one 20 s clip cut at 4 s and 9 s, a section marker from 12 s to 14 s, In at 6 s, Out at 16 s
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(300)
let p = await state()
await act('select', p.clips.map((c) => c.id))
await act('seek', 4)
await act('split')
p = await state()
await act('select', p.clips.map((c) => c.id))
await act('seek', 9)
await act('split')
await act('select', [])
await act('addMarker', { time: 12, end: 14, name: 'Section' })
await act('setRange', { in: 6, out: 16 })
await sleep(300)
p = await state()
const V = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start)
const A = p.clips.filter((c) => c.trackId === 'A1').sort((a, b) => a.start - b.start)
check('(the timeline is set up: three pieces, a section marker, In and Out)', V.length === 3 && A.length === 3 && V[1].start === 4 && V[2].start === 9 && (p.markers || []).length === 1 && p.inPoint === 6 && p.outPoint === 16, `${V.map((c) => c.start).join(', ')}`)
zoom = (await whole()).timelineZoom
check('(40 pixels a second: 12 pixels of reach is 0.3 s)', zoom === 40, `zoom ${zoom}`)
const px = 1.5 / zoom // how exactly a click lands

// ======================= Shift + the playhead =======================
await clickAt(4.2)
check('without Shift the playhead goes exactly where the mouse is, also next to a cut', near(await playhead(), 4.2, px) && (await snapLine()) === null, `${await playhead()}`)
await clickAt(4.2, SHIFT)
check('with Shift, a click near a cut puts the playhead ON the cut', (await playhead()) === 4, `${await playhead()}`)
await clickAt(3.8, SHIFT)
check('... from the other side too', (await playhead()) === 4, `${await playhead()}`)
await clickAt(5.0, SHIFT)
check('with Shift but far from every cut, it still goes where the mouse is', near(await playhead(), 5.0, px), `${await playhead()}`)
const before = JSON.stringify(await state())
const selBefore = (await whole()).selection

// a drag: Shift is read on every move
await down(7.5, SHIFT)
check('a drag starts where the mouse is', near(await playhead(), 7.5, px), `${await playhead()}`)
await dragTo(8.2, SHIFT)
check('dragging with Shift, away from a cut: the playhead follows the mouse', near(await playhead(), 8.2, px) && (await snapLine()) === null, `${await playhead()}`)
await dragTo(8.8, SHIFT)
check('coming near the cut at 9 s, it clicks onto it', (await playhead()) === 9, `${await playhead()}`)
check('and the white line shows where it clicked', (await snapLine()) === 9 * zoom, `line at ${await snapLine()} px`)
await shot('playhead-snap')
await dragTo(8.85)
check('letting go of Shift in the middle of the drag frees it again', near(await playhead(), 8.85, px) && (await snapLine()) === null, `${await playhead()}`)
await dragTo(9.1, SHIFT)
check('pressing Shift again clicks it back on', (await playhead()) === 9 && (await snapLine()) === 9 * zoom, `${await playhead()}`)
await dragTo(10.5, SHIFT)
check('pulling further takes it off the cut', near(await playhead(), 10.5, px) && (await snapLine()) === null, `${await playhead()}`)
await dragTo(9.2, SHIFT)
await up(9.2, SHIFT)
check('let go on a cut: the playhead stays on it and the line goes', (await playhead()) === 9 && (await snapLine()) === null, `${await playhead()}`)

// everything it stops at
for (const [from, to, what] of [[12.2, 12, 'the start of a section marker'], [13.8, 14, 'the end of a section marker'], [0.2, 0, 'the very start'], [20.2, 20, 'the end of the last clip']]) {
  await clickAt(from, SHIFT)
  check(`with Shift it also clicks onto ${what}`, (await playhead()) === to, `${from} -> ${await playhead()}`)
}
// In and Out have handles of their own in the ruler (a press ON one drags it), so the playhead
// is dragged to them from somewhere else
await down(7.0, SHIFT)
await dragTo(6.2, SHIFT)
check('dragged near In with Shift, it clicks onto In', (await playhead()) === 6 && (await snapLine()) === 6 * zoom, `${await playhead()}`)
await dragTo(15.8, SHIFT)
check('and onto Out', (await playhead()) === 16 && (await snapLine()) === 16 * zoom, `${await playhead()}`)
await dragTo(15.0, SHIFT)
await up(15.0, SHIFT)
check('(In and Out themselves did not move)', JSON.stringify(await range()) === '[6,16]', JSON.stringify(await range()))
// two stops close together: the nearer one
await act('addMarker', { time: 9.2, name: 'Close' })
await sleep(200)
await clickAt(9.15, SHIFT)
check('of two stops close together it takes the nearer one', near(await playhead(), 9.2, 1e-6), `${await playhead()}`)
await clickAt(9.05, SHIFT)
check('... on either side', (await playhead()) === 9, `${await playhead()}`)
p = await state()
await act('removeMarker', { id: p.markers.find((m) => m.name === 'Close').id })
p = await state()
check('moving the playhead this way changes nothing in the project, and not the selection', JSON.stringify(p) === before && JSON.stringify((await whole()).selection) === JSON.stringify(selBefore))

// the reach is a distance on SCREEN: zoomed in, 0.2 s is too far
await act('seek', 4)
for (let i = 0; i < 3; i++) await key('=')
await sleep(300)
zoom = (await whole()).timelineZoom
check('(zoomed in three steps)', near(zoom, 40 * 1.25 ** 3, 0.01), `zoom ${zoom}`)
await clickAt(4.2, SHIFT)
check('zoomed in, 0.2 s from the cut is further than 12 pixels: no click onto it', near(await playhead(), 4.2, 1.5 / zoom), `${await playhead()}`)
await clickAt(4.1, SHIFT)
check('and 0.1 s still is near enough', (await playhead()) === 4, `${await playhead()}`)
await key('\\')
await sleep(300)
zoom = (await whole()).timelineZoom

// ======================= "/": In and Out around the selection =======================
const list = await act('listShortcuts')
const cmd = list.find((c) => c.command === 'markSelection')
check('"/" is a shortcut of its own, listed with the In / Out ones', !!cmd && JSON.stringify(cmd.keys) === '["/"]' && cmd.group === 'In / Out', JSON.stringify(cmd))
check('and no other command has that key', list.filter((c) => c.keys.includes('/')).length === 1)
await act('select', [V[1].id])
check('(selecting a clip takes its own sound along)', (await whole()).selection.length === 2)
await key('/')
check('"/" puts In and Out around the selected clip', JSON.stringify(await range()) === '[4,9]', JSON.stringify(await range()))
check('and the bottom line says so, with the times', /In and Out are around/.test(await statusLine()) && /00:00:04:00 to 00:00:08:29/.test(await statusLine()), await statusLine())
await act('undo')
check('it is one undo step: In and Out are back where they were', JSON.stringify(await range()) === '[6,16]', JSON.stringify(await range()))
await act('redo')
check('and redo', JSON.stringify(await range()) === '[4,9]')
await act('select', [V[1].id, V[2].id])
await key('/')
check('several clips: from where the first starts to where the last ends', JSON.stringify(await range()) === '[4,20]', JSON.stringify(await range()))
await act('select', [V[0].id, V[2].id])
await key('/')
check('also when they do not touch', JSON.stringify(await range()) === '[0,20]', JSON.stringify(await range()))

// nothing selected: the clip under the playhead
await act('select', [])
await act('seek', 2)
await key('/')
check('nothing selected: around the clip under the playhead', JSON.stringify(await range()) === '[0,4]', JSON.stringify(await range()))
const overId = (await act('importPaths', { paths: [over] }))[0].id
await act('place', { mediaId: overId, time: 1, videoTrack: 'V2', audioTrack: 'A2' })
await act('select', [])
await act('seek', 2)
await key('/')
check('two clips under the playhead: the one on the track that is the target (V1)', JSON.stringify(await range()) === '[0,4]', JSON.stringify(await range()))
await act('setTargets', { video: 'V2' })
await key('/')
check('with V2 as the target, the clip on V2', JSON.stringify(await range()) === '[1,3]', JSON.stringify(await range()))
await act('setTargets', { video: 'V1' })
await act('seek', 30)
await key('/')
check('no clip selected or under the playhead: nothing changes, and the bottom line says what to do', JSON.stringify(await range()) === '[1,3]' && /select a clip first/i.test(await statusLine()), await statusLine())

// typing "/" in a text box is typing
await evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)
await sleep(200)
await act('select', [V[2].id])
await evaluate(`(document.querySelector('.bin input').focus(), 1)`)
await key('/')
check('while a text box has the keyboard, "/" is left alone', JSON.stringify(await range()) === '[1,3]', JSON.stringify(await range()))
await evaluate(`(document.activeElement.blur(), 1)`)

// the right-click menu of a clip
const clipEl = (nth) => `[...document.querySelectorAll('.timeline .clip.t-video')].filter((e) => (e.querySelector('.clip-name')?.textContent || '').includes('clip.mp4')).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[${nth}]`
const rightClick = (find) => evaluate(`(() => { const el = ${find}; if (!el) return 0; const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return 1 })()`)
const menu = () => evaluate(`(() => { const m = document.querySelector('.ctx-menu'); if (!m) return null; return [...m.querySelectorAll('.ctx-item')].map((b) => ({ label: b.querySelector('.ctx-label').textContent, key: b.querySelector('.ctx-key')?.textContent || '' })) })()`)
await act('select', [])
await rightClick(clipEl(1))
await sleep(250)
let m = await menu()
let it = (m || []).find((x) => /^In and Out around/.test(x.label))
check('a clip\'s right-click menu has it too, and shows the key', !!it && it.key.trim() === '/', JSON.stringify(it))
await evaluate(`([...document.querySelectorAll('.ctx-menu .ctx-item')].find((b) => /^In and Out around/.test(b.querySelector('.ctx-label').textContent)).click(), 1)`)
await sleep(250)
check('choosing it there marks the clip that was right-clicked', JSON.stringify(await range()) === '[4,9]' && (await menu()) === null, JSON.stringify(await range()))

// for an AI
const r = await act('markSelection', { ids: [V[2].id] })
check('an AI can ask for it with the clips it means', r && r.in === 9 && r.out === 20 && r.clips === 1 && JSON.stringify(await range()) === '[9,20]', JSON.stringify(r))
let refused = ''
try {
  await act('markSelection', { ids: ['no-such-clip'] })
} catch (e) {
  refused = String(e.message || e)
}
check('and is told when none of those clips exists', /None of those clips/.test(refused) && JSON.stringify(await range()) === '[9,20]', refused)

// Shift + the playhead clicks onto the In and Out that "/" just set
await act('select', [])
await down(15, SHIFT)
await dragTo(19.9, SHIFT)
check('(and the playhead, with Shift, clicks onto that new Out)', (await playhead()) === 20, `${await playhead()}`)
await dragTo(9.1, SHIFT)
check('(and onto the new In)', (await playhead()) === 9, `${await playhead()}`)
await up(9.1, SHIFT)

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
