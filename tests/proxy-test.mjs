// Heavy footage and its lighter copies ("proxies"): the editor sees that a file is heavy, offers
// to make a lighter copy, shows that in the preview frame for frame, and still exports from the
// original. TEST copy (port 3276).
import { ROOT, TEST_DATA } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'proxytest', 'proxytest/base', 'proxytest/out']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const BASE = `${SCR}/proxytest/base` // the test clips, made once
const SRC = `${SCR}/proxytest/src` // the "footage" of this run: the test checks that nothing else ever appears in here
fs.rmSync(SRC, { recursive: true, force: true })
fs.mkdirSync(SRC, { recursive: true })
const OUT = `${SCR}/proxytest/out`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const CACHE = path.join(TEST_DATA, 'cache', 'proxies') // the test copy's own cache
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
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const bright = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-frames:v', '1', '-vf', 'signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/YAVG=([\d.]+)/.exec(r.stderr) || [])[1])
}
const fps = 30
const SWEEP = 2 // the bar crosses the picture once in this many seconds of the file
// the moment of the file a picture shows, within one crossing (0..2 s), read off where the bar is
const fileTime = (file) => {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=iw:ih*0.2:0:ih*0.4,scale=640:1:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20 })
  const b = r.stdout
  let sum = 0
  let weight = 0
  for (let i = 0; i < b.length; i++) {
    const v = b[i] > 70 ? b[i] : 0
    sum += v * (i + 0.5)
    weight += v
  }
  return weight ? ((sum / weight - 20) / 300) % SWEEP : NaN
}
// how far apart two moments of the file are, in frames, allowing for the bar starting over
const apart = (a, b) => {
  let d = Math.abs(a - b) % SWEEP
  if (d > SWEEP / 2) d = SWEEP - d
  return d * fps
}
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}

// A white bar crossing a black picture at a steady pace: where it stands tells which frame shows.
// (`w` x `h` pixels; the bar moves the width of the picture in 2.13 s, the same in every size)
const bar = (file, w, h, codec, seconds = 6) => {
  if (fs.existsSync(file)) return
  const k = w / 640
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=30:d=${seconds}[bg];color=c=white:s=${Math.round(40 * k)}x${h}:r=30:d=${seconds}[bar];[bg][bar]overlay=x='mod(t,2)*${300 * k}':y=0`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${seconds}`, ...codec, '-c:a', 'aac', '-shortest', file])
}
const H264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30']
bar(`${BASE}/big.mp4`, 2560, 1440, H264) // larger than Full HD
bar(`${BASE}/small.mp4`, 640, 360, H264) // light
bar(`${BASE}/hard.mp4`, 1920, 1080, ['-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-g', '30'], 3) // Full HD, but HEVC and 10-bit
bar(`${BASE}/upright.mp4`, 1440, 2560, H264, 3) // filmed upright
// Every run works on copies under names of its own: files the editor's cache has never seen.
const run = Date.now().toString(36)
const copyOf = (name) => {
  const to = `${SRC}/${name.replace('.', `-${run}.`)}`
  fs.copyFileSync(`${BASE}/${name}`, to)
  return to
}
const big = copyOf('big.mp4')
const small = copyOf('small.mp4')
const hard = copyOf('hard.mp4')
const upright = copyOf('upright.mp4')
const nameOf = (f) => path.basename(f)
const footage = () => fs.readdirSync(SRC).sort().join()
const footageBefore = footage()
const cacheNow = () => (fs.existsSync(CACHE) ? fs.readdirSync(CACHE).filter((n) => n.endsWith('.mp4') && !n.includes('.part')) : [])
const cacheBefore = new Set(cacheNow())
const made = () => cacheNow().filter((n) => !cacheBefore.has(n)) // the lighter copies this run made

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const mediaTab = async () => {
  await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.startsWith('Media')).click()`)
  await sleep(250)
}
// wait until the copies are made (they are made in the background)
const ready = async (seconds = 120) => {
  let seen = ''
  for (let i = 0; i < seconds * 4; i++) {
    const s = await act('proxyStatus')
    const mine = s.files.filter((f) => f.proxy)
    seen += mine.map((f) => (f.status || '?')[0]).join('')
    if (mine.length && s.ready) return { ok: true, seen, last: s }
    if (mine.some((f) => f.status === 'failed')) return { ok: false, seen, last: s }
    await sleep(250)
  }
  return { ok: false, seen, last: null }
}
const players = async () => (await act('getPlayers')).players
const picture = async () => (await players()).find((p) => p.width > 0)
const banner = (cls) => evaluate(`document.querySelector('.banner.${cls}')?.textContent || ''`)
const click = (cls, text) => evaluate(`(() => { const b = [...document.querySelectorAll('.banner.${cls} button')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) return 0; b.click(); return 1 })()`)

// ================= the editor sees what is heavy =================
await act('newProject')
await act('setSettings', { width: 1280, height: 720, fps })
await act('importPaths', { paths: [big, small, hard, upright] })
let p = await state()
const idOf = (file) => p.media.find((m) => m.name === nameOf(file)).id
let st = await act('proxyStatus')
const of = (file) => st.files.find((f) => f.name === nameOf(file))
check('a picture larger than Full HD counts as heavy, and the editor says why', of(big).heavy && /larger than Full HD \(2560×1440\)/.test(of(big).why.join()), JSON.stringify(of(big)))
check('a small file does not', of(small).heavy === false && of(small).why.length === 0)
check('a Full HD file in HEVC with 10-bit color does: it is hard to play, not big', of(hard).heavy && of(hard).why.join().includes('HEVC (H.265)') && of(hard).why.join().includes('10-bit color'), of(hard).why.join(', '))
check('a file filmed upright is measured upright', of(upright).heavy && of(upright).size === '1440×2560', of(upright).size)
await act('insertFromSource', { mediaId: idOf(big), in: 0, out: 6, at: 0 })
await act('seek', 1)
await sleep(600)
let pl = await picture()
check('before anything is asked, the preview shows the original', pl && pl.light === false && pl.width === 2560, JSON.stringify(pl))

// ================= it offers by itself =================
let offer = ''
for (let i = 0; i < 20 && !offer; i++) {
  await sleep(200)
  offer = await banner('proxy-offer')
}
check('the editor says so by itself, in plain words, and offers lighter copies', /3 of your video files are heavy to edit with/.test(offer) && /Your export still uses the originals, at full quality/.test(offer) && /Make lighter copies/.test(offer), offer)
check('with the reasons', /larger than Full HD/.test(offer) && /HEVC/.test(offer), offer)
await mediaTab()
await shot('proxy-offer')
// frames from the originals, to compare with later
const times = [0.5, 1.2333, 2.7, 4.0333, 5.4]
const original = []
for (const T of times) original.push(await previewAt(T, `orig-${T}`))
check('"Make lighter copies" starts them', (await click('proxy-offer', 'Make lighter copies')) === 1)
await sleep(400)
p = await state()
check('the three heavy files are marked, the light one is not', p.media.filter((m) => m.proxy).length === 3 && !p.media.find((m) => m.name === nameOf(small)).proxy && !(await banner('proxy-offer')), p.media.map((m) => `${m.name}:${!!m.proxy}`).join(' '))
const working = await banner('proxy-working')
let done = await ready()
check('a line shows how far they are, and they get ready one after the other', (/Making lighter copies to edit with/.test(working) || done.seen.includes('w')) && done.ok, `${working} | ${done.seen.replace(/(.)\1+/g, '$1…')}`)
await sleep(400)
check('the line goes away when they are done', !(await banner('proxy-working')))
check('the copies are in the editor\u2019s own cache, and nothing was written next to the footage', made().length === 3 && footage() === footageBefore, `${made().length} copies | ${footage()}`)
const marks = await evaluate(`[...document.querySelectorAll('.bin-item')].map((e) => ({ name: e.querySelector('.bin-name')?.textContent || '', mark: e.querySelector('.proxy-mark')?.textContent.trim() || '' }))`)
check('the Media tab marks the files that use one', marks.find((m) => m.name === nameOf(big))?.mark === '· lighter copy' && marks.find((m) => m.name === nameOf(small))?.mark === '', JSON.stringify(marks))

// ================= the preview shows the copy, frame for frame =================
await act('seek', 1)
await sleep(700)
pl = await picture()
check('the preview now plays the lighter copy (720 lines)', pl && pl.light === true && pl.width === 1280, JSON.stringify(pl))
let worstFrames = 0
let worstLook = 99
const seen = []
for (let i = 0; i < times.length; i++) {
  const copy = await previewAt(times[i], `copy-${times[i]}`)
  const a = fileTime(original[i])
  const b = fileTime(copy)
  seen.push(`${times[i]}: ${a.toFixed(3)} / ${b.toFixed(3)}`)
  worstFrames = Math.max(worstFrames, apart(a, b), apart(b, Math.floor((times[i] + 0.0005) * fps) / fps))
  worstLook = Math.min(worstLook, psnr(original[i], copy))
}
check('at every moment tried it shows the same frame as the original', worstFrames < 0.5, `${worstFrames.toFixed(2)} of a frame apart at most (${seen.join('; ')})`)
check('and the picture looks the same', worstLook > 28, `${worstLook.toFixed(1)} dB`)
// playing: it keeps showing the copy
await act('seek', 0.2)
await act('play')
await sleep(900)
pl = await picture()
const at = (await whole()).playhead
await act('pause')
check('it plays', pl.light && at > 0.6 && Math.abs(pl.time - at) < 0.3, `playhead ${at.toFixed(2)}, player ${pl.time}`)

// ================= dragging the playhead: the sound does not hold the picture back =================
// While the playhead is dragged, the sound player stays where it is (nobody hears it, and sending
// it along slowed the picture badly on big files). Once the playhead rests, it is put in place.
const soundTime = async () => (await players()).find((x) => x.width === 0)?.time
await act('seek', 1)
await sleep(600)
const soundBefore = await soundTime()
const during = await evaluate(`(async () => {
  const run = window.__vedit.run
  const seen = new Set()
  const pictures = new Set()
  const start = performance.now()
  await new Promise((res) => {
    const step = () => {
      const el = performance.now() - start
      if (el > 1500) return res()
      run('seek', 1 + 4 * (el / 1500))
      for (const p of run('getPlayers').players) {
        if (p.width === 0) seen.add(p.time)
        else if (!p.seeking) pictures.add(p.time)
      }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  return { sound: [...seen], pictures: pictures.size }
})()`)
check('while the playhead is dragged, the sound player is left alone and the picture keeps up', during.sound.length === 1 && Math.abs(during.sound[0] - soundBefore) < 0.01 && during.pictures >= 15, `sound player at ${during.sound.join(', ')}; ${during.pictures} different pictures in 1.5 s`)
await sleep(600)
const rested = await soundTime()
const where = (await whole()).playhead
check('once the playhead rests, the sound player is put in its place', Math.abs(rested - where) < 0.06, `sound at ${rested}, playhead at ${where.toFixed(3)}`)
await act('play')
await sleep(700)
const both = await players()
const nowAt = (await whole()).playhead
await act('pause')
check('and Play starts picture and sound together from there', both.every((x) => Math.abs(x.time - nowAt) < 0.3) && nowAt > where + 0.4, `playhead ${nowAt.toFixed(2)}, players ${both.map((x) => x.time).join(' / ')}`)
// the timeline itself shows which clips are on a lighter copy
const names = () => evaluate(`[...document.querySelectorAll('.timeline .clip.t-video .clip-name')].map((e) => e.textContent).join(' | ')`)
check('the clip on the timeline is marked "lighter copy"', /lighter copy/.test(await names()), await names())

// ================= the switch on the monitor =================
let sw = await evaluate(`document.querySelector('.proxy-switch')?.textContent.trim() || ''`)
check('the program monitor says it is showing lighter copies', sw === 'Lighter copies', sw)
await evaluate(`(document.querySelector('.proxy-switch').click(), 1)`)
await sleep(900)
pl = await picture()
sw = await evaluate(`document.querySelector('.proxy-switch')?.textContent.trim() || ''`)
check('one click shows the originals instead', sw === 'Originals' && pl.light === false && pl.width === 2560, `${sw} ${JSON.stringify(pl)}`)
check('and the mark on the timeline goes while the originals are showing', !/lighter copy/.test(await names()), await names())
await evaluate(`(document.querySelector('.proxy-switch').click(), 1)`)
await sleep(900)
pl = await picture()
check('and one more goes back', pl.light === true && pl.width === 1280)

// ================= the export never uses a copy =================
await act('setSettings', { width: 2560, height: 1440, fps })
const withCopies = `${OUT}/export-copies.mp4`
const withOriginals = `${OUT}/export-originals.mp4`
await act('exportTo', { path: withCopies, range: { start: 1, end: 1.5 } })
await act('useProxies', false)
await act('exportTo', { path: withOriginals, range: { start: 1, end: 1.5 } })
await act('useProxies', true)
const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', withCopies], { encoding: 'utf8' }).stderr
// (a frame of the original file itself, to compare the export with: a blown-up copy would be softer at the bar's edges)
const direct = `${OUT}/direct.png`
const exported = `${OUT}/exported.png`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', big, '-vf', `select='eq(n,36)'`, '-frames:v', '1', direct])
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', withCopies, '-vf', `select='eq(n,6)'`, '-frames:v', '1', exported])
check('with lighter copies showing, the export is made from the originals at full size', /2560x1440/.test(probe) && psnr(withCopies, withOriginals) > 60 && psnr(direct, exported) > 38, `the two exports ${psnr(withCopies, withOriginals).toFixed(1)} dB alike; against the file itself ${psnr(direct, exported).toFixed(1)} dB`)
await act('setSettings', { width: 1280, height: 720, fps })

// ================= other kinds of heavy file =================
await act('newProject')
await act('setSettings', { width: 1280, height: 720, fps })
await act('importPaths', { paths: [hard, upright] })
p = await state()
await act('setProxies', { media: 'all' })
await ready()
await act('insertFromSource', { mediaId: idOf(hard), in: 0, out: 3, at: 0 })
await act('seek', 1)
await sleep(800)
pl = await picture()
const hevcFrame = await previewAt(1.2, 'hevc')
check('an HEVC 10-bit file gets a copy that plays (H.264, 720 lines)', pl && pl.light && pl.width === 1280 && pl.ready >= 2 && apart(fileTime(hevcFrame), 1.2) < 0.5, `${JSON.stringify(pl)}; shows ${fileTime(hevcFrame).toFixed(3)} s`)
await act('newProject')
await act('setSettings', { width: 720, height: 1280, fps })
await act('importPaths', { paths: [upright] })
p = await state()
await act('setProxies', { media: [nameOf(upright)] })
await ready()
await act('insertFromSource', { mediaId: idOf(upright), in: 0, out: 3, at: 0 })
await act('seek', 1)
await sleep(800)
pl = await picture()
check('an upright file gets an upright copy (720 wide)', pl && pl.light && pl.width === 720, JSON.stringify(pl))

// ================= by hand, and for the AI =================
await act('newProject')
await act('setSettings', { width: 1280, height: 720, fps })
await act('importPaths', { paths: [big, small] })
p = await state()
await act('insertFromSource', { mediaId: idOf(big), in: 0, out: 6, at: 0 })
let r = await act('setProxies', {})
check('setProxies with nothing said takes the heavy files (their copies are there at once this time)', r.files.join() === nameOf(big) && r.on === true && /background/.test(r.note), JSON.stringify(r))
done = await ready(20)
check('a copy that was made before is ready at once', done.ok && !done.seen.includes('w'), done.seen)
await act('undo')
check('undo takes the marking back', !(await state()).media.some((m) => m.proxy))
await act('redo')
r = await act('setProxies', { media: [nameOf(small)] })
check('a light file can have one too, when it is named', r.files.join() === nameOf(small) && (await state()).media.every((m) => m.proxy))
await ready()
r = await act('setProxies', { media: [nameOf(small)], on: false })
check('"on: false" stops using it', !(await state()).media.find((m) => m.name === nameOf(small)).proxy && /original/.test(r.note))
const unknown = await failsWith('setProxies', { media: ['nope.mp4'] })
check('an unknown file: the message lists the video files', /No video file called "nope.mp4"/.test(unknown) && unknown.includes(nameOf(big)), unknown)
st = await act('proxyStatus')
check('proxyStatus tells what is showing and how each file stands', st.showing === 'lighter copies' && st.ready && st.files.find((f) => f.name === nameOf(big)).status === 'ready' && st.files.find((f) => f.name === nameOf(small)).proxy === false, JSON.stringify(st.files.map((f) => [f.name, f.status])))
check('useProxies switches what the preview shows', (await act('useProxies', { on: false })).showing === 'originals' && (await act('proxyStatus')).showing === 'originals' && (await act('useProxies', true)).showing === 'lighter copies')
// the menu of a file in the Media tab
await mediaTab()
const item = (file) => `[...document.querySelectorAll('.bin-item')].find((e) => e.querySelector('.bin-name')?.textContent === ${JSON.stringify(nameOf(file))})`
const rightClick = (find) => evaluate(`(() => { const el = ${find}; if (!el) return 0; const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: b.left + 20, clientY: b.top + 8 })); return 1 })()`)
const menu = () => evaluate(`[...document.querySelectorAll('.ctx-menu .ctx-item .ctx-label')].map((b) => b.textContent)`)
const pick = async (label) => {
  await evaluate(`([...document.querySelectorAll('.ctx-menu .ctx-item')].find((x) => x.querySelector('.ctx-label').textContent === ${JSON.stringify(label)}).click(), 1)`)
  await sleep(300)
}
await rightClick(item(big))
await sleep(200)
check('the menu of a file with a copy offers to stop using it', (await menu()).includes('Stop using a lighter copy of it'), (await menu()).join(' | '))
await pick('Stop using a lighter copy of it')
await act('seek', 1)
await sleep(800)
pl = await picture()
check('then the preview shows the original again', !(await state()).media.find((m) => m.name === nameOf(big)).proxy && pl.light === false && pl.width === 2560, JSON.stringify(pl))
await rightClick(item(big))
await sleep(200)
check('and the menu offers to make one', (await menu()).includes('Make a lighter copy to edit with'), (await menu()).join(' | '))
await pick('Make a lighter copy to edit with')
await ready(20)
await sleep(800)
pl = await picture()
check('which brings the copy back', pl.light === true)

// ================= the cache was emptied (or this is another computer) =================
// The project remembers which files use a lighter copy; the copies themselves are made again by
// themselves when they are not there.
const kept = `${OUT}/proxy-kept.vedit`
fs.rmSync(kept, { force: true })
await act('saveTo', kept)
for (const n of made()) fs.rmSync(path.join(CACHE, n), { force: true })
const gone = made().length === 0
await evaluate(`(setTimeout(() => location.reload(), 50), 1)`) // (the editor's window starts afresh, as after a restart)
await sleep(2500)
for (let i = 0; i < 40; i++) {
  try {
    await act('proxyStatus')
    break
  } catch {
    await sleep(500)
  }
}
// (a window that is loaded anew offers unsaved work back in a bar across the top; left there, it is in every later suite's pictures)
await evaluate(`([...document.querySelectorAll('.recover button, .banner button')].find((b) => b.textContent.trim() === 'Discard')?.click(), 1)`)
await evaluate(`(window.confirm = () => true, 1)`)
await act('open', kept)
done = await ready(60)
await act('seek', 1.5)
await sleep(1200)
pl = await picture()
check('a copy that is no longer in the cache is made again by itself when the project is opened', gone && done.ok && done.seen.includes('w') && made().length === 1 && pl && pl.light === true && pl.width === 1280, `${done.seen.replace(/(.)+/g, '$1…')}; ${made().length} back in the cache; ${JSON.stringify(pl)}`)

// ================= "Not now" and "Do not ask" =================
await act('newProject')
await act('importPaths', { paths: [upright] })
offer = ''
for (let i = 0; i < 20 && !offer; i++) {
  await sleep(200)
  offer = await banner('proxy-offer')
}
check('one heavy file: the offer names it', offer.includes(nameOf(upright)) && /is heavy to edit with/.test(offer) && /Make a lighter copy/.test(offer), offer)
await click('proxy-offer', 'Not now')
await sleep(300)
check('"Not now" puts the offer away and changes nothing in the project', !(await banner('proxy-offer')) && !(await state()).proxyOffer && !(await state()).media[0].proxy)
await act('newProject')
await act('importPaths', { paths: [upright] })
offer = ''
for (let i = 0; i < 20 && !offer; i++) {
  await sleep(200)
  offer = await banner('proxy-offer')
}
check('in another project it is offered again', !!offer)
await click('proxy-offer', 'Do not ask')
await sleep(300)
check('"Do not ask for this project" is remembered in the project', !(await banner('proxy-offer')) && (await state()).proxyOffer === 'no')
const saved = `${OUT}/proxy.vedit`
fs.rmSync(saved, { force: true })
await act('setProxies', { media: 'all' })
await ready()
await act('saveTo', saved)
await act('newProject')
await act('open', saved)
await sleep(1200)
p = await state()
st = await act('proxyStatus')
check('saved and opened again: no offer, and the file still uses its copy, ready at once', !(await banner('proxy-offer')) && p.proxyOffer === 'no' && p.media[0].proxy === true && st.ready, JSON.stringify(st.files.map((f) => [f.name, f.status])))
check('at the end, still nothing but the footage in its folder', footage() === footageBefore, footage())
await act('newProject')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
