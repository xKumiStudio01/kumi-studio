// The start screen (renderer/src/components/StartScreen.tsx): what main hands the page for it,
// and the small rules both sides share.

// A project that was opened or saved lately. `at` = when (ISO); `missing` = its file is not where
// it was (moved, renamed, or on a drive that is not connected).
export interface RecentProject {
  file: string
  name: string
  at: string
  missing?: boolean
}
export interface StartInfo {
  atStart: boolean // the start screen comes up when the editor starts (the owner's choice)
  version: string
  home: string // the editor's own page ("homepage" in package.json; '' when it names none)
  recent: RecentProject[]
  link: FileLink
}
// Project files and Windows (main/filetype.ts): does a double-click on a project start the editor?
// 'ours' = it starts this copy, 'other' = another copy of the editor, 'none' = nothing is set.
export type FileLinkState = 'ours' | 'other' | 'none'
export interface FileLink {
  can: boolean // this copy can set it (Windows only)
  state: FileLinkState
  answer: 'yes' | 'no' | null // what the owner said when asked (null = not asked yet)
  ask: boolean // the start screen asks: nothing is set and nobody was asked
  other?: string // state 'other': the NAME of the folder that copy is in
  elsewhere?: boolean // the person told Windows by hand to open projects with another program
}
// The state in a sentence (Help shows it, and a command hands it to an AI).
export function fileLinkWords(l: FileLink, product: string): string {
  if (!l.can) return 'Opening a project with a double-click is set up in Windows only.'
  if (l.elsewhere) return `Windows was told by hand to open project files with another program. To change it: right-click a project file, Open with, Choose another app, pick ${product} and tick Always.`
  if (l.state === 'ours') return `A double-click on a project file opens it in ${product}.`
  if (l.state === 'other') return `A double-click on a project file opens it in another copy of ${product}${l.other ? ` (in the folder “${l.other}”)` : ''}.`
  return `Windows does not know yet that project files belong to ${product}: a double-click on one only asks which program to use.`
}
export const MAX_RECENT = 10

const samePath = (a: string, b: string) => a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase()

// The list with one project put first. No file is in it twice (Windows paths are case-blind).
export function withRecent(list: RecentProject[], file: string, name: string, at: string): RecentProject[] {
  return [{ file, name, at }, ...list.filter((r) => !samePath(r.file, file))].slice(0, MAX_RECENT)
}
export function withoutRecent(list: RecentProject[], file: string): RecentProject[] {
  return list.filter((r) => !samePath(r.file, file))
}

// The folder a project file is in, by NAME only ("Summer trip"). The whole path is only the
// row's hint: it can hold a user name, and the start screen ends up in pictures of the editor.
export function folderName(file: string): string {
  const parts = file.split(/[\\/]+/).filter(Boolean)
  return parts.length >= 2 ? parts[parts.length - 2] : ''
}

// "today", "yesterday", "3 days ago", then the date
export function whenWords(at: string, now: number = Date.now()): string {
  const t = Date.parse(at)
  if (!Number.isFinite(t)) return ''
  const day = (ms: number) => {
    const d = new Date(ms)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const days = Math.round((day(now) - day(t)) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  const d = new Date(t)
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) })
}
