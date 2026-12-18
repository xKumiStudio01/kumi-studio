// A masked clip that does NOT start where the export starts. Found in a real film: a picture with
// a mask showed for a few frames and was gone for the rest of its clip, in the finished file only.
// The export counts a clip's frames on the clip's own clock and then moves them to their place in
// the export by a whole number of frames; a still mask picture came in on another clock (25 a
// second), and the two together made that "whole number of frames" count in much smaller steps.
// So: a still, and a video that numbers its frames by brightness, each with a mask that stands
// still, one that limits the effects, and one that moves; exported from before the clip, from its
// first frame, from its middle and as the whole sequence; at several frame rates. Every frame of
// every export is looked at: the clip is there on exactly its frames, shows the right frame of
// its file on each, and nothing of it is outside them. TEST copy (port 3276).
import { FFMPEG } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'maskstart']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const dir = `${SCR}/maskstart/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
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

// ---------- what is on the timeline (all in whole frames of the sequence) ----------
const SIZE = 256
const START = 59 // the masked clip's first frame
const LEN = 48 // how many frames it lasts
const TOTAL = START + LEN + 30 // the whole sequence
const UNDER = 20 // the grey of the video under it
const FIRST = 60 // the numbered video: frame k of the file is this grey ...
const STEP = 4 // ... plus this much for every frame
// the two spots that are looked at: the middle (inside every mask used here) and a corner (outside)
const SPOTS = `split[a][b];[a]crop=16:16:120:120,scale=1:1:flags=area[x];[b]crop=16:16:8:8,scale=1:1:flags=area[y];[x][y]hstack,format=gray`
// every frame of a file: [grey in the middle, grey in the corner]
const greys = (file) => {
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', SPOTS, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 }).stdout
  const out = []
  for (let i = 0; i + 1 < raw.length; i += 2) out.push([raw[i], raw[i + 1]])
  return out
}
const rateOf = (fps) => (fps === 29.97 ? '30000/1001' : String(fps))
const make = (name, source, fps, frames) => {
  const file = `${dir}/${name}`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', source, '-frames:v', String(frames), '-r', rateOf(fps), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '4', '-g', '12', file])
  return file
}
const white = `${dir}/white.png`
execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=white:s=${SIZE}x${SIZE}`, '-frames:v', '1', white])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// the same two spots of the program picture at a moment (read from a copy: reading the program
// canvas itself makes the browser draw it another way from then on)
const preview = async (t) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('.viewer.program .viewer-stage canvas'); const k = document.createElement('canvas'); k.width = cv.width; k.height = cv.height; const c = k.getContext('2d'); c.drawImage(cv, 0, 0); const grey = (x, y) => { const d = c.getImageData(x, y, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3; return Math.round(s / (d.length / 4)) }; return [grey(120, 120), grey(8, 8)] })()`)
}

// the ways a clip is masked here. inside / outside: what the two spots must show on frame j of
// the clip, given what that frame of its file shows there (v) and what is under the clip (u)
const WAYS = {
  'a mask that stands still': { set: async (id) => act('setMask', { ids: [id], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5 }), inside: (v) => v, outside: (v, u) => u },
  'a mask that limits a color change': {
    set: async (id) => {
      await act('setMask', { ids: [id], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5, scope: 'effects' })
      await act('setClipColor', { ids: [id], color: { exposure: -1 } })
    },
    inside: (v) => v * 0.5,
    outside: (v) => v,
    loose: 4
  },
  'a mask that moves': {
    set: async (id, fps) => {
      await act('setMask', { ids: [id], shape: 'rect', x: 0.45, y: 0.5, w: 0.5, h: 0.5 })
      await act('setMaskOverTime', { ids: [id], poses: [{ time: START / fps, x: 0.45, y: 0.5 }, { time: (START + LEN - 1) / fps, x: 0.55, y: 0.5 }] })
    },
    inside: (v) => v,
    outside: (v, u) => u
  }
}
// the stretches that are exported, in frames of the sequence
const RANGES = {
  'the whole sequence': [0, TOTAL],
  'from 7 frames before the clip': [START - 7, START + LEN + 5],
  "from the clip's first frame": [START, START + LEN],
  "from the clip's 11th frame": [START + 10, START + LEN + 5]
}

let exportNo = 0
// the grey of the video under the clip as an export shows it (measured once per frame rate, from
// an export of that video alone: a file comes out a step or two off what went in)
const UNDER_AT = new Map()
async function underAt(fps) {
  if (!UNDER_AT.has(fps)) {
    const r = await act('exportTo', { path: `${dir}/under-alone-${fps}.mov`, preset: 'Master', loudness: null, range: { start: 0, end: 12 / fps } })
    UNDER_AT.set(fps, greys(r.outputPath)[5][0])
  }
  return UNDER_AT.get(fps)
}
async function run(fps, kind, wayName, ranges = Object.keys(RANGES)) {
  const way = WAYS[wayName]
  const what = `${fps} fps, ${kind} with ${wayName}`
  const under = make(`under-${fps}.mp4`, `color=c=0x141414:s=${SIZE}x${SIZE}:r=${rateOf(fps)}`, fps, TOTAL + 5)
  const numbered = make(`numbered-${fps}.mp4`, `color=c=black:s=${SIZE}x${SIZE}:r=${rateOf(fps)},format=gray,geq=lum='${FIRST}+${STEP}*N'`, fps, LEN + 12)
  const top = kind === 'a picture' ? white : numbered
  // what each frame of the clip's file shows in the middle (a picture: the same on every frame)
  const file = kind === 'a picture' ? null : greys(numbered).map((g) => g[0])
  const shows = (k) => (file ? file[k] : 255)

  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps })
  await act('importPaths', { paths: [under, top] })
  let p = await state()
  const idOf = (f) => p.media.find((m) => path.basename(m.path) === path.basename(f)).id
  await act('insertFromSource', { mediaId: idOf(under), in: 0, out: TOTAL / fps, at: 0, video: 'V1', audio: null })
  await act('setSettings', { width: SIZE, height: SIZE, fps })
  const u = await underAt(fps)
  await act('insertFromSource', { mediaId: idOf(top), in: 0, out: LEN / fps, at: START / fps, video: 'V2', audio: null, mode: 'overwrite' })
  p = await state()
  const clip = p.clips.find((c) => c.trackId === 'V2')
  const placed = !!clip && Math.round(clip.start * fps) === START && Math.round(clip.duration * fps) === LEN
  if (!placed) return check(`(${what}: the clip is on V2 from frame ${START} for ${LEN} frames)`, false, JSON.stringify(clip && { start: clip.start, duration: clip.duration }))
  await way.set(clip.id, fps)
  const loose = way.loose || 2.5

  for (const name of ranges) {
    const [r0, r1] = RANGES[name]
    const out = `${dir}/export-${exportNo++}.mov`
    const r = await act('exportTo', { path: out, preset: 'Master', loudness: null, range: { start: r0 / fps, end: r1 / fps } })
    const got = greys(r.outputPath)
    // frame i of the export is frame r0 + i of the sequence
    let there = 0
    let wrong = 0
    let spill = 0
    let firstBad = ''
    for (let i = 0; i < got.length; i++) {
      const j = r0 + i - START // which frame of the clip this is
      const on = j >= 0 && j < LEN
      const wantIn = on ? way.inside(shows(j), u) : u
      const wantOut = on ? way.outside(shows(j), u) : u
      const ok = Math.abs(got[i][0] - wantIn) <= loose && Math.abs(got[i][1] - wantOut) <= loose
      if (on && ok) there++
      if (on && !ok) wrong++
      if (!on && !ok) spill++
      if (!ok && !firstBad) firstBad = `export frame ${i} (${on ? `the clip's frame ${j}` : 'outside the clip'}): middle ${got[i][0]}, wanted ${Math.round(wantIn)}; corner ${got[i][1]}, wanted ${Math.round(wantOut)}`
    }
    const due = Math.max(0, Math.min(r1, START + LEN) - Math.max(r0, START))
    check(`${what}, exported as ${name}: ${r1 - r0} frames, the clip on all ${due} of its frames, each showing the right frame, none outside`, got.length === r1 - r0 && there === due && !wrong && !spill, `${got.length} frames; right on ${there} of ${due}${wrong ? `, wrong on ${wrong}` : ''}${spill ? `, ${spill} outside the clip changed` : ''}${firstBad ? '; first: ' + firstBad : ''}`)
    if (name === 'the whole sequence') {
      // and the preview shows the same at the clip's first, a middle and its last frame
      let worst = 0
      for (const j of [0, Math.floor(LEN / 2), LEN - 1]) {
        const px = await preview((START + j) / fps)
        const ex = got[START + j] || [0, 0]
        worst = Math.max(worst, Math.abs(px[0] - ex[0]), Math.abs(px[1] - ex[1]))
      }
      check(`${what}: the preview and that export show the same on the clip's first, middle and last frame`, worst <= 4, `off by ${worst}`)
    }
  }
}

// the case it was found in: a 24 fps sequence, a picture, a mask that stands still
await run(24, 'a picture', 'a mask that stands still')
await run(24, 'a video', 'a mask that stands still')
await run(24, 'a video', 'a mask that limits a color change')
await run(24, 'a video', 'a mask that moves')
await run(24, 'a picture', 'a mask that moves', ['the whole sequence', 'from 7 frames before the clip'])
// other frame rates (25 is the one a still mask picture comes in at by itself)
for (const fps of [30, 29.97, 25, 60]) {
  await run(fps, 'a picture', 'a mask that stands still', ['the whole sequence', 'from 7 frames before the clip'])
  await run(fps, 'a video', 'a mask that stands still', ['the whole sequence', "from the clip's 11th frame"])
  await run(fps, 'a video', 'a mask that limits a color change', ['from 7 frames before the clip'])
}

// ---------- an adjustment layer with a mask that stands still, starting part-way ----------
{
  const fps = 24
  const under = `${dir}/under-${fps}.mp4`
  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps })
  await act('importPaths', { paths: [under] })
  const p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: TOTAL / fps, at: 0, video: 'V1', audio: null })
  await act('setSettings', { width: SIZE, height: SIZE, fps })
  const u = await underAt(fps)
  const a = await act('addAdjustment', { time: START / fps, duration: LEN / fps, track: 'V2', color: { exposure: 1 } })
  const layer = (await state()).clips.find((c) => c.kind === 'adjust')
  await act('setMask', { ids: [layer.id], shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5 })
  const out = `${dir}/export-${exportNo++}.mov`
  const r = await act('exportTo', { path: out, preset: 'Master', loudness: null, range: { start: 0, end: TOTAL / fps } })
  const got = greys(r.outputPath)
  let bad = 0
  let first = ''
  for (let i = 0; i < got.length; i++) {
    const on = i >= START && i < START + LEN
    const ok = (on ? got[i][0] > u + 10 : Math.abs(got[i][0] - u) <= 2.5) && Math.abs(got[i][1] - u) <= 2.5
    if (!ok) bad++
    if (!ok && !first) first = `export frame ${i}: middle ${got[i][0]}, corner ${got[i][1]} (under it: ${u})`
  }
  check(`an adjustment layer with a mask that stands still, from frame ${START}: brighter inside the mask on exactly its ${LEN} frames`, !!a && got.length === TOTAL && !bad, `${got.length} frames, ${bad} not as wanted${first ? '; first: ' + first : ''}`)
}

await act('newProject')
console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll checks passed')
process.exit(fails ? 1 : 0)
