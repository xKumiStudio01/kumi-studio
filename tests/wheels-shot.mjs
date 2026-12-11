// A picture of the color wheels for the docs (TEST copy, port 3276): a grey ramp over color bars
// with teal shadows and orange highlights, and the Clip tab scrolled to the wheels.
import { FFMPEG } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['shots', 'wheels']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
// black to white from left to right, with color bars under it
const pic = `${SCR}/wheels/ramp.png`
if (!fs.existsSync(pic))
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', "color=c=black:s=640x230,format=rgb24,geq=r='X*255/639':g='X*255/639':b='X*255/639'", '-f', 'lavfi', '-i', 'smptebars=s=640x130', '-filter_complex', '[1:v]format=rgb24[b];[0:v][b]vstack', '-frames:v', '1', pic])
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [pic] })
const media = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: media, in: 0, out: 6, at: 0 })
await act('setSettings', { width: 640, height: 360, fps: 30 })
const clip = (await get('/state')).project.clips.find((c) => c.trackId === 'V1').id
await act('setClipColor', { ids: [clip], color: { contrast: 1.08, wheels: { shadows: { hue: 'teal', amount: 0.55 }, highlights: { hue: 'orange', amount: 0.45 } } } })
await act('select', [clip])
await act('seek', 2)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
await evaluate(`(document.querySelector('.wheels')?.scrollIntoView({ block: 'center' }), 1)`)
// (a "kept unsaved work" line left by an earlier test would only distract in the picture: out of sight, not answered)
await evaluate(`(document.querySelectorAll('.banner').forEach((b) => (b.style.display = 'none')), 1)`)
await evaluate(`window.__vedit.frame(2, 64).then(() => 1)`)
await sleep(500)
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(r.path, `${SCR}/shots/wheels-panel.png`)
console.log('screenshot ->', `${SCR}/shots/wheels-panel.png`)
await act('newProject')
