// Speed ramps: a clip whose speed changes along it. The test clip is a white bar that crosses the
// picture every two seconds, so where the bar is says exactly which moment of the file is showing:
// the preview and the export are checked against the maths, and against each other. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'ramp']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/ramp`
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
const fps = 30
const SWEEP = 2 // the bar crosses the picture once in this many seconds of the file
// the moment of the file a picture shows, within one crossing (0..2 s), read off where the bar is
const fileTime = (file) => {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=iw:ih*0.2:0:ih*0.4,scale=640:1:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20 })
  const b = r.stdout
  let sum = 0
  let weight = 0
  for (let i = 0; i < b.length; i++) {
    const v = b[i] > 70 ? b[i] : 0
    sum += v * (i + 0.5)
    weight += v
  }
  return weight ? ((sum / weight - 20) / 300) % SWEEP : NaN
}
// how far apart two moments of the file are, in frames, allowing for the bar starting over
const apart = (a, b) => {
  let d = Math.abs(a - b) % SWEEP
  if (d > SWEEP / 2) d = SWEEP - d
  return d * fps
}
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, time: f.time }
}
const exportedFrame = (mp4, n, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${n})',scale=640:360`, '-frames:v', '1', to])
  return to
}
// At each time: how many frames the preview and the export are from the moment of the file that
// should be showing (`want`: timeline time -> file time), and from each other. The worst of each.
const follow = async (label, times, want, range) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', range ? { path: mp4, range } : { path: mp4 })
  let pv = 0
  let ex = 0
  let both = 0
  for (const T of times) {
    const p = await previewAt(T, `${label}-pv`)
    const a = fileTime(p.file)
    const b = fileTime(exportedFrame(mp4, Math.round((p.time - (range ? range.start : 0)) * fps), `${label}-ex`))
    const w = want(p.time)
    pv = Math.max(pv, apart(a, w))
    ex = Math.max(ex, apart(b, w))
    both = Math.max(both, apart(a, b))
  }
  return { pv, ex, both, mp4, text: `preview within ${pv.toFixed(1)} frames of the right moment, export within ${ex.toFixed(1)}, the two within ${both.toFixed(1)} of each other` }
}
const loud = (file, from, len) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
const lengthOf = (file, stream) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-map', `0:${stream}`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = [...r.stderr.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop()
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN
}

const clip = `${OUT}/sweep.mp4`
// (the bar is laid over the black picture with a place that depends on the time: 300 pixels a second, starting over every 2 s)
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', "color=c=black:s=640x360:r=30:d=40[bg];color=c=white:s=40x360:r=30:d=40[bar];[bg][bar]overlay=x='mod(t,2)*300':y=0", '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('showCurves', false)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clip] })
let p = await state()
const IN = 2
await act('insertFromSource', { mediaId: p.media[0].id, in: IN, out: 10, at: 0 }) // eight seconds of the file, from its second 2
p = await state()
const pic = p.clips.find((c) => c.trackId === 'V1').id
const snd = p.clips.find((c) => c.trackId === 'A1').id
const clipNow = async (id = pic) => (await state()).clips.find((c) => c.id === id)

// ---- the yardstick: an even speed ----
let f = await follow('even', [1, 2.5, 4.7, 7], (T) => IN + T)
check('at an even speed the bar is where the maths says, in the preview and in the export', f.pv < 1.2 && f.ex < 1.2 && f.both < 0.6, f.text)

// ---- an even change of speed: 100% until 2 s, down to 40% by 4 s, then 40% ----
let r = await act('setSpeedRamp', { ids: [pic], points: [{ time: 2, speed: 1 }, { time: 4, speed: 0.4 }] })
let c = await clipNow()
const down = (T) => IN + (T <= 2 ? T : T <= 4 ? 2 + (T - 2) - 0.15 * (T - 2) * (T - 2) : 3.4 + 0.4 * (T - 4))
check('a speed ramp is two keyframes on "speed"; the clip keeps its length', r.points === 2 && c.keys.speed.length === 2 && c.duration === 8 && c.keys.speed[0].v === 1 && c.keys.speed[1].v === 0.4, JSON.stringify(c.keys.speed))
check('its own sound gets the same ramp', JSON.stringify((await clipNow(snd)).keys?.speed) === JSON.stringify(c.keys.speed))
f = await follow('down', [1, 2, 2.5, 3, 3.5, 3.9, 4, 5, 7.5], down)
check('slowing down: the right moment of the file shows all the way through', f.pv < 1.2 && f.ex < 1.2 && f.both < 0.6, f.text)
// every frame of the ramp, one after the other
f = await follow('down-run', Array.from({ length: 16 }, (_, i) => (66 + i * 3) / fps), down)
check('sixteen frames through the ramp: preview and export on the same frame every time', f.both < 0.6 && f.ex < 1.2, f.text)
// the sound: as long as the picture, there all the way, and (a 440 Hz tone at 40% speed keeps its pitch) not silent in the slow part
const sv = lengthOf(f.mp4, 'v')
const sa = lengthOf(f.mp4, 'a')
check('the exported sound is as long as the picture and plays through the slow part', Math.abs(sv - 8) < 0.1 && Math.abs(sa - 8) < 0.1 && loud(f.mp4, 5, 2) > -30 && loud(f.mp4, 2.2, 1.6) > -30, `picture ${sv.toFixed(2)} s, sound ${sa.toFixed(2)} s, slow part at ${loud(f.mp4, 5, 2).toFixed(1)} dB`)
// only a part of the timeline, starting inside the ramp
f = await follow('down-range', [2.8, 3.4, 4.5], down, { start: 2.6, end: 5 })
check('exporting only a part that starts inside the ramp', f.pv < 1.2 && f.ex < 1.2 && f.both < 0.6, f.text)

// ---- eased, and faster ----
await act('setSpeedRamp', { ids: [pic], points: [{ time: 1, speed: 1 }, { time: 3, speed: 2.5 }], ease: 'inout' })
// (worked out here by adding the speed up in small steps: the ease is u*u*(3-2u))
const upSpeed = (T) => (T <= 1 ? 1 : T >= 3 ? 2.5 : 1 + 1.5 * (((T - 1) / 2) ** 2 * (3 - 2 * ((T - 1) / 2))))
const up = (T) => {
  let s = 0
  const step = 0.0005
  for (let x = 0; x < T - 1e-9; x += step) s += upSpeed(x + step / 2) * Math.min(step, T - x)
  return IN + s
}
f = await follow('up', [0.5, 1.5, 2, 2.5, 3, 4, 5.5], up)
check('speeding up with an ease in and out', f.pv < 1.5 && f.ex < 1.5 && f.both < 0.6, f.text)
c = await clipNow()
check('replacing a ramp leaves only the new one', c.keys.speed.length === 2 && c.keys.speed[0].ease === 'inout' && c.keys.speed[1].v === 2.5)

// ---- it survives the edits ----
await act('setSpeedRamp', { ids: [pic], points: [{ time: 2, speed: 1 }, { time: 4, speed: 0.4 }] })
await act('select', [pic])
await act('seek', 3)
await act('split') // right in the middle of the ramp
p = await state()
const parts = p.clips.filter((x) => x.trackId === 'V1').sort((a, b) => a.start - b.start)
f = await follow('split', [2.5, 2.95, 3.05, 3.5, 5], down)
check('a split in the middle of a ramp: both halves go on as if nothing happened', parts.length === 2 && f.pv < 1.2 && f.ex < 1.2 && f.both < 0.6, f.text)
await act('undo')
await act('trimClip', { id: pic, edge: 'start', by: 2.5 }) // the clip now starts inside the ramp
c = await clipNow()
f = await follow('trimmed', [2.6, 3, 3.9, 5], down)
check('trimming the start into the ramp keeps every moment where it was', Math.abs(c.start - 2.5) < 0.01 && Math.abs(c.in - (down(2.5))) < 0.02 && f.pv < 1.2 && f.ex < 1.2 && f.both < 0.6, `${f.text}; in ${c.in.toFixed(3)}`)
await act('undo')
// how far the end can be dragged: until the file (40 s) runs out, at the speed the clip has by then
await act('trimClip', { id: pic, edge: 'end', by: 500 })
c = await clipNow()
// 3.4 s of file by second 4, then 0.4 s of file per second: (40 - 2 - 3.4) / 0.4 more seconds
const longest = 4 + (40 - IN - 3.4) / 0.4
check('the end can be dragged out until the file runs out, and no further', Math.abs(c.duration - longest) < 0.1, `${c.duration.toFixed(2)} s (the maths says ${longest.toFixed(2)})`)
await act('undo')

// ---- with other things going on ----
await act('setTransform', { ids: [pic], scale: 0.8 })
await act('setMask', { ids: [pic], shape: 'rect', x: 0.5, y: 0.5, w: 1, h: 0.6 })
await act('animate', { ids: [pic], prop: 'opacity', from: 1, to: 0.6, start: 1, end: 6 })
f = await follow('dressed', [1.5, 3, 3.5, 6], down)
// (sized down, the bar is not where the maths above expects it, so here only the preview and the export are compared)
check('a ramped clip that is also sized, masked and fading: preview and export on the same frame', f.both < 0.6, `the two within ${f.both.toFixed(1)} frames of each other`)
await act('setMask', { ids: [pic], off: true })
await act('clearKeyframes', { ids: [pic], prop: 'opacity' })
await act('setTransform', { ids: [pic], reset: true })

// ---- back to an even speed ----
r = await act('setSpeed', { ids: [pic], speed: 2, ripple: true })
c = await clipNow()
check('setting an even speed replaces the ramp (and the clip gets the length that speed gives)', !c.keys?.speed && c.speed === 2 && !(await clipNow(snd)).keys?.speed, `${c.duration.toFixed(2)} s long at 200%`)
await act('undo')
let msg = ''
try { await act('setSpeedRamp', { ids: [pic], points: [{ time: 1 }] }) } catch (e) { msg = String(e.message) }
check('a point without a speed says what it needs', /"speed"/.test(msg), msg)
const title = await act('addText', { text: 'T', time: 0, duration: 2 })
msg = ''
try { await act('setSpeedRamp', { ids: [title], points: [{ time: 0, speed: 1 }, { time: 1, speed: 2 }] }) } catch (e) { msg = String(e.message) }
check('a title has no speed, and says so', /Only video and sound clips have a speed/.test(msg))
await act('select', [title])
await act('delete')

// ---- in the window ----
await act('clearKeyframes', { ids: [pic], prop: 'speed' })
await act('select', [pic])
await act('seek', 4)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const press = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('.side .inspector button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return 0; b.click(); return 1 })()`)
check('the Speed section has ramps ready to use', !!(await press('Slow in the middle')))
await sleep(250)
c = await clipNow()
check('"Slow in the middle" sets four points: normal, slow, slow, normal', c.keys?.speed?.length === 4 && c.keys.speed[1].v === 0.4 && c.keys.speed[2].v === 0.4 && c.keys.speed[0].v === 1 && c.keys.speed[0].ease === 'inout' && c.duration === 8, JSON.stringify(c.keys?.speed))
const side = await evaluate(`document.querySelector('.side .inspector').textContent`)
check('the Clip tab says the speed changes, and what it is at the playhead', /40% here/.test(side) && /Even speed again/.test(side))
check('the clip is marked on the timeline', /speed ramp/.test(await evaluate(`[...document.querySelectorAll('.timeline .clip.t-video .clip-name')].map((e) => e.textContent).join('|')`)))
await act('showCurves', true)
await sleep(300)
const lines = await evaluate(`[...document.querySelectorAll('.curve-editor .curve-prop')].map((e) => e.textContent)`)
check('the Curves panel shows the speed as a line with its four points', lines.some((t) => /^Speed/.test(t)) && (await evaluate(`document.querySelectorAll('.curve-editor .curve-point').length`)) === 4, lines.join(' | '))
await shot('ramp')
// dragging a point of the speed line changes the ramp for the picture and its sound together
await evaluate(`(() => { const el = [...document.querySelectorAll('.curve-editor .curve-line.front .curve-point')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[1]; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const ev = (type, X, Y, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: X, clientY: Y, button: 0 })); ev('mousedown', x, y, el); ev('mousemove', x, y + 15, window); ev('mousemove', x, y + 30, window); ev('mouseup', x, y + 30, window); return 1 })()`)
await sleep(250)
c = await clipNow()
check('dragging a point of the speed line down makes that part slower, for the picture and its sound', c.keys.speed[1].v < 0.4 && c.keys.speed[1].v >= 0.1 && JSON.stringify((await clipNow(snd)).keys.speed) === JSON.stringify(c.keys.speed), `now ${Math.round(c.keys.speed[1].v * 100)}%`)
await act('showCurves', false)
await press('Even speed again')
await sleep(250)
c = await clipNow()
check('"Even speed again" takes the ramp off both', !c.keys?.speed && !(await clipNow(snd)).keys?.speed)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
