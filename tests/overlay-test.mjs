// Effects made outside the editor (2026-12-19). An AI that edits a video in code and then
// rebuilds the cut in the editor left its effects behind: the cut came over, the flares did not,
// until the owner asked a second time. The editor now has one command for it, addOverlay: the
// effect's file is brought in, goes on a free track ABOVE everything that shows at that time,
// and gets its blend mode, in one undo step, and the tools tell every AI to do this unasked.
// Checked here: where the clip lands in each case, that nothing is ever replaced, that an effect
// rendered on black really shows only its light parts in an export, and that the words reach
// an AI the way a chat gets them (the tools started over stdio).
// TEST copy (port 3276).
import { ROOT, FFMPEG } from './paths.mjs'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/overlay`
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
const refused = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message || e)
  }
}
const state = async () => (await get('/state')).project
const fps = 30
const W = 640
const H = 360

// the footage: plain grey with a tone. The effect: black with a white square in the middle, and a
// sound of its own. A second effect, plain black with a white bar at the top.
const footage = `${OUT}/grey.mp4`
const flare = `${OUT}/flare.mp4`
const leak = `${OUT}/leak.mp4`
const make = (file, args) => fs.existsSync(file) || execFileSync(FFMPEG, ['-y', '-v', 'error', ...args, file])
make(footage, ['-f', 'lavfi', '-i', `color=c=0x606060:size=${W}x${H}:rate=${fps}:duration=8`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest'])
make(flare, ['-f', 'lavfi', '-i', `color=c=black:size=${W}x${H}:rate=${fps}:duration=2,drawbox=x=260:y=120:w=120:h=120:color=white:t=fill`, '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest'])
make(leak, ['-f', 'lavfi', '-i', `color=c=black:size=${W}x${H}:rate=${fps}:duration=3,drawbox=x=0:y=0:w=${W}:h=60:color=white:t=fill`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15'])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
await act('setSettings', { width: W, height: H, fps })
await act('importPaths', { paths: [footage], placeAt: 0 })
let p = await state()
const under = JSON.stringify(p.clips)
const kept = (q) => JSON.stringify(q.clips.filter((c) => JSON.parse(under).some((u) => u.id === c.id))) === under
const where = (q, id) => {
  const c = q.clips.find((x) => x.id === id)
  return c ? `${c.trackId}:${c.start}-${Math.round((c.start + c.duration) * 100) / 100}` : 'gone'
}

// ---- one effect, in one step ----
const before = await state()
let r = await act('addOverlay', { path: flare, time: 2, blend: 'screen', name: 'Flare' })
p = await state()
let c = p.clips.find((x) => x.id === r.ids[0])
const m = p.media.find((x) => x.id === r.mediaId)
const bin = (p.bins || []).find((b) => b.id === m?.binId)
check('the effect is a clip of its own on the track above the footage', r.ids.length === 1 && where(p, r.ids[0]) === 'V2:2-4' && r.track === 'V2' && !r.newTrack, `${where(p, r.ids[0])} ${JSON.stringify(r)}`)
check('it has its blend mode and its name', c?.blend === 'screen' && c?.name === 'Flare' && r.blend === 'screen', JSON.stringify(c))
check('the footage and its sound are as they were', kept(p))
check('its file is in the Media folder "Effects"', bin?.name === 'Effects', JSON.stringify(p.bins))
check('its sound was left out, and the answer says so', p.clips.length === 3 && /sound was left out/.test(r.text), r.text)
await act('undo')
p = await state()
check('one undo takes the clip, the file and the folder away again', JSON.stringify(p.clips) === JSON.stringify(before.clips) && p.media.length === before.media.length && (p.bins || []).length === (before.bins || []).length, `${p.clips.length} clips, ${p.media.length} files`)
await act('redo')

// ---- what an export shows: black is gone, the light part is there ----
const exported = `${OUT}/screen.mov`
await act('exportTo', { path: exported, preset: 'Master', loudness: null, range: { start: 3, end: 3 + 2 / fps } })
const grey = (file, x, y) => spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `crop=4:4:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 20 }).stdout[0]
const alone = `${OUT}/alone.mov`
await act('exportTo', { path: alone, preset: 'Master', loudness: null, range: { start: 1, end: 1 + 2 / fps } })
const plain = grey(alone, 40, 300)
const mid = grey(exported, 318, 178)
const corner = grey(exported, 40, 300)
check('in an export the effect\'s light part shows over the footage', mid > 225, `middle ${mid}`)
check('and its black is gone: beside it the footage is as without the effect', Math.abs(corner - plain) <= 2, `beside ${corner}, footage alone ${plain}`)

// ---- more effects at the same time each get a track of their own ----
const r2 = await act('addOverlay', { path: leak, time: 3, blend: 'add' })
p = await state()
check('a second effect during the first goes above it', where(p, r2.ids[0]) === 'V3:3-6' && where(p, r.ids[0]) === 'V2:2-4', where(p, r2.ids[0]))
const r3 = await act('addOverlay', { path: flare, time: 3.5, duration: 0.5 })
p = await state()
c = p.clips.find((x) => x.id === r3.ids[0])
check('a third gets a new track, and the answer says so', r3.newTrack && r3.track === 'V4' && where(p, r3.ids[0]) === 'V4:3.5-4' && p.tracks.filter((t) => t.kind === 'video').length === 4, JSON.stringify(r3))
check('duration makes it shorter than its file; without a blend mode it is laid normally', c?.duration === 0.5 && !c.blend && r3.blend === 'normal', JSON.stringify(c))
check('the same file used twice is one file in Media', p.media.filter((x) => x.name === 'flare.mp4').length === 1 && r3.mediaId === r.mediaId)
const r4 = await act('addOverlay', { mediaId: r.mediaId, time: 6.5, blend: 'Screen' })
p = await state()
check('where nothing else lies over the footage it goes right above it again', where(p, r4.ids[0]) === 'V2:6.5-8.5', where(p, r4.ids[0]))
check('nothing was replaced by any of them', kept(p) && [r, r2, r3].every((x) => where(p, x.ids[0]) !== 'gone'))

// ---- a title over the footage: the effect goes above the title ----
await act('newProject')
await act('setSettings', { width: W, height: H, fps })
await act('importPaths', { paths: [footage], placeAt: 0 })
await act('addText', { text: 'Blue Jay', time: 1, duration: 3 })
p = await state()
const title = p.clips.find((x) => x.kind === 'text')
const r5 = await act('addOverlay', { path: flare, time: 2, blend: 'screen' })
p = await state()
const rowOf = (q, id) => q.tracks.filter((t) => t.kind === 'video').findIndex((t) => t.id === q.clips.find((x) => x.id === id).trackId)
check('with a title over the footage the effect goes above the title', rowOf(p, r5.ids[0]) > rowOf(p, title.id), `${where(p, r5.ids[0])}, title on ${title.trackId}`)

// ---- a track by name: only when it is free there ----
const titleTrack = p.tracks.find((t) => t.id === title.trackId).name
let said = await refused('addOverlay', { path: leak, time: 2, track: titleTrack })
let q = await state()
check('a named track that is taken at that time is refused in words, and nothing changes', /is not free/.test(said) && JSON.stringify(q.clips) === JSON.stringify(p.clips), said)
const r6 = await act('addOverlay', { path: leak, time: 5, track: titleTrack })
q = await state()
check('a named track that is free there is used', q.clips.find((x) => x.id === r6.ids[0]).trackId === title.trackId)

// ---- a locked track is passed over ----
await act('newProject')
await act('setSettings', { width: W, height: H, fps })
await act('importPaths', { paths: [footage], placeAt: 0 })
await evaluate(`([...document.querySelectorAll('.track-head')].find((h) => h.querySelector('.track-name')?.textContent.trim() === 'V2').querySelector('button[title="Lock track"]').click(), 1)`)
await sleep(150)
const r7 = await act('addOverlay', { path: flare, time: 1, sound: true })
p = await state()
check('a locked track is passed over', p.tracks.find((t) => t.id === 'V2')?.locked === true && where(p, r7.ids[0]) === 'V3:1-3', where(p, r7.ids[0]))
const sound = p.clips.find((x) => x.id === r7.ids[1])
const pic = p.clips.find((x) => x.id === r7.ids[0])
check('sound: true brings the effect\'s sound along, linked, on a free sound track', r7.ids.length === 2 && sound && sound.linkId && sound.linkId === pic.linkId && sound.trackId !== 'A1' && p.clips.filter((x) => x.trackId === 'A1').length === 1, JSON.stringify(sound))

// ---- refusals ----
said = await refused('addOverlay', { path: flare, time: 0, blend: 'sparkle' })
check('an unknown blend mode is refused with the list of them', /No blend mode called/.test(said) && /Screen/.test(said), said)
said = await refused('addOverlay', { path: `${OUT}/not-there.mp4`, time: 0 })
check('a file that is not there is refused in words', /not a video or picture file/.test(said), said)
said = await refused('addOverlay', { time: 0 })
check('without a file it says what it needs', /needs the effect/.test(said), said)

// ---- what an AI is told, read the way a chat reads it ----
const server = spawn(process.execPath, [`${ROOT}/tools/vedit-mcp.mjs`], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, VEDIT_PORT: '3276' } })
let buf = ''
const waiting = new Map()
server.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i)
    buf = buf.slice(i + 1)
    if (line.trim()) {
      const msg = JSON.parse(line)
      waiting.get(msg.id)?.(msg)
    }
  }
})
let seq = 0
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => reject(new Error(`the AI tools did not answer "${method}"`)), 15000)
    waiting.set(id, (msg) => (clearTimeout(timer), resolve(msg)))
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  check('the tools tell an AI at the start to carry effects over', /carry every effect over/.test(init.result?.instructions || '') && /addOverlay/.test(init.result?.instructions || ''))
  const desc = (await rpc('tools/list', {})).result.tools.find((t) => t.name === 'run_action').description
  check('the list of commands has addOverlay and says how an edit is brought over', /addOverlay \{path \| mediaId/.test(desc) && /BRINGING AN EDIT OVER/.test(desc) && /Never bake it into the footage/.test(desc) && /could not be carried over/.test(desc))
  await act('newProject')
  const tl = (await rpc('tools/call', { name: 'get_timeline', arguments: {} })).result.content.map((x) => x.text || '').join('\n')
  check('an empty project, where a moved edit starts, says it too', /EMPTY/.test(tl) && /addOverlay/.test(tl), tl.slice(-260))
} finally {
  server.kill()
}

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
