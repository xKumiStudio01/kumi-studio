// The captions as a file of their own: .srt, .vtt and plain text, for the whole sequence or
// In to Out, next to an exported video, and following the cuts. TEST copy (port 3276).
// The words are written into the project by the test (no speech engine needed).
import { ROOT } from './paths.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
for (const d of ['', 'shots', 'vis', 'srt']) fs.mkdirSync(`${SCR}/${d}`, { recursive: true })
const OUT = `${SCR}/srt`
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
const failsWith = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message)
  }
}
const near = (a, b, by) => Math.abs(a - b) <= by

// A .srt file read back: [{ n, start, end, text }], times in seconds.
const secondsOf = (t) => {
  const m = /^(\d\d):(\d\d):(\d\d)[,.](\d\d\d)$/.exec(t)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000 : NaN
}
const readSrt = (file) =>
  fs
    .readFileSync(file, 'utf8')
    .split(/\r\n\r\n/)
    .filter((b) => b.trim())
    .map((b) => {
      const [n, times, ...text] = b.split('\r\n').filter((l) => l !== '')
      const [a, z] = times.split(' --> ')
      return { n: Number(n), start: secondsOf(a), end: secondsOf(z), raw: times, text: text.join('\n') }
    })

// ---- a talk of 20 seconds with its words: three sentences, a pause between them ----
const talk = `${OUT}/talk.wav`
if (!fs.existsSync(talk)) execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=48000:duration=20', '-c:a', 'pcm_s16le', talk])
const say = (from, to, sentence) => {
  const ws = sentence.split(' ')
  const each = (to - from) / ws.length
  return ws.map((w, i) => ({ s: Math.round((from + i * each) * 1000) / 1000, e: Math.round((from + (i + 0.9) * each) * 1000) / 1000, w }))
}
const WORDS = [...say(0.5, 2.0, 'This is the Blue Jay.'), ...say(3.0, 6.6, 'It is a very rare camera from the eighties.'), ...say(8.0, 14.0, 'Only about fifteen hundred were ever made, and most of them sit in collections today.')]
const SPOKEN = WORDS.map((w) => w.w).join(' ')

for (let i = 0; i < 40; i++) {
  try { await get('/usage'); break } catch { await sleep(500) }
}
await evaluate(`(window.confirm = () => true, 1)`)
await act('newProject')
check('with no captions at all, it says how to make them', /no captions yet/.test(await failsWith('exportCaptions', { path: `${OUT}/none.srt` })))
await act('setSettings', { width: 1080, height: 1920, fps: 30 })
await act('importPaths', { paths: [talk], placeAt: 0 })
// the project is saved, the words are written into the file, and the file is opened again
const projectFile = `${OUT}/talk-${Date.now()}.vedit`
await act('saveTo', projectFile)
await act('newProject')
const saved = JSON.parse(fs.readFileSync(projectFile, 'utf8'))
saved.transcripts = { [saved.media[0].id]: { words: WORDS, model: 'test', created: new Date().toISOString() } }
fs.writeFileSync(projectFile, JSON.stringify(saved, null, 2) + '\n')
await act('open', projectFile)
await act('setCaptions', { on: true })
let caps = (await act('getCaptions')).captions
check('the project has captions made from its words', caps.length >= 5 && caps.map((c) => c.text).join(' ') === SPOKEN, `${caps.length} captions`)

// ================= .srt, as in the video =================
let r = await act('exportCaptions', { path: `${OUT}/talk.srt`, lines: 'shown' })
let raw = fs.readFileSync(r.path, 'utf8')
let srt = readSrt(r.path)
check('exportCaptions writes the file and says what is in it', r.path.endsWith('talk.srt') && r.format === 'srt' && r.captions === caps.length && r.start === 0 && near(r.end, 20, 0.05), JSON.stringify(r))
check('one block for each caption, numbered from 1', srt.length === caps.length && srt.every((c, i) => c.n === i + 1))
check('the times are written the SRT way: hours:minutes:seconds,thousandths', srt.every((c) => /^\d\d:\d\d:\d\d,\d\d\d --> \d\d:\d\d:\d\d,\d\d\d$/.test(c.raw)), srt[0].raw)
check('they are the times of the captions in the video', srt.every((c, i) => near(c.start, caps[i].start, 0.0011) && near(c.end, caps[i].end, 0.0011)), `${srt[0].start}-${srt[0].end} / ${caps[0].start}-${caps[0].end}`)
check('and the same words', srt.every((c, i) => c.text === caps[i].text))
check('no caption runs into the next one', srt.every((c, i) => c.end > c.start && (i === 0 || c.start >= srt[i - 1].end - 1e-9)))
check('the lines end the Windows way, with an empty line between blocks', /\r\n\r\n2\r\n/.test(raw) && !/[^\r]\n/.test(raw))
console.log(raw.split('\r\n').slice(0, 7).map((l) => '     ' + l).join('\n'))

// ================= longer captions, for reading =================
r = await act('exportCaptions', { path: `${OUT}/talk-reading.srt`, lines: 'reading' })
const reading = readSrt(r.path)
const lineLengths = reading.flatMap((c) => c.text.split('\n').map((l) => l.length))
check('"reading": fewer, longer captions with the same words in the same order', reading.length < caps.length && reading.map((c) => c.text.replace(/\n/g, ' ')).join(' ') === SPOKEN, `${caps.length} -> ${reading.length} captions`)
check('each of at most two lines of at most 42 letters', reading.every((c) => c.text.split('\n').length <= 2) && Math.max(...lineLengths) <= 42, `longest line ${Math.max(...lineLengths)}`)
check('a long one is broken near its middle', reading.some((c) => c.text.includes('\n')) && reading.filter((c) => c.text.includes('\n')).every((c) => Math.abs(c.text.split('\n')[0].length - c.text.split('\n')[1].length) <= 14), reading.find((c) => c.text.includes('\n'))?.text.replace('\n', ' / '))
check('a sentence still ends its caption', reading[0].text === 'This is the Blue Jay.')
// short pop-up captions: the file is made for reading by itself
await act('setCaptions', { style: { maxChars: 8 } })
const popCount = (await act('getCaptions')).captions.length
r = await act('exportCaptions', { path: `${OUT}/talk-pop.srt` })
check('with one or two words at a time in the video, the file takes the longer captions by itself', r.lines === 'reading' && r.captions === reading.length && popCount > caps.length, `${popCount} in the video, ${r.captions} in the file`)
await act('setCaptions', { style: { maxChars: 30 } })
r = await act('exportCaptions', { path: `${OUT}/talk-again.srt` })
check('with ordinary captions it takes them as they are', r.lines === 'shown' && r.captions === caps.length)

// ================= other kinds of file =================
r = await act('exportCaptions', { path: `${OUT}/talk.vtt`, lines: 'shown' })
raw = fs.readFileSync(r.path, 'utf8')
check('.vtt: WebVTT, with a point before the thousandths', r.format === 'vtt' && raw.startsWith('WEBVTT\n\n') && /^\d\d:\d\d:\d\d\.\d\d\d --> \d\d:\d\d:\d\d\.\d\d\d$/m.test(raw) && !/\d,\d\d\d -->/.test(raw) && raw.includes('This is the Blue Jay.'))
r = await act('exportCaptions', { path: `${OUT}/talk.txt`, lines: 'shown' })
raw = fs.readFileSync(r.path, 'utf8')
check('.txt: only the words, a caption a line', r.format === 'txt' && raw.trim().split('\n').length === caps.length && raw.replace(/\n/g, ' ').trim() === SPOKEN && !/-->/.test(raw))
r = await act('exportCaptions', { path: `${OUT}/no-ending`, format: 'vtt' })
check('the file gets the ending of its kind', r.path.endsWith('/no-ending.vtt') && fs.existsSync(r.path), r.path)
r = await act('exportCaptions', `${OUT}/just-a-path`)
check('a bare path makes an .srt', r.path.endsWith('/just-a-path.srt') && r.format === 'srt')
check('an unknown kind lists the kinds', /srt, vtt, txt/.test(await failsWith('exportCaptions', { path: `${OUT}/x`, format: 'docx' })))
check('an unknown way to divide the lines lists the ways', /shown, reading/.test(await failsWith('exportCaptions', { path: `${OUT}/x.srt`, lines: 'tiny' })))

// ================= In to Out =================
await act('setRange', { in: 3, out: 10 })
r = await act('exportCaptions', { path: `${OUT}/talk-inout.srt`, lines: 'shown', range: 'inout' })
const part = readSrt(r.path)
const inside = caps.filter((c) => c.end > 3.05 && c.start < 9.95)
check('In to Out: only the captions in that part', r.start === 3 && r.end === 10 && part.length === inside.length && part[0].text === inside[0].text, `${part.length} of ${caps.length}`)
check('their times count from In, so the file fits a video exported from In to Out', part.every((c, i) => near(c.start, Math.max(0, inside[i].start - 3), 0.0011) && near(c.end, Math.min(7, inside[i].end - 3), 0.0011)), `${part[0].raw}`)
check('a caption that runs past Out is cut off there', near(part[part.length - 1].end, Math.min(7, inside[inside.length - 1].end - 3), 0.0011) && part.every((c) => c.end <= 7 + 1e-9))
await act('setRange', { in: 16, out: 19 })
check('a part without words says so', /no captions in that part/.test(await failsWith('exportCaptions', { path: `${OUT}/x.srt`, range: 'inout' })))
await act('setRange', { in: null, out: null })
check('without a range marked, "inout" says so', /No In\/Out range/.test(await failsWith('exportCaptions', { path: `${OUT}/x.srt`, range: 'inout' })))

// ================= the captions follow the cuts =================
const third = caps.find((c) => c.start >= 8)
await act('cutTime', { start: 6.9, end: 7.9 }) // one second of silence between the sentences goes
r = await act('exportCaptions', { path: `${OUT}/talk-cut.srt`, lines: 'shown' })
const cut = readSrt(r.path)
const moved = cut.find((c) => c.text === third.text)
check('after a cut, the captions after it are a second earlier in the file too', !!moved && near(third.start - moved.start, 1, 0.04) && cut.length === caps.length, moved ? `${third.start} -> ${moved.start}` : 'caption not found')
await act('undo')

// ================= with the captions hidden in the picture =================
await act('setCaptions', { on: false })
r = await act('exportCaptions', { path: `${OUT}/talk-hidden.srt`, lines: 'shown' })
check('"Show captions" off (nothing drawn into the picture): the file is made all the same', r.captions === caps.length && readSrt(r.path).length === caps.length)

// ================= next to an exported video =================
r = await act('exportTo', { path: `${OUT}/export-a.wav`, format: 'wav', loudness: null, captionsFile: true })
check('exportTo with captionsFile: the .srt lands next to the export, with the same name', r.captionsFile === `${OUT}/export-a.srt` && readSrt(r.captionsFile).length === caps.length, r.captionsFile)
r = await act('exportTo', { path: `${OUT}/export-b.wav`, format: 'wav', loudness: null, range: { start: 3, end: 10 }, captionsFile: 'vtt' })
raw = r.captionsFile ? fs.readFileSync(r.captionsFile, 'utf8') : ''
check('with a range it has the same part as the export; the kind can be chosen', /export-b\.vtt$/.test(r.captionsFile || '') && raw.startsWith('WEBVTT') && raw.includes('00:00:00.000 --> '), r.captionsFile)
r = await act('exportTo', { path: `${OUT}/export-c.wav`, format: 'wav', loudness: null })
check('without asking for it, no captions file is written', !r.captionsFile && !fs.existsSync(`${OUT}/export-c.srt`))
r = await act('exportTo', { path: `${OUT}/export-d.wav`, format: 'wav', loudness: null, range: { start: 16, end: 19 }, captionsFile: true })
check('a part without words exports fine and simply has no captions file', fs.existsSync(r.outputPath) && !r.captionsFile && !fs.existsSync(`${OUT}/export-d.srt`))
const many = `${OUT}/many-${Date.now()}`
r = await act('exportBatch', { folder: many, presets: ['WAV'], name: 'Blue talk', captionsFile: true })
check('several at once: one captions file for the whole batch, named after the files', r.done === 1 && /Blue talk\.srt$/.test(r.captionsFile || '') && fs.existsSync(r.captionsFile || 'x'), `${r.done} done, ${r.captionsFile}`)

// ================= in the window =================
await act('setCaptions', { on: true })
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Captions').click(), 1)`)
await sleep(300)
const sections = await evaluate(`[...document.querySelectorAll('.captions .insp-section')].map((e) => e.textContent)`)
const button = await evaluate(`document.querySelector('.captions .cap-save')?.textContent || ''`)
check('the Captions tab has "Captions as a file", with the number it would save', sections.includes('Captions as a file') && new RegExp(`Save ${caps.length} captions as a file`).test(button), button)
const choices = await evaluate(`[...document.querySelectorAll('.captions .cap-file select')].map((s) => [...s.options].map((o) => o.textContent.trim()).join(' | '))`)
check('with the kind of file and how the lines are divided to choose from', /SRT \(\.srt\) \| WebVTT \(\.vtt\) \| Plain text \(\.txt\)/.test(choices[0] || '') && /As in the video \| Longer, for reading/.test(choices[1] || ''), choices.join(' // '))
await evaluate(`(document.querySelector('.captions .cap-file').scrollIntoView({ block: 'center' }), 1)`)
await shot('captions-file')
await act('setRange', { in: 3, out: 10 })
await sleep(200)
check('with In and Out marked, it offers that part too', (await evaluate(`[...document.querySelectorAll('.captions .cap-file input[type=radio]')].length`)) === 2)
await evaluate(`([...document.querySelectorAll('.captions .cap-file input[type=radio]')][1].click(), 1)`)
await sleep(200)
check('and counts the captions of that part', new RegExp(`Save ${inside.length} captions as a file`).test(await evaluate(`document.querySelector('.captions .cap-save')?.textContent || ''`)))
await act('setRange', { in: null, out: null })
await act('showDialog', 'export')
await sleep(300)
check('the Export window offers to save the captions next to the video', /Also save the captions as a file \(\.srt\)/.test(await evaluate(`document.querySelector('.modal .export-srt')?.textContent || ''`)))
await shot('export-captions-file')
await act('showDialog', null)
await act('setCaptions', { on: false })
await act('showDialog', 'export')
await sleep(300)
check('also while the captions are hidden in the picture', !!(await evaluate(`!!document.querySelector('.modal .export-srt')`)))
await act('showDialog', null)
await evaluate(`([...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Media').click(), 1)`)

await act('newProject')
console.log(fails ? `\n${fails} FAILED` : '\nall passed')
process.exit(fails ? 1 : 0)
