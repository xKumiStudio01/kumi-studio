// "Cut at scene changes" (2026-12-29): a film that came as ONE file (made elsewhere, or generated whole by a
// video model) is cut where its picture cuts, so every shot is a clip of its own.
// The film made here has six stretches of quite different pictures at 24 frames a second, with cuts that do
// NOT fall on a frame of the 30-a-second project, one stretch that moves fast the whole time (it must not
// be cut), and sound. Checked:
//  - every cut is found, none is made up, and each lands on the first timeline frame of the new shot:
//    the frame there IS the new shot and the frame before it the old one (preview against the file);
//  - the clip's own sound is cut with it, piece for piece, and all of it is one undo step;
//  - a clip that plays at double speed and a clip that uses only part of the file are cut where their cuts play;
//  - a clip of one shot, a title and a clip that plays backwards are answered in words and left alone;
//  - the right-click item does the same; what an AI is told names the command.
// TEST copy (port 3276).
import { ROOT, FFMPEG } from './paths.mjs'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/scenes`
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
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const refused = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message || e).replace(/error/gi, 'refusal')
  }
}
const state = async () => (await get('/state')).project
const fps = 30
const W = 640
const H = 360
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const previewFile = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=${W}&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
// frame number n of a file, as a picture
const fileFrame = (video, n, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', video, '-vf', `select='eq(n,${n})'`, '-frames:v', '1', to])
  return to
}
const rightClick = (find, fx = 0.5, fy = 0.5) =>
  evaluate(`(() => { const el = ${find}; if (!el) return 0; const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} })); return 1 })()`)
const menu = () => evaluate(`(() => { const m = document.querySelector('.ctx-menu'); if (!m) return null; return { title: m.querySelector('.ctx-title')?.textContent || '', items: [...m.querySelectorAll('.ctx-item')].map((b) => ({ label: b.querySelector('.ctx-label').textContent, off: b.disabled })) } })()`)
const pick = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find((x) => x.querySelector('.ctx-label').textContent === ${JSON.stringify(label)}); if (!b || b.disabled) return 0; b.click(); return 1 })()`)
const clipEl = (name) => `[...document.querySelectorAll('.timeline .clip.t-video')].filter((e) => (e.querySelector('.clip-name')?.textContent || '').includes(${JSON.stringify(name)})).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]`

// ---- the film: six stretches, their lengths in frames at 24 a second ----
const RATE = 24
const LENGTHS = [50, 37, 61, 72, 47, 48]
const CUT_FRAMES = LENGTHS.slice(0, -1).map((_, i) => LENGTHS.slice(0, i + 1).reduce((a, b) => a + b, 0)) // 50 87 148 220 267
const CUTS = CUT_FRAMES.map((n) => n / RATE)
const TOTAL = LENGTHS.reduce((a, b) => a + b, 0) / RATE
const film = `${OUT}/film-${Date.now()}.mp4` // (a name of its own each run, so the looking really runs)
const one = `${OUT}/one-shot.mp4` // 30 frames a second, and put on the timeline FIRST: the first clip sets the project's rate
const size = `s=${W}x${H}:r=${RATE}`
// (each stretch is cut to its number of FRAMES: a length in seconds rounds, and gave a frame too many)
const part = (i) => `[${i}]trim=end_frame=${LENGTHS[i]},setpts=PTS-STARTPTS[p${i}]`
execFileSync(FFMPEG, [
  '-y', '-v', 'error',
  '-f', 'lavfi', '-i', `testsrc2=${size}`,
  '-f', 'lavfi', '-i', `mandelbrot=${size}`,
  '-f', 'lavfi', '-i', `smptebars=${size}`,
  '-f', 'lavfi', '-i', `testsrc2=${size},scroll=h=0.02`, // this one moves fast from end to end: one shot all the same
  '-f', 'lavfi', '-i', `life=s=160x90:r=${RATE}:mold=10:ratio=0.3:death_color=#102040:life_color=#e0e060,scale=${W}:${H}:flags=neighbor`,
  '-f', 'lavfi', '-i', `gradients=${size}:speed=0.2`,
  '-f', 'lavfi', '-i', `sine=frequency=330:sample_rate=48000:duration=${TOTAL.toFixed(5)}`,
  '-filter_complex', `${[0, 1, 2, 3, 4, 5].map(part).join(';')};[p0][p1][p2][p3][p4][p5]concat=n=6:v=1:a=0,format=yuv420p[v]`,
  '-map', '[v]', '-map', '6:a', '-c:v', 'libx264', '-g', '12', '-c:a', 'aac', film
])
if (!fs.existsSync(one)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=${fps}:d=4,scroll=h=0.01`, '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '12', '-c:a', 'aac', one])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: W, height: H, fps })
const [filmMedia, oneMedia] = await act('importPaths', { paths: [film, one] })
await act('place', { mediaId: oneMedia.id, time: 20 })
const START = 1 // (not at 0: a clip that starts part-way along must be cut right too)
await act('place', { mediaId: filmMedia.id, time: START })
const videoOf = (p, mediaId) => p.clips.filter((c) => c.mediaId === mediaId && p.tracks.find((t) => t.id === c.trackId)?.kind === 'video').sort((a, b) => a.start - b.start)
const soundOf = (p, mediaId) => p.clips.filter((c) => c.mediaId === mediaId && p.tracks.find((t) => t.id === c.trackId)?.kind === 'audio').sort((a, b) => a.start - b.start)
const onFrame = (t) => Math.ceil(t * fps - 1e-4) / fps
const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.0006)
let p = await state()
check('the project counts 30 frames a second and the film 24, so its cuts fall between the project\'s frames', p.settings.fps === fps, `${p.settings.fps} fps`)
const whole = videoOf(p, filmMedia.id)[0]
const WANT = CUTS.map((c) => onFrame(START + c))

// ---- the cuts ----
const t0 = Date.now()
let r = await act('cutAtScenes', { ids: [whole.id] })
const took = Date.now() - t0
p = await state()
let pieces = videoOf(p, filmMedia.id)
let sound = soundOf(p, filmMedia.id)
check('a film of six stretches becomes six clips, cut at its five cuts and nowhere else', pieces.length === 6 && r.pieces === 6 && r.clips === 1 && same(pieces.slice(1).map((c) => c.start), WANT), `${pieces.slice(1).map((c) => c.start.toFixed(4)).join(' ')} (wanted ${WANT.map((t) => t.toFixed(4)).join(' ')}), in ${took} ms`)
check('the stretch that moves fast from end to end is still one clip', pieces.length === 6 && Math.abs(pieces[3].duration - (WANT[3] - WANT[2])) < 0.0006, pieces[3] ? `${pieces[3].duration.toFixed(4)} s` : '')
check('the pieces lie end to end and play what the one clip played', pieces.every((c, i) => !i || Math.abs(c.start - (pieces[i - 1].start + pieces[i - 1].duration)) < 1e-6) && pieces.every((c) => Math.abs(c.in - (c.start - START)) < 1e-6) && Math.abs(pieces[5].start + pieces[5].duration - (whole.start + whole.duration)) < 1e-6)
check('its sound is cut at the same moments, and each piece of picture is linked to its own piece of sound', sound.length === 6 && same(sound.map((c) => c.start), pieces.map((c) => c.start)) && pieces.every((c, i) => c.linkId && c.linkId === sound[i].linkId) && new Set(pieces.map((c) => c.linkId)).size === 6, `${sound.length} pieces of sound`)
check('the answer says it in a sentence', /6 pieces/.test(r.text) && /one undo/i.test(r.text) && r.cuts.length === 5, r.text)

// the frame at each cut is the new shot, the frame before it the old one
let clean = 0
const notes = []
for (const i of [0, 1, 4]) {
  const t = WANT[i]
  const first = fileFrame(film, CUT_FRAMES[i], `new-${i}`)
  const last = fileFrame(film, CUT_FRAMES[i] - 1, `old-${i}`)
  const at = await previewFile(t, `at-${i}`)
  const before = await previewFile(t - 1 / fps, `before-${i}`)
  const a = [psnr(at, first), psnr(at, last), psnr(before, last), psnr(before, first)]
  if (a[0] > a[1] + 6 && a[2] > a[3] + 6) clean++
  notes.push(`cut ${i + 1}: first frame ${a[0].toFixed(0)} dB to the new shot (${a[1].toFixed(0)} to the old), frame before ${a[2].toFixed(0)} dB to the old (${a[3].toFixed(0)} to the new)`)
}
check('each piece starts on the first frame of its shot: no frame of the shot before, none lost', clean === 3, notes.join('; '))

await act('undo')
p = await state()
check('all of it is one undo step: one clip and its sound again', videoOf(p, filmMedia.id).length === 1 && soundOf(p, filmMedia.id).length === 1 && Math.abs(videoOf(p, filmMedia.id)[0].duration - whole.duration) < 1e-6)

// ---- only what the clip uses, and a clip at another speed ----
await act('razor', { id: whole.id, time: START + 3 })
await act('razor', { id: videoOf(await state(), filmMedia.id)[1].id, time: START + 8 })
p = await state()
const middle = videoOf(p, filmMedia.id)[1]
r = await act('cutAtScenes', { ids: [middle.id] })
p = await state()
const inMiddle = CUTS.filter((c) => c > 3 && c < 8).map((c) => onFrame(START + c))
const got = videoOf(p, filmMedia.id).filter((c) => c.start > START + 3 + 0.001 && c.start < START + 8 - 0.001).map((c) => c.start)
check('a clip that uses part of the file is cut at the cuts inside that part only', r.pieces === inMiddle.length + 1 && same(got, inMiddle) && videoOf(p, filmMedia.id).length === 3 + inMiddle.length, `${got.map((t) => t.toFixed(4)).join(' ')} (wanted ${inMiddle.map((t) => t.toFixed(4)).join(' ')})`)
await act('undo')
await act('undo')
await act('undo')
p = await state()
await act('setSpeed', { ids: [videoOf(p, filmMedia.id)[0].id], speed: 2 })
p = await state()
const fast = videoOf(p, filmMedia.id)[0]
r = await act('cutAtScenes', { ids: [fast.id] })
p = await state()
const wantFast = CUTS.map((c) => onFrame(fast.start + c / 2))
check('a clip at double speed is cut where its cuts play', videoOf(p, filmMedia.id).length === 6 && same(videoOf(p, filmMedia.id).slice(1).map((c) => c.start), wantFast) && videoOf(p, filmMedia.id).every((c) => c.speed === 2), videoOf(p, filmMedia.id).slice(1).map((c) => c.start.toFixed(4)).join(' '))
await act('undo')
await act('undo')

// ---- what is left alone ----
p = await state()
const single = videoOf(p, oneMedia.id)[0]
const countBefore = p.clips.length
r = await act('cutAtScenes', { ids: [single.id] })
check('a clip of one shot, however much it moves, is left as it is and the answer says so', r.pieces === 0 && /No cut found/.test(r.text) && /Nothing was changed/.test(r.text) && (await state()).clips.length === countBefore, r.text)
const title = await act('addText', { text: 'A title', time: 26, duration: 2 })
let said = await refused('cutAtScenes', { ids: [typeof title === 'string' ? title : title.id] })
check('a title is refused in words', /not a video clip from a file/.test(said), said.slice(0, 120))
p = await state()
const again = videoOf(p, filmMedia.id)[0]
await act('setReverse', { ids: [again.id], on: true })
said = await refused('cutAtScenes', { ids: [again.id] })
await act('setReverse', { ids: [again.id], on: false })
check('so is a clip that plays backwards, with what to do', /backwards/.test(said) && /switch/i.test(said), said.slice(0, 140))

// ---- by hand: the right-click item ----
p = await state()
const name = path.basename(film)
await rightClick(clipEl(name), 0.5)
await sleep(250)
const m = await menu()
check('the clip\'s right-click menu has "Cut at scene changes"', !!m && m.items.some((i) => i.label === 'Cut at scene changes' && !i.off), m ? m.items.map((i) => i.label).slice(0, 8).join(' | ') : 'no menu')
await pick('Cut at scene changes')
let n = 0
for (let i = 0; i < 40 && n !== 6; i++) {
  await sleep(250)
  n = videoOf(await state(), filmMedia.id).length
}
p = await state()
check('picking it cuts the clip and its sound into the six shots', n === 6 && soundOf(p, filmMedia.id).length === 6 && same(videoOf(p, filmMedia.id).slice(1).map((c) => c.start), CUTS.map((c) => onFrame(again.start + c))), `${n} clips`)
const line = await evaluate(`(document.querySelector('.statusbar')?.textContent || document.querySelector('.status')?.textContent || '')`)
check('and the status line says what happened', /6 pieces/.test(line), String(line).slice(0, 140))
await rightClick(clipEl('one-shot'), 0.5)
await sleep(250)
const m2 = await menu()
check('a clip of one shot has the item too (the editor cannot know before it has looked)', !!m2 && m2.items.some((i) => i.label === 'Cut at scene changes'))
await evaluate(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`)

// ---- what an AI is told, read the way a chat reads it ----
const server = spawn(process.execPath, [`${ROOT}/tools/vedit-mcp.mjs`], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, VEDIT_PORT: '3276' } })
let buf = ''
const waiting = new Map()
server.stdout.on('data', (chunk) => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const text = buf.slice(0, i)
    buf = buf.slice(i + 1)
    if (text.trim()) {
      const msg = JSON.parse(text)
      waiting.get(msg.id)?.(msg)
    }
  }
})
let seq = 0
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => reject(new Error(`the AI tools did not answer "${method}"`)), 15000)
    waiting.set(id, (msg) => (clearTimeout(timer), resolve(msg)))
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const desc = (await rpc('tools/list', {})).result.tools.find((t) => t.name === 'run_action').description
  check('the list of commands tells an AI about it, and when to use it', /cutAtScenes \{/.test(desc) && /ONE FILE/.test(desc) && /sensitivity/.test(desc))
} finally {
  server.kill()
}

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
