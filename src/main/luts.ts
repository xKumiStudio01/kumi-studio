// The library of LUT files (see shared/lut.ts for what a LUT is and how it is applied).
//
// A LUT the user adds is COPIED into the editor's own folder (user/luts), so it is there in every
// project and travels with the editor on the USB drive; the user's own file is not touched and
// can be moved or deleted afterwards. A clip remembers its LUT by NAME. When a project is
// packaged, the LUTs it uses are copied into a "LUTs" folder next to the project file, and that
// folder is looked in first, so a packaged project brings its looks along.
import fs from 'node:fs'
import path from 'node:path'
import { userDirs } from './paths'
import { cleanLutName, cubeText, Lut, parseCube } from '../shared/lut'
import { activeLuts, lutsOf } from '../shared/project'
import type { ExportRange, Project } from '../shared/project'
import { mediaWeight } from './proxy'

// (where the editor's own folder is, packaged or not, and for a test copy: userDirs in paths.ts)
const editorDirs = () => userDirs().map((d) => path.join(d, 'luts'))
let openProject: () => string | null = () => null
// the folder of LUTs that came with the open project (a packaged project), if it has one
const projectDir = (): string | null => {
  const file = openProject()
  return file ? path.join(path.dirname(file), 'LUTs') : null
}
export function setLutProject(get: () => string | null): void {
  openProject = get
}

export interface LutInfo {
  name: string
  where: 'editor' | 'project' // the editor's own library, or the folder next to the open project
  size: number // entries along each side of its table
  file: string
}

const cubesIn = (dir: string | null): string[] => {
  if (!dir) return []
  try {
    return fs.readdirSync(dir).filter((n) => /\.cube$/i.test(n)).map((n) => path.join(dir, n))
  } catch {
    return []
  }
}
// how big a LUT's table is, read from the top of its file (without reading all of it)
function sizeOf(file: string): number {
  try {
    const fd = fs.openSync(file, 'r')
    const buf = Buffer.alloc(4096)
    const n = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    return Number(/^\s*LUT_3D_SIZE\s+(\d+)/im.exec(buf.toString('utf8', 0, n))?.[1] || 0)
  } catch {
    return 0
  }
}

// Every LUT there is to choose from: the open project's own first, then the editor's library.
export function listLuts(): LutInfo[] {
  const out: LutInfo[] = []
  const seen = new Set<string>()
  const add = (file: string, where: LutInfo['where']) => {
    const name = cleanLutName(path.basename(file))
    if (!name || seen.has(name.toLowerCase())) return
    seen.add(name.toLowerCase())
    out.push({ name, where, size: sizeOf(file), file })
  }
  for (const f of cubesIn(projectDir())) add(f, 'project')
  for (const dir of editorDirs()) for (const f of cubesIn(dir)) add(f, 'editor')
  return out.sort((a, b) => a.name.localeCompare(b.name))
}
const find = (name: string): LutInfo | undefined => {
  const want = cleanLutName(name).toLowerCase()
  return listLuts().find((l) => l.name.toLowerCase() === want)
}

// Bring a .cube file into the editor's library. The file is checked first (a file that is not a
// usable LUT is refused with the reason), then copied; the original stays where it is.
export function addLut(source: string): { name: string; size: number; already: boolean } {
  if (!/\.cube$/i.test(source)) throw new Error('A LUT file ends in .cube. (Other kinds, such as .3dl or .look, can be saved as .cube by the program they came from.)')
  let text: string
  try {
    text = fs.readFileSync(source, 'utf8')
  } catch {
    throw new Error(`The file could not be read: ${source}`)
  }
  const lut = parseCube(text) // (throws with what is wrong)
  let name = cleanLutName(path.basename(source))
  if (!name) throw new Error('The LUT file needs a name.')
  // the same name again: the same file is simply there already; another file gets a number
  for (let i = 2; ; i++) {
    const have = find(name)
    if (!have) break
    if (fs.readFileSync(have.file, 'utf8') === text) return { name: have.name, size: lut.size, already: true }
    name = `${cleanLutName(path.basename(source))} ${i}`
  }
  for (const dir of editorDirs()) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, `${name}.cube`), text, 'utf8')
      cache.clear()
      return { name, size: lut.size, already: false }
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The LUT could not be saved into the library.')
}

// A LUT made in the editor (a clip's color saved as a look: shared/bake.ts) goes into the library
// under a name. The text is checked like any other .cube file first. A LUT of that name that is
// already there is left alone and the new one gets a number, unless replace says to write over it
// (only one of the editor's own: a LUT that came with the open project is never written over).
export function saveLut(wanted: string, text: string, replace = false): { name: string; size: number; file: string; replaced: boolean } {
  const lut = parseCube(text) // (throws with what is wrong)
  const first = cleanLutName(wanted)
  if (!first) throw new Error('The LUT needs a name (letters or numbers).')
  let name = first
  let replaced = false
  for (let i = 2; ; i++) {
    const have = find(name)
    if (!have) break
    if (replace && have.where === 'editor') {
      fs.writeFileSync(have.file, text, 'utf8')
      cache.clear()
      return { name: have.name, size: lut.size, file: have.file, replaced: true }
    }
    name = `${first} ${i}`
  }
  for (const dir of editorDirs()) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(dir, `${name}.cube`)
      fs.writeFileSync(file, text, 'utf8')
      cache.clear()
      return { name, size: lut.size, file, replaced }
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The LUT could not be saved into the library.')
}

// Take a LUT out of the editor's library (clips that use it then show without it, and say so).
export function removeLut(name: string): void {
  const have = find(name)
  if (!have) throw new Error(`There is no LUT called "${name}".`)
  if (have.where === 'project') throw new Error(`"${have.name}" belongs to this project (it is in the LUTs folder next to the project file), not to the editor's library.`)
  fs.unlinkSync(have.file)
  cache.clear()
}

// A LUT's table, by name (null = not on this computer). Read once, until its file changes.
const cache = new Map<string, { stamp: string; lut: Lut }>()
export function readLut(name: string): (Lut & { name: string }) | null {
  const have = find(name)
  if (!have) return null
  let stamp: string
  try {
    const st = fs.statSync(have.file)
    stamp = `${have.file}|${st.size}|${st.mtimeMs}`
  } catch {
    return null
  }
  const kept = cache.get(have.name.toLowerCase())
  if (kept && kept.stamp === stamp) return { ...kept.lut, name: have.name }
  const lut = parseCube(fs.readFileSync(have.file, 'utf8'))
  cache.set(have.name.toLowerCase(), { stamp, lut })
  return { ...lut, name: have.name }
}

// For an export: every clip of the project that has LUTs gets a tidy copy of each table, with
// that LUT's strength worked in, written into the render's own folder (ffmpeg is started there,
// so the files are named without a path). deep: the clip's file holds more than 8 bits a colour,
// so the LUTs are applied before those are cut down (finer steps; it matters for flat "log" footage).
// A LUT that is switched on but not on this computer stops the export.
export async function lutFilesFor(project: Project, dir: string, range?: ExportRange | null): Promise<Map<string, { files: string[]; deep: boolean }>> {
  const out = new Map<string, { files: string[]; deep: boolean }>()
  const written = new Map<string, string>()
  const media = new Map(project.media.map((m) => [m.id, m]))
  const missing = new Map<string, number>()
  for (const c of project.clips) {
    const looks = activeLuts(c.color)
    if (!looks.length || c.off) continue
    if (range && (c.start >= range.end || c.start + c.duration <= range.start)) continue
    const files: string[] = []
    for (const l of looks) {
      const lut = readLut(l.name)
      if (!lut) {
        missing.set(l.name, (missing.get(l.name) || 0) + 1)
        continue
      }
      const key = `${lut.name.toLowerCase()}|${l.amount.toFixed(4)}`
      let file = written.get(key)
      if (!file) {
        file = `lut_${written.size}.cube`
        fs.writeFileSync(path.join(dir, file), cubeText(lut, l.amount), 'utf8')
        written.set(key, file)
      }
      files.push(file)
    }
    const m = media.get(c.mediaId)
    let deep = false
    if (m && !m.sequenceId && m.kind !== 'audio' && c.kind !== 'adjust' && c.kind !== 'text' && c.kind !== 'shape' && c.kind !== 'scene') deep = (await mediaWeight(m.path)).bits > 8
    if (files.length) out.set(c.id, { files, deep })
  }
  if (missing.size) {
    const [name, n] = [...missing.entries()][0]
    throw new Error(
      `The LUT "${name}" is used by ${n} clip${n === 1 ? '' : 's'}${missing.size > 1 ? ` (and ${missing.size - 1} more LUT${missing.size > 2 ? 's are' : ' is'} missing too)` : ''}, but its file is not on this computer. Add the .cube file again (LUTs tab), or take the LUT off those clips, then export again.`
    )
  }
  return out
}

// The files of the LUTs a project uses (for Package Project, which copies them next to the project).
export function lutFilesOf(project: Project): { name: string; file: string }[] {
  const names = new Set<string>()
  for (const c of [...project.clips, ...(project.sequences || []).flatMap((s) => s.clips)]) for (const l of lutsOf(c.color)) names.add(l.name)
  const out: { name: string; file: string }[] = []
  for (const n of names) {
    const have = find(n)
    if (have) out.push({ name: have.name, file: have.file })
  }
  return out
}
