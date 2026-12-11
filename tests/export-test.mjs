// Export presets: sizes, the three ways to fit another shape, frame rate, quality, formats,
// sound-only files, the user's own presets, and the Export window. TEST copy (port 3276).
import { ROOT, TEST_DATA } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'export']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/export`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const FFPROBE = `${ROOT}/tools/ffprobe/ffprobe.exe`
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
// what a file really is
const probe = (file) => {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-count_frames', '-of', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const j = JSON.parse(r.stdout || '{}')
  const v = (j.streams || []).find((s) => s.codec_type === 'video')
  const a = (j.streams || []).find((s) => s.codec_type === 'audio')
  return { v, a, w: v?.width, h: v?.height, vcodec: v?.codec_name, acodec: a?.codec_name, pix: v?.pix_fmt, fps: v ? eval(v.r_frame_rate) : 0, frames: Number(v?.nb_read_frames || 0), dur: Number(j.format?.duration || 0), size: Number(j.format?.size || 0) }
}
// one frame of a file as a picture, optionally through a filter
const grab = (file, t, name, vf = '') => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-ss', String(t), '-i', file, ...(vf ? ['-vf', vf] : []), '-frames:v', '1', to])
  return to
}
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const luma = (file, vf) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', `${vf},signalstats,metadata=print`, '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/YAVG=([\d.]+)/.exec(r.stderr) || [])[1])
}
const lufs = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/I:\s+(-?[\d.]+) LUFS/.exec(r.stderr.slice(r.stderr.lastIndexOf('Summary:'))) || [])[1])
}
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) {
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
}
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
for (const p of (await act('listExportPresets')).filter((x) => x.mine)) await act('deleteExportPreset', { name: p.name })
await act('newProject')
await act('importPaths', { paths: [clip] })
const mid = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: mid, in: 2, out: 6, at: 0 }) // a 4 second, 640x360, 30 fps sequence
await act('addText', { text: 'EXPORT', time: 0, duration: 4 })

// ---- the list ----
let list = await act('listExportPresets')
const of = (id) => list.find((p) => p.id === id)
check('the ready-made presets are listed with what each would make', list.length >= 10 && of('match').width === 640 && of('match').height === 360 && of('reels').width === 1080 && of('reels').height === 1920 && of('reels').fit === 'blur' && of('reels').loudness === -14 && of('youtube').fit === undefined && of('master').file === 'mov' && of('wav').width === undefined)

// ---- as it was: the sequence's own size ----
const plain = `${OUT}/plain.mp4`
let r = await act('exportTo', plain)
let p = probe(plain)
check('with no preset it exports as before: MP4 at the sequence size', p.w === 640 && p.h === 360 && p.vcodec === 'h264' && near(p.fps, 30, 0.01) && p.frames === 120 && p.acodec === 'aac' && r.format === 'mp4' && !r.loudness, `${p.w}x${p.h} ${p.vcodec} ${p.fps} fps, ${p.frames} frames`)
const ref = grab(plain, 1, 'ref')

// ---- another shape: three ways to fit ----
const reels = `${OUT}/reels.mp4`
r = await act('exportTo', { path: reels, preset: 'Reels' })
p = probe(reels)
check('the Reels preset makes a 1080x1920 file', p.w === 1080 && p.h === 1920 && p.frames === 120 && r.width === 1080 && r.height === 1920, `${p.w}x${p.h}, ${p.frames} frames`)
check('at the loudness the preset asks for', r.loudness && near(lufs(reels), -14, 0.6), `${lufs(reels)} LUFS (was ${r.loudness?.before})`)
// the whole picture sits in the middle (1080 wide, 608 tall), on a blurred copy of itself
const mid1 = grab(reels, 1, 'reels-mid', 'crop=1080:608:0:656,scale=640:360')
check('blur fit: the whole picture is in the middle', psnr(mid1, ref) > 27, `${psnr(mid1, ref).toFixed(1)} dB against the plain export`)
check('and a blurred copy fills the rest, not black bars', luma(reels, 'crop=1080:400:0:60') > 40, `brightness above the picture ${luma(reels, 'crop=1080:400:0:60').toFixed(0)}`)
const bars = `${OUT}/bars.mp4`
await act('exportTo', { path: bars, preset: 'reels', fit: 'fit', loudness: null })
check('fit: the whole picture with black bars', probe(bars).w === 1080 && psnr(grab(bars, 1, 'bars-mid', 'crop=1080:608:0:656,scale=640:360'), ref) > 27 && luma(bars, 'crop=1080:400:0:60') < 20, `brightness of the bar ${luma(bars, 'crop=1080:400:0:60').toFixed(0)}`)
const fill = `${OUT}/fill.mp4`
await act('exportTo', { path: fill, preset: 'reels', fit: 'fill', loudness: null })
// filling 9:16 from 16:9 keeps the middle 202.5 of 640 columns: the reference below is cut at whole columns,
// so it sits half a column off and the match on this hard-edged test picture is a little lower
const want = grab(plain, 1, 'ref-crop', 'crop=202:360:219:0,scale=1080:1920')
check('fill: no bars, the middle of the picture enlarged', probe(fill).h === 1920 && psnr(grab(fill, 1, 'fill-frame'), want) > 21 && luma(fill, 'crop=1080:400:0:60') > 40, `${psnr(grab(fill, 1, 'fill-frame'), want).toFixed(1)} dB against the cropped original`)

// ---- same shape, another size ----
const yt = `${OUT}/yt.mp4`
r = await act('exportTo', { path: yt, preset: 'YouTube 1080p', loudness: null })
p = probe(yt)
check('YouTube 1080p from a 16:9 sequence is simply scaled', p.w === 1920 && p.h === 1080 && psnr(grab(yt, 1, 'yt-frame', 'scale=640:360'), ref) > 30, `${psnr(grab(yt, 1, 'yt-frame', 'scale=640:360'), ref).toFixed(1)} dB`)
const rev = `${OUT}/review.mp4`
await act('exportTo', { path: rev, preset: 'Review copy' })
p = probe(rev)
check('the review copy is half size and a much smaller file', p.w === 320 && p.h === 180 && p.size < probe(plain).size * 0.5, `${p.w}x${p.h}, ${Math.round(p.size / 1024)} KB against ${Math.round(probe(plain).size / 1024)} KB`)
const odd = `${OUT}/odd.mp4`
await act('exportTo', { path: odd, width: 501, height: 281 })
p = probe(odd)
check('an odd size is rounded to one a video file can have', p.w % 2 === 0 && p.h % 2 === 0 && near(p.w, 501, 1) && near(p.h, 281, 1), `${p.w}x${p.h}`)

// ---- frame rate and quality ----
const f24 = `${OUT}/f24.mp4`
r = await act('exportTo', { path: f24, fps: 24 })
p = probe(f24)
check('another frame rate', near(p.fps, 24, 0.01) && near(p.frames, 96, 1) && near(p.dur, 4, 0.1) && r.fps === 24, `${p.fps} fps, ${p.frames} frames, ${p.dur.toFixed(2)} s`)
const best = `${OUT}/best.mp4`
const small = `${OUT}/small.mp4`
await act('exportTo', { path: best, quality: 'best' })
await act('exportTo', { path: small, quality: 'small' })
check('quality changes the size of the file', probe(best).size > probe(plain).size && probe(small).size < probe(plain).size * 0.7, `best ${Math.round(probe(best).size / 1024)} KB, high ${Math.round(probe(plain).size / 1024)} KB, small ${Math.round(probe(small).size / 1024)} KB`)

// ---- formats ----
const hevc = `${OUT}/hevc.mp4`
await act('exportTo', { path: hevc, format: 'hevc' })
p = probe(hevc)
check('H.265', p.vcodec === 'hevc' && p.frames === 120 && psnr(grab(hevc, 1, 'hevc-frame'), ref) > 30, `${p.vcodec}, ${Math.round(p.size / 1024)} KB`)
r = await act('exportTo', { path: `${OUT}/master.mp4`, preset: 'Master' })
p = probe(r.outputPath)
check('the Master preset makes a ProRes .mov, whatever ending was asked for', r.outputPath.endsWith('master.mov') && p.vcodec === 'prores' && /422p10/.test(p.pix) && p.acodec === 'pcm_s16le' && p.frames === 120 && psnr(grab(r.outputPath, 1, 'master-frame'), ref) > 30, `${r.outputPath.split('/').pop()}: ${p.vcodec} ${p.pix} ${p.acodec}`)
r = await act('exportTo', { path: `${OUT}/sound`, preset: 'wav' })
p = probe(r.outputPath)
check('sound only as WAV', r.outputPath.endsWith('sound.wav') && !p.v && p.acodec === 'pcm_s16le' && near(p.dur, 4, 0.05) && r.width === undefined, `${p.acodec}, ${p.dur.toFixed(2)} s`)
r = await act('exportTo', { path: `${OUT}/sound.mp4`, preset: 'Sound only (MP3)', loudness: -20 })
p = probe(r.outputPath)
check('sound only as MP3, at a loudness', r.outputPath.endsWith('sound.mp3') && !p.v && p.acodec === 'mp3' && near(p.dur, 4, 0.1) && near(lufs(r.outputPath), -20, 0.7), `${p.acodec}, ${lufs(r.outputPath)} LUFS`)
check('the sound-only file has the same sound as the video export', near(lufs(`${OUT}/sound.wav`), lufs(plain), 0.5), `${lufs(`${OUT}/sound.wav`)} against ${lufs(plain)} LUFS`)

// ---- a range, with a preset ----
r = await act('exportTo', { path: `${OUT}/range.mp4`, preset: 'square', range: { start: 1, end: 2.5 }, loudness: null })
p = probe(r.outputPath)
check('a range exports with a preset too', p.w === 1080 && p.h === 1080 && p.frames === 45 && r.start === 1 && r.end === 2.5, `${p.w}x${p.h}, ${p.frames} frames`)

// ---- mistakes ----
let msg = ''
try { await act('exportTo', { path: `${OUT}/x.mp4`, preset: 'Betamax' }) } catch (e) { msg = String(e.message) }
check('a preset that does not exist gives the list', /No export preset called "Betamax"/.test(msg) && /Reels/.test(msg))
msg = ''
try { await act('exportTo', { path: `${OUT}/x.mp4`, fit: 'stretch' }) } catch (e) { msg = String(e.message) }
check('and so does a way to fit that does not exist', /fit is one of: fit, fill, blur/.test(msg), msg.slice(0, 60))

// ---- presets of your own ----
r = await act('saveExportPreset', { name: 'Vertical small', width: 720, height: 1280, fit: 'fill', quality: 'good', loudness: -16 })
list = await act('listExportPresets')
const mineP = list.find((x) => x.name === 'Vertical small')
check('a preset of your own is saved and listed', mineP && mineP.mine === true && mineP.width === 720 && mineP.fit === 'fill' && mineP.loudness === -16)
const file = path.join(TEST_DATA, 'export-presets.json')
const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
check('it is kept in the editor\'s own file', saved.length === 1 && saved[0].name === 'Vertical small' && saved[0].height === 1280 && saved[0].mine === undefined)
r = await act('exportTo', { path: `${OUT}/mine.mp4`, preset: 'vertical small' })
p = probe(r.outputPath)
check('and exports like any other', p.w === 720 && p.h === 1280 && near(lufs(r.outputPath), -16, 0.7), `${p.w}x${p.h}, ${lufs(r.outputPath)} LUFS`)
await act('saveExportPreset', { name: 'Vertical small', width: 540, height: 960 })
list = await act('listExportPresets')
check('saving under the same name replaces it', list.filter((x) => x.name === 'Vertical small').length === 1 && list.find((x) => x.name === 'Vertical small').width === 540)
msg = ''
try { await act('saveExportPreset', { name: 'Match the sequence', width: 100, height: 100 }) } catch (e) { msg = String(e.message) }
check('the name of a ready-made preset cannot be taken', /ready-made preset/.test(msg))
msg = ''
try { await act('deleteExportPreset', { name: 'reels' }) } catch (e) { msg = String(e.message) }
check('and a ready-made preset cannot be removed', /cannot be removed/.test(msg))

// ---- the Export window ----
await evaluate(`(localStorage.removeItem('vedit-export-last'), localStorage.removeItem('vedit-export-mode'), 1)`)
await act('seek', 1)
await sleep(300)
await act('showDialog', 'export')
await sleep(400)
const pick = (cls, value) => evaluate(`(() => { const el = ${cls}; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
const rowSel = (label) => `[...document.querySelectorAll('.export-row')].find((r) => r.querySelector('span')?.textContent === ${JSON.stringify(label)})?.querySelector('select')`
const summary = () => evaluate(`document.querySelector('.export-summary')?.textContent || ''`)
const groups = await evaluate(`[...document.querySelectorAll('.export-preset optgroup')].map((g) => g.label + ':' + g.children.length)`)
check('the Export window lists the presets in groups, yours included', groups.join().includes('Social:3') && groups.join().includes('My presets:1'), groups.join(', '))
check('it starts on the sequence\'s own size', /640×360/.test(await summary()) && (await evaluate(`${rowSel('Shape')} === undefined`)) === true, await summary())
await pick(`document.querySelector('.export-preset')`, 'reels')
await sleep(300)
check('picking Reels shows what it will make', /1080×1920/.test(await summary()) && /-14 LUFS/.test(await summary()), await summary())
const pv = await evaluate(`(() => { const c = document.querySelector('.export-preview'); return c ? { w: c.width, h: c.height } : null })()`)
check('with a small picture of how it will sit in the frame', pv && pv.h === 150 && near(pv.w, 84, 2), JSON.stringify(pv))
check('and a choice of how to fit the other shape', (await evaluate(`${rowSel('Shape')}?.value`)) === 'blur')
await shot('export-window')
await pick(rowSel('Shape'), 'fill')
await pick(rowSel('Quality'), 'best')
await sleep(250)
check('changing a setting shows the preset as changed', (await evaluate(`document.querySelector('.export-preset').selectedOptions[0].textContent`)).includes('(changed)') && /Best quality/.test(await summary()))
await pick(rowSel('Format'), 'wav')
await sleep(250)
check('a sound-only format hides the picture settings', (await evaluate(`${rowSel('Size')} === undefined`)) === true && (await evaluate(`!document.querySelector('.export-preview')`)) === true && /WAV/.test(await summary()))
await pick(rowSel('Format'), 'mp4')
await pick(rowSel('Size'), 'seq')
await sleep(250)
check('the sequence\'s own size needs no fitting', (await evaluate(`${rowSel('Shape')} === undefined`)) === true && /640×360/.test(await summary()))
await pick(rowSel('Size'), '1080x1350')
await sleep(200)
await evaluate(`[...document.querySelectorAll('.modal-foot button')].find((b) => b.textContent.startsWith('Save as my preset')).click()`)
await sleep(200)
await evaluate(`(() => { const el = document.querySelector('.export-save input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'Feed best'); el.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
await sleep(150)
await evaluate(`[...document.querySelectorAll('.export-save button')].find((b) => b.textContent === 'Save').click()`)
await sleep(400)
list = await act('listExportPresets')
const fb = list.find((x) => x.name === 'Feed best')
check('"Save as my preset" keeps the settings under a name', fb && fb.width === 1080 && fb.height === 1350 && fb.quality === 'best' && (await evaluate(`document.querySelector('.export-preset').selectedOptions[0].textContent`)) === 'Feed best')
await evaluate(`[...document.querySelectorAll('.modal-foot button')].find((b) => b.textContent === 'Delete preset').click()`)
await sleep(300)
list = await act('listExportPresets')
check('and "Delete preset" removes it', !list.some((x) => x.name === 'Feed best') && (await evaluate(`document.querySelector('.export-preset').value`)) === 'match')
await evaluate(`document.querySelector('.modal-head .x').click()`)
await act('deleteExportPreset', { name: 'Vertical small' })
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
