// Runs the editor's test suites against a SEPARATE test copy of the editor (its own data folder,
// its own port 3276), never the copy you are working in.
//
//   node tests/run.mjs                 every suite
//   node tests/run.mjs audio-test      only the named ones
//   node tests/run.mjs --keep ...      leave the test copy open afterwards (for looking at it)
//   VEDIT_TEST_APP=<...\Kumi Studio.exe> node tests/run.mjs    the same suites against the packaged copy
//
// Build first (npm run build): the test copy runs what is in out/.
// What the suites write (exports, pictures) goes to a temp folder, not into the project:
// %TEMP%/vedit-tests, or the folder in VEDIT_TEST_OUT. Everything each suite printed is in its
// "logs" folder, one file per suite.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${OUT}/${d}`, { recursive: true })
const PORT = '3276'
const PID_FILE = `${OUT}/test-pid.txt`
// in an order where no suite depends on what another left behind (except the three ui-test steps:
// "note" and "sync" need "range" before them, so name all three when you run them by hand)
const ALL = ['welcome-test', 'name-test', 'icon-test', 'place-test', 'fold-test', 'sendnotes-test', 'manyseq-test', 'edge-test', 'firstlook-test', 'drop-test', 'overlay-test', 'scene-test', 'scenes-test', 'camera-test', 'camera-advanced-test', 'videostyles-test', 'rules-test', 'numbers-test', 'xml-test', 'alpha-test', 'playhead-test', 'laptop-test', 'seethrough-test', 'reverse-test', 'gpu-test', 'stabilize-test', 'area-test', 'lut-test', 'trial-test', 'wheels-test', 'versions-test', 'srt-test', 'guides-test', 'proxy-test', 'playback-test', 'noise-test', 'sides-test', 'mixer-test', 'templates-test', 'ramp-test', 'curves-test', 'maskmove-test', 'maskstart-test', 'scrub-test', 'marks-test', 'menus-test', 'sequences-test', 'layers-test', 'effects-test', 'transitions-test', 'basics-test', 'batch-test', 'export-test', 'shortcuts-test', 'trim-test', 'audio-test', 'keys-test', 'presets-test', 'settings-test', 'roll-test', 'text-test', 'motion-test', 'shapes-test', 'speed-test', 'links-test', 'transcript-test', 'captions-test', 'captiming-test', 'visuals-test', 'ui-test range', 'ui-test note', 'ui-test sync', 'cut-check', 'color-test']
// SOME SUITES ARE NOT PART OF THE PUBLIC SOURCE. They read real footage that belongs to whoever
// works on the editor, so they live in tests/real, which is kept out of the repository. Where
// that folder is missing those suites are passed over (and named), and all the others run: the
// others make their own footage.
const REAL = path.join(HERE, 'real')
const fileOf = (suite) => [path.join(HERE, `${suite}.mjs`), path.join(REAL, `${suite}.mjs`)].find((f) => fs.existsSync(f)) || null
// suites that open the shared sample project (a small packaged project that tests/real/e2e.mjs
// makes once from real footage; its name is in tests/real/sample-name.txt)
const NEED_SAMPLE = ['text-test', 'color-test', 'ui-test', 'agent-test']
const SAMPLE_NAME = fs.existsSync(path.join(REAL, 'sample-name.txt')) ? fs.readFileSync(path.join(REAL, 'sample-name.txt'), 'utf8').trim() : ''
const SAMPLE = SAMPLE_NAME ? `${OUT}/usb/${SAMPLE_NAME}/${SAMPLE_NAME}.vedit` : ''
const OWN_COPY = ['styles-test', 'start-test'] // these start and stop the test copy themselves

const args = process.argv.slice(2)
const keep = args.includes('--keep')
const names = args.filter((a) => !a.startsWith('--')).map((a) => a.replace(/\.mjs\b/, ''))
const wanted = names.length ? names : [...ALL, ...OWN_COPY]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let proc = null
const bridgeUp = async () => {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', `bridge-${PORT}.json`), 'utf8'))
    const r = await fetch(`http://127.0.0.1:${PORT}/usage`, { headers: { Authorization: `Bearer ${info.token}` } })
    return r.ok
  } catch {
    return false
  }
}
async function start() {
  if (await bridgeUp()) throw new Error(`Something already answers on port ${PORT}: a test copy is still open. Close it first.`)
  // VEDIT_TEST_APP: test the PACKAGED copy instead (the "Kumi Studio.exe" made by packaging/make-app.mjs)
  const packaged = process.env.VEDIT_TEST_APP
  proc = packaged
    ? spawn(packaged, [], { cwd: path.dirname(packaged), env: { ...process.env, VEDIT_TEST: '1', VEDIT_PORT: PORT }, detached: true, stdio: 'ignore' })
    : spawn(path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'), ['.'], { cwd: ROOT, env: { ...process.env, VEDIT_TEST: '1', VEDIT_PORT: PORT }, detached: true, stdio: 'ignore' })
  proc.unref()
  fs.writeFileSync(PID_FILE, String(proc.pid))
  for (let i = 0; i < 60; i++) {
    if (await bridgeUp()) return
    await sleep(500)
  }
  throw new Error('The test copy did not start.')
}
const stop = () => {
  if (!proc) return
  try {
    process.kill(proc.pid)
  } catch {
    /* already gone */
  }
  proc = null
}

let failed = 0
let passedOver = 0
function runSuite(name) {
  const [suite, ...stepArgs] = name.split(' ')
  const file = fileOf(suite)
  if (!file) {
    if ([...ALL, ...OWN_COPY].includes(suite)) {
      console.log(`=== ${name}: not in this copy (it needs footage that is not part of the source)`)
      passedOver++
      return
    }
    console.log(`=== ${name}: no such suite`)
    failed++
    return
  }
  const r = spawnSync(process.execPath, [file, ...stepArgs], { cwd: HERE, env: { ...process.env, VEDIT_PORT: PORT, VEDIT_TEST_OUT: OUT }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const text = `${r.stdout || ''}${r.stderr || ''}`
  // everything a suite printed (its numbers too) is kept, whether it passed or not
  fs.mkdirSync(`${OUT}/logs`, { recursive: true })
  fs.writeFileSync(`${OUT}/logs/${name.replace(/ /g, '-')}.log`, text)
  const bad = text.split(/\r?\n/).filter((l) => /^FAIL|FAILED|Error|error:/.test(l))
  // a suite passes when it ends cleanly with no failed check (a few only print a report)
  const ok = !bad.length && r.status === 0
  if (!ok) failed++
  console.log(`=== ${name}: ${ok ? 'passed' : 'FAILED'}`)
  if (!ok) console.log((bad.length ? bad : text.split(/\r?\n/).slice(-8)).slice(0, 12).join('\n'))
}

const shared = wanted.filter((n) => !OWN_COPY.includes(n))
const own = wanted.filter((n) => OWN_COPY.includes(n))
try {
  if (shared.length) {
    await start()
    if (SAMPLE && fileOf('e2e') && !fs.existsSync(SAMPLE) && shared.some((n) => NEED_SAMPLE.includes(n.split(' ')[0]))) {
      console.log('(making the sample project: this copies the test footage once and takes a few minutes)')
      for (const step of ['edit', 'package']) {
        const r = spawnSync(process.execPath, [fileOf('e2e'), step], { cwd: HERE, env: { ...process.env, VEDIT_PORT: PORT, VEDIT_TEST_OUT: OUT }, encoding: 'utf8' })
        if (r.status !== 0) throw new Error(`Could not make the sample project (${step}):\n${(r.stderr || r.stdout || '').slice(-600)}`)
      }
    }
    for (const n of shared) runSuite(n)
    if (!keep) stop()
  }
  if (own.length) {
    if (keep && shared.length) console.log(`(not run with --keep: ${own.join(', ')})`)
    else for (const n of own) runSuite(n)
  }
} finally {
  if (!keep) stop()
}
console.log(failed ? `\n${failed} suite(s) FAILED` : `\nevery suite passed${passedOver ? ` (${passedOver} not in this copy)` : ''}`)
process.exit(failed ? 1 : 0)
