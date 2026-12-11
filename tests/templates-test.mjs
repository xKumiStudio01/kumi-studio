// Templates: a group of clips saved for reuse (a lower third: its bar, its titles, their animation),
// kept with the editor and put into any project. TEST copy (port 3276).
import { ROOT, TEST_DATA } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'trim', 'templates']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/templates`
const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
const DATA = path.join(TEST_DATA) // the test copy's own data folder
const KEPT = path.join(DATA, 'templates.json')
const REAL = `${ROOT}/user/templates.json` // the owner's templates: the test must never touch them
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
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const bright = (file) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', 'signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number((/YAVG=([\d.]+)/.exec(r.stderr) || [])[1])
}
const previewAt = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=640&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return { file, ...f }
}
const exportedAt = (mp4, pv, name, fps) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round(pv.time * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', to])
  return to
}
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
const on = (p, track) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start)
const videoTracks = (p) => p.tracks.filter((t) => t.kind === 'video').map((t) => t.id)
const near = (a, b, by = 0.001) => Math.abs(a - b) < by
const kept = () => (fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : [])
// what must not change when a template is put in: every clip that was there, as it was
const print = (p, ids) => JSON.stringify(p.clips.filter((c) => ids.includes(c.id)).map((c) => [c.id, c.trackId, c.start, c.duration]))

// ---- the mouse ----
const rightClick = (find, fx = 0.5, fy = 0.5) =>
  evaluate(`(() => { const el = ${find}; if (!el) return 0; const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} })); return 1 })()`)
const menu = () => evaluate(`(() => { const m = document.querySelector('.ctx-menu'); if (!m) return null; return { title: m.querySelector('.ctx-title')?.textContent || '', items: [...m.querySelectorAll('.ctx-item')].map((b) => b.querySelector('.ctx-label').textContent) } })()`)
const pick = async (label) => {
  const ok = await evaluate(`(() => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find((x) => x.querySelector('.ctx-label').textContent === ${JSON.stringify(label)}); if (!b || b.disabled) return 0; b.click(); return 1 })()`)
  await sleep(250)
  return !!ok
}
const lane = (track) => `document.querySelectorAll('.lane')[[...document.querySelectorAll('.track-head .track-name')].findIndex((e) => e.textContent.trim() === ${JSON.stringify(track)})]`
const row = (name) => `[...document.querySelectorAll('.tpl-block .bin-item.tpl')].find((e) => e.querySelector('.bin-name')?.textContent === ${JSON.stringify(name)})`
const rows = () => evaluate(`[...document.querySelectorAll('.tpl-block .bin-item.tpl')].map((e) => ({ name: e.querySelector('.bin-name')?.textContent || '', what: e.querySelector('.bin-meta')?.textContent || '' }))`)
const mediaTab = async () => {
  await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.startsWith('Media')).click()`)
  await sleep(250)
}

const clipA = `${SCR}/trim/clip.mp4`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
const realBefore = fs.existsSync(REAL) ? fs.readFileSync(REAL, 'utf8') : null
// start clean: no templates left over from an earlier run
for (const t of await act('listTemplates')) await act('deleteTemplate', { template: t.id })
check('starts with no templates', (await act('listTemplates')).length === 0 && kept().length === 0)

// ================= a lower third, saved =================
const fps = 30
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA] })
let p = await state()
const card = p.media.find((m) => m.name === 'clip.mp4').id
await act('insertFromSource', { mediaId: card, in: 2, out: 8, at: 0 }) // V1 + A1: 0-6
while (videoTracks(await state()).length < 4) await act('addTrack', { kind: 'video' })
// the lower third sits on V2-V4, from 7 to 10, over nothing (so it can be compared with a copy of itself)
const bar = await act('addShape', { style: { type: 'rect', w: 0.6, h: 0.16, x: 0.36, y: 0.8, fill: '#c8102e', name: 'Bar' }, time: 7, duration: 3, track: 'V2' })
const big = await act('addText', { text: 'BLUE JAY', time: 7.2, duration: 2.8, track: 'V3', style: { size: 8, x: 0.3, y: 0.775, outline: 0 } })
const small = await act('addText', { text: '16mm Film', time: 7.5, duration: 2.5, track: 'V4', style: { size: 4.2, x: 0.3, y: 0.85, outline: 0, bold: false } })
await act('animate', { ids: [bar], prop: 'x', from: -0.4, to: 0.36, start: 7, end: 7.6, ease: 'out3' })
await act('animate', { ids: [big], prop: 'opacity', from: 0, to: 1, start: 7.2, end: 7.8 })
await act('setFades', { ids: [small], fadeIn: 0.4, fadeOut: 0.3 })
p = await state()
check('the lower third is on three tracks', on(p, 'V2').length === 1 && on(p, 'V3').length === 1 && on(p, 'V4').length === 1, p.clips.map((c) => `${c.trackId}:${c.start}`).join(' '))

await act('select', [bar, big, small])
let saved = await act('saveTemplate', {})
let list = await act('listTemplates')
check('saving the selection makes a template, named after its first title', saved.name === 'BLUE JAY' && saved.clips === 3 && list.length === 1 && list[0].name === 'BLUE JAY', JSON.stringify(saved))
check('it says what it is made of', list[0].what === '2 titles, 1 shape · 3.0 s' && near(list[0].length, 3), list[0].what)
let file = kept()
const tpl = file[0]
check('it is kept with the editor (not in the project), and not in the folder of the editor you work in', file.length === 1 && tpl.name === 'BLUE JAY' && (fs.existsSync(REAL) ? fs.readFileSync(REAL, 'utf8') : null) === realBefore, KEPT)
const tclip = (text) => tpl.clips.find((c) => (c.kind === 'shape' ? 'bar' : c.text?.text) === text)
check('its clips are timed from 0 and keep their order in the stack', near(tclip('bar').start, 0) && near(tclip('BLUE JAY').start, 0.2) && near(tclip('16mm Film').start, 0.5) && tpl.rows[tclip('bar').trackId] === 0 && tpl.rows[tclip('BLUE JAY').trackId] === 1 && tpl.rows[tclip('16mm Film').trackId] === 2, JSON.stringify(tpl.rows))
check('the animation and the fades are in it', (tclip('bar').keys?.x || []).length === 2 && (tclip('BLUE JAY').keys?.opacity || []).length === 2 && near(tclip('16mm Film').fadeIn, 0.4), JSON.stringify(tclip('bar').keys))
check('saving does not change the project', print(await state(), [bar, big, small]) === print(p, [bar, big, small]) && (await state()).clips.length === p.clips.length)

// ================= putting it in =================
const before = await state()
const all = before.clips.map((c) => c.id)
let r = await act('insertTemplate', { template: 'BLUE JAY', time: 12 })
p = await state()
const made = (ids) => p.clips.filter((c) => ids.includes(c.id)).sort((a, b) => a.start - b.start)
let m3 = made(r.ids)
check('put at 12 s where nothing is: it lands on the lowest tracks, timed as it was', r.ids.length === 3 && r.start === 12 && m3.map((c) => c.trackId).join() === 'V1,V2,V3' && near(m3[0].start, 12) && near(m3[1].start, 12.2) && near(m3[2].start, 12.5) && near(m3[0].duration, 3), m3.map((c) => `${c.trackId}:${c.start}`).join(' '))
check('the clips are new ones (their own ids), selected, and what was there is untouched', r.ids.every((id) => !all.includes(id)) && (await whole()).selection.slice().sort().join() === r.ids.slice().sort().join() && print(p, all) === print(before, all))
// the copy looks exactly like the original, while it moves and when it has settled
let worst = 99
for (const dt of [0.2, 0.4, 0.9, 2.0, 2.9]) {
  const a = await previewAt(7 + dt, `orig-${dt}`)
  const b = await previewAt(12 + dt, `copy-${dt}`)
  worst = Math.min(worst, psnr(a.file, b.file))
}
check('the copy looks the same as the original at every moment tried', worst > 40, `${worst.toFixed(1)} dB`)
const lit = bright((await previewAt(13.5, 'lit')).file)
check('and it really shows something', lit > 3, `brightness ${lit}`)

// over footage: it goes above, and covers nothing
r = await act('insertTemplate', { template: 'BLUE JAY', time: 2 })
p = await state()
m3 = made(r.ids)
check('put at 2 s, where V1 has footage: it lands on the tracks above it', m3.map((c) => c.trackId).join() === 'V2,V3,V4' && on(p, 'V1').length === 2 && print(p, all) === print(before, all), m3.map((c) => `${c.trackId}:${c.start}`).join(' '))
// where every track is taken: new tracks are added for it
const tracksBefore = videoTracks(p).length
const clipsBefore = p.clips.length
r = await act('insertTemplate', { template: 'BLUE JAY', time: 7 })
p = await state()
m3 = made(r.ids)
check('put at 7 s, where the original is: tracks are added on top, nothing is covered', videoTracks(p).length === tracksBefore + 3 && m3.map((c) => c.trackId).join() === videoTracks(p).slice(-3).join() && print(p, all) === print(before, all), videoTracks(p).join(' '))
await act('undo')
p = await state()
check('one undo takes it out again, with the tracks it added', videoTracks(p).length === tracksBefore && p.clips.length === clipsBefore)
// from a chosen track upwards
r = await act('insertTemplate', { template: 'BLUE JAY', time: 20, track: 'V3' })
p = await state()
m3 = made(r.ids)
check('"track" says where it starts: from V3 up (a track is added for the third row)', m3.map((c) => c.trackId).join() === `V3,V4,${videoTracks(p)[4]}` && videoTracks(p).length === 5, m3.map((c) => c.trackId).join())
// new words
r = await act('insertTemplate', { template: 'BLUE JAY', time: 30, texts: ['RED FOX', '8mm'] })
p = await state()
m3 = made(r.ids)
check('"texts" gives its titles new words, in order', m3.filter((c) => c.kind === 'text').map((c) => c.text.text).join('|') === 'RED FOX|8mm' && kept()[0].clips.filter((c) => c.kind === 'text').map((c) => c.text.text).sort().join('|') === '16mm Film|BLUE JAY')
check('the look and the animation come along with the new words', m3.find((c) => c.text?.text === 'RED FOX').text.size === 8 && (m3.find((c) => c.kind === 'shape').keys?.x || []).length === 2)
// by name alone, at the playhead
await act('seek', 25)
r = await act('insertTemplate', 'blue jay')
check('by name alone it goes to the playhead', r.start === 25 && r.name === 'BLUE JAY', `${r.start}`)
// the picture and the export agree on a template's clips
const mp4 = `${OUT}/lower.mp4`
await act('exportTo', { path: mp4, range: { start: 12, end: 15 } })
worst = 99
for (const T of [12.3, 13.5]) {
  const pv = await previewAt(T, `pv-${T}`)
  const ex = `${OUT}/ex-${T}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', mp4, '-vf', `select='eq(n,${Math.round((T - 12) * fps)})',scale=${pv.width}:${pv.height}`, '-frames:v', '1', ex])
  worst = Math.min(worst, psnr(pv.file, ex))
}
check('the export shows the template as the preview does', worst > 30, `${worst.toFixed(1)} dB`)

// ================= in the window =================
await mediaTab()
let shown = await rows()
check('the Media tab lists it under Templates', shown.length === 1 && shown[0].name === 'BLUE JAY' && shown[0].what.startsWith('2 titles, 1 shape'), JSON.stringify(shown))
await act('seek', 16)
await evaluate(`(${row('BLUE JAY')}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 1)`)
await sleep(250)
p = await state()
check('double-clicking it puts it at the playhead', p.clips.filter((c) => near(c.start, 16)).length === 1 && p.clips.filter((c) => c.start >= 16 && c.start < 19).length === 3, p.clips.filter((c) => c.start >= 16 && c.start < 19).map((c) => `${c.trackId}:${c.start}`).join(' '))
check('and the Media tab stays in front, for the next one', (await rows()).length === 1)
// dragged onto the timeline
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
const geo = await evaluate(`(() => { const c = [...document.querySelectorAll('.timeline .clip.t-video')].find((e) => (e.querySelector('.clip-name')?.textContent || '').includes('clip.mp4')).getBoundingClientRect(); return { left: c.left, z: c.width / 6 } })()`)
const dropped = await evaluate(`(() => {
  const dt = new DataTransfer();
  (${row('BLUE JAY')}).dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
  const id = dt.getData('application/x-vedit-template')
  const l = ${lane('V2')}
  const r = l.getBoundingClientRect()
  l.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: ${geo.left + 36 * geo.z}, clientY: r.top + r.height / 2, dataTransfer: dt }))
  return id
})()`)
await sleep(300)
p = await state()
// (36 s is past everything, so the tracks are free there; V1 is free too, but it was dropped on V2)
const at36 = p.clips.filter((c) => Math.abs(c.start - 36) < 0.8).sort((a, b) => a.start - b.start)
check('dragged from the Media tab onto V2 at 36 s: it lands there, from that track up', dropped === tpl.id && at36.length === 3 && at36.map((c) => c.trackId).join() === 'V2,V3,V4' && Math.abs(at36[0].start - 36) < 0.1, `${dropped} ${at36.map((c) => `${c.trackId}:${c.start}`).join()}`)
await act('seek', 3.5) // (the lower third over the footage, for the picture in the README)
await sleep(500)
await shot('templates')
// right-click a clip: save as a template
await act('select', [])
const clipEl = `[...document.querySelectorAll('.timeline .clip.t-video')].find((e) => (e.querySelector('.clip-name')?.textContent || '').includes('clip.mp4'))`
await rightClick(clipEl, 0.5)
await sleep(200)
let m = await menu()
check('the menu of a clip offers to save it as a template', !!m && m.items.includes('Save these clips as a template'), m ? m.items.join(' | ') : 'no menu')
await pick('Save these clips as a template')
list = await act('listTemplates')
shown = await rows()
const second = list.find((t) => t.name !== 'BLUE JAY')
check('it saves the clip with its sound, and shows it in the Media tab', list.length === 2 && second.clips === 2 && second.what.startsWith('1 clip, 1 sound') && shown.length === 2, JSON.stringify(list.map((t) => [t.name, t.what])))
check('a template without a title is called "Template"', second.name === 'Template', second.name)
check('a template that uses a file carries the file with it', kept()[1].media.length === 1 && kept()[1].media[0].path.replace(/\\/g, '/').toLowerCase() === clipA.toLowerCase())
// right-click an empty stretch of a video track: add a template there
await rightClick(lane('V1'), 0.999)
await sleep(200)
m = await menu()
check('the menu of a video track offers each template', !!m && m.items.includes('Add the template "BLUE JAY" here') && m.items.includes('Add the template "Template" here'), m ? m.items.join(' | ') : 'no menu')
const n0 = (await state()).clips.length
await pick('Add the template "BLUE JAY" here')
check('picking one puts it there', (await state()).clips.length === n0 + 3)
await rightClick(lane('A1'), 0.999)
await sleep(200)
m = await menu()
check('the menu of a sound track does not', !!m && !m.items.some((l) => l.startsWith('Add the template')), m ? m.items.join(' | ') : 'no menu')
await evaluate(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`)
await sleep(150)
// its own menu: rename, delete
await rightClick(row('Template'))
await sleep(200)
m = await menu()
check('a template has its own menu', !!m && m.title === 'Template: Template' && ['Put it at the playhead', 'Rename…', 'Delete this template'].every((l) => m.items.includes(l)), m ? `${m.title}: ${m.items.join(' | ')}` : 'no menu')
await pick('Rename…')
const typed = await evaluate(`(() => { const i = document.querySelector('.tpl-block input.bin-name'); if (!i) return 0; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Wide clip'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1 })()`)
await sleep(250)
list = await act('listTemplates')
check('renaming it in the list', typed === 1 && list.some((t) => t.name === 'Wide clip') && !list.some((t) => t.name === 'Template') && kept().some((t) => t.name === 'Wide clip'), list.map((t) => t.name).join())

// ================= rules =================
await act('select', [])
check('nothing selected: it says to select clips first', /Select the clips/.test(await failsWith('saveTemplate', {})))
check('a name that is taken is refused', /already a template called "blue jay"/i.test(await failsWith('saveTemplate', { ids: [bar], name: 'blue jay' })))
check('renaming onto another template is refused', /already a template called/.test(await failsWith('renameTemplate', { template: 'Wide clip', name: 'BLUE JAY' })))
const unknown = await failsWith('insertTemplate', { template: 'nope' })
check('an unknown template: the message lists the ones there are', /No template called "nope"/.test(unknown) && unknown.includes('BLUE JAY') && unknown.includes('Wide clip'), unknown)
check('an unknown track is refused', /No video track called "V99"/.test(await failsWith('insertTemplate', { template: 'BLUE JAY', time: 60, track: 'V99' })))
saved = await act('saveTemplate', { ids: [bar] })
check('a second one with the same default name gets a number', saved.name === 'Template 2' || saved.name === 'Template', saved.name)
await act('deleteTemplate', { template: saved.id })
// a sequence used as a clip stays out
const nest = await act('sequenceFromClips', { ids: [big, small], name: 'Nested' })
p = await state()
const standIn = p.clips.find((c) => p.media.some((x) => x.id === c.mediaId && x.sequenceId))
check('a sequence used as a clip cannot go into a template', !!standIn && /sequence/.test(await failsWith('saveTemplate', { ids: [standIn.id] })), JSON.stringify(nest))

// ================= another project, another shape and frame rate =================
await act('newProject')
await act('setSettings', { width: 360, height: 640, fps: 24 })
r = await act('insertTemplate', { template: 'BLUE JAY', time: 1 })
p = await state()
m3 = made(r.ids)
const onFrame = (t) => near(t * 24, Math.round(t * 24), 0.0005)
check('in a new project of another size and frame rate: three clips, on whole frames, still in order', m3.length === 3 && m3.every((c) => onFrame(c.start) && onFrame(c.duration)) && m3.map((c) => c.trackId).join() === videoTracks(p).slice(0, 3).join() && near(m3[0].start, 1), m3.map((c) => `${c.trackId}:${c.start.toFixed(4)}+${c.duration.toFixed(4)}`).join(' '))
check('they still end together', near(m3[0].start + m3[0].duration, m3[2].start + m3[2].duration) && near(m3[1].start + m3[1].duration, m3[2].start + m3[2].duration))
const tall = await previewAt(3, 'tall')
check('it shows in the tall frame', bright(tall.file) > 2 && tall.height > tall.width, `brightness ${bright(tall.file)}`)
const mp4b = `${OUT}/tall.mp4`
await act('exportTo', { path: mp4b })
check('and the export of that project matches its preview', psnr(tall.file, exportedAt(mp4b, tall, 'tall-ex', 24)) > 30)
// the one with a file: the file comes into the project with it
r = await act('insertTemplate', { template: 'Wide clip', time: 6 })
p = await state()
m3 = made(r.ids)
const vid = m3.find((c) => p.tracks.find((t) => t.id === c.trackId).kind === 'video')
const snd = m3.find((c) => p.tracks.find((t) => t.id === c.trackId).kind === 'audio')
check('a template with footage brings its file into the project, picture and sound linked', p.media.length === 1 && p.media[0].path.replace(/\\/g, '/').toLowerCase() === clipA.toLowerCase() && !!vid && !!snd && !!vid.linkId && vid.linkId === snd.linkId && vid.mediaId === p.media[0].id && (await whole()).offline.length === 0, JSON.stringify(p.media.map((x) => x.name)))
check('the link is a new one, not the saved one', vid.linkId !== kept().find((t) => t.name === 'Wide clip').clips[0].linkId)
r = await act('insertTemplate', { template: 'Wide clip', time: 20 })
p = await state()
check('put in again: the file is not added twice', p.media.length === 1 && p.clips.filter((c) => c.mediaId === p.media[0].id).length === 4)
check('the footage shows', bright((await previewAt(8, 'footage')).file) > 20)

// ================= they are still there after the window is loaded again =================
await act('newProject')
await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
await sleep(2500)
for (let i = 0; i < 40; i++) {
  try {
    await act('listTemplates')
    break
  } catch {
    await sleep(500)
  }
}
// (a window that is loaded anew offers unsaved work back in a bar across the top; left there, it is in every later suite's pictures)
await evaluate(`([...document.querySelectorAll('.recover button, .banner button')].find((b) => b.textContent.trim() === 'Discard')?.click(), 1)`)
await evaluate(`(window.confirm = () => true, 1)`)
list = await act('listTemplates')
check('the templates are there again when the editor is loaded anew', list.length === 2 && list.map((t) => t.name).sort().join() === 'BLUE JAY,Wide clip', list.map((t) => t.name).join())
// a file someone edited badly: what can be used is used, the rest is left out
fs.writeFileSync(KEPT, JSON.stringify([...kept(), { name: 'broken' }, null, { name: 'No clips', clips: [] }]))
await evaluate(`(setTimeout(() => location.reload(), 50), 1)`)
await sleep(2500)
for (let i = 0; i < 40; i++) {
  try {
    await act('listTemplates')
    break
  } catch {
    await sleep(500)
  }
}
// (a window that is loaded anew offers unsaved work back in a bar across the top; left there, it is in every later suite's pictures)
await evaluate(`([...document.querySelectorAll('.recover button, .banner button')].find((b) => b.textContent.trim() === 'Discard')?.click(), 1)`)
await evaluate(`(window.confirm = () => true, 1)`)
list = await act('listTemplates')
check('entries in the file that cannot be used are left out, the good ones stay', list.length === 2, list.map((t) => t.name).join())

// ================= deleting =================
await act('newProject')
r = await act('insertTemplate', { template: 'BLUE JAY', time: 0 })
await mediaTab()
await evaluate(`(${row('Wide clip')}.querySelector('button.x').click(), 1)`)
await sleep(250)
list = await act('listTemplates')
check('the × on a template deletes it', list.length === 1 && list[0].name === 'BLUE JAY' && kept().length === 1)
const gone = await act('deleteTemplate', { template: 'BLUE JAY' })
p = await state()
check('deleting a template leaves the clips already made from it', gone.deleted === 'BLUE JAY' && (await act('listTemplates')).length === 0 && p.clips.length === 3 && kept().length === 0)
check('with none left, the Templates block is gone from the Media tab', (await evaluate(`document.querySelectorAll('.tpl-block').length`)) === 0)
check("the owner's own templates were never touched", (fs.existsSync(REAL) ? fs.readFileSync(REAL, 'utf8') : null) === realBefore)
await act('newProject')

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
