// Many sequences in one main sequence (2026-12-09). The owner wanted to be sure that
// a lot of different sequences can sit in one main sequence. Until now the suites only ever put one
// or two inside another. Here: 24 sequences back to back in a main one, four of them on screen at
// once, one of them used twice, and the limit on how deep they can go inside each other.
// Checked: every one shows at its place (preview), plays, and exports like the preview; a
// sequence used twice is made once for the export; a fifth level is refused in words.
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim', 'transitions', 'manyseq']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/manyseq`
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
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const loud = (file, from, len) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
const lengthOf = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file], { encoding: 'utf8' })
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN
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
const refused = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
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
await act('importPaths', { paths: [clipA, clipB] })
let p = await state()
const mCard = p.media.find((m) => m.name === 'clip.mp4').id
const mSoft = p.media.find((m) => m.name === 'other.mp4').id
await act('renameSequence', { name: 'Main' })

// ---- twenty-four sequences, each its own two seconds with its number on it ----
const N = 24
const LEN = 2
const name = (i) => `Part ${String(i + 1).padStart(2, '0')}`
const own = [] // each sequence's own picture at its middle, taken while it was open
const fileIn = (i) => (i % 8) * 2 // where in its file each one starts
let t0 = Date.now()
for (let i = 0; i < N; i++) {
  await act('newSequence', { name: name(i) })
  await act('insertFromSource', { mediaId: i % 2 ? mSoft : mCard, in: fileIn(i), out: fileIn(i) + LEN, at: 0 })
  await act('addText', { text: name(i).toUpperCase(), time: 0, duration: LEN, style: { color: '#ffffff', size: 22, y: 0.5, outline: 4, outlineColor: '#000000' } })
  own.push((await previewAt(1, `own-${i + 1}`)).file)
}
console.log(`     (made ${N} sequences in ${((Date.now() - t0) / 1000).toFixed(1)} s)`)
let list = await act('listSequences')
check(`the project holds ${N + 1} sequences`, list.length === N + 1, String(list.length))

// what "the same picture" measures as here, between a preview and an export of one plain sequence
await act('openSequence', { name: name(0) })
const lone = `${OUT}/lone.mp4`
await act('exportTo', { path: lone })
let pv = await previewAt(1, 'lone-pv')
const usual = psnr(pv.file, exportedAt(lone, pv, 'lone-ex'))
console.log(`     (one sequence by itself: preview and export match at ${usual.toFixed(1)} dB)`)

// ---- all of them in the main one, back to back ----
await act('openSequence', { name: 'Main' })
t0 = Date.now()
let slowest = 0
for (let i = 0; i < N; i++) {
  const at = Date.now()
  await act('nestSequence', { sequence: name(i), time: i * LEN })
  slowest = Math.max(slowest, Date.now() - at)
}
const nestTime = Date.now() - t0
p = await state()
const stand = (i) => p.media.find((m) => m.sequenceId && m.name === name(i))
const row = (track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const inOrder = (track) => row(track).length >= N && row(track).slice(0, N).every((c, i) => c.mediaId === stand(i).id && Math.abs(c.start - i * LEN) < 1e-6 && Math.abs(c.duration - LEN) < 1e-6)
check(`${N} sequences put in the main one sit back to back on V1 and A1, each as one linked clip`, inOrder('V1') && inOrder('A1') && row('V1').length === N && p.clips.length === 2 * N && p.tracks.length === 6 && row('V1').every((c, i) => c.linkId && c.linkId === row('A1')[i].linkId), `${p.clips.length} clips on ${p.tracks.length} tracks`)
check('putting them in is quick', nestTime < 15000 && slowest < 2500, `${(nestTime / 1000).toFixed(1)} s in all, the slowest one ${slowest} ms`)

// ---- the preview: each one shows at its place ----
let worst = 99
let worstAt = 0
let slowFrame = 0
let mixups = 0
const mainPv = []
for (let i = 0; i < N; i++) {
  const at = Date.now()
  const f = await previewAt(i * LEN + 1, `main-${i + 1}`)
  slowFrame = Math.max(slowFrame, Date.now() - at)
  mainPv.push(f)
  const d = psnr(f.file, own[i])
  if (d < worst) {
    worst = d
    worstAt = i + 1
  }
  // (and it is not its neighbour's picture)
  if (psnr(f.file, own[(i + 1) % N]) > 30) mixups++
}
check('in the preview every one of them shows its own picture at its own place', worst > 38 && mixups === 0, `the worst is Part ${worstAt} at ${worst.toFixed(1)} dB; ${mixups} mixed up`)
check('and a frame anywhere in it is there quickly', slowFrame < 6000, `the slowest took ${slowFrame} ms`)
let players = (await act('getPlayers')).players
check('only the sequences near the playhead have players running, not all of them', players.length <= 12, `${players.length} players`)

// ---- playing through several of them ----
await act('seek', 0.5)
await sleep(600)
await act('play')
let most = 0
for (let i = 0; i < 5; i++) {
  await sleep(1000)
  most = Math.max(most, (await act('getPlayers')).players.length)
}
const live = await act('getPlayers')
await act('pause')
const k = Math.min(N - 1, Math.floor(live.playhead / LEN))
const outer = row('V1')[k]
const inner = live.players.find((q) => q.key.startsWith(outer.id + '/') && q.width > 0)
const want = fileIn(k) + (live.playhead - k * LEN)
check('playing runs on through one sequence after another', live.playhead > 4.2 && live.playhead < 7.5, `at ${live.playhead.toFixed(2)} s after five seconds`)
check('and the picture inside keeps up with the playhead', !!inner && !inner.paused && Math.abs(inner.time - want) < 0.4, inner ? `its file is at ${inner.time.toFixed(2)} s, should be ${want.toFixed(2)} s` : `no player for ${name(k)}: ${live.players.map((q) => q.key).join(' ')}`)
check('with a handful of players at most while it plays', most <= 12, `${most} at the most`)

// ---- four on screen at once (and Part 01..04 are now each used twice) ----
const end = N * LEN
const spots = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]
for (let i = 0; i < 4; i++) {
  const r = await act('nestSequence', { sequence: name(i), time: end })
  p = await state()
  const v = p.clips.find((c) => r.ids.includes(c.id) && p.tracks.find((t) => t.id === c.trackId).kind === 'video')
  await act('setTransform', { ids: [v.id], scale: 0.5, x: spots[i][0], y: spots[i][1] })
}
p = await state()
const quad = p.clips.filter((c) => Math.abs(c.start - end) < 1e-6)
const vt = p.tracks.filter((t) => t.kind === 'video')
const at4 = p.tracks.filter((t) => t.kind === 'audio')
check('four more at the same moment each get a row of their own (a fourth pair of tracks is added), and nothing is replaced', quad.length === 8 && new Set(quad.map((c) => c.trackId)).size === 8 && vt.length === 4 && at4.length === 4 && inOrder('V1') && inOrder('A1') && row('V1').length === N + 1 && row('A1').length === N + 1, `${vt.length} video and ${at4.length} sound tracks; ${quad.map((c) => c.trackId).sort().join(' ')}`)

// ---- the export of the whole thing ----
const nestsBefore = new Set(fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('vedit-nests-')).flatMap((d) => fs.readdirSync(path.join(os.tmpdir(), d)).map((f) => `${d}/${f}`)))
const mp4 = `${OUT}/main.mp4`
t0 = Date.now()
await act('exportTo', { path: mp4 })
const exportTime = (Date.now() - t0) / 1000
const made = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('vedit-nests-')).flatMap((d) => fs.readdirSync(path.join(os.tmpdir(), d)).map((f) => `${d}/${f}`)).filter((f) => !nestsBefore.has(f))
const long = lengthOf(mp4)
console.log(`     (the export of ${end + LEN} s with ${N} sequences in it took ${exportTime.toFixed(1)} s)`)
check('the export is as long as the main sequence', Math.abs(long - (end + LEN)) < 0.1, `${long} s`)
check('each sequence was made into a file ONCE for it, also the four that are used twice', made.length === N, `${made.length} files for ${N} sequences`)
check('and it does not take out of proportion long', exportTime < 240, `${exportTime.toFixed(1)} s`)
worst = 99
worstAt = 0
for (const i of [0, 5, 11, 12, 18, 23]) {
  const d = psnr(mainPv[i].file, exportedAt(mp4, mainPv[i], `main-ex-${i + 1}`))
  if (d < worst) {
    worst = d
    worstAt = i + 1
  }
}
check('the export shows the same as the preview in the first, the last and four in between', worst > usual - 3, `the worst is Part ${worstAt} at ${worst.toFixed(1)} dB (one sequence alone: ${usual.toFixed(1)})`)
pv = await previewAt(end + 1, 'quad-pv')
const q = psnr(pv.file, exportedAt(mp4, pv, 'quad-ex'))
check('and where four are on screen at once', q > usual - 4, `${q.toFixed(1)} dB`)
const heard = [1, 23, 47, end + 1].map((T) => loud(mp4, T - 0.4, 0.8))
check('their sound is in the export from the first to the last', heard.every((d) => d > -40), heard.map((d) => d.toFixed(0)).join(' ') + ' dB')
const line = await evaluate(`(document.querySelector('.statusbar span') || document.querySelector('.statusbar')).textContent`)
check('and the bottom line does not go on saying "Preparing" when the export is done', !/Preparing/.test(line), line)
await shot('manyseq')

// ---- how deep they can go inside each other ----
// Part 01 inside L1 inside L2 inside L3 inside L4: four levels inside L4, the most there is
for (let i = 1; i <= 4; i++) {
  await act('newSequence', { name: `L${i}` })
  await act('nestSequence', { sequence: i === 1 ? name(0) : `L${i - 1}`, time: 0 })
}
pv = await previewAt(1, 'deep-pv')
check('four levels deep still shows in the preview', psnr(pv.file, own[0]) > 36, `${psnr(pv.file, own[0]).toFixed(1)} dB against the innermost one`)
const deep = `${OUT}/deep.mp4`
await act('exportTo', { path: deep })
const dd = psnr(pv.file, exportedAt(deep, pv, 'deep-ex'))
check('and exports the same', dd > usual - 5, `${dd.toFixed(1)} dB`) // (four rounds of compression on the way up)
await act('newSequence', { name: 'L5' })
let msg = await refused('nestSequence', { sequence: 'L4', time: 0 })
p = await state()
check('a fifth level is refused, in words that say why and what to do', /4 levels deep at most/.test(msg) && /would make it 5/.test(msg) && p.clips.length === 0, msg)
// the count starts at the OUTERMOST sequence: Part 01 is already four levels inside L4
await act('openSequence', { name: name(0) })
msg = await refused('nestSequence', { sequence: name(1), time: 0 })
check('also when the open sequence is the one that is already deep inside others', /4 levels deep at most/.test(msg), msg)
// the same two ways round the menus: grouping clips into a sequence, and pasting
await act('openSequence', { name: 'L4' })
p = await state()
const l3 = p.clips.find((c) => p.tracks.find((t) => t.id === c.trackId).kind === 'video')
msg = await refused('sequenceFromClips', { ids: [l3.id], name: 'Group' })
check('grouping clips into a sequence cannot make a fifth level either', /4 levels deep at most/.test(msg) && (await act('listSequences')).every((s) => s.name !== 'Group'), msg)
await act('copy', { ids: [l3.id] })
await act('openSequence', { name: 'L1' })
const before = (await state()).clips.length
msg = await refused('paste', { at: 4 })
check('a copied sequence cannot be pasted into one that is inside it', /inside itself/.test(msg) && (await state()).clips.length === before, msg)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
