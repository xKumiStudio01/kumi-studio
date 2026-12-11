// Playing a clip backwards ("Play backwards" in the Clip tab's Speed section). A made-up clip in
// which two grey patches number every frame, and whose sound climbs in pitch, is reversed. What is
// checked: WHICH FRAME of the file shows at every moment (in the preview and, frame by frame, in
// the export: the two must agree), the sound (the export turned round again is the sound of the
// forward clip), speed and a speed ramp on top, trims and splits, a freeze frame taken from a
// reversed clip, a clip longer than one "piece" of the backwards copy, a file at 29.97 frames a
// second, a 10-bit file (the export's copy keeps its depth), what is refused, captions, and the
// timeline file for another editor. TEST copy (port 3276).
import { ROOT, FFMPEG, FFPROBE } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'reverse']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/reverse`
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
const input = (events) => post('/input', { events })
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 160 }])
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

// ---------- the clip ----------
// Moving test bars. Two grey patches number the frame: the left one counts 0..29 (8 steps of grey
// each), the right one counts the thirties (16 steps each). The sound is a tone that climbs, so
// it is a different sound backwards, and one sample out of place shows.
const W = 640
const H = 360
const A = [40, 40] // a point inside the left patch
const B = [104, 40] // ... and inside the right one
const frameOf = (a, b) => Math.round((b - 8) / 16) * 30 + Math.round((a - 8) / 8)
const TONE = '0.4*sin(2*PI*(300+60*t)*t)'
const makeClip = (file, rate, seconds, video = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', '30', '-pix_fmt', 'yuv420p']) =>
  execFileSync(FFMPEG, [
    '-y', '-v', 'error',
    '-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=${rate}`,
    '-f', 'lavfi', '-i', `nullsrc=s=48x48:r=${rate},format=gray,geq=lum='8+mod(N,30)*8'`,
    '-f', 'lavfi', '-i', `nullsrc=s=48x48:r=${rate},format=gray,geq=lum='8+floor(N/30)*16'`,
    '-f', 'lavfi', '-i', `aevalsrc=${TONE}|${TONE}:s=48000:d=${seconds}`,
    '-filter_complex', '[0:v][1:v]overlay=16:16[a];[a][2:v]overlay=80:16[v]',
    '-map', '[v]', '-map', '3:a', '-t', String(seconds), ...video, '-c:a', 'aac', '-b:a', '256k', file
  ])
const FPS = 30
const master = `${OUT}/numbered-30.mp4`
if (!fs.existsSync(master)) makeClip(master, '30', 12)
const ntsc = `${OUT}/numbered-2997.mp4`
if (!fs.existsSync(ntsc)) makeClip(ntsc, '30000/1001', 5)
const deep = `${OUT}/numbered-10bit.mp4`
if (!fs.existsSync(deep)) makeClip(deep, '30', 4, ['-c:v', 'libx265', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-tag:v', 'hvc1', '-x265-params', 'log-level=error'])
// (every run works on copies with names of its own, so the backwards copies are really made and not found ready)
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
const clipFile = `${dir}/numbered.mp4`
fs.copyFileSync(master, clipFile)
const ntscFile = `${dir}/numbered-2997.mp4`
fs.copyFileSync(ntsc, ntscFile)
const deepFile = `${dir}/numbered-10bit.mp4`
fs.copyFileSync(deep, deepFile)

// which frame of the file every frame of an exported video shows (one pass over the file)
const framesOf = (file) => {
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `crop=96:8:${A[0] - 4}:${A[1] - 4}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 }).stdout
  const out = []
  for (let o = 0; o + 768 <= raw.length; o += 768) out.push(frameOf(raw[o + 4 * 96 + 4], raw[o + 4 * 96 + 4 + (B[0] - A[0])]))
  return out
}
// ... and which one the program monitor shows at timeline time t
const previewFrame = async (t) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  // (a copy of the picture is read, never the program canvas itself)
  const [a, b] = await evaluate(`(() => { const src = document.querySelector('.viewer.program .viewer-stage canvas'); const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d'); x.drawImage(src, 0, 0); return [x.getImageData(${A[0]}, ${A[1]}, 1, 1).data[0], x.getImageData(${B[0]}, ${B[1]}, 1, 1).data[0]] })()`)
  return frameOf(a, b)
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
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]scale=${W}:${H},format=rgb24[x];[1:v]scale=${W}:${H},format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
// the sound of a file as numbers (one channel)
const soundOf = (file) => {
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 28 }).stdout
  return new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2))
}
// how far two sounds are apart, in dB under the first one's own level (a large number = the same sound)
const apart = (x, y, from, to) => {
  let sig = 0
  let dif = 0
  for (let i = from; i < to; i++) {
    sig += x[i] * x[i]
    dif += (x[i] - y[i]) * (x[i] - y[i])
  }
  return 10 * Math.log10(sig / Math.max(1, dif))
}

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
let exports = 0
const exportNow = async (extra = {}) => (await act('exportTo', { path: `${dir}/export-${exports++}.${extra.preset === 'wav' ? 'wav' : 'mp4'}`, ...extra })).outputPath
const players = async () => (await act('getPlayers')).players
// wait until the backwards copies of these clips are made, and the monitor plays them
const untilBack = async (ids, ms = 120000) => {
  const end = Date.now() + ms
  let st = null
  while (Date.now() < end) {
    st = await act('reverseStatus', { ids })
    if (st.clips.length && st.clips.every((c) => c.status !== 'working')) break
    await sleep(300)
  }
  for (let i = 0; i < 50 && st?.ready; i++) {
    await act('seek', (await act('getPlayers')).playhead)
    const mine = (await players()).filter((x) => ids.includes(x.key))
    if (mine.length && mine.every((x) => x.back && x.ready >= 2)) break
    await sleep(200)
  }
  return st
}
const all = (list, want) => list.length === want.length && list.every((v, i) => v === want[i])
const firstBad = (list, want) => {
  const i = list.findIndex((v, k) => v !== want[k])
  return i < 0 ? (list.length === want.length ? '' : `${list.length} frames, ${want.length} expected`) : `frame ${i}: ${list[i]}, expected ${want[i]} (${list.length} frames)`
}
const span = (n, f) => Array.from({ length: n }, (_, i) => f(i))

try {
  // ================= the clip as it is: frames 120 to 209 of the file =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [clipFile] })
  let p = await state()
  const mediaId = p.media[0].id
  // how long the file's mirror is: a whole number of its frames (the sound of a file often runs on a little after its picture)
  const M = Math.ceil(p.media[0].duration * FPS - 1e-3) / FPS
  await act('insertFromSource', { mediaId, in: 4, out: 7, at: 0 })
  p = await state()
  const tracks = new Map(p.tracks.map((t) => [t.id, t.kind]))
  let pic = p.clips.find((c) => tracks.get(c.trackId) === 'video')
  let snd = p.clips.find((c) => tracks.get(c.trackId) === 'audio')
  check('a piece of the clip is on the timeline, picture and sound linked', !!pic && !!snd && pic.linkId === snd.linkId && Math.abs(pic.in - 4) < 1e-6 && Math.abs(pic.duration - 3) < 1e-6)
  const forward = await exportNow()
  let got = framesOf(forward)
  check('forwards, the export shows frames 120 to 209 of the file', all(got, span(90, (n) => 120 + n)), firstBad(got, span(90, (n) => 120 + n)))
  check('... and so does the preview', (await previewFrame(0)) === 120 && (await previewFrame(1)) === 150 && (await previewFrame(89 / 30)) === 209)
  const plainMatch = psnr(await previewFile(1.4, 'plain-pv'), frameFile(forward, 42, 'plain-ex'))
  const forwardSound = soundOf(await exportNow({ preset: 'wav' }))

  // ================= backwards =================
  let r = await act('setReverse', { ids: [pic.id] })
  p = await state()
  pic = p.clips.find((c) => c.id === pic.id)
  snd = p.clips.find((c) => c.id === snd.id)
  check('Play backwards turns the picture and its own sound round, in one step', r.clips === 2 && r.on === true && pic.reverse === true && snd.reverse === true, JSON.stringify(r))
  check('the clip keeps its place and its length; its In point now counts from the end of the file', pic.start === 0 && Math.abs(pic.duration - 3) < 1e-6 && Math.abs(pic.in - (M - 7)) < 1e-5 && Math.abs(snd.in - (M - 7)) < 1e-5, `in ${pic.in}, the file's mirror is ${M} s`)
  await act('undo')
  p = await state()
  check('one undo takes it off again', !p.clips.some((c) => c.reverse) && Math.abs(p.clips.find((c) => c.id === pic.id).in - 4) < 1e-6)
  await act('redo')
  let st = await untilBack([pic.id, snd.id])
  check('the backwards copies are made (picture and sound)', st?.ready === true && st.clips.length === 2, JSON.stringify(st))
  const want = span(90, (n) => 209 - n)
  const seen = []
  for (const n of [0, 1, 2, 29, 30, 45, 59, 60, 88, 89]) seen.push([n, await previewFrame(n / FPS)])
  check('the preview shows the same stretch from its end to its start', seen.every(([n, f]) => f === 209 - n), seen.filter(([n, f]) => f !== 209 - n).map(([n, f]) => `frame ${n}: ${f}`).join(', '))
  const pl = await players()
  check('both players play backwards copies', pl.find((x) => x.key === pic.id)?.back === true && pl.find((x) => x.key === snd.id)?.back === true, JSON.stringify(pl.map((x) => [x.key === pic.id ? 'picture' : 'sound', x.back])))
  const backward = await exportNow()
  got = framesOf(backward)
  check('the export shows frame 209 down to frame 120, every one once', all(got, want), firstBad(got, want))
  const backMatch = psnr(await previewFile(1.4, 'back-pv'), frameFile(backward, 42, 'back-ex'))
  check('preview and export match as closely as for a clip that plays forwards', backMatch > plainMatch - 3, `${backMatch.toFixed(1)} dB (forwards ${plainMatch.toFixed(1)} dB)`)
  // the sound: turned round again, the export is the sound of the forward clip
  const backSound = soundOf(await exportNow({ preset: 'wav' }))
  const turned = Int16Array.from(backSound).reverse()
  const N = Math.min(forwardSound.length, backSound.length)
  const same = apart(forwardSound, turned, 4800, N - 4800)
  const different = apart(forwardSound, backSound, 4800, N - 4800)
  check('the sound is the same stretch, backwards, to the sample', Math.abs(forwardSound.length - backSound.length) < 100 && same > 30 && different < 6, `turned round again: ${same.toFixed(1)} dB apart; as exported: ${different.toFixed(1)} dB`)
  await shot('reverse-timeline')
  const labels = await evaluate(`[...document.querySelectorAll('.clip')].map((e) => e.textContent).filter((t) => /backwards/.test(t)).length`)
  check('both clips say so on the timeline', labels === 2, `${labels} clips marked`)

  // ---- the Clip tab ----
  await act('select', [pic.id])
  await evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Clip').click(), 1)`)
  await sleep(300)
  let ui = await evaluate(`(() => { const t = document.querySelector('.reverse-tick'); const l = document.querySelector('.reverse-line'); return { tick: !!t, on: !!t?.checked, line: l ? l.textContent : '' } })()`)
  check('the Speed section has the tick, and says that the clip plays backwards', ui.tick && ui.on && /Plays backwards/.test(ui.line), JSON.stringify(ui))
  await evaluate(`(document.querySelector('.reverse-tick').click(), 1)`)
  await sleep(300)
  p = await state()
  check('unticking it plays the clip forwards again, over the same stretch', !p.clips.some((c) => c.reverse) && Math.abs(p.clips.find((c) => c.id === pic.id).in - 4) < 1e-6)
  await evaluate(`(document.querySelector('.reverse-tick').click(), 1)`)
  await sleep(300)
  await untilBack([pic.id, snd.id])
  await shot('reverse-clip-tab')

  // ================= trims, a split, a freeze frame =================
  await act('trimClip', { id: pic.id, edge: 'start', by: 1 })
  await untilBack([pic.id, snd.id])
  p = await state()
  pic = p.clips.find((c) => c.id === pic.id)
  check('trimming its start takes away what it showed first (the END of the stretch)', Math.abs(pic.duration - 2) < 1e-6 && (await previewFrame(pic.start)) === 179 && (await previewFrame(pic.start + 59 / 30)) === 120, `in ${pic.in}, first ${await previewFrame(pic.start)}`)
  await act('undo')
  await untilBack([pic.id, snd.id])
  await act('seek', 1)
  await act('select', [pic.id])
  await act('split')
  p = await state()
  const halves = p.clips.filter((c) => tracks.get(c.trackId) === 'video').sort((a, b) => a.start - b.start)
  check('a split leaves two clips that both play backwards', halves.length === 2 && halves.every((c) => c.reverse), JSON.stringify(halves.map((c) => [c.start, c.in, c.reverse])))
  await untilBack(p.clips.map((c) => c.id))
  got = framesOf(await exportNow())
  check('... and the export is what it was before the split', all(got, want), firstBad(got, want))
  // a freeze frame at 1 s: the frame showing there (179) is held for a second, then the clip goes on
  await act('freezeFrame', { at: 1, id: halves[1].id, duration: 1 })
  p = await state()
  const still = p.clips.find((c) => c.freeze)
  await untilBack(p.clips.filter((c) => c.reverse).map((c) => c.id))
  got = framesOf(await exportNow())
  check('a freeze frame taken from a reversed clip holds the frame that was showing', !!still && !still.reverse && all(got.slice(28, 62), [...span(2, (n) => 181 - n), ...span(30, () => 179), 179, 178]) && (await previewFrame(1.5)) === 179, `frames 28-61: ${got.slice(28, 62).join(' ')}`)

  // ================= a cross dissolve out of a reversed clip =================
  // (during the dissolve the reversed clip plays on past its end: further BACK into its file)
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [clipFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 4, out: 7, at: 0 })
  await act('insertFromSource', { mediaId: p.media[0].id, in: 8, out: 10, at: 3 })
  p = await state()
  const xk = new Map(p.tracks.map((t) => [t.id, t.kind]))
  const xa = p.clips.find((c) => xk.get(c.trackId) === 'video' && c.start === 0)
  const xb = p.clips.find((c) => xk.get(c.trackId) === 'video' && c.start === 3)
  await act('setReverse', { ids: [xa.id] })
  await act('setDissolve', { ids: [xb.id], duration: 1 })
  p = await state()
  await untilBack(p.clips.filter((c) => c.reverse).map((c) => c.id))
  const mixed = await exportNow()
  got = framesOf(mixed)
  const inMix = [psnr(await previewFile(3.0, 'mix-pv-a'), frameFile(mixed, 90, 'mix-ex-a')), psnr(await previewFile(3.2, 'mix-pv-b'), frameFile(mixed, 96, 'mix-ex-b'))]
  check('a cross dissolve out of a reversed clip: preview and export agree in the middle of it', p.clips.find((c) => c.id === xb.id).dissolve > 0 && got.length === 150 && got[30] === 179 && Math.min(...inMix) > plainMatch - 3, `${inMix.map((x) => x.toFixed(1)).join(' / ')} dB (a plain clip: ${plainMatch.toFixed(1)} dB)`)

  // ---- several clips selected: the switch goes by the whole selection ----
  // (one of the two already plays backwards: the switch turns ALL of them, and the next press turns all back)
  await act('select', [xa.id, xb.id])
  r = await act('setReverse', {})
  p = await state()
  const allOn = p.clips.length === 4 && p.clips.every((c) => c.reverse)
  const turned4 = r.clips === 4 && r.on === true
  r = await act('setReverse', {})
  p = await state()
  const allOff = p.clips.every((c) => !c.reverse) && Math.abs(p.clips.find((c) => c.id === xb.id).in - 8) < 1e-6 && Math.abs(p.clips.find((c) => c.id === xa.id).in - 4) < 1e-6
  check('two clips selected, one already backwards: the switch turns them all, and again turns them all back', allOn && turned4 && r.on === false && allOff, `all on: ${allOn}, all back on the same footage: ${allOff}`)
  await act('select', [xa.id, xb.id])
  await evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Clip').click(), 1)`)
  await sleep(300)
  const tickBefore = await evaluate(`(() => { const t = document.querySelector('.reverse-tick'); return t ? t.checked : null })()`)
  await evaluate(`(document.querySelector('.reverse-tick').click(), 1)`)
  await sleep(300)
  p = await state()
  const tickOn = p.clips.every((c) => c.reverse)
  await act('undo')
  p = await state()
  check('... and the tick in the Clip tab does the same for the whole selection, as one undo step', tickBefore === false && tickOn && p.clips.every((c) => !c.reverse), `tick before: ${tickBefore}, all on after the tick: ${tickOn}`)

  // ---- the key (Shift + R) and the clip's right-click menu ----
  await act('select', [xa.id])
  await key('R', ['shift'])
  p = await state()
  const keyOn = p.clips.filter((c) => c.reverse).length === 2 && p.clips.find((c) => c.id === xa.id).reverse === true
  const keySaid = await evaluate(`document.querySelector('.statusbar')?.textContent || ''`)
  await key('R', ['shift'])
  p = await state()
  check('Shift + R turns the selected clip round (with its sound), and again turns it back; the status line says so', keyOn && p.clips.every((c) => !c.reverse) && /backwards now/.test(keySaid), keySaid.slice(0, 60))
  const leftClip = `[...document.querySelectorAll('.timeline .clip.t-video')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]`
  const openClipMenu = async () => {
    await evaluate(`(() => { const el = ${leftClip}; const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })); return 1 })()`)
    await sleep(200)
    return evaluate(`(() => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find((e) => e.querySelector('.ctx-label')?.textContent === 'Play backwards'); return b ? { key: b.querySelector('.ctx-key')?.textContent || '', ticked: (b.querySelector('.ctx-check')?.textContent || '') !== '' } : null })()`)
  }
  const pickBackwards = async () => {
    await evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-item')].find((e) => e.querySelector('.ctx-label')?.textContent === 'Play backwards').click()`)
    await sleep(300)
  }
  const menuA = await openClipMenu()
  await pickBackwards()
  p = await state()
  const menuOn = p.clips.find((c) => c.id === xa.id).reverse === true
  const menuB = await openClipMenu()
  await pickBackwards()
  p = await state()
  check('the clip\'s right-click menu has "Play backwards" with its key and a tick once it is on, and it switches', !!menuA && /Shift/.test(menuA.key) && /R/.test(menuA.key) && menuA.ticked === false && menuOn && menuB?.ticked === true && p.clips.every((c) => !c.reverse), JSON.stringify([menuA, menuB]))

  // ================= the whole file: more than one piece of the backwards copy =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [clipFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 12, at: 0 })
  p = await state()
  const kinds = new Map(p.tracks.map((t) => [t.id, t.kind]))
  let whole = p.clips.find((c) => kinds.get(c.trackId) === 'video')
  await act('setReverse', { ids: [whole.id] })
  st = await untilBack(p.clips.map((c) => c.id))
  got = framesOf(await exportNow())
  check('the whole 12 seconds backwards: frame 359 down to 0, none missing, none twice', all(got, span(360, (n) => 359 - n)), firstBad(got, span(360, (n) => 359 - n)))
  const edge = []
  for (const n of [0, 119, 120, 121, 237, 238, 239, 240, 241, 358, 359]) edge.push([n, await previewFrame(n / FPS)])
  check('... and the preview, also where one piece of the copy meets the next', edge.every(([n, f]) => f === 359 - n), edge.filter(([n, f]) => f !== 359 - n).map(([n, f]) => `frame ${n}: ${f}`).join(', '))

  // ---- twice as fast, backwards ----
  await act('setSpeed', { ids: [whole.id], speed: 2, ripple: true })
  p = await state()
  whole = p.clips.find((c) => c.id === whole.id)
  await untilBack(p.clips.map((c) => c.id))
  got = framesOf(await exportNow())
  const fast = span(180, (n) => 359 - 2 * n)
  check('at double speed it is 6 seconds long and shows every second frame, backwards', Math.abs(whole.duration - 6) < 1e-6 && all(got, fast), firstBad(got, fast))
  check('... in the preview too', (await previewFrame(0)) === 359 && (await previewFrame(1)) === 299 && (await previewFrame(179 / 30)) === 1)
  // ---- a speed that changes along the clip ----
  await act('setSpeed', { ids: [whole.id], speed: 1, ripple: true })
  await act('setSpeedRamp', { ids: [whole.id], points: [{ time: 2, speed: 1 }, { time: 6, speed: 0.4 }], ease: 'linear' })
  p = await state()
  await untilBack(p.clips.map((c) => c.id))
  const ramped = framesOf(await exportNow())
  const ramp = []
  for (const t of [0.5, 2.5, 4, 5.5, 7, 9, 11]) ramp.push([t, await previewFrame(t), ramped[Math.round(t * FPS)]])
  check('with a speed ramp the preview and the export still show the same frame', ramp.every(([, a, b]) => Math.abs(a - b) <= 1) && ramped.every((f, i) => i === 0 || f <= ramped[i - 1]), ramp.map(([t, a, b]) => `${t}s: ${a}/${b}`).join('  '))

  // ================= with noise reduction: the cleaned sound, backwards =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [clipFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 4, out: 7, at: 0 })
  p = await state()
  const ck = new Map(p.tracks.map((t) => [t.id, t.kind]))
  const cs = p.clips.find((c) => ck.get(c.trackId) === 'audio')
  await act('setDenoise', { ids: [cs.id], level: 'medium' })
  for (let i = 0; i < 300; i++) {
    if ((await act('noiseStatus', { ids: [cs.id] })).ready) break
    await sleep(300)
  }
  const cleanForward = soundOf(await exportNow({ preset: 'wav' }))
  await act('setReverse', { ids: [cs.id] })
  st = await untilBack(p.clips.map((c) => c.id))
  const cleanBack = Int16Array.from(soundOf(await exportNow({ preset: 'wav' }))).reverse()
  const CN = Math.min(cleanForward.length, cleanBack.length)
  const cleanSame = apart(cleanForward, cleanBack, 4800, CN - 4800)
  const cleaned = apart(forwardSound, cleanForward, 4800, Math.min(CN, forwardSound.length) - 4800)
  check('a clip with noise reduction: its CLEANED sound is what plays backwards', st?.ready === true && cleanSame > 30 && cleanSame > cleaned + 6, `turned round again: ${cleanSame.toFixed(1)} dB apart from the cleaned clip (the cleaning itself changed the sound by ${cleaned.toFixed(1)} dB)`)
  await act('setDenoise', { ids: [cs.id], level: 'off' })

  // ================= what does not go =================
  whole = p.clips.find((c) => ck.get(c.trackId) === 'video')
  await act('setReverse', { ids: [whole.id], on: true })
  check('a reversed clip cannot be stabilized: said in words', /backwards cannot be stabilized/.test(await failsWith('setStabilize', { ids: [whole.id], level: 'light' })))
  const title = await act('addText', { text: 'Title', time: 13, duration: 2 })
  check('a title cannot be played backwards', /Only footage and sound from a file/.test(await failsWith('setReverse', { ids: [title.id || title] })))
  await act('setReverse', { ids: [whole.id], on: false })
  await act('setStabilize', { ids: [whole.id], level: 'light' })
  check('... nor a clip that is stabilized', /Stabilize is on/.test(await failsWith('setReverse', { ids: [whole.id] })))
  await act('setStabilize', { ids: [whole.id], level: 'off' })

  // ================= captions, and the timeline for another editor =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [clipFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 4, out: 7, at: 0 })
  const projectFile = `${dir}/talk.vedit`
  await act('saveTo', projectFile)
  await act('newProject')
  const saved = JSON.parse(fs.readFileSync(projectFile, 'utf8'))
  const words = ['One', 'two', 'three', 'four', 'five.'].map((w, i) => ({ s: 4.2 + i * 0.5, e: 4.6 + i * 0.5, w }))
  saved.transcripts = { [saved.media[0].id]: { words, model: 'test', created: new Date().toISOString() } }
  fs.writeFileSync(projectFile, JSON.stringify(saved, null, 2) + '\n')
  await act('open', projectFile)
  await act('setCaptions', { on: true })
  p = await state()
  const talk = p.clips.find((c) => p.tracks.find((t) => t.id === c.trackId).kind === 'video')
  const capsBefore = (await act('getCaptions')).captions.length
  await act('setReverse', { ids: [talk.id] })
  const capsBack = (await act('getCaptions')).captions.length
  check('a clip that plays backwards has no captions (its words cannot be read)', capsBefore > 0 && capsBack === 0, `${capsBefore} -> ${capsBack}`)
  const xmlFile = `${dir}/timeline.xml`
  r = await act('exportTimeline', { path: xmlFile })
  const xml = fs.readFileSync(xmlFile, 'utf8')
  const firstIn = /<clipitem[\s\S]*?<in>(-?\d+)<\/in>\s*<out>(-?\d+)<\/out>/.exec(xml)
  const leftWords = JSON.stringify(r.left || r.report?.left || r)
  check('the timeline for another editor takes the same stretch along, playing forwards, and says so', !!firstIn && Number(firstIn[1]) === 120 && Number(firstIn[2]) === 210 && /plays? backwards here/.test(leftWords), `in ${firstIn?.[1]} out ${firstIn?.[2]}`)
  await act('setReverse', { ids: [talk.id], on: false })
  check('playing forwards again, the captions are back', (await act('getCaptions')).captions.length === capsBefore)
  await act('setCaptions', { on: false })

  // ================= a file at 29.97 frames a second =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: 30000 / 1001 })
  await act('importPaths', { paths: [ntscFile] })
  p = await state()
  const tick = 1001 / 30000
  await act('insertFromSource', { mediaId: p.media[0].id, in: 30 * tick, out: 90 * tick, at: 0 })
  p = await state()
  const nk = new Map(p.tracks.map((t) => [t.id, t.kind]))
  const nt = p.clips.find((c) => nk.get(c.trackId) === 'video')
  // (which frames the clip holds is read from the clip itself: the first one and how many)
  const nFirst = Math.round(nt.in / tick)
  const nCount = Math.round(nt.duration / tick)
  got = framesOf(await exportNow())
  const ntForward = nCount >= 58 && all(got, span(nCount, (n) => nFirst + n))
  await act('setReverse', { ids: [nt.id] })
  await untilBack(p.clips.map((c) => c.id))
  got = framesOf(await exportNow())
  const ntBack = span(nCount, (n) => nFirst + nCount - 1 - n)
  check('29.97 frames a second: the same frames, backwards', ntForward && all(got, ntBack), `${nCount} frames from ${nFirst}; ${ntForward ? '' : 'forwards already wrong; '}${firstBad(got, ntBack)}`)
  const nv = []
  for (const n of [0, 1, 30, nCount - 2, nCount - 1]) nv.push([n, await previewFrame(n * tick + 0.0001)])
  check('... and in the preview', nv.every(([n, f]) => f === ntBack[n]), nv.map(([n, f]) => `${n}: ${f}`).join('  '))

  // ================= a 10-bit file: the export's copy keeps its depth and its colour labels =================
  await act('newProject')
  await act('setSettings', { width: W, height: H, fps: FPS })
  await act('importPaths', { paths: [deepFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 1, out: 3, at: 0 })
  p = await state()
  const dk = new Map(p.tracks.map((t) => [t.id, t.kind]))
  const dc = p.clips.find((c) => dk.get(c.trackId) === 'video')
  await act('setReverse', { ids: [dc.id] })
  await untilBack(p.clips.map((c) => c.id))
  const before = Date.now() - 2000
  got = framesOf(await exportNow())
  check('a 10-bit HEVC clip plays backwards in the export (frames 89 down to 30)', all(got, span(60, (n) => 89 - n)), firstBad(got, span(60, (n) => 89 - n)))
  check('... and in the preview, which plays an 8-bit copy', (await previewFrame(0)) === 89 && (await previewFrame(59 / 30)) === 30)
  // the copy the export read: the newest picture copy in the test copy's own cache
  const caches = fs.readdirSync(process.env.APPDATA || '').map((n) => path.join(process.env.APPDATA, n, 'test-3276', 'cache', 'reverse')).filter((d) => fs.existsSync(d))
  const made = caches.flatMap((d) => fs.readdirSync(d).filter((n) => n.endsWith('.mp4')).map((n) => path.join(d, n))).filter((f) => fs.statSync(f).mtimeMs >= before)
  const facts = made.map((f) => JSON.parse(spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,color_space,color_transfer,color_primaries,width,height', '-of', 'json', f], { encoding: 'utf8' }).stdout).streams[0])
  const full = facts.find((f) => /10le/.test(f.pix_fmt))
  check('the copy an export reads is 10-bit like the file, with its colour labels', !!full && full.color_space === 'bt709' && full.color_transfer === 'bt709' && full.color_primaries === 'bt709' && full.width === W, JSON.stringify(facts))

  // ================= Stop, while an export waits for the copy it reads =================
  // (a larger clip, so the copy takes a moment: 30 seconds of Full HD)
  const bigMaster = `${OUT}/big-1080.mp4`
  if (!fs.existsSync(bigMaster)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30', '-f', 'lavfi', '-i', `aevalsrc=${TONE}:s=48000:d=30`, '-t', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', bigMaster])
  const bigFile = `${dir}/big-1080.mp4`
  fs.copyFileSync(bigMaster, bigFile)
  await act('newProject')
  await act('setSettings', { width: 1920, height: 1080, fps: FPS })
  await act('importPaths', { paths: [bigFile] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 30, at: 0 })
  p = await state()
  const bk = new Map(p.tracks.map((t) => [t.id, t.kind]))
  const big = p.clips.find((c) => bk.get(c.trackId) === 'video')
  await act('setReverse', { ids: [big.id] })
  await untilBack(p.clips.map((c) => c.id), 240000)
  const statusLine = () => evaluate(`document.querySelector('.statusbar')?.textContent || ''`)
  const stopped = `${dir}/stopped.mp4`
  await evaluate(`(window.__stopTest = { done: false, error: '' }, window.__vedit.run('exportTo', { path: ${JSON.stringify(stopped)} }).then(() => (window.__stopTest.done = true), (e) => ((window.__stopTest.done = true), (window.__stopTest.error = String(e.message || e)))), 1)`)
  let told = ''
  for (let i = 0; i < 300 && !told; i++) {
    const s = await statusLine()
    if (/round for the export/.test(s)) told = s
    else if ((await evaluate(`window.__stopTest.done`)) === true) break
    else await sleep(60)
  }
  const t0 = Date.now()
  await evaluate(`(window.api.cancelExport(), 1)`)
  let ended = null
  for (let i = 0; i < 200; i++) {
    ended = await evaluate(`window.__stopTest`)
    if (ended.done) break
    await sleep(100)
  }
  const took = Date.now() - t0
  const cacheNow = fs.readdirSync(process.env.APPDATA || '').map((n) => path.join(process.env.APPDATA, n, 'test-3276', 'cache', 'reverse')).filter((d) => fs.existsSync(d))
  const halfMade = cacheNow.flatMap((d) => fs.readdirSync(d).filter((n) => n.includes('.part.')))
  check('the status line says that a clip is being turned round for the export', /Turning ".*" round for the export/.test(told), told || '(never said)')
  check('Stop during that wait ends the export at once, and leaves no half-made copy behind', !!told && ended?.done === true && /cancel/i.test(ended.error) && took < 8000 && !fs.existsSync(stopped) && halfMade.length === 0, `it ended with "${String(ended?.error || '').replace(/^.*: /, '')}" after ${took} ms; half-made copies: ${halfMade.length}`)
  const again = await exportNow()
  const count = Number(spawnSync(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', again], { encoding: 'utf8' }).stdout.trim())
  check('... and the next export of the same video is whole', count === 900, `${count} frames`)
} finally {
  await act('setCaptions', { on: false }).catch(() => {})
  await act('newProject').catch(() => {})
}
console.log(fails ? `\n${fails} check(s) FAILED` : '\nall checks passed')
process.exit(fails ? 1 : 0)
