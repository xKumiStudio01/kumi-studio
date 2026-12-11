import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { PACKAGE_FOLDERS, Project } from '../shared/project'
import { serialize } from './files'
import { lutFilesOf } from './luts'

export interface PackageResult {
  folder: string
  projectFile: string
  copied: number
  bytes: number
  skippedMissing: string[]
}

// "Package Project": copies the project and every media file it uses into one
// organized folder (Footage / Audio / Graphics / Captions / Exports) that can be
// moved to a USB drive. Paths in the packaged project are relative, so it opens
// anywhere with no relinking.
export async function packageProject(
  project: Project,
  destParent: string,
  includeUnused: boolean,
  onProgress: (p: { file: string; done: number; total: number }) => void,
  sourceFile: string | null = null // the open project file, so note pictures can come along
): Promise<PackageResult> {
  const safeName = project.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Project'
  let folder = path.join(destParent, safeName)
  for (let i = 2; fs.existsSync(folder); i++) folder = path.join(destParent, `${safeName} (${i})`)
  for (const sub of ['Footage', 'Audio', 'Graphics', 'Captions', 'Exports', 'Notes']) {
    await fs.promises.mkdir(path.join(folder, sub), { recursive: true })
  }

  // (used: in the open sequence or in any other one)
  const used = new Set([...project.clips, ...(project.sequences || []).flatMap((s) => s.clips)].map((c) => c.mediaId))
  const media = project.media.filter((m) => includeUnused || used.has(m.id))
  const out: Project = JSON.parse(JSON.stringify(project))
  const skippedMissing: string[] = []
  const present = media.filter((m) => {
    if (m.sequenceId) return false // a sequence's stand-in: nothing to copy
    if (fs.existsSync(m.path)) return true
    skippedMissing.push(m.name)
    return false
  })
  const total = present.reduce((s, m) => s + (m.size || fs.statSync(m.path).size), 0)
  let done = 0
  const taken = new Set<string>()

  for (const m of present) {
    const dirName = PACKAGE_FOLDERS[m.kind]
    const ext = path.extname(m.name)
    const stem = path.basename(m.name, ext)
    let target = path.join(folder, dirName, m.name)
    for (let i = 2; taken.has(target.toLowerCase()); i++) target = path.join(folder, dirName, `${stem}_${i}${ext}`)
    taken.add(target.toLowerCase())

    const counter = new Transform({
      transform(chunk, _enc, cb) {
        done += chunk.length
        onProgress({ file: m.name, done, total })
        cb(null, chunk)
      }
    })
    await pipeline(fs.createReadStream(m.path, { highWaterMark: 4 * 1024 * 1024 }), counter, fs.createWriteStream(target))
    const om = out.media.find((x) => x.id === m.id)!
    om.path = target
  }
  if (!includeUnused) out.media = out.media.filter((m) => used.has(m.id) || m.sequenceId)

  // note pictures (small) come along so the notes still show what was circled
  if (sourceFile) {
    for (const note of out.notes || []) {
      if (!note.image) continue
      const from = path.resolve(path.dirname(sourceFile), note.image)
      const to = path.resolve(folder, note.image)
      if (!to.startsWith(folder) || !fs.existsSync(from)) continue
      await fs.promises.mkdir(path.dirname(to), { recursive: true })
      await fs.promises.copyFile(from, to)
    }
  }

  // the LUT files the project uses (small): into a LUTs folder next to the project, where the editor looks first
  const looks = lutFilesOf(project)
  if (looks.length) {
    await fs.promises.mkdir(path.join(folder, 'LUTs'), { recursive: true })
    for (const l of looks) await fs.promises.copyFile(l.file, path.join(folder, 'LUTs', `${l.name}.cube`))
  }

  const projectFile = path.join(folder, `${safeName}.vedit`)
  await fs.promises.writeFile(projectFile, serialize(out, projectFile), 'utf8')
  return { folder, projectFile, copied: present.length, bytes: done, skippedMissing }
}
