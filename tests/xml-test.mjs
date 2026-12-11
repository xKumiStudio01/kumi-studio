// The timeline as a file another editor opens ("Final Cut Pro 7 XML", what Premiere Pro and
// DaVinci Resolve import): shared/timeline-xml.ts, the command exportTimeline, and "For another
// editor" in the Export window. The file is read back here and held against the timeline, clip
// by clip and frame by frame: where each piece sits, which piece of which file it is, speed,
// volume, size, links, dissolves, markers, one- and two-channel sound, and the words that say
// what did NOT go along. This suite cannot open the file in Premiere or Resolve: it checks that
// the file says what the timeline says, in the layout those programs write themselves.
// TEST copy (port 3276).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'xml']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/xml`
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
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
const refused = async (fn) => {
  try {
    await fn()
    return ''
  } catch (e) {
    return String(e.message || e)
  }
}

// ---------- a small reader for the file: every element with its children, in order ----------
function parse(text) {
  const root = { tag: '#root', attrs: {}, kids: [], text: '' }
  const stack = [root]
  const re = /<\?[^>]*\?>|<!DOCTYPE[^>]*>|<\/([A-Za-z0-9]+)>|<([A-Za-z0-9]+)((?:\s+[A-Za-z0-9]+="[^"]*")*)\s*(\/?)>|([^<]+)/g
  let m
  let at = 0
  while ((m = re.exec(text))) {
    if (m.index !== at) throw new Error(`not well-formed at ${at}: ${text.slice(at, at + 40)}`)
    at = re.lastIndex
    if (m[1]) {
      const top = stack.pop()
      if (top.tag !== m[1]) throw new Error(`</${m[1]}> closes <${top.tag}>`)
    } else if (m[2]) {
      const el = { tag: m[2], attrs: Object.fromEntries([...m[3].matchAll(/([A-Za-z0-9]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), kids: [], text: '' }
      stack[stack.length - 1].kids.push(el)
      if (!m[4]) stack.push(el)
    } else if (m[5]) stack[stack.length - 1].text += m[5]
  }
  if (at !== text.length) throw new Error(`not well-formed at the end: ${text.slice(at, at + 40)}`)
  if (stack.length !== 1) throw new Error(`<${stack[stack.length - 1].tag}> is never closed`)
  return root
}
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
const kid = (el, tag) => el.kids.find((k) => k.tag === tag)
const kids = (el, tag) => el.kids.filter((k) => k.tag === tag)
const val = (el, tag) => {
  const k = kid(el, tag)
  return k ? unesc(k.text.trim()) : undefined
}
const n = (el, tag) => Number(val(el, tag))
const all = (el, tag, out = []) => {
  for (const k of el.kids) {
    if (k.tag === tag) out.push(k)
    all(k, tag, out)
  }
  return out
}
const paramOf = (item, effect, id) => {
  const fx = all(item, 'effect').find((e) => val(e, 'name') === effect)
  const p = fx && kids(fx, 'parameter').find((x) => val(x, 'parameterid') === id)
  return p ? val(p, 'value') : undefined
}
const keysOf = (item, effect, id) => {
  const fx = all(item, 'effect').find((e) => val(e, 'name') === effect)
  const p = fx && kids(fx, 'parameter').find((x) => val(x, 'parameterid') === id)
  return p ? kids(p, 'keyframe').map((k) => [n(k, 'when'), kid(k, 'value').kids.length ? kid(k, 'value').kids.map((v) => Number(v.text)) : Number(val(k, 'value'))]) : []
}
const urlToPath = (u) => decodeURIComponent(u.replace(/^file:\/\/localhost\//, '')).replace(/\\/g, '/')

// ---------- test files ----------
const make = (file, args) => {
  if (!fs.existsSync(file)) execFileSync(FFMPEG, ['-y', '-v', 'error', ...args, file])
  return file
}
const a30 = make(`${OUT}/talk 30 & more.mp4`, ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-ac', '2', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac'])
const b24 = make(`${OUT}/b-roll-24.mp4`, ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=24:d=4', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p'])
const mono = make(`${OUT}/voice-mono.wav`, ['-f', 'lavfi', '-i', 'sine=f=300:d=5', '-ac', '1'])
const music = make(`${OUT}/music.wav`, ['-f', 'lavfi', '-i', 'sine=f=220:d=8', '-ac', '2'])
const pic = make(`${OUT}/picture.png`, ['-f', 'lavfi', '-i', 'testsrc2=s=640x360', '-frames:v', '1'])
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })

// ---------- the timeline (320 x 180, 30 a second) ----------
await evaluate(`(window.confirm = () => true, 1)`) // 'Discard unsaved changes?' would stop the window
await act('newProject')
await act('setSettings', { width: 320, height: 180, fps: 30 })
await act('importPaths', { paths: [a30, b24, mono, music, pic] })
let p = await state()
const media = (file) => p.media.find((m) => m.path.replace(/\\/g, '/') === file)
const place = async (file, o) => (await act('insertFromSource', { mediaId: media(file).id, mode: 'overwrite', ...o })).ids
// V1 / A1: two pieces of the talk (0-2 s and 3-5 s of the file) with a dissolve on the cut, then b-roll
const [v1] = await place(a30, { in: 0, out: 2, at: 0, video: 'V1', audio: 'A1' })
const [v2] = await place(a30, { in: 3, out: 5, at: 2, video: 'V1', audio: 'A1' })
const [v3] = await place(b24, { in: 0, out: 4, at: 4, video: 'V1', audio: null })
await act('setSpeed', { ids: [v3], speed: 2 }) // 4 s of the file in 2 s
await act('setDissolve', { ids: [v2], duration: 0.4 }) // 12 frames, 6 each side of the cut at frame 60
// V2: a picture twice the frame's size, half see-through; and a title
const [pc] = await place(pic, { in: 0, out: 2, at: 1, video: 'V2', audio: null })
await act('setTransform', { ids: [pc], opacity: 0.5 })
await act('addText', { text: 'A title', time: 3.5, duration: 1, track: 'V2' })
// A2: a one-channel voice, 6 dB up. A3: two-channel music, turned off
p = await state()
if (p.tracks.filter((t) => t.kind === 'audio').length < 3) await act('addTrack', { kind: 'audio' })
if ((await state()).tracks.filter((t) => t.kind === 'audio').length < 3) await act('addTrack', { kind: 'audio' })
const [vo] = await place(mono, { in: 0.5, out: 4.5, at: 0, video: null, audio: 'A2' })
await act('setVolume', { ids: [vo], db: 6 })
const [mu] = await place(music, { in: 0, out: 6, at: 0, video: null, audio: 'A3' })
await act('setClipsEnabled', { ids: [mu], on: false })
await act('addMarker', { time: 1.5, name: 'Beat <1> & "two"', note: 'cut here' })
await act('addMarker', { time: 3, end: 4, name: 'Middle' })
await act('select', [])
p = await state()
const clip = (id) => p.clips.find((c) => c.id === id)
check('the timeline is as the test wants it', p.clips.length === 9 && clip(v3).duration === 2 && Math.abs(clip(v2).dissolve - 0.4) < 1e-6, `${p.clips.length} clips, b-roll ${clip(v3)?.duration}s, dissolve ${clip(v2)?.dissolve}`)

// ---------- 1. the file ----------
const r = await act('exportTimeline', { path: `${dir}/cut.xml` })
check('exportTimeline writes the file and says where', r.path.replace(/\\/g, '/') === `${dir}/cut.xml` && fs.existsSync(`${dir}/cut.xml`), r.path)
const text = fs.readFileSync(`${dir}/cut.xml`, 'utf8')
let doc = null
try {
  doc = parse(text)
} catch (e) {
  check('the file is well-formed XML', false, e.message)
}
if (doc) {
  check('the file is well-formed XML, of the kind Premiere and Resolve import (xmeml)', text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>') && kid(doc, 'xmeml')?.attrs.version === '4')
  const seq = kid(kid(doc, 'xmeml'), 'sequence')
  const rate = kid(seq, 'rate')
  const vid = kid(kid(seq, 'media'), 'video')
  const aud = kid(kid(seq, 'media'), 'audio')
  const sc = kid(kid(vid, 'format'), 'samplecharacteristics')
  check('the sequence: its length in frames, 30 a second, 320 x 180', n(seq, 'duration') === 180 && n(rate, 'timebase') === 30 && val(rate, 'ntsc') === 'FALSE' && n(sc, 'width') === 320 && n(sc, 'height') === 180, `${n(seq, 'duration')} frames, ${n(sc, 'width')}x${n(sc, 'height')}`)

  // ---- picture tracks ----
  const vt = kids(vid, 'track')
  const byFile = (c) => all(seq, 'file').find((x) => x.attrs.id === kid(c, 'file').attrs.id && x.kids.length)
  check('the picture tracks, V1 first (the bottom one); the track that only holds the title is there, empty', vt.length === 3 && kids(vt[0], 'clipitem').length === 3 && kids(vt[1], 'clipitem').length === 1 && kids(vt[2], 'clipitem').length === 0, `${vt.length} tracks: ${vt.map((t) => kids(t, 'clipitem').length)}`)
  const [c1, c2, c3] = kids(vt[0], 'clipitem')
  const nums = (c) => [n(c, 'start'), n(c, 'end'), n(c, 'in'), n(c, 'out')]
  // the dissolve: 12 frames around the cut at frame 60; the clips' edges there are "set by the transition" (-1)
  // and their in / out reach 6 frames past the cut
  const tr = kids(vt[0], 'transitionitem')
  check('the dissolve is a transition on the cut, 6 frames each side', tr.length === 1 && n(tr[0], 'start') === 54 && n(tr[0], 'end') === 66 && val(tr[0], 'alignment') === 'center' && val(kid(tr[0], 'effect'), 'name') === 'Cross Dissolve', tr.length ? `${n(tr[0], 'start')}..${n(tr[0], 'end')} ${val(tr[0], 'alignment')}` : 'none')
  check('it sits between the two clips it joins', vt[0].kids.filter((k) => k.tag === 'clipitem' || k.tag === 'transitionitem').map((k) => k.tag).join(' ') === 'clipitem transitionitem clipitem clipitem')
  check('the clip before the dissolve: 0 to the transition, file frames 0 to 66', JSON.stringify(nums(c1)) === '[0,-1,0,66]', JSON.stringify(nums(c1)))
  check('the clip after it: from the transition to frame 120, file frames 84 to 150', JSON.stringify(nums(c2)) === '[-1,120,84,150]', JSON.stringify(nums(c2)))
  // double speed: the file's 4 seconds count as 2 (60 frames of the sequence) at that speed, and the clip plays all of them.
  // A clip's numbers are in the SEQUENCE's frames, also for a file of 24 a second.
  check('the b-roll at double speed: frames 120 to 180, the whole file counted at that speed, in frames of the sequence', JSON.stringify(nums(c3)) === '[120,180,0,60]' && n(c3, 'duration') === 60 && n(kid(c3, 'rate'), 'timebase') === 30, `${JSON.stringify(nums(c3))} of ${n(c3, 'duration')}`)
  check('its speed is written as 200 percent', Number(paramOf(c3, 'Time Remap', 'speed')) === 200 && paramOf(c1, 'Time Remap', 'speed') === undefined, String(paramOf(c3, 'Time Remap', 'speed')))
  check('and the four speed keyframes say which moment of the file each of those is (Premiere reads the speed from them)', JSON.stringify(keysOf(c3, 'Time Remap', 'graphdict')) === '[[0,0],[0,0],[60,120],[60,120]]', JSON.stringify(keysOf(c3, 'Time Remap', 'graphdict')))
  const still = kids(vt[1], 'clipitem')[0]
  check('the picture: a still from frame 30 to 90, written the way Premiere writes a still', JSON.stringify(nums(still)) === '[30,90,90000,90060]' && n(still, 'duration') === 1080000 && !kid(byFile(still), 'duration'), JSON.stringify(nums(still)))
  check('twice the frame\'s size, so it is written at 50 percent; a clip that fits its frame has no size written', Number(paramOf(still, 'Basic Motion', 'scale')) === 50 && paramOf(c1, 'Basic Motion', 'scale') === undefined, String(paramOf(still, 'Basic Motion', 'scale')))
  check('half see-through', Number(paramOf(still, 'Opacity', 'opacity')) === 50, String(paramOf(still, 'Opacity', 'opacity')))

  // ---- sound tracks ----
  const at = kids(aud, 'track')
  const kinds = at.map((t) => `${t.attrs.premiereTrackType}${t.attrs.currentExplodedTrackIndex}/${t.attrs.totalExplodedTrackCount}:${kids(t, 'clipitem').length}`)
  check('sound: a two-channel track is a pair (one a channel), a one-channel track is one', kinds.join(' ') === 'Stereo0/2:2 Stereo1/2:2 Stereo0/1:1 Stereo0/2:1 Stereo1/2:1', kinds.join(' '))
  const src = (c) => n(kid(c, 'sourcetrack'), 'trackindex')
  check('each of the pair plays its own channel of the file', at.length === 5 && src(kids(at[0], 'clipitem')[0]) === 1 && src(kids(at[1], 'clipitem')[0]) === 2 && src(kids(at[2], 'clipitem')[0]) === 1)
  const voice = at.length > 2 ? kids(at[2], 'clipitem')[0] : null
  check('the voice: file frames 15 to 135, 6 dB up (a gain of 2)', !!voice && JSON.stringify(nums(voice)) === '[0,120,15,135]' && Math.abs(Number(paramOf(voice, 'Audio Levels', 'level')) - 1.9953) < 0.001, voice ? `${JSON.stringify(nums(voice))} level ${paramOf(voice, 'Audio Levels', 'level')}` : '')
  const off = at.length > 4 ? [kids(at[3], 'clipitem')[0], kids(at[4], 'clipitem')[0]] : []
  check('the music that is turned off is there, turned off', off.length === 2 && off.every((c) => val(c, 'enabled') === 'FALSE') && val(c1, 'enabled') === 'TRUE')
  const a1 = at.length ? kids(at[0], 'clipitem') : []
  check('the sound of the two talk pieces dissolves with them', at.length > 1 && kids(at[0], 'transitionitem').length === 1 && kids(at[1], 'transitionitem').length === 1 && JSON.stringify(nums(a1[0])) === '[0,-1,0,66]' && JSON.stringify(nums(a1[1])) === '[-1,120,84,150]', a1.length ? `${JSON.stringify(nums(a1[0]))} ${JSON.stringify(nums(a1[1]))}` : '')

  // ---- links, files, ids ----
  const items = all(seq, 'clipitem')
  const ids = items.map((c) => c.attrs.id)
  check('every clip in the file has a name of its own', new Set(ids).size === ids.length && ids.length === 11, `${ids.length} clips`)
  const tracksOf = { video: vt, audio: at }
  let badLinks = 0
  for (const c of items)
    for (const l of kids(c, 'link')) {
      const t = tracksOf[val(l, 'mediatype')]?.[n(l, 'trackindex') - 1]
      const target = t && t.kids.filter((k) => k.tag === 'clipitem' || k.tag === 'transitionitem')[n(l, 'clipindex') - 1] // a place in the track, transitions counted
      if (!target || target.attrs.id !== val(l, 'linkclipref')) badLinks++
    }
  check('every link points at a clip that is where the link says', badLinks === 0, `${badLinks} wrong`)
  const linked = (c) => kids(c, 'link').map((l) => val(l, 'linkclipref')).sort().join(',')
  check('a picture is linked with both channels of its own sound', kids(c1, 'link').length === 3 && linked(c1) === [c1.attrs.id, a1[0]?.attrs.id, kids(at[1], 'clipitem')[0]?.attrs.id].sort().join(','), linked(c1))
  check('the b-roll (no sound) and the one-channel voice have no links; the two channels of the music are linked with each other', kids(c3, 'link').length === 0 && kids(voice, 'link').length === 0 && kids(off[0], 'link').length === 2)
  const files = all(seq, 'file')
  const full = files.filter((f) => f.kids.length)
  const byId = new Map(full.map((f) => [f.attrs.id, f]))
  check('each media file is described once and pointed at after that', full.length === 5 && files.every((f) => byId.has(f.attrs.id)) && files.length === 11, `${full.length} described, ${files.length} used`)
  const paths = full.map((f) => urlToPath(val(f, 'pathurl')).toLowerCase()).sort()
  check('the files are the ones on the timeline, by their full path (spaces and & included)', JSON.stringify(paths) === JSON.stringify([a30, b24, mono, music, pic].map((x) => x.toLowerCase()).sort()), paths.join(' | '))
  check('a path is written the way Premiere writes one', full.every((f) => /^file:\/\/localhost\/[A-Za-z]%3a\//.test(val(f, 'pathurl'))) && text.includes('talk%2030%20&amp;%20more.mp4') && !/<pathurl>[^<]*%26/.test(text), (/<pathurl>[^<]*talk[^<]*/.exec(text) || [''])[0].split('/').pop())
  const talk = byId.get(kid(c1, 'file').attrs.id)
  check('a file says how long it is and what is in it', n(talk, 'duration') === 180 && n(kid(kid(kid(talk, 'media'), 'video'), 'samplecharacteristics'), 'width') === 320 && n(kid(kid(talk, 'media'), 'audio'), 'channelcount') === 2 && n(kid(kid(byId.get(kid(voice, 'file').attrs.id), 'media'), 'audio'), 'channelcount') === 1)

  // ---- markers ----
  const mk = kids(seq, 'marker')
  check('markers: the point with its name and note, the section with its end', mk.length === 2 && n(mk[0], 'in') === 45 && n(mk[0], 'out') === -1 && val(mk[0], 'name') === 'Beat <1> & "two"' && val(mk[0], 'comment') === 'cut here' && n(mk[1], 'in') === 90 && n(mk[1], 'out') === 120, mk.map((m) => `${val(m, 'name')} ${n(m, 'in')}..${n(m, 'out')}`).join(' | '))
}

// ---------- 2. what it says about itself ----------
check('it counts what went along', r.clips === 8 && r.videoTracks === 3 && r.audioTracks === 3 && r.markers === 2 && r.files === 5 && r.dissolves === 2, JSON.stringify({ clips: r.clips, v: r.videoTracks, a: r.audioTracks, markers: r.markers, files: r.files, dissolves: r.dissolves }))
check('and says in words what did not: the title', r.left.some((l) => l.startsWith('1 title is not in the file')), JSON.stringify(r.left))
check('nothing else is reported as left behind on this timeline', r.left.length === 1, JSON.stringify(r.left))
check('"goes along" names dissolves and markers when there are some', r.kept.includes('cross dissolves') && r.kept.some((k) => k.startsWith('markers')))

// ---------- 2b. changes over time, and more of what stays here ----------
await act('setTransform', { ids: [pc], x: 0.3 }) // the picture: 20 percent of the frame to the left
await act('setKeyframe', { ids: [pc], prop: 'scale', time: 1, value: 1 })
await act('setKeyframe', { ids: [pc], prop: 'scale', time: 3, value: 2 })
await act('setFades', { ids: [vo], fadeIn: 0.5 })
await act('setClipColor', { ids: [v1], look: 'Punchy' })
await act('setSpeedRamp', { ids: [v3], points: [{ time: 4, speed: 1 }, { time: 6, speed: 3 }] })
const r2 = await act('exportTimeline', { path: `${dir}/more` })
check('a name without an ending gets .xml', r2.path.replace(/\\/g, '/') === `${dir}/more.xml` && fs.existsSync(`${dir}/more.xml`), r2.path)
const has = (start) => r2.left.some((l) => l.startsWith(start))
check('a colour look and a speed that changes are each named as staying here; the moved picture and the fade are not (they go along)', has('1 clip with colour changes') && has('1 clip whose speed changes over its length gets one even speed') && r2.left.length === 3, JSON.stringify(r2.left))
{
  const seq = kid(kid(parse(fs.readFileSync(`${dir}/more.xml`, 'utf8')), 'xmeml'), 'sequence')
  const vt = kids(kid(kid(seq, 'media'), 'video'), 'track')
  const c3 = kids(vt[0], 'clipitem')[2]
  // the ramp 1x -> 3x over 2 s uses 4 s of the file: one even speed of 2
  check('the ramp becomes the one even speed that uses the same piece of the file in the same time', Math.abs(Number(paramOf(c3, 'Time Remap', 'speed')) - 200) < 0.5 && n(c3, 'out') - n(c3, 'in') === 60, `${paramOf(c3, 'Time Remap', 'speed')} percent, ${n(c3, 'in')}..${n(c3, 'out')}`)
  const still = kids(vt[1], 'clipitem')[0]
  const fx = all(still, 'effect').find((e) => val(e, 'name') === 'Basic Motion')
  const centre = kid(kids(fx, 'parameter').find((x) => val(x, 'parameterid') === 'center'), 'value')
  // 0.2 of a 320-wide frame = 64 pixels left; the picture is 640 wide, so that is a tenth of its own width
  check('where the picture sits: a tenth of its own width left of the middle (how Premiere counts)', Math.abs(n(centre, 'horiz') + 0.1) < 1e-6 && n(centre, 'vert') === 0, `${val(centre, 'horiz')} / ${val(centre, 'vert')}`)
  // its size grows from fitting (50 percent of its pixels) to double that over its two seconds; keyframes sit on the axis of in / out
  const sizes = keysOf(still, 'Basic Motion', 'scale')
  check('its size over time: keyframes on the clip\'s own frames, 50 to 100 percent', JSON.stringify(sizes) === '[[90000,50],[90060,100]]', JSON.stringify(sizes))
  const voice = kids(kids(kid(kid(seq, 'media'), 'audio'), 'track')[2], 'clipitem')[0]
  const levels = keysOf(voice, 'Audio Levels', 'level')
  check('the fade in is volume keyframes: silent at the clip\'s first frame, full half a second on, full at the end', levels.length === 3 && levels[0][0] === 15 && levels[0][1] === 0 && levels[1][0] === 30 && Math.abs(levels[1][1] - 1.9953) < 0.001 && levels[2][0] === 135 && Math.abs(levels[2][1] - 1.9953) < 0.001, JSON.stringify(levels))
}

// ---------- 3. what it refuses ----------
let msg = await refused(() => act('exportTimeline', { path: pic.replace(/\.png$/, '.xml') }))
check('writing next to the footage under another name is fine', msg === '', msg)
fs.rmSync(pic.replace(/\.png$/, '.xml'), { force: true })
msg = await refused(() => act('exportTimeline', {}))
check('it needs a place to write to', /needs a path/.test(msg), msg)
const before = fs.readFileSync(a30).length
await act('newProject')
await act('addText', { text: 'Only a title', time: 0, duration: 2 })
msg = await refused(() => act('exportTimeline', { path: `${dir}/empty.xml` }))
check('a timeline with nothing another editor could open is refused, in words', /nothing on this timeline that another editor could open/.test(msg) && !fs.existsSync(`${dir}/empty.xml`), msg)
check('the footage is untouched', fs.readFileSync(a30).length === before)

// ---------- 4. a rate like 29.97 ----------
await act('newProject')
await act('importPaths', { paths: [a30] })
p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0, mode: 'overwrite' })
await act('setSettings', { width: 320, height: 180, fps: 29.97 }) // (after the clip: an empty sequence takes its first clip's rate)
await act('exportTimeline', { path: `${dir}/ntsc.xml` })
{
  const seq = kid(kid(parse(fs.readFileSync(`${dir}/ntsc.xml`, 'utf8')), 'xmeml'), 'sequence')
  check('29.97 a second is written as "30, NTSC"', n(kid(seq, 'rate'), 'timebase') === 30 && val(kid(seq, 'rate'), 'ntsc') === 'TRUE')
}

// ---------- 5. the Export window ----------
await act('newProject')
await act('setSettings', { width: 320, height: 180, fps: 30 })
await act('importPaths', { paths: [a30] })
p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0, mode: 'overwrite' })
await act('addText', { text: 'Hello', time: 0, duration: 1 })
await evaluate(`(localStorage.removeItem('vedit-export-mode'), 1)`)
await act('showDialog', 'export')
await sleep(400)
const tabs = await evaluate(`[...document.querySelectorAll('.export-mode button')].map((b) => b.textContent.trim())`)
check('the Export window has a third way: For another editor', JSON.stringify(tabs) === JSON.stringify(['One file', 'Several at once', 'For another editor']), JSON.stringify(tabs))
await evaluate(`[...document.querySelectorAll('.export-mode button')].find((b) => b.textContent.trim() === 'For another editor').click()`)
await sleep(300)
const body = await evaluate(`document.querySelector('.export-other')?.innerText || ''`)
check('it names the programs, what goes along and what stays, before anything is saved', /Premiere Pro/.test(body) && /DaVinci Resolve/.test(body) && /Goes along/.test(body) && /1 title is not in the file/.test(body) && /CapCut cannot open/.test(body), body.slice(0, 200))
check('and counts the clips of this timeline', /2 clips · /.test(await evaluate(`document.querySelector('.export-other-count')?.textContent || ''`)), await evaluate(`document.querySelector('.export-other-count')?.textContent || ''`))
check('its button says what it does', (await evaluate(`document.querySelector('.export-other .primary')?.textContent.trim() || ''`)) === 'Save the timeline…')
await evaluate(`[...document.querySelectorAll('.export-mode button')].find((b) => b.textContent.trim() === 'One file').click()`)
await sleep(200)
check('going back to One file shows the usual settings', await evaluate(`!!document.querySelector('.export-preset') && !document.querySelector('.export-other')`))
check('"For another editor" is not remembered as the way this owner exports', (await evaluate(`localStorage.getItem('vedit-export-mode')`)) === 'one')
await act('showDialog', null).catch(() => evaluate(`document.querySelector('.modal-close')?.click()`))

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
