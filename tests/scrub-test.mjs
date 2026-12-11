// Scrubbing: while the playhead is dragged along the timeline, the program monitor keeps showing
// a picture (the frame it has, until the next one arrives), never a hole. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim', 'transitions', 'scrub']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/scrub`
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
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const frameAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
const clipB = `${SCR}/transitions/other.mp4`
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])
// a heavier file too, like camera footage: 1080p, a whole picture only every two seconds, so
// fetching a frame takes real work
const heavy = `${OUT}/camera.mp4`
if (!fs.existsSync(heavy)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=1920x1080:rate=30', '-t', '12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '60', '-an', heavy])
// and the worst case: a whole picture only every ten seconds. Frames cannot arrive as fast as a
// hand moves there; what matters is that the picture stays up and the right frame shows on stopping.
const worst = `${OUT}/worst.mp4`
if (!fs.existsSync(worst)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=1920x1080:rate=30', '-t', '12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '300', '-an', worst])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// how bright the middle of the program monitor is right now (0 = black). The middle is copied to a
// small canvas of the test's own and read there: reading the monitor's canvas directly makes the
// browser switch it to a slower kind, which changes how it draws from then on.
const middle = () => evaluate(`(() => { const c = document.querySelector('.viewer-stage canvas'); const t = (window.__probe ||= document.createElement('canvas')); t.width = 60; t.height = 60; const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, c.width / 2 - 30, c.height / 2 - 30, 60, 60, 0, 0, 60, 60); const d = x.getImageData(0, 0, 60, 60).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / ((d.length / 4) * 3) })()`)

for (const [file, label, size, live] of [[clipB, 'an ordinary clip', [640, 360], true], [heavy, 'a 1080p clip like camera footage', [1920, 1080], true], [worst, 'the worst case (a whole picture only every 10 s)', [1920, 1080], false]]) {
  await act('newProject')
  await act('setSettings', { width: size[0], height: size[1], fps: 30 })
  await act('importPaths', { paths: [file] })
  const media = (await get('/state')).project.media[0].id
  await act('insertFromSource', { mediaId: media, in: 0, out: 10, at: 0 })
  await frameAt(1, 'warm') // the first frame is on screen
  // drag the playhead from 1 s to 9 s in 40 steps, about as fast as a hand does, looking at the picture after each
  const seen = []
  for (let i = 1; i <= 40; i++) {
    await act('seek', 1 + (8 * i) / 40)
    await sleep(35)
    seen.push(await middle())
  }
  const dark = seen.filter((v) => v < 6).length
  const different = new Set(seen.map((v) => Math.round(v))).size
  check(`${label}: the picture never drops out while scrubbing`, dark === 0, `${dark} of ${seen.length} looks were black`)
  if (live) check(`${label}: and it changes as the playhead moves`, different >= 5, `${different} different pictures seen along the way`)
  else console.log(`     (${label}: ${different} different picture(s) seen along the way)`)
  // when the hand stops, the frame under the playhead is the right one: the same picture as on a
  // later, unhurried visit to that frame, both straight after the scrub and after jumping away and back
  await sleep(1500)
  const settled = await frameAt(9, 'settled')
  await act('seek', 2)
  const again = await frameAt(9, 'again')
  await sleep(2500)
  const calm = await frameAt(9, 'calm')
  check(`${label}: where it stops, it shows that exact frame`, psnr(settled, calm) > 40 && psnr(again, calm) > 40, `after the scrub ${psnr(settled, calm).toFixed(1)} dB, after jumping away and back ${psnr(again, calm).toFixed(1)} dB (against an unhurried look at the same frame)`)
}
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
