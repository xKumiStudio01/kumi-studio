// Guides over the picture (safe areas, thirds, what a phone app covers, other shapes) and the
// search box of the Media tab. TEST copy (port 3276).
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// what the test writes (exports, pictures) goes to a temp folder, not into the project
const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'guides']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/guides`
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
const key = (keyCode, modifiers = []) => input([{ type: 'keyDown', keyCode, modifiers }, { type: 'keyUp', keyCode, modifiers }, { wait: 160 }])
const typeText = (text) => input([...text].map((ch) => ({ type: 'char', keyCode: ch })).concat([{ wait: 200 }]))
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
const near = (a, b, by) => Math.abs(a - b) <= by

const video = `${OUT}/drone-shot.mp4`
const sound = `${OUT}/interview.wav`
const picture = `${OUT}/logo.png`
if (!fs.existsSync(video)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', video])
if (!fs.existsSync(sound)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=6', '-c:a', 'pcm_s16le', sound])
if (!fs.existsSync(picture)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x3366cc:size=400x400', '-frames:v', '1', picture])

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
// what the picture's overlay shows of one guide: its shaded bars and its lines, as fractions of the picture
const drawn = (id) =>
  evaluate(`(() => {
    const box = document.querySelector('.viewer.program .viewer-overlay')?.getBoundingClientRect()
    const g = document.querySelector('.viewer.program .guides-layer g[data-guide="${id}"]')
    if (!box || !g) return null
    const r3 = (x) => Math.round(x * 1000) / 1000
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r3((r.left - box.left) / box.width), y: r3((r.top - box.top) / box.height), w: r3(r.width / box.width), h: r3(r.height / box.height) } }
    return { shades: [...g.querySelectorAll('.guide-shade')].map(rect), edges: [...g.querySelectorAll('rect.guide-edge')].map(rect), lines: g.querySelectorAll('line').length, name: g.querySelector('text')?.textContent || '', texts: [...g.querySelectorAll('text')].map((t) => t.textContent), stripes: g.querySelectorAll('.guide-hatch').length, sketch: [...g.querySelectorAll('.guide-app-sketch .guide-app')].map(rect) }
  })()`)
const showing = () => evaluate(`[...document.querySelectorAll('.viewer.program .guides-layer g[data-guide]')].map((g) => g.dataset.guide)`)

// ---------- a clean start: no guides, none of my own left from an earlier run ----------
await act('newProject')
for (const g of (await act('listGuides')).guides.filter((x) => x.mine)) await act('deleteGuide', { name: g.name })
await act('setGuides', { on: false })
await evaluate(`(localStorage.removeItem('vedit-guides'), 1)`)
await evaluate(`window.__vedit.run('setGuides', { guides: [] })`)
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
await act('importPaths', { paths: [video], placeAt: 0 })
await act('seek', 1)
await sleep(500)
let list = await act('listGuides')
check('there are ready-made guides in three groups, and none is showing to start with', !list.on && list.showing.length === 0 && ['Framing', 'Phone apps', 'Cut to another shape'].every((g) => list.guides.some((x) => x.group === g)), `${list.guides.length} guides`)
check('nothing is drawn over the picture', (await showing()).length === 0)

// ================= an upright video: what the phone apps cover =================
const projectBefore = JSON.stringify(await state())
const frameOff = await evaluate(`window.__vedit.frame(1, 480).then((r) => r.dataUrl.length + ':' + r.dataUrl.slice(-200))`)
let r = await act('setGuides')
check('switched on for the first time on an upright video, it shows what Reels, TikTok and Shorts cover', r.on && r.showing.join() === 'phones', JSON.stringify(r))
let d = await drawn('phones')
// (top 15%, right 18%, bottom 35%, left 6%)
const bar = (s) => `${s.x},${s.y} ${s.w}x${s.h}`
check(
  'the covered parts are shaded: 15% at the top, 35% at the bottom, 6% left, 18% right',
  !!d && d.shades.length === 4 && near(d.shades[0].h, 0.15, 0.004) && near(d.shades[1].h, 0.35, 0.004) && near(d.shades[1].y, 0.65, 0.004) && near(d.shades[2].w, 0.06, 0.004) && near(d.shades[3].w, 0.18, 0.004) && near(d.shades[3].x, 0.82, 0.004),
  d ? d.shades.map(bar).join(' | ') : 'not drawn'
)
check('the clear part is outlined, and says what it is for', !!d && d.edges.length === 1 && near(d.edges[0].x, 0.06, 0.004) && near(d.edges[0].y, 0.15, 0.004) && near(d.edges[0].w, 0.76, 0.004) && near(d.edges[0].h, 0.5, 0.004) && d.texts.join(' | ') === 'Keep text in this box | Covered by the apps', d ? `${bar(d.edges[0])} "${d.texts.join(' | ')}"` : '')
// (an app does not cut the picture: it lays its own buttons over it, and the guide shows a sketch of them there)
const inCovered = (s) => s.y + s.h <= 0.15 + 0.01 || s.y >= 0.65 - 0.01 || s.x >= 0.82 - 0.01
check('the covered parts show a sketch of the app\'s own buttons: a top bar, round buttons down the right, name and caption at the bottom', !!d && d.sketch.length >= 12 && d.sketch.every(inCovered) && d.sketch.some((s) => s.y < 0.15) && d.sketch.filter((s) => s.x >= 0.82 && s.y > 0.15 && s.y < 0.65).length >= 3 && d.sketch.filter((s) => s.y >= 0.65).length >= 8, d ? `${d.sketch.length} marks, ${d.sketch.filter((s) => !inCovered(s)).length} outside the covered parts` : '')
check('and no stripes: stripes are for what is really cut off', !!d && d.stripes === 0)
list = await act('listGuides')
check('listGuides tells the clear part of the picture', list.on && near(list.clear[0], 0.15, 1e-6) && near(list.clear[1], 0.18, 1e-6) && near(list.clear[2], 0.35, 1e-6) && near(list.clear[3], 0.06, 1e-6), JSON.stringify(list.clear))
await shot('guides')
// a guide is only a help on screen
const frameOn = await evaluate(`window.__vedit.frame(1, 480).then((r) => r.dataUrl.length + ':' + r.dataUrl.slice(-200))`)
check('the picture itself is untouched (what the AI sees and what is exported has no guides in it)', frameOn === frameOff)
check('guides are not part of the project', JSON.stringify(await state()) === projectBefore)
check('the choice is remembered on this computer', /"phones"/.test(await evaluate(`localStorage.getItem('vedit-guides')`)) && /"on":true/.test(await evaluate(`localStorage.getItem('vedit-guides')`)))

// several at once, by name or id
r = await act('setGuides', { guides: ['Thirds', 'reels'] })
check('guides can be asked for by name or id, several at once', r.on && r.showing.join() === 'thirds,reels' && (await showing()).sort().join() === 'reels,thirds', JSON.stringify(r))
d = await drawn('thirds')
check('thirds: four lines', !!d && d.lines === 4 && d.shades.length === 0)
d = await drawn('reels')
// Reels was measured on real screenshots (2026-12-10): the bar at the top, the buttons as a COLUMN on
// the right from 46% down, the name and caption low on the left, and a strip cut off each side.
const part = (x, y, w, h) => (q) => near(q.x, x, 0.004) && near(q.y, y, 0.004) && near(q.w, w, 0.004) && near(q.h, h, 0.004)
check('Reels: only what the app really covers is dimmed: the top 12%, the button column (the right 16%, from 46% down), the name and caption (the lowest 17%, left of the buttons)', !!d && d.shades.length === 5 && part(0, 0, 1, 0.12)(d.shades[0]) && part(0.84, 0.46, 0.16, 0.54)(d.shades[1]) && part(0, 0.83, 0.84, 0.17)(d.shades[2]), d ? d.shades.map(bar).join(' | ') : '')
check('the 4.5% a tall phone cuts off at each side is striped, as everything that is really cut off', !!d && d.stripes === 2 && part(0, 0, 0.045, 1)(d.shades[3]) && part(0.955, 0, 0.045, 1)(d.shades[4]), d ? `${d.stripes} striped; ${d.shades.slice(3).map(bar).join(' | ')}` : '')
check('the box to keep text in clears all of it', !!d && d.edges.length === 1 && part(0.05, 0.12, 0.79, 0.71)(d.edges[0]) && d.texts[0].startsWith('Keep text in this box') && d.texts[1] === 'Covered by Reels', d ? `${bar(d.edges[0])} "${d.texts.join(' | ')}"` : '')
await act('setGuides', { guides: ['reels'] })
d = await drawn('reels')
const inPart = (q) => (q.y + q.h <= 0.12 + 0.01) || (q.x >= 0.84 - 0.01 && q.y >= 0.46 - 0.01) || (q.y >= 0.83 - 0.01 && q.x + q.w <= 0.84 + 0.01)
check('each part has a sketch of what sits there, inside that part: the bar, five buttons down the column, the name and the caption', !!d && d.sketch.length >= 14 && d.sketch.every(inPart) && d.sketch.filter((q) => q.x >= 0.84 && q.y >= 0.46 && q.h > 0.02).length === 5 /* (the round ones: a count under a button is a thin bar) */ && d.sketch.filter((q) => q.y >= 0.83 && q.x < 0.84).length >= 5 && d.sketch.filter((q) => q.y < 0.12).length >= 4, d ? `${d.sketch.length} pieces; round in the column ${d.sketch.filter((q) => q.x >= 0.84 && q.h > 0.02).length}, low left ${d.sketch.filter((q) => q.y >= 0.83 && q.x < 0.84).length}, top ${d.sketch.filter((q) => q.y < 0.12).length}; outside: ${d.sketch.filter((q) => !inPart(q)).map(bar).join(' | ') || 'none'}` : '')
list = await act('listGuides')
const reels = list.guides.find((g) => g.id === 'reels')
check('listGuides gives the same numbers: the clear box, the three parts and the sides', near(list.clear[0], 0.12, 1e-6) && near(list.clear[1], 0.16, 1e-6) && near(list.clear[2], 0.17, 1e-6) && near(list.clear[3], 0.05, 1e-6) && reels.areas.length === 3 && reels.areas.map((x) => x.part).join() === 'top,buttons,text' && reels.cutOffEachSide === 0.045, JSON.stringify({ clear: list.clear, areas: reels.areas }))
await shot('guides-reels')
// (a closer look at the lower half, for a person to judge the sketch by)
const fr = (await state()).settings
for (const [name, y] of [['guides-reels-top', 0.27], ['guides-reels-low', 0.73]]) {
  await act('setProgramView', { zoom: 0.68 * (960 / fr.height), x: 0.5, y }) // (x, y: the point of the frame in the middle of the panel, 0..1)
  await sleep(300)
  await shot(name)
}
await act('setProgramView', { zoom: 'fit' })
await act('setGuides', { guides: ['safe'] })
d = await drawn('safe')
check('title and action safe: two boxes, 5% and 10% in from the edges', !!d && d.edges.length === 2 && near(d.edges[0].x, 0.05, 0.004) && near(d.edges[0].w, 0.9, 0.004) && near(d.edges[1].y, 0.1, 0.004) && near(d.edges[1].h, 0.8, 0.004), d ? d.edges.map(bar).join(' | ') : '')

// another shape
await act('setGuides', { guides: ['crop45'] })
list = await act('listGuides')
let crop = list.guides.find((g) => g.id === 'crop45')
// (a 9:16 picture cut to 4:5 keeps all its width and loses (1 - 0.5625 / 0.8) / 2 at the top and at the bottom)
check('4:5 on an upright video: 14.8% is cut off at the top and at the bottom, nothing at the sides', near(crop.covers.top, 0.1484, 0.001) && near(crop.covers.bottom, 0.1484, 0.001) && crop.covers.left === 0 && crop.covers.right === 0, JSON.stringify(crop.covers))
d = await drawn('crop45')
check('and that is what is shaded, with stripes and no app buttons (this part really is cut off)', !!d && near(d.shades[0].h, 0.148, 0.004) && near(d.shades[1].h, 0.148, 0.004) && d.shades[2].w < 0.004 && d.stripes === 4 && d.sketch.length === 0 && /4:5/.test(d.name))
check('the shape the sequence already has is greyed out', /already has that shape/.test(list.guides.find((g) => g.id === 'crop916').doesNotFit || ''))

// ================= a wide video =================
await act('setGuides', { guides: ['phones'] })
await act('setSettings', { width: 1920, height: 1080, fps: 30 })
await sleep(300)
list = await act('listGuides')
check('on a wide video the phone guides have nothing to show, and say why', /upright/.test(list.guides.find((g) => g.id === 'phones').doesNotFit || '') && (await showing()).length === 0)
await act('setGuides', { on: false })
r = await act('setGuides')
check('switching the guides on there adds the one that suits a wide picture', r.on && r.showing.includes('safe') && (await showing()).join() === 'safe', JSON.stringify(r))
await act('setGuides', { guides: ['crop916'] })
crop = (await act('listGuides')).guides.find((g) => g.id === 'crop916')
check('9:16 on a wide video: 34.2% is cut off on each side', near(crop.covers.left, 0.3418, 0.001) && near(crop.covers.right, 0.3418, 0.001) && crop.covers.top === 0, JSON.stringify(crop.covers))
await act('setSettings', { width: 1080, height: 1920, fps: 30 })

// ================= a guide of my own =================
r = await act('saveGuide', { name: 'Our end card', top: 10, bottom: 25, left: 5, right: 5 })
list = await act('listGuides')
const mine = list.guides.find((g) => g.id === r.id)
check('my own guide: a name and how much of each edge is covered', !!mine && mine.mine && mine.group === 'My own' && near(mine.covers.bottom, 0.25, 1e-6) && near(mine.covers.top, 0.1, 1e-6) && list.showing.includes(r.id), JSON.stringify(mine))
d = await drawn(r.id)
check('it is drawn like the others', !!d && near(d.shades[1].h, 0.25, 0.004) && /Our end card/.test(d.name))
await evaluate(`window.api.getGuides().then((l) => l.length)`).then((n) => check('it is kept with the editor (one file for all projects)', n === 1, `${n} saved`))
check('a ready-made name cannot be taken', /ready-made guide/.test(await failsWith('saveGuide', { name: 'Thirds', top: 10 })))
check('a guide that covers nothing is refused', /at least one edge/.test(await failsWith('saveGuide', { name: 'Nothing' })))
check('an unknown guide lists the ones there are', /No guide called "sideways"/.test(await failsWith('setGuides', { guides: ['sideways'] })))
await act('deleteGuide', { name: 'Our end card' })
list = await act('listGuides')
check('deleting it takes it off the picture and out of the list', !list.guides.some((g) => g.mine) && !list.showing.includes(r.id) && (await drawn(r.id)) === null)
check('a ready-made guide cannot be deleted', /no guide of your own/.test(await failsWith('deleteGuide', { name: 'Thirds' })))

// ================= in the window =================
await act('setGuides', { on: false })
const lit = () => evaluate(`document.querySelector('.guide-toggle').classList.contains('lit')`)
await evaluate(`(document.querySelector('.guide-toggle').click(), 1)`)
await sleep(200)
check('the Guides button shows them and lights up', (await lit()) && (await showing()).length > 0, (await showing()).join())
await evaluate(`(document.querySelector('.guide-arrow').click(), 1)`)
await sleep(200)
let menu = await evaluate(`[...document.querySelectorAll('.guide-menu .guide-row > button:first-child')].map((b) => ({ name: b.textContent.replace('✓', '').trim(), on: b.classList.contains('picked'), off: b.disabled }))`)
const heads = await evaluate(`[...document.querySelectorAll('.guide-menu .menu-head')].map((h) => h.textContent)`)
check('the arrow opens the list: every guide, in its group, with a tick on the ones showing', menu.length === 11 && heads.length === 3 && menu.filter((m) => m.on && !m.off).length === (await showing()).length && menu.find((m) => m.name.startsWith('9:16')).off, `${menu.length} guides, groups: ${heads.join(' / ')}`)
await shot('guides-menu')
await evaluate(`([...document.querySelectorAll('.guide-menu .guide-row > button:first-child')].find((b) => b.textContent.includes('TikTok')).click(), 1)`)
await sleep(200)
check('clicking one in the list adds it', (await showing()).includes('tiktok'))
await evaluate(`([...document.querySelectorAll('.guide-menu .guide-row > button:first-child')].find((b) => b.textContent.includes('TikTok')).click(), 1)`)
await sleep(200)
check('clicking it again takes it off', !(await showing()).includes('tiktok'))
await evaluate(`(document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), 1)`)
await sleep(150)
check('a click elsewhere closes the list', !(await evaluate(`!!document.querySelector('.guide-menu')`)))
// the note for the AI is a picture of the frame: guides stay out of it
await act('setGuides', { guides: ['phones'] })
await evaluate(`([...document.querySelectorAll('.viewer.program .transport-buttons button')].find((b) => b.textContent.includes('Note')).click(), 1)`)
await sleep(250)
check('while a note is being circled the guides step aside (they would end up in its picture)', (await showing()).length === 0)
await evaluate(`([...document.querySelectorAll('.viewer.program .notebar button')].find((b) => b.textContent.trim() === 'Cancel').click(), 1)`)
await sleep(200)
check('and come back afterwards', (await showing()).join() === 'phones')
// the key
await evaluate(`(document.activeElement?.blur(), document.body.focus(), 1)`)
await key("'")
check("the ' key hides them", !(await lit()) && (await showing()).length === 0)
await key("'")
check('and shows them again', (await lit()) && (await showing()).join() === 'phones')
await act('setGuides', { on: false })

// ================= searching the Media tab =================
await act('importPaths', { paths: [sound, picture] })
let p = await state()
const idOf = (name) => p.media.find((m) => m.name === name).id
await act('addBin', { name: 'B-roll', mediaIds: [idOf('drone-shot.mp4')] })
await act('place', { mediaId: idOf('interview.wav'), time: 0 })
p = await state()
const names = (res) => res.found.map((f) => f.name).sort().join()
// (the drone shot is on the timeline, and so is the interview; the logo is not)
r = await act('searchMedia', { text: 'drone' })
check('a piece of the name finds the file', names(r) === 'drone-shot.mp4' && r.found[0].folder === 'B-roll' && r.found[0].used, JSON.stringify(r.found))
const rows = () => evaluate(`[...document.querySelectorAll('.bin-list .bin-item')].map((e) => ({ name: e.querySelector('.bin-name')?.textContent || '', meta: e.querySelector('.bin-meta')?.textContent || '' }))`)
await sleep(200)
let shown = await rows()
check('the Media tab shows the same: the box holds the words, the list only what fits, with its folder', (await evaluate(`document.querySelector('.bin-search input').value`)) === 'drone' && shown.length === 1 && shown[0].name === 'drone-shot.mp4' && /in B-roll/.test(shown[0].meta), JSON.stringify(shown))
check('and counts what it found', /1 of 3/.test(await evaluate(`document.querySelector('.bin-search .muted').textContent`)))
await shot('media-search')
check("a folder's name finds what is in it", names(await act('searchMedia', { text: 'b-roll' })) === 'drone-shot.mp4')
check('"sound" finds the sound files', names(await act('searchMedia', { text: 'sound' })) === 'interview.wav')
check('"picture" finds the still pictures', names(await act('searchMedia', { text: 'pict' })) === 'logo.png')
check('"video" finds the video files', names(await act('searchMedia', { text: 'video' })) === 'drone-shot.mp4')
check('"unused" finds what is not on a timeline', names(await act('searchMedia', { text: 'unused' })) === 'logo.png')
check('several words narrow it down', names(await act('searchMedia', { text: 'used .wav' })) === 'interview.wav' && (await act('searchMedia', { text: 'sound unused' })).found.length === 0)
await sleep(200)
check('when nothing fits, the list says so', /Nothing in this project fits/.test(await evaluate(`document.querySelector('.bin-list .empty')?.textContent || ''`)))
check('a size finds it too', names(await act('searchMedia', { text: '540x960' })) === 'drone-shot.mp4')
check('asking without showing leaves the box alone', names(await act('searchMedia', { text: 'logo', show: false })) === 'logo.png' && (await evaluate(`document.querySelector('.bin-search input').value`)) === '540x960')
// another sequence is found by the word "sequence"
await act('newSequence', { name: 'Teaser' })
r = await act('searchMedia', { text: 'sequence' })
check('"sequence" finds the sequences', r.found.length >= 1 && r.found.every((f) => f.kind === 'sequence'), names(r))
// typing in the box, with the real keyboard
await act('searchMedia', { text: '' })
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'Help').click(), [...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim().startsWith('Notes')).click(), document.activeElement?.blur(), 1)`)
await sleep(150)
await key('F', ['control'])
await sleep(250)
check('Ctrl+F opens the Media tab and puts the cursor in the search box', await evaluate(`!!document.activeElement?.closest('.bin-search')`))
await typeText('logo')
shown = await rows()
check('typing narrows the list as you type', shown.length === 1 && shown[0].name === 'logo.png', JSON.stringify(shown))
const before = (await state()).clips.length
await typeText('s') // (S splits a clip everywhere else: in the box it is just a letter)
check('letters typed in the box are not shortcuts', (await state()).clips.length === before && (await evaluate(`document.querySelector('.bin-search input').value`)) === 'logos')
await key('Escape')
await sleep(150)
shown = await rows()
check('Esc clears the search and the whole list is back', (await evaluate(`document.querySelector('.bin-search input').value`)) === '' && shown.length >= 3, `${shown.length} rows`)
await evaluate(`([...document.querySelectorAll('.rightcol .tabs button')].find((b) => b.textContent.trim() === 'AI').click(), 1)`)
const cmds = await act('listShortcuts')
check('both are in the list of shortcuts, where their keys can be changed', cmds.find((c) => c.command === 'findMedia')?.keys.join() === 'Ctrl+F' && cmds.find((c) => c.command === 'guides')?.keys.join() === "'")

await act('setGuides', { on: false })
await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
