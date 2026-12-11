// Several sequences in one project, and a sequence used inside another as one clip. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'sequences']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/sequences`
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
const whole = async () => get('/state')
const state = async () => (await whole()).project
const psnr = (a, b, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]${vf},format=rgb24[x];[1:v]${vf},format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const stats = (file, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' })
  const g = (k) => Number((new RegExp(`${k}=([\\d.]+)`).exec(r.stderr) || [])[1])
  return { y: g('YAVG'), sat: g('SATAVG') }
}
// how loud a stretch of a file is (mean, in dB; silence is about -91)
const loud = (file, from, len) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
const fps = 30
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
const match = async (label, times) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  let worst = 99
  const frames = []
  for (const T of times) {
    const pv = await previewAt(T, `${label}-pv-${T}`)
    frames.push(pv.file)
    worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `${label}-ex-${T}`)))
  }
  return { worst, frames, mp4 }
}

const clipA = `${SCR}/trim/clip.mp4`
const clipB = `${SCR}/transitions/other.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipB, clipA] })
let p = await state()
const mSoft = p.media.find((m) => m.name === 'other.mp4').id
const mCard = p.media.find((m) => m.name === 'clip.mp4').id

// ---- one sequence to begin with ----
let list = await act('listSequences')
check('a project starts with one sequence, and no stand-ins in Media', list.length === 1 && list[0].open && list[0].name === 'Sequence 1' && !p.media.some((m) => m.sequenceId), JSON.stringify(list))
await act('insertFromSource', { mediaId: mSoft, in: 2, out: 6, at: 0 }) // "Sequence 1": the soft picture, 0-4, with a title
const title = await act('addText', { text: 'INNER', time: 0, duration: 4, style: { color: '#ffffff', size: 18, y: 0.5 } })
const first = await match('first', [1, 3])
const usual = first.worst
console.log(`     (one sequence: preview and export match at ${usual.toFixed(1)} dB)`)

// ---- a second one ----
let r = await act('newSequence', { name: 'Reel' })
p = await state()
list = await act('listSequences')
check('a new sequence opens empty, with the same size, and the first one is kept', r.name === 'Reel' && p.clips.length === 0 && p.settings.width === 640 && list.length === 2 && list[1].open && list[0].clips === 3 && Math.abs(list[0].duration - 4) < 0.01, JSON.stringify(list.map((s) => [s.name, s.open, s.clips, s.duration])))
check('each sequence now has a stand-in in Media, and neither is offline', p.media.filter((m) => m.sequenceId).length === 2 && (await whole()).offline.length === 0 && p.media.find((m) => m.sequenceId === list[0].id).duration === 4)
await act('insertFromSource', { mediaId: mCard, in: 2, out: 5, at: 0 }) // "Reel": the test card, 0-3
r = await act('openSequence', { name: 'sequence 1' })
p = await state()
check('opening the first one again brings its clips back', r.name === 'Sequence 1' && p.clips.length === 3 && p.clips.some((c) => c.id === title) && p.sequence.name === 'Sequence 1')
await act('undo')
p = await state()
check('undo goes back to where you were', p.sequence.name === 'Reel' && p.clips.length === 2)
await act('redo')
await act('openSequence', 'Reel')

// ---- a sequence inside another ----
let msg = ''
try { await act('nestSequence', { sequence: 'Reel' }) } catch (e) { msg = String(e.message) }
check('a sequence cannot go inside itself', /cannot be put inside itself/.test(msg))
r = await act('nestSequence', { sequence: 'Sequence 1', time: 3 })
p = await state()
const nestV = p.clips.find((c) => r.ids.includes(c.id) && c.trackId === 'V1')
const nestA = p.clips.find((c) => r.ids.includes(c.id) && c.trackId === 'A1')
check('it comes in as one clip with picture and sound, as long as the sequence', r.ids.length === 2 && !!nestV && !!nestA && nestV.start === 3 && nestV.duration === 4 && nestV.linkId === nestA.linkId && r.duration === 4)
let pv = await previewAt(4, 'nest-pv')
check('its picture in the preview is that sequence at that moment (title and all)', psnr(pv.file, first.frames[0]) > 38, `${psnr(pv.file, first.frames[0]).toFixed(1)} dB against the sequence itself`)
let m = await match('nested', [1, 4, 6])
check('the export matches the preview, before and inside it', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
const heard = loud(m.mp4, 3.5, 3)
check('and its sound is in the export', heard > -40, `${heard.toFixed(1)} dB`)
// it behaves like a clip: trimmed, faster, sized, coloured, masked
await act('trimClip', { id: nestV.id, edge: 'start', by: 1 })
await act('setTransform', { ids: [nestV.id], scale: 0.6, x: 0.4, rotation: 10 })
await act('setClipColor', { ids: [nestV.id], color: { temperature: 0.5, contrast: 1.2 } })
await act('setMask', { ids: [nestV.id], shape: 'ellipse', w: 0.8, h: 0.8, feather: 3 })
m = await match('nested-dressed', [4.5, 6])
// (a sequence inside another is made into a video file for the export first: one more round of
// compression than an ordinary clip, so it is allowed a little more)
check('trimmed, sized, turned, coloured and masked like any clip', m.worst > usual - 5.5, `${m.worst.toFixed(1)} dB`)
await act('setMask', { ids: [nestV.id], off: true })
await act('setTransform', { ids: [nestV.id], reset: true })
await act('setClipColor', { ids: [nestV.id], color: null })
await act('setSpeed', { ids: [nestV.id], speed: 2 }).catch(async () => {})
p = await state()
const fast = p.clips.find((c) => c.id === nestV.id)
m = await match('nested-fast', [4.5])
check('at double speed', fast.speed === 2 && m.worst > usual - 3.5, `${m.worst.toFixed(1)} dB; ${fast.duration}s long`)
await act('undo')

// ---- what is in it is changed by opening it ----
await act('openSequence', { name: 'Sequence 1' })
msg = ''
try { await act('nestSequence', { sequence: 'Reel' }) } catch (e) { msg = String(e.message) }
check('a sequence cannot go inside one that is inside it', /already has this one inside it/.test(msg), msg)
msg = ''
try { await act('deleteSequence', { name: 'Sequence 1' }) } catch (e) { msg = String(e.message) }
check('a sequence that is used inside another cannot be deleted', /is used inside "Reel"/.test(msg), msg)
await act('addAdjustment', { time: 0, duration: 4, look: 'Black & white' })
await act('openSequence', { name: 'Reel' })
m = await match('nested-changed', [5])
check('a change made inside shows where the sequence is used', stats(m.frames[0]).sat < 4 && m.worst > usual - 3, `colourfulness ${stats(m.frames[0]).sat.toFixed(0)}; ${m.worst.toFixed(1)} dB`)

// ---- three deep ----
r = await act('newSequence', { name: 'Outer', width: 360, height: 640 })
p = await state()
check('a sequence can have its own size', p.settings.width === 360 && p.settings.height === 640 && p.sequence.name === 'Outer')
await act('nestSequence', { sequence: 'Reel', time: 0 })
m = await match('three-deep', [1, 4.5])
check('a sequence inside a sequence inside a sequence, in another shape', m.worst > usual - 4.5, `${m.worst.toFixed(1)} dB`)
list = await act('listSequences')
check('the list says what is used where', list.find((s) => s.name === 'Sequence 1').usedIn.join() === 'Reel' && list.find((s) => s.name === 'Reel').usedIn.join() === 'Outer')

// ---- a copy, renaming, deleting ----
r = await act('newSequence', { copy: true })
p = await state()
const outer = (await act('listSequences')).find((s) => s.name === 'Outer')
check('a copy has the same clips under ids of their own', r.name === 'Outer copy' && p.clips.length === outer.clips && !p.sequences.find((s) => s.name === 'Outer').clips.some((c) => p.clips.some((x) => x.id === c.id)))
r = await act('renameSequence', { name: 'Vertical cut' })
msg = ''
try { await act('renameSequence', { name: 'reel' }) } catch (e) { msg = String(e.message) }
p = await state()
check('renaming, and a name that is taken', r.name === 'Vertical cut' && p.sequence.name === 'Vertical cut' && /already a sequence called/.test(msg) && p.media.find((x) => x.sequenceId === p.sequence.id).name === 'Vertical cut')
r = await act('deleteSequence', { name: 'Vertical cut' })
p = await state()
check('deleting the open one opens its neighbour', r.deleted === 'Vertical cut' && p.sequence.name === 'Outer' && (await act('listSequences')).length === 3 && !p.media.some((x) => x.name === 'Vertical cut'))

// ---- saved and opened again ----
const file = `${OUT}/Sequences test.vedit`
fs.rmSync(file, { force: true })
await act('saveTo', file)
await act('newProject')
await act('open', file)
p = await state()
list = await act('listSequences')
check('a saved project opens with all its sequences, the same one open, nothing offline', list.length === 3 && p.sequence.name === 'Outer' && (await whole()).offline.length === 0 && list.map((s) => s.name).join() === 'Sequence 1,Reel,Outer', list.map((s) => s.name).join())
pv = await previewAt(4.5, 'reopened')
check('and the sequence inside still shows', psnr(pv.file, m.frames[1]) > 35, `${psnr(pv.file, m.frames[1]).toFixed(1)} dB against before saving`)
// Package Project takes the media of every sequence, not only the open one
await act('openSequence', { name: 'Sequence 1' })
fs.rmSync(`${OUT}/pack`, { recursive: true, force: true })
fs.mkdirSync(`${OUT}/pack`, { recursive: true })
const packed = await act('packageTo', { dest: `${OUT}/pack` })
check('Package Project copies the media of every sequence', packed.copied === 2 && packed.skippedMissing.length === 0, JSON.stringify({ copied: packed.copied, missing: packed.skippedMissing }))

// ---- the window ----
await act('openSequence', { name: 'Reel' })
await sleep(300)
let tabs = await evaluate(`[...document.querySelectorAll('.seq-tabs .seq-tab')].map((e) => e.querySelector('.seq-name').textContent + (e.classList.contains('on') ? '*' : ''))`)
check('the row above the timeline has a tab for each, the open one marked', tabs.join() === 'Sequence 1,Reel*,Outer', tabs.join())
await evaluate(`[...document.querySelectorAll('.seq-tabs .seq-tab')].find((e) => e.textContent.includes('Outer')).click()`)
await sleep(300)
p = await state()
check('clicking a tab opens that sequence', p.sequence.name === 'Outer')
await evaluate(`[...document.querySelectorAll('.seq-tabs button')].find((b) => b.textContent.trim() === '+ New').click()`)
await sleep(300)
p = await state()
tabs = await evaluate(`[...document.querySelectorAll('.seq-tabs .seq-tab .seq-name')].map((e) => e.textContent)`)
check('"+ New" makes an empty one right after it and opens it', p.clips.length === 0 && tabs.length === 4 && tabs[3] === p.sequence.name, tabs.join())
await act('deleteSequence', { name: p.sequence.name })
await act('openSequence', { name: 'Reel' })
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Media').click()`)
await sleep(300)
const items = await evaluate(`[...document.querySelectorAll('.bin-item')].map((e) => ({ name: e.querySelector('.bin-name').textContent, seq: e.classList.contains('seq'), current: e.classList.contains('current'), drag: e.draggable, x: !!e.querySelector('.x') }))`)
const seqItems = items.filter((i) => i.seq)
check('the Media tab lists the sequences; the open one cannot be dragged, none can be removed there', seqItems.length === 3 && seqItems.find((i) => i.name === 'Reel').current && !seqItems.find((i) => i.name === 'Reel').drag && seqItems.find((i) => i.name === 'Outer').drag && seqItems.every((i) => !i.x), JSON.stringify(seqItems))
check('media used only in another sequence cannot be removed either', items.filter((i) => !i.seq).every((i) => !i.x), JSON.stringify(items.filter((i) => !i.seq)))
const label = await evaluate(`[...document.querySelectorAll('.timeline .clip .clip-name')].map((e) => e.textContent).join('|')`)
check('on the timeline the clip that is a sequence is marked', label.includes('▣'), label)
await act('seek', 4.5)
await sleep(400)
await shot('sequences')
await evaluate(`(() => { const e = [...document.querySelectorAll('.bin-item.seq')].find((x) => x.querySelector('.bin-name').textContent === 'Sequence 1'); e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return 1 })()`)
await sleep(300)
p = await state()
check('double-clicking a sequence in Media opens it', p.sequence.name === 'Sequence 1')
await act('newProject')
p = await state()
check('a new project is back to one sequence', (await act('listSequences')).length === 1 && !p.sequences)
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
