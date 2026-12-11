// The start screen: New project / Open a project / Pair with an AI (optional) / Recent projects.
// It lies over the editor when the editor starts (never in a test copy unless asked, and not
// when the editor was started with a project), goes away with its buttons, with Esc and by
// itself when a project is opened some other way, and keeps no key from reaching the editor
// under it. The list of projects opened lately is the editor's (its data folder), newest first,
// shows a folder's NAME only, and says when a file is not there any more.
// TEST copy (port 3276).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'welcome', 'welcome/Holiday film', 'welcome/Shop advert']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const reload = async () => {
  await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
  await sleep(2500)
  for (let i = 0; i < 40; i++) {
    try { if ((await act('listRules')).count >= 0) break } catch { await sleep(300) }
  }
  await sleep(700)
  await evaluate(`(window.confirm = () => true, 1)`)
}
const clickAt = async (at, button = 'left') => {
  await input([{ type: 'mouseMove', x: at.x, y: at.y }, { type: 'mouseDown', x: at.x, y: at.y, button, clickCount: 1 }, { type: 'mouseUp', x: at.x, y: at.y, button, clickCount: 1 }])
  await sleep(350)
}
// the middle of the first element that fits a selector (and, when given, holds the words)
const spot = (sel, words = '') =>
  evaluate(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => !${JSON.stringify(words)} || x.textContent.includes(${JSON.stringify(words)})); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
const click = async (sel, words = '') => {
  const at = await spot(sel, words)
  if (!at) throw new Error(`nothing to click: ${sel} ${words}`)
  await clickAt(at)
}
const key = async (keyCode) => {
  await input([{ type: 'keyDown', keyCode }, { type: 'keyUp', keyCode }])
  await sleep(300)
}
const up = () => evaluate(`!!document.querySelector('.start')`)
// what the start screen shows
const look = () =>
  evaluate(`(() => {
    const s = document.querySelector('.start')
    if (!s) return null
    const rows = [...s.querySelectorAll('.start-row')].map((r) => ({ name: r.querySelector('b').textContent, folder: r.querySelector('.start-open span').textContent, when: r.querySelector('.start-when').textContent, gone: r.classList.contains('gone'), off: r.querySelector('.start-open').disabled, hint: r.querySelector('.start-open').title }))
    const fits = [...s.querySelectorAll('button, h1, label')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5 })
    return { title: s.querySelector('h1').textContent, line: s.querySelector('.start-head p').textContent, big: [...s.querySelectorAll('.start-big b')].map((b) => b.textContent), rows, fits, sideways: s.scrollWidth > s.clientWidth + 1, tick: s.querySelector('.start-foot input').checked, foot: s.querySelector('.start-foot').textContent, text: s.innerText, pair: s.querySelector('.start-pair')?.textContent || '', focus: document.activeElement?.getAttribute('data-start') || '' }
  })()`)

const run = Date.now().toString(36)
const A = `${SCR}/welcome/Holiday film/holiday-${run}.vedit`.split('/').join(path.sep)
const B = `${SCR}/welcome/Shop advert/advert-${run}.vedit`.split('/').join(path.sep)
const version = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).version
const agentBefore = await evaluate(`window.api.getAgent()`)
const startBefore = await evaluate(`window.api.getStart()`)

try {
  await evaluate(`(window.confirm = () => true, 1)`)
  await act('newProject')
  await act('showStart', { on: false })

  // ================= a test copy stays as it was =================
  check('a test copy starts without the start screen (suites click on the editor)', (await evaluate(`window.api.startAtLaunch`)) === false && !(await up()))

  // ================= asked for: what it shows =================
  const first = await act('showStart')
  await sleep(400)
  let s = await look()
  check('showStart puts the start screen over the editor', !!s && first.shown === true, JSON.stringify(first).slice(0, 120))
  check('it has the three ways to begin', JSON.stringify(s.big) === JSON.stringify(['New project', 'Open a project…', 'Pair with an AI']), JSON.stringify(s.big))
  check('it says what the editor is in one line', s.title.length > 0 && /free video editor/i.test(s.line) && /alone/i.test(s.line), `${s.title} / ${s.line}`)
  check('it says the version and that it is free software', s.foot.includes(`Version ${version}`) && /free software/.test(s.foot), s.foot)
  check('everything on it fits the window, nothing runs off sideways', s.fits && !s.sideways)
  check('"New project" has the keyboard, so Enter starts', s.focus === 'new', s.focus)
  check('an AI is called optional, in words', /Optional/.test(s.text) && /by hand/.test(s.text))

  // ================= no key reaches the editor under it =================
  const marks = async () => ((await get('/state')).project.markers || []).length
  const m0 = await marks()
  await evaluate(`(document.activeElement?.blur(), 1)`)
  await key('M')
  check('a key pressed on the start screen does not reach the editor (M adds no marker)', (await marks()) === m0 && (await up()), `markers ${m0} -> ${await marks()}`)
  await key('Escape')
  check('Esc closes it', !(await up()))
  await key('M')
  check('(and with it closed, M does add a marker)', (await marks()) === m0 + 1)
  await act('newProject')

  // ================= New project =================
  await act('showStart')
  await sleep(300)
  await click('[data-start="new"]')
  const st = await get('/state')
  check('"New project" goes to an empty project', !(await up()) && !st.file && st.project.clips.length === 0 && (st.project.markers || []).length === 0)

  // ================= the projects opened lately =================
  await act('addText', { text: 'Holiday' })
  await act('saveTo', A)
  await act('newProject')
  await act('addText', { text: 'Advert' })
  await act('saveTo', B)
  await act('newProject')
  const listed = await act('showStart')
  await sleep(400)
  s = await look()
  const nameA = (listed.recent.find((r) => r.file === A) || {}).name
  const nameB = (listed.recent.find((r) => r.file === B) || {}).name
  check('a saved project is on the list, the newest first', !!nameA && !!nameB && s.rows[0].name === nameB && s.rows[1].name === nameA, JSON.stringify(s.rows.slice(0, 2).map((r) => r.name)))
  check('each says the NAME of its folder and when', s.rows[0].folder === 'Shop advert' && s.rows[1].folder === 'Holiday film' && s.rows[0].when === 'today', JSON.stringify(s.rows.slice(0, 2)))
  check('the whole path is only the hint, never in the words on screen (it can hold a user name)', s.rows[0].hint === B && !s.text.includes(path.dirname(B)) && !s.text.includes(os.userInfo().username + path.sep))
  check('with projects listed it still fits the window', s.fits && !s.sideways)
  await shot('welcome-start')

  await click('.start-row .start-open', nameA)
  await sleep(600)
  let now = await get('/state')
  check('a click on one opens it and the start screen steps aside', !(await up()) && now.file === A && now.project.clips.length === 1, String(now.file))
  const again = await act('showStart')
  check('the one just opened is first now', again.recent[0].file === A, again.recent[0].file)

  // opened some other way while the start screen is up (a project file double-clicked in Windows, an AI)
  await sleep(300)
  check('(the start screen can be put over an open project)', await up())
  await act('open', B)
  await sleep(500)
  now = await get('/state')
  check('a project opened some other way takes the start screen away', !(await up()) && now.file === B)

  // the menu on Open…
  const openBtn = await spot('.toolbar button', 'Open…')
  await clickAt(openBtn, 'right')
  const menu = await evaluate(`document.querySelector('.ctx-menu')?.innerText || ''`)
  check('right-click on Open… lists the projects opened lately and the start screen', menu.includes(nameA) && menu.includes(nameB) && menu.includes('Show the start screen'), menu.replace(/\n/g, ' | ').slice(0, 160))
  await click('.ctx-menu *', 'Show the start screen')
  await sleep(400)
  check('and its last item shows the start screen', await up())

  // ================= a project whose file is gone =================
  await act('showStart', { on: false })
  await act('newProject')
  fs.rmSync(B)
  await act('showStart')
  await sleep(400)
  s = await look()
  const rowB = s.rows.find((r) => r.name === nameB)
  check('a project whose file is gone is marked "not found" and cannot be clicked', !!rowB && rowB.gone && rowB.off && rowB.when === 'not found', JSON.stringify(rowB))
  check('its hint says why in words', /not where it was/.test(rowB.hint))
  const x = await evaluate(`(() => { const r = [...document.querySelectorAll('.start-row')].find((e) => e.getAttribute('data-recent') === ${JSON.stringify(nameB)}); const b = r.querySelector('.start-forget').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } })()`)
  await clickAt(x)
  s = await look()
  const left = await evaluate(`window.api.getStart()`)
  check('× takes it off the list', !s.rows.some((r) => r.name === nameB) && !left.recent.some((r) => r.file === B))
  check('and leaves the other project and its file alone', s.rows.some((r) => r.name === nameA) && fs.existsSync(A))

  // ================= Pair with an AI: optional, and true to this computer =================
  await evaluate(`window.api.testStart(true)`)
  await evaluate(`window.api.testNoAi(true)`)
  await reload()
  check('like any other copy, it is up when the editor starts', (await evaluate(`window.api.startAtLaunch`)) === true && (await up()))
  await click('[data-start="pair"]')
  s = await look()
  check('with no AI program on the computer it says so, and that nothing is missing', /No AI program was found/.test(s.pair) && /nothing is missing/.test(s.pair), s.pair.slice(0, 120))
  check('it gives the three steps and still fits', /circle/.test(s.pair) && /Send notes/.test(s.pair) && s.fits && !s.sideways)
  await shot('welcome-pair')
  await click('[data-start="ai-panel"]')
  const right = await evaluate(`({ ai: !!document.querySelector('.panel.ai'), none: !!document.querySelector('.ai-none') })`)
  check('"Show me the AI panel" closes it and opens the AI side', !(await up()) && right.ai && right.none, JSON.stringify(right))

  await evaluate(`window.api.testNoAi(false)`)
  await reload()
  if (agentBefore.available.claude || agentBefore.available.codex) {
    await click('[data-start="pair"]')
    s = await look()
    check('with an AI program on the computer it names it', /on this computer/.test(s.pair) && (/Claude Code/.test(s.pair) || /Codex/.test(s.pair)), s.pair.slice(0, 100))
  } else console.log('(no AI program on this computer: the "found" wording is not checked here)')

  // ================= "Show this when the editor starts" =================
  check('the tick is on to begin with', (await look()).tick === true)
  await click('.start-foot input')
  check('unticking it is kept by the editor at once', (await evaluate(`window.api.getStart()`)).atStart === false && (await look()).tick === false)
  await reload()
  check('and the editor then starts straight on the empty project', (await evaluate(`window.api.startAtLaunch`)) === false && !(await up()))
  await act('showStart')
  await sleep(400)
  check('it can still be asked for, and shows the tick off', (await look()).tick === false)
  await click('.start-foot input')
  check('ticking it again brings it back at the start', (await evaluate(`window.api.getStart()`)).atStart === true)
  await reload()
  check('(it is up again after a start)', await up())
  await click('[data-start="close"]')
  check('Close goes to the editor', !(await up()))
} finally {
  // as other suites expect it: no start screen, the owner's choice as it was, no test projects on the list
  await evaluate(`window.api.testStart(false)`).catch(() => {})
  await evaluate(`window.api.testNoAi(false)`).catch(() => {})
  await evaluate(`window.api.setStartShown(${startBefore.atStart !== false})`).catch(() => {})
  for (const f of [A, B]) await evaluate(`window.api.forgetRecent(${JSON.stringify(f)})`).catch(() => {})
  await act('showStart', { on: false }).catch(() => {})
  await evaluate(`(window.confirm = () => true, 1)`).catch(() => {})
  await act('newProject').catch(() => {})
  await evaluate(`(() => { const b = [...document.querySelectorAll('.rightcol button')].find((x) => x.textContent.trim() === 'AI'); if (b) b.click(); return 1 })()`).catch(() => {})
  for (const f of [A, B]) fs.rmSync(f, { force: true })
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
