// "Send notes" (2026-12-10). Every saved note used to start the AI at once, while the
// owner was still going through the edit. Now notes WAIT (the default) until Send notes is pressed, and
// then go to the AI together, in one hand-over; "each one right away" is still a choice.
// The AI here is a chat that is watching (a pending /wait-notes): what it is handed, and when, is
// what is checked. No real AI is ever started: with a helper picked, the suite first tells the
// test copy to behave as on a PC where none is installed.
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const notesNow = async () => (await get('/state')).project.notes || []
const key = (keyCode) => input([{ type: 'keyDown', keyCode }, { type: 'keyUp', keyCode }, { wait: 200 }])
const typeText = (text) => input([...text].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 150 }]))
const tab = (name) => evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(name)})).click()`)
const text = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null })()`)
const press = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true })()`)
const statusLine = () => evaluate(`(document.querySelector('.statusbar span') || document.querySelector('.statusbar')).textContent`)
// a note written the way the owner writes one: the Note box under the picture
const write = async (words, at) => {
  await act('seek', at)
  await press('.notes-top button')
  await sleep(300)
  await evaluate(`(document.querySelector('.notebar input:not([type=checkbox])').focus(), 1)`)
  await typeText(words)
  await key('Enter')
  await sleep(500)
}
// a chat that is watching: what it is handed (null = nothing within `ms`)
const watch = (seconds = 25) => get(`/wait-notes?wait=${seconds}`)
const within = (promise, ms) => Promise.race([promise, sleep(ms).then(() => null)])
const tags = () => evaluate(`[...document.querySelectorAll('.note')].map((n) => ({ words: n.querySelector('.note-text').textContent, tags: [...n.querySelectorAll('.note-way .tag')].map((t) => t.textContent).join(','), fits: n.scrollWidth <= n.clientWidth + 1, one: !!n.querySelector('.send-one') }))`)

// ---- the AI tools, started the way a chat starts them (as rules-test does) ----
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
      const timer = setTimeout(() => reject(new Error(`the AI tools did not answer "${method}" (${err.trim().split('\n').slice(0, 3).join(' / ') || 'no message'})`)), 30000)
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
const before = await evaluate(`window.api.getAgent()`)
let tools = null
try {
  await evaluate(`window.api.setAiHelper('off')`)
  await act('newProject')
  await act('setSettings', { width: 640, height: 360, fps: 30 })
  await act('importPaths', { paths: [clip] })
  const media = (await get('/state')).project.media[0].id
  await act('insertFromSource', { mediaId: media, in: 0, out: 12, at: 0 })
  await tab('Notes')
  await sleep(200)

  // ---- held is what a fresh editor does ----
  await act('setNoteSending', { mode: 'now' })
  await evaluate(`window.api.setNoteSending('anything else')`) // (what a settings file without the choice gives)
  await evaluate(`window.api.getAgent().then((a) => window.__vedit.agent(a))`)
  let how = await act('getNoteSending')
  check('unless "right away" was chosen, notes are held', how.mode === 'hold', JSON.stringify(how))

  // ---- nobody to send to ----
  await write('Trim the pause here', 2)
  let notes = await notesNow()
  how = await act('getNoteSending')
  check('a note written with no AI set to get notes is kept, and not handed to anyone', notes.length === 1 && notes[0].text === 'Trim the pause here' && !notes[0].sent && how.to === null && how.waiting === 1 && how.queued === 0, JSON.stringify(how))
  check('there is no Send button then, in the Notes tab or under the picture', (await text('.send-notes')) === null && (await text('.note-send')) === null)
  let msg = await refused('sendNotes', {})
  check('and sending says who is missing, in words', /No AI is set to get your notes/.test(msg || ''), msg)

  // ---- a chat starts watching: the note still waits ----
  let w = watch()
  await sleep(900)
  how = await act('getNoteSending')
  let held = await within(w, 1500)
  check('a chat that starts watching is NOT handed the waiting note by itself', held === null && how.to === 'the AI in your chat' && how.waiting === 1, JSON.stringify(how))
  check('the Notes tab says the notes wait, and offers to send the one', /Notes wait here/.test((await text('.watch')) || '') && (await text('.send-notes')) === 'Send 1 note to the AI in your chat', await text('.watch'))
  check('the same button is under the picture, beside Note', (await text('.note-send')) === 'Send 1 note', String(await text('.note-send')))
  await write('Make the title bigger', 5)
  const line = await statusLine()
  await write('Cut the last shot', 9)
  held = await within(w, 1200)
  notes = await notesNow()
  let seen = await tags()
  check('more notes saved while it watches are held too, each marked "waiting"', held === null && notes.length === 3 && notes.every((n) => !n.sent) && seen.every((n) => n.tags === 'waiting'), JSON.stringify(seen))
  check('and every note still fits its column (its buttons are not pushed out of view)', seen.every((n) => n.fits) && (await evaluate(`(() => { const l = document.querySelector('.notes-list'); return l.scrollWidth <= l.clientWidth + 1 })()`)), JSON.stringify(seen.map((n) => n.fits)))
  check('the bottom line says they wait and how they go', /2 notes wait until you press "Send notes"/.test(line), line)
  check('the buttons count them', (await text('.send-notes')) === 'Send 3 notes to the AI in your chat' && (await text('.note-send')) === 'Send 3 notes', `${await text('.send-notes')} | ${await text('.note-send')}`)
  await shot('sendnotes')

  // ---- one note alone ----
  check('each waiting note can also go by itself', seen.every((n) => n.one))
  await evaluate(`([...document.querySelectorAll('.note')].find((n) => n.querySelector('.note-text').textContent === 'Make the title bigger').querySelector('.send-one').click(), 1)`)
  let got = await within(w, 4000)
  notes = await notesNow()
  how = await act('getNoteSending')
  check('"Send this one" hands over that note and no other', got?.status === 'notes' && got.notes.length === 1 && got.notes[0].text === 'Make the title bigger', JSON.stringify(got?.notes?.map((n) => n.text)))
  check('it is marked as sent, the other two keep waiting', !!notes.find((n) => n.text === 'Make the title bigger').sent && how.waiting === 2 && how.unanswered === 1 && how.queued === 0, JSON.stringify(how))

  // ---- the rest, together ----
  w = watch()
  await sleep(2600) // (the "watching" light takes a moment to settle between two waits)
  await press('.send-notes')
  got = await within(w, 4000)
  notes = await notesNow()
  how = await act('getNoteSending')
  seen = await tags()
  check('Send notes hands the waiting notes over TOGETHER, in one go', got?.status === 'notes' && got.notes.length === 2 && got.notes.map((n) => n.text).sort().join('|') === 'Cut the last shot|Trim the pause here', JSON.stringify(got?.notes?.map((n) => n.text)))
  check('all are marked as sent, nothing waits, and the Send buttons are gone', notes.every((n) => !!n.sent) && how.waiting === 0 && how.queued === 0 && seen.every((n) => n.tags === 'sent, no answer yet') && (await text('.send-notes')) === null && (await text('.note-send')) === null, JSON.stringify(seen))
  check('the bottom line says where they went', /Your 2 notes go to the AI in your chat together/.test(await statusLine()), await statusLine())
  // marking a note as sent is not something to undo: one undo takes away the last NOTE, not the mark
  await act('undo')
  notes = await notesNow()
  check('marking notes as sent made no undo step of its own', notes.length === 2, `${notes.length} notes after one undo`)
  await act('redo')
  notes = await notesNow()

  // ---- answers, and sending again ----
  msg = await refused('sendNotes', {})
  check('with nothing waiting, Send says so', /No note is waiting/.test(msg || ''), msg)
  check('notes that were handed over and got no answer can be sent once more', /3 without an answer/.test((await text('.send-again')) || ''), String(await text('.send-again')))
  await act('replyNote', { id: notes[0].id, reply: 'Trimmed it.', resolved: true })
  await act('replyNote', { id: notes[1].id, reply: 'How much bigger?' })
  how = await act('getNoteSending')
  check('a note with a reply no longer counts as unanswered', how.unanswered === 1 && /1 without an answer/.test((await text('.send-again')) || ''), JSON.stringify(how))
  w = watch()
  await sleep(2600)
  await press('.send-again')
  got = await within(w, 4000)
  check('"Send again" hands over only the one without an answer', got?.status === 'notes' && got.notes.length === 1 && got.notes[0].id === notes[2].id, JSON.stringify(got?.notes?.map((n) => n.text)))

  // ---- "each one right away", chosen in the AI panel ----
  await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => (b.title || '').startsWith('What the AI')).click()`)
  await sleep(200)
  const choice = await evaluate(`(() => { const s = document.querySelector('.helper.send select'); if (!s) return null; const was = s.value; s.value = 'now'; s.dispatchEvent(new Event('change', { bubbles: true })); return { was, options: [...s.options].map((o) => o.textContent) } })()`)
  await sleep(400)
  how = await act('getNoteSending')
  check('the AI panel has the choice, and it starts on "together"', choice?.was === 'hold' && choice.options.length === 2 && /together, when I press Send notes/.test(choice.options[0]) && /right away/.test(choice.options[1]) && how.mode === 'now', JSON.stringify(choice))
  w = watch()
  await sleep(2600)
  await write('Add music from here', 10)
  got = await within(w, 4000)
  notes = await notesNow()
  check('with "right away" a saved note goes at once, as it used to', got?.status === 'notes' && got.notes.length === 1 && got.notes[0].text === 'Add music from here' && !!notes.find((n) => n.text === 'Add music from here').sent && (await text('.send-notes')) === null, JSON.stringify(got?.notes?.map((n) => n.text)))
  await evaluate(`location.reload()`)
  await sleep(2500)
  await evaluate(`(window.confirm = () => true, 1)`)
  how = await act('getNoteSending')
  check('the choice is kept with the editor (the window was loaded again)', how.mode === 'now', JSON.stringify(how))
  await act('setNoteSending', { mode: 'hold' })
  msg = await refused('setNoteSending', { mode: 'sometimes' })
  check('a choice that does not exist is refused in words', /"hold"/.test(msg || '') && /"now"/.test(msg || ''), msg)

  // ---- the AI picked in "New notes go to" is not on this computer: the notes come back ----
  await act('newProject')
  await evaluate(`window.api.testNoAi(true)`)
  await evaluate(`window.api.setAiHelper('claude').then((a) => window.__vedit.agent(a))`)
  await act('addNote', { text: 'Fade out at the end', author: 'user', time: 1 })
  await act('addNote', { text: 'Louder voice', author: 'user', time: 2 })
  const sent = await act('sendNotes')
  await sleep(700)
  how = await act('getNoteSending')
  check('sending to an AI that cannot be found says who it was for, and the notes are waiting again', sent.sent === 2 && sent.to === 'Claude Code' && how.waiting === 2 && how.queued === 0 && (await notesNow()).every((n) => !n.sent), JSON.stringify({ sent, how }))
  await evaluate(`window.api.setAiHelper('off').then((a) => window.__vedit.agent(a))`)
  await evaluate(`window.api.testNoAi(false).then((a) => window.__vedit.agent(a))`)

  // ---- what a chat is told when several arrive (through the AI tools, as a chat gets it) ----
  tools = startTools()
  await tools.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  tools.server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const list = (await tools.rpc('tools/list', {})).result.tools
  check('the watch tool says that notes usually come several at once', /SEVERAL AT ONCE/.test(list.find((t) => t.name === 'wait_for_notes').description) && /getNoteSending/.test(list.find((t) => t.name === 'run_action').description))
  let handed = tools.call('wait_for_notes', { wait_seconds: 20 })
  await sleep(1500)
  await act('sendNotes')
  let said = await handed
  check('two notes sent together reach the chat in ONE answer, with how to treat a batch in front', said.includes('sent TOGETHER') && said.includes('Read every note and the whole timeline') && said.includes('Fade out at the end') && said.includes('Louder voice') && said.indexOf('sent TOGETHER') < said.indexOf('Fade out at the end'), said.slice(0, 200))
  handed = tools.call('wait_for_notes', { wait_seconds: 20 })
  await sleep(2600)
  await act('addNote', { text: 'One more thing', author: 'user', time: 3 })
  await act('sendNotes')
  said = await handed
  check('a single note comes without the batch words', said.includes('One more thing') && !said.includes('sent TOGETHER'), said.slice(0, 200))
} finally {
  tools?.stop()
  // (never leave the test copy pointing at a real AI, or behaving as if none were installed)
  await evaluate(`window.api.setAiHelper('off')`).catch(() => {})
  await evaluate(`window.api.testNoAi(false)`).catch(() => {})
  await evaluate(`window.api.setNoteSending('hold')`).catch(() => {})
  await act('newProject').catch(() => {})
  await evaluate(`window.api.setAiHelper(${JSON.stringify(before?.helper === 'claude' || before?.helper === 'codex' ? before.helper : 'off')}).then((a) => window.__vedit.agent(a))`).catch(() => {})
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
