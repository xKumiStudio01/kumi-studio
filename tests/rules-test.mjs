// Rules for every video ("notes that stick", 2026-12-08): what the owner wants an AI to remember
// from one video to the next. Kept with the editor (not in a project), shown at the top of the
// Notes tab, made from a note with one tick or one button, and handed to every AI that reads the
// timeline or the notes. This suite also STARTS THE AI TOOLS (tools/vedit-mcp.mjs) the way a chat
// does: a mistake in that file once stopped them from starting and no suite noticed.
// TEST copy (port 3276).
import { execFileSync, spawn } from 'node:child_process'
import { TEST_DATA } from './paths.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const DATA = path.join(TEST_DATA) // the test copy's own data folder
const KEPT = path.join(DATA, 'rules.json')
const REAL = `${ROOT}/user/rules.json` // the owner's rules: the test must never touch them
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
const refused = (name, args) => act(name, args).then(() => null, (e) => String(e.message))
const evaluate = (code) => post('/eval', { code }).then((r) => r.result)
const input = (events) => post('/input', { events })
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
const key = (keyCode) => input([{ type: 'keyDown', keyCode }, { type: 'keyUp', keyCode }, { wait: 200 }])
const typeText = (text) => input([...text].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 150 }]))
const click = (x, y) => input([{ type: 'mouseMove', x, y }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, { wait: 200 }])
const middle = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
const tab = (name) => evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(name)})).click()`)
const onDisk = () => {
  try { return JSON.parse(fs.readFileSync(KEPT, 'utf8')) } catch { return null }
}
const stamp = (f) => {
  try { return fs.statSync(f).mtimeMs } catch { return 0 }
}

// ---- the AI tools, started the way a chat starts them ----
function startTools() {
  const server = spawn(process.execPath, [`${ROOT}/tools/vedit-mcp.mjs`], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, VEDIT_PORT: '3276' } })
  let buf = '', err = '', seq = 0
  const waiting = new Map()
  server.stderr.on('data', (d) => (err += d))
  server.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i)
      buf = buf.slice(i + 1)
      if (!line.trim()) continue
      const msg = JSON.parse(line)
      waiting.get(msg.id)?.(msg)
    }
  })
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      const timer = setTimeout(() => reject(new Error(`the AI tools did not answer "${method}" (${err.trim().split('\n').slice(0, 3).join(' / ') || 'no message'})`)), 15000)
      waiting.set(id, (m) => (clearTimeout(timer), resolve(m)))
      server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  const call = async (name, args) => ((await rpc('tools/call', { name, arguments: args || {} })).result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n')
  return { rpc, call, stop: () => server.stdin.end(), server }
}

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const realBefore = stamp(REAL)

await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(300)
// start with no rules (another run may have left some)
for (const r of (await act('listRules')).rules) await act('removeRule', r.id)

// ======================= keeping a rule =======================
let r = await act('addRule', { text: '  Captions are   always yellow. ' })
let list = await act('listRules')
check('addRule keeps one plain sentence, tidied', r.text === 'Captions are always yellow.' && r.already === false && list.count === 1 && list.on === 1 && list.rules[0].from === 'the AI', JSON.stringify(list.rules))
await sleep(300)
let disk = onDisk()
check("it is written to the editor's own rules file, not into the project", Array.isArray(disk) && disk.length === 1 && disk[0].text === 'Captions are always yellow.' && /^\d{4}-\d\d-\d\d$/.test(disk[0].added) && !JSON.stringify((await whole()).project).includes('always yellow'), JSON.stringify(disk))
r = await act('addRule', 'captions are always yellow')
check('saying the same thing again keeps one copy', r.already === true && (await act('listRules')).count === 1)
check('a rule without words is refused, in words', /needs words/.test((await refused('addRule', { text: '   ' })) || ''))
r = await act('addRule', { text: 'x'.repeat(500) })
check('a rule is a sentence: it is cut at 300 letters', r.text.length === 300)
await act('removeRule', r.id)
let st = await whole()
check('the state an AI reads carries the rules as words', /rules for every video \(1\)/.test(st.rules) && st.rules.includes('1. Captions are always yellow.'), st.rules)

// ======================= what an AI is handed =======================
let tools = null
try {
  tools = startTools()
  const init = await tools.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  tools.server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const names = (await tools.rpc('tools/list', {})).result.tools.map((t) => t.name)
  check('the AI tools start and list themselves', init.result?.serverInfo?.name === 'vedit' && names.includes('get_timeline') && names.includes('get_notes') && names.includes('run_action'), names.join(', '))
  check('they say at the start that there are rules to follow', /rules the owner set for every video/.test(init.result?.instructions || ''))
  const desc = (await tools.rpc('tools/list', {})).result.tools.find((t) => t.name === 'run_action').description
  check('the list of commands tells the AI how to keep a rule, and when not to', /addRule \{text\}/.test(desc) && /only about this video/.test(desc))
  let tl = await tools.call('get_timeline')
  check('get_timeline, where every AI starts, gives the rules', tl.includes("The owner's rules for every video (1)") && tl.includes('1. Captions are always yellow.') && tl.includes('Tracks, top layer first'), tl.split('\n').slice(0, 12).join(' | '))
  let notes = await tools.call('get_notes')
  check('get_notes gives them too, also when there is no note', notes.startsWith('No open notes.') && notes.includes('1. Captions are always yellow.'), notes)
  // switched off: kept, not handed over
  await act('updateRule', { id: 1, on: false })
  tl = await tools.call('get_timeline')
  list = await act('listRules')
  check('a rule that is switched off stays in the list and is not handed to the AI', list.count === 1 && list.on === 0 && !tl.includes('always yellow') && !tl.includes('rules for every video') && (await whole()).rules === '', JSON.stringify(list.rules))
  await act('updateRule', { id: 1, on: true })
  // a note comes with the rules in front of it
  await act('seek', 3)
  await act('addNote', { text: 'Make this title bigger', author: 'user' })
  notes = await tools.call('get_notes', { with_pictures: false })
  check('the rules come in front of the notes they go with', notes.indexOf('Captions are always yellow.') >= 0 && notes.indexOf('Captions are always yellow.') < notes.indexOf('Make this title bigger'), notes.slice(0, 300))
} catch (e) {
  check('the AI tools start and answer', false, String(e.message || e))
} finally {
  tools?.stop()
}

// ======================= in the window =======================
await tab('Notes')
await sleep(300)
let head = await evaluate(`document.querySelector('.rules-head')?.textContent`)
let rows = await evaluate(`[...document.querySelectorAll('.rules .rule .rule-text')].map((e) => e.textContent.trim())`)
check('the Notes tab shows the rules at its top, open, with how many there are', /Rules for every video/.test(head || '') && /1$/.test((head || '').trim()) && rows.length === 1 && rows[0].endsWith('Captions are always yellow.'), `${head} / ${JSON.stringify(rows)}`)
// typing one in
await evaluate(`(document.querySelector('.rule-add input').focus(), 1)`)
await typeText('Never cut the breath before a sentence')
await key('Enter')
list = await act('listRules')
check('a rule typed into the box and Enter is kept, marked as typed in', list.count === 2 && list.rules[1].text === 'Never cut the breath before a sentence' && list.rules[1].from === 'typed in' && (await evaluate(`document.querySelector('.rule-add input').value`)) === '', JSON.stringify(list.rules))
// "Remember" on a note that is already there
let chip = await evaluate(`(() => { const b = document.querySelector('.note .chip.keep'); return b ? { text: b.textContent.trim(), off: b.disabled } : null })()`)
check('a note has a Remember button', chip?.text === 'Remember' && chip.off === false, JSON.stringify(chip))
let at = await middle('.note .chip.keep')
await click(at.x, at.y)
list = await act('listRules')
chip = await evaluate(`(() => { const b = document.querySelector('.note .chip.keep'); return b ? { text: b.textContent.trim(), off: b.disabled } : null })()`)
st = await whole()
check('pressing it keeps the note\'s words as a rule (from a note), and the button says so', list.count === 3 && list.rules[2].text === 'Make this title bigger' && list.rules[2].from === 'a note' && /A rule/.test(chip.text) && chip.off === true, JSON.stringify(list.rules[2]))
check('the note itself is as it was, and the playhead did not jump', st.project.notes.length === 1 && st.project.notes[0].text === 'Make this title bigger' && Math.abs(st.playhead - 3) < 0.05, `playhead ${st.playhead}`)
await shot('rules-notes-tab')
// the tick in the note box
await act('seek', 5)
await evaluate(`document.querySelector('.notes-top button').click()`)
await sleep(300)
await evaluate(`(document.querySelector('.notebar input:not([type=checkbox])').focus(), 1)`)
await typeText('Music always ducks under talking')
at = await middle('.notebar .note-keep input')
await click(at.x, at.y)
const afterTick = await evaluate(`(() => { const a = document.activeElement; return { ticked: document.querySelector('.notebar .note-keep input').checked, typing: !!a && a.tagName === 'INPUT' && a.type !== 'checkbox' && !!a.closest('.notebar') } })()`)
check('ticking "Remember for every video" leaves the keyboard in the note box, so Enter still saves', afterTick.ticked === true && afterTick.typing === true, JSON.stringify(afterTick))
await key('Enter')
await sleep(400)
st = await whole()
list = await act('listRules')
check('saving the note with the tick makes the note AND a rule with the same words', st.project.notes.length === 2 && st.project.notes.some((n) => n.text === 'Music always ducks under talking') && list.count === 4 && list.rules[3].text === 'Music always ducks under talking' && list.rules[3].from === 'a note', JSON.stringify(list.rules.map((x) => x.text)))
// without the tick: a note only
await act('seek', 7)
await evaluate(`document.querySelector('.notes-top button').click()`)
await sleep(300)
const untick = await evaluate(`document.querySelector('.notebar .note-keep input').checked`)
await evaluate(`(document.querySelector('.notebar input:not([type=checkbox])').focus(), 1)`)
await typeText('Trim this one shot')
await key('Enter')
await sleep(400)
st = await whole()
check('the tick does not stay on for the next note, and a note without it makes no rule', untick === false && st.project.notes.length === 3 && (await act('listRules')).count === 4)
// the line in the AI panel
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => (b.title || '').startsWith('What the AI')).click()`)
await sleep(200)
const line = await evaluate(`document.querySelector('.helper-rules')?.textContent || ''`)
check('the Working with AI panel says the AI is told the rules', /told your 4 rules for every video/.test(line), line)

// ======================= changing, and what stays =======================
r = await act('updateRule', { id: 2, text: 'Never cut a breath' })
check('updateRule changes the words (by the number in the list)', r.text === 'Never cut a breath' && (await act('listRules')).rules[1].text === 'Never cut a breath')
check('two rules cannot say the same', /already says that/.test((await refused('updateRule', { id: 2, text: 'Captions are always yellow' })) || ''))
check('a rule that is not there is named', /No rule "99"/.test((await refused('removeRule', 99)) || ''))
r = await act('removeRule', { id: 3 })
check('removeRule takes one away', r.removed === 'Make this title bigger' && r.count === 3)
// a new project and a reload of the window: the rules are the editor's, they stay
await act('newProject')
await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
await sleep(2500)
for (let i = 0; i < 40; i++) {
  try { if ((await act('listRules')).count >= 0) break } catch { await sleep(300) }
}
await sleep(500)
await evaluate(`(window.confirm = () => true, 1)`)
list = await act('listRules')
check('after a new project and a reload of the window the rules are still there', list.count === 3 && list.rules.map((x) => x.text).join(' | ') === 'Captions are always yellow. | Never cut a breath | Music always ducks under talking', list.rules.map((x) => x.text).join(' | '))
check("the owner's own rules file was never touched", stamp(REAL) === realBefore, `${realBefore} -> ${stamp(REAL)}`)

// leave the test copy without rules, on the AI side, as the other suites expect it
for (const x of (await act('listRules')).rules) await act('removeRule', x.id)
await sleep(300)
disk = onDisk()
check('taking them all away leaves an empty list on disk', Array.isArray(disk) && disk.length === 0, JSON.stringify(disk))
await tab('Media')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
