import fs from 'node:fs'
import path from 'node:path'
import { Project } from '../shared/project'

// Saved files store a media path relative to the project folder when the media is
// inside it, so a whole project folder can be copied to another drive and still open.
export function toSaved(project: Project, projectFile: string): Project {
  const dir = path.dirname(projectFile)
  const copy: Project = JSON.parse(JSON.stringify(project))
  for (const m of copy.media) {
    if (m.sequenceId) continue // a sequence's stand-in, not a file
    const rel = path.relative(dir, m.path)
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) m.path = rel.split(path.sep).join('/')
  }
  return copy
}

export function fromSaved(project: Project, projectFile: string): Project {
  const dir = path.dirname(projectFile)
  for (const m of project.media) {
    if (m.sequenceId) continue
    if (!path.isAbsolute(m.path)) m.path = path.resolve(dir, m.path)
  }
  return project
}

export function serialize(project: Project, projectFile: string): string {
  return JSON.stringify(toSaved(project, projectFile), null, 2) + '\n'
}

export async function readProject(file: string): Promise<{ project: Project; missing: string[] }> {
  const raw = await fs.promises.readFile(file, 'utf8')
  const project = fromSaved(JSON.parse(raw) as Project, file)
  if (project.format !== 'vedit') throw new Error('Not a .vedit project file')
  const missing: string[] = []
  for (const m of project.media) if (!m.sequenceId && !fs.existsSync(m.path)) missing.push(m.id)
  return { project, missing }
}

// Watches the open project file so edits made outside the app (by the AI agent or
// by hand in a text editor) show up live. Our own writes are ignored by content.
//
// Two ways at once: the operating system's folder watch (instant, but it fails or stays silent
// on network drives and some USB drives) and a check of the file's date and size every 1.5 s
// (works everywhere). Whichever notices first wins; the content check makes a second notice harmless.
export class ProjectWatcher {
  private watcher: fs.FSWatcher | null = null
  private poll: NodeJS.Timeout | null = null
  private timer: NodeJS.Timeout | null = null
  private stamp = ''
  lastWritten = ''
  current: string | null = null // the project file being watched

  // (before: what the file held until this change, as the editor last wrote or read it)
  constructor(private onExternalChange: (file: string, before: string) => void) {}

  private stop(): void {
    try {
      this.watcher?.close()
    } catch {
      /* already closed */
    }
    this.watcher = null
    if (this.poll) clearInterval(this.poll)
    this.poll = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  watch(file: string | null): void {
    this.stop()
    this.current = file
    if (!file) return
    const check = () => {
      fs.promises
        .readFile(file, 'utf8')
        .then((txt) => {
          if (txt.trim() && txt !== this.lastWritten) {
            const before = this.lastWritten
            this.lastWritten = txt
            this.onExternalChange(file, before)
          }
        })
        .catch(() => {})
    }
    const soon = () => {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(check, 150)
    }

    const stampOf = () =>
      fs.promises
        .stat(file)
        .then((st) => `${st.mtimeMs}:${st.size}`)
        .catch(() => '')
    stampOf().then((s) => (this.stamp = s))
    this.poll = setInterval(async () => {
      const s = await stampOf()
      if (s && s !== this.stamp) {
        this.stamp = s
        soon()
      }
    }, 1500)

    try {
      // Watch the folder, not the file: saving replaces the file, which ends a file watch.
      const base = path.basename(file)
      const w = fs.watch(path.dirname(file), (_ev, fname) => {
        if (fname && fname.toString() !== base) return
        soon()
      })
      // Without this, a failing watch (common on network drives) crashes the app with an error box.
      w.on('error', () => {
        try {
          w.close()
        } catch {
          /* already closed */
        }
        if (this.watcher === w) this.watcher = null // the 1.5 s check carries on alone
      })
      this.watcher = w
    } catch {
      /* this folder cannot be watched: the 1.5 s check covers it */
    }
  }

  async write(file: string, text: string): Promise<void> {
    this.lastWritten = text
    const tmp = file + '.tmp'
    await fs.promises.writeFile(tmp, text, 'utf8')
    await fs.promises.rename(tmp, file)
  }
}
