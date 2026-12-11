// What a beginner with no AI set up sees. From a tester of 0.1.4 (2026-12-09), an experienced
// editor with no Claude Code or Codex on his PC:
//  - "show keyboard shortcuts next to tool names, e.g. Razor (C)": every tool and main button
//    carries its key ON it (button[data-key], drawn by CSS so the button's own text is unchanged),
//    it follows the owner's own keys, and Help has the switch to hide them;
//  - "the app should work fully with no AI integration set up": the test copy is told to behave
//    as on a PC with neither program (window.api.testNoAi), and then the right-hand side opens on
//    Help, the AI panel says in plain words that nothing is missing, notes are the owner's own
//    list, nothing offers an AI that is not there, and an edit can be made and exported.
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim', 'firstlook']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/firstlook`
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
const state = async () => (await get('/state')).project
const reload = async () => {
  await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
  await sleep(2500)
  for (let i = 0; i < 40; i++) {
    try { if ((await act('listRules')).count >= 0) break } catch { await sleep(300) }
  }
  await sleep(700)
  await evaluate(`(window.confirm = () => true, 1)`)
}
const button = (text) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`
// what a button says, the key it carries, and what is really drawn after its text
const keyOn = (find) => evaluate(`(() => { const b = ${find}; if (!b) return null; const a = getComputedStyle(b, '::after'); return { text: b.textContent.trim(), key: b.dataset.key || '', drawn: a.content === 'none' ? '' : a.content.replace(/^"|"$/g, ''), shown: a.display !== 'none' && a.content !== 'none' } })()`)
const rightTab = (name) => evaluate(`(${button(name)}.click(), 1)`)
const sideTab = (name) => evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click(), 1)`)

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('resetShortcuts', {})
await evaluate(`window.api.setShowKeys(true)`)
await reload()

// ================= the keys, on the buttons =================
const want = [
  ['Select', 'V'], ['Ripple trim', 'B'], ['Roll', 'R'], ['Slip', 'Y'], ['Slide', 'U'], ['Razor', 'C'],
  ['+ Marker', 'M'], ['Snap', 'Shift + S'], ['Split', 'S'], ['Text', 'T'], ['{ In', 'I'], ['Out }', 'O'], ['◯ Note', 'N'], ['Help', 'F1']
]
const got = []
for (const [text, key] of want) {
  const k = await keyOn(button(text))
  if (!k || k.text !== text || k.key !== key || k.drawn !== key || !k.shown) got.push(`${text}: ${JSON.stringify(k)}`)
}
check('every tool and main button shows its key on it, and its own text is what it was (Razor C, Split S, In I ...)', got.length === 0, got.join(' | '))
const fit = await keyOn(`[...document.querySelectorAll('.tl-zoom button')].find((b) => b.textContent.trim() === 'Fit')`)
check("the timeline's Fit shows its key too", fit?.key === '\\' && fit.shown, JSON.stringify(fit))
const play = await keyOn(`document.querySelector('.transport-buttons .play')`)
check('the Play button shows Space', play?.key === 'Space' && play.shown, JSON.stringify(play))
let bar = await evaluate(`(() => { const t = document.querySelector('.toolbar'), l = document.querySelector('.tl-tools'); return { top: [t.scrollWidth, t.clientWidth], tools: [l.scrollWidth, l.clientWidth], win: innerWidth } })()`)
check('with the keys on them the two rows of buttons still fit the window', bar.top[0] <= bar.top[1] && bar.tools[0] <= bar.tools[1], JSON.stringify(bar))
await shot('firstlook-keys')
// the owner's own key shows instead
await act('setShortcut', { command: 'tool.razor', keys: ['G'] })
await sleep(200)
let k = await keyOn(button('Razor'))
check('a key the owner changed shows as the new key', k.key === 'G' && k.drawn === 'G', JSON.stringify(k))
await act('setShortcut', { command: 'tool.razor', keys: [] })
await sleep(200)
k = await keyOn(button('Razor'))
check('a command with no key shows none', k.key === '' && !k.shown, JSON.stringify(k))
await act('resetShortcuts', {})
await sleep(200)
check('and back to normal', (await keyOn(button('Razor'))).key === 'C')
// the switch in Help
await rightTab('Help')
await sleep(200)
const sw = await evaluate(`(() => { const i = document.querySelector('.help-showkeys input'); return i ? { on: i.checked, text: i.closest('label').textContent.trim() } : null })()`)
check('Help has the switch, on to begin with', sw?.on === true && /key on the button/.test(sw.text), JSON.stringify(sw))
await evaluate(`(document.querySelector('.help-showkeys input').click(), 1)`)
await sleep(200)
k = await keyOn(button('Razor'))
let kept = { cls: await evaluate(`document.querySelector('.app').className`), stored: await evaluate(`window.api.getShowKeys()`) }
check('switched off: no button shows a key any more, and that is remembered', !k.shown && k.text === 'Razor' && /no-keys/.test(kept.cls) && kept.stored === false, JSON.stringify({ k, kept }))
await reload()
k = await keyOn(button('Razor'))
check('it stays off after the editor is opened again', !k.shown, JSON.stringify(k))
await rightTab('Help')
await sleep(200)
await evaluate(`(document.querySelector('.help-showkeys input').click(), 1)`)
await sleep(200)
k = await keyOn(button('Razor'))
check('switched on again', k.shown && k.drawn === 'C' && (await evaluate(`window.api.getShowKeys()`)) === true, JSON.stringify(k))
await rightTab('AI')

// ================= no AI on this computer =================
const withAi = await evaluate(`window.api.getAgent()`)
try {
  const hidden = await evaluate(`window.api.testNoAi(true)`)
  check('(the test copy now behaves as on a PC with neither Claude Code nor Codex)', hidden.available.claude === false && hidden.available.codex === false, JSON.stringify(hidden.available))
  await evaluate(`window.api.setAiHelper('off')`)
  await reload()
  let right = await evaluate(`({ help: !!document.querySelector('.help-panel'), ai: !!document.querySelector('.panel.ai'), find: !!document.querySelector('.help-find') })`)
  check('the editor opens with Help on the right (the keys and mouse tricks), not a panel waiting for an AI', right.help && !right.ai && right.find, JSON.stringify(right))
  await shot('firstlook-no-ai')
  await rightTab('AI')
  await sleep(250)
  let ai = await evaluate(`(() => { const p = document.querySelector('.panel.ai'); const n = p?.querySelector('.ai-none'); const vis = (e) => !!e && getComputedStyle(e).display !== 'none'; return { head: p?.querySelector('.panel-head').textContent, none: n ? n.textContent : '', helper: vis(p?.querySelector('.helper')), meter: vis(p?.querySelector('.meter')), empty: !!p?.querySelector('.feed .empty'), button: !!n?.querySelector('button') } })()`)
  check('the AI panel says no AI is connected and none is needed, in plain words', /not connected/.test(ai.head) && /No AI is connected, and you do not need one/.test(ai.none) && /works by hand/.test(ai.none) && /guide/.test(ai.none), JSON.stringify(ai))
  check('and offers nothing that cannot work: no "New notes go to", no token count, no "when Claude or Codex works"', !ai.helper && !ai.meter && !ai.empty && ai.button, JSON.stringify(ai))
  await shot('firstlook-ai-panel')
  await evaluate(`(document.querySelector('.ai-none button').click(), 1)`)
  await sleep(200)
  check('its button leads to the keys', await evaluate(`!!document.querySelector('.help-panel')`))

  // an edit made by hand, start to finish
  await act('setSettings', { width: 640, height: 360, fps: 30 })
  const [m] = await act('importPaths', { paths: [clip] })
  await act('place', { mediaId: m.id, time: 0 })
  await act('seek', 2)
  await act('split')
  await act('addText', { text: 'NO AI NEEDED', time: 0, duration: 2 })
  let p = await state()
  check('importing, placing, cutting and a title all work', p.clips.filter((c) => c.mediaId === m.id).length === 4 && p.clips.some((c) => c.kind === 'text'), `${p.clips.length} clips`)
  const mp4 = `${OUT}/by-hand.mp4`
  fs.rmSync(mp4, { force: true })
  await act('setRange', { in: 0, out: 3 })
  await act('exportTo', { path: mp4, range: 'inout' })
  check('and the video exports', fs.existsSync(mp4) && fs.statSync(mp4).size > 20000, fs.existsSync(mp4) ? `${fs.statSync(mp4).size} bytes` : 'no file')

  // notes are the owner's own list
  await sideTab('Notes')
  await sleep(200)
  let notes = await evaluate(`({ watch: document.querySelector('.notes-list .watch')?.textContent || '', rules: !!document.querySelector('.notes-list .rules'), empty: document.querySelector('.notes-list .empty')?.textContent || '' })`)
  check('the Notes tab says notes stay here as a list of things to fix, and does not show rules for an AI', /No AI is connected, so notes stay here/.test(notes.watch) && !notes.rules && /list of things to fix/.test(notes.empty) && !/The AI reads/.test(notes.empty), JSON.stringify(notes))
  await act('seek', 1)
  await evaluate(`(${button('◯ Note')}.click(), 1)`)
  await sleep(300)
  const box = await evaluate(`(() => { const k = document.querySelector('.notebar .note-keep'); return { bar: !!document.querySelector('.notebar'), keep: !!k && getComputedStyle(k).display !== 'none', tip: ${button('◯ Note')}?.title || '' } })()`)
  check('the note box does not offer "Remember for every video" (that is for an AI)', box.bar && !box.keep, JSON.stringify(box))
  await evaluate(`(${button('Cancel')}.click(), 1)`)
  await sleep(200)
  const tip = await evaluate(`${button('◯ Note')}.title`)
  check('the Note button says the note is for yourself', /for yourself/.test(tip) && !/for the AI/.test(tip), tip)
  await act('addNote', { text: 'Trim the pause here', author: 'user' })
  await sleep(300)
  let row = await evaluate(`(() => { const n = document.querySelector('.notes-list .note'); return n ? { text: n.querySelector('.note-text').textContent, keep: !!n.querySelector('.chip.keep'), chips: [...n.querySelectorAll('.chip')].map((c) => c.textContent.trim()) } : null })()`)
  check('a note is kept, with Done and no "Remember"', row?.text === 'Trim the pause here' && !row.keep && row.chips.includes('Done'), JSON.stringify(row))
  await evaluate(`([...document.querySelectorAll('.notes-list .note .chip')].find((c) => c.textContent.trim() === 'Done').click(), 1)`)
  await sleep(200)
  p = await state()
  check('Done ticks it off', p.notes.length === 1 && p.notes[0].resolved === true)
  await rightTab('AI')
  await sleep(250)
  ai = await evaluate(`(() => { const p = document.querySelector('.panel.ai'); return { none: !!p.querySelector('.ai-none'), feed: p.querySelector('.feed').textContent } })()`)
  check('saving a note brought no complaint about a missing AI', ai.none && !/was not found|not installed/.test(ai.feed), ai.feed.slice(-160))
} finally {
  await evaluate(`window.api.testNoAi(false)`)
  await evaluate(`window.api.setAiHelper(${JSON.stringify(withAi.helper)})`)
}

// ================= and with an AI on the computer, as before =================
await act('newProject')
await reload()
const back = await evaluate(`window.api.getAgent()`)
if (back.available.claude || back.available.codex) {
  const right = await evaluate(`(() => { const p = document.querySelector('.panel.ai'); const vis = (e) => !!e && getComputedStyle(e).display !== 'none'; return { ai: !!p, none: !!p?.querySelector('.ai-none'), helper: vis(p?.querySelector('.helper')), meter: vis(p?.querySelector('.meter')) } })()`)
  check('with Claude Code or Codex on the computer the right side opens on the AI panel, as it always did', right.ai && !right.none && right.helper && right.meter, JSON.stringify(right))
  await sideTab('Notes')
  await sleep(200)
  check('and the Notes tab has the rules again', await evaluate(`!!document.querySelector('.notes-list .rules')`))
  await sideTab('Media')
} else console.log('     (no AI on this computer at all: the "with an AI" checks are left out)')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
