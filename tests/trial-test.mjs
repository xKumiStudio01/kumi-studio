// What the first real edit asked for (PLAN.md, "From the trial"):
//   1. right-click a clip on the timeline -> "Show in Media" finds its file in the Media tab
//   2. a file bigger than the sequence: the Clip tab says how big it really is, and "Real size"
//   3. the program monitor can look closer and be moved around (a view aid: the video does not change)
//   4. a clip's color (its LUTs and the Color sliders) saved as one LUT file of its own
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'trial', 'trial/fill']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/trial`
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
const tab = async (name) => {
  await evaluate(`(() => { const b = [...document.querySelectorAll('.side .tabs button')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(name)})); b && b.click(); return 1 })()`)
  await sleep(200)
}
const rectOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
const text = (sel) => evaluate(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? null)`)
// ---- the right-click menu (see menus-test) ----
const rightClick = (find, fx = 0.5, fy = 0.5) =>
  evaluate(`(() => { const el = ${find}; if (!el) return 0; const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} })); return 1 })()`)
const menu = () => evaluate(`(() => { const m = document.querySelector('.ctx-menu'); if (!m) return null; return { title: m.querySelector('.ctx-title')?.textContent || '', items: [...m.querySelectorAll('.ctx-item')].map((b) => ({ label: b.querySelector('.ctx-label').textContent, off: b.disabled, checked: b.querySelector('.ctx-check').textContent === '✓' })) } })()`)
const pick = async (label) => {
  const ok = await evaluate(`(() => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find((x) => x.querySelector('.ctx-label').textContent === ${JSON.stringify(label)}); if (!b || b.disabled) return 0; b.click(); return 1 })()`)
  await sleep(250)
  return !!ok
}
const closeMenu = async () => {
  await input([{ type: 'keyDown', keyCode: 'Escape' }, { type: 'keyUp', keyCode: 'Escape' }, { wait: 150 }])
}
const labels = (m) => (m ? m.items.map((i) => i.label) : [])
const clipEl = (name, kind = 'video') => `[...document.querySelectorAll('.timeline .clip.t-${kind}')].find((e) => (e.querySelector('.clip-name')?.textContent || '').includes(${JSON.stringify(name)}))`

// ---------- the files ----------
const big = `${OUT}/big.png` // a picture bigger than an upright HD frame, as phone and "3K" footage is
if (!fs.existsSync(big)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1728x3072:rate=1', '-frames:v', '1', big])
const small = `${SCR}/trim/clip.mp4` // 640 x 360
if (!fs.existsSync(small)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', small])
// a pile of other files, so the Media tab has to scroll
const FILL = 26
if (!fs.existsSync(`${OUT}/fill/f${String(FILL).padStart(2, '0')}.png`)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=1', '-frames:v', String(FILL), `${OUT}/fill/f%02d.png`])
const fill = Array.from({ length: FILL }, (_, i) => `${OUT}/fill/f${String(i + 1).padStart(2, '0')}.png`)
// red runs left to right, green top to bottom, blue is their average (as in lut-test)
const SIZE = 256
const grad = `${OUT}/gradient.png`
if (!fs.existsSync(grad)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`, '-frames:v', '1', grad])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)

// =====================================================================================
// 1. Show in Media
// =====================================================================================
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
await act('importPaths', { paths: [...fill, big, small] })
let p = await state()
const bigMedia = p.media.find((m) => m.name === 'big.png').id
const smallMedia = p.media.find((m) => m.name === 'clip.mp4').id
const lastFill = p.media.find((m) => m.name === `f${String(FILL).padStart(2, '0')}.png`).id
await act('addBin', { name: 'Deep folder', mediaIds: [bigMedia] })
await act('insertFromSource', { mediaId: bigMedia, in: 0, out: 3, at: 0 })
await act('insertFromSource', { mediaId: smallMedia, in: 1, out: 4, at: 3 })
await act('insertFromSource', { mediaId: lastFill, in: 0, out: 2, at: 6 })
const title = await act('addText', { text: 'A TITLE', time: 8, duration: 2 })
await act('select', [])
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
p = await state()
const bigClip = p.clips.find((c) => c.mediaId === bigMedia).id
const smallClip = p.clips.find((c) => c.mediaId === smallMedia && p.tracks.find((t) => t.id === c.trackId).kind === 'video').id
const fillClip = p.clips.find((c) => c.mediaId === lastFill).id

// hide the file three ways: its folder closed, a search that leaves it out, and another tab in front
await tab('Media')
await evaluate(`(() => { const h = [...document.querySelectorAll('.bin-folder-head')].find((x) => x.textContent.includes('Deep folder')); h && h.click(); return 1 })()`)
await sleep(150)
check('(the folder is closed: its file is not in the list)', (await rectOf(`[data-media="${bigMedia}"]`)) === null)
await act('searchMedia', { text: 'clip' })
await tab('Notes')
let st = await whole()
check('(a search hides it too, and another tab is in front)', st.mediaQuery === 'clip' && st.sideTab === 'notes', `${st.mediaQuery} / ${st.sideTab}`)

await rightClick(clipEl('big.png'))
await sleep(200)
let m = await menu()
check('the menu of a clip on the timeline offers "Show in Media"', labels(m).includes('Show in Media'), labels(m).join(' | '))
check('choosing it works', await pick('Show in Media'))
await sleep(500)
st = await whole()
check('the Media tab comes to the front and the search that hid the file is cleared', st.sideTab === 'media' && st.mediaQuery === '', `${st.sideTab} / "${st.mediaQuery}"`)
const seen = (id) =>
  evaluate(`(() => { const e = document.querySelector('[data-media="${id}"]'); const l = document.querySelector('.bin-list'); if (!e || !l) return null; const r = e.getBoundingClientRect(); const b = l.getBoundingClientRect(); return { sel: e.classList.contains('sel'), lit: e.classList.contains('reveal'), inView: r.top >= b.top - 1 && r.bottom <= b.bottom + 1, scroll: l.scrollTop, overflows: l.scrollHeight > l.clientHeight + 4, others: document.querySelectorAll('.bin-item.sel').length } })()`)
let v = await seen(bigMedia)
check('its folder is opened, the file is selected (only it), lit up and in view', !!v && v.sel && v.lit && v.inView && v.others === 1, JSON.stringify(v))
await shot('trial-show-in-media')

// a file far down the list: the list scrolls to it
await evaluate(`(document.querySelector('.bin-list').scrollTop = 0, 1)`)
await tab('Clip')
await rightClick(clipEl(`f${String(FILL).padStart(2, '0')}.png`))
await sleep(200)
await pick('Show in Media')
await sleep(500)
v = await seen(lastFill)
check('a file at the end of a long list is scrolled into view', !!v && v.sel && v.inView && (!v.overflows || v.scroll > 0), JSON.stringify(v))

// the same as an action (what an AI calls), by clip and by file name
await tab('Notes')
let r = await act('showInMedia', { id: smallClip })
st = await whole()
check('showInMedia {id} says which file and folder, and brings the tab forward', r.media === smallMedia && r.name === 'clip.mp4' && r.folder === null && st.sideTab === 'media', JSON.stringify(r))
r = await act('showInMedia', { media: 'big.png' })
check('showInMedia {media: name} finds a file by name, and names its folder', r.media === bigMedia && r.folder === 'Deep folder', JSON.stringify(r))
check('a title has no file: it says so', /drawn by the editor/.test(await failsWith('showInMedia', { id: title })))
check('an unknown file says so', /No file "nothing.mov"/.test(await failsWith('showInMedia', { media: 'nothing.mov' })))
await rightClick(clipEl('A TITLE'))
await sleep(200)
m = await menu()
check('the menu of a title does not offer it', !!m && !labels(m).includes('Show in Media'), labels(m).join(' | '))
await closeMenu()

// =====================================================================================
// 2. how big the file really is
// =====================================================================================
r = await act('getClipSize', { id: bigClip })
check('getClipSize: a 1728 x 3072 file in a 1080 x 1920 frame is shown at 62.5%, sharp up to scale 1.6', r.source.width === 1728 && r.source.height === 3072 && r.frame.width === 1080 && r.scale === 1 && r.shownAt === 0.625 && r.sharpUpTo === 1.6 && r.enlarged === false, JSON.stringify(r))
await act('select', [bigClip])
await tab('Clip')
let line = await text('.size-facts')
check('the Clip tab says so in words', line === 'File 1728 × 3072, frame 1080 × 1920. Shown at 63% of its real size. Sharp up to Size 160%.', line)
const tick = await evaluate(`(() => { const i = [...document.querySelectorAll('input[type=range][list]')][0]; if (!i) return null; const o = document.getElementById(i.getAttribute('list'))?.querySelector('option'); return o ? Number(o.value) : null })()`)
check('the Size slider has a tick at the real size', tick !== null && near(tick, 1.6, 0.001), String(tick))
await evaluate(`(() => { const b = [...document.querySelectorAll('.side button')].find((x) => x.textContent.trim() === 'Real size'); b && b.click(); return 1 })()`)
await sleep(200)
p = await state()
check('"Real size" shows one pixel of the file for one pixel of the frame, centred', near(p.clips.find((c) => c.id === bigClip).transform.scale, 1.6, 1e-6) && p.clips.find((c) => c.id === bigClip).transform.x === 0.5, JSON.stringify(p.clips.find((c) => c.id === bigClip).transform))
line = await text('.size-facts')
check('the line then says it is at its real size', /Shown at 100% of its real size\. This is its real size\./.test(line || ''), line)
await act('setTransform', { ids: [bigClip], scale: 2 })
await sleep(150)
line = await text('.size-facts')
const soft = await evaluate(`document.querySelector('.size-facts').classList.contains('soft')`)
r = await act('getClipSize', { id: bigClip })
check('past that point it warns that the picture is being enlarged', /Shown at 125% of its real size\. Enlarged: sharp only up to Size 160%\./.test(line || '') && soft && r.enlarged === true && r.shownAt === 1.25, line)
await shot('trial-size-line')
await act('setTransform', { ids: [bigClip], fit: 'real' })
p = await state()
check('setTransform {fit: "real"} does the same as the button', near(p.clips.find((c) => c.id === bigClip).transform.scale, 1.6, 1e-6))
await act('setTransform', { ids: [bigClip], fit: 'fit' })
// a file SMALLER than the frame is enlarged already at Size 100%
r = await act('getClipSize', { id: smallClip })
check('a 640 x 360 clip in the same frame is enlarged at scale 1 (sharp only up to 0.593)', r.enlarged === true && r.shownAt === 1.688 && r.sharpUpTo === 0.593, JSON.stringify(r))
await act('select', [smallClip])
await sleep(150)
line = await text('.size-facts')
check('and the Clip tab says that too', /File 640 × 360, frame 1080 × 1920\. Shown at 169% of its real size\. Enlarged: sharp only up to Size 59%\./.test(line || ''), line)
check('a title has no file size', /no picture file with a size/.test(await failsWith('getClipSize', { id: title })))
// changing the sequence's size keeps every clip as it was framed
await act('setTransform', { ids: [bigClip], scale: 1.3, x: 0.4 })
const framed = JSON.stringify((await state()).clips.find((c) => c.id === bigClip).transform)
await act('setSettings', { width: 1920, height: 1080, fps: 30 })
p = await state()
r = await act('getClipSize', { id: bigClip })
check('a new sequence size keeps the clip framed as it was, and the size line follows the new frame', JSON.stringify(p.clips.find((c) => c.id === bigClip).transform) === framed && r.frame.width === 1920 && near(r.sharpUpTo, 3072 / 1080, 0.001), JSON.stringify(r))

// =====================================================================================
// 3. looking closer in the program monitor
// =====================================================================================
const W = 1280
const H = 720
await act('setSettings', { width: W, height: H, fps: 30 })
await act('setTransform', { ids: [bigClip], reset: true })
await act('select', [])
await act('seek', 0.5)
await sleep(300)
const dpr = await evaluate('window.devicePixelRatio')
const CV = '.viewer.program .viewer-stage canvas'
const STAGE = '.viewer.program .viewer-stage'
const chip = () => text('.viewer.program .chip.view-zoom')
const view = async () => (await whole()).programView
check('the program monitor starts fitted', (await view()) === null && (await chip()) === 'Fit', `${JSON.stringify(await view())} / ${await chip()}`)
const fit = await rectOf(CV)
const stage = await rectOf(STAGE)
const frameBefore = await get(`/frame?time=0.5&max=640&dir=${encodeURIComponent(OUT)}`)
fs.renameSync(frameBefore.path, `${OUT}/frame-fit.jpg`)

r = await act('setProgramView', { zoom: 1 })
await sleep(250)
let cv = await rectOf(CV)
check('setProgramView {zoom: 1}: one pixel of the frame is one pixel of the screen', r.zoom === 1 && near(cv.w, W / dpr, 0.6) && near(cv.h, H / dpr, 0.6), `${cv.w} x ${cv.h} at dpr ${dpr}`)
check('the middle of the frame sits in the middle of the monitor', near(cv.x + cv.w / 2, stage.x + stage.w / 2, 1) && near(cv.y + cv.h / 2, stage.y + stage.h / 2, 1), JSON.stringify(cv))
check('the monitor says 100%', (await chip()) === '100%', await chip())
r = await act('setProgramView', { zoom: 200 })
check('a zoom above 8 is read as a percent (200 = 2)', r.zoom === 2, JSON.stringify(r))
r = await act('setProgramView', { x: 0.25, y: 0.75 })
await sleep(200)
cv = await rectOf(CV)
check('x and y choose the point of the frame in the middle (the zoom stays)', r.zoom === 2 && r.x === 0.25 && near(cv.x + cv.w * 0.25, stage.x + stage.w / 2, 1) && near(cv.y + cv.h * 0.75, stage.y + stage.h / 2, 1), JSON.stringify(r))
// the frames an AI asks for are the whole frame, whatever the monitor looks at
const frameZoomed = await get(`/frame?time=0.5&max=640&dir=${encodeURIComponent(OUT)}`)
fs.renameSync(frameZoomed.path, `${OUT}/frame-zoomed.jpg`)
check('get_frame gives the whole frame while the monitor is zoomed in', fs.readFileSync(`${OUT}/frame-fit.jpg`).equals(fs.readFileSync(`${OUT}/frame-zoomed.jpg`)))
await shot('trial-zoomed')
check('a zoom that makes no sense is refused in plain words', /zoom is "fit" or a number/.test(await failsWith('setProgramView', { zoom: 'big' })))

// the mouse wheel
const wheel = (x, y, deltaY, mods = {}) =>
  evaluate(`(() => { const s = document.querySelector(${JSON.stringify(STAGE)}); const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y}, deltaY: ${deltaY}, deltaX: 0, ctrlKey: ${!!mods.ctrl}, shiftKey: ${!!mods.shift} }); s.dispatchEvent(e); return e.defaultPrevented })()`)
await act('setProgramView', { zoom: 1, x: 0.5, y: 0.5 })
await sleep(200)
cv = await rectOf(CV)
const mx = stage.x + stage.w / 2 + 60
const my = stage.y + stage.h / 2 - 40
const under = (c) => ({ x: (mx - c.x) / c.w, y: (my - c.y) / c.h })
const before = under(cv)
await wheel(mx, my, -200, { ctrl: true })
await sleep(200)
let vw = await view()
cv = await rectOf(CV)
const after = under(cv)
check('Ctrl + wheel zooms in', vw && near(vw.zoom, Math.exp(0.3), 0.01), JSON.stringify(vw))
check('and the point under the mouse stays under the mouse', near(before.x, after.x, 0.003) && near(before.y, after.y, 0.003), `${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
await act('setProgramView', { zoom: 2, x: 0.5, y: 0.5 })
await wheel(mx, my, 100)
vw = await view()
check('once zoomed, the wheel alone moves the view up and down', vw && vw.x === 0.5 && near(vw.y, 0.5 + (100 * dpr) / (H * 2), 0.001), JSON.stringify(vw))
await act('setProgramView', { zoom: 2, x: 0.5, y: 0.5 })
await wheel(mx, my, 100, { shift: true })
vw = await view()
check('with Shift it moves sideways', vw && vw.y === 0.5 && near(vw.x, 0.5 + (100 * dpr) / (W * 2), 0.001), JSON.stringify(vw))
// the middle mouse button drags the view
await act('setProgramView', { zoom: 1, x: 0.5, y: 0.5 })
await sleep(150)
const cx = Math.round(stage.x + stage.w / 2)
const cy = Math.round(stage.y + stage.h / 2)
await input([
  { type: 'mouseMove', x: cx, y: cy },
  { type: 'mouseDown', x: cx, y: cy, button: 'middle', clickCount: 1 },
  { type: 'mouseMove', x: cx + 20, y: cy + 10, button: 'middle' },
  { wait: 60 },
  { type: 'mouseMove', x: cx + 50, y: cy + 30, button: 'middle' },
  { wait: 60 },
  { type: 'mouseUp', x: cx + 50, y: cy + 30, button: 'middle', clickCount: 1 },
  { wait: 150 }
])
vw = await view()
check('dragging with the middle mouse button moves the frame with the mouse', vw && vw.zoom === 1 && near(vw.x, 0.5 - (50 * dpr) / W, 0.003) && near(vw.y, 0.5 - (30 * dpr) / H, 0.003), JSON.stringify(vw))

// back to Fit: by action, and the wheel alone does nothing then
r = await act('setProgramView', 'fit')
await sleep(250)
cv = await rectOf(CV)
check('setProgramView "fit" shows the whole frame again, where it was', r.zoom === 'fit' && (await view()) === null && near(cv.w, fit.w, 0.6) && near(cv.x, fit.x, 0.6) && near(cv.y, fit.y, 0.6), JSON.stringify(cv))
const taken = await wheel(mx, my, 100)
check('fitted, the wheel alone is left alone (nothing moves)', taken === false && (await view()) === null)
await wheel(stage.x + stage.w / 2, stage.y + stage.h / 2, -200, { ctrl: true })
vw = await view()
check('Ctrl + wheel from Fit starts at the fitted size', vw && near(vw.zoom, ((fit.w * dpr) / W) * Math.exp(0.3), 0.02) && near(vw.x, 0.5, 0.01), JSON.stringify(vw))

// a title is dragged to the right place while the monitor is zoomed
await act('setProgramView', 'fit')
await act('setText', { id: title, x: 0.5, y: 0.3, size: 8 })
await act('seek', 8.5)
await act('select', [title])
await act('setProgramView', { zoom: 0.25, x: 0.5, y: 0.5 })
await sleep(300)
cv = await rectOf(CV)
const from = { x: Math.round(cv.x + cv.w * 0.5), y: Math.round(cv.y + cv.h * 0.3) }
const to = { x: Math.round(cv.x + cv.w * 0.5), y: Math.round(cv.y + cv.h * 0.7) }
await input([
  { type: 'mouseMove', x: from.x, y: from.y },
  { type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1 },
  { type: 'mouseMove', x: from.x, y: Math.round((from.y + to.y) / 2), button: 'left' },
  { wait: 60 },
  { type: 'mouseMove', x: to.x, y: to.y, button: 'left' },
  { wait: 60 },
  { type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1 },
  { wait: 200 }
])
p = await state()
const moved = p.clips.find((c) => c.id === title).text
check('dragging a title in a zoomed monitor puts it where the mouse let go', near(moved.y, 0.7, 0.03) && near(moved.x, 0.5, 0.02), `x=${moved.x} y=${moved.y}`)
await shot('trial-zoomed-out')

// the monitor's own menu
await evaluate(`(document.querySelector('.viewer.program .chip.view-zoom').click(), 1)`)
await sleep(200)
m = await menu()
check('clicking the size in the monitor opens the choices', ['Fit: the whole frame', '25%', '50%', '100%: real pixels', '200%', '400%', 'Back to the middle'].every((l) => labels(m).includes(l)), labels(m).join(' | '))
check('the size it is at is ticked', !!m && m.items.find((i) => i.label === '25%')?.checked === true)
await pick('200%')
vw = await view()
check('choosing 200% zooms to it', vw && vw.zoom === 2 && (await chip()) === '200%', JSON.stringify(vw))
// leaving a note is done on the whole frame
await evaluate(`(() => { const b = [...document.querySelectorAll('.viewer.program button')].find((x) => (x.title || '').startsWith('Circle something')); b && b.click(); return 1 })()`)
await sleep(250)
check('starting a note goes back to the whole frame', (await view()) === null)
await closeMenu()
await evaluate(`(document.querySelector('.viewer.program .chip.view-zoom').click(), 1)`)
await sleep(200)
await pick('400%')
await evaluate(`(document.querySelector('.viewer.program .chip.view-zoom').click(), 1)`)
await sleep(200)
await pick('Fit: the whole frame')
check('"Fit" in the menu shows the whole frame again', (await view()) === null && (await chip()) === 'Fit')

// =====================================================================================
// 4. a clip's color saved as a LUT of its own
// =====================================================================================
const AT = [20, 70, 128, 180, 235]
const POINTS = AT.flatMap((x) => AT.map((y) => [x, y]))
const preview = async (t) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('${CV}'); const c = cv.getContext('2d'); return ${JSON.stringify(POINTS)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) })()`)
}
const worst = (got, want) => Math.max(...got.flatMap((q, i) => q.map((val, k) => Math.abs(val - want[i][k]))))
const mean = (got, want) => got.flatMap((q, i) => q.map((val, k) => Math.abs(val - want[i][k]))).reduce((a, b) => a + b, 0) / (got.length * 3)
const settled = async (t, differsFrom) => {
  // (a LUT's table is fetched the first time it is used: wait until the picture shows it and stands still)
  let last = null
  for (let i = 0; i < 30; i++) {
    const px = await preview(t)
    if (last && worst(px, last) === 0 && (!differsFrom || worst(px, differsFrom) > 3)) return px
    last = px
    await sleep(150)
  }
  return last
}
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
// a LUT file with a curve in it, to go UNDER the sliders
const curvyFile = `${dir}/Trial curvy.cube`
{
  const n = 17
  const lines = ['TITLE "Trial curvy"', `LUT_3D_SIZE ${n}`]
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let rr = 0; rr < n; rr++) lines.push([Math.pow(rr / (n - 1), 1.4), 0.1 + 0.8 * (g / (n - 1)), Math.sqrt(b / (n - 1))].map((x) => x.toFixed(6)).join(' '))
  fs.writeFileSync(curvyFile, lines.join('\n') + '\n')
}
const made = [] // the LUTs this test puts into the test copy's library (taken out again at the end)
await act('setProgramView', { zoom: 2 })
await act('newProject')
check('a new project starts with the whole frame in view again', (await view()) === null)
for (const l of (await act('listLuts')).luts) if (/^Trial |^gradient look|^UI look/.test(l.name)) await act('removeLut', { name: l.name })
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await act('importPaths', { paths: [grad] })
p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0 })
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 2 })
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
p = await state()
const [one, two] = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start).map((c) => c.id)
const plain = await preview(0.5)
check('a clip with no color change has nothing to save: it says what to do first', /no color change to save yet/.test(await failsWith('saveGradeAsLut', { id: one })))
await act('addLut', { path: curvyFile })
made.push('Trial curvy')
await act('setLut', { ids: [one], lut: 'Trial curvy', amount: 0.7 })
const lutOnly = await settled(0.5, plain)
const GRADE = { brightness: 1.08, contrast: 1.2, saturation: 1.35, temperature: 0.3, tint: -0.2, exposure: 0.25, gamma: 1.2, blacks: 0.04 }
await act('setClipColor', { ids: [one], color: GRADE })
const graded = await settled(0.5, lutOnly)
check('(the look under test changes the picture a lot)', worst(graded, plain) > 40, `by up to ${worst(graded, plain)} steps`)

r = await act('saveGradeAsLut', { id: one, name: 'Trial look' })
made.push(r.name)
check('saveGradeAsLut writes the look into the library under its name', r.name === 'Trial look' && r.size === 33 && r.replaced === false && r.applied === false && r.leftOut.length === 0, JSON.stringify({ ...r, file: '…' }))
check('it says what the look holds: the LUT at its strength, then the sliders', r.holds.length === 2 && /Trial curvy at 70%/.test(r.holds[0]) && /sliders/.test(r.holds[1]), r.holds.join(' | '))
const lookFile = r.file.split(path.sep).join('/')
check("the .cube file is in the TEST copy's own library, not in the project's or anyone's footage folder", fs.existsSync(lookFile) && /\/luts\/Trial look\.cube$/.test(lookFile) && !lookFile.toLowerCase().startsWith(ROOT.toLowerCase()), lookFile)
const cubeLines = fs.readFileSync(lookFile, 'utf8').split('\n')
check('the file is an ordinary .cube file: a title, where it came from, its size, 33 x 33 x 33 colors', cubeLines[0] === 'TITLE "Trial look"' && /^# Made with Kumi Studio from the color of gradient \(LUT Trial curvy at 70%, then the Color sliders\)$/.test(cubeLines[1]) && cubeLines[2] === 'LUT_3D_SIZE 33' && cubeLines.filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).length === 33 * 33 * 33, cubeLines.slice(0, 3).join(' / '))
let lib = await act('listLuts')
check('the LUTs tab lists it', lib.luts.some((l) => l.name === 'Trial look' && l.size === 33))
p = await state()
check('the clip itself is left as it was', p.clips.find((c) => c.id === one).color.contrast === 1.2 && p.clips.find((c) => c.id === one).color.luts.length === 1 && p.clips.find((c) => c.id === one).color.luts[0].name === 'Trial curvy' && p.clips.find((c) => c.id === one).color.luts[0].amount === 0.7)

// THE POINT: the saved LUT, alone on an untouched clip, gives the same picture as the LUT + sliders it came from
await act('setLut', { ids: [two], lut: 'Trial look' })
const viaLut = await settled(2.5, plain)
check('the saved LUT alone gives the same picture as the color it was made from (preview)', worst(viaLut, graded) <= 6 && mean(viaLut, graded) <= 1.5, `worst ${worst(viaLut, graded)} steps, on average ${mean(viaLut, graded).toFixed(2)}`)
// and in an export: both clips in one file, a frame of each
{
  const file = `${dir}/both.mov`
  const ex = await act('exportTo', { path: file, preset: 'Master', loudness: null })
  const frame = (t) => {
    const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', ex.outputPath, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
    return POINTS.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
  }
  const a = frame(0.5)
  const b = frame(2.5)
  check('and in an export', worst(b, a) <= 8 && mean(b, a) <= 2, `worst ${worst(b, a)} steps, on average ${mean(b, a).toFixed(2)}`)
  check('(the export of the original color matches its preview, as always)', worst(a, graded) <= 8, `worst ${worst(a, graded)}`)
}

// a LUT that holds only another LUT at full strength is that LUT, entry for entry
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 4 })
p = await state()
const three = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start)[2].id
await act('setLut', { ids: [three], lut: 'Trial curvy' })
r = await act('saveGradeAsLut', { id: three, name: 'Trial copy', size: 17 })
made.push(r.name)
{
  const want = fs.readFileSync(curvyFile, 'utf8').split('\n').filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).map((l) => l.split(' ').map(Number))
  const got = fs.readFileSync(r.file, 'utf8').split('\n').filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).map((l) => l.split(' ').map(Number))
  const off = Math.max(...got.map((q, i) => Math.max(...q.map((x, k) => Math.abs(x - want[i][k])))))
  check('a look that is only one LUT at full strength comes out as that LUT, entry for entry', r.size === 17 && got.length === want.length && off < 1e-5, `${got.length} entries, off by ${off}`)
}

// names
r = await act('saveGradeAsLut', { id: one, name: 'Trial look' })
made.push(r.name)
check('the same name again does not write over the first: the new one gets a number', r.name === 'Trial look 2' && r.replaced === false, r.name)
await act('setClipColor', { ids: [one], color: { ...GRADE, saturation: 0 } })
const grey = await settled(0.5, graded)
r = await act('saveGradeAsLut', { id: one, name: 'Trial look', replace: true })
check('replace: true writes over the LUT of that name', r.name === 'Trial look' && r.replaced === true, JSON.stringify({ ...r, file: '…' }))
const viaReplaced = await settled(2.5, viaLut)
check('and the clip that uses that LUT shows the new look at once', worst(viaReplaced, grey) <= 6, `worst ${worst(viaReplaced, grey)}`)
r = await act('saveGradeAsLut', { id: one })
made.push(r.name)
check('with no name it is called after the clip', r.name === 'gradient look', r.name)
check('a size that makes no sense is refused in plain words', /whole number from 2 to 65/.test(await failsWith('saveGradeAsLut', { id: one, size: 500 })))

// apply: the clip's own settings are swapped for the LUT (one undo step)
await act('setEffects', { ids: [one], sharpen: 0.5 })
const beforeApply = await settled(0.5)
r = await act('saveGradeAsLut', { id: one, name: 'Trial applied', apply: true })
made.push(r.name)
p = await state()
const c1 = p.clips.find((c) => c.id === one)
check('apply: true puts the new LUT on the clip in place of its color settings', r.applied === true && c1.color.brightness === 1 && c1.color.contrast === 1 && c1.color.saturation === 1 && c1.color.exposure === undefined && c1.color.luts.length === 1 && c1.color.luts[0].name === 'Trial applied', JSON.stringify(c1.color))
check('it names what a LUT cannot hold (sharpen), and leaves that on the clip', r.leftOut.join() === 'sharpen' && c1.fx.sharpen === 0.5, JSON.stringify(r.leftOut))
const afterApply = await settled(0.5)
check('the picture stays the same', worst(afterApply, beforeApply) <= 6, `worst ${worst(afterApply, beforeApply)}`)
await act('undo')
p = await state()
check('one undo brings the settings back', p.clips.find((c) => c.id === one).color.contrast === 1.2 && p.clips.find((c) => c.id === one).color.luts[0].name === 'Trial curvy')
await act('setEffects', { ids: [one], sharpen: 0 })

// a LUT whose file is gone cannot be worked into a look
await act('removeLut', { name: 'Trial curvy' })
check('a clip whose LUT file is missing says so, and what to do', /"Trial curvy" is on that clip but its file is not on this computer/.test(await failsWith('saveGradeAsLut', { id: one, name: 'Trial never' })))
await act('addLut', { path: curvyFile })

// ---- in the window ----
await act('select', [three])
await act('setLut', { ids: [three], lut: null })
await tab('Clip')
let btn = await evaluate(`(() => { const b = document.querySelector('.save-look'); return b ? { off: b.disabled, text: b.textContent.trim() } : null })()`)
check('the Color section has "Save this color as a LUT…", greyed out while there is nothing to save', !!btn && btn.off === true && /Save this color as a LUT/.test(btn.text), JSON.stringify(btn))
await tab('LUTs')
check('the LUTs tab says there is nothing to save yet for such a clip', (await rectOf('.lut-save')) === null && /Nothing to save yet/.test((await text('.lut-panel')) || ''))
await act('select', [one])
await tab('Clip')
btn = await evaluate(`(() => { const b = document.querySelector('.save-look'); return b ? { off: b.disabled } : null })()`)
check('with a color change the button is live', !!btn && btn.off === false)
await evaluate(`(document.querySelector('.save-look').click(), 1)`)
await sleep(300)
st = await whole()
const focused = await evaluate(`(document.activeElement === document.querySelector('.lut-save input'))`)
check('it opens the LUTs tab with the name box ready to type in', st.sideTab === 'luts' && focused === true, `${st.sideTab} / focused ${focused}`)
const ph = await evaluate(`document.querySelector('.lut-save input').placeholder`)
const note = await text('.lut-save-note')
check('the box suggests a name, and the note says what goes into the LUT', ph === 'gradient look' && /Trial curvy at 70%, then the Color sliders/.test(note || ''), `${ph} / ${note}`)
await input([...'UI look'].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 150 }]))
check('(typing in the box does not set off the editor’s shortcuts)', (await evaluate(`document.querySelector('.lut-save input').value`)) === 'UI look' && (await state()).clips.length === p.clips.length)
await evaluate(`(() => { const b = [...document.querySelectorAll('.lut-save button')].find((x) => x.textContent.trim() === 'Save as LUT'); b && b.click(); return 1 })()`)
for (let i = 0; i < 20 && !(await evaluate(`!!document.querySelector('.lut-file[data-lut="UI look"]')`)); i++) await sleep(150)
made.push('UI look')
lib = await act('listLuts')
const status = await text('.statusbar span')
check('"Save as LUT" puts the look in the list under the typed name, and says so', lib.luts.some((l) => l.name === 'UI look') && (await evaluate(`!!document.querySelector('.lut-file[data-lut="UI look"]')`)) && /Saved the look as the LUT “UI look”/.test(status || ''), status)
check('the name box is empty again', (await evaluate(`document.querySelector('.lut-save input').value`)) === '')
await shot('trial-save-as-lut')

// tidy up: the looks this test made leave the test copy's library again
for (const name of [...new Set(made)]) {
  try { await act('removeLut', { name }) } catch { /* already gone */ }
}
await act('newProject')
await act('setProgramView', 'fit')
console.log(fails ? `\n${fails} check(s) FAILED` : '\nall checks passed')
process.exit(fails ? 1 : 0)
