// Version history: earlier states of a project, kept by the editor by itself, so "how it was an
// hour ago" or "before the AI changed it" can be brought back after the editor was closed (Undo
// only reaches back to when the project was opened).
//
// A version is the project file as it would be saved, squeezed small. Versions are kept in the
// app's own data folder (history/<one folder per project file>), never next to the project or the
// footage. One is kept:
//   - when a project is opened, if it differs from the newest version ("opened")
//   - while working: whenever the saved project has changed and the newest version is at least
//     five minutes old ("auto"); also when the project is closed or another one is opened
//   - before a change made outside the editor (the AI, a text editor) is taken over ("outside")
//   - before going back to an older version ("before"), so going back can always be undone
//   - when the user asks for one ("kept"); with a name it is never cleared away
// Older automatic versions are thinned: all of the last two hours, then one an hour for two days,
// then one a day.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { app } from 'electron'
import { Project, projectDuration } from '../shared/project'
import { fromSaved, serialize } from './files'

export type VersionWhy = 'auto' | 'opened' | 'outside' | 'before' | 'kept'
export interface VersionInfo {
  id: string
  at: number // when it was kept (milliseconds, as Date.now())
  why: VersionWhy
  name?: string // given by the user: a named version is never cleared away
  clips: number // on the open sequence
  seconds: number // how long the open sequence is
  sequences: number
  bytes: number // on disk
  hash: string
}

const HOUR = 3600 * 1000
const MAX_AUTO = 150 // automatic versions kept per project
let every = 5 * 60 * 1000 // the least time between two automatic versions

const rootDir = () => path.join(app.getPath('userData'), 'history')
const keyOf = (file: string) => crypto.createHash('sha1').update(path.resolve(file).toLowerCase()).digest('hex').slice(0, 16)
const dirOf = (file: string) => path.join(rootDir(), keyOf(file))
const hashOf = (text: string) => crypto.createHash('sha1').update(text).digest('hex')

interface Index {
  file: string
  entries: VersionInfo[] // oldest first
}
function readIndex(file: string): Index {
  try {
    const idx = JSON.parse(fs.readFileSync(path.join(dirOf(file), 'index.json'), 'utf8')) as Index
    if (Array.isArray(idx.entries)) return { file, entries: idx.entries.filter((e) => e && e.id && Number.isFinite(e.at)).sort((a, b) => a.at - b.at) }
  } catch {
    /* no history yet */
  }
  return { file, entries: [] }
}
function writeIndex(idx: Index): void {
  const dir = dirOf(idx.file)
  fs.mkdirSync(dir, { recursive: true })
  const target = path.join(dir, 'index.json')
  fs.writeFileSync(target + '.tmp', JSON.stringify(idx, null, 2), 'utf8')
  fs.renameSync(target + '.tmp', target)
}
const versionFile = (file: string, id: string) => path.join(dirOf(file), `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json.gz`)

// Which automatic versions can go: the newest of each hour (after two hours) and of each day
// (after two days) stays, and never more than MAX_AUTO in all.
function toThin(entries: VersionInfo[], now: number): Set<string> {
  const drop = new Set<string>()
  const auto = entries.filter((e) => !e.name)
  const seen = new Set<string>()
  for (const e of [...auto].sort((a, b) => b.at - a.at)) {
    const age = now - e.at
    if (age < 2 * HOUR) continue
    const d = new Date(e.at)
    const day = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    const bucket = age < 48 * HOUR ? `${day}-${d.getHours()}` : day
    if (seen.has(bucket)) drop.add(e.id)
    else seen.add(bucket)
  }
  const left = auto.filter((e) => !drop.has(e.id)).sort((a, b) => a.at - b.at)
  for (const e of left.slice(0, Math.max(0, left.length - MAX_AUTO))) drop.add(e.id)
  return drop
}

// Keep the project (as its saved text) as a version. The same content as the newest version is
// not kept twice: that version is returned instead (and takes the name, if one was given).
export function addVersion(file: string, text: string, why: VersionWhy, name?: string, at?: number): VersionInfo | null {
  if (!file || !text.trim()) return null
  let project: Project
  try {
    project = JSON.parse(text) as Project
  } catch {
    return null
  }
  if (project.format !== 'vedit') return null
  const idx = readIndex(file)
  const hash = hashOf(text)
  const clean = String(name || '').trim().slice(0, 80)
  const newest = idx.entries[idx.entries.length - 1]
  if (newest && newest.hash === hash && at === undefined) {
    if (clean && newest.name !== clean) {
      newest.name = clean
      writeIndex(idx)
    }
    return newest
  }
  const when = at ?? Date.now()
  const id = `v${when.toString(36)}${crypto.randomBytes(2).toString('hex')}`
  const packed = zlib.gzipSync(Buffer.from(text, 'utf8'))
  fs.mkdirSync(dirOf(file), { recursive: true })
  fs.writeFileSync(versionFile(file, id), packed)
  const entry: VersionInfo = {
    id,
    at: when,
    why,
    ...(clean ? { name: clean } : {}),
    clips: Array.isArray(project.clips) ? project.clips.length : 0,
    seconds: Math.round(projectDuration({ ...project, clips: project.clips || [] }) * 1000) / 1000,
    sequences: (project.sequences?.length || 0) + 1,
    bytes: packed.length,
    hash
  }
  idx.entries.push(entry)
  idx.entries.sort((a, b) => a.at - b.at)
  const drop = toThin(idx.entries, Date.now())
  drop.delete(entry.id) // (the one just asked for always stays, whatever its date)
  for (const gone of drop) {
    try {
      fs.unlinkSync(versionFile(file, gone))
    } catch {
      /* already gone */
    }
  }
  idx.entries = idx.entries.filter((e) => !drop.has(e.id))
  writeIndex(idx)
  return entry
}

export function listVersions(file: string): { folder: string; versions: VersionInfo[] } {
  return { folder: dirOf(file), versions: readIndex(file).entries.reverse() }
}

export function readVersion(file: string, id: string): { info: VersionInfo; project: Project; missing: string[] } {
  const info = readIndex(file).entries.find((e) => e.id === id)
  if (!info) throw new Error('That version is not there any more.')
  let text: string
  try {
    text = zlib.gunzipSync(fs.readFileSync(versionFile(file, id))).toString('utf8')
  } catch {
    throw new Error('That version could not be read (its file is missing or damaged).')
  }
  const project = fromSaved(JSON.parse(text) as Project, file)
  const missing: string[] = []
  for (const m of project.media) if (!m.sequenceId && !fs.existsSync(m.path)) missing.push(m.id)
  return { info, project, missing }
}

// Give a version a name (it is then never cleared away), or take the name off again ('').
export function nameVersion(file: string, id: string, name: string): VersionInfo {
  const idx = readIndex(file)
  const e = idx.entries.find((x) => x.id === id)
  if (!e) throw new Error('That version is not there any more.')
  const clean = String(name || '').trim().slice(0, 80)
  if (clean) e.name = clean
  else delete e.name
  writeIndex(idx)
  return e
}

export function deleteVersion(file: string, id: string): number {
  const idx = readIndex(file)
  if (!idx.entries.some((e) => e.id === id)) throw new Error('That version is not there any more.')
  try {
    fs.unlinkSync(versionFile(file, id))
  } catch {
    /* already gone */
  }
  idx.entries = idx.entries.filter((e) => e.id !== id)
  writeIndex(idx)
  return idx.entries.length
}

// The project as the editor has it in memory, kept as a version (asked for by the user, or
// taken just before going back to an older one).
export const addProjectVersion = (file: string, project: Project, why: VersionWhy, name?: string, at?: number) => addVersion(file, serialize(project, file), why, name, at)

// ---- by itself, while working ----
// `saved` tells which project file is open and what was last written to it (or read from it).
let timer: NodeJS.Timeout | null = null
let source: (() => { file: string | null; text: string }) | null = null
const quiet = (work: () => unknown) => {
  try {
    work()
  } catch {
    /* history is a safety net: a failure here must never get in the way of the work itself */
  }
}
function tick(): void {
  const cur = source?.()
  if (!cur?.file || !cur.text.trim()) return
  const { file, text } = cur
  quiet(() => {
    const newest = readIndex(file).entries.pop()
    if (newest && (newest.hash === hashOf(text) || Date.now() - newest.at < every)) return
    addVersion(file, text, 'auto')
  })
}
function schedule(): void {
  if (timer) clearInterval(timer)
  timer = setInterval(tick, Math.max(500, Math.min(30000, every / 2)))
}
export function startHistory(saved: () => { file: string | null; text: string }): void {
  source = saved
  schedule()
}
// (for the tests: how many seconds apart the automatic versions are)
export function setHistoryPace(seconds: number): void {
  every = Math.max(1, Number(seconds) || 300) * 1000
  schedule()
}
// A project was opened: its state is the first thing to be able to come back to.
export const noteOpened = (file: string, text: string) => quiet(() => addVersion(file, text, 'opened'))
// The file was changed outside the editor: what it held before is kept first.
// (when changes from outside come in a quick row, the state before the FIRST of them is the one to keep)
export const noteOutside = (file: string, before: string) =>
  quiet(() => {
    const newest = readIndex(file).entries.pop()
    if (newest && newest.why === 'outside' && Date.now() - newest.at < 60 * 1000) return
    addVersion(file, before, 'outside')
  })
// The project is being closed (the editor quits, or another project takes its place): its last saved state is kept.
export const noteClosed = (file: string | null, text: string) => quiet(() => file && addVersion(file, text, 'auto'))
