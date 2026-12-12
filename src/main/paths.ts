// Where the editor's own things live. The editor runs in three ways, and the answer differs:
//  - from its project folder (development, "Start Kumi Studio.cmd"): everything is in that folder;
//  - packaged (a folder with "Kumi Studio.exe" in it, made by packaging/make-app.mjs, or installed
//    by a setup program): the program's own files are read-only and the helper tools sit in its
//    "resources" folder, as real files (never inside an app archive: other programs start them);
//  - as a test copy (VEDIT_TEST): its own data folder, so tests never touch the real settings.
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

// tools/: the scripts an AI talks to the editor through, and speech to text (tools/whisper)
export const toolsDir = (): string => path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'tools')

// a folder that really exists on disk, to start helper programs in
export const workDir = (): string => (app.isPackaged ? process.resourcesPath : app.getAppPath())

// The icon project files wear in Windows (main/filetype.ts names this file in the registry, so
// it must be a real file that stays where it is): beside "tools" in a packaged copy.
export const fileIcon = (): string => (app.isPackaged ? path.join(process.resourcesPath, 'project.ico') : path.join(app.getAppPath(), 'out', 'renderer', 'project.ico'))

// The folder a packaged copy looks in for "user" (see userDirs): next to the program.
export const besideProgram = (): string => path.join(path.dirname(process.execPath), 'user')

// The user's own styles, shortcuts, export presets, templates, guides and LUTs are not part of any
// project. These are the folders to look in, the preferred one first (reading takes the first
// that has the file, writing the first that can be written to):
//  - from the project folder: "user" in that folder, so they travel with the editor on a USB drive;
//  - packaged: a "user" folder next to the program if there is one (the portable copy comes with
//    one, so its settings travel with it too), otherwise only this Windows user's app data folder
//    (an installed copy: its own folder is not for writing);
//  - a test copy: only its own data folder.
export function userDirs(): string[] {
  const data = app.getPath('userData')
  if (process.env.VEDIT_TEST) return [data]
  if (!app.isPackaged) return [path.join(app.getAppPath(), 'user'), data]
  return fs.existsSync(besideProgram()) ? [besideProgram(), data] : [data]
}

// The editor's earlier names. What a copy under one of them kept in its data folder (settings,
// the list of recent projects, the versions of every project, the caches) is taken over ONCE,
// the first time the editor starts under its new name:
// - never by a test copy (it has a data folder of its own and must not touch the real one);
// - only while the new name's folder holds nothing of its own (test copies' folders do not count);
// - only when the WHOLE old folder can be moved in one step. Windows refuses that while an older
//   copy is still open, and then nothing is moved at all, never half: this start is a fresh one.
// Call it before anything else looks at the data folder. Returns the name it took over from.
export const EARLIER_NAMES = ['Video Editor']
export function adoptEarlierData(): string | null {
  if (process.env.VEDIT_PORT || process.env.VEDIT_TEST) return null
  const from = adoptFolder(
    app.getPath('userData'),
    EARLIER_NAMES.map((name) => path.join(app.getPath('appData'), name))
  )
  return from ? path.basename(from) : null
}
// The moving itself, on any two places (so a suite can try it on folders of its own):
// `now` takes over the first of `earlier` that is there. Returns the folder it took over.
export function adoptFolder(now: string, earlier: string[]): string | null {
  try {
    const isTest = (n: string) => /^test-\d+$/.test(n)
    if (fs.existsSync(now) && fs.readdirSync(now).some((n) => !isTest(n))) return null
    for (const was of earlier) {
      if (path.resolve(was) === path.resolve(now) || !fs.existsSync(was)) continue
      if (!fs.existsSync(now)) {
        fs.renameSync(was, now)
        return was
      }
      // (the new name's folder is there already, empty or with test copies' folders: those stay, the rest moves in)
      const moving = `${was}.moving`
      fs.renameSync(was, moving) // the one step that is refused while anything in the old folder is open
      let left = 0
      for (const n of fs.readdirSync(moving)) {
        try {
          if (fs.existsSync(path.join(now, n))) left++
          else fs.renameSync(path.join(moving, n), path.join(now, n))
        } catch {
          left++
        }
      }
      if (left) fs.renameSync(moving, was) // (what could not go, an earlier test copy's folder say, stays under the old name)
      else fs.rmdirSync(moving)
      return was
    }
  } catch {
    /* an older copy is open, or the folder cannot be moved: a fresh start */
  }
  return null
}
