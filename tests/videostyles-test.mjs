// Video styles (2026-12-08): the look of a whole video as one package. One step sets the caption
// look, the look of the titles, a title animation, the transitions and the color (as one layer above
// the footage and below the titles); a finished video's look can be saved as a style of the owner's
// own, kept with the editor. TEST copy (port 3276).
import { execFileSync } from 'node:child_process'
import { TEST_DATA } from './paths.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim', 'vstyles']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/vstyles`
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const DATA = path.join(TEST_DATA) // the test copy's own data folder
const KEPT = path.join(DATA, 'video-styles.json')
const REAL = `${ROOT}/user/video-styles.json` // the owner's own styles: the test must never touch them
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
const refused = (name, args) => act(name, args).then(() => null, (e) => String(e.message))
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
const proj = async () => (await whole()).project
const typeText = (text) => input([...text].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 150 }]))
const click = (x, y) => input([{ type: 'mouseMove', x, y }, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, { wait: 250 }])
const middle = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
const onDisk = () => {
  try { return JSON.parse(fs.readFileSync(KEPT, 'utf8')) } catch { return null }
}
const stamp = (f) => {
  try { return fs.statSync(f).mtimeMs } catch { return 0 }
}
// the preview picture at a time, and the color of a small patch of it (fractions of the frame)
let shots = 0
const previewAt = async (T) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/pv${shots++}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
const rgbAt = (file, fx, fy) => {
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `crop=12:12:iw*${fx}-6:ih*${fy}-6,scale=1:1:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return [raw[0], raw[1], raw[2]]
}
const spread = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b)
const videoTracks = (p) => p.tracks.filter((t) => t.kind === 'video')
const trackIndex = (p, id) => videoTracks(p).findIndex((t) => t.id === id)
const layersOf = (p) => p.clips.filter((c) => c.fromStyle)

const clip = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clip)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clip])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const realBefore = stamp(REAL)
for (const s of (await act('listVideoStyles')).styles.filter((x) => x.yours)) await act('deleteVideoStyle', s.name)

// ======================= the ready-made styles =======================
let list = await act('listVideoStyles')
check('six ready-made styles, each said in words', list.styles.length === 6 && list.styles.every((s) => !s.yours && s.what.length > 20 && s.parts.length >= 4) && list.inUse === null, list.styles.map((s) => `${s.name}:${s.parts.length}`).join(', '))
const bold = list.styles.find((s) => s.name === 'Bold shorts')
check('"Bold shorts" has all five parts, named', bold.parts.map((p) => p.part).join(',') === 'captions,titles,motion,transitions,color' && /Stomp/.test(bold.parts[2].what), JSON.stringify(bold.parts))

// ======================= a small video =======================
await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(400)
await act('seek', 8)
await act('split')
await sleep(200)
let p = await proj()
const second = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start)[1]
await act('setTransition', { ids: [second.id], kind: 'dissolve', duration: 0.5 })
const shortTitle = await act('addText', { text: 'BIG NEWS', time: 1, duration: 4, style: { x: 0.3, y: 0.2, size: 11 } })
const longTitle = await act('addText', { text: 'This title has far too many words to stomp', time: 10, duration: 4 })
// a red block on a track above the titles' track: it must keep its color under any style
const block = await act('addShape', { time: 1, duration: 4, style: { type: 'rect', x: 0.8, y: 0.75, w: 0.2, h: 0.3, fill: '#ff0000', fillAlpha: 1, strokeWidth: 0 } })
p = await proj()
const before = JSON.stringify(p)
const footageEnd = Math.max(...p.clips.filter((c) => c.trackId === 'V1').map((c) => c.start + c.duration))
const titleTrack = p.clips.find((c) => c.id === shortTitle).trackId
check('the test video: footage on V1, a title right above it, a transition', titleTrack === 'V2' && trackIndex(p, titleTrack) === 1 && p.clips.find((c) => c.id === second.id).dissolve === 0.5, `title on ${titleTrack}`)
const eff = (await act('listVideoStyles')).styles.find((s) => s.name === 'Bold shorts').onThisVideo
check('before anything changes, a style says what it would change here', eff.captions === true && eff.titles === 2 && eff.motion === 1 && eff.motionLong === 1 && eff.transitions === 1 && eff.color === true, JSON.stringify(eff))
const grayBefore = spread(rgbAt(await previewAt(2), 0.1, 0.6))

// ======================= one click =======================
let r = await act('applyVideoStyle', 'bold shorts')
p = await proj()
let st = p.clips.find((c) => c.id === shortTitle)
let lt = p.clips.find((c) => c.id === longTitle)
check('captions: the look is set', r.changed.captions === true && p.captions.style.name === 'Pop' && p.captions.style.font === 'Impact' && p.captions.style.uppercase === true, JSON.stringify(p.captions?.style?.name))
check('titles: both get the look', r.changed.titles === 2 && st.text.font === 'Impact' && st.text.color === '#ffe100' && st.text.outline === 9 && lt.text.font === 'Impact')
check('a title keeps its words, its size and its place', st.text.text === 'BIG NEWS' && st.text.size === 11 && st.text.x === 0.3 && st.text.y === 0.2 && st.start === 1 && st.duration === 4, JSON.stringify({ size: st.text.size, x: st.text.x, y: st.text.y }))
check('title animation: the short title gets it, the long one keeps what it had', r.changed.motion === 1 && st.anim?.preset === 'Stomp' && !lt.anim, `${JSON.stringify(st.anim)} / ${JSON.stringify(lt.anim)}`)
let cut = p.clips.find((c) => c.id === second.id)
check('transitions: the one that was there changes kind and keeps its length', r.changed.transitions === 1 && cut.transition?.kind === 'zoom' && cut.dissolve === 0.5, JSON.stringify(cut.transition))
let layers = layersOf(p)
let layer = layers[0]
check('color: ONE adjustment layer over the whole video, named after the style', layers.length === 1 && layer.kind === 'adjust' && layer.start === 0 && Math.abs(layer.duration - footageEnd) < 0.001 && layer.name === 'Style color (Bold shorts)' && layer.color.saturation === 1.3 && layer.adjust.amount === 1, JSON.stringify({ start: layer?.start, d: layer?.duration, name: layer?.name }))
const order = videoTracks(p).map((t) => t.name).join(' < ')
check('the layer is on a track of its own above the footage and BELOW the titles', trackIndex(p, layer.trackId) === 1 && trackIndex(p, st.trackId) === 2 && trackIndex(p, p.clips.find((c) => c.id === block).trackId) === 3 && videoTracks(p)[1].name === 'Style', order)
check("the footage clips' own color is not touched", p.clips.filter((c) => c.trackId === 'V1').every((c) => !c.color))
check('it says in words what it did', /"Bold shorts" is on: the caption look, the look of 2 titles, the Stomp animation on 1 title \(1 longer than 3 words kept its own\), 1 transition \(Zoom[^)]*\), its color as one layer over the footage \(track Style\)\. Ctrl\+Z/.test(r.text) && (await whole()).project && (await act('listVideoStyles')).inUse === 'Bold shorts', r.text)
await act('undo')
check('one undo takes the whole style off', JSON.stringify(await proj()) === before)
await act('redo')

// ======================= the picture =======================
r = await act('applyVideoStyle', { style: 'Black & white film', parts: ['color'] })
p = await proj()
layers = layersOf(p)
check('another style takes the place of the first one\'s color layer, with no new track', layers.length === 1 && layers[0].fromStyle === 'Black & white film' && layers[0].color.saturation === 0 && videoTracks(p).map((t) => t.name).join(' < ') === order, videoTracks(p).map((t) => t.name).join(' < '))
check('only the chosen part changed', p.captions.style.name === 'Pop' && p.clips.find((c) => c.id === shortTitle).text.font === 'Impact' && r.changed.titles === 0 && r.changed.captions === false)
await act('select', [])
const pic = await previewAt(2)
const foot = rgbAt(pic, 0.1, 0.6)
const red = rgbAt(pic, 0.8, 0.75)
check('in the picture the footage is black and white now', grayBefore > 60 && spread(foot) < 12, `spread ${grayBefore} -> ${spread(foot)}  rgb ${foot}`)
check('and what lies ABOVE the layer keeps its color (the red block)', red[0] > 200 && red[1] < 60 && red[2] < 60, `rgb ${red}`)
// the export agrees
const mp4 = `${OUT}/bw.mp4`
fs.rmSync(mp4, { force: true })
await act('setRange', { in: 1.5, out: 2.5 }).catch(() => act('setInOut', { in: 1.5, out: 2.5 }).catch(() => null))
await act('exportTo', { path: mp4, range: 'inout' }).catch(() => act('exportTo', { path: mp4 }))
const exPng = `${OUT}/bw.png`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,10)'`, '-frames:v', '1', exPng])
const exFoot = rgbAt(exPng, 0.1, 0.6)
const exRed = rgbAt(exPng, 0.8, 0.75)
check('the export shows the same: grey footage, red block', spread(exFoot) < 12 && exRed[0] > 190 && exRed[1] < 70, `footage ${exFoot}  block ${exRed}`)

// ======================= locked tracks, and parts =======================
await evaluate(`(() => { const h = [...document.querySelectorAll('.track-head')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(videoTracks(p)[2].name)})); h.querySelector('button[title="Lock track"]').click(); return 1 })()`)
await sleep(200)
r = await act('applyVideoStyle', { style: 'Documentary', parts: ['titles', 'transitions'] })
p = await proj()
check('titles on a locked track are left alone, and it says so', r.changed.titles === 0 && p.clips.find((c) => c.id === shortTitle).text.font === 'Impact' && /2 titles on a locked track were left alone/.test(r.text), r.text)
check('a transition on an unlocked track still changes', p.clips.find((c) => c.id === second.id).transition?.kind === 'dipBlack' && layersOf(p)[0].fromStyle === 'Black & white film')
await evaluate(`(() => { const h = [...document.querySelectorAll('.track-head')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(videoTracks(p)[2].name)})); h.querySelector('button[title="Lock track"]').click(); return 1 })()`)
await sleep(200)
check('a style that is not there is named, with the ones there are', /No video style called "Nope"\. There are: Clean talking head, Bold shorts/.test((await refused('applyVideoStyle', 'Nope')) || ''))
check('a part that is not a part is refused', /No part "music"/.test((await refused('applyVideoStyle', { style: 'Karaoke', parts: ['music'] })) || ''))

// ======================= a style of your own =======================
await act('applyVideoStyle', 'Karaoke')
await act('setText', { ids: [shortTitle, longTitle], font: 'Georgia', color: '#00ffcc', outline: 3 })
await act('setClipColor', { ids: [layersOf(await proj())[0].id], color: { brightness: 1, contrast: 1.2, saturation: 0.6, temperature: 0.2 } })
r = await act('saveVideoStyle', { name: '  My channel ' })
check('saving this video\'s look gives a style with all its parts, and says where each came from', r.name === 'My channel' && r.replaced === false && r.parts.map((x) => x.part).join(',') === 'captions,titles,motion,transitions,color' && /style color layer/.test(r.from.color) && /titles/.test(r.from.titles), JSON.stringify(r.from))
await sleep(300)
let disk = onDisk()
check("it is written to the editor's own styles file", Array.isArray(disk) && disk.length === 1 && disk[0].name === 'My channel' && disk[0].title.font === 'Georgia' && disk[0].title.color === '#00ffcc' && disk[0].captions.name === 'Karaoke' && disk[0].transition.kind === 'push' && disk[0].color.saturation === 0.6 && disk[0].color.temperature === 0.2 && !('luts' in disk[0].color), JSON.stringify(disk?.[0]).slice(0, 300))
check('the project file holds no list of styles', !JSON.stringify(await proj()).includes('"videoStyles"'))
check('the same name again is refused unless asked to replace', /already have a style called "My channel"/.test((await refused('saveVideoStyle', 'my channel')) || '') && (await act('saveVideoStyle', { name: 'my channel', replace: true })).replaced === true)
list = await act('listVideoStyles')
check('it is listed with the ready-made ones, as yours', list.styles.length === 7 && list.styles[6].name === 'my channel' && list.styles[6].yours === true)
check('a ready-made style cannot be deleted', /ready-made style/.test((await refused('deleteVideoStyle', 'Karaoke')) || ''))
// on another video, after the window was loaded again
await act('newProject')
await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
await sleep(2500)
for (let i = 0; i < 40; i++) {
  try { if ((await act('listVideoStyles')).styles.length) break } catch { await sleep(300) }
}
await sleep(500)
await evaluate(`(window.confirm = () => true, 1)`)
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(400)
const t2 = await act('addText', { text: 'HELLO', time: 1, duration: 3 })
r = await act('applyVideoStyle', 'My Channel')
p = await proj()
check('after a reload it goes on another video in one step', p.clips.find((c) => c.id === t2).text.font === 'Georgia' && p.clips.find((c) => c.id === t2).text.color === '#00ffcc' && p.captions.style.name === 'Karaoke' && layersOf(p).length === 1 && layersOf(p)[0].color.saturation === 0.6 && r.changed.transitions === 0, r.text)
check('a video with nothing on it gets no color layer, and it says so', await (async () => {
  await act('newProject')
  const x = await act('applyVideoStyle', 'Soft vlog')
  return x.changed.color === false && /no color yet/.test(x.text) && layersOf(await proj()).length === 0
})())

// ======================= the window =======================
await act('newProject')
await act('importPaths', { paths: [clip], placeAt: 0 })
await sleep(400)
const t3 = await act('addText', { text: 'HI THERE', time: 1, duration: 3 })
await evaluate(`[...document.querySelectorAll('.toolbar button, button')].find((b) => b.textContent.trim() === 'Styles…').click()`)
await sleep(400)
let cards = await evaluate(`[...document.querySelectorAll('.style-card')].map((c) => ({ name: c.dataset.style, on: c.classList.contains('on'), yours: !!c.querySelector('.tag') }))`)
check('the Styles button opens a window with a card per style', cards.length === 7 && cards[0].on && cards[6].name === 'my channel' && cards[6].yours, JSON.stringify(cards.map((c) => c.name)))
let at = await middle('.style-card[data-style="Documentary"]')
await click(at.x, at.y)
let detail = await evaluate(`({ what: document.querySelector('.style-what').textContent, parts: [...document.querySelectorAll('.style-part')].map((l) => l.dataset.part + ':' + l.querySelector('.part-here').textContent) })`)
check('clicking a card shows what it is and what it would change on THIS video', /^Documentary\./.test(detail.what) && detail.parts.length === 4 && detail.parts.some((x) => x === 'titles:1 title') && detail.parts.some((x) => /transitions:no transitions yet/.test(x)), JSON.stringify(detail))
await shot('video-styles-window')
at = await middle('.style-part[data-part="color"] input')
await click(at.x, at.y)
await evaluate(`[...document.querySelectorAll('.style-detail button')].find((b) => b.textContent.trim() === 'Use this style').click()`)
await sleep(400)
p = await proj()
const statusLine = (await whole()).project && (await evaluate(`document.querySelector('.statusbar, .status')?.textContent || ''`))
check('"Use this style" with Color unticked: the rest goes on, no color layer, the window closes', p.captions?.style.size === 3.6 && p.clips.find((c) => c.id === t3).text.font === 'Georgia' && layersOf(p).length === 0 && (await evaluate(`!document.querySelector('.styles-grid')`)), statusLine.slice(0, 120))
// saving from the window
await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Styles…').click()`)
await sleep(300)
await evaluate(`(document.querySelector('.style-save input').focus(), 1)`)
await typeText('Second look')
await evaluate(`document.querySelector('.style-save button').click()`)
await sleep(400)
const savedLine = await evaluate(`document.querySelector('.style-saved')?.textContent || ''`)
list = await act('listVideoStyles')
check('a name and Save in the window keeps this video\'s look as a style', list.styles.some((s) => s.name === 'Second look' && s.yours) && /Saved “Second look” with: captions, titles/.test(savedLine), savedLine)
await evaluate(`document.querySelector('.modal-head .x').click()`)
await sleep(200)

// ======================= clean up =======================
for (const s of (await act('listVideoStyles')).styles.filter((x) => x.yours)) await act('deleteVideoStyle', s.name)
await sleep(300)
disk = onDisk()
check('deleting your own styles leaves the ready-made six', Array.isArray(disk) && disk.length === 0 && (await act('listVideoStyles')).styles.length === 6)
check("the owner's own styles file was never touched", stamp(REAL) === realBefore, `${realBefore} -> ${stamp(REAL)}`)
await act('newProject')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
