// A VIDEO file with see-through parts (a WebM saved with them: what caption and title tools
// write, and what the owner's "captions.webm" was) laid over other clips. The preview always
// showed what is under it; the EXPORT read the file as a solid picture on black, so the whole
// film under the overlay came out black with only the overlay's own drawing on it (the sound was
// all there). Preview against export, point by point: over a picture, over a video, VP9 and VP8,
// slowed down, made smaller and moved, blurred, inside a sequence. And: such a file is never
// offered or given a lighter copy (that copy would be solid). TEST copy (port 3276).
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'alpha']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/alpha`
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

// ---------- test files (256 x 256, 2 seconds at 30 a second) ----------
const SIZE = 256
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
const make = (file, args) => {
  if (!fs.existsSync(file)) execFileSync(FFMPEG, ['-y', '-v', 'error', ...args, file])
  return file
}
// under it, a picture: red runs left to right, green top to bottom, blue is their average
const grad = make(`${OUT}/gradient.png`, ['-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`, '-frames:v', '1'])
// under it, a video (bright everywhere, so "black" cannot be mistaken for it)
const under = make(`${OUT}/under.mp4`, ['-f', 'lavfi', '-i', `color=c=0xd0a040:s=${SIZE}x${SIZE}:r=30:d=2`, '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p'])
const UNDER = [0xd0, 0xa0, 0x40]
// the overlay: a solid square in the middle (96..159 both ways), a HALF-solid square left of it
// (32..95), and nothing anywhere else
const DOT = [200, 40, 160]
const holes = `a='if(between(Y,96,159),if(between(X,96,159),255,if(between(X,32,95),128,0)),0)'`
const sheet = `color=c=black@0:s=${SIZE}x${SIZE}:r=30:d=2,format=rgba,geq=r=${DOT[0]}:g=${DOT[1]}:b=${DOT[2]}:${holes}`
const over9 = make(`${OUT}/over-vp9.webm`, ['-f', 'lavfi', '-i', sheet, '-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0'])
const over8 = make(`${OUT}/over-vp8.webm`, ['-f', 'lavfi', '-i', sheet, '-c:v', 'libvpx', '-crf', '4', '-b:v', '4M', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0'])
// two Full HD files in VP9 (a format that counts as heavy at that size): one see-through, one solid
const big = (name, clear) =>
  make(`${OUT}/${name}`, ['-f', 'lavfi', '-i', `color=c=black${clear ? '@0' : ''}:s=1080x1920:r=30:d=0.5,format=${clear ? 'yuva420p' : 'yuv420p'},drawbox=x=200:y=300:w=600:h=200:color=white@1:t=fill`, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-pix_fmt', clear ? 'yuva420p' : 'yuv420p', '-auto-alt-ref', '0'])
const bigClear = big('big-clear.webm', true)
const bigSolid = big('big-solid.webm', false)

const HALF = 128 / 255
const source = ([x, y]) => [x, y, Math.floor((x + y) / 2)]
const mix = (a, top, bottom) => top.map((v, i) => Math.round(v * a + bottom[i] * (1 - a)))
const SOLID = [128, 128]
const SOFT = [64, 128]
const NONE = [[20, 20], [230, 200], [200, 128], [128, 40]]

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// (the program canvas is copied before it is read: reading it directly changes how the browser draws on it)
const preview = async (pts, t = 0.5) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('.viewer.program .viewer-stage canvas'); const k = document.createElement('canvas'); k.width = cv.width; k.height = cv.height; const c = k.getContext('2d', { willReadFrequently: true }); c.drawImage(cv, 0, 0); return ${JSON.stringify(pts)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) })()`)
}
let exports = 0
const frameOf = (file, t, pts) => {
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
  return pts.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
}
const exported = async (pts, t = 0.5) => {
  const r = await act('exportTo', { path: `${dir}/export-${exports++}.mov`, preset: 'Master', loudness: null })
  return frameOf(r.outputPath, t, pts)
}
const worst = (got, want) => Math.max(...got.flatMap((p, i) => p.map((v, k) => Math.abs(v - want[i][k]))))
const both = async (label, pts, want, { pv = 8, ex = 10, t = 0.5 } = {}) => {
  const a = await preview(pts, t)
  const b = await exported(pts, t)
  check(`${label} (preview)`, worst(a, want) <= pv, `off by ${worst(a, want)}; ${JSON.stringify(a)}`)
  check(`${label} (export)`, worst(b, want) <= ex, `off by ${worst(b, want)}; ${JSON.stringify(b)}`)
}
const put = async (file, track, to = 2) => {
  let p = await state()
  let m = p.media.find((x) => x.path.replace(/\\/g, '/') === file)
  if (!m) {
    await act('importPaths', { paths: [file] })
    p = await state()
    m = p.media.find((x) => x.path.replace(/\\/g, '/') === file)
  }
  const r = await act('insertFromSource', { mediaId: m.id, in: 0, out: to, at: 0, mode: 'overwrite', video: track, audio: null })
  return r.ids[0]
}
const build = async (bottom, top) => {
  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  await put(bottom, 'V1')
  const id = await put(top, 'V2')
  await act('select', [])
  await sleep(300)
  return id
}
const ALL = [SOLID, SOFT, ...NONE]
const wantOver = (bottom) => [DOT, mix(HALF, DOT, bottom(SOFT)), ...NONE.map(bottom)]

// ---------- 1. over a picture ----------
let id = await build(grad, over9)
await both('a see-through video over a picture: solid where it is solid, half where it is half, and the picture shows everywhere else', ALL, wantOver(source))
// the kind of file most people export: MP4
let r = await act('exportTo', { path: `${dir}/plain.mp4`, loudness: null })
let got = frameOf(r.outputPath, 0.5, NONE)
check('the same in an ordinary MP4 export: the picture under it is there, not black', worst(got, NONE.map(source)) <= 16, JSON.stringify(got))

// ---------- 2. over a video (what the owner had: an overlay across a whole film) ----------
id = await build(under, over9)
await both('over a video: the video shows through, in the preview and in the export', ALL, wantOver(() => UNDER), { pv: 10, ex: 12 })

// ---------- 3. the older kind of see-through WebM (VP8) ----------
id = await build(grad, over8)
await both('a VP8 file with see-through parts', ALL, wantOver(source), { pv: 12, ex: 14 })

// ---------- 4. changed as a clip ----------
id = await build(grad, over9)
await act('setSpeed', { ids: [id], speed: 0.5, ripple: false })
await both('slowed down to half speed', ALL, wantOver(source), { t: 1.5 })
id = await build(grad, over9)
await act('setTransform', { ids: [id], scale: 0.5, x: 0.25, y: 0.25 })
// at half size in the top left quarter: its solid square is at 48..79, its half-solid one at 16..47
await both('made smaller and moved: see-through inside its own picture, and nothing of it outside', [[64, 64], [32, 64], [8, 8], [100, 20], [200, 200]], [DOT, mix(HALF, DOT, source([32, 64])), source([8, 8]), source([100, 20]), source([200, 200])])
id = await build(grad, over9)
await act('setEffects', { ids: [id], blur: 4 })
await both('blurred: the parts far from its squares stay see-through', [SOLID, [230, 230], [20, 230], [230, 20]], [DOT, source([230, 230]), source([20, 230]), source([230, 20])], { pv: 10, ex: 12 })

// ---------- 5. inside a sequence ----------
id = await build(grad, over9)
await act('select', [id])
await act('sequenceFromClips', { name: 'Overlay' })
await sleep(400)
await act('select', [])
await both('put into a sequence of its own, which stands over the picture', ALL, wantOver(source), { pv: 10, ex: 12 })

// ---------- 6. lighter copies ----------
await act('newProject')
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
await act('importPaths', { paths: [bigClear, bigSolid] })
await sleep(300)
let st = await act('proxyStatus')
const row = (name) => st.files.find((f) => f.name === name)
check('a solid Full HD VP9 file counts as heavy (so the test files are what they should be)', row('big-solid.webm')?.heavy === true && row('big-solid.webm').why.join().includes('VP9'), JSON.stringify(row('big-solid.webm')))
check('the same file WITH see-through parts does not: no lighter copy is offered for it', row('big-clear.webm')?.heavy === false && row('big-clear.webm').why.length === 0, JSON.stringify(row('big-clear.webm')))
r = await act('setProxies', { media: ['big-clear.webm'] })
let p = await state()
check('asked for by name, it still gets none, and the answer says why', !p.media.find((m) => m.name === 'big-clear.webm').proxy && /see-through/.test(r.note) && r.files.length === 0, JSON.stringify(r))
r = await act('setProxies', { media: 'all' })
p = await state()
check('"all" gives the solid file a lighter copy and leaves the see-through one alone', p.media.find((m) => m.name === 'big-solid.webm').proxy === true && !p.media.find((m) => m.name === 'big-clear.webm').proxy, JSON.stringify(r))
await act('setProxies', { media: 'all', on: false })

console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
