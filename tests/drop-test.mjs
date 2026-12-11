// A tester's find (2026-12-09, on 0.1.4): he dragged a second sequence onto the first one's
// timeline and "either the audio or the video gets overwritten". The cause was wider than
// sequences: whatever is dropped on ONE track has two halves, and the half he did not point at
// (the sound when he dropped on a video track, the picture when he dropped on an audio track)
// always went to A1 / V1 and replaced what was there.
// The rule now, checked here: a clip put on the timeline replaces only what is on the track that
// was pointed at. Its other half goes on the same row of the other kind when that is free there
// (or when what is there is the other half of the very clips being replaced), else on the lowest
// free track, else on a new track. With no track pointed at (a menu, a command without tracks)
// nothing is replaced at all.
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'trim', 'transitions', 'drop']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/drop`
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
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const state = async () => (await get('/state')).project
const statusLine = () => evaluate(`(document.querySelector('.statusbar span') || document.querySelector('.statusbar')).textContent`)
const near = (a, b, by = 0.05) => Math.abs(a - b) <= by
const fps = 30

const clipA = `${SCR}/trim/clip.mp4`
const clipB = `${SCR}/transitions/other.mp4`
const tone = `${OUT}/tone.wav`
if (!fs.existsSync(clipA)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', clipA])
if (!fs.existsSync(clipB)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', clipB])
if (!fs.existsSync(tone)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=2', tone])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: 640, height: 360, fps })
await act('importPaths', { paths: [clipA, clipB, tone] })
let p = await state()
const mCard = p.media.find((m) => m.name === 'clip.mp4').id
const mSoft = p.media.find((m) => m.name === 'other.mp4').id
const mTone = p.media.find((m) => m.name === 'tone.wav').id

// the tester's two sequences, each with a different video
await act('insertFromSource', { mediaId: mCard, in: 0, out: 6, at: 0 }) // "Sequence 1": the test card, 0 to 6, on V1 / A1
await act('newSequence', { name: 'Two' })
await act('insertFromSource', { mediaId: mSoft, in: 0, out: 2, at: 0 }) // "Two": the other video, 2 s
await act('openSequence', { name: 'Sequence 1' })
p = await state()
const mTwo = p.media.find((m) => m.sequenceId && m.name === 'Two').id
const origV = p.clips.find((c) => c.trackId === 'V1')
const origA = p.clips.find((c) => c.trackId === 'A1')
const same = (now, was) => !!now && now.start === was.start && now.duration === was.duration && now.in === was.in && now.trackId === was.trackId && now.mediaId === was.mediaId
// the two clips this sequence started with, as they are now (null = cut, moved or gone)
const untouched = (q) => same(q.clips.find((c) => c.id === origV.id), origV) && same(q.clips.find((c) => c.id === origA.id), origA) && q.clips.filter((c) => c.mediaId === mCard).length === 2
const others = (q) => q.clips.filter((c) => c.id !== origV.id && c.id !== origA.id)
const where = (q) => others(q).map((c) => `${c.trackId}:${c.start}-${Math.round((c.start + c.duration) * 100) / 100}`).sort().join(' ')
const back = async () => {
  for (let i = 0; i < 12; i++) {
    const q = await state()
    if (q.clips.length === 2 && untouched(q) && q.tracks.length === 6) return
    await act('undo')
  }
  throw new Error('could not get back to the two clips the test started with')
}

// ---- dragged from the Media tab, as he did it ----
await evaluate(`([...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)
await evaluate(`(window.dispatchEvent(new Event('vedit-timeline-home')), 1)`)
await sleep(300)
const geo = await evaluate(`(() => { const c = document.querySelector('.timeline .clip.t-video').getBoundingClientRect(); return { left: c.left, z: c.width / 6 } })()`)
const lane = (track) => `document.querySelectorAll('.lane')[[...document.querySelectorAll('.track-head .track-name')].findIndex((e) => e.textContent.trim() === ${JSON.stringify(track)})]`
const drop = async (mediaId, track, time) => {
  const got = await evaluate(`(() => {
    const dt = new DataTransfer()
    document.querySelector('.bin-item[data-media="${mediaId}"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
    const l = ${lane(track)}
    const r = l.getBoundingClientRect()
    l.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: ${geo.left} + ${time} * ${geo.z}, clientY: r.top + r.height / 2, dataTransfer: dt }))
    return dt.getData('application/x-vedit-media')
  })()`)
  await sleep(250)
  return got
}

// 1. onto the free video track above the clip: this is what replaced his sound
let got = await drop(mTwo, 'V2', 1)
p = await state()
let nv = others(p).find((c) => c.trackId.startsWith('V'))
let na = others(p).find((c) => c.trackId.startsWith('A'))
check('a sequence dragged onto V2 over the clip: the clip under it and ITS SOUND are untouched', got === mTwo && untouched(p), where(p))
check('the sequence sits there as one clip: picture on V2, sound on A2 (the free track of the same row), linked', others(p).length === 2 && nv?.trackId === 'V2' && na?.trackId === 'A2' && near(nv.start, 1) && near(nv.duration, 2) && nv.mediaId === mTwo && !!nv.linkId && nv.linkId === na.linkId && na.start === nv.start, where(p))
await act('undo')
p = await state()
check('one undo takes it off again', p.clips.length === 2 && untouched(p))

// 2. onto a free audio track: this is what replaced his picture
await drop(mTwo, 'A2', 2)
p = await state()
nv = others(p).find((c) => c.trackId.startsWith('V'))
na = others(p).find((c) => c.trackId.startsWith('A'))
check('dragged onto A2 under the clip: the clip and ITS PICTURE are untouched, the picture went on V2', untouched(p) && others(p).length === 2 && na?.trackId === 'A2' && nv?.trackId === 'V2' && near(na.start, 2), where(p))
await back()

// 3. an ordinary file behaves the same (it was never only about sequences)
await drop(mSoft, 'V3', 1)
p = await state()
check('a video file dragged onto V3: nothing under it is touched, its sound goes on A3', untouched(p) && where(p) === 'A3:1-21 V3:1-21', where(p))
await back()

// 4. a sound file dropped on a video track has no picture to put there: it must not replace the sound on A1
await drop(mTone, 'V1', 1)
p = await state()
check('a sound file dropped on V1: nothing is replaced, it goes on the free sound track', untouched(p) && where(p) === 'A2:1-3', where(p))
await back()

// 5. dropped ON the clip itself: that track was pointed at, so it replaces there, and the sound
//    of the SAME clip goes with it (a picture left playing under someone else's sound is no edit)
await drop(mTwo, 'V1', 2)
p = await state()
const cardV = p.clips.filter((c) => c.mediaId === mCard && c.trackId === 'V1').sort((a, b) => a.start - b.start)
const cardA = p.clips.filter((c) => c.mediaId === mCard && c.trackId === 'A1').sort((a, b) => a.start - b.start)
const twoOn = p.clips.filter((c) => c.mediaId === mTwo).map((c) => `${c.trackId}:${c.start}-${c.start + c.duration}`).sort().join(' ')
check('dropped on the clip on V1: it takes that stretch of the clip, picture and its own sound alike', twoOn === 'A1:2-4 V1:2-4' && cardV.length === 2 && cardA.length === 2 && near(cardV[0].duration, 2) && near(cardV[1].start, 4) && near(cardA[0].duration, 2) && near(cardA[1].start, 4) && p.tracks.length === 6, `${twoOn} | card ${cardV.map((c) => `${c.start}-${c.start + c.duration}`).join(' ')}`)
check('and the bottom line says that something was replaced and how to get it back', /took the place/i.test(await statusLine()) && /Ctrl\+Z/.test(await statusLine()), await statusLine())
await back()

// 6. the sound under the drop belongs to something else: it stays
await act('unlink', { ids: [origV.id] })
await drop(mTwo, 'V1', 2)
p = await state()
const sound = p.clips.find((c) => c.id === origA.id)
check('dropped on a picture whose sound is not linked to it: the picture is replaced there, the sound on A1 stays whole', !!sound && sound.start === 0 && sound.duration === 6 && p.clips.filter((c) => c.mediaId === mTwo).map((c) => c.trackId).sort().join() === 'A2,V1', p.clips.map((c) => `${c.trackId}:${c.start}-${c.start + c.duration}`).join(' '))
check('and the bottom line says where the sound went', /A2/.test(await statusLine()), await statusLine())
await act('undo')
await act('undo') // (the unlink)
await back()

// ---- without pointing at a track: nothing is ever replaced ----
// 7. the menu "Put it in the open sequence at the playhead" (the tab's and the Media tab's): nestSequence without tracks
let r = await act('nestSequence', { sequence: 'Two', time: 1 })
p = await state()
check('"Put it in the open sequence" over the clip: nothing is replaced, it lands on the free tracks above and below', untouched(p) && r.ids.length === 2 && where(p) === 'A2:1-3 V2:1-3', where(p))
await back()
r = await act('nestSequence', { sequence: 'Two', time: 6 })
p = await state()
check('where V1 and A1 are free it goes on them, as before', untouched(p) && where(p) === 'A1:6-8 V1:6-8', where(p))
await back()
// 8. the Media tab's "Put it on the timeline at the playhead"
await act('seek', 3)
await evaluate(`(document.querySelector('.bin-item[data-media="${mSoft}"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 200 })), 1)`)
await sleep(200)
const item = await evaluate(`(() => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find((e) => /Put it on the timeline/.test(e.textContent)); if (!b) return false; b.click(); return true })()`)
await sleep(250)
p = await state()
check('the Media tab\'s "Put it on the timeline at the playhead" over the clip: nothing is replaced', item && untouched(p) && where(p) === 'A2:3-23 V2:3-23', `${item} ${where(p)}`)
await back()
// 9. the command for an AI
await act('place', { mediaId: mSoft, time: 1 })
p = await state()
check('place without tracks: nothing is replaced', untouched(p) && where(p) === 'A2:1-21 V2:1-21', where(p))
await back()
await act('place', { mediaId: mSoft, time: 4, videoTrack: 'V1', audioTrack: 'A1' })
p = await state()
check('place WITH both tracks named replaces there, as it always did', !untouched(p) && p.clips.filter((c) => c.mediaId === mSoft).map((c) => c.trackId).sort().join() === 'A1,V1' && near(p.clips.find((c) => c.id === origV.id).duration, 4), p.clips.map((c) => `${c.trackId}:${c.start}-${c.start + c.duration}`).join(' '))
await back()
await act('place', { mediaId: mSoft, time: 1, videoTrack: 'V3' })
p = await state()
check('place with only the video track named: that track is the one pointed at, the sound finds free room', untouched(p) && where(p) === 'A3:1-21 V3:1-21', where(p))
await back()

// ---- no free track, and a locked one ----
await act('place', { mediaId: mTone, time: 1, audioTrack: 'A2' })
await act('place', { mediaId: mTone, time: 1, audioTrack: 'A3' })
p = await state()
const before = p.clips.length
await drop(mTwo, 'V2', 1)
p = await state()
const added = p.tracks.filter((t) => t.kind === 'audio')
const newA = p.clips.find((c) => c.mediaId === mTwo && c.trackId.startsWith('A'))
check('every sound track is taken there: a new sound track is added for it, and nothing is replaced', untouched(p) && p.clips.length === before + 2 && added.length === 4 && newA?.trackId === added[3].id && p.clips.filter((c) => c.mediaId === mTone).every((c) => c.duration === 2), `${added.map((t) => t.id).join()} ${where(p)}`)
check('and the bottom line says so', new RegExp(added[3].name).test(await statusLine()), await statusLine())
await act('undo')
p = await state()
check('undo takes the clip and the new track away together', p.tracks.length === 6 && p.clips.length === before)
await act('undo')
await act('undo')
await back()
await evaluate(`([...document.querySelectorAll('.track-head')].find((h) => h.querySelector('.track-name')?.textContent.trim() === 'A2').querySelector('button[title="Lock track"]').click(), 1)`)
await sleep(150)
await drop(mTwo, 'V2', 1)
p = await state()
const lockedOk = p.tracks.find((t) => t.id === 'A2').locked
check('a locked sound track is passed over', lockedOk && untouched(p) && where(p) === 'A3:1-3 V2:1-3', `${lockedOk} ${where(p)}`)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
