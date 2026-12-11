// The graphics card as the maker of an export's video file: the choice in the Export window,
// a real export with the card this computer has (where it has one), the way back to the
// processor when the card gives up, and a computer without such a card. TEST copy (port 3276).
//
// What can only be checked with a real card (the file's picture, its frames, Stop) is passed
// over on a computer without one, and the log says so: the rest still runs everywhere.
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/gpu`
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
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const skip = (label, why) => console.log(`SKIP  ${label}  (${why})`)
const probe = (file) => {
  const j = JSON.parse(spawnSync(FFPROBE, ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }).stdout || '{}')
  const v = (j.streams || []).find((s) => s.codec_type === 'video')
  const a = (j.streams || []).find((s) => s.codec_type === 'audio')
  return { w: v?.width, h: v?.height, vcodec: v?.codec_name, tag: v?.codec_tag_string, by: v?.tags?.encoder || '', pix: v?.pix_fmt, frames: Number(v?.nb_read_frames || 0), acodec: a?.codec_name, dur: Number(j.format?.duration || 0), size: Number(j.format?.size || 0) }
}
// how close two files' pictures are, frame for frame (dB; the higher the closer)
const psnr = (a, b, fps = 30) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]setpts=N/(${fps}*TB)[x];[1:v]setpts=N/(${fps}*TB)[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /PSNR.*average:([0-9.]+|inf)/.exec(r.stderr || '')
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : 0
}
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol
const cards = (mode) => evaluate(`window.api.testCards(${JSON.stringify(mode)}).then(() => 1)`)
const use = (kind, to) => evaluate(`window.api.setExportUse(${JSON.stringify(kind)}, ${JSON.stringify(to)})`)
const openExport = async () => {
  if (await evaluate(`!!document.querySelector('.modal-head .x')`)) await evaluate(`document.querySelector('.modal-head .x').click()`)
  await sleep(150)
  await act('showDialog', 'export')
  await sleep(500)
}
const madeByRows = () => evaluate(`[...document.querySelectorAll('.made-by')].map((r) => ({ kind: r.dataset.kind, label: r.querySelector('span').textContent, value: r.querySelector('select').value, options: [...r.querySelectorAll('option')].map((o) => o.textContent) }))`)
const pick = (selector, value) =>
  evaluate(`(() => { const s = ${selector}; if (!s) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
const formatSelect = `[...document.querySelectorAll('.export-row select')].find((s) => [...s.options].some((o) => o.value === 'prores'))`

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) {
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])
}
for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

try {
  await cards('real')
  await use('h264', null)
  await use('hevc', null)
  await act('newProject')
  await act('importPaths', { paths: [clip] })
  const mid = (await get('/state')).project.media[0].id
  await act('insertFromSource', { mediaId: mid, in: 2, out: 5, at: 0 }) // 3 seconds, 640x360 at 30: 90 frames
  await act('addText', { text: 'CARD', time: 0.5, duration: 2 })

  // ================= a computer without such a card =================
  await cards('none')
  let now = await act('getExportEncoder')
  check('with no card that can do it, the editor says so in words', now.mp4.card === null && now.hevc.card === null && now.mp4.use === 'processor' && /No graphics card/.test(now.text), now.text)
  await openExport()
  check('and the Export window has no "Made by" row: nothing to choose that could not work', (await madeByRows()).length === 0 && (await evaluate(`!!document.querySelector('.export-summary')`)) === true)
  let r = await act('exportTo', { path: `${OUT}/none.mp4`, encoder: 'gpu' })
  let f = probe(r.outputPath)
  check('asked for the card all the same, the processor makes the file and the result says so', r.madeBy === 'processor' && !r.note && f.vcodec === 'h264' && f.frames === 90 && /libx264/.test(f.by), `${r.madeBy}, ${f.frames} frames, ${f.by}`)

  // ================= a card that passes for working and then fails =================
  await cards('broken')
  now = await act('getExportEncoder')
  check('a test copy starts on the processor (so every suite measures the same thing on every computer)', now.mp4.card === 'Test card' && now.mp4.use === 'processor' && now.hevc.card === null, now.text)
  await openExport()
  let rows = await madeByRows()
  check('with a card, the Export window has the row "Made by": graphics card or processor, each with what it costs', rows.length === 1 && rows[0].kind === 'h264' && rows[0].label === 'Made by' && rows[0].value === 'cpu' && /Graphics card \(Test card\): faster, a larger file/.test(rows[0].options[0]) && /Processor: slower, the smallest file/.test(rows[0].options[1]), JSON.stringify(rows))
  await pick(`document.querySelector('.made-by select')`, 'gpu')
  await sleep(300)
  now = await act('getExportEncoder')
  rows = await madeByRows()
  check('choosing the graphics card there is kept by the editor', now.mp4.use === 'graphics card' && rows[0]?.value === 'gpu' && (await evaluate(`window.api.exportCards().then((s) => s.use.h264)`)) === 'gpu')
  await pick(formatSelect, 'prores')
  await sleep(300)
  const proresRows = await madeByRows()
  await pick(formatSelect, 'hevc')
  await sleep(300)
  const hevcRows = await madeByRows()
  await pick(formatSelect, 'mp4')
  await sleep(300)
  check('ProRes has no such row (always the processor), nor has H.265 when the card cannot make that', proresRows.length === 0 && hevcRows.length === 0 && (await madeByRows()).length === 1)
  // one export where the card gives up: the processor takes over, and it is said
  r = await act('exportTo', { path: `${OUT}/broken.mp4` })
  f = probe(r.outputPath)
  check('when the card cannot finish, the same export is made by the processor, and the result says why', r.madeBy === 'processor' && /could not finish this export, so the processor made the file/.test(r.note || '') && f.vcodec === 'h264' && f.frames === 90 && near(f.dur, 3, 0.1) && f.acodec === 'aac' && /libx264/.test(f.by), (r.note || '').split(' The card')[0])
  // the same through "Several at once"
  fs.mkdirSync(`${OUT}/proj`, { recursive: true })
  await act('saveTo', `${OUT}/proj/Card test.vedit`)
  await evaluate(`(localStorage.setItem('vedit-export-batch', JSON.stringify(['review'])), localStorage.setItem('vedit-export-mode', 'many'), 1)`)
  await openExport()
  const batchRows = await madeByRows()
  await evaluate(`document.querySelector('.modal-foot .primary').click()`)
  let line = ''
  for (let i = 0; i < 80; i++) {
    await sleep(500)
    line = await evaluate(`[...document.querySelectorAll('.batch-file')].map((e) => e.innerText.replace(/\\n/g, ' ')).join(' | ')`)
    if (/✓/.test(line)) break
  }
  check('"Several at once" has the row too, and its list says when the processor had to take over', batchRows.length === 1 && /made by the processor: the graphics card could not finish it/.test(line) && fs.existsSync(`${OUT}/proj/Exports/Card test - Review.mp4`), line)
  await evaluate(`(localStorage.removeItem('vedit-export-batch'), localStorage.removeItem('vedit-export-mode'), 1)`)
  await evaluate(`document.querySelector('.modal-head .x')?.click()`)
  await use('h264', null)
  r = await act('setExportEncoder', { use: 'gpu' })
  const setOn = r.mp4.use
  r = await act('setExportEncoder', { use: 'cpu', format: 'hevc' })
  let refused = ''
  await act('setExportEncoder', { use: 'fast' }).catch((e) => (refused = String(e.message)))
  check('setExportEncoder sets it per kind of file, and refuses a word it does not know', setOn === 'graphics card' && r.mp4.use === 'graphics card' && r.hevc.use === 'processor' && /"gpu" \(the graphics card\) or "cpu"/.test(refused), refused)
  await use('h264', null)
  await use('hevc', null)

  // ================= the card this computer really has =================
  await cards('real')
  now = await act('getExportEncoder', { again: true })
  console.log(`      this computer: ${now.text}`)
  if (!now.mp4.card) {
    skip('a real export by the graphics card: its frames, picture, sound, Stop', 'no graphics card on this computer can make H.264')
  } else {
    const t0 = Date.now()
    const cpu = await act('exportTo', { path: `${OUT}/cpu.mp4`, encoder: 'cpu' })
    const t1 = Date.now()
    const gpu = await act('exportTo', { path: `${OUT}/gpu.mp4`, encoder: 'gpu' })
    const t2 = Date.now()
    const c = probe(cpu.outputPath)
    const g = probe(gpu.outputPath)
    const said = await evaluate(`document.querySelector('.statusbar')?.textContent || ''`)
    check('the status line says who made it once it is done (it does not stay on "Exporting")', /Exported "gpu\.mp4" with the graphics card \(/.test(said), said.slice(0, 90))
    check('the graphics card makes the MP4, and the result names it', gpu.madeBy === `graphics card (${now.mp4.card})` && !gpu.note && g.vcodec === 'h264' && /nvenc|amf|qsv/.test(g.by) && cpu.madeBy === 'processor' && /libx264/.test(c.by), `${gpu.madeBy}: ${g.by} (${t2 - t1} ms; the processor ${t1 - t0} ms)`)
    check('the same frames, size, length and sound as the processor\'s file', g.frames === 90 && c.frames === 90 && g.w === 640 && g.h === 360 && near(g.dur, c.dur, 0.05) && g.acodec === 'aac' && g.pix === 'yuv420p', `${g.frames} frames, ${g.w}x${g.h}, ${g.dur.toFixed(2)} s, ${Math.round(g.size / 1024)} KB against ${Math.round(c.size / 1024)} KB`)
    const same = psnr(gpu.outputPath, cpu.outputPath)
    check('and the same picture, frame for frame (title included)', same > 36, `${same.toFixed(1)} dB between the two files`)
    // a marked range, another size and a loudness: everything before the last step is unchanged
    await act('setRange', { in: 1, out: 2 })
    r = await act('exportTo', { path: `${OUT}/gpu-reels.mp4`, range: 'inout', preset: 'Reels', encoder: 'gpu' })
    f = probe(r.outputPath)
    check('In to Out as a Reel, brought to a loudness: the card makes that too', /graphics card/.test(r.madeBy || '') && f.w === 1080 && f.h === 1920 && f.frames === 30 && !!r.loudness && /nvenc|amf|qsv/.test(f.by), `${f.w}x${f.h}, ${f.frames} frames, loudness gain ${r.loudness?.gain?.toFixed(1)} dB`)
    await act('setRange', { in: null, out: null })
    // the owner's setting decides when an export does not say
    await use('h264', 'gpu')
    r = await act('exportTo', { path: `${OUT}/gpu-set.mp4` })
    const bySetting = r.madeBy
    await use('h264', 'cpu')
    r = await act('exportTo', { path: `${OUT}/cpu-set.mp4` })
    check('an export that does not say who makes it follows the owner\'s setting', /graphics card/.test(bySetting || '') && r.madeBy === 'processor', `${bySetting} / ${r.madeBy}`)
    await use('h264', null)
    // ProRes is the processor's whatever was asked
    r = await act('exportTo', { path: `${OUT}/master.mov`, preset: 'Master', encoder: 'gpu' })
    f = probe(r.outputPath)
    check('ProRes stays with the processor even when the card is asked for', r.madeBy === 'processor' && f.vcodec === 'prores' && f.frames === 90, `${f.vcodec}, ${r.madeBy}`)
    // a sequence inside another: its own file (with a see-through channel) is the processor's, the outer file the card's
    await act('newSequence', { name: 'Lower third' })
    await act('addText', { text: 'INSIDE', time: 0, duration: 3 })
    const outer = JSON.stringify(await act('listSequences')).match(/"name":"([^"]+)"/g).map((x) => x.slice(8, -1)).find((x) => x !== 'Lower third')
    await act('openSequence', { name: outer })
    await act('nestSequence', { sequence: 'Lower third', time: 0 })
    const nestCpu = await act('exportTo', { path: `${OUT}/nest-cpu.mp4`, encoder: 'cpu' })
    const nestGpu = await act('exportTo', { path: `${OUT}/nest-gpu.mp4`, encoder: 'gpu' })
    const nestSame = psnr(nestGpu.outputPath, nestCpu.outputPath)
    const far = psnr(nestGpu.outputPath, gpu.outputPath)
    check('with a sequence laid over the footage, the card\'s file shows what the processor\'s shows', /graphics card/.test(nestGpu.madeBy || '') && nestSame > 36 && far < nestSame - 3, `${nestSame.toFixed(1)} dB between the two; ${far.toFixed(1)} dB against the file without the sequence`)
    // Stop while the card is at work: the export ends, and the processor does NOT start it again
    await act('undo')
    const big = act('exportTo', { path: `${OUT}/stopped.mp4`, preset: 'YouTube 4K', encoder: 'gpu' }).then(
      (x) => ({ ok: true, x }),
      (e) => ({ ok: false, e: String(e.message) })
    )
    await sleep(700)
    const tStop = Date.now()
    await evaluate(`(window.api.cancelExport(), 1)`)
    const ended = await big
    const took = Date.now() - tStop
    await sleep(1200)
    const again = await evaluate(`window.__vedit ? 1 : 0`)
    if (ended.ok) skip('Stop during an export by the card', 'the export was finished before Stop arrived')
    else check('Stop ends an export by the card, and the processor does not start it again', /Export canceled/.test(ended.e) && took < 4000 && again === 1 && !/could not finish/.test(ended.e), `it ended with "Export canceled." after ${took} ms`)
    r = await act('exportTo', { path: `${OUT}/after-stop.mp4`, encoder: 'gpu' })
    check('and the next export works', probe(r.outputPath).frames === 90 && /graphics card/.test(r.madeBy || ''))
  }
  if (!now.hevc.card) {
    skip('H.265 by the graphics card', 'no graphics card on this computer can make H.265')
  } else {
    const hc = await act('exportTo', { path: `${OUT}/hevc-cpu.mp4`, format: 'hevc', encoder: 'cpu' })
    const hg = await act('exportTo', { path: `${OUT}/hevc-gpu.mp4`, format: 'hevc', encoder: 'gpu' })
    const a = probe(hc.outputPath)
    const b = probe(hg.outputPath)
    const same = psnr(hg.outputPath, hc.outputPath)
    check('H.265 by the card: the same frames and picture, and the tag Apple players need', /graphics card/.test(hg.madeBy || '') && b.vcodec === 'hevc' && b.tag === 'hvc1' && a.tag === 'hvc1' && b.frames === a.frames && b.frames > 80 && same > 36 && /nvenc|amf|qsv/.test(b.by), `${b.by}, ${b.tag}, ${b.frames} frames, ${same.toFixed(1)} dB between the two, ${Math.round(b.size / 1024)} KB against ${Math.round(a.size / 1024)} KB`)
    await openExport()
    await pick(formatSelect, 'hevc')
    await sleep(300)
    rows = await madeByRows()
    await pick(formatSelect, 'mp4')
    await evaluate(`document.querySelector('.modal-head .x')?.click()`)
    check('H.265 has a "Made by" of its own, kept apart from H.264\'s', rows.length === 1 && rows[0].kind === 'hevc', JSON.stringify(rows.map((x) => [x.kind, x.value])))
  }
} finally {
  // leave the test copy as every other suite expects it
  await cards('real').catch(() => {})
  await use('h264', null).catch(() => {})
  await use('hevc', null).catch(() => {})
  await evaluate(`(localStorage.removeItem('vedit-export-batch'), localStorage.removeItem('vedit-export-mode'), localStorage.removeItem('vedit-export-last'), document.querySelector('.modal-head .x')?.click(), 1)`).catch(() => {})
  await act('newProject').catch(() => {})
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
