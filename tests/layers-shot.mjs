// A picture of the blend mode and mask controls for the docs (TEST copy, port 3276): a clip with a
// soft ellipse mask and the Screen blend mode over another, the Clip tab scrolled to those sections.
import { FFMPEG } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['shots', 'trim', 'transitions']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const clipA = `${SCR}/trim/clip.mp4`
const clipB = `${SCR}/transitions/other.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [clipB, clipA] })
const media = (await get('/state')).project.media
await act('insertFromSource', { mediaId: media.find((m) => m.name === 'other.mp4').id, in: 2, out: 10, at: 0 })
await act('insertFromSource', { mediaId: media.find((m) => m.name === 'clip.mp4').id, in: 2, out: 10, at: 0, video: 'V2', audio: null, mode: 'overwrite' })
const top = (await get('/state')).project.clips.find((c) => c.trackId === 'V2').id
await act('setMask', { ids: [top], shape: 'ellipse', x: 0.5, y: 0.5, w: 0.55, h: 0.8, feather: 4 })
await act('setBlend', { ids: [top], mode: 'screen' })
await act('select', [top])
await act('seek', 3)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
await evaluate(`(() => { const s = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Blend mode'); const was = s.style.position; s.style.position = 'static'; s.scrollIntoView({ block: 'start' }); s.style.position = was; return 1 })()`)
await evaluate(`(() => { const b = [...document.querySelectorAll('.side .inspector button')].find((x) => x.textContent.trim() === 'Move mask in picture'); b.click(); return 1 })()`)
await sleep(400)
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(r.path, `${SCR}/shots/layers-panel.png`)
console.log('screenshot ->', `${SCR}/shots/layers-panel.png`)
await act('newProject')
