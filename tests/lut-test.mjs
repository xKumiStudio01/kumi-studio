// LUT files (.cube): the library, a LUT on a clip and on an adjustment layer, its strength, and
// that the preview and the export both give what the LUT's own numbers say. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'lut']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/lut`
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
const state = async () => (await get('/state')).project
// the LUTs written on a clip, in order
const on = (c) => c.color?.luts || []
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}

// ---------- the test picture: red runs left to right, green top to bottom, blue is their average ----------
const SIZE = 256
const grad = `${OUT}/gradient.png`
if (!fs.existsSync(grad)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`, '-frames:v', '1', grad])
const AT = [20, 70, 128, 180, 235]
const POINTS = AT.flatMap((x) => AT.map((y) => [x, y]))
const source = ([x, y]) => [x, y, Math.floor((x + y) / 2)]

// ---------- LUT files, written by the test ----------
const cube = (file, size, f, head = []) => {
  const lines = [...head, `LUT_3D_SIZE ${size}`]
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) lines.push(f(r / (size - 1), g / (size - 1), b / (size - 1)).map((v) => v.toFixed(6)).join(' '))
  fs.writeFileSync(file, lines.join('\n') + '\n')
  return file
}
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(`${dir}/other`, { recursive: true })
const halfFile = cube(`${dir}/Half red.cube`, 2, (r, g, b) => [r * 0.5, g, b]) // red at half, the rest untouched
const curvyFile = cube(`${dir}/Curvy.cube`, 17, (r, g, b) => [r * r, 1 - g, 0.25 + 0.5 * b], ['# a look with a curve in it', 'TITLE "Curvy look"', '']) // red on a curve, green turned over, blue squeezed
// (a table made for input from 0 to 2, as some programs write them: on 0..1 it comes to "everything at half")
const wideFile = cube(`${dir}/Wide range.cube`, 3, (r, g, b) => [r, g, b], ['TITLE "Wide"', 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 2 2 2'])
const otherHalf = cube(`${dir}/other/Half red.cube`, 2, (r, g, b) => [r, g * 0.5, b]) // another file with the same name
fs.writeFileSync(`${dir}/Not a lut.cube`, 'hello, this is not a table\n')
fs.writeFileSync(`${dir}/One curve.cube`, 'LUT_1D_SIZE 4\n0 0 0\n0.3 0.3 0.3\n0.6 0.6 0.6\n1 1 1\n')
fs.writeFileSync(`${dir}/Cut short.cube`, 'LUT_3D_SIZE 3\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n')
fs.writeFileSync(`${dir}/Too big.cube`, 'LUT_3D_SIZE 129\n0 0 0\n')
fs.writeFileSync(`${dir}/Wrong kind.3dl`, '0 0 0\n')

// what each LUT makes of a pixel (0..255), by the editor's own rule: the straight mix of the table
// entries around the colour, mixed with the untouched pixel by the strength, cut down to a whole step
const step = (c, t, amount) => Math.max(0, Math.min(255, Math.floor((c + (t - c) * amount) * 255 + 1e-4)))
const between = (v, n, f) => {
  const p = v * (n - 1)
  const i = Math.min(n - 2, Math.floor(p))
  return f(i / (n - 1)) + (f((i + 1) / (n - 1)) - f(i / (n - 1))) * (p - i)
}
const half = ([r, g, b], a = 1) => [step(r / 255, (r / 255) * 0.5, a), step(g / 255, g / 255, a), step(b / 255, b / 255, a)]
const curvy = ([r, g, b], a = 1) => [step(r / 255, between(r / 255, 17, (v) => v * v), a), step(g / 255, 1 - g / 255, a), step(b / 255, 0.25 + 0.5 * (b / 255), a)]
const wide = ([r, g, b]) => [step(r / 255, r / 510, 1), step(g / 255, g / 510, 1), step(b / 255, b / 510, 1)]

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// the picture in the program monitor, pixel for pixel
const preview = async (t = 0.5) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('.viewer.program .viewer-stage canvas'); const c = cv.getContext('2d'); return { w: cv.width, px: ${JSON.stringify(POINTS)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) } })()`).then((r) => r.px)
}
// the same pixels of an exported file (a ProRes master: the nearest thing to exact a video file gets)
let exports = 0
const exported = async (t = 0.5, extra = {}) => {
  const file = `${dir}/export-${exports++}.mov`
  const r = await act('exportTo', { path: file, preset: 'Master', loudness: null, ...extra })
  const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', r.outputPath, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
  return POINTS.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
}
// how far a picture is from what it should be: the biggest difference of any colour at any point
const worst = (got, want) => Math.max(...got.flatMap((p, i) => p.map((v, k) => Math.abs(v - want[i][k]))))
const untilLut = async (expect, ms = 4000) => {
  // (a LUT's table is fetched the first time it is used: wait until the picture shows it)
  const end = Date.now() + ms
  let px = []
  while (Date.now() < end) {
    px = await preview()
    if (worst(px, expect) <= 1) break
    await sleep(150)
  }
  return px
}

// ================= the library =================
await act('newProject')
for (const l of (await act('listLuts')).luts) await act('removeLut', { name: l.name })
let lib = await act('listLuts')
check('the library starts empty', lib.luts.length === 0 && lib.missing.length === 0)
let r = await act('addLut', { path: halfFile })
check('adding a .cube file puts it in the library under its file name', r.length === 1 && r[0].name === 'Half red' && r[0].size === 2 && r[0].already === false, JSON.stringify(r))
check('the file was copied: the original is still where it was', fs.existsSync(halfFile))
r = await act('addLut', { path: halfFile })
check('the same file again is simply there already', r[0].name === 'Half red' && r[0].already === true)
r = await act('addLut', { path: otherHalf })
check('another file with the same name gets a number', r[0].name === 'Half red 2' && r[0].already === false, r[0].name)
r = await act('addLut', curvyFile)
check('a file with a title and comment lines is read', r[0].name === 'Curvy' && r[0].size === 17)
r = await act('addLut', { path: wideFile })
lib = await act('listLuts')
check('the library lists them by name', lib.luts.map((l) => l.name).join() === 'Curvy,Half red,Half red 2,Wide range' && lib.luts.every((l) => /editor/.test(l.where)), lib.luts.map((l) => `${l.name} (${l.size})`).join(', '))
check('a file that is not a LUT is refused, with the reason', /does not look like a LUT file|no table size/.test(await failsWith('addLut', { path: `${dir}/Not a lut.cube` })))
check('a 1D LUT is refused: it says which kind the editor takes', /1D LUT.*3D LUTs/.test(await failsWith('addLut', { path: `${dir}/One curve.cube` })))
check('a file that is cut short is refused', /holds 5/.test(await failsWith('addLut', { path: `${dir}/Cut short.cube` })))
check('a table that is too big says the most the editor takes', /the most is 65/.test(await failsWith('addLut', { path: `${dir}/Too big.cube` })))
check('another kind of file says that a LUT file ends in .cube', /ends in \.cube/.test(await failsWith('addLut', { path: `${dir}/Wrong kind.3dl` })))
check('nothing refused got into the library', (await act('listLuts')).luts.length === 4)
// dropping a .cube file on the window (what importFolder does with any dropped path) adds it too, and not as media
const dropped = cube(`${dir}/Dropped look.cube`, 2, (r0, g0, b0) => [r0, g0, b0 * 0.5])
await act('importFolder', { path: dropped })
lib = await act('listLuts')
check('a .cube file dropped on the window goes into the LUT library, not into the media', lib.luts.some((l) => l.name === 'Dropped look') && (await state()).media.length === 0 && /LUT file added/.test(await evaluate(`document.querySelector('.statusbar span').textContent`)))
await act('removeLut', { name: 'Dropped look' })

// ================= a LUT on a clip =================
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await act('importPaths', { paths: [grad] })
let p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0 })
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
p = await state()
const clip = p.clips.find((c) => c.trackId === 'V1').id
const plain = POINTS.map(source)
let px = await preview()
check('(the test picture shows pixel for pixel as it was made)', worst(px, plain) <= 1, `off by ${worst(px, plain)}`)
let ex = await exported()
// (a video file is never exact to the step: this is how close a ProRes master of the untouched picture comes,
// and the yardstick for the exports with a LUT further down)
const usual = worst(ex, plain)
check('(and exports that way, to a few steps)', usual <= 5, `off by ${usual}`)

r = await act('setLut', { ids: [clip], lut: 'half red' })
p = await state()
check('setLut puts the LUT on the clip, by name', r.clips === 1 && r.lut === 'Half red' && r.amount === 1 && on(p.clips[0]).length === 1 && on(p.clips[0])[0].name === 'Half red' && on(p.clips[0])[0].amount === undefined, JSON.stringify(p.clips[0].color))
px = await untilLut(plain.map((c) => half(c)))
check('the preview shows it: red at half, green and blue untouched', worst(px, plain.map((c) => half(c))) <= 1, `off by ${worst(px, plain.map((c) => half(c)))}; at ${POINTS[12]}: ${plain[12]} -> ${px[12]}`)
ex = await exported()
check('the export gives the same', worst(ex, plain.map((c) => half(c))) <= usual + 2, `off by ${worst(ex, plain.map((c) => half(c)))}; at ${POINTS[12]}: ${ex[12]}`)

await act('setLut', { ids: [clip], lut: 'Curvy' })
px = await untilLut(plain.map((c) => curvy(c)))
check('a LUT with a curve: the preview follows the table, also between its entries', worst(px, plain.map((c) => curvy(c))) <= 1, `off by ${worst(px, plain.map((c) => curvy(c)))}; at ${POINTS[7]}: ${plain[7]} -> ${px[7]} (table says ${curvy(plain[7])})`)
ex = await exported()
check('and so does the export', worst(ex, plain.map((c) => curvy(c))) <= usual + 2, `off by ${worst(ex, plain.map((c) => curvy(c)))}; at ${POINTS[7]}: ${ex[7]}`)
await shot('lut')

// ---- strength ----
r = await act('setLut', { ids: [clip], amount: 0.4 })
p = await state()
check('the strength is kept on the clip', r.amount === 0.4 && on(p.clips[0])[0].amount === 0.4 && on(p.clips[0])[0].name === 'Curvy')
px = await untilLut(plain.map((c) => curvy(c, 0.4)))
check('at 40% the preview is 40% of the way from the picture to the look', worst(px, plain.map((c) => curvy(c, 0.4))) <= 1, `off by ${worst(px, plain.map((c) => curvy(c, 0.4)))}`)
ex = await exported()
check('and so is the export', worst(ex, plain.map((c) => curvy(c, 0.4))) <= usual + 2, `off by ${worst(ex, plain.map((c) => curvy(c, 0.4)))}`)
r = await act('setLut', { ids: [clip], amount: 75 })
check('a strength can be given as a percent', r.amount === 0.75)
await act('setLut', { ids: [clip], amount: 1 })
check('100% is not written down (it is how a LUT comes)', on((await state()).clips[0])[0].amount === undefined)

// ---- a table for another range of input ----
await act('setLut', { ids: [clip], lut: 'Wide range' })
px = await untilLut(plain.map(wide))
check('a table made for input from 0 to 2 is worked out for 0 to 1 (here: everything at half)', worst(px, plain.map(wide)) <= 1, `off by ${worst(px, plain.map(wide))}`)
ex = await exported()
check('in the export too', worst(ex, plain.map(wide)) <= usual + 2, `off by ${worst(ex, plain.map(wide))}`)

// ---- the LUT comes first, the sliders work on its result ----
await act('setLut', { ids: [clip], lut: 'Half red' })
await act('setClipColor', { ids: [clip], color: { exposure: 1 } }) // twice the light
p = await state()
check('a slider leaves the LUT on the clip', on(p.clips[0])[0]?.name === 'Half red' && p.clips[0].color.exposure === 1)
// (LUT first: red is halved, then doubled back. The other way round, red 200 would be clipped at white first and end at 127.)
const order = plain.map(([r0, g, b]) => [Math.min(255, Math.floor(r0 / 2) * 2), Math.min(255, g * 2), Math.min(255, b * 2)])
px = await untilLut(order)
const redAt200 = px[POINTS.findIndex(([x]) => x === 180)][0]
check('the LUT is applied before the color sliders (preview)', worst(px, order) <= 2 && Math.abs(redAt200 - 180) <= 2, `off by ${worst(px, order)}; red 180 -> ${redAt200}`)
ex = await exported()
check('and in the export', worst(ex, order) <= usual + 3, `off by ${worst(ex, order)}`)
await act('setClipColor', { ids: [clip], look: 'Punchy' })
check('a ready-made slider look leaves the LUT on the clip too', on((await state()).clips[0])[0]?.name === 'Half red')
await act('setClipColor', { ids: [clip], color: null })
check('"reset color" takes everything off, the LUT included', (await state()).clips[0].color === undefined)

// ---- undo, taking it off, rules ----
await act('setLut', { ids: [clip], lut: 'Curvy' })
await act('undo')
check('undo takes a LUT off again', (await state()).clips[0].color === undefined)
await act('redo')
await act('setLut', { ids: [clip], lut: null })
check('lut: null takes it off (and with nothing else changed, the clip has no color settings left)', (await state()).clips[0].color === undefined)
px = await preview()
check('the picture is as it was', worst(px, plain) <= 1)
check('an unknown LUT lists the ones there are', /no LUT called "Sepia".*Curvy, Half red/.test(await failsWith('setLut', { ids: [clip], lut: 'Sepia' })))
check('a strength without a LUT says so', /no LUT to change/.test(await failsWith('setLut', { ids: [clip], amount: 0.5 })))
const title = await act('addText', { text: 'Title', time: 0, duration: 1 })
check('a title cannot take a LUT (it has no footage)', /No clip to put a LUT on/.test(await failsWith('setLut', { ids: [title], lut: 'Curvy' })))
await act('select', [title])
await act('delete')

// ================= on an adjustment layer: everything under it =================
const adj = await act('addAdjustment', { time: 0, duration: 2 })
const adjId = typeof adj === 'string' ? adj : adj.id
await act('setLut', { ids: [adjId], lut: 'Curvy' })
px = await untilLut(plain.map((c) => curvy(c)))
check('a LUT on an adjustment layer changes the picture under it (preview)', worst(px, plain.map((c) => curvy(c))) <= 1, `off by ${worst(px, plain.map((c) => curvy(c)))}`)
ex = await exported()
check('and in the export', worst(ex, plain.map((c) => curvy(c))) <= usual + 2, `off by ${worst(ex, plain.map((c) => curvy(c)))}`)
// one clip with a LUT under a layer with another: both, in order
await act('setLut', { ids: [clip], lut: 'Half red' })
const both = plain.map((c) => curvy(half(c)))
px = await untilLut(both)
check('a clip with one LUT under a layer with another gets both, the clip\'s first (preview)', worst(px, both) <= 2, `off by ${worst(px, both)}`)
ex = await exported()
check('and in the export', worst(ex, both) <= usual + 3, `off by ${worst(ex, both)}`)
await act('select', [adjId])
await act('delete')

// ================= several LUTs on one clip =================
await act('setLut', { ids: [clip], lut: 'Half red' })
r = await act('setLut', { ids: [clip], lut: 'Curvy', add: true })
check('add: true puts a second LUT on the clip, after the first', r.luts.map((l) => l.lut).join() === 'Half red,Curvy' && on((await state()).clips[0]).length === 2, JSON.stringify(r.luts))
const stacked = plain.map((c) => curvy(half(c)))
px = await untilLut(stacked)
check('the picture goes through them in order (preview)', worst(px, stacked) <= 2, `off by ${worst(px, stacked)}`)
ex = await exported()
check('and in the export', worst(ex, stacked) <= usual + 3, `off by ${worst(ex, stacked)}`)
r = await act('setLuts', { ids: [clip], luts: [{ lut: 'Curvy' }, { lut: 'Half red' }] })
const otherWay = plain.map((c) => half(curvy(c)))
px = await untilLut(otherWay)
check('setLuts gives the whole list; the other order gives another picture', r.luts.map((l) => l.lut).join() === 'Curvy,Half red' && worst(px, otherWay) <= 2 && worst(otherWay, stacked) > 20, `off by ${worst(px, otherWay)}; the two orders differ by up to ${worst(otherWay, stacked)}`)
// one of them switched off: it stays on the clip, and the picture skips it
r = await act('setLut', { ids: [clip], lut: 'Curvy', add: true, on: false })
p = await state()
check('on: false switches one off without taking it off the clip', on(p.clips[0]).length === 2 && on(p.clips[0])[0].off === true && r.luts[0].on === false && r.luts[1].on === true, JSON.stringify(on(p.clips[0])))
px = await untilLut(plain.map((c) => half(c)))
check('the preview then shows only the other one', worst(px, plain.map((c) => half(c))) <= 1, `off by ${worst(px, plain.map((c) => half(c)))}`)
ex = await exported()
check('and so does the export', worst(ex, plain.map((c) => half(c))) <= usual + 2, `off by ${worst(ex, plain.map((c) => half(c)))}`)
// each has its own strength
await act('setLut', { ids: [clip], lut: 'Curvy', add: true, on: true, amount: 0.5 })
const mixed = plain.map((c) => half(curvy(c, 0.5)))
px = await untilLut(mixed)
check('each LUT has its own strength', worst(px, mixed) <= 2 && on((await state()).clips[0])[0].amount === 0.5 && on((await state()).clips[0])[1].amount === undefined, `off by ${worst(px, mixed)}`)
ex = await exported()
check('in the export too', worst(ex, mixed) <= usual + 3, `off by ${worst(ex, mixed)}`)
check('a strength without saying which of two LUTs asks which', /has 2 LUTs \(Curvy, Half red\): say which one/.test(await failsWith('setLut', { ids: [clip], amount: 0.3 })))
r = await act('setLut', { ids: [clip], lut: 'Curvy', remove: true })
check('remove: true takes one off and leaves the other', r.luts.map((l) => l.lut).join() === 'Half red')
r = await act('getLuts', { id: clip })
check('getLuts tells what is on a clip', JSON.stringify(r.luts) === JSON.stringify([{ lut: 'Half red', amount: 1, on: true }]), JSON.stringify(r))
await act('setLut', { ids: [clip], lut: 'Curvy', add: true })
r = await act('setLut', { ids: [clip], lut: 'Wide range' })
check('a LUT named without "add" becomes the only one', r.luts.map((l) => l.lut).join() === 'Wide range')
await act('setLut', { ids: [clip], lut: null })
check('lut: null takes them all off', (await state()).clips[0].color === undefined)

// ================= a LUT that is not on this computer =================
await act('setLut', { ids: [clip], lut: 'Half red' })
await untilLut(plain.map((c) => half(c)))
await act('removeLut', { name: 'Half red' })
lib = await act('listLuts')
check('taking a LUT out of the library: the project still asks for it, and the list says it is missing', !lib.luts.some((l) => l.name === 'Half red') && lib.missing.join() === 'Half red', JSON.stringify(lib.missing))
px = await untilLut(plain)
check('the clip shows without it', worst(px, plain) <= 1)
await sleep(300)
const banner = await evaluate(`document.querySelector('.lut-banner')?.textContent || ''`)
check('a line at the top says which LUT is missing and offers to add the file', /“Half red” is used in this project but not on this computer/.test(banner) && /Add the LUT file/.test(banner), banner)
const refused = await failsWith('exportTo', { path: `${dir}/refused.mp4` })
check('an export is refused rather than made without the look, and says what to do', /The LUT "Half red" is used by 1 clip.*not on this computer.*Add the \.cube file again/.test(refused) && !fs.existsSync(`${dir}/refused.mp4`), refused.slice(0, 140))
await act('addLut', { path: halfFile })
px = await untilLut(plain.map((c) => half(c)))
check('adding the file again brings the look back, with nothing else to do', worst(px, plain.map((c) => half(c))) <= 1 && !(await evaluate(`!!document.querySelector('.lut-banner')`)))

// ================= a project from before a clip could carry several LUTs =================
// (one LUT used to be written as color.lut and color.lutAmount: such a project must still open)
await act('setLut', { ids: [clip], lut: null })
const oldFile = `${dir}/Old way.vedit`
await act('saveTo', oldFile)
await act('newProject')
const old = JSON.parse(fs.readFileSync(oldFile, 'utf8'))
old.clips.find((c) => c.id === clip).color = { brightness: 1, contrast: 1, saturation: 1, lut: 'Half red', lutAmount: 0.5 }
fs.writeFileSync(oldFile, JSON.stringify(old, null, 2) + '\n')
await act('open', oldFile)
r = await act('getLuts', { id: clip })
check('a LUT written the first way is still read', JSON.stringify(r.luts) === JSON.stringify([{ lut: 'Half red', amount: 0.5, on: true }]), JSON.stringify(r.luts))
px = await untilLut(plain.map((c) => half(c, 0.5)))
check('and still shows', worst(px, plain.map((c) => half(c, 0.5))) <= 1, `off by ${worst(px, plain.map((c) => half(c, 0.5)))}`)
await act('setLut', { ids: [clip], lut: 'Half red', add: true, amount: 0.8 })
p = await state()
check('changing it writes it the new way', on(p.clips[0]).length === 1 && on(p.clips[0])[0].amount === 0.8 && p.clips[0].color.lut === undefined && p.clips[0].color.lutAmount === undefined, JSON.stringify(p.clips[0].color))

// ================= a project that is packaged brings its LUTs along =================
await act('setLut', { ids: [clip], lut: 'Curvy' })
const projectFile = `${dir}/Looks.vedit`
await act('saveTo', projectFile)
const pack = await act('packageTo', { dest: `${dir}/usb` })
check('Package Project copies the LUT the project uses next to the project', fs.existsSync(path.join(pack.folder, 'LUTs', 'Curvy.cube')) && !fs.existsSync(path.join(pack.folder, 'LUTs', 'Half red.cube')), fs.readdirSync(path.join(pack.folder, 'LUTs')).join())
await act('removeLut', { name: 'Curvy' }) // (as on another computer, whose library does not have it)
await act('open', pack.projectFile)
lib = await act('listLuts')
check('opened from the package, the LUT is found there', lib.missing.length === 0 && /next to this project/.test(lib.luts.find((l) => l.name === 'Curvy')?.where || ''), JSON.stringify(lib.luts))
px = await untilLut(plain.map((c) => curvy(c)))
check('and the picture has its look', worst(px, plain.map((c) => curvy(c))) <= 1, `off by ${worst(px, plain.map((c) => curvy(c)))}`)
check('a LUT that came with a project cannot be taken out of the library (it is not in it)', /belongs to this project/.test(await failsWith('removeLut', { name: 'Curvy' })))

// ================= footage with more than 8 bits a color =================
const deep = `${OUT}/deep.mp4`
if (!fs.existsSync(deep)) {
  const made = spawnSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE}:r=30:d=1,format=gbrp10le,geq=r='X*4':g='Y*4':b='(X+Y)*2'`, '-pix_fmt', 'yuv420p10le', '-c:v', 'libx265', '-x265-params', 'log-level=error:lossless=1', deep], { encoding: 'utf8' })
  if (made.status !== 0) console.log('(could not make 10-bit test footage: ' + (made.stderr || '').slice(0, 120) + ')')
}
if (fs.existsSync(deep)) {
  await act('newProject')
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  await act('importPaths', { paths: [deep] })
  p = await state()
  await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 1, at: 0 })
  await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
  const deepClip = (await state()).clips.find((c) => c.trackId === 'V1').id
  const before = await exported(0.5)
  await act('setLut', { ids: [deepClip], lut: 'Half red' })
  const after = await exported(0.5)
  // (4:2:0 video: colours are not exact to the pixel, so this looks at the middle of the picture)
  const mid = POINTS.findIndex(([x, y]) => x === 128 && y === 128)
  check('10-bit footage exports with its LUT (applied before the colours are cut down to 8 bits)', Math.abs(after[mid][0] - before[mid][0] / 2) <= 4 && Math.abs(after[mid][1] - before[mid][1]) <= 4, `red ${before[mid][0]} -> ${after[mid][0]}, green ${before[mid][1]} -> ${after[mid][1]}`)
}

// ================= in the window =================
await act('newProject')
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await act('importPaths', { paths: [grad] })
p = await state()
await act('insertFromSource', { mediaId: p.media[0].id, in: 0, out: 2, at: 0 })
const c2 = (await state()).clips.find((c) => c.trackId === 'V1').id
await act('select', [c2])
await act('seek', 0.5)
const tabs = await evaluate(`[...document.querySelectorAll('.side .tabs button')].map((b) => b.textContent.trim().replace(/ \(\d+\)$/, ''))`)
check('there is a LUTs tab between Clip and Captions', tabs.indexOf('LUTs') === tabs.indexOf('Clip') + 1 && tabs.indexOf('Captions') === tabs.indexOf('LUTs') + 1, tabs.join(' | '))
const openTab = (name) => evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click(), 1)`)
await openTab('LUTs')
await sleep(300)
const files = () => evaluate(`[...document.querySelectorAll('.lut-panel .lut-file')].map((e) => ({ name: e.dataset.lut, on: e.classList.contains('on') }))`)
const onClip = () => evaluate(`[...document.querySelectorAll('.lut-panel .lut-on')].map((e) => ({ name: e.dataset.lut, ticked: e.querySelector('input[type=checkbox]').checked, strength: e.querySelector('label.slider')?.textContent || '' }))`)
const clickFile = (name) => evaluate(`(document.querySelector('.lut-panel .lut-file[data-lut=${JSON.stringify(name)}]').click(), 1)`)
let fl = await files()
check('it lists every LUT file there is, with a button to add more', fl.map((f) => f.name).join() === 'Half red,Half red 2,Wide range' && /Add LUT files/.test(await evaluate(`document.querySelector('.lut-panel .lut-add')?.textContent || ''`)), fl.map((f) => f.name).join(', '))
check('with a clip selected that has no LUT, it says so', /No LUT on .* yet/.test(await evaluate(`document.querySelector('.lut-panel .lut-none')?.textContent || ''`)))
await clickFile('Half red')
await sleep(250)
let oc = await onClip()
check('clicking a file puts it on the selected clip', on((await state()).clips[0]).map((l) => l.name).join() === 'Half red' && oc.length === 1 && oc[0].ticked && (await files()).find((f) => f.name === 'Half red').on, JSON.stringify(oc))
check('with its own strength slider, at 100%', /Strength.*100%/.test(oc[0].strength), oc[0].strength)
await clickFile('Wide range')
await sleep(250)
oc = await onClip()
check('another file is added after it: a clip can carry several', oc.map((l) => l.name).join() === 'Half red,Wide range' && /from top to bottom/.test(await evaluate(`document.querySelector('.lut-panel').textContent`)), oc.map((l) => l.name).join(', '))
await shot('luts-tab')
// the tick: switch one off to compare
await evaluate(`(document.querySelector('.lut-panel .lut-on[data-lut="Half red"] input[type=checkbox]').click(), 1)`)
await sleep(250)
px = await untilLut(plain.map(wide))
check('unticking one switches it off: it stays in the list and the picture skips it', on((await state()).clips[0])[0].off === true && (await onClip())[0].ticked === false && worst(px, plain.map(wide)) <= 1, `off by ${worst(px, plain.map(wide))}`)
await evaluate(`(document.querySelector('.lut-panel .lut-on[data-lut="Half red"] input[type=checkbox]').click(), 1)`)
await sleep(250)
const both2 = plain.map((c) => wide(half(c)))
px = await untilLut(both2)
check('ticking it again brings it back', !on((await state()).clips[0])[0].off && worst(px, both2) <= 2, `off by ${worst(px, both2)}`)
// the arrows change the order
await evaluate(`([...document.querySelectorAll('.lut-panel .lut-on[data-lut="Half red"] button')].find((b) => b.textContent.trim() === '▼').click(), 1)`)
await sleep(250)
check('the arrows change the order they are applied in', on((await state()).clips[0]).map((l) => l.name).join() === 'Wide range,Half red')
await evaluate(`([...document.querySelectorAll('.lut-panel .lut-on[data-lut="Half red"] button')].find((b) => b.textContent.trim() === '×').click(), 1)`)
await sleep(250)
check('× takes one off the clip (the file stays in the list)', on((await state()).clips[0]).map((l) => l.name).join() === 'Wide range' && (await files()).some((f) => f.name === 'Half red' && !f.on))
await clickFile('Wide range')
await sleep(250)
check('clicking a file that is on the clip takes it off again', (await state()).clips[0].color === undefined && (await onClip()).length === 0)
await act('undo')
check('each of these is one undo step', on((await state()).clips[0]).map((l) => l.name).join() === 'Wide range')
await act('redo')
// nothing selected
await act('select', [])
await sleep(250)
check('with no clip selected the tab says to click one', /Click a video clip, a picture or an adjustment layer/.test(await evaluate(`document.querySelector('.lut-panel .lut-none')?.textContent || ''`)))
await clickFile('Half red')
await sleep(200)
check('and clicking a file then changes nothing, but says why', (await state()).clips[0].color === undefined && /Click a video clip.*first/.test(await evaluate(`document.querySelector('.statusbar span').textContent`)))
// the Clip tab points to it
await act('select', [c2])
await act('setLut', { ids: [c2], lut: 'Half red' })
await openTab('Clip')
await sleep(300)
await evaluate(`(document.querySelector('.lut-open')?.scrollIntoView({ block: 'center' }), 1)`)
const pointer = await evaluate(`document.querySelector('.lut-open')?.textContent || ''`)
check('the Clip tab says which LUTs the clip has, in a button that opens the LUTs tab', /LUT files on this clip: Half red/.test(pointer), pointer)
await evaluate(`(document.querySelector('.lut-open').click(), 1)`)
await sleep(250)
check('which it does', (await evaluate(`[...document.querySelectorAll('.side .tabs button')].find((b) => b.classList.contains('on'))?.textContent.trim()`)) === 'LUTs')
await act('setLut', { ids: [c2], lut: null })
await openTab('Media')

for (const l of (await act('listLuts')).luts.filter((x) => /editor/.test(x.where))) await act('removeLut', { name: l.name })
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
