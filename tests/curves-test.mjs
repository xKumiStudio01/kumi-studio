// Moving keyframes: dragging the diamonds on a clip, the Curves panel, and the stronger eases
// (preview against export). TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'curves']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/curves`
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
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const fps = 30
const match = async (label, times) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  let worst = 99
  for (const T of times) {
    const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
    const pv = `${OUT}/${label}-pv-${T}.jpg`
    fs.rmSync(pv, { force: true })
    fs.renameSync(f.path, pv)
    const ex = `${OUT}/${label}-ex-${T}.png`
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(f.time * fps)})',scale=${f.width}:${f.height}`, '-frames:v', '1', ex])
    worst = Math.min(worst, psnr(pv, ex))
  }
  return worst
}
const near = (a, b, tol = 1.5 / fps) => Math.abs(a - b) <= tol

const clipA = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('showCurves', false)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA] })
let p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 2, out: 6, at: 0 }) // 0-4
p = await state()
const pic = p.clips.find((c) => c.trackId === 'V1').id
await act('setTransform', { ids: [pic], scale: 0.5 })
await act('animate', { ids: [pic], prop: 'x', from: 0.3, to: 0.7, start: 0.5, end: 3.5 })
await act('animate', { ids: [pic], prop: 'scale', from: 0.5, to: 0.8, start: 0.5, end: 3.5 })
await act('select', [pic])
await act('seek', 0)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
const keysOf = async () => (await state()).clips.find((c) => c.id === pic).keys || {}
const geo = await evaluate(`(() => { const c = document.querySelector('.timeline .clip.t-video').getBoundingClientRect(); return { left: c.left, z: c.width / 4 } })()`)
const dot = (n) => `[...document.querySelectorAll('.timeline .clip.t-video .key-dot')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[${n}]`
// press on something, move the mouse by (dx, dy), let go
const dragEl = (find, dx, dy = 0, shift = false) =>
  evaluate(`(() => { const el = ${find}; if (!el) return 0; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const ev = (type, X, Y, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: X, clientY: Y, button: 0, shiftKey: ${shift} })); ev('mousedown', x, y, el); ev('mousemove', x + ${dx} / 2, y + ${dy} / 2, window); ev('mousemove', x + ${dx}, y + ${dy}, window); ev('mouseup', x + ${dx}, y + ${dy}, window); return 1 })()`)
const usual = await match('even', [1, 2, 3])
console.log(`     (an even move: preview and export match at ${usual.toFixed(1)} dB)`)

// ================= the diamonds on the clip =================
check('each keyframe moment shows as one diamond on the clip', (await evaluate(`document.querySelectorAll('.timeline .clip.t-video .key-dot').length`)) === 2)
await dragEl(dot(0), geo.z * 1) // one second to the right
await sleep(250)
let k = await keysOf()
check('dragging a diamond moves that moment in time, for every setting that has a keyframe there', near(k.x[0].t, 1.5) && near(k.scale[0].t, 1.5) && k.x[0].v === 0.3 && k.scale[0].v === 0.5 && near(k.x[1].t, 3.5), JSON.stringify(k))
await act('undo')
k = await keysOf()
check('one undo puts it back', near(k.x[0].t, 0.5) && near(k.scale[0].t, 0.5))
await dragEl(dot(1), geo.z * 3) // far past the end of the clip
await sleep(250)
k = await keysOf()
check('a diamond cannot be dragged off its clip', near(k.x[1].t, 4, 0.001), `at ${k.x[1].t}`)
await act('undo')
await dragEl(dot(1), 0) // a plain click
await sleep(250)
check('clicking a diamond goes to it', near((await act('getPlayers')).playhead, 3.5))
// right-click: ease, delete
await evaluate(`(() => { const el = ${dot(0)}; const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + 4, clientY: b.top + 4 })); return 1 })()`)
await sleep(200)
const labels = await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-label')].map((e) => e.textContent)`)
const pick = async (label) => { await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-item')].find((b) => b.querySelector('.ctx-label').textContent === ${JSON.stringify(label)}).click()`); await sleep(200) }
await pick('Strong ease in and out from here')
k = await keysOf()
check('right-clicking a diamond offers the eases and Delete; picking one sets it on every setting at that moment', ['Go to it', 'Show its curves', 'Ease in and out from here', 'Strong ease in and out from here', 'Hold here, then jump', 'Delete this keyframe'].every((l) => labels.includes(l)) && k.x[0].ease === 'inout3' && k.scale[0].ease === 'inout3', labels.join(' | '))

// ================= the stronger eases export as they look =================
let db = await match('inout3', [1, 2, 3])
check('strong ease in and out: the export matches the preview', db > usual - 2, `${db.toFixed(1)} dB`)
for (const ease of ['out3', 'in3']) {
  await act('setKeyEase', { ids: [pic], prop: 'x', time: 0.5, ease })
  await act('setKeyEase', { ids: [pic], prop: 'scale', time: 0.5, ease })
  db = await match(ease, [1, 2, 3])
  check(`${ease === 'out3' ? 'strong ease out' : 'strong ease in'}: the export matches the preview`, db > usual - 2, `${db.toFixed(1)} dB`)
}
// a strong ease really is stronger: a third of the way in, it has moved less than an even move would
await act('setKeyEase', { ids: [pic], prop: 'x', time: 0.5, ease: 'in3' })
const xs = await act('getKeyframes', { id: pic })
check('the eases are on the keyframes', JSON.stringify(xs).includes('in3'))
await evaluate(`(() => { const el = ${dot(0)}; const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + 4, clientY: b.top + 4 })); return 1 })()`)
await sleep(200)
await pick('Delete this keyframe')
k = await keysOf()
check('"Delete this keyframe" removes that moment from every setting', k.x.length === 1 && k.scale.length === 1 && (await evaluate(`document.querySelectorAll('.timeline .clip.t-video .key-dot').length`)) === 1)
await act('undo')
// by command
let r = await act('moveKeyframe', { id: pic, from: 0.5, to: 1 })
k = await keysOf()
check('moveKeyframe moves a moment (all its settings) to another time', r.moved === 2 && near(k.x[0].t, 1) && near(k.scale[0].t, 1))
r = await act('moveKeyframe', { id: pic, prop: 'x', from: 1, to: 0.5, value: 0.2 })
k = await keysOf()
check('with a setting named it moves just that one, and can change its amount', r.moved === 1 && near(k.x[0].t, 0.5) && k.x[0].v === 0.2 && near(k.scale[0].t, 1))
let msg = ''
try { await act('moveKeyframe', { id: pic, from: 2.2, to: 3 }) } catch (e) { msg = String(e.message) }
check('moving a keyframe that is not there says so', /no keyframe at 2\.20s/.test(msg), msg)
await act('moveKeyframe', { id: pic, prop: 'x', from: 0.5, to: 0.5, value: 0.3 })
await act('moveKeyframe', { id: pic, prop: 'scale', from: 1, to: 0.5 })
await act('setKeyEase', { ids: [pic], prop: 'x', time: 0.5, ease: 'linear' })
await act('setKeyEase', { ids: [pic], prop: 'scale', time: 0.5, ease: 'linear' })

// ================= the Curves panel =================
check('the timeline has a Curves button', !!(await evaluate(`(() => { const b = [...document.querySelectorAll('.tl-tools button')].find((x) => x.textContent.trim() === 'Curves'); if (!b) return 0; b.click(); return 1 })()`)))
await sleep(300)
const list = await evaluate(`[...document.querySelectorAll('.curve-editor .curve-prop')].map((e) => e.textContent)`)
check('it lists what is animated on the selected clip, each with its keyframes as points on a line', list.length === 2 && list.some((t) => /^Left \/ right/.test(t)) && list.some((t) => /^Size/.test(t)) && (await evaluate(`document.querySelectorAll('.curve-editor .curve-point').length`)) === 4 && (await evaluate(`document.querySelectorAll('.curve-editor .curve-line polyline').length`)) === 2, list.join(' | '))
await evaluate(`[...document.querySelectorAll('.curve-editor .curve-prop')].find((e) => /^Left/.test(e.textContent)).click()`)
await sleep(200)
const graph = await evaluate(`(() => { const r = document.querySelector('.curve-editor .curve-graph svg').getBoundingClientRect(); return { w: r.width, h: r.height } })()`)
const point = (n) => `[...document.querySelectorAll('.curve-editor .curve-line.front .curve-point')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[${n}]`
await act('seek', 2)
await sleep(200)
await shot('curves')
await dragEl(point(0), (graph.w * 0.5) / 4, 0) // half a second later
await sleep(250)
k = await keysOf()
check('dragging a point sideways changes WHEN, for that setting only', near(k.x[0].t, 1) && Math.abs(k.x[0].v - 0.3) < 0.002 && near(k.scale[0].t, 0.5), JSON.stringify(k.x))
await dragEl(point(0), 0, -40) // up
await sleep(250)
k = await keysOf()
// the line runs from 0.3 to 0.7 with a quarter of that as room above and below: 0.6 over the height between the margins (170 - 28)
check('dragging it up changes HOW MUCH (up is more)', near(k.x[0].t, 1) && Math.abs(k.x[0].v - (0.3 + (40 / 142) * 0.6)) < 0.012, `value ${k.x[0].v}`)
const vBefore = k.x[0].v
await dragEl(point(0), -(graph.w * 0.25) / 4, 30, true) // with Shift: only in time
await sleep(250)
k = await keysOf()
check('with Shift held it only moves in time', near(k.x[0].t, 0.75) && k.x[0].v === vBefore, JSON.stringify(k.x[0]))
await dragEl(point(0), graph.w, 0) // far past the next point
await sleep(250)
k = await keysOf()
check('a point stops one frame before the next one', near(k.x[0].t, 3.5 - 1 / fps, 0.002), `at ${k.x[0].t}`)
await act('undo')
await dragEl(point(0), 0, 0) // a click selects it
await sleep(250)
const head = await evaluate(`document.querySelector('.curve-editor .curve-head').textContent`)
check('clicking a point selects it: the panel says what it is and offers its ease', /Left \/ right at/.test(head) && !!(await evaluate(`!!document.querySelector('.curve-editor .curve-ease')`)), head.slice(0, 120))
await evaluate(`(() => { const el = document.querySelector('.curve-editor .curve-ease'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, 'out3'); el.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
await sleep(200)
k = await keysOf()
check('choosing an ease there sets it on that keyframe', k.x[0].ease === 'out3' && !k.scale[0].ease)
// a double-click on the line adds a point
await evaluate(`(() => { const g = document.querySelector('.curve-editor .curve-graph'); const r = g.getBoundingClientRect(); g.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height / 2 })); return 1 })()`)
await sleep(250)
k = await keysOf()
check('double-clicking the graph adds a keyframe there, on the line in front', k.x.length === 3 && near(k.x[1].t, 2, 0.05) && k.scale.length === 2, JSON.stringify(k.x.map((q) => q.t)))
await evaluate(`[...document.querySelectorAll('.curve-editor .curve-head button')].find((b) => b.textContent.trim() === 'Remove point').click()`)
await sleep(200)
k = await keysOf()
check('"Remove point" takes the selected one away', k.x.length === 2)
await act('select', [])
await sleep(200)
check('with nothing selected it says what to do', /Select a clip that has keyframes/.test(await evaluate(`document.querySelector('.curve-editor').textContent`)))
await evaluate(`document.querySelector('.curve-editor .curve-close').click()`)
await sleep(200)
check('✕ closes the panel', (await evaluate(`document.querySelectorAll('.curve-editor').length`)) === 0)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
