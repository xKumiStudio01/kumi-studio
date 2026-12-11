// The color wheels (Clip tab -> Color): Shadows, Midtones, Highlights.
// A wheel pushes a color into one part of the picture: the dark parts, the middle, or the bright
// parts. This is what film looks are made of, and what "match this film still" needs.
//   1. the picture: each wheel colors its own part, by the numbers in shared/fx.ts
//   2. the export gives the same picture as the preview
//   3. setClipColor {color: {wheels}}: names or degrees, one wheel at a time, plain errors
//   4. a look with wheels saved as a LUT gives the same picture (shared/bake.ts)
//   5. on an adjustment layer; saved with the project
//   6. the wheels themselves: press, drag, Shift, the rim, double-click, one undo step each
// TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'wheels']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/wheels`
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
const state = async () => (await get('/state')).project
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
const tab = async (name) => {
  await evaluate(`(() => { const b = [...document.querySelectorAll('.side .tabs button')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(name)})); b && b.click(); return 1 })()`)
  await sleep(200)
}
const text = (sel) => evaluate(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? null)`)

// ---------- the picture: red runs left to right, green top to bottom, blue is their average ----------
// (so the diagonal from top left to bottom right is a grey ramp from black to white)
const SIZE = 256
const grad = `${OUT}/gradient.png`
if (!fs.existsSync(grad)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${SIZE}x${SIZE},format=rgb24,geq=r='X':g='Y':b='(X+Y)/2'`, '-frames:v', '1', grad])
const AT = [20, 70, 128, 180, 235]
const POINTS = AT.flatMap((x) => AT.map((y) => [x, y]))
const GREYS = [[0, 0], [20, 20], [128, 128], [235, 235], [255, 255]] // black, dark, middle, bright, white
const [BLACK, DARK, MID, BRIGHT, WHITE] = [0, 1, 2, 3, 4]
const CV = '.viewer.program .viewer-stage canvas'
const pixels = async (t, points) => {
  await evaluate(`window.__vedit.frame(${t}, 64).then(() => 1)`)
  return evaluate(`(() => { const cv = document.querySelector('${CV}'); const c = cv.getContext('2d'); return ${JSON.stringify(points)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]) })()`)
}
const worst = (got, want) => Math.max(...got.flatMap((q, i) => q.map((val, k) => Math.abs(val - want[i][k]))))
const mean = (got, want) => got.flatMap((q, i) => q.map((val, k) => Math.abs(val - want[i][k]))).reduce((a, b) => a + b, 0) / (got.length * 3)
// the picture once it stands still (and, when asked, differs from an earlier one)
const settled = async (t, points, differsFrom) => {
  let last = null
  for (let i = 0; i < 30; i++) {
    const px = await pixels(t, points)
    if (last && worst(px, last) === 0 && (!differsFrom || worst(px, differsFrom) > 2)) return px
    last = px
    await sleep(120)
  }
  return last
}

// ---------- the numbers, as shared/fx.ts has them ----------
const STRENGTH = { shadows: 0.15, mids: 0.5, highlights: 0.25 }
const push = (w) => {
  if (!w) return [0, 0, 0]
  const h = (w.hue * Math.PI) / 180
  const third = (2 * Math.PI) / 3
  return [w.amount * Math.cos(h), w.amount * Math.cos(h - third), w.amount * Math.cos(h - 2 * third)]
}
const wanted = (rgb, wheels) =>
  rgb.map((v, i) => {
    const lift = STRENGTH.shadows * push(wheels.shadows)[i]
    const gain = 1 + STRENGTH.highlights * push(wheels.highlights)[i]
    const exponent = Math.pow(2, -STRENGTH.mids * push(wheels.mids)[i])
    return Math.round(255 * Math.max(0, Math.min(1, lift + (1 - lift) * Math.pow(Math.min(1, (gain * v) / 255), exponent))))
  })
// where a wheel's dot sits (pixels from the middle, y down), and back: red is at 105 degrees
const spotOf = (w, reach) => {
  const a = ((105 + w.hue) * Math.PI) / 180
  return { x: w.amount * reach * Math.cos(a), y: -w.amount * reach * Math.sin(a) }
}
const wheelAt = (x, y, reach) => ({ hue: ((((Math.atan2(-y, x) * 180) / Math.PI - 105) % 360) + 360) % 360, amount: Math.min(1, Math.hypot(x, y) / reach) })
const hueGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180)

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
for (const l of (await act('listLuts')).luts) if (/^Wheels /.test(l.name)) await act('removeLut', { name: l.name })

await act('newProject')
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
await act('importPaths', { paths: [grad] })
let p = await state()
const media = p.media[0].id
for (const at of [0, 2, 4]) await act('insertFromSource', { mediaId: media, in: 0, out: 2, at })
await act('setSettings', { width: SIZE, height: SIZE, fps: 30 })
p = await state()
const [one, two, three] = p.clips.filter((c) => c.trackId === 'V1').sort((a, b) => a.start - b.start).map((c) => c.id)
const clip = async (id) => (await state()).clips.find((c) => c.id === id)
const plain = await settled(0.5, POINTS)
const plainGrey = await settled(0.5, GREYS)
check('(the test picture is a grey ramp along its diagonal)', plainGrey[BLACK].every((v) => v <= 1) && plainGrey[WHITE].every((v) => v >= 254) && Math.abs(plainGrey[MID][0] - 128) <= 2 && Math.abs(plainGrey[MID][2] - 128) <= 2, JSON.stringify(plainGrey))

// =====================================================================================
// 1. the picture: each wheel colors its own part
// =====================================================================================
const TEAL = { hue: 180, amount: 0.6 }
const ORANGE = { hue: 30, amount: 0.6 }
let r = await act('setClipColor', { ids: [one], color: { wheels: { shadows: TEAL } } })
check('setClipColor takes a wheel and says it back in words', r.color.wheels.shadows.hue === 180 && r.color.wheels.shadows.amount === 0.6 && r.wheels === 'shadows: Teal 60%', JSON.stringify(r))
let px = await settled(0.5, POINTS, plain)
let want = plain.map((q) => wanted(q, { shadows: TEAL }))
check('SHADOWS wheel: the preview is what the numbers say', worst(px, want) <= 3, `worst ${worst(px, want)} steps, on average ${mean(px, want).toFixed(2)}`)
let grey = await settled(0.5, GREYS)
check('teal shadows: the dark grey turns teal (less red, more green and blue)', grey[DARK][0] < plainGrey[DARK][0] - 8 && grey[DARK][1] > plainGrey[DARK][1] + 4 && grey[DARK][2] > plainGrey[DARK][2] + 4, `${plainGrey[DARK]} -> ${grey[DARK]}`)
check('black itself takes the color: it is no longer neutral', grey[BLACK][1] > grey[BLACK][0] + 8 && grey[BLACK][2] > grey[BLACK][0] + 8, `${grey[BLACK]}`)
check('the bright grey hardly moves, and white stays white', worst([grey[BRIGHT]], [plainGrey[BRIGHT]]) <= 3 && grey[WHITE].every((v) => v >= 254), `${plainGrey[BRIGHT]} -> ${grey[BRIGHT]}, white ${grey[WHITE]}`)

await act('setClipColor', { ids: [one], color: { wheels: { shadows: null, highlights: ORANGE } } })
px = await settled(0.5, POINTS, px)
want = plain.map((q) => wanted(q, { highlights: ORANGE }))
check('HIGHLIGHTS wheel: the preview is what the numbers say', worst(px, want) <= 3, `worst ${worst(px, want)} steps, on average ${mean(px, want).toFixed(2)}`)
grey = await settled(0.5, GREYS)
check('orange highlights: the bright grey turns warm (more red, less blue)', grey[BRIGHT][0] > plainGrey[BRIGHT][0] + 8 && grey[BRIGHT][2] < plainGrey[BRIGHT][2] - 8, `${plainGrey[BRIGHT]} -> ${grey[BRIGHT]}`)
check('the dark grey hardly moves, and black stays black', worst([grey[DARK]], [plainGrey[DARK]]) <= 3 && grey[BLACK].every((v) => v <= 1), `${plainGrey[DARK]} -> ${grey[DARK]}, black ${grey[BLACK]}`)
{
  // a wheel gives to one color what it takes from the others: the middle grey keeps its level
  const sum = (q) => q[0] + q[1] + q[2]
  check('a wheel tints without making the part brighter or darker', Math.abs(sum(grey[MID]) - sum(plainGrey[MID])) <= 4, `${sum(plainGrey[MID])} -> ${sum(grey[MID])}`)
}

const GREEN = { hue: 120, amount: 0.7 }
await act('setClipColor', { ids: [one], color: { wheels: { highlights: null, mids: GREEN } } })
px = await settled(0.5, POINTS, px)
want = plain.map((q) => wanted(q, { mids: GREEN }))
check('MIDTONES wheel: the preview is what the numbers say', worst(px, want) <= 3, `worst ${worst(px, want)} steps, on average ${mean(px, want).toFixed(2)}`)
grey = await settled(0.5, GREYS)
check('green midtones: the middle grey turns green', grey[MID][1] > grey[MID][0] + 10 && grey[MID][1] > grey[MID][2] + 10, `${plainGrey[MID]} -> ${grey[MID]}`)
check('pure black and pure white stay where they are', grey[BLACK].every((v) => v <= 1) && grey[WHITE].every((v) => v >= 254), `black ${grey[BLACK]}, white ${grey[WHITE]}`)

// the film look: all three at once, on top of sliders
const LOOK = { shadows: { hue: 190, amount: 0.5 }, mids: { hue: 40, amount: 0.15 }, highlights: { hue: 35, amount: 0.45 } }
await act('setClipColor', { ids: [one], color: { wheels: { shadows: LOOK.shadows, mids: LOOK.mids, highlights: LOOK.highlights } } })
px = await settled(0.5, POINTS, px)
want = plain.map((q) => wanted(q, LOOK))
check('three wheels together: the preview is what the numbers say', worst(px, want) <= 3, `worst ${worst(px, want)} steps, on average ${mean(px, want).toFixed(2)}`)
check('(the look under test changes the picture clearly)', worst(px, plain) > 20, `by up to ${worst(px, plain)} steps`)

// =====================================================================================
// 2. the export gives the same picture
// =====================================================================================
const dir = `${OUT}/run-${Date.now()}`
fs.mkdirSync(dir, { recursive: true })
const SLIDERS = { contrast: 1.15, saturation: 1.2, exposure: 0.2, blacks: 0.03, gamma: 1.1, temperature: 0.1 }
await act('setClipColor', { ids: [two], color: { ...SLIDERS, wheels: LOOK } })
const wheelsOnly = px
const graded = await settled(2.5, POINTS, plain)
const exportFrames = async (name, times) => {
  const ex = await act('exportTo', { path: `${dir}/${name}.mov`, preset: 'Master', loudness: null })
  return times.map((t) => {
    const raw = spawnSync(FFMPEG, ['-v', 'error', '-i', ex.outputPath, '-vf', `select='eq(n,${Math.round(t * 30)})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
    return POINTS.map(([x, y]) => [...raw.subarray((y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3)])
  })
}
{
  const [a, b, c] = await exportFrames('wheels', [0.5, 2.5, 4.5])
  check('EXPORT: wheels alone come out as in the preview', worst(a, wheelsOnly) <= 4, `worst ${worst(a, wheelsOnly)} steps, on average ${mean(a, wheelsOnly).toFixed(2)}`)
  check('EXPORT: wheels with sliders come out as in the preview', worst(b, graded) <= 8 && mean(b, graded) <= 2, `worst ${worst(b, graded)} steps, on average ${mean(b, graded).toFixed(2)}`)
  check('(a clip without color is left alone by the export)', worst(c, plain) <= 6, `worst ${worst(c, plain)}`)
}

// =====================================================================================
// 3. setClipColor: how an AI (or anyone) writes a wheel
// =====================================================================================
await act('setClipColor', { ids: [three], color: { wheels: { shadows: { hue: 'teal', amount: 0.4 } } } })
let c3 = await clip(three)
check('a hue can be a name: "teal" is 180', c3.color.wheels.shadows.hue === 180 && c3.color.wheels.shadows.amount === 0.4, JSON.stringify(c3.color))
r = await act('setClipColor', { ids: [three], color: { wheels: { highlights: { hue: 'Sky Blue', amount: 25 } } } })
c3 = await clip(three)
check('a second wheel leaves the first alone; an amount above 1 is read as a percent', c3.color.wheels.shadows.hue === 180 && c3.color.wheels.highlights.hue === 210 && c3.color.wheels.highlights.amount === 0.25 && r.wheels === 'shadows: Teal 40%, highlights: Sky blue 25%', r.wheels)
await act('setClipColor', { ids: [three], color: { wheels: { midtones: 'orange' } } })
c3 = await clip(three)
check('"midtones" is the mids wheel, and a bare color gets a gentle 30%', c3.color.wheels.mids.hue === 30 && c3.color.wheels.mids.amount === 0.3 && !!c3.color.wheels.shadows && !!c3.color.wheels.highlights, JSON.stringify(c3.color.wheels))
await act('setClipColor', { ids: [three], color: { wheels: { shadows: { amount: 0.2 } } } })
c3 = await clip(three)
check('an amount alone keeps the hue the wheel had', c3.color.wheels.shadows.hue === 180 && c3.color.wheels.shadows.amount === 0.2)
await act('setClipColor', { ids: [three], color: { wheels: { shadows: { hue: 400 } } } })
c3 = await clip(three)
check('degrees wrap around the circle (400 is 40), keeping the amount', c3.color.wheels.shadows.hue === 40 && c3.color.wheels.shadows.amount === 0.2, JSON.stringify(c3.color.wheels.shadows))
await act('setClipColor', { ids: [three], color: { contrast: 1.2 } })
c3 = await clip(three)
check('a slider leaves the wheels where they are', c3.color.contrast === 1.2 && Object.keys(c3.color.wheels).length === 3)
await act('setClipColor', { ids: [three], color: { wheels: { mids: { amount: 0 }, highlights: null } } })
c3 = await clip(three)
check('amount 0 or null takes one wheel off', Object.keys(c3.color.wheels).join() === 'shadows', JSON.stringify(c3.color.wheels))
await act('undo')
c3 = await clip(three)
check('one undo brings them back', Object.keys(c3.color.wheels).length === 3)
await act('setClipColor', { ids: [three], look: 'Punchy' })
c3 = await clip(three)
check('a named look starts without wheels', c3.color.wheels === undefined && c3.color.saturation === 1.3, JSON.stringify(c3.color))
await act('setClipColor', { ids: [three], look: 'None', color: { wheels: { shadows: { hue: 'blue', amount: 0.3 } } } })
await act('setClipColor', { ids: [three], color: { wheels: null } })
c3 = await clip(three)
check('wheels: null takes them all off, and a clip with nothing left has no color settings at all', c3.color === undefined, JSON.stringify(c3.color))
let err = await failsWith('setClipColor', { ids: [three], color: { wheels: { middleish: { hue: 'red', amount: 0.2 } } } })
check('a wheel that does not exist is refused, naming the three there are', /no color wheel called "middleish".*shadows, mids, highlights/.test(err), err)
err = await failsWith('setClipColor', { ids: [three], color: { wheels: { shadows: { hue: 'chartreuse-ish', amount: 0.2 } } } })
check('a hue it does not know is refused, listing the names it does', /is not a hue.*Teal.*Magenta/.test(err), err)
err = await failsWith('setClipColor', { ids: [three], color: { wheels: { shadows: { amount: 0.2 } } } })
check('a new wheel with no hue says it needs one', /shadows wheel needs a hue/.test(err), err)
err = await failsWith('setClipColor', { ids: [three], color: { wheels: { shadows: { hue: 'red', amount: -0.3 } } } })
check('a negative amount is refused, pointing at the opposite color', /0 \(off\) to 1.*across the circle/.test(err), err)
check('(nothing of the refused calls stuck)', (await clip(three)).color === undefined)
// opposite colors pull opposite ways
await act('setClipColor', { ids: [three], color: { wheels: { highlights: { hue: 'red', amount: 0.5 } } } })
const red = await settled(4.5, GREYS, plainGrey)
await act('setClipColor', { ids: [three], color: { wheels: { highlights: { hue: 'teal', amount: 0.5 } } } })
const teal = await settled(4.5, GREYS, red)
check('red and teal are across the circle from each other: they pull the bright grey opposite ways', red[BRIGHT][0] > plainGrey[BRIGHT][0] + 5 && teal[BRIGHT][0] < plainGrey[BRIGHT][0] - 5 && red[BRIGHT][1] < plainGrey[BRIGHT][1] && teal[BRIGHT][1] > plainGrey[BRIGHT][1], `red ${red[BRIGHT]}, teal ${teal[BRIGHT]}`)
await act('setClipColor', { ids: [three], color: null })

// =====================================================================================
// 4. a look with wheels, saved as a LUT
// =====================================================================================
const made = []
r = await act('saveGradeAsLut', { id: two, name: 'Wheels look' })
made.push(r.name)
check('saveGradeAsLut says the look holds the sliders and the wheels', r.holds.join() === 'the Color sliders and wheels', r.holds.join(' | '))
r = await act('saveGradeAsLut', { id: one, name: 'Wheels only' })
made.push(r.name)
check('a look of wheels alone says so, and can be saved', r.holds.join() === 'the color wheels', r.holds.join(' | '))
await act('setLut', { ids: [three], lut: 'Wheels look' })
let viaLut = await settled(4.5, POINTS, plain)
check('the saved LUT alone gives the picture of the sliders and wheels it was made from', worst(viaLut, graded) <= 6 && mean(viaLut, graded) <= 1.5, `worst ${worst(viaLut, graded)} steps, on average ${mean(viaLut, graded).toFixed(2)}`)
await act('setLut', { ids: [three], lut: 'Wheels only' })
viaLut = await settled(4.5, POINTS, viaLut)
check('and so does the LUT made from wheels alone', worst(viaLut, wheelsOnly) <= 5 && mean(viaLut, wheelsOnly) <= 1.2, `worst ${worst(viaLut, wheelsOnly)} steps, on average ${mean(viaLut, wheelsOnly).toFixed(2)}`)
await act('setLut', { ids: [three], lut: null })

// =====================================================================================
// 5. on an adjustment layer; saved with the project
// =====================================================================================
const layer = await act('addAdjustment', { time: 4, duration: 2, color: { wheels: LOOK } })
const under = await settled(4.5, POINTS, plain)
check('an adjustment layer with wheels colors the clip under it just as wheels on the clip do', worst(under, wheelsOnly) <= 3, `worst ${worst(under, wheelsOnly)} steps`)
const file = `${dir}/wheels.vedit`
const before = JSON.stringify((await state()).clips.map((c) => c.color || null))
await act('saveTo', file)
await act('newProject')
await act('open', file)
check('the wheels are saved with the project', JSON.stringify((await state()).clips.map((c) => c.color || null)) === before && JSON.parse(fs.readFileSync(file, 'utf8')).clips.some((c) => c.color?.wheels?.shadows?.hue === 190))
await act('select', [layer])
await act('delete')

// =====================================================================================
// 6. the wheels themselves
// =====================================================================================
await act('setClipColor', { ids: [three], color: null })
await act('select', [three])
await tab('Clip')
await evaluate(`(document.querySelector('.wheels')?.scrollIntoView({ block: 'center' }), 1)`)
await sleep(250)
const ui = () =>
  evaluate(`(() => [...document.querySelectorAll('.wheel-box')].map((b) => { const w = b.querySelector('.wheel'); const d = b.querySelector('.wheel-dot'); const r = w.getBoundingClientRect(); const q = d.getBoundingClientRect(); return { range: b.dataset.wheel, name: b.querySelector('.wheel-name').textContent, val: b.querySelector('.wheel-val').textContent, on: b.classList.contains('on'), cx: r.left + r.width / 2, cy: r.top + r.height / 2, reach: Number(w.dataset.reach), dx: q.left + q.width / 2 - (r.left + r.width / 2), dy: q.top + q.height / 2 - (r.top + r.height / 2), hint: w.title } }))()`)
let w = await ui()
check('the Color section shows three wheels: Shadows, Midtones, Highlights, all off', w.length === 3 && w.map((x) => x.name).join() === 'Shadows,Midtones,Highlights' && w.every((x) => x.val === 'off' && !x.on && Math.hypot(x.dx, x.dy) < 1), JSON.stringify(w.map((x) => [x.name, x.val])))
check('each says in plain words what it colors, and how to use it', /dark parts/.test(w[0].hint) && /middle/.test(w[1].hint) && /bright parts/.test(w[2].hint) && w.every((x) => /Double-click to take the color off/.test(x.hint)))
const [sh, , hi] = w
const wheelsNow = async () => (await clip(three)).color?.wheels || {}
const mouse = (type, x, y, extra = {}) => ({ type, x: Math.round(x), y: Math.round(y), ...(type === 'mouseMove' ? {} : { button: 'left', clickCount: 1 }), ...extra })
// (a real mouse says "the button is held" with every move of a drag; without it the browser lets go of the wheel)
const held = { modifiers: ['leftButtonDown'] }
const heldFine = { modifiers: ['shift', 'leftButtonDown'] }
// (moves reach the page with the next frame it draws: wait for what they should do, not a fixed time)
const until = async (fn, ms = 2500) => {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v || Date.now() > end) return v
    await sleep(60)
  }
}

// press: the dot comes to the mouse
const A = { x: 14, y: 16 } // pixels from the middle of the wheel
await input([mouse('mouseMove', sh.cx + A.x, sh.cy + A.y), mouse('mouseDown', sh.cx + A.x, sh.cy + A.y), { wait: 80 }, mouse('mouseUp', sh.cx + A.x, sh.cy + A.y), { wait: 600 }])
let now = await wheelsNow()
let exp = wheelAt(A.x, A.y, sh.reach)
check('a press in the Shadows wheel puts its color there: the direction is the hue, the distance the strength', !!now.shadows && hueGap(now.shadows.hue, exp.hue) <= 4 && Math.abs(now.shadows.amount - exp.amount) <= 0.04 && !now.mids && !now.highlights, `${JSON.stringify(now)} (expected about ${Math.round(exp.hue)} at ${exp.amount.toFixed(2)})`)
w = await ui()
check('the dot sits where the press was, and the line under the wheel says it in words', Math.hypot(w[0].dx - A.x, w[0].dy - A.y) <= 2 && w[0].on && /^[A-Z][a-z ]+ \d+%$/.test(w[0].val), `dot ${w[0].dx.toFixed(1)}, ${w[0].dy.toFixed(1)} / "${w[0].val}"`)
const afterPress = JSON.stringify(now)

// drag: the dot follows, live, and it is one undo step
const B = { x: -20, y: -6 }
await input([mouse('mouseMove', hi.cx + 6, hi.cy + 6), mouse('mouseDown', hi.cx + 6, hi.cy + 6), { wait: 60 }, mouse('mouseMove', hi.cx - 6, hi.cy, held), { wait: 60 }])
const during = (await until(async () => { const n = await wheelsNow(); return n.highlights && hueGap(n.highlights.hue, wheelAt(-6, 0, hi.reach).hue) <= 6 ? n : null })) || (await wheelsNow())
await input([mouse('mouseMove', hi.cx + B.x, hi.cy + B.y, held), { wait: 60 }, mouse('mouseUp', hi.cx + B.x, hi.cy + B.y), { wait: 600 }])
now = await wheelsNow()
exp = wheelAt(B.x, B.y, hi.reach)
check('a drag in the Highlights wheel follows the mouse while it is held', !!during.highlights && hueGap(during.highlights.hue, wheelAt(-6, 0, hi.reach).hue) <= 6, JSON.stringify(during.highlights))
check('and ends where the mouse was let go', !!now.highlights && hueGap(now.highlights.hue, exp.hue) <= 4 && Math.abs(now.highlights.amount - exp.amount) <= 0.04 && JSON.stringify({ shadows: now.shadows }) === afterPress, JSON.stringify(now.highlights))
const pxUi = await settled(4.5, GREYS, plainGrey)
check('the picture shows it', worst(pxUi, plainGrey) > 5, `by up to ${worst(pxUi, plainGrey)} steps`)
await shot('wheels')
await act('undo')
check('the whole drag is ONE undo step', JSON.stringify(await wheelsNow()) === afterPress, JSON.stringify(await wheelsNow()))
await act('redo')
const afterDrag = JSON.stringify(await wheelsNow())

// Shift: fine steps from where the dot is
w = await ui()
const from = { x: w[2].dx, y: w[2].dy }
await input([mouse('mouseMove', hi.cx + 20, hi.cy + 20, { modifiers: ['shift'] }), mouse('mouseDown', hi.cx + 20, hi.cy + 20, { modifiers: ['shift'] }), { wait: 60 }, mouse('mouseMove', hi.cx + 20, hi.cy + 45, heldFine), { wait: 60 }, mouse('mouseUp', hi.cx + 20, hi.cy + 45, { modifiers: ['shift'] }), { wait: 600 }])
w = await ui()
check('with Shift the dot stays where it is and moves a fifth as far as the mouse', Math.abs(w[2].dx - from.x) <= 1.5 && Math.abs(w[2].dy - (from.y + 5)) <= 1.5, `from ${from.x.toFixed(1)}, ${from.y.toFixed(1)} to ${w[2].dx.toFixed(1)}, ${w[2].dy.toFixed(1)}`)

// the rim: as far as it goes
await input([mouse('mouseMove', hi.cx + 10, hi.cy), mouse('mouseDown', hi.cx + 10, hi.cy), { wait: 60 }, mouse('mouseMove', hi.cx + 200, hi.cy, held), { wait: 60 }])
now = (await until(async () => { const n = await wheelsNow(); return n.highlights?.amount === 1 ? n : null })) || (await wheelsNow())
w = await ui()
check('dragged past the rim the dot stops at the rim: 100%', now.highlights.amount === 1 && Math.abs(Math.hypot(w[2].dx, w[2].dy) - hi.reach) <= 1.5 && / 100%$/.test(w[2].val), `${JSON.stringify(now.highlights)} / "${w[2].val}"`)
await input([mouse('mouseMove', hi.cx + 190, hi.cy, held), { wait: 60 }, mouse('mouseMove', hi.cx + 180, hi.cy, held), { wait: 60 }, mouse('mouseUp', hi.cx + 180, hi.cy), { wait: 600 }])
now = await wheelsNow()
check('and turns back as soon as the mouse does', now.highlights.amount < 1 && now.highlights.amount > 0.3, JSON.stringify(now.highlights))
const beforeDouble = JSON.stringify(now)

// double-click: that wheel off, in one undo step
const dbl = (x, y) => [mouse('mouseMove', x, y), mouse('mouseDown', x, y), mouse('mouseUp', x, y), { wait: 90 }, mouse('mouseDown', x, y, { clickCount: 2 }), mouse('mouseUp', x, y, { clickCount: 2 }), { wait: 700 }]
await input(dbl(hi.cx + 12, hi.cy - 9))
now = await wheelsNow()
w = await ui()
check('a double-click on a wheel takes its color off (the others stay)', !now.highlights && !!now.shadows && w[2].val === 'off' && Math.hypot(w[2].dx, w[2].dy) < 1, JSON.stringify(now))
await act('undo')
check('and that is ONE undo step: the wheel is back as it was before the double-click', JSON.stringify(await wheelsNow()) === beforeDouble, JSON.stringify(await wheelsNow()))
await act('redo')
// a double-click on a wheel that is off changes nothing, and leaves no empty undo step behind
await act('setClipColor', { ids: [three], color: { contrast: 1.3 } })
await input(dbl(w[1].cx + 10, w[1].cy + 10))
now = await wheelsNow()
check('a double-click on a wheel that is off leaves it off', !now.mids && !!now.shadows, JSON.stringify(now))
await act('undo')
check('and adds no undo step of its own (the next undo takes back the change before it)', (await clip(three)).color.contrast === 1, JSON.stringify((await clip(three)).color))

// the dot follows what an AI sets
await act('setClipColor', { ids: [three], color: { wheels: { shadows: { hue: 'teal', amount: 0.5 }, mids: null, highlights: { hue: 'orange', amount: 0.25 } } } })
await sleep(200)
w = await ui()
{
  const s = spotOf({ hue: 180, amount: 0.5 }, w[0].reach)
  const h = spotOf({ hue: 30, amount: 0.25 }, w[2].reach)
  check('wheels set by the AI show on the wheels: dots and words', Math.hypot(w[0].dx - s.x, w[0].dy - s.y) <= 1.5 && Math.hypot(w[2].dx - h.x, w[2].dy - h.y) <= 1.5 && w[0].val === 'Teal 50%' && w[1].val === 'off' && w[2].val === 'Orange 25%', w.map((x) => x.val).join(' | '))
  // (the wheel is painted like a vectorscope: teal is down and to the right of the middle, orange up and to the left)
  check('teal is down-right of the middle, orange up-left, as on a vectorscope', w[0].dx > 0 && w[0].dy > 0 && w[2].dx < 0 && w[2].dy < 0, `teal ${w[0].dx.toFixed(1)}, ${w[0].dy.toFixed(1)} / orange ${w[2].dx.toFixed(1)}, ${w[2].dy.toFixed(1)}`)
}
await shot('wheels-teal-orange')
check('the AI panel says what was set in words, not as code', await evaluate(`document.body.innerText.includes('teal 50% in the shadows') && document.body.innerText.includes('orange 25% in the highlights') && !document.body.innerText.includes('[object Object]')`))
const lookBtn = await evaluate(`(() => { const b = document.querySelector('.save-look'); return b ? { off: b.disabled } : null })()`)
check('a clip with only wheels can be saved as a LUT from the Clip tab', !!lookBtn && lookBtn.off === false)
await tab('LUTs')
const note = await text('.lut-save-note')
check('the LUTs tab says the look is made of the color wheels', /the color wheels/.test(note || ''), note)
await tab('Clip')
await evaluate(`(() => { const b = [...document.querySelectorAll('.side button')].find((x) => x.textContent.trim() === 'Reset color and effects'); b && b.click(); return 1 })()`)
await sleep(200)
check('"Reset color and effects" takes the wheels off too', (await clip(three)).color === undefined)

// tidy up
for (const name of [...new Set(made)]) {
  try { await act('removeLut', { name }) } catch { /* already gone */ }
}
await act('newProject')
console.log(fails ? `\n${fails} check(s) FAILED` : '\nall checks passed')
process.exit(fails ? 1 : 0)
