// Noise reduction: a steady noise taken out of a sound clip. The editor makes a cleaned copy of
// the file's sound in its own cache; the preview plays that copy and the export reads the same
// one. Checked here: the noise really drops, the voice stays, nothing shifts in time, nothing is
// written next to the footage. TEST copy (port 3276).
import { ROOT, TEST_DATA } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'noisetest', 'noisetest/base', 'noisetest/out']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const BASE = `${SCR}/noisetest/base` // the test sounds, made once
const SRC = `${SCR}/noisetest/src` // the "footage" of this run: the test checks that nothing else ever appears in here
fs.rmSync(SRC, { recursive: true, force: true })
fs.mkdirSync(SRC, { recursive: true })
const OUT = `${SCR}/noisetest/out`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const CACHE = path.join(TEST_DATA, 'cache', 'clean') // the test copy's own cache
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
const whole = () => get('/state')
const state = async () => (await whole()).project
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
const near = (a, b, by) => Math.abs(a - b) <= by
// the average level of a stretch of a file, in dB
const loud = (file, from, len) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-af', 'pan=mono|c0=c0,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
// The sample (of the left side) where the sound first gets loud after `from` seconds, as a time.
const onset = (file, from) => {
  const b = fs.readFileSync(file)
  let at = 12
  while (b.toString('ascii', at, at + 4) !== 'data') at += 8 + b.readUInt32LE(at + 4)
  const channels = b.readUInt16LE(22)
  const rate = b.readUInt32LE(24)
  const data = at + 8
  for (let i = Math.round(from * rate); data + i * channels * 2 + 1 < b.length; i++) if (Math.abs(b.readInt16LE(data + i * channels * 2)) > 3277) return i / rate
  return NaN
}

// A "voice" (four pitches) that talks for two seconds, is quiet for two, and talks again, with a
// steady hiss under all of it. In the quiet stretch only the hiss is left.
const VOICE = '(0.18*sin(2*PI*180*t)+0.12*sin(2*PI*360*t)+0.08*sin(2*PI*900*t)+0.05*sin(2*PI*2400*t))'
const makeNoisy = (file, layout, video = false) => {
  if (fs.existsSync(file)) return
  const sound = ['-f', 'lavfi', '-i', `aevalsrc=exprs='lt(mod(t,4),2)*${VOICE}':s=48000:d=8`, '-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.02:sample_rate=48000:duration=8:seed=7']
  const mix = `[0:a][1:a]amix=inputs=2:normalize=0${layout === 'stereo' ? ',pan=stereo|c0=c0|c1=c0' : ''}[a]`
  if (video) execFileSync(FFMPEG, ['-y', '-v', 'error', ...sound, '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=8', '-filter_complex', mix, '-map', '2:v', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-b:a', '192k', '-shortest', file])
  else execFileSync(FFMPEG, ['-y', '-v', 'error', ...sound, '-filter_complex', mix, '-map', '[a]', '-c:a', 'pcm_s16le', file])
}
makeNoisy(`${BASE}/noisy.wav`, 'stereo')
makeNoisy(`${BASE}/noisy-mono.wav`, 'mono')
makeNoisy(`${BASE}/noisy-film.mp4`, 'stereo', true)
// Every run works on copies under names of its own: files the editor's cache has never seen, so
// the cleaning really runs each time (and the cache is not emptied under an editor that is open).
const run = Date.now().toString(36)
const copyOf = (name, as) => {
  const to = `${SRC}/${as.replace('.', `-${run}.`)}`
  fs.copyFileSync(`${BASE}/${name}`, to)
  return to
}
const noisy = copyOf('noisy.wav', 'noisy.wav')
const fresh2 = copyOf('noisy.wav', 'second.wav') // the same sound under another name
const mono = copyOf('noisy-mono.wav', 'mono.wav')
const film = copyOf('noisy-film.mp4', 'film.mp4')
const footage = () => fs.readdirSync(SRC).sort().join()
const footageBefore = footage()
const cacheNow = () => (fs.existsSync(CACHE) ? fs.readdirSync(CACHE).filter((n) => n.endsWith('.wav') && !n.includes('.part')) : [])
const cacheBefore = new Set(cacheNow())
const made = () => cacheNow().filter((n) => !cacheBefore.has(n)) // the cleaned copies this run made

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const fps = 30
const fresh = async (file, from = 0, to = 8) => {
  await act('newProject')
  await act('setSettings', { width: 320, height: 180, fps })
  await act('importPaths', { paths: [file] })
  const p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: from, out: to, at: 0 })
  return (await state()).clips
}
const out = async (name) => {
  const file = `${OUT}/${name}.wav`
  await act('exportTo', { path: file, format: 'wav', loudness: null })
  return file
}
// wait until the cleaning is done (it runs in the background)
const ready = async (ids, seconds = 90) => {
  let seen = ''
  for (let i = 0; i < seconds * 5; i++) {
    const s = await act('noiseStatus', ids ? { ids } : {})
    seen += s.clips.map((c) => c.status[0]).join('')
    if (s.clips.length && s.ready) return { ok: true, seen, last: s }
    if (s.clips.some((c) => c.status === 'failed')) return { ok: false, seen, last: s }
    await sleep(200)
  }
  return { ok: false, seen, last: null }
}

// ================= a noisy recording =================
let clips = await fresh(noisy)
let id = clips[0].id
const plain = await out('plain')
const V0 = loud(plain, 4.5, 1)
const N0 = loud(plain, 2.5, 1)
check('the test recording: a voice, and a hiss that is alone in the pause', V0 > -20 && N0 < -35 && N0 > -42, `voice ${V0} dB, hiss ${N0} dB`)
let r = await act('setDenoise', { ids: [id], level: 'medium' })
let p = await state()
check('"medium": the clip is marked, and the editor says the cleaning runs in the background', r.clips === 1 && p.clips[0].denoise === 'medium' && /background/.test(r.note), JSON.stringify(r))
let st = await ready([id])
check('the cleaning is seen working, then ready', st.ok && st.seen.includes('w') && st.seen.endsWith('r'), st.seen.replace(/(.)\1+/g, '$1…'))
check('the cleaned copy is in the editor\u2019s own cache, and nothing was written next to the footage', made().length === 1 && footage() === footageBefore, `${made().join()} | ${footage()}`)
const medium = await out('medium')
const V1 = loud(medium, 4.5, 1)
const N1 = loud(medium, 2.5, 1)
check('exported: the hiss in the pause is clearly lower', N0 - N1 > 6, `${N0} -> ${N1} dB (${(N0 - N1).toFixed(1)} dB less)`)
check('and the voice is as loud as it was', near(V1, V0, 1), `${V0} -> ${V1} dB`)
const t0 = onset(plain, 3.9)
const t1 = onset(medium, 3.9)
check('nothing moved in time: the voice comes back in at the same moment', near(t0, 4, 0.002) && near(t1, t0, 0.001), `${t0.toFixed(4)} s as recorded, ${t1.toFixed(4)} s cleaned`)
// the three strengths
await act('setDenoise', { ids: [id], level: 'light' })
st = await ready([id])
const light = await out('light')
await act('setDenoise', { ids: [id], level: 'strong' })
st = await ready([id])
const strong = await out('strong')
const NL = loud(light, 2.5, 1)
const NS = loud(strong, 2.5, 1)
check('light takes out some, medium more, strong the most', N0 - NL > 3 && N1 < NL - 1.5 && NS < N1 - 1.5, `as recorded ${N0}, light ${NL}, medium ${N1}, strong ${NS} dB`)
check('the voice stays within a decibel at every strength', near(loud(light, 4.5, 1), V0, 1) && near(loud(strong, 4.5, 1), V0, 1), `${loud(light, 4.5, 1)} / ${loud(strong, 4.5, 1)} dB`)
check('each strength has its own copy in the cache', made().length === 3, made().join())
// asked for again: it is there at once
await act('setDenoise', { ids: [id], level: 'medium' })
let s1 = await act('noiseStatus', { ids: [id] })
check('a strength that was made before is ready at once', s1.ready && s1.clips[0].status === 'ready', JSON.stringify(s1))

// ================= the preview plays the cleaned sound =================
// (the level of the track in the pause, where only the hiss is: read from the sound that plays)
const hissNow = async () => {
  await act('seek', 2.3)
  await act('play')
  await sleep(450)
  let top = -100
  for (let i = 0; i < 8; i++) {
    top = Math.max(top, (await act('getMixer')).tracks[0].level)
    await sleep(60)
  }
  const at = (await whole()).playhead
  await act('pause')
  await sleep(150)
  return { top, at }
}
if ((await act('getLevels')).live) {
  const cleaned = await hissNow()
  await act('setDenoise', { ids: [id], level: 'off' })
  await sleep(400)
  const raw = await hissNow()
  check('in the preview the hiss is lower too, by about as much as in the export', raw.at < 3.9 && cleaned.at < 3.9 && raw.top - cleaned.top > 5 && near(raw.top - cleaned.top, N0 - N1, 4), `as recorded ${raw.top} dB, cleaned ${cleaned.top} dB (the export: ${(N0 - N1).toFixed(1)} dB less)`)
  // A cleaned copy that disappears while the editor is open (the cache was cleared): the editor
  // notices when it goes to play it, plays the recorded sound meanwhile, and makes the copy again.
  for (const n of made()) fs.rmSync(path.join(CACHE, n), { force: true })
  const gone = made().length === 0
  await act('setDenoise', { ids: [id], level: 'medium' })
  await act('seek', 2.3)
  await sleep(300)
  await act('play')
  await sleep(500)
  await act('pause')
  const again = await ready([id], 60)
  const back = await hissNow()
  check('a cleaned copy that went missing is made again by itself, and the preview is clean again', gone && again.ok && made().length === 1 && raw.top - back.top > 5, `hiss ${back.top} dB (as recorded ${raw.top}); ${made().length} copy back in the cache`)
} else {
  console.log('(this computer has no sound output for the test copy: the live checks are skipped)')
  await act('setDenoise', { ids: [id], level: 'medium' })
}
p = await state()
check('"off" and back: the setting is on the clip again', p.clips[0].denoise === 'medium')
await act('undo')
check('undo takes the last change back', !('denoise' in (await state()).clips[0]) || (await state()).clips[0].denoise !== 'medium')
await act('redo')

// ================= a piece from the middle of the file =================
clips = await fresh(noisy, 3, 7) // the pause from 3 to 4 s of the file, then the voice
id = clips[0].id
await act('setDenoise', { ids: [id], level: 'medium' })
await ready([id])
const piece = await out('piece')
check('a clip cut from the middle: its own stretch is cleaned, and stays in step', near(onset(piece, 0.5), 1, 0.002) && loud(piece, 0.2, 0.6) < N0 - 6, `the voice comes in at ${onset(piece, 0.5).toFixed(4)} s, hiss ${loud(piece, 0.2, 0.6)} dB`)
// faster, and cleaned
await act('setSpeed', { ids: [id], speed: 2 })
const fast = await out('fast')
const len = Number((/Duration: 00:00:([\d.]+)/.exec(spawnSync(FFMPEG, ['-hide_banner', '-i', fast], { encoding: 'utf8' }).stderr) || [])[1])
check('a cleaned clip can be sped up as well', near(len, 2, 0.05) && loud(fast, 0.1, 0.3) < N0 - 5, `${len} s long, hiss ${loud(fast, 0.1, 0.3)} dB`)

// ================= the export waits for a cleaning that is not done yet =================
clips = await fresh(fresh2)
id = clips[0].id
await act('setDenoise', { ids: [id], level: 'medium' })
const early = await out('early') // straight away, without waiting
check('an export started before the cleaning is done still comes out cleaned', N0 - loud(early, 2.5, 1) > 6 && near(loud(early, 4.5, 1), V0, 1), `hiss ${loud(early, 2.5, 1)} dB`)
const mixClean = await act('measureMix')
await act('setDenoise', { ids: [id], level: 'off' })
const mixRaw = await act('measureMix')
check('measuring the mix measures the cleaned sound', mixClean.lufs <= mixRaw.lufs && mixClean.lufs > mixRaw.lufs - 3, `${mixRaw.lufs} LUFS as recorded, ${mixClean.lufs} cleaned`)

// ================= a one-channel recording =================
clips = await fresh(mono)
id = clips[0].id
const monoPlain = await out('mono-plain')
await act('setDenoise', { ids: [id], level: 'medium' })
st = await ready([id])
const monoClean = await out('mono-clean')
check('a one-channel recording: cleaned, and the voice at the level it had', st.ok && loud(monoPlain, 2.5, 1) - loud(monoClean, 2.5, 1) > 6 && near(loud(monoClean, 4.5, 1), loud(monoPlain, 4.5, 1), 1), `hiss ${loud(monoPlain, 2.5, 1)} -> ${loud(monoClean, 2.5, 1)} dB, voice ${loud(monoPlain, 4.5, 1)} -> ${loud(monoClean, 4.5, 1)} dB`)

// ================= a video file: the picture clip stands for its sound =================
clips = await fresh(film)
const picture = clips.find((c) => c.trackId.startsWith('V'))
const sound = clips.find((c) => c.trackId.startsWith('A'))
const filmPlain = await out('film-plain')
r = await act('setDenoise', { ids: [picture.id], level: 'medium' })
p = await state()
check('set on a video clip, it goes on that clip\u2019s sound', r.clips === 1 && p.clips.find((c) => c.id === sound.id).denoise === 'medium' && !p.clips.find((c) => c.id === picture.id).denoise)
st = await ready()
const filmClean = await out('film-clean')
check('a video file\u2019s sound is cleaned', st.ok && loud(filmPlain, 2.5, 1) - loud(filmClean, 2.5, 1) > 5, `hiss ${loud(filmPlain, 2.5, 1)} -> ${loud(filmClean, 2.5, 1)} dB`)
check('and stays in step with the picture: the voice comes in where it did', near(onset(filmClean, 3.9), onset(filmPlain, 3.9), 0.002), `${onset(filmPlain, 3.9).toFixed(4)} s as recorded, ${onset(filmClean, 3.9).toFixed(4)} s cleaned`)
const mp4 = `${OUT}/film.mp4`
await act('exportTo', { path: mp4 })
const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', mp4], { encoding: 'utf8' }).stderr
check('the video exports with the cleaned sound', /Video: h264/.test(probe) && /Audio: aac/.test(probe) && loud(filmPlain, 2.5, 1) - loud(mp4, 2.5, 1) > 4, `hiss in the video file ${loud(mp4, 2.5, 1)} dB`)
check('still nothing was written next to the footage', footage() === footageBefore, footage())

// ================= rules =================
check('an unknown strength lists the choices', /"off", "light", "medium", "strong"/.test(await failsWith('setDenoise', { ids: [sound.id], level: 'max' })))
await act('select', [])
check('nothing selected: it says to select a clip', /Select a clip with sound/.test(await failsWith('setDenoise', { level: 'light' })))
const title = await act('addText', { text: 'No sound here', time: 0, duration: 2 })
check('a clip without sound is refused', /None of those clips has sound/.test(await failsWith('setDenoise', { ids: [title], level: 'light' })))

// ================= saved with the project =================
const saved = `${OUT}/noise.vedit`
fs.rmSync(saved, { force: true })
await act('saveTo', saved)
await act('newProject')
await act('open', saved)
p = await state()
s1 = await act('noiseStatus')
for (let i = 0; i < 25 && !s1.ready; i++) {
  await sleep(200)
  s1 = await act('noiseStatus')
}
check('the setting is saved with the project, and the cleaned sound is there again when it is opened', p.clips.find((c) => c.denoise)?.denoise === 'medium' && s1.ready, JSON.stringify(s1))

// ================= in the window =================
clips = await fresh(noisy)
id = clips[0].id
await act('select', [id])
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'Sound').click(), 1)`)
await sleep(300)
let choice = await evaluate(`[...document.querySelectorAll('.sound-panel .noise-choice button')].map((b) => ({ name: b.textContent.trim(), on: b.classList.contains('on') }))`)
check('the Sound tab has Noise: Off, Light, Medium, Strong, with Off lit', choice.map((c) => c.name).join() === 'Off,Light,Medium,Strong' && choice.find((c) => c.on)?.name === 'Off', JSON.stringify(choice))
await evaluate(`([...document.querySelectorAll('.sound-panel .noise-choice button')].find((b) => b.textContent.trim() === 'Medium').click(), 1)`)
let line = ''
for (let i = 0; i < 50 && !/Cleaned/.test(line); i++) {
  await sleep(200)
  line = await evaluate(`document.querySelector('.sound-panel .noise-line')?.textContent || ''`)
}
p = await state()
check('clicking Medium sets it, and the tab says when the cleaned sound is what you hear', p.clips[0].denoise === 'medium' && /Cleaned\. This is what you hear now, and what is exported/.test(line), line)
const label = await evaluate(`[...document.querySelectorAll('.timeline .clip.t-audio .clip-name')].map((e) => e.textContent).join(' | ')`)
check('the clip on the timeline is marked', /less noise/.test(label) && label.includes(path.basename(noisy)), label)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
await shot('noise')
await evaluate(`([...document.querySelectorAll('.sound-panel .noise-choice button')].find((b) => b.textContent.trim() === 'Off').click(), 1)`)
await sleep(300)
check('Off takes it away again', !('denoise' in (await state()).clips[0]) && !(await evaluate(`!!document.querySelector('.sound-panel .noise-line')`)))
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'AI').click(), 1)`)
await act('newProject')
check('at the end, still nothing but the footage in its folder', footage() === footageBefore, footage())

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
