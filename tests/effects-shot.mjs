// A picture of the effects controls for the docs (TEST copy, port 3276): a graded, slightly blurred
// clip with an adjustment layer over the second half, and the Clip tab scrolled to Color / Effects.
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
const clipB = `${SCR}/transitions/other.mp4`
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [clipB] })
const media = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: media, in: 2, out: 10, at: 0 })
const pic = (await get('/state')).project.clips.find((c) => c.trackId === 'V1').id
await act('setClipColor', { ids: [pic], color: { temperature: 0.35, exposure: 0.3, gamma: 1.15, blacks: 0.06, contrast: 1.1 } })
await act('setEffects', { ids: [pic], blur: 0.6, sharpen: 0.3 })
await act('addAdjustment', { time: 4, duration: 4, look: 'Black & white' })
await act('select', [pic])
await act('seek', 3)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
// scroll the Clip tab so the Color section is at the top
await evaluate(`(() => { const s = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Color'); const was = s.style.position; s.style.position = 'static'; s.scrollIntoView({ block: 'start' }); s.style.position = was; return 1 })()`)
await sleep(400)
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(r.path, `${SCR}/shots/effects-panel.png`)
console.log('screenshot ->', `${SCR}/shots/effects-panel.png`)
await act('newProject')
