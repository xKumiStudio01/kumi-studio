// The settings of the motion presets: speed, delay, play-out, and each preset's own settings.
// Runs against the TEST copy (port 3276), which must already be running.
import { FFMPEG, FFPROBE } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/settings`
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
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
const psnrOf = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const lit = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', 'signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/YAVG=([\d.]+)/.exec(r.stderr) || [])[1])
}
let n = 0
const frameAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name || 'f' + n++}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const clipOf = async (id) => (await get('/state')).project.clips.find((c) => c.id === id)
const fps = 30

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps })
const presets = await act('listMotionPresets')
check('every preset lists its own settings', presets.length === 12 && presets.every((p) => p.settings.length >= 1), presets.map((p) => `${p.name} ${p.settings.length}`).join(', '))

// ---- speed and delay, on Stomp ----
const id = await act('addText', { motion: 'Stomp', time: 0, duration: 4 })
const at03 = await frameAt(0.3, 'stomp-03')
const at06 = await frameAt(0.6, 'stomp-06')
await act('setMotion', { ids: [id], speed: 2 })
let f = await frameAt(0.3, 'stomp-fast-03')
check('at double speed, 0.3 s looks like 0.6 s did', psnrOf(f.file, at06.file) > 40 && psnrOf(f.file, at03.file) < 30, `${psnrOf(f.file, at06.file).toFixed(1)} dB against the 0.6 s frame`)
await act('setMotion', { ids: [id], speed: 1, delay: 1 })
f = await frameAt(1.3, 'stomp-late-13')
const early = await frameAt(0.5, 'stomp-late-05')
check('with a 1 s delay, 1.3 s looks like 0.3 s did, and nothing shows before', psnrOf(f.file, at03.file) > 40 && lit(early.file) < 0.5, `${psnrOf(f.file, at03.file).toFixed(1)} dB; brightness before the start ${lit(early.file).toFixed(2)}`)
await act('setMotion', { ids: [id], delay: 0 })

// ---- its own settings ----
await act('setMotion', { ids: [id], set: { gap: 20 } })
f = await frameAt(0.6, 'stomp-gap-06')
let c = await clipOf(id)
check('a wider gap between words: the second word comes later', c.anim.set.gap === 20 && psnrOf(f.file, at06.file) < 32, `${psnrOf(f.file, at06.file).toFixed(1)} dB against the normal 0.6 s frame`)
await act('setMotion', { ids: [id], set: { bounce: 0.9 } })
c = await clipOf(id)
check('changing one setting keeps the others', c.anim.set.gap === 20 && c.anim.set.bounce === 0.9)
let msg = ''
try { await act('setMotion', { ids: [id], set: { wobble: 3 } }) } catch (e) { msg = String(e.message) }
check('a setting the preset does not have gives a clear message', /has no setting called "wobble"/.test(msg) && /gap/.test(msg), msg.slice(0, 90))
await act('setMotion', { ids: [id], preset: 'Stamp' })
c = await clipOf(id)
check('switching to another preset drops the old preset\'s settings', c.anim.preset === 'Stamp' && !c.anim.set)
await act('setMotion', { ids: [id], preset: 'Stomp', reset: true })

// ---- play it backwards at the end ----
await act('setMotion', { ids: [id], out: true })
const end = await frameAt(4 - 0.3, 'stomp-out')
const mid = await frameAt(2, 'stomp-mid')
const settled = await frameAt(1.5, 'stomp-settled')
check('with "play it backwards", the end mirrors the start', psnrOf(end.file, at03.file) > 38, `${psnrOf(end.file, at03.file).toFixed(1)} dB between 0.3 s before the end and 0.3 s after the start`)
check('and the middle holds still', psnrOf(mid.file, settled.file) > 45)
const mp4 = `${OUT}/out.mp4`
await act('exportTo', { path: mp4, range: { start: 0, end: 4 } })
let worst = 99
for (const T of [0.3, 2, 3.5, 3.8]) {
  const pv = await frameAt(T)
  const ex = `${OUT}/ex-${T}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', ex])
  worst = Math.min(worst, psnrOf(pv.file, ex))
}
const frames = Number(spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', mp4], { encoding: 'utf8' }).stdout.trim())
check('the export shows the same: in, hold, and out again', worst > 32 && frames === 120, `worst of four moments ${worst.toFixed(1)} dB, ${frames} frames for 4 s`)
// a preset that steps through content does not play out
const ws = await act('addText', { motion: 'Word Swap', time: 5, duration: 4 })
await act('setMotion', { ids: [ws], out: true })
const wsEnd = await frameAt(5 + 3.8, 'ws-end')
const wsHold = await frameAt(5 + 3, 'ws-hold')
check('Word Swap does not run backwards at the end', psnrOf(wsEnd.file, wsHold.file) > 45)

// ---- every setting of every preset, at both ends of its range ----
let t0 = 10
let bad = []
for (const p of presets) {
  const pid = await act('addText', { motion: p.name, time: t0, duration: 3 })
  for (const k of p.settings) {
    for (const v of [k.min, k.max]) {
      try {
        await act('setMotion', { ids: [pid], set: { [k.id]: v } })
        const fr = await frameAt(t0 + 2.6, 'range')
        if (!(lit(fr.file) > 0.3)) bad.push(`${p.name} ${k.id}=${v}: nothing drawn`)
      } catch (e) {
        bad.push(`${p.name} ${k.id}=${v}: ${String(e.message).slice(0, 60)}`)
      }
    }
    await act('setMotion', { ids: [pid], set: { [k.id]: k.default } })
  }
  t0 += 3.5
}
const tried = presets.reduce((sum, p) => sum + p.settings.length * 2, 0)
check('every setting of every preset works at both ends of its range', bad.length === 0, bad.length ? bad.join('; ') : `${tried} values tried`)
// a changed setting exports as previewed (Stamp at a steep angle, Flip Board slowed)
const st = await act('addText', { motion: 'Stamp', time: 60, duration: 3 })
await act('setMotion', { ids: [st], set: { angle: 25, kick: 2.5 }, speed: 0.5 })
await act('exportTo', { path: `${OUT}/stamp.mp4`, range: { start: 60, end: 63 } })
worst = 99
for (const T of [60.4, 60.7, 62]) {
  const pv = await frameAt(T)
  const ex = `${OUT}/exs-${T}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', `${OUT}/stamp.mp4`, '-vf', `select='eq(n,${Math.round((pv.time - 60) * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', ex])
  worst = Math.min(worst, psnrOf(pv.file, ex))
}
check('a preset with changed settings and half speed: the export matches the preview', worst > 32, `${worst.toFixed(1)} dB`)

// ---- a saved style keeps the settings ----
await act('saveStyle', { kind: 'text', name: 'Slow stamp', id: st })
const fresh = await act('addText', { text: 'SOLD', look: 'Slow stamp', time: 70 })
c = await clipOf(fresh)
check('a saved style carries the preset\'s settings', c.anim?.preset === 'Stamp' && c.anim.speed === 0.5 && c.anim.set?.angle === 25)
await act('deleteStyle', { kind: 'text', name: 'Slow stamp' })

// ---- the controls ----
await act('select', [id])
await act('seek', 2)
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const labels = await evaluate(`[...document.querySelectorAll('.inspector .slider span:first-child')].map((e) => e.textContent)`)
check('the Clip tab shows the preset\'s settings', ['Speed', 'Starts after', 'Gap between words', 'Bounce', 'Drop height'].every((l) => labels.includes(l)), labels.join(', '))
const outBox = `[...document.querySelectorAll('.inspector label')].find((l) => l.textContent.includes('Play it backwards'))?.querySelector('input')`
check('with a tick box for playing it backwards', (await evaluate(`!!${outBox} && ${outBox}.checked`)) === true)
await evaluate(`${outBox}.click()`)
await sleep(200)
c = await clipOf(id)
check('unticking it turns that off', c.anim.out === false)
await evaluate(`(() => { const row = [...document.querySelectorAll('.inspector .slider')].find((r) => r.querySelector('span').textContent === 'Bounce'); const el = row.querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '0.7'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await sleep(250)
c = await clipOf(id)
check('moving a setting\'s slider changes it', Math.abs((c.anim.set?.bounce ?? 0) - 0.7) < 0.011, JSON.stringify(c.anim.set))
await shot('settings-cliptab')
await evaluate(`[...document.querySelectorAll('.inspector button')].find((b) => b.textContent === 'Reset settings').click()`)
await sleep(200)
c = await clipOf(id)
check('Reset settings puts the preset back as approved', !c.anim.set && !c.anim.speed && !c.anim.out && c.anim.preset === 'Stomp', JSON.stringify(c.anim))
await act('select', [ws])
await sleep(250)
check('Word Swap has no play-backwards box', (await evaluate(`!!${outBox}`)) === false)
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
