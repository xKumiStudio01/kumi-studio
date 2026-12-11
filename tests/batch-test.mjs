// Exporting several presets at once: file names, numbering and replacing, a failure or a stop in
// the middle, and the "Several at once" side of the Export window. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/batch`
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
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
const probe = (file) => {
  const j = JSON.parse(spawnSync(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }).stdout || '{}')
  const v = (j.streams || []).find((s) => s.codec_type === 'video')
  const a = (j.streams || []).find((s) => s.codec_type === 'audio')
  return { w: v?.width, h: v?.height, vcodec: v?.codec_name, acodec: a?.codec_name, dur: Number(j.format?.duration || 0) }
}
const names = (dir) => fs.readdirSync(dir).filter((f) => fs.statSync(`${dir}/${f}`).isFile()).sort()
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
await act('insertFromSource', { mediaId: mid, in: 2, out: 4, at: 0 }) // 2 seconds, 640x360
await act('addText', { text: 'BATCH', time: 0, duration: 2 })

// ---- one call, several files ----
const A = `${OUT}/a`
let r = await act('exportBatch', { folder: A, presets: ['Reels', 'feed', 'YouTube 1080p', 'wav'], name: 'My video' })
check('one call makes a file for every preset, in a folder that did not exist yet', r.done === 4 && r.failed === 0 && !r.canceled && names(A).join('|') === 'My video - Feed 4x5.mp4|My video - Reels.mp4|My video - YouTube 1080p.mp4|My video.wav', names(A).join(', '))
const sizes = Object.fromEntries(names(A).map((f) => [f, probe(`${A}/${f}`)]))
check('each one is what its preset says', sizes['My video - Reels.mp4'].w === 1080 && sizes['My video - Reels.mp4'].h === 1920 && sizes['My video - Feed 4x5.mp4'].h === 1350 && sizes['My video - YouTube 1080p.mp4'].w === 1920 && sizes['My video.wav'].acodec === 'pcm_s16le' && sizes['My video.wav'].w === undefined && near(sizes['My video - Reels.mp4'].dur, 2, 0.1))
check('the result lists every file with what it is', r.files.length === 4 && r.files.every((f) => f.state === 'done' && fs.existsSync(f.file)) && r.files[0].what === '1080×1920 MP4' && r.files[3].what === 'WAV' && r.files[0].loudness)

// ---- names that are taken ----
const before = fs.statSync(`${A}/My video - Reels.mp4`).mtimeMs
r = await act('exportBatch', { folder: A, presets: ['Reels', 'wav'], name: 'My video' })
check('a name that is taken gets a number: the old file is kept', names(A).includes('My video - Reels (2).mp4') && names(A).includes('My video (2).wav') && fs.statSync(`${A}/My video - Reels.mp4`).mtimeMs === before && names(A).length === 6, names(A).join(', '))
await sleep(1100)
r = await act('exportBatch', { folder: A, presets: ['Reels'], name: 'My video', replace: true })
check('with replace, the file is written over', names(A).length === 6 && fs.statSync(`${A}/My video - Reels.mp4`).mtimeMs > before && r.files[0].replaces === true)
r = await act('exportBatch', { folder: `${OUT}/b`, presets: ['match', 'mp3', 'reels', 'Reels'] })
check('the sequence\'s own size and a sound file carry just the name; a preset listed twice makes one file', r.done === 3 && names(`${OUT}/b`).join('|') === 'Untitled - Reels.mp4|Untitled.mp3|Untitled.mp4', names(`${OUT}/b`).join(', '))
await act('saveExportPreset', { name: 'Vertical small', width: 360, height: 640, fit: 'fill', quality: 'small' })
r = await act('exportBatch', { folder: `${OUT}/c`, presets: ['Vertical small', 'square'], name: 'Clip', range: { start: 0.5, end: 1.5 } })
const c1 = probe(`${OUT}/c/Clip - Vertical small.mp4`)
check('your own presets go in a batch too, and a range applies to all of them', r.done === 2 && c1.w === 360 && c1.h === 640 && near(c1.dur, 1, 0.1) && near(probe(`${OUT}/c/Clip - Square.mp4`).dur, 1, 0.1), names(`${OUT}/c`).join(', '))

// ---- mistakes and trouble ----
let msg = ''
try { await act('exportBatch', { folder: `${OUT}/d`, presets: ['Reels', 'Betamax'] }) } catch (e) { msg = String(e.message) }
check('a preset that does not exist stops it before anything is made', /No export preset called "Betamax"/.test(msg) && !fs.existsSync(`${OUT}/d`))
msg = ''
try { await act('exportBatch', { folder: '', presets: ['Reels'] }) } catch (e) { msg = String(e.message) }
check('and so does a missing folder', /Choose a folder/.test(msg))
// one file cannot be written (a folder sits where it should go): the others are still made
fs.mkdirSync(`${OUT}/e/Jam - Reels.mp4`, { recursive: true })
r = await act('exportBatch', { folder: `${OUT}/e`, presets: ['Reels', 'square', 'wav'], name: 'Jam', replace: true })
check('one that fails does not stop the others', r.done === 2 && r.failed === 1 && r.files[0].state === 'failed' && !!r.files[0].error && r.files[1].state === 'done' && fs.existsSync(`${OUT}/e/Jam - Square.mp4`) && fs.existsSync(`${OUT}/e/Jam.wav`), `${r.done} done, ${r.failed} failed: ${String(r.files[0].error).slice(0, 60)}`)
// stopping in the middle: a long one first, stopped; the rest is not made
await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 }) // the whole 20 seconds
const running = act('exportBatch', { folder: `${OUT}/f`, presets: ['YouTube 4K', 'Reels', 'wav'], name: 'Long' })
await sleep(1500)
await evaluate(`(window.api.cancelExport(), 1)`)
r = await running
check('Stop ends the file being made and skips the rest', r.canceled === true && r.done === 0 && r.files.every((f) => f.state === 'canceled') && !fs.existsSync(`${OUT}/f/Long - Reels.mp4`), r.files.map((f) => f.state).join(', '))

// ---- the Export window ----
await act('newProject')
await act('importPaths', { paths: [clip] })
const m2 = (await get('/state')).project.media[0].id
await act('insertFromSource', { mediaId: m2, in: 2, out: 4, at: 0 })
fs.mkdirSync(`${OUT}/proj`, { recursive: true })
await act('saveTo', `${OUT}/proj/Window test.vedit`)
await evaluate(`(localStorage.removeItem('vedit-export-mode'), localStorage.removeItem('vedit-export-batch'), localStorage.removeItem('vedit-export-last'), 1)`)
await act('showDialog', 'export')
await sleep(400)
check('the Export window opens on one file, as before', (await evaluate(`!!document.querySelector('.export-preset') && document.querySelector('.export-mode button.on').textContent`)) === 'One file')
await evaluate(`[...document.querySelectorAll('.export-mode button')].find((b) => b.textContent === 'Several at once').click()`)
await sleep(500)
const ticked = await evaluate(`[...document.querySelectorAll('.batch-pick')].filter((l) => l.querySelector('input').checked).map((l) => l.querySelector('.batch-name').textContent)`)
check('"Several at once" starts with the usual three ticked', ticked.length === 3 && ticked.join().includes('Reels') && ticked.join().includes('feed') && ticked.join().includes('YouTube 1080p'), ticked.join(' | '))
const folder = await evaluate(`document.querySelector('.batch-folder').value`)
check('the folder starts as Exports next to the project', /proj[\\/]Exports$/.test(folder), folder)
let files = await evaluate(`[...document.querySelectorAll('.batch-file .batch-fname')].map((e) => e.textContent)`)
check('it shows the files it will make before you start', files.join('|') === 'Window test - Reels.mp4|Window test - Feed 4x5.mp4|Window test - YouTube 1080p.mp4', files.join(', '))
await evaluate(`[...document.querySelectorAll('.batch-pick')].find((l) => l.textContent.includes('Sound only (WAV)')).querySelector('input').click()`)
await evaluate(`[...document.querySelectorAll('.batch-pick')].find((l) => l.textContent.includes('feed')).querySelector('input').click()`)
await sleep(400)
files = await evaluate(`[...document.querySelectorAll('.batch-file .batch-fname')].map((e) => e.textContent)`)
const button = () => evaluate(`document.querySelector('.modal-foot .primary')?.textContent || ''`)
check('ticking and unticking changes the list and the button', files.join('|') === 'Window test - Reels.mp4|Window test - YouTube 1080p.mp4|Window test.wav' && (await button()) === 'Export 3 files', `${files.join(', ')} · ${await button()}`)
await shot('export-batch')
await evaluate(`document.querySelector('.modal-foot .primary').click()`)
let text = ''
for (let i = 0; i < 120; i++) {
  await sleep(500)
  text = await evaluate(`document.querySelector('.modal-body').innerText`)
  if (/of 3 files exported/.test(text)) break
}
const made = names(`${OUT}/proj/Exports`)
check('Export makes them one after the other and says so', /3 of 3 files exported/.test(text) && made.join('|') === 'Window test - Reels.mp4|Window test - YouTube 1080p.mp4|Window test.wav', made.join(', '))
check('each finished file has a Show button', (await evaluate(`document.querySelectorAll('.batch-file.done .chip').length`)) === 3)
await shot('export-batch-done')
// tick something again: back to the plan, where the names that are now taken get a number
await evaluate(`[...document.querySelectorAll('.batch-pick')].find((l) => l.textContent.includes('Square')).querySelector('input').click()`)
await sleep(500)
files = await evaluate(`[...document.querySelectorAll('.batch-file .batch-fname')].map((e) => e.textContent)`)
check('a second round would not write over the first', files.includes('Window test - Reels (2).mp4') && files.includes('Window test - Square.mp4'), files.join(', '))
await evaluate(`document.querySelector('.batch-replace input').click()`)
await sleep(500)
const rows = await evaluate(`[...document.querySelectorAll('.batch-file')].map((e) => e.innerText.replace(/\\n/g, ' '))`)
check('unless "Replace" is ticked, and then it says which files it will replace', rows.some((x) => x.includes('Window test - Reels.mp4') && x.includes('replaces the file that is there')) && rows.some((x) => x.includes('Window test - Square.mp4') && !x.includes('replaces')), rows.join(' / '))
await evaluate(`[...document.querySelectorAll('.export-mode button')].find((b) => b.textContent === 'One file').click()`)
await sleep(300)
check('"One file" is still there as it was', (await evaluate(`!!document.querySelector('.export-preset') && !!document.querySelector('.export-summary')`)) === true)
await evaluate(`document.querySelector('.modal-head .x').click()`)
await evaluate(`(localStorage.removeItem('vedit-export-mode'), localStorage.removeItem('vedit-export-batch'), 1)`)
await act('deleteExportPreset', { name: 'Vertical small' })
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
