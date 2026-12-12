// The setup program (packaging/make-setup.mjs): what it installs, what a newer one does to an
// older install, what its uninstaller takes away and what it leaves.
// The suite builds SMALL setup programs of made-up files under ANOTHER NAME ("Kumi Setup Test",
// its own entry in Windows, its own file ending) and installs them into a temp folder, without
// shortcuts. A real install of the editor, and the real entry for .vedit, are not touched: the
// suite checks that at the end.
// It needs NSIS (packaging/get-nsis.mjs); where that is missing the suite is passed over.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { PRODUCT, ROOT } from './paths.mjs'

const { nsisProblem } = await import(pathToFileURL(`${ROOT}/packaging/get-nsis.mjs`).href)
const { buildSetup, filesOf, setupScript } = await import(pathToFileURL(`${ROOT}/packaging/make-setup.mjs`).href)

let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (process.platform !== 'win32' || nsisProblem()) {
  console.log(`SKIP  ${process.platform !== 'win32' ? 'this is about Windows' : 'NSIS is not on this computer (node packaging/get-nsis.mjs fetches it)'}`)
  console.log('\nall passed')
  process.exit(0)
}

const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
const reg = (...args) => {
  try { return execFileSync(REG, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
}
const valueOf = (key, name) => {
  const out = reg('query', key, ...(name ? ['/v', name] : ['/ve']))
  const m = out ? /REG_SZ[ \t]+(.*?)\r?$/m.exec(out) : null
  return m ? m[1].trim() : null
}

const NAME = 'Kumi Setup Test'
const ID = 'KumiSetupTest'
const KIND = `HKCU\\Software\\Classes\\${ID}.Project`
const ENDING = 'HKCU\\Software\\Classes\\.vedit-setuptest'
const UNKEY = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${ID}`
const realId = PRODUCT.replace(/[^A-Za-z0-9]/g, '')
const real = () => ['HKCU\\Software\\Classes\\.vedit', `HKCU\\Software\\Classes\\${realId}.Project`, `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${realId}`].map((k) => reg('query', k, '/s') || 'nothing').join('|')
const realBefore = real()

const WORK = path.join(process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests'), 'setup')
fs.rmSync(WORK, { recursive: true, force: true })
fs.mkdirSync(WORK, { recursive: true })
const INST = path.join(WORK, 'Installed here') // (a blank in the name, as the real folder has)
const UNINST = path.join(INST, `Uninstall ${NAME}.exe`)

// a made-up "editor": a small real program (so it can be running), an icon, a few files
const folder = (name, extra) => {
  const dir = path.join(WORK, name)
  const put = (rel, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), data)
  }
  put(`${NAME}.exe`, fs.readFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'PING.EXE')))
  put('resources/project.ico', fs.readFileSync(`${ROOT}/src/renderer/public/project.ico`))
  put('resources/app/out/main.js', `// ${name}\n`)
  put('licenses/THIRD-PARTY.txt', 'whose work is in it\n')
  put('READ ME.txt', `${name}\n`)
  put('user/styles.json', '{"mine": true}\n') // (a folder's own "user" must never be installed)
  for (const [rel, data] of Object.entries(extra)) put(rel, data)
  return dir
}
const options = (dir, version) => ({
  name: NAME,
  exe: `${NAME}.exe`,
  version,
  id: ID,
  kind: `${ID}.Project`,
  ending: '.vedit-setuptest',
  fileIcon: 'resources\\project.ico',
  icon: `${ROOT}/src/renderer/public/icon.ico`.split('/').join('\\'),
  home: 'https://example.com/kumi-setup-test',
  files: filesOf(dir, (rel) => /^user$/i.test(rel)),
  out: path.join(WORK, `setup ${version}.exe`)
})
// (/D= and _?= must come last and WITHOUT quotes, blanks or not: that is NSIS's rule. So the
// line is handed over as written, through cmd, with the program's own path in quotes.)
const runLine = (program, tail) => spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${program}" ${tail}"`], { windowsVerbatimArguments: true, stdio: 'ignore' }).status
const install = (setup, ...more) => runLine(setup, ['/S', '/NOSHORTCUTS', ...more, `/D=${INST}`].join(' '))
const uninstall = async () => {
  spawnSync(UNINST, ['/S'])
  // (an uninstaller copies itself aside and goes on from there: wait until it has taken itself away)
  for (let i = 0; i < 60 && fs.existsSync(UNINST); i++) await sleep(250)
  await sleep(400)
}
const tree = (dir) => (fs.existsSync(dir) ? filesOf(dir).map((f) => f.rel).sort() : [])

let running = null
try {
  const one = folder('one', { 'resources/only-in-one.txt': 'gone in two\n', 'resources/tools/a/b/deep.txt': 'deep\n' })
  const two = folder('two', { 'resources/new-in-two.txt': 'new\n' })

  // ---- the script
  const script = setupScript(options(one, '1.0.0'))
  check('the setup asks for no administrator and installs for this Windows user only', /RequestExecutionLevel user/.test(script) && /InstallDir "\$LOCALAPPDATA\\Programs\\/.test(script) && !/HKLM/.test(script))
  check('it offers the Start menu, a desktop shortcut and the double-click, and its uninstaller takes the shortcuts away', /CreateShortcut "\$SMPROGRAMS\\/.test(script) && /CreateShortcut "\$DESKTOP\\/.test(script) && /Delete "\$SMPROGRAMS\\/.test(script) && /Delete "\$DESKTOP\\/.test(script) && /SecLink/.test(script))
  check('nothing is ever removed with its whole folder: files one by one, folders only when empty', !/RMDir\s+\/r/i.test(script) && /Delete "\$INSTDIR\\resources\\only-in-one\.txt"/.test(script))
  check('it is packed with zlib, the part of NSIS under the plain zlib licence', /SetCompressor zlib/.test(script) && !/lzma|bzip2/i.test(script))

  // ---- build and install
  const s1 = buildSetup(options(one, '1.0.0'), path.join(WORK, 'build one'))
  const s2 = buildSetup(options(two, '2.0.0'), path.join(WORK, 'build two'))
  check('NSIS makes the setup programs', fs.existsSync(s1.out) && fs.existsSync(s2.out) && s1.sha256.length === 64, `${Math.round(s1.bytes / 1024)} KB`)
  const code1 = install(s1.out)
  const got1 = tree(INST)
  check('a setup without questions installs every file of the folder into the place it was given', code1 === 0 && ['READ ME.txt', `${NAME}.exe`, 'resources\\only-in-one.txt', 'resources\\tools\\a\\b\\deep.txt', 'resources\\project.ico', `Uninstall ${NAME}.exe`].every((f) => got1.includes(f)), `${got1.length} files`)
  check('but not the folder\'s own "user"', !got1.some((f) => /^user\\/i.test(f)))
  check('Windows lists it under Apps with its version, its place and how to take it off', valueOf(UNKEY, 'DisplayName') === NAME && valueOf(UNKEY, 'DisplayVersion') === '1.0.0' && valueOf(UNKEY, 'InstallLocation') === INST && (valueOf(UNKEY, 'UninstallString') || '').includes(UNINST))
  const command = `"${path.join(INST, `${NAME}.exe`)}" "%1"`
  check('project files are tied to the installed program, with the icon that was installed', valueOf(ENDING) === `${ID}.Project` && valueOf(`${KIND}\\shell\\open\\command`) === command && valueOf(`${KIND}\\DefaultIcon`) === `${path.join(INST, 'resources', 'project.ico')},0` && valueOf(KIND) === `${NAME} project`, valueOf(`${KIND}\\shell\\open\\command`) || 'no entry')

  // ---- a newer one over it
  fs.writeFileSync(path.join(INST, 'resources', 'mine.txt'), 'a file somebody put there\n')
  const code2 = install(s2.out)
  const got2 = tree(INST)
  check('a newer setup over the older install: the new files are there', code2 === 0 && got2.includes('resources\\new-in-two.txt') && fs.readFileSync(path.join(INST, 'READ ME.txt'), 'utf8').trim() === 'two' && valueOf(UNKEY, 'DisplayVersion') === '2.0.0')
  check('a file only the older version had is gone, and so are its emptied folders', !got2.includes('resources\\only-in-one.txt') && !fs.existsSync(path.join(INST, 'resources', 'tools')))
  check('a file somebody added to the folder is still there', got2.includes('resources\\mine.txt'))
  check('the entry for project files survived the change of version', valueOf(`${KIND}\\shell\\open\\command`) === command)

  // ---- the program is open
  running = spawn(path.join(INST, `${NAME}.exe`), ['-n', '60', '127.0.0.1'], { stdio: 'ignore' })
  await sleep(1200)
  const before = fs.readFileSync(path.join(INST, 'READ ME.txt'), 'utf8')
  const code3 = install(s1.out)
  check('while the program is open a setup changes nothing and says so with its exit code', code3 === 3 && fs.readFileSync(path.join(INST, 'READ ME.txt'), 'utf8') === before && tree(INST).includes('resources\\new-in-two.txt'), `exit ${code3}`)
  const un = runLine(UNINST, `/S _?=${INST}`)
  check('and so does the uninstaller', un === 3 && fs.existsSync(path.join(INST, `${NAME}.exe`)) && valueOf(UNKEY, 'DisplayName') === NAME, `exit ${un}`)
  running.kill()
  running = null
  await sleep(1200)

  // ---- taking it off
  await uninstall()
  check('the uninstaller takes away every file it installed, and itself', tree(INST).join() === 'resources\\mine.txt', tree(INST).join(', '))
  check('what somebody added is left, in its folder', fs.existsSync(path.join(INST, 'resources', 'mine.txt')))
  check('Windows no longer lists it, and project files are no longer tied to it', reg('query', UNKEY) === null && reg('query', KIND) === null && valueOf(ENDING) === null)

  // ---- the entry for project files belongs to another copy
  install(s2.out)
  reg('add', `${KIND}\\shell\\open\\command`, '/ve', '/d', '"C:\\Another place\\Other copy.exe" "%1"', '/f')
  await uninstall()
  check('an entry that names another copy of the editor is left alone by the uninstaller', valueOf(`${KIND}\\shell\\open\\command`) === '"C:\\Another place\\Other copy.exe" "%1"' && reg('query', UNKEY) === null)
  reg('delete', KIND, '/f')
  reg('delete', ENDING, '/f')

  // ---- without the double-click
  install(s2.out, '/NOLINK')
  check('with /NOLINK nothing is written about project files', reg('query', KIND) === null && valueOf(ENDING) === null && tree(INST).includes(`${NAME}.exe`))
  await uninstall()
  fs.rmSync(path.join(INST, 'resources', 'mine.txt'), { force: true })

  check('a real install of the editor and the real entry for .vedit are exactly as they were', real() === realBefore)
} finally {
  if (running) running.kill()
  if (fs.existsSync(UNINST)) await uninstall().catch(() => {})
  reg('delete', KIND, '/f')
  reg('delete', ENDING, '/f')
  reg('delete', UNKEY, '/f')
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
