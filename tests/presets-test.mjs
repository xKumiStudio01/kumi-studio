// The 12 motion presets: contact sheets to look at, preview vs export, and the controls.
// Runs against the TEST copy (port 3276), which must already be running.
import { FFMPEG, FFPROBE } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/presets`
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
const frameAt = async (T, file) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return f
}

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
const fonts = await evaluate(`(() => { const c = document.createElement('canvas').getContext('2d'); const w = (f) => { c.font = '700 100px ' + f; return Math.round(c.measureText('HAMBURGEFONS').width) }; return { condensed: w('"Bahnschrift Condensed", monospace'), plain: w('"Bahnschrift", monospace'), mono: w('monospace'), stencil: w('"Stencil", monospace') } })()`)
check('the condensed type the presets use is on this PC', fonts.condensed !== fonts.mono && fonts.condensed < fonts.plain, JSON.stringify(fonts))

const presets = await act('listMotionPresets')
check('all 12 presets are listed', presets.length === 12, presets.map((p) => p.name).join(', '))
// a gray card behind the titles so dark parts show (a text clip with a big box)
const SLOT = 4
const ids = {}
for (let i = 0; i < presets.length; i++) ids[presets[i].name] = await act('addText', { motion: presets[i].name, time: i * SLOT, duration: 3.6 })
let s = await get('/state')
const clips = s.project.clips
check('every preset made an animated title', presets.every((p) => clips.find((c) => c.id === ids[p.name])?.anim?.preset === p.name))

// ---- contact sheets: five moments of each preset ----
const moments = [0.2, 0.5, 0.9, 1.4, 3.0]
for (let i = 0; i < presets.length; i++) {
  const files = []
  for (const m of moments) {
    const file = `${OUT}/p${i}-${m}.jpg`
    await frameAt(i * SLOT + m, file)
    files.push(file)
  }
  const args = ['-y', '-v', 'error']
  for (const f of files) args.push('-i', f)
  args.push('-filter_complex', `${files.map((_, k) => `[${k}:v]scale=216:384,pad=220:388:2:2:color=0x444444[t${k}]`).join(';')};${files.map((_, k) => `[t${k}]`).join('')}hstack=inputs=${files.length}`, `${OUT}/sheet-${String(i + 1).padStart(2, '0')}.png`)
  execFileSync(FFMPEG, args)
}
for (let g = 0; g < 4; g++) {
  const rows = [0, 1, 2].map((k) => `${OUT}/sheet-${String(g * 3 + k + 1).padStart(2, '0')}.png`)
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', rows[0], '-i', rows[1], '-i', rows[2], '-filter_complex', 'vstack=inputs=3', `${OUT}/sheets-${g + 1}.png`])
}
console.log('contact sheets ->', `${OUT}/sheets-1.png … sheets-4.png  (rows: ${presets.map((p) => p.name).join(', ')}; columns: ${moments.join('s, ')}s)`)

// ---- the picture is not empty once settled, and it really moves ----
for (let i = 0; i < presets.length; i++) {
  const moving = psnrOf(`${OUT}/p${i}-0.2.jpg`, `${OUT}/p${i}-3.jpg`)
  const lit = spawnSync(FFMPEG, ['-hide_banner', '-i', `${OUT}/p${i}-3.jpg`, '-vf', 'signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' })
  const yavg = Number((/YAVG=([\d.]+)/.exec(lit.stderr) || [])[1])
  check(`${presets[i].name}: shows something when settled, and differs mid-move`, yavg > 1.5 && moving < 40, `brightness ${yavg.toFixed(1)}, mid-move vs settled ${moving.toFixed(1)} dB`)
}

// ---- preview and export agree, mid-move and settled ----
const fps = 30
for (const i of [0, 1, 3, 5, 9, 10, 11]) {
  const start = i * SLOT
  const mp4 = `${OUT}/exp-${i}.mp4`
  await act('exportTo', { path: mp4, range: { start, end: start + 3 } })
  let worst = 99
  for (const local of [0.3, 0.7, 2.5]) {
    const pv = `${OUT}/pv-${i}-${local}.jpg`
    const f = await frameAt(start + local, pv)
    const ex = `${OUT}/ex-${i}-${local}.png`
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round((f.time - start) * fps)})',scale=${f.width}:${f.height}`, '-frames:v', '1', ex])
    worst = Math.min(worst, psnrOf(pv, ex))
  }
  check(`${presets[i].name}: the export matches the preview`, worst > 30, `worst of three moments ${worst.toFixed(1)} dB`)
  const probe = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', mp4], { encoding: 'utf8' })
  if (i === 0) check('the export has the right length', Number(probe.stdout.trim()) === 90, `${probe.stdout.trim()} frames for 3s`)
}
// a range that starts in the middle of the move
const startMid = 10 * SLOT + 0.2
await act('exportTo', { path: `${OUT}/mid.mp4`, range: { start: startMid, end: startMid + 1 } })
const pvMid = `${OUT}/pv-mid.jpg`
const fm = await frameAt(startMid + 0.1, pvMid)
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', `${OUT}/mid.mp4`, '-vf', `select='eq(n,${Math.round((fm.time - startMid) * fps)})',scale=${fm.width}:${fm.height}`, '-frames:v', '1', `${OUT}/ex-mid.png`])
check('an export that starts in the middle of a move starts mid-move', psnrOf(pvMid, `${OUT}/ex-mid.png`) > 30, `${psnrOf(pvMid, `${OUT}/ex-mid.png`).toFixed(1)} dB`)

// ---- commands ----
const stompId = ids['Stomp']
await act('setMotion', { ids: [stompId], preset: 'glitch', accent: '#00ff88' })
let c = (await get('/state')).project.clips.find((x) => x.id === stompId)
check('setMotion changes the preset and its color', c.anim.preset === 'Glitch' && c.anim.accent === '#00ff88')
await act('setMotion', { ids: [stompId], preset: null })
c = (await get('/state')).project.clips.find((x) => x.id === stompId)
check('preset: null takes the animation off', !c.anim)
await act('undo'); await act('undo')
let msg = ''
try { await act('setMotion', { ids: [stompId], preset: 'Wobble' }) } catch (e) { msg = String(e.message) }
check('an unknown preset gives a clear message', /No motion preset called "Wobble"/.test(msg) && /Stomp/.test(msg), msg.slice(0, 90))
// a saved style keeps the motion
await act('saveStyle', { kind: 'text', name: 'Stamp red', id: ids['Stamp'] })
const fresh = await act('addText', { text: 'SOLD', look: 'Stamp red', time: 60 })
c = (await get('/state')).project.clips.find((x) => x.id === fresh)
check('a saved style carries its motion preset', c.anim?.preset === 'Stamp' && c.text.text === 'SOLD')
await act('deleteStyle', { kind: 'text', name: 'Stamp red' })

// ---- the controls ----
await act('select', [ids['Engraved']])
await act('seek', 11 * SLOT + 3)
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const sel = await evaluate(`(() => { const s = document.querySelector('.inspector select[title^="Animate"]'); return s ? { value: s.value, options: s.options.length } : null })()`)
check('the Clip tab shows the Motion menu with the preset in use', !!sel && sel.value === 'Engraved' && sel.options === 13, JSON.stringify(sel))
await shot('presets-cliptab')
await evaluate(`document.querySelector('.split-button .arrow').click()`)
await sleep(200)
const menu = await evaluate(`[...document.querySelectorAll('.menu button')].map((b) => b.textContent)`)
check('the arrow next to Text lists the styles and the animated titles', menu.length >= 16 && menu.includes('Lower third') && menu.includes('Stomp'), `${menu.length} entries`)
await shot('presets-menu')
const before = (await get('/state')).project.clips.length
await evaluate(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Split Reveal').click()`)
await sleep(300)
s = await get('/state')
check('choosing one adds that animated title at the playhead', s.project.clips.length === before + 1 && s.project.clips.some((x) => x.anim?.preset === 'Split Reveal' && s.selection.includes(x.id)))
await act('pause')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
