#!/usr/bin/env node
// Makes the PACKAGED COPY of the editor: one folder with "Kumi Studio.exe" in it that runs on a
// Windows PC (64-bit, Windows 10 or later) with nothing else installed: no Node.js, no npm, no
// setup step. Copy the folder (or its zip) to another PC or a USB drive and double-click the exe.
//
// Nothing is downloaded. The copy is put together from what is already in this folder: the
// Electron program (node_modules/electron/dist), the built editor (out/), ffmpeg and ffprobe, the
// AI helper scripts (tools/) and, if it is here, the speech engine (tools/whisper).
//
//   node packaging/make-app.mjs               -> dist/Kumi Studio/
//   node packaging/make-app.mjs --zip         -> also dist/Kumi Studio <version> (Windows).zip
//   node packaging/make-app.mjs --no-speech   -> leave the speech engine out (about 480 MB smaller;
//                                                captions from speech and the transcript then say so)
//   node packaging/make-app.mjs --no-build    -> use out/ as it is (otherwise "npm run build" runs first)
//   node packaging/make-app.mjs --out <dir>   -> somewhere else than dist/
//
// How the packaged copy differs from running in this folder is in src/main/paths.ts.
// A real setup program (Start menu entry, uninstaller, .vedit opening on a double click) is a
// later step on top of this folder: see PLAN.md.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cameraExample } from './camera-example.mjs'
import { exeLook, setExeLook } from './exe-resources.mjs'
import { FFMPEG_SOURCE, SOURCE_FILE, sourceProblem } from './get-ffmpeg-source.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const args = process.argv.slice(2)
const has = (f) => args.includes(f)
const outAt = args.indexOf('--out')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const NAME = pkg.productName || 'Kumi Studio'
const DIST = path.resolve(outAt >= 0 && args[outAt + 1] ? args[outAt + 1] : path.join(ROOT, 'dist'))
const APP = path.join(DIST, NAME)
const MARK = path.join(APP, 'resources', 'made-by-make-app.txt')
const say = (t) => console.log(t)
const fail = (t) => {
  console.error(`\nNot made: ${t}`)
  process.exit(1)
}
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, { recursive: true })
}
const sizeOf = (p) => {
  const st = fs.statSync(p)
  if (!st.isDirectory()) return st.size
  return fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0)
}
const mb = (n) => `${Math.round(n / 1024 / 1024)} MB`

if (process.platform !== 'win32') fail('this makes the Windows copy and has to run on Windows (the Electron program in node_modules is the Windows one).')
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist')
if (!fs.existsSync(path.join(electron, 'electron.exe'))) fail('node_modules/electron/dist/electron.exe is missing. Run "npm install" in the editor folder first.')
// the editor's icon: made from the drawing in packaging/icon by make-icon.cjs, kept in the source
const ICON = path.join(ROOT, 'src', 'renderer', 'public', 'icon.ico')
if (!fs.existsSync(ICON)) fail('the icon is missing (src/renderer/public/icon.ico). Make it with: node_modules\\electron\\dist\\electron.exe packaging\\icon\\make-icon.cjs')
// a zip is what goes on a download page, and FFmpeg's source has to be offered beside it there
if (has('--zip') && sourceProblem()) fail(`${sourceProblem()}\n  A zip goes on a download page, and the licence of FFmpeg asks for its source next to it.\n  Fetch it once (about 10 MB) with: node packaging/get-ffmpeg-source.mjs`)

// ---- 1. the editor itself, freshly built
if (!has('--no-build')) {
  say('Building the editor (npm run build)...')
  const r = spawnSync('npm run build', { cwd: ROOT, shell: true, stdio: ['ignore', 'ignore', 'inherit'] })
  if (r.status !== 0) fail('the build failed (see above).')
}
if (!fs.existsSync(path.join(ROOT, 'out', 'main', 'index.js'))) fail('out/main/index.js is missing: the editor has not been built.')

// ---- 2. an empty place to put it. Only a folder this script made itself is ever cleared.
// What was saved in that copy's own "user" folder (styles, shortcuts, presets, LUTs) is KEPT: it
// is moved aside here and put back at the very end (after the zip, so a zip never carries it).
// If an earlier run stopped halfway, the folder it moved aside is still there and is used.
const KEPT = path.join(DIST, `${NAME} - user folder (kept while rebuilding)`)
if (fs.existsSync(APP)) {
  if (!fs.existsSync(MARK)) fail(`"${APP}" already exists and was not made by this script. Move it away or pick another place with --out.`)
  const own = path.join(APP, 'user')
  // An editor that is OPEN keeps its program file locked. Find that out before anything is moved:
  // its "user" folder must not be taken from under it (that happened once, for a minute).
  const program = path.join(APP, `${NAME}.exe`)
  if (fs.existsSync(program)) {
    try {
      fs.closeSync(fs.openSync(program, 'r+'))
    } catch (e) {
      fail(`"${APP}" is open (${e.code || e.message}). Nothing was changed. Close that editor and run this again, or make the copy somewhere else with --out.`)
    }
  }
  let moved = false
  try {
    if (fs.existsSync(own)) {
      if (!fs.existsSync(KEPT)) {
        fs.renameSync(own, KEPT)
        moved = true
      } else fs.cpSync(own, KEPT, { recursive: true, force: false }) // add what is new, replace nothing already kept
    }
    fs.rmSync(APP, { recursive: true, force: true })
  } catch (e) {
    // (the copy is still there: it gets its "user" folder back)
    let back = ''
    try {
      if (moved && fs.existsSync(APP) && !fs.existsSync(own)) {
        fs.renameSync(KEPT, own)
        back = ' Its "user" folder was put back.'
      }
    } catch {
      back = ` Its "user" folder is in "${KEPT}": put it back as "${own}".`
    }
    fail(`could not replace "${APP}" (${e.code || e.message}). Is the packaged editor still open? Close it and run this again.${back}`)
  }
}
fs.mkdirSync(APP, { recursive: true })

// ---- 3. the program (Electron), under the editor's name
say('Copying the program...')
copy(electron, APP)
fs.renameSync(path.join(APP, 'electron.exe'), path.join(APP, `${NAME}.exe`))
// The program file is Electron's. Until it is told otherwise it calls itself "Electron" in the
// taskbar, in Task Manager and in "Open with", and wears Electron's icon: give it the editor's
// own (exe-resources.mjs says how, and what it leaves alone). Then start it once, as a plain
// script runner, to be sure it is still a program that runs.
say('Giving the program its name and icon...')
{
  const exe = path.join(APP, `${NAME}.exe`)
  const was = exeLook(exe).strings
  try {
    setExeLook(exe, {
      ico: fs.readFileSync(ICON),
      version: pkg.version,
      strings: {
        FileDescription: NAME,
        ProductName: NAME,
        InternalName: NAME,
        OriginalFilename: `${NAME}.exe`,
        CompanyName: `the ${NAME} authors`,
        FileVersion: pkg.version,
        ProductVersion: pkg.version,
        LegalCopyright: `${NAME}: Copyright (C) ${new Date().getFullYear()} the ${NAME} authors, GNU GPL version 3 or later. This program file is Electron: ${was.LegalCopyright || 'Copyright (C) GitHub, Inc.'} MIT licence.`,
        Comments: `Built on Electron ${was.ProductVersion || ''}`.trim()
      }
    })
  } catch (e) {
    fail(`could not give the program its name and icon: ${e.message}.`)
  }
  const tried = spawnSync(exe, ['-e', 'process.stdout.write("it runs")'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60000 })
  if (tried.status !== 0 || tried.stdout !== 'it runs') fail(`the program does not start any more after it was given its name and icon (${tried.error?.message || tried.stderr || 'exit ' + tried.status}).`)
}
fs.rmSync(path.join(APP, 'resources', 'default_app.asar'), { force: true }) // Electron's own start page: not ours
fs.writeFileSync(MARK, `Made by packaging/make-app.mjs on ${new Date().toISOString()} (version ${pkg.version}).\r\n`)

// ---- 4. the editor: resources/app (plain files, so they can be read and checked)
const app = path.join(APP, 'resources', 'app')
fs.mkdirSync(app, { recursive: true })
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: pkg.name, productName: NAME, version: pkg.version, description: pkg.description, main: pkg.main, license: pkg.license, homepage: pkg.homepage }, null, 2))
copy(path.join(ROOT, 'out'), path.join(app, 'out'))

// ffmpeg: the Windows 64-bit program that the ffmpeg-static package carries
const mods = path.join(ROOT, 'node_modules')
for (const f of ['index.js', 'package.json', 'LICENSE', 'ffmpeg.exe', 'ffmpeg.exe.LICENSE', 'ffmpeg.exe.README']) copy(path.join(mods, 'ffmpeg-static', f), path.join(app, 'node_modules', 'ffmpeg-static', f))

// ---- 5. the tools other programs start: real files next to the app, in resources/tools
const tools = path.join(APP, 'resources', 'tools')
for (const f of ['vedit-mcp.mjs', 'vedit.mjs']) copy(path.join(ROOT, 'tools', f), path.join(tools, f))
// the icon project files wear in Windows: a real file beside the tools, because the registry
// names it (main/filetype.ts, fileIcon in main/paths.ts)
{
  const fileIco = path.join(ROOT, 'src', 'renderer', 'public', 'project.ico')
  if (!fs.existsSync(fileIco)) fail('the project files\' icon is missing (src/renderer/public/project.ico). Make it with: node_modules\\electron\\dist\\electron.exe packaging\\icon\\make-icon.cjs')
  copy(fileIco, path.join(APP, 'resources', 'project.ico'))
}
// ffprobe: from the SAME build as ffmpeg (tools/ffprobe, fetched once by packaging/get-ffprobe.mjs).
// Both are GPL programs: a copy only goes out when one named source covers the two of them.
const probeDir = path.join(ROOT, 'tools', 'ffprobe')
if (!fs.existsSync(path.join(probeDir, 'ffprobe.exe'))) fail('tools/ffprobe/ffprobe.exe is missing. Run "node packaging/get-ffprobe.mjs" once (one download of about 88 MB).')
{
  const build = (exe) => (/version (\S+)/.exec(execFileSync(exe, ['-version'], { encoding: 'utf8' })) || [])[1] || ''
  const a = build(path.join(mods, 'ffmpeg-static', 'ffmpeg.exe'))
  const b = build(path.join(probeDir, 'ffprobe.exe'))
  if (!a || a !== b) fail(`ffmpeg.exe is build "${a}" and ffprobe.exe is build "${b}": they must be the same build, or THIRD-PARTY.txt is not true. Run "node packaging/get-ffprobe.mjs".`)
  // ...and the source offered beside a download is the source of THIS build
  if (!a.startsWith(`${FFMPEG_SOURCE.version}-`)) fail(`ffmpeg.exe is build "${a}", but the source named in packaging/get-ffmpeg-source.mjs is FFmpeg ${FFMPEG_SOURCE.version}. Bring that file, get-ffprobe.mjs and THIRD-PARTY.txt in step with the build.`)
}
copy(probeDir, path.join(tools, 'ffprobe'))
const whisper = path.join(ROOT, 'tools', 'whisper')
const speech = !has('--no-speech') && fs.existsSync(path.join(whisper, 'bin', 'whisper-cli.exe')) && fs.existsSync(path.join(whisper, 'models'))
if (speech) {
  say('Copying the speech engine (the big part)...')
  copy(whisper, path.join(tools, 'whisper'))
} else say(has('--no-speech') ? 'Leaving the speech engine out (--no-speech).' : 'No speech engine here (tools/whisper): the copy is made without it.')

// ---- 6. the papers: what it is, how to start it, whose work is in it
// (the day it was made, by this PC's clock: several copies can share one version number, and a report of a problem should say which one)
const BUILT = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
// {HOME}: the page the editor lives on (newer copies, its source, where to report a problem).
// It is written in ONE place, "homepage" in package.json; the papers and the packaged guide say it.
const HOME = String(pkg.homepage || '').replace(/\/+$/, '')
if (!/^https:\/\/[^\s/]+\/\S+$/.test(HOME)) fail('package.json has no "homepage" (an https address): READ ME FIRST.txt, THIRD-PARTY.txt and the guide tell people where the editor, its source and FFmpeg\'s source are to be found.')
const fill = (text) =>
  text
    .replace(/\{VERSION\}/g, pkg.version)
    .replace(/\{HOME\}/g, HOME)
    .replace(/\{NAME\}/g, NAME)
    .replace(/\{BUILT\}/g, BUILT)
    .replace(/\{SPEECH\}/g, speech ? SPEECH_IN : SPEECH_OUT)
    .replace(/\r?\n/g, '\r\n')
const SPEECH_IN =
  'It is included (the English "small" model). It needs the "Microsoft Visual C++\n  Redistributable", which most PCs already have. If captions from speech will not start,\n  install it from microsoft.com (search for: Visual C++ Redistributable x64).'
const SPEECH_OUT =
  'It is NOT in this copy. The Captions and Transcript tabs say where its folder belongs if\n  you want to add it later; everything else works without it.'
fs.writeFileSync(path.join(APP, 'READ ME FIRST.txt'), fill(fs.readFileSync(path.join(HERE, 'READ ME FIRST.txt'), 'utf8')))
// The same for a copy the SETUP PROGRAM installs (packaging/make-setup.mjs takes it from here and
// installs it as "READ ME.txt" in place of the one above: an installed copy has no "user"
// folder and is not started, renewed or removed the way a folder is).
fs.mkdirSync(path.join(APP, 'resources', 'setup'), { recursive: true })
fs.writeFileSync(path.join(APP, 'resources', 'setup', 'READ ME.txt'), fill(fs.readFileSync(path.join(HERE, 'READ ME (installed).txt'), 'utf8')))
const lic = path.join(APP, 'licenses')
fs.mkdirSync(lic, { recursive: true })
fs.writeFileSync(path.join(lic, 'THIRD-PARTY.txt'), fill(fs.readFileSync(path.join(HERE, 'THIRD-PARTY.txt'), 'utf8')))
fs.renameSync(path.join(APP, 'LICENSE'), path.join(lic, 'Electron LICENSE.txt'))
fs.renameSync(path.join(APP, 'LICENSES.chromium.html'), path.join(lic, 'LICENSES.chromium.html'))
// the editor's own licence (LICENSE in the editor's folder): no copy goes out without it
if (!fs.existsSync(path.join(ROOT, 'LICENSE')) || !/GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))) fail('LICENSE (the GNU General Public License, version 3) is missing from the editor\'s folder: a copy may not be handed out without the editor\'s own licence.')
if (pkg.license !== 'GPL-3.0-or-later') fail(`package.json says the licence is "${pkg.license}", THIRD-PARTY.txt says GPL version 3 or later: make them agree first.`)
fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(lic, 'LICENSE (this editor, GPL v3).txt'))
fs.copyFileSync(path.join(mods, 'ffmpeg-static', 'ffmpeg.exe.LICENSE'), path.join(lic, 'FFmpeg LICENSE (GPL v3).txt'))
fs.copyFileSync(path.join(mods, 'ffmpeg-static', 'ffmpeg.exe.README'), path.join(lic, 'FFmpeg build README.txt'))
fs.copyFileSync(path.join(mods, 'react', 'LICENSE'), path.join(lic, 'React LICENSE.txt'))
fs.copyFileSync(path.join(mods, 'three', 'LICENSE'), path.join(lic, 'three.js LICENSE.txt'))
// the speech engine's two licence texts (kept in packaging/licenses, so nothing is fetched here); a copy
// that carries the engine is not made without them
if (speech)
  for (const f of ['whisper.cpp LICENSE.txt', 'Whisper model LICENSE (OpenAI).txt']) {
    if (!fs.existsSync(path.join(HERE, 'licenses', f))) fail(`packaging/licenses/${f} is missing: the speech engine may not be handed out without its licence text. Put the file back, or use --no-speech.`)
    fs.copyFileSync(path.join(HERE, 'licenses', f), path.join(lic, f))
  }

// The guide: README.md in the editor's own folder, with its pictures. A few parts of that text
// only fit one of the two copies (how to start it, how to connect a chat, how to pass it on).
// In README.md they are marked, each marker on a line of its own:
//   <!-- workshop -->   ...lines only for the editor's own (source) folder...   <!-- /workshop -->
//   <!-- packaged       ...lines only for the packaged copy, hidden in README.md...   -->
// Here the first kind is taken out and the second kind is shown.
const guide = fs
  .readFileSync(path.join(ROOT, 'README.md'), 'utf8')
  .replace(/^<!-- workshop -->\r?\n[\s\S]*?^<!-- \/workshop -->\r?\n/gm, '')
  .replace(/^<!-- packaged\r?\n([\s\S]*?)^-->\r?\n/gm, '$1')
if (/<!-- \/?(workshop|packaged)/.test(guide)) fail('README.md has a "workshop" or "packaged" marker that is not closed (each marker goes on a line of its own).')
if (/Start Kumi Studio\.cmd|make-app/.test(guide)) fail('the guide for the packaged copy still names "Start Kumi Studio.cmd" or make-app: that part of README.md belongs between <!-- workshop --> markers.')
if (!guide.includes('{HOME}')) fail('the guide for the packaged copy no longer says where the editor lives ({HOME} in a "packaged" part of README.md).')
fs.mkdirSync(path.join(APP, 'Guide'), { recursive: true })
fs.writeFileSync(path.join(APP, 'Guide', 'Guide.md'), guide.replace(/\{HOME\}/g, HOME))
fs.writeFileSync(path.join(APP, 'Guide', 'Sunset Junction.vedit'), JSON.stringify(cameraExample(), null, 2) + '\n')
// Only the pictures the guide SHOWS go along. A picture the guide does not show
// does not belong in docs/ at all (working pictures live in private/), and is never copied.
const shown = [...new Set([...guide.matchAll(/\bdocs\/([\w.-]+\.(?:png|jpe?g|gif))/g)].map((m) => m[1]))]
fs.mkdirSync(path.join(APP, 'Guide', 'docs'), { recursive: true })
for (const f of shown) {
  if (!fs.existsSync(path.join(ROOT, 'docs', f))) fail(`the guide shows docs/${f}, and that picture is not there.`)
  fs.copyFileSync(path.join(ROOT, 'docs', f), path.join(APP, 'Guide', 'docs', f))
}
// Nothing readable in the copy may name the person who made it (a path from this PC that got
// into a text or a script). Pictures cannot be read here: look at a new guide picture before it
// goes into docs, above all its bottom line and the AI panel, where file paths show.
const maker = (os.userInfo().username || '').toLowerCase()
if (maker.length >= 3) {
  const named = []
  const look = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) look(p)
      else if (/\.(m?js|cjs|json|vedit|txt|md|html?|css|map|cmd|bat|ya?ml)$/i.test(e.name) && fs.statSync(p).size < 30e6 && fs.readFileSync(p, 'latin1').toLowerCase().includes(maker)) named.push(path.relative(APP, p))
    }
  }
  look(APP)
  if (named.length) fail(`these files in the copy contain this PC's user name ("${maker}"), so the copy was not finished:\n  ${named.join('\n  ')}`)
}

// ---- 7. "user": the owner's own styles, shortcuts, presets and LUTs live here, so they travel
// with this folder. It starts EMPTY: the maker's own settings are not handed to other people.
const userReadMe = () => fs.writeFileSync(path.join(APP, 'user', 'read me.txt'), fill(fs.readFileSync(path.join(HERE, 'user read me.txt'), 'utf8')))
fs.mkdirSync(path.join(APP, 'user'), { recursive: true })
userReadMe()
// what was saved in the copy this one replaces goes back in (see step 2), after the zip is written
const putBack = () => {
  if (!fs.existsSync(KEPT)) return
  const count = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + count(path.join(p, f)), 0) : 1)
  const saved = count(KEPT) - (fs.existsSync(path.join(KEPT, 'read me.txt')) ? 1 : 0)
  fs.cpSync(KEPT, path.join(APP, 'user'), { recursive: true })
  userReadMe()
  fs.rmSync(KEPT, { recursive: true, force: true })
  if (saved > 0) say(`Kept: what was saved in this copy's "user" folder (${saved} file${saved === 1 ? '' : 's'}). It is not in the zip.`)
}

say(`\nMade: ${APP}\n      ${mb(sizeOf(APP))}${speech ? ' (speech engine included)' : ' (without the speech engine)'}`)

// ---- 8. one file to hand over (Windows' own tar writes zip files)
if (has('--zip')) {
  const zip = path.join(DIST, `${NAME} ${pkg.version} (Windows).zip`)
  fs.rmSync(zip, { force: true })
  say('Zipping (a few minutes)...')
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  const r = spawnSync(tar, ['-a', '-c', '-f', zip, '-C', DIST, NAME], { stdio: ['ignore', 'ignore', 'inherit'] })
  if (r.status !== 0 || !fs.existsSync(zip)) {
    putBack()
    fail('the zip could not be written (the folder itself is fine).')
  }
  say(`Zip:  ${zip}\n      ${mb(sizeOf(zip))}`)
  say(`With it on the download page, always: ${SOURCE_FILE}\n      (FFmpeg ${FFMPEG_SOURCE.version}'s source code; THIRD-PARTY.txt promises it is offered there)`)
}
putBack()
