// A picture of the snap line while a clip is held on a cut (test copy, port 3276).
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
const input = (events) => post('/input', { events })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) { console.log('no test clip yet: run trim-test first'); process.exit(0) }
await evaluate(`(window.confirm = () => true, 1)`)
await evaluate(`[...document.querySelectorAll('.banner button')].find((b) => b.textContent === 'Discard')?.click()`)
await act('newProject')
await act('setSnap', true)
await act('importPaths', { paths: [clip] })
const id = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: id, in: 2, out: 5, at: 0 })
await act('insertFromSource', { mediaId: id, in: 6, out: 10, at: 3 })
await act('insertFromSource', { mediaId: id, in: 12, out: 14, at: 9 })
await act('seek', 0)
await act('select', [])
await sleep(400)
const rect = await evaluate(`(() => { const els = [...document.querySelectorAll('.lane.video .clip')].sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left)); const b = els[2].getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, z: parseFloat(els[0].style.width) / 3 } })()`)
const x0 = Math.round(rect.x + rect.w / 2)
const y = Math.round(rect.y + rect.h / 2)
const dx = -Math.round(rect.z * 2) + 5
await input([{ type: 'mouseMove', x: x0, y }, { type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1 }, ...[0.3, 0.6, 1].map((k) => ({ type: 'mouseMove', x: Math.round(x0 + dx * k), y })), { wait: 200 }])
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(r.path, `${SCR}/shots/snap-line.png`)
await input([{ type: 'mouseUp', x: x0 + dx, y, button: 'left', clickCount: 1 }])
await act('undo')
console.log('ok', `${SCR}/shots/snap-line.png`)
