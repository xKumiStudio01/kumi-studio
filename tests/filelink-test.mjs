// Project files and Windows: a double-click on a project starts the editor, and project files
// wear an icon of their own. The editor writes its own entry into this Windows user's list of
// "which program opens which kind of file" when the owner says yes (the start screen asks once,
// Help has the button) and takes it out again on a no.
// A TEST COPY writes an entry of its OWN (another ending, another id): this suite checks that
// the real one, for .vedit, is exactly as it was before.
// TEST copy (port 3276).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { PRODUCT, ROOT } from './paths.mjs'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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
const spot = (sel) =>
  evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
const click = async (sel) => {
  const at = await spot(sel)
  if (!at) throw new Error(`nothing to click: ${sel}`)
  await sleep(150)
  const now = await spot(sel)
  await input([{ type: 'mouseMove', x: now.x, y: now.y }, { type: 'mouseDown', x: now.x, y: now.y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: now.x, y: now.y, button: 'left', clickCount: 1 }])
  await sleep(900)
}

// ---- Windows' list, read the way anyone can: reg.exe
const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
const reg = (...args) => {
  try { return execFileSync(REG, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
}
const valueOf = (key, name) => {
  const out = reg('query', key, ...(name ? ['/v', name] : ['/ve']))
  const m = out ? /REG_SZ[ \t]+(.*?)\r?$/m.exec(out) : null
  return m ? m[1].trim() : null
}
const CLASSES = 'HKCU\\Software\\Classes'
const KIND = `${CLASSES}\\${PRODUCT.replace(/[^A-Za-z0-9]/g, '')}.Test3276`
const ENDING = `${CLASSES}\\.vedit-test3276`
const REAL_KIND = `${CLASSES}\\${PRODUCT.replace(/[^A-Za-z0-9]/g, '')}.Project`
// everything Windows holds for real project files, as one text (to see that a test changes none of it)
const real = () => `${reg('query', `${CLASSES}\\.vedit`, '/s') || 'nothing'}|${reg('query', REAL_KIND, '/s') || 'nothing'}`

if (process.platform !== 'win32') {
  console.log('SKIP  this is about Windows')
  console.log('\nall passed')
  process.exit(0)
}

const realBefore = real()
const startBefore = await evaluate(`window.api.getStart()`)
try {
  // ---- the icon: made from the one drawing, a different picture from the program's
  {
    const require = createRequire(import.meta.url)
    const { markSvg, fileSvg } = require(`${ROOT}/packaging/icon/mark.cjs`)
    const ico = fs.readFileSync(`${ROOT}/src/renderer/public/project.ico`)
    const count = ico.readUInt16LE(4)
    const sizes = [...Array(count)].map((_, i) => ico[6 + i * 16] || 256)
    check('project files have an icon of their own, in the seven sizes Windows asks for', ico.readUInt16LE(2) === 1 && sizes.join() === '16,24,32,48,64,128,256', sizes.join())
    check('it is drawn in the same place as the program\'s icon, and is another picture', typeof fileSvg === 'function' && fileSvg(256) !== markSvg(256) && /polygon/.test(fileSvg(16)) && !ico.equals(fs.readFileSync(`${ROOT}/src/renderer/public/icon.ico`)))
    const make = fs.readFileSync(`${ROOT}/packaging/make-app.mjs`, 'utf8')
    check('a packaged copy gets the icon as a real file beside its tools', /project\.ico/.test(make) && /'resources', 'project\.ico'/.test(make))
  }

  // ---- as found: nothing is set for the test copy
  await evaluate(`window.api.setFileLink(false)`)
  await evaluate(`window.api.testFileLink({ ask: false, forget: true })`)
  let link = await act('getFileLink')
  check('at first Windows knows nothing: the state is "none", nobody was asked', link.can === true && link.state === 'none' && link.answer === null && valueOf(ENDING) === null, link.text)
  check('and the editor says so in a sentence', /does not know yet/.test(link.text) && link.text.includes(PRODUCT))
  check('a test copy does not ask on the start screen by itself', link.ask === false)

  // ---- yes
  link = await act('setFileLink', { on: true })
  const command = valueOf(`${KIND}\\shell\\open\\command`) || ''
  const program = (/^"([^"]+)"/.exec(command) || [])[1] || ''
  check('saying yes writes the entry: the ending names the kind, the kind names this copy\'s program and "%1"', link.done === true && link.state === 'ours' && valueOf(ENDING) === path.basename(KIND) && fs.existsSync(program) && /"%1"$/.test(command), path.basename(program))
  const icon = (valueOf(`${KIND}\\DefaultIcon`) || '').replace(/,0$/, '')
  check('the kind has a name for Explorer and an icon file that is really there', valueOf(KIND) === `${PRODUCT} project` && /project\.ico$/.test(icon) && fs.existsSync(icon) && fs.readFileSync(icon).equals(fs.readFileSync(`${ROOT}/src/renderer/public/project.ico`)))
  check('the answer is remembered, and the sentence says what a double-click does now', link.answer === 'yes' && /double-click/.test(link.text) && (await act('getFileLink')).text.includes('opens it in'))
  check('the entry for real project files was not touched', real() === realBefore)

  // ---- the folder was moved, or another copy took the entry
  reg('add', `${KIND}\\shell\\open\\command`, '/ve', '/d', '"C:\\Somewhere else\\Old copy\\Other.exe" "%1"', '/f')
  link = await act('getFileLink')
  check('an entry that names another place is seen as another copy, by its folder\'s name', link.state === 'other' && link.other === 'Old copy' && /another copy/.test(link.text), link.text)
  link = await act('setFileLink', { on: true })
  check('and saying yes again makes it this copy', link.state === 'ours' && (valueOf(`${KIND}\\shell\\open\\command`) || '') === command)

  // ---- Help: the group and its buttons
  await evaluate(`(() => { const b = [...document.querySelectorAll('.rightcol button')].find((x) => x.textContent.trim() === 'Help'); if (b) b.click(); return 1 })()`)
  await sleep(600)
  const help = () => evaluate(`(() => { const e = document.querySelector('.help-link'); return e ? { state: e.dataset.link, text: e.querySelector('p').textContent, buttons: [...e.querySelectorAll('button')].map((b) => b.textContent.trim()) } : null })()`)
  let h = await help()
  check('Help has "Project files in Windows": it says how things are and offers to take it away', !!h && h.state === 'ours' && /opens it in/.test(h.text) && h.buttons.join() === 'Take it away again', h && h.buttons.join(' | '))
  await click('[data-link-set="off"]')
  h = await help()
  check('"Take it away again" takes the entry out of Windows, and the button becomes the offer', valueOf(ENDING) === null && valueOf(KIND) === null && reg('query', KIND) === null && h.state === 'none' && h.buttons.join() === 'Open projects with a double-click', h.buttons.join(' | '))
  check('that is remembered as a no', (await act('getFileLink')).answer === 'no')
  await click('[data-link-set="on"]')
  h = await help()
  check('the button in Help sets it up again', h.state === 'ours' && valueOf(ENDING) === path.basename(KIND))
  // ---- Help's "About this editor" says which version this is and where the editor lives
  {
    const pkg = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8'))
    const lives = await evaluate(`(() => { const e = document.querySelector('.help-lives'); return e ? { version: e.dataset.version, home: e.dataset.home, text: e.textContent, button: !!e.querySelector('[data-home-open]') } : null })()`)
    check('Help, "About this editor", names the version and the editor\'s own page', !!lives && /^\d+\.\d+\.\d+/.test(lives.version) && lives.text.includes(lives.version) && lives.home === String(pkg.homepage).replace(/\/+$/, '') && lives.text.includes(lives.home) && lives.button, lives ? `${lives.version} ${lives.home}` : 'not there')
    check('the button asks for that one page (a test copy opens no browser)', (await evaluate(`window.api.openHome()`)) === lives.home)
  }
  await shot('filelink-help')
  await act('setFileLink', { on: false })

  // ---- the start screen asks once
  await evaluate(`window.api.testFileLink({ ask: true, forget: true })`)
  await evaluate(`window.api.testStart(true)`)
  await evaluate(`window.api.setStartShown(true)`)
  await reload()
  const ask = () =>
    evaluate(`(() => { const e = document.querySelector('.start-link'); if (!e) return null; const fits = [...document.querySelectorAll('.start button, .start h1, .start label')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5 }); return { text: e.textContent, buttons: [...e.querySelectorAll('button')].map((b) => b.textContent.trim()), fits } })()`)
  // (an answer goes through several calls of reg.exe: wait for the question to go, not for a fixed time)
  const answered = async () => { for (let i = 0; i < 40 && (await ask()) !== null; i++) await sleep(200) }
  let a = await ask()
  check('nobody was asked and nothing is set: the start screen asks, with a yes and a no', !!a && /double-click/.test(a.text) && a.buttons.join() === 'Yes, set it up,No, thanks', a && a.buttons.join(' | '))
  check('and everything on the start screen still fits the window', !!a && a.fits)
  await shot('filelink-start')
  await click('[data-start="link-yes"]')
  await answered()
  check('Yes sets it up, and the question is gone', (await ask()) === null && valueOf(ENDING) === path.basename(KIND) && (await act('getFileLink')).state === 'ours')
  await reload()
  check('it is not asked again at the next start', (await ask()) === null && (await evaluate(`!!document.querySelector('.start')`)))
  await act('setFileLink', { on: false })
  await evaluate(`window.api.testFileLink({ forget: true })`)
  await reload()
  a = await ask()
  check('(asked afresh)', !!a)
  await click('[data-start="link-no"]')
  await answered()
  check('No writes nothing into Windows and is remembered', (await ask()) === null && valueOf(ENDING) === null && (await act('getFileLink')).answer === 'no')
  await reload()
  check('after a no it is never asked again', (await ask()) === null)

  check('from start to end the entry for real project files stayed exactly as it was', real() === realBefore)
} finally {
  // as other suites expect it: nothing of the test's in Windows, no answer kept, no start screen
  await evaluate(`window.api.setFileLink(false)`).catch(() => {})
  await evaluate(`window.api.testFileLink({ ask: false, forget: true })`).catch(() => {})
  await evaluate(`window.api.testStart(false)`).catch(() => {})
  await evaluate(`window.api.setStartShown(${startBefore.atStart !== false})`).catch(() => {})
  // (the page remembers from its last load whether the start screen was up at the start: load
  // it once more, now that a test copy starts without it again, as the next suite expects)
  await reload().catch(() => {})
  await act('showStart', { on: false }).catch(() => {})
  await evaluate(`(() => { const b = [...document.querySelectorAll('.rightcol button')].find((x) => x.textContent.trim() === 'AI'); if (b) b.click(); return 1 })()`).catch(() => {})
  reg('delete', KIND, '/f')
  reg('delete', ENDING, '/f')
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
