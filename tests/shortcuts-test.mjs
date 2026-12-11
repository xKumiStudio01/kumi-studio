// Customizable keyboard shortcuts: commands, the Help tab editor, clashes, presets, saving.
// Runs against the TEST copy (port 3276), which keeps its own keys file.
import { FFMPEG, TEST_DATA } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 140 }])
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
const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) {
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
}
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const fresh = async () => {
  await act('newProject')
  await act('importPaths', { paths: [clip], placeAt: 0 })
  await act('select', [])
  await act('setTool', 'select')
  await evaluate('document.body.focus()')
}
const pieces = async () => (await get('/state')).project.clips.filter((c) => c.trackId === 'V1').length
const of = async (id) => (await act('listShortcuts')).find((c) => c.command === id)
const press = async (k, mods = [], at = 2) => {
  await act('seek', at)
  await key(k, mods)
}

await act('resetShortcuts', {})
await fresh()
let all = await act('listShortcuts')
check('every shortcut is a named command with its keys', all.length > 40 && (await of('split')).keys.join() === 'S,Ctrl+K' && (await of('rippleDelete')).keys[0] === 'Shift+Delete' && all.every((c) => c.what && c.group))
const dup = all.flatMap((c) => c.keys).filter((k, i, a) => a.indexOf(k) !== i)
check('no key is used twice to start with', dup.length === 0, dup.join(', '))

// ---- one command, another key ----
await press('S')
check('S splits, as it always did', (await pieces()) === 2)
await act('undo')
let r = await act('setShortcut', { command: 'split', keys: ['X'] })
check('setShortcut gives a command a new key', r.keys.join() === 'X' && r.takenFrom.length === 0 && (await of('split')).changed === true)
await press('S')
check('the old key no longer does it', (await pieces()) === 1)
await press('X')
check('the new key does', (await pieces()) === 2)
await act('undo')
r = await act('setShortcut', { command: 'split', keys: ['ctrl + shift + e', 'F6'] })
check('keys can be written loosely, and a command can have two', r.keys.join() === 'Ctrl+Shift+E,F6')
await press('E', ['control', 'shift'])
check('a key with Ctrl and Shift works', (await pieces()) === 2)
await act('undo')
await press('F6')
check('and so does a function key', (await pieces()) === 2)
await act('undo')

// ---- a key somebody else has ----
r = await act('setShortcut', { command: 'addMarker', keys: ['Q'] })
check('taking a key from another command says so', r.takenFrom.join() === 'trimBefore' && (await of('trimBefore')).keys.length === 0)
await press('Q', [], 5)
let st = (await get('/state')).project
check('the key now does the new thing only', (st.markers || []).length === 1 && st.clips.filter((c) => c.trackId === 'V1').length === 1 && Math.abs(st.clips[0].duration - 20) < 0.1)
let msg = ''
try { await act('setShortcut', { command: 'split', keys: ['Escape'] }) } catch (e) { msg = String(e.message) }
check('Esc cannot be given away', /cannot be used/.test(msg), msg.slice(0, 70))
msg = ''
try { await act('setShortcut', { command: 'split', keys: ['Hyper+Q'] }) } catch (e) { msg = String(e.message) }
check('something that is not a key gives a clear message', /is not a key/.test(msg), msg.slice(0, 70))
msg = ''
try { await act('setShortcut', { command: 'nope', keys: ['Q'] }) } catch (e) { msg = String(e.message) }
check('and so does a command that does not exist', /No command called/.test(msg))

// ---- they are saved with the editor ----
const file = path.join(TEST_DATA, 'keys.json')
const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
check('only the changes are saved, in the editor\'s keys file', saved.split?.join() === 'Ctrl+Shift+E,F6' && saved.addMarker?.join() === 'Q' && Array.isArray(saved.trimBefore) && !saved.play, JSON.stringify(saved))

// ---- back to normal ----
await act('resetShortcuts', { command: 'split' })
check('one command can be put back', (await of('split')).keys.join() === 'S,Ctrl+K' && (await of('addMarker')).keys.join() === 'Q')
await act('resetShortcuts', {})
all = await act('listShortcuts')
check('and all of them', all.every((c) => !c.changed) && (await of('trimBefore')).keys.join() === 'Q' && Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).length === 0)
await act('resetShortcuts', { preset: 'premiere' })
await fresh()
await key('N')
check('the "Closer to Premiere" set: N is the Roll tool', (await evaluate(`document.querySelector('.tl-tools .tool.on')?.textContent`)) === 'Roll')
await press('S')
check('and S no longer splits', (await pieces()) === 1)
await press('K', ['control'])
check('but Ctrl+K does', (await pieces()) === 2)
await act('resetShortcuts', {})

// ---- the Help tab ----
await fresh()
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent === 'Help').click()`)
await sleep(250)
const rowKeys = (id) => evaluate(`[...document.querySelectorAll('.help-row[data-command="${id}"] button.help-keys')].map((b) => b.textContent)`)
check('the Help tab shows each command with its keys', (await rowKeys('split')).join() === 'S,Ctrl + K' && (await rowKeys('stepBack')).join() === '←')
await evaluate(`document.querySelector('.help-row[data-command="split"] button.help-keys').click()`)
await sleep(200)
check('clicking a key waits for the new one', (await evaluate(`document.querySelector('.help-row[data-command="split"] .help-keys.waiting')?.textContent || ''`)).includes('Press a key'))
await key('S')
check('and while it waits, pressing a key does not run its shortcut', (await pieces()) === 1)
await sleep(150)
check('pressing the same key again keeps it', (await rowKeys('split')).join() === 'S,Ctrl + K')
await evaluate(`document.querySelector('.help-row[data-command="split"] button.help-keys').click()`)
await sleep(150)
await key('G')
await sleep(250)
check('pressing a free key sets it', (await rowKeys('split')).join() === 'G,Ctrl + K' && (await evaluate(`document.querySelector('.help-row[data-command="split"]').classList.contains('changed')`)) === true)
await evaluate('document.body.focus()')
await press('G')
check('and it works at once', (await pieces()) === 2)
await act('undo')
check('the reminder at the bottom of the window follows', (await evaluate(`document.querySelector('.statusbar').textContent`)).includes('G split'))
// a key another command has
await evaluate(`document.querySelector('.help-row[data-command="addMarker"] button.help-keys').click()`)
await sleep(150)
await key('W')
await sleep(250)
const clash = await evaluate(`document.querySelector('.help-clash')?.innerText || ''`)
check('a key that is taken asks first', /W/.test(clash) && /already used/.test(clash) && (await rowKeys('addMarker')).join() === 'M', clash.replace(/\n/g, ' ').slice(0, 110))
await evaluate(`[...document.querySelectorAll('.help-clash button')].find((b) => b.textContent === 'Yes, move it').click()`)
await sleep(250)
check('saying yes moves it', (await rowKeys('addMarker')).join() === 'W' && (await rowKeys('trimAfter')).length === 0)
// a second key, taking one away, Esc
await evaluate(`[...document.querySelectorAll('.help-row[data-command="trimAfter"] button.help-add')].find((b) => b.textContent.includes('+')).click()`)
await sleep(150)
await key('F7')
await sleep(250)
check('a command with no key can be given one', (await rowKeys('trimAfter')).join() === 'F7')
await evaluate(`document.querySelector('.help-row[data-command="play"] button.help-add').click()`)
await sleep(150)
await key('P')
await sleep(250)
check('+ adds a second key', (await rowKeys('play')).join() === 'Space,P')
await evaluate(`document.querySelector('.help-row[data-command="play"] button.help-keys').click()`)
await sleep(150)
await key('Escape')
await sleep(200)
check('Esc while it waits changes nothing', (await rowKeys('play')).join() === 'Space,P' && !(await evaluate(`!!document.querySelector('.help-keys.waiting')`)))
await evaluate(`[...document.querySelectorAll('.help-row[data-command="play"] button.help-keys')][1].click()`)
await sleep(150)
await evaluate(`document.querySelector('.help-keys.waiting button').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`)
await sleep(250)
check('the ✕ takes a key away', (await rowKeys('play')).join() === 'Space')
// typing in the search box is typing, not shortcuts
await evaluate(`(() => { const el = document.querySelector('.help-find'); el.focus(); return 1 })()`)
await key('G')
check('typing in the search box does not run shortcuts', (await pieces()) === 1)
await evaluate(`(() => { const el = document.querySelector('.help-find'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); return 1 })()`)
await shot('shortcuts')
// the hints on buttons follow too
await act('setShortcut', { command: 'tool.razor', keys: ['Z'] })
await sleep(200)
check('the hint on a tool button shows its key as it is now', (await evaluate(`[...document.querySelectorAll('.tl-tools .tool')].find((b) => b.textContent === 'Razor').title`)).startsWith('Razor tool (Z)'))
await evaluate(`[...document.querySelectorAll('.help-row[data-command="split"] button.help-add')].find((b) => b.textContent === '↺').click()`)
await sleep(250)
check('↺ puts one command back', (await rowKeys('split')).join() === 'S,Ctrl + K')
await evaluate(`[...document.querySelectorAll('.help-top button')].find((b) => b.textContent === 'Reset all').click()`)
await sleep(300)
all = await act('listShortcuts')
check('Reset all puts everything back', all.every((c) => !c.changed) && (await rowKeys('addMarker')).join() === 'M' && (await rowKeys('trimAfter')).join() === 'W')
await evaluate(`(() => { const el = document.querySelector('.help-top select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, 'premiere'); el.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
await sleep(300)
check('the ready-made set can be picked from the menu', (await rowKeys('tool.roll')).join() === 'N' && (await rowKeys('addNote')).join() === 'Shift + N')
await act('resetShortcuts', {})
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.startsWith('AI')).click()`)
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
