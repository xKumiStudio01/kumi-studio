// How the editor starts: a project file named on the command line is opened (that is what a drop
// of a .vedit file onto the program does), and a second start hands over to the editor that is
// already open instead of opening another one (one editor per data folder).
// Runs against the TEST copy (port 3276). It starts and stops that copy itself (never the user's editor).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
fs.mkdirSync(`${SCR}/start`, { recursive: true })
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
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
const same = (a, b) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
const ENV = { ...process.env, VEDIT_TEST: '1', VEDIT_PORT: '3276' }
const packaged = process.env.VEDIT_TEST_APP // (the packaged copy, see run.mjs)
const launch = (files, opts) =>
  packaged ? spawn(packaged, files, { cwd: path.dirname(packaged), env: ENV, ...opts }) : spawn(`${ROOT}/node_modules/electron/dist/electron.exe`, ['.', ...files], { cwd: ROOT, env: ENV, ...opts })
let first = null
async function start(files = []) {
  first = launch(files, { detached: true, stdio: 'ignore' })
  first.unref()
  fs.writeFileSync(`${SCR}/test-pid.txt`, String(first.pid))
  await sleep(1500)
  for (let i = 0; i < 40; i++) {
    try {
      await get('/usage')
      break
    } catch {
      await sleep(500)
    }
  }
  await evaluate(`(window.confirm = () => true, 1)`)
}
const stop = async () => {
  try {
    process.kill(first.pid)
  } catch {
    /* gone */
  }
  await sleep(1200)
}
// a second start: resolves with true when that process ended by itself within the time given
const second = (files, ms = 15000, env = null) =>
  new Promise((resolve) => {
    const p = launch(files, { stdio: 'ignore', ...(env ? { env } : {}) })
    const t = setTimeout(() => {
      try {
        p.kill()
      } catch {
        /* gone */
      }
      resolve(false)
    }, ms)
    p.on('exit', () => {
      clearTimeout(t)
      resolve(true)
    })
  })
const fileOpen = async () => (await get('/state')).file
const until = async (test, ms = 8000) => {
  for (let t = 0; t < ms; t += 250) {
    if (await test()) return true
    await sleep(250)
  }
  return false
}

// two small projects to open
const A = `${SCR}/start/first film.vedit`
const B = `${SCR}/start/second film.vedit`
for (const f of [A, B]) fs.rmSync(f, { force: true })
await start()
await act('newProject')
await act('addText', { text: 'ONE', time: 0 })
await act('saveTo', A)
await act('newProject')
await act('addText', { text: 'TWO', time: 0 })
await act('addText', { text: 'TWO B', time: 6 })
await act('saveTo', B)
await stop()
check('two small projects were written', fs.existsSync(A) && fs.existsSync(B))

// ---- a project file named at the start
await start([A])
check('a project file named at the start is opened', await until(async () => same(await fileOpen(), A)), String(await fileOpen()))
check('it is that project', (await get('/state')).project.clips.length === 1)

// ---- a second start with another project: it hands over and ends
let ended = await second([B])
check('a second start ends by itself', ended)
check('the open editor opened the project the second start named', await until(async () => same(await fileOpen(), B)), String(await fileOpen()))
check('it is that project', (await get('/state')).project.clips.length === 2)

// ---- a second start with nothing: ends, and the open editor keeps what it has
ended = await second([])
check('a second start without a file ends by itself too', ended)
await sleep(800)
check('the open editor keeps its project', same(await fileOpen(), B))

// ---- unsaved work is asked about first (the usual Open): answering "no" keeps it
await evaluate(`(window.confirm = () => false, 1)`)
// Live sync off, or the change is saved at once. (Switched off only when it is ON: the editor remembers the
// switch from the run before, and a plain click turned it ON every second run, which failed this check.)
await evaluate(`(() => { const b = document.querySelector('.toolbar .live input'); if (b.checked) b.click(); return 1 })()`)
await act('addText', { text: 'NOT SAVED', time: 12 })
await sleep(900)
ended = await second([A])
await sleep(1500)
const st = await get('/state')
check('with unsaved changes, saying no keeps the open project', ended && same(st.file, B) && st.project.clips.length === 3 && st.dirty === true)

await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')

// ---- a start that finds itself inside another program's private place (src/main/place.ts;
// pretended here: VEDIT_TEST_HOP). It starts the editor AGAIN, leaves a note with what it was
// asked to open, and ends. The new start reads the note.
const HOP = { ...ENV, VEDIT_TEST_HOP: '1' }
const NOTE = path.join(os.homedir(), '.vedit', 'hop-3276.json')
// (a) an editor is open: the new start hands the project over to it
ended = await second([A], 25000, HOP)
check('a start from inside a private place ends by itself', ended)
check('the editor that is open opens the project that start was asked for', await until(async () => same(await fileOpen(), A)), String(await fileOpen()))
check('the note between the two starts is gone', await until(async () => !fs.existsSync(NOTE), 4000))
// (b) no editor is open: the new start becomes the editor, with that project
await stop()
ended = await second([B], 25000, HOP)
check('with no editor open, such a start ends by itself too', ended)
let up = false
for (let i = 0; i < 40 && !up; i++) {
  try {
    await get('/usage')
    up = true
  } catch {
    await sleep(500)
  }
}
check('the editor it started instead is open, with the project it was asked for', up && (await until(async () => same(await fileOpen(), B))), up ? String(await fileOpen()) : 'no editor came up')
check('and again no note is left', !fs.existsSync(NOTE))
// (that editor was not started by this suite: close its window, which ends it)
if (up) {
  await evaluate(`(window.confirm = () => true, setTimeout(() => window.close(), 50), 1)`).catch(() => {})
  await sleep(2500)
}
await stop()
console.log(fails ? `${fails} FAILED` : 'all passed')
process.exit(fails ? 1 : 0)
