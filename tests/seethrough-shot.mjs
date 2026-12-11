// A picture for the docs (TEST copy, port 3276): a "Lower third" sequence (a shape and two titles,
// nothing else) used as one clip over footage, which shows around it.
import { FFMPEG } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['shots', 'transitions']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
// the group: a soft dark plate, a thin accent line, a name and a line under it
await act('renameSequence', { name: 'Lower third' })
while ((await get('/state')).project.tracks.filter((t) => t.kind === 'video').length < 4) await act('addTrack', { kind: 'video' })
await act('addShape', { style: { type: 'rect', x: 0.06, y: 0.8, w: 0.46, h: 0.2, anchor: 'left', fill: '#101820', fillAlpha: 0.72, radius: 0.25, name: 'Plate' }, time: 0, duration: 5, track: 'V1' })
await act('addShape', { style: { type: 'rect', x: 0.075, y: 0.8, w: 0.008, h: 0.14, anchor: 'left', fill: '#ffb000', name: 'Accent' }, time: 0, duration: 5, track: 'V2' })
await act('addText', { text: 'ALEX RIVERA', time: 0, duration: 5, track: 'V3', style: { size: 7, color: '#ffffff', align: 'left', x: 0.3, y: 0.765, outline: 0, shadow: false } })
await act('addText', { text: 'Workshop tour', time: 0, duration: 5, track: 'V4', style: { size: 4.6, color: '#ffd27a', bold: false, align: 'left', x: 0.262, y: 0.845, outline: 0, shadow: false } })
// the main sequence: footage, and the group over it as one clip
await act('newSequence', { name: 'Main' })
await act('importPaths', { paths: [clipB] })
const footage = (await get('/state')).project.media.find((m) => m.name === 'other.mp4').id
await act('insertFromSource', { mediaId: footage, in: 2, out: 9, at: 0 })
const r = await act('nestSequence', { sequence: 'Lower third', time: 1, track: 'V2' })
const nest = (await get('/state')).project.clips.find((c) => r.ids.includes(c.id) && c.trackId === 'V2').id
await act('select', [nest])
await act('seek', 3)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(600)
const shot = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(shot.path, `${SCR}/shots/seethrough-doc.png`)
console.log('screenshot ->', `${SCR}/shots/seethrough-doc.png`)
// and what the export of that moment looks like, to compare by eye
const out = `${SCR}/shots/seethrough-doc.mp4`
await act('exportTo', { path: out })
execFileSync(FFMPEG, ['-y', '-v', 'error', '-ss', '3', '-i', out, '-frames:v', '1', `${SCR}/shots/seethrough-doc-export.png`])
console.log('export frame ->', `${SCR}/shots/seethrough-doc-export.png`)
await act('newProject')
