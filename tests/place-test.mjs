// One data folder however the editor is started (src/main/place.ts). TEST copy (port 3276).
//
// A program installed as a Windows package gives what it starts a private copy of AppData. This
// suite tries, on folders it makes itself: finding out which place a start writes to, bringing
// home what a private place holds (settings, the recent list, each project's versions, the
// caches), and the note one start leaves for the next. A test copy never touches the real
// data folders. (The start that leaves a private place is tried in start-test.)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/place`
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

const D = (rel) => path.join(OUT, rel)
// files: { 'a/b.txt': 'text' | object (written as JSON) }
const make = (dir, files) => {
  for (const [rel, v] of Object.entries(files)) {
    const f = path.join(dir, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v))
  }
}
// "this folder was last used then": the date of the files at its top
const usedOn = (dir, day) => {
  const t = new Date(`2026-12-${day}T12:00:00Z`)
  for (const n of fs.readdirSync(dir)) if (fs.statSync(path.join(dir, n)).isFile()) fs.utimesSync(path.join(dir, n), t, t)
}
const tree = (dir) => {
  const out = []
  const walk = (d, rel) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      if (fs.statSync(p).isDirectory()) walk(p, `${rel}${n}/`)
      else out.push(`${rel}${n}`)
    }
  }
  if (fs.existsSync(dir)) walk(dir, '')
  return out
}
const text = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const join = (real, priv) => evaluate(`window.api.testJoin(${JSON.stringify(real)}, ${JSON.stringify(priv)})`)

// ================= which place does a start write to? =================
make(D('in/pk/One/LocalCache/Roaming'), { 'other/x.txt': 'x' })
make(D('in/pk/Two/LocalCache/Roaming'), { 'other/x.txt': 'x' })
make(D('in/pk/Three'), { 'no private place.txt': 'x' })
make(D('in/real/Roaming'), { 'other/x.txt': 'x' })
const where = (appData, packages) => evaluate(`window.api.testInside(${JSON.stringify(appData)}, ${JSON.stringify(packages)})`)
let r = await where(D('in/real/Roaming'), D('in/pk'))
check('a start whose AppData is the real one is told so', r === null, String(r))
r = await where(D('in/pk/Two/LocalCache/Roaming'), D('in/pk'))
check('a start whose AppData is a package\'s private copy is told which', !!r && path.resolve(r) === path.resolve(D('in/pk/Two/LocalCache/Roaming')), String(r && path.basename(path.dirname(path.dirname(r)))))
check('finding out leaves nothing behind', !tree(D('in')).some((f) => f.includes('.where-')), tree(D('in')).join(' | '))
r = await where(D('in/real/Roaming'), D('in/no such folder'))
check('a computer without packages: the real one', r === null)
const here = await where(process.env.APPDATA, path.join(process.env.LOCALAPPDATA, 'Packages'))
check('asked about this computer, the answer is nothing or a folder that is there', here === null || fs.existsSync(here), here ? 'this test copy runs inside a package' : 'this test copy runs outside every package')

// ================= bringing a private place home =================
const both = (real, priv) => {
  make(real, {
    'settings.json': { aiHelper: 'codex' },
    'recent.json': [
      { file: 'C:/films/b.vedit', name: 'b', at: '2026-12-09T10:00:00.000Z' },
      { file: 'C:/films/shared.vedit', name: 'shared', at: '2026-12-08T10:00:00.000Z' }
    ],
    'keys.json': 'only the real place has this',
    'history/aaa/index.json': { file: 'C:/films/b.vedit', entries: [{ id: 'v1', at: 100 }] },
    'history/aaa/v1.json.gz': 'b one',
    'history/both/index.json': { file: 'C:/films/shared.vedit', entries: [{ id: 'r1', at: 10 }, { id: 'x', at: 30 }] },
    'history/both/r1.json.gz': 'real one',
    'history/both/x.json.gz': 'in both',
    // (the browser's web cache and the editor's own caches share ONE folder: Windows does not
    // tell "Cache" from "cache", and the browser makes it first)
    'Cache/Cache_Data/index': 'real web cache',
    'Cache/proxies/one.mp4': 'the real copy',
    'Cache/visuals/r.jpg': 'a real picture',
    Preferences: 'real preferences',
    'Local Storage/leveldb/000.log': 'real page settings'
  })
  make(priv, {
    'settings.json': { aiHelper: 'claude' },
    'recent.json': [
      { file: 'C:/films/a.vedit', name: 'a', at: '2026-12-11T10:00:00.000Z' },
      { file: 'c:/FILMS/Shared.vedit', name: 'shared', at: '2026-12-10T10:00:00.000Z' }
    ],
    'styles.json': 'only the private place has this',
    'recovery.json': 'unsaved work',
    'history/zzz/index.json': { file: 'C:/films/a.vedit', entries: [{ id: 'z1', at: 50 }] },
    'history/zzz/z1.json.gz': 'a one',
    'history/both/index.json': { file: 'C:/films/shared.vedit', entries: [{ id: 'p1', at: 20 }, { id: 'x', at: 30 }] },
    'history/both/p1.json.gz': 'private one',
    'history/both/x.json.gz': 'in both',
    'Cache/Cache_Data/index': 'private web cache',
    'Cache/proxies/one.mp4': 'the private copy',
    'Cache/proxies/two.mp4': 'two',
    'Cache/clean/c.wav': 'cleaned',
    'Cache/visuals/p.jpg': 'a private picture',
    Preferences: 'private preferences',
    'Local Storage/leveldb/000.log': 'private page settings',
    'test-3276/keys.json': 'a test copy'
  })
}
const asideOf = (real, rel) => {
  const dir = path.join(real, 'set aside')
  const when = fs.existsSync(dir) ? fs.readdirSync(dir) : []
  return when.length === 1 ? text(path.join(dir, when[0], rel)) : null
}

// ---- A. the private place was used last
both(D('a/real'), D('a/priv'))
usedOn(D('a/real'), '09')
usedOn(D('a/priv'), '11')
r = await join(D('a/real'), D('a/priv'))
check('A. the private place is brought home', !!r && r.kept === 'private' && r.merged === 2 && r.aside === 1, JSON.stringify(r && { kept: r.kept, moved: r.moved, merged: r.merged, aside: r.aside }))
check('A. settings both had: those of the place used last stay, the other\'s are set aside', json(D('a/real/settings.json')).aiHelper === 'claude' && JSON.parse(asideOf(D('a/real'), 'settings.json') || '{}').aiHelper === 'codex', `${text(D('a/real/settings.json'))} / aside ${asideOf(D('a/real'), 'settings.json')}`)
let recent = json(D('a/real/recent.json'))
check('A. the recent lists are one: newest first, each project once', recent.map((x) => x.name).join(',') === 'a,shared,b' && recent[1].at.startsWith('2026-12-10'), recent.map((x) => `${x.name} ${x.at.slice(0, 10)}`).join(' | '))
check('A. versions only one place had are all there', text(D('a/real/history/aaa/v1.json.gz')) === 'b one' && text(D('a/real/history/zzz/z1.json.gz')) === 'a one' && json(D('a/real/history/zzz/index.json')).entries.length === 1)
let idx = json(D('a/real/history/both/index.json'))
check('A. a project with versions in both places has one list, oldest first, and every version\'s file', idx.entries.map((e) => e.id).join(',') === 'r1,p1,x' && idx.file === 'C:/films/shared.vedit' && ['r1', 'p1', 'x'].every((id) => fs.existsSync(D(`a/real/history/both/${id}.json.gz`))), idx.entries.map((e) => e.id).join(','))
check('A. the caches are one (a copy both had is kept once)', text(D('a/real/cache/proxies/one.mp4')) === 'the real copy' && text(D('a/real/cache/proxies/two.mp4')) === 'two' && text(D('a/real/cache/clean/c.wav')) === 'cleaned' && text(D('a/real/cache/visuals/r.jpg')) === 'a real picture' && text(D('a/real/cache/visuals/p.jpg')) === 'a private picture', tree(D('a/real')).filter((f) => /^cache\//i.test(f)).join(' | '))
check('A. in that same folder the browser keeps its web cache: the one used last stays', text(D('a/real/Cache/Cache_Data/index')) === 'private web cache')
check('A. what only one place had is there', text(D('a/real/keys.json')) === 'only the real place has this' && text(D('a/real/styles.json')) === 'only the private place has this' && text(D('a/real/recovery.json')) === 'unsaved work')
check('A. the browser part of the place used last stays', text(D('a/real/Preferences')) === 'private preferences' && text(D('a/real/Local Storage/leveldb/000.log')) === 'private page settings')
check('A. the private place keeps only the test copy\'s folder', tree(D('a/priv')).join('|') === 'test-3276/keys.json' && !fs.existsSync(D('a/priv.joining')), tree(D('a/priv')).join(' | '))
const afterA = tree(D('a/real')).join('|')
r = await join(D('a/real'), D('a/priv'))
check('A. a second time there is nothing to do, and nothing changes', r === null && tree(D('a/real')).join('|') === afterA && tree(D('a/priv')).join('|') === 'test-3276/keys.json')

// ---- B. the real place was used last
both(D('b/real'), D('b/priv'))
usedOn(D('b/real'), '11')
usedOn(D('b/priv'), '09')
r = await join(D('b/real'), D('b/priv'))
check('B. used last was the real place: its settings stay, the private ones are set aside', !!r && r.kept === 'real' && json(D('b/real/settings.json')).aiHelper === 'codex' && JSON.parse(asideOf(D('b/real'), 'settings.json') || '{}').aiHelper === 'claude', `${text(D('b/real/settings.json'))} / aside ${asideOf(D('b/real'), 'settings.json')}`)
check('B. its browser part stays too', text(D('b/real/Preferences')) === 'real preferences' && text(D('b/real/Local Storage/leveldb/000.log')) === 'real page settings' && text(D('b/real/Cache/Cache_Data/index')) === 'real web cache')
recent = json(D('b/real/recent.json'))
idx = json(D('b/real/history/both/index.json'))
check('B. lists, versions and caches are put together all the same', recent.map((x) => x.name).join(',') === 'a,shared,b' && idx.entries.map((e) => e.id).join(',') === 'r1,p1,x' && text(D('b/real/history/zzz/z1.json.gz')) === 'a one' && text(D('b/real/cache/proxies/two.mp4')) === 'two' && text(D('b/real/cache/visuals/r.jpg')) === 'a real picture' && text(D('b/real/cache/visuals/p.jpg')) === 'a private picture' && text(D('b/real/styles.json')) === 'only the private place has this')
check('B. the private place keeps only the test copy\'s folder', tree(D('b/priv')).join('|') === 'test-3276/keys.json')

// ---- C. there is no real folder yet
both(D('c/unused'), D('c/priv'))
r = await join(D('c/real'), D('c/priv'))
check('C. no real folder yet: everything arrives in a new one', !!r && r.kept === 'private' && json(D('c/real/settings.json')).aiHelper === 'claude' && json(D('c/real/recent.json')).length === 2 && text(D('c/real/history/both/p1.json.gz')) === 'private one' && !fs.existsSync(D('c/real/set aside')) && !fs.existsSync(D('c/real/test-3276')), tree(D('c/real')).length + ' files')

// ---- D. an editor has the real folder open
both(D('d/real'), D('d/priv'))
make(D('d/real'), { lockfile: '' })
let before = tree(D('d/real')).join('|') + '#' + tree(D('d/priv')).join('|')
r = await join(D('d/real'), D('d/priv'))
check('D. while an editor has the real folder open nothing is touched', r === null && tree(D('d/real')).join('|') + '#' + tree(D('d/priv')).join('|') === before && json(D('d/real/settings.json')).aiHelper === 'codex')

// ---- E. something in the private folder is open
both(D('e/real'), D('e/priv'))
before = tree(D('e/real')).join('|') + '#' + tree(D('e/priv')).join('|')
const held = fs.openSync(D('e/priv/history/zzz/index.json'), 'r+')
r = await join(D('e/real'), D('e/priv'))
check('E. while a file in the private folder is open nothing is moved at all, never half', r === null && tree(D('e/real')).join('|') + '#' + tree(D('e/priv')).join('|') === before && !fs.existsSync(D('e/priv.joining')))
fs.closeSync(held)
r = await join(D('e/real'), D('e/priv'))
check('E. once it is closed, the next start brings it home', !!r && text(D('e/real/history/zzz/z1.json.gz')) === 'a one' && tree(D('e/priv')).join('|') === 'test-3276/keys.json')

// ---- F. a join that was cut short is finished first
make(D('f/real'), { 'settings.json': { aiHelper: 'codex' }, 'history/aaa/index.json': { file: 'C:/films/b.vedit', entries: [{ id: 'v1', at: 100 }] } })
make(D('f/priv.joining'), { 'styles.json': 'left half-way', 'history/zzz/index.json': { file: 'C:/films/a.vedit', entries: [{ id: 'z1', at: 50 }] }, 'history/zzz/z1.json.gz': 'a one' })
r = await join(D('f/real'), D('f/priv'))
check('F. what a join that was cut short left is brought home too', !!r && text(D('f/real/styles.json')) === 'left half-way' && text(D('f/real/history/zzz/z1.json.gz')) === 'a one' && !fs.existsSync(D('f/priv.joining')) && !fs.existsSync(D('f/priv')))

// ---- G. nothing of the owner's in the private place
make(D('g/real'), { 'settings.json': { aiHelper: 'codex' } })
make(D('g/priv'), { Preferences: 'private preferences', 'Cache/Cache_Data/data_0': 'x', 'Cache/visuals/p.jpg': 'a picture', 'test-3276/keys.json': 'a test copy' })
before = tree(D('g/real')).join('|') + '#' + tree(D('g/priv')).join('|')
r = await join(D('g/real'), D('g/priv'))
check('G. a private place with only the browser\'s own files, caches and a test copy is left alone', r === null && tree(D('g/real')).join('|') + '#' + tree(D('g/priv')).join('|') === before)
r = await join(D('g/real'), D('g/no such folder'))
check('G. no private place: nothing happens, nothing is made', r === null && !fs.existsSync(D('g/no such folder')) && !fs.existsSync(D('g/no such folder.joining')))

// ================= the note one start leaves for the next =================
const came = (file) => evaluate(`window.api.testArrived(${JSON.stringify(file)})`)
const note = D('hop/hop.json')
make(D('hop'), { 'hop.json': { at: Date.now(), open: 'C:/films/a.vedit' } })
r = await came(note)
check('a fresh note is read (what to open) and taken away', !!r && r.open === 'C:/films/a.vedit' && !fs.existsSync(note), JSON.stringify(r))
make(D('hop'), { 'hop.json': { at: Date.now(), open: null } })
r = await came(note)
check('a note without a project still says "you were sent"', !!r && r.open === null && !fs.existsSync(note), JSON.stringify(r))
make(D('hop'), { 'hop.json': { at: Date.now() - 5 * 60 * 1000, open: 'C:/films/a.vedit' } })
r = await came(note)
check('an old note (its start gave up waiting) is not followed, and is taken away', r === null && !fs.existsSync(note))
r = await came(note)
check('no note: an ordinary start', r === null)
make(D('hop'), { 'hop.json': 'not a note at all' })
r = await came(note)
check('a note that cannot be read: an ordinary start', r === null)

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
