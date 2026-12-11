// Fetches ffprobe.exe from the SAME build as the ffmpeg.exe the editor uses, into tools/ffprobe/.
//
//   node packaging/get-ffprobe.mjs
//
// Why: ffmpeg.exe comes with the ffmpeg-static package (gyan.dev's 6.1.1 "essentials" build).
// ffprobe used to come from another package, as a 2018 build whose builder's site has closed, so
// nobody could be pointed to its source. Both programs are GPL: they must come from one build
// whose source can be named. The builder publishes the whole build as one zip; ffprobe.exe is
// taken from it, and the zip is only trusted when the ffmpeg.exe inside it is byte for byte the
// one already here.
//
// One download: ffmpeg-6.1.1-essentials_build.zip, about 88 MB, from the builder's GitHub page.
// On a network that inspects traffic, run it as: node --use-system-ca packaging/get-ffprobe.mjs
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NAME = 'ffmpeg-6.1.1-essentials_build'
const URL_ZIP = `https://github.com/GyanD/codexffmpeg/releases/download/6.1.1/${NAME}.zip`
const OURS = path.join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe')
const OUT = path.join(ROOT, 'tools', 'ffprobe')
const fail = (m) => {
  console.error(`\nNot done: ${m}`)
  process.exit(1)
}
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

if (process.platform !== 'win32') fail('this fetches the Windows program; other systems need their own build.')
if (!fs.existsSync(OURS)) fail('node_modules/ffmpeg-static/ffmpeg.exe is not there: run "npm install" first.')

// its own new, empty folder: nothing from the download runs, and nothing else is in there
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vedit-ffprobe-'))
const zip = path.join(work, `${NAME}.zip`)
try {
  console.log(`Downloading ${NAME}.zip (about 88 MB) from github.com/GyanD/codexffmpeg ...`)
  const res = await fetch(URL_ZIP)
  if (!res.ok) fail(`the download answered ${res.status} ${res.statusText}.`)
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
  console.log(`  ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB, sha256 ${sha(zip)}`)
  console.log('Unpacking ...')
  const into = path.join(work, 'x')
  fs.mkdirSync(into)
  // (Windows' own tar reads zip files; the one that comes with Git does not)
  execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', into])
  const top = path.join(into, NAME)
  const theirs = path.join(top, 'bin', 'ffmpeg.exe')
  const probe = path.join(top, 'bin', 'ffprobe.exe')
  if (!fs.existsSync(theirs) || !fs.existsSync(probe)) fail('the zip does not hold bin/ffmpeg.exe and bin/ffprobe.exe.')
  const a = sha(OURS)
  const b = sha(theirs)
  if (a !== b) fail(`the ffmpeg.exe in the zip is NOT the one the editor uses, so its ffprobe.exe is not from the same build.\n  ours:   ${a}\n  theirs: ${b}`)
  console.log('  the ffmpeg.exe in the zip is byte for byte the editor\'s own: same build.')
  fs.mkdirSync(OUT, { recursive: true })
  fs.copyFileSync(probe, path.join(OUT, 'ffprobe.exe'))
  fs.copyFileSync(path.join(top, 'README.txt'), path.join(OUT, 'build README.txt'))
  fs.copyFileSync(path.join(top, 'LICENSE'), path.join(OUT, 'LICENSE (GPL v3).txt'))
  fs.writeFileSync(
    path.join(OUT, 'WHERE THIS IS FROM.txt'),
    [
      'ffprobe.exe in this folder is FFmpeg\'s ffprobe, version 6.1.1, from the "essentials" build',
      'made by www.gyan.dev: the same build as the ffmpeg.exe the editor uses. It is included unchanged.',
      'Licence: GNU General Public License, version 3 (the text is in this folder).',
      '',
      `Taken from:  ${URL_ZIP}`,
      `  the zip:      sha256 ${sha(zip)}`,
      `  ffprobe.exe:  sha256 ${sha(probe)}`,
      `  ffmpeg.exe in the same zip (identical to the editor's own): sha256 ${b}`,
      '',
      'Its source: FFmpeg at https://github.com/FFmpeg/FFmpeg/commit/e38092ef93 (release 6.1.1:',
      'https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz), built with the libraries the build README',
      'in this folder lists with their versions.',
      '',
      'Put here by packaging/get-ffprobe.mjs.',
      ''
    ].join('\r\n')
  )
  console.log(`\nDone: ${path.join(OUT, 'ffprobe.exe')}`)
} finally {
  fs.rmSync(work, { recursive: true, force: true })
}
