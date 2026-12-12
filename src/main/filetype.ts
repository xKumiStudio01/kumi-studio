// Project files and Windows: a double-click on a project (.vedit) starts the editor with it, and
// such files wear the editor's own file icon. Nothing is installed for that: Windows keeps, for
// each Windows user, a list of which program opens which kind of file, and the editor writes its
// own entry there (with reg.exe, which every Windows has) WHEN THE OWNER SAYS YES, and takes it
// out again when they say no. The setup program writes the very same entry.
//
// What is written, all under HKEY_CURRENT_USER\Software\Classes (this user only, no administrator):
//   .vedit                    (Default) = <the kind's id>          "files ending so are of this kind"
//   .vedit\OpenWithProgids    <the kind's id>                      (the "Open with" list)
//   <the kind's id>           (Default) = "<name> project"         what Explorer's Type column says
//   <the kind's id>\DefaultIcon         = <project.ico>,0
//   <the kind's id>\shell\open\command  = "<the program>" "%1"
// The editor is a folder that can sit anywhere, so the entry names where THIS copy is. A copy
// whose owner said yes puts the entry right again at each start when its folder was moved.
//
// What the editor cannot change: a choice the person made by hand in Windows ("Open with" ->
// "Always"). Windows keeps that apart and guards it; `elsewhere` says when such a choice points
// at another program, so the window can say so in words.
//
// A TEST COPY writes an entry of its own (another ending, another id) and never the real one.
import { execFile } from 'node:child_process'
import path from 'node:path'
import { app } from 'electron'
import { PRODUCT } from '../shared/product'
import type { FileLinkState } from '../shared/start'
import { fileIcon } from './paths'

const TEST = process.env.VEDIT_TEST || process.env.VEDIT_PORT ? `${process.env.VEDIT_PORT || ''}` : null
export const LINK_ENDING = TEST === null ? '.vedit' : `.vedit-test${TEST}`
export const LINK_KIND = `${PRODUCT.replace(/[^A-Za-z0-9]/g, '')}.${TEST === null ? 'Project' : `Test${TEST}`}`
const CLASSES = 'HKCU\\Software\\Classes'
const KIND = `${CLASSES}\\${LINK_KIND}`
const ENDING = `${CLASSES}\\${LINK_ENDING}`
const CHOICE = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${LINK_ENDING}\\UserChoice`

const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
const reg = (args: string[]): Promise<{ ok: boolean; out: string }> =>
  new Promise((done) => execFile(REG, args, { windowsHide: true, timeout: 8000 }, (err, stdout) => done({ ok: !err, out: String(stdout || '') })))
// one text value (name left out = the key's own, "Default", value); null when it is not there
async function value(key: string, name?: string): Promise<string | null> {
  const r = await reg(['query', key, ...(name ? ['/v', name] : ['/ve'])])
  const m = r.ok ? /REG_SZ[ \t]+(.*?)\r?$/m.exec(r.out) : null
  return m ? m[1].trim() : null
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// what a double-click runs for this copy (a copy run from its source folder is Electron's own
// program plus the folder the editor is in)
export const openCommand = (): string => (app.isPackaged ? `"${process.execPath}" "%1"` : `"${process.execPath}" "${app.getAppPath()}" "%1"`)

// How things are now: 'ours' = a double-click starts this copy, 'other' = another copy of the
// editor (`other` = the NAME of its folder), 'none' = nothing is set.
export async function linkState(): Promise<{ state: FileLinkState; other?: string; elsewhere?: boolean }> {
  if (process.platform !== 'win32') return { state: 'none' }
  const [cmd, kind, choice] = await Promise.all([value(`${KIND}\\shell\\open\\command`), value(ENDING), value(CHOICE, 'ProgId')])
  const state: FileLinkState = !cmd || !kind || !same(kind, LINK_KIND) ? 'none' : same(cmd, openCommand()) ? 'ours' : 'other'
  const program = /^"([^"]+)"/.exec(cmd || '')?.[1]
  // (a choice made by hand that names the editor's program file opens the editor all the same)
  const elsewhere = !!choice && !same(choice, LINK_KIND) && !same(choice, `Applications\\${path.basename(process.execPath)}`)
  return { state, ...(state === 'other' && program ? { other: path.basename(path.dirname(program)) } : {}), ...(elsewhere ? { elsewhere: true } : {}) }
}

// Explorer is told that the kinds of files changed, so the icons follow without signing out.
// (The call lives in a Windows library; PowerShell is the one thing every Windows has that can
// reach it. When it is not allowed to run, nothing is lost but the hurry.)
function tellExplorer(): void {
  if (TEST !== null) return
  const code = `Add-Type -Namespace Kumi -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, uint f, System.IntPtr a, System.IntPtr b);'; [Kumi.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)`
  try {
    execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', code], { windowsHide: true, timeout: 20000 }, () => {})
  } catch {
    /* the icons follow later */
  }
}

// on: write the entry for this copy. off: take the editor's entry out (the project files
// themselves are never touched). Returns whether every step went through.
export async function setLink(on: boolean): Promise<boolean> {
  if (process.platform !== 'win32') return false
  let ok = true
  const run = async (args: string[], must = true) => {
    const r = await reg(args)
    if (must && !r.ok) ok = false
  }
  if (on) {
    await run(['add', KIND, '/ve', '/d', `${PRODUCT} project`, '/f'])
    await run(['add', `${KIND}\\DefaultIcon`, '/ve', '/d', `${fileIcon()},0`, '/f'])
    await run(['add', `${KIND}\\shell\\open`, '/v', 'FriendlyAppName', '/d', PRODUCT, '/f'])
    await run(['add', `${KIND}\\shell\\open\\command`, '/ve', '/d', openCommand(), '/f'])
    await run(['add', ENDING, '/ve', '/d', LINK_KIND, '/f'])
    await run(['add', `${ENDING}\\OpenWithProgids`, '/v', LINK_KIND, '/t', 'REG_NONE', '/f'])
  } else {
    const kind = await value(ENDING)
    await run(['delete', KIND, '/f'], false)
    await run(['delete', `${ENDING}\\OpenWithProgids`, '/v', LINK_KIND, '/f'], false)
    if (kind && same(kind, LINK_KIND)) await run(['delete', ENDING, '/ve', '/f'], false)
    // (a test copy's ending is nobody else's: leave nothing of it behind)
    if (TEST !== null) await run(['delete', ENDING, '/f'], false)
    ok = (await linkState()).state === 'none'
  }
  tellExplorer()
  return ok
}
