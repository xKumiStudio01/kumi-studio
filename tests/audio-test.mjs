// Audio tools: volume in dB, the volume line, meters, ducking, loudness (test copy on port 3276).
import { FFMPEG } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/audio`
fs.rmSync(OUT, { recursive: true, force: true })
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
const input = (events) => post('/input', { events })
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
const clipOf = async (id) => (await state()).clips.find((c) => c.id === id)
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol
// mean level (dB) of a stretch of a file
const levelOf = (file, start, dur) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', String(start), '-t', String(dur), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1])
}
const lufsOf = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' })
  const tail = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
  return { lufs: Number((/I:\s+(-?[\d.]+) LUFS/.exec(tail) || [])[1]), peak: Number((/Peak:\s+(-?[\d.]+) dBFS/.exec(tail) || [])[1]) }
}

// test sound: a "voice" (3 s of a 440 Hz tone) and "music" (14 s of a 220 Hz tone, quieter)
const voice = `${OUT}/voice.wav`
const music = `${OUT}/music.wav`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-t', '3', '-i', 'sine=frequency=440:sample_rate=48000', '-af', 'volume=4', '-ac', '2', voice])
execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-t', '14', '-i', 'sine=frequency=220:sample_rate=48000', '-af', 'volume=2', '-ac', '2', music])

const peaky = `${OUT}/peaky.wav`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-t', '3', '-i', 'sine=frequency=330:sample_rate=48000', '-af', "volume='if(between(t,1,1.03),7.2,0.4)':eval=frame", '-ac', '2', peaky])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1280, height: 720, fps: 30 })
await act('importPaths', { paths: [voice, music] })
let p = await state()
const mV = p.media.find((m) => m.name === 'voice.wav').id
const mM = p.media.find((m) => m.name === 'music.wav').id
await act('place', { mediaId: mV, time: 1, audioTrack: 'A1' })
await act('place', { mediaId: mV, time: 8, audioTrack: 'A1' })
await act('place', { mediaId: mM, time: 0, audioTrack: 'A2' })
p = await state()
const [v1, v2] = p.clips.filter((c) => c.mediaId === mV).sort((a, b) => a.start - b.start).map((c) => c.id)
const mu = p.clips.find((c) => c.mediaId === mM).id
check('the test sounds are on the timeline', !!v1 && !!v2 && !!mu, `voice at 1 s and 8 s on A1, music under it on A2`)

// ---- volume in decibels ----
let r = await act('setVolume', { ids: [mu], db: -6 })
let c = await clipOf(mu)
check('setVolume in decibels: -6 dB is half', near(c.volume, 0.5012, 0.001) && r.db === -6, `volume ${c.volume}`)
let msg = ''
try { await act('select', []); await act('setVolume', { db: -3 }) } catch (e) { msg = String(e.message) }
check('with nothing selected it says so', /No audio clip/.test(msg), msg.slice(0, 70))
await act('setVolume', { ids: [mu], db: 0 })

// ---- loudness of a clip ----
let L = await act('measureLoudness', { ids: [v1, mu] })
const rawV = L.clips.find((x) => x.id === v1)
const rawM = L.clips.find((x) => x.id === mu)
check('measureLoudness gives LUFS and peak for each clip', typeof rawV.lufs === 'number' && typeof rawM.lufs === 'number' && near(rawV.lufs - rawM.lufs, 6, 0.6), `voice ${rawV.lufs} LUFS peak ${rawV.peak}, music ${rawM.lufs} LUFS peak ${rawM.peak}`)
await act('setVolume', { ids: [mu], db: -6 })
L = await act('measureLoudness', { ids: [mu] })
check('a quieter clip measures quieter by the same amount', near(L.clips[0].lufs, rawM.lufs - 6, 0.15), `${L.clips[0].lufs} LUFS`)
r = await act('matchLoudness', { ids: [mu], target: -24 })
L = await act('measureLoudness', { ids: [mu] })
check('matchLoudness brings a clip to the target', near(L.clips[0].lufs, -24, 0.15) && near(r.clips[0].after, -24, 0.15), `now ${L.clips[0].lufs} LUFS, volume ${r.clips[0].db} dB`)
await act('importPaths', { paths: [peaky] })
const mP = (await state()).media.find((m) => m.name === 'peaky.wav').id
await act('place', { mediaId: mP, time: 20, audioTrack: 'A3' })
const pk = (await state()).clips.find((x) => x.mediaId === mP).id
const rawP = (await act('measureLoudness', { ids: [pk] })).clips[0]
r = await act('matchLoudness', { ids: [pk], target: -14 })
L = await act('measureLoudness', { ids: [pk] })
check('but never past the ceiling', r.clips[0].limited === true && L.clips[0].peak <= -0.9 && L.clips[0].lufs < -15, `a quiet clip with one loud instant (${rawP.lufs} LUFS, peak ${rawP.peak} dB): asked for -14, stopped at ${L.clips[0].lufs} with its peak at ${L.clips[0].peak} dB`)
await act('select', [pk])
await act('delete')
await act('setVolume', { ids: [v1, v2], db: 0 })
await act('setVolume', { ids: [mu], db: 0 })

// ---- ducking ----
r = await act('duck', { ids: [mu] })
c = await clipOf(mu)
const keys = c.keys?.volume || []
const valueAt = (t) => {
  if (t <= keys[0].t) return keys[0].v
  for (let i = 0; i < keys.length - 1; i++) if (t < keys[i + 1].t) { const u = (t - keys[i].t) / (keys[i + 1].t - keys[i].t); const e = keys[i].ease === 'inout' ? u * u * (3 - 2 * u) : u; return keys[i].v + (keys[i + 1].v - keys[i].v) * e }
  return keys[keys.length - 1].v
}
check('duck finds the two stretches of talking', r.stretches === 2 && keys.length === 8 && /other clips/.test(r.from), `${r.stretches} stretches, ${keys.length} keyframes, from ${r.from}`)
check('the music is down while the voice plays and back up in the pause', near(valueAt(2.5), 0.2512, 0.002) && near(valueAt(9), 0.2512, 0.002) && near(valueAt(6), 1, 0.001) && near(valueAt(0.2), 1, 0.001) && near(valueAt(13), 1, 0.001), `at 2.5 s ${valueAt(2.5).toFixed(3)}, at 6 s ${valueAt(6).toFixed(3)}`)
check('it is already down when the voice starts', near(valueAt(1), 0.2512, 0.002) && valueAt(0.7) > 0.3)
check('the settings are kept with the clip', c.duck?.amount === -12 && c.duck?.fade === 0.4 && c.duck?.gap === 1)
r = await act('duck', { ids: [mu], amount: 18, fade: 0.2, under: ['A1'] })
c = await clipOf(mu)
check('deeper and quicker on request', near(Math.min(...c.keys.volume.map((k) => k.v)), 0.1259, 0.001) && c.duck.fade === 0.2 && c.duck.under?.length === 1)
r = await act('duck', { ids: [mu], gap: 6 })
c = await clipOf(mu)
check('a long "stay down" joins the two stretches into one', r.stretches === 1 && c.keys.volume.length === 4)
msg = ''
try { await act('duck', { ids: [mu], under: ['A9'] }) } catch (e) { msg = String(e.message) }
check('a track that does not exist gives a clear message', /No audio track called A9/.test(msg), msg.slice(0, 60))
await act('duck', { ids: [mu], off: true })
c = await clipOf(mu)
check('duck off puts it back to one even volume', !c.duck && !c.keys?.volume)
await act('undo')
c = await clipOf(mu)
check('and undo brings the ducking back', !!c.duck && c.keys.volume.length === 4)
await act('duck', { ids: [mu], amount: 12, fade: 0.4, gap: 1 })

// ---- the export has the ducking ----
// (voice track muted for this, so only the music is heard)
await evaluate(`[...document.querySelectorAll('.track-head.audio')].find((h) => h.querySelector('.track-name').textContent === 'A1').querySelector('.chip').click()`)
await sleep(200)
const ducked = `${OUT}/ducked.mp4`
await act('exportTo', { path: ducked })
const down = levelOf(ducked, 2, 1.5)
const up = levelOf(ducked, 5.6, 1.2)
check('in the export the music is 12 dB lower under the voice', near(up - down, 12, 0.4), `${down} dB under the voice, ${up} dB in the pause`)
await evaluate(`[...document.querySelectorAll('.track-head.audio')].find((h) => h.querySelector('.track-name').textContent === 'A1').querySelector('.chip').click()`)
await sleep(200)

// ---- loudness of the whole mix, and exporting to a loudness ----
const mix = await act('measureMix')
check('measureMix measures the whole timeline', typeof mix.lufs === 'number' && near(mix.seconds, 14, 0.05) && /LUFS/.test(mix.note), `${mix.lufs} LUFS, peak ${mix.peak} dB. ${mix.note}`)
const plain = `${OUT}/plain.mp4`
await act('exportTo', { path: plain })
const lp = lufsOf(plain)
check('a plain export is as loud as the measurement said', near(lp.lufs, mix.lufs, 0.4), `file ${lp.lufs} LUFS`)
const loud = `${OUT}/loud.mp4`
r = await act('exportTo', { path: loud, loudness: -20 })
const ll = lufsOf(loud)
check('exporting to a loudness lands on it', near(ll.lufs, -20, 0.5) && near(r.loudness.before, mix.lufs, 0.2), `asked -20, file is ${ll.lufs} LUFS (gain ${r.loudness.gain.toFixed(1)} dB)`)
// with the peaky clip in the mix, raising the loudness would push its loud instant over: the ceiling holds it
await act('place', { mediaId: mP, time: 4.5, audioTrack: 'A3' })
const pk2 = (await state()).clips.find((x) => x.mediaId === mP).id
const mix2 = await act('measureMix')
const hot = `${OUT}/hot.mp4`
r = await act('exportTo', { path: hot, loudness: -8 })
const lh = lufsOf(hot)
check('pushed louder than the peaks allow, the ceiling holds them', r.loudness.limited === true && r.loudness.gain > 2 && lh.peak <= 0 && lh.lufs > mix2.lufs + 2, `mix ${mix2.lufs} LUFS with a peak at ${mix2.peak} dB, raised ${r.loudness.gain.toFixed(1)} dB: the file peaks at ${lh.peak} dB, ${lh.lufs} LUFS`)
await act('select', [pk2])
await act('delete')

// ---- the preview: real gain and meters ----
await act('duck', { ids: [mu], off: true })
await act('setVolume', { ids: [mu], db: 0 })
const levelWhilePlaying = async (from) => {
  await act('seek', from)
  await act('play')
  let best = -100
  for (let i = 0; i < 12; i++) {
    await sleep(90)
    const lv = await act('getLevels')
    best = Math.max(best, lv.l, lv.r)
  }
  await act('pause')
  return best
}
const lv0 = await act('getLevels')
const at0 = await levelWhilePlaying(5) // music alone
await act('setVolume', { ids: [mu], db: 6 })
const at6 = await levelWhilePlaying(5)
await act('setVolume', { ids: [mu], db: -12 })
const atM12 = await levelWhilePlaying(5)
check('the meters show the level while it plays', at0 > -40 && at0 < 0, `music alone peaks at ${at0.toFixed(1)} dB (meters live: ${lv0.live})`)
check('a clip louder than 100% really plays louder in the preview', near(at6 - at0, 6, 1), `+6 dB reads ${(at6 - at0).toFixed(1)} dB higher`)
check('and quieter reads quieter', near(atM12 - at0, -12, 1), `${(atM12 - at0).toFixed(1)} dB`)
await act('setVolume', { ids: [mu], db: 0 })
check('the meters are next to the timeline', (await evaluate(`!!document.querySelector('.bottom .meters canvas')`)) === true)

// ---- the volume line on the clip ----
const lines = await evaluate(`document.querySelectorAll('.clip.t-audio .vol-line').length`)
check('every audio clip has a volume line', lines === 3)
const boxOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`)
await evaluate(`document.querySelectorAll('.clip.t-audio').forEach((e, i) => e.setAttribute('data-n', String(i)))`)
const which = await evaluate(`[...document.querySelectorAll('.clip.t-audio')].findIndex((e) => e.getBoundingClientRect().width > 600 || e.textContent.includes('music'))`)
let lb = await boxOf(`.clip.t-audio[data-n="${which}"] .vol-line`)
// the line sits at 0 dB: a quarter of the way down
const lineY = lb.y + lb.h * 0.25
const gx = lb.x + Math.min(lb.w / 2, 200)
await input([
  { type: 'mouseMove', x: gx, y: lineY },
  { type: 'mouseDown', x: gx, y: lineY, button: 'left', clickCount: 1 },
  { type: 'mouseMove', x: gx, y: lineY + 6 },
  { type: 'mouseMove', x: gx, y: lineY + 12 },
  { wait: 80 },
  { type: 'mouseUp', x: gx, y: lineY + 12, button: 'left', clickCount: 1 }
])
await sleep(200)
c = await clipOf(mu)
check('dragging the line down makes the clip quieter', c.volume < 0.6 && c.volume > 0.05 && c.start === 0, `volume now ${c.volume} (the clip did not move)`)
await act('undo')
c = await clipOf(mu)
check('one undo puts it back', c.volume === 1)
lb = await boxOf(`.clip.t-audio[data-n="${which}"] .vol-line`)
const kx = lb.x + 150
await input([
  { type: 'mouseMove', x: kx, y: lineY, modifiers: ['control'] },
  { type: 'mouseDown', x: kx, y: lineY, button: 'left', clickCount: 1, modifiers: ['control'] },
  { wait: 60 },
  { type: 'mouseUp', x: kx, y: lineY, button: 'left', clickCount: 1, modifiers: ['control'] }
])
await sleep(200)
c = await clipOf(mu)
check('Ctrl+click on the line adds a keyframe there', c.keys?.volume?.length === 1 && near(c.keys.volume[0].v, 1, 0.001), JSON.stringify(c.keys?.volume))
const pts = await evaluate(`document.querySelectorAll('.clip.t-audio .vol-point').length`)
check('and it shows as a point on the line', pts === 1)
const pb = await boxOf('.vol-point')
await input([
  { type: 'mouseMove', x: pb.x + 4, y: pb.y + 4 },
  { type: 'mouseDown', x: pb.x + 4, y: pb.y + 4, button: 'left', clickCount: 1 },
  { type: 'mouseMove', x: pb.x + 30, y: pb.y + 14 },
  { type: 'mouseMove', x: pb.x + 54, y: pb.y + 20 },
  { wait: 80 },
  { type: 'mouseUp', x: pb.x + 54, y: pb.y + 20, button: 'left', clickCount: 1 }
])
await sleep(200)
const before = c.keys.volume[0]
c = await clipOf(mu)
check('dragging the point moves it later and lower', c.keys.volume[0].t > before.t + 0.05 && c.keys.volume[0].v < 0.6, JSON.stringify(c.keys.volume))
const pb2 = await boxOf('.vol-point')
await input([
  { type: 'mouseMove', x: pb2.x + 4, y: pb2.y + 4, modifiers: ['alt'] },
  { type: 'mouseDown', x: pb2.x + 4, y: pb2.y + 4, button: 'left', clickCount: 1, modifiers: ['alt'] },
  { type: 'mouseUp', x: pb2.x + 4, y: pb2.y + 4, button: 'left', clickCount: 1, modifiers: ['alt'] }
])
await sleep(200)
c = await clipOf(mu)
check('Alt+click removes it', !c.keys?.volume)

// ---- the Sound settings, on the right-hand side ----
await act('select', [mu])
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent === 'Sound').click()`)
await sleep(1500)
const text = await evaluate(`document.querySelector('.sound-panel').innerText`)
check('the Sound side shows volume in dB and the loudness', /0\.0 dB/.test(text) && /-?[\d.]+ LUFS · peak -?[\d.]+ dB/.test(text), (/-?[\d.]+ LUFS[^\n]*/.exec(text) || [''])[0])
await evaluate(`[...document.querySelectorAll('.sound-panel button')].find((b) => b.textContent === 'Duck under talking').click()`)
await sleep(300)
c = await clipOf(mu)
const text2 = await evaluate(`document.querySelector('.sound-panel').innerText`)
check('"Duck under talking" ducks the selected music', !!c.duck && c.keys?.volume?.length === 8 && /Ducked under 2 stretches/.test(text2))
const labels = await evaluate(`[...document.querySelectorAll('.sound-panel .slider span:first-child')].map((e) => e.textContent)`)
check('and then shows its settings', ['Drop by', 'Fade', 'Ignore pauses'].every((l) => labels.includes(l)), labels.join(', '))
await evaluate(`(() => { const row = [...document.querySelectorAll('.sound-panel .slider')].find((r) => r.querySelector('span').textContent === 'Drop by'); const el = row.querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '20'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await sleep(250)
c = await clipOf(mu)
check('moving "Drop by" re-does the ducking deeper', c.duck.amount === -20 && near(Math.min(...c.keys.volume.map((k) => k.v)), 0.1, 0.001))
await act('seek', 4)
await sleep(300)
await shot('audio-tools')
await evaluate(`[...document.querySelectorAll('.sound-panel button')].find((b) => b.textContent === 'Match loudness').click()`)
await sleep(1200)
const text3 = await evaluate(`document.querySelector('.sound-panel').innerText`)
check('"Match loudness" reports what it did', /Now -14(\.0)? LUFS|as loud as it goes/.test(text3), (/Now [^\n]*/.exec(text3) || [''])[0])
await evaluate(`[...document.querySelectorAll('.sound-panel button')].find((b) => b.textContent === 'Remove ducking').click()`)
await sleep(250)
c = await clipOf(mu)
check('"Remove ducking" takes it off', !c.duck && !c.keys?.volume)
await act('select', [mu])
await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent === 'Clip').click()`)
await sleep(250)
const clipTab = await evaluate(`document.querySelector('.side .inspector').innerText`)
check('the Clip tab no longer has the sound settings, only a pointer to them', !/Duck under talking|Match loudness/.test(clipTab) && /under\s+Sound/.test(clipTab))
await act('select', [])
await sleep(250)
check('with nothing selected the Sound side still measures the whole mix', /Measure the mix/.test(await evaluate(`document.querySelector('.sound-panel').innerText`)))
await evaluate(`[...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.startsWith('AI')).click()`)
await sleep(250)
check('and the AI side comes back with one click', (await evaluate(`!!document.querySelector('.rightcol .ai .feed')`)) === true)
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
