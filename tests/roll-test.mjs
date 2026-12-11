// Counter Roll with words instead of numbers (test copy on port 3276).
import { FFMPEG } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/roll`
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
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
const psnrOf = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const frameAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=960&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps: 30 })

// the user's title: three lines of words, no number
const id = await act('addText', { text: 'BIG\nNEWS\nTODAY', motion: 'Counter Roll', time: 0, duration: 5 })
const a = await frameAt(0.4, 'words-04')
const b = await frameAt(0.8, 'words-08')
const end = await frameAt(3, 'words-3')
const end2 = await frameAt(4.5, 'words-45')
check('with words, the letters roll', psnrOf(a.file, b.file) < 32 && psnrOf(b.file, end.file) < 32, `${psnrOf(a.file, b.file).toFixed(1)} dB between 0.4 s and 0.8 s`)
check('and then hold still', psnrOf(end.file, end2.file) > 45)
// what it lands on: the same as a still title would be, so compare with the settled look of plain digits is not possible;
// instead the export must match the preview through the roll
const mp4 = `${OUT}/words.mp4`
await act('exportTo', { path: mp4, range: { start: 0, end: 5 } })
let worst = 99
for (const T of [0.4, 0.8, 1.2, 3]) {
  const pv = await frameAt(T, 'pv')
  const ex = `${OUT}/ex-${T}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * 30)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', ex])
  worst = Math.min(worst, psnrOf(pv.file, ex))
}
check('the export shows the same roll', worst > 32, `${worst.toFixed(1)} dB`)

// a number still rolls only its digits, and a long sentence finishes in good time
const n = await act('addText', { text: 'EST.\n1959', motion: 'Counter Roll', time: 6, duration: 4 })
const n1 = await frameAt(6.4, 'num-04')
const n2 = await frameAt(9, 'num-3')
check('a number still rolls', psnrOf(n1.file, n2.file) < 32)
const long = await act('addText', { text: 'THE BEST DEAL IN TOWN TODAY', motion: 'Counter Roll', time: 11, duration: 5 })
const l1 = await frameAt(11 + 2.6, 'long-26')
const l2 = await frameAt(11 + 4.5, 'long-45')
check('a long line has landed by 2.6 seconds', psnrOf(l1.file, l2.file) > 45, `${psnrOf(l1.file, l2.file).toFixed(1)} dB`)
console.log(JSON.stringify({ id, n, long }))
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
