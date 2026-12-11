// The picture at the top of the guide: the editor with a small finished-looking edit in it.
// Everything in it is made here, so the picture can be made again by anybody and shows nobody's
// footage: three drawn landscapes (a sky, a sun, three lines of hills; ffmpeg draws them from a
// formula), wind for their sound, and a few plucked notes for music.
//
// Run it against the TEST copy (port 3276), with that copy open:
//   node tests/front-shot.mjs            make the footage if it is missing, stage the edit, take the picture
//   node tests/front-shot.mjs --footage  only make the footage
// The example (footage and project) is written to the shared Videos folder, "Over the hills";
// the picture lands in %TEMP%/vedit-tests/front/. LOOK at it before it goes into docs/ (the
// status line and the AI panel can show file paths).
import { FFMPEG } from './paths.mjs'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/front`
fs.mkdirSync(OUT, { recursive: true })
// The footage and the project file go to the computer's shared Videos folder, not the temp
// folder: the top bar shows where the project is saved, and a temp folder's path has the name
// of whoever is signed in. (Take the folder away afterwards if you do not want the example.)
const DEMO = process.env.PUBLIC ? `${process.env.PUBLIC.split(path.sep).join('/')}/Videos/Over the hills` : OUT
fs.mkdirSync(DEMO, { recursive: true })

// ---- the footage
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
// one line of hills: its height at every X, as a fraction of the picture's height
const hills = ([base, ...waves]) => `(${base}${waves.map(([amp, every, shift]) => `+${amp}*sin(X/${every}+${shift})`).join('')})*H`
function scene(s) {
  const [top, mid, low, far, middle, near, sun] = [s.top, s.mid, s.low, s.far, s.middle, s.near, s.sun].map(hex)
  const [sx, sy, r, glow] = s.sunAt
  const chan = (i) => {
    // the sky: top colour to the middle colour to the colour at the horizon, lit around the sun
    const f = '(Y/H)'
    const sky = `if(lt(${f},0.4),${top[i]}+(${mid[i] - top[i]})*${f}/0.4,${mid[i]}+(${low[i] - mid[i]})*clip((${f}-0.4)/0.24,0,1))`
    const d2 = `((X-${sx}*W)*(X-${sx}*W)+(Y-${sy}*H)*(Y-${sy}*H))`
    const lit = `(${sky})+(${sun[i]}-(${sky}))*${s.glow ?? 0.6}*exp(-${d2}/(2*${glow}*${glow}))`
    const withSun = `if(lt(${d2},${r * r}),${sun[i]},${lit})`
    // the hills, the nearest last; each a little lighter towards its top edge (haze)
    const hill = (line, c, haze) => `${c[i]}+(${low[i]}-${c[i]})*${haze}*clip(1-(Y-${line})/(0.16*H),0,1)`
    return `clip(if(gt(Y,${hills(s.hillsNear)}),${hill(hills(s.hillsNear), near, 0.1)},if(gt(Y,${hills(s.hillsMid)}),${hill(hills(s.hillsMid), middle, 0.28)},if(gt(Y,${hills(s.hillsFar)}),${hill(hills(s.hillsFar), far, 0.45)},${withSun}))),0,255)`
  }
  return `geq=r='${chan(0)}':g='${chan(1)}':b='${chan(2)}'`
}
const SCENES = [
  {
    name: 'Dusk over the hills',
    top: '#1d2b53', mid: '#a8506e', low: '#f6ad62', far: '#8a5a78', middle: '#4f3a60', near: '#1f1a2e', sun: '#fff2cc',
    sunAt: [0.66, 0.5, 34, 150],
    hillsFar: [0.6, [0.045, 210, 1], [0.02, 83, 2], [0.008, 31, 0]],
    hillsMid: [0.7, [0.05, 150, 4], [0.025, 57, 1], [0.01, 19, 3]],
    hillsNear: [0.83, [0.04, 120, 2], [0.03, 41, 5], [0.012, 13, 1]]
  },
  {
    name: 'Blue hour at the river',
    top: '#0b1d3a', mid: '#1f4e79', low: '#a8d5d8', far: '#4f7c8a', middle: '#2b5566', near: '#102a36', sun: '#f4fbff',
    sunAt: [0.28, 0.24, 20, 70], glow: 0.45,
    hillsFar: [0.56, [0.05, 260, 3], [0.018, 97, 1], [0.007, 29, 2]],
    hillsMid: [0.68, [0.045, 170, 0], [0.03, 63, 4], [0.009, 23, 1]],
    hillsNear: [0.8, [0.05, 140, 5], [0.025, 47, 2], [0.01, 17, 4]]
  },
  {
    name: 'First light',
    top: '#5b6fa8', mid: '#f0b3a2', low: '#ffe6a8', far: '#b98a9c', middle: '#7d5a7a', near: '#3b2a4a', sun: '#fffbe6',
    sunAt: [0.36, 0.585, 40, 170], glow: 0.7,
    hillsFar: [0.61, [0.04, 230, 5], [0.022, 89, 3], [0.008, 27, 1]],
    hillsMid: [0.72, [0.05, 160, 2], [0.02, 59, 0], [0.011, 21, 2]],
    hillsNear: [0.84, [0.035, 130, 1], [0.03, 43, 3], [0.012, 15, 5]]
  }
]
const SECONDS = 8
const ff = (args, what) => {
  const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'warning', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`could not make ${what}: ${(r.stderr || '').trim().split('\n').pop()}`)
}
const fileOf = (s) => `${DEMO}/${s.name}.mp4`
const MUSIC = `${DEMO}/Plucked strings.wav`
function makeFootage() {
  for (const s of SCENES) {
    if (fs.existsSync(fileOf(s))) continue
    const still = `${OUT}/${s.name}.png`
    // (a key picture twice a second, as a camera writes them: the timeline's small pictures are made from those)
    // drawn once, a little wider than the picture; the clip then drifts slowly across it
    ff(['-f', 'lavfi', '-i', 'color=c=black:s=1600x720:r=1', '-frames:v', '1', '-vf', `format=gbrp,${scene(s)},noise=alls=5:allf=u,format=rgb24`, still], still)
    ff(['-loop', '1', '-framerate', '30', '-i', still, '-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=0.35:seed=${s.name.length}`, '-t', String(SECONDS),
      '-vf', `crop=1280:720:x='20+34*t':y=0,format=yuv420p`, '-af', 'lowpass=f=900,tremolo=f=0.35:d=0.75,afade=t=in:d=1,volume=0.6',
      '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-r', '30', '-g', '15', '-c:a', 'aac', '-b:a', '128k', fileOf(s)], fileOf(s))
    fs.rmSync(still, { force: true })
    console.log('made ' + fileOf(s))
  }
  if (!fs.existsSync(MUSIC)) {
    // four notes, plucked twice a second, each dying away: it draws like music on the timeline
    const note = `sin(2*PI*t*196*pow(2,(mod(floor(t*2),4)*3+mod(floor(t/4),2)*2)/12))`
    ff(['-f', 'lavfi', '-i', `aevalsrc='0.5*${note}*exp(-5*mod(t,0.5))+0.12*sin(2*PI*98*t)':s=48000:d=22`, '-ac', '2', '-af', 'afade=t=in:d=0.4,afade=t=out:st=20:d=2', MUSIC], MUSIC)
    console.log('made ' + MUSIC)
  }
}
makeFootage()
if (process.argv.includes('--footage')) process.exit(0)

// ---- the edit, staged in the test copy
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
const project = async () => (await get('/state')).project
const step = process.argv.find((a) => a.startsWith('--step='))?.slice(7) || 'all'

// What the PERSON did is run in the page itself; what the AI did goes through the bridge, as an
// AI's commands do, so the "Working with AI" panel in the picture lists exactly the AI's part.
const byHand = async (name, args) => {
  const r = await evaluate(`window.__vedit.safeRun(${JSON.stringify(name)}, ${JSON.stringify(args ?? null)})`)
  if (!r.ok) throw new Error(`${name}: ${r.error}`)
  return r.result
}
const say = (text) => post('/activity', { text })
const tab = (name) => evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})?.click()`)

if (step === 'all' || step === 'stage') {
  await evaluate(`(window.confirm = () => true, 1)`)
  await byHand('showStart', { on: false })
  await byHand('newProject')
  await byHand('importPaths', { paths: [...SCENES.map(fileOf), MUSIC] })
  let p = await project()
  const media = (name) => p.media.find((m) => m.name.startsWith(name))
  // three shots of five seconds: each goes in whole, and the next one takes the place of its end,
  // so every cut has spare footage for a dissolve
  let at = 0
  for (const s of SCENES) {
    await byHand('place', { mediaId: media(s.name).id, time: at, videoTrack: 'V1', audioTrack: 'A1' })
    at += 5
  }
  await byHand('place', { mediaId: media('Plucked').id, time: 0, audioTrack: 'A2' })
  p = await project()
  const picture = (name) => p.clips.find((c) => c.mediaId === media(name).id && c.trackId === 'V1')
  const music = p.clips.find((c) => c.mediaId === media('Plucked').id)
  const last = picture('First light')
  await byHand('trimClip', { id: last.id, edge: 'end', by: 15 - (last.start + last.duration) })
  await byHand('trimClip', { id: music.id, edge: 'end', by: 15 - (music.start + music.duration) })
  await byHand('setVolume', { ids: [music.id], db: -8 })
  await byHand('setFades', { ids: [music.id], fadeIn: 0.4, fadeOut: 2 })
  await byHand('setFades', { ids: [last.id], fadeOut: 1.2 })
  await byHand('setDissolve', { at: 5, duration: 0.8 })
  await byHand('setDissolve', { at: 10, duration: 0.8 })
  await byHand('addText', { text: 'Over the hills', time: 0.6, duration: 3.6, style: { font: 'Segoe UI', size: 11, color: '#ffffff', bold: true, italic: false, align: 'center', x: 0.5, y: 0.3, outline: 0, shadow: true, box: false } })
  await byHand('addText', { text: 'one day, from dusk to first light', time: 1.2, duration: 3, style: { font: 'Segoe UI', size: 3.6, color: '#ffe9c4', bold: false, italic: false, align: 'center', x: 0.5, y: 0.41, outline: 0, shadow: true, box: false } })
  p = await project()
  await byHand('setFades', { ids: p.clips.filter((c) => c.kind === 'text').map((c) => c.id), fadeIn: 0.5, fadeOut: 0.5 })
  await byHand('addMarker', { time: 0, end: 5, name: 'Opening' })
  await byHand('addMarker', { time: 10, name: 'Morning' })
  const note = await byHand('addNote', { time: 7.2, text: 'Can the moon sit a little lower, nearer the hills?', area: { x: 0.2, y: 0.12, w: 0.17, h: 0.27 }, author: 'user' })
  // the AI's part: it reads the note, does it, and answers
  await say('Reading your note at 0:07.')
  await act('setTransform', { ids: [picture('Blue hour').id], scale: 1.12, y: 0.56 })
  await say('Moved the river shot down a little, so the moon sits nearer the hills.')
  await act('replyNote', { id: note.id, reply: 'Done: the shot sits 6% lower. Nothing else moved.', resolved: true })
  await byHand('saveTo', `${DEMO}/Over the hills.vedit`)
  console.log(JSON.stringify((await project()).clips.map((c) => [c.trackId, c.start, c.duration, c.kind || ''])))
}

if (step === 'all' || step === 'shoot') {
  await byHand('select', [])
  // (a test copy that was stopped the hard way offers its unsaved work back in a bar across the top)
  await evaluate(`[...document.querySelectorAll('.recover button, .banner button')].find((b) => b.textContent.trim() === 'Discard')?.click()`)
  await tab('Media')
  await evaluate(`[...document.querySelectorAll('.tl-zoom button')].find((b) => b.textContent.trim() === 'Fit')?.click()`)
  await byHand('seek', 2.6)
  await sleep(Number(process.argv.find((a) => a.startsWith('--wait='))?.slice(7) || 9) * 1000) // (the small pictures on the clips take a moment)
  const size = await evaluate(`({ w: window.innerWidth, h: window.innerHeight, scale: window.devicePixelRatio })`)
  const shot = await get(`/screenshot?dir=${encodeURIComponent(OUT)}`)
  fs.copyFileSync(shot.path, `${OUT}/editor.png`)
  fs.rmSync(shot.path, { force: true })
  console.log(`the picture: ${OUT}/editor.png (${shot.width} x ${shot.height}; the window is ${size.w} x ${size.h} at scale ${size.scale})`)
}
