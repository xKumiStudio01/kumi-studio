// Folding the groups of settings in the side panels (Clip, Sound, Help ...): a click on a heading
// folds its group away and brings it back, Alt + click does every group of the panel, and what
// is folded is remembered on this computer, never in a project.
// TEST copy (port 3276).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'fold']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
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

const video = `${SCR}/fold/walk.mp4`
const sound = `${SCR}/fold/voice.wav`
if (!fs.existsSync(video)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', video])
if (!fs.existsSync(sound)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=3', '-c:a', 'pcm_s16le', sound])

// every heading of a panel: its words, whether it is folded, how many parts its group has and how many of them show
const groups = (panel) =>
  evaluate(`(() => {
    const p = document.querySelector('${panel}')
    if (!p) return null
    const shows = (e) => e.getClientRects().length > 0
    return [...p.querySelectorAll('.insp-section')].map((h) => {
      let parts = 0, showing = 0
      for (let el = h.nextElementSibling; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) { parts++; if (shows(el)) showing++ }
      return { name: h.textContent, key: h.dataset.fold || '', folded: h.classList.contains('folded'), canFold: h.classList.contains('can-fold'), parts, showing }
    })
  })()`)
const group = async (panel, name) => (await groups(panel)).find((g) => g.name === name)
// a real click on a heading (alt: with Alt held)
// (a heading stays at the top of the panel while its group is scrolled through, and the browser then
// counts it as "in view": it is put in its own place first, or the click would land on another heading)
const press = async (panel, name, alt = false) => {
  const at = await evaluate(`(() => { const h = [...document.querySelectorAll('${panel} .insp-section')].find((e) => e.textContent === ${JSON.stringify(name)}); if (!h) return null; h.style.position = 'static'; h.scrollIntoView({ block: 'center' }); h.style.position = ''; const r = h.getBoundingClientRect(); return { x: Math.round(r.x + 70), y: Math.round(r.y + r.height / 2) } })()`)
  if (!at) throw new Error(`no heading "${name}" in ${panel}`)
  const modifiers = alt ? ['alt'] : []
  await input([{ type: 'mouseMove', x: at.x, y: at.y, modifiers }, { type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1, modifiers }, { type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1, modifiers }, { wait: 250 }])
}
const tab = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '${text}'); if (b) b.click(); return !!b })()`)
const height = () => evaluate(`document.querySelector('.side .inspector').scrollHeight`)
const ready = async () => {
  for (let i = 0; i < 40; i++) {
    try { await get('/usage'); await act('foldSections', {}); return } catch { await sleep(500) }
  }
}
const setUp = async () => {
  await evaluate(`(window.confirm = () => true, 1)`)
  await act('newProject')
  await act('setSettings', { width: 640, height: 360, fps: 30 })
  await act('importPaths', { paths: [video], placeAt: 0 })
  await act('importPaths', { paths: [video], placeAt: 3 })
  await act('importPaths', { paths: [sound], placeAt: 0 })
  const p = await state()
  const pics = p.clips.filter((c) => p.tracks.find((t) => t.id === c.trackId)?.kind === 'video').sort((a, b) => a.start - b.start)
  const snd = p.clips.find((c) => p.tracks.find((t) => t.id === c.trackId)?.kind === 'audio')
  await act('select', [pics[0].id])
  await tab('Clip')
  await sleep(400)
  return { pics, snd }
}

await ready()
try {
  await act('foldSections', { all: false })
  let { pics, snd } = await setUp()

  // ================= the Clip tab =================
  let all = await groups('.side')
  check('the Clip tab has its groups of settings, each under a heading', all.length >= 7 && ['Fades', 'Speed', 'Place and size', 'Color', 'Mask'].every((n) => all.some((g) => g.name === n)), all.map((g) => g.name).join(' | '))
  check('every heading can fold its group, and nothing is folded to start with', all.every((g) => g.canFold && !g.folded && g.showing > 0), all.filter((g) => !g.canFold || g.folded || !g.showing).map((g) => g.name).join(' | '))
  const tall = await height()
  const before = JSON.stringify(await state())
  await shot('fold-open')

  await press('.side', 'Mask')
  let mask = await group('.side', 'Mask')
  check('a click on "Mask" folds its settings away', !!mask && mask.folded && mask.parts > 0 && mask.showing === 0, JSON.stringify(mask))
  check('the heading still reads "Mask" (the arrow is drawn, not written)', !!mask && mask.name === 'Mask' && (await evaluate(`getComputedStyle([...document.querySelectorAll('.side .insp-section')].find((e) => e.textContent === 'Mask'), '::before').content`)).includes('▸'))
  all = await groups('.side')
  check('the other groups are untouched', all.filter((g) => g.name !== 'Mask').every((g) => !g.folded && g.showing > 0))
  check('and the panel is shorter: less to scroll past', (await height()) < tall - 40, `${tall} -> ${await height()}`)
  check('folding is not part of the project (nothing to save, nothing to undo)', JSON.stringify(await state()) === before)

  // what the panel adds to a folded group later stays folded
  const partsFolded = mask.parts
  await act('setMask', { ids: [pics[0].id], shape: 'ellipse' })
  await sleep(400)
  mask = await group('.side', 'Mask')
  check('a mask set while the group is folded: its new settings stay folded away too', mask.folded && mask.parts > partsFolded && mask.showing === 0, `${partsFolded} -> ${mask.parts} parts, ${mask.showing} showing`)
  await act('undo')
  await sleep(300)

  await act('select', [pics[1].id])
  await sleep(300)
  mask = await group('.side', 'Mask')
  check('another clip: "Mask" is still folded (it is a habit, not a setting of one clip)', !!mask && mask.folded && mask.showing === 0)
  await act('select', [pics[0].id])
  await sleep(300)

  await press('.side', 'Mask')
  mask = await group('.side', 'Mask')
  check('a second click brings the settings back', !mask.folded && mask.showing > 0 && (await height()) > tall - 40, JSON.stringify(mask))

  // Alt + click: every group of the panel
  await press('.side', 'Fades', true)
  all = await groups('.side')
  check('Alt + click folds every group of the panel', all.every((g) => g.folded && g.showing === 0), all.filter((g) => !g.folded || g.showing).map((g) => g.name).join(' | '))
  check('all the headings now fit with little or no scrolling', (await height()) < tall / 2, `${tall} -> ${await height()}`)
  const gaps = await evaluate(`(() => { const h = [...document.querySelectorAll('.side .insp-section')].map((e) => e.getBoundingClientRect()); return h.slice(1).map((r, i) => Math.round(r.top - h[i].bottom)) })()`)
  check('folded headings sit close together', gaps.every((g) => g >= 0 && g <= 8), gaps.join(' '))
  await shot('fold-all')
  await press('.side', 'Fades', true)
  all = await groups('.side')
  check('Alt + click again shows them all', all.every((g) => !g.folded && g.showing > 0))

  // ================= remembered on this computer =================
  await press('.side', 'Mask')
  await press('.side', 'Speed')
  await evaluate(`(setTimeout(() => location.reload(), 50), 1)`) // (the window starts afresh, as after a restart)
  await sleep(2500)
  await ready()
  const kept = (await act('foldSections', {})).folded
  check('after the editor is started again, the same groups are folded', kept.includes('mask') && kept.includes('speed') && kept.length === 2, kept.join(', '))
  ;({ pics, snd } = await setUp())
  all = await groups('.side')
  check('and the Clip tab shows it so', all.filter((g) => g.folded).map((g) => g.name).sort().join() === 'Mask,Speed' && all.filter((g) => g.folded).every((g) => g.showing === 0), all.filter((g) => g.folded).map((g) => g.name).join(' | '))

  // ================= as a command =================
  let r = await act('foldSections', { sections: ['Fades'] })
  await sleep(200)
  check('foldSections folds a group by its heading', r.folded.includes('fades') && (await group('.side', 'Fades')).folded)
  r = await act('foldSections', { sections: ['Fades', 'Mask'], fold: false })
  await sleep(200)
  check('fold: false shows groups again', r.folded.join() === 'speed' && !(await group('.side', 'Mask')).folded && (await group('.side', 'Mask')).showing > 0)
  r = await act('foldSections', { all: false })
  await sleep(200)
  check('all: false shows every group', r.folded.length === 0 && (await groups('.side')).every((g) => !g.folded))

  // what someone finds who has never folded anything: the three groups a beginner rarely needs
  // are folded away (the owner's choice). A test copy itself starts with everything open.
  r = await act('foldSections', { beginner: true })
  const fresh = (await groups('.side')).filter((g) => g.folded).map((g) => g.name).sort()
  check('for a new user Blend mode, Mask and Stabilize start folded, and nothing else', JSON.stringify(fresh) === JSON.stringify(['Blend mode', 'Mask', 'Stabilize']) && r.folded.length === 3, JSON.stringify(fresh))
  await act('foldSections', { all: false })

  // ================= the Sound side =================
  await act('select', [snd.id])
  await tab('Sound')
  await sleep(400)
  all = await groups('.rightcol')
  check('the Sound side has headings that fold as well', all.length >= 3 && all.every((g) => g.canFold), all.map((g) => g.name).join(' | '))
  await press('.rightcol', 'Volume')
  let vol = await group('.rightcol', 'Volume')
  check('"Volume" folds', !!vol && vol.folded && vol.showing === 0, JSON.stringify(vol))
  await press('.rightcol', 'Volume')

  // ================= Help: a search shows what a folded group holds =================
  await evaluate(`(() => { const b = [...document.querySelectorAll('.rightcol button')].find((x) => x.textContent.trim().startsWith('Help')); if (b) b.click(); return !!b })()`)
  await sleep(400)
  all = await groups('.rightcol')
  const first = all[0]
  check('Help: every group of shortcuts has a heading that folds', all.length >= 4 && all.every((g) => g.canFold && g.showing > 0), `${all.length} groups`)
  await press('.rightcol', first.name)
  check('a group of shortcuts folds', (await group('.rightcol', first.name)).showing === 0)
  const find = (text) => evaluate(`(() => { const i = document.querySelector('.help-find'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
  await find('a')
  await sleep(300)
  const found = await group('.rightcol', first.name)
  check('typing in the search box shows what a folded group holds', !!found && found.showing > 0 && !found.folded, JSON.stringify(found))
  await find('')
  await sleep(300)
  check('and with the box empty it is folded again', (await group('.rightcol', first.name)).showing === 0)
} finally {
  // (other suites expect every group open and the AI side showing)
  await act('foldSections', { all: false }).catch(() => {})
  await evaluate(`(() => { const b = [...document.querySelectorAll('.rightcol button')].find((x) => x.textContent.trim() === 'AI'); if (b) b.click(); return 1 })()`).catch(() => {})
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
