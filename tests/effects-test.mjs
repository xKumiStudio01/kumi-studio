// Effects: the finer colour controls, blur, sharpen, and adjustment layers, each checked in the
// preview against the export. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'effects']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/effects`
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
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const psnr = (a, b, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]${vf},format=rgb24[x];[1:v]${vf},format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
// average brightness and colourfulness of a picture (or a part of it)
const stats = (file, vf = 'null') => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' })
  const g = (k) => Number((new RegExp(`${k}=([\\d.]+)`).exec(r.stderr) || [])[1])
  return { y: g('YAVG'), sat: g('SATAVG'), u: g('UAVG'), v: g('VAVG') }
}
const fps = 30
let shots = 0
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name || 'pv' + shots++}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name) => {
  const to = `${OUT}/${name || 'ex' + shots++}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
// the preview against an export at a few moments: the worst match, and the preview frames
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
const mB = p.media.find((m) => m.name === 'other.mp4').id
const mA = p.media.find((m) => m.name === 'clip.mp4').id
await act('insertFromSource', { mediaId: mB, in: 2, out: 6, at: 0 }) // a soft, colourful picture: 0-4
p = await state()
const pic = on(p, 'V1')[0].id
const T = [1, 3]

// the yardstick: the untouched clip, preview against export
const plain = await match('plain', T)
const usual = plain.worst
const before = stats(plain.frames[0])
console.log(`     (untouched: preview and export match at ${usual.toFixed(1)} dB; brightness ${before.y.toFixed(0)}, colour ${before.sat.toFixed(0)})`)

// ---- the finer colour controls, one at a time ----
const cases = [
  ['temperature', 0.7, 'warmer', (s) => s.v > before.v + 3 && s.u < before.u - 3],
  ['temperature', -0.7, 'cooler', (s) => s.u > before.u + 3 && s.v < before.v - 3],
  ['tint', 0.7, 'more magenta', (s) => s.u + s.v > before.u + before.v + 3],
  ['tint', -0.7, 'greener', (s) => s.u + s.v < before.u + before.v - 3],
  ['exposure', 1, 'brighter', (s) => s.y > before.y + 15],
  ['exposure', -1, 'darker', (s) => s.y < before.y - 15],
  ['gamma', 1.7, 'lighter midtones', (s) => s.y > before.y + 8],
  ['gamma', 0.6, 'darker midtones', (s) => s.y < before.y - 8],
  ['blacks', 0.25, 'lifted blacks', (s) => s.y > before.y + 8],
  ['blacks', -0.15, 'crushed blacks', (s) => s.y < before.y - 3]
]
for (const [key, value, what, moved] of cases) {
  const r = await act('setClipColor', { ids: [pic], color: { [key]: value } })
  const m = await match(`${key}${value}`, T)
  const s = stats(m.frames[0])
  check(`${key} ${value > 0 && key !== 'gamma' ? '+' : ''}${value} (${what}): it shows, and the export matches the preview`, r.color[key] === value && moved(s) && m.worst > usual - 3, `${m.worst.toFixed(1)} dB; brightness ${s.y.toFixed(0)}, colour axes ${s.u.toFixed(0)} / ${s.v.toFixed(0)}`)
  await act('setClipColor', { ids: [pic], color: null })
}
// together, and with the older controls
await act('setClipColor', { ids: [pic], color: { temperature: 0.4, tint: -0.2, exposure: 0.5, gamma: 1.2, blacks: 0.08, contrast: 1.25, saturation: 1.3, brightness: 0.95 } })
let m = await match('all-colour', T)
check('all the colour controls together: the export matches', m.worst > usual - 3.5, `${m.worst.toFixed(1)} dB`)
await act('setClipColor', { ids: [pic], color: { temperature: 0 , tint: 0, exposure: 0, gamma: 1, blacks: 0, contrast: 1, saturation: 1, brightness: 1 } })
p = await state()
check('putting every control back to normal leaves no colour data on the clip', !on(p, 'V1')[0].color)
let r = await act('setClipColor', { ids: [pic], color: { temperature: 9, exposure: -9 } })
check('values are kept inside their range', r.color.temperature === 1 && r.color.exposure === -2)
await act('setClipColor', { ids: [pic], look: 'Punchy' })
p = await state()
check('picking a look starts from the look alone', on(p, 'V1')[0].color.contrast === 1.18 && on(p, 'V1')[0].color.temperature === undefined)
await act('setClipColor', { ids: [pic], color: null })

// ---- blur ----
r = await act('setEffects', { ids: [pic], blur: 1.5 })
m = await match('blur', T)
const sharpness = (file) => Number((/YAVG=([\d.]+)/.exec(spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', 'format=gray,edgedetect=low=0.05:high=0.1,signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' }).stderr) || [])[1])
check('blur softens the picture, and the export matches', r.effects.blur === 1.5 && sharpness(m.frames[0]) < sharpness(plain.frames[0]) * 0.5 && m.worst > usual - 1, `${m.worst.toFixed(1)} dB; edge detail ${sharpness(m.frames[0]).toFixed(1)} against ${sharpness(plain.frames[0]).toFixed(1)}`)
// the edges of the picture stay as bright as the middle (no dark rim)
const rim = stats(m.frames[0], 'crop=iw:6:0:0').y
const rimPlain = stats(plain.frames[0], 'crop=iw:6:0:0').y
check('a blurred picture has no dark rim', rim > rimPlain - 6, `top edge brightness ${rim.toFixed(0)} (unblurred ${rimPlain.toFixed(0)})`)
const rimEx = stats(exportedAt(m.mp4, { time: 1, width: 640, height: 360 }, 'blur-rim'), 'crop=iw:6:0:0').y
const rimExPlain = stats(exportedAt(plain.mp4, { time: 1, width: 640, height: 360 }, 'plain-rim'), 'crop=iw:6:0:0').y
check('and the export has none either', rimEx > rimExPlain - 6, `top edge brightness ${rimEx.toFixed(0)} (unblurred ${rimExPlain.toFixed(0)})`)
await act('setEffects', { ids: [pic], blur: 6 })
m = await match('blur-heavy', T)
check('a heavy blur matches too', m.worst > usual - 1, `${m.worst.toFixed(1)} dB`)
await act('setEffects', { ids: [pic], blur: 0 })
p = await state()
check('blur 0 takes it off', !on(p, 'V1')[0].fx)

// ---- sharpen ----
await act('setEffects', { ids: [pic], sharpen: 1 })
m = await match('sharpen', T)
check('sharpen makes edges crisper, and the export matches', sharpness(m.frames[0]) > sharpness(plain.frames[0]) * 1.15 && m.worst > usual - 4, `${m.worst.toFixed(1)} dB; edge detail ${sharpness(m.frames[0]).toFixed(1)} against ${sharpness(plain.frames[0]).toFixed(1)}`)
await act('setEffects', { ids: [pic], reset: true })

// ---- effects on a clip that is placed, turned and animated ----
await act('setEffects', { ids: [pic], blur: 1.2, sharpen: 0.4 })
await act('setClipColor', { ids: [pic], color: { temperature: -0.4, contrast: 1.2 } })
await act('setTransform', { ids: [pic], scale: 0.6, x: 0.4, rotation: 20, crop: { left: 0.15 } })
m = await match('placed', T)
check('blur, sharpen and colour on a clip that is cropped, sized, moved and turned: the export matches', m.worst > usual - 4, `${m.worst.toFixed(1)} dB`)
await act('setTransform', { ids: [pic], reset: true })
await act('setEffects', { ids: [pic], reset: true })
await act('setClipColor', { ids: [pic], color: null })
await act('animate', { ids: [pic], prop: 'scale', from: 1, to: 0.5, start: 0.5, end: 3.5 })
const moving = (await match('animated-plain', [1, 2, 3])).worst // the same animation with no effects
await act('setEffects', { ids: [pic], blur: 1.2, sharpen: 0.4 })
await act('setClipColor', { ids: [pic], color: { temperature: -0.4, contrast: 1.2 } })
m = await match('animated', [1, 2, 3])
check('and on a clip whose size is animated: as close as the same animation without effects', m.worst > moving - 3, `${m.worst.toFixed(1)} dB (without effects ${moving.toFixed(1)})`)
await act('setEffects', { ids: [pic], reset: true })
await act('setEffects', { ids: [pic], sharpen: 1 })
m = await match('animated-sharpen', [1, 2, 3])
check('and sharpen alone on an animated clip', m.worst > moving - 4.5, `${m.worst.toFixed(1)} dB (without effects ${moving.toFixed(1)})`)
await act('clearKeyframes', { ids: [pic] })
await act('setEffects', { ids: [pic], reset: true })
await act('setClipColor', { ids: [pic], color: null })

// ---- adjustment layers ----
await act('insertFromSource', { mediaId: mA, in: 2, out: 6, at: 4 }) // a second clip, 4-8
let adj = await act('addAdjustment', { time: 2, duration: 4, look: 'Black & white' }) // 2-6: over the end of one clip and the start of the next
p = await state()
const layer = p.clips.find((c) => c.id === adj)
check('an adjustment layer goes on a free track above the clips', layer.kind === 'adjust' && layer.trackId !== 'V1' && layer.adjust.amount === 1 && layer.color.saturation === 0 && layer.start === 2 && layer.duration === 4)
m = await match('adjust', [1, 3, 5, 7])
const sat = m.frames.map((f) => stats(f).sat)
check('everything under it takes its look, for as long as it lasts, and only then', sat[0] > 20 && sat[1] < 4 && sat[2] < 4 && sat[3] > 20 && m.worst > usual - 3, `colourfulness at 1 / 3 / 5 / 7 s: ${sat.map((x) => x.toFixed(0)).join(' / ')}; ${m.worst.toFixed(1)} dB`)
await act('setAdjustment', { ids: [adj], amount: 0.5 })
m = await match('adjust-half', [3, 5])
const half = stats(m.frames[0]).sat
check('at 50% it is half way back to the untouched picture', half > sat[1] + 5 && half < sat[0] - 5 && m.worst > usual - 3, `colourfulness ${half.toFixed(0)} (untouched ${sat[0].toFixed(0)}); ${m.worst.toFixed(1)} dB`)
await act('setAdjustment', { ids: [adj], amount: 1 })
await act('setFades', { ids: [adj], fadeIn: 1, fadeOut: 1 })
m = await match('adjust-fades', [2.5, 4, 5.5])
const fade = m.frames.map((f) => stats(f).sat)
check('it can fade in and out', fade[0] > fade[1] + 5 && fade[2] > fade[1] + 5 && m.worst > usual - 3.5, `colourfulness at 2.5 / 4 / 5.5 s: ${fade.map((x) => x.toFixed(0)).join(' / ')}; ${m.worst.toFixed(1)} dB`)
await act('setFades', { ids: [adj], fadeIn: 0, fadeOut: 0 })
await act('setClipColor', { ids: [adj], color: { temperature: 0.5, exposure: 0.4 } })
await act('setEffects', { ids: [adj], blur: 1.2 })
m = await match('adjust-fx', [3, 5])
check('an adjustment layer can blur and colour everything under it', sharpness(m.frames[1]) < sharpness((await previewAt(7, 'untouched-7')).file) * 0.6 && m.worst > usual - 2.5, `${m.worst.toFixed(1)} dB`)
// a title under the layer is adjusted with the rest; one above it is not
await act('select', [adj])
await act('delete')
const below = await act('addText', { text: 'UNDER', time: 2, duration: 4, style: { color: '#ff2020', size: 12, y: 0.3 } })
adj = await act('addAdjustment', { time: 2, duration: 4, look: 'Black & white' }) // lands above the title
const above = await act('addText', { text: 'OVER', time: 2, duration: 4, style: { color: '#ff2020', size: 12, y: 0.7 } }) // and this above the layer
p = await state()
const trackOf = (id) => p.clips.find((c) => c.id === id).trackId
m = await match('adjust-title', [3])
const under = stats(m.frames[0], 'crop=iw*0.3:ih*0.1:iw*0.35:ih*0.25').sat
const over = stats(m.frames[0], 'crop=iw*0.3:ih*0.1:iw*0.35:ih*0.65').sat
check('a title on a track under the layer is adjusted with the picture; one above it is not', new Set([trackOf(below), trackOf(adj), trackOf(above)]).size === 3 && under < 5 && over > under + 8 && m.worst > usual - 3, `tracks ${trackOf(below)} / ${trackOf(adj)} / ${trackOf(above)}; colourfulness under ${under.toFixed(0)}, over ${over.toFixed(0)}; ${m.worst.toFixed(1)} dB`)
await act('setClipsEnabled', { ids: [adj], on: false })
let pv = await previewAt(3, 'adjust-off')
check('turned off, it changes nothing', stats(pv.file).sat > 20)
await act('setClipsEnabled', { ids: [adj], on: true })
// with a transition under it
await act('select', [below, above])
await act('delete')
const second = on(await state(), 'V1')[1].id
await act('setTransition', { ids: [second], kind: 'push', dir: 'left', duration: 1 })
m = await match('adjust-transition', [3.8, 4.2])
check('a transition under an adjustment layer is adjusted too', stats(m.frames[0]).sat < 4 && m.worst > usual - 5, `${m.worst.toFixed(1)} dB`)

// ---- mistakes ----
let msg = ''
try { await act('select', []); await act('setEffects', { blur: 1 }) } catch (e) { msg = String(e.message) }
check('an effect with nothing selected says so', /No video, picture or adjustment clip/.test(msg))
msg = ''
try { await act('setAdjustment', { ids: [second], amount: 0.5 }) } catch (e) { msg = String(e.message) }
check('and so does an amount on something that is not an adjustment layer', /No adjustment layer/.test(msg))

// ---- the controls ----
await act('select', [second])
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
let labels = await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)
check('the Clip tab has the finer colour sliders and the effects', ['Temperature', 'Tint', 'Exposure', 'Midtones', 'Blacks', 'Blur', 'Sharpen'].every((l) => labels.includes(l)) && (await evaluate(`[...document.querySelectorAll('.side .insp-section')].map((e) => e.textContent).join()`)).includes('Effects'), labels.slice(-10).join(', '))
const drag = (label, value) => evaluate(`(() => { const row = [...document.querySelectorAll('.side .inspector .slider')].find((r) => r.querySelector('span').textContent === ${JSON.stringify(label)}); const el = row.querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await drag('Temperature', 0.5)
await drag('Blur', 2)
await sleep(250)
p = await state()
let c2 = p.clips.find((c) => c.id === second)
check('moving the sliders changes the clip', c2.color?.temperature === 0.5 && c2.fx?.blur === 2, JSON.stringify({ color: c2.color, fx: c2.fx }))
await act('seek', 6)
await sleep(300)
// (for the guide's picture: the Clip tab at this group; a heading that sticks to the top counts as in view, so it is let go for the scroll)
await evaluate(`(() => { const h = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent.trim() === 'Color'); if (!h) return 0; const was = h.style.position; h.style.position = 'static'; h.scrollIntoView({ block: 'start' }); h.style.position = was; return 1 })()`)
await sleep(250)
await shot('effects')
await evaluate(`[...document.querySelectorAll('.side .inspector button')].find((b) => b.textContent === 'Reset color and effects').click()`)
await sleep(250)
p = await state()
c2 = p.clips.find((c) => c.id === second)
check('"Reset color and effects" takes them all off in one step', !c2.color && !c2.fx)
await act('undo')
p = await state()
check('and one undo brings them back', p.clips.find((c) => c.id === second).fx?.blur === 2)
// the Shape menu adds an adjustment layer; its tab has Amount
const count = (await state()).clips.filter((c) => c.kind === 'adjust').length
await act('seek', 6.5)
await evaluate(`[...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.startsWith('Shape')).click()`)
await sleep(200)
await evaluate(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Adjustment layer').click()`)
await sleep(300)
p = await state()
check('the Shape menu adds an adjustment layer at the playhead', p.clips.filter((c) => c.kind === 'adjust').length === count + 1)
labels = await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)
check('its Clip tab has Amount, colour and effects', labels.includes('Amount') && labels.includes('Temperature') && labels.includes('Blur') && /Adjustment layer/.test(await evaluate(`document.querySelector('.side .insp-title').textContent`)))
check('and the timeline names it', (await evaluate(`[...document.querySelectorAll('.clip.k-adjust .clip-name')].map((e) => e.textContent).join('|')`)).includes('Adjustment layer'))
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
