// Blend modes and masks, each checked in the preview against the export. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'transitions', 'layers']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/layers`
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
const sharpness = (file, vf = 'null') => Number((/YAVG=([\d.]+)/.exec(spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},format=gray,edgedetect=low=0.05:high=0.1,signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr) || [])[1])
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
// the preview against an export at a few moments: the worst match, and the pictures
const match = async (label, times = [1, 3]) => {
  const mp4 = `${OUT}/${label}.mp4`
  await act('exportTo', { path: mp4 })
  let worst = 99
  const frames = []
  const exported = []
  for (const T of times) {
    const pv = await previewAt(T, `${label}-pv-${T}`)
    frames.push(pv.file)
    const ex = exportedAt(mp4, pv, `${label}-ex-${T}`)
    exported.push(ex)
    worst = Math.min(worst, psnr(pv.file, ex))
  }
  return { worst, frames, exported, mp4 }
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
const mUnder = p.media.find((m) => m.name === 'other.mp4').id // the soft, colourful picture
const mTop = p.media.find((m) => m.name === 'clip.mp4').id // the test card
await act('insertFromSource', { mediaId: mUnder, in: 2, out: 6, at: 0 }) // V1, 0-4
p = await state()
const under = p.clips.find((c) => c.trackId === 'V1').id
const underOnly = await match('under-only')
await act('insertFromSource', { mediaId: mTop, in: 2, out: 6, at: 0, video: 'V2', audio: null, mode: 'overwrite' }) // V2, over it (nothing is pushed along)
p = await state()
const top = p.clips.find((c) => c.trackId === 'V2').id
if (p.clips.find((c) => c.id === under).start !== 0) throw new Error('the clip underneath moved')
const topOnly = await match('top-only')
// the yardstick: one clip half see-through over the other, preview against export
await act('setTransform', { ids: [top], opacity: 0.5 })
const usual = (await match('normal-half')).worst
await act('setTransform', { ids: [top], opacity: 1 })
console.log(`     (two clips, the top one half see-through: preview and export match at ${usual.toFixed(1)} dB; one clip alone: ${underOnly.worst.toFixed(1)} and ${topOnly.worst.toFixed(1)} dB)`)

// ---- every blend mode ----
const modes = await act('listBlendModes')
check('there are ten blend modes, each with a description', modes.length === 10 && modes.every((m) => m.name && m.what.length > 20), modes.map((m) => m.id).join(', '))
const bright = { under: stats(underOnly.frames[0]).y, top: stats(topOnly.frames[0]).y }
for (const m of modes.filter((x) => x.id !== 'normal')) {
  const r = await act('setBlend', { ids: [top], mode: m.id })
  const got = await match(`blend-${m.id}`)
  const y = stats(got.frames[0]).y
  // lightening modes end up lighter than what is under, darkening ones darker; all differ from simply covering it
  const lighter = ['screen', 'add', 'lighten'].includes(m.id) ? y > bright.under + 3 : true
  const darker = ['multiply', 'darken'].includes(m.id) ? y < bright.under - 3 : true
  const differs = psnr(got.frames[0], topOnly.frames[0]) < 30 && psnr(got.frames[0], underOnly.frames[0]) < 34
  // (Overlay and Hard light double the contrast, and with it every small difference between a
  // preview picture and an exported one, so they are allowed a little more; the formulas themselves
  // are the same on both sides to within rounding)
  const slack = m.id === 'hardlight' || m.id === 'overlay' ? 4.5 : 3
  check(`${m.name}: it shows, and the export matches the preview`, r.mode === m.id && lighter && darker && differs && got.worst > usual - slack, `${got.worst.toFixed(1)} dB; brightness ${y.toFixed(0)} (under ${bright.under.toFixed(0)}, clip ${bright.top.toFixed(0)})`)
}
// what the modes are FOR: black disappears in Screen and Add, white in Multiply, mid grey in Overlay
await act('setBlend', { ids: [top], mode: 'normal' })
await act('setClipsEnabled', { ids: [top], on: false })
for (const [mode, colour, what] of [['screen', '#000000', 'black'], ['add', '#000000', 'black'], ['multiply', '#ffffff', 'white'], ['lighten', '#000000', 'black'], ['darken', '#ffffff', 'white'], ['difference', '#000000', 'black']]) {
  const sh = await act('addShape', { preset: 'Color background', time: 0, duration: 4, style: { fill: colour, gradient: 'none', fillAlpha: 1 } })
  await act('setBlend', { ids: [sh], mode })
  const got = await match(`gone-${mode}`, [1])
  const same = psnr(got.frames[0], underOnly.frames[0])
  const sameEx = psnr(got.exported[0], underOnly.exported[0])
  // (two exports of the same picture are two separate encodes: they agree to about 35 dB on this test picture, never exactly)
  check(`${mode}: a ${what} layer changes nothing, in the preview and in the export`, same > 40 && sameEx > 33, `${same.toFixed(1)} / ${sameEx.toFixed(1)} dB against the picture alone`)
  await act('select', [sh])
  await act('delete')
}
await act('setClipsEnabled', { ids: [top], on: true })

// ---- a blend mode with everything else a clip can have ----
await act('setBlend', { ids: [top], mode: 'screen' })
await act('setTransform', { ids: [top], opacity: 0.6 })
await act('setFades', { ids: [top], fadeIn: 1.5, fadeOut: 1.5 })
let m = await match('blend-faded', [0.5, 2, 3.5])
check('Screen on a clip that is partly see-through and fades in and out', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setBlend', { ids: [top], mode: 'add' })
m = await match('add-faded', [0.5, 2, 3.5])
check('Add on the same clip', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setFades', { ids: [top], fadeIn: 0, fadeOut: 0 })
await act('setTransform', { ids: [top], opacity: 1, scale: 0.6, x: 0.4, rotation: 20 })
await act('setBlend', { ids: [top], mode: 'overlay' })
m = await match('blend-placed')
check('Overlay on a clip that is sized, moved and turned', m.worst > usual - 4, `${m.worst.toFixed(1)} dB`)
await act('setBlend', { ids: [top], mode: 'softlight' })
await act('animate', { ids: [top], prop: 'x', from: 0.3, to: 0.7, start: 0.5, end: 3.5 })
m = await match('blend-moving', [1, 2, 3])
check('Soft light on a clip that moves across the picture', m.worst > usual - 5, `${m.worst.toFixed(1)} dB`)
await act('clearKeyframes', { ids: [top] })
await act('setTransform', { ids: [top], reset: true })
await act('setBlend', { ids: [top], mode: 'normal' })
p = await state()
check('"normal" leaves no blend data on the clip', p.clips.find((c) => c.id === top).blend === undefined)
// a title with a blend mode
await act('setClipsEnabled', { ids: [top], on: false })
const title = await act('addText', { text: 'BLEND', time: 0, duration: 4, style: { color: '#ff8020', size: 22, y: 0.5 } })
await act('setBlend', { ids: [title], mode: 'difference' })
m = await match('blend-title', [1])
const plainTitle = await (async () => { await act('setBlend', { ids: [title], mode: 'normal' }); return previewAt(1, 'title-normal') })()
check('a title can have a blend mode too', m.worst > underOnly.worst - 3 && psnr(m.frames[0], plainTitle.file) < 34, `${m.worst.toFixed(1)} dB`)
await act('select', [title])
await act('delete')
await act('setClipsEnabled', { ids: [top], on: true })

// ---- masks ----
const region = (x, y, w, h) => `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`
let r = await act('setMask', { ids: [top], shape: 'rect' })
check('a new mask is a rectangle in the middle, half the size', r.mask.shape === 'rect' && r.mask.x === 0.5 && r.mask.w === 0.5 && r.mask.h === 0.5 && r.mask.feather === undefined)
m = await match('mask-rect')
// inside the rectangle: the top clip. Outside: what is under it.
const inside = psnr(m.frames[0], topOnly.frames[0], region(0.3, 0.3, 0.4, 0.4))
const outside = psnr(m.frames[0], underOnly.frames[0], region(0, 0, 0.2, 1))
const insideEx = psnr(m.exported[0], topOnly.exported[0], region(0.3, 0.3, 0.4, 0.4))
const outsideEx = psnr(m.exported[0], underOnly.exported[0], region(0, 0, 0.2, 1))
check('a rectangle mask: the clip shows inside it and the track under shows outside, in the preview and the export', inside > 32 && outside > 32 && insideEx > 30 && outsideEx > 30 && m.worst > usual - 3, `inside ${inside.toFixed(0)} / ${insideEx.toFixed(0)} dB, outside ${outside.toFixed(0)} / ${outsideEx.toFixed(0)} dB; preview against export ${m.worst.toFixed(1)} dB`)
await act('setMask', { ids: [top], invert: true })
m = await match('mask-inverted')
check('inverted: the other way round', psnr(m.frames[0], underOnly.frames[0], region(0.3, 0.3, 0.4, 0.4)) > 32 && psnr(m.frames[0], topOnly.frames[0], region(0, 0, 0.2, 1)) > 32 && m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setMask', { ids: [top], invert: false, shape: 'ellipse', w: 0.6, h: 0.7, x: 0.45, y: 0.55 })
m = await match('mask-ellipse')
check('an ellipse, moved and sized', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setMask', { ids: [top], feather: 8 })
m = await match('mask-soft')
check('with a soft edge', m.worst > usual - 2.5, `${m.worst.toFixed(1)} dB`)
await act('setMask', { ids: [top], shape: 'rect', rotation: 30, round: 0.6, feather: 2, w: 0.5, h: 0.4 })
m = await match('mask-turned')
check('a turned rectangle with round corners', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
r = await act('setMask', { ids: [top], w: 99, feather: -4, x: 'a'.length })
check('values are kept inside their range', r.mask.w === 3 && r.mask.feather === undefined && r.mask.x === 1)
// the mask belongs to the clip: it moves, sizes, turns and mirrors with it
await act('setMask', { ids: [top], shape: 'ellipse', x: 0.35, y: 0.4, w: 0.5, h: 0.6, rotation: 0, feather: 3 })
await act('setTransform', { ids: [top], scale: 0.7, x: 0.6, y: 0.45 })
m = await match('mask-placed')
check('on a clip that is sized and moved (the mask goes with it)', m.worst > usual - 3 && stats(m.frames[0], region(0, 0, 0.12, 1)).y > 0 && psnr(m.frames[0], underOnly.frames[0], region(0, 0, 0.2, 1)) > 32, `${m.worst.toFixed(1)} dB`)
await act('setTransform', { ids: [top], rotation: 25, flipH: true })
m = await match('mask-turned-clip')
check('on a clip that is turned and mirrored', m.worst > usual - 4, `${m.worst.toFixed(1)} dB`)
await act('setTransform', { ids: [top], reset: true })
await act('setTransform', { ids: [top], crop: { left: 0.2, top: 0.1 }, scale: 0.8 })
m = await match('mask-cropped')
check('on a cropped clip', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setTransform', { ids: [top], reset: true })
await act('animate', { ids: [top], prop: 'scale', from: 1, to: 0.5, start: 0.5, end: 3.5 })
const movingPlain = await (async () => { const keep = (await state()).clips.find((c) => c.id === top).mask; await act('setMask', { ids: [top], off: true }); const v = (await match('moving-plain', [1, 2, 3])).worst; await act('setMask', { ids: [top], ...keep }); return v })()
m = await match('mask-animated', [1, 2, 3])
check('on a clip whose size is animated: as close as the same animation without a mask', m.worst > movingPlain - 3, `${m.worst.toFixed(1)} dB (without a mask ${movingPlain.toFixed(1)})`)
await act('clearKeyframes', { ids: [top] })
// with colour, blur and a blend mode on the same clip
await act('setEffects', { ids: [top], blur: 1 })
await act('setClipColor', { ids: [top], color: { temperature: 0.4, contrast: 1.2 } })
await act('setBlend', { ids: [top], mode: 'screen' })
m = await match('mask-everything')
check('a mask together with colour, blur and a blend mode', m.worst > usual - 3, `${m.worst.toFixed(1)} dB`)
await act('setEffects', { ids: [top], reset: true })
await act('setClipColor', { ids: [top], color: null })
await act('setBlend', { ids: [top], mode: 'normal' })
r = await act('setMask', { ids: [top], shape: 'none' })
p = await state()
check('"none" takes the mask off', r.mask === null && p.clips.find((c) => c.id === top).mask === undefined)

// ---- a mask on an adjustment layer: only part of the frame is changed ----
await act('setClipsEnabled', { ids: [top], on: false })
const adj = await act('addAdjustment', { time: 0, duration: 4, blur: 3 })
await act('setMask', { ids: [adj], shape: 'ellipse', x: 0.3, y: 0.5, w: 0.4, h: 0.6, feather: 2 })
m = await match('adjust-mask')
const blurIn = sharpness(m.frames[0], region(0.2, 0.35, 0.2, 0.3))
const sharpIn = sharpness(underOnly.frames[0], region(0.2, 0.35, 0.2, 0.3))
const keptOut = psnr(m.frames[0], underOnly.frames[0], region(0.6, 0, 0.4, 1))
const keptOutEx = psnr(m.exported[0], underOnly.exported[0], region(0.6, 0, 0.4, 1))
check('a masked adjustment layer blurs inside its mask only', blurIn < sharpIn * 0.5 && keptOut > 36 && keptOutEx > 36 && m.worst > underOnly.worst - 2, `edge detail inside ${blurIn.toFixed(1)} (was ${sharpIn.toFixed(1)}); outside unchanged at ${keptOut.toFixed(0)} / ${keptOutEx.toFixed(0)} dB; preview against export ${m.worst.toFixed(1)} dB`)
await act('setClipColor', { ids: [adj], look: 'Black & white' })
await act('setAdjustment', { ids: [adj], amount: 0.7 })
await act('setFades', { ids: [adj], fadeIn: 1 })
m = await match('adjust-mask-all', [0.5, 2])
check('with a look, an amount and a fade as well', m.worst > underOnly.worst - 3, `${m.worst.toFixed(1)} dB`)
await act('select', [adj])
await act('delete')
// a title and a shape with a mask (measured on the frame)
const t2 = await act('addText', { text: 'MASKED TITLE', time: 0, duration: 4, style: { color: '#ffffff', size: 16, y: 0.5 } })
await act('setMask', { ids: [t2], shape: 'rect', x: 0.3, w: 0.4, h: 1, feather: 1 })
m = await match('title-mask', [1])
const cutRight = stats(m.frames[0], region(0.6, 0.4, 0.3, 0.2)).y - stats(underOnly.frames[0], region(0.6, 0.4, 0.3, 0.2)).y
check('a title cut by a mask: its right half is gone', Math.abs(cutRight) < 2 && m.worst > underOnly.worst - 3, `${m.worst.toFixed(1)} dB`)
await act('setMotion', { ids: [t2], preset: 'Stomp' }).catch(() => {})
m = await match('title-mask-moving', [0.2, 1])
check('and an animated title', m.worst > underOnly.worst - 4, `${m.worst.toFixed(1)} dB`)
await act('select', [t2])
await act('delete')
await act('setClipsEnabled', { ids: [top], on: true })

// ---- a clip joined to its neighbour by a wipe / push is laid normally ----
await act('setTransform', { ids: [top], scale: 0.5 })
await act('trimClip', { id: top, edge: 'end', by: -2, solo: true })
await act('insertFromSource', { mediaId: mTop, in: 8, out: 10, at: 2, video: 'V2', audio: null, mode: 'overwrite' })
p = await state()
const second = p.clips.filter((c) => c.trackId === 'V2').sort((a, b) => a.start - b.start)[1].id
await act('setBlend', { ids: [top, second], mode: 'screen' })
await act('setTransition', { ids: [second], kind: 'dissolve', duration: 1 })
m = await match('blend-dissolve', [1, 2, 3])
check('two clips with a blend mode and a cross dissolve between them', m.worst > usual - 4, `${m.worst.toFixed(1)} dB`)
await act('setTransition', { ids: [second], kind: 'push', dir: 'left', duration: 1 })
m = await match('blend-push', [1, 2, 3])
check('joined by a push they are laid normally, the same in the preview and the export', m.worst > usual - 5, `${m.worst.toFixed(1)} dB`)

// ---- mistakes ----
let msg = ''
try { await act('setBlend', { ids: [top], mode: 'sparkle' }) } catch (e) { msg = String(e.message) }
check('an unknown blend mode lists the real ones', /No blend mode called "sparkle"/.test(msg) && /Soft light/.test(msg))
msg = ''
try { await act('setMask', { ids: [top], shape: 'star' }) } catch (e) { msg = String(e.message) }
check('an unknown mask shape says which there are', /rect, ellipse/.test(msg))
msg = ''
try { await act('select', []); await act('setMask', { shape: 'rect' }) } catch (e) { msg = String(e.message) }
check('a mask with nothing selected says so', /No clip for a mask/.test(msg))

// ---- the controls ----
await act('setTransition', { ids: [second], duration: 0 })
await act('setBlend', { ids: [top, second], mode: 'normal' })
await act('setTransform', { ids: [top], scale: 0.8, rotation: 0 })
await act('select', [top])
await act('seek', 1)
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(300)
const sections = await evaluate(`[...document.querySelectorAll('.side .insp-section')].map((e) => e.textContent)`)
check('the Clip tab has a Blend mode section and a Mask section', sections.includes('Blend mode') && sections.includes('Mask'), sections.join(', '))
await evaluate(`(() => { const el = document.querySelector('.side .blend-select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, 'multiply'); el.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
await sleep(200)
p = await state()
check('choosing a blend mode in the list sets it', p.clips.find((c) => c.id === top).blend === 'multiply' && /Darkens/.test(await evaluate(`document.querySelector('.side .blend-select').closest('.insp-row').nextElementSibling.textContent`)))
// a button of the Mask section (other sections have buttons with the same words)
const press = (text) => evaluate(`(() => { let el = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Mask'); const found = []; for (el = el.nextElementSibling; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) found.push(...(el.tagName === 'BUTTON' ? [el] : el.querySelectorAll('button'))); const b = found.find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return 0; b.click(); return 1 })()`)
await press('Ellipse')
await sleep(200)
p = await state()
check('the Ellipse button gives the clip a mask', p.clips.find((c) => c.id === top).mask?.shape === 'ellipse')
const labels = await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)
check('its sliders show', ['Width', 'Height', 'Soft edge'].every((l) => labels.includes(l)) && !labels.includes('Round corners'), labels.slice(-8).join(', '))
const drag = (label, value) => evaluate(`(() => { const rows = [...document.querySelectorAll('.side .inspector .slider')].filter((r) => r.querySelector('span').textContent === ${JSON.stringify(label)}); const el = rows[rows.length - 1].querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await drag('Soft edge', 5)
await drag('Width', 0.3)
await sleep(250)
p = await state()
let mk = p.clips.find((c) => c.id === top).mask
check('moving the sliders changes the mask', mk.feather === 5 && mk.w === 0.3, JSON.stringify(mk))
check('the mask is outlined in the picture', (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-line').length`)) === 1 && (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-handle').length`)) === 0)
// "Move in picture": drag the mask in the viewer
await press('Move mask in picture')
await sleep(200)
check('"Move mask in picture" shows its handles', (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-handle').length`)) === 4)
const box = await evaluate(`(() => { const r = document.querySelector('.viewer-overlay').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
// the clip is 80% size and centred, the mask in its middle: so the mask's middle is the middle of the frame
const dragMouse = (x0, y0, x1, y1) => evaluate(`(() => { const o = document.querySelector('.viewer-overlay'); const ev = (type, x, y, target) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })); ev('mousedown', ${x0}, ${y0}, o); ev('mousemove', ${(x0 + x1) / 2}, ${(y0 + y1) / 2}, window); ev('mousemove', ${x1}, ${y1}, window); ev('mouseup', ${x1}, ${y1}, window); return 1 })()`)
await dragMouse(box.x + box.w * 0.5, box.y + box.h * 0.5, box.x + box.w * 0.6, box.y + box.h * 0.5)
await sleep(250)
p = await state()
mk = p.clips.find((c) => c.id === top).mask
// a tenth of the frame to the right is an eighth of a clip shown at 80%
check('dragging the mask in the picture moves it, measured on the clip', Math.abs(mk.x - 0.625) < 0.01 && Math.abs(mk.y - 0.5) < 0.01, JSON.stringify(mk))
await act('undo')
p = await state()
check('one undo puts it back', p.clips.find((c) => c.id === top).mask.x === 0.5)
await act('seek', 1)
await sleep(300)
// (for the guide's picture: the Clip tab at this group; a heading that sticks to the top counts as in view, so it is let go for the scroll)
await evaluate(`(() => { const h = [...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent.trim() === 'Blend mode'); if (!h) return 0; const was = h.style.position; h.style.position = 'static'; h.scrollIntoView({ block: 'start' }); h.style.position = was; return 1 })()`)
await sleep(250)
await shot('layers')
await press('Rectangle')
await sleep(200)
check('a rectangle also has Round corners', (await evaluate(`[...document.querySelectorAll('.side .inspector .slider span:first-child')].map((e) => e.textContent)`)).includes('Round corners'))
await press('None')
await sleep(200)
p = await state()
check('None takes the mask off, and its outline goes', !p.clips.find((c) => c.id === top).mask && (await evaluate(`document.querySelectorAll('.viewer-overlay .mask-line').length`)) === 0)
// it survives copy and paste, and a split
await act('setMask', { ids: [top], shape: 'ellipse', feather: 4 })
await act('seek', 1)
await act('select', [top])
await act('split')
p = await state()
const parts = p.clips.filter((c) => c.trackId === 'V2' && c.mask)
check('both halves of a split clip keep the mask and the blend mode', parts.length === 2 && parts.every((c) => c.mask.feather === 4 && c.blend === 'multiply'))
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
