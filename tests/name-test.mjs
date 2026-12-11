// The editor's name (one name, the same wherever it is written down), and the one-time
// take-over of what a copy under its EARLIER name kept on the computer. TEST copy (port 3276).
//
// The take-over is tried on folders this suite makes itself: a test copy never touches the
// real data folders (see adoptEarlierData in src/main/paths.ts).
import { PRODUCT, ROOT, TEST_DATA } from './paths.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/name`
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
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')

// ================= one name, everywhere =================
const title = await evaluate(`document.title`)
check('the window carries the editor\'s name', title.endsWith(`— ${PRODUCT}`) && PRODUCT === 'Kumi Studio', title)
const inCode = /export const PRODUCT = '([^']+)'/.exec(fs.readFileSync(`${ROOT}/src/shared/product.ts`, 'utf8'))?.[1]
const inTools = /const NAME = '([^']+)'/.exec(fs.readFileSync(`${ROOT}/tools/vedit-mcp.mjs`, 'utf8'))?.[1]
const inPage = /<title>([^<]+)<\/title>/.exec(fs.readFileSync(`${ROOT}/src/renderer/index.html`, 'utf8'))?.[1]
check('the places that write the name down agree (package.json, the code, the page, the AI tools)', inCode === PRODUCT && inTools === PRODUCT && inPage === PRODUCT, [PRODUCT, inCode, inPage, inTools].join(' / '))
check('the test copy keeps its things in a folder under that name', fs.existsSync(TEST_DATA) && fs.readdirSync(TEST_DATA).length > 0 && TEST_DATA.includes(PRODUCT))

// ================= what the earlier name kept moves over, once =================
const adopt = (now, earlier) => evaluate(`window.api.testAdopt(${JSON.stringify(now)}, ${JSON.stringify(earlier)})`)
const tree = (dir) => {
  const out = []
  const walk = (d, rel) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      if (fs.statSync(p).isDirectory()) walk(p, `${rel}${n}/`)
      else out.push(`${rel}${n}=${fs.readFileSync(p, 'utf8')}`)
    }
  }
  if (fs.existsSync(dir)) walk(dir, '')
  return out.join(' | ')
}
// what an older copy leaves: settings, the recent list, versions of a project, a cache
const makeOld = (dir, extra = {}) => {
  const files = { 'settings.json': '{"aiHelper":"off"}', 'recent.json': '[1]', 'history/abc/index.json': 'versions', 'cache/proxies/a.bin': 'copy', ...extra }
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), text)
  }
  return tree(dir)
}
const D = (n) => path.join(OUT, n)

// 1. the usual case: the new name has no folder yet
let before = makeOld(D('a/Old name'))
let r = await adopt(D('a/New name'), [D('a/Old name')])
check('first start under the new name: the whole folder moves over (settings, recent list, versions, caches)', r === D('a/Old name') && tree(D('a/New name')) === before && !fs.existsSync(D('a/Old name')), tree(D('a/New name')).slice(0, 110))
r = await adopt(D('a/New name'), [D('a/Old name')])
check('a second start moves nothing and harms nothing', r === null && tree(D('a/New name')) === before)

// 2. the new folder is there, but empty
before = makeOld(D('b/Old name'))
fs.mkdirSync(D('b/New name'), { recursive: true })
r = await adopt(D('b/New name'), [D('b/Old name')])
check('an empty folder under the new name takes it over just the same', r === D('b/Old name') && tree(D('b/New name')) === before && !fs.existsSync(D('b/Old name')) && !fs.existsSync(D('b/Old name') + '.moving'))

// 3. test copies have been here under both names: their folders are no reason to skip, and none is lost
makeOld(D('c/Old name'), { 'test-3276/keys.json': 'old test' })
fs.mkdirSync(D('c/New name/test-3276'), { recursive: true })
fs.writeFileSync(D('c/New name/test-3276/keys.json'), 'new test')
r = await adopt(D('c/New name'), [D('c/Old name')])
check('with test copies\' folders on both sides: the real things move, each test folder stays where it was', r === D('c/Old name') && tree(D('c/New name')) === 'cache/proxies/a.bin=copy | history/abc/index.json=versions | recent.json=[1] | settings.json={"aiHelper":"off"} | test-3276/keys.json=new test' && tree(D('c/Old name')) === 'test-3276/keys.json=old test', `${tree(D('c/Old name'))}`)

// 4. the new name has been used already: hands off
before = makeOld(D('d/Old name'))
fs.mkdirSync(D('d/New name'), { recursive: true })
fs.writeFileSync(D('d/New name/settings.json'), 'mine')
r = await adopt(D('d/New name'), [D('d/Old name')])
check('a folder under the new name that already holds something is left alone, and so is the old one', r === null && tree(D('d/New name')) === 'settings.json=mine' && tree(D('d/Old name')) === before)

// 5. the older copy is still open (one of its files is in use): nothing moves, not even a part
before = makeOld(D('e/Old name'))
const held = fs.openSync(D('e/Old name/history/abc/index.json'), 'r+')
r = await adopt(D('e/New name'), [D('e/Old name')])
const whileOpen = { r, old: tree(D('e/Old name')), neu: fs.existsSync(D('e/New name')) }
fs.mkdirSync(D('e2/New name'), { recursive: true })
makeOld(D('e2/Old name'))
const held2 = fs.openSync(D('e2/Old name/settings.json'), 'r+')
const r2 = await adopt(D('e2/New name'), [D('e2/Old name')])
const whileOpen2 = { r: r2, old: tree(D('e2/Old name')), neu: tree(D('e2/New name')) }
fs.closeSync(held)
fs.closeSync(held2)
check('while the older copy is open nothing is moved at all, never half', whileOpen.r === null && whileOpen.old === before && whileOpen.neu === false && whileOpen2.r === null && whileOpen2.old === before && whileOpen2.neu === '' && !fs.existsSync(D('e2/Old name') + '.moving'))
r = await adopt(D('e/New name'), [D('e/Old name')])
check('and once it is closed, the next first start takes everything over', r === D('e/Old name') && tree(D('e/New name')) === before)

// 6. nothing to take over
r = await adopt(D('f/New name'), [D('f/Never was'), D('f/Nor this')])
check('no older copy on the computer: nothing happens, nothing is made', r === null && !fs.existsSync(D('f/New name')))
// the earliest name in the list that is there wins
makeOld(D('g/Second name'))
r = await adopt(D('g/New name'), [D('g/First name'), D('g/Second name')])
check('of several earlier names, the first one that is there is taken', r === D('g/Second name') && fs.existsSync(D('g/New name/settings.json')))

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
