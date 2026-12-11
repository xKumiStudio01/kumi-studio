// Version history: the editor keeps earlier states of a project by itself (while working, when
// it is opened, before a change from outside, before going back), and any of them can be brought
// back as one undo step. TEST copy (port 3276): its versions live in its own data folder.
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'versions']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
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
const shot = async (name) => {
  const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
  fs.renameSync(r.path, `${SCR}/shots/${name}.png`)
  console.log('screenshot ->', `${SCR}/shots/${name}.png`)
}
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const whole = () => get('/state')
const state = async () => (await whole()).project
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
// (every run has its own folder and file, so it starts with no versions)
const DIR = `${SCR}/versions/run-${Date.now()}`
fs.mkdirSync(DIR, { recursive: true })
const FILE = `${DIR}/Recut.vedit`
const OTHER = `${DIR}/Other.vedit`
const clip = `${SCR}/versions/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const versions = async () => (await act('listVersions')).versions
// wait until the list has `n` versions (the editor keeps one by itself once the saved project has changed)
const until = async (n, ms = 8000) => {
  const end = Date.now() + ms
  let list = []
  while (Date.now() < end) {
    list = await versions()
    if (list.length >= n) break
    await sleep(250)
  }
  return list
}
const saved = async () => {
  for (let i = 0; i < 40; i++) {
    if (!(await whole()).dirty) return
    await sleep(100)
  }
}

// ================= a project that has no file yet =================
await act('newProject')
check('a project without a file has no versions, and says why', /not been saved to a file yet/.test(await failsWith('listVersions')) && /not been saved to a file yet/.test(await failsWith('saveVersion', { name: 'x' })))

// ================= kept by itself while working =================
await evaluate(`window.api.versionPace(2)`) // (for the test: a version every 2 seconds instead of every 5 minutes)
await act('setSettings', { width: 640, height: 360, fps: 30 })
await act('importPaths', { paths: [clip], placeAt: 0 })
await act('saveTo', FILE)
let list = await until(1)
check('soon after the first save there is a first version', list.length === 1 && list[0].clips === 1 && list[0].why === 'kept while you worked' && Math.abs(list[0].seconds - 8) < 0.1, JSON.stringify(list[0]))
check('it says when, in words', /\d/.test(list[0].when) && Date.now() - list[0].at < 20000, list[0].when)
const v1 = list[0]
await sleep(2200)
await act('addText', { text: 'Second state', time: 1, duration: 2 })
await saved()
list = await until(2)
check('after a change, the next version follows by itself', list.length === 2 && list[0].clips === 2 && list[1].id === v1.id, list.map((v) => v.clips).join(' <- '))
await sleep(3200)
check('nothing changed: no new version (the same state is not kept twice)', (await versions()).length === 2)
const info1 = await act('listVersions')
check('they are kept in the editor\'s own data folder, per project file', /test-3276[\\/]history[\\/]/.test(info1.folder) && fs.existsSync(path.join(info1.folder, 'index.json')), info1.folder)
check('nothing is written next to the project', fs.readdirSync(DIR).join() === 'Recut.vedit', fs.readdirSync(DIR).join())

// ================= asked for, with a name =================
let r = await act('saveVersion', { name: 'Before the recut' })
list = await versions()
check('"keep a version now" with a name: the state as it is gets that name', r.name === 'Before the recut' && list.length === 2 && list[0].name === 'Before the recut' && list[0].id === r.id, JSON.stringify(list[0]))
const named = list[0]
await sleep(2200)
await act('addText', { text: 'Third state', time: 4, duration: 2 })
await act('addMarker', { time: 2, name: 'Look here' })
await saved()
await until(3)
await sleep(2600) // (two changes were made: wait until the last of them is in a version)
list = await versions()
check('and the work goes on being kept', list.length >= 3 && list[0].clips === 3)
const v3 = list[0]

// ================= what going back would change =================
r = await act('compareVersion', { id: v3.id })
check('comparing with the newest version: the same as now', r.same === true, r.text)
r = await act('compareVersion', { id: v1.id })
check('comparing with the first: what would change, in words', r.same === false && /2 clips removed/.test(r.text) && /markers changed/.test(r.text), r.text)

// ================= going back =================
const before = await state()
r = await act('restoreVersion', { id: v1.id })
let p = await state()
check('going back puts the project the way it was then', r.clips === 1 && p.clips.length === 1 && !(p.markers || []).length && p.name === 'Recut', `${before.clips.length} -> ${p.clips.length} clips`)
check('the status line says so, and how to undo it', /Went back to the version of .*Ctrl\+Z/.test(await evaluate(`document.querySelector('.statusbar span').textContent`)))
list = await versions()
check('what was there just before is not lost: it was a version already', list.some((v) => v.id === v3.id))
await act('undo')
p = await state()
check('Ctrl+Z undoes going back', p.clips.length === 3 && (p.markers || []).length === 1)
await saved()
// a state that was never saved to the file (Live sync off) is still kept before going back
await evaluate(`(document.querySelector('.toolbar .live input').click(), 1)`)
await act('addText', { text: 'Not saved to the file', time: 6, duration: 1 })
await sleep(900)
check('(with Live sync off the change is not in the file)', (await whole()).dirty && JSON.parse(fs.readFileSync(FILE, 'utf8')).clips.length === 3)
r = await act('restoreVersion', { id: v1.id })
list = await versions()
const safety = list.find((v) => v.why.startsWith('what you had before going back'))
check('going back first keeps what you had, even if it was never saved', !!safety && safety.clips === 4, JSON.stringify(safety))
r = await act('restoreVersion', { id: safety.id })
p = await state()
check('and that one can be gone back to as well', p.clips.length === 4 && p.clips.some((c) => c.text?.text === 'Not saved to the file'))
r = await act('saveVersion', { name: 'Unsaved work' })
check('"keep a version now" keeps the project as it is on screen, saved or not', (await versions()).find((v) => v.id === r.id)?.clips === 4)
await evaluate(`(document.querySelector('.toolbar .live input').click(), 1)`)
await act('save')
await saved()

// ================= a change from outside the editor (the AI, a text editor) =================
// (versions a minute apart for this part, so the state just before the outside change is one the editor has not kept yet)
await sleep(2600)
await evaluate(`window.api.versionPace(60)`)
await act('addMarker', { time: 5, name: 'Just before the AI' })
await saved()
await sleep(300)
const count0 = (await versions()).length
const onDisk = JSON.parse(fs.readFileSync(FILE, 'utf8'))
const fourth = JSON.stringify(onDisk)
onDisk.clips = onDisk.clips.slice(0, 2)
fs.writeFileSync(FILE, JSON.stringify(onDisk, null, 2) + '\n')
for (let i = 0; i < 40 && (await state()).clips.length !== 2; i++) await sleep(200)
check('(the editor took over the change made outside)', (await state()).clips.length === 2)
list = await versions()
const pre = list.find((v) => v.why.startsWith('before a change from outside'))
check('what the project was just before that change is kept as a version, at once', !!pre && pre.clips === 4 && list.length === count0 + 1 && list[0].id === pre.id, list.map((v) => `${v.clips}:${v.why.slice(0, 14)}`).join(' | '))
r = await act('restoreVersion', { id: pre.id })
p = await state()
check('so a change by the AI can be taken back even after the editor was closed', p.clips.length === 4 && p.clips.map((c) => c.id).join() === JSON.parse(fourth).clips.map((c) => c.id).join() && (p.markers || []).some((m) => m.name === 'Just before the AI'))
await saved()
await evaluate(`window.api.versionPace(2)`)

// ================= when a project is opened =================
await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await act('saveTo', OTHER) // (another project is open now: the first one is not being watched)
await sleep(600)
const changed = JSON.parse(fs.readFileSync(FILE, 'utf8'))
changed.clips = changed.clips.slice(0, 1)
fs.writeFileSync(FILE, JSON.stringify(changed, null, 2) + '\n')
await act('open', FILE)
list = await versions()
check('a project that was changed while it was closed: the state it is opened in is kept', list[0].why === 'as it was when it was opened' && list[0].clips === 1, `${list[0].clips} clips, ${list[0].why}`)
const n0 = list.length
await act('newProject')
await act('open', FILE)
check('opening it again unchanged adds nothing', (await versions()).length === n0)

// ================= names, deleting =================
r = await act('renameVersion', { id: v1.id, name: 'First cut' })
check('any version can be given a name', r.name === 'First cut' && (await versions()).find((v) => v.id === v1.id).name === 'First cut')
r = await act('renameVersion', { id: v1.id, name: '' })
check('and the name can be taken off again', !r.name && !(await versions()).find((v) => v.id === v1.id).name)
const gone = (await versions()).find((v) => !v.name && v.id !== v1.id)
r = await act('deleteVersion', { id: gone.id })
list = await versions()
check('a version can be deleted', !list.some((v) => v.id === gone.id) && r.left === list.length)
check('a version that is not there says so', /not there any more/.test(await failsWith('restoreVersion', { id: 'v_nope' })) && /not there any more/.test(await failsWith('deleteVersion', { id: 'v_nope' })))

// ================= old versions thin out, named ones stay =================
// (the test copy may date a version: these are "kept" long ago)
const now = Date.now()
const HOUR = 3600 * 1000
const dated = async (at, name = '') => evaluate(`window.api.addVersion(${JSON.stringify(FILE)}, { ...window.__vedit.getState().project, name: 'dated ${at}' }, { name: ${JSON.stringify(name)}, at: ${at} }).then((v) => v.id)`)
const day3 = new Date(now - 72 * HOUR)
const morning = new Date(day3.getFullYear(), day3.getMonth(), day3.getDate(), 9, 0, 0).getTime()
const oldIds = []
for (const h of [0, 1, 2, 3, 4]) oldIds.push(await dated(morning + h * HOUR))
const keptName = await dated(morning + 30 * 60000, 'The client version')
const fiveAgo = new Date(now - 5 * HOUR)
const thatHour = new Date(fiveAgo.getFullYear(), fiveAgo.getMonth(), fiveAgo.getDate(), fiveAgo.getHours(), 0, 0).getTime()
const hourIds = []
for (const m of [5, 15, 25, 35]) hourIds.push(await dated(thatHour + m * 60000))
const recentIds = []
for (const m of [50, 30, 10]) recentIds.push(await dated(now - m * 60000))
list = await versions()
const has = (id) => list.some((v) => v.id === id)
check('of the versions of a day three days ago, the last one of that day stays', oldIds.filter(has).join() === oldIds[4], `${oldIds.filter(has).length} of 5 left`)
check('a version with a name is never cleared away', has(keptName) && list.find((v) => v.id === keptName).name === 'The client version')
check('of four versions within one hour, five hours ago, the last one stays', hourIds.filter(has).join() === hourIds[3], `${hourIds.filter(has).length} of 4 left`)
check('the versions of the last two hours all stay', recentIds.every(has))
check('the list is newest first', list.every((v, i) => i === 0 || v.at <= list[i - 1].at))

// ================= in the window =================
await evaluate(`([...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.trim() === 'Versions…').click(), 1)`)
let rows = []
for (let i = 0; i < 20 && !rows.length; i++) {
  await sleep(150)
  rows = await evaluate(`[...document.querySelectorAll('.modal .version')].map((e) => ({ id: e.dataset.version, time: e.querySelector('.v-time').textContent, what: e.querySelector('.v-what').textContent }))`)
}
const days = await evaluate(`[...document.querySelectorAll('.modal .versions-day')].map((e) => e.textContent)`)
check('the Versions button opens the list, grouped by day, newest first', rows.length === list.length && rows[0].id === list[0].id && days[0] === 'Today' && days.length >= 2, `${rows.length} rows, days: ${days.join(' / ')}`)
await evaluate(`(document.querySelector('.modal .version[data-version="${v1.id}"]').click(), 1)`)
let diff = ''
for (let i = 0; i < 20 && !/would mean|same as/.test(diff); i++) {
  await sleep(150)
  diff = await evaluate(`document.querySelector('.modal .version.sel .v-diff')?.textContent || ''`)
}
check('clicking a version tells what going back would change', /Going back to it would mean|the same as what you have now/.test(diff), diff)
await shot('versions')
// keep one by name from the window
await evaluate(`(() => { const i = document.querySelector('.modal .versions-top input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'From the window'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(100)
await evaluate(`(document.querySelector('.modal .versions-keep').click(), 1)`)
for (let i = 0; i < 20 && !(await versions()).some((v) => v.name === 'From the window'); i++) await sleep(150)
check('"Keep a version now" in the window, with a name', (await versions()).some((v) => v.name === 'From the window'))
// go back from the window
p = await state()
const target = (await versions()).find((v) => v.clips !== p.clips.length && v.clips > 0 && !/^dated/.test(v.name || ''))
await evaluate(`(document.querySelector('.modal .version[data-version="${target.id}"] .v-buttons .primary').click(), 1)`)
for (let i = 0; i < 30 && (await evaluate(`!!document.querySelector('.modal')`)); i++) await sleep(150)
check('"Go back to this" goes back and closes the window', !(await evaluate(`!!document.querySelector('.modal')`)) && (await state()).clips.length === target.clips, `${p.clips.length} -> ${(await state()).clips.length} clips`)
await act('undo')
check('and Ctrl+Z undoes it there too', (await state()).clips.length === p.clips.length)
// a project without a file
await act('newProject')
await act('showDialog', 'versions')
await sleep(250)
check('for a project without a file, the window says to save it first', /has not been saved to a file yet/.test(await evaluate(`document.querySelector('.modal .modal-body')?.textContent || ''`)))
await act('showDialog', null)

// leave no versions of this run behind
await act('open', FILE)
for (const v of await versions()) await act('deleteVersion', { id: v.id })
await act('open', OTHER)
for (const v of await versions()) await act('deleteVersion', { id: v.id })
await evaluate(`window.api.versionPace(300)`)
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
