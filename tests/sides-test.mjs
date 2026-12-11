// Left and right of a sound clip: a recording that is on one side only can play from both
// speakers ("Left on both", "Right on both", "Both mixed"), and a one-channel file plays at the
// same level in the preview as in the export. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'sides']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/sides`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const info = () => JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', 'bridge-3276.json'), 'utf8'))
const base = 'http://127.0.0.1:3276'
const hdr = () => ({ Authorization: `Bearer ${info().token}`, 'Content-Type': 'application/json' })
const get = async (r) => (await fetch(base + r, { headers: hdr() })).json()
const post = async (r, body) => {
  const res = await fetch(base + r, { method: 'POST', headers: hdr(), body: JSON.stringify(body) })
  const j = await res.json()
  if (!res.ok) throw new Error(`${r}: ${j.error}`)
  return j
}
const act = (name, args) => post('/action', { name, args }).then((r) => r.result)
const evaluate = (code) => post('/eval', { code }).then((r) => r.result)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (name) => {
  const r = await get(`/screenshot?dir=${encodeURIComponent(SCR + '/shots')}`)
  fs.renameSync(r.path, `${SCR}/shots/${name}.png`)
  console.log('screenshot ->', `${SCR}/shots/${name}.png`)
}
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const whole = () => get('/state')
const state = async () => (await whole()).project
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
const near = (a, b, by) => Math.abs(a - b) <= by
// how loud one side of a file is (its average, in dB; -91 = silent)
const loud = (file, side) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vn', '-af', `pan=mono|c0=c${side},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
const make = (file, expr, seconds = 4) => {
  if (!fs.existsSync(file)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs='${expr}':s=48000:d=${seconds}`, '-c:a', 'pcm_s16le', file])
}
const leftOnly = `${OUT}/leftonly.wav` // a microphone recorded on the left side only
const twoMics = `${OUT}/twomics.wav` // one sound on the left, another (half as loud) on the right
const mono = `${OUT}/mono.wav` // a one-channel file
make(leftOnly, '0.4*sin(2*PI*440*t)|0*t')
make(twoMics, '0.4*sin(2*PI*440*t)|0.2*sin(2*PI*1000*t)')
make(mono, '0.4*sin(2*PI*440*t)')
const FULL = 20 * Math.log10(0.4 / Math.SQRT2) // the average level of a tone that loud: about -11 dB
const PEAK = 20 * Math.log10(0.4) // and where a meter stands for it: about -8 dB

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const fps = 30
const fresh = async (file) => {
  await act('newProject')
  await act('setSettings', { width: 640, height: 360, fps })
  await act('importPaths', { paths: [file] })
  const p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 3, at: 0 })
  return (await state()).clips[0].id
}
const out = async (name) => {
  const file = `${OUT}/${name}.wav`
  await act('exportTo', { path: file, format: 'wav', loudness: null })
  return [loud(file, 0), loud(file, 1)]
}
// what the meters show while it plays: the highest level of the left and the right
const listen = async (ms = 800) => {
  await act('seek', 0.2)
  await act('play')
  await sleep(500)
  let l = -100
  let r = -100
  const until = Date.now() + ms
  while (Date.now() < until) {
    const lv = await act('getLevels')
    l = Math.max(l, lv.l)
    r = Math.max(r, lv.r)
    await sleep(40)
  }
  await act('pause')
  await sleep(150)
  return { l, r }
}
const live = async () => (await act('getLevels')).live

// ================= a recording on the left side only =================
let id = await fresh(leftOnly)
let e = await out('left-as-recorded')
check('as recorded, it is in the left speaker only', near(e[0], FULL, 0.3) && e[1] < -80, e.join(' / '))
let m = (await act('measureLoudness', { ids: [id] })).clips[0]
check('measuring it tells that the sound is only on the left', m.onlyOn === 'left' && near(m.sides[0], FULL, 0.5) && m.sides[1] === null, JSON.stringify(m))
const before = m.lufs
let r = await act('setChannels', { ids: [id], channels: 'left' })
let p = await state()
check('"left": the clip is set to play its left side from both speakers', r.clips === 1 && p.clips[0].channels === 'left')
e = await out('left-on-both')
check('exported: both speakers now have it, as loud as the left was', near(e[0], FULL, 0.3) && near(e[1], FULL, 0.3), e.join(' / '))
m = (await act('measureLoudness', { ids: [id] })).clips[0]
check('its loudness is measured as it now plays (two speakers: 3 louder), and the recording is still known to be one-sided', near(m.lufs - before, 3, 0.3) && m.onlyOn === 'left', `${before} -> ${m.lufs} LUFS`)
if (await live()) {
  let lv = await listen()
  check('the preview plays it from both speakers too', near(lv.l, PEAK, 1) && near(lv.r, PEAK, 1), `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}`)
  await act('setChannels', { ids: [id], channels: 'stereo' })
  lv = await listen()
  check('back to "as recorded": the right speaker is silent again in the preview', near(lv.l, PEAK, 1) && lv.r < -80, `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}`)
  await act('setChannels', { ids: [id], channels: 'mix' })
  lv = await listen()
  check('"mix" in the preview: both speakers, each at half', near(lv.l, PEAK - 6, 1) && near(lv.r, PEAK - 6, 1), `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}`)
  await act('setChannels', { ids: [id], channels: 'right' })
  lv = await listen()
  check('"right" in the preview: its right side is silent, so nothing plays', lv.l < -80 && lv.r < -80, `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}`)
} else console.log('(this computer has no sound output for the test copy: the live checks are skipped)')
await act('setChannels', { ids: [id], channels: 'mix' })
e = await out('left-mixed')
check('"mix" exported: both speakers, each at half (6 dB lower)', near(e[0], FULL - 6.02, 0.3) && near(e[1], FULL - 6.02, 0.3), e.join(' / '))
await act('setChannels', { ids: [id], channels: 'right' })
e = await out('left-right-side')
check('"right" exported: silence (its right side is empty)', e[0] < -80 && e[1] < -80, e.join(' / '))
await act('setChannels', { ids: [id], channels: 'stereo' })
p = await state()
check('"stereo" takes the setting off the clip again', !('channels' in p.clips[0]))

// ================= two microphones, one on each side =================
id = await fresh(twoMics)
e = await out('two-as-recorded')
check('as recorded: the loud one left, the quiet one right', near(e[0], FULL, 0.3) && near(e[1], FULL - 6.02, 0.3), e.join(' / '))
m = (await act('measureLoudness', { ids: [id] })).clips[0]
check('a recording with sound on both sides is not called one-sided', m.onlyOn === undefined && m.sides.every((x) => typeof x === 'number'), JSON.stringify(m.sides))
await act('setChannels', { ids: [id], channels: 'left' })
e = await out('two-left')
check('"left": the loud microphone on both speakers', near(e[0], FULL, 0.3) && near(e[1], FULL, 0.3), e.join(' / '))
await act('setChannels', { ids: [id], channels: 'right' })
e = await out('two-right')
check('"right": the quiet microphone on both speakers', near(e[0], FULL - 6.02, 0.3) && near(e[1], FULL - 6.02, 0.3), e.join(' / '))
// it stays with the pieces when the clip is cut, and comes back with undo
await act('seek', 1.5)
await act('split')
p = await state()
check('cutting the clip keeps the choice on both pieces', p.clips.length === 2 && p.clips.every((c) => c.channels === 'right'))
await act('undo')
await act('undo')
p = await state()
check('undo takes it back', p.clips.length === 1 && p.clips[0].channels === 'left')

// ================= a one-channel file =================
id = await fresh(mono)
// (an export can never be written over a file the project uses)
const guarded = await failsWith('exportTo', { path: mono, format: 'wav', loudness: null })
check('exporting onto a file the project uses is refused, and the file is untouched', /one of this project's own files/.test(guarded) && fs.statSync(mono).size > 380000 && fs.statSync(mono).size < 390000, guarded || `it exported (${fs.statSync(mono).size} bytes)`)
e = await out('mono-out')
// (the export plays a one-channel file from both speakers 3 dB lower each, which keeps its loudness)
check('exported: a one-channel file plays from both speakers', near(e[0], FULL - 3.01, 0.3) && near(e[1], FULL - 3.01, 0.3), e.join(' / '))
if (await live()) {
  await sleep(600) // (the editor asks once how many channels the file has)
  const lv = await listen()
  check('the preview plays it at the same level as the export', near(lv.l, PEAK - 3.01, 1) && near(lv.r, PEAK - 3.01, 1), `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}  (the export: ${(PEAK - 3.01).toFixed(1)})`)
}
m = (await act('measureLoudness', { ids: [id] })).clips[0]
check('a one-channel file is not called one-sided', m.onlyOn === undefined)
await act('setChannels', { ids: [id], channels: 'left' })
e = await out('mono-left')
check('"left" on a one-channel file changes nothing', near(e[0], FULL - 3.01, 0.3) && near(e[1], FULL - 3.01, 0.3), e.join(' / '))

// ================= rules =================
check('an unknown choice lists the choices', /"stereo", "left", "right", "mix"/.test(await failsWith('setChannels', { ids: [id], channels: 'sideways' })))
await act('select', [])
check('nothing selected: it says to select a clip', /Select a clip with sound/.test(await failsWith('setChannels', { channels: 'left' })))
const title = await act('addText', { text: 'No sound here', time: 0, duration: 2 })
check('a clip without sound is refused', /None of those clips has sound/.test(await failsWith('setChannels', { ids: [title], channels: 'left' })))

// ================= in the window: the Sound tab offers the fix by itself =================
id = await fresh(leftOnly)
await act('select', [id])
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'Sound').click(), 1)`)
let hint = ''
for (let i = 0; i < 30 && !hint; i++) {
  await sleep(200)
  hint = await evaluate(`document.querySelector('.sound-panel .side-hint')?.textContent || ''`)
}
check('the Sound tab says the sound is only on the left, and offers to fix it', /only on the left side/.test(hint) && /Put it on both sides/.test(hint), hint)
let choice = await evaluate(`[...document.querySelectorAll('.sound-panel .side-choice button')].map((b) => ({ name: b.textContent.trim(), on: b.classList.contains('on') }))`)
check('it shows the four choices, with "As recorded" lit', choice.map((c) => c.name).join() === 'As recorded,Left on both,Right on both,Both mixed' && choice.find((c) => c.on)?.name === 'As recorded', JSON.stringify(choice))
await shot('sides')
await evaluate(`(document.querySelector('.sound-panel .side-hint button').click(), 1)`)
await sleep(300)
p = await state()
choice = await evaluate(`[...document.querySelectorAll('.sound-panel .side-choice button')].filter((b) => b.classList.contains('on')).map((b) => b.textContent.trim())`)
check('one click puts it on both sides', p.clips[0].channels === 'left' && choice.join() === 'Left on both' && !(await evaluate(`!!document.querySelector('.sound-panel .side-hint')`)), choice.join())
await evaluate(`([...document.querySelectorAll('.sound-panel .side-choice button')].find((b) => b.textContent.trim() === 'As recorded').click(), 1)`)
await sleep(300)
check('"As recorded" puts it back', !('channels' in (await state()).clips[0]))
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'AI').click(), 1)`)
await act('newProject')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
