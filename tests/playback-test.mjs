// Playing footage that has very few key pictures (2026-12-19). The owner pressed Play after a
// pause and the program picture was black; it came back "later", or after the playhead was put
// somewhere else. Video from AI generators and phones often has ONE key picture for a whole clip
// of five or ten seconds: every jump inside such a clip is decoded from the clip's start, which
// takes longer the further in it is.
// This suite makes such files (one key picture in ten seconds, Full HD and 4K), and watches the
// program picture itself, refresh by refresh, in the moments after Play.
// TEST copy (port 3276).
import { FFMPEG } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/playback`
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
const state = async () => (await get('/state')).project
const fps = 30

// one key picture for the whole file: -g larger than the file, no key pictures at scene changes
const make = (file, size) =>
  fs.existsSync(file) ||
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=${fps}:duration=10`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-g', '9999', '-keyint_min', '9999', '-sc_threshold', '0', '-c:a', 'aac', '-shortest', file])
const hd = `${OUT}/one-key-1080.mp4`
const uhd = `${OUT}/one-key-2160.mp4`
make(hd, '1920x1080')
make(uhd, '3840x2160')

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 1920, height: 1080, fps })
await act('importPaths', { paths: [hd, uhd], placeAt: 0 })
await act('useProxies', { on: false })
const p = await state()
const clipOf = (name) => p.clips.find((c) => p.media.find((m) => m.id === c.mediaId)?.name === name && p.tracks.find((t) => t.id === c.trackId).kind === 'video')

// Watch the program picture for `ms`: how long it was dark, how often the clip's player was sent
// to another spot, and how far behind the playhead it was at the end. `first` runs when the
// watching starts (it is page code).
const watch = (clipId, ms, first, clipStart = 0) =>
  evaluate(`(async () => {
    const run = window.__vedit.run
    const cv = document.querySelector('.viewer-stage canvas')
    const small = document.createElement('canvas')
    small.width = 16
    small.height = 9
    const g = small.getContext('2d', { willReadFrequently: true })
    let dark = 0, sent = 0, last = performance.now(), was = false, spot = null, firstLight = -1, behind = 0, n = 0, caught = -1
    const start = performance.now()
    ${first}
    await new Promise((res) => {
      const step = () => {
        const now = performance.now()
        if (now - start > ${ms}) return res()
        g.drawImage(cv, 0, 0, 16, 9)
        const d = g.getImageData(0, 0, 16, 9).data
        let s = 0
        for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]
        const isDark = s / (16 * 9 * 3) < 12
        if (isDark) dark += now - last
        else if (firstLight < 0) firstLight = now - start
        const all = run('getPlayers')
        const pl = all.players.find((x) => x.key === ${JSON.stringify(clipId)})
        if (pl) {
          if (pl.seeking && (!was || Math.abs(pl.time - spot) > 0.05)) sent++
          was = pl.seeking
          spot = pl.time
          behind = all.playhead - ${clipStart} - pl.time
          if (caught < 0 && !pl.seeking && pl.ready >= 2 && Math.abs(behind) < 0.3) caught = now - start
          if (pl.seeking) caught = -1
        }
        last = now
        n++
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    return { dark: Math.round(dark), sent, caught: Math.round(caught), behind: Math.round(behind * 100) / 100, refreshes: n }
  })()`)

const results = {}
for (const [name, label] of [['one-key-1080.mp4', 'Full HD'], ['one-key-2160.mp4', '4K']]) {
  const c = clipOf(name)
  // 1. stopped deep inside the clip, the picture is there, then Play
  await act('pause')
  await act('seek', c.start + 5)
  await evaluate(`window.__vedit.frame(null, 64).then(() => 1)`)
  await sleep(400)
  const rest = await watch(c.id, 3000, `run('play')`, c.start)
  await act('pause')
  // 2. Play, stop, and Play again at once (before the stopped picture has arrived)
  await act('seek', c.start + 3)
  await evaluate(`window.__vedit.frame(null, 64).then(() => 1)`)
  await act('play')
  await sleep(1200)
  const again = await watch(c.id, 4000, `run('pause'); await new Promise((r) => setTimeout(r, 60)); run('play')`, c.start)
  await act('pause')
  // 3. while it plays, the playhead is put somewhere else in the same clip
  await act('seek', c.start + 1)
  await evaluate(`window.__vedit.frame(null, 64).then(() => 1)`)
  await act('play')
  await sleep(600)
  const jump = await watch(c.id, 4000, `run('seek', ${c.start + 5})`, c.start)
  await act('pause')
  await sleep(300)
  results[label] = { rest, again, jump }
  console.log(`${label}: Play from rest ${JSON.stringify(rest)}`)
  console.log(`${label}: stop and Play again ${JSON.stringify(again)}`)
  console.log(`${label}: playhead moved while playing ${JSON.stringify(jump)}`)
}

for (const [label, r] of Object.entries(results)) {
  check(`${label}, one key picture: Play from a resting picture shows it at once`, r.rest.dark < 150 && r.rest.sent <= 1, JSON.stringify(r.rest))
  check(`${label}: stop and Play again at once never leaves the picture dark`, r.again.dark < 150, JSON.stringify(r.again))
  check(`${label}: and the player is not sent after the playhead over and over`, r.again.sent <= 3 && Math.abs(r.again.behind) < 0.3, JSON.stringify(r.again))
  check(`${label}: the playhead moved while playing: the last picture stays up, the player is sent once or twice and is with the playhead again within four seconds`, r.jump.dark < 150 && r.jump.sent <= 3 && r.jump.caught >= 0 && r.jump.caught < 4000 && Math.abs(r.jump.behind) < 0.3, JSON.stringify(r.jump))
}

// ================= dragging the playhead over such footage =================
// Two things were wrong. 1: the editor asked for the next picture in the very pass in which the
// last one had arrived, before drawing it, so on a quick drag the screen showed one or two pictures
// in a second and a half, with any footage. What is counted here is therefore what is DRAWN. 2:
// every picture of a drag over such a file is decoded from the clip's one key picture; the editor
// now counts the file as heavy and offers lighter copies, which have a key picture every 12 frames.
const often = `${OUT}/often-key-1080.mp4`
fs.existsSync(often) || execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=${fps}:duration=6`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-g', '15', often])
await act('importPaths', { paths: [often] })
let st = await act('proxyStatus')
const fileOf = (name) => st.files.find((x) => x.name === name)
check('a Full HD file with one key picture in ten seconds counts as heavy, and the reason is said', fileOf('one-key-1080.mp4')?.heavy && /a key picture only every 10 seconds/.test(fileOf('one-key-1080.mp4').why.join(', ')), JSON.stringify(fileOf('one-key-1080.mp4')))
check('the same size with a key picture twice a second does not', fileOf('often-key-1080.mp4') && !fileOf('often-key-1080.mp4').heavy, JSON.stringify(fileOf('often-key-1080.mp4')))
// How many different pictures the program monitor DRAWS while the playhead is dragged from one
// moment to another in a second and a half (a small copy of the picture is read on every refresh).
const drag = (from, to) =>
  evaluate(`(async () => {
    const run = window.__vedit.run
    const cv = document.querySelector('.viewer-stage canvas')
    const small = document.createElement('canvas')
    small.width = 96
    small.height = 54
    const g = small.getContext('2d', { willReadFrequently: true })
    const seen = new Set()
    const start = performance.now()
    await new Promise((res) => {
      const step = () => {
        const el = performance.now() - start
        if (el > 1500) return res()
        run('seek', ${from} + ${to - from} * (el / 1500))
        g.drawImage(cv, 0, 0, 96, 54)
        const d = g.getImageData(0, 0, 96, 54).data
        let h = 0
        for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7) >>> 0
        seen.add(h)
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    return seen.size
  })()`)
const one = clipOf('one-key-1080.mp4')
await act('pause')
await act('seek', one.start + 4)
await sleep(800)
const slow = await drag(one.start + 4, one.start + 9)
await sleep(500)
const slowNear = await drag(one.start + 1, one.start + 2)
await act('setProxies', { media: ['one-key-1080.mp4'] })
for (let i = 0; i < 240; i++) {
  st = await act('proxyStatus')
  if (fileOf('one-key-1080.mp4')?.status === 'ready') break
  await sleep(500)
}
await act('useProxies', { on: true })
await act('seek', one.start + 4)
await sleep(1500)
const light = (await act('getPlayers')).players.find((x) => x.key === one.id)?.light
const quick = await drag(one.start + 4, one.start + 9)
await sleep(500)
const quickBack = await drag(one.start + 9, one.start + 3)
console.log(`pictures drawn in a drag of 1.5 s over the one-key Full HD clip. The file itself: ${slow} (5 s of it), ${slowNear} (1 s near its start). Its lighter copy: ${quick} (5 s), ${quickBack} (6 s, backwards)`)
check('dragging over the file itself, the picture follows (it was 1 or 2 pictures before)', slow >= 3 && slowNear >= 3, `${slow} over 5 s of the clip, ${slowNear} over 1 s near its start`)
check('its lighter copy is made and shown', fileOf('one-key-1080.mp4')?.status === 'ready' && light === true)
check('with the copy, a quick drag draws a picture on nearly every refresh, forwards and backwards', quick >= 20 && quickBack >= 20 && quick >= slow * 2, `${quick} forwards, ${quickBack} backwards, against ${slow} from the file`)
await act('setProxies', { media: ['one-key-1080.mp4'], on: false })

await act('pause')
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
