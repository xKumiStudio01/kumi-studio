// One data folder, however the editor is started.
//
// A program that is installed as a Windows package (the Claude desktop app is one) gives every
// program IT starts a PRIVATE copy of this Windows user's AppData, kept in the package's own
// folder (%LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming) and laid over the real one. An
// editor started from inside such a program (by a chat's open_editor, by a link in the chat)
// kept its settings, its list of recent projects, the versions of every project and its
// caches THERE; an editor started by double-click kept them in the real place; neither saw what
// the other wrote, and uninstalling the package would delete its private copy. So:
//
//  1. `inside` finds out which of the two this start is: it writes one small empty file into
//     AppData and looks in which place it landed (and takes it away again).
//  2. A packaged copy that finds itself inside starts itself AGAIN through Explorer, which is
//     outside every package (tried: a program started that way writes to the real AppData), and
//     ends (`hopOut`). Explorer passes nothing on, so what this start was asked to open travels
//     in a small file in ~/.vedit (the home folder is not private), which the new start reads
//     and takes away (`arrived`). The same file is what stops a second hop. When the new start
//     does not come up in time, this one goes on by itself, as it always did.
//  3. A start that is outside brings home what earlier starts left in private places
//     (`joinFolder`): when nobody has either folder open, and never half.
//
// Never for a test copy: it has a data folder of its own. (A test copy can PRETEND to be inside,
// VEDIT_TEST_HOP, so that a suite can try the hand-over; it then starts itself directly.)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app } from 'electron'
import { PRODUCT } from '../shared/product'
import { MAX_RECENT } from '../shared/start'
import { adoptEarlierData, EARLIER_NAMES } from './paths'

const isTestFolder = (n: string) => /^test-\d+$/.test(n)
// (this runs before the editor has a window or a clock of its own: a plain wait)
const wait = (ms: number) => {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  } catch {
    for (const until = Date.now() + ms; Date.now() < until; ) {
      /* wait */
    }
  }
}

// ---- 1. Which place does this start write to?
const packagesDir = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Packages')
// every package's private copy of AppData\Roaming that is there
export function privateRoots(packages: string): string[] {
  try {
    return fs
      .readdirSync(packages)
      .map((n) => path.join(packages, n, 'LocalCache', 'Roaming'))
      .filter((d) => fs.existsSync(d))
  } catch {
    return []
  }
}
// The private place this start's AppData really is, or null: it is the real one.
export function inside(appData: string, roots: string[]): string | null {
  const name = `.where-${process.pid}-${Date.now().toString(36)}`
  const probe = path.join(appData, name)
  try {
    fs.writeFileSync(probe, '')
  } catch {
    return null
  }
  try {
    return roots.find((root) => fs.existsSync(path.join(root, name))) ?? null
  } finally {
    try {
      fs.unlinkSync(probe)
    } catch {
      /* gone */
    }
  }
}

// ---- 2. Out of the private place
const hopFile = () => path.join(os.homedir(), '.vedit', process.env.VEDIT_PORT ? `hop-${process.env.VEDIT_PORT}.json` : 'hop.json')
const HOP_FRESH = 60 * 1000 // a note older than this is from a start that gave up waiting
const HOP_WAIT = 12 * 1000
// Did a start that found itself inside send this one? Then: what it was asked to open.
export function arrived(file = hopFile()): { open: string | null } | null {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.unlinkSync(file)
    if (!(Date.now() - Number(v.at) < HOP_FRESH)) return null
    return { open: typeof v.open === 'string' && v.open ? v.open : null }
  } catch {
    return null
  }
}
// Starts the editor again outside and waits until that start has taken the note. True: it has.
function hopOut(open: string | null, pretend: boolean): boolean {
  const file = hopFile()
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ at: Date.now(), open }))
    if (pretend) {
      const env = { ...process.env }
      delete env.VEDIT_TEST_HOP
      const args = process.argv.slice(1).filter((a) => !/\.vedit$/i.test(a))
      spawn(process.execPath, args, { env, detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [process.execPath], { detached: true, stdio: 'ignore' }).unref()
    }
    for (const until = Date.now() + HOP_WAIT; Date.now() < until; ) {
      wait(150)
      if (!fs.existsSync(file)) return true
    }
  } catch {
    /* no Explorer, or the home folder cannot be written: go on here */
  }
  try {
    fs.unlinkSync(file)
  } catch {
    /* gone */
  }
  return false
}

// ---- 3. Bringing home what a private place holds
// What Chromium keeps for itself in a data folder: nothing of the owner's is in these, so of two
// the one used last simply stays.
const INTERNAL = new Set(
  (
    'Code Cache|GPUCache|GPUPersistentCache|DawnGraphiteCache|DawnWebGPUCache|GrShaderCache|ShaderCache|' +
    'blob_storage|Session Storage|Shared Dictionary|shared_proto_db|VideoDecodeStats|Network|Extension State|' +
    'Local Storage|Local State|Preferences|DIPS|DIPS-wal|DIPS-shm|lockfile|Crashpad|Partitions|Service Worker|' +
    'WebStorage|IndexedDB|databases|TransportSecurity|Trust Tokens|Trust Tokens-journal|SharedStorage|' +
    'SharedStorage-wal|declarative_performance_observer.db|declarative_performance_observer.db-journal|' +
    'DevToolsActivePort|component_crx_cache|extensions_crx_cache|Dictionaries'
  ).split('|')
)
// The editor's own caches (lighter copies, small pictures, cleaned sound ...) are in "cache",
// and Chromium keeps its web cache in "Cache": to Windows that is ONE folder. In it, these
// are Chromium's; everything else is a cache of the editor's, whose files are named after
// what they were made from, so the two places' caches can simply be put together.
const CACHE_OWN = new Set(['Cache_Data', 'No_Vary_Search'])
// what a thing in the data folder is: 'internal' (Chromium's own: of two, the one used last
// stays), 'cache' (the editor's: put together), 'owner' (settings, lists, versions)
const kindOf = (rel: string): 'internal' | 'cache' | 'owner' => {
  const [top, next] = rel.split('/')
  if (top.toLowerCase() === 'cache') return next && CACHE_OWN.has(next) ? 'internal' : 'cache'
  return INTERNAL.has(top) ? 'internal' : 'owner'
}
const entries = (dir: string): string[] => {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
// is there anything of the owner's in it (not only Chromium's own files and test copies' folders)?
const worth = (dir: string) => entries(dir).some((n) => !isTestFolder(n) && kindOf(n) === 'owner')
// when a data folder was last used: the newest of the files at its top
const lastUsed = (dir: string) => {
  let at = 0
  for (const n of entries(dir)) {
    try {
      const s = fs.statSync(path.join(dir, n))
      if (s.isFile() && s.mtimeMs > at) at = s.mtimeMs
    } catch {
      /* gone meanwhile */
    }
  }
  return at
}
const sameFile = (a: string, b: string) => {
  try {
    const sa = fs.statSync(a)
    const sb = fs.statSync(b)
    return sa.size === sb.size && sa.size < 8 * 1024 * 1024 && fs.readFileSync(a).equals(fs.readFileSync(b))
  } catch {
    return false
  }
}
const writeWhole = (file: string, text: string) => {
  fs.writeFileSync(file + '.tmp', text, 'utf8')
  fs.renameSync(file + '.tmp', file)
}
// the two lists of recent projects become one: newest first, each project once
function joinRecent(from: string, into: string): void {
  const read = (f: string): { file: string; name?: string; at?: string }[] => {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'))
      return Array.isArray(v) ? v.filter((r) => r && typeof r.file === 'string' && r.file) : []
    } catch {
      return []
    }
  }
  const seen = new Set<string>()
  const all = [...read(into), ...read(from)]
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .filter((r) => {
      const k = path.resolve(r.file).toLowerCase()
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, MAX_RECENT)
  writeWhole(into, JSON.stringify(all, null, 2))
}
// one project's versions kept in both places: one list, oldest first (the versions' own files
// have moved or are moving beside it)
function joinIndex(from: string, into: string): void {
  const read = (f: string): { file?: string; entries: { id: string; at: number }[] } => {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'))
      return { file: v.file, entries: Array.isArray(v.entries) ? v.entries.filter((e: { id?: string; at?: number }) => e && e.id && Number.isFinite(e.at)) : [] }
    } catch {
      return { entries: [] }
    }
  }
  const a = read(into)
  const b = read(from)
  const have = new Set(a.entries.map((e) => e.id))
  const all = [...a.entries, ...b.entries.filter((e) => !have.has(e.id))].sort((x, y) => x.at - y.at)
  writeWhole(into, JSON.stringify({ file: a.file ?? b.file, entries: all }, null, 2))
}

export interface Joined {
  from: string
  kept: 'private' | 'real' // whose settings stayed where both had them: the place used last
  moved: number // only the private place had it
  merged: number // lists put together
  aside: number // both had it: the other one's is kept in "set aside"
}
function mergeInto(src: string, dst: string, rel: string, srcWins: boolean, aside: string, out: Joined): void {
  for (const n of entries(src)) {
    if (!rel && isTestFolder(n)) continue // a test copy's folder stays where it is
    const s = path.join(src, n)
    const d = path.join(dst, n)
    const r = rel ? `${rel}/${n}` : n
    const kind = kindOf(r)
    try {
      if (!fs.existsSync(d)) {
        fs.renameSync(s, d)
        if (kind === 'owner') out.moved++
        continue
      }
      const sDir = fs.statSync(s).isDirectory()
      const dDir = fs.statSync(d).isDirectory()
      if (sDir && dDir && kind !== 'internal') {
        mergeInto(s, d, r, srcWins, aside, out)
        try {
          fs.rmdirSync(s)
        } catch {
          /* something in it could not go */
        }
        continue
      }
      if (!sDir && !dDir) {
        if (r === 'recent.json') {
          joinRecent(s, d)
          fs.unlinkSync(s)
          out.merged++
          continue
        }
        if (/^history\/[^/]+\/index\.json$/.test(r)) {
          joinIndex(s, d)
          fs.unlinkSync(s)
          out.merged++
          continue
        }
        // (a cache file is named after what it was made from: the same name is the same thing)
        if (kind === 'cache' || sameFile(s, d)) {
          fs.unlinkSync(s)
          continue
        }
      }
      // both have it and the two cannot be put together: the one used last stays
      if (kind !== 'owner') {
        if (srcWins) {
          fs.rmSync(d, { recursive: true, force: true })
          fs.renameSync(s, d)
        } else fs.rmSync(s, { recursive: true, force: true })
        continue
      }
      const keep = path.join(aside, r)
      fs.mkdirSync(path.dirname(keep), { recursive: true })
      if (srcWins) {
        fs.renameSync(d, keep)
        fs.renameSync(s, d)
      } else fs.renameSync(s, keep)
      out.aside++
    } catch {
      /* it stays where it is: the next start tries again */
    }
  }
}
// What a private copy of the data folder (`priv`) holds goes into the real one (`real`).
// - Only when nobody has either open: an open editor keeps "lockfile" in its folder, and
//   Windows refuses the first step here (giving the private folder another name) while any
//   file in it is open. Then nothing happens, and a later start tries again.
// - What only the private place has moves. The recent lists and each project's list of
//   versions are put together. The caches are put together. Of settings both have, those of
//   the place that was USED LAST stay, and the other's are kept in "set aside\<when>" in the
//   real folder (nothing of the owner's is deleted).
// - A test copy's folder (test-<port>) stays in the private place.
// Returns what it did, or null when there was nothing to do or it could not be done now.
export function joinFolder(real: string, priv: string): Joined | null {
  const claimed = `${priv}.joining` // (also what a join that was cut short left: it is finished first)
  try {
    if (fs.existsSync(path.join(real, 'lockfile'))) return null
    if (!fs.existsSync(claimed)) {
      if (!worth(priv)) return null
      fs.renameSync(priv, claimed)
    }
    const srcWins = lastUsed(claimed) > lastUsed(real)
    fs.mkdirSync(real, { recursive: true })
    const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.')
    const out: Joined = { from: priv, kept: srcWins ? 'private' : 'real', moved: 0, merged: 0, aside: 0 }
    mergeInto(claimed, real, '', srcWins, path.join(real, 'set aside', stamp), out)
    // what is left (test copies' folders, anything that could not go) keeps the private name
    const left = entries(claimed)
    if (!left.length) fs.rmdirSync(claimed)
    else if (!fs.existsSync(priv)) fs.renameSync(claimed, priv)
    else {
      for (const n of left) {
        try {
          if (!fs.existsSync(path.join(priv, n))) fs.renameSync(path.join(claimed, n), path.join(priv, n))
        } catch {
          /* stays */
        }
      }
      try {
        fs.rmdirSync(claimed)
      } catch {
        /* not empty: the next start goes on with it */
      }
    }
    return out
  } catch {
    return null // the private folder is open somewhere, or cannot be moved
  }
}

// ---- All of it, first thing at a start (before anything looks at the data folder).
// `asked` is the project file named on the command line. Returns what to open instead when
// this start was sent by one that found itself inside, and what was brought home.
export function settle(asked: string | null): { open: string | null; joined: Joined[] } {
  if (process.platform !== 'win32') {
    adoptEarlierData()
    return { open: null, joined: [] }
  }
  if (process.env.VEDIT_TEST || process.env.VEDIT_PORT) {
    const came = arrived()
    if (!came && process.env.VEDIT_TEST_HOP && hopOut(asked, true)) process.exit(0)
    return { open: came?.open ?? null, joined: [] }
  }
  const came = arrived()
  const roots = privateRoots(packagesDir())
  const priv = inside(app.getPath('appData'), roots)
  // (a copy that is itself a Windows package is at home in its private place)
  if (priv && !came && app.isPackaged && !process.windowsStore && hopOut(asked, false)) process.exit(0)
  adoptEarlierData()
  const joined: Joined[] = []
  if (!priv) {
    for (const root of roots) {
      for (const name of [PRODUCT, ...EARLIER_NAMES]) {
        const did = joinFolder(app.getPath('userData'), path.join(root, name))
        if (did) joined.push(did)
      }
    }
  }
  return { open: came?.open ?? null, joined }
}
