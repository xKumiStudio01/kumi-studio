// Stabilizing: the shake taken out of handheld footage. A made-up shaky clip (a textured picture
// jolted about, with a patch that tells which frame is showing) is steadied at each strength; the
// result is measured in the export, the preview is checked against the export, and the frames must
// stay the right ones (the preview plays a copy of only a STRETCH of the file). TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'stabilize']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/stabilize`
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
const state = async () => (await get('/state')).project
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}

// ---------- the shaky clip ----------
// A picture with detail everywhere (blurred noise over a fractal), seen through a window that is
// jolted about a few times a second. In its corner a grey patch that gets 4 steps brighter every
// frame: reading it tells which frame of the file is showing (it starts again every 64 frames).
const W = 640
const H = 360
const FPS = 30
const still = `${OUT}/texture.png`
if (!fs.existsSync(still)) {
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', "nullsrc=s=1280x720,format=gray,geq=lum='random(1)*255',gblur=sigma=6,eq=contrast=6,format=rgb24", '-frames:v', '1', `${OUT}/noise.png`])
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=1280x720:rate=1:start_scale=1.8', '-frames:v', '1', `${OUT}/fractal.png`])
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', `${OUT}/noise.png`, '-i', `${OUT}/fractal.png`, '-filter_complex', '[0][1]blend=all_mode=average', '-frames:v', '1', still])
}
const master = `${OUT}/shaky.mp4`
if (!fs.existsSync(master))
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-loop', '1', '-framerate', String(FPS), '-i', still, '-f', 'lavfi', '-i', `nullsrc=s=96x96:r=${FPS},format=gray,geq=lum='mod(N*4,256)'`, '-filter_complex', `[0:v]crop=${W}:${H}:'320+18*sin(2*PI*t*2.3)+9*sin(2*PI*t*6.1)':'180+14*cos(2*PI*t*3.1)+7*sin(2*PI*t*7.7)'[s];[s][1:v]overlay=24:24`, '-t', '10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-crf', '16', master])
// (every run works on a copy with a name of its own, so the steadying is really done and not found ready)
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
const clipFile = `${dir}/handheld.mp4`
fs.copyFileSync(master, clipFile)
const pictureFile = `${dir}/texture.png`
fs.copyFileSync(still, pictureFile)

// a spot that is inside the patch whether or not the picture has been moved and enlarged
const PATCH = [42, 58]
const frameOf = (grey) => Math.round(grey / 4)
// how much the picture changes from one frame to the next, away from the patch (lower = steadier)
const shake = (file, from = 0.3, to = 2.6) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `trim=start=${from}:end=${to},crop=400:200:200:140,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const v = [...r.stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]))
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN
}
// the grey of the patch on one frame of an exported file
const patchOf = (file, n) => {
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `select='eq(n,${n})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 }).stdout
  return raw[PATCH[1] * W + PATCH[0]]
}
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]scale=${W}:${H},format=rgb24[x];[1:v]scale=${W}:${H},format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
let exports = 0
const exportNow = async (extra = {}) => (await act('exportTo', { path: `${dir}/export-${exports++}.mp4`, ...extra })).outputPath
const players = async () => (await act('getPlayers')).players
// the patch in the program monitor at timeline time t
const previewPatch = async (t) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const c = document.querySelector('.viewer.program .viewer-stage canvas').getContext('2d'); return c.getImageData(${PATCH[0]}, ${PATCH[1]}, 1, 1).data[0] })()`)
}
const previewFile = async (t, name) => {
  const f = await get(`/frame?time=${t}&max=${W}&dir=${encodeURIComponent(dir)}`)
  const file = `${dir}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
const frameFile = (mp4, n, name) => {
  const to = `${dir}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${n})'`, '-frames:v', '1', to])
  return to
}
// wait until the stabilizing of a clip is done; returns what stabilizeStatus says of it
const untilSteady = async (id, ms = 120000) => {
  const end = Date.now() + ms
  let st = null
  while (Date.now() < end) {
    st = (await act('stabilizeStatus', { ids: [id] })).clips[0]
    if (st && st.status !== 'working') break
    await sleep(400)
  }
  // ... and until the monitor shows the steadied copy
  for (let i = 0; i < 40 && st?.status === 'ready'; i++) {
    const p = (await players()).find((x) => x.key === id)
    if (p?.steady && p.ready >= 2) break
    await sleep(200)
  }
  return st
}

// ================= the clip as it was shot =================
await act('newProject')
await act('setSettings', { width: W, height: H, fps: FPS })
await act('importPaths', { paths: [clipFile] })
let p = await state()
// (from 5 s into the file: the stretch that is steadied then starts at 2 s, not at the file's start)
await act('insertFromSource', { mediaId: p.media[0].id, in: 5, out: 8, at: 0 })
await act('setSettings', { width: W, height: H, fps: FPS })
p = await state()
const clip = p.clips.find((c) => c.trackId === 'V1').id
const shown = (t) => Math.round((5 + t) * FPS) % 64 // which frame of the file (as the patch counts) shows at timeline time t
const TIMES = [0.5, 1.4, 2.2]
let greys = []
for (const t of TIMES) greys.push(await previewPatch(t))
check('(the patch tells which frame is showing: the untouched clip shows the right ones)', greys.every((g, i) => frameOf(g) === shown(TIMES[i])), greys.map((g, i) => `${TIMES[i]}s: frame ${frameOf(g)} (should be ${shown(TIMES[i])})`).join(', '))
const rawExport = await exportNow()
const shaky = shake(rawExport)
check('(the clip is shaky: the picture changes a lot from frame to frame)', shaky > 6, `frame-to-frame change ${shaky.toFixed(2)}`)
const plainMatch = psnr(await previewFile(1.4, 'plain-pv'), frameFile(rawExport, Math.round(1.4 * FPS), 'plain-ex'))

// ================= medium =================
let r = await act('setStabilize', { ids: [clip], level: 'medium' })
p = await state()
check('setStabilize puts the setting on the clip and says the work has started', r.clips === 1 && r.level === 'medium' && p.clips[0].stabilize === 'medium' && /being steadied in the background/.test(r.note), JSON.stringify(r))
let st = (await act('stabilizeStatus', { ids: [clip] })).clips[0]
check('stabilizeStatus says it is being worked on, and how far', st.level === 'medium' && (st.status === 'working' || st.status === 'ready'), JSON.stringify(st))
const t0 = Date.now()
st = await untilSteady(clip)
check('the work finishes, and says how much the picture was enlarged', st.status === 'ready' && st.zoom > 2 && st.zoom < 30, `${((Date.now() - t0) / 1000).toFixed(1)} s for a 3 s clip; enlarged by ${st.zoom}%`)
let pl = (await players()).find((x) => x.key === clip)
check('the monitor now plays the steadied copy', pl?.steady === true, JSON.stringify(pl))
// the frames are still the right ones (the copy starts 2 s into the file)
greys = []
for (const t of TIMES) greys.push(await previewPatch(t))
check('the preview still shows the right frame at every moment', greys.every((g, i) => frameOf(g) === shown(TIMES[i])), greys.map((g, i) => `${TIMES[i]}s: frame ${frameOf(g)} (should be ${shown(TIMES[i])})`).join(', '))
const medium = await exportNow()
const steadyM = shake(medium)
check('the export is steady: the frame-to-frame change is a small part of what it was', steadyM < shaky / 5, `${shaky.toFixed(2)} -> ${steadyM.toFixed(2)}`)
const exGreys = TIMES.map((t) => patchOf(medium, Math.round(t * FPS)))
check('and it has the right frames too', exGreys.every((g, i) => frameOf(g) === shown(TIMES[i])), exGreys.map((g, i) => `${TIMES[i]}s: frame ${frameOf(g)}`).join(', '))
// the preview's copy and the export are steadied the same way
let worstMatch = 99
for (const t of TIMES) worstMatch = Math.min(worstMatch, psnr(await previewFile(t, `m-pv-${t}`), frameFile(medium, Math.round(t * FPS), `m-ex-${t}`)))
check('preview and export show the same steadied picture', worstMatch > Math.min(30, plainMatch - 6), `match ${worstMatch.toFixed(1)} dB (the untouched clip: ${plainMatch.toFixed(1)} dB)`)
check('nothing is written next to the footage', fs.readdirSync(dir).filter((n) => !/^export-|\.(jpg|png)$/.test(n)).sort().join() === 'handheld.mp4', fs.readdirSync(dir).filter((n) => !/^export-|\.(jpg|png)$/.test(n)).join())
await act('seek', 1.4)
await shot('stabilize')

// ---- a small trim does not start the work again; a big one does ----
await act('trimClip', { id: clip, edge: 'end', by: -0.5 })
st = (await act('stabilizeStatus', { ids: [clip] })).clips[0]
check('trimming a little keeps the steadied copy: nothing to wait for', st.status === 'ready')
await act('undo')
await act('slipClip', { id: clip, by: -2.5 }) // (the clip now shows footage from 2.5 s earlier in the file: before the stretch that was looked at)
st = (await act('stabilizeStatus', { ids: [clip] })).clips[0]
check('slipping the clip to footage that was not looked at starts the work for that stretch', st.status === 'working' || st.status === 'ready', st.status)
st = await untilSteady(clip)
check('and that gets ready as well', st.status === 'ready')
await act('undo')
st = await untilSteady(clip)

// ================= the other strengths =================
const results = { medium: steadyM }
const zooms = { medium: (await act('stabilizeStatus', { ids: [clip] })).clips[0].zoom }
for (const level of ['light', 'strong', 'lock']) {
  await act('setStabilize', { ids: [clip], level })
  st = await untilSteady(clip)
  zooms[level] = st.zoom
  results[level] = st.status === 'ready' ? shake(await exportNow()) : NaN
}
console.log(`     frame-to-frame change: as shot ${shaky.toFixed(2)} | light ${results.light.toFixed(2)} | medium ${results.medium.toFixed(2)} | strong ${results.strong.toFixed(2)} | hold still ${results.lock.toFixed(2)}`)
console.log(`     enlarged by: light ${zooms.light}% | medium ${zooms.medium}% | strong ${zooms.strong}% | hold still ${zooms.lock}%`)
check('Light takes part of the shake out', results.light < shaky * 0.7 && results.light > results.medium, `${results.light.toFixed(2)}`)
check('Strong is at least as steady as Medium', results.strong < shaky / 5, `${results.strong.toFixed(2)}`)
check('Hold still leaves a picture that hardly changes at all', results.lock < shaky / 8, `${results.lock.toFixed(2)}`)
// hold still: the last frame of the clip lines up with the first
const lockFile = `${dir}/export-${exports - 1}.mp4`
const still1 = psnr(frameFile(lockFile, 6, 'lock-a'), frameFile(lockFile, 80, 'lock-b'))
const moving1 = psnr(frameFile(rawExport, 6, 'raw-a'), frameFile(rawExport, 80, 'raw-b'))
check('with Hold still a frame near the start and one near the end line up (as shot they do not)', still1 > moving1 + 6, `${moving1.toFixed(1)} dB as shot -> ${still1.toFixed(1)} dB held still`)
check('"hold still" and "tripod" are other words for it', (await act('setStabilize', { ids: [clip], level: 'Hold still' })).level === 'lock' && (await act('setStabilize', { ids: [clip], level: 'tripod' })).level === 'lock')

// ================= with a change of speed =================
await act('setStabilize', { ids: [clip], level: 'medium' })
await act('setSpeed', { ids: [clip], speed: 2 })
p = await state()
st = await untilSteady(clip)
const at2 = (t) => Math.round((5 + 2 * t) * FPS) % 64
const g2 = [0.4, 1.0].map(() => 0)
g2[0] = await previewPatch(0.4)
g2[1] = await previewPatch(1.0)
const fast = await exportNow()
const e2 = [0.4, 1.0].map((t) => patchOf(fast, Math.round(t * FPS)))
check('a clip at double speed is steadied too, and shows the right frames in the preview and the export', st.status === 'ready' && frameOf(g2[0]) === at2(0.4) && frameOf(g2[1]) === at2(1.0) && frameOf(e2[0]) === at2(0.4) && frameOf(e2[1]) === at2(1.0), `preview ${g2.map(frameOf).join(',')}, export ${e2.map(frameOf).join(',')}, should be ${at2(0.4)},${at2(1.0)}`)
await act('setSpeed', { ids: [clip], speed: 1 })

// ================= off again, undo, rules =================
r = await act('setStabilize', { ids: [clip], level: 'off' })
p = await state()
await sleep(600)
pl = (await players()).find((x) => x.key === clip)
check('Off puts the footage back as it was shot', p.clips[0].stabilize === undefined && pl?.steady === false && /as it was shot/.test(r.note))
await act('undo')
check('undo brings the setting back', (await state()).clips[0].stabilize === 'medium')
check('an unknown strength lists the ones there are', /"off", "light", "medium", "strong", "lock"/.test(await failsWith('setStabilize', { ids: [clip], level: 'extreme' })))
await act('importPaths', { paths: [pictureFile] })
p = await state()
const picIds = await act('place', { mediaId: p.media.find((m) => m.kind === 'image').id, time: 5 })
check('a still picture cannot be stabilized, and it says why', /Only footage can be stabilized/.test(await failsWith('setStabilize', { ids: [picIds[0]], level: 'medium' })))
const title = await act('addText', { text: 'Title', time: 0, duration: 1 })
check('nor a title', /Only footage can be stabilized/.test(await failsWith('setStabilize', { ids: [title], level: 'medium' })))
await act('select', [])
check('with nothing selected it says to select a clip', /Select a video clip first/.test(await failsWith('setStabilize', { level: 'medium' })))

// ================= in the window =================
await act('select', [clip])
await act('seek', 1.4)
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Clip').click(), 1)`)
await sleep(400)
await untilSteady(clip)
await evaluate(`(document.querySelector('.steady-choice')?.scrollIntoView({ block: 'center' }), 1)`)
await sleep(300)
const choices = await evaluate(`[...document.querySelectorAll('.steady-choice button')].map((b) => ({ name: b.textContent.trim(), on: b.classList.contains('on') }))`)
check('the Clip tab has "Stabilize" with Off, Light, Medium, Strong and Hold still, the current one lit', choices.map((c) => c.name).join(' | ') === 'Off | Light | Medium | Strong | Hold still' && choices.find((c) => c.on)?.name === 'Medium', JSON.stringify(choices))
const line = await evaluate(`document.querySelector('.steady-line')?.textContent || ''`)
check('and says that it is steadied, and by how much the picture was enlarged', /Steadied\. This is what you see now, and what is exported\..*enlarged by [\d.]+%/.test(line), line)
check('the clip is marked on the timeline', /≈ steadied/.test(await evaluate(`[...document.querySelectorAll('.tl-scroll .clip')].map((e) => e.textContent).join(' | ')`)))
await shot('stabilize-clip-tab')
await evaluate(`([...document.querySelectorAll('.steady-choice button')].find((b) => b.textContent.trim() === 'Off').click(), 1)`)
await sleep(300)
check('clicking Off in the window switches it off', (await state()).clips.find((c) => c.id === clip).stabilize === undefined && /Takes the shake out of handheld footage/.test(await evaluate(`document.querySelector('.steady-line')?.textContent || ''`)))
await evaluate(`([...document.querySelectorAll('.steady-choice button')].find((b) => b.textContent.trim() === 'Strong').click(), 1)`)
await sleep(300)
check('and clicking a strength switches it on', (await state()).clips.find((c) => c.id === clip).stabilize === 'strong')
// a picture has no Stabilize section
await act('select', [picIds[0]])
await sleep(300)
check('a still picture has no Stabilize section', !(await evaluate(`!!document.querySelector('.steady-choice')`)))
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
