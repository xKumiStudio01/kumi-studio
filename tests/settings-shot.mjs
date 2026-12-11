// A picture of the preset settings in the Clip tab (test copy on port 3276).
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
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1920, height: 1080, fps: 30 })
const id = await act('addText', { motion: 'Stomp', time: 0, duration: 4 })
await act('setMotion', { ids: [id], speed: 1.5, out: true, set: { gap: 6 } })
await act('select', [id])
await act('seek', 0.45)
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const where = await evaluate(`(() => { const row = [...document.querySelectorAll('.inspector .slider')].find((r) => r.querySelector('span').textContent === 'Speed'); let p = row.parentElement; while (p && p.scrollHeight <= p.clientHeight + 4) p = p.parentElement; if (!p) return 'no scroller'; p.scrollTop += row.getBoundingClientRect().top - p.getBoundingClientRect().top - 150; return p.className + ' ' + p.scrollTop })()`)
console.log('scrolled:', where)
await sleep(300)
const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
fs.renameSync(r.path, `${SCR}/shots/settings-open.png`)
console.log('ok')
