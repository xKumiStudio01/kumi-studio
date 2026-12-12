// Makes the SETUP PROGRAM from a folder packaging/make-app.mjs made: one file a person
// double-clicks, which puts the editor on their PC, into the Start menu, and tells Windows that
// project files (.vedit) belong to it.
//
//   node packaging/make-app.mjs            first: the folder dist/<name>
//   node packaging/make-setup.mjs          -> dist/<name> <version> Setup.exe
//   node packaging/make-setup.mjs --from <folder>   another folder make-app made
//   node packaging/make-setup.mjs --out <dir>       write the setup program somewhere else
//
// It needs NSIS once: node packaging/get-nsis.mjs (2.4 MB; ask before the download).
//
// WHAT THE SETUP PROGRAM DOES, and what it never does:
// - It installs for THIS Windows user only ($LOCALAPPDATA\Programs\<name> unless another folder
//   is picked): no administrator, nothing changed for anyone else on the PC.
// - It installs exactly the files of the folder it was made from, WITHOUT that folder's "user"
//   (an installed copy keeps a person's styles and shortcuts in %APPDATA%\<name>, see
//   userDirs in src/main/paths.ts) and with the READ ME written for an installed copy.
// - Its uninstaller takes away exactly the files it put there, one by one, and a folder only
//   when it is empty then: a file somebody added to the folder stays. Projects, settings and the
//   version history (%APPDATA%\<name>) are never touched.
// - Over an older install it first runs THAT install's own uninstaller for the files, so a
//   file the newer version no longer has does not stay behind.
// - It refuses to go on while the editor is open (the program file is locked then).
// - The entry for project files is the very one the editor writes itself (src/main/filetype.ts):
//   same id, same values. The uninstaller takes it out only when it names this install.
// - Packed with zlib: that part of NSIS has the plain zlib licence (see THIRD-PARTY.txt).
//
// The script it writes for NSIS is made by setupScript() from plain data, so tests/setup-test.mjs
// can build a small setup program of made-up files under ANOTHER name and try all of the above
// without touching a real install.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MAKENSIS, nsisProblem } from './get-nsis.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// every file under a folder as { src (whole path), rel (path inside, with \) }, in a steady order
export function filesOf(from, skip = () => false) {
  const out = []
  const walk = (dir, rel) => {
    for (const n of fs.readdirSync(dir).sort()) {
      const r = rel ? `${rel}\\${n}` : n
      if (skip(r)) continue
      const p = path.join(dir, n)
      if (fs.statSync(p).isDirectory()) walk(p, r)
      else out.push({ src: p, rel: r })
    }
  }
  walk(from, '')
  return out
}

// a text inside "..." in an NSIS script
const q = (s) => String(s).replace(/\$/g, '$$$$').replace(/"/g, '$\\"')

/** The script NSIS turns into a setup program.
 *  name      the editor's name ("Kumi Studio"): window titles, the folder, the Start menu
 *  exe       the program's file name inside the install
 *  version   "0.1.9"
 *  id        the name of the entry under "Uninstall" in the registry (one per product)
 *  kind, ending   the entry for project files (src/main/filetype.ts: LINK_KIND, LINK_ENDING)
 *  fileIcon  where the project files' icon is inside the install ("resources\\project.ico")
 *  icon      the .ico the setup program itself wears (whole path)
 *  home      the editor's page (shown under Apps in Windows' settings)
 *  files     [{ src, rel }]
 *  out       the setup program to write (whole path) */
export function setupScript(o) {
  const dirs = [...new Set(o.files.map((f) => path.win32.dirname(f.rel)).map((d) => (d === '.' ? '' : d)))]
  // every folder that gets a file, and every folder above it
  const allDirs = new Set()
  for (const d of dirs) for (let p = d; p; p = path.win32.dirname(p) === '.' ? '' : path.win32.dirname(p)) allDirs.add(p)
  const at = (d) => (d ? `$INSTDIR\\${q(d)}` : '$INSTDIR')
  const install = dirs
    .map((d) => [`  SetOutPath "${at(d)}"`, ...o.files.filter((f) => (path.win32.dirname(f.rel) === '.' ? '' : path.win32.dirname(f.rel)) === d).map((f) => `  File "${q(f.src)}"`)].join('\r\n'))
    .join('\r\n')
  const remove = [
    ...o.files.map((f) => `  Delete "$INSTDIR\\${q(f.rel)}"`),
    // deepest folders first, each only when it is empty by then
    ...[...allDirs].sort((a, b) => b.split('\\').length - a.split('\\').length || a.localeCompare(b)).map((d) => `  RMDir "${at(d)}"`)
  ].join('\r\n')
  const four = `${o.version.replace(/[^0-9.]/g, '')}.0.0.0`.split('.').slice(0, 4).join('.')
  const kb = Math.ceil(o.files.reduce((n, f) => n + fs.statSync(f.src).size, 0) / 1024)
  const closed = (un) => `Function ${un}CheckClosed
  again:
  IfFileExists "$INSTDIR\\\${EXE}" 0 done
  ClearErrors
  FileOpen $0 "$INSTDIR\\\${EXE}" a
  IfErrors 0 free
  \${If} \${Silent}
    SetErrorLevel 3
    Quit
  \${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "\${NAME} is open.$\\r$\\n$\\r$\\nClose it (save your work first), then press Retry." IDRETRY again
  Quit
  free:
  FileClose $0
  done:
FunctionEnd`
  return `; Written by packaging/make-setup.mjs. Do not edit: change that file.
Unicode True
ManifestDPIAware True
SetCompressor zlib
RequestExecutionLevel user
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!define NAME "${q(o.name)}"
!define EXE "${q(o.exe)}"
!define VERSION "${q(o.version)}"
!define UNKEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${q(o.id)}"
!define KIND "${q(o.kind)}"
!define ENDING "${q(o.ending)}"
!define UNINST "Uninstall \${NAME}.exe"

Name "\${NAME}"
OutFile "${q(o.out)}"
InstallDir "$LOCALAPPDATA\\Programs\\\${NAME}"
InstallDirRegKey HKCU "\${UNKEY}" "InstallLocation"
BrandingText "\${NAME} \${VERSION}"
ShowInstDetails nevershow
ShowUninstDetails nevershow
Var Keep

VIProductVersion "${four}"
VIAddVersionKey "ProductName" "\${NAME}"
VIAddVersionKey "FileDescription" "\${NAME} Setup"
VIAddVersionKey "CompanyName" "the \${NAME} authors"
VIAddVersionKey "LegalCopyright" "\${NAME}: the \${NAME} authors, GNU GPL version 3 or later. Setup made with NSIS."
VIAddVersionKey "FileVersion" "\${VERSION}"
VIAddVersionKey "ProductVersion" "\${VERSION}"

!define MUI_ICON "${q(o.icon)}"
!define MUI_UNICON "${q(o.icon)}"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_WELCOMEPAGE_TITLE "Set up \${NAME} \${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "This puts \${NAME} on this computer for you alone: it needs no administrator and changes nothing for anyone else who uses this PC.$\\r$\\n$\\r$\\n\${NAME} is free software under the GNU General Public License, version 3 or later. It comes with no warranty.$\\r$\\n$\\r$\\nAn older \${NAME} that was installed is replaced. Your projects, your settings and the version history stay as they are."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\\\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start \${NAME}"
!define MUI_FINISHPAGE_TEXT "\${NAME} is on this computer. You find it in the Start menu.$\\r$\\n$\\r$\\nTo take it off again: Windows Settings, Apps, Installed apps."
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This takes \${NAME} off this computer. Your projects are not touched. Your settings and the version history of your projects are kept too (in %APPDATA%\\\${NAME}): delete that folder yourself if you want them gone."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

${closed('')}
${closed('un.')}

Section "\${NAME} \${VERSION}" SecMain
  SectionIn RO
  Call CheckClosed
  ; an older install: its own uninstaller takes its files away (and nothing else)
  \${If} \${FileExists} "$INSTDIR\\\${UNINST}"
    ExecWait '"$INSTDIR\\\${UNINST}" /S /KEEP _?=$INSTDIR'
  \${EndIf}
${install}
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\\\${UNINST}"
  WriteRegStr HKCU "\${UNKEY}" "DisplayName" "\${NAME}"
  WriteRegStr HKCU "\${UNKEY}" "DisplayVersion" "\${VERSION}"
  WriteRegStr HKCU "\${UNKEY}" "Publisher" "the \${NAME} authors"
  WriteRegStr HKCU "\${UNKEY}" "DisplayIcon" "$INSTDIR\\\${EXE}"
  WriteRegStr HKCU "\${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "\${UNKEY}" "UninstallString" '"$INSTDIR\\\${UNINST}"'
  WriteRegStr HKCU "\${UNKEY}" "QuietUninstallString" '"$INSTDIR\\\${UNINST}" /S'
  WriteRegStr HKCU "\${UNKEY}" "URLInfoAbout" "${q(o.home)}"
  WriteRegDWORD HKCU "\${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "\${UNKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "\${UNKEY}" "EstimatedSize" ${kb}
SectionEnd

Section "In the Start menu" SecStart
  CreateShortcut "$SMPROGRAMS\\\${NAME}.lnk" "$INSTDIR\\\${EXE}"
SectionEnd

Section "A shortcut on the desktop" SecDesk
  CreateShortcut "$DESKTOP\\\${NAME}.lnk" "$INSTDIR\\\${EXE}"
SectionEnd

Section "Open projects (\${ENDING}) with a double-click" SecLink
  WriteRegStr HKCU "Software\\Classes\\\${KIND}" "" "\${NAME} project"
  WriteRegStr HKCU "Software\\Classes\\\${KIND}\\DefaultIcon" "" "$INSTDIR\\${q(o.fileIcon)},0"
  WriteRegStr HKCU "Software\\Classes\\\${KIND}\\shell\\open" "FriendlyAppName" "\${NAME}"
  WriteRegStr HKCU "Software\\Classes\\\${KIND}\\shell\\open\\command" "" '"$INSTDIR\\\${EXE}" "%1"'
  WriteRegStr HKCU "Software\\Classes\\\${ENDING}" "" "\${KIND}"
  WriteRegNone HKCU "Software\\Classes\\\${ENDING}\\OpenWithProgids" "\${KIND}" ""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

; switches for a setup without questions (/S): /NOSHORTCUTS, /NOLINK. /D=<folder> picks the place.
Function .onInit
  \${GetParameters} $R0
  ClearErrors
  \${GetOptions} $R0 "/NOSHORTCUTS" $R1
  \${IfNot} \${Errors}
    SectionSetFlags \${SecStart} 0
    SectionSetFlags \${SecDesk} 0
  \${EndIf}
  ClearErrors
  \${GetOptions} $R0 "/NOLINK" $R1
  \${IfNot} \${Errors}
    SectionSetFlags \${SecLink} 0
  \${EndIf}
FunctionEnd

; /KEEP: only the files go (what a newer setup asks of the older install before it copies its own)
Function un.onInit
  StrCpy $Keep ""
  \${GetParameters} $R0
  ClearErrors
  \${GetOptions} $R0 "/KEEP" $R1
  \${IfNot} \${Errors}
    StrCpy $Keep "1"
  \${EndIf}
FunctionEnd

Section "Uninstall"
  Call un.CheckClosed
${remove}
  \${If} $Keep == ""
    Delete "$INSTDIR\\\${UNINST}"
    Delete "$SMPROGRAMS\\\${NAME}.lnk"
    Delete "$DESKTOP\\\${NAME}.lnk"
    DeleteRegKey HKCU "\${UNKEY}"
    ; the entry for project files: only when it is this install's
    ReadRegStr $0 HKCU "Software\\Classes\\\${KIND}\\shell\\open\\command" ""
    \${If} $0 == '"$INSTDIR\\\${EXE}" "%1"'
      DeleteRegKey HKCU "Software\\Classes\\\${KIND}"
      DeleteRegValue HKCU "Software\\Classes\\\${ENDING}\\OpenWithProgids" "\${KIND}"
      ReadRegStr $1 HKCU "Software\\Classes\\\${ENDING}" ""
      \${If} $1 == "\${KIND}"
        DeleteRegValue HKCU "Software\\Classes\\\${ENDING}" ""
      \${EndIf}
      DeleteRegKey /ifempty HKCU "Software\\Classes\\\${ENDING}\\OpenWithProgids"
      DeleteRegKey /ifempty HKCU "Software\\Classes\\\${ENDING}"
      System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
    \${EndIf}
  \${EndIf}
  RMDir "$INSTDIR"
SectionEnd
`
}

/** Writes the script into `work` and has NSIS make the setup program. Throws with NSIS's own
 *  words when it does not. Returns { out, bytes, sha256 }. */
export function buildSetup(o, work) {
  const problem = nsisProblem()
  if (problem) throw new Error(`${problem} Fetch it once (2.4 MB) with: node packaging/get-nsis.mjs`)
  fs.mkdirSync(work, { recursive: true })
  fs.mkdirSync(path.dirname(o.out), { recursive: true })
  const script = path.join(work, 'setup.nsi')
  fs.writeFileSync(script, '﻿' + setupScript(o))
  fs.rmSync(o.out, { force: true })
  const r = spawnSync(MAKENSIS, ['/V2', '/INPUTCHARSET', 'UTF8', script], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0 || !fs.existsSync(o.out)) throw new Error(`NSIS did not make the setup program:\n${(r.stdout || '').trim().split(/\r?\n/).slice(-12).join('\n')}${r.stderr || ''}`)
  const hash = crypto.createHash('sha256')
  const fd = fs.openSync(o.out, 'r')
  const buf = Buffer.alloc(1 << 22)
  for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0; ) hash.update(buf.subarray(0, n))
  fs.closeSync(fd)
  return { out: o.out, bytes: fs.statSync(o.out).size, sha256: hash.digest('hex') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fail = (m) => {
    console.error(`\nNot done: ${m}`)
    process.exit(1)
  }
  const args = process.argv.slice(2)
  const arg = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : null)
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const NAME = pkg.productName
  const FROM = path.resolve(arg('--from') || path.join(ROOT, 'dist', NAME))
  const OUT_DIR = path.resolve(arg('--out') || path.join(ROOT, 'dist'))
  const { sourceProblem } = await import('./get-ffmpeg-source.mjs')

  if (nsisProblem()) fail(`${nsisProblem()}\n  Fetch it once (2.4 MB) with: node packaging/get-nsis.mjs`)
  if (!fs.existsSync(path.join(FROM, 'resources', 'made-by-make-app.txt'))) fail(`"${FROM}" was not made by packaging/make-app.mjs. Make the folder first: node packaging/make-app.mjs`)
  const exe = `${NAME}.exe`
  for (const f of [exe, 'resources\\project.ico', 'resources\\setup\\READ ME.txt', 'licenses\\THIRD-PARTY.txt', 'Guide\\Guide.md'])
    if (!fs.existsSync(path.join(FROM, f))) fail(`"${f}" is missing from ${FROM}: make the folder again with the make-app of this version.`)
  // a setup program goes on a download page: FFmpeg's source goes next to it, as with the zip
  if (sourceProblem()) fail(`${sourceProblem()}\n  A setup program goes on a download page, and the licence of FFmpeg asks for its source next to it.\n  Fetch it once (about 10 MB) with: node packaging/get-ffmpeg-source.mjs`)
  const inside = JSON.parse(fs.readFileSync(path.join(FROM, 'resources', 'app', 'package.json'), 'utf8'))
  // what an installed copy does not get: the folder's own "user" (it keeps a person's things in
  // %APPDATA%), the READ ME written for the zip, make-app's mark, the texts kept for this script
  const skip = (rel) => /^(user|READ ME FIRST\.txt|resources\\made-by-make-app\.txt|resources\\setup)$/i.test(rel)
  const files = [...filesOf(FROM, skip), { src: path.join(FROM, 'resources', 'setup', 'READ ME.txt'), rel: 'READ ME.txt' }]
  const out = path.join(OUT_DIR, `${NAME} ${inside.version} Setup.exe`)
  console.log(`Making the setup program from ${FROM}\n  ${files.length} files, version ${inside.version} ...`)
  let made
  try {
    made = buildSetup(
      {
        name: NAME,
        exe,
        version: inside.version,
        id: NAME.replace(/[^A-Za-z0-9]/g, ''),
        kind: `${NAME.replace(/[^A-Za-z0-9]/g, '')}.Project`,
        ending: '.vedit',
        fileIcon: 'resources\\project.ico',
        icon: path.join(ROOT, 'src', 'renderer', 'public', 'icon.ico'),
        home: String(pkg.homepage || ''),
        files,
        out
      },
      path.join(ROOT, 'dist', 'setup-build')
    )
  } catch (e) {
    fail(e.message)
  }
  console.log(`\nMade: ${made.out}\n      ${Math.round(made.bytes / 1024 / 1024)} MB, sha256 ${made.sha256}`)
  console.log('It is not signed: Windows shows its blue box for it, and a browser may warn about the download.')
}
