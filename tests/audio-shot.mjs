// A picture of the sound tools on the real-footage project left by audio-real.mjs (test copy, port 3276).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
let p = (await get('/state')).project
const music = p.clips.find((c) => p.media.find((m) => m.id === c.mediaId)?.name === 'music.wav')
// start the music 6 seconds in, so the picture shows it coming in and dropping under the voice
await act('duck', { ids: [music.id], off: true })
await act('moveClips', { ids: [music.id], by: 6, solo: true })
await act('duck', { ids: [music.id], gap: 0.6 })
await evaluate(`document.querySelector('.recover button:last-child, .banner button:last-child')?.click()`)
await act('select', [music.id])
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(1200)
await evaluate(`(() => { const h = [...document.querySelectorAll('.inspector .insp-section')].find((e) => e.textContent === 'Sound'); let s = h.parentElement; while (s && s.scrollHeight <= s.clientHeight + 4) s = s.parentElement; if (s) s.scrollTop += h.getBoundingClientRect().top - s.getBoundingClientRect().top - 6; return 1 })()`)
await act('seek', 9)
await act('play')
await sleep(900)
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
await act('pause')
fs.renameSync(r.path, `${SCR}/shots/audio-real.png`)
p = (await get('/state')).project
console.log('music keys', p.clips.find((c) => c.id === music.id).keys?.volume?.length, 'start', p.clips.find((c) => c.id === music.id).start)
