// The sound mixer: each audio track's volume, pan, Mute, Solo, EQ and compressor, and the master
// volume. The heart of it: a file rendered through the PREVIEW's own track chain is compared,
// sample by sample, with what the EXPORT makes of the same settings. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'mixer']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/mixer`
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
// how loud one side of a file is: its average and its highest point, in dB
const loud = (file, side = 0, from = 0, len = 0) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', ...(len ? ['-ss', String(from), '-t', String(len)] : []), '-i', file, '-vn', '-af', `pan=mono|c0=c${side},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' })
  return { mean: Number((/mean_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1]), max: Number((/max_volume: (-?[\d.]+) dB/.exec(r.stderr) || [])[1]) }
}
const make = (file, expr, seconds = 6) => {
  if (!fs.existsSync(file)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs='${expr}':s=48000:d=${seconds}`, '-c:a', 'pcm_s16le', file])
}
const tone = (hz, amp = 0.5) => `${amp}*sin(2*PI*${hz}*t)|${amp}*sin(2*PI*${hz}*t)`
// bursts of five pitches, different on the two sides: something for the EQ and the compressor to work on
const busy = `${OUT}/busy.wav`
make(busy, `(0.2+0.8*lt(mod(t,1.2),0.5))*(0.10*sin(2*PI*60*t)+0.09*sin(2*PI*250*t)+0.08*sin(2*PI*1000*t)+0.05*sin(2*PI*4000*t)+0.03*sin(2*PI*10000*t))|(0.2+0.8*lt(mod(t+0.3,0.9),0.4))*(0.05*sin(2*PI*60*t)+0.07*sin(2*PI*250*t)+0.10*sin(2*PI*1000*t)+0.06*sin(2*PI*4000*t)+0.02*sin(2*PI*10000*t))`)
// (quiet enough that a lift of 8 dB still fits under the ceiling)
const low = `${OUT}/low60q.wav`
const mid = `${OUT}/mid1kq.wav`
const high = `${OUT}/high8kq.wav`
const a440 = `${OUT}/a440.wav`
const one440 = `${OUT}/one440.wav`
const two1k = `${OUT}/two1k.wav`
make(low, tone(60, 0.25))
make(mid, tone(1000, 0.25))
make(high, tone(8000, 0.25))
make(a440, tone(440))
// (two tones that still fit under the ceiling when they play together)
make(one440, tone(440, 0.4))
make(two1k, tone(1000, 0.4))
const LV = 20 * Math.log10(0.4) // where a meter stands for those: about -8 dB

// Render `clips` through the preview's own track chain (and a master gain) without playing them,
// and compare with an exported file. Returns how far apart they are: snr in dB (higher = closer;
// 16-bit files cannot do better than about 90).
const compare = (exported, track, clips, master = 1) =>
  evaluate(`(async () => {
    const kit = window.__vedit.soundKit
    const url = (p) => 'media://file/?p=' + encodeURIComponent(p)
    const dec = new OfflineAudioContext(2, 1, 48000)
    const load = async (p) => dec.decodeAudioData(await (await fetch(url(p))).arrayBuffer())
    const exp = await load(${JSON.stringify(exported)})
    const off = new OfflineAudioContext(2, exp.length, 48000)
    const squeeze = await kit.loadCompressor(off)
    const chain = new kit.TrackChain(off, () => squeeze)
    chain.set(${JSON.stringify(track)}, true, false)
    const m = off.createGain()
    m.gain.value = ${master}
    chain.output.connect(m)
    m.connect(off.destination)
    for (const c of ${JSON.stringify(clips)}) {
      const b = off.createBufferSource()
      b.buffer = await load(c.path)
      const g = off.createGain()
      g.gain.value = c.gain ?? 1
      b.connect(g)
      g.connect(chain.input)
      b.start(c.at || 0, c.in || 0, c.len)
    }
    const out = await off.startRendering()
    let worst = 0, se = 0, ss = 0
    for (const ch of [0, 1]) {
      const a = out.getChannelData(ch), b = exp.getChannelData(ch)
      for (let i = 0; i < b.length; i++) {
        const d = a[i] - b[i]
        se += d * d
        ss += b[i] * b[i]
        if (Math.abs(d) > worst) worst = Math.abs(d)
      }
    }
    return { snr: se > 0 ? 10 * Math.log10(ss / se) : 120, worst, level: 10 * Math.log10(ss / (2 * exp.length) + 1e-20), compressor: squeeze, seconds: exp.length / 48000 }
  })()`)

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

// ================= one clip on A1: the preview's chain against the export =================
const fps = 30
const fresh = async (files) => {
  await act('newProject')
  await act('setSettings', { width: 640, height: 360, fps })
  await act('importPaths', { paths: files })
  const p = await state()
  return Object.fromEntries(p.media.map((m) => [m.name, m.id]))
}
let ids = await fresh([busy])
await act('insertFromSource', { mediaId: ids['busy.wav'], in: 0, out: 5, at: 0 })
let p = await state()
check('the sound landed on A1', p.clips.length === 1 && p.clips[0].trackId === 'A1', p.clips.map((c) => c.trackId).join())
const trackNow = async (id = 'A1') => (await state()).tracks.find((t) => t.id === id)
const one = [{ path: busy, at: 0, in: 0, len: 5 }]
const versus = async (label, settings, floor, master) => {
  await act('setTrackMix', { track: 'A1', reset: true })
  if (Object.keys(settings).length) await act('setTrackMix', { track: 'A1', ...settings })
  if (master !== undefined) await act('setMaster', { db: master })
  const file = `${OUT}/${label.replace(/[^a-z0-9]+/gi, '-')}.wav`
  await act('exportTo', { path: file, format: 'wav', loudness: null })
  const r = await compare(file, await trackNow(), one, master !== undefined ? Math.pow(10, master / 20) : 1)
  // (a 16-bit file is exact to about 0.000015; "agree" = never further apart than a few of those steps)
  check(`${label}: the preview's chain and the export agree`, r.snr > floor && r.worst < 2e-4 && near(r.seconds, 5, 0.01), `${r.snr.toFixed(1)} dB apart, at most ${r.worst.toExponential(1)} (level ${r.level.toFixed(1)} dB, ${r.seconds.toFixed(2)} s, ${(await state()).clips.length} clip on the timeline)`)
  if (master !== undefined) await act('setMaster', { db: 0 })
  return { file, ...r }
}
const plain = await versus('nothing set', {}, 80)
const quiet = await versus('volume -6 dB', { db: -6 }, 65)
check('-6 dB on the fader is 6 dB less in the export', near(plain.level - quiet.level, 6.02, 0.1), `${(plain.level - quiet.level).toFixed(2)} dB`)
const left = await versus('pan 60% left', { pan: -0.6 }, 65)
check('panned left, the right side is quieter and the left untouched', near(loud(left.file, 0).mean, loud(plain.file, 0).mean, 0.1) && loud(plain.file, 1).mean - loud(left.file, 1).mean > 3, `left ${loud(left.file, 0).mean} / ${loud(plain.file, 0).mean}, right ${loud(left.file, 1).mean} / ${loud(plain.file, 1).mean}`)
await versus('low cut 120 Hz', { eq: { lowCut: 120 } }, 60)
await versus('bass +6', { eq: { low: 6, lowFreq: 150 } }, 60)
await versus('mid -8 at 1 kHz', { eq: { mid: -8, midFreq: 1000, midQ: 2 } }, 60)
await versus('treble +5', { eq: { high: 5, highFreq: 6000 } }, 60)
await versus('all four bands', { eq: { lowCut: 90, low: -3, lowFreq: 200, mid: 4, midFreq: 3500, midQ: 1.2, high: 2.5 } }, 60)
const squeezed = await versus('compressor, strong', { comp: 'Voice: strong' }, 55)
check("the preview's compressor program loaded", squeezed.compressor === true)
await versus('compressor, fast and hard', { comp: { threshold: -30, ratio: 12, attack: 1, release: 60, makeup: 6 } }, 55)
await versus('compressor, slow', { comp: { threshold: -24, ratio: 3, attack: 80, release: 900, makeup: 0 } }, 55)
await versus('everything at once, and the master', { db: -3, pan: 0.35, eq: 'Voice: clearer', comp: 'Voice: gentle' }, 55, -4)
// the compressor really squeezes: the loud bursts come down more than the quiet stretches
await act('setTrackMix', { track: 'A1', reset: true })
await act('setTrackMix', { track: 'A1', comp: { threshold: -30, ratio: 8, attack: 2, release: 80, makeup: 0 } })
const hard = `${OUT}/hard.wav`
await act('exportTo', { path: hard, format: 'wav', loudness: null })
const burst = loud(plain.file, 0, 0.1, 0.35).mean - loud(hard, 0, 0.1, 0.35).mean
const calm = loud(plain.file, 0, 0.75, 0.35).mean - loud(hard, 0, 0.75, 0.35).mean
check('a compressor turns the loud part down more than the quiet part', burst > 4 && burst > calm + 3, `loud part -${burst.toFixed(1)} dB, quiet part -${calm.toFixed(1)} dB`)
// two clips on a track with an EQ and a compressor: the track works on them together
await act('setTrackMix', { track: 'A1', reset: true })
await act('newProject')
ids = await fresh([busy])
await act('insertFromSource', { mediaId: ids['busy.wav'], in: 0, out: 2, at: 0 })
await act('insertFromSource', { mediaId: ids['busy.wav'], in: 1, out: 3, at: 3 })
await act('setTrackMix', { track: 'A1', eq: { low: 4, mid: -3 }, comp: 'Voice: strong', db: -2 })
const two = `${OUT}/two.wav`
await act('exportTo', { path: two, format: 'wav', loudness: null })
let r = await compare(two, await trackNow(), [{ path: busy, at: 0, in: 0, len: 2 }, { path: busy, at: 3, in: 1, len: 2 }])
check('two clips on a track with EQ and compressor: preview chain and export agree', r.snr > 50 && near(r.seconds, 5, 0.01), `${r.snr.toFixed(1)} dB`)

// ================= what the EQ does to each pitch =================
ids = await fresh([low, mid, high])
await act('insertFromSource', { mediaId: ids['low60q.wav'], in: 0, out: 2, at: 0 })
await act('insertFromSource', { mediaId: ids['mid1kq.wav'], in: 0, out: 2, at: 2 })
await act('insertFromSource', { mediaId: ids['high8kq.wav'], in: 0, out: 2, at: 4 })
const three = async (name, settings) => {
  await act('setTrackMix', { track: 'A1', reset: true })
  if (settings) await act('setTrackMix', { track: 'A1', ...settings })
  const file = `${OUT}/eq-${name}.wav`
  await act('exportTo', { path: file, format: 'wav', loudness: null })
  return [loud(file, 0, 0.3, 1.4).mean, loud(file, 0, 2.3, 1.4).mean, loud(file, 0, 4.3, 1.4).mean]
}
const flat = await three('flat', null)
const d = (now) => now.map((v, i) => v - flat[i])
let e = d(await three('bass', { eq: { low: 6 } }))
check('Bass +6 lifts the low tone about 6 dB and leaves the others', e[0] > 4.5 && e[0] < 6.3 && Math.abs(e[1]) < 0.4 && Math.abs(e[2]) < 0.3, e.map((x) => x.toFixed(1)).join(' / '))
e = d(await three('treble', { eq: { high: -9 } }))
check('Treble -9 lowers the high tone and leaves the others', e[2] < -3.5 && e[2] > -9.3 && Math.abs(e[0]) < 0.3 && Math.abs(e[1]) < 0.5, e.map((x) => x.toFixed(1)).join(' / '))
e = d(await three('mid', { eq: { mid: 8, midFreq: 1000 } }))
check('Mid +8 at 1 kHz lifts the middle tone 8 dB and hardly touches the others', near(e[1], 8, 0.4) && Math.abs(e[0]) < 0.5 && Math.abs(e[2]) < 0.8, e.map((x) => x.toFixed(1)).join(' / '))
e = d(await three('lowcut', { eq: { lowCut: 240 } }))
check('Low cut at 240 Hz takes the 60 Hz tone away (about 24 dB) and leaves the others', e[0] < -20 && Math.abs(e[1]) < 0.3 && Math.abs(e[2]) < 0.3, e.map((x) => x.toFixed(1)).join(' / '))
e = d(await three('off', { eq: { mid: 8, off: true } }))
check('an EQ that is switched off changes nothing, and keeps its settings', e.every((x) => Math.abs(x) < 0.1) && (await trackNow()).eq.mid === 8 && (await trackNow()).eq.off === true)

// ================= Mute, Solo, the master =================
ids = await fresh([one440, two1k])
await act('insertFromSource', { mediaId: ids['one440.wav'], in: 0, out: 3, at: 0, audio: 'A1' })
await act('insertFromSource', { mediaId: ids['two1k.wav'], in: 0, out: 3, at: 0, audio: 'A2', mode: 'overwrite' })
p = await state()
check('one tone on A1 and one on A2, playing together', p.clips.map((c) => c.trackId).sort().join() === 'A1,A2' && p.clips.every((c) => c.start === 0), p.clips.map((c) => `${c.trackId}:${c.start}`).join())
const out = async (name) => {
  const file = `${OUT}/${name}.wav`
  await act('exportTo', { path: file, format: 'wav', loudness: null })
  return file
}
const both = await out('both')
await act('setTrackMix', { track: 'A1', mute: true })
const onlyA2 = await out('a1-muted')
await act('setTrackMix', { track: 'A1', mute: false })
let rr = await act('setTrackMix', { track: 'A2', solo: true })
let mx = await act('getMixer')
check('Solo on A2: only A2 is heard', rr.heard.join() === 'A2' && mx.solo.join() === 'A2' && mx.tracks.find((t) => t.name === 'A1').heard === false && mx.tracks.find((t) => t.name === 'A2').heard === true, JSON.stringify(mx.tracks.map((t) => [t.name, t.heard])))
const soloA2 = await out('a2-solo')
// (one file minus the other: what is left is how they differ)
const same = (a, b) => spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-filter_complex', '[1:a]volume=-1[n];[0:a][n]amix=inputs=2:normalize=0,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
const gap = (a, b) => Number((/max_volume: (-?[\d.]+) dB/.exec(same(a, b)) || [])[1])
check('the export with A2 on Solo is the export with A1 muted', gap(onlyA2, soloA2) < -80 && gap(both, soloA2) > -30, `${gap(onlyA2, soloA2)} dB of difference (against ${gap(both, soloA2)} for the full mix)`)
const mixSolo = await act('measureMix')
await act('setTrackMix', { track: 'A2', mute: true })
mx = await act('getMixer')
check('a muted track stays silent even on Solo, and the others stay silent with it', mx.tracks.every((t) => !t.heard) && mx.solo.join() === 'A2', JSON.stringify(mx.tracks.map((t) => [t.name, t.heard])))
await act('setTrackMix', { track: 'all', solo: false, mute: false })
mx = await act('getMixer')
check('"all" switches Solo and Mute off everywhere', mx.solo.length === 0 && mx.tracks.every((t) => t.heard && !t.solo && !t.muted))
const mixBoth = await act('measureMix')
check('measuring the mix follows Solo', mixBoth.lufs > mixSolo.lufs + 1.5, `${mixSolo.lufs} LUFS on Solo, ${mixBoth.lufs} with both`)
await act('setMaster', { db: -6 })
const down = await out('master-6')
const mixDown = await act('measureMix')
check('the master at -6 dB makes the whole export 6 dB quieter, and the measured mix too', near(loud(both, 0).mean - loud(down, 0).mean, 6.02, 0.15) && near(mixBoth.lufs - mixDown.lufs, 6, 0.3), `${(loud(both, 0).mean - loud(down, 0).mean).toFixed(2)} dB, ${mixBoth.lufs} -> ${mixDown.lufs} LUFS`)
await act('setSettings', { width: 1280, height: 720, fps })
check('changing the frame size keeps the master volume', (await act('getMixer')).master.db === -6 && (await state()).settings.width === 1280)
await act('setMaster', 0)
check('the master back at 0 dB leaves nothing behind in the project', !('master' in (await state()).settings))
await act('setTrackMix', { track: 'A1', pan: -1 })
const hardLeft = await out('a1-left')
await act('setTrackMix', { track: 'A1', mute: false, reset: true })
// (A2's tone still plays on both sides; A1's is gone from the right)
await act('setTrackMix', { track: 'A2', mute: true })
await act('setTrackMix', { track: 'A1', pan: -1 })
const leftOnly = await out('a1-left-alone')
check('panned all the way left, nothing of it is on the right', loud(leftOnly, 1).max < -80 && near(loud(leftOnly, 0).mean, loud(onlyA2, 0).mean, 3) && fs.existsSync(hardLeft), `right ${loud(leftOnly, 1).max} dB, left ${loud(leftOnly, 0).mean} dB`)
await act('setTrackMix', { track: 'all', reset: true, mute: false })

// ================= the live preview: the meters show what each track is doing =================
// (the same wiring the speakers get: these numbers come from the sound that is playing)
const listen = async (ms = 900) => {
  await act('seek', 0.2)
  await act('play')
  await sleep(500)
  const best = { tracks: {}, l: -100, r: -100 }
  const until = Date.now() + ms
  while (Date.now() < until) {
    const m = await act('getMixer')
    const lv = await act('getLevels')
    for (const t of m.tracks) best.tracks[t.name] = Math.max(best.tracks[t.name] ?? -100, t.level)
    best.l = Math.max(best.l, lv.l)
    best.r = Math.max(best.r, lv.r)
    await sleep(40)
  }
  await act('pause')
  await sleep(150)
  return best
}
let lv = await listen()
const live = (await act('getLevels')).live
if (!live) console.log('(this computer has no sound output for the test copy: the live checks are skipped)')
else {
  check('playing: each track shows its level', near(lv.tracks.A1, LV, 1) && near(lv.tracks.A2, LV, 1) && lv.tracks.A3 < -80, JSON.stringify(lv))
  await act('setTrackMix', { track: 'A1', db: -12 })
  lv = await listen()
  check('the fader at -12 dB: that track plays 12 dB lower, the other as before', near(lv.tracks.A1, LV - 12, 1) && near(lv.tracks.A2, LV, 1), JSON.stringify(lv.tracks))
  await act('setTrackMix', { track: 'A1', db: 0, solo: true })
  lv = await listen()
  check('Solo on A1: A2 goes quiet in the preview', near(lv.tracks.A1, LV, 1) && lv.tracks.A2 < -80, JSON.stringify(lv.tracks))
  await act('setTrackMix', { track: 'A1', solo: false, mute: true })
  lv = await listen()
  check('Mute on A1: it goes quiet, A2 plays', lv.tracks.A1 < -80 && near(lv.tracks.A2, LV, 1), JSON.stringify(lv.tracks))
  await act('setTrackMix', { track: 'A1', mute: false })
  await act('setTrackMix', { track: 'A2', mute: true })
  await act('setTrackMix', { track: 'A1', pan: 1 })
  lv = await listen()
  check('panned right: the left meter falls away', lv.l < -70 && near(lv.r, LV, 1), `L ${lv.l.toFixed(1)}  R ${lv.r.toFixed(1)}`)
  await act('setTrackMix', { track: 'A1', pan: 0 })
  await act('setMaster', { db: -9 })
  lv = await listen()
  check('the master at -9 dB lowers the main meters, not the track meter', near(lv.l, LV - 9, 1) && near(lv.tracks.A1, LV, 1), `main ${lv.l.toFixed(1)}, track ${lv.tracks.A1}`)
  await act('setMaster', { db: 0 })
  await act('setTrackMix', { track: 'A1', eq: { lowCut: 500, mid: -18, midFreq: 440, midQ: 1 } })
  lv = await listen()
  check('an EQ is heard in the preview (a dip where the tone is)', lv.tracks.A1 < LV - 12, `${lv.tracks.A1} dB`)
  await act('setTrackMix', { track: 'A1', eq: null, comp: { threshold: -40, ratio: 20, attack: 1, release: 50, makeup: 0 } })
  const mxc = await act('getMixer')
  lv = await listen(1200)
  check('a compressor is heard in the preview', mxc.compressorInPreview === true && lv.tracks.A1 < LV - 12, `${lv.tracks.A1} dB (it loaded: ${mxc.compressorInPreview})`)
  // the Mixer can tell whether a compressor is doing anything
  const squeezeNow = async () => {
    await act('seek', 0.2)
    await act('play')
    await sleep(700)
    let most = 0
    for (let i = 0; i < 8; i++) {
      most = Math.max(most, (await act('getMixer')).tracks[0].squeeze)
      await sleep(50)
    }
    await act('pause')
    await sleep(150)
    return most
  }
  let sq = await squeezeNow()
  check('while it works, the Mixer knows by how much it turns the sound down', sq > 15 && sq < 40, `${sq} dB`)
  await act('setTrackMix', { track: 'A1', comp: { threshold: 0, ratio: 4, attack: 10, release: 100, makeup: 0 } })
  sq = await squeezeNow()
  check('a compressor whose threshold the sound never reaches is seen to do nothing', sq === 0, `${sq} dB`)
  await act('setTrackMix', { track: 'all', reset: true, mute: false })
}

// ================= a sequence used as a clip brings its own mixer =================
ids = await fresh([a440])
await act('insertFromSource', { mediaId: ids['a440.wav'], in: 0, out: 3, at: 0 })
p = await state()
const nest = await act('sequenceFromClips', { ids: [p.clips[0].id], name: 'Inside' })
await act('openSequence', { id: nest.id })
await act('setTrackMix', { track: 'A1', db: -10 })
await act('setMaster', { db: -2 })
check('the sequence inside has its own mixer', (await act('getMixer')).tracks[0].db === -10 && (await act('getMixer')).master.db === -2)
const first = (await act('listSequences')).find((s) => s.name !== 'Inside')
await act('openSequence', { id: first.id })
mx = await act('getMixer')
check('the outer sequence keeps its own (untouched) mixer', mx.tracks.every((t) => t.db === 0) && mx.master.db === 0, JSON.stringify(mx.master))
await act('setTrackMix', { track: 'A1', db: -4 })
const nested = await out('nested')
const bare = loud(a440, 0, 0.5, 2).mean
check('exported: the inner track (-10), the inner master (-2) and the outer track (-4) all count', near(bare - loud(nested, 0, 0.5, 2).mean, 16, 0.3), `${(bare - loud(nested, 0, 0.5, 2).mean).toFixed(2)} dB lower`)
if (live) {
  lv = await listen()
  check('and the preview plays it at the same level', near(lv.l, -22, 1.2) && near(lv.tracks.A1, -22, 1.2), `main ${lv.l.toFixed(1)}, track ${lv.tracks.A1}`)
}

// ================= commands and their rules =================
ids = await fresh([a440])
await act('insertFromSource', { mediaId: ids['a440.wav'], in: 0, out: 3, at: 0 })
check('a video track is refused, in words', /V1 is a video track/.test(await failsWith('setTrackMix', { track: 'V1', db: -3 })))
const unknown = await failsWith('setTrackMix', { track: 'A9', db: -3 })
check('an unknown track: the message lists the audio tracks', /No track called "A9"/.test(unknown) && unknown.includes('A1'), unknown)
check('an unknown EQ preset lists the presets', /No EQ preset called "nope"/.test(await failsWith('setTrackMix', { track: 'A1', eq: 'nope' })) && /Voice: clearer/.test(await failsWith('setTrackMix', { track: 'A1', eq: 'nope' })))
check('an unknown compressor preset lists the presets', /Voice: gentle/.test(await failsWith('setTrackMix', { track: 'A1', comp: 'nope' })))
check('nothing to change is said so', /Nothing to change/.test(await failsWith('setTrackMix', { track: 'A1' })))
const presets = await act('listMixPresets')
check('the presets are listed with what they are for', presets.eq.length >= 5 && presets.compressor.length >= 4 && presets.eq.every((x) => x.what && x.settings))
await act('setTrackMix', { track: 'A1', db: null })
check('db: null is silent', (await act('getMixer')).tracks[0].db === null && (await trackNow()).volume === 0)
await act('setTrackMix', { track: 'A1', db: 20, pan: -3 })
check('values are kept inside their range (+12 dB, all the way left)', (await act('getMixer')).tracks[0].db === 12 && (await trackNow()).pan === -1)
await act('setTrackMix', { track: 'A1', eq: 'Voice: clearer', comp: true })
let t = await trackNow()
check('a preset by name, and "comp: true" for the usual compressor', t.eq.lowCut === 80 && t.eq.mid === 3 && t.comp.threshold === -18 && t.comp.ratio === 3)
await act('setTrackMix', { track: 'A1', eq: 'Rumble off' })
t = await trackNow()
check('a preset replaces the EQ that was there', t.eq.lowCut === 100 && t.eq.mid === undefined && t.eq.low === undefined)
await act('setTrackMix', { track: 'A1', eq: { mid: 2 } })
t = await trackNow()
check('settings by hand go on top of what is there', t.eq.lowCut === 100 && t.eq.mid === 2)
await act('undo')
check('one undo takes one change back', (await trackNow()).eq.mid === undefined && (await trackNow()).eq.lowCut === 100)
const saved = `${OUT}/mixer.vedit`
fs.rmSync(saved, { force: true })
await act('setMaster', { db: -1.5 })
const wantTrack = JSON.stringify(await trackNow())
await act('saveTo', saved)
await act('newProject')
await act('open', saved)
check('the mixer is saved with the project', JSON.stringify(await trackNow()) === wantTrack && (await act('getMixer')).master.db === -1.5)
await act('setTrackMix', { track: 'A1', reset: true })
await act('setMaster', { db: 0 })
t = await trackNow()
check('reset leaves a plain track: nothing of the mixer stays in the project', !('volume' in t) && !('pan' in t) && !('eq' in t) && !('comp' in t) && !('solo' in t))

// ================= in the window =================
await act('setTrackMix', { track: 'A1', db: -3, eq: 'Voice: clearer', comp: 'Voice: gentle' })
const hasMark = await evaluate(`[...document.querySelectorAll('button.tool')].filter((b) => b.textContent.trim() === 'Mixer').map((b) => b.className)[0] || ''`)
check('the Mixer button shows that something is set, while the Mixer is closed', /has/.test(hasMark), hasMark)
await evaluate(`([...document.querySelectorAll('button.tool')].find((b) => b.textContent.trim() === 'Mixer').click(), 1)`)
await sleep(300)
let ui = await evaluate(`(() => { const m = document.querySelector('.mixer'); if (!m) return null; return { strips: [...m.querySelectorAll('.mix-strip')].map((s) => ({ name: s.dataset.track, db: s.querySelector('.mix-db')?.textContent, tags: [...s.querySelectorAll('.mix-fx .tag.on')].map((x) => x.textContent.trim()), chosen: s.classList.contains('chosen') })), tools: [...m.querySelectorAll('.mix-tool-head b')].map((b) => b.textContent) } })()`)
check('the Mixer opens with a strip for each audio track and the master', !!ui && ui.strips.map((s) => s.name).join() === 'A1,A2,A3,Master' && ui.strips[0].db === '-3.0 dB' && ui.strips[0].tags.join() === 'EQ,Comp', JSON.stringify(ui))
check('it shows the EQ and the compressor of the first track', !!ui && ui.strips[0].chosen && ui.tools.join() === 'EQ · A1,Compressor')
await act('seek', 1)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
await shot('mixer')
const strip = (name) => `[...document.querySelectorAll('.mixer .mix-strip')].find((s) => s.dataset.track === ${JSON.stringify(name)})`
await evaluate(`(${strip('A2')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), 1)`)
await sleep(200)
ui = await evaluate(`[...document.querySelectorAll('.mixer .mix-tool-head b')].map((b) => b.textContent)`)
check('clicking another strip shows that track', ui.join() === 'EQ · A2,Compressor', ui.join())
await evaluate(`(${strip('A2')}.querySelector('.chip.solo').click(), 1)`)
await sleep(200)
let note = await evaluate(`document.querySelector('.mix-solo-note')?.textContent || ''`)
check('the S button puts the track on Solo, and the Mixer says what that means', (await trackNow('A2')).solo === true && /Solo is on for A2: the other tracks are silent, in the export too/.test(note), note)
const headSolo = await evaluate(`[...document.querySelectorAll('.track-head.audio')].map((h) => ({ name: h.querySelector('.track-name').textContent.trim(), on: !!h.querySelector('.chip.solo.on') }))`)
check('the track on the timeline shows its Solo too', headSolo.find((h) => h.name === 'A2')?.on === true && headSolo.find((h) => h.name === 'A1')?.on === false, JSON.stringify(headSolo))
await evaluate(`(document.querySelector('.mix-solo-note button').click(), 1)`)
await sleep(200)
check('"Solo off" clears it', !(await trackNow('A2')).solo && !(await evaluate(`!!document.querySelector('.mix-solo-note')`)))
await evaluate(`([...document.querySelectorAll('.track-head.audio')].find((h) => h.querySelector('.track-name').textContent.trim() === 'A3').querySelector('.chip.solo').click(), 1)`)
await sleep(200)
check('the S button on the timeline works as well', (await trackNow('A3')).solo === true)
await act('showDialog', 'export')
await sleep(300)
const warned = await evaluate(`document.querySelector('.export-solo')?.textContent || ''`)
check('the Export window warns that Solo is on', /Solo is on for A3: the other audio tracks will not be in this export/.test(warned), warned)
await act('setTrackMix', { track: 'all', solo: false })
await sleep(200)
check('and stops warning once Solo is off', !(await evaluate(`!!document.querySelector('.export-solo')`)))
await act('showDialog', null)
await sleep(200)
// a fader: dragging is one undo step
const setRange = (find, value) =>
  evaluate(`(() => { const i = ${find}; if (!i) return 0; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const v of ${JSON.stringify(value)}) { set.call(i, String(v)); i.dispatchEvent(new Event('input', { bubbles: true })) } i.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return 1 })()`)
await setRange(`${strip('A2')}.querySelector('.vfader')`, [-2, -5, -8])
await sleep(200)
check('dragging a fader sets the volume', near((await act('getMixer')).tracks[1].db, -8, 0.05), `${(await act('getMixer')).tracks[1].db}`)
await act('undo')
check('and the whole drag is one undo', (await act('getMixer')).tracks[1].db === 0)
await setRange(`${strip('Master')}.querySelector('.vfader')`, [-3])
await sleep(200)
check('the master fader sets the master', near((await act('getMixer')).master.db, -3, 0.05))
await evaluate(`(${strip('Master')}.querySelector('.vfader').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 1)`)
await sleep(200)
check('double-click puts a fader back at 0 dB', (await act('getMixer')).master.db === 0)
await setRange(`${strip('A2')}.querySelector('.mix-pan input')`, [40])
await sleep(200)
check('the pan slider pans', (await trackNow('A2')).pan === 0.4 && /40% right/.test(await evaluate(`${strip('A2')}.querySelector('.mix-pan span').textContent`)))
await setRange(`${strip('A2')}.querySelector('.mix-pan input')`, [2])
await sleep(200)
check('and catches in the middle', !('pan' in (await trackNow('A2'))))
// a preset from the list, a slider, and taking it off
const choose = (n, value) => evaluate(`(() => { const s = document.querySelectorAll('.mixer .mix-tool-head select')[${n}]; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; s.focus(); set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return 1 })()`)
await choose(0, 'Music under a voice')
await sleep(200)
check('an EQ preset from the list is put on the chosen track', (await trackNow('A2')).eq?.mid === -4 && (await trackNow('A2')).eq?.midFreq === 2500)
const listShows = (n) => evaluate(`(() => { const s = document.querySelectorAll('.mixer .mix-tool-head select')[${n}]; return s.options[s.selectedIndex].textContent })()`)
const focusOn = () => evaluate(`document.activeElement?.tagName || ''`)
check('after choosing from a list the keyboard is back with the timeline (Ctrl+Z and Space work at once)', (await focusOn()) === 'BODY', await focusOn())
// (a real key press, as from the keyboard)
await post('/input', { events: [{ type: 'keyDown', keyCode: 'Z', modifiers: ['control'] }, { type: 'keyUp', keyCode: 'Z', modifiers: ['control'] }, { wait: 250 }] })
check('Ctrl+Z right after it undoes the preset', !(await trackNow('A2')).eq, JSON.stringify((await trackNow('A2')).eq || null))
await act('redo')
check('the list then shows which preset is on', (await listShows(0)) === 'Music under a voice' && (await act('getMixer')).tracks[1].eqPreset === 'Music under a voice', await listShows(0))
await choose(1, 'Catch the peaks')
await sleep(200)
check('and a compressor preset, which its list shows too', (await trackNow('A2')).comp?.ratio === 8 && (await listShows(1)) === 'Catch the peaks', await listShows(1))
const sliderOf = (label) => `[...document.querySelectorAll('.mixer .mix-tool label.slider')].find((l) => l.querySelector('span').textContent === ${JSON.stringify(label)}).querySelector('input')`
await setRange(sliderOf('Bass'), [1, 2.5])
await sleep(200)
check('the Bass slider changes the EQ', (await trackNow('A2')).eq.low === 2.5 && (await trackNow('A2')).eq.mid === -4)
check('settings changed by hand read "Custom" in the list', (await listShows(0)) === 'Custom' && (await act('getMixer')).tracks[1].eqPreset === null, await listShows(0))
await setRange(sliderOf('Ratio'), [5])
await sleep(200)
check('the Ratio slider changes the compressor', (await trackNow('A2')).comp.ratio === 5 && (await listShows(1)) === 'Custom')
// typing a volume: click the number under the fader
const typeDb = async (name, text, key = 'Enter') => {
  await evaluate(`(${strip(name)}.querySelector('button.mix-db').click(), 1)`)
  await sleep(150)
  const ok = await evaluate(`(() => { const i = ${strip(name)}.querySelector('input.mix-db'); if (!i) return 0; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true })); return 1 })()`)
  await sleep(200)
  return ok
}
check('clicking the number under a fader lets you type the volume', (await typeDb('A2', '-4.5')) === 1 && (await act('getMixer')).tracks[1].db === -4.5 && (await evaluate(`${strip('A2')}.querySelector('.mix-db').textContent`)) === '-4.5 dB', `${(await act('getMixer')).tracks[1].db}`)
await typeDb('A2', '+3 dB')
check('"+3 dB" is understood', (await act('getMixer')).tracks[1].db === 3)
await typeDb('A2', '7', 'Escape')
check('Esc leaves it as it was', (await act('getMixer')).tracks[1].db === 3)
await typeDb('A2', '40')
check('a number that is too high stops at +12', (await act('getMixer')).tracks[1].db === 12)
await typeDb('A2', 'off')
check('"off" makes the track silent', (await act('getMixer')).tracks[1].db === null && (await evaluate(`${strip('A2')}.querySelector('.mix-db').textContent`)) === 'silent')
await typeDb('A2', 'nonsense')
check('words that are no number change nothing', (await act('getMixer')).tracks[1].db === null)
await typeDb('A2', '0')
await typeDb('Master', '-2.5')
check('the master takes a typed number as well', (await act('getMixer')).master.db === -2.5 && (await act('getMixer')).tracks[1].db === 0)
await typeDb('Master', '0')
// the compressor says in words whether it is doing anything
await evaluate(`(${strip('A1')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), 1)`)
await act('setTrackMix', { track: 'A1', reset: true })
await act('setTrackMix', { track: 'A1', comp: { threshold: -40, ratio: 20, attack: 1, release: 50, makeup: 0 } })
await sleep(300)
const words = () => evaluate(`document.querySelector('.mixer .squeeze span')?.textContent || ''`)
check('stopped, the compressor says to play the video', /Play the video/.test(await words()), await words())
if ((await act('getLevels')).live) {
  await act('seek', 0.2)
  await act('play')
  await sleep(1200)
  let said = await words()
  const lit = await evaluate(`!!${strip('A1')}.querySelector('.mix-fx .tag.working')`)
  await act('pause')
  check('playing, it says how far it turns the sound down, and the strip lights up', /Working: it is turning the loud moments down by up to \d/.test(said) && lit, said)
  await act('setTrackMix', { track: 'A1', comp: { threshold: 0 } })
  await sleep(2800) // (it remembers its last busy moment for a couple of seconds)
  await act('seek', 0.2)
  await act('play')
  await sleep(1200)
  said = await words()
  await act('pause')
  check('when the sound never reaches the threshold, it says so and how to fix it', /Not working right now/.test(said) && /Lower Threshold/.test(said), said)
}
await act('setTrackMix', { track: 'A1', reset: true })
await evaluate(`(${strip('A2')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), 1)`)
await sleep(300)
await evaluate(`([...document.querySelectorAll('.mixer .mix-tool-head')][0].querySelector('input[type=checkbox]').click(), 1)`)
await sleep(200)
check('the On box switches the EQ off and keeps it', (await trackNow('A2')).eq.off === true && (await trackNow('A2')).eq.low === 2.5)
await evaluate(`([...[...document.querySelectorAll('.mixer .mix-tool-head')][1].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Take off').click(), 1)`)
await sleep(200)
check('"Take off" removes the compressor', !('comp' in (await trackNow('A2'))))
await evaluate(`(document.querySelector('.mixer .curve-close').click(), 1)`)
await sleep(200)
check('the ✕ closes the Mixer', !(await evaluate(`!!document.querySelector('.mixer')`)))
await act('showMixer', { track: 'A1' })
await sleep(200)
check('the AI can open it on a track', (await evaluate(`[...document.querySelectorAll('.mixer .mix-tool-head b')].map((b) => b.textContent).join()`)) === 'EQ · A1,Compressor')
await act('showMixer', false)
await act('newProject')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
