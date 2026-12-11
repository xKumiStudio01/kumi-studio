// The editor's own icon and name: on the start screen, with the built page (the window's icon),
// and inside the program file, where Windows reads them for Explorer, the taskbar and Task
// Manager. TEST copy (port 3276).
//
// From the source folder the program file is Electron's own, so the suite gives a COPY of it
// the icon and the name (in the suite's own folder) and reads that back. With a packaged copy
// (VEDIT_TEST_APP) it reads the copy's own program file, which make-app has already changed.
import { PRODUCT, ROOT } from './paths.mjs'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const { exeLook, setExeLook } = await import(pathToFileURL(`${ROOT}/packaging/exe-resources.mjs`).href)
const { markSvg } = createRequire(import.meta.url)(`${ROOT}/packaging/icon/mark.cjs`)
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/icon`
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
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex')
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')

// ================= the drawing, and the files made from it =================
const SIZES = [16, 24, 32, 48, 64, 128, 256]
const ICO = `${ROOT}/src/renderer/public/icon.ico`
const ico = fs.readFileSync(ICO)
const inIco = []
for (let i = 0; i < ico.readUInt16LE(4); i++) {
  const e = 6 + i * 16
  const data = ico.subarray(ico.readUInt32LE(e + 12), ico.readUInt32LE(e + 12) + ico.readUInt32LE(e + 8))
  inIco.push({ size: ico[e] || 256, print: sha(data), png: data.readUInt32BE(0) === 0x89504e47 })
}
check('the icon file holds the seven sizes Windows asks for', String(inIco.map((p) => p.size)) === String(SIZES), inIco.map((p) => p.size).join(', '))
check('the small sizes are plain bitmaps, the large ones PNG', inIco.every((p) => p.png === p.size >= 64))
check('the start screen\'s mark is the drawing the icon is made from', fs.readFileSync(`${ROOT}/src/renderer/src/assets/mark.svg`, 'utf8') === markSvg(256))
const small = markSvg(16)
check('a small icon is drawn plainer than a large one (no edge line)', !small.includes('stroke=') && markSvg(256).includes('stroke='))

// ================= on the start screen =================
await act('showStart', { on: true })
await sleep(300)
const mark = await evaluate(`(() => { const m = document.querySelector('.start-screen .start-mark, .start-mark'); if (!m) return null; const r = m.getBoundingClientRect(); return { tag: m.tagName, w: Math.round(r.width), h: Math.round(r.height), natural: m.naturalWidth || 0, done: !!m.complete } })()`)
check('the start screen shows the mark, and the picture loaded', !!mark && mark.tag === 'IMG' && mark.done && mark.natural > 0 && mark.w === 60 && mark.h === 60, JSON.stringify(mark))
await act('showStart', { on: false })

// ================= with the built page: the window's icon =================
const app = process.env.VEDIT_TEST_APP
const built = app ? path.join(path.dirname(app), 'resources', 'app', 'out', 'renderer', 'icon.ico') : `${ROOT}/out/renderer/icon.ico`
check('the built editor carries the icon for its window', fs.existsSync(built) && fs.readFileSync(built).equals(ico), built.split(/[\\/]/).slice(-3).join('/'))
const main = fs.readFileSync(`${ROOT}/src/main/index.ts`, 'utf8')
check('the window is given that icon', /const ICON = path\.join\(__dirname, '\.\.\/renderer\/icon\.ico'\)/.test(main) && /icon: ICON/.test(main))

// ================= inside the program file =================
const WORDS = { FileDescription: PRODUCT, ProductName: PRODUCT, InternalName: PRODUCT, OriginalFilename: `${PRODUCT}.exe`, CompanyName: `the ${PRODUCT} authors` }
const says = (look) => Object.entries(WORDS).every(([k, v]) => look.strings[k] === v)
const windowsReads = (exe) => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$v = (Get-Item -LiteralPath '${exe.replace(/'/g, "''")}').VersionInfo; $v.FileDescription + '|' + $v.ProductName + '|' + $v.ProductVersion`], { encoding: 'utf8', timeout: 60000 })
  return (r.stdout || '').trim()
}
const version = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).version
if (app) {
  const look = exeLook(app)
  check('the packaged program says the editor\'s name, not Electron\'s', says(look), JSON.stringify(look.strings).slice(0, 200))
  check('it carries the editor\'s icon in all seven sizes', String(look.icons.map((i) => i.size)) === String(SIZES) && look.icons.every((p, i) => p.there && p.print === inIco[i].print))
  check('it says which Electron it is built on, and whose program the file is', /^Built on Electron \d/.test(look.strings.Comments || '') && /Electron/.test(look.strings.LegalCopyright || '') && /GitHub/.test(look.strings.LegalCopyright || ''), look.strings.Comments)
  check('Windows reads the same name and version from it', windowsReads(app) === `${PRODUCT}|${PRODUCT}|${version}`, windowsReads(app))
} else {
  const from = `${ROOT}/node_modules/electron/dist/electron.exe`
  const exe = `${OUT}/Sample.exe`
  fs.copyFileSync(from, exe)
  const before = exeLook(exe)
  check('Electron\'s own program calls itself Electron (so there is something to change)', before.strings.FileDescription === 'Electron' && !before.signed, before.strings.FileDescription)
  const wrote = setExeLook(exe, { ico, version, strings: { ...WORDS, FileVersion: version, ProductVersion: version, Comments: `Built on Electron ${before.strings.ProductVersion}` } })
  const after = exeLook(exe)
  check('the copy now says the editor\'s name', says(after) && after.strings.ProductVersion === version && after.number === `${version}.0`, `${after.strings.FileDescription}, ${after.number}`)
  check('and carries the editor\'s icon in all seven sizes, picture for picture', String(after.icons.map((i) => i.size)) === String(SIZES) && after.icons.every((p, i) => p.there && p.print === inIco[i].print), String(wrote.icons))
  check('words it was not asked to change are kept', after.strings.SquirrelAwareVersion === before.strings.SquirrelAwareVersion && after.strings.LegalCopyright === before.strings.LegalCopyright)
  check('every other resource (cursors, the manifest) came through untouched', before.others.length > 20 && String(before.others) === String(after.others), `${after.others.length} resources`)
  // the program itself: every byte from its first section up to the resources is the same
  const same = (a, b, start, end) => {
    const fa = fs.openSync(a, 'r')
    const fb = fs.openSync(b, 'r')
    const A = Buffer.alloc(8 << 20)
    const B = Buffer.alloc(8 << 20)
    let ok = true
    for (let at = start; ok && at < end; at += A.length) {
      const n = Math.min(A.length, end - at)
      fs.readSync(fa, A, 0, n, at)
      fs.readSync(fb, B, 0, n, at)
      ok = A.subarray(0, n).equals(B.subarray(0, n))
    }
    fs.closeSync(fa)
    fs.closeSync(fb)
    return ok
  }
  check('the program itself is byte for byte Electron\'s', before.at.resources === after.at.resources && same(from, exe, before.at.program, before.at.resources), `${Math.round((before.at.resources - before.at.program) / 1048576)} MB compared`)
  const grew = fs.statSync(exe).size - fs.statSync(from).size
  check('the file grew only by the room the larger icon needs', grew >= 0 && grew < 200000 && grew === after.at.room - before.at.room, `${grew} bytes`)
  const once = sha(fs.readFileSync(exe))
  setExeLook(exe, { ico, version, strings: WORDS })
  check('doing it a second time changes nothing', sha(fs.readFileSync(exe)) === once)
  check('Windows reads the same name and version from it', windowsReads(exe) === `${PRODUCT}|${PRODUCT}|${version}`, windowsReads(exe))

  // a signed program is left alone: pretend, by saying in the file's header that a signature follows
  const fd = fs.openSync(exe, 'r+')
  const head = Buffer.alloc(4096)
  fs.readSync(fd, head, 0, 4096, 0)
  const cert = head.readUInt32LE(0x3c) + 24 + 112 + 32
  const eight = Buffer.alloc(8)
  eight.writeUInt32LE(fs.statSync(exe).size - 512, 0)
  eight.writeUInt32LE(512, 4)
  fs.writeSync(fd, eight, 0, 8, cert)
  fs.closeSync(fd)
  const signedPrint = sha(fs.readFileSync(exe))
  let refused = ''
  try { setExeLook(exe, { ico, version, strings: WORDS }) } catch (e) { refused = e.message }
  check('a signed program is refused in words, and left exactly as it was', /signed/.test(refused) && sha(fs.readFileSync(exe)) === signedPrint && exeLook(exe).signed, refused.slice(0, 70))
  fs.rmSync(exe, { force: true })
  // something that is no program at all
  const text = `${OUT}/not-a-program.exe`
  fs.writeFileSync(text, 'just words '.repeat(400))
  let no = ''
  try { setExeLook(text, { ico, version, strings: WORDS }) } catch (e) { no = e.message }
  check('a file that is no program is refused in words', /not a Windows program/.test(no) && fs.readFileSync(text, 'utf8').startsWith('just words'), no)
  let noIcon = ''
  fs.copyFileSync(from, exe)
  const untouched = fs.statSync(exe).size
  try { setExeLook(exe, { ico: Buffer.from('not an icon'), version, strings: WORDS }) } catch (e) { noIcon = e.message }
  check('a broken icon file is refused, and the program is left as it was', /\.ico|icon/.test(noIcon) && fs.statSync(exe).size === untouched && exeLook(exe).strings.FileDescription === 'Electron', noIcon)
  fs.rmSync(exe, { force: true })
}

// ================= the packaging script uses it =================
const make = fs.readFileSync(`${ROOT}/packaging/make-app.mjs`, 'utf8')
check('make-app gives every copy the name and icon, and starts the program once to be sure', /setExeLook\(exe/.test(make) && /does not start any more/.test(make) && /the icon is missing/.test(make))

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
