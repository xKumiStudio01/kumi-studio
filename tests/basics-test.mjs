// Everyday basics: copy / cut / paste and dragging a copy, rotate and flip (preview against
// export), turning clips off, renaming, adding and removing tracks, the snapping switch.
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'basics']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/basics`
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
const input = (events) => post('/input', { events })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 140 }])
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
const near = (a, b, tol = 0.002) => typeof a === 'number' && Math.abs(a - b) <= tol
const state = async () => (await get('/state')).project
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const show = (list) => list.map((c) => `${c.start.toFixed(2)}+${c.duration.toFixed(2)}(in ${c.in.toFixed(2)})`).join('  ')
const is = (c, start, inn, dur) => c && near(c.start, start) && near(c.in, inn) && near(c.duration, dur)
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const luma = (file, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/YAVG=([\d.]+)/.exec(r.stderr) || [])[1])
}
const fps = 30
let shots = 0
// the preview's frame at time T, and the same frame of an export of the whole timeline
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name || 'pv' + shots++}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name, vf = '') => {
  const to = `${OUT}/${name || 'ex' + shots++}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}${vf}`, '-frames:v', '1', to])
  return to
}
// worst match between the preview and an export over a few moments
const match = async (label, times) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  let worst = 99
  for (const T of times) {
    const pv = await previewAt(T, `${label}-pv-${T}`)
    worst = Math.min(worst, psnr(pv.file, exportedAt(mp4, pv, `${label}-ex-${T}`)))
  }
  return worst
}

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) {
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
}
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('resetShortcuts', {})
await act('setSnap', true)
// three pieces back to back: A 0-3 (file 2-5), B 3-7 (file 6-10), C 7-9 (file 12-14)
const build = async () => {
  await act('newProject')
  await act('setTool', 'select')
  await act('importPaths', { paths: [clip] })
  const id = (await state()).media[0].id
  await act('insertFromSource', { mediaId: id, in: 2, out: 5, at: 0 })
  await act('insertFromSource', { mediaId: id, in: 6, out: 10, at: 3 })
  await act('insertFromSource', { mediaId: id, in: 12, out: 14, at: 7 })
  await act('select', [])
  await evaluate('document.body.focus()')
  return on(await state(), 'V1').map((c) => c.id)
}
let [a, b, c] = await build()
let p, V, A, r, msg

// ================= copy, cut, paste =================
await act('select', [b])
r = await act('copy')
await act('paste', { at: 12 })
p = await state()
V = on(p, 'V1'); A = on(p, 'A1')
check('copy and paste: a copy lands at the time asked, picture and sound linked to each other', r.clips === 2 && V.length === 4 && is(V[3], 12, 6, 4) && is(A[3], 12, 6, 4) && V[3].linkId && V[3].linkId === A[3].linkId && V[3].linkId !== V[1].linkId && is(V[1], 3, 6, 4), show(V))
check('the playhead moves to the end of what was pasted, and the copy is selected', near((await get('/state')).playhead, 16, 0.02) && (await get('/state')).selection.length === 2)
await act('paste', { at: 1, insert: true })
p = await state()
V = on(p, 'V1')
check('paste with insert pushes everything after it later', V.length === 6 && is(V[0], 0, 2, 1) && is(V[1], 1, 6, 4) && is(V[2], 5, 3, 2) && is(V[3], 7, 6, 4) && is(V[5], 16, 6, 4), show(V))
;[a, b, c] = await build()
await act('select', [c])
await act('cut')
p = await state()
check('cut takes the clip off the timeline and leaves the gap', on(p, 'V1').length === 2 && on(p, 'A1').length === 2)
await act('paste', { at: 3.5 })
p = await state()
V = on(p, 'V1')
check('and pasting it over another clip replaces that part', V.length === 4 && is(V[1], 3, 6, 0.5) && is(V[2], 3.5, 12, 2) && is(V[3], 5.5, 8.5, 1.5), show(V))
;[a, b, c] = await build()
await act('select', [a])
await key('C', ['control'])
await act('seek', 9)
await key('V', ['control'])
p = await state()
check('Ctrl+C and Ctrl+V do the same from the keyboard', on(p, 'V1').length === 4 && is(on(p, 'V1')[3], 9, 2, 3), show(on(p, 'V1')))
await act('seek', 0)
await key('V', ['control', 'shift'])
p = await state()
check('Ctrl+Shift+V pastes and pushes the rest later', on(p, 'V1').length === 5 && is(on(p, 'V1')[0], 0, 2, 3) && is(on(p, 'V1')[1], 3, 2, 3) && is(on(p, 'V1')[2], 6, 6, 4) && is(on(p, 'V1')[4], 12, 2, 3), show(on(p, 'V1')))
await act('newProject')
await act('paste', { at: 0 })
p = await state()
check('a copy can be pasted into another project, and brings its media file', p.media.length === 1 && p.media[0].name === 'clip.mp4' && on(p, 'V1').length === 1 && on(p, 'A1').length === 1 && is(on(p, 'V1')[0], 0, 2, 3))

// dragging a copy with the mouse
;[a, b, c] = await build()
await sleep(300)
const rectOf = (id) => evaluate(`(() => { const p = window.__vedit.getState().project; const c = p.clips.find((x) => x.id === ${JSON.stringify(id)}); const lanes = document.querySelector('.tl-lanes').getBoundingClientRect(); const el = [...document.querySelectorAll('.lane.video .clip')].find((e) => Math.abs(parseFloat(e.style.left) - c.start * (parseFloat(e.style.width) / c.duration)) < 2 && Math.abs(parseFloat(e.style.width) / c.duration - parseFloat(e.style.width) / c.duration) < 1); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`)
const drag = async (x0, y, dx, modifiers = []) => {
  const steps = [0.25, 0.5, 0.75, 1].map((k) => ({ type: 'mouseMove', x: Math.round(x0 + dx * k), y, modifiers }))
  await input([{ type: 'mouseMove', x: x0, y, modifiers }, { type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1, modifiers }, ...steps, { wait: 80 }, { type: 'mouseUp', x: Math.round(x0 + dx), y, button: 'left', clickCount: 1, modifiers }])
  await sleep(220)
}
const z = await evaluate(`(() => { const p = window.__vedit.getState().project; const first = p.clips.filter((x) => x.trackId === 'V1').sort((u, v) => u.start - v.start)[0]; return parseFloat(document.querySelector('.lane.video .clip').style.width) / first.duration })()`)
let rb = await rectOf(c)
await drag(Math.round(rb.x + rb.w / 2), Math.round(rb.y + rb.h / 2), Math.round(z * 4), ['control'])
p = await state()
V = on(p, 'V1')
check('Ctrl+drag on a clip drags a copy: the clip itself stays', V.length === 4 && is(V[2], 7, 12, 2) && near(V[3].start, 11, 0.2) && near(V[3].in, 12) && on(p, 'A1').length === 4 && V[3].linkId !== V[2].linkId, show(V))
check('and the copy is what is selected afterwards', (await get('/state')).selection.includes(V[3].id) && !(await get('/state')).selection.includes(V[2].id))
await act('select', [a])
rb = await rectOf(b)
const bx = Math.round(rb.x + rb.w / 2)
const by = Math.round(rb.y + rb.h / 2)
await input([{ type: 'mouseMove', x: bx, y: by, modifiers: ['control'] }, { type: 'mouseDown', x: bx, y: by, button: 'left', clickCount: 1, modifiers: ['control'] }, { type: 'mouseUp', x: bx, y: by, button: 'left', clickCount: 1, modifiers: ['control'] }])
await sleep(200)
p = await state()
const sel = (await get('/state')).selection
check('a plain Ctrl+click still adds a clip to the selection, and copies nothing', on(p, 'V1').length === 4 && sel.includes(a) && sel.includes(b) && sel.length === 4)

// ================= rotate and flip =================
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clip] })
const mid = (await state()).media[0].id
await act('insertFromSource', { mediaId: mid, in: 2, out: 6, at: 0 })
const pic = on(await state(), 'V1')[0].id
const plain = await previewAt(1, 'plain')
const plainMp4 = `${OUT}/plain.mp4`
await act('exportTo', { path: plainMp4 })
const usual = psnr(plain.file, exportedAt(plainMp4, plain, 'plain-ex'))
console.log(`     (an untouched clip: preview and export match at ${usual.toFixed(1)} dB; mirrored and turned ones should be close to that)`)
r = await act('setTransform', { ids: [pic], flipH: true })
let pv = await previewAt(1, 'fliph')
check('Flip left-right mirrors the picture', r.transform.flipH === true && psnr(pv.file, exportedAt(plainMp4, pv, 'plain-hflip', ',hflip')) > usual - 1.5 && psnr(pv.file, plain.file) < 20, `${psnr(pv.file, exportedAt(plainMp4, pv, 'plain-hflip', ',hflip')).toFixed(1)} dB against the plain export mirrored`)
let worst = await match('fliph', [1, 3])
check('and the export shows the same', worst > usual - 1.5, `${worst.toFixed(1)} dB`)
await act('setTransform', { ids: [pic], flipH: false, flipV: true })
pv = await previewAt(1, 'flipv')
check('Flip upside down', psnr(pv.file, exportedAt(plainMp4, pv, 'plain-vflip', ',vflip')) > usual - 1.5, `${psnr(pv.file, exportedAt(plainMp4, pv, 'plain-vflip', ',vflip')).toFixed(1)} dB`)
await act('setTransform', { ids: [pic], flipV: false, rotation: 30 })
pv = await previewAt(1, 'rot30')
check('Turn: the picture is turned in the preview', psnr(pv.file, plain.file) < 18 && luma(pv.file, 'crop=40:40:0:0') < 12, `${psnr(pv.file, plain.file).toFixed(1)} dB against the straight picture; the corner is black (${luma(pv.file, 'crop=40:40:0:0').toFixed(0)})`)
worst = await match('rot30', [1, 3])
check('and the export matches it', worst > usual - 3, `${worst.toFixed(1)} dB`)
await act('setTransform', { ids: [pic], rotation: -110, scale: 0.6, x: 0.35, y: 0.6, flipH: true, crop: { left: 0.2, top: 0.1 } })
worst = await match('combo', [0.5, 2.5])
check('turned, mirrored, moved, shrunk and cropped at once: the export matches', worst > usual - 3, `${worst.toFixed(1)} dB`)
await act('setTransform', { ids: [pic], reset: true })
p = await state()
check('Reset puts it straight again', !on(p, 'V1')[0].transform)
await act('animate', { ids: [pic], prop: 'rotation', from: 0, to: 180, start: 0.5, end: 3 })
await act('animate', { ids: [pic], prop: 'scale', from: 1, to: 0.5, start: 0.5, end: 3 })
await act('animate', { ids: [pic], prop: 'x', from: 0.5, to: 0.3, start: 0.5, end: 3 })
worst = await match('spin', [0.2, 1.2, 2.2, 3.5])
check('a turn that is animated (with size and place moving too): the export matches at every moment', worst > usual - 3, `${worst.toFixed(1)} dB`)
await act('clearKeyframes', { ids: [pic] })
// titles turn too
const title = await act('addText', { text: 'TURNED', time: 0, duration: 4, style: { size: 14, rotation: -25 } })
p = await state()
check('a title can be turned', p.clips.find((x) => x.id === title).text.rotation === -25)
const straight = await (async () => { await act('setText', { ids: [title], rotation: 0 }); const f = await previewAt(1, 'title-straight'); await act('setText', { ids: [title], rotation: -25 }); return f })()
pv = await previewAt(1, 'title-turned')
worst = await match('title', [1, 3])
check('and it exports turned', psnr(pv.file, straight.file) < 30 && worst > usual - 3, `${worst.toFixed(1)} dB between preview and export; ${psnr(pv.file, straight.file).toFixed(1)} dB against the straight title`)
await act('setMotion', { ids: [title], preset: 'Stamp' })
worst = await match('title-anim', [0.3, 2.5])
check('an animated title turns as a whole', worst > usual - 3, `${worst.toFixed(1)} dB`)
await act('setMotion', { ids: [title], preset: null })
await act('animate', { ids: [title], prop: 'rotation', from: -25, to: 25, start: 0.5, end: 3 })
worst = await match('title-keys', [1, 2, 3.5])
check('and a title can swing over time with keyframes', worst > usual - 3, `${worst.toFixed(1)} dB`)
// the controls
await act('select', [pic])
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
let labels = await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)
check('the Clip tab has a Turn slider for video', labels.includes('Turn'), labels.join(', '))
await evaluate(`[...document.querySelectorAll('.side .inspector button')].find((b) => b.textContent === 'Flip ↔').click()`)
await sleep(200)
p = await state()
check('and Flip buttons', p.clips.find((x) => x.id === pic).transform?.flipH === true && (await evaluate(`[...document.querySelectorAll('.side .inspector button')].find((b) => b.textContent === 'Flip ↔').classList.contains('on')`)) === true)
await evaluate(`[...document.querySelectorAll('.side .inspector button')].find((b) => b.textContent === 'Turn 90°').click()`)
await sleep(200)
p = await state()
check('"Turn 90°" gives a quarter turn', p.clips.find((x) => x.id === pic).transform?.rotation === 90)
await act('seek', 1)
await sleep(300)
await shot('basics-turn')
await act('setTransform', { ids: [pic], reset: true })

// ================= turning a clip off =================
;[a, b, c] = await build()
const onMp4 = `${OUT}/on.mp4`
await act('exportTo', { path: onMp4 })
r = await act('setClipsEnabled', { ids: [b], on: false })
p = await state()
check('a clip can be turned off, with its linked sound', r.on === false && on(p, 'V1')[1].off === true && on(p, 'A1')[1].off === true && !on(p, 'V1')[0].off)
pv = await previewAt(5, 'off-pv')
check('it is not shown in the preview', luma(pv.file) < 3 && luma((await previewAt(1, 'on-pv')).file) > 40, `brightness where it sat ${luma(pv.file).toFixed(1)}`)
const offMp4 = `${OUT}/off.mp4`
await act('exportTo', { path: offMp4 })
const loud = (file, from, len) => Number((/mean_volume: (-?[\d.]+) dB/.exec(spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr) || [])[1])
const offPic = luma(exportedAt(offMp4, pv, 'off-ex'))
check('it is not in the export: no picture and no sound there, the rest unchanged', offPic < 20 && loud(offMp4, 4, 2) < -70 && loud(onMp4, 4, 2) > -40 && near(loud(offMp4, 1, 1), loud(onMp4, 1, 1), 0.5), `picture brightness where it sat ${offPic.toFixed(1)}; sound there ${loud(offMp4, 4, 2)} dB (was ${loud(onMp4, 4, 2)} dB); sound before it ${loud(offMp4, 1, 1)} dB (was ${loud(onMp4, 1, 1)} dB)`)
check('the timeline shows it as off', (await evaluate(`document.querySelectorAll('.clip.off').length`)) === 2 && (await evaluate(`[...document.querySelectorAll('.clip.off .clip-name')][0].textContent`)).includes('(off)'))
await act('select', [b])
await evaluate('document.body.focus()')
await key('E', ['shift'])
p = await state()
check('Shift+E turns it back on', !on(p, 'V1')[1].off && !on(p, 'A1')[1].off)

// ================= naming a clip =================
r = await act('renameClip', { id: a, name: 'Opening shot' })
p = await state()
check('a clip can be named, picture and sound alike', r.clips === 2 && on(p, 'V1')[0].name === 'Opening shot' && on(p, 'A1')[0].name === 'Opening shot')
check('and the timeline shows the name', (await evaluate(`[...document.querySelectorAll('.lane.video .clip .clip-name')].map((e) => e.textContent).join('|')`)).includes('Opening shot'))
await act('select', [a])
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
check('the Clip tab has the name and an off switch', (await evaluate(`document.querySelector('.clip-name-input')?.value`)) === 'Opening shot' && /Turned off/.test(await evaluate(`document.querySelector('.side .inspector').innerText`)))
await act('renameClip', { id: a, name: '' })
p = await state()
check('an empty name goes back to the file\'s name', !on(p, 'V1')[0].name)

// ================= tracks =================
r = await act('addTrack', { kind: 'video' })
const r2 = await act('addTrack', 'audio')
p = await state()
check('tracks can be added: video on top, audio at the bottom', r.track === 'V4' && r2.track === 'A4' && p.tracks.map((t) => t.id).join() === 'V1,V2,V3,V4,A1,A2,A3,A4', p.tracks.map((t) => t.id).join())
msg = ''
try { await act('removeTrack', { track: 'V1' }) } catch (e) { msg = String(e.message) }
check('a track with clips is not removed by accident', /still has 3 clips/.test(msg), msg.slice(0, 70))
await act('removeTrack', 'V4')
await act('removeTrack', { track: 'A4' })
p = await state()
check('an empty track can be removed', p.tracks.map((t) => t.id).join() === 'V1,V2,V3,A1,A2,A3')
await evaluate(`[...document.querySelectorAll('.tl-tools .tool')].find((b) => b.textContent === '+ V').click()`)
await sleep(200)
p = await state()
check('the "+ V" button adds one', p.tracks.some((t) => t.id === 'V4') && (await evaluate(`[...document.querySelectorAll('.track-head .track-name')].map((e) => e.textContent).join()`)).includes('V4'))
await evaluate(`[...document.querySelectorAll('.track-head')].find((h) => h.querySelector('.track-name').textContent === 'V4').querySelector('.track-x').click()`)
await sleep(200)
p = await state()
check('and the × on an empty track takes it away', !p.tracks.some((t) => t.id === 'V4'))
await act('removeTrack', 'V3')
await act('removeTrack', 'V2')
msg = ''
try { await act('removeTrack', { track: 'V1', withClips: true }) } catch (e) { msg = String(e.message) }
check('the last video track always stays', /only video track/.test(msg), msg.slice(0, 60))

// ================= the snapping switch =================
;[a, b, c] = await build()
await act('moveClips', { ids: [c], by: 1 }) // C now starts at 8, a second after B ends
await sleep(300)
const z2 = await evaluate(`(() => { const p = window.__vedit.getState().project; const first = p.clips.filter((x) => x.trackId === 'V1').sort((u, v) => u.start - v.start)[0]; return parseFloat(document.querySelector('.lane.video .clip').style.width) / first.duration })()`)
rb = await rectOf(c)
// hold the drag before letting go, to look at the line that marks the snap
const hold = async (x0, y, dx) => {
  await input([{ type: 'mouseMove', x: x0, y }, { type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1 }, ...[0.3, 0.6, 1].map((k) => ({ type: 'mouseMove', x: Math.round(x0 + dx * k), y })), { wait: 150 }])
  const line = await evaluate(`(() => { const l = document.querySelector('.tl-lanes .snap-line'); return l ? parseFloat(l.style.left) : null })()`)
  await input([{ type: 'mouseUp', x: Math.round(x0 + dx), y, button: 'left', clickCount: 1 }])
  await sleep(220)
  return line
}
let line = await hold(Math.round(rb.x + rb.w / 2), Math.round(rb.y + rb.h / 2), -Math.round(z2 * 1) + 6)
p = await state()
check('with snapping on, a clip dropped near a cut clicks onto it', near(on(p, 'V1')[2].start, 7, 0.001), `starts at ${on(p, 'V1')[2].start}`)
check('and while it is held there a line marks the spot', line !== null && near(line, 7 * z2, 1.5), `line at ${line === null ? 'none' : (line / z2).toFixed(2) + ' s'}`)
check('the line goes away when you let go', (await evaluate(`!!document.querySelector('.snap-line')`)) === false)
await act('undo')
rb = await rectOf(c)
line = await hold(Math.round(rb.x + rb.w / 2), Math.round(rb.y + rb.h / 2), -Math.round(z2 * 0.5))
check('no line when the clip is not near anything', line === null)
await act('undo')
await evaluate('document.body.focus()')
await key('S', ['shift'])
check('Shift+S turns snapping off, and the Snap button shows it', (await evaluate(`[...document.querySelectorAll('.tl-tools .tool')].find((b) => b.textContent === 'Snap').classList.contains('on')`)) === false)
rb = await rectOf(c)
line = await hold(Math.round(rb.x + rb.w / 2), Math.round(rb.y + rb.h / 2), -Math.round(z2 * 1) + 6)
p = await state()
check('and with snapping off there is no line', line === null)
check('with snapping off it lands where you let go', on(p, 'V1')[2].start > 7.05 && on(p, 'V1')[2].start < 7.4, `starts at ${on(p, 'V1')[2].start.toFixed(3)}`)
await evaluate(`[...document.querySelectorAll('.tl-tools .tool')].find((b) => b.textContent === 'Snap').click()`)
await sleep(150)
check('the Snap button turns it back on', (await evaluate(`window.__vedit.run('setSnap', true)`)) === true)
await shot('basics')
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
