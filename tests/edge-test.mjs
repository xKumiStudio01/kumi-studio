// Dragging to the end of the timeline's view scrolls it along (2026-12-09). The owner, zoomed in
// on 0.1.4: "if I'm trying to highlight ... it's not moving across the timeline, it's only staying
// in the one section", and had to scroll by hand and Shift+click the clips the box never reached.
// Now a drag that comes near the left or right end of the view (or goes past it) scrolls the
// timeline that way and goes on over what comes into view: the selection box, the playhead in
// the ruler, a clip being moved, In / Out, markers and caption blocks.
// TEST copy (port 3276). A drag sends each move twice (see playhead-test).
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
const [m] = await act('importPaths', { paths: [clip] })
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)

// what is in view: the scroller, the lanes of V1 and V2, the ruler
const view = () =>
  evaluate(`(() => {
    const sc = document.querySelector('.tl-scroll'), r = sc.getBoundingClientRect()
    const names = [...document.querySelectorAll('.track-head .track-name')].map((e) => e.textContent.trim())
    const lane = (n) => { const b = document.querySelectorAll('.lane')[names.indexOf(n)].getBoundingClientRect(); return Math.round(b.top + b.height / 2) }
    const ru = document.querySelector('.tl-ruler').getBoundingClientRect()
    return { from: r.left + 132, to: r.left + sc.clientWidth, scroll: sc.scrollLeft, max: sc.scrollWidth - sc.clientWidth, v1: lane('V1'), v2: lane('V2'), ruler: Math.round(ru.top + ru.height / 2), origin: ru.left }
  })()`)
const zoom = (await whole()).timelineZoom
let v = await view()
const seen = (v.to - v.from) / zoom // seconds of timeline in view
// twelve short clips, spread over about four times what is in view
const step = Math.round((seen / 3) * 30) / 30
const starts = []
for (let k = 0; k < 12; k++) {
  starts.push(Math.round(k * step * 30) / 30)
  await act('insertFromSource', { mediaId: m.id, in: 0, out: 2, at: starts[k], mode: 'overwrite' })
}
let p = await state()
const onV1 = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start)
check(`(twelve clips over ${Math.round(starts[11] + 2)} s; ${Math.round(seen)} s are in view at ${zoom} px a second)`, onV1.length === 12 && starts[11] > seen * 3, `${onV1.length} clips`)
await act('select', [])
await act('seek', 0)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
v = await view()
const xAt = (t, vw) => Math.round(vw.origin + t * zoom)
const hold = (x, y, ms, mods = []) => {
  const move = { type: 'mouseMove', x, y, button: 'left', modifiers: [...mods, 'leftButtonDown'] }
  return input([move, { wait: 90 }, move, { wait: ms }])
}
const press = (x, y) => input([{ type: 'mouseMove', x, y }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { wait: 120 }])
const release = (x, y) => input([{ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, { wait: 200 }])
const inView = (c, vw) => vw.origin + (c.start + c.duration) * zoom > vw.from && vw.origin + c.start * zoom < vw.to

// ================= the selection box =================
// from the empty lane above the second clip, down onto V1 and to the right end of the view
const startT = starts[1] + 1
await press(xAt(startT, v), v.v2)
await hold(v.to - 60, v.v1, 250)
let mid = await view()
let sel = (await whole()).selection
const reachedFirst = onV1.filter((c) => sel.includes(c.id)).length
check('a box dragged across the view, short of its end: the clips it covers are selected and nothing scrolls', mid.scroll === 0 && reachedFirst >= 1 && reachedFirst <= 3, `scroll ${mid.scroll}, ${reachedFirst} clips`)
await hold(v.to - 8, v.v1, 1500)
mid = await view()
sel = (await whole()).selection
const picked = onV1.filter((c) => sel.includes(c.id))
const beyond = picked.filter((c) => !inView(c, v))
check('held at the right end of the view: the timeline scrolls along', mid.scroll > 300, `scrolled ${Math.round(mid.scroll)} px`)
check('and the box reaches clips that were out of view when the drag began', beyond.length >= 1 && picked.length >= reachedFirst + 1 && !sel.includes(onV1[0].id), `${picked.length} selected, ${beyond.length} of them were out of view`)
const box = await evaluate(`(() => { const b = document.querySelector('.marquee'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: Math.round(r.width), left: Math.round(r.left) } })()`)
check('the box itself is as wide as what it has passed over (wider than the view it started in)', !!box && box.w > mid.scroll, JSON.stringify(box))
await shot('edge-select')
// past the end of the view altogether (the mouse over whatever is right of the timeline): faster
const before1 = mid.scroll
await hold(v.to + 60, v.v1, 700)
mid = await view()
check('with the mouse past the end it keeps going', mid.scroll > before1 + 200 || mid.scroll >= mid.max - 1, `${Math.round(before1)} -> ${Math.round(mid.scroll)}`)
// and back to the left end: it scrolls back, the box shrinks again
await hold(v.from + 6, v.v1, 2600)
// (how fast it scrolls depends on how busy the PC is: the test copy runs beside real work. Twice a
// full run failed here with the timeline still on its way back, so the mouse is held until it is there)
for (let i = 0; i < 15 && (await view()).scroll >= before1; i++) await hold(v.from + 6, v.v1, 400)
mid = await view()
sel = (await whole()).selection
check('dragged back to the left end: it scrolls back, and the clips the box no longer covers are let go', mid.scroll < before1 && onV1.filter((c) => sel.includes(c.id)).length < picked.length + 1 && !sel.includes(onV1[11].id), `scroll ${Math.round(mid.scroll)}, ${onV1.filter((c) => sel.includes(c.id)).length} selected`)
await hold(v.to - 8, v.v1, 4000)
await release(v.to - 8, v.v1)
mid = await view()
sel = (await whole()).selection
const kept = onV1.filter((c) => sel.includes(c.id))
check('one drag from the second clip to the end of the edit selects everything from there on', kept.length === 11 && !sel.includes(onV1[0].id) && sel.includes(onV1[11].id), `${kept.length} of 11 selected, scroll ${Math.round(mid.scroll)}`)
check('their linked sound is selected with them', sel.length === 22, `${sel.length}`)
check('and the box is gone', !(await evaluate(`!!document.querySelector('.marquee')`)))
await sleep(400)
const after = await view()
check('the timeline stays where the drag ended (nothing goes on scrolling)', Math.abs(after.scroll - mid.scroll) < 1, `${mid.scroll} -> ${after.scroll}`)

// a click near the edge is still a click
await act('select', [])
// (the test copy is a real window: when the owner's own mouse passes over it during the press, that
// IS a move, and the timeline rightly scrolls. So a press that scrolled is tried once more.)
let stayed = false
for (let i = 0; i < 2 && !stayed; i++) {
  const at = (await view()).scroll
  await input([{ type: 'mouseMove', x: after.to - 10, y: after.v2 }, { type: 'mouseDown', x: after.to - 10, y: after.v2, button: 'left', clickCount: 1 }, { wait: 600 }, { type: 'mouseUp', x: after.to - 10, y: after.v2, button: 'left', clickCount: 1 }, { wait: 200 }])
  stayed = Math.abs((await view()).scroll - at) < 1
  if (!stayed) console.log('(the timeline scrolled during a press without a move: trying once more)')
}
check('a press right at the edge without moving does not scroll', stayed)

// ================= the playhead =================
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
v = await view()
await press(xAt(3, v), v.ruler)
await hold(v.to - 6, v.ruler, 1500)
mid = await view()
let t = (await whole()).playhead
check('the playhead dragged to the right end of the ruler: the timeline scrolls and the playhead goes on past what was in view', mid.scroll > 300 && t > seen, `scroll ${Math.round(mid.scroll)}, playhead ${t.toFixed(2)} s (view was ${seen.toFixed(1)} s)`)
const under = (v.to - 6 - mid.origin) / zoom
check('and it stays under the mouse', Math.abs(t - under) < 0.6, `${t.toFixed(2)} against ${under.toFixed(2)}`)
await hold(v.from + 4, v.ruler, 2500)
await release(v.from + 4, v.ruler)
mid = await view()
t = (await whole()).playhead
check('back to the left end: it scrolls back to the start', mid.scroll < 5 && t < 1, `scroll ${Math.round(mid.scroll)}, playhead ${t.toFixed(2)}`)

// ================= a clip =================
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
v = await view()
const first = onV1[0]
const edit0 = JSON.stringify((await state()).clips)
// (moved up onto V2, which is empty, so it passes over nothing on its way)
await press(xAt(first.start + 1, v), v.v1)
await hold(xAt(first.start + 1, v) + 40, v.v2, 200)
await hold(v.to - 6, v.v2, 1500)
mid = await view()
p = await state()
let now = p.clips.find((c) => c.id === first.id)
check('a clip dragged to the right end: the timeline scrolls and the clip goes with the mouse, past what was in view', mid.scroll > 300 && now.start > seen && now.trackId === 'V2', `scroll ${Math.round(mid.scroll)}, the clip is at ${now.start.toFixed(2)} s on ${now.trackId}`)
const clipUnder = (v.to - 6 - mid.origin) / zoom - 1
check('it is where the mouse holds it', Math.abs(now.start - clipUnder) < 0.8, `${now.start.toFixed(2)} against ${clipUnder.toFixed(2)}`)
await release(v.to - 6, v.v2)
p = await state()
now = p.clips.find((c) => c.id === first.id)
check('let go: it stays there, with its sound', now.start > seen && p.clips.find((c) => c.linkId === now.linkId && c.id !== now.id).start === now.start)
await act('undo')
check('one undo puts it back', JSON.stringify((await state()).clips) === edit0)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
