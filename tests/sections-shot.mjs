// Pictures of the Clip tab and the Sound side, to check how the section titles look (test copy, port 3276).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) { console.log('no test clip yet: run trim-test first'); process.exit(0) }
const shot = async (name) => {
  const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
  fs.renameSync(r.path, `${SCR}/shots/${name}.png`)
  console.log('screenshot ->', `${SCR}/shots/${name}.png`)
}
await evaluate(`(window.confirm = () => true, 1)`)
await evaluate(`[...document.querySelectorAll('.banner button')].find((b) => b.textContent === 'Discard')?.click()`)
await act('newProject')
await act('importPaths', { paths: [clip] })
const id = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: id, in: 2, out: 6, at: 0 })
await act('insertFromSource', { mediaId: id, in: 8, out: 12, at: 4 })
const p = (await get('/state')).project
const v = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start)[1]
const a = p.clips.filter((c) => c.trackId === 'A1').sort((x, y) => x.start - y.start)[1]
await act('setTransition', { ids: [v.id], kind: 'wipe', duration: 1 })
await act('select', [v.id, a.id])
await act('seek', 5)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent === 'Sound').click()`)
await sleep(1500)
await shot('sections-top')
// scrolled part-way: the title of the section you are in stays at the top
await evaluate(`(() => { const el = document.querySelector('.side .inspector'); el.scrollTop = 520; return el.scrollTop })()`)
await sleep(300)
await shot('sections-scrolled')
const titles = await evaluate(`[...document.querySelectorAll('.insp-section')].map((e) => e.textContent + ' ' + getComputedStyle(e).fontSize)`)
console.log(titles.join(' | '))
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.startsWith('AI')).click()`)
await act('newProject')
